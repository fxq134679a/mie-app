/**
 * Thought Line「思考轨迹」样式
 * - working：角色回复生成中，显示 Thinking + 实时计时，不能展开
 * - completed：角色内容输出完成后停表，显示 Thinking + 用时，点击展开思维链正文
 * - 用在 phone 模式（chat_render.js）和 Claude 模式（a_mode.js）
 */
(function () {
  'use strict';

  var states = new Map();   // mid -> { working, startedAt, elapsedMs }
  var mounted = [];         // { mid, el, ...domRefs, alive }
  var rafId = 0;
  var uid = 0;

  function nowMs() {
    return (window.performance && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  function fmt(ds) {
    if (!isFinite(ds) || ds < 0) ds = 0;
    return (ds / 10).toFixed(1) + 's';
  }

  function fmtMs(ms) {
    return fmt(Math.max(0, Math.round(Number(ms) || 0) / 100));
  }

  // 历史消息没有记录耗时：按文字长度估一个静态用时（不跳动）
  function estimateMs(text) {
    var n = String(text || '').length;
    return Math.max(1200, Math.min(12000, 1200 + n * 35));
  }

  function pruneDetached() {
    mounted.forEach(function (entry) {
      if (entry.alive && !entry.el.isConnected) entry.alive = false;
    });
    mounted = mounted.filter(function (entry) { return entry.alive; });
  }

  function hasWorkingMounted() {
    for (var i = 0; i < mounted.length; i++) {
      var entry = mounted[i];
      if (!entry.alive) continue;
      var st = states.get(entry.mid);
      if (st && st.working) return true;
    }
    return false;
  }

  function tick() {
    rafId = 0;
    var alive = [];
    for (var i = 0; i < mounted.length; i++) {
      var entry = mounted[i];
      if (!entry.alive) continue;
      if (!entry.el.isConnected) {
        entry.alive = false;
        continue;
      }
      alive.push(entry);
      var st = states.get(entry.mid);
      if (st && st.working) {
        var txt = fmtMs(nowMs() - st.startedAt);
        if (entry.timerEl.textContent !== txt) entry.timerEl.textContent = txt;
      }
    }
    mounted = alive;
    if (hasWorkingMounted()) schedule();
  }

  function schedule() {
    if (rafId) return;
    rafId = requestAnimationFrame(tick);
  }

  function setOpen(el, entry, open) {
    open = !!open;
    if (open) {
      el.setAttribute('data-open', '');
      entry.chevEl.setAttribute('data-on', '');
    } else {
      el.removeAttribute('data-open');
      entry.chevEl.removeAttribute('data-on');
    }
    entry.bodyEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    entry.head.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  // 对齐计时器：切换状态时把计时器贴到当前文字后面
  function place(entry, glide) {
    if (!entry.labelEl || !entry.workTxt || !entry.doneTxt || !entry.timerEl) return;
    var st = states.get(entry.mid);
    var activeTxt = st && st.working ? entry.workTxt : entry.doneTxt;
    var sh = activeTxt.offsetWidth - entry.labelEl.offsetWidth;
    entry.timerEl.style.transitionDuration = glide ? '' : '0s';
    entry.timerEl.style.transform = 'translateX(' + sh + 'px)';
  }

  function paintState(el, entry, st) {
    if (st.working) {
      if (!el.hasAttribute('data-working')) {
        el.setAttribute('data-working', '');
        entry.workTxt.setAttribute('data-active', '');
        entry.workTxt.removeAttribute('aria-hidden');
        entry.doneTxt.removeAttribute('data-active');
        entry.doneTxt.setAttribute('aria-hidden', 'true');
        entry.timerEl.removeAttribute('data-done');
        entry.chevEl.removeAttribute('data-on');
        entry.head.disabled = true;
        entry.head.setAttribute('aria-disabled', 'true');
        setOpen(el, entry, false);
      }
      var txt = fmtMs(nowMs() - st.startedAt);
      if (entry.timerEl.textContent !== txt) entry.timerEl.textContent = txt;
    } else {
      if (el.hasAttribute('data-working')) el.removeAttribute('data-working');
      entry.workTxt.removeAttribute('data-active');
      entry.workTxt.setAttribute('aria-hidden', 'true');
      entry.doneTxt.setAttribute('data-active', '');
      entry.doneTxt.removeAttribute('aria-hidden');
      entry.timerEl.setAttribute('data-done', '');
      entry.head.disabled = false;
      entry.head.setAttribute('aria-disabled', 'false');
      var finalTxt = fmtMs(st.elapsedMs);
      if (entry.timerEl.textContent !== finalTxt) entry.timerEl.textContent = finalTxt;
      place(entry, false);
    }
  }

  function attach(el, mid, text, options) {
    if (!el) return;
    mid = String(mid == null ? '' : mid);
    text = String(text == null ? '' : text).trim();
    var opts = (options && typeof options === 'object') ? options : {};
    if (options === true) opts = { working: true }; // 兼容旧的 fresh 布尔参数

    pruneDetached();

    var st = states.get(mid);
    if (opts.working) {
      if (!st || !st.working) {
        st = { working: true, startedAt: Number(opts.startedAt) || nowMs(), elapsedMs: 0 };
        states.set(mid, st);
      }
    } else {
      var elapsed = Number(opts.elapsedMs);
      if (!st || st.working) {
        st = { working: false, startedAt: 0, elapsedMs: (elapsed > 0 ? elapsed : estimateMs(text)) };
        states.set(mid, st);
      } else if (elapsed > 0) {
        st.elapsedMs = elapsed;
      }
    }

    el.innerHTML = '';
    el.setAttribute('data-tl-mid', mid);
    if (uid >= 100000) uid = 0;
    var bodyId = 'tl-body-' + (++uid);
    el.innerHTML =
      '<button type="button" class="thought-line__head" aria-expanded="false" aria-controls="' + bodyId + '">' +
        '<span class="thought-line__glyph" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>' +
            '<path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>' +
          '</svg>' +
        '</span>' +
        '<span class="thought-line__label">' +
          '<span class="thought-line__text" data-work><span class="thought-line__breath" data-shimmer>Thinking</span></span>' +
          '<span class="thought-line__text thought-line__text--done" data-doneel>Thinking</span>' +
        '</span>' +
        '<span class="thought-line__timer">0.0s</span>' +
        '<span class="thought-line__chevron" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M6 9l6 6 6-6"/>' +
          '</svg>' +
        '</span>' +
      '</button>' +
      '<div class="thought-line__body" id="' + bodyId + '" aria-hidden="true">' +
        '<div class="thought-line__body-inner"></div>' +
      '</div>';
    el.querySelector('.thought-line__body-inner').textContent = text;

    var entry = {
      mid: mid,
      el: el,
      head: el.querySelector('.thought-line__head'),
      labelEl: el.querySelector('.thought-line__label'),
      workTxt: el.querySelector('[data-work]'),
      doneTxt: el.querySelector('[data-doneel]'),
      timerEl: el.querySelector('.thought-line__timer'),
      chevEl: el.querySelector('.thought-line__chevron'),
      bodyEl: el.querySelector('.thought-line__body'),
      alive: true
    };
    mounted.push(entry);

    entry.head.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var cur = states.get(mid);
      if (!cur || cur.working) return;
      setOpen(el, entry, !el.hasAttribute('data-open'));
      place(entry, false);
    });

    setOpen(el, entry, false);
    paintState(el, entry, st);
    if (st.working) schedule();
  }

  function forget(mid) {
    mid = String(mid == null ? '' : mid);
    states.delete(mid);
    mounted.forEach(function (entry) {
      if (entry.mid === mid) entry.alive = false;
    });
    mounted = mounted.filter(function (entry) { return entry.alive; });
  }

  window.ThoughtLine = {
    attach: attach,
    forget: forget
  };
})();