/* wake-slider.js — 原生 JS 移植 React Bits「Wake Slider」(https://reactbits.dev/micro/wake-slider)
 * 用于 Claude 模式（A 模式）「角色设置」里的滑杆：
 *   - 无旋钮：一排细胶囊条，已填充部分点亮；拖动速度越快，把手周围「尾浪」抬得越高
 *   - 纯 DOM/CSS（只改十几根细条的高度），无 Canvas/WebGL/模糊，比玻璃滑杆轻很多
 *   - 底层仍是原来的 input[type=range]（透明覆盖），原生拖动/键盘/步进/现有事件监听全部照旧
 * 只接管 body.a-mode 下 #chat-settings-screen 里的滑杆；其它模式仍由 liquidglass-range.js 管。
 * API：window.WakeSlider = { refresh, scan }
 */
(function () {
    'use strict';

    // 官方参数默认值
    var BARS_MAX = 32, GAP = 3;
    var HEIGHT = 28, REST = 7;
    var SENSITIVITY = 1, REACH = 6, SKEW = 0.6, GLIDE = 0.3, SMOOTHING = 100;
    var SETTLE = 9.23, FULL_SPEED = 320, MIN_REACH = 1.5, FLAT = 0.002;

    var attached = new WeakMap(); // input -> record
    var records = [];

    function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
    function smoothstep(s) { return s * s * (3 - 2 * s); }
    function toPct(v, min, max) { return max > min ? ((v - min) / (max - min)) * 100 : 0; }

    // 二阶弹簧（半隐式欧拉，子步 1/240s，稳定不炸）
    function springTo(s, target, omega, zeta, dt) {
        var n = Math.max(1, Math.ceil(dt / (1 / 240)));
        var h = dt / n;
        for (var i = 0; i < n; i++) {
            var a = omega * omega * (target - s.x) - 2 * zeta * omega * s.v;
            s.v += a * h;
            s.x += s.v * h;
        }
        var settled = Math.abs(s.x - target) < 5e-4 * Math.max(1, Math.abs(target)) && Math.abs(s.v) < 5e-3;
        if (settled) { s.x = target; s.v = 0; }
        return !settled;
    }

    var REDUCE = false;
    try { REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }

    function ensureStyle() {
        if (document.getElementById('wake-slider-style')) return;
        var css = document.createElement('style');
        css.id = 'wake-slider-style';
        css.textContent = [
            '[data-wk-host]{position:relative;display:inline-flex;align-items:center;min-width:0;vertical-align:middle;-webkit-tap-highlight-color:transparent;touch-action:pan-y;}',
            '[data-wk-host]>.wk-track{position:relative;display:flex;align-items:center;gap:' + GAP + 'px;width:100%;height:' + HEIGHT + 'px;user-select:none;-webkit-user-select:none;}',
            '[data-wk-host]>.wk-track>.wk-bar{flex:1 1 0;min-width:0;height:' + REST + 'px;border-radius:9999px;background:var(--wk-track,rgba(24,28,42,.16));box-shadow:inset 0 0 0 1px rgba(128,128,128,.06);transition:background-color .12s ease;will-change:height;}',
            '[data-wk-host]>.wk-track>.wk-bar[data-on="true"]{background:var(--wk-fill,#1b1c22);}',
            '[data-wk-host][data-wk-instant]>.wk-track>.wk-bar{transition-duration:0ms;}',
            '#chat-settings-screen [data-wk-host]>input[type="range"]{position:absolute;left:0;top:0;width:100%;height:100%;min-height:0;margin:0;padding:0;border:0;opacity:0;cursor:pointer;background:transparent;-webkit-appearance:none;appearance:none;touch-action:pan-y;display:block;}',
            '#chat-settings-screen [data-wk-host]>input[type="range"]:focus-visible~.wk-track{outline:1px solid rgba(24,28,42,.32);outline-offset:4px;border-radius:6px;}',
            'body.dark [data-wk-host],body[data-theme="dark"] [data-wk-host],[data-theme="dark"] [data-wk-host]{--wk-fill:#f4f5f8;--wk-track:rgba(255,255,255,.18);}'
        ].join('');
        document.head.appendChild(css);
    }

    function accelOn() {
        return document.body && document.body.classList.contains('a-mode') &&
            !!(document.getElementById('chat-settings-screen'));
    }

    function insideScope(input) {
        return !!(input && input.closest && input.closest('#chat-settings-screen'));
    }

    function barCount(w) {
        // 细条宽度约 4px、间距 3px：按实际宽度决定条数（152px ≈ 22 根），最多 32 根
        return clamp(Math.floor((w + GAP) / 7), 16, BARS_MAX);
    }

    function buildBars(rec, n) {
        var track = rec.track;
        if (rec.bars && rec.bars.length === n) return;
        track.innerHTML = '';
        var bars = [];
        for (var i = 0; i < n; i++) {
            var b = document.createElement('i');
            b.className = 'wk-bar';
            track.appendChild(b);
            bars.push(b);
        }
        rec.bars = bars;
        rec.litState = [];
        rec.lastAmp = 0;
        rec.forcePaint = true;
    }

    function readValue(input) {
        var min = parseFloat(input.min), max = parseFloat(input.max), v = parseFloat(input.value);
        if (!isFinite(min)) min = 0; if (!isFinite(max)) max = 100; if (!isFinite(v)) v = min;
        return { min: min, max: max, v: v, pct: toPct(v, min, max) };
    }

    function paint(rec, force) {
        var bars = rec.bars, n = bars.length;
        if (!n) return;
        var pct = REDUCE ? rec.targetPct : rec.head.x;
        var h = (pct / 100) * n - 0.5;
        var v = REDUCE ? 0 : rec.speed.x;
        var amp = smoothstep(clamp((Math.abs(v) * SENSITIVITY) / FULL_SPEED, 0, 1));
        var dir = (v < 0 ? -1 : 1);
        var r = MIN_REACH + (REACH - MIN_REACH) * amp;
        var behind = r * (1 + SKEW);
        var ahead = r * (1 - 0.5 * SKEW);
        var lit = Math.round(h + 0.5) - 1;
        var flat = !force && amp < FLAT && rec.lastAmp < FLAT;
        var peak = HEIGHT - REST;
        for (var i = 0; i < n; i++) {
            var el = bars[i];
            var on = i <= lit;
            if (rec.litState[i] !== on) { rec.litState[i] = on; el.dataset.on = on ? 'true' : 'false'; }
            if (flat) continue;
            var d = i - h;
            var R = (d * dir < 0) ? behind : ahead;
            var lift = 0;
            if (Math.abs(d) < R) {
                var c = Math.cos((Math.PI * d) / (2 * R));
                lift = amp * c * c;
            }
            el.style.height = (REST + lift * peak).toFixed(2) + 'px';
        }
        rec.lastAmp = amp;
    }

    function schedule(rec) {
        if (rec.raf) return;
        rec.raf = requestAnimationFrame(function (t) { tick(rec, t); });
        // 兜底：某些 WebView / 后台节流环境下 rAF 可能不回调，用定时器接着走，松手后照样能落定
        if (rec.guard) clearTimeout(rec.guard);
        rec.guard = setTimeout(function () {
            if (!rec.raf) return;
            cancelAnimationFrame(rec.raf);
            rec.raf = 0;
            tick(rec, performance.now());
        }, 24);
    }

    function tick(rec, now) {
        rec.raf = 0;
        if (rec.guard) { clearTimeout(rec.guard); rec.guard = 0; }
        if (!rec.host.isConnected || !rec.visible()) { rec.last = 0; return; }
        var dt = rec.last ? Math.min((now - rec.last) / 1000, 1 / 30) : 1 / 60;
        rec.last = now;
        var w0 = SETTLE / Math.max(GLIDE, 0.01);
        var wv = 2000 / Math.max(1, SMOOTHING);
        var moving = springTo(rec.head, rec.targetPct, w0, 1, dt);
        springTo(rec.speed, rec.head.v, wv, 1.25, dt);
        var ampNow = clamp((Math.abs(rec.speed.x) * SENSITIVITY) / FULL_SPEED, 0, 1);
        var stillMoving = moving || ampNow > FLAT || rec.lastAmp > FLAT || Math.abs(rec.speed.x) > 0.5;
        paint(rec, false);
        if (stillMoving) {
            schedule(rec);
        } else {
            // 彻底落定：把高度收回静息值再停，静止时零开销
            for (var i = 0; i < rec.bars.length; i++) rec.bars[i].style.height = REST + 'px';
            rec.lastAmp = 0;
            rec.head.x = rec.targetPct; rec.head.v = 0;
            rec.speed.x = 0; rec.speed.v = 0;
            rec.last = 0;
        }
    }

    function wake(rec) {
        if (rec.raf) return;
        if (!rec.host.isConnected || !rec.visible()) return;
        if (REDUCE) {
            rec.head.x = rec.targetPct; rec.head.v = 0; rec.speed.x = 0; rec.speed.v = 0;
            paint(rec, true);
            return;
        }
        schedule(rec);
    }

    function syncFromInput(rec) {
        var s = readValue(rec.input);
        rec.min = s.min; rec.max = s.max;
        rec.targetPct = s.pct;
        rec.lastSeenVal = s.v;
        if (!rec.started) {
            rec.started = true;
            rec.head.x = s.pct; rec.head.v = 0;
        }
        if (REDUCE) { rec.head.x = s.pct; rec.speed.x = 0; paint(rec, true); return; }
        wake(rec);
    }

    function attach(input) {
        if (!input || input.tagName !== 'INPUT' || input.type !== 'range') return;
        if (attached.has(input)) return;
        if (!accelOn() || !insideScope(input)) return;
        var rect = input.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 8) return; // 折叠/隐藏的先不接管
        ensureStyle();

        var parent = input.parentNode;
        if (!parent) return;
        var host = document.createElement('wk-slider'); // 不用 span/div：a_mode.css 对 .kkt-item-control 里的 span/div 有 !important 重置
        host.setAttribute('data-wk-host', '');
        var cs = getComputedStyle(input);
        host.style.flex = cs.flex && cs.flex !== 'none' ? cs.flex : '1 1 auto';
        if (rect.width) host.style.width = rect.width + 'px';
        host.style.minWidth = '80px';

        var track = document.createElement('em'); // 同上：避开 span/div 重置
        track.className = 'wk-track';
        track.setAttribute('aria-hidden', 'true');
        host.appendChild(track);

        parent.insertBefore(host, input);
        host.appendChild(input); // 原 input 搬进 host（透明覆盖，事件不动）

        var rec = {
            input: input, host: host, track: track,
            bars: null, litState: [], head: { x: 0, v: 0 }, speed: { x: 0, v: 0 },
            targetPct: 0, min: 0, max: 100, raf: 0, last: 0, lastAmp: 0, lastPaintedAmp: 0,
            forcePaint: true, started: false,
            visible: function () { return host.isConnected && host.getClientRects().length > 0 && host.offsetWidth > 0; }
        };
        attached.set(input, rec);
        host.__wk = rec;
        records.push(rec);

        var w = rect.width || host.offsetWidth || 150;
        buildBars(rec, barCount(w));
        rec.started = true;
        var s = readValue(input);
        rec.min = s.min; rec.max = s.max; rec.targetPct = s.pct; rec.lastSeenVal = s.v;
        rec.head.x = s.pct;
        paint(rec, true);

        input.addEventListener('input', function () { syncFromInput(rec); });
        input.addEventListener('change', function () { syncFromInput(rec); });
        input.addEventListener('pointerdown', function () { host.removeAttribute('data-wk-instant'); syncFromInput(rec); });

        if (window.ResizeObserver) {
            try {
                rec.ro = new ResizeObserver(function () {
                    var nw = host.offsetWidth;
                    if (!nw) return;
                    var n = barCount(nw);
                    if (n !== (rec.bars ? rec.bars.length : 0)) {
                        buildBars(rec, n);
                        rec.head.x = rec.targetPct;
                        paint(rec, true);
                    }
                });
                rec.ro.observe(host);
            } catch (e) { }
        }
    }

    function detach(rec) {
        if (rec.raf) { cancelAnimationFrame(rec.raf); rec.raf = 0; }
        if (rec.guard) { clearTimeout(rec.guard); rec.guard = 0; }
        if (rec.ro) { try { rec.ro.disconnect(); } catch (e) { } }
        var input = rec.input, host = rec.host;
        if (host.parentNode) host.parentNode.insertBefore(input, host);
        host.remove();
        attached.delete(input);
        var i = records.indexOf(rec);
        if (i >= 0) records.splice(i, 1);
    }

    function scan() {
        if (!accelOn()) {
            // 离开 Claude 模式：把滑杆还原成普通 input
            records.slice().forEach(detach);
            return;
        }
        var root = document.getElementById('chat-settings-screen');
        if (!root) return;
        var list = root.querySelectorAll('input[type="range"]');
        for (var i = 0; i < list.length; i++) {
            var el = list[i];
            if (!attached.has(el)) { attach(el); continue; }
            // 已接管：把程序改的值（切换角色/重置默认）也同步过来
            var rec = attached.get(el);
            var cur = parseFloat(el.value);
            if (isFinite(cur) && Math.abs(cur - (rec.lastSeenVal != null ? rec.lastSeenVal : NaN)) > 1e-9) {
                rec.lastSeenVal = cur;
                syncFromInput(rec);
            }
        }
    }

    // 记录每次 input 的值，scan 时用来判断「外部程序改了值」
    function hookStart() {
        ensureStyle();
        document.addEventListener('input', function (e) {
            var rec = e.target && attached.get(e.target);
            if (rec) { rec.lastSeenVal = parseFloat(e.target.value); }
        }, true);
        document.addEventListener('change', function (e) {
            var rec = e.target && attached.get(e.target);
            if (rec) { rec.lastSeenVal = parseFloat(e.target.value); }
        }, true);
        if (window.MutationObserver) {
            var obsOpts = { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] };
            function settingsVisible() {
                var scr = document.getElementById('chat-settings-screen');
                return !!(scr && scr.classList.contains('active') && accelOn());
            }
            wakeMo = new MutationObserver(function () {
                if (!settingsVisible() || scanQueued) return;
                scanQueued = true;
                requestAnimationFrame(function () {
                    scanQueued = false;
                    if (wakeMo) { try { wakeMo.disconnect(); } catch (e) { } }
                    try { scan(); } catch (e) { }
                    if (wakeMo) { try { wakeMo.observe(wakeRoot, obsOpts); } catch (e) { } }
                });
            });
            wakeRoot = document.getElementById('chat-settings-screen') || document.body;
            wakeMo.observe(wakeRoot, obsOpts);
        }
        // 轻量兜底：只在设置页可见时每 800ms 同步一次（程序改值 / 折叠展开）
        setInterval(function () {
            var scr = document.getElementById('chat-settings-screen');
            if (scr && scr.classList.contains('active') && document.body.classList.contains('a-mode')) scan();
        }, 800);
    }
    var scanQueued = false;
    var wakeMo = null;
    var wakeRoot = null;

    function init() {
        hookStart();
        scan();
        // 程序在设置打开后可能直接赋值：外部可主动调 refresh
        window.WakeSlider = { refresh: scan, scan: scan };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();