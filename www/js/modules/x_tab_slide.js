/* ============================================================
   x_tab_slide — X（推特）标签切换动效
   范围：X 首页顶部分类（为你推荐 / 正在关注 + 自定义置顶时间线标签）、X 个人主页 4 个标签
   效果：
     1) 选中标签下方的小横条用弹簧滑到新标签（刚度 240、阻尼 22，参考图同款）
     2) 标签文字颜色平滑过渡
     3) 新切入的内容区轻轻横向滑入（只播一次入场，不是可拖动横滑）
   性能：
     · 每个标签行只保留一根共享指示条，各标签自带的 .tab-indicator 仅用 CSS 隐藏（不删节点，原逻辑照常跑）
     · 弹簧用 rAF，每帧只写 transform（合成层），不逐帧改布局属性；宽度的变化也合并到 scaleX 里
     · 只在切换/重排时跑动画，停手立刻撤掉 will-change，不常驻 rAF、不监听滚动
     · 不改动任何页面数据、点击逻辑、其他模块
   ============================================================ */
(function () {
    'use strict';
    if (window.__xTabSlide) return;
    window.__xTabSlide = true;

    var K = 240, C = 22; // 弹簧刚度 / 阻尼
    var REDUCED = false;
    try { REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { }

    // ---------- 样式 ----------
    var st = document.createElement('style');
    st.id = 'x-tab-slide-style';
    st.textContent = [
        '/* 隐藏各标签自带的指示条，由共享指示条统一显示 */',
        '#x-social-screen .x-home-tabs.xtslide-row > .x-tab > .tab-indicator,',
        '#x-social-screen .x-home-tabs.xtslide-row > .x-tl-tab > .tab-indicator,',
        '#x-profile-page .profile-tabs.xtslide-row > .profile-tab > .tab-indicator { display: none !important; }',
        '#x-social-screen .x-home-tabs.xtslide-row,',
        '#x-profile-page .profile-tabs.xtslide-row { position: relative !important; }',
        '.xtslide-bar { position: absolute; left: 0; bottom: 0; height: 2px; border-radius: 2px;',
        '  background: var(--x-accent, #1d9bf0); pointer-events: none; z-index: 1; opacity: 0;',
        '  transform-origin: left center; }',
        '#x-profile-page .profile-tabs .xtslide-bar { height: 2px !important; border-radius: 1px !important; background: #eff3f4 !important; }',
        '/* 标签文字颜色平滑过渡 */',
        '#x-social-screen .x-home-tabs .x-tab,',
        '#x-social-screen .x-home-tabs .x-tl-tab,',
        '#x-profile-page .profile-tabs .profile-tab { transition: color .18s ease; }',
        '#x-profile-page .profile-tabs .profile-tab .x-tab-icon svg { transition: fill .18s ease; }'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);

    var slides = { home: null, profile: null };

    // ---------- 工具 ----------
    function homeRow() {
        var s = document.getElementById('x-social-screen');
        if (!s) return null;
        return s.querySelector('#x-home-page > .x-home-tabs') || s.querySelector('.x-home-tabs');
    }
    function profileRow() {
        var p = document.getElementById('x-profile-page');
        return p ? p.querySelector('.profile-tabs') : null;
    }
    function activeTabOf(s) {
        if (s.kind === 'profile') return s.row.querySelector(':scope > .profile-tab.active');
        return s.row.querySelector(':scope > .x-tab.active, :scope > .x-tl-tab.active');
    }
    function tabIndex(s, el) {
        var list = s.row.querySelectorAll(s.kind === 'profile' ? ':scope > .profile-tab' : ':scope > .x-tab, :scope > .x-tl-tab');
        return Array.prototype.indexOf.call(list, el);
    }
    function visiblePane(s) {
        if (s.kind === 'profile') {
            var list = document.querySelectorAll('#x-profile-page .profile-tab-content');
            for (var i = 0; i < list.length; i++) {
                if (getComputedStyle(list[i]).display !== 'none') return list[i];
            }
            return null;
        }
        var home = document.getElementById('x-home-page');
        if (!home) return null;
        var kids = home.children;
        for (var j = 0; j < kids.length; j++) {
            var k = kids[j];
            if (k.classList && k.classList.contains('tab-content') && getComputedStyle(k).display !== 'none') return k;
        }
        return null;
    }
    // 文字本身宽度（不含指示条）：优先取 span，其次只量文本节点，最后退回原指示条写过的 px 宽
    function textWidth(el) {
        var span = el.querySelector(':scope > span');
        var tw = 0;
        if (span) tw = span.getBoundingClientRect().width;
        if (!tw) {
            try {
                var rg = document.createRange();
                var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
                var n, sum = 0;
                while ((n = walker.nextNode())) {
                    if (!n.nodeValue || !n.nodeValue.trim()) continue;
                    rg.selectNodeContents(n);
                    sum += rg.getBoundingClientRect().width;
                }
                tw = sum;
            } catch (e) { tw = 0; }
        }
        if (!tw) {
            var ind = el.querySelector(':scope > .tab-indicator');
            var ws = ind && ind.style && ind.style.width;
            if (ws && /px$/i.test(ws)) tw = parseFloat(ws) || 0;
        }
        return Math.max(18, Math.round(tw));
    }
    function geometry(s, el, r, t) {
        if (!t || t.width <= 0 || r.width <= 0) return null;
        var w, x;
        if (s.kind === 'profile') {
            w = Math.max(16, Math.round(t.width * 0.67));
            x = (t.left - r.left) + (t.width - w) / 2;
        } else {
            w = textWidth(el);
            // 行可横向滚动：x 用内容坐标系（+scrollLeft），滚动时横条自然跟手，不用监听 scroll
            x = (t.left - r.left + s.row.scrollLeft) + (t.width - w) / 2;
        }
        return { x: x, w: w };
    }

    // ---------- 弹簧动画（只在动画期间跑 rAF） ----------
    function render(s) {
        var sc = s.baseW > 0 ? s.cw / s.baseW : 1;
        s.bar.style.transform = 'translate3d(' + s.x.toFixed(2) + 'px,0,0) scaleX(' + sc.toFixed(4) + ')';
    }
    function cancelRun(s) {
        if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
        s.bar.style.willChange = '';
    }
    function snap(s, target) {
        cancelRun(s);
        s.x = target.x; s.vx = 0;
        s.cw = target.w; s.vw = 0;
        s.tx = target.x; s.tw = target.w;
        s.baseW = Math.max(1, target.w);
        s.bar.style.width = s.baseW + 'px';
        s.bar.style.transform = 'translate3d(' + s.x.toFixed(2) + 'px,0,0)';
        s.bar.style.opacity = '1';
    }
    function springTo(s, target) {
        if (target.w !== s.baseW) {
            // 基准宽度换成新目标宽；旧的视觉宽度靠 scaleX 连续过渡，不逐帧改 width
            s.baseW = Math.max(1, target.w);
            s.bar.style.width = s.baseW + 'px';
        }
        s.tx = target.x; s.tw = target.w;
        if (REDUCED) { snap(s, target); return; }
        if (s.raf) return;
        s.last = performance.now();
        s.bar.style.willChange = 'transform';
        s.raf = requestAnimationFrame(tick(s));
    }
    function tick(s) {
        return function (ts) {
            s.raf = 0;
            if (!s.row || !s.row.isConnected || !s.visible) { s.bar.style.willChange = ''; return; }
            var dt = (ts - s.last) / 1000;
            s.last = ts;
            if (!(dt > 0)) dt = 1 / 60;
            if (dt > 0.034) dt = 0.034;
            var steps = Math.max(1, Math.min(6, Math.ceil(dt / 0.008)));
            var h = dt / steps;
            for (var i = 0; i < steps; i++) {
                var ax = K * (s.tx - s.x) - C * s.vx;
                var aw = K * (s.tw - s.cw) - C * s.vw;
                s.vx += ax * h; s.x += s.vx * h;
                s.vw += aw * h; s.cw += s.vw * h;
            }
            var done = Math.abs(s.tx - s.x) < 0.2 && Math.abs(s.vx) < 1 && Math.abs(s.tw - s.cw) < 0.2 && Math.abs(s.vw) < 1;
            if (done) {
                snap(s, { x: s.tx, w: s.tw });
                return;
            }
            render(s);
            s.raf = requestAnimationFrame(tick(s));
        };
    }

    // ---------- 内容区轻入场（只播一次，transform + opacity，不改布局、不拦手势） ----------
    function animatePaneIn(pane, dir) {
        if (!pane || REDUCED || typeof pane.animate !== 'function') return;
        try {
            var dx = dir * 18;
            pane.animate([
                { transform: 'translate3d(' + dx + 'px,0,0)', opacity: 0.4 },
                { transform: 'translate3d(0px,0,0)', opacity: 1 }
            ], { duration: 230, easing: 'cubic-bezier(.22,.8,.24,1)' });
        } catch (e) { }
    }

    // ---------- 更新一根指示条 ----------
    function schedule(s) {
        if (!s || s._pend) return;
        s._pend = requestAnimationFrame(function () {
            s._pend = 0;
            update(s);
        });
    }
    function update(s) {
        if (!s.row || !s.row.isConnected) return;
        if (!s.row.classList.contains('xtslide-row')) s.row.classList.add('xtslide-row');
        // 行的 innerHTML 可能被 x_bridge 重写（标签重建）：横条被冲掉时就地补回，按当前状态重新归位
        if (!s.bar || s.bar.parentNode !== s.row) {
            if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
            s.bar = document.createElement('div');
            s.bar.className = 'xtslide-bar';
            s.bar.setAttribute('aria-hidden', 'true');
            s.row.appendChild(s.bar);
            s.bar.style.willChange = '';
            s.visible = false;
            s.activeEl = null;
            s.lastPaneId = '';
            s.x = s.vx = s.cw = s.vw = 0;
        }
        var r = s.row.getBoundingClientRect();
        var el = activeTabOf(s);
        if (!el || r.width === 0) return; // 行不可见（X 页面没在前台）→ 等可见时再量
        var t = el.getBoundingClientRect();
        var target = geometry(s, el, r, t);
        if (!target) return;
        var changed = el !== s.activeEl;

        if (changed) {
            var pane = visiblePane(s);
            var pid = pane ? (pane.id || '') : '';
            if (!pid && pane) pid = pane.className || 'pane';
            var prevIdx = s.activeEl ? tabIndex(s, s.activeEl) : -1;
            var newIdx = tabIndex(s, el);
            if (s.activeEl && pid && s.lastPaneId && pid !== s.lastPaneId) {
                animatePaneIn(pane, newIdx >= prevIdx ? 1 : -1);
            }
            s.lastPaneId = pid;
            s.activeEl = el;
        }

        if (!s.visible) { // 第一次出现：直接归位
            snap(s, target);
            s.visible = true;
            return;
        }
        if (changed) {
            springTo(s, target);
            return;
        }
        // 同一个标签：只有几何真的变了（重排、旋转屏、字号变化）才跟一下
        var same = Math.abs(target.x - s.x) < 0.6 && Math.abs(target.w - s.cw) < 0.6;
        if (same) {
            if (!s.raf) { s.tx = target.x; s.tw = target.w; }
            return;
        }
        if (s.raf) { s.tx = target.x; s.tw = target.w; }
        else springTo(s, target);
    }

    // ---------- 挂到标签行 ----------
    function makeSlider(kind, row) {
        var bar = document.createElement('div');
        bar.className = 'xtslide-bar';
        bar.setAttribute('aria-hidden', 'true');
        row.appendChild(bar);
        row.classList.add('xtslide-row');
        var s = {
            kind: kind, row: row, bar: bar, activeEl: null, lastPaneId: '',
            x: 0, vx: 0, cw: 0, vw: 0, tx: 0, tw: 0, baseW: 0,
            raf: 0, last: 0, visible: false, _pend: 0
        };
        slides[kind] = s;
        s.mo = new MutationObserver(function () { schedule(s); });
        s.mo.observe(row, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
        if (window.ResizeObserver) {
            s.ro = new ResizeObserver(function () { schedule(s); });
            s.ro.observe(row);
        }
        row.addEventListener('click', function () {
            schedule(s);
            // 有些切换逻辑会在点击后延迟改 DOM，补一次即可（只在点击时，非轮询）
            setTimeout(function () { schedule(s); }, 100);
        }, true);
        schedule(s);
        return s;
    }
    function ensure(kind) {
        var row = kind === 'home' ? homeRow() : profileRow();
        if (!row) return null;
        var s = slides[kind];
        if (s && s.row === row && s.row.isConnected && s.mo) return s;
        if (s) {
            try { s.mo.disconnect(); } catch (e) { }
            if (s.ro) { try { s.ro.disconnect(); } catch (e) { } }
            if (s.raf) cancelAnimationFrame(s.raf);
            if (s._pend) cancelAnimationFrame(s._pend);
        }
        return makeSlider(kind, row);
    }

    // 包一层原生切换函数：调用后立刻补排一次更新（不改变原行为、原返回值）
    function wrapGlobals() {
        [['switchHomeTab', 'home'], ['switchProfileTab', 'profile']].forEach(function (pair) {
            var name = pair[0], kind = pair[1];
            var orig = window[name];
            if (typeof orig !== 'function' || orig.__xtsWrapped) return;
            var wrapped = function () {
                var ret = orig.apply(this, arguments);
                var s = slides[kind];
                if (s) {
                    schedule(s);
                    setTimeout(function () { schedule(s); }, 90);
                }
                return ret;
            };
            wrapped.__xtsWrapped = true;
            try { window[name] = wrapped; } catch (e) { }
        });
    }

    function scheduleBoth() {
        if (slides.home) schedule(slides.home);
        if (slides.profile) schedule(slides.profile);
    }
    function watchVisibility() {
        var scr = document.getElementById('x-social-screen');
        if (scr && !scr.__xtsVis) {
            scr.__xtsVis = true;
            new MutationObserver(function () { ensureAll(); scheduleBoth(); })
                .observe(scr, { attributes: true, attributeFilter: ['class'] });
        }
        ['x-home-page', 'x-profile-page'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el && !el.__xtsVis) {
                el.__xtsVis = true;
                new MutationObserver(function () { ensureAll(); scheduleBoth(); })
                    .observe(el, { attributes: true, attributeFilter: ['style'] });
            }
        });
    }
    var _resizeRaf = 0;
    window.addEventListener('resize', function () {
        if (_resizeRaf) return;
        _resizeRaf = requestAnimationFrame(function () { _resizeRaf = 0; scheduleBoth(); });
    }, { passive: true });

    function ensureAll() {
        ensure('home');
        ensure('profile');
        wrapGlobals();
        watchVisibility();
        // 首次挂上时立刻按当前状态归位（不等可见判断）
        scheduleBoth();
    }

    // 启动：X 模块（x_bridge/x_timelines/lazy_boot）加载后先等 DOM 行出现；pp.js 后到，用轻量看门 + 事件补挂
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureAll);
    } else {
        ensureAll();
    }
    document.addEventListener('mie:pp-ready', function () { ensureAll(); setTimeout(ensureAll, 200); setTimeout(ensureAll, 800); });
    document.addEventListener('mie:screen-changed', function (e) {
        if (e && e.detail && e.detail.id === 'x-social-screen') {
            ensureAll();
            setTimeout(scheduleBoth, 120);
            setTimeout(scheduleBoth, 420);
        }
    });
    // X 开着时低频看门（__xLoopWhenActive 只在 X 页面前台时才跑）：只在行被重建/切换函数晚到时补挂，平时只做几次 querySelector
    if (typeof window.__xLoopWhenActive === 'function') {
        window.__xLoopWhenActive(function () {
            var h = slides.home, p = slides.profile;
            if (!h || !h.row.isConnected || !p || !p.row.isConnected) ensureAll();
            else wrapGlobals();
        }, 1200);
    } else {
        var _tries = 0;
        var _t = setInterval(function () {
            _tries++;
            ensureAll();
            if ((slides.home && slides.profile && window.switchHomeTab && window.switchHomeTab.__xtsWrapped && window.switchProfileTab && window.switchProfileTab.__xtsWrapped) || _tries > 60) clearInterval(_t);
        }, 700);
    }
})();