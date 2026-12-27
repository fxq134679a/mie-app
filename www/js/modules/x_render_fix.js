// X社交 APP：iOS 渲染兜底
// ① 开关打开后轨道变白 → 用字面蓝 #1d9bf0 强制上色（按滑块位置判定开/关）
// ② 行内 / 样式表里的 var(--x-accent) 在 iOS 夜间模式失效（保存NPC、搜索页右下角浮动按钮变全白）→ 换成字面色
// ③ 弹窗/全屏页要盖住左上角头像与浮动按钮 → 打开覆盖层时隐藏顶栏头像等浮层，并降低其层级
// ④ 搜索页浮动按钮与首页加号按钮做成一模一样；私信页浮动按钮换成「关注＋」图标
(function () {
    'use strict';

    var ACCENT = '#1d9bf0';
    var OFF = '#333';
    var screenEl = null;
    var styleEl = null;
    var extraEl = null;
    var sheetSig = '';

    // 首页加号按钮的图标（搜索页直接复用）
    var PLUS_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" style="width: 24px; height: 24px; fill: #fff; stroke-width: 2;"> <g> <path d="M12 4L12 20M4 12L20 12" stroke="white" stroke-linecap="round"></path> </g> </svg>';
    // 关注＋（上半圆 + 左下竖脚 + 右下加号），按参考图比例量出来的坐标
    var PERSON_ADD_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" style="width: 24px; height: 24px; display: block; fill: none; stroke: #fff; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;">' +
        '<path d="M21.4 12.3A9.4 9.4 0 0 0 2.6 12.3V20.6H10.8"></path>' +
        '<path d="M14.2 18.4h7.7M18 14.9v7"></path></svg>';


    function css() {
        return [
            /* 变量兜底：即使 #x-social-screen 上的声明被跳过，也能从根继承 */
            ':root { --x-accent: ' + ACCENT + '; }',
            /* 头像/返回区压到所有覆盖层（z>=15）之下 */
            '#x-social-screen .x-top-bar .x-profile-pic { z-index: 12 !important; }',
            '#x-social-screen .x-top-bar .x-home-back-area { z-index: 11 !important; }',
            /* 覆盖层打开时，这些浮层不得出现在弹窗周围 */
            '#x-social-screen.x-overlay-open .x-profile-pic,',
            '#x-social-screen.x-overlay-open .x-home-back-area,',
            '#x-social-screen.x-overlay-open .refresh-trends-btn,',
            '#x-social-screen.x-overlay-open .refresh-messages-btn,',
            '#x-social-screen.x-overlay-open #refresh-messages-btn,',
            '#x-social-screen.x-overlay-open .compose-message-btn,',
            '#x-social-screen.x-overlay-open #x-msg-all-btn,',
            '#x-social-screen.x-overlay-open #x-msg-all-pop { display: none !important; }',
            /* 行内 var() 万一没被替换掉，字面色规则兜住 */
            '#x-social-screen .toggle-switch[style*="var(--x-accent)"] { background-color: ' + ACCENT + ' !important; }',
            '#x-social-screen [id$="-modal"] [style*="background-color: var(--x-accent)"] { background-color: ' + ACCENT + ' !important; color: #fff !important; }',
            /* 搜索页浮动按钮 = 首页加号按钮同款 */
            '#x-social-screen .refresh-trends-btn.refresh-trends-btn { background-color: ' + ACCENT + ' !important; color: #fff !important; box-shadow: rgba(0, 0, 0, 0.3) 0px 2px 10px 0px !important; }',
            '#x-social-screen .refresh-trends-btn svg { fill: #fff !important; }',
            '#x-social-screen .refresh-trends-btn svg path { stroke: #fff !important; }'
        ].join('\n');
    }

    function injectStyle() {
        if (styleEl && styleEl.isConnected) return;
        styleEl = document.getElementById('x-render-fix-style');
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = 'x-render-fix-style';
            styleEl.textContent = css();
            document.head.appendChild(styleEl);
        } else if (styleEl.textContent.indexOf('x-overlay-open') === -1) {
            styleEl.textContent = css();
        }
    }

    // 行内样式里的 var(--x-accent) → 字面色
    function fixVars(root) {
        var list = root.querySelectorAll('[style*="--x-accent"]');
        for (var i = 0; i < list.length; i++) {
            var el = list[i];
            var raw = el.getAttribute('style') || '';
            var next = raw.replace(/var\(\s*--x-accent\s*(?:,[^)]*)?\)/g, ACCENT);
            if (next !== raw) el.setAttribute('style', next);
        }
    }

    // 行内事件处理器里写死的 var(--x-accent)（弹窗按钮 onmouseout 常见）→ 换成字面色，
    // 否则 iOS 上赋值被丢弃，按钮退回浏览器默认的白色底白字
    function fixHandlers(root) {
        var list = root.querySelectorAll('[onmouseover],[onmouseout],[onclick],[onchange],[oninput],[onfocus],[onblur],[onmousedown],[onmouseup]');
        for (var i = 0; i < list.length; i++) {
            var el = list[i], attrs = el.attributes;
            for (var j = attrs.length - 1; j >= 0; j--) {
                var a = attrs[j];
                if (a.name.indexOf('on') !== 0 || a.value.indexOf('--x-accent') === -1) continue;
                el.setAttribute(a.name, a.value.replace(/var\(\s*--x-accent\s*(?:,[^)]*)?\)/g, ACCENT));
            }
        }
    }

    // 开关：按滑块 left 判定状态，打开时强制蓝色
    function fixToggles(root) {
        var list = root.querySelectorAll('.toggle-switch');
        for (var i = 0; i < list.length; i++) {
            var t = list[i];
            var k = t.querySelector('.toggle-circle');
            if (!k) continue;
            var m = /(?:^|;)\s*left:\s*([\d.]+)px/.exec(k.getAttribute('style') || '');
            if (!m) continue;
            var on = parseFloat(m[1]) >= 12;
            if (on) {
                if (t.getAttribute('data-x-on') !== '1') t.style.setProperty('background-color', ACCENT, 'important');
                t.setAttribute('data-x-on', '1');
            } else if (t.getAttribute('data-x-on') === '1') {
                t.style.setProperty('background-color', OFF);
                t.removeAttribute('data-x-on');
            }
        }
    }

    // 样式表里用到 var(--x-accent) 的规则，复制一份字面色版本（搜索页浮动按钮就是这种）
    function accentCopies() {
        var sheets = document.styleSheets;
        var sig = sheets.length + '|';
        for (var s = 0; s < sheets.length; s++) {
            sig += ((sheets[s].ownerNode && sheets[s].ownerNode.id) || sheets[s].href || 'x') + ',';
        }
        if (sig === sheetSig) return;
        sheetSig = sig;
        var out = [];
        var walk = function (rules, media) {
            for (var i = 0; i < rules.length; i++) {
                var r = rules[i];
                if (r.cssRules && !r.selectorText) { walk(r.cssRules, r.conditionText || (r.media && r.media.mediaText) || media); continue; }
                if (!r.selectorText || !r.style) continue;
                var t = r.style.cssText;
                if (t.indexOf('--x-accent') === -1) continue;
                var n = t.replace(/var\(\s*--x-accent\s*(?:,[^)]*)?\)/g, ACCENT);
                if (n === t) continue;
                var body = r.selectorText + '{' + n + '}';
                out.push(media ? '@media ' + media + '{' + body + '}' : body);
            }
        };
        for (var k = 0; k < sheets.length; k++) {
            if (sheets[k].ownerNode && sheets[k].ownerNode.id && String(sheets[k].ownerNode.id).indexOf('x-render-fix') === 0) continue;
            var rs = null;
            try { rs = sheets[k].cssRules; } catch (e) { continue; }
            if (rs) walk(rs, '');
        }
        if (!extraEl || !extraEl.isConnected) {
            extraEl = document.getElementById('x-render-fix-accent');
            if (!extraEl) { extraEl = document.createElement('style'); extraEl.id = 'x-render-fix-accent'; document.head.appendChild(extraEl); }
        }
        extraEl.textContent = out.join('\n');
    }

    // 浮动按钮图标：搜索页与首页同款加号，私信页换成关注＋
    function fixFabs(root) {
        var t = root.querySelector('.refresh-trends-btn');
        if (t && (t.getAttribute('data-x-fab') !== 'plus' || t.querySelectorAll('svg path').length !== 1)) {
            t.innerHTML = PLUS_SVG; t.setAttribute('data-x-fab', 'plus');
        }
        var m = root.querySelector('.compose-message-btn');
        if (m && (m.getAttribute('data-x-fab') !== 'person' || m.querySelectorAll('svg path').length !== 2)) {
            m.innerHTML = PERSON_ADD_SVG; m.setAttribute('data-x-fab', 'person');
        }
    }

    // 是否有覆盖层（弹窗 / 全屏页）打开
    function overlayVisible(s) {
        var skip = { 'x-top-bar': 1, 'x-bottom-nav': 1, 'x-pages-container': 1, 'x-side-drawer-overlay': 1 };
        var w = s.clientWidth || 1, h = s.clientHeight || 1;
        var big = function (el) {
            var c = getComputedStyle(el);
            if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05) return false;
            var r = el.getBoundingClientRect();
            return r.width > w * 0.5 && r.height > h * 0.5;
        };
        var shown = function (el) {
            var c = getComputedStyle(el);
            if (c.display === 'none' || c.visibility === 'hidden') return false;
            var r = el.getBoundingClientRect();
            return r.width > w * 0.5 && r.height > h * 0.5 || c.position === 'static';
        };
        for (var i = 0; i < s.children.length; i++) {
            var el = s.children[i];
            if (skip[el.id] || el.classList.contains('x-top-bar') || el.classList.contains('x-bottom-nav') || el.classList.contains('x-pages-container')) continue;
            if (shown(el)) return true;
        }
        var mods = s.querySelectorAll('[id$="-modal"], [id$="-page"]');
        for (var j = 0; j < mods.length; j++) {
            var p = getComputedStyle(mods[j]).position;
            if (p !== 'fixed' && p !== 'absolute') continue;
            if (big(mods[j])) return true;
        }
        return false;
    }

    var queued = false;
    function sweep() {
        queued = false;
        if (!screenEl || !screenEl.isConnected) return;
        injectStyle();
        fixVars(screenEl);
        fixHandlers(screenEl);
        fixToggles(screenEl);
        fixFabs(screenEl);
        accentCopies();
        var open = overlayVisible(screenEl);
        // 只在状态真的变化时改 class，避免触发自身 MutationObserver 形成每帧死循环
        if (open) {
            if (!screenEl.classList.contains('x-overlay-open')) screenEl.classList.add('x-overlay-open');
        } else if (screenEl.classList.contains('x-overlay-open')) {
            screenEl.classList.remove('x-overlay-open');
        }
    }
    function screenVisible() {
        if (!screenEl || !screenEl.isConnected) return false;
        try { return screenEl.getClientRects().length > 0 && getComputedStyle(screenEl).display !== 'none'; }
        catch (e) { return false; }
    }
    function request() {
        if (queued) return;
        if (!screenEl || !screenEl.isConnected) screenEl = document.getElementById('x-social-screen');
        if (!screenEl || !screenVisible()) return;
        queued = true;
        (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(function () {
            queued = false;
            if (!screenEl || !screenEl.isConnected) screenEl = document.getElementById('x-social-screen');
            if (!screenEl || !screenVisible()) return;
            sweep();
        });
    }

    var mo = null;
    function watch() {
        if (mo || !screenEl) return;
        mo = new MutationObserver(request);
        mo.observe(screenEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    }

    function boot() {
        if (!screenEl || !screenEl.isConnected) screenEl = document.getElementById('x-social-screen');
        if (screenEl) { injectStyle(); watch(); request(); }
    }

    window.__xRenderFix = { sweep: sweep, accent: ACCENT };

    // X 模块现在是点开时才加载：screenEl 可能在脚本执行后才创建，定期补抓一次；
    // 页面不可见时 request() 会直接返回，不跑 rAF
    document.addEventListener('mie:pp-ready', function () {
        boot();
        // pp.js 里的 X 页面可能晚几十~几百毫秒才真正插进 DOM，补抓几次
        setTimeout(boot, 120);
        setTimeout(boot, 500);
    });
    // X 模块点开时才加载：只在还没找到 X 屏时低频补抓，找到后交给 MutationObserver，不再永久轮询空转
    (function waitScreen() {
        var tries = 0;
        var t = setInterval(function () {
            if (!screenEl || !screenEl.isConnected) screenEl = document.getElementById('x-social-screen');
            if (screenEl && screenEl.isConnected) { boot(); if (screenVisible()) request(); clearInterval(t); }
            else if (++tries > 120) clearInterval(t);
        }, 1500);
    })();
    boot();
    if (document.readyState !== 'loading') request();
    else document.addEventListener('DOMContentLoaded', request);
})();
