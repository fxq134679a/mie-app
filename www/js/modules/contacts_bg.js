// --- Friends（联系人页 / 底栏第一个图标）背景图片设置 ---
// 日间背景 + 夜间背景：主屏切夜间时 Friends 自动换夜间背景并把 UI 转白，回日间恢复日间背景
(function () {
    'use strict';

    var DAY_KEY = 'mie_contacts_bg_v1';
    var NIGHT_KEY = 'mie_contacts_bg_night_v1';

    function readBg(key) {
        try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
    }

    function cssUrl(url) {
        return 'url("' + String(url).replace(/["\\]/g, '') + '")';
    }

    // 主屏是否处于夜间（日夜由主屏那个开关控制）
    function isHomeNight() {
        try {
            if (typeof db !== 'undefined' && db && db.homeScreenMode) return db.homeScreenMode !== 'day';
        } catch (e) { /* ignore */ }
        return false;
    }

    function clearInlineBg(screen) {
        screen.style.backgroundImage = '';
        screen.style.backgroundSize = '';
        screen.style.backgroundPosition = '';
        screen.style.backgroundRepeat = '';
    }

    // 把背景应用到联系人（Friends）页：夜间用夜间背景，日间用日间背景
    // 全局 CSS 美化生效时（body.has-global-css）页面背景完全交给用户 CSS，自带的图片/夜间主题不出现
    function apply() {
        var screen = document.getElementById('contacts-screen');
        if (!screen) return;
        // 页面预设开启时（body.has-page-preset）自带背景交由页面预设接管，不再给全局 CSS 让位
        var gcss = !!(document.body && document.body.classList.contains('has-global-css') && !document.body.classList.contains('has-page-preset'));
        var night = isHomeNight();
        screen.classList.toggle('contacts-night-mode', night && !gcss);
        // 好友搜索面板现在挂在 .phone-screen 下（FRIENDS / CHATS 共用），夜间样式改由 body 上的同名 class 继承
        if (document.body) document.body.classList.toggle('contacts-night-mode', night && !gcss);
        var url = gcss ? '' : readBg(night ? NIGHT_KEY : DAY_KEY);
        if (url) {
            screen.style.backgroundImage = cssUrl(url);
            screen.style.backgroundSize = 'cover';
            screen.style.backgroundPosition = 'center center';
            screen.style.backgroundRepeat = 'no-repeat';
            screen.classList.add('contacts-has-bg');
        } else {
            clearInlineBg(screen);
            screen.classList.remove('contacts-has-bg');
        }
    }

    function sync() { /* 旧预览卡已移除，保留空实现兼容调用 */ }

    function toast(msg) {
        if (typeof showToast === 'function') showToast(msg);
    }

    function bindUpload(uploadBtn, fileInput, key, doneMsg) {
        if (!uploadBtn || !fileInput) return;
        uploadBtn.addEventListener('click', function () { fileInput.click(); });
        fileInput.addEventListener('change', async function (e) {
            var file = e.target.files && e.target.files[0];
            if (!file) return;
            try {
                var url = (typeof compressImage === 'function')
                    ? await compressImage(file, { quality: 0.8, maxWidth: 900, maxHeight: 1600 })
                    : await new Promise(function (resolve, reject) {
                        var r = new FileReader();
                        r.onload = function () { resolve(r.result); };
                        r.onerror = reject;
                        r.readAsDataURL(file);
                    });
                localStorage.setItem(key, url);
                apply();
                sync();
                toast(doneMsg);
            } catch (err) {
                console.warn('[contacts_bg] 保存失败', err);
                toast('图片过大或保存失败，请换一张');
            }
            e.target.value = '';
        });
    }

    function bindReset(resetBtn, key, doneMsg) {
        if (!resetBtn) return;
        resetBtn.addEventListener('click', function () {
            try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
            apply();
            sync();
            toast(doneMsg);
        });
    }

    function bind() {
        bindUpload(document.getElementById('cfb-upload-btn'), document.getElementById('cfb-file-input'), DAY_KEY, 'Friends 日间背景已更换');
        bindReset(document.getElementById('cfb-reset-btn'), DAY_KEY, '已恢复默认白色');
        bindUpload(document.getElementById('cfb-night-upload-btn'), document.getElementById('cfb-night-file-input'), NIGHT_KEY, 'Friends 夜间背景已更换');
        bindReset(document.getElementById('cfb-night-reset-btn'), NIGHT_KEY, '夜间背景已恢复默认');
    }

    window.MieContactsBg = {
        apply: apply,
        sync: sync,
        isHomeNight: isHomeNight,
        // 主屏日夜切换后由 ui.js 调一次
        refreshForHomeMode: function () { apply(); sync(); }
    };

    // 设置页每次打开时刷新（背景可能刚被换过）
    function watchSettingsScreen() {
        var scr = document.getElementById('chat-list-bg-screen');
        if (!scr || typeof MutationObserver === 'undefined') return;
        new MutationObserver(function () {
            if (scr.classList.contains('active')) sync();
        }).observe(scr, { attributes: true, attributeFilter: ['class'] });
    }

    function init() { bind(); watchSettingsScreen(); apply(); sync(); }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
