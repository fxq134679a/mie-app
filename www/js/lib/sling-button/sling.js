/* sling.js — React Bits SlingButton（micro/sling-button）的零依赖本地移植（MIT）
 *
 * 与网站原版保持同一套 DOM 结构 / CSS 类名 / 手感参数：
 *   - 按住圆钮拖动：橡皮筋阻尼拉伸（maxPull 封顶），带子从底座连到圆钮，拉过 armAt 进入蓄力态
 *   - 松手：蓄力则按 launchSpeed 弹射发送；不蓄力则按 CANCEL 比例回弹
 *   - 点击不动：tapSends 打开时直接发送；发送时从圆心沿拉动反方向喷射 particles 颗粒子（flight / spread）
 *   - 回弹：阻尼弹簧（recoil 越大回弹越弹），图标随拉动方向偏转
 * 用法：
 *   var ctrl = window.MieSling.create(container, options, { onSend: fn });
 *   ctrl.setOptions(patch);  // 实时更新任意参数
 *   ctrl.setIcon('up' | 'stop');
 *   ctrl.destroy();
 */
(function () {
  'use strict';

  var GAP = 4;
  var FINGER_MAX = 3000;
  var HAND_MAX = 6000;
  var CANCEL = 0.5;
  var POWER_CAP = 1.5;
  var DOT_MS = 300;
  var EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

  var DEFAULTS = {
    padColor: '#f5f5f5',
    iconColor: '#18181b',
    accentColor: '#f5f5f5',
    wellColor: 'rgba(124, 136, 152, 0.26)',
    bandColor: '#52525b',
    size: 34,
    strokeWidth: 3,
    armAt: 48,
    maxPull: 160,
    launchSpeed: 2600,
    recoil: 0.2,
    flight: 120,
    particles: 14,
    spread: 60,
    axis: 'any',
    tapSends: true,
    disabled: false
  };

  /* 原版用 @hugeicons 的 ArrowUp02Icon（stroke 2.2）；这里用同口径内联 SVG，尺寸随 --sl-size 走 CSS */
  /* 图标占按钮外径的比例：箭头图形本身只占 viewBox 的 58%，放到 0.635×size（34 → 19.9px）视觉上才和触发回复星芒（18px 盒子 / 73% 图形）一样大 */
  var ICON_BOX = 0.585;
  var ICONS = {
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5.5 11.5 12 5l6.5 6.5"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.2"/></svg>'
  };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function rubberband(o, dim, c) {
    if (c === undefined) c = 0.55;
    return (o * dim * c) / (dim + c * Math.abs(o));
  }
  function num(v, fallback) {
    var n = Number(v);
    return (isFinite(n) ? n : fallback);
  }

  function create(container, initialOptions, hooks) {
    if (!container) return null;
    hooks = hooks || {};

    var opts = {};
    for (var k in DEFAULTS) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) opts[k] = DEFAULTS[k];
    if (initialOptions) {
      for (var k2 in initialOptions) {
        if (Object.prototype.hasOwnProperty.call(initialOptions, k2) && initialOptions[k2] !== undefined && initialOptions[k2] !== null) {
          opts[k2] = initialOptions[k2];
        }
      }
    }

    var root = document.createElement('span');
    root.className = 'sling-button';
    root.innerHTML =
      '<svg class="sling-button__fx" aria-hidden="true">' +
        '<g class="sling-button__guide" fill="var(--sl-accent)" style="opacity:0"></g>' +
        '<g class="sling-button__tension" style="opacity:0">' +
          '<path class="sling-button__band"></path>' +
          '<path class="sling-button__band sling-button__band--hot"></path>' +
        '</g>' +
        '<circle class="sling-button__well"></circle>' +
        '<circle class="sling-button__arc" stroke-dasharray="0 1" style="opacity:0"></circle>' +
      '</svg>' +
      '<span class="sling-button__move"><button type="button" class="sling-button__pad" aria-label="Send">' +
        '<span class="sling-button__face"><span class="sling-button__icon"></span></span>' +
      '</button></span>' +
      '<span class="sling-button__sr">Press Enter to send, or drag away and release.</span>';
    container.appendChild(root);

    var fx = root.querySelector('.sling-button__fx');
    var guide = root.querySelector('.sling-button__guide');
    var tension = root.querySelector('.sling-button__tension');
    var bands = root.querySelectorAll('.sling-button__band');
    var bandEl = bands[0];
    var hotEl = bands[1];
    var wellEl = root.querySelector('.sling-button__well');
    var arcEl = root.querySelector('.sling-button__arc');
    var moveEl = root.querySelector('.sling-button__move');
    var pad = root.querySelector('.sling-button__pad');
    var iconEl = root.querySelector('.sling-button__icon');
    var srEl = root.querySelector('.sling-button__sr');
    arcEl.setAttribute('pathLength', '1');

    var reduceMq = (typeof window.matchMedia === 'function') ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function reduce() { return !!(reduceMq && reduceMq.matches); }

    /* 几何量（全部为屏幕视觉 px）：尺寸 opts.size = 整枚按钮的外径。
       q = 相对原版（56 底板 + 2×(4 间隙 + 描边) 外径）的等比缩放系数：
       底板、描边、留白、拖拽行程（armAt / maxPull）、带子、方向点、粒子飞行距离、弹射速度全部乘同一个 q，
       所以按钮缩小时，按住拖出去的那段距离也会一起等比例缩小。 */
    var R = 0, ARM = 0, wellR = 0, padR = 0, H = 0, DOT = 4, PAD = 34, Q = 1, FLIGHT = 0, SPEED = 0, V_FINGER = 0, V_HAND = 0, count = 0;

    var px = 0, py = 0;
    var dir = { ux: 0, uy: -1 };
    var grip = null;
    var armed = false;
    var armedRef = false;
    var sent = false;
    var power = 0;
    var dots = [];
    var dotPending = false;
    var dotTimer = 0;
    var sentTimer = 0;
    var paintQueued = false;
    var paintRaf = 0;
    var springRaf = 0;
    var destroyed = false;

    function applyGeometry() {
      opts.size = Math.max(16, num(opts.size, DEFAULTS.size));
      opts.strokeWidth = Math.max(0, num(opts.strokeWidth, DEFAULTS.strokeWidth));
      opts.maxPull = Math.max(8, num(opts.maxPull, DEFAULTS.maxPull));
      opts.armAt = Math.max(1, num(opts.armAt, DEFAULTS.armAt));
      opts.flight = Math.max(0, num(opts.flight, DEFAULTS.flight));
      opts.launchSpeed = Math.max(0, num(opts.launchSpeed, DEFAULTS.launchSpeed));
      opts.recoil = clamp(num(opts.recoil, DEFAULTS.recoil), 0, 1);
      opts.spread = clamp(num(opts.spread, DEFAULTS.spread), 0, 180);
      opts.particles = Math.max(0, Math.round(num(opts.particles, DEFAULTS.particles)));

      var size = opts.size;
      /* 紧凑等比缩放：以原版 56px 底板为设计基准，把整枚按钮（含外圈底座）缩到正好 size px 见方 */
      var refSize = 56;
      Q = size / (refSize + 2 * (GAP + opts.strokeWidth));
      PAD = Math.max(1, size - 4);     /* 圆钮比底座小 4px（每边留 2px 带色玻璃外框）：外框看得见，整体 34px 视觉上和触发回复按钮一样大 */
      wellR = size / 2;
      padR = PAD / 2;
      H = wellR;                       /* svg 刚好包住外圈底座，描边用 overflow:visible 显示 */
      R = opts.maxPull * Q;
      ARM = Math.min(opts.armAt, 0.8 * opts.maxPull) * Q;
      DOT = Math.max(2, opts.size * 0.135);
      FLIGHT = opts.flight * Q;
      SPEED = opts.launchSpeed * Q;
      V_FINGER = FINGER_MAX * Q;
      V_HAND = HAND_MAX * Q;
      count = Math.max(0, Math.round(opts.particles));

      root.style.setProperty('--sl-scale', '1');
      root.style.setProperty('--sl-size', size + 'px');
      root.style.setProperty('--sl-pad-size', PAD + 'px');
      root.style.setProperty('--sl-svg', (2 * H) + 'px');
      root.style.setProperty('--sl-pad', String(opts.padColor));
      root.style.setProperty('--sl-icon', String(opts.iconColor));
      root.style.setProperty('--sl-accent', String(opts.accentColor));
      root.style.setProperty('--sl-well', String(opts.wellColor));
      root.style.setProperty('--sl-band', String(opts.bandColor));
      root.style.setProperty('--sl-stroke', opts.strokeWidth + 'px');
      root.style.setProperty('--sl-dot', DOT + 'px');

      var iconSvg0 = iconEl && iconEl.querySelector('svg');
      if (iconSvg0) {
        var ibox = (size * ICON_BOX) + 'px';
        iconSvg0.style.width = ibox;
        iconSvg0.style.height = ibox;
      }
      fx.setAttribute('viewBox', (-H) + ' ' + (-H) + ' ' + (2 * H) + ' ' + (2 * H));
      wellEl.setAttribute('r', String(wellR));
      arcEl.setAttribute('r', String(wellR));

      /* 蓄力方向指示点（原版 4 颗，alpha 递减） */
      var alphas = [1, 0.72, 0.46, 0.24];
      var guideHtml = '';
      for (var g = 0; g < alphas.length; g++) {
        guideHtml += '<circle cx="' + (g * PAD * 0.18).toFixed(2) + '" r="' + Math.max(1.1, PAD * 0.035).toFixed(2) + '" opacity="' + alphas[g] + '"></circle>';
      }
      guide.innerHTML = guideHtml;

      /* 粒子池数量与 particles 同步 */
      if (dots.length !== count) {
        for (var i = 0; i < dots.length; i++) {
          if (dots[i] && dots[i].parentNode) dots[i].parentNode.removeChild(dots[i]);
        }
        dots = [];
        for (var j = 0; j < count; j++) {
          var dot = document.createElement('span');
          dot.className = 'sling-button__dot';
          dot.setAttribute('aria-hidden', 'true');
          root.insertBefore(dot, moveEl);
          dots.push(dot);
        }
      }
    }

    function aimIcon(ux, uy, dist) {
      if (!iconEl) return;
      var angle = (Math.atan2(-uy, -ux) * 180) / Math.PI + 90;
      iconEl.style.transition = 'none';
      iconEl.style.transform = 'rotate(' + (angle * clamp(dist / (12 * Q), 0, 1)) + 'deg)';
    }
    function relaxIcon() {
      if (!iconEl) return;
      iconEl.style.transition = reduce() ? 'none' : 'transform 360ms ' + EASE_OUT;
      iconEl.style.transform = 'rotate(0deg)';
    }

    function syncArmedAttrs() {
      if (armed) {
        root.setAttribute('data-armed', '');
        pad.setAttribute('data-armed', '');
      } else {
        root.removeAttribute('data-armed');
        pad.removeAttribute('data-armed');
      }
      if (grip) pad.setAttribute('data-held', '');
      else pad.removeAttribute('data-held');
    }

    function paint() {
      paintQueued = false;
      paintRaf = 0;
      var x = px, y = py;
      var ux = dir.ux, uy = dir.uy;
      var proj = x * ux + y * uy;
      var p = clamp(proj / ARM, 0, 1);
      var dist = Math.hypot(x, y);
      var d = '';
      if (dist > 0.5) {
        var a = Math.atan2(y, x);
        var b = Math.acos(clamp((wellR - padR) / dist, -1, 1));
        var ts = [a + b, a - b];
        var parts = [];
        for (var i = 0; i < ts.length; i++) {
          var cx = Math.cos(ts[i]);
          var cy = Math.sin(ts[i]);
          parts.push('M' + (wellR * cx).toFixed(2) + ',' + (wellR * cy).toFixed(2) + 'L' + (x + padR * cx).toFixed(2) + ',' + (y + padR * cy).toFixed(2));
        }
        d = parts.join('');
      }
      bandEl.setAttribute('d', d);
      hotEl.setAttribute('d', d);
      hotEl.style.opacity = String(p);
      tension.style.opacity = String(clamp(proj / 6, 0, 1));
      arcEl.setAttribute('stroke-dasharray', p + ' ' + (1 - p));
      arcEl.setAttribute('stroke-dashoffset', String(p / 2));
      arcEl.style.opacity = p > 0.01 ? '1' : '0';
      var ang = (Math.atan2(-uy, -ux) * 180) / Math.PI;
      guide.style.opacity = (grip && !reduce()) ? String(p) : '0';
      guide.setAttribute('transform', 'rotate(' + ang + ') translate(' + (wellR + Math.max(3, 9 * Q)) + ') scale(' + (0.65 + p * 0.35) + ')');
      if (grip) aimIcon(ux, uy, dist);
      arcEl.setAttribute('transform', 'rotate(' + ang + ')');
      moveEl.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
      if (dotPending && proj <= PAD / 4) launchDot();
      syncArmedAttrs();
    }
    function schedulePaint() {
      if (paintQueued || destroyed) return;
      paintQueued = true;
      paintRaf = requestAnimationFrame(paint);
    }

    function launchDot() {
      dotPending = false;
      if (dotTimer) { clearTimeout(dotTimer); dotTimer = 0; }
      var ux = dir.ux, uy = dir.uy;
      relaxIcon();
      var base = Math.atan2(-uy, -ux);
      var cone = (opts.spread * Math.PI) / 180;
      var push = 0.85 + 0.35 * power;
      for (var i = 0; i < dots.length; i++) {
        var dot = dots[i];
        if (!dot) continue;
        var lead = i === 0;
        var angle = base + (lead ? 0 : (Math.random() + Math.random() - 1) * (cone / 2));
        var cx = Math.cos(angle), cy = Math.sin(angle);
        var reach = (lead ? FLIGHT : FLIGHT * (0.3 + Math.random())) * push;
        var drift = lead ? 0 : (Math.random() - 0.5) * FLIGHT * 0.4;
        var scale = lead ? 1 : 0.3 + Math.random() * 0.6;
        var shrink = lead ? 0.6 : scale * (0.2 + Math.random() * 0.4);
        var duration = lead ? DOT_MS : DOT_MS * (0.7 + Math.random());
        var delay = lead ? 0 : Math.random() * 70;
        var to = wellR + reach;
        if (typeof dot.animate !== 'function') continue;
        dot.animate([
          { transform: 'translate(' + (cx * wellR) + 'px, ' + (cy * wellR) + 'px) scale(' + scale + ')' },
          { transform: 'translate(' + (cx * to - cy * drift) + 'px, ' + (cy * to + cx * drift) + 'px) scale(' + shrink + ')' }
        ], { duration: duration, delay: delay, easing: EASE_OUT, fill: 'none' });
        dot.animate([
          { opacity: 1, offset: 0 },
          { opacity: 1, offset: 0.55 },
          { opacity: 0, offset: 1 }
        ], { duration: duration, delay: delay, easing: 'linear', fill: 'none' });
      }
    }

    function flash() {
      if (sentTimer) { clearTimeout(sentTimer); sentTimer = 0; }
      sent = true;
      root.setAttribute('data-sent', '');
      sentTimer = setTimeout(function () {
        sentTimer = 0;
        sent = false;
        root.removeAttribute('data-sent');
      }, 200);
    }

    function tap() {
      dir.ux = 0;
      dir.uy = 1;
      power = 0;
      if (reduce()) flash();
      else launchDot();
      if (typeof hooks.onSend === 'function') {
        try { hooks.onSend(); } catch (e) { console.error('[MieSling] onSend failed:', e); }
      }
    }

    /* 松手回弹：阻尼弹簧（recoil 越大 ζ 越小、回弹越多；0 = 临界阻尼不弹） */
    function stopSpring() {
      if (springRaf) { cancelAnimationFrame(springRaf); springRaf = 0; }
    }
    function settle(v0x, v0y) {
      stopSpring();
      if (reduce()) {
        px = 0; py = 0;
        paint();
        return;
      }
      var x0 = px, y0 = py;
      var vx = v0x, vy = v0y;
      var omega = 20;
      var zeta = Math.max(0.08, 1 - opts.recoil * 0.85);
      var kSpring = omega * omega;
      var cDamp = 2 * zeta * omega;
      var t0 = performance.now();
      var last = t0;
      var step = function (now) {
        springRaf = 0;
        if (destroyed) return;
        var dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
        last = now;
        vx += (-kSpring * x0 - cDamp * vx) * dt;
        vy += (-kSpring * y0 - cDamp * vy) * dt;
        x0 += vx * dt;
        y0 += vy * dt;
        px = x0; py = y0;
        paint();
        if ((Math.abs(x0) < 0.3 && Math.abs(y0) < 0.3 && Math.abs(vx) < 6 && Math.abs(vy) < 6) || now - t0 > 1600) {
          px = 0; py = 0;
          paint();
          return;
        }
        springRaf = requestAnimationFrame(step);
      };
      springRaf = requestAnimationFrame(step);
    }

    function onDown(e) {
      if (opts.disabled || grip || (typeof e.button === 'number' && e.button !== 0)) return;
      if (dotPending) launchDot();
      stopSpring();
      var rect = root.getBoundingClientRect();
      var scale = rect.width / (root.offsetWidth || rect.width) || 1;
      var dNow = Math.hypot(px, py);
      var dClamped = Math.min(dNow, 0.95 * R);
      var rawNow = dNow > 0.5 ? (R * dClamped) / (R - dClamped) : 0;
      grip = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        scale: scale,
        moved: false,
        hist: [],
        rawOrigin: dNow > 0.5 ? { x: rawNow * px / dNow, y: rawNow * py / dNow } : { x: 0, y: 0 },
        slop: e.pointerType === 'touch' ? 8 : 4
      };
      try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      /* 不让按钮抢走输入框焦点（移动端键盘保持打开） */
      try { if (e.cancelable) e.preventDefault(); } catch (err) { /* ignore */ }
      schedulePaint();
    }

    function onMove(e) {
      var g = grip;
      if (!g || g.id !== e.pointerId) return;
      var dx = (e.clientX - g.startX) / g.scale;
      var dy = (e.clientY - g.startY) / g.scale;
      var rx = g.rawOrigin.x + dx;
      var ry = g.rawOrigin.y + dy;
      if (opts.axis === 'horizontal') ry = rubberband(ry, PAD / 4);
      else if (opts.axis === 'vertical') rx = rubberband(rx, PAD / 4);
      if (!g.moved && Math.hypot(dx, dy) > g.slop) g.moved = true;
      var raw = Math.hypot(rx, ry);
      if (raw < 0.01) {
        px = 0; py = 0;
        g.hist = [];
        armedRef = false;
        if (armed) armed = false;
        schedulePaint();
        return;
      }
      var d = (R * raw) / (R + raw);
      var ux = rx / raw, uy = ry / raw;
      dir.ux = ux; dir.uy = uy;
      px = d * ux; py = d * uy;
      var t = performance.now();
      g.hist.push({ x: px, y: py, t: t });
      while (g.hist.length > 4 || t - g.hist[0].t > 80) g.hist.shift();
      var isArmed = d >= ARM;
      if (isArmed !== armedRef) {
        armedRef = isArmed;
        armed = isArmed;
      }
      schedulePaint();
    }

    function release(pointerId, cancelled) {
      var g = grip;
      if (!g || g.id !== pointerId) return;
      grip = null;
      try { pad.releasePointerCapture(pointerId); } catch (err) { /* ignore */ }
      var d = Math.hypot(px, py);
      var p = d / ARM;
      var ux = dir.ux, uy = dir.uy;
      var vx = 0, vy = 0;
      if (!cancelled && g.hist.length > 1) {
        var a = g.hist[0];
        var b = g.hist[g.hist.length - 1];
        var dt = b.t - a.t;
        if (dt > 0 && performance.now() - b.t < 50) {
          vx = ((b.x - a.x) / dt) * 1000;
          vy = ((b.y - a.y) / dt) * 1000;
        }
      }
      var fm = Math.hypot(vx, vy);
      if (fm > V_FINGER) {
        vx *= V_FINGER / fm;
        vy *= V_FINGER / fm;
      }
      if (!g.moved) {
        relaxIcon();
        px = 0; py = 0;
        armedRef = false;
        armed = false;
        paint();
        if (opts.tapSends && !cancelled && !opts.disabled) tap();
        return;
      }
      var fire = armedRef && !cancelled && !opts.disabled;
      var launch = fire ? SPEED * Math.min(p, POWER_CAP) : CANCEL * SPEED * Math.min(p, 1);
      var v0x = vx - ux * launch;
      var v0y = vy - uy * launch;
      var m = Math.hypot(v0x, v0y);
      if (m > V_HAND) {
        v0x *= V_HAND / m;
        v0y *= V_HAND / m;
      }
      if (!fire || reduce()) relaxIcon();
      if (fire) {
        if (typeof hooks.onSend === 'function') {
          try { hooks.onSend(); } catch (e) { console.error('[MieSling] onSend failed:', e); }
        }
        if (reduce()) {
          flash();
          px = 0; py = 0;
          paint();
        } else {
          power = clamp((Math.min(p, POWER_CAP) - 1) / (POWER_CAP - 1), 0, 1);
          dotPending = true;
          dotTimer = setTimeout(launchDot, 150);
        }
      }
      armedRef = false;
      armed = false;
      settle(v0x, v0y);
    }

    function onUp(e) { release(e.pointerId, false); }
    function onCancel(e) { release(e.pointerId, true); }
    function onLost(e) { release(e.pointerId, true); }
    function onKeyDown(e) {
      if (e.key === 'Escape' && grip) release(grip.id, true);
    }
    function onClick(e) {
      if (e.detail === 0 && !opts.disabled && !grip) tap();
    }

    pad.addEventListener('pointerdown', onDown);
    pad.addEventListener('pointermove', onMove);
    pad.addEventListener('pointerup', onUp);
    pad.addEventListener('pointercancel', onCancel);
    pad.addEventListener('lostpointercapture', onLost);
    pad.addEventListener('keydown', onKeyDown);
    pad.addEventListener('click', onClick);

    function setIcon(kind) {
      if (!iconEl) return;
      iconEl.innerHTML = kind === 'stop' ? ICONS.stop : ICONS.up;
      var icv = iconEl.querySelector('svg');
      if (icv) {
        var ibox2 = (opts.size * ICON_BOX) + 'px';
        icv.style.width = ibox2;
        icv.style.height = ibox2;
      }
    }
    function setOptions(patch) {
      if (!patch || destroyed) return;
      var geoChanged = false;
      for (var name in patch) {
        if (!Object.prototype.hasOwnProperty.call(patch, name) || patch[name] === undefined) continue;
        if (name === 'size' || name === 'strokeWidth' || name === 'armAt' || name === 'maxPull' || name === 'axis' || name === 'particles') geoChanged = true;
        opts[name] = patch[name];
      }
      applyGeometry();
      if (geoChanged) {
        stopSpring();
        px = 0; py = 0;
        grip = null;
        armedRef = false;
        armed = false;
        dotPending = false;
        if (dotTimer) { clearTimeout(dotTimer); dotTimer = 0; }
      }
      paint();
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      stopSpring();
      if (paintRaf) { cancelAnimationFrame(paintRaf); paintRaf = 0; }
      if (dotTimer) { clearTimeout(dotTimer); dotTimer = 0; }
      if (sentTimer) { clearTimeout(sentTimer); sentTimer = 0; }
      pad.removeEventListener('pointerdown', onDown);
      pad.removeEventListener('pointermove', onMove);
      pad.removeEventListener('pointerup', onUp);
      pad.removeEventListener('pointercancel', onCancel);
      pad.removeEventListener('lostpointercapture', onLost);
      pad.removeEventListener('keydown', onKeyDown);
      pad.removeEventListener('click', onClick);
      if (pad && pad.__agController) { try { pad.__agController.destroy(); } catch (e) { /* ignore */ } }
      if (root.parentNode) root.parentNode.removeChild(root);
    }

    applyGeometry();
    setIcon(hooks.icon === 'stop' ? 'stop' : 'up');
    paint();

    return {
      root: root,
      pad: pad,
      setOptions: setOptions,
      setIcon: setIcon,
      flash: flash,
      destroy: destroy
    };
  }

  window.MieSling = {
    create: create,
    DEFAULTS: DEFAULTS
  };
})();