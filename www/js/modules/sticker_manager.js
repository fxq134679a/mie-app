// —— 表情包管理页（更多 → 表情包）——
// 结构：顶部文字 Tab（下划线指示）｜ 右上角「管理 · 选择」+ 管理浮层 ｜ 右下角玻璃胶囊
// 所有操作面板 = 页面正中的弹窗
(function () {
    const BODY_ID = 'sticker-manager-body';
    const SCREEN_ID = 'sticker-manager-screen';
    const TITLE_ID = 'sticker-manager-title';
    const MANAGE_BTN_ID = 'sm-manage-btn';
    const OVERLAY_ID = 'sm-overlay';
    const POP_ID = 'sm4-pop';

    let tab = 'emoji';          // emoji | kao
    let browseGroup = 'all';    // 表情分组：all | '' (未分组) | 分组名
    let kaoGroup = 'all';       // 颜文字分类：all | 分类下标
    let selectMode = false;     // 多选态
    let picked = new Set();     // 表情用 id，颜文字用 "分类下标:条目下标"
    let sheet = '';             // '' | manageList | groups | cats | newName | addEmoji | impEmoji | addKao | impKao | move | rename | confirm | descEdit
    let descEditMode = false;   // 管理表情描述：同一页点表情改描述，底部统一保存
    let descDraft = new Map();  // 表情 id -> 待保存的新描述（不点保存不会写入）
    let descEditorId = null;    // 当前正在编辑描述的表情 id
    let renameCtx = null;       // { kind: 'grp'|'cat'|'emoji', target, id }
    let moveCtx = null;         // { kind: 'emoji', id } | { kind: 'kao', key } | null(多选)
    let pendingConfirm = null;  // { title, msg, act, data, check }
    let wired = false;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    function body() { return document.getElementById(BODY_ID); }
    function screenEl() { return document.getElementById(SCREEN_ID); }

    function overlay() {
        let ov = document.getElementById(OVERLAY_ID);
        if (!ov) {
            ov = document.createElement('div');
            ov.id = OVERLAY_ID;
            document.body.appendChild(ov);
            ov.addEventListener('click', (e) => {
                if (e.target === ov) { sheet = ''; descEditorId = null; drawSheet(); return; }
                const node = e.target.closest('[data-act]');
                if (!node) return;
                e.preventDefault();
                e.stopPropagation();
                act(node.dataset.act, node);
            });
        }
        return ov;
    }

    function find(sel) {
        const ov = document.getElementById(OVERLAY_ID);
        const a = ov ? ov.querySelector(sel) : null;
        if (a) return a;
        const el = body();
        return el ? el.querySelector(sel) : null;
    }

    function groups() {
        if (!Array.isArray(db.stickerGroups)) db.stickerGroups = [];
        const known = new Set(db.stickerGroups);
        const all = [];
        db.myStickers.forEach(s => stickerGroupsOf(s).forEach(g => {
            if (all.indexOf(g) < 0) all.push(g);
        }));
        const extra = all.filter(g => !known.has(g));
        return [...db.stickerGroups, ...extra];
    }

    function cats() { return kaoVisibleCats(); }
    function kaoTotal() { return kaoAllEntries().length; }
    function browseList() {
        if (browseGroup === 'all') return db.myStickers;
        if (browseGroup === '') return db.myStickers.filter(s => !stickerGroupsOf(s).length);
        return db.myStickers.filter(s => stickerGroupsOf(s).includes(browseGroup));
    }
    function kaoItemList() {
        if (kaoGroup === 'all') {
            return kaoAllEntries().map(e => ({ id: e.id, item: e.item }));
        }
        const c = cats()[Number(kaoGroup)];
        if (!c) return [];
        const seen = new Set();
        const out = [];
        (c.items || []).forEach(x => {
            if (!x || !x.id || seen.has(x.id)) return;
            seen.add(x.id);
            out.push({ id: x.id, item: x });
        });
        return out;
    }
    function kaoItemDoc(id) {
        const hit = kaoFindById(id);
        return hit ? hit.item : null;
    }
    function kaoCatFor(id) {
        return kaoItemCats(id);
    }

    function notifyPanel() {
        if (window.MieStickerPanel) window.MieStickerPanel.refreshStickers();
    }
    async function persistStickers() { await saveData(); notifyPanel(); }
    function persistKaomoji() {
        saveKaomoji();
        if (window.MieStickerPanel) window.MieStickerPanel.refreshKaomoji();
    }

    async function purgeStickerIds(ids) {
        if (!ids || !ids.length) return;
        try { await dexieDB.myStickers.bulkDelete(ids); return; }
        catch (err) { console.warn('[表情包] bulkDelete 失败，改用整表重建:', err); }
        try {
            await dexieDB.myStickers.clear();
            if (db.myStickers.length) await dexieDB.myStickers.bulkPut(window.mieToRaw ? window.mieToRaw(db.myStickers) : db.myStickers);
        } catch (err) { console.warn('[表情包] 整表重建失败:', err); }
    }

    // ==================== 图标 ====================
    const ICON = {
        plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
        import: '<svg viewBox="0 0 24 24"><path d="M12 16V4m0 0 4 4m-4-4L8 8"/><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
        folder: '<svg viewBox="0 0 24 24"><path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/></svg>',
        trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M10 11v6M14 11v6"/></svg>',
        check: '<svg viewBox="0 0 24 24"><path d="M4 12l5 5L20 6"/></svg>',
        move: '<svg viewBox="0 0 24 24"><path d="M4 6h7v5H4zM13 13h7v5h-7z"/><path d="M11 8.5h3.5a2 2 0 0 1 2 2V13"/></svg>',
        x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
        eye: '<svg viewBox="0 0 24 24"><path d="M2.8 12s3.5-6 9.2-6 9.2 6 9.2 6-3.5 6-9.2 6-9.2-6-9.2-6z"/><circle cx="12" cy="12" r="2.5"/></svg>',
        edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 7.5l3 3"/></svg>',
        heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5l-1.1-1C6 15.2 3 12.4 3 9.1 3 6.4 5.1 4.3 7.8 4.3c1.6 0 3.2.8 4.2 2 .9-1.2 2.5-2 4.2-2C18.9 4.3 21 6.4 21 9.1c0 3.3-3 6.1-7.9 10.4L12 20.5z"/></svg>'
    };

    // ==================== 顶栏：管理 / 选择 + 管理浮层 ====================
    function mountHeader() {
        const scr = screenEl();
        if (!scr) return;
        const ph = scr.querySelector('.app-header .placeholder');
        if (!ph) return;
        ph.style.display = descEditMode ? 'none' : '';
        const old = document.getElementById(MANAGE_BTN_ID);
        if (old) old.style.display = 'none';
        if (!ph.querySelector('#sm4-manage')) {
            ph.innerHTML = `
                <button class="sm-head-btn" id="sm4-manage" data-act="toggle-manage-pop">管理</button>
                <button class="sm-head-btn" id="sm4-select" data-act="toggle-select">选择</button>`;
            ph.addEventListener('click', (e) => {
                const node = e.target.closest('[data-act]');
                if (!node) return;
                e.preventDefault();
                e.stopPropagation();
                act(node.dataset.act, node);
            });
        }
        const selBtn = ph.querySelector('#sm4-select');
        if (selBtn) {
            selBtn.textContent = selectMode ? '完成' : '选择';
            selBtn.classList.toggle('on', selectMode);
        }
        mountSeg();
        mountPop();
    }

    // 顶栏正中的黑胶囊切换（表情包 / 颜文字）
    function mountSeg() {
        const scr = screenEl();
        if (!scr) return;
        const header = scr.querySelector('.app-header');
        if (!header) return;
        let seg = header.querySelector('.sm4-seg');
        if (!seg) {
            seg = document.createElement('div');
            seg.className = 'sm4-seg';
            seg.innerHTML = `
                <button type="button" class="sm4-seg-b" data-act="tab" data-t="emoji">表情包</button>
                <button type="button" class="sm4-seg-b" data-act="tab" data-t="kao">颜文字</button>`;
            header.appendChild(seg);
            seg.addEventListener('click', (e) => {
                const node = e.target.closest('[data-act]');
                if (!node) return;
                e.preventDefault();
                e.stopPropagation();
                act(node.dataset.act, node);
            });
        }
        seg.querySelectorAll('.sm4-seg-b').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
        seg.style.display = descEditMode ? 'none' : '';
    }

    // 「管理」正下方的小浮层
    function mountPop() {
        const scr = screenEl();
        const header = scr.querySelector('.app-header');
        if (!header) return;
        let pop = document.getElementById(POP_ID);
        if (!pop) {
            pop = document.createElement('div');
            pop.id = POP_ID;
            pop.className = 'sm4-pop';
            header.appendChild(pop);
            pop.addEventListener('click', (e) => {
                const node = e.target.closest('[data-act]');
                if (!node) return;
                e.preventDefault();
                e.stopPropagation();
                if (node.dataset.act === 'toggle-sticker-desc') {
                    act(node.dataset.act, node);
                    return;
                }
                closePop();
                act(node.dataset.act, node);
            });
        }
        const isEmoji = tab === 'emoji';
        const showDesc = db.cStickerShowDesc !== false;
        pop.innerHTML = `
            ${isEmoji
                ? `<button class="sm4-pop-i" data-act="open-desc-edit"><i>${ICON.edit}</i><span>管理表情描述</span></button>`
                : `<button class="sm4-pop-i" data-act="open-manage-list"><i>${ICON.check}</i><span>管理颜文字</span></button>`}
            <button class="sm4-pop-i" data-act="open-groups">
                <i>${ICON.folder}</i><span>管理${isEmoji ? '分组' : '分类'}</span>
            </button>
            ${isEmoji ? `<button class="sm4-pop-i sm4-pop-toggle" type="button" role="switch" aria-checked="${showDesc ? 'true' : 'false'}" data-act="toggle-sticker-desc">
                <i>${ICON.eye}</i><span class="sm4-pop-txt">显示描述</span><span class="sm4-pop-sw${showDesc ? ' on' : ''}" aria-hidden="true"><b></b></span>
            </button>` : ''}`;
    }

    function openPop() {
        const pop = document.getElementById(POP_ID);
        if (!pop) return;
        mountPop();
        // 让浮层正好贴在「管理」二字下方
        const header = screenEl().querySelector('.app-header');
        const btn = document.getElementById('sm4-manage');
        if (header && btn) {
            const hr = header.getBoundingClientRect();
            const br = btn.getBoundingClientRect();
            pop.style.right = Math.max(8, Math.round(hr.right - br.right)) + 'px';
        }
        pop.classList.add('open');
        if (btn) btn.classList.add('on');
        setTimeout(() => {
            document.addEventListener('click', outsidePop, true);
        }, 0);
    }
    function closePop() {
        const pop = document.getElementById(POP_ID);
        if (pop) pop.classList.remove('open');
        const btn = document.getElementById('sm4-manage');
        if (btn) btn.classList.remove('on');
        document.removeEventListener('click', outsidePop, true);
    }
    function outsidePop(e) {
        const pop = document.getElementById(POP_ID);
        const btn = document.getElementById('sm4-manage');
        if (!pop) return;
        if (pop.contains(e.target) || (btn && btn.contains(e.target))) return;
        closePop();
    }

    // ==================== 页面 ====================
    function render() {
        const el = body();
        if (!el) return;
        el.innerHTML = `
            ${tab === 'emoji' ? emojiPaneHTML() : kaoPaneHTML()}
            <div class="sm4-pad"></div>`;
        const title = document.getElementById(TITLE_ID);
        /* 顶部不再重复写「表情包」三个字，只留下面的两个 Tab；微信模式保留居中标题「表情」 */
        const cWx = document.body.classList.contains('c-mode');
        if (title) { title.textContent = cWx ? '表情' : ''; title.style.display = cWx ? '' : 'none'; }
        mountHeader();
        syncDock();
        drawSheet();
    }

    function tabsHTML() {
        /* 切换已经挪到顶栏的分段控件里，这里不再输出第二排 Tab */
        return '';
    }

    // 分组：文字 + 下划线，不套按钮壳
    function chipsHTML() {
        if (tab === 'emoji') {
            const gs = groups();
            const one = (g, label, n) => `<button class="sm4-chip ${browseGroup === g ? 'on' : ''}" data-act="browse-group" data-g="${esc(g)}">${esc(label)}<em>${n}</em></button>`;
            return `<div class="sm4-chips">
                ${one('all', '全部', db.myStickers.length)}
                ${one('', '未分组', db.myStickers.filter(s => !stickerGroupsOf(s).length).length)}
                ${gs.map(g => one(g, g, db.myStickers.filter(s => stickerGroupsOf(s).includes(g)).length)).join('')}
            </div>`;
        }
        const cs = cats();
        if (kaoGroup !== 'all' && Number(kaoGroup) >= cs.length) kaoGroup = 'all';
        return `<div class="sm4-chips">
            <button class="sm4-chip ${kaoGroup === 'all' ? 'on' : ''}" data-act="kao-group" data-i="all">全部<em>${kaoTotal()}</em></button>
            ${cs.map((c, i) => `<button class="sm4-chip ${kaoGroup === String(i) ? 'on' : ''}" data-act="kao-group" data-i="${i}">${esc(c.name)}<em>${c.items.length}</em></button>`).join('')}
        </div>`;
    }

    function emojiPaneHTML() {
        const list = browseList();
        let h = chipsHTML();
        if (!list.length) {
            return h + `<div class="sm4-empty">这个分组还没有表情<br><button class="sm4-link" data-act="add-emoji">添加一个</button></div>`;
        }
        h += '<div class="sm4-grid">';
        list.forEach(s => {
            const on = selectMode && picked.has(s.id);
            const favOn = !!s.fav;
            const draft = descDraft.has(s.id) ? descDraft.get(s.id) : null;
            const edited = descEditMode && draft !== null;
            const label = edited ? draft : s.name;
            h += `<div class="sm4-cell ${on ? 'on' : ''}${edited ? ' desc-edited' : ''}" data-act="cell" data-id="${esc(s.id)}" role="button" tabindex="0">
                <span class="sm4-pic"><img src="${esc(s.data || s.url || '')}" alt="" loading="lazy"
                    onerror="this.style.display='none';this.parentNode.classList.add('sm4-noimg')">${selectMode || descEditMode ? '' : `<button type="button" class="sm4-fav${favOn ? ' on' : ''}" data-act="toggle-fav" data-id="${esc(s.id)}" aria-label="${favOn ? '取消喜爱' : '喜爱'}" aria-pressed="${favOn ? 'true' : 'false'}">${ICON.heart}</button>`}</span>
                <span class="sm4-nm">${esc(label)}</span>
            </div>`;
        });
        h += '</div>';
        return h;
    }

    function kaoPaneHTML() {
        const list = kaoItemList();
        let h = chipsHTML();
        if (!list.length) {
            return h + `<div class="sm4-empty">还没有颜文字<br><button class="sm4-link" data-act="add-kao">添加一条</button></div>`;
        }
        h += '<div class="sm4-kao">';
        list.forEach(o => {
            const key = o.id;
            const on = selectMode && picked.has(key);
            const desc = kaoDesc(o.item);
            h += `<button class="sm4-kcell ${on ? 'on' : ''}" data-act="kao-cell" data-key="${esc(key)}">
                <b>${esc(kaoText(o.item))}</b>${desc ? `<span>${esc(desc)}</span>` : ''}
            </button>`;
        });
        h += '</div>';
        return h;
    }

    // 右下角：添加 + 导入；多选态换成操作条
    function syncDock() {
        const scr = screenEl();
        if (!scr) return;
        let dock = document.getElementById('sm4-dock');
        if (!dock) {
            dock = document.createElement('div');
            dock.id = 'sm4-dock';
            scr.appendChild(dock);
        }
        if (descEditMode) {
            dock.className = 'sm4-dock desc-edit';
            dock.innerHTML = `
                <button class="sm4-act" data-act="desc-cancel"><span>取消</span></button>
                <button class="sm4-act primary" data-act="desc-save"><span>保存</span></button>`;
        } else if (selectMode) {
            dock.className = 'sm4-dock select';
            dock.innerHTML = `
                <button class="sm4-act" data-act="pick-all"><i>${ICON.check}</i><span>全选</span></button>
                <button class="sm4-act" data-act="pick-move"><i>${ICON.move}</i><span>移动</span></button>
                <button class="sm4-act danger" data-act="pick-del"><i>${ICON.trash}</i><span>删除${picked.size ? ' ' + picked.size : ''}</span></button>`;
        } else if (tab === 'emoji') {
            dock.className = 'sm4-dock';
            dock.innerHTML = `
                <button class="sm4-act primary" data-act="add-emoji"><i>${ICON.plus}</i><span>添加表情</span></button>
                <button class="sm4-act" data-act="imp-emoji"><i>${ICON.import}</i><span>批量导入</span></button>`;
        } else {
            dock.className = 'sm4-dock';
            dock.innerHTML = `
                <button class="sm4-act primary" data-act="add-kao"><i>${ICON.plus}</i><span>添加颜文字</span></button>
                <button class="sm4-act" data-act="imp-kao"><i>${ICON.import}</i><span>批量导入</span></button>`;
        }
        if (!dock.dataset.wired) {
            dock.dataset.wired = '1';
            dock.addEventListener('click', (e) => {
                const node = e.target.closest('[data-act]');
                if (!node) return;
                e.preventDefault();
                e.stopPropagation();
                act(node.dataset.act, node);
            });
        }
    }

    // ==================== 居中弹窗外壳 ====================
    function modal(title, inner, ops) {
        return `<div class="sm4-modal" role="dialog" aria-modal="true">
            <div class="sm4-mhead">
                <b>${esc(title)}</b>
                <div class="sm4-mops">
                    ${ops || ''}
                    <button class="sm4-x" data-act="sheet-close" aria-label="关闭">${ICON.x}</button>
                </div>
            </div>
            <div class="sm4-mbody">${inner}</div>
        </div>`;
    }

    // 下拉选择分组/分类
    function groupSelect(id, list, cur, placeholder) {
        return `<div class="sm4-selwrap">
            <select id="${id}" class="sm4-sel">
                <option value="">${esc(placeholder || '未分组')}</option>
                ${list.map(g => `<option value="${esc(g)}" ${g === cur ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            </select>
            <span class="sm4-selchev">${ICON.chev}</span>
        </div>`;
    }

    // —— 管理表情 / 管理颜文字（逐条） ——
    function manageListSheet() {
        if (tab === 'emoji') {
            const list = db.myStickers;
            let rows = '';
            if (!list.length) rows = '<p class="sm4-tip">这里还没有表情</p>';
            list.forEach(s => {
                const gsText = stickerGroupsOf(s).join('、') || '未分组';
                rows += `<div class="sm4-li">
                    <span class="sm4-lpic"><img src="${esc(s.data || s.url || '')}" alt="" onerror="this.style.display='none'"></span>
                    <span class="sm4-ln"><b>${esc(s.name)}</b><em>${esc(gsText)}</em></span>
                    <span class="sm4-lops">
                        <button class="sm4-ico" data-act="one-rename" data-id="${esc(s.id)}">改名</button>
                        <button class="sm4-ico" data-act="one-move" data-id="${esc(s.id)}">移动</button>
                        <button class="sm4-ico danger" data-act="one-del" data-id="${esc(s.id)}">删除</button>
                    </span>
                </div>`;
            });
            return modal('管理表情', `<div class="sm4-mlist">${rows}</div>`);
        }
        const list = kaoAllEntries();
        let rows = '';
        if (!list.length) rows = '<p class="sm4-tip">这里还没有颜文字</p>';
        list.forEach(e => {
            const key = e.id;
            const catsText = kaoItemCats(key).join('、') || '未分类';
            rows += `<div class="sm4-li kao">
                <span class="sm4-lb">${esc(kaoText(e.item))}</span>
                <span class="sm4-ln"><em>${esc(catsText)}</em></span>
                <span class="sm4-lops">
                    <button class="sm4-ico" data-act="one-move" data-key="${esc(key)}">移动</button>
                    <button class="sm4-ico danger" data-act="one-del" data-key="${esc(key)}">删除</button>
                </span>
            </div>`;
        });
        return modal('管理颜文字', `<div class="sm4-mlist">${rows}</div>`);
    }

    // —— 管理分组 / 分类：右上角「新建」 ——
    function groupsSheet() {
        const gs = groups();
        const un = db.myStickers.filter(s => !stickerGroupsOf(s).length).length;
        let rows = `<div class="sm4-grow">
            <span class="sm4-gn">未分组<em>${un}</em></span>
            <span class="sm4-gtip">固定</span>
        </div>`;
        gs.forEach((g, i) => {
            rows += `<div class="sm4-grow">
                <span class="sm4-gn">${esc(g)}<em>${db.myStickers.filter(s => stickerGroupsOf(s).includes(g)).length}</em></span>
                <span class="sm4-gops">
                    <button class="sm4-ico" data-act="grp-up" data-i="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                    <button class="sm4-ico" data-act="grp-down" data-i="${i}" ${i === gs.length - 1 ? 'disabled' : ''}>↓</button>
                    <button class="sm4-ico" data-act="grp-rename" data-g="${esc(g)}">改名</button>
                    <button class="sm4-ico danger" data-act="grp-del" data-g="${esc(g)}">删除</button>
                </span>
            </div>`;
        });
        return modal('管理分组', `<div class="sm4-glist">${rows}</div>`,
            `<button class="sm4-lnk" data-act="go-new-group">新建</button>`);
    }

    function catsSheet() {
        const cs = cats();
        let rows = '';
        cs.forEach((c, i) => {
            rows += `<div class="sm4-grow">
                <span class="sm4-gn">${esc(c.name)}<em>${c.items.length}</em></span>
                <span class="sm4-gops">
                    <button class="sm4-ico" data-act="cat-up" data-i="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                    <button class="sm4-ico" data-act="cat-down" data-i="${i}" ${i === cs.length - 1 ? 'disabled' : ''}>↓</button>
                    <button class="sm4-ico" data-act="cat-rename" data-i="${i}">改名</button>
                    <button class="sm4-ico danger" data-act="cat-del" data-i="${i}">删除</button>
                </span>
            </div>`;
        });
        return modal('管理分类', `<div class="sm4-glist">${rows || '<p class="sm4-tip">还没有分类</p>'}</div>`,
            `<button class="sm4-lnk" data-act="go-new-cat">新建</button>`);
    }

    // —— 新建分组 / 分类 ——
    function newNameSheet() {
        const isEmoji = tab === 'emoji';
        return modal(isEmoji ? '新建分组' : '新建分类', `
            <div class="sm4-field"><label>名字</label><input type="text" id="sm-new-name" placeholder="输入名字就好"></div>
            <div class="sm4-btns">
                <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                <button class="sm4-btn primary" data-act="new-name-save">创建</button>
            </div>`);
    }

    // —— 添加表情：名称 + 分组下拉 + 图片 URL ——
    function addEmojiSheet() {
        const gs = groups();
        return modal('添加表情', `
            <div class="sm4-pv" id="sm-preview"><span>预览</span></div>
            <div class="sm4-field"><label>名称</label><input type="text" id="sm-em-name" placeholder="给表情起个名字"></div>
            <div class="sm4-field"><label>分组</label>${groupSelect('sm-em-group', gs, browseGroup === 'all' || browseGroup === '' ? '' : browseGroup, '未分组')}</div>
            <div class="sm4-field"><label>图片地址</label><input type="text" id="sm-em-url" placeholder="https://... 或 data:image/..."></div>
            <div class="sm4-btns">
                <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                <button class="sm4-btn primary" data-act="emoji-save">保存</button>
            </div>`);
    }

    function impEmojiSheet() {
        const gs = groups();
        return modal('批量导入表情', `
            <div class="sm4-field"><label>分组</label>${groupSelect('sm-imp-group', gs, '', '未分组')}</div>
            <div class="sm4-field"><label>每行一个：名称:图片网址</label><textarea id="sm-imp-text" rows="6" placeholder="猫猫:https://.../cat.png"></textarea></div>
            <div class="sm4-btns">
                <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                <button class="sm4-btn primary" data-act="import-run">开始导入</button>
            </div>`);
    }

    // —— 添加颜文字：内容 + 分类下拉 ——
    function addKaoSheet() {
        const cs = cats();
        if (!cs.length) {
            return modal('添加颜文字', `
                <p class="sm4-tip">还没有分类，先到「管理 → 管理分类」建一个。</p>
                <div class="sm4-btns"><button class="sm4-btn" data-act="sheet-close">知道了</button></div>`);
        }
        return modal('添加颜文字', `
            <div class="sm4-field"><label>内容</label><input type="text" id="sm-kao-text" placeholder="例如：(￣▽￣)~*"></div>
            <div class="sm4-field"><label>分类</label>${groupSelect('sm-kao-cat', cs.map(c => c.name), cs[0].name, cs[0].name)}</div>
            <div class="sm4-btns">
                <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                <button class="sm4-btn primary" data-act="kao-save">添加</button>
            </div>`);
    }

    function impKaoSheet() {
        const cs = cats();
        return modal('批量导入颜文字', `
            <div class="sm4-field"><label>分类</label>${groupSelect('sm-kimp-cat', cs.map(c => c.name), cs[0] ? cs[0].name : '', '未分类')}</div>
            <div class="sm4-field"><label>每行一条，可写「描述:颜文字」</label><textarea id="sm-kimp-text" rows="6" placeholder="开心:(￣▽￣)~*"></textarea></div>
            <div class="sm4-btns">
                <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                <button class="sm4-btn primary" data-act="kao-import-run">开始导入</button>
            </div>`);
    }

    // —— 移动 / 添加到分组（只列现有分组，不能新建） ——
    function moveSheet() {
        if (tab === 'emoji') {
            const gs = groups();
            const single = moveCtx && moveCtx.id;
            const ids = single ? [moveCtx.id] : [...picked];
            const n = ids.length;
            if (browseGroup === 'all') {
                const rows = gs.map(g => {
                    const allIn = ids.length > 0 && ids.every(id => {
                        const s = findEmojiById(id);
                        return s && stickerGroupsOf(s).includes(g);
                    });
                    return `<button type="button" class="sm4-mrow sm4-mcheck${allIn ? ' sm4-allin on' : ''}" data-act="move-toggle" data-g="${esc(g)}">
                        <b class="sm-chk${allIn ? ' on' : ''}" role="checkbox" aria-checked="${allIn ? 'true' : 'false'}"></b><span>${esc(g)}</span><em>${allIn ? '已在' : db.myStickers.filter(s => stickerGroupsOf(s).includes(g)).length}</em>
                    </button>`;
                }).join('');
                return modal(n > 1 ? `添加 ${n} 个表情` : '添加到分组', `
                    <div class="sm4-mlist">${rows || '<p class="sm4-tip">还没有分组</p>'}</div>
                    <div class="sm4-btns">
                        <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                        <button class="sm4-btn primary" data-act="move-add-run">添加</button>
                    </div>`);
            }
            let rows = '';
            if (browseGroup !== '') {
                rows += `<button class="sm4-mrow" data-act="move-to" data-g="">
                    <span>未分组</span><em>${db.myStickers.filter(s => !stickerGroupsOf(s).length).length}</em>
                </button>`;
            }
            rows += gs.filter(g => g !== browseGroup).map(g => `<button class="sm4-mrow" data-act="move-to" data-g="${esc(g)}">
                <span>${esc(g)}</span><em>${db.myStickers.filter(s => stickerGroupsOf(s).includes(g)).length}</em>
            </button>`).join('');
            return modal(n > 1 ? `移动 ${n} 个表情` : '移动到分组', `<div class="sm4-mlist">${rows || '<p class="sm4-tip">还没有其他分组</p>'}</div>`);
        }
        const cs = cats();
        const single = moveCtx && moveCtx.kind === 'kao';
        const ids = single ? [moveCtx.key] : [...picked];
        const n = ids.length;
        if (kaoGroup === 'all') {
            const rows = cs.map(c => {
                const allIn = ids.length > 0 && ids.every(id => (c.items || []).some(x => x && x.id === id));
                return `<button type="button" class="sm4-mrow sm4-mcheck${allIn ? ' sm4-allin on' : ''}" data-act="move-toggle" data-c="${esc(c.name)}">
                    <b class="sm-chk${allIn ? ' on' : ''}" role="checkbox" aria-checked="${allIn ? 'true' : 'false'}"></b><span>${esc(c.name)}</span><em>${allIn ? '已在' : c.items.length}</em>
                </button>`;
            }).join('');
            return modal(n > 1 ? `添加 ${n} 条颜文字` : '添加到分类', `
                <div class="sm4-mlist">${rows || '<p class="sm4-tip">还没有分类</p>'}</div>
                <div class="sm4-btns">
                    <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                    <button class="sm4-btn primary" data-act="kao-move-add-run">添加</button>
                </div>`);
        }
        const curIdx = Number(kaoGroup);
        const rows = cs.map((c, i) => i === curIdx ? '' : `<button class="sm4-mrow" data-act="kao-move-to" data-c="${esc(c.name)}">
            <span>${esc(c.name)}</span><em>${c.items.length}</em>
        </button>`).filter(Boolean).join('');
        return modal(n > 1 ? `移动 ${n} 条颜文字` : '移动到分类', `<div class="sm4-mlist">${rows || '<p class="sm4-tip">还没有其他分类</p>'}</div>`);
    }

    function renameSheet() {
        const t = renameCtx ? renameCtx.target : '';
        const label = renameCtx && renameCtx.kind === 'cat' ? '分类名' : (renameCtx && renameCtx.kind === 'emoji' ? '表情名' : '分组名');
        return modal('改个名字', `
            <div class="sm4-field"><label>${label}</label><input type="text" id="sm-rename-input" value="${esc(t)}" placeholder="输入新的名字"></div>
            <div class="sm4-btns">
                <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                <button class="sm4-btn primary" data-act="rename-save">保存</button>
            </div>`);
    }

    function descEditorSheet() {
        const s = findEmojiById(descEditorId);
        if (!s) return '';
        const cur = descDraft.has(s.id) ? descDraft.get(s.id) : (s.name || '');
        return modal('修改描述', `
            <div class="sm4-pv"><img src="${esc(s.data || s.url || '')}" alt=""></div>
            <div class="sm4-field"><label>描述</label><input type="text" id="sm-desc-input" value="${esc(cur)}" placeholder="输入新的描述" autocomplete="off"></div>
            <div class="sm4-btns">
                <button class="sm4-btn ghost" data-act="sheet-close">取消</button>
                <button class="sm4-btn primary" data-act="desc-item-ok">确定</button>
            </div>`);
    }

    function confirmSheet() {
        const ctx = pendingConfirm || {};
        const chk = ctx.check || null;
        return `<div class="sm-dialog" role="dialog" aria-modal="true">
            <div class="sm-dialog-card">
                <div class="sm-dialog-icon">${ICON.trash}</div>
                <div class="sm-dialog-title">${esc(ctx.title || '确认操作')}</div>
                ${ctx.msg ? `<div class="sm-dialog-text">${esc(ctx.msg)}</div>` : ''}
                ${chk ? `<button type="button" class="sm-del-check" id="sm-del-check-input" role="checkbox" aria-checked="${chk.checked ? 'true' : 'false'}" data-act="del-check-toggle"><span class="sm-chk${chk.checked ? ' on' : ''}"></span><span>${esc(chk.label || '')}</span></button>` : ''}
                <div class="sm-dialog-actions">
                    <button class="sm-dialog-btn ghost" data-act="sheet-close">取消</button>
                    <button class="sm-dialog-btn danger" data-act="confirm-run">删除</button>
                </div>
            </div>
        </div>`;
    }

    function drawSheet() {
        if (sheet !== 'descEdit') descEditorId = null;
        let html = '';
        if (sheet === 'manageList') html = manageListSheet();
        else if (sheet === 'groups') html = groupsSheet();
        else if (sheet === 'cats') html = catsSheet();
        else if (sheet === 'newName') html = newNameSheet();
        else if (sheet === 'addEmoji') html = addEmojiSheet();
        else if (sheet === 'impEmoji') html = impEmojiSheet();
        else if (sheet === 'addKao') html = addKaoSheet();
        else if (sheet === 'impKao') html = impKaoSheet();
        else if (sheet === 'move') html = moveSheet();
        else if (sheet === 'rename') html = renameSheet();
        else if (sheet === 'descEdit') html = descEditorSheet();
        else if (sheet === 'confirm') html = confirmSheet();

        const ov = html ? overlay() : document.getElementById(OVERLAY_ID);
        if (!ov) return;
        if (html) {
            ov.innerHTML = html;
            ov.classList.add('open', 'sm-ov-center');
            if (sheet === 'addEmoji') bindAddEmoji(ov);
            if (sheet === 'descEdit') {
                const di = ov.querySelector('#sm-desc-input');
                if (di) di.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') { e.preventDefault(); act('desc-item-ok', null); }
                });
            }
            const inp = ov.querySelector('.sm4-mbody input, #sm-rename-input');
            if (inp && sheet !== 'addEmoji') setTimeout(() => inp.focus(), 160);
        } else {
            ov.classList.remove('open', 'sm-ov-center');
            ov.innerHTML = '';
        }
    }

    function bindAddEmoji(ov) {
        const url = ov.querySelector('#sm-em-url');
        const preview = ov.querySelector('#sm-preview');
        if (url && preview) url.addEventListener('input', () => {
            const v = url.value.trim();
            preview.innerHTML = v ? `<img src="${esc(v)}" alt="预览">` : '<span>预览</span>';
        });
    }

    // ==================== 工具 ====================
    function findEmojiById(id) { return db.myStickers.find(s => s.id === id); }
    function findEmojiIdx(id) { return db.myStickers.findIndex(s => s.id === id); }

    function askConfirm(title, msg, actName, data, opts) {
        pendingConfirm = { title, msg, act: actName, data, check: (opts && opts.check) || null };
        sheet = 'confirm';
        drawSheet();
    }

    // ==================== 动作 ====================
    async function act(name, node, arg, extra) {
        if (name === 'sheet-close') { sheet = ''; pendingConfirm = null; descEditorId = null; drawSheet(); return; }
        if (name === 'toggle-manage-pop') {
            const pop = document.getElementById(POP_ID);
            if (pop && pop.classList.contains('open')) closePop();
            else openPop();
            return;
        }
        if (name === 'toggle-sticker-desc') {
            db.cStickerShowDesc = db.cStickerShowDesc === false;
            mountPop();
            try { if (window.CMode && typeof window.CMode.refreshStickerPanel === 'function') window.CMode.refreshStickerPanel(); } catch (e) { /* ignore */ }
            try { saveData(); } catch (e) { console.warn('[表情包] 保存显示描述失败:', e); }
            return;
        }

        if (name === 'del-check-toggle') {
            const btn = document.getElementById('sm-del-check-input');
            if (!btn) return;
            const on = btn.getAttribute('aria-checked') !== 'true';
            btn.setAttribute('aria-checked', on ? 'true' : 'false');
            btn.classList.toggle('on', on);
            const box = btn.querySelector('.sm-chk');
            if (box) box.classList.toggle('on', on);
            return;
        }
        if (name === 'move-toggle') {
            if (!node || node.classList.contains('sm4-allin')) return;
            const on = !node.classList.contains('on');
            node.classList.toggle('on', on);
            const box = node.querySelector('.sm-chk');
            if (box) {
                box.classList.toggle('on', on);
                box.setAttribute('aria-checked', on ? 'true' : 'false');
            }
            return;
        }
        if (name === 'confirm-run') {
            const chk = document.getElementById('sm-del-check-input');
            const checked = !!(chk && chk.getAttribute('aria-checked') === 'true');
            const ctx = pendingConfirm;
            pendingConfirm = null;
            sheet = '';
            drawSheet();
            if (!ctx || !ctx.act) return;
            try { await act(ctx.act, node, ctx.data, { checked }); }
            catch (err) {
                console.warn('[表情包] 操作失败:', err);
                showToast('操作失败，请再试一次');
                render();
            }
            return;
        }

        if (name === 'tab') {
            tab = node.dataset.t;
            selectMode = false;
            picked.clear();
            sheet = '';
            descEditMode = false;
            descDraft.clear();
            descEditorId = null;
            closePop();
            render();
            return;
        }

        if (name === 'open-desc-edit') {
            tab = 'emoji';
            selectMode = false;
            picked.clear();
            descEditMode = true;
            descDraft.clear();
            descEditorId = null;
            sheet = '';
            closePop();
            render();
            return;
        }
        if (name === 'desc-item-ok') {
            const inp = find('#sm-desc-input');
            const val = inp ? inp.value.trim() : '';
            if (!val) return showToast('描述不能为空');
            const s = findEmojiById(descEditorId);
            if (!s) { sheet = ''; descEditorId = null; drawSheet(); return; }
            if (val === (s.name || '')) descDraft.delete(s.id);
            else descDraft.set(s.id, val);
            sheet = '';
            descEditorId = null;
            render();
            return;
        }
        if (name === 'desc-save') {
            const changes = [];
            descDraft.forEach((val, id) => {
                const s = findEmojiById(id);
                if (s && s.name !== val) changes.push([s, val]);
            });
            if (!changes.length) {
                descDraft.clear();
                descEditMode = false;
                descEditorId = null;
                sheet = '';
                render();
                return;
            }
            const prev = changes.map(([s]) => [s, s.name]);
            changes.forEach(([s, val]) => { s.name = val; });
            try {
                await persistStickers();
            } catch (err) {
                console.warn('[表情包] 保存描述失败:', err);
                prev.forEach(([s, oldName]) => { s.name = oldName; });
                showToast('保存失败，请再试一次');
                return;
            }
            descDraft.clear();
            descEditMode = false;
            descEditorId = null;
            sheet = '';
            render();
            showToast(`已更新 ${changes.length} 个描述`);
            return;
        }
        if (name === 'desc-cancel') {
            descDraft.clear();
            descEditMode = false;
            descEditorId = null;
            sheet = '';
            render();
            return;
        }

        if (name === 'open-manage-list') { sheet = 'manageList'; drawSheet(); return; }
        if (name === 'open-groups') { sheet = tab === 'emoji' ? 'groups' : 'cats'; drawSheet(); return; }
        if (name === 'go-new-group' || name === 'go-new-cat') { sheet = 'newName'; drawSheet(); return; }

        if (name === 'toggle-select') {
            if (descEditMode) {
                descEditMode = false;
                descDraft.clear();
                descEditorId = null;
            }
            selectMode = !selectMode;
            picked.clear();
            sheet = '';
            closePop();
            render();
            return;
        }

        if (name === 'browse-group') {
            browseGroup = node.dataset.g;
            picked.clear();
            render();
            return;
        }
        if (name === 'kao-group') {
            kaoGroup = node.dataset.i;
            picked.clear();
            render();
            return;
        }

        if (name === 'add-emoji') { sheet = 'addEmoji'; drawSheet(); return; }
        if (name === 'imp-emoji') { sheet = 'impEmoji'; drawSheet(); return; }
        if (name === 'add-kao') { sheet = 'addKao'; drawSheet(); return; }
        if (name === 'imp-kao') { sheet = 'impKao'; drawSheet(); return; }

        if (name === 'new-name-save') {
            const inp = find('#sm-new-name');
            const t = inp ? inp.value.trim() : '';
            if (!t) return showToast('名字不能为空');
            if (tab === 'emoji') {
                if (groups().includes(t)) return showToast('已经有这个分组了');
                if (!Array.isArray(db.stickerGroups)) db.stickerGroups = [];
                db.stickerGroups.push(t);
                await persistStickers();
                showToast(`已新建分组「${t}」`);
                sheet = 'groups';
                render();
            } else {
                if (cats().some(c => c.name === t)) return showToast('已经有这个分类了');
                kaoPushCat({ name: t, items: [] });
                persistKaomoji();
                showToast(`已新建分类「${t}」`);
                sheet = 'cats';
                render();
            }
            return;
        }

        if (name === 'emoji-save') {
            const preview = find('#sm-preview img');
            const data = preview ? preview.src : '';
            const nameEl = find('#sm-em-name');
            const groupEl = find('#sm-em-group');
            const label = nameEl ? nameEl.value.trim() : '';
            const group = groupEl ? groupEl.value : '';
            if (!label) return showToast('给表情起个名字');
            if (!data) return showToast('先填图片地址');
            db.myStickers.push({
                id: `sticker_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
                name: label, data, group, groups: group ? [group] : [], lastUsedTime: Date.now()
            });
            await persistStickers();
            sheet = '';
            showToast('已保存');
            render();
            return;
        }

        if (name === 'import-run') {
            const ta = find('#sm-imp-text');
            const gi = find('#sm-imp-group');
            const text = ta ? ta.value.trim() : '';
            const group = gi ? gi.value : '';
            if (!text) return showToast('先粘贴要导入的内容');
            const fresh = [];
            text.split('\n').forEach(line => {
                const t = line.trim().replace('：', ':');
                if (!t) return;
                const at = t.indexOf(':');
                if (at <= 0) return;
                const label = t.substring(0, at).trim();
                const url = t.substring(at + 1).trim();
                if (label && url.startsWith('http')) {
                    fresh.push({
                        id: `sticker_${Date.now()}_${Math.random().toString(36).substr(2, 6)}_${fresh.length}`,
                        name: label, data: url, group, groups: group ? [group] : [], lastUsedTime: Date.now()
                    });
                }
            });
            if (!fresh.length) return showToast('没解析出有效行');
            db.myStickers.push(...fresh);
            await persistStickers();
            sheet = '';
            showToast(`导入了 ${fresh.length} 个表情`);
            render();
            return;
        }

        if (name === 'toggle-fav') {
            const id = node.dataset.id;
            const s = findEmojiById(id);
            if (!s) return;
            s.fav = !s.fav;
            const favOn = !!s.fav;
            node.classList.toggle('on', favOn);
            node.setAttribute('aria-pressed', favOn ? 'true' : 'false');
            node.setAttribute('aria-label', favOn ? '取消喜爱' : '喜爱');
            await persistStickers();
            return;
        }
        if (name === 'cell') {
            const id = node.dataset.id;
            if (descEditMode) {
                if (!findEmojiById(id)) return;
                descEditorId = id;
                sheet = 'descEdit';
                drawSheet();
                return;
            }
            if (!selectMode) return;
            if (picked.has(id)) picked.delete(id); else picked.add(id);
            render();
            return;
        }
        if (name === 'kao-cell') {
            if (!selectMode) return;
            const key = node.dataset.key;
            if (picked.has(key)) picked.delete(key); else picked.add(key);
            render();
            return;
        }
        if (name === 'pick-all') {
            if (tab === 'emoji') browseList().forEach(s => picked.add(s.id));
            else kaoItemList().forEach(o => picked.add(o.id));
            render();
            return;
        }
        if (name === 'pick-del') {
            if (!picked.size) return showToast('还没选中');
            askConfirm(
                tab === 'emoji' ? '删除表情' : '删除颜文字',
                tab === 'emoji'
                    ? `将删除已选的 ${picked.size} 个表情，删除后不可恢复。`
                    : `将删除已选的 ${picked.size} 条颜文字，删除后不可恢复。`,
                'do-pick-del', null
            );
            return;
        }
        if (name === 'do-pick-del') {
            if (tab === 'emoji') {
                const ids = [...picked];
                db.myStickers = db.myStickers.filter(s => !picked.has(s.id));
                picked.clear();
                selectMode = false;
                render();
                await purgeStickerIds(ids);
                await persistStickers();
                showToast(`已删除 ${ids.length} 个表情`);
            } else {
                const ids = [...picked];
                ids.forEach(id => kaoRemoveIdEverywhere(id));
                picked.clear();
                selectMode = false;
                kaoGroup = 'all';
                render();
                persistKaomoji();
                showToast(`已删除 ${ids.length} 条颜文字`);
            }
            return;
        }
        if (name === 'pick-move') {
            if (!picked.size) return showToast('还没选中');
            moveCtx = null;
            sheet = 'move';
            drawSheet();
            closePop();
            return;
        }

        if (name === 'one-rename') {
            const id = node.dataset.id;
            const s = findEmojiById(id);
            if (!s) return;
            renameCtx = { kind: 'emoji', target: s.name, id };
            sheet = 'rename';
            drawSheet();
            return;
        }
        if (name === 'one-move') {
            if (node.dataset.key) {
                moveCtx = { kind: 'kao', key: node.dataset.key };
                picked.clear();
            } else {
                const id = node.dataset.id;
                if (!findEmojiById(id)) return;
                moveCtx = { kind: 'emoji', id };
                picked.clear();
                picked.add(id);
            }
            sheet = 'move';
            drawSheet();
            return;
        }
        if (name === 'one-del') {
            if (node.dataset.key) {
                const key = node.dataset.key;
                const hit = kaoFindById(key);
                if (!hit) return;
                askConfirm('删除颜文字', `删除「${kaoText(hit.item)}」？`, 'do-one-del-kao', key);
            } else {
                const id = node.dataset.id;
                const s = findEmojiById(id);
                if (!s) return;
                askConfirm('删除表情', `删除「${s.name}」？删除后不可恢复。`, 'do-one-del-emoji', id);
            }
            return;
        }
        if (name === 'do-one-del-emoji') {
            const id = arg;
            if (!findEmojiById(id)) return;
            db.myStickers = db.myStickers.filter(x => x.id !== id);
            render();
            await purgeStickerIds([id]);
            await persistStickers();
            showToast('已删除');
            return;
        }
        if (name === 'do-one-del-kao') {
            const hit = kaoFindById(arg);
            if (!hit) return;
            kaoRemoveIdEverywhere(arg);
            render();
            persistKaomoji();
            showToast('已删除');
            return;
        }

        // —— 移动：在「全部」下是添加到多个分组，在具体分组下是移动到另一个分组 ——
        if (name === 'move-to') {
            const target = node.dataset.g || '';
            const ids = moveCtx && moveCtx.id ? [moveCtx.id] : [...picked];
            if (!ids.length) return;
            ids.forEach(id => {
                const s = findEmojiById(id);
                if (!s) return;
                let arr = stickerGroupsOf(s);
                if (browseGroup === 'all') {
                    if (target && arr.indexOf(target) < 0) arr.push(target);
                } else if (browseGroup === '') {
                    if (target) arr.push(target);
                } else {
                    arr = arr.filter(g => g !== browseGroup);
                    if (target) arr.push(target);
                    else arr = [];
                }
                setStickerGroups(s, arr);
            });
            picked.clear();
            moveCtx = null;
            selectMode = false;
            sheet = '';
            await persistStickers();
            showToast(`已移动到「${target || '未分组'}」`);
            render();
            return;
        }
        if (name === 'move-add-run') {
            const ids = moveCtx && moveCtx.id ? [moveCtx.id] : [...picked];
            const ov = document.getElementById(OVERLAY_ID);
            const targets = [...(ov ? ov.querySelectorAll('.sm4-mcheck.on:not(.sm4-allin)') : [])]
                .map(el => el.dataset.g).filter(Boolean);
            if (!targets.length) return showToast('先选一个分组');
            ids.forEach(id => {
                const s = findEmojiById(id);
                if (!s) return;
                const arr = stickerGroupsOf(s);
                targets.forEach(g => { if (arr.indexOf(g) < 0) arr.push(g); });
                setStickerGroups(s, arr);
            });
            picked.clear();
            moveCtx = null;
            selectMode = false;
            sheet = '';
            await persistStickers();
            showToast(targets.length > 1 ? `已添加到 ${targets.length} 个分组` : `已添加到「${targets[0]}」`);
            render();
            return;
        }
        if (name === 'kao-move-to') {
            const targetName = node.dataset.c;
            const ids = moveCtx && moveCtx.kind === 'kao' ? [moveCtx.key] : [...picked];
            const cur = cats()[Number(kaoGroup)];
            const target = cats().find(c => c.name === targetName);
            if (!cur || !target) { sheet = ''; drawSheet(); return showToast('分类不见了'); }
            ids.forEach(id => {
                const hit = kaoFindById(id);
                if (!hit) return;
                const item = hit.item;
                kaoRemoveIdFromCat(cur, id);
                kaoAddToCat(target, item);
            });
            picked.clear();
            moveCtx = null;
            selectMode = false;
            kaoGroup = 'all';
            sheet = '';
            persistKaomoji();
            showToast(`已移动到「${targetName}」`);
            render();
            return;
        }
        if (name === 'kao-move-add-run') {
            const ids = moveCtx && moveCtx.kind === 'kao' ? [moveCtx.key] : [...picked];
            const ov = document.getElementById(OVERLAY_ID);
            const targets = [...(ov ? ov.querySelectorAll('.sm4-mcheck.on:not(.sm4-allin)') : [])]
                .map(el => el.dataset.c).filter(Boolean);
            if (!targets.length) return showToast('先选一个分类');
            const cs = cats();
            let added = 0;
            targets.forEach(name => {
                const cat = cs.find(c => c.name === name);
                if (!cat) return;
                ids.forEach(id => {
                    const hit = kaoFindById(id);
                    if (hit && kaoAddToCat(cat, hit.item)) added++;
                });
            });
            picked.clear();
            moveCtx = null;
            selectMode = false;
            sheet = '';
            persistKaomoji();
            if (added) showToast(targets.length > 1 ? `已添加到 ${targets.length} 个分类` : `已添加到「${targets[0]}」`);
            else showToast('已经在这个分类里了');
            render();
            return;
        }

        if (name === 'grp-up' || name === 'grp-down') {
            const i = parseInt(node.dataset.i, 10);
            const gs = groups().slice();
            const j = name === 'grp-up' ? i - 1 : i + 1;
            if (isNaN(i) || i < 0 || i >= gs.length || j < 0 || j >= gs.length) return;
            [gs[i], gs[j]] = [gs[j], gs[i]];
            db.stickerGroups = gs;
            render();
            notifyPanel();
            try {
                if (typeof window.persistGlobalKeysNow === 'function') await window.persistGlobalKeysNow(['stickerGroups']);
                else if (typeof saveData === 'function') saveData();
            } catch (e) { console.warn('[表情包] 保存分组顺序失败:', e); }
            return;
        }
        if (name === 'grp-rename') {
            renameCtx = { kind: 'grp', target: node.dataset.g || '' };
            sheet = 'rename';
            drawSheet();
            return;
        }
        if (name === 'grp-del') {
            const g = node.dataset.g;
            if (!g) return;
            askConfirm('删除分组', '', 'do-grp-del', g, {
                check: { label: '同时删除该分组下的表情', checked: false }
            });
            return;
        }
        if (name === 'do-grp-del') {
            const g = arg || '';
            if (!g) return;
            const removeItems = !!(extra && extra.checked);
            let ids = [];
            if (removeItems) {
                const doomed = db.myStickers.filter(s => stickerGroupsOf(s).includes(g));
                ids = doomed.map(s => s.id);
                db.myStickers = db.myStickers.filter(s => !stickerGroupsOf(s).includes(g));
            } else {
                db.myStickers.forEach(s => {
                    const arr = stickerGroupsOf(s);
                    if (arr.includes(g)) setStickerGroups(s, arr.filter(x => x !== g));
                });
            }
            if (Array.isArray(db.stickerGroups)) db.stickerGroups = db.stickerGroups.filter(x => x !== g);
            if (browseGroup === g) browseGroup = 'all';
            render();
            if (ids.length) await purgeStickerIds(ids);
            await persistStickers();
            showToast(`已删除分组「${g}」`);
            return;
        }

        if (name === 'rename-save') {
            const inp = find('#sm-rename-input');
            const t = inp ? inp.value.trim() : '';
            if (!t) return showToast('名字不能为空');
            if (!renameCtx) { sheet = ''; drawSheet(); return; }
            const ctx = renameCtx;
            renameCtx = null;
            if (ctx.kind === 'grp') {
                db.myStickers.forEach(s => {
                    const arr = stickerGroupsOf(s);
                    if (ctx.target === '') {
                        if (!arr.length) setStickerGroups(s, [t]);
                    } else if (arr.includes(ctx.target)) {
                        setStickerGroups(s, arr.map(g => g === ctx.target ? t : g));
                    }
                });
                if (!Array.isArray(db.stickerGroups)) db.stickerGroups = [];
                const gi = db.stickerGroups.indexOf(ctx.target);
                if (gi >= 0) db.stickerGroups[gi] = t;
                else if (db.stickerGroups.indexOf(t) < 0) db.stickerGroups.push(t);
                if (browseGroup === ctx.target) browseGroup = t;
                sheet = 'groups';
                await persistStickers();
            } else if (ctx.kind === 'cat') {
                const c = cats().find(c => c.name === ctx.target);
                if (c) c.name = t;
                persistKaomoji();
                sheet = 'cats';
            } else if (ctx.kind === 'emoji') {
                const s = findEmojiById(ctx.id);
                if (s) s.name = t;
                await persistStickers();
                sheet = 'manageList';
            }
            showToast('已改名');
            render();
            return;
        }

        if (name === 'kao-save') {
            const el = find('#sm-kao-text');
            const text = el ? el.value.trim() : '';
            const catEl = find('#sm-kao-cat');
            const catName = catEl ? catEl.value : (cats()[0] || {}).name;
            if (!text) return showToast('先输入颜文字');
            const list = cats();
            let ti = list.findIndex(c => c.name === catName);
            if (ti < 0) ti = 0;
            if (!list[ti]) return showToast('还没有分类');
            list[ti].items.push(kaoNewItem(text, ''));
            sheet = '';
            persistKaomoji();
            showToast(`已添加到「${list[ti].name}」`);
            render();
            return;
        }
        if (name === 'kao-import-run') {
            const ta = find('#sm-kimp-text');
            const ci = find('#sm-kimp-cat');
            const text = ta ? ta.value.trim() : '';
            const catName = ci ? ci.value : '';
            if (!text) return showToast('先粘贴要导入的内容');
            const list = cats();
            const label = catName || '未分类';
            let target = list[list.findIndex(c => c.name === label)];
            if (!target) { target = kaoPushCat({ name: label, items: [] }); }
            let n = 0;
            text.split('\n').forEach(line => {
                const t = line.trim().replace('：', ':');
                if (!t) return;
                const at = t.indexOf(':');
                if (at < 0) { target.items.push(kaoNewItem(t, '')); n++; return; }
                const desc = t.substring(0, at).trim();
                const kao = t.substring(at + 1).trim();
                if (!kao) return;
                target.items.push(kaoNewItem(kao, desc));
                n++;
            });
            if (!n) return showToast('没解析出有效行');
            sheet = '';
            persistKaomoji();
            showToast(`导入了 ${n} 条颜文字`);
            render();
            return;
        }

        if (name === 'cat-up' || name === 'cat-down') {
            const i = parseInt(node.dataset.i, 10);
            const j = name === 'cat-up' ? i - 1 : i + 1;
            const raw = kaoList();
            const list = cats();
            if (isNaN(i) || j < 0 || j >= list.length) return;
            const ai = raw.indexOf(list[i]);
            const aj = raw.indexOf(list[j]);
            if (ai < 0 || aj < 0) return;
            [raw[ai], raw[aj]] = [raw[aj], raw[ai]];
            if (kaoGroup === String(i)) kaoGroup = String(j);
            else if (kaoGroup === String(j)) kaoGroup = String(i);
            picked.clear();
            persistKaomoji();
            sheet = 'cats';
            render();
            return;
        }
        if (name === 'cat-rename') {
            const i = parseInt(node.dataset.i, 10);
            const c = cats()[i];
            if (!c) return;
            renameCtx = { kind: 'cat', target: c.name };
            sheet = 'rename';
            drawSheet();
            return;
        }
        if (name === 'cat-del') {
            const i = parseInt(node.dataset.i, 10);
            const c = cats()[i];
            if (!c) return;
            askConfirm('删除分类', '', 'do-cat-del', c.name, {
                check: { label: '同时删除该分类下的颜文字', checked: false }
            });
            return;
        }
        if (name === 'do-cat-del') {
            const raw = kaoList();
            const cat = raw.find(c => c && !c.hidden && c.name === arg);
            if (!cat) return;
            const ids = [...new Set((cat.items || []).map(x => x && x.id).filter(Boolean))];
            if (extra && extra.checked) {
                ids.forEach(id => kaoRemoveIdEverywhere(id));
            } else {
                ids.forEach(id => {
                    const inOther = raw.some(c => c !== cat && c && !c.hidden && (c.items || []).some(x => x && x.id === id));
                    if (!inOther) {
                        const hit = kaoFindById(id);
                        if (hit) kaoAddToCat(kaoUnfiledCat(true), hit.item);
                    }
                });
            }
            const ri = raw.indexOf(cat);
            if (ri >= 0) raw.splice(ri, 1);
            picked.clear();
            selectMode = false;
            kaoGroup = 'all';
            render();
            persistKaomoji();
            showToast('已删除');
            return;
        }
    }

    // ==================== 测试用表情包（一次性预置 3 组） ====================
    function testStickerSVG(bg, mood) {
        const eyes = {
            happy: '<path d="M44 62q7-9 14 0" stroke="#3a2f2b" stroke-width="4.4" fill="none" stroke-linecap="round"/><path d="M62 62q7-9 14 0" stroke="#3a2f2b" stroke-width="4.4" fill="none" stroke-linecap="round"/>',
            wink: '<path d="M44 62q7-9 14 0" stroke="#3a2f2b" stroke-width="4.4" fill="none" stroke-linecap="round"/><circle cx="70" cy="60" r="4.6" fill="#3a2f2b"/>',
            wide: '<circle cx="51" cy="61" r="5.4" fill="#3a2f2b"/><circle cx="69" cy="61" r="5.4" fill="#3a2f2b"/><circle cx="52.8" cy="59.2" r="1.7" fill="#fff"/><circle cx="70.8" cy="59.2" r="1.7" fill="#fff"/>',
            flat: '<path d="M45 61h12M63 61h12" stroke="#3a2f2b" stroke-width="4" stroke-linecap="round"/>'
        }[mood] || '';
        const mouth = mood === 'wide'
            ? '<ellipse cx="60" cy="78" rx="7" ry="8" fill="#3a2f2b"/><ellipse cx="60" cy="81" rx="4" ry="3.4" fill="#ff8f8f"/>'
            : '<path d="M54 76q6 6 12 0" stroke="#3a2f2b" stroke-width="4" fill="none" stroke-linecap="round"/>';
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'
            + `<rect width="120" height="120" rx="30" fill="${bg}"/>`
            + '<path d="M38 44 L34 24 L54 34 Z" fill="#fff"/><path d="M82 44 L86 24 L66 34 Z" fill="#fff"/>'
            + '<path d="M40 42 L38 30 L49 35 Z" fill="#ffb3a7"/><path d="M80 42 L82 30 L71 35 Z" fill="#ffb3a7"/>'
            + '<path d="M60 36c-19 0-28 15-28 30 0 17 12 27 28 27s28-10 28-27c0-15-9-30-28-30z" fill="#fff"/>'
            + eyes
            + '<ellipse cx="43" cy="74" rx="5.5" ry="3.6" fill="#ffb3b3" opacity=".75"/>'
            + '<ellipse cx="77" cy="74" rx="5.5" ry="3.6" fill="#ffb3b3" opacity=".75"/>'
            + mouth + '</svg>';
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    async function seedTestPacks() {
        try {
            if (localStorage.getItem('sm_test_packs_v1')) return;
            if (db.myStickers.some(s => String(s.id || '').indexOf('sticker_demo_') === 0)) {
                localStorage.setItem('sm_test_packs_v1', '1');
                return;
            }
            const packs = [
                { group: '测试一 · 奶油猫', bg: '#ffd9c9', moods: ['happy', 'wink', 'wide', 'flat'], names: ['开心', '眨眼', '惊讶', '面瘫'] },
                { group: '测试二 · 果冻蓝', bg: '#cfe4ff', moods: ['happy', 'flat', 'wink', 'wide'], names: ['开心', '面瘫', '眨眼', '惊讶'] },
                { group: '测试三 · 抹茶绿', bg: '#d9efd0', moods: ['wink', 'wide', 'happy', 'flat'], names: ['眨眼', '惊讶', '开心', '面瘫'] }
            ];
            const added = [];
            let serial = 0;
            packs.forEach(p => {
                const short = p.group.split(' · ')[1];
                p.moods.forEach((m, i) => {
                    added.push({
                        id: 'sticker_demo_' + (serial++),
                        name: short + '·' + p.names[i],
                        data: testStickerSVG(p.bg, m),
                        group: p.group,
                        groups: [p.group],
                        lastUsedTime: Date.now() - (20 - serial) * 1000
                    });
                });
            });
            if (!Array.isArray(db.stickerGroups)) db.stickerGroups = [];
            db.stickerGroups = packs.map(p => p.group).concat(db.stickerGroups.filter(g => !packs.some(p => p.group === g)));
            db.myStickers.push(...added);
            await persistStickers();
            localStorage.setItem('sm_test_packs_v1', '1');
            console.log('[表情包] 已预置 3 个测试分组 / ' + added.length + ' 个测试表情');
        } catch (e) {
            console.warn('[表情包] 预置测试表情失败', e);
        }
    }

    // ==================== 接线 ====================
    function init() {
        if (wired) return;
        const el = body();
        if (!el) return;
        wired = true;
        el.addEventListener('click', (e) => {
            const node = e.target.closest('[data-act]');
            if (!node) return;
            e.preventDefault();
            e.stopPropagation();
            act(node.dataset.act, node);
        });
    }

    window.MieStickerManager = {
        async open() {
            if (!document.getElementById(BODY_ID)) return;
            if (typeof window.mieEnsureTableLoaded === 'function') {
                try { await window.mieEnsureTableLoaded('myStickers'); } catch (e) { }
            }
            init();
            tab = 'emoji';
            selectMode = false;
            picked.clear();
            sheet = '';
            descEditMode = false;
            descDraft.clear();
            descEditorId = null;
            moveCtx = null;
            renameCtx = null;
            kaoGroup = 'all';
            browseGroup = 'all';
            closePop();
            await seedTestPacks();
            switchScreen(SCREEN_ID);
            render();
        }
    };
})();
