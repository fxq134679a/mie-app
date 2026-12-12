/* =========================================================
   聊天页「+」快捷菜单（长按展开）
   —— 输入框左边那颗「+」单击照旧展开功能栏；长按 0.42s 后，
      在它上方浮出一块 iOS 液态玻璃样式的快捷操作列表：
      重回 / 语音 / 转账 / 识图 / 通话
   —— 列表里的每一项直接复用功能栏里同一个按钮的处理逻辑（element.click()），
      所以行为、权限、提示语都跟原来完全一致，不另写一套。
   window.MieChatQuickMenu = { open, close, isOpen }
   ========================================================= */

(function () {
    'use strict';

    var BTN_ID = 'toggle-expansion-btn';
    var PANEL_ID = 'chat-expansion-panel';
    var MENU_ID = 'chat-quick-menu';
    var LONG_PRESS_MS = 420;
    var MOVE_TOLERANCE = 10;

    // 顺序就是用户要的：重回 → 语音 → 转账 → 识图 → 通话
    // 只写功能名，不加任何说明文字
    var ITEMS = [
        { id: 'regenerate-btn',        label: '重回' },
        { id: 'voice-message-btn',     label: '语音' },
        { id: 'wallet-btn',            label: '转账' },
        { id: 'image-recognition-btn', label: '识图' },
        { id: 'video-call-btn',        label: '通话' }
    ];

    var menu = null;
    var openFlag = false;
    var pressTimer = 0;
    var startX = 0, startY = 0;
    var suppressClick = false;
    var hideTimer = 0;

    function haptic(ms) {
        try {
            if (navigator.vibrate) navigator.vibrate(ms || 8);
        } catch (e) { /* 忽略 */ }
    }

    /* 图标直接用功能栏里现成的那个 svg，保证两处长得一模一样 */
    function iconFor(id) {
        var svg = document.querySelector('#' + PANEL_ID + ' #' + id + ' .expansion-item-icon svg');
        if (svg) return svg.outerHTML;
        var fallback = document.querySelector('#' + PANEL_ID + ' #' + id + ' svg');
        return fallback ? fallback.outerHTML : '';
    }

    function build() {
        if (menu) return menu;
        menu = document.createElement('div');
        menu.id = MENU_ID;
        menu.className = 'cqm';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', '快捷操作');
        menu.setAttribute('aria-hidden', 'true');

        var glass = document.createElement('div');
        glass.className = 'cqm__glass';

        ITEMS.forEach(function (it, i) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'cqm__item';
            btn.setAttribute('role', 'menuitem');
            btn.setAttribute('data-target', it.id);
            btn.style.setProperty('--i', String(i));
            btn.innerHTML =
                '<span class="cqm__ico">' + iconFor(it.id) + '</span>' +
                '<span class="cqm__label">' + it.label + '</span>';
            glass.appendChild(btn);
        });

        menu.appendChild(glass);
        document.body.appendChild(menu);

        menu.addEventListener('click', function (e) {
            var item = e.target.closest ? e.target.closest('.cqm__item') : null;
            if (!item) return;
            e.preventDefault();
            e.stopPropagation();
            runAction(item.getAttribute('data-target'));
        });

        return menu;
    }

    function panelEl() { return document.getElementById(PANEL_ID); }

    function closePanel() {
        var panel = panelEl();
        if (!panel) return;
        panel.classList.remove('visible');
        var btn = document.getElementById(BTN_ID);
        if (btn) btn.classList.remove('rotate-45');
    }

    function place() {
        var btn = document.getElementById(BTN_ID);
        if (!btn || !menu) return;
        var r = btn.getBoundingClientRect();
        var vw = window.innerWidth;
        var vh = window.innerHeight;
        var w = menu.offsetWidth || 232;
        var h = menu.offsetHeight || 0;

        var left = r.left + r.width / 2 - w / 2 + 14;
        left = Math.max(10, Math.min(left, vw - w - 10));

        var top = r.top - h - 10;
        var below = false;
        if (top < 8) {
            top = r.bottom + 10;
            below = true;
        }
        top = Math.max(8, Math.min(top, vh - h - 8));

        menu.style.left = Math.round(left) + 'px';
        menu.style.top = Math.round(top) + 'px';
        menu.classList.toggle('is-below', below);
    }

    function open() {
        var btn = document.getElementById(BTN_ID);
        if (!btn) return;
        build();
        closePanel();
        clearTimeout(hideTimer);
        menu.style.display = 'block';
        menu.setAttribute('aria-hidden', 'false');
        // 先量高度再摆位置，避免从屏幕外滑进来
        place();
        openFlag = true;
        menu.classList.add('is-open');
        btn.classList.add('cqm-host-pressed');
        haptic(10);
        settle();
    }

    /* 收起功能栏有一段高度过渡，按钮会往上/往下挪；这段时间里每帧跟着重新贴一次，
       否则菜单会停在旧位置，和按钮之间留出一大截空隙 */
    function settle() {
        var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
        function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
        (function step() {
            if (!openFlag || !menu) return;
            place();
            if (now() - t0 < 520) requestAnimationFrame(step);
        })();
    }

    function close() {
        if (!menu) return;
        openFlag = false;
        menu.classList.remove('is-open');
        menu.setAttribute('aria-hidden', 'true');
        var btn = document.getElementById(BTN_ID);
        if (btn) btn.classList.remove('cqm-host-pressed');
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () {
            if (!openFlag && menu) {
                menu.style.display = 'none';
                menu.classList.remove('is-below');
            }
        }, 260);
    }

    function runAction(id) {
        if (!id) return;
        close();
        // 等玻璃收一下再触发，避免面板/弹窗和菜单叠在一起
        setTimeout(function () {
            var target = document.getElementById(id);
            if (!target) return;
            if (target.style.display === 'none') {
                // 被隐藏的功能由功能集管理控制，直接给一句提示，不要静默失败
                if (typeof showToast === 'function') showToast('这个功能被隐藏了，去「管理」里打开');
                return;
            }
            target.click();
        }, 90);
    }

    /* ── 长按识别 ── */
    function cancelPress() {
        if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
    }

    function fire() {
        pressTimer = 0;
        suppressClick = true;
        open();
    }

    document.addEventListener('pointerdown', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('#' + BTN_ID) : null;
        if (btn) {
            if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
            cancelPress();
            startX = e.clientX || 0;
            startY = e.clientY || 0;
            pressTimer = setTimeout(fire, LONG_PRESS_MS);
            return;
        }
        if (openFlag) {
            var inside = e.target && e.target.closest ? e.target.closest('#' + MENU_ID) : null;
            if (!inside) close();
        }
    }, true);

    document.addEventListener('pointermove', function (e) {
        if (!pressTimer) return;
        if (Math.abs((e.clientX || 0) - startX) > MOVE_TOLERANCE ||
            Math.abs((e.clientY || 0) - startY) > MOVE_TOLERANCE) {
            cancelPress();
        }
    }, { passive: true });

    document.addEventListener('pointerup', cancelPress, true);
    document.addEventListener('pointercancel', cancelPress, true);

    // 长按结束后浏览器还会补一个 click，这里把它掐掉，否则功能栏会跟着弹开
    document.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('#' + BTN_ID) : null;
        if (!suppressClick) return;
        if (btn) {
            e.preventDefault();
            e.stopPropagation();
            suppressClick = false;
            return;
        }
        suppressClick = false;
    }, true);

    // iOS 上长按会弹「拷贝 / 分享」菜单
    document.addEventListener('contextmenu', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('#' + BTN_ID) : null;
        if (btn) {
            e.preventDefault();
            return;
        }
        if (openFlag) {
            var inside = e.target && e.target.closest ? e.target.closest('#' + MENU_ID) : null;
            if (!inside) close();
        }
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && openFlag) close();
    });

    window.addEventListener('resize', function () { if (openFlag) place(); });
    window.addEventListener('scroll', function () { if (openFlag) place(); }, true);

    window.MieChatQuickMenu = {
        open: open,
        close: close,
        get isOpen() { return openFlag; }
    };
})();
