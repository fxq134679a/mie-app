/* ============================================================
   settings_background.js — 设置 App「后台与保活」折叠组
   组成（index.html 的 data-collapse-key="background" 折叠组）：
     · 后台保活：总开关 + 保活方式（振荡器/静音音频/两者都开/画中画）
     · 消息通知：后台消息通知开关 + Bark 推送（由 notify.js 注入）
   依赖：keep_alive.js（KeepAliveManager）、notify.js（MieNotify）
   ============================================================ */
(function () {
    'use strict';

    // 画中画能力：iPhone App 里看原生桥（TouchBridge.pipStart）；浏览器看标准/网页画中画 API
    function pipSupported() {
        const Kam = window.KeepAliveManager;
        if (Kam && typeof Kam.pipSupported === 'function') {
            try { return !!Kam.pipSupported(); } catch (e) { /* 走兜底 */ }
        }
        return (typeof HTMLVideoElement !== 'undefined'
            && 'requestPictureInPicture' in HTMLVideoElement.prototype)
            || (typeof document !== 'undefined'
                && typeof document.createElement('video').webkitSetPresentationMode === 'function');
    }

    const MODE_TIPS = {
        osc: '振荡器：网页自己凭空发声，完全静音、不冒锁屏播放器；但部分机型后台会被系统收回。',
        audio: '静音音频循环：循环播放一段听不见的声音，切后台/锁屏更可靠；通知栏会挂一个播放器。iOS 原生壳需在壳工程开启后台音频权限（UIBackgroundModes audio），否则一进后台就被掐。',
        both: '两者都开（最稳）：振荡器和静音音频同时跑，最不易被系统掐掉，略耗电。',
        pip: '画中画（不占音频）：靠系统画中画小窗保活，听歌、刷视频都不受影响；iPhone 版由系统原生小窗承载，点「进入画中画」调出小窗，关掉小窗即暂停保活。'
    };

    function modeButtons() {
        return Array.prototype.slice.call(document.querySelectorAll('.ka-mode-btn'));
    }

    function currentMode() {
        return (window.KeepAliveManager && typeof window.KeepAliveManager.getMode === 'function')
            ? window.KeepAliveManager.getMode()
            : 'audio';
    }

    function syncButtons() {
        const mode = currentMode();
        modeButtons().forEach(btn => {
            btn.classList.toggle('active', btn.dataset.kaMode === mode);
        });
        const tip = document.getElementById('ka-mode-tip');
        if (tip && MODE_TIPS[mode]) tip.textContent = MODE_TIPS[mode];

        const pipBtn = document.getElementById('ka-pip-enter');
        if (pipBtn) {
            const show = mode === 'pip' && pipSupported();
            pipBtn.style.display = show ? '' : 'none';
        }
    }

    function refreshStatus() {
        const el = document.getElementById('keep-alive-status');
        if (!el || el.dataset.state === 'off') return;
        const st = window.KeepAliveManager && window.KeepAliveManager.isRunning
            ? window.KeepAliveManager.isRunning()
            : null;
        if (!st) return;
        if (!st.any && st.enabled) {
            if (st.pipClosedByUser) {
                el.textContent = '画中画小窗已关闭，保活已暂停；点「进入画中画」重新开启';
                el.dataset.state = 'partial';
                return;
            }
            // 开关是开的但通道全没了：提示点一下页面恢复
            el.textContent = '通道被系统暂停，点一下页面即可恢复';
            el.dataset.state = 'waiting';
        }
    }

    function bind() {
        modeButtons().forEach(btn => {
            if (btn.__kaBound) return;
            btn.__kaBound = true;
            btn.addEventListener('click', async () => {
                const mode = btn.dataset.kaMode;
                const Kam = window.KeepAliveManager;
                if (!Kam || typeof Kam.setMode !== 'function') return;
                const ok = await Kam.setMode(mode, { userInitiated: true });
                syncButtons();
                if (typeof showToast === 'function') {
                    const names = { osc: '振荡器', audio: '静音音频循环', both: '两者都开', pip: '画中画' };
                    showToast(ok ? ('保活方式已切换：' + names[mode]) : '切换失败');
                }
            });
        });

        const pipBtn = document.getElementById('ka-pip-enter');
        if (pipBtn && !pipBtn.__kaBound) {
            pipBtn.__kaBound = true;
            // 原生小窗不需要网页手势，但按钮仍放在点击里：用户在点，成功率高
            pipBtn.addEventListener('click', async () => {
                const Kam = window.KeepAliveManager;
                if (!Kam || typeof Kam.enterPip !== 'function') return;
                let ok = false;
                try {
                    if (typeof Kam.isEnabled === 'function' && !Kam.isEnabled()) {
                        ok = await Kam.setEnabled(true, { userInitiated: true });
                        const sw = document.getElementById('keep-alive-switch');
                        if (sw) sw.checked = true;
                    } else {
                        ok = await Kam.enterPip({ userInitiated: true });
                    }
                } catch (e) { ok = false; }
                syncButtons();
                if (typeof showToast === 'function') {
                    showToast(ok ? '已进入画中画小窗' : '画中画小窗没有弹出，请保持 App 在前台再点一次');
                }
            });
        }

        const sw = document.getElementById('keep-alive-switch');
        if (sw && !sw.__kaBound) {
            sw.__kaBound = true;
            sw.addEventListener('change', () => {
                setTimeout(syncButtons, 50);   // 开关打开后通道起没起，稍后刷新一次
                setTimeout(refreshStatus, 600);
            });
        }

        window.addEventListener('uwu:keepalive-mode', syncButtons);
        document.addEventListener('visibilitychange', () => setTimeout(refreshStatus, 400));

        // 折叠组每次展开时同步一次按钮与状态
        const group = document.querySelector('.kkt-collapsible[data-collapse-key="background"]');
        if (group && !group.__kaBound) {
            group.__kaBound = true;
            new MutationObserver(() => {
                if (!group.classList.contains('collapsed')) {
                    syncButtons();
                    refreshStatus();
                }
            }).observe(group, { attributes: true, attributeFilter: ['class'] });
        }
    }

    function mountNotify() {
        const host = document.getElementById('mie-notify-host');
        if (!host) return;
        // 让 notify.js 的 boot 把通知设置注入到折叠组里
        window.__mieNotifyUIHost = host;
        if (window.MieNotify && typeof window.MieNotify.injectSettingsUI === 'function') {
            window.MieNotify.injectSettingsUI(host);
        }
    }

    /* 2026-12-12：同一张卡里的三组可折叠（后台与保活 / 后台消息通知 / Heartbeat），
       点标题行展开收起；不跨刷新保留展开状态，每次加载/进入设置 App 默认收起 */
    const LEGACY_SUB_KEY = 'mie_api_bg_sub_open_v1';
    function collapseSubs() {
        document.querySelectorAll('.kkt-sub-collapse[data-sub-key]').forEach(w => {
            w.classList.remove('is-open');
        });
    }
    function bindSubCollapse() {
        try { localStorage.removeItem(LEGACY_SUB_KEY); } catch (e) {}
        collapseSubs();
        const wraps = document.querySelectorAll('.kkt-sub-collapse[data-sub-key]');
        if (!wraps.length) return;
        const screen = document.getElementById('api-settings-screen');
        if (screen && screen.dataset.subCollapseInit !== '1') {
            screen.dataset.subCollapseInit = '1';
            new MutationObserver(() => {
                if (screen.classList.contains('active')) collapseSubs();
            }).observe(screen, { attributes: true, attributeFilter: ['class'] });
        }
        Array.prototype.forEach.call(wraps, (w) => {
            const key = w.dataset.subKey;
            const head = w.querySelector('[data-sub-toggle]');
            if (!head || head.__subBound) return;
            head.__subBound = true;
            head.addEventListener('click', (e) => {
                if (e.target.closest('.kkt-switch, input, select, button, a')) return;
                const open = !w.classList.contains('is-open');
                w.classList.toggle('is-open', open);
                if (open) { syncButtons(); refreshStatus(); }
            });
        });
    }

    function boot() {
        bind();
        bindSubCollapse();
        mountNotify();
        syncButtons();
        refreshStatus();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
