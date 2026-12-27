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
        ppLoading = (async function () {
            // X 的配套脚本（x_bridge 等）也改为按需加载：加载 pp.js 前先确保它们就绪
            if (window.MieLazyApps && typeof window.MieLazyApps.ensureGroup === 'function') {
                try { await window.MieLazyApps.ensureGroup('xmods'); } catch (e) { }
            }
            const ok = await inject('js/modules/pp.js?v=20261208lz1');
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
        })();
        return ppLoading;
    }

    /* 启动完成后再等首屏喘口气（2.5 秒）；只预载很小的音效数据。
       pp.js 5.5MB 不再后台自动加载：手机上 2.5 秒后突然解析会让正在操作的界面卡一下，
       改为第一次点 X 时再按需加载（switchScreen 守卫会显示「加载中」并自动进入）。 */
    function idleStart() {
        setTimeout(() => {
            const idle = window.requestIdleCallback || (fn => setTimeout(fn, 200));
            idle(() => { loadSfx(); });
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

    /* docx 解析库：优先用本地 libs/mammoth.browser.min.js，没有/加载失败再退回外网 CDN */
let mammothPromise = null;
window.ensureMammothLoaded = function () {
    if (typeof mammoth !== 'undefined') return Promise.resolve(true);
    if (mammothPromise) return mammothPromise;
    const loadOne = (src) => new Promise((resolve) => {
        let s = null;
        try { s = document.createElement('script'); } catch (e) { resolve(false); return; }
        s.src = src;
        s.async = true;
        // 页面里有 AMD 的 define，UMD 包会注册成 AMD 模块而不挂到 window；加载期间先临时屏蔽
        const savedDefine = window.define;
        window.define = undefined;
        let settled = false;
        const restore = () => {
            if (savedDefine !== undefined && window.define !== savedDefine) window.define = savedDefine;
        };
        const done = (ok) => {
            if (settled) return; settled = true; restore();
            resolve(ok || typeof mammoth !== 'undefined');
        };
        s.onload = () => done(typeof mammoth !== 'undefined');
        s.onerror = () => done(false);
        setTimeout(() => done(typeof mammoth !== 'undefined'), 6000);
        (document.body || document.head).appendChild(s);
    });
    mammothPromise = (async () => {
        if (await loadOne('libs/mammoth.browser.min.js')) return true;
        if (await loadOne('https://unpkg.com/mammoth@1.4.21/mammoth.browser.min.js')) return true;
        window.__mammothFail = true;
        mammothPromise = null;
        return false;
    })();
    return mammothPromise;
};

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
