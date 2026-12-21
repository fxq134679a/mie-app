// 吃了么 · 宿主模块：角色选择 + iframe 装载 + 返回主屏
// 每个创建的角色都有自己独立的美食账本（数据按角色隔离，见 local-book.js）
// 角色需在「角色设置 → 吃了么记录」开启后才会出现在这里
(function () {
    'use strict';
    const LS_KEY = 'mie-food-char';
    const V = '20261220food2';
    let currentChar = null;

    // 只列出开启了「吃了么记录」的角色
    function charList() {
        const all = (typeof db !== 'undefined' && db.characters) || [];
        return all.filter((c) => c && c.foodRecordEnabled);
    }
    function charName(c) {
        return (c && (c.remarkName || c.realName)) || '角色';
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
        });
    }

    // ── 样式（只挂一次） ──
    function ensureCss() {
        if (document.getElementById('hye-host-css')) return;
        const css = document.createElement('style');
        css.id = 'hye-host-css';
        css.textContent = `
#have-you-eaten-screen { background: var(--bg, #f6f4ef); }
#hye-char-switch {
    position: absolute; top: calc(env(safe-area-inset-top, 0px) + 12px); right: 12px; z-index: 20;
    display: none; align-items: center; gap: 7px; max-width: 46vw;
    padding: 6px 12px 6px 7px; border: 1px solid color-mix(in srgb, var(--line, #e6e0d6) 80%, transparent);
    border-radius: 999px; background: color-mix(in srgb, var(--card, #fff) 78%, transparent);
    backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    box-shadow: 0 2px 10px rgba(0,0,0,.10);
    font-family: inherit; font-size: calc(12.5px * var(--app-font-scale, 1)); font-weight: 600; color: var(--ink, #2c2620);
    cursor: pointer; pointer-events: auto;
}
#hye-char-switch.on { display: inline-flex; }
#hye-char-switch.hye-away { display: none; }   /* iframe 里有顶栏右侧按钮（完成/编辑/清空）时先收起来，别压着它们 */
#hye-char-switch .hye-av2 {
    flex: none; width: 22px; height: 22px; border-radius: 50%;
    background-size: cover; background-position: center; background-color: var(--maple, #c96f4a);
    display: flex; align-items: center; justify-content: center;
    font-size: calc(10px * var(--app-font-scale, 1)); font-weight: 700; color: #fff;
}
#hye-char-switch .hye-nm2 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 液态玻璃风格的角色切换下拉：贴在右上角图标正下方 */
#hye-char-menu {
    position: absolute;
    top: calc(env(safe-area-inset-top, 0px) + 54px); right: 12px; z-index: 40;
    min-width: 200px; max-width: 64vw; max-height: 56vh; overflow-y: auto;
    padding: 8px;
    border-radius: 20px;
    background: color-mix(in srgb, var(--card, #fff) 52%, transparent);
    backdrop-filter: blur(28px) saturate(180%); -webkit-backdrop-filter: blur(28px) saturate(180%);
    border: 1px solid rgba(255,255,255,.55);
    box-shadow:
        0 12px 40px rgba(0,0,0,.16),
        inset 0 1px 0 rgba(255,255,255,.65),
        inset 0 -1px 0 rgba(255,255,255,.25),
        inset 1px 0 0 rgba(255,255,255,.35),
        inset -1px 0 0 rgba(255,255,255,.35);
    opacity: 0; transform: translateY(-8px) scale(.96); transform-origin: top right;
    pointer-events: none;
    transition: opacity .22s ease, transform .22s cubic-bezier(.22,.77,.23,1);
}
#hye-char-menu.on { opacity: 1; transform: none; pointer-events: auto; }
#hye-char-list { display: flex; flex-direction: column; gap: 2px; }
#hye-char-list .hye-char {
    display: flex; align-items: center; gap: 12px; width: 100%;
    padding: 10px 10px; border: 0; background: none; border-radius: 14px;
    font-family: inherit; text-align: left; cursor: pointer; color: var(--ink, #2c2620);
}
#hye-char-list .hye-char:active { background: color-mix(in srgb, var(--ink, #2c2620) 6%, transparent); }
#hye-char-list .hye-char.on { background: color-mix(in srgb, var(--maple, #c96f4a) 14%, transparent); }
#hye-char-list .hye-av {
    flex: none; width: 40px; height: 40px; border-radius: 50%;
    background-size: cover; background-position: center;
    display: flex; align-items: center; justify-content: center;
    font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; color: #fff;
}
#hye-char-list .hye-nm { flex: 1; min-width: 0; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#hye-char-list .hye-cur { font-size: calc(11.5px * var(--app-font-scale, 1)); color: var(--maple, #c96f4a); flex: none; }
#hye-char-empty { padding: 18px 8px 22px; font-size: calc(13.5px * var(--app-font-scale, 1)); color: var(--sub, #9a938a); text-align: center; line-height: 1.7; }
#hye-char-list .hye-sep { height: 1px; margin: 5px 8px; background: color-mix(in srgb, var(--ink, #2c2620) 10%, transparent); }
#hye-char-list .hye-av svg { width: 20px; height: 20px; fill: none; stroke: #fff; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
#hye-char-list .hye-style .hye-av { background: linear-gradient(135deg, #f0a274, #c6542b); }

/* 装载失败 / 空态的全屏兜底：不再让页面无声地空着 */
#hye-fallback {
    position: absolute; inset: 0; z-index: 15;   /* 压过 iframe，但让右上角切换按钮(z20)仍可点 */
    display: flex; align-items: center; justify-content: center;
    background: var(--bg, #f6f4ef);
}
#hye-fallback[hidden] { display: none; }
#hye-fallback .hye-fb-card {
    display: flex; flex-direction: column; align-items: center; gap: 12px;
    padding: 34px 30px; border-radius: 22px; text-align: center;
    background: color-mix(in srgb, var(--card, #fffdfa) 88%, transparent);
    box-shadow: 0 4px 14px rgba(43,39,36,.07), 0 14px 34px -14px rgba(43,39,36,.20);
    max-width: 78vw;
}
#hye-fallback .hye-fb-emoji { font-size: calc(34px * var(--app-font-scale, 1)); line-height: 1; }
#hye-fallback p { margin: 0; font-size: calc(14px * var(--app-font-scale, 1)); line-height: 1.8; color: var(--sub, #6e665f); }
#hye-fallback button {
    border: 0; border-radius: 999px; padding: 9px 26px; cursor: pointer;
    background: var(--maple, #a84b33); color: var(--on-maple, #fff);
    font-family: inherit; font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600;
    box-shadow: 0 3px 10px -2px rgba(168,75,51,.45);
}
#hye-fallback button:active { transform: scale(.95); }`;
        document.head.appendChild(css);
    }

    function avatarBg(c) {
        if (c && typeof c.avatar === 'string' && c.avatar) return `background-image:url("${esc(c.avatar)}")`;
        const name = charName(c);
        let h = 0;
        for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
        const hue = h % 360;
        return `background:hsl(${hue},52%,56%)`;
    }
    function initial(c) { return charName(c).charAt(0) || '角'; }

    // ── 角色切换下拉（液态玻璃） ──
    function ensureMenu() {
        const screen = document.getElementById('have-you-eaten-screen');
        if (!screen || document.getElementById('hye-char-menu')) return;
        screen.insertAdjacentHTML('beforeend', `
<button type="button" id="hye-char-switch" aria-label="切换角色"></button>
<div id="hye-char-menu">
    <div id="hye-char-list"></div>
    <div id="hye-char-empty" hidden>还没有开启「吃了么记录」的角色<br>先去角色设置里打开吧</div>
</div>
<div id="hye-fallback" hidden>
    <div class="hye-fb-card">
        <div class="hye-fb-emoji">🍚</div>
        <p id="hye-fb-msg"></p>
        <button type="button" id="hye-fb-retry">重新加载</button>
    </div>
</div>`);
        document.getElementById('hye-fb-retry')?.addEventListener('click', () => {
            if (currentChar) loadFrame(currentChar);
            else { hideFallback(); window.FoodApp.open(); }
        });
        // iframe 真正加载完成 → 撤看门狗、收兜底
        const frame = document.getElementById('have-you-eaten-iframe');
        if (frame && !frame.dataset.fbBound) {
            frame.dataset.fbBound = '1';
            frame.addEventListener('load', () => {
                clearTimeout(watchdogTimer);
                // load 后内容还要建 DOM，再确认一次；有内容才收兜底
                setTimeout(() => { if (iframeLooksAlive()) hideFallback(); }, 800);
            });
        }
        // 点击下拉以外的地方收起
        document.addEventListener('pointerdown', (e) => {
            const menu = document.getElementById('hye-char-menu');
            if (!menu || !menu.classList.contains('on')) return;
            if (menu.contains(e.target) || e.target.closest('#hye-char-switch')) return;
            hideMenu();
        });
    }

    function renderMenu() {
        const list = document.getElementById('hye-char-list');
        const empty = document.getElementById('hye-char-empty');
        if (!list) return;
        const chars = charList();
        if (empty) empty.hidden = chars.length > 0;
        const frame = document.getElementById('have-you-eaten-iframe');
        const canStyle = !!(frame && frame.src && frame.src.indexOf('have-you-eaten/index.html') >= 0);
        const GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
        list.innerHTML = chars.map((c) => {
            const on = currentChar && String(currentChar) === String(c.id) ? ' on' : '';
            return `<button type="button" class="hye-char${on}" data-id="${esc(c.id)}">
                <span class="hye-av" style="${avatarBg(c)}">${esc(initial(c))}</span>
                <span class="hye-nm">${esc(charName(c))}</span>
                ${on ? '<span class="hye-cur">当前</span>' : ''}
            </button>`;
        }).join('') + (canStyle ? `<div class="hye-sep"></div>
            <button type="button" class="hye-char hye-style" id="hye-style-btn">
                <span class="hye-av">${GEAR}</span>
                <span class="hye-nm">皮肤与摆法</span>
                <span class="hye-cur">去换 ›</span>
            </button>` : '');
        list.querySelectorAll('.hye-char[data-id]').forEach((btn) => {
            btn.addEventListener('click', () => { pickChar(btn.dataset.id); });
        });
        const sb = list.querySelector('#hye-style-btn');
        if (sb) sb.addEventListener('click', () => {
            hideMenu();
            try { frame.contentWindow.FoodApp.openStyle(); } catch (e) { /* iframe 还没就绪 */ }
        });
    }

    function showMenu() {
        ensureMenu();
        renderMenu();
        document.getElementById('hye-char-menu')?.classList.add('on');
    }
    function hideMenu() {
        document.getElementById('hye-char-menu')?.classList.remove('on');
    }

    // ── 装载 ──
    let watchdogTimer = null;
    function showFallback(msg, withRetry) {
        const fb = document.getElementById('hye-fallback');
        if (!fb) return;
        fb.querySelector('#hye-fb-msg').innerHTML = msg;
        fb.querySelector('#hye-fb-retry').style.display = withRetry ? '' : 'none';
        fb.hidden = false;
    }
    function hideFallback() {
        const fb = document.getElementById('hye-fallback');
        if (fb) fb.hidden = true;
    }
    function iframeLooksAlive() {
        const frame = document.getElementById('have-you-eaten-iframe');
        if (!frame) return false;
        try {
            const d = frame.contentDocument;
            return d && d.getElementById('app') && d.getElementById('app').children.length > 0;
        } catch (e) { return true; /* 跨域读不到 = 已加载别的页，别误报 */ }
    }
    function armWatchdog() {
        clearTimeout(watchdogTimer);
        watchdogTimer = setTimeout(() => {
            if (!iframeLooksAlive()) {
                showFallback('页面没加载出来', true);
            }
        }, 6000);
    }
    function loadFrame(charId) {
        const frame = document.getElementById('have-you-eaten-iframe');
        const switchBtn = document.getElementById('hye-char-switch');
        if (!frame) return;
        currentChar = String(charId);
        try { localStorage.setItem(LS_KEY, currentChar); } catch (e) { /* 无痕模式忽略 */ }
        frame.dataset.loaded = 'true';
        hideFallback();
        frame.src = `js/lib/have-you-eaten/index.html?char=${encodeURIComponent(currentChar)}&v=${V}`;
        if (switchBtn) {
            const c = charList().find((x) => String(x.id) === currentChar);
            switchBtn.classList.remove('hye-away');
            switchBtn.classList.add('on');
            switchBtn.innerHTML = `<span class="hye-av2" style="${avatarBg(c)}">${esc(initial(c))}</span><span class="hye-nm2">${esc(charName(c))}</span>`;
        }
        armWatchdog();
        hideMenu();
    }

    function pickChar(id) {
        if (currentChar && String(currentChar) === String(id)) {
            hideMenu();
            return;
        }
        loadFrame(id);
    }

    window.FoodApp = {
        open() {
            ensureCss();
            ensureMenu();
            const switchBtn = document.getElementById('hye-char-switch');
            if (switchBtn && !switchBtn.dataset.bound) {
                switchBtn.dataset.bound = '1';
                switchBtn.addEventListener('click', () => {
                    const menu = document.getElementById('hye-char-menu');
                    if (menu && menu.classList.contains('on')) hideMenu(); else showMenu();
                });
            }
            const chars = charList();
            // 当前角色被关掉了「吃了么记录」→ 作废重选
            if (currentChar && !chars.some((c) => String(c.id) === String(currentChar))) {
                currentChar = null;
                try { localStorage.removeItem(LS_KEY); } catch (e) { /* 忽略 */ }
            }
            if (currentChar) {
                // 自愈：上次已经选过角色，但 iframe 里没有内容（被重置/加载失败）→ 重新装
                if (!iframeLooksAlive() && !document.getElementById('have-you-eaten-iframe').src.includes('have-you-eaten/index.html')) {
                    loadFrame(currentChar);
                } else {
                    hideFallback();
                    armWatchdog();
                }
                return;
            }
            if (chars.length) {
                let last = null;
                try { last = localStorage.getItem(LS_KEY); } catch (e) { /* 忽略 */ }
                if (last && chars.some((c) => String(c.id) === String(last))) {
                    loadFrame(last);                    // 上次看的谁，这次还是谁
                } else {
                    loadFrame(chars[Math.floor(Math.random() * chars.length)].id);   // 第一次：随机进一个角色
                }
            } else {
                // 没有可用角色：按钮不亮，屏幕上直接给可见引导（不能只藏在收起的菜单里）
                if (switchBtn) switchBtn.classList.remove('on');
                showFallback('还没有开启「吃了么记录」的角色<br>先去 角色设置 → 功能 里打开吧', false);
            }
        }
    };

    window.addEventListener('message', function (event) {
        const frame = document.getElementById('have-you-eaten-iframe');
        if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === 'mie-food-home') switchScreen('home-screen');
        if (event.data?.type === 'mie-food-chrome') {   // 吃了么里顶栏右侧有按钮（完成/编辑/清空）时，把角色药丸先收起来，别压着它们
            const sw = document.getElementById('hye-char-switch');
            if (!sw) return;
            const away = !event.data.pill;
            sw.classList.toggle('hye-away', away);
            if (away) hideMenu();
        }
    });
})();
