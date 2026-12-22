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
    const WAND_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 9C16.12 9 15 7.88 15 6.5S16.12 4 17.5 4 20 5.12 20 6.5 18.88 9 17.5 9M14.43 8.15L2 20.59L3.41 22L15.85 9.57C15.25 9.24 14.76 8.75 14.43 8.15M13 5L13.63 3.63L15 3L13.63 2.37L13 1L12.38 2.37L11 3L12.38 3.63L13 5M21 5L21.63 3.63L23 3L21.63 2.37L21 1L20.38 2.37L19 3L20.38 3.63L21 5M21 9L20.38 10.37L19 11L20.38 11.63L21 13L21.63 11.63L23 11L21.63 10.37L21 9Z"/></svg>';
    const SWAP_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1C16.69 1 20.5 5.93 20.5 12C20.5 18.08 16.69 23 12 23C7.31 23 3.5 18.08 3.5 12C3.5 5.93 7.31 1 12 1M12 3C8.41 3 5.5 7.03 5.5 12C5.5 16.97 8.41 21 12 21C15.59 21 18.5 16.97 18.5 12C18.5 7.03 15.59 3 12 3M8.29 10.28L11.53 7.03L12.59 8.09L9.35 11.34L8.29 10.28M8.7 14.61L14.36 8.95L15.42 10L9.76 15.67L8.7 14.61Z"/></svg>';
    const FEATHER_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12,11A1,1 0 0,0 11,12A1,1 0 0,0 12,13A1,1 0 0,0 13,12A1,1 0 0,0 12,11M12.5,2C17,2 17.11,5.57 14.75,6.75C13.76,7.24 13.32,8.29 13.13,9.22C13.61,9.42 14.03,9.73 14.35,10.13C18.05,8.13 22.03,8.92 22.03,12.5C22.03,17 18.46,17.1 17.28,14.73C16.78,13.74 15.72,13.3 14.79,13.11C14.59,13.59 14.28,14 13.88,14.34C15.87,18.03 15.08,22 11.5,22C7,22 6.91,18.42 9.27,17.24C10.25,16.75 10.69,15.71 10.89,14.79C10.4,14.59 9.97,14.27 9.65,13.87C5.96,15.85 2,15.07 2,11.5C2,7 5.56,6.89 6.74,9.26C7.24,10.25 8.29,10.68 9.22,10.87C9.41,10.39 9.73,9.97 10.14,9.65C8.15,5.96 8.94,2 12.5,2Z"/></svg>';
    const WINE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.5 3C7.56 3 5.85 4.24 5.23 6.08C3.36 6.44 2 8.09 2 10C2 12.21 3.79 14 6 14V22H17V20H20C20.55 20 21 19.55 21 19V11C21 10.45 20.55 10 20 10H18V8C18 5.79 16.21 4 14 4H12.32C11.5 3.35 10.53 3 9.5 3M9.5 5C10.29 5 11.03 5.37 11.5 6H14C15.11 6 16 6.9 16 8H12C10 8 9.32 9.13 8.5 10.63C7.68 12.13 6 12 6 12C4.89 12 4 11.11 4 10C4 8.9 4.89 8 6 8H7V7.5C7 6.12 8.12 5 9.5 5M17 12H19V18H17Z"/></svg>';
    const BABY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12,2A3,3 0 0,1 15,5A3,3 0 0,1 12,8A3,3 0 0,1 9,5A3,3 0 0,1 12,2M11,22H8V16H6V9H18V16H16V22H13V18H11V22Z"/></svg>';
    const HEADQ_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.33,12.91C21.42,14.46 20.71,15.95 19.44,16.86L20.21,18.35C20.44,18.8 20.47,19.33 20.27,19.8C20.08,20.27 19.69,20.64 19.21,20.8L18.42,21.05C18.25,21.11 18.06,21.14 17.88,21.14C17.37,21.14 16.89,20.91 16.56,20.5L14.44,18C13.55,17.85 12.71,17.47 12,16.9C11.5,17.05 11,17.13 10.5,17.13C9.62,17.13 8.74,16.86 8,16.34C7.47,16.5 6.93,16.57 6.38,16.56C5.59,16.57 4.81,16.41 4.08,16.11C2.65,15.47 1.7,14.07 1.65,12.5C1.57,11.78 1.69,11.05 2,10.39C1.71,9.64 1.68,8.82 1.93,8.06C2.3,7.11 3,6.32 3.87,5.82C4.45,4.13 6.08,3 7.87,3.12C9.47,1.62 11.92,1.46 13.7,2.75C14.12,2.64 14.56,2.58 15,2.58C16.36,2.55 17.65,3.15 18.5,4.22C20.54,4.75 22,6.57 22.08,8.69C22.13,9.8 21.83,10.89 21.22,11.82C21.29,12.18 21.33,12.54 21.33,12.91Z"/></svg>';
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

    /* ── 魔法消息：不是卡片，就是该魔法对应颜色的魔法棒（图标），没有任何文字 ── */
    function cardInnerHtml(m) {
        m = m || {};
        const sp = spellOf(m.spellId);
        const ic = (sp && sp.icon) || WAND_SVG;
        return '<span class="mg-mgc-ic">' + ic + '</span>';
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
        // 清理可能残留的旧实例，避免页面上同时存在多个魔法层
        document.querySelectorAll('#mg-root').forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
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
                '<div class="mg-cast-icon" id="mg-cast-icon"></div>' +
                '<div class="mg-cast-sparks" id="mg-cast-sparks"></div>' +
                '<div class="mg-cast-name" id="mg-cast-name"></div>' +
                '<div class="mg-cast-sub" id="mg-cast-sub"></div>' +
            '</div>' +
            '<div class="mg-notice" id="mg-notice"></div>' +
            '<button type="button" class="mg-fab" id="mg-fab" aria-label="魔法"></button>' +
            '<div class="mg-pop" id="mg-pop"></div>' +
            '<div class="mg-pick" id="mg-pick" aria-hidden="true">' +
                '<div class="mg-pick-orbs" id="mg-pick-orbs"></div>' +
                '<div class="mg-pick-wand" id="mg-pick-wand">' + WAND_SVG + '</div>' +
                '<button type="button" class="mg-pick-x" id="mg-pick-x" aria-label="关闭">' + CLOSE_X + '</button>' +
            '</div>';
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
            castIcon: root.querySelector('#mg-cast-icon'),
            castSparks: root.querySelector('#mg-cast-sparks'),
            castName: root.querySelector('#mg-cast-name'),
            castSub: root.querySelector('#mg-cast-sub'),
            fab: root.querySelector('#mg-fab'),
            pop: root.querySelector('#mg-pop'),
            pick: root.querySelector('#mg-pick'),
            orbs: root.querySelector('#mg-pick-orbs'),
            pickWand: root.querySelector('#mg-pick-wand'),
            pickX: root.querySelector('#mg-pick-x')
        };
        ui.fab.innerHTML = WAND_SVG;
        bindPicker(ui);
        // 键盘 / 程序点击兜底 + 选魔法层关闭
        ui.orbs.addEventListener('click', function (e) {
            const o = e.target && e.target.closest ? e.target.closest('.mg-orb') : null;
            if (o && (!e.detail || e.detail === 0)) onTapSpell(o.dataset.spell);
        });
        ui.pickX.addEventListener('click', function (e) { e.preventDefault(); closePicker(); });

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

    /* ── 选魔法 = 施法界面：背景模糊，几个会动的魔法光点，手指在屏幕上滑动就有一根魔法棒跟着，点到光点就施法 ── */
    const ORB_POS = [[26, 24], [73, 22], [50, 47], [24, 68], [75, 68]];
    function bindPicker(u) {
        // 绑定在 document 捕获阶段，且每次按当前 DOM 取节点（防止界面重建后引用过期）
        if (bindPicker._bound) return;
        bindPicker._bound = true;
        let down = false, lastTrail = 0;
        function livePick() { return document.getElementById('mg-pick'); }
        function liveOrbs() { return document.getElementById('mg-pick-orbs'); }
        function liveWand() { return document.getElementById('mg-pick-wand'); }
        function pickOpen() { const p = livePick(); return !!(p && p.classList.contains('on')); }
        function moveWand(x, y) { const w = liveWand(); if (w) { w.style.left = x + 'px'; w.style.top = y + 'px'; } }
        function orbAt(x, y) {
            // 用光点的位置做判定（不受页面上其它浮层遮挡影响）
            const ob = liveOrbs(); if (!ob) return null;
            const els = ob.querySelectorAll('.mg-orb');
            for (let i = els.length - 1; i >= 0; i--) {
                const r = els[i].getBoundingClientRect();
                const pad = 10;
                if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return els[i];
            }
            return null;
        }
        function markHot(orb) {
            const ob = liveOrbs(); if (!ob) return;
            ob.querySelectorAll('.mg-orb').forEach(function (o) { o.classList.toggle('hot', o === orb); });
        }
        function trail(x, y) {
            const now = Date.now();
            if (now - lastTrail < 55) return;
            lastTrail = now;
            const p = livePick(); if (!p) return;
            const s = document.createElement('i');
            s.className = 'mg-pick-trail';
            s.style.left = x + 'px';
            s.style.top = y + 'px';
            p.appendChild(s);
            setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 640);
        }
        document.addEventListener('pointerdown', function (e) {
            if (!pickOpen()) return;
            if (e.target && e.target.closest && e.target.closest('#mg-pick-x')) return;
            down = true;
            const w = liveWand(); if (w) w.classList.add('on');
            moveWand(e.clientX, e.clientY);
            markHot(orbAt(e.clientX, e.clientY));
            trail(e.clientX, e.clientY);
        }, true);
        document.addEventListener('pointermove', function (e) {
            if (!down || !pickOpen()) return;
            moveWand(e.clientX, e.clientY);
            markHot(orbAt(e.clientX, e.clientY));
            trail(e.clientX, e.clientY);
        }, true);
        function endPointer(e, cancel) {
            if (!down) return;
            down = false;
            const w = liveWand(); if (w) w.classList.remove('on');
            const orb = (cancel || !pickOpen()) ? null : orbAt(e.clientX, e.clientY);
            markHot(null);
            if (orb) onTapSpell(orb.dataset.spell);
        }
        document.addEventListener('pointerup', function (e) { endPointer(e, false); }, true);
        document.addEventListener('pointercancel', function (e) { endPointer(e, true); }, true);
    }

    function openPicker() {
        ensureUi();
        // 新手引导的遮罩层级最高，会挡住施法界面，打开前先关掉
        try { if (document.querySelector('.guide-overlay') && window.GuideSystem && window.GuideSystem.cleanup) window.GuideSystem.cleanup(); } catch (e) { /* ignore */ }
        ui.orbs.innerHTML = SPELLS.map(function (sp, i) {
            const p = ORB_POS[i % ORB_POS.length];
            const dur = (5.2 + i * 0.85).toFixed(2), del = (-(i * 1.35)).toFixed(2);
            return '<button type="button" class="mg-orb" data-spell="' + esc(sp.id) + '" style="left:' + p[0] + '%;top:' + p[1] + '%;--dur:' + dur + 's;--del:' + del + 's;">' +
                '<span class="mg-orb-ic">' + sp.icon + '</span>' +
            '</button>';
        }).join('');
        ui.pickWand.classList.remove('on');
        ui.pick.classList.add('on');
        ui.pick.setAttribute('aria-hidden', 'false');
    }

    function closePicker() {
        if (!ui) return;
        ui.pick.classList.remove('on');
        ui.pick.setAttribute('aria-hidden', 'true');
        ui.pickWand.classList.remove('on');
    }

    function openGames() {
        ensureUi();
        togglePop(false);
        if (typeof currentChatType !== 'undefined' && currentChatType !== 'private') {
            toast('魔法只能在私聊里对角色用，去私聊试试');
            return;
        }
        if (!curChat()) { toast('先进入一个私聊再用魔法'); return; }
        pickedSpell = null;
        openPicker();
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
        closePicker();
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

        ui.castWand.innerHTML = WAND_SVG;
        ui.castIcon.innerHTML = sp.icon || WAND_SVG;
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
