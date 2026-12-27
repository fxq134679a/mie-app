/* PHONE 模式 · 动态页液态玻璃（焦点玻璃卡 + 轻量纸感流）
   按《液态玻璃_技术方案_v3》实现：CSS 定义形，WebGL Optics 定义光。
   - 背景源：一张全屏 canvas（晨雾色场，可叠同源封面模糊色），固定在页面底层
   - 玻璃：最新一条动态的焦点卡；同一张背景源局部采样、圆角遮罩、全表面折射、
     内部波动、左上强右下弱 Edge Glint
   - baseline：refract 26 / tint 0 / blur 0 / edge 25 / shine 13 / wobble 15
   - 无 WebGL 时退回轻玻璃卡片（CSS 兜底，可读可点） */
(function () {
  'use strict';

  const DPR_MAX = 2;
  const PRESET = { refract: 26, wobble: 15, edge: 25, shine: 13, chroma: 0.045 };
  const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main(){
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;
  const FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_size;
uniform vec2 u_uvOffset;
uniform vec2 u_uvScale;
uniform float u_radius;
uniform float u_refract;
uniform float u_wobble;
uniform float u_edge;
uniform float u_shine;
uniform float u_chroma;
uniform float u_time;
float sdRoundBox(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
void main(){
  vec2 localUV = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 fullUV = u_uvOffset + localUV * u_uvScale;
  if (fullUV.x < 0.0 || fullUV.x > 1.0 || fullUV.y < 0.0 || fullUV.y > 1.0) discard;
  vec2 p = localUV * u_size;
  vec2 halfSize = u_size * 0.5;
  vec2 pc = p - halfSize;
  float r = min(u_radius, min(halfSize.x, halfSize.y));
  float sd = sdRoundBox(pc, halfSize, r);
  if (sd > 1.25) discard;
  float aa = 1.0 - smoothstep(-0.55, 0.90, sd);
  vec2 q = pc / halfSize;
  float rq = clamp(length(q) / 1.15, 0.0, 1.0);
  float strength = u_refract / 26.0;
  vec2 off = vec2(-0.0052, 0.0014) * strength;
  off += vec2(-q.y, q.x) * (0.0038 * (0.30 + 0.70 * rq)) * strength;
  float wob = u_wobble / 15.0;
  vec2 wave = vec2(
    sin(p.y * 0.052 + u_time * 0.55) + 0.45 * sin(p.y * 0.121 + p.x * 0.024 - u_time * 0.31),
    cos(p.x * 0.044 + u_time * 0.42) + 0.45 * cos(p.x * 0.112 - p.y * 0.021 + u_time * 0.27)
  );
  off += wave * (0.00155 * (0.20 + 0.80 * rq)) * wob;
  vec2 sampleOff = off * u_uvScale;
  float ca = u_chroma * (1.0 + 1.35 * rq);
  vec3 bgc;
  bgc.r = texture2D(u_tex, clamp(fullUV + sampleOff * (1.0 + ca), vec2(0.0015), vec2(0.9985))).r;
  bgc.g = texture2D(u_tex, clamp(fullUV + sampleOff, vec2(0.0015), vec2(0.9985))).g;
  bgc.b = texture2D(u_tex, clamp(fullUV + sampleOff * (1.0 - ca), vec2(0.0015), vec2(0.9985))).b;
  vec3 color = bgc * 1.002;
  float diag = localUV.x * 0.66 + localUV.y * 0.75;
  float band = exp(-pow((diag - 0.19) / 0.055, 2.0));
  float wash = exp(-pow(length((localUV - vec2(0.07, 0.02)) * vec2(1.0, 1.45)) / 0.58, 2.0));
  float shineAmt = (band * 0.34 + wash * 0.56) * (u_shine / 13.0);
  color = mix(color, vec3(1.0), clamp(shineAmt * 0.115, 0.0, 0.24));
  float ang = atan(q.y, q.x);
  float upperLeft = exp(-pow((ang + 2.38) / 0.60, 2.0));
  float lowerRight = exp(-pow((ang - 0.76) / 0.62, 2.0));
  float hairline = exp(-pow((sd + 0.55) / 0.62, 2.0));
  float edgeGlint = hairline * (upperLeft * 0.66 + lowerRight * 0.48 + 0.10);
  color = mix(color, vec3(1.0), clamp(edgeGlint * (u_edge / 25.0), 0.0, 0.76));
  gl_FragColor = vec4(color * aa, aa);
}`;

  let screenEl = null, feedEl = null, ambient = null, actx = null;
  let ambW = 0, ambH = 0, ambDpr = 1;
  let coverUrlTried = '', coverImg = null, coverReady = false, coverTainted = false;
  let optics = null;
  let rafId = 0, lastTs = 0;
  let resizeTimer = 0;
  let classObs = null;
  let initialized = false;

  /* ==================== 背景：晨雾色场 + 同源封面柔化色 ==================== */
  function radial(c, x, y, r0, r1, stops) {
    const rg = c.createRadialGradient(x, y, r0, x, y, r1);
    stops.forEach(s => rg.addColorStop(s[0], s[1]));
    c.fillStyle = rg;
    c.fillRect(x - r1, y - r1, r1 * 2, r1 * 2);
  }

  function drawPastel(c) {
    let g = c.createLinearGradient(0, 0, 0, 844);
    g.addColorStop(0.00, '#dfe6f6');
    g.addColorStop(0.22, '#f6e8dd');
    g.addColorStop(0.44, '#fce9dc');
    g.addColorStop(0.64, '#f3e2dd');
    g.addColorStop(0.82, '#d6dcf1');
    g.addColorStop(1.00, '#b4c4e5');
    c.fillStyle = g;
    c.fillRect(0, 0, 390, 844);

    radial(c, 8, 340, 0, 182, [[0, 'rgba(86,137,214,.80)'], [.5, 'rgba(110,158,228,.42)'], [1, 'rgba(110,158,228,0)']]);
    radial(c, 382, 340, 0, 190, [[0, 'rgba(255,147,116,.84)'], [.46, 'rgba(255,178,146,.40)'], [1, 'rgba(255,178,146,0)']]);
    radial(c, 196, 318, 0, 166, [[0, 'rgba(255,249,234,.88)'], [.55, 'rgba(255,249,234,.40)'], [1, 'rgba(255,249,234,0)']]);
    radial(c, 12, 566, 0, 190, [[0, 'rgba(86,134,212,.76)'], [.5, 'rgba(118,162,228,.36)'], [1, 'rgba(118,162,228,0)']]);
    radial(c, 380, 598, 0, 202, [[0, 'rgba(247,139,116,.76)'], [.5, 'rgba(255,186,158,.34)'], [1, 'rgba(255,186,158,0)']]);
    radial(c, 192, 512, 0, 170, [[0, 'rgba(255,247,234,.70)'], [.55, 'rgba(255,247,234,.30)'], [1, 'rgba(255,247,234,0)']]);
    radial(c, 18, 806, 0, 218, [[0, 'rgba(84,124,206,.82)'], [.52, 'rgba(108,148,222,.40)'], [1, 'rgba(108,148,222,0)']]);
    radial(c, 368, 832, 0, 224, [[0, 'rgba(142,132,226,.80)'], [.5, 'rgba(168,162,236,.36)'], [1, 'rgba(168,162,236,0)']]);
  }

  function drawBlurredCover(c, img) {
    const sw = 48, sh = 104;
    let temp = drawBlurredCover._tmp;
    if (!temp) { temp = document.createElement('canvas'); temp.width = sw; temp.height = sh; drawBlurredCover._tmp = temp; }
    const tc = temp.getContext('2d');
    tc.clearRect(0, 0, sw, sh);
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
    const sc = Math.max(sw / iw, sh / ih);
    const dw = iw * sc, dh = ih * sc;
    tc.drawImage(img, (sw - dw) / 2, (sh - dh) / 2 - 4, dw, dh);
    c.save();
    c.globalAlpha = 0.72;
    c.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in c) c.imageSmoothingQuality = 'high';
    c.drawImage(temp, 0, 0, 390, 844);
    c.restore();
    const g = c.createLinearGradient(0, 150, 0, 844);
    g.addColorStop(0, 'rgba(255,248,240,.26)');
    g.addColorStop(.4, 'rgba(255,248,240,.36)');
    g.addColorStop(1, 'rgba(240,241,252,.30)');
    c.fillStyle = g;
    c.fillRect(0, 0, 390, 844);
  }

  function drawDecor(c) {
    c.save();
    c.lineCap = 'round';
    const bands = [
      ['rgba(255,255,255,.50)', 3, 20, [[-30, 398], [96, 356], [208, 384], [318, 330], [420, 350]]],
      ['rgba(96,139,216,.32)', 5, 42, [[-30, 452], [90, 486], [206, 438], [324, 470], [420, 430]]],
      ['rgba(255,158,130,.36)', 5, 46, [[-30, 590], [100, 548], [208, 584], [326, 540], [420, 566]]],
      ['rgba(255,255,255,.48)', 3, 22, [[-30, 656], [104, 692], [214, 650], [330, 680], [420, 642]]],
      ['rgba(124,134,224,.32)', 5, 44, [[-30, 748], [98, 714], [212, 750], [328, 712], [420, 738]]]
    ];
    bands.forEach(([col, blur, lw, pts]) => {
      c.save();
      c.filter = 'blur(' + blur + 'px)';
      c.strokeStyle = col; c.lineWidth = lw;
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      c.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
      c.quadraticCurveTo(375, pts[4][1] + 4, pts[4][0], pts[4][1]);
      c.stroke();
      c.restore();
    });
    c.save();
    c.translate(214, 498);
    c.rotate(-0.62);
    c.filter = 'blur(3px)';
    const lg = c.createLinearGradient(-250, 0, 250, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(.32, 'rgba(255,255,255,.22)');
    lg.addColorStop(.5, 'rgba(255,251,238,.52)');
    lg.addColorStop(.68, 'rgba(255,255,255,.22)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = lg;
    c.fillRect(-280, -16, 560, 32);
    c.restore();
    const bokeh = [
      [54, 476, 22, 'rgba(255,255,255,.30)'],
      [330, 502, 30, 'rgba(255,228,204,.40)'],
      [96, 694, 34, 'rgba(255,255,255,.22)'],
      [308, 716, 24, 'rgba(214,226,255,.40)'],
      [170, 790, 46, 'rgba(255,240,220,.28)'],
      [52, 572, 12, 'rgba(255,255,255,.34)'],
      [352, 436, 11, 'rgba(255,255,255,.32)']
    ];
    bokeh.forEach(([x, y, r, col]) => {
      radial(c, x, y, r * .15, r, [[0, col], [.65, col], [1, 'rgba(255,255,255,0)']]);
    });
    // 细颗粒
    c.globalAlpha = .08;
    for (let i = 0; i < 4200; i++) {
      const x = (i * 73.13) % 390, y = (i * 137.77) % 844;
      c.fillStyle = (i % 2) ? '#ffffff' : '#182033';
      c.fillRect(x, y, .7, .7);
    }
    c.globalAlpha = 1;
    c.restore();
  }

  function paintAmbient() {
    if (!actx || !ambW || !ambH) return;
    const c = actx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, ambient.width, ambient.height);
    c.setTransform(ambient.width / 390, 0, 0, ambient.height / 844, 0, 0);
    drawPastel(c);
    if (coverReady && coverImg && !coverTainted) {
      try { drawBlurredCover(c, coverImg); } catch (e) { /* 保留纯色场 */ }
    }
    drawDecor(c);
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  function resizeAmbient(force) {
    if (!screenEl || !ambient || !actx) return;
    const w = Math.max(1, screenEl.clientWidth || window.innerWidth || 390);
    const h = Math.max(1, screenEl.clientHeight || window.innerHeight || 844);
    const dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (force || ambient.width !== cw || ambient.height !== ch) {
      ambient.width = cw; ambient.height = ch;
      ambW = w; ambH = h; ambDpr = dpr;
      paintAmbient();
      uploadAmbient();
    }
  }

  function canUseCover(url) {
    if (!url) return false;
    if (/^(data:|blob:)/i.test(url)) return true;
    try {
      const u = new URL(url, location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      return u.origin === location.origin;
    } catch (e) { return false; }
  }

  function syncCover() {
    const imgEl = document.getElementById('community-cover-img');
    const url = imgEl ? (imgEl.currentSrc || imgEl.src || imgEl.getAttribute('src') || '') : '';
    if (url === coverUrlTried) return;
    coverUrlTried = url;
    coverImg = null; coverReady = false;
    if (!canUseCover(url)) { paintAmbient(); uploadAmbient(); return; }
    const im = new Image();
    im.onload = () => {
      if (coverUrlTried !== url) return;
      coverImg = im; coverReady = true;
      paintAmbient(); uploadAmbient();
      requestTick();
    };
    im.onerror = () => {
      if (coverUrlTried !== url) return;
      coverImg = null; coverReady = false;
      paintAmbient(); uploadAmbient();
    };
    im.src = url;
    paintAmbient(); uploadAmbient();
  }

  /* ==================== WebGL Optics（焦点玻璃卡） ==================== */
  function compile(gl, type, src) {
    let sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      try { gl.deleteShader(sh); } catch (e) { }
      sh = gl.createShader(type);
      gl.shaderSource(sh, src.replace('precision highp float;', 'precision mediump float;'));
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        try { gl.deleteShader(sh); } catch (e) { }
        return null;
      }
    }
    return sh;
  }

  function detachCanvas() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (!optics) return;
    try { if (optics.target) optics.target.classList.remove('ce-optics-on'); } catch (e) { }
    optics.target = null;
    try { if (optics.canvas && optics.canvas.parentNode) optics.canvas.parentNode.removeChild(optics.canvas); } catch (e) { }
  }

  function destroyOptics() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    const o = optics;
    if (!o) return;
    optics = null; // 先置空，避免 loseContext 回调误伤后续新建的玻璃
    try { if (o.target) o.target.classList.remove('ce-optics-on'); } catch (e) { }
    try { if (o.canvas && o.canvas.parentNode) o.canvas.parentNode.removeChild(o.canvas); } catch (e) { }
    try {
      const ext = o.gl && o.gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    } catch (e) { }
  }

  function uploadAmbient() {
    if (!optics || !ambient || !optics.gl) return;
    try {
      const gl = optics.gl;
      gl.bindTexture(gl.TEXTURE_2D, optics.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ambient);
    } catch (e) {
      // 极少数本地 file:// 环境会把封面视为跨源：退回纯色场
      if (!coverTainted) {
        coverTainted = true; coverReady = false; coverImg = null;
        paintAmbient();
        try {
          const gl = optics.gl;
          gl.bindTexture(gl.TEXTURE_2D, optics.tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ambient);
        } catch (e2) {
          destroyOptics();
        }
      } else {
        destroyOptics();
      }
    }
  }

  function createOptics() {
    const canvas = document.createElement('canvas');
    canvas.className = 'ce-optics-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    let gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'default' })
        || canvas.getContext('experimental-webgl', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    } catch (e) { gl = null; }
    if (!gl) return null;
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    try { gl.deleteShader(vs); gl.deleteShader(fs); } catch (e) { }
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      try { gl.deleteProgram(prog); } catch (e) { }
      return null;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ['u_tex', 'u_size', 'u_uvOffset', 'u_uvScale', 'u_radius', 'u_refract', 'u_wobble', 'u_edge', 'u_shine', 'u_chroma', 'u_time'].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.uniform1i(U.u_tex, 0);
    gl.uniform1f(U.u_refract, PRESET.refract);
    gl.uniform1f(U.u_wobble, PRESET.wobble);
    gl.uniform1f(U.u_edge, PRESET.edge);
    gl.uniform1f(U.u_shine, PRESET.shine);
    gl.uniform1f(U.u_chroma, PRESET.chroma);
    canvas.addEventListener('webglcontextlost', function (e) {
      if (!optics || optics.canvas !== canvas) return;
      e.preventDefault();
      destroyOptics();
      setTimeout(function () {
        if (feedEl && feedEl.querySelector('.ce-hero') && screenEl && screenEl.classList.contains('active')) bindHero();
      }, 320);
    }, false);
    return { target: null, canvas: canvas, gl: gl, prog: prog, buf: buf, U: U, tex: tex, aPos: aPos };
  }

  function bindHero() {
    if (!feedEl || !screenEl) return;
    const hero = feedEl.querySelector('.ce-hero.ce-glass');
    if (!hero) { detachCanvas(); return; }
    if (optics && optics.target === hero) { requestTick(); return; }
    if (!ambient || !ambient.width) return;
    if (optics && optics.gl && optics.gl.isContextLost()) destroyOptics();
    if (!optics) {
      optics = createOptics();
      if (!optics) { hero.classList.add('no-optics'); return; }
    }
    // 复用同一个 WebGL 上下文，只把 canvas 挪到新的焦点卡里
    if (optics.target && optics.target !== hero) optics.target.classList.remove('ce-optics-on');
    if (optics.canvas.parentNode) optics.canvas.parentNode.removeChild(optics.canvas);
    optics.target = hero;
    hero.classList.add('ce-glass');
    hero.insertBefore(optics.canvas, hero.firstChild);
    uploadAmbient();
    if (!optics) { hero.classList.add('no-optics'); return; }
    try { drawNow(performance.now()); } catch (e) { destroyOptics(); hero.classList.add('no-optics'); return; }
    if (optics && optics.target === hero) { hero.classList.add('ce-optics-on'); requestTick(); }
  }

  function drawNow(ts) {
    if (!optics) return;
    if (!optics.target || !optics.target.isConnected) { detachCanvas(); return; }
    if (!screenEl || !screenEl.classList.contains('active')) return;
    if (optics.gl && optics.gl.isContextLost()) return;
    const sr = screenEl.getBoundingClientRect();
    const tr = optics.target.getBoundingClientRect();
    if (tr.width < 2 || tr.height < 2) return;
    if (tr.bottom <= sr.top + 1 || tr.top >= sr.bottom - 1) return;
    const dpr = Math.min(DPR_MAX, ambDpr || window.devicePixelRatio || 1);
    const gl = optics.gl, canvas = optics.canvas, U = optics.U;
    const cw = Math.max(2, Math.round(tr.width * dpr)), ch = Math.max(2, Math.round(tr.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const sw = Math.max(1, sr.width), sh = Math.max(1, sr.height);
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(optics.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, optics.buf);
    gl.enableVertexAttribArray(optics.aPos);
    gl.vertexAttribPointer(optics.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(U.u_uvOffset, (tr.left - sr.left) / sw, (tr.top - sr.top) / sh);
    gl.uniform2f(U.u_uvScale, tr.width / sw, tr.height / sh);
    gl.uniform2f(U.u_size, tr.width, tr.height);
    const cs = getComputedStyle(optics.target);
    const radius = parseFloat(cs.borderTopLeftRadius) || 28;
    gl.uniform1f(U.u_radius, radius);
    gl.uniform1f(U.u_time, (ts || performance.now()) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    if (!optics.target.classList.contains('ce-optics-on')) optics.target.classList.add('ce-optics-on');
  }

  function tick(ts) {
    rafId = 0;
    if (!optics) return;
    if (!screenEl || !screenEl.classList.contains('active') || document.visibilityState === 'hidden') return;
    if (!lastTs || ts - lastTs >= 33) {
      lastTs = ts;
      try { drawNow(ts); } catch (e) { destroyOptics(); return; }
    }
    if (optics) rafId = requestAnimationFrame(tick);
  }

  function requestTick() {
    if (!optics) { bindHero(); return; }
    if (!optics.target) return;
    if (!screenEl || !screenEl.classList.contains('active')) return;
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  function init() {
    if (initialized) { refresh(); return; }
    screenEl = document.getElementById('phone-screen');
    feedEl = document.getElementById('community-feed-container');
    if (!screenEl || !feedEl) return;
    initialized = true;
    ambient = document.getElementById('community-ambient-canvas');
    if (!ambient) {
      ambient = document.createElement('canvas');
      ambient.id = 'community-ambient-canvas';
      ambient.className = 'community-ambient-canvas';
      ambient.setAttribute('aria-hidden', 'true');
      screenEl.insertBefore(ambient, screenEl.firstChild);
    }
    actx = ambient.getContext('2d');
    try {
      classObs = new MutationObserver(function () {
        if (screenEl.classList.contains('active')) { lastTs = 0; if (optics) requestTick(); }
      });
      classObs.observe(screenEl, { attributes: true, attributeFilter: ['class'] });
    } catch (e) { }
    const feedContent = document.getElementById('community-feed-content');
    feedContent && feedContent.addEventListener('scroll', function () { if (optics && screenEl.classList.contains('active')) { /* loop running */ } else if (optics) requestTick(); }, { passive: true });
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { resizeAmbient(true); requestTick(); }, 120);
    });
    refresh();
  }

  function refresh() {
    if (!initialized) { init(); return; }
    screenEl = screenEl || document.getElementById('phone-screen');
    feedEl = feedEl || document.getElementById('community-feed-container');
    if (!screenEl || !feedEl) return;
    const hasMoments = !!feedEl.querySelector('.community-moment-item');
    screenEl.classList.toggle('ce-has-moments', hasMoments);
    if (!hasMoments) { detachCanvas(); return; }
    resizeAmbient(false);
    syncCover();
    bindHero();
    if (optics && optics.target) requestTick();
  }

  window.CommunityGlass = { init: init, refresh: refresh, PRESET: PRESET };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();