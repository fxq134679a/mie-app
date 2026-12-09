/* ============================================================
   情侣空间（CoupleSpace）· 步骤一：页面与全部入口
   -----------------------------------------------------------
   暴露：window.CoupleSpace = { open, close, refresh, bindChar }
   依赖：全局 db / saveData / db.characters / db.myPersonaPresets
   数据：db.coupleSpace = { charId, since, points }

   本步只做「页面 + 11 个功能入口 + 空间设置」，
   各入口点下去先给提示，具体功能在步骤二逐个接入。
   ============================================================ */
(function () {
    'use strict';

    var ROOT_ID = 'cps-root';
    var state = { root: null, lastFocus: null };

    var esc = function (s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
    };

    /* ---------------- 图标（线性，1.6px 描边） ---------------- */
    function svg(inner, w) {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
            'stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
    }
    var IC = {
        back: svg('<path d="M15 18l-6-6 6-6"/>'),
        gear: svg('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.1a2 2 0 1 1-2.83 2.83l-.1-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.35 1.1V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 8.6 19.4a1.7 1.7 0 0 0-1-.6 1.7 1.7 0 0 0-1.87.34l-.1.06a2 2 0 1 1-2.83-2.83l.06-.1A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.35H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 8.6a1.7 1.7 0 0 0 .6-1 1.7 1.7 0 0 0-.34-1.87l-.06-.1a2 2 0 1 1 2.83-2.83l.1.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .35-1.1V3a2 2 0 1 1 4 0v.1A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1 .6 1.7 1.7 0 0 0 1.87-.34l.1-.06a2 2 0 1 1 2.83 2.83l-.06.1A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 .6 1 1.7 1.7 0 0 0 1.1.35H21a2 2 0 1 1 0 4h-.1"/>'),
        arrow: svg('<path d="M9 5l7 7-7 7"/>'),
        heart: svg('<path d="M12 20s-7-4.4-7-9.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 7 3.6C19 15.6 12 20 12 20z"/>'),
        cal: svg('<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 3v3.5M16 3v3.5"/>'),
        diary: svg('<path d="M5 4.5h9.5A2.5 2.5 0 0 1 17 7v13H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M5 4.5v13M8.5 8.5h5M8.5 12h5"/>'),
        wish: svg('<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8h8M8 12h8M8 16h4"/>'),
        gift: svg('<rect x="3.5" y="9" width="17" height="11" rx="2.5"/><path d="M3.5 13h17M12 9v11M12 9c-1.4-3.2-4.6-4-4.6-1.6 0 1.3 4.6 1.6 4.6 1.6M12 9c1.4-3.2 4.6-4 4.6-1.6 0 1.3-4.6 1.6-4.6 1.6"/>'),
        plant: svg('<path d="M12 21V11"/><path d="M12 12c0-3.2 2.4-5 5-5 0 3-2.2 5-5 5z"/><path d="M12 14c0-2.6-2-4-4.2-4 0 2.4 1.8 4 4.2 4z"/><path d="M8 21h8"/>'),
        mail: svg('<rect x="3.5" y="6" width="17" height="13" rx="3"/><path d="M4 7.5L12 13l8-5.5"/>'),
        trophy: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5.5a2.5 2.5 0 0 0 2.5 3M16 6h2.5a2.5 2.5 0 0 1-2.5 3"/><path d="M12 13v4M8.5 20h7"/>'),
        qa: svg('<path d="M20 12a7 7 0 0 1-7 7H9l-4 3v-5.2A7 7 0 0 1 13 5a7 7 0 0 1 7 7z"/><path d="M10.4 11.2a1.6 1.6 0 1 1 2.2 1.5c-.5.3-.6.7-.6 1.2M12 15.2h.01"/>'),
        tree: svg('<path d="M12 21V12"/><path d="M12 12c-3 0-5-1.8-5-4.4C7 5 9 3.6 12 4c3-.4 5 1 5 3.6 0 2.6-2 4.4-5 4.4z"/><path d="M8.5 21h7"/>'),
        shop: svg('<path d="M5 8h14l-1 12.5H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>'),
        hand: svg('<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 12V5.5a1.5 1.5 0 0 1 3 0V12"/><path d="M14 12V7.5a1.5 1.5 0 0 1 3 0v5.5"/><path d="M8 13v-2.2a1.4 1.4 0 0 0-2.6.6l.9 3.4A6 6 0 0 0 12 19h1.5a4.5 4.5 0 0 0 4.5-4.5"/>'),
        pair: svg('<circle cx="8.2" cy="8.6" r="2.9"/><circle cx="16.4" cy="9.6" r="2.4"/><path d="M2.8 19c0-3 2.4-4.9 5.4-4.9s5.4 1.9 5.4 4.9"/><path d="M14.4 19c0-2.4 1.5-3.8 3.9-3.8 1.9 0 3.3 1.1 3.3 3.8"/>')
    };
    state.pairId = '';

    /* ---------------- 数据 ---------------- */
    function listChars() {
        try { return Array.isArray(db.characters) ? db.characters : []; } catch (e) { return []; }
    }
    function store() {
        try {
            if (!db.coupleSpace || typeof db.coupleSpace !== 'object') {
                db.coupleSpace = { charId: '', since: '', points: 0 };
            }
            if (!db.coupleSpace.charId && db.coupleWidget && db.coupleWidget.charId) {
                db.coupleSpace.charId = db.coupleWidget.charId;
            }
            if (!db.coupleSpace.since && db.coupleWidget && db.coupleWidget.since) {
                db.coupleSpace.since = db.coupleWidget.since;
            }
            return db.coupleSpace;
        } catch (e) { return { charId: '', since: '', points: 0 }; }
    }
    function persist() {
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
    }
    function findChar(id) {
        var cs = store();
        var all = listChars();
        return all.filter(function (c) { return c && c.id === (id || cs.charId); })[0] || all[0] || null;
    }
    function persona() {
        try {
            var list = (db && db.myPersonaPresets) || [];
            if (db.activePersonaId) {
                var hit = list.filter(function (p) { return p && p.id === db.activePersonaId; })[0];
                if (hit) return hit;
            }
            return list[0] || null;
        } catch (e) { return null; }
    }
    function nameOf(c) {
        if (!c) return '';
        return (c.remarkName && String(c.remarkName).trim()) || c.realName || c.name || '';
    }
    function sinceMs() {
        var cs = store();
        var raw = cs.since || (db.coupleWidget && db.coupleWidget.since) || '';
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw));
        if (m) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
        var c = findChar();
        var n = c && Number(c.friendSince || c.createdAt || 0);
        return n > 0 ? n : 0;
    }
    function daysCount() {
        var base = sinceMs();
        if (!base) return 0;
        var d = Math.floor((Date.now() - base) / 86400000) + 1;
        return d > 0 ? d : 0;
    }
    function levelInfo() {
        var d = daysCount();
        var lv = 1 + Math.floor(d / 30);
        var pct = d ? ((d % 30) / 30) * 100 : 0;
        if (pct <= 0 && d) pct = 100;
        return { lv: lv, pct: Math.max(3, Math.min(100, pct)) };
    }

    /* ---------------- 提示 ---------------- */
    var toastEl = null, toastTimer = null;
    function toast(msg) {
        try {
            if (typeof window.showToast === 'function') { window.showToast(msg); return; }
        } catch (e) { /* fall through */ }
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.className = 'cps-toast';
            document.body.appendChild(toastEl);
        }
        toastEl.textContent = msg;
        toastEl.classList.add('in');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toastEl.classList.remove('in'); }, 1800);
    }

    /* ---------------- 卡片 ---------------- */
    function card(opt) {
        return '<button class="cps-tile ' + opt.cls + '" data-act="' + esc(opt.key) + '" data-name="' + esc(opt.lbl) + '">' +
            (opt.mark ? '<span class="mark">' + esc(opt.mark) + '</span>' : '') +
            '<span style="color:' + (opt.tone || '#79a0d0') + '">' + opt.icon + '</span>' +
            '<span class="lbl">' + esc(opt.lbl) + '</span>' +
            (opt.sub ? '<span class="sub">' + esc(opt.sub) + '</span>' : '') +
            (opt.tag ? '<span class="tag">' + esc(opt.tag) + '</span>' : '') +
            '</button>';
    }

    function pill(opt) {
        return '<button class="cps-tile ' + opt.cls + '" data-act="' + esc(opt.key) + '" data-name="' + esc(opt.lbl) + '">' +
            '<span class="cps-ico' + (opt.pink ? ' pink' : '') + '" >' + opt.icon + '</span>' +
            '<span style="flex:1;min-width:0;text-align:left">' +
            '<span class="lbl" style="display:block">' + esc(opt.lbl) + '</span>' +
            (opt.sub ? '<span class="sub" style="display:block;margin-top:2px">' + esc(opt.sub) + '</span>' : '') +
            '</span>' +
            
            '</button>';
    }

    /* ---------------- 渲染 ---------------- */
    function build() {
        var root = document.createElement('div');
        root.id = ROOT_ID;
        root.innerHTML =
            '<header class="cps-head">' +
            '<button class="cps-ibtn" data-act="close" aria-label="返回">' + IC.back + '</button>' +
            '<div class="cps-title">情侣空间</div>' +
            '<button class="cps-ibtn" data-act="settings" aria-label="设置">' + IC.gear + '</button>' +
            '</header>' +
            '<div class="cps-scroll" data-scroll>' +
            '<div class="cps-hero" data-hero></div>' +
            '<div class="cps-sec"><b>牵绊日志</b><span class="chip">记录我们的点滴</span></div>' +
            '<button class="cps-rowcard" data-act="logs" data-name="牵绊日志">' +
            '<span class="cps-ico pink">' + IC.heart + '</span>' +
            '<span class="tt"><b>牵绊时光</b><span>每一页都为你写</span></span>' +
            '<span class="cps-arrow">' + IC.arrow + '</span>' +
            '</button>' +
            '<div class="cps-sec"><b>专属组件</b><span class="chip">把喜欢的，都藏在这里</span></div>' +
            '<div class="cps-grid" data-grid></div>' +
            '<button class="cps-touchpill" data-act="touch" data-name="专属贴贴">' +
            '<span class="cps-ico pink">' + IC.hand + '</span>' +
            '<span style="flex:1;min-width:0;text-align:left"><b>专属贴贴</b><span>摸摸 TA，TA 会说点什么</span></span>' +
            '<span class="cps-arrow">' + IC.arrow + '</span>' +
            '</button>' +
            '<button class="cps-pairlink" data-act="pairs">' +
            IC.pair + '<span>他们的空间</span><span class="dot">·</span><span>站在门外看一眼</span>' +
            '</button>' +
            '<div class="cps-foot"><span class="cps-script">With you</span><span class="sig">越来越好的我们</span></div>' +
            '</div>';
        document.body.appendChild(root);
        state.root = root;

        root.addEventListener('click', onTap);
        return root;
    }

    function renderGrid() {
        var grid = state.root.querySelector('[data-grid]');
        if (!grid) return;
        var g = [
            card({ cls: 'cps-ann', key: 'anniversary', lbl: '纪念日', icon: IC.cal, mark: '+1', tone: '#86a4cc' }),
            pill({ cls: 'cps-dia', key: 'diary', lbl: '交换日记', sub: '写下今天的我们', icon: IC.diary, pink: true }),
            card({ cls: 'cps-wish', key: 'wishlist', lbl: '愿望清单', icon: IC.wish, tone: '#8aa8cf' }),
            card({ cls: 'cps-gift', key: 'gifts', lbl: '礼物图鉴', icon: IC.gift, tone: '#d495a0' }),
            card({ cls: 'cps-bal', key: 'balcony', lbl: '同频阳台', icon: IC.plant, sub: '遇见同频的你', tone: '#7f9cc9' }),
            pill({ cls: 'cps-mail', key: 'mailbox', lbl: '时光信箱', sub: '给未来的一封信', icon: IC.mail }),
            card({ cls: 'cps-ach', key: 'achievements', lbl: '成就墙', icon: IC.trophy, tone: '#c9a06a' }),
            card({ cls: 'cps-mix', key: 'quiz', lbl: '默契问答', icon: IC.qa, tone: '#cf9aa3' }),
            card({ cls: 'cps-tree', key: 'treehole', lbl: '树洞', icon: IC.tree, tone: '#94a9b8' }),
            pill({ cls: 'cps-shop', key: 'bondshop', lbl: '羁绊商店', sub: '用爱兑换浪漫', icon: IC.shop, pink: true })
        ];
        grid.innerHTML = g.join('');
    }

    function renderHero() {
        var hero = state.root.querySelector('[data-hero]');
        if (!hero) return;
        var c = findChar();
        var cs = store();
        var myFace = (c && c.myAvatar) || (persona() && persona().avatar) || '';
        var taFace = (c && c.avatar) || '';
        var day = daysCount();
        var lv = levelInfo();
        var allChars = listChars();

        // 还没有绑定角色但有角色：先走「邀请」这一层
        if (!String(store().charId || '') && allChars.length) {
            var from = allChars[0];
            hero.innerHTML =
                '<div class="cps-invite">' +
                '<div class="cps-invite-face">' + ((from.avatar) ? '<img src="' + esc(from.avatar) + '" alt="">' : '<span class="ph">TA</span>') + '</div>' +
                '<div class="cps-invite-title">' + esc(nameOf(from) || 'TA') + ' 邀请你开启专属情侣空间</div>' +
                '<p class="cps-invite-desc">想和你一起开启我们的专属情侣空间，你愿意吗？</p>' +
                '<div class="cps-prow">' +
                '<button class="cps-btn sm" data-act="invite-accept" data-id="' + esc(from.id) + '">愿意</button>' +
                '<button class="cps-btn sm ghost" data-act="invite-reject">再想想</button>' +
                '</div>' +
                '</div>';
            state.root.dataset.charName = '';
            state.root.dataset.since = '';
            return;
        }

        hero.innerHTML =
            '<div class="cps-faces">' +
            '<div class="cps-face me">' + (myFace ? '<img src="' + esc(myFace) + '" alt="">' : '<span class="ph">我</span>') + '</div>' +
            '<span class="cps-heart">' + IC.heart + '</span>' +
            '<div class="cps-face ta">' + (taFace ? '<img src="' + esc(taFace) + '" alt="">' : '<span class="ph">TA</span>') + '</div>' +
            '</div>' +
            '<div class="cps-days">' +
            '<span class="num">' + (day || 0) + '</span>' +
            '<span class="en">DAYS WITH YOU</span>' +
            '<span class="cps-lv">Lv.' + lv.lv + '</span>' +
            '</div>' +
            '<div class="cps-bar"><i style="width:0%"></i></div>' +
            (c ? '' : '<div style="margin-top:10px;font-size:11.5px;color:#98a1af">还没有绑定角色 · 点右上角设置里选一个</div>');

        var bar = hero.querySelector('.cps-bar i');
        if (bar) requestAnimationFrame(function () {
            requestAnimationFrame(function () { bar.style.width = lv.pct + '%'; });
        });

        state.root.dataset.charName = nameOf(c) || '';
        state.root.dataset.since = cs.since || '';
    }

    /* ---------------- 交互 ---------------- */
    var FEATURE_HINT = {
        anniversary: '纪念日', diary: '交换日记', wishlist: '愿望清单', gifts: '礼物图鉴',
        balcony: '同频阳台', mailbox: '时光信箱', achievements: '成就墙', quiz: '默契问答',
        treehole: '树洞', bondshop: '羁绊商店', logs: '牵绊日志'
    };

    function onTap(e) {
        var el = e.target.closest('[data-act]');
        if (!el || !state.root.contains(el)) return;
        var act = el.getAttribute('data-act');
        if (act === 'close') { close(); return; }
        if (act === 'settings') { openSettings(); return; }
        if (act === 'logs') { openPage('logs', '牵绊日志'); return; }
        if (act === 'diary') { openPage('diary', '交换日记'); return; }
        if (act === 'anniversary') { openPage('anns', '纪念日'); return; }
        if (act === 'wishlist') { openPage('wishes', '愿望清单'); return; }
        if (act === 'gifts') { openPage('gifts', '礼物图鉴'); return; }
        if (act === 'mailbox') { openPage('mail', '时光信箱'); return; }
        if (act === 'achievements') { openPage('ach', '成就墙'); return; }
        if (act === 'balcony') { openPage('balcony', '同频阳台'); return; }
        if (act === 'quiz') { openPage('quiz', '默契问答'); return; }
        if (act === 'treehole') { openPage('tree', '树洞'); return; }
        if (act === 'bondshop') { openPage('shop', '羁绊商店'); return; }
        if (act === 'touch') { openPage('touch', '专属贴贴'); return; }
        if (act === 'pairs') { openPage('pairs', '他们的空间'); return; }
        if (act === 'invite-accept') {
            var st0 = store();
            st0.charId = el.getAttribute('data-id') || '';
            st0.since = dayKey();
            persist();
            renderHero();
            renderGrid();
            toast('已接受邀请 💕');
            return;
        }
        if (act === 'invite-reject') {
            toast('好，那先放在这儿');
            return;
        }
        var nm = el.getAttribute('data-name') || FEATURE_HINT[act] || '这个功能';
        toast('「' + nm + '」下一批接入');
    }

    /* ============================================================
       子页面（批次一：牵绊日志 / 交换日记 / 纪念日）
       ============================================================ */
    var pageEl = null, pageKey = '';

    function pad2(n) { return n < 10 ? '0' + n : String(n); }
    function dayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
    function parseDay(s) {
        var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || ''));
        return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : 0;
    }
    function dateText(ts) { var d = new Date(ts); return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()); }
    function uid() { return 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    function br(s) { return esc(s).replace(/\n/g, '<br>'); }

    // 补齐三个子页面用的数据结构
    function cdata() {
        var cs = store();
        if (!Array.isArray(cs.logs)) cs.logs = [];
        if (!cs.diary || typeof cs.diary !== 'object') cs.diary = {};
        if (!Array.isArray(cs.anns)) cs.anns = [];
        if (!Array.isArray(cs.wishes)) cs.wishes = [];
        if (!Array.isArray(cs.gifts)) cs.gifts = [];
        if (!Array.isArray(cs.letters)) cs.letters = [];
        if (!Array.isArray(cs.tree)) cs.tree = [];
        if (!Array.isArray(cs.quizLog)) cs.quizLog = [];
        if (!Array.isArray(cs.shopLog)) cs.shopLog = [];
        if (typeof cs.points !== 'number') cs.points = 0;
        if (!cs.touch || typeof cs.touch !== 'object') cs.touch = { date: '', count: 0, line: '' };
        if (!cs.taskClaim || typeof cs.taskClaim !== 'object') cs.taskClaim = {};
        if (!Array.isArray(cs.plantScenes)) cs.plantScenes = [];
        if (!cs.diaryStyle) cs.diaryStyle = '文艺感';
        if (!Array.isArray(cs.pairs)) cs.pairs = [];
        return cs;
    }

    function charBrief() {
        var c = findChar();
        if (!c) return { name: 'TA', persona: '' };
        return { name: nameOf(c) || 'TA', persona: String(c.persona || c.desc || c.description || '').slice(0, 600) };
    }

    /* 走项目里既有的 API 配置，和 mailbox / shop 模块同一套传输 */
    async function aiText(system, user) {
        var api = (window.db && db.apiSettings) || null;
        if (!api || !api.url || !api.key || !api.model) throw new Error('先在「设置 → API」里配好模型');
        var endpoint, headers, body;
        if (api.provider === 'gemini') {
            endpoint = api.url.replace(/\/$/, '') + '/v1beta/models/' + api.model + ':generateContent?key=' + encodeURIComponent(api.key);
            headers = { 'Content-Type': 'application/json' };
            body = JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: user }] }],
                system_instruction: { parts: [{ text: system }] },
                generationConfig: { temperature: 0.92 }
            });
        } else {
            endpoint = api.url.replace(/\/$/, '') + '/v1/chat/completions';
            headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + api.key };
            body = JSON.stringify({
                model: api.model,
                messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
                temperature: 0.92
            });
        }
        var resp = await fetch(endpoint, { method: 'POST', headers: headers, body: body });
        if (!resp.ok) throw new Error('API ' + resp.status);
        var data = await resp.json();
        if (api.provider === 'gemini') {
            var parts = ((((data.candidates || [])[0] || {}).content) || {}).parts || [];
            return parts.map(function (p) { return p.text || ''; }).join('').trim();
        }
        return String(((((data.choices || [])[0] || {}).message) || {}).content || '').trim();
    }

    function busy(btn, on) {
        if (!btn) return;
        if (!btn.dataset.txt) btn.dataset.txt = btn.textContent;
        btn.disabled = !!on;
        btn.textContent = on ? '写…' : btn.dataset.txt;
    }

    function openPage(key, title) {
        closePage(true);
        var root = state.root || document.getElementById(ROOT_ID);
        if (!root) return;
        var el = document.createElement('div');
        el.className = 'cps-page';
        el.innerHTML =
            '<header class="cps-ph">' +
            '<button class="cps-ibtn" data-p-act="back" aria-label="返回">' + IC.back + '</button>' +
            '<div class="cps-ptitle">' + esc(title) + '</div>' +
            '<span class="cps-pghost"></span>' +
            '</header>' +
            '<div class="cps-pbody">' + pageBody(key) + '</div>';
        root.appendChild(el);
        pageEl = el;
        pageKey = key;
        el.addEventListener('click', onPageClick);
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { el.classList.add('in'); });
        });
    }

    function closePage(now) {
        if (!pageEl) return;
        var el = pageEl;
        pageEl = null;
        pageKey = '';
        if (now) { if (el.parentNode) el.parentNode.removeChild(el); return; }
        el.classList.remove('in');
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 280);
    }

    function rerender() {
        if (!pageEl) return;
        var body = pageEl.querySelector('.cps-pbody');
        if (!body) return;
        var top = body.scrollTop;
        body.innerHTML = pageBody(pageKey);
        body.scrollTop = top;
    }

    function pageBody(key) {
        if (key === 'logs') return logsHtml();
        if (key === 'diary') return diaryHtml();
        if (key === 'anns') return annsHtml();
        if (key === 'wishes') return wishesHtml();
        if (key === 'gifts') return giftsHtml();
        if (key === 'mail') return mailHtml();
        if (key === 'ach') return achHtml();
        if (key === 'balcony') return balconyHtml();
        if (key === 'quiz') return quizHtml();
        if (key === 'tree') return treeHtml();
        if (key === 'shop') return shopHtml();
        if (key === 'touch') return touchHtml();
        if (key === 'pairs') return pairsHtml();
        if (key === 'pair') return pairHtml();
        return '';
    }

    /* ---------- 牵绊日志 ---------- */
    function logsHtml() {
        var cs = cdata();
        var c = findChar();
        var items = [];
        cs.logs.forEach(function (x) {
            items.push({
                ts: x.ts || 0,
                title: x.kind === 'ta' ? ((nameOf(c) || 'TA') + ' 补的一句') : '我的手记',
                text: x.text || '',
                id: x.id,
                del: true
            });
        });
        if (sinceMs()) items.push({ ts: sinceMs(), title: '在一起', text: '这间空间从这天开始算，第 1 天。', del: false });
        items.sort(function (a, b) { return b.ts - a.ts; });

        var list = items.length
            ? items.map(function (x) {
                return '<div class="cps-tl">' +
                    '<span class="cps-tl-dot"></span>' +
                    '<div class="cps-tl-card">' +
                    '<div class="cps-tl-top"><b>' + esc(x.title) + '</b><span>' + dateText(x.ts) + '</span></div>' +
                    '<p>' + br(x.text) + '</p>' +
                    (x.del ? '<button class="cps-tl-del" data-p-act="log-del" data-id="' + esc(x.id) + '">删除</button>' : '') +
                    '</div></div>';
            }).join('')
            : '<p class="cps-pempty">还没有一条记录，写下第一句吧。</p>';

        return '<div class="cps-pcard">' +
            '<p class="cps-ptip">想起什么就写一句。TA 也能替你补一句，用的是你自己的模型。</p>' +
            '<textarea class="cps-ta" data-f="log" rows="3" placeholder="今天想记下的一件小事…"></textarea>' +
            '<div class="cps-prow">' +
            '<button class="cps-btn sm" data-p-act="log-add">记下</button>' +
            '<button class="cps-btn sm ghost" data-p-act="log-ai">让 TA 补一句</button>' +
            '</div>' +
            '<button class="cps-btn sm block ghost" data-p-act="log-sum">让 TA 补全这段路</button>' +
            '</div>' +
            '<div class="cps-timeline">' + list + '</div>';
    }

    /* ---------- 交换日记 ---------- */
    var DIARY_STYLES = ['文艺感', '撒娇', '毒舌吐槽', '诗意', '简洁利落'];

    function diaryHtml() {
        var cs = cdata();
        var c = findChar();
        var k = dayKey();
        var rec = cs.diary[k] || {};
        var keys = Object.keys(cs.diary).filter(function (x) { return cs.diary[x] && (cs.diary[x].me || cs.diary[x].ta); });
        keys.sort(function (a, b) { return a < b ? 1 : -1; });
        keys = keys.filter(function (x) { return x !== k; });

        var history = keys.length
            ? keys.slice(0, 30).map(function (x) {
                var r = cs.diary[x] || {};
                return '<div class="cps-dcard past">' +
                    '<div class="cps-dhd">' + esc(x.replace(/-/g, '.')) + '</div>' +
                    (r.me ? '<div class="cps-drow me"><span>我</span><p>' + br(r.me) + '</p></div>' : '') +
                    (r.ta ? '<div class="cps-drow ta"><span>' + esc(c ? (nameOf(c) || 'TA') : 'TA') + '</span><p>' + br(r.ta) + '</p></div>' : '') +
                    '</div>';
            }).join('')
            : '<p class="cps-pempty">还没有往日的日记。</p>';

        var taText = rec.ta
            ? '<p class="cps-dtext">' + br(rec.ta) + '</p>'
            : '<p class="cps-dtext dim">TA 还没写。可以让 TA 写今天的。</p>';

        return '<div class="cps-pcard">' +
            '<div class="cps-dhd">今天 · ' + esc(dayKey().replace(/-/g, '.')) + ' · 第 ' + daysCount() + ' 天</div>' +
            '<div class="cps-prow" style="margin:0 0 10px">' +
            '<select class="cps-in" data-f="diary-style">' + DIARY_STYLES.map(function (s) {
                return '<option value="' + s + '"' + (cs.diaryStyle === s ? ' selected' : '') + '>' + s + '</option>';
            }).join('') + '</select>' +
            '</div>' +
            '<div class="cps-dpair">' +
            '<div class="cps-dcol me"><span class="who">我</span><div class="cps-dtext">' + (rec.me ? br(rec.me) : '<span class="dim">还没写</span>') + '</div></div>' +
            '<div class="cps-dcol ta"><span class="who">' + esc(c ? (nameOf(c) || 'TA') : 'TA') + '</span>' + taText + '</div>' +
            '</div>' +
            '<textarea class="cps-ta" data-f="diary" rows="4" placeholder="今天想和 TA 说的话…">' + esc(rec.me || '') + '</textarea>' +
            '<div class="cps-prow">' +
            '<button class="cps-btn sm" data-p-act="diary-save">保存我的</button>' +
            '<button class="cps-btn sm ghost" data-p-act="diary-ai">让 TA 写今天</button>' +
            '</div>' +
            '</div>' +
            '<div class="cps-sec2">往日的日记</div>' + history;
    }

    /* ---------- 纪念日 ---------- */
    function annLeft(date, kind) {
        var base = parseDay(date);
        if (!base) return '';
        var today = parseDay(dayKey());
        var diff = Math.round((base - today) / 86400000);
        if (kind === 'together') {
            var n = Math.floor((today - base) / 86400000) + 1;
            return '已经 ' + n + ' 天';
        }
        // 生日/自定义按每年循环算下一次
        var d = new Date(base);
        var next = new Date(new Date().getFullYear(), d.getMonth(), d.getDate());
        var t0 = parseDay(dayKey());
        if (next.getTime() < t0) next = new Date(new Date().getFullYear() + 1, d.getMonth(), d.getDate());
        var left = Math.round((next.getTime() - t0) / 86400000);
        return left === 0 ? '就是今天' : '还有 ' + left + ' 天';
    }

    function annsHtml() {
        var cs = cdata();
        var together = sinceMs() ? { id: '', title: '在一起', date: (store().since || ''), kind: 'together', lock: true } : null;
        var list = cs.anns.slice().sort(function (a, b) { return String(a.date) < String(b.date) ? -1 : 1; });
        if (together) list.unshift(together);

        var cards = list.length
            ? list.map(function (x) {
                return '<div class="cps-annrow">' +
                    '<div class="cps-annd"><b>' + esc(x.date ? x.date.slice(5).replace('-', '/') : '--/--') + '</b><span>' + esc(annLeft(x.date, x.kind) || '') + '</span></div>' +
                    '<div class="cps-annc"><b>' + esc(x.title) + '</b><span>' + esc(x.kind === 'together' ? '在一起的起点' : x.kind === 'birthday' ? '生日' : '自定义') + '</span></div>' +
                    (x.lock ? '<span class="cps-lock">默认</span>' : '<button class="cps-tl-del" data-p-act="ann-del" data-id="' + esc(x.id) + '">删除</button>') +
                    '</div>';
            }).join('')
            : '<p class="cps-pempty">还没有记下任何日子。</p>';

        return '<div class="cps-pcard">' +
            '<p class="cps-ptip">在一起的日子会一直算天数；生日和自定义的日子按每年循环倒数。</p>' +
            '<input class="cps-in" data-f="ann-title" maxlength="20" placeholder="这一天叫什么（例：第一次见面）">' +
            '<div class="cps-prow">' +
            '<input class="cps-in" type="date" data-f="ann-date">' +
            '<select class="cps-in" data-f="ann-kind"><option value="custom">自定义</option><option value="birthday">生日</option></select>' +
            '</div>' +
            '<button class="cps-btn sm block" data-p-act="ann-add">加进纪念日</button>' +
            '</div>' +
            '<div class="cps-plist2">' + cards + '</div>';
    }

    /* ---------- 愿望清单 ---------- */
    function wishesHtml() {
        var cs = cdata();
        if (!Array.isArray(cs.wishes)) cs.wishes = [];
        var total = cs.wishes.length;
        var done = cs.wishes.filter(function (x) { return x.done; }).length;
        var list = total
            ? cs.wishes.map(function (x) {
                return '<div class="cps-wrow' + (x.done ? ' done' : '') + '">' +
                    '<button class="cps-chk' + (x.done ? ' on' : '') + '" data-p-act="wish-toggle" data-id="' + esc(x.id) + '">' +
                    (x.done ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4.5 12.5l5 5 10-11"/></svg>' : '') +
                    '</button>' +
                    '<div class="cps-wtxt"><b>' + esc(x.text) + '</b><span>' +
                    (x.done ? '已完成 · ' + dateText(x.at || Date.now()) : '还没做，等一个好时机') +
                    '</span></div>' +
                    '<button class="cps-tl-del" data-p-act="wish-del" data-id="' + esc(x.id) + '">删除</button>' +
                    '</div>';
            }).join('')
            : '<p class="cps-pempty">清单还空着，先写一件最想一起做的事。</p>';

        return '<div class="cps-pcard">' +
            '<p class="cps-ptip">写下想和 TA 一起做的事。做完点一下前面的圈，它会变成完成。</p>' +
            '<input class="cps-in" data-f="wish" maxlength="40" placeholder="想和 TA 一起…（看一场海边的日落）">' +
            '<button class="cps-btn sm block" data-p-act="wish-add">加进清单</button>' +
            '</div>' +
            (total ? '<div class="cps-prog"><span>完成 ' + done + ' / ' + total + '</span><i style="width:' + Math.round(done / total * 100) + '%"></i></div>' : '') +
            '<div class="cps-plist2">' + list + '</div>';
    }

    /* ---------- 礼物图鉴 ---------- */
    var GIFT_ICONS = ['🎁', '🌸', '🍰', '📖', '🎧', '🧸', '💌', '🌙', '🍬', '🕯️', '🎈', '🪄'];
    var giftPick = '🎁';

    function giftsHtml() {
        var cs = cdata();
        if (!Array.isArray(cs.gifts)) cs.gifts = [];
        var chips = GIFT_ICONS.map(function (g) {
            return '<button class="cps-chip' + (g === giftPick ? ' on' : '') + '" data-p-act="gift-pick" data-icon="' + g + '">' + g + '</button>';
        }).join('');

        var list = cs.gifts.length
            ? cs.gifts.map(function (x) {
                return '<div class="cps-gcard">' +
                    '<span class="cps-gicon">' + (x.icon || '🎁') + '</span>' +
                    '<div class="cps-gbody"><b>' + esc(x.name) + '</b>' +
                    (x.note ? '<p>' + esc(x.note) + '</p>' : '') +
                    '<span>' + (x.from === 'ta' ? 'TA 送的' : '我送的') + ' · ' + dateText(x.at || Date.now()) + '</span></div>' +
                    '<button class="cps-tl-del" data-p-act="gift-del" data-id="' + esc(x.id) + '">删除</button>' +
                    '</div>';
            }).join('')
            : '<p class="cps-pempty">还没有礼物。挑一个图标，写下它是什么。</p>';

        var kinds = {};
        cs.gifts.forEach(function (x) { kinds[x.icon || '🎁'] = 1; });

        return '<div class="cps-pcard">' +
            '<p class="cps-ptip">把你们之间送过的礼物收进来。选一个图标，写上名字和当时的那句话。</p>' +
            '<div class="cps-chips">' + chips + '</div>' +
            '<input class="cps-in" data-f="gift-name" maxlength="20" placeholder="礼物叫什么（例：一只会叫的鲸鱼玩偶）">' +
            '<input class="cps-in" data-f="gift-note" maxlength="60" placeholder="附一句话（可不填）" style="margin-top:8px">' +
            '<div class="cps-prow" style="margin-top:8px">' +
            '<select class="cps-in" data-f="gift-from"><option value="me">我送的</option><option value="ta">TA 送的</option></select>' +
            '</div>' +
            '<button class="cps-btn sm block" data-p-act="gift-add">收进图鉴</button>' +
            '</div>' +
            '<div class="cps-sec2">收藏浪漫 · ' + Object.keys(kinds).length + ' 种 · ' + cs.gifts.length + ' 件</div>' +
            '<div class="cps-plist2">' + list + '</div>';
    }

    /* ---------- 时光信箱 ---------- */
    function mailLeft(openAt) {
        var d = parseDay(openAt);
        if (!d) return '';
        var left = Math.round((d - parseDay(dayKey())) / 86400000);
        if (left > 0) return '还有 ' + left + ' 天可拆';
        return left === 0 ? '今天可以拆' : '已可拆';
    }

    function mailHtml() {
        var cs = cdata();
        if (!Array.isArray(cs.letters)) cs.letters = [];
        if (!Array.isArray(cs.tree)) cs.tree = [];
        if (!Array.isArray(cs.quizLog)) cs.quizLog = [];
        if (!Array.isArray(cs.shopLog)) cs.shopLog = [];
        if (typeof cs.points !== 'number') cs.points = 0;
        if (!cs.touch || typeof cs.touch !== 'object') cs.touch = { date: '', count: 0, line: '' };
        if (!cs.taskClaim || typeof cs.taskClaim !== 'object') cs.taskClaim = {};
        if (!Array.isArray(cs.plantScenes)) cs.plantScenes = [];
        if (!cs.diaryStyle) cs.diaryStyle = '文艺感';
        var sorted = cs.letters.slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
        var list = sorted.length
            ? sorted.map(function (x) {
                var open = parseDay(x.openAt) <= parseDay(dayKey());
                return '<div class="cps-lcard' + (open ? ' open' : '') + '">' +
                    '<div class="cps-ltop"><b>' + esc(x.title || '未署名的一封') + '</b><span>' + (open ? '可拆' : '封存中') + '</span></div>' +
                    '<div class="cps-lmeta">' + (x.openAt ? '封存至 ' + esc(x.openAt.replace(/-/g, '.')) + ' · ' : '') + mailLeft(x.openAt) + '</div>' +
                    (open
                        ? '<p class="cps-lbody">' + br(x.body) + '</p>'
                        : '<p class="cps-lbody lock">时间还没到，先把好奇收好。</p>') +
                    '<button class="cps-tl-del" data-p-act="mail-del" data-id="' + esc(x.id) + '">删除</button>' +
                    '</div>';
            }).join('')
            : '<p class="cps-pempty">信箱空空的，写一封给未来的 TA 吧。</p>';

        return '<div class="cps-pcard">' +
            '<p class="cps-ptip">写给未来的信会封存起来，到了那天才拆得开。</p>' +
            '<input class="cps-in" data-f="mail-title" maxlength="20" placeholder="这封信叫什么">' +
            '<textarea class="cps-ta" data-f="mail-body" rows="4" placeholder="想对未来的 TA 说…" style="margin-top:8px"></textarea>' +
            '<div class="cps-prow" style="margin-top:8px">' +
            '<input class="cps-in" type="date" data-f="mail-open">' +
            '</div>' +
            '<button class="cps-btn sm block" data-p-act="mail-add">封进信箱</button>' +
            '</div>' +
            '<div class="cps-sec2">信箱 · ' + cs.letters.length + ' 封</div>' +
            '<div class="cps-plist2">' + list + '</div>';
    }

    /* ---------- 成就墙 ---------- */
    function achievements() {
        var cs = cdata();
        var d = daysCount();
        var diaryN = Object.keys(cs.diary).filter(function (k) { return cs.diary[k] && (cs.diary[k].me || cs.diary[k].ta); }).length;
        var noteN = cs.logs.filter(function (x) { return x.kind !== 'auto'; }).length;
        var wishN = (cs.wishes || []).length;
        var wishDone = (cs.wishes || []).filter(function (x) { return x.done; }).length;
        var letterN = (cs.letters || []).length;
        var openedN = (cs.letters || []).filter(function (x) { return parseDay(x.openAt) <= parseDay(dayKey()); }).length;
        var giftN = (cs.gifts || []).length;
        return [
            { id: 'd1', icon: '📖', name: '第一篇日记', need: '写下第一篇交换日记', ok: diaryN >= 1, now: diaryN },
            { id: 'd10', icon: '🖋️', name: '十篇日记', need: '攒满 10 篇交换日记', ok: diaryN >= 10, now: diaryN },
            { id: 'l1', icon: '✎', name: '第一句手记', need: '牵绊日志写下第一条', ok: noteN >= 1, now: noteN },
            { id: 'l30', icon: '📜', name: '三十条牵绊', need: '牵绊日志满 30 条', ok: noteN >= 30, now: noteN },
            { id: 'w1', icon: '🌱', name: '第一个愿望', need: '愿望清单写下第一条', ok: wishN >= 1, now: wishN },
            { id: 'w5', icon: '🌷', name: '完成五个愿望', need: '清单里勾掉 5 条', ok: wishDone >= 5, now: wishDone },
            { id: 'm1', icon: '💌', name: '第一封信', need: '往时光信箱投一封', ok: letterN >= 1, now: letterN },
            { id: 'm2', icon: '🔓', name: '拆开第一封', need: '有一封信到了可拆的日子', ok: openedN >= 1, now: openedN },
            { id: 'g1', icon: '🎁', name: '第一件礼物', need: '礼物图鉴收进一件', ok: giftN >= 1, now: giftN },
            { id: 'g3', icon: '🎀', name: '三件礼物', need: '礼物图鉴收满 3 件', ok: giftN >= 3, now: giftN },
            { id: 't100', icon: '🌙', name: '一百天', need: '在一起满 100 天', ok: d >= 100, now: d },
            { id: 't365', icon: '🌕', name: '一年', need: '在一起满 365 天', ok: d >= 365, now: d }
        ];
    }

    function achHtml() {
        var list = achievements();
        var got = list.filter(function (x) { return x.ok; }).length;
        var grid = list.map(function (x) {
            return '<div class="cps-badge' + (x.ok ? ' on' : '') + '">' +
                '<span class="cps-bicon">' + x.icon + '</span>' +
                '<b>' + esc(x.name) + '</b>' +
                '<span class="cps-bneed">' + esc(x.ok ? '已解锁' : x.need) + '</span>' +
                '</div>';
        }).join('');
        return '<div class="cps-pcard"><p class="cps-ptip">这些牌不靠签到，靠你们真的做了什么。数据变了，牌子自己会亮。</p></div>' +
            '<div class="cps-prog"><span>已解锁 ' + got + ' / ' + list.length + '</span><i style="width:' + Math.round(got / list.length * 100) + '%"></i></div>' +
            '<div class="cps-bgrid">' + grid + '</div>';
    }

    /* ---------- 同频阳台 ---------- */
    var FLOWERS = [
        { k: 'rose', n: '玫瑰', icon: '🌹' },
        { k: 'hort', n: '绣球', icon: '🪻' },
        { k: 'baby', n: '满天星', icon: '💐' },
        { k: 'daisy', n: '小雏菊', icon: '🌼' }
    ];

    function plantDays(p) {
        if (!p || !p.planted) return 1;
        var n = Math.floor((parseDay(dayKey()) - parseDay(p.planted)) / 86400000) + 1;
        return n > 0 ? n : 1;
    }

    function flowerOf(k) {
        var f = FLOWERS.filter(function (x) { return x.k === k; })[0];
        return f || FLOWERS[0];
    }

    function balconyHtml() {
        var cs = cdata();
        var p = cs.plant;

        if (!p) {
            return '<div class="cps-pcard">' +
                '<p class="cps-ptip">阳台还空着。挑一株种下，每天浇一次水、施一次肥，它会慢慢长高，长满了就开花。</p>' +
                '<div class="cps-flist">' + FLOWERS.map(function (f) {
                    return '<button class="cps-flower" data-p-act="plant-pick" data-kind="' + f.k + '">' +
                        '<span>' + f.icon + '</span><b>' + f.n + '</b></button>';
                }).join('') + '</div>' +
                '</div>';
        }

        var f = flowerOf(p.kind);
        var g = Math.max(0, Math.min(100, p.growth || 0));
        var bloom = g >= 100;
        var watered = p.waterAt === dayKey();
        var fed = p.feedAt === dayKey();

        return '<div class="cps-pcard">' +
            '<div class="cps-plant">' +
            '<div class="cps-stem" style="height:' + Math.round(g * 0.96) + 'px">' +
            '<span class="cps-leaf l"></span><span class="cps-leaf r"></span>' +
            '<span class="cps-bud">' + (bloom ? f.icon : (g > 45 ? '🌱' : '🌿')) + '</span>' +
            '</div>' +
            '<div class="cps-soil"></div>' +
            '</div>' +
            '<div class="cps-plantname">' + f.n + (bloom ? ' · 开花了' : ' · 第 ' + plantDays(p) + ' 天') + '</div>' +
            '<div class="cps-prog slim"><span>' + (bloom ? '可以摘下来送给 TA 了' : '生长 ' + g + '%') + '</span><i style="width:' + g + '%"></i></div>' +
            (bloom
                ? (function () {
                    var sc = null;
                    for (var i = cs.plantScenes.length - 1; i >= 0; i--) {
                        if (cs.plantScenes[i].kind === p.kind) { sc = cs.plantScenes[i]; break; }
                    }
                    return '<div class="cps-scene">' +
                        (sc ? br(sc.text) : '开花了。可以编排一段送花小剧场，让 TA 说点什么。') +
                        '</div>' +
                        '<button class="cps-btn sm block ghost" data-p-act="plant-scene">' + (sc ? '重新编排小剧场' : '编排送花小剧场') + '</button>' +
                        '<button class="cps-btn sm block" data-p-act="plant-pick-off">摘下这朵 ' + f.icon + ' 送给你</button>' +
                        '<button class="cps-btn sm block ghost" data-p-act="plant-reset">换一株重新种</button>';
                })()
                : '<div class="cps-prow" style="margin-top:12px">' +
                '<button class="cps-btn sm' + (watered ? ' ghost' : '') + '" data-p-act="plant-water"' + (watered ? ' disabled' : '') + '>' + (watered ? '今天浇过了' : '浇水 +6') + '</button>' +
                '<button class="cps-btn sm' + (fed ? ' ghost' : '') + '" data-p-act="plant-feed"' + (fed ? ' disabled' : '') + '>' + (fed ? '今天施过了' : '施肥 +14') + '</button>' +
                '</div>') +
            '<p class="cps-ptip" style="margin:12px 0 0">浇水给 5 点羁绊，施肥给 12 点，攒着去羁绊商店换东西。</p>' +
            '</div>';
    }

    /* ---------- 默契问答 ---------- */
    var quizRun = null;
    var QUIZ_BANK = [
        { q: 'TA 更喜欢哪种天气？', opts: ['下雨天', '大晴天', '起风的傍晚'], ta: 2 },
        { q: 'TA 早上第一件事通常是？', opts: ['先看手机', '再睡五分钟', '找水喝'], ta: 1 },
        { q: 'TA 更吃哪一套？', opts: ['认真讲道理', '被抱住不说话', '一起出门走走'], ta: 1 },
        { q: 'TA 记得最牢的是哪个日子？', opts: ['第一次见面', '在一起那天', '第一次吵架和好'], ta: 1 },
        { q: 'TA 最受不了你哪一点？', opts: ['熬夜', '嘴硬', '走神'], ta: 1 },
        { q: 'TA 心情差的时候会？', opts: ['一句话都不说', '突然话很多', '去阳台待着'], ta: 2 }
    ];

    function quizPickLocal() {
        var seed = 0;
        var k = dayKey();
        for (var i = 0; i < k.length; i++) seed += k.charCodeAt(i) * (i + 7);
        var out = [];
        for (var j = 0; j < 3; j++) {
            out.push(QUIZ_BANK[(seed + j * 2) % QUIZ_BANK.length]);
        }
        return out;
    }

    function parseQuizJson(text) {
        var a = String(text || '').indexOf('[');
        var b = String(text || '').lastIndexOf(']');
        if (a < 0 || b < a) return null;
        try {
            var arr = JSON.parse(String(text).slice(a, b + 1));
            var out = [];
            arr.forEach(function (x) {
                if (!x || !x.q || !Array.isArray(x.opts) || x.opts.length < 2) return;
                var ta = Number(x.ta);
                if (!isFinite(ta) || ta < 0 || ta > x.opts.length - 1) ta = 0;
                out.push({ q: String(x.q).slice(0, 40), opts: x.opts.slice(0, 3).map(function (s) { return String(s).slice(0, 20); }), ta: ta });
            });
            return out.length ? out.slice(0, 3) : null;
        } catch (e) { return null; }
    }

    function quizHtml() {
        var cs = cdata();
        var best = cs.quizLog.length
            ? cs.quizLog.slice().sort(function (a, b) { return (b.score / b.total) - (a.score / a.total); })[0]
            : null;
        var recent = cs.quizLog.slice(-5).reverse();

        if (!quizRun) {
            return '<div class="cps-pcard">' +
                '<p class="cps-ptip">一局三题，看你们对同一件事的选择是否撞在一起。配了模型就让 TA 自己出题，没配就用内置题库。</p>' +
                '<button class="cps-btn sm block" data-p-act="quiz-start">开始一局</button>' +
                (best ? '<div class="cps-qtip">最好的一次：' + best.score + ' / ' + best.total + ' 同频</div>' : '') +
                '</div>' +
                (recent.length
                    ? '<div class="cps-sec2">最近几局</div>' + recent.map(function (x) {
                        return '<div class="cps-qrow"><b>' + esc(x.date || '') + '</b><span>' + x.score + ' / ' + x.total + ' 同频</span></div>';
                    }).join('')
                    : '');
        }

        var st = quizRun;
        if (st.i >= st.qs.length) {
            var hit = st.qs.filter(function (q, i) { return st.ans[i] === q.ta; }).length;
            var rows = st.qs.map(function (q, i) {
                var same = st.ans[i] === q.ta;
                return '<div class="cps-qres' + (same ? ' same' : '') + '">' +
                    '<div class="cps-qq">' + (i + 1) + '. ' + esc(q.q) + '</div>' +
                    '<div class="cps-qa">你选：' + esc(q.opts[st.ans[i]] || '—') + '</div>' +
                    '<div class="cps-qb">TA 选：' + esc(q.opts[q.ta] || '—') + '</div>' +
                    '<span class="cps-qtag">' + (same ? '同频' : '岔开了') + '</span>' +
                    '</div>';
            }).join('');
            return '<div class="cps-pcard">' +
                '<div class="cps-qscore"><b>' + hit + '</b><span>/ ' + st.qs.length + ' 同频</span></div>' +
                '<p class="cps-ptip">' + (hit === st.qs.length ? '全中，你们几乎是一个人。' : hit > 0 ? '撞上了一部分，剩下的慢慢磨。' : '一题都没撞上，也挺好的，正好有得聊。') + '</p>' +
                '<button class="cps-btn sm block" data-p-act="quiz-close">收好这局</button>' +
                '</div>' +
                '<div class="cps-sec2">逐题看</div>' + rows;
        }

        var q = st.qs[st.i];
        return '<div class="cps-pcard">' +
            '<div class="cps-qidx">第 ' + (st.i + 1) + ' / ' + st.qs.length + ' 题</div>' +
            '<div class="cps-qq big">' + esc(q.q) + '</div>' +
            '<div class="cps-qopts">' + q.opts.map(function (o, i) {
                return '<button class="cps-qopt" data-p-act="quiz-ans" data-i="' + i + '">' + esc(o) + '</button>';
            }).join('') + '</div>' +
            '</div>';
    }

    /* ---------- 树洞 ---------- */
    var TREE_CATS = ['悄悄话', '心事', '开心', '别的'];
    var treePick = '悄悄话';
    var treeFilter = '全部';

    function treeHtml() {
        var cs = cdata();
        var all = cs.tree.slice();
        var shown = treeFilter === '全部' ? all : all.filter(function (x) { return (x.cat || '悄悄话') === treeFilter; });
        var list = shown.length
            ? shown.map(function (x) {
                return '<div class="cps-tcard">' +
                    '<div class="cps-tcat">' + esc(x.cat || '悄悄话') + '</div>' +
                    '<p class="cps-tsay">' + br(x.text) + '</p>' +
                    '<div class="cps-tmeta">' + dateText(x.at || Date.now()) + '</div>' +
                    (x.reply
                        ? '<div class="cps-treply"><span>' + esc(charBrief().name) + '</span><p>' + br(x.reply) + '</p></div>'
                        : '<button class="cps-tbtn" data-p-act="tree-reply" data-id="' + esc(x.id) + '">让 TA 回一句</button>') +
                    '<button class="cps-tl-del" data-p-act="tree-del" data-id="' + esc(x.id) + '">删除</button>' +
                    '</div>';
            }).join('')
            : '<p class="cps-pempty">这一格还是空的。</p>';

        var composeCats = TREE_CATS.map(function (c) {
            return '<button class="cps-tcatbtn' + (c === treePick ? ' on' : '') + '" data-p-act="tree-cat" data-cat="' + c + '">' + c + '</button>';
        }).join('');

        var filters = ['全部'].concat(TREE_CATS).map(function (c) {
            return '<button class="cps-chip2' + (c === treeFilter ? ' on' : '') + '" data-p-act="tree-filter" data-cat="' + c + '">' + c + '</button>';
        }).join('');

        return '<div class="cps-pcard">' +
            '<p class="cps-ptip">不用署名，也不用说得体面。写下来就好。</p>' +
            '<div class="cps-tcats">' + composeCats + '</div>' +
            '<textarea class="cps-ta" data-f="tree" rows="4" placeholder="今天有点…"></textarea>' +
            '<button class="cps-btn sm block" data-p-act="tree-add">说给树洞听</button>' +
            '</div>' +
            '<div class="cps-filter">' + filters + '</div>' + list;
    }

    /* ---------- 羁绊商店 ---------- */
    var SHOP_ITEMS = [
        { id: 'hug', icon: '🫂', name: '拥抱券 · 一张', cost: 20, note: '随时兑现' },
        { id: 'flower', icon: '💐', name: '一束当季的花', cost: 35, note: '不挑日子' },
        { id: 'card', icon: '💌', name: '手写卡 · 三行', cost: 45, note: '字要自己写' },
        { id: 'star', icon: '🌌', name: '一起看一晚星空', cost: 80, note: '得挑没云的夜' },
        { id: 'trip', icon: '🚞', name: '一次说走就走', cost: 150, note: '周末就够' },
        { id: 'ring', icon: '💍', name: '很贵的那种', cost: 320, note: '攒很久也值' }
    ];

    function shopHtml() {
        var cs = cdata();
        var pts = Number(cs.points) || 0;
        var signed = cs.signAt === dayKey();
        var bought = cs.shopLog.slice(-4).reverse();

        var items = SHOP_ITEMS.map(function (it) {
            var can = pts >= it.cost;
            return '<div class="cps-sitem' + (can ? '' : ' dim') + '">' +
                '<span class="cps-sicon">' + it.icon + '</span>' +
                '<div class="cps-sbody"><b>' + esc(it.name) + '</b><span>' + esc(it.note) + '</span></div>' +
                '<button class="cps-sbtn" data-p-act="shop-buy" data-id="' + it.id + '"' + (can ? '' : ' disabled') + '>' + it.cost + ' 点</button>' +
                '</div>';
        }).join('');

        return '<div class="cps-pcard">' +
            '<div class="cps-wallet"><span>羁绊点</span><b>' + pts + '</b></div>' +
            '<button class="cps-btn sm block' + (signed ? ' ghost' : '') + '" data-p-act="shop-sign"' + (signed ? ' disabled' : '') + '>' +
            (signed ? '今天签过了' : '每日签到 +10 点') + '</button>' +
            '<p class="cps-ptip" style="margin:12px 0 0">点从阳台来：浇一次水 5 点，施一次肥 12 点。兑换的东西会自动收进礼物图鉴。</p>' +
            '</div>' +
            tasksHtml() +
            '<div class="cps-sec2">货架</div>' + items +
            (bought.length
                ? '<div class="cps-sec2">最近兑换</div>' + bought.map(function (x) {
                    return '<div class="cps-qrow"><b>' + esc(x.name) + '</b><span>' + dateText(x.at || Date.now()) + '</span></div>';
                }).join('')
                : '');
    }

    /* ---------- 专属贴贴 ---------- */
    var PAT_LINES = [
        '嗯……再摸一下。',
        '头发被你揉乱了。',
        '轻一点，我怕痒。',
        '手停在这里别动。',
        '你今天怎么这么黏人。',
        '……可以再摸久一点。',
        '别摸耳朵。',
        '被你摸得有点困了。',
        '这样很好，别动。',
        '再摸我就抱你了。'
    ];

    function touchHtml() {
        var cs = cdata();
        var c = findChar();
        var t = cs.touch;
        var n = (t && t.date === dayKey()) ? t.count : 0;
        var face = (c && c.avatar) ? '<img src="' + esc(c.avatar) + '" alt="">' : '<span class="ph">TA</span>';
        var line = (t && t.line) || '点一下，TA 会说话。';

        return '<div class="cps-pcard">' +
            '<div class="cps-touchpad" data-p-act="pat">' +
            '<div class="cps-touchface">' + face + '</div>' +
            '<div class="cps-pats"><b>' + n + '</b><span>/ 20</span></div>' +
            '</div>' +
            '<div class="cps-line" data-line>' + esc(line) + '</div>' +
            '<div class="cps-prow" style="margin-top:10px">' +
            '<button class="cps-btn sm ghost" data-p-act="pat-ai">让 TA 说点新的</button>' +
            '</div>' +
            '<p class="cps-ptip" style="margin:12px 0 0">每摸一下 1 点羁绊，一天最多 20 点。' + esc(charBrief().name) + ' 的反应会随次数变。</p>' +
            '</div>';
    }

    /* ---------- 每日任务 ---------- */
    function tasksOf() {
        var cs = cdata();
        var today = dayKey();
        var watered = !!(cs.plant && cs.plant.waterAt === today);
        var diaryDone = !!((cs.diary[today] || {}).me);
        var pats = (cs.touch && cs.touch.date === today) ? (cs.touch.count || 0) : 0;
        var quizDone = cs.quizLog.some(function (x) { return String(x.date) === today.replace(/-/g, '.'); });
        return [
            { id: 't_water', name: '给阳台浇一次水', need: 1, now: watered ? 1 : 0, reward: 8 },
            { id: 't_diary', name: '写一篇交换日记', need: 1, now: diaryDone ? 1 : 0, reward: 10 },
            { id: 't_pat', name: '摸摸 TA 二十下', need: 20, now: Math.min(20, pats), reward: 6 },
            { id: 't_quiz', name: '答一局默契问答', need: 1, now: quizDone ? 1 : 0, reward: 12 }
        ];
    }

    function tasksHtml() {
        var cs = cdata();
        var claimed = cs.taskClaim || {};
        var rows = tasksOf().map(function (t) {
            var done = t.now >= t.need;
            var got = claimed[t.id] === dayKey();
            return '<div class="cps-task' + (done ? ' done' : '') + '">' +
                '<div class="cps-tbody"><b>' + esc(t.name) + '</b><span>' + t.now + ' / ' + t.need + '</span></div>' +
                '<button class="cps-sbtn" data-p-act="task-claim" data-id="' + t.id + '"' + (done && !got ? '' : ' disabled') + '>' +
                (got ? '已领' : '+' + t.reward) + '</button>' +
                '</div>';
        }).join('');
        return '<div class="cps-sec2" style="margin-top:18px">今日任务</div>' + rows;
    }

    /* ---------- 聊天上下文（给 AI 写日记用） ---------- */
    async function recentHistory(id) {
        try {
            var chat = null;
            if (window.db && db.chats) {
                if (typeof db.chats.get === 'function') chat = await db.chats.get(id);
                else if (Array.isArray(db.chats)) chat = db.chats.filter(function (x) { return x && x.id === id; })[0];
            }
            var h = (chat && chat.history) || [];
            return h.filter(function (m) { return m && m.content && !m.isThinking; }).slice(-10).map(function (m) {
                return (m.role === 'assistant' ? (nameOf(findChar()) || 'TA') : '我') + '：' +
                    String(m.content).replace(/\s+/g, ' ').slice(0, 120);
            }).join('\n');
        } catch (e) { return ''; }
    }


    async function onPageClick(e) {
        var el = e.target.closest('[data-p-act]');
        if (!el || !pageEl || !pageEl.contains(el)) return;
        var act = el.getAttribute('data-p-act');
        if (act === 'back') { closePage(); return; }

        var cs = cdata();

        if (act === 'pair-open') {
            state.pairId = el.getAttribute('data-id') || '';
            openPage('pair', '他们的空间');
            return;
        }
        if (act === 'pair-backhome') { closePage(); return; }
        if (act === 'pair-backlist') { state.pairId = ''; openPage('pairs', '他们的空间'); return; }
        if (act === 'pair-create') {
            var sa = pageEl.querySelector('[data-f="pa"]');
            var sb = pageEl.querySelector('[data-f="pb"]');
            var pa0 = sa && sa.value, pb0 = sb && sb.value;
            if (!pa0 || !pb0) { toast('先选两个角色'); return; }
            if (pa0 === pb0) { toast('得是两个不同的角色'); return; }
            if (cs.pairs.some(function (x) { return x && ((x.a === pa0 && x.b === pb0) || (x.a === pb0 && x.b === pa0)); })) {
                toast('这一对已经开过了');
                return;
            }
            cs.pairs.unshift({ id: uid(), a: pa0, b: pb0, since: dayKey(), scenes: [] });
            state.paSel = pa0;
            state.pbSel = pb0;
            persist();
            rerender();
            toast('开好了，往里看一眼');
            return;
        }
        if (act === 'pair-del') {
            var dpid = el.getAttribute('data-id');
            if (!confirm('解除这一对？他们在里面的记录也会一起清掉。')) return;
            cs.pairs = cs.pairs.filter(function (x) { return x.id !== dpid; });
            persist();
            state.pairId = '';
            openPage('pairs', '他们的空间');
            toast('已解除');
            return;
        }
        if (act === 'pair-scn-del') {
            var pp = pairOf(state.pairId);
            var sid = el.getAttribute('data-id');
            if (pp) {
                pp.scenes = (pp.scenes || []).filter(function (x) { return x.id !== sid; });
                persist();
                rerender();
            }
            return;
        }
        if (act === 'pair-gen' || act === 'pair-again') {
            await makeScene(el);
            return;
        }

        if (act === 'log-add') {
            var ta = pageEl.querySelector('[data-f="log"]');
            var txt = ta && ta.value.trim();
            if (!txt) { toast('写点什么再记下吧'); return; }
            cs.logs.unshift({ id: uid(), ts: Date.now(), kind: 'note', text: txt.slice(0, 300) });
            persist();
            rerender();
            toast('已记下');
            return;
        }

        if (act === 'log-del') {
            var lid = el.getAttribute('data-id');
            cs.logs = cs.logs.filter(function (x) { return x.id !== lid; });
            persist();
            rerender();
            toast('已删除');
            return;
        }

        if (act === 'log-ai') {
            var c0 = findChar();
            if (!c0) { toast('先去右上角设置里绑定一个角色'); return; }
            busy(el, true);
            try {
                var b0 = charBrief();
                var t0 = await aiText(
                    '你正在扮演「' + b0.name + '」，人设：' + (b0.persona || '话不多但很温柔的恋人') + '。今天是你和恋人在一起的第 ' + daysCount() + ' 天。',
                    '用第一人称写一句今天的小记录给恋人看，30~50 字，具体、有生活细节，只输出这一句，不要解释。'
                );
                if (!t0) throw new Error('模型没有返回内容');
                cs.logs.unshift({ id: uid(), ts: Date.now(), kind: 'ta', text: t0.slice(0, 300) });
                persist();
                rerender();
                toast('TA 补了一句');
            } catch (err) {
                toast(String(err.message || err).slice(0, 40));
            }
            return;
        }

        if (act === 'diary-save') {
            var dta = pageEl.querySelector('[data-f="diary"]');
            var dstyle = pageEl.querySelector('[data-f="diary-style"]');
            if (dstyle && dstyle.value) cs.diaryStyle = dstyle.value;
            var k = dayKey();
            var rec = cs.diary[k] || (cs.diary[k] = { me: '', ta: '' });
            rec.me = dta ? dta.value.slice(0, 800) : '';
            persist();
            rerender();
            toast('日记已保存');
            return;
        }

        if (act === 'diary-ai') {
            var c1 = findChar();
            if (!c1) { toast('先去右上角设置里绑定一个角色'); return; }
            busy(el, true);
            try {
                var k1 = dayKey();
                var r1 = cs.diary[k1] || {};
                var b1 = charBrief();
                var style1 = cs.diaryStyle || '文艺感';
                var hist1 = await recentHistory(c1.id);
                var t1 = await aiText(
                    '你正在扮演「' + b1.name + '」，人设：' + (b1.persona || '话不多但很温柔的恋人') + '。你和恋人在一起第 ' + daysCount() + ' 天，你们在写交换日记。文风要求：' + style1 + '。',
                    '今天是 ' + k1 + '。' + (r1.me ? '恋人在日记里写：「' + String(r1.me).slice(0, 300) + '」' : '恋人今天还没写。') +
                    (hist1 ? '\n你们最近聊过：\n' + hist1 : '') +
                    ' 请以「' + b1.name + '」的第一人称写你今天的日记，120~180 字，写具体的小事和情绪，贴合人设，只输出正文，不要标题、不要解释。'
                );
                if (!t1) throw new Error('模型没有返回内容');
                var rec1 = cs.diary[k1] || (cs.diary[k1] = { me: r1.me || '', ta: '' });
                rec1.ta = t1.slice(0, 800);
                rec1.taAt = Date.now();
                persist();
                rerender();
                toast('TA 写完了');
            } catch (err) {
                toast(String(err.message || err).slice(0, 40));
            }
            return;
        }

        if (act === 'ann-add') {
            var ti = pageEl.querySelector('[data-f="ann-title"]');
            var di = pageEl.querySelector('[data-f="ann-date"]');
            var ki = pageEl.querySelector('[data-f="ann-kind"]');
            var title = ti && ti.value.trim();
            var date = di && di.value;
            if (!title) { toast('先给这个日子起个名字'); return; }
            if (!date) { toast('选一下具体日期'); return; }
            cs.anns.push({ id: uid(), title: title.slice(0, 20), date: date, kind: (ki && ki.value) || 'custom' });
            persist();
            rerender();
            toast('已添加');
            return;
        }

        if (act === 'ann-del') {
            var aid = el.getAttribute('data-id');
            cs.anns = cs.anns.filter(function (x) { return x.id !== aid; });
            persist();
            rerender();
            toast('已删除');
            return;
        }

        /* ------- 批次二 ------- */
        if (act === 'wish-add') {
            var wi = pageEl.querySelector('[data-f="wish"]');
            var wt = wi && wi.value.trim();
            if (!wt) { toast('先写一件想一起做的事'); return; }
            cs.wishes = (cs.wishes || []);
            cs.wishes.unshift({ id: uid(), text: wt.slice(0, 40), done: false, at: 0 });
            persist();
            rerender();
            toast('已加进清单');
            return;
        }

        if (act === 'wish-toggle') {
            var wid = el.getAttribute('data-id');
            (cs.wishes || []).forEach(function (x) {
                if (x.id === wid) { x.done = !x.done; x.at = x.done ? Date.now() : 0; }
            });
            persist();
            rerender();
            return;
        }

        if (act === 'wish-del') {
            var wid2 = el.getAttribute('data-id');
            cs.wishes = (cs.wishes || []).filter(function (x) { return x.id !== wid2; });
            persist();
            rerender();
            toast('已删除');
            return;
        }

        if (act === 'gift-pick') {
            giftPick = el.getAttribute('data-icon') || '🎁';
            rerender();
            return;
        }

        if (act === 'gift-add') {
            var gn = pageEl.querySelector('[data-f="gift-name"]');
            var gnote = pageEl.querySelector('[data-f="gift-note"]');
            var gfrom = pageEl.querySelector('[data-f="gift-from"]');
            var gname = gn && gn.value.trim();
            if (!gname) { toast('先给礼物起个名字'); return; }
            cs.gifts = (cs.gifts || []);
            cs.gifts.unshift({
                id: uid(), icon: giftPick, name: gname.slice(0, 20),
                note: (gnote && gnote.value.trim().slice(0, 60)) || '',
                from: (gfrom && gfrom.value) || 'me',
                at: Date.now()
            });
            persist();
            rerender();
            toast('已收进图鉴');
            return;
        }

        if (act === 'gift-del') {
            var gid = el.getAttribute('data-id');
            cs.gifts = (cs.gifts || []).filter(function (x) { return x.id !== gid; });
            persist();
            rerender();
            toast('已删除');
            return;
        }

        if (act === 'mail-add') {
            var mt = pageEl.querySelector('[data-f="mail-title"]');
            var mb = pageEl.querySelector('[data-f="mail-body"]');
            var mo = pageEl.querySelector('[data-f="mail-open"]');
            var mtitle = mt && mt.value.trim();
            var mbody = mb && mb.value.trim();
            var mopen = mo && mo.value;
            if (!mbody) { toast('信里还空着'); return; }
            if (!mopen) { toast('选一个能拆开的日子'); return; }
            cs.letters = (cs.letters || []);
            cs.letters.unshift({
                id: uid(), title: (mtitle || '给未来的我们').slice(0, 20),
                body: mbody.slice(0, 1200), openAt: mopen, at: Date.now()
            });
            persist();
            rerender();
            toast('已封进信箱');
            return;
        }

        if (act === 'mail-del') {
            var mid2 = el.getAttribute('data-id');
            cs.letters = (cs.letters || []).filter(function (x) { return x.id !== mid2; });
            persist();
            rerender();
            toast('已删除');
            return;
        }

        /* ------- 批次三 ------- */
        if (act === 'plant-pick') {
            cs.plant = {
                kind: el.getAttribute('data-kind') || 'rose',
                growth: 0, planted: dayKey(), waterAt: '', feedAt: '', bloomAt: 0
            };
            persist();
            rerender();
            toast('种下了');
            return;
        }

        if (act === 'plant-water' || act === 'plant-feed') {
            var pp = cs.plant;
            if (!pp) return;
            var today = dayKey();
            if (act === 'plant-water') {
                if (pp.waterAt === today) { toast('今天浇过了'); return; }
                pp.waterAt = today;
                pp.growth = Math.min(100, (pp.growth || 0) + 6);
                cs.points = (Number(cs.points) || 0) + 5;
            } else {
                if (pp.feedAt === today) { toast('今天施过了'); return; }
                pp.feedAt = today;
                pp.growth = Math.min(100, (pp.growth || 0) + 14);
                cs.points = (Number(cs.points) || 0) + 12;
            }
            if (pp.growth >= 100 && !pp.bloomAt) pp.bloomAt = Date.now();
            persist();
            rerender();
            toast(pp.growth >= 100 ? '开花了' : act === 'plant-water' ? '+6 生长，+5 点' : '+14 生长，+12 点');
            return;
        }

        if (act === 'plant-pick-off') {
            var pp2 = cs.plant;
            if (!pp2) return;
            var f = flowerOf(pp2.kind);
            cs.gifts.unshift({
                id: uid(), icon: f.icon, name: '阳台上开的那朵' + f.n,
                note: '养了这些天才开的', from: 'me', at: Date.now()
            });
            cs.plant = null;
            persist();
            rerender();
            toast('已收进礼物图鉴');
            return;
        }

        if (act === 'plant-reset') {
            if (!confirm('换一株要重新从种子开始，确定吗？')) return;
            cs.plant = null;
            persist();
            rerender();
            return;
        }

        if (act === 'quiz-start') {
            busy(el, true);
            var qs = null;
            try {
                var bq = charBrief();
                if (window.db && db.apiSettings && db.apiSettings.url && db.apiSettings.key && db.apiSettings.model) {
                    var raw = await aiText(
                        '你在帮一对恋人做「默契问答」。角色是「' + bq.name + '」，人设：' + (bq.persona || '话不多但很温柔的恋人') + '。',
                        '出 3 道两个人对同一件事的选择题，每题 3 个选项，每题都给出「' + bq.name + '」会选的那一项的下标（0 开始）。' +
                        '只输出 JSON 数组，格式：[{"q":"题目","opts":["选项1","选项2","选项3"],"ta":1}]，不要解释、不要代码块。'
                    );
                    qs = parseQuizJson(raw);
                }
            } catch (e) { qs = null; }
            if (!qs) qs = quizPickLocal();
            quizRun = { qs: qs, i: 0, ans: [] };
            rerender();
            return;
        }

        if (act === 'quiz-ans') {
            if (!quizRun) return;
            quizRun.ans.push(Number(el.getAttribute('data-i')) || 0);
            quizRun.i++;
            rerender();
            return;
        }

        if (act === 'quiz-close') {
            if (!quizRun) return;
            var hit = quizRun.qs.filter(function (q, i) { return quizRun.ans[i] === q.ta; }).length;
            cs.quizLog.push({ date: dayKey().replace(/-/g, '.'), score: hit, total: quizRun.qs.length, at: Date.now() });
            quizRun = null;
            persist();
            rerender();
            toast('记下了');
            return;
        }

        if (act === 'tree-add') {
            var tt = pageEl.querySelector('[data-f="tree"]');
            var txt2 = tt && tt.value.trim();
            if (!txt2) { toast('写点什么再放进去'); return; }
            cs.tree.unshift({ id: uid(), text: txt2.slice(0, 400), at: Date.now(), reply: '', cat: treePick });
            persist();
            rerender();
            toast('放进树洞了');
            return;
        }

        if (act === 'tree-reply') {
            var tid = el.getAttribute('data-id');
            var item = cs.tree.filter(function (x) { return x.id === tid; })[0];
            if (!item) return;
            busy(el, true);
            var rep = '';
            try {
                var bt = charBrief();
                rep = await aiText(
                    '你正在扮演「' + bt.name + '」，人设：' + (bt.persona || '话不多但很温柔的恋人') + '。恋人在树洞里写了一句悄悄话。',
                    '悄悄话：「' + String(item.text).slice(0, 300) + '」。用第一人称回一句，30~60 字，先接住情绪，不劝、不评判，只输出这一句。'
                );
            } catch (e) { rep = ''; }
            if (!rep) {
                var soft = ['听到了。不用急着说清楚，我在。', '嗯，这些我都收着了。', '先抱一下，剩下的慢慢说。'];
                rep = soft[Math.floor(Math.random() * soft.length)];
            }
            item.reply = String(rep).slice(0, 300);
            item.replyAt = Date.now();
            persist();
            rerender();
            return;
        }

        if (act === 'tree-del') {
            var tid2 = el.getAttribute('data-id');
            cs.tree = cs.tree.filter(function (x) { return x.id !== tid2; });
            persist();
            rerender();
            toast('已删除');
            return;
        }

        if (act === 'shop-sign') {
            if (cs.signAt === dayKey()) { toast('今天签过了'); return; }
            cs.signAt = dayKey();
            cs.points = (Number(cs.points) || 0) + 10;
            persist();
            rerender();
            toast('+10 点');
            return;
        }

        if (act === 'shop-buy') {
            var sid = el.getAttribute('data-id');
            var it = SHOP_ITEMS.filter(function (x) { return x.id === sid; })[0];
            if (!it) return;
            var pts = Number(cs.points) || 0;
            if (pts < it.cost) { toast('还差点，去阳台浇水吧'); return; }
            cs.points = pts - it.cost;
            cs.gifts.unshift({
                id: uid(), icon: it.icon, name: it.name,
                note: '在羁绊商店兑换的', from: 'me', at: Date.now()
            });
            cs.shopLog.push({ id: it.id, name: it.name, cost: it.cost, at: Date.now() });
            persist();
            rerender();
            toast('兑换好了，已收进礼物图鉴');
            return;
        }

        /* ------- 批次四：贴贴 / 任务 / 树洞分类 / 小剧场 / 补全 ------- */
        if (act === 'pat') {
            var t = cs.touch;
            if (t.date !== dayKey()) { t.date = dayKey(); t.count = 0; }
            t.count = (t.count || 0) + 1;
            if (t.count <= 20) cs.points = (Number(cs.points) || 0) + 1;
            t.line = PAT_LINES[(t.count - 1) % PAT_LINES.length];
            persist();
            var pad = pageEl.querySelector('.cps-touchpad');
            var lineEl = pageEl.querySelector('[data-line]');
            var cntEl = pageEl.querySelector('.cps-pats b');
            if (cntEl) cntEl.textContent = String(t.count);
            if (lineEl) lineEl.textContent = t.line;
            if (pad) {
                pad.classList.remove('pop');
                void pad.offsetWidth;
                pad.classList.add('pop');
            }
            return;
        }

        if (act === 'pat-ai') {
            var c2 = findChar();
            if (!c2) { toast('先绑定一个角色'); return; }
            busy(el, true);
            try {
                var b2 = charBrief();
                var ln = await aiText(
                    '你正在扮演「' + b2.name + '」，人设：' + (b2.persona || '话不多但很温柔的恋人') + '。恋人在摸你的头。',
                    '说一句 15 字以内的反应，带一点动作或呼吸感，贴合人设，只输出这一句。'
                );
                if (!ln) throw new Error('模型没有返回内容');
                cs.touch.date = dayKey();
                cs.touch.line = ln.slice(0, 60);
                persist();
                rerender();
            } catch (err) { toast(String(err.message || err).slice(0, 40)); }
            return;
        }

        if (act === 'task-claim') {
            var tid3 = el.getAttribute('data-id');
            var task = tasksOf().filter(function (x) { return x.id === tid3; })[0];
            if (!task || task.now < task.need) { toast('还没做完'); return; }
            if (cs.taskClaim[tid3] === dayKey()) { toast('今天领过了'); return; }
            cs.taskClaim[tid3] = dayKey();
            cs.points = (Number(cs.points) || 0) + task.reward;
            persist();
            rerender();
            toast('+' + task.reward + ' 点');
            return;
        }

        if (act === 'tree-cat') {
            treePick = el.getAttribute('data-cat') || '悄悄话';
            rerender();
            return;
        }

        if (act === 'tree-filter') {
            treeFilter = el.getAttribute('data-cat') || '全部';
            rerender();
            return;
        }

        if (act === 'plant-scene') {
            var pp3 = cs.plant;
            if (!pp3) return;
            busy(el, true);
            var f3 = flowerOf(pp3.kind);
            var scene = '';
            try {
                var b3 = charBrief();
                scene = await aiText(
                    '你正在扮演「' + b3.name + '」，人设：' + (b3.persona || '话不多但很温柔的恋人') + '。恋人在阳台上养了一株' + f3.n + '，今天是第 ' + plantDays(pp3) + ' 天，花开了。',
                    '写一段 3 到 4 句的送花小剧场：TA 摘花、递给你、说一句话，带动作和停顿，只输出正文。'
                );
            } catch (e) { scene = ''; }
            if (!scene) {
                scene = '她把那朵' + f3.n + '摘下来，指腹蹭掉花瓣上的水。\n「养了' + plantDays(pp3) + '天。」\n她把花递过来，没看你，耳尖有点红。';
            }
            cs.plantScenes.push({ id: uid(), kind: pp3.kind, text: String(scene).slice(0, 500), at: Date.now() });
            persist();
            rerender();
            return;
        }

        if (act === 'log-sum') {
            var c3 = findChar();
            if (!c3) { toast('先绑定一个角色'); return; }
            busy(el, true);
            try {
                var recent = cs.logs.slice(0, 8).map(function (x) { return dateText(x.ts) + ' ' + x.text; }).join('\n');
                if (!recent) { toast('还没有可整理的记录'); return; }
                var b4 = charBrief();
                var sum = await aiText(
                    '你正在扮演「' + b4.name + '」，人设：' + (b4.persona || '话不多但很温柔的恋人') + '。你们在一起第 ' + daysCount() + ' 天。',
                    '下面是我们最近记下的片段：\n' + recent + '\n\n请用第一人称把这些片段串成一段 60~90 字的回顾，写给恋人看，只输出正文。'
                );
                if (!sum) throw new Error('模型没有返回内容');
                cs.logs.unshift({ id: uid(), ts: Date.now(), kind: 'auto', text: sum.slice(0, 300) });
                persist();
                rerender();
                toast('这段路补好了');
            } catch (err) { toast(String(err.message || err).slice(0, 40)); }
            return;
        }
    }

    function open() {
        var root = document.getElementById(ROOT_ID);
        if (!root) root = build();
        state.root = root;
        document.body.style.overflow = 'hidden';
        renderHero();
        renderGrid();
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { root.classList.add('in'); });
        });
        var sc = root.querySelector('[data-scroll]');
        if (sc) sc.scrollTop = 0;
    }

    function close() {
        closePage(true);
        var root = document.getElementById(ROOT_ID);
        if (!root) return;
        root.classList.remove('in');
        document.body.style.overflow = '';
        setTimeout(function () { if (root.parentNode) root.parentNode.removeChild(root); }, 300);
    }

    /* ---------------- 空间设置 ---------------- */
    function openSettings() {
        var c = findChar();
        var cs = store();
        var all = listChars();

        var sheet = document.createElement('div');
        sheet.className = 'cps-sheet';
        sheet.innerHTML =
            '<div class="cps-sheet-card">' +
            '<h3>空间设置</h3>' +
            '<p class="hint">选一个角色作为这间空间的对象，再设一下你们在一起的那天。天数、等级都按这个日期算。</p>' +
            '<div class="cps-field"><span class="k">伴侣</span><span class="v">' +
            (all.length
                ? '<select data-f="char">' + all.map(function (x) {
                    return '<option value="' + esc(x.id) + '"' + (c && x.id === c.id ? ' selected' : '') + '>' +
                        esc(nameOf(x) || '未命名') + '</option>';
                }).join('') + '</select>'
                : '<span style="color:#a7b0bc">还没有角色</span>') +
            '</span></div>' +
            '<div class="cps-field"><span class="k">纪念日</span><span class="v">' +
            '<input type="date" data-f="since" value="' + esc(cs.since || '') + '">' +
            '</span></div>' +
            '<div class="cps-field"><span class="k">当前</span><span class="v" style="color:#8d97a5">' +
            'Lv.' + levelInfo().lv + ' · 第 ' + daysCount() + ' 天</span></div>' +
            '<button class="cps-btn" data-s="save">保存</button>' +
            '<button class="cps-btn ghost" data-s="reset">重置这间空间</button>' +
            '</div>';

        document.body.appendChild(sheet);
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { sheet.classList.add('in'); });
        });

        sheet.addEventListener('click', function (e) {
            if (e.target === sheet) { closeSheet(sheet); return; }
            var s = e.target.closest('[data-s]');
            if (!s) return;
            if (s.getAttribute('data-s') === 'save') {
                var sel = sheet.querySelector('[data-f="char"]');
                var sin = sheet.querySelector('[data-f="since"]');
                var st = store();
                if (sel) st.charId = sel.value || '';
                if (sin) st.since = sin.value || '';
                persist();
                renderHero();
                toast('已保存');
                closeSheet(sheet);
            } else {
                if (!confirm('确定要重置这间空间吗？封面、纪念日与等级都会清空。')) return;
                db.coupleSpace = { charId: '', since: '', points: 0 };
                persist();
                renderHero();
                toast('已重置');
                closeSheet(sheet);
            }
        });
    }

    function closeSheet(sheet) {
        sheet.classList.remove('in');
        setTimeout(function () { if (sheet.parentNode) sheet.parentNode.removeChild(sheet); }, 260);
    }

    /* ============================================================
       角色 ↔ 角色 旁观空间
       ============================================================ */
    function charById(id) {
        var all = listChars();
        return all.filter(function (c) { return c && c.id === id; })[0] || null;
    }
    function briefOf(c) {
        if (!c) return { name: 'TA', persona: '', avatar: '' };
        return {
            name: nameOf(c) || 'TA',
            persona: String(c.persona || c.desc || c.description || '').slice(0, 400),
            avatar: c.avatar || ''
        };
    }
    function pairOf(id) {
        var cs = cdata();
        return cs.pairs.filter(function (x) { return x && x.id === id; })[0] || null;
    }
    function pairDays(p) {
        if (!p || !p.since) return 0;
        var t = parseDay(p.since);
        if (!t) return 0;
        var d = Math.floor((Date.now() - t) / 86400000) + 1;
        return d > 0 ? d : 0;
    }
    function pairFace(b, cls) {
        return '<div class="cps-face ' + cls + '">' +
            (b.avatar ? '<img src="' + esc(b.avatar) + '" alt="">' : '<span class="ph">' + esc((b.name || 'TA').slice(0, 1)) + '</span>') +
            '</div>';
    }
    function pairEmpty() {
        return '<div class="cps-pempty">还没有一对。选两个角色，给他们开一间。</div>';
    }

    function pairsHtml() {
        var cs = cdata();
        var all = listChars();
        var cards = cs.pairs.length
            ? cs.pairs.map(function (p) {
                var A = briefOf(charById(p.a)), B = briefOf(charById(p.b));
                var last = (p.scenes || [])[0];
                var peek = last && last.lines && last.lines[0] ? last.lines[0].text : '还没看过他们在做什么';
                return '<button class="cps-paircard" data-p-act="pair-open" data-id="' + esc(p.id) + '">' +
                    '<div class="cps-pairmini">' + pairFace(A, 'a') + pairFace(B, 'b') + '</div>' +
                    '<div class="cps-pairmeta"><b>' + esc(A.name) + ' <span class="h">♥</span> ' + esc(B.name) + '</b>' +
                    '<span>第 ' + pairDays(p) + ' 天 · ' + esc(String(peek).slice(0, 26)) + '</span></div>' +
                    '<span class="cps-arrow">' + IC.arrow + '</span>' +
                    '</button>';
            }).join('')
            : pairEmpty();

        var form;
        if (all.length < 2) {
            form = '<p class="cps-pempty">至少要有两个角色，才能开一对。</p>';
        } else {
            var optsA = all.map(function (x, i) {
                var pick = state.paSel || all[0].id;
                return '<option value="' + esc(x.id) + '"' + (x.id === pick ? ' selected' : '') + '>' + esc(nameOf(x) || '未命名') + '</option>';
            }).join('');
            var optsB = all.map(function (x, i) {
                var pick = state.pbSel || (all[1] && all[1].id) || all[0].id;
                return '<option value="' + esc(x.id) + '"' + (x.id === pick ? ' selected' : '') + '>' + esc(nameOf(x) || '未命名') + '</option>';
            }).join('');
            form = '<div class="cps-pairform">' +
                '<div class="cps-pfld"><span>A</span><select data-f="pa">' + optsA + '</select></div>' +
                '<div class="cps-pfld"><span>B</span><select data-f="pb">' + optsB + '</select></div>' +
                '</div>' +
                '<button class="cps-btn" data-p-act="pair-create">＋ 开一对</button>';
        }

        return '<div class="cps-pcard">' +
            '<p class="cps-ptip">这里不是你和你 TA 的空间。是另外两个人之间的那间，你只是站在门外看一眼。</p>' +
            form +
            '</div>' +
            '<div class="cps-pairlist">' + cards + '</div>' +
            '<div style="height:8px"></div>' +
            '<button class="cps-btn ghost block" data-p-act="pair-backhome">回到我和 TA 的空间</button>';
    }

    function pairHtml() {
        var p = pairOf(state.pairId);
        if (!p) return pairEmpty();
        var A = briefOf(charById(p.a)), B = briefOf(charById(p.b));
        var day = pairDays(p);
        var lv = 1 + Math.floor(day / 30);

        var scenes = (p.scenes || []).length
            ? p.scenes.map(function (s) {
                var lines = (s.lines || []).map(function (l) {
                    return '<div class="cps-pline ' + (l.who === 'b' ? 'b' : 'a') + '">' +
                        '<span class="who">' + esc(l.who === 'b' ? B.name : A.name) + '</span>' +
                        '<p>' + br(l.text) + '</p></div>';
                }).join('');
                return '<div class="cps-scn"><div class="cps-scnhd">' + dateText(s.at) + '</div>' + lines +
                    '<button class="cps-tl-del" data-p-act="pair-scn-del" data-id="' + esc(s.id) + '">删掉这段</button></div>';
            }).join('')
            : '<p class="cps-pempty">还没看过他们。点上面的按钮，看看这会儿在做什么。</p>';

        return '<div class="cps-pairhero">' +
            '<div class="cps-faces">' + pairFace(A, 'me') + '<span class="cps-heart">' + IC.heart + '</span>' + pairFace(B, 'ta') + '</div>' +
            '<div class="cps-days slim"><span class="num">' + day + '</span><span class="en">DAYS TOGETHER</span><span class="cps-lv">Lv.' + lv + '</span></div>' +
            '<div class="cps-spec">你是旁观的人，不在这一间里</div>' +
            '</div>' +
            '<div class="cps-pcard">' +
            '<p class="cps-ptip">让他们发生点什么。模型会按两个人的性格写一小段，你在门外看。</p>' +
            '<button class="cps-btn" data-p-act="pair-gen">看看他们在做什么</button>' +
            '<button class="cps-btn ghost" data-p-act="pair-again">再换一段</button>' +
            '</div>' +
            '<div class="cps-scenes">' + scenes + '</div>' +
            '<button class="cps-btn ghost block" data-p-act="pair-del" data-id="' + esc(p.id) + '">解除这一对</button>' +
            '<div style="height:8px"></div>' +
            '<button class="cps-btn ghost block" data-p-act="pair-backlist">回到他们的空间列表</button>';
    }

    async function makeScene(el) {
        var p = pairOf(state.pairId);
        if (!p) return;
        var A = briefOf(charById(p.a)), B = briefOf(charById(p.b));
        busy(el, true);
        try {
            var txt = await aiText(
                '你在写两个角色之间的一小段日常。一个叫「' + A.name + '」，人设：' + (A.persona || '话不多') +
                '；另一个叫「' + B.name + '」，人设：' + (B.persona || '有点黏人') +
                '。他们已经认识 ' + pairDays(p) + ' 天。只写场景里发生的事和对话，不要旁白解释，不要写「我」。',
                '写 4~6 行对话，每行以「' + A.name + '：」或「' + B.name + '：」开头，一句一行，具体、有生活细节，不要编号，不要任何额外说明。'
            );
            var names = [A.name, B.name];
            var lines = String(txt || '').split(/\n+/).map(function (s) {
                return s.replace(/^[\s\-—*•]+/, '').trim();
            }).filter(Boolean).map(function (s) {
                var m = /^([^：:]{1,12})[：:]\s*(.+)$/.exec(s);
                if (m && names.indexOf(m[1].trim()) >= 0) {
                    return { who: m[1].trim() === B.name ? 'b' : 'a', text: m[2].trim() };
                }
                return null;
            }).filter(Boolean);
            if (!lines.length) throw new Error('模型没有按要求分行');
            p.scenes = p.scenes || [];
            p.scenes.unshift({ id: uid(), at: Date.now(), lines: lines.slice(0, 8) });
            persist();
            rerender();
            toast('他们在里面说话');
        } catch (err) {
            toast(String(err.message || err).slice(0, 40));
        } finally {
            busy(el, false);
        }
    }

    /* ---------------- 对外 ---------------- */
    window.CoupleSpace = {
        open: open,
        close: close,
        refresh: function () {
            if (document.getElementById(ROOT_ID)) { renderHero(); renderGrid(); }
        },
        bindChar: function (charId) {
            var st = store();
            st.charId = String(charId || '');
            persist();
            this.refresh();
        },
        version: '2026.12.10'
    };
})();
