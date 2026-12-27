/* 水波纹特效（美化 → 开屏动画 开关）
   直接使用 threejs-components 的 liquid1 液态背景（与「潮湿的心」主题同款）：
   雨滴自动落水 + 手指滑动/点击落点水波，整张背景图随水波折射。
   只有液态背景确认加载成功后才接管画面；失败时保留原本的擦雾开屏。 */
(function () {
  if (window.MistSplashRipple !== true) return;
  var root = document.getElementById('mist-living-water');
  var canvas = document.getElementById('alw-liquid');
  var photo = document.querySelector('.alw-photo');
  if (!root || !canvas || !photo) return;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var started = false;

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

  function start() {
    if (started) return;
    var Factory = window.LiquidBackground;
    if (typeof Factory !== 'function') { root.dataset.liquid = 'no-lib'; return; }
    started = true;
    try {
      var app = Factory(canvas);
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

      var pointFor = function (e) {
        var rect = canvas.getBoundingClientRect();
        return {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: -((e.clientY - rect.top) / rect.height) * 2 + 1
        };
      };
      // 落水参数对齐 liquid1 演示：点按 radius .03 / strength .05 水波最大最明显，滑动跟手是小波纹
      var drop = function (x, y, radius, strength) {
        try { app.liquidPlane.addDrop(x, y, radius, strength); } catch (err) { /* ignore */ }
      };
      var holdTimer = 0, holdX = 0, holdY = 0, lastTrail = 0;
      var stopHold = function () { if (holdTimer) { clearInterval(holdTimer); holdTimer = 0; } };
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
      window.__mistLiquid = app;

      var src = prepImage(photo);
      app.loadImage(src).then(function () {
        root.dataset.liquid = '1';
        root.classList.add('mist-ripple');
        // 接管后 splash.js 的 frame() 只让位不再画，必须这里保证开屏层可见（否则停在 opacity:0 只剩蓝底）
        root.style.opacity = '1';
      }, function () {
        root.dataset.liquid = 'img-error';
      });
    } catch (err) {
      root.dataset.liquid = 'error:' + (err && err.message || err);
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
