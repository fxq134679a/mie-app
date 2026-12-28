// ============================================================
// 此时此刻 · 氛围特效（细雨 / 水珠 / 飘雪 / 星星）
// 移植自酒馆脚本「氛围特效」，只作用于 #tmoment-screen 内部，
// 离开此时此刻页面就随屏幕一起隐藏；由设置 → 界面 → 特效 调用。
// 对外接口：window.MieTmomentFx.apply(mode)  mode: off | rain | drops | snow | stars
// ============================================================
(function initMieTmomentFx() {
  'use strict';

  const STYLE_ID = 'tm-fx-style';
  const LAYER_ID = 'tm-fx-layer';
  const STATE_KEY = '__MIE_TMOMENT_FX__';
  const EFFECTS = ['rain', 'drops', 'snow', 'stars'];

  const targetWin = window;
  const targetDoc = document;

  function screenEl() {
    return targetDoc.getElementById('tmoment-screen');
  }

  // 清理旧实例（热重载 / 重复加载时）
  const oldState = targetWin[STATE_KEY];
  if (oldState && typeof oldState.cancelDrops === 'function') { try { oldState.cancelDrops(); } catch (_) {} }
  if (oldState && typeof oldState.cancelStars === 'function') { try { oldState.cancelStars(); } catch (_) {} }
  const oldLayer = targetDoc.getElementById(LAYER_ID);
  if (oldLayer) oldLayer.remove();
  const oldStyle = targetDoc.getElementById(STYLE_ID);
  if (oldStyle) oldStyle.remove();

  function ensureStyle() {
    if (targetDoc.getElementById(STYLE_ID)) return;
    const style = targetDoc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${LAYER_ID} {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        overflow: hidden !important;
        pointer-events: none !important;
        z-index: 1200 !important;
        isolation: isolate;
      }
      #${LAYER_ID} * { box-sizing: border-box; pointer-events: none !important; }
      #${LAYER_ID} .stfx-rain {
        position: absolute; top: -12vh;
        width: var(--rw, 1px); height: var(--rh, 28px);
        border-radius: 999px;
        opacity: var(--alpha, .25);
        background: linear-gradient(to bottom, transparent 0%, rgba(206,233,250,.20) 42%, rgba(220,242,255,.58) 100%);
        filter: drop-shadow(0 0 1px rgba(210,240,255,.16));
        animation: stfx-v2-rain-fall var(--dur, 5s) linear var(--delay, 0s) infinite;
        will-change: transform;
      }
      @keyframes stfx-v2-rain-fall {
        from { transform: translate3d(0, -12vh, 0); }
        to { transform: translate3d(var(--drift, 0px), 118vh, 0); }
      }
      #${LAYER_ID} .stfx-snow {
        position: absolute; top: -6vh;
        width: var(--size, 5px); height: var(--size, 5px);
        border-radius: 50%; opacity: var(--alpha, .7);
        background: rgba(255,255,255,.98);
        box-shadow: 0 0 7px 1px rgba(220,242,255,.65);
        animation: stfx-v2-snow-fall var(--dur, 13s) ease-in-out var(--delay, 0s) infinite;
        will-change: transform;
      }
      @keyframes stfx-v2-snow-fall {
        0% { transform: translate3d(0, -7vh, 0); }
        48% { transform: translate3d(25px, 48vh, 0); }
        100% { transform: translate3d(-18px, 112vh, 0); }
      }
      /* 拟真玻璃凝露：大多数水珠附着不动，只有少数形成水痕缓慢滑落。 */
      #${LAYER_ID} .stfx-bead {
        position: absolute;
        width: var(--w, 5px); height: var(--h, 6px);
        border-radius: var(--shape, 50% 46% 54% 48% / 46% 43% 57% 55%);
        opacity: var(--alpha, .48);
        border: .7px solid rgba(255,255,255,.28);
        background:
          radial-gradient(ellipse at 28% 20%, rgba(255,255,255,.78) 0%, rgba(255,255,255,.28) 12%, rgba(255,255,255,.055) 29%, transparent 48%),
          radial-gradient(ellipse at 78% 79%, rgba(8,18,26,.30) 0%, rgba(8,18,26,.13) 24%, transparent 62%),
          radial-gradient(ellipse at 48% 47%, rgba(210,232,245,.10) 0%, rgba(255,255,255,.018) 52%, transparent 76%);
        box-shadow: inset .7px .7px 1.4px rgba(255,255,255,.46),
          inset -1px -1.2px 1.7px rgba(0,0,0,.22),
          0 .7px 1.8px rgba(0,0,0,.15), 0 0 1px rgba(255,255,255,.10);
        animation: stfx-v4-bead-glimmer var(--glimmerDur, 24s) ease-in-out var(--delay, 0s) infinite;
        will-change: filter;
      }
      #${LAYER_ID} .stfx-bead::before {
        content: ''; position: absolute; left: 19%; top: 14%; width: 25%; height: 15%;
        border-radius: 50%; background: rgba(255,255,255,.72);
        filter: blur(.38px); box-shadow: 1px 1px 1.6px rgba(255,255,255,.20);
      }
      #${LAYER_ID} .stfx-bead::after {
        content: ''; position: absolute; right: 10%; bottom: 13%; width: 22%; height: 29%;
        border-right: .8px solid rgba(255,255,255,.22);
        border-bottom: .8px solid rgba(255,255,255,.14);
        border-radius: 0 0 70% 0; transform: rotate(13deg); filter: blur(.3px);
      }

      /* 静止玻璃凝珠：小尺寸、顶部微光与底部暗边，表现水珠附着在玻璃表面。 */
      #${LAYER_ID} .stfx-dom-bead {
        position: absolute;
        display: block;
        width: var(--w, 4px);
        height: var(--h, 5.5px);
        border-radius: var(--shape, 48% 52% 58% 42% / 42% 39% 61% 58%);
        opacity: var(--alpha, .82);
        /* 上半部几乎完全透明；水体只在下半部逐渐显出来。 */
        border: .45px solid rgba(231,243,251,.13);
        background:
          radial-gradient(ellipse 72% 34% at 52% 100%,
            rgba(174,201,218,.17) 0%, rgba(182,209,225,.095) 42%, transparent 100%),
          linear-gradient(to bottom,
            rgba(255,255,255,0) 0%,
            rgba(255,255,255,0) 48%,
            rgba(230,242,250,.012) 58%,
            rgba(202,224,238,.045) 72%,
            rgba(179,205,222,.115) 89%,
            rgba(220,236,246,.18) 100%);
        box-shadow:
          inset 0 -.8px 1.15px rgba(3,15,25,.16),
          inset 0 -.25px .5px rgba(247,252,255,.24),
          0 .5px 1.05px rgba(0,0,0,.075),
          0 0 .65px rgba(225,240,249,.12);
        transform: rotate(var(--tilt, 0deg)) scale(var(--sx, 1), var(--sy, 1));
        animation: none !important;
        will-change: auto;
        pointer-events: none;
      }
      #${LAYER_ID} .stfx-dom-bead::before {
        /* 反光压在水珠下缘，不在顶部画一颗白色亮点。 */
        content: '';
        position: absolute;
        left: 20%; bottom: 17%;
        width: 27%; height: 7%;
        border-radius: 50%;
        background: rgba(248,252,255,.30);
        filter: blur(.42px);
        box-shadow: 0 0 .75px rgba(240,248,253,.20);
      }
      #${LAYER_ID} .stfx-dom-bead::after {
        content: '';
        position: absolute;
        right: 11%; bottom: 14%;
        width: 29%; height: 23%;
        border-right: .5px solid rgba(232,243,250,.25);
        border-bottom: .5px solid rgba(232,243,250,.19);
        border-radius: 0 0 72% 0;
        filter: blur(.18px);
      }

      /* 少量水珠缓慢滑过很短一段：有停顿、轻微偏移，不做明显的整屏下坠。 */
      #${LAYER_ID} .stfx-dom-runner {
        position: absolute;
        z-index: 2;
        display: block;
        width: 12px;
        height: 15px;
        opacity: 0;
        pointer-events: none;
        animation: stfx-v12-soft-slide var(--slide-duration, 30s) ease-in-out var(--slide-delay, 0s) infinite;
        will-change: transform, opacity;
      }
      #${LAYER_ID} .stfx-dom-runner::before {
        content: '';
        position: absolute;
        left: 50%;
        top: -13px;
        width: 1.15px;
        height: 15px;
        transform: translateX(-50%);
        border-radius: 999px;
        background: linear-gradient(to top, rgba(232,244,251,.13), rgba(190,218,235,.075) 58%, transparent);
        filter: blur(.45px);
        opacity: .72;
      }
      #${LAYER_ID} .stfx-dom-runner .stfx-dom-bead {
        position: absolute;
        left: 50%;
        top: 0;
        transform: translateX(-50%) scaleY(1.10) !important;
        border-color: rgba(242,250,255,.38);
        box-shadow:
          inset .5px .65px 1px rgba(255,255,255,.68),
          inset -.7px -.9px 1.2px rgba(0,0,0,.24),
          0 .7px 1.5px rgba(0,0,0,.19),
          0 0 1.2px rgba(236,248,255,.20);
      }
      @keyframes stfx-v12-soft-slide {
        0%, 13% { transform: translate3d(0,0,0); opacity: 0; }
        17% { opacity: .76; }
        29% { transform: translate3d(var(--slide-drift-a, 1px), var(--slide-distance-a, 5px), 0); opacity: .76; }
        38% { transform: translate3d(var(--slide-drift-a, 1px), var(--slide-distance-a, 5px), 0); opacity: .76; }
        59% { transform: translate3d(var(--slide-drift-b, 2px), var(--slide-distance-b, 24px), 0); opacity: .70; }
        66% { transform: translate3d(var(--slide-drift-b, 2px), var(--slide-distance-b, 24px), 0); opacity: .70; }
        84% { transform: translate3d(var(--slide-drift, 2px), var(--slide-distance, 34px), 0); opacity: .48; }
        93%, 100% { transform: translate3d(var(--slide-drift, 2px), var(--slide-distance, 34px), 0); opacity: 0; }
      }

      /* 银色星星：全屏随机散布；每颗只闪亮一次，随后完全淡出。 */
      #${LAYER_ID} .stfx-star {
        position: absolute;
        display: block;
        width: var(--size, 4px);
        height: var(--size, 4px);
        border-radius: 50%;
        background: radial-gradient(circle,
          rgba(255,255,255,1) 0%,
          rgba(235,240,248,.96) 34%,
          rgba(198,210,229,.38) 66%,
          transparent 100%);
        opacity: 0;
        filter: drop-shadow(0 0 2px rgba(230,238,250,.85)) drop-shadow(0 0 6px rgba(200,216,240,.58));
        animation: stfx-v16-star-flash var(--lifeDur, 1.5s) ease-out both;
        transform-origin: center;
        will-change: opacity, transform, filter;
      }
      #${LAYER_ID} .stfx-star::before,
      #${LAYER_ID} .stfx-star::after {
        content: '';
        position: absolute;
        left: 50%; top: 50%;
        border-radius: 999px;
        pointer-events: none;
      }
      #${LAYER_ID} .stfx-star::before {
        width: 1.2px; height: 320%;
        transform: translate(-50%, -50%);
        background: linear-gradient(to bottom,
          transparent 0%, rgba(226,234,246,.30) 22%,
          rgba(255,255,255,1) 50%, rgba(226,234,246,.30) 78%, transparent 100%);
      }
      #${LAYER_ID} .stfx-star::after {
        width: 320%; height: 1.2px;
        transform: translate(-50%, -50%);
        background: linear-gradient(to right,
          transparent 0%, rgba(226,234,246,.28) 22%,
          rgba(255,255,255,1) 50%, rgba(226,234,246,.28) 78%, transparent 100%);
      }
      /* 一次亮起：短暂达到银白高光，然后一路淡出，不做第二次或循环闪烁。 */
      @keyframes stfx-v16-star-flash {
        0%   { opacity: 0; transform: scale(.28); filter: drop-shadow(0 0 0 rgba(230,238,250,0)); }
        28%  { opacity: .38; transform: scale(.78); }
        43%  { opacity: 1; transform: scale(1.30); filter: drop-shadow(0 0 4px rgba(255,255,255,1)) drop-shadow(0 0 11px rgba(205,220,245,.88)); }
        56%  { opacity: .58; transform: scale(.92); }
        100% { opacity: 0; transform: scale(.22); filter: drop-shadow(0 0 0 rgba(230,238,250,0)); }
      }

      @media (prefers-reduced-motion: reduce) {
        #${LAYER_ID} .stfx-dom-runner { animation: none !important; opacity: .68; transform: none !important; }
        #${LAYER_ID} .stfx-star { animation: none !important; opacity: .72 !important; transform: none !important; }

        #${LAYER_ID} .stfx-rain, #${LAYER_ID} .stfx-snow, #${LAYER_ID} .stfx-bead,
        #${LAYER_ID} .stfx-wet-base, #${LAYER_ID} .stfx-wet-core, #${LAYER_ID} .stfx-wet-glint, #${LAYER_ID} .stfx-runner-neck, #${LAYER_ID} .stfx-runner-head {
          animation-duration: 22s !important;
        }
      }
    `;
    (targetDoc.head || targetDoc.documentElement).appendChild(style);
  }

  // 只有「此时此刻」这一屏在屏幕上时才画星星；离开后定时器空转等待
  function isScreenActive() {
    const sc = screenEl();
    return !!(sc && sc.classList.contains('active'));
  }

  function makeLayer() {
    let layer = targetDoc.getElementById(LAYER_ID);
    if (!layer) {
      layer = targetDoc.createElement('div');
      layer.id = LAYER_ID;
      layer.setAttribute('aria-hidden', 'true');
      (screenEl() || targetDoc.body || targetDoc.documentElement).appendChild(layer);
    }
    return layer;
  }

  let cancelDropsAnimation = null;
  let cancelStarsAnimation = null;
  let currentMode = 'off';

  // 独立于 Canvas 的可见水珠层
  function createVisibleDomDrops(layer) {
    const vw = Math.max(320, layer.clientWidth || targetWin.innerWidth || 1280);
    const vh = Math.max(320, layer.clientHeight || targetWin.innerHeight || 720);
    const rand = (a, b) => a + Math.random() * (b - a);
    const beadCount = Math.max(46, Math.min(92, Math.round(vw * vh / 22000)));

    // 不用等距排布：大部分独立散落，少部分围绕随机湿润区域形成松散小簇。
    const clusters = Array.from({ length: Math.max(6, Math.round(vw * vh / 190000)) }, () => ({
      x: rand(3, 97), y: rand(3, 97), spreadX: rand(1.6, 4.2), spreadY: rand(1.8, 4.8)
    }));
    const shapes = [
      '48% 52% 58% 42% / 42% 39% 61% 58%',
      '53% 47% 55% 45% / 38% 46% 54% 62%',
      '45% 55% 61% 39% / 46% 40% 60% 54%',
      '51% 49% 56% 44% / 41% 35% 65% 59%',
      '47% 53% 60% 40% / 44% 48% 52% 56%'
    ];

    for (let i = 0; i < beadCount; i++) {
      let x, y;
      if (clusters.length && Math.random() < .27) {
        const c = clusters[Math.floor(Math.random() * clusters.length)];
        // 两次随机叠加形成自然的中心密、边缘疏分布，不出现规则网格。
        x = c.x + (rand(-1, 1) + rand(-1, 1)) * c.spreadX;
        y = c.y + (rand(-1, 1) + rand(-1, 1)) * c.spreadY;
      } else {
        x = rand(1.2, 98.8);
        y = rand(1.8, 98.2);
      }
      x = Math.max(1, Math.min(99, x));
      y = Math.max(1, Math.min(99, y));

      // 以细小凝露为主，少量中等水珠打破尺寸一致感。
      const sizeRoll = Math.random();
      let w, h;
      if (sizeRoll < .70) { w = rand(4.6, 7.4); h = rand(6.0, 9.6); }
      else if (sizeRoll < .96) { w = rand(7.2, 9.8); h = rand(9.0, 12.8); }
      else { w = rand(10.0, 11.8); h = rand(12.0, 14.6); }

      const bead = targetDoc.createElement('i');
      bead.className = 'stfx-dom-bead';
      bead.setAttribute('aria-hidden', 'true');
      bead.style.left = x.toFixed(2) + '%';
      bead.style.top = y.toFixed(2) + '%';
      bead.style.setProperty('--w', w.toFixed(1) + 'px');
      bead.style.setProperty('--h', h.toFixed(1) + 'px');
      bead.style.setProperty('--alpha', rand(.72, .94).toFixed(2));
      bead.style.setProperty('--shape', shapes[Math.floor(Math.random() * shapes.length)]);
      bead.style.setProperty('--tilt', rand(-22, 22).toFixed(1) + 'deg');
      bead.style.setProperty('--sx', rand(.88, 1.13).toFixed(2));
      bead.style.setProperty('--sy', rand(.91, 1.14).toFixed(2));
      layer.appendChild(bead);
    }

    // 只有两三颗略大的水珠会缓慢滑过短距离；它们沿用相同的“上清下润”质感。
    const runnerCount = Math.max(2, Math.min(3, Math.round(vw * vh / 340000)));
    for (let i = 0; i < runnerCount; i++) {
      const x = rand(7, 93);
      const y = rand(9, 75);
      const runner = targetDoc.createElement('span');
      runner.className = 'stfx-dom-runner';
      runner.setAttribute('aria-hidden', 'true');
      runner.style.left = x.toFixed(2) + '%';
      runner.style.top = y.toFixed(2) + '%';
      const slideDistance = rand(17, 31);
      const slideDrift = rand(-1.9, 2.2);
      runner.style.setProperty('--slide-distance', slideDistance.toFixed(1) + 'px');
      runner.style.setProperty('--slide-drift', slideDrift.toFixed(1) + 'px');
      runner.style.setProperty('--slide-distance-a', rand(2, 5).toFixed(1) + 'px');
      runner.style.setProperty('--slide-drift-a', (slideDrift * .24).toFixed(1) + 'px');
      runner.style.setProperty('--slide-distance-b', (slideDistance * .63).toFixed(1) + 'px');
      runner.style.setProperty('--slide-drift-b', (slideDrift * .63).toFixed(1) + 'px');
      runner.style.setProperty('--slide-duration', rand(36, 48).toFixed(1) + 's');
      runner.style.setProperty('--slide-delay', (-rand(0, 34)).toFixed(1) + 's');

      const head = targetDoc.createElement('i');
      head.className = 'stfx-dom-bead';
      head.setAttribute('aria-hidden', 'true');
      head.style.setProperty('--w', rand(7.2, 9.6).toFixed(1) + 'px');
      head.style.setProperty('--h', rand(10.0, 13.6).toFixed(1) + 'px');
      head.style.setProperty('--alpha', rand(.80, .94).toFixed(2));
      head.style.setProperty('--shape', shapes[Math.floor(Math.random() * shapes.length)]);
      head.style.setProperty('--tilt', rand(-12, 12).toFixed(1) + 'deg');
      runner.appendChild(head);
      layer.appendChild(runner);
    }
  }

  function createSilverStars(layer) {
    const rand = (a, b) => a + Math.random() * (b - a);
    let active = true;
    const timers = new Set();
    const liveStars = new Set();
    // 多条独立序列交错工作，让大屏幕上持续有星星在不同位置闪烁。
    const recentPositions = [];

    function later(fn, delay) {
      const timer = targetWin.setTimeout(() => {
        timers.delete(timer);
        fn();
      }, delay);
      timers.add(timer);
      return timer;
    }

    function showStar(workerIndex) {
      if (!active || !layer.isConnected || layer.dataset.effect !== 'stars') return;
      // 不在此时此刻页面时先空转等待，避免后台堆星星
      if (!isScreenActive()) { later(() => showStar(workerIndex), 700); return; }

      const star = targetDoc.createElement('i');
      star.className = 'stfx-star';
      star.setAttribute('aria-hidden', 'true');

      // 全屏自由随机取点；只轻微避开刚出现过的位置，不做网格或固定分区。
      let x = rand(2.5, 97.5);
      let y = rand(3, 97);
      let attempts = 0;
      while (attempts < 10 && recentPositions.some(previous =>
        Math.hypot((x - previous.x) * 0.8, y - previous.y) < 10
      )) {
        x = rand(2.5, 97.5);
        y = rand(3, 97);
        attempts++;
      }
      recentPositions.push({ x, y });
      if (recentPositions.length > 10) recentPositions.shift();

      // 尺寸有细微变化，偶尔出现稍亮、稍大的星星。
      const sizeRoll = Math.random();
      const size = sizeRoll < 0.62 ? rand(3.1, 4.2) : sizeRoll < 0.91 ? rand(4.2, 5.2) : rand(5.2, 6.2);
      const duration = rand(1.25, 1.65);
      star.style.left = x.toFixed(2) + '%';
      star.style.top = y.toFixed(2) + '%';
      star.style.setProperty('--size', size.toFixed(2) + 'px');
      star.style.setProperty('--lifeDur', duration.toFixed(2) + 's');
      layer.appendChild(star);
      liveStars.add(star);

      // 每颗只闪一次并消失；该序列很快在新位置补上一颗。
      later(() => {
        star.remove();
        liveStars.delete(star);
        if (active) later(() => showStar(workerIndex), rand(420, 850));
      }, duration * 1000 + 80);
    }

    // 九条错峰序列，平均约每 0.5–0.8 秒出现一颗新星。
    // 单颗存活约 1.25–1.65 秒，因此通常会有十余颗星星交错闪烁。
    for (let i = 0; i < 9; i++) {
      later(() => showStar(i), rand(80 + i * 65, 420 + i * 90));
    }

    return function cancelRandomStars() {
      active = false;
      timers.forEach(timer => targetWin.clearTimeout(timer));
      timers.clear();
      liveStars.forEach(star => star.remove());
      liveStars.clear();
    };
  }

  function setEffect(effect) {
    const mode = String(effect || 'off').trim().toLowerCase();
    const norm = (mode === 'off' || mode === 'none' || mode === '关闭' || !mode) ? 'off' : mode;

    // 已经是同一个特效且图层还在：不重建也不打断（比如重绘时再次 apply），
    // 否则星星的定时器会被取消掉之后直接 return，变成一颗星都没有。
    const existed = targetDoc.getElementById(LAYER_ID);
    if (norm !== 'off' && EFFECTS.includes(norm) && existed && existed.dataset.effect === norm && existed.isConnected && currentMode === norm) {
      ensureStyle();
      return;
    }

    if (cancelDropsAnimation) { cancelDropsAnimation(); cancelDropsAnimation = null; }
    if (cancelStarsAnimation) { cancelStarsAnimation(); cancelStarsAnimation = null; }

    if (norm === 'off') {
      const layer = targetDoc.getElementById(LAYER_ID);
      if (layer) layer.remove();
      currentMode = 'off';
      return;
    }
    if (!EFFECTS.includes(norm)) return;

    ensureStyle();
    const layer = makeLayer();
    layer.replaceChildren();
    layer.dataset.effect = norm;
    currentMode = norm;

    if (norm === 'rain') {
      // 细雨：近乎垂直下落，透明、粗细和长度随机，避免等距/等速的机械感。
      const count = 52;
      for (let i = 0; i < count; i++) {
        const drop = targetDoc.createElement('i');
        drop.className = 'stfx-rain';
        drop.style.left = (Math.random() * 100).toFixed(2) + '%';
        drop.style.setProperty('--rw', (0.65 + Math.random() * 0.55).toFixed(2) + 'px');
        drop.style.setProperty('--rh', (14 + Math.random() * 31).toFixed(1) + 'px');
        drop.style.setProperty('--alpha', (0.15 + Math.random() * 0.22).toFixed(2));
        drop.style.setProperty('--drift', ((Math.random() - 0.5) * 8).toFixed(1) + 'px');
        drop.style.setProperty('--dur', (3.8 + Math.random() * 3.4).toFixed(2) + 's');
        drop.style.setProperty('--delay', (-(Math.random() * 7.2)).toFixed(2) + 's');
        layer.appendChild(drop);
      }
    } else if (norm === 'snow') {
      // 飘雪：不同尺寸与速度，覆盖更均匀。
      const count = 34;
      for (let i = 0; i < count; i++) {
        const flake = targetDoc.createElement('i');
        flake.className = 'stfx-snow';
        flake.style.left = ((i * 29 + 4) % 100) + '%';
        flake.style.setProperty('--size', (3 + (i % 4)) + 'px');
        flake.style.setProperty('--alpha', (.48 + (i % 5) * .1).toFixed(2));
        flake.style.setProperty('--dur', (11.5 + (i % 7) * 1.6) + 's');
        flake.style.setProperty('--delay', (-((i * 1.77) % 17)) + 's');
        layer.appendChild(flake);
      }
    } else if (norm === 'drops') {
      // 玻璃凝珠：以静止小水珠为主，只让极少数水珠缓慢滑动一小段。
      createVisibleDomDrops(layer);
    } else if (norm === 'stars') {
      // 银色星星：全屏随机位置独立出现，每颗只闪亮一次后消失。
      cancelStarsAnimation = createSilverStars(layer);
    }
  }

  targetWin[STATE_KEY] = {
    setEffect,
    getMode: () => currentMode,
    cancelStars: () => { if (cancelStarsAnimation) { cancelStarsAnimation(); cancelStarsAnimation = null; } },
    targetDoc,
    version: 1
  };

  window.MieTmomentFx = {
    apply: setEffect,
    get: () => currentMode,
    EFFECTS: EFFECTS.slice()
  };
})();