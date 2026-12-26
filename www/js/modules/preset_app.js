/* ===== 预设 App =====
   把原先藏在「聊天设置 › 聊天预设 › 管理」里的东西抽成一个独立 App。
   任务 1：页面骨架 + 六个场景 + 预设卡列表 + 启用 / 新建 / 改名 / 删除 / 另存副本。
   板块体系、拖动排序、导入导出等留给后续任务，数据结构先按兼容方式加字段。

   数据结构（db.chatPresets[] 每项）：
     { id, name, enabled, isDefault?, author, folder, scope, promptEntries[], regexRules[] }
   全局启用：db.presetApp.activeByScope = { online_solo: 'cp_xxx', online_group: ... }
   内置默认预设（isDefault）不占激活位，始终叠加，只用 enabled 控制开关。 */

(function () {
    'use strict';

    const CHANNELS = [
        { id: 'online', name: '线上', scopes: ['online_solo', 'online_group'] },
        { id: 'call', name: '电话', scopes: ['call_solo', 'call_group'] },
        { id: 'offline', name: '线下', scopes: ['offline_solo', 'offline_multi'] }
    ];

    const SCOPES = {
        online_solo: {
            name: '私聊',
            hint: '线上私聊预设。启用后套用到所有单聊；系统内置的默认预设始终参与，可单独关掉。',
            defaultOn: true
        },
        online_group: {
            name: '群聊',
            hint: '群聊预设。启用后套用到所有群聊，和私聊那套互不影响。',
            defaultOn: false
        },
        call_solo: {
            name: '单人电话',
            hint: '电话预设。启用后套用到所有语音 / 视频通话；电话的说话格式和打字不同，所以单独一套。',
            defaultOn: false
        },
        call_group: {
            name: '群聊电话',
            hint: '群聊电话预设。好几个角色一起说话，格式和单人电话不同，所以单独一套。',
            defaultOn: false
        },
        offline_solo: {
            name: '单人',
            hint: '线下单人预设。启用后套用到「此时此刻」单人故事。',
            defaultOn: false
        },
        offline_multi: {
            name: '多人',
            hint: '线下多人预设。启用后套用到多人线下场景。',
            defaultOn: false
        }
    };

    let activeChannel = 'online';
    let activeScope = 'online_solo';
    let listSearch = '';
    let activeFolder = '';
    let sheetEl = null;
    let dialogEl = null;

    /* ---------- 数据 ---------- */

    function presets() {
        if (typeof _getChatPresets === 'function') return _getChatPresets();
        return (window.db && db.chatPresets) || [];
    }

    function persist() {
        if (typeof _saveChatPresets === 'function') _saveChatPresets(presets());
        else if (window.saveData) saveData();
    }

    function activeMap() {
        if (!db.presetApp) db.presetApp = { activeByScope: {} };
        if (!db.presetApp.activeByScope) db.presetApp.activeByScope = {};
        return db.presetApp.activeByScope;
    }

    // 用户删掉的内置预设 id：记下来，下次启动不再自动恢复
    function deletedBuiltins() {
        if (!db.presetApp) db.presetApp = { activeByScope: {} };
        if (!Array.isArray(db.presetApp.deletedBuiltins)) db.presetApp.deletedBuiltins = [];
        return db.presetApp.deletedBuiltins;
    }

    function isSelfPack(p) {
        return !!(p && p.isDefault && p.contentPack === 'self');
    }

    // 老数据补字段：没有 scope 的一律归到「线上 · 私聊」，这样原来的预设和默认预设原样保留
    function migrate() {
        let changed = false;
        const list = presets();
        list.forEach(p => {
            if (!p.scope || !SCOPES[p.scope]) { p.scope = 'online_solo'; changed = true; }
            if (typeof p.author !== 'string') { p.author = ''; changed = true; }
            if (typeof p.folder !== 'string') { p.folder = ''; changed = true; }
            if (p.credits !== undefined && !Array.isArray(p.credits)) { delete p.credits; changed = true; }
            if (p.authorLocked !== undefined && typeof p.authorLocked !== 'boolean') { p.authorLocked = !!p.authorLocked; changed = true; }
        });
        const map = activeMap();
        // 旧版把全局激活写在 cotSettings.activeChatPresetId，搬到 online_solo
        if (db.cotSettings && db.cotSettings.activeChatPresetId && !map.online_solo) {
            const hit = list.find(p => p.id === db.cotSettings.activeChatPresetId);
            if (hit && !hit.isDefault) { map.online_solo = hit.id; changed = true; }
        }
        if (map.online_solo === undefined) { map.online_solo = null; changed = true; }
        if (changed) persist();
    }

    function listFor(scope) {
        return presets().filter(p => {
            if (p && p.basePromptVersion) return scope === 'online_solo' || scope === 'call_solo';
            return (p.scope || 'online_solo') === scope;
        });
    }

    function isActive(p) {
        if (p.isDefault) return p.enabled !== false;
        return activeMap()[p.scope || 'online_solo'] === p.id;
    }

    function setActive(p) {
        if (p.isDefault) {
            const turningOn = p.enabled === false;
            p.enabled = turningOn;
            if (p.basePromptVersion) {
                // 基础提示词切换：UwU / T.T 互斥，开一套就关掉另一套；也可以两套都关
                if (turningOn) {
                    presets().forEach(x => {
                        if (x && x !== p && x.basePromptVersion && x.enabled !== false) x.enabled = false;
                    });
                }
                persist();
                return;
            }
            const scope = p.scope || 'online_solo';
            const all = presets();
            if (isSelfPack(p)) {
                if (turningOn) {
                    // 本体恋是一整包规则：启用时替掉默认预设，避免两套规则打架
                    all.forEach(x => {
                        if (x && x !== p && x.isDefault && !x.optIn && !isSelfPack(x)
                            && (x.scope || 'online_solo') === scope && x.enabled !== false) {
                            x.enabled = false;
                            p._autoDisabledDefault = x.id;
                        }
                    });
                } else if (p._autoDisabledDefault) {
                    const d = all.find(x => x && x.id === p._autoDisabledDefault);
                    if (d && d.isDefault && d.enabled === false) d.enabled = true;
                    delete p._autoDisabledDefault;
                }
            } else if (turningOn && !p.optIn) {
                // 手动重新打开默认预设时，把同场景的本体恋停掉
                all.forEach(x => {
                    if (x && x !== p && isSelfPack(x) && (x.scope || 'online_solo') === scope && x.enabled !== false) {
                        x.enabled = false;
                        delete x._autoDisabledDefault;
                    }
                });
            }
            persist();
            return;
        }
        const scope = p.scope || 'online_solo';
        const map = activeMap();
        map[scope] = (map[scope] === p.id) ? null : p.id;
        // 线上私聊同步到老的字段，保证旧逻辑 / 备份读取一致
        if (scope === 'online_solo') {
            if (!db.cotSettings) db.cotSettings = {};
            db.cotSettings.activeChatPresetId = map[scope] || '';
        }
        persist();
    }

    function newPreset(name, scope) {
        return {
            id: 'cp_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            name: name,
            enabled: true,
            scope: scope,
            author: '',
            authorLocked: false,
            credits: [],
            folder: '',
            promptEntries: [],
            regexRules: []
        };
    }

    /* 作者 / 底子来源的小图标（灰阶线性，和预设 App 其他图标一致） */
    const PA_ICO = {
        user: '<svg class="pa-ico" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.4"/><path d="M5.5 19c.8-3.2 3.3-5 6.5-5s5.7 1.8 6.5 5"/></svg>',
        lock: '<svg class="pa-ico" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
        link: '<svg class="pa-ico" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/></svg>'
    };

    function creditOf(p) {
        return (window.PresetCredits ? PresetCredits : null);
    }

    /* 预设卡片上的署名 / 底子来源小字（和糯叽叽一样单独一行） */
    function creditLineHtml(p) {
        const C = creditOf(p);
        if (!C) return '';
        const a = String(p.author || '').trim();
        const credits = C.norm(p.credits);
        if (!a && !credits.length && !p.authorLocked) return '';
        const parts = [];
        if (a || p.authorLocked) {
            parts.push(`<span class="pa-credit-item">${p.authorLocked ? PA_ICO.lock : PA_ICO.user}${esc(a || '未署名作者')}</span>`);
        }
        if (credits.length) {
            parts.push(`<span class="pa-credit-item">${PA_ICO.link}底子：${esc(C.label(credits[0]))}${credits.length > 1 ? ' +' + (credits.length - 1) : ''}</span>`);
        }
        return `<div class="pa-credit-line">${parts.join('')}</div>`;
    }

    /* ---------- 渲染 ---------- */

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function renderTabs() {
        const tabs = document.getElementById('pa-tabs');
        const subs = document.getElementById('pa-subtabs');
        if (!tabs || !subs) return;
        const ch = CHANNELS.find(c => c.id === activeChannel) || CHANNELS[0];
        if (ch.scopes.indexOf(activeScope) < 0) activeScope = ch.scopes[0];

        tabs.innerHTML = CHANNELS.map(c =>
            `<button type="button" class="pa-tab${c.id === activeChannel ? ' is-on' : ''}" data-pa-channel="${c.id}">${c.name}</button>`
        ).join('');

        subs.innerHTML = ch.scopes.map(s =>
            `<button type="button" class="pa-chip${s === activeScope ? ' is-on' : ''}" data-pa-scope="${s}">${SCOPES[s].name}</button>`
        ).join('');
    }

    function filteredList() {
        let list = listFor(activeScope);
        if (activeFolder === '__none') list = list.filter(p => !p.folder);
        else if (activeFolder) list = list.filter(p => p.folder === activeFolder);
        const kw = listSearch.trim().toLowerCase();
        if (kw) {
            list = list.filter(p =>
                String(p.name || '').toLowerCase().indexOf(kw) >= 0
                || String(p.author || '').toLowerCase().indexOf(kw) >= 0
                || String(p.folder || '').toLowerCase().indexOf(kw) >= 0
                || (p.promptEntries || []).some(e => (String(e.title || '') + '\n' + String(e.content || '')).toLowerCase().indexOf(kw) >= 0)
            );
        }
        return list;
    }

    function renderFolders() {
        const row = document.getElementById('pa-folder-row');
        if (!row) return;
        const all = listFor(activeScope);
        const folders = [];
        all.forEach(p => { if (p.folder && folders.indexOf(p.folder) < 0) folders.push(p.folder); });
        if (!folders.length) {
            row.innerHTML = '';
            row.style.display = 'none';
            if (activeFolder) activeFolder = '';
            return;
        }
        if (activeFolder && activeFolder !== '__none' && folders.indexOf(activeFolder) < 0) activeFolder = '';
        row.style.display = '';
        row.innerHTML = `<button type="button" class="pa-folder-chip${activeFolder === '' ? ' is-on' : ''}" data-folder="">全部</button>`
            + folders.map(f => `<button type="button" class="pa-folder-chip${activeFolder === f ? ' is-on' : ''}" data-folder="${esc(f)}">${esc(f)}</button>`).join('')
            + (all.some(p => !p.folder) ? `<button type="button" class="pa-folder-chip${activeFolder === '__none' ? ' is-on' : ''}" data-folder="__none">未归档</button>` : '');
    }

    function renderList() {
        const box = document.getElementById('pa-scroll');
        if (!box) return;
        renderFolders();
        const list = filteredList();
        // 内置默认预设置顶，其余按创建顺序
        const ordered = list.filter(p => p.isDefault).concat(list.filter(p => !p.isDefault));

        let html = `<div class="pa-hint">${esc(SCOPES[activeScope].hint)}</div>`;
        if (!ordered.length) {
            html += (listSearch.trim() || activeFolder)
                ? `<div class="pa-empty">没有符合的预设。<br>换个词，或点上面「全部」。</div>`
                : `<div class="pa-empty">这个场景还没有预设。<br>点右上角 ＋ 新建一套。</div>`;
        } else {
            html += '<div class="pa-list">' + ordered.map(p => {
                const on = isActive(p);
                const entries = (p.promptEntries || []).filter(e => e.enabled !== false).length;
                const rules = (p.regexRules || []).filter(r => r.enabled !== false).length;
                const meta = p.basePromptVersion
                    ? '基础提示词'
                    : [`板块 ${entries}`, `正则 ${rules}`, tokenOf(p) + ' token'].join(' · ');
                const bc = boundCount(p);
                const tags = [];
                if (p.isDefault) tags.push('<span class="pa-tag">内置</span>');
                if (on) tags.push('<span class="pa-tag is-on">启用中</span>');
                if (bc) tags.push('<span class="pa-tag">' + bc + (isGroupScope(p.scope || 'online_solo') ? ' 个群' : ' 个角色') + '</span>');
                const sysOff = Object.keys(p.sysBlocks || {}).filter(k => p.sysBlocks[k] === false).length;
                if (sysOff) tags.push('<span class="pa-tag">系统 -' + sysOff + '</span>');
                const thMode = p.thinking && p.thinking.mode;
                if (thMode === 'off') tags.push('<span class="pa-tag">不思考</span>');
                else if (thMode === 'preset') tags.push('<span class="pa-tag">思维链·指定</span>');
                else if (thMode === 'custom') tags.push('<span class="pa-tag">思维链·自定</span>');
                if (p.folder) tags.push('<span class="pa-tag">' + esc(p.folder) + '</span>');
                return `<div class="pa-card" data-pa-card="${esc(p.id)}">
    <div class="pa-card-name"><span class="pa-card-name-text">${esc(p.name || '未命名预设')}</span>${tags.join('')}<button type="button" class="pa-more pa-card-more" data-pa-more="${esc(p.id)}" aria-label="更多">⋯</button></div>
    <div class="pa-card-main" data-pa-open="${esc(p.id)}">
        <div class="pa-card-meta">${meta}</div>
        ${p.desc ? `<div class="pa-card-desc">${esc(p.desc)}</div>` : ''}
        ${creditLineHtml(p)}
    </div>
    <div class="pa-card-actions">
        <button type="button" class="pa-btn is-mini${on ? ' is-on' : ''}" data-pa-toggle="${esc(p.id)}">${on ? '停用' : '启用'}</button>
        <button type="button" class="pa-btn is-mini" data-pa-edit="${esc(p.id)}">编辑</button>
        ${p.basePromptVersion ? '' : `<button type="button" class="pa-btn is-mini" data-pa-dupe="${esc(p.id)}">复制</button>
        <button type="button" class="pa-btn is-mini" data-pa-export="${esc(p.id)}">导出</button>`}
        <button type="button" class="pa-btn is-mini" data-pa-del="${esc(p.id)}">删除</button>
    </div>
</div>`;
            }).join('') + '</div>';
            if (!listSearch.trim() && !activeFolder) {
                html += '<button type="button" class="pa-add-bottom" id="pa-add-bottom">＋ 新增预设</button>';
            }
        }
        box.innerHTML = html;
    }

    function render() {
        migrate();
        if (editorId && presetById(editorId)) {
            showEditorView();
            bindEditorOnce();
            renderEditor();
            return;
        }
        editorId = null;
        showListView();
        renderTabs();
        renderList();
    }

    /* ---------- 底部操作面板 ---------- */

    function ensureSheet() {
        if (sheetEl) return sheetEl;
        sheetEl = document.createElement('div');
        sheetEl.className = 'pa-mask';
        sheetEl.id = 'pa-sheet-mask';
        sheetEl.innerHTML = '<div class="pa-sheet" id="pa-sheet"></div>';
        document.body.appendChild(sheetEl);
        sheetEl.addEventListener('click', ev => {
            if (ev.target === sheetEl) closeSheet();
        });
        return sheetEl;
    }

    function closeSheet() {
        if (sheetEl) sheetEl.classList.remove('show');
    }

    function openSheet(title, items) {
        const mask = ensureSheet();
        const sheet = mask.querySelector('#pa-sheet');
        sheet.innerHTML = `<div class="pa-sheet-title">${esc(title)}</div>`
            + items.map((it, i) => `<button type="button" class="pa-sheet-item${it.danger ? ' is-danger' : ''}" data-pa-item="${i}">${esc(it.label)}</button>`).join('')
            + '<button type="button" class="pa-sheet-item pa-sheet-cancel" data-pa-item="cancel">取消</button>';
        sheet.querySelectorAll('[data-pa-item]').forEach(btn => {
            btn.addEventListener('click', () => {
                const k = btn.dataset.paItem;
                closeSheet();
                if (k === 'cancel') return;
                const fn = items[Number(k)];
                if (fn && typeof fn.onClick === 'function') setTimeout(fn.onClick, 120);
            });
        });
        mask.classList.add('show');
    }

    /* ---------- 输入弹窗 ---------- */

    function ensureDialog() {
        if (dialogEl) return dialogEl;
        dialogEl = document.createElement('div');
        dialogEl.className = 'pa-dialog-mask';
        dialogEl.id = 'pa-dialog-mask';
        dialogEl.innerHTML = `<div class="pa-dialog">
    <div class="pa-dialog-title" id="pa-dialog-title"></div>
    <input type="text" class="pa-dialog-input" id="pa-dialog-input" maxlength="30">
    <div class="pa-dialog-actions">
        <button type="button" class="pa-dialog-btn" id="pa-dialog-cancel">取消</button>
        <button type="button" class="pa-dialog-btn is-primary" id="pa-dialog-ok">确定</button>
    </div>
</div>`;
        document.body.appendChild(dialogEl);
        return dialogEl;
    }

    function askName(title, value, onOk, allowEmpty) {
        const mask = ensureDialog();
        const input = mask.querySelector('#pa-dialog-input');
        mask.querySelector('#pa-dialog-title').textContent = title;
        input.maxLength = allowEmpty ? 200 : 30;
        input.value = value || '';
        const submit = () => {
            const v = (input.value || '').trim();
            if (!v && !allowEmpty) { input.focus(); return; }
            mask.classList.remove('show');
            onOk(v);
        };
        const okBtn = mask.querySelector('#pa-dialog-ok');
        const cancelBtn = mask.querySelector('#pa-dialog-cancel');
        okBtn.onclick = submit;
        cancelBtn.onclick = () => mask.classList.remove('show');
        input.onkeydown = (ev) => {
            if (ev.key === 'Enter') { ev.preventDefault(); submit(); }
        };
        mask.classList.add('show');
        setTimeout(() => { input.focus(); input.select(); }, 60);
    }

    /* ---------- 操作 ---------- */

    function createPreset() {
        askName('新建预设', '', (name) => {
            const p = newPreset(name, activeScope);
            const list = presets();
            list.push(p);
            persist();
            render();
            if (window.showToast) showToast('已新建预设「' + name + '」');
        });
    }

    function renamePreset(p) {
        askName('重命名预设', p.name, (name) => {
            p.name = name;
            persist();
            render();
        });
    }

    function duplicatePreset(p) {
        const copy = JSON.parse(JSON.stringify(p));
        copy.id = 'cp_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        copy.name = p.name + ' (副本)';
        copy.isDefault = false;
        // 副本是用户自己的普通预设，不带内置包的替代/恢复标记
        delete copy.contentPack;
        delete copy.basePromptVersion;
        delete copy._autoDisabledDefault;
        copy.scope = p.scope || activeScope;
        // 另存副本＝署你自己的名；原预设（内置记「官方」）记进底子来源，删不掉
        const C = creditOf(p);
        if (C) {
            const cr = C.copyFields(p);
            copy.author = cr.author;
            copy.authorLocked = cr.authorLocked;
            copy.credits = cr.credits;
        } else {
            copy.author = '';
            copy.authorLocked = false;
            copy.credits = [];
        }
        (copy.promptEntries || []).forEach((e, i) => { e.id = 'pe_' + Date.now() + '_' + i; });
        (copy.regexRules || []).forEach((r, i) => { r.id = 'rr_' + Date.now() + '_' + i; });
        const list = presets();
        list.push(copy);
        persist();
        render();
        if (window.showToast) showToast('已另存为「' + copy.name + '」');
    }

    function deletePreset(p) {
        const builtin = !!p.isDefault;
        const msg = builtin
            ? '删除内置预设「' + p.name + '」？\n内置预设删掉后不会再自动恢复。'
            : '删除预设「' + p.name + '」？删除后无法恢复。';
        if (!confirm(msg)) return;
        const list = presets();
        const i = list.findIndex(x => x.id === p.id);
        if (i >= 0) list.splice(i, 1);
        if (builtin) {
            const del = deletedBuiltins();
            if (del.indexOf(p.id) < 0) del.push(p.id);
        }
        // 本体恋启用时如果替掉了默认预设，删掉本体恋后把默认预设恢复回来
        if (p._autoDisabledDefault) {
            const d = list.find(x => x && x.id === p._autoDisabledDefault);
            if (d && d.isDefault && d.enabled === false) d.enabled = true;
        }
        // 顺手解开所有绑到这个预设的对象，别留悬空 id
        scopeTargets(p.scope || 'online_solo').forEach(t => {
            if (boundIdOf(t.obj, p.scope || 'online_solo') === p.id) setExclusiveChatPreset(t.obj, p.scope || 'online_solo', '');
            if (t.obj.presetBlockOverrides) delete t.obj.presetBlockOverrides[p.id];
        });
        const map = activeMap();
        Object.keys(map).forEach(k => { if (map[k] === p.id) map[k] = null; });
        if (db.cotSettings && db.cotSettings.activeChatPresetId === p.id) db.cotSettings.activeChatPresetId = '';
        persist();
        render();
    }

    /* 调整预设在本场景列表里的顺序（内置预设不参与） */
    function movePresetOrder(p, where) {
        const all = db.chatPresets || [];
        const scope = p.scope || 'online_solo';
        const idxs = [];
        all.forEach((x, i) => { if (x && !x.isDefault && (x.scope || 'online_solo') === scope) idxs.push(i); });
        const pos = idxs.indexOf(all.indexOf(p));
        if (pos < 0) return;
        let target = pos;
        if (where === 'top') target = 0;
        else if (where === 'bottom') target = idxs.length - 1;
        else target = pos + where;
        if (target < 0 || target >= idxs.length || target === pos) {
            if (window.showToast) showToast(where === 'top' || where === -1 ? '已经在最上面了' : '已经在最下面了');
            return;
        }
        const items = idxs.map(i => all[i]);
        items.splice(pos, 1);
        items.splice(target, 0, p);
        idxs.forEach((slot, k) => { all[slot] = items[k]; });
        persist();
        renderList();
        if (window.showToast) showToast('已调整顺序');
    }

    function openMore(id) {
        const p = presets().find(x => x.id === id);
        if (!p) return;
        const items = [];
        const isGroupScope = p.scope === 'online_group' || p.scope === 'call_group';
        const bindLabel = isGroupScope ? '指定给群…' : '指定给角色…';
        if (p.basePromptVersion) {
            items.push({ label: '查看基础提示词', onClick: () => openEditor(p.id) });
            items.push({ label: '删除内置预设', danger: true, onClick: () => deletePreset(p) });
            openSheet('内置基础提示词', items);
            return;
        }
        if (p.isDefault) {
            items.push({ label: '编辑板块（只读）', onClick: () => openEditor(p.id) });
            items.push({ label: '另存为副本（可自由改）', onClick: () => duplicatePreset(p) });
            items.push({ label: '导出这套', onClick: () => exportPresets([p]) });
            items.push({ label: '删除内置预设', danger: true, onClick: () => deletePreset(p) });
            openSheet('内置预设（内容只读）', items);
            return;
        }
        items.push({ label: '编辑板块', onClick: () => openEditor(p.id) });
        items.push({
            label: '排序（置顶 / 上移 / 下移 / 置底）…', onClick: () => openSheet('「' + (p.name || '') + '」在列表里的位置', [
                { label: '置顶', onClick: () => movePresetOrder(p, 'top') },
                { label: '上移', onClick: () => movePresetOrder(p, -1) },
                { label: '下移', onClick: () => movePresetOrder(p, 1) },
                { label: '置底', onClick: () => movePresetOrder(p, 'bottom') }
            ])
        });
        items.push({ label: bindLabel, onClick: () => openBindPanel(p.id) });
        items.push({ label: '文件夹…', onClick: () => pickFolder(p) });
        if (p.authorLocked) {
            items.push({
                label: '作者：' + (p.author || '未署名作者') + '（已锁定）',
                onClick: () => { if (window.showToast) showToast('导入的预设作者署名已锁定，另存为副本后可重新署名'); }
            });
        } else {
            items.push({ label: '作者：' + (p.author || '未填写'), onClick: () => askName('作者署名', p.author || '', (v) => { p.author = v; persist(); render(); }) });
        }
        items.push({ label: 'token 明细', onClick: () => openTokenDetail(p) });
        items.push({ label: '导出这套', onClick: () => exportPresets([p]) });
        items.push({ label: '重命名', onClick: () => renamePreset(p) });
        items.push({ label: '另存为副本', onClick: () => duplicatePreset(p) });
        items.push({ label: '删除预设', danger: true, onClick: () => deletePreset(p) });
        openSheet(p.name, items);
    }

    /* ---------- 库管理：文件夹 / 导入导出 / token 明细 / 跨预设复制 ---------- */

    function pickFolder(p) {
        const all = presets();
        const folders = [];
        all.forEach(x => { if (x.folder && folders.indexOf(x.folder) < 0) folders.push(x.folder); });
        const items = folders.map(f => ({
            label: (p.folder === f ? '✓ ' : '') + f,
            onClick: () => { p.folder = f; persist(); render(); }
        }));
        items.push({
            label: '新建文件夹…', onClick: () => askName('新建文件夹', '', (name) => {
                p.folder = name; persist(); render();
            })
        });
        if (p.folder) items.push({ label: '移出文件夹', onClick: () => { p.folder = ''; persist(); render(); } });
        openSheet('放到哪个文件夹', items);
    }

    const NUO_MODE = {
        online_solo: 'online', online_group: 'group', call_solo: 'call',
        call_group: 'groupCall', offline_solo: 'offlineSolo', offline_multi: 'offlineMulti'
    };
    const NUO_SCOPE = {
        online: 'online_solo', group: 'online_group', call: 'call_solo',
        groupCall: 'call_group', offlineSolo: 'offline_solo', offlineMulti: 'offline_multi'
    };

    function entryDepth(e) {
        const n = parseInt(e && e.depth, 10);
        return Number.isFinite(n) ? Math.max(0, Math.min(99, n)) : 4;
    }

    function ruleMeta(r) {
        if (typeof window.chatPresetRuleMeta === 'function') return window.chatPresetRuleMeta(r);
        const x = r || {};
        const validRole = (x.role === 'user' || x.role === 'ai' || x.role === 'both') ? x.role : '';
        const hasPhase = x.applyOnPrompt !== undefined || x.applyOnDisplay !== undefined;
        if (hasPhase) return { applyOnPrompt: x.applyOnPrompt !== false, applyOnDisplay: x.applyOnDisplay !== false, role: validRole || 'both' };
        if (validRole) return { applyOnPrompt: true, applyOnDisplay: true, role: validRole };
        if (x.scope === 'ai') return { applyOnPrompt: false, applyOnDisplay: true, role: 'both' };
        if (x.scope === 'user') return { applyOnPrompt: true, applyOnDisplay: false, role: 'both' };
        return { applyOnPrompt: true, applyOnDisplay: true, role: 'both' };
    }

    function ruleDesc(r) {
        if (typeof window.chatPresetRuleDesc === 'function') return window.chatPresetRuleDesc(r);
        const m = ruleMeta(r);
        const phases = [];
        if (m.applyOnPrompt) phases.push('送 AI 时');
        if (m.applyOnDisplay) phases.push('显示时');
        return (phases.length ? phases.join(' + ') : '未启用') + ' · ' + ({ both: '双方', user: '用户', ai: 'AI' }[m.role] || '双方');
    }

    // 糯叽叽正则 → MIE 统一字段（两个时机开关 + 独立作用对象；缺开关时默认两个时机都开）
    function nuoRuleToMie(r) {
        const hasFlags = r && (r.applyOnPrompt !== undefined || r.applyOnDisplay !== undefined);
        const role = (r && (r.role === 'user' || r.role === 'ai' || r.role === 'both')) ? r.role
            : ((r && (r.scope === 'user' || r.scope === 'ai' || r.scope === 'both')) ? r.scope : 'both');
        return {
            applyOnPrompt: hasFlags ? r.applyOnPrompt !== false : true,
            applyOnDisplay: hasFlags ? r.applyOnDisplay !== false : true,
            role: role
        };
    }

    /* 糯叽叽原生系统板块 marker（blocks 里 type:'marker'）→ MIE 的系统板块。
       世界书四档、长期/牵绊/总结记忆、行为小段、通话规则已经拆成独立细板块；
       其余糯叽叽细 marker（群聊/线下里 MIE 暂时合成一段的）仍按最接近的细板块归并。 */
    const NUO_MARKER_TO_MIE = {
        soul: 'persona', innerState: 'persona', relation: 'persona', cast: 'persona', charProfiles: 'persona',
        participants: 'persona', roster: 'persona', group: 'persona', groupRel: 'persona', outline: 'persona',
        contacts: 'persona', bond: 'persona', notice: 'persona', activity: 'persona', groupRules: 'persona',
        socialAlt: 'persona', mentalModel: 'persona',
        userPersona: 'userPersona', userProfile: 'userPersona', userFacts: 'userPersona',
        worldbookJailbreak: 'worldbookJailbreak', worldbookHigh: 'worldbookHigh',
        worldbookMedium: 'worldbookMedium', worldbookLow: 'worldbookLow',
        memoryLong: 'memoryLong', memoryRecap: 'memoryRecap', recap: 'memoryRecap', groupRecap: 'memoryRecap',
        memories: 'memoryRecap', memory: 'memoryRecap', episode: 'memoryRecap',
        bridge: 'bridge', npcBridge: 'bridge',
        callLog: 'callLog',
        timeAware: 'time', schedule: 'time', health: 'time',
        direction: 'format', format: 'format', exec: 'format', style: 'format',
        functions: 'format', bilingual: 'format', system: 'format', frame: 'format',
        callTraits: 'callRules', joinRules: 'callRules', execute: 'callRules', beforeSpeak: 'callRules', appData: 'callRules',
        humanlike: 'humanlike', discipline: 'discipline', behavior: 'discipline',
        status: 'status', moments: 'moments', keepsake: 'keepsake'
    };

    /* MIE 的细板块 → 导出时回写为糯叽叽认识的 marker key（关掉某个细板块时，把这些 marker 都标成 disabled） */
    const MIE_TO_NUO_MARKERS = {
        worldbookJailbreak: ['worldbookJailbreak'],
        worldbookHigh: ['worldbookHigh'],
        worldbookMedium: ['worldbookMedium'],
        worldbookLow: ['worldbookLow'],
        persona: ['soul', 'innerState', 'relation', 'socialAlt', 'mentalModel'],
        userPersona: ['userProfile', 'userPersona'],
        memoryLong: ['memoryLong'],
        bridge: ['bridge'],
        memoryRecap: ['memoryRecap'],
        time: ['timeAware', 'schedule', 'health'],
        format: ['format', 'functions', 'style'],
        callRules: ['callTraits', 'joinRules', 'execute', 'beforeSpeak'],
        callLog: ['callLog'],
        humanlike: ['humanlike'],
        discipline: ['discipline'],
        status: ['status'],
        moments: ['moments'],
        keepsake: ['keepsake']
    };

    /* 读糯叽叽原生 blocks 里的 marker：
       - 系统板块 marker 的 enabled:false / removed:true → 对应 MIE 大类关掉
       - key:'thinking' 的 marker → 读 thinkingPresetId / thinkingCustom（包括 enabled 关掉＝不思考）
       - key:'prose' 的 marker → 顺手把 proseCustom 收成线下文风 */
    function applyNuojijiNativeBlocks(p, blocks, opts) {
        const o = opts || {};
        const catStates = {};
        let sawThinking = false;
        (Array.isArray(blocks) ? blocks : []).forEach(b => {
            if (!b || b.type !== 'marker' || !b.key) return;
            const enabled = b.enabled !== false && b.removed !== true;
            if (b.key === 'thinking') {
                sawThinking = true;
                const custom = String(b.thinkingCustom || '').trim();
                const pid = String(b.thinkingPresetId || '').trim();
                if (!enabled) p.thinking = { mode: 'off' };
                else if (custom) p.thinking = { mode: 'custom', custom: custom.slice(0, 20000) };
                else if (pid) p.thinking = { mode: 'preset', presetId: pid.slice(0, 60), callPresetId: pid.slice(0, 60) };
                else delete p.thinking;
                return;
            }
            if (b.key === 'prose') {
                const pc = String(b.proseCustom || '').trim();
                if (enabled && pc && !o.keepStyleText) p.styleText = pc.slice(0, 20000);
                return;
            }
            const cat = NUO_MARKER_TO_MIE[b.key];
            if (!cat) return;
            if (!catStates[cat]) catStates[cat] = [];
            catStates[cat].push(enabled);
        });
        Object.keys(catStates).forEach(cat => {
            const states = catStates[cat];
            if (states.every(Boolean)) {
                if (p.sysBlocks) {
                    delete p.sysBlocks[cat];
                    if (!Object.keys(p.sysBlocks).length) delete p.sysBlocks;
                }
            } else {
                p.sysBlocks = p.sysBlocks || {};
                p.sysBlocks[cat] = false;
            }
        });
        if (!sawThinking) { /* 没有 thinking marker 时保持 follow / 已有设置不动 */ }
    }

    // MIE 预设 → nuojiji 单份预设文件（nuojiji 打开即可导入）
    function serializePreset(p) {
        const blocks = [];
        const groupName = {};
        const groupOpen = {};
        const groupNote = {};
        (p.blockGroups || []).forEach((g, i) => {
            groupName[g.id] = g.name || ('分组' + (i + 1));
            groupOpen[g.id] = g.open !== false;
            if (g.note) groupNote[g.id] = String(g.note);
        });
        let cur = '';
        let n = 0;
        const closeGroup = () => {
            if (!cur) return;
            n++;
            blocks.push({ id: 'ge' + n, key: 'ge' + n, type: 'groupEnd', enabled: true });
            cur = '';
        };
        (p.promptEntries || []).forEach(e => {
            const gid = e.groupId && groupName[e.groupId] ? e.groupId : '';
            if (gid !== cur) {
                closeGroup();
                if (gid) {
                    n++;
                    blocks.push({ id: 'gp' + n, key: 'gp' + n, type: 'group', name: groupName[gid], collapsed: groupOpen[gid] === false, enabled: true, note: groupNote[gid] || '' });
                    cur = gid;
                }
            }
            n++;
            const b = {
                id: 'blk' + n, key: 'blk' + n, type: 'custom',
                role: (e.role === 'user' || e.role === 'assistant') ? e.role : 'system',
                name: e.title || '', content: e.content || '',
                enabled: e.enabled !== false,
                injection: { position: 'relative', depth: 0 }
            };
            const d = entryDepth(e);
            if (e.position === 'deep') { b.injection = { position: 'depth', depth: d }; b._mie = { position: 'deep', depth: d }; }
            if (e.position === 'tail') { b.zone = 'tail'; b._mie = { position: 'tail' }; }
            if (e.note) b.note = String(e.note);
            blocks.push(b);
        });
        closeGroup();
        // 把 MIE 的系统板块开关 / 思维链回写成糯叽叽原生 marker，导出给糯叽叽也能直接认
        const pushMarker = (key, enabled, extra) => {
            blocks.push({
                id: 'm_' + key + '_' + blocks.length, key: key, type: 'marker', role: 'system',
                enabled: enabled !== false, injection: { position: 'relative', depth: 0 },
                ...(extra || {})
            });
        };
        const sbLib = (window.SysBlocks && Array.isArray(window.SysBlocks.LIB)) ? window.SysBlocks.LIB : null;
        if (sbLib) {
            sbLib.forEach(b => {
                let on = true;
                try { on = window.SysBlocks.stateOf(p, b.key); } catch (e) { on = true; }
                if (on) return;
                (MIE_TO_NUO_MARKERS[b.key] || []).forEach(mk => pushMarker(mk, false));
            });
        } else {
            Object.keys(p.sysBlocks || {}).forEach(cat => {
                if (p.sysBlocks[cat] !== false) return;
                (MIE_TO_NUO_MARKERS[cat] || [cat]).forEach(mk => pushMarker(mk, false));
            });
        }
        const _thExport = p.thinking && typeof p.thinking === 'object' ? p.thinking : null;
        if (_thExport && _thExport.mode && _thExport.mode !== 'follow') {
            const extra = {};
            if (_thExport.mode === 'custom' && _thExport.custom) extra.thinkingCustom = String(_thExport.custom);
            if (_thExport.mode === 'preset') {
                const pid = String(_thExport.presetId || _thExport.callPresetId || '').trim();
                if (pid) extra.thinkingPresetId = pid;
            }
            pushMarker('thinking', _thExport.mode !== 'off', extra);
        }
        return {
            __nuojijiChatPreset: true,
            name: p.name || '未命名预设',
            author: p.author || '',
            credits: creditOf(p) ? creditOf(p).norm(p.credits) : [],
            mode: NUO_MODE[p.scope] || 'online',
            blocks: blocks,
            regexRules: (p.regexRules || []).map((r, i) => {
                const rm = ruleMeta(r);
                return {
                    id: 'rx' + i, name: r.name || '', pattern: r.pattern || '', replacement: r.replacement || '',
                    flags: r.flags || 'g',
                    applyOnPrompt: rm.applyOnPrompt,
                    applyOnDisplay: rm.applyOnDisplay,
                    enabled: r.enabled !== false, scene: 'all', role: rm.role, order: i
                };
            }),
            params: (p.params && typeof p.params === 'object') ? JSON.parse(JSON.stringify(p.params)) : {},
            triggers: JSON.parse(JSON.stringify(p.triggers || [])),
            styleText: p.styleText || '',
            _mie: {
                scope: p.scope || 'online_solo', folder: p.folder || '', styleId: p.styleId || '',
                // 系统板块开关只有 MIE 认；糯叽叽读到多余的字段会忽略
                sysBlocks: (p.sysBlocks && Object.keys(p.sysBlocks).length) ? JSON.parse(JSON.stringify(p.sysBlocks)) : undefined,
                // 这套预设自己的思维链选择；糯叽叽读到会忽略
                thinking: (p.thinking && p.thinking.mode && p.thinking.mode !== 'follow') ? JSON.parse(JSON.stringify(p.thinking)) : undefined
            }
        };
    }

    /* 只收库里认识的 key、值必须是布尔，别把脏数据带进预设 */
    function pickSysBlocks(src) {
        const out = {};
        let hasLib = false;
        try { hasLib = !!(window.SysBlocks && SysBlocks.LIB && SysBlocks.LIB.length); } catch (e) { hasLib = false; }
        Object.keys(src || {}).forEach(k => {
            if (hasLib) {
                let known = false;
                try {
                    known = (typeof SysBlocks.isKnownKey === 'function')
                        ? SysBlocks.isKnownKey(k)
                        : SysBlocks.LIB.some(b => b.key === k) || ['worldbook', 'memory', 'guideline'].indexOf(k) >= 0;
                } catch (e) { known = false; }
                if (!known) return;
            }
            if (typeof src[k] === 'boolean') out[k] = src[k];
        });
        return out;
    }

    /* 思维链字段的兜底过滤：没有 SysBlocks 时手工挑一遍，避免导入脏数据 */
    function pickThinkingSafe(src) {
        if (window.SysBlocks && SysBlocks.pickThinking) {
            try { return SysBlocks.pickThinking(src); } catch (e) { return null; }
        }
        if (!src || typeof src !== 'object') return null;
        if (['off', 'preset', 'custom'].indexOf(src.mode) < 0) return null;
        const out = { mode: src.mode };
        if (src.presetId) out.presetId = String(src.presetId);
        if (src.callPresetId) out.callPresetId = String(src.callPresetId);
        if (src.custom) out.custom = String(src.custom);
        return out;
    }

    // nuojiji 单份预设文件 → MIE 预设
    function fromNuojiji(raw, fallbackScope) {
        const stamp = Date.now() + '_' + Math.floor(Math.random() * 100000);
        const mieScope = raw._mie && SCOPES[raw._mie.scope] ? raw._mie.scope : '';
        const p = {
            id: 'cp_' + stamp,
            name: String(raw.name || '导入的预设').slice(0, 40),
            enabled: true,
            scope: NUO_SCOPE[raw.mode] || mieScope || (SCOPES[fallbackScope] ? fallbackScope : 'online_solo'),
            author: String(raw.author || ''),
            authorLocked: true,
            credits: [],
            folder: String((raw._mie && raw._mie.folder) || ''),
            promptEntries: [], regexRules: [], blockGroups: []
        };
        // 导入的预设：作者署名锁死，底子来源原样收下
        if (creditOf(p)) {
            const cr = creditOf(p).importFields(raw);
            p.author = cr.author;
            p.authorLocked = cr.authorLocked;
            p.credits = cr.credits;
        }
        let groupId = '';
        let k = 0;
        (Array.isArray(raw.blocks) ? raw.blocks : []).forEach(b => {
            if (!b || typeof b !== 'object') return;
            if (b.type === 'group') {
                k++;
                groupId = 'pg_' + stamp + '_' + k;
                p.blockGroups.push({ id: groupId, name: String(b.name || '分组'), open: b.collapsed !== true, ...(b.note ? { note: String(b.note) } : {}) });
                return;
            }
            if (b.type === 'groupEnd') { groupId = ''; return; }
            if (b.type !== 'custom') return;   // marker 等内置块跳过
            if (!String(b.content || '').trim() && !b.name) return;
            k++;
            const item = {
                id: 'pe_' + stamp + '_' + k,
                title: String(b.name || ''),
                content: String(b.content || ''),
                enabled: b.enabled !== false,
                groupId: groupId
            };
            const pos = (b._mie && b._mie.position)
                || (b.zone === 'tail' ? 'tail' : ((b.injection && b.injection.position === 'depth') ? 'deep' : ''));
            if (pos === 'deep') {
                item.position = 'deep';
                const rawDepth = (b._mie && b._mie.depth != null) ? b._mie.depth : (b.injection && b.injection.depth);
                item.depth = entryDepth({ depth: rawDepth });
            } else if (pos === 'tail') {
                item.position = 'tail';
            }
            if (b.role === 'user' || b.role === 'assistant') item.role = b.role;
            if (b.note) item.note = String(b.note);
            p.promptEntries.push(item);
        });
        (Array.isArray(raw.regexRules) ? raw.regexRules : []).forEach((r, i) => {
            if (!r || (!r.pattern && !r.name)) return;
            const rm = nuoRuleToMie(r);
            p.regexRules.push({
                id: 'rr_' + stamp + '_' + i,
                name: String(r.name || ''),
                pattern: String(r.pattern || ''),
                flags: (String(r.flags || 'g').replace(/[^gimsuy]/g, '') || 'g'),
                replacement: String(r.replacement || ''),
                applyOnPrompt: rm.applyOnPrompt,
                applyOnDisplay: rm.applyOnDisplay,
                role: rm.role,
                enabled: r.enabled !== false
            });
        });
        // 先读糯叽叽原生 blocks 里的系统板块 marker、thinking marker、prose marker
        applyNuojijiNativeBlocks(p, raw.blocks);
        // 自家导出同时写了 _mie 字段：再盖一遍，保证来回导入不丢
        if (raw._mie && raw._mie.sysBlocks && typeof raw._mie.sysBlocks === 'object') {
            const rawSb = raw._mie.sysBlocks;
            // _mie 是自家导出，优先级高于原生 marker：如果它用旧粗 key（worldbook/memory/guideline）
            // 覆盖开关，先把原生 marker 刚写出来的同一组细板块清掉，避免旧粗开关被细 key 挡住。
            try {
                if (window.SysBlocks && Array.isArray(SysBlocks.LIB) && p.sysBlocks) {
                    Object.keys(rawSb).forEach(lk => {
                        SysBlocks.LIB.forEach(b => {
                            if (b.legacy && b.legacy.indexOf(lk) >= 0) delete p.sysBlocks[b.key];
                        });
                    });
                }
            } catch (e) { /* 忽略 */ }
            const sb = pickSysBlocks(rawSb);
            p.sysBlocks = Object.assign({}, p.sysBlocks || {}, sb);
            Object.keys(p.sysBlocks).forEach(k => { if (p.sysBlocks[k] === true) delete p.sysBlocks[k]; });
            if (!Object.keys(p.sysBlocks).length) delete p.sysBlocks;
        }
        const _thNuo = pickThinkingSafe(raw._mie && raw._mie.thinking);
        if (_thNuo) p.thinking = _thNuo;
        // 我这边多存的东西：生成参数、文风、触发器规则（糯叽叽读不懂就忽略，不影响导入）
        if (raw.params && typeof raw.params === 'object') p.params = JSON.parse(JSON.stringify(raw.params));
        if (raw.styleText) p.styleText = String(raw.styleText);
        if (raw._mie && raw._mie.styleId) p.styleId = String(raw._mie.styleId);
        if (Array.isArray(raw.triggers) && raw.triggers.length) {
            p.triggers = JSON.parse(JSON.stringify(raw.triggers)).map((t, i) => {
                t.id = 'tg_' + stamp + '_' + i;
                delete t.__orphan;
                return t;
            });
        }
        return p;
    }

    function deserializePreset(obj, fallbackScope) {
        if (obj && typeof obj === 'object' && obj.__nuojijiChatPreset) return fromNuojiji(obj, fallbackScope);
        const stamp = Date.now() + '_' + Math.floor(Math.random() * 100000);
        const p = {
            id: 'cp_' + stamp,
            name: String(obj.name || '导入的预设').slice(0, 40),
            enabled: true,
            scope: SCOPES[obj.scope] ? obj.scope : (fallbackScope || 'online_solo'),
            author: String(obj.author || ''),
            authorLocked: true,
            credits: [],
            folder: String(obj.folder || ''),
            promptEntries: [], regexRules: [], blockGroups: []
        };
        if (creditOf(p)) {
            const cr = creditOf(p).importFields(obj);
            p.author = cr.author;
            p.authorLocked = cr.authorLocked;
            p.credits = cr.credits;
        }
        const gmap = {};
        (obj.groups || []).forEach((g, i) => {
            const nid = 'pg_' + stamp + '_' + i;
            gmap[g.key || ('g' + i)] = nid;
            p.blockGroups.push({ id: nid, name: String(g.name || '分组'), open: g.open !== false });
        });
        (obj.entries || []).forEach((e, i) => {
            if (!e || (!e.content && !e.title)) return;
            const item = {
                id: 'pe_' + stamp + '_' + i,
                title: String(e.title || ''),
                content: String(e.content || ''),
                enabled: e.enabled !== false,
                groupId: e.group ? (gmap[e.group] || '') : ''
            };
            if (e.position === 'deep') { item.position = 'deep'; item.depth = entryDepth(e); }
            else if (e.position === 'tail') item.position = 'tail';
            if (e.role === 'user' || e.role === 'assistant') item.role = e.role;
            if (e.note) item.note = String(e.note);
            p.promptEntries.push(item);
        });
        (obj.regexRules || []).forEach((r, i) => {
            if (!r || !r.pattern) return;
            const rm = ruleMeta(r);
            p.regexRules.push({
                id: 'rr_' + stamp + '_' + i,
                name: String(r.name || ''),
                pattern: String(r.pattern),
                flags: String(r.flags || 'g').replace(/[^gimsuy]/g, '') || 'g',
                replacement: String(r.replacement || ''),
                applyOnPrompt: rm.applyOnPrompt,
                applyOnDisplay: rm.applyOnDisplay,
                role: rm.role,
                enabled: r.enabled !== false
            });
        });
        if (obj._mie && obj._mie.sysBlocks && typeof obj._mie.sysBlocks === 'object') {
            p.sysBlocks = pickSysBlocks(obj._mie.sysBlocks);
        }
        const _thMie = pickThinkingSafe(obj._mie && obj._mie.thinking);
        if (_thMie) p.thinking = _thMie;
        if (!p.thinking) {
            const _thFlat = pickThinkingSafe(obj.thinking);
            if (_thFlat) p.thinking = _thFlat;
        }
        // 旧版 MIE 档也带上这些扩展字段（有就带上，没有就算了）
        if (obj.params && typeof obj.params === 'object') p.params = JSON.parse(JSON.stringify(obj.params));
        if (obj.styleText) p.styleText = String(obj.styleText);
        if (obj.styleId) p.styleId = String(obj.styleId);
        if (Array.isArray(obj.triggers) && obj.triggers.length) {
            p.triggers = JSON.parse(JSON.stringify(obj.triggers)).map((t, i) => {
                t.id = 'tg_' + stamp + '_' + i;
                return t;
            });
        }
        return p;
    }

    function folderNames() {
        const out = [];
        presets().forEach(p => { if (p.folder && out.indexOf(p.folder) < 0) out.push(p.folder); });
        return out;
    }

    function openFolderMenu(name) {
        const inIt = presets().filter(p => p.folder === name).length;
        openSheet('文件夹「' + name + '」', [
            {
                label: '重命名…', onClick: () => askName('重命名文件夹', name, (v) => {
                    presets().forEach(p => { if (p.folder === name) p.folder = v; });
                    if (activeFolder === name) activeFolder = v;
                    persist(); render();
                    if (window.showToast) showToast('已改名为「' + v + '」');
                })
            },
            {
                label: '删除文件夹（' + inIt + ' 套移到未归档）', danger: true, onClick: () => {
                    if (!confirm('删除文件夹「' + name + '」？里面 ' + inIt + ' 套预设会移到未归档，不会被删掉。')) return;
                    presets().forEach(p => { if (p.folder === name) p.folder = ''; });
                    if (activeFolder === name) activeFolder = '';
                    persist(); render();
                    if (window.showToast) showToast('文件夹已删除');
                }
            }
        ]);
    }

    /* ---------- 板块 / 正则 的局部导出导入（兼容 nuojiji 的 parts 档） ---------- */

    function buildPartsJson(p, blockIds, ruleIds) {
        const blocks = [];
        let n = 0;
        (p.promptEntries || []).forEach(e => {
            if (blockIds && blockIds.indexOf(e.id) < 0) return;
            n++;
            const b = {
                id: 'blk' + n, key: 'blk' + n, type: 'custom', role: e.role || 'system',
                name: e.title || '', content: e.content || '',
                enabled: e.enabled !== false,
                injection: { position: 'relative', depth: 0 }
            };
            const d = entryDepth(e);
            if (e.position === 'deep') { b.injection = { position: 'depth', depth: d }; b._mie = { position: 'deep', depth: d }; }
            if (e.position === 'tail') { b.zone = 'tail'; b._mie = { position: 'tail' }; }
            if (e.note) b.note = String(e.note);
            blocks.push(b);
        });
        return {
            __nuojijiChatPresetParts: true,
            sourceName: p.name || '',
            sourceMode: NUO_MODE[p.scope] || 'online',
            author: p.author || '',
            credits: creditOf(p) ? creditOf(p).norm(p.credits) : [],
            sourceLocked: !!p.authorLocked,
            blocks: blocks,
            regexRules: (p.regexRules || []).filter(r => !ruleIds || ruleIds.indexOf(r.id) >= 0).map((r, i) => {
                const rm = ruleMeta(r);
                return {
                    id: 'rx' + i, name: r.name || '', pattern: r.pattern || '', replacement: r.replacement || '',
                    flags: r.flags || 'g',
                    applyOnPrompt: rm.applyOnPrompt,
                    applyOnDisplay: rm.applyOnDisplay,
                    enabled: r.enabled !== false, scene: 'all', role: rm.role, order: i
                };
            })
        };
    }

    function applyPartsToPreset(p, data) {
        const stamp = Date.now() + '_' + Math.floor(Math.random() * 100000);
        let k = 0;
        let added = 0;
        (Array.isArray(data.blocks) ? data.blocks : []).forEach(b => {
            if (!b || typeof b !== 'object') return;
            if (b.type === 'marker' || b.type === 'group' || b.type === 'groupEnd') return;
            if (!String(b.content || '').trim() && !b.name) return;
            k++;
            const item = {
                id: 'pe_' + stamp + '_' + k,
                title: String(b.name || ''),
                content: String(b.content || ''),
                enabled: b.enabled !== false,
                groupId: ''
            };
            const pos = (b._mie && b._mie.position)
                || (b.zone === 'tail' ? 'tail' : ((b.injection && b.injection.position === 'depth') ? 'deep' : ''));
            if (pos === 'deep') {
                item.position = 'deep';
                const rawDepth = (b._mie && b._mie.depth != null) ? b._mie.depth : (b.injection && b.injection.depth);
                item.depth = entryDepth({ depth: rawDepth });
            } else if (pos === 'tail') {
                item.position = 'tail';
            }
            if (b.role === 'user' || b.role === 'assistant') item.role = b.role;
            if (b.note) item.note = String(b.note);
            p.promptEntries.push(item);
            added++;
        });
        (Array.isArray(data.regexRules) ? data.regexRules : []).forEach((r, i) => {
            if (!r || (!r.pattern && !r.name)) return;
            const rm = nuoRuleToMie(r);
            p.regexRules.push({
                id: 'rr_' + stamp + '_' + i,
                name: String(r.name || ''),
                pattern: String(r.pattern || ''),
                flags: (String(r.flags || 'g').replace(/[^gimsuy]/g, '') || 'g'),
                replacement: String(r.replacement || ''),
                applyOnPrompt: rm.applyOnPrompt,
                applyOnDisplay: rm.applyOnDisplay,
                role: rm.role,
                enabled: r.enabled !== false
            });
            added++;
        });
        // parts 里如果带了糯叽叽的系统板块 marker / thinking marker，也一起应用
        const nativeMarkers = (Array.isArray(data.blocks) ? data.blocks : []).filter(b => b && b.type === 'marker');
        if (nativeMarkers.length) {
            applyNuojijiNativeBlocks(p, nativeMarkers, { keepStyleText: true });
            added += nativeMarkers.length;
        }
        return added;
    }

    let partsWin = null;

    function ensurePartsWin() {
        if (partsWin) return partsWin;
        partsWin = document.createElement('div');
        partsWin.className = 'pa-mask pa-mask-center';
        partsWin.innerHTML = `<div class="pa-parts-win">
    <div class="pa-edit-head">导出板块 / 正则</div>
    <div class="pa-parts-hint">勾选要分享的板块或正则。别人拿到文件，可以在编辑页「导入板块 / 正则」合并进自己的预设。</div>
    <div class="pa-parts-list" id="pa-parts-list"></div>
    <div class="pa-edit-actions">
        <button type="button" class="pa-dialog-btn" id="pa-parts-cancel">取消</button>
        <button type="button" class="pa-dialog-btn is-primary" id="pa-parts-ok">导出</button>
    </div>
</div>`;
        document.body.appendChild(partsWin);
        partsWin.addEventListener('click', ev => { if (ev.target === partsWin) partsWin.classList.remove('show'); });
        return partsWin;
    }

    function openPartsExport(p) {
        const blocks = p.promptEntries || [];
        const rules = p.regexRules || [];
        if (!blocks.length && !rules.length) { if (window.showToast) showToast('这套预设还没有可导出的内容'); return; }
        const win = ensurePartsWin();
        const list = win.querySelector('#pa-parts-list');
        list.innerHTML = (blocks.length
            ? '<div class="pa-parts-sec">板块</div>' + blocks.map(b =>
                `<label class="pa-parts-item" data-kind="block" data-id="${esc(b.id)}"><span class="pa-cb is-on"></span><span class="pa-parts-name">${esc(b.title || '未命名板块')}</span></label>`).join('')
            : '')
            + (rules.length
                ? '<div class="pa-parts-sec">正则</div>' + rules.map(r =>
                    `<label class="pa-parts-item" data-kind="rule" data-id="${esc(r.id)}"><span class="pa-cb"></span><span class="pa-parts-name">${esc(r.name || ('/' + (r.pattern || '') + '/'))}</span></label>`).join('')
                : '');
        list.onclick = (ev) => {
            const item = ev.target.closest('.pa-parts-item');
            if (!item) return;
            const cb = item.querySelector('.pa-cb');
            if (cb) cb.classList.toggle('is-on');
        };
        win.querySelector('#pa-parts-cancel').onclick = () => win.classList.remove('show');
        win.querySelector('#pa-parts-ok').onclick = () => {
            const picked = Array.prototype.slice.call(list.querySelectorAll('.pa-parts-item'))
                .filter(x => { const cb = x.querySelector('.pa-cb'); return cb && cb.classList.contains('is-on'); });
            const ids = picked.filter(x => x.dataset.kind === 'block').map(x => x.dataset.id);
            const rids = picked.filter(x => x.dataset.kind === 'rule').map(x => x.dataset.id);
            if (!ids.length && !rids.length) { if (window.showToast) showToast('先勾选要导出的内容'); return; }
            const payload = buildPartsJson(p, ids, rids);
            const name = ('板块_' + (p.name || '预设') + '.nuoparts.json').replace(/[\\/:*?"<>|]/g, '_');
            const ok = downloadJson(name, payload);
            win.classList.remove('show');
            if (window.showToast) showToast(ok ? '已导出 ' + (ids.length + rids.length) + ' 项' : '导出失败');
        };
        win.classList.add('show');
    }

    function pickPartsFile(p) {
        const input = document.createElement('input');
        input.type = 'file';
        // 不限制 accept：糯叽叽分享档是 .nuopreset.json / .nuoparts.json 这类双后缀，
        // 手机文件选择器按扩展名过滤时会把它们灰掉选不了。内容靠下面的 JSON 检查把关。
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', () => {
            const file = input.files && input.files[0];
            const done = () => { try { document.body.removeChild(input); } catch (e) { /* 忽略 */ } };
            if (!file) { done(); return; }
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const raw = JSON.parse(String(reader.result || '{}').replace(/^\uFEFF/, ''));
                    const data = (raw && (raw.__nuojijiChatPresetParts || (Array.isArray(raw.blocks) && raw.blocks.length))) ? raw : null;
                    if (!data) throw new Error('这不像「板块 / 正则」分享档');
                    const n = applyPartsToPreset(p, data);
                    if (!n) throw new Error('文件里没有能导入的板块');
                    // 记一笔来源：谁分享的板块，写进底子来源（删不掉）
                    if (creditOf(p)) creditOf(p).mergeParts(p, data);
                    persist();
                    renderEditor();
                    if (window.showToast) showToast('已并入 ' + n + ' 项');
                } catch (e) {
                    if (window.showToast) showToast('导入失败：' + e.message);
                }
                done();
            };
            reader.readAsText(file);
        });
        return input;
    }

    function downloadJson(filename, obj) {
        try {
            const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) { /* 忽略 */ } }, 1500);
            return true;
        } catch (e) {
            return false;
        }
    }

    /* 导出失败时把 JSON 全文放进弹窗：可以长按全选复制，也有「复制」按钮 */
    let copyWin = null;
    function openCopyWin(title, text) {
        if (!copyWin) {
            copyWin = document.createElement('div');
            copyWin.className = 'pa-mask pa-mask-center';
            copyWin.innerHTML = `<div class="pa-edit-win pa-copy-win">
    <div class="pa-edit-head" id="pa-copy-head">导出 JSON（长按复制）</div>
    <textarea class="pa-copy-text" id="pa-copy-text" readonly></textarea>
    <div class="pa-edit-hint" id="pa-copy-hint">长按上面的文字可以全选复制；也可以直接点「复制」。</div>
    <div class="pa-edit-actions">
        <button type="button" class="pa-dialog-btn" id="pa-copy-close">关闭</button>
        <button type="button" class="pa-dialog-btn is-primary" id="pa-copy-btn">复制</button>
    </div>
</div>`;
            document.body.appendChild(copyWin);
            copyWin.addEventListener('click', ev => { if (ev.target === copyWin) copyWin.classList.remove('show'); });
            copyWin.querySelector('#pa-copy-close').onclick = () => copyWin.classList.remove('show');
            copyWin.querySelector('#pa-copy-btn').onclick = () => {
                const ta = copyWin.querySelector('#pa-copy-text');
                let ok = false;
                try { ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
                if (!ok && navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(ta.value).then(() => {
                        if (window.showToast) showToast('已复制到剪贴板');
                    }).catch(() => {
                        if (window.showToast) showToast('复制不了，长按文字手动全选复制');
                    });
                    return;
                }
                if (window.showToast) showToast(ok ? '已复制到剪贴板' : '复制不了，长按文字手动全选复制');
            };
        }
        copyWin.querySelector('#pa-copy-head').textContent = title || '导出 JSON（长按复制）';
        copyWin.querySelector('#pa-copy-text').value = text;
        copyWin.classList.add('show');
    }

    function exportPresets(list) {
        if (!list.length) { if (window.showToast) showToast('没有可导出的预设'); return; }
        let payload, fname;
        if (list.length === 1) {
            // 单套＝nuojiji 的预设文件格式，拖进 nuojiji 就能导入
            payload = serializePreset(list[0]);
            fname = ('预设_' + (list[0].name || '未命名') + '.nuopreset.json').replace(/[\\/:*?"<>|]/g, '_');
        } else {
            payload = {
                app: 'mie-preset-bundle',
                version: 2,
                exportedAt: new Date().toISOString(),
                presets: list.map(serializePreset)
            };
            fname = '预设全部_' + new Date().toISOString().slice(0, 10) + '.json';
        }
        const ok = downloadJson(fname, payload);
        if (ok) {
            if (window.showToast) showToast('已导出 ' + list.length + ' 套（nuojiji 可直读）');
        } else {
            // 下载失败：把 JSON 放进弹窗里手动复制，不让用户白忙
            openCopyWin('导出 JSON（长按复制）', JSON.stringify(payload, null, 2));
            if (window.showToast) showToast('下载没成功，已把 JSON 放进弹窗，长按或点「复制」');
        }
    }

    function ensureImportInput() {
        let input = document.getElementById('pa-import-input');
        if (input) return input;
        input = document.createElement('input');
        input.type = 'file';
        // 不写 accept：预设档常见 .nuopreset.json / .json 双后缀（糯叽叽导出的整份预设就是这种），
        // iOS / 安卓的文件选择器按 accept 过滤时可能把它当成未知类型灰掉，选都选不了。
        // 是不是预设这里不看扩展名，读完 JSON 按内容判断。
        input.id = 'pa-import-input';
        input.multiple = true;
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', async () => {
            const files = Array.from(input.files || []);
            if (!files.length) return;
            const readAsText = file => new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result || ''));
                reader.onerror = () => reject(new Error('文件读不出来'));
                reader.readAsText(file);
            });
            let n = 0;
            let okFiles = 0;
            const where = [];
            const fails = [];
            for (const file of files) {
                try {
                    const text = await readAsText(file);
                    const data = JSON.parse(String(text || '{}').replace(/^\uFEFF/, ''));
                    let arr = [];
                    if (Array.isArray(data)) arr = data;
                    else if (data && data.__nuojijiChatPresetParts) throw new Error('这是「板块/正则」分享档，请用整份预设档导入');
                    else if (data && data.__nuojijiChatPreset) arr = [data];
                    else if (data && Array.isArray(data.presets)) arr = data.presets;
                    else throw new Error('认不出这个文件，请用「导出」生成的 JSON');
                    if (!arr.length) throw new Error('文件里没有预设');
                    arr.forEach(raw => {
                        const p = deserializePreset(raw, activeScope);
                        presets().push(p);
                        n++;
                        const sn = (SCOPES[p.scope] || {}).name || '';
                        if (sn && where.indexOf(sn) < 0) where.push(sn);
                    });
                    okFiles++;
                } catch (e) {
                    fails.push((file.name || '未命名文件') + '：' + (e && e.message ? e.message : '导入失败'));
                }
            }
            if (n > 0) {
                persist();
                render();
            }
            if (window.showToast) {
                if (n === 0) {
                    showToast('导入失败：' + (fails[0] || '文件里没有预设'));
                } else if (fails.length) {
                    showToast('已导入 ' + n + ' 套预设，' + fails.length + ' 个文件失败（' + fails[0] + '）');
                } else if (n === 1 && okFiles === 1 && where.length) {
                    showToast('已导入 1 套，在「' + where[0] + '」里');
                } else {
                    showToast('导入 ' + n + ' 套预设');
                }
            }
            input.value = '';
        });
        return input;
    }

    /* 按作者整理：当前场景里没归档、有署名的预设，放进以作者命名的文件夹（对照糯叽叽的「按作者整理」） */
    function organizeByAuthor() {
        const list = listFor(activeScope);
        let n = 0;
        list.forEach(p => {
            if (p.isDefault || p.folder) return;
            const a = String(p.author || '').trim();
            if (!a) return;
            p.folder = a;
            n++;
        });
        if (!n) {
            if (window.showToast) showToast('没有可归档的预设（未分组且有作者署名的才会被整理）');
            return 0;
        }
        persist();
        renderList();
        if (window.showToast) showToast('已按作者整理 ' + n + ' 套到文件夹');
        return n;
    }

    function openLibMenu() {
        const items = [
            { label: '导入预设（JSON 文件）', onClick: () => ensureImportInput().click() },
            { label: '导出当前场景全部预设', onClick: () => exportPresets(listFor(activeScope)) },
            { label: '导出所有场景预设', onClick: () => exportPresets(presets()) },
            { label: '按作者整理到文件夹', onClick: () => organizeByAuthor() },
            {
                label: '新建文件夹…', onClick: () => askName('新建文件夹', '', (name) => {
                    const first = filteredList()[0];
                    if (first) { first.folder = name; persist(); render(); }
                    else if (window.showToast) showToast('先建一套预设，再归档');
                })
            }
        ];
        const folders = folderNames();
        if (folders.length) {
            items.push({
                label: '管理文件夹…', onClick: () => openSheet('管理文件夹', folders.map(f => ({
                    label: f + '（' + presets().filter(p => p.folder === f).length + ' 套）',
                    onClick: () => openFolderMenu(f)
                })))
            });
        }
        openSheet('预设库', items);
    }

    function openTokenDetail(p) {
        const entries = p.promptEntries || [];
        const cnt = t => {
            if (typeof countTextTokens === 'function') {
                try { return countTextTokens(t || ''); } catch (e) { /* 忽略 */ }
            }
            return Math.round((t || '').length / 1.6);
        };
        let total = 0;
        const rows = entries.map(e => {
            const tk = cnt(e.content || '');
            if (e.enabled !== false) total += tk;
            const posName = e.position === 'deep' ? '深度' : (e.position === 'tail' ? '尾部' : '');
            return `<div class="pa-tk-row${e.enabled === false ? ' is-off' : ''}">
    <span class="pa-tk-name">${esc(e.title || '未命名板块')}${posName ? ' · ' + posName : ''}</span>
            <span class="pa-tk-num">${tk}</span>
        </div>`;
        }).join('') || '<div class="pa-group-empty">这套预设还没有板块</div>';
        const rules = (p.regexRules || []).length;
        const html = `<div class="pa-tk-list">${rows}</div>
<div class="pa-tk-total"><span>启用中合计</span><span>${total} token</span></div>
<div class="pa-tk-foot">正则 ${rules} 条 · 内置默认预设另算，不在这里</div>`;
        openInfoWin('token 明细', html);
    }

    let infoWin = null;
    function ensureInfoWin() {
        if (infoWin) return infoWin;
        infoWin = document.createElement('div');
        infoWin.className = 'pa-mask pa-mask-center';
        infoWin.id = 'pa-info-mask';
        infoWin.innerHTML = `<div class="pa-edit-win pa-info-win">
    <div class="pa-edit-head" id="pa-info-head"></div>
    <div class="pa-info-body" id="pa-info-body"></div>
    <div class="pa-bind-foot">
        <button type="button" class="pa-foot-btn is-primary" id="pa-info-done">知道了</button>
    </div>
</div>`;
        document.body.appendChild(infoWin);
        infoWin.addEventListener('click', ev => { if (ev.target === infoWin) infoWin.classList.remove('show'); });
        infoWin.querySelector('#pa-info-done').onclick = () => infoWin.classList.remove('show');
        return infoWin;
    }

    function openInfoWin(title, html) {
        const win = ensureInfoWin();
        win.querySelector('#pa-info-head').textContent = title;
        win.querySelector('#pa-info-body').innerHTML = html;
        win.classList.add('show');
    }

    /* 把板块复制 / 移动到本场景别的预设（复制＝本预设不变；移动＝本预设删掉） */
    function transferBlocksToOther(src, ids, mode) {
        const isMove = mode === 'move';
        const targets = presets().filter(p => p.id !== src.id && !p.isDefault && (p.scope || 'online_solo') === (src.scope || 'online_solo'));
        if (!targets.length) {
            if (window.showToast) showToast('这个场景还没有别的预设可以' + (isMove ? '移动' : '复制') + '过去');
            return;
        }
        const picked = (src.promptEntries || []).filter(e => ids.indexOf(e.id) >= 0 && !e.sys && !src.isDefault);
        if (!picked.length) {
            if (window.showToast) showToast(isMove ? '内置板块不能移动' : '只有自定义板块可以复制');
            return;
        }
        openSheet((isMove ? '移动 ' : '复制 ') + picked.length + ' 个板块到…', targets.map(t => ({
            label: t.name || '未命名预设',
            onClick: () => {
                if (isMove) pushUndo(src);
                const stamp = Date.now();
                picked.forEach((e, i) => {
                    const copy = JSON.parse(JSON.stringify(e));
                    copy.id = 'pe_' + stamp + '_' + i;
                    copy.sys = false;
                    copy.groupId = '';
                    t.promptEntries = t.promptEntries || [];
                    t.promptEntries.push(copy);
                });
                if (isMove) {
                    const pickedSet = new Set(picked);
                    src.promptEntries = (src.promptEntries || []).filter(e => !pickedSet.has(e));
                    picked.forEach(e => multiSel.delete(e.id));
                }
                // 跨预设转移板块：来源写进目标预设的底子来源（部分板块）
                if (creditOf(t)) {
                    creditOf(t).mergeParts(t, src);
                }
                persist();
                renderEditor();
                if (window.showToast) showToast(isMove
                    ? ('已移动 ' + picked.length + ' 个板块到「' + (t.name || '') + '」')
                    : ('已复制 ' + picked.length + ' 个板块到「' + (t.name || '') + '」'));
            }
        })));
    }

    function copyBlocksToOther(src, ids) { return transferBlocksToOther(src, ids, 'copy'); }
    function moveBlocksToOther(src, ids) { return transferBlocksToOther(src, ids, 'move'); }

    /* ---------- 绑定角色 / 群 ---------- */

    function isGroupScope(scope) {
        return scope === 'online_group' || scope === 'call_group';
    }

    function scopeTargets(scope) {
        if (isGroupScope(scope)) {
            return (db.groups || []).map(g => ({ obj: g, name: g.name || '未命名群', sub: (g.members || []).length + ' 人' }));
        }
        if (scope === 'offline_multi') {
            const tms = ((db.tmoment && db.tmoment.scenes) || []).filter(s => s && (s.charIds || []).length > 1 && (s.mode || 'solo') === 'solo');
            if (tms.length) return tms.map(s => ({ obj: s, name: s.name || '未命名线下场景', sub: '线下多人 · ' + (s.charIds || []).length + ' 人' }));
        }
        return (db.characters || []).map(c => ({
            obj: c,
            name: c.remarkName || c.realName || c.name || '未命名角色',
            sub: c.realName && c.remarkName && c.remarkName !== c.realName ? c.realName : ''
        }));
    }

    function boundIdOf(obj, scope) {
        if (!obj) return '';
        const map = obj.exclusiveChatPresetByScope || {};
        if (map[scope]) return map[scope];
        if (scope === 'online_solo' && obj.exclusiveChatPreset) return obj.exclusiveChatPreset;
        return '';
    }

    function boundCount(p) {
        const sc = p.scope || 'online_solo';
        return scopeTargets(sc).filter(t => boundIdOf(t.obj, sc) === p.id).length;
    }

    let bindWin = null;
    let bindPresetId = null;
    let bindTargetIdx = -1;

    function ensureBindWin() {
        if (bindWin) return bindWin;
        bindWin = document.createElement('div');
        bindWin.className = 'pa-mask pa-mask-center';
        bindWin.id = 'pa-bind-mask';
        bindWin.innerHTML = `<div class="pa-edit-win pa-bind-win">
    <div class="pa-edit-head" id="pa-bind-head">指定给角色</div>
    <div class="pa-bind-hint" id="pa-bind-hint"></div>
    <div class="pa-bind-list" id="pa-bind-list"></div>
    <div class="pa-bind-foot">
        <button type="button" class="pa-foot-btn is-primary" id="pa-bind-done">完成</button>
    </div>
</div>`;
        document.body.appendChild(bindWin);
        bindWin.addEventListener('click', ev => { if (ev.target === bindWin) closeBindWin(); });
        bindWin.querySelector('#pa-bind-done').onclick = () => closeBindWin();
        return bindWin;
    }

    function closeBindWin() {
        if (bindWin) bindWin.classList.remove('show');
        bindPresetId = null;
        bindTargetIdx = -1;
        render();
    }

    function openBindPanel(id) {
        const p = presets().find(x => x.id === id);
        if (!p) return;
        bindPresetId = id;
        bindTargetIdx = -1;
        const win = ensureBindWin();
        win.classList.add('show');
        renderBindList();
    }

    function renderBindList() {
        const p = presets().find(x => x.id === bindPresetId);
        if (!p || !bindWin) return;
        const sc = p.scope || 'online_solo';
        const targets = scopeTargets(sc);
        const isG = isGroupScope(sc);
        bindWin.querySelector('#pa-bind-head').textContent = (bindTargetIdx >= 0 ? '板块开关' : (isG ? '指定给群' : '指定给角色'));

        // 视图 B：某个对象的板块开关
        if (bindTargetIdx >= 0) {
            const t = targets[bindTargetIdx];
            if (!t) { bindTargetIdx = -1; return renderBindList(); }
            const ov = (t.obj.presetBlockOverrides || {})[p.id] || {};
            bindWin.querySelector('#pa-bind-head').textContent = '板块开关 · ' + t.name;
            bindWin.querySelector('#pa-bind-hint').textContent = '关掉的板块对这个对象单独不生效，其余照旧。';
            bindWin.querySelector('#pa-bind-list').innerHTML =
                `<button type="button" class="pa-bind-back" id="pa-bind-back">‹ 返回</button>`
                + (p.promptEntries || []).map((b, i) => {
                    const off = ov[b.id] === false;
                    return `<div class="pa-bind-row">
    <div class="pa-bind-name">${esc(b.title || '未命名板块')}</div>
    <button type="button" class="pa-switch${off ? '' : ' is-on'}" data-bind-block="${i}" aria-label="开关板块"><i></i></button>
</div>`;
                }).join('');
            bindWin.querySelector('#pa-bind-back').onclick = () => { bindTargetIdx = -1; renderBindList(); };
            bindWin.querySelectorAll('[data-bind-block]').forEach(btn => {
                btn.onclick = () => {
                    const b = (p.promptEntries || [])[Number(btn.dataset.bindBlock)];
                    if (!b) return;
                    const cur = ((t.obj.presetBlockOverrides || {})[p.id] || {})[b.id];
                    const nowOff = cur === false;
                    if (typeof setPresetBlockOverride === 'function') {
                        // 开着→关掉(false)；关着→恢复跟随预设(删记录)
                        setPresetBlockOverride(t.obj, p.id, b.id, nowOff ? null : false);
                    }
                    renderBindList();
                };
            });
            return;
        }

        // 视图 A：对象列表
        bindWin.querySelector('#pa-bind-hint').textContent = targets.length
            ? `选中谁，谁就用这套预设（优先于「启用中」的那套）。`
            : (isG ? '还没有群，先去建一个群。' : '还没有角色，先去建一个角色。');
        bindWin.querySelector('#pa-bind-list').innerHTML = targets.length
            ? targets.map((t, i) => {
                const mine = boundIdOf(t.obj, sc) === p.id;
                const otherId = boundIdOf(t.obj, sc);
                const other = otherId && otherId !== p.id ? presets().find(x => x.id === otherId) : null;
                const subText = other ? '现在用「' + other.name + '」' : (t.sub || '');
                return `<div class="pa-bind-row${mine ? ' is-on' : ''}" data-bind-target="${i}">
    <div class="pa-bind-main">
        <div class="pa-bind-name">${esc(t.name)}</div>
        ${subText ? `<div class="pa-bind-sub">${esc(subText)}</div>` : ''}
    </div>
    ${mine ? `<button type="button" class="pa-bind-tune" data-bind-tune="${i}">板块</button>` : ''}
    <span class="pa-bind-state">${mine ? '使用中' : '未绑定'}</span>
</div>`;
            }).join('')
            : '<div class="pa-group-empty">没有可以指定的对象</div>';

        bindWin.querySelectorAll('[data-bind-target]').forEach(row => {
            row.addEventListener('click', ev => {
                if (ev.target.closest('[data-bind-tune]')) return;
                const t = targets[Number(row.dataset.bindTarget)];
                if (!t) return;
                const mine = boundIdOf(t.obj, sc) === p.id;
                if (typeof setExclusiveChatPreset === 'function') {
                    setExclusiveChatPreset(t.obj, sc, mine ? '' : p.id);
                }
                renderBindList();
            });
        });
        bindWin.querySelectorAll('[data-bind-tune]').forEach(btn => {
            btn.onclick = () => { bindTargetIdx = Number(btn.dataset.bindTune); renderBindList(); };
        });
    }

    /* ---------- 事件 ---------- */

    function bindOnce() {
        const screen = document.getElementById('preset-app-screen');
        if (!screen || screen.dataset.paBound === '1') return;
        screen.dataset.paBound = '1';

        const back = document.getElementById('pa-back');
        if (back) back.addEventListener('click', () => {
            if (typeof switchScreen === 'function') switchScreen('home-screen');
        });

        const add = document.getElementById('pa-add');
        if (add) add.addEventListener('click', createPreset);

        const libMore = document.getElementById('pa-lib-more');
        if (libMore) libMore.addEventListener('click', openLibMenu);

        const trigBtn = document.getElementById('pa-trig-btn');
        if (trigBtn) trigBtn.addEventListener('click', () => openTriggerView());
        const importTop = document.getElementById('pa-import-top');
        if (importTop) importTop.addEventListener('click', () => ensureImportInput().click());

        const listSearchEl = document.getElementById('pa-list-search-input');
        if (listSearchEl) listSearchEl.addEventListener('input', () => {
            listSearch = listSearchEl.value || '';
            renderList();
        });

        const folderRow = document.getElementById('pa-folder-row');
        let suppressFolderClick = 0;
        if (folderRow) {
            folderRow.addEventListener('click', (ev) => {
                const chip = ev.target.closest('[data-folder]');
                if (!chip) return;
                if (Date.now() < suppressFolderClick) return;
                activeFolder = chip.dataset.folder || '';
                renderList();
            });
            // 长按文件夹 chip → 改名 / 删除
            let holdTimer = null;
            let holdName = '';
            const cancelHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
            folderRow.addEventListener('pointerdown', (ev) => {
                const chip = ev.target.closest('[data-folder]');
                if (!chip) return;
                const f = chip.dataset.folder || '';
                if (!f || f === '__none') return;
                cancelHold();
                holdName = f;
                holdTimer = setTimeout(() => {
                    holdTimer = null;
                    suppressFolderClick = Date.now() + 900;
                    openFolderMenu(holdName);
                }, 550);
            });
            ['pointerup', 'pointercancel', 'pointerleave', 'pointermove'].forEach(t => folderRow.addEventListener(t, cancelHold));
        }

        const tabs = document.getElementById('pa-tabs');
        if (tabs) tabs.addEventListener('click', (ev) => {
            const btn = ev.target.closest('[data-pa-channel]');
            if (!btn) return;
            activeChannel = btn.dataset.paChannel;
            const ch = CHANNELS.find(c => c.id === activeChannel) || CHANNELS[0];
            activeScope = ch.scopes[0];
            renderTabs();
            renderList();
        });

        const subs = document.getElementById('pa-subtabs');
        if (subs) subs.addEventListener('click', (ev) => {
            const btn = ev.target.closest('[data-pa-scope]');
            if (!btn) return;
            activeScope = btn.dataset.paScope;
            renderTabs();
            renderList();
        });

        const scroll = document.getElementById('pa-scroll');
        if (scroll) scroll.addEventListener('click', (ev) => {
            if (ev.target.closest('#pa-add-bottom')) { createPreset(); return; }
            const toggle = ev.target.closest('[data-pa-toggle]');
            if (toggle) {
                const p = presets().find(x => x.id === toggle.dataset.paToggle);
                if (!p) return;
                setActive(p);
                renderList();
                return;
            }
            const editBtn = ev.target.closest('[data-pa-edit]');
            if (editBtn) { openEditor(editBtn.dataset.paEdit); return; }
            const dupeBtn = ev.target.closest('[data-pa-dupe]');
            if (dupeBtn) {
                const p = presets().find(x => x.id === dupeBtn.dataset.paDupe);
                if (p) duplicatePreset(p);
                return;
            }
            const expBtn = ev.target.closest('[data-pa-export]');
            if (expBtn) {
                const p = presets().find(x => x.id === expBtn.dataset.paExport);
                if (p) exportPresets([p]);
                return;
            }
            const delBtn = ev.target.closest('[data-pa-del]');
            if (delBtn) {
                const p = presets().find(x => x.id === delBtn.dataset.paDel);
                if (p) deletePreset(p);
                return;
            }
            const more = ev.target.closest('[data-pa-more]');
            if (more) { openMore(more.dataset.paMore); return; }
            const openBtn = ev.target.closest('[data-pa-open]');
            if (openBtn) { openEditor(openBtn.dataset.paOpen); return; }
        });
    }

    /* ================= 编辑页：板块体系 ================= */

    let editorId = null;      // 正在编辑的预设
    let editSearch = '';      // 板块搜索词
    let multiMode = false;    // 多选模式
    let multiSel = new Set(); // 选中的板块 id
    let dragCtx = null;
    let groupDragCtx = null;
    let undoStack = [];       // 编辑器撤销栈（进入 / 离开编辑页时清空）

    /* ---------- 撤销 ---------- */

    function editorSnapshot(p) {
        return JSON.stringify({
            promptEntries: p.promptEntries || [],
            blockGroups: p.blockGroups || [],
            regexRules: p.regexRules || [],
            sysBlocks: p.sysBlocks,
            thinking: p.thinking,
            params: p.params,
            styleText: p.styleText || '',
            styleId: p.styleId || ''
        });
    }

    /* 每次改东西前先存一份现场；最多留 30 步 */
    function pushUndo(p) {
        if (!p) p = presetById(editorId);
        if (!p) return;
        undoStack.push(editorSnapshot(p));
        if (undoStack.length > 30) undoStack.shift();
        const btn = document.getElementById('pa-ed-undo');
        if (btn) btn.classList.remove('is-off');
    }

    function popUndo() {
        const p = presetById(editorId);
        if (!p) return;
        if (!undoStack.length) { if (window.showToast) showToast('没有可以撤销的操作了'); return; }
        const snap = JSON.parse(undoStack.pop());
        p.promptEntries = snap.promptEntries || [];
        p.blockGroups = snap.blockGroups || [];
        p.regexRules = snap.regexRules || [];
        ['sysBlocks', 'thinking', 'params'].forEach(k => {
            if (typeof snap[k] === 'undefined') delete p[k];
            else p[k] = snap[k];
        });
        p.styleText = snap.styleText || '';
        p.styleId = snap.styleId || '';
        multiSel = new Set();
        persist();
        renderEditor();
        if (window.showToast) showToast('已撤销');
    }

    /* ---------- 板块 / 分组的移动与备注 ---------- */

    /* 当前看着的板块顺序：未分组在前，再按分组顺序 */
    function visualBlocks(p) {
        const all = p.promptEntries || [];
        const groups = p.blockGroups || [];
        const out = [];
        all.filter(e => !e.groupId).forEach(e => out.push(e));
        groups.forEach(g => all.filter(e => e.groupId === g.id).forEach(e => out.push(e)));
        all.filter(e => e.groupId && !groups.some(g => g.id === e.groupId)).forEach(e => out.push(e));
        return out;
    }

    function reorderByVisual(p, orderIds) {
        const all = p.promptEntries || [];
        const byId = {};
        all.forEach(e => { byId[e.id] = e; });
        const next = [];
        orderIds.forEach(id => { if (byId[id]) { next.push(byId[id]); delete byId[id]; } });
        all.forEach(e => { if (byId[e.id]) next.push(e); });
        p.promptEntries = next;
    }

    /* 把选中的板块整组挪到 targetId 下面；targetId 为 null 表示放到最上面 */
    function moveBlocksTo(p, ids, targetId) {
        const all = p.promptEntries || [];
        const sel = all.filter(e => ids.indexOf(e.id) >= 0);
        if (!sel.length) return;
        if (targetId && ids.indexOf(targetId) >= 0) return;   // 不能放到自己下面
        pushUndo(p);
        const rest = all.filter(e => ids.indexOf(e.id) < 0);
        if (!targetId) {
            sel.forEach(e => { e.groupId = ''; });
            p.promptEntries = sel.concat(rest);
        } else {
            const ti = rest.findIndex(e => e.id === targetId);
            const tgt = rest[ti];
            sel.forEach(e => { e.groupId = tgt.groupId || ''; });
            rest.splice(ti + 1, 0, ...sel);
            p.promptEntries = rest;
        }
        persist();
    }

    /* 「移到…」选择窗：选一个落点（放到最上面 / 放到某条下面） */
    let moveWin = null;
    function ensureMoveWin() {
        if (moveWin) return moveWin;
        moveWin = document.createElement('div');
        moveWin.className = 'pa-mask pa-mask-center';
        moveWin.innerHTML = `<div class="pa-parts-win pa-move-win">
    <div class="pa-edit-head" id="pa-move-title">移到…</div>
    <div class="pa-parts-hint">点「放到这条下面」，选中的板块会整组搬过去。</div>
    <div class="pa-parts-list" id="pa-move-list"></div>
    <div class="pa-edit-actions">
        <button type="button" class="pa-dialog-btn" id="pa-move-cancel">取消</button>
    </div>
</div>`;
        document.body.appendChild(moveWin);
        moveWin.addEventListener('click', ev => { if (ev.target === moveWin) moveWin.classList.remove('show'); });
        moveWin.querySelector('#pa-move-cancel').onclick = () => moveWin.classList.remove('show');
        return moveWin;
    }

    function openMovePicker(ids) {
        const p = presetById(editorId);
        if (!p || !ids.length) return;
        const win = ensureMoveWin();
        win.querySelector('#pa-move-title').textContent = '把 ' + ids.length + ' 个板块移到…';
        const list = win.querySelector('#pa-move-list');
        const rows = visualBlocks(p);
        const groupName = {};
        (p.blockGroups || []).forEach(g => { groupName[g.id] = g.name || '分组'; });
        let html = '<button type="button" class="pa-move-row is-top" data-move-top="1"><span class="pa-move-name">放到最上面</span><span class="pa-move-act">选这里</span></button>';
        rows.forEach(b => {
            const inSel = ids.indexOf(b.id) >= 0;
            const gname = b.groupId ? (groupName[b.groupId] || '') : '';
            html += `<div class="pa-move-row${inSel ? ' is-sel' : ''}">
        <span class="pa-move-name">${esc(b.title || '未命名板块')}${gname ? '<i class="pa-move-group">' + esc(gname) + '</i>' : ''}</span>
        ${inSel ? '<span class="pa-move-self">已选</span>' : `<button type="button" class="pa-move-act" data-move-after="${esc(b.id)}">放到这条下面</button>`}
    </div>`;
        });
        list.innerHTML = html;
        list.onclick = (ev) => {
            const top = ev.target.closest('[data-move-top]');
            if (top) {
                moveBlocksTo(p, ids, null);
                win.classList.remove('show');
                renderEditor();
                if (window.showToast) showToast('已移到最上面');
                return;
            }
            const after = ev.target.closest('[data-move-after]');
            if (after) {
                moveBlocksTo(p, ids, after.dataset.moveAfter);
                win.classList.remove('show');
                renderEditor();
                if (window.showToast) showToast('已移动到指定位置');
            }
        };
        win.classList.add('show');
    }

    /* 单个板块的「调整位置…」：上移一格 / 下移一格 / 置顶 / 置底（只在本分组或未分组里挪） */
    function moveBlockStep(block, dir) {
        const p = presetById(editorId);
        if (!p) return;
        const rows = visualBlocks(p);
        const gid = block.groupId || '';
        const sibs = rows.filter(x => (x.groupId || '') === gid);
        const i = sibs.findIndex(x => x.id === block.id);
        if (i < 0) return;
        let j;
        if (dir === 'top') j = 0;
        else if (dir === 'bottom') j = sibs.length - 1;
        else j = i + dir;
        if (j < 0 || j >= sibs.length || j === i) {
            if (window.showToast) showToast('已经到头了');
            return;
        }
        pushUndo(p);
        const order = rows.map(x => x.id);
        const aPos = order.indexOf(block.id);
        const bPos = order.indexOf(sibs[j].id);
        order.splice(aPos, 1);
        order.splice(bPos, 0, block.id);
        reorderByVisual(p, order);
        persist();
        renderEditor();
    }

    function presetById(id) {
        return presets().find(p => p.id === id) || null;
    }

    function ensureGroups(p) {
        if (!Array.isArray(p.blockGroups)) p.blockGroups = [];
        (p.promptEntries || []).forEach((e, i) => {
            if (!e.id) e.id = 'pe_' + Date.now() + '_' + i;
            if (typeof e.groupId !== 'string') e.groupId = '';
        });
    }

    function tokenOf(p) {
        const text = (p.promptEntries || []).filter(e => e.enabled !== false).map(e => e.content || '').join('');
        if (typeof countTextTokens === 'function') {
            try { return countTextTokens(text); } catch (e) { /* 忽略 */ }
        }
        const cn = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
        return Math.ceil(cn * 1.2 + (text.length - cn) * 0.4);
    }

    function previewOf(text) {
        const t = String(text || '').replace(/\s+/g, ' ').trim();
        return t.length > 46 ? t.slice(0, 46) + '…' : (t || '（空板块）');
    }

    function showListView() {
        const l = document.getElementById('pa-list-view');
        const e = document.getElementById('pa-editor-view');
        const t = document.getElementById('pa-trig-view');
        if (l) l.style.display = '';
        if (e) e.style.display = 'none';
        if (t) t.style.display = 'none';
    }

    function showEditorView() {
        const l = document.getElementById('pa-list-view');
        const e = document.getElementById('pa-editor-view');
        const t = document.getElementById('pa-trig-view');
        if (l) l.style.display = 'none';
        if (e) e.style.display = '';
        if (t) t.style.display = 'none';
    }

    /* ---------- 触发器规则（⚡） ---------- */

    const TRIG_EVENTS = { beforeSend: '送出消息前', afterReply: '角色回复后' };
    const COND_TYPES = { var: '变量', text: '文字', messageCount: '消息条数', random: '概率' };
    const VAR_OPS = { empty: '为空', notEmpty: '不为空', contains: '包含', eq: '等于', ne: '不等于', gt: '大于', lt: '小于', gte: '不小于', lte: '不大于' };
    const TEXT_OPS = { contains: '包含', notContains: '不包含', startsWith: '开头是', regex: '正则匹配' };
    const NUM_OPS = { eq: '等于', ne: '不等于', gt: '大于', lt: '小于', gte: '不小于', lte: '不大于' };
    const ACT_TYPES = { setVar: '设定变量', addVar: '变量加减', injectPrompt: '注入提示词' };
    let trigOpen = {};          // 哪几条规则是展开的
    let trigPresetId = null;    // 正在编哪套预设的规则

    function opts(map, cur) {
        return Object.keys(map).map(k =>
            `<option value="${k}"${k === cur ? ' selected' : ''}>${map[k]}</option>`).join('');
    }

    function trigTarget() {
        const list = listFor(activeScope);
        if (trigPresetId) {
            const hit = list.find(p => p.id === trigPresetId && !p.isDefault);
            if (hit) return hit;
            trigPresetId = null;
        }
        const on = activeMap()[activeScope];
        const own = list.find(p => p.id === on && !p.isDefault)
            || list.find(p => !p.isDefault);
        trigPresetId = own ? own.id : null;
        return own || null;
    }

    function condHtml(c, i) {
        const type = c.type || 'var';
        let body = '';
        if (type === 'var') {
            body = `<input type="text" class="pa-tg-in" data-cf="name" data-i="${i}" value="${esc(c.name || '')}" placeholder="变量名">
        <select class="pa-tg-sel" data-cf="scope" data-i="${i}"><option value="chat"${c.scope !== 'global' ? ' selected' : ''}>本聊天</option><option value="global"${c.scope === 'global' ? ' selected' : ''}>全局</option></select>
        <select class="pa-tg-sel" data-cf="op" data-i="${i}">${opts(VAR_OPS, c.op || 'eq')}</select>
        ${(c.op === 'empty' || c.op === 'notEmpty') ? '' : `<input type="text" class="pa-tg-in" data-cf="value" data-i="${i}" value="${esc(c.value || '')}" placeholder="值">`}`;
        } else if (type === 'text') {
            body = `<select class="pa-tg-sel" data-cf="source" data-i="${i}"><option value="userMessage"${c.source !== 'aiReply' ? ' selected' : ''}>我发的话</option><option value="aiReply"${c.source === 'aiReply' ? ' selected' : ''}>角色回复</option></select>
        <select class="pa-tg-sel" data-cf="op" data-i="${i}">${opts(TEXT_OPS, c.op || 'contains')}</select>
        <input type="text" class="pa-tg-in" data-cf="value" data-i="${i}" value="${esc(c.value || '')}" placeholder="比对的文字">`;
        } else if (type === 'messageCount') {
            body = `<select class="pa-tg-sel" data-cf="op" data-i="${i}">${opts(NUM_OPS, c.op || 'gte')}</select>
        <input type="text" class="pa-tg-in" data-cf="value" data-i="${i}" value="${esc(c.value || '')}" placeholder="条数">`;
        } else {
            body = `<input type="text" class="pa-tg-in" data-cf="chance" data-i="${i}" value="${esc(c.chance == null ? '30' : c.chance)}" placeholder="百分比"><span class="pa-tg-unit">%</span>`;
        }
        return `<div class="pa-tg-row">
    <select class="pa-tg-sel is-type" data-cf="type" data-i="${i}">${opts(COND_TYPES, type)}</select>
    ${body}
    <button type="button" class="pa-tg-x" data-del-cond="${i}" aria-label="删除条件">×</button>
</div>`;
    }

    function actHtml(a, i) {
        const type = a.type || 'setVar';
        let body = '';
        if (type === 'setVar' || type === 'addVar') {
            body = `<input type="text" class="pa-tg-in" data-af="name" data-i="${i}" value="${esc(a.name || '')}" placeholder="变量名">
        <select class="pa-tg-sel" data-af="scope" data-i="${i}"><option value="chat"${a.scope !== 'global' ? ' selected' : ''}>本聊天</option><option value="global"${a.scope === 'global' ? ' selected' : ''}>全局</option></select>
        <input type="text" class="pa-tg-in" data-af="value" data-i="${i}" value="${esc(a.value == null ? '' : a.value)}" placeholder="${type === 'addVar' ? '加减多少（可负数）' : '值'}">`;
        } else {
            const pos = a.position === 'depth' ? 'depth' : 'system';
            body = `<textarea class="pa-tg-ta" data-af="content" data-i="${i}" placeholder="要注入给 AI 的文字">${esc(a.content || '')}</textarea>
        <div class="pa-tg-sub">
            <select class="pa-tg-sel" data-af="position" data-i="${i}"><option value="system"${pos === 'system' ? ' selected' : ''}>追加到提示词</option><option value="depth"${pos === 'depth' ? ' selected' : ''}>插进聊天记录</option></select>
            ${pos === 'depth' ? `<input type="text" class="pa-tg-in is-num" data-af="depth" data-i="${i}" value="${a.depth == null ? 0 : a.depth}" placeholder="深度">
            <select class="pa-tg-sel" data-af="role" data-i="${i}"><option value="system"${a.role !== 'user' && a.role !== 'assistant' ? ' selected' : ''}>system</option><option value="user"${a.role === 'user' ? ' selected' : ''}>user</option><option value="assistant"${a.role === 'assistant' ? ' selected' : ''}>assistant</option></select>` : ''}
        </div>`;
        }
        return `<div class="pa-tg-row">
    <select class="pa-tg-sel is-type" data-af="type" data-i="${i}">${opts(ACT_TYPES, type)}</select>
    ${body}
    <button type="button" class="pa-tg-x" data-del-act="${i}" aria-label="删除动作">×</button>
</div>`;
    }

    function ruleHtml(r, idx) {
        const open = !!trigOpen[r.id];
        const conds = (r.conditions || []).map(condHtml).join('');
        const acts = (r.actions || []).map(actHtml).join('');
        return `<div class="pa-tg-card${r.enabled === false ? ' is-off' : ''}" data-tg-rule="${esc(r.id)}" data-idx="${idx}">
    <div class="pa-tg-head">
        <button type="button" class="pa-tg-sum" data-tg-toggle="${esc(r.id)}">
            <span class="pa-tg-name"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3 5.5 13.2H11L10 21l8-10.4h-5.4L13 3Z"/></svg><span class="pa-tg-name-t">${esc(r.name || '未命名规则')}</span></span>
            <span class="pa-tg-meta">${TRIG_EVENTS[r.event] || '未选时机'}${(r.conditions || []).length ? ' · ' + (r.logic === 'any' ? '任一满足' : '全部满足') : ' · 每次都执行'} · ${(r.actions || []).length} 个动作</span>
        </button>
        <button type="button" class="pa-tg-mini" data-tg-on="${esc(r.id)}">${r.enabled === false ? '启用' : '停用'}</button>
        <button type="button" class="pa-tg-mini is-del" data-tg-del="${esc(r.id)}">删除</button>
    </div>
    <div class="pa-tg-body" style="display:${open ? '' : 'none'}">
        <input type="text" class="pa-tg-in is-wide" data-rf="name" data-i="${idx}" value="${esc(r.name || '')}" placeholder="规则名（只有你看得到）">
        <div class="pa-tg-lab">触发时机</div>
        <select class="pa-tg-sel is-wide" data-rf="event" data-i="${idx}">${opts(TRIG_EVENTS, r.event || 'beforeSend')}</select>
        <div class="pa-tg-lab">条件 <span class="pa-tg-note">${(r.conditions || []).length ? '' : '没有条件 = 每次都执行'}</span>
            <select class="pa-tg-sel is-small" data-rf="logic" data-i="${idx}"><option value="all"${r.logic !== 'any' ? ' selected' : ''}>全部满足</option><option value="any"${r.logic === 'any' ? ' selected' : ''}>任一满足</option></select>
            <button type="button" class="pa-tg-add" data-add-cond="${idx}">＋</button>
        </div>
        <div class="pa-tg-list">${conds || '<div class="pa-tg-empty">没有条件</div>'}</div>
        <div class="pa-tg-lab">动作 <button type="button" class="pa-tg-add" data-add-act="${idx}">＋</button></div>
        <div class="pa-tg-list">${acts || '<div class="pa-tg-empty">还没有动作，这条规则不会做事</div>'}</div>
        <label class="pa-tg-check"><span class="pa-cb${r.stopOnMatch ? ' is-on' : ''}" data-stop="${idx}"></span>触发后不再往下执行</label>
    </div>
</div>`;
    }

    function renderTrig() {
        const view = document.getElementById('pa-trig-view');
        if (!view) return;
        const p = trigTarget();
        if (!p) {
            view.innerHTML = `<div class="pa-header">
    <button type="button" class="pa-back" id="pa-tg-back" aria-label="返回">‹</button>
    <div class="pa-title">触发器规则</div>
</div>
<div class="pa-empty">这个场景还没有自己建的预设。<br>先回去新建一套，再给它加触发器。</div>`;
            bindTrig();
            return;
        }
        const rules = p.triggers || [];
        view.innerHTML = `<div class="pa-header">
    <button type="button" class="pa-back" id="pa-tg-back" aria-label="返回">‹</button>
    <div class="pa-title">触发器规则</div>
    <button type="button" class="pa-btn is-mini" id="pa-tg-new">＋ 新增规则</button>
</div>
<div class="pa-tg-hint">条件成立时自动改变量或注入提示词 · 挂在「${esc(p.name || '未命名预设')}」上，跟备份一起导出</div>
<div class="pa-scroll pa-tg-scroll">${rules.length ? rules.map(ruleHtml).join('') : '<div class="pa-empty">还没有规则。<br>点右上角「＋ 新增规则」。</div>'}</div>`;
        bindTrig();
    }

    function bindTrig() {
        const view = document.getElementById('pa-trig-view');
        if (!view || view.dataset.bound === '1') { /* 每次重绘都重新绑，这里不缓存 */ }
        view.dataset.bound = '1';
        const p = trigTarget();
        const back = view.querySelector('#pa-tg-back');
        if (back) back.onclick = () => { showListView(); render(); };

        const newBtn = view.querySelector('#pa-tg-new');
        if (newBtn) newBtn.onclick = () => {
            const t = trigTarget();
            if (!t) return;
            if (!t.triggers) t.triggers = [];
            const id = 'tg_' + Date.now();
            t.triggers.push({ id: id, name: '新规则', enabled: true, event: 'beforeSend', logic: 'all', conditions: [], actions: [], stopOnMatch: false });
            trigOpen[id] = true;
            persist(); renderTrig();
        };
        if (!p) return;

        const rules = p.triggers || [];

        view.querySelectorAll('[data-tg-toggle]').forEach(b => {
            b.onclick = () => {
                const id = b.dataset.tgToggle;
                trigOpen[id] = !trigOpen[id];
                renderTrig();
            };
        });
        view.querySelectorAll('[data-tg-on]').forEach(b => {
            b.onclick = () => {
                const r = rules.find(x => x.id === b.dataset.tgOn);
                if (!r) return;
                r.enabled = r.enabled === false;
                persist(); renderTrig();
            };
        });
        view.querySelectorAll('[data-tg-del]').forEach(b => {
            b.onclick = () => {
                const r = rules.find(x => x.id === b.dataset.tgDel);
                if (!r) return;
                if (!confirm('删除规则「' + (r.name || '未命名') + '」？')) return;
                p.triggers = rules.filter(x => x.id !== r.id);
                persist(); renderTrig();
            };
        });
        view.querySelectorAll('[data-rf]').forEach(el => {
            el.onchange = () => {
                const r = rules[Number(el.dataset.i)];
                if (!r) return;
                r[el.dataset.rf] = el.value;
                persist();
                if (el.dataset.rf === 'logic') renderTrig();
            };
        });
        view.querySelectorAll('[data-cf]').forEach(el => {
            const handler = () => {
                const r = rules[Number(el.dataset.i)];
                if (!r) return;
                const cond = (r.conditions || [])[Number(el.dataset.i)];
                if (!cond) return;
                cond[el.dataset.cf] = el.value;
                persist();
                if (el.dataset.cf === 'type' || el.dataset.cf === 'op') renderTrig();
            };
            if (el.tagName === 'SELECT') el.onchange = handler; else el.oninput = handler;
        });
        view.querySelectorAll('[data-af]').forEach(el => {
            const handler = () => {
                const r = rules[Number(el.dataset.i)];
                if (!r) return;
                const a = (r.actions || [])[Number(el.dataset.i)];
                if (!a) return;
                a[el.dataset.af] = el.value;
                persist();
                if (el.dataset.af === 'type' || el.dataset.af === 'position') renderTrig();
            };
            if (el.tagName === 'SELECT') el.onchange = handler; else el.oninput = handler;
        });
        view.querySelectorAll('[data-add-cond]').forEach(b => {
            b.onclick = () => {
                const r = rules[Number(b.dataset.addCond)];
                if (!r) return;
                r.conditions = r.conditions || [];
                r.conditions.push({ type: 'var', name: '', scope: 'chat', op: 'eq', value: '' });
                persist(); renderTrig();
            };
        });
        view.querySelectorAll('[data-del-cond]').forEach(b => {
            b.onclick = () => {
                const row = b.closest('.pa-tg-row');
                const r = rules[Number(row.closest('.pa-tg-card').dataset.idx)];
                if (!r) return;
                r.conditions.splice(Number(b.dataset.delCond), 1);
                persist(); renderTrig();
            };
        });
        view.querySelectorAll('[data-add-act]').forEach(b => {
            b.onclick = () => {
                const r = rules[Number(b.dataset.addAct)];
                if (!r) return;
                r.actions = r.actions || [];
                r.actions.push({ type: 'setVar', name: '', value: '', scope: 'chat' });
                persist(); renderTrig();
            };
        });
        view.querySelectorAll('[data-del-act]').forEach(b => {
            b.onclick = () => {
                const row = b.closest('.pa-tg-row');
                const r = rules[Number(row.closest('.pa-tg-card').dataset.idx)];
                if (!r) return;
                r.actions.splice(Number(b.dataset.delAct), 1);
                persist(); renderTrig();
            };
        });
        view.querySelectorAll('[data-stop]').forEach(el => {
            el.onclick = () => {
                const r = rules[Number(el.dataset.stop)];
                if (!r) return;
                r.stopOnMatch = !r.stopOnMatch;
                persist(); renderTrig();
            };
        });
        // 规则名：直接输入（input 事件里写回，不重绘）
        view.querySelectorAll('[data-rf="name"]').forEach(el => {
            el.oninput = () => {
                const r = rules[Number(el.dataset.i)];
                if (!r) return;
                r.name = el.value || '';
                const card = el.closest('.pa-tg-card');
                const nameEl = card && card.querySelector('.pa-tg-name-t');
                if (nameEl) nameEl.textContent = r.name || '未命名规则';
                persist();
            };
        });
    }

    function openTriggerView() {
        const l = document.getElementById('pa-list-view');
        const e = document.getElementById('pa-editor-view');
        const t = document.getElementById('pa-trig-view');
        if (l) l.style.display = 'none';
        if (e) e.style.display = 'none';
        if (t) t.style.display = '';
        renderTrig();
    }

    function blockRow(b, isSys) {
        const on = b.enabled !== false;
        const sel = multiSel.has(b.id);
        const role = b.role === 'user' || b.role === 'assistant' ? b.role : 'system';
        const lead = multiMode
            ? `<span class="pa-check${sel ? ' is-on' : ''}"></span>`
            : '<button type="button" class="pa-drag" data-drag="' + esc(b.id) + '" aria-label="拖动排序">≡</button>';
        const trash = (multiMode || isSys) ? '' : `<button type="button" class="pa-trash" data-del-block="${esc(b.id)}" aria-label="删除板块"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9.5 7V5.2h5V7M6.3 7l.9 12.4h9.6L17.7 7"/><path d="M10.2 10.8v5.6M13.8 10.8v5.6"/></svg></button>`;
        const roleBtn = isSys ? '' : `<button type="button" class="pa-role-btn${role !== 'system' ? ' is-set' : ''}" data-block-role="${esc(b.id)}">${role}</button>`;
        const posTag = b.position === 'deep'
            ? `<span class="pa-tag is-pos">深度${entryDepth(b)}</span>`
            : (b.position === 'tail' ? '<span class="pa-tag is-pos">尾部</span>' : '');
        const posMeta = b.position === 'deep'
            ? `插在聊天记录倒数第 ${entryDepth(b)} 条之前`
            : (b.position === 'tail' ? '放在提示词最末尾' : '按顺序跟在上下文之后');
        return `<div class="pa-block${on ? '' : ' is-off'}${multiMode && sel ? ' is-sel' : ''}" data-block="${esc(b.id)}">
    ${lead}
    <button type="button" class="pa-block-main" data-edit-block="${esc(b.id)}">
        <span class="pa-block-title">${esc(b.title || '未命名板块')}${b.sys || isSys ? '<span class="pa-tag">系统</span>' : ''}${posTag}</span>
        <span class="pa-block-preview">${esc(previewOf(b.content))}</span>
        <span class="pa-block-meta">${posMeta}</span>
        ${b.note ? `<span class="pa-block-note">${esc(b.note)}</span>` : ''}
    </button>
    <div class="pa-block-side">
        ${roleBtn}
        <button type="button" class="pa-switch${on ? ' is-on' : ''}" data-toggle-block="${esc(b.id)}" aria-label="开关板块"><i></i></button>
    </div>
    ${trash}
</div>`;
    }

    let paramsOpen = false;   // 「生成参数」是否展开
    let sysOpen = false;      // 「系统板块」是否展开
    let thinkOpen = false;    // 「思维链」是否展开

    /* 系统板块：app 自己拼进提示词的内置段落，每套预设各自决定开不开 */
    function sysHtml(p, isSys) {
        if (!window.SysBlocks || !SysBlocks.LIB || !SysBlocks.LIB.length) return '';
        const groups = SysBlocks.grouped();
        let total = 0;
        let onCnt = 0;
        SysBlocks.LIB.forEach(b => { total++; if (SysBlocks.stateOf(p, b.key)) onCnt++; });
        const body = groups.map(g => `
    <div class="pa-sys-cat">${esc(g.cat)}</div>
    ${g.items.map(b => {
            const isOn = SysBlocks.stateOf(p, b.key);
            return `<div class="pa-sys-row${isOn ? '' : ' is-off'}">
        <div class="pa-sys-main">
            <div class="pa-sys-name">${esc(b.name)}<span class="pa-tag">内置</span></div>
            <div class="pa-sys-desc">${esc(b.desc || '')}</div>
        </div>
        <button type="button" class="pa-switch${isOn ? ' is-on' : ''}" data-sys-toggle="${esc(b.key)}" aria-label="开关系统板块"><i></i></button>
    </div>`;
        }).join('')}`).join('');
        return `<div class="pa-sys${sysOpen ? ' is-open' : ''}" id="pa-sys">
    <button type="button" class="pa-params-head" id="pa-sys-head">
        <span>系统板块（内置提示词）· ${onCnt}/${total} 开</span>
        <span class="pa-params-caret">›</span>
    </button>
    <div class="pa-sys-body" style="display:${sysOpen ? '' : 'none'}">
        <div class="pa-sys-hint">这些是 app 自己拼进提示词的内容，关掉就整段不发给 AI。线上私聊、群聊、电话、线下四个场景都认这套开关；只有这几个场景里真的存在的那几段才起作用。</div>
        ${body}
    </div>
</div>`;
    }

    /* 作者署名 / 底子来源卡片（编辑器顶部） */
    function authorHtml(p, isSys) {
        if (isSys) return '';
        const C = creditOf(p);
        if (!C) return '';
        const a = String(p.author || '').trim();
        const locked = !!p.authorLocked;
        const credits = C.norm(p.credits);
        const row = locked
            ? `<span class="pa-author-locked">${PA_ICO.lock}${esc(a || '未署名作者')}</span>`
            : `<input type="text" class="pa-author-input" id="pa-author-input" maxlength="30" value="${esc(p.author || '')}" placeholder="写上你的署名（导出分享时会带上）">`;
        const lockHint = locked
            ? '<div class="pa-author-hint">这是导入的别人的预设，作者署名已锁定。想改成自己的版本请「另存为副本」，原作者会一直记在底子来源里。</div>'
            : '';
        const creditBlock = credits.length
            ? `<div class="pa-credit-box">
        <div class="pa-credit-title">${PA_ICO.link} 底子来源（不可删改）</div>
        ${credits.map(c => `<div class="pa-credit-row">${PA_ICO.lock}${esc(C.label(c))}</div>`).join('')}
    </div>`
            : '';
        return `<div class="pa-author-card" id="pa-author">
    <div class="pa-author-row">
        <span class="pa-author-label">作者</span>
        ${row}
    </div>
    ${lockHint}
    ${creditBlock}
</div>`;
    }

    /* 思维链：这套预设自己决定用哪套思维链（关掉 / 指定某套 / 自己写） */
    function thinkHtml(p, isSys) {
        if (!window.SysBlocks || !SysBlocks.THINK_MODES) return '';
        // 线下（此时此刻）那边本来就没有思维链序列，给个开关反而是假的
        if (String(p.scope || 'online_solo').indexOf('offline') === 0) return '';
        const st = SysBlocks.thinkState(p);
        // 内置预设的思维链不开放修改：要改就另存副本（内置那套是每次升级都会重建的）
        if (isSys) {
            return `<div class="pa-sys pa-think" id="pa-think">
    <button type="button" class="pa-params-head" id="pa-think-head">
        <span>思维链 · 跟随全局</span>
        <span class="pa-params-caret">›</span>
    </button>
    <div class="pa-sys-body" style="display:${thinkOpen ? '' : 'none'}">
        <div class="pa-sys-hint">内置预设不改思维链，它跟着「思维链设置」走。想让某套预设单独换思维链，把预设另存一份副本再改。</div>
    </div>
</div>`;
        }
        const cotList = (db.cotPresets || []);
        const nameOf = id => {
            const hit = cotList.find(x => x.id === id);
            return hit ? (hit.name || '未命名思维链') : '';
        };
        const gChat = nameOf((db.cotSettings && db.cotSettings.activePresetId) || '');
        const gCall = nameOf((db.cotSettings && db.cotSettings.activeCallPresetId) || '');
        const curLabel = (SysBlocks.THINK_MODES.find(m => m.id === st.mode) || {}).name || '跟随全局';
        const opts = SysBlocks.THINK_MODES.map(m =>
            `<button type="button" class="pa-think-opt${st.mode === m.id ? ' is-on' : ''}" data-think-mode="${m.id}">
        <b>${esc(m.name)}</b><i>${esc(m.desc)}</i>
    </button>`).join('');
        const optHtml = (id, sel, followName, disabled) => {
            const head = `<option value="">跟随全局${followName ? '（' + esc(followName) + '）' : ''}</option>`;
            const unknown = (sel && !cotList.some(x => x.id === sel))
                ? `<option value="${esc(sel)}" selected>导入的思维链预设（${esc(sel)}）</option>`
                : '';
            const items = cotList.map(x => `<option value="${esc(x.id)}"${x.id === sel ? ' selected' : ''}>${esc(x.name || x.id)}</option>`).join('');
            return `<select class="pa-think-select" id="${id}"${disabled ? ' disabled' : ''}>${head}${unknown}${items}</select>`;
        };
        const extra = st.mode === 'preset'
            ? `<div class="pa-think-row"><span>聊天用</span>${optHtml('pa-think-preset', st.presetId, gChat, isSys)}</div>
        <div class="pa-think-row"><span>电话用</span>${optHtml('pa-think-call', st.callPresetId, gCall, isSys)}</div>
        <div class="pa-sys-hint">电话那栏留空，就还是用「思维链设置」里的通话思维链。</div>`
            : (st.mode === 'custom'
                ? `<textarea class="pa-style-text" id="pa-think-text" placeholder="直接写你想要的思考步骤，比如：先判断对方情绪，再想自己该怎么接，最后定语气。留空等于不让 AI 思考。"${isSys ? ' disabled' : ''}>${esc(st.custom || '')}</textarea>
        <div class="pa-sys-hint">这段会整段替换掉思维链预设，聊天和电话都用它；角色在聊天设置里单独关掉了思维链时，这里不生效。</div>`
                : (st.mode === 'off'
                    ? `<div class="pa-sys-hint">这套预设下 AI 不再输出 &lt;thinking&gt;，直接给正文。你在聊天设置里给某个角色手动打开「显示思维链」，那个角色也会照样思考。</div>`
                    : `<div class="pa-sys-hint">现在跟「思维链设置」里选的那套一致${gChat ? '（聊天：' + esc(gChat) + '；电话：' + esc(gCall || '未选') + '）' : ''}。</div>`));
        return `<div class="pa-sys pa-think${thinkOpen ? ' is-open' : ''}" id="pa-think">
    <button type="button" class="pa-params-head" id="pa-think-head">
        <span>思维链 · ${esc(curLabel)}</span>
        <span class="pa-params-caret">›</span>
    </button>
    <div class="pa-sys-body" style="display:${thinkOpen ? '' : 'none'}">
        <div class="pa-sys-hint">思维链就是 AI 回答前在 &lt;thinking&gt; 里先想一遍。这里可以只改这一套预设：</div>
        <div class="pa-think-opts">${opts}</div>
        ${extra}
    </div>
</div>`;
    }

    function defaultParamValue(key) {
        if (key === 'temperature' && db.apiSettings && Number.isFinite(Number(db.apiSettings.temperature))) {
            const t = Number(db.apiSettings.temperature);
            if (t >= 0 && t <= 2) return t;
        }
        return ({ temperature: 1, top_p: 0.95, max_tokens: 2048, frequency_penalty: 0, presence_penalty: 0 })[key] || 0;
    }

    // 生成参数面板：没填 = 跟随全局；拖动滑杆 = 只对这一套生效
    function paramsHtml(p, isSys) {
        const meta = window.PRESET_GEN_PARAMS || {};
        const keys = Object.keys(meta);
        if (!keys.length) return '';
        const params = (p.params && typeof p.params === 'object') ? p.params : {};
        const rows = keys.map(k => {
            const m = meta[k];
            const has = Number.isFinite(Number(params[k]));
            const cur = has ? Number(params[k]) : defaultParamValue(k);
            const shown = has ? cur.toFixed(m.digits) : '全局';
            return `<div class="pa-param-row" data-param-row="${k}">
    <div class="pa-param-head">
        <span class="pa-param-name">${m.name}</span>
        <button type="button" class="pa-param-global${has ? '' : ' is-on'}" data-param-reset="${k}">${has ? '恢复全局' : '跟随全局'}</button>
    </div>
    <div class="pa-param-ctl">
        <input type="range" class="pa-param-range" data-param="${k}" min="${m.min}" max="${m.max}" step="${m.step}" value="${cur}"${isSys ? ' disabled' : ''}>
        <span class="pa-param-val">${shown}</span>
    </div>
</div>`;
        }).join('');
        return `<div class="pa-params${paramsOpen ? ' is-open' : ''}" id="pa-params">
    <button type="button" class="pa-params-head" id="pa-params-head">
        <span>生成参数（空 = 跟随全局）</span>
        <span class="pa-params-caret">›</span>
    </button>
    <div class="pa-params-body" style="display:${paramsOpen ? '' : 'none'}">${rows}</div>
</div>`;
    }

    /* 线下场景专属：文风块（快选或自己写，留空就沿用「此时此刻」里的设定） */
    const STYLE_PRESETS = [
        { id: 'soft', name: '细腻', text: '文风细腻：多写细微的表情、动作停顿和环境细节，句子偏慢，情绪不外露，靠细节堆出来。' },
        { id: 'cold', name: '冷峻', text: '文风冷峻：句子短、少形容词，多用白描和动作，情绪藏在留白里，不写内心独白。' },
        { id: 'plain', name: '口语', text: '文风口语：对白为主，用词日常，可以带口头禅，叙述尽量少，节奏快。' },
        { id: 'quiet', name: '留白', text: '文风留白：每段只写必要的动作和一两句台词，不解释动机，把没说出口的部分留给读者。' }
    ];
    let styleOpen = false;

    function styleHtml(p, isSys) {
        const sc = p.scope || 'online_solo';
        if (sc.indexOf('offline') !== 0) return '';
        const chips = STYLE_PRESETS.map(s =>
            `<button type="button" class="pa-style-chip${p.styleId === s.id ? ' is-on' : ''}" data-style="${s.id}">${s.name}</button>`
        ).join('');
        const cur = STYLE_PRESETS.find(s => s.id === p.styleId);
        const curLabel = cur ? ' · ' + cur.name : (p.styleText && p.styleText.trim() ? ' · 自定义' : '');
        return `<div class="pa-style${styleOpen ? ' is-open' : ''}" id="pa-style">
    <button type="button" class="pa-params-head" id="pa-style-head">
        <span>文风${curLabel}</span>
        <span class="pa-params-caret">›</span>
    </button>
    <div class="pa-style-body" style="display:${styleOpen ? '' : 'none'}">
        <div class="pa-style-chips">${chips}</div>
        <textarea class="pa-style-text" id="pa-style-text" placeholder="写你想要的文风，比如：多用短句，少形容词，对话为主…"${isSys ? ' disabled' : ''}>${esc(p.styleText || '')}</textarea>
    </div>
</div>`;
    }

    function renderEditor() {
        const view = document.getElementById('pa-editor-view');
        if (!view) return;
        const p = presetById(editorId);
        if (!p) { editorId = null; showListView(); renderList(); return; }
        if (p.basePromptVersion) {
            view.innerHTML = `<div class="pa-header">
    <button type="button" class="pa-back" id="pa-ed-back" aria-label="返回">‹</button>
    <input type="text" class="pa-ed-name" id="pa-ed-name" maxlength="40" value="${esc(p.name || '')}" disabled>
    <span class="pa-tag">内置</span>
    <button type="button" class="pa-ed-done" id="pa-ed-done">完成</button>
</div>
<div class="pa-ed-scroll" id="pa-ed-scroll" style="display:flex;align-items:center;justify-content:center;padding:48px 28px;">
    <div class="pa-empty" style="padding:0;">基础提示词模板</div>
</div>`;
            return;
        }
        ensureGroups(p);
        const isSys = !!p.isDefault;
        const isBaseTpl = !!p.basePromptVersion;
        const kw = editSearch.trim().toLowerCase();
        const match = b => !kw
            || String(b.title || '').toLowerCase().indexOf(kw) >= 0
            || String(b.content || '').toLowerCase().indexOf(kw) >= 0;
        const all = p.promptEntries || [];
        const groups = p.blockGroups || [];
        const ofGroup = gid => all.filter(e => (e.groupId || '') === gid);

        let blocksHtml = '';
        // 「⇅ 历史深度」锚点：标出深度注入板块从哪开始（它们按各自深度数字插进聊天记录）
        let ctxMarked = false;
        const ctxMarker = () => `<div class="pa-ctx-marker"><span class="pa-ctx-line"></span><span class="pa-ctx-text">⇅ 历史深度注入（插进聊天记录）</span><span class="pa-ctx-line"></span></div>`;
        const rowsHtml = arr => arr.map(b => {
            let pre = '';
            if (!ctxMarked && b.position === 'deep') { ctxMarked = true; pre = ctxMarker(); }
            return pre + blockRow(b, isSys);
        }).join('');
        const loose = ofGroup('').filter(match);
        if (loose.length) blocksHtml += `<div class="pa-block-group-body" data-group-body="">${rowsHtml(loose)}</div>`;

        groups.forEach(g => {
            const items = ofGroup(g.id).filter(match);
            if (kw && !items.length) return;
            const open = g.open !== false;
            blocksHtml += `<div class="pa-group" data-group="${esc(g.id)}">
    <div class="pa-group-head">
        ${(multiMode || kw) ? '' : `<button type="button" class="pa-drag pa-group-drag" data-group-drag="${esc(g.id)}" aria-label="整组拖动">≡</button>`}
        <button type="button" class="pa-group-toggle" data-group-toggle="${esc(g.id)}">
            <span class="pa-group-caret${open ? ' is-open' : ''}">›</span>
            <span class="pa-group-name">${esc(g.name || '分组')}</span>
            <span class="pa-group-count">${ofGroup(g.id).length}</span>
        </button>
        <button type="button" class="pa-more" data-group-more="${esc(g.id)}" aria-label="分组操作">⋯</button>
    </div>
    ${g.note ? `<div class="pa-group-note">${esc(g.note)}</div>` : ''}
    <div class="pa-block-group-body" data-group-body="${esc(g.id)}" style="display:${open ? '' : 'none'}">${rowsHtml(items) || '<div class="pa-group-empty">这个分组还是空的</div>'}${items.length ? '<div class="pa-group-end"><span></span>分组结束<span></span></div>' : ''}</div>
</div>`;
        });
        if (all.length && !ctxMarked) blocksHtml += ctxMarker();

        if (!all.length) {
            blocksHtml = isBaseTpl
                ? '<div class="pa-empty">基础提示词模板（内容随角色设定、世界书、记忆动态生成）</div>'
                : '<div class="pa-empty">这套预设还没有板块。<br>点下面「＋ 新建板块」写一条。</div>';
        } else if (kw && !blocksHtml) {
            blocksHtml = '<div class="pa-empty">没有找到相符的板块</div>';
        }

        // 正则
        const rules = p.regexRules || [];
        const rulesHtml = rules.map(r => {
            const on = r.enabled !== false;
            const scopeText = ruleDesc(r);
            return `<div class="pa-rule${on ? '' : ' is-off'}" data-rule="${esc(r.id)}">
    <button type="button" class="pa-block-main" data-edit-rule="${esc(r.id)}">
        <span class="pa-rule-code">${r.name ? esc(r.name) + ' · ' : ''}/${esc(r.pattern || '')}/${esc(r.flags || 'g')} → ${esc(r.replacement || '（删除）')}</span>
        <span class="pa-block-preview">${esc(scopeText)}</span>
    </button>
    <button type="button" class="pa-switch${on ? ' is-on' : ''}" data-toggle-rule="${esc(r.id)}" aria-label="开关正则"><i></i></button>
</div>`;
        }).join('') || '<div class="pa-group-empty">还没有正则规则</div>';

        const activeCount = all.filter(e => e.enabled !== false).length;
        const foot = multiMode
            ? `<div class="pa-ed-foot is-multi">
    <div class="pa-foot-info">已选 ${multiSel.size} 个</div>
    <div class="pa-foot-acts">
        <button type="button" class="pa-foot-btn" data-multi="all">全选</button>
        <button type="button" class="pa-foot-btn" data-multi="on">开启</button>
        <button type="button" class="pa-foot-btn" data-multi="off">关闭</button>
        <button type="button" class="pa-foot-btn" data-multi="copy">复制</button>
        <button type="button" class="pa-foot-btn" data-multi="move">移动</button>
        <button type="button" class="pa-foot-btn" data-multi="movepos">移到…</button>
        <button type="button" class="pa-foot-btn" data-multi="del">删除</button>
        <button type="button" class="pa-foot-btn is-primary" data-multi="done">完成</button>
    </div>
</div>`
            : `<div class="pa-ed-foot">
    <div class="pa-foot-info">${isBaseTpl ? '基础提示词' : `${activeCount}/${all.length} 个板块启用 · 约 ${tokenOf(p)} token`}</div>
    <button type="button" class="pa-foot-btn is-primary" id="pa-ed-save">保存</button>
</div>`;

        view.innerHTML = `<div class="pa-header">
    <button type="button" class="pa-back" id="pa-ed-back" aria-label="返回">‹</button>
    <input type="text" class="pa-ed-name" id="pa-ed-name" maxlength="40" value="${esc(p.name || '')}" placeholder="预设名字"${isSys ? ' disabled' : ''}>
    ${isSys ? '<span class="pa-tag">内置</span>' : ''}
    <button type="button" class="pa-ed-done" id="pa-ed-done">完成</button>
    <button type="button" class="pa-ed-multi-btn${undoStack.length ? '' : ' is-off'}" id="pa-ed-undo">撤销</button>
    <button type="button" class="pa-ed-multi-btn${multiMode ? ' is-on' : ''}" id="pa-ed-multi">${multiMode ? '退出' : '多选'}</button>
    <button type="button" class="pa-add" id="pa-ed-more" aria-label="更多">⋯</button>
</div>
<div class="pa-search">
    <input type="text" id="pa-ed-search" class="pa-search-input" placeholder="搜索板块名字 / 内容" value="${esc(editSearch)}">
</div>
<div class="pa-ed-scroll" id="pa-ed-scroll">
    ${authorHtml(p, isSys)}
    ${sysHtml(p, isSys)}
    ${thinkHtml(p, isSys)}
    ${paramsHtml(p, isSys)}
    ${styleHtml(p, isSys)}
    <div class="pa-parts-row">
        <button type="button" class="pa-btn is-mini" id="pa-parts-export">导出板块 / 正则</button>
        ${isSys ? '' : '<button type="button" class="pa-btn is-mini" id="pa-parts-import">导入板块 / 正则</button>'}
    </div>
    <div class="pa-sec-head">
        <span>板块</span>
        <span class="pa-sec-hint">${isSys ? '内置板块内容只读，可开关、可调顺序' : '拖动左侧 ≡ 调整顺序'}</span>
    </div>
    ${blocksHtml}
    ${isSys ? '<div class="pa-edit-hint" style="padding:2px 2px 4px;">内置预设不能加板块、改正文。想大改就点右上角 ⋯ → 另存为副本。</div>' : `<div class="pa-ed-actions">
        <button type="button" class="pa-btn" id="pa-add-block">＋ 新建板块</button>
        <button type="button" class="pa-btn" id="pa-add-group">＋ 新建分组</button>
    </div>`}

    <div class="pa-sec-head" style="margin-top:18px;">
        <span>正则（仅本预设生效）</span>
    </div>
    <div class="pa-rule-list">${rulesHtml}</div>
    ${isSys ? '' : `<div class="pa-ed-actions">
        <button type="button" class="pa-btn" id="pa-add-rule">＋ 添加正则</button>
    </div>`}
</div>
${foot}`;
    }

    /* ---------- 板块 / 正则 编辑弹窗 ---------- */

    let blockWin = null;

    function ensureBlockWin() {
        if (blockWin) return blockWin;
        blockWin = document.createElement('div');
        blockWin.className = 'pa-mask pa-mask-center';
        blockWin.id = 'pa-block-mask';
        blockWin.innerHTML = `<div class="pa-edit-win">
    <div class="pa-edit-head" id="pa-edit-head">编辑板块</div>
    <input type="text" class="pa-edit-title" id="pa-edit-title" maxlength="40" placeholder="板块名字（只有你看得到，不会发给 AI）">
    <textarea class="pa-edit-body" id="pa-edit-body" placeholder="正文…支持变量 {角色名} {用户名}"></textarea>
    <div class="pa-pos-row" id="pa-edit-pos">
        <div class="pa-pos-label">注入位置</div>
        <div class="pa-pos-seg" id="pa-pos-seg">
            <button type="button" class="pa-pos-opt is-on" data-pos="after_context">按顺序</button>
            <button type="button" class="pa-pos-opt" data-pos="deep">历史深度</button>
            <button type="button" class="pa-pos-opt" data-pos="tail">尾部锁定</button>
        </div>
        <div class="pa-pos-depth" id="pa-pos-depth" style="display:none;">
            <span>插在倒数第</span>
            <input type="number" id="pa-edit-depth" min="0" max="99" step="1" value="4">
            <span>条聊天记录之前</span>
        </div>
        <div class="pa-pos-hint" id="pa-pos-hint">按顺序＝跟在上下文之后、按列表顺序；历史深度＝插进聊天记录（0＝最新消息之后，数字越大越靠前）；尾部锁定＝整段提示词最后。</div>
    </div>
    <div class="pa-edit-hint" id="pa-edit-hint">变量：{角色名} {用户名}</div>
    <div class="pa-edit-rules" id="pa-edit-rules" style="display:none;">
        <div class="pa-edit-row">
            <span>/</span><input type="text" id="pa-edit-pattern" class="pa-edit-in" placeholder="正则表达式（不含斜杠）"><span>/</span>
            <input type="text" id="pa-edit-flags" class="pa-edit-in is-flags" placeholder="g" value="g">
        </div>
        <div class="pa-edit-row">
            <span>→</span><input type="text" id="pa-edit-replace" class="pa-edit-in" placeholder="替换为（留空=删除，可用 $1）">
        </div>
        <div class="pa-rule-flags">
            <button type="button" class="pa-chk is-on" id="pa-edit-onprompt">送 AI 时</button>
            <button type="button" class="pa-chk is-on" id="pa-edit-ondisplay">显示时</button>
            <select class="pa-rule-role" id="pa-edit-role" title="作用于">
                <option value="both">作用于：双方</option>
                <option value="user">作用于：用户</option>
                <option value="ai">作用于：AI</option>
            </select>
        </div>
    </div>
    <div class="pa-edit-actions">
        <button type="button" class="pa-dialog-btn" id="pa-edit-cancel">取消</button>
        <button type="button" class="pa-dialog-btn is-primary" id="pa-edit-ok">保存</button>
    </div>
</div>`;
        document.body.appendChild(blockWin);
        blockWin.addEventListener('click', ev => { if (ev.target === blockWin) closeBlockWin(); });
        return blockWin;
    }

    function closeBlockWin() {
        if (blockWin) blockWin.classList.remove('show');
    }

    function openBlockEditor(block) {
        const p = presetById(editorId);
        if (!p || !block) return;
        const win = ensureBlockWin();
        const readOnly = !!block.sys || !!p.isDefault;
        win.querySelector('#pa-edit-head').textContent = readOnly ? '查看板块（内置只读）'
            : (!block.title && !block.content ? '新建板块' : '编辑板块');
        win.querySelector('#pa-edit-rules').style.display = 'none';
        // 之前可能开过正则弹窗，把正文和标题恢复回来
        win.querySelector('#pa-edit-body').style.display = '';
        win.querySelector('#pa-edit-title').disabled = false;
        win.querySelector('#pa-edit-hint').textContent = '变量：{角色名} {用户名}' + (readOnly ? ' · 内置板块由源码维护，不能改内容' : '');
        // 注入位置
        const posRow = win.querySelector('#pa-edit-pos');
        posRow.style.display = readOnly ? 'none' : '';
        let pendingPos = block.position === 'deep' || block.position === 'tail' ? block.position : 'after_context';
        const depthInput = win.querySelector('#pa-edit-depth');
        const depthRow = win.querySelector('#pa-pos-depth');
        const posHint = win.querySelector('#pa-pos-hint');
        depthInput.value = String(entryDepth(block));
        const syncDepthRow = () => {
            depthRow.style.display = pendingPos === 'deep' ? 'flex' : 'none';
            posHint.textContent = pendingPos === 'deep'
                ? '插在倒数第 N 条聊天记录之前（0＝最新消息之后，数字越大越靠前）'
                : (pendingPos === 'tail'
                    ? '整段系统提示词的最末尾，模型最后看到的内容。'
                    : '跟在上下文之后，按板块列表的先后顺序注入。');
        };
        syncDepthRow();
        win.querySelectorAll('#pa-pos-seg [data-pos]').forEach(btn => {
            btn.classList.toggle('is-on', btn.dataset.pos === pendingPos);
            btn.onclick = () => {
                pendingPos = btn.dataset.pos;
                win.querySelectorAll('#pa-pos-seg [data-pos]').forEach(b => b.classList.toggle('is-on', b.dataset.pos === pendingPos));
                syncDepthRow();
            };
        });
        const titleEl = win.querySelector('#pa-edit-title');
        const bodyEl = win.querySelector('#pa-edit-body');
        titleEl.value = block.title || '';
        bodyEl.value = block.content || '';
        titleEl.disabled = readOnly;
        bodyEl.disabled = readOnly;
        const okBtn = win.querySelector('#pa-edit-ok');
        okBtn.textContent = readOnly ? '关闭' : '保存';
        okBtn.onclick = () => {
            if (!readOnly) {
                pushUndo(p);
                block.title = (titleEl.value || '').trim();
                block.content = bodyEl.value || '';
                if (pendingPos === 'deep') {
                    block.position = 'deep';
                    block.depth = entryDepth({ depth: depthInput.value });
                } else if (pendingPos === 'tail') {
                    block.position = 'tail';
                    delete block.depth;
                } else {
                    delete block.position;
                    delete block.depth;
                }
                persist();
            }
            closeBlockWin();
            renderEditor();
        };
        win.querySelector('#pa-edit-cancel').onclick = closeBlockWin;
        win.classList.add('show');
    }

    function openRuleEditor(rule) {
        const win = ensureBlockWin();
        win.querySelector('#pa-edit-head').textContent = '编辑正则';
        win.querySelector('#pa-edit-title').disabled = false;
        win.querySelector('#pa-edit-body').style.display = 'none';
        win.querySelector('#pa-edit-pos').style.display = 'none';
        win.querySelector('#pa-edit-rules').style.display = '';
        win.querySelector('#pa-edit-hint').textContent = '留空替换 = 删除匹配内容；$1 引用分组';
        win.querySelector('#pa-edit-title').value = rule.name || '';
        win.querySelector('#pa-edit-pattern').value = rule.pattern || '';
        win.querySelector('#pa-edit-flags').value = rule.flags || 'g';
        win.querySelector('#pa-edit-replace').value = rule.replacement || '';
        const rm = ruleMeta(rule);
        const promptBtn = win.querySelector('#pa-edit-onprompt');
        const displayBtn = win.querySelector('#pa-edit-ondisplay');
        const roleSel = win.querySelector('#pa-edit-role');
        promptBtn.classList.toggle('is-on', rm.applyOnPrompt);
        displayBtn.classList.toggle('is-on', rm.applyOnDisplay);
        roleSel.value = rm.role;
        promptBtn.onclick = () => promptBtn.classList.toggle('is-on');
        displayBtn.onclick = () => displayBtn.classList.toggle('is-on');
        const okBtn = win.querySelector('#pa-edit-ok');
        okBtn.textContent = '保存';
        okBtn.onclick = () => {
            const _rp = presetById(editorId);
            if (_rp) pushUndo(_rp);
            const nameEl = win.querySelector('#pa-edit-title');
            rule.name = (nameEl.value || '').trim();
            rule.pattern = win.querySelector('#pa-edit-pattern').value || '';
            rule.flags = (win.querySelector('#pa-edit-flags').value || 'g').replace(/[^gimsuy]/g, '') || 'g';
            rule.replacement = win.querySelector('#pa-edit-replace').value || '';
            rule.applyOnPrompt = promptBtn.classList.contains('is-on');
            rule.applyOnDisplay = displayBtn.classList.contains('is-on');
            rule.role = (roleSel.value === 'user' || roleSel.value === 'ai') ? roleSel.value : 'both';
            delete rule.scope;   // 旧字段不再写，统一用 role + 两个时机开关
            persist();
            closeBlockWin();
            renderEditor();
        };
        win.querySelector('#pa-edit-cancel').onclick = () => {
            win.querySelector('#pa-edit-body').style.display = '';
            win.querySelector('#pa-edit-title').disabled = false;
            closeBlockWin();
        };
        win.classList.add('show');
    }

    /* ---------- 板块排序（拖动） ---------- */

    function reorderBlocks(p, idsInOrder) {
        const list = p.promptEntries || [];
        const idSet = new Set(idsInOrder);
        const positions = [];
        list.forEach((e, i) => { if (idSet.has(e.id)) positions.push(i); });
        const picked = idsInOrder.map(id => list.find(e => e.id === id)).filter(Boolean);
        positions.forEach((pos, k) => { if (picked[k]) list[pos] = picked[k]; });
    }

    function onDragMove(ev) {
        if (!dragCtx) return;
        dragCtx.moved = true;
        const { el, parent } = dragCtx;
        const blocks = Array.prototype.slice.call(parent.querySelectorAll(':scope > .pa-block')).filter(b => b !== el);
        const hit = blocks.find(b => {
            const r = b.getBoundingClientRect();
            return ev.clientY < r.top + r.height / 2;
        });
        if (hit) {
            if (hit.previousElementSibling !== el) parent.insertBefore(el, hit);
        } else if (blocks.length) {
            const last = blocks[blocks.length - 1];
            if (last.nextSibling !== el) parent.insertBefore(el, last.nextSibling);
        }
    }

    function onDragEnd() {
        window.removeEventListener('pointermove', onDragMove);
        window.removeEventListener('pointerup', onDragEnd);
        window.removeEventListener('pointercancel', onDragEnd);
        const ctx = dragCtx;
        dragCtx = null;
        if (!ctx) return;
        ctx.el.classList.remove('is-dragging');
        if (!ctx.moved) return;
        const p = presetById(editorId);
        if (!p) return;
        const ids = Array.prototype.slice.call(ctx.parent.querySelectorAll(':scope > .pa-block')).map(x => x.dataset.block);
        pushUndo(p);
        reorderBlocks(p, ids);
        persist();
        renderEditor();
    }

    function onDragStart(ev, id) {
        if (multiMode || editSearch) return;
        const el = (ev.target && ev.target.closest && ev.target.closest('.pa-block'))
            || (ev.currentTarget && ev.currentTarget.closest && ev.currentTarget.closest('.pa-block'));
        if (!el) return;
        dragCtx = { id, el, parent: el.parentNode, moved: false };
        el.classList.add('is-dragging');
        window.addEventListener('pointermove', onDragMove, { passive: true });
        window.addEventListener('pointerup', onDragEnd);
        window.addEventListener('pointercancel', onDragEnd);
        if (ev.cancelable) ev.preventDefault();
    }

    /* ---------- 整组拖动（拖分组头左边的 ≡） ---------- */

    function onGroupDragMove(ev) {
        if (!groupDragCtx) return;
        groupDragCtx.moved = true;
        const { el, container } = groupDragCtx;
        const groups = Array.prototype.slice.call(container.querySelectorAll(':scope > .pa-group')).filter(g => g !== el);
        const hit = groups.find(g => {
            const r = g.getBoundingClientRect();
            return ev.clientY < r.top + r.height / 2;
        });
        if (hit) {
            if (hit.previousElementSibling !== el) container.insertBefore(el, hit);
        } else if (groups.length) {
            const last = groups[groups.length - 1];
            if (last.nextSibling !== el) container.insertBefore(el, last.nextSibling);
        }
    }

    function onGroupDragEnd() {
        window.removeEventListener('pointermove', onGroupDragMove);
        window.removeEventListener('pointerup', onGroupDragEnd);
        window.removeEventListener('pointercancel', onGroupDragEnd);
        const ctx = groupDragCtx;
        groupDragCtx = null;
        if (!ctx) return;
        ctx.el.classList.remove('is-dragging');
        if (!ctx.moved) return;
        const p = presetById(editorId);
        if (!p) return;
        const order = Array.prototype.slice.call(ctx.container.querySelectorAll(':scope > .pa-group')).map(x => x.dataset.group);
        const byId = {};
        (p.blockGroups || []).forEach(g => { byId[g.id] = g; });
        const next = order.map(id => byId[id]).filter(Boolean);
        // 搜索时被筛掉没画出来的分组，按原顺序补在后面
        (p.blockGroups || []).forEach(g => { if (next.indexOf(g) < 0) next.push(g); });
        pushUndo(p);
        p.blockGroups = next;
        persist();
        renderEditor();
    }

    function onGroupDragStart(ev, gid) {
        if (multiMode || editSearch) return;
        const el = (ev.target && ev.target.closest && ev.target.closest('.pa-group'))
            || (ev.currentTarget && ev.currentTarget.closest && ev.currentTarget.closest('.pa-group'));
        if (!el) return;
        groupDragCtx = { gid, el, container: el.parentNode, moved: false };
        el.classList.add('is-dragging');
        window.addEventListener('pointermove', onGroupDragMove, { passive: true });
        window.addEventListener('pointerup', onGroupDragEnd);
        window.addEventListener('pointercancel', onGroupDragEnd);
        if (ev.cancelable) ev.preventDefault();
    }

    /* ---------- 编辑页事件 ---------- */

    let blockLongTimer = null;
    let suppressClickUntil = 0;

    function editNote(target) {
        const p = presetById(editorId);
        if (!p || !target) return;
        askName(target.note ? '编辑备注' : '写备注', target.note || '', (v) => {
            pushUndo(p);
            if (v) target.note = v;
            else delete target.note;
            persist();
            renderEditor();
        }, true);
    }

    function startMultiFrom(id) {
        const p = presetById(editorId);
        if (!p) return;
        const rows = visualBlocks(p);
        const idx = rows.findIndex(x => x.id === id);
        multiMode = true;
        multiSel = new Set(idx >= 0 ? rows.slice(idx).map(x => x.id) : [id]);
        renderEditor();
        if (window.showToast) showToast('已进入多选（这条及以下都选上了）');
    }

    function insertBlankBelow(block) {
        const p = presetById(editorId);
        if (!p || p.isDefault) return;
        pushUndo(p);
        const i = p.promptEntries.indexOf(block);
        const b = { id: 'pe_' + Date.now() + '_' + Math.floor(Math.random() * 1000), title: '', content: '', enabled: true, groupId: block.groupId || '' };
        p.promptEntries.splice(i + 1, 0, b);
        persist();
        renderEditor();
        setTimeout(() => openBlockEditor(b), 60);
    }

    function openBlockMore(block) {
        const p = presetById(editorId);
        if (!p || !block) return;
        const items = [];
        items.push({ label: '多选（从这条开始）', onClick: () => startMultiFrom(block.id) });
        if (!block.sys && !p.isDefault) {
            items.push({ label: '复制此板块（放在下方）', onClick: () => duplicateBlock(block) });
            items.push({ label: '在下方新建空白板块', onClick: () => insertBlankBelow(block) });
        }
        items.push({ label: '调整位置…', onClick: () => openBlockPosition(block) });
        items.push({ label: block.note ? '编辑备注' : '写备注', onClick: () => editNote(block) });
        if (!block.sys && !p.isDefault) {
            if ((p.blockGroups || []).length) items.push({ label: '放进分组…', onClick: () => pickGroup(block) });
            items.push({ label: '复制到其他预设…', onClick: () => copyBlocksToOther(p, [block.id]) });
            items.push({ label: '移动到其他预设…', onClick: () => moveBlocksToOther(p, [block.id]) });
            items.push({ label: '删除此板块', danger: true, onClick: () => deleteBlock(block) });
        }
        openSheet(block.title || '板块', items);
    }

    /* 单个板块的位置菜单：上移 / 下移 / 置顶 / 置底 + 自由落点 */
    function openBlockPosition(block) {
        const p = presetById(editorId);
        if (!p) return;
        openSheet('调整「' + (block.title || '板块') + '」的位置', [
            { label: '上移一格', onClick: () => moveBlockStep(block, -1) },
            { label: '下移一格', onClick: () => moveBlockStep(block, 1) },
            ...(block.sys || p.isDefault ? [] : [
                { label: '置顶（放到最上面）', onClick: () => { moveBlocksTo(p, [block.id], null); renderEditor(); if (window.showToast) showToast('已放到最上面'); } },
                { label: '置底（放到最下面）', onClick: () => moveBlockStep(block, 'bottom') },
                { label: '移到指定位置…', onClick: () => openMovePicker([block.id]) }
            ])
        ]);
    }

    function duplicateBlock(block) {
        const p = presetById(editorId);
        if (!p) return;
        pushUndo(p);
        const i = p.promptEntries.indexOf(block);
        const copy = JSON.parse(JSON.stringify(block));
        copy.id = 'pe_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        copy.sys = false;
        copy.title = (block.title || '') + ' (副本)';
        p.promptEntries.splice(i + 1, 0, copy);
        persist();
        renderEditor();
        if (window.showToast) showToast('已复制板块');
    }

    function deleteBlock(block) {
        if (!confirm('删除板块「' + (block.title || '未命名') + '」？删除后无法恢复。')) return;
        const p = presetById(editorId);
        if (!p) return;
        pushUndo(p);
        const i = p.promptEntries.indexOf(block);
        if (i >= 0) p.promptEntries.splice(i, 1);
        multiSel.delete(block.id);
        persist();
        renderEditor();
    }

    function pickGroup(block) {
        const p = presetById(editorId);
        if (!p) return;
        const items = (p.blockGroups || []).map(g => ({
            label: g.name || '分组',
            onClick: () => {
                pushUndo(p);
                block.groupId = g.id;
                persist();
                renderEditor();
            }
        }));
        items.push({
            label: '移出分组',
            onClick: () => { pushUndo(p); block.groupId = ''; persist(); renderEditor(); }
        });
        openSheet('把板块放进…', items);
    }

    function addBlock() {
        const p = presetById(editorId);
        if (!p) return;
        pushUndo(p);
        const b = { id: 'pe_' + Date.now() + '_' + Math.floor(Math.random() * 1000), title: '', content: '', enabled: true, groupId: '' };
        p.promptEntries.push(b);
        persist();
        renderEditor();
        setTimeout(() => openBlockEditor(b), 60);
    }

    function addGroup() {
        const p = presetById(editorId);
        if (!p) return;
        askName('新建分组', '', (name) => {
            pushUndo(p);
            p.blockGroups = p.blockGroups || [];
            p.blockGroups.push({ id: 'pg_' + Date.now(), name, open: true });
            persist();
            renderEditor();
        });
    }

    function addRule() {
        const p = presetById(editorId);
        if (!p) return;
        pushUndo(p);
        const r = { id: 'rr_' + Date.now(), name: '', pattern: '', flags: 'g', replacement: '', scope: 'both', enabled: true };
        p.regexRules = p.regexRules || [];
        p.regexRules.push(r);
        persist();
        renderEditor();
        setTimeout(() => openRuleEditor(r), 60);
    }

    function bindEditorOnce() {
        const view = document.getElementById('pa-editor-view');
        if (!view || view.dataset.paBound === '1') return;
        view.dataset.paBound = '1';

        view.addEventListener('click', (ev) => {
            if (Date.now() < suppressClickUntil) { suppressClickUntil = 0; return; }
            const p = presetById(editorId);
            if (!p) return;

            if (ev.target.closest('#pa-ed-back')) {
                editorId = null; multiMode = false; multiSel = new Set(); editSearch = ''; undoStack = [];
                persist();
                showListView();
                renderList();
                return;
            }
            if (ev.target.closest('#pa-ed-undo')) { popUndo(); return; }
            if (ev.target.closest('#pa-sys-head')) {
                sysOpen = !sysOpen;
                renderEditor();
                return;
            }
            if (ev.target.closest('#pa-think-head')) {
                thinkOpen = !thinkOpen;
                renderEditor();
                return;
            }
            const thinkBtn = ev.target.closest('[data-think-mode]');
            if (thinkBtn && window.SysBlocks) {
                if (p.isDefault) { if (window.showToast) showToast('内置预设不能改思维链，另存副本再改'); return; }
                pushUndo(p);
                SysBlocks.setThink(p, { mode: thinkBtn.dataset.thinkMode });
                thinkOpen = true;
                persist();
                renderEditor();
                return;
            }
            const sysBtn = ev.target.closest('[data-sys-toggle]');
            if (sysBtn && window.SysBlocks) {
                const key = sysBtn.dataset.sysToggle;
                pushUndo(p);
                SysBlocks.setState(p, key, !SysBlocks.stateOf(p, key));
                persist();
                renderEditor();
                return;
            }
            if (ev.target.closest('#pa-ed-multi')) {
                multiMode = !multiMode;
                multiSel = new Set();
                renderEditor();
                return;
            }
            if (ev.target.closest('#pa-ed-more')) {
                openMore(p.id);
                return;
            }
            if (ev.target.closest('#pa-ed-done')) {
                const nameEl = document.getElementById('pa-ed-name');
                if (nameEl && !p.isDefault) {
                    const v = (nameEl.value || '').trim();
                    if (v) p.name = v;
                }
                persist();
                editorId = null; multiMode = false; multiSel = new Set(); editSearch = ''; undoStack = [];
                showListView();
                renderList();
                if (window.showToast) showToast('已保存');
                return;
            }
            if (ev.target.closest('#pa-params-head')) {
                paramsOpen = !paramsOpen;
                const box = document.getElementById('pa-params');
                const body = box && box.querySelector('.pa-params-body');
                if (box) box.classList.toggle('is-open', paramsOpen);
                if (body) body.style.display = paramsOpen ? '' : 'none';
                return;
            }
            const pReset = ev.target.closest('[data-param-reset]');
            if (pReset) {
                if (!p.params) p.params = {};
                pushUndo(p);
                delete p.params[pReset.dataset.paramReset];
                persist();
                renderEditor();
                return;
            }
            // 板块角色（system / user / assistant）
            const roleBtn = ev.target.closest('[data-block-role]');
            if (roleBtn) {
                const b = p.promptEntries.find(x => x.id === roleBtn.dataset.blockRole);
                if (!b) return;
                openSheet('这段以什么身份发出', [
                    { label: 'system（默认，混进系统提示词）', onClick: () => { pushUndo(p); delete b.role; persist(); renderEditor(); } },
                    { label: 'user（当成用户说的话）', onClick: () => { pushUndo(p); b.role = 'user'; persist(); renderEditor(); } },
                    { label: 'assistant（当成角色说过的话）', onClick: () => { pushUndo(p); b.role = 'assistant'; persist(); renderEditor(); } }
                ]);
                return;
            }
            // 板块垃圾桶
            const delB = ev.target.closest('[data-del-block]');
            if (delB) {
                const b = p.promptEntries.find(x => x.id === delB.dataset.delBlock);
                if (!b) return;
                if (!confirm('删除板块「' + (b.title || '未命名板块') + '」？')) return;
                pushUndo(p);
                p.promptEntries = p.promptEntries.filter(x => x.id !== b.id);
                multiSel.delete(b.id);
                persist();
                renderEditor();
                return;
            }
            if (ev.target.closest('#pa-parts-export')) { openPartsExport(p); return; }
            if (ev.target.closest('#pa-parts-import')) { pickPartsFile(p).click(); return; }
            // 文风：展开 / 快选
            if (ev.target.closest('#pa-style-head')) { styleOpen = !styleOpen; renderEditor(); return; }
            const styleChip = ev.target.closest('[data-style]');
            if (styleChip) {
                if (p.isDefault) return;
                const s = STYLE_PRESETS.find(x => x.id === styleChip.dataset.style);
                if (!s) return;
                pushUndo(p);
                if (p.styleId === s.id) { p.styleId = ''; p.styleText = ''; }
                else { p.styleId = s.id; p.styleText = s.text; }
                styleOpen = true;
                persist(); renderEditor();
                return;
            }
            if (ev.target.closest('#pa-ed-save')) {
                persist();
                if (window.showToast) showToast('已保存');
                return;
            }

            // 分组
            const gt = ev.target.closest('[data-group-toggle]');
            if (gt) {
                const g = (p.blockGroups || []).find(x => x.id === gt.dataset.groupToggle);
                if (g) { g.open = g.open === false; persist(); renderEditor(); }
                return;
            }
            const gm = ev.target.closest('[data-group-more]');
            if (gm) {
                const g = (p.blockGroups || []).find(x => x.id === gm.dataset.groupMore);
                if (!g) return;
                openSheet(g.name || '分组', [
                    {
                        label: '重命名分组', onClick: () => askName('重命名分组', g.name, (name) => {
                            pushUndo(p); g.name = name; persist(); renderEditor();
                        })
                    },
                    { label: g.note ? '编辑备注' : '写备注', onClick: () => editNote(g) },
                    {
                        label: '删除分组（板块保留）', danger: true, onClick: () => {
                            if (!confirm('删除分组「' + (g.name || '') + '」？里面的板块会回到未分组，不会被删除。')) return;
                            pushUndo(p);
                            p.promptEntries.forEach(e => { if (e.groupId === g.id) e.groupId = ''; });
                            p.blockGroups = p.blockGroups.filter(x => x.id !== g.id);
                            persist(); renderEditor();
                        }
                    }
                ]);
                return;
            }

            // 板块开关
            const tg = ev.target.closest('[data-toggle-block]');
            if (tg) {
                const b = p.promptEntries.find(x => x.id === tg.dataset.toggleBlock);
                if (b) { pushUndo(p); b.enabled = b.enabled === false; persist(); renderEditor(); }
                return;
            }
            // 正则开关
            const tr = ev.target.closest('[data-toggle-rule]');
            if (tr) {
                const r = (p.regexRules || []).find(x => x.id === tr.dataset.toggleRule);
                if (r) { pushUndo(p); r.enabled = r.enabled === false; persist(); renderEditor(); }
                return;
            }

            // 点板块主体：多选=选中；否则打开编辑
            const be = ev.target.closest('[data-edit-block]');
            if (be) {
                const b = p.promptEntries.find(x => x.id === be.dataset.editBlock);
                if (!b) return;
                if (multiMode) {
                    if (multiSel.has(b.id)) multiSel.delete(b.id); else multiSel.add(b.id);
                    renderEditor();
                } else {
                    openBlockEditor(b);
                }
                return;
            }
            const re = ev.target.closest('[data-edit-rule]');
            if (re) {
                const r = (p.regexRules || []).find(x => x.id === re.dataset.editRule);
                if (r) openRuleEditor(r);
                return;
            }

            // 新建按钮
            if (ev.target.closest('#pa-add-block')) { addBlock(); return; }
            if (ev.target.closest('#pa-add-group')) { addGroup(); return; }
            if (ev.target.closest('#pa-add-rule')) { addRule(); return; }

            // 多选操作
            const mb = ev.target.closest('[data-multi]');
            if (mb) {
                const act = mb.dataset.multi;
                const list = p.promptEntries || [];
                if (act === 'done') { multiMode = false; multiSel = new Set(); renderEditor(); return; }
                if (act === 'all') {
                    const ids = list.map(x => x.id);
                    if (multiSel.size === ids.length) multiSel = new Set();
                    else multiSel = new Set(ids);
                    renderEditor();
                    return;
                }
                if (!multiSel.size) { if (window.showToast) showToast('先选板块'); return; }
                if (act === 'on' || act === 'off') {
                    pushUndo(p);
                    list.forEach(x => { if (multiSel.has(x.id)) x.enabled = (act === 'on'); });
                    persist(); renderEditor(); return;
                }
                if (act === 'movepos') {
                    const ids = visualBlocks(p).filter(x => multiSel.has(x.id)).map(x => x.id);
                    openMovePicker(ids);
                    return;
                }
                if (act === 'move') {
                    const ids = visualBlocks(p).filter(x => multiSel.has(x.id)).map(x => x.id);
                    moveBlocksToOther(p, ids);
                    return;
                }
                if (act === 'copy') {
                    const picked = list.filter(x => multiSel.has(x.id) && !x.sys && !p.isDefault);
                    if (!picked.length) { if (window.showToast) showToast('只有自定义板块可以复制'); return; }
                    const others = presets().filter(x => x.id !== p.id && !x.isDefault && (x.scope || 'online_solo') === (p.scope || 'online_solo'));
                    openSheet('复制 ' + picked.length + ' 个板块到', [
                        {
                            label: '本预设内（另存一份）', onClick: () => {
                                pushUndo(p);
                                picked.forEach(src => {
                                    const i = p.promptEntries.indexOf(src);
                                    const copy = JSON.parse(JSON.stringify(src));
                                    copy.id = 'pe_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
                                    copy.title = (src.title || '') + ' (副本)';
                                    p.promptEntries.splice(i + 1, 0, copy);
                                });
                                persist(); renderEditor();
                                if (window.showToast) showToast('已复制 ' + picked.length + ' 个板块');
                            }
                        }
                    ].concat(others.map(t => ({
                        label: t.name || '未命名预设', onClick: () => {
                            pushUndo(p);
                            const stamp = Date.now();
                            picked.forEach((e, i) => {
                                const copy = JSON.parse(JSON.stringify(e));
                                copy.id = 'pe_' + stamp + '_' + i;
                                copy.sys = false;
                                copy.groupId = '';
                                t.promptEntries = t.promptEntries || [];
                                t.promptEntries.push(copy);
                            });
                            // 跨预设复制板块：来源写进目标预设的底子来源（部分板块）
                            if (creditOf(t)) creditOf(t).mergeParts(t, p);
                            persist(); renderEditor();
                            if (window.showToast) showToast('已复制到「' + (t.name || '') + '」');
                        }
                    }))));
                    return;
                }
                if (act === 'del') {
                    const picked = list.filter(x => multiSel.has(x.id) && !x.sys && !p.isDefault);
                    if (!picked.length) { if (window.showToast) showToast('内置板块不能删除'); return; }
                    if (!confirm('删除选中的 ' + picked.length + ' 个板块？删除后无法恢复。')) return;
                    pushUndo(p);
                    p.promptEntries = list.filter(x => picked.indexOf(x) < 0);
                    multiSel = new Set();
                    persist(); renderEditor(); return;
                }
            }
        });

        // 拖动起手
        view.addEventListener('pointerdown', (ev) => {
            const gh = ev.target.closest('[data-group-drag]');
            if (gh) { onGroupDragStart(ev, gh.dataset.groupDrag); return; }
            const handle = ev.target.closest('[data-drag]');
            if (handle) { onDragStart(ev, handle.dataset.drag); return; }
        });

        // 长按板块 → 更多
        view.addEventListener('pointerdown', (ev) => {
            const main = ev.target.closest('[data-edit-block]');
            if (!main || multiMode) return;
            clearTimeout(blockLongTimer);
            blockLongTimer = setTimeout(() => {
                const p = presetById(editorId);
                if (!p) return;
                const b = p.promptEntries.find(x => x.id === main.dataset.editBlock);
                if (b) {
                    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* 忽略 */ } }
                    suppressClickUntil = Date.now() + 800;
                    openBlockMore(b);
                }
            }, 480);
            const cancel = () => { clearTimeout(blockLongTimer); };
            window.addEventListener('pointerup', cancel, { once: true });
            window.addEventListener('pointercancel', cancel, { once: true });
        });

        // 搜索
        view.addEventListener('input', (ev) => {
            if (ev.target && ev.target.id === 'pa-ed-search') {
                editSearch = ev.target.value || '';
                const pos = ev.target.selectionStart;
                renderEditor();
                const el = document.getElementById('pa-ed-search');
                if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* 忽略 */ } }
                return;
            }
            // 预设改名（只记下来，不重绘，免得输入框跳）
            if (ev.target && ev.target.id === 'pa-ed-name') {
                const p = presetById(editorId);
                if (p && !p.isDefault) { p.name = ev.target.value || ''; persist(); }
                return;
            }
            // 文风正文（只记下来，不重绘）
            if (ev.target && ev.target.id === 'pa-style-text') {
                const p = presetById(editorId);
                if (p && !p.isDefault) { p.styleText = ev.target.value || ''; p.styleId = ''; persist(); }
                return;
            }
            // 作者署名（只记下来，不重绘）
            if (ev.target && ev.target.id === 'pa-author-input') {
                const p = presetById(editorId);
                if (p && !p.isDefault && !p.authorLocked) {
                    p.author = ev.target.value || '';
                    persist();
                }
                return;
            }
            // 自定义思维链正文（只记下来，不重绘）
            if (ev.target && ev.target.id === 'pa-think-text') {
                const p = presetById(editorId);
                if (p && !p.isDefault && window.SysBlocks) {
                    SysBlocks.setThink(p, { custom: ev.target.value || '' });
                    persist();
                }
                return;
            }
            // 生成参数滑杆：拖动即写进这套预设，right 显示当前值
            const range = ev.target && ev.target.closest('[data-param]');
            if (range) {
                const p = presetById(editorId);
                if (!p || p.isDefault) return;
                const key = range.dataset.param;
                const meta = (window.PRESET_GEN_PARAMS || {})[key];
                if (!meta) return;
                if (!p.params) p.params = {};
                const v = Number(range.value);
                p.params[key] = v;
                const row = range.closest('.pa-param-row');
                if (row) {
                    const valEl = row.querySelector('.pa-param-val');
                    if (valEl) valEl.textContent = v.toFixed(meta.digits);
                    const g = row.querySelector('[data-param-reset]');
                    if (g) { g.classList.remove('is-on'); g.textContent = '恢复全局'; }
                }
                persist();
            }
        });

        // 思维链下拉（换预设）：选完就重绘，标题跟着变
        view.addEventListener('change', (ev) => {
            const p = presetById(editorId);
            if (!p || p.isDefault || !window.SysBlocks) return;
            const id = ev.target && ev.target.id;
            if (id === 'pa-think-preset') { SysBlocks.setThink(p, { presetId: ev.target.value || '' }); persist(); renderEditor(); return; }
            if (id === 'pa-think-call') { SysBlocks.setThink(p, { callPresetId: ev.target.value || '' }); persist(); renderEditor(); return; }
        });
    }

    function openEditor(id) {
        const p = presetById(id);
        if (!p) return;
        if (typeof switchScreen === 'function') switchScreen('preset-app-screen');
        editorId = id;
        multiMode = false;
        multiSel = new Set();
        editSearch = '';
        undoStack = [];
        showEditorView();
        bindEditorOnce();
        renderEditor();
    }

    function open() {
        editorId = null;
        multiMode = false;
        multiSel = new Set();
        showListView();
        render();
        if (typeof switchScreen === 'function') switchScreen('preset-app-screen');
    }

    window.PresetApp = {
        render,
        open,
        openEditor,
        SCOPES,
        CHANNELS,
        activeScopeOf: () => activeScope,
        getActiveForScope: (scope) => {
            const id = activeMap()[scope];
            if (!id) return null;
            const p = presets().find(x => x.id === id);
            return (p && p.enabled !== false) ? p : null;
        }
    };

    function bootPresetApp() {
        bindOnce();
        try { migrate(); } catch (e) { console.warn('[PresetApp] 迁移失败', e); }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootPresetApp);
    } else {
        // 脚本改为按需懒加载：页面已就绪时直接初始化
        bootPresetApp();
    }
})();