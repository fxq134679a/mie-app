/* 小小魔法（js/modules/chat_magic.js）
   聊天页底部功能集「魔法」→ 顶部抽屉（收纳玩法：小小魔法 + 若干空位）
   → 点小小魔法 → 选一种魔法 → 确定 → 页面中间播放该魔法专属的施法动画
   → 聊天里冒出一张「魔法卡」+ 顶部胶囊「XX魔法 · 剩余 N 轮 [解除魔法]」
   → 角色每回复一次扣 1 轮，扣完自动失效；点「解除魔法」立刻失效。
   状态挂在会话对象上：chat.activeMagic = { spellId, remaining, total, startedAt }，随存档落盘。 */
(function () {
    'use strict';

    // 施法流程：选魔法（openPicker）→ 手势施法页（startGestureCast，手指滑动累计满「施法时长」）→ 落魔法（applySpell）

    // ── 图标（全部 SVG，不用 emoji）──
    // 魔法棒：细长收尖的杖身 + 握把圆头 + 白色束环 + 大四角星（内嵌白色星芯）+ 两颗小星 + 火星点
    const WAND_SVG = '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
        '<path d="M5.3 26.5L19.7 11.7L20.8 12.7L7.5 28.7Z" fill="currentColor"/>' +
        '<circle cx="6.4" cy="27.6" r="1.55" fill="currentColor"/>' +
        '<circle cx="20.2" cy="12.2" r=".85" fill="currentColor"/>' +
        '<path d="M6.9 26.9L18.6 14.4" stroke="#fff" stroke-opacity=".5" stroke-width=".7" stroke-linecap="round"/>' +
        '<path d="M17.2 13.7L18.9 15.4" stroke="#fff" stroke-opacity=".78" stroke-width=".9" stroke-linecap="round"/>' +
        '<path d="M23.8 2.2Q24.7 6.9 29.4 7.8Q24.7 8.7 23.8 13.4Q22.9 8.7 18.2 7.8Q22.9 6.9 23.8 2.2Z" fill="currentColor"/>' +
        '<path d="M23.8 5.4Q24.2 7.4 26.2 7.8Q24.2 8.2 23.8 10.2Q23.4 8.2 21.4 7.8Q23.4 7.4 23.8 5.4Z" fill="#fff" fill-opacity=".45"/>' +
        '<path d="M15.2 3.2Q15.6 4.9 17.3 5.3Q15.6 5.7 15.2 7.4Q14.8 5.7 13.1 5.3Q14.8 4.9 15.2 3.2Z" fill="currentColor" fill-opacity=".88"/>' +
        '<path d="M27.4 14.2Q27.7 15.5 29 15.8Q27.7 16.1 27.4 17.4Q27.1 16.1 25.8 15.8Q27.1 15.55 27.4 14.2Z" fill="currentColor" fill-opacity=".7"/>' +
        '<circle cx="20.4" cy="1.9" r=".55" fill="currentColor" fill-opacity=".75"/>' +
        '<circle cx="11.2" cy="11.8" r=".5" fill="currentColor" fill-opacity=".6"/>' +
        '</svg>';
    const THOUGHT_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.5,19A1.5,1.5 0 0,1 5,20.5A1.5,1.5 0 0,1 3.5,22A1.5,1.5 0 0,1 2,20.5A1.5,1.5 0 0,1 3.5,19M8.5,16A2.5,2.5 0 0,1 11,18.5A2.5,2.5 0 0,1 8.5,21A2.5,2.5 0 0,1 6,18.5A2.5,2.5 0 0,1 8.5,16M14.5,15C13.31,15 12.23,14.5 11.5,13.65C10.77,14.5 9.69,15 8.5,15C6.54,15 4.91,13.59 4.57,11.74C3.07,11.16 2,9.7 2,8A4,4 0 0,1 6,4C6.26,4 6.5,4.03 6.77,4.07C7.5,3.41 8.45,3 9.5,3C10.69,3 11.77,3.5 12.5,4.35C13.23,3.5 14.31,3 15.5,3C17.46,3 19.09,4.41 19.43,6.26C20.93,6.84 22,8.3 22,10A4,4 0 0,1 18,14L17.23,13.93C16.5,14.59 15.55,15 14.5,15Z"/></svg>';
    const BRUSH_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.71,4.63L19.37,3.29C19,2.9 18.35,2.9 17.96,3.29L9,12.25L11.75,15L20.71,6.04C21.1,5.65 21.1,5 20.71,4.63M7,14A3,3 0 0,0 4,17C4,18.31 2.84,19 2,19C2.92,20.22 4.5,21 6,21A4,4 0 0,0 10,17A3,3 0 0,0 7,14Z"/></svg>';
    const WINE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.5 3C7.56 3 5.85 4.24 5.23 6.08C3.36 6.44 2 8.09 2 10C2 12.21 3.79 14 6 14V22H17V20H20C20.55 20 21 19.55 21 19V11C21 10.45 20.55 10 20 10H18V8C18 5.79 16.21 4 14 4H12.32C11.5 3.35 10.53 3 9.5 3M9.5 5C10.29 5 11.03 5.37 11.5 6H14C15.11 6 16 6.9 16 8H12C10 8 9.32 9.13 8.5 10.63C7.68 12.13 6 12 6 12C4.89 12 4 11.11 4 10C4 8.9 4.89 8 6 8H7V7.5C7 6.12 8.12 5 9.5 5M17 12H19V18H17Z"/></svg>';
    const CHILD_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12,2A3,3 0 0,1 15,5A3,3 0 0,1 12,8A3,3 0 0,1 9,5A3,3 0 0,1 12,2M12,9C13.63,9 15.12,9.35 16.5,10.05C17.84,10.76 18.5,11.61 18.5,12.61V18.38C18.5,19.5 17.64,20.44 15.89,21.19V19C15.89,18.05 15.03,17.38 13.31,16.97C12.75,16.84 12.31,16.78 12,16.78C11.13,16.78 10.3,16.95 9.54,17.3C8.77,17.64 8.31,18.08 8.16,18.61C9.5,19.14 10.78,19.41 12,19.41L13,19.31V21.94L12,22C10.63,22 9.33,21.72 8.11,21.19C6.36,20.44 5.5,19.5 5.5,18.38V12.61C5.5,11.61 6.16,10.76 7.5,10.05C8.88,9.35 10.38,9 12,9M12,11A2,2 0 0,0 10,13A2,2 0 0,0 12,15A2,2 0 0,0 14,13A2,2 0 0,0 12,11Z"/></svg>';
    const HEADQ_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.33,12.91C21.42,14.46 20.71,15.95 19.44,16.86L20.21,18.35C20.44,18.8 20.47,19.33 20.27,19.8C20.08,20.27 19.69,20.64 19.21,20.8L18.42,21.05C18.25,21.11 18.06,21.14 17.88,21.14C17.37,21.14 16.89,20.91 16.56,20.5L14.44,18C13.55,17.85 12.71,17.47 12,16.9C11.5,17.05 11,17.13 10.5,17.13C9.62,17.13 8.74,16.86 8,16.34C7.47,16.5 6.93,16.57 6.38,16.56C5.59,16.57 4.81,16.41 4.08,16.11C2.65,15.47 1.7,14.07 1.65,12.5C1.57,11.78 1.69,11.05 2,10.39C1.71,9.64 1.68,8.82 1.93,8.06C2.3,7.11 3,6.32 3.87,5.82C4.45,4.13 6.08,3 7.87,3.12C9.47,1.62 11.92,1.46 13.7,2.75C14.12,2.64 14.56,2.58 15,2.58C16.36,2.55 17.65,3.15 18.5,4.22C20.54,4.75 22,6.57 22.08,8.69C22.13,9.8 21.83,10.89 21.22,11.82C21.29,12.18 21.33,12.54 21.33,12.91Z"/></svg>';
    const CHEV_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.6 5 7.6 12 14.6 19"/></svg>';
    const CLOSE_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

    // ── 魔法表（以后要加新魔法，往这里加一条就行；id 同时是施法动画 / 魔法卡主题的 class 后缀）──
    const SPELLS = [
        {
            id: 'fanhua',
            name: '反话魔法',
            desc: '只能说反话，真心藏在反话里',
            turns: 5,
            color: '#7b4dff', deep: '#5a2ce0', lite: '#a58bff', tint: '#f1ecff', glow: 'rgba(123, 77, 255, .45)',
            icon: THOUGHT_SVG,
            prompt: function (me, ta) {
                return '这一轮你说的每一句话都是反话：字面上说出来的意思，和你真正想表达的意思正好相反（比如心里很在意，嘴上却说“谁想理你”“才不想你”）。真心要藏在反话里，让' + me + '能从你的反话里读出你真实的在意和情绪。每一句都要反着说，不要直接说真心话，也不要自己点破“我在说反话”。';
            }
        },
        {
            id: 'gufeng',
            name: '古风魔法',
            desc: '说话变成雅致的古风腔调',
            turns: 5,
            color: '#2c9a74', deep: '#1a7456', lite: '#6cc7a8', tint: '#e9f7f0', glow: 'rgba(44, 154, 116, .42)',
            icon: BRUSH_SVG,
            prompt: function (me, ta) {
                return '这一轮你说话变成雅致、讲究的古风腔调：用“在下”“姑娘/公子”“莫要”“方才”“何曾”这类措辞，语序和用词都文雅一点，可以带点书卷气和诗意；但意思仍要贴合你们的关系和当下情境，不要写成让人看不懂的纯文言。';
            }
        },
        {
            id: 'zuijiu',
            name: '喝醉魔法',
            desc: '喝得醉醺醺，心里话藏不住',
            turns: 5,
            color: '#e06e2c', deep: '#b8511a', lite: '#f3a678', tint: '#fef0e4', glow: 'rgba(224, 110, 44, .42)',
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
            color: '#3f78e0', deep: '#2a57b8', lite: '#8db2f7', tint: '#eaf2fe', glow: 'rgba(63, 120, 224, .42)',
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
            color: '#e0529a', deep: '#bd327c', lite: '#f396c3', tint: '#fdecf4', glow: 'rgba(224, 82, 154, .42)',
            icon: CHILD_SVG,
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

    /* ── 魔法消息：不是卡片、也不是特效图标，就是该魔法对应颜色的魔法棒（没有任何文字） ── */
    function cardInnerHtml(m) {
        m = m || {};
        return '<span class="mg-mgc-ic">' + WAND_SVG + '</span>';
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
        return '<div class="mg-pop-rem"><span>生效次数</span><b>' + n + '</b></div>' +
            '<button type="button" class="mg-pop-x">解除</button>';
    }

    /* 把魔法的主色 / 深色 / 光晕写到魔法棒按钮和弹窗上（都是各魔法魔法棒的颜色） */
    function paintWand(el, sp) {
        if (!el) return;
        if (sp) {
            el.style.setProperty('--mg-a', sp.color || '#7b4dff');
            el.style.setProperty('--mg-d', sp.deep || '#5426d8');
            el.style.setProperty('--mg-glow', sp.glow || 'rgba(123, 77, 255, .5)');
            el.style.setProperty('--mg-l', sp.lite || sp.color || '#a58bff');
            el.style.setProperty('--mg-tint', sp.tint || '#f1ecff');
            el.setAttribute('data-spell', sp.id);
        } else {
            el.removeAttribute('data-spell');
        }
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
            paintWand(ui.fab, sp);
            paintWand(ui.pop, sp);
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
            '<div class="mg-notice" id="mg-notice"></div>' +
            '<button type="button" class="mg-fab" id="mg-fab" aria-label="魔法"></button>' +
            '<div class="mg-pop" id="mg-pop"></div>' +
            '<div class="mg-pick" id="mg-pick" aria-hidden="true">' +
                '<div class="mg-pick-orbs" id="mg-pick-orbs"></div>' +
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
            fab: root.querySelector('#mg-fab'),
            pop: root.querySelector('#mg-pop'),
            pick: root.querySelector('#mg-pick'),
            orbs: root.querySelector('#mg-pick-orbs'),
            pickX: root.querySelector('#mg-pick-x')
        };
        ui.fab.innerHTML = WAND_SVG;
        // 选魔法层关闭
        ui.pickX.addEventListener('click', function (e) { e.preventDefault(); closePicker(); });
        // 点晶球 = 选中这个魔法（立刻进入手势施法页）
        ui.orbs.addEventListener('click', function (e) {
            const o = e.target && e.target.closest ? e.target.closest('.mg-orb') : null;
            if (!o || !o.dataset.spell) return;
            e.preventDefault();
            onTapSpell(o.dataset.spell);
        });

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

    /* ── 选魔法界面：暗底模糊 + 五个 Crystalized Ball 晶球粒子（每个魔法一团专属晶球，WebGL2，参数在 美化 App → 魔法光效 里分魔法调）；
          点哪个晶球就施法。不再有跟着手指的魔法棒。 ── */
    const ORB_POS = [[26, 24], [73, 22], [50, 47], [24, 68], [75, 68]];
    let pickBalls = [];
    function destroyPickBalls() {
        pickBalls.forEach(function (h) { try { h.destroy(); } catch (e) { /* ignore */ } });
        pickBalls = [];
    }

    function openPicker() {
        ensureUi();
        destroyPickBalls();
        // 新手引导的遮罩层级最高，会挡住选魔法界面，打开前先关掉
        try { if (document.querySelector('.guide-overlay') && window.GuideSystem && window.GuideSystem.cleanup) window.GuideSystem.cleanup(); } catch (e) { /* ignore */ }
        ui.orbs.innerHTML = SPELLS.map(function (sp, i) {
            const p = ORB_POS[i % ORB_POS.length];
            const dur = (5.2 + i * 0.85).toFixed(2), del = (-(i * 1.35)).toFixed(2);
            return '<button type="button" class="mg-orb" data-spell="' + esc(sp.id) + '" aria-label="' + esc(sp.name) + '" style="left:' + p[0] + '%;top:' + p[1] + '%;--dur:' + dur + 's;--del:' + del + 's;">' +
                '<span class="mg-orb-cv"></span>' +
            '</button>';
        }).join('');
        ui.pick.classList.add('on');
        ui.pick.setAttribute('aria-hidden', 'false');
        // 每个晶球用「这个魔法自己」的参数（CrystalBall.resolveFor 已解析颜色/预设）
        const CB = window.CrystalBall;
        if (CB && CB.create) {
            Array.prototype.forEach.call(ui.orbs.querySelectorAll('.mg-orb'), function (btn) {
                const sp = spellOf(btn.dataset.spell);
                const cv = btn.querySelector('.mg-orb-cv');
                if (!sp || !cv) return;
                try {
                    const opts = CB.resolveFor(sp);
                    opts.maxDpr = 1.5;
                    const h = CB.create(cv, opts);
                    pickBalls.push(h);
                } catch (e) { /* ignore */ }
            });
        }
    }

    function closePicker() {
        if (!ui) return;
        ui.pick.classList.remove('on');
        ui.pick.setAttribute('aria-hidden', 'true');
        destroyPickBalls();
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
        setTimeout(function () { startGestureCast(sp, chat, function () { applySpell(sp, chat); }); }, 140);
    }

    /* ── 手势施法（选完魔法之后）：深色暗底全屏页，手指在屏幕上随便滑，指尖拖出光轨；
          只算「手指在滑」的时间，累计满「施法时长」（默认 6 秒）自动施法成功；
          右上角一条发光的白线悄悄显示进度（不显示秒数、不显示圈）；左上角 ✕ 取消 ── */
    let gest = null;
    function closeGestureCast(immediate) {
        if (!gest) return;
        const g = gest;
        gest = null;
        if (g.raf) cancelAnimationFrame(g.raf);
        clearTimeout(g.timer);
        try { if (g.glow && g.glow.destroy) g.glow.destroy(); } catch (e) { /* ignore */ }
        if (immediate) {
            if (g.el && g.el.parentNode) g.el.parentNode.removeChild(g.el);
        } else {
            g.el.classList.remove('on');
            setTimeout(function () { if (g.el && g.el.parentNode) g.el.parentNode.removeChild(g.el); }, 380);
        }
    }

    function startGestureCast(sp, chat, done) {
        closeGestureCast(true);
        const GC = window.GlowCursor;
        // 每个魔法一套自己专属的光效参数（美化 App → 魔法光效里分魔法设置）；resolveFor 已按该魔法解析好颜色/亮度/粗细等
        const resolved = (GC && GC.resolveFor) ? GC.resolveFor(sp) : null;
        const durMs = Math.max(1000, (resolved ? resolved.duration : 6) * 1000);

        const el = document.createElement('div');
        el.id = 'mg-gest';
        el.className = 'mg-gest';
        el.setAttribute('aria-hidden', 'false');
        // 深黑底（比纯黑浅一点点、不透明，聊天界面不会透出来），不加任何颜色
        el.style.backgroundColor = '#111113';
        el.style.backgroundImage = 'none';
        // 整页不放任何文字：只有光轨、右上角发光白线、左上角 ✕
        el.innerHTML =
            '<button type="button" class="mg-gest-x" id="mg-gest-x" aria-label="取消">' + CLOSE_X + '</button>' +
            '<div class="mg-gest-line" id="mg-gest-line"><i id="mg-gest-fill"></i></div>';
        document.body.appendChild(el);
        void el.offsetWidth;
        el.classList.add('on');

        let glow = null;
        try {
            if (GC && GC.create) {
                glow = GC.create(el, resolved ? {
                    color: resolved.color,
                    secondaryColor: resolved.secondaryColor,
                    intensity: resolved.intensity, trailWidth: resolved.trailWidth, linger: resolved.linger,
                    glow: resolved.glow, hotspot: resolved.hotspot, followSpeed: resolved.followSpeed, grain: resolved.grain,
                    clickBurst: resolved.clickBurst, quality: resolved.quality, theme: resolved.theme,
                    maxDevicePixelRatio: resolved.maxDevicePixelRatio
                } : {});
            }
        } catch (e) { console.warn('[小小魔法] 光轨初始化失败', e); }
        if (!glow) console.warn('[小小魔法] WebGL2 光轨不可用，当前用简版光轨 / 无光轨');

        const g = { el: el, glow: glow, raf: 0, timer: 0, acc: 0, down: false, done: false, lastX: 0, lastY: 0, lastMove: 0, prevT: performance.now() };
        gest = g;

        const fill = el.querySelector('#mg-gest-fill');

        function finish() {
            if (g.done) return;
            g.done = true;
            if (g.raf) { cancelAnimationFrame(g.raf); g.raf = 0; }
            fill.style.width = '100%';
            el.classList.add('done');
            const w = el.clientWidth, h = el.clientHeight;
            try {
                if (glow && glow.burst) {
                    glow.burst(w * 0.5, h * 0.44);
                    glow.burst(w * 0.5, h * 0.44);
                    glow.burst(w * 0.5, h * 0.44);
                }
            } catch (e) { /* ignore */ }
            g.timer = setTimeout(function () {
                closeGestureCast(false);
                if (typeof done === 'function') { try { done(); } catch (e) { console.warn('[小小魔法] 落魔法失败', e); } }
            }, 1150);
        }

        function onDown(e) {
            if (e.target && e.target.closest && e.target.closest('#mg-gest-x')) return;
            g.down = true;
            g.lastX = e.clientX; g.lastY = e.clientY;
            g.lastMove = 0;
        }
        function onMove(e) {
            if (!g.down || g.done) return;
            const dx = e.clientX - g.lastX, dy = e.clientY - g.lastY;
            if (dx * dx + dy * dy < 0.36) return;       // 基本没动不算「在滑」
            g.lastX = e.clientX; g.lastY = e.clientY;
            g.lastMove = performance.now();
        }
        function onUp() { g.down = false; g.lastMove = 0; }

        el.addEventListener('pointerdown', onDown, { passive: true });
        el.addEventListener('pointermove', onMove, { passive: true });
        el.addEventListener('pointerup', onUp, { passive: true });
        el.addEventListener('pointercancel', onUp, { passive: true });

        const cancelBtn = el.querySelector('#mg-gest-x');
        cancelBtn.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (g.done) return;
            g.done = true;
            closeGestureCast(false);
        });

        g.prevT = performance.now();
        function tick(now) {
            if (!gest || gest !== g) return;
            g.raf = 0;
            if (g.done) return;
            const dt = Math.min(80, Math.max(0, now - g.prevT));
            g.prevT = now;
            // 只有「手指按着，并且最近 130ms 内真的在滑」才累计时间
            if (g.down && g.lastMove && now - g.lastMove < 130) {
                g.acc += dt;
                const ratio = Math.min(1, g.acc / durMs);
                fill.style.width = (ratio * 100).toFixed(1) + '%';
                if (g.acc >= durMs) { finish(); return; }
            }
            g.raf = requestAnimationFrame(tick);
        }
        g.raf = requestAnimationFrame(tick);
    }

    /* ── 落魔法：存状态 + 发魔法卡消息 + 胶囊显示 ── */
    function applySpell(sp, chat) {
        if (!chat || !sp) return;
        const me = meNameOf(chat), ta = charNameOf(chat);
        const turns = sp.turns;
        markMagicCardsEnded(chat, 'replaced');
        delete chat.magicEndedPending;
        const startedAt = Date.now();
        chat.activeMagic = { spellId: sp.id, remaining: turns, total: turns, startedAt: startedAt };

        const meta = { spellId: sp.id, name: sp.name, desc: sp.desc, turns: turns, by: me, to: ta };
        const text = '[' + me + '对' + ta + '施加了「' + sp.name + '」]';
        const msg = {
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            role: 'user',
            type: 'magic-card',
            content: text,
            parts: [{ type: 'text', text: text }],
            timestamp: startedAt,
            isMagicCard: true,
            magicCard: meta
        };
        if (!chat.history) chat.history = [];
        chat.history.push(msg);
        chat.activeMagic.msgId = msg.id;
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

    /* ── 把魔法卡标记为已结束（用于解除/到期/被新魔法替换），历史描述也不再像生效中 ── */
    function markMagicCardsEnded(chat, reason) {
        if (!chat || !Array.isArray(chat.history)) return;
        const at = Date.now();
        chat.history.forEach(function (m) {
            if (!m || !m.isMagicCard || !m.magicCard || m.magicCard.ended) return;
            m.magicCard.ended = true;
            m.magicCard.endedReason = reason || 'ended';
            m.magicCard.endedAt = at;
        });
    }

    /* 找出没有生效中魔法、但历史里还挂着“未结束”魔法卡的旧状态（兼容之前解除后没标记的存档） */
    function looseMagicCards(chat) {
        if (!chat || !Array.isArray(chat.history)) return [];
        const am = chat.activeMagic;
        return chat.history.filter(function (m) {
            if (!m || !m.isMagicCard || !m.magicCard || m.magicCard.ended) return false;
            if (am) {
                if (am.msgId && m.id === am.msgId) return false;
                if (!am.msgId && m.magicCard.spellId === am.spellId) return false;
            }
            return true;
        });
    }

    function buildEndedPrompt(chat, pending) {
        const me = meNameOf(chat), ta = charNameOf(chat);
        const name = (pending && pending.name) || '魔法';
        const endedLine = pending && pending.reason === 'cancel'
            ? me + '已经提前解除了之前对' + ta + '施的「' + name + '」魔法'
            : me + '之前对' + ta + '施的「' + name + '」魔法已经到期失效';
        return '\n\n【魔法已结束 · 本轮必须恢复正常】\n' +
            endedLine + '。从现在开始，所有魔法效果彻底失效：你必须立刻恢复正常状态，完全按原本的人设、性格、说话方式和心智来回复，不能再延续魔法里的设定（比如还把自己当成小孩、还说醉话、还失忆、还说反话、还用古风腔等）。\n' +
            '聊天记录里那张魔法卡和魔法生效期间说过的话只是已经过去的经历，不代表现在还有魔法在生效，不要被它们带着继续演。\n' +
            '不要提“魔法”“解除”“恢复正常”这些字眼，也不要说“我变回来了”之类的话，直接像平常一样自然说话。';
    }

    /* ── 点「解除魔法」：立即失效 ── */
    function cancelActive() {
        const chat = curChat();
        if (!chat || !chat.activeMagic) return;
        const am = chat.activeMagic;
        const sp = spellOf(am.spellId);
        delete chat.activeMagic;
        markMagicCardsEnded(chat, 'cancel');
        chat.magicEndedPending = { spellId: am.spellId, name: sp ? sp.name : '魔法', reason: 'cancel', at: Date.now(), applied: false };
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        refreshPill(true);
        showNotice('「' + (sp ? sp.name : '魔法') + '」已解除');
    }

    /* ── 角色每回复一次（一轮）→ 扣 1 轮；扣完自动失效 ── */
    function onReply(chat, chatType) {
        if (chatType !== 'private' || !chat) return;
        // 解除/到期后的「恢复正常」提示已经被这一轮真正用上 → 清掉一次性提示；
        // 如果是解除时正好有旧魔法回复在生成（当时还没用上提示），先保留到下一轮。
        if (chat.magicEndedPending && chat.magicEndedPending.applied) {
            delete chat.magicEndedPending;
            try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        }
        if (!chat.activeMagic) return;
        const sp = spellOf(chat.activeMagic.spellId);
        const am = chat.activeMagic;
        am.remaining = Math.max(0, (Number(am.remaining) || 0) - 1);
        if (am.remaining <= 0) {
            delete chat.activeMagic;
            markMagicCardsEnded(chat, 'expired');
            chat.magicEndedPending = { spellId: am.spellId, name: sp ? sp.name : '魔法', reason: 'expired', at: Date.now(), applied: false };
            showNotice('「' + (sp ? sp.name : '魔法') + '」的效果已消失');
        }
        refreshPill(true);
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
    }

    /* ── 给 AI 的提示词：魔法生效时追加到 systemPrompt；结束后追加一次“恢复正常”指令 ── */
    function buildPromptSection(chat, chatType) {
        if (chatType !== 'private' || !chat) return '';
        if (chat.activeMagic) {
            const am = chat.activeMagic;
            const sp = spellOf(am.spellId);
            if (sp) {
                const n = Math.max(1, Number(am.remaining) || 1);
                const me = meNameOf(chat), ta = charNameOf(chat);
                return '\n\n【魔法生效中 · 本轮必须遵守】\n' +
                    me + '刚刚对' + ta + '施了一道「' + sp.name + '」魔法，接下来还有 ' + n + ' 轮回复会生效（包含你这一轮）。本轮回复必须完全按下面的效果来说：\n' +
                    '- ' + sp.prompt(me, ta) + '\n' +
                    '要求：整条回复（包括动作、神态描写）都要保持这个效果；不要提“魔法”“提示词”“系统设定”这类字眼，也不要解释规则，自然演出来就行。这个效果优先于你平时的说话习惯。';
            }
        }
        const loose = looseMagicCards(chat);
        if (loose.length) {
            const last = loose[loose.length - 1];
            markMagicCardsEnded(chat, 'ended');
            if (!chat.magicEndedPending) {
                chat.magicEndedPending = {
                    spellId: (last.magicCard && last.magicCard.spellId) || '',
                    name: (last.magicCard && last.magicCard.name) || '魔法',
                    reason: 'ended', at: Date.now(), applied: false
                };
                try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
            }
        }
        const pending = chat.magicEndedPending;
        if (!pending) return '';
        pending.applied = true;
        return buildEndedPrompt(chat, pending);
    }

    /* ── 聊天记录里的魔法卡 → 文字版给 AI 看（utils.js filterHistoryForAI 调用） ── */
    function describeCardForAI(msg) {
        const m = (msg && msg.magicCard) || {};
        if (!m.name) return '';
        if (m.ended) {
            const how = m.endedReason === 'cancel' ? '已被提前解除'
                : m.endedReason === 'expired' ? '已经到期失效'
                : '已经结束';
            return '[' + (m.by || '我') + '对' + (m.to || 'TA') + '施加过「' + m.name + '」魔法（' + (m.desc || '') + '），但该魔法' + how + '，现在不再生效]';
        }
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
    // 只在实际处于聊天页（B/C/A 任一聊天界面）时才跑 700ms 闹钟；离开聊天页就停掉，不再后台空转
    var __mgTimer = 0;
    function __mgInChat() {
        var room = document.getElementById('chat-room-screen');
        if (room && room.classList.contains('active')) return true;
        if (document.body && (document.body.classList.contains('a-chat-on') || document.body.classList.contains('c-chat-on'))) return true;
        return false;
    }
    function __mgSync() {
        var on = __mgInChat();
        if (on && !__mgTimer) __mgTimer = setInterval(refreshPill, 700);
        else if (!on && __mgTimer) { clearInterval(__mgTimer); __mgTimer = 0; }
        refreshPill();
    }
    document.addEventListener('mie:screen-changed', __mgSync);
    __mgSync();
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
            startGestureCast(sp, chat, function () { applySpell(sp, chat); });
            return true;
        }
    };
})();
