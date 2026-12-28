/* 吃了么 · 小冰箱（MIE 接入壳）
 * 功能来自 wxynora/peckish（MIT），已移除全部 AI / 拍照识别部分，只保留手动玩法：
 * 3D 冰箱、加/改/吃/扔/撤销、保质期本地估算、到期提醒、积分冰箱贴。
 * 数据只存在本机 localStorage（不进 AI、不发给任何人）。
 * 到期提醒：在 iPhone 原生壳里通过原生桥 OctoNative 排系统本地通知；普通浏览器里只在应用内提示。 */
(function () {
  'use strict';

  var STORE_KEY = 'mie-have-you-eaten-fridge-v1';
  var REMIND_KEY = 'mie-have-you-eaten-remind-v1';
  var NATIVE_REMIND_ID = 88600;   // 原生通知 id 段：避开来电 72xxx / 消息 76xxx·77xxx / 预排 81xxx
  var NATIVE_TEST_ID = 88601;

  function getNative() {
    try { if (window.parent && window.parent !== window && window.parent.OctoNative) return window.parent.OctoNative; } catch (e) { /* 跨域 */ }
    try { if (window.OctoNative) return window.OctoNative; } catch (e) { /* 忽略 */ }
    return null;
  }
  var native = getNative();

  var remind = { on: true, days: 2, time: 600, allowed: !native };
  try {
    var saved = JSON.parse(localStorage.getItem(REMIND_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      remind.on = saved.on !== false;
      remind.days = [0, 1, 2, 3, 7].indexOf(+saved.days) >= 0 ? +saved.days : 2;
      remind.time = isFinite(+saved.time) ? ((Math.round(+saved.time) % 1440) + 1440) % 1440 : 600;
    }
  } catch (e) { /* 忽略损坏的旧设置 */ }

  function saveRemind(r) {
    try {
      localStorage.setItem(REMIND_KEY, JSON.stringify({ on: !!r.on, days: +r.days || 0, time: +r.time || 0 }));
    } catch (e) { /* 忽略 */ }
  }

  var loading = document.getElementById('mie-hye-loading');
  function hideLoading() {
    if (!loading) return;
    loading.style.opacity = '0';
    setTimeout(function () { if (loading && loading.parentNode) loading.remove(); }, 350);
  }

  function goHome() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'mie-food-home' }, location.origin);
        return true;
      }
    } catch (e) { /* 忽略 */ }
    return false;
  }

  var fridge = null;
  var currentReminder = null;
  var lastScheduledKey = '';

  function nativeCancel(id) {
    if (!native || typeof native.cancel !== 'function') return;
    try { Promise.resolve(native.cancel(id)).catch(function () { }); } catch (e) { /* 忽略 */ }
  }

  /* 把下一次到期提醒排进系统通知队列（同一时间只排一条，改冰箱/改设置时重排） */
  function scheduleReminder(info) {
    currentReminder = info || null;
    if (!native) return;
    var active = !!(info && info.at && remind.on !== false && remind.allowed !== false);
    if (!active) {
      if (lastScheduledKey) { lastScheduledKey = ''; nativeCancel(NATIVE_REMIND_ID); }
      return;
    }
    var delaySec = Math.round((info.at - Date.now()) / 1000);
    if (delaySec < 1) {
      if (lastScheduledKey) { lastScheduledKey = ''; nativeCancel(NATIVE_REMIND_ID); }
      return;
    }
    var key = info.at + '|' + info.title + '|' + info.text;
    if (key === lastScheduledKey) return;
    lastScheduledKey = key;
    var body = info.title + '：' + info.text;
    try {
      Promise.resolve(native.cancel(NATIVE_REMIND_ID)).catch(function () { }).then(function () {
        return native.notify({
          id: NATIVE_REMIND_ID,
          title: '吃了么 · 小冰箱',
          body: body,
          delay: delaySec,
          sound: false,
          extra: { kind: 'hye-remind' }
        });
      }).then(function (id) {
        if (id === null || id === undefined) lastScheduledKey = ''; // 没排上（多半是还没给通知权限），等权限恢复再重排
      }).catch(function (e) {
        lastScheduledKey = '';
        console.warn('[吃了么] 排到期提醒失败', e);
      });
    } catch (e) {
      lastScheduledKey = '';
      console.warn('[吃了么] 排到期提醒失败', e);
    }
  }

  function resyncReminder() {
    if (!fridge) return;
    try { scheduleReminder(fridge.nextReminder()); } catch (e) { /* 忽略 */ }
  }

  function applyAllowed(ok) {
    ok = !!ok;
    if (!fridge || remind.allowed === ok) return;
    remind.allowed = ok;
    if (ok) lastScheduledKey = '';
    try { fridge.setReminder({ allowed: ok }); } catch (e) { /* 忽略 */ }
    if (ok) resyncReminder();
  }

  function refreshNativeStatus() {
    if (!native) return;
    if (typeof native.notifyStatus !== 'function') return;
    try {
      Promise.resolve(native.notifyStatus()).then(function (st) {
        applyAllowed(!!(st && st.display === 'granted'));
      }).catch(function () { /* 保持原状 */ });
    } catch (e) { /* 忽略 */ }
  }

  function allowReminder() {
    if (!native || typeof native.request !== 'function') { applyAllowed(true); return Promise.resolve(true); }
    try {
      return Promise.resolve(native.request()).then(function (ok) {
        ok = !!ok;
        if (fridge) {
          remind.allowed = ok;
          if (ok) lastScheduledKey = '';
          try { fridge.setReminder({ allowed: ok }); } catch (e) { /* 忽略 */ }
          if (ok) resyncReminder();
          else try { fridge.tell('没拿到通知权限，请到手机系统设置 → 通知里允许'); } catch (e) { /* 忽略 */ }
        }
        return ok;
      }).catch(function () {
        if (fridge) { try { fridge.tell('打开通知失败，请稍后再试'); } catch (e) { /* 忽略 */ } }
        return false;
      });
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  function testReminder(info) {
    var body = info ? (info.title + '：' + info.text) : '冰箱里还没有快到期的东西';
    if (native && typeof native.notify === 'function') {
      if (remind.allowed === false) { if (fridge) fridge.tell('先点“打开通知”允许通知'); return; }
      try {
        Promise.resolve(native.notify({
          id: NATIVE_TEST_ID,
          title: '吃了么 · 试发提醒',
          body: body,
          delay: 2,
          sound: false,
          extra: { kind: 'hye-remind-test' }
        })).then(function (id) {
          if (!fridge) return;
          if (id === null || id === undefined) {
            remind.allowed = false;
            try { fridge.setReminder({ allowed: false }); } catch (e) { /* 忽略 */ }
            fridge.tell('没拿到通知权限，点“打开通知”再试');
          } else {
            fridge.tell('已发送测试通知，2 秒后到通知栏');
          }
        }).catch(function () { if (fridge) fridge.tell('试发失败，请稍后再试'); });
      } catch (e) { if (fridge) fridge.tell('试发失败，请稍后再试'); }
      return;
    }
    if (!fridge) return;
    if (!info) fridge.tell('冰箱里还没有要提醒的东西');
    else fridge.tell('提醒预览：' + info.title + '（' + info.text + '）');
  }

  // 返回到上一级浮层（编辑/清单/冰箱贴等）；没有浮层时才退出 App 回主屏
  window.navBack = function () {
    try { if (fridge && fridge.back && fridge.back() === true) return; } catch (e) { /* 忽略 */ }
    goHome();
  };
  window.__hyeWake = function () {
    try { if (fridge && fridge.wake) fridge.wake(); } catch (e) { /* 忽略 */ }
    resyncReminder();
    refreshNativeStatus();
  };

  document.getElementById('mie-hye-back').addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    window.navBack();
  });

  /* 删除类确认弹窗（贴纸/食材/菜谱等）：点「删除」重震一下，取消不震 */
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest && e.target.closest('.cf-btns .cf-yes');
    if (!btn) return;
    try {
      if (window.parent && window.parent !== window && typeof window.parent.mieDeleteConfirmHaptic === 'function') {
        window.parent.mieDeleteConfirmHaptic();
        return;
      }
    } catch (err) { /* 跨域时退回本页震动 */ }
    try {
      if (navigator.vibrate) navigator.vibrate(30);
    } catch (err) { /* 忽略 */ }
  }, true);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) window.__hyeWake();
  });
  setInterval(function () { if (!document.hidden) resyncReminder(); }, 10 * 60 * 1000);

  if (!window.Peckish || typeof window.Peckish.mount !== 'function') {
    if (loading) loading.textContent = '小冰箱没加载上，回首页再进一次试试';
    return;
  }

  try {
    fridge = window.Peckish.mount(document.getElementById('fridge'), {
      storage: STORE_KEY,
      title: '吃了么',
      color: 'yellow',
      magnets: true,
      remind: remind,
      insets: { top: 'env(safe-area-inset-top, 0px)', bottom: 'env(safe-area-inset-bottom, 0px)' },
      allowReminder: allowReminder,
      onReady: function () { hideLoading(); refreshNativeStatus(); resyncReminder(); },
      onError: function (err) { console.error('[吃了么] 小冰箱报错', err); hideLoading(); },
      onReminder: function (info) { scheduleReminder(info); },
      onRemindChange: function (r) {
        remind.on = !!r.on; remind.days = +r.days || 0; remind.time = +r.time || 0;
        lastScheduledKey = '';
        saveRemind(remind);
      },
      onRemindTest: testReminder
    });
    window.__hyeFridge = fridge;
    fridge.ready.then(hideLoading, hideLoading);
  } catch (err) {
    console.error('[吃了么] 小冰箱启动失败', err);
    if (loading) loading.textContent = '小冰箱没打开，回首页再进一次试试';
  }
})();