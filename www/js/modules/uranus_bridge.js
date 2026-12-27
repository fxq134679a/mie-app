/* ============================================================
   uranus_bridge.js — MIE × Uranus iMessage 联动（按角色绑定号码）
   MIE 是本体：角色设定 / 提示词 / 世界书 / 聊天记录 / 记忆 / 模型
   都以 MIE 为准；Uranus 只当「MIE 被划掉时的 iMessage 收发员」。

   绑定：每个角色自己带一个「iMessage 号码」（Uranus 原本的 Photon 线路手机号），
   在角色的「角色设置 → iMessage 号码」里选；绑了哪个号码，这个角色就通过
   那条线路在 iMessage 里收发。设置 App 里只留服务器地址 / 联动口令 / 开关 / 状态 / 测试。

   这个模块干三件事：
     ① 角色设定 + 提示词 + 世界书 + 最近聊天记录 + 模型配置发生变化时，
        推给本机 Uranus（POST /api/bridge/ensure → /api/bridge/sync）
     ② 每 3.5 秒（回到前台立刻）拉一次 iMessage 期间新聊的消息
        （POST /api/bridge/pull），补进该角色的 chat.history，微信里直接能看到
     ③ 设置页折叠组 + 角色设置里的号码选择面板

   全局配置存在 db.uranusBridge；每个角色的绑定存在 chat.imessageBridge。
   ============================================================ */
(function () {
    'use strict';

    const LOG = '[UranusBridge]';
    const PULL_MS = 3500;
    const FULL_SYNC_MS = 60000;

    let ticking = false;
    let timer = null;
    let lastStatus = '';
    let lastUiRefresh = 0;
    let lastChatUiRefresh = 0;
    let pickerChatId = '';
    let pickerLines = [];

    /* ---------------- 配置 ---------------- */

    function cfg() {
        if (typeof db === 'undefined' || !db) return null;
        let c = db.uranusBridge;
        if (!c || typeof c !== 'object') {
            c = {};
            db.uranusBridge = c;
        }
        if (c.enabled === undefined) c.enabled = false;
        if (typeof c.url !== 'string') c.url = '';
        if (typeof c.token !== 'string') c.token = '';
        if (!Array.isArray(c.lines)) c.lines = [];
        return c;
    }

    function saveCfg() {
        try {
            if (typeof window.persistGlobalKeysNow === 'function') {
                window.persistGlobalKeysNow(['uranusBridge']);
            } else if (typeof saveData === 'function') {
                saveData();
            }
        } catch (e) { console.warn(LOG, '保存配置失败', e); }
    }

    function normalizeUrl(u) {
        let s = String(u || '').trim();
        if (!s) return '';
        if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
        return s.replace(/\/+$/, '');
    }

    function chars() {
        try { return (typeof db !== 'undefined' && db && Array.isArray(db.characters)) ? db.characters : []; } catch (e) { return []; }
    }

    function getChatById(id) {
        if (!id) return null;
        return chars().find(x => x && x.id === id) || null;
    }

    function charLabel(chat) {
        return chat ? (chat.remarkName || chat.realName || chat.name || '未命名') : '';
    }

    /** 取 / 初始化某个角色身上的 iMessage 绑定 */
    function bindingOf(chat, create) {
        if (!chat) return null;
        let b = chat.imessageBridge;
        if ((!b || typeof b !== 'object') && !create) return null;
        if (!b || typeof b !== 'object') { b = {}; chat.imessageBridge = b; }
        if (typeof b.projectId !== 'string') b.projectId = '';
        if (typeof b.linePhone !== 'string') b.linePhone = '';
        if (typeof b.uranusRoleId !== 'string') b.uranusRoleId = '';
        if (typeof b.uranusRoleName !== 'string') b.uranusRoleName = '';
        if (!Number.isFinite(Number(b.lastSeq))) b.lastSeq = 0;
        if (!Number.isFinite(Number(b.lastSyncAt))) b.lastSyncAt = 0;
        if (typeof b.lastSyncSig !== 'string') b.lastSyncSig = '';
        return b;
    }

    function boundChats() {
        return chars().filter(ch => ch && ch.imessageBridge && ch.imessageBridge.uranusRoleId);
    }

    function findBindByRole(roleId) {
        if (!roleId) return null;
        return chars().find(ch => ch && ch.imessageBridge && ch.imessageBridge.uranusRoleId === roleId) || null;
    }

    /* ---------------- HTTP ---------------- */

    async function fetchJson(url, opts, timeoutMs) {
        const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { } }, timeoutMs || 8000) : null;
        try {
            const res = await fetch(url, Object.assign({}, opts, ctrl ? { signal: ctrl.signal } : {}));
            let data = null;
            try { data = await res.json(); } catch (e) { data = null; }
            if (!res.ok || !data || data.ok === false) {
                const err = new Error((data && (data.error || data.message)) || ('HTTP ' + res.status));
                err.status = res.status;
                throw err;
            }
            return data;
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async function bridgeFetch(pathname, body, method, timeoutMs) {
        const c = cfg();
        const base = normalizeUrl(c && c.url);
        if (!base) throw new Error('没填服务器地址');
        return fetchJson(base + pathname, {
            method: method || 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-bridge-token': String((c && c.token) || '')
            },
            body: body ? JSON.stringify(body) : undefined
        }, timeoutMs || 8000);
    }

    async function ping() {
        return bridgeFetch('/api/bridge/ping', null, 'GET', 5000);
    }

    /* ---------------- 角色 → 请求材料 ---------------- */

    function modelCfgOf(chat) {
        let api = Object.assign({}, (typeof db !== 'undefined' && db.apiSettings) || {});
        try {
            if (chat && chat.exclusiveApiEnabled && chat.exclusiveApiPreset) {
                const presets = db.apiPresets || [];
                const preset = presets.find(p => p && p.name === chat.exclusiveApiPreset);
                if (preset && preset.data) {
                    api = Object.assign({}, api, {
                        url: preset.data.apiUrl || api.url,
                        key: preset.data.apiKey || api.key,
                        model: chat.exclusiveModel || preset.data.model || api.model,
                        provider: preset.data.provider || api.provider,
                        temperatureEnabled: preset.data.temperatureEnabled !== undefined ? preset.data.temperatureEnabled : api.temperatureEnabled,
                        temperature: preset.data.temperature !== undefined ? preset.data.temperature : api.temperature
                    });
                }
            }
        } catch (e) { console.warn(LOG, '读取专属 API 失败', e); }
        if (chat && chat.charTempEnabled && Number.isFinite(Number(chat.charTemperature))) {
            api.temperatureEnabled = true;
            api.temperature = Number(chat.charTemperature);
        }
        return {
            provider: String(api.provider || 'newapi'),
            url: String(api.url || ''),
            key: String(api.key || ''),
            model: String(api.model || ''),
            temperatureEnabled: !!api.temperatureEnabled,
            temperature: Number.isFinite(Number(api.temperature)) ? Number(api.temperature) : 1
        };
    }

    /* ---------------- 语音配置（角色发语音用 MIE 的 TTS，听用户语音用 MIE 的听音接口） ---------------- */

    function readVoiceStore() {
        try { return JSON.parse(localStorage.getItem('uwu_minimax_voice') || '{}') || {}; } catch (e) { return {}; }
    }

    /** 这个角色在 MIE 里的音色 / 引擎 → 同步给 Uranus，让它在 iMessage 里用同一个声音发语音 */
    function voiceCfgOf(chat) {
        try {
            const c = readVoiceStore();
            const mvs = (typeof window !== 'undefined' && window.MinimaxVoice) ? window.MinimaxVoice : null;
            const id = (chat && chat.id) || '';
            let engine = 'minimax';
            if (mvs && typeof mvs.resolveEngine === 'function') engine = mvs.resolveEngine(id) === 'elevenlabs' ? 'elevenlabs' : 'minimax';
            else if (c.charEngines && c.charEngines[id] === 'elevenlabs' && c.charElVoices && c.charElVoices[id]) engine = 'elevenlabs';

            if (engine === 'elevenlabs') {
                let voiceId = '';
                if (mvs && typeof mvs.resolveElVoiceId === 'function') voiceId = mvs.resolveElVoiceId(id) || '';
                if (!voiceId) voiceId = (c.charElVoices && c.charElVoices[id]) || c.elVoiceId || '';
                voiceId = String(voiceId || '').trim();
                const apiKey = String(c.elApiKey || '').trim();
                const model = String(c.elModel || 'eleven_multilingual_v2').trim() || 'eleven_multilingual_v2';
                if (!apiKey || !voiceId) return { enabled: false, engine: 'elevenlabs' };
                const stability = (typeof c.elStability === 'number' && isFinite(c.elStability)) ? c.elStability : 0.35;
                return {
                    enabled: true, engine: 'elevenlabs', apiKey: apiKey, voiceId: voiceId, model: model,
                    stability: stability, similarityBoost: 0.8,
                    style: model.indexOf('eleven_v4') === 0 ? 0 : 0.3
                };
            }

            let voiceId = '';
            if (mvs && typeof mvs.resolveVoiceId === 'function') voiceId = mvs.resolveVoiceId(id) || '';
            if (!voiceId) voiceId = (c.charVoices && c.charVoices[id]) || c.defaultVoiceId || '';
            voiceId = String(voiceId || '').trim();
            const apiKey = String(c.apiKey || '').trim();
            const groupId = String(c.groupId || '').trim();
            const model = String(c.voiceModel || 'speech-2.8-turbo').trim() || 'speech-2.8-turbo';
            const host = String(c.apiHost || '').trim();
            if (!apiKey || !groupId || !voiceId) return { enabled: false, engine: 'minimax' };
            return { enabled: true, engine: 'minimax', apiKey: apiKey, groupId: groupId, host: host, model: model, voiceId: voiceId };
        } catch (e) { return { enabled: false }; }
    }

    /** 听语音转文字：和 MIE 自己听语音用同一套（主 API 地址 + 密钥 + voice_stt_model） */
    function sttCfgOf() {
        try {
            const api = (typeof db !== 'undefined' && db && db.apiSettings) || {};
            const url = String(api.url || '').trim();
            const key = String(api.key || '').trim();
            if (!url || !key) return null;
            let model = 'whisper-1';
            try { model = String(localStorage.getItem('voice_stt_model') || 'whisper-1').trim() || 'whisper-1'; } catch (e) { }
            return { url: url, key: key, model: model };
        } catch (e) { return null; }
    }

    function voiceSigOf(chat) {
        const v = voiceCfgOf(chat);
        const s = sttCfgOf();
        const vs = (v && v.enabled)
            ? [v.engine, v.voiceId, v.model || '', v.stability !== undefined ? v.stability : '', v.style !== undefined ? v.style : '', v.host || '', String(v.groupId || '').slice(-4), String(v.apiKey || '').slice(-4)].join(':')
            : 'off';
        const ss = s ? [s.url, s.model, String(s.key || '').slice(-4)].join(':') : 'off';
        return vs + '|' + ss;
    }

    function messageTextOf(m) {
        if (!m) return '';
        if (Array.isArray(m.parts) && m.parts.length) {
            const arr = [];
            for (const p of m.parts) {
                if (!p) continue;
                if (p.type === 'text') arr.push(p.text || '');
                else if (p.type === 'html') arr.push((typeof m.content === 'string' && m.content) ? m.content : (p.text || ''));
            }
            if (arr.join('').trim()) return arr.join('');
        }
        if (typeof m.content === 'string') return m.content;
        if (Array.isArray(m.content)) {
            return m.content.map(x => (x && typeof x === 'object' ? (x.text || '') : typeof x === 'string' ? x : '')).join('');
        }
        return '';
    }

    /** 拼「系统提示词 + 历史」：和 MIE 聊天时的拼法保持一致（世界书 / 角色设定 / 预设全在里面） */
    async function buildPromptAndHistory(chat) {
        try { if (typeof window.mieEnsureTableLoaded === 'function') await window.mieEnsureTableLoaded('worldBooks'); } catch (e) { }
        const maxMem = Math.max(2, Number(chat.maxMemory) || 20);
        let historySlice = (chat.history || []).slice(-maxMem);
        try { if (typeof filterHistoryForAI === 'function') historySlice = filterHistoryForAI(chat, historySlice); } catch (e) { console.warn(LOG, 'filterHistoryForAI 失败', e); }
        historySlice = (historySlice || []).filter(m => {
            if (!m || m.isContextDisabled || m.isThinking) return false;
            if (typeof m.content === 'string') {
                const t = m.content.trim();
                if (t.startsWith('<thinking>') || t.startsWith('<think>')) return false;
            }
            return true;
        });

        let wbResult = null;
        try {
            if (typeof wbRunForChat === 'function') wbResult = wbRunForChat(chat, 'private', historySlice, (chat.history || []).length);
        } catch (e) { console.warn(LOG, '世界书扫描失败', e); }

        let sys = '';
        try {
            if (typeof generatePrivateSystemPrompt === 'function') sys = generatePrivateSystemPrompt(chat, wbResult) || '';
        } catch (e) { console.warn(LOG, '生成系统提示词失败', e); }

        try {
            if (typeof buildBilingualPrivateHint === 'function') {
                const h = buildBilingualPrivateHint(chat);
                if (h) sys += h;
            }
        } catch (e) { }

        // 世界书「按深度插入」的条目、聊天预设的深度条目：和真实聊天一样插进历史里
        try {
            if (wbResult && Array.isArray(wbResult.depthEntries) && wbResult.depthEntries.length && typeof wbSpliceDepthEntries === 'function') {
                wbSpliceDepthEntries(historySlice, wbResult.depthEntries);
            }
        } catch (e) { console.warn(LOG, '世界书深度插入失败', e); }
        try {
            if (typeof spliceChatPresetDepthEntries === 'function') {
                spliceChatPresetDepthEntries(historySlice, chat, 'online_solo');
            }
        } catch (e) { console.warn(LOG, '聊天预设深度插入失败', e); }

        return { sys: sys, historySlice: historySlice || [] };
    }

    function sigOf(chat) {
        try {
            const h = chat.history || [];
            const last = h[h.length - 1] || {};
            const wbs = Array.isArray(chat.worldBookIds) ? chat.worldBookIds.join(',') : '';
            const books = (db.worldBooks || []);
            let wbSig = '';
            for (const b of books) {
                if (!b) continue;
                wbSig += `${b.id || ''}:${Array.isArray(b.entries) ? b.entries.length : 0}:${b.updatedAt || ''};`;
            }
            const m = modelCfgOf(chat);
            return [
                h.length, last.id || '', last.timestamp || '',
                chat.realName || '', chat.myName || '', chat.persona || '', chat.myPersona || '',
                chat.maxMemory || '', wbs, wbSig,
                chat.exclusiveApiEnabled ? (chat.exclusiveApiPreset || '') : '', chat.exclusiveModel || '',
                chat.charTempEnabled ? (chat.charTemperature || '') : '',
                m.provider, m.url, m.model, m.temperatureEnabled ? m.temperature : '',
                voiceSigOf(chat)
            ].join('|');
        } catch (e) { return String(Date.now()); }
    }

    async function buildBundle(chat) {
        const ph = await buildPromptAndHistory(chat);
        const hist = [];
        for (const m of ph.historySlice) {
            if (!m) continue;
            const role = m.role === 'assistant' ? 'assistant' : (m.role === 'user' ? 'user' : 'system');
            const text = messageTextOf(m);
            if (!text || !text.trim()) continue;
            hist.push({ role: role, content: text, ts: Number(m.timestamp) || 0 });
        }
        return {
            enabled: true,
            roleName: chat.realName || chat.name || '',
            userName: chat.myName || (typeof db !== 'undefined' && db.userName) || '我',
            systemPrompt: ph.sys || '',
            history: hist.slice(-160),
            maxContext: Math.max(2, Number(chat.maxMemory) || 20),
            model: modelCfgOf(chat),
            voice: voiceCfgOf(chat),
            stt: sttCfgOf(),
            mieCharId: chat.id,
            appVersion: (typeof appVersion !== 'undefined' ? String(appVersion) : '')
        };
    }

    /* ---------------- 把 iMessage 消息补进 MIE 聊天记录 ---------------- */

    async function appendIncoming(chat, msgs) {
        if (!chat || !Array.isArray(msgs) || !msgs.length) return 0;
        const b = bindingOf(chat);
        const roleKey = (b && b.uranusRoleId) || '';
        if (!Array.isArray(chat.history)) chat.history = [];
        const myName = chat.myName || (typeof db !== 'undefined' && db.userName) || '我';
        const roleName = chat.realName || chat.name || '角色';
        let added = 0;
        for (const m of msgs) {
            if (!m || typeof m.text !== 'string' || !m.text.trim()) continue;
            const seq = Number(m.seq) || 0;
            const key = roleKey + ':' + seq;
            if (seq && chat.history.some(h => h && (h.imessageKey === key || (h.imessageSeq === seq && !h.imessageKey && h.fromIMessage)))) continue;
            const ts = Number(m.ts) || Date.now();
            const text = m.text.trim();
            const rid = `msg_${ts}_${Math.random().toString(36).slice(2, 8)}`;
            const isVoice = m.voice === true;
            const tag = isVoice ? '的语音' : '的消息';
            if (m.role === 'user') {
                const content = `[${myName}${tag}：${text}]`;
                chat.history.push({
                    id: rid, role: 'user', content: content,
                    parts: [{ type: 'text', text: content }],
                    timestamp: ts, imessageSeq: seq || undefined, imessageKey: seq ? key : undefined, fromIMessage: true
                });
            } else {
                const content = `[${roleName}${tag}：${text}]`;
                chat.history.push({
                    id: rid, role: 'assistant', content: content,
                    parts: [{ type: 'text', text: content }],
                    timestamp: ts, originalContent: text, isWithdrawn: false,
                    imessageSeq: seq || undefined, imessageKey: seq ? key : undefined, fromIMessage: true
                });
            }
            added += 1;
        }
        if (added > 0) {
            try { if (typeof saveData === 'function') await saveData(); } catch (e) { console.warn(LOG, '保存失败', e); }
            refreshChatViews(chat);
        }
        return added;
    }

    function refreshChatViews(chat) {
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        try { if (typeof window.CMode !== 'undefined' && window.CMode && typeof window.CMode.refreshChat === 'function') window.CMode.refreshChat(); } catch (e) { }
        try {
            if (typeof currentChatId !== 'undefined' && currentChatId === chat.id && typeof renderMessages === 'function') {
                renderMessages(false, true);
            }
        } catch (e) { }
    }

    /* ---------------- 同步 / 拉取 ---------------- */

    async function ensureRole(chat, b) {
        const r = await bridgeFetch('/api/bridge/ensure', {
            roleId: b.uranusRoleId || '',
            linePhone: b.linePhone || '',
            mieCharId: chat.id || '',
            roleName: charLabel(chat)
        }, 'POST', 8000);
        if (r) {
            if (r.roleId) b.uranusRoleId = String(r.roleId);
            if (r.projectId) b.projectId = String(r.projectId);
            if (r.linePhone) b.linePhone = String(r.linePhone);
            if (r.roleName) b.uranusRoleName = String(r.roleName);
            b.ensured = true;
        }
        return r;
    }

    async function saveChar() {
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { console.warn(LOG, '保存角色失败', e); }
    }

    async function syncChar(chat) {
        const c = cfg();
        const b = bindingOf(chat);
        if (!c || !b || !b.uranusRoleId) return false;
        if (!normalizeUrl(c.url) || !c.token) return false;
        if (!b.ensured) await ensureRole(chat, b);

        const bundle = await buildBundle(chat);
        const r = await bridgeFetch('/api/bridge/sync', {
            roleId: b.uranusRoleId,
            ackSeq: Number(b.lastSeq) || 0,
            bundle: bundle
        }, 'POST', 10000);

        b.lastSyncAt = Date.now();
        b.lastSyncSig = sigOf(chat);
        if (r && Array.isArray(r.messages) && r.messages.length) {
            const added = await appendIncoming(chat, r.messages);
            let maxSeq = Number(b.lastSeq) || 0;
            for (const m of r.messages) maxSeq = Math.max(maxSeq, Number(m.seq) || 0);
            if (maxSeq > (Number(b.lastSeq) || 0)) b.lastSeq = maxSeq;
            if (added > 0) console.log(LOG, `同步时补进 ${added} 条 iMessage 消息（${charLabel(chat)}）`);
        }
        if (r && Number(r.seq) > (Number(b.lastSeq) || 0)) b.lastSeq = Number(r.seq);
        await saveChar();
        return true;
    }

    async function pullChar(chat) {
        const c = cfg();
        const b = bindingOf(chat);
        if (!c || !b || !b.uranusRoleId) return false;
        if (!normalizeUrl(c.url) || !c.token) return false;

        const r = await bridgeFetch('/api/bridge/pull', {
            roleId: b.uranusRoleId,
            since: Number(b.lastSeq) || 0
        }, 'POST', 8000);

        const msgs = (r && Array.isArray(r.messages)) ? r.messages : [];
        let dirty = false;
        if (msgs.length) {
            const added = await appendIncoming(chat, msgs);
            let maxSeq = Number(b.lastSeq) || 0;
            for (const m of msgs) maxSeq = Math.max(maxSeq, Number(m.seq) || 0);
            if (maxSeq > (Number(b.lastSeq) || 0)) { b.lastSeq = maxSeq; dirty = true; }
            if (added > 0) console.log(LOG, `拉回 ${added} 条 iMessage 消息（${charLabel(chat)}）`);
        } else if (r && Number(r.seq) > (Number(b.lastSeq) || 0)) {
            b.lastSeq = Number(r.seq);
            dirty = true;
        }
        if (dirty) await saveChar();
        return true;
    }

    /** 外部（测试 / 设置页）用：指定角色或全部绑定角色立即同步 */
    async function syncNow(chatId) {
        const c = cfg();
        if (!c || (!normalizeUrl(c.url) || !c.token)) return false;
        const list = chatId ? [getChatById(chatId)].filter(Boolean) : boundChats();
        let ok = false;
        for (const chat of list) {
            try { if (await syncChar(chat)) ok = true; } catch (e) { console.warn(LOG, '同步失败', e); }
        }
        return ok;
    }

    async function pullNow(chatId) {
        const c = cfg();
        if (!c || (!normalizeUrl(c.url) || !c.token)) return false;
        const list = chatId ? [getChatById(chatId)].filter(Boolean) : boundChats();
        let ok = false;
        for (const chat of list) {
            try { if (await pullChar(chat)) ok = true; } catch (e) { console.warn(LOG, '拉取失败', e); }
        }
        return ok;
    }

    /* ---------------- 轮询 ---------------- */

    function setStatus(state, text) {
        const key = state + '|' + text;
        if (key === lastStatus) return;
        lastStatus = key;
        try {
            const el = document.getElementById('ub-status');
            if (el) el.textContent = text;
        } catch (e) { }
        try {
            const c = cfg();
            if (c) { c.lastStatus = state; c.lastError = state === 'error' ? text : ''; }
        } catch (e) { }
    }

    function computeIdleStatus() {
        const c = cfg();
        if (!c || !c.enabled) return ['off', '未开启'];
        if (!normalizeUrl(c.url) || !c.token) return ['wait', '未配置'];
        if (!boundChats().length) return ['wait', '未绑定角色'];
        return ['wait', '连接中…'];
    }

    async function tick() {
        const c = cfg();
        if (!c || !c.enabled) return;
        if (ticking) return;
        if (!normalizeUrl(c.url) || !c.token) {
            const st = computeIdleStatus();
            setStatus(st[0], st[1]);
            return;
        }
        const list = boundChats();
        if (!list.length) {
            const st = computeIdleStatus();
            setStatus(st[0], st[1]);
            return;
        }
        ticking = true;
        try {
            const now = Date.now();
            let okCount = 0;
            let errMsg = '';
            for (const chat of list) {
                const b = bindingOf(chat);
                if (!b || !b.uranusRoleId) continue;
                try {
                    if (!b.ensured) await ensureRole(chat, b);
                    await pullChar(chat);
                    const sig = sigOf(chat);
                    const needSync = !b.lastSyncAt || sig !== b.lastSyncSig
                        || (now - (Number(b.lastSyncAt) || 0)) > FULL_SYNC_MS;
                    if (needSync) await syncChar(chat);
                    okCount += 1;
                } catch (e) {
                    console.warn(LOG, '联动轮询失败', charLabel(chat), e);
                    if (!errMsg) errMsg = String((e && e.message) || e || '');
                }
            }
            if (okCount > 0) setStatus('ok', '已连接');
            else setStatus('error', '连接失败' + (errMsg ? '：' + errMsg.slice(0, 40) : ''));
        } finally {
            ticking = false;
        }
    }

    function ensureTimer() {
        if (timer) return;
        timer = setInterval(() => { tick(); }, PULL_MS);
    }

    function waitBooted() {
        if (window.__mieBooted) { bootAfterReady(); return; }
        let tries = 0;
        const t = setInterval(() => {
            tries += 1;
            if (window.__mieBooted) { clearInterval(t); bootAfterReady(); }
            else if (tries > 240) clearInterval(t); // 最多等 2 分钟
        }, 500);
    }

    function bootAfterReady() {
        ensureTimer();
        try { fillUI(); } catch (e) { }
        setTimeout(() => { tick(); }, 800);
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            try { if (window.__mieBooted && cfg() && cfg().enabled) tick(); } catch (e) { }
        }
    });

    /* ---------------- 设置页界面（地址 / 口令 / 开关 / 状态 / 测试） ---------------- */

    function setVal(id, v) {
        const el = document.getElementById(id);
        if (el) el.value = v == null ? '' : v;
    }

    function fillUI() {
        const c = cfg();
        if (!c) return;
        setVal('ub-url', c.url || '');
        setVal('ub-token', c.token || '');
        const sw = document.getElementById('ub-enabled');
        if (sw) sw.checked = !!c.enabled;
        const st = computeIdleStatus();
        lastStatus = '';
        setStatus(st[0], st[1]);
    }

    async function refreshLines(silent) {
        const c = cfg();
        if (!c || !normalizeUrl(c.url) || !c.token) {
            if (!silent) toast('先填服务器地址和口令');
            return false;
        }
        try {
            const r = await ping();
            const lines = (Array.isArray(r.lines) ? r.lines : [])
                .filter(l => l && l.roleId && String(l.linePhone || '').trim())
                .map(l => ({
                    id: String(l.id || ''),
                    linePhone: String(l.linePhone || ''),
                    label: String(l.label || l.roleName || ''),
                    roleId: String(l.roleId || ''),
                    roleName: String(l.roleName || '')
                }));
            c.lines = lines;
            saveCfg();
            paintRows();
            if (!silent) toast('连接成功');
            return true;
        } catch (e) {
            if (!silent) toast('连接失败：' + String((e && e.message) || e).slice(0, 30));
            return false;
        }
    }

    function toast(msg) {
        if (typeof showToast === 'function') showToast(msg);
        else console.log(LOG, msg);
    }

    function bindUI() {
        const screen = document.getElementById('api-settings-screen');
        if (!screen || screen.__ubBound) return;
        screen.__ubBound = true;

        const sw = document.getElementById('ub-enabled');
        if (sw) sw.addEventListener('change', async () => {
            const c = cfg();
            c.enabled = !!sw.checked;
            saveCfg();
            lastStatus = '';
            if (c.enabled) {
                if (normalizeUrl(c.url) && c.token) { try { await refreshLines(true); } catch (e) { } }
                const st = computeIdleStatus();
                setStatus(st[0], st[1]);
                tick();
            } else {
                setStatus('off', '未开启');
            }
        });

        const bindInput = (id, key, transform) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('change', () => {
                const c = cfg();
                c[key] = transform ? transform(el.value) : el.value.trim();
                boundChats().forEach(ch => { const b = bindingOf(ch); if (b) b.lastSyncSig = ''; });
                saveCfg();
            });
            el.addEventListener('blur', () => {
                const c = cfg();
                const v = transform ? transform(el.value) : el.value.trim();
                if (c[key] !== v) {
                    c[key] = v;
                    boundChats().forEach(ch => { const b = bindingOf(ch); if (b) b.lastSyncSig = ''; });
                    saveCfg();
                }
            });
        };
        bindInput('ub-url', 'url', normalizeUrl);
        bindInput('ub-token', 'token');

        const testBtn = document.getElementById('ub-test-btn');
        if (testBtn) testBtn.addEventListener('click', async () => {
            const c = cfg();
            c.url = normalizeUrl((document.getElementById('ub-url') || {}).value || c.url);
            c.token = String((document.getElementById('ub-token') || {}).value || c.token).trim();
            saveCfg();
            const ok = await refreshLines(false);
            if (ok && c.enabled && boundChats().length) {
                boundChats().forEach(ch => { const b = bindingOf(ch); if (b) b.lastSyncSig = ''; });
                tick();
            }
        });
    }

    /* ---------------- 角色设置里的「iMessage 号码」选择面板 ---------------- */

    function ensureSheetStyle() {
        if (document.getElementById('ub-sheet-style')) return;
        const st = document.createElement('style');
        st.id = 'ub-sheet-style';
        st.textContent = [
            '#ub-sheet-mask{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.32);display:flex;align-items:flex-end;justify-content:center;-webkit-tap-highlight-color:transparent;}',
            '#ub-sheet{width:100%;max-width:520px;background:#fff;border-radius:18px 18px 0 0;padding:0 0 calc(10px + env(safe-area-inset-bottom,0px));box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Helvetica Neue",sans-serif;box-shadow:0 -8px 30px rgba(0,0,0,.14);overflow:hidden;}',
            '.ub-sheet-title{text-align:center;font-size:15px;font-weight:600;color:#1a1a1a;padding:16px 0 14px;}',
            '.ub-sheet-row{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 20px;border:none;background:#fff;text-align:left;font:inherit;cursor:pointer;box-sizing:border-box;-webkit-tap-highlight-color:transparent;}',
            '.ub-sheet-row:active{background:#f2f2f7;}',
            '.ub-sheet-row + .ub-sheet-row{box-shadow:inset 0 1px 0 #f0f0f0;}',
            '.ub-sheet-main{font-size:16px;color:#1a1a1a;line-height:1.3;}',
            '.ub-sheet-sub{font-size:12px;color:#999;margin-top:2px;line-height:1.3;}',
            '.ub-sheet-right{flex:none;font-size:13px;color:#999;}',
            '.ub-sheet-check{flex:none;font-size:16px;font-weight:600;color:#007aff;}',
            '.ub-sheet-gap{height:8px;background:#f5f5f5;}',
            '.ub-sheet-danger{width:100%;display:block;padding:15px 20px;border:none;background:#fff;color:#ff3b30;font:inherit;font-size:16px;text-align:center;cursor:pointer;}',
            '.ub-sheet-danger:active{background:#f2f2f7;}',
            '.ub-sheet-empty{padding:22px 20px;text-align:center;font-size:14px;color:#aaa;}'
        ].join('');
        document.head.appendChild(st);
    }

    function escHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    function currentPickerLines() {
        const c = cfg();
        const list = (c && Array.isArray(c.lines)) ? c.lines : [];
        return list.filter(l => l && l.roleId && String(l.linePhone || '').trim());
    }

    function closeSheet() {
        const m = document.getElementById('ub-sheet-mask');
        if (m) m.remove();
    }

    function showSheet(chat) {
        ensureSheetStyle();
        closeSheet();
        const b = bindingOf(chat);
        pickerLines = currentPickerLines();
        let rows = '';
        pickerLines.forEach((ln, i) => {
            const cur = !!(b && b.uranusRoleId === ln.roleId);
            const other = cur ? null : findBindByRole(ln.roleId);
            const sub = ln.label || ln.roleName || '';
            let right = '';
            if (cur) right = '<span class="ub-sheet-check">✓</span>';
            else if (other) right = '<span class="ub-sheet-right">已绑定 ' + escHtml(charLabel(other)) + '</span>';
            rows += '<button type="button" class="ub-sheet-row" data-ub-line="' + i + '">' +
                '<div><div class="ub-sheet-main">' + escHtml(ln.linePhone) + '</div>' +
                (sub ? '<div class="ub-sheet-sub">' + escHtml(sub) + '</div>' : '') + '</div>' + right + '</button>';
        });
        if (!rows) rows = '<div class="ub-sheet-empty">暂无号码</div>';
        const bound = !!(b && b.uranusRoleId);
        const html = '<div id="ub-sheet-mask"><div id="ub-sheet" role="dialog">' +
            '<div class="ub-sheet-title">iMessage 号码</div>' +
            rows +
            (bound ? '<div class="ub-sheet-gap"></div><button type="button" class="ub-sheet-danger" id="ub-sheet-unbind">解除绑定</button>' : '') +
            '</div></div>';
        const wrap = document.createElement('div');
        wrap.innerHTML = html;
        const mask = wrap.firstChild;
        document.body.appendChild(mask);
        mask.addEventListener('click', (ev) => {
            if (ev.target === mask) { closeSheet(); return; }
            const un = ev.target.closest && ev.target.closest('#ub-sheet-unbind');
            if (un) { unbindChat(pickerChatId); return; }
            const row = ev.target.closest && ev.target.closest('[data-ub-line]');
            if (row) {
                const ln = pickerLines[Number(row.getAttribute('data-ub-line'))];
                if (ln) bindChat(pickerChatId, ln);
            }
        });
    }

    async function openPicker(chatId) {
        const c = cfg();
        if (!c) return;
        const id = chatId || (typeof currentChatId !== 'undefined' ? currentChatId : '');
        const chat = getChatById(id);
        if (!chat) { toast('先回到一个聊天里'); return; }
        pickerChatId = id;
        showSheet(chat);
        if (normalizeUrl(c.url) && c.token) {
            const ok = await refreshLines(true);
            if (ok && document.getElementById('ub-sheet-mask') && pickerChatId === id) showSheet(getChatById(id) || chat);
        }
    }

    function bindChat(chatId, line) {
        const chat = getChatById(chatId);
        if (!chat || !line || !line.roleId) return;
        const b0 = bindingOf(chat);
        if (b0 && b0.uranusRoleId === line.roleId) { closeSheet(); return; }
        const other = findBindByRole(line.roleId);
        if (other && other.id !== chat.id) {
            closeSheet();
            toast('这个号码已绑定给「' + charLabel(other) + '」');
            return;
        }
        chat.imessageBridge = {
            projectId: line.id || '',
            linePhone: line.linePhone || '',
            uranusRoleId: line.roleId || '',
            uranusRoleName: line.roleName || line.label || '',
            lastSeq: 0,
            lastSyncAt: 0,
            lastSyncSig: '',
            ensured: false
        };
        saveChar();
        paintRows();
        closeSheet();
        setTimeout(() => { tick(); }, 50);
    }

    function unbindChat(chatId) {
        const chat = getChatById(chatId);
        if (chat) {
            delete chat.imessageBridge;
            saveChar();
        }
        paintRows();
        closeSheet();
    }

    function bindTextOf(chat) {
        const b = bindingOf(chat);
        if (!b || !b.uranusRoleId) return '未绑定';
        return b.linePhone || b.uranusRoleName || '已绑定';
    }

    function paintRows() {
        try {
            let curId = (typeof currentChatId !== 'undefined') ? currentChatId : '';
            try {
                if (window.CMode && typeof window.CMode.isEnabled === 'function' && window.CMode.isEnabled()) {
                    curId = window.CMode.currentChatId || curId;
                }
            } catch (e) { }
            const chat = getChatById(curId);
            const txt = bindTextOf(chat);
            const el = document.getElementById('setting-imessage-value');
            if (el) { el.textContent = txt; el.style.color = (chat && chat.imessageBridge && chat.imessageBridge.uranusRoleId) ? '#555' : '#999'; }
            const cel = document.getElementById('c-rs-imessage-val');
            if (cel) cel.textContent = txt;
        } catch (e) { }
    }

    function bindRowEvents() {
        document.addEventListener('click', (ev) => {
            const row = ev.target && ev.target.closest && ev.target.closest('#setting-imessage-row');
            if (!row) return;
            const id = (typeof currentChatId !== 'undefined') ? currentChatId : '';
            openPicker(id);
        });
    }

    /* ---------------- 旧版（全局选一个角色）迁移 ---------------- */

    function migrateLegacy() {
        const c = cfg();
        if (!c) return;
        if (!c.charId && !c.uranusRoleId) return;
        try {
            const chat = c.charId ? getChatById(c.charId) : null;
            if (chat && c.uranusRoleId && !chat.imessageBridge) {
                chat.imessageBridge = {
                    projectId: '',
                    linePhone: '',
                    uranusRoleId: c.uranusRoleId,
                    uranusRoleName: c.uranusRoleName || '',
                    lastSeq: Number(c.lastSeq) || 0,
                    lastSyncAt: Number(c.lastSyncAt) || 0,
                    lastSyncSig: '',
                    ensured: true
                };
                if (typeof saveData === 'function') saveData();
            }
        } catch (e) { }
        c.charId = ''; c.uranusRoleId = ''; c.uranusRoleName = ''; c.lastSeq = 0; c.lastSyncAt = 0; c.lastSyncSig = '';
        saveCfg();
    }

    /* ---------------- 启动 ---------------- */

    function boot() {
        migrateLegacy();
        bindUI();
        bindRowEvents();
        fillUI();
        paintRows();
        // 每进一次设置页就把界面值刷新一遍
        const screen = document.getElementById('api-settings-screen');
        if (screen) {
            new MutationObserver(() => {
                if (screen.classList.contains('active')) {
                    const now = Date.now();
                    if (now - lastUiRefresh < 400) return;
                    lastUiRefresh = now;
                    try { fillUI(); } catch (e) { }
                }
            }).observe(screen, { attributes: true, attributeFilter: ['class'] });
        }
        // 角色设置（PHONE）打开时把号码那一行刷一下
        const chatScreen = document.getElementById('chat-settings-screen');
        if (chatScreen) {
            new MutationObserver(() => {
                if (chatScreen.classList.contains('active')) {
                    const now = Date.now();
                    if (now - lastChatUiRefresh < 200) return;
                    lastChatUiRefresh = now;
                    paintRows();
                }
            }).observe(chatScreen, { attributes: true, attributeFilter: ['class'] });
        }
        waitBooted();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    window.UranusBridge = {
        syncNow: syncNow,
        pullNow: pullNow,
        ping: ping,
        tick: tick,
        fillUI: fillUI,
        openPicker: openPicker,
        paintRows: paintRows,
        bindChat: bindChat,
        unbindChat: unbindChat,
        get cfg() { return cfg(); }
    };
})();