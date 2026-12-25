/* --- 晶球粒子（js/modules/crystal_ball.js）
   移植自 React Bits · Crystalized Ball（WebGL2：玻璃球 + 噼啪电弧球沿 + 球里发光尘埃粒子，会跟着手指转/被拨动）
   暴露 window.CrystalBall：
     .PRESETS / .PRESET_LIST / .spellConfig(spell) / .setSpell(spell, patch) / .resetSpell(spell)
     .resolveFor(spell) / .create(container, opts) -> { setOptions, wake, destroy, canvas }
   每个魔法各自一套参数，存 db.magicFx.perSpell[魔法id].ball；在 美化 App → 魔法光效 里调。
   WebGL2 不可用时退回一个简单的发光圆球。 */
(function () {
  'use strict';

  /* ── 官方 8 套预设（数值与 reactbits Crystalized Ball 一致）── */
  var BALL_PRESETS = {
    plasma: { color: '#F25BD0', strands: 6, crackle: 0.85, flares: 0.65, glow: 0.9, sparks: 0.6, particleCount: 900, fill: 0.5, motion: 'rise', particleShape: 'square', depth: 0.6, sway: 0.5, twinkle: 0.5, haze: 0.7, dustSpeed: 1 },
    aurora: { color: '#5CFFC8', strands: 5, crackle: 0.6, flares: 0.5, glow: 0.8, sparks: 0.45, particleCount: 900, fill: 0.5, motion: 'rise', particleShape: 'square', depth: 0.6, sway: 0.5, twinkle: 0.5, haze: 0.7, dustSpeed: 1 },
    nebula: { color: '#9478FF', strands: 6, crackle: 1, flares: 0.5, glow: 0.9, sparks: 0.6, particleCount: 850, fill: 0.45, motion: 'rise', particleShape: 'square', depth: 0.5, sway: 0.4, twinkle: 0.6, haze: 0.8, dustSpeed: 1.2 },
    ember: { color: '#FF8A2A', strands: 5, crackle: 0.9, flares: 0.8, glow: 1, sparks: 0.8, particleCount: 1000, fill: 0.35, motion: 'rise', particleShape: 'round', depth: 0.7, sway: 0.3, twinkle: 0.7, haze: 0.9, dustSpeed: 1.6 },
    frost: { color: '#BFE6FF', strands: 3, crackle: 0.3, flares: 0.3, glow: 0.6, sparks: 0.2, particleCount: 800, fill: 0.6, motion: 'fall', particleShape: 'round', depth: 0.8, sway: 0.4, twinkle: 0.4, haze: 0.5, dustSpeed: 0.7 },
    solar: { color: '#FFD36E', strands: 6, crackle: 0.7, flares: 1, glow: 1.1, sparks: 0.5, particleCount: 900, fill: 0.55, motion: 'orbit', particleShape: 'square', depth: 0.6, sway: 0.7, twinkle: 0.5, haze: 0.8, dustSpeed: 1 },
    eclipse: { color: '#FFFFFF', strands: 4, crackle: 0.5, flares: 0.4, glow: 0.7, sparks: 0.35, particleCount: 800, fill: 0.5, motion: 'drift', particleShape: 'square', depth: 0.7, sway: 0.5, twinkle: 0.5, haze: 0.5, dustSpeed: 0.8 },
    abyss: { color: '#3F7BFF', strands: 5, crackle: 0.55, flares: 0.6, glow: 0.9, sparks: 0.4, particleCount: 900, fill: 0.8, motion: 'orbit', particleShape: 'round', depth: 0.8, sway: 0.8, twinkle: 0.5, haze: 0.6, dustSpeed: 0.9 }
  };
  var PRESET_LIST = [
    { id: 'plasma', name: '等离子（默认）' }, { id: 'aurora', name: '极光' }, { id: 'nebula', name: '星云' },
    { id: 'ember', name: '余烬' }, { id: 'frost', name: '冰霜' }, { id: 'solar', name: '太阳' },
    { id: 'eclipse', name: '日蚀' }, { id: 'abyss', name: '深渊' }, { id: 'custom', name: '自定义' }
  ];
  /* 每个魔法没设置过时用哪套预设（形状/动效不同，颜色默认还是跟魔法自己的颜色） */
  var SPELL_PRESET = { fanhua: 'nebula', gufeng: 'aurora', zuijiu: 'ember', shiyi: 'frost', bianda: 'plasma' };
  /* 每个魔法自己的「粒子群形状」种子：有的斜拉长、有的弯、有的歪，都不一样（不是圆） */
  var SPELL_SHAPE = { fanhua: 3, gufeng: 7, zuijiu: 11, shiyi: 5, bianda: 9 };
  var DEFAULT_COLOR = '#7b4dff';
  var MAX_PARTICLES = 40000;
  /* 手机上 5 个球同时跑：默认粒子数封顶 6000（可在美化 App 里再调大/调小） */
  var DEFAULT_PARTICLES = 900;
  var BALL_VERSION = 3;

  var MOTIONS = { rise: 0, fall: 1, drift: 2, orbit: 3 };
  var SHAPES = { square: 0, round: 1 };
  var MAX_STRANDS = 8;
  var MAX_ARCS = 4;
  var STATE_WIDTH = 256;
  var PIXEL_BUDGET = 4.5e6;
  var INTRO_SECONDS = 2.2;
  var SETTLE_SECONDS =7;
  var WHITE = [1, 1, 1];
  var BLACK = [0, 0, 0];

  function clamp(value, min, max) { return Math.min(Math.max(value, min), max); }
  function smooth(edge0, edge1, value) { var t = clamp((value - edge0) / (edge1 - edge0), 0, 1); return t * t * (3 - 2 * t); }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function mixColor(a, b, t) { return a.map(function (v, i) { return v + (b[i] - v) * t; }); }
  function wrapAngle(a) { return a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2)); }

  function parseColor(value, fallback) {
    try {
      var ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) return fallback;
      ctx.fillStyle = '#000000';
      ctx.fillStyle = value;
      var resolved = ctx.fillStyle;
      if (resolved.indexOf('#') === 0) {
        var n = parseInt(resolved.slice(1), 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      }
      var parts = resolved.match(/[\d.]+/g);
      if (!parts || parts.length < 3) return fallback;
      return [Number(parts[0]) / 255, Number(parts[1]) / 255, Number(parts[2]) / 255];
    } catch (e) { return fallback; }
  }
  function toLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function toGamma(c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
  function toOklab(rgb) {
    var r = toLinear(rgb[0]), g = toLinear(rgb[1]), b = toLinear(rgb[2]);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    ];
  }
  function fromOklab(v) {
    var L = v[0], a = v[1], b = v[2];
    var l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    var m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    var s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
    ].map(function (x) { return clamp(toGamma(clamp(x, 0, 1)), 0, 1); });
  }
  function blend(a, b, t) { return fromOklab(mixColor(toOklab(a), toOklab(b), t)); }
  function shift(rgb, hue, lightness, chroma) {
    var lab = toOklab(rgb);
    var c = Math.hypot(lab[1], lab[2]) * chroma;
    var h = Math.atan2(lab[2], lab[1]) + (hue * Math.PI) / 180;
    return fromOklab([clamp(lab[0] + lightness, 0, 1), c * Math.cos(h), c * Math.sin(h)]);
  }
  function withLightness(rgb, hue, lightness, chroma) {
    var lab = toOklab(rgb);
    var c = Math.max(Math.hypot(lab[1], lab[2]) * chroma, 0.02);
    var h = Math.atan2(lab[2], lab[1]) + (hue * Math.PI) / 180;
    return fromOklab([clamp(lightness, 0, 1), c * Math.cos(h), c * Math.sin(h)]);
  }
  /* 深色主题（我们只用深色）：白热球沿 + 由颜色派生的一切 */
  function buildPalette(color) {
    return {
      rim: color,
      rimHot: mixColor(color, WHITE, 0.72),
      rimMid: mixColor(color, BLACK, 0.15),
      rimDeep: mixColor(color, BLACK, 0.45),
      spark: mixColor(color, WHITE, 0.45),
      sparkGlow: shift(color, 0, -0.15, 1),
      haze: mixColor(color, BLACK, 0.6),
      edge: shift(color, 0, -0.3, 0.9),
      tones: [
        shift(color, 0, -0.06, 1),
        shift(color, 16, -0.02, 1),
        shift(color, -16, -0.12, 1.05),
        blend(color, WHITE, 0.14),
        blend(color, WHITE, 0.4)
      ]
    };
  }
  function seeded(start) {
    var state = start >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function buildStrands() {
    var random = seeded(99);
    var bands = [[6, 12, 0.6, 1.6], [18, 34, 1.5, 3.5], [40, 70, 3, 7], [80, 130, 6, 12]];
    var data = { harmonics: [], rates: [], phases: [], flareHarmonics: [], flareRates: [], flarePhases: [] };
    for (var s = 0; s < MAX_STRANDS; s++) {
      bands.forEach(function (band) {
        var low = band[0], high = band[1], slow = band[2], fast = band[3];
        data.harmonics.push(Math.round(low + random() * (high - low)));
        data.rates.push((slow + random() * (fast - slow)) * (random() < 0.5 ? -1 : 1));
        data.phases.push(random() * Math.PI * 2);
      });
      for (var j = 0; j < 3; j++) {
        data.flareHarmonics.push(4 + Math.floor(random() * 6));
        data.flareRates.push((0.4 + random() * 0.8) * (random() < 0.5 ? -1 : 1));
        data.flarePhases.push(random() * Math.PI * 2);
      }
      var lead = s === 0;
      data.flareHarmonics.push(lead ? 0.75 : 0.95 + random() * 0.3);
      data.flareRates.push(lead ? 1.15 : 0.8 + random() * 0.2);
      data.flarePhases.push(lead ? 1 : 0.7 + random() * 0.25);
    }
    return {
      harmonics: new Float32Array(data.harmonics), rates: new Float32Array(data.rates), phases: new Float32Array(data.phases),
      flareHarmonics: new Float32Array(data.flareHarmonics), flareRates: new Float32Array(data.flareRates), flarePhases: new Float32Array(data.flarePhases)
    };
  }
  function buildDust(count, shapeSeed) {
    var seedShift = (Math.abs(shapeSeed | 0) % 97) * 7919;
    var random = seeded(1337 + seedShift);
    var pick = seeded(4242 + seedShift);
    var rows = Math.max(1, Math.ceil(count / STATE_WIDTH));
    var home = new Float32Array(STATE_WIDTH * rows * 4);
    var seed = new Float32Array(STATE_WIDTH * rows * 4);
    // 不用任何固定的圆形：一条随机方向、随机弯曲、粗細不均的「萤火虫带」，
    // 再加 2~3 个歪在旁边的游离小团、和一大片零散单粒 → 每次（每个魔法）形状都不同，完全不是圆。
    var rot = pick() * Math.PI;
    var cr = Math.cos(rot), sr = Math.sin(rot);
    var bendA = (pick() * 2 - 1) * 0.5;
    var bendB = (pick() * 2 - 1) * 0.25;
    var halfLen = 0.42 + pick() * 0.2;
    var thick = 0.1 + pick() * 0.05;
    var lobes = [];
    var lobeN = 2 + (pick() < 0.55 ? 1 : 0);
    for (var li = 0; li < lobeN; li++) {
      var la = pick() * Math.PI * 2;
      var lr = 0.34 + pick() * 0.34;
      lobes.push([Math.cos(la) * lr, Math.sin(la) * lr, 0.07 + pick() * 0.06, 0.5 + pick() * 0.35]);
    }
    var k = 0, guard = 0;
    while (k < count && guard < count * 160) {
      guard++;
      var x = random() * 2 - 1;
      var y = random() * 2 - 1;
      var radius = Math.hypot(x, y);
      if (radius > 0.9) continue;
      var u = (x * cr + y * sr) / halfLen;
      var v = -x * sr + y * cr;
      var band = 0;
      if (u > -1 && u < 1) {
        var v0 = bendA * u * u + bendB * u;
        var taper = Math.sqrt(Math.max(0, 1 - u * u));
        var th = thick * (0.3 + 0.7 * taper);
        var dv = v - v0;
        band = Math.exp(-(dv * dv) / (2 * th * th)) * (0.35 + 0.65 * taper);
      }
      var w = band;
      for (var ci = 0; ci < lobes.length; ci++) {
        var c = lobes[ci];
        var dx = x - c[0], dy = y - c[1];
        var g = Math.exp(-(dx * dx + dy * dy) / (2 * c[2] * c[2])) * c[3];
        if (g > w) w = g;
      }
      // 沿带子方向的粗細起伏（像一缕一缕的）+ 一点游离单粒
      var wisp = 0.62 + 0.24 * Math.sin(u * 8.5 + v * 6 + 0.7) + 0.14 * Math.sin(u * 17 - v * 12 + 2.0);
      w = Math.pow(Math.max(w * wisp, 0), 1.25) * 0.66 + 0.03;
      if (w > 1) w = 1;
      if (random() > w) continue;
      var q = random();
      var tone = q < 0.3 ? 0 : q < 0.55 ? 1 : q < 0.82 ? 2 : q < 0.965 ? 3 : 4;
      var chord = Math.sqrt(Math.max(0, 0.9 - x * x - y * y));
      home[k * 4] = x;
      home[k * 4 + 1] = y;
      home[k * 4 + 2] = (random() * 2 - 1) * chord;
      home[k * 4 + 3] = tone;
      seed[k * 4] = tone === 4 ? 1.7 : 1.0 + random() * 0.45;
      seed[k * 4 + 1] = random();
      seed[k * 4 + 2] = 2.5 + random() * 3.5;
      seed[k * 4 + 3] = 0.16 + random() * 0.26;
      k++;
    }
    return { home: home, seed: seed, count: k, rows: rows };
  }

  /* ── 着色器（与 React Bits 官方源码一致）── */
  var passVertex = [
    '#version 300 es',
    'in vec2 position;',
    'in vec2 uv;',
    'out vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = vec4(position, 0.0, 1.0);',
    '}'
  ].join('\n');

  var hashChunk = [
    'uint scramble(uint v) {',
    '  v = v * 747796405u + 2891336453u;',
    '  uint w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;',
    '  return (w >> 22u) ^ w;',
    '}',
    'float random(uint v) {',
    '  return float(scramble(v)) * (1.0 / 4294967295.0);',
    '}'
  ].join('\n');

  var dustChunk = [
    'uniform float uDustTime;',
    'uniform vec2 uTurn;',
    'uniform float uMotion;',
    'uniform float uFill;',
    'vec3 settle(vec3 p, out float spread) {',
    '  float bend = exp2((0.5 - uFill) * 1.8);',
    '  float h = clamp((p.y + 1.0) * 0.5, 0.0, 1.0);',
    '  float y = 2.0 * pow(h, bend) - 1.0;',
    '  float from = sqrt(max(1.0 - p.y * p.y, 1e-4));',
    '  float to = sqrt(max(1.0 - y * y, 0.0));',
    '  spread = clamp(bend * pow(max(h, 1e-3), bend - 1.0) * to / from, 0.25, 1.0);',
    '  return vec3(p.xz * (to / from), y).xzy;',
    '}',
    'vec3 drift(vec4 home, vec4 seed, uint id, out float life, out float spread) {',
    '  vec3 p = settle(home.xyz, spread);',
    '  float t = uDustTime;',
    '  float u = fract(t / seed.z + seed.y);',
    '  life = sin(3.14159265 * u);',
    '  float travel = seed.w;',
    '  if (uMotion < 0.5) {',
    '    p.y += travel * (u - 0.5);',
    '  } else if (uMotion < 1.5) {',
    '    p.y -= travel * (u - 0.5);',
    '  } else if (uMotion < 2.5) {',
    '    p += 0.045 * vec3(',
    '      sin(t * 0.37 + seed.y * 17.0) + 0.5 * sin(t * 0.83 + seed.z * 5.0),',
    '      sin(t * 0.29 + seed.z * 11.0) + 0.5 * sin(t * 0.61 + seed.w * 7.0),',
    '      sin(t * 0.33 + seed.w * 23.0)',
    '    );',
    '  } else {',
    '    float loop = t * (0.6 + 0.9 * random(id * 7u + 3u)) * (random(id * 7u + 10u) < 0.5 ? -1.0 : 1.0) + seed.y * 6.2831853;',
    '    p.xy += (0.025 + 0.05 * random(id * 7u + 16u)) * vec2(cos(loop), sin(loop));',
    '  }',
    '  float wobble = 0.002 + 0.006 * random(id * 7u + 1u);',
    '  float w1 = 0.8 + 2.4 * random(id * 7u + 2u);',
    '  float w2 = 0.8 + 2.4 * random(id * 7u + 4u);',
    '  p += wobble * vec3(sin(t * w1 + seed.y * 40.0), cos(t * w2 + seed.z * 30.0), sin(t * (w1 + w2) * 0.5 + seed.w * 20.0));',
    '  float cy = cos(uTurn.x);',
    '  float sy = sin(uTurn.x);',
    '  p.xz = mat2(cy, -sy, sy, cy) * p.xz;',
    '  float cx = cos(uTurn.y);',
    '  float sx = sin(uTurn.y);',
    '  p.yz = mat2(cx, -sx, sx, cx) * p.yz;',
    '  return p;',
    '}'
  ].join('\n');

  var fieldFragment = [
    '#version 300 es',
    'precision highp float;',
    'uniform vec2 uCenter;',
    'uniform float uRadius;',
    'uniform float uDpr;',
    'uniform float uLine;',
    'uniform float uTime;',
    'uniform float uFrame;',
    'uniform float uBins;',
    'uniform float uStrands;',
    'uniform float uCrackle;',
    'uniform float uFlares;',
    'uniform float uGlow;',
    'uniform float uHaze;',
    'uniform float uFill;',
    'uniform float uPresence;',
    'uniform float uUnfold;',
    'uniform float uBloom;',
    'uniform float uInside;',
    'uniform float uEncode;',
    'uniform vec3 uRim;',
    'uniform vec3 uRimHot;',
    'uniform vec3 uRimMid;',
    'uniform vec3 uRimDeep;',
    'uniform vec3 uSpark;',
    'uniform vec3 uSparkGlow;',
    'uniform vec3 uHazeColor;',
    'uniform vec3 uEdgeColor;',
    'uniform vec4 uHeat;',
    'uniform vec4 uHarmonics[8];',
    'uniform vec4 uRates[8];',
    'uniform vec4 uPhases[8];',
    'uniform vec4 uFlareHarmonics[8];',
    'uniform vec4 uFlareRates[8];',
    'uniform vec4 uFlarePhases[8];',
    'uniform vec4 uArcs[4];',
    'out vec4 fragColor;',
    hashChunk,
    'const float PI = 3.14159265;',
    'const float TAU = 6.28318531;',
    'const vec4 AMPS = vec4(0.35, 0.3, 0.22, 0.13);',
    'float bell(float d, float w) { float x = d / w; return exp(-x * x); }',
    'float segment(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0); return length(pa - ba * h); }',
    'float pool(vec2 q) {',
    '  float t = length(q - vec2(0.0, mix(-1.0, -0.66, uFill))) / mix(0.8, 1.35, uFill);',
    '  return t < 0.6 ? mix(0.5, 0.22, t / 0.6) : mix(0.22, 0.0, clamp((t - 0.6) / 0.4, 0.0, 1.0));',
    '}',
    'void main() {',
    '  vec2 p = gl_FragCoord.xy / uDpr - uCenter;',
    '  float r = length(p);',
    '  float R = uRadius;',
    '  float theta = atan(p.y, p.x);',
    '  float lift = p.y / max(r, 1e-3);',
    '  float topDim = 1.0 - 0.35 * pow(max(lift, 0.0), 1.5);',
    '  vec3 col = vec3(0.0);',
    '  float hot = 0.0;',
    '  uint frame = uint(uFrame);',
    '  if (r < R) {',
    '    vec2 q = p / R;',
    '    float chord = sqrt(max(1.0 - dot(q, q), 0.0));',
    '    float haze = pool(q) * (0.55 + 0.45 * chord);',
    '    col += uHazeColor * haze * uHaze * uInside;',
    '    float e = length(q - vec2(0.0, 0.2)) / 1.2;',
    '    float edge = 0.5 * pow(smoothstep(0.62, 1.0, e), 1.4);',
    '    col += uEdgeColor * edge * uInside * (0.5 + 0.5 * uHaze);',
    '  }',
    '  float dr = r - R;',
    '  float halo = 1.0 - smoothstep(R * 0.05, R * 0.105, abs(dr - R * 0.0213));',
    '  col += uRimDeep * 0.18 * halo * topDim * uGlow * uBloom;',
    '  col += uRim * 0.12 * bell(dr + R * 0.0383, R * 0.032) * uGlow * uBloom;',
    '  col += uRim * 0.32 * bell(dr, max(R * 0.0117, uLine)) * uPresence * uUnfold;',
    '  float delta = mod(theta - uHeat.x + PI, TAU) - PI;',
    '  float heat = uHeat.z * uHeat.y * exp(-delta * delta / 0.3);',
    '  float crackle = uCrackle + heat * 0.9;',
    '  float amp = R * 0.016 * (0.3 + 1.4 * crackle) * uUnfold;',
    '  float jitterAmp = R * 0.0048 * (0.3 + 1.4 * uCrackle) * uUnfold * (1.0 + heat * 0.3);',
    '  float flareAmp = R * 0.064 * (0.4 + 1.2 * crackle) * uFlares * 1.6 * uUnfold;',
    '  if (abs(dr) < amp * 2.0 + flareAmp + R * 0.3) {',
    '    float step = TAU / uBins;',
    '    float binPos = (theta + PI) / step;',
    '    float bin0 = floor(binPos);',
    '    float binF = binPos - bin0;',
    '    float th0 = bin0 * step - PI;',
    '    float th1 = th0 + step;',
    '    uint b0 = uint(mod(bin0, uBins));',
    '    uint b1 = uint(mod(bin0 + 1.0, uBins));',
    '    float gain = min(1.0, 2.4 / max(uStrands, 1.0));',
    '    for (int k = 0; k < 8; k++) {',
    '      if (float(k) >= uStrands) break;',
    '      vec4 m = uHarmonics[k];',
    '      vec4 lead = uRates[k] * uTime + uPhases[k];',
    '      float wave0 = dot(AMPS, sin(m * th0 + lead));',
    '      float wave1 = dot(AMPS, sin(m * th1 + lead));',
    '      uint salt = uint(k) * 1013u + frame * 7919u;',
    '      vec4 shape = uFlareHarmonics[k];',
    '      vec4 look = uFlareRates[k];',
    '      vec4 tone = uFlarePhases[k];',
    '      float a = amp * shape.w;',
    '      float off0 = a * wave0 + jitterAmp * (random(b0 + salt) - 0.5);',
    '      float off1 = a * wave1 + jitterAmp * (random(b1 + salt) - 0.5);',
    '      float rc = R + mix(off0, off1, binF);',
    '      float grade = (off1 - off0) / (step * max(r, 1.0));',
    '      float d = abs(r - rc) * inversesqrt(1.0 + grade * grade);',
    '      float swell = 0.8 + 0.4 * (0.5 + 0.5 * sin(3.0 * theta + uTime * 0.7 + tone.x * 1.7));',
    '      float width = uLine * look.w * swell * (1.0 + heat * 0.25);',
    '      float core = exp(-d * d / (width * width));',
    '      float sheath = exp(-d * d / (width * width * 3.0));',
    '      float bright = tone.w * (1.0 + heat * 0.45) * uPresence;',
    '      col += (uRimHot * core * 0.8 + uRim * sheath * 0.32) * bright;',
    '      hot += core * bright;',
    '      vec3 fargs = shape.xyz * theta + look.xyz * uTime + tone.xyz;',
    '      float flare = max(0.0, (sin(fargs.x) + sin(fargs.y) + sin(fargs.z)) / 3.0);',
    '      flare = (flare * flare + heat * 0.35) * flareAmp;',
    '      float dw = abs(r - rc - flare);',
    '      float dm = abs(r - rc - flare * 0.6);',
    '      float dn = abs(r - rc - flare * 0.25);',
    '      vec3 glow = uRimDeep * (0.07 * bell(dw, R * 0.09) + 0.16 * bell(dw, R * 0.05));',
    '      glow += uRimMid * 0.28 * bell(dm, R * 0.027) + uRim * 0.38 * bell(dn, R * 0.013);',
    '      col += glow * gain * topDim * uGlow * uBloom * (1.0 + heat * 1.4);',
    '    }',
    '  }',
    '  for (int i = 0; i < 4; i++) {',
    '    vec4 arc = uArcs[i];',
    '    if (arc.w <= 0.002) continue;',
    '    float mid = arc.x + arc.y * 0.5;',
    '    vec2 center = R * 0.93 * vec2(cos(mid), sin(mid));',
    '    if (distance(p, center) > R * (abs(arc.y) * 0.6 + 0.1) + 12.0) continue;',
    '    float ar = R * 0.955;',
    '    vec2 a0 = ar * vec2(cos(arc.x), sin(arc.x));',
    '    vec2 a2 = ar * vec2(cos(arc.x + arc.y), sin(arc.x + arc.y));',
    '    vec2 a1 = R * (0.955 - arc.z) * vec2(cos(mid), sin(mid));',
    '    float dmin = 1e5;',
    '    float along = 0.0;',
    '    vec2 prev = a0;',
    '    for (int s = 1; s <= 10; s++) {',
    '      float u = float(s) / 10.0;',
    '      vec2 b = mix(mix(a0, a1, u), mix(a1, a2, u), u);',
    '      vec2 pa = p - prev;',
    '      vec2 ba = b - prev;',
    '      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);',
    '      float dist = length(pa - ba * h);',
    '      if (dist < dmin) { dmin = dist; along = (float(s) - 1.0 + h) / 10.0; }',
    '      prev = b;',
    '    }',
    '    float taper = sqrt(max(sin(PI * along), 0.0));',
    '    float arcWidth = uLine * (0.55 + 0.6 * taper);',
    '    float arcCore = exp(-dmin * dmin / (arcWidth * arcWidth));',
    '    float arcGlow = exp(-dmin * dmin / (arcWidth * arcWidth * 12.0));',
    '    col += (uSpark * 0.95 * arcCore + uSparkGlow * 0.4 * arcGlow) * arc.w * taper;',
    '    hot += arcCore * arc.w * taper * 0.6;',
    '  }',
    '  fragColor = vec4(col, hot) * uEncode;',
    '}'
  ].join('\n');

  var dustVertex = [
    '#version 300 es',
    'precision highp float;',
    'in float aIndex;',
    'uniform sampler2D tHome;',
    'uniform sampler2D tSeed;',
    'uniform sampler2D tOffset;',
    'uniform float uStirred;',
    'uniform vec2 uCenter;',
    'uniform vec2 uViewport;',
    'uniform float uRadius;',
    'uniform float uDpr;',
    'uniform float uDepth;',
    'uniform float uTwinkle;',
    'uniform float uPointScale;',
    'uniform float uReveal;',
    'uniform float uEncode;',
    'uniform vec3 uTones[5];',
    'uniform vec3 uRimTone;',
    'out vec3 vColor;',
    'out float vSize;',
    hashChunk,
    dustChunk,
    'void main() {',
    '  ivec2 cell = ivec2(int(mod(aIndex, 256.0)), int(floor(aIndex / 256.0)));',
    '  uint id = uint(aIndex);',
    '  vec4 home = texelFetch(tHome, cell, 0);',
    '  vec4 seed = texelFetch(tSeed, cell, 0);',
    '  float life;',
    '  float spread;',
    '  vec3 p = drift(home, seed, id, life, spread);',
    '  if (uStirred > 0.5) p += texelFetch(tOffset, cell, 0).xyz;',
    '  float len = length(p);',
    '  float inside = 1.0 - smoothstep(0.955, 0.985, length(p.xy));',
    '  if (len > 0.975) p *= 0.975 / len;',
    '  float front = p.z * 0.5 + 0.5;',
    '  float depthSize = mix(1.0, 0.7 + 0.6 * front, uDepth);',
    '  float depthLight = mix(1.0, 0.35 + 0.8 * front, uDepth);',
    '  float blink = sin(uDustTime * (2.0 + 6.0 * random(id * 7u + 5u)) + random(id * 7u + 6u) * 6.2831853);',
    '  float twinkle = mix(1.0, smoothstep(-0.9, -0.6, blink), uTwinkle);',
    '  float fade = smoothstep(0.04, 0.12, life);',
    '  float order = (home.y + 1.0) * 0.5 * 0.55 + random(id * 7u + 8u) * 0.25;',
    '  float reveal = smoothstep(order, order + 0.2, uReveal * 1.0);',
    '  float alpha = random(id * 7u + 9u) < 0.5 || home.w > 3.5 ? 1.0 : 0.6;',
    '  float size = seed.x * uPointScale * (0.35 + 0.95 * life) * depthSize * mix(0.5, 1.0, reveal);',
    '  vec2 screen = uCenter + p.xy * uRadius;',
    '  gl_Position = vec4(screen / uViewport * 2.0 - 1.0, 0.0, 1.0);',
    '  float px = size * uDpr;',
    '  gl_PointSize = px + 2.0;',
    '  vSize = px;',
    '  int tone = int(home.w + 0.5);',
    '  float rimLit = smoothstep(0.8, 0.97, length(p.xy));',
    '  vec3 color = uTones[tone] + uRimTone * rimLit * rimLit * 0.04;',
    '  vColor = color * alpha * fade * twinkle * depthLight * reveal * inside * sqrt(spread) * uEncode;',
    '}'
  ].join('\n');

  var dustFragment = [
    '#version 300 es',
    'precision highp float;',
    'uniform float uShape;',
    'in vec3 vColor;',
    'in float vSize;',
    'out vec4 fragColor;',
    'void main() {',
    '  vec2 q = (gl_PointCoord - 0.5) * (vSize + 2.0);',
    '  float half_ = max(vSize * 0.5, 0.5);',
    '  float cover;',
    '  if (uShape < 0.5) {',
    '    vec2 c = clamp(half_ - abs(q) + 0.5, 0.0, 1.0);',
    '    cover = c.x * c.y;',
    '  } else {',
    '    cover = clamp(half_ - length(q) + 0.5, 0.0, 1.0);',
    '  }',
    '  if (cover <= 0.0) discard;',
    '  fragColor = vec4(vColor * cover, 0.0);',
    '}'
  ].join('\n');

  var stirFragment = [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D tHome;',
    'uniform sampler2D tSeed;',
    'uniform sampler2D tOffset;',
    'uniform sampler2D tVelocity;',
    'uniform float uDt;',
    'uniform float uReset;',
    'uniform vec4 uBrush;',
    'uniform float uBrushPower;',
    'uniform vec4 uKick;',
    'layout(location = 0) out vec4 outOffset;',
    'layout(location = 1) out vec4 outVelocity;',
    hashChunk,
    dustChunk,
    'vec3 swirl(vec3 p) {',
    '  float t = uDustTime * 0.15;',
    '  vec3 a = vec3(1.7, 1.9, 1.5) * p.yzx + vec3(t, 1.2, 2.1);',
    '  vec3 b = vec3(2.3, 2.1, 2.7) * p.zxy + vec3(0.4, t * 1.3, 0.9);',
    '  vec3 ca = cos(a) * vec3(1.7, 1.9, 1.5);',
    '  vec3 cb = cos(b) * vec3(2.3, 2.1, 2.7);',
    '  return vec3(ca.z - cb.x, cb.y - ca.x, ca.y - cb.z);',
    '}',
    'void main() {',
    '  ivec2 cell = ivec2(gl_FragCoord.xy);',
    '  if (uReset > 0.5) { outOffset = vec4(0.0); outVelocity = vec4(0.0); return; }',
    '  uint id = uint(cell.y * 256 + cell.x);',
    '  vec4 home = texelFetch(tHome, cell, 0);',
    '  vec4 seed = texelFetch(tSeed, cell, 0);',
    '  vec3 o = texelFetch(tOffset, cell, 0).xyz;',
    '  vec3 v = texelFetch(tVelocity, cell, 0).xyz;',
    '  float life;',
    '  float spread;',
    '  vec3 base = drift(home, seed, id, life, spread);',
    '  vec3 p = base + o;',
    '  float k = mix(0.8, 2.2, random(id * 7u + 11u));',
    '  vec3 acc = -k * o - 1.5 * sqrt(k) * v;',
    '  vec2 gap = p.xy - uBrush.xy;',
    '  float touch = exp(-dot(gap, gap) / 0.07) * uBrushPower;',
    '  acc += (vec3(uBrush.zw, 0.0) - v) * touch * 14.0;',
    '  float pace = length(v);',
    '  if (pace > 1e-4) {',
    '    vec3 heading = v / pace;',
    '    vec3 curl = swirl(p * 1.6);',
    '    acc += (curl - heading * dot(curl, heading)) * min(pace, 2.0) * 1.8;',
    '  }',
    '  if (uKick.z > 0.0) {',
    '    vec3 jolt = vec3(random(id * 7u + 12u), random(id * 7u + 13u), random(id * 7u + 14u)) - 0.5;',
    '    float near = exp(-dot(p.xy - uKick.xy, p.xy - uKick.xy) / 0.4);',
    '    vec3 spinKick = vec3(-p.z, 0.0, p.x) * 0.9;',
    '    vec3 lift = vec3(0.0, 0.5 + 0.8 * random(id * 7u + 15u), 0.0) * (0.3 + 0.7 * smoothstep(0.2, -0.8, p.y));',
    '    v += (jolt * 0.8 + spinKick + lift) * uKick.z * (0.4 + 0.45 * near);',
    '  }',
    '  v += acc * uDt;',
    '  o += v * uDt;',
    '  vec3 q = base + o;',
    '  float len = length(q);',
    '  if (len > 0.97) {',
    '    vec3 n = q / len;',
    '    o -= n * (len - 0.97);',
    '    v -= n * max(dot(v, n), 0.0) * 1.5;',
    '  }',
    '  outOffset = vec4(o, 1.0);',
    '  outVelocity = vec4(v, 1.0);',
    '}'
  ].join('\n');

  var compositeFragment = [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D tScene;',
    'uniform float uLight;',
    'uniform float uDecode;',
    'in vec2 vUv;',
    'out vec4 fragColor;',
    'vec3 soften(vec3 x) {',
    '  vec3 over = max(x - 0.6, 0.0);',
    '  return min(x, 0.6) + 0.4 * (1.0 - exp(-over / 0.4));',
    '}',
    'void main() {',
    '  vec4 scene = texture(tScene, vUv) * uDecode;',
    '  vec3 light = max(scene.rgb, 0.0);',
    '  float peak = max(light.r, max(light.g, light.b));',
    '  if (uLight > 0.5) {',
    '    vec3 hue = light / max(peak, 1e-4);',
    '    float cover = 1.0 - exp(-peak * 2.4);',
    '    vec3 ink = hue * mix(0.92, 0.72, cover);',
    '    float core = clamp(scene.a * 0.7, 0.0, 1.0) * cover;',
    '    vec3 tint = mix(vec3(1.0), hue, 0.22);',
    '    fragColor = vec4(tint * core + ink * cover * (1.0 - core), core + cover * (1.0 - core));',
    '    return;',
    '  }',
    '  light += vec3(max(peak - 1.8, 0.0) * 0.25);',
    '  vec3 shown = soften(light);',
    '  fragColor = vec4(shown, max(shown.r, max(shown.g, shown.b)));',
    '}'
  ].join('\n');

  /* ───────────────────────── 每个魔法自己的晶球参数（db.magicFx.perSpell[id].ball） ───────────────────────── */
  function presetBase(id) { return BALL_PRESETS[id] || BALL_PRESETS.plasma; }
  function defaultPresetId(spell) { return (spell && SPELL_PRESET[spell.id]) || 'plasma'; }

  function baseConfig(spell) {
    var pid = defaultPresetId(spell), p = presetBase(pid);
    return {
      v: BALL_VERSION,
      preset: pid,
      followSpellColor: true,
      color: (spell && spell.color) || DEFAULT_COLOR,
      size: 0.7,
      strands: p.strands, crackle: p.crackle, flares: p.flares, glow: p.glow, sparks: p.sparks,
      particleCount: Math.min(p.particleCount, DEFAULT_PARTICLES),
      fill: p.fill, motion: p.motion, particleShape: p.particleShape,
      depth: p.depth, sway: p.sway, twinkle: p.twinkle, haze: p.haze,
      speed: 1, dustSpeed: p.dustSpeed, hoverStrength: 0.7
    };
  }
  function storedBall(spell) {
    try {
      var id = spell && spell.id;
      if (id && typeof db !== 'undefined' && db && db.magicFx && db.magicFx.perSpell) {
        var e = db.magicFx.perSpell[String(id)];
        if (e && typeof e === 'object' && e.ball && typeof e.ball === 'object') {
          if (e.ball.v !== BALL_VERSION && Number(e.ball.particleCount) > 1000) {
            e.ball = Object.assign({}, e.ball, { v: BALL_VERSION, particleCount: DEFAULT_PARTICLES });
          }
          return e.ball;
        }
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  function spellConfig(spell) {
    var out = baseConfig(spell), ov = storedBall(spell), k;
    if (ov) for (k in ov) { if (Object.prototype.hasOwnProperty.call(ov, k) && ov[k] !== undefined) out[k] = ov[k]; }
    return out;
  }
  function setSpell(spell, patch) {
    if (!spell || !spell.id) return spellConfig(spell);
    var cfg = spellConfig(spell), k;
    cfg.v = BALL_VERSION;
    if (patch) for (k in patch) { if (Object.prototype.hasOwnProperty.call(patch, k)) cfg[k] = patch[k]; }
    try {
      if (typeof db !== 'undefined' && db) {
        if (!db.magicFx || typeof db.magicFx !== 'object') db.magicFx = {};
        if (!db.magicFx.perSpell || typeof db.magicFx.perSpell !== 'object') db.magicFx.perSpell = {};
        var id = String(spell.id);
        var entry = (db.magicFx.perSpell[id] && typeof db.magicFx.perSpell[id] === 'object') ? db.magicFx.perSpell[id] : {};
        entry.ball = cfg;
        db.magicFx.perSpell[id] = entry;
        if (typeof saveData === 'function') saveData();
      }
    } catch (e) { /* ignore */ }
    return cfg;
  }
  function resetSpell(spell) {
    try {
      var id = spell && spell.id;
      if (id && typeof db !== 'undefined' && db && db.magicFx && db.magicFx.perSpell) {
        var entry = db.magicFx.perSpell[String(id)];
        if (entry && typeof entry === 'object') {
          delete entry.ball;
          if (!Object.keys(entry).length) delete db.magicFx.perSpell[String(id)];
          if (typeof saveData === 'function') saveData();
        }
      }
    } catch (e) { /* ignore */ }
    return spellConfig(spell);
  }
  /* 某个魔法选魔法时实际用的晶球参数（含颜色解析：跟随魔法 or 自选） */
  function resolveFor(spell) {
    var cfg = spellConfig(spell);
    var spColor = (spell && spell.color) || cfg.color || DEFAULT_COLOR;
    return {
      preset: cfg.preset,
      color: (cfg.followSpellColor === false) ? (cfg.color || DEFAULT_COLOR) : spColor,
      size: cfg.size, strands: cfg.strands, crackle: cfg.crackle, flares: cfg.flares, glow: cfg.glow, sparks: cfg.sparks,
      particleCount: cfg.particleCount, fill: cfg.fill, motion: cfg.motion, particleShape: cfg.particleShape,
      depth: cfg.depth, sway: cfg.sway, twinkle: cfg.twinkle, haze: cfg.haze,
      speed: cfg.speed, dustSpeed: cfg.dustSpeed,
      shape: (SPELL_SHAPE[spell && spell.id] !== undefined ? SPELL_SHAPE[spell.id] : 13),
      interactive: true, hoverStrength: cfg.hoverStrength, intro: true, theme: 'dark'
    };
  }

  /* ───────────────────────── WebGL2 渲染（raw port，不依赖 ogl） ───────────────────────── */
  function create(container, options) {
    var handle = { canvas: null, fallbackEl: null, setOptions: function () { }, wake: function () { }, destroy: function () { } };
    if (!container) return handle;

    var canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    var gl = null;
    try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: false }); } catch (e) { gl = null; }

    var opts = options || {};
    var cur = normalizeOpts(opts);

    /* WebGL2 不可用：画一个静态的发光圆球兜底 */
    if (!gl) {
      var fb = document.createElement('div');
      fb.style.cssText = 'position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); border-radius:50%; pointer-events:none;';
      container.appendChild(fb);
      handle.fallbackEl = fb;
      var applyFallback = function (c) {
        var sz = Math.round((c.size || 0.7) * Math.min(container.clientWidth || 120, container.clientHeight || 120));
        fb.style.width = sz + 'px'; fb.style.height = sz + 'px';
        var rgb = parseColor(c.color || DEFAULT_COLOR, [0.55, 0.3, 1]);
        var s = rgb.map(function (x) { return Math.round(x * 255); }).join(',');
        fb.style.background = 'radial-gradient(circle at 38% 32%, rgba(255,255,255,.85), rgba(' + s + ',.95) 42%, rgba(' + s + ',.35) 72%, rgba(0,0,0,0) 80%)';
        fb.style.boxShadow = '0 0 26px 6px rgba(' + s + ',.45)';
      };
      applyFallback(cur);
      handle.setOptions = function (o) { cur = normalizeOpts(Object.assign({}, opts, o || {})); applyFallback(cur); };
      handle.destroy = function () { if (fb.parentNode) fb.parentNode.removeChild(fb); };
      return handle;
    }

    canvas.style.cssText = 'display:block; position:absolute; left:0; top:0; width:100%; height:100%; pointer-events:none;';
    container.appendChild(canvas);
    handle.canvas = canvas;

    var fullFloat = !!gl.getExtension('EXT_color_buffer_float');
    var halfFloat = fullFloat || !!gl.getExtension('EXT_color_buffer_half_float');
    var encode = halfFloat ? 1 : 0.25;

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        var log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('crystal_ball shader: ' + log);
      }
      return sh;
    }
    function makeProgram(vsSrc, fsSrc) {
      var p = gl.createProgram();
      var vs = compile(gl.VERTEX_SHADER, vsSrc), fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
      gl.deleteShader(vs); gl.deleteShader(fs);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('crystal_ball link: ' + gl.getProgramInfoLog(p));
      return { p: p, _l: {}, _a: {} };
    }
    function loc(pr, name) {
      if (pr._l[name] === undefined) pr._l[name] = gl.getUniformLocation(pr.p, name);
      return pr._l[name];
    }
    function att(pr, name) {
      if (pr._a[name] === undefined) pr._a[name] = gl.getAttribLocation(pr.p, name);
      return pr._a[name];
    }

    /* 全屏三角形 */
    var triPos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, triPos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var triUv = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, triUv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
    var indexBuf = null;

    function bindTri(pr) {
      var lp = att(pr, 'position');
      if (lp >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, triPos); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0); }
      var lu = att(pr, 'uv');
      if (lu >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, triUv); gl.enableVertexAttribArray(lu); gl.vertexAttribPointer(lu, 2, gl.FLOAT, false, 0, 0); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function makeTexture(internalFormat, type, filter) {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function makeTarget(w, h, count, type, internalFormat) {
      var texs = [], i;
      for (i = 0; i < count; i++) {
        var t = makeTexture(internalFormat, type, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
        texs.push(t);
      }
      var fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      for (i = 0; i < count; i++) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texs[i], 0);
      if (count > 1) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo: fbo, texs: texs, w: w, h: h, count: count, type: type, internalFormat: internalFormat };
    }
    function sizeTarget(t, w, h) {
      if (t.w === w && t.h === h) return;
      t.w = w; t.h = h;
      for (var i = 0; i < t.texs.length; i++) {
        gl.bindTexture(gl.TEXTURE_2D, t.texs[i]);
        gl.texImage2D(gl.TEXTURE_2D, 0, t.internalFormat, w, h, 0, gl.RGBA, t.type, null);
      }
    }
    function disposeTarget(t) {
      if (!t) return;
      t.texs.forEach(function (x) { gl.deleteTexture(x); });
      gl.deleteFramebuffer(t.fbo);
    }
    function dataTexture(data, rows) {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, STATE_WIDTH, rows, 0, gl.RGBA, gl.FLOAT, data);
      return t;
    }
    var blankTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, blankTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    function bindTex(unit, tex, samplerLoc, prog) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (samplerLoc) gl.uniform1i(samplerLoc, unit);
    }

    var strandData = buildStrands();
    var sceneTarget = makeTarget(1, 1, 1, halfFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, halfFloat ? gl.RGBA16F : gl.RGBA);
    var arcData = new Float32Array(MAX_ARCS * 4);

    var progField, progDust, progStir = null, progComposite;
    try {
      progField = makeProgram(passVertex, fieldFragment);
      progDust = makeProgram(dustVertex, dustFragment);
      if (halfFloat) progStir = makeProgram(passVertex, stirFragment);
      progComposite = makeProgram(passVertex, compositeFragment);
    } catch (err) {
      /* 着色器编译失败：退回静态圆球 */
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      var fb2 = document.createElement('div');
      fb2.style.cssText = 'position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); border-radius:50%; pointer-events:none; width:90px; height:90px; background:radial-gradient(circle at 38% 32%, #fff, ' + (cur.color || DEFAULT_COLOR) + ' 45%, transparent 78%);';
      container.appendChild(fb2);
      handle.fallbackEl = fb2; handle.canvas = null;
      handle.destroy = function () { if (fb2.parentNode) fb2.parentNode.removeChild(fb2); };
      return handle;
    }

    var dust = null;
    function disposeDust() {
      if (!dust) return;
      if (dust.geom) gl.deleteBuffer(dust.geom);
      gl.deleteTexture(dust.home); gl.deleteTexture(dust.seed);
      disposeTarget(dust.read); disposeTarget(dust.write);
      dust = null;
    }
    function resetStir() {
      if (!progStir || !dust || !dust.read || !dust.write) return;
      gl.useProgram(progStir.p);
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, blankTex);
      bindTex(0, blankTex, loc(progStir, 'tHome'));
      bindTex(1, blankTex, loc(progStir, 'tSeed'));
      bindTex(2, blankTex, loc(progStir, 'tOffset'));
      bindTex(3, blankTex, loc(progStir, 'tVelocity'));
      gl.uniform1f(loc(progStir, 'uReset'), 1);
      gl.uniform1f(loc(progStir, 'uDt'), 0.016);
      gl.uniform4f(loc(progStir, 'uBrush'), 0, 0, 0, 0);
      gl.uniform1f(loc(progStir, 'uBrushPower'), 0);
      gl.uniform4f(loc(progStir, 'uKick'), 0, 0, 0, 0);
      gl.uniform1f(loc(progStir, 'uDustTime'), 0);
      gl.uniform2f(loc(progStir, 'uTurn'), 0, 0);
      gl.uniform1f(loc(progStir, 'uMotion'), 0);
      gl.uniform1f(loc(progStir, 'uFill'), 0.5);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dust.read.fbo); gl.viewport(0, 0, dust.read.w, dust.read.h); bindTri(progStir);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dust.write.fbo); gl.viewport(0, 0, dust.write.w, dust.write.h); bindTri(progStir);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.uniform1f(loc(progStir, 'uReset'), 0);
    }
    function rebuildDust(requested, shape) {
      var total = clamp(Math.round(requested / 100) * 100, 0, MAX_PARTICLES);
      shape = Number(shape) || 0;
      if (dust && dust.requested === total && dust.shape === shape) return;
      disposeDust();
      if (!total) { dust = null; return; }
      var data = buildDust(total, shape);
      var indices = new Float32Array(data.count);
      for (var i = 0; i < data.count; i++) indices[i] = i;
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      dust = {
        requested: total, shape: shape, rows: data.rows, count: data.count,
        home: dataTexture(data.home, data.rows), seed: dataTexture(data.seed, data.rows),
        geom: buf,
        read: progStir ? makeTarget(STATE_WIDTH, data.rows, 2, fullFloat ? gl.FLOAT : gl.HALF_FLOAT, fullFloat ? gl.RGBA32F : gl.RGBA16F) : null,
        write: progStir ? makeTarget(STATE_WIDTH, data.rows, 2, fullFloat ? gl.FLOAT : gl.HALF_FLOAT, fullFloat ? gl.RGBA32F : gl.RGBA16F) : null
      };
      resetStir();
      stirring = 0;
    }

    var reducedMotion = false;
    try { reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { /* ignore */ }
    var random = seeded(913);

    var width = 1, height = 1, dpr = 1, raf = 0, last = 0;
    var rimTime = 0, dustTime = 0, swayClock = 0, introClock = 0;
    var visible = true, alive = true, started = false;
    var surge = 0, stirring = 0, stirEnergy = 0, kick = null, nextArc = 0.3;
    var arcs = [];
    var pointer = { x: 0, y: 0, inside: false, fresh: true };
    var heat = { angle: 0, velocity: 0, power: 0, near: 0 };
    var brush = { x: 0, y: 0, vx: 0, vy: 0 };
    var look = { x: 0, y: 0, vx: 0, vy: 0 };
    var resizePending = false;

    function applyResize() {
      width = Math.max(1, container.clientWidth);
      height = Math.max(1, container.clientHeight);
      var maxDpr = cur.maxDpr || 1.5;
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr, Math.sqrt(PIXEL_BUDGET / (width * height)));
      var pw = Math.max(1, Math.round(width * dpr)), ph = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      sizeTarget(sceneTarget, pw, ph);
    }
    function resize() { resizePending = true; start(); }

    function spawnArc(angle, strength) {
      if (arcs.length >= MAX_ARCS) return;
      arcs.push({ start: angle, span: (0.05 + random() * 0.07) * (random() < 0.5 ? -1 : 1), curl: 0.02 + random() * 0.04, life: 0, duration: 0.2 + random() * 0.2, drift: (random() - 0.5) * 0.3, strength: strength });
    }

    function frame(now) {
      raf = 0;
      if (resizePending) { resizePending = false; applyResize(); }
      if (!alive) return;
      var s = cur;
      var dt = Math.min(0.05, Math.max(1 / 240, (now - last) / 1000));
      last = now;

      var moving = !s.paused && !reducedMotion;
      introClock = s.intro && !reducedMotion ? Math.min(1, introClock + dt / INTRO_SECONDS) : 1;
      var presence = easeOut(smooth(0, 0.42, introClock));
      var unfold = easeOut(smooth(0, 0.32, introClock));
      var charge = Math.sin(Math.PI * smooth(0.22, 0.78, introClock)) * 0.35;
      var radius = Math.max(8, (clamp(s.size, 0.1, 1.5) * Math.min(width, height)) / 2);

      var strength = s.interactive && !reducedMotion ? clamp(s.hoverStrength, 0, 1) : 0;
      var px = pointer.x - width / 2;
      var py = height / 2 - pointer.y;
      var reach = Math.hypot(px, py);
      var target = pointer.inside ? strength : 0;
      if (heat.power < 0.02) { heat.angle = Math.atan2(py, px); heat.velocity = 0; }
      var turn = wrapAngle(Math.atan2(py, px) - heat.angle);
      heat.velocity += (120 * turn - 19 * heat.velocity) * dt;
      heat.angle = wrapAngle(heat.angle + heat.velocity * dt);
      heat.power += (target - heat.power) * (1 - Math.exp(-dt / (target > heat.power ? 0.3 : 0.55)));
      var nearTarget = Math.exp(-Math.pow((reach - radius) / (radius * 0.45), 2));
      heat.near += (nearTarget - heat.near) * (1 - Math.exp(-dt / 0.15));
      surge *= Math.exp(-dt / 0.7);

      var bx = px / radius;
      var by = py / radius;
      if (Math.hypot(bx - brush.x, by - brush.y) > 0.6) pointer.fresh = true;
      if (pointer.fresh) { brush.x = bx; brush.y = by; brush.vx = 0; brush.vy = 0; pointer.fresh = false; }
      var follow = 1 - Math.exp(-dt / 0.05);
      brush.vx += ((bx - brush.x) / dt - brush.vx) * follow;
      brush.vy += ((by - brush.y) / dt - brush.vy) * follow;
      brush.x = bx; brush.y = by;
      var brushSpeed = Math.hypot(brush.vx, brush.vy);
      var cap = brushSpeed > 4 ? 4 / brushSpeed : 1;
      var inBall = Math.exp(-Math.max(0, Math.hypot(bx, by) - 1) * 6);
      var brushPower = pointer.inside ? strength * inBall * presence : 0;
      stirEnergy = stirEnergy * Math.exp(-dt / 1.2) + brushPower * Math.min(brushSpeed, 4) * dt;

      if (moving) {
        var pace = 1 + surge * 0.6 + heat.power * heat.near * 0.3;
        var step = dt * Math.max(0, s.speed) * 2 * pace;
        rimTime += step;
        dustTime += dt * Math.max(0, s.dustSpeed) * (1 + surge * 0.4);
        swayClock += dt * Math.max(0, s.dustSpeed);
        var crackleNow = clamp(s.crackle + surge * 0.5, 0, 1.5);
        if (s.sparks > 0.01 && introClock > 0.55) {
          nextArc -= step * s.sparks * 2 * (0.6 + crackleNow * 0.6);
          if (nextArc <= 0) {
            var local = heat.power * heat.near;
            var angle = random() < local * 0.7 ? heat.angle + (random() - 0.5) * 0.8 : random() < 0.7 ? Math.PI / 2 + (random() - 0.5) * 1.5 : random() * Math.PI * 2;
            spawnArc(angle, 0.8 + local * 0.6 + surge * 0.4);
            nextArc = 0.15 + random() * 0.6;
          }
        }
        for (var ai = arcs.length - 1; ai >= 0; ai--) {
          var arc = arcs[ai];
          arc.life += step;
          arc.start += arc.drift * step;
          if (arc.life >= arc.duration) arcs.splice(ai, 1);
        }
      } else {
        arcs.length = 0;
      }
      for (var a = 0; a < MAX_ARCS; a++) {
        var ar = arcs[a];
        arcData[a * 4] = ar ? ar.start : 0;
        arcData[a * 4 + 1] = ar ? ar.span : 0;
        arcData[a * 4 + 2] = ar ? ar.curl : 0;
        arcData[a * 4 + 3] = ar ? Math.sin((Math.PI * ar.life) / ar.duration) * ar.strength : 0;
      }

      rebuildDust(s.particleCount, s.shape);
      var palette = s.palette;

      /* ── 1. 只画粒子：不画球框/圆弧/光晕（只要晶球里面那种发光尘埃粒子）── */
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTarget.fbo);
      gl.viewport(0, 0, sceneTarget.w, sceneTarget.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);

      /* ── 2. 粒子被手指拨动的物理（stir：两路 MRT，ping-pong）── */
      var gaze = pointer.inside ? strength * presence : 0;
      var lookX = clamp(bx, -1.6, 1.6) * gaze;
      var lookY = clamp(by, -1.6, 1.6) * gaze;
      look.vx += (40 * (lookX - look.x) - 11 * look.vx) * dt;
      look.vy += (40 * (lookY - look.y) - 11 * look.vy) * dt;
      look.x += look.vx * dt;
      look.y += look.vy * dt;
      var swing = clamp(s.sway, 0, 1);
      var turnX = swing * 0.42 * Math.sin(swayClock * 0.23) + look.x * 0.3;
      var turnY = swing * 0.12 * Math.sin(swayClock * 0.17 + 1.3) - look.y * 0.16;
      var motionIdx = MOTIONS[s.motion]; if (motionIdx === undefined) motionIdx = 0;

      var layer = dust;
      if (layer && progStir && (stirEnergy > 0.002 || kick)) stirring = SETTLE_SECONDS;
      var stirred = false;
      if (layer && layer.read && layer.write && progStir && stirring > 0) {
        gl.useProgram(progStir.p);
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.write.fbo);
        gl.viewport(0, 0, layer.write.w, layer.write.h);
        bindTex(0, layer.home, loc(progStir, 'tHome'));
        bindTex(1, layer.seed, loc(progStir, 'tSeed'));
        bindTex(2, layer.read.texs[0], loc(progStir, 'tOffset'));
        bindTex(3, layer.read.texs[1], loc(progStir, 'tVelocity'));
        gl.uniform1f(loc(progStir, 'uDt'), Math.min(dt, 1 / 30));
        gl.uniform4f(loc(progStir, 'uBrush'), brush.x, brush.y, brush.vx * cap, brush.vy * cap);
        gl.uniform1f(loc(progStir, 'uBrushPower'), brushPower);
        if (kick) gl.uniform4f(loc(progStir, 'uKick'), kick.x, kick.y, kick.strength, 0); else gl.uniform4f(loc(progStir, 'uKick'), 0, 0, 0, 0);
        gl.uniform1f(loc(progStir, 'uReset'), 0);
        gl.uniform1f(loc(progStir, 'uDustTime'), dustTime);
        gl.uniform2f(loc(progStir, 'uTurn'), turnX, turnY);
        gl.uniform1f(loc(progStir, 'uMotion'), motionIdx);
        gl.uniform1f(loc(progStir, 'uFill'), clamp(s.fill, 0, 1));
        bindTri(progStir);
        var swap = layer.read; layer.read = layer.write; layer.write = swap;
        stirring -= dt;
        stirred = stirring > 0;
        if (!stirred) { stirring = 0; resetStir(); }
      }
      kick = null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTarget.fbo);
      gl.viewport(0, 0, sceneTarget.w, sceneTarget.h);

      /* ── 3. 尘埃粒子（points）── */
      if (dust) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(progDust.p);
        var di = att(progDust, 'aIndex');
        gl.bindBuffer(gl.ARRAY_BUFFER, dust.geom);
        gl.enableVertexAttribArray(di);
        gl.vertexAttribPointer(di, 1, gl.FLOAT, false, 0, 0);
        bindTex(0, dust.home, loc(progDust, 'tHome'));
        bindTex(1, dust.seed, loc(progDust, 'tSeed'));
        bindTex(2, stirred && layer.read ? layer.read.texs[0] : blankTex, loc(progDust, 'tOffset'));
        gl.uniform1f(loc(progDust, 'uStirred'), stirred ? 1 : 0);
        gl.uniform1f(loc(progDust, 'uDustTime'), dustTime);
        gl.uniform2f(loc(progDust, 'uTurn'), turnX, turnY);
        gl.uniform1f(loc(progDust, 'uMotion'), motionIdx);
        gl.uniform1f(loc(progDust, 'uFill'), clamp(s.fill, 0, 1));
        gl.uniform2f(loc(progDust, 'uCenter'), width / 2, height / 2);
        gl.uniform2f(loc(progDust, 'uViewport'), width, height);
        gl.uniform1f(loc(progDust, 'uRadius'), radius);
        gl.uniform1f(loc(progDust, 'uDpr'), dpr);
        gl.uniform1f(loc(progDust, 'uDepth'), clamp(s.depth, 0, 1));
        gl.uniform1f(loc(progDust, 'uTwinkle'), clamp(s.twinkle, 0, 1));
        gl.uniform1f(loc(progDust, 'uPointScale'), Math.max(1, radius / 491));
        gl.uniform1f(loc(progDust, 'uReveal'), smooth(0.18, 1, introClock));
        gl.uniform1f(loc(progDust, 'uEncode'), encode);
        var tones = new Float32Array(15);
        for (var ti = 0; ti < 5; ti++) { tones[ti * 3] = palette.tones[ti][0]; tones[ti * 3 + 1] = palette.tones[ti][1]; tones[ti * 3 + 2] = palette.tones[ti][2]; }
        gl.uniform3fv(loc(progDust, 'uTones[0]'), tones);
        gl.uniform3fv(loc(progDust, 'uRimTone'), palette.rim);
        gl.uniform1f(loc(progDust, 'uShape'), SHAPES[s.particleShape] === undefined ? 0 : SHAPES[s.particleShape]);
        gl.drawArrays(gl.POINTS, 0, dust.count);
      }

      /* ── 4. 合成到屏幕（深色发光：soften + 辉光）── */
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      gl.useProgram(progComposite.p);
      bindTex(0, sceneTarget.texs[0], loc(progComposite, 'tScene'));
      gl.uniform1f(loc(progComposite, 'uLight'), 0);
      gl.uniform1f(loc(progComposite, 'uDecode'), 1 / encode);
      bindTri(progComposite);

      var settling = Math.abs(target - heat.power) > 0.002 || surge > 0.002 || stirring > 0 || Math.abs(heat.velocity) > 0.01 || Math.hypot(look.vx, look.vy, look.x - lookX, look.y - lookY) > 0.001;
      if (visible && (moving || introClock < 1 || settling)) raf = requestAnimationFrame(frame);
    }

    function start() {
      if (raf || !visible || !alive) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function locate(e) {
      var rect = container.getBoundingClientRect();
      var x = e.clientX - rect.left;
      var y = e.clientY - rect.top;
      return { x: x, y: y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
    }
    function onPointerMove(e) {
      var spot = locate(e);
      if (spot.inside && !pointer.inside) pointer.fresh = true;
      pointer.x = spot.x; pointer.y = spot.y; pointer.inside = spot.inside;
      if (spot.inside) start();
    }
    function onPointerDown(e) {
      var s = cur;
      var spot = locate(e);
      if (!s || !s.interactive || reducedMotion || !spot.inside) return;
      if (!pointer.inside) pointer.fresh = true;
      pointer.x = spot.x; pointer.y = spot.y; pointer.inside = true;
      var radius = Math.max(8, (clamp(s.size, 0.1, 1.5) * Math.min(width, height)) / 2);
      var kx = (spot.x - width / 2) / radius;
      var ky = (height / 2 - spot.y) / radius;
      var distance = Math.hypot(kx, ky);
      if (distance > 1.3) return;
      var strength = clamp(s.hoverStrength, 0, 1);
      kick = { x: kx, y: ky, strength: strength * 1.2 };
      surge = Math.max(surge, strength);
      var angle = Math.atan2(ky, kx);
      spawnArc(angle + (random() - 0.5) * 0.5, 1.3);
      spawnArc(angle + Math.PI + (random() - 0.5) * 1.2, 1.1);
      start();
    }
    function onPointerLeave() { pointer.inside = false; start(); }
    function onPointerOut(e) { if (!e.relatedTarget) onPointerLeave(); }
    function onPointerUp(e) { if (e.pointerType === 'touch') onPointerLeave(); }
    function onVisibility() { if (!document.hidden) start(); }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerout', onPointerOut, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('blur', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);

    var resizeObserver = null;
    try { resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container); } catch (e) { /* ignore */ }
    var intersectionObserver = null;
    try {
      intersectionObserver = new IntersectionObserver(function (entries) {
        var entry = entries[0];
        visible = entry.isIntersecting;
        start();
      });
      intersectionObserver.observe(container);
    } catch (e) { /* ignore */ }

    /* 首次：先按 CSS 尺寸同步一次，再叫醒循环（避免出现宽高 1px 的首帧） */
    applyResize();
    started = true;
    start();

    handle.setOptions = function (o) {
      cur = normalizeOpts(Object.assign({}, cur.raw || {}, o || {}));
      /* 结构变了（尺寸/颜色）→ 下一帧重算 */
      resizePending = true;
      start();
    };
    handle.wake = start;
    handle.destroy = function () {
      alive = false; visible = false;
      cancelAnimationFrame(raf); raf = 0;
      if (resizeObserver) resizeObserver.disconnect();
      if (intersectionObserver) intersectionObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerout', onPointerOut);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('blur', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      disposeDust();
      disposeTarget(sceneTarget);
      try { gl.getExtension('WEBGL_lose_context') && gl.getExtension('WEBGL_lose_context').loseContext(); } catch (e) { /* ignore */ }
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    };
    return handle;
  }

  function normalizeOpts(o) {
    var base = BALL_PRESETS[o.preset] || BALL_PRESETS.plasma;
    function pick(v, k) { return (v === undefined || v === null) ? base[k] : v; }
    var out = {
      preset: o.preset || 'plasma',
      color: o.color || base.color || DEFAULT_COLOR,
      size: o.size === undefined ? 0.7 : Number(o.size),
      strands: Number(pick(o.strands, 'strands')),
      crackle: Number(pick(o.crackle, 'crackle')),
      flares: Number(pick(o.flares, 'flares')),
      glow: Number(pick(o.glow, 'glow')),
      sparks: Number(pick(o.sparks, 'sparks')),
      particleCount: Number(pick(o.particleCount, 'particleCount')),
      fill: Number(pick(o.fill, 'fill')),
      motion: pick(o.motion, 'motion'),
      particleShape: pick(o.particleShape, 'particleShape'),
      depth: Number(pick(o.depth, 'depth')),
      sway: Number(pick(o.sway, 'sway')),
      twinkle: Number(pick(o.twinkle, 'twinkle')),
      haze: Number(pick(o.haze, 'haze')),
      speed: o.speed === undefined ? 1 : Number(o.speed),
      dustSpeed: Number(pick(o.dustSpeed, 'dustSpeed')),
      interactive: o.interactive !== false,
      hoverStrength: o.hoverStrength === undefined ? 0.7 : Number(o.hoverStrength),
      intro: o.intro !== false,
      paused: !!o.paused,
      maxDpr: o.maxDpr || 1.5,
      shape: o.shape === undefined ? 0 : Number(o.shape)
    };
    out.raw = o;
    out.palette = buildPalette(parseColor(out.color, [0.95, 0.36, 0.82]));
    return out;
  }

  window.CrystalBall = {
    PRESETS: BALL_PRESETS,
    PRESET_LIST: PRESET_LIST,
    spellConfig: spellConfig,
    setSpell: setSpell,
    resetSpell: resetSpell,
    resolveFor: resolveFor,
    create: create
  };
})();