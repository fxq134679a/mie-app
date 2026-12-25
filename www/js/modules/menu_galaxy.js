/* ============================================================
   menu_galaxy.js — Menu（更多页）星系背景
   把 React Bits 官网「Galaxy」背景（WebGL 着色器）做成代码生成的内置背景预设：
     · 内置 5 套星系预设（透明卡片 + 纯黑星空，和预览图一致）
     · 点预设直接换上；点「编辑」或再次点当前预设 → 弹窗调参数（和官网同款参数）
     · 页面 / 设置页小预览里都能：手指划过推开星点、点一下触发跃迁冲刺
   ============================================================ */
(function () {
    'use strict';

    var VERTEX = "#version 300 es\nin vec2 aPosition;\nvoid main() {\n  gl_Position = vec4(aPosition, 0.0, 1.0);\n}";
    var FRAGMENT = "#version 300 es\nprecision highp float;\nprecision highp int;\nuniform float uTime;\nuniform vec2 uResolution;\nuniform vec2 uFocal;\nuniform vec2 uRotation;\nuniform float uGloss;\nuniform float uDepth;\nuniform float uDensity;\nuniform float uHueShift;\nuniform float uSpeed;\nuniform vec2 uMouse;\nuniform float uStarGlow;\nuniform float uFlareGain;\nuniform float uSquash;\nuniform float uSaturation;\nuniform float uMouseRepulsion;\nuniform float uTwinkleIntensity;\nuniform float uRotationAngle;\nuniform float uRepulsionStrength;\nuniform float uMouseActiveFactor;\nuniform float uAutoCenterRepulsion;\nuniform int uLayers;\nuniform vec3 uColors[8];\nuniform int uColorCount;\nuniform float uWarp;\nuniform float uReveal;\nuniform float uMode;\nuniform vec3 uBackground;\nuniform float uOpacity;\nout vec4 outColor;\n\n#define STAR_COLOR_CUTOFF 0.2\n#define MAT45 mat2(0.7071, -0.7071, 0.7071, 0.7071)\n#define PERIOD 3.0\n\nfloat Hash21(vec2 p) {\n  p = fract(p * vec2(123.34, 456.21));\n  p += dot(p, p + 45.32);\n  return fract(p.x * p.y);\n}\n\nfloat tri(float x) {\n  return abs(fract(x) * 2.0 - 1.0);\n}\n\nfloat tris(float x) {\n  float t = fract(x);\n  return 1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0));\n}\n\nfloat trisn(float x) {\n  float t = fract(x);\n  return 2.0 * (1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0))) - 1.0;\n}\n\nvec3 hsv2rgb(vec3 c) {\n  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);\n  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);\n  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);\n}\n\nfloat Star(vec2 uv, float flare, vec2 radial, float invReach) {\n#ifdef WARP\n  float along = dot(uv, radial);\n  float d = sqrt(max(dot(uv, uv) - uSquash * along * along, 0.0));\n#else\n  float d = length(uv);\n#endif\n  float m = uStarGlow / d;\n  float rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));\n  m += rays * flare * uFlareGain;\n  uv *= MAT45;\n  rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));\n  m += rays * 0.3 * flare * uFlareGain;\n  m *= smoothstep(1.0, 0.2, d * invReach);\n#ifdef WARP\n  m *= mix(1.0, smoothstep(1.0, 0.55, length(uv) * invReach), min(uWarp * 4.0, 1.0));\n#endif\n  return m;\n}\n\nvec3 StarLayer(vec2 uv, vec2 radial, vec2 repelAt, float pushCells, float spread) {\n  vec3 col = vec3(0.0);\n  vec2 gv = fract(uv) - 0.5;\n  vec2 id = floor(uv);\n  for (int y = -1; y <= 1; y++) {\n    for (int x = -1; x <= 1; x++) {\n      vec2 offset = vec2(float(x), float(y));\n      vec2 si = id + offset;\n      float seed = Hash21(si);\n      float size = fract(seed * 345.32);\n      float glossLocal = tri(uGloss / (PERIOD * seed + 1.0));\n      float flareSize = smoothstep(0.9, 1.0, size) * glossLocal;\n\n#ifdef PALETTE\n      float pick = Hash21(si + 7.0) * float(uColorCount);\n      vec3 base = uColors[int(min(floor(pick), float(uColorCount - 1)))];\n#else\n      float red = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 1.0)) + STAR_COLOR_CUTOFF;\n      float blu = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 3.0)) + STAR_COLOR_CUTOFF;\n      float grn = min(red, blu) * seed;\n      vec3 base = vec3(red, grn, blu);\n      float hue = atan(base.g - base.r, base.b - base.r) / (2.0 * 3.14159) + 0.5;\n      hue = fract(hue + uHueShift / 360.0);\n      float sat = length(base - vec3(dot(base, vec3(0.299, 0.587, 0.114)))) * uSaturation;\n      float val = max(max(base.r, base.g), base.b);\n      base = hsv2rgb(vec3(hue, sat, val));\n#endif\n\n      vec2 pad = vec2(tris(seed * 34.0 + uTime * uSpeed / 10.0), tris(seed * 38.0 + uTime * uSpeed / 30.0)) - 0.5;\n      vec2 shift = vec2(0.0);\n      float invReach = 1.0;\n#ifdef REPEL\n      vec2 away = si + 0.5 + pad - repelAt;\n      float dist = length(away);\n      float q = dist * spread;\n      float cells = pushCells * exp(-q * q);\n      float moved = cells * inversesqrt(1.0 + cells * cells * 2.78);\n      shift = away * (moved / max(dist, 0.0001));\n      invReach = 1.0 / (1.0 - moved);\n#endif\n      float star = Star(gv - offset - pad - shift, flareSize, radial, invReach);\n      float twinkle = trisn(uTime * uSpeed + seed * 6.2831) * 0.5 + 1.0;\n      twinkle = mix(1.0, twinkle, uTwinkleIntensity);\n      col += star * twinkle * size * base;\n    }\n  }\n  return col;\n}\n\nvoid main() {\n  vec2 focalPx = uFocal * uResolution;\n  vec2 uv = (gl_FragCoord.xy - focalPx) / uResolution.y;\n  vec2 mouseNorm = uMouse - vec2(0.5);\n\n  vec2 repelAt = vec2(0.0);\n  float strength = 0.0;\n  float push = 0.0;\n  if (uAutoCenterRepulsion > 0.0) {\n    strength = uAutoCenterRepulsion;\n    push = strength * 0.05;\n  } else if (uMouseRepulsion > 0.5) {\n    repelAt = (uMouse * uResolution - focalPx) / uResolution.y;\n    strength = max(uRepulsionStrength, 0.0);\n    push = strength * 0.05 * uMouseActiveFactor;\n  } else {\n    uv += mouseNorm * 0.1 * uMouseActiveFactor;\n  }\n  float radius = 0.16 + 0.04 * strength;\n\n  vec2 radial = length(uv) > 0.0001 ? normalize(uv) : vec2(1.0, 0.0);\n  float angle = uRotationAngle;\n  uv = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * uv;\n  uv = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * uv;\n  radial = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * radial;\n  radial = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * radial;\n  repelAt = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * repelAt;\n  repelAt = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * repelAt;\n\n  vec3 col = vec3(0.0);\n  float layers = float(uLayers);\n  for (int k = 0; k < 8; k++) {\n    if (k >= uLayers) break;\n    float i = float(k) / layers;\n    float depth = fract(i + uDepth);\n    float scale = mix(20.0 * uDensity, 0.5 * uDensity, depth);\n    float fade = depth * smoothstep(1.0, 0.9, depth);\n    vec2 offset = vec2(i * 453.32);\n    col += StarLayer(uv * scale + offset, radial, repelAt * scale + offset, push * scale, 1.0 / (scale * radius)) * fade;\n  }\n  col *= uReveal;\n\n  if (uMode > 1.5) {\n    vec3 lit = col * smoothstep(0.0, 0.3, length(col));\n    float energy = max(max(lit.r, lit.g), lit.b);\n    vec3 tint = lit / max(energy, 0.0001);\n    vec3 ink = tint * (0.16 / max(dot(tint, vec3(0.2126, 0.7152, 0.0722)), 0.16));\n    float coverage = pow(min(energy * 1.3, 1.0), 1.3) * 0.92 * uOpacity;\n    outColor = uMode > 2.5 ? vec4(ink * coverage, coverage) : vec4(mix(uBackground, ink, coverage), 1.0);\n  } else if (uMode > 0.5) {\n    float alpha = min(smoothstep(0.0, 0.3, length(col)), 1.0) * uOpacity;\n    outColor = vec4(col * alpha, alpha);\n  } else {\n    outColor = vec4(mix(uBackground, col, uOpacity), 1.0);\n  }\n}";

    var CFG_KEY = 'mie_menu_galaxy_cfg_v1';   // { [presetId]: { ...改过的参数 } }
    var CUR_KEY = 'mie_menu_bg_galaxy_cur';   // 当前选中的星系预设 id
    var CUSTOM_KEY = 'mie_menu_galaxy_custom_v1'; // 用户用「+」新建的星系预设： [{ id, name, template, params }]

    var DEFAULTS = {
        focal: [0.5, 0.5], rotation: [1, 0],
        starSpeed: 0.5, density: 1, hueShift: 140, speed: 1,
        glowIntensity: 0.3, saturation: 0, starSize: 1, flareIntensity: 1,
        twinkleIntensity: 0.3, rotationSpeed: 0.1, layers: 4,
        mouseInteraction: true, mouseRepulsion: true, repulsionStrength: 2,
        clickWarp: true, intro: true, reverse: false, opacity: 1
    };

    // 内置预设：hue / sat 只给缩略图用，params 会叠到 DEFAULTS 上
    var PRESETS = [
        { id: 'g_milky', name: '深空银河', hue: 215, sat: 0.06, params: {} },
        { id: 'g_violet', name: '紫罗兰星云', hue: 274, sat: 0.82, params: { hueShift: 268, saturation: 0.78, density: 1.5, twinkleIntensity: 0.45, rotationSpeed: 0.18, starSpeed: 0.6 } },
        { id: 'g_aurora', name: '极光青', hue: 186, sat: 0.78, params: { hueShift: 186, saturation: 0.74, density: 1.35, starSpeed: 0.7, speed: 1.15, glowIntensity: 0.36, starSize: 1.15 } },
        { id: 'g_ember', name: '熔金星云', hue: 30, sat: 0.74, params: { hueShift: 30, saturation: 0.7, density: 1.3, speed: 1.35, rotationSpeed: 0.16, glowIntensity: 0.36 } },
        { id: 'g_warp', name: '跃迁星流', hue: 220, sat: 0.3, params: { starSpeed: 1.15, speed: 1.8, density: 1.2, hueShift: 220, saturation: 0.3, twinkleIntensity: 0.5, glowIntensity: 0.4 } }
    ];

    // 官网 Galaxy 模板的 6 个外观预设（经典 / 星尘 / 超光速 / 闪耀 / 漂移 / 星团），数值取自官网 PRESETS
    var GALAXY_LOOKS = [
        { value: 'classic', label: '经典', params: {} },
        { value: 'stardust', label: '星尘', params: { hueShift: 45, saturation: 0.3, glowIntensity: 0.5, density: 1.4, twinkleIntensity: 0.6 } },
        { value: 'hyperdrive', label: '超光速', params: { starSpeed: 3, layers: 6, density: 1.2, glowIntensity: 0.4, mouseRepulsion: false } },
        { value: 'sparkle', label: '闪耀', params: { flareIntensity: 3, glowIntensity: 0.45, twinkleIntensity: 0.7, density: 0.8 } },
        { value: 'drift', label: '漂移', params: { reverse: true, starSpeed: 0.3, rotationSpeed: 0.03, glowIntensity: 0.35 } },
        { value: 'cluster', label: '星团', params: { hueShift: 36, saturation: 0.65, glowIntensity: 0.5, density: 1.6, twinkleIntensity: 0.4 } }
    ];
    function galaxyPresetParams(name) {
        var out = normalize({});
        var def = null;
        for (var i = 0; i < GALAXY_LOOKS.length; i++) if (GALAXY_LOOKS[i].value === name) { def = GALAXY_LOOKS[i]; break; }
        if (!def) return out;
        for (var k in def.params) { if (Object.prototype.hasOwnProperty.call(def.params, k)) out[k] = def.params[k]; }
        return normalize(out);
    }
    function galaxyMatchPreset(p) {
        var s = normalize(p);
        for (var i = 0; i < GALAXY_LOOKS.length; i++) {
            var exp = galaxyPresetParams(GALAXY_LOOKS[i].value);
            var ok = true;
            for (var k in DEFAULTS) {
                if (Array.isArray(DEFAULTS[k])) continue;
                if (typeof DEFAULTS[k] === 'number' ? Math.abs(exp[k] - s[k]) > 1e-4 : exp[k] !== s[k]) { ok = false; break; }
            }
            if (ok) return GALAXY_LOOKS[i].value;
        }
        return '';
    }
    var galaxyPresetApi = { PRESETS: GALAXY_LOOKS, presetParams: function (name) { return galaxyPresetParams(name); }, matchPreset: galaxyMatchPreset };
    function presetApi(tpl) {
        if (tpl === 'galaxy') return galaxyPresetApi;
        return templateApi(tpl);
    }

    // 编辑弹窗里的滑块（和官网参数同名）
    var SLIDERS = [
        { k: 'starSpeed', label: '星星流速', min: 0.05, max: 3, step: 0.05, fmt: 'x' },
        { k: 'speed', label: '飞行速度', min: 0.1, max: 3, step: 0.1, fmt: 'x' },
        { k: 'density', label: '星星密度', min: 0.3, max: 3, step: 0.05, fmt: 'x' },
        { k: 'hueShift', label: '色相偏移', min: 0, max: 360, step: 1, unit: '°' },
        { k: 'saturation', label: '色彩饱和度', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'glowIntensity', label: '星光强度', min: 0, max: 1, step: 0.05, fmt: 'x' },
        { k: 'twinkleIntensity', label: '闪烁强度', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'rotationSpeed', label: '旋转速度', min: 0, max: 0.6, step: 0.02, fmt: 'x' },
        { k: 'starSize', label: '星星大小', min: 0.3, max: 3, step: 0.05, fmt: 'x' },
        { k: 'flareIntensity', label: '十字光芒', min: 0, max: 3, step: 0.05, fmt: 'x' },
        { k: 'layers', label: '星星层数', min: 2, max: 8, step: 1, int: true }
    ];
    var TOGGLES = [
        { k: 'mouseInteraction', label: '手指跟随', note: '手指划过，星星跟着手指转' },
        { k: 'mouseRepulsion', label: '推开星星', note: '手指附近的星星会被推开一圈' },
        { k: 'clickWarp', label: '点击跃迁', note: '在页面上点一下，星星向前冲刺（带拉丝）' },
        { k: 'intro', label: '进场动画', note: '进入页面时先冲刺一下再慢慢飘' },
        { k: 'reverse', label: '反向流转', note: '星星倒着飞' }
    ];

    /* ---------- 小工具 ---------- */
    function clone(o) {
        var r = {};
        for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = Array.isArray(o[k]) ? o[k].slice() : o[k]; }
        return r;
    }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function toast(msg) { if (typeof showToast === 'function') showToast(msg); }

    /* ---------- 自定义预设（用「+」新建、取名字保存的） ---------- */
    function readCustom() {
        try {
            var a = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
            if (!Array.isArray(a)) return [];
            return a.filter(function (p) { return p && p.id && p.name && p.params; })
                .map(function (p) { return { id: String(p.id), name: String(p.name), template: p.template || 'galaxy', params: clone(p.params) }; });
        } catch (e) { return []; }
    }
    function writeCustom(list) {
        try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)); return true; }
        catch (e) { toast('预设存不下，可能存储空间不足'); return false; }
    }
    function customToPreset(c) {
        if (c.template === 'lightning' || c.template === 'rays' || c.template === 'siderays' || c.template === 'lightrays' || c.template === 'particles') {
            var api = templateApi(c.template);
            var bp = api ? api.normalize(c.params) : clone(c.params);
            return { id: c.id, name: c.name, template: c.template, custom: true, params: clone(bp) };
        }
        var p = normalize(c.params);
        return { id: c.id, name: c.name, template: 'galaxy', custom: true, hue: p.hueShift, sat: p.saturation, params: clone(p) };
    }
    function allPresets() { return PRESETS.concat(readCustom().map(customToPreset)); }
    function findPreset(id) { var all = allPresets(); for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i]; return null; }

    /* ---------- 模板（目前三个：星系 galaxy / 闪电 lightning / 粒子射线 rays） ---------- */
    var TEMPLATE_OPTIONS = [
        { value: 'galaxy', label: '星系' },
        { value: 'lightning', label: '闪电' },
        { value: 'rays', label: '粒子射线' },
        { value: 'siderays', label: '侧光' },
        { value: 'lightrays', label: '光束' },
        { value: 'particles', label: '粒子' }
    ];
    function templateApi(tpl) {
        if (tpl === 'lightning') return window.MenuLightning || null;
        if (tpl === 'rays') return window.MenuRays || null;
        if (tpl === 'siderays') return window.MenuSideRays || null;
        if (tpl === 'lightrays') return window.MenuLightRays || null;
        if (tpl === 'particles') return window.MenuParticles || null;
        return null;
    }
    function isTemplate(v) { return v === 'galaxy' || v === 'lightning' || v === 'rays' || v === 'siderays' || v === 'lightrays' || v === 'particles'; }
    function templateOf(id) { var d = findPreset(id); return (d && d.template) || 'galaxy'; }
    function normalizeFor(tpl, p) { var api = templateApi(tpl); return api ? api.normalize(p) : normalize(p); }
    function defaultsForTemplate(tpl) { var api = templateApi(tpl); return api ? api.normalize({}) : normalize(clone(DEFAULTS)); }

    function normalize(p) {
        var out = clone(DEFAULTS);
        if (p && typeof p === 'object') {
            for (var k in out) {
                if (!Object.prototype.hasOwnProperty.call(p, k)) continue;
                var v = p[k];
                if (Array.isArray(out[k])) { if (Array.isArray(v) && v.length === 2) out[k] = [Number(v[0]) || 0, Number(v[1]) || 0]; }
                else if (typeof out[k] === 'boolean') out[k] = !!v;
                else if (typeof out[k] === 'number') { v = Number(v); if (isFinite(v)) out[k] = v; }
            }
        }
        for (var i = 0; i < SLIDERS.length; i++) {
            var s = SLIDERS[i];
            var val = Number(out[s.k]);
            if (!isFinite(val)) val = Number(DEFAULTS[s.k]);
            val = clamp(val, s.min, s.max);
            if (s.int) val = Math.round(val);
            out[s.k] = val;
        }
        out.repulsionStrength = clamp(Number(out.repulsionStrength) || 2, 0, 5);
        out.opacity = clamp(Number(out.opacity), 0, 1);
        return out;
    }

    function readAllOverrides() {
        try {
            var o = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
            return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
        } catch (e) { return {}; }
    }
    function writeOverride(id, params) {
        try {
            var all = readAllOverrides();
            all[id] = clone(params);
            localStorage.setItem(CFG_KEY, JSON.stringify(all));
            return true;
        } catch (e) { toast('参数存不下，可能存储空间不足'); return false; }
    }
    function writeCur(id) {
        try { localStorage.setItem(CUR_KEY, id); } catch (e) { /* ignore */ }
    }
    function readCur() {
        var id = '';
        try { id = localStorage.getItem(CUR_KEY) || ''; } catch (e) { /* ignore */ }
        return findPreset(id) ? id : PRESETS[0].id;
    }
    function paramsFor(id) {
        var def = findPreset(id) || PRESETS[0];
        var api = templateApi(def.template || 'galaxy');
        if (api) {
            var lb = api.normalize(clone(def.params || {}));
            var lov = readAllOverrides()[def.id];
            if (lov && typeof lov === 'object') { for (var lk in lov) { if (Object.prototype.hasOwnProperty.call(lov, lk)) lb[lk] = lov[lk]; } }
            return api.normalize(lb);
        }
        var base = clone(DEFAULTS);
        for (var k in def.params) { if (Object.prototype.hasOwnProperty.call(def.params, k)) base[k] = def.params[k]; }
        var ov = readAllOverrides()[def.id];
        if (ov && typeof ov === 'object') { for (var k2 in ov) { if (Object.prototype.hasOwnProperty.call(ov, k2)) base[k2] = ov[k2]; } }
        return normalize(base);
    }
    function hasOverride(id) { return !!readAllOverrides()[id]; }

    /* ---------- 缩略图（星系用小星星；闪电 / 粒子射线用各自模块画的缩略图） ---------- */
    var thumbCache = {};
    function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; } return h >>> 0; }
    function thumbFor(id) {
        if (thumbCache[id]) return thumbCache[id];
        var def = findPreset(id) || PRESETS[0];
        var tplApi = templateApi(def.template || 'galaxy');
        if (tplApi) {
            var turl = tplApi.thumb(paramsFor(def.id));
            thumbCache[id] = turl;
            return turl;
        }
        var S = 128, c = document.createElement('canvas');
        c.width = S; c.height = S;
        var g = c.getContext('2d');
        if (!g) return '';
        g.fillStyle = '#02030a';
        g.fillRect(0, 0, S, S);
        // 中间一团星云微光
        var rg = g.createRadialGradient(S * 0.5, S * 0.44, 2, S * 0.5, S * 0.44, S * 0.62);
        var hl = def.hue, sl = Math.round(def.sat * 100);
        rg.addColorStop(0, 'hsla(' + hl + ',' + sl + '%,72%,.34)');
        rg.addColorStop(0.5, 'hsla(' + hl + ',' + sl + '%,60%,.12)');
        rg.addColorStop(1, 'hsla(' + hl + ',' + sl + '%,50%,0)');
        g.fillStyle = rg;
        g.fillRect(0, 0, S, S);
        // 确定性随机星星
        var seed = hashStr(id) || 1234567;
        function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
        for (var i = 0; i < 78; i++) {
            var x = rnd() * S, y = rnd() * S;
            var r = 0.5 + Math.pow(rnd(), 3) * 2.3;
            var lift = 0.22 + rnd() * 0.16;
            var a = 0.35 + rnd() * 0.6;
            g.beginPath();
            g.fillStyle = 'hsla(' + hl + ',' + sl + '%,' + Math.round((94 - lift * 20)) + '%,' + a.toFixed(2) + ')';
            g.arc(x, y, r, 0, Math.PI * 2);
            g.fill();
            if (r > 2.1) {
                g.strokeStyle = 'hsla(' + hl + ',' + sl + '%,96%,' + (a * 0.55).toFixed(2) + ')';
                g.lineWidth = 0.7;
                g.beginPath(); g.moveTo(x - r * 3, y); g.lineTo(x + r * 3, y); g.moveTo(x, y - r * 3); g.lineTo(x, y + r * 3); g.stroke();
            }
        }
        var url = '';
        try { url = c.toDataURL('image/png'); } catch (e) { url = ''; }
        thumbCache[id] = url;
        return url;
    }

    /* ---------- WebGL 引擎（照官方 Galaxy 源码移植成纯 JS） ---------- */
    function createEngine(canvas, params) {
        if (!canvas) return null;
        var gl = null;
        try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); } catch (e) { gl = null; }
        if (!gl) return null;

        var s = normalize(params);
        var programs = {};
        function compile(key) {
            var defines = ((key & 2) ? '#define REPEL\n' : '') + ((key & 1) ? '#define WARP\n' : '');
            var prog = gl.createProgram();
            var vs = gl.createShader(gl.VERTEX_SHADER);
            var fs = gl.createShader(gl.FRAGMENT_SHADER);
            if (!prog || !vs || !fs) return null;
            gl.shaderSource(vs, VERTEX);
            gl.shaderSource(fs, FRAGMENT.replace('\n', '\n' + defines));
            gl.compileShader(vs);
            gl.compileShader(fs);
            if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
                try { console.warn('[menu_galaxy] fragment shader:', gl.getShaderInfoLog(fs)); } catch (e) { /* ignore */ }
                return null;
            }
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            gl.bindAttribLocation(prog, 0, 'aPosition');
            gl.linkProgram(prog);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
            var uniforms = {};
            var count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
            for (var i = 0; i < count; i++) {
                var info = gl.getActiveUniform(prog, i);
                if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(prog, info.name);
            }
            return { program: prog, uniforms: uniforms };
        }
        function variant(key) {
            if (!Object.prototype.hasOwnProperty.call(programs, key)) programs[key] = compile(key);
            return programs[key];
        }

        var buffer = gl.createBuffer();
        var vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        var reduce = false;
        try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { reduce = false; }

        var pointer = { x: 0.5, y: 0.5, inside: false };
        var colors = new Float32Array(12);
        var state = { time: 6, gloss: 1.6, depth: 0.6, angle: 0, mx: 0.5, my: 0.5, active: 0, boost: 0, reveal: 1 };
        var running = false, visible = true, destroyed = false, raf = 0, last = 0;

        function render() {
            if (destroyed) return;
            var repel = s.mouseInteraction && s.mouseRepulsion && s.repulsionStrength > 0 && state.active > 0.001;
            var warp = state.boost > 0;
            var base = variant(0);
            if (!base) return;
            var use = (repel || warp) ? (variant((repel ? 2 : 0) + (warp ? 1 : 0)) || base) : base;
            var u = use.uniforms;
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.useProgram(use.program);
            gl.bindVertexArray(vao);
            gl.uniform1f(u.uTime, state.time);
            gl.uniform2f(u.uResolution, canvas.width, canvas.height);
            gl.uniform2f(u.uFocal, s.focal[0], s.focal[1]);
            gl.uniform2f(u.uRotation, s.rotation[0], s.rotation[1]);
            gl.uniform1f(u.uGloss, state.gloss);
            gl.uniform1f(u.uDepth, state.depth);
            gl.uniform1f(u.uDensity, s.density);
            gl.uniform1f(u.uHueShift, s.hueShift);
            gl.uniform1f(u.uSpeed, s.speed);
            gl.uniform2f(u.uMouse, state.mx, state.my);
            var stretch = 1 + state.boost * 5;
            gl.uniform1f(u.uStarGlow, (0.05 * s.glowIntensity * s.starSize) / Math.pow(stretch, 0.6));
            gl.uniform1f(u.uFlareGain, s.glowIntensity * s.flareIntensity);
            gl.uniform1f(u.uSquash, 1 - 1 / (stretch * stretch));
            gl.uniform1f(u.uSaturation, s.saturation);
            gl.uniform1f(u.uMouseRepulsion, s.mouseRepulsion ? 1 : 0);
            gl.uniform1f(u.uTwinkleIntensity, s.twinkleIntensity);
            gl.uniform1f(u.uRotationAngle, state.angle);
            gl.uniform1f(u.uRepulsionStrength, s.repulsionStrength);
            gl.uniform1f(u.uMouseActiveFactor, state.active);
            gl.uniform1f(u.uAutoCenterRepulsion, 0);
            gl.uniform1i(u.uLayers, s.layers);
            gl.uniform3fv(u.uColors, colors);
            gl.uniform1i(u.uColorCount, 0);
            gl.uniform1f(u.uWarp, state.boost);
            gl.uniform1f(u.uReveal, state.reveal >= 1 ? 1 : (function () { var f = Math.min(1, state.reveal / 0.35); return f * f * (3 - 2 * f); })());
            gl.uniform1f(u.uMode, 0);
            gl.uniform3fv(u.uBackground, [0, 0, 0]);
            gl.uniform1f(u.uOpacity, s.opacity);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        function frame(now) {
            raf = 0;
            if (destroyed || !running || !visible || document.hidden) return;
            var dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
            last = now;
            var motion = reduce ? 0 : 1;
            if (s.intro && !reduce && state.reveal < 1) {
                state.reveal = Math.min(1, state.reveal + dt / 2.2);
                state.boost = Math.max(state.boost, Math.pow(1 - state.reveal, 2) * 1.4);
            } else if (!s.intro || reduce) {
                state.reveal = 1;
            }
            var flight = (s.starSpeed / 10) * (s.reverse ? -1 : 1);
            state.time += dt * motion;
            state.gloss += dt * flight * motion;
            state.depth += dt * flight * s.speed * motion * (1 + state.boost * 14);
            state.angle += dt * s.rotationSpeed * motion;
            state.boost *= Math.exp(-dt * 1.3);
            if (state.boost < 0.001) state.boost = 0;

            var follow = 1 - Math.exp(-dt / 0.325);
            var engaged = s.mouseInteraction && pointer.inside && !reduce;
            if (engaged) {
                state.mx += (pointer.x - state.mx) * follow;
                state.my += (pointer.y - state.my) * follow;
            }
            var target = engaged ? 1 : 0;
            state.active += (target - state.active) * follow;
            if (Math.abs(target - state.active) < 0.001) state.active = target;

            render();
            if (running && !destroyed) raf = requestAnimationFrame(frame);
        }
        function wake() {
            if (!raf && running && visible && !document.hidden && !destroyed) { last = 0; raf = requestAnimationFrame(frame); }
        }

        function resize() {
            if (destroyed) return;
            var w = Math.max(1, canvas.clientWidth || (canvas.parentElement && canvas.parentElement.clientWidth) || 0);
            var h = Math.max(1, canvas.clientHeight || (canvas.parentElement && canvas.parentElement.clientHeight) || 0);
            if (!canvas.clientWidth && !(canvas.parentElement && canvas.parentElement.clientWidth)) { w = 1; h = 1; }
            var ratio = Math.min(window.devicePixelRatio || 1, 2);
            var tw = Math.max(1, Math.round(w * ratio)), th = Math.max(1, Math.round(h * ratio));
            if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; }
            render();
        }

        function locate(e) {
            var rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) { pointer.inside = false; return; }
            var x = e.clientX - rect.left, y = e.clientY - rect.top;
            pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
            pointer.x = x / Math.max(1, rect.width);
            pointer.y = 1 - y / Math.max(1, rect.height);
        }
        function onMove(e) { if (!running || destroyed) return; locate(e); wake(); }
        function onDown(e) {
            if (!running || destroyed) return;
            locate(e);
            if (!pointer.inside || !s.clickWarp || reduce) return;
            state.boost = Math.min(1.6, state.boost + 1);
            wake();
        }
        function onUp(e) { if (e && e.pointerType && e.pointerType !== 'mouse') pointer.inside = false; }
        function onLeave() { pointer.inside = false; }
        function onVis() { last = 0; wake(); }

        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('pointerdown', onDown, { passive: true, capture: true });
        window.addEventListener('pointerup', onUp, { passive: true });
        window.addEventListener('pointercancel', onUp, { passive: true });
        document.documentElement.addEventListener('pointerleave', onLeave);
        document.addEventListener('visibilitychange', onVis);

        var ro = null;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(function () { resize(); wake(); });
            try { ro.observe(canvas); } catch (e) { /* ignore */ }
        }
        var io = null;
        if (typeof IntersectionObserver !== 'undefined') {
            io = new IntersectionObserver(function (entries) {
                visible = entries.some(function (en) { return en.isIntersecting; });
                if (visible) wake();
            });
            try { io.observe(canvas); } catch (e) { /* ignore */ }
        }

        resize();

        return {
            setParams: function (p) { s = normalize(p); render(); wake(); },
            resize: resize,
            setRunning: function (v) {
                v = !!v;
                if (v === running) { if (v) { resize(); wake(); } return; }
                running = v;
                if (running) { resize(); wake(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0; }
            },
            restartIntro: function () {
                if (reduce) return;
                if (s.intro) { state.reveal = 0; state.boost = Math.max(state.boost, 1.2); }
                else { state.boost = Math.max(state.boost, 0.8); }
                wake();
            },
            triggerWarp: function () { if (reduce) return; state.boost = Math.min(1.6, state.boost + 1); wake(); },
            state: function () {
                return { time: state.time, gloss: state.gloss, depth: state.depth, angle: state.angle, boost: state.boost, active: state.active, reveal: state.reveal, running: running, size: [canvas.width, canvas.height] };
            },
            destroy: function () {
                destroyed = true; running = false;
                if (raf) { cancelAnimationFrame(raf); raf = 0; }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerdown', onDown, { capture: true });
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
                document.documentElement.removeEventListener('pointerleave', onLeave);
                document.removeEventListener('visibilitychange', onVis);
                if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } }
                if (io) { try { io.disconnect(); } catch (e) { /* ignore */ } }
                Object.keys(programs).forEach(function (k) { if (programs[k]) { try { gl.deleteProgram(programs[k].program); } catch (e) { /* ignore */ } } });
                programs = {};
                try { gl.deleteBuffer(buffer); gl.deleteVertexArray(vao); } catch (e) { /* ignore */ }
                try { var ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { /* ignore */ }
            }
        };
    }

    /* ---------- 页面主背景 / 设置页小预览（按当前预设的模板：星系 / 闪电） ---------- */
    var mainEngine = null, miniEngine = null, editEngine = null;
    var mainTemplate = null, miniTemplate = null, editTemplate = null;

    function createTemplateEngine(tpl, canvas, params) {
        if (!canvas) return null;
        // 换模板 / 重建时总用一块全新的 canvas：WebGL 上下文绑死在 canvas 上，旧引擎销毁后旧上下文已失效
        var fresh = canvas.cloneNode(false);
        if (canvas.parentNode) canvas.parentNode.replaceChild(fresh, canvas);
        var api = templateApi(tpl);
        if (api) return api.createEngine(fresh, params);
        return createEngine(fresh, params);
    }
    function destroyEngine(e) { if (e) { try { e.destroy(); } catch (err) { /* ignore */ } } }

    function mountMain() {
        var cv = document.getElementById('more-bg-galaxy');
        if (!cv) return null;
        var id = readCur(), tpl = templateOf(id);
        var p = paramsFor(id);
        if (mainEngine && mainTemplate !== tpl) { destroyEngine(mainEngine); mainEngine = null; }
        if (!mainEngine) { mainEngine = createTemplateEngine(tpl, cv, p); mainTemplate = tpl; }
        else mainEngine.setParams(p);
        if (mainEngine) { mainEngine.setRunning(true); }
        return mainEngine;
    }
    function unmountMain() { if (mainEngine) mainEngine.setRunning(false); }

    function mountPreview() {
        var cv = document.getElementById('mmb-preview-galaxy');
        if (!cv) return null;
        var id = readCur(), tpl = templateOf(id);
        var p = (previewDraft && !creating && editId === id && editTemplate === tpl) ? previewDraft : paramsFor(id);
        if (miniEngine && miniTemplate !== tpl) { destroyEngine(miniEngine); miniEngine = null; }
        if (!miniEngine) { miniEngine = createTemplateEngine(tpl, cv, p); miniTemplate = tpl; }
        else miniEngine.setParams(p);
        if (miniEngine) { miniEngine.setRunning(true); }
        return miniEngine;
    }
    function unmountPreview() { if (miniEngine) miniEngine.setRunning(false); }

    /* ---------- 参数编辑 / 新建预设弹窗 ---------- */
    var editId = null, previewDraft = null, creating = false;
    var dlg = null, dlgEls = null;

    function fmtVal(def, v) {
        if (def.int) return String(Math.round(v));
        if (def.unit) return Math.round(v) + def.unit;
        if (def.fmt === 'pct') return Math.round(v * 100) + '%';
        return (Math.round(v * 100) / 100) + '';
    }

    function buildDialog() {
        if (dlg) return;
        dlg = document.createElement('div');
        dlg.className = 'mg-edit';
        dlg.id = 'mg-editor';
        dlg.setAttribute('aria-hidden', 'true');
        var panel = document.createElement('div');
        panel.className = 'mg-edit__panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');

        var head = document.createElement('div');
        head.className = 'mg-edit__head';
        var title = document.createElement('span');
        title.className = 'mg-edit__title';
        title.id = 'mg-edit-title';
        title.textContent = '编辑星系背景';
        var done = document.createElement('button');
        done.type = 'button';
        done.className = 'mg-edit__done';
        done.id = 'mg-edit-done';
        done.textContent = '完成';
        head.appendChild(title); head.appendChild(done);
        panel.appendChild(head);

        var pv = document.createElement('div');
        pv.className = 'mg-edit__preview';
        var cv = document.createElement('canvas');
        cv.id = 'mg-edit-canvas';
        pv.appendChild(cv);
        var ph = document.createElement('span');
        ph.className = 'mg-edit__placeholder';
        ph.id = 'mg-edit-placeholder';
        ph.textContent = '选好模板后，这里会显示预览';
        pv.appendChild(ph);
        panel.appendChild(pv);

        var body = document.createElement('div');
        body.className = 'mg-edit__body';
        body.id = 'mg-edit-body';
        panel.appendChild(body);

        // 模板选择（只在新建时出现；目前只有「星系」）
        var tplRow = document.createElement('div');
        tplRow.className = 'mg-field mg-tpl';
        tplRow.id = 'mg-tpl-row';
        var tplLb = document.createElement('label');
        tplLb.className = 'mg-field__label';
        tplLb.setAttribute('for', 'mg-tpl-select');
        tplLb.textContent = '模板';
        tplRow.appendChild(tplLb);
        var tplSel = document.createElement('select');
        tplSel.className = 'mg-field__select';
        tplSel.id = 'mg-tpl-select';
        var optPh = document.createElement('option');
        optPh.value = ''; optPh.textContent = '请选择模板';
        tplSel.appendChild(optPh);
        TEMPLATE_OPTIONS.forEach(function (t) {
            if (t.value !== 'galaxy' && !templateApi(t.value)) return;
            var op = document.createElement('option');
            op.value = t.value; op.textContent = t.label;
            tplSel.appendChild(op);
        });
        tplRow.appendChild(tplSel);
        body.appendChild(tplRow);

        // 预设名字（只在新建、选好模板后出现）
        var nameRow = document.createElement('div');
        nameRow.className = 'mg-field mg-name';
        nameRow.id = 'mg-name-row';
        var nameLb = document.createElement('label');
        nameLb.className = 'mg-field__label';
        nameLb.setAttribute('for', 'mg-name-input');
        nameLb.textContent = '预设名称';
        nameRow.appendChild(nameLb);
        var nameInp = document.createElement('input');
        nameInp.type = 'text';
        nameInp.className = 'mg-field__input';
        nameInp.id = 'mg-name-input';
        nameInp.maxLength = 12;
        nameInp.placeholder = '给这个预设取个名字';
        nameInp.setAttribute('autocomplete', 'off');
        nameRow.appendChild(nameInp);
        body.appendChild(nameRow);

        // 参数区（滑块 + 开关）：选好模板后才显示
        var params = document.createElement('div');
        params.className = 'mg-params';
        params.id = 'mg-params';
        body.appendChild(params);

        var acts = document.createElement('div');
        acts.className = 'mg-edit__acts';
        var reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'mg-edit__btn';
        reset.id = 'mg-edit-reset';
        reset.textContent = '恢复默认';
        var save = document.createElement('button');
        save.type = 'button';
        save.className = 'mg-edit__btn primary';
        save.id = 'mg-edit-save';
        save.textContent = '保存';
        acts.appendChild(reset); acts.appendChild(save);
        panel.appendChild(acts);

        dlg.appendChild(panel);
        document.body.appendChild(dlg);
        dlg.addEventListener('click', function (e) { if (e.target === dlg) closeEditor(true); });
        done.addEventListener('click', function () { saveDraft(); });
        reset.addEventListener('click', function () {
            if (creating) { closeEditor(true); return; }
            resetDraft();
        });
        save.addEventListener('click', function () { saveDraft(); });
        tplSel.addEventListener('change', function () { onTemplateChange(); });

        dlgEls = { panel: panel, title: title, body: body, done: done, reset: reset, save: save, preview: pv, placeholder: ph, tplRow: tplRow, tplSel: tplSel, nameRow: nameRow, nameInp: nameInp, params: params };
    }

function activeTemplate() {
        if (creating) return dlgEls && dlgEls.tplSel ? (dlgEls.tplSel.value || '') : '';
        return editTemplate || 'galaxy';
    }
    function sliderDefsFor(tpl) { var api = templateApi(tpl); return api ? api.SLIDERS : SLIDERS; }
    function toggleDefsFor(tpl) { var api = templateApi(tpl); return api ? api.TOGGLES : TOGGLES; }
    function colorFieldsFor(tpl) {
        var api = templateApi(tpl);
        if (!api) return [];
        if (api.COLOR_FIELDS && api.COLOR_FIELDS.length) return api.COLOR_FIELDS;
        return api.COLOR_FIELD ? [api.COLOR_FIELD] : [];
    }

    // 三个模板的「预设」下拉：参数区最上面一行（星系：经典/星尘/超光速/闪耀/漂移/星团；闪电：闪电/风暴/电弧/宁静/细丝；粒子射线：余烬/月光/树冠/紫外线/蜂蜜/霜）
    function buildPresetRow(tpl) {
        var api = presetApi(tpl);
        if (!api || !api.PRESETS || !api.PRESETS.length || !previewDraft) return null;
        var prow = document.createElement('div');
        prow.className = 'mg-field mg-tpl';
        prow.id = 'mg-preset-row';
        var plb = document.createElement('label');
        plb.className = 'mg-field__label';
        plb.setAttribute('for', 'mg-preset-select');
        plb.textContent = '预设';
        prow.appendChild(plb);
        var psel = document.createElement('select');
        psel.className = 'mg-field__select';
        psel.id = 'mg-preset-select';
        api.PRESETS.forEach(function (pr) {
            var op = document.createElement('option');
            op.value = pr.value; op.textContent = pr.label;
            psel.appendChild(op);
        });
        psel.addEventListener('change', function () {
            if (!previewDraft) return;
            var v = psel.value;
            if (!v) return;
            // 闪电 / 侧光 / 光束的预设只管「样子」那一组参数（颜色、开关等保持不动）；
            // 粒子（Particles）和官网一样：换预设把所有参数先恢复默认再套用预设；
            // 星系和粒子射线整组替换（粒子射线只保留浅色模式）
            if (tpl === 'particles') previewDraft = api.presetParams(v);
            else previewDraft = (tpl === 'lightning' || tpl === 'siderays' || tpl === 'lightrays') ? api.presetParams(v, previewDraft) : api.presetParams(v, !!previewDraft.lightMode);
            syncControls();
            applyDraftToEngines();
        });
        prow.appendChild(psel);
        return prow;
    }

    // 模板自带的普通下拉（侧光：光源位置 右上角 / 左上角 / 右下角 / 左下角 / 右侧 / 左侧）
    function buildSelectRows(tpl) {
        var api = templateApi(tpl);
        if (!api || !api.SELECTS || !api.SELECTS.length || !previewDraft) return [];
        var rows = [];
        api.SELECTS.forEach(function (def) {
            var row = document.createElement('div');
            row.className = 'mg-field mg-tpl';
            row.id = 'mg-select-row-' + def.k;
            var lb = document.createElement('label');
            lb.className = 'mg-field__label';
            lb.setAttribute('for', 'mg-select-' + def.k);
            lb.textContent = def.label;
            row.appendChild(lb);
            var sel = document.createElement('select');
            sel.className = 'mg-field__select';
            sel.id = 'mg-select-' + def.k;
            (def.options || []).forEach(function (o) {
                var op = document.createElement('option');
                op.value = o.value; op.textContent = o.label;
                sel.appendChild(op);
            });
            sel.addEventListener('change', function () {
                if (!previewDraft) return;
                previewDraft[def.k] = sel.value;
                syncPresetSelect();
                applyDraftToEngines();
            });
            row.appendChild(sel);
            rows.push(row);
        });
        return rows;
    }

    function syncPresetSelect() {
        if (!dlg || !previewDraft) return;
        var tpl = activeTemplate() || 'galaxy';
        var api = presetApi(tpl);
        var psel = document.getElementById('mg-preset-select');
        if (!api || !api.PRESETS || !psel || !api.matchPreset) return;
        var mp = api.matchPreset(previewDraft);
        var hasCustom = false;
        for (var i = 0; i < psel.options.length; i++) { if (psel.options[i].value === '') { hasCustom = true; break; } }
        if (!mp && !hasCustom) {
            var opC = document.createElement('option');
            opC.value = ''; opC.textContent = '自定义';
            psel.insertBefore(opC, psel.firstChild);
        }
        psel.value = mp || '';
    }

    // 按模板生成参数控件：预设（粒子射线）+ 颜色（闪电 1 个 / 粒子射线 2 个）+ 滑块 + 开关
    function renderParamsFor(tpl) {
        if (!dlgEls) return;
        var wrap = dlgEls.params;
        wrap.innerHTML = '';
        var prow = buildPresetRow(tpl);
        if (prow) wrap.appendChild(prow);
        buildSelectRows(tpl).forEach(function (r) { wrap.appendChild(r); });
        var cfields = colorFieldsFor(tpl);
        var singleColor = cfields.length === 1;
        cfields.forEach(function (cf) {
            var vid = singleColor ? 'mg-color-val' : 'mg-color-val-' + cf.k;
            var crow = document.createElement('div');
            crow.className = 'mg-color';
            var clb = document.createElement('span');
            clb.className = 'mg-slider__label';
            clb.textContent = cf.label;
            crow.appendChild(clb);
            var cbox = document.createElement('span');
            cbox.className = 'mg-color__box';
            var ci = document.createElement('input');
            ci.type = 'color';
            ci.className = 'mg-color__input';
            ci.id = 'mg-color-' + cf.k;
            ci.addEventListener('input', function () {
                if (!previewDraft) return;
                previewDraft[cf.k] = ci.value;
                var hv = document.getElementById(vid);
                if (hv) hv.textContent = String(ci.value || '').toUpperCase();
                applyDraftToEngines();
            });
            cbox.appendChild(ci);
            var chv = document.createElement('span');
            chv.className = 'mg-color__val';
            chv.id = vid;
            cbox.appendChild(chv);
            crow.appendChild(cbox);
            wrap.appendChild(crow);
        });
        sliderDefsFor(tpl).forEach(function (def) {
            var row = document.createElement('div');
            row.className = 'mg-slider';
            var top = document.createElement('div');
            top.className = 'mg-slider__top';
            var lb = document.createElement('span');
            lb.className = 'mg-slider__label';
            lb.textContent = def.label;
            var vl = document.createElement('span');
            vl.className = 'mg-slider__val';
            vl.id = 'mg-val-' + def.k;
            top.appendChild(lb); top.appendChild(vl);
            row.appendChild(top);
            var inp = document.createElement('input');
            inp.type = 'range';
            inp.className = 'mg-range';
            inp.id = 'mg-range-' + def.k;
            inp.min = def.min; inp.max = def.max; inp.step = def.step;
            inp.addEventListener('input', function () {
                if (!previewDraft) return;
                var v = Number(inp.value);
                if (!isFinite(v)) return;
                previewDraft[def.k] = def.int ? Math.round(v) : (Math.round(v * 1000) / 1000);
                vl.textContent = fmtVal(def, previewDraft[def.k]);
                applyDraftToEngines();
            });
            row.appendChild(inp);
            wrap.appendChild(row);
        });
        toggleDefsFor(tpl).forEach(function (def) {
            var row = document.createElement('div');
            row.className = 'mg-switch';
            var txt = document.createElement('div');
            txt.className = 'mg-switch__text';
            var lb = document.createElement('div');
            lb.className = 'mg-switch__label';
            lb.textContent = def.label;
            var nt = document.createElement('div');
            nt.className = 'mg-switch__note';
            nt.textContent = def.note;
            txt.appendChild(lb); txt.appendChild(nt);
            row.appendChild(txt);
            var sw = document.createElement('label');
            sw.className = 'kkt-switch';
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.id = 'mg-sw-' + def.k;
            var sl = document.createElement('span');
            sl.className = 'kkt-slider';
            sw.appendChild(cb); sw.appendChild(sl);
            row.appendChild(sw);
            cb.addEventListener('change', function () {
                if (!previewDraft) return;
                previewDraft[def.k] = !!cb.checked;
                applyDraftToEngines();
                // 侧光 / 光束 / 粒子：打开「进场动画」时预览立即重放一遍进场动画（侧光光束从光源长出来、粒子从远处飞进来）
                if (def.k === 'intro' && cb.checked && (activeTemplate() === 'siderays' || activeTemplate() === 'lightrays' || activeTemplate() === 'particles') && editEngine && editEngine.restartIntro) editEngine.restartIntro();
            });
            wrap.appendChild(row);
        });
        syncPresetSelect();
    }

    function syncControls() {
        if (!dlg || !previewDraft) return;
        var tpl = activeTemplate() || 'galaxy';
        var cfields = colorFieldsFor(tpl);
        var singleColor = cfields.length === 1;
        cfields.forEach(function (cf) {
            var vid = singleColor ? 'mg-color-val' : 'mg-color-val-' + cf.k;
            var ci = document.getElementById('mg-color-' + cf.k);
            if (ci) ci.value = previewDraft[cf.k] || '#000000';
            var hv = document.getElementById(vid);
            if (hv) hv.textContent = String(previewDraft[cf.k] || '').toUpperCase();
        });
        sliderDefsFor(tpl).forEach(function (def) {
            var inp = document.getElementById('mg-range-' + def.k);
            var vl = document.getElementById('mg-val-' + def.k);
            if (inp) inp.value = String(previewDraft[def.k]);
            if (vl) vl.textContent = fmtVal(def, previewDraft[def.k]);
        });
        toggleDefsFor(tpl).forEach(function (def) {
            var cb = document.getElementById('mg-sw-' + def.k);
            if (cb) cb.checked = !!previewDraft[def.k];
        });
        ((templateApi(tpl) || {}).SELECTS || []).forEach(function (def) {
            var el = document.getElementById('mg-select-' + def.k);
            if (el) el.value = previewDraft[def.k];
        });
        // 粒子模板开「浅色模式」时预览底色换成浅色（粒子会变成深色墨点，深底上看不见）
        if (dlgEls && dlgEls.preview) dlgEls.preview.style.background = (tpl === 'particles' && previewDraft.lightMode) ? '#eef2f8' : '';
    }

    function applyDraftToEngines() {
        if (!previewDraft) return;
        var tpl = activeTemplate() || 'galaxy';
        if (editEngine && editTemplate === tpl) editEngine.setParams(previewDraft);
        if (miniEngine && miniTemplate === tpl) miniEngine.setParams(previewDraft);
        if (mainEngine && mainTemplate === tpl && !creating && editId === readCur()) mainEngine.setParams(previewDraft);
        // 粒子模板开「浅色模式」时预览底色换成浅色（粒子会变成深色墨点，深底上看不见）
        if (dlgEls && dlgEls.preview) dlgEls.preview.style.background = (tpl === 'particles' && previewDraft.lightMode) ? '#eef2f8' : '';
        syncPresetSelect();
    }

    function show(el, on) { if (el) el.style.display = on ? '' : 'none'; }

    // 弹窗两种模式：编辑已有预设 / 用「+」新建预设
    function applyDialogMode() {
        if (!dlg || !dlgEls) return;
        var isCreate = creating;
        var tpl = dlgEls.tplSel ? dlgEls.tplSel.value : '';
        var hasTpl = !isCreate || isTemplate(tpl);
        show(dlgEls.tplRow, isCreate);
        show(dlgEls.nameRow, isCreate && hasTpl);
        show(dlgEls.params, hasTpl);
        show(dlgEls.preview, true);
        if (dlgEls.placeholder) dlgEls.placeholder.style.display = hasTpl ? 'none' : '';
        dlgEls.reset.textContent = isCreate ? '取消' : '恢复默认';
        dlgEls.save.textContent = isCreate ? '确定' : '保存';
        dlgEls.done.style.display = isCreate ? 'none' : '';
    }

    function resetDraft() {
        if (creating) {
            var tpl = dlgEls && dlgEls.tplSel ? dlgEls.tplSel.value : 'galaxy';
            if (!isTemplate(tpl)) return;
            previewDraft = defaultsForTemplate(tpl);
        } else {
            var def = findPreset(editId);
            previewDraft = def ? normalizeFor(def.template || 'galaxy', clone(def.params || {})) : defaultsForTemplate('galaxy');
        }
        syncControls();
        applyDraftToEngines();
        toast('已恢复默认参数（点保存生效）');
    }

    function ensureEditEngine(tpl) {
        tpl = tpl || 'galaxy';
        requestAnimationFrame(function () {
            if (!dlg || !dlg.classList.contains('open')) return;
            var cv = document.getElementById('mg-edit-canvas');
            if (!cv || !previewDraft) return;
            if (editEngine && editTemplate !== tpl) { destroyEditEngine(); }
            if (!editEngine) { editEngine = createTemplateEngine(tpl, cv, previewDraft); }
            editTemplate = tpl;
            if (editEngine) { editEngine.setParams(previewDraft); editEngine.setRunning(true); }
        });
    }

    // 新建弹窗里选了模板之后：出现预览 + 参数 + 名字输入
    function onTemplateChange() {
        if (!dlg || !dlgEls || !creating) return;
        var tpl = dlgEls.tplSel ? dlgEls.tplSel.value : '';
        if (isTemplate(tpl)) {
            destroyEditEngine();
            editTemplate = tpl;
            previewDraft = defaultsForTemplate(tpl);
            renderParamsFor(tpl);
            applyDialogMode();
            syncControls();
            ensureEditEngine(tpl);
        } else {
            previewDraft = null;
            destroyEditEngine();
            editTemplate = null;
            applyDialogMode();
        }
    }

    function openEditor(id) {
        var def = findPreset(id);
        if (!def) return;
        buildDialog();
        creating = false;
        editId = def.id;
        var tpl = def.template || 'galaxy';
        editTemplate = tpl;
        previewDraft = paramsFor(def.id);
        if (dlgEls && dlgEls.title) dlgEls.title.textContent = '编辑「' + def.name + '」';
        renderParamsFor(tpl);
        applyDialogMode();
        dlg.classList.add('open');
        dlg.setAttribute('aria-hidden', 'false');
        syncControls();
        destroyEditEngine();
        // 挂上预览画布：等弹窗可见后再建引擎，尺寸才对
        ensureEditEngine(tpl);
    }

    // 点「+」：新建预设弹窗（先选模板，再出预览 + 参数 + 名字）
    function openCreator() {
        buildDialog();
        creating = true;
        editId = null;
        previewDraft = null;
        editTemplate = null;
        destroyEditEngine();
        if (dlgEls) {
            if (dlgEls.title) dlgEls.title.textContent = '新建预设';
            if (dlgEls.tplSel) dlgEls.tplSel.value = '';
            if (dlgEls.nameInp) dlgEls.nameInp.value = '';
        }
        applyDialogMode();
        if (dlgEls && dlgEls.preview) dlgEls.preview.style.background = '';
        dlg.classList.add('open');
        dlg.setAttribute('aria-hidden', 'false');
    }

    function confirmCreate() {
        if (!creating || !dlgEls) return;
        var tpl = dlgEls.tplSel ? dlgEls.tplSel.value : '';
        if (!isTemplate(tpl) || !previewDraft) { toast('先选一个模板'); return; }
        var name = String(dlgEls.nameInp && dlgEls.nameInp.value || '').trim();
        if (!name) { toast('先给预设取个名字'); if (dlgEls.nameInp) dlgEls.nameInp.focus(); return; }
        if (name.length > 12) name = name.slice(0, 12);
        var id = 'gc_' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
        var list = readCustom();
        list.push({ id: id, name: name, template: tpl, params: normalizeFor(tpl, clone(previewDraft)) });
        if (!writeCustom(list)) return;
        delete thumbCache[id];
        creating = false;
        closeEditor(false);
        if (window.MieMenuBg && typeof window.MieMenuBg.applyGalaxyPreset === 'function') {
            window.MieMenuBg.applyGalaxyPreset(id, true);
        } else {
            writeCur(id);
        }
        toast('已新建预设「' + name + '」，并换上它');
        // 把预设那一横排滑到最右，让新建的预设露出来
        setTimeout(function () {
            var row = document.getElementById('mmb-preset-row');
            if (!row) return;
            try { row.scrollTo({ left: row.scrollWidth, behavior: 'smooth' }); } catch (e) { row.scrollLeft = row.scrollWidth; }
        }, 80);
    }

    function saveDraft() {
        if (creating) { confirmCreate(); return; }
        if (!editId || !previewDraft) { closeEditor(false); return; }
        var ok = writeOverride(editId, previewDraft);
        if (ok) {
            delete thumbCache[editId];
            var wasCur = readCur() === editId;
            // 保存后直接拿这套参数用（没选中的预设顺手切过去）
            if (window.MieMenuBg && typeof window.MieMenuBg.applyGalaxyPreset === 'function') {
                window.MieMenuBg.applyGalaxyPreset(editId, wasCur);
            } else {
                writeCur(editId);
            }
            toast('已保存「' + (findPreset(editId) ? findPreset(editId).name : '星系') + '」参数');
        }
        closeEditor(false);
    }

    function closeEditor(cancel) {
        if (!dlg) return;
        dlg.classList.remove('open');
        dlg.setAttribute('aria-hidden', 'true');
        destroyEditEngine();
        creating = false;
        editTemplate = null;
        previewDraft = null; editId = null;
        if (dlgEls && dlgEls.nameInp) dlgEls.nameInp.value = '';
    }

    function destroyEditEngine() {
        if (editEngine) { try { editEngine.destroy(); } catch (e) { /* ignore */ } editEngine = null; }
    }

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && dlg && dlg.classList.contains('open')) closeEditor(true);
    });

    window.MenuGalaxy = {
        CFG_KEY: CFG_KEY,
        CUR_KEY: CUR_KEY,
        CUSTOM_KEY: CUSTOM_KEY,
        presets: function () { return allPresets(); },
        customPresets: function () { return readCustom().slice(); },
        templateOf: templateOf,
        paramsFor: paramsFor,
        defaultsFor: function (id) {
            var def = findPreset(id) || PRESETS[0];
            return normalizeFor(def.template || 'galaxy', clone(def.params || {}));
        },
        hasOverride: hasOverride,
        curId: readCur,
        select: writeCur,
        thumb: thumbFor,
        openEditor: openEditor,
        openCreator: openCreator,
        mountMain: mountMain,
        unmountMain: unmountMain,
        mountPreview: mountPreview,
        unmountPreview: unmountPreview,
        restartIntro: function () { if (mainEngine) mainEngine.restartIntro(); },
        triggerWarp: function () { if (mainEngine) mainEngine.triggerWarp(); },
        _debug: function () {
            return {
                main: mainEngine ? mainEngine.state() : null,
                mini: miniEngine ? miniEngine.state() : null, edit: editEngine ? editEngine.state() : null,
                cur: readCur(),
                editId: editId,
                editTemplate: editTemplate,
                creating: creating,
                draft: previewDraft ? clone(previewDraft) : null,
                overrides: readAllOverrides(),
                custom: readCustom()
            };
        },
        _destroyEditEngine: function () { destroyEditEngine(); }
    };

    /* ---------- 预设背景标题栏「管理」左边的「+」：新建自定义预设 ---------- */
    function bindPlusButton() {
        var btn = document.getElementById('mmb-preset-plus-btn');
        if (!btn || btn.__mgPlusBound) return;
        btn.__mgPlusBound = true;
        btn.addEventListener('click', function (ev) {
            ev.preventDefault();
            openCreator();
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindPlusButton);
    else bindPlusButton();
    window.addEventListener('load', bindPlusButton);
})();
