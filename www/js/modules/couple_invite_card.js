/* 情侣空间 · 聊天内邀请卡（v3 · 信纸目录 · 中性灰褐）
   把 sendInvite() 推进 history 的那条邀请（msg.coupleInvite = true）
   换成一张 HTML 卡片，并按状态切换：
     pending  待回应  —— 双头像 + 「邀请你开通情侣空间」+ 时间 · 待回应
     accepted 已开通  —— 双头像 + 「已开通情侣空间」+ 进入空间入口
     declined 已拒绝  —— 灰度头像 + 「对方已拒绝」+「再问一次」
   暴露：window.CoupleInviteCard = { paint, html, days }
*/
(function () {
    'use strict';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
        });
    }
    function store() {
        try { return (window.db && db.coupleSpace) || {}; } catch (e) { return {}; }
    }
    function chatOf() {
        try {
            if (window.currentChatType !== 'private') return null;
            return (db.characters || []).filter(function (c) { return c.id === window.currentChatId; })[0] || null;
        } catch (e) { return null; }
    }
    function nameOf(c) {
        if (!c) return 'TA';
        return (c.remarkName && String(c.remarkName).trim()) || c.realName || c.name || 'TA';
    }
    function personaOf() {
        try {
            var p = (db.myPersonaPresets || []);
            var hit = db.activePersonaId ? p.filter(function (x) { return x && x.id === db.activePersonaId; })[0] : null;
            return hit || p[0] || null;
        } catch (e) { return null; }
    }
    function myFace(c) {
        var p = personaOf();
        return (c && c.myAvatar) || (p && p.avatar) || '';
    }
    function myName() {
        var p = personaOf();
        return (p && p.name) || '我';
    }
    /* 和 couple_space.js 的 daysCount() 同一算法 */
    function days() {
        var cs = store();
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(cs.since || ''));
        if (!m) return 0;
        var base = new Date(+m[1], +m[2] - 1, +m[3]).getTime();
        var d = Math.floor((Date.now() - base) / 86400000) + 1;
        var carry = Number(cs.carryDays || 0);
        var total = d + (carry > 0 ? carry : 0);
        return total > 0 ? total : 0;
    }
    function timeLabel(ts) {
        var d = new Date(Number(ts) || Date.now());
        var p = function (n) { return (n < 10 ? '0' : '') + n; };
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }
    function faceHtml(src, name) {
        if (src) return '<div class="civ-face"><img src="' + esc(src) + '" alt=""></div>';
        return '<div class="civ-face"><span class="ph">' + esc((String(name || '').trim() || '·').slice(0, 1)) + '</span></div>';
    }
    function faces(c) {
        return '<div class="civ-faces">' + faceHtml(myFace(c), myName()) + faceHtml(c && c.avatar, nameOf(c)) + '</div>';
    }
    function meta(left, right, withSt) {
        var mid = right ? '<i>·</i>' : '';
        return '<div class="civ-meta"><span>' + esc(left) + '</span>' + mid +
            (right ? '<span' + (withSt ? ' class="st"' : '') + '>' + esc(right) + '</span>' : '') + '</div>';
    }
    function top() {
        return '<div class="civ-top"><span class="civ-eyebrow">Couple Space</span><span class="civ-kao">&gt;ㅅ&lt;</span></div>' +
            '<div class="civ-rule"><span>✧</span></div>';
    }

    function stateOf(msg, c) {
        var cs = store();
        if (msg && msg.coupleStatus === 'unbound') return 'unbound';
        if (c && c.id && ((cs.spaces && cs.spaces[c.id]) || (cs.charId && cs.charId === c.id))) return 'accepted';
        if (msg && msg.coupleStatus === 'declined') return 'declined';
        if (msg && msg.coupleStatus === 'accepted') return 'accepted';
        if (msg && msg.coupleStatus === 'pending') return 'pending';
        var inv = cs.invite || {};
        if (msg && inv.msgId && inv.msgId === msg.id) {
            if (inv.status === 'declined') return 'declined';
            if (inv.status === 'accepted') return 'accepted';
            return 'pending';
        }
        return 'pending';
    }

    function html(msg, c) {
        var st = stateOf(msg, c);
        var when = timeLabel(msg && msg.timestamp);

        if (st === 'accepted') {
            return '<div class="civ-card" data-state="accepted" data-civ-open="1">' +
                top() +
                faces(c) +
                '<div class="civ-title">已开通情侣空间</div>' +
                meta(when, '已绑定', true) +
                '<span class="civ-go">进入空间</span>' +
                '</div>';
        }
        if (st === 'unbound') {
            return '<div class="civ-card" data-state="unbound">' +
                top() +
                faces(c) +
                '<div class="civ-title">已解除绑定</div>' +
                meta(when, '已解绑', true) +
                '<button class="civ-btn ghost" data-civ-retry="1">重新邀请</button>' +
                '</div>';
        }
        if (st === 'declined') {
            return '<div class="civ-card" data-state="declined">' +
                top() +
                faces(c) +
                '<div class="civ-title">对方已拒绝</div>' +
                meta(when, '已回应', true) +
                '<button class="civ-btn ghost" data-civ-retry="1">再问一次</button>' +
                '</div>';
        }
        return '<div class="civ-card" data-state="pending">' +
            top() +
            faces(c) +
            '<div class="civ-title">邀请你开通情侣空间</div>' +
            meta(when, '待回应', true) +
            '</div>';
    }

    function bindTap(bubble) {
        if (bubble.dataset.civTap === '1') return;
        bubble.dataset.civTap = '1';
        bubble.addEventListener('click', function (ev) {
            var t = ev.target;
            if (t && t.closest && t.closest('[data-civ-retry], [data-civ-open]')) {
                ev.stopPropagation();
                if (window.CoupleSpace && CoupleSpace.open) CoupleSpace.open(bubble.getAttribute('data-civ-char') || '');
            }
        });
    }

    function paint() {
        var area = document.getElementById('message-area');
        if (!area) return;
        if (!area.__civObserved) {
            area.__civObserved = true;
            try { new MutationObserver(function () { paint(); }).observe(area, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
        }
        var c = chatOf();
        if (!c || !Array.isArray(c.history)) return;
        var map = {}, has = false;
        c.history.forEach(function (m) { if (m && m.coupleInvite) { map[m.id] = m; has = true; } });
        if (!has) return;
        var nodes = area.querySelectorAll('[data-id]');
        for (var i = 0; i < nodes.length; i++) {
            var w = nodes[i];
            var m = map[w.getAttribute('data-id')];
            if (!m) continue;
            var st = stateOf(m, c);
            if (w.dataset.civState === st && w.querySelector('.civ-card')) continue;
            var b = w.querySelector('.message-bubble');
            if (!b) continue;
            w.dataset.civState = st;
            b.dataset.civState = st;
            b.dataset.civChar = c.id || '';
            b.classList.add('civ-bubble');
            b.innerHTML = html(m, c);
            bindTap(b);
        }
    }

    function start() {
        paint();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }

    window.CoupleInviteCard = { paint: paint, html: html, days: days };
})();