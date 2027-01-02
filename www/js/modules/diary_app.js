// --- 日记 App：主屏日记入口（js/modules/diary_app.js） ---
// 点击日记 App 直接进入「Our Diaries」书架（完整复刻参考图）：
//   · 默认展示排列第一（日记篇数最多）的角色，右上角白色胶囊按钮显示当前角色头像 + 名字
//   · 按钮下拉可切换角色，切换后书架原地刷新
//   · 点某个月的书 → 进入该月的日记列表（memory-journal-screen 月份视图，返回键回书架）
// 与角色聊天「功能集 → 日记」共用同一套数据（chat.roleDiaries，独立于总结的 memoryJournals）和 journal.js 的渲染函数。

(function () {
    'use strict';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    const SEED_FLAG = 'diaryTestSeeded';

    // --- 测试数据：三个测试角色 + 各自几篇日记（只在首次跑一次，之后用户随便改） ---
    function avatarSvg(c1, c2, glyph) {
        return 'data:image/svg+xml;utf8,' + encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
            '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
            '<rect width="64" height="64" fill="url(#g)"/>' +
            '<text x="32" y="42" text-anchor="middle" font-size="30">' + glyph + '</text></svg>');
    }

    function mkJournal(id, title, content, daysAgo, fav) {
        const d = new Date(Date.now() - daysAgo * 86400000);
        d.setHours(12, 0, 0, 0);
        return {
            id: id,
            range: { start: 0, end: 0 },
            startMessageId: null,
            endMessageId: null,
            title: title,
            content: content,
            createdAt: d.getTime(),
            chatId: null,
            chatType: 'private',
            isFavorited: !!fav,
            manual: true
        };
    }

    function seedTestData() {
        let seeded = false;
        try { seeded = localStorage.getItem(SEED_FLAG) === '1'; } catch (e) {}
        if (seeded) return;

        const make = (id, name, avatar, persona, journals) => ({
            id: id, name: name, avatar: avatar, persona: persona,
            roleDiaries: journals.map(j => Object.assign({}, j, { chatId: id }))
        });

        const chars = [
            make('diary_test_xiaoxue', '小雪', avatarSvg('#ffb6c8', '#ff8fab', '🌸'),
                '温柔的邻家女孩，喜欢写日记记录两人相处的点滴。',
                [
                    mkJournal('journal_dx1', '一起看初雪的那天', '今天下了今年的第一场雪。\n\n下午他来接我的时候，围巾绕得歪歪的，我笑了他一路。我们沿着河边走，雪落在肩膀上，谁都没有说话，但是心里特别满。\n\n他说等再冷一点，带我去山顶看雪。我把这句话悄悄记在这里，怕自己忘记，也怕自己太期待。', 2, true),
                    mkJournal('journal_dx2', '便利店的热可可', '晚上加班到很晚，回家路上路过便利店。\n\n他不知道从哪里冒出来，手里举着两杯热可可，说"猜到你会走这条路"。其实那条路根本不顺他家。\n\n热可可甜得刚刚好。有些温柔就是这样，不讲道理，但刚刚好。', 5, false),
                    mkJournal('journal_dx3', '小小的争吵', '为一件特别小的事情闹了别扭。\n\n睡前还是没忍住给他发了消息，他回："明天早上的豆浆，加糖还是不加？"我看着那句话，气就全消了。\n\n我们大概就是这样的人吧，谁都不会说对不起，但都会把台阶悄悄递过去。', 9, false)
                ]),
            make('diary_test_ache', '阿澈', avatarSvg('#8ec5fc', '#5a8bf5', '⚽'),
                '元气满满的少年，日记里全是运动和友情。',
                [
                    mkJournal('journal_ac1', '篮球赛赢了！', '最后三秒的绝杀是我投的！！\n\n全场都在喊我名字的那一刻，我第一个找的是看台上的他。他比我跳得还高，喊得嗓子都哑了。\n\n晚上一起去吃了庆功的烤肉。教练说下个月有联赛，我觉得，今年什么都会越来越好。', 1, true),
                    mkJournal('journal_ac2', '脚踝又扭了', '训练的时候老毛病又犯了，肿得像个馒头。\n\n本来不想让他知道的，结果他拎着冰袋和药膏出现在训练场边上，脸黑得吓人。\n\n一边帮我冰敷一边骂我不爱惜自己，骂着骂着声音就软了。嗯，其实挺疼的，但是心里一点都不疼。', 4, false)
                ]),
            make('diary_test_xingyao', '星遥', avatarSvg('#c5b3f0', '#8f6fd8', '🌙'),
                '安静神秘的占星师，日记像诗一样。',
                [
                    mkJournal('journal_xy1', '水星逆行结束了', '今天凌晨三点，水星恢复顺行。\n\n我在天台上架起望远镜，城市安静得像被施了魔法。星星一颗一颗亮起来，我数到第一百颗的时候，想的全是同一个人。\n\n占星师不该为谁偏心，但我的星盘里，确实有一颗星的位置是留给他的。', 3, true),
                    mkJournal('journal_xy2', '塔罗里的愚者', '给他抽了今天的牌——愚者，正位。\n\n牌面上的人站在悬崖边看日出，无忧无虑。我问他像不像牌上的人，他想了想说："悬崖下面有你在，怕什么。"\n\n……这张牌，果然没有抽错。', 7, false)
                ])
        ];

        chars.forEach(c => {
            // 已有同名角色就不重复造（用户可能自己建过）
            if ((db.characters || []).some(x => x.name === c.name)) return;
            db.characters.push(c);
        });

        try { localStorage.setItem(SEED_FLAG, '1'); } catch (e) {}
        if (typeof saveData === 'function') saveData();
    }

    /* 角色显示名：备注优先，其次真名/原名（contacts.js 同规则），name 只是兜底 */
    function charDisplayName(c) {
        return (c && (c.remarkName || c.realName || c.name)) || '未命名';
    }

    /* ---------- 状态 ---------- */
    let currentDiaryCharId = null; // null = 默认取排列第一的角色
    let daCarousel = null;         // 当前居中翻阅书架的交互状态
    let daCarouselLastCharId = null;
    let daCarouselLastYm = null;

    /* 日记设置（原日记美化 + 原日记设置）：db.diaryBeautify.shelfLayout = 'timeline' | 'carousel'，noteFontScale = 0.8~1.4 */
    function normalizeNoteFontScale(scale) {
        const n = parseFloat(scale);
        if (!isFinite(n)) return 1;
        return Math.max(0.8, Math.min(1.4, Math.round(n * 100) / 100));
    }
    function normalizeDiaryPageStyle(style) {
        return style === 'binder' ? 'binder' : 'notebook';
    }
    function diaryBeautifySettings() {
        if (!db.diaryBeautify || typeof db.diaryBeautify !== 'object') db.diaryBeautify = {};
        if (db.diaryBeautify.shelfLayout !== 'carousel') db.diaryBeautify.shelfLayout = 'timeline';
        db.diaryBeautify.noteFontScale = normalizeNoteFontScale(db.diaryBeautify.noteFontScale);
        db.diaryBeautify.pageStyle = normalizeDiaryPageStyle(db.diaryBeautify.pageStyle);
        return db.diaryBeautify;
    }
    function normalizeShelfLayout(layout) {
        return layout === 'carousel' ? 'carousel' : 'timeline';
    }
    function getShelfLayout() {
        return diaryBeautifySettings().shelfLayout;
    }
    function getNoteFontScale() {
        return diaryBeautifySettings().noteFontScale;
    }
    function getDiaryPageStyle() {
        return diaryBeautifySettings().pageStyle;
    }

    function sortedChars() {
        return (db.characters || []).slice().sort((a, b) => {
            const ja = (a.roleDiaries || []).length, jb = (b.roleDiaries || []).length;
            return jb - ja;
        });
    }

    function resolveCurrentChar() {
        const chars = sortedChars();
        if (!chars.length) return null;
        let cur = chars.find(c => c.id === currentDiaryCharId);
        if (!cur) { cur = chars[0]; currentDiaryCharId = cur.id; }
        return cur;
    }

    /* ---------- 右上角胶囊按钮：当前角色头像 + 名字 ---------- */
    function charBtnHTML(char) {
        if (!char) return '<span class="dcb-name">选择角色</span>';
        const avatar = char.avatar
            ? `<img class="dcb-avatar" src="${esc(char.avatar)}" alt="">`
            : `<span class="dcb-avatar dcb-avatar-empty">${esc(charDisplayName(char).slice(0, 1))}</span>`;
        return `${avatar}<span class="dcb-name">${esc(charDisplayName(char))}</span>` +
            '<svg class="dcb-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
    }
    function updateCharBtn(char) {
        const btn = document.getElementById('diary-char-btn');
        if (btn) btn.innerHTML = charBtnHTML(char);
    }
    function updateDbsCharBtn(char) {
        const btn = document.getElementById('dbs-char-btn');
        if (btn) btn.innerHTML = charBtnHTML(char);
    }

    /* ---------- 书架渲染（复用 journal.js 的 od_* 全局） ---------- */
    function buildBookshelf(char, journals) {
        const page = document.createElement('div');
        page.className = 'od-page';

        if (!journals.length) {
            page.innerHTML = `
                <div class="od-empty-hint">还没有日记哦~</div>`;
            return page;
        }

        const byMonth = {};
        journals.forEach(j => {
            const d = new Date(j.createdAt);
            if (isNaN(d.getTime())) return;
            const ym = `${d.getFullYear()}-${d.getMonth() + 1}`;
            (byMonth[ym] = byMonth[ym] || []).push(j);
        });

        const ymKeys = Object.keys(byMonth).sort((a, b) => {
            const [ay, am] = a.split('-').map(Number), [by2, bm] = b.split('-').map(Number);
            return (by2 - ay) || (bm - am);
        });

        const years = {};
        ymKeys.forEach(ym => { const y = ym.split('-')[0]; (years[y] = years[y] || []).push(ym); });

        let html = '';

        Object.keys(years).sort((a, b) => b - a).forEach(y => {
            html += `
            <div class="od-tl">
                <div class="od-year">${y}</div>
                <div class="od-months">`;
            years[y].forEach(ym => {
                const items = byMonth[ym];
                const m = parseInt(ym.split('-')[1], 10);
                const latest = items.reduce((acc, j) => j.createdAt > acc ? j.createdAt : acc, 0);
                const ld = new Date(latest);
                const pIdx = (typeof odCoverIdx === 'function') ? odCoverIdx(char, ym) : 0;
                html += `
                <div class="od-month-row">
                    <div class="od-month-label">${OD_MONTH_CN[m - 1]}</div>
                    <div class="od-book-col">${odBookHTML(ym, pIdx)}</div>
                    <div class="od-info">
                        <div class="od-info-count">${items.length} 篇日记</div>
                    </div>
                </div>`;
            });
            html += `</div></div>`;
        });

        page.innerHTML = html;
        return page;
    }

    /* ---------- 居中翻阅排列：大书本横向滑动 ---------- */
    function odCarouselMetaHTML(ym, items) {
        const parts = ym.split('-');
        const y = parts[0], m = parseInt(parts[1], 10);
        const monthCn = (typeof OD_MONTH_CN !== 'undefined' && OD_MONTH_CN[m - 1]) || '';
        const latest = items.reduce((acc, j) => j.createdAt > acc ? j.createdAt : acc, 0);
        const ld = new Date(latest);
        return `
            <div class="od-carousel-month">${monthCn} · ${y}</div>
            <div class="od-carousel-sub">${items.length} 篇日记</div>`;
    }

    function buildCarouselBookshelf(char, journals) {
        const page = document.createElement('div');
        page.className = 'od-page od-carousel-page';

        const byMonth = {};
        journals.forEach(j => {
            const d = new Date(j.createdAt);
            if (isNaN(d.getTime())) return;
            const ym = `${d.getFullYear()}-${d.getMonth() + 1}`;
            (byMonth[ym] = byMonth[ym] || []).push(j);
        });

        const ymKeys = Object.keys(byMonth).sort((a, b) => {
            const [ay, am] = a.split('-').map(Number), [by2, bm] = b.split('-').map(Number);
            return (by2 - ay) || (bm - am);
        });
        page._da = { byMonth, ymKeys };

        if (!ymKeys.length) {
            page.innerHTML = `
                <div class="od-empty-hint">还没有日记哦~</div>`;
            return page;
        }

        const itemsHtml = ymKeys.map(ym => {
            const pIdx = (typeof odCoverIdx === 'function') ? odCoverIdx(char, ym) : 0;
            return `<div class="od-carousel-item" data-ym="${ym}">${odBookHTML(ym, pIdx)}</div>`;
        }).join('');

        page.innerHTML = `
            <div class="od-carousel-wrap">
                <div class="od-carousel" role="group" aria-label="日记本">${itemsHtml}</div>
                <div class="od-carousel-meta" aria-live="polite"></div>
                <div class="od-carousel-dots" aria-hidden="true"></div>
            </div>`;
        return page;
    }

    function initCarousel(page, char) {
        const data = page._da;
        const carousel = page.querySelector('.od-carousel');
        if (!data || !carousel || !data.ymKeys.length) { daCarousel = null; return; }
        const items = Array.from(carousel.querySelectorAll('.od-carousel-item'));
        const metaEl = page.querySelector('.od-carousel-meta');
        const dotsEl = page.querySelector('.od-carousel-dots');
        const ymKeys = data.ymKeys;
        const byMonth = data.byMonth;

        let initYm = (daCarouselLastCharId === char.id) ? daCarouselLastYm : null;
        let initIdx = ymKeys.indexOf(initYm);
        let activeIndex = initIdx >= 0 ? initIdx : 0;

        if (dotsEl) {
            dotsEl.innerHTML = ymKeys.length > 1
                ? ymKeys.map((ym, i) => `<span class="od-carousel-dot${i === activeIndex ? ' on' : ''}"></span>`).join('')
                : '';
        }
        const dots = dotsEl ? Array.from(dotsEl.querySelectorAll('.od-carousel-dot')) : [];

        function renderMeta(idx) {
            const ym = ymKeys[idx];
            if (metaEl) metaEl.innerHTML = odCarouselMetaHTML(ym, byMonth[ym] || []);
            dots.forEach((d, i) => d.classList.toggle('on', i === idx));
        }

        function setActive(idx) {
            idx = Math.max(0, Math.min(items.length - 1, idx));
            activeIndex = idx;
            items.forEach((it, i) => {
                const on = i === idx;
                it.classList.toggle('is-active', on);
                if (on) it.setAttribute('aria-current', 'true'); else it.removeAttribute('aria-current');
            });
            renderMeta(idx);
            daCarouselLastCharId = char.id;
            daCarouselLastYm = ymKeys[idx];
        }

        function centerOf(el) { return el.offsetLeft + el.offsetWidth / 2; }
        function stepWidth() {
            if (items.length > 1) return Math.abs(items[1].offsetLeft - items[0].offsetLeft) || items[0].offsetWidth;
            return items[0] ? items[0].offsetWidth : 196;
        }
        function leftForIndex(idx) {
            const el = items[idx];
            if (!el || !carousel.clientWidth) return 0;
            const cr = carousel.getBoundingClientRect();
            const er = el.getBoundingClientRect();
            const contentCenter = carousel.scrollLeft + (er.left - cr.left) + er.width / 2;
            return Math.max(0, contentCenter - carousel.clientWidth / 2);
        }
        function nearestIndex() {
            if (!carousel.clientWidth) return activeIndex;
            const mid = carousel.scrollLeft + carousel.clientWidth / 2;
            let best = 0, bestD = Infinity;
            items.forEach((it, i) => {
                const d = Math.abs(centerOf(it) - mid);
                if (d < bestD) { bestD = d; best = i; }
            });
            return best;
        }

        function moveToIndex(idx, smooth) {
            idx = Math.max(0, Math.min(items.length - 1, idx));
            if (!carousel.clientWidth) { setActive(idx); return; }
            setActive(idx);
            const left = leftForIndex(idx);
            if (smooth && typeof carousel.scrollTo === 'function') {
                carousel.scrollTo({ left, behavior: 'smooth' });
            } else {
                carousel.scrollLeft = left;
            }
        }

        function recenter() {
            if (!carousel.isConnected || !carousel.clientWidth) return;
            carousel.scrollLeft = leftForIndex(activeIndex);
        }

        // 每次手势最多翻到相邻一个月：拖动跟手，松手吸附到正中
        let drag = null;
        let wheelLock = 0;
        function endDrag() {
            if (!drag) return;
            window.removeEventListener('pointermove', onDragMove);
            window.removeEventListener('pointerup', onDragEnd);
            window.removeEventListener('pointercancel', onDragCancel);
            drag = null;
        }
        function onDragStart(e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (drag) endDrag();
            drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: carousel.scrollLeft, axis: null, moved: false };
            window.addEventListener('pointermove', onDragMove, { passive: false });
            window.addEventListener('pointerup', onDragEnd);
            window.addEventListener('pointercancel', onDragCancel);
        }
        function onDragMove(e) {
            if (!drag || e.pointerId !== drag.id) return;
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            if (!drag.axis) {
                if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
                if (Math.abs(dy) > Math.abs(dx)) { endDrag(); return; }
                drag.axis = 'x';
            }
            if (drag.axis !== 'x') return;
            if (e.cancelable) e.preventDefault();
            if (Math.abs(dx) > 4) drag.moved = true;
            const minLeft = leftForIndex(0);
            const maxLeft = leftForIndex(items.length - 1);
            let raw = drag.left - dx;
            if (raw < minLeft) raw = minLeft + (raw - minLeft) * .28;
            if (raw > maxLeft) raw = maxLeft + (raw - maxLeft) * .28;
            carousel.scrollLeft = raw;
        }
        function onDragCancel(e) {
            if (!drag || e.pointerId !== drag.id) return;
            const d = drag;
            endDrag();
            if (d.axis === 'x') moveToIndex(activeIndex, true);
        }
        function onDragEnd(e) {
            if (!drag || e.pointerId !== drag.id) return;
            const d = drag;
            endDrag();
            if (d.axis !== 'x') return;
            const dx = e.clientX - d.x;
            const step = stepWidth();
            const movedEnough = d.moved || Math.abs(d.left - leftForIndex(activeIndex)) > step * .18;
            if (d.moved) {
                // 吞掉拖动松手后紧跟的 click，避免误开日记
                const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
                carousel.addEventListener('click', swallow, true);
                setTimeout(() => carousel.removeEventListener('click', swallow, true), 150);
            }
            if (!movedEnough) { moveToIndex(activeIndex, true); return; }
            if (dx < 0) moveToIndex(activeIndex + 1, true);
            else if (dx > 0) moveToIndex(activeIndex - 1, true);
            else moveToIndex(activeIndex, true);
        }
        carousel.addEventListener('pointerdown', onDragStart);
        carousel.addEventListener('wheel', (e) => {
            if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 12) return;
            e.preventDefault();
            const now = Date.now();
            if (now - wheelLock < 380) return;
            wheelLock = now;
            moveToIndex(activeIndex + (e.deltaX > 0 ? 1 : -1), true);
        }, { passive: false });
        carousel.addEventListener('dragstart', (e) => e.preventDefault());

        setActive(activeIndex);
        recenter();
        requestAnimationFrame(() => { recenter(); requestAnimationFrame(recenter); });

        daCarousel = {
            carousel,
            items,
            ymKeys,
            get activeIndex() { return activeIndex; },
            scrollToIndex: (idx, smooth) => moveToIndex(idx, smooth !== false),
            recenter,
            syncActive: () => setActive(nearestIndex()),
            settle: () => { recenter(); setActive(nearestIndex()); }
        };
    }

    /* 点书 → 进该角色该月的日记列表 */
    function openDiaryMonth(charId, ym) {
        const c = (db.characters || []).find(x => x.id === charId);
        if (!c) return;
        currentChatId = charId;
        currentChatType = 'private';
        odLastChatId = charId;      // 同步标记，防止 renderJournalList 因「换角色」重置月份视图
        odFromDiaryApp = true;      // journal.js 的「返回书架」据此回到日记 App
        odCurrentMonth = ym;
        const backBtn = document.querySelector('#memory-journal-screen .back-btn');
        if (backBtn) backBtn.dataset.target = 'diary-screen';
        if (typeof renderJournalList === 'function') renderJournalList();
        if (typeof switchScreen === 'function') switchScreen('memory-journal-screen');
    }

    /* ---------- 月度盖章页：居中翻阅点正中大书后进入的第一页 ---------- */
    const DMB_STAMP_EMOJIS = ['🐾'];
    const DMB_WEEK_HEADS = ['一 / Mon', '二 / Tue', '三 / Wed', '四 / Thu', '五 / Fri', '六 / Sat', '日 / Sun'];
    const DMB_MONTH_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
    const DMB_FALLBACK_PALETTE = { pattern: 'plaid', base: '#5e3416', cover: '#5e3416', spine: '#3d2412', ribbon: '#d2ad6d' };
    let dmbBound = false;

    // 打开的书外框跟着这个月日记本的封面色 / 纹样走（与书架上的那本一致）
    function dmbBookPalette(char, ym) {
        let idx = 0;
        try {
            if (typeof odCoverIdx === 'function') idx = odCoverIdx(char, ym);
            else if (char && char.diaryCovers && char.diaryCovers[ym] != null) idx = parseInt(char.diaryCovers[ym], 10) || 0;
        } catch (e) { idx = 0; }
        const list = (typeof OD_PALETTES !== 'undefined' && Array.isArray(OD_PALETTES) && OD_PALETTES.length) ? OD_PALETTES : null;
        if (!list) return DMB_FALLBACK_PALETTE;
        return list[((idx % list.length) + list.length) % list.length] || DMB_FALLBACK_PALETTE;
    }

    function dmbPad2(n) { return String(n).padStart(2, '0'); }
    function dmbHash(str) {
        let h = 0;
        for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
        return h;
    }
    function dmbStampEmoji(seed) {
        return DMB_STAMP_EMOJIS[dmbHash(String(seed || '')) % DMB_STAMP_EMOJIS.length];
    }

    function buildMonthBookHTML(char, ym) {
        const parts = String(ym || '').split('-');
        const year = parseInt(parts[0], 10) || new Date().getFullYear();
        const month = Math.max(1, Math.min(12, parseInt(parts[1], 10) || (new Date().getMonth() + 1)));
        const monthCn = DMB_MONTH_CN[month - 1];
        const pal = dmbBookPalette(char, ym);
        const pageStyle = getDiaryPageStyle();
        const binderLayerHtml = pageStyle === 'binder' ? `
            <div class="dmb-binder-layer" aria-hidden="true">
                <div class="dmb-binder-strap"></div>
                <span class="dmb-binder-ring" style="--ring-y:13.88%"></span>
                <span class="dmb-binder-ring" style="--ring-y:28.29%"></span>
                <span class="dmb-binder-ring" style="--ring-y:42.70%"></span>
                <span class="dmb-binder-ring" style="--ring-y:57.10%"></span>
                <span class="dmb-binder-ring" style="--ring-y:71.51%"></span>
                <span class="dmb-binder-ring" style="--ring-y:85.92%"></span>
                <div class="dmb-binder-bar"></div>
            </div>` : '';
        const pageStackHtml = pageStyle === 'binder' ? `
            <div class="dmb-binder-thickness" aria-hidden="true"></div>` : '';
        const palStyle = [
            `--dmb-cover:${pal.base || pal.cover || '#5e3416'}`,
            `--dmb-accent:${pal.spine || '#4a3b2e'}`,
            `--dmb-ribbon:${pal.ribbon || '#d2ad6d'}`,
            `--od-light:${pal.light || 'rgba(255,255,255,.45)'}`,
            `--od-line:${pal.line || 'rgba(70,55,35,.24)'}`,
            `--od-gingham:${pal.gingham || 'rgba(90,60,60,.22)'}`,
            `--dmb-note-scale:${getNoteFontScale()}`
        ].join(';');

        // 当月每篇日记按本地日期归到具体某天（与书架按 createdAt 分月保持一致）
        const byDay = {};
        const monthEntries = [];
        (char.roleDiaries || []).forEach(j => {
            if (!j) return;
            let d = new Date(j.createdAt);
            if (isNaN(d.getTime()) && j.day) d = new Date(`${j.day}T12:00:00`);
            if (isNaN(d.getTime())) return;
            if (d.getFullYear() === year && d.getMonth() + 1 === month) {
                const day = d.getDate();
                (byDay[day] = byDay[day] || []).push(j);
                monthEntries.push({ journal: j, date: d });
            }
        });
        monthEntries.sort((a, b) => a.date.getTime() - b.date.getTime());
        // Diary 页右上角标注当月第一篇日记是在第几号写的（空月用 --）
        const notesDayLabel = monthEntries.length ? dmbPad2(monthEntries[0].date.getDate()) : '--';

        const daysInMonth = new Date(year, month, 0).getDate();
        const firstDow = new Date(year, month - 1, 1).getDay(); // 0 = 周日
        const lead = (firstDow + 6) % 7;                        // 周一为第一列
        const weekRows = Math.ceil((lead + daysInMonth) / 7);

        let weeksHtml = '';
        for (let r = 0; r < weekRows; r++) {
            let cells = '';
            for (let c = 0; c < 7; c++) {
                const dayNum = r * 7 + c - lead + 1;
                const valid = dayNum >= 1 && dayNum <= daysInMonth;
                const list = valid ? (byDay[dayNum] || []) : [];
                const dateTxt = valid ? `${dmbPad2(month)}/${dmbPad2(dayNum)}` : '';
                let stampHtml = '';
                if (list.length) {
                    const seed = `${ym}-${dayNum}-${list[0].id || list[0].title || ''}`;
                    const emoji = dmbStampEmoji(seed);
                    const rot = (dmbHash(`${ym}-${dayNum}`) % 9) - 4;
                    stampHtml = `<span class="dmb-stamp" style="--dmb-rot:${rot}deg" aria-label="已写日记">${emoji}</span>`;
                }
                cells += `<div class="dmb-cell${valid ? '' : ' is-blank'}">` +
                    `<div class="dmb-date-row">${dateTxt ? `<span class="dmb-date">${dateTxt}</span>` : ''}</div>` +
                    `<div class="dmb-stamp-area">${stampHtml}</div></div>`;
            }
            weeksHtml += `<div class="dmb-week">${cells}</div>`;
        }

        let diaryCount = 0, wordCount = 0;
        Object.keys(byDay).forEach(k => {
            byDay[k].forEach(j => {
                diaryCount++;
                if (j && j.content) {
                    const plain = (typeof odDiaryPlainText === 'function')
                        ? odDiaryPlainText(j.content)
                        : String(j.content).replace(/\{\{\s*(?:生气|黑线|困|感叹号|问号)\s*\}\}/g, '');
                    wordCount += plain.replace(/\s+/g, '').length;
                }
            });
        });
        // 本月最长连续记录天数（按自然日连续，不把“总篇数/总天数”重复当成一项）
        let maxStreak = 0, curStreak = 0;
        for (let d = 1; d <= daysInMonth; d++) {
            if (byDay[d] && byDay[d].length) {
                curStreak++;
                if (curStreak > maxStreak) maxStreak = curStreak;
            } else {
                curStreak = 0;
            }
        }

        const notesEntriesHtml = monthEntries.map(({ journal: j, date: d }) => {
            const raw = (j.content != null && String(j.content).trim()) ? String(j.content) : String(j.title || '');
            const text = raw.replace(/\r\n/g, '\n').trim();
            if (!text) return '';
            const dateLabel = `${d.getMonth() + 1}/${d.getDate()}`;
            const noteHtml = (typeof odRenderDiaryTextHTML === 'function') ? odRenderDiaryTextHTML(text) : esc(text);
            return `
                <div class="dmb-note-item">
                    <div class="dmb-note-date">${dateLabel}</div>
                    <div class="dmb-note-text">${noteHtml}</div>
                </div>`;
        }).join('');
        const notesBodyHtml = notesEntriesHtml || '<div class="dmb-notes-empty">这个月还没有日记</div>';

        return `
        <div class="dmb-book dmb-cover-${esc(pal.pattern || 'plaid')} dmb-page-${esc(pageStyle)}" data-ym="${esc(ym)}" data-od-pattern="${esc(pal.pattern || 'plaid')}" data-page-style="${esc(pageStyle)}" style="${esc(palStyle)}">
            <div class="dmb-cover" aria-hidden="true"></div>
            <div class="dmb-pages" aria-hidden="true"></div>
            <div class="dmb-left-page" aria-hidden="true"></div>
            <div class="dmb-seam" aria-hidden="true"></div>
            ${pageStackHtml}
            ${binderLayerHtml}
            <div class="dmb-leaf dmb-stats-leaf" data-leaf="0" style="z-index:100">
                <div class="dmb-right-page dmb-stats-page">
                    <div class="dmb-mb-head">
                        <div class="dmb-mb-title">${esc(monthCn)}</div>
                        <div class="dmb-mb-month"><span class="dmb-mb-word">month</span><span class="dmb-mb-slash">/</span><span class="dmb-mb-num">${dmbPad2(month)}</span></div>
                    </div>
                    <div class="dmb-cal" role="grid" aria-label="${year}年${month}月日记日历">
                        <div class="dmb-cal-head">${DMB_WEEK_HEADS.map(t => `<div class="dmb-cal-hcell">${t}</div>`).join('')}</div>
                        <div class="dmb-cal-body">${weeksHtml}</div>
                    </div>
                    <div class="dmb-summary">
                        <div class="dmb-sum-left">
                            <span class="dmb-sum-year">${year}</span>
                            <span class="dmb-sum-month">${dmbPad2(month)}</span>
                            <span class="dmb-sum-unit">月</span>
                        </div>
                        <div class="dmb-sum-right">
                            <div class="dmb-sum-title">这个月他一共记录：</div>
                            <div class="dmb-sum-stats">
                                <span class="dmb-stat"><b>${diaryCount}</b><i>篇</i></span>
                                <span class="dmb-stat"><b>${wordCount}</b><i>字</i></span>
                                <span class="dmb-stat"><i class="dmb-stat-pre">最长连记</i><b>${maxStreak}</b><i>天</i></span>
                            </div>
                        </div>
                    </div>
                    <div class="dmb-dots" aria-hidden="true"></div>
                    <button type="button" class="dmb-next-hotspot" aria-label="下一页"></button>
                </div>
                <div class="dmb-page-back" aria-hidden="true"></div>
            </div>
            <div class="dmb-leaf dmb-notes-leaf" data-leaf="1" style="z-index:99">
                <div class="dmb-right-page dmb-notes-page" aria-hidden="true">
                    <div class="dmb-mb-head dmb-notes-head">
                        <div class="dmb-notes-title">Diary</div>
                        <div class="dmb-mb-month"><span class="dmb-mb-word">日</span><span class="dmb-mb-slash">/</span><span class="dmb-mb-num">${notesDayLabel}</span></div>
                    </div>
                    <div class="dmb-notes-scroll">${notesBodyHtml}</div>
                    <span class="dmb-notes-cat" aria-hidden="true">
                        <svg viewBox="0 0 32 28" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M5.6 10.6 L4.3 4.3 L10.5 7.3 C12.2 6.6 14.1 6.2 16 6.2 C17.9 6.2 19.8 6.6 21.5 7.3 L27.7 4.3 L26.4 10.6 C27.8 12.6 28.5 15 28.5 17.5 C28.5 22.9 23 26.1 16 26.1 C9 26.1 3.5 22.9 3.5 17.5 C3.5 15 4.2 12.6 5.6 10.6 Z"/>
                            <circle cx="11.8" cy="16.2" r="1" fill="currentColor" stroke="none"/>
                            <circle cx="20.2" cy="16.2" r="1" fill="currentColor" stroke="none"/>
                            <path d="M15.2 19.4 L16.8 19.4 L16 20.4 Z" fill="currentColor" stroke="none"/>
                            <path d="M16 20.4 C15.4 21.5 14.3 21.7 13.7 21.2 M16 20.4 C16.6 21.5 17.7 21.7 18.3 21.2"/>
                        </svg>
                    </span>
                    <button type="button" class="dmb-next-hotspot" aria-label="下一页"></button>
                </div>
                <div class="dmb-page-back" aria-hidden="true"></div>
            </div>
        </div>`;
    }

    // 把当月日记按版面高度真正分成一页页：单篇写满就续到下一页，一篇结束后另一篇从新页开始
    function dmbPaginateBook(stage, char, ym) {
        const book = stage && stage.querySelector('.dmb-book');
        if (!book || !char) return;
        const firstLeaf = book.querySelector('.dmb-notes-leaf');
        const firstPage = firstLeaf && firstLeaf.querySelector('.dmb-notes-page');
        const scroll = firstPage && firstPage.querySelector('.dmb-notes-scroll');
        const head = firstPage && firstPage.querySelector('.dmb-notes-head');
        const cat = firstPage && firstPage.querySelector('.dmb-notes-cat');
        if (!scroll) return;
        scroll.innerHTML = '';
        const H = scroll.clientHeight;
        if (!(H > 0)) return;

        const parts = String(ym || '').split('-');
        const year = parseInt(parts[0], 10) || new Date().getFullYear();
        const month = Math.max(1, Math.min(12, parseInt(parts[1], 10) || (new Date().getMonth() + 1)));
        const entries = [];
        (char.roleDiaries || []).forEach(j => {
            if (!j) return;
            let d = new Date(j.createdAt);
            if (isNaN(d.getTime()) && j.day) d = new Date(`${j.day}T12:00:00`);
            if (isNaN(d.getTime())) return;
            if (d.getFullYear() === year && d.getMonth() + 1 === month) entries.push({ journal: j, date: d });
        });
        entries.sort((a, b) => a.date.getTime() - b.date.getTime());

        const renderHtml = (text) => (typeof odRenderDiaryTextHTML === 'function') ? odRenderDiaryTextHTML(text) : esc(text);
        const meas = document.createElement('div');
        const fits = (text, dateLabel, first) => {
            const dateHtml = (first && dateLabel) ? `<div class="dmb-note-date">${esc(dateLabel)}</div>` : '';
            meas.className = 'dmb-note-item' + (first ? '' : ' is-cont');
            meas.innerHTML = dateHtml + `<div class="dmb-note-text">${renderHtml(text)}</div>`;
            if (meas.parentNode !== scroll) { scroll.innerHTML = ''; scroll.appendChild(meas); }
            return meas.getBoundingClientRect().height <= H + 0.5;
        };

        const pages = [];
        entries.forEach(({ journal: j, date: d }) => {
            const raw = (j.content != null && String(j.content).trim()) ? String(j.content) : String(j.title || '');
            const text = raw.replace(/\r\n/g, '\n').trim();
            if (!text) return;
            const dateLabel = `${d.getMonth() + 1}/${d.getDate()}`;
            const units = (typeof odDiarySplitUnits === 'function') ? odDiarySplitUnits(text) : Array.from(text);
            let start = 0, first = true;
            while (start < units.length) {
                const rest = units.length - start;
                const slice = (k) => units.slice(start, start + k).join('');
                if (fits(slice(rest), dateLabel, first)) {
                    pages.push({ dateLabel, first, html: renderHtml(slice(rest)) });
                    break;
                }
                let lo = 1, hi = rest - 1, best = 1;
                while (lo <= hi) {
                    const mid = (lo + hi) >> 1;
                    if (fits(slice(mid), dateLabel, first)) { best = mid; lo = mid + 1; } else hi = mid - 1;
                }
                let k = best;
                if (k < rest) {
                    const isWord = ch => /[A-Za-z0-9]/.test(ch || '');
                    if (isWord(units[start + k - 1]) && isWord(units[start + k])) {
                        let j2 = k;
                        while (j2 > 1 && isWord(units[start + j2 - 1])) j2--;
                        if (j2 > 0 && j2 >= k - 30 && fits(slice(j2), dateLabel, first)) k = j2;
                    }
                }
                pages.push({ dateLabel, first, html: renderHtml(slice(k)) });
                start += k;
                first = false;
            }
        });

        const headHtml = head ? head.outerHTML : `<div class="dmb-mb-head dmb-notes-head"><div class="dmb-notes-title">Diary</div><div class="dmb-mb-month"><span class="dmb-mb-word">日</span><span class="dmb-mb-slash">/</span><span class="dmb-mb-num">--</span></div></div>`;
        const catHtml = cat ? cat.outerHTML : '';
        const finalPages = pages.length ? pages : [null];
        const buildLeaf = (pg, idx) => {
            const leaf = document.createElement('div');
            leaf.className = 'dmb-leaf dmb-notes-leaf';
            leaf.dataset.leaf = String(idx + 1);
            const bodyHtml = pg
                ? `<div class="dmb-note-item${pg.first ? '' : ' is-cont'}">${pg.first ? `<div class="dmb-note-date">${esc(pg.dateLabel)}</div>` : ''}<div class="dmb-note-text">${pg.html}</div></div>`
                : '<div class="dmb-notes-empty">这个月还没有日记</div>';
            const isLast = idx === finalPages.length - 1;
            leaf.innerHTML = `
                <div class="dmb-right-page dmb-notes-page" aria-hidden="true">
                    ${headHtml}
                    <div class="dmb-notes-scroll">${bodyHtml}</div>
                    ${catHtml}
                    ${isLast ? '' : '<button type="button" class="dmb-next-hotspot" aria-label="下一页"></button>'}
                </div>
                <div class="dmb-page-back" aria-hidden="true"></div>`;
            return leaf;
        };
        Array.prototype.slice.call(book.querySelectorAll('.dmb-notes-leaf')).forEach(el => el.remove());
        const frag = document.createDocumentFragment();
        finalPages.forEach((pg, idx) => frag.appendChild(buildLeaf(pg, idx)));
        book.appendChild(frag);
        if (window.DiaryPaperFlip && typeof window.DiaryPaperFlip.setSpread === 'function') {
            window.DiaryPaperFlip.setSpread(book, 0);
        } else {
            book.classList.remove('is-flipped', 'is-last-page');
            book.dataset.cur = '0';
            Array.prototype.slice.call(book.querySelectorAll('.dmb-leaf')).forEach((lf, i) => {
                lf.classList.toggle('is-left', false);
                lf.classList.toggle('is-current', i === 0);
                lf.style.zIndex = i === 0 ? '100' : String(100 - i);
            });
        }
        if (stage.__dpf) stage.__dpf.ready = false;   // 纸页数量变了，交给 prepare 重新生成整本贴图
    }

    function dmbCssTurn(book, cur) {
        const leaves = Array.prototype.slice.call(book.querySelectorAll('.dmb-leaf'));
        if (!book || cur >= leaves.length - 1) return;
        const leaf = leaves[cur];
        if (!leaf || book.classList.contains('is-turning')) return;
        book.classList.add('is-turning');
        leaf.classList.add('is-left');
        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            book.classList.remove('is-turning');
            if (window.DiaryPaperFlip && typeof window.DiaryPaperFlip.setSpread === 'function') window.DiaryPaperFlip.setSpread(book, cur + 1);
        };
        const onEnd = (e) => {
            if (e.target !== leaf || e.propertyName !== 'transform') return;
            leaf.removeEventListener('transitionend', onEnd);
            finish();
        };
        leaf.addEventListener('transitionend', onEnd);
        setTimeout(finish, 1100);
    }

    function initMonthBookPage() {
        if (dmbBound) return;
        const screen = document.getElementById('diary-month-book-screen');
        if (!screen) return;
        dmbBound = true;
        const back = document.getElementById('dmb-back-btn');
        if (back) back.addEventListener('click', () => {
            window.__isBackNavigation = true;
            if (typeof switchScreen === 'function') switchScreen('diary-screen');
            setTimeout(() => { if (daCarousel && typeof daCarousel.recenter === 'function') daCarousel.recenter(); }, 60);
        });
        // 翻页：盖章页右下角热区翻到第一页 Diary；之后点击 Diary 纸页（或右下角/拖拽）继续翻下一页
        screen.addEventListener('click', (ev) => {
            const hot = ev.target.closest && ev.target.closest('.dmb-next-hotspot');
            const notesPage = !hot && ev.target.closest && ev.target.closest('.dmb-notes-page');
            if (!hot && !notesPage) return;
            const book = (hot || notesPage).closest('.dmb-book');
            if (!book || book.classList.contains('is-turning') || book.classList.contains('is-glflipping')) return;
            const cur = (window.DiaryPaperFlip && typeof window.DiaryPaperFlip.getSpread === 'function')
                ? window.DiaryPaperFlip.getSpread(book)
                : (parseInt(book.dataset.cur, 10) || 0);
            const leaves = book.querySelectorAll('.dmb-leaf');
            if (cur >= leaves.length - 1) return;
            // 优先交给 WebGL2 物理翻页（paper-flipbook）；不可用/未准备好时走下面原来的 CSS 翻页兜底
            if (window.DiaryPaperFlip && window.DiaryPaperFlip.turn(book, ev)) return;
            dmbCssTurn(book, cur);
        });
    }

    function openMonthBook(charId, ym) {
        const c = (db.characters || []).find(x => x.id === charId);
        if (!c || !ym) return;
        initMonthBookPage();
        const screen = document.getElementById('diary-month-book-screen');
        if (!screen) return;
        const parts = String(ym).split('-');
        const year = parseInt(parts[0], 10) || new Date().getFullYear();
        const month = parseInt(parts[1], 10) || (new Date().getMonth() + 1);
        const titleEl = document.getElementById('dmb-title');
        if (titleEl) titleEl.textContent = `${String(year).slice(-2)}年${month}月`;
        const stage = document.getElementById('dmb-stage');
        if (stage) stage.innerHTML = buildMonthBookHTML(c, ym);
        screen.dataset.charId = charId;
        screen.dataset.ym = ym;
        // 这个角色的「日记字体」也套到整本书页上（盖章页 + Notes 页；表情章保持 emoji）
        let hadJFont = false;
        if (stage) {
            const bookEl = stage.querySelector('.dmb-book');
            const jName = (typeof getJournalFontName === 'function') ? getJournalFontName(charId) : '';
            const jFamily = (jName && typeof getPresetFontFamily === 'function') ? getPresetFontFamily(jName) : '';
            if (bookEl) {
                if (jFamily) {
                    bookEl.classList.add('dmb-has-jfont');
                    bookEl.style.setProperty('--dmb-jfont', jFamily);
                } else {
                    bookEl.classList.remove('dmb-has-jfont');
                    bookEl.style.removeProperty('--dmb-jfont');
                }
            }
            stage.__dmbFontPending = !!jName;
            hadJFont = !!jName;
        }
        if (typeof switchScreen === 'function') switchScreen('diary-month-book-screen');
        // 按纸页实际可用高度把当月日记分页（每篇从新一页开始，写满自动续下一页）
        if (stage) {
            try { dmbPaginateBook(stage, c, ym); } catch (e) { console.warn('[diary paginate]', e); }
        }
        // 页面转场结束后把盖章页 / Notes 页画成贴图，用户点右下角直接走 WebGL2 物理翻页
        if (window.DiaryPaperFlip && stage) {
            if (screen._dmbPaperTimer) clearTimeout(screen._dmbPaperTimer);
            const openToken = (stage.__dmbOpenToken = (stage.__dmbOpenToken || 0) + 1);
            const fontReady = (typeof ensureJournalFontReady === 'function')
                ? Promise.resolve(ensureJournalFontReady(charId)).catch(() => '')
                : Promise.resolve('');
            let fontReprepared = false;
            fontReady.then(() => {
                if (openToken !== stage.__dmbOpenToken) return;
                stage.__dmbFontPending = false;
                if (!screen.classList.contains('active') || document.getElementById('dmb-stage') !== stage) return;
                const st = stage.__dpf;
                const curBook = stage.querySelector('.dmb-book');
                if (!curBook) return;
                const cur = (typeof window.DiaryPaperFlip.getSpread === 'function') ? window.DiaryPaperFlip.getSpread(curBook) : 0;
                if (cur !== 0 || curBook.classList.contains('is-glflipping') || curBook.classList.contains('is-turning')) return;
                if (st && (st.busy || st.dragging)) return;
                // 角色日记字体加载完后按真实字体重排分页；已经用回退字体生成过贴图的话重画一次
                if (hadJFont) {
                    try { dmbPaginateBook(stage, c, ym); } catch (e) { console.warn('[diary paginate]', e); }
                }
                if (st && st.ready && st.builtBeforeFont) {
                    try { window.DiaryPaperFlip.prepare(stage); fontReprepared = true; } catch (e) { console.warn(e); }
                }
            });
            screen._dmbPaperTimer = setTimeout(() => {
                screen._dmbPaperTimer = 0;
                const run = () => {
                    if (openToken !== stage.__dmbOpenToken || fontReprepared) return;
                    if (screen.classList.contains('active') && document.getElementById('dmb-stage') === stage) {
                        try { window.DiaryPaperFlip.prepare(stage); } catch (e) { console.warn(e); }
                    }
                };
                if (stage.__dmbFontPending) fontReady.then(run); else run();
            }, 360);
        }
    }

    /* ---------- 主渲染 ---------- */
    function renderDiaryApp() {
        const mount = document.getElementById('diary-bookshelf');
        if (!mount) return;
        seedTestData();

        const char = resolveCurrentChar();
        updateCharBtn(char);
        const diaActions = document.getElementById('diary-char-actions');
        if (diaActions) diaActions.style.display = char ? 'flex' : 'none';
        mount.innerHTML = '';
        daCarousel = null;

        if (!char) {
            mount.innerHTML = `
                <div class="od-page">
                    <div class="od-empty-hint">还没有角色</div>
                </div>`;
            return;
        }

        // 右上角写日记 / 日记设置按当前切换到的角色生效
        currentChatId = char.id;
        currentChatType = 'private';

        const journals = char.roleDiaries || [];
        if (getShelfLayout() === 'carousel' && journals.length) {
            const page = buildCarouselBookshelf(char, journals);
            mount.appendChild(page);
            initCarousel(page, char);
        } else {
            mount.appendChild(buildBookshelf(char, journals));
        }
    }

    /* 书架交互（挂载点持久，只绑一次） */
    let shelfBound = false;
    let daSuppressBookClick = false; // 长按换封面松手后吞掉紧跟着的 click
    function bindShelf() {
        if (shelfBound) return;
        const mount = document.getElementById('diary-bookshelf');
        if (!mount) return;
        shelfBound = true;
        mount.addEventListener('click', async (e) => {
            // 长按换封面松手后，吞掉紧跟着的 click（避免误进书）
            if (daSuppressBookClick) { daSuppressBookClick = false; return; }
            const book = e.target.closest('.od-book');
            if (book) {
                // 居中翻阅：点旁边露出半边的书先把那本滑到正中，点正中大书才打开
                const carItem = book.closest('.od-carousel-item');
                if (carItem && daCarousel && daCarousel.carousel.contains(carItem)) {
                    const idx = daCarousel.items.indexOf(carItem);
                    if (idx >= 0 && idx !== daCarousel.activeIndex) {
                        daCarousel.scrollToIndex(idx, true);
                        return;
                    }
                    openMonthBook(currentDiaryCharId, book.dataset.ym);
                    return;
                }
                openDiaryMonth(currentDiaryCharId, book.dataset.ym);
                return;
            }
        });
        // 长按书籍换封面：按住 ~0.5s 后松手切换下一个封面颜色
        mount.addEventListener('pointerdown', (e) => {
            const book = e.target.closest('.od-book');
            if (!book) return;
            let longFired = false;
            book.classList.add('od-pressing');
            const x0 = e.clientX, y0 = e.clientY;
            const cancelPress = () => {
                timer && clearTimeout(timer);
                timer = null;
                book.classList.remove('od-pressing');
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                window.removeEventListener('pointercancel', cancelPress);
            };
            const move = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 12) cancelPress(); };
            const up = async (ev) => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                window.removeEventListener('pointercancel', cancelPress);
                timer && clearTimeout(timer);
                timer = null;
                book.classList.remove('od-pressing');
                if (longFired && ev.target.closest('.od-book') === book) {
                    daSuppressBookClick = true;
                    setTimeout(() => { daSuppressBookClick = false; }, 400); // 兜底自动复位
                    const char = (db.characters || []).find(c => c.id === currentDiaryCharId);
                    if (char && typeof odCycleCover === 'function') {
                        await odCycleCover(char, book.dataset.ym);
                        renderDiaryApp();
                    }
                }
                longFired = false;
            };
            let timer = setTimeout(() => { longFired = true; }, 480);
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
            window.addEventListener('pointercancel', cancelPress);
        });
    }

    /* ---------- 下拉切换角色菜单 ---------- */
    function ensureCharMenu(menuId, screenId) {
        let menu = document.getElementById(menuId);
        if (!menu) {
            menu = document.createElement('div');
            menu.className = 'journal-char-menu';
            menu.id = menuId;
            const screen = document.getElementById(screenId);
            if (screen) screen.appendChild(menu);
        }
        return menu;
    }

    function renderCharMenuInto(menu, mode) {
        const chars = sortedChars();
        if (!chars.length) {
            menu.innerHTML = '<div style="padding:16px;text-align:center;font-size:calc(12px * var(--app-font-scale, 1));color:#9a948c;">还没有角色</div>';
            return;
        }
        menu.innerHTML = chars.map(c => {
            const count = (c.roleDiaries || []).length;
            const avatar = c.avatar ? `<img src="${esc(c.avatar)}" alt="">` : '<span class="jcm-avatar-empty"></span>';
            const curId = (mode === 'switch') ? (currentChatType === 'private' ? currentChatId : null) : currentDiaryCharId;
            const cur = c.id === curId ? ' current' : '';
            const check = cur ? '<svg class="jcm-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : '';
            return `<button type="button" class="journal-char-menu-item${cur}" data-char-id="${esc(c.id)}">${avatar}` +
                `<span class="jcm-name">${esc(charDisplayName(c))}</span>` +
                `<span class="jcm-count">${count} 篇</span>${check}</button>`;
        }).join('');
        menu.querySelectorAll('.journal-char-menu-item').forEach(item => {
            item.addEventListener('click', () => {
                const charId = item.dataset.charId;
                if (mode === 'switch') {
                    switchDiaryChar(charId);
                } else {
                    currentDiaryCharId = charId;
                    renderDiaryApp(); // 原地刷新书架，不跳页
                    if (mode === 'bookstyle') renderBookStylePage();
                }
                closeCharMenu();
            });
        });
    }

    function openCharMenu(menuId, screenId, mode) {
        const menu = ensureCharMenu(menuId, screenId);
        renderCharMenuInto(menu, mode);
        menu.classList.add('open');
    }

    function closeCharMenu() {
        document.querySelectorAll('.journal-char-menu.open').forEach(m => m.classList.remove('open'));
    }

    /* ---------- 全屏日记美化页：日记本样式（按角色列出每个月日记本，右边下拉切换样式） ---------- */
    const DBS_STYLE_NAMES = ['橄榄格纹', '樱粉维希格', '雾蓝格纹', '奶油黄格纹', '蜜桃维希格', '薄荷维希格', '豹纹'];
    let bookStyleBound = false;

    function dbsStyleCount() {
        const src = (typeof OD_PALETTES !== 'undefined' && Array.isArray(OD_PALETTES)) ? OD_PALETTES : null;
        return src ? src.length : DBS_STYLE_NAMES.length;
    }
    function dbsStyleName(idx) {
        const n = dbsStyleCount();
        const i = ((parseInt(idx, 10) || 0) % n + n) % n;
        return DBS_STYLE_NAMES[i] || ('样式' + (i + 1));
    }
    function dbsStyleColor(idx) {
        const src = (typeof OD_PALETTES !== 'undefined' && Array.isArray(OD_PALETTES)) ? OD_PALETTES : null;
        const n = dbsStyleCount();
        const i = ((parseInt(idx, 10) || 0) % n + n) % n;
        return (src && src[i] && src[i].cover) || '#b7b28a';
    }
    function dbsGroupsForChar(char) {
        const byMonth = {};
        (char.roleDiaries || []).forEach(j => {
            if (!j) return;
            const d = new Date(j.createdAt);
            if (isNaN(d.getTime())) return;
            const ym = `${d.getFullYear()}-${d.getMonth() + 1}`;
            (byMonth[ym] = byMonth[ym] || []).push(j);
        });
        return Object.keys(byMonth).sort((a, b) => {
            const [ay, am] = a.split('-').map(Number), [by2, bm] = b.split('-').map(Number);
            return (by2 - ay) || (bm - am);
        }).map(ym => ({ ym, count: byMonth[ym].length }));
    }
    function buildBookStylePageHTML(char) {
        const groups = char ? dbsGroupsForChar(char) : [];
        if (!groups.length) return '<div class="dbs-empty">还没有日记哦~</div>';
        const optsHtml = (cur) => Array.from({ length: dbsStyleCount() }, (_, i) =>
            `<option value="${i}"${i === cur ? ' selected' : ''}>${esc(dbsStyleName(i))}</option>`).join('');
        // 按年份归组：年份只显示一次，点年份折叠/展开下面有写日记的月份
        const years = [];
        groups.forEach(g => {
            const parts = String(g.ym).split('-');
            const y = parts[0], m = parseInt(parts[1], 10);
            let yg = years.find(x => x.year === y);
            if (!yg) { yg = { year: y, months: [] }; years.push(yg); }
            yg.months.push({ ym: g.ym, m });
        });
        const yearsHtml = years.map(({ year, months }, yIdx) => {
            const isOpen = yIdx === 0; // 最近（最新）的年份默认展开，其余年份默认收起
            const rows = months.map(({ ym, m }) => {
                const cur = (typeof odCoverIdx === 'function') ? odCoverIdx(char, ym) : 0;
                const idx = ((cur % dbsStyleCount()) + dbsStyleCount()) % dbsStyleCount();
                return `
                    <div class="dbs-row" data-ym="${esc(ym)}">
                        <div class="dbs-month">${m}月</div>
                        <label class="dbs-select-wrap" style="--dbs-dot:${dbsStyleColor(idx)}">
                            <span class="dbs-dot" aria-hidden="true"></span>
                            <select class="dbs-select" aria-label="${year}年${m}月的日记本样式">${optsHtml(idx)}</select>
                            <svg class="dbs-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                        </label>
                    </div>`;
            }).join('');
            return `
                <div class="dbs-year${isOpen ? '' : ' is-collapsed'}" data-year="${esc(year)}">
                    <button type="button" class="dbs-year-head" aria-expanded="${isOpen ? 'true' : 'false'}">
                        <span class="dbs-year-label">${esc(year)}年</span>
                        <svg class="dbs-year-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                    </button>
                    <div class="dbs-year-body">${rows}</div>
                </div>`;
        }).join('');
        return `<div class="dbs-years">${yearsHtml}</div>`;
    }
    function renderBookStylePage() {
        const char = resolveCurrentChar();
        const screen = document.getElementById('diary-book-style-screen');
        const mount = document.getElementById('dbs-content');
        updateDbsCharBtn(char);
        if (screen) screen.dataset.charId = char ? char.id : '';
        if (mount) mount.innerHTML = buildBookStylePageHTML(char);
    }
    function initBookStylePage() {
        if (bookStyleBound) return;
        const screen = document.getElementById('diary-book-style-screen');
        if (!screen) return;
        bookStyleBound = true;
        const back = document.getElementById('dbs-back-btn');
        if (back) back.addEventListener('click', () => {
            if (typeof switchScreen === 'function') switchScreen('diary-beautify-screen');
            syncDiaryBeautifyUI();
        });
        const charBtn = document.getElementById('dbs-char-btn');
        if (charBtn) charBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const menu = document.getElementById('dbs-char-menu');
            if (menu && menu.classList.contains('open')) closeCharMenu();
            else openCharMenu('dbs-char-menu', 'diary-book-style-screen', 'bookstyle');
        });
        const mount = document.getElementById('dbs-content');
        if (mount) {
            mount.addEventListener('click', (e) => {
                const head = e.target.closest('.dbs-year-head');
                if (!head) return;
                const yearBox = head.closest('.dbs-year');
                if (!yearBox) return;
                const collapsed = yearBox.classList.toggle('is-collapsed');
                head.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            });
            mount.addEventListener('change', (e) => {
                const sel = e.target.closest('.dbs-select');
                if (!sel) return;
                const row = sel.closest('.dbs-row');
                if (!row) return;
                const char = (db.characters || []).find(c => c.id === screen.dataset.charId);
                const ym = row.dataset.ym;
                const idx = parseInt(sel.value, 10);
                if (!char || !ym || isNaN(idx)) return;
                char.diaryCovers = char.diaryCovers || {};
                char.diaryCovers[ym] = idx;
                const wrap = row.querySelector('.dbs-select-wrap');
                if (wrap) wrap.style.setProperty('--dbs-dot', dbsStyleColor(idx));
                try { if (typeof saveData === 'function') saveData(); } catch (e2) {}
            });
        }
    }
    function openBookStylePage() {
        initBookStylePage();
        renderBookStylePage();
        if (typeof switchScreen === 'function') switchScreen('diary-book-style-screen');
    }

    /* ---------- 全屏日记设置页（原日记美化 + 原日记设置） ---------- */
    let beautifyBound = false;
    let beautifyDraft = null; // 当前显示中的设置：{ shelfLayout: 'timeline' | 'carousel', noteFontScale: number }
    let dbAutoCharId = null;

    function dbAutoCurrentChar() {
        const id = dbAutoCharId || currentDiaryCharId || currentChatId;
        return (db.characters || []).find(c => c.id === id) || resolveCurrentChar();
    }
    function dbAutoState(char) {
        const c = char || dbAutoCurrentChar();
        if (!c) return null;
        if (!c.autoJournal || typeof c.autoJournal !== 'object') {
            c.autoJournal = { enabled: false, mode: 'daily', days: [] };
        }
        if (!c.autoJournal.mode) c.autoJournal.mode = 'daily';
        if (!Array.isArray(c.autoJournal.days)) c.autoJournal.days = [];
        return c.autoJournal;
    }
    function dbAutoRender() {
        const c = dbAutoCurrentChar();
        if (!c) return;
        const s = dbAutoState(c);
        const sw = document.getElementById('db-auto-switch');
        const emojiSw = document.getElementById('db-auto-emoji-switch');
        const freqArea = document.getElementById('db-auto-freq-area');
        const daysGrid = document.getElementById('db-days-grid');
        if (sw) sw.checked = !!s.enabled;
        if (emojiSw) emojiSw.checked = !!c.diaryEmojiEnabled;
        if (freqArea) freqArea.style.display = s.enabled ? 'block' : 'none';
        document.querySelectorAll('#diary-beautify-screen .db-freq-pill').forEach(p => {
            p.classList.toggle('on', p.dataset.mode === s.mode);
        });
        if (daysGrid) {
            daysGrid.style.display = s.mode === 'custom' ? 'grid' : 'none';
            daysGrid.querySelectorAll('.od-day-chip').forEach(ch => {
                ch.classList.toggle('on', (s.days || []).includes(+ch.dataset.day));
            });
        }
    }
    function initDbAutoControls() {
        const daysGrid = document.getElementById('db-days-grid');
        if (daysGrid && !daysGrid.childElementCount) {
            for (let d = 1; d <= 31; d++) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'od-day-chip';
                b.textContent = d;
                b.dataset.day = d;
                daysGrid.appendChild(b);
            }
        }
        const sw = document.getElementById('db-auto-switch');
        if (sw) sw.addEventListener('change', async () => {
            const s = dbAutoState();
            if (!s) return;
            s.enabled = sw.checked;
            dbAutoRender();
            try { if (typeof saveData === 'function') await saveData(); } catch (e) {}
        });
        const emojiSw = document.getElementById('db-auto-emoji-switch');
        if (emojiSw) emojiSw.addEventListener('change', async () => {
            const c = dbAutoCurrentChar();
            if (!c) return;
            c.diaryEmojiEnabled = emojiSw.checked;
            try { if (typeof saveData === 'function') await saveData(); } catch (e) {}
        });
        document.querySelectorAll('#diary-beautify-screen .db-freq-pill').forEach(p => p.addEventListener('click', async () => {
            const s = dbAutoState();
            if (!s) return;
            s.mode = p.dataset.mode;
            if (s.mode === 'custom' && !(s.days || []).length) s.days = [1];
            dbAutoRender();
            try { if (typeof saveData === 'function') await saveData(); } catch (e) {}
        }));
        if (daysGrid) daysGrid.addEventListener('click', async (e) => {
            const chip = e.target.closest('.od-day-chip');
            if (!chip) return;
            const s = dbAutoState();
            if (!s) return;
            s.days = s.days || [];
            const d = +chip.dataset.day;
            const i = s.days.indexOf(d);
            if (i >= 0) {
                if (s.days.length > 1) s.days.splice(i, 1);
            } else {
                s.days.push(d);
            }
            s.days.sort((a, b) => a - b);
            dbAutoRender();
            try { if (typeof saveData === 'function') await saveData(); } catch (e) {}
        });
    }

    async function persistDiaryBeautify() {
        try {
            let savedNow = false;
            if (typeof persistGlobalKeysNow === 'function') savedNow = await persistGlobalKeysNow(['diaryBeautify']);
            if (!savedNow && typeof saveData === 'function') saveData();
        } catch (e) {
            try { if (typeof saveData === 'function') saveData(); } catch (e2) {}
        }
    }

    async function applyDiaryBeautifyLayout(layout) {
        const next = normalizeShelfLayout(layout);
        const settings = diaryBeautifySettings();
        const prev = settings.shelfLayout;
        settings.shelfLayout = next; // 点选即生效，不再需要右上角保存
        beautifyDraft = Object.assign({ shelfLayout: next, noteFontScale: getNoteFontScale(), pageStyle: getDiaryPageStyle() }, beautifyDraft || {}, { shelfLayout: next });
        syncDiaryBeautifyUI();
        if (prev !== next) await persistDiaryBeautify();
    }

    async function applyDiaryBeautifyPageStyle(style) {
        const next = normalizeDiaryPageStyle(style);
        const settings = diaryBeautifySettings();
        const prev = settings.pageStyle;
        settings.pageStyle = next;
        beautifyDraft = Object.assign({ shelfLayout: getShelfLayout(), noteFontScale: getNoteFontScale(), pageStyle: next }, beautifyDraft || {}, { pageStyle: next });
        syncDiaryBeautifyUI();
        if (prev !== next) await persistDiaryBeautify();
    }

    async function applyDiaryBeautifyFontScale(scale, persist) {
        const next = normalizeNoteFontScale(scale);
        const settings = diaryBeautifySettings();
        const prev = settings.noteFontScale;
        settings.noteFontScale = next;
        beautifyDraft = Object.assign({ shelfLayout: getShelfLayout(), noteFontScale: next, pageStyle: getDiaryPageStyle() }, beautifyDraft || {}, { noteFontScale: next });
        syncDiaryBeautifyUI();
        if (persist && prev !== next) await persistDiaryBeautify();
    }

    async function commitDiaryBeautifyDraft() {
        const draft = beautifyDraft || { shelfLayout: getShelfLayout(), noteFontScale: getNoteFontScale(), pageStyle: getDiaryPageStyle() };
        const settings = diaryBeautifySettings();
        settings.shelfLayout = normalizeShelfLayout(draft.shelfLayout);
        settings.noteFontScale = normalizeNoteFontScale(draft.noteFontScale);
        settings.pageStyle = normalizeDiaryPageStyle(draft.pageStyle);
        syncDiaryBeautifyUI();
        await persistDiaryBeautify();
    }

    function initDiaryBeautifyPage() {
        if (beautifyBound) return;
        const screen = document.getElementById('diary-beautify-screen');
        if (!screen) return;
        beautifyBound = true;

        screen.querySelectorAll('#db-layout-options .db-layout-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                applyDiaryBeautifyLayout(btn.dataset.layout);
            });
        });
        screen.querySelectorAll('#db-page-style-options .db-page-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                applyDiaryBeautifyPageStyle(btn.dataset.pageStyle);
            });
        });
        const fontSlider = document.getElementById('db-note-font-slider');
        if (fontSlider) {
            fontSlider.addEventListener('input', () => {
                applyDiaryBeautifyFontScale(parseInt(fontSlider.value, 10) / 100, false);
            });
            fontSlider.addEventListener('change', () => {
                applyDiaryBeautifyFontScale(parseInt(fontSlider.value, 10) / 100, true);
            });
        }
        initDbAutoControls();

        const styleEntry = document.getElementById('db-book-style-entry');
        if (styleEntry) styleEntry.addEventListener('click', openBookStylePage);

        const back = document.getElementById('diary-beautify-back-btn');
        if (back) {
            back.addEventListener('click', () => {
                beautifyDraft = null;
                if (typeof switchScreen === 'function') switchScreen('diary-screen');
                setTimeout(() => { bindShelf(); renderDiaryApp(); }, 40);
            });
        }
    }

    function syncDiaryBeautifyUI() {
        const layout = normalizeShelfLayout((beautifyDraft && beautifyDraft.shelfLayout) || getShelfLayout());
        const scale = normalizeNoteFontScale((beautifyDraft && beautifyDraft.noteFontScale != null) ? beautifyDraft.noteFontScale : getNoteFontScale());
        const pageStyle = normalizeDiaryPageStyle((beautifyDraft && beautifyDraft.pageStyle) || getDiaryPageStyle());
        const screen = document.getElementById('diary-beautify-screen');
        if (!screen) return;
        const sw = screen.querySelector('#db-layout-options');
        if (sw) sw.dataset.value = layout;
        screen.querySelectorAll('#db-layout-options .db-layout-btn').forEach(btn => {
            const on = btn.dataset.layout === layout;
            btn.classList.toggle('is-active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        const psw = screen.querySelector('#db-page-style-options');
        if (psw) psw.dataset.value = pageStyle;
        screen.querySelectorAll('#db-page-style-options .db-page-btn').forEach(btn => {
            const on = btn.dataset.pageStyle === pageStyle;
            btn.classList.toggle('is-active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        const fontRow = document.getElementById('db-note-font-row');
        if (fontRow) fontRow.style.display = layout === 'carousel' ? 'flex' : 'none';
        const fontSlider = document.getElementById('db-note-font-slider');
        if (fontSlider) {
            const pct = Math.round(scale * 100);
            fontSlider.value = pct;
            const fill = Math.max(0, Math.min(100, ((pct - 80) / 60) * 100));
            fontSlider.style.setProperty('--db-font-fill', fill + '%');
        }
        if (dbAutoCharId) dbAutoRender();
    }

    // 顶栏调色盘：日记 App 设置入口 → 全屏日记设置页
    function openDiaryBeautify() {
        initDiaryBeautifyPage();
        const cur = resolveCurrentChar();
        dbAutoCharId = cur ? cur.id : null;
        beautifyDraft = { shelfLayout: getShelfLayout(), noteFontScale: getNoteFontScale(), pageStyle: getDiaryPageStyle() };
        syncDiaryBeautifyUI();
        dbAutoRender();
        if (typeof switchScreen === 'function') switchScreen('diary-beautify-screen');
    }

    (function bindSwitchBtns() {
        // 日记 App 主页：胶囊按钮显示当前角色，下拉切换
        const mainBtn = document.getElementById('diary-char-btn');
        if (mainBtn) {
            mainBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const menu = document.getElementById('diary-char-menu');
                if (menu && menu.classList.contains('open')) closeCharMenu();
                else openCharMenu('diary-char-menu', 'diary-screen', 'app');
            });
        }
        // 日记 App 主页：调色盘按钮 → 日记美化
        const beautifyBtn = document.getElementById('diary-beautify-btn');
        if (beautifyBtn) {
            beautifyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeCharMenu();
                openDiaryBeautify();
            });
        }
        // 回忆日记页（从聊天功能集进入时）：原地切换角色
        const listBtn = document.getElementById('journal-switch-char-btn');
        if (listBtn) {
            listBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const menu = document.getElementById('journal-char-menu');
                if (menu && menu.classList.contains('open')) closeCharMenu();
                else openCharMenu('journal-char-menu', 'memory-journal-screen', 'switch');
            });
        }
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.journal-char-menu') && !e.target.closest('.diary-char-btn') && !e.target.closest('.journal-char-switch-btn')) {
                closeCharMenu();
            }
        });
    })();

    // 在日记列表页内切换角色（回忆日记页按钮用）
    function switchDiaryChar(charId) {
        const c = (db.characters || []).find(x => x.id === charId);
        if (!c) return;
        currentChatId = charId;
        currentChatType = 'private';
        const detail = document.getElementById('memory-journal-detail-screen');
        if (detail && detail.classList.contains('active') && typeof switchScreen === 'function') {
            switchScreen('memory-journal-screen');
        }
        if (typeof renderJournalList === 'function') renderJournalList();
    }

    // 每次从主屏点进日记 App 都刷新书架（日记数实时）
    document.body.addEventListener('click', (e) => {
        if (e.target.closest('.app-icon[data-target="diary-screen"], [data-home-app][data-target="diary-screen"]')) {
            setTimeout(() => { bindShelf(); renderDiaryApp(); }, 60);
        }
    });

    window.addEventListener('resize', () => {
        if (daCarousel && daCarousel.carousel && daCarousel.carousel.isConnected) daCarousel.recenter();
    });

    window.DiaryApp = {
        open: openDiaryMonth,
        openMonthBook: openMonthBook,
        openBeautify: openDiaryBeautify,
        openBookStyle: openBookStylePage,
        render: renderDiaryApp,
        renderGrid: renderDiaryApp
    };
    window.DiaryBeautify = {
        open: openDiaryBeautify,
        getLayout: getShelfLayout,
        getDraftLayout: () => normalizeShelfLayout(beautifyDraft ? beautifyDraft.shelfLayout : getShelfLayout()),
        getFontScale: getNoteFontScale,
        getDraftFontScale: () => normalizeNoteFontScale((beautifyDraft && beautifyDraft.noteFontScale != null) ? beautifyDraft.noteFontScale : getNoteFontScale()),
        getPageStyle: getDiaryPageStyle,
        getDraftPageStyle: () => normalizeDiaryPageStyle((beautifyDraft && beautifyDraft.pageStyle != null) ? beautifyDraft.pageStyle : getDiaryPageStyle()),
        setLayout: (layout) => {
            beautifyDraft = Object.assign({ shelfLayout: getShelfLayout(), noteFontScale: getNoteFontScale(), pageStyle: getDiaryPageStyle() }, beautifyDraft || {}, { shelfLayout: normalizeShelfLayout(layout) });
            syncDiaryBeautifyUI();
        },
        setFontScale: (scale) => applyDiaryBeautifyFontScale(scale, false),
        setPageStyle: (style) => applyDiaryBeautifyPageStyle(style),
        save: commitDiaryBeautifyDraft
    };
})();
