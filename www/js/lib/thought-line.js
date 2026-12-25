/* ==========================================================================
 * thought-line.js — 思维链样式「思考轨迹（Thought Line）」
 * 按 React Bits 官方 ThoughtLine（https://reactbits.dev/micro/thought-line）原样移植：
 *   - 只要官网「Thinking…」这一态：✨ 星光呼吸 + 「Thinking…」流光字 + 实时计时（0.1s 步进）
 *   - 计时走完自动停表，永远不切「Thought for」，也没有下方步骤/任务列表、不可点开
 * 用在 phone 模式（chat_render.js）和 Claude 模式（a_mode.js）
 * 用法：window.ThoughtLine.attach(el, mid, text, fresh)
 * ========================================================================== */
(function () {
    'use strict';
    if (typeof window === 'undefined') return;

    var ICON_SPARKLE = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M15 2L15.5387 4.39157C15.9957 6.42015 17.5798 8.00431 19.6084 8.46127L22 9L19.6084 9.53873C17.5798 9.99569 15.9957 11.5798 15.5387 13.6084L15 16L14.4613 13.6084C14.0043 11.5798 12.4202 9.99569 10.3916 9.53873L8 9L10.3916 8.46127C12.4201 8.00431 14.0043 6.42015 14.4613 4.39158L15 2Z"/>' +
        '<path d="M7 12L7.38481 13.7083C7.71121 15.1572 8.84275 16.2888 10.2917 16.6152L12 17L10.2917 17.3848C8.84275 17.7112 7.71121 18.8427 7.38481 20.2917L7 22L6.61519 20.2917C6.28879 18.8427 5.15725 17.7112 3.70827 17.3848L2 17L3.70827 16.6152C5.15725 16.2888 6.28879 15.1573 6.61519 13.7083L7 12Z"/>' +
        '</svg>';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
        });
    }

    function fmt(ds) {
        return ds < 600 ? (ds / 10).toFixed(1) + 's' : Math.floor(ds / 600) + 'm ' + ((ds % 600) / 10).toFixed(1) + 's';
    }

    function spoken(ds) {
        return ds < 600
            ? (ds / 10).toFixed(1) + ' seconds'
            : Math.floor(ds / 600) + ' minutes ' + ((ds % 600) / 10).toFixed(1) + ' seconds';
    }

    function prefersReduced() {
        try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
        catch (e) { return false; }
    }

    function histSeconds(text) {
        var len = String(text == null ? '' : text).length;
        var s = Math.min(12, Math.max(1.2, len / 20));
        return Math.round(s * 10) / 10;
    }

    var states = new Map();   // mid -> { working, startedAt, elapsed, settleMs }
    var mounted = [];

    function cleanupMounted() {
        for (var i = 0; i < mounted.length; i++) {
            try { mounted[i].destroy(); } catch (e) { /* ignore */ }
        }
        mounted = [];
    }

    /* 整列表重建后旧节点已脱离文档：顺手把它们身上的计时器/监听清掉，避免越积越多 */
    function pruneDetached() {
        var kept = [];
        for (var i = 0; i < mounted.length; i++) {
            var m = mounted[i];
            if (!m.el || !m.el.isConnected) {
                // 还没挂进文档（同批渲染中的新节点）不动它；挂过又被换掉的才清理
                if (m.el && m.hadConn && !m.hadConn()) { kept.push(m); continue; }
                try { m.destroy(); } catch (e) { /* ignore */ }
            } else {
                kept.push(m);
            }
        }
        mounted = kept;
    }

    function ensureState(mid, text, fresh) {
        var st = states.get(mid);
        if (!st) {
            var settle = Math.round(histSeconds(text) * 1000);
            if (fresh) {
                st = { working: true, startedAt: 0, elapsed: 0, settleMs: settle };
            } else {
                st = { working: false, startedAt: 0, elapsed: Math.round(settle / 100) / 10, settleMs: settle };
            }
            states.set(mid, st);
        }
        return st;
    }

    function mount(el, mid, text, fresh) {
        pruneDetached();
        var st = ensureState(mid, text, fresh);
        var settleMs = st.settleMs;
        var reduce = prefersReduced();
        if (reduce && st.working) {
            // 减少动效：不播计时动画，直接落定
            st.working = false;
            st.elapsed = Math.round(settleMs / 100) / 10;
        }

        el.classList.add('thought-line');
        el.innerHTML =
            '<div class="thought-line__head">' +
                '<span class="thought-line__glyph" aria-hidden="true">' + ICON_SPARKLE + '</span>' +
                '<span class="thought-line__label" aria-hidden="true">' +
                    '<span class="thought-line__text" data-work><span class="thought-line__breath" data-shimmer>Thinking…</span></span>' +
                '</span>' +
                '<span class="thought-line__timer" aria-hidden="true">0.0s</span>' +
                '<span class="thought-line__sr" role="status"></span>' +
            '</div>';

        var workTxt = el.querySelector('[data-work]');
        var timerEl = el.querySelector('.thought-line__timer');
        var labelEl = el.querySelector('.thought-line__label');
        var srEl = el.querySelector('.thought-line__sr');

        /* 永远保持官网「Thinking…」这一态（星光呼吸 + 流光字 + 计时胶囊），不切「Thought for」 */
        function applyState() {
            var ds = Math.max(0, Math.round(st.elapsed * 10));
            timerEl.textContent = fmt(ds);
            el.setAttribute('data-working', '');
            workTxt.setAttribute('data-active', '');
            srEl.textContent = 'Thinking…';
        }

        /* 计时条对齐到当前文字右缘（官方 place() 的等价实现） */
        function place(glide) {
            if (!labelEl || !timerEl || !workTxt) return;
            var shift = workTxt.offsetWidth - labelEl.offsetWidth;
            if (!glide) timerEl.style.transition = 'none';
            timerEl.style.transform = 'translateX(' + shift + 'px)';
            if (!glide) { void timerEl.offsetWidth; timerEl.style.transition = ''; }
        }

        var timerId = 0;
        var ro = null;
        var alive = true;
        var wasConnected = false;

        function stopTimer() {
            if (timerId) { clearInterval(timerId); timerId = 0; }
        }

        function settle() {
            stopTimer();
            st.working = false;
            st.elapsed = Math.round((st.settleMs || settleMs) / 100) / 10;
            applyState();
        }

        function tick() {
            if (!alive) return;
            if (el.isConnected) {
                wasConnected = true;
            } else if (wasConnected) {
                // 曾经挂上过又被整体换掉：停表释放，等下次重建时按已走时间续上
                alive = false;
                stopTimer();
                return;
            }
            var now = (window.performance && performance.now) ? performance.now() : Date.now();
            var ds = Math.floor((now - st.startedAt) / 100);
            st.elapsed = ds / 10;
            timerEl.textContent = fmt(ds);
            if (ds * 100 >= st.settleMs) settle();
        }

        if (st.working) {
            if (!st.startedAt) st.startedAt = ((window.performance && performance.now) ? performance.now() : Date.now()) - st.elapsed * 1000;
            applyState();
            place(false);
            timerId = setInterval(tick, 100);
            tick();
        } else {
            applyState();
            place(false);
        }

        // 宽度变化（缩放/字体加载）重新对齐计时条
        try {
            if (window.ResizeObserver) {
                ro = new ResizeObserver(function () { place(false); });
                ro.observe(workTxt);
                ro.observe(labelEl);
            }
        } catch (e) { /* ignore */ }
        // 中文字体晚到一帧，再对齐一次
        try {
            requestAnimationFrame(function () { if (alive) place(false); });
            setTimeout(function () { if (alive) place(false); }, 60);
        } catch (e) { /* ignore */ }

        mounted.push({
            el: el,
            hadConn: function () { return wasConnected; },
            destroy: function () {
                alive = false;
                stopTimer();
                if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } ro = null; }
            }
        });
    }

    /* 单个挂载（phone / Claude 模式逐条建 DOM 时用）：el 是空 .thought-line 容器 */
    function attach(el, mid, text, fresh) {
        if (!el) return;
        try { mount(el, mid, text, fresh); }
        catch (e) { if (window.console) console.warn('[ThoughtLine] attach failed:', e); }
    }

    function forget(mid) {
        if (mid) states.delete(mid); else states.clear();
    }

    window.ThoughtLine = {
        attach: attach,
        fmt: fmt,
        forget: forget,
        _states: states
    };
})();