/* ============================================================
   lazy_boot — 启动提速
   把不在首屏路径上的大块头挪出关键路径，App 启动完成后再拉：
     · js/modules/pp.js   5.4MB（X 社交模块，占启动脚本量近 80%）
     · js/sfx_data.js     192KB（默认音效数据，播放音效时才读 window.MIE_SFX_DATA）
   pp.js 没就绪时点 X 图标：switchScreen 守卫会把请求挂起，
   加载完成（mie:pp-ready 事件）后自动进入。
   ============================================================ */
(function () {
    'use strict';

    let sfxLoaded = false;
    let ppLoaded = false;
    let ppLoading = null;
    let pendingXOpen = false;

    function inject(src) {
        return new Promise((resolve) => {
            const s = document.createElement('script');
            s.src = src;
            s.onload = () => resolve(true);
            s.onerror = () => { console.warn('[LazyBoot] 加载失败:', src); resolve(false); };
            (document.body || document.head).appendChild(s);
        });
    }

    function loadSfx() {
        if (sfxLoaded) return;
        sfxLoaded = true;
        inject('js/sfx_data.js?v=20261208lz1');
    }

    function loadPp() {
        if (ppLoaded) return Promise.resolve(true);
        if (ppLoading) return ppLoading;
        ppLoading = inject('js/modules/pp.js?v=20261208lz1').then(ok => {
            ppLoading = null;
            if (ok) {
                ppLoaded = true;
                document.dispatchEvent(new CustomEvent('mie:pp-ready'));
                if (pendingXOpen) {
                    pendingXOpen = false;
                    setTimeout(() => {
                        // switchScreen 是 const 声明（不在 window 上），走全局词法访问
                        if (document.getElementById('x-social-screen')
                            && typeof switchScreen === 'function') {
                            switchScreen('x-social-screen');
                        }
                    }, 60);
                }
            }
            return ok;
        });
        return ppLoading;
    }

    /* 启动完成后再等首屏喘口气（2.5 秒），然后空闲时拉大模块 */
    function idleStart() {
        setTimeout(() => {
            const idle = window.requestIdleCallback || (fn => setTimeout(fn, 200));
            idle(() => { loadSfx(); loadPp(); });
        }, 2500);
    }

    function waitBooted() {
        if (window.__mieBooted) { idleStart(); return; }
        let tries = 0;
        const t = setInterval(() => {
            tries++;
            if (window.__mieBooted || tries > 48) {   // 最多等 12 秒，卡死也要拉
                clearInterval(t);
                idleStart();
            }
        }, 250);
    }

    window.MieLazy = {
        load: loadPp,
        isReady: () => ppLoaded,
        /** switchScreen 守卫用：pp 未就绪时记录待打开请求并触发加载 */
        requestX() {
            if (ppLoaded) return true;
            pendingXOpen = true;
            loadPp();
            return false;
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', waitBooted);
    } else {
        waitBooted();
    }
})();
