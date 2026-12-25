/* MenuRays —— React Bits「Particle Rays（粒子射线）」背景的独立引擎实现
   官网：https://reactbits.dev/backgrounds/particle-rays
   参数 / 默认值 / 着色器与官网一致；对外接口同 window.MenuLightning（DEFAULTS / SLIDERS / TOGGLES / COLOR_FIELDS / normalize / thumb / createEngine） */
(function () {
    'use strict';
    var MAX_WAVES = 6;

    var FIELD = "#version 300 es\nprecision highp float;\nuniform vec2 resolution;\nuniform vec2 source;\nuniform vec2 scale;\nuniform mat2 rotation;\nuniform float time;\nuniform float reveal;\nuniform float rays;\nuniform float intensity;\nuniform vec3 tint;\nuniform bool light;\nuniform vec4 waves[6];\nuniform int waveCount;\n\nfloat bell(float x) { return exp(-x*x); }\nfloat hash(float n) {\n  vec3 v = fract(vec3(n) * vec3(.1031, .11369, .13787));\n  v += dot(v, v.yzx + 19.19);\n  return fract((v.x + v.y) * v.z);\n}\n\n// Project through a moving aperture. Each slit has a fine core and a diffuse shoulder.\nfloat aperture(vec2 p) {\n  float x = p.x * rays / (.52 * max(.45, 1. + 2.15 * p.y));\n  x += .19 * sin(1.72 * x + 3.8) + .08 * sin(3.1 * x + .24 * time) - .16;\n  float slit = floor(x + .5);\n  float seed = hash(slit + 24.);\n  float shift = .09 * sin(slit * 4.1 + time * .24) + .065 * sin(time * .51 + seed * 31.);\n  float d = x - slit - shift;\n  float shaft = bell(d / (.14 + .2 * seed)) + .29 * bell((d - .14) * 7.);\n  float flutter = .7 + .30 * sin(time * .46 + seed * 47.);\n  float edge = 1. - smoothstep(.3, .50, abs(x) / rays);\n  float fringes = 1. - smoothstep(.31, .49, abs(x - slit));\n  return shaft * flutter * (.58 + seed) * edge * fringes;\n}\n\nfloat illumination(vec2 p, float shafts) {\n  float y = max(p.y, 0.);\n  float a = bell(p.x / (.127 + .035 * y));\n  float b = bell(p.x / (.249 + .105 * y));\n  float c = bell(p.x / (.65 + .06 * y));\n  float column = .71 * a * bell(y * 3.88) + .30 * b * bell(y * 1.83) + .088 * c * bell(y * 1.79);\n  float plume = .24 * bell(p.x / (.056 + .108 * y)) * bell((y - .36) * 3.47);\n  plume += .066 * bell(p.x / .19) * bell((y - .69) * 6.2);\n  plume += .043 * bell(p.x / .08) * bell((y - .46) * 12.);\n  float fan = bell(p.x / (.208 + .34 * y));\n  float contrast = .33 - .17 * bell(p.x / (.060 + .14 * y));\n  float streaks = (shafts - .19) * contrast * bell(y * 4.65) * fan;\n  return max(0., column + plume + streaks) * smoothstep(-.2, .0, p.y) * (1. - smoothstep(.83, 1.1, y));\n}\n\nfloat opening(float y) {\n  float delay = max(y, 0.) * .395;\n  float elapsed = reveal * 1.6;\n  float front = smoothstep(-.065, .57, elapsed - delay);\n  float ignition = .21 * bell((elapsed - .12) / .12) * bell(y / .067);\n  return mix(front + ignition, 1., smoothstep(.4, .625, elapsed)) * smoothstep(0., .075, reveal);\n}\n";
    var SCREEN_VERTEX = "#version 300 es\nvoid main() {\n  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);\n  gl_Position = vec4(p, 0., 1.);\n}";
    var BEAM_FRAGMENT = FIELD + "\nout vec4 fragColor;\nvoid main() {\n  vec2 point = vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y) / resolution.y;\n  vec2 bend = vec2(0.);\n  float pulse = 0.;\n  for (int i = 0; i < waveCount; i++) {\n    vec2 delta = point - waves[i].xy;\n    float r = length(delta);\n    float t = waves[i].z - r / 1.38;\n    if (t < -.25 || t > .45) continue;\n    float attenuation = exp(-1.75 * r);\n    float strength = waves[i].w * attenuation;\n    // Refract the shafts away from the click, with a slight recoil behind the front.\n    float phase = (t - .032) * 11.8;\n    float bow = (1. - 1.18 * phase) * bell(phase) * smoothstep(0., .045, waves[i].z);\n    bend += delta * (.0188 * strength * bow / max(r, .03));\n    pulse += strength * attenuation * bell((t - .08) * 8.) * smoothstep(-.06,.04,t);\n  }\n  vec2 p = ((point - source - bend) * rotation) / scale;\n  float beam = illumination(p, aperture(p));\n  float energy = beam * opening(p.y) * intensity * (1. + .39 * pulse);\n  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))) - .5;\n  float y = max(0., p.y);\n  float hot = bell(p.x / (.079 + .08 * y)) * (.147 + .30 * smoothstep(.79, 1.58, energy));\n  float scatter = .056 * smoothstep(.025, .48, y) * bell(p.x / (.18 + .09 * y));\n  vec3 chroma = tint * mix(tint, vec3(1.), .40 + .5 * smoothstep(.0, .75, energy));\n  vec3 rgb = energy * mix(chroma, vec3(1.), .78 * hot + scatter);\n  rgb.b += energy * .025 * (1. - tint.b) * (1. - smoothstep(.2, 1., energy));\n  rgb = max(vec3(0.), rgb + grain * min(energy, .004));\n  float alpha = max(max(rgb.r,rgb.g),rgb.b);\n  if (light) {\n    alpha = min(.94, energy * .83);\n    rgb = mix(tint, vec3(1.), hot * .68) * alpha;\n  }\n  fragColor = vec4(rgb, alpha);\n}";
    var DUST_VERTEX = FIELD + "\nuniform vec3 dustColor;\nuniform float size;\nuniform vec4 pointer;\nuniform float clock;\nout vec2 uv;\nout vec4 ink;\nout float focus;\n\nvoid main() {\n  float id = float(gl_InstanceID) + 1.;\n  float phase = hash(id + 50231.) * 6.2831853;\n  float depth = hash(id + 981.) * 2. - 1.;\n  float z = depth * depth;\n  float y = fract(hash(id * 1.21) + time * (.0019 + .0013 * depth)) * 1.24 - .12;\n  float radius = sqrt(-2. * log(max(.00001, hash(id + 7777.))));\n  float x = radius * cos(phase) * (.155 + .01 * y + .11 * z);\n  x *= 1. - .37 * bell((y - .40) * 5.) * (1. - z);\n  vec2 p = vec2(x,y);\n  p.x += .018 * sin(16. * y + 6. * depth + .4 * time) * cos(39. * x + depth);\n  p.y += .011 * cos(24. * x + .31 * time) * sin(43. * y + 7. * depth);\n  vec2 drift = vec2(sin(time * .39 + y * 18. + phase), cos(time * .26 + x * 25. + phase));\n  p += (.01 + .018 * z) * drift;\n  vec2 point = source + rotation * (p * scale);\n  float seed = hash(id + 2488.);\n  float twinkle = .5 + .5 * sin(time * (1.2 + 2.1 * seed) + phase * 7.);\n  vec2 offset = point - pointer.xy;\n  float hover = .68 * pointer.w * (1. - smoothstep(.0, pointer.z, length(offset)));\n  float flicker = .5 + .5 * sin(clock * (14. + seed * 22.) + phase);\n  point += hover * (.038 * offset + .003 * vec2(sin(clock * 10. + phase), cos(clock * 7. + phase)));\n\n  vec2 trail = vec2(.00048, .00041) * vec2(drift.x, sin(phase * 11.));\n  vec2 velocity = vec2(0.);\n  float flash = 0.;\n  vec2 displacement = vec2(0.);\n  for (int i = 0; i < waveCount; i++) {\n    vec2 delta = point - waves[i].xy;\n    float r = max(length(delta), .00001);\n    float t = (waves[i].z - r / (1.38 + .26 * depth)) / .24;\n    if (t <= 0. || t > 4.5) continue;\n    vec2 dir = delta / r;\n    float strength = waves[i].w * exp(-3.1 * r) * (.94 + .38 * depth + .2 * drift.y);\n    // The derivative of the radial displacement sets the motion blur.\n    float envelope = strength * exp(1. - t) * (1. - smoothstep(2.2, 4.5, t));\n    displacement += dir * (.101 * t * envelope);\n    velocity += dir * (.0046 * (1. - t) * envelope * smoothstep(.0, .08, t));\n    flash += max(0., envelope * (1. - t)) * smoothstep(.0, .08, t);\n  }\n  point += displacement;\n  trail += velocity;\n\n  float shafts = aperture(p);\n  float beam = illumination(p, shafts);\n  float lit = (.34 + .66 * bell(p.x / (.17 + .25 * max(0.,p.y)))) * (1. - smoothstep(.53, 1.03, p.y));\n  float power = (.16 + 1.05 * beam + .64 * lit + shafts * .58) * smoothstep(-.095, .03, p.y)\n              * (1. - smoothstep(.78, 1.03, p.y)) * bell((p.y - .36) * 1.6);\n  power *= smoothstep(.0, .13, reveal * 1.6 - .43 * max(p.y, 0.) - .15 * seed);\n  power *= (.09 + .41 * seed * seed + .52 * pow(seed, 16.)) * (.54 + .46 * twinkle);\n  power *= .22 + .44 * smoothstep(.02, .24, p.y) + .49 * smoothstep(.5,.8,p.y);\n  power *= .855 + .82 * shafts - .40 * bell(p.x / (.035 + .07 * p.y)) * bell(p.y * 3.);\n  power *= 1. + .43 * bell((p.y - .21) * 6.) * bell((abs(p.x) - .13) * 12.);\n  power *= intensity * (1. + 3.2 * hover * pow(flicker, 3.) + .12 * flash);\n  // Let the moving motes pass through shafts and fall into shadow.\n  float motion = smoothstep(.0008, .005, length(velocity));\n  if (motion > 0.) {\n    vec2 shifted = p + (displacement * rotation) / scale;\n    float glint = illumination(shifted, aperture(shifted));\n    power *= mix(1., .16 + .80 * smoothstep(.025, .73, glint), motion);\n  }\n\n  float blur = pow(z, 5.);\n  float sharp = .00043 + .00079 * hash(id + 521.) + .0001 * seed;\n  float width = size * (sharp + .0064 * blur);\n  float sigma = max(.60 / resolution.y, width);\n  float streak = length(trail);\n  float major = sigma + streak;\n  focus = 1. - blur;\n  power *= (.88 / (1. + 6. * blur)) * min(1., width / sigma) * pow(sigma / major, .91);\n  vec3 color = mix(tint, dustColor, .60 + .40 * seed);\n  color = mix(color, vec3(1.), .49 * bell(p.x / .067) * smoothstep(.09, .32, p.y));\n  color = mix(color, vec3(1.), min(.86, .32 * power + .35 * hover * flicker));\n  if (light) {\n    color = mix(dustColor, vec3(1.), min(1., smoothstep(.26, .63, beam) + .35 * flicker * hover));\n    power *= 1.38;\n  }\n  ink = vec4(color, power);\n\n  vec2 along = streak > .0000001 ? trail / streak : vec2(1., 0.);\n  vec2 across = vec2(-along.y, along.x);\n  // Trim the transparent margins on dim, out-of-focus particles before rasterization.\n  float extent = min(5., 3.4 + 6. * power);\n  uv = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * extent;\n  point += along * (uv.x * major) + across * (uv.y * sigma);\n  gl_Position = vec4(point * vec2(2. * resolution.y / resolution.x, -2.) + vec2(-1.,1.), 0., 1.);\n}";
    var DUST_FRAGMENT = "#version 300 es\nprecision highp float;\nin vec2 uv;\nin vec4 ink;\nin float focus;\nuniform bool light;\nout vec4 fragColor;\nvoid main() {\n  float d = dot(uv, uv);\n  float soft = .54 * (1. - smoothstep(.36, 1.7, d));\n  float spot = mix(soft, exp(-.72 * d), focus);\n  float energy = ink.a * (spot + .155 * exp(-.14 * d));\n  vec3 color = light ? ink.rgb : mix(ink.rgb * ink.rgb, ink.rgb, spot);\n  fragColor = vec4(color * min(1.,energy), min(1., energy));\n}";

    var DEFAULTS = {
        color: '#ff4d3d', particleColor: '#ff9270', intensity: 1, spread: 1, length: 1,
        originX: 0.5, angle: 0, rayCount: 12, particleCount: 16500, particleSize: 1,
        speed: 1, sparkle: 1, hoverRadius: 0.16, rippleStrength: 1, rippleSpeed: 1,
        intro: true, introDuration: 1.6, lightMode: false
    };

    var SLIDERS = [
        { k: 'intensity', label: '亮度', min: 0, max: 2, step: 0.05, fmt: 'x' },
        { k: 'spread', label: '光束展开', min: 0.25, max: 2.5, step: 0.05, fmt: 'x' },
        { k: 'length', label: '光束长度', min: 0.25, max: 2.5, step: 0.05, fmt: 'x' },
        { k: 'originX', label: '光源位置', min: 0, max: 1, step: 0.01, fmt: 'pct' },
        { k: 'angle', label: '倾斜角度', min: -75, max: 75, step: 1, unit: '°' },
        { k: 'rayCount', label: '光线数量', min: 3, max: 32, step: 1, int: true },
        { k: 'particleCount', label: '粒子数量', min: 0, max: 30000, step: 500, int: true },
        { k: 'particleSize', label: '粒子大小', min: 0.25, max: 3, step: 0.05, fmt: 'x' },
        { k: 'speed', label: '流动速度', min: 0, max: 3, step: 0.05, fmt: 'x' },
        { k: 'sparkle', label: '手指闪烁', min: 0, max: 3, step: 0.05, fmt: 'x' },
        { k: 'hoverRadius', label: '手指范围', min: 0.04, max: 0.5, step: 0.01, fmt: 'pct' },
        { k: 'rippleStrength', label: '点击波纹', min: 0, max: 3, step: 0.05, fmt: 'x' },
        { k: 'rippleSpeed', label: '波纹速度', min: 0.25, max: 3, step: 0.05, fmt: 'x' },
        { k: 'introDuration', label: '进场时长（秒）', min: 0.5, max: 5, step: 0.1 }
    ];
    var TOGGLES = [
        { k: 'intro', label: '进场动画', note: '进入页面时光束从下往上点亮' },
        { k: 'lightMode', label: '浅色模式', note: '白底上用：光束变成有色线条' }
    ];
    var COLOR_FIELDS = [
        { k: 'color', label: '光束颜色' },
        { k: 'particleColor', label: '粒子颜色' }
    ];
    var COLOR_FIELD = COLOR_FIELDS[0];

    /* ---------- 官网内置预设（与 reactbits.dev ParticleRays 演示页的 6 个预设完全一致） ---------- */
    var PRESETS = [
        { value: 'ember', label: '余烬', params: {} },
        { value: 'moonbeam', label: '月光', params: { color: '#5487ff', particleColor: '#c4e7ff', spread: 0.55, length: 1.65, originX: 0.8, angle: -36, rayCount: 6, particleCount: 6000, particleSize: 1.2, speed: 0.45 } },
        { value: 'canopy', label: '树冠', params: { color: '#33d9a1', particleColor: '#ffe597', intensity: 0.9, spread: 1.55, length: 1.35, originX: 0.26, angle: 24, rayCount: 22, particleCount: 3500, particleSize: 1.7, speed: 0.7 } },
        { value: 'ultraviolet', label: '紫外线', params: { color: '#994dff', particleColor: '#76eaff', intensity: 1.35, spread: 0.4, length: 1.8, rayCount: 4, particleCount: 18000, particleSize: 0.85, speed: 1.65 } },
        { value: 'honey', label: '蜂蜜', params: { color: '#ff9e38', particleColor: '#ffe6ad', spread: 0.85, length: 2, originX: 0.08, angle: 54, rayCount: 9, particleCount: 5000, particleSize: 1.35, speed: 0.55 } },
        { value: 'frost', label: '霜', params: { color: '#d3e6ff', particleColor: '#ffffff', intensity: 0.55, spread: 2.2, length: 0.7, rayCount: 30, particleCount: 15000, particleSize: 0.9, speed: 0.3 } }
    ];
    /* 浅色模式下官网给每个预设换的深色（仅颜色不同） */
    var PRESET_LIGHT = {
        moonbeam: { color: '#2455d9', particleColor: '#164182' },
        canopy: { color: '#008566', particleColor: '#936200' },
        ultraviolet: { color: '#7821dc', particleColor: '#056997' },
        honey: { color: '#e5650b', particleColor: '#9e4600' },
        frost: { color: '#455877', particleColor: '#1e293b' }
    };
    function presetParams(name, light) {
        var out = clone(DEFAULTS);
        var def = null;
        for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].value === name) { def = PRESETS[i]; break; }
        if (!def) return normalize(out);
        for (var k in def.params) { if (Object.prototype.hasOwnProperty.call(def.params, k)) out[k] = def.params[k]; }
        if (light && PRESET_LIGHT[name]) {
            out.color = PRESET_LIGHT[name].color;
            out.particleColor = PRESET_LIGHT[name].particleColor;
        }
        out.lightMode = !!light;
        return normalize(out);
    }
    function sameVal(a, b) {
        if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-4;
        return a === b;
    }
    // 当前参数对得上哪个官网预设（对不上返回 ''）
    function matchPreset(p) {
        var s = normalize(p);
        for (var i = 0; i < PRESETS.length; i++) {
            var exp = presetParams(PRESETS[i].value, s.lightMode);
            var ok = true;
            for (var k in DEFAULTS) {
                if (!Object.prototype.hasOwnProperty.call(exp, k)) continue;
                if (!sameVal(exp[k], s[k])) { ok = false; break; }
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
        out.particleColor = normColor(out.particleColor);
        if (out.particleColor === DEFAULTS.color && String(p && p.particleColor || '').trim() !== '' && String(p.color || '').toLowerCase() !== DEFAULTS.color) {
            /* 粒子颜色非法时回退成自己的默认值 */
            var raw = String(p.particleColor).trim();
            if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) out.particleColor = DEFAULTS.particleColor;
        }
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
        if (!m) return [1, 0.5, 0.4];
        var hex = m[1].length === 3 ? m[1].replace(/./g, function (d) { return d + d; }) : m[1];
        return [0, 2, 4].map(function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; });
    }
    function bell(x) { return Math.exp(-x * x); }

    /* ---------- 缩略图：2D 画一束从底部散开的射线 + 小粒子 ---------- */
    function thumb(params) {
        var p = normalize(params);
        var S = 128, c = document.createElement('canvas');
        c.width = S; c.height = S;
        var g = c.getContext('2d');
        if (!g) return '';
        var cr = Math.round(toRgb(p.color)[0] * 255), cg = Math.round(toRgb(p.color)[1] * 255), cb = Math.round(toRgb(p.color)[2] * 255);
        var pr = toRgb(p.particleColor), pR = Math.round(pr[0] * 255), pG = Math.round(pr[1] * 255), pB = Math.round(pr[2] * 255);
        var bg = g.createLinearGradient(0, 0, 0, S);
        bg.addColorStop(0, '#08070d'); bg.addColorStop(1, '#0c0a12');
        g.fillStyle = bg; g.fillRect(0, 0, S, S);
        g.save();
        g.globalCompositeOperation = 'lighter';
        var ox = S * (0.5 + (p.originX - 0.5) * 0.5), oy = S * 0.97;
        var glow = g.createRadialGradient(ox, oy, 0, ox, oy, S * 0.62);
        glow.addColorStop(0, 'rgba(' + cr + ',' + cg + ',' + cb + ',0.55)');
        glow.addColorStop(1, 'rgba(' + cr + ',' + cg + ',' + cb + ',0)');
        g.fillStyle = glow; g.fillRect(0, 0, S, S);
        var seed = 7;
        function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
        var n = Math.max(5, Math.min(16, Math.round(p.rayCount * 0.75)));
        var fan = 0.42 * Math.min(1.8, Math.max(0.35, p.spread));
        var rot = p.angle * Math.PI / 180;
        for (var i = 0; i < n; i++) {
            var t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
            var draw = rnd();
            var a = -Math.PI / 2 + rot + t * fan + (rnd() - 0.5) * 0.08;
            var len = S * (0.55 + 0.32 * draw) * Math.min(1.5, Math.max(0.45, p.length));
            var x2 = ox + Math.cos(a) * len, y2 = oy + Math.sin(a) * len;
            var grad = g.createLinearGradient(ox, oy, x2, y2);
            var k = Math.min(1, Math.max(0.15, p.intensity));
            grad.addColorStop(0, 'rgba(' + Math.min(255, Math.round(cr + 60)) + ',' + Math.min(255, Math.round(cg + 60)) + ',' + Math.min(255, Math.round(cb + 60)) + ',' + (0.85 * k) + ')');
            grad.addColorStop(0.5, 'rgba(' + cr + ',' + cg + ',' + cb + ',' + (0.42 * k) + ')');
            grad.addColorStop(1, 'rgba(' + cr + ',' + cg + ',' + cb + ',0)');
            g.strokeStyle = grad;
            g.lineWidth = S * 0.045 * (0.55 + 0.9 * draw) * Math.min(1.6, Math.max(0.5, p.spread));
            g.lineCap = 'round';
            g.beginPath(); g.moveTo(ox, oy); g.lineTo(x2, y2); g.stroke();
        }
        var dots = Math.max(18, Math.min(90, Math.round(p.particleCount / 320)));
        for (var j = 0; j < dots; j++) {
            var u = rnd(), v = rnd();
            var yy = S * (0.08 + v * 0.8);
            var spreadX = 0.07 + 0.36 * (yy / S) * Math.min(1.5, Math.max(0.4, p.spread));
            var xx = ox + (u - 0.5) * 2 * S * spreadX * (0.4 + 0.6 * rnd());
            var rr = (0.5 + rnd() * 1.3) * Math.min(1.8, Math.max(0.4, p.particleSize));
            var alpha = 0.25 + rnd() * 0.65;
            g.fillStyle = rnd() > 0.72 ? 'rgba(255,255,255,' + alpha + ')' : 'rgba(' + pR + ',' + pG + ',' + pB + ',' + alpha + ')';
            g.beginPath(); g.arc(xx, yy, rr, 0, Math.PI * 2); g.fill();
        }
        g.restore();
        return c.toDataURL('image/png');
    }

    /* ---------- 引擎（WebGL2：beam 全屏三角 + dust 实例化粒子） ---------- */
    function createProgram(gl, vertex, fragment) {
        var program = gl.createProgram();
        if (!program) return null;
        var types = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER];
        var sources = [vertex, fragment];
        for (var i = 0; i < 2; i++) {
            var shader = gl.createShader(types[i]);
            if (!shader) { gl.deleteProgram(program); return null; }
            gl.shaderSource(shader, sources[i]);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            return null;
        }
        var u = {};
        var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
        for (var j = 0; j < count; j++) {
            var info = gl.getActiveUniform(program, j);
            if (!info) continue;
            var name = info.name.replace('[0]', '');
            u[name] = gl.getUniformLocation(program, info.name);
        }
        return { program: program, u: u };
    }

    function fallbackEngine(canvas, setS) {
        return {
            fallback: true,
            setParams: function (p) { setS(normalize(p)); },
            resize: function () { },
            setRunning: function () { },
            restartIntro: function () { },
            triggerStrike: function () { },
            triggerWarp: function () { },
            state: function () { return { running: false, size: [canvas.width, canvas.height], time: 0, phase: 0, boost: 0, waves: 0, active: 0, reveal: 0, fallback: true }; },
            destroy: function () { }
        };
    }

    function createEngine(canvas, initial) {
        var s = normalize(initial);
        var gl = null;
        try { gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false }); } catch (e) { gl = null; }
        if (!gl) return fallbackEngine(canvas, function (p) { s = normalize(p); });

        var beam = createProgram(gl, SCREEN_VERTEX, BEAM_FRAGMENT);
        var dust = createProgram(gl, DUST_VERTEX, DUST_FRAGMENT);
        if (!beam || !dust) {
            if (beam) gl.deleteProgram(beam.program);
            if (dust) gl.deleteProgram(dust.program);
            return fallbackEngine(canvas, function (p) { s = normalize(p); });
        }

        var motion = { matches: false };
        try { motion = window.matchMedia('(prefers-reduced-motion: reduce)'); } catch (e) { motion = { matches: false }; }

        var pointer = { x: 0, y: 0, targetX: 0, targetY: 0, active: false, strength: 0 };
        var rotation = new Float32Array(4);
        var waves = new Float32Array(MAX_WAVES * 4);
        var waveCount = 0;
        var visible = true, destroyed = false, running = false, contextLost = false, resizePending = false;
        var raf = 0, last = 0, time = 0, clock = 0;
        var reveal = s.intro && !motion.matches ? 0 : 1;
        var view = { width: 1, height: 1 };

        function resizeToCanvas() {
            if (destroyed) return false;
            var w = canvas.clientWidth || 0;
            var h = canvas.clientHeight || 0;
            if ((!w || !h) && canvas.getBoundingClientRect) {
                var r = canvas.getBoundingClientRect();
                w = w || r.width; h = h || r.height;
            }
            if (!w || !h) return false;
            view.width = w; view.height = h;
            var ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3200000 / (w * h)));
            var cw = Math.max(1, Math.round(w * ratio));
            var ch = Math.max(1, Math.round(h * ratio));
            if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
            return true;
        }

        function ripple(x, y, strength) {
            if (strength <= 0 || motion.matches) return;
            if (waveCount === MAX_WAVES) {
                waves.copyWithin(0, 4);
                waveCount--;
            }
            waves.set([x, y, 0, strength], waveCount * 4);
            waveCount++;
        }

        function bind(prog, aspect, width, height, sn, cs) {
            var u = prog.u;
            gl.useProgram(prog.program);
            gl.uniform2f(u.resolution, canvas.width, canvas.height);
            gl.uniform2f(u.source, s.originX * aspect, 0);
            gl.uniformMatrix2fv(u.rotation, false, rotation);
            gl.uniform2f(u.scale, width, height);
            gl.uniform1f(u.time, time);
            gl.uniform1f(u.reveal, reveal);
            gl.uniform1f(u.rays, Math.max(1, s.rayCount));
            gl.uniform1f(u.intensity, Math.max(0, s.intensity));
            gl.uniform3fv(u.tint, toRgb(s.color));
            gl.uniform1i(u.light, s.lightMode ? 1 : 0);
            gl.uniform1i(u.waveCount, waveCount);
            if (waveCount) gl.uniform4fv(u.waves, waves);
        }

        function draw(now) {
            if (destroyed || contextLost) return;
            if (resizePending) {
                if (!resizeToCanvas()) return;
                resizePending = false;
            }
            var aspect = canvas.width / canvas.height;
            var width = Math.max(0.01, s.spread) * Math.min(1, Math.max(0.46, aspect));
            var height = Math.max(0.01, s.length);
            var sn = Math.sin(s.angle * Math.PI / 180);
            var cs = Math.cos(s.angle * Math.PI / 180);
            rotation[0] = rotation[3] = cs;
            rotation[1] = -sn;
            rotation[2] = sn;

            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.disable(gl.BLEND);
            bind(beam, aspect, width, height, sn, cs);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            var count = Math.min(100000, Math.floor(s.particleCount));
            if (s.particleCount > 0 && s.particleSize > 0) {
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.ONE, s.lightMode ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
                bind(dust, aspect, width, height, sn, cs);
                gl.uniform3fv(dust.u.dustColor, toRgb(s.particleColor));
                gl.uniform1f(dust.u.size, s.particleSize);
                gl.uniform1f(dust.u.clock, clock);
                gl.uniform4f(dust.u.pointer,
                    pointer.x * aspect, pointer.y,
                    Math.max(0.0001, s.hoverRadius * Math.min(1, aspect)),
                    pointer.strength);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            }
        }

        function frame(now) {
            raf = 0;
            if (destroyed || !running || !visible || document.hidden || contextLost) return;
            if (resizePending) {
                if (!resizeToCanvas()) return;
                resizePending = false;
            }
            var dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
            last = now;
            var hovering = pointer.active && s.sparkle > 0 && s.hoverRadius > 0;
            if (motion.matches) {
                reveal = 1; waveCount = 0; pointer.strength = 0;
            } else {
                clock += dt;
                time += dt * Math.max(s.speed, 0);
                var follow = 1 - Math.exp(-dt * 22);
                pointer.x += (pointer.targetX - pointer.x) * follow;
                pointer.y += (pointer.targetY - pointer.y) * follow;
                var target = hovering ? s.sparkle : 0;
                pointer.strength += (target - pointer.strength) * (1 - Math.exp(-dt * (target ? 18 : 10)));
                for (var i = 0; i < waveCount; i++) waves[i * 4 + 2] += dt * Math.max(0.01, s.rippleSpeed);
                while (waveCount && waves[2] > 2.2) {
                    waves.copyWithin(0, 4);
                    waveCount--;
                }
                var previous = reveal;
                reveal = s.intro ? Math.min(1, reveal + dt / Math.max(0.1, s.introDuration)) : 1;
                if (s.intro && previous < 0.46 && reveal >= 0.46) {
                    var asp = canvas.width / canvas.height;
                    var sn0 = Math.sin(s.angle * Math.PI / 180), cs0 = Math.cos(s.angle * Math.PI / 180);
                    ripple(s.originX * asp + sn0 * height() * 0.075, cs0 * height() * 0.075, s.rippleStrength);
                }
            }
            draw(now);
            if (!motion.matches && (s.speed > 0 || reveal < 1 || waveCount > 0 || hovering || pointer.strength > 0.001)) {
                raf = requestAnimationFrame(frame);
            }
        }
        function height() { return Math.max(0.01, s.length); }

        function wake() {
            if (raf || !running || !visible || document.hidden || contextLost || destroyed) return;
            last = performance.now();
            raf = requestAnimationFrame(frame);
        }

        function leave() { pointer.active = false; }
        function move(ev) {
            if (!running || destroyed || motion.matches || !visible) return;
            var rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            var x = (ev.clientX - rect.left) / rect.width;
            var y = (ev.clientY - rect.top) / rect.height;
            if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return leave();
            if (!pointer.active) { pointer.x = x; pointer.y = y; }
            pointer.targetX = x; pointer.targetY = y;
            pointer.active = true;
            if (ev.type === 'pointerdown' && ev.button === 0) {
                ripple((x * rect.width) / rect.height, y, s.rippleStrength);
            }
            wake();
        }
        function release(ev) { if (ev && ev.pointerType !== 'mouse') leave(); }
        function onLost(ev) {
            if (ev && ev.preventDefault) ev.preventDefault();
            contextLost = true;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
        }
        function onRestored() {
            contextLost = false;
            beam = createProgram(gl, SCREEN_VERTEX, BEAM_FRAGMENT);
            dust = createProgram(gl, DUST_VERTEX, DUST_FRAGMENT);
            wake();
        }
        function onVis() { if (!document.hidden) wake(); }

        window.addEventListener('pointermove', move, { passive: true });
        window.addEventListener('pointerdown', move, { passive: true, capture: true });
        window.addEventListener('pointerup', release, { passive: true });
        window.addEventListener('pointercancel', leave, { passive: true });
        window.addEventListener('blur', leave);
        window.addEventListener('scroll', leave, { passive: true });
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
                if (!visible) leave();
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
                waveCount = 0;
                reveal = (s.intro && !motion.matches) ? 0 : 1;
                wake();
            },
            triggerStrike: function () {
                var asp = canvas.width / Math.max(1, canvas.height);
                ripple(asp * 0.5, 0.42, s.rippleStrength);
                if (running) wake();
            },
            triggerWarp: function () {
                var asp = canvas.width / Math.max(1, canvas.height);
                ripple(asp * 0.5, 0.42, s.rippleStrength);
                if (running) wake();
            },
            state: function () {
                return {
                    time: time, phase: time, boost: waveCount > 0 ? 1 : 0, waves: waveCount,
                    active: pointer.strength, reveal: reveal, running: running,
                    size: [canvas.width, canvas.height]
                };
            },
            destroy: function () {
                destroyed = true; running = false;
                if (raf) { cancelAnimationFrame(raf); raf = 0; }
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerdown', move, true);
                window.removeEventListener('pointerup', release);
                window.removeEventListener('pointercancel', leave);
                window.removeEventListener('blur', leave);
                window.removeEventListener('scroll', leave);
                document.documentElement.removeEventListener('pointerleave', leave);
                document.removeEventListener('visibilitychange', onVis);
                if (motion && motion.removeEventListener) { try { motion.removeEventListener('change', wake); } catch (e) { /* ignore */ } }
                canvas.removeEventListener('webglcontextlost', onLost);
                canvas.removeEventListener('webglcontextrestored', onRestored);
                if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } }
                if (io) { try { io.disconnect(); } catch (e) { /* ignore */ } }
                try { if (beam) gl.deleteProgram(beam.program); } catch (e) { /* ignore */ }
                try { if (dust) gl.deleteProgram(dust.program); } catch (e) { /* ignore */ }
                try { var ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { /* ignore */ }
            }
        };
    }

    window.MenuRays = {
        DEFAULTS: DEFAULTS,
        SLIDERS: SLIDERS,
        TOGGLES: TOGGLES,
        COLOR_FIELDS: COLOR_FIELDS,
        COLOR_FIELD: COLOR_FIELD,
        PRESETS: PRESETS,
        presetParams: presetParams,
        matchPreset: matchPreset,
        normalize: normalize,
        thumb: thumb,
        createEngine: createEngine
    };
})();