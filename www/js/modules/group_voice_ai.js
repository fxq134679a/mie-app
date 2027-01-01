/* 群语音 AI 引擎（js/modules/group_voice_ai.js）
   接 GroupVoiceCallBridge 钩子：进通话开场、用户说话/打字触发群聊 AI 回复、
   自动语音开关控制角色 TTS 播报。复用 generateGroupSystemPrompt + buildApiEndpoint。
   不污染正常聊天记录（AI 说话只在通话场景里显示）。 */
(function () {
    'use strict';

    var session = {
        group: null,
        memberIds: null,    // 本次通话邀请的成员 id 列表；null=全员
        history: [],        // [{role:'user'|'assistant', content}]
        busy: false,
        turnSeq: 0,
        queue: Promise.resolve(),
        speechRec: null,
        micOn: false,
        aborted: false,
        startTime: 0,
        callToken: 0,       // 每次通话唯一；旧的异步回调/定时器带着旧 token 会失效
        greetingTimer: null,
        observer: false,
        observerTimer: null,
        observerErrorCount: 0,
        silenceTimer: null,
        ttsSpeaking: false,
        noSrToastShown: false
    };

    function gvc() { return window.GroupVoiceCall; }

    function callMembers() {
        var group = session.group;
        var list = (group && Array.isArray(group.members)) ? group.members : [];
        if (!Array.isArray(session.memberIds)) return list;
        var allow = {};
        session.memberIds.forEach(function (id) { allow[id] = true; });
        return list.filter(function (m) { return m && allow[m.id]; });
    }

    function memberOfName(name) {
        var group = session.group;
        if (!group || !name) return null;
        return callMembers().find(function (x) {
            return (x.groupNickname && x.groupNickname === name)
                || (x.realName && x.realName === name)
                || x.id === name;
        }) || null;
    }

    function originalCharIdOf(name) {
        var group = session.group;
        if (!group || !name) return null;
        var m = callMembers().find(function (x) {
            return (x.groupNickname && x.groupNickname === name) || (x.realName && x.realName === name);
        });
        return m ? (m.originalCharId || m.id) : null;
    }

    function memberIdOf(name) {
        var group = session.group;
        if (!group || !name) return null;
        var m = callMembers().find(function (x) {
            return (x.groupNickname && x.groupNickname === name) || (x.realName && x.realName === name);
        });
        return m ? m.id : null;
    }

    function avatarOf(name) {
        var group = session.group;
        if (!group || !name) return '';
        var m = callMembers().find(function (x) {
            return (x.groupNickname && x.groupNickname === name) || (x.realName && x.realName === name);
        });
        return m ? (m.avatar || '') : '';
    }

    function push(role, content, extra) {
        var item = { role: role, content: content };
        if (extra) {
            for (var k in extra) {
                if (Object.prototype.hasOwnProperty.call(extra, k)) item[k] = extra[k];
            }
        }
        session.history.push(item);
        if (session.history.length > 40) session.history.splice(0, session.history.length - 40);
    }

    function apiConfig(grp) {
        var cfg = (typeof db === 'undefined' || !db) ? null : db.apiSettings;
        var group = (grp === undefined) ? session.group : grp;
        if (group && group.exclusiveApiEnabled && group.exclusiveApiPreset && db && db.apiSettings) {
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
        var memberNames = callMembers()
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
        var allowedMembers = callMembers();
        var out = [];
        var seen = {};
        var limit = 3;
        if (allowedMembers.length) {
            limit = Math.min(limit, allowedMembers.length);
        }
        function addReply(name, body) {
            name = String(name || '').trim();
            body = String(body || '').trim();
            if (!body) return;
            var member = group ? memberOfName(name) : null;
            if (group && allowedMembers.length && !member) return;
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
            var found = allowedMembers.find(function (x) {
                return raw.indexOf(x.groupNickname || x.realName) >= 0;
            });
            if (found) {
                var nm = found.groupNickname || found.realName;
                return [{ name: nm, text: raw.replace(nm, '').replace(/^[：:\s]+/, '').trim() }];
            }
        }
        return raw ? [{ name: null, text: raw }] : [];
    }

    async function requestAi(trigger, opts, token) {
        var group = session.group;
        token = (token === undefined) ? session.callToken : token;
        if (!group || session.aborted || token !== session.callToken) return;
        var cfg = apiConfig();
        if (!cfg.url || !cfg.key || !cfg.model) {
            if (typeof showToast === 'function') showToast('请先在 api 应用中完成设置');
            return;
        }

        var triggerText = trigger || '（请群里的成员自然地接句话）';
        var isSystemTrigger = !!(opts && opts.systemTrigger);
        if (!isSystemTrigger) push('user', triggerText, null);
        if (gvc() && !(isSystemTrigger && opts && opts.observer)) gvc().log('等待回复…');
        var messages = [{ role: 'system', content: buildPrompt() }];
        var hist = session.history.slice();
        if (typeof spliceChatPresetDepthEntries === 'function') {
            try { spliceChatPresetDepthEntries(hist, group, 'call_group'); } catch (e) { /* 忽略 */ }
        }
        hist.forEach(function (h) { messages.push({ role: h.role, content: h.content }); });
        // 系统触发的指令（开场/旁观续聊）只作为本轮最后一条提示，不存进通话历史，避免下一轮 AI 又看到一堆指令
        if (isSystemTrigger) messages.push({ role: 'user', content: triggerText });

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
        if (token !== session.callToken || session.aborted) return [];
        if (!response.ok) throw new Error('API ' + response.status);
        var data = await response.json();
        if (token !== session.callToken || session.aborted) return [];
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

    async function speakReplies(replies, token) {
        if (!Array.isArray(replies) || !replies.length) return;
        token = (token === undefined) ? session.callToken : token;
        if (session.aborted || token !== session.callToken) return;
        var ttsCapable = !!(window.MinimaxVoice && typeof window.MinimaxVoice.speak === 'function');
        var pausedForTts = false;
        try {
            for (var i = 0; i < replies.length; i++) {
                if (session.aborted || token !== session.callToken || !gvc() || !gvc().isActive()) break;
                if (i > 0) await waitMs(ttsCapable ? 220 : 650);
                if (session.aborted || token !== session.callToken || !gvc() || !gvc().isActive()) break;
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

                var autoNow = gvc() && typeof gvc().isAutoVoice === 'function' ? gvc().isAutoVoice() : false;
                var useTts = ttsCapable && autoNow;
                if (useTts && !pausedForTts && session.micOn) {
                    pausedForTts = true;
                    haltRecognition();
                }
                if (!useTts) {
                    if (mid) {
                        setTimeout(function () {
                            if (gvc() && gvc().isActive()) gvc().setMemberState(mid, 'idle');
                        }, 900);
                    }
                    continue;
                }
                try {
                    if (token === session.callToken) session.ttsSpeaking = true;
                    await window.MinimaxVoice.speak(text, cid);
                } catch (e) {
                    if (token === session.callToken && gvc() && gvc().isActive()) {
                        gvc().log('语音播放失败：' + String(e && e.message ? e.message : e).slice(0, 60));
                    }
                } finally {
                    if (token === session.callToken) session.ttsSpeaking = false;
                    if (mid && token === session.callToken && gvc() && gvc().isActive()) gvc().setMemberState(mid, 'idle');
                }
            }
        } finally {
            if (token === session.callToken && !session.aborted && session.micOn
                && !session.ttsSpeaking && !session.speechRec) {
                startListening();
            }
        }
    }

    function clearObserverTimer() {
        if (session.observerTimer) {
            clearTimeout(session.observerTimer);
            session.observerTimer = null;
        }
    }

    /* 用户在旁观中途开口/打字：立刻退出旁观，不再继续自动接话 */
    function leaveObserverByUser() {
        if (!session.observer) return;
        session.observer = false;
        session.observerErrorCount = 0;
        clearObserverTimer();
        if (gvc() && typeof gvc().exitObserver === 'function') gvc().exitObserver(false);
    }

    /* 旁观模式：等上一轮说完、隔几秒再让成员们自己接着聊；用户开麦/关旁观就停 */
    function scheduleObserverTurn(delay, token) {
        clearObserverTimer();
        token = (token === undefined) ? session.callToken : token;
        if (!session.observer || session.aborted || token !== session.callToken) return;
        if (!gvc() || !gvc().isActive()) return;
        var wait = (typeof delay === 'number' && delay >= 0) ? delay : (2600 + Math.random() * 2200);
        session.observerTimer = setTimeout(function () {
            session.observerTimer = null;
            if (!session.observer || session.aborted || token !== session.callToken) return;
            if (!gvc() || !gvc().isActive()) return;
            if (session.busy) { scheduleObserverTurn(1600, token); return; }
            runTurn('【旁观模式】请群里的成员们顺着刚才的话题继续自然地聊天，像平时群聊一样自己聊下去，不要提到“旁观”或“用户在听”，也不要等用户说话。', { systemTrigger: true, observer: true });
        }, wait);
    }

    function runTurn(trigger, opts) {
        if (!gvc() || !gvc().isActive()) return;
        var token = session.callToken;
        var seq = ++session.turnSeq;
        var isObserverTurn = !!(opts && opts.observer);
        session.busy = true;
        session.queue = session.queue.then(function () {
            if (session.aborted || token !== session.callToken) return;
            return requestAi(trigger, opts, token).then(function (replies) {
                if (replies && replies.length && !session.aborted && token === session.callToken) {
                    if (isObserverTurn) session.observerErrorCount = 0;
                    return speakReplies(replies, token);
                }
                if (isObserverTurn) session.observerErrorCount = 0;
            });
        }).catch(function (e) {
            if (isObserverTurn) session.observerErrorCount = (session.observerErrorCount || 0) + 1;
            if (token === session.callToken && !session.aborted && gvc()) {
                gvc().log('回复失败：' + String(e && e.message ? e.message : e).slice(0, 80));
            }
        }).finally(function () {
            if (seq === session.turnSeq && token === session.callToken) session.busy = false;
            if (session.observer && token === session.callToken && !session.aborted) {
                var nextDelay = (isObserverTurn && session.observerErrorCount >= 3) ? 15000 : undefined;
                scheduleObserverTurn(nextDelay, token);
            }
        });
    }

    // ---- 语音识别 ----
    function haltRecognition() {
        if (session.silenceTimer) {
            clearTimeout(session.silenceTimer);
            session.silenceTimer = null;
        }
        var rec = session.speechRec;
        session.speechRec = null;
        if (rec) {
            try {
                rec.onresult = null;
                rec.onerror = null;
                rec.onend = null;
                rec.stop();
            } catch (e) { /* 忽略 */ }
        }
    }

    function startListening() {
        if (!session.micOn || session.ttsSpeaking || session.speechRec) return;
        var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
            if (!session.noSrToastShown && typeof showToast === 'function') {
                session.noSrToastShown = true;
                showToast('当前环境不支持语音识别，请用打字');
            }
            return;
        }
        var rec = new SR();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = localStorage.getItem('voice_lang') || 'zh-CN';
        var finalText = '', interim = '';
        rec.onresult = function (ev) {
            if (session.speechRec !== rec || session.aborted || session.ttsSpeaking) return;
            for (var i = ev.resultIndex; i < ev.results.length; i++) {
                var t = ev.results[i][0].transcript;
                if (ev.results[i].isFinal) finalText += t; else interim = t;
            }
            var input = document.getElementById('gvc-input');
            if (input) input.value = finalText + interim;
            if (session.silenceTimer) clearTimeout(session.silenceTimer);
            session.silenceTimer = setTimeout(function () {
                session.silenceTimer = null;
                if (session.speechRec !== rec || session.aborted || session.ttsSpeaking) return;
                var txt = (finalText + interim).trim();
                if (!txt) return;
                finalText = ''; interim = '';
                if (input) input.value = '';
                leaveObserverByUser();
                if (gvc()) gvc().bubble('', txt);
                runTurn(txt);
            }, 1400);
        };
        rec.onerror = function (e) {
            if (session.speechRec === rec && !session.aborted && gvc()) gvc().log('语音识别：' + e.error);
        };
        rec.onend = function () {
            if (session.speechRec === rec && session.micOn && !session.aborted && !session.ttsSpeaking) {
                try { rec.start(); } catch (x) { /* 忽略 */ }
            }
        };
        session.speechRec = rec;
        try { rec.start(); } catch (e) { session.speechRec = null; }
    }

    function stopListening() {
        session.micOn = false;
        haltRecognition();
    }

    // ---- 群通话总结（按群成员分别记录，不复用单人通话模板） ----
    function pad2(n) { return (n < 10 ? '0' : '') + n; }

    function fmtDuration(sec) {
        sec = Math.max(0, Math.floor(Number(sec) || 0));
        var m = Math.floor(sec / 60), s = sec % 60;
        if (!m) return s + '秒';
        return m + '分' + s + '秒';
    }

    function fmtDateTime(ts) {
        var d = new Date(Number(ts) || Date.now());
        return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function contextLineForSummary(item, myName) {
        if (!item) return '';
        var raw = String(item.content || '');
        if (item.role === 'user') return (myName || '我') + '：' + raw;
        var m = raw.match(/^\[([^：:\[\]]{1,30}?)的消息[：:]\s*([\s\S]*)\]$/);
        if (m) return m[1] + '：' + m[2];
        return raw;
    }

    async function generateGroupCallSummary(group, context) {
        if (!group || !Array.isArray(context) || !context.length) return null;
        var cfg = apiConfig(group);
        if (typeof resolveAuxiliaryApiConfig === 'function') {
            try { cfg = resolveAuxiliaryApiConfig('callSummary', cfg) || cfg; } catch (e) { /* 忽略 */ }
        }
        if (!cfg || !cfg.url || !cfg.key || !cfg.model) return null;
        var url = String(cfg.url).replace(/\/+$/, '');
        var provider = cfg.provider || 'openai';
        var isGemini = provider === 'gemini';
        var myName = (group.me && group.me.nickname) || (typeof db !== 'undefined' && db && db.myName) || '我';
        var myPersona = (group.me && (group.me.persona || group.me.personality)) || '';
        if (myPersona.length > 120) myPersona = myPersona.slice(0, 120) + '…';
        var members = (Array.isArray(group.members) ? group.members : []).map(function (m) {
            if (!m) return '';
            var nm = m.groupNickname || m.realName || m.name || '成员';
            var real = m.realName && m.realName !== nm ? '（本名：' + m.realName + '）' : '';
            var persona = String(m.persona || m.personality || '').replace(/\s+/g, ' ').trim();
            if (persona.length > 160) persona = persona.slice(0, 160) + '…';
            return '- ' + nm + real + (persona ? '：' + persona : '');
        }).filter(Boolean);

        var transcript = context.map(function (m) {
            var line = contextLineForSummary(m, myName);
            if (line.length > 900) line = line.slice(0, 900) + '…';
            return line;
        }).join('\n');

        var prompt = '请根据下面的群语音通话记录，写一段简短的客观总结。\n\n';
        prompt += '群聊：' + (group.name || '群聊') + '\n';
        prompt += '群成员：\n' + (members.length ? members.join('\n') : '- 群成员') + '\n';
        prompt += '我：' + myName + (myPersona ? '（' + myPersona + '）' : '') + '\n\n';
        prompt += '通话记录：\n' + transcript + '\n\n';
        prompt += '要求：\n';
        prompt += '1. 用第三人称客观记录，按时间顺序说清楚群语音里聊了什么。\n';
        prompt += '2. 提到具体发言时写清是哪位成员说的，不要把不同成员混成一个人。\n';
        prompt += '3. 不升华、不评价，不要包含“通话记录如下”之类的废话，直接输出总结内容。\n';

        var requestBody = isGemini
            ? { contents: [{ role: 'user', parts: [{ text: prompt }] }] }
            : { model: cfg.model, messages: [{ role: 'user', content: prompt }], stream: false };
        var endpoint = buildApiEndpoint(url, provider, cfg.model,
            (typeof getRandomValue === 'function' ? getRandomValue(cfg.key) : cfg.key), false);
        var headers = isGemini
            ? { 'Content-Type': 'application/json' }
            : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key };
        try {
            var response = await fetch(endpoint, { method: 'POST', headers: headers, body: JSON.stringify(requestBody) });
            if (!response.ok) return null;
            var data = await response.json();
            var text = '';
            if (isGemini) {
                var c = data.candidates && data.candidates[0];
                text = c && c.content && c.content.parts ? c.content.parts.map(function (p) { return p.text || ''; }).join('') : '';
            } else {
                text = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
            }
            return String(text || '').trim() || null;
        } catch (e) {
            console.warn('群通话总结生成失败:', e);
            return null;
        }
    }

    window.generateGroupCallSummary = generateGroupCallSummary;

    // ---- 通话归档 ----
    function archiveCall(info) {
        var group = session.group;
        if (!group) return;
        var context = (session.history || [])
            .filter(function (h) {
                return h && !h.systemTrigger && !/^（[\s\S]*）$/.test(String(h.content || ''));
            })
            .map(function (h) {
                return {
                    role: h.role === 'user' ? 'user' : 'ai',
                    type: 'text',
                    content: h.content,
                    timestamp: Date.now()
                };
            });
        var canSummarize = context.length > 0 && typeof generateGroupCallSummary === 'function';
        var record = {
            id: 'gvc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            startTime: session.startTime || Date.now(),
            duration: (info && info.duration) || 0,
            type: 'voice',
            groupVoice: true,
            context: context,
            summary: '',
            summaryStatus: canSummarize ? 'pending' : 'none'
        };
        if (!group.callHistory) group.callHistory = [];
        group.callHistory.push(record);

        var dateStr = fmtDateTime(record.startTime);
        var durationStr = fmtDuration(record.duration);
        var logMsg = {
            id: 'gvcmsg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            role: 'assistant',
            content: '[群语音通话已结束：' + dateStr + '；' + durationStr + '；点击查看通话记录]',
            timestamp: Date.now(),
            groupVoiceLog: true,
            callRecordId: record.id,
            callDuration: durationStr,
            callDateStr: dateStr
        };
        record.logMessageId = logMsg.id;
        if (!Array.isArray(group.history)) group.history = [];
        group.history.push(logMsg);

        if (typeof saveData === 'function') {
            try { saveData(); } catch (e) { /* 忽略 */ }
        }
        if (typeof currentChatType !== 'undefined' && currentChatType === 'group'
            && typeof currentChatId !== 'undefined' && currentChatId === group.id
            && typeof renderMessages === 'function') {
            try { renderMessages(false, true); } catch (e) { /* 忽略 */ }
        }

        function finishSummary(summary) {
            if (typeof window.GroupVoiceCall !== 'undefined' && window.GroupVoiceCall.applyRecordSummary) {
                window.GroupVoiceCall.applyRecordSummary(group.id, record.id, summary || null);
            } else {
                if (summary) { record.summary = String(summary).trim(); record.summaryStatus = 'done'; }
                else record.summaryStatus = 'failed';
                if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* 忽略 */ } }
            }
        }

        if (canSummarize) {
            Promise.resolve()
                .then(function () { return generateGroupCallSummary(group, context); })
                .then(function (summary) { finishSummary(summary); })
                .catch(function () { finishSummary(null); });
        }
    }

    // ---- GroupVoiceCallBridge ----
    var controller = new AbortController();

    window.GroupVoiceCallBridge = {
        onOpen: function (group, memberIds) {
            session.callToken = (session.callToken || 0) + 1;
            var token = session.callToken;
            if (session.greetingTimer) {
                clearTimeout(session.greetingTimer);
                session.greetingTimer = null;
            }
            stopListening();
            session.ttsSpeaking = false;
            session.noSrToastShown = false;
            session.group = group;
            session.memberIds = Array.isArray(memberIds) ? memberIds.slice() : null;
            session.history = [];
            session.startTime = Date.now();
            session.busy = false;
            session.turnSeq = 0;
            session.aborted = false;
            session.observer = false;
            session.observerErrorCount = 0;
            clearObserverTimer();
            session.queue = Promise.resolve();
            controller = new AbortController();
            session.abortSignal = controller.signal;
            // 按“我的语音”设置决定是否默认开麦（保持旧群默认开启；用户点麦克风可手动开关）
            if (group && group.groupUserVoiceEnabled !== false && gvc() && typeof gvc().isMuted === 'function' && !gvc().isMuted()) {
                session.micOn = true;
                startListening();
            }
            // 开场：让群里几位成员自然接话打招呼（只是触发词，不算用户说过的话，不写进通话记录/总结）
            session.greetingTimer = setTimeout(function () {
                session.greetingTimer = null;
                if (token !== session.callToken || session.aborted || !gvc() || !gvc().isActive()) return;
                runTurn('通话开始了，请群里的成员们自然地接话打个招呼', { systemTrigger: true });
            }, 600);
        },

        onUserText: function (text) {
            leaveObserverByUser();
            runTurn(text);
        },

        onObserverChange: function (on) {
            session.observer = !!on;
            session.observerErrorCount = 0;
            clearObserverTimer();
            if (session.observer) {
                scheduleObserverTurn(450, session.callToken);
            }
        },

        onAutoVoiceChange: function (on) {
            if (!on && session.ttsSpeaking && window.MinimaxVoice && typeof window.MinimaxVoice.stop === 'function') {
                try { window.MinimaxVoice.stop(); } catch (e) { /* 忽略 */ }
            }
        },

        onMute: function (muted) {
            if (muted) stopListening();
        },

        onMuteToggle: function (muted) {
            if (muted) stopListening();
            else { session.micOn = true; if (!session.ttsSpeaking) startListening(); }
        },

        onMicToggle: function (on) {
            session.micOn = !!on;
            if (on) { if (!session.ttsSpeaking) startListening(); } else stopListening();
        },

        onAbort: function () {
            session.aborted = true;
            session.callToken = (session.callToken || 0) + 1;
            session.turnSeq++;
            session.busy = false;
            session.observer = false;
            clearObserverTimer();
            if (session.greetingTimer) {
                clearTimeout(session.greetingTimer);
                session.greetingTimer = null;
            }
            controller.abort();
            stopListening();
            session.ttsSpeaking = false;
            if (window.MinimaxVoice && typeof window.MinimaxVoice.stop === 'function') {
                try { window.MinimaxVoice.stop(); } catch (e) { /* 忽略 */ }
            }
            session.group = null;
            session.memberIds = null;
            session.history = [];
        },

        onClose: function (info) {
            // 归档必须先于 onAbort 清空 history（骨架里 onClose 在 onAbort 之前调用）
            archiveCall(info);
        }
    };
})();
