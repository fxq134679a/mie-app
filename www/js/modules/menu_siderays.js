/* MenuSideRays —— 侧光（React Bits「SideRays」）背景的独立引擎实现
   官网：https://reactbits.dev/backgrounds/side-rays
   参数 / 默认值 / 官网预设 / 着色器与官网一致；对外接口同 window.MenuRays
   （DEFAULTS / SLIDERS / TOGGLES / COLOR_FIELDS / SELECTS / PRESETS / normalize / thumb / createEngine） */
(function () {
    'use strict';

    var VERTEX = "#version 300 es\nconst vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));\nvoid main() {\n  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);\n}";
    var FRAGMENT = "#version 300 es\nprecision highp float;\nuniform vec2 uResolution;\nuniform float uTime;\nuniform vec3 uColorA;\nuniform vec3 uColorB;\nuniform float uBlend;\nuniform float uIntensity;\nuniform float uSpread;\nuniform float uDensity;\nuniform float uSharpness;\nuniform float uFalloff;\nuniform float uGlow;\nuniform float uSaturation;\nuniform float uDust;\nuniform float uOpacity;\nuniform float uReveal;\nuniform float uLight;\nuniform vec3 uFrame;\nuniform float uAim;\nuniform vec3 uFocus;\nuniform float uSway;\nout vec4 fragColor;\n\nfloat hash(vec2 p) {\n  p = fract(p * vec2(123.34, 456.21));\n  p += dot(p, p + 45.32);\n  return fract(p.x * p.y);\n}\n\nfloat noise(vec2 p) {\n  vec2 i = floor(p);\n  vec2 f = p - i;\n  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);\n  float a = hash(i);\n  float b = hash(i + vec2(1.0, 0.0));\n  float c = hash(i + vec2(0.0, 1.0));\n  float d = hash(i + vec2(1.0, 1.0));\n  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);\n}\n\nfloat shafts(float u, float t, float seed, float aa) {\n  float sway = (0.4 * sin(t * 0.31 + seed) + 0.24 * sin(t * 0.17 + seed * 2.3)) * uSway;\n  float n = 0.7 * noise(vec2(u + sway + seed, t * 0.3)) + 0.3 * noise(vec2(u * 2.4 + sway * 1.5 + seed * 1.7, t * 0.45 + 3.0));\n  float width = mix(0.5, 0.1, uSharpness);\n  float s = mix(smoothstep(0.5 - width, 0.5 + width, n), 0.5, aa);\n  return mix(0.05, 1.0, s);\n}\n\nfloat motes(vec2 p, float cell, float t, float seed) {\n  p += vec2(t * 0.021, -t * 0.013) + seed * 7.31;\n  vec2 grid = p / cell;\n  vec2 id = floor(grid);\n  vec2 f = grid - id;\n  float h = hash(id + seed);\n  if (h > 0.5) return 0.0;\n  vec2 center = 0.25 + 0.5 * vec2(hash(id + 1.7 + seed), hash(id + 3.1 + seed));\n  center += 0.1 * vec2(sin(t * 0.7 + h * 31.0), cos(t * 0.6 + h * 23.0));\n  float size = mix(0.035, 0.09, hash(id + 5.3 + seed));\n  float edge = length(fwidth(grid)) * 0.7;\n  float twinkle = 0.55 + 0.45 * sin(t * 1.9 + h * 41.0);\n  return (1.0 - smoothstep(size - edge, size + edge, length(f - center))) * twinkle;\n}\n\nvoid main() {\n  float aspect = uResolution.x / uResolution.y;\n  vec2 q = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;\n  if (uFrame.x > 0.5) q.x = -q.x;\n  if (uFrame.y > 0.5) q.y = -q.y;\n  vec2 source = uFrame.z > 0.5 ? vec2(aspect * 0.5 + 0.42, 0.3) : vec2(aspect * 0.5 + 0.1, 0.62);\n  float heading = (uFrame.z > 0.5 ? 3.42 : -2.48) + uAim + 0.035 * sin(uTime * 0.21) * uSway;\n  vec2 v = q - source;\n  float r = length(v);\n  float angle = mod(atan(v.y, v.x) - heading + 3.14159265, 6.28318531) - 3.14159265;\n  float t = uTime;\n  float u = angle * uDensity;\n  float aa = smoothstep(0.12, 0.45, fwidth(u));\n  float offset = uSpread * 0.22;\n  float fanA = exp(-pow((angle + offset) / uSpread, 2.0) * 1.4);\n  float fanB = exp(-pow((angle - offset) / (uSpread * 1.15), 2.0) * 1.4);\n  float focus = 1.0 + uFocus.z * exp(-pow((angle - uFocus.x) / uFocus.y, 2.0));\n  float lightA = fanA * shafts(u, t, 0.0, aa) * focus;\n  float lightB = fanB * shafts(u * 0.83, t * 0.6, 17.0, aa) * focus;\n  float reach = 1.0 / (1.0 + pow(r / 0.4, uFalloff));\n  vec3 glowColor = mix(uColorA, uColorB, uBlend);\n  vec3 light = (uColorA * lightA * (1.0 - uBlend) + uColorB * lightB * uBlend) * 2.0 * reach;\n  light += glowColor * uGlow * exp(-pow(r / 0.4, 2.0));\n  if (uDust > 0.0) {\n    float sparkle = motes(q, 0.06, t, 0.0) + 0.7 * motes(q, 0.038, t * 0.8, 9.0);\n    light += mix(glowColor, vec3(1.0), 0.6) * sparkle * (lightA + lightB) * reach * uDust * 2.5;\n  }\n  light *= uIntensity * (1.0 - smoothstep(uReveal * 2.6 - 0.45, uReveal * 2.6, r)) * smoothstep(0.0, 0.35, uReveal);\n  float gray = dot(light, vec3(0.2126, 0.7152, 0.0722));\n  light = max(mix(vec3(gray), light, uSaturation), 0.0);\n  float peak = max(light.r, max(light.g, light.b));\n  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;\n  if (uLight > 0.5) {\n    vec3 ink = pow(light / max(peak, 1e-4), vec3(2.0)) * 0.75;\n    float alpha = clamp(pow(1.0 - exp(-peak * 2.6), 2.5) * 0.9 * uOpacity + grain, 0.0, 1.0);\n    fragColor = vec4(pow(ink, vec3(1.0 / 2.2)) * alpha, alpha);\n    return;\n  }\n  float mapped = 1.0 - exp(-peak);\n  vec3 tone = light * (mapped / max(peak, 1e-4));\n  tone = mix(tone, vec3(mapped), smoothstep(0.7, 1.0, mapped) * 0.55);\n  vec3 shown = clamp(tone * uOpacity, 0.0, 1.0);\n  float alpha = max(shown.r, max(shown.g, shown.b));\n  vec3 color = clamp(shown * alpha + grain, 0.0, 1.0);\n  fragColor = vec4(min(color, vec3(alpha)), alpha);\n}";
    var PIXEL_BUDGET = 2400000;
    var TAU = Math.PI * 2;

    var ORIGINS = {
        'top-right': { flipX: 0, flipY: 0, side: 0 },
        'top-left': { flipX: 1, flipY: 0, side: 0 },
        'bottom-right': { flipX: 0, flipY: 1, side: 0 },
        'bottom-left': { flipX: 1, flipY: 1, side: 0 },
        right: { flipX: 0, flipY: 0, side: 1 },
        left: { flipX: 1, flipY: 0, side: 1 }
    };
    var ORIGIN_OPTIONS = [
        { value: 'top-right', label: '右上角' },
        { value: 'top-left', label: '左上角' },
        { value: 'bottom-right', label: '右下角' },
        { value: 'bottom-left', label: '左下角' },
        { value: 'right', label: '右侧' },
        { value: 'left', label: '左侧' }
    ];

    var DEFAULTS = {
        rayColor1: '#ffc46b', rayColor2: '#96c8ff', blend: 0.6, origin: 'top-right',
        speed: 2.5, intensity: 2, spread: 2, density: 5, sharpness: 0.5, tilt: 0,
        falloff: 1.6, glow: 1, saturation: 1, dust: 0,
        followMouse: true, mouseInfluence: 0.5, intro: true, lightMode: false, opacity: 1
    };

    // 与官网 SideRays 演示页的滑块范围 / 顺序完全一致
    var SLIDERS = [
        { k: 'blend', label: '颜色混合', min: 0, max: 1, step: 0.01, fmt: 'pct' },
        { k: 'speed', label: '流动速度', min: 0, max: 6, step: 0.1, fmt: 'x' },
        { k: 'intensity', label: '亮度', min: 0.2, max: 4, step: 0.05, fmt: 'x' },
        { k: 'spread', label: '扇形宽度', min: 0.3, max: 4, step: 0.05, fmt: 'x' },
        { k: 'density', label: '光线密度', min: 1, max: 20, step: 0.5, fmt: 'x' },
        { k: 'sharpness', label: '光线锐度', min: 0, max: 1, step: 0.01, fmt: 'pct' },
        { k: 'tilt', label: '倾斜角度', min: -60, max: 60, step: 1, unit: '°' },
        { k: 'falloff', label: '消散速度', min: 0.5, max: 4, step: 0.05, fmt: 'x' },
        { k: 'glow', label: '光晕大小', min: 0, max: 3, step: 0.05, fmt: 'x' },
        { k: 'saturation', label: '色彩饱和度', min: 0, max: 2, step: 0.05, fmt: 'x' },
        { k: 'dust', label: '光里浮尘', min: 0, max: 1, step: 0.01, fmt: 'pct' },
        { k: 'mouseInfluence', label: '手指吸引', min: 0, max: 1, step: 0.01, fmt: 'pct' },
        { k: 'opacity', label: '不透明度', min: 0, max: 1, step: 0.01, fmt: 'pct' }
    ];
    var TOGGLES = [
        { k: 'followMouse', label: '手指跟随', note: '手指移过去，光线会往手指那边偏，手指下面那束会变亮' },
        { k: 'intro', label: '进场动画', note: '进入页面时，光线从光源处慢慢长出来' },
        { k: 'lightMode', label: '浅色模式', note: '白底上用：光线变成淡淡的彩色光' }
    ];
    var COLOR_FIELDS = [
        { k: 'rayColor1', label: '光线颜色 1' },
        { k: 'rayColor2', label: '光线颜色 2' }
    ];
    var COLOR_FIELD = COLOR_FIELDS[0];
    var SELECTS = [
        { k: 'origin', label: '光源位置', id: 'origin', options: ORIGIN_OPTIONS }
    ];

    /* ---------- 官网内置预设（与 reactbits.dev SideRays 演示页的 6 个预设一致） ---------- */
    var LOOK_KEYS = ['rayColor1', 'rayColor2', 'blend', 'origin', 'speed', 'intensity', 'spread', 'density', 'sharpness', 'tilt', 'falloff', 'glow', 'saturation', 'dust'];
    var PRESETS = [
        { value: 'sunbeam', label: '阳光', params: {} },
        { value: 'dawn', label: '晨曦', params: { rayColor1: '#ff9a62', rayColor2: '#ff6b9d', blend: 0.5 } },
        { value: 'moonlight', label: '月束', params: { rayColor1: '#dbe4ff', rayColor2: '#7aa2ff', blend: 0.7, intensity: 1.6, speed: 1.5 } },
        { value: 'spotlight', label: '聚光灯', params: { rayColor1: '#ffffff', rayColor2: '#e0e7ff', origin: 'top-left', spread: 1.2, density: 3, sharpness: 0.75, glow: 1.4 } },
        { value: 'cathedral', label: '教堂', params: { rayColor1: '#ffe2b0', rayColor2: '#ffd28a', spread: 2.6, density: 12, sharpness: 0.8, dust: 0.5 } },
        { value: 'horizon', label: '地平线', params: { origin: 'left', rayColor1: '#ffb36b', rayColor2: '#8b9cff', spread: 2.4, falloff: 1.2 } }
    ];
    // 换预设只换「光的样子」那一组参数；开关 / 不透明度保持当前设置不动（和官网一样）
    function presetParams(name, keep) {
        var out = normalize({});
        var def = null;
        for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].value === name) { def = PRESETS[i]; break; }
        if (!def) return out;
        for (var k in def.params) { if (Object.prototype.hasOwnProperty.call(def.params, k)) out[k] = def.params[k]; }
        if (keep && typeof keep === 'object') {
            var stay = ['followMouse', 'mouseInfluence', 'intro', 'lightMode', 'opacity'];
            for (var j = 0; j < stay.length; j++) { if (keep[stay[j]] !== undefined) out[stay[j]] = keep[stay[j]]; }
        }
        return normalize(out);
    }
    function sameVal(a, b) {
        if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-4;
        return a === b;
    }
    function matchPreset(p) {
        var s = normalize(p);
        for (var i = 0; i < PRESETS.length; i++) {
            var exp = presetParams(PRESETS[i].value, s);
            var ok = true;
            for (var j = 0; j < LOOK_KEYS.length; j++) {
                if (!sameVal(exp[LOOK_KEYS[j]], s[LOOK_KEYS[j]])) { ok = false; break; }
            }
            if (ok) return PRESETS[i].value;
        }
        return '';
    }

    function clone(o) {
        var r = {};
        for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; }
        return r;
    }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function normColor(c, fallback) {
        var s = String(c == null ? '' : c).trim();
        if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
        if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
        return fallback;
    }
    function normalize(p) {
        var out = clone(DEFAULTS);
        if (p && typeof p === 'object') {
            for (var k in out) {
                if (!Object.prototype.hasOwnProperty.call(p, k)) continue;
                var v = p[k];
                if (typeof out[k] === 'boolean') out[k] = !!v;
                else if (typeof out[k] === 'number') { v = Number(v); if (isFinite(v)) out[k] = v; }
                else if (typeof out[k] === 'string') out[k] = String(v == null ? '' : v);
            }
        }
        out.rayColor1 = normColor(out.rayColor1, DEFAULTS.rayColor1);
        out.rayColor2 = normColor(out.rayColor2, DEFAULTS.rayColor2);
        if (!ORIGINS[out.origin]) out.origin = DEFAULTS.origin;
        for (var i = 0; i < SLIDERS.length; i++) {
            var sl = SLIDERS[i];
            var val = Number(out[sl.k]);
            if (!isFinite(val)) val = Number(DEFAULTS[sl.k]);
            val = clamp(val, sl.min, sl.max);
            if (sl.int) val = Math.round(val);
            out[sl.k] = val;
        }
        return out;
    }
    function toRgb(color) {
        var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color || '').trim());
        if (!m) return [1, 1, 1];
        var hex = m[1].length === 3 ? m[1].replace(/./g, function (d) { return d + d; }) : m[1];
        return [0, 2, 4].map(function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; });
    }
    // 官网浅色模式下的两个颜色替换（只对这两个颜色生效）
    function mapLight(c) {
        var l = String(c || '').toLowerCase();
        if (l === '#ffffff') return '#64748b';
        if (l === '#e0e7ff') return '#818cf8';
        return c;
    }
    function wrapAngle(a) { return ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; }

    /* ---------- 缩略图：2D 画一束从角落打进来的光 ---------- */
    function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function rgbStr(c) { return Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255); }
    function thumb(params) {
        var p = normalize(params);
        var S = 128, c = document.createElement('canvas');
        c.width = S; c.height = S;
        var g = c.getContext('2d');
        if (!g) return '';
        var light = !!p.lightMode;
        var A = toRgb(light ? mapLight(p.rayColor1) : p.rayColor1);
        var B = toRgb(light ? mapLight(p.rayColor2) : p.rayColor2);
        g.fillStyle = light ? '#eef2f8' : '#060608';
        g.fillRect(0, 0, S, S);
        g.save();
        if (!light) g.globalCompositeOperation = 'lighter';
        var o = p.origin, sx, sy, dir;
        if (o === 'top-right') { sx = S * 0.98; sy = S * 0.05; dir = Math.PI - 0.62; }
        else if (o === 'top-left') { sx = S * 0.02; sy = S * 0.05; dir = 0.62; }
        else if (o === 'bottom-right') { sx = S * 0.98; sy = S * 0.95; dir = Math.PI + 0.62; }
        else if (o === 'bottom-left') { sx = S * 0.02; sy = S * 0.95; dir = -0.62; }
        else if (o === 'right') { sx = S * 0.99; sy = S * 0.72; dir = Math.PI - 0.30; }
        else { sx = S * 0.01; sy = S * 0.72; dir = 0.30; }
        dir += p.tilt * Math.PI / 180;
        var blend = clamp(p.blend, 0, 1);
        var ca = mix3(A, B, blend);
        var gl = g.createRadialGradient(sx, sy, 0, sx, sy, S * 0.6);
        gl.addColorStop(0, 'rgba(' + rgbStr(ca) + ',0.7)');
        gl.addColorStop(1, 'rgba(' + rgbStr(ca) + ',0)');
        g.fillStyle = gl; g.fillRect(0, 0, S, S);
        var seed = 11;
        function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
        var fan = 0.34 + 0.5 * Math.min(2, Math.max(0.3, p.spread));
        var n = Math.max(6, Math.min(24, Math.round(5 + p.density * 1.3)));
        var k = Math.min(1, Math.max(0.15, p.intensity * 0.42));
        var reach = Math.min(1.7, Math.max(0.55, 1.3 - (p.falloff - 1.6) * 0.2));
        for (var i = 0; i < n; i++) {
            var t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
            var a = dir + t * fan * 0.5 + (rnd() - 0.5) * 0.06;
            var len = S * (0.85 + 0.4 * rnd()) * reach;
            var ex = sx + Math.cos(a) * len, ey = sy + Math.sin(a) * len;
            var col = mix3(A, B, clamp(blend + t * 0.22, 0, 1));
            var gr = g.createLinearGradient(sx, sy, ex, ey);
            gr.addColorStop(0, 'rgba(' + rgbStr(col) + ',' + (0.72 * k) + ')');
            gr.addColorStop(0.55, 'rgba(' + rgbStr(col) + ',' + (0.3 * k) + ')');
            gr.addColorStop(1, 'rgba(' + rgbStr(col) + ',0)');
            g.strokeStyle = gr;
            g.lineWidth = Math.max(0.7, S * (0.10 * (1 - 0.72 * p.sharpness)) * (0.7 + rnd() * 0.6));
            g.lineCap = 'round';
            g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
        }
        if (p.dust > 0) {
            var dn = Math.round(10 + p.dust * 26);
            for (var j = 0; j < dn; j++) {
                g.fillStyle = 'rgba(255,255,255,' + ((0.25 + rnd() * 0.55) * p.dust) + ')';
                g.beginPath(); g.arc(rnd() * S, rnd() * S, 0.6 + rnd() * 1.1, 0, Math.PI * 2); g.fill();
            }
        }
        g.restore();
        return c.toDataURL('image/png');
    }

    /* ---------- 引擎（WebGL2，全屏三角 + 官网着色器原样） ---------- */
    function compile(gl, type, source) {
        var sh = gl.createShader(type);
        if (!sh) return null;
        gl.shaderSource(sh, source);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            try { console.warn('[SideRays] shader:', gl.getShaderInfoLog(sh)); } catch (e) { /* ignore */ }
            gl.deleteShader(sh);
            return null;
        }
        return sh;
    }
    function createProgram(gl) {
        var vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
        var fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
        if (!vs || !fs) { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); return null; }
        var program = gl.createProgram();
        if (!program) { gl.deleteShader(vs); gl.deleteShader(fs); return null; }
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        gl.deleteShader(vs); gl.deleteShader(fs);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
        var u = {};
        var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
        for (var i = 0; i < count; i++) {
            var info = gl.getActiveUniform(program, i);
            if (!info) continue;
            var name = info.name.replace('[0]', '');
            u[name] = gl.getUniformLocation(program, info.name);
        }
        return { program: program, u: u };
    }

    function derived(p) {
        var light = !!p.lightMode;
        return {
            colorA: toRgb(light ? mapLight(p.rayColor1) : p.rayColor1),
            colorB: toRgb(light ? mapLight(p.rayColor2) : p.rayColor2),
            blend: clamp(p.blend, 0, 1),
            frame: ORIGINS[p.origin] || ORIGINS['top-right'],
            speed: Math.max(0, p.speed) * 0.4,
            intensity: Math.max(0, p.intensity) * 0.75,
            spread: clamp(p.spread, 0.1, 8) * 0.225,
            density: clamp(p.density, 1, 40),
            sharpness: clamp(p.sharpness, 0, 1),
            tilt: clamp(p.tilt, -180, 180) * Math.PI / 180,
            falloff: clamp(p.falloff, 0.2, 6),
            glow: Math.max(0, p.glow) * 1.2,
            saturation: Math.max(0, p.saturation),
            dust: clamp(p.dust, 0, 1),
            followMouse: !!p.followMouse,
            mouseInfluence: clamp(p.mouseInfluence, 0, 1),
            intro: !!p.intro,
            light: light,
            opacity: clamp(p.opacity, 0, 1)
        };
    }

    function fallbackEngine(canvas, setS) {
        return {
            fallback: true,
            setParams: function (p) { setS(normalize(p)); },
            resize: function () { }, setRunning: function () { }, restartIntro: function () { },
            triggerStrike: function () { }, triggerWarp: function () { },
            state: function () { return { running: false, size: [canvas.width, canvas.height], time: 0, reveal: 0, active: 0, focus: 0, lean: 0, boost: 0, fallback: true }; },
            destroy: function () { }
        };
    }

    function createEngine(canvas, initial) {
        var s = normalize(initial);
        var gl = null;
        try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); } catch (e) { gl = null; }
        if (!gl) return fallbackEngine(canvas, function (p) { s = normalize(p); });
        var prog = createProgram(gl);
        if (!prog) return fallbackEngine(canvas, function (p) { s = normalize(p); });

        var motion = { matches: false };
        try { motion = window.matchMedia('(prefers-reduced-motion: reduce)'); } catch (e) { motion = { matches: false }; }

        var vao = gl.createVertexArray();
        var view = { width: 1, height: 1 };
        var pointer = { x: 0, y: 0, inside: false };
        var spring = { value: 0, velocity: 0 };
        var focus = { angle: 0, strength: 0 };
        var visible = true, destroyed = false, running = false, contextLost = false, resizePending = false;
        var raf = 0, last = 0, clock = Math.random() * 100, reveal = s.intro && !motion.matches ? 0 : 1;

        function resizeToCanvas() {
            if (destroyed) return false;
            var w = canvas.clientWidth || 0, h = canvas.clientHeight || 0;
            if ((!w || !h) && canvas.getBoundingClientRect) {
                var r = canvas.getBoundingClientRect();
                w = w || r.width; h = h || r.height;
            }
            if (!w || !h) return false;
            view.width = w; view.height = h;
            var ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / (w * h)));
            var cw = Math.max(1, Math.round(w * ratio));
            var ch = Math.max(1, Math.round(h * ratio));
            if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
            return true;
        }

        function angleOf(d) {
            var e = (pointer.x - view.width / 2) / view.height;
            var f = (view.height / 2 - pointer.y) / view.height;
            if (d.frame.flipX) e = -e;
            if (d.frame.flipY) f = -f;
            var asp = view.width / view.height;
            var src = d.frame.side ? [asp * 0.5 + 0.42, 0.3] : [asp * 0.5 + 0.1, 0.62];
            var heading = d.frame.side ? 3.42 : -2.48;
            return wrapAngle(Math.atan2(f - src[1], e - src[0]) - heading - d.tilt);
        }

        function draw(d) {
            if (destroyed || contextLost) return;
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(prog.program);
            gl.bindVertexArray(vao);
            var r = prog.u;
            gl.uniform2f(r.uResolution, canvas.width, canvas.height);
            gl.uniform1f(r.uTime, clock);
            gl.uniform3f(r.uColorA, d.colorA[0], d.colorA[1], d.colorA[2]);
            gl.uniform3f(r.uColorB, d.colorB[0], d.colorB[1], d.colorB[2]);
            gl.uniform1f(r.uBlend, d.blend);
            gl.uniform1f(r.uIntensity, d.intensity);
            gl.uniform1f(r.uSpread, d.spread);
            gl.uniform1f(r.uDensity, d.density);
            gl.uniform1f(r.uSharpness, d.sharpness);
            gl.uniform1f(r.uFalloff, d.falloff);
            gl.uniform1f(r.uGlow, d.glow);
            gl.uniform1f(r.uSaturation, d.saturation);
            gl.uniform1f(r.uDust, d.dust);
            gl.uniform1f(r.uOpacity, d.opacity);
            gl.uniform1f(r.uReveal, 1 - Math.pow(1 - reveal, 3));
            gl.uniform1f(r.uLight, d.light ? 1 : 0);
            gl.uniform3f(r.uFrame, d.frame.flipX, d.frame.flipY, d.frame.side);
            gl.uniform1f(r.uAim, d.tilt + spring.value);
            gl.uniform3f(r.uFocus, focus.angle, Math.max(0.06, d.spread * 0.25), focus.strength * 1.4);
            gl.uniform1f(r.uSway, motion.matches ? 0 : 1);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        function tick(now) {
            raf = 0;
            if (destroyed || !running || !visible || document.hidden || contextLost) return;
            if (resizePending) { if (!resizeToCanvas()) return; resizePending = false; }
            var dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
            last = now;
            var d = derived(s);
            clock += dt * d.speed * (motion.matches ? 0.3 : 1);
            if (reveal < 1) reveal = Math.min(1, reveal + dt / 1.6);
            var u = d.followMouse && pointer.inside && !motion.matches;
            var S = u ? angleOf(d) : 0;
            var L = u ? clamp(S, -d.spread, d.spread) * d.mouseInfluence : 0;
            var C = u ? d.mouseInfluence : 0;
            var te = 1 - Math.exp(-dt * 6);
            if (u) focus.angle += (clamp(S - spring.value, -d.spread * 1.5, d.spread * 1.5) - focus.angle) * te;
            focus.strength += (C - focus.strength) * te;
            var o = 18, damp = 2 * Math.sqrt(o);
            spring.velocity += ((L - spring.value) * o - spring.velocity * damp) * dt;
            spring.value += spring.velocity * dt;
            draw(d);
            var moving = Math.abs(L - spring.value) > 1e-4 || Math.abs(spring.velocity) > 1e-4 || Math.abs(C - focus.strength) > 0.001;
            if (((d.speed > 0 && !motion.matches) || reveal < 1 || moving) && running && visible && !document.hidden) raf = requestAnimationFrame(tick);
        }
        function wake() {
            if (raf || !running || !visible || document.hidden || contextLost || destroyed) return;
            last = performance.now();
            raf = requestAnimationFrame(tick);
        }

        function move(ev) {
            if (destroyed || motion.matches || !running || !visible) return;
            var rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            pointer.x = ev.clientX - rect.left;
            pointer.y = ev.clientY - rect.top;
            pointer.inside = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
            wake();
        }
        function leave() { pointer.inside = false; wake(); }
        function up(ev) { if (ev && ev.pointerType && ev.pointerType !== 'mouse') leave(); }
        function onLost(ev) { if (ev && ev.preventDefault) ev.preventDefault(); contextLost = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } }
        function onRestored() { contextLost = false; prog = createProgram(gl); wake(); }
        function onVis() { if (!document.hidden) wake(); }

        window.addEventListener('pointermove', move, { passive: true });
        window.addEventListener('pointerup', up, { passive: true });
        window.addEventListener('pointercancel', leave, { passive: true });
        window.addEventListener('blur', leave);
        document.documentElement.addEventListener('pointerleave', leave);
        document.addEventListener('visibilitychange', onVis);
        if (motion && motion.addEventListener) { try { motion.addEventListener('change', wake); } catch (e) { /* ignore */ } }
        canvas.addEventListener('webglcontextlost', onLost);
        canvas.addEventListener('webglcontextrestored', onRestored);

        var ro = null;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(function () { resizePending = true; wake(); });
            try { ro.observe(canvas); } catch (e) { /* ignore */ }
        }
        var io = null;
        if (typeof IntersectionObserver !== 'undefined') {
            io = new IntersectionObserver(function (entries) {
                visible = entries.some(function (en) { return en.isIntersecting; });
                if (!visible) pointer.inside = false;
                wake();
            });
            try { io.observe(canvas); } catch (e) { /* ignore */ }
        }

        resizeToCanvas();

        return {
            setParams: function (p) { s = normalize(p); wake(); },
            resize: function () { resizePending = true; wake(); },
            setRunning: function (v) {
                v = !!v;
                if (v === running) { if (v) { resizePending = true; wake(); } return; }
                running = v;
                if (running) { resizePending = true; wake(); }
                else if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0; }
            },
            restartIntro: function () {
                reveal = (s.intro && !motion.matches) ? 0 : 1;
                wake();
            },
            triggerStrike: function () { if (running) wake(); },
            triggerWarp: function () { if (running) wake(); },
            state: function () {
                return {
                    time: clock, reveal: reveal, active: focus.strength, focus: focus.strength,
                    lean: spring.value, boost: focus.strength, running: running,
                    size: [canvas.width, canvas.height]
                };
            },
            destroy: function () {
                destroyed = true; running = false;
                if (raf) { cancelAnimationFrame(raf); raf = 0; }
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                window.removeEventListener('pointercancel', leave);
                window.removeEventListener('blur', leave);
                document.documentElement.removeEventListener('pointerleave', leave);
                document.removeEventListener('visibilitychange', onVis);
                if (motion && motion.removeEventListener) { try { motion.removeEventListener('change', wake); } catch (e) { /* ignore */ } }
                canvas.removeEventListener('webglcontextlost', onLost);
                canvas.removeEventListener('webglcontextrestored', onRestored);
                if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } }
                if (io) { try { io.disconnect(); } catch (e) { /* ignore */ } }
                try { if (vao) gl.deleteVertexArray(vao); } catch (e) { /* ignore */ }
                try { if (prog) gl.deleteProgram(prog.program); } catch (e) { /* ignore */ }
                try { var ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { /* ignore */ }
            }
        };
    }

    window.MenuSideRays = {
        DEFAULTS: DEFAULTS,
        SLIDERS: SLIDERS,
        TOGGLES: TOGGLES,
        COLOR_FIELDS: COLOR_FIELDS,
        COLOR_FIELD: COLOR_FIELD,
        SELECTS: SELECTS,
        PRESETS: PRESETS,
        presetParams: presetParams,
        matchPreset: matchPreset,
        normalize: normalize,
        thumb: thumb,
        createEngine: createEngine
    };
})();