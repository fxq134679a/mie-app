// 吃了么 · 宿主模块：把 3D 小冰箱（peckish 无 AI 版）装进 iframe，负责打开页面与返回主屏
(function () {
    'use strict';
    var V = '20261225remind1';
    var PAGE = 'js/lib/have-you-eaten/index.html?v=' + V;

    function frame() { return document.getElementById('have-you-eaten-iframe'); }

    window.FoodApp = {
        open: function () {
            var f = frame();
            if (!f) return;
            if (!f.src || f.src === 'about:blank' || f.getAttribute('data-loaded') !== V) {
                f.setAttribute('data-loaded', V);
                f.src = PAGE;
            }
            if (typeof switchScreen === 'function') switchScreen('have-you-eaten-screen');
            try { if (f.contentWindow && f.contentWindow.__hyeWake) f.contentWindow.__hyeWake(); } catch (e) { /* 还没加载好 */ }
        }
    };

    window.addEventListener('message', function (event) {
        var f = frame();
        if (!f || event.source !== f.contentWindow || event.origin !== location.origin) return;
        if (event.data && event.data.type === 'mie-food-home' && typeof switchScreen === 'function') {
            switchScreen('home-screen');
        }
    });
})();