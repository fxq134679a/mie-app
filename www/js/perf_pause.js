// ==== iOS 性能调优：看不见就停（省电、防后台掉帧） ====
// 1) App 退到后台 / 锁屏：暂停所有正在播的背景视频、暂停 CSS 动画；
// 2) 后台期间 setInterval 的定时器回调不执行（切回来立刻恢复，不丢定时器）；
// 3) 切到别的页面后，被 display:none 藏起来的视频自动暂停，回来再继续播。
(function () {
    'use strict';
    var hidden = false;

    // ---- 样式：App 在后台时暂停所有 CSS 动画/过渡 ----
    // 以前是给 html 挂 mie-app-hidden 再配一条 `html.mie-app-hidden *` 通配样式，
    // 切后台/回前台时会把全页 1 万多个元素一起重算一遍。
    // 现在改用 Web Animations API：只暂停/恢复当时正在跑的动画，不动任何样式；
    // 只有不支持 getAnimations 的老浏览器才退回原来的通配样式方案。
    var canAnimApi = typeof document.getAnimations === 'function' && typeof Animation !== 'undefined';
    if (!canAnimApi) {
        try {
            var st = document.createElement('style');
            st.id = 'mie-pause-style';
            st.textContent =
                'html.mie-app-hidden *, html.mie-app-hidden *::before, html.mie-app-hidden *::after {' +
                'animation-play-state: paused !important;' +
                'transition: none !important;' +
                '}';
            (document.head || document.documentElement).appendChild(st);
        } catch (e) { /* 忽略 */ }
    }
    var pausedAnims = [];
    function pauseAllAnims() {
        if (!canAnimApi) return;
        try {
            var list = document.getAnimations();
            for (var i = 0; i < list.length; i++) {
                var a = list[i];
                try {
                    if (a && a.playState === 'running' && !a.__mieHiddenPaused) {
                        a.__mieHiddenPaused = true;
                        pausedAnims.push(a);
                        a.pause();
                    }
                } catch (e2) { /* 忽略 */ }
            }
        } catch (e) { /* 忽略 */ }
    }
    function resumeAllAnims() {
        var list = pausedAnims;
        pausedAnims = [];
        for (var i = 0; i < list.length; i++) {
            var a = list[i];
            try {
                a.__mieHiddenPaused = false;
                if (a.playState === 'paused') a.play();
            } catch (e) { /* 忽略 */ }
        }
    }

    // ---- 定时器：后台不执行回调（定时器本身还在，回前台继续） ----
    try {
        var _origSetInterval = window.setInterval;
        if (_origSetInterval && !window.__mieIntervalPaused) {
            window.__mieIntervalPaused = true;
            window.setInterval = function (fn, delay) {
                if (typeof fn !== 'function') return _origSetInterval.apply(window, arguments);
                var args = Array.prototype.slice.call(arguments, 2);
                return _origSetInterval(function () {
                    try {
                        if (document.hidden || document.visibilityState === 'hidden') return;
                        fn.apply(window, args);
                    } catch (e) { setTimeout(function () { throw e; }, 0); }
                }, delay);
            };
        }
    } catch (e) { /* 忽略 */ }

    // ---- 视频：后台暂停、回到前台继续 ----
    var pausedByHide = [];
    function allVideos() {
        try { return Array.prototype.slice.call(document.querySelectorAll('video')); } catch (e) { return []; }
    }
    function pauseForHide() {
        pausedByHide = [];
        allVideos().forEach(function (v) {
            try {
                if (v && !v.paused && !v.ended) {
                    pausedByHide.push(v);
                    v.pause();
                }
            } catch (e) { /* 忽略 */ }
        });
    }
    function resumeAfterHide() {
        pausedByHide.forEach(function (v) {
            try {
                if (v && v.isConnected && v.paused && !v.ended && v.dataset.mieScreenPaused !== '1') {
                    var p = v.play();
                    if (p && p.catch) p.catch(function () { });
                }
            } catch (e) { /* 忽略 */ }
        });
        pausedByHide = [];
    }

    function setHidden(h) {
        if (hidden === h) return;
        hidden = h;
        if (canAnimApi) {
            if (h) pauseAllAnims(); else resumeAllAnims();
        } else {
            try { document.documentElement.classList.toggle('mie-app-hidden', h); } catch (e) { /* 忽略 */ }
        }
        if (h) pauseForHide();
        else resumeAfterHide();
    }

    document.addEventListener('visibilitychange', function () {
        setHidden(document.visibilityState === 'hidden' || document.hidden);
    });
    window.addEventListener('pagehide', function () { setHidden(true); });
    window.addEventListener('pageshow', function () { setHidden(false); });
    window.addEventListener('blur', function () { /* 失焦不一定是后台（如弹键盘），交给 visibilitychange */ });

    // ---- 当前看不见的页面里的视频自动暂停（比如切到别的 APP） ----
    function isVideoVisible(v) {
        try {
            if (!v || !v.isConnected) return false;
            if (v.getClientRects().length === 0) return false;
            // 被 A / C 全屏壳盖住的底层 .screen：视频看不见了，也算不可见
            if (v.closest && v.closest('.screen')) {
                var b = document.body;
                if (b && (b.classList.contains('a-chat-on') || b.classList.contains('c-chat-on'))) return false;
            }
            var cs = getComputedStyle(v);
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
            var r = v.getBoundingClientRect();
            if (r.width <= 1 || r.height <= 1) return false;
            var vw = window.innerWidth || 390, vh = window.innerHeight || 844;
            if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return false;
            return true;
        } catch (e) { return true; }
    }
    function sweepVideos() {
        if (document.hidden || document.visibilityState === 'hidden') return;
        var vids = allVideos();
        for (var i = 0; i < vids.length; i++) {
            var v = vids[i];
            if (!v) continue;
            // ReflectiveCard 的反射视频故意是 1px / 透明贴图源，不能按"看不见"暂停，否则金属反射会静止
            if (v.classList && v.classList.contains('reflective-card__media')) continue;
            var vis = isVideoVisible(v);
            if (!vis) {
                if (!v.paused && !v.ended) {
                    try { v.pause(); } catch (e) { }
                    v.dataset.mieScreenPaused = '1';
                }
            } else if (v.dataset.mieScreenPaused === '1') {
                delete v.dataset.mieScreenPaused;
                if (v.paused && !v.ended && v.autoplay !== false) {
                    try {
                        var p = v.play();
                        if (p && p.catch) p.catch(function () { });
                    } catch (e) { }
                }
                if (typeof v.__mieResume === 'function') { try { v.__mieResume(); } catch (e) { } }
            }
        }
    }

    // 1.5 秒兜底检查一次：有视频且切屏/隐藏变化时自动暂停或恢复（没视频时几乎零开销）
    document.addEventListener('DOMContentLoaded', function () { sweepVideos(); });
    try {
        var _origSI = window.setInterval;
        // 用原生 setInterval，避免被上面套的"后台跳过"外壳影响（这里后台本来也不跑）
        _origSI(function () { if (hidden) pauseAllAnims(); try { sweepVideos(); } catch (e) { } }, 1500);
    } catch (e) { /* 忽略 */ }
})();