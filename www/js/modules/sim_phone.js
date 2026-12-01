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
        /* 电池：实心胶囊 + 白色百分比数字 + 右侧凸头（低电量整体变红） */'<svg viewBox="0 0 30 14" aria-hidden="true"><rect class="sim-batt-body" x="0.5" y="0.5" width="24.5" height="13" rx="4.5"></rect><rect class="sim-batt-tip" x="26" y="4.7" width="1.9" height="4.6" rx="0.95"></rect><text class="sim-batt-num" x="12.7" y="10.6" text-anchor="middle">100</text></svg>';

    function ensureStatusBar() {
        var bar = document.getElementById('sim-status-bar');
        if (bar) return bar;
        bar = document.createElement('div');
        bar.id = 'sim-status-bar';
        bar.className = 'sim-status-bar';
        bar.innerHTML = '<span class="sim-status-time"></span><span class="sim-status-icons">' + STATUS_ICONS + '</span>';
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

        updateClock();
        renderBattery();
        var drainOn = false;
        try { drainOn = on && db.simPhoneBatteryDrain === true; } catch (e) { /* ignore */ }
        if (drainOn) startBattTimer(); else stopBattTimer();
        if (!clockTimer) clockTimer = setInterval(updateClock, 30000);
    }

    window.applySimPhone = applySimPhone;
    window.SimPhoneUI = {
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
