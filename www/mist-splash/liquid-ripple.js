/* 水波纹特效（美化 → 开屏动画 开关）
   优先使用 threejs-components 的 liquid1 液态背景（与「潮湿的心」主题同款）：
   雨滴自动落水 + 手指滑动/点击落点水波，整张背景图随水波折射。
   开启后即使不触摸也会自动落雨滴荡开明显波纹；WebGL / 素材加载失败时退回 2D 水波，保证开关有实际效果。 */
(function () {
  if (window.MistSplashRipple !== true) return;
  var root = document.getElementById('mist-living-water');
  var canvas = document.getElementById('alw-liquid');
  var photo = document.querySelector('.alw-photo');
  if (!root || !canvas || !photo) return;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var started = false;
  var appRef = null;
  var fallbackDrop = null;
  var fallbackRaf = 0;
  var fbWaiting = false;
  var autoTimer = 0;
  var holdTimer = 0, holdX = 0, holdY = 0, lastTrail = 0;

  /* 背景压暗 + 与原开屏一致的暗角，避免液态水面整体发亮 */
  function prepImage(img) {
    try {
      var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (!iw || !ih) return img.src;
      var c = document.createElement('canvas');
      c.width = 780; c.height = Math.round(780 * 844 / 390);
      var g = c.getContext('2d');
      var scale = Math.max(c.width / iw, c.height / ih);
      var dw = iw * scale, dh = ih * scale;
      g.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
      g.fillStyle = 'rgba(7,26,58,0.13)';
      g.fillRect(0, 0, c.width, c.height);
      var edge = g.createRadialGradient(c.width * .52, c.height * .45, c.width * .12, c.width * .5, c.height * .5, c.height * .63);
      edge.addColorStop(0, 'rgba(7,38,87,0)'); edge.addColorStop(.55, 'rgba(7,38,87,.025)'); edge.addColorStop(1, 'rgba(7,38,87,.24)');
      g.fillStyle = edge; g.fillRect(0, 0, c.width, c.height);
      var sides = g.createLinearGradient(0, 0, c.width, 0);
      sides.addColorStop(0, 'rgba(5,33,83,.20)'); sides.addColorStop(.22, 'rgba(5,33,83,0)');
      sides.addColorStop(.78, 'rgba(5,33,83,0)'); sides.addColorStop(1, 'rgba(5,33,83,.24)');
      g.fillStyle = sides; g.fillRect(0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.92);
    } catch (e) { return img.src; }
  }

  function pointFor(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((e.clientY - rect.top) / rect.height) * 2 + 1
    };
  }

  // 统一落水入口：WebGL 液态水面优先，失败时交给 2D 水波
  function drop(x, y, radius, strength) {
    if (appRef && appRef.liquidPlane && typeof appRef.liquidPlane.addDrop === 'function') {
      try { appRef.liquidPlane.addDrop(x, y, radius, strength); return; } catch (err) { /* ignore */ }
    }
    if (fallbackDrop) {
      try { fallbackDrop(x, y, radius, strength); } catch (err) { /* ignore */ }
    }
  }

  function autoDrop() {
    if (!root.classList.contains('mist-ripple') || document.hidden) return;
    var x = Math.random() * 1.0 - 0.5;
    var y = Math.random() * 0.9 - 0.45;
    drop(x, y, 0.026 + Math.random() * 0.008, 0.024 + Math.random() * 0.012);
  }

  function beginAutoDrops() {
    if (reduce || autoTimer) return;
    // 进入开屏先主动荡开一大圈，静止不触摸也能立刻看到水波纹
    drop(0.02, 0.08, 0.032, 0.036);
    autoTimer = setInterval(function () {
      if (document.hidden) return;
      autoDrop();
    }, 2400);
  }

  function stopHold() { if (holdTimer) { clearInterval(holdTimer); holdTimer = 0; } }

  window.addEventListener('pointermove', function (e) {
    if (!root.classList.contains('mist-ripple')) return;
    var pt = pointFor(e);
    holdX = pt.x; holdY = pt.y;      // 按住时手指挪动，持续滴水跟着指尖走
    var now = performance.now();
    if (now - lastTrail < 70) return;
    lastTrail = now;
    drop(pt.x, pt.y, 0.025, 0.006);
  }, { passive: true });
  // 按住屏幕：按下立刻荡开一大圈；手指不松就一直有新的水波从指尖一圈圈荡出去，松手即停
  window.addEventListener('pointerdown', function (e) {
    if (!root.classList.contains('mist-ripple')) return;
    var pt = pointFor(e);
    holdX = pt.x; holdY = pt.y;
    drop(pt.x, pt.y, 0.03, 0.05);
    stopHold();
    holdTimer = setInterval(function () {
      if (!root.classList.contains('mist-ripple') || document.hidden) return;
      var jx = (Math.random() - 0.5) * 0.02, jy = (Math.random() - 0.5) * 0.02;
      drop(holdX + jx, holdY + jy, 0.022, 0.03);
    }, 240);
  }, { passive: true });
  ['pointerup', 'pointercancel', 'blur'].forEach(function (k) {
    window.addEventListener(k, stopHold, { passive: true });
  });
  window.addEventListener('pagehide', function () {
    clearInterval(autoTimer); autoTimer = 0;
    stopHold();
    if (fallbackRaf) { cancelAnimationFrame(fallbackRaf); fallbackRaf = 0; }
    if (appRef && typeof appRef.dispose === 'function') { try { appRef.dispose(); } catch (e) { /* ignore */ } }
  });

  function takeover() {
    root.classList.add('mist-ripple');
    // 接管后 splash.js 的 frame() 只让位不再画，必须这里保证开屏层可见（否则停在 opacity:0 只剩蓝底）
    root.style.opacity = '1';
    beginAutoDrops();
  }

  // WebGL / liquid1 不可用或图片加载失败时的 2D 水波纹兜底（只画局部扰动，低分辨率放大）
  function startFallback2D() {
    if (root.dataset.liquid === 'fallback-2d') return;
    if (!(photo.complete && photo.naturalWidth)) {
      if (!fbWaiting) {
        fbWaiting = true;
        photo.addEventListener('load', function () { fbWaiting = false; startFallback2D(); }, { once: true });
      }
      return;
    }
    try {
      var rect = canvas.getBoundingClientRect();
      var W = 270, H = Math.max(120, Math.round(W * ((rect.height || 844) / (rect.width || 390))));
      var fb = document.createElement('canvas');
      fb.id = 'alw-liquid-fallback';
      fb.className = 'alw-liquid';
      fb.setAttribute('aria-hidden', 'true');
      if (canvas.parentNode) canvas.parentNode.insertBefore(fb, canvas.nextSibling);
      else root.appendChild(fb);
      fb.width = W; fb.height = H;
      var fctx = fb.getContext('2d');
      if (!fctx) throw new Error('no 2d context');

      var src = document.createElement('canvas');
      src.width = W; src.height = H;
      var sctx = src.getContext('2d');
      var iw = photo.naturalWidth, ih = photo.naturalHeight;
      var scale = Math.max(W / iw, H / ih), dw = iw * scale, dh = ih * scale;
      sctx.drawImage(photo, (W - dw) / 2, (H - dh) / 2, dw, dh);
      var base = sctx.getImageData(0, 0, W, H);
      var out = fctx.createImageData(W, H);
      out.data.set(base.data);
      fctx.putImageData(out, 0, 0);

      var drops = [], last = 0, raf = 0;
      fallbackDrop = function (x, y, radius, strength) {
        drops.push({
          x: (x * 0.5 + 0.5) * W,
          y: (0.5 - y * 0.5) * H,
          born: performance.now(),
          r0: Math.max(4, radius * W * 1.5),
          power: Math.max(0.02, strength)
        });
        if (drops.length > 8) drops.shift();
      };

      var render = function (now) {
        if (!root.isConnected) return;
        raf = requestAnimationFrame(render);
        if (!root.classList.contains('mist-ripple') || document.hidden) return;
        if (now - last < 33) return;
        last = now;
        for (var i = drops.length - 1; i >= 0; i--) {
          if (now - drops[i].born > 4200) drops.splice(i, 1);
        }
        var sd = base.data, dd = out.data;
        dd.set(sd);
        for (var di = 0; di < drops.length; di++) {
          var d = drops[di], age = now - d.born;
          var ring = d.r0 + age * 0.105;
          var band = 12;
          var life = Math.exp(-age / 2300);
          if (life < 0.035) continue;
          var minX = Math.max(0, Math.floor(d.x - ring - band)), maxX = Math.min(W - 1, Math.ceil(d.x + ring + band));
          var minY = Math.max(0, Math.floor(d.y - ring - band)), maxY = Math.min(H - 1, Math.ceil(d.y + ring + band));
          var amp = Math.min(1, age / 90) * (d.power / 0.05) * life;
          for (var py = minY; py <= maxY; py++) {
            var dy = py - d.y;
            for (var px = minX; px <= maxX; px++) {
              var dx = px - d.x, dist = Math.sqrt(dx * dx + dy * dy);
              var delta = dist - ring;
              if (delta < -band || delta > band) continue;
              var phase = delta / band;
              var env = Math.exp(-phase * phase * 2.1) * amp;
              var wave = Math.sin(phase * 7.5) * env;
              var inv = 1 / (dist || 1);
              var sx = Math.round(px - dx * inv * wave * 4.8);
              var sy = Math.round(py - dy * inv * wave * 4.8);
              if (sx < 0) sx = 0; else if (sx >= W) sx = W - 1;
              if (sy < 0) sy = 0; else if (sy >= H) sy = H - 1;
              var si = (sy * W + sx) * 4, oi = (py * W + px) * 4;
              var light = (-0.45 * dx - 0.89 * dy) * inv * wave * 28;
              var r = sd[si] + light, g = sd[si + 1] + light, b = sd[si + 2] + light;
              dd[oi] = r < 0 ? 0 : (r > 255 ? 255 : r);
              dd[oi + 1] = g < 0 ? 0 : (g > 255 ? 255 : g);
              dd[oi + 2] = b < 0 ? 0 : (b > 255 ? 255 : b);
              dd[oi + 3] = 255;
            }
          }
        }
        fctx.putImageData(out, 0, 0);
      };

      root.dataset.liquid = 'fallback-2d';
      root.dataset.renderer = 'canvas2d';
      takeover();
      raf = requestAnimationFrame(render);
      fallbackRaf = raf;
    } catch (err) {
      root.dataset.liquid = 'fallback-error';
    }
  }

  function start() {
    if (started) return;
    started = true;
    var Factory = window.LiquidBackground;
    if (typeof Factory !== 'function') {
      startFallback2D();
      return;
    }
    try {
      var app = Factory(canvas);
      appRef = app;
      root.dataset.liquid = 'loading';
      app.setRain(!reduce);
      app.setRainTime(0.86);
      if (app.liquidPlane.uniforms && app.liquidPlane.uniforms.rainSize) {
        app.liquidPlane.uniforms.rainSize.value = 0.01;
      }
      app.liquidPlane.material.metalness = 0.18;
      app.liquidPlane.material.roughness = 0.58;
      app.liquidPlane.material.envMapIntensity = 0.78;
      if (app.liquidPlane.uniforms && app.liquidPlane.uniforms.displacementScale) {
        app.liquidPlane.uniforms.displacementScale.value = 2.25;
      }
      app.liquidPlane.attenuation = 0.991;
      window.__mistLiquid = app;

      var settled = false;
      var failTimer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { app.dispose(); } catch (e) { /* ignore */ }
        appRef = null;
        startFallback2D();
      }, 2800);

      var src = prepImage(photo);
      app.loadImage(src).then(function () {
        if (settled) return;
        settled = true;
        clearTimeout(failTimer);
        root.dataset.liquid = '1';
        takeover();
      }, function () {
        if (settled) return;
        settled = true;
        clearTimeout(failTimer);
        try { app.dispose(); } catch (e) { /* ignore */ }
        appRef = null;
        startFallback2D();
      });
    } catch (err) {
      root.dataset.liquid = 'error:' + (err && err.message || err);
      appRef = null;
      startFallback2D();
    }
  }

  if (!(photo.complete && photo.naturalWidth)) {
    photo.addEventListener('load', start, { once: true });
    photo.addEventListener('error', start, { once: true });
    setTimeout(start, 1200);
  } else {
    start();
  }
})();
