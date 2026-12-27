// --- 聊天页左边缘右滑返回聊天列表（20261227swipe2） ---
// 支持 B（PHONE）模式与 C（WECHAT）模式：在角色/群聊聊天页，从屏幕左边缘往右滑回聊天列表。
// 简化版：只移动当前聊天页（transform），下层聊天列表固定不动；
// 不做 60px 视差、不用 brightness/filter、不改宽高，避免 iPhone 拖动掉帧。
(function () {
    'use strict';

    const EDGE = 24;             // 左边缘触发窄条（px）
    const LOCK = 8;              // 横向滑动判定阈值（px）
    const COMPLETE_RATIO = 0.3;  // 滑过屏宽 30% 松手即返回
    const COMPLETE_VELOCITY = 0.45; // 快速轻甩（px/ms）也能返回
    const NAV_Z = '25';          // 拖动期间让底栏夹在下层列表和聊天页之间

    let st = null;

    function isCMode() {
        return document.body.classList.contains('c-mode');
    }

    function activeRoom() {
        if (isCMode()) {
            const app = document.getElementById('c-app');
            if (!app || !app.classList.contains('on')) return null;
            const pg = document.getElementById('c-page');
            if (pg && pg.classList.contains('on')) return null;
            const cv = document.getElementById('c-cv');
            if (!cv || !cv.classList.contains('on')) return null;
            return cv;
        }
        const room = document.getElementById('chat-room-screen');
        if (!room || !room.classList.contains('active')) return null;
        if (room.closest('#miniphone-modal')) return null;
        return room;
    }

    function isBlocked(room) {
        if (document.body.classList.contains('a-mode')) return true;
        if (isCMode()) {
            if (room.classList.contains('c-ms-on')) return true;
            if (document.querySelector('#c-panel.on, #c-fns.on, #c-rec.on, #c-zoom.on, #c-video.on, #c-page.on, .c-modal.on, .c-menu.on')) return true;
            return false;
        }
        if (room.classList.contains('multi-select-active')) return true;
        if (document.querySelector('.modal-overlay.visible, .action-sheet-overlay.visible, .settings-sidebar.open')) return true;
        const panel = document.getElementById('chat-expansion-panel');
        if (panel && panel.classList.contains('visible')) return true;
        if (document.querySelector('#voice-mic-btn.recording, #send-voice-modal.recording-active, .recording-active')) return true;
        return false;
    }

    function inputFocused() {
        const ae = document.activeElement;
        if (!ae) return false;
        const tag = ae.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable) return true;
        const vv = window.visualViewport;
        if (vv && window.innerHeight && vv.height < window.innerHeight * 0.78) return true;
        return false;
    }

    // 聊天页透明底主题（如气泡美化）下，移动时不能让下层聊天列表透出来，垫一个实底
    function solidBg(el) {
        let n = el;
        while (n && n.nodeType === 1) {
            const c = getComputedStyle(n).backgroundColor;
            if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') return c;
            n = n.parentElement;
        }
        return '#ffffff';
    }

    function detach() {
        document.removeEventListener('touchmove', onTouchMove, true);
        document.removeEventListener('touchend', onTouchEnd, true);
        document.removeEventListener('touchcancel', onTouchCancel, true);
    }

    function onTouchStart(e) {
        if (st) return;
        if (!e.touches || e.touches.length !== 1) return;
        const t = e.touches[0];
        if (t.clientX > EDGE) return;

        const room = activeRoom();
        if (!room) return;
        const cMode = isCMode();
        const list = document.getElementById(cMode ? 'c-hv' : 'chat-list-screen');
        if (!list) return;
        if (isBlocked(room) || inputFocused()) return;

        const target = e.target;
        if (target && target.closest && target.closest('.chat-input-wrapper, #chat-expansion-panel, .modal-overlay, .action-sheet-overlay, input, textarea, select, [contenteditable="true"], .c-foot, #c-inp, .c-sheet, #c-panel, #c-fns, .c-menu, .c-modal')) return;

        st = {
            room: room,
            list: list,
            active: false,
            done: false,
            startX: t.clientX,
            startY: t.clientY,
            startT: performance.now(),
            lastMoveX: t.clientX,
            lastMoveT: performance.now(),
            dx: 0,
            raf: 0
        };
        document.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
        document.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
        document.addEventListener('touchcancel', onTouchCancel, { passive: true, capture: true });
    }

    function startDrag() {
        const cur = st;
        const room = cur.room;
        const list = cur.list;
        cur.active = true;
        const cMode = isCMode();
        if (cMode && window.CMode && typeof window.CMode.prepareHome === 'function') {
            try { window.CMode.prepareHome(); } catch (e) { /* ignore */ }
        }

        const nav = cMode ? null : document.getElementById('global-bottom-nav');
        cur.nav = nav || null;
        cur.saved = {
            transform: room.style.transform,
            transition: room.style.transition,
            bgVal: room.style.getPropertyValue('background-color'),
            bgPrio: room.style.getPropertyPriority('background-color'),
            navDisplay: nav ? nav.style.display : '',
            navZ: nav ? nav.style.zIndex : ''
        };

        room.style.transition = 'none';
        room.style.setProperty('background-color', solidBg(room), 'important');
        room.style.transform = 'translate3d(0px,0,0)';
        room.classList.add('chat-swipe-dragging');
        list.classList.add('chat-swipe-under');
        if (nav) {
            nav.style.display = 'flex';
            nav.style.zIndex = NAV_Z;
        }
    }

    function applyDrag() {
        if (!st || !st.room) return;
        st.raf = 0;
        st.room.style.transform = 'translate3d(' + st.dx.toFixed(1) + 'px,0,0)';
    }

    function onTouchMove(e) {
        if (!st || st.done) return;
        if (!e.touches || e.touches.length !== 1) {
            if (st.active) springBack();
            else abort();
            return;
        }
        const t = e.touches[0];
        const dx = t.clientX - st.startX;
        const dy = t.clientY - st.startY;

        if (!st.active) {
            if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
            if (dx <= 0 || Math.abs(dy) >= dx) { abort(); return; }
            startDrag();
        }
        if (e.cancelable) e.preventDefault();

        const w = window.innerWidth || 390;
        const cur = Math.max(0, Math.min(w, dx));
        st.lastMoveX = st.dx;
        st.lastMoveT = performance.now();
        st.dx = cur;
        if (!st.raf) st.raf = requestAnimationFrame(applyDrag);
    }

    function onTouchEnd(e) {
        if (!st || st.done) return;
        if (!st.active) { abort(); return; }
        const now = performance.now();
        const dt = now - st.lastMoveT;
        const v = dt < 120 ? (st.dx - st.lastMoveX) / Math.max(1, dt) : 0;
        const ratio = st.dx / (window.innerWidth || 390);
        const complete = ratio >= COMPLETE_RATIO || (st.dx > 36 && v > COMPLETE_VELOCITY);
        if (complete) finishSuccess();
        else springBack();
    }

    function onTouchCancel() {
        if (!st || st.done) return;
        if (st.active) springBack();
        else abort();
    }

    function abort() {
        if (!st) return;
        if (st.raf) cancelAnimationFrame(st.raf);
        detach();
        st = null;
    }

    function clearRoom(cur, success) {
        const room = cur.room;
        const list = cur.list;
        const saved = cur.saved || {};
        if (st === cur) st = null;
        if (room) {
            room.classList.remove('chat-swipe-dragging');
            if (saved.transform) room.style.transform = saved.transform;
            else room.style.removeProperty('transform');
            if (saved.transition) room.style.transition = saved.transition;
            else room.style.removeProperty('transition');
            if (saved.bgVal) room.style.setProperty('background-color', saved.bgVal, saved.bgPrio);
            else room.style.removeProperty('background-color');
        }
        if (list) list.classList.remove('chat-swipe-under');
        const nav = cur.nav;
        if (nav) {
            // 成功返回时聊天列表本来就要显示底栏（switchScreen 已设成 flex），只回收层级；
            // 取消时恢复原来的隐藏状态。
            if (success) nav.style.zIndex = saved.navZ || '';
            else {
                nav.style.display = saved.navDisplay || '';
                nav.style.zIndex = saved.navZ || '';
            }
        }
    }

    function waitTransition(cur, fallbackMs, cb) {
        const room = cur.room;
        let fired = false;
        const once = () => {
            if (fired) return;
            fired = true;
            room.removeEventListener('transitionend', onEnd);
            clearTimeout(timer);
            cb();
        };
        const onEnd = (ev) => { if (ev.target === room && ev.propertyName === 'transform') once(); };
        room.addEventListener('transitionend', onEnd);
        const timer = setTimeout(once, fallbackMs);
    }

    function springBack() {
        const cur = st;
        if (!cur || cur.done) return;
        cur.done = true;
        detach();
        if (cur.raf) { cancelAnimationFrame(cur.raf); cur.raf = 0; }
        const room = cur.room;
        cur.dx = 0;
        room.style.transition = 'transform 180ms cubic-bezier(.22,.61,.36,1)';
        requestAnimationFrame(() => {
            try { room.style.transform = 'translate3d(0px,0,0)'; } catch (e) { /* ignore */ }
        });
        waitTransition(cur, 220, () => clearRoom(cur, false));
    }

    function finishSuccess() {
        const cur = st;
        if (!cur || cur.done) return;
        cur.done = true;
        detach();
        if (cur.raf) { cancelAnimationFrame(cur.raf); cur.raf = 0; }
        const room = cur.room;
        room.style.transition = 'transform 200ms cubic-bezier(.22,.61,.36,1)';
        room.style.transform = 'translate3d(100%,0,0)';
        waitTransition(cur, 240, () => {
            // 先切到聊天列表，再撤掉聊天页的拖动定位，避免聊天页闪回原位
            try {
                if (isCMode() && window.CMode && typeof window.CMode.openCHome === 'function') {
                    window.CMode.openCHome();
                } else {
                    window.__mieSkipNextScreenPush = true;
                    window.__isBackNavigation = true;
                    if (typeof window.switchScreen === 'function') {
                        window.switchScreen('chat-list-screen');
                    } else {
                        const btn = room.querySelector('.back-btn[data-target="chat-list-screen"]');
                        if (btn) btn.click();
                    }
                }
            } catch (e) { /* 切屏失败不影响清理 */ }
            clearRoom(cur, true);
        });
    }

    document.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
})();