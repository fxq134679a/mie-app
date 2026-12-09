/* glass-menu.js — vanilla port of bilalgursen/liquid-glass GlassPopup(opening:'grow') + GlassMenu.
 * 一个形状一根弹簧：按钮的玻璃轮廓长成菜单的轮廓（菜单在哪边哪边先走），
 * 标签随玻璃离开而渐隐，卡片磨砂在途中接管；关闭沿同一路径收回，中途反向就
 * 从当前进度继续。材质参数与动效常数取自官方 engine.ts / glass-card.tsx /
 * glass-menu.tsx（MIT），不改值。
 * 需要 LGEngine + LGDom 先加载。无 WebGL2 时 attach() 返回 null，走 CSS 兜底。
 */
(function () {
  'use strict';
  var E = window.LGEngine, D = window.LGDom;
  if (!E || !D) return;

  var MENU = E.MENU;
  var DESIGN_HEIGHT = E.DESIGN_HEIGHT;
  var PRESS_SCALE = 1.08, HOVER_SCALE = 1.04, HOVER_GROW = 0.08, MAX_GROW_PX = 6;
  /* MENU 弹簧：周期换算 ω=2π/T，bounce 换算 ζ=-ln(b)/√(π²+ln²(b)) */
  var OPEN_SPRING = { omega: (2 * Math.PI) / MENU.open, zeta: 0.479 };
  var CLOSE_SPRING = { omega: (2 * Math.PI) / MENU.close, zeta: 0.591 };
  /* 官方 surface 的玻璃（glass-popup.tsx 的 CARD / LINE，不是 GlassCard 的 CARD_OPTICS）：
     tint .6、blur 10.25px、frostMix .89（留 11% 锐利折射透出来）、frostEdge 1.15、
     饱和 1.5、bendCurve 12 / bendDepth .7；边线是 0.3px、黑 8%。
     卡片成形后 strength→0，引擎不再给它打阴影和镜面（阴影是 CSS 的）。 */
  var CARD_TINT = 0.6, CARD_BLUR = 10.25, CARD_FROSTMIX = 0.89, CARD_FROSTEDGE = 1.15;
  var CARD_SAT = 1.5, CARD_BEND_CURVE = 12, CARD_BEND_DEPTH = 0.7, CARD_RADIAL = 0.065;
  var LINE_ALPHA = 0.08, LINE_WIDTH = 0.3;
  /* 卡片阴影：官方 glass-card.tsx 的 SHADOW，两层柔光 */
  var CARD_SHADOW = '0 16.5px 36px rgba(0,0,0,.08), 0 26.4px 55.9px rgba(0,0,0,.08)';
  /* 卡片圆角：菜单面板 rounded-3xl */
  var PANEL_RADIUS = 24;
  /* 菜单离按钮的距离：sideOffset 8 */
  var SIDE_OFFSET = 8;
  /* 内容浮现窗口（MENU.contentFrom/To）与条目错峰 */
  var CONTENT_FROM = MENU.contentFrom, CONTENT_TO = MENU.contentTo;
  var ITEM_STEP = 0.055, ITEM_FADE = 0.2;
  /* 关闭时内容不等玻璃：0.12s 内消失（MENU.closeFade） */
  var CLOSE_FADE = MENU.closeFade;
  /* 形状 bbox 外的画布余量：给阴影和边缘光学留地方 */
  var M_SIDE = 34, M_TOP = 34, M_BOTTOM = 52;

  var reduced = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var clamp = function (v, a, b) { return E.clamp(v, a === undefined ? 0 : a, b === undefined ? 1 : b); };
  var lerp = E.lerp, smooth = E.smooth;

  var CSS =
    '@property --gm-label{syntax:"*";inherits:false}\n' +
    '@property --gm-list{syntax:"*";inherits:false}\n' +
    '.gm-host{isolation:isolate}\n' +
    '.gm-host>canvas[data-glass-canvas]{position:absolute;z-index:-1;max-width:none;pointer-events:none}\n' +
    /* 玻璃第一帧画出后，CSS 兜底外观全部让位（官方 data-glass-ready 规则的本地版） */
    '.gm-host[data-glass-ready] .chat-plus-btn{background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}\n' +
    '.gm-host[data-glass-ready] .chat-plus-menu{background:transparent!important;border:0!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;opacity:1;transform:none;transition:none}\n' +
    '.gm-host[data-glass-ready] .chat-plus-item{transition:none}\n' +
    /* gm 模式下面板布局（lg-pop 的类已摘掉，定位落在自己身上） */
    '.gm-host .chat-plus-menu{position:absolute;right:0;top:calc(100% + ' + SIDE_OFFSET + 'px);width:max-content;min-width:176px;max-width:72vw;padding:6px;border-radius:' + PANEL_RADIUS + 'px;overflow:hidden}\n' +
    '.gm-host .chat-plus-list{display:flex;flex-direction:column;gap:2px}\n' +
    '.gm-host:not(.is-on) .chat-plus-menu{visibility:hidden}\n' +
    '@media (prefers-reduced-motion:reduce){.gm-host .chat-plus-item{transition:none}}';
  if (!document.getElementById('glass-menu-style')) {
    var st = document.createElement('style');
    st.id = 'glass-menu-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function attach(opts) {
    var wrap = opts.wrap, anchor = opts.anchor, panel = opts.panel;
    if (!wrap || !anchor || !panel) return null;
    if (wrap.dataset.gmAttached != null) return wrap.__gmController || null;
    var engine = E.getGlassEngine();
    if (!engine) return null;
    /* WebGL 可用：摘掉 CSS 兜底那套 lg-pop 类，玻璃交给引擎画 */
    wrap.classList.remove('lg-pop', 'lg-pop--pour', 'is-shut', 'is-opening', 'open');
    ['--lg-p', '--lg-w', '--lg-h', '--lg-top', '--lg-r', '--lg-full-w', '--lg-full-h', '--lg-step', '--lg-base', '--lg-press'].forEach(function (n) { wrap.style.removeProperty(n); });
    wrap.classList.add('gm-host');
    panel.classList.remove('lg-pop__panel', 'is-measuring');
    var list = panel.querySelector('.chat-plus-list') || panel;
    list.classList.remove('lg-pop__list');
    var items = Array.prototype.slice.call(list.querySelectorAll('.chat-plus-item'));
    items.forEach(function (el) { el.classList.remove('lg-pop__item'); });
    var label = anchor.querySelector('svg');

    var canvas = document.createElement('canvas');
    canvas.setAttribute('data-glass-canvas', '');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.width = '0';
    canvas.style.height = '0';
    wrap.insertBefore(canvas, wrap.firstChild);
    /* 卡片的落影是 CSS 的（官方 glass-card.tsx 的双层柔光），shader 那边
       strength 归零后就不再画阴影。这一层只改 transform / opacity
       （合成层，零布局零重绘），椭圆近似圆角矩形——模糊 36px 之后无差别。 */
    var shadowEl = document.createElement('div');
    shadowEl.setAttribute('aria-hidden', 'true');
    shadowEl.style.cssText =
      'position:absolute;left:0;top:0;width:100px;height:100px;margin:-50px 0 0 -50px;' +
      'border-radius:50%;pointer-events:none;z-index:-2;opacity:0;' +
      'box-shadow:' + CARD_SHADOW;
    wrap.insertBefore(shadowEl, canvas);
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    /* ── 状态 ── */
    var open = { x: 0, v: 0 }, target = 0;
    var press = { x: 0, v: 0 }, growX = { x: 0, v: 0 }, growY = { x: 0, v: 0 }, scale = { x: 1, v: 0 };
    var pressed = false, hovered = false, closeSince = 0;
    var lastLabel = -1, itemK = [], itemY = [];
    var shadowA = -1, shadowTr = '';
    for (var ii = 0; ii < 8; ii++) { itemK.push(-1); itemY.push(-1); }
    var shape = { cx: 0, cy: 0, hx: 0, hy: 0, r: 0 };
    /* 两个画布框（视口坐标）：日常用按钮的紧凑框，开合期间用并集大框。
       引擎按 lens.left/top/width/height 摆 canvas——框恒定就不会每帧
       重分配表面、重传纹理。紧凑框让按钮 hover/按压只跑约 116×134 的
       shader，而不是整块菜单大小的 8 倍面积。 */
    var tight = { l: 0, t: 0, w: 0, h: 0 };
    var wide = { l: 0, t: 0, w: 0, h: 0 };
    var box = tight;
    var card = 0, labelK = 0, reveal = 0, out = 0;
    /* 按钮与面板的布局尺寸缓存（ResizeObserver 维护），避免每帧读 offsetWidth */
    var w = 0, h = 0, pw0 = 0, ph0 = 0;
    var wrapLeft = 0, wrapTop = 0;
    /* 关闭且静止后才把画布收成按钮大小的紧凑框。
       开合过程中一直留在并集框上，避免动画中途重建纹理。 */
    var compact = true, compactTimer = 0;
    var surface = [1, 1, 1], ink = [1, 1, 1];
    var ready = false;

    var page = {
      canvas: document.createElement('canvas'), ctx: null, key: '', stale: true,
      pinned: [], uploaded: ''
    };

    var maxScale = function () { return 1 + (2 * MAX_GROW_PX) / Math.max(w, 1); };

    /* ── 每帧：弹簧与形状 ── */
    function step(dt) {
      if (window.__gmDbg) window.__gmStepCount = (window.__gmStepCount || 0) + 1;
      var red = reduced();
      var t0 = open.x;
      /* 开/关弹簧；中途反向自然从当前进度继续 */
      var spr = (target === 1) ? OPEN_SPRING : CLOSE_SPRING;
      if (red) { open.x = target; open.v = 0; }
      else E.stepSpring(open, target, spr, dt);
      /* 吸附：弹簧积分不会精确归零，靠阈值收尾，否则一直“在动”。
         阈值取在亚像素级（进度差 <0.4%），玻璃形状看不出跳变，
         但能把看不见的弹簧尾巴砍掉，不让引擎白烧整块 shader */
      if (Math.abs(open.x - target) < 0.004 && Math.abs(open.v) < 0.06) { open.x = target; open.v = 0; }
      if (target === 0) closeSince += dt; else closeSince = 0;

      /* 按钮自己的按下/悬停膨胀（liquid-glass.js 同款弹簧） */
      var down = pressed && target === 0 && open.x < 0.004;
      var hov = (hovered && target === 0 && open.x < 0.004) ? 1 : 0;
      var tgt = down ? Math.min(PRESS_SCALE, maxScale()) : hov ? Math.min(HOVER_SCALE, maxScale()) : 1;
      var a = E.stepSpring(press, down ? 1 : 0, E.SPRINGS.press, dt);
      var b = E.stepSpring(growX, hov, E.SPRINGS.hoverX, dt);
      var c = E.stepSpring(growY, hov, E.SPRINGS.hoverY, dt);
      var d = E.stepSpring(scale, tgt, E.SPRINGS.press, dt);
      var openMoving = !(open.x === target && open.v === 0);
      var springsMoving = a || b || c || d;

      /* 尺寸走缓存（ResizeObserver 维护），别每帧读 offsetWidth 逼一次重排 */
      if (w < 2) return openMoving || springsMoving;

      /* ── 形状：按钮轮廓 → 菜单轮廓（glass-popup grow 分支） ── */
      var br = anchor.getBoundingClientRect();
      /* 面板是 wrap 的绝对定位子元素（right:0 / top:100%+8），
         位置由按钮矩形 + 缓存尺寸推出来，不必再量一次 */
      var pr = {
        left: br.left + w - pw0, top: br.top + h + SIDE_OFFSET,
        width: pw0, height: ph0,
        right: br.left + w, bottom: br.top + h + SIDE_OFFSET + ph0
      };
      var hasPanel = pw0 > 1 && ph0 > 1;
      /* 两个框只在 measure 里定一次（位置随按钮走，尺寸不变），
         这里只按需平移，不重算宽高 */
      var dy = Math.round(br.top) - Math.round(wrapTop);
      var dx = Math.round(br.left) - Math.round(wrapLeft);
      if (dx || dy) {
        tight.l += dx; tight.t += dy; wide.l += dx; wide.t += dy;
        wrapLeft += dx; wrapTop += dy;
      }
      var animating = target === 1 || open.x > 0.002 || closeSince < 0.08 || !compact;
      box = animating ? wide : tight;
      var k = lerp(1, Math.min(PRESS_SCALE, maxScale()), clamp(press.x, -0.12, 1.15));
      var bodyCx = br.left + w / 2;
      var bodyCy = br.top + h / 2;
      var bodyHx = (w / 2) * k + (h * HOVER_GROW) * growX.x;
      var bodyHy = (h / 2) * k + (h * HOVER_GROW) * growY.x;
      var pHx = pr.width / 2, pHy = pr.height / 2;
      var pCx = pr.left + pHx, pCy = pr.top + pHy;

      var t = clamp(open.x);
      var p = open.x;
      /* 菜单在哪条轴上，哪条轴领先（lead 1.6），另一条跟随（follow 1.4） */
      var offX = Math.abs(pCx - bodyCx) / Math.max(pr.width, 1);
      var offY = Math.abs(pCy - bodyCy) / Math.max(pr.height, 1);
      var alongY = offY >= offX;
      var ease = function (leads) { return p >= 1 ? p : leads ? 1 - Math.pow(1 - Math.max(p, 0), MENU.lead) : Math.pow(Math.max(p, 0), MENU.follow); };
      var ex = ease(!alongY), ey = ease(alongY);
      var hx = Math.max(lerp(bodyHx, pHx, ex), 0.5);
      var hy = Math.max(lerp(bodyHy, pHy, ey), 0.5);
      var cx = lerp(bodyCx, pCx, ex);
      var cy = lerp(bodyCy, pCy, ey);
      /* 圆角：路上不比 round×短边更紧，后半程收到面板自己的圆角 */
      var half = Math.min(hx, hy);
      var far = clamp(p);
      var own = lerp(Math.min(bodyHx, bodyHy), Math.min(PANEL_RADIUS, half), far);
      var round = Math.min(half, Math.max(own, 2 * MENU.round * half));
      var r = Math.min(half, lerp(own, round, 1 - smooth(MENU.roundFrom, Math.max(MENU.roundUntil, MENU.roundFrom + 0.01), far)));
      shape.cx = cx; shape.cy = cy; shape.hx = hx; shape.hy = hy; shape.r = r;

      /* 材质与内容的进度 */
      card = smooth(MENU.frostFrom, Math.max(MENU.frostTo, MENU.frostFrom + 0.01), t);
      labelK = smooth(MENU.labelFrom, MENU.labelTo, t);
      out = smooth(0, 48, 2 * Math.max(hx - bodyHx, hy - bodyHy));
      var listT = smooth(CONTENT_FROM, CONTENT_TO, t);
      reveal = target === 1 ? listT : Math.max(0, 1 - closeSince / CLOSE_FADE);
      if (target === 0 && closeSince === 0 && openMoving) reveal = listT;

      /* 写 CSS：只动 opacity / transform（合成层，几乎免费）。
         绝不在文字上每帧改 filter:blur()——那会让浏览器每帧重新光栅化
         整组文本再做高斯模糊，移动端单帧就能吃掉几十毫秒。 */
      if (label) {
        var lo = 1 - labelK;
        if (Math.abs(lo - lastLabel) > 0.008) { label.style.opacity = String(lo); lastLabel = lo; }
      }
      for (var i = 0; i < items.length; i++) {
        var it = clamp((reveal - i * ITEM_STEP) / ITEM_FADE);
        var el = items[i];
        if (Math.abs(it - itemK[i]) < 0.008) continue;
        itemK[i] = it;
        el.style.opacity = String(it);
        var ty = it < 0.999 ? (1 - it) * 6 : 0;
        if (Math.abs(ty - itemY[i]) > 0.15) {
          itemY[i] = ty;
          el.style.transform = ty ? 'translateY(' + ty.toFixed(2) + 'px)' : '';
        }
      }
      /* 卡片落影：跟着玻璃轮廓走，只在卡成立后出现 */
      var shA = card;
      if (shA !== shadowA) { shadowEl.style.opacity = String(shA); shadowA = shA; }
      if (shA > 0.002) {
        var tr = 'translate(' + (shape.cx - wrapLeft) + 'px,' + (shape.cy - wrapTop) + 'px) scale(' +
          (shape.hx / 50).toFixed(3) + ',' + (shape.hy / 50).toFixed(3) + ')';
        if (tr !== shadowTr) { shadowEl.style.transform = tr; shadowTr = tr; }
      }
      /* 玻璃落回按钮里：菜单内容此刻才真正藏起来 */
      if (target === 0 && !openMoving && wrap.classList.contains('is-on')) {
        wrap.classList.remove('is-on');
        if (anchor) anchor.setAttribute('aria-expanded', 'false');
      }
      return openMoving || springsMoving || (target === 0 && closeSince < CLOSE_FADE + 0.05) || (reveal > 0 && reveal < 1);
    }

    /* ── 镜片：几何 + 材质（按钮玻璃 ⇄ 卡片玻璃按 card 混合） ── */
    function buildLens(refresh) {
      if (w < 2 || h < 2) return null;
      if (refresh) {
        var s = engine.resolveColor(E.surfaceColorOf(wrap.parentElement));
        surface = [s[0], s[1], s[2]];
        var lum = 0.2126 * surface[0] + 0.7152 * surface[1] + 0.0722 * surface[2];
        ink = lum > 0.5 ? [1, 1, 1] : [0, 0, 0];
      }
      var bx = shape.cx - shape.hx, by = shape.cy - shape.hy;
      var bw = shape.hx * 2, bh = shape.hy * 2;
      var left = box.l, top = box.t;
      var width = box.w, height = box.h;
      var unit = bh / DESIGN_HEIGHT;
      var buttonBevel = DESIGN_HEIGHT * 0.42;
      var refraction = {
        paint: paint,
        refract: lerp(44, 0, card),
        magnify: 0,
        dispersion: lerp(0.12, 0, card),
        blurCenter: 0.35,
        blurEdge: 2.2,
        frost: card,
        blur: CARD_BLUR * card,
        blurMix: CARD_FROSTMIX,
        radial: CARD_RADIAL * card
      };
      var lens = {
        left: left - wrapLeft,
        top: top - wrapTop,
        width: width,
        height: height,
        unit: unit,
        cx: shape.cx - left,
        cy: shape.cy - top,
        hx: shape.hx,
        hy: shape.hy,
        radius: shape.r,
        bodyX: 0,
        bevel: Math.max(2, buttonBevel),
        shadow: 0.12 * lerp(0.55, 1, clamp(open.x)),
        shadowSoftness: 34 * lerp(0.6, 1, clamp(open.x)),
        shadowOffset: 22 * lerp(0.5, 1, clamp(open.x)),
        strength: 1 - card,
        color: E.mixRgb(ink, [1, 1, 1], card),
        border: card > 0 ? [0, 0, 0] : undefined,
        borderAlpha: card > 0 ? card * LINE_ALPHA : undefined,
        borderWidth: card > 0 ? LINE_WIDTH : undefined,
        surface: surface,
        edgeClear: 0.2,
        cursorLight: true,
        pointerLight: true,
        screenX: shape.cx,
        screenY: shape.cy,
        scale: 1,
        tune: {
          saturation: lerp(1, CARD_SAT, card),
          bendCurve: lerp(1.6, CARD_BEND_CURVE, card),
          bendDepth: lerp(1, CARD_BEND_DEPTH, card),
          frostEdge: CARD_FROSTEDGE,
          fresnel: 1 - card
        }
      };
      if (window.__gmDbg) window.__gmLens = { hx: shape.hx, hy: shape.hy, r: shape.r, radius: lens.radius, bevel: lens.bevel, refract: refraction.refract, blur: refraction.blur, frost: refraction.frost, strength: lens.strength };
      return lens;
    }

    /* ── 玻璃背后的页面：DOM 快照 ──
       快照永远按「并集框」尺寸画一次（大小恒定、不随透镜框变），
       透镜框比它小时（按钮态）直接按偏移从这张快照里裁一块——
       紧凑⇄并集切换零成本，不需要重栅格化页面，也不会重传纹理。 */
    function paint(back) {
      var tgt = back.canvas;
      if (!page.ctx) page.ctx = page.canvas.getContext('2d');
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var pw = Math.max(2, Math.round(wide.w * dpr));
      var ph = Math.max(2, Math.round(wide.h * dpr));
      var wKey = wide.l + ':' + wide.t + ':' + wide.w + ':' + wide.h;
      var again = !!page.ctx && (page.stale || wKey !== page.key
        || page.canvas.width !== pw || page.canvas.height !== ph);
      if (again) {
        var tP = window.__gmDbg ? performance.now() : 0;
        page.stale = false;
        page.key = wKey;
        if (page.canvas.width !== pw || page.canvas.height !== ph) {
          page.canvas.width = pw;
          page.canvas.height = ph;
        }
        var pc2 = page.ctx;
        pc2.setTransform(1, 0, 0, 1, 0, 0);
        pc2.clearRect(0, 0, pw, ph);
        pc2.setTransform(dpr, 0, 0, dpr, 0, 0);
        var region = { left: wide.l, top: wide.t, right: wide.l + wide.w, bottom: wide.t + wide.h };
        var found = { pinned: [], touched: false, loose: false };
        D.drawDom(pc2, document.body, {
          origin: { left: wide.l, top: wide.t },
          region: region,
          pinnedIn: region,
          skip: function (el) { return el === wrap || el.hasAttribute('data-glass-skip'); },
          onStale: function () { page.stale = true; view.dirty = true; engine.wake(); },
          found: found
        });
        page.pinned = found.pinned;
        page.uploaded = '';
        if (window.__gmDbg) {
          window.__gmPaintLog = window.__gmPaintLog || [];
          window.__gmPaintLog.push(+((performance.now() - tP).toFixed(1)));
        }
      }
      /* 从快照里裁出当前透镜框那一片（设备像素）。
         canvas 的视口位置 = box.l / box.t（引擎按 lens.left/top 摆的），
         快照原点 = wide.l / wide.t。 */
      var sx = Math.round((box.l - wide.l) * dpr);
      var sy = Math.round((box.t - wide.t) * dpr);
      if (sx < 0) sx = 0;
      if (sy < 0) sy = 0;
      var sw = Math.min(tgt.width, pw - sx);
      var sh = Math.min(tgt.height, ph - sy);
      back.save();
      back.setTransform(1, 0, 0, 1, 0, 0);
      if (sw > 0 && sh > 0) back.drawImage(page.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      back.restore();
      var read = page.key + ':' + sx + ':' + sy;
      /* 背景一帧没变：让引擎复用上一帧的 GPU 纹理，免掉整块 texSubImage2D */
      if (!again && page.uploaded === read) return false;
      page.uploaded = read;
      return true;
    }

    /* ── 注册到引擎的视图 ── */
    var view = {
      canvas: canvas,
      ctx: ctx,
      dirty: true,
      visible: false,
      /* 官方 GlassMenu 的触发器就是一颗普通按钮：不参与引擎的
         “橡皮筋拖拽/回弹”（PULL），也就不用 grow 缩放。
         这样引擎既不每帧量 host 矩形，也不会在开合瞬间把 wrap
         连人带玻璃平移一下——那正是观感“抖一下”的来源。 */
      button: false,
      pull: false,
      step: step,
      lens: buildLens,
      drawn: function () {
        if (ready) return;
        ready = true;
        wrap.dataset.glassReady = '';
        wrap.classList.add('gm-host');
      },
      lost: function () {
        delete wrap.dataset.glassReady;
      }
    };

    var isDisabled = function () { return anchor.matches(':disabled, [aria-disabled="true"]'); };
    anchor.addEventListener('pointerdown', function () { if (!isDisabled()) { pressed = true; engine.wake(); } });
    anchor.addEventListener('pointerup', function () { pressed = false; engine.wake(); });
    anchor.addEventListener('pointercancel', function () { pressed = false; engine.wake(); });
    anchor.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && !isDisabled()) { hovered = true; view.dirty = true; engine.wake(); } });
    anchor.addEventListener('pointerleave', function () { pressed = false; hovered = false; view.dirty = true; engine.wake(); });
    var io = new IntersectionObserver(function (entries) { view.visible = entries[0].isIntersecting; view.dirty = true; engine.wake(); });
    io.observe(wrap);
    /* 尺寸只在真正变化时量一次，动画期间不再触发布局重算 */
    var measure = function () {
      w = anchor.offsetWidth; h = anchor.offsetHeight;
      pw0 = panel.offsetWidth; ph0 = panel.offsetHeight;
      /* 顺手把两个框定下来（用布局尺寸，不读 rect），
         这样快照能在菜单还没打开时就按并集框预画好 */
      var ar = anchor.getBoundingClientRect();
      wrapLeft = ar.left; wrapTop = ar.top;
      tight.l = Math.round(ar.left - M_SIDE);
      tight.t = Math.round(ar.top - M_TOP);
      tight.w = Math.round(w) + M_SIDE * 2;
      tight.h = Math.round(h) + M_SIDE + M_BOTTOM;
      if (pw0 > 1 && ph0 > 1) {
        var pl = ar.left + w - pw0, pt = ar.top + h + SIDE_OFFSET, pb = pt + ph0;
        wide.l = Math.round(Math.min(ar.left, pl) - M_SIDE);
        wide.t = Math.round(Math.min(ar.top, pt) - M_TOP);
        wide.w = Math.round(ar.left + w + M_SIDE) - wide.l;
        wide.h = Math.round(Math.max(ar.top + h, pb) + M_BOTTOM) - wide.t;
      } else {
        wide.l = tight.l; wide.t = tight.t; wide.w = tight.w; wide.h = tight.h;
      }
      page.stale = true;
      view.dirty = true;
      engine.wake();
    };
    measure();
    var roA = new ResizeObserver(measure);
    roA.observe(anchor);
    var roP = new ResizeObserver(measure);
    roP.observe(panel);
    var ro = new ResizeObserver(function () { view.dirty = true; engine.wake(); });
    ro.observe(wrap);
    var mo = new MutationObserver(function () { view.dirty = true; engine.wake(); });
    mo.observe(wrap, { childList: true, attributes: true, attributeFilter: ['class', 'style'] });
    /* 菜单开着时页面其他地方变了（新消息、头像加载…）：玻璃背后的快照过期，择机重画。
       自己写在 wrap 里的样式不计。防抖合并，菜单没开时不管。 */
    var staleTimer = 0;
    var pageMo = new MutationObserver(function (muts) {
      if (target !== 1 || staleTimer) return;
      for (var i = 0; i < muts.length; i++) {
        var t = muts[i].target;
        if (t && (t === wrap || wrap.contains(t))) return;
      }
      staleTimer = setTimeout(function () {
        staleTimer = 0;
        page.stale = true;
        view.repaint = true;
        engine.wake();
      }, 160);
    });
    pageMo.observe(document.body, { childList: true, subtree: true });
    /* 滚动：不逐帧追（那等于每帧重栅格化整页），停手 140ms 后补一张。
       菜单开着还滚动列表的场景本来就少，玻璃背景晚一帧没人看得出。 */
    var scrollTimer = 0;
    addEventListener('scroll', function () {
      if (target !== 1 || scrollTimer) return;
      scrollTimer = setTimeout(function () {
        scrollTimer = 0;
        page.stale = true;
        view.repaint = true;
        engine.wake();
      }, 140);
    }, { passive: true, capture: true });
    engine.add(view);
    /* 预热：attach 时就把整块背景快照 + 按钮玻璃画出来，
       开菜单第一帧不用现场栅格化整个聊天列表 */
    measure();
    view.dirty = true;
    engine.wake();

    /* ── 开关 ── */
    function setOpen(value) {
      target = value ? 1 : 0;
      closeSince = 0;
      view.dirty = true;
      if (compactTimer) { clearTimeout(compactTimer); compactTimer = 0; }
      compact = false;
      if (value) {
        wrap.classList.add('is-on');
        if (anchor) anchor.setAttribute('aria-expanded', 'true');
      } else {
        if (anchor) anchor.setAttribute('aria-expanded', 'false');
        /* 玻璃落定之后才把画布收成按钮大小的紧凑框：
           开合途中一直留在并集框上，动画中途不重建纹理 */
        compactTimer = setTimeout(function () {
          compactTimer = 0;
          compact = true;
          view.dirty = true;
          engine.wake();
        }, 420);
      }
      engine.wake();
    }
    var outside = function (e) {
      if (target !== 1) return;
      if (!wrap.contains(e.target)) { setOpen(0); }
    };
    var onKey = function (e) {
      if (e.key === 'Escape' && target === 1) setOpen(0);
    };
    var onItemClick = function () { setOpen(0); };
    items.forEach(function (el) { el.addEventListener('click', onItemClick); });
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey);

    var controller = {
      open: function () { setOpen(1); },
      close: function () { setOpen(0); },
      toggle: function () {
        setOpen(target === 1 ? 0 : 1);
      },
      destroy: function () {
        engine.remove(view);
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('keydown', onKey);
        items.forEach(function (el) { el.removeEventListener('click', onItemClick); });
        io.disconnect(); ro.disconnect(); roA.disconnect(); roP.disconnect();
        mo.disconnect(); pageMo.disconnect();
        if (staleTimer) clearTimeout(staleTimer);
        if (scrollTimer) clearTimeout(scrollTimer);
        if (compactTimer) clearTimeout(compactTimer);
        canvas.remove();
        delete wrap.dataset.gmAttached;
      }
    };
    wrap.dataset.gmAttached = '1';
    wrap.__gmController = controller;
    return controller;
  }

  window.GlassMenu = { attach: attach };
})();
