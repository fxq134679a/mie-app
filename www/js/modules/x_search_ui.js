// X社交 APP：搜索页（探索）改版
// ① 话题列表紧凑化，布局对齐官方：整行约 72px、「…」垂直居中、行间细分隔线
// ② 顶部标签「为你推荐」改名为「搜索」，点击标签可切换选中态
// ③ 选中标签下方显示白色短横线（官方同款，字面色，不走 var）
(function () {
    'use strict';

    var CSS = [
        /* 顶栏改造规则把 min-height:80px 误加到了列表内部的小标题上，这里取消 */
        '#x-social-screen #trending-view .trending-header { min-height: 0 !important; position: static !important; margin-bottom: 0 !important; }',
        '#x-social-screen #trending-view .trending-item { padding: 8px 16px !important; border-bottom: 1px solid rgba(239, 243, 244, 0.07) !important; }',
        '#x-social-screen #trending-view .trending-item:last-child { border-bottom: none !important; }',
        '#x-social-screen #trending-view .trending-title { margin-bottom: 2px !important; }',
        '#x-social-screen #trending-view .trending-category { font-weight: 400 !important; font-size: calc(13px * var(--app-font-scale, 1)) !important; line-height: 16px !important; }',
        '#x-social-screen #trending-view .trending-count { margin-bottom: 0 !important; }',
        /* 「…」按整行垂直居中 */
        '#x-social-screen #trending-view .trending-item .trending-more { position: absolute !important; right: 10px !important; top: 50% !important; transform: translateY(-50%) !important; }',
        /* 标签栏 */
        '#x-social-screen #trending-view .search-tabs { gap: 20px !important; }',
        '#x-social-screen #trending-view .search-tab { padding: 14px 0 !important; }',
        '#x-social-screen #trending-view .search-tab:not(.active) { color: rgb(113, 118, 123) !important; font-weight: 500 !important; }',
        /* 选中态：白色短横线 */
        '#x-social-screen #trending-view .search-tab.active::after { background: #fff !important; left: 50% !important; right: auto !important; width: 26px !important; height: 4px !important; margin-left: -13px !important; border-radius: 2px !important; }'
    ].join('\n');

    var styleEl = null;
    function injectStyle() {
        if (styleEl && styleEl.isConnected) return;
        styleEl = document.getElementById('x-search-ui-style');
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = 'x-search-ui-style';
            styleEl.textContent = CSS;
            document.head.appendChild(styleEl);
        }
    }

    // 「为你推荐」→「搜索」
    function fixLabels(view) {
        var tabs = view.querySelectorAll('.search-tab');
        for (var i = 0; i < tabs.length; i++) {
            if (tabs[i].textContent.trim() === '为你推荐') tabs[i].textContent = '搜索';
        }
    }

    function bind(view) {
        if (view.getAttribute('data-x-search-ui') === '1') return;
        view.setAttribute('data-x-search-ui', '1');
        view.addEventListener('click', function (e) {
            var tab = e.target.closest ? e.target.closest('.search-tab') : null;
            if (!tab || !view.contains(tab)) return;
            var all = view.querySelectorAll('.search-tab');
            for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i] === tab);
        });
    }

    function sweep() {
        var view = document.getElementById('trending-view');
        if (!view) return;
        injectStyle();
        fixLabels(view);
        bind(view);
    }

    var queued = false;
    function request() {
        if (queued) return;
        queued = true;
        (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(function () { queued = false; sweep(); });
    }

    var mo = null;
    function watch() {
        if (mo) return;
        var view = document.getElementById('trending-view');
        if (!view) return;
        mo = new MutationObserver(request);
        mo.observe(view, { childList: true, subtree: true });
    }

    function boot() { sweep(); watch(); }

    // 只在 X 页面开着时守搜索页；退出 X 自动停
    if (window.__xLoopWhenActive) window.__xLoopWhenActive(boot, 1500);
    else setInterval(boot, 1500);
    boot();
    if (document.readyState !== 'loading') request();
    else document.addEventListener('DOMContentLoaded', request);
})();
