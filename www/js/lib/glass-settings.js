/* glass-settings.js — Claude 角色设置里的卡片接入 Liquid Glass（同一套 WebGL optics）
 * 参考《液态玻璃_技术方案_v3》：共享同一张全屏背景快照，每张卡片按自己的 rect 取局部背景，
 * 由 LGEngine 做圆角遮罩 / 折射 / 边缘高光 / 内部波动；支持「磨砂 / 通透」两档材质。
 */
(function () {
  'use strict';
  var E = window.LGEngine, D = window.LGDom;
  if (!E || !D) return;
  var engine = null;
  try { engine = E.getGlassEngine(); } catch (e) { return; }
  if (!engine) return;

  var CFG = { pad: 36, padTop: 26, padBottom: 48 };
  var MODES = {
    /* 磨砂：高 tint + 模糊，像雾面白玻璃，保留淡淡边缘高光 */
    frost: { tint: 0.56, blur: 18, refract: 12, dispersion: 0.06, bevel: 8, shadow: 0.07, shadowSoft: 20, shadowOff: 4 },
    /* 通透：几乎不加底色，靠折射、边缘高光和极轻模糊 */
    clear: { tint: 0.015, blur: 0.3, refract: 24, dispersion: 0.16, bevel: 9, shadow: 0.08, shadowSoft: 24, shadowOff: 5 }
  };
  var currentMode = 'clear';
  /* 让 CSS 兜底卡片知道当前是「通透」还是「磨砂」，首帧跟最终玻璃观感对齐，不先露白底 */
  function syncModeAttr() {
    var scr = document.getElementById('chat-settings-screen');
    if (scr) scr.setAttribute('data-a-glass-mode', currentMode);
  }

  /* 同一张全屏背景快照，所有卡片共享（PDF §02：同一背景源，按元素位置局部采样） */
  var page = { canvas: document.createElement('canvas'), ctx: null, stale: true, w: 0, h: 0 };

  var views = [];
  var refreshTimer = 0;
  var scanTimer = 0;

  /* ── 冻结（20261226 液态玻璃提速）：滚动列表 / 卡片滑出屏幕时先不重画，
     停手 150ms 后再统一补一帧；屏内画面保持最后一帧，看不出变化 ── */
  var frozenAll = false, freezeTimer = 0, freezeUntil = 0;
  function hasVisibleView() {
    for (var i = 0; i < views.length; i++) { if (views[i].view && views[i].view.visible) return true; }
    return false;
  }
  function unfreezeAll() {
    freezeTimer = 0;
    var now = performance.now();
    if (now < freezeUntil) { freezeTimer = setTimeout(unfreezeAll, Math.max(20, freezeUntil - now)); return; }
    frozenAll = false;
    for (var i = 0; i < views.length; i++) {
      var v = views[i].view;
      if (!v || v.__ioFrozen) continue;
      v.frozen = false;
      if (v.visible) { v.dirty = true; v.repaint = true; }
    }
    page.stale = true;
    try { engine.wake(); } catch (e) { /* ignore */ }
  }
  function freezeAll(ms) {
    freezeUntil = Math.max(freezeUntil, performance.now() + ms);
    frozenAll = true;
    for (var i = 0; i < views.length; i++) { if (views[i].view) views[i].view.frozen = true; }
    if (!freezeTimer) freezeTimer = setTimeout(unfreezeAll, ms);
  }

  function getPageSnapshot() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var vw = Math.max(2, window.innerWidth), vh = Math.max(2, window.innerHeight);
    var cw = Math.max(2, Math.round(vw * dpr)), ch = Math.max(2, Math.round(vh * dpr));
    if (!page.ctx) page.ctx = page.canvas.getContext('2d');
    if (!page.ctx) return null;
    if (page.w !== cw || page.h !== ch) {
      page.w = cw; page.h = ch;
      page.canvas.width = cw; page.canvas.height = ch;
      page.stale = true;
    }
    if (!page.stale) return page;
    page.stale = false;
    var ctx = page.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var region = { left: 0, top: 0, right: vw, bottom: vh };
    // Claude 模式的角色设置整页不透明（背景就画在 #chat-settings-screen 自己身上）：
    // 只拍设置页这一棵子树就够，不用把后面整张聊天页/主屏 DOM 也画一遍 → 快照快很多，玻璃更快出来
    var snapRoot = document.body;
    try {
      var scrEl = document.getElementById('chat-settings-screen');
      if (scrEl && document.body.classList.contains('a-mode') && scrEl.classList.contains('active')) snapRoot = scrEl;
    } catch (e) { /* ignore */ }
    try {
      D.drawDom(ctx, snapRoot, {
        origin: { left: 0, top: 0 },
        region: region,
        pinnedIn: region,
        skip: function (el) {
          return !!(el && el.hasAttribute && (el.hasAttribute('data-a-glass-card') || el.hasAttribute('data-a-glass-canvas')));
        },
        onStale: function () { page.stale = true; scheduleRefresh(180); }
      });
    } catch (e) { console.warn('[AGlass] backdrop snapshot failed', e); }
    return page;
  }

  function attach(host) {
    if (!host || host.dataset.aGlassCard === '1') return null;
    host.dataset.aGlassCard = '1';
    var canvas = document.createElement('canvas');
    canvas.setAttribute('data-a-glass-canvas', '');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;z-index:-1;pointer-events:none;max-width:none;display:block;width:0;height:0;';
    /* <details> 关闭时非 summary 子节点会被隐藏：把玻璃画布挂进 summary，
       相对 details 左上角定位；展开后画布继续溢出覆盖整张卡片。 */
    var isDetails = host.tagName === 'DETAILS';
    var summary = isDetails ? host.querySelector(':scope > summary') : null;
    if (isDetails && !summary) isDetails = false;
    var mount = (isDetails && !host.open) ? summary : host;
    if (mount === summary) mount.appendChild(canvas); else host.insertBefore(canvas, host.firstChild);
    var ctx = canvas.getContext('2d');
    if (!ctx) {
      host.removeAttribute('data-a-glass-card');
      canvas.remove();
      return null;
    }

    var ctrl = {
      host: host, mount: mount, canvas: canvas, ctx: ctx,
      mountDX: 0, mountDY: 0,
      hostLeft: 0, hostTop: 0, w: 0, h: 0,
      box: { l: 0, t: 0, w: 0, h: 0 },
      shape: { hx: 0, hy: 0, r: 0 },
      surface: [1, 1, 1]
    };

    function paint(backCtx) {
      var pg = getPageSnapshot();
      if (!pg || !pg.ctx) return false;
      var ox = ctrl.hostLeft + ctrl.box.l;
      var oy = ctrl.hostTop + ctrl.box.t;
      var vw = window.innerWidth, vh = window.innerHeight;
      try {
        var pw = pg.canvas.width, ph = pg.canvas.height;
        /* 卡片伸出视口（底部/顶部/左右留白）时，先用快照最近的一条边铺底，
           补上背面没采到背景的区域，避免玻璃在视口边缘发白，等滚动停下才变正常 */
        var edgeY = (oy < 0 && oy + ctrl.box.h <= vh) ? 0 : ph - 1;
        backCtx.drawImage(pg.canvas, 0, edgeY, pw, 1, 0, 0, ctrl.box.w, ctrl.box.h);
        backCtx.drawImage(pg.canvas, 0, 0, pw, ph, -ox, -oy, vw, vh);
      } catch (e) { /* ignore */ }
      return true;
    }

    function buildLens(refresh) {
      if (ctrl.w < 2 || ctrl.h < 2) return null;
      if (refresh) {
        var r = host.getBoundingClientRect();
        var mr = mount.getBoundingClientRect();
        ctrl.hostLeft = r.left; ctrl.hostTop = r.top;
        ctrl.mountDX = mr.left - r.left; ctrl.mountDY = mr.top - r.top;
        try {
          var s = engine.resolveColor(E.surfaceColorOf(host.parentElement));
          ctrl.surface = [s[0], s[1], s[2]];
        } catch (e) { /* keep */ }
      }
      var cfg = MODES[currentMode] || MODES.clear;
      var unit = 1; /* 卡片按 CSS px 直接计算，边缘/阴影随实际尺寸稳定 */
      return {
        left: ctrl.box.l - ctrl.mountDX,
        top: ctrl.box.t - ctrl.mountDY,
        width: ctrl.box.w,
        height: ctrl.box.h,
        unit: unit,
        cx: ctrl.w / 2 - ctrl.box.l,
        cy: ctrl.h / 2 - ctrl.box.t,
        hx: ctrl.shape.hx,
        hy: ctrl.shape.hy,
        radius: ctrl.shape.r,
        bodyX: 0,
        bevel: cfg.bevel,
        shadow: cfg.shadow,
        shadowSoftness: cfg.shadowSoft,
        shadowOffset: cfg.shadowOff,
        shadowFlush: false,
        strength: 1,
        color: [1, 1, 1],
        surface: ctrl.surface,
        edgeClear: 0.2,
        cursorLight: true,
        pointerLight: true,
        screenX: ctrl.hostLeft + ctrl.w / 2,
        screenY: ctrl.hostTop + ctrl.h / 2,
        scale: 1,
        tune: {
          rim: 0.46, inner: 0.2, reflection: 0.3, caustic: 0.2,
          saturation: 1.04, bendCurve: 1.6, bendDepth: 1, frostEdge: 1, fresnel: 0.72
        },
        refraction: {
          paint: paint,
          refract: cfg.refract,
          magnify: 0,
          dispersion: cfg.dispersion,
          blurCenter: 0.35,
          blurEdge: 2.2,
          frost: cfg.tint,
          blur: cfg.blur,
          blurMix: 1,
          radial: 0
        }
      };
    }

    var view = {
      canvas: canvas,
      ctx: ctx,
      dirty: true,
      visible: false,
      frozen: false,
      button: false,
      pull: false,
      step: function () { return false; },
      lens: buildLens,
      drawn: function () { host.dataset.aGlassReady = ''; },
      lost: function () { delete host.dataset.aGlassReady; }
    };
    ctrl.view = view;

    ctrl.measure = function () {
      var r = host.getBoundingClientRect();
      ctrl.hostLeft = r.left; ctrl.hostTop = r.top;
      var w2 = host.clientWidth || r.width;
      var h2 = host.clientHeight || r.height;
      if (w2 < 2 || h2 < 2) {
        if (ctrl.w !== w2 || ctrl.h !== h2) {
          ctrl.w = w2; ctrl.h = h2;
          view.dirty = true; view.repaint = true;
          engine.wake();
        }
        return;
      }
      if (w2 === ctrl.w && h2 === ctrl.h && ctrl.box.w > 0) return;
      ctrl.w = w2; ctrl.h = h2;
      ctrl.box = { l: -CFG.pad, t: -CFG.padTop, w: w2 + CFG.pad * 2, h: h2 + CFG.padTop + CFG.padBottom };
      var cs = getComputedStyle(host);
      var rad = parseFloat(cs.borderTopLeftRadius) || 22;
      ctrl.shape = { hx: w2 / 2, hy: h2 / 2, r: Math.min(rad, w2 / 2, h2 / 2) };
      page.stale = true;
      view.dirty = true; view.repaint = true;
      engine.wake();
    };

    ctrl.measure();
    try {
      var io = new IntersectionObserver(function (es) {
        var e0 = es[0];
        if (e0.isIntersecting) {
          view.__ioFrozen = false;
          if (!frozenAll) view.frozen = false;
          view.visible = true;
          page.stale = true;
          view.dirty = true; view.repaint = true;
          engine.wake();
          return;
        }
        var r = e0.boundingClientRect;
        /* 有正常尺寸但滑出视野：先停掉这块玻璃的重画；尺寸为 0（折叠/隐藏）保持原样 */
        if (r && r.width > 0 && r.height > 0) { view.__ioFrozen = true; view.frozen = true; }
      });
      io.observe(host);
      ctrl.io = io;
    } catch (e) { view.visible = true; }
    try {
      var ro = new ResizeObserver(function () {
        ctrl.measure();
        scheduleRefresh(0);
      });
      ro.observe(host);
      ctrl.ro = ro;
    } catch (e) { /* ignore */ }

    /* details 展开时画布回到宿主内（z-index:-1 在正文下方）；收起时挂进 summary（避免被关闭态隐藏） */
    if (isDetails) {
      host.addEventListener('toggle', function () {
        var next = host.open ? host : (summary || host);
        if (mount === next) return;
        mount = next;
        ctrl.mount = mount;
        if (mount === summary) summary.appendChild(canvas); else host.insertBefore(canvas, host.firstChild);
        ctrl.box = { l: 0, t: 0, w: 0, h: 0 };
        scheduleRefresh(0);
      });
    }

    views.push(ctrl);
    engine.add(view);
    view.dirty = true; view.repaint = true;
    engine.wake();
    return ctrl;
  }

  /* 刷新所有可见玻璃：重新量位置并强制重画共享背景 */
  function refreshAll(remeasure) {
    if (remeasure) {
      for (var i = 0; i < views.length; i++) {
        try { views[i].measure(); } catch (e) { /* ignore */ }
      }
    }
    page.stale = true;
    for (var j = 0; j < views.length; j++) {
      var v = views[j].view;
      if (v && v.visible && !v.frozen) { v.dirty = true; v.repaint = true; }
    }
    try { engine.wake(); } catch (e) { /* ignore */ }
  }

  function scheduleRefresh(delay) {
    if (refreshTimer) return;
    refreshTimer = setTimeout(function () {
      refreshTimer = 0;
      refreshAll(true);
    }, delay == null ? 60 : delay);
  }

  var CARD_SEL = [
    '#a-claude-cats .a-cat-body > .kkt-group',
    '#a-claude-cats .a-cat-body > details.kkt-group',
    '#a-claude-cats #a-bubble-fold > .kkt-group',
    '#a-claude-cats #a-bubble-fold > #bubble-library-entry',
    '#a-claude-cats #a-bubble-fold > .kkt-item',
    '#a-claude-cats #a-mode-look-group',
    '#a-claude-cats #a-weather-section',
    '#a-claude-cats #b-bubble-style-group',
    '#a-claude-cats #a-bubble-style-group',
    '#a-claude-cats #a-bubble-fold > #bubble-library-entry + #bubble-library-group',
    '#a-claude-cats #a-bubble-fold > #a-bubble-style-group',
    '#a-claude-cats .feature-grid',
    '#a-claude-cats details.exclusive-settings-section'
  ].join(', ');

  /* PHONE（B）模式「角色设置风格 · 液态玻璃」复用同一套 WebGL 卡片：
     整页卡片等同 Claude 模式的冷白玻璃观感；其它风格不挂载。 */
  var PHONE_SEL = [
    '#chat-settings-form > .settings-tab-content > .kkt-group',
    '#chat-settings-form > .settings-tab-content > details.exclusive-settings-section',
    '#chat-settings-form > .settings-tab-content > .feature-control-center > .feature-grid'
  ].join(', ');

  /* Claude 模式：折叠/展开分类时，收起会把画布清掉（元素隐藏时测不到尺寸），
     所以收起时先摘掉「已就绪」标记 → 展开瞬间先看到和玻璃一样的 CSS 兜底卡片，然后立刻重画，
     不会再先白一下/空一下再慢慢变玻璃。 */
  var catsObs = null, catsObserved = null;
  function ensureCatsObserver() {
    var cats = document.getElementById('a-claude-cats');
    if (!cats || cats === catsObserved) return;
    if (catsObs) { try { catsObs.disconnect(); } catch (e) { /* ignore */ } }
    catsObserved = cats;
    catsObs = new MutationObserver(function (recs) {
      var touched = false;
      for (var i = 0; i < recs.length; i++) {
        var t = recs[i].target;
        if (!t || t.nodeType !== 1 || !t.classList) continue;
        var cat = t.classList.contains('a-cat') ? t : (t.closest ? t.closest('.a-cat') : null);
        if (!cat) continue;
        touched = true;
        if (cat.classList.contains('a-collapsed')) {
          var hs = cat.querySelectorAll('[data-a-glass-card]');
          for (var j = 0; j < hs.length; j++) hs[j].removeAttribute('data-a-glass-ready');
        }
      }
      if (!touched) return;
      page.stale = true;
      try { scan(); } catch (e) { /* ignore */ }
      scheduleRefresh(0);
    });
    catsObs.observe(cats, { attributes: true, attributeFilter: ['class'], subtree: true });
  }

  function scan() {
    syncModeAttr();
    var screen = document.getElementById('chat-settings-screen');
    if (!screen) return;
    if (document.body.classList.contains('a-mode')) ensureCatsObserver();
    var hosts = [], i;
    if (document.body.classList.contains('a-mode')) {
      if (screen.classList.contains('cs-alt-mode')) return;
      hosts = screen.querySelectorAll(CARD_SEL);
    } else if (screen.classList.contains('liquidglass-theme')) {
      var list = screen.querySelectorAll(PHONE_SEL);
      for (i = 0; i < list.length; i++) {
        var h = list[i];
        /* 折叠 details 内部的子分组已包含在整张卡片里，不再单独挂玻璃 */
        if (h.parentElement && h.parentElement.closest && h.parentElement.closest('[data-a-glass-card]')) continue;
        attach(h);
      }
      return;
    } else {
      return;
    }
    for (i = 0; i < hosts.length; i++) attach(hosts[i]);
  }

  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(function () {
      scanTimer = 0;
      scan();
      scheduleRefresh(80);
    }, 100);
  }

  var screenObs = null;
  function observeScreen() {
    var screen = document.getElementById('chat-settings-screen');
    if (!screen || screenObs) return;
    screenObs = new MutationObserver(function () {
      var aOn = document.body.classList.contains('a-mode') && !screen.classList.contains('cs-alt-mode');
      var phoneOn = !document.body.classList.contains('a-mode') && screen.classList.contains('liquidglass-theme');
      if (screen.classList.contains('active') && (aOn || phoneOn)) {
        scan();
        page.stale = true;
        scheduleRefresh(120);
      }
    });
    screenObs.observe(screen, { attributes: true, attributeFilter: ['class'] });
  }

  /* 读取角色已保存的玻璃质感（与 Claude 模式共用 db.aModeGlass：>=92 通透，其余磨砂） */
  try {
    if (typeof db !== 'undefined' && db && db.aModeGlass != null) {
      var savedGlass = +db.aModeGlass;
      if (!isNaN(savedGlass)) currentMode = savedGlass >= 92 ? 'clear' : 'frost';
    }
  } catch (e) { /* 首次进入无数据时沿用通透 */ }
  syncModeAttr();
  observeScreen();
  if (!screenObs) setTimeout(observeScreen, 600);
  scan();

  /* DOM 变化（A 模式把节点搬进 #a-claude-cats / 展开折叠 / 动态插入）→ 补挂并刷新 */
  try {
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n && n.nodeType === 1 && !n.hasAttribute('data-a-glass-canvas') && !n.hasAttribute('data-a-glass-card')) {
            scheduleScan();
            return;
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  } catch (e) { /* ignore */ }

  /* 20261226：滚动时不再每 36ms 重拍整页 + 重画全部卡片，改成冻住，停手 150ms 后统一补一帧 */
  document.addEventListener('scroll', function (e) {
    var t = e.target;
    if (t && t.nodeType === 1 && (t.id === 'chat-settings-screen' || (t.closest && t.closest('#chat-settings-screen')))) {
      if (frozenAll || hasVisibleView()) freezeAll(150);
    }
  }, true);
  window.addEventListener('scroll', function () {
    var screen = document.getElementById('chat-settings-screen');
    if (screen && screen.classList.contains('active')) {
      if (frozenAll || hasVisibleView()) freezeAll(150);
    }
  }, { passive: true });
  window.addEventListener('resize', function () {
    page.stale = true;
    scheduleRefresh(60);
  }, { passive: true });
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('#chat-settings-screen')) scheduleRefresh(140);
  }, true);
  document.addEventListener('change', function (e) {
    if (e.target && e.target.closest && e.target.closest('#chat-settings-screen')) scheduleRefresh(140);
  }, true);

  window.AGlassPanels = {
    refresh: function () { scan(); page.stale = true; scheduleRefresh(60); },
    setMode: function (mode) {
      currentMode = (mode === 'frost') ? 'frost' : 'clear';
      syncModeAttr();
      page.stale = true;
      refreshAll(false);
    },
    getMode: function () { return currentMode; },
    _views: views
  };
  setTimeout(scan, 1200);
})();
