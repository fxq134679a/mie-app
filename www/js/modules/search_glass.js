// --- 搜索聊天记录页：iOS 液态玻璃外观（日夜跟随 Menu 主题） ---
// 1) 整页背景复用 Menu 页背景（图片 / 视频），重度模糊后作为玻璃底；
// 2) 只有从 Menu 进入且 Menu 为夜间时才整体转深色；从聊天列表进入保持日间白玻璃；
// 3) 夜间时让底栏同步变深，返回其他页面由 ui.js 的 MieMenuBg.onScreenChange 复原。
(function () {
    'use strict';

    var IMG_KEY = 'mie_menu_bg_v1';
    var KIND_KEY = 'mie_menu_bg_kind';
    var THEME_KEY = 'mie_menu_theme';
    var VIDEO_ID = 'mie_menu_bg_video_v1';

    var screen = null;
    var bgWrap = null;
    var bgImg = null;
    var bgVideo = null;
    var nav = null;
    var night = false;
    var currentUrl = '';

    function $(id) { return document.getElementById(id); }

    function readNight() {
        try { return localStorage.getItem(THEME_KEY) === 'night'; } catch (e) { return false; }
    }

    function readImg() {
        try { return localStorage.getItem(IMG_KEY) || ''; } catch (e) { return ''; }
    }

    function readKind() {
        try { return localStorage.getItem(KIND_KEY) || (readImg() ? 'image' : ''); } catch (e) { return ''; }
    }

    function cssUrl(url) {
        return 'url("' + String(url).replace(/["\\]/g, '') + '")';
    }

    function stopVideo() {
        if (!bgVideo) return;
        try {
            bgVideo.pause();
            bgVideo.removeAttribute('src');
            bgVideo.load();
        } catch (e) { /* ignore */ }
    }

    function paintBackdrop() {
        if (!screen || !bgImg || !bgWrap) return;
        var kind = readKind();
        var img = readImg();

        screen.classList.remove('has-video');
        stopVideo();

        if (kind === 'video' && window.FrameMediaStore && window.FrameMediaStore.getUrl) {
            screen.classList.add('has-video');
            bgWrap.classList.remove('sh-bg--plain');
            bgImg.style.backgroundImage = '';
            window.FrameMediaStore.getUrl(VIDEO_ID).then(function (url) {
                if (!url) {
                    screen.classList.remove('has-video');
                    bgWrap.classList.add('sh-bg--plain');
                    return;
                }
                if (!screen.classList.contains('active')) return;
                if (currentUrl === url) return;
                currentUrl = url;
                bgVideo.src = url;
                var p = bgVideo.play();
                if (p && p.catch) p.catch(function () { /* 自动播放被拦截时静默 */ });
            }).catch(function () {
                screen.classList.remove('has-video');
                bgWrap.classList.add('sh-bg--plain');
            });
            return;
        }

        currentUrl = '';
        if (img) {
            bgWrap.classList.remove('sh-bg--plain');
            bgImg.style.backgroundImage = cssUrl(img);
        } else {
            bgImg.style.backgroundImage = '';
            bgWrap.classList.add('sh-bg--plain');
        }
    }

    function syncNav() {
        if (!nav) return;
        // 只有「Menu 夜间 + 从 Menu 进入」才让底栏跟着变深；
        // 从聊天列表进入时保持原样（白色），切回其他页面时 ui.js 也会复原。
        nav.classList.toggle('mv-night', night);
    }

    function apply() {
        if (!screen) return;
        // 只有从 Menu 进来才跟随 Menu 的夜间主题；从聊天列表进来始终是日间白玻璃
        var fromMenu = (window._searchReturnScreen || 'more-screen') === 'more-screen';
        night = fromMenu && readNight();
        screen.classList.toggle('sh-night', night);
        paintBackdrop();
        syncNav();
        // 搜索字段的水滴 = 搜索源（全部 + 最近几个会话），进页面时按最新数据刷新
        if (window.GlassSearchFill) window.GlassSearchFill();
    }

    function onScreenChange(targetId) {
        if (!screen) return;
        var active = targetId === 'search-history-screen';
        if (active) {
            apply();
        } else {
            stopVideo();
            // 离开搜索页：底栏恢复白色；回到 Menu 时 Menu 自己的钩子会重新把它染深
            if (nav && targetId !== 'more-screen') nav.classList.remove('mv-night');
        }
    }

    function init() {
        screen = $('search-history-screen');
        if (!screen) return;
        bgWrap = screen.querySelector('.sh-bg');
        bgImg = $('search-bg-img');
        bgVideo = $('search-bg-video');
        nav = $('global-bottom-nav');

        if (bgVideo) {
            bgVideo.addEventListener('canplay', function () {
                if (screen.classList.contains('active')) {
                    var p = bgVideo.play();
                    if (p && p.catch) p.catch(function () { /* ignore */ });
                }
            });
        }

        // 页面隐藏时暂停视频，省电
        document.addEventListener('visibilitychange', function () {
            if (!bgVideo) return;
            if (document.hidden) {
                try { bgVideo.pause(); } catch (e) { /* ignore */ }
            } else if (screen.classList.contains('active') && screen.classList.contains('has-video')) {
                var p = bgVideo.play();
                if (p && p.catch) p.catch(function () { /* ignore */ });
            }
        });

        window.MieSearchGlass = {
            apply: apply,
            onScreenChange: onScreenChange,
            isNight: function () { return night; }
        };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
