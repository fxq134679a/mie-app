// --- iOS 液态玻璃进度条（聊天页右侧 · 不明液体）---
// 默认完全隐藏；从屏幕右边缘向左滑滑入，反方向滑出。
// 液态玻璃材质配方对齐 liquid-glass-ui（85% 白 tint / 3px frost / 胶囊圆角 / 双层柔影）。
// 液体本体移植 React Bits「Slosh Gauge」(https://reactbits.dev/micro/slosh-gauge)：
//   弹簧阻尼液位 + WebGL2 波浪液面（倾斜/回弹/荡漾，2D 画布兜底）+ 刻度分度线 + 百分比读数。
// 条身加粗，内部显示百分比，右侧有 5 大格（每格 5 小格）分度线；液面随进度涨跌晃荡落定。
// 进度 ≥100 时条身轻抖；此时点击 → 平滑放大到屏幕中央 + 背景高斯模糊，
// 上下快速滑动/拖拽搅拌（给液体注入能量），达到次数/距离后爆发：
// 粒子喷射 + 进度归零 + 缩回右侧隐藏 + 模糊取消，并给角色发一条「释放完成」回执触发回复。
// API：window.GlassBar = { set, show, hide, sync, onReply, buildPromptSection }

(function () {
    const BAR_ID = 'glass-progress-bar';
    const EDGE_ZONE = 28;      // 右边缘触发区宽度
    const TRIGGER = 40;        // 触发滑动的最小横移
    const BURST_STROKES = 6;   // 爆发需要的滑动次数
    const BURST_DIST = 1800;   // 或累计滑动距离（px）

    // 液体晃动参数（对齐 Slosh Gauge 默认：viscosity .35 / tilt .3 / splash .2）
    const VISCOSITY = .35;
    const TILT = .3;
    const SPLASH = .2;
    const H = 1 / 120;         // 物理子步长
    const DT_MAX = .05;
    const REST_POS = .05;
    const REST_VEL = 2;
    const IDLE_MS = 45;        // 静止时低频荡漾（约 22fps），省电

    // 分度线：5 大格，每大格 5 小格 → 25 等分，24 条线
    const TICK_MAJORS = 5;
    const TICK_SUBS = 5;

    const LIQUID_INK = { top: [255, 255, 255], bot: [233, 235, 242] };        // 常规白液
    const MILK_INK = { top: [255, 255, 255], bot: [244, 239, 228] };          // 临界乳白

    let expanded = false;
    let reduceMotion = false;
    try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

    function activeHost() {
        return document.body.classList.contains('a-mode')
            ? document.getElementById('a-app')
            : document.getElementById('chat-room-screen');
    }

    // ==================== WebGL2 液面着色器（移植 Slosh Gauge） ====================
    const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

    const FRAG = `#version 300 es
precision highp float;
uniform vec2 size;
uniform vec3 inkTop;
uniform vec3 inkBot;
uniform vec4 wave;
uniform float time;
out vec4 color;

void main() {
  vec2 uv = gl_FragCoord.xy / size;
  float y = (uv.y - wave.x) * size.y / size.x;
  float x = uv.x * 3.141593;
  float lean = wave.y;
  float kick = wave.z;
  float swell = wave.w;
  float primary = cos(x);
  float second = cos(2.0 * x);
  float third = cos(3.0 * x);
  float roll = sin(time * 1.7 + 1.1) * primary + 0.57 * sin(time * 2.43) * second;
  float drift = 0.27 * cos(time * 3.11 + 0.4) * third;
  float crest = lean * primary + kick * second + swell * (roll + drift);
  float back = 0.52 * lean * primary - kick * third - swell * (roll - drift);
  float front = crest + 0.16 * lean * third;
  float aa = max(fwidth(y - front), 1.0 / size.x) * 0.55;
  float body = smoothstep(-aa, aa, front - y);
  float ripple = smoothstep(-aa, aa, back - y);
  float alpha = mix(0.42 * ripple, 1.0, body);
  if (wave.x <= 0.0 || wave.x >= 1.0) alpha = wave.x;
  vec3 ink = mix(inkBot, inkTop, clamp(uv.y / max(wave.x, 0.001), 0.0, 1.0));
  color = vec4(ink * alpha, alpha);
}`;

    function createGL(canvas) {
        let gl = null;
        try { gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false, alpha: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
        if (!gl) return null;
        const compile = (type, src) => {
            const sh = gl.createShader(type);
            if (!sh) return null;
            gl.shaderSource(sh, src);
            gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
            return sh;
        };
        const vs = compile(gl.VERTEX_SHADER, VERT);
        const fs = compile(gl.FRAGMENT_SHADER, FRAG);
        if (!vs || !fs) return null;
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.deleteShader(vs); gl.deleteShader(fs);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); return null; }
        gl.useProgram(prog);
        return {
            gl, prog,
            uSize: gl.getUniformLocation(prog, 'size'),
            uTop: gl.getUniformLocation(prog, 'inkTop'),
            uBot: gl.getUniformLocation(prog, 'inkBot'),
            uWave: gl.getUniformLocation(prog, 'wave'),
            uTime: gl.getUniformLocation(prog, 'time')
        };
    }

    // ==================== 2D 画布兜底（无 WebGL2 时用同样的波形函数） ====================
    function draw2D(st, lean, kick, swell) {
        const ctx = st.ctx;
        if (!ctx) return;
        const w = st.w, h = st.h;
        ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        if (st.x <= 0.01) return;
        const ink = st.ink;
        if (st.x >= 99.99) {
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, `rgb(${ink.top.join(',')})`);
            g.addColorStop(1, `rgb(${ink.bot.join(',')})`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
            return;
        }
        const baseY = h * (1 - st.x / 100);
        const t = st.seconds;
        const N = 28;
        const sample = (isBack) => {
            const pts = [];
            for (let i = 0; i <= N; i++) {
                const u = i / N;
                const x = u * Math.PI;
                const primary = Math.cos(x), second = Math.cos(2 * x), third = Math.cos(3 * x);
                const roll = Math.sin(t * 1.7 + 1.1) * primary + 0.57 * Math.sin(t * 2.43) * second;
                const drift = 0.27 * Math.cos(t * 3.11 + 0.4) * third;
                let off;
                if (isBack) off = 0.52 * lean * primary - kick * third - swell * (roll - drift);
                else off = (lean * primary + kick * second + swell * (roll + drift)) + 0.16 * lean * third;
                pts.push([u * w, baseY - off * w]);
            }
            return pts;
        };
        const poly = (pts, fill) => {
            ctx.beginPath();
            ctx.moveTo(0, h);
            pts.forEach(p => ctx.lineTo(p[0], p[1]));
            ctx.lineTo(w, h);
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
        };
        poly(sample(true), `rgba(${ink.top.join(',')},.42)`);
        const g = ctx.createLinearGradient(0, baseY - 8, 0, h);
        g.addColorStop(0, `rgb(${ink.top.join(',')})`);
        g.addColorStop(1, `rgb(${ink.bot.join(',')})`);
        poly(sample(false), g);
    }

    // ==================== 刻度线 / 读数 ====================
    function rebuildTicks(bar) {
        const st = bar.__gpb;
        if (!st || !st.w || !st.h) return;
        const w = st.w, h = st.h;
        const inset = Math.max(3, Math.min(9, w * 0.10));
        const x2 = w - inset;
        const total = TICK_MAJORS * TICK_SUBS; // 25 等分
        const base = [], inner = [];
        for (let i = 1; i < total; i++) {
            const major = i % TICK_SUBS === 0;
            const y = (i * h / total).toFixed(2);
            const len = major ? Math.min(w * 0.30, 14) : Math.min(w * 0.16, 7);
            const x1 = (x2 - len).toFixed(2);
            const sw = major ? 1.5 : 1;
            base.push(`<line x1="${x1}" y1="${y}" x2="${x2.toFixed(2)}" y2="${y}" stroke="currentColor" stroke-linecap="round" stroke-width="${sw}" opacity="${major ? .55 : .26}"/>`);
            inner.push(`<line x1="${x1}" y1="${y}" x2="${x2.toFixed(2)}" y2="${y}" stroke="currentColor" stroke-linecap="round" stroke-width="${sw}" opacity="${major ? .72 : .34}"/>`);
        }
        const svg = (body) => `<svg width="100%" height="100%" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
        const lb = bar.querySelector('.gpb-ticks-base');
        const li = bar.querySelector('.gpb-ticks-in');
        if (lb) lb.innerHTML = svg(base.join(''));
        if (li) li.innerHTML = svg(inner.join(''));
    }

    function setReadout(bar, n) {
        const num = bar.querySelector('.gpb-num');
        const v = Math.round(clamp(Number(n) || 0, 0, 100));
        if (num && num.textContent !== String(v)) num.textContent = String(v);
        bar.setAttribute('aria-valuenow', String(v));
    }

    function applyColors(bar, milk) {
        const st = bar.__gpb;
        if (!st) return;
        const ink = milk ? MILK_INK : LIQUID_INK;
        if (st.ink && st.ink.top === ink.top && st.ink.bot === ink.bot) return;
        st.ink = ink;
        st.top = ink.top.map(c => c / 255);
        st.bot = ink.bot.map(c => c / 255);
        if (st.mode === 'webgl' && st.gl) {
            st.gl.uniform3f(st.uTop, st.top[0], st.top[1], st.top[2]);
            st.gl.uniform3f(st.uBot, st.bot[0], st.bot[1], st.bot[2]);
        }
    }

    // ==================== 尺寸 / 画布配置 ====================
    function configure(bar) {
        const st = bar.__gpb;
        if (!st) return;
        const w = bar.clientWidth, h = bar.clientHeight;
        if (!w || !h) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (st.w === w && st.h === h && st.dpr === dpr) return;
        st.w = w; st.h = h; st.dpr = dpr;
        const cv = st.canvas;
        if (cv) {
            cv.width = Math.max(1, Math.round(w * dpr));
            cv.height = Math.max(1, Math.round(h * dpr));
        }
        if (st.mode === 'webgl' && st.gl) {
            st.gl.viewport(0, 0, cv.width, cv.height);
            st.gl.uniform2f(st.uSize, cv.width, cv.height);
            applyColors(bar, bar.dataset.milk === '1');
        }
        rebuildTicks(bar);
        st.forcePaint = true;
        paint(bar);
    }

    function initLiquid(bar) {
        const canvas = bar.querySelector('.gpb-canvas');
        const st = {
            canvas,
            mode: 'none', gl: null, ctx: null,
            w: 0, h: 0, dpr: 1,
            x: 0, v: 0, slope: 0, rate: 0, curl: 0, curlRate: 0,
            L: 0, pull: .84, seconds: 0,
            churn: false, last: 0, lastY: null, lastInk: '',
            raf: 0, timer: 0, forcePaint: false,
            ink: null, top: [1, 1, 1], bot: [.91, .92, .95]
        };
        bar.__gpb = st;
        const glInfo = createGL(canvas);
        if (glInfo) {
            st.mode = 'webgl';
            Object.assign(st, glInfo);
        } else if (canvas) {
            st.mode = '2d';
            try { st.ctx = canvas.getContext('2d'); } catch (e) { st.ctx = null; }
        }
        applyColors(bar, bar.dataset.milk === '1');
        configure(bar);
        if (typeof ResizeObserver !== 'undefined') {
            try {
                const ro = new ResizeObserver(() => configure(bar));
                ro.observe(bar);
                st.ro = ro;
            } catch (e) { }
        }
    }

    // ==================== 物理 + 绘制 ====================
    function isLive(bar) {
        return !document.hidden && bar.isConnected && (bar.classList.contains('show') || expanded);
    }

    function paint(bar) {
        const st = bar.__gpb;
        if (!st || !st.w || !st.h) return;
        const y = st.h * (1 - st.x / 100);
        const edge = clamp(Math.min(y, st.h - y) / (0.22 * st.w), 0, 1);
        const moving = !reduceMotion && VISCOSITY > 0 && TILT > 0;
        const lean = moving ? edge * clamp(st.slope * 0.15, -0.22, 0.22) : 0;
        const kick = moving ? edge * clamp(st.curl * 0.24, -0.1, 0.1) : 0;
        const swell = moving ? edge * Math.min(0.055, TILT * 0.12) : 0;
        if (st.mode === 'webgl' && st.gl) {
            st.gl.uniform4f(st.uWave, st.x / 100, lean, kick, swell);
            st.gl.uniform1f(st.uTime, st.seconds);
            st.gl.drawArrays(st.gl.TRIANGLES, 0, 3);
        } else if (st.mode === '2d' && st.ctx) {
            draw2D(st, lean, kick, swell);
        }
        // 刻度线随液面分界换色：液体覆盖处用「液上墨色」，其余用「玻璃墨色」
        if (st.lastY === null || Math.abs(st.lastY - y) > 0.25) {
            st.lastY = y;
            bar.style.setProperty('--gpb-level', y.toFixed(2) + 'px');
        }
        // 百分比读数：液面盖住底部读数区 → 深色字（白液上）；否则跟随玻璃主题
        const liquidPx = st.h - y;
        const ink = liquidPx > Math.min(30, st.w * 0.50) ? 'var(--gpb-on-liquid)' : 'var(--gpb-on-glass)';
        if (ink !== st.lastInk) {
            st.lastInk = ink;
            bar.style.setProperty('--gpb-ink', ink);
        }
    }

    function isSettled(st) {
        return Math.abs(st.L - st.x) < REST_POS && Math.abs(st.v) < REST_VEL &&
            Math.abs(st.curlRate) < 0.05 && Math.abs(st.curl) < 0.004 &&
            Math.abs(st.rate) < 0.05 && Math.abs(st.slope) < 0.005;
    }

    function step(st, dt) {
        if (reduceMotion || VISCOSITY <= 0) {
            st.x = st.L; st.v = st.slope = st.rate = st.curl = st.curlRate = 0;
            return;
        }
        st.seconds += dt;
        const grip = st.churn;
        const frequency = (grip ? 44 : 23) - 13 * clamp(VISCOSITY, 0, 1);
        const k = frequency * frequency;
        const c = 2 * (grip ? 0.84 : 0.68) * frequency;
        const rest = SPLASH * 0.55;
        const n = Math.max(1, Math.ceil(dt / H));
        const h = dt / n;
        for (let i = 0; i < n; i++) {
            st.v += (k * (st.L - st.x) - c * st.v) * h;
            const force = Math.tanh(st.v / 190) * TILT;
            const tiltTarget = force * 3.2 * st.pull;
            const curlTarget = force * (2 * st.pull * st.pull - 1) * (0.9 + SPLASH);
            st.curlRate += (390 * (curlTarget - st.curl) - (10 + 8 * VISCOSITY) * st.curlRate) * h;
            st.curl += st.curlRate * h;
            st.rate += (192 * (tiltTarget - st.slope) - (6 + 8 * VISCOSITY) * st.rate) * h;
            st.slope += st.rate * h;
            st.x += st.v * h;
            if (st.x > 100) { st.x = 100; st.v = -st.v * rest; }
            else if (st.x < 0) { st.x = 0; st.v = -st.v * rest; }
        }
    }

    function tick(bar, now) {
        const st = bar.__gpb;
        if (!st) return;
        st.raf = 0; st.timer = 0;
        if (!isLive(bar)) { st.last = 0; return; }
        const dt = st.last ? Math.min((now - st.last) / 1000, DT_MAX) : H;
        st.last = now;
        step(st, dt);
        const settled = isSettled(st);
        if (settled) {
            st.x = st.L; st.v = st.slope = st.rate = st.curl = st.curlRate = 0;
        }
        paint(bar);
        if (!isLive(bar)) { st.last = 0; return; }
        // 落定后：液面在中间时保持低频微漾；在 0 / 100（无液面可晃）或减动效时停下省电
        if (settled && !st.churn) {
            if (reduceMotion || st.x <= 0 || st.x >= 100) { st.last = 0; return; }
            st.timer = setTimeout(() => { st.timer = 0; tick(bar, performance.now()); }, IDLE_MS);
        } else {
            st.raf = requestAnimationFrame(t => tick(bar, t));
        }
    }

    function wake(bar) {
        const st = bar && bar.__gpb;
        if (!st || !st.w) return;
        if (!isLive(bar)) { paint(bar); return; }
        if (reduceMotion || VISCOSITY <= 0) { paint(bar); return; }
        if (st.raf || st.timer) return;
        st.raf = requestAnimationFrame(t => tick(bar, t));
    }

    function park(bar) {
        const st = bar && bar.__gpb;
        if (!st) return;
        if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
        if (st.timer) { clearTimeout(st.timer); st.timer = 0; }
        st.last = 0;
    }

    // 给液体一记冲量（点按抖动 / 搅拌拖拽）
    function impulse(bar, dv) {
        const st = bar && bar.__gpb;
        if (!st || reduceMotion || VISCOSITY <= 0) return;
        st.v = clamp(st.v + dv, -160, 160);
        wake(bar);
    }

    function setLevel(bar, L) {
        const st = bar.__gpb;
        if (!st) return;
        st.L = clamp(L, 0, 100);
        setReadout(bar, st.L);
        if (reduceMotion || VISCOSITY <= 0 || !isLive(bar)) {
            // 没显示 / 减动效：直接落定，不跑动画
            st.x = st.L; st.v = st.slope = st.rate = st.curl = st.curlRate = 0;
            st.forcePaint = true;
            paint(bar);
            return;
        }
        wake(bar);
    }

    // ==================== 条身 DOM ====================
    function ensureBar() {
        const host = activeHost();
        if (!host) return null;
        let bar = document.getElementById(BAR_ID);
        if (bar && bar.parentElement !== host) {
            if (bar.__gpb) {
                park(bar);
                if (bar.__gpb.ro) { try { bar.__gpb.ro.disconnect(); } catch (e) { } }
            }
            bar.remove(); bar = null;
        }
        if (!bar) {
            bar = document.createElement('div');
            bar.id = BAR_ID;
            bar.className = 'gpb';
            bar.setAttribute('role', 'meter');
            bar.setAttribute('aria-valuemin', '0');
            bar.setAttribute('aria-valuemax', '100');
            bar.innerHTML =
                '<canvas class="gpb-canvas" aria-hidden="true"></canvas>' +
                '<div class="gpb-ticks gpb-ticks-base" aria-hidden="true"></div>' +
                '<div class="gpb-ticks gpb-ticks-in" aria-hidden="true"></div>' +
                '<span class="gpb-val" aria-hidden="true"><span class="gpb-num">0</span><span class="gpb-unit">%</span></span>';
            // 点按判定：用 pointer 起止算 tap（click 在抖动/滤镜下可能被吞）
            let tap = null;
            bar.addEventListener('pointerdown', (e) => { tap = { x: e.clientX, y: e.clientY, moved: false }; });
            bar.addEventListener('pointermove', (e) => {
                if (tap && (Math.abs(e.clientX - tap.x) > 6 || Math.abs(e.clientY - tap.y) > 6)) tap.moved = true;
            });
            bar.addEventListener('pointerup', () => {
                if (!tap) return;
                const wasTap = !tap.moved;
                tap = null;
                if (!wasTap || expanded) return; // 拖拽交给搅拌逻辑
                // 临界的液体点一下 → 放大到屏幕中央准备释放
                if (bar.classList.contains('trembling')) { expand(); return; }
                bar.classList.remove('jiggle');
                void bar.offsetWidth; // 重启抖动
                bar.classList.add('jiggle');
                setTimeout(() => bar.classList.remove('jiggle'), 560);
                impulse(bar, (Math.random() < .5 ? -1 : 1) * 22);
                splash(bar);
            });
            host.appendChild(bar);
            bindGestures(host);
            bindChurn(bar);
            initLiquid(bar);
        }
        return bar;
    }

    function currentChat() {
        if (typeof window === 'undefined' || !window.currentChatId) return null;
        if (typeof db === 'undefined' || !db.characters) return null;
        return db.characters.find(c => c.id === window.currentChatId) || null;
    }

    // raw 允许超过 100（过载蓄力）：显示封顶 100，tremble 幅度随 raw-100 增大
    function applyRaw(bar, pct, chat, save) {
        const raw = Math.max(0, Number(pct) || 0);
        const capped = Math.min(100, raw);
        const milk = raw >= 90;
        bar.classList.toggle('trembling', raw >= 100);
        bar.dataset.milk = milk ? '1' : '0'; // 临界乳白
        bar.style.setProperty('--gpb-amp', Math.min(1.6, .5 + (raw - 100) * .035).toFixed(2) + 'px');
        applyColors(bar, milk);
        setLevel(bar, capped);
        if (chat) {
            chat.glassProgress = raw;
            if (save !== false && typeof saveData === 'function') saveData();
        }
    }

    function set(pct, save) {
        const bar = ensureBar();
        if (!bar) return;
        applyRaw(bar, pct, currentChat(), save);
    }

    // 开关没打开时进度条不允许出现（默认隐藏不占空间）
    function enabled() {
        const chat = currentChat();
        return !!(chat && chat.liquidBarEnabled === true);
    }

    function show() {
        if (!enabled()) return;
        const bar = ensureBar();
        if (bar) {
            refreshTheme(bar);
            bar.style.visibility = '';   // 清掉 sync() 留下的行内隐藏
            bar.style.opacity = '';
            configure(bar);
            bar.classList.add('show');
            wake(bar);
        }
    }
    function hide() { const bar = ensureBar(); if (bar) { bar.classList.remove('show'); park(bar); } }

    // ---- 背景亮度检测：无壁纸看背景色，有壁纸则缩略图取平均亮度 ----
    const __gpbLumCache = {};
    function chatIsDark() {
        const el = activeHost();
        if (!el) return false;
        const cs = getComputedStyle(el);
        const m = (cs.backgroundColor || '').match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
        const transparent = /rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor);
        if (!transparent && m) {
            return (.299 * m[1] + .587 * m[2] + .114 * m[3]) < 120;
        }
        let url = '';
        try { url = (getComputedStyle(el, '::before').backgroundImage || '').match(/url\(["']?([^"']+)["']?\)/); } catch (e) { }
        url = url ? url[1] : '';
        if (!url || url === 'none') return false;
        if (__gpbLumCache[url] !== undefined) return __gpbLumCache[url] < 120;
        try {
            const img = new Image();
            img.onload = () => {
                try {
                    const cv = document.createElement('canvas');
                    cv.width = 8; cv.height = 8;
                    const cx = cv.getContext('2d');
                    cx.drawImage(img, 0, 0, 8, 8);
                    const d = cx.getImageData(0, 0, 8, 8).data;
                    let lum = 0;
                    for (let i = 0; i < d.length; i += 4) lum += .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
                    __gpbLumCache[url] = lum / (d.length / 4);
                    const bar = document.getElementById(BAR_ID);
                    if (bar) bar.classList.toggle('on-dark', __gpbLumCache[url] < 120);
                } catch (e) { /* 跨域画布，保持浅色 */ }
            };
            img.src = url;
        } catch (e) { /* 忽略 */ }
        return false;
    }

    function refreshTheme(bar) {
        bar.classList.toggle('on-dark', chatIsDark());
    }

    // 进聊天室时调用：同步该角色的进度，条保持隐藏（开关没开则连填充都不显示）
    function sync(chat) {
        const bar = ensureBar();
        if (!bar) return;
        collapseNow(); // 换会话时若还停在放大态，直接复位
        refreshTheme(bar);
        bar.classList.remove('show');
        park(bar);
        applyRaw(bar, chat && chat.glassProgress ? chat.glassProgress : 0, null, false);
        if (!chat || chat.liquidBarEnabled !== true) {
            bar.style.visibility = 'hidden';
            bar.style.opacity = '0';
        } else {
            bar.style.visibility = '';
            bar.style.opacity = '';
        }
    }

    // ---- 点击抖动：液体晃动 + 溅起小水花 ----
    function splash(bar) {
        const st = bar.__gpb;
        if (!st) return;
        const h = bar.clientHeight;
        const fh = (st.x / 100) * h;
        if (fh < 14) return; // 没液体就没水花
        for (let i = 0; i < 2; i++) {
            const d = document.createElement('span');
            d.className = 'gpb-drop';
            d.style.right = (4 + Math.random() * 10) + 'px';
            d.style.bottom = Math.max(4, fh - 10 - Math.random() * 8) + 'px';
            d.style.animationDelay = (i * 70) + 'ms';
            d.addEventListener('animationend', () => d.remove());
            bar.appendChild(d);
        }
    }

    // ---- 临界释放：放大到屏幕中央 + 背景高斯模糊 ----
    function expand() {
        const bar = ensureBar();
        if (!bar || expanded) return;
        const host = activeHost();
        if (!host) return;
        expanded = true;
        resetChurn();
        const veil = document.createElement('div');
        veil.className = 'gpb-veil';
        veil.addEventListener('click', () => collapse(false)); // 点空白处取消释放
        host.appendChild(veil);
        requestAnimationFrame(() => veil.classList.add('on'));
        bar.classList.add('expanded');
        wake(bar);
    }

    // burstDone=true 表示刚完成释放，缩回后顺带隐藏；veilDelay 让背景模糊多留一会儿给飞沫
    function collapse(burstDone, veilDelay) {
        const bar = document.getElementById(BAR_ID);
        if (bar) { bar.classList.remove('expanded', 'churn'); if (bar.__gpb) bar.__gpb.churn = false; }
        expanded = false;
        const host = activeHost();
        const veil = host ? host.querySelector('.gpb-veil') : null;
        if (veil) {
            const drop = () => {
                veil.classList.remove('on');
                setTimeout(() => veil.remove(), 420);
            };
            if (veilDelay) setTimeout(drop, veilDelay); else drop();
        }
        if (burstDone && bar) setTimeout(() => { bar.classList.remove('show'); park(bar); }, 350);
    }

    // 换会话/异常复位：立刻还原，不播动画
    function collapseNow() {
        const bar = document.getElementById(BAR_ID);
        if (bar) { bar.classList.remove('expanded', 'churn'); if (bar.__gpb) { bar.__gpb.churn = false; park(bar); } }
        expanded = false;
        const host = activeHost();
        if (host) host.querySelectorAll('.gpb-veil').forEach(v => v.remove());
        else document.querySelectorAll('.gpb-veil').forEach(v => v.remove());
    }

    // ---- 搅拌：上下快速滑动/拖拽，给液体注入能量，足够次数或距离后爆发（跨手势累计） ----
    const churn = { active: false, lastY: 0, dir: 0, dist: 0, strokes: 0, done: false };

    function resetChurn() { churn.active = false; churn.dir = 0; churn.dist = 0; churn.strokes = 0; churn.done = false; }

    function bindChurn(bar) {
        if (bar.dataset.churnBound) return;
        bar.dataset.churnBound = '1';
        bar.addEventListener('pointerdown', (e) => {
            if (!expanded || churn.done) return;
            churn.active = true;
            churn.lastY = e.clientY;
            try { bar.setPointerCapture(e.pointerId); } catch (err) { }
            bar.classList.add('churn');
            if (bar.__gpb) { bar.__gpb.churn = true; wake(bar); }
        });
        bar.addEventListener('pointermove', (e) => {
            if (!churn.active || churn.done) return;
            const dy = e.clientY - churn.lastY;
            churn.lastY = e.clientY;
            if (bar.__gpb && Math.abs(dy) > .5) {
                // 拖拽速度 → 液体冲量（上下搅动时液面大幅倾斜、翻涌）
                bar.__gpb.v = clamp(bar.__gpb.v + dy * 2.6, -150, 150);
                wake(bar);
            }
            churn.dist += Math.abs(dy);
            const d = dy > 2 ? 1 : (dy < -2 ? -1 : 0);
            if (d && churn.dir && d !== churn.dir) { churn.strokes++; splash(bar); }
            if (d) churn.dir = d;
            if (churn.strokes >= BURST_STROKES || churn.dist >= BURST_DIST) finishBurst(bar);
        });
        const up = () => {
            churn.active = false;
            bar.classList.remove('churn');
            if (bar.__gpb) bar.__gpb.churn = false;
        };
        bar.addEventListener('pointerup', up);
        bar.addEventListener('pointercancel', up);
    }

    function finishBurst(bar) {
        if (bar.dataset.bursting || churn.done) return;
        bar.dataset.bursting = '1';
        churn.done = true;
        bar.classList.remove('churn');
        if (bar.__gpb) bar.__gpb.churn = false;
        bar.classList.add('bursting');          // 液体本体涌动一下
        setTimeout(() => bar.classList.remove('bursting'), 600);
        burstSparks(bar);
        const chat = currentChat();
        applyRaw(bar, 0, chat, true);           // 进度归零
        if (chat) chat.liquidBurstPending = true; // 释放回执：下一轮带给角色
        if (typeof saveData === 'function') saveData();
        setTimeout(() => {
            delete bar.dataset.bursting;
            collapse(true, 600);                 // 缩回右侧并隐藏；模糊再留 600ms 让飞沫坠落
            // 触发角色回复：TA 从回执里知道刚刚发生了什么（按用户提示词理解）
            try {
                if (typeof getAiReply === 'function' && typeof currentChatId !== 'undefined' && currentChatId) {
                    setTimeout(() => getAiReply(currentChatId, (typeof currentChatType !== 'undefined' ? currentChatType : 'private')), 400);
                }
            } catch (e) { }
        }, 950);
    }

    // 爆发飞沫：浓稠液体（gooey 融合 + 重力下坠 + 大小分层 + 挂壁滴流）
    function burstSparks(bar) {
        const host = activeHost();
        if (!host) return;
        const r = bar.getBoundingClientRect();
        const hr = host.getBoundingClientRect();
        const cx = r.left + r.width / 2 - hr.left;
        const cy = r.top + r.height / 2 - hr.top;
        // 飞沫层带自己的 goo 滤镜：水滴靠近时会黏在一起，像一团浓液被甩开
        let layer = host.querySelector('.gpb-sparks');
        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'gpb-sparks';
            layer.innerHTML = '<svg width="0" height="0" style="position:absolute"><filter id="gpb-goo-spark" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="b"/><feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -11" result="g"/><feBlend in="SourceGraphic" in2="g"/></filter></svg>';
            host.appendChild(layer);
        }
        const spawn = (w, rad, fall, dur) => {
            const ang = Math.random() * Math.PI * 2;
            const s = document.createElement('span');
            s.className = 'gpb-spark';
            s.style.width = w.toFixed(1) + 'px';
            s.style.height = (w * (1.02 + Math.random() * .2)).toFixed(1) + 'px';
            s.style.left = cx + 'px';
            s.style.top = cy + 'px';
            s.style.marginLeft = (-w / 2).toFixed(1) + 'px';
            s.style.marginTop = (-w / 2).toFixed(1) + 'px';
            s.style.setProperty('--dx', (Math.cos(ang) * rad).toFixed(1) + 'px');
            s.style.setProperty('--dy', (Math.sin(ang) * rad * .22 + 2).toFixed(1) + 'px'); // 几乎平抛，靠重力坠落
            s.style.setProperty('--fall', fall.toFixed(0) + 'px');                          // 重力下坠量
            s.style.setProperty('--dur', dur.toFixed(2) + 's');
            s.addEventListener('animationend', () => s.remove());
            layer.appendChild(s);
        };
        // 大块浓液少而沉、飞得近坠得狠；中滴次之；细雾最轻
        for (let i = 0; i < 6; i++) spawn(15 + Math.random() * 11, 24 + Math.random() * 38, 170 + Math.random() * 110, 1.75 + Math.random() * .35);
        for (let i = 0; i < 8; i++) spawn(8 + Math.random() * 5, 46 + Math.random() * 50, 140 + Math.random() * 100, 1.6 + Math.random() * .35);
        for (let i = 0; i < 6; i++) spawn(3 + Math.random() * 2.5, 68 + Math.random() * 70, 110 + Math.random() * 90, 1.45 + Math.random() * .4);

        // 挂壁滴流：玻璃内壁往下淌，增强浓稠感
        const barH = bar.getBoundingClientRect().height;
        for (let i = 0; i < 3; i++) {
            const d = document.createElement('span');
            d.className = 'gpb-drip';
            const dw = 4 + Math.random() * 3;
            d.style.width = dw.toFixed(1) + 'px';
            d.style.height = (dw * 1.9).toFixed(1) + 'px';
            d.style.left = (6 + Math.random() * 16).toFixed(1) + 'px';
            d.style.top = Math.max(10, barH - 24 - i * 12) + 'px';
            d.style.animationDelay = (i * 90) + 'ms';
            d.addEventListener('animationend', () => d.remove());
            bar.appendChild(d);
        }
    }

    // ---- AI 联动：提示词注入（每轮带当前进度）+ 回复标记解析 ----
    // 开关打开且写了提示词才注入；规则完全由用户在设置里写
    function buildPromptSection(chat) {
        if (!chat || chat.liquidBarEnabled !== true) return '';
        const rule = (chat.liquidPrompt || '').trim();
        if (!rule) return '';
        const pct = Math.round(Number(chat.glassProgress) || 0);
        let sec = '\n\n【不明液体 - 进度机制】\n';
        sec += '以下是进度条的涨跌规则，你必须把它作为进度上升或下降的唯一依据，并根据它决定本轮进度：\n' + rule + '\n';
        sec += '\n当前进度：' + pct + '%' + (pct >= 100 ? '（已达临界，液体正在抖动蓄力）' : '');
        sec += '\n请结合对话内容与上面的规则判断：符合上涨条件就调高进度，符合下降条件就调低进度，都不符合则保持不变。';
        sec += '\n\n输出格式：在你每次回复的最末尾单独输出一行【不明液体:数值】（0-100 的整数，超过 100 表示过载蓄力）。除这个标记外，不要用任何文字描述进度或液体。';
        // 释放回执：一次性，告知角色刚刚发生了爆发（含义按用户写的规则理解）
        if (chat.liquidBurstPending) {
            sec += '\n\n【液体释放:完成】刚刚液体完成了一次释放，进度已从 100 归零。请按上面的规则理解这次爆发的含义（例如彻底笑出来、彻底释放后的状态），在本次回复中把角色此刻的状态表现出来，之后从新的进度继续。';
            delete chat.liquidBurstPending;
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        }
        return sec;
    }

    // 解析 AI 回复里的【不明液体:数值】，驱动进度条并从展示文本剔除
    function onReply(fullResponse, chat) {
        if (!fullResponse) return fullResponse;
        const re = /【不明液体\s*[:：]\s*(-?\d+(?:\.\d+)?)\s*】/g;
        let m, last = null;
        while ((m = re.exec(fullResponse)) !== null) last = parseFloat(m[1]);
        if (last === null) return fullResponse;
        fullResponse = fullResponse.replace(re, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        const bar = ensureBar();
        if (bar) applyRaw(bar, last, chat || null, true);
        return fullResponse;
    }

    // ---- 右缘滑动 ----
    function bindGestures(host) {
        if (host.dataset.gpbBound) return;
        host.dataset.gpbBound = '1';
        const HIDE_TRIGGER = 16; // 收起阈值：进度条贴在右缘，向右可移动空间很小，给短距离判定
        let startX = 0, startY = 0, minX = 0, tracking = false, edgeStart = false;

        host.addEventListener('pointerdown', (e) => {
            const bar = document.getElementById(BAR_ID);
            const shown = !!(bar && bar.classList.contains('show'));
            const rect = host.getBoundingClientRect();
            const nearEdge = e.clientX >= rect.right - EDGE_ZONE;
            // 未显示时只能从右缘触发滑入；已显示时屏幕任意位置向右滑都能收起
            if (!nearEdge && !shown) return;
            startX = e.clientX;
            startY = e.clientY;
            minX = e.clientX;
            tracking = true;
            edgeStart = nearEdge;
        }, { passive: true });

        host.addEventListener('pointermove', (e) => {
            if (!tracking) return;
            const bar = document.getElementById(BAR_ID);
            if (!bar) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (Math.abs(dy) > Math.abs(dx) * 1.35) return; // 竖向滚动优先
            if (e.clientX < minX) minX = e.clientX;         // 记录左滑最远点，支持同一手势反向右滑收起
            if (bar.classList.contains('show')) {
                if (e.clientX - minX > HIDE_TRIGGER) {
                    hide();
                    tracking = false;
                }
            } else if (edgeStart && dx < -TRIGGER) {
                show();
                minX = e.clientX;
            }
        }, { passive: true });

        const end = () => { tracking = false; edgeStart = false; };
        host.addEventListener('pointerup', end, { passive: true });
        host.addEventListener('pointercancel', end, { passive: true });
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
            const bar = document.getElementById(BAR_ID);
            if (!bar) return;
            if (document.hidden) park(bar);
            else if (bar.classList.contains('show')) wake(bar);
        });
    }

    if (typeof window !== 'undefined') {
        window.GlassBar = { set, show, hide, sync, onReply, buildPromptSection };
    }
})();