/* MiniMax 语音合成（TTS）模块
 * 配置存 localStorage（uwu_minimax_voice），含 GroupId / API Key / 声音模型 / 默认音色ID / 每角色音色ID
 * 对外暴露 window.MinimaxVoice
 */
(function () {
    const LS_KEY = 'uwu_minimax_voice';

    function load() {
        try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; }
    }
    function save(cfg) { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); }

    /* ===== MiniMax 域名与鉴权 =====
       - 新版国内开放平台（platform.minimax.cn）：api.minimax.cn，免 GroupId
       - 旧版国内开放平台（platform.minimaxi.com）：api.minimaxi.com / 华北备用 / api.minimax.chat，需要 GroupId
       - 国际站（platform.minimax.io）：api.minimax.io，需要 GroupId
       按候选依次尝试，鉴权通过后记住站点和是否带 GroupId。 */
    const MM_DEFAULT_MODEL = 'speech-2.8-turbo';
    const MM_CANDIDATES = [
        { host: 'https://api.minimax.cn', group: false },
        { host: 'https://api.minimaxi.com', group: true },
        { host: 'https://api-bj.minimaxi.com', group: true },
        { host: 'https://api.minimax.chat', group: true },
        { host: 'https://api.minimax.io', group: true },
        { host: 'https://api.minimax.io', group: false }
    ];
    const MM_AUTH_CODES = [1004, 2049, 2057];
    const MM_MODEL_FALLBACKS = ['speech-2.8-hd', 'speech-2.8-turbo', 'speech-2.6-hd', 'speech-2.6-turbo', 'speech-02-hd', 'speech-02-turbo', 'speech-01-hd', 'speech-01-turbo', 'speech-2.5-hd-preview', 'speech-2.5-turbo-preview'];
    function cleanMinimaxKey(v) {
        let s = String(v == null ? '' : v).trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
        s = s.replace(/^(?:Authorization\s*[:：]\s*)?Bearer\s+/i, '').trim();
        return s;
    }
    function cleanGroupId(v) {
        return String(v == null ? '' : v).trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim()
            .replace(/^[?&]?\s*(?:GroupId|Group\s*ID|GID)\s*[:：=]\s*/i, '').replace(/\s+/g, '');
    }
    function mmRememberHost(cfg, cand) {
        if (!cand || !cand.host) return;
        if (cfg) { cfg.apiHost = cand.host; cfg.apiNeedsGroup = !!cand.group; }
        try {
            const cur = load();
            if (cur.apiHost !== cand.host || cur.apiNeedsGroup !== !!cand.group) {
                cur.apiHost = cand.host; cur.apiNeedsGroup = !!cand.group; save(cur);
            }
        } catch (e) { /* 存不下也不影响这次请求 */ }
    }
    function mmCandidates(cfg) {
        const gid = cleanGroupId(cfg && cfg.groupId);
        const savedHost = cfg && cfg.apiHost;
        const savedGroup = cfg && typeof cfg.apiNeedsGroup === 'boolean' ? cfg.apiNeedsGroup : null;
        const list = [];
        const push = (c) => {
            if (!c || (c.group && !gid)) return;
            if (list.some(x => x.host === c.host && x.group === c.group)) return;
            list.push(c);
        };
        if (savedHost) {
            const saved = MM_CANDIDATES.find(c => c.host === savedHost && (savedGroup === null ? true : c.group === savedGroup));
            if (saved) push(saved);
        }
        MM_CANDIDATES.forEach(push);
        return list;
    }
    function mmCandidateUrl(cand, path, gid) {
        return cand.host + path + (cand.group && gid ? ('?GroupId=' + encodeURIComponent(gid)) : '');
    }
    function mmBaseCode(data) {
        return (data && data.base_resp && typeof data.base_resp.status_code !== 'undefined') ? Number(data.base_resp.status_code) : 0;
    }
    function mmBaseMsg(data) {
        return (data && data.base_resp && data.base_resp.status_msg) ? String(data.base_resp.status_msg) : '';
    }
    function mmIsAuthFail(status, data) {
        if (status === 401 || status === 403) return true;
        return MM_AUTH_CODES.indexOf(mmBaseCode(data)) >= 0;
    }
    async function mmRequest(path, options, cfg) {
        const gid = cleanGroupId(cfg && cfg.groupId);
        const apiKey = cleanMinimaxKey(cfg && cfg.apiKey);
        const baseOpts = options || {};
        const headers = Object.assign({}, baseOpts.headers || {}, { 'Authorization': 'Bearer ' + apiKey });
        const candidates = mmCandidates(cfg);
        let last = { ok: false, status: 0, data: null, host: '', needsGroup: false, authFailed: false, netErr: null, anyAuth: false };
        let anyAuth = false, sawNotFound = false;
        for (let i = 0; i < candidates.length; i++) {
            const cand = candidates[i];
            const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
            const timer = controller ? setTimeout(() => { try { controller.abort(); } catch (e) { } }, 15000) : null;
            try {
                const reqOpts = Object.assign({}, baseOpts, { headers: headers });
                if (controller) reqOpts.signal = controller.signal;
                const resp = await fetch(mmCandidateUrl(cand, path, gid), reqOpts);
                let data = null;
                try { data = await resp.json(); } catch (e) { data = null; }
                if (mmIsAuthFail(resp.status, data)) {
                    anyAuth = true;
                    last = { ok: false, status: resp.status, data: data, host: cand.host, needsGroup: cand.group, authFailed: true, netErr: null, anyAuth: true };
                    continue;
                }
                if (!resp.ok) {
                    if (resp.status === 404 || resp.status === 405) {
                        /* 这个域名接口不存在，不代表 Key 不对；继续试下一个域名，但不记成鉴权失败 */
                        sawNotFound = true;
                        last = { ok: false, status: resp.status, data: data, host: cand.host, needsGroup: cand.group, authFailed: false, netErr: null, anyAuth: anyAuth };
                        continue;
                    }
                    return { ok: false, status: resp.status, data: data, host: cand.host, needsGroup: cand.group, authFailed: false, netErr: null, anyAuth: anyAuth };
                }
                /* 能通过鉴权就记住这个域名和 GroupId 用法；后面模型/参数错误不用再换域名重试 */
                mmRememberHost(cfg, cand);
                return { ok: true, status: resp.status, data: data, host: cand.host, needsGroup: cand.group, authFailed: false, netErr: null, anyAuth: anyAuth };
            } catch (e) {
                last = { ok: false, status: 0, data: null, host: cand.host, needsGroup: cand.group, authFailed: false, netErr: e, anyAuth: anyAuth };
            } finally {
                if (timer) clearTimeout(timer);
            }
        }
        last.anyAuth = anyAuth;
        if (sawNotFound) last.authFailed = false;
        return last;
    }
    function mmExplainError(res, fallback) {
        if (res && res.data && mmBaseMsg(res.data)) return mmBaseMsg(res.data);
        if (res && (res.authFailed || res.anyAuth)) return 'API Key 无效，或 Key 和 Group ID 不匹配，请检查密钥和 Group ID';
        if (res && res.netErr) return '连不上 MiniMax（网络或跨域失败）：' + (res.netErr.message || res.netErr);
        if (res && res.status) return 'MiniMax 请求失败：HTTP ' + res.status;
        return fallback || 'MiniMax 请求失败';
    }
    function mmModelError(code, msg) {
        if (code === 2022 || code === 2069) return true;
        const s = String(msg || '');
        return /model|模型/i.test(s) && /(not found|not exist|invalid|unsupported|unavailable|retired|停用|下线|不存在|不支持|无效)/i.test(s);
    }
    function mmVoiceReject(code, msg) {
        if (code === 2042 || code === 2043) return true;
        const s = String(msg || '');
        return /voice_id/i.test(s) && /(access|permission|compatible|not support|无权访问|不兼容)/i.test(s);
    }
    function cleanVoiceId(v) {
        return String(v == null ? '' : v).trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
    }
    function mmHostRegion(host) {
        const h = String(host || '').replace(/^https?:\/\//i, '').trim();
        if (!h) return '';
        if (/^全部站点/.test(h)) return h;
        if (/^api\.minimax\.io/i.test(h)) return h + '（国际版）';
        if (/^api-bj\./i.test(h)) return h + '（国内版·华北）';
        return h + '（国内版）';
    }
    function mmErrorHint(code, cfg) {
        if (code === 1004 || code === 2049 || code === 2057) {
            const key = cleanMinimaxKey(cfg && cfg.apiKey);
            const gid = cleanGroupId(cfg && cfg.groupId);
            if (/^sk-cp-/i.test(key)) return '这是订阅套餐密钥（sk-cp- 开头），不能调用语音合成；请到开放平台「接口密钥」创建按量付费 API Key（sk-api- 开头）。';
            if (!gid) return 'API Key 无效、已过期，或和当前站点不匹配；新平台 platform.minimax.cn 的 Key 不需要 Group ID，旧版 platform.minimaxi.com / 国际站则需要填写对应 Group ID。';
            return 'API Key 无效、已过期，或和当前站点/Group ID 不匹配；请确认 Key 和平台对应：platform.minimax.cn（新版免 Group ID）、platform.minimaxi.com / 国际站（需 Group ID）。';
        }
        if (code === 1008) return '账户余额不足，请先充值或更换 API Key。';
        if (code === 2022 || code === 2069) return '当前账号没有可用的声音模型。';
        if (code === 2042) return '当前 API Key 所属账号无权使用这个音色：公共系统音色正常不会报 2042；克隆/设计音色必须是当前账号创建且未过期，国际站独有音色国内站也不能用。';
        if (code === 2043) return '这个音色和当前声音模型不兼容。';
        if (code === 2013) return '请求参数错误，检查音色 ID 和模型名。';
        if (code === 2038) return '账号未完成实名认证，不能使用语音克隆。';
        if (code === 2039) return '音色 ID 已存在。';
        if (code === 2045) return '请求太频繁，稍后再试。';
        return '';
    }
    function mmDetailError(ctx, code, msg) {
        ctx = ctx || {};
        const lines = ['MiniMax 语音失败' + (code ? '（' + code + '）' : '')];
        if (ctx.voiceId) lines.push('音色：' + ctx.voiceId);
        if (ctx.model) lines.push('模型：' + ctx.model);
        if (ctx.host) lines.push('站点：' + mmHostRegion(ctx.host));
        if (msg) lines.push('服务端原文：' + msg);
        const hint = mmErrorHint(code, ctx.cfg);
        if (hint) lines.push('说明：' + hint);
        return lines.join('\n');
    }
    /* 统一走 T2A V2：按候选站点尝试（新版国内版免 GroupId、旧版国内版/国际版带 GroupId）；模型不可用时自动换一个可用模型 */
    async function minimaxT2A(cfg, body) {
        if (!cleanMinimaxKey(cfg.apiKey)) throw new Error('请先在设置中配置 API Key');
        const wanted = body.model || cfg.voiceModel || MM_DEFAULT_MODEL;
        const models = [wanted].concat(MM_MODEL_FALLBACKS.filter(m => m !== wanted));
        const compatModels = ['speech-2.6-hd', 'speech-2.6-turbo', 'speech-2.5-hd-preview', 'speech-2.5-turbo-preview'];
        const voiceId = body && body.voice_setting ? String(body.voice_setting.voice_id || '') : '';
        let lastCode = 0, lastMsg = '', lastVoiceId = voiceId;
        let compatTried = 0;
        for (let mi = 0; mi < models.length; mi++) {
            const model = models[mi];
            const reqBody = Object.assign({}, body, { model: model });
            const res = await mmRequest('/v1/t2a_v2', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(reqBody)
            }, cfg);
            if (!res.ok) {
                const allAuth = !!(res.authFailed || res.anyAuth);
                throw new Error(mmDetailError({
                    voiceId: lastVoiceId,
                    model: model,
                    host: allAuth ? '全部站点都试过（鉴权失败）' : res.host,
                    cfg: cfg
                }, mmBaseCode(res.data), mmBaseMsg(res.data) || mmExplainError(res)));
            }
            const data = res.data || {};
            const code = mmBaseCode(data);
            if (code === 0 && data.data && data.data.audio) {
                if (model !== wanted) {
                    /* 旧模型在新账号上不可用了：记住这次实际成功的模型，下次直接用 */
                    cfg.voiceModel = model;
                    try {
                        const cur = load(); cur.voiceModel = model; save(cur);
                        const el = document.getElementById('minimax-voice-model');
                        if (el) {
                            if (el.tagName === 'SELECT') {
                                const has = Array.from(el.options || []).some(o => o.value === model);
                                if (has) el.value = model;
                            } else {
                                el.value = model;
                            }
                        }
                    } catch (e) { }
                }
                return { audioHex: data.data.audio, data: data, model: model, host: res.host };
            }
            lastCode = code;
            lastMsg = mmBaseMsg(data);
            if (code === 0) throw new Error(mmDetailError({ voiceId: lastVoiceId, model: model, host: res.host }, 0, '接口返回成功但没有音频数据'));
            if (mmModelError(code, lastMsg) && mi < models.length - 1) continue;
            if (mmVoiceReject(code, lastMsg) && compatTried < compatModels.length) {
                /* 新模型可能不认老音色（2042/2043）：按老模型降档各试一次，仍不行才把真实原因报出来 */
                let nextIdx = -1;
                for (let ci = 0; ci < compatModels.length; ci++) {
                    const cand = compatModels[ci];
                    if (cand === wanted || cand === model) continue;
                    const idx = models.indexOf(cand);
                    if (idx > mi) { nextIdx = idx; break; }
                }
                if (nextIdx > mi) { compatTried++; mi = nextIdx - 1; continue; }
            }
            throw new Error(mmDetailError({ voiceId: lastVoiceId, model: model, host: res.host }, code, lastMsg));
        }
        throw new Error(mmDetailError({ voiceId: lastVoiceId, model: models[models.length - 1], host: '' }, lastCode, lastMsg));
    }

    function resolveVoiceId(characterId) {
        const cfg = load();
        return cleanVoiceId((characterId && cfg.charVoices && cfg.charVoices[characterId]) || cfg.defaultVoiceId || '');
    }

    /* ===== 双引擎：每个角色可选 MiniMax 或 ElevenLabs（默认 MiniMax） ===== */
    function resolveEngine(characterId) {
        const cfg = load();
        if (characterId && cfg.charEngines && cfg.charEngines[characterId] === 'elevenlabs') {
            /* 只有这个角色明确配了 ElevenLabs 音色才走 EL；
               只填了 MiniMax 音色（或两边都填过又删了）就回 MiniMax，避免引擎串线导致音色错乱 */
            if (cfg.charElVoices && cfg.charElVoices[characterId]) return 'elevenlabs';
            return 'minimax';
        }
        return 'minimax';
    }
    function resolveElVoiceId(characterId) {
        const cfg = load();
        return (characterId && cfg.charElVoices && cfg.charElVoices[characterId]) || cfg.elVoiceId || '';
    }

    /* ===== 语音缓存（IndexedDB 持久化，刷新后仍可播放） ===== */
    const TTS_DB = 'uwu_tts_db';
    const TTS_STORE = 'audio';
    const TTS_LIMIT = 300;

    function openTtsDb() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(TTS_DB, 2);
            req.onupgradeneeded = () => {
                const d = req.result;
                if (!d.objectStoreNames.contains(TTS_STORE)) {
                    const s = d.createObjectStore(TTS_STORE);
                    s.createIndex('createdAt', 'createdAt');
                }
                if (!d.objectStoreNames.contains('sfx')) {
                    d.createObjectStore('sfx', { keyPath: 'id' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    /* ===== 自定义音效库（IndexedDB 持久化，每个标记可存多个，播放时随机） ===== */
    async function listSfx(name) {
        try {
            const d = await openTtsDb();
            return await new Promise((resolve) => {
                const req = d.transaction('sfx').objectStore('sfx').getAll();
                req.onsuccess = () => resolve((req.result || []).filter(r => r.name === name));
                req.onerror = () => resolve([]);
            });
        } catch (e) { return []; }
    }
    async function addSfx(name, blob, meta) {
        const m = meta || {};
        const d = await openTtsDb();
        return new Promise((resolve, reject) => {
            const tx = d.transaction('sfx', 'readwrite');
            tx.objectStore('sfx').add({ id: 'sfx_' + Date.now() + '_' + Math.floor(Math.random() * 1000), name, blob, builtIn: !!m.builtIn, label: m.label || '', createdAt: Date.now() });
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
        });
    }
    async function delSfx(id) {
        const d = await openTtsDb();
        return new Promise((resolve) => {
            const tx = d.transaction('sfx', 'readwrite');
            tx.objectStore('sfx').delete(id);
            tx.oncomplete = resolve;
            tx.onerror = resolve;
        });
    }

    function ttsCacheKey(text, voiceId) {
        return `${voiceId}|${text}`;
    }

    async function getCachedAudio(text, voiceId) {
        try {
            const d = await openTtsDb();
            return await new Promise((resolve) => {
                const r = d.transaction(TTS_STORE).objectStore(TTS_STORE).get(ttsCacheKey(text, voiceId));
                r.onsuccess = () => resolve(r.result ? r.result.blob : null);
                r.onerror = () => resolve(null);
            });
        } catch (e) { return null; }
    }

    async function putCachedAudio(text, voiceId, blob) {
        try {
            const d = await openTtsDb();
            const tx = d.transaction(TTS_STORE, 'readwrite');
            const store = tx.objectStore(TTS_STORE);
            store.put({ blob, createdAt: Date.now() }, ttsCacheKey(text, voiceId));
            const countReq = store.count();
            countReq.onsuccess = () => {
                if (countReq.result > TTS_LIMIT) {
                    const idx = store.index('createdAt');
                    const cursorReq = idx.openCursor();
                    let toDelete = countReq.result - TTS_LIMIT;
                    cursorReq.onsuccess = (ev) => {
                        const cursor = ev.target.result;
                        if (cursor && toDelete > 0) { cursor.delete(); toDelete--; cursor.continue(); }
                    };
                }
            };
        } catch (e) { /* 缓存失败不影响播放 */ }
    }

    /* ===== 换音色后清掉旧音色的缓存：删掉重新填、改绑别的角色后，
       旧音色合成的那批音频不能再被回放，否则听起来就是「音色混乱」 ===== */
    async function purgeVoiceCache(prefix) {
        if (!prefix) return;
        try {
            const d = await openTtsDb();
            const keys = await new Promise((resolve) => {
                const r = d.transaction(TTS_STORE).objectStore(TTS_STORE).getAllKeys();
                r.onsuccess = () => resolve(r.result || []);
                r.onerror = () => resolve([]);
            });
            const doomed = keys.filter(k => String(k).indexOf(String(prefix)) === 0);
            if (!doomed.length) return;
            const tx = d.transaction(TTS_STORE, 'readwrite');
            doomed.forEach(k => tx.objectStore(TTS_STORE).delete(k));
        } catch (e) { /* 清不掉也不影响播放 */ }
    }

    let _captureHook = null;
    function setCaptureHook(fn) { _captureHook = fn; }
    /* 播放接管钩子：LivLiv 通话时由 livliv_call.js 注入，blob 交给角色播放并驱动口型 */
    let _playHook = null;
    function setPlaybackHook(fn) { _playHook = fn; }
    function playBlob(blob) {
        if (_captureHook) { try { _captureHook(blob); } catch (e) {} }
        if (_playHook) {
            try { const r = _playHook(blob); if (r) return r; } catch (e) {}
        }
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        _currentAudio = audio;
        audio.onended = () => { if (_currentAudio === audio) _currentAudio = null; URL.revokeObjectURL(url); };
        audio.play();
        return audio;
    }

    /* 内置默认音效：首次使用时自动导入到音效管理，可试听、可删除 */
    const SFX_BUILTIN = [
        { key: 'breath1', name: '轻喘', label: '轻喘 1' },
        { key: 'breath2', name: '轻喘', label: '轻喘 2' },
        { key: 'breath3', name: '轻喘', label: '轻喘 3' },
        { key: 'kiss1', name: '吻', label: '吻 1' },
        { key: 'kiss2', name: '吻', label: '吻 2' },
        { key: 'water1', name: '水声', label: '水声 1' },
        { key: 'water2', name: '水声', label: '水声 2' }
    ];
    function b64ToBlob(b64) {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: 'audio/wav' });
    }
    let _sfxSeedP = null;
    function ensureSfxSeeded() {
        if (_sfxSeedP) return _sfxSeedP;
        _sfxSeedP = (async () => {
            try {
                if (localStorage.getItem('uwu_sfx_seeded') === '1') return;
                const data = window.MIE_SFX_DATA || {};
                const byName = {};
                for (const it of SFX_BUILTIN) (byName[it.name] = byName[it.name] || []).push(it);
                for (const name of Object.keys(byName)) {
                    const existing = await listSfx(name);
                    if (existing.length) continue;
                    for (const it of byName[name]) {
                        if (!data[it.key]) continue;
                        await addSfx(name, b64ToBlob(data[it.key]), { builtIn: true, label: it.label });
                    }
                }
                localStorage.setItem('uwu_sfx_seeded', '1');
            } catch (e) { _sfxSeedP = null; }
        })();
        return _sfxSeedP;
    }
    /* 播放一个音效采样，带随机变化：约15%跳过；短采样约40%只播一段（渐出收尾）；
       长采样（>4秒）永远随机截取2~5秒片段（位置随机），避免每次都整段播完 */
    async function playSfx(name) {
        await ensureSfxSeeded();
        const list = await listSfx(name);
        if (!list.length) return null;
        const roll = Math.random();
        if (roll < 0.15) return null;
        if (_currentAudio) { _currentAudio.pause(); _currentAudio = null; }
        const blob = list[Math.floor(Math.random() * list.length)].blob;
        const audio = new Audio(URL.createObjectURL(blob));
        /* 采样随机放慢一点（最多-3%），听感更自然不重样 */
        audio.playbackRate = 0.97 + Math.random() * 0.03;
        _currentAudio = audio;
        return new Promise(resolve => {
            let settled = false;
            const finish = (ok) => { if (!settled) { settled = true; if (_currentAudio === audio) _currentAudio = null; URL.revokeObjectURL(audio.src); resolve(ok ? audio : null); } };
            audio.onended = () => finish(true);
            audio.onerror = () => finish(false);
            /* 被外部 stop()/暂停时也要结束等待，并广播 ended 让气泡动画复位 */
            audio.onpause = () => { if (!settled) { audio.dispatchEvent(new Event('ended')); finish(true); } };
            audio.play().catch(() => finish(false));
            audio.addEventListener('loadedmetadata', () => {
                if (settled || !isFinite(audio.duration) || !audio.duration) return;
                const dur = audio.duration;
                let cut = 0, start = 0;
                if (dur > 4) {
                    const len = Math.min(dur * 0.6, 2 + Math.random() * 3);
                    start = Math.random() * Math.max(0, dur - len);
                    cut = len;
                } else if (roll < 0.55) {
                    cut = dur * (0.35 + Math.random() * 0.4);
                } else return;
                try { audio.currentTime = start; } catch (e) {}
                setTimeout(() => {
                    if (settled || audio.paused) return;
                    let steps = 0;
                    const fade = setInterval(() => {
                        steps++;
                        audio.volume = Math.max(0, audio.volume - 0.25);
                        if (audio.volume <= 0 || steps > 6) {
                            clearInterval(fade);
                            audio.pause();
                        }
                    }, 12);
                }, cut * 1000);
            });
        });
    }

    /* ===== 语音标记 =====
       两类标记，走两条不同的路：
       · 场景音（垫底）：水声/雨声这类「在哪种场景里」，整条语音底下循环铺着。
       · 动作音（插播）：吻/轻喘这类「做了哪一下」，只在标记出现处响一声。
       标记只喂给播放器，进 TTS 的文本一定先剥掉，否则 MiniMax 会把它当正文念出来。 */

    /* 场景音 → 打包在 audio/ambience/ 下的循环素材 + 垫底音量（约人声峰下 12dB）。
       main = 这个场景的主名，别名（洗澡/海边…）只是让模型写起来灵活，自定义素材统一挂主名。 */
    const BED_SCENES = {
        '水声': { file: 'water', vol: 0.22, main: '水声' },
        '洗澡': { file: 'water', vol: 0.22, main: '水声' },
        '雨声': { file: 'rain', vol: 0.2, main: '雨声' },
        '下雨': { file: 'rain', vol: 0.2, main: '雨声' },
        '风声': { file: 'wind', vol: 0.16, main: '风声' },
        '雷声': { file: 'thunder', vol: 0.18, main: '雷声' },
        '海浪': { file: 'waves', vol: 0.2, main: '海浪' },
        '海边': { file: 'waves', vol: 0.2, main: '海浪' },
        '篝火': { file: 'fire', vol: 0.17, main: '篝火' },
        '壁炉': { file: 'fire', vol: 0.17, main: '篝火' },
        '鸟叫': { file: 'birds', vol: 0.14, main: '鸟叫' },
        /* 夜声不再用打包的内置录音：只播用户自己上传的采样，没传就不垫底 */
        '夜声': { file: 'room', vol: 0.16, main: '夜声', noBuiltin: true },
        '夜晚': { file: 'room', vol: 0.16, main: '夜声', noBuiltin: true },
        '被子': { file: 'fabric', vol: 0.2, main: '被子' },
        '被窝': { file: 'fabric', vol: 0.2, main: '被子' }
    };
    const BED_MAIN = [...new Set(Object.values(BED_SCENES).map(s => s.main))];
    /* 动作音：走音效库随机插播，一个标记响一声 */
    const SHOT_SFX = { '轻喘': '轻喘', '吻': '吻', '亲吻': '吻' };
    /* 标记里出现的场景词，实际用了哪个素材文件（垫底/插播都算） */
    const SHOT_NAMES = ['轻喘', '吻', '亲吻'];
    const BED_NAMES = Object.keys(BED_SCENES);
    const MARKER_RE = new RegExp('（(' + SHOT_NAMES.concat(BED_NAMES).join('|') + ')）', 'g');

    /* ASMR 标记：模型在语音内容开头写（ASMR），这条就强制做双耳渲染——不管角色开关开没开。
       标记本身不显示、不送 TTS；位置标签 [左耳] 那套同理，只在 ASMR 时用来排走位。 */
    const ASMR_MARK = /（\s*asmr\s*）|\[\s*asmr\s*\]|【\s*asmr\s*】/i;
    /* 位置标签（往左耳/脑后挪）：也绝不显示、不送 TTS */
    const POS_MARK = /\[(左耳|右耳|脑后|面前|贴近|退开)\]|（(左耳|右耳|脑后|面前|贴近|退开)）/g;
    // 序列级强制：一条语音被拆成好几段念时，第一段里的标记要让整条都走 ASMR
    let _seqAsmr = false;

    /* 去掉标记后的净文本（字幕和时长估算用，播放器不吃带标记的原文） */
    function stripMarkers(text) {
        return String(text ?? '')
            .replace(new RegExp(MARKER_RE.source, 'g'), '')
            .replace(new RegExp(ASMR_MARK.source, 'gi'), '')
            .replace(new RegExp(POS_MARK.source, 'g'), '')
            .replace(/\s{2,}/g, ' ')
            .trim();
    }

    /* 每个角色可单独开「ASMR 语音」：开着就把合成好的单声道人声做双耳渲染（贴耳/绕头），
       关着还是原来的普通语音条。只对戴耳机听的人成立。 */
    let _asmrOverride = null;   // 试听用：临时强制开关，不动用户设置
    function asmrEnabled(characterId) {
        if (_asmrOverride !== null) return _asmrOverride;
        const cfg = load();
        if (!cfg.charAsmr) return false;
        const v = characterId ? cfg.charAsmr[characterId] : undefined;
        return v === true || v === 'on';
    }

    /* 试听：用这个角色已保存的音色念一句短话，走一遍双耳渲染 */
    async function previewAsmr(characterId) {
        if (!characterId) return showToast('先选一个角色');
        _asmrOverride = true;
        try {
            await speak('听得见吗？我就在这儿。', characterId);
        } catch (e) {
            showToast(e.message || '试听失败');
        } finally {
            _asmrOverride = null;
        }
    }

    /* 语音播放/垫底设置：ambBed 全局开关（默认开）、ambBedChar 每角色覆盖（'on'/'off'） */
    function ambEnabled(characterId) {
        const cfg = load();
        const per = characterId && cfg.ambBedChar ? cfg.ambBedChar[characterId] : '';
        if (per === 'on') return true;
        if (per === 'off') return false;
        return cfg.ambBed !== false;
    }

    /* 按当前时刻挑一种兜底场景音：模型没写标记时，靠时间推个氛围。
       白天不垫 —— 大中午铺雨声很容易被认出来是假的，宁可不加。 */
    function sceneByClock() {
        const h = new Date().getHours();
        if (h >= 5 && h < 8) return Math.random() < 0.5 ? '鸟叫' : null;
        if (h >= 23 || h < 5) return Math.random() < 0.4 ? '夜声' : null;
        return null;
    }

    /* 一条语音的配音计划：{bed: 场景词|null, hasShot: 是否有动作音}。
       bed 定一次就记在消息上（stored 传 message.ambBed，'none' 表示已决定不垫），
       否则重播同一条语音会出现「这次有雨声、下次没有」的抽风感。
       抽到哪层氛围也在这里记下，调用方先问「要不要走分段播放」、再真的播，两次必须同结果。 */
    const _planCache = new Map();
    function planVoice(text, characterId, stored) {
        // 键里带上 stored 和开关状态：改了角色覆盖/全局开关、或消息上已记的决定变了，
        // 不能再用上一次抽的结果
        const key = (characterId || '_') + '||' + text + '||' + (stored === undefined ? '~' : stored) + '||' + (ambEnabled(characterId) ? '1' : '0');
        const hit = _planCache.get(key);
        if (hit) return hit;
        const raw = String(text ?? '');
        const marks = raw.match(new RegExp(MARKER_RE.source, 'g')) || [];
        let bed = null, hasShot = false;
        const wantBed = ambEnabled(characterId);
        for (const mk of marks) {
            const name = mk.replace(/[（）]/g, '');
            if (SHOT_SFX[name]) hasShot = true;
            else if (!bed && wantBed && BED_SCENES[name]) bed = BED_SCENES[name].main;
        }
        // 模型没写场景标记 → 先认这条语音之前定下的（开关关着就不认），没有才按时辰抽一次
        if (!bed && wantBed && stored !== undefined && stored !== null) bed = (stored !== 'none' && BED_SCENES[stored]) ? stored : null;
        else if (!bed && wantBed) bed = sceneByClock();
        const plan = { bed, hasShot };
        _planCache.set(key, plan);
        if (_planCache.size > 60) _planCache.delete(_planCache.keys().next().value);
        return plan;
    }

    /* 记下这条语音最终垫了什么，回写消息用（'none' = 明确不垫） */
    function bedForStore(bed) { return bed || 'none'; }

    /* 这条语音要不要走分段播放（有插播动作音，或有垫底场景音）；否则走原来的直接合成 */
    function needsSequence(text, characterId, stored) {
        const p = planVoice(text, characterId, stored);
        return p.hasShot || !!p.bed;
    }

    /* 把带标记的文本切成段：{type:'tts'|'shot', text|name}。垫底标记不切段，
       整条语音共用一层循环，切了反而把话打断。 */
    function splitBySfx(text) {
        const segs = [];
        let last = 0, m;
        MARKER_RE.lastIndex = 0;
        while ((m = MARKER_RE.exec(text))) {
            if (m.index > last) {
                const t = text.slice(last, m.index).trim();
                if (t) segs.push({ type: 'tts', text: t });
            }
            if (SHOT_SFX[m[1]]) segs.push({ type: 'shot', name: SHOT_SFX[m[1]] });
            last = m.index + m[0].length;
        }
        if (last < text.length) {
            const t = text.slice(last).trim();
            if (t) segs.push({ type: 'tts', text: t });
        }
        if (!segs.length) segs.push({ type: 'tts', text: text });
        return segs;
    }

    /* 垫底循环：真录场景音铺在语音底下，0.5 秒淡入；说完留 1 秒再淡出，不硬切。
       素材优先用音效库里用户自己加的（名字就是场景词），没有就用打包在
       audio/ambience/ 里的 CC0 循环 —— 本地相对路径，IPA 里离线可播。 */
    let _bed = null;
    async function startBed(scene) {
        if (!scene || _bed) return;
        const spec = BED_SCENES[scene];
        if (!spec) return;
        let src = spec.noBuiltin ? '' : 'audio/ambience/' + spec.file + '.mp3';
        try {
            // 用户自己加的场景采样优先；内置那批合成 wav 不参与，垫底要的是真录音
            const mine = (await listSfx(spec.main)).filter(r => !r.builtIn);
            if (mine.length) src = URL.createObjectURL(mine[Math.floor(Math.random() * mine.length)].blob);
        } catch (e) { /* 没自定义素材就用内置 */ }
        /* 这个场景没有内置素材、用户也没传：直接不垫底，别去请求一个不存在的文件 */
        if (!src) return;
        const audio = new Audio(src);
        audio.loop = true;
        audio.volume = 0;
        const target = Math.max(0.05, spec.vol * (0.9 + Math.random() * 0.2));
        _bed = { audio, target, own: src.indexOf('blob:') === 0 };
        audio.play().catch(() => { if (_bed && _bed.audio === audio) stopBed(true); });
        let i = 0;
        const iv = setInterval(() => {
            if (!_bed || _bed.audio !== audio) { clearInterval(iv); return; }
            i++;
            audio.volume = Math.min(target, audio.volume + target / 10);
            if (i >= 10) clearInterval(iv);
        }, 50);
    }
    function stopBed(fast) {
        if (!_bed) return;
        const bed = _bed; _bed = null;
        const startVol = bed.audio.volume;
        let i = 0;
        const iv = setInterval(() => {
            i++;
            bed.audio.volume = Math.max(0, startVol * (1 - i / 14));
            if (bed.audio.volume <= 0 || i >= 14) {
                clearInterval(iv);
                bed.audio.pause();
                bed.audio.loop = false;
                if (bed.own) URL.revokeObjectURL(bed.audio.src);
            }
        }, fast ? 30 : 100);
    }

    /* 顺序播放：文本段 → MiniMax TTS；（吻）（轻喘）→ 音效采样插播；场景标记 → 循环垫底背景音。
       返回最后一段的 audio（保持 ended 事件兼容） */
    let _stopSeq = false;
    async function speakSequence(text, characterId, onSegment, stored) {
        _stopSeq = false;
        /* 整条语音里出现（ASMR）：这条的每一段都走双耳，不能只第一段有 */
        const asked = ASMR_MARK.test(String(text || ''));
        const prevSeqAsmr = _seqAsmr;
        if (asked) {
            _seqAsmr = true;
            text = String(text).replace(new RegExp(ASMR_MARK.source, 'gi'), '');
        }
        const segs = splitBySfx(text);
        const bed = planVoice(text, characterId, stored).bed;
        let lastAudio = null;
        try {
            if (bed) startBed(bed);
            for (let i = 0; i < segs.length; i++) {
                if (_stopSeq) break;
                const seg = segs[i];
                const isLast = i === segs.length - 1;
                if (onSegment) onSegment(seg, i, segs);
                if (seg.type === 'shot') {
                    const a = await playSfx(seg.name);
                    if (isLast) lastAudio = a;
                } else {
                    const a = await speak(seg.text, characterId);
                    if (isLast) lastAudio = a;
                    else if (a) await new Promise(r => a.addEventListener('ended', r, { once: true }));
                }
            }
            if (bed) setTimeout(() => { if (!_stopSeq) stopBed(false); }, 1000);
        } finally {
            _seqAsmr = prevSeqAsmr;
        }
        return lastAudio;
    }

    /* ===== 群聊「自动生成语音」：只合成并写入缓存，不打断当前正在播的语音 =====
       缓存 key 和普通 speak() 一致（voiceId + '|' + 原文），点气泡上的小喇叭直接命中缓存播放。 */
    async function synthAutoVoiceBlob(text, voiceId) {
        var cfg = load();
        if (!cfg.apiKey) throw new Error('请先在设置中配置 API Key');
        var vid = cleanVoiceId(voiceId);
        if (!vid) throw new Error('未设置音色ID');
        var spoken = stripMarkers(String(text || ''));
        if (!spoken) throw new Error('没有可朗读的内容');
        var cached = await getCachedAudio(spoken, vid);
        if (cached && cached.size) return cached;
        var model = cfg.voiceModel || MM_DEFAULT_MODEL;
        var synth = await minimaxT2A(cfg, {
            model: model,
            text: spoken,
            stream: false,
            voice_setting: { voice_id: vid, speed: 1.0, vol: 1.0, pitch: 0 },
            audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 }
        });
        var hex = synth.audioHex;
        var bytes = new Uint8Array(hex.length / 2);
        for (var i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
        var blob = new Blob([bytes], { type: 'audio/mpeg' });
        putCachedAudio(spoken, vid, blob);
        return blob;
    }
    async function prepareAutoVoice(text, voiceId) {
        var blob = await synthAutoVoiceBlob(text, voiceId);
        return !!(blob && blob.size);
    }
    async function playAutoVoice(text, voiceId) {
        var vid = cleanVoiceId(voiceId);
        if (!vid) throw new Error('未设置音色ID');
        if (_currentAudio) { _currentAudio.pause(); _currentAudio = null; }
        var blob = await synthAutoVoiceBlob(text, vid);
        if (!blob || !blob.size) throw new Error('语音生成失败');
        return playBlob(blob);
    }

    /* 场景音/动作音的标记绝不能进 TTS，MiniMax 会把「水声」当正文一字一顿念出来。
       speakSequence 分段时已经剥过，这里兜住直接调 speak 的调用方（通话、备忘录回放）。 */
    async function speak(text, characterId) {
        const raw = String(text || '');
        /* 模型在语音内容里写了（ASMR）：这一条强制双耳，跟角色开关无关 */
        const asked = ASMR_MARK.test(raw);
        text = stripMarkers(raw);
        if (resolveEngine(characterId) === 'elevenlabs') return speakEl(raw, characterId, asked || _seqAsmr);
        const cfg = load();
        if (!cfg.apiKey) throw new Error('请先在设置中配置 API Key');
        const voiceId = resolveVoiceId(characterId);
        if (!voiceId) throw new Error('未设置音色ID，请在语音设置中填写');
        const model = cfg.voiceModel || MM_DEFAULT_MODEL;
        const asmr = (asmrEnabled(characterId) || _seqAsmr || asked) && !!window.BinauralVoice;
        /* 位置标签不能进 TTS：MiniMax 碰到不认识的方括号会把里头的字当正文念。
           从原文里摘（此时还没被 stripMarkers 抹掉），只有走 ASMR 时才拿来排走位。 */
        let reqText = text, relMarks = [];
        if (window.BinauralVoice) {
            const parsed = window.BinauralVoice.parseTags(raw);
            const len = parsed.tts.length || 1;
            reqText = stripMarkers(parsed.tts);
            relMarks = asmr ? parsed.marks.map(m => ({ tag: m.tag, frac: m.at / len })) : [];
        }
        const cacheVoice = voiceId + (asmr ? '|asmr' : '');
        if (_currentAudio) { _currentAudio.pause(); _currentAudio = null; }
        const cached = await getCachedAudio(text, cacheVoice);
        if (cached) return playBlob(cached);
        const synth = await minimaxT2A(cfg, {
            model: model,
            text: reqText,
            stream: false,
            voice_setting: { voice_id: voiceId, speed: 1.0, vol: 1.0, pitch: 0 },
            /* ASMR 要过 48k 的 HRIR，源头就用 44.1k，别从 32k 硬撑上去；bitrate 只用官方支持的 256000 */
            audio_setting: { sample_rate: asmr ? 44100 : 32000, bitrate: asmr ? 256000 : 128000, format: 'mp3', channel: 1 }
        });
        const hex = synth.audioHex;
        const bytes = new Uint8Array(hex.length / 2);
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
        let blob = new Blob([bytes], { type: 'audio/mpeg' });
        if (asmr) {
            try {
                blob = await window.BinauralVoice.renderBlob(blob, relMarks);
            } catch (e) {
                // 数据没加载上、或者浏览器不给 OfflineAudioContext：退回单声道，别把话丢了
                console.warn('[asmr] 双耳渲染失败，这次按普通语音播放：', e);
            }
        }
        putCachedAudio(text, cacheVoice, blob);
        return playBlob(blob);
    }

    /* ElevenLabs 合成：POST /v1/text-to-speech/{voice_id}，返回二进制音频 */
    async function speakEl(text, characterId, forceAsmr) {
        const cfg = load();
        if (!cfg.elApiKey) throw new Error('请先在设置中配置 ElevenLabs API Key');
        const voiceId = resolveElVoiceId(characterId);
        if (!voiceId) throw new Error('未设置 ElevenLabs 音色ID，请在语音设置中填写');
        const model = cfg.elModel || 'eleven_multilingual_v2';
        const vs = {
            stability: (typeof cfg.elStability === 'number' ? cfg.elStability : 0.35),
            similarity_boost: 0.8
        };
        if (model.indexOf('eleven_v4') !== 0) vs.style = 0.3;
        if (_currentAudio) { _currentAudio.pause(); _currentAudio = null; }

        // 双耳语音模式（ElevenLabs 全局开关、这个角色单独开了 ASMR，或这条语音自己带了（ASMR）标记）
        if ((cfg.elBinaural || asmrEnabled(characterId) || forceAsmr) && window.BinauralVoice) {
            return speakElBinaural(text.replace(new RegExp(ASMR_MARK.source, 'gi'), '').trim(), voiceId, model, vs, cfg.elApiKey);
        }

        const spoken = stripMarkers(text);
        const cached = await getCachedAudio('el|' + spoken, voiceId + '|' + model);
        if (cached) return playBlob(cached);
        const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'xi-api-key': cfg.elApiKey },
            body: JSON.stringify({
                text: spoken,
                model_id: model,
                voice_settings: vs
            })
        });
        if (!resp.ok) {
            let msg = 'HTTP ' + resp.status;
            try { const j = await resp.json(); if (j.detail && j.detail.message) msg = j.detail.message; } catch (e) {}
            throw new Error('ElevenLabs合成失败：' + msg);
        }
        const blob = await resp.blob();
        if (!blob || !blob.size) throw new Error('ElevenLabs未返回音频');
        /* 缓存键和查询处保持一致：存剥离标记后的净文本，否则带标记的语音永远命中不了缓存 */
        putCachedAudio('el|' + spoken, voiceId + '|' + model, blob);
        return playBlob(blob);
    }

    /* ElevenLabs 双耳语音合成 */
    async function speakElBinaural(text, voiceId, model, vs, apiKey) {
        // 1. 解析位置标签
        const { tts, marks } = window.BinauralVoice.parseTags(text);

        // 2. 使用 /with-timestamps 端点获取音频和时间戳
        const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=pcm_24000`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'xi-api-key': apiKey },
            body: JSON.stringify({
                text: tts,
                model_id: model,
                voice_settings: vs
            })
        });
        if (!resp.ok) {
            let msg = 'HTTP ' + resp.status;
            try { const j = await resp.json(); if (j.detail && j.detail.message) msg = j.detail.message; } catch (e) {}
            throw new Error('ElevenLabs合成失败：' + msg);
        }
        const data = await resp.json();

        // 3. 将标签位置转换为时间戳
        const starts = data.alignment?.character_start_times_seconds || [];
        const cues = marks.map(m => ({
            tag: m.tag,
            t: starts[Math.min(m.at, starts.length - 1)] || 0
        }));

        // 4. 解码 PCM 音频
        const pcmData = base64ToUint8Array(data.audio_base64);
        const sampleRate = 24000;
        const numSamples = pcmData.length / 3; // 24-bit = 3 bytes
        const audioBuffer = new Float32Array(numSamples);

        for (let i = 0; i < numSamples; i++) {
            const b0 = pcmData[i * 3];
            const b1 = pcmData[i * 3 + 1];
            const b2 = pcmData[i * 3 + 2];
            const val = (b0 | (b1 << 8) | (b2 << 16));
            audioBuffer[i] = (val > 0x7fffff ? val - 0x1000000 : val) / 0x7fffff;
        }

        // 5. 应用双耳渲染
        const renderedBuffer = await window.BinauralVoice.renderBinaural(audioBuffer, cues, sampleRate);

        // 6. 转换为 WAV blob 并播放
        const wavBlob = audioBufferToWav(renderedBuffer);
        return playBlob(wavBlob);
    }

    // Base64 解码
    function base64ToUint8Array(base64) {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
    }

    // AudioBuffer 转 WAV
    function audioBufferToWav(buffer) {
        const numChannels = buffer.numberOfChannels;
        const sampleRate = buffer.sampleRate;
        const format = 1; // PCM
        const bitDepth = 16;
        const bytesPerSample = bitDepth / 8;
        const blockAlign = numChannels * bytesPerSample;
        const dataLength = buffer.length * blockAlign;
        const headerLength = 44;
        const totalLength = headerLength + dataLength;
        const arrayBuffer = new ArrayBuffer(totalLength);
        const view = new DataView(arrayBuffer);

        // WAV 头
        writeString(view, 0, 'RIFF');
        view.setUint32(4, totalLength - 8, true);
        writeString(view, 8, 'WAVE');
        writeString(view, 12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, format, true);
        view.setUint16(22, numChannels, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * blockAlign, true);
        view.setUint16(32, blockAlign, true);
        view.setUint16(34, bitDepth, true);
        writeString(view, 36, 'data');
        view.setUint32(40, dataLength, true);

        // 音频数据
        const channels = [];
        for (let ch = 0; ch < numChannels; ch++) {
            channels.push(buffer.getChannelData(ch));
        }
        let offset = 44;
        for (let i = 0; i < buffer.length; i++) {
            for (let ch = 0; ch < numChannels; ch++) {
                const sample = Math.max(-1, Math.min(1, channels[ch][i]));
                view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
                offset += 2;
            }
        }

        return new Blob([arrayBuffer], { type: 'audio/wav' });
    }

    function writeString(view, offset, string) {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    }

    /* ===== 把已生成的音频固化到消息上（genVoiceAudio），重启后点语音条直接回放，不再重新合成 ===== */
    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result);
            fr.onerror = () => reject(fr.error);
            fr.readAsDataURL(blob);
        });
    }
    function audioDurationOf(dataUrl) {
        return new Promise((resolve) => {
            try {
                const a = new Audio(dataUrl);
                const done = (d) => resolve(isFinite(d) && d > 0 ? Math.round(d * 10) / 10 : 1);
                a.addEventListener('loadedmetadata', () => done(a.duration));
                a.addEventListener('error', () => resolve(1));
                setTimeout(() => resolve(1), 3000);
            } catch (e) { resolve(1); }
        });
    }
    async function persistToMessage(message, text, characterId) {
        if (!message || message.genVoiceAudio) return;
        const cfg = load();
        const spoken = stripMarkers(text);
        const askedAsmr = ASMR_MARK.test(String(text || ''));
        let key, cacheVoice, engine, tagVoice;
        if (resolveEngine(characterId) === 'elevenlabs') {
            const voiceId = resolveElVoiceId(characterId);
            if (!voiceId) return;
            engine = 'elevenlabs';
            tagVoice = voiceId + '|' + (cfg.elModel || 'eleven_multilingual_v2');
            key = 'el|' + spoken;
            cacheVoice = tagVoice;
        } else {
            const voiceId = resolveVoiceId(characterId);
            if (!voiceId) return;
            engine = 'minimax';
            tagVoice = voiceId;
            key = spoken;
            cacheVoice = voiceId + ((asmrEnabled(characterId) || askedAsmr) ? '|asmr' : '');
        }
        const blob = await getCachedAudio(key, cacheVoice);
        if (!blob || !blob.size) return;
        try {
            const dataUrl = await blobToDataUrl(blob);
            const duration = await audioDurationOf(dataUrl);
            /* 记下当时用的引擎和音色：之后音色ID被改过的话，genVoiceStale 会作废这条重说 */
            message.genVoiceAudio = { data: dataUrl, duration, srcText: spoken, engine, voiceId: tagVoice };
            if (typeof saveData === 'function') { try { await saveData(); } catch (e) {} }
        } catch (e) { /* 固化失败不影响本次播放 */ }
    }

    /* 消息上固化的音频是不是旧音色说的：音色ID被改/删重填/换引擎后返回 true，
       调用方把它作废，下次点击用当前音色重新合成一遍再固化 */
    function genVoiceStale(message, characterId) {
        const g = message && message.genVoiceAudio;
        if (!g) return false;
        const cfg = load();
        const engine = resolveEngine(characterId);
        let expected;
        if (engine === 'elevenlabs') expected = resolveElVoiceId(characterId) + '|' + (cfg.elModel || 'eleven_multilingual_v2');
        else expected = resolveVoiceId(characterId);
        if (!expected || !String(expected.split('|')[0])) return false;   // 还没配音色就让播放时报错去
        if (g.engine && g.engine !== engine) return true;
        return String(g.voiceId || '') !== String(expected);
    }

    let _currentAudio = null;
    function stop() {
        _stopSeq = true;
        if (_currentAudio) { _currentAudio.pause(); _currentAudio = null; }
        stopBed(true);
    }

    // ===== 设置页交互 =====
    // 供设置页顶栏「保存」一键全存调用（读 UI → 存 localStorage）
    function saveVoiceSettingsFromUI() {
        const groupEl = document.getElementById('minimax-group-id');
        if (!groupEl) return { ok: false };
        const keyEl = document.getElementById('minimax-api-key');
        const modelEl = document.getElementById('minimax-voice-model');
        const defaultVoiceEl = document.getElementById('minimax-default-voice-id');
        const prev = load();
        const c = load();
        const groupRaw = groupEl.value.trim().replace(/^GID\s*[:：]?\s*/i, '');
        const keyRaw = keyEl ? keyEl.value.trim() : '';
        /* 换了 Key 或 Group ID：之前记住的区域域名可能不适用，重新自动探测 */
        if (c.apiKey !== keyRaw || c.groupId !== groupRaw) delete c.apiHost;
        c.groupId = groupRaw;
        c.apiKey = keyRaw;
        c.voiceModel = (modelEl ? modelEl.value.trim() : '') || MM_DEFAULT_MODEL;
        c.defaultVoiceId = defaultVoiceEl ? defaultVoiceEl.value.trim() : (c.defaultVoiceId || '');
        const ambEl = document.getElementById('minimax-amb-bed');
        if (ambEl) c.ambBed = ambEl.checked;
        /* 默认音色换了：旧默认音色的缓存作废（那些没单独配音色的角色会换新声重说） */
        const oldDefault = prev.defaultVoiceId || '';
        if (oldDefault && oldDefault !== c.defaultVoiceId) purgeVoiceCache(oldDefault);
        save(c);
        return { ok: true };
    }
    function saveElevenLabsFromUI() {
        const elKeyEl = document.getElementById('elevenlabs-api-key');
        if (!elKeyEl) return { ok: false };
        const elVoiceEl = document.getElementById('elevenlabs-voice-id');
        const elModelEl = document.getElementById('elevenlabs-model');
        const elStabEl = document.getElementById('elevenlabs-stability');
        const elBinauralEl = document.getElementById('elevenlabs-binaural');
        const c = load();
        c.elApiKey = elKeyEl.value.trim();
        c.elVoiceId = elVoiceEl ? elVoiceEl.value.trim() : '';
        c.elModel = elModelEl ? elModelEl.value.trim() : 'eleven_multilingual_v2';
        const st = parseFloat(elStabEl ? elStabEl.value : '0.35');
        c.elStability = isNaN(st) ? 0.35 : Math.min(1, Math.max(0, st));
        c.elBinaural = elBinauralEl ? elBinauralEl.checked : false;
        /* 默认 EL 音色/模型换了：旧组合的缓存作废 */
        const prev = load();
        const oldElKey = (prev.elVoiceId || '') + '|' + (prev.elModel || 'eleven_multilingual_v2');
        const newElKey = (c.elVoiceId || '') + '|' + (c.elModel || 'eleven_multilingual_v2');
        if (prev.elVoiceId && oldElKey !== newElKey) purgeVoiceCache(prev.elVoiceId);
        save(c);
        return { ok: true, binaural: c.elBinaural };
    }

    /* ===== 声音模型：点「拉取」实时取 MiniMax 当前账号可用的语音模型，回填原生下拉框 ===== */
    function voiceCfgFromUI() {
        const cfg = load();
        const groupEl = document.getElementById('minimax-group-id');
        const keyEl = document.getElementById('minimax-api-key');
        if (groupEl) cfg.groupId = groupEl.value.trim().replace(/^GID\s*[:：]?\s*/i, '');
        if (keyEl) cfg.apiKey = keyEl.value.trim();
        return cfg;
    }
    function pickModelArray(data) {
        if (!data) return [];
        if (Array.isArray(data)) return data;
        if (Array.isArray(data.data)) return data.data;   // OpenAI 兼容 /v1/models 返回 { data: [...] }
        const cand = data.models || data.model_list || data.modelList || (data.data && (data.data.models || data.data.list)) || data.list || [];
        return Array.isArray(cand) ? cand : [];
    }
    function normModel(m) {
        if (!m) return null;
        if (typeof m === 'string') return { id: m, note: '' };
        const id = m.id || m.model || m.model_id || m.model_name || m.name || m.title;
        if (!id) return null;
        return { id: String(id), note: String(m.note || m.desc || m.type || m.category || '') };
    }
    function normalizeModelList(list) {
        const out = [];
        (Array.isArray(list) ? list : []).forEach(raw => {
            const m = normModel(raw);
            if (!m || !m.id || out.some(x => x.id === m.id)) return;
            out.push(m);
        });
        return out;
    }
    function setModelSelectPlaceholder(text) {
        const el = document.getElementById('minimax-voice-model');
        if (!el) return;
        if (el.tagName === 'SELECT') {
            el.innerHTML = '';
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = text;
            el.appendChild(opt);
        } else {
            el.value = '';
        }
    }
    function renderVoiceModelSelect(list, selected) {
        const el = document.getElementById('minimax-voice-model');
        if (!el) return '';
        const models = normalizeModelList(list);
        if (!models.length) {
            setModelSelectPlaceholder('请先拉取');
            return '';
        }
        const chosen = models.some(m => m.id === selected) ? selected : models[0].id;
        if (el.tagName === 'SELECT') {
            el.innerHTML = '';
            models.forEach(m => {
                const opt = document.createElement('option');
                opt.value = m.id;
                opt.textContent = m.id;
                el.appendChild(opt);
            });
            el.value = chosen;
        } else {
            el.value = chosen;
        }
        return chosen;
    }
    async function fetchMinimaxModels() {
        const cfg = voiceCfgFromUI();
        if (!cfg.apiKey) throw new Error('请先填写 API Key');
        // Group ID 不再强制：新版国内站点 api.minimax.cn 免 Group ID，只有旧版/国际站候选才需要
        const paths = ['/v1/models', '/v1/model/list', '/v1/get_model_list'];
        let last = null;
        for (const p of paths) {
            const res = await mmRequest(p, { headers: { Authorization: 'Bearer ' + cfg.apiKey }, cache: 'no-store' }, cfg);
            last = res;
            if (!res.ok) {
                if (res.authFailed) throw new Error(mmExplainError(res));
                continue;
            }
            const data = res.data || {};
            if (mmBaseCode(data) !== 0) {
                last = { ok: false, status: res.status, data: data, host: res.host, authFailed: false, netErr: null };
                continue;
            }
            const out = [];
            pickModelArray(data).forEach(raw => {
                const m = normModel(raw);
                if (!m || out.some(x => x.id === m.id)) return;
                /* /v1/models 可能混着文本/视频模型，只保留语音合成相关模型 */
                if (/^speech[-_]/i.test(m.id) || /\b(tts|voice|audio|speech)\b/i.test(m.id + ' ' + m.note)) out.push(m);
            });
            /* 有的站点 /v1/models 只返回文本模型：继续试下一个路径，不把空列表当成最终结果 */
            if (out.length) return { models: out, connected: true, host: res.host };
        }
        if (last && last.authFailed) throw new Error(mmExplainError(last));
        /* MiniMax 没有稳定公开的语音模型列表接口：用「查询音色」接口确认 Key 和站点可用后，
           回退到官方内置语音模型列表，避免连上了却提示「未找到任何模型」 */
        try {
            await fetchMinimaxVoices();
            return { models: MM_MODEL_FALLBACKS.slice(), connected: true, host: cfg.apiHost || '', builtin: true };
        } catch (e2) {
            throw new Error(e2.message || mmExplainError(last, '拉取失败'));
        }
    }
    async function pullVoiceModels(btn, opts) {
        opts = opts || {};
        if (btn && btn.classList.contains('loading')) return;
        if (btn) { btn.classList.add('loading'); btn.disabled = true; }
        try {
            const r = await fetchMinimaxModels();
            const list = normalizeModelList((r && r.models) || []);
            if (list.length) {
                const cfg = load();
                const modelEl = document.getElementById('minimax-voice-model');
                const currentVal = (modelEl && modelEl.value) || cfg.voiceModel || '';
                const ids = list.map(m => m.id);
                const chosen = ids.indexOf(currentVal) >= 0 ? currentVal : (ids.indexOf(cfg.voiceModel) >= 0 ? cfg.voiceModel : ids[0]);
                renderVoiceModelSelect(list, chosen);
                cfg.voiceModel = chosen;
                cfg.voiceModelList = ids;
                save(cfg);
                if (!opts.silent) showToast('模型列表拉取成功！');
            } else {
                const cfg = load();
                cfg.voiceModelList = [];
                save(cfg);
                setModelSelectPlaceholder('未找到任何模型');
                if (!opts.silent) showToast('未找到任何模型');
            }
        } catch (e) {
            const msg = e.message || '拉取失败';
            /* 展开设置页时的静默刷新失败不要清掉已有模型下拉，只有手动点拉取才显示失败 */
            if (!opts.silent) {
                setModelSelectPlaceholder('拉取失败');
                showToast(msg);
            }
        }
        if (btn) { btn.classList.remove('loading'); btn.disabled = false; }
    }

    function initSettingsUI() {
        const cfg = load();
        const groupEl = document.getElementById('minimax-group-id');
        const keyEl = document.getElementById('minimax-api-key');
        const modelEl = document.getElementById('minimax-voice-model');
        if (!groupEl) return;
        groupEl.value = cfg.groupId || '';
        keyEl.value = cfg.apiKey || '';
        if (modelEl) {
            const savedList = Array.isArray(cfg.voiceModelList) ? cfg.voiceModelList : [];
            if (savedList.length) {
                const chosen = renderVoiceModelSelect(savedList, cfg.voiceModel || '');
                if (chosen && chosen !== cfg.voiceModel) {
                    cfg.voiceModel = chosen;
                    save(cfg);
                }
            } else if (modelEl.tagName === 'SELECT') {
                setModelSelectPlaceholder('请先拉取');
            } else {
                modelEl.value = cfg.voiceModel || MM_DEFAULT_MODEL;
            }
            if (!modelEl.__mmModelChangeBound) {
                modelEl.__mmModelChangeBound = true;
                modelEl.addEventListener('change', () => saveVoiceSettingsFromUI());
            }
        }
        const ambEl = document.getElementById('minimax-amb-bed');
        if (ambEl) ambEl.checked = cfg.ambBed !== false;

        document.getElementById('minimax-char-voice-btn')?.addEventListener('click', () => openCharVoiceModal('minimax'));
        document.getElementById('minimax-sfx-btn')?.addEventListener('click', openSfxModal);
        const modelPullBtn = document.getElementById('minimax-model-pull');
        if (modelPullBtn && !modelPullBtn.__mmBound) {
            modelPullBtn.__mmBound = true;
            modelPullBtn.addEventListener('click', () => pullVoiceModels(modelPullBtn));
        }
        /* 每次展开「MiniMax 语音设置」都静默拉一次最新模型列表，已下线的旧模型不再留在下拉框里 */
        const mmHead = document.querySelector('.kkt-collapse-head[data-collapse-toggle="minimax"]');
        if (mmHead && !mmHead.__mmModelRefreshBound) {
            mmHead.__mmModelRefreshBound = true;
            mmHead.addEventListener('click', () => {
                const group = mmHead.closest('.kkt-collapsible');
                if (!group || !group.classList.contains('collapsed')) return;
                const liveCfg = voiceCfgFromUI();
                if (!liveCfg.apiKey) return;
                pullVoiceModels(document.getElementById('minimax-model-pull'), { silent: true });
            });
        }

        const elKeyEl = document.getElementById('elevenlabs-api-key');
        if (elKeyEl) {
            elKeyEl.value = cfg.elApiKey || '';
            const elVoiceEl = document.getElementById('elevenlabs-voice-id');
            const elModelEl = document.getElementById('elevenlabs-model');
            const elStabEl = document.getElementById('elevenlabs-stability');
            const elBinauralEl = document.getElementById('elevenlabs-binaural');
            if (elVoiceEl) elVoiceEl.value = cfg.elVoiceId || '';
            if (elModelEl) elModelEl.value = cfg.elModel || 'eleven_multilingual_v2';
            if (elStabEl) elStabEl.value = (typeof cfg.elStability === 'number' ? cfg.elStability : 0.35);
            if (elBinauralEl) elBinauralEl.checked = !!cfg.elBinaural;
            document.getElementById('elevenlabs-char-voice-btn')?.addEventListener('click', () => openCharVoiceModal('elevenlabs'));
        }
    }

    /* ElevenLabs AI 音效生成：POST /v1/sound-generation，返回音频 blob */
    const EL_SFX_PROMPTS = {
        '轻喘': 'A soft gentle female breath, quiet exhale very close to the microphone, intimate, natural, not theatrical',
        '吻': 'A single soft wet kiss sound, short and natural, close up',
        '水声': 'Water bubbling and trickling softly, wet intimate sounds, close up, natural ambience',
        '雨声': 'Steady gentle rain falling on a window, soft rain ambience, no thunder, seamless background',
        '风声': 'Soft wind blowing outdoors, gentle airy ambience, steady and quiet',
        '雷声': 'Distant low thunder rumbling behind soft rain, calm ambience, not startling',
        '海浪': 'Ocean waves rolling onto a beach slowly and softly, steady seaside ambience',
        '篝火': 'A small campfire crackling and popping softly, close up warm ambience',
        '鸟叫': 'A few distant songbirds in the early morning, soft outdoors ambience, quiet',
        '夜声': 'Very quiet indoor night room tone, faint distant silence hum, no music, no voices',
        '被子': 'Soft bedsheets rustling as someone moves under a duvet, close fabric sounds, gentle'
    };
    /* 垫底素材要长一些才够循环，动作音要短 */
    const EL_SFX_DUR = { '轻喘': 2, '吻': 2 };
    async function genSfxWithElevenLabs(name) {
        const cfg = load();
        if (!cfg.elApiKey) throw new Error('请先在设置中配置 ElevenLabs API Key');
        const resp = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'xi-api-key': cfg.elApiKey },
            body: JSON.stringify({ text: EL_SFX_PROMPTS[name] || name, duration_seconds: EL_SFX_DUR[name] || 8 })
        });
        if (!resp.ok) {
            let msg = 'HTTP ' + resp.status;
            try { const j = await resp.json(); if (j.detail && j.detail.message) msg = j.detail.message; } catch (e) {}
            throw new Error('音效生成失败：' + msg);
        }
        const j = await resp.json();
        if (!j.audio_base64) throw new Error('音效生成未返回音频');
        const bin = atob(j.audio_base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: 'audio/mpeg' });
    }

    /* ===== 音效管理弹窗 ===== */
    function openSfxModal() {
        let overlay = document.getElementById('minimax-sfx-modal');
        if (overlay) overlay.remove();
        /* 内置录音的试听元素：重渲染和关窗都要停掉，否则会一直放 */
        const trying = [];
        const stopTrying = () => { trying.splice(0).forEach(a => { try { a.pause(); } catch (e) {} }); };
        overlay = document.createElement('div');
        overlay.id = 'minimax-sfx-modal';
        overlay.className = 'modal-overlay';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;';
        document.body.appendChild(overlay);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) { stopTrying(); overlay.remove(); } });

        const SFX_LABELS = { '轻喘': '轻喘', '吻': '吻' };
        /* 场景音也进同一个库：用户加了的就用自己的，没加的走 audio/ambience 内置素材。
           只列主名，别名（洗澡/海边/夜晚）不单独开栏。 */
        BED_MAIN.forEach(n => { SFX_LABELS[n] = n + '（垫底）'; });
        const escLabel = (s) => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
        async function render() {
            stopTrying();
            await ensureSfxSeeded();
            const sections = [];
            for (const key of Object.keys(SFX_LABELS)) {
                const isBed = BED_MAIN.includes(key);
                /* 这个场景还有没有自带的内置录音（夜声已经去掉了） */
                const hasBuiltin = isBed && !(BED_SCENES[key] && BED_SCENES[key].noBuiltin);
                /* 垫底场景只认用户自己加的：早期那批内置是程序合成的短音，
                   拿来循环会明显听到接缝，现在走 audio/ambience 的真实录音 */
                const list = (await listSfx(key)).filter(it => !isBed || !it.builtIn);
                const rows = list.map(item => `
                    <div class="mmv-row">
                        <span class="mmv-row-label">${item.builtIn ? '<b>内置</b> · ' : ''}${escLabel(item.label || '采样')} · ${new Date(item.createdAt).toLocaleString()}</span>
                        <button type="button" class="mmv-mini" data-sfx-play="${item.id}">试听</button>
                        <button type="button" class="mmv-mini" data-sfx-del="${item.id}">删除</button>
                    </div>`).join('');
                sections.push(`
                    <div class="mmv-sec">
                        <div class="mmv-sec-head">
                            <b class="mmv-sec-title">${SFX_LABELS[key]}</b>
                            <span class="mmv-sec-count">共 ${list.length} 个</span>
                        </div>
                        ${rows || `<div class="mmv-empty">${hasBuiltin ? '未添加 · 用内置录音' : '暂无音效'}</div>`}
                        <div class="mmv-tools">
                            <label class="mmv-btn">
                                ＋ 添加音效
                                <input type="file" accept="audio/*" multiple data-sfx-add="${key}" style="display:none;">
                            </label>
                            <button type="button" class="mmv-btn" data-sfx-gen="${key}">生成</button>
                            ${hasBuiltin ? `<button type="button" class="mmv-btn" data-bed-try="${BED_SCENES[key].file}">试听内置</button>` : ''}
                        </div>
                    </div>`);
            }
            overlay.querySelector('#sfx-body').innerHTML = sections.join('');
            overlay.querySelectorAll('[data-sfx-play]').forEach(btn => btn.addEventListener('click', () => {
                const id = btn.dataset.sfxPlay;
                dGetSfx(id).then(rec => { if (rec) playBlob(rec.blob); });
            }));
            overlay.querySelectorAll('[data-sfx-del]').forEach(btn => btn.addEventListener('click', async () => {
                await delSfx(btn.dataset.sfxDel);
                render();
            }));
            overlay.querySelectorAll('[data-sfx-add]').forEach(inp => inp.addEventListener('change', async () => {
                const files = Array.from(inp.files || []);
                for (const f of files) await addSfx(inp.dataset.sfxAdd, f, { label: f.name });
                inp.value = '';
                render();
            }));
            overlay.querySelectorAll('[data-bed-try]').forEach(btn => btn.addEventListener('click', () => {
                let a = btn._try;
                if (!a) {
                    a = new Audio('audio/ambience/' + btn.dataset.bedTry + '.mp3');
                    a.loop = true;
                    a.onerror = () => showToast('内置录音加载失败');
                    btn._try = a;
                    trying.push(a);
                }
                if (a.paused) { a.play().catch(() => {}); btn.textContent = '停止试听'; }
                else { a.pause(); btn.textContent = '试听内置'; }
            }));
            overlay.querySelectorAll('[data-sfx-gen]').forEach(btn => btn.addEventListener('click', async () => {
                const key = btn.dataset.sfxGen;
                btn.disabled = true;
                btn.textContent = '生成中…';
                try {
                    const blob = await genSfxWithElevenLabs(key);
                    await addSfx(key, blob, { label: 'ElevenLabs生成' });
                    showToast('音效已生成');
                } catch (e) {
                    showToast(e.message || '音效生成失败');
                }
                render();
            }));
        }
        overlay.innerHTML = `
            <div class="mmv-window">
                <div class="mmv-head">
                    <h3>音效管理</h3>
                    <button type="button" class="mmv-x" id="sfx-close">✕</button>
                </div>
                <div id="sfx-body" class="mmv-body">加载中…</div>
            </div>`;
        overlay.querySelector('#sfx-close').addEventListener('click', () => { stopTrying(); overlay.remove(); });
        render();
    }
    async function dGetSfx(id) {
        try {
            const d = await openTtsDb();
            return await new Promise((resolve) => {
                const req = d.transaction('sfx').objectStore('sfx').get(id);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => resolve(null);
            });
        } catch (e) { return null; }
    }

    /* 拉取 MiniMax 音色列表：POST /v1/get_voice（voice_type=all）；候选站点与 GroupId 由 mmRequest 统一处理 */
    async function fetchMinimaxVoices() {
        const cfg = voiceCfgFromUI();
        if (!cfg.apiKey) throw new Error('请先填写 API Key');
        const res = await mmRequest('/v1/get_voice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
            body: JSON.stringify({ voice_type: 'all' })
        }, cfg);
        if (!res.ok) throw new Error(mmExplainError(res, '拉取失败'));
        const data = res.data || {};
        if (mmBaseCode(data) !== 0) throw new Error(mmBaseMsg(data) || mmExplainError(res, '拉取失败'));
        const list = [];
        ['system_voice', 'voice_cloning', 'voice_cloning_repo', 'voice_generation'].forEach(k => {
            (data[k] || []).forEach(v => {
                if (v && v.voice_id && !list.some(x => x.id === v.voice_id)) list.push({ id: v.voice_id, name: v.voice_name || v.voice_id });
            });
        });
        return list;
    }

    // engine: 'minimax' | 'elevenlabs'——由所在设置组决定，弹窗内只填对应引擎的音色ID
    function openCharVoiceModal(engine) {
        const eng = engine === 'elevenlabs' ? 'elevenlabs' : 'minimax';
        const chars = (typeof db !== 'undefined' && db.characters) ? db.characters : [];
        if (!chars.length) return showToast('暂无角色');
        let overlay = document.getElementById('minimax-char-voice-modal');
        if (overlay) overlay.remove();
        overlay = document.createElement('div');
        overlay.id = 'minimax-char-voice-modal';
        overlay.className = 'modal-overlay';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;';
        const cfg = load();
        const dataKey = eng === 'minimax' ? 'charVoices' : 'charElVoices';
        const attr = eng === 'minimax' ? 'data-char-voice' : 'data-char-elvoice';
        const ph = eng === 'minimax' ? 'MiniMax音色ID' : 'ElevenLabs音色ID';
        const rows = chars.map(c => {
            const amb = (cfg.ambBedChar && cfg.ambBedChar[c.id]) || 'on';   // 默认开（环境音跟随→开）
            const asmr = asmrEnabled(c.id);
            return `
            <div class="mmv-cv-row">
                <div class="mmv-cv-avatar"><img src="${c.avatar || ''}" onerror="this.style.visibility='hidden'"></div>
                <div class="mmv-cv-main">
                    <div class="mmv-cv-name">${c.name || c.realName || '未命名'}</div>
                    <div class="mmv-cv-line">
                        <input type="text" class="mmv-cv-input" ${attr}="${c.id}" value="${(cfg[dataKey] && cfg[dataKey][c.id]) || ''}" placeholder="${ph}">
                        <select data-char-amb="${c.id}" class="mmv-cv-input mmv-cv-select" title="该角色的环境音垫底">
                            <option value="on"${amb === 'on' ? ' selected' : ''}>环境音·开</option>
                            <option value="off"${amb === 'off' ? ' selected' : ''}>环境音·关</option>
                        </select>
                    </div>
                    <div class="mmv-cv-asmr">
                        <label class="mmv-cv-asmr-label" data-ios-cb-skip>
                            <input type="checkbox" data-char-asmr="${c.id}" data-ios-cb-skip${asmr ? ' checked' : ''}>
                            <span class="mmv-asmr-track"></span>
                            <span class="mmv-asmr-text">ASMR</span>
                        </label>
                        <button type="button" class="mmv-mini" data-asmr-preview="${c.id}">试听</button>
                    </div>
                </div>
            </div>`;
        }).join('');
        overlay.innerHTML = `
            <div class="mmv-window">
                <div class="mmv-head">
                    <h3>角色语音设置</h3>
                    <button type="button" class="mmv-x" id="mm-cv-close">✕</button>
                </div>
                <div class="mmv-body">${rows}</div>
                <div class="mmv-actions">
                    <button type="button" class="mmv-btn mmv-btn-primary" id="mm-cv-save">保存</button>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        overlay.querySelector('#mm-cv-close').addEventListener('click', () => overlay.remove());
        /* 试听：先摘掉还没保存的音色也没关系，用它已保存的那个 */
        overlay.querySelectorAll('[data-asmr-preview]').forEach(btn => btn.addEventListener('click', async () => {
            btn.disabled = true;
            btn.textContent = '渲染中…';
            try { await previewAsmr(btn.dataset.asmrPreview); }
            catch (e) { showToast(e.message || '试听失败'); }
            btn.disabled = false;
            btn.textContent = '试听';
        }));
        overlay.querySelector('#mm-cv-save').addEventListener('click', () => {
            const c = load();
            c.charEngines = c.charEngines || {};
            c.ambBedChar = c.ambBedChar || {};
            c.charAsmr = c.charAsmr || {};
            overlay.querySelectorAll('[data-char-asmr]').forEach(cb => {
                const id = cb.dataset.charAsmr;
                if (cb.checked) c.charAsmr[id] = true; else delete c.charAsmr[id];
            });
            overlay.querySelectorAll('[data-char-amb]').forEach(sel => {
                const id = sel.dataset.charAmb, val = sel.value;
                if (val) c.ambBedChar[id] = val; else delete c.ambBedChar[id];
            });
            if (eng === 'minimax') {
                c.charVoices = c.charVoices || {};
                overlay.querySelectorAll('[data-char-voice]').forEach(input => {
                    const id = input.dataset.charVoice, val = cleanVoiceId(input.value);
                    const old = c.charVoices[id] || '';
                    if (val) { c.charVoices[id] = val; delete c.charEngines[id]; }
                    else delete c.charVoices[id];
                    /* 音色变了：旧音色的缓存整批作废，换过音色的老语音条用新音色重说 */
                    if (old && old !== val) purgeVoiceCache(old);
                });
            } else {
                c.charElVoices = c.charElVoices || {};
                overlay.querySelectorAll('[data-char-elvoice]').forEach(input => {
                    const id = input.dataset.charElvoice, val = input.value.trim();
                    const old = c.charElVoices[id] || '';
                    if (val) { c.charElVoices[id] = val; c.charEngines[id] = 'elevenlabs'; }
                    else { delete c.charElVoices[id]; delete c.charEngines[id]; }
                    if (old && old !== val) purgeVoiceCache(old);
                });
            }
            save(c);
            overlay.remove();
            showToast('角色语音设置已保存');
        });
        const fetchBtn = overlay.querySelector('#mm-cv-fetch');
        if (fetchBtn) fetchBtn.remove();   // 拉取音色按钮已下线（音色ID 直接手填）
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSettingsUI);
    } else {
        initSettingsUI();
    }

    /* zk12：只合成不播放——海绵音乐克隆素材用（按角色的引擎/音色返回音频 Blob） */
    async function synthBytes(text, characterId, opts) {
        if (resolveEngine(characterId) === 'elevenlabs') {
            const cfg = load();
            if (!cfg.elApiKey) throw new Error('请先在设置中配置 ElevenLabs API Key');
            const voiceId = resolveElVoiceId(characterId);
            if (!voiceId) throw new Error('未设置 ElevenLabs 音色ID');
            const model = cfg.elModel || 'eleven_multilingual_v2';
            const vs = { stability: (typeof cfg.elStability === 'number' ? cfg.elStability : 0.35), similarity_boost: 0.8 };
            if (model.indexOf('eleven_v4') !== 0) vs.style = 0.3;
            const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'xi-api-key': cfg.elApiKey },
                body: JSON.stringify({ text: text, model_id: model, voice_settings: vs })
            });
            if (!resp.ok) throw new Error('ElevenLabs合成失败：HTTP ' + resp.status);
            return await resp.blob();
        }
        const cfg = load();
        if (!cfg.apiKey) throw new Error('请先在设置中配置 API Key');
        const voiceId = (opts && opts.voiceId) ? opts.voiceId : resolveVoiceId(characterId);
        if (!voiceId) throw new Error('未设置音色ID');
        const model = cfg.voiceModel || MM_DEFAULT_MODEL;
        const synth = await minimaxT2A(cfg, {
            model: model,
            text: text,
            stream: false,
            voice_setting: { voice_id: voiceId, speed: (opts && opts.speed) ? opts.speed : 1.0, vol: 1.0, pitch: 0 },
            audio_setting: { sample_rate: 32000, format: 'wav', channel: 1 }
        });
        const hex = synth.audioHex;
        const bytes = new Uint8Array(hex.length / 2);
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
        return new Blob([bytes], { type: 'audio/wav' });
    }

    /* ===== 流式语音通话（参考 StarHub 实时语音通话教程） =====
       通话时一条角色语音不再等整段合成完才播：
       MiniMax T2A V2 用 stream:true 返回 SSE，每个事件里是 hex 编码的 32k/16bit 单声道 PCM；
       按 0.5 秒启动缓冲攒第一块，再按 AudioContext 时间轴连续排程，句与句之间尽量不断气。 */
    const STREAM_PCM_RATE = 32000;
    const STREAM_PREROLL_BYTES = 32000; // 0.5 秒 @ 32kHz * 16bit
    const STREAM_SCHEDULE_LEAD = 0.05;
    const STREAM_MAX_LEAD_UNITS = 2; // 最多领先已播完位置两句
    let _streamCtx = null;

    function getStreamCtx() {
        if (_streamCtx) return _streamCtx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { _streamCtx = new AC(); } catch (e) { _streamCtx = null; }
        return _streamCtx;
    }
    function unlockStreamAudio() {
        const ctx = getStreamCtx();
        if (!ctx) return;
        try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
        try {
            const b = ctx.createBuffer(1, 1, 22050);
            const s = ctx.createBufferSource();
            s.buffer = b; s.connect(ctx.destination); s.start(0);
        } catch (e) {}
    }
    function isAbortError(e) {
        return !!(e && (e.__aborted || e.name === 'AbortError'));
    }
    function hexToPcmBytes(hex) {
        let s = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
        if (s.length & 1) s = s.slice(0, -1); // 半个字节丢弃，完整字节照常播
        const out = new Uint8Array(s.length / 2);
        for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
        return out;
    }
    function pcmChunksToWavBlob(chunks, rate) {
        let total = 0;
        (chunks || []).forEach(c => { total += c.length; });
        const buf = new ArrayBuffer(44 + total);
        const view = new DataView(buf);
        const u8 = new Uint8Array(buf);
        const wr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
        wr(0, 'RIFF'); view.setUint32(4, 36 + total, true); wr(8, 'WAVE');
        wr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
        view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
        wr(36, 'data'); view.setUint32(40, total, true);
        let off = 44;
        (chunks || []).forEach(c => { u8.set(c, off); off += c.length; });
        return new Blob([buf], { type: 'audio/wav' });
    }

    async function minimaxT2AStream(cfg, body, onPcmBytes, signal) {
        if (!cleanMinimaxKey(cfg.apiKey)) throw new Error('请先在设置中配置 API Key');
        const candidates = mmCandidates(cfg);
        if (!candidates.length) throw new Error('没有可用的 MiniMax 站点');
        let lastError = null;
        for (let ci = 0; ci < candidates.length; ci++) {
            const cand = candidates[ci];
            if (signal && signal.aborted) { const e = new Error('语音已取消'); e.__aborted = true; throw e; }
            const controller = new AbortController();
            let outerAborted = false;
            const onOuterAbort = () => { outerAborted = true; try { controller.abort(); } catch (e) {} };
            if (signal) signal.addEventListener('abort', onOuterAbort, { once: true });
            let headerTimer = setTimeout(() => { try { controller.abort(); } catch (e) {} }, 15000);
            let resp = null;
            try {
                resp = await fetch(mmCandidateUrl(cand, '/v1/t2a_v2', cleanGroupId(cfg.groupId)), {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'text/event-stream',
                        'Authorization': 'Bearer ' + cleanMinimaxKey(cfg.apiKey)
                    },
                    body: JSON.stringify(body),
                    signal: controller.signal
                });
            } catch (e) {
                clearTimeout(headerTimer);
                if (signal) signal.removeEventListener('abort', onOuterAbort);
                if (outerAborted || (signal && signal.aborted)) { const ae = new Error('语音已取消'); ae.__aborted = true; throw ae; }
                lastError = e; continue;
            }
            clearTimeout(headerTimer);
            try {
                if (!resp.ok) {
                    let text = ''; try { text = await resp.text(); } catch (e) {}
                    let data = null; try { data = JSON.parse(text); } catch (e) {}
                    if (resp.status === 401 || resp.status === 403 || (data && mmIsAuthFail(resp.status, data))) {
                        lastError = new Error(mmExplainError({ authFailed: true, anyAuth: true, data: data, status: resp.status }, 'MiniMax 鉴权失败'));
                        continue;
                    }
                    if (resp.status === 404 || resp.status === 405) {
                        lastError = new Error('当前站点不支持流式语音接口');
                        continue;
                    }
                    throw new Error((data && mmBaseMsg(data)) || ('MiniMax 请求失败：HTTP ' + resp.status));
                }
                mmRememberHost(cfg, cand);
                const ctype = String((resp.headers && resp.headers.get('content-type')) || '').toLowerCase();
                if (ctype.indexOf('application/json') >= 0) {
                    const data = await resp.json();
                    const code = mmBaseCode(data);
                    if (code !== 0) throw new Error(mmBaseMsg(data) || ('MiniMax 错误 ' + code));
                    const hex = data && data.data && data.data.audio;
                    const bytes = hexToPcmBytes(hex);
                    if (!bytes.length) throw new Error('接口返回成功但没有音频数据');
                    onPcmBytes(bytes);
                    return { bytes: bytes.length };
                }
                if (!resp.body || typeof resp.body.getReader !== 'function') throw new Error('当前环境不支持流式读取');
                const reader = resp.body.getReader();
                const decoder = new TextDecoder('utf-8');
                let textBuf = '';
                let gotAudio = false;
                let ended = false;
                const emitHex = (hex) => {
                    const bytes = hexToPcmBytes(hex);
                    if (!bytes.length) return;
                    gotAudio = true;
                    onPcmBytes(bytes);
                };
                const handleRaw = (raw) => {
                    if (!raw) return;
                    const dataLines = [];
                    raw.split(/\r?\n/).forEach(line => {
                        if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
                    });
                    const payload = dataLines.join('\n').trim();
                    if (!payload || payload === '[DONE]') return;
                    let obj = null;
                    try { obj = JSON.parse(payload); } catch (e) { return; } // 心跳/非 JSON 行直接忽略
                    const code = mmBaseCode(obj);
                    if (code !== 0) {
                        const er = new Error(mmBaseMsg(obj) || ('MiniMax 流式合成失败（' + code + '）'));
                        er.code = code;
                        throw er;
                    }
                    const d = obj.data || {};
                    const st = Number(d.status || 0);
                    const hex = d.audio || '';
                    if (st === 2) {
                        // 正常最后一块是汇总整段音频：已经边收边播过了，不能再拼一遍；只有前面完全没收到时才拿来兜底
                        if (!gotAudio && hex) emitHex(hex);
                        ended = true;
                    } else if (hex) {
                        emitHex(hex);
                    }
                };
                try {
                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        textBuf += decoder.decode(value, { stream: true });
                        let sep;
                        while ((sep = textBuf.match(/\r?\n\r?\n/))) {
                            const raw = textBuf.slice(0, sep.index);
                            textBuf = textBuf.slice(sep.index + sep[0].length);
                            handleRaw(raw);
                            if (ended) break;
                        }
                        if (ended) break;
                    }
                    textBuf += decoder.decode();
                    if (!ended && textBuf.trim()) handleRaw(textBuf);
                    if (ended) { try { reader.cancel(); } catch (e) {} }
                    if (!ended) { const e = new Error('语音流提前中断'); e.afterAudio = gotAudio; throw e; }
                    if (!gotAudio) throw new Error('语音流没有返回音频');
                    return { bytes: gotAudio };
                } catch (e) {
                    try { reader.cancel(); } catch (_) {}
                    if (outerAborted || (signal && signal.aborted)) { const ae = new Error('语音已取消'); ae.__aborted = true; throw ae; }
                    if (e && e.afterAudio === undefined) e.afterAudio = gotAudio;
                    throw e;
                }
            } catch (e) {
                if (isAbortError(e)) throw e;
                if (e && e.afterAudio) throw e; // 已经放出过声音，不允许重试造成重复
                if (e && e.code) throw e;
                lastError = e;
                // 连接过程里的网络错误/站点错误继续尝试下一个候选站点；参数类服务端错误直接抛
                if (e && /^MiniMax 请求失败|当前站点不支持|鉴权/.test(String(e.message || ''))) continue;
                if (e && e.name && /TypeError|Network/.test(e.name)) continue;
                throw e;
            } finally {
                clearTimeout(headerTimer);
                if (signal) signal.removeEventListener('abort', onOuterAbort);
            }
        }
        throw lastError || new Error('MiniMax 流式连接失败');
    }

    function canStreamVoice(characterId) {
        if (asmrEnabled(characterId)) return false;
        const cfg = load();
        if (resolveEngine(characterId) === 'elevenlabs') {
            return !!String(cfg.elApiKey || '').trim() && !!resolveElVoiceId(characterId);
        }
        return !!cleanMinimaxKey(cfg.apiKey) && !!resolveVoiceId(characterId);
    }

    /* 一轮通话的流式语音播放器：
       enqueue(台词, meta) → 文字一稳定就把这段送进合成；每段按 0.5 秒缓冲 + AudioContext 时间轴无缝接起来；
       finish() 等最后一段真正播完才结束；cancel() 挂断/切轮时把合成、排程和声音一起停掉。 */
    function createStreamPlayer(options) {
        const opts = options || {};
        const characterId = opts.characterId;
        const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : function () {};
        const cfg = load();
        const engine = resolveEngine(characterId);
        const mmReady = engine !== 'elevenlabs' && !!cleanMinimaxKey(cfg.apiKey) && !!resolveVoiceId(characterId) && !asmrEnabled(characterId);
        const voiceId = resolveVoiceId(characterId);
        const model = cfg.voiceModel || MM_DEFAULT_MODEL;
        const ctx = getStreamCtx();
        if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }

        const units = [];
        let nextK = 0;
        let ack = 0;
        let pumping = false;
        let canceled = false;
        let closed = false;
        let pendingNodes = 0;
        let nextTime = 0;
        let waiters = [];
        let finishWaiters = [];
        let activeCtrl = null;
        let legacyRunning = false;
        let bedStarted = false;

        function hasShotMarker(text) {
            const raw = String(text || '');
            MARKER_RE.lastIndex = 0;
            let m;
            while ((m = MARKER_RE.exec(raw))) {
                if (SHOT_SFX[m[1]]) return true;
            }
            return false;
        }
        async function maybeStartBed(u) {
            if (bedStarted) return;
            let plan = null;
            try { plan = planVoice(u.text, characterId); } catch (e) { plan = null; }
            if (plan && plan.bed) {
                bedStarted = true;
                try { await startBed(plan.bed); } catch (e) {}
            }
        }

        function emit(type, unit, extra) {
            try { onEvent(Object.assign({ type: type, unit: unit }, extra || {})); } catch (e) {}
        }
        function wake() {
            const ws = waiters; waiters = [];
            ws.forEach(fn => { try { fn(); } catch (e) {} });
        }
        function waitWake() { return new Promise(resolve => waiters.push(resolve)); }
        function abortedError() { const e = new Error('语音已取消'); e.__aborted = true; return e; }
        function checkCanceled() { if (canceled) throw abortedError(); }
        function concatBytes(a, b) {
            if (!a || !a.length) return b;
            if (!b || !b.length) return a;
            const out = new Uint8Array(a.length + b.length);
            out.set(a, 0); out.set(b, a.length);
            return out;
        }
        function maybeResolveFinish() {
            if (canceled || finishWaiters.length) {
                const ready = canceled || (units.every(u => u.done) && pendingNodes === 0);
                if (ready) {
                    const ws = finishWaiters; finishWaiters = [];
                    ws.forEach(fn => { try { fn(); } catch (e) {} });
                }
            }
        }

        function schedulePcmUnit(u, bytes) {
            if (!ctx || canceled || !bytes || bytes.length < 2) return;
            const n = bytes.length >> 1;
            const view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
            const buf = ctx.createBuffer(1, n, STREAM_PCM_RATE);
            const dst = buf.getChannelData(0);
            for (let i = 0; i < n; i++) dst[i] = view.getInt16(i * 2, true) / 32768;
            const at = Math.max(nextTime, ctx.currentTime + STREAM_SCHEDULE_LEAD);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            u.pending++; pendingNodes++;
            u.nodes.add(src);
            u.scheduledChunks++;
            src.onended = () => {
                try { u.nodes.delete(src); } catch (e) {}
                if (canceled) return;
                u.pending--; pendingNodes--;
                maybeAckUnit(u);
                maybeResolveFinish();
                wake();
            };
            src.start(at);
            nextTime = at + n / STREAM_PCM_RATE;
            if (!u.audioStarted) {
                u.audioStarted = true;
                const delay = Math.max(0, (at - ctx.currentTime) * 1000);
                u.startTimer = setTimeout(() => {
                    if (!canceled && !u.done) emit('audioStart', u);
                }, delay);
            }
        }
        function flushPlayBuf(u) {
            if (!u.playBuf || !u.playBuf.length) return;
            const bytes = u.playBuf;
            u.playBuf = new Uint8Array(0);
            u.started = true;
            schedulePcmUnit(u, bytes);
        }
        function feedUnitPcm(u, bytes, isEnd) {
            if (canceled) return;
            if (bytes && bytes.length) {
                if (u.meta && u.meta.capture) u.rawChunks.push(bytes);
                let data = u.tail ? concatBytes(u.tail, bytes) : bytes;
                if (data.length & 1) { u.tail = data.slice(data.length - 1); data = data.slice(0, data.length - 1); }
                else u.tail = null;
                if (data.length) {
                    u.byteCount += data.length;
                    u.playBuf = concatBytes(u.playBuf, data);
                }
            }
            if (isEnd) u.audioEnded = true;
            if (!u.started) {
                if (isEnd || u.byteCount >= STREAM_PREROLL_BYTES) flushPlayBuf(u);
            } else {
                flushPlayBuf(u);
            }
            if (isEnd) {
                if (u.tail && u.tail.length) u.tail = null; // 最后半个采样点丢弃
                maybeAckUnit(u);
            }
        }
        function finalizeUnit(u, info) {
            if (u.done) return;
            u.done = true;
            if (u.startTimer) { clearTimeout(u.startTimer); u.startTimer = null; }
            let blob = null;
            if (u.meta && u.meta.capture) {
                if (u.captureBlobOverride) blob = u.captureBlobOverride;
                else if (u.legacyBlobs && u.legacyBlobs.length) blob = new Blob(u.legacyBlobs, { type: u.legacyBlobs[0].type || 'audio/mpeg' });
                else if (u.rawChunks && u.rawChunks.length) blob = pcmChunksToWavBlob(u.rawChunks, STREAM_PCM_RATE);
            }
            ack = Math.max(ack, u.k);
            emit('end', u, { blob: blob, failed: !!(info && info.failed) });
            maybeResolveFinish();
            wake();
        }
        function maybeAckUnit(u) {
            if (canceled || u.done) return;
            if (u.audioEnded && u.pending === 0) finalizeUnit(u);
        }

        async function runStreamUnit(u) {
            const text = stripMarkers(u.text);
            if (!text) { u.audioEnded = true; finalizeUnit(u); return; }
            await maybeStartBed(u);
            let gotAny = false;
            const ctrl = new AbortController();
            activeCtrl = ctrl;
            try {
                await minimaxT2AStream(cfg, {
                    model: model,
                    text: text,
                    stream: true,
                    stream_options: { exclude_aggregated_audio: true },
                    voice_setting: { voice_id: voiceId, speed: 1.0, vol: 1.0, pitch: 0 },
                    audio_setting: { sample_rate: STREAM_PCM_RATE, bitrate: 128000, format: 'pcm', channel: 1 }
                }, (bytes) => {
                    if (canceled) return;
                    gotAny = true;
                    feedUnitPcm(u, bytes, false);
                }, ctrl.signal);
                checkCanceled();
                if (!gotAny) throw new Error('语音流没有返回音频');
                feedUnitPcm(u, new Uint8Array(0), true);
            } catch (e) {
                if (isAbortError(e) || canceled) return;
                if (!gotAny && u.scheduledChunks === 0) throw e; // 还没出声：交给上层回退整句合成
                console.warn('[stream-voice] 语音流中断，按已收部分收尾:', e);
                u.streamIncomplete = true;
                feedUnitPcm(u, new Uint8Array(0), true);
            } finally {
                if (activeCtrl === ctrl) activeCtrl = null;
            }
        }

        async function runBlobUnit(u) {
            const clean = stripMarkers(u.text);
            if (!clean) { u.audioEnded = true; finalizeUnit(u); return; }
            await maybeStartBed(u);
            const blob = await synthBytes(clean, characterId);
            if (canceled) return;
            if (!blob || !blob.size) throw new Error('语音合成失败');
            if (u.meta && u.meta.capture) u.captureBlobOverride = blob;
            if (!ctx) throw new Error('当前环境不支持音频播放');
            const arr = await blob.arrayBuffer();
            const audioBuf = await new Promise((resolve, reject) => {
                try { ctx.decodeAudioData(arr.slice(0), resolve, reject); } catch (e) { reject(e); }
            });
            if (canceled) return;
            const at = Math.max(nextTime, ctx.currentTime + STREAM_SCHEDULE_LEAD);
            const src = ctx.createBufferSource();
            src.buffer = audioBuf; src.connect(ctx.destination);
            u.pending++; pendingNodes++; u.nodes.add(src); u.scheduledChunks++;
            if (!u.audioStarted) {
                u.audioStarted = true;
                const delay = Math.max(0, (at - ctx.currentTime) * 1000);
                u.startTimer = setTimeout(() => { if (!canceled && !u.done) emit('audioStart', u); }, delay);
            }
            src.onended = () => {
                try { u.nodes.delete(src); } catch (e) {}
                if (canceled) return;
                u.pending--; pendingNodes--;
                maybeAckUnit(u); maybeResolveFinish(); wake();
            };
            src.start(at);
            nextTime = at + audioBuf.duration;
            u.audioEnded = true;
            maybeAckUnit(u);
        }

        function waitAudioFinished(a) {
            return new Promise(resolve => {
                let done = false, iv = null, tm = null;
                const fin = () => { if (done) return; done = true; if (iv) clearInterval(iv); if (tm) clearTimeout(tm); resolve(); };
                if (!a || typeof a.addEventListener !== 'function') return fin();
                if (a.ended) return fin();
                try { a.addEventListener('ended', fin, { once: true }); } catch (e) {}
                iv = setInterval(() => { if (a.ended || canceled) fin(); }, 120);
                tm = setTimeout(fin, 180000);
            });
        }

        async function runLegacyUnit(u) {
            while (pendingNodes > 0 && !canceled) await waitWake();
            checkCanceled();
            u.legacyBlobs = [];
            const prevHook = _captureHook;
            if (u.meta && u.meta.capture) setCaptureHook(b => { if (b) u.legacyBlobs.push(b); });
            legacyRunning = true;
            try {
                const lastAudio = await speakSequence(u.text, characterId);
                if (!u.audioStarted) { u.audioStarted = true; emit('audioStart', u); }
                await waitAudioFinished(lastAudio);
            } finally {
                legacyRunning = false;
                bedStarted = false;
                setCaptureHook(prevHook);
            }
            checkCanceled();
            u.audioEnded = true;
            u.pending = 0;
            finalizeUnit(u);
        }

        async function pump() {
            if (pumping) return;
            pumping = true;
            try {
                while (!canceled) {
                    const u = units.find(x => !x.processed);
                    if (!u) break;
                    if (u.k > ack + STREAM_MAX_LEAD_UNITS) { await waitWake(); continue; }
                    u.processed = true;
                    emit('start', u);
                    try {
                        if (hasShotMarker(u.text) || ASMR_MARK.test(String(u.text || ''))) {
                            await runLegacyUnit(u);
                        } else if (mmReady) {
                            try {
                                await runStreamUnit(u);
                            } catch (e) {
                                if (isAbortError(e) || canceled) break;
                                console.warn('[stream-voice] 流式合成失败，改整句兜底:', e);
                                await runBlobUnit(u);
                            }
                        } else {
                            await runBlobUnit(u);
                        }
                    } catch (e) {
                        if (isAbortError(e) || canceled) break;
                        console.warn('[stream-voice] 语音合成失败:', e);
                        emit('error', u, { error: e });
                        u.pending = 0;
                        finalizeUnit(u, { failed: true });
                    }
                    wake();
                }
            } finally {
                pumping = false;
            }
            maybeResolveFinish();
        }

        return {
            enqueue: function (text, meta) {
                if (canceled) return null;
                const unit = {
                    k: ++nextK, text: String(text == null ? '' : text), meta: meta || {},
                    processed: false, done: false, started: false, audioStarted: false, audioEnded: false,
                    pending: 0, scheduledChunks: 0, byteCount: 0, nodes: new Set(),
                    rawChunks: [], playBuf: new Uint8Array(0), tail: null, startTimer: null,
                    captureBlobOverride: null, legacyBlobs: null
                };
                units.push(unit);
                pump();
                return unit.k;
            },
            finish: function () {
                closed = true;
                pump();
                return new Promise(resolve => {
                    finishWaiters.push(function () {
                        if (bedStarted) {
                            bedStarted = false;
                            setTimeout(() => { if (!canceled) { try { stopBed(false); } catch (e) {} } }, 1000);
                        }
                        resolve();
                    });
                    maybeResolveFinish();
                });
            },
            cancel: function () {
                if (canceled) return;
                canceled = true;
                if (activeCtrl) { try { activeCtrl.abort(); } catch (e) {} activeCtrl = null; }
                if (legacyRunning) { try { stop(); } catch (e) {} }
                if (bedStarted) { bedStarted = false; try { stopBed(true); } catch (e) {} }
                units.forEach(u => {
                    if (u.startTimer) { clearTimeout(u.startTimer); u.startTimer = null; }
                    u.nodes.forEach(src => { try { src.onended = null; src.stop(); } catch (e) {} });
                    u.nodes.clear();
                    u.pending = 0;
                });
                pendingNodes = 0;
                const ws = waiters; waiters = [];
                ws.forEach(fn => { try { fn(); } catch (e) {} });
                const fw = finishWaiters; finishWaiters = [];
                fw.forEach(fn => { try { fn(); } catch (e) {} });
            },
            get pendingAudio() { return pendingNodes; },
            get acked() { return ack; }
        };
    }

    window.MinimaxVoice = { speak, speakSequence, prepareAutoVoice, playAutoVoice, playSfx, needsSequence, planVoice, bedForStore, stripMarkers, ambEnabled, stop, stopBedSoft: stopBed, playBedStored: startBed, resolveVoiceId, resolveEngine, resolveElVoiceId, load, save, getCachedAudio, putCachedAudio, purgeVoiceCache, persistToMessage, genVoiceStale, listSfx, addSfx, delSfx, setCaptureHook, setPlaybackHook, saveVoiceSettingsFromUI, saveElevenLabsFromUI, synthBytes, unlockStreamAudio, canStreamVoice, createStreamPlayer, pcmChunksToWavBlob };
})();
