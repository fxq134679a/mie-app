/* 群语音 AI 引擎（js/modules/group_voice_ai.js）
   接 GroupVoiceCallBridge 钩子：进通话开场、用户说话/打字触发群聊 AI 回复、
   自动语音开关控制角色 TTS 播报。复用 generateGroupSystemPrompt + buildApiEndpoint。
   不污染正常聊天记录（AI 说话只在通话场景里显示）。 */
(function () {
    'use strict';

    var session = {
        group: null,
        history: [],        // [{role:'user'|'assistant', content}]
        busy: false,
        queue: Promise.resolve(),
        speechRec: null,
        micOn: false,
        aborted: false,
        startTime: 0
    };

    function gvc() { return window.GroupVoiceCall; }

    function originalCharIdOf(name) {
        var group = session.group;
        if (!group || !name) return null;
        var m = (group.members || []).find(function (x) {
            return (x.groupNickname && x.groupNickname === name) || (x.realName && x.realName === name);
        });
        return m ? (m.originalCharId || m.id) : null;
    }

    function memberIdOf(name) {
        var group = session.group;
        if (!group || !name) return null;
        var m = (group.members || []).find(function (x) {
            return (x.groupNickname && x.groupNickname === name) || (x.realName && x.realName === name);
        });
        return m ? m.id : null;
    }

    function avatarOf(name) {
        var group = session.group;
        if (!group || !name) return '';
        var m = (group.members || []).find(function (x) {
            return (x.groupNickname && x.groupNickname === name) || (x.realName && x.realName === name);
        });
        return m ? (m.avatar || '') : '';
    }

    function push(role, content) {
        session.history.push({ role: role, content: content });
        if (session.history.length > 40) session.history.splice(0, session.history.length - 40);
    }

    function apiConfig() {
        var cfg = (typeof db === 'undefined') ? null : db.apiSettings;
        var group = session.group;
        if (group && group.exclusiveApiEnabled && group.exclusiveApiPreset) {
            var preset = (db.apiPresets || []).find(function (p) { return p.name === group.exclusiveApiPreset; });
            if (preset && preset.data) {
                cfg = Object.assign({}, db.apiSettings, {
                    url: preset.data.apiUrl || db.apiSettings.url,
                    key: preset.data.apiKey || db.apiSettings.key,
                    model: group.exclusiveModel || preset.data.model || db.apiSettings.model,
                    provider: preset.data.provider || db.apiSettings.provider
                });
            }
        }
        return cfg || {};
    }

    function buildPrompt() {
        var group = session.group;
        var base = (typeof generateGroupSystemPrompt === 'function')
            ? generateGroupSystemPrompt(group, null)
            : ('你在群聊「' + (group ? group.name : '') + '」里角色扮演。');
        // 群电话有自己的预设（call_group），和文字群聊分开
        if (typeof buildChatPresetPromptSection === 'function') {
            base += buildChatPresetPromptSection(group, 'call_group', 'after_context');
        }
        base += '\n\n【群语音通话】现在是在语音通话里。请只输出一位成员说的一句话，格式严格为：[成员名的消息：说话内容]。成员名必须是群里存在的成员。';
        if (typeof buildChatPresetPromptSection === 'function') {
            base += buildChatPresetPromptSection(group, 'call_group', 'tail');
        }
        return base;
    }

    function parseReply(text) {
        var raw = String(text || '').trim();
        var m = raw.match(/^\[([^：\[\]]{1,30}?)的消息[：:]([\s\S]*)\]$/);
        if (m) return { name: m[1].trim(), text: m[2].trim() };
        // 兜底：取第一行里第一个成员名
        var group = session.group;
        if (group) {
            var found = (group.members || []).find(function (x) {
                return raw.indexOf(x.groupNickname || x.realName) >= 0;
            });
            if (found) {
                var nm = found.groupNickname || found.realName;
                return { name: nm, text: raw.replace(nm, '').replace(/^[：:\s]+/, '').trim() };
            }
        }
        return { name: null, text: raw };
    }

    async function requestAi(trigger) {
        var group = session.group;
        if (!group || session.aborted) return;
        var cfg = apiConfig();
        if (!cfg.url || !cfg.key || !cfg.model) {
            if (typeof showToast === 'function') showToast('请先在 api 应用中完成设置');
            return;
        }

        var messages = [{ role: 'system', content: buildPrompt() }];
        var hist = session.history.slice();
        if (typeof spliceChatPresetDepthEntries === 'function') {
            try { spliceChatPresetDepthEntries(hist, group, 'call_group'); } catch (e) { /* 忽略 */ }
        }
        hist.forEach(function (h) { messages.push({ role: h.role, content: h.content }); });
        if (trigger && !hist.length) messages.push({ role: 'user', content: trigger });

        var isGemini = cfg.provider === 'gemini';
        var requestBody;
        if (isGemini) {
            requestBody = { contents: messages.filter(function (m) { return m.role !== 'system'; }).map(function (m) {
                return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] };
            }) };
            requestBody.systemInstruction = { parts: [{ text: buildPrompt() }] };
        } else {
            requestBody = { model: cfg.model, messages: messages, temperature: 0.9 };
        }

        var endpoint = buildApiEndpoint(cfg.url, cfg.provider, cfg.model,
            (typeof getRandomValue === 'function' ? getRandomValue(cfg.key) : cfg.key), false);
        var headers = isGemini ? { 'Content-Type': 'application/json' }
            : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key };

        push('user', trigger || '（请群里的成员说句话）');
        if (gvc()) gvc().log('等待回复…');

        var response = await fetch(endpoint, {
            method: 'POST', headers: headers, body: JSON.stringify(requestBody), signal: session.abortSignal
        });
        if (!response.ok) throw new Error('API ' + response.status);
        var data = await response.json();
        var text = '';
        if (isGemini) {
            var c = data.candidates && data.candidates[0];
            text = c && c.content && c.content.parts ? c.content.parts.map(function (p) { return p.text || ''; }).join('') : '';
        } else {
            text = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
        }
        if (!text) return;
        return parseReply(text);
    }

    function speak(reply) {
        var text = reply.text;
        if (!text) return;
        var name = reply.name;
        var mid = memberIdOf(name);
        var cid = originalCharIdOf(name);
        var ava = avatarOf(name);

        if (gvc()) {
            gvc().bubble(name || '成员', text, ava);
            if (mid) gvc().setMemberState(mid, 'speaking');
        }
        push('assistant', '[' + (name || '成员') + '的消息：' + text + ']');

        var autoOn = gvc() && typeof gvc().isAutoVoice === 'function' ? gvc().isAutoVoice() : false;
        if (!autoOn || !window.MinimaxVoice) {
            if (mid) setTimeout(function () { if (gvc()) gvc().setMemberState(mid, 'idle'); }, 1200);
            return;
        }

        if (window.MinimaxVoice.stop) { try { window.MinimaxVoice.stop(); } catch (e) { } }
        window.MinimaxVoice.speak(text, cid)
            .catch(function (e) { if (gvc()) gvc().log('语音播放失败：' + String(e).slice(0, 60)); })
            .finally(function () { if (mid && gvc()) gvc().setMemberState(mid, 'idle'); });
    }

    function runTurn(trigger) {
        if (session.busy || !gvc() || !gvc().isActive()) return;
        session.busy = true;
        session.queue = session.queue.then(function () {
            return requestAi(trigger).then(function (reply) {
                if (reply && !session.aborted) speak(reply);
            });
        }).catch(function (e) {
            if (gvc()) gvc().log('回复失败：' + String(e.message || e).slice(0, 80));
        }).finally(function () { session.busy = false; });
    }

    // ---- 语音识别 ----
    function startListening() {
        var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
            if (typeof showToast === 'function') showToast('当前环境不支持语音识别，请用打字');
            return;
        }
        if (session.speechRec) return;
        var rec = new SR();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = localStorage.getItem('voice_lang') || 'zh-CN';
        var finalText = '', interim = '', silenceTimer = null;
        rec.onresult = function (ev) {
            for (var i = ev.resultIndex; i < ev.results.length; i++) {
                var t = ev.results[i][0].transcript;
                if (ev.results[i].isFinal) finalText += t; else interim = t;
            }
            var input = document.getElementById('gvc-input');
            if (input) input.value = finalText + interim;
            if (silenceTimer) clearTimeout(silenceTimer);
            silenceTimer = setTimeout(function () {
                var txt = (finalText + interim).trim();
                if (txt) {
                    finalText = ''; interim = '';
                    if (input) input.value = '';
                    if (gvc()) gvc().bubble('', txt);
                    runTurn(txt);
                }
            }, 1400);
        };
        rec.onerror = function (e) {
            if (gvc()) gvc().log('语音识别：' + e.error);
        };
        rec.onend = function () {
            if (session.micOn && !session.aborted) { try { rec.start(); } catch (x) { } }
        };
        session.speechRec = rec;
        try { rec.start(); } catch (e) { session.speechRec = null; }
    }

    function stopListening() {
        session.micOn = false;
        if (session.speechRec) {
            try { session.speechRec.stop(); } catch (e) { }
            session.speechRec = null;
        }
    }

    // ---- 通话归档 ----
    function archiveCall(info) {
        var group = session.group;
        if (!group) return;
        var context = (session.history || [])
            .filter(function (h) { return !/^（[\s\S]*）$/.test(h.content); })
            .map(function (h) {
                return {
                    role: h.role === 'user' ? 'user' : 'ai',
                    type: 'text',
                    content: h.content,
                    timestamp: Date.now()
                };
            });
        if (!context.length) return;

        var record = {
            id: 'gvc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            startTime: session.startTime || Date.now(),
            duration: (info && info.duration) || 0,
            type: 'voice',
            groupVoice: true,
            context: context,
            summary: ''
        };
        if (!group.callHistory) group.callHistory = [];
        group.callHistory.push(record);

        if (typeof saveData === 'function') {
            try { saveData(); } catch (e) { }
        }

        // 总结静默生成：只进通话记录详情，不弹提示（群对象补字段兼容总结模板）
        if (typeof generateCallSummary === 'function') {
            var summaryChat = Object.assign({}, group, {
                realName: group.name || '群聊',
                myName: (group.me && group.me.nickname) || '我',
                persona: (group.me && group.me.persona) || '',
                memoryJournals: group.memoryJournals || []
            });
            Promise.resolve()
                .then(function () { return generateCallSummary(summaryChat, context); })
                .then(function (summary) {
                    if (!summary) return;
                    record.summary = summary;
                    if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
                })
                .catch(function () { });
        }
    }

    // ---- GroupVoiceCallBridge ----
    var controller = new AbortController();

    window.GroupVoiceCallBridge = {
        onOpen: function (group) {
            session.group = group;
            session.history = [];
            session.startTime = Date.now();
            session.busy = false;
            session.aborted = false;
            session.queue = Promise.resolve();
            controller = new AbortController();
            session.abortSignal = controller.signal;
            // 麦克风默认开启：接通即拉起语音识别（用户点静音会停）
            if (gvc() && typeof gvc().isMuted === 'function' && !gvc().isMuted()) {
                session.micOn = true;
                startListening();
            }
            // 开场：让群里某位成员先开口
            setTimeout(function () { runTurn('通话开始了，请群里一位成员打个招呼'); }, 600);
        },

        onUserText: function (text) {
            runTurn(text);
        },

        onAutoVoiceChange: function (on) {
            if (gvc()) gvc().log(on ? '自动语音已开启' : '自动语音已关闭');
        },

        onMute: function (muted) {
            if (muted) stopListening();
        },

        onMuteToggle: function (muted) {
            if (muted) stopListening();
        },

        onMicToggle: function (on) {
            session.micOn = on;
            if (on) startListening(); else stopListening();
        },

        onAbort: function () {
            session.aborted = true;
            controller.abort();
            stopListening();
            if (window.MinimaxVoice && window.MinimaxVoice.stop) { try { window.MinimaxVoice.stop(); } catch (e) { } }
            session.group = null;
            session.history = [];
        },

        onClose: function (info) {
            // 归档必须先于 onAbort 清空 history（骨架里 onClose 在 onAbort 之前调用）
            archiveCall(info);
        }
    };
})();
