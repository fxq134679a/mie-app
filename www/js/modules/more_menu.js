// --- Menu Screen & Status Bar Manager Logic ---

// 初始化 Menu 页面
function initMoreMenu() {
    // 初始化搜索模块
    if (window.SearchSystem) {
        window.SearchSystem.init();

        // 绑定搜索入口点击：Menu 右上角的搜索图标（旧版页内搜索条已移除）
        const searchEntry = document.getElementById('more-search-btn') || document.querySelector('.search-bar-decoration');
        if (searchEntry) {
            searchEntry.addEventListener('click', (e) => {
                e.preventDefault();
                window.SearchSystem.open();
            });
        }
    }

    const menuGrid = document.querySelector('.menu-grid');
    if (!menuGrid) return;

    // 菜单动作分发（menu-item 与 search 入口共用）
    function runMenuAction(action) {
        if (action === 'status-bar') {
            openStatusBarManager();
        } else if (action === 'alchemy') {
            if (window.Alchemy) window.Alchemy.open();
        } else if (action === 'calendar') {
            window._calReturnScreen = 'more-screen';
            switchScreen('calendar-screen');
        } else if (action === 'star') {
            if (typeof setupMyProfileScreen === 'function') setupMyProfileScreen();
            switchScreen('my-profile-screen');
        } else if (action === 'drawing-workshop') {
            switchScreen('drawing-workshop-screen');
        } else if (action === 'call-records') {
            if (window.CallMemo) window.CallMemo.open('all');
            else if (window.CallRecordsModule) window.CallRecordsModule.open();
        } else if (action === 'bubble-library') {
            if (typeof openBubbleLibraryManager === 'function') openBubbleLibraryManager();
        } else if (action === 'chat-list-bg') {
            if (window.MieChatListBg) window.MieChatListBg.open();
        } else if (action === 'cot-settings') {
            switchScreen('cot-settings-screen');
        } else if (action === 'alt-center') {
            switchScreen('alt-center-screen');
            if (window.MieAltsCenter) window.MieAltsCenter.render();
        } else if (action === 'function-panel-manager') {
            if (window.MieFunctionPanelManager) window.MieFunctionPanelManager.open();
        } else if (action === 'sticker-manager') {
            if (window.MieStickerManager) window.MieStickerManager.open();
        } else if (action === 'keepsake') {
            if (window.Keepsake) window.Keepsake.open();
            switchScreen('keepsake-screen');
        } else if (action === 'ks-covers') {
            if (window.Keepsake && window.Keepsake.openCovers) window.Keepsake.openCovers();
            switchScreen('ks-cover-screen');
        }
    }

    // iOS WKWebView 关键修复：非交互 div 上委托的 click 不触发（点菜单全部无反应）。
    // 必须把监听直接绑在每个 .menu-item 元素上，同时 CSS 配 cursor:pointer。
    menuGrid.querySelectorAll('.menu-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            runMenuAction(item.dataset.action);
        });
    });
    // 桌面端兜底：动态新增的 menu-item 仍走委托（直绑的已 stopPropagation 不会双触发）
    menuGrid.addEventListener('click', (e) => {
        const item = e.target.closest('.menu-item');
        if (!item) return;
        runMenuAction(item.dataset.action);
    });

    // 绑定状态栏管理界面（导入 / 管理菜单 / 分类 / 批量分配）
    initStatusBarManagerUI();

// 初始化编辑器预览逻辑
initStatusBarPreview();
}

// 简单的 HTML 转义函数
function escapeHtml(text) {
    if (!text) return text;
    return text
        .replace(/&/g, "&")
        .replace(/</g, "<")
        .replace(/>/g, ">")
        .replace(/"/g, '"')
        .replace(/'/g, "&#039;");
}

// --- Status Bar Manager ---
// 状态栏分类与批量分配状态（仅本次打开页面期间保留）
let sbManagerFilter = 'all';
let sbAssignMode = false;
let sbAssignTargetId = null;
let sbSelectedPresetIds = new Set();
let sbEditingCategoryId = null;
let sbManagerUIReady = false;
let sbCategoryModalBound = false;

function sbEsc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (ch) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
}

function ensureStatusBarTaxonomy() {
    if (!Array.isArray(db.statusBarCategories)) db.statusBarCategories = [];
    if (!Array.isArray(db.statusBarPresets)) db.statusBarPresets = [];
    const valid = new Set(db.statusBarCategories.map(c => c.id));
    if (sbManagerFilter !== 'all' && !valid.has(sbManagerFilter)) sbManagerFilter = 'all';
    if (sbAssignTargetId && !valid.has(sbAssignTargetId)) sbAssignTargetId = null;
    // 清理已经失效的分类引用，避免残留数据导致筛不到
    db.statusBarPresets.forEach(p => {
        if (p.categoryId && !valid.has(p.categoryId)) p.categoryId = '';
    });
}

function getStatusBarViewData() {
    const all = db.statusBarPresets || [];
    const categories = db.statusBarCategories || [];
    const searchInput = document.getElementById('status-bar-search-input');
    const keyword = String(searchInput && searchInput.value || '').trim().toLowerCase();
    const base = sbManagerFilter === 'all' ? all : all.filter(p => p.categoryId === sbManagerFilter);
    const filtered = keyword ? base.filter(p => String(p.name || '').toLowerCase().includes(keyword)) : base;
    return { all, categories, keyword, base, filtered };
}

function setStatusManageDropdown(open) {
    const dropdown = document.getElementById('status-manage-dropdown');
    const btn = document.getElementById('status-manage-menu-btn');
    if (!dropdown) return;
    dropdown.classList.toggle('open', !!open);
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function toggleStatusSearchBar(force) {
    const bar = document.getElementById('status-bar-search-bar');
    const input = document.getElementById('status-bar-search-input');
    if (!bar) return;
    const willShow = typeof force === 'boolean' ? force : (bar.style.display === 'none');
    bar.style.display = willShow ? 'flex' : 'none';
    if (willShow) {
        renderStatusBarManager();
        setTimeout(() => { if (input) input.focus(); }, 60);
    } else {
        if (input) input.value = '';
        renderStatusBarManager();
    }
}

// 打开状态栏管理界面（keepState = true 时保留当前筛选/搜索状态，供保存后返回）
function openStatusBarManager(keepState) {
    ensureStatusBarTaxonomy();
    if (!keepState) {
        sbManagerFilter = 'all';
        sbAssignMode = false;
        sbAssignTargetId = null;
        sbSelectedPresetIds = new Set();
        sbEditingCategoryId = null;
        const input = document.getElementById('status-bar-search-input');
        if (input) input.value = '';
        const bar = document.getElementById('status-bar-search-bar');
        if (bar) bar.style.display = 'none';
    }
    setStatusManageDropdown(false);
    renderStatusBarManager();
    switchScreen('status-bar-manager-screen');
}

// 渲染状态栏预设列表（分类筛选 + 按名称搜索 + 批量勾选模式）
function renderStatusBarManager() {
    const listContainer = document.getElementById('status-bar-preset-list');
    if (!listContainer) return;
    ensureStatusBarTaxonomy();

    const view = getStatusBarViewData();
    const all = view.all;
    const categories = view.categories;
    const keyword = view.keyword;
    const filtered = view.filtered;
    const total = all.length;

    // 顶部分类下拉框
    const filterSelect = document.getElementById('status-bar-category-filter');
    if (filterSelect) {
        const sig = categories.map(c => c.id + ':' + c.name).join('|');
        if (filterSelect.dataset.sbSig !== sig) {
            let opts = '<option value="all">全部</option>';
            categories.forEach(c => {
                opts += '<option value="' + sbEsc(c.id) + '">' + sbEsc(c.name) + '</option>';
            });
            filterSelect.innerHTML = opts;
            filterSelect.dataset.sbSig = sig;
        }
        if (sbManagerFilter !== 'all' && !categories.some(c => c.id === sbManagerFilter)) sbManagerFilter = 'all';
        filterSelect.value = sbManagerFilter;
    }

    // 数量统计：总数始终显示；搜索/分类时同时显示当前命中数
    const totalPill = document.getElementById('status-bar-total-count');
    if (totalPill) {
        if (keyword) {
            totalPill.textContent = '找到 ' + filtered.length + ' · 共 ' + total + ' 个';
        } else if (sbManagerFilter !== 'all') {
            totalPill.textContent = '本类 ' + filtered.length + ' · 共 ' + total + ' 个';
        } else {
            totalPill.textContent = '共 ' + total + ' 个';
        }
    }
    const searchCount = document.getElementById('status-bar-search-count');
    if (searchCount) {
        if (keyword) {
            searchCount.textContent = '找到 ' + filtered.length + ' 个 · 共 ' + total + ' 个';
        } else if (sbManagerFilter !== 'all') {
            searchCount.textContent = '本类 ' + filtered.length + ' 个 · 共 ' + total + ' 个';
        } else {
            searchCount.textContent = '共 ' + total + ' 个';
        }
    }

    // 批量移动工具条
    const assignBar = document.getElementById('sb-assign-bar');
    if (assignBar) assignBar.style.display = sbAssignMode ? 'flex' : 'none';
    if (sbAssignMode) {
        const validIds = new Set(all.map(p => p.id));
        Array.from(sbSelectedPresetIds).forEach(id => { if (!validIds.has(id)) sbSelectedPresetIds.delete(id); });

        const targetSelect = document.getElementById('sb-assign-target');
        if (targetSelect) {
            const sig = categories.map(c => c.id + ':' + c.name).join('|');
            if (targetSelect.dataset.sbSig !== sig) {
                let opts = '<option value="">未分类（移出分类）</option>';
                categories.forEach(c => {
                    opts += '<option value="' + sbEsc(c.id) + '">' + sbEsc(c.name) + '</option>';
                });
                targetSelect.innerHTML = opts;
                targetSelect.dataset.sbSig = sig;
            }
            if (sbAssignTargetId === null || (sbAssignTargetId !== '' && !categories.some(c => c.id === sbAssignTargetId))) {
                sbAssignTargetId = categories.length ? categories[0].id : '';
            }
            targetSelect.value = sbAssignTargetId;
            sbAssignTargetId = targetSelect.value;
        }

        const selCount = document.getElementById('sb-assign-selected-count');
        if (selCount) selCount.textContent = '已选 ' + sbSelectedPresetIds.size + ' 个';
        const selectAllBtn = document.getElementById('sb-assign-select-all');
        if (selectAllBtn) {
            const allVisibleSelected = filtered.length > 0 && filtered.every(p => sbSelectedPresetIds.has(p.id));
            selectAllBtn.textContent = allVisibleSelected ? '取消全选当前' : '全选当前';
        }
    }

    listContainer.innerHTML = '';

    if (filtered.length === 0) {
        let emptyText;
        if (keyword) {
            emptyText = '没有找到名称包含“' + sbEsc(keyword) + '”的预设';
        } else if (sbManagerFilter !== 'all') {
            emptyText = '这个分类里还没有状态栏';
        } else {
            emptyText = '暂无预设';
        }
        listContainer.innerHTML = '<div class="placeholder-text" style="grid-column: 1/-1;">' + emptyText + '</div>';
        return;
    }

    filtered.forEach(preset => {
        const cat = preset.categoryId ? categories.find(c => c.id === preset.categoryId) : null;
        const catTag = cat ? '<span class="preset-category-tag">' + sbEsc(cat.name) + '</span>' : '';
        const div = document.createElement('div');

        if (sbAssignMode) {
            const selected = sbSelectedPresetIds.has(preset.id);
            div.className = 'preset-card sb-selectable' + (selected ? ' selected' : '');
            div.onclick = () => {
                if (sbSelectedPresetIds.has(preset.id)) sbSelectedPresetIds.delete(preset.id);
                else sbSelectedPresetIds.add(preset.id);
                renderStatusBarManager();
            };
            div.innerHTML = `
                <span class="sb-check">${selected ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : ''}</span>
                <div class="preset-info-col">
                    <div class="preset-name-row">
                        <div class="preset-name">${sbEsc(preset.name)}</div>
                        ${catTag}
                    </div>
                    <div class="preset-desc">${sbEsc(preset.promptSuffix || '无 Prompt 后缀')}</div>
                </div>
            `;
        } else {
            div.className = 'preset-card';
            div.onclick = (e) => {
                if (e.target.closest('.preset-action-btn')) return;
                openStatusBarEditor(preset.id);
            };
            div.innerHTML = `
                <div class="preset-info-col">
                    <div class="preset-name-row">
                        <div class="preset-name">${sbEsc(preset.name)}</div>
                        ${catTag}
                    </div>
                    <div class="preset-desc">${sbEsc(preset.promptSuffix || '无 Prompt 后缀')}</div>
                </div>
                <div class="preset-actions-col">
                    <button class="preset-action-btn sb-export-btn" title="导出">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
                    </button>
                    <button class="preset-action-btn delete sb-delete-btn" title="删除">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                </div>
            `;
            const exportBtn = div.querySelector('.sb-export-btn');
            const deleteBtn = div.querySelector('.sb-delete-btn');
            if (exportBtn) exportBtn.addEventListener('click', (e) => { e.stopPropagation(); exportStatusBarPreset(preset.id); });
            if (deleteBtn) deleteBtn.addEventListener('click', (e) => { e.stopPropagation(); deleteStatusBarPreset(preset.id, e); });
        }
        listContainer.appendChild(div);
    });
}

// --- 分类管理弹窗 ---
function renderStatusCategoryList() {
    const container = document.getElementById('sb-category-list');
    if (!container) return;
    ensureStatusBarTaxonomy();
    const cats = db.statusBarCategories || [];
    const presets = db.statusBarPresets || [];

    if (cats.length === 0) {
        container.innerHTML = '<div class="sb-category-empty">还没有分类，在上方输入名称创建一个吧</div>';
        return;
    }

    container.innerHTML = cats.map(cat => {
        const count = presets.filter(p => p.categoryId === cat.id).length;
        if (sbEditingCategoryId === cat.id) {
            return `
                <div class="sb-category-row" data-id="${sbEsc(cat.id)}">
                    <input type="text" class="sb-category-edit-input" maxlength="30" value="${sbEsc(cat.name)}">
                    <div class="sb-category-actions">
                        <button type="button" data-cat-action="save" class="sb-cat-assign">保存</button>
                        <button type="button" data-cat-action="cancel">取消</button>
                    </div>
                </div>
            `;
        }
        return `
            <div class="sb-category-row" data-id="${sbEsc(cat.id)}">
                <div class="sb-category-main">
                    <span class="sb-category-name">${sbEsc(cat.name)}</span>
                    <span class="sb-category-count">${count} 个状态栏</span>
                </div>
                <div class="sb-category-actions">
                    <button type="button" data-cat-action="assign" class="sb-cat-assign">分配</button>
                    <button type="button" data-cat-action="rename">编辑</button>
                    <button type="button" data-cat-action="delete" class="sb-cat-delete">删除</button>
                </div>
            </div>
        `;
    }).join('');

    if (sbEditingCategoryId) {
        const inp = container.querySelector('.sb-category-edit-input');
        if (inp) { inp.focus(); inp.select(); }
    }
}

function openStatusCategoryModal() {
    ensureStatusBarTaxonomy();
    sbEditingCategoryId = null;
    const modal = document.getElementById('sb-category-modal');
    if (!modal) return;
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
    const input = document.getElementById('sb-new-category-name');
    if (input) input.value = '';
    renderStatusCategoryList();
}

function closeStatusCategoryModal() {
    const modal = document.getElementById('sb-category-modal');
    if (modal) {
        modal.classList.remove('visible');
        modal.setAttribute('aria-hidden', 'true');
    }
    sbEditingCategoryId = null;
}

async function createStatusCategory() {
    ensureStatusBarTaxonomy();
    const input = document.getElementById('sb-new-category-name');
    if (!input) return;
    const name = String(input.value || '').trim();
    if (!name) { if (typeof showToast === 'function') showToast('请输入分类名称'); return; }
    if (name.length > 30) { if (typeof showToast === 'function') showToast('分类名称最多 30 个字'); return; }
    if (db.statusBarCategories.some(c => c.name === name)) {
        if (typeof showToast === 'function') showToast('已有同名分类');
        return;
    }
    const id = 'sbc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    db.statusBarCategories.push({ id, name });
    input.value = '';
    renderStatusCategoryList();
    renderStatusBarManager();
    if (typeof showToast === 'function') showToast('分类已创建');
    await saveData();
}

function findStatusCategoryRow(id) {
    const container = document.getElementById('sb-category-list');
    if (!container) return null;
    return Array.from(container.querySelectorAll('.sb-category-row')).find(r => r.dataset.id === id) || null;
}

async function saveStatusCategoryRename(id) {
    ensureStatusBarTaxonomy();
    const cat = db.statusBarCategories.find(c => c.id === id);
    if (!cat) return;
    const row = findStatusCategoryRow(id);
    const input = row ? row.querySelector('.sb-category-edit-input') : null;
    const name = String(input ? input.value : '').trim();
    if (!name) { if (typeof showToast === 'function') showToast('分类名称不能为空'); if (input) input.focus(); return; }
    if (name.length > 30) { if (typeof showToast === 'function') showToast('分类名称最多 30 个字'); return; }
    if (db.statusBarCategories.some(c => c.id !== id && c.name === name)) {
        if (typeof showToast === 'function') showToast('已有同名分类');
        if (input) input.focus();
        return;
    }
    cat.name = name;
    sbEditingCategoryId = null;
    renderStatusCategoryList();
    renderStatusBarManager();
    if (typeof showToast === 'function') showToast('分类已重命名');
    await saveData();
}

async function deleteStatusCategory(id) {
    ensureStatusBarTaxonomy();
    const cat = db.statusBarCategories.find(c => c.id === id);
    if (!cat) return;
    const count = (db.statusBarPresets || []).filter(p => p.categoryId === id).length;
    const msg = count > 0
        ? `确定删除分类「${cat.name}」吗？\n里面的 ${count} 个状态栏会回到未分类。`
        : `确定删除分类「${cat.name}」吗？`;
    if (!confirm(msg)) return;

    db.statusBarCategories = db.statusBarCategories.filter(c => c.id !== id);
    (db.statusBarPresets || []).forEach(p => { if (p.categoryId === id) p.categoryId = ''; });
    if (sbManagerFilter === id) sbManagerFilter = 'all';
    if (sbAssignTargetId === id) sbAssignTargetId = null;
    if (sbEditingCategoryId === id) sbEditingCategoryId = null;
    if (sbAssignMode && db.statusBarCategories.length === 0) {
        sbAssignMode = false;
        sbSelectedPresetIds = new Set();
    }
    renderStatusCategoryList();
    renderStatusBarManager();
    if (typeof showToast === 'function') showToast('分类已删除');
    await saveData();
}

// --- 批量勾选 -> 移动到分类 ---
function enterStatusAssignMode(targetCategoryId) {
    ensureStatusBarTaxonomy();
    const cats = db.statusBarCategories || [];
    if (cats.length === 0) {
        if (typeof showToast === 'function') showToast('请先创建一个分类');
        return;
    }
    closeStatusCategoryModal();
    setStatusManageDropdown(false);
    sbAssignMode = true;
    sbSelectedPresetIds = new Set();
    // 进入分配模式时总是展示全部状态栏，避免受当前分类筛选影响看不到要移动的项目
    sbManagerFilter = 'all';
    if (targetCategoryId !== undefined && targetCategoryId !== null && cats.some(c => c.id === targetCategoryId)) {
        sbAssignTargetId = targetCategoryId;
    } else if (sbAssignTargetId && cats.some(c => c.id === sbAssignTargetId)) {
        // 保留上次目标
    } else {
        sbAssignTargetId = cats[0].id;
    }
    renderStatusBarManager();
    const content = document.querySelector('#status-bar-manager-screen .content');
    if (content) content.scrollTop = 0;
}

function exitStatusAssignMode() {
    sbAssignMode = false;
    sbSelectedPresetIds = new Set();
    renderStatusBarManager();
}

function toggleSelectAllVisibleStatusPresets() {
    const view = getStatusBarViewData();
    if (!view.filtered.length) return;
    const allSelected = view.filtered.every(p => sbSelectedPresetIds.has(p.id));
    if (allSelected) {
        view.filtered.forEach(p => sbSelectedPresetIds.delete(p.id));
    } else {
        view.filtered.forEach(p => sbSelectedPresetIds.add(p.id));
    }
    renderStatusBarManager();
}

async function confirmStatusAssign() {
    ensureStatusBarTaxonomy();
    const ids = Array.from(sbSelectedPresetIds);
    if (!ids.length) {
        if (typeof showToast === 'function') showToast('请先勾选要移动的状态栏');
        return;
    }
    const targetSelect = document.getElementById('sb-assign-target');
    const targetId = targetSelect ? targetSelect.value : '';
    const cat = targetId ? db.statusBarCategories.find(c => c.id === targetId) : null;
    const validId = cat ? cat.id : '';
    let moved = 0;
    (db.statusBarPresets || []).forEach(p => {
        if (sbSelectedPresetIds.has(p.id)) {
            p.categoryId = validId;
            moved++;
        }
    });
    sbAssignMode = false;
    sbSelectedPresetIds = new Set();
    sbManagerFilter = validId || 'all';
    renderStatusBarManager();
    if (typeof showToast === 'function') {
        showToast(cat ? `已移动 ${moved} 个到「${cat.name}」` : `已移出 ${moved} 个到未分类`);
    }
    await saveData();
}

// 绑定状态栏管理界面事件（只执行一次）
function initStatusBarManagerUI() {
    if (sbManagerUIReady) return;
    sbManagerUIReady = true;

    const saveStatusPresetBtn = document.getElementById('save-status-preset-btn');
    if (saveStatusPresetBtn) saveStatusPresetBtn.addEventListener('click', saveStatusBarPreset);

    const importStatusPresetBtn = document.getElementById('import-status-preset-btn');
    if (importStatusPresetBtn) importStatusPresetBtn.addEventListener('click', () => {
        const input = document.getElementById('status-preset-import-input');
        if (input) input.click();
    });
    const statusPresetImportInput = document.getElementById('status-preset-import-input');
    if (statusPresetImportInput) statusPresetImportInput.addEventListener('change', importStatusBarPreset);

    // 右上角管理菜单：搜索 / 管理分类
    const manageBtn = document.getElementById('status-manage-menu-btn');
    const dropdown = document.getElementById('status-manage-dropdown');
    if (manageBtn && dropdown) {
        manageBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setStatusManageDropdown(!dropdown.classList.contains('open'));
        });
        document.addEventListener('click', (e) => {
            if (dropdown.classList.contains('open') && !e.target.closest('.sb-manage-wrap')) {
                setStatusManageDropdown(false);
            }
        });
    }

    const menuSearchBtn = document.getElementById('sb-menu-search-btn');
    if (menuSearchBtn) {
        menuSearchBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setStatusManageDropdown(false);
            toggleStatusSearchBar();
        });
    }

    const menuCategoryBtn = document.getElementById('sb-menu-category-btn');
    if (menuCategoryBtn) {
        menuCategoryBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setStatusManageDropdown(false);
            openStatusCategoryModal();
        });
    }

    // 搜索框
    const searchInput = document.getElementById('status-bar-search-input');
    if (searchInput) searchInput.addEventListener('input', renderStatusBarManager);
    const searchClearBtn = document.getElementById('status-bar-search-clear');
    if (searchClearBtn) {
        searchClearBtn.addEventListener('click', () => {
            if (searchInput) searchInput.value = '';
            renderStatusBarManager();
            if (searchInput) searchInput.focus();
        });
    }

    // 分类筛选下拉框
    const categoryFilter = document.getElementById('status-bar-category-filter');
    if (categoryFilter) {
        categoryFilter.addEventListener('change', () => {
            sbManagerFilter = categoryFilter.value || 'all';
            renderStatusBarManager();
        });
    }

    // 批量分配工具条
    const selectAllBtn = document.getElementById('sb-assign-select-all');
    if (selectAllBtn) selectAllBtn.addEventListener('click', toggleSelectAllVisibleStatusPresets);
    const assignTarget = document.getElementById('sb-assign-target');
    if (assignTarget) assignTarget.addEventListener('change', () => { sbAssignTargetId = assignTarget.value; });
    const assignConfirm = document.getElementById('sb-assign-confirm');
    if (assignConfirm) assignConfirm.addEventListener('click', confirmStatusAssign);
    const assignCancel = document.getElementById('sb-assign-cancel');
    if (assignCancel) assignCancel.addEventListener('click', exitStatusAssignMode);

    // 分类管理弹窗
    const modal = document.getElementById('sb-category-modal');
    if (modal && !sbCategoryModalBound) {
        sbCategoryModalBound = true;
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeStatusCategoryModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (modal.classList.contains('visible')) closeStatusCategoryModal();
                const dd = document.getElementById('status-manage-dropdown');
                if (dd && dd.classList.contains('open')) setStatusManageDropdown(false);
            }
        });
    }
    const modalClose = document.getElementById('sb-category-modal-close');
    if (modalClose) modalClose.addEventListener('click', closeStatusCategoryModal);
    const modalDone = document.getElementById('sb-category-modal-done');
    if (modalDone) modalDone.addEventListener('click', closeStatusCategoryModal);
    const createBtn = document.getElementById('sb-create-category-btn');
    if (createBtn) createBtn.addEventListener('click', createStatusCategory);
    const newCatInput = document.getElementById('sb-new-category-name');
    if (newCatInput) {
        newCatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                createStatusCategory();
            }
        });
    }
    const openAssignFromModal = document.getElementById('sb-open-assign-from-modal');
    if (openAssignFromModal) {
        openAssignFromModal.addEventListener('click', () => {
            ensureStatusBarTaxonomy();
            if (!db.statusBarCategories.length) {
                if (typeof showToast === 'function') showToast('请先创建一个分类');
                return;
            }
            const target = (sbManagerFilter !== 'all' && db.statusBarCategories.some(c => c.id === sbManagerFilter))
                ? sbManagerFilter
                : db.statusBarCategories[0].id;
            enterStatusAssignMode(target);
        });
    }

    const catList = document.getElementById('sb-category-list');
    if (catList) {
        catList.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-cat-action]');
            if (!btn) return;
            const row = btn.closest('.sb-category-row');
            const id = row && row.dataset.id;
            if (!id) return;
            const action = btn.dataset.catAction;
            if (action === 'rename') {
                sbEditingCategoryId = id;
                renderStatusCategoryList();
            } else if (action === 'cancel') {
                sbEditingCategoryId = null;
                renderStatusCategoryList();
            } else if (action === 'save') {
                saveStatusCategoryRename(id);
            } else if (action === 'delete') {
                deleteStatusCategory(id);
            } else if (action === 'assign') {
                enterStatusAssignMode(id);
            }
        });
        catList.addEventListener('keydown', (e) => {
            if (!e.target.classList.contains('sb-category-edit-input')) return;
            if (e.key === 'Enter') {
                e.preventDefault();
                const row = e.target.closest('.sb-category-row');
                if (row && row.dataset.id) saveStatusCategoryRename(row.dataset.id);
            } else if (e.key === 'Escape') {
                e.stopPropagation();
                sbEditingCategoryId = null;
                renderStatusCategoryList();
            }
        });
    }
}

// 打开状态栏编辑器（新增或编辑）
window.openStatusBarEditor = function(presetId = null) {
    const title = document.getElementById('status-bar-editor-title');
    const nameInput = document.getElementById('sb-preset-name');
    const promptInput = document.getElementById('sb-preset-prompt');
    const regexInput = document.getElementById('sb-preset-regex');
    const htmlInput = document.getElementById('sb-preset-html');
    const idInput = document.getElementById('sb-preset-id');
    const testInput = document.getElementById('sb-test-input');

    if (presetId) {
        const preset = db.statusBarPresets.find(p => p.id === presetId);
        if (preset) {
            title.textContent = '编辑预设';
            nameInput.value = preset.name;
            promptInput.value = preset.promptSuffix;
            regexInput.value = preset.regexPattern;
            htmlInput.value = preset.replacePattern;
            idInput.value = preset.id;
        }
    } else {
        title.textContent = '新建预设';
        nameInput.value = '';
        promptInput.value = '';
        regexInput.value = '';
        htmlInput.value = '';
        idInput.value = '';
    }

    // 重置测试输入和预览
    testInput.value = '';
    updateStatusBarPreview(); // 触发一次预览更新

    switchScreen('status-bar-editor-screen');
};

// 初始化状态栏预览逻辑
function initStatusBarPreview() {
    const inputs = ['sb-test-input', 'sb-preset-regex', 'sb-preset-html'];
    inputs.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', updateStatusBarPreview);
        }
    });
}

// 更新预览
function updateStatusBarPreview() {
    const testText = document.getElementById('sb-test-input').value;
    const regexStr = document.getElementById('sb-preset-regex').value;
    const htmlTpl = document.getElementById('sb-preset-html').value;
    const statusTag = document.getElementById('sb-match-status');
    const previewContainer = document.getElementById('sb-preview-container');

    if (!testText || !regexStr) {
        statusTag.textContent = '等待输入';
        statusTag.className = 'status-tag';
        previewContainer.innerHTML = '<span style="color:#ccc;">请输入测试文本和正则...</span>';
        return;
    }

    try {
        const regex = new RegExp(regexStr);
        const match = testText.match(regex);

        if (match) {
            statusTag.textContent = '匹配成功';
            statusTag.className = 'status-tag success';
            
            let resultHtml = htmlTpl;
            // 替换 $1, $2 等变量
            // 注意：match[0] 是完整匹配，match[1] 是第一个捕获组
            // 用户习惯用 $1 代表第一个捕获组
            
            // 倒序替换，防止 $1 误伤 $10
            for (let i = match.length - 1; i >= 1; i--) {
                // 对捕获内容进行 HTML 转义，防止破坏布局
                const safeContent = escapeHtml(match[i]);
                resultHtml = resultHtml.replace(new RegExp('\\$' + i, 'g'), safeContent);
            }
            
            previewContainer.innerHTML = resultHtml;
        } else {
            statusTag.textContent = '未匹配';
            statusTag.className = 'status-tag';
            previewContainer.innerHTML = '<span style="color:#999;">正则未匹配到内容</span>';
        }
    } catch (e) {
        statusTag.textContent = '正则错误';
        statusTag.className = 'status-tag error';
        previewContainer.innerHTML = `<span style="color:red;">${e.message}</span>`;
    }
}

// 导出单个预设
window.exportStatusBarPreset = function(presetId) {
    const preset = db.statusBarPresets.find(p => p.id === presetId);
    if (!preset) return;

    const data = JSON.stringify(preset, null, 2);
    // 文件名清洗：非法字符（/ \ : * ? " < > |）会让 iOS 直接静默失败
    const safeName = 'status_preset_' + String(preset.name || 'preset').replace(/[\\/:*?"<>|]+/g, '_').trim() + '.json';
    const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

    // ① 原生环境（iOS WKWebView）：<a download> 静默失效，走系统分享面板（「存储到文件」即下载到本地）
    if (isNative) {
        const file = new File([data], safeName, { type: 'application/json' });
        if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
            navigator.share({ files: [file], title: preset.name }).catch(err => {
                if (err && err.name === 'AbortError') return; // 用户主动取消
                showStatusPresetCopySheet(data, preset.name); // 分享失败 → 复制兜底
            });
            return;
        }
        showStatusPresetCopySheet(data, preset.name);
        return;
    }

    // ② 浏览器环境：常规 <a download>
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    if (typeof showToast === 'function') showToast('已导出 ' + safeName);
};

// 导出兜底：弹层展示 JSON + 一键复制（WKWebView 无下载能力时的最后手段）
function showStatusPresetCopySheet(jsonText, presetName) {
    const old = document.getElementById('sb-export-copy-overlay');
    if (old) old.remove();

    const overlay = document.createElement('div');
    overlay.id = 'sb-export-copy-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:10013;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.4);padding:20px;';

    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    overlay.innerHTML =
        '<div style="width:340px;max-width:92vw;max-height:86vh;display:flex;flex-direction:column;background:#fff;border-radius:16px;overflow:hidden;font-family:-apple-system,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.25);">'
        + '<div style="padding:16px 18px 2px;font-size:calc(16px * var(--app-font-scale, 1));font-weight:600;color:#111;">导出预设</div>'
        + '<div style="padding:2px 18px 0;font-size:calc(12px * var(--app-font-scale, 1));color:#999;">长按下方内容可全选复制（' + esc(presetName || '') + '）</div>'
        + '<div style="flex:1;overflow-y:auto;padding:8px 18px 10px;">'
        + '<textarea id="sb-export-copy-text" readonly style="width:100%;box-sizing:border-box;height:180px;resize:none;border:0.5px solid #d9d9de;border-radius:8px;padding:10px;font-size:calc(12px * var(--app-font-scale, 1));font-family:Menlo,monospace;color:#111;background:#f6f6f8;">' + esc(jsonText) + '</textarea>'
        + '</div>'
        + '<div style="display:flex;border-top:0.5px solid #d9d9de;">'
        + '<button type="button" id="sb-export-copy-close" style="flex:1;padding:13px 0;background:#fff;border:none;border-right:0.5px solid #d9d9de;font-size:calc(15px * var(--app-font-scale, 1));color:#999;">关闭</button>'
        + '<button type="button" id="sb-export-copy-btn" style="flex:1;padding:13px 0;background:#fff;border:none;font-size:calc(15px * var(--app-font-scale, 1));color:#111;font-weight:600;">复制</button>'
        + '</div>'
        + '</div>';
    document.body.appendChild(overlay);

    const close = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('#sb-export-copy-close').addEventListener('click', close);
    overlay.querySelector('#sb-export-copy-btn').addEventListener('click', () => {
        const ta = overlay.querySelector('#sb-export-copy-text');
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        if (!ok && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(ta.value).then(() => {}, () => {});
            ok = true;
        }
        if (typeof showToast === 'function') showToast(ok ? '已复制，可粘贴保存' : '复制失败，请长按手动全选复制');
        if (ok) close();
    });
};

// 导入预设
function importStatusBarPreset(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
        try {
            const imported = JSON.parse(event.target.result);
            // 兼容单个对象和批量数组
            const presetsToAdd = Array.isArray(imported) ? imported : [imported];
            // 简单校验结构（数组则逐项校验）
            if (presetsToAdd.length && presetsToAdd.every(p => p.name && p.regexPattern !== undefined)) {
                
                if (!db.statusBarPresets) db.statusBarPresets = [];

                let addedCount = 0;
                presetsToAdd.forEach(p => {
                    // 生成新ID避免冲突
                    p.id = Date.now().toString() + Math.random().toString(36).substr(2, 5);
                    db.statusBarPresets.push(p);
                    addedCount++;
                });

                await saveData();
                renderStatusBarManager();
                showToast(`成功导入 ${addedCount} 个预设`);
            } else {
                showToast('无效的预设文件');
            }
        } catch (error) {
            console.error(error);
            showToast('解析失败');
        }
    };
    reader.readAsText(file);
    e.target.value = ''; // 重置 input
}

// 保存预设
async function saveStatusBarPreset() {
    const id = document.getElementById('sb-preset-id').value;
    const name = document.getElementById('sb-preset-name').value.trim();
    const promptSuffix = document.getElementById('sb-preset-prompt').value;
    const regexPattern = document.getElementById('sb-preset-regex').value;
    const replacePattern = document.getElementById('sb-preset-html').value;

    if (!name) {
        showToast('请输入预设名称');
        return;
    }

    // 校验正则有效性
    try {
        new RegExp(regexPattern);
    } catch (e) {
        showToast('正则表达式无效，请检查');
        return;
    }

    if (!db.statusBarPresets) db.statusBarPresets = [];

    if (id) {
        // 编辑现有（保留原有的分类归属）
        const index = db.statusBarPresets.findIndex(p => p.id === id);
        if (index !== -1) {
            const prev = db.statusBarPresets[index];
            db.statusBarPresets[index] = { ...prev, id, name, promptSuffix, regexPattern, replacePattern };
        }
    } else {
        // 新增
        const newPreset = {
            id: Date.now().toString(),
            name,
            promptSuffix,
            regexPattern,
            replacePattern,
            categoryId: ''
        };
        db.statusBarPresets.push(newPreset);
    }

    await saveData();
    showToast('预设已保存');
    openStatusBarManager(true); // 返回列表页并保留当前筛选/搜索状态
}

// 删除预设
window.deleteStatusBarPreset = async function(presetId, event) {
    event.stopPropagation(); // 阻止冒泡触发编辑
    if (confirm('确定要删除这个预设吗？')) {
        db.statusBarPresets = db.statusBarPresets.filter(p => p.id !== presetId);
        await saveData();
        renderStatusBarManager();
        showToast('预设已删除');
    }
};

// 填充设置页面的下拉框 (供 settings.js 调用)；selectedId = 该角色当前用的预设，进来就回显名字
function populateStatusBarPresetSelect(selectedId) {
    const select = document.getElementById('setting-status-preset-select');
    if (!select) return;

    select.innerHTML = '<option value="">选择</option>';
    const presets = db.statusBarPresets || [];

    presets.forEach(preset => {
        const option = document.createElement('option');
        option.value = preset.id;
        option.textContent = preset.name;
        select.appendChild(option);
    });

    if (selectedId && presets.some(p => p.id === selectedId)) {
        select.value = selectedId;
    }

    // 绑定选择事件
    select.onchange = function() {
        const presetId = this.value;
        if (!presetId) return;

        const preset = db.statusBarPresets.find(p => p.id === presetId);
        if (preset) {
            document.getElementById('setting-status-prompt-suffix').value = preset.promptSuffix;
            document.getElementById('setting-status-regex').value = preset.regexPattern;
            document.getElementById('setting-status-replace').value = preset.replacePattern;
            showToast('已填充预设内容');
        }
    };

    // 绑定快速保存按钮事件
    const quickSaveBtn = document.getElementById('quick-save-status-preset-btn');
    if (quickSaveBtn) {
        quickSaveBtn.onclick = saveStatusBarPresetFromSettings;
    }
}

// 从设置界面快速保存预设
async function saveStatusBarPresetFromSettings() {
    const promptSuffix = document.getElementById('setting-status-prompt-suffix').value;
    const regexPattern = document.getElementById('setting-status-regex').value;
    const replacePattern = document.getElementById('setting-status-replace').value;

    if (!regexPattern && !replacePattern) {
        showToast('请先填写状态栏配置');
        return;
    }

    const name = prompt('请输入预设名称（同名将覆盖）：');
    if (!name) return;

    if (!db.statusBarPresets) db.statusBarPresets = [];

    const existingIndex = db.statusBarPresets.findIndex(p => p.name === name);
    const prevPreset = existingIndex !== -1 ? db.statusBarPresets[existingIndex] : null;
    
    const newPreset = {
        id: prevPreset ? prevPreset.id : Date.now().toString(),
        name,
        promptSuffix,
        regexPattern,
        replacePattern,
        categoryId: (prevPreset && prevPreset.categoryId) ? prevPreset.categoryId : ''
    };

    if (existingIndex !== -1) {
        db.statusBarPresets[existingIndex] = newPreset;
    } else {
        db.statusBarPresets.push(newPreset);
    }

    await saveData();
    showToast('预设已保存');
    populateStatusBarPresetSelect(); // 刷新下拉列表
    
    // 选中刚才保存的预设
    const select = document.getElementById('setting-status-preset-select');
    if (select) select.value = newPreset.id;
}

// 导出全局函数供 HTML 调用
window.openStatusBarEditor = openStatusBarEditor;
window.deleteStatusBarPreset = deleteStatusBarPreset;
