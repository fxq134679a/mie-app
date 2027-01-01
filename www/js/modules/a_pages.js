// --- A 模式独立设置页：开屏语 / API 设置（js/modules/a_pages.js） ---
// window.ASplashSet.open() → A 风格开屏语页（头像+天数+开屏语预览，按角色编辑）
// window.AApiSet.open()    → API 设置页（预设管理 + 每个角色的专属模型分配）
(function () {
    'use strict';

    const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    function chatOf(id) {
        try {
            return (db.characters || []).find(c => c.id === id) || (db.groups || []).find(g => g.id === id) || null;
        } catch (e) { return null; }
    }
    function allChats() {
        try { return [...(db.characters || []), ...(db.groups || [])]; } catch (e) { return []; }
    }
    function toast(msg) { try { if (typeof showToast === 'function') showToast(msg); } catch (e) { /* ignore */ } }
    async function persist() { try { if (typeof saveData === 'function') await saveData(); } catch (e) { /* ignore */ } }

    // 通用浮层壳：返回箭头 + 标题 + 滚动主体
    function shell(id, title) {
        let root = document.getElementById(id);
        if (root) root.remove();
        root = document.createElement('div');
        root.id = id;
        root.innerHTML =
            '<div class="ap-page">' +
            '<header class="ap-head">' +
            '<button class="ap-back">' + ARROW + '</button>' +
            '<div class="ap-title">' + esc(title) + '</div>' +
            '<span class="ap-head-gap"></span>' +
            '</header>' +
            '<div class="ap-body"></div>' +
            '</div>';
        document.body.appendChild(root);
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('in')));
        root.querySelector('.ap-back').addEventListener('click', () => closeShell(root));
        return root;
    }
    function closeShell(root) {
        root.classList.remove('in');
        setTimeout(() => root.remove(), 320);
    }

    // ==================== 开屏天数 / 头像 / 语录库 ====================
    const ICON = {
        book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16"/><path d="M8 7h8M8 11h6"/></svg>',
        spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/></svg>',
        pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
        trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v5M14 11v5"/></svg>',
        plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
        chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>'
    };

    function allCharacters() {
        try { return (db.characters || []).slice(); } catch (e) { return []; }
    }

    // ==================== 开屏设置页 ====================
    function splashDaysOf(chat) {
        try {
            if (window.AMode && typeof window.AMode.splashDaysText === 'function') return window.AMode.splashDaysText(chat);
        } catch (e) { /* ignore */ }
        return '';
    }
    function quoteLibOf(chat) {
        try {
            if (window.AMode && typeof window.AMode.splashQuoteLib === 'function') return window.AMode.splashQuoteLib(chat) || [];
        } catch (e) { /* ignore */ }
        if (chat && !Array.isArray(chat.splashQuotes)) chat.splashQuotes = [];
        return (chat && chat.splashQuotes) || [];
    }
    function quoteCounts(chat) {
        const list = quoteLibOf(chat);
        let mine = 0;
        list.forEach(it => { if (it && it.by === 'me') mine++; });
        return { total: list.length, mine: mine, friend: list.length - mine };
    }
    function triggerGet() {
        try {
            if (window.AMode && typeof window.AMode.splashTrigger === 'function') return window.AMode.splashTrigger();
        } catch (e) { /* ignore */ }
        try {
            const c = JSON.parse(localStorage.getItem('mie_a_splash_v2') || '{}');
            if (c && (c.trigger === 'chat' || c.trigger === 'off')) return c.trigger;
        } catch (e) { /* ignore */ }
        return 'app';
    }
    function triggerSet(t) {
        try {
            if (window.AMode && typeof window.AMode.setSplashTrigger === 'function') { window.AMode.setSplashTrigger(t); return; }
        } catch (e) { /* ignore */ }
        try {
            const c = JSON.parse(localStorage.getItem('mie_a_splash_v2') || '{}') || {};
            c.trigger = t;
            localStorage.setItem('mie_a_splash_v2', JSON.stringify(c));
        } catch (e) { /* ignore */ }
    }
    function pickPreview(chat) {
        try {
            if (window.AMode && typeof window.AMode.splashPickQuote === 'function') {
                const r = window.AMode.splashPickQuote(chat, { preview: true });
                if (r && r.text) return r.text;
            }
        } catch (e) { /* ignore */ }
        return '今天也会是温柔的一天';
    }
    function avatarUrl(chat, mine) {
        if (!chat) return '';
        return mine ? (chat.myAvatar || '') : (chat.avatar || (chat.members && chat.members[0] && chat.members[0].avatar) || '');
    }

    let ssChatId = null;
    function openSplashSet() {
        const chats = allCharacters();
        if (!ssChatId || !chats.some(c => c.id === ssChatId)) {
            try { ssChatId = (typeof AMode !== 'undefined' && AMode.currentChatId) ? AMode.currentChatId : null; } catch (e) { /* ignore */ }
            if (!ssChatId || !chats.some(c => c.id === ssChatId)) ssChatId = chats.length ? chats[0].id : null;
        }
        const root = shell('a-splashset', '开屏语');
        const body = root.querySelector('.ap-body');
        body.innerHTML =
            '<div class="ss-chips" id="ss-chips"></div>' +
            '<div class="ss-preview">' +
            '<div class="sp-faces">' +
            '<div class="sp-face her"><span>他</span></div>' +
            '<div class="sp-face me"><span>我</span></div>' +
            '</div>' +
            '<div class="sp-hello" id="ss-hello"></div>' +
            '<div class="sp-days" id="ss-days"></div>' +
            '</div>' +
            '<div class="ap-card ss-lib-card">' +
            '<button type="button" class="ss-lib-row" id="ss-lib-open">' +
            '<span class="ss-lib-ico">' + ICON.book + '</span>' +
            '<span class="ss-lib-main">' +
            '<span class="ss-lib-title">语录库</span>' +
            '<span class="ss-lib-sub" id="ss-lib-sub"></span>' +
            '</span>' +
            '<span class="ss-lib-arrow">' + ICON.chevron + '</span>' +
            '</button>' +
            '</div>' +
            '<div class="ap-card">' +
            '<div class="ap-label">显示时机</div>' +
            '<div class="ss-seg" id="ss-seg">' +
            '<button type="button" data-trigger="app">每次打开 App</button>' +
            '<button type="button" data-trigger="chat">每次进聊天</button>' +
            '<button type="button" data-trigger="off">不显示</button>' +
            '</div>' +
            '</div>';

        const chips = body.querySelector('#ss-chips');
        chips.innerHTML = chats.map(c => {
            const url = avatarUrl(c, false);
            const inner = url
                ? '<img src="' + esc(url) + '" alt="">'
                : '<span>' + esc((c.name || '?').slice(0, 1)) + '</span>';
            return '<button class="ss-chip" data-id="' + esc(c.id) + '">' +
                '<span class="ss-chip-face' + (url ? ' has' : '') + '">' + inner + '</span>' +
                '<span class="ss-chip-name">' + esc(c.name || '未命名') + '</span></button>';
        }).join('') || '<div class="ap-empty">还没有角色</div>';

        let previewText = pickPreview(chatOf(ssChatId));

        function paint(resetPreview) {
            chips.querySelectorAll('.ss-chip').forEach(ch => ch.classList.toggle('on', ch.dataset.id === ssChatId));
            const chat = chatOf(ssChatId);
            [[body.querySelector('.sp-face.her'), avatarUrl(chat, false), '他'],
             [body.querySelector('.sp-face.me'), avatarUrl(chat, true), '我']].forEach(([el, url, fb]) => {
                if (!el) return;
                if (url) { el.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")'; el.classList.add('has'); }
                else { el.style.backgroundImage = ''; el.classList.remove('has'); el.querySelector('span').textContent = fb; }
            });
            if (resetPreview) previewText = pickPreview(chat);
            body.querySelector('#ss-hello').textContent = previewText;
            body.querySelector('#ss-days').textContent = splashDaysOf(chat);
            const cnt = quoteCounts(chat);
            body.querySelector('#ss-lib-sub').textContent = cnt.total
                ? '共 ' + cnt.total + ' 条 · 自己写的 ' + cnt.mine + ' · 好友写的 ' + cnt.friend
                : '还没有语录';
            const trig = triggerGet();
            body.querySelectorAll('#ss-seg button').forEach(btn => btn.classList.toggle('on', btn.dataset.trigger === trig));
        }

        chips.addEventListener('click', (e) => {
            const chip = e.target.closest('.ss-chip');
            if (!chip) return;
            ssChatId = chip.dataset.id;
            paint(true);
        });
        body.querySelector('#ss-seg').addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-trigger]');
            if (!btn) return;
            triggerSet(btn.dataset.trigger);
            paint(false);
        });
        body.querySelector('#ss-lib-open').addEventListener('click', () => {
            if (!ssChatId) return;
            openSplashLib(ssChatId, () => paint(true));
        });
        paint(true);
    }

    // ==================== 语录库（全屏） ====================
    function openSplashLib(chatId, onChange) {
        const old = document.getElementById('a-splashlib');
        if (old) old.remove();
        const getChat = () => chatOf(chatId);
        let chat = getChat();
        if (!chat) return;
        let lib = quoteLibOf(chat);
        let tab = 'all';
        let editing = false;
        let busy = false;

        const root = document.createElement('div');
        root.id = 'a-splashlib';
        root.innerHTML =
            '<div class="ap-page sl-page">' +
            '<header class="sl-head">' +
            '<button class="ap-back sl-back" aria-label="返回">' + ARROW + '</button>' +
            '<div class="ap-title">语录库</div>' +
            '<div class="sl-head-actions">' +
            '<button type="button" class="sl-hbtn" id="sl-gen" aria-label="让好友生成">' + ICON.spark + '</button>' +
            '<button type="button" class="sl-hbtn" id="sl-edit" aria-label="编辑">' + ICON.pencil + '</button>' +
            '</div>' +
            '</header>' +
            '<div class="sl-tabs" id="sl-tabs"></div>' +
            '<div class="ap-body sl-body" id="sl-body"></div>' +
            '<button type="button" class="sl-fab" id="sl-add" aria-label="写一句开屏语">' + ICON.plus + '</button>' +
            '<div class="sl-modal-host" id="sl-modal-host"></div>' +
            '</div>';
        document.body.appendChild(root);
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('in')));

        const tabsEl = root.querySelector('#sl-tabs');
        const bodyEl = root.querySelector('#sl-body');
        const editBtn = root.querySelector('#sl-edit');
        const genBtn = root.querySelector('#sl-gen');
        const addBtn = root.querySelector('#sl-add');
        const modalHost = root.querySelector('#sl-modal-host');

        function closeLib() {
            root.classList.remove('in');
            setTimeout(() => root.remove(), 280);
            if (typeof onChange === 'function') { try { onChange(); } catch (e) { /* ignore */ } }
        }
        function refresh() {
            chat = getChat() || chat;
            lib = quoteLibOf(chat);
            paintTabs();
            paintList();
            paintHead();
        }
        function paintHead() {
            editBtn.innerHTML = editing ? '完成' : ICON.pencil;
            editBtn.classList.toggle('is-text', editing);
            genBtn.style.visibility = editing ? 'hidden' : 'visible';
            addBtn.style.display = editing ? 'none' : 'flex';
        }
        function paintTabs() {
            let mine = 0;
            lib.forEach(it => { if (it && it.by === 'me') mine++; });
            const friend = lib.length - mine;
            const defs = [
                ['all', '全部', lib.length],
                ['me', '自己写的', mine],
                ['friend', '好友写的', friend]
            ];
            tabsEl.innerHTML = defs.map(([k, label, n]) =>
                '<button type="button" class="sl-tab' + (tab === k ? ' on' : '') + '" data-tab="' + k + '">' + label + ' ' + n + '</button>'
            ).join('');
        }
        function paintList() {
            let items = lib.filter(it => it && (tab === 'all' || (tab === 'me' ? it.by === 'me' : it.by !== 'me')));
            items = items.slice().reverse();
            if (!items.length) {
                bodyEl.innerHTML = '<div class="ap-empty sl-empty">还没有语录</div>';
                return;
            }
            bodyEl.innerHTML = items.map(it => {
                const acts = editing
                    ? '<span class="sl-row-acts">' +
                      '<button type="button" class="sl-iact" data-act="edit" aria-label="编辑">' + ICON.pencil + '</button>' +
                      '<button type="button" class="sl-iact danger" data-act="del" aria-label="删除">' + ICON.trash + '</button>' +
                      '</span>'
                    : '';
                return '<div class="sl-row" data-id="' + esc(it.id) + '">' +
                    '<div class="sl-row-text">' + esc(it.text) + '</div>' + acts + '</div>';
            }).join('');
        }

        function openModal(html, cls) {
            const wrap = document.createElement('div');
            wrap.className = 'sl-modal' + (cls ? ' ' + cls : '');
            wrap.innerHTML = html;
            modalHost.appendChild(wrap);
            requestAnimationFrame(() => wrap.classList.add('show'));
            return wrap;
        }
        function closeModal(wrap) {
            if (!wrap) return;
            wrap.classList.remove('show');
            setTimeout(() => wrap.remove(), 180);
        }

        function showEditor(item) {
            const wrap = openModal(
                '<div class="sl-sheet" role="dialog" aria-modal="true">' +
                '<div class="sl-sheet-title">' + (item ? '编辑开屏语' : '写一句开屏语') + '</div>' +
                '<textarea class="sl-input" id="sl-ed-text" rows="4" placeholder="写一句开屏语…">' + esc(item ? item.text : '') + '</textarea>' +
                '<div class="sl-sheet-btns">' +
                '<button type="button" class="ap-btn ghost" data-act="cancel">取消</button>' +
                '<button type="button" class="ap-btn" data-act="save">保存</button>' +
                '</div></div>'
            );
            const ta = wrap.querySelector('#sl-ed-text');
            setTimeout(() => { try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) { /* ignore */ } }, 80);
            wrap.addEventListener('click', async (e) => {
                if (e.target === wrap) { closeModal(wrap); return; }
                const btn = e.target.closest('button[data-act]');
                if (!btn) return;
                if (btn.dataset.act === 'cancel') { closeModal(wrap); return; }
                if (btn.dataset.act === 'save') {
                    const v = ta.value.replace(/\r/g, '').trim();
                    if (!v) { toast('写一句再保存'); return; }
                    if (item) {
                        item.text = v;
                    } else {
                        const mk = (window.AMode && window.AMode.splashMakeQuote) || null;
                        lib.push(mk ? mk(v, 'me', 'any', '') : { id: 'sq_' + Date.now(), text: v, by: 'me', period: 'any', holiday: '', ts: Date.now() });
                    }
                    persist();
                    closeModal(wrap);
                    refresh();
                    if (typeof onChange === 'function') { try { onChange(); } catch (err) { /* ignore */ } }
                }
            });
        }

        function confirmDelete(item) {
            const wrap = openModal(
                '<div class="sl-sheet sl-confirm" role="dialog" aria-modal="true">' +
                '<div class="sl-sheet-title">删除这条语录</div>' +
                '<div class="sl-sheet-btns">' +
                '<button type="button" class="ap-btn ghost" data-act="cancel">取消</button>' +
                '<button type="button" class="ap-btn danger" data-act="ok">删除</button>' +
                '</div></div>'
            );
            wrap.addEventListener('click', async (e) => {
                if (e.target === wrap) { closeModal(wrap); return; }
                const btn = e.target.closest('button[data-act]');
                if (!btn) return;
                if (btn.dataset.act === 'cancel') { closeModal(wrap); return; }
                const idx = lib.findIndex(it => it && it.id === item.id);
                if (idx >= 0) lib.splice(idx, 1);
                persist();
                closeModal(wrap);
                refresh();
                if (typeof onChange === 'function') { try { onChange(); } catch (err) { /* ignore */ } }
            });
        }

        function showGenerating() {
            return openModal(
                '<div class="sl-loading-card" role="status">' +
                '<span class="sl-spinner"></span><span>生成中…</span>' +
                '</div>',
                'sl-modal-clean'
            );
        }

        function openGenPicker() {
            if (busy) return;
            chat = getChat() || chat;
            const groups = (window.AMode && typeof AMode.splashHolidayGroups === 'function')
                ? AMode.splashHolidayGroups(chat)
                : [];
            const html =
                '<div class="sl-sheet sl-gen-sheet" role="dialog" aria-modal="true">' +
                '<div class="sl-sheet-title">让好友生成</div>' +
                '<div class="sl-gen-base"><span>常规 30 条</span><span class="sl-gen-pill">每次生成</span></div>' +
                '<div class="sl-hol-head"><span>额外生成节日（可选）</span>' +
                '<span class="sl-hol-tools"><button type="button" data-act="all">全选</button><button type="button" data-act="none">清空</button></span></div>' +
                '<div class="sl-hol-scroll">' +
                groups.map(g =>
                    '<div class="sl-hol-group"><div class="sl-hol-gtitle">' + esc(g.group) + '</div><div class="sl-hol-grid">' +
                    g.items.map(name =>
                        '<label class="sl-hol-item"><input type="checkbox" value="' + esc(name) + '"><i></i><span>' + esc(name) + '</span></label>'
                    ).join('') + '</div></div>'
                ).join('') +
                '</div>' +
                '<div class="sl-sheet-btns">' +
                '<button type="button" class="ap-btn ghost" data-act="cancel">取消</button>' +
                '<button type="button" class="ap-btn" data-act="start">开始生成</button>' +
                '</div></div>';
            const wrap = openModal(html);
            wrap.addEventListener('click', async (e) => {
                if (e.target === wrap) { closeModal(wrap); return; }
                const btn = e.target.closest('button[data-act]');
                if (!btn) return;
                if (btn.dataset.act === 'cancel') { closeModal(wrap); return; }
                if (btn.dataset.act === 'all' || btn.dataset.act === 'none') {
                    wrap.querySelectorAll('.sl-hol-item input').forEach(inp => { inp.checked = btn.dataset.act === 'all'; });
                    return;
                }
                if (btn.dataset.act === 'start') {
                    const selected = Array.from(wrap.querySelectorAll('.sl-hol-item input:checked')).map(inp => inp.value);
                    if (!resolveSplashApi(chat)) { toast('请先配置 API'); return; }
                    closeModal(wrap);
                    busy = true;
                    const loading = showGenerating();
                    try {
                        const n = await generateSplashQuotes(chat, selected);
                        toast('已生成 ' + n + ' 条');
                        closeModal(loading);
                        refresh();
                        if (typeof onChange === 'function') { try { onChange(); } catch (err) { /* ignore */ } }
                    } catch (err) {
                        console.warn('[开屏语] 生成失败', err);
                        closeModal(loading);
                        toast('生成失败');
                    } finally {
                        busy = false;
                    }
                }
            });
        }

        root.querySelector('.sl-back').addEventListener('click', closeLib);
        tabsEl.addEventListener('click', (e) => {
            const b = e.target.closest('.sl-tab');
            if (!b) return;
            tab = b.dataset.tab;
            paintTabs();
            paintList();
        });
        editBtn.addEventListener('click', () => {
            editing = !editing;
            paintHead();
            paintList();
        });
        genBtn.addEventListener('click', openGenPicker);
        addBtn.addEventListener('click', () => showEditor(null));
        bodyEl.addEventListener('click', (e) => {
            if (!editing) return;
            const btn = e.target.closest('.sl-iact');
            if (!btn) return;
            const row = btn.closest('.sl-row');
            const item = lib.find(it => it && it.id === row.dataset.id);
            if (!item) return;
            if (btn.dataset.act === 'edit') showEditor(item);
            else if (btn.dataset.act === 'del') confirmDelete(item);
        });
        refresh();
    }

    // ==================== 让好友生成开屏语（人设优先 + 世界书 + 30 条常规 + 勾选节日额外生成） ====================
    const PERIOD_CATS = ['morning', 'noon', 'afternoon', 'dusk', 'evening', 'late', 'daily'];
    const CAT_ALIASES = {
        morning: 'morning', 早晨: 'morning', 早上: 'morning',
        noon: 'noon', 中午: 'noon',
        afternoon: 'afternoon', 下午: 'afternoon',
        dusk: 'dusk', 傍晚: 'dusk',
        evening: 'evening', 晚上: 'evening',
        late: 'late', 深夜: 'late', 凌晨: 'late', '深夜/凌晨': 'late', '深夜／凌晨': 'late',
        daily: 'daily', 日常: 'daily', '日常与关系互动': 'daily', 关系: 'daily',
    };
    const PERIOD_DIRECTION = {
        morning: '早晨（05:00～10:59）：一天刚开始、刚醒或准备出门等时刻感',
        noon: '中午（11:00～13:59）：一天过半、短暂歇口气等感觉',
        afternoon: '下午（14:00～16:59）：继续忙、午后有点乏、傍晚前撑一撑的状态',
        dusk: '傍晚（17:00～18:59）：天色转暗、收尾、往回走的时刻感',
        evening: '晚上（19:00～22:59）：放松下来、想陪你说说话、一天快结束的感觉',
        late: '深夜／凌晨（23:00～04:59）：夜深了、还没睡、关心休息的时段感',
        daily: '日常与关系互动（任意时段）：平时相处里的挂念、关心、亲近或拌嘴，任何时间都成立'
    };
    const DAILY_COUNTS = { morning: 4, noon: 4, afternoon: 4, dusk: 4, evening: 4, late: 4, daily: 6 };

    function resolveSplashApi(chat) {
        let api = Object.assign({}, (typeof db !== 'undefined' && db.apiSettings) || {});
        try {
            if (chat && chat.exclusiveApiEnabled && chat.exclusiveApiPreset && Array.isArray(db.apiPresets)) {
                const preset = db.apiPresets.find(p => p && (p.name === chat.exclusiveApiPreset || p.id === chat.exclusiveApiPreset));
                if (preset && preset.data) {
                    api.url = preset.data.apiUrl || api.url;
                    api.key = preset.data.apiKey || api.key;
                    api.model = chat.exclusiveModel || preset.data.model || api.model;
                    api.provider = preset.data.provider || api.provider;
                }
            }
            if (chat && chat.charTempEnabled && Number.isFinite(Number(chat.charTemperature))) {
                api.temperatureEnabled = true;
                api.temperature = Number(chat.charTemperature);
            }
        } catch (e) { /* ignore */ }
        api.provider = api.provider || 'newapi';
        if (!api.url || !api.key || !api.model) return null;
        return api;
    }

    function worldbookTextFor(chat) {
        let entries = [];
        try {
            if (typeof wbCollectEntries === 'function') entries = wbCollectEntries(chat) || [];
        } catch (e) { entries = []; }
        if (!entries.length) {
            try {
                const ids = Array.isArray(chat && chat.worldBookIds) ? chat.worldBookIds : [];
                entries = ids.map(id => (db.worldBooks || []).find(w => w && w.id === id))
                    .filter(w => w && w.disable !== true && w.enabled !== false)
                    .map(w => ({ name: w.name || '', content: w.content || '', wbType: w.wbType, priority: w.priority, order: w.order, entryType: w.entryType }));
            } catch (e) { entries = []; }
        }
        const blocked = { jailbreak: 1, html: 1, imagegen: 1 };
        entries = entries.filter(e => e && e.content && !e.disable && !blocked[e.wbType] && e.entryType !== 'jailbreak')
            .map(e => Object.assign({}, e, { content: String(e.content || '').trim() }))
            .filter(e => e.content);
        const weight = { fixed: 4, high: 3, medium: 2, low: 1 };
        entries.sort((a, b) => (weight[b.priority] || 2) - (weight[a.priority] || 2) || (Number(b.order) || 100) - (Number(a.order) || 100));
        let out = '', total = 0;
        for (const e of entries) {
            const piece = '【' + (e.name || '设定') + '】\n' + e.content;
            if (total + piece.length > 6500) {
                const remain = 6500 - total;
                if (remain > 80) out += piece.slice(0, remain) + '\n…';
                break;
            }
            out += piece + '\n\n';
            total += piece.length + 2;
        }
        return out.trim();
    }

    function recentChatText(chat) {
        try {
            const list = (Array.isArray(chat.history) ? chat.history : [])
                .filter(m => m && (m.role === 'user' || m.role === 'assistant')).slice(-18);
            const myName = chat.myName || '我';
            const hisName = chat.realName || chat.name || '好友';
            return list.map(m => {
                let raw = typeof m.content === 'string' ? m.content : '';
                raw = raw.replace(/\[(?:[^\[\]]{0,30}?)更新开屏语[：:][\s\S]*?\]/g, '')
                    .replace(/\[(?:[^\[\]]{0,30}?)更新状态为[：:][\s\S]*?\]/g, '')
                    .replace(/\s+/g, ' ').trim().slice(0, 160);
                return raw ? ((m.role === 'user' ? myName : hisName) + '：' + raw) : '';
            }).filter(Boolean).join('\n');
        } catch (e) { return ''; }
    }

    function buildSplashGenerationPrompt(chat, selectedHolidays) {
        const name = chat.realName || chat.name || '好友';
        const myName = chat.myName || '我';
        const personaParts = [];
        const add = (label, val) => { if (val != null && String(val).trim()) personaParts.push('【' + label + '】\n' + String(val).trim()); };
        add('角色人设（最高优先级）', chat.persona || chat.description || chat.personality || chat.charSetting || '');
        add('角色显示名 / 真名', name + (chat.realName && chat.name && chat.realName !== chat.name ? '（显示名：' + chat.name + '）' : ''));
        add('我的称呼', myName);
        add('我的资料 / 用户人设', chat.myPersona || '');
        add('当前状态', chat.status || '');
        add('关系与相处阶段', [chat.relationship, chat.charToUserRelationship, chat.userRelation].filter(Boolean).join('；'));
        add('说话风格 / 口癖 / 其他补充', [chat.speechStyle, chat.speakingStyle, chat.catchphrase, chat.personality, chat.background].filter(Boolean).join('\n'));
        const personaText = personaParts.join('\n\n') || ('角色名：' + name + '\n我的称呼：' + myName);
        const wbText = worldbookTextFor(chat);
        const recent = recentChatText(chat);
        const now = new Date();
        const todayHolidays = (window.AMode && typeof AMode.splashHolidayNamesOn === 'function') ? AMode.splashHolidayNamesOn(now, chat) : [];
        const wd = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
        const hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
        const selected = Array.isArray(selectedHolidays) ? selectedHolidays.filter(Boolean) : [];
        const lib = quoteLibOf(chat);
        let existing = lib.map(it => String((it && it.text) || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(-80).join('\n');
        if (existing.length > 3200) existing = existing.slice(-3200);

        const sys =
            '你是“好友开屏语生成器”，只为指定的好友写打开聊天时出现的开屏语。\n' +
            '【最高优先级】角色人设第一重要：每句话都必须像这个好友本人会说的，先判断是否贴合人设；世界书、近况和日期都不能改变人设、语气、称呼和你们的关系。\n' +
            '【世界书】先读世界书，它只用来补充身份、地点、时代、世界规则、当前剧情等细节；与世界书外的常识冲突时仍以人设优先；世界书里写明不能提、角色不该知道的内容绝对不能出现；不要把设定名词生硬堆进句子。\n' +
            '【近况与日期】最近聊天和当前日期只用来让内容贴合当下，优先级最低。\n' +
            '只输出一个 JSON 对象，不要解释，不要 Markdown 代码块，不要多余文字。';

        const user =
            '====================\n' +
            personaText + '\n\n' +
            '====================\n' +
            '【世界书（只作补充背景，冲突时听人设）】\n' +
            (wbText || '（这个好友没有绑定世界书；不要编造世界书内容）') + '\n\n' +
            '====================\n' +
            '【最近聊天（只作近况参考）】\n' +
            (recent || '（暂无最近聊天）') + '\n\n' +
            '====================\n' +
            '【当前日期与时间】\n' +
            now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 星期' + wd + ' ' + hm + '\n' +
            '今天是现实中的节日：' + (todayHolidays.length ? todayHolidays.join('、') : '没有') + '\n' +
            '额外要生成的节日（只生成这些）：' + (selected.length ? selected.join('、') : '无') + '\n\n' +
            '====================\n' +
            '【本次任务】\n' +
            '生成常规 30 条，必须全部来自好友本人的口吻，发给“' + myName + '”：\n' +
            PERIOD_CATS.map(k => '- ' + k + ' × ' + DAILY_COUNTS[k] + '：' + PERIOD_DIRECTION[k] + '。只按这个方向自由发挥，不要固定用词、固定开头、固定句式或套模板。').join('\n') + '\n' +
            '常规 30 条合计正好 30 条，不要多也不要少；每条只给写作方向，具体句子必须根据人设自然写出，30 条之间不要雷同。\n\n' +
            '额外节日语录：' +
            (selected.length
                ? '为下面每个勾选的节日各写 1 条，holiday 必须原样使用节日名：' + selected.join('、') + '。节日语录额外生成，不计入上面 30 条；不能写未勾选的节日。'
                : '本次没有勾选节日，holidayQuotes 必须是空数组 []。') + '\n\n' +
            '【每条句子的硬性要求】\n' +
            '- 用好友自己的口吻直接对“' + myName + '”说；第一人称，不要旁白、不要动作描写。\n' +
            '- 以 8～28 字为主，最长不超过 40 字，最多两行（需要分行时用 \\n）。\n' +
            '- 不带“开屏语：”前缀、不带序号或引号、默认不用表情符号和颜文字。\n' +
            '- 不要和下面已有语录重复或只换一两个字；不用套话、鸡汤和固定祝福模板。\n' +
            (existing ? '已有语录（禁止重复）：\n' + existing : '') + '\n\n' +
            '【输出格式】只输出如下 JSON：\n' +
            '{"quotes":[{"text":"句子","category":"morning"}],"holidayQuotes":[{"text":"句子","holiday":"元旦"}]}\n' +
            'category 只能是 morning、noon、afternoon、dusk、evening、late、daily 之一；holidayQuotes 没有内容时输出 []。';

        return { sys: sys, user: user };
    }

    function extractSplashApiText(json, isGemini) {
        if (!json) return '';
        if (isGemini) {
            const c = (json.candidates || [])[0] || {};
            const parts = (c.content && c.content.parts) || [];
            return parts.map(p => (p && p.text) || '').join('');
        }
        const choice = (json.choices || [])[0] || {};
        if (choice.message && typeof choice.message.content === 'string') return choice.message.content;
        if (choice.message && Array.isArray(choice.message.content)) return choice.message.content.map(p => (p && p.text) || '').join('');
        if (typeof choice.text === 'string') return choice.text;
        if (typeof json.output_text === 'string') return json.output_text;
        return '';
    }

    async function callSplashModel(api, sys, user) {
        const endpoint = (typeof buildApiEndpoint === 'function')
            ? buildApiEndpoint(api.url, api.provider, api.model, api.key, false)
            : String(api.url).replace(/\/+$/, '') + (api.provider === 'gemini' ? '/v1beta/models/' + encodeURIComponent(api.model) + ':generateContent?key=' + encodeURIComponent(api.key) : '/v1/chat/completions');
        const isGemini = api.provider === 'gemini';
        const headers = isGemini ? { 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + api.key };
        const temp = (api.temperatureEnabled && Number.isFinite(Number(api.temperature))) ? Number(api.temperature) : 0.92;
        const body = isGemini
            ? { system_instruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: temp, maxOutputTokens: 8192 } }
            : { model: api.model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], temperature: temp, stream: false };
        const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, 120000) : null;
        try {
            const res = await fetch(endpoint, { method: 'POST', headers: headers, body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined });
            if (!res.ok) throw new Error('API ' + res.status);
            const json = await res.json();
            return String(extractSplashApiText(json, isGemini) || '');
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    function cleanGeneratedText(raw) {
        let t = String(raw == null ? '' : raw).replace(/\r/g, '').trim();
        t = t.replace(/^开屏语[：:]\s*/, '');
        t = t.replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim();
        t = t.replace(/\n{3,}/g, '\n\n');
        return t;
    }
    function normalizeCategory(raw) {
        const k = String(raw == null ? '' : raw).trim();
        if (CAT_ALIASES[k]) return CAT_ALIASES[k];
        const low = k.toLowerCase();
        return CAT_ALIASES[low] || '';
    }
    function parseSplashGeneration(raw) {
        let s = String(raw == null ? '' : raw).trim();
        s = s.replace(/```json/gi, '').replace(/```/g, '').trim();
        let obj = null;
        try { obj = JSON.parse(s); } catch (e) { /* try extracting */ }
        if (!obj) {
            const start = s.indexOf('{'), end = s.lastIndexOf('}');
            if (start >= 0 && end > start) {
                try { obj = JSON.parse(s.slice(start, end + 1)); } catch (e) { obj = null; }
            }
        }
        if (!obj) {
            const a = s.indexOf('['), b = s.lastIndexOf(']');
            if (a >= 0 && b > a) {
                try { const arr = JSON.parse(s.slice(a, b + 1)); if (Array.isArray(arr)) obj = { quotes: arr, holidayQuotes: [] }; } catch (e) { /* ignore */ }
            }
        }
        if (Array.isArray(obj)) obj = { quotes: obj, holidayQuotes: [] };
        if (!obj || !Array.isArray(obj.quotes)) throw new Error('返回内容不是有效 JSON');
        return { quotes: obj.quotes, holidayQuotes: Array.isArray(obj.holidayQuotes) ? obj.holidayQuotes : [] };
    }

    async function generateSplashQuotes(chat, selectedHolidays) {
        if (!chat) throw new Error('找不到好友');
        const api = resolveSplashApi(chat);
        if (!api) throw new Error('未配置 API');
        try { if (typeof window.mieEnsureTableLoaded === 'function') await window.mieEnsureTableLoaded('worldBooks'); } catch (e) { /* ignore */ }
        const selected = (Array.isArray(selectedHolidays) ? selectedHolidays : []).map(s => String(s || '').trim()).filter(Boolean);
        const prompts = buildSplashGenerationPrompt(chat, selected);
        const raw = await callSplashModel(api, prompts.sys, prompts.user);
        const data = parseSplashGeneration(raw);
        const lib = quoteLibOf(chat);
        const seen = new Set(lib.map(it => String((it && it.text) || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
        const make = (window.AMode && window.AMode.splashMakeQuote) || function (text, by, period, holiday) {
            return { id: 'sq_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), text: text, by: by, period: period, holiday: holiday, ts: Date.now() };
        };
        const added = [];
        const push = (text, period, holiday) => {
            const t = cleanGeneratedText(text);
            if (!t || t.length > 100) return;
            const key = t.replace(/\s+/g, ' ').trim();
            if (seen.has(key)) return;
            seen.add(key);
            const item = make(t, 'friend', period || 'daily', holiday || '');
            lib.push(item);
            added.push(item);
        };
        (data.quotes || []).forEach(it => {
            if (typeof it === 'string') { push(it, 'daily', ''); return; }
            if (!it || typeof it !== 'object') return;
            const h = it.holiday && selected.indexOf(String(it.holiday).trim()) >= 0 ? String(it.holiday).trim() : '';
            if (h) { push(it.text, 'any', h); return; }
            const cat = normalizeCategory(it.category || it.period || it.kind) || 'daily';
            push(it.text, cat === 'daily' ? 'daily' : cat, '');
        });
        (data.holidayQuotes || []).forEach(it => {
            if (!it || typeof it !== 'object') return;
            const h = String(it.holiday || '').trim();
            if (!h || selected.indexOf(h) < 0) return;
            push(it.text, 'any', h);
        });
        if (!added.length) throw new Error('没有生成可用语录');
        persist();
        return added.length;
    }

    // ==================== API 设置页 ====================
    const PROVIDERS = [['newapi', 'OpenAI 兼容 (newapi)'], ['gemini', 'Google Gemini']];
    function openApiSet() {
        const root = shell('a-apiset', 'API 设置');
        const body = root.querySelector('.ap-body');
        let editingId = null;   // 正在编辑的预设 id（null=列表态）

        function presetRow(p) {
            const d = p.data || {};
            return '<div class="ap-row" data-id="' + esc(p.id) + '">' +
                '<div class="ap-row-main">' +
                '<div class="ap-row-title">' + esc(p.name || '未命名') + '</div>' +
                '<div class="ap-row-sub">' + esc(d.model || '未设模型') + ' · ' + esc((d.apiUrl || '').replace(/^https?:\/\//, '').slice(0, 32) || '未设地址') + '</div>' +
                '</div>' +
                '<button class="ap-mini" data-act="edit">编辑</button>' +
                '<button class="ap-mini danger" data-act="del">删除</button>' +
                '</div>';
        }
        function presetForm(p) {
            const d = (p && p.data) || {};
            return '<div class="ap-card" id="ap-preset-form">' +
                '<div class="ap-label">预设名称</div>' +
                '<input id="apf-name" type="text" value="' + esc(p ? p.name : '') + '" placeholder="比如：小克专属">' +
                '<div class="ap-label">接口类型</div>' +
                '<select id="apf-provider">' + PROVIDERS.map(([v, t]) => '<option value="' + v + '"' + ((d.provider || 'newapi') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
                '<div class="ap-label">API 地址</div>' +
                '<input id="apf-url" type="text" value="' + esc(d.apiUrl || '') + '" placeholder="https://api.example.com/v1">' +
                '<div class="ap-label">API Key</div>' +
                '<input id="apf-key" type="password" value="' + esc(d.apiKey || '') + '" placeholder="sk-...">' +
                '<div class="ap-label">模型</div>' +
                '<input id="apf-model" type="text" value="' + esc(d.model || '') + '" placeholder="gpt-4o / gemini-2.0-flash ...">' +
                '<div class="ap-btnrow">' +
                '<button class="ap-btn ghost" id="apf-cancel">取消</button>' +
                '<button class="ap-btn" id="apf-save">保存预设</button>' +
                '</div></div>';
        }

        function paintPresets() {
            const wrap = body.querySelector('#ap-presets');
            const presets = db.apiPresets || [];
            if (editingId !== null) {
                const p = presets.find(x => x.id === editingId);
                wrap.innerHTML = presetForm(editingId === '__new' ? null : p);
                wrap.querySelector('#apf-cancel').addEventListener('click', () => { editingId = null; paintPresets(); });
                wrap.querySelector('#apf-save').addEventListener('click', async () => {
                    const name = wrap.querySelector('#apf-name').value.trim();
                    const data = {
                        provider: wrap.querySelector('#apf-provider').value,
                        apiUrl: wrap.querySelector('#apf-url').value.trim(),
                        apiKey: wrap.querySelector('#apf-key').value.trim(),
                        model: wrap.querySelector('#apf-model').value.trim()
                    };
                    if (!name || !data.apiUrl || !data.apiKey || !data.model) { toast('名称/地址/Key/模型都要填'); return; }
                    if (editingId === '__new') {
                        db.apiPresets = db.apiPresets || [];
                        db.apiPresets.push({ id: 'preset_' + Date.now(), name, data });
                    } else {
                        const p2 = (db.apiPresets || []).find(x => x.id === editingId);
                        if (p2) { p2.name = name; p2.data = data; }
                    }
                    await persist();
                    editingId = null;
                    paintPresets();
                    paintChars();
                    toast('预设已保存');
                });
            } else {
                wrap.innerHTML = presets.map(presetRow).join('') ||
                    '<div class="ap-empty">还没有预设</div>';
            }
        }
        const modelLists = {};   // 预设名 -> 本次打开页面里拉到的模型 id 列表
        function subOf(c) {
            if (!c.exclusiveApiEnabled) return '跟随全局 API';
            if (!c.exclusiveApiPreset) return '专属：未选预设';
            return '专属：' + esc(c.exclusiveApiPreset) + (c.exclusiveModel ? ' · ' + esc(c.exclusiveModel) : ' · 未选模型');
        }
        function modelLineOf(c) {
            if (!c.exclusiveApiEnabled || !c.exclusiveApiPreset) return '';
            const cur = c.exclusiveModel || '';
            const cached = modelLists[c.exclusiveApiPreset] || [];
            const opts = [];
            cached.forEach(m => { if (opts.indexOf(m) < 0) opts.push(m); });
            if (cur && opts.indexOf(cur) < 0) opts.unshift(cur);
            const inner = (cur ? '' : '<option value="">选择模型…</option>') +
                opts.map(m => '<option value="' + esc(m) + '"' + (cur === m ? ' selected' : '') + '>' + esc(m) + '</option>').join('');
            return '<div class="ap-line ap-model-line">' +
                '<select class="ap-model-sel" data-act="model" data-id="' + esc(c.id) + '">' + inner + '</select>' +
                '<button type="button" class="ap-fetch" data-act="fetch" data-id="' + esc(c.id) + '">拉取模型</button>' +
                '</div>';
        }
        async function fetchModelsFor(chat, btn) {
            const preset = (db.apiPresets || []).find(p => p.name === chat.exclusiveApiPreset);
            const data = (preset && preset.data) || {};
            let apiUrl = (data.apiUrl || '').trim();
            const apiKey = (data.apiKey || '').trim();
            const provider = data.provider || 'newapi';
            if (!apiUrl || !apiKey) { toast('这个预设还没填地址和密钥'); return; }
            if (apiUrl.endsWith('/')) apiUrl = apiUrl.slice(0, -1);
            if (typeof BLOCKED_API_DOMAINS !== 'undefined' && BLOCKED_API_DOMAINS.some(d => apiUrl.indexOf(d) >= 0)) {
                toast('该 API 站点已被屏蔽'); return;
            }
            const endpoint = provider === 'gemini'
                ? apiUrl + '/v1beta/models?key=' + encodeURIComponent(apiKey)
                : apiUrl + '/v1/models';
            if (btn) btn.disabled = true;
            try {
                const headers = provider === 'gemini' ? {} : { Authorization: 'Bearer ' + apiKey };
                const res = await fetch(endpoint, { method: 'GET', headers });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const payload = await res.json();
                const models = provider === 'gemini'
                    ? (payload.models || []).map(m => String(m.name || '').replace('models/', ''))
                    : (payload.data || []).map(m => m.id);
                modelLists[chat.exclusiveApiPreset] = models.filter(Boolean);
                if (body.isConnected) paintChars();
                toast(models.length ? '拉到 ' + models.length + ' 个模型' : '没有可用模型');
            } catch (err) {
                if (btn) btn.disabled = false;
                toast('拉取失败：' + (err && err.message ? err.message : '网络错误'));
            }
        }
        function paintChars() {
            const wrap = body.querySelector('#ap-chars');
            const presets = db.apiPresets || [];
            const chats = allChats();
            wrap.innerHTML = chats.map(c => {
                const url = avatarUrl(c, false);
                const face = url ? '<img src="' + esc(url) + '" alt="">' : '<span>' + esc((c.name || '?').slice(0, 1)) + '</span>';
                const presetName = c.exclusiveApiPreset || '';
                const sel = '<select class="ap-preset-sel" data-id="' + esc(c.id) + '"' + (c.exclusiveApiEnabled ? '' : ' disabled') + '>' +
                    '<option value="">选择预设…</option>' +
                    presets.map(p => '<option value="' + esc(p.name) + '"' + (presetName === p.name ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') +
                    '</select>';
                const top = '<div class="ap-line">' +
                    '<span class="ap-face' + (url ? ' has' : '') + '">' + face + '</span>' +
                    '<div class="ap-row-main">' +
                    '<div class="ap-row-title">' + esc(c.name || '未命名') + '</div>' +
                    '<div class="ap-row-sub">' + subOf(c) + '</div>' +
                    '</div>' +
                    sel +
                    '<label class="ap-switch"><input type="checkbox" data-act="ex" data-id="' + esc(c.id) + '"' + (c.exclusiveApiEnabled ? ' checked' : '') + '><i></i></label>' +
                    '</div>';
                return '<div class="ap-row tall' + (modelLineOf(c) ? ' has-model' : '') + '" data-id="' + esc(c.id) + '">' + top + modelLineOf(c) + '</div>';
            }).join('') || '<div class="ap-empty">还没有角色</div>';
        }
        function paint() { paintPresets(); paintChars(); }

        body.innerHTML =
            '<div class="ap-card">' +
            '<div class="ap-label">API 预设</div>' +
            '<div id="ap-presets"></div>' +
            '<div class="ap-btnrow"><button class="ap-btn" id="ap-new">＋ 新建预设</button></div>' +
            '' +
            '</div>' +
            '<div class="ap-card">' +
            '<div class="ap-label">角色专属模型</div>' +
            '<div id="ap-chars"></div>' +
            '</div>';

        body.querySelector('#ap-new').addEventListener('click', () => { editingId = '__new'; paintPresets(); });
        body.querySelector('#ap-presets').addEventListener('click', async (e) => {
            const btn = e.target.closest('.ap-mini');
            if (!btn) return;
            const row = btn.closest('.ap-row');
            const id = row.dataset.id;
            if (btn.dataset.act === 'edit') { editingId = id; paintPresets(); }
            else if (btn.dataset.act === 'del') {
                db.apiPresets = (db.apiPresets || []).filter(x => x.id !== id);
                await persist();
                paintPresets(); paintChars();
                toast('预设已删除');
            }
        });
        body.querySelector('#ap-chars').addEventListener('change', async (e) => {
            const t = e.target;
            const row = t.closest('.ap-row');
            if (!row) return;
            const chat = chatOf(row.dataset.id);
            if (!chat) return;
            if (t.dataset.act === 'ex') {
                chat.exclusiveApiEnabled = t.checked;
                if (!t.checked) { chat.exclusiveApiPreset = ''; chat.exclusiveModel = ''; }
                else if (!chat.exclusiveApiPreset) {
                    const first = (db.apiPresets || [])[0];
                    if (first) chat.exclusiveApiPreset = first.name;
                }
                await persist();
                paintChars();
                toast(t.checked ? '已开启专属模型' : '已回到全局 API');
            } else if (t.dataset.act === 'model') {
                chat.exclusiveModel = t.value;
                await persist();
                paintChars();
                if (t.value) toast('已给 TA 选「' + t.value + '」');
            } else if (t.classList.contains('ap-preset-sel')) {
                chat.exclusiveApiPreset = t.value;
                chat.exclusiveModel = '';
                if (t.value && !chat.exclusiveApiEnabled) chat.exclusiveApiEnabled = true;
                await persist();
                paintChars();
                if (t.value) toast('已选「' + t.value + '」');
            }
        });
        body.querySelector('#ap-chars').addEventListener('click', async (e) => {
            const btn = e.target.closest('.ap-fetch');
            if (!btn) return;
            const chat = chatOf(btn.dataset.id);
            if (!chat) return;
            await fetchModelsFor(chat, btn);
        });
        paint();
    }

    window.ASplashSet = { open: openSplashSet };
    window.AApiSet = { open: openApiSet };
})();
