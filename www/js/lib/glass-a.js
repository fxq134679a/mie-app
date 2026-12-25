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
    '.ag-host>canvas[data-glass-canvas]{position:absolute;z-index:-1;max-width:none;pointer-events:none}\n';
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
    springs: false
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
    var box = { l: 0, t: 0, w: 0, h: 0 };
    var shape = { hx: 0, hy: 0, r: 0 };
    var surface = [1, 1, 1], ink = [1, 1, 1], color = [1, 1, 1];
    var radius = 0;
    var page = { canvas: document.createElement('canvas'), ctx: null, key: '', stale: true, uploaded: '' };
    var ready = false, snapT = 0, wakeT = 0;
    var press = { x: 0, v: 0 }, growX = { x: 0, v: 0 }, growY = { x: 0, v: 0 };
    var pressed = false, hovered = false;

    /* ── 尺寸 ── */
    function measure() {
      var r = host.getBoundingClientRect();
      hostLeft = r.left; hostTop = r.top;
      var w2 = host.clientWidth, h2 = host.clientHeight;
      if (w2 === w && h2 === h && box.w > 0) { applyShape(); return; }
      w = w2; h = h2;
      box = { l: -cfg.pad, t: -cfg.padTop, w: w + cfg.pad * 2, h: h + cfg.padTop + cfg.padBottom };
      var cs = getComputedStyle(host);
      radius = parseFloat(cs.borderTopLeftRadius) || 0;
      applyShape();
      page.stale = true;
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
        page.stale = true; view.dirty = true; engine.wake();
      }, 300);
    }

    var frameWatchEl = null;
    function frameWatch() {
      var look = document.getElementById('a-weather-look');
      if (!look || look === frameWatchEl) return;
      frameWatchEl = look;
      look.addEventListener('load', function () {
        framePollState.tries = 0;
        setTimeout(function () { page.stale = true; view.dirty = true; engine.wake(); }, 80);
        setTimeout(function () { page.stale = true; view.dirty = true; engine.wake(); }, 700);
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
          page.stale = true; view.dirty = true; engine.wake();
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
        /* 壁纸在下面时，明暗改按壁纸下半段算：玻璃已经透了，字色得跟着画面走 */
        if (!cfg.springs && onPicture()) {
          var pl = samplePic();
          if (pl.src) lum = pl.bottom;
        }
        ink = lum > 0.5 ? [1, 1, 1] : [0, 0, 0];
        color = E.mixRgb(ink, [1, 1, 1], cfg.springs ? 0 : 0.86);
        host.dataset.glassTone = lum > 0.5 ? 'light' : 'dark';
      }
      var clearPic = !cfg.springs && onPicture();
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
        borderAlpha: cfg.springs ? undefined : FIELD_OPTICS.outlineAlpha,
        borderWidth: cfg.springs ? undefined : FIELD_OPTICS.outlineWidth,
        surface: surface,
        edgeClear: 0.2,
        cursorLight: true,
        pointerLight: true,
        screenX: hostLeft + w / 2,
        screenY: hostTop + h / 2,
        scale: 1,
        tune: {
          rim: FIELD_OPTICS.rim, inner: FIELD_OPTICS.inner, reflection: FIELD_OPTICS.reflection,
          caustic: FIELD_OPTICS.caustic, saturation: cfg.springs ? 1 : FIELD_OPTICS.saturation,
          bendCurve: 1.6, bendDepth: 1, frostEdge: 1, fresnel: 1
        },
        refraction: {
          paint: paint,
          refract: cfg.refract,
          magnify: 0,
          dispersion: cfg.dispersion,
          blurCenter: 0.35,
          blurEdge: 2.2,
          frost: clearPic ? FIELD_CLEAR.tint : cfg.tint,
          blur: clearPic ? FIELD_CLEAR.blur : cfg.blur,
          blurMix: cfg.frostMix,
          radial: 0
        }
      };
    }

    /* ── 背后的页面：整页快照，只有尺寸变了或内容变了才重画，且 160ms 一次 ── */
    function paint(back) {
      frameWatch();
      var tgt = back.canvas;
      if (!page.ctx) page.ctx = page.canvas.getContext('2d');
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var pw = Math.max(2, Math.round(box.w * dpr));
      var ph = Math.max(2, Math.round(box.h * dpr));
      var wKey = box.l + ':' + box.t + ':' + box.w + ':' + box.h + ':' + hostLeft + ':' + hostTop;
      var sizeShift = wKey !== page.key || page.canvas.width !== pw || page.canvas.height !== ph;
      var now = performance.now();
      var again = !!page.ctx && (page.stale || sizeShift);
      if (again && !sizeShift && now - snapT < 160) again = false;
      if (again) {
        snapT = now;
        page.stale = false;
        page.key = wKey;
        if (page.canvas.width !== pw || page.canvas.height !== ph) {
          page.canvas.width = pw;
          page.canvas.height = ph;
        }
        var c2 = page.ctx;
        c2.setTransform(1, 0, 0, 1, 0, 0);
        c2.clearRect(0, 0, pw, ph);
        c2.setTransform(dpr, 0, 0, dpr, 0, 0);
        var region = {
          left: hostLeft + box.l, top: hostTop + box.t,
          right: hostLeft + box.l + box.w, bottom: hostTop + box.t + box.h
        };
        var found = { pinned: [], touched: false, loose: false };
        D.drawDom(c2, document.body, {
          origin: { left: region.left, top: region.top },
          region: region,
          pinnedIn: region,
          skip: function (el) { return el === host || el.hasAttribute('data-glass-skip'); },
          onStale: function () {
            page.stale = true;
            /* 背景一直在动（光标 / 打字点 / 粒子）时别每帧唤醒：200ms 一次够看 */
            var t = performance.now();
            if (t - wakeT > 200) { wakeT = t; view.dirty = true; engine.wake(); }
          },
          found: found
        });
        page.pinned = found.pinned;
        page.uploaded = '';
        frameShot(c2, region);
      }
      back.save();
      back.setTransform(1, 0, 0, 1, 0, 0);
      back.clearRect(0, 0, tgt.width, tgt.height);
      back.drawImage(page.canvas, 0, 0, pw, ph, 0, 0, Math.min(tgt.width, pw), Math.min(tgt.height, ph));
      back.restore();
      var read = page.key;
      if (page.uploaded === read) return false;
      page.uploaded = read;
      return true;
    }

    var view = {
      canvas: canvas,
      ctx: ctx,
      dirty: true,
      visible: false,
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

    /* 只在真的进入视野时放行，不把它设回 false：screen 切换时会被误判不可见 */
    var io = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      view.visible = true; view.dirty = true; engine.wake();
    });
    io.observe(host);
    new ResizeObserver(function () { measure(); }).observe(host);

    measure();
    engine.add(view);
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
        page.stale = true;
        view.dirty = true;
        engine.wake();
      });
      mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      var bgEl = document.getElementById('a-bgimg');
      if (bgEl) {
        mo.observe(bgEl, { attributes: true, attributeFilter: ['class', 'data-bg', 'style'] });
        /* 换一张壁纸：快照和镜片都得重来（不走上面那条"状态变了"的判断） */
        new MutationObserver(function () {
          page.stale = true;
          view.dirty = true;
          engine.wake();
        }).observe(bgEl, { attributes: true, attributeFilter: ['data-bg', 'style'] });
      }
      view.__mo = mo;
    }

    host.__agController = {
      refresh: function () {
        measure();
        page.stale = true;
        view.dirty = true;
        engine.wake();
      },
      destroy: function () {
        if (view.__mo) view.__mo.disconnect();
        engine.remove(view);
        canvas.remove();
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
