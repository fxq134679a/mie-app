/* ============================================================
   backup_extras.js — 备份补充模块
   把之前漏掉的独立 IndexedDB / localStorage 数据统一打包和恢复：
   日历、推特 XSocialDB、吃了么、通话语音、语音接口与音效、
   Instagram 本地相册帖子、页面背景美化、情侣空间、叽哩叽哩。
   ============================================================ */
(function () {
    'use strict';

    const CAL_PREFIX = 'mie_calendar_';
    const LOCAL_SECTIONS = {
        instagram: ['uwu_ig_photos', 'uwu_ig_posts'],
        coupleWidget: ['mie_couple_widget_last_v1'],
        jili: ['ai_phone_jili_state_v1', 'ai_phone_jili_tomb_v1', 'ai_phone_jili_added_v1'],
        voice: ['uwu_minimax_voice', 'uwu_sfx_seeded']
    };
    const PAGE_BG_KEYS = [
        // 菜单页 / 搜索框（共用）背景
        'mie_menu_bg_v1', 'mie_menu_bg_kind', 'mie_menu_bg_rot', 'mie_menu_bg_crop',
        'mie_menu_theme', 'mie_menu_card_frost', 'mie_menu_card_blur', 'mie_menu_card_alpha',
        'mie_menu_bg_presets', 'mie_menu_bg_preset_cur',
        // 聊天列表日/夜背景
        'mie_chat_list_bg_v1', 'mie_chat_list_style_v1', 'mie_chat_list_variant_v1',
        'mie_chat_list_night_variant_v1', 'mie_chat_list_night_preset',
        // 联系人页日/夜背景 + 顶部横幅
        'mie_contacts_bg_v1', 'mie_contacts_bg_night_v1', 'mie_friends_banner_v1'
    ];
    const PAGE_BG_MEDIA_ALWAYS = ['mie_menu_bg_video_v1', 'mie_chat_list_night_media'];

    /* ---------- 通用 base64 / 二进制 ---------- */
    function blobToBase64(blob) {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => {
                const s = String(r.result || '');
                const i = s.indexOf(',');
                resolve(i >= 0 ? s.slice(i + 1) : s);
            };
            r.onerror = () => reject(r.error || new Error('read blob failed'));
            r.readAsDataURL(blob);
        });
    }
    function bufToBase64(buf) {
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        return btoa(bin);
    }
    function base64ToBlob(data, type) {
        const bin = atob(data || '');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: type || 'application/octet-stream' });
    }
    function base64ToBytes(data) {
        const bin = atob(data || '');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    /* ---------- Blob 等特殊值递归编码（IndexedDB 记录里可能嵌套 Blob） ---------- */
    async function encodeValue(v) {
        if (v instanceof Blob) {
            return { __mieBlob: 1, type: v.type || '', data: await blobToBase64(v) };
        }
        if (v instanceof ArrayBuffer) {
            return { __mieBuf: 1, data: bufToBase64(v) };
        }
        if (v && ArrayBuffer.isView(v)) {
            return { __mieView: 1, ctor: v.constructor && v.constructor.name || 'Uint8Array', data: bufToBase64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) };
        }
        if (v instanceof Date) {
            return { __mieDate: 1, v: v.toISOString() };
        }
        if (Array.isArray(v)) {
            const out = [];
            for (const x of v) out.push(await encodeValue(x));
            return out;
        }
        if (v && typeof v === 'object') {
            const out = {};
            for (const k of Object.keys(v)) out[k] = await encodeValue(v[k]);
            return out;
        }
        return v;
    }
    function decodeValue(v) {
        if (Array.isArray(v)) return v.map(decodeValue);
        if (v && typeof v === 'object') {
            if (v.__mieBlob) return base64ToBlob(v.data, v.type);
            if (v.__mieBuf) return base64ToBytes(v.data).buffer;
            if (v.__mieView) {
                const bytes = base64ToBytes(v.data);
                const C = (v.ctor && window[v.ctor]) ? window[v.ctor] : Uint8Array;
                try { return new C(bytes.buffer, bytes.byteOffset, bytes.byteLength); } catch (e) { return bytes; }
            }
            if (v.__mieDate) return new Date(v.v);
            const out = {};
            for (const k of Object.keys(v)) out[k] = decodeValue(v[k]);
            return out;
        }
        return v;
    }

    /* ---------- IndexedDB 通用导出 / 恢复 ---------- */
    function reqP(req) {
        return new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error || new Error('idb request failed'));
        });
    }
    function txDone(tx) {
        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error || new Error('idb tx failed'));
            tx.onabort = () => reject(tx.error || new Error('idb tx aborted'));
        });
    }
    function openExistingDb(name) {
        return new Promise((resolve, reject) => {
            if (typeof indexedDB === 'undefined') { resolve(null); return; }
            let created = false;
            let req;
            try { req = indexedDB.open(name); } catch (e) { reject(e); return; }
            req.onupgradeneeded = () => { created = true; };
            req.onerror = () => reject(req.error || new Error('open db failed'));
            req.onsuccess = () => {
                const db = req.result;
                if (!created) { resolve(db); return; }
                // 数据库原本不存在：indexedDB.open(name) 刚建了个空库，删掉避免留下垃圾
                try { db.close(); } catch (e) { }
                try {
                    const del = indexedDB.deleteDatabase(name);
                    const done = () => resolve(null);
                    del.onsuccess = done; del.onerror = done; del.onblocked = done;
                } catch (e) { resolve(null); }
            };
        });
    }
    async function dbExists(name) {
        if (typeof indexedDB === 'undefined') return false;
        if (typeof indexedDB.databases === 'function') {
            try {
                const list = await indexedDB.databases();
                return (list || []).some(d => d && d.name === name);
            } catch (e) { return null; }
        }
        return null;
    }
    async function dumpIdb(name) {
        try {
            const exists = await dbExists(name);
            if (exists === false) return null;
            const db = await openExistingDb(name);
            if (!db) return null;
            const schema = [];
            const stores = {};
            const version = db.version;
            const names = Array.from(db.objectStoreNames);
            for (const sn of names) {
                const tx = db.transaction(sn, 'readonly');
                const st = tx.objectStore(sn);
                const info = {
                    name: sn,
                    keyPath: st.keyPath === undefined ? null : st.keyPath,
                    autoIncrement: !!st.autoIncrement,
                    indexes: Array.from(st.indexNames).map(iname => {
                        const ix = st.index(iname);
                        return { name: ix.name, keyPath: ix.keyPath, unique: !!ix.unique, multiEntry: !!ix.multiEntry };
                    })
                };
                schema.push(info);
                const kReq = st.getAllKeys();
                const vReq = st.getAll();
                const [keys, values] = await Promise.all([reqP(kReq), reqP(vReq)]);
                const rows = [];
                for (let i = 0; i < values.length; i++) {
                    try {
                        rows.push({ key: keys[i], value: await encodeValue(values[i]) });
                    } catch (e) { console.warn('[备份] 记录编码失败:', name, sn, e); }
                }
                stores[sn] = rows;
            }
            try { db.close(); } catch (e) { }
            return { version, schema, stores };
        } catch (e) {
            console.warn('[备份] 读取 IndexedDB 失败:', name, e);
            return null;
        }
    }
    function createDbFromPack(name, pack) {
        return new Promise((resolve, reject) => {
            const version = Math.max(1, Number(pack.version) || 1);
            let req;
            try { req = indexedDB.open(name, version); } catch (e) { reject(e); return; }
            let blockedResolved = false;
            req.onupgradeneeded = () => {
                const d = req.result;
                for (const s of (pack.schema || [])) {
                    if (!s || !s.name || d.objectStoreNames.contains(s.name)) continue;
                    const opts = {};
                    if (s.keyPath !== null && s.keyPath !== undefined) opts.keyPath = s.keyPath;
                    if (s.autoIncrement) opts.autoIncrement = true;
                    const st = d.createObjectStore(s.name, opts);
                    for (const ix of (s.indexes || [])) {
                        if (!ix || !ix.name) continue;
                        try { st.createIndex(ix.name, ix.keyPath, { unique: !!ix.unique, multiEntry: !!ix.multiEntry }); } catch (e) { }
                    }
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error || new Error('create db failed'));
            req.onblocked = () => { if (!blockedResolved) { blockedResolved = true; resolve(null); } };
        });
    }
    function upgradeDbWithMissing(name, version, schema) {
        return new Promise((resolve) => {
            let req;
            try { req = indexedDB.open(name, version); } catch (e) { resolve(null); return; }
            req.onupgradeneeded = () => {
                const d = req.result;
                for (const s of schema) {
                    if (!s || !s.name || d.objectStoreNames.contains(s.name)) continue;
                    const opts = {};
                    if (s.keyPath !== null && s.keyPath !== undefined) opts.keyPath = s.keyPath;
                    if (s.autoIncrement) opts.autoIncrement = true;
                    const st = d.createObjectStore(s.name, opts);
                    for (const ix of (s.indexes || [])) {
                        if (!ix || !ix.name) continue;
                        try { st.createIndex(ix.name, ix.keyPath, { unique: !!ix.unique, multiEntry: !!ix.multiEntry }); } catch (e) { }
                    }
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            req.onblocked = () => resolve(null);
        });
    }
    async function restoreIdb(name, pack, replace) {
        if (!pack || !Array.isArray(pack.schema) || !pack.stores) return 0;
        if (typeof indexedDB === 'undefined') return 0;
        let db = null;
        try {
            db = await openExistingDb(name);
            if (!db) {
                db = await createDbFromPack(name, pack);
            } else {
                const have = new Set(Array.from(db.objectStoreNames));
                const missing = pack.schema.filter(s => s && s.name && !have.has(s.name));
                if (missing.length) {
                    const nextV = (db.version || 1) + 1;
                    try { db.close(); } catch (e) { }
                    db = await upgradeDbWithMissing(name, nextV, missing);
                }
            }
            if (!db) return 0;
            let count = 0;
            for (const s of pack.schema) {
                if (!s || !s.name || !db.objectStoreNames.contains(s.name)) continue;
                const rows = (pack.stores && Array.isArray(pack.stores[s.name])) ? pack.stores[s.name] : [];
                try {
                    if (replace) {
                        const tx = db.transaction(s.name, 'readwrite');
                        tx.objectStore(s.name).clear();
                        await txDone(tx);
                    }
                } catch (e) { console.warn('[备份] 清空表失败:', name, s.name, e); }
                // 小批次写入，避免 iOS 大事务把 IndexedDB 压死
                const batchSize = 15;
                for (let i = 0; i < rows.length; i += batchSize) {
                    const batch = rows.slice(i, i + batchSize);
                    try {
                        const tx = db.transaction(s.name, 'readwrite');
                        const st = tx.objectStore(s.name);
                        for (const rec of batch) {
                            if (!rec) continue;
                            let val;
                            try { val = decodeValue(rec.value); } catch (e) { console.warn('[备份] 记录解码失败:', name, s.name, e); continue; }
                            try {
                                if (st.keyPath === null || st.keyPath === undefined) st.put(val, rec.key);
                                else st.put(val);
                                count++;
                            } catch (e) { console.warn('[备份] 记录写入失败:', name, s.name, e); }
                        }
                        await txDone(tx);
                    } catch (e) { console.warn('[备份] 批次写入失败:', name, s.name, e); }
                    await new Promise(r => setTimeout(r, 0));
                }
            }
            try { db.close(); } catch (e) { }
            return count;
        } catch (e) {
            console.warn('[备份] 恢复 IndexedDB 失败:', name, e);
            try { if (db) db.close(); } catch (e2) { }
            return 0;
        }
    }

    /* ---------- localStorage 读写 ---------- */
    function readLocalKeys(keys) {
        const out = {};
        for (const k of keys) {
            try {
                const v = localStorage.getItem(k);
                if (v !== null) out[k] = v;
            } catch (e) { }
        }
        return out;
    }
    function readCalendarLocal() {
        const out = {};
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.indexOf(CAL_PREFIX) === 0) {
                    const v = localStorage.getItem(k);
                    if (v !== null) out[k] = v;
                }
            }
        } catch (e) { }
        return out;
    }
    function writeLocalKeys(map, replace, prefix) {
        if (!map || typeof map !== 'object') return 0;
        let n = 0;
        if (replace && prefix) {
            try {
                const doomed = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && k.indexOf(prefix) === 0 && !(k in map)) doomed.push(k);
                }
                doomed.forEach(k => { try { localStorage.removeItem(k); } catch (e) { } });
            } catch (e) { }
        }
        for (const k of Object.keys(map)) {
            try {
                if (map[k] === null || map[k] === undefined) {
                    if (replace) localStorage.removeItem(k);
                    continue;
                }
                localStorage.setItem(k, String(map[k]));
                n++;
            } catch (e) { console.warn('[备份] localStorage 写入失败:', k, e); }
        }
        return n;
    }
    function countLocal(map) {
        if (!map || typeof map !== 'object') return 0;
        return Object.keys(map).filter(k => map[k] !== null && map[k] !== undefined && map[k] !== '').length;
    }
    function countIdbRecords(pack) {
        if (!pack || !pack.stores) return 0;
        let n = 0;
        for (const sn of Object.keys(pack.stores)) {
            if (Array.isArray(pack.stores[sn])) n += pack.stores[sn].length;
        }
        return n;
    }

    /* ---------- 页面背景：索引 + 关联媒体 id ---------- */
    async function exportPageBackgrounds() {
        const local = readLocalKeys(PAGE_BG_KEYS);
        const candidates = PAGE_BG_MEDIA_ALWAYS.slice();
        try {
            const presets = JSON.parse(localStorage.getItem('mie_menu_bg_presets') || '[]');
            if (Array.isArray(presets)) presets.forEach(p => { if (p && p.id) candidates.push('mie_menu_bg_preset_' + p.id); });
        } catch (e) { }
        let mediaIds = [];
        try {
            if (window.FrameMediaStore && typeof window.FrameMediaStore.allKeys === 'function') {
                const all = await window.FrameMediaStore.allKeys();
                const has = new Set((all || []).map(String));
                mediaIds = candidates.filter(id => has.has(String(id)));
            }
        } catch (e) { mediaIds = []; }
        return { local, mediaIds };
    }
    function countInstagram(section) {
        const local = (section && section.local) || {};
        let n = 0;
        for (const k of ['uwu_ig_photos', 'uwu_ig_posts']) {
            if (!local[k]) continue;
            try { const a = JSON.parse(local[k]); n += Array.isArray(a) ? a.length : 0; } catch (e) { n += 1; }
        }
        return n;
    }

    /* ---------- 对外 API ---------- */
    async function exportAll() {
        const out = {};
        try { out.calendar = { local: readCalendarLocal() }; } catch (e) { out.calendar = { local: {} }; }
        try { out.xApp = { db: await dumpIdb('XSocialDB') }; } catch (e) { out.xApp = { db: null }; }
        try { out.haveYouEaten = { db: await dumpIdb('mie-have-you-eaten') }; } catch (e) { out.haveYouEaten = { db: null }; }
        try { out.callAudio = { db: await dumpIdb('uwu_call_db') }; } catch (e) { out.callAudio = { db: null }; }
        try {
            out.voice = {
                local: readLocalKeys(LOCAL_SECTIONS.voice),
                db: await dumpIdb('uwu_tts_db')
            };
        } catch (e) { out.voice = { local: {}, db: null }; }
        try { out.instagram = { local: readLocalKeys(LOCAL_SECTIONS.instagram) }; } catch (e) { out.instagram = { local: {} }; }
        try { out.pageBackgrounds = await exportPageBackgrounds(); } catch (e) { out.pageBackgrounds = { local: {}, mediaIds: [] }; }
        try { out.coupleWidget = { local: readLocalKeys(LOCAL_SECTIONS.coupleWidget) }; } catch (e) { out.coupleWidget = { local: {} }; }
        try { out.jili = { local: readLocalKeys(LOCAL_SECTIONS.jili) }; } catch (e) { out.jili = { local: {} }; }
        return out;
    }

    function countSection(key, section) {
        if (!section) return 0;
        switch (key) {
            case 'calendar': return countLocal(section.local);
            case 'xApp': return countIdbRecords(section.db);
            case 'haveYouEaten': return countIdbRecords(section.db);
            case 'callAudio': return countIdbRecords(section.db);
            case 'voice': return countIdbRecords(section.db) + countLocal(section.local);
            case 'instagram': return countInstagram(section);
            case 'pageBackgrounds': return countLocal(section.local) + (Array.isArray(section.mediaIds) ? section.mediaIds.length : 0);
            case 'coupleWidget': return countLocal(section.local);
            case 'jili': return countLocal(section.local);
            default: return 0;
        }
    }

    async function restoreSection(key, section, opts) {
        if (!section) return 0;
        const replace = !!(opts && opts.replace);
        const mediaPack = opts && opts.mediaPack;
        switch (key) {
            case 'calendar':
                return writeLocalKeys(section.local, replace, CAL_PREFIX);
            case 'xApp':
                return await restoreIdb('XSocialDB', section.db, replace);
            case 'haveYouEaten':
                return await restoreIdb('mie-have-you-eaten', section.db, replace);
            case 'callAudio':
                return await restoreIdb('uwu_call_db', section.db, replace);
            case 'voice': {
                let n = writeLocalKeys(section.local, replace);
                n += await restoreIdb('uwu_tts_db', section.db, replace);
                return n;
            }
            case 'instagram':
                return writeLocalKeys(section.local, replace);
            case 'pageBackgrounds': {
                let n = writeLocalKeys(section.local, replace);
                if (Array.isArray(section.mediaIds) && section.mediaIds.length && mediaPack &&
                    window.FrameMediaStore && typeof window.FrameMediaStore.restoreMediaByIds === 'function') {
                    n += await window.FrameMediaStore.restoreMediaByIds(mediaPack, section.mediaIds);
                }
                return n;
            }
            case 'coupleWidget':
                return writeLocalKeys(section.local, replace);
            case 'jili':
                return writeLocalKeys(section.local, replace);
            default:
                return 0;
        }
    }

    async function restoreAll(extras, opts) {
        if (!extras || typeof extras !== 'object') return 0;
        let n = 0;
        for (const key of ['calendar', 'xApp', 'haveYouEaten', 'callAudio', 'voice', 'instagram', 'pageBackgrounds', 'coupleWidget', 'jili']) {
            if (!extras[key]) continue;
            try { n += await restoreSection(key, extras[key], opts); } catch (e) { console.warn('[备份] 恢复扩展数据失败:', key, e); }
        }
        return n;
    }

    window.MieBackupExtras = { exportAll, countSection, restoreSection, restoreAll };
})();