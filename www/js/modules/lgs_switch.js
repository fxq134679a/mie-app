/* 液态玻璃开关 · 逐帧弹簧驱动（照官方 glass/physics.ts 的 stepSpring 复刻）
   位置弹簧 omega 15 / zeta 0.7（knobBounce 0.3），拖动时 omega 40 / zeta 1；
   按压弹簧 omega 16 / zeta 0.6；越轨（|pos - target| > 0.08）时按压目标为 1，所以旋钮会鼓成透镜。
   状态落回原来的 checkbox，change 事件照旧抛给业务代码。 */
(function () {
    var SEL = '.lgs-switch';
    var KNOB_BOUNCE = 0.3;          // 官方 knobBounce
    var POS_OMEGA = 15, DRAG_OMEGA = 40;
    var PRESS = { omega: 16, zeta: 0.6 };
    var FLICK = { speed: 0.11, window: 80 };

    function saturate(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

    /* 与官方 stepSpring 完全一致的阻尼弹簧积分 */
    function stepSpring(s, target, omega, zeta, dt) {
        var d = s.x - target;
        if (zeta > 0.9995) {
            var b0 = s.v + omega * d;
            var e0 = Math.exp(-omega * dt);
            s.x = target + (d + b0 * dt) * e0;
            s.v = (s.v - omega * b0 * dt) * e0;
        } else {
            var wd = omega * Math.sqrt(1 - zeta * zeta);
            var b = (s.v + zeta * omega * d) / wd;
            var e = Math.exp(-zeta * omega * dt);
            var cos = Math.cos(wd * dt), sin = Math.sin(wd * dt);
            var x = (d * cos + b * sin) * e;
            s.x = target + x;
            s.v = e * wd * (b * cos - d * sin) - zeta * omega * x;
        }
        var settled = Math.abs(s.x - target) < 5e-4 * Math.max(1, Math.abs(target)) && Math.abs(s.v) < 0.005;
        if (settled) { s.x = target; s.v = 0; }
        return !settled;
    }

    /* 几何：轨道宽、旋钮静止尺寸、行程（与 CSS 同比例，避免读未注册的自定义属性） */
    function geometry(track) {
        var h = track.clientHeight || 28;
        var w = track.clientWidth || 64;
        var pad = h * (2.4 / 28);
        var kh = h - pad * 2;
        var kw = kh * 1.595;
        return { travel: Math.max(1, w - kw - pad * 2) };
    }

    function apply(el, st) {
        el.style.setProperty('--lgs-pos', st.pos.x.toFixed(4));
        el.style.setProperty('--lgs-press', st.press.x.toFixed(4));
        el.style.setProperty('--lgs-fill', saturate(st.pos.x).toFixed(4));
    }

    function frame(el, ts) {
        var st = el._lgs;
        if (!st) return;
        var dt = st.last ? Math.min(0.033, Math.max(0.001, (ts - st.last) / 1000)) : 1 / 60;
        st.last = ts;

        var target = st.dragPos !== null ? st.dragPos : (st.input.checked ? 1 : 0);
        var travelling = st.dragPos === null && Math.abs(st.pos.x - target) > 0.08;

        var moving = st.dragPos !== null
            ? stepSpring(st.pos, target, DRAG_OMEGA, 1, dt)
            : stepSpring(st.pos, target, POS_OMEGA, 1 - KNOB_BOUNCE, dt);
        var pressing = stepSpring(st.press, (st.pressed || travelling) ? 1 : 0, PRESS.omega, PRESS.zeta, dt);

        apply(el, st);

        if (moving || pressing) {
            st.raf = requestAnimationFrame(function (t) { frame(el, t); });
        } else {
            st.raf = 0;
            st.last = 0;
        }
    }

    function wake(el) {
        var st = el._lgs;
        if (!st || st.raf) return;
        st.raf = requestAnimationFrame(function (t) { frame(el, t); });
    }

    function stateOf(el) {
        if (el._lgs) return el._lgs;
        var input = el.querySelector('input');
        var track = el.querySelector('.lgs-track');
        if (!input || !track) return null;
        el._lgs = {
            el: el, input: input, track: track,
            pos: { x: input.checked ? 1 : 0, v: 0 },
            press: { x: 0, v: 0 },
            pressed: false,
            dragPos: null,
            drag: null,
            raf: 0,
            last: 0
        };
        apply(el, el._lgs);
        return el._lgs;
    }

    function toggle(st, next) {
        if (next === st.input.checked) return;
        st.input.checked = next;
        st.input.dispatchEvent(new Event('input', { bubbles: true }));
        st.input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function bind(el) {
        if (el._lgsBound) return;
        var st = stateOf(el);
        if (!st) return;
        el._lgsBound = true;

        // 键盘 / 外部触发的切换：把弹簧叫醒
        el.addEventListener('change', function () { wake(el); }, true);

        // 代码里直接 input.checked = true（不回 change 事件）时也要让旋钮跟过去，否则会出现
        // "已经开着、旋钮还停在左边"的半截状态
        try {
            var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked');
            Object.defineProperty(st.input, 'checked', {
                configurable: true,
                get: function () { return d.get.call(this); },
                set: function (v) { d.set.call(this, v); wake(el); }
            });
        } catch (err) {}

        // 鼠标/触摸的 click 会再让原生 label 激活翻一次（跟我们的 pointerup 打架 → 抖两下）。
        // 捕获阶段掐掉它；键盘触发（detail === 0）放行，无需我们自己处理。
        el.addEventListener('click', function (e) {
            if (e.detail !== 0) e.preventDefault();
        }, true);

        el.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 || e.isPrimary === false) return;
            if (st.input.disabled) return;
            e.preventDefault();                     // 自己接管开合，别再让原生 click 翻一次
            st.pressed = true;
            st.drag = {
                id: e.pointerId,
                startX: e.clientX,
                startPos: st.input.checked ? 1 : 0,
                moved: false,
                trail: [{ x: e.clientX, t: e.timeStamp }]
            };
            try { el.setPointerCapture(e.pointerId); } catch (err) {}
            // 这里故意不 focus()：程序化 focus 在 Chromium 里会被判成 focus-visible，
            // 点一下就在轨道外面亮一圈灰框，看着像"这个开关跟别的不一样"。
            wake(el);
        });

        el.addEventListener('pointermove', function (e) {
            var d = st.drag;
            if (!d || e.pointerId !== d.id) return;
            d.trail.push({ x: e.clientX, t: e.timeStamp });
            while (d.trail.length > 2 && e.timeStamp - d.trail[0].t > FLICK.window) d.trail.shift();

            var dx = e.clientX - d.startX;
            if (!d.moved && Math.abs(dx) < 3) return;
            d.moved = true;
            st.dragPos = saturate(d.startPos + dx / (geometry(st.track).travel));
            wake(el);
        });

        function end(e) {
            st.pressed = false;
            var d = st.drag;
            st.drag = null;
            if (!d) { wake(el); return; }
            if (e && e.type === 'pointercancel') {
                st.dragPos = null;
                wake(el);
                return;
            }
            var first = d.trail[0] || { x: d.startX, t: e ? e.timeStamp : 0 };
            var span = (e ? e.timeStamp : 0) - first.t;
            var speed = span > 0 && span <= FLICK.window * 2 ? ((e ? e.clientX : d.startX) - first.x) / span : 0;
            var next = !d.moved
                ? !st.input.checked
                : (Math.abs(speed) >= FLICK.speed ? speed > 0 : (st.dragPos === null ? 0 : st.dragPos) > 0.5);
            st.dragPos = null;
            toggle(st, next);
            wake(el);
        }

        el.addEventListener('pointerup', end);
        el.addEventListener('pointercancel', end);
    }

    function initAll(root) {
        (root || document).querySelectorAll(SEL).forEach(bind);
    }

    initAll(document);

    // 设置页是后注入的：只对新增节点里出现的开关做接入，别在聊天滚动时反复全量扫描
    new MutationObserver(function (muts) {
        var found = false;
        for (var i = 0; i < muts.length && !found; i++) {
            var added = muts[i].addedNodes;
            for (var j = 0; j < added.length; j++) {
                var n = added[j];
                if (n.nodeType !== 1) continue;
                if ((n.matches && n.matches(SEL)) || (n.querySelector && n.querySelector(SEL))) { found = true; break; }
            }
        }
        if (found) initAll(document);
    }).observe(document.body, { childList: true, subtree: true });

    window.LGSSwitch = { init: initAll };
})();
