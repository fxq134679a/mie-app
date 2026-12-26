/* 社交 APP 通知栏：仿 iOS 顶部通知横幅（叽哩叽哩 / Instagram / X / 小红书 / 抖音）
 * 开关保存在 localStorage.mieSocialNotifySettings，默认全开；折叠区由「美化 App」控制。
 * 对外：window.MieSocialNotify = { version, APPS, getSettings, isEnabled, setEnabled, show, dismissAll, syncSettingsUI }
 */
(function () {
    if (window.MieSocialNotify) return;
    'use strict';

    var STORE_KEY = 'mieSocialNotifySettings';
    var STYLE_ID = 'mie-social-notify-style';
    var LAYER_ID = 'mie-social-banner-layer';
    var MAX_VISIBLE = 3;
    var DEFAULT_DURATION = 5200;

    var APPS = {
        jili: { key: 'jili', name: '叽哩叽哩', screen: 'jili-screen', iconId: 'jili-screen', label: '叽哩叽哩' },
        instagram: { key: 'instagram', name: 'Instagram', screen: 'instagram-screen', iconId: 'instagram-screen', label: 'Instagram' },
        x: { key: 'x', name: 'X', screen: 'x-social-screen', iconId: 'x-social-screen', label: '推特' },
        xiaohongshu: { key: 'xiaohongshu', name: '小红书', screen: 'xiaohongshu-screen', iconId: 'xiaohongshu-screen', label: '小红书' },
        douyin: { key: 'douyin', name: '抖音', screen: 'douyin-screen', iconId: 'douyin-screen', label: '抖音' }
    };
    var APP_ORDER = ['jili', 'instagram', 'x', 'xiaohongshu', 'douyin'];

    // 首页图标读取失败时的兜底（与 db.js defaultIcons 一致）
    var FALLBACK_ICONS = {
        'jili-screen': 'assets/app-icons/bilibili.png',
        'instagram-screen': 'assets/app-icons/instagram.png',
        'x-social-screen': 'assets/app-icons/x.png',
        'xiaohongshu-screen': 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#ff2442"/><text x="32" y="39" text-anchor="middle" font-size="15" font-weight="bold" fill="#fff" font-family="sans-serif" letter-spacing="0.5">小红书</text></svg>'),
        'douyin-screen': 'assets/app-icons/douyin.png'
    };

    var recentDedupe = {};
    var activeCards = [];

    function readSettings() {
        var out = {};
        var parsed = null;
        try { parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (e) { parsed = null; }
        APP_ORDER.forEach(function (key) {
            out[key] = !(parsed && parsed[key] === false); // 默认全开，显式 false 才关闭
        });
        return out;
    }

    function writeSettings(next) {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch (e) { /* 私密模式忽略 */ }
    }

    function getSettings() { return readSettings(); }

    function isEnabled(app) {
        var key = String(app || '').toLowerCase();
        if (!APPS[key]) return false;
        return readSettings()[key] !== false;
    }

    function setEnabled(app, on) {
        var key = String(app || '').toLowerCase();
        if (!APPS[key]) return false;
        var s = readSettings();
        s[key] = !!on;
        writeSettings(s);
        syncSettingsUI();
        if (!on) {
            // 关掉后，把对应 App 当前还挂在屏幕上的横幅一起收掉
            dismissApp(key);
        }
        return true;
    }

    function syncSettingsUI() {
        var s = readSettings();
        var inputs = document.querySelectorAll('[data-social-notify-app]');
        for (var i = 0; i < inputs.length; i++) {
            var el = inputs[i];
            var key = el.getAttribute('data-social-notify-app');
            if (key && APPS[key]) el.checked = s[key] !== false;
        }
    }

    function iconFor(iconId) {
        try {
            if (typeof db !== 'undefined' && db && db.customIcons && db.customIcons[iconId]) return db.customIcons[iconId];
        } catch (e) { /* 忽略 */ }
        try {
            if (typeof defaultIcons !== 'undefined' && defaultIcons && defaultIcons[iconId] && defaultIcons[iconId].url) return defaultIcons[iconId].url;
        } catch (e) { /* 忽略 */ }
        return FALLBACK_ICONS[iconId] || '';
    }

    function ensureStyle() {
        if (document.getElementById(STYLE_ID)) return;
        var css = ''
            + '#mie-social-banner-layer{position:fixed;left:var(--miesn-left,8px);right:auto;top:calc(env(safe-area-inset-top,0px) + var(--miesn-top,10px));width:var(--miesn-width,calc(100vw - 16px));z-index:99999;display:flex;flex-direction:column;gap:8px;pointer-events:none;box-sizing:border-box;}'
            + '#mie-social-banner-layer *{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}'
            + '.miesn-card{pointer-events:auto;position:relative;display:flex;align-items:flex-start;gap:11px;width:100%;padding:11px 13px 11px 11px;border-radius:22px;'
            +   'background:rgba(246,246,248,.82);-webkit-backdrop-filter:blur(30px) saturate(190%);backdrop-filter:blur(30px) saturate(190%);'
            +   'box-shadow:0 12px 36px rgba(0,0,0,.20),0 1px 0 rgba(255,255,255,.72) inset,0 0 0 .5px rgba(0,0,0,.08);'
            +   'color:#111;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Helvetica Neue",Arial,sans-serif;'
            +   'cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:pan-y;transform-origin:50% 0;will-change:transform,opacity;'
            +   'animation:mieSocNotifIn .5s cubic-bezier(.18,.9,.24,1) both;}'
            + '.miesn-card.miesn-out{animation:mieSocNotifOut .32s cubic-bezier(.4,0,.7,.3) both;pointer-events:none;}'
            + '.miesn-icon{width:42px;height:42px;flex:0 0 42px;border-radius:11px;object-fit:cover;display:block;background:#fff;box-shadow:0 2px 7px rgba(0,0,0,.16);}'
            + '.miesn-icon.miesn-empty{background:linear-gradient(145deg,#d8d8dd,#b9b9c0);}'
            + '.miesn-main{flex:1 1 auto;min-width:0;padding-top:1px;}'
            + '.miesn-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;line-height:1.15;margin-bottom:3px;}'
            + '.miesn-app{font-size:calc(13px * var(--app-font-scale,1));font-weight:700;letter-spacing:.1px;color:#1c1c1e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}'
            + '.miesn-time{flex:0 0 auto;font-size:calc(11.5px * var(--app-font-scale,1));font-weight:500;color:#8e8e93;letter-spacing:0;}'
            + '.miesn-msg{font-size:calc(14px * var(--app-font-scale,1));line-height:1.32;color:#1c1c1e;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}'
            + '.miesn-lead{font-weight:700;color:#111;}'
            + '.miesn-lead:empty{display:none;}'
            + 'body.dark-mode .miesn-card{background:rgba(44,44,47,.82);color:#fff;box-shadow:0 12px 36px rgba(0,0,0,.45),0 1px 0 rgba(255,255,255,.12) inset,0 0 0 .5px rgba(255,255,255,.06);}'
            + 'body.dark-mode .miesn-app,body.dark-mode .miesn-msg{color:#f5f5f7;}'
            + 'body.dark-mode .miesn-lead{color:#fff;}'
            + 'body.dark-mode .miesn-time{color:rgba(235,235,245,.6);}'
            + '#social-notify-section .social-notify-list{display:flex;flex-direction:column;}'
            + '#social-notify-section .social-notify-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:46px;padding:8px 0;border-bottom:1px solid #f5f5f5;}'
            + '#social-notify-section .social-notify-row:last-child{border-bottom:none;}'
            + '#social-notify-section .social-notify-label{font-size:calc(14px * var(--app-font-scale,1));color:#222;line-height:1.3;}'
            + '#social-notify-section .social-notify-row .kkt-switch{margin:0;flex:0 0 auto;}'
            + '@keyframes mieSocNotifIn{0%{opacity:0;transform:translate3d(0,-112%,0) scale(.94);}55%{opacity:1;}100%{opacity:1;transform:translate3d(0,0,0) scale(1);}}'
            + '@keyframes mieSocNotifOut{0%{opacity:1;transform:translate3d(0,0,0) scale(1);}100%{opacity:0;transform:translate3d(0,-112%,0) scale(.94);}}'
            + '@media (prefers-reduced-motion:reduce){.miesn-card,.miesn-card.miesn-out{animation-duration:.01s;}}';
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = css;
        (document.head || document.documentElement).appendChild(style);
    }

    function syncLayerPosition() {
        var layer = document.getElementById(LAYER_ID);
        if (!layer) return;
        var host = document.querySelector('.phone-screen');
        var r = null;
        try { r = host ? host.getBoundingClientRect() : null; } catch (e) { r = null; }
        var vw = window.innerWidth || 390;
        var left = r && r.width > 100 ? r.left : 0;
        var top = r && r.height > 100 ? r.top : 0;
        var width = r && r.width > 100 ? r.width : vw;
        layer.style.setProperty('--miesn-left', Math.round(left + 8) + 'px');
        layer.style.setProperty('--miesn-top', Math.round(top + 10) + 'px');
        layer.style.setProperty('--miesn-width', Math.round(Math.max(200, width - 16)) + 'px');
    }

    function ensureLayer() {
        ensureStyle();
        var layer = document.getElementById(LAYER_ID);
        if (layer && layer.isConnected) { syncLayerPosition(); return layer; }
        if (!document.body) return null;
        // 挂在 body 上：X 等 App 的页面会被挪到 body 下，挂在 .phone-screen 里会被盖住
        layer = document.createElement('div');
        layer.id = LAYER_ID;
        layer.setAttribute('aria-live', 'polite');
        document.body.appendChild(layer);
        syncLayerPosition();
        return layer;
    }
    window.addEventListener('resize', syncLayerPosition);
    window.addEventListener('orientationchange', function () { setTimeout(syncLayerPosition, 120); });

    function dismissCard(card) {
        if (!card || card.__miesnDone) return;
        card.__miesnDone = true;
        try { clearTimeout(card.__miesnTimer); } catch (e) { /* 忽略 */ }
        var idx = activeCards.indexOf(card);
        if (idx >= 0) activeCards.splice(idx, 1);
        card.classList.add('miesn-out');
        var remove = function () { if (card && card.parentNode) card.parentNode.removeChild(card); };
        setTimeout(remove, 330);
    }

    function dismissApp(appKey) {
        activeCards.slice().forEach(function (card) {
            if (card && card.getAttribute('data-app') === appKey) dismissCard(card);
        });
    }

    function dismissAll() {
        activeCards.slice().forEach(dismissCard);
        recentDedupe = {};
    }

    function openApp(appKey) {
        var app = APPS[appKey];
        if (!app) return;
        try {
            if (typeof switchScreen === 'function') { switchScreen(app.screen); return; }
        } catch (e) { /* 忽略 */ }
        try {
            if (typeof window.switchScreen === 'function') window.switchScreen(app.screen);
        } catch (e2) { /* 忽略 */ }
    }

    function trimText(v, max) {
        var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
        if (max && s.length > max) s = s.slice(0, max).replace(/[，。！？,.!?;；：:\s]+$/, '') + '…';
        return s;
    }

    function show(opts) {
        opts = opts || {};
        var appKey = String(opts.app || '').toLowerCase();
        var app = APPS[appKey];
        if (!app) return null;
        if (!isEnabled(appKey)) return null;
        var lead = trimText(opts.lead, 28);
        var body = trimText(opts.body != null ? opts.body : opts.text, 90);
        if (!body && !lead) return null;
        var now = Date.now();
        var dedupeKey = opts.dedupeKey ? String(opts.dedupeKey) : '';
        if (dedupeKey) {
            if (recentDedupe[dedupeKey] && now - recentDedupe[dedupeKey] < 4000) return null;
            recentDedupe[dedupeKey] = now;
            // 顺手清掉过期键，避免无限增长
            Object.keys(recentDedupe).forEach(function (k) {
                if (now - recentDedupe[k] > 60000) delete recentDedupe[k];
            });
        }
        var layer = ensureLayer();
        if (!layer) return null;

        var card = document.createElement('div');
        card.className = 'miesn-card';
        card.setAttribute('data-app', appKey);
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');

        var icon = document.createElement('img');
        icon.className = 'miesn-icon';
        icon.alt = '';
        icon.draggable = false;
        var src = iconFor(app.iconId);
        if (src) icon.src = src; else icon.classList.add('miesn-empty');
        card.appendChild(icon);

        var main = document.createElement('div');
        main.className = 'miesn-main';
        var head = document.createElement('div');
        head.className = 'miesn-head';
        var appName = document.createElement('span');
        appName.className = 'miesn-app';
        appName.textContent = trimText(opts.appName || app.name, 20);
        var time = document.createElement('span');
        time.className = 'miesn-time';
        time.textContent = opts.time || '现在';
        head.appendChild(appName);
        head.appendChild(time);
        main.appendChild(head);

        var msg = document.createElement('div');
        msg.className = 'miesn-msg';
        if (lead) {
            var leadEl = document.createElement('span');
            leadEl.className = 'miesn-lead';
            leadEl.textContent = lead;
            msg.appendChild(leadEl);
            if (body) msg.appendChild(document.createTextNode(body.charAt(0) === ' ' || /^[，。！？,.!?：:；;]/.test(body) ? '' : ' '));
        }
        var bodyEl = document.createElement('span');
        bodyEl.className = 'miesn-body';
        bodyEl.textContent = body;
        msg.appendChild(bodyEl);
        main.appendChild(msg);
        card.appendChild(main);

        // 新通知放最上面；超过 3 条收起最旧的
        while (activeCards.length >= MAX_VISIBLE) dismissCard(activeCards[activeCards.length - 1]);
        layer.insertBefore(card, layer.firstChild);
        activeCards.unshift(card);

        var timer = null;
        var scheduleDismiss = function (ms) {
            try { clearTimeout(timer); } catch (e) { /* 忽略 */ }
            timer = setTimeout(function () { dismissCard(card); }, ms);
            card.__miesnTimer = timer;
        };
        scheduleDismiss(Math.max(1200, Number(opts.duration) || DEFAULT_DURATION));

        // 手势：上滑收起；点击进对应 App；拖动后不触发点击
        var startY = 0, startX = 0, dragging = false, moved = false;
        card.addEventListener('pointerdown', function (e) {
            if (e.button && e.button !== 0) return;
            dragging = true; moved = false; startY = e.clientY; startX = e.clientX;
            card.style.transition = 'none';
            try { clearTimeout(timer); } catch (err) { /* 忽略 */ }
            try { card.setPointerCapture(e.pointerId); } catch (err2) { /* 忽略 */ }
        });
        card.addEventListener('pointermove', function (e) {
            if (!dragging) return;
            var dy = e.clientY - startY, dx = e.clientX - startX;
            if (Math.abs(dy) < 4 && Math.abs(dx) < 4) return;
            moved = true;
            if (dy < 0) {
                card.style.transform = 'translate3d(0,' + dy + 'px,0)';
                card.style.opacity = String(Math.max(0.15, 1 + dy / 130));
            } else {
                card.style.transform = 'translate3d(0,' + Math.min(dy * 0.32, 16) + 'px,0)';
            }
        });
        var endDrag = function (e) {
            if (!dragging) return;
            dragging = false;
            var dy = e && typeof e.clientY === 'number' ? e.clientY - startY : 0;
            if (e && e.type !== 'pointercancel' && dy < -30) { dismissCard(card); return; }
            card.style.transition = 'transform .3s cubic-bezier(.2,.9,.25,1),opacity .3s';
            card.style.transform = '';
            card.style.opacity = '';
            scheduleDismiss(moved ? 2600 : 3600);
        };
        card.addEventListener('pointerup', endDrag);
        card.addEventListener('pointercancel', endDrag);
        card.addEventListener('click', function () {
            if (moved) { moved = false; return; }
            dismissCard(card);
            try { if (typeof opts.onClick === 'function') opts.onClick(); else openApp(appKey); } catch (e) { /* 忽略 */ }
        });
        card.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                card.click();
            }
        });
        return card;
    }

    // 设置开关：模块加载时就监听（设置页每次重渲染也不丢）
    document.addEventListener('change', function (e) {
        var input = e.target && e.target.closest ? e.target.closest('[data-social-notify-app]') : null;
        if (!input) return;
        var key = input.getAttribute('data-social-notify-app');
        if (key && APPS[key]) setEnabled(key, !!input.checked);
    });

    // 防止设置模板重渲染后开关状态没同步
    var syncObserver = null;
    function watchSettings() {
        if (syncObserver || typeof MutationObserver === 'undefined') return;
        var host = document.getElementById('customize-form');
        if (!host) return;
        syncObserver = new MutationObserver(function () { syncSettingsUI(); });
        syncObserver.observe(host, { childList: true, subtree: true });
    }
    // 模块加载即注入样式：设置页展开前，开关行样式就已就位
    ensureStyle();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { syncSettingsUI(); watchSettings(); });
    } else {
        syncSettingsUI();
        watchSettings();
    }

    window.MieSocialNotify = {
        version: '20261226icon2',
        APPS: APPS,
        APP_ORDER: APP_ORDER,
        getSettings: getSettings,
        isEnabled: isEnabled,
        setEnabled: setEnabled,
        show: show,
        dismissAll: dismissAll,
        syncSettingsUI: syncSettingsUI
    };
})();