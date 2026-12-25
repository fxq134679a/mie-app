/* liquidglass-range.js — vanilla port of liquidglass.onemorethink.dev RangeSlider
 * 用官方 WebGL2 runtime（LGRuntime）+ 官方 physics 参数渲染：
 *   - 细轨道 + 黑色填充（fillEnd 由 value 驱动）
 *   - 静止：白色玻璃 pill；按下：官方 press spring 放大 → clear glass 折射 + 高光
 *   - 拖动：速度驱动 squash & stretch + motion smoothing
 * 需要 LGRuntime 先加载。WebGL2 不可用时退回原 CSS 外观（rgba 填充 + 白旋钮）。
 */
(function () {
    'use strict';
    var R = window.LGRuntime;
    if (!R || !R.getGlassRuntime) return;

    var SKIP = '.mpp-seek, .sp-progress, .af-range, #temperature-slider, .mmb-range, .ad-bt-range, .lgr-skip';
    var TRACK = 32, LENS = { w: 245, h: 120 }, REST = { w: 132, h: 68 };
    var PRESS_LEAD = 22, MARGIN = { x: 80, top: 80, bottom: 220 };
    var trackHeights = { sm: 8, md: 12, lg: 18, xl: 26 };
    // sliderOptics（官方 physics.ts）
    var OPT = {
        refraction: 37, restRefraction: 6, bevelWidth: 62, cornerRadius: 126,
        magnification: 0, dispersion: 0.12, blurCenter: 0.35, blurEdge: 2.2,
        frostBlur: 4, rimIntensity: 0.55, topReflection: 0.3, innerShading: 0.1,
        causticStrength: 0.08, shadowOpacity: 0.12, shadowSoftness: 34, shadowOffset: 22
    };
    var PRESS = { omega: 16, zeta: 0.6 };
    var VALUE_OMEGA = 30;
    var css = document.getElementById('liquidglass-range-style');
    if (!css) {
        css = document.createElement('style');
        css.id = 'liquidglass-range-style';
        css.textContent =
            '[data-lgr-host]{position:relative;display:inline-flex;align-items:center;-webkit-tap-highlight-color:transparent;touch-action:pan-y;}' +
            '[data-lgr-host]>canvas{position:absolute;left:0;top:0;pointer-events:none;}' +
            '[data-lgr-host]>input[type=range]{position:absolute;left:0;top:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer;}' +
            '[data-lgr-host][data-lgr-fallback]{display:block;}' +
            '[data-lgr-host][data-lgr-fallback]>canvas{display:none;}' +
            '[data-lgr-host][data-lgr-fallback]>input[type=range]{position:relative;left:auto;top:auto;width:100%;height:24px;opacity:1;}';
        document.head.appendChild(css);
    }

    function saturate(v) { return Math.max(0, Math.min(1, v)); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function stepSpring(s, target, omega, zeta, dt) {
        var d = s.x - target;
        if (zeta > 0.9995) {
            var b = s.v + omega * d, e = Math.exp(-omega * dt);
            s.x = target + (d + b * dt) * e; s.v = (s.v - omega * b * dt) * e;
        } else {
            var wd = omega * Math.sqrt(1 - zeta * zeta);
            var b2 = (s.v + zeta * omega * d) / wd, e2 = Math.exp(-zeta * omega * dt);
            var co = Math.cos(wd * dt), si = Math.sin(wd * dt);
            var x = (d * co + b2 * si) * e2;
            s.x = target + x; s.v = e2 * wd * (b2 * co - d * si) - zeta * omega * x;
        }
        var settled = Math.abs(s.x - target) < 5e-4 * Math.max(1, Math.abs(target)) && Math.abs(s.v) < 0.005;
        if (settled) { s.x = target; s.v = 0; }
        return !settled;
    }
    function pressedLens(press, frostAtRest) {
        var p = Math.max(-0.12, Math.min(1.15, press));
        var pc = saturate(press);
        var hx = lerp(REST.w / 2, LENS.w / 2, p);
        var hy = lerp(REST.h / 2, LENS.h / 2, p);
        var frost = frostAtRest * (1 - pc);
        var clear = 1 - frost;
        return {
            hx: hx, hy: hy,
            radius: Math.min(lerp(REST.h / 2, OPT.cornerRadius, pc), Math.min(hx, hy) - 1),
            bevel: Math.max(lerp(REST.h * 0.42, OPT.bevelWidth, pc), 2),
            refract: lerp(OPT.restRefraction, OPT.refraction, pc) * lerp(0.06, 1, clear),
            mag: OPT.magnification * pc,
            disp: OPT.dispersion * clear,
            blurCenter: lerp(OPT.blurCenter, OPT.frostBlur, frost),
            blurEdge: lerp(OPT.blurEdge, OPT.frostBlur, frost),
            frost: frost,
            rim: OPT.rimIntensity * lerp(0.04, 1, clear),
            caustic: OPT.causticStrength * clear,
            inner: OPT.innerShading * clear,
            topRefl: OPT.topReflection * clear,
            shadowOpacity: OPT.shadowOpacity * lerp(0.55, 1, pc) * clear,
            shadowSoftness: OPT.shadowSoftness * lerp(0.6, 1, pc),
            shadowOffset: OPT.shadowOffset * lerp(0.5, 1, pc)
        };
    }
    function roundRect(ctx, x, y, w, h, r) {
        var rr = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, Math.max(w, 0), Math.max(h, 0), rr);
        else ctx.rect(x, y, Math.max(w, 0), Math.max(h, 0));
    }
    function drawTrack(ctx, o) {
        var x = o.x, y = o.y, length = o.length, h = o.height;
        roundRect(ctx, x, y - h / 2, length, h, h / 2);
        ctx.fillStyle = o.track; ctx.fill();
        if (o.fillEnd <= x) return;
        var end = Math.max(x + h, o.fillEnd);
        roundRect(ctx, x, y - h / 2, end - x, h, h / 2);
        ctx.fillStyle = o.accent; ctx.fill();
    }

    var runtime = null, attached = new WeakSet();

    var THUMB_W = 42;   // 与 liquidglass_range.css 里的旋钮宽度一致

    /* 把当前值同步成 --lg-fill（CSS 回退外观用；canvas 接管时也顺手对齐）
       之前只在 attach 时写一次，拖动/程序改值后 CSS 填充条不跟着走，
       填充和旋钮就会错位 —— 每台设备都可能有这个「偏移」 */
    function syncFill(el) {
        if (!el || el.type !== 'range') return;
        var mn = parseFloat(el.min), mx = parseFloat(el.max), v = parseFloat(el.value);
        if (!isFinite(mn)) mn = 0; if (!isFinite(mx)) mx = 100; if (!isFinite(v)) v = mn;
        var t = mx > mn ? saturate((v - mn) / (mx - mn)) : 0;
        var w = el.clientWidth || 0;
        var pct;
        if (w > THUMB_W) {
            // 原生旋钮只在「轨道宽 - 旋钮宽」这段里滑动，填充要按旋钮中心算，
            // 否则起点/终点会各差半个旋钮，看起来就是「条子偏移」
            pct = ((THUMB_W / 2 + t * (w - THUMB_W)) / w) * 100;
        } else {
            pct = t * 100;
        }
        el.style.setProperty('--lg-fill', pct.toFixed(2) + '%');
    }

    function attach(input) {
        if (!input || input.tagName !== 'INPUT' || input.type !== 'range') return;
        if (input.matches && input.matches(SKIP)) return;
        // Claude 模式「角色设置」里的滑杆改用 Wake Slider 细条样式，不再套 WebGL 玻璃滑杆
        if (document.body && document.body.classList.contains('a-mode') && input.closest && input.closest('#chat-settings-screen')) return;
        if (attached.has(input)) return;
        var parent = input.parentNode;
        if (!parent) return;
        // 隐藏屏幕里的滑块先不接管（面积=0 会让画布错位），等显示时再扫
        var rect = input.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 8) return;

        var min = parseFloat(input.min), max = parseFloat(input.max);
        if (!isFinite(min)) min = 0; if (!isFinite(max)) max = 100;
        var iv = parseFloat(input.value); if (!isFinite(iv)) iv = min;
        syncFill(input);
        var unit = trackHeights.md / TRACK;
        var color = '#000000'; // 用户要求：黑色填充，不用官方蓝

        var host = document.createElement('span');
        host.setAttribute('data-lgr-host', '');
        // 继承原 input 的宽度，否则 input 变 absolute 后 host 塌成 0
        var origWidth = input.style.width;
        if (origWidth) host.style.width = origWidth;
        else host.style.width = '100%';
        var areaH = REST.h * unit + 8; // 33.5 —— 官方 SliderTrack 高度
        host.style.height = areaH + 'px';
        parent.insertBefore(host, input);
        host.appendChild(input);
        attached.add(input);

        var canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        host.insertBefore(canvas, input);

        var anim = {
            value: { x: max > min ? (parseFloat(input.value) - min) / (max - min) : 0, v: 0 },
            press: { x: 0, v: 0 }, stretch: 0, pressed: false
        };
        var areaW = 0, view = null;

        function fraction() { return max > min ? saturate((parseFloat(input.value) - min) / (max - min)) : 0; }

        var spec = function () {
            var rect = host.getBoundingClientRect();
            var w = Math.max(1, Math.round(rect.width || input.offsetWidth || 120));
            areaW = w;
            return {
                width: w + MARGIN.x * 2 * unit,
                height: (MARGIN.top + MARGIN.bottom) * unit,
                unit: unit,
                cursorLight: true,
                step: function (dt, reduced) {
                    if (reduced) {
                        anim.value = { x: fraction(), v: 0 };
                        anim.press = { x: anim.pressed ? 1 : 0, v: 0 };
                        anim.stretch = 0;
                        return false;
                    }
                    var moving = stepSpring(anim.value, fraction(), VALUE_OMEGA, 1, dt);
                    var speed = anim.value.v * (w / unit);
                    var stretch = Math.max(-0.04, Math.min(0.04, speed * 3e-5 * 3));
                    anim.stretch += (stretch - anim.stretch) * Math.min(1, dt * 18);
                    var pressing = stepSpring(anim.press, anim.pressed ? 1 : 0, PRESS.omega, PRESS.zeta, dt);
                    return moving || pressing || Math.abs(anim.stretch) > 1e-4;
                },
                draw: function (bg, fg, tokens) {
                    var s = anim;
                    var lens = pressedLens(s.press.x, 1);
                    var pc = saturate(s.press.x);
                    var inset = lens.hx * (1 - 0.44 * pc);
                    var length = Math.max(areaW / unit, 1);
                    var gx = Math.min(length - inset, Math.max(inset, s.value.x * length - PRESS_LEAD * pc));
                    var y = MARGIN.top;
                    // 轨道用 CSS px（官方 drawTrack 注释）
                    drawTrack(bg, {
                        x: MARGIN.x * unit, y: y * unit, length: areaW, height: TRACK * unit,
                        fillEnd: (MARGIN.x + s.value.x * length) * unit, track: tokens.track, accent: color
                    });
                    // lens 用设计单位
                    return {
                        x: MARGIN.x + gx, y: y, hx: lens.hx, hy: lens.hy,
                        radius: lens.radius, bevel: lens.bevel, refract: lens.refract,
                        mag: lens.mag, disp: lens.disp, blurCenter: lens.blurCenter, blurEdge: lens.blurEdge,
                        frost: lens.frost, rim: lens.rim, caustic: lens.caustic, inner: lens.inner,
                        topRefl: lens.topRefl, shadowOpacity: lens.shadowOpacity,
                        shadowSoftness: lens.shadowSoftness, shadowOffset: lens.shadowOffset,
                        stretchX: 1 + Math.abs(s.stretch), stretchY: 1 - Math.abs(s.stretch) * 0.45,
                        shiftX: s.stretch * -60,
                        frostCenter: '#ffffff', frostEdge: '#e9ebef'
                    };
                }
            };
        };

        // 官方 runtime 的 getGlassRuntime() 是异步的（WebGL2 初始化）
        var pending = runtime || R.getGlassRuntime();
        Promise.resolve(pending).then(function (rt) {
            if (!rt || typeof rt.createView !== 'function') throw new Error('runtime unavailable');
            runtime = rt;
            // createView 本身也返回 Promise
            return Promise.resolve(rt.createView(canvas, spec));
        }).then(function (handle) {
            if (!handle) throw new Error('view unavailable');
            view = handle;
            layout();
            view.invalidate();
        }).catch(function (e) {
            host.setAttribute('data-lgr-fallback', '');
            window.__lgrLastError = String(e && e.stack || e);
        });

        function layout() {
            var w = areaW || host.offsetWidth || 120;
            var areaH = REST.h * unit + 8;
            canvas.style.width = (w + MARGIN.x * 2 * unit) + 'px';
            canvas.style.height = ((MARGIN.top + MARGIN.bottom) * unit) + 'px';
            canvas.style.left = (-MARGIN.x * unit) + 'px';
            canvas.style.top = (areaH / 2 - MARGIN.top * unit) + 'px';
        }
        layout();
        window.addEventListener('resize', layout);

        input.addEventListener('pointerdown', function () { anim.pressed = true; });
        window.addEventListener('pointerup', function () { if (anim.pressed) { anim.pressed = false; } });
        window.addEventListener('pointercancel', function () { anim.pressed = false; });
        input.addEventListener('input', function () { syncFill(input); if (view) view.invalidate(); });
        input.addEventListener('change', function () { syncFill(input); if (view) view.invalidate(); });
        if (view) view.invalidate();
    }

    function scan(root) {
        var scope = root && root.querySelectorAll ? root : document;
        var list = scope.querySelectorAll('input[type="range"]');
        for (var i = 0; i < list.length; i++) {
            syncFill(list[i]);   // 被 SKIP 的滑杆（如 #temperature-slider）也要填充跟着值走
            attach(list[i]);
        }
        if (root && root.tagName === 'INPUT') { syncFill(root); attach(root); }
    }

    function init() {
        scan(document);
        // 任何滑杆（含被跳过的）改值时都刷新填充百分比
        document.addEventListener('input', function (e) { syncFill(e.target); }, true);
        document.addEventListener('change', function (e) { syncFill(e.target); }, true);
        if (window.MutationObserver) {
            var mo = new MutationObserver(function (records) {
                for (var i = 0; i < records.length; i++) {
                    var nodes = records[i].addedNodes;
                    for (var j = 0; j < nodes.length; j++) {
                        var n = nodes[j];
                        if (n.nodeType !== 1) continue;
                        if (n.tagName === 'INPUT' && n.type === 'range') attach(n);
                        if (n.querySelectorAll) scan(n);
                    }
                }
            });
            mo.observe(document.documentElement, { childList: true, subtree: true });
        }
        setInterval(function () { scan(document); }, 1200);
        window.LiquidGlassRange = {
            refresh: function () { scan(document); },
            attach: attach,
            // 兼容 CSS fallback：给原生 input 写填充百分比
            fill: function (el) {
                if (!el || el.type !== 'range') return;
                var mn = parseFloat(el.min), mx = parseFloat(el.max), v = parseFloat(el.value);
                if (!isFinite(mn)) mn = 0; if (!isFinite(mx)) mx = 100; if (!isFinite(v)) v = mn;
                var pct = mx > mn ? saturate((v - mn) / (mx - mn)) * 100 : 0;
                el.style.setProperty('--lg-fill', pct.toFixed(2) + '%');
            }
        };
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
