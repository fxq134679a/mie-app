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
    var VERSION = '2027.01.01-coupon-gift1';
    var state = { root: null, diy: null, dayKey: '', visBound: false, coverCid: '' };
    var dayTimer = null;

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
        arrow: svg('<path d="M9 5l7 7-7 7"/>'),
        heart: svg('<path d="M12 20s-7-4.4-7-9.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 7 3.6C19 15.6 12 20 12 20z"/>'),
        ticket: svg('<path d="M3.5 8.5a2 2 0 0 0 0 7v3h17v-3a2 2 0 0 1 0-7v-3h-17z"/><path d="M9.5 6.5v11" stroke-dasharray="1.8 2.4"/>'),
        quiz: svg('<path d="M4.2 6.4A2.4 2.4 0 0 1 6.6 4h6a2.4 2.4 0 0 1 2.4 2.4v4.2a2.4 2.4 0 0 1-2.4 2.4H9.3L5.6 15.2v-2.2h-.2a2.4 2.4 0 0 1-1.2-2.4z"/><path d="M8.7 7.3a1.6 1.6 0 1 1 2.5 1.4c-.7.4-1 .8-1 1.4"/><circle cx="10.15" cy="11.7" r=".45" fill="currentColor" stroke="none"/><path d="M15.6 9.6h1.8a2.6 2.6 0 0 1 2.6 2.6v3.4a2.6 2.6 0 0 1-2.6 2.6h-.5v1.6l-2.2-1.6"/>'),
        mood: svg('<circle cx="12" cy="12" r="8.2"/><circle cx="9" cy="10" r=".8" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r=".8" fill="currentColor" stroke="none"/><path d="M8.6 14.3a4 4 0 0 0 6.8 0"/>'),
        wish: svg('<rect x="5" y="4.5" width="14" height="16" rx="2.4"/><path d="M9 3.5h6v2.8H9z"/><path d="M8.5 10.5h.01M11.5 10.5h4M8.5 14h.01M11.5 14h4"/>'),
        anniv: svg('<rect x="3.8" y="5.5" width="16.4" height="14.5" rx="2.6"/><path d="M7.8 3.5v4M16.2 3.5v4M3.8 9.8h16.4"/><path d="M12 17.1s-3.1-1.9-3.1-4a1.9 1.9 0 0 1 3.1-1.4 1.9 1.9 0 0 1 3.1 1.4c0 2.1-3.1 4-3.1 4z"/>'),
        star: svg('<path d="M12 3.5l2.5 5.4 5.9.7-4.4 4 1.2 5.8-5.2-3-5.2 3 1.2-5.8-4.4-4 5.9-.7z"/>'),
        book: svg('<path d="M5 5.2A1.7 1.7 0 0 1 6.7 3.5H9v16H6.7A1.7 1.7 0 0 1 5 17.8zM9 4.5h4v15H9zM13 5h4.3v14H13z"/><path d="M6.5 7.5h1M6.5 10.5h1M14.5 7.5h1.5M14.5 10.5h1.5"/>'),
        history: svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 8.8"/><path d="M4.3 4.6v4.3h4.3M12 8v4.4l2.9 1.7"/>'),
        route: svg('<circle cx="5.5" cy="18" r="2.1"/><circle cx="18.5" cy="6" r="2.1"/><path d="M7.6 18h3.2a3 3 0 0 0 0-6h2.4a3 3 0 0 0 0-6"/>'),
        pin: svg('<path d="M12 20.2s6-5.5 6-10.1A6 6 0 1 0 6 10.1c0 4.6 6 10.1 6 10.1z"/><circle cx="12" cy="10" r="2"/>'),
        unlock: svg('<rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/><path d="M8 10.5V7.6a4 4 0 0 1 7.6-1.7"/><circle cx="12" cy="15.5" r="1"/>'),
        device: svg('<rect x="6.5" y="2.8" width="11" height="18.4" rx="2.4"/><path d="M10.5 18.5h3"/>'),
        plus: svg('<path d="M12 5v14M5 12h14"/>'),
        check: svg('<path d="M5 12.5l4.2 4.2L19 6.8"/>'),
        gear: svg('<circle cx="12" cy="12" r="3.1"/><path d="M19.2 14.6a1.6 1.6 0 0 0 .32 1.77l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.6 1.6 0 0 0-1.77-.32 1.6 1.6 0 0 0-.97 1.47V21a2 2 0 1 1-4 0v-.09a1.6 1.6 0 0 0-1.04-1.46 1.6 1.6 0 0 0-1.77.32l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.6 1.6 0 0 0 .32-1.77 1.6 1.6 0 0 0-1.47-.97H3a2 2 0 1 1 0-4h.09a1.6 1.6 0 0 0 1.46-1.04 1.6 1.6 0 0 0-.32-1.77l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.6 1.6 0 0 0 1.77.32h.01A1.6 1.6 0 0 0 9.8 3.09V3a2 2 0 1 1 4 0v.09a1.6 1.6 0 0 0 .97 1.47 1.6 1.6 0 0 0 1.77-.32l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.6 1.6 0 0 0-.32 1.77v.01a1.6 1.6 0 0 0 1.47.97H21a2 2 0 1 1 0 4h-.09a1.6 1.6 0 0 0-1.47.97z"/>'),
        userPlus: svg('<circle cx="9.2" cy="8" r="3.3"/><path d="M3.2 19.2c.5-3.1 2.8-5 6-5 1.3 0 2.5.3 3.5.9"/><path d="M18.5 9.2v6M15.5 12.2h6"/>'),
        unlink: svg('<path d="M10 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7L11.4 6.4"/><path d="M14 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.2-1.2"/>'),
        image: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="8.5" cy="9.5" r="1.4"/><path d="M4.5 17l5-5 4 4 2-2 4 4"/>'),
        phone: svg('<path d="M5.2 4.2h3l1.4 3.5-1.8 1.3a11.5 11.5 0 0 0 5.2 5.2l1.3-1.8 3.5 1.4v3a1.6 1.6 0 0 1-1.8 1.6C9.2 17.8 6.2 14.8 4.5 6A1.6 1.6 0 0 1 5.2 4.2z"/>'),
        chat: svg('<path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v5A2.5 2.5 0 0 1 16.5 14H11l-4 3v-3H7.5A2.5 2.5 0 0 1 5 11.5z"/><path d="M9 8h6M9 10.6h4"/>'),
        list: svg('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4.5" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1" fill="currentColor" stroke="none"/>')
    };

    /* ---------------- 数据 ---------------- */
    function rawChars() {
        try { return Array.isArray(db.characters) ? db.characters : []; } catch (e) { return []; }
    }
    /* 情侣空间只认大号角色：带 altOf 的小号/分身一律排除，也用来把旧引用归回大号 */
    function mainIdOf(id) {
        if (!id) return '';
        var all = rawChars(), hit = null, i;
        for (i = 0; i < all.length; i++) if (all[i] && all[i].id === id) { hit = all[i]; break; }
        if (!hit) return '';
        if (!hit.altOf) return hit.id;
        for (i = 0; i < all.length; i++) {
            if (all[i] && all[i].id === hit.altOf && !all[i].altOf) return all[i].id;
        }
        return '';
    }
    function listChars() {
        var seen = {};
        return rawChars().filter(function (c) {
            if (!c || !c.id || c.altOf || seen[c.id]) return false;
            seen[c.id] = true;
            return true;
        });
    }
    function normalizeMainRefs(cs) {
        if (!cs) return;
        var spaces = cs.spaces;
        if (spaces && typeof spaces === 'object' && !Array.isArray(spaces)) {
            Object.keys(spaces).forEach(function (k) {
                var mid = mainIdOf(k);
                if (!mid || mid === k) return;
                if (!spaces[mid]) {
                    spaces[mid] = spaces[k];
                    if (spaces[mid] && typeof spaces[mid] === 'object') spaces[mid].charId = mid;
                }
                delete spaces[k];
                if (cs.charId === k) cs.charId = mid;
            });
        }
        if (cs.charId) { var cm = mainIdOf(cs.charId); if (cm) cs.charId = cm; }
        if (cs.invite && cs.invite.charId) { var im = mainIdOf(cs.invite.charId); if (im) cs.invite.charId = im; }
    }
    function ensureSpaces(cs) {
        if (!cs.spaces || typeof cs.spaces !== 'object' || Array.isArray(cs.spaces)) cs.spaces = {};
        var initialSince = cs.since || inviteSinceKey(cs);
        if (cs.charId && !cs.spaces[cs.charId]) {
            cs.spaces[cs.charId] = {
                charId: cs.charId,
                since: initialSince,
                coupons: Array.isArray(cs.coupons) ? cs.coupons : null,
                couponDemoV2: !!cs.couponDemoV2,
                couponPresets: Array.isArray(cs.couponPresets) ? cs.couponPresets : null,
                anniversaries: Array.isArray(cs.anniversaries) ? cs.anniversaries : null
            };
            if (!cs.since) cs.since = initialSince;
        } else if (cs.charId && cs.spaces[cs.charId]) {
            var sp = cs.spaces[cs.charId];
            if (!Array.isArray(cs.coupons) && Array.isArray(sp.coupons)) cs.coupons = sp.coupons;
            if (!Array.isArray(cs.couponPresets) && Array.isArray(sp.couponPresets)) cs.couponPresets = sp.couponPresets;
            if (!Array.isArray(cs.anniversaries) && Array.isArray(sp.anniversaries)) cs.anniversaries = sp.anniversaries;
            if (!cs.since && sp.since) cs.since = sp.since;
            if (!sp.since) { sp.since = cs.since || initialSince; cs.since = sp.since; }
            if (!sp.charId) sp.charId = cs.charId;
        }
        return cs.spaces;
    }
    function syncActive(cs) {
        var spaces = ensureSpaces(cs);
        if (!cs.charId) return spaces;
        var prev = spaces[cs.charId] || {};
        var since = cs.since || prev.since || inviteSinceKey(cs);
        spaces[cs.charId] = {
            charId: cs.charId,
            since: since,
            coupons: Array.isArray(cs.coupons) ? cs.coupons : null,
            couponDemoV2: !!cs.couponDemoV2,
            couponPresets: Array.isArray(cs.couponPresets) ? cs.couponPresets : null,
            anniversaries: Array.isArray(cs.anniversaries) ? cs.anniversaries : null
        };
        cs.since = since;
        return spaces;
    }
    function cdata() {
        try {
            if (!db.coupleSpace || typeof db.coupleSpace !== 'object') {
                db.coupleSpace = { charId: '', since: '', invite: null, inviteStyle: 'pulse', spaces: {} };
            }
            var cs = db.coupleSpace;
            if (typeof cs.charId !== 'string') cs.charId = '';
            if (typeof cs.since !== 'string') cs.since = '';
            if (!cs.invite || typeof cs.invite !== 'object') cs.invite = null;
            if (cs.coupons === undefined) cs.coupons = null;
            if (typeof cs.couponDemoV2 !== 'boolean') cs.couponDemoV2 = !!cs.couponDemoV2;
            if (cs.couponPresets === undefined) cs.couponPresets = null;
            if (cs.anniversaries === undefined) cs.anniversaries = null;
            if (typeof cs.tripGapHours !== 'number' || !isFinite(cs.tripGapHours) || cs.tripGapHours <= 0) cs.tripGapHours = 2;
            if (cs.tripGapMode !== 'ask' && cs.tripGapMode !== 'auto') cs.tripGapMode = 'auto';
            if (!cs.tripCache || typeof cs.tripCache !== 'object' || Array.isArray(cs.tripCache)) cs.tripCache = {};
            normalizeMainRefs(cs);
            ensureSpaces(cs);
            return cs;
        } catch (e) { return { charId: '', since: '', invite: null, spaces: {} }; }
    }
    function store() { return cdata(); }
    function persist() {
        try {
            var cs = cdata();
            syncActive(cs);
            if (typeof saveData === 'function') saveData();
        } catch (e) { /* ignore */ }
    }
    function listBound() {
        var cs = cdata();
        var spaces = cs.spaces || {};
        return listChars().filter(function (c) { return c && c.id && spaces[c.id]; });
    }
    function loadSpaceToActive(cs, id) {
        var sp = cs.spaces && cs.spaces[id];
        if (!sp) return false;
        cs.charId = id;
        cs.since = sp.since || dayKey();
        cs.coupons = Array.isArray(sp.coupons) ? sp.coupons : null;
        cs.couponDemoV2 = !!sp.couponDemoV2;
        cs.couponPresets = Array.isArray(sp.couponPresets) ? sp.couponPresets : null;
        cs.anniversaries = Array.isArray(sp.anniversaries) ? sp.anniversaries : null;
        sp.since = cs.since;
        return true;
    }
    function switchSpace(id) {
        var cs = cdata();
        id = mainIdOf(id);
        if (!id || !cs.spaces || !cs.spaces[id] || !charById(id)) return false;
        syncActive(cs);
        if (!loadSpaceToActive(cs, id)) return false;
        pageTab = 'coupons';
        syncActive(cs);
        persist();
        closeModal();
        hideInvite();
        closeSub(true);
        var root = state.root || document.getElementById(ROOT_ID);
        if (root) {
            state.root = root;
            root.classList.remove('cps-gate');
            renderBound();
            var sc = root.querySelector('[data-scroll]');
            if (sc) sc.scrollTop = 0;
        }
        try { if (window.CoupleInviteCard) window.CoupleInviteCard.paint(); } catch (e) { /* ignore */ }
        try { if (window.CoupleCouponCard) window.CoupleCouponCard.paint(); } catch (e) { /* ignore */ }
        return true;
    }
    function charById(id) {
        var mid = mainIdOf(id);
        if (!mid) return null;
        var all = rawChars();
        for (var i = 0; i < all.length; i++) if (all[i] && all[i].id === mid && !all[i].altOf) return all[i];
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
    function inviteSinceKey(cs) {
        if (cs && cs.invite && cs.invite.doneAt) {
            var d = new Date(cs.invite.doneAt);
            if (!isNaN(d.getTime())) return dayKey(d);
        }
        return dayKey();
    }
    function sinceText(raw) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw || '').trim());
        return m ? m[1] + '.' + m[2] + '.' + m[3] : '';
    }
    /* 从开通情侣空间当天算第 1 天；用 UTC 日期避免夏令时导致少一天 */
    function daysCount() {
        var raw = store().since || '';
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw).trim());
        if (!m) return 1;
        var base = Date.UTC(+m[1], +m[2] - 1, +m[3]);
        var now = new Date();
        var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
        var d = Math.floor((today - base) / 86400000) + 1;
        return d > 0 ? d : 1;
    }
    function refreshDays() {
        var root = state.root || document.getElementById(ROOT_ID);
        if (!root || !root.classList.contains('in') || root.classList.contains('cps-gate')) return;
        var cs = store();
        if (!cs.charId || !charById(cs.charId)) return;
        var sc = root.querySelector('[data-scroll]');
        var top = sc ? sc.scrollTop : 0;
        renderBound();
        if (sc) sc.scrollTop = top;
    }
    function scheduleDayRefresh() {
        clearTimeout(dayTimer);
        var now = new Date();
        var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
        var wait = Math.max(1000, next.getTime() - now.getTime());
        dayTimer = setTimeout(function () {
            if (state.dayKey && state.dayKey !== dayKey()) refreshDays();
            scheduleDayRefresh();
        }, wait);
    }
    function ensureDayWatch() {
        scheduleDayRefresh();
        if (state.visBound) return;
        state.visBound = true;
        try {
            document.addEventListener('visibilitychange', function () {
                if (document.visibilityState === 'visible' && state.dayKey && state.dayKey !== dayKey()) refreshDays();
            });
            window.addEventListener('focus', function () {
                if (state.dayKey && state.dayKey !== dayKey()) refreshDays();
            });
        } catch (e) { /* ignore */ }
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
            '</div>' +
            '<nav class="cps-tabbar" data-tabbar aria-label="情侣空间导航">' +
            '<button class="cps-tabbar-btn" data-act="bottom-tab" data-tab="home"><span class="cps-tabbar-ico">' + IC.star + '</span><span>首页</span></button>' +
            '<span class="cps-tabbar-gap" aria-hidden="true"></span>' +
            '<button class="cps-tabbar-btn" data-act="bottom-tab" data-tab="trips"><span class="cps-tabbar-ico">' + IC.route + '</span><span>行程</span></button>' +
            '<button class="cps-tabbar-btn" data-act="bottom-tab" data-tab="settings"><span class="cps-tabbar-ico">' + IC.gear + '</span><span>设置</span></button>' +
            '</nav>' +
            '<div class="cps-sub" data-sub></div>' +
            '<div class="cps-modalwrap" data-cps-modal></div>';
        document.body.appendChild(root);
        state.root = root;
        root.addEventListener('click', onTap);
        root.addEventListener('pointerdown', onRootPressDown);
        root.addEventListener('pointermove', onRootPressMove);
        root.addEventListener('pointerup', onRootPressUp);
        root.addEventListener('pointercancel', onRootPressUp);
        root.addEventListener('contextmenu', onRootContext);
        root.addEventListener('input', onRootInput);
        root.addEventListener('change', onRootChange);
        return root;
    }

    function onRootInput(e) {
        var t = e.target;
        if (!t || !state.diy) return;
        var f = t.getAttribute && t.getAttribute('data-diy-field');
        if (f === 'title') {
            state.diy.title = String(t.value || '');
            updateDiyPreview();
        }
        if (f === 'customDays') {
            state.diy.customDays = String(t.value || '').slice(0, 4);
            var n = parseInt(state.diy.customDays, 10);
            if (n > 0) state.diy.validDays = Math.min(3650, n);
            updateDiyPreview();
        }
    }
    function onRootChange(e) {
        var t = e.target;
        if (t && t.matches && t.matches('[data-diy-file]') && t.files && t.files[0] && state.diy) {
            var file = t.files[0];
            compressImage(file, 900, function (data) {
                if (!state.diy) return;
                state.diy.image = data;
                renderDiy();
            });
            return;
        }
        if (t && t.matches && t.matches('[data-coupon-file]') && t.files && t.files[0] && state.coverCid) {
            var cf = t.files[0], cid = state.coverCid;
            compressImage(cf, 900, function (data) {
                var cp = couponById(cid);
                if (!cp) return;
                cp.image = data;
                cp.defaultFace = false;
                persist();
                renderPanel();
                toast('封面已更新');
                try { if (window.CoupleCouponCard) window.CoupleCouponCard.paint(); } catch (err) { /* ignore */ }
            });
        }
    }

    var pressTimer = 0, pressCard = null, pressX = 0, pressY = 0, pressFired = false;
    var suppressClickUntil = 0;
    function clearPressTimer() {
        if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
    }
    function onRootPressDown(e) {
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('[data-act]')) return;
        var card = t.closest('.cps-coupon[data-cid]');
        if (!card) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        clearPressTimer();
        pressCard = card;
        pressX = e.clientX || 0;
        pressY = e.clientY || 0;
        pressFired = false;
        pressTimer = setTimeout(function () {
            pressTimer = 0;
            pressFired = true;
            suppressClickUntil = Date.now() + 500;
            if (pressCard) {
                try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { /* ignore */ }
                openCouponSettings(pressCard.getAttribute('data-cid') || '');
            }
        }, 520);
    }
    function onRootPressMove(e) {
        if (!pressCard) return;
        var dx = (e.clientX || 0) - pressX, dy = (e.clientY || 0) - pressY;
        if (dx * dx + dy * dy > 144) { clearPressTimer(); pressCard = null; }
    }
    function onRootPressUp() {
        clearPressTimer();
        pressCard = null;
    }
    function onRootContext(e) {
        var t = e.target;
        if (t && t.closest && t.closest('.cps-coupon[data-cid]')) e.preventDefault();
    }

    /* ---------------- 首页：软白洞洞板 + 拍立得 + 纪念日 + 手账风分栏 ---------------- */
    var pageTab = 'coupons';
    var subMode = '';
    var DOCK_SLOTS = [
        { k: 'coupons', t: '兑换券', ico: IC.ticket },
        null,
        null,
        null,
        { k: 'anniv', t: '纪念日', ico: IC.anniv }
    ];

    function nextMilestone(day) {
        if (day <= 0) return { days: 100, left: 100 };
        var base = Math.ceil(day / 100) * 100;
        if (base === day) base += 100;
        return { days: base, left: base - day };
    }

    /* ---------------- 纪念日清单 ---------------- */
    function annivParse(raw) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw || '').trim());
        if (!m) return null;
        var y = +m[1], mo = +m[2] - 1, d = +m[3];
        var ts = Date.UTC(y, mo, d);
        var chk = new Date(ts);
        if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== mo || chk.getUTCDate() !== d) return null;
        return { y: y, m: mo, d: d, ts: ts };
    }
    function annivTodayUtc() {
        var now = new Date();
        return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    }
    function annivInfo(item) {
        var p = annivParse(item && item.date);
        if (!p) return null;
        var today = annivTodayUtc();
        var now = new Date();
        var repeat = item.repeat !== false;
        var targetTs, days, passed = false, targetYear = p.y;
        if (repeat) {
            targetYear = now.getFullYear();
            targetTs = Date.UTC(targetYear, p.m, p.d);
            if (targetTs < today) { targetYear += 1; targetTs = Date.UTC(targetYear, p.m, p.d); }
            days = Math.round((targetTs - today) / 86400000);
        } else {
            var diff = Math.round((p.ts - today) / 86400000);
            if (diff >= 0) { days = diff; targetTs = p.ts; }
            else { passed = true; days = -diff; targetTs = p.ts; }
        }
        return {
            y: p.y, m: p.m, d: p.d, repeat: repeat,
            passed: passed, days: days, isToday: !passed && days === 0,
            targetYear: targetYear, targetTs: targetTs
        };
    }
    function annivYmd(ts) {
        var dt = new Date(ts);
        return dt.getUTCFullYear() + '.' + pad2(dt.getUTCMonth() + 1) + '.' + pad2(dt.getUTCDate());
    }
    function annivFmtNum(n) {
        return String(Math.max(0, n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    function annivRecordStats(c) {
        var calls = 0, msgs = 0;
        if (c) {
            if (Array.isArray(c.callHistory)) {
                c.callHistory.forEach(function (r) { if (r && typeof r === 'object') calls++; });
            }
            if (Array.isArray(c.history)) {
                c.history.forEach(function (m) {
                    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return;
                    if (m.callRecordId) return;
                    var text = String(m.content == null ? '' : m.content).trim();
                    if (!text && Array.isArray(m.parts)) {
                        text = m.parts.map(function (p) {
                            return p && p.type === 'text' ? String(p.text || '') : '';
                        }).join('').trim();
                    }
                    if (!text) return;
                    if (/^\[(?:视频通话记录|语音通话记录)[：:]/.test(text)) return;
                    msgs++;
                });
            }
        }
        return { calls: calls, msgs: msgs };
    }
    function annivPanelHtml(cs, c) {
        var day = daysCount();
        var nx = nextMilestone(day);
        var since = sinceText(cs.since);
        var rec = annivRecordStats(c);
        var list = Array.isArray(cs.anniversaries) ? cs.anniversaries : [];
        var rows = list.map(function (it) {
            var info = annivInfo(it);
            return info ? { it: it, info: info } : null;
        }).filter(Boolean).sort(function (a, b) {
            if (a.info.passed !== b.info.passed) return a.info.passed ? 1 : -1;
            return a.info.days - b.info.days;
        });
        var rowsHtml = rows.length ? rows.map(function (r) {
            var it = r.it, info = r.info;
            var sub;
            if (info.repeat) sub = '每年 ' + (info.m + 1) + '月' + info.d + '日 · 下次 ' + annivYmd(info.targetTs);
            else if (info.passed) sub = info.y + '.' + pad2(info.m + 1) + '.' + pad2(info.d) + ' · 已经 ' + info.days + ' 天';
            else sub = info.y + '.' + pad2(info.m + 1) + '.' + pad2(info.d);
            var when = info.isToday
                ? '<b>今天</b><i>纪念日</i>'
                : '<b>' + info.days + '</b><i>' + (info.passed ? '天前' : '天后') + '</i>';
            return '<button class="cps-anniv-row" data-act="anniv-edit" data-id="' + esc(it.id || '') + '">' +
                '<span class="cps-anniv-date"><i>' + (info.m + 1) + '月</i><b>' + pad2(info.d) + '</b></span>' +
                '<span class="cps-anniv-main"><b>' + esc(it.title || '纪念日') + '</b><span>' + esc(sub) + '</span></span>' +
                '<span class="cps-anniv-when' + (info.isToday ? ' is-today' : '') + (info.passed ? ' is-past' : '') + '">' + when + '</span>' +
                '<span class="cps-anniv-go" aria-hidden="true">' + IC.arrow + '</span>' +
                '</button>';
        }).join('') : '<div class="cps-anniv-empty">还没有纪念日</div>';

        return '<div class="cps-sec-head"><h2>纪念日</h2></div>' +
            '<div class="cps-pcard cps-anniv-hero">' +
            '<span class="cps-pcard-ico pink">' + IC.anniv + '</span>' +
            '<span class="cps-pcard-tx"><b>在一起</b><span>' + esc(since ? since + ' 起' : '从今天开始') + '</span></span>' +
            '<span class="cps-anniv-days"><b>' + day + '</b> 天</span></div>' +
            '<div class="cps-pcard cps-anniv-next">' +
            '<span class="cps-pcard-ico lav">' + IC.star + '</span>' +
            '<span class="cps-pcard-tx"><b>' + nx.days + ' 天纪念日</b><span>还有 ' + nx.left + ' 天</span></span></div>' +
            '<div class="cps-anniv-stats">' +
            '<div class="cps-anniv-stat" data-stat="calls">' +
            '<span class="cps-anniv-stat-ico">' + IC.phone + '</span>' +
            '<span class="cps-anniv-stat-tx"><i>打过电话</i><b>' + annivFmtNum(rec.calls) + '<em> 次</em></b></span>' +
            '</div>' +
            '<div class="cps-anniv-stat" data-stat="messages">' +
            '<span class="cps-anniv-stat-ico">' + IC.chat + '</span>' +
            '<span class="cps-anniv-stat-tx"><i>说过的话</i><b>' + annivFmtNum(rec.msgs) + '<em> 句</em></b></span>' +
            '</div>' +
            '</div>' +
            '<div class="cps-sec-head cps-anniv-head"><h2>我们的纪念日</h2>' +
            '<button class="cps-anniv-plus" data-act="anniv-add" aria-label="添加纪念日">' + IC.plus + '</button></div>' +
            '<div class="cps-anniv-list">' + rowsHtml + '</div>';
    }

    function couponPanelHtml(c, cs) {
        ensureCoupons(cs, c);
        var list = Array.isArray(cs.coupons) ? cs.coupons : [];
        var countIn = list.filter(function (x) { return x.from === 'ta' && (x.status === 'accepted' || x.status === 'unused'); }).length;
        var countOut = list.filter(function (x) { return x.from === 'me'; }).length;
        var countUsed = list.filter(function (x) { return x.status === 'used' || x.status === 'done'; }).length;
        var arr = list.filter(function (x) {
            if (couponTab === 'in') return x.from === 'ta' && (x.status === 'accepted' || x.status === 'unused');
            if (couponTab === 'out') return x.from === 'me';
            return x.status === 'used' || x.status === 'done';
        }).sort(function (a, b) { return (b.usedAt || b.createdAt || 0) - (a.usedAt || a.createdAt || 0); });
        list.forEach(function (x, i) { if (x && !x.no) x.no = i + 1; });

        var tabs = [
            { k: 'in', t: '收到的', n: countIn },
            { k: 'out', t: '送出的', n: countOut },
            { k: 'used', t: '已兑现', n: countUsed }
        ].map(function (t) {
            return '<button class="cps-tab' + (couponTab === t.k ? ' on' : '') + '" data-act="coupon-tab" data-tab="' + t.k + '">' +
                '<span>' + t.t + '</span><i>' + t.n + '</i></button>';
        }).join('');

        var cards = arr.map(function (cp) {
            return '<div class="cps-coupon cps-coupon-photo' + (cp.status === 'used' || cp.status === 'done' ? ' is-used' : '') + '" data-cid="' + esc(cp.id) + '">' +
                couponFace(cp, { ctx: couponTab === 'in' ? 'in' : (couponTab === 'out' ? 'out' : '') }) +
                '</div>';
        }).join('');
        var emptyText = couponTab === 'in' ? '还没有可兑现的券' : (couponTab === 'out' ? '还没有送出的券' : '还没有兑现过的券');
        var body = cards || ('<div class="cps-cp-empty">' + emptyText + '</div>');

        return '<div class="cps-inline-cps">' +
            '<input type="file" accept="image/*" class="cps-file" data-coupon-file>' +
            '<div class="cps-inline-bar">' +
            '<div class="cps-tabs" role="tablist">' + tabs + '</div>' +
            '<button class="cps-inline-diy" data-act="coupon-diy" aria-label="做一张券">' + IC.plus + '</button>' +
            '</div>' +
            '<div class="cps-coupon-list cps-list-' + esc(couponTab) + '">' + body + '</div>' +
            '</div>';
    }

    function panelHtml(c, cs) {
        if (pageTab === 'anniv') return annivPanelHtml(cs, c);
        return couponPanelHtml(c, cs);
    }

    function syncChrome() {
        var root = state.root;
        if (!root) return;
        Array.prototype.forEach.call(root.querySelectorAll('.cps-dock-tab'), function (b) {
            var on = b.getAttribute('data-tab') === pageTab;
            b.classList.toggle('on', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        var map = { home: pageTab === 'coupons' && subMode !== 'settings' && subMode !== 'trips', trips: subMode === 'trips', settings: subMode === 'settings' };
        Array.prototype.forEach.call(root.querySelectorAll('.cps-tabbar-btn'), function (b) {
            b.classList.toggle('on', !!map[b.getAttribute('data-tab')]);
        });
    }
    function renderPanel() {
        var panel = state.root && state.root.querySelector('[data-panel]');
        var c = findChar();
        if (!panel || !c) return;
        var cs = store();
        panel.innerHTML = panelHtml(c, cs);
        syncChrome();
    }

    function renderBound() {
        var box = state.root && state.root.querySelector('[data-bind]');
        if (!box) return;
        var c = findChar();
        if (!c) { box.innerHTML = ''; return; }
        var cs = store();
        ensureCoupons(cs, c);
        var myFace = (c && c.myAvatar) || (persona() && persona().avatar) || '';
        var day = daysCount();
        var dock = DOCK_SLOTS.map(function (t) {
            if (!t) return '<span class="cps-dock-gap" aria-hidden="true"></span>';
            return '<button class="cps-dock-tab' + (pageTab === t.k ? ' on' : '') + '" role="tab" aria-selected="' + (pageTab === t.k ? 'true' : 'false') + '" data-act="page-tab" data-tab="' + t.k + '">' +
                '<span class="cps-dock-ico">' + t.ico + '</span><span class="cps-dock-tx">' + t.t + '</span></button>';
        }).join('');
        box.innerHTML =
            '<div class="cps-bind-inner">' +
            '<section class="cps-board" aria-label="情侣空间">' +
            '<div class="cps-polaroid">' +
            '<svg class="cps-clip" viewBox="0 0 24 46" aria-hidden="true"><path d="M15.5 10v22a5 5 0 0 1-10 0V9a3.6 3.6 0 0 1 7.2 0v22a2 2 0 0 1-4 0V12" fill="none" stroke="#8e8c95" stroke-width="1.9" stroke-linecap="round"/></svg>' +
            '<div class="cps-faces">' +
            '<div class="cps-face me">' + (myFace ? '<img src="' + esc(myFace) + '" alt="">' : '<span class="ph">' + esc(meName().slice(0, 1) || '我') + '</span>') + '</div>' +
            '<div class="cps-face ta">' + avHtml(c) + '</div>' +
            '</div>' +
            '<div class="cps-youme">You &amp; Me.</div>' +
            '</div>' +
            '<div class="cps-cal cps-cal-d' + String(day).length + '">' +
            '<span class="cps-cal-pin" aria-hidden="true"></span>' +
            '<span class="cps-cal-en">在一起</span>' +
            '<span class="cps-cal-line"><span class="cps-cal-pre">第</span><b class="cps-cal-num">' + day + '</b><span class="cps-cal-unit">天</span></span>' +
            '<span class="cps-cal-sub">' + esc(sinceText(cs.since) || '从今天开始') + '</span>' +
            '</div>' +
            '</section>' +
            '<div class="cps-dock" role="tablist">' + dock + '</div>' +
            '<div class="cps-panel" data-panel>' + panelHtml(c, cs) + '</div>' +
            '</div>';
        state.root.dataset.charName = nameOf(c) || '';
        state.root.dataset.since = cs.since || '';
        state.dayKey = dayKey();
        state.root.dataset.days = String(day);
        ensureDayWatch();
        syncChrome();
    }
    /* ============================================================
       情侣券：图片封面 + 手写券名（无券面样式）+ DIY + 聊天 H5 券卡
       ============================================================ */
    var couponTab = 'in';
    var COUPON_MAX_PRESETS = 12;
    function ensurePresets(cs) {
        var changed = false;
        if (!Array.isArray(cs.couponPresets)) { cs.couponPresets = []; changed = true; }
        var seen = {};
        var before = cs.couponPresets.length;
        cs.couponPresets = cs.couponPresets.filter(function (p) {
            if (!p || !p.image || seen[p.image]) return false;
            seen[p.image] = 1;
            return true;
        });
        if (cs.couponPresets.length !== before) changed = true;
        var list = Array.isArray(cs.coupons) ? cs.coupons : [];
        for (var i = 0; i < list.length && cs.couponPresets.length < COUPON_MAX_PRESETS; i++) {
            var cp = list[i];
            if (cp && cp.image && !seen[cp.image]) {
                cs.couponPresets.push({
                    id: 'cpp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
                    title: cp.title || '券名',
                    image: cp.image,
                    createdAt: cp.createdAt || Date.now()
                });
                seen[cp.image] = 1;
                changed = true;
            }
        }
        return changed;
    }
    function ensureCoupons(cs, c) {
        var changed = false;
        if (!Array.isArray(cs.coupons)) {
            cs.coupons = [];
            cs.couponDemoV2 = true;
            changed = true;
        } else {
            var before = cs.coupons.length;
            cs.coupons = cs.coupons.filter(function (x) { return x && !/^cp_s\d+$/.test(String(x.id || '')); });
            if (cs.coupons.length !== before) changed = true;
            if (!cs.couponDemoV2) { cs.couponDemoV2 = true; changed = true; }
        }
        cs.coupons.forEach(function (cp) { if (cp && !cp.charId && c) cp.charId = c.id; });
        if (ensurePresets(cs)) changed = true;
        if (changed) persist();
    }
    function couponById(id) {
        var list = store().coupons;
        if (!Array.isArray(list)) return null;
        for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
        return null;
    }
    function couponAvailCount(cs) {
        if (!Array.isArray(cs.coupons)) return 0;
        return cs.coupons.filter(function (cp) { return cp && cp.from === 'ta' && (cp.status === 'accepted' || cp.status === 'unused') && !isCouponExpired(cp); }).length;
    }
    function validDaysOf(cp) {
        var n = Math.floor(Number(cp && cp.validDays));
        if (!isFinite(n) || n <= 0) return 0;
        return Math.min(3650, n);
    }
    function couponValidText(days) {
        var n = validDaysOf({ validDays: days });
        return n ? n + ' 天' : '永久';
    }
    function couponExpiresAt(cp) {
        if (!cp) return 0;
        var fixed = Number(cp.expiresAt) || 0;
        if (fixed > 0) return fixed;
        var n = validDaysOf(cp);
        if (!n) return 0;
        return (Number(cp.createdAt) || Date.now()) + n * 86400000;
    }
    function isCouponExpired(cp) {
        if (!cp) return false;
        if (cp.status === 'used' || cp.status === 'done') return false;
        if (cp.status === 'expired') return true;
        var exp = couponExpiresAt(cp);
        return !!exp && Date.now() >= exp;
    }
    function shortDate(ts) {
        var d = new Date(Number(ts) || Date.now());
        return (d.getMonth() + 1) + '.' + pad2(d.getDate());
    }
    function couponStateLabel(cp) {
        if (!cp) return '';
        if (cp.status === 'used' || cp.status === 'done') return '已兑现';
        if (isCouponExpired(cp)) return '已过期';
        if (cp.status === 'pending') return '';
        if (cp.status === 'accepted' || cp.status === 'unused') return '已收下';
        if (cp.status === 'declined') return '没收下';
        return '';
    }
    function couponAction(cp, ctx) {
        if (ctx === 'in') {
            if (isCouponExpired(cp)) return '<span class="cpc-state cpc-expired">已过期</span>';
            return '<button class="cpc-act" data-act="coupon-use" data-cid="' + esc(cp.id) + '">兑现</button>';
        }
        var label = couponStateLabel(cp);
        if (!label && ctx === 'chat' && cp && !cp.status) label = '已收下';
        return label ? '<span class="cpc-state' + (label === '已过期' ? ' cpc-expired' : '') + '">' + esc(label) + '</span>' : '';
    }
    function couponFace(cp, opt) {
        opt = opt || {};
        var used = cp && (cp.status === 'used' || cp.status === 'done');
        var expired = isCouponExpired(cp);
        var img = (cp && cp.image)
            ? '<img loading="lazy" decoding="async" class="cpc-img" src="' + esc(cp.image) + '" alt="" draggable="false">'
            : '<span class="cpc-cover-empty" aria-hidden="true">' + IC.ticket + '</span>';
        var action = opt.action != null ? opt.action : couponAction(cp, opt.ctx || '');
        if (opt.ctx === 'chat' && opt.action == null) action = '';
        var meta = opt.meta ? '<div class="cpc-meta">' + esc(opt.meta) + '</div>' : '';
        var showName = !(opt.hideName || opt.ctx === 'chat');
        return '<div class="cpc cpc-photo' + (used ? ' is-used' : '') + (expired ? ' is-expired' : '') + (cp && cp.status === 'declined' ? ' is-declined' : '') + '"' + (cp && cp.id ? ' data-cpc="' + esc(cp.id) + '"' : '') + '>' +
            '<div class="cpc-cover">' + img + '</div>' +
            (showName ? '<div class="cpc-name">' + esc((cp && cp.title) || '情侣券') + '</div>' : '') + meta +
            (action ? '<div class="cpc-bot">' + action + '</div>' : '') +
            '</div>';
    }

    /* ============================================================
       行程：角色每天的时间线、移动距离与打开过的 App
       ============================================================ */
    var tripOffset = 0;
    var tripView = 'timeline';
    var tripPending = {};
    var tripFailed = {};
    /* 每次角色回复（手动触发 / 角色主动发消息都算）：40% 概率顺带检查要不要更新行程。
       检查结果若需要更新，会把隐藏任务写进这一次回复的 system prompt，由同一次 API 回复带回来；
       不再单独调用任何行程生成 API。 */
    var TRIP_REPLY_CHECK_PROB = 0.4;
    var tripReplyTasks = {};
    function tripHash(str) {
        var h = 2166136261;
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }
    function tripNum(n) {
        var s = String(Math.max(0, Math.round(Number(n) || 0)));
        return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    function tripClock(mins) {
        var m = ((Math.round(mins) % 1440) + 1440) % 1440;
        return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
    }
    function tripDate(offset) {
        var d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() + offset);
        return d;
    }
    var tripCustomTone = {};
    var TRIP_GAME_LIST = [
        { name: '王者荣耀', re: /王者荣耀|打王者|王者局/ },
        { name: '和平精英', re: /和平精英|吃鸡/ },
        { name: '蛋仔派对', re: /蛋仔派对|蛋仔/ },
        { name: '原神', re: /原神/ },
        { name: '星穹铁道', re: /星穹铁道|崩坏[：:\s]*星穹铁道|星穹/ },
        { name: '绝区零', re: /绝区零/ },
        { name: '鸣潮', re: /鸣潮/ },
        { name: '明日方舟', re: /明日方舟/ },
        { name: '阴阳师', re: /阴阳师/ },
        { name: '第五人格', re: /第五人格/ },
        { name: '光遇', re: /光遇/ },
        { name: '恋与深空', re: /恋与深空/ },
        { name: '金铲铲之战', re: /金铲铲|云顶之弈|云顶/ },
        { name: '英雄联盟', re: /英雄联盟|LOL|lol/ },
        { name: '无畏契约', re: /无畏契约|瓦罗兰特|valorant/i },
        { name: '永劫无间', re: /永劫无间/ },
        { name: '我的世界', re: /我的世界|minecraft/i },
        { name: '动物森友会', re: /动物森友会|动森/ },
        { name: '塞尔达传说', re: /塞尔达/ },
        { name: '魔兽世界', re: /魔兽世界|WOW|wow/ },
        { name: '守望先锋', re: /守望先锋/ },
        { name: '炉石传说', re: /炉石传说|炉石/ },
        { name: 'DOTA2', re: /DOTA2|dota2/ },
        { name: 'CS2', re: /CS2|CSGO|csgo/i },
        { name: 'QQ飞车', re: /QQ飞车|qq飞车/ },
        { name: '植物大战僵尸', re: /植物大战僵尸/ },
        { name: '开心消消乐', re: /消消乐/ },
        { name: '欢乐斗地主', re: /斗地主/ },
        { name: '球球大作战', re: /球球大作战/ },
        { name: '迷你世界', re: /迷你世界/ },
        { name: 'Roblox', re: /roblox/i },
        { name: '胡闹厨房', re: /胡闹厨房/ },
        { name: '双人成行', re: /双人成行/ }
    ];
    var TRIP_APP_NAMES = ['微信', '抖音', '网易云音乐', 'QQ音乐', '酷狗音乐', '汽水音乐', '番茄小说', '微信读书', '起点读书', '晋江文学城', '哔哩哔哩', '小红书', '微博', '支付宝', '钉钉', '企业微信', '飞书', 'Keep', '醒图', '下厨房', '淘宝', '天猫', '京东', '拼多多', '唯品会', '高德地图', '百度地图', '美团', '饿了么', '爱奇艺', '优酷', '芒果TV', '红果短剧', '腾讯视频', '知乎', '豆瓣', '喜马拉雅', '今日头条', '百度贴吧', 'QQ'];
    function tripWorldBookText(c) {
        var info = c || {}, out = [];
        try {
            if (typeof db !== 'undefined' && db && Array.isArray(db.worldBooks)) {
                var ids = Array.isArray(info.worldBookIds) ? info.worldBookIds : [];
                ids.forEach(function (id) {
                    var wb = db.worldBooks.filter(function (x) { return x && x.id === id; })[0];
                    if (wb && wb.disable !== true && wb.enabled !== false) out.push((wb.name || '') + ' ' + (wb.content || ''));
                });
            }
            if (Array.isArray(info.worldBooks)) {
                info.worldBooks.forEach(function (wb) {
                    if (wb && typeof wb === 'object' && wb.disable !== true && wb.enabled !== false) out.push((wb.name || '') + ' ' + (wb.content || ''));
                    else if (typeof wb === 'string') out.push(wb);
                });
            }
        } catch (e) {}
        return out.join(' ');
    }
    function tripPersonaProfile(c) {
        var info = c || {};
        var parts = [info.persona, info.description, info.personality, info.background, info.bio, info.identity, info.occupation, info.job, info.setting, info.relationship, info.city, info.location, info.hometown, info.address, info.school, info.workplace, info.dailyRoutine, info.lifestyle, info.habits];
        if (Array.isArray(info.tags)) parts = parts.concat(info.tags);
        else if (info.tags) parts.push(String(info.tags));
        var text = parts.filter(Boolean).join(' ');
        var worldText = tripWorldBookText(info);
        var allText = (text + ' ' + worldText).trim();
        var games = [], extras = [], customGames = [], customApps = [];
        function add(arr, v) { if (v && arr.indexOf(v) < 0) arr.push(v); }
        TRIP_GAME_LIST.forEach(function (g) { if (g.re.test(allText)) add(games, g.name); });
        var gaming = /游戏|电竞|手游|端游|主机|steam|开黑|上分/i.test(allText);
        var music = '', reading = '', bilibili = '', weibo = '', xhs = '', photo = '', food = '', keep = '', shopping = '', video = '', work = '';
        if (/QQ音乐|qq音乐/.test(allText)) music = 'QQ音乐';
        else if (/网易云|云村/.test(allText)) music = '网易云音乐';
        else if (/酷狗/.test(allText)) music = '酷狗音乐';
        else if (/汽水音乐/.test(allText)) music = '汽水音乐';
        else if (/音乐|听歌|歌手|乐队|钢琴|吉他|说唱|rap/i.test(allText)) music = '网易云音乐';
        if (/微信读书/.test(allText)) reading = '微信读书';
        else if (/起点/.test(allText)) reading = '起点读书';
        else if (/晋江/.test(allText)) reading = '晋江文学城';
        else if (/番茄小说|番茄免费小说/.test(allText)) reading = '番茄小说';
        else if (/小说|看书|读书|书荒|文学/.test(allText)) reading = '番茄小说';
        if (/哔哩|B站|b站|二次元|动漫|追番|番剧/i.test(allText)) bilibili = '哔哩哔哩';
        if (/微博|追星|娱乐圈|演员|明星|爱豆|粉丝|吃瓜|热搜/.test(allText)) weibo = '微博';
        if (/小红书|穿搭|美妆|时尚|拍照|摄影|探店|种草|旅行|旅游|美食/.test(allText)) xhs = '小红书';
        if (/醒图|修图|摄影|拍照|自拍|设计/.test(allText)) photo = '醒图';
        if (/下厨房|下厨|做饭|烘焙|菜谱/.test(allText)) food = '下厨房';
        if (/Keep|keep|健身|跑步|运动|减肥|瑜伽|篮球|足球|游泳|羽毛球/.test(allText)) keep = 'Keep';
        if (/淘宝/.test(allText)) shopping = '淘宝';
        else if (/京东/.test(allText)) shopping = '京东';
        else if (/拼多多/.test(allText)) shopping = '拼多多';
        else if (/购物|网购|买买买|剁手/.test(allText)) shopping = '淘宝';
        if (/红果/.test(allText)) video = '红果短剧';
        else if (/爱奇艺/.test(allText)) video = '爱奇艺';
        else if (/优酷/.test(allText)) video = '优酷';
        else if (/芒果/.test(allText)) video = '芒果TV';
        else if (/短剧/.test(allText)) video = '红果短剧';
        else if (/追剧|看剧|电视剧|综艺/.test(allText)) video = '爱奇艺';
        if (/钉钉/.test(allText)) work = '钉钉';
        else if (/飞书/.test(allText)) work = '飞书';
        else if (/企业微信/.test(allText)) work = '企业微信';
        else if (/上班|工作|公司|职场|社畜|白领|文员|程序员|会计|律师|教师|老师|医生|护士|银行|运营|秘书|销售|客服/.test(allText)) work = '钉钉';
        var pay = /支付宝/.test(allText) ? '支付宝' : '微信';
        [music, reading, bilibili, weibo, xhs, photo, food, keep, shopping, video].forEach(function (n) { add(extras, n); });
        if (pay !== '微信') add(extras, pay);
        function addCustom(kind, raw) {
            var n = String(raw || '').replace(/\s+/g, '').replace(/^[「《“"【]+|[」》”"】]+$/g, '').slice(0, 10);
            if (!n || n.length < 2) return;
            if (TRIP_GAME_LIST.some(function (g) { return g.name === n; }) || TRIP_APP_NAMES.indexOf(n) >= 0) return;
            if (kind === 'game') { if (games.indexOf(n) < 0 && customGames.indexOf(n) < 0) customGames.push(n); }
            else if (extras.indexOf(n) < 0 && customApps.indexOf(n) < 0) customApps.push(n);
        }
        function scan(src, kind) {
            var re = new RegExp(src, 'g'), m;
            while ((m = re.exec(allText))) {
                if (m[1]) addCustom(kind, m[1]);
                if (re.lastIndex === m.index) re.lastIndex++;
            }
        }
        ['game', 'app'].forEach(function (kind) {
            var kw = kind === 'game' ? '(?:游戏|手游|端游|网游|电竞)' : '(?:软件|应用|APP|App|app|平台|系统|小程序|社区)';
            scan('(?:' + kw + ')[^。！？\\n]{0,14}?[「《“"【]([^」》”"】]{2,12})[」》”"】]', kind);
            scan('[「《“"【]([^」》”"】]{2,12})[」》”"】](?:这款|这个|这一款)?(?:的)?' + kw, kind);
            scan('(?:叫|叫做|名为|名叫|叫作)\\s*[「《“"【]?([^\\s，。,.！？!?的」》”"】]{2,12})[」《》”"】]?(?:的)?[^，。！？\\n]{0,8}?' + kw, kind);
            scan(kw + '(?:名|名称)?[：:]\\s*([^\\s，。,.；;、]{2,12})', kind);
        });
        scan('(?:玩|玩过|在玩|沉迷|入坑|开黑)\\s*[「《“"【]([^」》”"】]{2,12})[」》”"】]', 'game');
        scan('(?:常用|使用|用|打开|刷|登录|下载)\\s*[「《“"【]([^」》”"】]{2,12})[」》”"】]', 'app');
        customGames.forEach(function (n) { tripCustomTone[n] = 'game'; add(games, n); });
        customApps.forEach(function (n) { tripCustomTone[n] = 'app'; add(extras, n); });
        return {
            text: text, worldText: worldText, allText: allText,
            games: games, customGames: customGames, customApps: customApps, extras: extras, gaming: gaming,
            music: music, reading: reading, bilibili: bilibili, weibo: weibo, xhs: xhs, photo: photo, food: food, keep: keep, shopping: shopping, video: video, work: work, pay: pay
        };
    }
    function tripRng(seed) {
        var s = (seed >>> 0) || 1;
        return function () {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }
    /* 本地兜底行程：按角色人设/职业/兴趣/世界书分型，再叠加角色 id + 日期种子，
       让不同角色、不同日期拿到明显不同的一天，而不是同一套模板只改几个词。 */
    function tripTemplate(seed, weekend, profile, c) {
        var p = profile || {};
        var info = c || {};
        var rng = tripRng(seed);
        function pick(arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }
        function int(a, b) { return Math.round(a + rng() * (b - a)); }
        function jit(t, span) { return Math.round(t + (rng() * 2 - 1) * span); }
        var allText = String((p.allText || '') + ' ' + (info.name || '') + ' ' + (info.remarkName || '') + ' ' + (info.realName || '') + ' ' + (info.occupation || '') + ' ' + (info.job || ''));
        var style = '';
        var styleRules = [
            ['fantasy', /修仙|仙门|宗门|灵力|法力|修士|剑修|丹药|玄幻|江湖|武林|王爷|皇子|公主|将军|皇帝|后宫|王府|侯府|古代|古风|妖|魔尊|仙尊|魔教|神殿|魔法|巫师|魔王|勇者|异世界|末世|星际|修真|道观|寺庙|灵兽/],
            ['star', /明星|演员|爱豆|偶像|歌手|艺人|模特|网红|主播|综艺|娱乐圈|剧组|经纪|出道|粉丝|演唱会/],
            ['medic', /医生|护士|医院|医师|手术|门诊|急诊|病人|诊所|药剂师|法医/],
            ['teacher', /老师|教师|教授|讲师|班主任|任课/],
            ['student', /学生|大学生|高中生|初中生|同学|宿舍|教室|上课|校园|大学|考研|学霸|图书馆|考试/],
            ['food', /咖啡师|咖啡店|奶茶店|烘焙师|面包师|厨师|店主|老板|餐厅|小酒馆|甜品店|面馆/],
            ['free', /自由职业|作家|小说家|画家|插画师|设计师|摄影师|剪辑师|自媒体|博主|UP主|音乐人|写手|编剧|画师/],
            ['gamer', /电竞|职业选手|游戏主播|游戏区|游戏宅|技术宅|二次元|宅男|宅女|开黑|打游戏/],
            ['outdoor', /运动员|健身教练|健身|跑步|马拉松|登山|户外|徒步|骑行|篮球|足球|游泳|攀岩|冲浪|滑雪/],
            ['office', /上班|公司|职场|社畜|白领|程序员|码农|会计|律师|销售|运营|秘书|客服|银行|金融|投行|经理|总监|董事|工位|同事/],
            ['home', /宅|居家|懒|不出门|家里蹲|社恐/]
        ];
        for (var ri = 0; ri < styleRules.length; ri++) {
            if (styleRules[ri][1].test(allText)) { style = styleRules[ri][0]; break; }
        }
        if (!style) {
            var fallback = ['office', 'free', 'student', 'food', 'outdoor', 'gamer', 'home', 'star', 'teacher', 'home'];
            style = fallback[seed % fallback.length];
        }
        var games = (p.games || []).filter(function (n) { return n && TRIP_GAME_LIST.some(function (g) { return g.name === n; }) || (p.customGames || []).indexOf(n) >= 0; });
        var gameApp = games.length ? pick(games) : '';
        var videoApp = p.video || p.bilibili || '抖音';
        var musicApp = p.music || '网易云音乐';
        var readApp = p.reading || (p.bilibili ? p.bilibili : '番茄小说');
        var socialApp = p.weibo || p.xhs || '小红书';
        var shopApp = p.shopping || '淘宝';
        var photoApp = p.photo || '醒图';
        var foodApp = p.food || '下厨房';
        var keepApp = p.keep || 'Keep';
        var workApp = p.work || '钉钉';
        var payApp = p.pay || '支付宝';
        var extraApp = p.extras && p.extras.length ? pick(p.extras) : '';
        var chatApp = style === 'fantasy' ? '' : '微信';
        var ancient = style === 'fantasy';
        function apps(names) {
            var out = [], seen = {};
            (names || []).forEach(function (n) {
                if (!n || seen[n]) return;
                seen[n] = 1;
                out.push([n, int(4, 26)]);
            });
            return out.slice(0, 4);
        }
        var events = [];
        function push(t, span, pairs, distA, distB, vias, appNames, uA, uB) {
            if (!pairs || !pairs.length) return;
            var pair = pairs[Math.floor(rng() * pairs.length) % pairs.length];
            var m = Math.max(0, Math.min(1435, jit(t, span || 0)));
            if (events.length && m <= events[events.length - 1].m + 14) m = events[events.length - 1].m + 14;
            if (m > 1436) return;
            var dist = distB > 0 ? int(distA, distB) : 0;
            var via = dist > 0 ? pick(vias || ['步行', '地铁', '公交', '打车']) : '';
            if (via === '步行' && dist > 1800) dist = int(160, 1800);
            if ((via === '地铁' || via === '开车' || via === '打车') && dist > 0 && dist < 600) dist = int(800, 5200);
            var appList = (typeof appNames === 'function') ? appNames() : apps(appNames);
            if (ancient) appList = [];
            if (!ancient && extraApp && rng() < 0.45) {
                var hasExtra = appList.some(function (a) { return a[0] === extraApp; });
                if (!hasExtra && appList.length < 4) appList.push([extraApp, int(3, 12)]);
            }
            events.push({ m: m, place: pair[0], doing: pair[1], dist: dist, via: via, apps: appList, unlocks: int(uA == null ? 1 : uA, uB == null ? 6 : uB) });
        }
        var addWake = weekend ? int(50, 105) : 0;
        if (style === 'office') {
            var wake = 7 * 60 + addWake + int(-20, 30);
            push(wake, 12, [['家 · 卧室', '闹钟响了两遍才起来'], ['家 · 卧室', '迷迷糊糊起床洗漱'], ['家 · 卧室', '被闹钟叫醒，赖了两分钟']], 0, 0, null, [chatApp], 2, 5);
            push(wake + 45, 10, [['楼下早餐店', '买了早餐边走边吃'], ['小区便利店', '买咖啡和三明治'], ['家里餐桌', '随便扒两口早餐']], 0, 0, null, [payApp, chatApp], 2, 4);
            if (weekend) {
                push(10 * 60 + int(-30, 40), 25, [['商场', '周末出来逛逛，看看新上的东西'], ['城市公园', '慢悠悠散步晒太阳'], ['街角咖啡馆', '坐着喝咖啡发呆']], 600, 2600, ['步行', '地铁', '打车'], [socialApp, chatApp], 2, 6);
                push(12 * 60 + 20 + int(-20, 30), 20, [['商场餐厅', '吃顿不赶时间的午饭'], ['街边小馆', '点两菜一汤慢慢吃'], ['外卖到家', '在家边看剧边吃午饭']], 300, 1200, ['步行', '地铁'], [payApp, videoApp, chatApp], 2, 5);
                push(15 * 60 + int(-30, 30), 30, [['电影院', '临时买票看一场电影'], ['展览馆', '逛了一个下午的展'], ['电玩城', '玩了几把街机'], ['朋友家', '去朋友家串门聊天']], 500, 3800, ['步行', '地铁', '打车'], [socialApp, videoApp, chatApp], 3, 7);
            } else {
                push(7 * 60 + 55, 15, [['路口', '去公司路上'], ['地铁站', '去公司路上'], ['公交站', '去公司路上']], 260, 900, ['步行', '公交', '地铁', '打车'], [videoApp, chatApp], 2, 5);
                push(8 * 60 + 35, 18, [['公司 · 工位', '到公司打卡，处理上午的工作'], ['公司 · 会议室', '开早会，记了一堆待办'], ['客户公司', '出门见客户谈事情']], 1200, 5200, ['地铁', '公交', '开车', '打车'], [workApp, chatApp], 2, 5);
                push(12 * 60 + int(-10, 25), 15, [['公司食堂', '和同事一起排队打饭'], ['公司附近小馆', '随便吃碗面当午饭'], ['工位', '点了外卖凑合一顿']], 80, 900, ['步行'], [payApp, socialApp, chatApp], 2, 5);
                push(14 * 60 + int(-20, 20), 25, [['公司 · 工位', '下午赶方案，偶尔摸鱼'], ['公司 · 会议室', '下午连着开两个会'], ['公司 · 休息区', '接了杯咖啡缓一缓']], 0, 160, ['步行'], [workApp, chatApp, videoApp], 2, 6);
                push(18 * 60 + 10, 20, [['路口', '下班回家'], ['地铁站', '下班回家'], ['公司楼下', '下班回家']], 1800, 6400, ['步行', '地铁', '公交', '打车'], [musicApp, chatApp], 2, 5);
            }
            push(19 * 60 + int(-20, 25), 20, [['家 · 厨房', '简单做顿晚饭'], ['小区附近小馆', '下楼吃碗热乎的'], ['家 · 餐桌', '点了外卖解决晚饭']], 100, 1200, ['步行'], [foodApp, payApp, chatApp], 2, 5);
            push(21 * 60 + int(-25, 25), 30, [['家 · 沙发', gameApp ? '打几局' + gameApp + '放松' : '窝在沙发刷手机'], ['家 · 客厅', '开着电视追' + videoApp], ['家 · 书桌', '看看书或者整理明天的事']], 0, 0, null, function () { return apps([gameApp || videoApp, musicApp, chatApp]); }, 3, 8);
            push(23 * 60 + int(-30, 10), 15, [['家 · 卧室', '洗漱完躺床上刷手机'], ['家 · 卧室', '关灯睡觉，明天还要早起']], 0, 0, null, [chatApp], 1, 3);
        } else if (style === 'student') {
            var wakeS = 7 * 60 + addWake + int(-10, 40);
            push(wakeS, 10, [['宿舍', '闹钟响了才从床上爬起来'], ['家 · 卧室', '起床洗漱准备出门']], 0, 0, null, [chatApp], 2, 5);
            push(wakeS + 40, 10, [['学校食堂', '买早餐赶去教学楼'], ['宿舍楼下', '啃个面包喝牛奶']], 150, 500, ['步行'], [payApp, musicApp], 2, 4);
            if (weekend) {
                push(10 * 60 + int(-20, 50), 25, [['宿舍', '周末睡到自然醒，赖在床上刷手机'], ['图书馆', '找个角落写作业看书'], ['校外奶茶店', '和同学出来喝奶茶']], 100, 1800, ['步行', '公交', '地铁'], [socialApp, readApp, chatApp], 2, 6);
                push(13 * 60 + int(-20, 30), 25, [['学校食堂', '吃午饭'], ['校门口小吃街', '逛了一圈吃小吃'], ['宿舍', '点外卖和室友一起吃']], 200, 1000, ['步行'], [payApp, videoApp, chatApp], 2, 5);
                push(15 * 60 + int(-20, 40), 30, [['操场', '去操场走走透透气'], ['学校体育馆', '和同学打球运动'], ['图书馆', '安静自习了一下午']], 150, 900, ['步行', '骑行'], [musicApp, keepApp, chatApp], 2, 6);
            } else {
                push(8 * 60 + 10, 15, [['学校食堂', '吃完早饭往教学区走'], ['教学楼', '赶早八，踩着点进教室'], ['图书馆', '先占个靠窗的位置']], 300, 1400, ['步行', '骑行'], [readApp, chatApp], 2, 5);
                push(9 * 60 + int(-10, 20), 20, [['教学楼 · 教室', '上课记笔记，偶尔走神'], ['图书馆', '刷题写作业，一坐就是一上午'], ['实验楼', '做实验写报告']], 200, 900, ['步行'], [readApp, chatApp], 2, 5);
                push(12 * 60 + int(-5, 25), 15, [['学校食堂', '和同学一起排队吃午饭'], ['校门口小吃街', '吃份炒饭或麻辣烫'], ['宿舍', '点外卖回宿舍吃']], 120, 800, ['步行'], [payApp, socialApp, chatApp], 2, 5);
                push(14 * 60 + int(-20, 20), 25, [['教学楼 · 教室', '下午还有两节课'], ['图书馆', '继续自习到傍晚'], ['社团活动室', '参加社团活动']], 200, 1100, ['步行', '骑行'], [readApp, chatApp], 2, 6);
            }
            push(18 * 60 + int(-20, 25), 20, [['学校食堂', '晚饭随便吃点'], ['学校附近小馆', '和室友出去改善伙食'], ['宿舍', '泡面加外卖']], 150, 900, ['步行'], [foodApp, payApp, chatApp], 2, 5);
            push(21 * 60 + int(-25, 25), 30, [['宿舍', gameApp ? '和室友开黑玩' + gameApp : '躺在床上刷手机'], ['图书馆', '晚上安静地看书自习'], ['操场', '晚饭后散步听歌']], 0, 700, ['步行'], function () { return apps([gameApp || videoApp, readApp, musicApp, chatApp]); }, 3, 8);
            push(23 * 60 + int(-20, 15), 15, [['宿舍', '洗漱完爬上床睡觉'], ['宿舍', '熄灯后还刷了会儿手机']], 0, 0, null, [chatApp], 1, 4);
        } else if (style === 'free' || style === 'star' || style === 'gamer') {
            var isStar = style === 'star', isGamer = style === 'gamer';
            var wakeF = isStar ? 8 * 60 + 40 + int(-20, 40) : (isGamer ? 10 * 60 + 30 + int(-30, 40) : 8 * 60 + 50 + int(-25, 50));
            if (weekend && !isGamer) wakeF += int(20, 60);
            push(wakeF, 15, isGamer ? [['家 · 卧室', '一觉睡到快中午，先看会儿手机'], ['家 · 卧室', '磨磨蹭蹭起床']] : [['家 · 卧室', '睡到自然醒，慢慢起床洗漱'], ['家 · 卧室', '起床先给自己冲了杯咖啡']], 0, 0, null, [chatApp, musicApp], 2, 6);
            push(wakeF + 50, 15, isStar ? [['家 · 餐厅', '早餐只吃了点蔬菜和鸡蛋'], ['酒店 · 房间', '叫了份轻食早餐']] : [['家 · 厨房', '煎了个蛋烤片面包'], ['楼下咖啡店', '买咖啡和可颂'], ['家 · 餐桌', '随便弄点早餐对付一下']], 0, 700, ['步行'], [payApp, socialApp, chatApp], 2, 5);
            var mainStart = isStar ? 10 * 60 + 30 + int(-30, 30) : (isGamer ? 13 * 60 + int(-30, 30) : 10 * 60 + int(-30, 45));
            push(mainStart, 25, isStar
                ? [['练习室', '排练下午要拍的舞'], ['摄影棚', '拍杂志封面，换了好几套造型'], ['录音棚', '录新歌，反复磨一句唱腔'], ['片场', '在剧组拍戏，等布景等了半天']]
                : (isGamer
                    ? [['训练室', '和队友打训练赛复盘战术'], ['直播间', '开播打了一上午排位'], ['家 · 电脑前', '打开' + (gameApp || '电脑') + '练操作']]
                    : [['家 · 书房', '打开电脑写稿做事'], ['街角咖啡馆', '带着电脑在角落工作'], ['工作室', '画画/修图折腾了一上午'], ['书房', '剪视频剪到忘了时间']]),
                150, 2200, ['步行', '地铁', '打车'], function () {
                    return apps(isStar ? [chatApp, socialApp, musicApp] : (isGamer ? [gameApp || 'Steam', chatApp, videoApp] : [workApp, readApp, musicApp, chatApp]));
                }, 2, 7);
            push(12 * 60 + 20 + int(-25, 35), 20, isStar
                ? [['剧组食堂', '和工作人员一起吃盒饭'], ['餐厅包间', '和经纪团队吃工作餐'], ['休息室', '吃减脂餐顺便看剧本']]
                : (isGamer
                    ? [['家 · 餐桌', '边看比赛边吃外卖'], ['楼下快餐店', '随便吃个盖饭'], ['训练室', '端着泡面看回放']]
                    : [['家 · 厨房', '自己下厨做了顿午饭'], ['街角小馆', '找家小店吃点热的'], ['家 · 餐桌', '点外卖边看剧边吃']]),
                0, 1100, ['步行', '地铁'], function () {
                    return apps(isGamer ? [chatApp, videoApp] : [foodApp, videoApp, chatApp]);
                }, 2, 6);
            push(15 * 60 + int(-30, 35), 35, isStar
                ? [['采访间', '接受了一个下午的采访'], ['商场中庭', '参加品牌站台活动'], ['练习室', '继续练舞和走位'], ['保姆车', '赶去下一个通告现场']]
                : (isGamer
                    ? [['训练室', '继续训练赛，打完开会复盘'], ['直播间', '下午场直播和弹幕聊天'], ['家 · 卧室', '补觉睡到傍晚']]
                    : [['书店', '去书店翻翻新书'], ['公园', '带着相机出门拍照取材'], ['展览馆', '看了一场展览找灵感'], ['工作室', '把上午的稿子收尾']]),
                400, 4200, ['步行', '地铁', '打车', '骑行'], function () {
                    return apps(isStar ? [socialApp, photoApp, musicApp, chatApp] : (isGamer ? [gameApp || 'Steam', videoApp, chatApp] : [photoApp || socialApp, readApp, musicApp, chatApp]));
                }, 3, 8);
            push(18 * 60 + 20 + int(-25, 30), 25, isStar
                ? [['健身房', '抽空练了会儿器械和拉伸'], ['保姆车', '在车上补妆吃了个三明治']]
                : (isGamer
                    ? [['家 · 餐桌', '吃晚饭顺便刷视频'], ['楼下便利店', '买了饭团和饮料']]
                    : [['家 · 厨房', '做顿简单晚饭'], ['菜市场', '买了点菜回家做饭'], ['楼下小馆', '懒得做饭，下楼吃']]),
                200, 2400, ['步行', '地铁', '打车', '骑行'], function () {
                    return apps(isStar ? [keepApp, chatApp] : [foodApp, payApp, chatApp]);
                }, 2, 6);
            if (isStar) push(20 * 60 + 20 + int(-25, 25), 25, [['酒店 · 房间', '卸妆泡澡，复盘明天的行程'], ['家 · 客厅', '窝在沙发刷粉丝留言'], ['摄影棚', '夜戏补拍了几条镜头']], 300, 2500, ['打车', '开车'], [socialApp, chatApp, musicApp], 3, 8);
            else if (isGamer) push(21 * 60 + int(-30, 30), 35, [['直播间', '晚场直播，弹幕很热闹'], ['训练室', '继续排位冲分'], ['家 · 电脑前', '单排打了几局']], 0, 400, ['步行'], function () { return apps([gameApp || 'Steam', chatApp, videoApp]); }, 3, 9);
            else push(20 * 60 + 30 + int(-30, 30), 35, [['家 · 客厅', '开着音乐看会儿书'], ['露台', '吹吹风听歌发呆'], ['家 · 书桌', '把没做完的事收个尾'], ['朋友家', '去找朋友聊天喝茶']], 150, 2600, ['步行', '地铁', '打车'], function () { return apps([musicApp, readApp, socialApp, chatApp]); }, 3, 8);
            push(23 * 60 + int(-25, 10), 15, [['家 · 卧室', '洗漱完躺下睡觉'], ['家 · 卧室', '关灯前又刷了会儿手机']], 0, 0, null, [chatApp], 1, 4);
        } else if (style === 'food') {
            var wakeFood = 6 * 60 + 35 + int(-20, 30);
            push(wakeFood, 10, [['家 · 卧室', '天刚亮就起床准备开店'], ['家 · 卧室', '闹钟一响就爬起来']], 0, 0, null, [chatApp], 2, 5);
            push(wakeFood + 30, 10, [['家 · 厨房', '烤两片面包带着路上吃'], ['街边早餐铺', '匆匆买了份早饭']], 0, 500, ['步行'], [payApp, chatApp], 2, 4);
            push(8 * 60 + 5 + int(-20, 20), 15, [['咖啡店', '提前到店准备物料，擦吧台'], ['烘焙店', '把面包摆上柜，预热烤箱'], ['小餐馆', '洗菜备料，准备中午的生意']], 300, 1500, ['步行', '骑行', '地铁'], [musicApp, chatApp], 2, 6);
            push(11 * 60 + 40 + int(-20, 30), 25, [['店里', '趁客人少，站着扒了两口午饭'], ['附近小面馆', '快速吃碗面回去看店']], 0, 700, ['步行'], [payApp, videoApp, chatApp], 2, 5);
            push(15 * 60 + int(-20, 30), 30, [['店里', '教新来的学徒做饮品'], ['吧台', '研究新的菜单和摆盘'], ['店里', '忙完一波客人，收拾桌面']], 0, 0, null, [socialApp, musicApp, chatApp], 2, 5);
            push(19 * 60 + 20 + int(-20, 25), 20, [['店里', '收拾干净，盘点今天的材料'], ['菜市场', '收摊顺路去买明天的食材']], 400, 2200, ['步行', '骑行', '打车'], [payApp, chatApp], 2, 5);
            push(20 * 60 + 30 + int(-25, 25), 25, [['家 · 餐桌', '自己煮了碗面当晚饭'], ['朋友开的小酒馆', '和朋友坐下来聊聊天'], ['家 · 厨房', '随便弄点吃的']], 300, 2400, ['步行', '地铁', '打车'], [foodApp, socialApp, chatApp], 2, 6);
            push(22 * 60 + int(-20, 30), 30, [['家 · 阳台', '吹着风听歌休息'], ['家 · 客厅', '刷会儿手机追剧'], ['家 · 厨房', '试做明天的新配方']], 0, 0, null, function () { return apps([musicApp, videoApp, socialApp, chatApp]); }, 2, 6);
            push(23 * 60 + int(-25, 5), 15, [['家 · 卧室', '洗漱完赶紧睡觉，明天还要早起']], 0, 0, null, [chatApp], 1, 3);
        } else if (style === 'medic') {
            var wakeM = 6 * 60 + 10 + (weekend ? int(20, 50) : 0) + int(-20, 25);
            push(wakeM, 10, [['家 · 卧室', '天没亮就起床，快速洗漱'], ['家 · 卧室', '闹钟刚响就条件反射坐起来']], 0, 0, null, [chatApp], 2, 5);
            push(wakeM + 30, 10, [['医院食堂', '买早饭带去医院'], ['路边早餐车', '匆匆买了杯豆浆']], 100, 500, ['步行'], [payApp, chatApp], 2, 4);
            push(7 * 60 + 45, 15, [['医院 · 更衣室', '换好白大褂准备交接班'], ['医院 · 护士站', '核对今天的工作安排']], 300, 1800, ['步行', '地铁', '开车'], [workApp, chatApp], 2, 5);
            push(9 * 60 + int(-15, 20), 25, [['医院 · 查房', '跟着查房，记录每个病人的情况'], ['医院 · 门诊', '一上午看了很多号'], ['医院 · 手术室', '进去跟了一台手术']], 0, 0, null, [workApp, chatApp], 2, 5);
            push(12 * 60 + 20 + int(-20, 20), 20, [['医院食堂', '和同事快速吃了个午饭'], ['值班室', '边吃外卖边写病历']], 100, 900, ['步行'], [payApp, chatApp], 2, 4);
            push(14 * 60 + 20 + int(-25, 25), 30, [['医院 · 诊室', '下午继续坐诊'], ['病房', '挨个床铺量体温换药'], ['医生办公室', '埋头写病历和会诊记录']], 0, 400, ['步行'], [workApp, chatApp], 2, 5);
            push(18 * 60 + 30 + int(-25, 20), 20, [['医院门口', '天黑了才脱下白大褂下班'], ['地铁站', '赶末班地铁回家']], 1000, 4200, ['步行', '地铁', '公交', '开车'], [musicApp, chatApp], 2, 5);
            push(19 * 60 + 20 + int(-25, 20), 20, [['家 · 厨房', '累得不想动，煮了碗面'], ['家 · 餐桌', '点了外卖凑合一顿'], ['小区附近', '随便吃口热饭']], 100, 1100, ['步行'], [foodApp, payApp, chatApp], 2, 4);
            push(21 * 60 + int(-20, 30), 30, [['家 · 客厅', '瘫在沙发上看会儿电视'], ['家 · 书桌', '复习专业资料准备考试'], ['家 · 卧室', '早早洗漱躺下休息']], 0, 0, null, function () { return apps([videoApp, readApp, chatApp]); }, 2, 6);
            push(22 * 60 + 40 + int(-15, 20), 10, [['家 · 卧室', '怕明天早起，很早就关灯睡了']], 0, 0, null, [chatApp], 1, 3);
        } else if (style === 'teacher') {
            var wakeT = 6 * 60 + 35 + (weekend ? int(35, 75) : 0) + int(-15, 30);
            push(wakeT, 10, [['家 · 卧室', '起床洗漱，准备去学校'], ['家 · 卧室', '被闹钟叫醒，边穿衣服边看时间']], 0, 0, null, [chatApp], 2, 5);
            push(wakeT + 35, 10, [['家里餐桌', '吃了顿简单的早饭'], ['小区门口', '买个包子和豆浆边走边吃']], 0, 500, ['步行'], [payApp, chatApp], 2, 4);
            if (weekend) {
                push(10 * 60 + int(-20, 40), 25, [['书房', '周末在家备课改作业'], ['菜市场', '逛早市买点新鲜菜'], ['公园', '出去散步透透气']], 150, 1800, ['步行', '公交'], [readApp, payApp, chatApp], 2, 6);
                push(12 * 60 + 20, 20, [['家 · 厨房', '做午饭'], ['小区附近小馆', '懒得做饭，下楼吃']], 0, 700, ['步行'], [foodApp, payApp, chatApp], 2, 5);
                push(15 * 60 + int(-20, 30), 30, [['书店', '去书店看看新的教学资料'], ['家 · 书房', '整理下周的教案'], ['咖啡馆', '带着电脑修改课件']], 300, 2600, ['步行', '地铁', '公交'], [readApp, workApp, chatApp], 2, 6);
            } else {
                push(7 * 60 + 40, 15, [['学校 · 办公室', '到校先整理今天上课要用的资料'], ['教学楼', '抱着作业本往教室走']], 200, 1600, ['步行', '骑行', '公交'], [workApp, chatApp], 2, 5);
                push(8 * 60 + 40 + int(-15, 15), 25, [['教室', '连着上了两节课，嗓子有点干'], ['教室', '上课讲到一半停下来管纪律'], ['教研室', '和同事讨论这次考试的题目']], 0, 500, ['步行'], [workApp, chatApp], 2, 5);
                push(12 * 60 + int(-5, 15), 15, [['学校食堂', '和同事一起吃了午饭'], ['办公室', '点了外卖边改作业边吃']], 100, 800, ['步行'], [payApp, chatApp], 2, 4);
                push(14 * 60 + int(-20, 20), 25, [['办公室', '批改了一摞作业'], ['教室', '下午继续上课'], ['教研室', '备课和准备班会材料']], 150, 900, ['步行'], [workApp, readApp, chatApp], 2, 5);
                push(17 * 60 + 40, 15, [['学校门口', '送走学生后下班回家'], ['菜市场', '顺路买点菜']], 500, 2300, ['步行', '公交', '骑行'], [musicApp, payApp, chatApp], 2, 5);
            }
            push(19 * 60 + int(-20, 20), 20, [['家 · 厨房', '做了顿家常晚饭'], ['家 · 餐桌', '热了热中午的剩菜'], ['小区附近', '下楼吃碗面']], 0, 1000, ['步行'], [foodApp, payApp, chatApp], 2, 5);
            push(20 * 60 + 45 + int(-25, 25), 30, [['家 · 书桌', '备明天的课，写教案'], ['家 · 客厅', '看会儿书或追剧放松'], ['家 · 阳台', '给花浇水，听听音乐']], 0, 0, null, function () { return apps([readApp, videoApp, musicApp, chatApp]); }, 2, 7);
            push(23 * 60 + int(-25, 10), 12, [['家 · 卧室', '洗完澡躺下，很快就睡着了']], 0, 0, null, [chatApp], 1, 3);
        } else if (style === 'outdoor') {
            var wakeO = 6 * 60 + int(-10, 40) + (weekend ? int(20, 60) : 0);
            push(wakeO, 10, [['家 · 卧室', '天刚亮就起床，换上运动服'], ['小区楼下', '起来先活动活动手脚']], 0, 0, null, [musicApp, chatApp], 2, 5);
            push(wakeO + 35, 15, [['江边跑道', '早起跑了五公里'], ['公园', '慢跑了一圈，顺便拉伸'], ['健身房', '早上人少，先做了组热身']], 400, 2600, ['步行'], function () { return apps([keepApp, musicApp, chatApp]); }, 3, 7);
            push(wakeO + 95, 15, [['家 · 厨房', '冲了蛋白粉，煮鸡蛋当早餐'], ['街边早餐店', '吃了顿扎实的早饭']], 0, 900, ['步行'], [payApp, chatApp], 2, 5);
            push(10 * 60 + int(-30, 40), 25, [['健身房', '练力量和核心，出了一身汗'], ['球场', '和朋友打了场球'], ['训练场', '按计划完成今天的训练'], ['山路', '出去徒步走了一段']], 300, 3500, ['步行', '骑行', '开车', '打车'], [keepApp, musicApp, chatApp], 3, 8);
            push(12 * 60 + 30 + int(-25, 25), 20, [['轻食店', '吃了一份鸡胸肉沙拉'], ['家里', '自己做了顿高蛋白午饭'], ['街边小馆', '运动完饿坏了，吃了不少']], 100, 1400, ['步行', '骑行'], [foodApp, payApp, chatApp], 2, 6);
            push(15 * 60 + int(-30, 30), 30, [['户外', '去公园或江边活动了一下'], ['健身房', '下午继续练了一会儿'], ['骑行道', '骑车出去吹了吹风'], ['家里', '做拉伸和放松']], 300, 4200, ['步行', '骑行', '开车'], [keepApp, musicApp, chatApp], 3, 8);
            push(18 * 60 + 20 + int(-20, 25), 20, [['厨房', '做了顿补充能量的晚饭'], ['小馆子', '和朋友一起吃饭聊天']], 100, 1200, ['步行'], [foodApp, payApp, chatApp], 2, 5);
            push(20 * 60 + 30 + int(-25, 25), 30, [['家 · 客厅', '拉伸放松，看会儿比赛'], ['公园', '饭后散步，吹吹晚风'], ['家 · 阳台', '听歌整理今天的运动记录']], 0, 900, ['步行'], function () { return apps([keepApp, videoApp, musicApp, chatApp]); }, 2, 6);
            push(22 * 60 + 50 + int(-15, 20), 10, [['家 · 卧室', '洗完澡很快睡着']], 0, 0, null, [chatApp], 1, 3);
        } else if (style === 'fantasy') {
            var wakeX = 5 * 60 + 40 + int(-20, 30) + (weekend ? int(20, 50) : 0);
            push(wakeX, 10, [['房间', '天刚蒙蒙亮就起身'], ['庭院', '清晨起来先活动筋骨']], 0, 0, null, [chatApp], 1, 3);
            push(wakeX + 35, 15, [['院中空地', '练了一套剑法/功法'], ['山间小径', '迎着晨雾走了一圈'], ['屋顶', '盘腿打坐调息']], 100, 1500, ['步行'], [chatApp], 1, 4);
            push(8 * 60 + int(-20, 25), 20, [['膳房', '简单吃了些清粥小菜'], ['街边茶摊', '喝了碗热茶配点心'], ['集市', '买了两个热乎乎的包子']], 100, 900, ['步行'], [payApp, chatApp], 1, 4);
            push(9 * 60 + 30 + int(-25, 25), 25, [['书房', '翻阅古籍，整理近期事务'], ['练武场', '指导后辈练功'], ['药庐', '守着炉子炼制丹药'], ['议事厅', '处理门派/府中事务'], ['街市', '出去打听消息，顺便办事']], 0, 1200, ['步行', '骑马'], [readApp, chatApp], 1, 4);
            push(12 * 60 + 20 + int(-20, 20), 20, [['小馆', '点了两样小菜吃午饭'], ['住处', '自己动手做了顿简单的饭'], ['酒楼', '和朋友约了顿饭']], 100, 1100, ['步行'], [payApp, chatApp], 1, 4);
            push(14 * 60 + 30 + int(-30, 30), 30, [['后山', '去后山采药/练功'], ['藏书阁', '查了一下午的资料'], ['演武场', '练到太阳偏西'], ['集市', '在集市上逛了逛，买些日用'], ['医馆', '去医馆帮了一会儿忙']], 300, 3000, ['步行', '骑马', '马车'], [readApp, chatApp], 1, 4);
            push(18 * 60 + int(-20, 25), 20, [['庭院', '傍晚回住处吃晚饭'], ['小馆', '在外面随便吃了点']], 100, 1100, ['步行', '骑马'], [foodApp, payApp, chatApp], 1, 4);
            push(20 * 60 + int(-30, 30), 30, [['屋顶', '坐在屋顶看月亮'], ['庭院', '泡了壶茶，听了一会儿琴'], ['书房', '点灯看书，写点东西'], ['灯会', '出门逛了逛夜市']], 0, 1500, ['步行'], function () { return apps([readApp, musicApp, chatApp]); }, 1, 4);
            push(22 * 60 + 40 + int(-20, 20), 12, [['房间', '吹灭灯火，准备休息']], 0, 0, null, [chatApp], 1, 2);
        } else {
            var wakeH = 9 * 60 + 40 + (weekend ? int(20, 60) : int(-30, 40));
            push(wakeH, 15, [['家 · 卧室', '睡够了才慢吞吞起床'], ['家 · 卧室', '醒来先刷了半小时手机']], 0, 0, null, [chatApp], 2, 5);
            push(wakeH + 50, 15, [['家 · 餐桌', '随便吃点东西当早午饭'], ['家 · 厨房', '煮了碗面']], 0, 0, null, [foodApp, chatApp], 2, 4);
            push(12 * 60 + int(-20, 30), 20, [['家 · 客厅', gameApp ? '窝在沙发打' + gameApp : '窝在沙发追' + videoApp], ['家 · 卧室', '躺着看小说/刷视频'], ['家 · 书桌', '做点自己的小爱好']], 0, 0, null, function () { return apps([gameApp || videoApp, readApp, chatApp]); }, 2, 6);
            push(13 * 60 + 30 + int(-20, 20), 15, [['家 · 餐桌', '点外卖解决午饭'], ['楼下便利店', '下楼买个便当']], 100, 700, ['步行'], [payApp, videoApp, chatApp], 2, 4);
            push(15 * 60 + 30 + int(-30, 30), 30, [['家 · 阳台', '晒晒太阳发发呆'], ['家 · 客厅', '拼乐高/整理房间'], ['小区楼下', '难得下楼走了一圈'], ['附近书店', '出去逛了会儿书店']], 0, 1300, ['步行'], function () { return apps([musicApp, socialApp, chatApp]); }, 2, 5);
            push(18 * 60 + 30 + int(-25, 25), 20, [['家 · 厨房', '偶尔下厨做了顿饭'], ['小区门口', '下楼买份饭带回来'], ['家 · 餐桌', '边看视频边吃晚饭']], 100, 900, ['步行'], [foodApp, payApp, videoApp, chatApp], 2, 5);
            push(20 * 60 + 40 + int(-30, 30), 35, [['家 · 沙发', '开着剧当背景音刷手机'], ['家 · 电脑前', '和朋友联机玩' + (gameApp || '游戏')], ['家 · 书桌', '写写画画做自己的事']], 0, 0, null, function () { return apps([videoApp, gameApp || musicApp, chatApp]); }, 3, 8);
            push(23 * 60 + 20 + int(-25, 10), 12, [['家 · 卧室', '洗漱完躺下继续刷手机'], ['家 · 卧室', '关灯睡觉']], 0, 0, null, [chatApp], 1, 3);
        }
        var unlockBase = weekend ? [4, 2, 3, 5, 5, 3, 4, 6, 2] : [3, 2, 3, 5, 6, 5, 2, 4, 3, 4, 2, 1, 5, 2];
        return events.map(function (x, i) {
            x.unlocks = Math.max(0, Math.min(8, x.unlocks != null ? x.unlocks : (unlockBase[i] || 2)));
            return x;
        });
    }
    function tripDateLabels(offset) {
        var d = tripDate(offset);
        var wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
        var rel = offset === 0 ? '今天' : offset === -1 ? '昨天' : offset === -2 ? '前天' : wd;
        return {
            dateText: (d.getMonth() + 1) + '月' + d.getDate() + '日',
            shortDate: (d.getMonth() + 1) + '.' + d.getDate(),
            relText: rel === wd ? wd : rel + ' · ' + wd,
            relShort: rel,
            heroTag: (offset === 0 ? '今日' : offset === -1 ? '昨日' : (d.getMonth() + 1) + '月' + d.getDate() + '日') + '行程'
        };
    }
    function tripRouteOn() {
        try {
            var a = db.apiSettings || {};
            /* 主 API 配了就能用；如果副 API 勾了「情侣空间行程生成」且填了配置，就走副 API */
            if (a.url && a.key && a.model) return true;
            var sec = a.secondary;
            return !!(sec && sec.enabled && sec.routes && sec.routes.coupleTrip && sec.url && sec.key && sec.model);
        } catch (e) { return false; }
    }
    function tripSecondaryConfig() {
        if (!tripRouteOn() || typeof resolveAuxiliaryApiConfig !== 'function') return null;
        try {
            var cfg = resolveAuxiliaryApiConfig('coupleTrip');
            if (!cfg || !cfg.url || !cfg.key || !cfg.model) return null;
            return cfg;
        } catch (e) { return null; }
    }
    function tripCacheSig(cfg) {
        return String((cfg && cfg.url) || '') + '|' + String((cfg && cfg.model) || '');
    }
    function tripCacheGet(cid, key, sig) {
        try {
            var root = cdata().tripCache || {};
            var map = root[cid];
            var item = map && map[key];
            if (!item || !Array.isArray(item.events) || !item.events.length) return null;
            if (sig && item.sig && item.sig !== sig) return null;
            /* 兼容旧缓存：老版本生成的是整天行程，没有 coveredUntil */
            if (typeof item.coveredUntil !== 'number') item.coveredUntil = 1440;
            if (typeof item.wholeDay !== 'boolean') item.wholeDay = item.coveredUntil >= 1440;
            if (typeof item.updatedAt !== 'number') item.updatedAt = Number(item.generatedAt) || 0;
            return item;
        } catch (e) { return null; }
    }
    function tripCacheSave(cid, key, data) {
        var cs = cdata();
        if (!cs.tripCache || typeof cs.tripCache !== 'object' || Array.isArray(cs.tripCache)) cs.tripCache = {};
        if (!cs.tripCache[cid] || typeof cs.tripCache[cid] !== 'object' || Array.isArray(cs.tripCache[cid])) cs.tripCache[cid] = {};
        var map = cs.tripCache[cid];
        var prev = map[key];
        var now = Date.now();
        map[key] = {
            generatedAt: (prev && prev.generatedAt) || now,
            updatedAt: now,
            sig: data.sig || '',
            events: data.events || [],
            coveredUntil: typeof data.coveredUntil === 'number' ? data.coveredUntil : 1440,
            wholeDay: !!data.wholeDay
        };
        var keys = Object.keys(map);
        if (keys.length > 21) {
            keys.sort(function (a, b) { return (map[a].updatedAt || 0) - (map[b].updatedAt || 0); });
            keys.slice(0, keys.length - 21).forEach(function (k) { delete map[k]; });
        }
        persist();
    }
    /* 什么时候该为某天生成行程：
       - 这天还没有任何记录 → 今天只生成「从起床到现在」，过去的日期生成整天
       - 今天已有记录，但距上次覆盖到的时刻已经过了「报备间隔」分钟以上 → 续写中间那段
       报备间隔可在 情侣空间 → 设置 里改（默认 2 小时，0.5~24） */
    var TRIP_FAIL_COOLDOWN_MS = 10 * 60 * 1000;
    var TRIP_MAX_FAILS_PER_DAY = 2;
    function tripGapHours() {
        var v = 0;
        try { v = Number(cdata().tripGapHours); } catch (e) { v = 2; }
        if (!isFinite(v) || v <= 0) v = 2;
        return Math.max(0.5, Math.min(24, Math.round(v * 2) / 2));
    }
    function tripGapMinutes() { return Math.round(tripGapHours() * 60); }
    function tripGapMode() {
        try { return cdata().tripGapMode === 'ask' ? 'ask' : 'auto'; } catch (e) { return 'auto'; }
    }
    function tripGapLabel() {
        var h = tripGapHours();
        return '聊天时每 ' + (Math.round(h * 10) / 10) + ' 小时';
    }
    function tripPlanTodo(item, isToday, nowMins) {
        if (!item) {
            return isToday
                ? { wholeDay: false, fromMins: 0, toMins: Math.max(1, Math.min(1439, nowMins)) }
                : { wholeDay: true, fromMins: 0, toMins: 1440 };
        }
        if (!isToday) return null;
        var covered = Number(item.coveredUntil) || 0;
        if (covered >= 1440) return null;
        if (nowMins - covered < tripGapMinutes()) return null;
        return { wholeDay: false, fromMins: covered, toMins: Math.min(1439, nowMins) };
    }
    function tripCanRetry(failKey) {
        var s = tripFailed[failKey];
        if (!s) return true;
        if ((s.count || 0) >= TRIP_MAX_FAILS_PER_DAY) return false;
        return Date.now() - (s.at || 0) >= TRIP_FAIL_COOLDOWN_MS;
    }
    function tripMarkFail(failKey) {
        var s = tripFailed[failKey] || { count: 0, at: 0 };
        s.count = (s.count || 0) + 1;
        s.at = Date.now();
        tripFailed[failKey] = s;
    }
    function tripMergeEvents(base, fresh, fromMins, toMins, wholeDay) {
        var out = [];
        (base || []).forEach(function (e) {
            if (!e) return;
            if (!wholeDay && fromMins > 0 && e.m > fromMins) return;
            out.push(e);
        });
        (fresh || []).forEach(function (e) {
            if (!e) return;
            if (e.m > toMins) return;                                    // 还没到的时间不要
            if (!wholeDay && fromMins > 0 && e.m <= fromMins) return;   // 已有记录之前的不要（防重复）
            out.push(e);
        });
        out.sort(function (a, b) { return a.m - b.m; });
        var seen = {}, fin = [];
        out.forEach(function (e) {
            var k = e.m + '|' + (e.place || '');
            if (seen[k]) return;
            seen[k] = 1;
            fin.push(e);
        });
        return fin.slice(0, 40);
    }
    function tripVisibleEvents(item, isToday, nowMins) {
        if (!item || !Array.isArray(item.events)) return null;
        if (!isToday) return item.events;
        return item.events.filter(function (e) { return e && e.m <= nowMins; });
    }
    function tripClipText(v, max) {
        return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 40);
    }
    function tripNumLike(v) {
        if (typeof v === 'number') return isFinite(v) ? v : 0;
        var m = String(v == null ? '' : v).match(/-?\d+(?:\.\d+)?/);
        return m ? Number(m[0]) : 0;
    }
    function tripParseClock(v) {
        if (typeof v === 'number' && isFinite(v)) {
            var n = Math.round(v);
            return n >= 0 && n < 1440 ? n : -1;
        }
        var s = String(v == null ? '' : v).trim();
        if (!s) return -1;
        var m = /(\d{1,2})\s*(?:[:：]|点)\s*(\d{1,2})?/.exec(s);
        if (m) {
            var h = parseInt(m[1], 10);
            var mm = m[2] != null ? parseInt(m[2], 10) : (/点半/.test(s) ? 30 : 0);
            if (h >= 0 && h < 24 && mm >= 0 && mm < 60) return h * 60 + mm;
        }
        m = /^(\d{3,4})$/.exec(s);
        if (m) {
            var v4 = parseInt(m[1], 10);
            var hh = Math.floor(v4 / 100), mi = v4 % 100;
            if (hh >= 0 && hh < 24 && mi >= 0 && mi < 60) return hh * 60 + mi;
        }
        return -1;
    }
    function tripExtractJson(raw) {
        var text = String(raw == null ? '' : raw).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        var candidates = [text];
        var oi = text.indexOf('{'), oj = text.lastIndexOf('}');
        if (oi >= 0 && oj > oi) candidates.push(text.slice(oi, oj + 1));
        var ai = text.indexOf('['), aj = text.lastIndexOf(']');
        if (ai >= 0 && aj > ai) candidates.push(text.slice(ai, aj + 1));
        for (var i = 0; i < candidates.length; i++) {
            var s = candidates[i];
            try { return JSON.parse(s); } catch (e) {}
            try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch (e2) {}
        }
        return null;
    }
    function tripNormalizeAiApps(v) {
        if (!v) return [];
        var list = Array.isArray(v) ? v : [v];
        var out = [], pos = {};
        list.forEach(function (a) {
            var name = '', mins = 0;
            if (Array.isArray(a)) {
                name = a[0];
                mins = tripNumLike(a[1]);
            } else if (a && typeof a === 'object') {
                name = a.name || a.app || a.appName || a.title || a.label || '';
                var rawMin = a.minutes;
                if (rawMin == null) rawMin = a.mins;
                if (rawMin == null) rawMin = a.min;
                if (rawMin == null) rawMin = a.duration;
                if (rawMin == null) rawMin = a.time;
                mins = tripNumLike(rawMin);
            } else if (typeof a === 'string') {
                var mm = /^(.+?)[\s:：\-]*(\d+)\s*(?:分钟|分|min)?$/i.exec(a.trim());
                if (mm) { name = mm[1]; mins = parseInt(mm[2], 10); }
                else { name = a; mins = 5; }
            }
            name = tripClipText(String(name == null ? '' : name).replace(/^["'「【]+|["'」】]+$/g, ''), 16);
            if (!name) return;
            mins = Math.max(1, Math.min(180, Math.round(mins || 5)));
            if (pos[name] != null) out[pos[name]][1] += mins;
            else { pos[name] = out.length; out.push([name, mins]); }
        });
        return out.slice(0, 6);
    }
    function tripParseAiEvents(raw) {
        var parsed = tripExtractJson(raw);
        var list = null;
        if (Array.isArray(parsed)) list = parsed;
        else if (parsed && typeof parsed === 'object') {
            list = parsed.events || parsed.timeline || parsed.itinerary || parsed.items || parsed.list || parsed.data || null;
            if (!list && (parsed.place || parsed.doing || parsed.activity || parsed.location)) list = [parsed];
        }
        if (!Array.isArray(list)) return [];
        var out = [];
        list.forEach(function (x) {
            if (!x || typeof x !== 'object') return;
            var rawTime = x.time != null ? x.time : (x.startTime != null ? x.startTime : (x.m != null ? x.m : x.mins));
            var mins = tripParseClock(rawTime);
            if (mins < 0) mins = Math.min(1410, 420 + out.length * 55);
            var place = tripClipText(x.place || x.location || x.where || x.address || '', 28);
            var doing = tripClipText(x.doing || x.activity || x.content || x.title || x.what || '', 44);
            if (!place && !doing) return;
            if (!place) place = '外出';
            if (!doing) doing = '日常活动';
            var rawDist = x.dist != null ? x.dist : (x.distance != null ? x.distance : x.move);
            var dist = Math.max(0, Math.min(200000, Math.round(tripNumLike(rawDist))));
            var via = tripClipText(x.via || x.transport || x.traffic || '', 10);
            if (dist > 0 && !via) via = '步行';
            var apps = tripNormalizeAiApps(x.apps != null ? x.apps : (x.app != null ? x.app : x.usedApps));
            var rawUnlock = x.unlocks != null ? x.unlocks : (x.unlock != null ? x.unlock : x.unlockCount);
            var unlocks = (rawUnlock === undefined || rawUnlock === null || rawUnlock === '')
                ? (2 + (out.length % 3))
                : Math.max(0, Math.min(30, Math.round(tripNumLike(rawUnlock))));
            out.push({ m: mins, place: place, doing: doing, dist: dist, via: via, apps: apps, unlocks: unlocks });
        });
        out.sort(function (a, b) { return a.m - b.m; });
        return out.slice(0, 24);
    }
    function tripPersonaText(c) {
        var info = c || {};
        var parts = [info.persona, info.description, info.personality, info.background, info.bio, info.identity, info.occupation, info.job, info.setting, info.relationship, info.city, info.location, info.hometown, info.address, info.school, info.workplace, info.dailyRoutine, info.lifestyle, info.habits];
        if (Array.isArray(info.tags)) parts = parts.concat(info.tags);
        else if (info.tags) parts.push(String(info.tags));
        return parts.filter(Boolean).join('\n').slice(0, 3500);
    }
    function tripBuildMessages(offset, c, opts) {
        opts = opts || {};
        var d = tripDate(offset);
        var wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
        var weekend = d.getDay() === 0 || d.getDay() === 6;
        var dateLabel = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + wd + (weekend ? '（周末）' : '（工作日）');
        var charName = nameOf(c) || '角色';
        var profile = tripPersonaProfile(c);
        var pref = [];
        if (profile.games && profile.games.length) pref.push('常玩：' + profile.games.join('、'));
        if (profile.extras && profile.extras.length) pref.push('常用：' + profile.extras.join('、'));
        if (profile.work) pref.push('工作沟通：' + profile.work);
        if (profile.pay) pref.push('支付：' + profile.pay);
        var personaText = tripPersonaText(c);
        var worldText = tripWorldBookText(c);
        var now = new Date();
        var nowMins = now.getHours() * 60 + now.getMinutes();
        var mode = opts.mode === 'today' ? 'today' : 'day';
        var toMins = mode === 'today' ? Math.max(1, Math.min(1439, Number(opts.toMins != null ? opts.toMins : nowMins))) : 1440;
        var fromMins = mode === 'today' ? Math.max(0, Math.min(toMins, Number(opts.fromMins) || 0)) : 0;
        var toText = tripClock(toMins);
        var sys = '你只输出 JSON，不输出任何解释、前后缀或 Markdown 代码块。';
        var user = '请为角色「' + charName + '」生成 ' + dateLabel + ' 这一天的情侣空间手机行程。\n' +
            (personaText ? '\n角色设定：\n' + personaText + '\n' : '') +
            (worldText ? '\n世界书设定（必须遵守）：\n' + worldText.slice(0, 3000) + '\n' : '') +
            (pref.length ? '\n角色偏好：' + pref.join('；') + '\n' : '');
        if (mode === 'today') {
            if (fromMins > 0) {
                var prev = (opts.prevEvents || []).slice(-8).map(function (x) {
                    return tripClock(x.m) + ' ' + (x.place || '') + ' · ' + (x.doing || '');
                }).join('\n');
                user += '\n【今天还没过完】现在是 ' + toText + '。\n' +
                    '今天已经记录到 ' + tripClock(fromMins) + ' 的行程（已经发生，不要重复、不要改写）：\n' + (prev || '（无）') + '\n' +
                    '请接着往下写：只生成 ' + tripClock(fromMins) + ' 之后 到 ' + toText + ' 之间 新发生的行程（2~6 条），第一条的时间要晚于 ' + tripClock(fromMins) + '，最后一条不要晚于 ' + toText + '。' +
                    'dist 是相对上一条地点的移动距离；第一条的 dist 是相对「' + tripClock(fromMins) + ' 所在的上一个地点」的移动距离，没动就填 0。\n';
            } else {
                user += '\n【今天还没过完】现在是 ' + toText + '。只生成从早上起床（约 07:00~09:00）到现在 ' + toText + ' 之间已经发生的行程，绝对不要写 ' + toText + ' 之后的时间点（还没发生）。' +
                    '如果现在还很早（00:00~06:00），就只生成 1 条（还在睡 / 刚醒）。\n';
            }
        } else {
            user += '\n请生成完整一天从起床到睡前的行程。\n';
        }
        if (opts.askText) {
            user += '\n【对方刚在聊天里问你】「' + String(opts.askText).replace(/\s+/g, ' ').slice(0, 200) + '」\n' +
                '对方问的就是这一天的行程。请让这一天的安排跟对方问到的内容对得上（提到的人、地点、事要能在行程里体现），但要像真实的一天，别全都围着那句话转；不要写任何解释或旁白。\n';
        }
        user += '\n输出严格 JSON，格式如下（示例只演示字段格式，禁止照抄示例里的地点、活动和 App）：\n' +
            '{"events":[{"time":"07:10","place":"房间","doing":"起床洗漱","dist":0,"via":"","apps":[["微信",4]],"unlocks":2}]}\n' +
            '\n要求：\n' +
            '0. 行程必须严格属于「' + charName + '」这个角色：按角色设定判断 TA 的身份、职业、居住环境、作息、兴趣、社交圈和当天是工作日还是周末来写；不要把通用上班族/学生模板硬套到所有角色身上，也不要和别的角色用同一套流程。\n' +
            '1. 示例只说明 JSON 字段格式，禁止照抄示例的地点、活动、时间或 App；每个角色的地点、活动、移动路线、App 偏好都要有明显个人特色。\n' +
            '2. events 按时间升序排列；' + (mode === 'today' ? '条数按上面说的，覆盖起床到指定的结束时间。' : '8~14 条，覆盖从早上起床到晚上睡前的完整一天，包含起床、通勤/外出、吃饭、工作/学习或周末活动、回家、睡前等符合人设的日常。') + '\n' +
            '3. time 使用 24 小时制 HH:MM。\n' +
            '4. place 按角色真实生活圈写具体地点，不要只写「家」「外面」这种空泛词；也不要动不动就写地铁 2 号线、公司工位。\n' +
            '5. doing 用一句简短自然的中文描述在该地点的活动，不超过 24 个字，要能看出角色的人设和当天节奏。\n' +
            '6. dist 是相对上一条地点的移动距离（整数米，原地停留为 0）；via 填「步行」「地铁」「公交」「打车」「骑行」「开车」或原地留空，按角色所在地和距离合理选择。\n' +
            '7. apps 是该时段使用的手机 App 及分钟数，最多 4 个，格式 [["App名",分钟数]]；使用真实常见的中文 App 或游戏名，贴合角色偏好；古代/玄幻等没有手机的世界观不要硬塞现代 App，可以填 []。\n' +
            '8. unlocks 是该时段手机解锁次数，1~8 的整数。\n' +
            '9. 只输出合法 JSON，不要输出任何说明文字。';
        return [
            { role: 'system', content: sys },
            { role: 'user', content: user }
        ];
    }
    function tripData(offset, c, aiEvents) {
        var d = tripDate(offset);
        var key = dayKey(d);
        var seed = tripHash(String((c && c.id) || '') + '|' + key);
        var weekend = d.getDay() === 0 || d.getDay() === 6;
        var now = new Date();
        var isToday = key === dayKey(now);
        var nowMins = now.getHours() * 60 + now.getMinutes();
        var profile = tripPersonaProfile(c);
        var useAi = Array.isArray(aiEvents) && aiEvents.length > 0;
        var rawEvents = useAi ? aiEvents : tripTemplate(seed, weekend, profile, c);
        var events = rawEvents.map(function (x) {
            return {
                time: tripClock(x.m),
                mins: x.m,
                place: x.place || '',
                doing: x.doing || '',
                dist: Math.max(0, Math.round(Number(x.dist) || 0)),
                via: x.via || '',
                apps: Array.isArray(x.apps) ? x.apps : [],
                unlocks: Math.max(0, Math.round(Number(x.unlocks) || 0)),
                planned: isToday && x.m > nowMins
            };
        });
        var totalDist = 0;
        var appCount = 0;
        var unlockCount = 0;
        events.forEach(function (e) {
            totalDist += e.dist;
            appCount += e.apps.length;
            unlockCount += e.unlocks;
        });
        var labels = tripDateLabels(offset);
        return {
            dateText: labels.dateText,
            shortDate: labels.shortDate,
            relText: labels.relText,
            relShort: labels.relShort,
            heroTag: labels.heroTag,
            events: events,
            totalDist: totalDist,
            appCount: appCount,
            unlockCount: unlockCount,
            source: useAi ? 'api' : 'local'
        };
    }
    function tripAppsHtml(apps) {
        if (!apps || !apps.length) return '';
        return '<div class="cps-trip-apps">' + apps.map(function (a) {
            return '<span class="cps-trip-app">' + esc(a[0]) + '<i>' + a[1] + ' 分钟</i></span>';
        }).join('') + '</div>';
    }
    function tripAppTone(name) {
        var k = String(name || '');
        if (tripCustomTone[k]) return tripCustomTone[k];
        if (/微信读书/.test(k)) return 'novel';
        if (/微信/.test(k)) return 'wechat';
        if (/抖音/.test(k)) return 'douyin';
        if (/红果/.test(k)) return 'hongguo';
        if (/爱奇艺/.test(k)) return 'iqiyi';
        if (/优酷/.test(k)) return 'youku';
        if (/芒果/.test(k)) return 'mango';
        if (/飞书/.test(k)) return 'ding';
        if (/酷狗|汽水音乐/.test(k)) return 'music';
        if (/淘宝|天猫|京东|拼多多|唯品会/.test(k)) return 'shopping';
        if (/三体|观测站|超话/.test(k)) return 'scifi';
        if (/提瓦特/.test(k)) return 'genshin';
        if (/峡谷日报/.test(k)) return 'game';
        if (/星穹列车/.test(k)) return 'starrail';
        if (/蛋仔乐园/.test(k)) return 'egg';
        if (/海岛战报/.test(k)) return 'peace';
        if (/霍格沃茨|魔法/.test(k)) return 'magic';
        if (/星动力/.test(k)) return 'fandom';
        if (/小红书/.test(k)) return 'xhs';
        if (/网易云/.test(k)) return 'music';
        if (/QQ音乐|qq音乐/.test(k)) return 'qqmusic';
        if (/哔哩|B站|b站/.test(k)) return 'bilibili';
        if (/番茄小说/.test(k)) return 'novel';
        if (/支付宝/.test(k)) return 'alipay';
        if (/钉钉/.test(k)) return 'ding';
        if (/Keep|keep/.test(k)) return 'keep';
        if (/醒图/.test(k)) return 'photo';
        if (/下厨房/.test(k)) return 'food';
        if (/王者/.test(k)) return 'game';
        if (/和平精英|吃鸡/.test(k)) return 'peace';
        if (/蛋仔/.test(k)) return 'egg';
        if (/原神/.test(k)) return 'genshin';
        if (/星穹|崩坏/.test(k)) return 'starrail';
        if (/金铲铲|云顶/.test(k)) return 'tft';
        if (/第五人格/.test(k)) return 'mole';
        if (/光遇/.test(k)) return 'sky';
        if (/恋与深空/.test(k)) return 'love';
        if (/英雄联盟|LOL/.test(k)) return 'game';
        if (/微博/.test(k)) return 'weibo';
        if (/天气/.test(k)) return 'weather';
        return 'app';
    }
    function tripAppIcon(name) {
        var tone = tripAppTone(name);
        var open = '<svg viewBox="0 0 24 24" aria-hidden="true">';
        if (tone === 'wechat') return open + '<path d="M9.3 4.2C5.9 4.2 3.2 6.4 3.2 9.1c0 1.5.8 2.9 2.1 3.8L4.8 14.6l1.9-1c.8.2 1.7.4 2.6.4.3 0 .6 0 .9-.1-.2-.5-.3-1.1-.3-1.7 0-2.9 2.8-5.2 6.3-5.2.3 0 .6 0 .9.1-.8-1.7-3.6-2.9-6.8-2.9z" fill="currentColor"/><path d="M21.4 12.5c0-2.4-2.4-4.3-5.3-4.3s-5.3 1.9-5.3 4.3 2.4 4.3 5.3 4.3c.7 0 1.4-.1 2-.3l1.6.8-.4-1.4c1.3-.8 2.1-1.9 2.1-3.4z" fill="currentColor"/><circle cx="6.6" cy="8" r="1" fill="#22b35e"/><circle cx="11.2" cy="8" r="1" fill="#22b35e"/><circle cx="14.8" cy="11.8" r=".8" fill="#22b35e"/><circle cx="17.8" cy="11.8" r=".8" fill="#22b35e"/></svg>';
        if (tone === 'weather') return open + '<circle cx="9" cy="9" r="4.4" fill="#ffd45c"/><path d="M7.8 18.6h8.4a3.4 3.4 0 0 0 .5-6.8 5.3 5.3 0 0 0-10.1-1.4 4.1 4.1 0 0 0 1.2 8.2z" fill="currentColor"/></svg>';
        if (tone === 'xhs') return open + '<rect x="5.8" y="4.6" width="12.4" height="14.8" rx="2.4" fill="currentColor"/><path d="M12 15.4c-2.3-1.4-3.6-2.5-3.6-4.1 0-1.1.9-1.9 1.9-1.9.7 0 1.3.3 1.7 1 .4-.7 1-1 1.7-1 1 0 1.9.8 1.9 1.9 0 1.6-1.3 2.7-3.6 4.1z" fill="#ff3b4e"/></svg>';
        if (tone === 'music') return open + '<circle cx="12" cy="12" r="7.4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12.7 15.4V8.5l3.7-.9v1.9l-2 .5v5.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="11.1" cy="15.4" r="2" fill="currentColor"/></svg>';
        if (tone === 'ding') return open + '<path d="M4.2 5.4h11.7L14 9.7h4.5l-8.4 9 1.6-5.9H6.5L8.1 7.2H4.2z" fill="currentColor"/></svg>';
        if (tone === 'alipay') return open + '<path d="M5.8 8.2h12.4M12 5.4v4.4M6.6 12.2h10.8c-.8 3.8-3.7 6.2-7.1 6.2-2.6 0-4.4-1.3-4.4-3.3 0-1.9 1.8-3.1 4.5-3.1 3.1 0 6.1 1.9 8.2 4.7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        if (tone === 'weibo') return open + '<path d="M4.4 14.5c0-2.7 3-4.6 5.9-4.6 2.6 0 4.8 1.4 4.8 3.5 0 2.4-2.6 4.4-5.7 4.4-2.9 0-5-1.3-5-3.3z" fill="currentColor"/><circle cx="9.8" cy="14.2" r="1.6" fill="#e64a33"/><path d="M15.3 7.3a4.7 4.7 0 0 1 3.5 4.5M17 4.5a7.5 7.5 0 0 1 4.6 7.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
        if (tone === 'scifi') return open + '<circle cx="12" cy="12" r="4.4" fill="currentColor"/><ellipse cx="12" cy="12" rx="8.2" ry="2.8" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-24 12 12)"/><circle cx="18.6" cy="5.6" r="1" fill="currentColor"/></svg>';
        if (tone === 'magic') return open + '<path d="M15.6 4.6l1.1 2.8 2.8 1.1-2.8 1.1-1.1 2.8-1.1-2.8-2.8-1.1 2.8-1.1z" fill="currentColor"/><path d="M5 19L13.2 10.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
        if (tone === 'fandom') return open + '<path d="M12 18c-4-2.6-6.2-4.5-6.2-7 0-1.8 1.4-3.1 3.1-3.1 1.2 0 2.3.6 3.1 1.7.8-1.1 1.9-1.7 3.1-1.7 1.7 0 3.1 1.3 3.1 3.1 0 2.5-2.2 4.4-6.2 7z" fill="currentColor"/></svg>';
        if (tone === 'hongguo') return open + '<rect x="4.6" y="6.4" width="14.8" height="11" rx="3" fill="currentColor"/><path d="M10.3 9.4l4.5 2.6-4.5 2.6z" fill="#ff5b2e"/><path d="M15.6 4.8c2 .3 3.5 1.6 4.1 3.4-1.4.2-2.8-.1-3.7-1-.8-.7-1-1.5-.4-2.4z" fill="#7bd46a"/></svg>';
        if (tone === 'genshin') return open + '<path d="M12 4.2l1.9 5.2 5.2 1.9-5.2 1.9-1.9 5.2-1.9-5.2-5.2-1.9 5.2-1.9z" fill="currentColor"/><circle cx="12" cy="11.3" r="1.9" fill="#3f6fd8"/><circle cx="18.4" cy="5.6" r="1.1" fill="currentColor"/></svg>';
        if (tone === 'starrail') return open + '<path d="M11 4.2l1.9 5.6 5.6 1.9-5.6 1.9L11 19.2l-1.9-5.6-5.6-1.9 5.6-1.9z" fill="currentColor"/><path d="M18.2 4.8l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor"/></svg>';
        if (tone === 'peace') return open + '<path d="M4.8 13.2a7.2 7.2 0 0 1 14.4 0v1.5H4.8z" fill="currentColor"/><path d="M7.2 14.7h9.6v2.1a1.1 1.1 0 0 1-1.1 1.1H8.3a1.1 1.1 0 0 1-1.1-1.1z" fill="currentColor"/><rect x="9.2" y="10.5" width="5.6" height="2.2" rx="1.1" fill="#3c6e47"/></svg>';
        if (tone === 'egg') return open + '<path d="M12 4.8c3 0 5.4 3.3 5.4 6.8 0 3.3-2.2 5.5-5.4 5.5s-5.4-2.2-5.4-4.9S9 4.8 12 4.8z" fill="currentColor"/><circle cx="10.1" cy="11.6" r="1" fill="#ffb12e"/><circle cx="14" cy="11.6" r="1" fill="#ffb12e"/><path d="M14.4 6.7l1.8-1.5.4 2.1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
        if (tone === 'tft') return open + '<rect x="8.8" y="4.6" width="6.4" height="6.6" rx="1.5" fill="currentColor"/><path d="M12 11.2v7.2M10 18.4h4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
        if (tone === 'mole') return open + '<circle cx="12" cy="12" r="6.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9.9" cy="11.4" r="1.1" fill="currentColor"/><circle cx="14.1" cy="11.4" r="1.1" fill="currentColor"/><path d="M9.4 15.2c1.6 1.1 3.6 1.1 5.2 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
        if (tone === 'sky') return open + '<path d="M4.8 15.6c3.6-5.7 8.3-7.8 14-7.8-.5 4.2-3.6 7.5-8.3 8.6L8.8 19l-.8-2.5z" fill="currentColor"/><circle cx="17.8" cy="5.2" r="1.2" fill="currentColor"/></svg>';
        if (tone === 'love') return open + '<path d="M12 17.4c-3.4-2.3-5.4-4-5.4-6.2 0-1.7 1.3-3 3-3 1 0 1.9.5 2.4 1.3.5-.8 1.4-1.3 2.4-1.3 1.7 0 3 1.3 3 3 0 2.2-2 3.9-5.4 6.2z" fill="currentColor"/><circle cx="18.2" cy="5.8" r="1.2" fill="currentColor"/></svg>';
        if (tone === 'bilibili') return open + '<rect x="4.8" y="8" width="14.4" height="9.6" rx="2.4" fill="currentColor"/><path d="M8.2 5.4l2 2.2M15.8 5.4l-2 2.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M9.2 11.6v2M14.8 11.6v2" stroke="#fb7299" stroke-width="1.5" stroke-linecap="round"/></svg>';
        if (tone === 'novel') return open + '<path d="M6 5.8h10.2A1.8 1.8 0 0 1 18 7.6v10.6H7.8A1.8 1.8 0 0 1 6 16.4z" fill="currentColor"/><path d="M9 9h6M9 12h4.8" fill="none" stroke="#ff6a3d" stroke-width="1.5" stroke-linecap="round"/></svg>';
        if (tone === 'qqmusic') return open + '<path d="M13.2 4.8v9.6a2.7 2.7 0 1 1-1.8-2.5V7.2l5.1-1.1v2l-3.3.7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.3" cy="14.6" r="2.4" fill="currentColor"/></svg>';
        if (tone === 'keep') return open + '<path d="M12 4.5c2.8 2.7 4.4 5 4.4 7.4a4.4 4.4 0 0 1-8.8 0c0-1.2.5-2.3 1.4-3.5.4 1 1 1.6 1.7 1.8-.2-2.1.4-4 1.3-5.7z" fill="currentColor"/></svg>';
        if (tone === 'photo') return open + '<rect x="4.8" y="7" width="14.4" height="11" rx="2.4" fill="currentColor"/><circle cx="12" cy="12.5" r="3" fill="none" stroke="#7d6bf2" stroke-width="1.8"/><rect x="9" y="4.8" width="6" height="3" rx="1.2" fill="currentColor"/></svg>';
        if (tone === 'food') return open + '<path d="M5 11h14c0 4-2.6 6.4-7 6.4S5 15 5 11z" fill="currentColor"/><path d="M8.5 8.6c.8-1.3 2.3-2 3.5-1.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
        if (tone === 'game') return open + '<path d="M5 8l3.2 2.7L12 5.6l3.8 5.1L19 8l-1.4 9.2H6.4z" fill="currentColor"/><path d="M8.2 15.2h7.6" stroke="#c9973e" stroke-width="1.5" stroke-linecap="round"/></svg>';
        if (tone === 'iqiyi') return open + '<rect x="4.6" y="6" width="14.8" height="11.4" rx="2.8" fill="currentColor"/><path d="M10.2 9.4l4.5 2.7-4.5 2.7z" fill="#00be06"/></svg>';
        if (tone === 'youku') return open + '<rect x="4.6" y="6" width="14.8" height="11.4" rx="3.2" fill="currentColor"/><path d="M10.3 9.5l4.4 2.6-4.4 2.6z" fill="#ffffff"/></svg>';
        if (tone === 'mango') return open + '<rect x="4.6" y="6" width="14.8" height="11.4" rx="3" fill="currentColor"/><path d="M10.2 9.4l4.5 2.7-4.5 2.7z" fill="#ffffff"/></svg>';
        if (tone === 'shopping') return open + '<path d="M7 8.2h10l1 11H6z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 8.2a3 3 0 0 1 6 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';        if (tone === 'douyin') return open + '<path d="M14.1 4.4c.4 2.1 1.8 3.4 3.8 3.6V10c-1.5 0-2.8-.5-3.8-1.3v5.2c0 3.1-2 5.1-4.9 5.1-2.5 0-4.4-1.7-4.4-4.2 0-2.4 2-4.2 4.7-4.2.4 0 .7 0 1 .1v2.6c-.3-.1-.6-.2-1-.2-1.2 0-2.1.8-2.1 1.9 0 1 .8 1.8 1.9 1.8 1.3 0 2.2-.9 2.2-2.4V4.4z" fill="currentColor"/></svg>';
        return open + '<rect x="5.8" y="5.8" width="5.4" height="5.4" rx="1.4" fill="currentColor"/><rect x="12.8" y="5.8" width="5.4" height="5.4" rx="1.4" fill="currentColor"/><rect x="5.8" y="12.8" width="5.4" height="5.4" rx="1.4" fill="currentColor"/><rect x="12.8" y="12.8" width="5.4" height="5.4" rx="1.4" fill="currentColor"/></svg>';
    }
    function tripFeedHtml(events, c) {
        var nm = esc(nameOf(c) || 'Ta');
        var prevPlace = '';
        var items = [];
        events.forEach(function (e) {
            items.push({ tone: 'plain', ico: IC.pin, txt: nm + '在' + esc(e.place) });
            items.push({ tone: 'activity', ico: IC.history, txt: nm + esc(e.doing) });
            if (e.dist > 0) {
                var from = String(prevPlace || '上一站').split(' · ')[0];
                items.push({ tone: 'plain', ico: IC.route, txt: nm + '离开了' + esc(from) + '，' + (e.via ? esc(e.via) + ' ' : '') + tripNum(e.dist) + ' 米' });
            }
            if (e.unlocks > 0) {
                items.push({ tone: 'device', ico: IC.unlock, txt: nm + '解锁了手机 ' + e.unlocks + ' 次' });
            }
            (e.apps || []).forEach(function (a) {
                var tone = tripAppTone(a[0]);
                items.push({
                    tone: tone,
                    ico: tripAppIcon(a[0]),
                    txt: nm + '打开了' + esc(a[0]) + '，使用时长' + a[1] + '分钟'
                });
            });
            prevPlace = e.place;
        });
        return '<div class="cps-trip-feed" data-trip-feed>' + items.map(function (it) {
            return '<div class="cps-trip-feed-pill">' +
                '<span class="cps-act-ico tone-' + it.tone + '">' + it.ico + '</span>' +
                '<span class="cps-act-txt">' + it.txt + '</span>' +
                '</div>';
        }).join('') + '</div>';
    }
    function tripHeaderHtml(data) {
        return '<header class="cps-subhead cps-trip-tophead">' +
            '<button class="cps-trip-viewbtn" data-act="trip-style" aria-label="切换显示样式">' +
            (tripView === 'feed' ? IC.list + '<span>时间线</span>' : IC.chat + '<span>动态</span>') +
            '</button>' +
            '<div class="cps-subtitle">行程</div>' +
            '<div class="cps-trip-switch">' +
            '<button class="cps-trip-switch-btn" data-act="trip-day" data-delta="-1" aria-label="前一天">' + IC.back + '</button>' +
            '<div class="cps-trip-switch-date"><b>' + esc(data.relShort) + '</b><i>' + esc(data.shortDate) + '</i></div>' +
            '<button class="cps-trip-switch-btn" data-act="trip-day" data-delta="1" aria-label="后一天"' + (tripOffset >= 0 ? ' disabled' : '') + '>' + IC.arrow + '</button>' +
            '</div>' +
            '</header>';
    }
    function tripLoadingHtml(data) {
        return tripHeaderHtml(data) +
            '<div class="cps-trip-scroll" data-trip-scroll>' +
            '<div class="cps-trip-loading"><span class="cps-trip-spinner" aria-hidden="true"></span><span>生成中…</span></div>' +
            '</div>';
    }
    function tripIsCurrentView(cid, key) {
        if (!state.root || !state.root.classList.contains('in') || subMode !== 'trips') return false;
        var cur = findChar();
        if (!cur || cur.id !== cid) return false;
        return dayKey(tripDate(tripOffset)) === key;
    }
    function tripNowMins() { var n = new Date(); return n.getHours() * 60 + n.getMinutes(); }
    function renderTrips() {
        var sub = state.root && state.root.querySelector('[data-sub]');
        if (!sub) return;
        var c = findChar();
        if (!c) return;
        subMode = 'trips';
        var offset = tripOffset;
        var key = dayKey(tripDate(offset));
        var routeOn = tripRouteOn();
        var cfg = routeOn ? tripSecondaryConfig() : null;
        var aiEvents = null;
        if (routeOn && cfg) {
            var sig = tripCacheSig(cfg);
            var item = tripCacheGet(c.id, key, sig);
            var isToday = offset === 0;
            var nowMins = tripNowMins();
            /* 点击行程只展示已有缓存；不在这里主动调 API 生成，刷新由聊天触发 */
            if (!item && tripPending[c.id + '|' + key + '|' + sig]) {
                sub.innerHTML = tripLoadingHtml(tripDateLabels(offset));
                syncChrome();
                return;
            }
            aiEvents = item ? (isToday ? tripVisibleEvents(item, true, nowMins) : item.events) : null;
        }
        var data = tripData(offset, c, aiEvents);
        var rows = data.events.map(function (e) {
            var move = e.dist > 0
                ? '<span class="cps-trip-mi">' + IC.route + (e.via ? esc(e.via) + ' ' : '') + tripNum(e.dist) + ' 米</span>'
                : '<span class="cps-trip-mi is-stay">' + IC.route + '原地停留</span>';
            return '<div class="cps-trip-row" data-time="' + e.time + '">' +
                '<div class="cps-trip-time">' + e.time + '</div>' +
                '<div class="cps-trip-axis" aria-hidden="true"><i></i></div>' +
                '<div class="cps-trip-body">' +
                '<div class="cps-trip-head"><b>' + esc(e.doing) + '</b></div>' +
                '<div class="cps-trip-meta"><span class="cps-trip-mi">' + IC.pin + esc(e.place) + '</span>' + move + '</div>' +
                tripAppsHtml(e.apps) +
                '</div>' +
                '</div>';
        }).join('');
        sub.innerHTML = tripHeaderHtml(data) +
            '<div class="cps-trip-scroll" data-trip-scroll>' +
            '<div class="cps-trip-bento">' +
            '<div class="cps-trip-bento-dark">' +
            '<div class="cps-trip-bento-top"><span>全天移动</span><span>' + esc(data.shortDate) + '</span></div>' +
            '<div class="cps-trip-bento-num"><b>' + tripNum(data.totalDist) + '</b><em>米</em></div>' +
            '</div>' +
            '<div class="cps-trip-bento-side">' +
            '<div class="cps-trip-bento-tile"><span class="cps-trip-bento-ico">' + IC.unlock + '</span><div><b>' + data.unlockCount + '<em>次</em></b><span>手机解锁</span></div></div>' +
            '<div class="cps-trip-bento-tile"><span class="cps-trip-bento-ico">' + IC.device + '</span><div><b>' + data.appCount + '<em>次</em></b><span>打开 App</span></div></div>' +
            '</div>' +
            '</div>' +
            '<div class="cps-trip-listhead"><b>' + (tripView === 'feed' ? '动态' : '时间线') + '</b></div>' +
            (tripView === 'feed' ? tripFeedHtml(data.events, c) : '<div class="cps-trip-list">' + rows + '</div>') +
            '</div>';
        var sc = sub.querySelector('[data-trip-scroll]');
        if (sc) sc.scrollTop = 0;
        syncChrome();
    }
    function openTrips() {
        var sub = state.root && state.root.querySelector('[data-sub]');
        if (!sub) return;
        sub.classList.add('cps-trips');
        tripOffset = 0;
        renderTrips();
        requestAnimationFrame(function () { requestAnimationFrame(function () { sub.classList.add('on'); }); });
    }

    function closeSub(now) {
        var sub = state.root && state.root.querySelector('[data-sub]');
        if (!sub) return;
        var wasSettings = subMode !== '';
        subMode = '';
        sub.classList.remove('on');
        sub.classList.remove('cps-trips');
        if (wasSettings) syncChrome();
        if (now) { sub.innerHTML = ''; return; }
        setTimeout(function () { if (sub && !sub.classList.contains('on')) sub.innerHTML = ''; }, 300);
    }

    /* ---------------- 设置：切换 / 邀请好友开通 / 解除绑定 ---------------- */
    function renderSettings() {
        var sub = state.root && state.root.querySelector('[data-sub]');
        if (!sub) return;
        sub.classList.remove('cps-trips');
        subMode = 'settings';
        var cs = store();
        var bound = listBound();
        var items = bound.map(function (x) {
            var on = x.id === cs.charId;
            return '<button class="cps-set-item' + (on ? ' on' : '') + '" data-act="switch-space" data-id="' + esc(x.id) + '">' +
                '<span class="cps-set-avatar">' + avHtml(x) + '</span>' +
                '<span class="cps-set-name">' + esc(nameOf(x) || '未命名') + '</span>' +
                (on ? '<span class="cps-set-cur">当前</span>' : '<span class="cps-set-radio" aria-hidden="true"></span>') +
                '</button>';
        }).join('');
        sub.innerHTML =
            '<header class="cps-subhead">' +
            '<button class="cps-ibtn" data-act="sub-back" aria-label="返回">' + IC.back + '</button>' +
            '<div class="cps-subtitle">设置</div>' +
            '<span class="cps-subact cps-subact-ghost" aria-hidden="true"></span>' +
            '</header>' +
            '<div class="cps-set-scroll">' +
            '<div class="cps-set-label">切换</div>' +
            '<div class="cps-set-list">' + items + '</div>' +
            '<button class="cps-set-row" data-act="trip-gap-open">' +
            '<span class="cps-set-ico">' + IC.history + '</span><span class="cps-set-rowtx">行程报备</span>' +
            '<span class="cps-set-val">' + esc(tripGapLabel()) + '</span>' + IC.arrow +
            '</button>' +
            '<button class="cps-set-row" data-act="invite-open">' +
            '<span class="cps-set-ico">' + IC.userPlus + '</span><span class="cps-set-rowtx">邀请好友开通</span>' + IC.arrow +
            '</button>' +
            '<button class="cps-set-row cps-set-danger" data-act="unbind">' +
            '<span class="cps-set-ico">' + IC.unlink + '</span><span class="cps-set-rowtx">解除绑定</span>' + IC.arrow +
            '</button>' +
            '</div>';
        syncChrome();
    }
    function openSettings() {
        var sub = state.root && state.root.querySelector('[data-sub]');
        if (!sub) return;
        renderSettings();
        requestAnimationFrame(function () { requestAnimationFrame(function () { sub.classList.add('on'); }); });
    }
    function openTripGapModal() {
        var cur = tripGapHours();
        var picks = [1, 2, 3, 4, 6, 8, 12].map(function (h) {
            return '<button class="cps-tripgap-chip' + (Math.abs(h - cur) < 0.01 ? ' on' : '') + '" data-act="trip-gap-pick" data-h="' + h + '">' + h + ' 小时</button>';
        }).join('');
        openModal('<div class="cpsi-modal cps-cmodal cps-tripgap-modal" role="dialog" aria-modal="true">' +
            '<div class="cpsi-mtop"><h1 class="cpsi-sec-t">Report</h1><span class="cpsi-kao" aria-hidden="true">行程报备</span></div>' +
            '<div class="cpsi-rule" aria-hidden="true"><span>✧</span></div>' +
            '<div class="cps-anniv-form">' +
            '<div class="cps-tripgap-hours">' +
            '<div class="cps-anniv-field"><label>聊天更新间隔（小时）</label>' +
            '<input class="cps-cmodal-inp cps-anniv-inp" type="number" inputmode="decimal" data-trip-gap-input min="0.5" max="24" step="0.5" value="' + esc(String(Math.round(cur * 10) / 10)) + '"></div>' +
            '<div class="cps-tripgap-chips">' + picks + '</div>' +
            '</div>' +
            '<div class="cpsi-acts">' +
            '<button class="cpsi-btn" data-act="modal-close">取消</button>' +
            '<button class="cpsi-btn primary" data-act="trip-gap-save">保存</button>' +
            '</div>' +
            '</div>' +
            '</div>');
    }
    function saveTripGap() {
        var root = state.root;
        if (!root) { closeModal(); return; }
        var inp = root.querySelector('[data-trip-gap-input]');
        var raw = inp ? String(inp.value || '').trim() : '';
        var v = Number(raw);
        if (!isFinite(v) || v <= 0) { toast('0.5 ~ 24 小时'); return; }
        v = Math.max(0.5, Math.min(24, Math.round(v * 2) / 2));
        var cs = cdata();
        cs.tripGapHours = v;
        delete cs.tripGapMode;
        persist();
        closeModal();
        renderSettings();
        toast('已保存');
    }
    function openModal(html) {
        var m = state.root && state.root.querySelector('[data-cps-modal]');
        if (!m) return;
        m.innerHTML = '<div class="cps-modal-bg" data-act="modal-close"></div>' + html;
        m.classList.add('on');
    }
    function closeModal() {
        var m = state.root && state.root.querySelector('[data-cps-modal]');
        if (!m) return;
        m.classList.remove('on');
        m.innerHTML = '';
    }

    function openCouponSettings(id) {
        var cp = couponById(id);
        if (!cp) return;
        openModal('<div class="cpsi-modal cps-cmodal cps-cset" role="dialog" aria-modal="true">' +
            '<div class="cpsi-mtop"><h1 class="cpsi-sec-t">Settings</h1><span class="cpsi-kao" aria-hidden="true">' + esc(cp.title || '情侣券') + '</span></div>' +
            '<div class="cpsi-rule" aria-hidden="true"><span>✧</span></div>' +
            '<p class="cps-cmodal-t">券设置</p>' +
            '<div class="cps-cset-acts">' +
            '<button class="cps-glass-act" data-act="coupon-cover" data-cid="' + esc(cp.id) + '">更换图片</button>' +
            '<button class="cps-glass-act cps-glass-act-ghost" data-act="modal-close">取消</button>' +
            '</div>' +
            '</div>');
    }
    function openAnnivModal(id) {
        var cs = store();
        var list = Array.isArray(cs.anniversaries) ? cs.anniversaries : [];
        var item = id ? list.filter(function (x) { return x && x.id === id; })[0] : null;
        var date = item ? String(item.date || '') : dayKey();
        var repeat = item ? item.repeat !== false : true;
        openModal('<div class="cpsi-modal cps-cmodal cps-anniv-modal" role="dialog" aria-modal="true">' +
            '<div class="cpsi-mtop"><h1 class="cpsi-sec-t">Anniversary</h1><span class="cpsi-kao" aria-hidden="true">' + (item ? '编辑' : '新增') + '</span></div>' +
            '<div class="cpsi-rule" aria-hidden="true"><span>✧</span></div>' +
            '<div class="cps-anniv-form">' +
            '<div class="cps-anniv-field"><label>名称</label>' +
            '<input class="cps-cmodal-inp cps-anniv-inp" data-anniv-title maxlength="12" placeholder="比如：生日、第一次见面" value="' + esc(item ? item.title || '' : '') + '"></div>' +
            '<div class="cps-anniv-field"><label>日期</label>' +
            '<input class="cps-cmodal-inp cps-anniv-inp cps-anniv-dateinp" type="date" data-anniv-date value="' + esc(date) + '"></div>' +
            '<label class="cps-anniv-repeat"><span>每年重复</span><input type="checkbox" data-anniv-repeat' + (repeat ? ' checked' : '') + '><i class="cps-anniv-switch" aria-hidden="true"></i></label>' +
            '<div class="cpsi-acts">' +
            '<button class="cpsi-btn" data-act="modal-close">取消</button>' +
            '<button class="cpsi-btn primary" data-act="anniv-save" data-id="' + esc(item ? item.id : '') + '">保存</button>' +
            '</div>' +
            (item ? '<button class="cps-anniv-del" data-act="anniv-delete" data-id="' + esc(item.id) + '">删除纪念日</button>' : '') +
            '</div>' +
            '</div>');
    }
    function saveAnniv(id) {
        var root = state.root;
        if (!root) return;
        var titleEl = root.querySelector('[data-anniv-title]');
        var dateEl = root.querySelector('[data-anniv-date]');
        var repeatEl = root.querySelector('[data-anniv-repeat]');
        var title = String(titleEl ? titleEl.value : '').trim().slice(0, 12);
        var date = String(dateEl ? dateEl.value : '').trim();
        if (!title) { toast('写个纪念日名称'); if (titleEl) titleEl.focus(); return; }
        if (!annivParse(date)) { toast('选一下日期'); if (dateEl) dateEl.focus(); return; }
        var repeat = !!(repeatEl && repeatEl.checked);
        var cs = store();
        if (!Array.isArray(cs.anniversaries)) cs.anniversaries = [];
        if (id) {
            var hit = false;
            cs.anniversaries.forEach(function (it) {
                if (it && it.id === id) { it.title = title; it.date = date; it.repeat = repeat; hit = true; }
            });
            if (!hit) return;
        } else {
            cs.anniversaries.push({
                id: 'anniv_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                title: title, date: date, repeat: repeat, createdAt: Date.now()
            });
        }
        persist();
        closeModal();
        renderPanel();
        toast(id ? '纪念日已更新' : '纪念日已添加');
    }
    function deleteAnniv(id) {
        var cs = store();
        if (!Array.isArray(cs.anniversaries)) return;
        cs.anniversaries = cs.anniversaries.filter(function (it) { return !it || it.id !== id; });
        persist();
        closeModal();
        renderPanel();
        toast('纪念日已删除');
    }
    function addAnnivFromChat(title, ts, charId) {
        var t = String(title || '').trim().slice(0, 12);
        if (!t) return null;
        var cs = cdata();
        var spaces = ensureSpaces(cs);
        var cid = String(charId || cs.charId || '');
        var sp = cid && spaces && spaces[cid];
        if (!sp) return null;
        var list = Array.isArray(sp.anniversaries) ? sp.anniversaries
            : ((cs.charId === cid && Array.isArray(cs.anniversaries)) ? cs.anniversaries : []);
        var hit = list.filter(function (it) { return it && it.title === t; })[0];
        if (hit) return hit;
        var n = Number(ts || 0);
        if (n > 0 && n < 1e12) n *= 1000;
        var d = n ? new Date(n) : new Date();
        if (isNaN(d.getTime())) d = new Date();
        var item = {
            id: 'anniv_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            title: t, date: dayKey(d), repeat: false, createdAt: Date.now()
        };
        list.push(item);
        sp.anniversaries = list;
        if (cs.charId === cid) cs.anniversaries = list;
        persist();
        if (state.root && state.root.classList.contains('in') && pageTab === 'anniv' && cs.charId === cid) {
            try { renderPanel(); } catch (e) { /* ignore */ }
        }
        return item;
    }
    function openUseModal(id) {
        var cp = couponById(id);
        if (!cp) return;
        if (isCouponExpired(cp)) { toast('这张券已经过期了'); renderPanel(); return; }
        var c = findChar();
        var nm = esc(nameOf(c) || 'TA');
        openModal('<div class="cpsi-modal cps-cmodal" role="dialog" aria-modal="true">' +
            '<div class="cpsi-mtop"><h1 class="cpsi-sec-t">Redeem</h1><span class="cpsi-kao" aria-hidden="true">' + esc(cp.title) + '</span></div>' +
            '<div class="cpsi-rule" aria-hidden="true"><span>✧</span></div>' +
            '<p class="cps-cmodal-t">兑现这张券？</p>' +
            '<input class="cps-cmodal-inp" data-use-note maxlength="60" placeholder="想对 ' + nm + ' 说（选填）">' +
            '<div class="cpsi-acts">' +
            '<button class="cpsi-btn ghost" data-act="modal-close">取消</button>' +
            '<button class="cpsi-btn primary" data-act="coupon-use-confirm" data-cid="' + esc(cp.id) + '">确认兑现</button>' +
            '</div>' +
            '</div>');
    }
    function confirmUse(id) {
        var cp = couponById(id);
        if (!cp) return;
        if (isCouponExpired(cp)) { toast('这张券已经过期了'); closeModal(); renderPanel(); return; }
        var inp = state.root && state.root.querySelector('[data-use-note]');
        cp.status = 'used';
        cp.usedAt = Date.now();
        cp.usedNote = inp ? String(inp.value || '').trim() : '';
        persist();
        closeModal();
        couponTab = 'used';
        renderPanel();
        toast('已兑现，' + (nameOf(charById(cp.charId)) || 'TA') + ' 来啦');
        try { if (window.CoupleCouponCard) window.CoupleCouponCard.paint(); } catch (e) { /* ignore */ }
        redeemCouponToChat(cp);
    }
    /* 兑现后把这张券变成一条用户消息送到聊天里，并让角色接着回：
       不是只改个“已兑现”状态，角色要在回复里真的把券上的事做到。 */
    function redeemCouponToChat(cp) {
        if (!cp || cp.from !== 'ta') return;
        var c = charById(cp.charId) || findChar();
        if (!c || c.friendRemoved) return;
        if (!Array.isArray(c.history)) c.history = [];
        var nm = (c && c.myName) || meName() || '我';
        var note = String(cp.usedNote || '').trim().slice(0, 80);
        var title = cp.title || '情侣券';
        var body = '我兑现了你送的「' + title + '」' + (note ? '：' + note : '');
        var content = '[' + nm + '的消息：' + body + ']';
        var now = Date.now();
        var msg = {
            id: 'msg_' + now + '_' + Math.random().toString(36).slice(2, 5),
            role: 'user',
            content: content,
            parts: [{ type: 'text', text: content }],
            timestamp: now,
            couponRedeem: true,
            couponId: cp.id,
            couponTitle: title,
            couponNote: note
        };
        c.history.push(msg);
        persist();
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
        setTimeout(function () {
            close();
            try { window.currentChatId = c.id; window.currentChatType = 'private'; } catch (e) { /* ignore */ }
            try {
                if (typeof window.updateCustomBubbleStyle === 'function') {
                    window.updateCustomBubbleStyle(c.id, c.customBubbleCss, c.useCustomBubbleCss);
                }
            } catch (e) { /* ignore */ }
            if (!document.getElementById('message-area') && typeof window.injectChatRoomHtml === 'function') {
                try { window.injectChatRoomHtml(); } catch (e) { /* ignore */ }
            }
            if (typeof window.openChatRoom === 'function') window.openChatRoom(c.id, 'private');
            setTimeout(function () {
                try { if (window.CoupleCouponCard) window.CoupleCouponCard.paint(); } catch (e) { /* ignore */ }
                if (typeof getAiReply !== 'function') return;
                if (typeof isGenerating !== 'undefined' && isGenerating) return;
                getAiReply(c.id, 'private', false);
            }, 320);
        }, 340);
    }

    function compressImage(file, maxSide, cb) {
        var reader = new FileReader();
        reader.onload = function () {
            var img = new Image();
            img.onload = function () {
                try {
                    var raw = String(reader.result || '');
                    var keepAlpha = /^data:image\/(png|webp|gif|svg\+xml)/i.test(raw) || /png|webp|gif|svg/i.test(String(file.type || ''));
                    if (keepAlpha && raw.length < 260000) { cb(raw); return; }
                    var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                    var s = Math.min(1, maxSide / Math.max(w, h));
                    var cv = document.createElement('canvas');
                    cv.width = Math.max(1, Math.round(w * s));
                    cv.height = Math.max(1, Math.round(h * s));
                    var ctx = cv.getContext('2d');
                    if (!keepAlpha) {
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, cv.width, cv.height);
                    }
                    ctx.drawImage(img, 0, 0, cv.width, cv.height);
                    if (keepAlpha) {
                        var out = cv.toDataURL('image/webp', 0.86);
                        if (out.indexOf('data:image/webp') !== 0) out = cv.toDataURL('image/png');
                        cb(out);
                    } else {
                        cb(cv.toDataURL('image/jpeg', 0.82));
                    }
                } catch (err) { cb(String(reader.result || '')); }
            };
            img.onerror = function () { toast('图片读不出来'); };
            img.src = String(reader.result || '');
        };
        reader.onerror = function () { toast('图片读不出来'); };
        reader.readAsDataURL(file);
    }

    function openDiy() {
        state.diy = { title: '', image: '', validDays: 0, customOpen: false, customDays: '3' };
        renderDiy();
    }
    function diyPreviewCp() {
        var d = state.diy || {};
        var title = String(d.title || '').trim();
        return { id: '', title: title || '券名', from: 'me', status: 'accepted', image: d.image || '', validDays: validDaysOf(d) };
    }
    function presetRowsHtml(d) {
        var list = Array.isArray(store().couponPresets) ? store().couponPresets : [];
        if (!list.length) return '';
        return '<div class="cps-diy-sec">预设</div>' +
            '<div class="cps-preset-row">' +
            list.map(function (p) {
                var on = p.image === d.image ? ' on' : '';
                return '<button class="cps-preset' + on + '" data-act="diy-preset" data-id="' + esc(p.id) + '" aria-label="使用预设 ' + esc(p.title || '券名') + '">' +
                    '<span class="cps-preset-img"><img loading="lazy" decoding="async" src="' + esc(p.image) + '" alt="" draggable="false"></span>' +
                    '<span class="cps-preset-name">' + esc(p.title || '券名') + '</span>' +
                    '</button>';
            }).join('') +
            '</div>';
    }
    function renderDiy() {
        var sub = state.root && state.root.querySelector('[data-sub]');
        if (!sub || !state.diy) return;
        subMode = 'diy';
        var d = state.diy;
        var c = findChar();
        var nm = esc(nameOf(c) || 'TA');
        var daysVal = validDaysOf(d);
        var isCustom = !!d.customOpen || (daysVal !== 0 && daysVal !== 1 && daysVal !== 7);
        var customVal = isCustom ? String(d.customDays || '') : String(daysVal || 3);
        var vp = function (key, label) {
            var on = key === 'custom' ? isCustom : (!isCustom && daysVal === Number(key));
            return '<button class="cps-vpill' + (on ? ' on' : '') + '" data-act="diy-valid" data-days="' + key + '">' + label + '</button>';
        };
        sub.innerHTML =
            '<header class="cps-subhead">' +
            '<button class="cps-ibtn" data-act="sub-back" aria-label="返回">' + IC.back + '</button>' +
            '<div class="cps-subtitle">做一张券</div>' +
            '<span class="cps-subact cps-subact-ghost" aria-hidden="true"></span>' +
            '</header>' +
            '<div class="cps-diy-scroll">' +
            '<div class="cps-diy-preview" data-diy-preview>' + couponFace(diyPreviewCp(), { action: '', meta: '有效期 · ' + couponValidText(daysVal) }) + '</div>' +
            presetRowsHtml(d) +
            '<div class="cps-diy-sec">图片</div>' +
            '<div class="cps-uploadrow">' +
            '<input type="file" accept="image/*" class="cps-file" data-diy-file>' +
            '<button class="cps-uploadbtn" data-act="diy-upload">' + (d.image ? '换一张' : '上传图片') + '</button>' +
            (d.image ? '<button class="cps-uploadbtn ghost" data-act="diy-img-remove">移除</button>' : '') +
            '</div>' +
            '<div class="cps-diy-sec">券名</div>' +
            '<div class="cps-form">' +
            '<label class="cps-field2"><span>券名</span><input data-diy-field="title" maxlength="8" value="' + esc(d.title) + '" placeholder="给这张券起个名字"></label>' +
            '</div>' +
            '<div class="cps-diy-sec">有效期</div>' +
            '<div class="cps-diy-valid">' +
            vp('0', '永久') + vp('1', '1 天') + vp('7', '7 天') + vp('custom', '自定义') +
            '</div>' +
            (isCustom ? '<div class="cps-diy-custom"><input type="number" inputmode="numeric" min="1" max="3650" data-diy-field="customDays" value="' + esc(customVal) + '" placeholder="天数"><span>天</span></div>' : '') +
            '<div class="cps-diy-foot"><button class="cps-diy-send" data-act="diy-send"' + (String(d.title || '').trim() && d.image ? '' : ' disabled') + '>送给 ' + nm + '</button></div>' +
            '</div>';
    }
    function updateDiyPreview() {
        var sub = state.root && state.root.querySelector('[data-sub]');
        if (!sub || !state.diy) return;
        var prev = sub.querySelector('[data-diy-preview]');
        if (prev) prev.innerHTML = couponFace(diyPreviewCp(), { action: '', meta: '有效期 · ' + couponValidText(validDaysOf(state.diy)) });
        var send = sub.querySelector('[data-act="diy-send"]');
        if (send) send.disabled = !(String(state.diy.title || '').trim() && state.diy.image);
    }
    function saveDiy() {
        var d = state.diy;
        if (!d) return;
        var title = String(d.title || '').trim().slice(0, 8);
        if (!d.image) { toast('先上传一张图片'); return; }
        if (!title) { toast('先写个券名'); return; }
        var days = 0;
        if (d.customOpen) {
            var cd = parseInt(String(d.customDays || ''), 10);
            if (!(cd > 0)) { toast('先填有效期天数'); return; }
            days = Math.min(3650, cd);
        } else {
            days = validDaysOf(d);
        }
        var c = findChar();
        if (!c) { toast('还没有绑定'); return; }
        var cs = store();
        ensureCoupons(cs, c);
        var now = Date.now();
        var cp = {
            id: 'cp_' + now.toString(36) + Math.random().toString(36).slice(2, 5),
            charId: c.id,
            title: title,
            from: 'me',
            status: 'pending',
            createdAt: now,
            validDays: days,
            expiresAt: days ? now + days * 86400000 : 0,
            image: d.image || ''
        };
        cs.coupons.unshift(cp);
        if (!Array.isArray(cs.couponPresets)) cs.couponPresets = [];
        cs.couponPresets = cs.couponPresets.filter(function (p) { return p && p.image !== cp.image; });
        cs.couponPresets.unshift({
            id: 'cpp_' + now.toString(36) + Math.random().toString(36).slice(2, 5),
            title: title,
            image: cp.image,
            createdAt: now
        });
        if (cs.couponPresets.length > COUPON_MAX_PRESETS) cs.couponPresets.length = COUPON_MAX_PRESETS;
        couponTab = 'out';
        persist();
        closeModal();
        sendCouponToChat(cp, c);
    }
    function sendCouponToChat(cp, c) {
        if (!Array.isArray(c.history)) c.history = [];
        var content = '[' + meName() + '送了一张情侣券：' + cp.title + ']';
        var msg = {
            id: 'msg_' + Date.now(),
            role: 'user',
            content: content,
            parts: [{ type: 'text', text: content }],
            timestamp: Date.now(),
            couponCard: true,
            couponId: cp.id,
            couponFrom: 'me'
        };
        c.history.push(msg);
        persist();
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
        toast('券已经送给 ' + (nameOf(c) || 'TA') + ' 了');
        setTimeout(function () {
            close();
            try { window.currentChatId = c.id; window.currentChatType = 'private'; } catch (e) { /* ignore */ }
            try {
                if (typeof window.updateCustomBubbleStyle === 'function') {
                    window.updateCustomBubbleStyle(c.id, c.customBubbleCss, c.useCustomBubbleCss);
                }
            } catch (e) { /* ignore */ }
            if (!document.getElementById('message-area') && typeof window.injectChatRoomHtml === 'function') {
                try { window.injectChatRoomHtml(); } catch (e) { /* ignore */ }
            }
            if (typeof window.openChatRoom === 'function') window.openChatRoom(c.id, 'private');
            setTimeout(function () { try { if (window.CoupleCouponCard) window.CoupleCouponCard.paint(); } catch (e) { /* ignore */ } }, 90);
            setTimeout(function () { try { if (window.CoupleCouponCard) window.CoupleCouponCard.paint(); } catch (e) { /* ignore */ } }, 420);
        }, 340);
    }

    /* 角色送券：券名从聊天内容里取（优先「」引号或 xx券），默认封面留空，可在情侣空间里换图 */
    function couponTitleFromChat(text) {
        var s = String(text || '').replace(/<[^>]*>/g, '').replace(/\[[^\]]*\]/g, ' ').trim();
        if (!s) return '情侣券';
        var m = /[「『“"]([^」』”"]{1,8})[」』”"]/.exec(s);
        if (m && /券/.test(m[1])) return m[1].trim().slice(0, 8);
        var m2 = /([\u4e00-\u9fa5A-Za-z0-9]{1,6}券)/.exec(s);
        if (m2) return m2[1].slice(0, 8);
        if (m) return m[1].trim().slice(0, 8);
        var first = s.split(/[，。！？,.!?\n；;~～]/).map(function (x) { return x.trim(); }).filter(Boolean)[0] || '';
        first = first.replace(/^(那|就|今天|明天|乖|宝贝|宝宝|好呀|好的)[，,、\s]*/, '');
        return (first || '情侣券').slice(0, 8);
    }
    function couponCleanTitle(raw) {
        var s = String(raw || '').replace(/[\s，。！？、,.!?：:；;~～"'“”‘’「」『』<>]/g, '');
        s = s.replace(/^(?:那就|就|先|再|奖励你|补偿你|给你一张|送你一张|送一张|来一张|来张|一张|这张|这是|给你|送你)/, '');
        var m = /([\u4e00-\u9fa5A-Za-z0-9]{1,6}券)/.exec(s);
        if (m) return m[1].slice(0, 8);
        return s.slice(0, 8);
    }
    function receiveCoupon(charId, chatText, opts) {
        opts = opts || {};
        var c = charById(charId);
        if (!c) return null;
        var cs = store();
        if (!cs.spaces || !cs.spaces[charId]) return null;
        if (cs.charId !== charId) {
            syncActive(cs);
            loadSpaceToActive(cs, charId);
        }
        ensureCoupons(cs, c);
        var raw = String(chatText || '').replace(/<[^>]*>/g, '').trim();
        var title = String(opts.title || '').trim().slice(0, 8) || couponTitleFromChat(raw);
        var days = validDaysOf({ validDays: opts.validDays });
        var now = Date.now();
        var cp = {
            id: 'cp_' + now.toString(36) + Math.random().toString(36).slice(2, 5),
            charId: charId,
            title: title,
            from: 'ta',
            status: 'accepted',
            createdAt: now,
            validDays: days,
            expiresAt: days ? now + days * 86400000 : 0,
            image: opts.image || '',
            sourceText: raw.slice(0, 160),
            defaultFace: !opts.image
        };
        cs.coupons.unshift(cp);
        var content = '[' + (nameOf(c) || 'TA') + '送了一张情侣券：' + title + ']';
        var msg = {
            id: 'msg_' + now + '_' + Math.random().toString(36).slice(2, 5),
            role: 'assistant',
            content: content,
            parts: [{ type: 'text', text: content }],
            timestamp: now,
            couponCard: true,
            couponId: cp.id,
            couponFrom: 'ta',
            coupleCharId: charId
        };
        if (!Array.isArray(c.history)) c.history = [];
        c.history.push(msg);
        persist();
        try {
            if (window.currentChatId === charId && typeof window.addMessageBubble === 'function') {
                window.addMessageBubble(msg, charId, 'private');
            }
        } catch (e) { /* ignore */ }
        if (state.root && state.root.classList.contains('in')) {
            try { renderPanel(); } catch (e) { /* ignore */ }
        }
        try { if (window.CoupleCouponCard) { window.CoupleCouponCard.paint(); setTimeout(function () { try { window.CoupleCouponCard.paint(); } catch (e) { /* ignore */ } }, 160); } } catch (e) { /* ignore */ }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
        return { coupon: cp, message: msg };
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
        var isGate = !!(state.root && state.root.classList.contains('cps-gate'));
        var boundMap = store().spaces || {};
        var pool = all.filter(function (x) { return x && x.id && !x.altOf && !boundMap[x.id]; });
        var pending = inv && inv.status === 'pending' ? inv : null;
        var declined = inv && inv.status === 'declined' ? inv : null;
        wrap.setAttribute('data-style', inviteStyle());

        var head = '<div class="cpsi-mtop"><h1 class="cpsi-sec-t">Invite</h1><span class="cpsi-kao" aria-hidden="true">&gt;ㅅ&lt;</span></div>' +
            '<div class="cpsi-rule" aria-hidden="true"><span>✧</span></div>';
        var body = '';
        var acts = '';
        var waiting = pending && inviteMode !== 'pick';

        if (!all.length || (!waiting && !pool.length)) {
            body = '<p class="cpsi-empty">' + (!all.length ? '还没有角色' : '没有可邀请的好友') + '</p>';
            acts = '<div class="cpsi-acts"><button class="cpsi-btn primary" data-act="' + (isGate ? 'close' : 'invite-cancel') + '">' + (isGate ? '知道了' : '关闭') + '</button></div>';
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
            var selMain = mainIdOf(inviteSel);
            var sel = selMain && charById(selMain) && !boundMap[selMain] ? selMain : '';
            inviteSel = sel;
            var rows = pool.map(function (x, i) {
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
                '<button class="cpsi-btn ghost" data-act="invite-cancel">取消</button>' +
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
        if (Date.now() < suppressClickUntil) {
            var hit = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
            var hitAct = hit ? hit.getAttribute('data-act') : '';
            suppressClickUntil = 0;
            if (hitAct !== 'coupon-cover') {
                if (e && e.preventDefault) e.preventDefault();
                if (e && e.stopPropagation) e.stopPropagation();
                return;
            }
        }
        var el = e.target.closest('[data-act]');
        if (!el || !state.root || !state.root.contains(el)) return;
        var act = el.getAttribute('data-act');
        if (act === 'close') { close(); return; }
        if (act === 'page-tab') {
            pageTab = el.getAttribute('data-tab') || 'coupons';
            renderPanel();
            return;
        }
        if (act === 'bottom-tab') {
            var bt = el.getAttribute('data-tab');
            if (bt === 'settings') { openSettings(); return; }
            if (bt === 'trips') { openTrips(); return; }
            closeSub(true);
            pageTab = 'coupons';
            renderPanel();
            syncChrome();
            var scb = state.root.querySelector('[data-scroll]');
            if (scb) scb.scrollTop = 0;
            return;
        }
        if (act === 'invite-open') {
            inviteMode = 'pick';
            inviteSel = '';
            renderInvite();
            return;
        }
        if (act === 'invite-cancel') {
            if (state.root && state.root.classList.contains('cps-gate')) close();
            else hideInvite();
            return;
        }
        if (act === 'switch-space') { switchSpace(el.getAttribute('data-id') || ''); return; }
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
        if (act === 'trip-gap-open') { openTripGapModal(); return; }
        if (act === 'trip-gap-mode') {
            var box0 = state.root && state.root.querySelector('.cps-tripgap-modal');
            if (box0) {
                box0.setAttribute('data-gap-mode', el.getAttribute('data-mode') === 'ask' ? 'ask' : 'auto');
                Array.prototype.forEach.call(box0.querySelectorAll('.cps-tripgap-modes .cps-tripgap-chip'), function (b) {
                    b.classList.toggle('on', b === el);
                });
            }
            return;
        }
        if (act === 'trip-gap-pick') {
            var hv = el.getAttribute('data-h') || '';
            var inp2 = state.root && state.root.querySelector('[data-trip-gap-input]');
            if (inp2) inp2.value = hv;
            if (state.root) {
                Array.prototype.forEach.call(state.root.querySelectorAll('.cps-tripgap-chip'), function (b) {
                    b.classList.toggle('on', b === el);
                });
            }
            return;
        }
        if (act === 'trip-gap-save') { saveTripGap(); return; }
        if (act === 'confirm-cancel') { hideInvite(); return; }
        if (act === 'confirm-unbind') { unbind(); return; }
        if (act === 'sub-back') { closeSub(); return; }
        if (act === 'trip-day') {
            var delta = Number(el.getAttribute('data-delta')) || 0;
            tripOffset = Math.min(0, tripOffset + delta);
            renderTrips();
            return;
        }
        if (act === 'trip-style') {
            tripView = tripView === 'feed' ? 'timeline' : 'feed';
            renderTrips();
            return;
        }
        if (act === 'modal-close') { closeModal(); return; }
        if (act === 'coupon-tab') { couponTab = el.getAttribute('data-tab') || 'in'; renderPanel(); return; }
        if (act === 'anniv-add') { openAnnivModal(''); return; }
        if (act === 'anniv-edit') { openAnnivModal(el.getAttribute('data-id') || ''); return; }
        if (act === 'anniv-save') { saveAnniv(el.getAttribute('data-id') || ''); return; }
        if (act === 'anniv-delete') { deleteAnniv(el.getAttribute('data-id') || ''); return; }
        if (act === 'coupon-use') { openUseModal(el.getAttribute('data-cid')); return; }
        if (act === 'coupon-use-confirm') { confirmUse(el.getAttribute('data-cid')); return; }
        if (act === 'coupon-cover') {
            closeModal();
            state.coverCid = el.getAttribute('data-cid') || '';
            var cfi = state.root && state.root.querySelector('[data-coupon-file]');
            if (cfi) { cfi.value = ''; cfi.click(); }
            return;
        }
        if (act === 'coupon-diy') {
            openDiy();
            var sub0 = state.root && state.root.querySelector('[data-sub]');
            if (sub0) sub0.classList.add('on');
            return;
        }
        if (act === 'diy-upload') {
            var fi = state.root && state.root.querySelector('[data-diy-file]');
            if (fi) fi.click();
            return;
        }
        if (act === 'diy-img-remove') {
            if (state.diy) {
                state.diy.image = '';
                renderDiy();
            }
            return;
        }
        if (act === 'diy-preset') {
            if (!state.diy) return;
            var pid = el.getAttribute('data-id') || '';
            var presets = Array.isArray(store().couponPresets) ? store().couponPresets : [];
            for (var pi = 0; pi < presets.length; pi++) {
                if (presets[pi] && presets[pi].id === pid) {
                    state.diy.image = presets[pi].image || '';
                    state.diy.title = presets[pi].title || '';
                    renderDiy();
                    break;
                }
            }
            return;
        }
        if (act === 'diy-valid') {
            if (!state.diy) return;
            var vd = el.getAttribute('data-days') || '0';
            if (vd === 'custom') {
                state.diy.customOpen = true;
                var cn = parseInt(String(state.diy.customDays || ''), 10);
                if (!(cn > 0)) { state.diy.customDays = '3'; cn = 3; }
                state.diy.validDays = Math.min(3650, cn);
            } else {
                state.diy.customOpen = false;
                state.diy.validDays = validDaysOf({ validDays: parseInt(vd, 10) });
            }
            renderDiy();
            return;
        }
        if (act === 'diy-send') { saveDiy(); return; }
    }

    function unbind() {
        var cs = cdata();
        var oldId = cs.charId;
        if (!oldId) return;
        syncActive(cs);
        delete cs.spaces[oldId];
        cs.charId = '';
        cs.since = '';
        cs.coupons = null;
        cs.couponDemoV2 = false;
        cs.couponPresets = null;
        cs.anniversaries = null;
        cs.invite = cs.invite && cs.invite.charId === oldId ? null : cs.invite;
        pageTab = 'coupons';
        closeModal();
        hideInvite();
        try {
            var oldChar = charById(oldId);
            if (oldChar && Array.isArray(oldChar.history)) {
                oldChar.history.forEach(function (m) {
                    if (m && m.coupleInvite && (m.coupleStatus === 'accepted' || m.coupleStatus === 'pending')) m.coupleStatus = 'unbound';
                });
            }
        } catch (e) { /* ignore */ }
        inviteMode = '';
        inviteSel = '';
        var rest = listBound();
        var root = state.root || document.getElementById(ROOT_ID);
        if (rest.length) {
            loadSpaceToActive(cs, rest[0].id);
            persist();
            closeSub(true);
            if (root) {
                state.root = root;
                root.classList.remove('cps-gate');
                renderBound();
                var sc = root.querySelector('[data-scroll]');
                if (sc) sc.scrollTop = 0;
            }
        } else {
            cs.charId = '';
            cs.since = '';
            cs.coupons = null;
            cs.couponDemoV2 = false;
            cs.couponPresets = null;
            persist();
            closeSub(true);
            if (root) {
                state.root = root;
                root.classList.add('cps-gate');
                renderInvite();
            }
        }
        try { if (window.CoupleInviteCard) window.CoupleInviteCard.paint(); } catch (e) { /* ignore */ }
        try { if (window.CoupleCouponCard) window.CoupleCouponCard.paint(); } catch (e) { /* ignore */ }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
        toast('已解除绑定');
    }

    function open(charId) {
        charId = mainIdOf(charId) || '';
        var root = document.getElementById(ROOT_ID);
        if (!root) root = build();
        state.root = root;
        document.body.style.overflow = 'hidden';
        closeModal();
        closeSub(true);
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { root.classList.add('in'); });
        });
        var cs = store();
        if (charId && cs.spaces && cs.spaces[charId] && cs.charId !== charId) {
            syncActive(cs);
            loadSpaceToActive(cs, charId);
            pageTab = 'coupons';
            persist();
        }
        if (!String(store().charId || '')) {
            var bs = listBound();
            if (bs.length) {
                syncActive(cs);
                loadSpaceToActive(cs, bs[0].id);
                persist();
            }
        }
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
        pageTab = 'coupons';
        renderBound();
        var sc = root.querySelector('[data-scroll]');
        if (sc) sc.scrollTop = 0;
    }

    function close() {
        var root = document.getElementById(ROOT_ID);
        if (!root) return;
        subMode = '';
        root.classList.remove('in');
        document.body.style.overflow = '';
        setTimeout(function () { if (root.parentNode) root.parentNode.removeChild(root); }, 300);
    }

    /* ---------------- 发送邀请 ---------------- */
    function sendInvite(id) {
        var c = charById(id);
        if (!c) { toast('找不到这个角色'); return; }
        id = c.id;
        var cs = cdata();
        if (cs.spaces && cs.spaces[id]) { toast('已经开通了'); return; }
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

    /* 行程只在两种时候更新：
       1. 用户在当前私聊里主动问这位角色（今天/昨天/某天做了什么），不受模式、间隔和概率限制；
       2. 和这位已绑定情侣空间的大号角色正常聊天时，按 40% 概率 +「聊天更新间隔」慢慢续写。
       不会自动定时生成，也不会因为和别的角色聊天而更新这位角色的行程。 */
    function tripPlanReplyTask(c) {
        try {
            var charId = c && c.id;
            if (!charId || c.altOf) return null;
            var cs = cdata();
            if (!cs.spaces || !cs.spaces[charId]) return null;
            if (!tripRouteOn()) return null;
            var cfg = tripSecondaryConfig();
            if (!cfg) return null;
            var now = new Date();
            var key = dayKey(now);
            var nowMins = now.getHours() * 60 + now.getMinutes();
            var sig = tripCacheSig(cfg);
            var askText = tripLastUserText(c);
            var askOff = askText ? tripParseAskDay(askText, charId, sig) : null;
            /* 主动问过去某天：只生成那一天，命中即强制生成（未缓存且未超过重试上限） */
            if (askOff !== null && askOff < 0) {
                var askKey = dayKey(tripDate(askOff));
                var askPrev = tripCacheGet(charId, askKey, sig);
                if (!askPrev && tripCanRetry(charId + '|' + askKey)) {
                    return { cid: charId, offset: askOff, key: askKey, sig: sig, wholeDay: true, fromMins: 0, toMins: 1440,
                        askText: askText, prevEvents: [] };
                }
                return null;
            }
            /* 主动问今天：直接按 10 分钟节流续写，不掷概率、不等报备间隔 */
            if (askText && tripAskToday(askText)) {
                var askItem = tripCacheGet(charId, key, sig);
                var askTodo = null;
                if (!askItem) {
                    askTodo = { wholeDay: false, fromMins: 0, toMins: Math.max(1, Math.min(1439, nowMins)) };
                } else {
                    var cov0 = Number(askItem.coveredUntil) || 0;
                    if (cov0 >= 1440 || nowMins - cov0 < 10) return null;
                    askTodo = { wholeDay: false, fromMins: cov0, toMins: Math.min(1439, nowMins) };
                }
                if (!tripCanRetry(charId + '|' + key)) return null;
                return { cid: charId, offset: 0, key: key, sig: sig, wholeDay: false,
                    fromMins: askTodo.fromMins, toMins: askTodo.toMins,
                    askText: askText, prevEvents: (askItem && askItem.events) || [] };
            }
            /* 普通聊天：只有正在和这位已绑定角色聊天才可能触发，慢慢续写 */
            if (!(Math.random() < TRIP_REPLY_CHECK_PROB)) return null;
            var item = tripCacheGet(charId, key, sig);
            var todo = tripPlanTodo(item, true, nowMins);
            if (!todo) return null;
            if (!tripCanRetry(charId + '|' + key)) return null;
            return { cid: charId, offset: 0, key: key, sig: sig, wholeDay: !!todo.wholeDay,
                fromMins: todo.fromMins, toMins: todo.toMins, askText: '', prevEvents: (item && item.events) || [] };
        } catch (e) { return null; }
    }

    function tripInlineTaskPrompt(c, task) {
        var msgs = tripBuildMessages(task.offset, c, {
            mode: task.wholeDay ? 'day' : 'today',
            fromMins: task.fromMins,
            toMins: task.toMins,
            prevEvents: task.prevEvents || [],
            askText: task.askText || ''
        });
        var body = (msgs && msgs[1] && msgs[1].content) ? String(msgs[1].content) : '';
        body = body.replace(/9\.\s*只输出合法 JSON，不要输出任何说明文字。?/g, '').trim();
        return '\n\n【情侣空间 · 隐藏行程同步任务（不要让对方看出来）】\n' +
            '在完成本次正常聊天回复的同时，顺便完成下面这个隐藏的行程记录任务：\n' +
            '- 先按你原本的人设、语气和上下文正常回复对方；不要因为下面的任务改变回复内容或只输出 JSON。\n' +
            '- 正常回复写完之后，在整条回复的最后单独另起一行输出：\n' +
            '<couple-trip>{"events":[...]}</couple-trip>\n' +
            '- <couple-trip> 标签里只放合法 JSON（不要用 Markdown 代码块）；这一整行不会被展示给对方。\n' +
            '- 不要在普通正文里提到「行程」「标签」「系统」「JSON」或这个任务，也不要输出解释。\n\n' +
            '行程任务要求：\n' + body + '\n\n' +
            '再次提醒：先生成正常的聊天回复正文，最后另起一行输出 <couple-trip>...</couple-trip> 隐藏标签；两者都要有。';
    }

    /* 从同一条角色回复中解析 <couple-trip> 标签并写入本地缓存（不额外调用 API） */
    function tripLocalTaskEvents(chat, task) {
        try {
            var d = tripDate(task.offset || 0);
            var weekend = d.getDay() === 0 || d.getDay() === 6;
            var seed = tripHash(String((chat && chat.id) || '') + '|' + task.key);
            var raw = tripTemplate(seed, weekend, tripPersonaProfile(chat), chat);
            if (task.wholeDay) return raw;
            var slice = raw.filter(function (x) { return x.m > task.fromMins && x.m <= task.toMins; });
            if (!slice.length) {
                var m = Math.max((task.fromMins || 0) + 1, Math.min(1439, task.toMins || 1));
                slice = [{ m: m, place: '家 · 卧室', doing: '还在睡，迷迷糊糊', dist: 0, via: '', apps: [], unlocks: 0 }];
            }
            return slice;
        } catch (e) { return []; }
    }
    function tripApplyReplyTask(chat, rawTrip) {
        var cid = chat && chat.id;
        if (!cid) return false;
        var task = tripReplyTasks[cid];
        delete tripReplyTasks[cid];
        if (!task) return false;
        var events = rawTrip ? tripParseAiEvents(rawTrip) : [];
        if (!events.length) {
            /* 模型这次没带/带不动行程标签时，用按人设分型的本地行程兜底，保证触发后行程真的会变 */
            events = tripLocalTaskEvents(chat, task);
            if (!events.length) return false;
        }
        var prevItem = tripCacheGet(cid, task.key, task.sig);
        var base = (prevItem && prevItem.events) || task.prevEvents || [];
        var merged = tripMergeEvents(base, events, task.fromMins, task.toMins, task.wholeDay);
        if (!merged.length) return false;
        tripCacheSave(cid, task.key, {
            sig: task.sig,
            events: merged,
            coveredUntil: task.wholeDay ? 1440 : task.toMins,
            wholeDay: !!task.wholeDay
        });
        delete tripFailed[cid + '|' + task.key];
        try { if (tripIsCurrentView(cid, task.key)) renderTrips(); } catch (e) { /* ignore */ }
        return true;
    }

    /* ---------------- 角色主动送券 / 兑现后的提示词 ----------------
       只有绑定了情侣空间、且当下确实像需要陪伴/哄一下的时候，才把“可以送一张券”这个选项递给角色；
       普通聊天不塞，最近送过也不催，避免每句话都掉一张券。 */
    var COUPON_ASK_RE = /(情侣券|送.{0,3}券|来.{0,2}券|给.{0,4}券|发.{0,2}券)/;
    var COUPON_MOMENT_RE = /(熬夜|通宵|睡不着|失眠|做噩梦|噩梦|好累|太累|累死|累坏|加班|好烦|烦死|难过|想哭|哭了|委屈|生气|气死|不开心|心情不好|压力大|焦虑|崩溃|生病|感冒|发烧|头疼|肚子疼|胃疼|不舒服|好饿|好困|陪我|哄我|哄睡|抱抱|想你了|别生气|我错了|对不起|吵架|冷战|失恋|被骂|挨骂|没考好|挂科|被甩)/;
    function couponMsgText(m) {
        var s = '';
        if (m && Array.isArray(m.parts)) {
            s = m.parts.map(function (p) { return p && p.type === 'text' ? String(p.text || '') : ''; }).join('');
        }
        if (!s) s = String((m && m.content) || '');
        return s.replace(/^\[[^\[\]]{0,24}的消息：/, '').replace(/\]$/, '').trim();
    }
    function taCouponRecentlySent(chat) {
        var h = (chat && Array.isArray(chat.history)) ? chat.history : [];
        var now = Date.now();
        for (var i = h.length - 1, n = 0; i >= 0 && n < 12; i--, n++) {
            var m = h[i];
            if (!m) continue;
            if (m.role === 'assistant' && m.couponCard && m.couponFrom === 'ta') {
                if (!m.timestamp || now - Number(m.timestamp) < 6 * 3600 * 1000) return true;
            }
        }
        return false;
    }
    function pendingCouponRedeem(chat) {
        var h = (chat && Array.isArray(chat.history)) ? chat.history : [];
        for (var i = h.length - 1; i >= 0; i--) {
            var m = h[i];
            if (!m) continue;
            if (m.role === 'assistant') return null;
            if (m.role === 'user' && m.couponRedeem) return m;
        }
        return null;
    }
    function couponPromptFor(chat) {
        var h = (chat && Array.isArray(chat.history)) ? chat.history : [];
        var last = null;
        for (var i = h.length - 1; i >= 0; i--) {
            var m = h[i];
            if (!m) continue;
            if (m.role === 'assistant') return '';
            if (m.role === 'user') { last = m; break; }
        }
        if (!last || last.couponRedeem) return '';
        var txt = couponMsgText(last);
        if (!txt) return '';
        var ask = COUPON_ASK_RE.test(txt);
        if (!ask) {
            if (taCouponRecentlySent(chat)) return '';
            if (!COUPON_MOMENT_RE.test(txt)) return '';
        }
        return '\n\n【情侣空间 · 情侣券（可选，别硬塞）】\n' +
            (ask
                ? '对方这会儿主动跟你要券。你可以顺着自己的性子接，愿不愿意给、给什么券由你决定；真给的话按下面的格式发一张，不想给就按平时的口气回。\n'
                : '你们已经绑定了情侣空间。眼下这句话看着像对方在熬夜、不舒服、累了、委屈、闹别扭，或者正想让你陪、要你哄——如果确实合适，你可以主动送对方一张情侣券。\n') +
            '规则：\n' +
            '1. 不是每次聊天都要送，普通聊天别乱塞；一次回复最多一张，最近刚送过就别再送。\n' +
            '2. 先按你平时的口气自然说一句为什么想送，然后在回复最后单独一行写 <couple-coupon>券名</couple-coupon>。\n' +
            '3. 券名 2~8 个字，要带「券」字，按你的性格和你们的关系起，比如「哄睡券」「陪聊券」「别生气券」「随叫随到券」，也可以按你们之间的梗自创。\n' +
            '4. 这个标签只是暗号，不要念出来、不要解释，也别提“系统/情侣券功能/标签”这类词。';
    }
    function couponRedeemPrompt(msg) {
        if (!msg) return '';
        var title = String(msg.couponTitle || '情侣券').slice(0, 12);
        var note = String(msg.couponNote || '').trim().slice(0, 80);
        return '\n\n【情侣券兑现 · 这次要真的做到】\n' +
            '对方刚兑现了你之前送的情侣券「' + title + '」' + (note ? '，还留了句话：「' + note + '」' : '') + '。\n' +
            '这不是系统通知，别回“已兑现/券已使用”这种系统口吻。用你平时的说话方式自然接住，并在这次回复里真的按这张券陪 TA、做到券上的事；券上写的是什么，就认真给什么，别敷衍。';
    }

    /* 提示词注入：
       1. 这位角色手上有未处理的情侣空间邀请时才出现邀请判断；
       2. 只在和已绑定情侣空间的大号角色私聊时，才可能触发这位角色的行程更新（悬停在小号上不触发，也不会跨角色触发）；
       3. 已绑定空间后，合适的情侣券时机把“可以主动送一张”递给角色；对方刚兑现券时，提醒角色这次要真的做到。 */
    function buildPromptSection(chatType, chat) {
        if (chatType !== 'private' || !chat) return '';
        if (chat.altOf || mainIdOf(chat.id) !== chat.id) return '';
        var section = '';
        var inv = inviteOf();
        if (inv && inv.status === 'pending' && inv.charId === chat.id) {
            section += '\n\n【情侣空间邀请 · 要你自己拿主意】\n' +
                '刚才对方在聊天里邀请你一起开「情侣空间」——这是只有彼此确定了关系的人才会开的。\n' +
                '答不答应由你自己判断，不要因为是对方提出来的就顺着应下。按这几点想：\n' +
                '1. 你是谁、什么性子、处在什么世界观和关系里（人设里有没有恋人、对亲密关系是什么态度）；\n' +
                '2. 你们之前聊到哪儿了，熟到什么程度，有没有过暧昧、表白、越界的话；\n' +
                '3. 如果你本来就不是会答应的人，就直接拒绝，别写得让人看不出是拒绝。\n' +
                '输出：先用你平时的口气回应这句邀请，1~3 句，别写成告白小作文。然后在最后单独一行输出 ' +
                '<couple-accept>（愿意）或 <couple-decline>（不愿意），两个只出一个，这一行不要写别的内容。';
        }
        try {
            var csNow = cdata();
            var spNow = csNow.spaces && csNow.spaces[chat.id];
            var invPending = !!(inv && inv.status === 'pending' && inv.charId === chat.id);
            if (spNow && !invPending) {
                var redeemMsg = pendingCouponRedeem(chat);
                if (redeemMsg) section += couponRedeemPrompt(redeemMsg);
                else section += couponPromptFor(chat);
            }
        } catch (e) { /* 提示词拼装失败不影响正常聊天 */ }
        try {
            var task = tripPlanReplyTask(chat);
            if (task) {
                tripReplyTasks[chat.id] = task;
                section += tripInlineTaskPrompt(chat, task);
            } else {
                delete tripReplyTasks[chat.id];
            }
        } catch (e) {
            try { delete tripReplyTasks[chat.id]; } catch (e2) { /* ignore */ }
        }
        return section;
    }

    /* 回复解析：拿到标签就把绑定定下来，并把标签从正文里摘掉 */
    function onReply(text, chat, chatType) {
        if (!text || chatType !== 'private' || !chat) return text;
        var outText = String(text);
        /* 情侣空间行程：同一次回复里若带 <couple-trip> 隐藏标签，摘出来写缓存，正文绝不露出 */
        var tripTagRe = /<\s*couple[-_]trip\s*>([\s\S]*?)<\s*\/\s*couple[-_]trip\s*>/i;
        var tm = outText.match(tripTagRe);
        if (tm) {
            var rawTrip = tm[1];
            outText = outText.replace(tm[0], '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
            try { tripApplyReplyTask(chat, rawTrip); } catch (e) { console.warn('情侣空间行程写入失败', e); }
        } else if (tripReplyTasks[chat.id]) {
            /* 模型这次没有按要求带行程标签：用本地兜底把本次已触发的行程更新落地 */
            try { tripApplyReplyTask(chat, ''); } catch (e) { console.warn('情侣空间行程本地兜底失败', e); }
        }
        var cm = outText.match(/<couple-coupon>([\s\S]*?)<\/couple-coupon>/i) || outText.match(/\[情侣券(?:[:：]([^\[\]]{1,24}))?\]/);
        if (cm) {
            var couponBody = String(cm[1] || '').trim();
            outText = outText.replace(cm[0], '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
            var couponSrc = couponBody || outText;
            var couponChatId = chat.id;
            var couponTitle = couponBody ? couponCleanTitle(couponBody) : '';
            setTimeout(function () {
                try {
                    receiveCoupon(couponChatId, couponSrc || String(text), couponTitle ? { title: couponTitle } : {});
                } catch (e) { /* ignore */ }
            }, 180);
        }
        var cs = cdata();
        var inv = cs.invite;
        if (!inv || inv.status !== 'pending' || inv.charId !== chat.id) return outText;
        var yes = /<couple-accept\s*\/?>/i.test(outText);
        var no = /<couple-decline\s*\/?>/i.test(outText);
        if (!yes && !no) return outText;
        var clean = String(outText).replace(/<\/?couple-(?:accept|decline)\s*\/?>/gi, '')
            .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        if (yes && !no) {
            inv.status = 'accepted';
            inv.doneAt = Date.now();
            syncActive(cs);
            var sp = cs.spaces && cs.spaces[chat.id];
            if (!sp) {
                sp = { charId: chat.id, since: dayKey(), coupons: null, couponDemoV2: false, couponPresets: null, anniversaries: null };
                if (!cs.spaces || typeof cs.spaces !== 'object') cs.spaces = {};
                cs.spaces[chat.id] = sp;
            }
            if (!sp.since) sp.since = dayKey();
            cs.charId = chat.id;
            cs.since = sp.since;
            cs.coupons = Array.isArray(sp.coupons) ? sp.coupons : null;
            cs.couponDemoV2 = !!sp.couponDemoV2;
            cs.couponPresets = Array.isArray(sp.couponPresets) ? sp.couponPresets : null;
            pageTab = 'coupons';
            syncActive(cs);
            if (Array.isArray(chat.history)) chat.history.forEach(function (m) { if (m && m.id === inv.msgId) m.coupleStatus = 'accepted'; });
            persist();
            try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
            if (state.root && state.root.classList.contains('in')) {
                state.root.classList.remove('cps-gate');
                hideInvite();
                closeSub(true);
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

    /* 聊天里问起某天行程 → 解析出是哪一天（返回负数 offset，如 -1 昨天；认不出返回 null）
   例：「你昨天干嘛了」「前天报备一下」「12月20号那天怎么没看到行程」「你在情侣空间的行程怎么没更新」 */
    function tripParseAskDay(text, charId, sig) {
        var s = String(text || '').replace(/\s+/g, '');
        if (!s) return null;
        var hasTrip = /行程|情侣空间|轨迹|时间线|报备|行踪|动向/.test(s);
        var hasAsk = /干嘛|干什么|做什么|干了什么|做了什么|去哪|去了哪|怎么过|忙什么|在干嘛|安排|发一下|给我看|交代/.test(s);
        var hasMiss = /没看到|没看见|看不到|没更新|怎么没有|怎么没|怎么不见|没显示|没有行程/.test(s);
        if (!hasTrip && !hasAsk && !hasMiss) return null;
        /* 具体哪一天 */
        var off = null, guess = false;
        var today = new Date(); today.setHours(12, 0, 0, 0);
        if (/大前天/.test(s)) off = -3;
        else if (/前天/.test(s)) off = -2;
        else if (/昨天|昨晚|昨日/.test(s)) off = -1;
        if (off === null) {
            var m = s.match(/(\d{1,2})天前/);
            if (m) off = -Math.max(1, Math.min(30, parseInt(m[1], 10)));
        }
        if (off === null) {
            var md = s.match(/(\d{1,2})月(\d{1,2})[日号]?/);
            if (md) {
                var mm = parseInt(md[1], 10), dd = parseInt(md[2], 10);
                if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
                    var t = new Date(today.getFullYear(), mm - 1, dd, 12, 0, 0, 0);
                    var diff = Math.round((today - t) / 86400000);
                    if (diff > 0 && diff <= 60) off = -diff;
                    else if (diff <= 0) off = null;
                }
            }
        }
        if (off === null && /那天|那一天|前几天|上周|上个礼拜|上次|之前|那时候|那天晚上|那会儿/.test(s)) guess = true;
        if (off === null && !guess) return null;
        var keyOf = function (n) { return dayKey(tripDate(n)); };
        if (guess) {
            /* 「那天」没说是哪天：从昨天往前找最近一个还没有行程记录的日子（最多 14 天） */
            for (var i = -1; i >= -14; i--) {
                var k = keyOf(i);
                if (charId && !tripCacheGet(charId, k, sig)) return i;
            }
            return null;
        }
        if (off >= 0) return null;
        return off;
    }
    /* 在聊天里主动问「今天」的行程（主动模式用）：「你今天干嘛了」「现在在干嘛」「报备一下」 */
    function tripAskToday(text) {
        var s = String(text || '').replace(/\s+/g, '');
        if (!s) return false;
        var hasAsk = /干嘛|干什么|做什么|干了什么|做了什么|干啥|忙什么|在忙|去哪|去了哪|怎么过|安排|报备|行程|情侣空间|行踪|动向/.test(s);
        if (!hasAsk) return false;
        if (/今天|今日|现在|这会|这会儿|刚才|刚刚|白天|上午|下午|晚上/.test(s)) return true;
        return /在干嘛|干嘛呢|干什么呢|在做什么|在忙什么|忙什么呢|报备|行程|情侣空间/.test(s);
    }
    function tripLastUserText(c) {
        var h = (c && c.history) || [];
        for (var i = h.length - 1; i >= 0; i--) {
            var m = h[i];
            if (!m || m.role !== 'user') continue;
            var raw = typeof m.content === 'string' ? m.content : '';
            var mm = raw.match(/^\[([^：]{1,20})的消息[：:]([\s\S]*)\]$/);
            if (mm) raw = mm[2];
            raw = String(raw || '').replace(/\[发送时间:[^\]]*\]/g, '').trim();
            if (raw) return raw.slice(0, 300);
        }
        return '';
    }

    /* 旧版「角色回复后再单独调一次行程 API」的入口已移除：
       现在行程检查/生成合并进角色回复那一次 API 调用（见 buildPromptSection / onReply）。 */

    /* ---------------- 对外 ---------------- */
    window.CoupleSpace = {
        open: open,
        close: close,
        refresh: function () {
            var rt = document.getElementById(ROOT_ID);
            if (!rt) return;
            state.root = rt;
            var cs = store();
            if (!String(cs.charId || '')) {
                var bs = listBound();
                if (bs.length) { syncActive(cs); loadSpaceToActive(cs, bs[0].id); persist(); }
            }
            if (!String(store().charId || '')) { rt.classList.add('cps-gate'); renderInvite(); }
            else { rt.classList.remove('cps-gate'); renderBound(); }
        },
        bindChar: function (charId) {
            var cs = cdata();
            var nextId = mainIdOf(charId);
            if (!nextId) return;
            if (!cs.spaces[nextId]) {
                cs.spaces[nextId] = { charId: nextId, since: dayKey(), coupons: null, couponDemoV2: false, couponPresets: null };
            }
            syncActive(cs);
            loadSpaceToActive(cs, nextId);
            pageTab = 'coupons';
            syncActive(cs);
            persist();
            var rt0 = document.getElementById(ROOT_ID);
            if (rt0) { state.root = rt0; rt0.classList.remove('cps-gate'); hideInvite(); renderBound(); }
        },
        switchSpace: switchSpace,
        boundChars: function () { return listBound().map(function (c) { return c.id; }); },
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
        couponCardHtml: function (cp) { return couponFace(cp, { ctx: 'chat' }); },
        receiveCoupon: receiveCoupon,
        couponTitleFromChat: couponTitleFromChat,
        addAnnivFromChat: addAnnivFromChat,
        version: VERSION
    };
})();