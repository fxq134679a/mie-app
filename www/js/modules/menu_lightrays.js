/* MenuLightRays —— 光束（React Bits「Light Rays」）背景的独立引擎实现
   官网：https://reactbits.dev/backgrounds/light-rays
   参数 / 默认值 / 官网 7 个预设 / 着色器与官网一致；对外接口同 window.MenuSideRays
   （DEFAULTS / SLIDERS / TOGGLES / COLOR_FIELDS / SELECTS / PRESETS / normalize / thumb / createEngine） */
(function () {
    'use strict';

    var VERTEX = "#version 300 es\nconst vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));\nvoid main() {\n  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);\n}";
    var FRAGMENT = "#version 300 es\nprecision highp float;\nuniform vec2 uResolution;\nuniform float uScale;\nuniform float uTime;\nuniform vec2 uSource;\nuniform vec2 uAim;\nuniform float uReach;\nuniform vec3 uColor;\nuniform float uSpread;\nuniform float uLength;\nuniform float uFade;\nuniform float uSaturation;\nuniform float uPulsating;\nuniform float uNoise;\nuniform float uDistortion;\nuniform float uDensity;\nuniform float uSharpness;\nuniform float uGlow;\nuniform float uHaze;\nuniform float uAtmosphere;\nuniform float uIntensity;\nuniform vec4 uShadow;\nuniform vec4 uPulses[4];\nuniform vec2 uIntro;\nuniform float uLight;\nuniform float uOpacity;\nout vec4 fragColor;\n\nfloat hash(vec2 p) {\n  p = fract(p * vec2(123.34, 456.21));\n  p += dot(p, p + 45.32);\n  return fract(p.x * p.y);\n}\n\nfloat valueNoise(vec2 p) {\n  vec2 i = floor(p);\n  vec2 f = p - i;\n  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);\n  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);\n}\n\nfloat shape(float strength, float width) {\n  float edge = max(mix(0.5, 0.08, uSharpness), width);\n  return mix(strength, smoothstep(0.62 - edge, 0.62 + edge, strength), uSharpness);\n}\n\nvoid main() {\n  vec2 coord = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uScale;\n  vec2 delta = coord - uSource;\n  float distance = length(delta);\n  vec2 dir = delta / max(distance, 1e-4);\n  float cosAngle = dot(dir, uAim);\n  float angle = cosAngle + uDistortion * sin(uTime * 2.0 + distance * 0.02) * 0.2;\n  float slope = fwidth(angle);\n  float depth = distance / uReach;\n\n  float source = exp(-depth * depth * 9.0) * 0.9 + exp(-depth * 3.2) * 0.25;\n  float glowLight = uGlow * source * smoothstep(-0.2, 0.6, cosAngle);\n  float spread = pow(max(angle, 0.0), 1.0 / uSpread);\n  float lengthFalloff = clamp(1.0 - distance / (uReach * uLength), 0.0, 1.0);\n  float fadeFalloff = clamp(1.0 - distance / (uReach * uFade), 0.5, 1.0);\n  float envelope = spread * lengthFalloff * fadeFalloff;\n  float reveal = uIntensity * uIntro.y * (1.0 - smoothstep(uIntro.x - 0.35, uIntro.x, depth));\n  if ((envelope * 1.6 + glowLight) * reveal < 0.0015) {\n    fragColor = vec4(0.0);\n    return;\n  }\n\n  float phaseA = angle * 36.2214 * uDensity + uTime * 1.5;\n  float phaseB = -angle * 21.11349 * uDensity + uTime * 1.5;\n  float phaseC = angle * 22.3991 * uDensity + uTime * 1.1;\n  float phaseD = -angle * 18.0234 * uDensity + uTime * 1.1;\n  float strengthA = clamp(0.75 + 0.15 * sin(phaseA) + 0.2 * cos(phaseB), 0.0, 1.0);\n  float strengthB = clamp(0.75 + 0.15 * sin(phaseC) + 0.2 * cos(phaseD), 0.0, 1.0);\n  float widthA = abs(0.15 * 36.2214 * cos(phaseA) + 0.2 * 21.11349 * sin(phaseB)) * uDensity * slope;\n  float widthB = abs(0.15 * 22.3991 * cos(phaseC) + 0.2 * 18.0234 * sin(phaseD)) * uDensity * slope;\n  float pulseA = uPulsating > 0.5 ? 0.8 + 0.2 * sin(uTime * 4.5) : 1.0;\n  float pulseB = uPulsating > 0.5 ? 0.8 + 0.2 * sin(uTime * 3.3) : 1.0;\n  float rayLight = envelope * (0.5 * shape(strengthA, widthA) * pulseA + 0.4 * shape(strengthB, widthB) * pulseB);\n\n  if (uHaze > 0.0) {\n    float around = atan(uAim.x * dir.y - uAim.y * dir.x, cosAngle);\n    vec2 drift = vec2(around * 2.2 + uTime * 0.035, depth * 2.6 - uTime * 0.11);\n    float fog = 0.65 * valueNoise(drift * vec2(3.0, 1.0)) + 0.35 * valueNoise(drift * vec2(7.0, 2.3) + 4.1);\n    rayLight *= mix(1.0, 0.25 + 1.2 * fog, uHaze);\n  }\n\n  if (uShadow.z > 0.0) {\n    vec2 toCursor = uShadow.xy - uSource;\n    float cursorDistance = length(toCursor);\n    float along = dot(delta, toCursor) / max(cursorDistance * cursorDistance, 1e-4);\n    float side = abs(delta.x * toCursor.y - delta.y * toCursor.x) / max(cursorDistance, 1e-4);\n    float trail = max(along - 1.0, 0.0);\n    float width = uShadow.w * along + 0.22 * trail * cursorDistance;\n    float behind = smoothstep(0.97, 1.25, along) * exp(-trail * 1.1);\n    float shade = (1.0 - smoothstep(width * 0.3, width * 1.6, side)) * behind;\n    rayLight *= 1.0 - uShadow.z * 0.62 * shade;\n  }\n\n  float boost = 0.0;\n  for (int i = 0; i < 4; i++) {\n    vec4 wave = uPulses[i];\n    if (wave.z <= 0.0) continue;\n    float x = (depth - wave.x) / wave.y;\n    boost += wave.z * exp(-x * x);\n  }\n  float light = (rayLight * (1.0 + boost) + glowLight) * reveal;\n\n  if (uNoise > 0.0) {\n    float n = fract(sin(dot(coord * 0.02 + uTime * 0.1, vec2(12.9898, 78.233))) * 43758.5453123);\n    light *= 1.0 - uNoise + uNoise * n;\n  }\n\n  float near = clamp(1.2 - distance / (uResolution.y / uScale), 0.0, 1.0);\n  vec3 tint = mix(vec3(0.9), vec3(0.1, 0.3, 0.5) + near * vec3(0.8, 0.6, 0.5), uAtmosphere);\n  float gray = dot(tint, vec3(0.299, 0.587, 0.114));\n  vec3 hue = max(mix(vec3(gray), tint, uSaturation), 0.0) * uColor;\n\n  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;\n  if (uLight > 0.5) {\n    vec3 color = hue * light;\n    float energy = max(color.r, max(color.g, color.b));\n    vec3 tone = clamp(1.0 - (1.0 - hue / max(max(hue.r, max(hue.g, hue.b)), 1e-4)) * 1.8, 0.0, 1.0);\n    float warm = clamp((min(tone.r, tone.g) - tone.b) * 2.0, 0.0, 1.0);\n    vec3 ink = tone * (mix(0.66, 0.94, warm) - 0.1 * smoothstep(0.4, 1.2, energy));\n    float density = clamp(0.82 * (1.0 - exp(-1.5 * energy * energy)) * uOpacity + grain, 0.0, 1.0);\n    fragColor = vec4(ink * density, density);\n    return;\n  }\n  float level = light < 0.75 ? light : 0.75 + 0.25 * (1.0 - exp(-(light - 0.75) / 0.25));\n  float top = max(hue.r, max(hue.g, hue.b));\n  hue = mix(hue, vec3(top), smoothstep(0.8, 1.0, level) * 0.45);\n  vec3 shown = clamp(hue * level, 0.0, 1.0) * level;\n  fragColor = vec4(clamp(shown + grain, 0.0, level) * uOpacity, level * uOpacity);\n}";
    var PIXEL_BUDGET = 2400000;
    var MAX_PULSES = 4;

    var ORIGINS = {
        'top-left': { anchor: [0, -0.2], dir: [0, 1] },
        'top-center': { anchor: [0.5, -0.2], dir: [0, 1] },
        'top-right': { anchor: [1, -0.2], dir: [0, 1] },
        left: { anchor: [-0.2, 0.5], dir: [1, 0] },
        right: { anchor: [1.2, 0.5], dir: [-1, 0] },
        'bottom-left': { anchor: [0, 1.2], dir: [0, -1] },
        'bottom-center': { anchor: [0.5, 1.2], dir: [0, -1] },
        'bottom-right': { anchor: [1, 1.2], dir: [0, -1] }
    };
    var ORIGIN_OPTIONS = [
        { value: 'top-center', label: '顶部' },
        { value: 'top-left', label: '左上角' },
        { value: 'top-right', label: '右上角' },
        { value: 'left', label: '左侧' },
        { value: 'right', label: '右侧' },
        { value: 'bottom-center', label: '底部' },
        { value: 'bottom-left', label: '左下角' },
        { value: 'bottom-right', label: '右下角' }
    ];

    var DEFAULTS = {
        raysOrigin: 'top-center', raysColor: '#ffffff', raysSpeed: 1, lightSpread: 0.5, rayLength: 3,
        rayDensity: 1, tilt: 0, raySharpness: 0.35, glow: 0.6, haze: 0.25, atmosphere: 1, intensity: 1,
        fadeDistance: 1, saturation: 1, mouseInfluence: 0.1, noiseAmount: 0, distortion: 0, pulsating: false,
        followMouse: true, cursorShadow: true, clickPulse: true, intro: true, lightMode: false, opacity: 1
    };

    // 与官网 Light Rays 演示页的滑块范围 / 顺序完全一致
    var SLIDERS = [
        { k: 'raysSpeed', label: '流动速度', min: 0, max: 3, step: 0.05, fmt: 'x' },
        { k: 'lightSpread', label: '光束宽度', min: 0.1, max: 2, step: 0.01, fmt: 'x' },
        { k: 'rayLength', label: '光线长度', min: 0.5, max: 4, step: 0.1, fmt: 'x' },
        { k: 'rayDensity', label: '光线密度', min: 0.3, max: 4, step: 0.1, fmt: 'x' },
        { k: 'tilt', label: '倾斜角度', min: -60, max: 60, step: 1, unit: '°' },
        { k: 'raySharpness', label: '光线锐度', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'glow', label: '光源光晕', min: 0, max: 2, step: 0.05, fmt: 'x' },
        { k: 'haze', label: '光中薄雾', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'atmosphere', label: '空气感', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'intensity', label: '亮度', min: 0.2, max: 2, step: 0.05, fmt: 'x' },
        { k: 'fadeDistance', label: '消散距离', min: 0.3, max: 2, step: 0.05, fmt: 'x' },
        { k: 'saturation', label: '色彩饱和度', min: 0, max: 2, step: 0.05, fmt: 'x' },
        { k: 'mouseInfluence', label: '手指吸引', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'noiseAmount', label: '颗粒噪点', min: 0, max: 0.5, step: 0.01, fmt: 'pct' },
        { k: 'distortion', label: '扭曲程度', min: 0, max: 1, step: 0.05, fmt: 'pct' }
    ];
    var TOGGLES = [
        { k: 'pulsating', label: '呼吸闪烁', note: '光束会慢慢一亮一暗地呼吸' },
        { k: 'followMouse', label: '手指跟随', note: '手指移到哪边，光束往哪边偏' },
        { k: 'cursorShadow', label: '手指遮光', note: '手指挡住光线，顺着光线拖出一道柔和的影子' },
        { k: 'clickPulse', label: '点击光波', note: '点一下屏幕，一波光顺着光线荡出去' },
        { k: 'intro', label: '进场动画', note: '进入页面时光束从光源处慢慢长出来' },
        { k: 'lightMode', label: '浅色模式', note: '白底上用：光线变成淡淡的彩色墨迹' }
    ];
    var COLOR_FIELDS = [
        { k: 'raysColor', label: '光线颜色' }
    ];
    var COLOR_FIELD = COLOR_FIELDS[0];
    var SELECTS = [
        { k: 'raysOrigin', label: '光线来向', id: 'origin', options: ORIGIN_OPTIONS }
    ];

    /* ---------- 内置预设（官网 Light Rays 的预设，按用户要求去掉了「水下」） ---------- */
    // 和官网一样：预设管到的就是下面这 18 项（含呼吸闪烁）；手指跟随 / 手指遮光 / 点击光波 / 进场 / 浅色 / 不透明度 不动
    var LOOK_KEYS = ['raysOrigin', 'raysColor', 'raysSpeed', 'lightSpread', 'rayLength', 'rayDensity', 'tilt', 'raySharpness', 'glow', 'haze', 'atmosphere', 'intensity', 'fadeDistance', 'saturation', 'mouseInfluence', 'noiseAmount', 'distortion', 'pulsating'];
    var KEEP_KEYS = ['followMouse', 'cursorShadow', 'clickPulse', 'intro', 'lightMode', 'opacity'];
    var PRESETS = [
        { value: 'spotlight', label: '聚光灯', params: {} },
        { value: 'sunbeam', label: '阳光', params: { raysOrigin: 'top-left', tilt: -32, raysColor: '#FFD39A', lightSpread: 1, rayDensity: 1.3, glow: 0.9, haze: 0.45, atmosphere: 0, intensity: 1.3 } },
        { value: 'stage', label: '舞台', params: { lightSpread: 0.22, rayLength: 2.2, raySharpness: 0.15, glow: 1.1, haze: 0.6 } },
        { value: 'searchlight', label: '探照灯', params: { lightSpread: 0.16, raySharpness: 0.2, glow: 0.5, haze: 0.5, intensity: 1.2, mouseInfluence: 0.6 } },
        { value: 'cathedral', label: '教堂', params: { raysOrigin: 'top-right', tilt: 25, lightSpread: 0.7, rayDensity: 1.8, raySharpness: 0.75, glow: 0.4, haze: 0.5, intensity: 1.2 } },
                { value: 'horizon', label: '地平线', params: { raysOrigin: 'bottom-center', raysColor: '#FFB070', lightSpread: 1.4, rayLength: 2, glow: 1, haze: 0.2, atmosphere: 0 } }
    ];
    function presetParams(name, keep) {
        var out = normalize({});
        var def = null;
        for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].value === name) { def = PRESETS[i]; break; }
        if (!def) return out;
        for (var k in def.params) { if (Object.prototype.hasOwnProperty.call(def.params, k)) out[k] = def.params[k]; }
        if (keep && typeof keep === 'object') {
            for (var j = 0; j < KEEP_KEYS.length; j++) { if (keep[KEEP_KEYS[j]] !== undefined) out[KEEP_KEYS[j]] = keep[KEEP_KEYS[j]]; }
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
        out.raysColor = normColor(out.raysColor, DEFAULTS.raysColor);
        if (!ORIGINS[out.raysOrigin]) out.raysOrigin = DEFAULTS.raysOrigin;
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
    function smoother(t) { var x = clamp(t, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); }
    function wrapAngle(a) { var T = Math.PI * 2; return ((a + Math.PI) % T + T) % T - Math.PI; }

    /* ---------- 缩略图：2D 画一束从光源打下来的光 ---------- */
    function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function rgbStr(c) { return Math.round(clamp(c[0], 0, 1) * 255) + ',' + Math.round(clamp(c[1], 0, 1) * 255) + ',' + Math.round(clamp(c[2], 0, 1) * 255); }
    function thumb(params) {
        var p = normalize(params);
        var S = 128, c = document.createElement('canvas');
        c.width = S; c.height = S;
        var g = c.getContext('2d');
        if (!g) return '';
        var light = !!p.lightMode;
        var base = toRgb(p.raysColor);
        if (light) {
            var gray = 0.299 * base[0] + 0.587 * base[1] + 0.114 * base[2];
            base = mix3([gray, gray, gray], base, clamp(p.saturation, 0, 2));
            base = mix3([1, 1, 1], base, 0.75);
            base = mix3(base, [0.105, 0.305, 0.5], clamp(0.15 + 0.45 * p.atmosphere, 0, 0.7));
        } else {
            var gray2 = 0.299 * base[0] + 0.587 * base[1] + 0.114 * base[2];
            base = mix3([gray2, gray2, gray2], base, clamp(p.saturation, 0, 2));
        }
        g.fillStyle = light ? '#eef2f8' : '#04050a';
        g.fillRect(0, 0, S, S);
        g.save();
        if (!light) g.globalCompositeOperation = 'lighter';
        var O = ORIGINS[p.raysOrigin] || ORIGINS['top-center'];
        var sx = O.anchor[0] * S, sy = O.anchor[1] * S;
        var tilt = clamp(p.tilt, -90, 90) * Math.PI / 180;
        var cos = Math.cos(tilt), sin = Math.sin(tilt);
        var dirX = O.dir[0] * cos - O.dir[1] * sin, dirY = O.dir[0] * sin + O.dir[1] * cos;
        var dir = Math.atan2(dirY, dirX);
        var spread = Math.max(0.001, p.lightSpread);
        var fan = clamp(0.2 + 0.52 * spread, 0.12, 1.05);
        var lenFrac = clamp(0.25 + 0.26 * p.rayLength, 0.3, 1.45);
        var fade = clamp(0.45 + 0.35 * p.fadeDistance, 0.35, 1.5);
        var reachPx = S * lenFrac * fade;
        var density = clamp(p.rayDensity, 0.3, 4);
        var sharp = clamp(p.raySharpness, 0, 1);
        var n = Math.max(6, Math.min(30, Math.round(7 + density * 9)));
        var k = clamp(p.intensity * 0.5 + p.glow * 0.25, 0.2, 1.25);
        var seed = 23;
        function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
        // 光源处光晕
        var glowR = S * (0.22 + 0.5 * clamp(p.glow, 0, 2));
        var gg = g.createRadialGradient(sx, sy, 0, sx, sy, glowR);
        var hazeMix = light ? [0.35, 0.45, 0.6] : base;
        gg.addColorStop(0, 'rgba(' + rgbStr(light ? hazeMix : base) + ',' + (0.55 * clamp(p.glow + 0.35, 0.2, 1.4)) + ')');
        gg.addColorStop(1, 'rgba(' + rgbStr(light ? hazeMix : base) + ',0)');
        g.fillStyle = gg; g.fillRect(0, 0, S, S);
        // 一条条光束
        var hazeAmt = clamp(p.haze, 0, 1);
        for (var i = 0; i < n; i++) {
            var t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
            var a = dir + t * fan * 0.5 + (rnd() - 0.5) * 0.05;
            var len = reachPx * (0.72 + 0.45 * rnd()) * (1 - 0.22 * hazeAmt * rnd());
            var ex = sx + Math.cos(a) * len, ey = sy + Math.sin(a) * len;
            var col = base;
            if (!light && p.atmosphere > 0) {
                var far = clamp(0.35 + 0.45 * rnd(), 0, 1) * clamp(p.atmosphere, 0, 1) * 0.35;
                col = mix3(base, [0.32, 0.5, 0.78], far);
            }
            var alpha = (0.62 * k) * (0.55 + 0.45 * rnd()) * (1 - 0.3 * hazeAmt * rnd());
            var gr = g.createLinearGradient(sx, sy, ex, ey);
            gr.addColorStop(0, 'rgba(' + rgbStr(col) + ',' + clamp(alpha, 0, 1).toFixed(3) + ')');
            gr.addColorStop(0.5, 'rgba(' + rgbStr(col) + ',' + clamp(alpha * 0.45, 0, 1).toFixed(3) + ')');
            gr.addColorStop(1, 'rgba(' + rgbStr(col) + ',0)');
            g.strokeStyle = gr;
            g.lineWidth = Math.max(0.7, S * (0.085 * (1 - 0.7 * sharp)) * (0.65 + rnd() * 0.7));
            g.lineCap = 'round';
            g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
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
            try { console.warn('[LightRays] shader:', gl.getShaderInfoLog(sh)); } catch (e) { /* ignore */ }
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
            var name = info.name.replace(/\[0\]$/, '');
            u[name] = gl.getUniformLocation(program, info.name);
        }
        return { program: program, u: u };
    }

    function derived(p) {
        return {
            origin: ORIGINS[p.raysOrigin] || ORIGINS['top-center'],
            color: toRgb(p.raysColor),
            speed: Math.max(0, p.raysSpeed),
            spread: Math.max(0.001, p.lightSpread),
            length: Math.max(0.01, p.rayLength),
            density: clamp(p.rayDensity, 0.1, 6),
            tilt: clamp(p.tilt, -90, 90) * Math.PI / 180,
            sharpness: clamp(p.raySharpness, 0, 1),
            glow: Math.max(0, p.glow),
            haze: clamp(p.haze, 0, 1),
            atmosphere: clamp(p.atmosphere, 0, 1),
            intensity: Math.max(0, p.intensity),
            pulsating: !!p.pulsating,
            fade: Math.max(0.01, p.fadeDistance),
            saturation: Math.max(0, p.saturation),
            follow: !!p.followMouse,
            influence: clamp(p.mouseInfluence, 0, 1),
            cursorShadow: !!p.cursorShadow,
            clickPulse: !!p.clickPulse,
            noise: clamp(p.noiseAmount, 0, 1),
            distortion: p.distortion,
            intro: !!p.intro,
            light: !!p.lightMode,
            opacity: clamp(p.opacity, 0, 1)
        };
    }

    function fallbackEngine(canvas, setS) {
        return {
            fallback: true,
            setParams: function (p) { setS(normalize(p)); },
            resize: function () { }, setRunning: function () { }, restartIntro: function () { },
            triggerStrike: function () { }, triggerWarp: function () { },
            state: function () { return { running: false, size: [canvas.width, canvas.height], time: 0, reveal: 0, active: 0, focus: 0.5, lean: 0.5, boost: 0, pulses: 0, fallback: true }; },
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
        var cssW = 1, cssH = 1, ratio = 1;
        var pointer = { x: 0.5, y: 0.5, inside: false, seen: false };
        var aim = { x: 0.5, y: 0.5 };
        var shade = { x: 0.5, y: 0.5, presence: 0 };
        var pulses = [];
        var pulseData = new Float32Array(MAX_PULSES * 4);
        var visible = true, destroyed = false, running = false, contextLost = false, resizePending = false;
        var raf = 0, last = 0, clock = 0, opening = s.intro && !motion.matches ? 0 : 1;

        function resizeToCanvas() {
            if (destroyed) return false;
            var w = canvas.clientWidth || 0, h = canvas.clientHeight || 0;
            if ((!w || !h) && canvas.getBoundingClientRect) {
                var rc = canvas.getBoundingClientRect();
                w = w || rc.width; h = h || rc.height;
            }
            if (!w || !h) return false;
            var d = derived(s);
            var detail = d.density * (0.35 + 0.65 * d.sharpness);
            var sampling = Math.max(clamp(0.35 + 0.3 * detail, 0.5, 2), d.noise > 0 ? 1 : 0);
            var r = Math.min(window.devicePixelRatio || 1, 2, sampling, Math.sqrt(PIXEL_BUDGET / (w * h)));
            var cw = Math.max(1, Math.round(w * r));
            var ch = Math.max(1, Math.round(h * r));
            if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
            cssW = w; cssH = h; ratio = cw / w;
            return true;
        }

        function tick(now) {
            raf = 0;
            if (destroyed || !running || !visible || document.hidden || contextLost) return;
            if (resizePending) { if (!resizeToCanvas()) return; resizePending = false; }
            var dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
            last = now;
            var d = derived(s);
            var reduced = motion.matches;
            clock += dt * d.speed * (reduced ? 0.35 : 1);
            if (opening < 1) opening = Math.min(1, opening + dt / 1.8);

            var steer = 1 - Math.exp(-dt / 0.2);
            var aimX = d.follow && pointer.seen ? pointer.x : 0.5;
            var aimY = d.follow && pointer.seen ? pointer.y : 0.5;
            aim.x += (aimX - aim.x) * steer;
            aim.y += (aimY - aim.y) * steer;
            var glide = 1 - Math.exp(-dt / 0.08);
            shade.x += (pointer.x - shade.x) * glide;
            shade.y += (pointer.y - shade.y) * glide;
            var shading = pointer.inside && d.cursorShadow && !reduced;
            shade.presence += ((shading ? 1 : 0) - shade.presence) * (1 - Math.exp(-dt / (shading ? 0.25 : 0.5)));

            for (var i = pulses.length - 1; i >= 0; i--) {
                pulses[i].age += dt;
                if (pulses[i].age >= 2) pulses.splice(i, 1);
            }
            pulseData.fill(0);
            for (var j = 0; j < pulses.length; j++) {
                var t = pulses[j].age;
                pulseData[j * 4] = 0.05 + t * 1.05;
                pulseData[j * 4 + 1] = 0.14 + t * 0.14;
                pulseData[j * 4 + 2] = 0.9 * smoother(t / 0.15) * (1 - smoother(t / 2));
            }

            var width = cssW, height = cssH;
            var sourceX = d.origin.anchor[0] * width;
            var sourceY = d.origin.anchor[1] * height;
            var cos = Math.cos(d.tilt), sin = Math.sin(d.tilt);
            var dirX = d.origin.dir[0] * cos - d.origin.dir[1] * sin;
            var dirY = d.origin.dir[0] * sin + d.origin.dir[1] * cos;
            if (d.follow && d.influence > 0) {
                var mx = aim.x * width - sourceX;
                var my = aim.y * height - sourceY;
                var ml = Math.hypot(mx, my) || 1;
                var bx = dirX + (mx / ml - dirX) * d.influence;
                var by = dirY + (my / ml - dirY) * d.influence;
                var bl = Math.hypot(bx, by) || 1;
                dirX = bx / bl;
                dirY = by / bl;
            }
            var eased = 1 - Math.pow(1 - opening, 3);

            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(prog.program);
            gl.bindVertexArray(vao);
            var u = prog.u;
            gl.uniform2f(u.uResolution, canvas.width, canvas.height);
            gl.uniform1f(u.uScale, ratio);
            gl.uniform1f(u.uTime, clock);
            gl.uniform2f(u.uSource, sourceX, sourceY);
            gl.uniform2f(u.uAim, dirX, dirY);
            gl.uniform1f(u.uReach, Math.max(width, height));
            gl.uniform3f(u.uColor, d.color[0], d.color[1], d.color[2]);
            gl.uniform1f(u.uSpread, d.spread);
            gl.uniform1f(u.uLength, d.length);
            gl.uniform1f(u.uFade, d.fade);
            gl.uniform1f(u.uSaturation, d.saturation);
            gl.uniform1f(u.uPulsating, d.pulsating ? 1 : 0);
            gl.uniform1f(u.uNoise, d.noise);
            gl.uniform1f(u.uDistortion, d.distortion);
            gl.uniform1f(u.uDensity, d.density);
            gl.uniform1f(u.uSharpness, d.sharpness);
            gl.uniform1f(u.uGlow, d.glow);
            gl.uniform1f(u.uHaze, d.haze);
            gl.uniform1f(u.uAtmosphere, d.atmosphere);
            gl.uniform1f(u.uIntensity, d.intensity);
            gl.uniform4f(u.uShadow, shade.x * width, shade.y * height, shade.presence, 16);
            gl.uniform4fv(u.uPulses, pulseData);
            gl.uniform2f(u.uIntro, eased * 2.6, smoother(opening / 0.5));
            gl.uniform1f(u.uLight, d.light ? 1 : 0);
            gl.uniform1f(u.uOpacity, d.opacity);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            var settling =
                Math.abs(aim.x - aimX) > 0.0001 ||
                Math.abs(aim.y - aimY) > 0.0001 ||
                (shade.presence > 0.001 && Math.abs(shade.x - pointer.x) + Math.abs(shade.y - pointer.y) > 0.0001) ||
                Math.abs((shading ? 1 : 0) - shade.presence) > 0.001 ||
                pulses.length > 0;
            var busy = d.speed > 0 || opening < 1 || settling;
            if (busy && running && visible && !document.hidden) raf = requestAnimationFrame(tick);
        }
        function wake() {
            if (raf || !running || !visible || document.hidden || contextLost || destroyed) return;
            last = performance.now();
            raf = requestAnimationFrame(tick);
        }

        function locate(ev) {
            var rect = canvas.getBoundingClientRect();
            return {
                x: (ev.clientX - rect.left) / Math.max(1, rect.width),
                y: (ev.clientY - rect.top) / Math.max(1, rect.height),
                inside: ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom
            };
        }
        function move(ev) {
            if (destroyed) return;
            var spot = locate(ev);
            if (!pointer.inside && spot.inside) { shade.x = spot.x; shade.y = spot.y; }
            pointer.x = spot.x; pointer.y = spot.y; pointer.inside = spot.inside; pointer.seen = true;
            wake();
        }
        function down(ev) {
            if (destroyed) return;
            var d = derived(s);
            var spot = locate(ev);
            if (!spot.inside || !d.clickPulse || motion.matches) return;
            pulses.push({ age: 0 });
            if (pulses.length > MAX_PULSES) pulses.shift();
            wake();
        }
        function leave() { pointer.inside = false; wake(); }
        function up(ev) { if (ev && ev.pointerType && ev.pointerType !== 'mouse') leave(); }
        function onLost(ev) { if (ev && ev.preventDefault) ev.preventDefault(); contextLost = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } }
        function onRestored() { contextLost = false; prog = createProgram(gl); wake(); }
        function onVis() { if (!document.hidden) wake(); }

        window.addEventListener('pointermove', move, { passive: true });
        window.addEventListener('pointerdown', down, { passive: true });
        window.addEventListener('pointerup', up, { passive: true });
        window.addEventListener('pointercancel', up, { passive: true });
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
            setParams: function (p) { s = normalize(p); resizePending = true; wake(); },
            resize: function () { resizePending = true; wake(); },
            setRunning: function (v) {
                v = !!v;
                if (v === running) { if (v) { resizePending = true; wake(); } return; }
                running = v;
                if (running) { resizePending = true; wake(); }
                else if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0; }
            },
            restartIntro: function () {
                opening = (s.intro && !motion.matches) ? 0 : 1;
                wake();
            },
            triggerStrike: function () { if (running) wake(); },
            triggerWarp: function () { if (running) wake(); },
            state: function () {
                return {
                    time: clock, reveal: opening, active: shade.presence, focus: aim.x, lean: aim.y,
                    boost: pulses.length ? 1 : 0, pulses: pulses.length, running: running,
                    size: [canvas.width, canvas.height]
                };
            },
            destroy: function () {
                destroyed = true; running = false;
                if (raf) { cancelAnimationFrame(raf); raf = 0; }
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerdown', down);
                window.removeEventListener('pointerup', up);
                window.removeEventListener('pointercancel', up);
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

    window.MenuLightRays = {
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