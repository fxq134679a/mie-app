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

    /* 状态图标自定义 CSS：独立 <style>，textContent 写入避免闭合标签逃逸 */
    var ICONS_STYLE_ID = 'sim-icons-css';
    function setIconsCss(css) {
        var st = document.getElementById(ICONS_STYLE_ID);
        if (!st) {
            st = document.createElement('style');
            st.id = ICONS_STYLE_ID;
            (document.head || document.body).appendChild(st);
        }
        st.textContent = css || '';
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
