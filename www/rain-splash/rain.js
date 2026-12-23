(function () {
  'use strict';

  const CONFIG_KEY = 'mie_splash_config_v1';
  const MAX_WATER_PIXELS = 620000;
  const root = document.getElementById('rain-splash');
  const canvas = document.getElementById('rain-canvas');
  if (!root || !canvas) return;

  const enterSplash = () => window.dispatchEvent(new CustomEvent('rain:enter'));
  const failedSplash = () => window.dispatchEvent(new CustomEvent('rain:failed'));

  // 雨滴参数对齐 KiraKiraAyu/RainEffect（其核心来自 codrops/RainEffect）
  const DROP_OPTIONS = {
    minR: 20,
    maxR: 50,
    maxDrops: 900,
    rainChance: 0.35,
    rainLimit: 6,
    dropletsRate: 50,
    dropletsSize: [3, 5.5],
    dropletsCleaningRadiusMultiplier: 0.28,
    raining: true,
    globalTimeScale: 1,
    trailRate: 1,
    autoShrink: true,
    spawnArea: [-0.1, 0.95],
    trailScaleRange: [0.25, 0.35],
    collisionRadius: 0.45,
    collisionRadiusIncrease: 0.0002,
    dropFallMultiplier: 1,
    collisionBoostMultiplier: 0.05,
    collisionBoost: 1
  };

  function readConfig() {
    try {
      return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image load failed'));
      img.src = src;
    });
  }

  function makeFallbackBackdrop() {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 960;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, '#6f8b98');
    grad.addColorStop(0.45, '#9db4bd');
    grad.addColorStop(1, '#415663');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);
    return c;
  }

  async function loadBackdrop() {
    const cfg = readConfig();
    const sources = [];
    if (typeof cfg.bg === 'string' && /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,/i.test(cfg.bg)) {
      sources.push(cfg.bg);
    }
    if (typeof window.RainSplashDefaultBg === 'string' && sources.indexOf(window.RainSplashDefaultBg) === -1) {
      sources.push(window.RainSplashDefaultBg);
    }
    for (const src of sources) {
      try {
        const el = await loadImage(src);
        return { el: el, w: Math.max(1, el.naturalWidth || el.width || 1), h: Math.max(1, el.naturalHeight || el.height || 1) };
      } catch (e) { /* 尝试下一张 */ }
    }
    const fb = makeFallbackBackdrop();
    return { el: fb, w: fb.width, h: fb.height };
  }

  // ---------- 低分辨率雨景纹理（与原仓库 generate-background-textures.ts 对齐） ----------
  function boxBlurRgb(data, w, h, radius) {
    const r = Math.max(1, Math.round(radius));
    const tmp = new Uint8ClampedArray(data.length);
    const win = r * 2 + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          const xx = Math.min(w - 1, Math.max(0, k));
          sum += data[(row + xx) * 4 + c];
        }
        for (let x = 0; x < w; x++) {
          tmp[(row + x) * 4 + c] = Math.round(sum / win);
          const outX = Math.min(w - 1, Math.max(0, x - r));
          const inX = Math.min(w - 1, Math.max(0, x + r + 1));
          sum += data[(row + inX) * 4 + c] - data[(row + outX) * 4 + c];
        }
      }
      for (let x = 0; x < w; x++) tmp[(row + x) * 4 + 3] = 255;
    }
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          const yy = Math.min(h - 1, Math.max(0, k));
          sum += tmp[(yy * w + x) * 4 + c];
        }
        for (let y = 0; y < h; y++) {
          data[(y * w + x) * 4 + c] = Math.round(sum / win);
          const outY = Math.min(h - 1, Math.max(0, y - r));
          const inY = Math.min(h - 1, Math.max(0, y + r + 1));
          sum += tmp[(inY * w + x) * 4 + c] - tmp[(outY * w + x) * 4 + c];
        }
      }
      for (let y = 0; y < h; y++) data[(y * w + x) * 4 + 3] = 255;
    }
  }

  function makeGradedTexture(source, targetW, targetH, blurRadius) {
    const c = document.createElement('canvas');
    c.width = targetW;
    c.height = targetH;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

    const sw = source.w;
    const sh = source.h;
    const scale = Math.max(targetW / sw, targetH / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(source.el, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);

    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    const data = imageData.data;
    if (blurRadius > 0) boxBlurRgb(data, targetW, targetH, blurRadius);

    const brightness = 1.2;
    const saturation = 0.8;
    const tintR = 212 / 255;
    const tintG = 234 / 255;
    const tintB = 240 / 255;
    const tintOpacity = 0.12;

    for (let i = 0; i < data.length; i += 4) {
      let r = (data[i] / 255) * brightness;
      let g = (data[i + 1] / 255) * brightness;
      let b = (data[i + 2] / 255) * brightness;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * saturation;
      g = luma + (g - luma) * saturation;
      b = luma + (b - luma) * saturation;
      r = r * (1 - tintOpacity) + tintR * tintOpacity;
      g = g * (1 - tintOpacity) + tintG * tintOpacity;
      b = b * (1 - tintOpacity) + tintB * tintOpacity;
      data[i] = Math.max(0, Math.min(255, Math.round(r * 255)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
      data[i + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
    return c;
  }

  // ---------- 运行状态 ----------
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  let glW = 1;
  let glH = 1;
  let waterScale = 1;
  let waterW = 1;
  let waterH = 1;
  let waterCanvas = null;
  let waterCtx = null;
  let dropletsCanvas = null;
  let dropletsCtx = null;
  let clearDropletsGfx = null;
  let dropsGfx = [];
  let drops = [];
  let dropletsCounter = 0;
  let dropAlphaImg = null;
  let dropColorImg = null;
  let glRenderer = null;
  let raf = 0;
  let lastRender = 0;
  let parallaxX = 0;
  let parallaxY = 0;
  let targetParallaxX = 0;
  let targetParallaxY = 0;
  let entered = false;
  let startedAt = performance.now();

  function computeSizes() {
    cssW = Math.max(1, window.innerWidth || 390);
    cssH = Math.max(1, window.innerHeight || 844);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    glW = Math.max(1, Math.round(cssW * dpr));
    glH = Math.max(1, Math.round(cssH * dpr));

    waterScale = Math.min(1.5, dpr || 1);
    while (cssW * cssH * waterScale * waterScale > MAX_WATER_PIXELS && waterScale > 0.55) {
      waterScale *= 0.92;
    }
    waterW = Math.max(1, Math.round(cssW * waterScale));
    waterH = Math.max(1, Math.round(cssH * waterScale));
  }

  function getAreaMultiplier() {
    const area = (waterW * waterH) / waterScale;
    return Math.sqrt(area / (1024 * 768));
  }

  function createDropsGfx() {
    const size = 64;
    const dropBuffer = document.createElement('canvas');
    dropBuffer.width = size;
    dropBuffer.height = size;
    const dbx = dropBuffer.getContext('2d');
    dropsGfx = [];

    for (let i = 0; i < 255; i++) {
      const drop = document.createElement('canvas');
      drop.width = size;
      drop.height = size;
      const ctx = drop.getContext('2d');

      dbx.clearRect(0, 0, size, size);
      dbx.globalCompositeOperation = 'source-over';
      dbx.drawImage(dropColorImg, 0, 0, size, size);
      dbx.globalCompositeOperation = 'screen';
      dbx.fillStyle = 'rgba(0,0,' + i + ',1)';
      dbx.fillRect(0, 0, size, size);

      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(dropAlphaImg, 0, 0, size, size);
      ctx.globalCompositeOperation = 'source-in';
      ctx.drawImage(dropBuffer, 0, 0, size, size);
      dropsGfx.push(drop);
    }

    clearDropletsGfx = document.createElement('canvas');
    clearDropletsGfx.width = 128;
    clearDropletsGfx.height = 128;
    const cc = clearDropletsGfx.getContext('2d');
    cc.fillStyle = '#000';
    cc.beginPath();
    cc.arc(64, 64, 64, 0, Math.PI * 2);
    cc.fill();
  }

  function createDrop(extra) {
    const areaMultiplier = getAreaMultiplier();
    if (drops.length >= DROP_OPTIONS.maxDrops * areaMultiplier) return null;
    return Object.assign({
      x: 0,
      y: 0,
      r: 0,
      spreadX: 0,
      spreadY: 0,
      momentum: 0,
      momentumX: 0,
      lastSpawn: 0,
      nextSpawn: 0,
      parent: null,
      isNew: true,
      killed: false,
      shrink: 0
    }, extra);
  }

  function drawDrop(ctx, drop, scale) {
    if (!dropsGfx.length) return;
    const deltaR = DROP_OPTIONS.maxR - DROP_OPTIONS.minR;
    let d = Math.max(0, Math.min(1, ((drop.r - DROP_OPTIONS.minR) / deltaR) * 0.9));
    d *= 1 / ((drop.spreadX + drop.spreadY) * 0.5 + 1);
    const idx = Math.floor(d * (dropsGfx.length - 1));
    const sx = drop.spreadX + 1;
    const sy = drop.spreadY + 1;

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(
      dropsGfx[idx],
      (drop.x - drop.r * sx) * scale,
      (drop.y - drop.r * 1.5 * sy) * scale,
      drop.r * 2 * sx * scale,
      drop.r * 2 * 1.5 * sy * scale
    );
  }

  function drawDroplet(x, y, r) {
    drawDrop(dropletsCtx, { x: x, y: y, r: r, spreadX: 0, spreadY: 0 }, waterScale);
  }

  function clearDroplets(x, y, r) {
    dropletsCtx.globalCompositeOperation = 'destination-out';
    dropletsCtx.drawImage(
      clearDropletsGfx,
      (x - r) * waterScale,
      (y - r) * waterScale,
      r * 2 * waterScale,
      r * 2 * waterScale * 1.5
    );
  }

  function updateDroplets(timeScale) {
    const areaMultiplier = getAreaMultiplier();
    dropletsCounter += DROP_OPTIONS.dropletsRate * timeScale * areaMultiplier;
    while (dropletsCounter >= 1) {
      dropletsCounter -= 1;
      const size = DROP_OPTIONS.dropletsSize;
      const r = size[0] + Math.pow(Math.random(), 2) * (size[1] - size[0]);
      drawDroplet(Math.random() * cssW, Math.random() * cssH, r);
    }
    waterCtx.drawImage(dropletsCanvas, 0, 0, waterW, waterH);
  }

  function updateRain(timeScale) {
    const rainDrops = [];
    if (!DROP_OPTIONS.raining) return rainDrops;
    const areaMultiplier = getAreaMultiplier();
    const limit = DROP_OPTIONS.rainLimit * timeScale * areaMultiplier;
    const chancePer = DROP_OPTIONS.rainChance * timeScale * areaMultiplier;
    let count = 0;
    while (Math.random() <= chancePer && count < limit) {
      count += 1;
      const r = DROP_OPTIONS.minR + Math.pow(Math.random(), 3) * (DROP_OPTIONS.maxR - DROP_OPTIONS.minR);
      const drop = createDrop({
        x: Math.random() * cssW,
        y: cssH * (DROP_OPTIONS.spawnArea[0] + Math.random() * (DROP_OPTIONS.spawnArea[1] - DROP_OPTIONS.spawnArea[0])),
        r: r,
        momentum: 1 + (r - DROP_OPTIONS.minR) * 0.1 + Math.random() * 2,
        spreadX: 1.5,
        spreadY: 1.5
      });
      if (drop) rainDrops.push(drop);
    }
    return rainDrops;
  }

  function updateDrops(timeScale) {
    const deltaR = DROP_OPTIONS.maxR - DROP_OPTIONS.minR;
    let newDrops = [];

    updateDroplets(timeScale);
    newDrops = newDrops.concat(updateRain(timeScale));

    drops.sort((a, b) => {
      const va = a.y * cssW + a.x;
      const vb = b.y * cssW + b.x;
      return va > vb ? 1 : (va === vb ? 0 : -1);
    });

    drops.forEach((drop, i) => {
      if (drop.killed) return;

      const fallChance = (drop.r - DROP_OPTIONS.minR * DROP_OPTIONS.dropFallMultiplier) * (0.1 / deltaR) * timeScale;
      if (Math.random() <= fallChance) {
        drop.momentum += Math.random() * ((drop.r / DROP_OPTIONS.maxR) * 4);
      }

      if (DROP_OPTIONS.autoShrink && drop.r <= DROP_OPTIONS.minR && Math.random() <= 0.05 * timeScale) {
        drop.shrink += 0.01;
      }

      drop.r -= drop.shrink * timeScale;
      if (drop.r <= 0) drop.killed = true;

      if (DROP_OPTIONS.raining) {
        drop.lastSpawn += drop.momentum * timeScale * DROP_OPTIONS.trailRate;
        if (drop.lastSpawn > drop.nextSpawn) {
          const scaleRange = DROP_OPTIONS.trailScaleRange;
          const trailDrop = createDrop({
            x: drop.x + (Math.random() * 2 - 1) * drop.r * 0.1,
            y: drop.y - drop.r * 0.01,
            r: drop.r * (scaleRange[0] + Math.random() * (scaleRange[1] - scaleRange[0])),
            spreadY: drop.momentum * 0.1,
            parent: drop
          });
          if (trailDrop) {
            newDrops.push(trailDrop);
            drop.r *= Math.pow(0.97, timeScale);
            drop.lastSpawn = 0;
            drop.nextSpawn = DROP_OPTIONS.minR + Math.random() * deltaR - drop.momentum * 2 * DROP_OPTIONS.trailRate + (DROP_OPTIONS.maxR - drop.r);
          }
        }
      }

      drop.spreadX *= Math.pow(0.4, timeScale);
      drop.spreadY *= Math.pow(0.7, timeScale);

      const moved = drop.momentum > 0;
      if (moved && !drop.killed) {
        drop.y += drop.momentum * timeScale * DROP_OPTIONS.globalTimeScale;
        drop.x += drop.momentumX * timeScale * DROP_OPTIONS.globalTimeScale;
        if (drop.y > cssH + drop.r) drop.killed = true;
      }

      const checkCollision = (moved || drop.isNew) && !drop.killed;
      drop.isNew = false;

      if (checkCollision) {
        const nearby = drops.slice(i + 1, i + 70);
        for (let n = 0; n < nearby.length; n++) {
          const drop2 = nearby[n];
          if (drop === drop2 || drop.r <= drop2.r || drop.parent === drop2 || drop2.parent === drop || drop2.killed) continue;
          const dx = drop2.x - drop.x;
          const dy = drop2.y - drop.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          const radiusFactor = DROP_OPTIONS.collisionRadius + drop.momentum * DROP_OPTIONS.collisionRadiusIncrease * timeScale;
          if (d < (drop.r + drop2.r) * radiusFactor) {
            const pi = Math.PI;
            const r1 = drop.r;
            const r2 = drop2.r;
            const a1 = pi * r1 * r1;
            const a2 = pi * r2 * r2;
            const targetR = Math.sqrt((a1 + a2 * 0.8) / pi);
            drop.r = targetR;
            drop.momentumX += dx * 0.1;
            drop.spreadX = 0;
            drop.spreadY = 0;
            drop2.killed = true;
            drop.momentum = Math.max(
              drop2.momentum,
              Math.min(40, drop.momentum + targetR * DROP_OPTIONS.collisionBoostMultiplier + DROP_OPTIONS.collisionBoost)
            );
          }
        }
      }

      drop.momentum -= Math.max(1, DROP_OPTIONS.minR * 0.5 - drop.momentum) * 0.1 * timeScale;
      if (drop.momentum < 0) drop.momentum = 0;
      drop.momentumX *= Math.pow(0.7, timeScale);

      if (!drop.killed) {
        newDrops.push(drop);
        if (moved && DROP_OPTIONS.dropletsRate > 0) {
          clearDroplets(drop.x, drop.y, drop.r * DROP_OPTIONS.dropletsCleaningRadiusMultiplier);
        }
        drawDrop(waterCtx, drop, waterScale);
      }
    });

    drops = newDrops;
  }

  function updateWater(timeScale) {
    waterCtx.setTransform(1, 0, 0, 1, 0, 0);
    waterCtx.globalCompositeOperation = 'source-over';
    waterCtx.clearRect(0, 0, waterW, waterH);
    updateDrops(timeScale);
  }

  // ---------- WebGL 渲染（WebGL1，兼容 iOS WKWebView） ----------
  const VERT_SRC = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = vec2(a_pos.x * 0.5 + 0.5, 1.0 - (a_pos.y * 0.5 + 0.5));
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;
    varying vec2 v_uv;
    uniform sampler2D u_water;
    uniform sampler2D u_bg;
    uniform sampler2D u_fg;
    uniform vec2 u_res;
    uniform float u_texRatio;
    uniform vec2 u_parallax;

    vec2 pixel() {
      return vec2(1.0) / u_res;
    }

    vec2 parallaxShift(float v) {
      return u_parallax * pixel() * v;
    }

    vec2 scaledTexCoord(vec2 uv) {
      float ratio = u_res.x / u_res.y;
      vec2 scale = vec2(1.0, 1.0);
      vec2 offset = vec2(0.0, 0.0);
      float delta = ratio - u_texRatio;
      if (delta >= 0.0) {
        scale.y = 1.0 + delta;
        offset.y = delta * 0.5;
      } else {
        scale.x = 1.0 - delta;
        offset.x = -delta * 0.5;
      }
      return (uv + offset) / scale;
    }

    vec4 fgColor(vec2 uv) {
      float p2 = 20.0 * 2.0;
      vec2 scale = vec2(
        (u_res.x + p2) / u_res.x,
        (u_res.y + p2) / u_res.y
      );
      vec2 scaledCoord = uv / scale;
      vec2 offset = vec2(
        (1.0 - (1.0 / scale.x)) * 0.5,
        (1.0 - (1.0 / scale.y)) * 0.5
      );
      return texture2D(
        u_water,
        scaledCoord + offset + parallaxShift(20.0)
      );
    }

    // 任意 uv 处的雨夜场景颜色（供玻璃时钟折射时重新采样背景）
    vec3 sceneAt(vec2 uv) {
      vec2 stc = scaledTexCoord(uv);
      vec4 bg = texture2D(u_bg, stc + parallaxShift(5.0));
      vec4 cur = fgColor(uv);

      float d = cur.b;
      float x = cur.g;
      float y = cur.r;
      float a = clamp(cur.a * 6.0 - 3.0, 0.0, 1.0);

      vec2 refraction = (vec2(x, y) - vec2(0.5)) * 2.0;
      vec2 refractionParallax = parallaxShift(5.0 - 20.0);
      vec2 refractionPos = stc
        + pixel() * refraction * (256.0 + d * 256.0)
        + refractionParallax;

      vec3 fg = texture2D(u_fg, refractionPos).rgb * 1.04;
      return mix(bg.rgb, fg, a);
    }

    void main() {
      vec3 col = sceneAt(v_uv);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function compileShader(gl, type, src) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || 'shader compile failed');
    }
    return shader;
  }

  function makeTexture(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  function uploadTexture(gl, tex, source) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  function createWebGLRenderer(source) {
    const attrs = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' };
    const gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
    if (!gl) return null;

    canvas.width = glW;
    canvas.height = glH;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'program link failed');
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1
    ]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const ratio = cssW / cssH;
    const bgH = 320;
    const bgW = Math.max(32, Math.round(bgH * ratio));
    const fgH = 160;
    const fgW = Math.max(32, Math.round(fgH * ratio));
    const bgCanvas = makeGradedTexture(source, bgW, bgH, 3);
    const fgCanvas = makeGradedTexture(source, fgW, fgH, 0);

    const waterTex = makeTexture(gl);
    const fgTex = makeTexture(gl);
    const bgTex = makeTexture(gl);
    uploadTexture(gl, fgTex, fgCanvas);
    uploadTexture(gl, bgTex, bgCanvas);
    uploadTexture(gl, waterTex, waterCanvas);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, waterTex);

    const uniforms = {
      u_water: gl.getUniformLocation(program, 'u_water'),
      u_fg: gl.getUniformLocation(program, 'u_fg'),
      u_bg: gl.getUniformLocation(program, 'u_bg'),
      u_res: gl.getUniformLocation(program, 'u_res'),
      u_texRatio: gl.getUniformLocation(program, 'u_texRatio'),
      u_parallax: gl.getUniformLocation(program, 'u_parallax')
    };

    gl.uniform1i(uniforms.u_water, 0);
    gl.uniform1i(uniforms.u_fg, 1);
    gl.uniform1i(uniforms.u_bg, 2);
    gl.uniform1f(uniforms.u_texRatio, fgCanvas.width / fgCanvas.height);
    gl.uniform2f(uniforms.u_res, glW, glH);
    gl.viewport(0, 0, glW, glH);

    return {
      gl: gl,
      program: program,
      buffer: buffer,
      posLoc: posLoc,
      waterTex: waterTex,
      fgTex: fgTex,
      bgTex: bgTex,
      uniforms: uniforms
    };
  }

  function drawGL() {
    if (!glRenderer) return;
    const gl = glRenderer.gl;
    const u = glRenderer.uniforms;

    gl.viewport(0, 0, glW, glH);
    gl.useProgram(glRenderer.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, glRenderer.buffer);
    gl.enableVertexAttribArray(glRenderer.posLoc);
    gl.vertexAttribPointer(glRenderer.posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, glRenderer.waterTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, waterCanvas);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, glRenderer.fgTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, glRenderer.bgTex);

    gl.uniform2f(u.u_res, glW, glH);
    gl.uniform2f(u.u_parallax, parallaxX, parallaxY);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function startFallback(source) {
    root.dataset.renderer = '2d';
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      failedSplash();
      return;
    }
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(cssW * scale));
    canvas.height = Math.max(1, Math.round(cssH * scale));
    const dropsFallback = [];
    for (let i = 0; i < 18; i++) {
      dropsFallback.push({ x: Math.random() * cssW, y: Math.random() * cssH, r: 3 + Math.random() * 9, v: 0.3 + Math.random() * 0.8, a: 0.16 + Math.random() * 0.2 });
    }
    let last = performance.now();
    function frameFallback(now) {
      raf = requestAnimationFrame(frameFallback);
      if (document.hidden) { last = now; return; }
      const dt = Math.min(1.4, (now - last) / 16.667 || 1);
      last = now;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const k = Math.max(cssW / source.w, cssH / source.h);
      const dw = source.w * k;
      const dh = source.h * k;
      ctx.drawImage(source.el, (cssW - dw) / 2, (cssH - dh) / 2, dw, dh);
      ctx.fillStyle = 'rgba(20,38,48,0.16)';
      ctx.fillRect(0, 0, cssW, cssH);
      for (let i = 0; i < dropsFallback.length; i++) {
        const d = dropsFallback[i];
        d.y += d.v * dt;
        if (d.y - d.r > cssH) {
          d.y = -d.r - Math.random() * 30;
          d.x = Math.random() * cssW;
        }
        const g = ctx.createRadialGradient(d.x - d.r * 0.25, d.y - d.r * 0.25, 0, d.x, d.y, d.r);
        g.addColorStop(0, 'rgba(235,248,255,' + d.a + ')');
        g.addColorStop(0.7, 'rgba(70,100,118,' + (d.a * 0.5) + ')');
        g.addColorStop(1, 'rgba(10,20,28,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!root.classList.contains('is-ready')) root.classList.add('is-ready');
    }
    requestAnimationFrame(frameFallback);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      lastRender = now;
      return;
    }
    let timeScale = lastRender ? (now - lastRender) / ((1 / 60) * 1000) : 0;
    if (timeScale > 1.1) timeScale = 1.1;
    timeScale *= DROP_OPTIONS.globalTimeScale;
    lastRender = now;
    if (timeScale > 0) updateWater(timeScale);
    drawGL();
  }

  function setupPointer() {
    let downX = 0;
    let downY = 0;
    let downT = 0;
    let moved = false;

    function setTarget(clientX, clientY) {
      targetParallaxX = Math.max(-1, Math.min(1, (clientX / cssW) * 2 - 1));
      targetParallaxY = Math.max(-1, Math.min(1, (clientY / cssH) * 2 - 1));
    }

    root.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
      downT = performance.now();
      moved = false;
      setTarget(e.clientX, e.clientY);
    });
    root.addEventListener('pointermove', (e) => {
      setTarget(e.clientX, e.clientY);
      if (Math.abs(e.clientX - downX) > 9 || Math.abs(e.clientY - downY) > 9) moved = true;
    }, { passive: true });
    root.addEventListener('pointerup', () => {
      if (!entered && !moved && performance.now() - downT < 520 && performance.now() - startedAt > 650) {
        entered = true;
        enterSplash();
      }
    });
    root.addEventListener('pointercancel', () => { moved = true; });
    root.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches[0]) setTarget(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (entered) return;
        if (Math.abs(window.innerWidth - cssW) > 1 || Math.abs(window.innerHeight - cssH) > 1) {
          location.reload();
        }
      }, 180);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) lastRender = performance.now();
    });
  }

  async function start() {
    computeSizes();
    waterCanvas = document.createElement('canvas');
    waterCanvas.width = waterW;
    waterCanvas.height = waterH;
    waterCtx = waterCanvas.getContext('2d');
    dropletsCanvas = document.createElement('canvas');
    dropletsCanvas.width = waterW;
    dropletsCanvas.height = waterH;
    dropletsCtx = dropletsCanvas.getContext('2d');

    const [source, alphaImg, colorImg] = await Promise.all([
      loadBackdrop(),
      loadImage(window.RainSplashDropAlpha),
      loadImage(window.RainSplashDropColor)
    ]);
    dropAlphaImg = alphaImg;
    dropColorImg = colorImg;
    createDropsGfx();

    let renderer = null;
    try {
      renderer = createWebGLRenderer(source);
    } catch (e) {
      console.warn('[RainSplash] WebGL 初始化失败，使用 2D 降级', e);
      renderer = null;
    }

    if (!renderer) {
      startFallback(source);
      setupPointer();
      return;
    }

    glRenderer = renderer;
    root.dataset.renderer = 'webgl';
    root.classList.add('is-ready');

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
    }, false);
    canvas.addEventListener('webglcontextrestored', () => {
      location.reload();
    }, false);

    setupPointer();
    lastRender = performance.now();
    raf = requestAnimationFrame(frame);
  }

  start().catch((e) => {
    console.error('[RainSplash] 启动失败', e);
    try {
      const fallback = makeFallbackBackdrop();
      startFallback({ el: fallback, w: fallback.width, h: fallback.height });
    } catch (err) {
      failedSplash();
    }
  });
})();
