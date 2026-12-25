/* --- 光晕光标（js/modules/glow_cursor.js）
   移植自 React Bits · Glow Cursor（WebGL2 光流模拟：指尖拖出光轨，停留飘散，点击爆光）
   暴露 window.GlowCursor：
     .DEFAULTS / .PRESETS / .settings() / .set(patch)
     .create(container, opts) -> { mode, setOptions, burst, wake, destroy, canvas }
   参数存 db.magicFx，在 美化 App → 魔法光效 里调。
   只在容器可见（施法页打开）时运行；页面隐藏 / 容器滚出会自动停；WebGL2 不可用时退回 2D 简化光轨。 */
(function () {
  'use strict';

  var DEFAULTS = {
    preset: 'comet',
    useSpellColor: true,
    color: '#7b4dff',
    secondaryAuto: true,
    secondaryColor: '#5a2ce0',
    intensity: 1.3,
    trailWidth: 3,
    linger: 1.4,
    glow: 1.2,
    hotspot: 0.8,
    followSpeed: 0.6,
    grain: 0,
    clickBurst: true,
    quality: 'medium',
    theme: 'dark',
    maxDevicePixelRatio: 2,
    duration: 6
  };

  var PRESETS = [
    { id: 'comet', name: '流光（默认）', v: { intensity: 1.3, trailWidth: 3, linger: 1.4, glow: 1.2, hotspot: 0.8, followSpeed: 0.6, grain: 0 } },
    { id: 'silk', name: '细丝', v: { intensity: 1.1, trailWidth: 2, linger: 2.0, glow: 0.9, hotspot: 0.6, followSpeed: 0.8, grain: 0 } },
    { id: 'rich', name: '浓郁', v: { intensity: 1.8, trailWidth: 5, linger: 1.8, glow: 1.8, hotspot: 1.0, followSpeed: 0.5, grain: 0.05 } },
    { id: 'soft', name: '轻柔', v: { intensity: 1.0, trailWidth: 2.5, linger: 1.0, glow: 0.8, hotspot: 0.5, followSpeed: 0.7, grain: 0 } },
    { id: 'custom', name: '自定义' }
  ];

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

  function readSettings() {
    var out = {}, k;
    for (k in DEFAULTS) out[k] = DEFAULTS[k];
    try {
      if (typeof db !== 'undefined' && db && db.magicFx && typeof db.magicFx === 'object') {
        for (k in db.magicFx) { if (k !== 'perSpell' && db.magicFx[k] !== undefined) out[k] = db.magicFx[k]; }
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  function writeSettings(patch) {
    var cur = readSettings(), k;
    if (patch) for (k in patch) { if (Object.prototype.hasOwnProperty.call(patch, k) && k !== 'perSpell') cur[k] = patch[k]; }
    try {
      if (typeof db !== 'undefined' && db) {
        // 每个魔法各自的参数表（perSpell）不能被全局写入冲掉
        if (db.magicFx && db.magicFx.perSpell && typeof db.magicFx.perSpell === 'object') cur.perSpell = db.magicFx.perSpell;
        db.magicFx = cur;
        if (typeof saveData === 'function') saveData();
      }
    } catch (e) { /* ignore */ }
    return cur;
  }

  /* ── 每个魔法一套专属参数：db.magicFx.perSpell[魔法id] 里只存「这个魔法改过的项」；没改过的项沿用全局默认（DEFAULTS / db.magicFx 顶层）── */
  var VISUAL_KEYS = ['preset', 'useSpellColor', 'color', 'secondaryAuto', 'secondaryColor', 'intensity', 'trailWidth', 'linger', 'glow', 'hotspot', 'followSpeed', 'grain', 'clickBurst', 'quality', 'theme', 'maxDevicePixelRatio'];

  function spellConfig(spell) {
    var base = readSettings(), id = (spell && spell.id) ? String(spell.id) : '', out = {}, k, i;
    for (i = 0; i < VISUAL_KEYS.length; i++) { k = VISUAL_KEYS[i]; out[k] = base[k]; }
    try {
      if (id && typeof db !== 'undefined' && db && db.magicFx && db.magicFx.perSpell && db.magicFx.perSpell[id] && typeof db.magicFx.perSpell[id] === 'object') {
        var ov = db.magicFx.perSpell[id];
        for (k in ov) { if (Object.prototype.hasOwnProperty.call(ov, k) && ov[k] !== undefined) out[k] = ov[k]; }
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  function setSpell(spell, patch) {
    if (!spell || !spell.id) return spellConfig(spell);
    var cfg = spellConfig(spell), k;
    if (patch) for (k in patch) { if (Object.prototype.hasOwnProperty.call(patch, k)) cfg[k] = patch[k]; }
    try {
      if (typeof db !== 'undefined' && db) {
        if (!db.magicFx) db.magicFx = readSettings();
        if (!db.magicFx.perSpell || typeof db.magicFx.perSpell !== 'object') db.magicFx.perSpell = {};
        db.magicFx.perSpell[String(spell.id)] = cfg;
        if (typeof saveData === 'function') saveData();
      }
    } catch (e) { /* ignore */ }
    return cfg;
  }

  function resetSpell(spell) {
    try {
      if (spell && spell.id && typeof db !== 'undefined' && db.magicFx && db.magicFx.perSpell) {
        var id = String(spell.id);
        var entry = db.magicFx.perSpell[id];
        if (entry && typeof entry === 'object') {
          // 只重置「施法光轨」的参数；同一个魔法在选魔法时的晶球粒子设置（.ball）不能跟着被清掉
          var keepBall = entry.ball;
          Object.keys(entry).forEach(function (k) { delete entry[k]; });
          if (keepBall !== undefined) entry.ball = keepBall;
          if (!Object.keys(entry).length) delete db.magicFx.perSpell[id];
        }
        if (typeof saveData === 'function') saveData();
      }
    } catch (e) { /* ignore */ }
    return spellConfig(spell);
  }

  // 某个魔法实际施法时用的完整参数（含颜色解析：跟随魔法 or 自选）
  function resolveFor(spell) {
    var cfg = spellConfig(spell);
    var dur = Number(readSettings().duration) || 6;
    return {
      duration: Math.max(1, dur),
      color: (cfg.useSpellColor !== false) ? ((spell && spell.color) || cfg.color) : (cfg.color || '#7b4dff'),
      secondaryColor: (cfg.secondaryAuto !== false) ? ((spell && spell.deep) || '') : (cfg.secondaryColor || ''),
      intensity: cfg.intensity, trailWidth: cfg.trailWidth, linger: cfg.linger, glow: cfg.glow, hotspot: cfg.hotspot,
      followSpeed: cfg.followSpeed, grain: cfg.grain, clickBurst: cfg.clickBurst, quality: cfg.quality, theme: cfg.theme,
      maxDevicePixelRatio: cfg.maxDevicePixelRatio
    };
  }

  function rgba(hex, alpha) {
    var s = String(hex || '').trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (!m) return 'rgba(123,77,255,' + alpha + ')';
    var h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  /* ─────────────────────────────── WebGL2 光流 ─────────────────────────────── */

  var VERTEX = `#version 300 es
in vec2 aPosition;
uniform vec2 uTexel;
out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(uTexel.x, 0.0);
  vR = vUv + vec2(uTexel.x, 0.0);
  vT = vUv + vec2(0.0, uTexel.y);
  vB = vUv - vec2(0.0, uTexel.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

  var HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 outColor;
`;

  var SPLAT = `${HEADER}
uniform sampler2D uTarget;
uniform float uAspect;
uniform vec2 uA;
uniform vec2 uB;
uniform float uRadius;
uniform float uWide;
uniform vec3 uValue;
uniform float uMode;
uniform float uStrength;
float erf(float x) {
  float x2 = x * x;
  float a = 0.147;
  return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + a * x2) / (1.0 + a * x2)));
}
float sweep(float along, float length, float across, float radius) {
  return exp(-across * across / (radius * radius)) * 0.5 * (erf(along / radius) - erf((along - length) / radius));
}
void main() {
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  vec2 a = vec2(uA.x * uAspect, uA.y);
  vec2 ab = vec2(uB.x * uAspect, uB.y) - a;
  float len = length(ab);
  vec2 dir = len > 1e-6 ? ab / len : vec2(1.0, 0.0);
  vec2 ap = p - a;
  vec3 base = texture(uTarget, vUv).xyz;
  if (uMode > 1.5) {
    float along = dot(ap, dir);
    float across = dot(ap, vec2(-dir.y, dir.x));
    if (uMode > 2.5) {
      outColor = vec4(mix(base, uValue, sweep(along, len, across, uRadius) * uStrength), 1.0);
      return;
    }
    vec3 add = vec3(uValue.xy * sweep(along, len, across, uRadius), uValue.z * sweep(along, len, across, uWide));
    outColor = vec4(base + add, 1.0);
    return;
  }
  float h = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-9), 0.0, 1.0);
  vec2 d = ap - ab * h;
  float r2 = dot(d, d);
  float falloff = exp(-r2 / (uRadius * uRadius));
  float wide = exp(-r2 / (uWide * uWide));
  vec3 result = uMode > 0.5 ? mix(base, uValue, falloff * uStrength) : base + vec3(uValue.xy * falloff, uValue.z * wide);
  outColor = vec4(result, 1.0);
}`;

  var ADVECT = `${HEADER}
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uVelocityTexel;
uniform float uDt;
uniform vec4 uDecay;
void main() {
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uVelocityTexel;
  outColor = texture(uSource, coord) * uDecay;
}`;

  var MACCORMACK = `${HEADER}
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform sampler2D uForward;
uniform sampler2D uBack;
uniform vec2 uVelocityTexel;
uniform vec2 uSourceTexel;
uniform float uDt;
uniform vec4 uDecay;
void main() {
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uVelocityTexel;
  vec4 forward = texture(uForward, vUv);
  vec4 corrected = forward + 0.5 * (texture(uSource, vUv) - texture(uBack, vUv));
  vec2 base = (floor(coord / uSourceTexel - 0.5) + 0.5) * uSourceTexel;
  vec4 a = texture(uSource, base);
  vec4 b = texture(uSource, base + vec2(uSourceTexel.x, 0.0));
  vec4 c = texture(uSource, base + vec2(0.0, uSourceTexel.y));
  vec4 d = texture(uSource, base + uSourceTexel);
  vec4 low = min(min(a, b), min(c, d));
  vec4 high = max(max(a, b), max(c, d));
  outColor = clamp(corrected, low, high) * uDecay;
}`;

  var DIVERGENCE = `${HEADER}
uniform sampler2D uVelocity;
void main() {
  float left = texture(uVelocity, vL).x;
  float right = texture(uVelocity, vR).x;
  float top = texture(uVelocity, vT).y;
  float bottom = texture(uVelocity, vB).y;
  vec2 center = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) left = -center.x;
  if (vR.x > 1.0) right = -center.x;
  if (vT.y > 1.0) top = -center.y;
  if (vB.y < 0.0) bottom = -center.y;
  outColor = vec4(0.5 * (right - left + top - bottom), 0.0, 0.0, 1.0);
}`;

  var SCALE = `${HEADER}
uniform sampler2D uSource;
uniform float uValue;
void main() {
  outColor = texture(uSource, vUv) * uValue;
}`;

  var PRESSURE = `${HEADER}
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main() {
  float left = texture(uPressure, vL).x;
  float right = texture(uPressure, vR).x;
  float top = texture(uPressure, vT).x;
  float bottom = texture(uPressure, vB).x;
  float divergence = texture(uDivergence, vUv).x;
  outColor = vec4((left + right + bottom + top - divergence) * 0.25, 0.0, 0.0, 1.0);
}`;

  var GRADIENT = `${HEADER}
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main() {
  float left = texture(uPressure, vL).x;
  float right = texture(uPressure, vR).x;
  float top = texture(uPressure, vT).x;
  float bottom = texture(uPressure, vB).x;
  vec2 velocity = texture(uVelocity, vUv).xy - vec2(right - left, top - bottom);
  outColor = vec4(velocity, 0.0, 1.0);
}`;

  var SHADE = `
uniform vec3 uColor;
uniform vec3 uSecondary;
uniform float uIntensity;
uniform float uHotspot;
vec3 shade(vec3 dye) {
  float energy = max(dye.x, 0.0);
  float heat = clamp(dye.y, 0.0, energy);
  float gas = max(dye.z, 0.0);
  float fresh = heat / max(energy, 0.0001);
  vec3 tint = mix(uSecondary, uColor, fresh);
  return (tint * energy + uSecondary * gas + vec3(heat * heat * 0.3 * uHotspot)) * uIntensity;
}
`;

  var PREFILTER = `${HEADER}${SHADE}
uniform sampler2D uDye;
uniform vec2 uDyeTexel;
void main() {
  vec2 o = uDyeTexel * 0.5;
  vec3 light = shade(texture(uDye, vUv + vec2(-o.x, -o.y)).xyz);
  light += shade(texture(uDye, vUv + vec2(o.x, -o.y)).xyz);
  light += shade(texture(uDye, vUv + vec2(-o.x, o.y)).xyz);
  light += shade(texture(uDye, vUv + vec2(o.x, o.y)).xyz);
  outColor = vec4(light * 0.25, 1.0);
}`;

  var DOWN = `${HEADER}
uniform sampler2D uSource;
uniform vec2 uSourceTexel;
void main() {
  vec2 o = uSourceTexel;
  vec3 color = texture(uSource, vUv).rgb * 4.0;
  color += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb;
  color += texture(uSource, vUv + vec2(o.x, -o.y)).rgb;
  color += texture(uSource, vUv + vec2(-o.x, o.y)).rgb;
  color += texture(uSource, vUv + vec2(o.x, o.y)).rgb;
  outColor = vec4(color / 8.0, 1.0);
}`;

  var UP = `${HEADER}
uniform sampler2D uSource;
uniform vec2 uSourceTexel;
void main() {
  vec2 o = uSourceTexel;
  vec3 color = texture(uSource, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
  color += texture(uSource, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  color += texture(uSource, vUv + vec2(0.0, -o.y * 2.0)).rgb;
  color += texture(uSource, vUv + vec2(0.0, o.y * 2.0)).rgb;
  color += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  color += texture(uSource, vUv + vec2(o.x, -o.y)).rgb * 2.0;
  color += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  color += texture(uSource, vUv + vec2(o.x, o.y)).rgb * 2.0;
  outColor = vec4(color / 12.0, 1.0);
}`;

  var DISPLAY = `${HEADER}${SHADE}
uniform sampler2D uDye;
uniform sampler2D uBloom;
uniform float uGlow;
uniform float uGrain;
uniform float uTime;
uniform float uLight;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec3 dye = texture(uDye, vUv).xyz;
  vec3 light = shade(dye);
  vec3 bloom = texture(uBloom, vUv).rgb * uGlow;
  float edge = smoothstep(0.0, 0.02, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  float grain = 1.0 + (hash(gl_FragCoord.xy + fract(uTime * 13.7) * 97.0) - 0.5) * uGrain * 2.0;
  if (uLight > 0.5) {
    float energy = max(dye.x, 0.0);
    float heat = clamp(dye.y, 0.0, energy);
    float gas = max(dye.z, 0.0);
    float fresh = heat / max(energy, 0.0001);
    vec3 tint = mix(uSecondary, uColor, fresh);
    float halo = dot(bloom, vec3(0.2126, 0.7152, 0.0722));
    float density = 1.0 - exp(-((energy * 1.1 + gas * 0.8) * uIntensity + halo * 0.25));
    float tone = dot(tint, vec3(0.2126, 0.7152, 0.0722));
    vec3 ink = tint * min(1.0, 0.5 / max(tone, 0.001)) * mix(0.95, 0.72, smoothstep(0.5, 3.0, energy));
    ink = mix(ink, vec3(1.0), clamp(heat * heat * 0.05 * uHotspot, 0.0, 0.45));
    density = clamp(density * grain, 0.0, 1.0) * edge;
    outColor = vec4(ink * density, density);
  } else {
    vec3 color = 1.0 - exp(-(light + bloom) * grain);
    color *= edge;
    outColor = vec4(color, max(color.r, max(color.g, color.b)));
  }
}`;

  var QUALITY = {
    low: { sim: 96, dye: 384 },
    medium: { sim: 128, dye: 576 },
    high: { sim: 160, dye: 768 }
  };

  var PRESSURE_STEPS = 20;
  var FLOW = 0.75;
  var BLOOM_LEVELS = 5;

  function compile(gl, type, source) {
    var shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  }

  function toHsv(c) {
    var r = c[0], g = c[1], b = c[2];
    var max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min, hue = 0;
    if (delta > 0) {
      if (max === r) hue = ((g - b) / delta) % 6;
      else if (max === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
    }
    return [(hue * 60 + 360) % 360, max > 0 ? delta / max : 0, max];
  }

  function fromHsv(hue, saturation, value) {
    var h = (((hue % 360) + 360) % 360) / 60;
    var c = value * saturation;
    var x = c * (1 - Math.abs((h % 2) - 1));
    var m = value - c;
    var r, g, b;
    if (h < 1) { r = c; g = x; b = 0; }
    else if (h < 2) { r = x; g = c; b = 0; }
    else if (h < 3) { r = 0; g = c; b = x; }
    else if (h < 4) { r = 0; g = x; b = c; }
    else if (h < 5) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
    return [r + m, g + m, b + m];
  }

  function normalizeSettings(raw) {
    var s = raw || {};
    return {
      color: String(s.color || '#7b4dff'),
      secondaryColor: s.secondaryColor ? String(s.secondaryColor) : '',
      intensity: Math.max(0, Number(s.intensity) || 0),
      trailWidth: clamp(Number(s.trailWidth) || 3, 0.1, 40),
      linger: clamp(Number(s.linger) || 1.4, 0.1, 10),
      glow: Math.max(0, Number(s.glow) || 0),
      hotspot: Math.max(0, Number(s.hotspot) || 0),
      followSpeed: clamp(Number(s.followSpeed), 0, 1),
      grain: Math.max(0, Number(s.grain) || 0),
      clickBurst: s.clickBurst !== false,
      quality: QUALITY[s.quality] ? s.quality : 'medium',
      theme: s.theme === 'light' ? 'light' : 'dark',
      maxDevicePixelRatio: Number(s.maxDevicePixelRatio) > 0 ? Number(s.maxDevicePixelRatio) : 2
    };
  }

  function createWebGL(container, canvas, gl, rawSettings) {
    if (!gl.getExtension('EXT_color_buffer_float')) return null;
    var vertexShader = compile(gl, gl.VERTEX_SHADER, VERTEX);
    if (!vertexShader) return null;

    var build = function (source) {
      var fragment = compile(gl, gl.FRAGMENT_SHADER, source);
      var program = gl.createProgram();
      if (!fragment || !program) return null;
      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragment);
      gl.bindAttribLocation(program, 0, 'aPosition');
      gl.linkProgram(program);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
      var uniforms = {};
      var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < count; i++) {
        var info = gl.getActiveUniform(program, i);
        if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
      }
      return { program: program, uniforms: uniforms };
    };

    var passes = {
      splat: build(SPLAT), advect: build(ADVECT), maccormack: build(MACCORMACK),
      divergence: build(DIVERGENCE), scale: build(SCALE), pressure: build(PRESSURE),
      gradient: build(GRADIENT), prefilter: build(PREFILTER), down: build(DOWN),
      up: build(UP), display: build(DISPLAY)
    };
    var passNames = Object.keys(passes);
    for (var pi = 0; pi < passNames.length; pi++) { if (!passes[passNames[pi]]) return null; }

    var s = normalizeSettings(rawSettings);

    var vao = gl.createVertexArray();
    var buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    var probe = document.createElement('canvas');
    probe.width = 1; probe.height = 1;
    var probeContext = probe.getContext('2d', { willReadFrequently: true });
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    var state = {
      width: 1, height: 1, ratio: 1, colorKey: '', color: [0.37, 0.55, 1], secondary: [0.25, 0.3, 1],
      pointer: { x: 0, y: 0, inside: false },
      emitter: { x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0, travelled: 0 },
      ready: false, bursts: [], active: -Infinity, time: 0, allocated: '', targets: null
    };
    var raf = 0, last = 0, alive = true, visible = true;

    var toRgb = function (value, fallback) {
      if (!probeContext || !value) return fallback;
      var css = /^[0-9a-f]{3,8}$/i.test(value) ? '#' + value : value;
      try {
        probeContext.clearRect(0, 0, 1, 1);
        probeContext.fillStyle = '#000000';
        probeContext.fillStyle = css;
        probeContext.fillRect(0, 0, 1, 1);
        var d = probeContext.getImageData(0, 0, 1, 1).data;
        return [d[0] / 255, d[1] / 255, d[2] / 255];
      } catch (e) { return fallback; }
    };

    var resolveColors = function (cur) {
      var key = cur.color + '|' + cur.secondaryColor;
      if (key === state.colorKey) return;
      state.colorKey = key;
      state.color = toRgb(cur.color, [0.37, 0.55, 1]);
      if (cur.secondaryColor) {
        state.secondary = toRgb(cur.secondaryColor, state.color);
      } else {
        var hsv = toHsv(state.color);
        state.secondary = fromHsv(hsv[0] + 8, Math.min(1, hsv[1] * 1.1 + 0.05), hsv[2]);
      }
    };

    var createTarget = function (width, height, internalFormat, format, filter) {
      var texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, gl.HALF_FLOAT, null);
      var fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { texture: texture, fbo: fbo, width: width, height: height, texel: [1 / width, 1 / height] };
    };

    var createPair = function (width, height, internalFormat, format, filter) {
      var read = createTarget(width, height, internalFormat, format, filter);
      var write = createTarget(width, height, internalFormat, format, filter);
      return {
        get read() { return read; },
        get write() { return write; },
        swap: function () { var next = read; read = write; write = next; },
        targets: function () { return [read, write]; }
      };
    };

    var destroyTarget = function (target) {
      gl.deleteTexture(target.texture);
      gl.deleteFramebuffer(target.fbo);
    };

    var release = function () {
      var t = state.targets;
      if (!t) return;
      var list = [].concat(t.velocity.targets(), t.dye.targets(), t.pressure.targets(), [t.divergence, t.forward, t.back], t.bloom);
      list.forEach(destroyTarget);
      state.targets = null;
    };

    var clearTargets = function () {
      var t = state.targets;
      if (!t) return;
      gl.clearColor(0, 0, 0, 0);
      [].concat(t.velocity.targets(), t.dye.targets(), t.pressure.targets()).forEach(function (target) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.clear(gl.COLOR_BUFFER_BIT);
      });
    };

    var allocate = function () {
      var key = s.quality + '|' + state.width + '|' + state.height + '|' + canvas.width + '|' + canvas.height;
      if (key === state.allocated && state.targets) return;
      release();
      state.allocated = key;
      var preset = QUALITY[s.quality];
      var aspect = state.width / state.height;
      var dims = function (base) { return aspect >= 1 ? [Math.round(base * aspect), base] : [base, Math.round(base / aspect)]; };
      var simDims = dims(preset.sim);
      var dyeDims = dims(preset.dye);
      var dyeW = dyeDims[0], dyeH = dyeDims[1];
      var shrink = Math.min(1, canvas.width / dyeW, canvas.height / dyeH);
      dyeW = Math.max(2, Math.round(dyeW * shrink));
      dyeH = Math.max(2, Math.round(dyeH * shrink));
      var bloom = [];
      var bloomW = dyeW >> 1, bloomH = dyeH >> 1;
      for (var i = 0; i < BLOOM_LEVELS; i++) {
        bloom.push(createTarget(Math.max(1, bloomW), Math.max(1, bloomH), gl.RGBA16F, gl.RGBA, gl.LINEAR));
        bloomW >>= 1; bloomH >>= 1;
      }
      state.targets = {
        velocity: createPair(simDims[0], simDims[1], gl.RG16F, gl.RG, gl.LINEAR),
        dye: createPair(dyeW, dyeH, gl.RGBA16F, gl.RGBA, gl.LINEAR),
        forward: createTarget(dyeW, dyeH, gl.RGBA16F, gl.RGBA, gl.LINEAR),
        back: createTarget(dyeW, dyeH, gl.RGBA16F, gl.RGBA, gl.LINEAR),
        pressure: createPair(simDims[0], simDims[1], gl.R16F, gl.RED, gl.NEAREST),
        divergence: createTarget(simDims[0], simDims[1], gl.R16F, gl.RED, gl.NEAREST),
        bloom: bloom
      };
    };

    var resizePending = false;
    var applyResize = function () {
      var width = Math.max(1, container.clientWidth);
      var height = Math.max(1, container.clientHeight);
      var ratio = Math.min(window.devicePixelRatio || 1, Math.max(0.5, s.maxDevicePixelRatio || 2));
      var pixelWidth = Math.max(1, Math.round(width * ratio));
      var pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      state.width = width;
      state.height = height;
      state.ratio = ratio;
      allocate();
    };

    var draw = function (target) {
      if (target) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.viewport(0, 0, target.width, target.height);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    var use = function (pass, texel) {
      gl.useProgram(pass.program);
      if (pass.uniforms.uTexel) gl.uniform2f(pass.uniforms.uTexel, texel[0], texel[1]);
      return pass.uniforms;
    };

    var bind = function (unit, target) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, target.texture);
      return unit;
    };

    var splat = function (pair, ax, ay, bx, by, radius, value, mode, strength, wide) {
      if (wide === undefined) wide = radius;
      var u = use(passes.splat, pair.read.texel);
      gl.uniform1i(u.uTarget, bind(0, pair.read));
      gl.uniform1f(u.uAspect, state.width / state.height);
      gl.uniform2f(u.uA, ax / state.width, 1 - ay / state.height);
      gl.uniform2f(u.uB, bx / state.width, 1 - by / state.height);
      gl.uniform1f(u.uRadius, radius / state.height);
      gl.uniform1f(u.uWide, wide / state.height);
      gl.uniform3f(u.uValue, value[0], value[1], value[2]);
      gl.uniform1f(u.uMode, mode);
      gl.uniform1f(u.uStrength, strength);
      draw(pair.write);
      pair.swap();
    };

    var toGrid = function (vx, vy) {
      var velocity = state.targets.velocity;
      return [(vx * velocity.read.width) / state.width, (-vy * velocity.read.height) / state.height];
    };

    var lightRadius = function () {
      // 最细可以到 ~0.35 个染料像素（约 0.24px），这样「光轨粗细」调到很小也能真的变细
      return Math.max(s.trailWidth * 0.5, (state.height / state.targets.dye.read.height) * 0.35);
    };

    var emit = function (dt, now) {
      var emitter = state.emitter, pointer = state.pointer;
      var velocity = state.targets.velocity, dye = state.targets.dye;
      emitter.px = emitter.x;
      emitter.py = emitter.y;
      if (reduce || s.followSpeed >= 1) {
        emitter.x = pointer.x; emitter.y = pointer.y;
      } else {
        var omega = 10 + s.followSpeed * 50;
        var steps = Math.max(1, Math.ceil(dt / 0.004));
        var h = dt / steps;
        for (var k = 0; k < steps; k++) {
          emitter.vx += (omega * omega * (pointer.x - emitter.x) - 2 * omega * emitter.vx) * h;
          emitter.vy += (omega * omega * (pointer.y - emitter.y) - 2 * omega * emitter.vy) * h;
          emitter.x += emitter.vx * h;
          emitter.y += emitter.vy * h;
        }
      }
      var dx = emitter.x - emitter.px, dy = emitter.y - emitter.py;
      var length = Math.hypot(dx, dy);
      if (length < 0.05) return;
      var radius = lightRadius();
      if (!reduce) {
        var target = toGrid(dx / Math.max(dt, 1e-3), dy / Math.max(dt, 1e-3));
        splat(velocity, emitter.px, emitter.py, emitter.x, emitter.y, radius * 4 + 18, [target[0], target[1], 0], 3, FLOW * 0.6);
      }
      splat(dye, emitter.px, emitter.py, emitter.x, emitter.y, radius, [5.6, 5.6, 0.7], 2, 1, radius * 5 + 6);
      state.active = now;
    };

    var burst = function (x, y, now) {
      var velocity = state.targets.velocity, dye = state.targets.dye;
      var radius = lightRadius();
      var jets = 6;
      var base = Math.random() * Math.PI * 2;
      for (var k = 0; k < jets; k++) {
        var angle = base + (k / jets) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
        var cx = Math.cos(angle), cy = Math.sin(angle);
        var reach = 20 + Math.random() * 14;
        var ax = x + cx * 3, ay = y + cy * 3;
        var bx = x + cx * reach, by = y + cy * reach;
        if (!reduce) {
          var target = toGrid(Math.cos(angle + 0.6) * 760, Math.sin(angle + 0.6) * 760);
          splat(velocity, ax, ay, bx, by, 18, [target[0], target[1], 0], 1, 0.9);
        }
        splat(dye, ax, ay, bx, by, radius * 1.1, [2.4, 2.4, 0.3], 0, 1, radius * 5 + 6);
      }
      splat(dye, x, y, x + 0.01, y, radius * 2.2, [1.8, 1.8, 0.4], 0, 1, radius * 7 + 10);
      state.active = now;
    };

    var step = function (dt) {
      var velocity = state.targets.velocity, dye = state.targets.dye, pressure = state.targets.pressure, divergence = state.targets.divergence;
      if (!reduce) {
        var u = use(passes.divergence, velocity.read.texel);
        gl.uniform1i(u.uVelocity, bind(0, velocity.read));
        draw(divergence);

        u = use(passes.scale, pressure.read.texel);
        gl.uniform1i(u.uSource, bind(0, pressure.read));
        gl.uniform1f(u.uValue, 0.8);
        draw(pressure.write);
        pressure.swap();

        u = use(passes.pressure, pressure.read.texel);
        gl.uniform1i(u.uDivergence, bind(1, divergence));
        for (var i = 0; i < PRESSURE_STEPS; i++) {
          gl.uniform1i(u.uPressure, bind(0, pressure.read));
          draw(pressure.write);
          pressure.swap();
        }

        u = use(passes.gradient, velocity.read.texel);
        gl.uniform1i(u.uPressure, bind(0, pressure.read));
        gl.uniform1i(u.uVelocity, bind(1, velocity.read));
        draw(velocity.write);
        velocity.swap();

        u = use(passes.advect, velocity.read.texel);
        gl.uniform2f(u.uVelocityTexel, velocity.read.texel[0], velocity.read.texel[1]);
        gl.uniform1i(u.uVelocity, bind(0, velocity.read));
        gl.uniform1i(u.uSource, bind(0, velocity.read));
        gl.uniform1f(u.uDt, dt);
        var calm = Math.exp(-dt * 1.2);
        gl.uniform4f(u.uDecay, calm, calm, 1, 1);
        draw(velocity.write);
        velocity.swap();
      }

      var decay = [
        Math.exp((-dt * 4.6) / (s.linger * 0.8)),
        Math.exp((-dt * 4.6) / (s.linger * 0.2)),
        Math.exp((-dt * 4.6) / (s.linger * 1.2)),
        1
      ];
      var forward = state.targets.forward, back = state.targets.back;
      var u2;
      if (reduce) {
        u2 = use(passes.advect, dye.read.texel);
        gl.uniform2f(u2.uVelocityTexel, velocity.read.texel[0], velocity.read.texel[1]);
        gl.uniform1i(u2.uVelocity, bind(0, velocity.read));
        gl.uniform1i(u2.uSource, bind(1, dye.read));
        gl.uniform1f(u2.uDt, 0);
        gl.uniform4f(u2.uDecay, decay[0], decay[1], decay[2], decay[3]);
        draw(dye.write);
        dye.swap();
        return;
      }
      u2 = use(passes.advect, dye.read.texel);
      gl.uniform2f(u2.uVelocityTexel, velocity.read.texel[0], velocity.read.texel[1]);
      gl.uniform1i(u2.uVelocity, bind(0, velocity.read));
      gl.uniform1i(u2.uSource, bind(1, dye.read));
      gl.uniform1f(u2.uDt, dt);
      gl.uniform4f(u2.uDecay, 1, 1, 1, 1);
      draw(forward);
      gl.uniform1i(u2.uSource, bind(1, forward));
      gl.uniform1f(u2.uDt, -dt);
      draw(back);
      u2 = use(passes.maccormack, dye.read.texel);
      gl.uniform2f(u2.uVelocityTexel, velocity.read.texel[0], velocity.read.texel[1]);
      gl.uniform2f(u2.uSourceTexel, dye.read.texel[0], dye.read.texel[1]);
      gl.uniform1i(u2.uVelocity, bind(0, velocity.read));
      gl.uniform1i(u2.uSource, bind(1, dye.read));
      gl.uniform1i(u2.uForward, bind(2, forward));
      gl.uniform1i(u2.uBack, bind(3, back));
      gl.uniform1f(u2.uDt, dt);
      gl.uniform4f(u2.uDecay, decay[0], decay[1], decay[2], decay[3]);
      draw(dye.write);
      dye.swap();
    };

    var setShade = function (u) {
      gl.uniform3f(u.uColor, state.color[0], state.color[1], state.color[2]);
      gl.uniform3f(u.uSecondary, state.secondary[0], state.secondary[1], state.secondary[2]);
      gl.uniform1f(u.uIntensity, s.intensity);
      gl.uniform1f(u.uHotspot, s.hotspot);
    };

    var render = function () {
      var dye = state.targets.dye, bloom = state.targets.bloom;
      if (s.glow > 0) {
        var u = use(passes.prefilter, bloom[0].texel);
        gl.uniform1i(u.uDye, bind(0, dye.read));
        gl.uniform2f(u.uDyeTexel, dye.read.texel[0], dye.read.texel[1]);
        setShade(u);
        draw(bloom[0]);
        u = use(passes.down, bloom[0].texel);
        for (var i = 1; i < bloom.length; i++) {
          gl.uniform1i(u.uSource, bind(0, bloom[i - 1]));
          gl.uniform2f(u.uSourceTexel, bloom[i - 1].texel[0], bloom[i - 1].texel[1]);
          draw(bloom[i]);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        u = use(passes.up, bloom[0].texel);
        for (var j = bloom.length - 1; j > 0; j--) {
          gl.uniform1i(u.uSource, bind(0, bloom[j]));
          gl.uniform2f(u.uSourceTexel, bloom[j].texel[0], bloom[j].texel[1]);
          draw(bloom[j - 1]);
        }
        gl.disable(gl.BLEND);
      }
      var d = use(passes.display, [1 / canvas.width, 1 / canvas.height]);
      gl.uniform1i(d.uDye, bind(0, dye.read));
      gl.uniform1i(d.uBloom, bind(1, bloom[0]));
      setShade(d);
      gl.uniform1f(d.uGlow, s.glow > 0 ? (s.glow * 1.4) / BLOOM_LEVELS : 0);
      gl.uniform1f(d.uGrain, s.grain);
      gl.uniform1f(d.uTime, state.time);
      gl.uniform1f(d.uLight, s.theme === 'light' ? 1 : 0);
      draw(null);
    };

    var blank = function () {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };

    var frame = function (now) {
      raf = 0;
      if (resizePending) { resizePending = false; applyResize(); }
      if (!alive || !visible || document.hidden) return;
      var dt = last ? Math.min(1 / 30, (now - last) / 1000) : 1 / 60;
      last = now;
      state.time += dt;
      var wanted = Math.min(window.devicePixelRatio || 1, Math.max(0.5, s.maxDevicePixelRatio || 2));
      if (Math.abs(wanted - state.ratio) > 0.01) applyResize();
      allocate();
      resolveColors(s);
      gl.bindVertexArray(vao);
      gl.disable(gl.BLEND);

      if (state.ready) emit(dt, now);
      while (state.bursts.length) {
        var b = state.bursts.shift();
        burst(b[0], b[1], now);
      }
      step(dt);
      render();

      var quiet = now - state.active > s.linger * 1200 + 900;
      var resting = Math.hypot(state.emitter.vx, state.emitter.vy) < 1;
      if (quiet && resting) {
        clearTargets();
        blank();
        last = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
    };

    var wake = function () {
      if (!raf && alive && visible && !document.hidden) raf = requestAnimationFrame(frame);
    };

    var onPointerMove = function (event) {
      var rect = container.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      var inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      if (!inside) {
        if (state.pointer.inside) { state.pointer.inside = false; state.ready = false; wake(); }
        return;
      }
      if (!state.ready) {
        state.emitter.x = x; state.emitter.y = y;
        state.emitter.px = x; state.emitter.py = y;
        state.emitter.vx = 0; state.emitter.vy = 0;
        state.ready = true;
      }
      state.pointer.x = x;
      state.pointer.y = y;
      state.pointer.inside = true;
      wake();
    };

    var onPointerDown = function (event) {
      if (!s.clickBurst) return;
      var rect = container.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      state.bursts.push([x, y]);
      wake();
    };

    var onPointerLeave = function () {
      state.pointer.inside = false;
      state.ready = false;
      wake();
    };

    var onVisibility = function () {
      last = 0;
      wake();
    };

    var resizeObserver = null;
    if (window.ResizeObserver) {
      resizeObserver = new ResizeObserver(function () {
        resizePending = true;
        wake();
      });
      resizeObserver.observe(container);
    }
    var intersection = null;
    if (window.IntersectionObserver) {
      intersection = new IntersectionObserver(function (entries) {
        visible = entries.some(function (entry) { return entry.isIntersecting; });
        if (visible) { last = 0; wake(); }
      });
      intersection.observe(container);
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);

    resizePending = true;
    applyResize();
    blank();
    wake();

    return {
      mode: 'webgl',
      setOptions: function (patch) {
        var merged = {}, k;
        for (k in s) merged[k] = s[k];
        if (patch) for (k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) merged[k] = patch[k];
        s = normalizeSettings(merged);
        canvas.style.mixBlendMode = (s.theme === 'light' ? 'normal' : 'screen');
        wake();
      },
      burst: function (x, y) { state.bursts.push([x, y]); wake(); },
      wake: wake,
      destroy: function () {
        alive = false;
        cancelAnimationFrame(raf);
        if (resizeObserver) resizeObserver.disconnect();
        if (intersection) intersection.disconnect();
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerdown', onPointerDown);
        document.documentElement.removeEventListener('pointerleave', onPointerLeave);
        document.removeEventListener('visibilitychange', onVisibility);
        release();
        Object.keys(passes).forEach(function (k) { if (passes[k]) gl.deleteProgram(passes[k].program); });
        gl.deleteShader(vertexShader);
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(vao);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    };
  }

  /* ─────────────────────────────── 2D 简化光轨（WebGL2 不可用时的兜底） ─────────────────────────────── */

  function create2D(container, canvas, rawSettings) {
    var ctx = canvas.getContext('2d');
    var s = normalizeSettings(rawSettings);
    var W = 1, H = 1, ratio = 1;
    var pts = [];
    var bursts = [];
    var raf = 0, alive = true, visible = true, ready = false, px = 0, py = 0;

    function applyResize() {
      W = Math.max(1, container.clientWidth);
      H = Math.max(1, container.clientHeight);
      ratio = Math.min(window.devicePixelRatio || 1, Math.max(0.5, s.maxDevicePixelRatio || 2));
      canvas.width = Math.max(1, Math.round(W * ratio));
      canvas.height = Math.max(1, Math.round(H * ratio));
      if (ctx) ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function wake() {
      if (!raf && alive && visible && !document.hidden) raf = requestAnimationFrame(frame);
    }

    function onMove(e) {
      if (!ctx) return;
      var rect = container.getBoundingClientRect();
      var x = e.clientX - rect.left, y = e.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      var now = performance.now();
      pts.push({ x: x, y: y, t: now });
      if (pts.length > 400) pts.shift();
      ready = true;
      wake();
    }
    function onDown(e) {
      if (!s.clickBurst) return;
      var rect = container.getBoundingClientRect();
      var x = e.clientX - rect.left, y = e.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      bursts.push({ x: x, y: y, t: performance.now() });
      wake();
    }
    function onVis() { wake(); }

    function frame(now) {
      raf = 0;
      if (!alive || !visible || document.hidden) return;
      if (!ctx) { raf = 0; return; }
      var life = s.linger * 1000;
      while (pts.length && now - pts[0].t > life) pts.shift();
      while (bursts.length && now - bursts[0].t > 900) bursts.shift();
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = s.theme === 'light' ? 'source-over' : 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i];
        var age = (now - b.t) / life;
        var alpha = Math.max(0, 1 - age);
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = alpha * 0.9;
        ctx.lineWidth = Math.max(1, s.trailWidth * 2 * (0.35 + 0.65 * alpha));
        ctx.shadowColor = s.secondaryColor || s.color;
        ctx.shadowBlur = 10 * Math.max(0, s.glow);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      if (pts.length) {
        var last = pts[pts.length - 1];
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 14 * Math.max(0, s.glow);
        ctx.beginPath();
        ctx.arc(last.x, last.y, Math.max(1.5, s.trailWidth * 0.8), 0, Math.PI * 2);
        ctx.fill();
      }
      bursts.forEach(function (bu) {
        var k = (now - bu.t) / 900;
        var r = 10 + k * 34;
        ctx.globalAlpha = Math.max(0, 1 - k) * 0.8;
        ctx.strokeStyle = s.color;
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 16 * Math.max(0, s.glow);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bu.x, bu.y, r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      if (pts.length || bursts.length) wake();
    }

    var resizeObserver = null;
    if (window.ResizeObserver) {
      resizeObserver = new ResizeObserver(function () { applyResize(); });
      resizeObserver.observe(container);
    }
    var intersection = null;
    if (window.IntersectionObserver) {
      intersection = new IntersectionObserver(function (entries) {
        visible = entries.some(function (en) { return en.isIntersecting; });
        if (visible) wake();
      });
      intersection.observe(container);
    }
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    applyResize();

    return {
      mode: '2d',
      setOptions: function (patch) {
        var merged = {}, k;
        for (k in s) merged[k] = s[k];
        if (patch) for (k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) merged[k] = patch[k];
        s = normalizeSettings(merged);
        canvas.style.mixBlendMode = (s.theme === 'light' ? 'normal' : 'screen');
        wake();
      },
      burst: function (x, y) { bursts.push({ x: x, y: y, t: performance.now() }); wake(); },
      wake: wake,
      destroy: function () {
        alive = false;
        cancelAnimationFrame(raf);
        if (resizeObserver) resizeObserver.disconnect();
        if (intersection) intersection.disconnect();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerdown', onDown);
        document.removeEventListener('visibilitychange', onVis);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    };
  }

  /* ─────────────────────────────── 对外入口 ─────────────────────────────── */

  function create(container, options) {
    var raw = readSettings();
    var k;
    if (options) for (k in options) if (Object.prototype.hasOwnProperty.call(options, k)) raw[k] = options[k];

    var canvas = document.createElement('canvas');
    canvas.className = 'gc-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.position = 'absolute';
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.pointerEvents = 'none';
    canvas.style.display = 'block';
    canvas.style.mixBlendMode = (raw.theme === 'light' ? 'normal' : 'screen');
    container.appendChild(canvas);

    var gl = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    } catch (e) { gl = null; }

    var handle = null;
    if (gl) {
      try { handle = createWebGL(container, canvas, gl, raw); } catch (e) { handle = null; }
    }
    if (!handle) {
      // WebGL2 初始化失败：换一块新的 2D 画布（同一个 canvas 拿过 webgl 上下文后不能再拿 2d）
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      canvas = document.createElement('canvas');
      canvas.className = 'gc-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.position = 'absolute';
      canvas.style.left = '0';
      canvas.style.top = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'none';
      canvas.style.display = 'block';
      canvas.style.mixBlendMode = (raw.theme === 'light' ? 'normal' : 'screen');
      container.appendChild(canvas);
      handle = create2D(container, canvas, raw);
    }
    handle.canvas = canvas;
    try { canvas.dataset.gcMode = handle.mode; } catch (e) { /* ignore */ }
    return handle;
  }

  window.GlowCursor = {
    DEFAULTS: DEFAULTS,
    PRESETS: PRESETS,
    settings: readSettings,
    set: writeSettings,
    spellConfig: spellConfig,
    setSpell: setSpell,
    resetSpell: resetSpell,
    resolveFor: resolveFor,
    rgba: rgba,
    create: create
  };
})();