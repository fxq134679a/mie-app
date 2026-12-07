/* 世界书「就地翻开」动效
 * 点击 grid 视图的世界书卡片时，在卡片矩形上盖一层 three.js，播完即撤。
 * 卡片的静止外观、内页、列表、进入后的页面全部仍由原有 DOM/CSS 负责。
 *
 * 纸页形变取自 querencia-motion 的切线积分方案（MIT）：
 * https://github.com/veratilier/querencia-motion
 * 封面在 t=0 必须和 CSS 封面重合到亚像素级，所以用窄视场 + 极小的 z 偏移。
 */
import * as T from '../lib/three.module.min.js';

const COVER_TARGET = 0.6;     // 约 108°：完全翻到左边后淡出
const COVER_AT = [30, 500];
const LEAVES = [[150, 400, 0.62], [255, 340, 0.58]];
const SWAP_AT = 540;          // 提前触发列表渲染，让 wbRise 在纸页余光里跑完
const FADE_AT = 575;
const END = 820;
const FOV = 16;               // perspective:900px 贴在 ~110px 的卡片上近乎正交
const NX = 40, NY = 12;       // 纸面网格：纵向太稀会看出一棱一棱的折面

const smooth = t => t * t * (3 - 2 * t);
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const span = (t, start, dur) => smooth(clamp01((t - start) / dur));

function splitTop(str) {
  const out = []; let depth = 0, cur = '';
  for (const ch of str) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/* 从真实元素读渐变，避免在 JS 里复刻一份会和 css 漂移的调色板 */
function gradientOf(el, fallback) {
  const m = el && /linear-gradient\(([\s\S]*)\)$/.exec(getComputedStyle(el).backgroundImage);
  if (!m) return fallback;
  const parts = splitTop(m[1]);
  const colors = parts.filter(p => /^(#|rgb|hsl)/.test(p));
  if (colors.length < 2) return fallback;
  return { angle: /deg\s*$/.test(parts[0]) ? parseFloat(parts[0]) : 135, colors };
}

function paintGradient(g, w, h, grad) {
  const rad = grad.angle * Math.PI / 180;
  const dx = Math.sin(rad), dy = -Math.cos(rad);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const lg = g.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half);
  grad.colors.forEach((c, i) => lg.addColorStop(i / (grad.colors.length - 1), c));
  g.fillStyle = lg; g.fillRect(0, 0, w, h);
}

function roundRect(g, w, h, r) {
  g.beginPath();
  g.moveTo(r[0], 0);
  g.lineTo(w - r[1], 0); g.quadraticCurveTo(w, 0, w, r[1]);
  g.lineTo(w, h - r[2]); g.quadraticCurveTo(w, h, w - r[2], h);
  g.lineTo(r[3], h); g.quadraticCurveTo(0, h, 0, h - r[3]);
  g.lineTo(0, r[0]); g.quadraticCurveTo(0, 0, r[0], 0);
  g.closePath();
}

/* CSS radial-gradient 平铺：小 tile 画一个白点再 repeat */
function dots(g, alpha, color, tile, radius, w, h) {
  const c = document.createElement('canvas');
  c.width = c.height = Math.max(1, Math.round(tile));
  const t = c.getContext('2d');
  const rg = t.createRadialGradient(c.width / 2, c.width / 2, 0, c.width / 2, c.width / 2, radius * 1.1);
  rg.addColorStop(0, color); rg.addColorStop(1 / 1.1, color); rg.addColorStop(1, 'rgba(255,255,255,0)');
  t.fillStyle = rg; t.fillRect(0, 0, c.width, c.width);
  g.globalAlpha = alpha; g.fillStyle = g.createPattern(c, 'repeat');
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;
}

/* 逐字排版：canvas 的 letter-spacing 在部分 WebKit 上不生效 */
function drawSpaced(g, text, cx, y, spacing) {
  const chars = [...text], widths = chars.map(ch => g.measureText(ch).width);
  let x = cx - (widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1)) / 2;
  chars.forEach((ch, i) => { g.fillText(ch, x + widths[i] / 2, y); x += widths[i] + spacing; });
}

function sheetCanvas(rect, grad, dotsAlpha, dotRadius, name, gutter) {
  const s = Math.min(4, 384 / rect.width);
  const w = Math.round(rect.width * s), h = Math.round(rect.height * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.save(); roundRect(g, w, h, [7, 12, 12, 7].map(v => v * s)); g.clip();
  paintGradient(g, w, h, grad);
  dots(g, dotsAlpha, 'rgba(255,255,255,.65)', 8 * s, dotRadius * s, w, h);
  if (gutter) {
    const inset = g.createLinearGradient(0, 0, 14 * s, 0);
    inset.addColorStop(0, gutter); inset.addColorStop(1, 'rgba(120,90,80,0)');
    g.fillStyle = inset; g.fillRect(0, 0, 14 * s, h);
  }
  if (name) {
    g.font = `700 ${13 * s}px system-ui, -apple-system, "PingFang SC", sans-serif`;
    g.fillStyle = '#6b5545'; g.textAlign = 'center'; g.textBaseline = 'top';
    const lines = []; let cur = '';
    for (const ch of String(name)) {
      if (cur && g.measureText(cur + ch).width > w - 28 * s) { lines.push(cur); cur = ch; } else cur += ch;
    }
    if (cur) lines.push(cur);
    const kept = lines.slice(0, 5), lh = 13 * s * 1.45;
    kept.forEach((line, i) => g.fillText(line, w / 2, (h - kept.length * lh) / 2 + i * lh));
  }
  g.restore();
  return c;
}

function coverCanvas(rect, grad, image) {
  const s = Math.min(4, 384 / rect.width);
  const w = Math.round(rect.width * s), h = Math.round(rect.height * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.save(); roundRect(g, w, h, [7, 12, 12, 7].map(v => v * s)); g.clip();
  if (image) {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    const k = Math.max(w / image.width, h / image.height);
    g.drawImage(image, (w - image.width * k) / 2, (h - image.height * k) / 2, image.width * k, image.height * k);
  } else {
    paintGradient(g, w, h, grad);
    dots(g, 0.6, 'rgba(255,255,255,.60)', 8 * s, 1.1 * s, w, h);
    g.font = `700 ${7 * s}px system-ui, -apple-system, "PingFang SC", sans-serif`;
    g.fillStyle = 'rgba(255,255,255,.96)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(120,90,80,.22)'; g.shadowOffsetY = s; g.shadowBlur = s;
    drawSpaced(g, 'NOTE BOOK', w / 2 + 2 * s, (7 + 3.5) * s, 1.6 * s);
    g.shadowColor = 'transparent';
  }
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = s;
  g.strokeRect(s / 2, s / 2, w - s, h - s);
  g.restore();
  return c;
}

const PAGE_GRAD = { angle: 150, colors: ['#fdf6f8', '#fbeef1'] };
const COVER_GRAD = { angle: 150, colors: ['#fbcfdd', '#f6b3ca'] };

/* 翻动纸页落在内页上的软投影，跟着纸一起绕装订边转 */
function shadowCanvas() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 64, 2, 32, 64, 58);
  rg.addColorStop(0, 'rgba(90,66,52,.5)'); rg.addColorStop(.55, 'rgba(90,66,52,.2)'); rg.addColorStop(1, 'rgba(90,66,52,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 128);
  return c;
}

const world = () => {
  let renderer, scene, camera, root, cache, sheets = [], liveKey = '', ready = false;

  function face(back) {
    const g = new T.PlaneGeometry(1, 1, NX, NY);
    g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3).setUsage(T.DynamicDrawUsage));
    g.attributes.position.setUsage(T.DynamicDrawUsage);
    g.attributes.normal.setUsage(T.DynamicDrawUsage);
    if (back) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
    return g;
  }

  /* 一张两面共用的纸：正反共享同一份 position/normal/color，只镜像背面 UV */
  function sheet(front, back) {
    const fg = face(false);
    const f = new T.Mesh(fg, new T.MeshStandardMaterial({ map: front, roughness: 0.92, metalness: 0, vertexColors: true, transparent: true }));
    const b = new T.Mesh(face(true), new T.MeshStandardMaterial({ map: back, roughness: 0.92, metalness: 0, vertexColors: true, transparent: true, side: T.BackSide }));
    for (const n of ['color', 'position', 'normal']) b.geometry.setAttribute(n, fg.attributes[n]);
    for (const m of [f, b]) { m.frustumCulled = false; root.add(m); }
    return { front: f, back: b, geo: fg, p: -1, z: -1, aspect: -1, c: -1 };
  }

  const tangents = Array.from({ length: NX + 1 }, (_, col) => {
    const mid = (col + 0.5) / NX;
    return { mid, bend: 1.53 - 2.76 * mid + 0.38 * Math.sin(Math.PI * 2 * mid) };
  });

  /* 沿纸面积分切线：装订边扫过去时纸保持长度，中间拱起、远角滞后 */
  function bend(pair, p, restZ, aspect, stiff, lift, curl) {
    if (pair.p === p && pair.z === restZ && pair.aspect === aspect && pair.c === curl) return;
    pair.p = p; pair.z = restZ; pair.aspect = aspect; pair.c = curl || 0;
    const amp = (p === 0 || p === 1) ? 0 : Math.sin(p * Math.PI);
    const angle = p * Math.PI, headroom = Math.min(angle, Math.PI - angle);
    // 两端收敛弯度，且整条切线留在上半空间，纸才不会插进下面那叠
    const curve = Math.min(amp, headroom / 1.73) * stiff;
    const bulge = (curl || 0) * amp;
    const pos = pair.geo.attributes.position, col = pair.geo.attributes.color;
    for (let row = 0; row <= NY; row++) {
      const v = row / NY; let x = 0, z = 0;
      for (let i = 0; i <= NX; i++) {
        const u = i / NX, idx = row * (NX + 1) + i;
        const gutter = Math.exp(-Math.abs(x) / 0.036);
        const tint = 1 - 0.32 * gutter * (1 - amp) * (1 - amp);
        col.setXYZ(idx, tint, tint, tint);
        pos.setXYZ(idx, x, (.5 - v) * aspect + 0.038 * amp * u * u * (1 - v),
          z + restZ + (0.003 + 0.017 * (1 - gutter)) * lift + bulge * Math.sin(Math.PI * u));
        const tg = tangents[i];
        const tilt = angle + curve * (tg.bend + 0.38 * (v - 0.48) * tg.mid);
        x += Math.cos(tilt) / NX; z += Math.sin(tilt) / NX;
      }
    }
    pos.needsUpdate = true; col.needsUpdate = true; pair.geo.computeVertexNormals();
  }

  function dropSheets() {
    for (const s of sheets) {
      root.remove(s.front, s.back);
      s.front.geometry.dispose(); s.front.material.dispose(); s.back.geometry.dispose(); s.back.material.dispose();
    }
    sheets = [];
    const board = root.userData.board;
    if (board) { root.remove(board); board.geometry.dispose(); board.material.dispose(); root.userData.board = null; }
    const shadow = root.userData.shadow;
    if (shadow) { root.remove(shadow); shadow.geometry.dispose(); shadow.material.dispose(); root.userData.shadow = null; }
  }

  return {
    get ok() { return ready; },
    /* 提前建 context 并编译 shader，别让用户点下去那一帧等它 */
    init() {
      if (ready) return true;
      try {
        renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
        renderer.setClearColor(0xffffff, 0);
        renderer.domElement.style.cssText = 'position:fixed;pointer-events:none;z-index:19000;opacity:0';
        scene = new T.Scene();
        scene.add(new T.HemisphereLight(0xffffff, 0xf3ece4, 1.5));
        const key = new T.DirectionalLight(0xfff8f0, 1.3); key.position.set(-1.4, 2.2, 4.6); scene.add(key);
        const rim = new T.DirectionalLight(0xffffff, 0.45); rim.position.set(2.6, -1.2, 2.4); scene.add(rim);
        camera = new T.PerspectiveCamera(FOV, 1, 0.02, 20);
        root = new T.Group(); scene.add(root);
        cache = new Map();
        ready = true;
      } catch (e) { this.dispose(); return false; }
      return true;
    },
    /* 换书时才重建贴图与网格；同一本重复开等于零成本 */
    stage(rect, item, coverEl, pageEl, image) {
      if (!ready) return null;
      const key = `${Math.round(rect.width)}x${Math.round(rect.height)}:${item.id}:${item.cover || ''}:${item.name}`;
      if (liveKey !== key) {
        liveKey = key;
        dropSheets();
        if (cache.size > 30) { for (const t of cache.values()) t.dispose(); cache.clear(); }
        const t = (k, make) => { if (!cache.has(k)) cache.set(k, new T.CanvasTexture(make())); const x = cache.get(k); x.colorSpace = T.SRGBColorSpace; x.anisotropy = 4; return x; };
        // 纸面上不印字，只留纸的底色、斑点和装订边阴影
        const page = t('p' + key, () => sheetCanvas(rect, gradientOf(pageEl, PAGE_GRAD), .4, 1, '', 'rgba(120,90,80,.28)'));
        const plain = t('q' + key, () => sheetCanvas(rect, gradientOf(pageEl, PAGE_GRAD), .4, 1, '', 'rgba(120,90,80,.18)'));
        const jacket = t('c' + key, () => coverCanvas(rect, gradientOf(coverEl, COVER_GRAD), image));
        const liner = t('l' + key, () => sheetCanvas(rect, gradientOf(pageEl, PAGE_GRAD), .4, 1, '', null));
        const board = new T.Mesh(new T.BoxGeometry(1, rect.height / rect.width, 0.026),
          new T.MeshStandardMaterial({ map: plain, roughness: 0.95, metalness: 0 }));
        board.position.set(0.5, 0, -0.019);
        root.add(board); root.userData.board = board;
        const shadow = new T.Mesh(new T.PlaneGeometry(1, rect.height / rect.width),
          new T.MeshBasicMaterial({ map: t('s', shadowCanvas), transparent: true, depthWrite: false, opacity: 0 }));
        // 先绕 X 躺平成水平面，再绕装订边（x=0）随封面转，rotation.order 必须是 YZX
        shadow.position.set(0.5, 0, 0.012);
        shadow.rotation.order = 'YZX';
        shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 5;
        root.add(shadow); root.userData.shadow = shadow;
        // sheets[0] 内页、[1..] 扇动的软页、[3] 封面；rest 必须极小，否则 t=0 封面会比卡片大
        sheets = [
          Object.assign(sheet(page, page), { rest: -0.005, stiff: 1 }),
          ...LEAVES.map((_, i) => Object.assign(sheet(plain, plain), { rest: 0.0002 + i * 0.0022, stiff: 1 })),
          Object.assign(sheet(jacket, liner), { rest: 0.003, stiff: 0.5 }),
        ];
      }
      return { aspect: rect.height / rect.width, w: rect.width, h: rect.height };
    },
    resize(view) {
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.setSize(view.w, view.h, false);
      const s = renderer.domElement.style;
      s.width = view.w + 'px'; s.height = view.h + 'px';
      camera.aspect = view.w / view.h;
      camera.updateProjectionMatrix();
    },
    place(rect) {
      const s = renderer.domElement.style;
      s.left = rect.left + 'px'; s.top = rect.top + 'px';
    },
    /* 书本始终只占 x∈[0,1]；相机推近由 pull 控制，画面里的书会略微长大 */
    render(view, t, pull) {
      const aspect = view.aspect;
      const dist = aspect / (2 * Math.tan(FOV * Math.PI / 360)) * (1 - 0.03 * pull);
      // pull=0 时相机必须正对画面，否则 t=0 的封面和 CSS 那份会有仰角透视差
      camera.position.set(0.5, -0.05 * dist * pull, dist);
      camera.lookAt(0.5, 0, 0); camera.updateMatrixWorld();
      const cp = span(t, COVER_AT[0], COVER_AT[1]) * COVER_TARGET;
      bend(sheets[3], cp, sheets[3].rest, aspect, sheets[3].stiff, 0, 0.03);
      const shadow = root.userData.shadow;
      if (shadow) {
        const mid = Math.sin(cp * Math.PI);
        shadow.rotation.z = -cp;
        shadow.material.opacity = 0.5 * mid * Math.max(0, 1 - span(t, FADE_AT, END - FADE_AT));
      }
      for (let i = 0; i < LEAVES.length; i++) {
        const s = sheets[1 + i], [start, dur, to] = LEAVES[i];
        const p = clamp01(span(t, start, dur)) * to;
        // 静止时软页被封面挡住，p 太小就不必重算几何
        const show = p > 0.01;
        s.front.visible = s.back.visible = show;
        if (show) bend(s, p, s.rest, aspect, s.stiff, 1, 0.05);
      }
      bend(sheets[0], 0, sheets[0].rest, aspect, 1, 1, 0);
      renderer.render(scene, camera);
    },
    /* 只建 context 不算预热：shader 要真的渲染过才会编译，这里拿一张 2px 白图先跑一遍 */
    warm() {
      if (!ready) return;
      const c = document.createElement('canvas'); c.width = c.height = 2;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 2, 2);
      const tx = new T.CanvasTexture(c);
      const s = sheet(tx, tx);
      renderer.setSize(2, 2, false);
      camera.position.set(0.5, 0, 4); camera.lookAt(0.5, 0, 0); camera.updateMatrixWorld();
      bend(s, 0.3, 0, 4 / 3, 1, 1);
      renderer.render(scene, camera);
      root.remove(s.front, s.back);
      s.front.geometry.dispose(); s.front.material.dispose();
      s.back.geometry.dispose(); s.back.material.dispose();
      tx.dispose();
    },
    /* WebKit 有时 rAF 照跑但 GPU 只回全透明像素 */
    hasPaper() {
      const gl = renderer.getContext(), px = new Uint8Array(4);
      if (gl.isContextLost()) return false;
      gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px[3] > 0;
    },
    show() { document.body.appendChild(renderer.domElement); },
    opacity(v) { renderer.domElement.style.opacity = v; },
    hide() { renderer.domElement.remove(); },
    dispose() {
      if (!ready) return;
      ready = false; liveKey = '';
      try { dropSheets(); } catch (e) {}
      if (cache) for (const t of cache.values()) t.dispose();
      cache?.clear();
      renderer.domElement.remove();
      renderer.dispose(); renderer.forceContextLoss();
    }
  };
};

const W = world();
let playing = null, idleOff = null, canDo = null;

/* 探针用完立刻交还，浏览器对同时存活的 WebGL context 有数量上限 */
function capable() {
  if (canDo === null) {
    canDo = false;
    try {
      const gl = document.createElement('canvas').getContext('webgl2') ||
                 document.createElement('canvas').getContext('webgl');
      if (gl) { canDo = true; gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    } catch (e) { canDo = false; }
  }
  return canDo && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* 自定义封面直接用原图，不走截屏，省掉最贵的那一步 */
async function loadCover(card) {
  const el = card.querySelector('.wb-cover.has-custom-cover .wb-cover-image');
  const url = el && /url\("?([^"')]+)"?\)/.exec(getComputedStyle(el).backgroundImage || '');
  if (!url) return null;
  const img = new Image();
  img.src = url[1];
  try { await img.decode(); } catch (e) { return null; }
  return img.naturalWidth ? img : null;
}

window.WorldBookOpen = {
  /* 世界书首页铺好之后再预热；用户不会点得比这更快 */
  prewarm() {
    if (!capable() || W.ok || playing) return;
    const run = () => { if (!playing && !W.ok && W.init()) W.warm(); };
    'requestIdleCallback' in window ? requestIdleCallback(run, { timeout: 1200 }) : setTimeout(run, 300);
  },
  cancel() { if (playing) playing.stop(); },
  /* 返回 false 表示接管失败，调用方走原来的 CSS 路径 */
  play(card, item, done) {
    if (playing || !capable() || !W.init()) return false;
    const rect = card.getBoundingClientRect();
    if (rect.width < 44 || rect.height < 44) return false;
    const coverEl = card.querySelector('.wb-cover');
    const pageEl = card.querySelector('.wb-book-page');
    if (!coverEl || !pageEl) return false;

    let stopped = false, swapped = false, raf = 0, frames = 0, onScroll = null;
    const detach = () => { if (onScroll) { window.removeEventListener('scroll', onScroll, true); onScroll = null; } };
    const restore = () => {
      stopped = true;
      cancelAnimationFrame(raf);
      detach();
      W.hide(); W.opacity(0);
      coverEl.style.visibility = ''; pageEl.style.visibility = '';
      playing = null;
      clearTimeout(idleOff);
      // 用完不占着 context：再开一本时重建，闲置一分钟才释放
      idleOff = setTimeout(() => { if (!playing) W.dispose(); }, 60000);
    };
    const bail = () => { restore(); if (!swapped) { swapped = true; done(); } };

    playing = { stop: bail };

    loadCover(card).then(image => {
      if (stopped) return;
      try {
        const box = card.getBoundingClientRect();
        if (!card.isConnected || box.width < 44) return bail();
        const view = W.stage(box, item, coverEl, pageEl, image);
        if (!view) return bail();
        coverEl.style.visibility = 'hidden'; pageEl.style.visibility = 'hidden';
        // 先挂到 body 再定尺寸：canvas 游离时 setSize 可能算出错误的绘制缓冲
        W.show(); W.resize(view); W.place(box); W.opacity(1);
        // 列表一重建会连卡片一起换掉，所以图层挂在 body 上、位置冻结，靠淡出收尾
        onScroll = () => { if (card.isConnected) W.place(card.getBoundingClientRect()); };
        window.addEventListener('scroll', onScroll, true);

        const t0 = performance.now();
        const tick = () => {
          if (stopped) return;
          const t = performance.now() - t0;
          if (++frames === 4 && !window.__wbForcePaper && !W.hasPaper()) return bail();   // WebKit 可能只回全透明像素
          if (!swapped && t >= SWAP_AT) { swapped = true; done(); }
          try { W.render(view, t, Math.sin(clamp01(t / END) * Math.PI)); }
          catch (e) { return bail(); }
          if (t >= FADE_AT) W.opacity(Math.max(0, 1 - (t - FADE_AT) / (END - FADE_AT)));
          if (t < END) raf = requestAnimationFrame(tick);
          else restore();
        };
        raf = requestAnimationFrame(tick);
      } catch (e) { bail(); }
    }, bail);
    return true;
  }
};
