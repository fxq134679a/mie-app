/* 删除好友（软删除）与好友申请恢复
 * ------------------------------------------------------------------
 * 与「全平台删除」不同：这里只切断好友关系，角色设置/总结/日记/信/记忆都保留。
 * - 删除那一刻调一次 AI，记录角色被删后的反应，并预生成「之后重新加好友」的验证消息与延后时间
 * - 之后不再后台调 API；到点只把已预生成的好友申请放进「新的朋友」
 * - 用户主动从档案加回、或在新的朋友里接受申请时，各触发一次 AI 回复
 * - 用户拒绝申请时，调一次 AI 生成下一次申请（不显示聊天消息）
 */
(function () {
    const FIRST_MIN_MIN = 30;          // 首次重新申请：30 分钟
    const FIRST_MAX_MIN = 12 * 60;     // ~12 小时
    const RETRY_MIN_MIN = 2 * 60;      // 被拒后：2 小时
    const RETRY_MAX_MIN = 24 * 60;     // ~24 小时
    const FIRST_FALLBACK_MIN = 120;
    const RETRY_FALLBACK_MIN = 8 * 60;
    const MAX_LOG = 12;
    let tickerStarted = false;

    function now() { return Date.now(); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function chars() {
        return Array.isArray(window.db && db.characters) ? db.characters : [];
    }
    function findChar(charId) {
        return chars().find(c => c && String(c.id) === String(charId)) || null;
    }
    function isRemoved(chat) {
        return !!(chat && chat.friendRemoved);
    }
    function cleanText(s, max) {
        const t = String(s == null ? '' : s)
            .replace(/\r?\n+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return max ? t.slice(0, max) : t;
    }
    function clampMinutes(v, min, max, fallback) {
        const n = Number(v);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, Math.round(n)));
    }
    function appendLog(char, entry) {
        if (!Array.isArray(char.friendRelationLog)) char.friendRelationLog = [];
        char.friendRelationLog.push(entry);
        if (char.friendRelationLog.length > MAX_LOG) {
            char.friendRelationLog = char.friendRelationLog.slice(-MAX_LOG);
        }
    }
    function displayName(char) {
        return (char && (char.remarkName || char.realName || char.name)) || 'TA';
    }
    function relationLogText(char) {
        const list = Array.isArray(char && char.friendRelationLog) ? char.friendRelationLog.slice(-6) : [];
        if (!list.length) return '';
        const who = (char && char.myName) || '对方';
        const lines = list.map(it => {
            if (!it) return '';
            if (it.type === 'deleted') return `${who}把你删除好友。你当时的反应：${it.reaction || '（还没来得及细想）'}`;
            if (it.type === 'rejected') return `你发过好友申请（验证消息：「${it.intro || ''}」），被${who}拒绝。你当时的反应：${it.reaction || '（有些失落）'}`;
            if (it.type === 'accepted') return `${who}接受了你主动发来的好友申请（验证消息：「${it.intro || ''}」），你们重新成为好友。`;
            if (it.type === 'manual_restore') return `${who}主动把你重新加回好友，并重新开启了聊天。`;
            return '';
        }).filter(Boolean);
        return lines.length ? `【你们之间刚发生的事】\n${lines.join('\n')}` : '';
    }
    function transcript(char, n) {
        const list = (char && Array.isArray(char.history) ? char.history : [])
            .filter(m => m && (m.role === 'user' || m.role === 'assistant'))
            .slice(-(n || 24));
        const name = displayName(char);
        return list.map(m => {
            const raw = typeof m.content === 'string' ? m.content : '';
            const wrapped = raw.match(/^\[([^：]{1,20})的消息[：:]([\s\S]*)\]$/);
            const body = wrapped ? wrapped[2] : raw;
            return `${m.role === 'user' ? (char.myName || '对方') : name}：${body}`;
        }).join('\n');
    }
    function buildBaseSystem(char) {
        try {
            const wb = (typeof wbRunForChat === 'function')
                ? wbRunForChat(char, 'private', (char.history || []).slice(-20), (char.history || []).length)
                : null;
            return (typeof generatePrivateSystemPrompt === 'function') ? generatePrivateSystemPrompt(char, wb) : '';
        } catch (e) {
            return '';
        }
    }
    function resolveApi(char) {
        let api = Object.assign({}, (window.db && db.apiSettings) || {});
        try {
            if (char && char.exclusiveApiEnabled && char.exclusiveApiPreset && Array.isArray(db.apiPresets)) {
                const preset = db.apiPresets.find(p => p && p.name === char.exclusiveApiPreset);
                if (preset && preset.data) {
                    api.url = preset.data.apiUrl || api.url;
                    api.key = preset.data.apiKey || api.key;
                    api.model = char.exclusiveModel || preset.data.model || api.model;
                    api.provider = preset.data.provider || api.provider;
                    api.temperatureEnabled = preset.data.temperatureEnabled !== undefined ? preset.data.temperatureEnabled : api.temperatureEnabled;
                    api.temperature = preset.data.temperature !== undefined ? preset.data.temperature : api.temperature;
                }
            }
            if (char && char.charTempEnabled && Number.isFinite(Number(char.charTemperature))) {
                api.temperatureEnabled = true;
                api.temperature = Number(char.charTemperature);
            }
        } catch (e) { }
        if (!api.url || !api.key || !api.model) return null;
        return api;
    }
    function extractApiText(json, isGemini) {
        if (!json) return '';
        if (isGemini) {
            const c = (json.candidates || [])[0] || {};
            const parts = (c.content && c.content.parts) || [];
            return parts.map(p => (p && p.text) || '').join('');
        }
        const choice = (json.choices || [])[0] || {};
        if (choice.message && typeof choice.message.content === 'string') return choice.message.content;
        if (choice.message && Array.isArray(choice.message.content)) {
            return choice.message.content.map(p => (p && p.text) || '').join('');
        }
        if (typeof choice.text === 'string') return choice.text;
        if (typeof json.output_text === 'string') return json.output_text;
        return '';
    }
    async function callModel(char, sys, user) {
        const api = resolveApi(char);
        if (!api) return null;
        const endpoint = (typeof buildApiEndpoint === 'function')
            ? buildApiEndpoint(api.url, api.provider, api.model, api.key, false)
            : String(api.url).replace(/\/$/, '') + '/chat/completions';
        const isGemini = api.provider === 'gemini';
        const headers = isGemini
            ? { 'Content-Type': 'application/json' }
            : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + api.key };
        const temp = (api.temperatureEnabled && Number.isFinite(Number(api.temperature))) ? Number(api.temperature) : 0.9;
        const body = isGemini
            ? { contents: [{ role: 'user', parts: [{ text: sys + '\n\n' + user }] }], generationConfig: { temperature: temp } }
            : { model: api.model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], temperature: temp, stream: false };
        const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { } }, 60000) : null;
        try {
            const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined });
            if (!res.ok) throw new Error('API ' + res.status);
            const json = await res.json();
            return String(extractApiText(json, isGemini) || '');
        } finally {
            if (timer) clearTimeout(timer);
        }
    }
    function parseJson(text) {
        const raw = String(text || '').replace(/```json|```/g, '').trim();
        const m = raw.match(/\{[\s\S]*\}/);
        if (!m) return null;
        try { return JSON.parse(m[0]); } catch (e) { }
        // 模型偶尔会在 JSON 前后加解释；再尝试逐对截取最外层花括号
        const start = raw.indexOf('{');
        const end = raw.lastIndexOf('}');
        if (start >= 0 && end > start) {
            try { return JSON.parse(raw.slice(start, end + 1)); } catch (e) { }
        }
        return null;
    }
    function safeIntro(s, fallback) {
        const t = cleanText(s, 80);
        return t || fallback;
    }

    /* ===== 删除时选择：全平台删除 / 删除好友 ===== */
    function askDeleteChoice() {
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.className = 'friend-choice-overlay';
            overlay.innerHTML = `
                <div class="friend-choice-sheet" role="dialog" aria-modal="true" aria-label="删除好友">
                    <div class="friend-choice-grab"></div>
                    <div class="friend-choice-options">
                        <button type="button" class="friend-choice-option is-all" data-choice="all">
                            <span class="friend-choice-icon">
                                <svg viewBox="0 0 64 64" aria-hidden="true">
                                    <path d="M11 18h42"/>
                                    <path d="M24 18v-5.5c0-2 1.6-3.5 3.5-3.5h9c2 0 3.5 1.6 3.5 3.5V18"/>
                                    <path d="M17 19h30l-2.2 34.5c-.2 3.3-2.9 5.8-6.2 5.8H25.4c-3.3 0-6-2.5-6.2-5.8L17 19Z"/>
                                    <path class="fc-accent" d="M27 29v20M37 29v20"/>
                                </svg>
                            </span>
                            <span class="friend-choice-label">全平台删除</span>
                        </button>
                        <button type="button" class="friend-choice-option is-soft" data-choice="soft">
                            <span class="friend-choice-icon">
                                <svg viewBox="0 0 64 64" aria-hidden="true">
                                    <circle cx="24" cy="20" r="9.5"/>
                                    <path d="M7 52c1.2-10 8.5-15 17-15 3.4 0 6.5.7 9.1 2"/>
                                    <path class="fc-accent" d="M42 48h15"/>
                                </svg>
                            </span>
                            <span class="friend-choice-label">删除好友</span>
                        </button>
                    </div>
                    <button type="button" class="friend-choice-cancel">取消</button>
                </div>`;
            document.body.appendChild(overlay);
            let done = false;
            const finish = val => { if (done) return; done = true; overlay.remove(); resolve(val); };
            overlay.querySelectorAll('[data-choice]').forEach(btn => {
                btn.addEventListener('click', () => finish(btn.dataset.choice));
            });
            overlay.querySelector('.friend-choice-cancel').addEventListener('click', () => finish(null));
            overlay.addEventListener('click', e => { if (e.target === overlay) finish(null); });
        });
    }

    /* ===== 软删除 ===== */
    function clearBlockFlags(char) {
        char.blockedByMe = false;
        char.blockedAt = 0;
        char.blockedByChar = false;
        char.blockedByCharAt = 0;
        char.blockedByCharReason = '';
        char.blockedByCharPleadAt = 0;
        char.blockedByCharJustFreed = false;
        char.blockReleasedJustFreed = false;
        char.blockedPleadAt = 0;
    }
    function cleanupOldBigRequests(charId) {
        try {
            if (!Array.isArray(db.altRequests)) return;
            db.altRequests = db.altRequests.filter(r => !(r && r.isBigAccount && String(r.ownerId) === String(charId) && r.status === 'pending'));
        } catch (e) { }
    }
    function makeRequestId(char, attempt) {
        return `fr_${char.id}_${attempt}_${now()}_${Math.floor(Math.random() * 1000)}`;
    }

    async function generateAfterDelete(char, token) {
        let data = null;
        try {
            const who = char.myName || '对方';
            const name = displayName(char);
            let sys = buildBaseSystem(char);
            sys += `\n\n[system: 现在是「被删除好友后的真实反应与下一步」环节，不是普通聊天，这段内容不会直接显示在聊天界面。
${who}刚刚把你从好友列表里删除了。你已经知道：你们现在不是好友，你发的消息她收不到，她也发不了消息给你。
请完全按照「${name}」的人设、你们的关系、最近聊天和记忆来想：你此刻的真实反应，以及你打算多久之后用自己的这个号重新申请加她好友、验证消息怎么写。
要求：
1. 不要立刻申请：delayMinutes 必须在 30 到 720 之间（30 分钟到 12 小时），按你的性格、关系、当前情绪和现实作息自然决定。
2. intro 是好友申请验证消息，1~2 句，口语、符合人设，不超过 60 字；不写旁白，不要提到系统、API、删除好友功能、模拟。
3. reaction 写你被删后的真实反应（可以嘴硬、难过、生气、困惑、反思等），1~2 句，不超过 100 字。
4. 只输出 JSON，不要解释：{"delayMinutes":数字,"intro":"...","reaction":"..."}`;
            const user = `【最近的聊天记录】\n${transcript(char, 24) || '（暂时没有聊天记录）'}\n\n${relationLogText(char)}\n\n[事件] ${who}刚刚把你删除好友。`;
            const text = await callModel(char, sys, user);
            data = parseJson(text);
        } catch (e) {
            console.warn('[friend_relation] 删除后生成好友申请失败:', e);
        }
        if (!char || !findChar(char.id) || !char.friendRemoved || char.friendDeleteToken !== token) return;
        const req = char.friendRequest;
        if (req && req.status === 'scheduled') {
            const minutes = clampMinutes(data && data.delayMinutes, FIRST_MIN_MIN, FIRST_MAX_MIN, FIRST_FALLBACK_MIN);
            const fallbackIntro = '加回我一下。';
            req.dueAt = (Number(char.friendDeletedAt) || now()) + minutes * 60000;
            req.intro = safeIntro(data && data.intro, fallbackIntro);
            req.generating = false;
            req.updatedAt = now();
        }
        if (data && data.reaction) {
            const log = Array.isArray(char.friendRelationLog) ? char.friendRelationLog : [];
            for (let i = log.length - 1; i >= 0; i--) {
                if (log[i] && log[i].type === 'deleted') { log[i].reaction = cleanText(data.reaction, 140); break; }
            }
        } else if (req && req.generating === false) {
            // 没有模型时也保留一条最简反应，后续提示词可读
            const log = Array.isArray(char.friendRelationLog) ? char.friendRelationLog : [];
            for (let i = log.length - 1; i >= 0; i--) {
                if (log[i] && log[i].type === 'deleted' && !log[i].reaction) { log[i].reaction = '被删好友后有些难受，想之后再把她加回来。'; break; }
            }
        }
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { }
        tickDue(true);
    }

    async function softDeleteFriend(charId) {
        const char = findChar(charId);
        if (!char) return false;
        const t = now();
        char.friendRemoved = true;
        char.friendDeletedAt = t;
        const token = `fd_${t}_${Math.random().toString(36).slice(2, 7)}`;
        char.friendDeleteToken = token;
        clearBlockFlags(char);
        cleanupOldBigRequests(char.id);
        char.friendRelationPrompt = '';
        if (!Array.isArray(char.friendRelationLog)) char.friendRelationLog = [];
        appendLog(char, { type: 'deleted', at: t, reaction: '' });
        char.friendRequest = {
            id: makeRequestId(char, 1),
            status: 'scheduled',
            attempt: 1,
            dueAt: t + FIRST_FALLBACK_MIN * 60000,
            intro: '加回我一下。',
            createdAt: t,
            generating: true,
            updatedAt: t
        };
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        try { if (window.MieAltsCenter && typeof window.MieAltsCenter.refreshBadge === 'function') window.MieAltsCenter.refreshBadge(); } catch (e) { }
        try { if (window.MieBadgeSync) window.MieBadgeSync.update(); } catch (e) { }
        try {
            if (typeof currentChatId !== 'undefined' && String(currentChatId) === String(char.id) && typeof renderCharBlockBanner === 'function') {
                renderCharBlockBanner(char);
            }
        } catch (e) { }
        generateAfterDelete(char, token).catch(() => { });
        return true;
    }

    /* ===== 到点转成「待处理好友申请」（纯本地，不调 API） ===== */
    function tickDue(save) {
        let changed = false;
        const t = now();
        chars().forEach(char => {
            if (!char || !char.friendRemoved) return;
            const req = char.friendRequest;
            if (!req || req.status !== 'scheduled') return;
            if (Number(req.dueAt) > 0 && Number(req.dueAt) <= t) {
                req.status = 'pending';
                req.createdAt = Number(req.dueAt) || t;
                changed = true;
            }
        });
        if (changed && save && typeof saveData === 'function') {
            try { saveData(); } catch (e) { }
        }
        return changed;
    }
    function pendingRequests() {
        tickDue(false);
        const out = [];
        chars().forEach(char => {
            if (!char || !char.friendRemoved) return;
            const req = char.friendRequest;
            if (!req || req.status !== 'pending') return;
            out.push({
                id: req.id,
                kind: 'friend_restore',
                charId: char.id,
                ownerId: char.id,
                name: displayName(char),
                avatar: char.avatar || '',
                intro: req.intro || '加回我一下。',
                via: '通过搜索添加',
                status: 'pending',
                createdAt: Number(req.createdAt || req.dueAt) || now(),
                attempt: req.attempt || 1
            });
        });
        out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        return out;
    }
    function findCharByReqId(reqId) {
        tickDue(false);
        return chars().find(c => c && c.friendRemoved && c.friendRequest && c.friendRequest.id === reqId) || null;
    }

    /* ===== 同意申请 / 主动从档案加回 / 拒绝申请 ===== */
    function buildRestorePrompt(char, reason, req) {
        const who = char.myName || '对方';
        const logText = relationLogText(char);
        const extra = reason === 'accept'
            ? `${who}刚刚通过了你主动发来的好友申请（验证消息：「${(req && req.intro) || ''}」），你们重新成为好友。`
            : `${who}刚刚主动在角色档案里把你重新加回了好友，并重新开启了和你的聊天。`;
        return `${logText ? logText + '\n\n' : ''}【刚刚发生的事】${extra}请读取这件事的完整经过（被删好友、后来重新加回），按你的人格和你们的关系自然回应。不要提系统、模拟、删除好友功能，不要写旁白。`;
    }
    function appendSystemDisplay(char, text) {
        if (!Array.isArray(char.history)) char.history = [];
        const t = now();
        const msg = {
            id: `msg_${t}_${Math.random().toString(36).slice(2, 7)}`,
            role: 'system',
            content: `[system-display:${text}]`,
            timestamp: t,
            isContextDisabled: true
        };
        char.history.push(msg);
        return msg;
    }
    function kickRestoreReply(char) {
        try {
            if (typeof getAiReply === 'function') {
                setTimeout(() => {
                    try { getAiReply(char.id, 'private', true); } catch (e) { console.warn('[friend_relation] 恢复后回复失败:', e); }
                }, 0);
            }
        } catch (e) { }
    }

    async function acceptRequest(reqId) {
        const char = findCharByReqId(reqId);
        if (!char) return null;
        const req = char.friendRequest;
        if (!req || req.status !== 'pending') return null;
        const t = now();
        const info = { intro: req.intro || '', attempt: req.attempt || 1 };
        char.friendRemoved = false;
        char.friendDeletedAt = 0;
        char.friendDeleteToken = '';
        char.friendRequest = null;
        appendLog(char, { type: 'accepted', at: t, intro: info.intro, attempt: info.attempt });
        appendSystemDisplay(char, '我们已成功加为好友，现在可以开始聊天了');
        char.friendRelationPrompt = buildRestorePrompt(char, 'accept', info);
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        try { if (window.MieAltsCenter && typeof window.MieAltsCenter.refreshBadge === 'function') window.MieAltsCenter.refreshBadge(); } catch (e) { }
        try { if (window.MieBadgeSync) window.MieBadgeSync.update(); } catch (e) { }
        try {
            if (typeof renderCharBlockBanner === 'function') renderCharBlockBanner(char);
            if (typeof currentChatId !== 'undefined' && String(currentChatId) === String(char.id) && typeof renderMessages === 'function') {
                const room = document.getElementById('chat-room-screen');
                if (room && room.classList.contains('active')) renderMessages(false, true);
            }
        } catch (e) { }
        kickRestoreReply(char);
        return char;
    }

    async function generateAfterReject(char, reqId, attempt, prevIntro) {
        let data = null;
        try {
            const who = char.myName || '对方';
            const name = displayName(char);
            let sys = buildBaseSystem(char);
            sys += `\n\n[system: 现在是「好友申请被拒绝后的真实反应与下一步」环节，不是普通聊天，这段内容不会直接显示在聊天界面。
你刚刚用自己的号向${who}发了好友申请（验证消息：「${prevIntro || ''}」），但被${who}拒绝了。你已经知道她拒绝了。
请完全按照「${name}」的人设、你们的关系、最近聊天和记忆来想：你此刻的真实反应，以及你之后是否/何时再发一次好友申请、验证消息怎么写。
要求：
1. 被拒后不要立刻再申请：delayMinutes 必须在 120 到 1440 之间（2 小时到 24 小时），结合性格、关系、情绪、作息自然决定。
2. intro 是下一次好友申请的验证消息，1~2 句，口语、符合人设，不超过 60 字；不写旁白，不要提到系统、API、删除好友功能、模拟。
3. reaction 写你被拒后的真实反应，1~2 句，不超过 100 字。
4. 只输出 JSON，不要解释：{"delayMinutes":数字,"intro":"...","reaction":"..."}`;
            const user = `【最近的聊天记录】\n${transcript(char, 24) || '（暂时没有聊天记录）'}\n\n${relationLogText(char)}\n\n[事件] ${who}拒绝了你刚刚发去的好友申请（验证消息：「${prevIntro || ''}」）。`;
            const text = await callModel(char, sys, user);
            data = parseJson(text);
        } catch (e) {
            console.warn('[friend_relation] 被拒后生成好友申请失败:', e);
        }
        if (!char || !findChar(char.id) || !char.friendRemoved) return;
        const req = char.friendRequest;
        if (!req || req.id !== reqId || req.status !== 'scheduled') return;
        const minutes = clampMinutes(data && data.delayMinutes, RETRY_MIN_MIN, RETRY_MAX_MIN, RETRY_FALLBACK_MIN);
        const fallbackIntro = cleanText(prevIntro) ? '再考虑一下，加回我好吗？' : '加回我一下。';
        req.dueAt = now() + minutes * 60000;
        req.intro = safeIntro(data && data.intro, fallbackIntro);
        req.generating = false;
        req.updatedAt = now();
        if (data && data.reaction) {
            const log = Array.isArray(char.friendRelationLog) ? char.friendRelationLog : [];
            for (let i = log.length - 1; i >= 0; i--) {
                if (log[i] && log[i].type === 'rejected' && !log[i].reaction) { log[i].reaction = cleanText(data.reaction, 140); break; }
            }
        } else {
            const log = Array.isArray(char.friendRelationLog) ? char.friendRelationLog : [];
            for (let i = log.length - 1; i >= 0; i--) {
                if (log[i] && log[i].type === 'rejected' && !log[i].reaction) { log[i].reaction = '被拒绝后还是想再试一次。'; break; }
            }
        }
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { }
        tickDue(true);
    }

    async function rejectRequest(reqId) {
        const char = findCharByReqId(reqId);
        if (!char) return false;
        const prev = char.friendRequest;
        if (!prev || prev.status !== 'pending') return false;
        const t = now();
        const attempt = Number(prev.attempt) || 1;
        const nextAttempt = attempt + 1;
        const prevIntro = prev.intro || '';
        appendLog(char, { type: 'rejected', at: t, intro: prevIntro, attempt, reaction: '' });
        const nextReq = {
            id: makeRequestId(char, nextAttempt),
            status: 'scheduled',
            attempt: nextAttempt,
            dueAt: t + RETRY_FALLBACK_MIN * 60000,
            intro: '再考虑一下，加回我好吗？',
            createdAt: t,
            generating: true,
            updatedAt: t
        };
        char.friendRequest = nextReq;
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        try { if (window.MieAltsCenter && typeof window.MieAltsCenter.refreshBadge === 'function') window.MieAltsCenter.refreshBadge(); } catch (e) { }
        try { if (window.MieBadgeSync) window.MieBadgeSync.update(); } catch (e) { }
        generateAfterReject(char, nextReq.id, nextAttempt, prevIntro).catch(() => { });
        return true;
    }

    async function restoreFromProfile(charId) {
        const char = findChar(charId);
        if (!char || !char.friendRemoved) return null;
        const t = now();
        char.friendRemoved = false;
        char.friendDeletedAt = 0;
        char.friendDeleteToken = '';
        char.friendRequest = null;
        if (char.cHidden) char.cHidden = false;
        if (char.unreadCount) char.unreadCount = 0;
        char.chatRestoredAt = t;
        appendLog(char, { type: 'manual_restore', at: t });
        char.friendRelationPrompt = buildRestorePrompt(char, 'manual', null);
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        try { if (window.MieAltsCenter && typeof window.MieAltsCenter.refreshBadge === 'function') window.MieAltsCenter.refreshBadge(); } catch (e) { }
        try { if (window.MieBadgeSync) window.MieBadgeSync.update(); } catch (e) { }
        kickRestoreReply(char);
        return char;
    }

    function startTicker() {
        if (tickerStarted) return;
        tickerStarted = true;
        const run = () => {
            const changed = tickDue(true);
            if (!changed) return;
            try { if (window.MieAltsCenter && typeof window.MieAltsCenter.refreshBadge === 'function') window.MieAltsCenter.refreshBadge(); } catch (e) { }
            try {
                const screen = document.getElementById('alt-requests-screen');
                if (screen && screen.classList.contains('active') && window.MieAltsCenter && typeof window.MieAltsCenter.renderRequests === 'function') {
                    window.MieAltsCenter.renderRequests();
                }
            } catch (e) { }
            try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        };
        setInterval(run, 20000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
        window.addEventListener('focus', run);
        run();
    }

    window.MieFriendRelation = {
        isRemoved,
        askDeleteChoice,
        softDeleteFriend,
        acceptRequest,
        rejectRequest,
        restoreFromProfile,
        pendingRequests,
        tickDue,
        findCharByReqId,
        _buildBaseSystem: buildBaseSystem,
        _cleanup: function () { tickerStarted = false; }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startTicker);
    } else {
        startTicker();
    }
})();