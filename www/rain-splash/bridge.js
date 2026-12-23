// 雨滴开屏 ↔ 宿主页面通信
(function () {
  'use strict';

  function postToParent(type) {
    try {
      parent.postMessage({ type: type }, '*');
    } catch (e) { /* 单独打开时 parent === self，忽略 */ }
  }

  window.addEventListener('rain:enter', function () {
    postToParent('mie-mist-enter');
  });

  window.addEventListener('rain:failed', function () {
    postToParent('mie-mist-failed');
  });

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.type !== 'mie-mist-insets') return;
    var root = document.documentElement.style;
    root.setProperty('--safe-top', (Math.max(0, Number(d.top) || 0)) + 'px');
    root.setProperty('--safe-right', (Math.max(0, Number(d.right) || 0)) + 'px');
    root.setProperty('--safe-bottom', (Math.max(0, Number(d.bottom) || 0)) + 'px');
    root.setProperty('--safe-left', (Math.max(0, Number(d.left) || 0)) + 'px');
  });
})();