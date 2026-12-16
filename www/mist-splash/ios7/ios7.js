/* iOS 7 锁屏开屏：填入应用数据（时间/日期/电量/角色与壁纸），处理解锁与安全区 */
(function () {
  var docEl = document.documentElement;

  // 安全区（宿主通过 postMessage 传来）
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.type !== 'mie-mist-insets') return;
    docEl.style.setProperty('--safe-top', Math.max(0, Number(d.top) || 0) + 'px');
    docEl.style.setProperty('--safe-right', Math.max(0, Number(d.right) || 0) + 'px');
    docEl.style.setProperty('--safe-bottom', Math.max(0, Number(d.bottom) || 0) + 'px');
    docEl.style.setProperty('--safe-left', Math.max(0, Number(d.left) || 0) + 'px');
  });

  // 壁纸：沿用「美化 → 开屏动画」里上传的背景图（没有则用默认开屏图）
  var cfg = {};
  try { cfg = JSON.parse(localStorage.getItem('mie_splash_config_v1') || '{}') || {}; } catch (e) { }
  var wall = (typeof cfg.bg === 'string' && /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,/i.test(cfg.bg))
    ? cfg.bg
    : (window.MistSplashPhotoData || '../mist.webp');
  try {
    var st = document.createElement('style');
    st.textContent =
      '.ios-wallpaper{background-image:linear-gradient(180deg,rgba(0,0,0,.12) 0%,transparent 35%,transparent 65%,rgba(0,0,0,.10) 100%),url("' + wall + '"),linear-gradient(145deg,#555e74,#9b9eb1 48%,#aaa1b2 72%,#747788) !important;}' +
      '#cc-wall:checked ~ .ios-wallpaper{background-image:linear-gradient(180deg,rgba(0,0,0,.12),transparent 35%,transparent 65%,rgba(0,0,0,.10)),url("' + wall + '"),url("' + wall + '") !important;}' +
      '.cam-image-back{background-image:url("' + wall + '") !important;}' +
      '.cam-image-front{background-image:url("' + wall + '"),url("' + wall + '") !important;}';
    document.head.appendChild(st);
  } catch (e) { }

  // 最近聊天的角色名 / 消息（LSDB 降级存储；读不到用默认文案）
  var chatInfo = { charName: 'Mie', line: '在吗？', title: 'Welcome back', subtitle: '今天也要好好照顾自己。', days: '365' };
  try {
    var raw = localStorage.getItem('mie_lsdb:chats');
    if (raw) {
      if (raw.indexOf('LZ1:') === 0 && window.LZString) raw = window.LZString.decompressFromUTF16(raw.slice(4));
      var arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        var c = arr.filter(function (x) { return x && (x.name || x.title || x.remarkName); }).pop();
        if (c) {
          chatInfo.charName = c.remarkName || c.name || c.title || chatInfo.charName;
          var msgs = c.messages || c.history || c.chat || [];
          for (var i = msgs.length - 1; i >= 0; i--) {
            var m = msgs[i];
            var txt = m && (typeof m.content === 'string' ? m.content : (m.text || ''));
            if (txt) { chatInfo.line = txt.replace(/\[[^\]]*\]/g, '').trim().slice(0, 80) || chatInfo.line; break; }
          }
        }
      }
    }
  } catch (e) { }

  var battery = 86;
  if (navigator.getBattery) {
    navigator.getBattery().then(function (b) {
      var upd = function () { battery = Math.round(b.level * 100); render(); };
      upd(); b.addEventListener('levelchange', upd);
    }).catch(function () { });
  }

  var WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var apps = ['Messages', 'Clock', 'Books', 'Camera'];
  var nodes = [];
  function walk(n) {
    for (var c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3 && c.nodeValue.indexOf('{{') >= 0) nodes.push({ node: c, tpl: c.nodeValue });
      else if (c.nodeType === 1) walk(c);
    }
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function render() {
    var d = new Date();
    var h = d.getHours();
    var greet = h < 12 ? 'Good morning' : (h < 18 ? 'Good afternoon' : 'Good evening');
    var map = {
      hh: pad(h), mm: pad(d.getMinutes()), day: d.getDate(),
      weekdayEn: WEEK[d.getDay()], monthEn: MONTH[d.getMonth()],
      battery: battery, greet: greet, temp: '22°', weather: 'Sunny',
      charName: chatInfo.charName, line: chatInfo.line, title: chatInfo.title, subtitle: chatInfo.subtitle, days: chatInfo.days,
      app1: apps[0], app2: apps[1], app3: apps[2], app4: apps[3]
    };
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].node.nodeValue = nodes[i].tpl.replace(/\{\{(\w+)\}\}/g, function (m, k) {
        return map[k] !== undefined ? String(map[k]) : m;
      });
    }
  }
  walk(document.body);
  render();
  setInterval(render, 1000);

  function enter() {
    try { window.dispatchEvent(new CustomEvent('mist:enter')); } catch (e) { }
    try { window.parent.postMessage({ type: 'mie-mist-enter' }, '*'); } catch (e) { }
    try { window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mistSplash && window.webkit.messageHandlers.mistSplash.postMessage('enter'); } catch (e) { }
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('.ios-unlock, [data-action="chat"]') : null;
    if (t) enter();
  });
})();
