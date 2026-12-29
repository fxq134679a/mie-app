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
        turnSeq: 0,
        queue: Promise.resolve(),
        speechRec: null,
        micOn: false,
        aborted: false,
        startTime: 0
    };

    function gvc() { return window.GroupVoiceCall; }

    function memberOfName(name) {
        var group = session.group;
        if (!group || !name) return null;
        return (group.members || []).find(function (x) {
            return (x.groupNickname && x.groupNickname === name)
                || (x.realName && x.realName === name)
                || x.id === name;
        }) || null;
    }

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
        var memberNames = (group && Array.isArray(group.members) ? group.members : [])
            .map(function (m) { return m.groupNickname || m.realName || ''; })
            .filter(Boolean);
        var canMulti = memberNames.length >= 2;
        var maxSpeakers = Math.min(3, Math.max(1, memberNames.length || 1));
        var turnRule = canMulti
            ? '请让 2~' + maxSpeakers + ' 位不同成员依次接话（每人只说一句简短口语），可以互相接话、接梗；同一位成员这一轮最多说一条。如果用户明确点名某位成员，让被点名的成员先说，再让另一位成员自然接一句。'
            : '请让这位成员说一句简短口语。';
        base += '\n\n【群语音通话】现在是在语音通话里。' + turnRule
            + ' 按发言顺序每行输出一条，格式严格为：[成员名的消息：说话内容]。'
            + (memberNames.length ? ('成员名必须是这些成员之一：' + memberNames.join('、') + '。') : '成员名必须是群里存在的成员。')
            + ' 不要输出编号、旁白、表情或任何其他文字。';
        if (typeof buildChatPresetPromptSection === 'function') {
            base += buildChatPresetPromptSection(group, 'call_group', 'tail');
        }
        return base;
    }

    function parseReplies(text) {
        var raw = String(text || '').trim();
        var group = session.group;
        var out = [];
        var seen = {};
        var limit = 3;
        if (group && Array.isArray(group.members) && group.members.length) {
            limit = Math.min(limit, group.members.length);
        }
        function addReply(name, body) {
            name = String(name || '').trim();
            body = String(body || '').trim();
            if (!body) return;
            var member = group ? memberOfName(name) : null;
            if (group && Array.isArray(group.members) && group.members.length && !member) return;
            var canon = member ? (member.groupNickname || member.realName || name) : (name || null);
            var key = member ? member.id : canon;
            if (key && seen[key]) return;
            if (key) seen[key] = true;
            out.push({ name: canon, text: body });
        }
        var lines = raw.split(/\r?\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
        lines.forEach(function (line) {
            var cleaned = line.replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').trim();
            var one = cleaned.match(/^\[([^：\[\]]{1,30}?)的消息[：:]\s*([\s\S]*)\]$/);
            if (one) {
                addReply(one[1], one[2]);
                return;
            }
            // 同一行写了多条也能拆开
            var re = /\[([^：\[\]]{1,30}?)的消息[：:]\s*([\s\S]*?)\](?=\s*(?:\[|$))/g;
            var m;
            while ((m = re.exec(cleaned))) addReply(m[1], m[2]);
        });
        if (out.length) return out.slice(0, limit);
        // 兜底：没有按格式输出时，取第一个出现的成员名
        if (group) {
            var found = (group.members || []).find(function (x) {
                return raw.indexOf(x.groupNickname || x.realName) >= 0;
            });
            if (found) {
                var nm = found.groupNickname || found.realName;
                return [{ name: nm, text: raw.replace(nm, '').replace(/^[：:\s]+/, '').trim() }];
            }
        }
        return raw ? [{ name: null, text: raw }] : [];
    }

    async function requestAi(trigger) {
        var group = session.group;
        if (!group || session.aborted) return;
        var cfg = apiConfig();
        if (!cfg.url || !cfg.key || !cfg.model) {
            if (typeof showToast === 'function') showToast('请先在 api 应用中完成设置');
            return;
        }

        var triggerText = trigger || '（请群里的成员自然地接句话）';
        push('user', triggerText);
        if (gvc()) gvc().log('等待回复…');
        var messages = [{ role: 'system', content: buildPrompt() }];
        var hist = session.history.slice();
        if (typeof spliceChatPresetDepthEntries === 'function') {
            try { spliceChatPresetDepthEntries(hist, group, 'call_group'); } catch (e) { /* 忽略 */ }
        }
        hist.forEach(function (h) { messages.push({ role: h.role, content: h.content }); });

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
        if (!text) return [];
        return parseReplies(text);
    }

    function waitMs(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    async function speakReplies(replies) {
        if (!Array.isArray(replies) || !replies.length) return;
        var autoOn = gvc() && typeof gvc().isAutoVoice === 'function' ? gvc().isAutoVoice() : false;
        var canTts = autoOn && window.MinimaxVoice && typeof window.MinimaxVoice.speak === 'function';
        for (var i = 0; i < replies.length; i++) {
            if (session.aborted || !gvc() || !gvc().isActive()) break;
            if (i > 0) await waitMs(canTts ? 220 : 650);
            if (session.aborted || !gvc() || !gvc().isActive()) break;
            var reply = replies[i];
            var text = reply && reply.text;
            if (!text) continue;
            var name = reply.name;
            var mid = memberIdOf(name);
            var cid = originalCharIdOf(name);
            var ava = avatarOf(name);

            gvc().bubble(name || '成员', text, ava);
            if (mid) gvc().setMemberState(mid, 'speaking');
            push('assistant', '[' + (name || '成员') + '的消息：' + text + ']');

            if (!canTts) {
                if (mid) {
                    setTimeout(function () {
                        if (gvc() && gvc().isActive()) gvc().setMemberState(mid, 'idle');
                    }, 900);
                }
                continue;
            }
            try {
                await window.MinimaxVoice.speak(text, cid);
            } catch (e) {
                if (gvc()) gvc().log('语音播放失败：' + String(e && e.message ? e.message : e).slice(0, 60));
            } finally {
                if (mid && gvc() && gvc().isActive()) gvc().setMemberState(mid, 'idle');
            }
        }
    }

    function runTurn(trigger) {
        if (!gvc() || !gvc().isActive()) return;
        var seq = ++session.turnSeq;
        session.busy = true;
        session.queue = session.queue.then(function () {
            if (session.aborted) return;
            return requestAi(trigger).then(function (replies) {
                if (replies && replies.length && !session.aborted) return speakReplies(replies);
            });
        }).catch(function (e) {
            if (gvc()) gvc().log('回复失败：' + String(e.message || e).slice(0, 80));
        }).finally(function () {
            if (seq === session.turnSeq) session.busy = false;
        });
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
            session.turnSeq = 0;
            session.aborted = false;
            session.queue = Promise.resolve();
            controller = new AbortController();
            session.abortSignal = controller.signal;
            // 按“我的语音”设置决定是否默认开麦（保持旧群默认开启；用户点麦克风可手动开关）
            if (group && group.groupUserVoiceEnabled !== false && gvc() && typeof gvc().isMuted === 'function' && !gvc().isMuted()) {
                session.micOn = true;
                startListening();
            }
            // 开场：让群里几位成员自然接话打招呼
            setTimeout(function () { runTurn('通话开始了，请群里的成员们自然地接话打个招呼'); }, 600);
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
            session.turnSeq++;
            session.busy = false;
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
