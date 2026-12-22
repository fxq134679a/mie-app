/* 情侣空间 · 聊天内情侣券卡（H5 票券，不是文字气泡）
   把 sendCouponToChat() 推进 history 的 couponCard 消息渲染成券面，
   券状态变化时自动重绘（等收下 / 已收下 / 已兑现 / 没收下）。
   暴露：window.CoupleCouponCard = { paint }
*/
(function () {
    'use strict';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
        });
    }
    function chatOf() {
        try {
            if (window.currentChatType !== 'private') return null;
            return (db.characters || []).filter(function (c) { return c.id === window.currentChatId; })[0] || null;
        } catch (e) { return null; }
    }
    function couponOf(id) {
        try {
            var cs = db.coupleSpace || {};
            var lists = [cs.coupons];
            if (cs.spaces && typeof cs.spaces === 'object') {
                Object.keys(cs.spaces).forEach(function (k) {
                    var sp = cs.spaces[k];
                    if (sp && Array.isArray(sp.coupons)) lists.push(sp.coupons);
                });
            }
            for (var l = 0; l < lists.length; l++) {
                var list = lists[l];
                if (!Array.isArray(list)) continue;
                for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
            }
        } catch (e) { /* ignore */ }
        return null;
    }

    function html(cp, msg) {
        if (cp && window.CoupleSpace && typeof window.CoupleSpace.couponCardHtml === 'function') {
            return window.CoupleSpace.couponCardHtml(cp);
        }
        var title = cp ? cp.title : '情侣券';
        return '<div class="cpc cpc-photo"><div class="cpc-cover"><span class="cpc-cover-empty"></span></div>' +
            '<div class="cpc-name">' + esc(title) + '</div></div>';
    }

    function paint() {
        var area = document.getElementById('message-area');
        if (!area) return;
        if (!area.__cpcObserved) {
            area.__cpcObserved = true;
            try { new MutationObserver(function () { paint(); }).observe(area, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
        }
        var c = chatOf();
        if (!c || !Array.isArray(c.history)) return;
        var map = {}, has = false;
        c.history.forEach(function (m) { if (m && m.couponCard) { map[m.id] = m; has = true; } });
        if (!has) return;
        var nodes = area.querySelectorAll('[data-id]');
        for (var i = 0; i < nodes.length; i++) {
            var w = nodes[i];
            var m = map[w.getAttribute('data-id')];
            if (!m) continue;
            var cp = couponOf(m.couponId);
            var st = cp ? (cp.status || 'accepted') : 'missing';
            if (w.dataset.cpcState === st && w.querySelector('.cpc')) continue;
            var b = w.querySelector('.message-bubble');
            if (!b) continue;
            w.dataset.cpcState = st;
            b.dataset.cpcState = st;
            b.classList.add('cpc-bubble');
            b.innerHTML = html(cp, m);
        }
    }

    function start() { paint(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    window.CoupleCouponCard = { paint: paint, html: html };
})();