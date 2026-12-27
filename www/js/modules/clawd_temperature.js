// 角色专属温度：把 clawd-thinking 思考滑块当作聊天温度控制
// 组件版权：Copyright (c) 2026 FeiFei (@nextoneforeal)，PolyForm Noncommercial 1.0.0
(function () {
    const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
    const LEVEL_TEMPS = { low: 0.2, medium: 0.6, high: 1.0, xhigh: 1.5, max: 2.0 };
    const SOUND_KEY = 'mie-clawd-temp-sound';
    let control = null;
    let mountToken = 0;
    let switchBound = false;
    let mountRetry = 0;

    const globalTemp = () => {
        const s = (typeof db !== 'undefined' && db.apiSettings) || {};
        return (s.temperatureEnabled !== false && Number.isFinite(Number(s.temperature)))
            ? Number(s.temperature) : 1.0;
    };

    const levelForTemp = (t) => {
        let best = 'high', dist = Infinity;
        for (const id of LEVELS) {
            const d = Math.abs(LEVEL_TEMPS[id] - Number(t));
            if (d < dist) { dist = d; best = id; }
        }
        return best;
    };

    const currentChar = () => {
        let id = null;
        try { id = currentChatId; } catch (e) { id = window.currentChatId; }
        if (!id || typeof db === 'undefined' || !db.characters) return null;
        return db.characters.find(c => c.id === id) || null;
    };

    const isEnabled = (c) => !!(c && c.charTempEnabled && Number.isFinite(Number(c.charTemperature)));

    // 当前生效温度：开着用角色自己的，关着用全局
    const activeTemp = (c) => isEnabled(c) ? Number(c.charTemperature) : globalTemp();

    function paintStatus() {
        bindSwitch();
        const c = currentChar();
        const on = isEnabled(c);
        const sw = document.getElementById('char-temp-enabled');
        if (sw) sw.checked = on;
        const host = document.getElementById('char-temp-clawd');
        if (host) host.classList.toggle('is-off', !on);
        // 关闭态：滑块留灰色占位，上方一行说明，避免展开后一片空白
        const hint = document.getElementById('char-temp-hint');
        if (hint) {
            hint.classList.toggle('is-on', !on);
            hint.textContent = on ? '' : ('未开启，当前跟随全局温度 ' + globalTemp().toFixed(1));
        }
    }

    async function setEnabled(on) {
        const c = currentChar();
        if (!c) return;
        if (on) {
            const lv = (control && control.value) ? control.value : levelForTemp(globalTemp());
            c.charTempEnabled = true;
            c.charTemperature = LEVEL_TEMPS[lv] !== undefined ? LEVEL_TEMPS[lv] : 1.0;
        } else {
            c.charTempEnabled = false;
        }
        if (typeof saveData === 'function') await saveData();
        paintStatus();
    }

    async function persistLevel(next) {
        const c = currentChar();
        if (!c || !isEnabled(c)) return;
        if (LEVEL_TEMPS[next] === undefined) return;
        c.charTemperature = LEVEL_TEMPS[next];
        if (typeof saveData === 'function') await saveData();
        paintStatus();
    }

    function bindSwitch() {
        if (switchBound) return;
        const sw = document.getElementById('char-temp-enabled');
        if (!sw) return;
        switchBound = true;
        sw.addEventListener('change', () => setEnabled(sw.checked));
    }

    function release() {
        mountToken++;
        mountRetry = 0;
        if (control) {
            try { control.destroy(); } catch (e) { /* 忽略销毁异常 */ }
            control = null;
        }
        const el = document.getElementById('char-temp-clawd');
        if (el) el.innerHTML = '';
        stopCrabMirror();
    }

    // 组件自带的「跟随全局温度」工具栏、档位说明、对话气泡隐藏掉（widget 异步挂载，需要轮询补样式）
    // 另外把滑块圆钮里的螃蟹镜像到一个普通 canvas 上：iOS WKWebView 不会合成 foreignObject 里的 canvas，
    // 直接导致圆钮里螃蟹空白，镜像到普通 layer 就正常了。
    function hideBuiltinChrome(el, tries) {
        const host = el.querySelector('thinking-effort');
        const shadow = host && host.shadowRoot;
        if (shadow) {
            if (!shadow.querySelector('style[data-mie-temp]')) {
                const style = document.createElement('style');
                style.setAttribute('data-mie-temp', '1');
                style.textContent = [
                    '.eg-hint{display:none!important}',
                    '.eg-say{display:none!important}',
                    // iOS 不会合成 foreignObject 里的 canvas，还会把它渲染成灰色块；螃蟹改由下面的镜像 canvas 显示
                    '.eg-thumb foreignObject{display:none!important}',
                    '.mie-crab-mirror{position:absolute;left:2px;top:2px;width:52px;height:52px;pointer-events:none;z-index:3;image-rendering:pixelated}'
                ].join('');
                shadow.appendChild(style);
            }
            startCrabMirror(shadow, mountToken);
            return;
        }
        if ((tries || 0) < 20) {
            setTimeout(() => hideBuiltinChrome(el, (tries || 0) + 1), 200);
        }
    }

    // 把 foreignObject 里的螃蟹 canvas 同步拷到普通 canvas 上（iOS 才看得见）；只在组件真正画完一帧时拷，不另起循环
    let mirrorToken = -1;
    let mirrorHost = null;
    let mirrorHandler = null;
    function startCrabMirror(shadow, token) {
        if (mirrorToken === token && mirrorHost === shadow.host) return;
        stopCrabMirror();
        mirrorToken = token;
        mirrorHost = shadow.host;
        const copy = () => {
            const bbs = shadow.querySelector('.eg-bbs');
            const art = shadow.querySelector('.clawd-effort-stage canvas');
            if (!bbs || !art) return;
            let mirror = bbs.querySelector('.mie-crab-mirror');
            if (!mirror) {
                mirror = document.createElement('canvas');
                mirror.className = 'mie-crab-mirror';
                mirror.width = art.width || 256;
                mirror.height = art.height || 256;
                bbs.appendChild(mirror);
            }
            const ctx = mirror.getContext('2d');
            if (ctx) {
                ctx.clearRect(0, 0, mirror.width, mirror.height);
                try { ctx.drawImage(art, 0, 0, mirror.width, mirror.height); } catch (e) { /* 忽略拷贝失败 */ }
            }
        };
        mirrorHandler = () => {
            if (token !== mountToken) return;
            copy();
        };
        mirrorHost.addEventListener('clawd-frame', mirrorHandler);
        copy();
    }

    function stopCrabMirror() {
        if (mirrorHost && mirrorHandler) {
            try { mirrorHost.removeEventListener('clawd-frame', mirrorHandler); } catch (e) { /* 忽略 */ }
        }
        mirrorHost = null;
        mirrorHandler = null;
        mirrorToken = -1;
    }

    async function mount() {
        const screen = document.getElementById('chat-settings-screen');
        const tab = document.getElementById('setting-tab-exclusive');
        const section = document.getElementById('setting-exclusive-reply');
        const tempSection = document.getElementById('setting-exclusive-temp');
        if (!screen?.classList.contains('active') || !tab?.classList.contains('active') || !section?.open || !tempSection?.open) {
            release();
            return;
        }
        const el = document.getElementById('char-temp-clawd');
        if (!el) return;
        const c = currentChar();
        if (!c) return;
        bindSwitch();
        const token = ++mountToken;
        if (control) {
            try { control.destroy(); } catch (e) { /* 忽略销毁异常 */ }
            control = null;
        }
        el.innerHTML = '';
        paintStatus();
        // file://（iOS WKWebView IPA）下动态 import() 被禁，改用 classic script 标签加载 classic 版
        try {
            await new Promise((resolve, reject) => {
                if (window.ClawdThinking) return resolve();
                const sc = document.createElement('script');
                sc.src = 'js/lib/clawd-thinking/src/clawd-thinking.classic.js?v=20261226audit2';
                sc.onload = () => window.ClawdThinking ? resolve() : reject(new Error('组件未就绪'));
                sc.onerror = () => { sc.remove(); reject(new Error('脚本加载失败')); };
                document.head.appendChild(sc);
            });
        } catch (e) {
            console.warn('[专属温度] 组件加载失败', e);
            el.innerHTML = '<p style="font-size:calc(12px * var(--app-font-scale, 1));color:#c66;padding:6px 0;">滑块组件加载失败，请刷新页面重试</p>';
            return;
        }
        if (token !== mountToken) return;
        // 永远用具体档位（不用 auto），跟随全局与否由上面的开关控制
        const value = levelForTemp(activeTemp(c));
        control = window.ClawdThinking.createClawdThinking(el, {
            levels: LEVELS,
            value,
            theme: 'auto',
            sound: true,
            storageKey: SOUND_KEY,
            recommended: levelForTemp(globalTemp()),
            onChange: (next) => persistLevel(next)
        });
        hideBuiltinChrome(el);
        paintStatus();
        // details 刚展开时容器可能还没量到宽度，组件会按 0 宽排版（看起来像没出现）。量到异常就重挂一次。
        requestAnimationFrame(() => {
            if (token !== mountToken) return;
            const r = el.getBoundingClientRect();
            if (r.width < 80 && tempSection.open && mountRetry < 3) {
                mountRetry++;
                setTimeout(mount, 150);
            } else if (r.width >= 80) {
                mountRetry = 0;
            }
        });
    }

    window.ClawdTemp = {
        mount,
        release,
        paintStatus,
        setEnabled,
        levelForTemp,
        LEVEL_TEMPS,
        getState: () => control ? {
            value: control.value,
            temp: LEVEL_TEMPS[control.value]
        } : null
    };
})();