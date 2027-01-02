/* glass-a.js — A 模式（Claude 风）的输入条与发送键接上玻璃引擎。
 *
 * 材质来源：bilalgursen/liquid-glass（MIT）
 *   .a-composer → GlassInput（glass-input.tsx）的字段玻璃：clear 材质，
 *                 tint .74 / blur 3.5，OPTICS 与 GlassSearch 完全同值；
 *                 形状按用户要求保持不变（24 圆角、原内边距、高度随文字长）。
 *   #a-send     → GlassButton（glass-button.tsx）的整块玻璃：clear，悬停微鼓、
 *                 按下长大（引擎的 press 弹簧）。
 *
 * 单形状、单画布、自己节流快照（背景 DOM 若有动画，整页 drawDom 每帧跑一次
 * 会直接卡住 —— 见 20261209 搜索栏那轮的教训）。
 * 需要 LGEngine + LGDom 先加载；无 WebGL2 时 attach 不接管，保留原来的 CSS 外观。
 */
(function () {
  'use strict';
  var E = window.LGEngine, D = window.LGDom;
  if (!E || !D) return;

  var DESIGN = E.DESIGN_HEIGHT;
  var clamp = function (v, a, b) { return E.clamp(v, a === undefined ? 0 : a, b === undefined ? 1 : b); };
  var lerp = E.lerp;

  /* GlassButton 的按下弹簧（与液态玻璃按钮同款）；悬停不放大，保证和发送键始终等大 */
  var PRESS_SCALE = 1.08, HOVER_GROW = 0;

  /* glass-input.tsx 的 OPTICS：与 glass-search 同一套字段玻璃 */
  var FIELD_OPTICS = {
    inner: 0.25, reflection: 0.25, caustic: 0.25, rim: 0.75, mirror: 0.25,
    saturation: 2, outlineAlpha: 0.13, outlineWidth: 0.85
  };

  var CSS =
    '.ag-host{position:relative;isolation:isolate}\n' +
    '.ag-host>canvas[data-glass-canvas]{position:absolute;z-index:-1;max-width:none;pointer-events:none}\n' +
    /* 滚动中：五块玻璃的画布先藏起来，改用浏览器自带的实时背景模糊（顶栏三颗 + 输入条）。
       原生 backdrop-filter 跟着页面逐帧更新，不会卡着旧文字，也不会像冻结画布那样出现鬼影；
       停手 180ms 后再交回液态玻璃引擎重画折射与高光。 */
    '.ag-host.ag-scroll-mask>canvas[data-glass-canvas]{opacity:0 !important}\n' +
    'body.a-mode #a-app .a-header .a-iconbtn.ag-scroll-mask[data-glass-ready],' +
    'body.a-mode #a-app .a-header .a-title.ag-scroll-mask[data-glass-ready]{' +
      'background:radial-gradient(130% 130% at 20% 0%,rgba(255,255,255,.24) 0%,rgba(255,255,255,0) 58%),rgba(255,255,255,.08) !important;' +
      '-webkit-backdrop-filter:blur(12px) saturate(180%) brightness(1.03) !important;' +
      'backdrop-filter:blur(12px) saturate(180%) brightness(1.03) !important;' +
      'border-color:transparent !important;' +
      'box-shadow:inset 1.5px 1.5px 1px -1px rgba(255,255,255,.9),inset -1.5px -1.5px 1px -1px rgba(255,255,255,.5),inset 0 0 0 .5px rgba(255,255,255,.28),0 0 0 .5px rgba(0,0,0,.05),0 5px 18px rgba(0,0,0,.07) !important;' +
      'transition:none !important}\n' +
    'body.a-mode #a-app .a-header .a-iconbtn.ag-scroll-mask[data-glass-ready][data-glass-tone="dark"],' +
    'body.a-mode #a-app .a-header .a-title.ag-scroll-mask[data-glass-ready][data-glass-tone="dark"]{' +
      'background:radial-gradient(130% 130% at 20% 0%,rgba(255,255,255,.14) 0%,rgba(255,255,255,0) 58%),rgba(34,36,42,.28) !important;' +
      '-webkit-backdrop-filter:blur(12px) saturate(160%) brightness(.96) !important;' +
      'backdrop-filter:blur(12px) saturate(160%) brightness(.96) !important}\n' +
    'body.a-mode #a-app .a-composer.ag-scroll-mask[data-glass-ready]{' +
      'background:radial-gradient(130% 130% at 20% 0%,rgba(255,255,255,.22) 0%,rgba(255,255,255,0) 58%),rgba(255,255,255,.08) !important;' +
      '-webkit-backdrop-filter:blur(14px) saturate(180%) brightness(1.03) !important;' +
      'backdrop-filter:blur(14px) saturate(180%) brightness(1.03) !important;' +
      'border:none !important;' +
      'box-shadow:var(--lg-edge-b, inset 1.5px 1.5px 1px -1px rgba(255,255,255,.95), inset -1.5px -1.5px 1px -1px rgba(255,255,255,.55), inset 0 0 0 .5px rgba(255,255,255,.30), 0 0 0 .5px rgba(0,0,0,.06), 0 6px 24px rgba(0,0,0,.08)) !important;' +
      'transition:none !important}\n' +
    'body.a-mode #a-app .a-composer.ag-scroll-mask[data-glass-ready][data-glass-tone="dark"]{' +
      'background:radial-gradient(130% 130% at 20% 0%,rgba(255,255,255,.14) 0%,rgba(255,255,255,0) 58%),rgba(34,36,42,.28) !important;' +
      '-webkit-backdrop-filter:blur(14px) saturate(160%) brightness(.96) !important;' +
      'backdrop-filter:blur(14px) saturate(160%) brightness(.96) !important}\n' +
    /* 底栏发送键 / 星芒键浮在已经实时模糊的输入条上：滚动中只用轻量玻璃片，
       不再叠第二层 backdrop-filter（iOS 上嵌套 backdrop 容易发白），图标和位置保持原样 */
    'body.a-mode #a-app button.a-send.ag-scroll-mask[data-glass-ready],' +
    'body.a-mode #a-app button.a-reply-trigger.ag-scroll-mask[data-glass-ready]{' +
      'background:radial-gradient(130% 130% at 30% 20%,rgba(255,255,255,.30) 0%,rgba(255,255,255,0) 62%),rgba(255,255,255,.06) !important;' +
      '-webkit-backdrop-filter:none !important;backdrop-filter:none !important;' +
      'box-shadow:inset 0 0 0 .5px rgba(255,255,255,.36),0 3px 10px rgba(0,0,0,.08) !important;' +
      'transition:none !important}\n' +
    'body.a-mode #a-app button.a-send.ag-scroll-mask[data-glass-ready][data-glass-tone="dark"],' +
    'body.a-mode #a-app button.a-reply-trigger.ag-scroll-mask[data-glass-ready][data-glass-tone="dark"]{' +
      'background:radial-gradient(130% 130% at 30% 20%,rgba(255,255,255,.16) 0%,rgba(255,255,255,0) 62%),rgba(34,36,42,.24) !important}\n';
  if (!document.getElementById('ag-style')) {
    var st = document.createElement('style');
    st.id = 'ag-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  var FIELD = {
    pad: 40, padTop: 20, padBottom: 30,
    tint: 0.74, blur: 3.5, frostMix: 1,
    shadow: 0, shadowSoft: 26, shadowOff: 10,
    strength: 1,
    refract: 0, dispersion: 0,
    bevelCap: 22,
    springs: false,
    /* 输入条展开成高功能栏后，沿左右长边的边缘高光会被拉成一整条白色竖边；
       输入条这块玻璃去掉 rim 高光，避免和液态玻璃质感违和。 */
    optics: { rim: 0 }
  };

  /* 背后有画面（聊天壁纸 / 气象图层）时，同一个 GlassInput 换成"清透"参数：
     官方把 tint .74 / blur 3.5 落在白底页面上是磨砂白，搁在照片上就成了一块白板；
     这里把覆盖底色的 tint 压到 .18、磨砂 blur 提到 7 —— 只有隐约的模糊画面透上来。 */
  var FIELD_CLEAR = { tint: 0.16, blur: 2.5 };

  var BUTTON = {
    pad: 26, padTop: 14, padBottom: 46,
    tint: 0, blur: 0, frostMix: 1,
    shadow: 0.10, shadowSoft: 26, shadowOff: 12,
    strength: 1,
    refract: 44, dispersion: 0.12,
    bevelDesign: 0.42,
    round: true,
    springs: true
  };

  /* 顶栏角色名胶囊：同 GlassButton 材质，只是形状按胶囊圆角走 */
  var PILL = {
    pad: 26, padTop: 14, padBottom: 46,
    tint: 0, blur: 0, frostMix: 1,
    shadow: 0.10, shadowSoft: 26, shadowOff: 12,
    strength: 1,
    refract: 44, dispersion: 0.12,
    bevelDesign: 0.42,
    round: false,
    springs: true
  };

  /* ── 共享背景快照（20261226 液态玻璃提速）───────────────────────────────
     以前 5 块玻璃（菜单键 / 角色名胶囊 / 更多键 / 输入栏 / 发送键）各自
     D.drawDom(document.body, …) 把整机一万多个元素扫一遍拍一张图；进聊天、
     换行、键盘弹起时同一帧会连拍 5 次。现在同一帧只拍一份：根只取 #a-app
     （玻璃背后的壁纸、气泡都在这棵子树里），5 块玻璃各自按自己的位置裁一块。 */
  var aViews = [], aEngine = null;
  function makeShared() {
    return { canvas: document.createElement('canvas'), ctx: null, w: 0, h: 0, dpr: 0, ox: 0, oy: 0, at: 0, stale: true, wakeT: 0 };
  }
  var shared = makeShared();       // 整屏快照：底部输入条 / 发送键用（滚动中冻结，停手后再补）
  var sharedTop = makeShared();    // 顶部窄带快照：顶栏玻璃解冻后重画时只拍这一小条

  function markAll() {
    for (var i = 0; i < aViews.length; i++) { aViews[i].dirty = true; aViews[i].repaint = true; }
    try { if (aEngine) aEngine.wake(); } catch (e) { /* ignore */ }
  }

  function sharedSnapshot(mode) {
    var topOnly = mode === 'top';
    var sh = topOnly ? sharedTop : shared;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var app = document.getElementById('a-app');
    if (!app) return null;
    var ar = app.getBoundingClientRect();
    var ox = ar.left, oy = ar.top;
    var vw = Math.max(2, ar.width), vh = Math.max(2, ar.height);
    if (topOnly) {
      /* 顶部三颗玻璃的绘制盒最多延伸到 header 下方 46px；只拍这一条窄带，
         滚动时每帧重拍的范围很小，不会像整屏快照那样拖慢滚动。 */
      var band = 0;
      for (var k = 0; k < aViews.length; k++) {
        var av = aViews[k];
        if (av.glassTop && av.bandBottom) band = Math.max(band, av.bandBottom - oy + 2);
      }
      vh = Math.min(vh, Math.max(96, band));
    }
    var cw = Math.max(2, Math.round(vw * dpr)), ch = Math.max(2, Math.round(vh * dpr));
    if (!sh.ctx) sh.ctx = sh.canvas.getContext('2d');
    if (!sh.ctx) return null;
    if (sh.w !== cw || sh.h !== ch || sh.dpr !== dpr || sh.ox !== ox || sh.oy !== oy) {
      sh.w = cw; sh.h = ch; sh.dpr = dpr; sh.ox = ox; sh.oy = oy;
      sh.canvas.width = cw; sh.canvas.height = ch;
      sh.stale = true;
    }
    if (sh.stale) {
      sh.stale = false;
      sh.at = performance.now();
      var c2 = sh.ctx;
      c2.setTransform(1, 0, 0, 1, 0, 0);
      c2.clearRect(0, 0, cw, ch);
      c2.setTransform(dpr, 0, 0, dpr, 0, 0);
      var region = { left: ox, top: oy, right: ox + vw, bottom: oy + vh };
      try {
        D.drawDom(c2, app, {
          origin: { left: ox, top: oy },
          region: region,
          pinnedIn: region,
          /* 底栏的发送键 / 触发回复星芒键永远不进背景快照：两颗玻璃只隔 6px，
             星芒镜片不能采到相邻发送键（也不让发送键采到星芒），否则会透出邻居的月牙倒影。
             除了 .ag-host，再按按钮类名兜底，防止挂玻璃/刷新瞬间某个键暂时还没加 ag-host。 */
          skip: function (el) {
            return !!(el && el.classList && (el.classList.contains('ag-host') || el.classList.contains('a-send') || el.classList.contains('a-reply-trigger') || el.classList.contains('a-header') || el.hasAttribute('data-glass-canvas') || el.hasAttribute('data-glass-skip')));
          },
          onStale: function () {
            sh.stale = true;
            /* 背景一直在动（光标 / 打字点 / 粒子）时别每帧唤醒：200ms 一次够看 */
            var t = performance.now();
            if (t - sh.wakeT > 200) { sh.wakeT = t; markAll(); }
          }
        });
      } catch (e) { /* ignore */ }
    }
    return sh;
  }

  /* ── 滚动节奏（20270102 再改）：滚动中五块玻璃都不跑 WebGL 引擎重绘，
     画布统一藏起来，全部交给浏览器自带的实时背景模糊/玻璃片跟着页面动；
     这样不会卡着旧一帧的文字，也不会把按钮冻成一块白。停手 180ms 后再
     统一补一帧快照、交回液态玻璃引擎重画真正的折射与高光。 ── */
  var freezeTimer = 0, freezeUntil = 0;
  function unfreezeAll() {
    freezeTimer = 0;
    var now = performance.now();
    if (now < freezeUntil) { freezeTimer = setTimeout(unfreezeAll, Math.max(20, freezeUntil - now)); return; }
    for (var j = 0; j < aViews.length; j++) {
      var v = aViews[j];
      if (v.glassMask) v.el.classList.remove('ag-scroll-mask');
      if (v.__ioFrozen) continue;
      if (v.remeasure) v.remeasure();
      v.frozen = false; v.dirty = true; v.repaint = true;
    }
    shared.stale = true;
    sharedTop.stale = true;
    try { if (aEngine) aEngine.wake(); } catch (e) { /* ignore */ }
  }
  function freezeAll(ms) {
    freezeUntil = Math.max(freezeUntil, performance.now() + ms);
    if (freezeTimer) return;
    for (var i = 0; i < aViews.length; i++) {
      var v = aViews[i];
      if (v.glassMask && !v.__ioFrozen) v.el.classList.add('ag-scroll-mask');
      v.frozen = true;
    }
    freezeTimer = setTimeout(unfreezeAll, ms);
  }
  var freezeBound = false;
  function bindFreeze() {
    if (freezeBound) return;
    freezeBound = true;
    document.addEventListener('scroll', function (e) {
      var t = e.target;
      if (t && t.nodeType === 1 && (t.id === 'a-log' || (t.closest && t.closest('#a-log')))) {
        freezeAll(180);
      }
    }, true);
    document.addEventListener('touchmove', function (e) {
      var t = e.target;
      if (t && t.nodeType === 1 && t.closest && t.closest('#a-log')) {
        freezeAll(180);
      }
    }, { passive: true, capture: true });
  }

  /* ── 位置重测（20270101）：键盘收起、输入条长高、窗口/可视区变化时，
     #a-app 和底栏会移动，但按钮自己的尺寸不变、ResizeObserver 不触发；
     玻璃若继续按旧坐标裁背景，就会把聊天文字错裁进底栏和星芒按钮里。
     这里统一监听外壳/底栏尺寸和可视区变化，把所有玻璃的位置重测并重画。 ── */
  var layoutBound = false, layoutApp = null, layoutRaf = 0;
  function remeasureAll() {
    for (var i = 0; i < aViews.length; i++) {
      var v = aViews[i];
      if (v.remeasure) v.remeasure();
      if (v.frozen || v.__ioFrozen) continue;
      v.dirty = true; v.repaint = true;
    }
    shared.stale = true;
    sharedTop.stale = true;
    try { if (aEngine) aEngine.wake(); } catch (e) { /* ignore */ }
  }
  function scheduleRemeasure() {
    if (layoutRaf) return;
    layoutRaf = requestAnimationFrame(function () {
      layoutRaf = 0;
      remeasureAll();
    });
  }
  function bindLayoutSync() {
    if (layoutBound) return;
    layoutBound = true;
    var app = document.getElementById('a-app');
    if (app) {
      layoutApp = app;
      if (typeof ResizeObserver !== 'undefined') {
        var ro = new ResizeObserver(scheduleRemeasure);
        ro.observe(app);
        var comp = app.querySelector('.a-composer');
        if (comp) ro.observe(comp);
        var foot = app.querySelector('.a-foot');
        if (foot) ro.observe(foot);
      }
    }
    window.addEventListener('resize', scheduleRemeasure, { passive: true });
    window.addEventListener('orientationchange', scheduleRemeasure, { passive: true });
    if (window.visualViewport) {
      try {
        window.visualViewport.addEventListener('resize', scheduleRemeasure, { passive: true });
        window.visualViewport.addEventListener('scroll', scheduleRemeasure, { passive: true });
      } catch (e) { /* ignore */ }
    }
  }

  function attach(host, cfg) {
    if (!host || host.dataset.agAttached != null) return null;
    var engine = E.getGlassEngine();
    if (!engine) return null;
    host.dataset.agAttached = '1';
    host.classList.add('ag-host');

    var canvas = document.createElement('canvas');
    canvas.setAttribute('data-glass-canvas', '');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.width = '0';
    canvas.style.height = '0';
    host.insertBefore(canvas, host.firstChild);
    var ctx = canvas.getContext('2d');
    if (!ctx) { delete host.dataset.agAttached; host.classList.remove('ag-host'); return null; }

    var w = 0, h = 0, hostLeft = 0, hostTop = 0;
    var measureRetry = 0, measureRetryCount = 0;
    var box = { l: 0, t: 0, w: 0, h: 0 };
    var shape = { hx: 0, hy: 0, r: 0 };
    var surface = [1, 1, 1], ink = [1, 1, 1], color = [1, 1, 1];
    var picLift = false;
    var radius = 0;
    var page = { canvas: document.createElement('canvas'), ctx: null, key: '', uploaded: '' };
    var ready = false, snapT = 0, wakeT = 0;
    var press = { x: 0, v: 0 }, growX = { x: 0, v: 0 }, growY = { x: 0, v: 0 };
    var pressed = false, hovered = false;

    /* ── 尺寸 ── */
    function measure() {
      var r = host.getBoundingClientRect();
      /* 入场缩放动画期间 rect 带 transform（比布局框小）：这时保留上一次的布局坐标，别把错位坐标记下来。
         容差放到 1.2px：offsetWidth 是取整值，标题胶囊这类带小数宽度（82.5 vs 83）不能被误判成缩放动画。 */
      var fit = Math.abs(r.width - host.offsetWidth) < 1.2 && Math.abs(r.height - host.offsetHeight) < 1.2;
      if (fit) {
        measureRetryCount = 0;
        hostLeft = r.left; hostTop = r.top;
      } else if (!measureRetry && measureRetryCount < 10) {
        /* 挂载时刚好在播放入场动画（比如星芒键延迟挂玻璃）：等动画快结束时补测，别把 0,0 或缩放位置留在缓存里 */
        measureRetryCount++;
        measureRetry = setTimeout(function () {
          measureRetry = 0;
          if (!host.isConnected || host.dataset.agAttached == null) return;
          measure();
          view.dirty = true;
          view.repaint = true;
          try { engine.wake(); } catch (e) { /* ignore */ }
        }, 120);
      }
      var w2 = host.clientWidth, h2 = host.clientHeight;
      if (w2 === w && h2 === h && box.w > 0) {
        view.bandBottom = hostTop + box.t + box.h;
        applyShape();
        return;
      }
      w = w2; h = h2;
      box = { l: -cfg.pad, t: -cfg.padTop, w: w + cfg.pad * 2, h: h + cfg.padTop + cfg.padBottom };
      if (view) {
        view.glassTop = !!(host.closest && host.closest('.a-header'));
        /* 滚动中所有玻璃（含角色名胶囊、发送键、星芒键）都换成实时轻量玻璃：
           胶囊以前保持旧画布不动，页面一滑就会透出卡住的旧文字，现在也一起切。 */
        view.glassMask = true;
        view.bandBottom = hostTop + box.t + box.h;
      }
      var cs = getComputedStyle(host);
      radius = parseFloat(cs.borderTopLeftRadius) || 0;
      applyShape();
      /* 只是自己尺寸变了：不用重拍背景，paint 里按新框重新裁一块就够 */
      view.dirty = true;
      engine.wake();
    }

    function applyShape() {
      var k = lerp(1, PRESS_SCALE, clamp(press.x, -0.12, 1.15));
      shape.hx = Math.max(0.5, (w / 2) * k + h * HOVER_GROW * growX.x);
      shape.hy = Math.max(0.5, (h / 2) * k + h * HOVER_GROW * growY.x);
      shape.r = cfg.round ? Math.min(shape.hx, shape.hy) : Math.min(radius || 24, shape.hx, shape.hy);
    }


    /* ── 镜片 ── */
    /* 玻璃后面有没有画面（聊天壁纸 / 气象图层）：决定用磨砂白还是清透材质 */
    function onPicture() {
      var el = document.getElementById('a-bgimg');
      var on = !!(el && el.classList.contains('on'));
      var cb = document.body ? document.body.classList : null;
      return on || (cb ? (cb.contains('aw-live') || cb.contains('aw-look')) : false);
    }

    /* 气象 look 是 iframe，页面快照画不到 iframe 里的画面：直接把那一帧的底图铺进快照 */
    var frameImg = { src: '', img: null, ready: false };
    var frameGeo = { src: '', at: 0, ok: false, bx: 0, by: 0, bw: 0, bh: 0, dw: 0, dh: 0, filt: 'none' };
    /* 气象图层刚挂上时 iframe 里还没图：过一会儿再看一眼，最多试 10 次就停，免得一直重画 */
    var framePollState = { tries: 0, at: 0, timer: 0 };

    function framePollTick() {
      if (framePollState.tries > 12) return;
      var now = performance.now();
      if (now - framePollState.at < 400) return;
      framePollState.at = now;
      framePollState.tries++;
      if (framePollState.timer) return;
      framePollState.timer = setTimeout(function () {
        framePollState.timer = 0;
        page.uploaded = ''; view.dirty = true; view.repaint = true; engine.wake();
      }, 300);
    }

    var frameWatchEl = null;
    function frameWatch() {
      var look = document.getElementById('a-weather-look');
      if (!look || look === frameWatchEl) return;
      frameWatchEl = look;
      look.addEventListener('load', function () {
        framePollState.tries = 0;
        setTimeout(function () { page.uploaded = ''; view.dirty = true; view.repaint = true; engine.wake(); }, 80);
        setTimeout(function () { page.uploaded = ''; view.dirty = true; view.repaint = true; engine.wake(); }, 700);
      });
    }

    function framePoll() {
      var cb = document.body ? document.body.classList : null;
      if (!cb || (!cb.contains('aw-live') && !cb.contains('aw-look'))) return;
      framePollTick();
    }

    var frameUrlCache = { at: 0, url: '' };

    function frameSrc() {
      /* 读 iframe 里的样式会碰到它的布局，300ms 内直接复用上次的结果 */
      var now = performance.now();
      if (now - frameUrlCache.at < 300) return frameUrlCache.url;
      frameUrlCache.at = now;
      frameUrlCache.url = frameSrcNow();
      return frameUrlCache.url;
    }

    function frameSrcNow() {
      var look = document.getElementById('a-weather-look');
      if (!look || look.style.display === 'none') return '';
      var d = null;
      try { d = look.contentDocument; } catch (e) { return ''; }
      if (!d) return '';
      var bgEl = d.getElementById('bg');
      var win = d && d.defaultView;
      if (!bgEl || !win) return '';
      var bi = win.getComputedStyle(bgEl).backgroundImage || '';
      var m = /url\("?(.+?)"?\)/.exec(bi);
      return m ? m[1] : '';
    }

    function frameShot(c2, region) {
      var look = document.getElementById('a-weather-look');
      if (!look) return false;
      var url = frameSrc();
      if (!url) { framePoll(); return false; }
      var d = look.contentDocument;
      if (frameImg.src !== url) {
        frameImg = { src: url, img: new Image(), ready: false };
        frameImg.img.onload = function () {
          frameImg.ready = true;
          page.uploaded = ''; view.dirty = true; view.repaint = true; engine.wake();
        };
        frameImg.img.crossOrigin = 'anonymous';
        frameImg.img.src = url;
        return false;
      }
      var im = frameImg.img;
      if (!frameImg.ready || !im.naturalWidth) { framePoll(); return false; }
      /* 几何（iframe 里量一圈要读布局）最多 400ms 量一次，其余时候用上次的 */
      var now = performance.now();
      var geo = frameGeo;
      if (geo.src !== url || now - geo.at > 400) {
        geo.src = url;
        geo.at = now;
        geo.ok = false;
        try {
          var ir = look.getBoundingClientRect();
          var bgEl = d.getElementById('bg');
          var win = d.defaultView;
          /* 用 iframe 里的真实盒子（含 transform）对齐，别自己猜 inset */
          var r2 = bgEl.getBoundingClientRect();
          var tr = win.getComputedStyle(bgEl);
          geo.filt = tr.filter || 'none';
          /* 盒子的 rect 已经把祖先的 transform / 视差算进去了，直接拿它当绘制框 */
          geo.bw = Math.max(2, r2.width);
          geo.bh = Math.max(2, r2.height);
          geo.bx = ir.left + r2.left;
          geo.by = ir.top + r2.top;
          var sc = Math.max(geo.bw / im.naturalWidth, geo.bh / im.naturalHeight);
          geo.dw = im.naturalWidth * sc;
          geo.dh = im.naturalHeight * sc;
          geo.ok = true;
        } catch (e) { /* 量不到就保持上次 */ }
      }
      if (!geo.ok) { framePoll(); return false; }
      try {
        if (geo.filt && geo.filt !== 'none') c2.filter = geo.filt;
        c2.drawImage(im, geo.bx + (geo.bw - geo.dw) / 2 - region.left, geo.by + (geo.bh - geo.dh) / 2 - region.top, geo.dw, geo.dh);
        c2.filter = 'none';
        framePollState.tries = 0;
      } catch (e) { try { c2.filter = 'none'; } catch (e2) {} return false; }
      return true;
    }

    /* 壁纸上下两段的亮度（同一张图只算一次）：玻璃透了之后，字色和玻璃明暗必须跟着画面走 */
    var picLum = { src: null, top: 1, bottom: 1 };

    function samplePic() {
      var el = document.getElementById('a-bgimg');
      var src = el && el.dataset ? (el.dataset.bg || '') : '';
      if (!src) src = frameSrc();
      if (!src) { picLum = { src: null, top: 1, bottom: 1 }; return picLum; }      if (picLum.src === src) return picLum;
      picLum = { src: src, top: 1, bottom: 1 };
      try {
        var img = new Image();
        img.onload = function () {
          try {
            var c = document.createElement('canvas');
            c.width = 20; c.height = 20;
            var g = c.getContext('2d');
            g.drawImage(img, 0, 0, 20, 20);
            var d = g.getImageData(0, 0, 20, 20).data;
            var sT = 0, nT = 0, sB = 0, nB = 0;
            for (var y = 0; y < 20; y++) {
              for (var x = 0; x < 20; x++) {
                var i = (y * 20 + x) * 4;
                var l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
                if (y < 4) { sT += l; nT++; } else if (y > 14) { sB += l; nB++; }
              }
            }
            picLum = { src: src, top: nT ? sT / nT : 1, bottom: nB ? sB / nB : 1 };
            view.dirty = true;
            engine.wake();
          } catch (e) { /* 跨域图污染画布：维持浅色 */ }
        };
        img.src = src;
      } catch (e) { /* ignore */ }
      return picLum;
    }

    function buildLens(refresh) {
      if (w < 2 || h < 2) return null;
      if (refresh) {
        var s = engine.resolveColor(E.surfaceColorOf(host.parentElement));
        surface = [s[0], s[1], s[2]];
        var lum = 0.2126 * surface[0] + 0.7152 * surface[1] + 0.0722 * surface[2];
        /* 壁纸在下面时，明暗改按壁纸算：玻璃已经透了，字色得跟着画面走。
           底部输入条 / 发送键 / 星芒键按壁纸下半段，顶栏三颗按上半段；
           发送键等 GlassButton 也要跟着壁纸走，否则深色壁纸上玻璃变暗、图标还是深色。 */
        picLift = false;
        if (onPicture()) {
          var pl = samplePic();
          if (pl.src) {
            if (cfg.springs) {
              var ar = document.getElementById('a-app');
              var appH = ar ? ar.getBoundingClientRect().height : (window.innerHeight || 844);
              var hr = host.getBoundingClientRect();
              var cy = hr.top + hr.height / 2;
              lum = cy < appH * 0.35 ? pl.top : pl.bottom;
              /* 深色壁纸上的玻璃按钮不要压成一整块纯黑：跟输入条一样留一层很淡的磨砂白，
                 让按钮仍是通透的深灰玻璃，白色箭头和浅色边缘都能看清 */
              picLift = lum <= 0.5;
            } else {
              lum = pl.bottom;
            }
          }
        }
        ink = lum > 0.5 ? [1, 1, 1] : [0, 0, 0];
        color = E.mixRgb(ink, [1, 1, 1], (cfg.springs && !picLift) ? 0 : 0.86);
        host.dataset.glassTone = lum > 0.5 ? 'light' : 'dark';
      }
      var clearPic = onPicture() && (!cfg.springs || picLift);
      var picFrost = cfg.springs ? 0.22 : FIELD_CLEAR.tint;
      var opt = cfg.optics || {};
      var optics = {
        rim: opt.rim != null ? opt.rim : FIELD_OPTICS.rim,
        inner: opt.inner != null ? opt.inner : FIELD_OPTICS.inner,
        reflection: opt.reflection != null ? opt.reflection : FIELD_OPTICS.reflection,
        caustic: opt.caustic != null ? opt.caustic : FIELD_OPTICS.caustic,
        saturation: opt.saturation != null ? opt.saturation : FIELD_OPTICS.saturation,
        outlineAlpha: opt.outlineAlpha != null ? opt.outlineAlpha : FIELD_OPTICS.outlineAlpha,
        outlineWidth: opt.outlineWidth != null ? opt.outlineWidth : FIELD_OPTICS.outlineWidth
      };
      var bh = shape.hy * 2;
      return {
        left: box.l,
        top: box.t,
        width: box.w,
        height: box.h,
        unit: bh / DESIGN,
        cx: w / 2 - box.l,
        cy: h / 2 - box.t,
        hx: shape.hx,
        hy: shape.hy,
        radius: shape.r || Math.min(w, h) / 2,
        bodyX: 0,
        bevel: cfg.bevelDesign ? Math.max(2, DESIGN * cfg.bevelDesign) : Math.max(2, Math.min(bh * 0.42, cfg.bevelCap || 22)),
        shadow: cfg.shadow,
        shadowSoftness: cfg.shadowSoft,
        shadowOffset: cfg.shadowOff,
        shadowFlush: cfg.shadowFlush,
        strength: cfg.strength,
        color: color,
        border: cfg.springs ? undefined : [0, 0, 0],
        borderAlpha: cfg.springs ? undefined : optics.outlineAlpha,
        borderWidth: cfg.springs ? undefined : optics.outlineWidth,
        surface: surface,
        edgeClear: 0.2,
        cursorLight: true,
        pointerLight: true,
        screenX: hostLeft + w / 2,
        screenY: hostTop + h / 2,
        scale: 1,
        tune: {
          rim: optics.rim, inner: optics.inner, reflection: optics.reflection,
          caustic: optics.caustic, saturation: cfg.springs ? 1 : optics.saturation,
          bendCurve: 1.6, bendDepth: 1, frostEdge: 1, fresnel: 1
        },
        refraction: {
          paint: paint,
          refract: cfg.refract,
          magnify: 0,
          dispersion: cfg.dispersion,
          blurCenter: 0.35,
          blurEdge: 2.2,
          frost: clearPic ? picFrost : cfg.tint,
          blur: clearPic ? FIELD_CLEAR.blur : cfg.blur,
          blurMix: cfg.frostMix,
          radial: 0
        }
      };
    }

    /* ── 背后的页面：从共享大快照里裁自己这一小块（20261226）──
       整页只在共享快照变脏时重拍一次，这里每次只做 drawImage 裁剪 + 气象底图 */
    function paint(back) {
      frameWatch();
      /* 裁背景前再核一次位置：底栏/按钮被键盘或输入框顶动过，但恰好没赶上上面的重测时，这里兜底 */
      var pr = host.getBoundingClientRect();
      if (Math.abs(pr.width - host.offsetWidth) < 1.2 && Math.abs(pr.height - host.offsetHeight) < 1.2) {
        if (host.clientWidth !== w || host.clientHeight !== h) {
          measure();
        } else if (Math.abs(pr.left - hostLeft) > 0.5 || Math.abs(pr.top - hostTop) > 0.5) {
          hostLeft = pr.left; hostTop = pr.top;
          if (view) view.bandBottom = hostTop + box.t + box.h;
          view.dirty = true;
          try { engine.wake(); } catch (e) { /* ignore */ }
        }
      }
      var tgt = back.canvas;
      if (!page.ctx) page.ctx = page.canvas.getContext('2d');
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var pw = Math.max(2, Math.round(box.w * dpr));
      var ph = Math.max(2, Math.round(box.h * dpr));
      var sh = sharedSnapshot(view.glassTop ? 'top' : 'full');
      if (page.canvas.width !== pw || page.canvas.height !== ph) {
        page.canvas.width = pw;
        page.canvas.height = ph;
        page.uploaded = '';
      }
      var c2 = page.ctx;
      c2.setTransform(1, 0, 0, 1, 0, 0);
      c2.clearRect(0, 0, pw, ph);
      if (sh) {
        var sx = Math.round((hostLeft + box.l - sh.ox) * sh.dpr);
        var sy = Math.round((hostTop + box.t - sh.oy) * sh.dpr);
        var dx = 0, dy = 0, cw = pw, ch = ph;
        if (sx < 0) { dx = -sx; cw += sx; sx = 0; }
        if (sy < 0) { dy = -sy; ch += sy; sy = 0; }
        if (sx + cw > sh.w) cw = sh.w - sx;
        if (sy + ch > sh.h) ch = sh.h - sy;
        if (cw > 0 && ch > 0) {
          try { c2.drawImage(sh.canvas, sx, sy, cw, ch, dx, dy, cw, ch); } catch (e) { /* ignore */ }
        }
      }
      c2.setTransform(dpr, 0, 0, dpr, 0, 0);
      var region = {
        left: hostLeft + box.l, top: hostTop + box.t,
        right: hostLeft + box.l + box.w, bottom: hostTop + box.t + box.h
      };
      /* 气象 iframe 里的画面快照拍不到，仍由这一层自己补（没开气象时这一步直接返回） */
      frameShot(c2, region);
      back.save();
      back.setTransform(1, 0, 0, 1, 0, 0);
      back.clearRect(0, 0, tgt.width, tgt.height);
      back.drawImage(page.canvas, 0, 0, pw, ph, 0, 0, Math.min(tgt.width, pw), Math.min(tgt.height, ph));
      back.restore();
      var read = pw + 'x' + ph + '|' + (sh ? sh.at : 0) + '|' + Math.round(hostLeft) + ',' + Math.round(hostTop) + '|' + (frameImg.src || '');
      if (page.uploaded === read) return false;
      page.uploaded = read;
      return true;
    }

    var view = {
      canvas: canvas,
      ctx: ctx,
      el: host,
      dirty: true,
      visible: false,
      frozen: false,
      glassTop: false,
      glassMask: false,
      bandBottom: 0,
      button: false,
      pull: false,
      step: function (dt) {
        if (!cfg.springs) { applyShape(); return false; }
        var down = pressed;
        var hov = hovered && !down ? 1 : 0;
        var a = E.stepSpring(press, down ? 1 : 0, E.SPRINGS.press, dt);
        var b = E.stepSpring(growX, hov, E.SPRINGS.hoverX, dt);
        var c = E.stepSpring(growY, hov, E.SPRINGS.hoverY, dt);
        applyShape();
        return a || b || c;
      },
      lens: buildLens,
      remeasure: measure,
      drawn: function () {
        if (ready) return;
        ready = true;
        host.dataset.glassReady = '';
      },
      lost: function () { delete host.dataset.glassReady; }
    };

    /* ── 事件 ── */
    if (cfg.springs) {
      host.addEventListener('pointerdown', function () { pressed = true; engine.wake(); });
      host.addEventListener('pointerup', function () { pressed = false; engine.wake(); });
      host.addEventListener('pointercancel', function () { pressed = false; engine.wake(); });
      host.addEventListener('pointerleave', function () { pressed = false; hovered = false; view.dirty = true; engine.wake(); });
      host.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse') return;
        hovered = true; view.dirty = true; engine.wake();
      });
    }

    /* 只在真的进入视野时放行，不把它设回 false：screen 切换时会被误判不可见
       20261226：有正常尺寸但滚出视野的（比如聊天页被设置页盖住）先冻住不重画，回来再解冻 */
    var io = new IntersectionObserver(function (es) {
      var e0 = es[0];
      if (e0.isIntersecting) {
        view.__ioFrozen = false;
        view.frozen = false;
        view.visible = true; view.dirty = true; view.repaint = true; engine.wake();
        return;
      }
      var r = e0.boundingClientRect;
      if (r && r.width > 0 && r.height > 0) { view.__ioFrozen = true; view.frozen = true; }
    });
    io.observe(host);
    new ResizeObserver(function () { measure(); }).observe(host);

    measure();
    engine.add(view);
    aEngine = engine;
    aViews.push(view);
    bindFreeze();
    bindLayoutSync();
    view.visible = true;
    view.dirty = true;
    engine.wake();

    /* 壁纸 / 气象切换时重算材质：白底磨砂 ↔ 清透，并把整页快照标脏 */
    if (typeof MutationObserver !== 'undefined') {
      var lastPic = onPicture();
      var mo = new MutationObserver(function () {
        var now = onPicture();
        if (now === lastPic) return;
        lastPic = now;
        shared.stale = true;
        sharedTop.stale = true;
        markAll();
      });
      mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      var bgEl = document.getElementById('a-bgimg');
      if (bgEl) {
        mo.observe(bgEl, { attributes: true, attributeFilter: ['class', 'data-bg', 'style'] });
        /* 换一张壁纸：快照和镜片都得重来（不走上面那条"状态变了"的判断） */
        new MutationObserver(function () {
          shared.stale = true;
          sharedTop.stale = true;
          markAll();
        }).observe(bgEl, { attributes: true, attributeFilter: ['data-bg', 'style'] });
      }
      view.__mo = mo;
    }

    host.__agController = {
      refresh: function () {
        measure();
        shared.stale = true;
        sharedTop.stale = true;
        page.uploaded = '';
        view.dirty = true; view.repaint = true;
        engine.wake();
      },
      destroy: function () {
        if (measureRetry) { clearTimeout(measureRetry); measureRetry = 0; }
        if (view.__mo) view.__mo.disconnect();
        try { io.disconnect(); } catch (e) { /* ignore */ }
        var ix = aViews.indexOf(view);
        if (ix >= 0) aViews.splice(ix, 1);
        engine.remove(view);
        canvas.remove();
        host.classList.remove('ag-scroll-mask');
        delete host.dataset.agAttached;
        host.classList.remove('ag-host');
        delete host.dataset.glassReady;
      }
    };
    return host.__agController;
  }

  /* 输入条：GlassInput 的字段玻璃，形状不动 */
  function field(host) {
    if (!host || host.dataset.agAttached != null) return;
    attach(host, FIELD);
  }

  /* 发送键：GlassButton 的整块玻璃 */
  function button(host) {
    if (!host || host.dataset.agAttached != null) return;
    attach(host, BUTTON);
  }

  /* 顶栏角色名胶囊：与发送键同款 GlassButton 玻璃 */
  function pill(host) {
    if (!host || host.dataset.agAttached != null) return;
    attach(host, PILL);
  }

  function attachAll() {
    var app = document.getElementById('a-app');
    if (!app) return;
    field(app.querySelector('.a-composer'));
    button(app.querySelector('#a-send'));
    var reply = app.querySelector('.a-reply-trigger');
    if (reply) button(reply);
    var heads = app.querySelectorAll('.a-header button.a-iconbtn');
    for (var i = 0; i < heads.length; i++) button(heads[i]);
    /* 角色名胶囊只在液态玻璃外观下显示为胶囊；切回经典外观时摘掉，免得铺成一整条 */
    var title = app.querySelector('.a-title');
    if (title) {
      if (document.body.classList.contains('a-look-glass')) pill(title);
      else if (title.__agController) title.__agController.destroy();
    }
  }
  window.LGGlassA = { attachAll: attachAll, button: button, pill: pill, field: field };

  attachAll();
  /* a-app 是 body 的直接子节点，可能在 a_mode.js 里才建起来 */
  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var added = records[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var n = added[j];
        if (n && n.nodeType === 1 && (n.id === 'a-app' || (n.querySelector && n.querySelector('#a-app')))) {
          attachAll();
          return;
        }
      }
    }
  }).observe(document.body, { childList: true });
})();
