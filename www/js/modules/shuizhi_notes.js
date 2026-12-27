/* ============================================================
   水枝by忽略 主题增强（CHATS 页）
   1) 顶部 4 张倾斜照片：点击任意一张从相册/本地选择图片替换，自动压缩并记住
   2) 搜索框下方圆头像：实时取最近聊天的 4 位角色头像
   ============================================================ */
(function () {
    'use strict';

    var PHOTO_KEY = 'mie_sz_notes_photos_v1';
    var SLOT_COUNT = 4;
    var LABELS = ['第一张', '第二张', '第三张', '第四张'];

    function toast(msg) {
        try {
            if (typeof showToast === 'function') showToast(msg);
            else if (typeof toast === 'function') toast(msg);
        } catch (e) { /* ignore */ }
    }

    function cssUrl(url) {
        var clean = String(url || '').replace(/["\\\r\n]/g, '').trim();
        return clean ? 'url("' + clean + '")' : '';
    }

    /* ---------------- 1. 顶部四图：点击上传 ---------------- */
    function readPhotos() {
        try {
            var arr = JSON.parse(localStorage.getItem(PHOTO_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }

    function writePhotos(arr) {
        try {
            localStorage.setItem(PHOTO_KEY, JSON.stringify(arr));
            return true;
        } catch (e) {
            return false;
        }
    }

    function compressPhoto(file) {
        if (typeof compressImage === 'function') {
            return Promise.resolve(compressImage(file, { quality: 0.82, maxWidth: 720, maxHeight: 720 }))
                .then(function (url) {
                    if (!url) throw new Error('empty');
                    return url;
                })
                .catch(function () { return compressByCanvas(file); });
        }
        return compressByCanvas(file);
    }

    function compressByCanvas(file) {
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onerror = function () { reject(new Error('read failed')); };
            reader.onload = function () {
                var img = new Image();
                img.onerror = function () { reject(new Error('decode failed')); };
                img.onload = function () {
                    try {
                        var max = 720;
                        var scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
                        var w = Math.max(1, Math.round((img.width || 1) * scale));
                        var h = Math.max(1, Math.round((img.height || 1) * scale));
                        var canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        var ctx = canvas.getContext('2d');
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, w, h);
                        ctx.drawImage(img, 0, 0, w, h);
                        resolve(canvas.toDataURL('image/jpeg', 0.82));
                    } catch (err) { reject(err); }
                };
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
    }

    function ensurePhotoSlots() {
        var deco = document.getElementById('nj-notes-deco');
        if (!deco || deco.querySelector('.sz-photo-slot')) return;

        for (var i = 0; i < SLOT_COUNT; i++) {
            (function (idx) {
                var slot = document.createElement('div');
                slot.className = 'sz-photo-slot';
                slot.setAttribute('data-slot', String(idx));
                slot.setAttribute('role', 'button');
                slot.setAttribute('tabindex', '0');
                slot.setAttribute('aria-label', '点击上传第 ' + (idx + 1) + ' 张图片');
                slot.setAttribute('title', '点击更换图片');
                // 默认隐藏，只有水枝主题的 CSS 会把它显示出来
                slot.style.display = 'none';

                var reset = document.createElement('span');
                reset.className = 'sz-photo-reset';
                reset.setAttribute('role', 'button');
                reset.setAttribute('aria-label', '恢复默认图片');
                reset.textContent = '×';
                slot.appendChild(reset);

                var input = document.createElement('input');
                input.type = 'file';
                input.accept = 'image/*';
                input.className = 'sz-photo-input';
                input.setAttribute('data-slot', String(idx));
                input.style.display = 'none';

                deco.appendChild(slot);
                deco.appendChild(input);

                function applyPhoto() {
                    var arr = readPhotos();
                    var url = arr[idx] || '';
                    if (url) {
                        slot.style.backgroundImage = cssUrl(url);
                        slot.classList.add('has-custom');
                        slot.setAttribute('title', '点击更换图片');
                    } else {
                        slot.style.backgroundImage = '';
                        slot.classList.remove('has-custom');
                        slot.setAttribute('title', '点击上传图片');
                    }
                }

                function openPicker(e) {
                    if (e && e.stopPropagation) e.stopPropagation();
                    input.click();
                }

                slot.addEventListener('click', function (e) {
                    if (e.target && e.target.closest && e.target.closest('.sz-photo-reset')) return;
                    openPicker(e);
                });
                slot.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openPicker(e);
                    }
                });

                reset.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    var arr = readPhotos();
                    arr[idx] = '';
                    writePhotos(arr);
                    applyPhoto();
                    toast('已恢复默认图片');
                });

                input.addEventListener('change', function (e) {
                    var file = e.target.files && e.target.files[0];
                    if (!file) return;
                    if (file.type && file.type.indexOf('image/') !== 0) {
                        toast('请选择图片文件');
                        e.target.value = '';
                        return;
                    }
                    compressPhoto(file).then(function (url) {
                        if (!url) throw new Error('empty');
                        var arr = readPhotos();
                        arr[idx] = url;
                        if (!writePhotos(arr)) throw new Error('quota');
                        applyPhoto();
                        toast('第 ' + (idx + 1) + ' 张图片已更换');
                    }).catch(function (err) {
                        console.warn('[shuizhi_notes] 图片保存失败', err);
                        toast('图片保存失败，换一张小一点的试试');
                    }).then(function () {
                        e.target.value = '';
                    });
                });

                applyPhoto();
            })(i);
        }
    }

    /* ---------------- 2. 搜索下方头像：最近聊天角色 ---------------- */
    var _avatarRaf = 0;

    function maxTs(chat) {
        if (!chat || !chat.history || !chat.history.length) return 0;
        var m = 0;
        for (var i = 0; i < chat.history.length; i++) {
            var t = Number(chat.history[i] && chat.history[i].timestamp) || 0;
            if (t > m) m = t;
        }
        return m;
    }

    function recentCharacterAvatars() {
        var chars = [];
        try {
            if (typeof db !== 'undefined' && db && Array.isArray(db.characters)) chars = db.characters.slice();
        } catch (e) { chars = []; }

        // 与聊天列表一致的顺序：置顶优先，其余按最后一条消息时间倒序
        chars.sort(function (a, b) {
            if (!!a.isPinned !== !!b.isPinned) return a.isPinned ? -1 : 1;
            return maxTs(b) - maxTs(a);
        });

        var urls = [];
        for (var i = 0; i < chars.length && urls.length < 4; i++) {
            var c = chars[i];
            if (!c) continue;
            var av = typeof c.avatar === 'string' ? c.avatar.trim() : '';
            if (av) urls.push(av);
        }
        return urls;
    }

    function refreshAvatars() {
        var tabs = document.getElementById('chat-category-tabs');
        if (!tabs) return;
        var urls = recentCharacterAvatars();
        tabs.setAttribute('data-sz-avatar-count', String(urls.length));
        for (var i = 1; i <= 4; i++) {
            var url = urls[i - 1];
            if (url) tabs.style.setProperty('--sz-avatar-' + i, cssUrl(url));
            else tabs.style.removeProperty('--sz-avatar-' + i);
        }
    }

    function scheduleAvatars() {
        if (_avatarRaf) return;
        _avatarRaf = (window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); })(function () {
            _avatarRaf = 0;
            refreshAvatars();
        });
    }

    function watchAvatars() {
        refreshAvatars();
        var container = document.getElementById('chat-list-container');
        if (container && typeof MutationObserver !== 'undefined') {
            var mo = new MutationObserver(scheduleAvatars);
            mo.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data-type'] });
        }
        var screen = document.getElementById('chat-list-screen');
        if (screen && typeof MutationObserver !== 'undefined') {
            new MutationObserver(scheduleAvatars).observe(screen, { attributes: true, attributeFilter: ['class'] });
        }
        // 兜底：头像更新后若未触发列表重绘，仍然能同步
        // 只在聊天列表真的在屏幕上时才开 4 秒兜底闹钟；切走就关掉，不后台空转
        var __szTimer = 0;
        function __szSync() {
            var scr = document.getElementById('chat-list-screen');
            var on = !!(scr && scr.classList.contains('active'));
            if (on && !__szTimer) __szTimer = setInterval(scheduleAvatars, 4000);
            else if (!on && __szTimer) { clearInterval(__szTimer); __szTimer = 0; }
            if (on) scheduleAvatars();
        }
        document.addEventListener('mie:screen-changed', __szSync);
        __szSync();
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) scheduleAvatars();
        });
    }

    function init() {
        ensurePhotoSlots();
        watchAvatars();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.MieShuizhiNotes = {
        refreshAvatars: refreshAvatars,
        refreshPhotos: function () {
            var deco = document.getElementById('nj-notes-deco');
            if (!deco) return;
            var arr = readPhotos();
            deco.querySelectorAll('.sz-photo-slot').forEach(function (slot) {
                var idx = Number(slot.getAttribute('data-slot'));
                var url = arr[idx] || '';
                slot.style.backgroundImage = url ? cssUrl(url) : '';
                slot.classList.toggle('has-custom', !!url);
            });
        }
    };
})();