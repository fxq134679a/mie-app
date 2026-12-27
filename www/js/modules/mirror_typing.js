/* MIE 镜像输入框：复用正常聊天请求，在模型回复前插入公开的起草/删改演出。
   只读取 <mirror-input> 区块里的白名单动作，区块外内容仍走原有消息解析。 */
(function () {
    'use strict';

    const OPEN_RE = /<mirror-input\s*>/i;
    const CLOSE_RE = /<\/mirror-input\s*>/i;
    const OPEN_PREFIX = '<mirror-input';
    const CLOSE_PREFIX = '</mirror-input';
    const ALLOWED = { invite: 1, draft: 1, append: 1, send: 1, cancel: 1, pause: 1 };
    const MAX_ACTIONS = 24;
    const MAX_TEXT = 260;
    const MAX_PAUSE = 2000;
    const MAX_TRACES = 60;
    const REPLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.1-5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4.2 4.8v4h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    let liveWidget = null;     // { widget, turn, host, owner, guardTimer, cleanupTimer, turnState }
    let replayWidget = null;   // { widget, host, owner, cleanupTimer }
    let widgetSeq = 0;

    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    function escHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function cleanPublicText(value) {
        let t = String(value == null ? '' : value);
        if (t.length > 4000) t = t.slice(0, 4000);
        t = t.replace(/<(thinking|think|tool_call|tool_calls|tool_result|function_call|function_calls|invoke)[^>]*>[\s\S]*?<\/\1>/gi, '');
        t = t.replace(/\[\[\s*THOUGHT\s*[:：][\s\S]*?\]\]/gi, '');
        t = t.replace(/<\/?(?:thinking|think|tool_call|tool_calls|tool_result|function_call|function_calls|invoke)[^>]*>/gi, '');
        t = t.replace(/\u0000/g, '');
        if (t.length > MAX_TEXT) t = t.slice(0, MAX_TEXT);
        return t.trim();
    }

    function displayNameOf(chat) {
        return (chat && (chat.remarkName || chat.realName || chat.name)) || 'TA';
    }

    function chatHasMirror(chat) {
        return !!(chat && chat.mirrorTypingEnabled === true);
    }

    function currentChatMatches(chatId, chatType) {
        try {
            return chatType === 'private' && String(currentChatId) === String(chatId) && currentChatType === 'private';
        } catch (e) { return false; }
    }

    function activeMode() {
        try {
            if (window.AMode && typeof window.AMode.isEnabled === 'function' && window.AMode.isEnabled()) return 'a';
            if (window.CMode && typeof window.CMode.isEnabled === 'function' && window.CMode.isEnabled()) return 'c';
        } catch (e) { /* ignore */ }
        return 'phone';
    }

    function composerOf(mode) {
        if (mode === 'c') return document.querySelector('#c-app .c-foot');
        if (mode === 'a') return document.querySelector('#a-app .a-foot');
        return document.querySelector('#chat-room-screen .chat-input-wrapper');
    }

    function currentComposer() {
        const mode = activeMode();
        const foot = composerOf(mode);
        if (!foot) return null;
        const r = foot.getBoundingClientRect();
        if (r.width < 40 || r.height < 8) return null;
        return { mode, foot };
    }

    function isDarkFor(mode) {
        try {
            if (document.body.classList.contains('dark-mode')) return true;
            if (mode === 'c') {
                const app = document.getElementById('c-app');
                return !!(app && app.getAttribute('data-c-theme') === 'night');
            }
        } catch (e) { /* ignore */ }
        return false;
    }

    function themeFor(mode) {
        const dark = isDarkFor(mode);
        if (mode === 'c') {
            return dark ? {
                tint: '#1e9e57', btnColor: '#ffffff', panelBg: 'rgba(32,32,34,.95)', ink: '#f2f2f2',
                border: 'rgba(255,255,255,.12)', shadow: '0 14px 34px rgba(0,0,0,.5)',
                glow: '#7ee2ab', glow2: '#39d98a', ring: 'rgba(7,193,96,.28)', btnShadow: '0 5px 16px rgba(0,0,0,.4)'
            } : {
                tint: '#07c160', btnColor: '#ffffff', panelBg: 'rgba(255,255,255,.97)', ink: '#111111',
                border: '#ffffff', shadow: '0 12px 30px rgba(0,0,0,.14)',
                glow: '#69d99a', glow2: '#9be8b9', ring: 'rgba(7,193,96,.2)', btnShadow: '0 5px 14px rgba(7,193,96,.28)'
            };
        }
        if (mode === 'a') {
            return dark ? {
                tint: '#b86543', btnColor: '#ffffff', panelBg: 'rgba(38,34,30,.95)', ink: '#f2ece4',
                border: 'rgba(255,255,255,.12)', shadow: '0 14px 34px rgba(0,0,0,.42)',
                glow: '#e7a57e', glow2: '#f0be9f', ring: 'rgba(199,109,71,.28)', btnShadow: '0 5px 16px rgba(0,0,0,.32)'
            } : {
                tint: '#c76d47', btnColor: '#ffffff', panelBg: 'rgba(255,252,246,.96)', ink: '#3c352c',
                border: 'rgba(255,255,255,.92)', shadow: '0 12px 30px rgba(92,66,38,.16)',
                glow: '#e6a57e', glow2: '#f2c3a5', ring: 'rgba(199,109,71,.22)', btnShadow: '0 5px 14px rgba(150,83,45,.25)'
            };
        }
        return dark ? {
            tint: '#4f5d72', btnColor: '#ffffff', panelBg: 'rgba(34,36,41,.95)', ink: '#eceef2',
            border: 'rgba(255,255,255,.12)', shadow: '0 14px 34px rgba(0,0,0,.45)',
            glow: '#8db3e6', glow2: '#afd0f5', ring: 'rgba(126,166,217,.26)', btnShadow: '0 5px 16px rgba(0,0,0,.35)'
        } : {
            tint: '#5f6f86', btnColor: '#ffffff', panelBg: 'rgba(248,250,253,.96)', ink: '#1e2633',
            border: 'rgba(255,255,255,.96)', shadow: '0 12px 30px rgba(35,52,78,.16)',
            glow: '#7ea6d9', glow2: '#a9c8ee', ring: 'rgba(95,111,134,.22)', btnShadow: '0 5px 14px rgba(56,75,103,.25)'
        };
    }

    function ensureHost() {
        const composer = currentComposer();
        if (!composer) return null;
        let host = document.getElementById('mirror-typing-host');
        if (!host) {
            host = document.createElement('div');
            host.id = 'mirror-typing-host';
            host.className = 'mirror-host';
        }
        if (composer.mode === 'a') {
            /* A 模式有 fixed 桌宠（z-index 1520），#a-app 自身是 z-index 1400 的层叠上下文；
               浮窗继续放在 .a-foot 里会被桌宠的 104×104 热区挡住点不到，所以直接挂到 body 上定在输入栏上方。 */
            if (host.parentElement !== document.body) document.body.appendChild(host);
            const fr = composer.foot.getBoundingClientRect();
            host.style.position = 'fixed';
            host.style.left = Math.round(fr.left + 14) + 'px';
            host.style.width = Math.max(0, Math.round(fr.width - 28)) + 'px';
            host.style.right = 'auto';
            host.style.bottom = Math.max(8, Math.round(window.innerHeight - fr.top + 4)) + 'px';
        } else {
            if (host.parentElement !== composer.foot) composer.foot.appendChild(host);
            host.style.position = '';
            host.style.left = '';
            host.style.width = '';
            host.style.right = '';
            host.style.bottom = '';
        }
        host.dataset.mode = composer.mode;
        return { host, mode: composer.mode };
    }

    function releaseHost(owner, host) {
        const h = host || document.getElementById('mirror-typing-host');
        if (!h) return;
        if (!owner || h.dataset.owner === owner) {
            h.classList.remove('on');
            delete h.dataset.owner;
        }
    }

    /* ==================== 组件本体（基于 mirror-typing 适配 MIE 主题） ==================== */
    function mountWidget(host, opts) {
        const o = opts || {};
        const el = document.createElement('div');
        const root = el.attachShadow({ mode: 'open' });
        host.appendChild(el);
        root.innerHTML = `<style>
:host{display:block;font:inherit;color:var(--mirror-ink,#183958);pointer-events:none;--tint:#3679cf;--mirror-ink:#183958;--mirror-panel:rgba(246,251,255,.93);--mirror-border:#fff;--mirror-shadow:0 12px 30px rgba(33,70,109,.125);--mirror-glow:#60bafa;--mirror-glow2:#92ccff;--mirror-ring:rgba(131,187,255,.26);--mirror-btn-shadow:0 5px 14px rgba(54,121,207,.2);--mirror-btn-color:#fff}
aside,section>button{pointer-events:auto}
section{position:relative;height:44px;text-align:right}
aside{position:absolute;right:0;bottom:54px;z-index:8;width:min(100%,350px);box-sizing:border-box;text-align:left;border-radius:22px;padding:13px 16px 14px;background:var(--mirror-panel);border:1px solid var(--mirror-border);box-shadow:var(--mirror-shadow);-webkit-backdrop-filter:blur(20px) saturate(1.45);backdrop-filter:blur(20px) saturate(1.45);transform-origin:right bottom;animation:mirror-open .21s ease-out}
header{display:flex;align-items:center;gap:8px;font:600 14px system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}img{width:26px;height:26px;border-radius:50%;object-fit:cover;flex:none}
header button{cursor:pointer;border:0;background:none;color:var(--mirror-ink);opacity:.48;font:20px/1 system-ui;margin-left:auto;width:26px;height:26px;padding:0 0 3px 0;touch-action:none;user-select:none;-webkit-touch-callout:none}
section>button{cursor:pointer;border:0;width:44px;height:44px;border-radius:50%;color:var(--mirror-btn-color);background:var(--tint);box-shadow:var(--mirror-btn-shadow);display:inline-flex;align-items:center;justify-content:center;padding:0;touch-action:none;user-select:none;-webkit-touch-callout:none;transition:transform .12s ease,opacity .12s ease}
section>button:active{transform:scale(.93)}
section>button[aria-expanded=true]{outline:4px solid var(--mirror-ring)}
.mdots{display:inline-flex;align-items:center;gap:3px;height:100%}
.mdots i{display:block;width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.55;animation:mirror-dot 1.15s ease-in-out infinite}
.mdots i:nth-child(2){animation-delay:.15s}.mdots i:nth-child(3){animation-delay:.3s}
p{margin:8px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.62;font:14px/1.62 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-height:8.6em;overflow:auto;overscroll-behavior:contain}
p span{animation:mirror-ink .17s}
p span.erase{animation:mirror-ink .18s reverse forwards}
p>i{display:inline-block;width:2px;height:1.05em;vertical-align:-.16em;background:var(--tint);border-radius:1px;margin-left:2px;animation:mirror-caret .8s step-end infinite}
@keyframes mirror-caret{50%{opacity:0}}
@keyframes mirror-ink{from{filter:blur(2.5px);color:var(--mirror-glow);opacity:.15;text-shadow:0 0 7px var(--mirror-glow2)}}
@keyframes mirror-open{from{opacity:0;transform:scale(.9) translateY(4px)}}
@keyframes mirror-dot{0%,60%,100%{opacity:.45;transform:translateY(0)}30%{opacity:1;transform:translateY(-1.5px)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style><section><aside hidden><header><img alt="" hidden><b></b><button type="button" aria-label="关闭">×</button></header><p></p></aside><button type="button" aria-label="查看输入" aria-expanded="false"><span class="mdots" aria-hidden="true"><i></i><i></i><i></i></span></button></section>`;

        const get = s => root.querySelector(s);
        const panel = get('aside');
        const key = get('section>button');
        const line = get('p');
        const nameEl = get('b');
        const imgEl = get('img');
        el.style.setProperty('--tint', o.tint || '#3679cf');
        el.style.setProperty('--mirror-ink', o.ink || '#183958');
        el.style.setProperty('--mirror-panel', o.panelBg || 'rgba(246,251,255,.93)');
        el.style.setProperty('--mirror-border', o.border || '#ffffff');
        el.style.setProperty('--mirror-shadow', o.shadow || '0 12px 30px rgba(33,70,109,.125)');
        el.style.setProperty('--mirror-glow', o.glow || '#60bafa');
        el.style.setProperty('--mirror-glow2', o.glow2 || '#92ccff');
        el.style.setProperty('--mirror-ring', o.ring || 'rgba(131,187,255,.26)');
        el.style.setProperty('--mirror-btn-shadow', o.btnShadow || '0 5px 14px rgba(54,121,207,.2)');
        el.style.setProperty('--mirror-btn-color', o.btnColor || '#ffffff');
        if (o.name) nameEl.textContent = o.name;
        if (o.avatar) {
            imgEl.src = o.avatar;
            imgEl.hidden = false;
            imgEl.onerror = () => { imgEl.hidden = true; };
        } else {
            imgEl.hidden = true;
        }

        let current = null;
        let timer = null;
        let press = null;
        let hold = false;
        let block = false;
        let dead = false;
        const speed = Math.max(0.25, Number(o.speed) || 1);

        function show(open = true, source = 'tap') {
            panel.hidden = !open;
            key.setAttribute('aria-expanded', String(open));
            if (open && current && !current.done && !current.replay) {
                const activeSource = source === 'tap' || source === 'hold';
                if (!current.seen) {
                    current.seen = true;
                    try { o.onView && o.onView(source); } catch (e) { /* ignore */ }
                } else if (activeSource && !current.activeSeen) {
                    current.activeSeen = true;
                    try { o.onView && o.onView(source); } catch (e) { /* ignore */ }
                }
            }
        }

        get('header button').onclick = () => show(false);
        key.oncontextmenu = e => e.preventDefault();
        key.onpointerdown = e => {
            if (!e.isPrimary || e.button !== 0) return;
            block = false;
            try { key.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            press = setTimeout(() => {
                block = true;
                hold = panel.hidden;
                if (hold) show(true, 'hold');
            }, 380);
        };
        function release() {
            clearTimeout(press);
            if (hold) show(false);
            hold = false;
        }
        key.onpointerup = release;
        key.onpointercancel = () => { block = true; release(); };
        key.onclick = e => {
            if (!block || !e.detail) show(panel.hidden, 'tap');
            block = false;
        };

        function draw(chars, n, erase = false) {
            const part = document.createElement('span');
            part.textContent = chars.slice(n).join('');
            if (erase) part.className = 'erase';
            line.replaceChildren(document.createTextNode(chars.slice(0, n).join('')), part, document.createElement('i'));
            line.scrollTop = line.scrollHeight;
        }

        function start({ open = false, replay = false } = {}) {
            if (dead) throw new Error('镜像输入框已销毁');
            release();
            clearTimeout(timer);
            line.replaceChildren();
            const s = current = { replay, log: [], seen: false, activeSeen: false, done: false };
            const origin = performance.now();
            let queue = Promise.resolve();
            let chars = [];
            let closed = false;
            let sent = false;
            const wait = ms => new Promise(r => setTimeout(r, ms / speed));

            if (open || replay) show(true, replay ? 'replay' : 'auto');
            else show(false);

            async function edit(value) {
                const next = Array.from(value);
                let n = 0;
                while (n < chars.length && chars[n] === next[n]) n++;
                if (n < chars.length) {
                    draw(chars, n, true);
                    await wait(190);
                    if (current !== s) return;
                    chars.length = n;
                    draw(chars, n);
                }
                while (n < next.length && current === s) {
                    const k = n;
                    let count = [1, 2, 1, 3, 2][n % 5];
                    do { chars.push(next[n++]); }
                    while (--count && n < next.length && !/[，。？！、,.!?]/.test(next[n - 1] + next[n]));
                    draw(chars, k);
                    await wait(/[，。？！、,.!?]/.test(chars[chars.length - 1]) ? 235 : 90 + (k % 7) * 10);
                }
            }

            function push(op, text = '') {
                if (closed || current !== s) return Promise.resolve();
                if (!ALLOWED[op] || typeof text !== 'string') return Promise.resolve();
                if (op === 'cancel') closed = true;
                s.log.push([Math.round(performance.now() - origin), op, text]);
                return queue = queue.then(async () => {
                    if (current !== s) return;
                    if (op === 'invite') {
                        show(true, 'invite');
                        // 邀请后留出让人看清草稿的时间，避免下一条 send 立刻把字清空
                        if (!replay) await wait(900);
                    }
                    if (op === 'pause') await wait(Math.min(MAX_PAUSE, Math.max(0, Number(text) || 0)));
                    if (op === 'append') await edit(chars.join('') + text);
                    if (op === 'draft') await edit(text);
                    if (op === 'cancel') await edit('');
                    if (op === 'send') {
                        if (text) await edit(text);
                        if (current !== s) return;
                        if (!replay && chars.length && typeof o.onSend === 'function') o.onSend(chars.join(''));
                        sent = true;
                        // 清空逻辑状态，但把最后一行字留在面板上随面板一起淡出，不闪一个空输入框
                        if (current === s) chars = [];
                    }
                });
            }

            let ending = null;
            function end() {
                closed = true;
                if (ending) return ending;
                ending = queue.then(() => {
                    if (current !== s) return s.log;
                    s.done = true;
                    // 已发送：气泡出现后快速收起；只是邀请/未发送：多留一会儿
                    timer = setTimeout(() => show(false), sent ? 280 : 1600);
                    if (!replay) {
                        try { o.onEnd && o.onEnd(s.log, s.seen); } catch (e) { /* ignore */ }
                    }
                    return s.log;
                });
                return ending;
            }

            return { push, end, active: () => current === s && !s.done };
        }

        async function replay(log) {
            const t = start({ open: true, replay: true });
            let last = 0, prevInvite = false;
            for (const entry of log) {
                if (!Array.isArray(entry)) continue;
                const at = Math.max(0, Number(entry[0]) || 0);
                const op = entry[1];
                const text = entry[2] == null ? '' : String(entry[2]);
                let delay = Math.max(0, at - last);
                if (prevInvite && delay < 700) delay = 700;
                if (delay > 0) await sleep(Math.min(delay, 1800) / speed);
                if (!t.active()) return;
                t.push(op, text);
                last = at;
                prevInvite = op === 'invite';
            }
            return t.end();
        }

        return {
            start,
            replay,
            show,
            destroy() {
                if (dead) return;
                dead = true;
                current = null;
                release();
                clearTimeout(timer);
                el.remove();
            }
        };
    }

    /* ==================== 流式/兼容解析 ==================== */
    function partialTagSuffixLen(text) {
        const low = text.toLowerCase();
        const maxLen = Math.min(16, low.length);
        for (let len = maxLen; len >= 2; len--) {
            const tail = low.slice(-len);
            if (OPEN_PREFIX.startsWith(tail) || CLOSE_PREFIX.startsWith(tail)) return len;
        }
        return 0;
    }

    function parseActionLine(rawLine) {
        let s = String(rawLine == null ? '' : rawLine).trim();
        if (!s) return { kind: 'empty' };
        if (/^```/.test(s)) return { kind: 'fence' };
        if (!/^\[/.test(s)) return { kind: 'normal', text: rawLine };
        let arr;
        try { arr = JSON.parse(s); } catch (e) { return { kind: 'bad' }; }
        if (!Array.isArray(arr) || !arr.length) return { kind: 'bad' };
        const op = String(arr[0] == null ? '' : arr[0]).trim();
        if (!ALLOWED[op]) return { kind: 'bad' };
        if (op === 'pause') {
            const n = Number(arr[1]);
            if (!isFinite(n) || n <= 0) return { kind: 'bad' };
            return { kind: 'action', op, text: String(Math.min(MAX_PAUSE, Math.round(n))) };
        }
        if (op === 'invite' || op === 'cancel') {
            if (arr.length > 1 && arr[1] !== '' && arr[1] != null) return { kind: 'bad' };
            return { kind: 'action', op, text: '' };
        }
        if (arr.length > 2) return { kind: 'bad' };
        if (arr.length === 2 && typeof arr[1] !== 'string') return { kind: 'bad' };
        let text = cleanPublicText(arr.length === 2 ? arr[1] : '');
        if ((op === 'draft' || op === 'append') && !text) return { kind: 'bad' };
        return { kind: 'action', op, text };
    }

    function createTurn(ctx) {
        const chat = ctx && ctx.chat;
        const chatId = ctx && ctx.chatId;
        const chatType = (ctx && ctx.chatType) || 'private';
        const isBackground = !!(ctx && ctx.isBackground);
        if (!chat || chatType !== 'private' || !chatHasMirror(chat)) return null;

        // 同一时间只保留一个前台镜像组件；旧轮次的解析不受影响，只收掉它的 UI。
        if (liveWidget) destroyLiveWidget();

        const state = {
            chat, chatId, chatType, isBackground,
            phase: 'seek', hold: '', blockBuf: '', clean: '',
            detected: false, compat: false, actionsSeen: [],
            pendingFinal: null, fallback: '',
            ui: null, log: null, seen: false, viewSource: '', viewed: false,
            beforeIds: null, finished: false, aborted: false, finishCalled: false
        };

        function canShowLive() {
            if (state.isBackground || state.aborted) return false;
            if (!currentChatMatches(chatId, chatType)) return false;
            return !!currentComposer();
        }

        function markPendingView() {
            state.viewed = true;
            chat.mirrorViewPending = true;
            try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        }

        function killLiveUI() {
            if (!state.ui) return;
            const ui = state.ui;
            state.ui = null;
            try { ui.widget.destroy(); } catch (e) { /* ignore */ }
            releaseHost(ui.owner, ui.host);
            if (liveWidget && liveWidget.owner === ui.owner) liveWidget = null;
        }

        function ensureUI() {
            if (state.ui) return state.ui;
            if (!canShowLive()) return null;
            const h = ensureHost();
            if (!h) return null;
            const owner = 'mir-' + (++widgetSeq);
            h.host.dataset.owner = owner;
            h.host.classList.add('on');
            const th = themeFor(h.mode);
            const widget = mountWidget(h.host, Object.assign({
                name: displayNameOf(chat),
                avatar: chat.avatar || '',
                speed: state.compat ? 2.15 : 1.05,
                onView(source) {
                    if (source === 'tap' || source === 'hold') {
                        state.viewSource = source;
                        markPendingView();
                    }
                },
                onEnd(log, seen) {
                    state.log = Array.isArray(log) ? log : state.log;
                    state.seen = !!seen;
                }
            }, th));
            let turn;
            try {
                turn = widget.start({ open: false });
            } catch (e) {
                try { widget.destroy(); } catch (err) { /* ignore */ }
                releaseHost(owner, h.host);
                return null;
            }
            const ui = { widget, turn, host: h.host, owner, mode: h.mode };
            state.ui = ui;
            liveWidget = {
                owner, host: h.host, ui: state, guardTimer: null, cleanupTimer: null
            };
            // 用户切走会话/退出聊天时，把这一轮的浮窗收掉；解析和落盘照常继续。
            liveWidget.guardTimer = setInterval(() => {
                if (!state.ui) return;
                if (state.finished || state.aborted) return;
                if (!currentChatMatches(chatId, chatType) || state.ui.mode !== activeMode()) killLiveUI();
            }, 400);
            return state.ui;
        }

        function pushAction(op, text) {
            const final = op === 'send' || op === 'cancel';
            if (final) {
                state.pendingFinal = [op, text];
                state.sentFinal = true;
            } else if (state.actionsSeen.length < MAX_ACTIONS) {
                state.actionsSeen.push([op, text]);
            }
            // 供模型只输出镜像区块、漏写正文时兜底使用；cancel 后清空。
            if (op === 'draft') state.fallback = text;
            else if (op === 'append') state.fallback += text;
            else if (op === 'cancel') state.fallback = '';
            else if (op === 'send') {
                if (text) state.fallback = text;
            }
            if (final) return;
            if (state.actionsSeen.length > MAX_ACTIONS) return;
            const ui = ensureUI();
            if (ui) {
                try {
                    const p = ui.turn.push(op, text);
                    if (p && typeof p.catch === 'function') p.catch(() => {});
                } catch (e) { /* ignore */ }
            }
        }

        function handleCompleteLine(line) {
            const p = parseActionLine(line);
            if (p.kind === 'action') pushAction(p.op, p.text);
            return p;
        }

        function feedBlock(text) {
            state.blockBuf += text;
            for (; ;) {
                const closeM = state.blockBuf.match(CLOSE_RE);
                if (closeM) {
                    const inside = state.blockBuf.slice(0, closeM.index);
                    const next = state.blockBuf.slice(closeM.index + closeM[0].length);
                    inside.split(/\r?\n/).forEach(handleCompleteLine);
                    state.blockBuf = '';
                    state.phase = 'done';
                    return next;
                }
                const suffix = partialTagSuffixLen(state.blockBuf);
                const safe = suffix ? state.blockBuf.slice(0, -suffix) : state.blockBuf;
                const holdText = suffix ? state.blockBuf.slice(-suffix) : '';
                const nl = Math.max(safe.lastIndexOf('\n'), safe.lastIndexOf('\r'));
                if (nl < 0) {
                    state.blockBuf = safe + holdText;
                    return '';
                }
                const complete = safe.slice(0, nl + 1);
                state.blockBuf = safe.slice(nl + 1) + holdText;
                const lines = complete.split(/\r?\n/);
                let endedEarly = null;
                for (let i = 0; i < lines.length; i++) {
                    const ln = lines[i];
                    if (!ln.trim()) continue;
                    const p = handleCompleteLine(ln);
                    if (p.kind === 'normal') {
                        // 没写闭合标签、直接开始正文：把这一行起的内容还给正常回复。
                        endedEarly = lines.slice(i).join('\n') + (state.blockBuf || '');
                        break;
                    }
                }
                if (endedEarly != null) {
                    state.blockBuf = '';
                    state.phase = 'done';
                    return endedEarly;
                }
            }
        }

        function feed(chunk) {
            if (chunk == null) return '';
            const text = String(chunk);
            if (!text) return '';
            let out = '';
            if (state.phase === 'done') {
                out = text;
                state.clean += out;
                return out;
            }
            let input = state.hold + text;
            state.hold = '';
            if (state.phase === 'seek') {
                const m = input.match(OPEN_RE);
                if (!m) {
                    const suffix = partialTagSuffixLen(input);
                    if (suffix) {
                        out = input.slice(0, -suffix);
                        state.hold = input.slice(-suffix);
                    } else {
                        out = input;
                    }
                } else {
                    out = input.slice(0, m.index);
                    state.detected = true;
                    state.phase = 'block';
                    // 非流式整段返回时，同一块里就能看到闭合标签，按兼容模式加快一点演出。
                    const rest = input.slice(m.index + m[0].length);
                    if (CLOSE_RE.test(rest)) state.compat = true;
                    out += feedBlock(rest);
                }
            } else if (state.phase === 'block') {
                out = feedBlock(input);
            }
            state.clean += out;
            return out;
        }

        function finish() {
            if (state.finishCalled) return '';
            state.finishCalled = true;
            let out = '';
            if (state.phase === 'seek') {
                out = state.hold;
                state.hold = '';
            } else if (state.phase === 'block') {
                // 区块没闭合：只认白名单动作行；混进来的普通文本仍当正文，避免回复丢失。
                const tail = state.blockBuf || '';
                state.blockBuf = '';
                const lines = tail.split(/\r?\n/);
                let normalStarted = false;
                const normalParts = [];
                lines.forEach(ln => {
                    if (normalStarted) { normalParts.push(ln); return; }
                    if (!ln.trim()) return;
                    const p = parseActionLine(ln);
                    if (p.kind === 'action') { pushAction(p.op, p.text); return; }
                    if (p.kind === 'normal') {
                        normalStarted = true;
                        normalParts.push(ln);
                    }
                    // fence / bad（大概率是残缺动作行）都丢弃，不露到气泡里
                });
                if (normalParts.length) out = normalParts.join('\n');
            }
            state.phase = 'done';
            state.hold = '';
            state.clean += out;
            return out;
        }

        function fallbackText() {
            const s = String(state.fallback || '').trim();
            return s || '';
        }

        function approximateLog() {
            const list = state.actionsSeen.slice();
            if (state.pendingFinal) list.push([state.pendingFinal[0], state.pendingFinal[1]]);
            return list.map((a, i) => [i * 380, a[0], a[1]]);
        }

        async function beforeReplyRender() {
            if (state.finished || state.aborted) return;
            finish();
            state.beforeIds = new Set((chat.history || []).map(m => m && m.id).filter(Boolean));
            if (!state.detected && !state.actionsSeen.length && !state.pendingFinal) {
                killLiveUI();
                state.log = null;
                return;
            }
            if (!state.ui && canShowLive() && (state.actionsSeen.length || state.pendingFinal)) ensureUI();
            if (state.ui) {
                const ui = state.ui;
                if (liveWidget && liveWidget.owner === ui.owner) liveWidget.cleanupTimer = null;
                if (state.pendingFinal) {
                    const pf = state.pendingFinal;
                    state.pendingFinal = null;
                    try {
                        const p = ui.turn.push(pf[0], pf[1]);
                        if (p && typeof p.catch === 'function') p.catch(() => {});
                    } catch (e) { /* ignore */ }
                }
                if (state.actionsSeen.length || (state.log && state.log.length)) {
                    try {
                        await Promise.race([ui.turn.end(), sleep(6500)]);
                    } catch (e) { /* ignore */ }
                } else {
                    try { await Promise.race([ui.turn.end(), sleep(500)]); } catch (e) { /* ignore */ }
                }
                if (!state.log) state.log = approximateLog();
                const owner = ui.owner;
                const host = ui.host;
                // 已经 send/cancel：气泡一出现就把浮窗收干净；只是邀请/未发送：多留一会儿方便看清
                const cleanupDelay = state.sentFinal ? 320 : 2150;
                const cleanup = setTimeout(() => {
                    if (state.ui && state.ui.owner === owner) {
                        state.ui = null;
                        try { ui.widget.destroy(); } catch (e) { /* ignore */ }
                        releaseHost(owner, host);
                        if (liveWidget && liveWidget.owner === owner) {
                            if (liveWidget.guardTimer) clearInterval(liveWidget.guardTimer);
                            liveWidget = null;
                        }
                    }
                }, cleanupDelay);
                if (liveWidget && liveWidget.owner === owner) liveWidget.cleanupTimer = cleanup;
            } else {
                state.log = approximateLog();
                if (!state.log.length) state.log = null;
            }
        }

        function afterReplyRender() {
            if (state.finished || state.aborted) return;
            state.finished = true;
            if (liveWidget) {
                if (liveWidget.guardTimer) clearInterval(liveWidget.guardTimer);
                liveWidget.guardTimer = null;
            }
            const log = Array.isArray(state.log) ? state.log : null;
            if (!log || !log.length) return;
            const before = state.beforeIds || new Set();
            const added = (chat.history || []).filter(m => m && m.id && !before.has(m.id) && m.role === 'assistant' && !m.isThinking && !m.withdrawn);
            const target = added.find(m => {
                const c = typeof m.content === 'string' ? m.content : '';
                return c.trim() && !/^<thinking>/i.test(c.trim());
            });
            if (!target) return;
            saveTrace(chat, target.id, log, state.seen, state.viewSource);
            pruneTraces(chat);
            decorateExisting(chat, target.id);
            try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        }

        function abort() {
            if (state.finished || state.aborted) return;
            state.aborted = true;
            if (state.log == null && state.detected) {
                // 中途被打断也留下已经公开过的动作，方便之后回放。
                const l = approximateLog();
                if (l.length) state.log = l;
            }
            killLiveUI();
            if (liveWidget) {
                if (liveWidget.guardTimer) clearInterval(liveWidget.guardTimer);
                if (liveWidget.cleanupTimer) clearTimeout(liveWidget.cleanupTimer);
                liveWidget = null;
            }
        }

        return {
            feed,
            finish,
            setCompat(v) { if (v) state.compat = true; },
            fallbackText,
            beforeReplyRender,
            afterReplyRender,
            abort,
            isDone: () => state.finished || state.aborted
        };
    }

    function destroyLiveWidget() {
        if (!liveWidget) return;
        const lw = liveWidget;
        liveWidget = null;
        if (lw.guardTimer) clearInterval(lw.guardTimer);
        if (lw.cleanupTimer) clearTimeout(lw.cleanupTimer);
        if (lw.ui) {
            lw.ui.abort();
        }
        if (lw.ui && lw.ui.ui) {
            try { lw.ui.ui.widget.destroy(); } catch (e) { /* ignore */ }
            releaseHost(lw.owner, lw.host);
        }
    }

    function destroyReplayWidget() {
        if (!replayWidget) return;
        const rw = replayWidget;
        replayWidget = null;
        if (rw.cleanupTimer) clearTimeout(rw.cleanupTimer);
        try { rw.widget.destroy(); } catch (e) { /* ignore */ }
        releaseHost(rw.owner, rw.host);
    }

    /* ==================== 历史轨迹 ==================== */
    function sanitizeLog(log) {
        if (!Array.isArray(log)) return [];
        const out = [];
        log.forEach(entry => {
            if (!Array.isArray(entry) || entry.length < 2) return;
            const at = Math.max(0, Math.round(Number(entry[0]) || 0));
            const op = String(entry[1] || '');
            if (!ALLOWED[op]) return;
            let text = '';
            if (op === 'pause') {
                const n = Number(entry[2]);
                if (!isFinite(n) || n <= 0) return;
                text = String(Math.min(MAX_PAUSE, Math.round(n)));
            } else if (op !== 'invite' && op !== 'cancel') {
                text = cleanPublicText(entry[2] == null ? '' : entry[2]);
                if (!text && op !== 'send') return;
            }
            out.push([at, op, text]);
        });
        return out;
    }

    function pruneTraces(chat) {
        if (!chat || !chat.mirrorTraces || typeof chat.mirrorTraces !== 'object') return;
        const alive = new Set((chat.history || []).filter(m => m && m.role === 'assistant' && !m.isThinking).map(m => m.id));
        Object.keys(chat.mirrorTraces).forEach(id => {
            if (!alive.has(id)) delete chat.mirrorTraces[id];
        });
        if (!Object.keys(chat.mirrorTraces).length) delete chat.mirrorTraces;
    }

    function saveTrace(chat, msgId, log, seen, source) {
        if (!chat || !msgId) return;
        const clean = sanitizeLog(log);
        if (!clean.length) return;
        if (!chat.mirrorTraces || typeof chat.mirrorTraces !== 'object') chat.mirrorTraces = {};
        chat.mirrorTraces[String(msgId)] = {
            v: 1, at: Date.now(), seen: !!seen, source: source || '', log: clean
        };
        const ids = Object.keys(chat.mirrorTraces);
        if (ids.length > MAX_TRACES) {
            ids.sort((a, b) => (Number(chat.mirrorTraces[a].at) || 0) - (Number(chat.mirrorTraces[b].at) || 0));
            ids.slice(0, ids.length - MAX_TRACES).forEach(id => delete chat.mirrorTraces[id]);
        }
    }

    function hasTrace(chat, msgId) {
        if (!chat || !msgId || !chat.mirrorTraces || typeof chat.mirrorTraces !== 'object') return false;
        const t = chat.mirrorTraces[String(msgId)];
        return !!(t && Array.isArray(t.log) && t.log.length);
    }

    function replayButton(labelOnly) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mirror-replay-chip';
        btn.setAttribute('aria-label', '回放输入过程');
        btn.innerHTML = REPLAY_ICON + '<span>回放输入</span>';
        return btn;
    }

    function createReplayButton(chat, msg) {
        if (!chat || !msg || !hasTrace(chat, msg.id)) return null;
        const btn = replayButton();
        btn.dataset.mirrorReplay = String(msg.id);
        return btn;
    }

    function replayButtonHTML(chat, msg) {
        if (!chat || !msg || !hasTrace(chat, msg.id)) return '';
        return '<button type="button" class="mirror-replay-chip" data-mirror-replay="' + escHtml(msg.id) + '" aria-label="回放输入过程">' + REPLAY_ICON + '<span>回放输入</span></button>';
    }

    function decorateBubble(wrapper, chat, message) {
        if (!wrapper || !message || message.role !== 'assistant') return;
        if (!hasTrace(chat, message.id)) return;
        if (wrapper.querySelector(':scope > .mirror-replay-chip')) return;
        const btn = createReplayButton(chat, message);
        if (btn) wrapper.appendChild(btn);
    }

    function decorateExisting(chat, msgId) {
        if (!hasTrace(chat, msgId)) return;
        let idEsc = String(msgId);
        try { if (window.CSS && CSS.escape) idEsc = CSS.escape(idEsc); } catch (e) { /* ignore */ }
        const msg = (chat.history || []).find(m => m && String(m.id) === String(msgId));
        if (!msg) return;
        const cBody = document.querySelector('#c-app #c-list .c-row[data-mid="' + idEsc + '"] .c-body');
        if (cBody) {
            if (!cBody.querySelector('.mirror-replay-chip')) {
                const btn = createReplayButton(chat, msg);
                if (btn) cBody.appendChild(btn);
            }
            return;
        }
        const aBody = document.querySelector('#a-app #a-log .a-row[data-mid="' + idEsc + '"] .a-body');
        if (aBody) {
            if (!aBody.querySelector('.mirror-replay-chip')) {
                const btn = createReplayButton(chat, msg);
                if (btn) aBody.appendChild(btn);
            }
            return;
        }
        const wrap = document.querySelector('#chat-room-screen #message-area .message-wrapper[data-id="' + idEsc + '"]');
        if (wrap) decorateBubble(wrap, chat, msg);
    }

    function replayTrace(chat, msgId) {
        if (!chat || !hasTrace(chat, msgId)) return;
        pruneTraces(chat);
        const trace = chat.mirrorTraces[String(msgId)];
        if (!trace) return;
        if (chat.mirrorTypingEnabled !== true && !currentComposer()) return;
        if (!currentComposer()) return;
        destroyLiveWidget();
        destroyReplayWidget();
        const h = ensureHost();
        if (!h) return;
        const owner = 'mir-' + (++widgetSeq);
        h.host.dataset.owner = owner;
        h.host.classList.add('on');
        const th = themeFor(h.mode);
        const widget = mountWidget(h.host, Object.assign({
            name: displayNameOf(chat),
            avatar: chat.avatar || '',
            speed: 1.12,
            onView: null, onSend: null, onEnd: null
        }, th));
        const rw = { widget, host: h.host, owner, cleanupTimer: null };
        replayWidget = rw;
        Promise.resolve(widget.replay(trace.log)).catch(() => {}).finally(() => {
            if (replayWidget !== rw) return;
            rw.cleanupTimer = setTimeout(() => {
                if (replayWidget === rw) destroyReplayWidget();
            }, 2150);
        });
    }

    function stripResidual(text) {
        if (typeof text !== 'string' || text.indexOf('<mirror-input') === -1 && text.indexOf('<MIRROR-INPUT') === -1) {
            // 大小写不敏感检查
            if (typeof text !== 'string' || !/<mirror-input/i.test(text)) return text;
        }
        let out = text.replace(/<mirror-input\s*>[\s\S]*?<\/mirror-input\s*>/gi, '');
        // 没闭合的残留区块：从开标签开始截掉，绝不把半截动作 JSON 露到气泡里。
        out = out.replace(/<mirror-input\s*>[\s\S]*$/i, '');
        return out;
    }

    function buildPromptSection(chat) {
        if (!chatHasMirror(chat)) return '';
        let seenNote = '';
        if (chat.mirrorViewPending) {
            seenNote = '\n- 补充：上一轮你还没按发送时，用户主动点开看过输入框里的草稿。这一轮可以自然地带一点被看见的自觉，但不要直接提“输入框/镜像/草稿组件”，也不要编造对方没做过的反应。';
            delete chat.mirrorViewPending;
            try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        }
        return '\n\n【附加规则：镜像输入框（只用于公开演出，不要在正文里提到这条规则）】\n' +
            '这一轮你要先在聊天输入框里“当着用户的面”起草、删改，再正式发出回复。\n' +
            '1. 只有你愿意让用户现场看到的文字才能放进下面的输入框草稿；绝不能展示内部推理、隐藏设定、工具调用或工具参数，草稿里也不要出现“草稿/系统/提示词/思维链”等字眼。\n' +
            '2. 在正式回复的最前面输出一个独立区块（如果写了 <thinking>…</thinking>，放在 </thinking> 之后、正式正文之前），格式严格如下：\n' +
            '<mirror-input>\n' +
            '["draft","第一版草稿"]\n' +
            '["pause","500"]\n' +
            '["draft","删改后的第二版"]\n' +
            '["invite"]\n' +
            '["send","最终正文"]\n' +
            '</mirror-input>\n' +
            '3. 区块内每行一个 JSON 数组，不要加代码围栏，不要写注释或多余文字。只允许这些动作：["invite"] 主动邀请用户看输入框（放在已有草稿后）；["draft","全文"] 换成全新草稿；["append","补充"] 在末尾续写；["pause","毫秒"] 停顿（不超过 2000）；["send","最终全文"] 或 ["send"] 发出；["cancel"] 清空并放弃草稿。\n' +
            '4. 草稿和 send 的文字对应你本轮要发出的第一条消息的纯文本（不带角色名、状态栏、气泡标记、表情标记等格式）。随后在区块外按原有格式正常输出完整回复，正文必须照常包含第一条消息，绝不能只写镜像区块。[\"send\"] 不带文字时，当前草稿就是第一条消息。\n' +
            '5. 用 2～6 个动作自然体现“起草→删改/停顿→发送”，不必每轮都用 invite，也别为了演出凑动作或写太长；如果没有想公开的输入过程，可以完全不输出这个区块。' +
            seenNote;
    }

    function init() {
        if (window.__mieMirrorTypingInited) return;
        window.__mieMirrorTypingInited = true;
        // 回放按钮统一走捕获阶段委托，避免触发气泡本身的点击/星尘/多选。
        document.addEventListener('click', function (ev) {
            const target = ev.target && ev.target.closest ? ev.target.closest('[data-mirror-replay]') : null;
            if (!target) return;
            ev.preventDefault();
            ev.stopPropagation();
            const id = target.getAttribute('data-mirror-replay');
            let chat = null;
            try {
                if (currentChatType === 'private') chat = (db.characters || []).find(c => String(c.id) === String(currentChatId));
                else chat = (db.groups || []).find(g => String(g.id) === String(currentChatId));
            } catch (e) { /* ignore */ }
            if (chat && id) replayTrace(chat, id);
        }, true);
        // 点按回放按钮时做一下按压反馈。
        document.addEventListener('pointerdown', function (ev) {
            const target = ev.target && ev.target.closest ? ev.target.closest('[data-mirror-replay]') : null;
            if (target) target.classList.add('is-pressing');
        }, true);
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(name => {
            document.addEventListener(name, function (ev) {
                document.querySelectorAll('[data-mirror-replay].is-pressing').forEach(el => el.classList.remove('is-pressing'));
            }, true);
        });
    }

    window.MieMirrorTyping = {
        init,
        createTurn,
        buildPromptSection,
        stripResidual,
        pruneTraces,
        hasTrace,
        createReplayButton,
        replayButtonHTML,
        decorateBubble,
        decorateExisting,
        replayTrace
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
})();