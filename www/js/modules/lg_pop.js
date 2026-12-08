/* 液态玻璃弹出面板驱动（配合 css/modules/lg_pop.css）
   —— 照 bilalgursen/liquid-glass 的 GlassPopup 做"盒子长大"的形变：
      打开：面板从触发器那一小块长到自己的大小（宽/高/顶边/圆角逐帧插值，弹簧允许略过冲），
            选项按 --i 依次浮上来；
      关闭：同一段动作倒放（同一根弹簧反向跑），列表比玻璃稍早退场。
   弹簧参数沿用上一个开关那套（ω15 / ζ0.7 开、ω16 / ζ0.62 关），所以开合的手感是同一个牌子。 */
(function () {
    var OPEN = { omega: 15, zeta: 0.7 };
    var CLOSE = { omega: 16, zeta: 0.62 };
    var RADIUS_MAX = 999;   // 关着时圆角 = 触发器那个胶囊
    var RADIUS_MIN = 24;    // 官方 rounded-3xl
    var GAP = 10;           // 面板和触发器的间距（官方 sideOffset 12 的近似）

    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

    /* 与官方 stepSpring 一致的阻尼弹簧积分 */
    function stepSpring(s, target, omega, zeta, dt) {
        var d = s.x - target;
        if (zeta > 0.9995) {
            var b0 = s.v + omega * d;
            var e0 = Math.exp(-omega * dt);
            s.x = target + (d + b0 * dt) * e0;
            s.v = (s.v - omega * b0 * dt) * e0;
        } else {
            var wd = omega * Math.sqrt(1 - zeta * zeta);
            var b = (s.v + zeta * omega * d) / wd;
            var e = Math.exp(-zeta * omega * dt);
            var cos = Math.cos(wd * dt), sin = Math.sin(wd * dt);
            var x = (d * cos + b * sin) * e;
            s.x = target + x;
            s.v = e * wd * (b * cos - d * sin) - zeta * omega * x;
        }
        var settled = Math.abs(s.x - target) < 5e-4 * Math.max(1, Math.abs(target)) && Math.abs(s.v) < 0.005;
        if (settled) { s.x = target; s.v = 0; }
        return !settled;
    }

    function panelOf(w) { return w.querySelector('.lg-pop__panel'); }
    function anchorOf(w) { return w.querySelector('.lg-pop__anchor') || w.firstElementChild; }

    function measure(w) {
        var panel = panelOf(w), anchor = anchorOf(w);
        if (!panel || !anchor) return false;
        panel.classList.add('is-measuring');
        // 读一次强制回流，拿"长成之后"的尺寸（受 max-width / max-height 约束）
        var natW = panel.offsetWidth, natH = panel.offsetHeight;
        panel.classList.remove('is-measuring');
        var minW = parseFloat(w.getAttribute('data-lg-min-width') || '0') || 0;
        var maxW = Math.min(window.innerWidth * 0.72, 460);
        w._lgW = Math.max(1, Math.min(Math.max(natW, minW), maxW));
        w._lgH = Math.max(1, natH);
        w._lgTW = Math.max(1, anchor.offsetWidth);
        w._lgTH = Math.max(1, anchor.offsetHeight);
        w.style.setProperty('--lg-full-w', w._lgW + 'px');
        w.style.setProperty('--lg-full-h', w._lgH + 'px');
        // 条目越多，逐条浮现的间隔越密，保证最后一条也能在落定前到 1
        var n = panel.querySelectorAll('.lg-pop__item').length;
        var step = n > 1 ? Math.min(0.03, 0.28 / n) : 0;
        w.style.setProperty('--lg-step', step.toFixed(4));
        w.style.setProperty('--lg-base', '0.6');
        return true;
    }

    function apply(w) {
        var st = w._lg;
        var p = st.p.x;
        var tw = w._lgTW, th = w._lgTH, W = w._lgW, H = w._lgH;
        var pw = tw + (W - tw) * p;
        var ph = th + (H - th) * p;
        // 朝下拉的那一侧"跑在前面"：顶边先落到位（离开触发器），高度随后撑开，
        // 于是先看到一颗小玻璃从按钮底下脱出来，再往下长成列表
        var topP = Math.min(1, Math.max(0, p * 1.45));
        var top = (th + GAP) * topP;
        var rp = clamp(p, 0, 1);
        var r = RADIUS_MAX + (RADIUS_MIN - RADIUS_MAX) * (rp * rp * (3 - 2 * rp));   // smoothstep，角收得比尺寸晚一点
        w.style.setProperty('--lg-w', pw.toFixed(2) + 'px');
        w.style.setProperty('--lg-h', Math.max(1, ph).toFixed(2) + 'px');
        w.style.setProperty('--lg-top', top.toFixed(2) + 'px');
        w.style.setProperty('--lg-r', r.toFixed(1) + 'px');
        w.style.setProperty('--lg-p', p.toFixed(4));
    }

    function frame(w, ts) {
        var st = w._lg;
        if (!st || !st.panel) return;
        var dt = st.last ? Math.min(0.033, Math.max(0.001, (ts - st.last) / 1000)) : 1 / 60;
        st.last = ts;
        var moving = stepSpring(st.p, st.target, st.spring.omega, st.spring.zeta, dt);
        apply(w);
        if (moving) {
            st.raf = requestAnimationFrame(function (t) { frame(w, t); });
        } else {
            st.raf = 0;
            st.last = 0;
            if (st.target === 0) {
                w.classList.remove('is-on', 'is-opening');
                w.classList.add('is-shut');
            } else {
                w.classList.remove('is-opening');
                st.panel.classList.remove('is-measuring');
            }
        }
    }

    function wake(w) {
        var st = w._lg;
        if (!st || st.raf) return;
        st.panel = panelOf(w);
        st.raf = requestAnimationFrame(function (t) { frame(w, t); });
    }

    function open(w) {
        var st = w._lg;
        if (!st) return;
        if (!measure(w)) return;
        // 半路反悔／半路再开：从当前位置接着走，不回到 0（官方 "Reversed half way, it carries on from where it is"）
        if (st.p.x <= 0.02) { st.p.x = 0; st.p.v = 0; }
        st.target = 1;
        st.spring = OPEN;
        w.classList.add('is-on', 'is-opening');
        w.classList.remove('is-shut');
        apply(w);
        wake(w);
    }

    function close(w) {
        var st = w._lg;
        if (!st) return;
        st.target = 0;
        st.spring = CLOSE;
        wake(w);
    }

    function initOne(w) {
        if (w._lg) return;
        var panel = panelOf(w);
        if (!panel) return;
        w._lg = {
            panel: panel,
            p: { x: 0, v: 0 },
            target: 0,
            spring: OPEN,
            raf: 0,
            last: 0,
            want: false,
        };
        w.classList.add('is-shut');
        measure(w);
        // 触发器按住时鼓一点（官方按钮的按压反馈）
        var anchor = anchorOf(w);
        if (anchor) {
            anchor.addEventListener('pointerdown', function () {
                w.style.setProperty('--lg-press', '1');
            }, { passive: true });
            var up = function () { w.style.setProperty('--lg-press', '0'); };
            anchor.addEventListener('pointerup', up);
            anchor.addEventListener('pointercancel', up);
            anchor.addEventListener('pointerleave', up);
        }
        // 外层还是老逻辑在开关 .open，这里只跟着它的类走动画。
        // 注意：classList 加已存在的类也会产生 mutation 记录（Chromium），必须自己去重，否则死循环。
        new MutationObserver(function () {
            var want = w.classList.contains('open');
            if (want === w._lg.want) return;
            w._lg.want = want;
            if (want) open(w);
            else close(w);
        }).observe(w, { attributes: true, attributeFilter: ['class'] });
    }

    function initAll(root) {
        (root || document).querySelectorAll('.lg-pop').forEach(initOne);
    }

    initAll(document);

    new MutationObserver(function (muts) {
        var found = false;
        for (var i = 0; i < muts.length && !found; i++) {
            var added = muts[i].addedNodes;
            for (var j = 0; j < added.length; j++) {
                var n = added[j];
                if (n.nodeType !== 1) continue;
                if ((n.matches && n.matches('.lg-pop')) || (n.querySelector && n.querySelector('.lg-pop'))) { found = true; break; }
            }
        }
        if (found) initAll(document);
    }).observe(document.body, { childList: true, subtree: true });

    window.LgPop = { init: initAll, open: open, close: close, refresh: measure };
})();

