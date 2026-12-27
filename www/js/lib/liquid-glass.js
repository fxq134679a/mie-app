/* liquid-glass.js — vanilla port of bilalgursen/liquid-glass GlassLayer (clear glass).
 * Needs LGEngine (engine.ts) and LGDom (dom-snapshot.ts) loaded first.
 * MIT — https://github.com/bilalgursen/liquid-glass
 */
(function () {
  'use strict';
  var E = window.LGEngine, D = window.LGDom;
  if (!E || !D) return;

  /* 按压回弹（参考图《按压回弹》）：按下缩到 0.94，松手用弹簧弹回 1，刚度 260 / 阻尼 12（略带过冲）；
     悬停不再放大，保证松手后稳稳回到原大小。材质与折射参数全部保持原样。 */
  var PRESS_SCALE = 0.94;
  var HOVER_SCALE = 1;
  var PRESS_SPRING = { omega: Math.sqrt(260), zeta: 12 / (2 * Math.sqrt(260)) };
  var HOVER_GROW = 0.08;
  var MAX_GROW_PX = 6;
  var DESIGN_HEIGHT = E.DESIGN_HEIGHT;

  var GLASS_CSS = E.TEMPO_CSS + '\n' +
    '@layer components{:where([data-glass-host]){position:relative;isolation:isolate}}' +
    '[data-glass-host],[data-glass-anchor]{-webkit-tap-highlight-color:transparent}' +
    '[data-glass-host][data-glass-ready]{background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' +
    '@keyframes glass-in{from{opacity:0;filter:blur(3px);transform:translateY(4px)}}' +
    '[data-glass-in]{animation:glass-in var(--glass-swap-time,.38s) var(--glass-swap-ease,cubic-bezier(.2,.8,.2,1)) both}' +
    '@keyframes glass-letter{from{opacity:0;filter:blur(10px) brightness(0)}}' +
    '[data-glass-letter]{animation:glass-letter var(--glass-letter-time,.4s) var(--glass-letter-ease,ease-out) both;animation-delay:calc(var(--glass-c,0) * .01s)}' +
    '@keyframes glass-fade{from{opacity:0}}' +
    '@media (prefers-reduced-motion:reduce){[data-glass-in],[data-glass-letter]{animation:glass-fade .15s ease-out both}}';

  if (!document.getElementById('liquid-glass-style')) {
    var style = document.createElement('style');
    style.id = 'liquid-glass-style';
    style.textContent = GLASS_CSS;
    document.head.appendChild(style);
  }

  function attach(host) {
    if (!host || host.dataset.glassAttached) return null;
    var engine = E.getGlassEngine();
    if (!engine) return null;
    var canvas = host.querySelector('canvas[data-glass-canvas]');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.setAttribute('data-glass-canvas', '');
      host.insertBefore(canvas, host.firstChild);
    }
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.position = 'absolute';
    canvas.style.zIndex = '-1';
    canvas.style.maxWidth = 'none';
    canvas.style.pointerEvents = 'none';
    canvas.style.width = '0';
    canvas.style.height = '0';
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    host.dataset.glassAttached = '';
    host.setAttribute('data-glass-host', '');

    var w = 0, h = 0;
    var surface = [1, 1, 1];
    var color = [1, 1, 1];
    var colorT = 1;
    var sampled = false;
    var pressed = false, hovered = false, ready = false;
    var press = { x: 0, v: 0 }, growX = { x: 0, v: 0 }, growY = { x: 0, v: 0 }, scale = { x: 1, v: 0 };
    var page = {
      canvas: document.createElement('canvas'), ctx: null, key: '', at: 0, stale: true, fill: '',
      size: '', lx: 0, ly: 0, sx: 0, sy: 0, pinned: [], painted: [], pins: [], rigid: false,
      ex: 0, ey: 0, a: 1, d: 1, e: 0, f: 0,
      box: { left: 0, top: 0, right: 0, bottom: 0 }, read: '', scrolled: false, timer: 0, near: undefined
    };
    var unstretched = '', unstretchedAt = '';

    var maxScale = function () { return 1 + (2 * MAX_GROW_PX) / Math.max(w, 1); };
    var dirty = function () { view.dirty = true; engine.wake(); };

    var view = {
      canvas: canvas,
      ctx: ctx,
      dirty: true,
      visible: false,
      button: true,
      pull: true,
      grow: 1,
      step: function (dt, still) {
        if (still) {
          press.x = growX.x = growY.x = press.v = growX.v = growY.v = 0;
          scale.x = 1;
          view.grow = 1;
          pressed = hovered = false;
          if (colorT !== 1) view.dirty = true;
          colorT = 1;
          return false;
        }
        var hov = hovered ? 1 : 0;
        var down = pressed || view.held === true;
        var target = down ? Math.min(PRESS_SCALE, maxScale()) : hov ? Math.min(HOVER_SCALE, maxScale()) : 1;
        var a = E.stepSpring(press, down ? 1 : 0, PRESS_SPRING, dt);
        var b = E.stepSpring(growX, hov, E.SPRINGS.hoverX, dt);
        var c = E.stepSpring(growY, hov, E.SPRINGS.hoverY, dt);
        var d = E.stepSpring(scale, target, PRESS_SPRING, dt);
        view.grow = scale.x;
        var fading = 1 - colorT > 0.004;
        colorT = fading ? colorT + (1 - colorT) * Math.min(1, dt * 14) : 1;
        return a || b || c || d || fading;
      },
      lens: function (refresh) {
        if (refresh) {
          w = host.offsetWidth;
          h = host.offsetHeight;
          var st = getComputedStyle(host);
          var pxOf = function (v) { return v.endsWith('%') ? (Math.min(w, h) * parseFloat(v)) / 100 : parseFloat(v) || 0; };
          var rad = pxOf(st.borderTopLeftRadius);
          var corner = rad >= Math.min(w, h) / 2 - 0.5 ? null : rad;
          var s = engine.resolveColor(E.surfaceColorOf(host.parentElement));
          surface = [s[0], s[1], s[2]];
          var luminance = 0.2126 * surface[0] + 0.7152 * surface[1] + 0.0722 * surface[2];
          var tc = luminance > 0.5 ? [1, 1, 1] : [0, 0, 0];
          var tone = 0.2126 * tc[0] + 0.7152 * tc[1] + 0.0722 * tc[2] > 0.5 ? 'light' : 'dark';
          host.dataset.glassTone = tone;
          color = [tc, tc];
          colorT = 1;
          sampled = true;
        }
        if (w < 2 || h < 2) return null;

        var p = E.clamp(press.x, -0.12, 1.15);
        var sc = Math.max(0.5, scale.x);
        var k = E.lerp(1, Math.min(PRESS_SCALE, maxScale()), p) / sc;
        var grow = (h * HOVER_GROW) / sc;
        var px = view.pulled ? view.pulled.sx : 1;
        var py = view.pulled ? view.pulled.sy : 1;
        var most = px === 1 && py === 1 ? 0 : (Math.max(w, h) <= E.PULL.smallUntil ? E.PULL.smallStretchMax : E.PULL.stretchMax);
        var melt = Math.ceil(E.cohesionSoftness(h) / 4) + 3;
        var soften = 34 * 1.5;
        var below = (22 * 1.6 + soften) / DESIGN_HEIGHT;
        var padX = Math.max(8, Math.ceil(((w / 2) * k + grow * growX.x) * (1 + most) - w / 2 + 2), melt);
        var hy = ((h / 2) * k + grow * growY.x) * py;
        var above = Math.max(10, Math.ceil(hy * (1 + most) - h / 2 + 2), melt);
        var padBottom = Math.max(Math.round(h * Math.max(0.8, below + 0.08) + 4), above);
        var origin = (padX + w / 2) + 'px ' + (above + h / 2) + 'px';
        var undo = px === 1 && py === 1 ? '' : ((1 / px).toFixed(6) + ' ' + (1 / py).toFixed(6));
        if (undo !== unstretched || (undo && origin !== unstretchedAt)) {
          canvas.style.transformOrigin = unstretchedAt = origin;
          canvas.style.scale = unstretched = undo;
        }
        var rect = host.getBoundingClientRect();
        var pc = E.clamp(press.x);
        var unit = h / DESIGN_HEIGHT;
        var bevel = E.lerp(DESIGN_HEIGHT * 0.42, 62, pc);
        var radius = 999;
        var hx = ((w / 2) * k + grow * growX.x) * px;
        var boxW = w + 2 * padX;
        var boxH = h + above + padBottom;

        var lens = {
          left: -padX - host.clientLeft,
          top: -above - host.clientTop,
          width: boxW,
          height: boxH,
          unit: unit,
          cx: padX + w / 2,
          cy: above + h / 2,
          hx: hx,
          hy: hy,
          radius: radius,
          bodyX: 0,
          bevel: bevel,
          shadow: (0.12 * E.lerp(0.55, 1, pc)) / 1,
          shadowSoftness: 34 * E.lerp(0.6, 1, pc),
          shadowOffset: 22 * E.lerp(0.5, 1, pc),
          strength: 1,
          color: E.mixRgb(color[0], color[1], colorT),
          surface: surface,
          edgeClear: 0.2,
          cursorLight: true,
          pointerLight: true,
          screenX: rect.left + rect.width / 2,
          screenY: rect.top + rect.height / 2,
          scale: rect.width / Math.max(w * px, 1e-3),
          reflection: {
            height: h,
            live: false,
            paint: function (around, reach) {
              var r = host.getBoundingClientRect();
              var bx = { left: r.left + (r.width - w) / 2 - padX, top: r.top + (r.height - h) / 2 - above, width: boxW, height: boxH };
              D.drawAround(around, document.body, bx, reach, {
                skip: function (el) { return el === host || el.hasAttribute('data-glass-skip'); }
              });
            }
          },
          refraction: {
            paint: function (back) {
              back.translate(padX, above);
              var fill = E.rgbCss(surface);
              var recoloured = fill !== page.fill;
              page.fill = fill;
              back.fillStyle = fill;
              back.fillRect(-padX, -above, boxW, boxH);
              var root = document.body;
              var r = host.getBoundingClientRect();
              var lx = r.left + (r.width - w) / 2;
              var ly = r.top + (r.height - h) / 2;
              var target = back.canvas;
              var key = target.width + ':' + target.height + ':' + Math.round(lx * 2) + ':' + Math.round(ly * 2) + ':' + Math.round(scrollX) + ':' + Math.round(scrollY);
              var now = performance.now();
              if (!page.ctx) page.ctx = page.canvas.getContext('2d');
              var region = { left: lx - padX, top: ly - above, right: lx + w + padX, bottom: ly + h + padBottom };
              var dx = lx - page.lx + scrollX - page.sx;
              var dy = ly - page.ly + scrollY - page.sy;
              var touching = page.pinned.filter(function (el) {
                var b = el.getBoundingClientRect();
                return b.width > 0 && b.height > 0 && b.right > region.left && b.left < region.right && b.bottom > region.top && b.top < region.bottom;
              });
              var still = scrollX === page.sx && scrollY === page.sy
                ? touching.every(function (el) { return page.painted.indexOf(el) >= 0; })
                : page.rigid && !touching.length;
              var rides = !still && page.size === target.width + ':' + target.height && Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05;
              var at = back.getTransform();
              var moved = key !== page.key;
              var aged = now - page.at > 120;
              var again = !!page.ctx && (page.stale || (moved && !rides) || (aged && !rides));
              var carried = rides && page.scrolled;
              page.scrolled = false;
              if (page.near !== view.near) { page.near = view.near; page.stale = true; }
              if (page.ctx && again) {
                page.stale = false;
                page.key = key;
                page.at = now;
                page.size = target.width + ':' + target.height;
                page.lx = lx; page.ly = ly; page.sx = scrollX; page.sy = scrollY;
                page.ex = 0; page.ey = 0; page.a = at.a; page.d = at.d; page.e = at.e; page.f = at.f;
                page.box = { left: -padX, top: -above, right: w + padX, bottom: h + padBottom };
                if (page.canvas.width !== target.width || page.canvas.height !== target.height) {
                  page.canvas.width = target.width;
                  page.canvas.height = target.height;
                }
                var pc2 = page.ctx;
                pc2.setTransform(1, 0, 0, 1, 0, 0);
                pc2.clearRect(0, 0, page.canvas.width, page.canvas.height);
                pc2.setTransform(at.a, at.b, at.c, at.d, at.e, at.f);
                var found = { pinned: [], touched: false, loose: false };
                D.drawDom(pc2, root, {
                  origin: { left: lx, top: ly },
                  region: region,
                  pinnedIn: region,
                  skip: function (el) { return el === host || el.hasAttribute('data-glass-skip') || (!!view.near && view.near.indexOf(el) >= 0); },
                  onStale: function () { page.stale = true; view.dirty = true; engine.wake(); },
                  found: found
                });
                page.pinned = found.pinned;
                page.rigid = !found.loose;
                page.painted = [];
                page.pins = [];
                for (var i = 0; i < (found.touched ? found.pinned.length : 0); i++) {
                  var el = found.pinned[i];
                  var b = el.getBoundingClientRect();
                  if (!(b.width > 0 && b.height > 0 && b.right > region.left && b.left < region.right && b.bottom > region.top && b.top < region.bottom)) continue;
                  page.painted.push(el);
                  page.pins.push({ left: b.left - lx, top: b.top - ly, right: b.right - lx, bottom: b.bottom - ly });
                }
              }
              var kept = !again;
              var ox = kept ? -Math.round(page.a * dx + page.e - at.e) : 0;
              var oy = kept ? -Math.round(page.d * dy + page.f - at.f) : 0;
              back.save();
              back.setTransform(1, 0, 0, 1, 0, 0);
              back.drawImage(page.canvas, ox, oy);
              back.restore();
              var read = target.width + ':' + target.height + ':' + ox + ':' + oy;
              var shifted = read !== page.read;
              page.read = read;
              if (carried && aged && !again) {
                page.stale = true;
                view.repaint = true;
                engine.wake();
              }
              return again || recoloured || shifted;
            },
            refract: E.lerp(44, 37, pc),
            magnify: 0,
            dispersion: 0.12,
            blurCenter: 0.35,
            blurEdge: 2.2,
            frost: 0,
            blur: 0
          }
        };
        return lens;
      },
      drawn: function () {
        if (ready) return;
        ready = true;
        host.dataset.glassReady = '';
      },
      lost: function () {
        delete host.dataset.glassReady;
        view.grow = 1;
      }
    };

    var isDisabled = function () { return host.matches(':disabled, [aria-disabled="true"]'); };
    var onDown = function () { if (isDisabled()) return; pressed = true; engine.wake(); };
    var onUp = function () { pressed = false; engine.wake(); };
    var onEnter = function (e) { if (e.pointerType !== 'mouse' || isDisabled()) return; hovered = true; dirty(); };
    var onLeave = function () { pressed = false; hovered = false; dirty(); };
    host.addEventListener('pointerdown', onDown);
    host.addEventListener('pointerup', onUp);
    host.addEventListener('pointercancel', onUp);
    host.addEventListener('pointerenter', onEnter);
    host.addEventListener('pointerleave', onLeave);
    var io = new IntersectionObserver(function (entries) { view.visible = entries[0].isIntersecting; dirty(); });
    io.observe(host);
    var ro = new ResizeObserver(dirty);
    ro.observe(host);
    host.addEventListener('glass-measure', dirty);
    var mo = new MutationObserver(dirty);
    mo.observe(host, { childList: true, attributes: true, attributeFilter: ['class', 'disabled', 'aria-pressed'] });
    var onScroll = function (e) {
      var box = e.target instanceof Element ? e.target : null;
      if (!box) page.scrolled = true;
      else if (box.contains(host)) page.stale = true;
      view.repaint = true;
      engine.wake();
    };
    addEventListener('scroll', onScroll, { passive: true, capture: true });
    engine.add(view);
    return view;
  }

  window.LiquidGlass = { attach: attach };
})();
