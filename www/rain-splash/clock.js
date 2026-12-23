// 雨滴开屏的锁屏时钟：沿用「美化 → 开屏动画 → 锁屏时钟」的开关与颜色
// 样式为 iOS 锁屏普通文字时钟（实心 SF Pro 粗体，无液态玻璃/折射/高光）
(function () {
  'use strict';

  var CONFIG_KEY = 'mie_splash_config_v1';
  var cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}') || {}; } catch (e) { }

  if (!cfg || cfg.clockOn !== true) return;

  var clockEl = document.getElementById('rain-clock');
  var dateEl = document.getElementById('rain-clock-date');
  var timeEl = document.getElementById('rain-clock-time');
  if (!clockEl || !dateEl || !timeEl) return;

  var clockHex = typeof cfg.clockColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.clockColor.trim())
    ? cfg.clockColor.trim().toUpperCase() : '';
  if (clockHex) {
    // 稍微透一点：实心色转 82% 不透明度
    timeEl.style.color = 'rgba(' +
      parseInt(clockHex.slice(1, 3), 16) + ',' +
      parseInt(clockHex.slice(3, 5), 16) + ',' +
      parseInt(clockHex.slice(5, 7), 16) + ',0.82)';
  }

  var CLOCK_WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function tick() {
    var d = new Date();
    var dateStr = (d.getMonth() + 1) + '月' + d.getDate() + '日' + CLOCK_WD[d.getDay()];
    var timeStr = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (dateEl.textContent !== dateStr) dateEl.textContent = dateStr;
    if (timeEl.textContent !== timeStr) timeEl.textContent = timeStr;
  }

  clockEl.hidden = false;
  tick();
  setInterval(tick, 1000);
})();