/* 毛玻璃省电：只给屏幕内和上下附近的元素保留 backdrop-filter，滑远了就摘掉。
   针对聊天消息气泡（有壁纸时的气泡模糊）、Claude 模式 Thinking 面板、会话列表卡片。
   外观不变：元素回到屏幕附近时自动恢复模糊；不支持 IntersectionObserver 的老环境直接不处理。 */
(function () {
    if (window.MieGlassLazy) return;
    if (typeof IntersectionObserver === 'undefined') return;

    var SEL = [
        '#message-area .message-bubble',
        '#message-area .voice-bubble',
        '#message-area .pickup-card',
        '#a-log .a-gu.bub',
        '#a-log .a-bubble',
        '#a-log .cot-think-panel > summary',
        '#a-log .cot-think-panel > .cot-think-body',
        '#a-log .thought-line__body-inner',
        '#a-chats .a-crow'
    ].join(',');

    var PAUSED = 'mie-glass-paused';
    var PAD_PX = 700; // 屏幕上下各多留约一屏的缓冲，滚到附近就提前恢复模糊
    var tracked = new Set();
    var io = null;
    var style = document.createElement('style');
    style.id = 'mie-glass-lazy-style';
    style.textContent = '.' + PAUSED + '{-webkit-backdrop-filter:none!important;backdrop-filter:none!important;}';
    (document.head || document.documentElement).appendChild(style);

    function clampBox(el) {
        var box = { top: 0, bottom: window.innerHeight || document.documentElement.clientHeight || 800 };
        var p = el.parentElement;
        while (p && p !== document.body && p !== document.documentElement) {
            try {
                var cs = window.getComputedStyle(p);
                if (/(auto|scroll)/.test(cs.overflowY || '')) {
                    var pr = p.getBoundingClientRect();
                    if (pr.height > 0) { box.top = pr.top; box.bottom = pr.bottom; }
                    break;
                }
            } catch (e) { /* ignore */ }
            p = p.parentElement;
        }
        return box;
    }

    // A / C 全屏壳盖住底层页面时（body 上的 a-chat-on / c-chat-on），底层 .screen 里的玻璃全部摘掉
    function coveredByShell() {
        try {
            var b = document.body;
            return !!(b && (b.classList.contains('a-chat-on') || b.classList.contains('c-chat-on')));
        } catch (e) { return false; }
    }

    function nearView(el) {
        var r = el.getBoundingClientRect();
        if ((r.width === 0 && r.height === 0) || !el.isConnected) return false;
        if (coveredByShell() && el.closest && el.closest('.screen')) return false;
        var box = clampBox(el);
        return r.bottom >= box.top - PAD_PX && r.top <= box.bottom + PAD_PX;
    }

    function getIO() {
        if (io) return io;
        io = new IntersectionObserver(function (entries) {
            for (var i = 0; i < entries.length; i++) {
                var ent = entries[i];
                var el = ent.target;
                if (!el || !el.isConnected) continue;
                if (ent.isIntersecting && nearView(el)) el.classList.remove(PAUSED);
                else el.classList.add(PAUSED);
            }
        }, { root: null, rootMargin: PAD_PX + 'px 0px ' + PAD_PX + 'px 0px', threshold: 0 });
        return io;
    }

    function register(el) {
        if (!el || el.nodeType !== 1 || tracked.has(el)) return;
        tracked.add(el);
        if (nearView(el)) el.classList.remove(PAUSED);
        else el.classList.add(PAUSED);
        try { getIO().observe(el); } catch (e) { el.classList.remove(PAUSED); tracked.delete(el); }
    }

    function prune() {
        if (tracked.size < 260) return;
        tracked.forEach(function (el) {
            if (!el.isConnected) {
                tracked.delete(el);
                try { io && io.unobserve(el); } catch (e) { /* ignore */ }
            }
        });
    }

    function scan(root) {
        prune();
        var scope = (root && root.nodeType === 1) ? root : document;
        if (scope.nodeType === 1 && scope.matches && scope.matches(SEL)) register(scope);
        var nodes = scope.querySelectorAll ? scope.querySelectorAll(SEL) : [];
        for (var i = 0; i < nodes.length; i++) register(nodes[i]);
    }

    function refresh() {
        tracked.forEach(function (el) {
            if (!el.isConnected) {
                tracked.delete(el);
                try { io && io.unobserve(el); } catch (e) { /* ignore */ }
                return;
            }
            if (nearView(el)) el.classList.remove(PAUSED);
            else el.classList.add(PAUSED);
        });
    }

    // 全屏壳盖住 / 收起时 body class 会变：重新判一遍，被盖住的摘模糊、露出来的恢复
    var lastCovered = null;
    try {
        if (document.body && typeof MutationObserver !== 'undefined') {
            new MutationObserver(function () {
                var c = coveredByShell();
                if (c === lastCovered) return;
                lastCovered = c;
                if (tracked.size) refresh();
            }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        }
    } catch (e) { /* ignore */ }

    window.MieGlassLazy = { scan: scan, refresh: refresh, nearView: nearView, selector: SEL };
})();