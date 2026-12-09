/* glass-search.js — vanilla port of bilalgursen/liquid-glass GlassSearch (glass-search.tsx).
 * 一块玻璃就是一条搜索栏：48×高、圆角 24，右端在聚焦/悬停停留 2s 后「长出」最多 4 颗
 * 图层水滴（BUD 链条），输入时它们沿同一路径融化回身体；有结果时同一块玻璃向下长成
 * 结果列表（高度走 SEARCH.opening / closing 弹簧），关掉时再收回去。
 * 材质、时序、几何全部取自官方 OPTICS / SEARCH / BUD（MIT），不调值。
 * 需要 LGEngine + LGDom 先加载；无 WebGL2 时 attach() 不接管，保留 CSS 兜底外观。
 */
(function () {
  'use strict';
  var E = window.LGEngine, D = window.LGDom;
  if (!E || !D) return;

  var HEIGHT = 48;
  var GAP = 8;
  var BODY_MIN = 120;
  var DROPLETS = 4;
  var RADIUS = 24;

  var BUD = E.BUD, SPRINGS = E.SPRINGS, DESIGN_HEIGHT = E.DESIGN_HEIGHT;
  var clamp = function (v, a, b) { return E.clamp(v, a === undefined ? 0 : a, b === undefined ? 1 : b); };
  var lerp = E.lerp, smooth = E.smooth;

  /* SEARCH.opening / closing：mass 7 / k 586 / damping 132（开），4 / 307 / 132（关） */
  var tallSpring = function (o) {
    return { omega: Math.sqrt(o.stiffness / o.mass), zeta: o.damping / (2 * Math.sqrt(o.stiffness * o.mass)) };
  };
  var TALL_OPEN = tallSpring({ mass: 7, stiffness: 586, damping: 132 });
  var TALL_CLOSE = tallSpring({ mass: 4, stiffness: 307, damping: 132 });

  /* glass-search.tsx 的 OPTICS + 默认的 clear 材质（tint .74 / blur 3.5） */
  var TINT = 0.74, FIELD_BLUR = 3.5;
  var OUTLINE_ALPHA = 0.13, OUTLINE_WIDTH = 0.85;
  var SAT = 2;
  var SHADOW = 0;
  var RIM = 0.75, INNER = 0.25, REFL = 0.25, CAUSTIC = 0.25;
  var PRESS_SCALE = 1.08, HOVER_SCALE = 1.04, HOVER_GROW = 0.08;
  /* 图层水滴：等这么久才分出来（layersAfter 2000），融化回去后再等 91ms 才允许展开 */
  var WAIT_APART = 2000, MELT_MS = 91;

  /* 画布余量：左右留给边缘光学，上面留给描边与上反光，下面留给落影 */
  var PAD = 40, PAD_TOP = 20, PAD_BOTTOM = 46;

  var reduced = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var snapT = 0;

  var setVar = function (el, name, val) {
    if (el.__gs && el.__gs[name] === val) return false;
    (el.__gs || (el.__gs = {}))[name] = val;
    el.style.setProperty(name, val);
    return true;
  };

  var CSS =
    '.gs-host{position:relative;isolation:isolate;height:' + HEIGHT + 'px}\n' +
    '.gs-host>canvas[data-glass-canvas]{position:absolute;z-index:-1;max-width:none;pointer-events:none}\n' +
    '.gs-host .gs-clip{position:absolute;inset:0;border-radius:' + RADIUS + 'px;overflow:hidden}\n' +
    '.gs-host[data-glass-ready] .gs-face{background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}\n' +
    '.gs-host[data-glass-ready] .gs-drop>span[data-gs-fallback]{opacity:0}\n' +
    '.gs-drop>span[data-gs-fallback]{position:absolute;inset:0;border-radius:50%;border:1px solid rgba(0,0,0,.1);background:rgba(255,255,255,.7);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);transition:opacity .12s}\n';
  if (!document.getElementById('gs-style')) {
    var st = document.createElement('style');
    st.id = 'gs-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function attach(opts) {
    var host = opts.host, drops = opts.drops || [], input = opts.input, body = opts.body;
    if (!host || !input) return null;
    if (host.dataset.gsAttached != null) return host.__gsController || null;
    var engine = E.getGlassEngine();
    if (!engine) return null;
    host.dataset.gsAttached = '1';
    host.classList.add('gs-host');

    var canvas = document.createElement('canvas');
    canvas.setAttribute('data-glass-canvas', '');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.width = '0';
    canvas.style.height = '0';
    host.insertBefore(canvas, host.firstChild);
    var ctx = canvas.getContext('2d');
    if (!ctx) { delete host.dataset.gsAttached; return null; }

    /* ── 状态 ── */
    var tall = { x: HEIGHT, v: 0 };
    var drop = { x: 0, v: 0 };          /* 身体为水滴回缩的进度 */
    var press = { x: 0, v: 0 }, growX = { x: 0, v: 0 }, growY = { x: 0, v: 0 }, scale = { x: 1, v: 0 };
    var pressed = false, hovered = false, focused = false;
    var apart = false, rested = false, couldApart = false;
    var open = false, goal = HEIGHT, bodyH = 0;
    var lastApart = null;
    var budClock = 0, melt = 0;
    var buds = [], budSprings = [];
    var w = 0, h = HEIGHT, hostLeft = 0, hostTop = 0;
    var surface = [1, 1, 1], ink = [1, 1, 1];
    var closedBox = { l: 0, t: 0, w: 0, h: 0 }, openBox = { l: 0, t: 0, w: 0, h: 0 };
    var box = closedBox;
    var shape = { hx: 0, hy: 0, r: RADIUS, pull: 0, bodyX: 0 };
    var ready = false;
    var lastH = -1;

    var page = {
      canvas: document.createElement('canvas'), ctx: null, key: '', stale: true,
      pinned: [], uploaded: ''
    };

    /* ── 尺寸 ── */
    function fitCount() {
      var fit = Math.min(DROPLETS, Math.floor((w - BODY_MIN) / (HEIGHT + GAP)));
      return drops.length > 1 && fit > 1 ? fit : 0;
    }

    function measure() {
      w = host.clientWidth;
      /* 装得下几颗水滴：字段至少留 BODY_MIN 的输入位（官方 SEARCH.bodyMin） */
      var fit = fitCount();
      for (var i = 0; i < drops.length; i++) {
        var el = drops[i], on = i < fit;
        var r = on ? ((fit - 1 - i) * (HEIGHT + GAP)) + 'px' : '';
        if (el.style.display !== (on ? '' : 'none')) el.style.display = on ? '' : 'none';
        if (el.style.right !== r) el.style.right = r;
      }
      var rc = host.getBoundingClientRect();
      hostLeft = rc.left; hostTop = rc.top;
      /* 水滴的落点：`data-gs-drop` 的按钮绝对定位在字段右端，一颗挨一颗 */
      buds = drops.filter(function (el) { return el && el.isConnected && el.offsetWidth > 0; }).map(function (el) {
        return {
          x: el.offsetLeft + host.clientLeft + el.offsetWidth / 2 - w / 2,
          /* 顶部中心线的绝对 y（相对宿主顶）；镜片里再换算到形状中心 */
          top: el.offsetTop + host.clientTop + el.offsetHeight / 2,
          r: el.offsetWidth / 2,
          el: el
        };
      }).sort(function (a, b) { return a.x - b.x; }).slice(0, DROPLETS);
      while (budSprings.length < buds.length) budSprings.push({ x: 0, v: 0 });
      /* 身体右端回缩到第一颗水滴左边，回缩量 = 整排水滴 + 间隙（glass-layer 的 budPull） */
      shape.pull = buds.length > 1
        ? Math.max(0, w / 2 - (buds[0].x - buds[0].r - Math.max(0, buds[1].x - buds[1].r - buds[0].x - buds[0].r)))
        : 0;
      if (bodyH > 0) {
        closedBox = { l: -PAD, t: -PAD_TOP, w: w + PAD * 2, h: HEIGHT + PAD_TOP + PAD_BOTTOM };
        openBox = { l: -PAD, t: -PAD_TOP, w: w + PAD * 2, h: HEIGHT + bodyH + PAD_TOP + PAD_BOTTOM };
      } else {
        closedBox = openBox = { l: -PAD, t: -PAD_TOP, w: w + PAD * 2, h: HEIGHT + PAD_TOP + PAD_BOTTOM };
      }
      page.stale = true;
      view.dirty = true;
      engine.wake();
    }

    function readBody() {
      if (!body) return;
      var maxH = Math.min(320, window.innerHeight * 0.6);
      var want = Math.min(body.scrollHeight, maxH);
      if (Math.abs(want - bodyH) > 0.5) {
        bodyH = want;
        measure();
      }
    }

    /* ── 每帧 ── */
    function step(dt) {
      var red = reduced();
      var moving = false;

      /* 图层水滴：只在空字段、聚焦或悬停、且装得下两颗以上时才分出来 */
      couldApart = buds.length > 1 && !open && (focused || hovered);
      if (!couldApart) rested = false;
      var want = couldApart && rested;
      if (red) want = false;
      if (want !== apart) { apart = want; budClock = 0; }
      melt = Math.max(0, melt - dt * (1000 / MELT_MS));
      if (!apart && melt <= 0 && open) { /* 融化完了，才允许展开 */ }
      if (melt > 0) moving = true;

      /* 身体回缩 */
      if (E.stepSpring(drop, apart ? 1 : 0, SPRINGS.budBody, dt)) moving = true;
      if (Math.abs(drop.x - (apart ? 1 : 0)) < 0.002 && Math.abs(drop.v) < 0.02) {
        drop.x = apart ? 1 : 0; drop.v = 0;
      }

      /* 每颗水滴：身体先退，第一颗 WAIT 后出来，其余每颗错开 stagger */
      if (buds.length) {
        budClock = apart ? budClock + dt : 0;
        for (var i = 0; i < buds.length; i++) {
          var due = apart && budClock >= BUD.wait + (i ? BUD.lead + (i - 1) * BUD.stagger : 0);
          if (E.stepSpring((budSprings[i] || (budSprings[i] = { x: 0, v: 0 })), due ? 1 : 0, due ? SPRINGS.budOut : SPRINGS.budIn, dt)) moving = true;
          if (Math.abs(budSprings[i].x - (due ? 1 : 0)) < 0.002 && Math.abs(budSprings[i].v) < 0.02) {
            budSprings[i].x = due ? 1 : 0; budSprings[i].v = 0;
          }
        }
      }

      /* 高度：结果出现就长，清空就收（SEARCH.opening / closing） */
      goal = HEIGHT + (open ? bodyH : 0);
      if (red) { tall.x = goal; tall.v = 0; }
      else if (E.stepSpring(tall, goal, open ? TALL_OPEN : TALL_CLOSE, dt)) moving = true;
      if (Math.abs(tall.x - goal) < 0.35 && Math.abs(tall.v) < 0.6) { tall.x = goal; tall.v = 0; }
      h = Math.max(HEIGHT * 0.85, tall.x);

      /* 按下 / 悬停膨胀 */
      var down = pressed && !apart;
      var hov = hovered && !down && !apart ? 1 : 0;
      var a = E.stepSpring(press, down ? 1 : 0, SPRINGS.press, dt);
      var b = E.stepSpring(growX, hov, SPRINGS.hoverX, dt);
      var c = E.stepSpring(growY, hov, SPRINGS.hoverY, dt);
      var d = E.stepSpring(scale, down ? PRESS_SCALE : hov ? HOVER_SCALE : 1, SPRINGS.press, dt);
      if (a || b || c || d) moving = true;

      if (w < 2) return moving;

      /* 宿主高度就地写（官方也是每帧写 height，只为开合那 0.25s 付费） */
      var hh = (Math.round(h * 2) / 2).toFixed(2);
      if (hh !== lastH) {
        lastH = hh;
        host.style.height = hh + 'px';
        if (clipEl) clipEl.style.height = hh + 'px';
      }

      /* 画布框：关着用 48 的小框，开了用「字段 + 结果」的大框；只在真正切换时换一次 */
      var want2 = (open || tall.x > HEIGHT + 0.5 || melt > 0) ? openBox : closedBox;
      if (want2 !== box) {
        box = want2;
        page.stale = true;
        view.dirty = true;
      }

      /* ── 几何 ── */
      var k = lerp(1, PRESS_SCALE, clamp(press.x, -0.12, 1.15));
      var t = clamp(drop.x, 0, 1.06);
      var pull = shape.pull * t;
      shape.hx = Math.max(0.5, (w / 2 - pull / 2) * k + h * HOVER_GROW * growX.x);
      shape.hy = Math.max(0.5, (h / 2) * k + h * HOVER_GROW * growY.x);
      shape.bodyX = -(pull / 2) * k;
      shape.r = Math.min(RADIUS, shape.hx, shape.hy);

      /* 水滴位置与尺寸：第一颗从身体端头长出来，其余从第一颗的位置扩散到自己的位置 */
      for (var j = 0; j < buds.length; j++) {
        var bd = buds[j], sp = budSprings[j];
        var dOut = Math.min(sp.x, 1 + BUD.overshoot);
        var size = lerp(BUD.seed, 1, smooth(0, Math.min(1, BUD.grown + j * BUD.grownStep), dOut));
        var dx = buds.length > 1 ? lerp(lerp(buds[0].x, bd.x, clamp(BUD.from)), bd.x, dOut) : bd.x;
        /* 元素跟着水滴走：--gs-drop-x / -size / -out（内容和图标随玻璃一起动） */
        setVar(bd.el, '--gs-drop-x', (dx - bd.x).toFixed(2) + 'px');
        setVar(bd.el, '--gs-drop-size', size.toFixed(3));
        setVar(bd.el, '--gs-drop-out', clamp(dOut).toFixed(3));
        /* 图标：从 iconFrom 开始浮现，iconTo 全显；从自身中心放大、从 iconBlur 的模糊里清出来。
           模糊量化成半像素一档——连续可变会让浏览器每帧把这层重新光栅化。 */
        var fo = clamp((clamp(dOut) - 0.7) / 0.29);
        setVar(bd.el, '--gs-drop-o', fo.toFixed(3));
        var bl = dOut >= 0.999 ? 0 : Math.round(7 * (1 - fo) * 2) / 2;
        setVar(bd.el, '--gs-drop-blur', bl + 'px');
      }
      /* 分出/收回时给输入区让位：行尾内边距一次过渡到位 */
      if (apart !== lastApart) {
        lastApart = apart;
        host.style.setProperty('--gs-room', apart ? (buds.length * (HEIGHT + GAP)) + 'px' : '0px');
      }

      return moving || (t > 0 && t < 1);
    }

    /* ── 镜片 ── */
    function buildLens(refresh) {
      if (w < 2) return null;
      if (refresh) {
        var s = engine.resolveColor(E.surfaceColorOf(host.parentElement));
        surface = [s[0], s[1], s[2]];
        var lum = 0.2126 * surface[0] + 0.7152 * surface[1] + 0.0722 * surface[2];
        ink = lum > 0.5 ? [1, 1, 1] : [0, 0, 0];
      }
      var bh = shape.hy * 2;
      var unit = Math.min(bh, HEIGHT) / DESIGN_HEIGHT;

      /* 水滴数组（相对形状中心） */
      var droplets = buds.length ? buds.map(function (bd, i) {
        var sp = budSprings[i] || { x: 0 };
        var dOut = Math.min(sp.x, 1 + BUD.overshoot);
        if (dOut <= 0.001) return null;
        var size = lerp(BUD.seed, 1, smooth(0, Math.min(1, BUD.grown + i * BUD.grownStep), dOut));
        var dx = buds.length > 1 ? lerp(lerp(buds[0].x, bd.x, clamp(BUD.from)), bd.x, dOut) : bd.x;
        var soft = bh * BUD.softness * smooth(0, 0.15, dOut) * (1 - smooth(0.8, 1, dOut));
        return { x: dx, y: bd.top - h / 2, r: bd.r * size, k: soft };
      }).filter(Boolean) : undefined;

      return {
        left: box.l,
        top: box.t,
        width: box.w,
        height: box.h,
        unit: unit,
        cx: w / 2 - box.l,
        cy: h / 2 - box.t,
        hx: shape.hx,
        hy: shape.hy,
        radius: shape.r,
        bodyX: shape.bodyX,
        bevel: Math.max(2, Math.min(bh * 0.42, 22)),
        shadow: SHADOW,
        shadowSoftness: 26,
        shadowOffset: 10,
        shadowFlush: true,
        strength: 0,
        color: E.mixRgb(ink, [1, 1, 1], 0.86),
        border: [0, 0, 0],
        borderAlpha: OUTLINE_ALPHA,
        borderWidth: OUTLINE_WIDTH,
        surface: surface,
        edgeClear: 0.2,
        cursorLight: true,
        pointerLight: true,
        screenX: hostLeft + w / 2,
        screenY: hostTop + h / 2,
        scale: 1,
        droplets: droplets,
        tune: {
          rim: RIM, inner: INNER, reflection: REFL, caustic: CAUSTIC,
          saturation: SAT, bendCurve: 1.6, bendDepth: 1, frostEdge: 1, fresnel: 1
        },
        refraction: {
          paint: paint,
          refract: 0,
          magnify: 0,
          dispersion: 0,
          blurCenter: 0.35,
          blurEdge: 2.2,
          frost: TINT,
          blur: FIELD_BLUR,
          blurMix: 1,
          radial: 0
        }
      };
    }

    /* ── 背景快照 ── */
    function paint(back) { window.__gsPaintN = (window.__gsPaintN || 0) + 1;
      var tgt = back.canvas;
      if (!page.ctx) page.ctx = page.canvas.getContext('2d');
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var pw = Math.max(2, Math.round(box.w * dpr));
      var ph = Math.max(2, Math.round(box.h * dpr));
      var wKey = box.l + ':' + box.t + ':' + box.w + ':' + box.h + ':' + hostLeft + ':' + hostTop;
      var again = !!page.ctx && (page.stale || wKey !== page.key
        || page.canvas.width !== pw || page.canvas.height !== ph);
      /* 尺寸没变、只是页面内容变了（背景视频、光标闪烁）时不立刻重抓整页快照：
         一次 drawDom 走遍整棵 DOM，是这块玻璃最贵的一步。160ms 一次足够，
         玻璃本身是模糊的，看不出延迟。 */
      var sizeShift = wKey !== page.key || page.canvas.width !== pw || page.canvas.height !== ph;
      var nowT = performance.now();
      if (again && !sizeShift && nowT - snapT < 160) again = false;
      if (again) snapT = nowT;
      if (again) {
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
          onStale: function () { page.stale = true; view.dirty = true; engine.wake(); },
          found: found
        });
        page.pinned = found.pinned;
        page.uploaded = '';
      }
      back.save();
      back.setTransform(1, 0, 0, 1, 0, 0);
      back.drawImage(page.canvas, 0, 0, pw, ph, 0, 0, Math.min(tgt.width, pw), Math.min(tgt.height, ph));
      back.restore();
      var read = page.key;
      if (!again && page.uploaded === read) return false;
      page.uploaded = read;
      return true;
    }

    /* ── 视图 ── */
    var view = {
      canvas: canvas,
      ctx: ctx,
      dirty: true,
      visible: false,
      button: false,
      pull: false,
      step: function (dt) {
        try { return step(dt); } catch (e) { window.__gsErr = String(e && e.stack || e); throw e; }
      },
      lens: buildLens,
      drawn: function () { window.__gsDrawn = (window.__gsDrawn || 0) + 1;
        if (ready) return;
        ready = true;
        host.dataset.glassReady = '';
      },
      lost: function () { delete host.dataset.glassReady; }
    };

    var clipEl = host.querySelector('.gs-clip');

    /* ── 事件 ── */
    var restTimer = 0;
    function armRest() {
      if (restTimer) clearTimeout(restTimer);
      restTimer = setTimeout(function () {
        restTimer = 0;
        if (couldApart) { rested = true; view.dirty = true; engine.wake(); }
      }, WAIT_APART);
    }
    input.addEventListener('focus', function () { focused = true; armRest(); view.dirty = true; engine.wake(); });
    input.addEventListener('blur', function () { focused = false; view.dirty = true; engine.wake(); });
    input.addEventListener('input', function () {
      var has = input.value.length > 0;
      if (has) melt = 1;
      setOpen(has);
    });
    host.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      hovered = true; armRest(); view.dirty = true; engine.wake();
    });
    host.addEventListener('pointerleave', function () {
      hovered = false; pressed = false; view.dirty = true; engine.wake();
    });
    host.addEventListener('pointerdown', function () { pressed = true; engine.wake(); });
    host.addEventListener('pointerup', function () { pressed = false; engine.wake(); });

    function setOpen(v) {
      if (open === v) { return; }
      open = !!v;
      if (open) readBody();
      view.dirty = true;
      engine.wake();
    }

    /* ── 水滴 = 搜索源：第 0 颗「全部」，其余是最近聊过的几个会话 ── */
    function maxTs(c) {
      if (!c || !c.history || !c.history.length) return 0;
      var m = 0;
      for (var i = 0; i < c.history.length; i++) {
        var t = Number(c.history[i].timestamp) || 0;
        if (t > m) m = t;
      }
      return m;
    }
    function putDrop(el, name, avatar) {
      var ic = el.querySelector('.gs-drop-ic');
      if (!ic) return;
      ic.textContent = '';
      if (avatar) {
        var img = document.createElement('img');
        img.src = avatar;
        img.alt = '';
        ic.appendChild(img);
      } else {
        ic.textContent = name;
      }
    }
    function fillDrops() {
      var d = window.db;
      if (!d || !drops.length) return;
      var list = [];
      (d.characters || []).forEach(function (c) {
        list.push({ id: c.id, name: c.remarkName || c.name || '未命名', avatar: c.avatar, pinned: !!c.isPinned, ts: maxTs(c) });
      });
      (d.groups || []).forEach(function (g) {
        list.push({ id: g.id, name: g.name || '群聊', avatar: g.avatar, pinned: !!g.isPinned, ts: maxTs(g) });
      });
      list = list.filter(function (c) { return c.ts > 0; });
      list.sort(function (a, b) {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.ts - a.ts;
      });
      var recent = list.slice(0, Math.max(0, drops.length - 1));
      drops.forEach(function (el, i) {
        if (i === 0) {
          el.dataset.gsDrop = 'all';
          putDrop(el, 'ALL', '');
          el.title = '全部范围';
          el.setAttribute('aria-label', '搜索全部范围');
        } else {
          var c = recent[i - 1];
          if (!c) { el.dataset.gsDrop = ''; el.style.display = 'none'; return; }
          el.dataset.gsDrop = c.id;
          putDrop(el, c.name.slice(0, 1), c.avatar);
          el.title = c.name;
          el.setAttribute('aria-label', '只搜「' + c.name + '」');
        }
      });
      measure();
    }
    function onDropClick(e) {
      var el = e.currentTarget;
      var id = el.dataset.gsDrop;
      if (!id) return;
      e.preventDefault();
      try {
        if (typeof SearchSystem !== 'undefined' && SearchSystem) {
          SearchSystem.currentScope = id;
          SearchSystem.updateScopeUI();
          var kw = input.value.trim();
          if (kw) SearchSystem.performSearch(kw);
        }
      } catch (err) { /* 搜索模块未就绪时只做视觉 */ }
      rested = false;
      apart = false;
      view.dirty = true;
      engine.wake();
      input.focus();
    }
    drops.forEach(function (el) { el.addEventListener('click', onDropClick); });

    /* 只在「真的进入了视野」时放行，不把它设回 false：
       字段在 screen 切换过程中会短暂被判为不可见，而引擎一旦认定不可见就一帧都不画 */
    var io = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      view.visible = true; view.dirty = true; engine.wake();
    });
    io.observe(host);
    var ro = new ResizeObserver(function () { measure(); });
    ro.observe(host);
    if (body) {
      new ResizeObserver(function () { readBody(); }).observe(body);
      new MutationObserver(function () { readBody(); }).observe(body, { childList: true, subtree: true, characterData: true });
    }

    measure();
    engine.add(view);
    /* 字段是页面里常驻可见的控件：先当作可见，第一帧就画出来；
       IO 之后仍然会按真实相交情况校正 */
    view.visible = true;
    view.dirty = true;
    engine.wake();
    readBody();

    var ctl = {
      open: function () { setOpen(true); },
      close: function () { setOpen(false); },
      refresh: function () { measure(); readBody(); },
      fill: fillDrops,
      destroy: function () {
        engine.remove(view);
        canvas.remove();
        delete host.dataset.gsAttached;
      }
    };
    host.__gsController = ctl;
    fillDrops();
    return ctl;
  }

  window.GlassSearch = { attach: attach, HEIGHT: HEIGHT, GAP: GAP, BODY_MIN: BODY_MIN };
  /* 给 search_glass.js 用：每次进搜索页时按最近会话刷新水滴 */
  window.GlassSearchFill = function () {
    if (window.__gsCtl) window.__gsCtl.fill();
  };

  /* 自启动：搜索页的字段 + 结果区 */
  function boot() {
    var host = document.getElementById('gs-field');
    if (!host) return;
    var drops = Array.prototype.slice.call(host.querySelectorAll('[data-gs-drop]'));
    var input = document.getElementById('search-history-input');
    var body = document.getElementById('gs-body');
    if (!input) return;
    var ctl = attach({ host: host, drops: drops, input: input, body: body });
    window.__gsCtl = ctl;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
