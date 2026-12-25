/* ============================================================
   menu_lightning.js — React Bits「Lightning」闪电背景（WebGL2 着色器原样移植）
   作为「预设背景 → + → 新建预设」里的第二个模板：
     · 参数与官网一致：颜色、闪电数量、间距、分叉、左右偏移、角度、大小、粗细、光晕、
       亮度、放电速度、闪烁、手指吸引、边缘淡出、不透明度 + 手指跟随/点击落雷/进场动画/浅色模式
     · 手指划过闪电会朝手指弯；点一下在点的位置劈下一道雷
   ============================================================ */
(function () {
    'use strict';

    var VERTEX = "#version 300 es\nin vec2 aPosition;\nvoid main() {\n  gl_Position = vec4(aPosition, 0.0, 1.0);\n}\n";
    var FRAGMENT = "#version 300 es\nprecision highp float;\n\nuniform vec2 uResolution;\nuniform float uPhase;\nuniform vec3 uColor;\nuniform float uIntensity;\nuniform float uSize;\nuniform float uThickness;\nuniform float uGlow;\nuniform float uFlicker;\nuniform float uBranches;\nuniform float uXOffset;\nuniform float uAngle;\nuniform float uSpread;\nuniform int uBolts;\nuniform vec4 uPointer;\nuniform vec4 uStrikes[4];\nuniform vec4 uStrikeInfo[4];\nuniform float uFlash;\nuniform float uIntro;\nuniform float uLight;\nuniform float uFade;\nuniform float uOpacity;\n\nout vec4 outColor;\n\nconst float TAU = 6.28318530718;\nconst float PERIOD = 8.0;\nconst float WARP = 2.1;\n\nvec2 hash22(vec2 p) {\n  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));\n  p3 += dot(p3, p3.yzx + 33.33);\n  return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;\n}\n\nfloat hash11(float p) {\n  p = fract(p * 0.1031);\n  p *= p + 33.33;\n  p *= p + p;\n  return fract(p);\n}\n\nfloat gnoise(vec2 p, float period) {\n  vec2 i = floor(p);\n  vec2 f = fract(p);\n  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);\n  float a = dot(hash22(mod(i, period)), f);\n  float b = dot(hash22(mod(i + vec2(1.0, 0.0), period)), f - vec2(1.0, 0.0));\n  float c = dot(hash22(mod(i + vec2(0.0, 1.0), period)), f - vec2(0.0, 1.0));\n  float d = dot(hash22(mod(i + vec2(1.0, 1.0), period)), f - vec2(1.0, 1.0));\n  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);\n}\n\nfloat fbm(vec2 p, int octaves) {\n  float value = 0.0;\n  float amplitude = 0.5;\n  float period = PERIOD;\n  for (int i = 0; i < 8; i++) {\n    if (i >= octaves) break;\n    value += amplitude * gnoise(p, period);\n    p = p * 2.0 + vec2(17.0, 31.0);\n    period *= 2.0;\n    amplitude *= 0.5;\n  }\n  return value;\n}\n\nfloat warpField(vec2 q, float base, float reach, int octaves) {\n  float value = 0.0;\n  float amplitude = 0.5;\n  float period = PERIOD;\n  for (int i = 0; i < 8; i++) {\n    if (i >= octaves) break;\n    float weight = 1.0;\n    if (i >= 3) {\n      float estimate = abs(base + value * WARP);\n      weight = 1.0 - smoothstep(reach * 0.6, reach, estimate);\n      if (weight <= 0.0) break;\n      reach *= 0.62;\n    }\n    value += amplitude * gnoise(q, period) * weight;\n    q = q * 2.0 + vec2(17.0, 31.0);\n    period *= 2.0;\n    amplitude *= 0.5;\n  }\n  return value * WARP;\n}\n\nfloat flicker(float seed) {\n  float steady = 0.82 + 0.18 * sin(TAU * (uPhase * 13.0 + seed)) * sin(TAU * (uPhase * 7.0 + seed * 1.7));\n  float burst = 0.0;\n  for (int j = 0; j < 3; j++) {\n    float at = hash11(seed * 17.0 + float(j) * 5.3);\n    float since = fract(uPhase - at) * 10.0;\n    burst += exp(-since * 7.0) * (0.75 + 0.45 * sin(since * 70.0));\n  }\n  return mix(1.0, steady + burst * 0.9, uFlicker);\n}\n\nfloat glow(float d, float width) {\n  float reach = d / (width * 3.5);\n  return width / (d + width * 0.08) / (1.0 + reach * reach);\n}\n\nvec2 gDrift;\nfloat gWidth;\nfloat gCore;\nfloat gPixel;\n\nvec3 bolt(\n  vec2 p,\n  vec2 offset,\n  float seed,\n  float pinned,\n  float front,\n  float strength,\n  float branches,\n  float blink,\n  float branchGain,\n  vec2 range,\n  float heat,\n  int octaves\n) {\n  vec2 q = p * uSize + gDrift + offset;\n  float pin = pinned > 0.5 ? fbm(gDrift + offset, octaves) * WARP : 0.0;\n  float warp = warpField(q, p.x - pin, 1.3 * max(1.0, uGlow), octaves) - pin;\n  float crackle = heat > 0.001 ? heat * 0.012 * gnoise(q * 9.0 + vec2(41.0, 7.0), PERIOD * 9.0) : 0.0;\n  float x = p.x + warp + crackle;\n  float d = length(vec2(x, max(front - p.y, 0.0)));\n  float energy = glow(d, gWidth * (1.0 + heat * 0.6)) * strength;\n  float core = (1.0 - smoothstep(gCore - gPixel, gCore + gPixel, d)) * min(strength, 1.6);\n  float line = glow(d, gWidth * 0.55) * strength;\n\n  for (int k = 0; k < 6; k++) {\n    float order = float(k) + 0.5;\n    if (order > branches + heat * 2.0) break;\n    float h = seed * 31.0 + float(k) * 13.7;\n    float start = mix(range.x, range.y, hash11(h));\n    float span = mix(0.22, 0.7, hash11(h + 3.0));\n    if (pinned > 0.5) span = min(span, max(start - 0.04, 0.06));\n    float along = (start - p.y) / span;\n    if (along <= 0.0 || along >= 1.0) continue;\n    float side = hash11(h + 1.0) > 0.5 ? 1.0 : -1.0;\n    float slope = mix(0.35, 1.15, hash11(h + 2.0));\n    float offset = x - side * slope * (start - p.y);\n    if (abs(offset) - 0.12 * along > gWidth * 13.0) continue;\n    float gain = branchGain;\n    if (blink > 0.5) {\n      float window = fract(uPhase * 3.0 + hash11(h + 4.0));\n      float shown = smoothstep(0.0, 0.03, window) * (1.0 - smoothstep(0.3, 0.42, window));\n      gain *= max(shown, heat * 0.8);\n      if (gain <= 0.001) continue;\n      gain *= flicker(seed + order);\n    }\n    if (gain <= 0.001) continue;\n    vec2 jq = q * 3.0 + vec2(order * 11.0, order * 5.0);\n    float jag = (gnoise(jq, PERIOD * 3.0) * 0.12 + gnoise(jq * 3.0 + vec2(5.0, 9.0), PERIOD * 9.0) * 0.035) * along;\n    float bd = abs(offset - jag);\n    float taper = pow(1.0 - along, 1.6) * smoothstep(0.0, 0.2, along) * smoothstep(front, front + 0.08, p.y);\n    energy += glow(bd, gWidth * 0.4) * taper * gain;\n    line += glow(bd, gWidth * 0.2) * taper * gain;\n    core += (1.0 - smoothstep(gCore * 0.6 - gPixel, gCore * 0.6 + gPixel, bd)) * taper * min(gain, 1.0) * 0.8;\n  }\n  return vec3(energy, core, line);\n}\n\nvoid main() {\n  vec2 uv = (2.0 * gl_FragCoord.xy - uResolution) / uResolution.y;\n  gPixel = 2.0 / uResolution.y;\n  gDrift = vec2(PERIOD) * uPhase;\n  gWidth = 0.07 * uGlow;\n  gCore = 0.0032 * uThickness;\n  float ca = cos(uAngle);\n  float sa = sin(uAngle);\n  mat2 turn = mat2(ca, -sa, sa, ca);\n  vec2 local = turn * uv;\n  vec2 pointer = turn * uPointer.xy;\n  vec2 toPointer = uv - uPointer.xy;\n  float heat = uPointer.z * exp(-dot(toPointer, toPointer) / 0.09);\n  int octaves = uResolution.y > 1400.0 ? 8 : 7;\n\n  float energy = 0.0;\n  float core = 0.0;\n  float line = 0.0;\n\n  for (int b = 0; b < 4; b++) {\n    if (b >= uBolts) break;\n    float seed = float(b) * 7.13 + 0.37;\n    float lane = uXOffset + (float(b) - 0.5 * float(uBolts - 1)) * uSpread;\n    vec2 p = local - vec2(lane, 0.0);\n    float near = exp(-pow(pointer.x - lane, 2.0) / 0.5);\n    float lean = uPointer.z * uPointer.w * near * exp(-pow(p.y - pointer.y, 2.0) / 0.14);\n    p.x -= lean * clamp(pointer.x - lane, -0.45, 0.45) * 0.55;\n    float reveal = uIntro >= 1.0 ? 1.0 : smoothstep(0.0, 0.08, uv.y - (1.1 - 2.4 * uIntro));\n    float strength = flicker(seed) * reveal * (1.0 + heat * 1.4) * (1.0 + uFlash);\n    vec3 hit = bolt(\n      p,\n      vec2(float(b) * 3.0, float(b) * 5.0),\n      seed,\n      0.0,\n      -1000.0,\n      strength,\n      uBranches * 6.0,\n      1.0,\n      reveal,\n      vec2(-0.75, 0.9),\n      heat,\n      octaves\n    );\n    energy += hit.x;\n    core += hit.y;\n    line += hit.z;\n  }\n\n  for (int j = 0; j < 4; j++) {\n    vec4 strike = uStrikes[j];\n    if (strike.w <= 0.001) continue;\n    vec4 info = uStrikeInfo[j];\n    vec2 p = local - turn * strike.xy;\n    if (p.y < strike.z - 1.6) continue;\n    vec3 hit = bolt(\n      p,\n      vec2(info.x * 0.731, info.x * 1.377),\n      info.x,\n      1.0,\n      strike.z,\n      strike.w,\n      uBranches * 6.0,\n      0.0,\n      strike.w,\n      vec2(0.12, info.y),\n      heat,\n      octaves\n    );\n    energy += hit.x + info.z * strike.w * glow(length(p), gWidth * 0.5) * 0.12;\n    core += hit.y;\n    line += hit.z;\n  }\n\n  float e = energy * uIntensity * 0.6;\n  float hot = clamp(core + smoothstep(6.0, 20.0, e) * 0.55, 0.0, 1.0);\n  vec2 edge = min(gl_FragCoord.xy, uResolution - gl_FragCoord.xy) / (uResolution.y * max(uFade, 0.0001) * 0.5);\n  float fade = uFade > 0.0 ? smoothstep(0.0, 1.0, edge.x) * smoothstep(0.0, 1.0, edge.y) : 1.0;\n\n  vec3 rgb;\n  float alpha;\n  if (uLight > 0.5) {\n    float stroke = smoothstep(1.0, 3.6, line * uIntensity);\n    float halo = 1.0 - exp(-e * 0.35);\n    vec3 ink = uColor * 0.82;\n    alpha = clamp(stroke + halo * 0.15, 0.0, 1.0);\n    rgb = mix(ink, vec3(1.0), hot * 0.85) * alpha;\n  } else {\n    vec3 lit = 1.0 - exp(-uColor * e * 0.9);\n    rgb = mix(lit, vec3(1.0), hot);\n    alpha = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 1.0);\n  }\n  float keep = fade * uOpacity;\n  outColor = vec4(rgb * keep, alpha * keep);\n}\n";

    var MAX_BOLTS = 4, MAX_STRIKES = 4, LEADER = 0.11, LIFE = 1.3;

    var DEFAULTS = {
        color: '#4d6bff', bolts: 1, spread: 0.6, branches: 0.5, xOffset: 0, angle: 0,
        size: 1, thickness: 1, glow: 1, intensity: 1, speed: 1, flicker: 0.6,
        mouseInteraction: true, mouseStrength: 1, clickStrike: true, intro: true,
        fade: 0, opacity: 1, lightMode: false
    };

    var SLIDERS = [
        { k: 'bolts', label: '闪电数量', min: 1, max: 4, step: 1, int: true },
        { k: 'spread', label: '闪电间距', min: 0, max: 2, step: 0.05, fmt: 'x' },
        { k: 'branches', label: '分叉多少', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'xOffset', label: '左右偏移', min: -1, max: 1, step: 0.05, fmt: 'x' },
        { k: 'angle', label: '闪电角度', min: -180, max: 180, step: 1, unit: '°' },
        { k: 'size', label: '闪电大小', min: 0.2, max: 3, step: 0.05, fmt: 'x' },
        { k: 'thickness', label: '闪电粗细', min: 0.2, max: 3, step: 0.05, fmt: 'x' },
        { k: 'glow', label: '光晕大小', min: 0.2, max: 3, step: 0.05, fmt: 'x' },
        { k: 'intensity', label: '亮度', min: 0.1, max: 2, step: 0.05, fmt: 'x' },
        { k: 'speed', label: '放电速度', min: 0.1, max: 3, step: 0.1, fmt: 'x' },
        { k: 'flicker', label: '闪烁强度', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'mouseStrength', label: '手指吸引', min: 0, max: 2, step: 0.05, fmt: 'x' },
        { k: 'fade', label: '边缘淡出', min: 0, max: 1, step: 0.05, fmt: 'pct' },
        { k: 'opacity', label: '不透明度', min: 0.1, max: 1, step: 0.05, fmt: 'pct' }
    ];
    var TOGGLES = [
        { k: 'mouseInteraction', label: '手指跟随', note: '手指移过去，闪电会朝手指方向弯' },
        { k: 'clickStrike', label: '点击落雷', note: '在页面上点一下，点的地方会劈下一道雷' },
        { k: 'intro', label: '进场动画', note: '进入页面时闪电从上往下劈出来' },
        { k: 'lightMode', label: '浅色模式', note: '白底上用：闪电变成深色线条' }
    ];
    var COLOR_FIELD = { k: 'color', label: '闪电颜色' };

    /* ---------- 官网内置预设（与 reactbits.dev Lightning 演示页的 5 个预设一致） ---------- */
    var SHAPE_KEYS = ['bolts', 'spread', 'branches', 'xOffset', 'angle', 'size', 'thickness', 'glow', 'intensity', 'speed', 'flicker', 'fade'];
    var PRESETS = [
        { value: 'bolt', label: '闪电', params: {} },
        { value: 'storm', label: '风暴', params: { bolts: 3, spread: 0.8, branches: 0.8, flicker: 0.85, glow: 0.9 } },
        { value: 'arc', label: '电弧', params: { angle: 90, branches: 0.2, speed: 2.2, size: 1.3, glow: 0.75, flicker: 0.9 } },
        { value: 'calm', label: '宁静', params: { branches: 0.25, speed: 0.45, flicker: 0.15, glow: 1.35, fade: 0.4 } },
        { value: 'fine', label: '细丝', params: { size: 1.8, thickness: 0.7, glow: 0.65, branches: 1, xOffset: 0.35 } }
    ];
    // 换预设只换形状参数；颜色和各个开关保持当前设置不动（和官网一样）
    function presetParams(name, keep) {
        var out = normalize({});
        var def = null;
        for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].value === name) { def = PRESETS[i]; break; }
        if (!def) return out;
        for (var k in def.params) { if (Object.prototype.hasOwnProperty.call(def.params, k)) out[k] = def.params[k]; }
        if (keep && typeof keep === 'object') {
            var stay = ['color', 'mouseInteraction', 'mouseStrength', 'clickStrike', 'intro', 'opacity', 'lightMode'];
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
            for (var j = 0; j < SHAPE_KEYS.length; j++) {
                if (!sameVal(exp[SHAPE_KEYS[j]], s[SHAPE_KEYS[j]])) { ok = false; break; }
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
    function normColor(c) {
        var s = String(c == null ? '' : c).trim();
        if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
        if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
        return DEFAULTS.color;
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
        out.color = normColor(out.color);
        for (var i = 0; i < SLIDERS.length; i++) {
            var s = SLIDERS[i];
            var val = Number(out[s.k]);
            if (!isFinite(val)) val = Number(DEFAULTS[s.k]);
            val = clamp(val, s.min, s.max);
            if (s.int) val = Math.round(val);
            out[s.k] = val;
        }
        return out;
    }
    function toRgb(color) {
        var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color || '').trim());
        if (!m) return [0.5, 0.6, 1];
        var hex = m[1].length === 3 ? m[1].replace(/./g, function (d) { return d + d; }) : m[1];
        return [0, 2, 4].map(function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; });
    }
    function smootherstep(t) {
        var x = Math.min(1, Math.max(0, t));
        return x * x * x * (x * (x * 6 - 15) + 10);
    }
    function compile(gl, type, source) {
        var sh = gl.createShader(type);
        gl.shaderSource(sh, source);
        gl.compileShader(sh);
        return sh;
    }
    var UNIFORMS = ['uResolution', 'uPhase', 'uColor', 'uIntensity', 'uSize', 'uThickness', 'uGlow', 'uFlicker', 'uBranches', 'uXOffset', 'uAngle', 'uSpread', 'uBolts', 'uPointer', 'uStrikes', 'uStrikeInfo', 'uFlash', 'uIntro', 'uLight', 'uFade', 'uOpacity'];

    /* ---------- 缩略图：2D 画一道闪电 ---------- */
    function thumb(params) {
        var p = normalize(params);
        var S = 128, c = document.createElement('canvas');
        c.width = S; c.height = S;
        var g = c.getContext('2d');
        if (!g) return '';
        g.fillStyle = '#05060f';
        g.fillRect(0, 0, S, S);
        var rgb = toRgb(p.color);
        var cr = Math.round(rgb[0] * 255), cg = Math.round(rgb[1] * 255), cb = Math.round(rgb[2] * 255);
        var col = 'rgb(' + cr + ',' + cg + ',' + cb + ')';
        // 光晕
        var rg = g.createRadialGradient(S * 0.5, S * 0.5, 2, S * 0.5, S * 0.5, S * 0.62);
        rg.addColorStop(0, 'rgba(' + cr + ',' + cg + ',' + cb + ',.32)');
        rg.addColorStop(1, 'rgba(' + cr + ',' + cg + ',' + cb + ',0)');
        g.fillStyle = rg; g.fillRect(0, 0, S, S);
        // 一道折线闪电（固定随机种子，每次缩略图一致）
        var seed = 7;
        function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
        var pts = [];
        var x = S * (0.5 + p.xOffset * 0.25), y = -6;
        pts.push([x, y]);
        for (var i = 0; i < 11; i++) {
            y += (S + 12) / 11;
            x += (rnd() - 0.5) * S * 0.34;
            x = clamp(x, 10, S - 10);
            pts.push([x, y]);
        }
        function stroke(width, colorStr, alpha) {
            g.globalAlpha = alpha; g.strokeStyle = colorStr; g.lineWidth = width;
            g.lineJoin = 'round'; g.lineCap = 'round';
            g.beginPath();
            for (var j = 0; j < pts.length; j++) { if (j === 0) g.moveTo(pts[j][0], pts[j][1]); else g.lineTo(pts[j][0], pts[j][1]); }
            g.stroke();
        }
        stroke(9, col, 0.28);
        stroke(5, col, 0.55);
        stroke(2.4, '#ffffff', 0.95);
        // 小分叉
        g.globalAlpha = 0.8; g.strokeStyle = col; g.lineWidth = 1.4;
        var bi = 4;
        g.beginPath(); g.moveTo(pts[bi][0], pts[bi][1]); g.lineTo(pts[bi][0] + 16, pts[bi][1] + 18); g.lineTo(pts[bi][0] + 10, pts[bi][1] + 30); g.stroke();
        g.beginPath(); g.moveTo(pts[7][0], pts[7][1]); g.lineTo(pts[7][0] - 15, pts[7][1] + 15); g.stroke();
        g.globalAlpha = 1;
        try { return c.toDataURL('image/png'); } catch (e) { return ''; }
    }

    /* ---------- 引擎（WebGL2） ---------- */
    function createEngine(canvas, initial) {
        var s = normalize(initial);
        var gl = null;
        try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false }); } catch (e) { gl = null; }
        if (!gl) {
            return {
                fallback: true,
                setParams: function (p) { s = normalize(p); },
                setRunning: function () { },
                restartIntro: function () { },
                triggerStrike: function () { },
                triggerWarp: function () { },
                state: function () { return { running: false, size: [canvas.width, canvas.height], phase: 0, time: 0, boost: 0, active: 0, fallback: true }; },
                destroy: function () { }
            };
        }

        var program = gl.createProgram();
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            return {
                fallback: true,
                setParams: function (p) { s = normalize(p); },
                setRunning: function () { }, restartIntro: function () { }, triggerStrike: function () { }, triggerWarp: function () { },
                state: function () { return { running: false, size: [canvas.width, canvas.height], phase: 0, time: 0, boost: 0, active: 0, fallback: true }; },
                destroy: function () { try { gl.deleteProgram(program); } catch (e) { } }
            };
        }
        var uniforms = {};
        UNIFORMS.forEach(function (name) { uniforms[name] = gl.getUniformLocation(program, name); });
        var buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        var position = gl.getAttribLocation(program, 'aPosition');

        var reduce = false;
        try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { reduce = false; }
        var view = { width: 1, height: 1 };
        var pointer = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, presence: 0, inside: false };
        var strikes = [];
        for (var i = 0; i < MAX_STRIKES; i++) strikes.push({ x: 0, y: 0, born: -1, seed: 0, reach: 2 });
        var strikeData = new Float32Array(MAX_STRIKES * 4);
        var infoData = new Float32Array(MAX_STRIKES * 4);
        var next = 0;
        var phase = 0.21;
        var introStart = s.intro && !reduce ? -1 : null;
        var visible = true, running = false, destroyed = false, raf = 0, last = 0, flashNow = 0;

        function resize() {
            if (destroyed) return;
            var r = canvas.getBoundingClientRect();
            var ratio = Math.min(window.devicePixelRatio || 1, 2);
            view.width = Math.max(1, canvas.clientWidth || r.width || (canvas.parentElement && canvas.parentElement.clientWidth) || 1);
            view.height = Math.max(1, canvas.clientHeight || r.height || (canvas.parentElement && canvas.parentElement.clientHeight) || 1);
            var width = Math.max(1, Math.round(view.width * ratio));
            var height = Math.max(1, Math.round(view.height * ratio));
            if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        }
        function toUv(x, y) {
            return [(2 * x - view.width) / view.height, (view.height - 2 * y) / view.height];
        }
        function draw(now) {
            if (destroyed) return;
            var rgb = toRgb(s.color);
            var flash = 0;
            for (var j = 0; j < MAX_STRIKES; j++) {
                var strike = strikes[j];
                var age = strike.born < 0 ? -1 : (now - strike.born) / 1000;
                var base = j * 4;
                if (age < 0 || age > LIFE) {
                    strikeData.fill(0, base, base + 4); infoData.fill(0, base, base + 4);
                    continue;
                }
                var progress = Math.min(1, age / LEADER);
                var since = age - LEADER;
                var env = 0.45 + 0.35 * progress;
                if (since >= 0) {
                    env = 1.8 * Math.exp(-since * 5.5) * (0.85 + 0.2 * Math.sin(since * 70));
                    if (since > 0.17) env += Math.exp(-(since - 0.17) * 9);
                    if (since > 0.33) env += 0.7 * Math.exp(-(since - 0.33) * 10);
                    flash += 0.5 * Math.exp(-since * 9);
                    if (since > 0.17) flash += 0.25 * Math.exp(-(since - 0.17) * 12);
                }
                env *= 1 - smootherstep((age - (LIFE - 0.4)) / 0.4);
                strikeData[base] = strike.x; strikeData[base + 1] = strike.y;
                strikeData[base + 2] = strike.reach * (1 - Math.pow(progress, 1.6));
                strikeData[base + 3] = env;
                infoData[base] = strike.seed; infoData[base + 1] = strike.reach;
                infoData[base + 2] = since >= 0 ? 1 : 0; infoData[base + 3] = 0;
            }
            flashNow = Math.min(1, flash);
            if (!s.intro) introStart = null;
            var introAmount = introStart === null ? 1 : introStart < 0 ? 0 : Math.min(1, (now - introStart) / 420);
            var puv = toUv(pointer.x, pointer.y);
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.enableVertexAttribArray(position);
            gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
            gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
            gl.uniform1f(uniforms.uPhase, phase);
            gl.uniform3f(uniforms.uColor, rgb[0], rgb[1], rgb[2]);
            gl.uniform1f(uniforms.uIntensity, Math.max(0, s.intensity));
            gl.uniform1f(uniforms.uSize, Math.max(0.05, s.size));
            gl.uniform1f(uniforms.uThickness, Math.max(0, s.thickness));
            gl.uniform1f(uniforms.uGlow, Math.max(0.01, s.glow));
            gl.uniform1f(uniforms.uFlicker, reduce ? 0 : Math.min(1, Math.max(0, s.flicker)));
            gl.uniform1f(uniforms.uBranches, Math.min(1, Math.max(0, s.branches)));
            gl.uniform1f(uniforms.uXOffset, s.xOffset);
            gl.uniform1f(uniforms.uAngle, (s.angle * Math.PI) / 180);
            gl.uniform1f(uniforms.uSpread, s.spread);
            gl.uniform1i(uniforms.uBolts, Math.min(MAX_BOLTS, Math.max(1, Math.round(s.bolts))));
            gl.uniform4f(uniforms.uPointer, puv[0], puv[1], pointer.presence, Math.max(0, s.mouseStrength));
            gl.uniform4fv(uniforms.uStrikes, strikeData);
            gl.uniform4fv(uniforms.uStrikeInfo, infoData);
            gl.uniform1f(uniforms.uFlash, Math.min(1, flash));
            gl.uniform1f(uniforms.uIntro, introAmount);
            gl.uniform1f(uniforms.uLight, s.lightMode ? 1 : 0);
            gl.uniform1f(uniforms.uFade, Math.min(1, Math.max(0, s.fade)));
            gl.uniform1f(uniforms.uOpacity, Math.min(1, Math.max(0, s.opacity)));
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        function frame(now) {
            raf = 0;
            if (destroyed || !running || !visible || document.hidden) return;
            var dt = last ? Math.min(0.05, (now - last) / 1000 || 0) : 1 / 60;
            last = now;
            if (introStart !== null && introStart < 0) introStart = now;
            if (!reduce) phase = (phase + (dt * Math.max(0, s.speed)) / 10) % 1;
            var steps = Math.max(1, Math.ceil(dt / (1 / 120)));
            var h = dt / steps;
            for (var n = 0; n < steps; n++) {
                pointer.vx += (120 * (pointer.tx - pointer.x) - 19 * pointer.vx) * h;
                pointer.vy += (120 * (pointer.ty - pointer.y) - 19 * pointer.vy) * h;
                pointer.x += pointer.vx * h;
                pointer.y += pointer.vy * h;
            }
            var goal = s.mouseInteraction && pointer.inside && !reduce ? 1 : 0;
            pointer.presence += (goal - pointer.presence) * (1 - Math.exp(-dt / (goal > pointer.presence ? 0.3 : 0.55)));
            draw(now);
            raf = requestAnimationFrame(frame);
        }
        function wake() {
            if (!raf && running && visible && !document.hidden && !destroyed) { last = 0; raf = requestAnimationFrame(frame); }
        }
        function locate(e) {
            var rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return [0, 0, false];
            var x = e.clientX - rect.left, y = e.clientY - rect.top;
            return [x, y, x >= 0 && y >= 0 && x <= rect.width && y <= rect.height];
        }
        function onMove(e) {
            if (!running || destroyed) return;
            var loc = locate(e);
            if (loc[2] && !pointer.inside && pointer.presence < 0.02) {
                pointer.x = loc[0]; pointer.y = loc[1]; pointer.vx = pointer.vy = 0;
            }
            pointer.tx = loc[0]; pointer.ty = loc[1]; pointer.inside = loc[2];
        }
        function onLeave(e) { if (e && e.relatedTarget) return; pointer.inside = false; }
        function doStrike(x, y) {
            if (reduce) return;
            var uv = toUv(x, y);
            var radians = (s.angle * Math.PI) / 180;
            var sa = Math.sin(radians), ca = Math.cos(radians);
            var top = (view.width / view.height) * Math.abs(sa) + Math.abs(ca);
            var strike = strikes[next];
            next = (next + 1) % MAX_STRIKES;
            strike.x = uv[0]; strike.y = uv[1];
            strike.reach = top - (-sa * uv[0] + ca * uv[1]) + 0.2;
            strike.born = performance.now();
            strike.seed = Math.random() * 100;
            if (running) wake();
        }
        function onDown(e) {
            if (!running || destroyed || !s.clickStrike || reduce) return;
            var loc = locate(e);
            if (!loc[2]) return;
            doStrike(loc[0], loc[1]);
        }
        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('pointerdown', onDown, { passive: true, capture: true });
        document.documentElement.addEventListener('pointerleave', onLeave);

        var ro = null;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(function () { resize(); draw(performance.now()); wake(); });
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
        draw(performance.now());

        return {
            setParams: function (p) { s = normalize(p); draw(performance.now()); },
            resize: resize,
            setRunning: function (v) {
                v = !!v;
                if (v === running) { if (v) { resize(); draw(performance.now()); wake(); } return; }
                running = v;
                if (running) { resize(); draw(performance.now()); wake(); }
                else if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0; }
            },
            restartIntro: function () {
                if (reduce || !s.intro) return;
                introStart = -1;
                wake();
            },
            triggerStrike: function () { doStrike(view.width * 0.5, view.height * 0.32); },
            triggerWarp: function () { doStrike(view.width * 0.5, view.height * 0.32); },
            state: function () {
                return { time: phase, phase: phase, boost: flashNow, active: pointer.presence, running: running, size: [canvas.width, canvas.height] };
            },
            destroy: function () {
                destroyed = true; running = false;
                if (raf) { cancelAnimationFrame(raf); raf = 0; }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerdown', onDown, { capture: true });
                document.documentElement.removeEventListener('pointerleave', onLeave);
                if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } }
                if (io) { try { io.disconnect(); } catch (e) { /* ignore */ } }
                try { gl.deleteBuffer(buffer); } catch (e) { /* ignore */ }
                try { gl.deleteProgram(program); } catch (e) { /* ignore */ }
                try { var ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { /* ignore */ }
            }
        };
    }

    window.MenuLightning = {
        DEFAULTS: DEFAULTS,
        SLIDERS: SLIDERS,
        TOGGLES: TOGGLES,
        COLOR_FIELD: COLOR_FIELD,
        PRESETS: PRESETS,
        presetParams: presetParams,
        matchPreset: matchPreset,
        normalize: normalize,
        thumb: thumb,
        createEngine: createEngine
    };
})();