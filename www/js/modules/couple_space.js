/* ============================================================
   情侣空间（CoupleSpace）· 仅保留「邀请好友绑定」
   -----------------------------------------------------------
   流程：点图标 → 背景模糊弹窗选好友 → 确定后在聊天里发邀请 HTML 卡
        → 角色答应才绑定并直接进入已绑定页；拒绝则卡片显示「对方已拒绝」
   已绑定页只显示绑定状态，可解除绑定后重新邀请。
   暴露：window.CoupleSpace = { open, close, refresh, bindChar, sendInvite,
        buildPromptSection, onReply, hasInvitePending, inviteStyles, getInviteStyle,
        setInviteStyle, version }
   数据：db.coupleSpace = { charId, since, invite, inviteStyle }
   ============================================================ */
(function () {
    'use strict';

    var ROOT_ID = 'cps-root';
    var VERSION = '2026.12.22-bind-only';
    var state = { root: null };

    var esc = function (s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
    };

    function svg(inner) {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
            'stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
    }
    var IC = {
        back: svg('<path d="M15 18l-6-6 6-6"/>'),
        heart: svg('<path d="M12 20s-7-4.4-7-9.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 7 3.6C19 15.6 12 20 12 20z"/>')
    };

    /* ---------------- 数据 ---------------- */
    function listChars() {
        try { return Array.isArray(db.characters) ? db.characters : []; } catch (e) { return []; }
    }
    function cdata() {
        try {
            if (!db.coupleSpace || typeof db.coupleSpace !== 'object') {
                db.coupleSpace = { charId: '', since: '', invite: null, inviteStyle: 'pulse' };
            }
            var cs = db.coupleSpace;
            if (typeof cs.charId !== 'string') cs.charId = '';
            if (typeof cs.since !== 'string') cs.since = '';
            if (!cs.invite || typeof cs.invite !== 'object') cs.invite = null;
            return cs;
        } catch (e) { return { charId: '', since: '', invite: null }; }
    }
    function store() { return cdata(); }
    function persist() {
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
    }
    function charById(id) {
        if (!id) return null;
        var all = listChars();
        for (var i = 0; i < all.length; i++) if (all[i] && all[i].id === id) return all[i];
        return null;
    }
    function findChar() { return charById(store().charId); }
    function persona() {
        try {
            var list = (db && db.myPersonaPresets) || [];
            if (db.activePersonaId) {
                var hit = list.filter(function (p) { return p && p.id === db.activePersonaId; })[0];
                if (hit) return hit;
            }
            return list[0] || null;
        } catch (e) { return null; }
    }
    function nameOf(c) {
        if (!c) return '';
        return (c.remarkName && String(c.remarkName).trim()) || c.realName || c.name || '';
    }
    function meName() {
        var p = persona() || {};
        var n = p.name || p.nickname || p.title || (db && db.myNickname) || '';
        return String(n || '我').slice(0, 12);
    }
    function avHtml(c) {
        if (c && c.avatar) return '<img src="' + esc(c.avatar) + '" alt="">';
        return '<span class="ph">' + esc(((c && nameOf(c)) || '?').slice(0, 1)) + '</span>';
    }
    function pad2(n) { return n < 10 ? '0' + n : String(n); }
    function dayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
    function daysCount() {
        var raw = store().since || '';
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw));
        if (!m) return 0;
        var base = new Date(+m[1], +m[2] - 1, +m[3]).getTime();
        var d = Math.floor((Date.now() - base) / 86400000) + 1;
        return d > 0 ? d : 0;
    }

    /* ---------------- 提示 ---------------- */
    var toastEl = null, toastTimer = null;
    function toast(msg) {
        try {
            if (typeof window.showToast === 'function') { window.showToast(msg); return; }
        } catch (e) { /* fall through */ }
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.className = 'cps-toast';
            document.body.appendChild(toastEl);
        }
        toastEl.textContent = msg;
        toastEl.classList.add('in');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toastEl.classList.remove('in'); }, 1800);
    }

    /* ---------------- 页面骨架 ---------------- */
    function build() {
        var root = document.createElement('div');
        root.id = ROOT_ID;
        root.innerHTML =
            '<div class="cps-invitewrap" data-invite></div>' +
            '<header class="cps-head">' +
            '<button class="cps-ibtn" data-act="close" aria-label="返回">' + IC.back + '</button>' +
            '<div class="cps-title">情侣空间</div>' +
            '<span class="cps-ibtn cps-ibtn-ghost" aria-hidden="true"></span>' +
            '</header>' +
            '<div class="cps-scroll" data-scroll>' +
            '<div class="cps-bind" data-bind></div>' +
            '</div>';
        document.body.appendChild(root);
        state.root = root;
        root.addEventListener('click', onTap);
        return root;
    }

    function renderBound() {
        var box = state.root && state.root.querySelector('[data-bind]');
        if (!box) return;
        var c = findChar();
        if (!c) { box.innerHTML = ''; return; }
        var cs = store();
        var myFace = (c && c.myAvatar) || (persona() && persona().avatar) || '';
        var day = daysCount();
        var since = cs.since ? String(cs.since).replace(/-/g, '.') : '';
        box.innerHTML =
            '<div class="cps-bind-inner">' +
            '<div class="cps-paper">' +
            '<div class="cps-paper-top">' +
            '<span class="cps-script">Couple Space</span>' +
            '<span class="cps-kao" aria-hidden="true">&gt;ㅅ&lt;</span>' +
            '</div>' +
            '<div class="cps-rule" aria-hidden="true"><span>✧</span></div>' +
            '<div class="cps-faces">' +
            '<div class="cps-person">' +
            '<div class="cps-face me">' + (myFace ? '<img src="' + esc(myFace) + '" alt="">' : '<span class="ph">' + esc(meName().slice(0, 1) || '我') + '</span>') + '</div>' +
            '<span class="cps-pname">' + esc(meName()) + '</span>' +
            '</div>' +
            '<span class="cps-heart" aria-hidden="true">' + IC.heart + '</span>' +
            '<div class="cps-person">' +
            '<div class="cps-face ta">' + avHtml(c) + '</div>' +
            '<span class="cps-pname">' + esc(nameOf(c) || 'TA') + '</span>' +
            '</div>' +
            '</div>' +
            '<div class="cps-status"><i></i>已绑定</div>' +
            '<div class="cps-days"><b class="num">' + day + '</b><span class="unit">天</span></div>' +
            '<div class="cps-days-en">DAYS TOGETHER</div>' +
            (since ? '<div class="cps-since">从 ' + esc(since) + ' 算起</div>' : '') +
            '</div>' +
            '<button class="cps-unbind" data-act="unbind">解除绑定</button>' +
            '</div>';
        state.root.dataset.charName = nameOf(c) || '';
        state.root.dataset.since = cs.since || '';
    }

    /* ---------------- 邀请弹窗（未绑定） ---------------- */
    var inviteSel = '';
    var inviteMode = '';
    var INVITE_STYLES = ['pulse'];
    function inviteOf() {
        var cs = cdata();
        if (!cs.invite || typeof cs.invite !== 'object') cs.invite = null;
        return cs.invite;
    }
    function inviteStyle() {
        var s = '';
        try { s = String(cdata().inviteStyle || ''); } catch (e) { s = ''; }
        return INVITE_STYLES.indexOf(s) >= 0 ? s : 'pulse';
    }

    function renderInvite() {
        var wrap = state.root && state.root.querySelector('[data-invite]');
        if (!wrap) return;
        var all = listChars();
        var inv = inviteOf();
        var pending = inv && inv.status === 'pending' ? inv : null;
        var declined = inv && inv.status === 'declined' ? inv : null;
        wrap.setAttribute('data-style', inviteStyle());

        var head = '<div class="cpsi-mtop"><h1 class="cpsi-sec-t">Invite</h1><span class="cpsi-kao" aria-hidden="true">&gt;ㅅ&lt;</span></div>' +
            '<div class="cpsi-rule" aria-hidden="true"><span>✧</span></div>';
        var body = '';
        var acts = '';
        var waiting = pending && inviteMode !== 'pick';

        if (!all.length) {
            body = '<p class="cpsi-empty">还没有角色</p>';
            acts = '<div class="cpsi-acts"><button class="cpsi-btn primary" data-act="close">知道了</button></div>';
        } else if (waiting) {
            var pc = charById(pending.charId) || all[0];
            body = '<div class="cpsi-list"><div class="cpsi-pick waiting">' +
                '<span class="cpsi-idx" aria-hidden="true">01</span>' +
                '<span class="cpsi-face">' + avHtml(pc) + '</span>' +
                '<span class="cpsi-open"><b class="cpsi-nm">' + esc(nameOf(pc) || 'TA') + '</b></span>' +
                '<span class="cpsi-mark" aria-hidden="true">♡</span>' +
                '</div></div>';
            acts = '<div class="cpsi-acts">' +
                '<button class="cpsi-btn ghost" data-act="invite-again">换人</button>' +
                '<button class="cpsi-btn primary" data-act="invite-gochat">去聊天里面看看</button>' +
                '</div>';
        } else {
            var sel = inviteSel && charById(inviteSel) ? inviteSel : '';
            inviteSel = sel;
            var rows = all.map(function (x, i) {
                var on = x.id === sel;
                var tried = declined && declined.charId === x.id;
                return '<button class="cpsi-pick' + (on ? ' on' : '') + '" data-act="pick-char" data-id="' + esc(x.id) + '">' +
                    '<span class="cpsi-idx" aria-hidden="true">' + pad2(i + 1) + '</span>' +
                    '<span class="cpsi-face">' + avHtml(x) + '</span>' +
                    '<span class="cpsi-open"><b class="cpsi-nm">' + esc(nameOf(x) || '未命名') + '</b>' +
                    (tried ? '<i class="cpsi-tag">上次没答应</i>' : '') + '</span>' +
                    '<span class="cpsi-radio" aria-hidden="true"></span>' +
                    '</button>';
            }).join('');
            body = '<div class="cpsi-list">' + rows + '</div>';
            acts = '<div class="cpsi-acts">' +
                '<button class="cpsi-btn ghost" data-act="close">取消</button>' +
                '<button class="cpsi-btn primary" data-act="invite-confirm"' + (sel ? '' : ' disabled') + '>确定</button>' +
                '</div>';
        }

        wrap.innerHTML = '<div class="cpsi-modal" role="dialog" aria-modal="true">' + head + body + acts + '</div>';
        wrap.classList.add('on');
    }

    function renderConfirm() {
        var wrap = state.root && state.root.querySelector('[data-invite]');
        if (!wrap) return;
        var c = findChar();
        var nm = esc(nameOf(c) || 'TA');
        wrap.innerHTML = '<div class="cpsi-modal cps-confirm" role="dialog" aria-modal="true">' +
            '<div class="cpsi-mtop"><h1 class="cpsi-sec-t">Unbind</h1><span class="cpsi-kao" aria-hidden="true">&gt;ㅅ&lt;</span></div>' +
            '<div class="cpsi-rule" aria-hidden="true"><span>✧</span></div>' +
            '<p class="cps-confirm-t">解除和 ' + nm + ' 的情侣空间绑定？</p>' +
            '<div class="cpsi-acts">' +
            '<button class="cpsi-btn ghost" data-act="confirm-cancel">取消</button>' +
            '<button class="cpsi-btn primary" data-act="confirm-unbind">解除绑定</button>' +
            '</div>' +
            '</div>';
        wrap.classList.add('on');
    }

    function hideInvite() {
        var wrap = state.root && state.root.querySelector('[data-invite]');
        if (!wrap) return;
        wrap.classList.remove('on');
        wrap.innerHTML = '';
    }

    /* ---------------- 交互 ---------------- */
    function onTap(e) {
        var el = e.target.closest('[data-act]');
        if (!el || !state.root || !state.root.contains(el)) return;
        var act = el.getAttribute('data-act');
        if (act === 'close') { close(); return; }
        if (act === 'pick-char') { inviteSel = el.getAttribute('data-id') || ''; renderInvite(); return; }
        if (act === 'invite-pick' || act === 'invite-again') { inviteMode = 'pick'; renderInvite(); return; }
        if (act === 'invite-confirm') { if (inviteSel) sendInvite(inviteSel); return; }
        if (act === 'invite-gochat') {
            var iv = inviteOf();
            if (iv && iv.charId && typeof window.openChatRoom === 'function') {
                close();
                window.openChatRoom(iv.charId, 'private');
            }
            return;
        }
        if (act === 'unbind') { renderConfirm(); return; }
        if (act === 'confirm-cancel') { hideInvite(); return; }
        if (act === 'confirm-unbind') { unbind(); return; }
    }

    function unbind() {
        var cs = cdata();
        var oldId = cs.charId;
        cs.charId = '';
        cs.since = '';
        cs.invite = null;
        try {
            listChars().forEach(function (c) {
                if (!c || !Array.isArray(c.history)) return;
                c.history.forEach(function (m) {
                    if (m && m.coupleInvite && (m.coupleStatus === 'accepted' || m.coupleStatus === 'pending')) m.coupleStatus = 'unbound';
                });
            });
        } catch (e) { /* ignore */ }
        inviteMode = '';
        inviteSel = '';
        persist();
        hideInvite();
        if (state.root) state.root.classList.add('cps-gate');
        renderInvite();
        try { if (window.CoupleInviteCard) window.CoupleInviteCard.paint(); } catch (e) { /* ignore */ }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
        toast('已解除绑定');
    }

    function open() {
        var root = document.getElementById(ROOT_ID);
        if (!root) root = build();
        state.root = root;
        document.body.style.overflow = 'hidden';
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { root.classList.add('in'); });
        });
        if (!String(store().charId || '')) {
            root.classList.add('cps-gate');
            inviteMode = '';
            var iv0 = inviteOf();
            inviteSel = iv0 && (iv0.status === 'pending' || iv0.status === 'declined') && charById(iv0.charId) ? iv0.charId : '';
            renderInvite();
            return;
        }
        root.classList.remove('cps-gate');
        hideInvite();
        renderBound();
        var sc = root.querySelector('[data-scroll]');
        if (sc) sc.scrollTop = 0;
    }

    function close() {
        var root = document.getElementById(ROOT_ID);
        if (!root) return;
        root.classList.remove('in');
        document.body.style.overflow = '';
        setTimeout(function () { if (root.parentNode) root.parentNode.removeChild(root); }, 300);
    }

    /* ---------------- 发送邀请 ---------------- */
    function sendInvite(id) {
        var c = charById(id);
        if (!c) { toast('找不到这个角色'); return; }
        var cs = cdata();
        if (!Array.isArray(c.history)) c.history = [];
        var txt = '我想请你和我一起开一间情侣空间，就我们两个人。你愿意吗？';
        var content = '[' + meName() + '的消息：' + txt + ']';
        var msg = {
            id: 'msg_' + Date.now(),
            role: 'user',
            content: content,
            parts: [{ type: 'text', text: content }],
            timestamp: Date.now(),
            coupleInvite: true,
            coupleCharId: id,
            coupleStatus: 'pending'
        };
        var oldInv = cs.invite && typeof cs.invite === 'object' ? cs.invite : null;
        c.history.push(msg);
        if (oldInv && oldInv.status === 'pending' && oldInv.msgId && oldInv.charId && oldInv.charId !== id) {
            var oc = charById(oldInv.charId);
            if (oc && Array.isArray(oc.history)) {
                oc.history.forEach(function (m) { if (m && m.id === oldInv.msgId && m.coupleStatus === 'pending') m.coupleStatus = 'declined'; });
            }
        }
        cs.invite = { charId: id, at: Date.now(), status: 'pending', msgId: msg.id };
        inviteMode = '';
        inviteSel = id;
        persist();
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
        toast('邀请已经发过去了');
        renderInvite();
        setTimeout(function () {
            close();
            try { window.currentChatId = id; window.currentChatType = 'private'; } catch (e) { /* ignore */ }
            try {
                if (typeof window.updateCustomBubbleStyle === 'function') {
                    window.updateCustomBubbleStyle(id, c.customBubbleCss, c.useCustomBubbleCss);
                }
            } catch (e) { /* ignore */ }
            if (!document.getElementById('message-area') && typeof window.injectChatRoomHtml === 'function') {
                try { window.injectChatRoomHtml(); } catch (e) { /* ignore */ }
            }
            if (typeof window.openChatRoom === 'function') window.openChatRoom(id, 'private');
            setTimeout(function () { try { if (window.CoupleInviteCard) window.CoupleInviteCard.paint(); } catch (e) { /* ignore */ } }, 90);
            setTimeout(function () { try { if (window.CoupleInviteCard) window.CoupleInviteCard.paint(); } catch (e) { /* ignore */ } }, 420);
        }, 340);
    }

    /* 提示词注入：只有「这位角色手上有未处理的邀请」时才出现 */
    function buildPromptSection(chatType, chat) {
        if (chatType !== 'private' || !chat) return '';
        var inv = inviteOf();
        if (!inv || inv.status !== 'pending' || inv.charId !== chat.id) return '';
        return '\n\n【情侣空间邀请 · 要你自己拿主意】\n' +
            '刚才对方在聊天里邀请你一起开「情侣空间」——这是只有彼此确定了关系的人才会开的。\n' +
            '答不答应由你自己判断，不要因为是对方提出来的就顺着应下。按这几点想：\n' +
            '1. 你是谁、什么性子、处在什么世界观和关系里（人设里有没有恋人、对亲密关系是什么态度）；\n' +
            '2. 你们之前聊到哪儿了，熟到什么程度，有没有过暧昧、表白、越界的话；\n' +
            '3. 如果你本来就不是会答应的人，就直接拒绝，别写得让人看不出是拒绝。\n' +
            '输出：先用你平时的口气回应这句邀请，1~3 句，别写成告白小作文。然后在最后单独一行输出 ' +
            '<couple-accept>（愿意）或 <couple-decline>（不愿意），两个只出一个，这一行不要写别的内容。';
    }

    /* 回复解析：拿到标签就把绑定定下来，并把标签从正文里摘掉 */
    function onReply(text, chat, chatType) {
        if (!text || chatType !== 'private' || !chat) return text;
        var cs = cdata();
        var inv = cs.invite;
        if (!inv || inv.status !== 'pending' || inv.charId !== chat.id) return text;
        var yes = /<couple-accept\s*\/?>/i.test(text);
        var no = /<couple-decline\s*\/?>/i.test(text);
        if (!yes && !no) return text;
        var clean = String(text).replace(/<\/?couple-(?:accept|decline)\s*\/?>/gi, '')
            .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        if (yes && !no) {
            inv.status = 'accepted';
            inv.doneAt = Date.now();
            cs.charId = chat.id;
            cs.since = dayKey();
            if (Array.isArray(chat.history)) chat.history.forEach(function (m) { if (m && m.id === inv.msgId) m.coupleStatus = 'accepted'; });
            persist();
            try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
            if (state.root && state.root.classList.contains('in')) {
                state.root.classList.remove('cps-gate');
                hideInvite();
                renderBound();
            } else {
                setTimeout(function () {
                    try {
                        var rt = document.getElementById(ROOT_ID);
                        if (!rt || !rt.classList.contains('in')) open();
                    } catch (e) { /* ignore */ }
                }, 900);
            }
            toast('「' + (nameOf(chat) || 'TA') + '」答应了，情侣空间绑定好了');
        } else if (no && !yes) {
            inv.status = 'declined';
            inv.doneAt = Date.now();
            if (Array.isArray(chat.history)) chat.history.forEach(function (m) { if (m && m.id === inv.msgId) m.coupleStatus = 'declined'; });
            persist();
            if (state.root && state.root.classList.contains('in') && state.root.classList.contains('cps-gate')) renderInvite();
            toast((nameOf(chat) || 'TA') + ' 拒绝了邀请');
        }
        try { if (window.CoupleInviteCard) window.CoupleInviteCard.paint(); } catch (e) { /* ignore */ }
        return clean;
    }

    /* ---------------- 对外 ---------------- */
    window.CoupleSpace = {
        open: open,
        close: close,
        refresh: function () {
            var rt = document.getElementById(ROOT_ID);
            if (!rt) return;
            state.root = rt;
            if (!String(store().charId || '')) { rt.classList.add('cps-gate'); renderInvite(); }
            else { rt.classList.remove('cps-gate'); renderBound(); }
        },
        bindChar: function (charId) {
            var cs = cdata();
            cs.charId = String(charId || '');
            if (cs.charId && !cs.since) cs.since = dayKey();
            persist();
            var rt0 = document.getElementById(ROOT_ID);
            if (rt0) { rt0.classList.remove('cps-gate'); hideInvite(); renderBound(); }
        },
        buildPromptSection: buildPromptSection,
        onReply: onReply,
        sendInvite: sendInvite,
        hasInvitePending: function () { var i = inviteOf(); return !!(i && i.status === 'pending'); },
        inviteStyles: INVITE_STYLES.slice(),
        getInviteStyle: inviteStyle,
        setInviteStyle: function (style) {
            if (INVITE_STYLES.indexOf(style) < 0) return inviteStyle();
            cdata().inviteStyle = style;
            persist();
            var wrap = state.root && state.root.querySelector('[data-invite]');
            if (wrap && wrap.classList.contains('on')) renderInvite();
            return style;
        },
        version: VERSION
    };
})();