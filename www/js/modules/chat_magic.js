/* 小小魔法（js/modules/chat_magic.js）
   聊天页底部功能集「游戏」→ 顶部抽屉（收纳游戏：先放「小小魔法」+ 若干空位）
   → 点魔法棒（SVG）→ 选一种魔法 → 确定 → 页面中间放大魔法棒施法动画
   → 聊天里冒出一张「魔法卡」+ 顶部胶囊「XX魔法 · 剩余 N 轮 [解除魔法]」
   → 角色每回复一次扣 1 轮，扣完自动失效；点「解除魔法」立刻失效。
   状态挂在会话对象上：chat.activeMagic = { spellId, remaining, total, startedAt }，随存档落盘。 */
(function () {
    'use strict';

    const CAST_HOLD = 1760;    // 施法动画主体时长（ms）
    const CAST_FADE = 340;     // 淡出时长（需与 chat_magic.css 里 .mg-cast 的 transition 对上）

    // ── 图标（全部 SVG，不用 emoji）──
    const WAND_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 9C16.12 9 15 7.88 15 6.5S16.12 4 17.5 4 20 5.12 20 6.5 18.88 9 17.5 9M14.43 8.15L2 20.59L3.41 22L15.85 9.57C15.25 9.24 14.76 8.75 14.43 8.15M13 5L13.63 3.63L15 3L13.63 2.37L13 1L12.38 2.37L11 3L12.38 3.63L13 5M21 5L21.63 3.63L23 3L21.63 2.37L21 1L20.38 2.37L19 3L20.38 3.63L21 5M21 9L20.38 10.37L19 11L20.38 11.63L21 13L21.63 11.63L23 11L21.63 10.37L21 9Z"/></svg>';
    const SWAP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.4 9.2h11.2M12.2 5.8l3.4 3.4-3.4 3.4"/><path d="M19.6 14.8H8.4M11.8 11.4 8.4 14.8l3.4 3.4"/></svg>';
    const FEATHER_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22,2C22,2 14.36,1.63 8.34,9.88C3.72,16.21 2,22 2,22L3.94,21C5.38,18.5 6.13,17.47 7.54,16C10.07,16.74 12.71,16.65 15,14C13,13.44 11.4,13.57 9.04,13.81C11.69,12 13.5,11.6 16,12L17,10C15.2,9.66 14,9.63 12.22,10.04C14.19,8.65 15.56,7.87 18,8L19.21,6.07C17.65,5.96 16.71,6.13 14.92,6.57C16.53,5.11 18,4.45 20.14,4.32C20.14,4.32 21.19,2.43 22,2Z"/></svg>';
    const CHEV_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.6 5 7.6 12 14.6 19"/></svg>';
    const CLOSE_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

    // ── 魔法表（以后要加新魔法，往这里加一条就行）──
    const SPELLS = [
        {
            id: 'fanhua',
            name: '反话魔法',
            desc: '只能说反话，真心藏在反话里',
            turns: 5,
            icon: SWAP_SVG,
            prompt: function (me, ta) {
                return '这一轮你说的每一句话都是反话：字面上说出来的意思，和你真正想表达的意思正好相反（比如心里很在意，嘴上却说“谁想理你”“才不想你”）。真心要藏在反话里，让' + me + '能从你的反话里读出你真实的在意和情绪。每一句都要反着说，不要直接说真心话，也不要自己点破“我在说反话”。';
            }
        },
        {
            id: 'gufeng',
            name: '古风魔法',
            desc: '说话变成雅致的古风腔调',
            turns: 5,
            icon: FEATHER_SVG,
            prompt: function (me, ta) {
                return '这一轮你说话变成雅致、讲究的古风腔调：用“在下”“姑娘/公子”“莫要”“方才”“何曾”这类措辞，语序和用词都文雅一点，可以带点书卷气和诗意；但意思仍要贴合你们的关系和当下情境，不要写成让人看不懂的纯文言。';
            }
        }
    ];

    function spellOf(id) {
        for (let i = 0; i < SPELLS.length; i++) if (SPELLS[i].id === id) return SPELLS[i];
        return null;
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function toast(t) {
        if (typeof showToast === 'function') { try { showToast(t); return; } catch (e) { /* ignore */ } }
    }

    function curChat() {
        try {
            if (typeof db === 'undefined' || !db || typeof currentChatId === 'undefined') return null;
            if (typeof currentChatType === 'undefined' || currentChatType !== 'private') return null;
            return (db.characters || []).find(function (c) { return c.id === currentChatId; }) || null;
        } catch (e) { return null; }
    }

    function charNameOf(chat) {
        if (!chat) return 'TA';
        return chat.remarkName || chat.realName || chat.name || 'TA';
    }

    function meNameOf(chat) {
        if (!chat) return '我';
        return chat.myName || '我';
    }

    /* ── 魔法卡 / 胶囊的 HTML ── */
    function cardInnerHtml(m) {
        m = m || {};
        const sp = spellOf(m.spellId);
        const ic = (sp && sp.icon) || WAND_SVG;
        return '<div class="mg-card-hd">' +
                '<span class="mg-card-badge">' + ic + '</span>' +
                '<span class="mg-card-hdtx"><b>魔法卡</b><i>你施加了魔法</i></span>' +
            '</div>' +
            '<div class="mg-card-name">' + esc(m.name || '') + '</div>' +
            '<div class="mg-card-desc">' + esc(m.desc || '') + '</div>' +
            '<div class="mg-card-sep"></div>' +
            '<div class="mg-card-turns">持续 ' + esc(m.turns || 0) + ' 轮</div>';
    }

    /* B 模式气泡：chat_render.js 的分支里调用 */
    function buildCard(message) {
        const el = document.createElement('div');
        el.className = 'mg-card';
        el.innerHTML = cardInnerHtml((message && message.magicCard) || {});
        return el;
    }

    function pillHtml(sp, n) {
        return '<span class="mg-pill-ic">' + sp.icon + '</span>' +
            '<span class="mg-pill-tx"><b>' + esc(sp.name) + '</b><i> · 剩余 ' + n + ' 轮</i></span>' +
            '<button type="button" class="mg-pill-x">解除魔法</button>';
    }

    /* ── 顶部胶囊：两个模式各一个节点（#mg-pill-b / #mg-pill-c），谁开着显示谁 ── */
    let lastPillSig = null;
    function refreshPill(force) {
        const pillB = document.getElementById('mg-pill-b');
        const pillC = document.getElementById('mg-pill-c');
        if (!pillB && !pillC) return;
        const chat = curChat();
        const am = chat && chat.activeMagic;
        const sp = am ? spellOf(am.spellId) : null;
        const rem = (am && Number(am.remaining)) || 0;
        const sig = (sp ? sp.id : '') + '|' + (sp ? rem : 0) + '|' + (pillB ? 'b' : '') + (pillC ? 'c' : '');
        if (!force && sig === lastPillSig) return;
        lastPillSig = sig;
        [pillB, pillC].forEach(function (el) {
            if (!el) return;
            if (sp) { el.innerHTML = pillHtml(sp, rem); el.style.display = 'flex'; }
            else { el.innerHTML = ''; el.style.display = 'none'; }
        });
    }

    /* ── 中间那行灰字提示（「XX」的效果已消失 / 已解除）── */
    let noticeTimer = null;
    function showNotice(text) {
        ensureUi();
        const el = document.getElementById('mg-notice');
        if (!el) return;
        el.innerHTML = '<span>' + esc(text) + '</span>';
        el.classList.add('on');
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(function () { el.classList.remove('on'); }, 2600);
    }

    /* ══════════════ 界面（抽屉 / 施法动画） ══════════════ */
    let ui = null;
    let view = 'games';       // 'games' 游戏列表 | 'magic' 小小魔法选魔法
    let pickedSpell = null;

    function ensureUi() {
        if (ui && document.body.contains(ui.drawer)) return ui;
        const root = document.createElement('div');
        root.id = 'mg-root';
        root.innerHTML =
            '<div class="mg-mask" id="mg-mask"></div>' +
            '<div class="mg-drawer" id="mg-drawer" role="dialog" aria-label="游戏">' +
                '<div class="mg-dhead">' +
                    '<button type="button" class="mg-dbtn" id="mg-dback" aria-label="返回">' + CHEV_L + '</button>' +
                    '<div class="mg-dtitle" id="mg-dtitle">游戏</div>' +
                    '<button type="button" class="mg-dbtn" id="mg-dclose" aria-label="关闭">' + CLOSE_X + '</button>' +
                '</div>' +
                '<div class="mg-dbody" id="mg-dbody"></div>' +
            '</div>' +
            '<div class="mg-cast" id="mg-cast" aria-hidden="true">' +
                '<div class="mg-cast-rings"><i></i><i></i><i></i></div>' +
                '<div class="mg-cast-wand">' + WAND_SVG + '</div>' +
                '<div class="mg-cast-sparks" id="mg-cast-sparks"></div>' +
                '<div class="mg-cast-name" id="mg-cast-name"></div>' +
                '<div class="mg-cast-sub" id="mg-cast-sub"></div>' +
            '</div>' +
            '<div class="mg-notice" id="mg-notice"></div>';
        document.body.appendChild(root);

        ui = {
            mask: root.querySelector('#mg-mask'),
            drawer: root.querySelector('#mg-drawer'),
            title: root.querySelector('#mg-dtitle'),
            body: root.querySelector('#mg-dbody'),
            back: root.querySelector('#mg-dback'),
            close: root.querySelector('#mg-dclose'),
            cast: root.querySelector('#mg-cast'),
            castSparks: root.querySelector('#mg-cast-sparks'),
            castName: root.querySelector('#mg-cast-name'),
            castSub: root.querySelector('#mg-cast-sub')
        };

        ui.mask.addEventListener('click', closeDrawer);
        ui.close.addEventListener('click', closeDrawer);
        ui.back.addEventListener('click', function () { renderView('games'); });
        ui.body.addEventListener('click', function (e) {
            const t = e.target && e.target.closest ? e.target : null;
            if (!t) return;
            const g = t.closest('.mg-game[data-game]');
            if (g) { onTapGame(g.dataset.game); return; }
            const sp = t.closest('.mg-spell[data-spell]');
            if (sp) {
                pickedSpell = sp.dataset.spell;
                ui.body.querySelectorAll('.mg-spell').forEach(function (x) { x.classList.toggle('on', x === sp); });
                const ok = ui.body.querySelector('#mg-ok');
                if (ok) ok.disabled = false;
                return;
            }
            if (t.closest('#mg-ok')) { onTapOk(); return; }
        });
        return ui;
    }

    function renderView(v) {
        ensureUi();
        view = v;
        ui.drawer.classList.toggle('mg-sub', v !== 'games');
        if (v === 'games') {
            ui.title.textContent = '游戏';
            ui.body.innerHTML =
                '<div class="mg-games">' +
                    '<button type="button" class="mg-game" data-game="magic">' +
                        '<span class="mg-game-ic">' + WAND_SVG + '</span>' +
                        '<span class="mg-game-nm">小小魔法</span>' +
                    '</button>' +
                    '<span class="mg-game-empty" aria-hidden="true"></span>'.repeat(7) +
                '</div>' +
                '<div class="mg-drawer-tip">空位先留着 · 更多游戏还在路上</div>';
        } else {
            const chat = curChat();
            const cur = chat && chat.activeMagic ? spellOf(chat.activeMagic.spellId) : null;
            ui.title.textContent = '小小魔法';
            let html = '<div class="mg-pick-hint">选一种魔法，对 <b>' + esc(charNameOf(chat)) + '</b> 用一下</div>';
            html += '<div class="mg-spells">' + SPELLS.map(function (sp) {
                return '<button type="button" class="mg-spell' + (pickedSpell === sp.id ? ' on' : '') + '" data-spell="' + esc(sp.id) + '">' +
                    '<span class="mg-spell-ic">' + sp.icon + '</span>' +
                    '<span class="mg-spell-tx"><span class="mg-spell-nm">' + esc(sp.name) + '</span>' +
                    '<span class="mg-spell-ds">' + esc(sp.desc) + '</span></span>' +
                    '<span class="mg-spell-rd"></span>' +
                '</button>';
            }).join('') + '</div>';
            const foot = cur
                ? '身上还有「' + esc(cur.name) + '」· 剩 ' + chat.activeMagic.remaining + ' 轮，再施会顶掉它'
                : '持续 ' + SPELLS[0].turns + ' 轮 · TA 每回复一次算一轮';
            html += '<div class="mg-pick-foot">' +
                '<span class="mg-pick-cur">' + foot + '</span>' +
                '<button type="button" class="mg-ok" id="mg-ok"' + (pickedSpell ? '' : ' disabled') + '>确定</button>' +
            '</div>';
            ui.body.innerHTML = html;
        }
    }

    function openGames() {
        ensureUi();
        pickedSpell = null;
        renderView('games');
        document.body.classList.add('mg-open');
        ui.mask.classList.add('on');
        ui.drawer.classList.add('on');
        ui.body.scrollTop = 0;
    }

    function closeDrawer() {
        if (!ui) return;
        document.body.classList.remove('mg-open');
        ui.mask.classList.remove('on');
        ui.drawer.classList.remove('on');
    }

    function onTapGame(game) {
        if (game !== 'magic') return;
        if (typeof currentChatType !== 'undefined' && currentChatType !== 'private') {
            toast('魔法只能在私聊里对角色用，去私聊试试');
            return;
        }
        if (!curChat()) { toast('先进入一个私聊再用魔法'); return; }
        pickedSpell = null;
        renderView('magic');
    }

    function onTapOk() {
        const sp = spellOf(pickedSpell);
        if (!sp) return;
        const chat = curChat();
        if (!chat) { toast('先进入一个私聊再用魔法'); return; }
        if (typeof isGenerating !== 'undefined' && isGenerating) {
            toast('TA 正在回复，等这句话说完再施法');
            return;
        }
        closeDrawer();
        setTimeout(function () { playCast(sp, chat, function () { applySpell(sp, chat); }); }, 140);
    }

    /* ── 施法动画：页面中间一根大魔法棒，挥一下 + 星屑炸开 ── */
    let castTimer1 = null, castTimer2 = null;
    function playCast(sp, chat, done) {
        ensureUi();
        clearTimeout(castTimer1); clearTimeout(castTimer2);
        // 星屑：随机角度 / 距离 / 大小 / 延迟
        const box = ui.castSparks;
        box.innerHTML = '';
        const N = 22;
        for (let i = 0; i < N; i++) {
            const s = document.createElement('i');
            const a = Math.round((360 / N) * i + (Math.random() * 16 - 8));
            const d = Math.round(118 + Math.random() * 132);
            s.style.setProperty('--a', a + 'deg');
            s.style.setProperty('--d', d + 'px');
            s.style.setProperty('--s', (0.5 + Math.random() * 1.15).toFixed(2));
            s.style.setProperty('--dl', (0.42 + Math.random() * 0.5).toFixed(2) + 's');
            box.appendChild(s);
        }
        ui.castName.textContent = sp.name;
        ui.castSub.textContent = '对 ' + charNameOf(chat) + ' 施法中…';
        ui.cast.classList.remove('on');
        void ui.cast.offsetWidth;      // 强制重排，让动画每次都从头放
        ui.cast.classList.add('on');
        castTimer1 = setTimeout(function () {
            ui.cast.classList.remove('on');
            castTimer2 = setTimeout(function () { if (typeof done === 'function') done(); }, CAST_FADE);
        }, CAST_HOLD);
    }

    /* ── 落魔法：存状态 + 发魔法卡消息 + 胶囊显示 ── */
    function applySpell(sp, chat) {
        if (!chat || !sp) return;
        const me = meNameOf(chat), ta = charNameOf(chat);
        const turns = sp.turns;
        chat.activeMagic = { spellId: sp.id, remaining: turns, total: turns, startedAt: Date.now() };

        const meta = { spellId: sp.id, name: sp.name, desc: sp.desc, turns: turns, by: me, to: ta };
        const text = '[' + me + '对' + ta + '施加了「' + sp.name + '」]';
        const msg = {
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            role: 'user',
            type: 'magic-card',
            content: text,
            parts: [{ type: 'text', text: text }],
            timestamp: Date.now(),
            isMagicCard: true,
            magicCard: meta
        };
        if (!chat.history) chat.history = [];
        chat.history.push(msg);
        if (typeof addMessageBubble === 'function') {
            try { addMessageBubble(msg, chat.id, 'private'); } catch (e) { console.warn('[小小魔法] 气泡渲染失败', e); }
        }
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* ignore */ } }
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
        refreshPill(true);
        // 让 TA 马上按魔法效果回一句（这一轮就算第 1 轮）
        if (typeof getAiReply === 'function' && !(typeof isGenerating !== 'undefined' && isGenerating)) {
            try { getAiReply(chat.id, 'private'); } catch (e) { console.warn('[小小魔法] 触发回复失败', e); }
        }
    }

    /* ── 点「解除魔法」：立即失效 ── */
    function cancelActive() {
        const chat = curChat();
        if (!chat || !chat.activeMagic) return;
        const sp = spellOf(chat.activeMagic.spellId);
        delete chat.activeMagic;
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        refreshPill(true);
        showNotice('「' + (sp ? sp.name : '魔法') + '」已解除');
    }

    /* ── 角色每回复一次（一轮）→ 扣 1 轮；扣完自动失效 ── */
    function onReply(chat, chatType) {
        if (chatType !== 'private' || !chat || !chat.activeMagic) return;
        const sp = spellOf(chat.activeMagic.spellId);
        const am = chat.activeMagic;
        am.remaining = Math.max(0, (Number(am.remaining) || 0) - 1);
        if (am.remaining <= 0) {
            delete chat.activeMagic;
            showNotice('「' + (sp ? sp.name : '魔法') + '」的效果已消失');
        }
        refreshPill(true);
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
    }

    /* ── 给 AI 的提示词：魔法生效时追加到 systemPrompt ── */
    function buildPromptSection(chat, chatType) {
        if (chatType !== 'private' || !chat || !chat.activeMagic) return '';
        const am = chat.activeMagic;
        const sp = spellOf(am.spellId);
        if (!sp) return '';
        const n = Math.max(1, Number(am.remaining) || 1);
        const me = meNameOf(chat), ta = charNameOf(chat);
        return '\n\n【魔法生效中 · 本轮必须遵守】\n' +
            me + '刚刚对' + ta + '施了一道「' + sp.name + '」魔法，接下来还有 ' + n + ' 轮回复会生效（包含你这一轮）。本轮回复必须完全按下面的效果来说：\n' +
            '- ' + sp.prompt(me, ta) + '\n' +
            '要求：整条回复（包括动作、神态描写）都要保持这个效果；不要提“魔法”“提示词”“系统设定”这类字眼，也不要解释规则，自然演出来就行。这个效果优先于你平时的说话习惯。';
    }

    /* ── 聊天记录里的魔法卡 → 文字版给 AI 看（utils.js filterHistoryForAI 调用） ── */
    function describeCardForAI(msg) {
        const m = (msg && msg.magicCard) || {};
        if (!m.name) return '';
        return '[' + (m.by || '我') + '对' + (m.to || 'TA') + '施加了「' + m.name + '」魔法：' + (m.desc || '') + '，持续 ' + (m.turns || 5) + ' 轮]';
    }

    /* ── 入口绑定：功能集「游戏」按钮（B 模式）+ 胶囊上的「解除魔法」 ── */
    document.addEventListener('click', function (e) {
        const t = e.target && e.target.closest ? e.target : null;
        if (!t) return;
        if (t.closest('#chat-game-btn')) {
            e.preventDefault();
            openGames();
            return;
        }
        if (t.closest('.mg-pill-x')) {
            e.preventDefault();
            cancelActive();
            return;
        }
    });

    // 定时轻量刷新：切会话 / 离开聊天页 / 存档恢复后胶囊都能跟上（没有变化就什么都不做）
    setInterval(refreshPill, 700);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { refreshPill(true); });
    else setTimeout(function () { refreshPill(true); }, 0);

    window.ChatMagic = {
        spells: SPELLS,
        openGames: openGames,
        closeDrawer: closeDrawer,
        buildCard: buildCard,
        cardInnerHtml: cardInnerHtml,
        describeCardForAI: describeCardForAI,
        buildPromptSection: buildPromptSection,
        onReply: onReply,
        cancelActive: cancelActive,
        refreshPill: refreshPill,
        showNotice: showNotice,
        /* 直接施法（不走抽屉 / 动画）：测试或以后别处复用 */
        castSpell: function (spellId, chat) {
            const sp = spellOf(spellId);
            chat = chat || curChat();
            if (!sp || !chat) return false;
            playCast(sp, chat, function () { applySpell(sp, chat); });
            return true;
        }
    };
})();