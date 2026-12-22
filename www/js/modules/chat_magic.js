/* 小小魔法（js/modules/chat_magic.js）
   聊天页底部功能集「魔法」→ 顶部抽屉（收纳玩法：小小魔法 + 若干空位）
   → 点小小魔法 → 选一种魔法 → 确定 → 页面中间播放该魔法专属的施法动画
   → 聊天里冒出一张「魔法卡」+ 顶部胶囊「XX魔法 · 剩余 N 轮 [解除魔法]」
   → 角色每回复一次扣 1 轮，扣完自动失效；点「解除魔法」立刻失效。
   状态挂在会话对象上：chat.activeMagic = { spellId, remaining, total, startedAt }，随存档落盘。 */
(function () {
    'use strict';

    const CAST_HOLD = 2450;    // 施法动画主体时长（ms）：先挥魔法棒，再出该魔法的专属特效
    const CAST_FADE = 340;     // 淡出时长（需与 chat_magic.css 里 .mg-cast 的 transition 对上）

    // ── 图标（全部 SVG，不用 emoji）──
    const WAND_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5,5.6L5,7L6.4,4.5L5,2L7.5,3.4L10,2L8.6,4.5L10,7L7.5,5.6M19.5,15.4L22,14L20.6,16.5L22,19L19.5,17.6L17,19L18.4,16.5L17,14L19.5,15.4M22,2L20.6,4.5L22,7L19.5,5.6L17,7L18.4,4.5L17,2L19.5,3.4L22,2M13.34,12.78L15.78,10.34L13.66,8.22L11.22,10.66L13.34,12.78M14.37,7.29L16.71,9.63C17.1,10 17.1,10.65 16.71,11.04L5.04,22.71C4.65,23.1 4,23.1 3.63,22.71L1.29,20.37C0.9,20 0.9,19.35 1.29,18.96L12.96,7.29C13.35,6.9 14,6.9 14.37,7.29Z"/></svg>';
    const SWAP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.4 9.2h11.2M12.2 5.8l3.4 3.4-3.4 3.4"/><path d="M19.6 14.8H8.4M11.8 11.4 8.4 14.8l3.4 3.4"/></svg>';
    const FEATHER_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22,2C22,2 14.36,1.63 8.34,9.88C3.72,16.21 2,22 2,22L3.94,21C5.38,18.5 6.13,17.47 7.54,16C10.07,16.74 12.71,16.65 15,14C13,13.44 11.4,13.57 9.04,13.81C11.69,12 13.5,11.6 16,12L17,10C15.2,9.66 14,9.63 12.22,10.04C14.19,8.65 15.56,7.87 18,8L19.21,6.07C17.65,5.96 16.71,6.13 14.92,6.57C16.53,5.11 18,4.45 20.14,4.32C20.14,4.32 21.19,2.43 22,2Z"/></svg>';
    const WINE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15.5,21.27L14.66,21.18C13.9,21.11 13.25,20.6 13,19.87C12.47,17.91 12.47,15.83 13,13.87C15.32,13.4 17,11.37 17,9C17,7 15,2 15,2H9C9,2 7,7 7,9C7,11.38 8.67,13.42 11,13.9C11.53,15.86 11.53,17.94 11,19.9C10.76,20.62 10.12,21.13 9.37,21.21L8.5,21.3C8.5,21.3 8,21.28 8,22H16C16,21.28 15.5,21.27 15.5,21.27M9.44,7L10.44,4H13.56L14.56,7H9.44Z"/></svg>';
    const BABY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14.5,9.25A1.25,1.25 0 0,1 15.75,10.5A1.25,1.25 0 0,1 14.5,11.75A1.25,1.25 0 0,1 13.25,10.5A1.25,1.25 0 0,1 14.5,9.25M9.5,9.25A1.25,1.25 0 0,1 10.75,10.5A1.25,1.25 0 0,1 9.5,11.75A1.25,1.25 0 0,1 8.25,10.5A1.25,1.25 0 0,1 9.5,9.25M7.5,14H16.5C15.74,15.77 14,17 12,17C10,17 8.26,15.77 7.5,14M1,12C1,10.19 2.2,8.66 3.86,8.17C5.29,5.11 8.4,3 12,3C15.6,3 18.71,5.11 20.15,8.17C21.8,8.66 23,10.19 23,12C23,13.81 21.8,15.34 20.15,15.83C18.71,18.89 15.6,21 12,21C8.4,21 5.29,18.89 3.86,15.83C2.2,15.34 1,13.81 1,12M12,5C8.82,5 6.14,7.12 5.28,10H5A2,2 0 0,0 3,12A2,2 0 0,0 5,14H5.28C6.14,16.88 8.82,19 12,19C15.18,19 17.86,16.88 18.72,14H19A2,2 0 0,0 21,12A2,2 0 0,0 19,10H18.72C17.86,7.12 15.18,5 12,5Z"/></svg>';
    const HEADQ_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 3C16.88 3 20 6.14 20 10C20 12.8 18.37 15.19 16 16.31V21H9V18H8C6.89 18 6 17.11 6 16V13H4.5C4.08 13 3.84 12.5 4.08 12.19L6 9.66C6.19 5.95 9.23 3 13 3M10.32 7.39H12.25C12.26 7.09 12.35 6.86 12.53 6.7C12.71 6.55 12.93 6.47 13.19 6.47C13.5 6.47 13.76 6.57 13.94 6.75C14.12 6.94 14.2 7.2 14.2 7.5C14.2 7.82 14.13 8.09 13.97 8.32C13.83 8.55 13.62 8.75 13.36 8.91C12.85 9.25 12.5 9.55 12.31 9.82C12.11 10.08 12 10.5 12 11H14C14 10.69 14.04 10.44 14.13 10.26C14.22 10.07 14.39 9.9 14.64 9.74C15.09 9.5 15.46 9.21 15.75 8.81C16.04 8.41 16.19 8 16.19 7.5C16.19 6.74 15.92 6.13 15.38 5.68C14.85 5.23 14.12 5 13.19 5C12.32 5 11.62 5.2 11.08 5.59C10.56 6 10.3 6.57 10.31 7.36L10.32 7.39M12 14H14V12H12V14M13 1C8.41 1 4.61 4.42 4.06 8.9L2.5 11L2.47 11L2.45 11.03C1.9 11.79 1.83 12.79 2.26 13.62C2.62 14.31 3.26 14.79 4 14.94V16C4 17.85 5.28 19.42 7 19.87V23H18V17.5C20.5 15.83 22 13.06 22 10C22 5.03 17.96 1 13 1Z"/></svg>';
    const STAR4_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12,1L9,9L1,12L9,15L12,23L15,15L23,12L15,9L12,1Z"/></svg>';
    const CHEV_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.6 5 7.6 12 14.6 19"/></svg>';
    const CLOSE_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

    // ── 魔法表（以后要加新魔法，往这里加一条就行；id 同时是施法动画 / 魔法卡主题的 class 后缀）──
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
        },
        {
            id: 'zuijiu',
            name: '喝醉魔法',
            desc: '喝得醉醺醺，心里话藏不住',
            turns: 5,
            icon: WINE_SVG,
            prompt: function (me, ta) {
                return '这一轮你喝醉了：是真的喝多了那种醉醺醺的状态——脑子晕乎乎的、反应慢半拍，情绪被放大，平时憋在心里的话、藏着的小心思、不好意思承认的在意和喜欢，这会儿全忍不住说出来。你会说心里话、掏心窝子，也会撒娇耍赖、黏人，或者突然委屈、突然傻笑，想到什么就说什么。语气就是醉后那种松松散散、直白又上头的感觉，不用刻意装大舌头或口齿不清。不要解释自己在演喝醉，自然像个喝多了的人。';
            }
        },
        {
            id: 'shiyi',
            name: '失忆魔法',
            desc: '忘了和你的过往，像陌生人一样重新认识',
            turns: 5,
            icon: HEADQ_SVG,
            prompt: function (me, ta) {
                return '这一轮你失去了和' + me + '有关的所有记忆：不记得' + me + '是谁、你们是什么关系、一起经历过什么。你说话客气、疏离又带着困惑，会问“请问你是哪位”“我们认识吗”，但对' + me + '又莫名有一点说不清的熟悉感和好感。不要假装记得，也不要提“魔法”“失忆设定”这些字眼。';
            }
        },
        {
            id: 'bianda',
            name: '变小魔法',
            desc: '变成小时候的自己，说话想事都像小孩',
            turns: 5,
            icon: BABY_SVG,
            prompt: function (me, ta) {
                return '这一轮你变成了小时候的自己——不是身体缩小，而是变回了小时候的' + ta + '：你的想法、说话方式、情绪反应全回到童年，用小孩子的话和口吻说话（句子短、用词简单、直来直去），会好奇、会较真、会闹小脾气，也会因为一点小事开心得不得了；对' + me + '的认识和态度也都是小孩子视角下的，还不太懂大人那些复杂的关系和心事。不要提“魔法”，也不要解释自己变回了小时候，自然就是小时候的你在说话。';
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

    /* ── 魔法卡（卡牌样式）：主题颜色跟着 spellId（.mg-card--<spellId>）── */
    function cardInnerHtml(m) {
        m = m || {};
        const sp = spellOf(m.spellId);
        const ic = (sp && sp.icon) || WAND_SVG;
        return '<div class="mg-card-in">' +
                '<span class="mg-card-orn mg-card-orn-tl">' + STAR4_SVG + '</span>' +
                '<span class="mg-card-orn mg-card-orn-br">' + STAR4_SVG + '</span>' +
                '<span class="mg-card-pip mg-card-pip-tl">' + ic + '</span>' +
                '<span class="mg-card-pip mg-card-pip-br">' + ic + '</span>' +
                '<span class="mg-card-emblem"><span class="mg-card-badge">' + ic + '</span></span>' +
            '</div>';
    }

    /* B 模式气泡：chat_render.js 的分支里调用 */
    function buildCard(message) {
        const el = document.createElement('div');
        const m = (message && message.magicCard) || {};
        el.className = 'mg-card mg-card--' + String(m.spellId || 'none');
        el.innerHTML = cardInnerHtml(m);
        return el;
    }

    function popHtml(sp, n) {
        return '<div class="mg-pop-hd"><span class="mg-pop-ic">' + sp.icon + '</span><b>' + esc(sp.name) + '</b></div>' +
            '<div class="mg-pop-rem"><span>剩余</span><b>' + n + '</b><span>轮</span></div>' +
            '<button type="button" class="mg-pop-x">解除魔法</button>';
    }

    /* ── 漂浮魔法棒按钮（#mg-fab）+ 点开的小面板（剩余 N 轮 / 解除魔法）── */
    let lastPillSig = null;
    function refreshPill(force) {
        ensureUi();
        if (!ui) return;
        const chat = curChat();
        const am = chat && chat.activeMagic;
        const sp = am ? spellOf(am.spellId) : null;
        const rem = (am && Number(am.remaining)) || 0;
        const sig = (sp ? sp.id : '') + '|' + (sp ? rem : 0);
        if (!force && sig === lastPillSig) return;
        lastPillSig = sig;
        // 旧胶囊节点（B/C 模板里还留着）不再使用
        ['mg-pill-b', 'mg-pill-c'].forEach(function (id) {
            const el = document.getElementById(id);
            if (el) { el.innerHTML = ''; el.style.display = 'none'; }
        });
        if (sp) {
            ui.fab.style.display = 'flex';
            ui.pop.innerHTML = popHtml(sp, rem);
        } else {
            ui.fab.style.display = 'none';
            ui.fab.classList.remove('on');
            ui.pop.classList.remove('on');
            ui.pop.innerHTML = '';
        }
    }

    function togglePop(open) {
        if (!ui || ui.fab.style.display === 'none') return;
        const on = open === undefined ? !ui.pop.classList.contains('on') : !!open;
        ui.pop.classList.toggle('on', on);
        ui.fab.classList.toggle('on', on);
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
    let view = 'games';       // 'games' 玩法列表 | 'magic' 小小魔法选魔法
    let pickedSpell = null;

    function ensureUi() {
        if (ui && document.body.contains(ui.drawer)) return ui;
        const root = document.createElement('div');
        root.id = 'mg-root';
        root.innerHTML =
            '<div class="mg-mask" id="mg-mask"></div>' +
            '<div class="mg-drawer" id="mg-drawer" role="dialog" aria-label="魔法">' +
                '<div class="mg-dhead">' +
                    '<button type="button" class="mg-dbtn" id="mg-dback" aria-label="返回">' + CHEV_L + '</button>' +
                    '<div class="mg-dtitle" id="mg-dtitle">魔法</div>' +
                    '<button type="button" class="mg-dbtn" id="mg-dclose" aria-label="关闭">' + CLOSE_X + '</button>' +
                '</div>' +
                '<div class="mg-dbody" id="mg-dbody"></div>' +
            '</div>' +
            '<div class="mg-cast" id="mg-cast" aria-hidden="true">' +
                '<div class="mg-cast-rings"><i></i><i></i><i></i></div>' +
                '<div class="mg-cast-wand" id="mg-cast-wand">' + WAND_SVG + '</div>' +
                '<div class="mg-cast-sparks" id="mg-cast-sparks"></div>' +
                '<div class="mg-cast-name" id="mg-cast-name"></div>' +
                '<div class="mg-cast-sub" id="mg-cast-sub"></div>' +
            '</div>' +
            '<div class="mg-notice" id="mg-notice"></div>' +
            '<button type="button" class="mg-fab" id="mg-fab" aria-label="魔法"></button>' +
            '<div class="mg-pop" id="mg-pop"></div>';
        document.body.appendChild(root);

        ui = {
            mask: root.querySelector('#mg-mask'),
            drawer: root.querySelector('#mg-drawer'),
            title: root.querySelector('#mg-dtitle'),
            body: root.querySelector('#mg-dbody'),
            back: root.querySelector('#mg-dback'),
            close: root.querySelector('#mg-dclose'),
            cast: root.querySelector('#mg-cast'),
            castWand: root.querySelector('#mg-cast-wand'),
            castSparks: root.querySelector('#mg-cast-sparks'),
            castName: root.querySelector('#mg-cast-name'),
            castSub: root.querySelector('#mg-cast-sub'),
            fab: root.querySelector('#mg-fab'),
            pop: root.querySelector('#mg-pop')
        };
        ui.fab.innerHTML = WAND_SVG;

        ui.mask.addEventListener('click', closeDrawer);
        ui.close.addEventListener('click', closeDrawer);
        ui.back.addEventListener('click', function () { renderView('games'); });
        ui.body.addEventListener('click', function (e) {
            const t = e.target && e.target.closest ? e.target : null;
            if (!t) return;
            const g = t.closest('.mg-game[data-game]');
            if (g) { onTapGame(g.dataset.game); return; }
            const sp = t.closest('.mg-spell[data-spell]');
            if (sp) { onTapSpell(sp.dataset.spell); return; }
        });
        return ui;
    }

    function renderView(v) {
        ensureUi();
        view = v;
        ui.drawer.classList.toggle('mg-sub', v !== 'games');
        if (v === 'games') {
            ui.title.textContent = '魔法';
            ui.body.innerHTML =
                '<div class="mg-games">' +
                    '<button type="button" class="mg-game" data-game="magic">' +
                        '<span class="mg-game-ic">' + WAND_SVG + '</span>' +
                        '<span class="mg-game-nm">小小魔法</span>' +
                    '</button>' +
                    '<span class="mg-game-empty" aria-hidden="true"></span>'.repeat(7) +
                '</div>';
        } else {
            ui.title.textContent = '小小魔法';
            ui.body.innerHTML = '<div class="mg-spells">' + SPELLS.map(function (sp) {
                return '<button type="button" class="mg-spell" data-spell="' + esc(sp.id) + '">' +
                    '<span class="mg-spell-ic">' + sp.icon + '</span>' +
                    '<span class="mg-spell-nm">' + esc(sp.name) + '</span>' +
                '</button>';
            }).join('') + '</div>';
        }
    }

    function openGames() {
        ensureUi();
        togglePop(false);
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

    function onTapSpell(spellId) {
        const sp = spellOf(spellId);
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

    /* ── 施法动画：每个魔法有自己的主题色 / 中间大图标 / 粒子特效（见 chat_magic.css 的 .sp-<id>）── */
    let castTimer1 = null, castTimer2 = null;
    function playCast(sp, chat, done) {
        ensureUi();
        clearTimeout(castTimer1); clearTimeout(castTimer2);
        const rnd = function (a, b) { return a + Math.random() * (b - a); };
        const box = ui.castSparks;
        box.innerHTML = '';
        box.className = 'mg-cast-sparks m-' + sp.id;

        if (sp.id === 'fanhua') {            // 反话：左右对喷的横向星屑
            for (let i = 0; i < 22; i++) {
                const s = document.createElement('i');
                const dir = (i % 2 === 0) ? 0 : 180;
                s.style.setProperty('--a', (dir + rnd(-13, 13)).toFixed(1) + 'deg');
                s.style.setProperty('--d', Math.round(rnd(150, 300)) + 'px');
                s.style.setProperty('--s', rnd(0.5, 1.3).toFixed(2));
                s.style.setProperty('--dl', rnd(0.05, 0.4).toFixed(2) + 's');
                box.appendChild(s);
            }
        } else if (sp.id === 'gufeng') {     // 古风：花瓣从上往下飘落
            for (let i = 0; i < 20; i++) {
                const s = document.createElement('i');
                s.style.setProperty('--x', Math.round(rnd(-130, 130)) + 'px');
                s.style.setProperty('--sw', Math.round(rnd(-90, 90)) + 'px');
                s.style.setProperty('--s', rnd(0.55, 1.15).toFixed(2));
                s.style.setProperty('--r', Math.round(rnd(-50, 50)) + 'deg');
                s.style.setProperty('--dl', rnd(0.05, 0.35).toFixed(2) + 's');
                box.appendChild(s);
            }
        } else if (sp.id === 'zuijiu') {     // 喝醉：酒泡往上冒
            for (let i = 0; i < 18; i++) {
                const s = document.createElement('i');
                s.style.setProperty('--x', Math.round(rnd(-110, 110)) + 'px');
                s.style.setProperty('--sw', Math.round(rnd(-40, 40)) + 'px');
                s.style.setProperty('--d', Math.round(rnd(160, 270)) + 'px');
                s.style.setProperty('--s', rnd(0.6, 1.7).toFixed(2));
                s.style.setProperty('--dl', rnd(0.05, 0.35).toFixed(2) + 's');
                box.appendChild(s);
            }
        } else if (sp.id === 'shiyi') {      // 失忆：旋涡打转的冷色碎光
            for (let i = 0; i < 20; i++) {
                const s = document.createElement('i');
                s.style.setProperty('--a', Math.round((360 / 20) * i + rnd(-6, 6)) + 'deg');
                s.style.setProperty('--d', Math.round(rnd(115, 195)) + 'px');
                s.style.setProperty('--s', rnd(0.5, 1.0).toFixed(2));
                s.style.setProperty('--dl', rnd(0.05, 0.3).toFixed(2) + 's');
                box.appendChild(s);
            }
        } else if (sp.id === 'bianda') {     // 变小：星点向中心收拢
            for (let i = 0; i < 20; i++) {
                const s = document.createElement('i');
                s.style.setProperty('--a', Math.round((360 / 20) * i + rnd(-7, 7)) + 'deg');
                s.style.setProperty('--d', Math.round(rnd(170, 285)) + 'px');
                s.style.setProperty('--s', rnd(0.6, 1.25).toFixed(2));
                s.style.setProperty('--dl', rnd(0.05, 0.3).toFixed(2) + 's');
                box.appendChild(s);
            }
        } else {                             // 兜底：四周炸开
            for (let i = 0; i < 22; i++) {
                const s = document.createElement('i');
                s.style.setProperty('--a', Math.round((360 / 22) * i + rnd(-8, 8)) + 'deg');
                s.style.setProperty('--d', Math.round(rnd(118, 250)) + 'px');
                s.style.setProperty('--s', rnd(0.5, 1.15).toFixed(2));
                s.style.setProperty('--dl', rnd(0.05, 0.4).toFixed(2) + 's');
                box.appendChild(s);
            }
        }

        ui.castWand.innerHTML = sp.icon || WAND_SVG;
        ui.castName.textContent = sp.name;
        ui.castSub.textContent = '对 ' + charNameOf(chat) + ' 施法中…';
        ui.cast.className = 'mg-cast sp-' + sp.id;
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

    /* ── 入口绑定：功能集「魔法」按钮（B 模式）+ 胶囊上的「解除魔法」 ── */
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
        if (t.closest('#mg-fab')) {
            e.preventDefault();
            togglePop();
            return;
        }
        if (t.closest('.mg-pop-x')) {
            e.preventDefault();
            cancelActive();
            return;
        }
        if (!t.closest('#mg-pop')) togglePop(false);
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
        /* 直接施法：测试或以后别处复用 */
        castSpell: function (spellId, chat) {
            const sp = spellOf(spellId);
            chat = chat || curChat();
            if (!sp || !chat) return false;
            playCast(sp, chat, function () { applySpell(sp, chat); });
            return true;
        }
    };
})();