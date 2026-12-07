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
