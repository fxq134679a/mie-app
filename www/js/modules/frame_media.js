// ===== 头像框媒体存储（IndexedDB） =====
// 大体积动画 WebP 的 dataURL 会撑爆 localStorage（约 5MB 配额），头像框图片一律存 IndexedDB Blob，
// localStorage 的 uwu_avatar_frames_lib 只留小索引（id/hole）。旧 dataURL 数据首次使用时自动迁移。
// 头像框数据结构兼容两种形态：旧 { src: dataURL, dx, dy, scale, hole } / 新 { mediaId: id, dx, dy, scale, hole }
(function () {
    const DB_NAME = 'uwu_frame_media', STORE = 'frames';
    let dbPromise = null;
    const urlCache = new Map();   // id -> objectURL（同一 id 复用同一个 Blob URL）

    function openDb() {
        if (!dbPromise) {
            dbPromise = new Promise((resolve, reject) => {
                const req = indexedDB.open(DB_NAME, 1);
                req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
        }
        return dbPromise;
    }
    function runTx(mode, action) {
        return openDb().then(db => new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const out = action(tx.objectStore(STORE));
            tx.oncomplete = () => resolve(out && typeof out.result !== 'undefined' ? out.result : out);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        }));
    }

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
    function base64ToBlob(data, type) {
        const bin = atob(data || '');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: type || 'image/webp' });
    }
    function parseArr(raw) {
        try { const a = JSON.parse(raw || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
    }
    function clearUrlCache() {
        urlCache.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } });
        urlCache.clear();
    }

    window.FrameMediaStore = {
        available: typeof indexedDB !== 'undefined',
        put(id, data) { return runTx('readwrite', st => st.put(data, id)); },
        getBlob(id) { return runTx('readonly', st => st.get(id)); },
        remove(id) {
            if (urlCache.has(id)) { try { URL.revokeObjectURL(urlCache.get(id)); } catch (e) { /* ignore */ } urlCache.delete(id); }
            return runTx('readwrite', st => st.delete(id));
        },
        allKeys() { return runTx('readonly', st => st.getAllKeys()); },
        async getUrl(id) {
            if (urlCache.has(id)) return urlCache.get(id);
            const blob = await this.getBlob(id);
            if (!blob) throw new Error('frame media missing: ' + id);
            const url = URL.createObjectURL(blob);
            urlCache.set(id, url);
            return url;
        },
        /* 备份：头像框素材（含正在使用的 afm_own_ 独立副本）+ localStorage 索引/分类/自动换框配置 */
        async exportAll() {
            const pack = { version: 1, lib: null, cats: null, autoFrame: null, media: [] };
            try { pack.lib = localStorage.getItem('uwu_avatar_frames_lib'); } catch (e) { }
            try { pack.cats = localStorage.getItem('afm_frame_cats'); } catch (e) { }
            try { pack.autoFrame = localStorage.getItem('mieAutoFrame'); } catch (e) { }
            if (typeof indexedDB === 'undefined') return pack;
            try {
                const pairs = await new Promise((resolve, reject) => {
                    openDb().then(db => {
                        const tx = db.transaction(STORE, 'readonly');
                        const store = tx.objectStore(STORE);
                        const out = [];
                        const req = store.openCursor();
                        req.onsuccess = () => {
                            const cur = req.result;
                            if (!cur) return;
                            out.push({ id: String(cur.key), value: cur.value });
                            cur.continue();
                        };
                        tx.oncomplete = () => resolve(out);
                        tx.onerror = () => reject(tx.error);
                        tx.onabort = () => reject(tx.error);
                    }).catch(reject);
                });
                for (const p of pairs) {
                    try {
                        if (p.value instanceof Blob) {
                            pack.media.push({ id: p.id, type: p.value.type || 'image/webp', data: await blobToBase64(p.value) });
                        }
                    } catch (e) { console.warn('[备份] 头像框素材读取失败:', p.id, e); }
                }
            } catch (e) { console.warn('[备份] 读取头像框素材失败:', e); }
            return pack;
        },
        /* 恢复头像框：replace=true 整库还原；replace=false 与本机按 id 合并，不删本机已有框 */
        async restoreAll(pack, opts) {
            if (!pack || typeof pack !== 'object') return 0;
            const replace = !!(opts && opts.replace);
            let count = 0;
            // 1) 本地索引（头像框库）
            if (pack.lib !== undefined && pack.lib !== null) {
                const incoming = parseArr(pack.lib);
                let lib = incoming;
                if (!replace) {
                    const merged = incoming.slice();
                    const seen = new Set(incoming.map(x => x && x.id).filter(Boolean));
                    parseArr(localStorage.getItem('uwu_avatar_frames_lib')).forEach(x => {
                        if (x && x.id && !seen.has(x.id)) { seen.add(x.id); merged.push(x); }
                    });
                    lib = merged;
                }
                try { localStorage.setItem('uwu_avatar_frames_lib', JSON.stringify(lib)); } catch (e) { console.warn('[备份] 头像框索引写入失败:', e); }
                count += lib.length;
            }
            // 2) 分类
            if (pack.cats !== undefined && pack.cats !== null) {
                const incoming = parseArr(pack.cats);
                let cats = incoming;
                if (!replace) {
                    const merged = incoming.slice();
                    const seen = new Set(incoming.map(x => x && x.id).filter(Boolean));
                    parseArr(localStorage.getItem('afm_frame_cats')).forEach(x => {
                        if (x && x.id && !seen.has(x.id)) { seen.add(x.id); merged.push(x); }
                    });
                    cats = merged;
                }
                try { localStorage.setItem('afm_frame_cats', JSON.stringify(cats)); } catch (e) { }
            }
            // 3) 自动换框配置
            if (pack.autoFrame !== undefined && pack.autoFrame !== null) {
                try { localStorage.setItem('mieAutoFrame', pack.autoFrame); } catch (e) { }
            }
            // 4) 素材本体（IndexedDB）
            if (Array.isArray(pack.media) && typeof indexedDB !== 'undefined') {
                clearUrlCache();
                try {
                    if (replace) await runTx('readwrite', st => st.clear());
                    for (const item of pack.media) {
                        if (!item || !item.id || !item.data) continue;
                        try {
                            await runTx('readwrite', st => st.put(base64ToBlob(item.data, item.type), item.id));
                            count++;
                        } catch (e) { console.warn('[备份] 头像框素材写入失败:', item.id, e); }
                    }
                } catch (e) { console.warn('[备份] 头像框素材恢复失败:', e); }
            }
            return count;
        },
        /* 只恢复指定 id 的媒体（给“页面背景与美化设置”单项导入用，不碰头像框库） */
        async restoreMediaByIds(pack, ids) {
            if (!pack || !Array.isArray(pack.media) || !Array.isArray(ids) || !ids.length) return 0;
            if (typeof indexedDB === 'undefined') return 0;
            const want = new Set(ids.map(String));
            clearUrlCache();
            let n = 0;
            for (const item of pack.media) {
                if (!item || !item.id || !item.data || !want.has(String(item.id))) continue;
                try {
                    await runTx('readwrite', st => st.put(base64ToBlob(item.data, item.type), item.id));
                    n++;
                } catch (e) { console.warn('[备份] 背景媒体写入失败:', item.id, e); }
            }
            return n;
        },
        /* dataURL / File / Blob → Blob */
        async toBlob(src) {
            if (typeof src === 'string') return await (await fetch(src)).blob();
            return src;
        },
        /* 旧版 localStorage 库里的 dataURL 迁到 IndexedDB，索引瘦身为 {id,hole} */
        async migrateLibIndex() {
            try {
                const KEY = 'uwu_avatar_frames_lib';
                const lib = JSON.parse(localStorage.getItem(KEY) || '[]');
                if (!Array.isArray(lib) || !lib.some(it => it && it.src)) return;
                for (const it of lib) {
                    if (it && it.src) {
                        try { await this.put(it.id, await toBlob(it.src)); delete it.src; } catch (e) { /* 单条迁移失败保留原样 */ }
                    }
                }
                localStorage.setItem(KEY, JSON.stringify(lib));
            } catch (e) { /* ignore */ }
        }
    };
})();
