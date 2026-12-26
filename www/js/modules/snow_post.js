/* ============================================================
   A 模式 · 圣诞雪景（Snow Post / little-toys）
   组件本体：js/lib/snow-post/snow.js（MIT，见 snow-post/LICENSE、NOTICE）
   开关：桌宠设置里的「圣诞雪景」展开面板，开关存 localStorage.homePetX.snow，参数存 homePetX.snowOpt，默认关
   互斥：开雪景会自动关掉「输入框上方的小螃蟹」，反之亦然

   功能：聊天区下雪、输入框积雪；横搓滚雪球、抛向对方头像；叠三颗成雪人；
   输入框旁两个按钮：堆/拆雪人、放烟花。本地扔中头像后角色会回扔，
   自己堆好雪人后角色会在旁边再堆一只，放金色烟花后角色会补粉色合放。
   ============================================================ */
(function () {
    'use strict';

    let snow = null;
    let timers = new Set();

    function cfg() {
        try { return (window.APetX && typeof window.APetX.cfg === 'function') ? window.APetX.cfg() : null; } catch (e) { return null; }
    }

    function enabled() {
        const c = cfg();
        return !!(c && c.snow === true && c.crab === false);
    }

    function snowOpt() {
        const c = cfg();
        const o = (c && c.snowOpt && typeof c.snowOpt === 'object') ? c.snowOpt : {};
        return {
            amount: o.amount, speed: o.speed, wind: o.wind, thick: o.thick, ballMax: o.ballMax,
        };
    }

    function chatVisible() {
        const app = document.getElementById('a-app');
        const room = document.getElementById('chat-room-screen');
        return !!(app && app.classList.contains('on') && room && room.classList.contains('active'));
    }

    function clearTimers() {
        timers.forEach(function (id) { clearTimeout(id); });
        timers.clear();
    }

    function later(fn, ms) {
        const id = setTimeout(function () {
            timers.delete(id);
            if (!snow || !enabled() || !chatVisible()) return;
            try { fn(); } catch (e) { /* ignore */ }
        }, ms);
        timers.add(id);
    }

    function hitAvatar(el) {
        if (!el || !el.classList) return;
        try {
            el.classList.remove('snow-hit');
            void el.offsetWidth;
            el.classList.add('snow-hit');
            const id = setTimeout(function () {
                timers.delete(id);
                try { el.classList.remove('snow-hit'); } catch (e) { /* ignore */ }
            }, 620);
            timers.add(id);
        } catch (e) { /* ignore */ }
    }

    function clearAvatarHits() {
        document.querySelectorAll('#a-app .a-avatar.snow-hit').forEach(function (el) {
            try { el.classList.remove('snow-hit'); } catch (e) { /* ignore */ }
        });
    }

    function ensureSky() {
        const app = document.getElementById('a-app');
        if (!app || app.querySelector(':scope > .a-snow-sky')) return;
        const d = document.createElement('div');
        d.className = 'a-snow-sky';
        d.setAttribute('aria-hidden', 'true');
        const log = app.querySelector('#a-log');
        if (log && log.parentNode === app) app.insertBefore(d, log);
        else app.insertBefore(d, app.firstChild);
    }

    function ensureButtons() {
        const app = document.getElementById('a-app');
        const row = app && app.querySelector('.a-ctlrow');
        if (!row || document.getElementById('a-snow-fire')) return;
        const plus = row.querySelector('#a-plus');
        if (!plus) return;
        plus.insertAdjacentHTML('afterend',
            '<button class="a-ctl a-snow-btn" id="a-snow-build" title="堆雪人 / 拆开" aria-label="堆雪人或拆开">'
            + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
            + '<circle cx="12" cy="16" r="6"/><circle cx="12" cy="6" r="4"/>'
            + '<path d="M7 15L2 11m15 4 5-4M8 10h8m-4 5h.1m-.1 3h.1"/></svg></button>'
            + '<button class="a-ctl a-snow-btn a-snow-fire" id="a-snow-fire" title="放烟花" aria-label="放烟花">'
            + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
            + '<path d="M10 2v4m0 8v4M2 10h4m8 0h4M4.4 4.4l2.8 2.8m5.6 5.6 1.6 1.6M4.4 15.6l2.8-2.8m5.6-5.6 2.8-2.8M19 14v8m-4-4h8"/></svg></button>'
        );
        const build = document.getElementById('a-snow-build');
        const fire = document.getElementById('a-snow-fire');
        if (build) build.addEventListener('click', function (e) {
            e.preventDefault();
            if (!snow) sync();
            if (snow) snow.toggle();
        });
        if (fire) fire.addEventListener('click', function (e) {
            e.preventDefault();
            if (!snow) sync();
            if (snow) snow.fire('gold');
        });
    }

    function destroy() {
        clearTimers();
        clearAvatarHits();
        if (snow) {
            try { snow.destroy(); } catch (e) { /* ignore */ }
            snow = null;
        }
    }

    function mount() {
        const app = document.getElementById('a-app');
        const composer = app && app.querySelector('.a-composer');
        if (!app || !composer || !window.SnowPost || !app.classList.contains('on')) return;
        try {
            snow = window.SnowPost({
                root: app,
                ledge: composer,
                options: snowOpt(),
                target: '#a-log .a-row:not(.me):not(.sys) .a-avatar:not(.ghost)',
                replyTarget: '#a-log .a-row.me .a-avatar:not(.ghost)',
                skyTop: function () {
                    const log = document.getElementById('a-log');
                    const a = app.getBoundingClientRect();
                    if (!log) return 0;
                    const r = log.getBoundingClientRect();
                    return Math.max(0, r.bottom - a.top + 5);
                },
                onBuild: function () {
                    // 自己堆好雪人后，角色在旁边也堆一只
                    later(function () { if (snow && snow.hasLocal && !snow.hasGuest) snow.receive('snowman'); }, 640);
                },
                onImpact: function (el, incoming) {
                    if (!incoming) hitAvatar(el);
                },
                onEvent: function (action) {
                    if (action === 'snowball') {
                        // 砸中角色头像后，角色回扔一颗
                        later(function () { if (snow) snow.receive('snowball'); }, 560);
                    } else if (action === 'firework') {
                        // 自己先放金色，角色随后补粉色合放
                        later(function () { if (snow) snow.receive('firework'); }, 3880);
                    }
                },
            });
        } catch (e) {
            console.warn('[SnowPost] mount failed', e);
            snow = null;
        }
    }

    function sync() {
        ensureSky();
        ensureButtons();
        const app = document.getElementById('a-app');
        const on = enabled();
        const show = !!(on && app && chatVisible());
        try { document.body.classList.toggle('a-snow-on', show); } catch (e) { /* ignore */ }
        if (!show) {
            destroy();
            return;
        }
        if (!snow) mount();
        else {
            try { if (typeof snow.setOptions === 'function') snow.setOptions(snowOpt()); } catch (e) { /* ignore */ }
            try { snow.refresh(); } catch (e) { /* ignore */ }
        }
    }

    function resetForChat() {
        clearTimers();
        if (snow) {
            try { snow.reset(); } catch (e) { /* ignore */ }
        }
    }

    function boot() {
        ensureSky();
        ensureButtons();
        sync();
    }

    window.SnowPostA = {
        boot, sync, resetForChat, isEnabled: enabled,
        get snow() { return snow; },
    };
})();