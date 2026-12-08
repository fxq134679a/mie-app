// --- 字体原生文件仓 (js/font_store.js) ---
// LSDB(localStorage) 模式下 Blob 无法序列化（JSON.stringify 后变 {}），字体文件从未真正持久化过。
// IPA（Capacitor）环境把字体文件存到 Documents/mie_font_<id>.bin（经 Filesystem 插件），
// customFonts 表里只存 { id, fsPath, size, timestamp } 引用；浏览器（IndexedDB）环境维持存 Blob 不变。
// 读取：readFile(base64) → ArrayBuffer → FontFace。
(function () {
    'use strict';

    function fsPlugin() {
        try {
            var C = window.Capacitor;
            if (C && C.Plugins && C.Plugins.Filesystem) return C.Plugins.Filesystem;
        } catch (e) { }
        return null;
    }

    function fileToBase64(file) {
        return new Promise(function (resolve, reject) {
            var r = new FileReader();
            r.onload = function () {
                var s = String(r.result || '');
                var idx = s.indexOf(',');
                resolve(idx >= 0 ? s.slice(idx + 1) : s);
            };
            r.onerror = function () { reject(r.error || new Error('readAsDataURL failed')); };
            r.readAsDataURL(file);
        });
    }

    function base64ToBuffer(b64) {
        var bin = atob(b64);
        var len = bin.length;
        var bytes = new Uint8Array(len);
        for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        return bytes.buffer;
    }

    window.MieFontStore = {
        available: function () { return !!fsPlugin(); },
        // 上传入口调用：返回要写入 customFonts 表的记录（native: 引用 / browser: 原 Blob）
        // 原生写盘失败时回退 Blob 记录，不让上传直接失败
        put: async function (id, file) {
            var FS = fsPlugin();
            if (FS) {
                try {
                    var path = 'mie_font_' + id + '.bin';
                    var b64 = await fileToBase64(file);
                    await FS.writeFile({ path: path, data: b64, directory: 'Documents', encoding: 'base64' });
                    return { id: id, fsPath: path, size: file.size || b64.length, timestamp: Date.now() };
                } catch (e) {
                    console.warn('[FontStore] 原生写盘失败，回退 Blob 记录:', e);
                }
            }
            return { id: id, file: file, timestamp: Date.now() };
        },
        // 读取：fsPath 记录 → ArrayBuffer；失败返回 null（调用方回退 Blob 逻辑）
        read: async function (path) {
            var FS = fsPlugin();
            if (!FS) return null;
            var res = await FS.readFile({ path: path, directory: 'Documents', encoding: 'base64' });
            return base64ToBuffer(String(res.data || ''));
        },
        remove: async function (id) {
            var FS = fsPlugin();
            if (!FS) return;
            try { await FS.deleteFile({ path: 'mie_font_' + id + '.bin', directory: 'Documents' }); } catch (e) { }
        }
    };
})();
