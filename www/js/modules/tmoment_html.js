/* ============================================================
   此时此刻 —— 线下模式（复刻糯叽叽「此時此刻」阅读器）
   v3：结构对齐原版 #this-moment-screen
   ============================================================ */
(function () {
    'use strict';

    // ---------- 工具 ----------
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
    function uid() { return 'tm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    function nowStr() { const d = new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`; }
    function dateShort() { const d = new Date(); return `${d.getMonth() + 1}月${d.getDate()}日`; }

    function cfg() {
        const s = (typeof db !== 'undefined' && db.tmoment) ? db.tmoment : null;
        return s && typeof s === 'object' ? s : { scenes: [], favs: [], invites: [], settings: {} };
    }
    function saveCfg() { try { if (typeof saveData === 'function') saveData(); } catch (e) { } }

    const SET = () => (cfg().settings = cfg().settings || {});
    function setS(key, val) { cfg().settings = cfg().settings || {}; cfg().settings[key] = val; saveCfg(); }

    // ---------- 状态 ----------
    let curSceneId = null;
    let mode = 'solo';            // solo | multi | story
    let generating = false;
    let favPopOpen = false;

    function scenesOf(m) { return cfg().scenes.filter(s => (s.mode || 'solo') === m); }
    function curScene() { return cfg().scenes.find(s => s.id === curSceneId) || null; }
    function charsOf(sc) {
        if (!sc) return [];
        return (sc.charIds || []).map(id => getChar(id)).filter(Boolean);
    }
    function getChar(id) {
        return (typeof db !== 'undefined' && db.characters) ? db.characters.find(c => c.id === id) : null;
    }
    function charName(c) { return c ? (c.realName || c.name) : ''; }

    function ensureActive() {
        const list = scenesOf(mode);
        if (!list.length) { curSceneId = null; return; }
        if (!list.some(s => s.id === curSceneId)) curSceneId = list[0].id;
    }

    // ---------- AI ----------
    function getApi() {
        const g = (typeof db !== 'undefined' && db.apiSettings) || {};
        return { url: g.url || '', key: g.key || '', model: g.model || '', provider: g.provider || '' };
    }

    function sysPrompt(sc) {
        const s = SET();
        const chars = charsOf(sc);
        const personMap = { second: '用第二人称"你"称呼用户扮演的角色', third: '用第三人称叙述所有人物', first: '用第一人称"我"（用户角色视角）叙述' };
        const words = s.words || 600;
        const styleText = s.style || '细腻的小说笔触，注重氛围与心理描写';
        let p = '你是一个线下同居生活的叙事引擎。请基于用户输入与剧情走向，继续书写这个故事。\n';
        p += `文风：${styleText}。\n`;
        p += `${personMap[s.person] || personMap.third}。\n`;
        p += `本轮正文约 ${words} 字左右，直接输出正文，不要任何解释、标题或选项。\n`;
        if (s.ctxDepth) p += `请结合最近 ${s.ctxDepth} 回的内容保持连贯。\n`;
        if (s.onlineContent !== false) p += '若本回中出现手机、聊天、消息等元素，可在叙述中自然提及。\n';
        const desc = chars.map(c => `【${charName(c)}】${c.persona || c.desc || ''}`.slice(0, 260)).join('\n');
        if (desc) p += '\n登场人物设定：\n' + desc;
        return p;
    }

    function buildUserMsg(sc) {
        const paras = sc.paras || [];
        const recent = paras.slice(-(parseInt(SET().ctxDepth) || 12));
        const lines = recent.map(p => p.role === 'user' ? `[用户行动] ${p.text}` : `[上一回] ${p.text}`);
        const cur = document.getElementById('tm-input');
        const input = cur ? cur.value.trim() : '';
        if (input) lines.push(`[用户本轮输入] ${input}`);
        return lines.join('\n\n') || '（故事开始，请写下第一回开场）';
    }

    async function callAI(sys, user) {
        const api = getApi();
        if (!api.key || !api.url || !api.model) throw new Error('请先在 api 应用里完成设置！');
        const endpoint = (typeof buildApiEndpoint === 'function')
            ? buildApiEndpoint(api.url, api.provider, api.model, api.key, false)
            : api.url.replace(/\/$/, '') + '/chat/completions';
        const headers = api.provider === 'gemini'
            ? { 'Content-Type': 'application/json' }
            : { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + api.key };
        const res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify({ model: api.model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], temperature: 0.85 })
        });
        if (!res.ok) throw new Error('API ' + res.status);
        const data = await res.json();
        let text = '';
        if (data.choices && data.choices[0] && data.choices[0].message) text = data.choices[0].message.content || '';
        else if (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) {
            text = data.candidates[0].content.parts.map(p => p.text || '').join('');
        }
        return String(text).trim();
    }

    // ---------- 渲染 ----------
    const D = {
        chevron: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
        menu: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
        caret: '<svg class="tm-top-drop-caret" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M6 9l6 6 6-6z"/></svg>',
        person: '<svg width="14" height="14" viewBox="0 0 24 24" fill="#888"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>',
        close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        pen: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17 3l4 4L8 20l-5 1 1-5z"/></svg>',
        trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
        regen: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/></svg>',
        send: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M2 21l21-9L2 3v7l15 2-15 2z"/></svg>'
    };

    function avatarHtml(c, cls) {
        const av = c && (c.avatar || c.avatarUrl);
        if (av) return `<img class="${cls}" src="${esc(av)}" alt="">`;
        return `<div class="${cls} tm-header-avatar-fallback">${D.person}</div>`;
    }

    function screenEl() { return document.getElementById('tmoment-screen'); }

    function renderShell() {
        const root = screenEl();
        root.innerHTML = `
        <div class="tm-bg-container"><div class="tm-bg-image"></div><div class="tm-bg-overlay"></div></div>
        <header class="tm-header">
            <button class="tm-btn-icon" id="tm-back-btn">${D.chevron}</button>
            <div class="tm-header-center">
                <button class="tm-top-drop-btn" id="tm-top-drop">
                    <span class="tm-header-avatar-wrap" id="tm-top-avatar"></span>
                    <span class="tm-header-name" id="tm-top-name">此時此刻</span>
                    ${D.caret}
                </button>
            </div>
            <div class="tm-header-right">
                <button class="tm-btn-icon" id="tm-cog-btn">${D.menu}</button>
            </div>
        </header>
        <div class="tm-mode-segmented-wrap"><div class="tm-mode-segmented" id="tm-mode-seg">
            <button class="tm-mode-seg-btn" data-mode="solo">单人</button>
            <button class="tm-mode-seg-btn" data-mode="multi">多人</button>
            <button class="tm-mode-seg-btn" data-mode="story">剧情模式</button>
        </div></div>
        <div class="tm-story" id="tm-story"></div>
        <div class="tm-compose">
            <div class="tm-compose-toolbar">
                <button class="tm-regen-btn" id="tm-regen-btn">${D.regen}<span>重写本回</span></button>
                <span class="tm-length-badge" id="tm-len-badge"></span>
                <button class="tm-suggestions-btn" id="tm-dir-btn" style="margin-left:auto">方向 <span class="tm-suggestions-chevron" id="tm-dir-chevron">▾</span></button>
            </div>
            <div class="tm-dir-panel" id="tm-dir-panel" style="display:none"></div>
            <div class="tm-compose-row">
                <textarea class="tm-input" id="tm-input" rows="1" placeholder="写下你想发生的事…"></textarea>
                <button class="tm-send-btn" id="tm-send-btn">${D.send}</button>
            </div>
        </div>
        <div class="tm-session-browser-overlay" id="tm-drawer" style="display:none">
            <div class="tm-session-browser">
                <div class="tm-session-browser-header">
                    <span class="tm-session-browser-title">管理场景</span>
                    <button class="tm-btn-icon" id="tm-drawer-close">${D.close}</button>
                </div>
                <div class="tm-session-list" id="tm-session-list"></div>
                <button class="tm-session-new-btn" id="tm-session-new">＋ 新建场景</button>
            </div>
        </div>
        <div class="tm-settings-fullscreen" id="tm-settings-fs" style="display:none"></div>
        `;
        bindShell();
    }

    function bindShell() {
        const $ = id => document.getElementById(id);
        $('tm-back-btn').addEventListener('click', close);
        $('tm-cog-btn').addEventListener('click', openSettings);
        $('tm-top-drop').addEventListener('click', openDrawer);
        $('tm-drawer-close').addEventListener('click', closeDrawer);
        $('tm-drawer').addEventListener('click', e => { if (e.target.id === 'tm-drawer') closeDrawer(); });
        $('tm-session-new').addEventListener('click', () => openCreateModal(mode));
        $('tm-regen-btn').addEventListener('click', () => regenerateLast());
        $('tm-dir-btn').addEventListener('click', () => {
            const panel = $('tm-dir-panel');
            const show = panel.style.display === 'none';
            panel.style.display = show ? 'flex' : 'none';
            $('tm-dir-btn').classList.toggle('active', show);
            $('tm-dir-chevron').classList.toggle('flipped', show);
        });
        const input = $('tm-input'), send = $('tm-send-btn');
        const upd = () => { send.classList.toggle('ready', !!input.value.trim() && !generating); autoGrow(input); };
        input.addEventListener('input', upd);
        input.addEventListener('focus', () => setTimeout(scrollBottom, 350));
        send.addEventListener('click', () => generateNext());
        upd();

        $('tm-mode-seg').querySelectorAll('.tm-mode-seg-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (btn.dataset.mode === mode) return;
                mode = btn.dataset.mode;
                ensureActive();
                renderModeSeg(); renderStory(); renderTop();
            });
        });
        renderModeSeg();
    }

    function autoGrow(ta) {
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 140) + 'px';
    }

    function renderModeSeg() {
        document.querySelectorAll('#tm-mode-seg .tm-mode-seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    }

    function renderTop() {
        const sc = curScene();
        const chars = charsOf(sc);
        const first = chars[0];
        document.getElementById('tm-top-avatar').innerHTML = first ? avatarHtml(first, 'tm-header-avatar') : `<div class="tm-header-avatar tm-header-avatar-fallback">${D.person}</div>`;
        document.getElementById('tm-top-name').textContent = sc ? sc.name : '此時此刻';
    }

    function paraHtml(p) {
        if (p.role === 'user') {
            return `<div class="tm-para tm-para-user" data-pid="${p.id}">
                <div class="tm-body tm-body-user"><p>▸ ${esc(p.text)}</p></div>
            </div>`;
        }
        const c = p.charId ? getChar(p.charId) : null;
        const name = c ? charName(c) : (p.charName || '旁白');
        const sub = c ? (c.persona || '').slice(0, 30) : '';
        return `<div class="tm-para tm-para-char" data-pid="${p.id}">
            <div class="tc-header">
                <div class="tc-header-main">
                    <div class="tc-avatar-area">
                        <div class="tc-avatar-frame">${avatarHtml(c, 'tc-avatar-img')}</div>
                        <span class="tc-avatar-badge">${esc(name)}</span>
                    </div>
                    <div class="tc-meta-area">
                        <div class="tc-meta-title">${esc(name)}</div>
                        ${sub ? `<div class="tc-meta-subtitle">${esc(sub)}</div>` : ''}
                        ${p.fav ? '<div class="tc-meta-stats"><span class="tc-stat">★ 已收藏</span></div>' : ''}
                    </div>
                </div>
                <div class="tc-divider">— — —</div>
            </div>
            <div class="tm-body tm-body-char"><p>${esc(p.text)}</p></div>
        </div>`;
    }

    function renderStory() {
        const box = document.getElementById('tm-story');
        if (!box) return;
        const sc = curScene();
        ensureActive();
        if (!sc || !(sc.paras || []).length) {
            box.innerHTML = `<div class="tm-panel-empty">${sc ? '场景已准备好\n发送一句话开始故事' : '还没有场景\n点右上角 ⋯ 或顶部名字，新建一个开始'}</div>`;
        } else {
            box.innerHTML = sc.paras.map(paraHtml).join('') +
                (generating ? `<div class="tm-loading-container"><div class="tm-loading-apple-dots"><span class="tm-apple-dot"></span><span class="tm-apple-dot"></span><span class="tm-apple-dot"></span></div><span class="tm-loading-text">正在书写…</span></div>` : '');
        }
        // 收藏弹层
        if (favPopOpen) renderFavPop();
        // 段落点按菜单
        box.querySelectorAll('.tm-para').forEach(el => {
            el.addEventListener('click', e => {
                e.stopPropagation();
                openParaMenu(el.dataset.pid, e.clientX, e.clientY);
            });
        });
        renderDirPanel();
        updateLenBadge();
        renderTop();
        scrollBottom(false);
    }

    const DIRS = [
        { key: 'auto', label: '自由发展', hint: '顺着剧情自然发展，不必等待用户指令。' },
        { key: 'daily', label: '日常温情', hint: '写一段平静温馨的日常互动。' },
        { key: 'conflict', label: '矛盾冲突', hint: '制造一次误会或争执，推动张力。' },
        { key: 'surprise', label: '意外惊喜', hint: '安排一个意想不到的小惊喜或转折。' },
        { key: 'night', label: '夜晚氛围', hint: '把场景放到夜晚，写安静暧昧的氛围。' }
    ];

    function renderDirPanel() {
        const box = document.getElementById('tm-dir-panel');
        if (!box) return;
        const cur = SET().dir || 'auto';
        box.innerHTML = DIRS.map(d => `<button class="tm-dir-chip${d.key === cur ? ' active' : ''}" data-dir="${d.key}">${d.label}</button>`).join('');
        box.querySelectorAll('.tm-dir-chip').forEach(b => b.addEventListener('click', () => { setS('dir', b.dataset.dir); renderDirPanel(); }));
    }

    function updateLenBadge() {
        const w = SET().words || 600;
        const el = document.getElementById('tm-len-badge');
        if (el) el.textContent = '约' + w + '字';
    }

    function scrollBottom(smooth = true) {
        const box = document.getElementById('tm-story');
        if (box) requestAnimationFrame(() => box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }));
    }

    // ---------- 段落菜单 ----------
    let menuEl = null;
    function openParaMenu(pid, x, y) {
        closeParaPop();
        const m = document.createElement('div');
        m.className = 'tm-context-menu';
        m.style.left = Math.max(10, x - 100) + 'px';
        m.style.top = (y + 10) + 'px';
        m.innerHTML = `<button class="tm-ctx-fav" data-a="fav">收藏</button>
            <button data-a="copy">复制</button>
            <button data-a="regen">重写</button>
            <button class="tm-ctx-delete" data-a="del">删除</button>`;
        document.body.appendChild(m);
        menuEl = m;
        m.addEventListener('click', e => {
            const a = e.target.dataset.a; if (!a) return;
            closeParaPop();
            const c = cfg(); const sc = curScene(); if (!sc) return;
            const i = sc.paras.findIndex(p => p.id === pid); if (i < 0) return;
            if (a === 'fav') { sc.paras[i].fav = !sc.paras[i].fav; saveCfg(c); renderStory(); }
            else if (a === 'copy') { navigator.clipboard && navigator.clipboard.writeText(sc.paras[i].text); }
            else if (a === 'regen') { regenerateAt(i); }
            else if (a === 'del') { sc.paras.splice(i, 1); saveCfg(c); renderStory(); }
        });
        setTimeout(() => document.addEventListener('click', closeParaPop, { once: true }), 50);
    }
    function closeParaPop() { if (menuEl) { menuEl.remove(); menuEl = null; } }

    // ---------- 生成 ----------
    async function generateNext() {
        const sc = curScene();
        const input = document.getElementById('tm-input');
        if (!sc) { toast('先新建一个场景吧'); openDrawer(); return; }
        if (generating) return;
        const userInput = input ? input.value.trim() : '';
        if (userInput) input.value = '';
        const inputEl = document.getElementById('tm-input');
        if (inputEl) { inputEl.style.height = 'auto'; document.getElementById('tm-send-btn').classList.remove('ready'); }

        if (userInput) {
            sc.paras = sc.paras || [];
            sc.paras.push({ id: uid(), role: 'user', text: userInput, ts: Date.now() });
        }
        generating = true;
        renderStory();

        const dir = DIRS.find(d => d.key === (SET().dir || 'auto'));
        let sys = sysPrompt(sc);
        if (dir && dir.key !== 'auto') sys += '\n本回倾向：' + dir.hint;
        try {
            const text = await callAI(sys, buildUserMsg(sc));
            const c = cfg();
            sc.paras.push({ id: uid(), role: 'ai', charId: charsOf(sc)[0] ? charsOf(sc)[0].id : '', text, ts: Date.now() });
            sc.updatedAt = Date.now();
            saveCfg(c);
            await maybeAutoSummary(sc);
        } catch (err) {
            toast(err.message === '请先在设置里配好 API' ? err.message : '生成失败：' + err.message);
        }
        generating = false;
        renderStory();
    }

    async function regenerateLast() {
        const sc = curScene();
        if (!sc || generating) return;
        const paras = sc.paras || [];
        // 找最后一条 ai 段落
        for (let i = paras.length - 1; i >= 0; i--) {
            if (paras[i].role === 'ai') { await regenerateAt(i); return; }
        }
        generateNext();
    }

    async function regenerateAt(i) {
        const sc = curScene(); if (!sc || generating) return;
        const c = cfg();
        generating = true; renderStory();
        const paras = sc.paras;
        const old = paras[i];
        const context = paras.slice(Math.max(0, i - 5), i).map(p => (p.role === 'user' ? '[用户行动] ' : '[上一回] ') + p.text).join('\n\n');
        try {
            const text = await callAI(sysPrompt(sc), (context ? context + '\n\n' : '') + '[重写要求] 请重写接下来的一回，换一个写法，保持剧情连贯。');
            paras[i] = Object.assign({}, old, { text, ts: Date.now() });
            saveCfg(c);
        } catch (err) { toast('生成失败：' + err.message); }
        generating = false; renderStory();
    }

    async function maybeAutoSummary(sc) {
        const s = SET();
        if (!s.autoSummaryOn) return;
        const every = parseInt(s.autoSummaryEvery) || 10;
        const aiCount = (sc.paras || []).filter(p => p.role === 'ai').length;
        if (aiCount % every !== 0) return;
        try {
            const recent = sc.paras.slice(-every).map(p => p.text).join('\n');
            const sum = await callAI('你是剧情总结助手，把下面的剧情压缩成 150 字以内的第三人称小结，直接输出。', recent);
            const c = cfg();
            c.memories = c.memories || [];
            c.memories.push({ id: uid(), sceneId: sc.id, text: sum, ts: Date.now() });
            saveCfg(c);
        } catch (e) { /* 静默 */ }
    }

    // ---------- 场景抽屉 ----------
    function openDrawer() { renderDrawer(); document.getElementById('tm-drawer').style.display = 'flex'; }
    function closeDrawer() { document.getElementById('tm-drawer').style.display = 'none'; }

    function renderDrawer() {
        const list = document.getElementById('tm-session-list');
        const items = scenesOf(mode);
        if (!items.length) {
            list.innerHTML = `<div class="tm-session-empty">这个模式还没有场景\n点下方「新建场景」开始</div>`;
            return;
        }
        list.innerHTML = items.map(s => {
            const n = (s.paras || []).filter(p => p.role === 'ai').length;
            const d = new Date(s.updatedAt || s.createdAt || Date.now());
            const meta = `${modeName(s.mode)} · ${n} 回 · ${d.getMonth() + 1}/${d.getDate()}`;
            return `<div class="tm-session-item${s.id === curSceneId ? ' active' : ''}" data-sid="${s.id}">
                <div class="tm-session-item-main">
                    <span class="tm-session-item-name">${esc(s.name)}</span>
                    <span class="tm-session-item-meta">${meta}</span>
                </div>
                <div class="tm-session-item-actions">
                    <button class="tm-session-action-btn" data-a="rename" title="重命名">${D.pen}</button>
                    <button class="tm-session-action-btn tm-session-delete-btn" data-a="del" title="删除">${D.trash}</button>
                </div>
            </div>`;
        }).join('');
        list.querySelectorAll('.tm-session-item').forEach(el => {
            el.addEventListener('click', e => {
                const a = e.target.closest('[data-a]');
                if (a) {
                    e.stopPropagation();
                    if (a.dataset.a === 'rename') renameScene(el.dataset.sid);
                    else deleteScene(el.dataset.sid);
                    return;
                }
                curSceneId = el.dataset.sid;
                closeDrawer();
                renderStory();
            });
        });
    }

    function modeName(m) { return { solo: '单人', multi: '多人', story: '剧情' }[m || 'solo'] || '单人'; }

    // ---------- 新建 / 重命名 / 删除 ----------
    function openCreateModal(defaultMode) {
        const chars = (typeof db !== 'undefined' && db.characters) ? db.characters.filter(c => !c.altOf) : [];
        const sel = new Set();
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">新建场景</div>
            <div class="tm-field-label">模式</div>
            <div class="tm-chip-row" data-k="mode">
                ${['solo', 'multi', 'story'].map(k => `<button class="tm-pick-chip${k === defaultMode ? ' active' : ''}" data-v="${k}">${modeName(k)}模式</button>`).join('')}
            </div>
            <div class="tm-field-label">选择角色（可多选）</div>
            <div class="tm-chip-row" data-k="chars">
                ${chars.map(c => `<button class="tm-pick-chip" data-v="${c.id}">${esc(c.name)}</button>`).join('') || '<span style="font-size:12px;color:#999">还没有角色，先去名册添加</span>'}
            </div>
            <div class="tm-field-label">场景名</div>
            <input class="tm-field-input" id="tm-new-name" placeholder="例如：周六的厨房" maxlength="16">
            <div class="tm-field-label">开场设定（可选）</div>
            <textarea class="tm-textarea" id="tm-new-open" placeholder="故事在哪里、发生什么…"></textarea>
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="cancel">取消</button>
                <button class="tm-btn primary" data-a="ok">创建</button>
            </div>
        </div>`;
        document.body.appendChild(m);
        m.querySelectorAll('.tm-chip-row').forEach(row => {
            row.addEventListener('click', e => {
                const b = e.target.closest('.tm-pick-chip'); if (!b) return;
                if (row.dataset.k === 'mode') { row.querySelectorAll('.tm-pick-chip').forEach(x => x.classList.remove('active')); b.classList.add('active'); }
                else {
                    const v = b.dataset.v;
                    if (sel.has(v)) { sel.delete(v); b.classList.remove('active'); }
                    else { sel.add(v); b.classList.add('active'); }
                }
            });
        });
        m.addEventListener('click', e => {
            const a = e.target.closest('[data-a]');
            if (a && a.dataset.a === 'cancel') { m.remove(); return; }
            if (a && a.dataset.a === 'ok') {
                const name = m.querySelector('#tm-new-name').value.trim() || '新的场景';
                const open = m.querySelector('#tm-new-open').value.trim();
                const mbtn = m.querySelector('[data-k="mode"] .tm-pick-chip.active');
                createScene({
                    name, mode: mbtn ? mbtn.dataset.v : defaultMode,
                    charIds: [...sel], opening: open
                });
                m.remove();
            }
            if (e.target === m) m.remove();
        });
    }

    function createScene(o) {
        const c = cfg();
        const sc = {
            id: uid(), name: o.name, mode: o.mode || 'solo',
            charIds: o.charIds || [], opening: o.opening || '',
            paras: [], createdAt: Date.now(), updatedAt: Date.now()
        };
        c.scenes = c.scenes || [];
        c.scenes.push(sc);
        saveCfg(c);
        mode = sc.mode;
        curSceneId = sc.id;
        closeDrawer();
        renderModeSeg(); renderStory();
        toast('场景已创建');
    }

    function renameScene(sid) {
        const c = cfg();
        const sc = c.scenes.find(s => s.id === sid); if (!sc) return;
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">重命名场景</div>
            <input class="tm-field-input" id="tm-ren-name" value="${esc(sc.name)}" maxlength="16">
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="cancel">取消</button>
                <button class="tm-btn primary" data-a="ok">确定</button>
            </div></div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="cancel"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                const v = m.querySelector('#tm-ren-name').value.trim();
                if (v) { sc.name = v; saveCfg(c); renderDrawer(); renderStory(); }
                m.remove();
            }
        });
    }

    function deleteScene(sid) {
        const c = cfg();
        const sc = c.scenes.find(s => s.id === sid); if (!sc) return;
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">删除场景</div>
            <p style="font-size:14px;text-align:center;color:#555;margin:6px 0 4px">确定删除「${esc(sc.name)}」？聊天记录一起删掉。</p>
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="cancel">取消</button>
                <button class="tm-btn danger" data-a="ok">删除</button>
            </div></div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="cancel"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                c.scenes = c.scenes.filter(s => s.id !== sid);
                c.memories = (c.memories || []).filter(mo => mo.sceneId !== sid);
                if (curSceneId === sid) ensureActive();
                saveCfg(c);
                closeDrawer(); renderStory();
                m.remove();
            }
        });
    }

    // ---------- 设置全屏 ----------
    function pill(id, label, key, cur) {
        return `<button class="tm-pill-btn${cur === id ? ' active' : ''}" data-set="${key}" data-v="${id}">${label}</button>`;
    }

    function openSettings() {
        const s = SET();
        const box = document.getElementById('tm-settings-fs');
        const favs = (cfg().scenes || []).flatMap(sc => (sc.paras || []).filter(p => p.fav).map(p => ({ sc, p })));
        box.innerHTML = `
        <div class="tm-settings-fs-header">
            <button class="tm-btn-icon" id="tm-set-back">${D.chevron}</button>
            <span class="tm-settings-fs-title">此時此刻 · 设置</span>
            <span style="width:30px"></span>
        </div>
        <div class="tm-settings-fs-content">
            <div class="tm-settings-section">
                <div class="tm-settings-label">叙事</div>
                <div class="tm-options-row" data-k="style">
                    ${['细腻描写', '平实白描', '诗意散文', '剧本体'].map(l => pill(l, l, 'style', s.style || '细腻描写')).join('')}
                    <span class="tm-pill-custom-wrap"><input class="tm-pill-custom-input" id="tm-style-custom" placeholder="自定义文风" value="${esc(!['细腻描写', '平实白描', '诗意散文', '剧本体'].includes(s.style) ? (s.style || '') : '')}"></span>
                </div>
                <div class="tm-field-label">人称</div>
                <div class="tm-options-row" data-k="person">
                    ${[['second', '第二人称'], ['third', '第三人称'], ['first', '第一人称']].map(([k, l]) => pill(k, l, 'person', s.person || 'third')).join('')}
                </div>
                <div class="tm-field-label">每回字数</div>
                <div class="tm-options-row" data-k="words">
                    ${[[300, '短 300'], [500, '中 500'], [800, '长 800'], [1200, '长 1200']].map(([k, l]) => pill(String(k), l, 'words', String(s.words || 600))).join('')}
                </div>
                <div class="tm-field-label">上下文深度</div>
                <div class="tm-ap-slider">
                    <span class="tm-ap-slider-label">回顾 ${s.ctxDepth || 12} 回</span>
                    <input type="range" min="2" max="24" step="1" value="${s.ctxDepth || 12}" id="tm-ctx-slider">
                </div>
                <div class="tm-field-label">正文字号</div>
                <div class="tm-ap-slider">
                    <span class="tm-ap-slider-label">字号 ${s.fontSize || 17}px</span>
                    <input type="range" min="14" max="24" step="1" value="${s.fontSize || 17}" id="tm-font-slider">
                </div>
            </div>
            <div class="tm-settings-section">
                <div class="tm-settings-label">聊天联动</div>
                <div class="tm-set-row">
                    <div class="tm-set-label">自动邀请<div class="tm-set-hint">聊天出现邀约时生成邀请函</div></div>
                    <label class="tm-switch"><input type="checkbox" id="tm-sw-invite" ${s.autoInvite !== false ? 'checked' : ''}><span class="slider"></span></label>
                </div>
                <div class="tm-set-row">
                    <div class="tm-set-label">惊喜上门<div class="tm-set-hint">聊天中随机触发敲门卡片</div></div>
                    <label class="tm-switch"><input type="checkbox" id="tm-sw-surprise" ${s.surprise !== false ? 'checked' : ''}><span class="slider"></span></label>
                </div>
                <div class="tm-set-row">
                    <div class="tm-set-label">线下生成线上内容<div class="tm-set-hint">线下剧情可产出聊天消息</div></div>
                    <label class="tm-switch"><input type="checkbox" id="tm-sw-online" ${s.onlineContent !== false ? 'checked' : ''}><span class="slider"></span></label>
                </div>
            </div>
            <div class="tm-settings-section">
                <div class="tm-settings-label">自动总结</div>
                <div class="tm-set-row">
                    <div class="tm-set-label">自动总结剧情</div>
                    <label class="tm-switch"><input type="checkbox" id="tm-sw-sum" ${s.autoSummaryOn ? 'checked' : ''}><span class="slider"></span></label>
                </div>
                <div class="tm-field-label">每多少回总结一次</div>
                <div class="tm-options-row" data-k="autoSummaryEvery">
                    ${[['5', '5 回'], ['10', '10 回'], ['20', '20 回']].map(([k, l]) => pill(k, l, 'autoSummaryEvery', String(s.autoSummaryEvery || 20))).join('')}
                </div>
            </div>
            <div class="tm-settings-section">
                <div class="tm-settings-label">划线收藏</div>
                ${favs.length ? `<div class="tm-options-row">${favs.map(f => `<button class="tm-pill-btn" data-fav="${f.sc.id}|${f.p.id}">「${esc(f.p.text.slice(0, 12))}…</button>`).join('')}</div>`
                    : '<div style="font-size:13px;color:#999">点击正文段落可收藏喜欢的句子</div>'}
            </div>
            <div class="tm-settings-section">
                <div class="tm-settings-label">危险操作</div>
                <div class="tm-options-row"><button class="tm-pill-btn" id="tm-clear-all" style="background:#fdecec;color:#c0392b">删除全部场景</button></div>
            </div>
        </div>`;
        box.style.display = 'flex';
        box.querySelector('#tm-set-back').addEventListener('click', () => { box.style.display = 'none'; renderStory(); });

        box.querySelectorAll('.tm-pill-btn[data-set]').forEach(b => {
            b.addEventListener('click', () => {
                const raw = b.dataset.v;
                const val = (b.dataset.set === 'words' || b.dataset.set === 'autoSummaryEvery') ? parseInt(raw) : raw;
                setS(b.dataset.set, val);
                b.parentElement.querySelectorAll('.tm-pill-btn').forEach(x => x.classList.remove('active'));
                b.classList.add('active');
                updateLenBadge(); renderStory();
            });
        });
        box.querySelectorAll('[data-fav]').forEach(b => {
            b.addEventListener('click', () => {
                const [sid, pid] = b.dataset.fav.split('|');
                const c = cfg(); const sc = c.scenes.find(x => x.id === sid);
                if (sc) { const p = sc.paras.find(x => x.id === pid); if (p) p.fav = false; saveCfg(c); }
                openSettings();
            });
        });
        box.querySelector('#tm-sw-invite').addEventListener('change', e => setS('autoInvite', e.target.checked));
        box.querySelector('#tm-sw-surprise').addEventListener('change', e => setS('surprise', e.target.checked));
        box.querySelector('#tm-sw-online').addEventListener('change', e => setS('onlineContent', e.target.checked));
        box.querySelector('#tm-sw-sum').addEventListener('change', e => setS('autoSummaryOn', e.target.checked));
        box.querySelector('#tm-ctx-slider').addEventListener('change', e => setS('ctxDepth', parseInt(e.target.value)));
        box.querySelector('#tm-font-slider').addEventListener('input', e => {
            setS('fontSize', parseInt(e.target.value));
            screenEl().style.setProperty('--tm-font-scale', (parseInt(e.target.value) / 14).toFixed(3));
            e.target.previousElementSibling.textContent = '字号 ' + e.target.value + 'px';
        });
        box.querySelector('#tm-style-custom').addEventListener('change', e => {
            const v = e.target.value.trim();
            setS('style', v || '细腻描写');
            box.querySelectorAll('.tm-pill-btn[data-set="style"]').forEach(x => x.classList.remove('active'));
        });
        box.querySelector('#tm-clear-all').addEventListener('click', () => {
            const m = document.createElement('div'); m.className = 'tm-modal';
            m.innerHTML = `<div class="tm-modal-sheet"><div class="tm-modal-title">删除全部场景？</div>
                <p style="font-size:14px;color:#555;text-align:center">所有线下剧情与记录都会清空。</p>
                <div class="tm-modal-actions"><button class="tm-btn plain" data-a="c">取消</button><button class="tm-btn danger" data-a="d">删除</button></div></div>`;
            document.body.appendChild(m);
            m.addEventListener('click', e => {
                if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
                if (e.target.closest('[data-a="d"]')) {
                    const c = cfg(); c.scenes = []; c.memories = []; saveCfg(c);
                    ensureActive(); box.style.display = 'none'; renderStory(); m.remove();
                }
            });
        });
        // 字号应用
        screenEl().style.setProperty('--tm-font-scale', ((s.fontSize || 17) / 14).toFixed(3));
    }

    // ---------- 收藏弹层 ----------
    function renderFavPop() { /* 预留：收藏在设置中查看 */ }

    // ---------- 聊天联动 ----------
    // 契约：extractMarkers → {invite, surprise, clean}
    //       ensureInviteForMessage(charId, message, text, kind) → invite 记录
    //       acceptInviteFromChat(inviteId) / ignoreInviteFromChat(inviteId)
    //       openSurprise(charId, text)
    function extractMarkers(text) {
        const out = { invite: null, surprise: null, clean: text || '' };
        if (!text) return out;
        let clean = text;
        const im = clean.match(/[【\[]?(?:线下邀请|邀约|线下邀约)[：:]\s*([^【】\[\n]+)[】\]]?/);
        if (im) { out.invite = im[1].trim(); clean = clean.replace(im[0], '').trim(); }
        const sm = clean.match(/[【\[]?(?:惊喜上门|突然上门|敲门)[：:]\s*([^【】\[\n]+)[】\]]?/);
        if (sm) { out.surprise = sm[1].trim(); clean = clean.replace(sm[0], '').trim(); }
        out.clean = clean;
        return out;
    }

    function getInvites(c) { c.invites = c.invites || []; return c.invites; }

    function ensureInviteForMessage(charId, message, text, kind) {
        const c = cfg();
        const list = getInvites(c);
        const key = message && message.id;
        let inv = list.find(x => (!key || x.msgId === key) && x.text === text && x.kind === kind);
        if (!inv) {
            inv = {
                id: uid(), msgId: key || null, charId: charId || '',
                text: text || '', kind: kind || 'invite',
                accepted: false, ignored: false, ts: Date.now()
            };
            list.push(inv);
            saveCfg(c);
        }
        return inv;
    }

    function buildSceneFromInvite(inv) {
        const nameChar = inv.charId ? getChar(inv.charId) : null;
        const sc = {
            id: uid(),
            name: `${nameChar ? charName(nameChar) : '线下'} · ${dateShort()}`,
            mode: 'solo', charIds: inv.charId ? [inv.charId] : [],
            opening: inv.text || '', paras: [],
            createdAt: Date.now(), updatedAt: Date.now()
        };
        const c = cfg();
        c.scenes = c.scenes || [];
        c.scenes.push(sc);
        saveCfg(c);
        return sc;
    }

    function acceptInviteFromChat(inviteId) {
        const c = cfg();
        const inv = getInvites(c).find(x => x.id === inviteId);
        if (!inv) return;
        inv.accepted = true;
        saveCfg(c);
        const sc = buildSceneFromInvite(inv);
        mode = 'solo';
        curSceneId = sc.id;
        open();
    }

    function ignoreInviteFromChat(inviteId) {
        const c = cfg();
        const inv = getInvites(c).find(x => x.id === inviteId);
        if (inv) { inv.ignored = true; saveCfg(c); }
    }

    function openSurprise(charId, text) {
        const inv = { charId, text: text || '惊喜上门' };
        const sc = buildSceneFromInvite(inv);
        mode = 'solo';
        curSceneId = sc.id;
        open();
    }

    // ---------- 开关 ----------
    function open() {
        renderShell();
        const sc0 = cfg().scenes;
        if (sc0 && sc0.length && !curSceneId) { ensureActive(); }
        screenEl().style.setProperty('--tm-font-scale', ((SET().fontSize || 17) / 14).toFixed(3));
        renderStory();
        if (typeof switchScreen === 'function') switchScreen('tmoment-screen');
    }

    function close() {
        if (typeof switchScreen === 'function') switchScreen('home-screen');
    }

    function openReader(sceneId) {
        if (sceneId) curSceneId = sceneId;
        open();
    }

    // ---------- toast ----------
    function toast(msg) {
        if (typeof showToast === 'function') { showToast(msg); return; }
        const t = document.createElement('div');
        t.textContent = msg;
        t.style.cssText = 'position:fixed;left:50%;top:12%;transform:translateX(-50%);background:#282828f2;color:#fff;font-size:13px;padding:10px 20px;border-radius:10px;z-index:99999;max-width:80vw;text-align:center;';
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 2200);
    }

    // ---------- 导出 ----------
    window.MieTmoment = {
        extractMarkers, ensureInviteForMessage, openSurprise, createScene, deleteScene, openReader, renameScene,
        toggleFav: pid => openParaMenu(pid, window.innerWidth / 2, window.innerHeight / 2),
        generateNext, regenerateLast, completeScene: openSettings, closeParaPop,
        open, close
    };
    window.MieTmomentUI = {
        acceptInviteFromChat, ignoreInviteFromChat
    };
})();
