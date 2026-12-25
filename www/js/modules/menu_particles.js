/* MenuParticles —— 粒子（React Bits「Particles」）背景的独立实现
   官网：https://reactbits.dev/backgrounds/particles
   参数 / 默认值 / 7 个预设 / 着色器与官网一致；对外接口同 window.MenuLightRays
   （DEFAULTS / SLIDERS / TOGGLES / COLOR_FIELDS / SELECTS / PRESETS / normalize / thumb / createEngine） */
(function () {
    'use strict';

    var PARTICLE_VERTEX = "#version 300 es\nprecision highp float;\nlayout(location = 0) in vec2 aCorner;\nlayout(location = 1) in vec3 aPosition;\nlayout(location = 2) in vec4 aRandom;\nlayout(location = 3) in vec3 aColor;\nuniform mat3 uRotation;\nuniform vec3 uOffset;\nuniform float uSpread;\nuniform float uTime;\nuniform float uCamera;\nuniform float uAspect;\nuniform vec3 uFrame;\nuniform vec2 uView;\nuniform float uRatio;\nuniform float uSize;\nuniform float uRandomness;\nuniform float uBlur;\nuniform float uFocus;\nuniform float uGlow;\nuniform float uTwinkle;\nuniform int uShape;\nuniform int uDrift;\nuniform float uTravel;\nuniform vec4 uPointer;\nuniform int uEffect;\nuniform float uStrength;\nuniform vec4 uBursts[4];\nuniform int uBurstCount;\nuniform float uReveal;\nout vec2 vLocal;\nout float vRadius;\nout float vBlur;\nout float vAlpha;\nout float vHalo;\nout float vSeed;\nout vec3 vColor;\n\nvec3 bob(vec4 r, float t) {\n  return vec3(\n    sin(t * r.z + 6.28 * r.w) * mix(0.1, 1.5, r.x),\n    sin(t * r.y + 6.28 * r.x) * mix(0.1, 1.5, r.w),\n    sin(t * r.w + 6.28 * r.y) * mix(0.1, 1.5, r.z)\n  );\n}\n\nvoid main() {\n  vec3 pos = aPosition * uSpread;\n  pos.z *= 10.0;\n  vec3 wobble = bob(aRandom, uTime);\n  vec3 world = uRotation * pos + uOffset + wobble;\n  float edge = 1.0;\n  if (uDrift == 1 || uDrift == 2) {\n    float span = uSpread * 2.0 + 3.0;\n    float k = mod(aRandom.w * span + uOffset.y + wobble.y + (uDrift == 1 ? uTravel : -uTravel), span);\n    world.y = k - span * 0.5;\n    edge = smoothstep(0.0, span * 0.12, k) * smoothstep(span, span * 0.88, k);\n  } else if (uDrift == 3) {\n    float span = uSpread * 10.0 * 2.0 + 3.0;\n    float k = mod(aRandom.y * span + uOffset.z + wobble.z + uTravel, span);\n    world.z = k - span * 0.5;\n    edge = smoothstep(0.0, span * 0.1, k);\n  }\n  vec3 view = world - vec3(0.0, 0.0, uCamera);\n  float dist = length(view);\n  float ahead = -view.z;\n  if (ahead < 0.10 || ahead > 100.0) {\n    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n    return;\n  }\n  edge *= smoothstep(1.0, 4.0, ahead);\n  vec2 ndc = vec2(view.x * 7.595754 / uAspect, view.y * 7.595754) / ahead;\n  vec2 screen = (ndc * 0.5 + 0.5) * uView;\n  screen = uView * 0.5 + (screen - uView * 0.5) * uFrame.x + uFrame.yz;\n\n  vec2 shift = vec2(0.0);\n  float flash = 0.0;\n  if (uEffect != 0 && uPointer.z > 0.001) {\n    vec2 delta = screen - uPointer.xy;\n    float reach = length(delta);\n    float falloff = exp(-dot(delta, delta) / (uPointer.w * uPointer.w));\n    vec2 away = reach > 0.001 ? delta / reach : vec2(0.0);\n    shift += (uEffect == 1 ? away * uPointer.w * 0.5 : -delta * 0.6) * falloff * uStrength * uPointer.z;\n  }\n  for (int i = 0; i < 4; i++) {\n    if (i >= uBurstCount) break;\n    vec4 burst = uBursts[i];\n    vec2 delta = screen - burst.xy;\n    float reach = length(delta);\n    float wave = exp(-pow((reach - burst.z * 520.0) / 46.0, 2.0));\n    vec2 away = reach > 0.001 ? delta / reach : vec2(0.0);\n    float fade = (1.0 - burst.z) * (1.0 - burst.z) * burst.w;\n    shift += away * wave * fade * 56.0 * smoothstep(0.0, 30.0, reach);\n    flash += wave * fade;\n  }\n  screen += shift;\n\n  float diameter = (uRandomness <= 0.0 ? uSize : uSize * (1.0 + uRandomness * (aRandom.x - 0.5)) / dist) * (1.0 + min(flash, 1.0) * 0.6);\n  float device = diameter * uRatio;\n  float radius = max(diameter, 1.0 / uRatio) * 0.5;\n  float coverage = min(1.0, device * device);\n  float blur = uBlur * max(uFocus - dist, 0.0) / max(dist, 1.0);\n  float halo = uGlow > 0.0 ? radius * 2.5 + 2.0 : 0.0;\n  float extent = radius * (uShape == 3 ? 1.6 : 1.0) + blur + halo + 1.5;\n\n  float twinkle = 1.0 - uTwinkle * 0.6 * (0.5 + 0.5 * sin(uTime * (6.0 + aRandom.y * 14.0) + aRandom.w * 40.0));\n  float far = smoothstep(100.0, 90.0, ahead);\n  float focus = radius / (radius + blur);\n  float reveal = clamp(uReveal * 1.6 - aRandom.z * 0.6, 0.0, 1.0);\n\n  vLocal = aCorner * extent;\n  vRadius = radius;\n  vBlur = blur;\n  vHalo = halo;\n  vSeed = aRandom.y;\n  vAlpha = min(1.0, coverage * twinkle * (1.0 + flash * 1.4)) * far * edge * max(focus, 0.35) * reveal * reveal;\n  vColor = aColor;\n  gl_Position = vec4((screen + aCorner * extent) / uView * 2.0 - 1.0, 0.0, 1.0);\n}";
    var PARTICLE_FRAGMENT = "#version 300 es\nprecision highp float;\nprecision highp int;\nuniform int uShape;\nuniform float uGlow;\nuniform float uRatio;\nuniform float uTime;\nuniform float uSoft;\nuniform float uShimmer;\nuniform float uOpacity;\nin vec2 vLocal;\nin float vRadius;\nin float vBlur;\nin float vAlpha;\nin float vHalo;\nin float vSeed;\nin vec3 vColor;\nout vec4 outColor;\n\nfloat ray(vec2 q, float aa) {\n  float width = 0.14 * max(0.0, 1.0 - q.x);\n  return (1.0 - smoothstep(width - aa, width + aa, q.y)) * step(q.x, 1.0);\n}\n\nvoid main() {\n  float soft = vBlur + 0.7 / uRatio + vRadius * uSoft;\n  float d = length(vLocal);\n  float shape;\n  if (uShape == 1) {\n    float box = max(abs(vLocal.x), abs(vLocal.y));\n    shape = 1.0 - smoothstep(vRadius * 0.86 - soft, vRadius * 0.86 + soft, box);\n  } else if (uShape == 2) {\n    float edge = max(vRadius * 0.22, 0.6 / uRatio);\n    shape = 1.0 - smoothstep(edge - soft, edge + soft, abs(d - vRadius * 0.8));\n  } else if (uShape == 3) {\n    float reach = vRadius * 1.6;\n    vec2 q = abs(vLocal) / max(reach, 0.0001);\n    float aa = soft / max(reach, 0.0001);\n    shape = max(max(ray(q, aa), ray(q.yx, aa)), 1.0 - smoothstep(vRadius * 0.32 - soft, vRadius * 0.32 + soft, d));\n  } else {\n    shape = 1.0 - smoothstep(vRadius - soft, vRadius + soft, d);\n  }\n  float halo = vHalo > 0.0 ? exp(-d / (vHalo * 0.35)) * uGlow * 0.4 : 0.0;\n  float alpha = clamp(shape + halo * (1.0 - shape), 0.0, 1.0) * vAlpha * uOpacity * (1.0 - uSoft);\n  if (alpha < 0.002) discard;\n  vec2 uv = vLocal / max(vRadius * 2.0, 0.0001) + 0.5;\n  vec3 color = clamp(vColor + uShimmer * 0.2 * sin(uv.yxx + uTime + vSeed * 6.28), 0.0, 1.0);\n  outColor = vec4(color * alpha, alpha);\n}";
    var LINE_VERTEX = "#version 300 es\nprecision highp float;\nlayout(location = 0) in vec2 aCorner;\nlayout(location = 1) in vec4 aEnds;\nlayout(location = 2) in vec4 aTint;\nuniform vec2 uView;\nuniform float uRatio;\nuniform float uWidth;\nout float vAcross;\nout float vHalf;\nout vec4 vTint;\n\nvoid main() {\n  vec2 a = aEnds.xy;\n  vec2 b = aEnds.zw;\n  vec2 along = b - a;\n  float span = max(length(along), 0.0001);\n  vec2 normal = vec2(-along.y, along.x) / span;\n  float reach = uWidth * 0.5 + 1.0 / uRatio;\n  vec2 point = mix(a, b, aCorner.x * 0.5 + 0.5) + normal * aCorner.y * reach;\n  vAcross = aCorner.y * reach;\n  vHalf = uWidth * 0.5;\n  vTint = aTint;\n  gl_Position = vec4(point / uView * 2.0 - 1.0, 0.0, 1.0);\n}";
    var LINE_FRAGMENT = "#version 300 es\nprecision highp float;\nuniform float uRatio;\nuniform float uOpacity;\nin float vAcross;\nin float vHalf;\nin vec4 vTint;\nout vec4 outColor;\n\nvoid main() {\n  float edge = 0.6 / uRatio;\n  float cover = 1.0 - smoothstep(vHalf - edge, vHalf + edge, abs(vAcross));\n  float alpha = cover * vTint.a * uOpacity;\n  outColor = vec4(vTint.rgb * alpha, alpha);\n}";

    var SHAPES = { circle: 0, square: 1, ring: 2, sparkle: 3 };
    var EFFECTS = { parallax: 0, repel: 1, attract: 2 };
    var DRIFTS = { none: 0, up: 1, down: 2, forward: 3 };
    var MAX_COUNT = 20000;
    var MAX_LINKED = 900;
    var MAX_LINES = 9000;
    var MAX_BURSTS = 4;
    var DEPTH = 10;
    var FOCAL = 1 / Math.tan((7.5 * Math.PI) / 180);
    var NEAR = 0.1;
    var FAR = 100;
    var INTRO_SECONDS = 1.8;
    var BURST_SECONDS = 1.5;
    var BURST_SPEED = 520;
    var BURST_WIDTH = 46;

    var SHAPE_OPTIONS = [
        { value: 'circle', label: '圆形' },
        { value: 'square', label: '方形' },
        { value: 'ring', label: '圆环' },
        { value: 'sparkle', label: '星芒' }
    ];
    var DRIFT_OPTIONS = [
        { value: 'none', label: '不飘' },
        { value: 'up', label: '向上' },
        { value: 'down', label: '向下' },
        { value: 'forward', label: '向前' }
    ];
    var HOVER_OPTIONS = [
        { value: 'parallax', label: '视差' },
        { value: 'repel', label: '推开' },
        { value: 'attract', label: '吸引' }
    ];

    var DEFAULTS = {
        color1: '#ffffff', color2: '#ffffff', color3: '#ffffff',
        particleCount: 200, particleSpread: 10, particleBaseSize: 100, sizeRandomness: 1, speed: 0.1,
        shape: 'circle', glow: 0.5, twinkle: 0.3, depthOfField: 0, connections: false, connectionDistance: 110,
        drift: 'none', driftSpeed: 1, hoverEffect: 'parallax', particleHoverFactor: 1, hoverRadius: 140,
        cameraDistance: 20, variation: 0, opacity: 1,
        frameZoom: 100, frameX: 0, frameY: 0,
        moveParticlesOnHover: true, clickBurst: true, alphaParticles: false, disableRotation: false,
        intro: true, lightMode: false, portraitFit: true
    };

    // 前 15 个与官网 Particles 演示页的滑块范围 / 顺序一致；后 3 个是「显示区域」取景（竖屏适配 + 缩放 / 平移）
    var SLIDERS = [
        { k: 'particleCount', label: '数量', min: 10, max: 4000, step: 10, int: true },
        { k: 'particleSpread', label: '扩散范围', min: 2, max: 30, step: 0.5, fmt: 'x' },
        { k: 'particleBaseSize', label: '粒子大小', min: 20, max: 400, step: 5 },
        { k: 'sizeRandomness', label: '大小随机', min: 0.1, max: 2, step: 0.05, fmt: 'x' },
        { k: 'speed', label: '漂浮速度', min: 0, max: 1, step: 0.01, fmt: 'x' },
        { k: 'glow', label: '光晕', min: 0, max: 2, step: 0.05, fmt: 'x' },
        { k: 'twinkle', label: '闪烁', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'depthOfField', label: '景深虚化', min: 0, max: 1.5, step: 0.05, fmt: 'x' },
        { k: 'driftSpeed', label: '漂移速度', min: 0, max: 4, step: 0.05, fmt: 'x' },
        { k: 'connectionDistance', label: '连线距离', min: 40, max: 240, step: 5, unit: 'px' },
        { k: 'particleHoverFactor', label: '效果强度', min: 0, max: 4, step: 0.05, fmt: 'x' },
        { k: 'hoverRadius', label: '作用半径', min: 40, max: 400, step: 5, unit: 'px' },
        { k: 'cameraDistance', label: '相机距离', min: 6, max: 60, step: 1, int: true },
        { k: 'variation', label: '布局变化', min: 0, max: 20, step: 1, int: true },
        { k: 'opacity', label: '整体不透明度', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'frameZoom', label: '画面缩放', min: 50, max: 200, step: 5, unit: '%' },
        { k: 'frameX', label: '左右位置', min: -100, max: 100, step: 5, unit: '%' },
        { k: 'frameY', label: '上下位置', min: -100, max: 100, step: 5, unit: '%' }
    ];
    var TOGGLES = [
        { k: 'connections', label: '连线', note: '把靠得近的粒子用细线连起来，像星座一样' },
        { k: 'moveParticlesOnHover', label: '手指跟随', note: '手指移动时整片粒子跟着动' },
        { k: 'clickBurst', label: '点击光波', note: '点一下屏幕，一圈光波把粒子往外推' },
        { k: 'alphaParticles', label: '柔和粒子', note: '粒子画得更柔、更透一点' },
        { k: 'disableRotation', label: '停止旋转', note: '关掉整片星场慢慢的转动' },
        { k: 'intro', label: '进场动画', note: '进入页面时粒子从远处飞进来' },
        { k: 'lightMode', label: '浅色模式', note: '白底上用：粒子变成深色墨点' },
        { k: 'portraitFit', label: '竖屏适配', note: '竖屏时把画面横向铺开，粒子和连线能看到更多' }
    ];
    var COLOR_FIELDS = [
        { k: 'color1', label: '颜色 1' },
        { k: 'color2', label: '颜色 2' },
        { k: 'color3', label: '颜色 3' }
    ];
    var COLOR_FIELD = COLOR_FIELDS[0];
    var SELECTS = [
        { k: 'shape', label: '形状', options: SHAPE_OPTIONS },
        { k: 'drift', label: '漂移方向', options: DRIFT_OPTIONS },
        { k: 'hoverEffect', label: '手指效果', options: HOVER_OPTIONS }
    ];

    /* ---------- 官网内置预设（与 reactbits.dev Particles 演示页的 7 个预设一致） ---------- */
    // 和官网一样：换预设会把所有参数先恢复默认再套用该预设的数值
    var PRESETS = [
        { value: 'classic', label: '经典', params: {} },
        { value: 'constellation', label: '星座', params: { connections: true, particleCount: 220, particleSpread: 12, hoverEffect: 'repel', glow: 0.4, twinkle: 0.2 } },
        { value: 'bokeh', label: '光斑', params: { color1: '#ffd9a8', color2: '#ff9e7a', color3: '#ffffff', particleCount: 260, particleBaseSize: 140, depthOfField: 1.1, glow: 0.9 } },
        { value: 'fireflies', label: '萤火虫', params: { color1: '#f4ff8a', color2: '#c6ff6b', color3: '#ffe28a', particleCount: 260, particleBaseSize: 170, sizeRandomness: 0.8, speed: 0.25, glow: 1.6, twinkle: 0.9, drift: 'up', driftSpeed: 0.6 } },
        { value: 'snow', label: '飘雪', params: { particleCount: 1400, particleBaseSize: 55, glow: 0.2, twinkle: 0, drift: 'down', driftSpeed: 0.8, alphaParticles: true, disableRotation: true } },
        { value: 'warp', label: '穿梭', params: { color1: '#ffffff', color2: '#bcd4ff', color3: '#ffffff', particleCount: 1600, particleBaseSize: 45, glow: 0.6, twinkle: 0, drift: 'forward', driftSpeed: 1.2 } },
        { value: 'stardust', label: '星尘', params: { color1: '#ffffff', color2: '#d8e4ff', color3: '#fff1d6', particleCount: 420, particleBaseSize: 120, shape: 'sparkle', glow: 0.9, twinkle: 0.7 } }
    ];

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

    function presetParams(name) {
        var out = clone(DEFAULTS);
        var def = null;
        for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].value === name) { def = PRESETS[i]; break; }
        if (!def) return normalize(out);
        for (var k in def.params) { if (Object.prototype.hasOwnProperty.call(def.params, k)) out[k] = def.params[k]; }
        return normalize(out);
    }
    function sameVal(a, b) {
        if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-4;
        return a === b;
    }
    // 当前参数对得上哪个预设（整组参数都对上才算；对不上返回 ''）
    function matchPreset(p) {
        var s = normalize(p);
        for (var i = 0; i < PRESETS.length; i++) {
            var exp = presetParams(PRESETS[i].value);
            var ok = true;
            for (var k in DEFAULTS) {
                if (!Object.prototype.hasOwnProperty.call(DEFAULTS, k)) continue;
                if (!sameVal(exp[k], s[k])) { ok = false; break; }
            }
            if (ok) return PRESETS[i].value;
        }
        return '';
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
        out.color1 = normColor(out.color1, DEFAULTS.color1);
        out.color2 = normColor(out.color2, DEFAULTS.color2);
        out.color3 = normColor(out.color3, DEFAULTS.color3);
        if (!Object.prototype.hasOwnProperty.call(SHAPES, out.shape)) out.shape = DEFAULTS.shape;
        if (!Object.prototype.hasOwnProperty.call(DRIFTS, out.drift)) out.drift = DEFAULTS.drift;
        if (!Object.prototype.hasOwnProperty.call(EFFECTS, out.hoverEffect)) out.hoverEffect = DEFAULTS.hoverEffect;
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
    // 官网浅色模式：把颜色压成深色墨点
    function ink(rgb) {
        var linear = rgb.map(function (v) { return Math.pow(v, 2.2); });
        var tone = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
        var depth = Math.min(1, 0.06 / Math.max(tone, 0.0001));
        return linear.map(function (v) { return Math.pow(v * depth, 1 / 2.2); });
    }
    function easeOut(t) { var x = clamp(t, 0, 1); return 1 - Math.pow(1 - x, 3); }
    function wrapVal(value, span) { return ((value % span) + span) % span; }
    function seeded(seed) {
        var state = seed >>> 0;
        return function () {
            state = (state + 0x6d2b79f5) >>> 0;
            var t = state;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /* ---------- 缩略图：2D 画一团彩色粒子（连线 / 星芒 / 光晕都画出来） ---------- */
    function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function rgba(c, a) { return 'rgba(' + Math.round(clamp(c[0], 0, 1) * 255) + ',' + Math.round(clamp(c[1], 0, 1) * 255) + ',' + Math.round(clamp(c[2], 0, 1) * 255) + ',' + clamp(a, 0, 1).toFixed(3) + ')'; }
    function thumb(params) {
        var p = normalize(params);
        var S = 128, c = document.createElement('canvas');
        c.width = S; c.height = S;
        var g = c.getContext('2d');
        if (!g) return '';
        var light = !!p.lightMode;
        var raw = [toRgb(p.color1), toRgb(p.color2), toRgb(p.color3)];
        var sw = raw.map(function (rgb) { return light ? ink(rgb) : rgb; });
        g.fillStyle = light ? '#eef2f8' : '#04050a';
        g.fillRect(0, 0, S, S);
        var rnd = seeded(Math.round(p.variation) * 7919 + 101);
        var count = Math.round(40 + 26 * Math.log2(1 + Math.round(p.particleCount) / 80));
        count = Math.max(26, Math.min(96, count));
        var spread = clamp(p.particleSpread, 2, 30);
        var disk = S * clamp(0.14 + 0.36 * (spread / 30), 0.16, 0.46);
        var open = clamp(0.4 + 0.7 * p.opacity, 0, 1);
        var glowK = clamp(p.glow, 0, 2);
        var dots = [];
        var i;
        for (i = 0; i < count; i++) {
            var ang = rnd() * Math.PI * 2;
            var rr = Math.pow(rnd(), 0.58) * disk;
            var x = S / 2 + Math.cos(ang) * rr;
            var y = S / 2 + Math.sin(ang) * rr * 0.92;
            var near = 0.55 + 0.75 * rnd();
            var col = sw[Math.floor(rnd() * sw.length)];
            var sizeK = clamp(p.particleBaseSize / 100, 0.25, 3.2);
            var vary = 1 + (p.sizeRandomness - 0.1) * 0.55 * (rnd() - 0.5);
            var rad = clamp(0.75 + sizeK * 1.65 * vary * near, 0.55, 11);
            var tw = 1 - clamp(p.twinkle, 0, 1) * 0.45 * (0.5 + 0.5 * Math.sin(rnd() * 6.28));
            var alpha = clamp((0.5 + 0.5 * near) * tw * open, 0.08, 1);
            dots.push({ x: x, y: y, r: rad, c: col, a: alpha, z: near });
        }
        dots.sort(function (a, b) { return a.z - b.z; });
        if (!light) g.globalCompositeOperation = 'lighter';
        // 连线的先画（在粒子后面）
        if (p.connections) {
            var reach = clamp((0.24 * S) * (p.connectionDistance / 110), 8, 70);
            var lim = dots.length > 56 ? 56 : dots.length;
            g.lineWidth = 0.8;
            for (i = 0; i < lim; i++) {
                for (var j = i + 1; j < lim; j++) {
                    var dx = dots[i].x - dots[j].x, dy = dots[i].y - dots[j].y;
                    var dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist > reach) continue;
                    var fade = 1 - dist / reach;
                    var lc = mix3(dots[i].c, dots[j].c, 0.5);
                    g.strokeStyle = rgba(lc, 0.42 * fade * fade * Math.min(dots[i].a, dots[j].a) * open);
                    g.beginPath(); g.moveTo(dots[i].x, dots[i].y); g.lineTo(dots[j].x, dots[j].y); g.stroke();
                }
            }
        }
        var dof = clamp(p.depthOfField, 0, 1.5);
        for (i = 0; i < dots.length; i++) {
            var d = dots[i];
            var rr2 = d.r * (1 + dof * 0.55 * d.z);
            var aa = d.a * (1 - Math.min(0.55, dof * 0.3));
            if (glowK > 0.01) {
                var hr = rr2 * (2.4 + glowK * 1.7) + 1.5;
                var gr = g.createRadialGradient(d.x, d.y, 0, d.x, d.y, hr);
                gr.addColorStop(0, rgba(d.c, aa * 0.5 * Math.min(1.4, glowK) * (light ? 0.4 : 1)));
                gr.addColorStop(0.45, rgba(d.c, aa * 0.16 * Math.min(1.4, glowK)));
                gr.addColorStop(1, rgba(d.c, 0));
                g.fillStyle = gr;
                g.beginPath(); g.arc(d.x, d.y, hr, 0, Math.PI * 2); g.fill();
            }
            var fill = rgba(d.c, aa);
            if (p.shape === 'square') {
                g.fillStyle = fill;
                g.fillRect(d.x - rr2 * 0.75, d.y - rr2 * 0.75, rr2 * 1.5, rr2 * 1.5);
            } else if (p.shape === 'ring') {
                g.strokeStyle = fill;
                g.lineWidth = Math.max(0.7, rr2 * 0.42);
                g.beginPath(); g.arc(d.x, d.y, rr2 * 0.82, 0, Math.PI * 2); g.stroke();
            } else if (p.shape === 'sparkle') {
                g.fillStyle = fill;
                var L = rr2 * 1.75, W = Math.max(0.6, rr2 * 0.34);
                g.beginPath();
                g.moveTo(d.x, d.y - L); g.lineTo(d.x + W, d.y); g.lineTo(d.x, d.y + L); g.lineTo(d.x - W, d.y); g.closePath(); g.fill();
                g.beginPath();
                g.moveTo(d.x - L, d.y); g.lineTo(d.x, d.y - W); g.lineTo(d.x + L, d.y); g.lineTo(d.x, d.y + W); g.closePath(); g.fill();
                g.beginPath(); g.arc(d.x, d.y, Math.max(0.5, rr2 * 0.34), 0, Math.PI * 2); g.fill();
            } else {
                g.fillStyle = fill;
                g.beginPath(); g.arc(d.x, d.y, rr2, 0, Math.PI * 2); g.fill();
            }
        }
        g.globalCompositeOperation = 'source-over';
        return c.toDataURL('image/png');
    }

    /* ---------- 引擎（WebGL2：官网着色器原样，实例化画粒子 + 连线） ---------- */
    function compile(gl, type, source) {
        var sh = gl.createShader(type);
        if (!sh) return null;
        gl.shaderSource(sh, source);
        gl.compileShader(sh);
        if (gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return sh;
        try { console.warn('[Particles] shader:', gl.getShaderInfoLog(sh)); } catch (e) { /* ignore */ }
        gl.deleteShader(sh);
        return null;
    }
    function link(gl, vertexSource, fragmentSource) {
        var vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
        var fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
        var program = gl.createProgram();
        if (!vertex || !fragment || !program) return null;
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
        var uniforms = {};
        var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
        for (var i = 0; i < count; i++) {
            var info = gl.getActiveUniform(program, i);
            if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
        }
        return { program: program, uniforms: uniforms };
    }

    function derived(p) {
        return {
            count: clamp(Math.round(p.particleCount), 1, MAX_COUNT),
            spread: Math.max(0.1, p.particleSpread),
            speed: p.speed,
            colors: [p.color1, p.color2, p.color3],
            mouse: !!p.moveParticlesOnHover,
            hoverFactor: Math.max(0, p.particleHoverFactor),
            soft: !!p.alphaParticles,
            size: Math.max(0, p.particleBaseSize),
            randomness: Math.max(0, p.sizeRandomness),
            camera: Math.max(1, p.cameraDistance),
            rotate: !p.disableRotation,
            shape: SHAPES[p.shape] || 0,
            glow: Math.max(0, p.glow),
            twinkle: clamp(p.twinkle, 0, 1),
            depthOfField: Math.max(0, p.depthOfField),
            connections: !!p.connections,
            connectionDistance: Math.max(10, p.connectionDistance),
            hoverEffect: EFFECTS[p.hoverEffect] || 0,
            hoverRadius: Math.max(20, p.hoverRadius),
            clickBurst: !!p.clickBurst,
            drift: DRIFTS[p.drift] || 0,
            driftSpeed: p.driftSpeed,
            variation: Math.max(0, Math.round(p.variation)),
            intro: !!p.intro,
            opacity: clamp(p.opacity, 0, 1),
            lightMode: !!p.lightMode,
            zoom: clamp(p.frameZoom, 50, 200) / 100,
            panX: clamp(p.frameX, -100, 100) / 100 * 0.5,
            panY: clamp(p.frameY, -100, 100) / 100 * 0.5,
            portraitFit: !!p.portraitFit
        };
    }

    function fallbackEngine(canvas, setS) {
        return {
            fallback: true,
            setParams: function (p) { setS(normalize(p)); },
            resize: function () { }, setRunning: function () { }, restartIntro: function () { },
            triggerStrike: function () { }, triggerWarp: function () { },
            state: function () { return { running: false, size: [canvas.width, canvas.height], time: 0, reveal: 0, active: 0, focus: 0.5, lean: 0.5, boost: 0, pulses: 0, lines: 0, count: 0, visible: 0, frame: { aspect: 1, usedAspect: 1, zoom: 1, panX: 0, panY: 0, portraitFit: true }, fallback: true }; },
            destroy: function () { }
        };
    }

    function createEngine(canvas, initial) {
        var s = normalize(initial);
        var gl = null;
        try {
            gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
        } catch (e) { gl = null; }
        if (!gl) return fallbackEngine(canvas, function (p) { s = normalize(p); });

        var motion = { matches: false };
        try { motion = window.matchMedia('(prefers-reduced-motion: reduce)'); } catch (e) { motion = { matches: false }; }
        var reduce = !!motion.matches;

        var dots = null, lines = null;
        var corners = null, positionBuffer = null, randomBuffer = null, colorBuffer = null, dotVao = null;
        var lineBuffer = null, lineVao = null;
        var lineData = new Float32Array(MAX_LINES * 8);
        var view = { width: 1, height: 1, ratio: 1 };
        var pointer = { x: 0, y: 0, sx: 0, sy: 0, nx: 0, ny: 0, inside: false, active: 0 };
        var state = { clock: 0, spin: 0, travel: 0, offsetX: 0, offsetY: 0, reveal: s.intro && !reduce ? 0 : 1 };
        var bursts = [];
        var packedBursts = new Float32Array(MAX_BURSTS * 4);
        var cloud = { key: '', count: 0, positions: new Float32Array(0), randoms: new Float32Array(0), colors: new Float32Array(0) };
        var screen = { x: new Float32Array(0), y: new Float32Array(0), ahead: new Float32Array(0), alpha: new Float32Array(0) };
        var lastLines = 0, lastVisible = 0;
        var raf = 0, last = 0, visible = true, running = false, destroyed = false, contextLost = false, resizePending = false;

        function setupGL() {
            dots = link(gl, PARTICLE_VERTEX, PARTICLE_FRAGMENT);
            lines = link(gl, LINE_VERTEX, LINE_FRAGMENT);
            if (!dots || !lines) return false;
            corners = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, corners);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

            positionBuffer = gl.createBuffer();
            randomBuffer = gl.createBuffer();
            colorBuffer = gl.createBuffer();
            dotVao = gl.createVertexArray();
            gl.bindVertexArray(dotVao);
            gl.bindBuffer(gl.ARRAY_BUFFER, corners);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            function attach(buffer, location, width) {
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.enableVertexAttribArray(location);
                gl.vertexAttribPointer(location, width, gl.FLOAT, false, 0, 0);
                gl.vertexAttribDivisor(location, 1);
            }
            attach(positionBuffer, 1, 3);
            attach(randomBuffer, 2, 4);
            attach(colorBuffer, 3, 3);

            lineBuffer = gl.createBuffer();
            lineVao = gl.createVertexArray();
            gl.bindVertexArray(lineVao);
            gl.bindBuffer(gl.ARRAY_BUFFER, corners);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, lineData.byteLength, gl.DYNAMIC_DRAW);
            gl.enableVertexAttribArray(1);
            gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
            gl.vertexAttribDivisor(1, 1);
            gl.enableVertexAttribArray(2);
            gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
            gl.vertexAttribDivisor(2, 1);
            gl.bindVertexArray(null);
            cloud.key = '';
            return true;
        }
        if (!setupGL()) return fallbackEngine(canvas, function (p) { s = normalize(p); });

        function rebuild(d) {
            var key = d.count + '|' + d.variation + '|' + d.colors.join(',') + '|' + (d.lightMode ? 1 : 0);
            if (key === cloud.key) return;
            cloud.key = key;
            var next = seeded(d.variation * 7919 + 1);
            var total = d.count;
            var positions = new Float32Array(total * 3);
            var randoms = new Float32Array(total * 4);
            var tints = new Float32Array(total * 3);
            var swatches = d.colors.map(function (value) { return d.lightMode ? ink(toRgb(value)) : toRgb(value); });
            for (var i = 0; i < total; i++) {
                var x, y, z, len;
                do {
                    x = next() * 2 - 1;
                    y = next() * 2 - 1;
                    z = next() * 2 - 1;
                    len = x * x + y * y + z * z;
                } while (len > 1 || len === 0);
                var r = Math.cbrt(next());
                positions[i * 3] = x * r; positions[i * 3 + 1] = y * r; positions[i * 3 + 2] = z * r;
                var r0 = next(), r1 = next(), r2 = next(), r3 = next();
                randoms[i * 4] = r0; randoms[i * 4 + 1] = r1; randoms[i * 4 + 2] = r2; randoms[i * 4 + 3] = r3;
                var tint = swatches[Math.floor(next() * swatches.length)];
                tints[i * 3] = tint[0]; tints[i * 3 + 1] = tint[1]; tints[i * 3 + 2] = tint[2];
            }
            cloud.count = total;
            cloud.positions = positions;
            cloud.randoms = randoms;
            cloud.colors = tints;
            var linked = Math.min(total, MAX_LINKED);
            screen.x = new Float32Array(linked);
            screen.y = new Float32Array(linked);
            screen.ahead = new Float32Array(linked);
            screen.alpha = new Float32Array(linked);
            gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
            gl.bindBuffer(gl.ARRAY_BUFFER, randomBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, randoms, gl.STATIC_DRAW);
            gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, tints, gl.STATIC_DRAW);
        }

        function rotationOf(d) {
            var elapsed = state.clock * 1000;
            var x = d.rotate ? Math.sin(elapsed * 0.0002) * 0.1 : 0;
            var y = d.rotate ? Math.cos(elapsed * 0.0005) * 0.15 : 0;
            var z = d.rotate ? state.spin : 0;
            var sx = Math.sin(x), cx = Math.cos(x), sy = Math.sin(y), cy = Math.cos(y), sz = Math.sin(z), cz = Math.cos(z);
            return [
                cy * cz + sy * sx * sz,
                cx * sz,
                -sy * cz + cy * sx * sz,
                -cy * sz + sy * sx * cz,
                cx * cz,
                sy * sz + cy * sx * cz,
                sy * cx,
                -sx,
                cy * cx
            ];
        }
        function offsetOf() { return [state.offsetX, state.offsetY, -(1 - easeOut(state.reveal)) * 70]; }

        function project(d, matrix) {
            var total = Math.min(cloud.count, MAX_LINKED);
            var off = offsetOf();
            var ox = off[0], oy = off[1], oz = off[2];
            var aspect = view.width / view.height;
            // 竖屏适配：竖屏（宽高比 < 1）时按正方形取景，横向能铺开更多粒子和连线；关掉则完全按官网原比例
            var frameAspect = d.portraitFit ? Math.max(aspect, 1) : aspect;
            var zoom = d.zoom;
            var centerX = view.width * 0.5, centerY = view.height * 0.5;
            var panX = d.panX * view.width;
            var panY = -d.panY * view.height;
            var visible = 0;
            var time = state.clock;
            var radius = d.hoverRadius;
            var active = d.hoverEffect !== 0 ? pointer.active : 0;
            var spanY = d.spread * 2 + 3;
            var spanZ = d.spread * DEPTH * 2 + 3;
            for (var i = 0; i < total; i++) {
                var px = cloud.positions[i * 3] * d.spread;
                var py = cloud.positions[i * 3 + 1] * d.spread;
                var pz = cloud.positions[i * 3 + 2] * d.spread * DEPTH;
                var r0 = cloud.randoms[i * 4];
                var r1 = cloud.randoms[i * 4 + 1];
                var r2 = cloud.randoms[i * 4 + 2];
                var r3 = cloud.randoms[i * 4 + 3];
                var bobX = Math.sin(time * r2 + 6.28 * r3) * (0.1 + 1.4 * r0);
                var bobY = Math.sin(time * r1 + 6.28 * r0) * (0.1 + 1.4 * r3);
                var bobZ = Math.sin(time * r3 + 6.28 * r1) * (0.1 + 1.4 * r2);
                var wx = matrix[0] * px + matrix[3] * py + matrix[6] * pz + ox + bobX;
                var wy = matrix[1] * px + matrix[4] * py + matrix[7] * pz + oy + bobY;
                var wz = matrix[2] * px + matrix[5] * py + matrix[8] * pz + oz + bobZ;
                var edge = 1;
                if (d.drift === 1 || d.drift === 2) {
                    var k = wrapVal(r3 * spanY + oy + bobY + (d.drift === 1 ? state.travel : -state.travel), spanY);
                    wy = k - spanY / 2;
                    var low = clamp(k / (spanY * 0.12), 0, 1);
                    var high = clamp((spanY - k) / (spanY * 0.12), 0, 1);
                    edge = low * low * (3 - 2 * low) * high * high * (3 - 2 * high);
                } else if (d.drift === 3) {
                    var kz = wrapVal(r1 * spanZ + oz + bobZ + state.travel, spanZ);
                    wz = kz - spanZ / 2;
                    var fresh = clamp(kz / (spanZ * 0.1), 0, 1);
                    edge = fresh * fresh * (3 - 2 * fresh);
                }
                var ahead = d.camera - wz;
                if (ahead < NEAR || ahead > FAR) {
                    screen.alpha[i] = 0;
                    continue;
                }
                var close = clamp((ahead - 1) / 3, 0, 1);
                edge *= close * close * (3 - 2 * close);
                var sxp = ((wx * FOCAL) / frameAspect / ahead) * 0.5 * view.width + view.width / 2;
                var syp = ((wy * FOCAL) / ahead) * 0.5 * view.height + view.height / 2;
                sxp = centerX + (sxp - centerX) * zoom + panX;
                syp = centerY + (syp - centerY) * zoom + panY;
                var dx = 0;
                var dy = 0;
                if (active > 0.001) {
                    var ex = sxp - pointer.sx;
                    var ey = syp - pointer.sy;
                    var reach = Math.hypot(ex, ey);
                    var falloff = Math.exp(-(ex * ex + ey * ey) / (radius * radius)) * d.hoverFactor * active;
                    if (d.hoverEffect === 1 && reach > 0.001) {
                        dx += (ex / reach) * radius * 0.5 * falloff;
                        dy += (ey / reach) * radius * 0.5 * falloff;
                    } else if (d.hoverEffect === 2) {
                        dx -= ex * 0.6 * falloff;
                        dy -= ey * 0.6 * falloff;
                    }
                }
                for (var b = 0; b < bursts.length; b++) {
                    var burst = bursts[b];
                    var progress = burst.age / BURST_SECONDS;
                    var bex = sxp - burst.x;
                    var bey = syp - burst.y;
                    var breach = Math.hypot(bex, bey);
                    if (breach < 0.001) continue;
                    var wave = Math.exp(-Math.pow((breach - progress * BURST_SPEED) / BURST_WIDTH, 2));
                    var ramp = clamp(breach / 30, 0, 1);
                    var push = wave * (1 - progress) * (1 - progress) * 56 * ramp * ramp * (3 - 2 * ramp);
                    dx += (bex / breach) * push;
                    dy += (bey / breach) * push;
                }
                sxp += dx;
                syp += dy;
                var far = clamp((FAR - ahead) / (FAR - FAR * 0.9), 0, 1);
                var reveal = clamp(state.reveal * 1.6 - r2 * 0.6, 0, 1);
                screen.x[i] = sxp;
                screen.y[i] = syp;
                screen.ahead[i] = ahead;
                var av = far * far * (3 - 2 * far) * edge * reveal * reveal;
                screen.alpha[i] = av;
                if (av > 0.02 && sxp >= 0 && sxp <= view.width && syp >= 0 && syp <= view.height) visible++;
            }
            lastVisible = visible;
            return total;
        }

        function buildLines(d, matrix) {
            var total = project(d, matrix);
            var reach = d.connectionDistance;
            var columns = Math.max(1, Math.ceil(view.width / reach) + 2);
            var buckets = {};
            for (var i = 0; i < total; i++) {
                if (screen.alpha[i] < 0.02) continue;
                var key = (Math.floor(screen.y[i] / reach) + 1) * columns + Math.floor(screen.x[i] / reach) + 1;
                if (buckets[key]) buckets[key].push(i);
                else buckets[key] = [i];
            }
            var lineCount = 0;
            var limit = reach * reach;
            var offsets = [0, 1, columns - 1, columns, columns + 1];
            for (var bk in buckets) {
                if (!Object.prototype.hasOwnProperty.call(buckets, bk)) continue;
                var members = buckets[bk];
                var baseKey = Number(bk);
                for (var oi = 0; oi < offsets.length; oi++) {
                    var offset = offsets[oi];
                    var others = offset === 0 ? members : buckets[baseKey + offset];
                    if (!others) continue;
                    for (var a = 0; a < members.length; a++) {
                        var ia = members[a];
                        for (var b = offset === 0 ? a + 1 : 0; b < others.length; b++) {
                            var ib = others[b];
                            var dx = screen.x[ia] - screen.x[ib];
                            var dy = screen.y[ia] - screen.y[ib];
                            var gap = dx * dx + dy * dy;
                            if (gap > limit) continue;
                            var layer = clamp(1 - Math.abs(screen.ahead[ia] - screen.ahead[ib]) / 18, 0, 1);
                            if (layer <= 0) continue;
                            if (lineCount >= MAX_LINES) return lineCount;
                            var fade = 1 - Math.sqrt(gap) / reach;
                            var base = lineCount * 8;
                            lineData[base] = screen.x[ia];
                            lineData[base + 1] = screen.y[ia];
                            lineData[base + 2] = screen.x[ib];
                            lineData[base + 3] = screen.y[ib];
                            lineData[base + 4] = (cloud.colors[ia * 3] + cloud.colors[ib * 3]) / 2;
                            lineData[base + 5] = (cloud.colors[ia * 3 + 1] + cloud.colors[ib * 3 + 1]) / 2;
                            lineData[base + 6] = (cloud.colors[ia * 3 + 2] + cloud.colors[ib * 3 + 2]) / 2;
                            lineData[base + 7] = fade * fade * layer * 0.7 * Math.min(screen.alpha[ia], screen.alpha[ib]);
                            lineCount++;
                        }
                    }
                }
            }
            return lineCount;
        }

        function render(d) {
            rebuild(d);
            var matrix = rotationOf(d);
            var off = offsetOf();
            var ox = off[0], oy = off[1], oz = off[2];
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

            var lineCount = 0;
            if (d.connections) {
                lineCount = buildLines(d, matrix);
                if (lineCount) {
                    gl.useProgram(lines.program);
                    gl.bindVertexArray(lineVao);
                    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
                    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineData.subarray(0, lineCount * 8));
                    gl.uniform2f(lines.uniforms.uView, view.width, view.height);
                    gl.uniform1f(lines.uniforms.uRatio, view.ratio);
                    gl.uniform1f(lines.uniforms.uWidth, 1);
                    gl.uniform1f(lines.uniforms.uOpacity, d.opacity);
                    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lineCount);
                }
            }
            lastLines = lineCount;

            var u = dots.uniforms;
            var burstCount = 0;
            for (var bi = bursts.length - 1; bi >= 0 && burstCount < MAX_BURSTS; bi--) {
                packedBursts[burstCount * 4] = bursts[bi].x;
                packedBursts[burstCount * 4 + 1] = bursts[bi].y;
                packedBursts[burstCount * 4 + 2] = bursts[bi].age / BURST_SECONDS;
                packedBursts[burstCount * 4 + 3] = 1;
                burstCount++;
            }
            gl.useProgram(dots.program);
            gl.bindVertexArray(dotVao);
            gl.uniformMatrix3fv(u.uRotation, false, matrix);
            gl.uniform3f(u.uOffset, ox, oy, oz);
            gl.uniform1f(u.uSpread, d.spread);
            gl.uniform1f(u.uTime, state.clock);
            gl.uniform1f(u.uCamera, d.camera);
            gl.uniform1f(u.uAspect, d.portraitFit ? Math.max(view.width / view.height, 1) : (view.width / view.height));
            gl.uniform3f(u.uFrame, d.zoom, d.panX * view.width, -d.panY * view.height);
            gl.uniform2f(u.uView, view.width, view.height);
            gl.uniform1f(u.uRatio, view.ratio);
            gl.uniform1f(u.uSize, d.size);
            gl.uniform1f(u.uRandomness, d.randomness);
            gl.uniform1f(u.uBlur, d.depthOfField * 14);
            gl.uniform1f(u.uFocus, d.camera + 14);
            gl.uniform1f(u.uGlow, d.lightMode ? d.glow * 0.3 : d.glow);
            gl.uniform1f(u.uTwinkle, d.twinkle);
            gl.uniform1i(u.uShape, d.shape);
            gl.uniform1i(u.uDrift, d.drift);
            gl.uniform1f(u.uTravel, state.travel);
            gl.uniform4f(u.uPointer, pointer.sx, pointer.sy, pointer.active, d.hoverRadius);
            gl.uniform1i(u.uEffect, d.hoverEffect);
            gl.uniform1f(u.uStrength, d.hoverFactor);
            gl.uniform4fv(u.uBursts, packedBursts);
            gl.uniform1i(u.uBurstCount, burstCount);
            gl.uniform1f(u.uReveal, state.reveal);
            gl.uniform1f(u.uSoft, d.soft ? 0.2 : 0);
            gl.uniform1f(u.uShimmer, d.lightMode ? 0 : 1);
            gl.uniform1f(u.uOpacity, d.opacity);
            if (cloud.count > 0) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cloud.count);
            gl.bindVertexArray(null);
        }

        function resizeToCanvas() {
            if (destroyed) return false;
            var width = canvas.clientWidth || 0, height = canvas.clientHeight || 0;
            if ((!width || !height) && canvas.getBoundingClientRect) {
                var rc = canvas.getBoundingClientRect();
                width = width || rc.width; height = height || rc.height;
            }
            if (!width || !height) return false;
            var ratio = Math.min(window.devicePixelRatio || 1, 2);
            view.width = width;
            view.height = height;
            canvas.width = Math.max(1, Math.round(width * ratio));
            canvas.height = Math.max(1, Math.round(height * ratio));
            view.ratio = canvas.width / width;
            return true;
        }

        function tick(now) {
            raf = 0;
            if (destroyed || !running || !visible || document.hidden || contextLost) return;
            if (resizePending) {
                if (!resizeToCanvas()) return;
                resizePending = false;
                last = 0;
            }
            var d = derived(s);
            var dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
            last = now;
            var motionK = reduce ? 0 : 1;
            var pace = dt * d.speed * motionK;
            state.clock += pace;
            if (d.rotate) state.spin += pace * 0.6;
            state.travel += dt * d.driftSpeed * motionK * (d.drift === 3 ? 6 : 0.9);

            var engaged = d.mouse && pointer.inside && !reduce;
            var follow = 1 - Math.exp(-dt / 0.35);
            var parallax = engaged && d.hoverEffect === 0 ? d.hoverFactor : 0;
            state.offsetX += (-pointer.nx * parallax - state.offsetX) * follow;
            state.offsetY += (-pointer.ny * parallax - state.offsetY) * follow;
            pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt / 0.06));
            pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt / 0.06));
            pointer.active += ((engaged ? 1 : 0) - pointer.active) * (1 - Math.exp(-dt / 0.2));

            for (var i = bursts.length - 1; i >= 0; i--) {
                bursts[i].age += dt;
                if (bursts[i].age >= BURST_SECONDS) bursts.splice(i, 1);
            }
            if (!d.intro || reduce) state.reveal = 1;
            else if (state.reveal < 1) state.reveal = Math.min(1, state.reveal + dt / INTRO_SECONDS);

            render(d);

            var drifting = d.drift !== 0 && d.driftSpeed > 0;
            var still = d.speed <= 0 && !drifting && state.reveal >= 1 && bursts.length === 0 &&
                !(d.mouse && pointer.inside) && pointer.active < 0.001 &&
                Math.abs(state.offsetX) < 0.0005 && Math.abs(state.offsetY) < 0.0005;
            if (!still && running && visible && !document.hidden && !contextLost) raf = requestAnimationFrame(tick);
        }
        function wake() {
            if (destroyed || raf || !running || !visible || document.hidden || contextLost) return;
            last = 0;
            raf = requestAnimationFrame(tick);
        }

        function locate(ev) {
            var rect = canvas.getBoundingClientRect();
            var x = ev.clientX - rect.left;
            var y = ev.clientY - rect.top;
            var wasInside = pointer.inside;
            pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
            pointer.x = x;
            pointer.y = rect.height - y;
            pointer.nx = (x / Math.max(1, rect.width)) * 2 - 1;
            pointer.ny = -((y / Math.max(1, rect.height)) * 2 - 1);
            if (pointer.inside && !wasInside) { pointer.sx = pointer.x; pointer.sy = pointer.y; }
        }
        function onMove(ev) {
            if (destroyed) return;
            locate(ev);
            wake();
        }
        function onDown(ev) {
            if (destroyed) return;
            var d = derived(s);
            locate(ev);
            if (!pointer.inside || !d.clickBurst || reduce) return;
            bursts.push({ x: pointer.x, y: pointer.y, age: 0 });
            if (bursts.length > MAX_BURSTS) bursts.shift();
            wake();
        }
        function onUp(ev) { if (ev && ev.pointerType && ev.pointerType !== 'mouse') pointer.inside = false; wake(); }
        function onLeave() { pointer.inside = false; wake(); }
        function onVis() { last = 0; wake(); }
        function onLost(ev) { if (ev && ev.preventDefault) ev.preventDefault(); contextLost = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } }
        function onRestored() {
            contextLost = false;
            try { if (setupGL()) { resizePending = true; wake(); } } catch (e) { /* ignore */ }
        }

        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('pointerdown', onDown, { passive: true });
        window.addEventListener('pointerup', onUp, { passive: true });
        window.addEventListener('pointercancel', onUp, { passive: true });
        window.addEventListener('blur', onLeave);
        document.documentElement.addEventListener('pointerleave', onLeave);
        document.addEventListener('visibilitychange', onVis);
        if (motion && motion.addEventListener) { try { motion.addEventListener('change', function () { reduce = !!motion.matches; wake(); }); } catch (e) { /* ignore */ } }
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
                state.reveal = (s.intro && !reduce) ? 0 : 1;
                wake();
            },
            triggerStrike: function () { if (running) wake(); },
            triggerWarp: function () { if (running) wake(); },
            state: function () {
                var fd = derived(s);
                var aspectNow = view.width / Math.max(1, view.height);
                return {
                    time: state.clock, reveal: state.reveal, active: pointer.active, focus: pointer.nx, lean: pointer.ny,
                    offsetX: state.offsetX, offsetY: state.offsetY, spin: state.spin, travel: state.travel,
                    pulses: bursts.length, boost: bursts.length ? 1 : 0, lines: lastLines, count: cloud.count, visible: lastVisible,
                    frame: { aspect: aspectNow, usedAspect: fd.portraitFit ? Math.max(aspectNow, 1) : aspectNow, zoom: fd.zoom, panX: fd.panX, panY: fd.panY, portraitFit: fd.portraitFit },
                    running: running, size: [canvas.width, canvas.height]
                };
            },
            destroy: function () {
                destroyed = true; running = false;
                if (raf) { cancelAnimationFrame(raf); raf = 0; }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerdown', onDown);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
                window.removeEventListener('blur', onLeave);
                document.documentElement.removeEventListener('pointerleave', onLeave);
                document.removeEventListener('visibilitychange', onVis);
                canvas.removeEventListener('webglcontextlost', onLost);
                canvas.removeEventListener('webglcontextrestored', onRestored);
                if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } }
                if (io) { try { io.disconnect(); } catch (e) { /* ignore */ } }
                try { if (dots) gl.deleteProgram(dots.program); } catch (e) { /* ignore */ }
                try { if (lines) gl.deleteProgram(lines.program); } catch (e) { /* ignore */ }
                try { [corners, positionBuffer, randomBuffer, colorBuffer, lineBuffer].forEach(function (b) { if (b) gl.deleteBuffer(b); }); } catch (e) { /* ignore */ }
                try { if (dotVao) gl.deleteVertexArray(dotVao); } catch (e) { /* ignore */ }
                try { if (lineVao) gl.deleteVertexArray(lineVao); } catch (e) { /* ignore */ }
                try { var ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { /* ignore */ }
            }
        };
    }

    window.MenuParticles = {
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