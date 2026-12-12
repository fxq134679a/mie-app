/* ============================================================
   模拟手机：把整个 APP 包进一个模拟手机外框（刘海屏 + 圆角边框）
   开关入口：美化 App → 界面与外观 → 模拟手机（存 db.simPhoneEnabled）
   样式见 css/modules/sim_phone.css
   仅 PHONE 模式生效；A / C 模式自动还原全屏
   ============================================================ */
(function () {
    'use strict';

    var clockTimer = null;

    var STATUS_ICONS =
        /* 信号：4 根圆角递增柱 */'<svg viewBox="0 0 20 14" aria-hidden="true"><rect x="0" y="9.5" width="3.4" height="4.5" rx="1.3"></rect><rect x="4.9" y="6.3" width="3.4" height="7.7" rx="1.3"></rect><rect x="9.8" y="3.2" width="3.4" height="10.8" rx="1.3"></rect><rect x="14.7" y="0.5" width="3.4" height="13.5" rx="1.3"></rect></svg>' +
        /* WiFi：三层圆弧扇形 */'<svg viewBox="0 0 18 14" aria-hidden="true"><path d="M1.6 5.2 A 10.8 10.8 0 0 1 16.4 5.2" style="fill:none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"></path><path d="M4.5 8.4 A 6.4 6.4 0 0 1 13.5 8.4" style="fill:none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"></path><path d="M7.3 11.3 A 2.5 2.5 0 0 1 10.7 11.3" style="fill:none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"></path></svg>' +
        /* 电池：HTML 结构（.battery-icon 外壳 / .battery-level 填充 / .battery-text 数字），供自定义 CSS 命中 */'<span id="status-bar-battery" class="status-bar-battery sim-batt-body"><span class="battery-icon"><span class="battery-level"></span><span class="battery-text sim-batt-num">100</span></span></span>';

    function ensureStatusBar() {
        var bar = document.getElementById('sim-status-bar');
        if (bar) return bar;
        bar = document.createElement('div');
        bar.id = 'sim-status-bar';
        bar.className = 'sim-status-bar status-bar-dark';
        /* 挂用户自定义 CSS 期待的选择器：#status-bar / #status-bar-time / #status-bar-battery */
        bar.innerHTML = '<div id="status-bar" class="status-bar-dark"><span id="status-bar-time" class="sim-status-time"></span><span class="sim-status-icons">' + STATUS_ICONS + '</span></div>';
        document.body.appendChild(bar);
        return bar;
    }

    function updateClock() {
        var el = document.querySelector('.sim-status-time');
        if (!el) return;
        var d = new Date();
        el.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }

    /* 电量消耗：开启后从 100% 起，每 5 分钟掉 20%；≤40% 时电池变红；刷新重置 */
    var battLevel = 100;
    var battTimer = null;

    function renderBattery() {
        var icons = document.querySelector('.sim-status-icons');
        if (!icons || !icons.querySelector) return;
        var drain = false;
        try {
            drain = !!(db && db.simPhoneBatteryDrain === true)
                && !!db.simPhoneEnabled && !(db.uiMode === 'a' || db.uiMode === 'c');
        } catch (e) { /* ignore */ }
        var lvl = drain ? battLevel : 100;
        var num = icons.querySelector('.sim-batt-num');
        if (num) num.textContent = String(lvl);
        if (icons.classList && icons.classList.toggle) {
            icons.classList.toggle('sim-batt-low', drain && lvl <= 40 && lvl > 0);
        }
    }

    function startBattTimer() {
        if (battTimer) return;
        battTimer = setInterval(function () {
            if (battLevel > 0) { battLevel -= 20; renderBattery(); }
        }, 5 * 60 * 1000);
    }

    function stopBattTimer() {
        if (battTimer) { clearInterval(battTimer); battTimer = null; }
    }

    /* 状态图标自定义 CSS：独立 <style>，textContent 写入避免闭合标签逃逸。
       注意：这段 CSS 由用户上传，必须只作用于状态栏（#sim-status-bar）。
       否则用户随手写的 * { font-family: ... } / body { ... } 会泄漏到整个 App，
       把「默认字体」也一起改掉（字体设置看着是默认，实际全页变样）。 */
    var ICONS_STYLE_ID = 'sim-icons-css';
    var STATUS_SCOPE = '#sim-status-bar';

    /* 给一条选择器加状态栏作用域：html/body/:root 映射到状态栏自身，其余挂在其下 */
    function scopeSelector(sel) {
        var s = sel.trim();
        if (!s) return '';
        if (/^(:root|html|body)$/i.test(s)) return STATUS_SCOPE;
        if (s.indexOf(STATUS_SCOPE) === 0) return s;
        return STATUS_SCOPE + ' ' + s;
    }

    /* 逐层给用户 CSS 加作用域；@font-face / @keyframes 原样保留，@media 等递归处理 */
    function scopeStatusCss(css) {
        var out = '';
        var i = 0;
        var len = css.length;
        while (i < len) {
            var sel = '';
            while (i < len && css[i] !== '{') {
                if (css[i] === '/' && css[i + 1] === '*') {
                    var ce = css.indexOf('*/', i + 2);
                    ce = ce === -1 ? len : ce + 2;
                    sel += css.slice(i, ce);
                    i = ce;
                    continue;
                }
                sel += css[i];
                i++;
            }
            if (i >= len) break; /* 结尾的残片（多半是注释）直接丢 */
            i++; /* 跳过 '{' */
            var depth = 1;
            var body = '';
            while (i < len && depth > 0) {
                var ch = css[i];
                if (ch === '/' && css[i + 1] === '*') {
                    var ce2 = css.indexOf('*/', i + 2);
                    ce2 = ce2 === -1 ? len : ce2 + 2;
                    body += css.slice(i, ce2);
                    i = ce2;
                    continue;
                }
                if (ch === '"' || ch === "'") {
                    var q = ch;
                    var j = i + 1;
                    while (j < len && css[j] !== q) { if (css[j] === '\\') j++; j++; }
                    body += css.slice(i, Math.min(j + 1, len));
                    i = j + 1;
                    continue;
                }
                if (ch === '{') depth++;
                else if (ch === '}') { depth--; if (depth === 0) { i++; break; } }
                body += ch;
                i++;
            }
            var selClean = sel.replace(/\/\*[\s\S]*?\*\//g, '').trim();
            if (!selClean) continue;
            if (selClean.charAt(0) === '@') {
                if (/^@(media|supports|layer|container|document)\b/i.test(selClean)) {
                    out += selClean + '{' + scopeStatusCss(body) + '}';
                }
                /* @import 之类会引入外部样式，直接丢弃；@font-face / @keyframes 保留 */
                else if (/^@(font-face|keyframes|-webkit-keyframes|property|page)\b/i.test(selClean)) {
                    out += selClean + '{' + body + '}';
                }
                continue;
            }
            var scoped = selClean.split(',').map(scopeSelector).filter(Boolean).join(', ');
            if (scoped) out += scoped + '{' + body + '}';
        }
        return out;
    }

    function setIconsCss(css) {
        var st = document.getElementById(ICONS_STYLE_ID);
        if (!st) {
            st = document.createElement('style');
            st.id = ICONS_STYLE_ID;
            (document.head || document.body).appendChild(st);
        }
        try {
            st.textContent = css ? scopeStatusCss(css) : '';
        } catch (e) {
            st.textContent = '';
        }
    }

    function applySimPhone() {
        var on = false;
        try {
            on = !!(typeof db !== 'undefined' && db && db.simPhoneEnabled)
                && !(db.uiMode === 'a' || db.uiMode === 'c');
        } catch (e) { /* ignore */ }
        document.body.classList.toggle('sim-phone-on', on);

        var root = document.documentElement;
        try {
            root.style.setProperty('--sim-outside-bg', (db && db.simPhoneOutsideBg) || '#dcdce1');
            root.style.setProperty('--sim-frame-color', (db && db.simPhoneFrameColor) || '#17171b');
        } catch (e) { /* ignore */ }

        var bar = ensureStatusBar();
        try {
            bar.classList.toggle('no-time', db.simPhoneShowTime === false);
            bar.classList.toggle('no-icons', db.simPhoneShowIcons === false);
        } catch (e) { /* ignore */ }

        setIconsCss((db && db.simPhoneIconsCss) || '');
        updateClock();
        renderBattery();
        var drainOn = false;
        try { drainOn = on && db.simPhoneBatteryDrain === true; } catch (e) { /* ignore */ }
        if (drainOn) startBattTimer(); else stopBattTimer();
        if (!clockTimer) clockTimer = setInterval(updateClock, 30000);
    }

    window.applySimPhone = applySimPhone;
    window.SimPhoneUI = {
        setIconsCss: setIconsCss,
        toggleExpand: function () {
            var cfg = document.getElementById('sim-phone-cfg');
            var arrow = document.getElementById('sim-phone-expand-arrow');
            if (!cfg) return;
            var open = cfg.style.display !== 'none';
            cfg.style.display = open ? 'none' : 'flex';
            if (arrow) arrow.style.transform = open ? 'rotate(0deg)' : 'rotate(90deg)';
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applySimPhone);
    } else {
        applySimPhone();
    }
})();
