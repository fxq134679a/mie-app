// --- 世界书功能 (js/modules/worldbook.js) ---

let wbViewMode = 'grid'; // 'grid' 或 'list'
let wbPathStack = [{ id: null, name: '世界书' }];
let wbEntryViewMode = false; // 世界书条目页的「查看模式」：默认点条目进编辑页，开了查看才把内容摊成卡片
let wbSearchQuery = ''; // 世界书搜索关键字（按名字过滤当前层级）
// 书架排序：'default' 按手动顺序（wbOrder），'recent' 按最近更新时间倒序
let wbSortMode = 'default';
let wbBookTab = 'entries';       // 书内页签：'entries' 词条 / 'settings' 设定
let wbBookTabFolderId = null;    // 这个页签状态属于哪本书，换书就拨回「词条」
// 书架筛选：'all' 全部 / 'global' 只看全局书 / 'char' 按角色分组
let wbShelfFilter = 'all';
let wbShelfMenuOpen = false;      // 顶部筛选下拉菜单是否展开
let wbAllExpanded = false;        // 书内多选时「全部展开」：条目行直接摊开全文
let wbVisibleSelectableIds = [];  // 当前列表里能勾选的项（「全选 / 全不选」按它来）
let wbOnlyOwnersDraft = [];       // 编辑条目时「仅限角色 / 群」草稿（格式 'char:id' / 'group:id'）

function restoreWbShelfFilter() {
    let saved = '';
    try { saved = localStorage.getItem('mie_wb_shelf_filter') || ''; } catch (e) {}
    wbShelfFilter = (saved === 'global' || saved === 'char') ? saved : 'all';
}

function wbSyncShelfFilterUI() {
    const bar = document.getElementById('wb-shelf-filters');
    const currentFolder = wbPathStack[wbPathStack.length - 1];
    const atRoot = currentFolder && currentFolder.id === null;
    const inCatPage = atRoot && wbViewMode === 'cat' && !!wbCurrentCategoryId;
    // 只有书架首页（非搜索、非分类详情、非书内）才有这个筛选行
    const show = atRoot && !inCatPage && !wbSearchQuery.trim();
    if (!show) wbShelfMenuOpen = false;
    const labels = { all: '全部', global: '全局', char: '角色' };
    if (bar) {
        bar.style.display = show ? 'flex' : 'none';
        const drop = document.getElementById('wb-shelf-dropdown');
        const trigger = document.getElementById('wb-shelf-trigger');
        const triggerLabel = document.getElementById('wb-shelf-trigger-label');
        const menu = document.getElementById('wb-shelf-menu');
        const open = show && wbShelfMenuOpen;
        if (drop) drop.classList.toggle('open', open);
        if (trigger) trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (triggerLabel) triggerLabel.textContent = labels[wbShelfFilter] || '全部';
        if (menu) menu.style.display = open ? 'flex' : 'none';
        bar.querySelectorAll('.wb-shelf-chip').forEach(btn => {
            const active = btn.dataset.wbflt === wbShelfFilter;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
    }
}

function restoreWbSortMode() {
    let saved = '';
    try { saved = localStorage.getItem('mie_wb_sort_mode') || ''; } catch (e) {}
    wbSortMode = saved === 'recent' ? 'recent' : 'default';
}

function applyWbSort(list) {
    if (!Array.isArray(list) || list.length < 2) return list;
    if (wbSortMode !== 'recent') return wbSortByOrder(list);
    const base = new Map();
    list.forEach((w, i) => { if (w) base.set(w, i); });
    return list.slice().sort((a, b) => {
        const at = (a && a.updatedAt) || 0;
        const bt = (b && b.updatedAt) || 0;
        if (at !== bt) return bt - at;
        return (base.get(a) || 0) - (base.get(b) || 0);
    });
}

/** 查看模式：眼睛图标换成划掉的眼睛，按钮本身保持液态玻璃，避免整块变黑 */
function syncWbEntryModeIcon() {
    const btn = document.getElementById('wb-entry-viewmode-btn');
    if (!btn) return;
    const eye = document.getElementById('wb-viewmode-eye-icon');
    const off = document.getElementById('wb-viewmode-off-icon');
    if (eye) eye.style.display = wbEntryViewMode ? 'none' : 'block';
    if (off) off.style.display = wbEntryViewMode ? 'block' : 'none';
    btn.classList.toggle('active', wbEntryViewMode);
    btn.title = wbEntryViewMode ? '退出查看' : '查看条目';
}

function setWbEntryViewMode(on) {
    wbEntryViewMode = !!on;
    syncWbEntryModeIcon();
    if (!wbEntryViewMode) closeWorldBookEntryCard();
}

/** 排列方式：按钮显示当前排列的图标（沿用原来的语义），点击循环 网格 → 列表 → 分类 */
function syncWbViewIcons() {
    ['grid', 'list', 'cat'].forEach(name => {
        const icon = document.getElementById(`wb-${name}-icon`);
        if (icon) icon.style.display = name === wbViewMode ? 'block' : 'none';
    });
}

function restoreWbViewMode() {
    let saved = '';
    try { saved = localStorage.getItem('mie_wb_view_mode') || ''; } catch (e) {}
    if (saved !== 'grid' && saved !== 'list' && saved !== 'cat') saved = 'grid';
    wbViewMode = saved;
    syncWbViewIcons();
}

function enterWorldBookMultiSelectMode(initialId) {
    if (isWorldBookMultiSelectMode) return;
    isWorldBookMultiSelectMode = true;
    wbAllExpanded = false;

    document.getElementById('wb-fab').style.display = 'none';
    document.getElementById('world-book-view-toggle-btn').style.display = 'none';
    document.getElementById('cancel-wb-multi-select-btn').style.display = 'inline-block';
    document.getElementById('world-book-screen').classList.add('wb-multi-select');
    document.getElementById('world-book-multi-select-bar').style.display = 'flex';
    document.querySelector('#world-book-screen .content').style.paddingBottom = '96px';

    selectedWorldBookIds.clear();
    if (initialId) {
        selectedWorldBookIds.add(initialId);
    }

    updateWorldBookSelectCount();
    renderWorldBookList(); 
}

function exitWorldBookMultiSelectMode() {
    isWorldBookMultiSelectMode = false;
    wbAllExpanded = false;

    document.getElementById('wb-fab').style.display = '';
    document.getElementById('world-book-view-toggle-btn').style.display = 'inline-block';
    document.getElementById('cancel-wb-multi-select-btn').style.display = 'none';
    document.getElementById('world-book-screen').classList.remove('wb-multi-select');
    document.getElementById('world-book-multi-select-bar').style.display = 'none';
    document.querySelector('#world-book-screen .content').style.paddingBottom = '0';

    selectedWorldBookIds.clear();
    renderWorldBookList();
}

function toggleWorldBookSelection(bookId) {
    if (selectedWorldBookIds.has(bookId)) {
        selectedWorldBookIds.delete(bookId);
    } else {
        selectedWorldBookIds.add(bookId);
    }
    updateWorldBookSelectCount();
    renderWorldBookList();
}

function updateWorldBookSelectCount() {
    const count = selectedWorldBookIds.size;
    const countEl = document.getElementById('world-book-select-count');
    if (countEl) countEl.textContent = `已选择 ${count} 项`;
    const delBtn = document.getElementById('delete-selected-world-books-btn');
    if (delBtn) delBtn.disabled = count === 0;
    
    const moveBtn = document.getElementById('move-selected-world-books-btn');
    if (moveBtn) {
        moveBtn.disabled = count === 0;
    }
    const copyBtn = document.getElementById('copy-selected-world-books-btn');
    if (copyBtn) {
        copyBtn.disabled = count === 0;
    }
    const upBtn = document.getElementById('move-up-world-book-btn');
    if (upBtn) {
        upBtn.disabled = count !== 1;
    }
    // 「全选 / 全不选」按钮文字跟着当前层是否全选上走
    const selAllBtn = document.getElementById('wb-select-all-btn');
    if (selAllBtn) {
        const ids = wbVisibleSelectableIds || [];
        const allOn = ids.length > 0 && ids.every(id => selectedWorldBookIds.has(id));
        selAllBtn.textContent = allOn ? '全不选' : '全选';
        selAllBtn.classList.toggle('is-on', allOn);
    }
    const expBtn = document.getElementById('wb-expand-all-btn');
    if (expBtn) expBtn.textContent = wbAllExpanded ? '全部收起' : '全部展开';
}

/** 多选底栏「全选 / 全不选」：只作用于当前屏幕看得见的这一层 */
function wbToggleSelectAllVisible() {
    const ids = (wbVisibleSelectableIds || []).filter(id => db.worldBooks.some(wb => wb && wb.id === id));
    if (!ids.length) {
        showToast('这一层没有可选的项');
        return;
    }
    const allOn = ids.every(id => selectedWorldBookIds.has(id));
    if (allOn) ids.forEach(id => selectedWorldBookIds.delete(id));
    else ids.forEach(id => selectedWorldBookIds.add(id));
    updateWorldBookSelectCount();
    renderWorldBookList();
    if (typeof triggerHapticFeedback === 'function') { try { triggerHapticFeedback('success'); } catch (e) {} }
}

/** 多选底栏「全部展开 / 全部收起」：书内条目行直接摊开全文 */
function wbToggleExpandAllEntries() {
    wbAllExpanded = !wbAllExpanded;
    renderWorldBookList();
}

/** 往前移一格：和同一层、同一类型里前一本换位置（用 wbOrder 记顺序，刷新也不会丢） */
async function moveSelectedWorldBookUp() {
    if (selectedWorldBookIds.size !== 1) {
        showToast('一次只能移一本');
        return;
    }
    const id = [...selectedWorldBookIds][0];
    const item = db.worldBooks.find(w => w.id === id);
    if (!item) return;
    const isSibling = w => w.parentId === item.parentId && w.type === item.type;
    const shown = wbSortByOrder(db.worldBooks.filter(isSibling));
    const at = shown.indexOf(item);
    if (at <= 0) {
        showToast('已经在最前面了');
        return;
    }
    // 先把这一层的当前显示顺序固化下来，再和前一格对调
    shown.forEach((w, k) => { w.wbOrder = k; });
    const prev = shown[at - 1];
    item.wbOrder = at - 1;
    prev.wbOrder = at;
    await saveData();
    renderWorldBookList();
    if (typeof triggerHapticFeedback === 'function') { try { triggerHapticFeedback('success'); } catch (e) {} }
}

// 获取文件夹及其所有子文件夹中的条目ID
function getFolderEntryIds(folderId) {
    const ids = [];
    const collect = (parentId) => {
        db.worldBooks.forEach(item => {
            if (item.parentId === parentId) {
                if (item.type === 'entry') ids.push(item.id);
                else if (item.type === 'folder') collect(item.id);
            }
        });
    };
    collect(folderId);
    return ids;
}

// 检查某个条目的祖先文件夹中是否有全局文件夹
function hasGlobalAncestor(entryId) {
    const entry = db.worldBooks.find(wb => wb.id === entryId);
    if (!entry || !entry.parentId) return null;
    let pid = entry.parentId;
    while (pid) {
        const folder = db.worldBooks.find(wb => wb.id === pid);
        if (folder && folder.global) return folder;
        if (folder) pid = folder.parentId;
        else break;
    }
    return null;
}

// 判断条目是否被关闭（关闭的条目不参与全局绑定、不会被注入提示词）
function wbEntryIsOff(item) {
    return !item || item.enabled === false || item.disable === true;
}

// 将全局文件夹的条目绑定到所有角色和群组（已关闭的条目跳过）
async function bindGlobalFolderToAll(folderId) {
    const entryIds = getFolderEntryIds(folderId).filter(id => !wbEntryIsOff(db.worldBooks.find(wb => wb.id === id)));
    if (entryIds.length === 0) return;
    db.characters.forEach(char => {
        if (!char.worldBookIds) char.worldBookIds = [];
        entryIds.forEach(id => {
            if (!char.worldBookIds.includes(id)) char.worldBookIds.push(id);
        });
    });
    db.groups.forEach(group => {
        if (!group.worldBookIds) group.worldBookIds = [];
        entryIds.forEach(id => {
            if (!group.worldBookIds.includes(id)) group.worldBookIds.push(id);
        });
    });
}

// 从所有角色和群组中解绑全局文件夹的条目
async function unbindGlobalFolderFromAll(folderId) {
    const entryIds = getFolderEntryIds(folderId);
    if (entryIds.length === 0) return;
    const idSet = new Set(entryIds);
    db.characters.forEach(char => {
        if (char.worldBookIds) {
            char.worldBookIds = char.worldBookIds.filter(id => !idSet.has(id));
        }
    });
    db.groups.forEach(group => {
        if (group.worldBookIds) {
            group.worldBookIds = group.worldBookIds.filter(id => !idSet.has(id));
        }
    });
}

// 同步单个全局条目的绑定：条目被关闭 → 从所有角色/群组解绑；重新开启 → 绑回所有角色/群组
async function syncGlobalEntryBinding(entryId) {
    const entry = db.worldBooks.find(wb => wb.id === entryId);
    if (!entry || !hasGlobalAncestor(entryId)) return;
    if (wbEntryIsOff(entry)) {
        const idSet = new Set([entryId]);
        db.characters.forEach(char => {
            if (char.worldBookIds) char.worldBookIds = char.worldBookIds.filter(i => !idSet.has(i));
        });
        db.groups.forEach(group => {
            if (group.worldBookIds) group.worldBookIds = group.worldBookIds.filter(i => !idSet.has(i));
        });
    } else {
        db.characters.forEach(char => {
            if (!char.worldBookIds) char.worldBookIds = [];
            if (!char.worldBookIds.includes(entryId)) char.worldBookIds.push(entryId);
        });
        db.groups.forEach(group => {
            if (!group.worldBookIds) group.worldBookIds = [];
            if (!group.worldBookIds.includes(entryId)) group.worldBookIds.push(entryId);
        });
    }
}

/**
 * 液态玻璃风格的确认弹窗（替代 confirm，部分 WebView 会吞掉原生 confirm 导致"点了没反应"）
 * @returns {Promise<boolean>} 确定返回 true，取消返回 false
 */
function wbAskConfirm(title, message, okText) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'wb-prompt-overlay';
        overlay.innerHTML = `
            <div class="wb-prompt-card">
                <div class="wb-prompt-title"></div>
                <div class="wb-prompt-msg"></div>
                <div class="wb-prompt-actions">
                    <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                    <button type="button" class="wb-prompt-btn wb-prompt-ok">${wbEscape(okText || '确定')}</button>
                </div>
            </div>
        `;
        overlay.querySelector('.wb-prompt-title').textContent = title || '确认';
        overlay.querySelector('.wb-prompt-msg').textContent = message || '';
        document.body.appendChild(overlay);

        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            overlay.remove();
            resolve(value);
        };
        overlay.querySelector('.wb-prompt-cancel').addEventListener('click', () => finish(false));
        overlay.querySelector('.wb-prompt-ok').addEventListener('click', () => finish(true));
        overlay.addEventListener('click', e => {
            if (e.target === overlay) finish(false);
        });
    });
}

/**
 * 一列选项的单选弹窗（书级设置用：适用模式 / 优先级 等）
 * @param {string} title 标题
 * @param {Array<{value:string,label:string}>} options 选项
 * @param {string} current 当前值
 * @returns {Promise<string|null>} 选中值，取消返回 null
 */
function wbAskChoice(title, options, current) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'wb-prompt-overlay';
        overlay.innerHTML = `
            <div class="wb-prompt-card">
                <div class="wb-prompt-title"></div>
                <div class="wb-choice-list"></div>
                <div class="wb-prompt-actions">
                    <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                </div>
            </div>
        `;
        overlay.querySelector('.wb-prompt-title').textContent = title || '选择';
        const list = overlay.querySelector('.wb-choice-list');
        (options || []).forEach(opt => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'wb-choice-item' + (opt.value === current ? ' is-on' : '');
            btn.dataset.value = opt.value;
            btn.textContent = opt.label;
            list.appendChild(btn);
        });
        document.body.appendChild(overlay);

        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            overlay.remove();
            resolve(value);
        };
        list.addEventListener('click', e => {
            const btn = e.target.closest('.wb-choice-item');
            if (!btn) return;
            finish(btn.dataset.value);
        });
        overlay.querySelector('.wb-prompt-cancel').addEventListener('click', () => finish(null));
        overlay.addEventListener('click', e => {
            if (e.target === overlay) finish(null);
        });
    });
}

// 空世界书自动删除：递归清掉没有任何条目/子世界书的空文件夹
function purgeEmptyWorldBooks() {
    let removed = 0;
    let changed = true;
    while (changed) {
        changed = false;
        for (let i = db.worldBooks.length - 1; i >= 0; i--) {
            const item = db.worldBooks[i];
            const hasChildren = db.worldBooks.some(wb => wb.parentId === item.id);
            if (item.type === 'folder' && !hasChildren) {
                db.worldBooks.splice(i, 1);
                removed++;
                changed = true;
            }
        }
    }
    if (removed > 0) {
        // 清理路径栈中已不存在的文件夹
        wbPathStack = wbPathStack.filter(p => p.id === null || db.worldBooks.some(wb => wb.id === p.id));
        if (wbPathStack.length === 0) wbPathStack = [{ id: null, name: '世界书' }];
    }
    return removed;
}

async function deleteSelectedWorldBooks() {
    const count = selectedWorldBookIds.size;
    if (count === 0) return;

    const ok = await wbAskConfirm('删除确认', `确定要删除这 ${count} 个项目吗？此操作不可恢复。`, '删除');
    if (ok) {
        const idsToDelete = Array.from(selectedWorldBookIds);
        
        // 递归删除文件夹及其内容
        const allIdsToDelete = new Set();
        const findChildren = (parentId) => {
            db.worldBooks.forEach(item => {
                if (item.parentId === parentId) {
                    allIdsToDelete.add(item.id);
                    if (item.type === 'folder') findChildren(item.id);
                }
            });
        };
        
        idsToDelete.forEach(id => {
            allIdsToDelete.add(id);
            const item = db.worldBooks.find(wb => wb.id === id);
            if (item && item.type === 'folder') findChildren(id);
        });

        const finalIds = Array.from(allIdsToDelete);
        await dexieDB.worldBooks.bulkDelete(finalIds);
        db.worldBooks = db.worldBooks.filter(book => !allIdsToDelete.has(book.id));
        
        db.characters.forEach(char => {
            if (char.worldBookIds) {
                char.worldBookIds = char.worldBookIds.filter(id => !allIdsToDelete.has(id));
            }
        });
        db.groups.forEach(group => {
            if (group.worldBookIds) {
                group.worldBookIds = group.worldBookIds.filter(id => !allIdsToDelete.has(id));
            }
        });

        await saveData();
        const purged = purgeEmptyWorldBooks();
        if (purged > 0) await saveData();
        showToast(`已成功删除 ${finalIds.length} 个项目`);
        exitWorldBookMultiSelectMode();
        renderWorldBookList();
    }
}

async function migrateWorldBookPositions() {
    let migrated = false;
    db.worldBooks.forEach(item => {
        if (item.type === 'entry' && (item.position === 'middle' || item.position === 'center')) {
            item.position = 'before';
            item.depth = 300;
            migrated = true;
        }
    });
    if (migrated) {
        await saveData();
        console.log('Worldbook positions migrated: middle -> before (depth 300)');
    }
}

// V2 模型迁移：旧四位置（破限/前/后/聊天规范）+ depth 排序 → 酒馆式字段。
// 只补字段不删数据：旧条目全部保留，无关键词的条目转为常驻（保持原来"每轮必注入"的行为）。
async function migrateWorldBookModelV2() {
    let migrated = 0;
    db.worldBooks.forEach(item => {
        if (!item || item._wbV2) return;
        if (item.type === 'folder') {
            if (item.recursion === undefined) item.recursion = false;
            if (item.maxRecursionSteps === undefined) item.maxRecursionSteps = 3;
            item._wbV2 = true;
            return;
        }
        if (item.type !== 'entry') return;
        if (item.position === 'limit_break') {
            item.entryType = 'jailbreak';
        } else if (!item.entryType) {
            item.entryType = 'normal';
        }
        // 旧 depth 是排序权重（越小越靠前）→ 新 order（越大越靠前）
        if (item.order === undefined) {
            const oldDepth = (typeof wbToNum === 'function') ? wbToNum(item.depth, 100) : (parseInt(item.depth, 10) || 100);
            item.order = Math.max(1, Math.min(999, 200 - oldDepth));
        }
        item.position = 0;
        item.depth = 4;
        if (item.role === undefined) item.role = 0;
        // 旧模型没有关键词：无关键词的条目转常驻，保持旧的常驻注入行为
        if (!item.keys && !item.keysSecondary) {
            item.constant = true;
        }
        item.keys = item.keys || '';
        item.keysSecondary = item.keysSecondary || '';
        if (item.selectiveLogic === undefined) item.selectiveLogic = 0;
        if (!item.priority) item.priority = 'medium';
        if (!item.chatScope) item.chatScope = 'all';
        if (item.scanDepth === undefined) item.scanDepth = '';
        if (item.caseSensitive === undefined) item.caseSensitive = false;
        if (item.matchWholeWords === undefined) item.matchWholeWords = true;
        if (item.useProbability === undefined) item.useProbability = false;
        if (item.probability === undefined) item.probability = 100;
        if (item.group === undefined) item.group = '';
        if (item.groupWeight === undefined) item.groupWeight = 100;
        if (item.groupOverride === undefined) item.groupOverride = false;
        if (item.sticky === undefined) item.sticky = 0;
        if (item.cooldown === undefined) item.cooldown = 0;
        if (item.delay === undefined) item.delay = 0;
        if (item.excludeRecursion === undefined) item.excludeRecursion = false;
        if (item.preventRecursion === undefined) item.preventRecursion = false;
        if (item.delayUntilRecursion === undefined) item.delayUntilRecursion = false;
        if (item.disable === undefined) item.disable = false;
        item._wbV2 = true;
        migrated++;
    });
    if (migrated > 0) {
        await saveData();
        console.log(`[世界书] V2 模型迁移完成：${migrated} 个条目/文件夹`);
    }
}

// V3 模型迁移：只补新字段，不动任何已有数据。
// 新增：条目类型（wbType）、更新时间（updatedAt）；优先级新增 'fixed' 档（旧值原样保留）。
async function migrateWorldBookModelV3() {
    let migrated = 0;
    db.worldBooks.forEach(item => {
        if (!item || item._wbV3) return;
        if (item.type === 'entry') {
            if (!item.wbType) item.wbType = (item.entryType === 'jailbreak') ? 'jailbreak' : 'normal';
        }
        // 老数据没有更新时间：给 0，不参与「最近更新」排序，不会被顶到前面
        if (typeof item.updatedAt !== 'number') item.updatedAt = 0;
        item._wbV3 = true;
        migrated++;
    });
    if (migrated > 0) {
        await saveData();
        console.log(`[世界书] V3 模型迁移完成：${migrated} 个条目/文件夹（仅补字段）`);
    }
}
function wbTriState(val) {
    if (val === 'on' || val === 'off') return val;
    return '';
}

function wbApplyTriState(item, field, tri) {
    if (tri === 'on') item[field] = true;
    else if (tri === 'off') item[field] = false;
}

function wbBatchApply(patch, folderPatch, targetIds) {
    let count = 0;
    db.worldBooks.forEach(item => {
        if (item.type !== 'entry') return;
        if (targetIds && !targetIds.includes(item.id)) return;
        Object.keys(patch).forEach(k => { item[k] = patch[k]; });
        count++;
    });
    if (folderPatch && folderPatch.id) {
        const folder = db.worldBooks.find(wb => wb.id === folderPatch.id);
        if (folder) {
            if (folderPatch.recursion !== undefined) folder.recursion = folderPatch.recursion;
            if (folderPatch.maxRecursionSteps !== undefined) folder.maxRecursionSteps = folderPatch.maxRecursionSteps;
        }
    }
    return count;
}

// 整本酒馆进阶：批量弹窗
function openWorldBookBatchModal() {
    const modal = document.getElementById('wb-batch-adv-modal');
    if (!modal) return;
    // 重置为"全部不修改"
    ['wb-batch-priority', 'wb-batch-position', 'wb-batch-role', 'wb-batch-constant', 'wb-batch-prob-toggle',
     'wb-batch-case', 'wb-batch-whole-words', 'wb-batch-group-override', 'wb-batch-exclude-recursion',
     'wb-batch-prevent-recursion', 'wb-batch-delay-until-recursion', 'wb-batch-enabled',
     'wb-batch-channel', 'wb-batch-chat-scope', 'wb-batch-folder-recursion'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    ['wb-batch-keys', 'wb-batch-group'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    ['wb-batch-depth', 'wb-batch-order', 'wb-batch-scan-depth', 'wb-batch-probability', 'wb-batch-group-weight',
     'wb-batch-sticky', 'wb-batch-cooldown', 'wb-batch-delay', 'wb-batch-max-recursion'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const targetInfo = document.getElementById('wb-batch-target-info');
    if (targetInfo) {
        const selectedIds = Array.from(selectedWorldBookIds).filter(id => {
            const item = db.worldBooks.find(wb => wb.id === id);
            return item && item.type === 'entry';
        });
        targetInfo.textContent = selectedIds.length > 0
            ? `应用到已选 ${selectedIds.length} 个条目`
            : '应用到整本所有条目';
    }
    modal.classList.add('visible');
}

function closeWorldBookBatchModal() {
    const modal = document.getElementById('wb-batch-adv-modal');
    if (modal) modal.classList.remove('visible');
}

async function applyWorldBookBatch() {
    const modal = document.getElementById('wb-batch-adv-modal');
    if (!modal) return;
    const val = id => {
        const el = document.getElementById(id);
        return el ? el.value : '';
    };
    const numOrUndef = id => {
        const v = val(id);
        if (v === '' || v === null) return undefined;
        const n = parseInt(v, 10);
        return Number.isFinite(n) ? n : undefined;
    };

    const patch = {};
    const priority = val('wb-batch-priority');
    if (priority === 'fixed' || priority === 'high' || priority === 'medium' || priority === 'low') patch.priority = priority;
    const position = val('wb-batch-position');
    if (position === '0' || position === '4') patch.position = parseInt(position, 10);
    const channel = val('wb-batch-channel');
    if (channel === 'all' || channel === 'online' || channel === 'offline') patch.channel = channel;
    const chatScope = val('wb-batch-chat-scope');
    if (chatScope === 'all' || chatScope === 'private' || chatScope === 'group') patch.chatScope = chatScope;
    const role = val('wb-batch-role');
    if (role === '0' || role === '1' || role === '2') patch.role = parseInt(role, 10);
    const depth = numOrUndef('wb-batch-depth');
    if (depth !== undefined) patch.depth = Math.max(0, depth);
    const order = numOrUndef('wb-batch-order');
    if (order !== undefined) patch.order = order;
    const scanDepthRaw = val('wb-batch-scan-depth');
    if (scanDepthRaw !== '') {
        const n = parseInt(scanDepthRaw, 10);
        patch.scanDepth = Number.isFinite(n) && n >= 1 ? n : '';
    }
    const constant = wbTriState(val('wb-batch-constant'));
    if (constant !== '') patch.constant = constant === 'on';
    const probToggle = wbTriState(val('wb-batch-prob-toggle'));
    if (probToggle !== '') patch.useProbability = probToggle === 'on';
    const probability = numOrUndef('wb-batch-probability');
    if (probability !== undefined) patch.probability = Math.min(100, Math.max(0, probability));
    const keys = val('wb-batch-keys');
    if (keys.trim() !== '') patch.keys = keys.trim();
    const caseTri = wbTriState(val('wb-batch-case'));
    if (caseTri !== '') patch.caseSensitive = caseTri === 'on';
    const wholeTri = wbTriState(val('wb-batch-whole-words'));
    if (wholeTri !== '') patch.matchWholeWords = wholeTri === 'on';
    const group = val('wb-batch-group');
    if (group.trim() !== '') patch.group = group.trim();
    const groupWeight = numOrUndef('wb-batch-group-weight');
    if (groupWeight !== undefined) patch.groupWeight = Math.max(1, groupWeight);
    const groupOverride = wbTriState(val('wb-batch-group-override'));
    if (groupOverride !== '') patch.groupOverride = groupOverride === 'on';
    const sticky = numOrUndef('wb-batch-sticky');
    if (sticky !== undefined) patch.sticky = Math.max(0, sticky);
    const cooldown = numOrUndef('wb-batch-cooldown');
    if (cooldown !== undefined) patch.cooldown = Math.max(0, cooldown);
    const delay = numOrUndef('wb-batch-delay');
    if (delay !== undefined) patch.delay = Math.max(0, delay);
    const excludeRec = wbTriState(val('wb-batch-exclude-recursion'));
    if (excludeRec !== '') patch.excludeRecursion = excludeRec === 'on';
    const preventRec = wbTriState(val('wb-batch-prevent-recursion'));
    if (preventRec !== '') patch.preventRecursion = preventRec === 'on';
    const delayUntilRec = wbTriState(val('wb-batch-delay-until-recursion'));
    if (delayUntilRec !== '') patch.delayUntilRecursion = delayUntilRec === 'on';
    const enabledTri = wbTriState(val('wb-batch-enabled'));
    if (enabledTri !== '') patch.disable = enabledTri !== 'on';

    // 书级（递归）只对当前所在世界书生效
    let folderPatch = null;
    const currentFolder = wbPathStack[wbPathStack.length - 1];
    if (currentFolder && currentFolder.id) {
        const folderRec = wbTriState(val('wb-batch-folder-recursion'));
        const maxRec = numOrUndef('wb-batch-max-recursion');
        if (folderRec !== '' || maxRec !== undefined) {
            folderPatch = { id: currentFolder.id };
            if (folderRec !== '') folderPatch.recursion = folderRec === 'on';
            if (maxRec !== undefined) folderPatch.maxRecursionSteps = Math.min(10, Math.max(1, maxRec));
        }
    }

    // 多选模式下只改已选条目，否则改整本
    const selectedIds = Array.from(selectedWorldBookIds).filter(id => {
        const item = db.worldBooks.find(wb => wb.id === id);
        return item && item.type === 'entry';
    });
    const targetIds = selectedIds.length > 0 ? selectedIds : null;

    const hasEntryPatch = Object.keys(patch).length > 0;
    if (!hasEntryPatch && !folderPatch) {
        showToast('没有要修改的设置');
        return;
    }
    const count = wbBatchApply(patch, folderPatch, targetIds);
    // 批量改了启用状态：全局条目同步解绑/绑回
    if (patch.disable !== undefined) {
        for (const item of db.worldBooks) {
            if (item && item.type === 'entry' && hasGlobalAncestor(item.id)) {
                await syncGlobalEntryBinding(item.id);
            }
        }
    }
    closeWorldBookBatchModal();
    renderWorldBookList();
    showToast(`已应用设置到 ${count} 个条目`);
    try {
        await saveData();
    } catch (err) {
        console.error('世界书批量设置持久化失败:', err);
    }
}


async function migrateWorldBookCategories() {
    // 结构归一化：条目只能活在世界书（文件夹）里。
    // 兼容旧版 category 迁移 + 备份导入产生的"游离条目"（无 parentId 或归属失效、缺 type 字段），
    // 自动按 category / bookName / book 分组成一本一本的世界书，无法分组时统一归入「导入的世界书」。
    if (!Array.isArray(db.worldBooks)) db.worldBooks = [];

    const folderIds = new Set(db.worldBooks.filter(wb => wb && wb.type === 'folder' && wb.id).map(wb => wb.id));
    const orphans = db.worldBooks.filter(item => {
        if (!item || item.id === undefined || item.id === null) return false;
        if (item.type === 'folder') return false;                       // 文件夹本身不会游离
        // 条目：没有归属，或归属指向不存在的文件夹 → 游离条目
        return !item.parentId || !folderIds.has(item.parentId);
    });
    if (orphans.length === 0) return;

    // 分组键：category > bookName > book > lorebookName > 兜底
    const groups = new Map();
    orphans.forEach(item => {
        const key = item.category || item.bookName || item.book || item.lorebookName || '导入的世界书';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    });

    let createdBooks = 0;
    for (const [bookName, items] of groups) {
        // 查找是否已存在同名根级世界书
        let folder = db.worldBooks.find(wb => wb.type === 'folder' && wb.name === bookName && !wb.parentId);
        if (!folder) {
            folder = {
                id: `wb_f_migrated_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
                parentId: null,
                type: 'folder',
                name: bookName
            };
            db.worldBooks.push(folder);
            createdBooks++;
        }
        // 条目挂入世界书，并补齐缺失的 type 字段（选择器/渲染都依赖 type === 'entry'）
        items.forEach(item => {
            item.parentId = folder.id;
            if (item.type !== 'entry') item.type = 'entry';
        });
    }

    await saveData();
    console.log(`[世界书] 结构归一化完成：${orphans.length} 个游离条目 → ${groups.size} 本世界书（新建 ${createdBooks} 本）`);
    showToast(`检测到 ${orphans.length} 个游离条目，已自动整理为 ${groups.size} 本世界书`);
}

// ============================================================
// 世界书分类（第三种展示方式：网格 → 列表 → 分类）
// 分类列表存在 db.wbCategories；一本世界书通过 worldBooks[i].wbCategoryId 归属分类。
// 「全局」为内置分类（不可删除，全局世界书固定归属，不可移动）；「未分类」是虚拟兜底分类。
// ============================================================
const WB_CAT_GLOBAL_ID = 'wbcat_global';
const WB_CAT_UNCATEGORIZED_ID = 'wbcat_uncategorized';
let wbCurrentCategoryId = null; // 非 null = 正在查看某个分类下的世界书列表

function getWbCategories() {
    if (!Array.isArray(db.wbCategories)) db.wbCategories = [];
    return db.wbCategories;
}

async function ensureWorldBookCategories() {
    const cats = getWbCategories();
    if (!cats.some(c => c && c.id === WB_CAT_GLOBAL_ID)) {
        cats.unshift({ id: WB_CAT_GLOBAL_ID, name: '全局', builtin: true });
    }
    // 清理脏数据：删除已不存在的分类引用（分类被删后自动回到未分类）
    const validIds = new Set(cats.map(c => c && c.id));
    let dirty = false;
    (db.worldBooks || []).forEach(item => {
        if (!item || item.type !== 'folder') return;
        if (item.global && item.wbCategoryId !== WB_CAT_GLOBAL_ID) {
            item.wbCategoryId = WB_CAT_GLOBAL_ID;
            dirty = true;
        } else if (!item.global && item.wbCategoryId && !validIds.has(item.wbCategoryId)) {
            item.wbCategoryId = null;
            dirty = true;
        }
    });
    if (dirty) await saveData();
}

function wbRootFolders() {
    return (db.worldBooks || []).filter(item => item && item.type === 'folder' && !item.parentId);
}

/**
 * 按用户排好的顺序（wbOrder）排序。
 * 库里是按主键存的，刷新后数组顺序会回到主键序，所以显示顺序得靠 wbOrder 记。
 * 一条都没有 wbOrder 的老数据原样返回，行为不变。
 */
function wbSortByOrder(list) {
    if (!Array.isArray(list) || list.length < 2) return list;
    if (!list.some(w => w && typeof w.wbOrder === 'number')) return list;
    const base = new Map();
    list.forEach((w, i) => { if (w) base.set(w, i); });
    return list.slice().sort((a, b) => {
        const ao = (a && typeof a.wbOrder === 'number') ? a.wbOrder : 1e9;
        const bo = (b && typeof b.wbOrder === 'number') ? b.wbOrder : 1e9;
        if (ao !== bo) return ao - bo;
        return (base.get(a) || 0) - (base.get(b) || 0);
    });
}

/** 条目被改过：给它的父文件夹（含更上层）都刷一下更新时间，书架按最近更新排序才准 */
function wbTouchBookChain(parentId) {
    let pid = parentId;
    let guard = 0;
    const now = Date.now();
    while (pid && guard++ < 30) {
        const folder = db.worldBooks.find(w => w && w.id === pid);
        if (!folder) break;
        folder.updatedAt = now;
        pid = folder.parentId;
    }
}

/** 递归取一本书下面的全部条目（含多层文件夹） */
function wbCollectEntriesDeep(folderId) {
    const out = [];
    const walk = (pid) => {
        db.worldBooks.filter(w => w && w.parentId === pid).forEach(child => {
            if (child.type === 'entry') out.push(child);
            else if (child.type === 'folder') walk(child.id);
        });
    };
    walk(folderId);
    return out;
}

/** 组装「当前这本书」的导出数据：酒馆 world info 通用字段 + _mie 扩展（全部 MIE 条目/书籍设置） */
function wbBuildBookExportData(folder) {
    const entries = wbCollectEntriesDeep(folder.id);
    const data = { name: folder.name || '世界书', entries: {} };
    const wbTypeOk = ['normal', 'html', 'jailbreak', 'world', 'relation', 'storyline', 'location', 'imagegen'];
    entries.forEach((it, i) => {
        const wbType = wbTypeOk.indexOf(it.wbType) >= 0 ? it.wbType : ((it.entryType === 'jailbreak') ? 'jailbreak' : 'normal');
        data.entries[String(i)] = {
            uid: i,
            comment: it.name || '',
            key: (typeof wbSplitKeys === 'function' ? wbSplitKeys(it.keys) : String(it.keys || '').split(/[,，、\n]/).filter(Boolean)),
            keysecondary: (typeof wbSplitKeys === 'function' ? wbSplitKeys(it.keysSecondary) : String(it.keysSecondary || '').split(/[,，、\n]/).filter(Boolean)),
            content: it.content || '',
            constant: !!it.constant,
            selective: !!it.selective,
            selectiveLogic: it.selectiveLogic || 0,
            order: it.order == null ? 100 : it.order,
            position: it.position || 0,
            depth: it.depth == null ? 4 : it.depth,
            role: it.role || 0,
            disable: it.enabled === false || it.disable === true,
            useProbability: !!it.useProbability,
            probability: it.probability == null ? 100 : it.probability,
            group: it.group || '',
            groupWeight: it.groupWeight == null ? 100 : it.groupWeight,
            groupOverride: !!it.groupOverride,
            sticky: it.sticky || 0,
            cooldown: it.cooldown || 0,
            delay: it.delay || 0,
            excludeRecursion: !!it.excludeRecursion,
            preventRecursion: !!it.preventRecursion,
            delayUntilRecursion: !!it.delayUntilRecursion,
            scanDepth: (it.scanDepth === '' || it.scanDepth == null) ? null : it.scanDepth,
            caseSensitive: !!it.caseSensitive,
            matchWholeWords: it.matchWholeWords !== false,
            priority: it.priority || 'medium',
            wbType: wbType,
            /* 以下为 MIE 专属设置（酒馆会忽略这些多出来的字段，导回 MIE 时原样恢复） */
            entryType: (wbType === 'jailbreak' || it.entryType === 'jailbreak') ? 'jailbreak' : 'normal',
            channel: (it.channel === 'online' || it.channel === 'offline') ? it.channel : 'all',
            chatScope: (it.chatScope === 'private' || it.chatScope === 'group') ? it.chatScope : 'all',
            onlyOwners: Array.isArray(it.onlyOwners) ? it.onlyOwners.map(String).filter(Boolean) : [],
            category: it.category || '',
            enabled: !(it.enabled === false || it.disable === true),
            /* 原始关键词字符串：保留用户写的分隔符（中/英文逗号、顿号），导回 MIE 时原样恢复 */
            keysRaw: it.keys || '',
            keysSecondaryRaw: it.keysSecondary || ''
        };
    });
    /* 书级设置：只给 MIE 自己导回用 */
    data._mie = {
        format: 'mie-worldbook',
        version: (typeof appVersion !== 'undefined' ? appVersion : ''),
        exportedAt: new Date().toISOString(),
        book: {
            name: folder.name || '世界书',
            cover: folder.cover || '',
            note: folder.note || '',
            enabled: folder.enabled !== false,
            global: folder.global === true,
            channel: (folder.channel === 'online' || folder.channel === 'offline') ? folder.channel : 'all',
            priority: (folder.priority === 'fixed' || folder.priority === 'high' || folder.priority === 'low' || folder.priority === 'medium') ? folder.priority : '',
            recursion: folder.recursion === true,
            maxRecursionSteps: (folder.maxRecursionSteps === undefined || folder.maxRecursionSteps === null) ? 3 : folder.maxRecursionSteps
        }
    };
    return data;
}

/** 导出一本书（含子条目）为酒馆 world info 格式 JSON，导回我们或酒馆都能读 */
function wbExportCurrentBook() {
    const current = wbPathStack[wbPathStack.length - 1] || {};
    if (!current.id) { showToast('先进到一本世界书里再导出'); return; }
    const folder = db.worldBooks.find(w => w && w.id === current.id);
    if (!folder) { showToast('这本世界书不存在了'); return; }
    const entries = wbCollectEntriesDeep(folder.id);
    if (!entries.length) { showToast('这本世界书还没有条目'); return; }
    const data = wbBuildBookExportData(folder);
    const json = JSON.stringify(data, null, 2);
    const fileName = (folder.name || '世界书').replace(/[\\/:*?"<>|]/g, '_') + '.json';
    try {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(`已导出 ${entries.length} 个条目`);
    } catch (err) {
        console.error('世界书导出失败:', err);
        showToast('导出失败，请重试');
    }
}

function wbCategoryIdOf(book) {
    if (!book) return WB_CAT_UNCATEGORIZED_ID;
    if (book.global) return WB_CAT_GLOBAL_ID;
    const id = book.wbCategoryId;
    return (id && getWbCategories().some(c => c.id === id)) ? id : WB_CAT_UNCATEGORIZED_ID;
}

/** 展示用分类卡片：全局 → 自定义（按存储顺序）→ 未分类 */
function wbCategoryCards() {
    const cats = getWbCategories().filter(c => c && c.id);
    const rootBooks = wbSortByOrder(wbRootFolders());
    const cards = [];
    const globalCat = cats.find(c => c.id === WB_CAT_GLOBAL_ID) || { id: WB_CAT_GLOBAL_ID, name: '全局', builtin: true };
    cards.push({
        id: WB_CAT_GLOBAL_ID,
        name: globalCat.name || '全局',
        builtin: true,
        books: rootBooks.filter(b => b.global === true)
    });
    cats.filter(c => c.id !== WB_CAT_GLOBAL_ID).forEach(c => {
        cards.push({
            id: c.id,
            name: c.name,
            builtin: false,
            books: rootBooks.filter(b => !b.global && b.wbCategoryId === c.id)
        });
    });
    const listed = new Set(cards.reduce((all, c) => all.concat(c.books.map(b => b.id)), []));
    cards.push({
        id: WB_CAT_UNCATEGORIZED_ID,
        name: '未分类',
        builtin: false,
        virtual: true,
        books: rootBooks.filter(b => !listed.has(b.id))
    });
    return cards;
}

async function createWbCategory(name) {
    const cats = getWbCategories();
    const id = `wbcat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    // 新建的分类排在「未分类」之前，即追加到自定义分类末尾
    cats.push({ id, name, builtin: false });
    await saveData();
    return id;
}

async function renameWbCategory(id, name) {
    const cats = getWbCategories();
    const cat = cats.find(c => c.id === id);
    if (!cat) return false;
    const trimmed = String(name || '').trim();
    if (!trimmed) return false;
    // 改成已有的分类名 = 合并：这个分类下的书全搬到那一类，本分类消失
    const sameName = cats.find(c => c.id !== id && c.name === trimmed);
    if (sameName) {
        (db.worldBooks || []).forEach(item => {
            if (item && item.wbCategoryId === id) item.wbCategoryId = sameName.id;
        });
        const idx = cats.indexOf(cat);
        if (idx >= 0) cats.splice(idx, 1);
        await saveData();
        if (typeof wbCurrentCategoryId !== 'undefined' && wbCurrentCategoryId === id) wbCurrentCategoryId = sameName.id;
        showToast(`已合并到「${trimmed}」`);
        return true;
    }
    cat.name = trimmed;
    await saveData();
    return true;
}

/** 删除分类：其中的世界书不会被删除，只是回到未分类 */
async function deleteWbCategory(id) {
    const cats = getWbCategories();
    const idx = cats.findIndex(c => c.id === id);
    if (idx === -1) return false;
    if (cats[idx].builtin || cats[idx].id === WB_CAT_GLOBAL_ID) return false;
    cats.splice(idx, 1);
    (db.worldBooks || []).forEach(item => {
        if (item && item.wbCategoryId === id) item.wbCategoryId = null;
    });
    await saveData();
    return true;
}

async function reorderWbCategories(orderedIds) {
    const cats = getWbCategories();
    const byId = new Map(cats.map(c => [c.id, c]));
    const next = [];
    orderedIds.forEach(id => {
        const cat = byId.get(id);
        if (cat) {
            next.push(cat);
            byId.delete(id);
        }
    });
    byId.forEach(cat => next.push(cat));
    // 内置「全局」始终置顶
    next.sort((a, b) => (b.id === WB_CAT_GLOBAL_ID ? 1 : 0) - (a.id === WB_CAT_GLOBAL_ID ? 1 : 0));
    db.wbCategories = next;
    await saveData();
}

/** 把世界书归入分类（id 为未分类时清空归属）；全局世界书不可移动 */
async function assignWbCategory(bookId, categoryId) {
    const book = (db.worldBooks || []).find(b => b && b.id === bookId && b.type === 'folder' && !b.parentId);
    if (!book) return false;
    if (book.global) {
        showToast('全局世界书不能移动分类');
        return false;
    }
    book.wbCategoryId = (categoryId && categoryId !== WB_CAT_UNCATEGORIZED_ID) ? categoryId : null;
    await saveData();
    return true;
}

function wbCategoryNameOf(id) {
    if (id === WB_CAT_UNCATEGORIZED_ID) return '未分类';
    const cat = getWbCategories().find(c => c.id === id);
    return cat ? (cat.name || '未命名分类') : '世界书';
}

/** 分类首页：一排最多 3 个正方形卡片，每卡展示该分类下最多 4 本世界书的封面 */
function renderWbCategoryCards(container) {
    wbCategoryCards().forEach(cat => {
        const card = document.createElement('div');
        card.className = 'wb-cat-card';
        card.dataset.catId = cat.id;

        const covers = cat.books.slice(0, 4).map((book, i) => `
            <div class="wb-cat-cover wb-cover wb-cover-${i % 6}${book.cover ? ' has-custom-cover' : ''}">
                <div class="wb-cover-image"></div>
            </div>`).join('');

        card.innerHTML = `
            <div class="wb-cat-covers">${covers || '<span class="wb-cat-covers-empty">暂无<br>世界书</span>'}</div>
            <div class="wb-cat-foot">
                <span class="wb-cat-name">${wbEscape(cat.name)}</span>
                <span class="wb-cat-count">${cat.books.length} 本</span>
            </div>
        `;
        card.querySelectorAll('.wb-cover-image').forEach((el, i) => {
            const book = cat.books[i];
            if (el && book && book.cover) el.style.backgroundImage = `url("${book.cover}")`;
        });
        container.appendChild(card);
    });
}

/** 分类详情页里的一本世界书（列表行） */
function buildWbCatBookRow(item, idx) {
    const row = document.createElement('div');
    row.className = 'wb-item-card wb-cat-book-row';
    row.dataset.id = item.id;
    if (isWorldBookMultiSelectMode) {
        row.classList.add('is-selecting');
        if (selectedWorldBookIds.has(item.id)) row.classList.add('selected');
    }
    const entryCount = getFolderEntryIds(item.id).length;
    row.innerHTML = `
        <div class="wb-cat-book-cover wb-cover wb-cover-${idx % 6}${item.cover ? ' has-custom-cover' : ''}">
            <div class="wb-cover-image"></div>
        </div>
        <div class="wb-cat-book-info">
            <div class="wb-cat-book-name">${wbEscape(item.name)}${item.global ? '<span class="wb-global-badge">全局</span>' : ''}</div>
            <div class="wb-cat-book-meta">${entryCount} 个条目</div>
        </div>
        <span class="wb-cat-book-arrow">›</span>
    `;
    const coverEl = row.querySelector('.wb-cover-image');
    if (coverEl && item.cover) coverEl.style.backgroundImage = `url("${item.cover}")`;
    return row;
}

/**
 * 通用分类弹窗（液态玻璃）：列表 + 可选的每行操作按钮 + 底部按钮组
 * rows() 每次渲染重新取数，便于点击后就地刷新
 */
function wbOpenCatSheet({ title, hint, rows, emptyText, onRow, onAct, doneText, extraActions, multi, onMulti, multiText }) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'wb-prompt-overlay';
        overlay.innerHTML = `
            <div class="wb-prompt-card wb-move-card wb-cat-sheet">
                <div class="wb-prompt-title">${wbEscape(title)}</div>
                ${hint ? `<div class="wb-cat-sheet-hint">${wbEscape(hint)}</div>` : ''}
                <div class="wb-cat-sheet-list wb-move-list"></div>
                <div class="wb-prompt-actions"></div>
            </div>`;
        document.body.appendChild(overlay);

        const listBox = overlay.querySelector('.wb-cat-sheet-list');
        const actionsBox = overlay.querySelector('.wb-prompt-actions');
        const picked = new Set();   // 多选模式：勾了哪些书
        const render = () => {
            const list = rows();
            listBox.innerHTML = list.length
                ? list.map(row => `
                    <div class="wb-cat-sheet-row${multi && picked.has(row.id) ? ' is-picked' : ''}" data-id="${wbEscape(row.id)}">
                        <span class="wb-cat-sheet-main">${wbEscape(row.main)}</span>
                        ${row.sub ? `<span class="wb-cat-sheet-sub">${wbEscape(row.sub)}</span>` : ''}
                        ${onAct ? `<button type="button" class="wb-cat-sheet-act" data-act="1">移到…</button>` : ''}
                        ${multi ? `<span class="wb-cat-sheet-tick">✓</span>` : ''}
                    </div>`).join('')
                : `<div class="wb-cat-sheet-empty">${wbEscape(emptyText || '暂无内容')}</div>`;
        };
        const renderActions = () => {
            actionsBox.innerHTML = '';
            // 多选模式：底部主按钮显示「移入 (n)」
            if (multi && onMulti) {
                const bulk = document.createElement('button');
                bulk.type = 'button';
                bulk.className = 'wb-prompt-btn wb-prompt-ok';
                bulk.textContent = (multiText || '移入') + ' (' + picked.size + ')';
                bulk.disabled = picked.size === 0;
                bulk.addEventListener('click', async e => {
                    e.stopPropagation();
                    if (!picked.size) return;
                    await onMulti(Array.from(picked));
                    if (!overlay.isConnected) return;
                    picked.clear();
                    render();
                    renderActions();
                });
                actionsBox.appendChild(bulk);
            }
            (extraActions || []).forEach(act => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'wb-prompt-btn' + (act.danger ? ' is-danger' : '');
                btn.textContent = act.label;
                btn.addEventListener('click', async e => {
                    e.stopPropagation();
                    await act.onClick();
                    if (!overlay.isConnected) return;
                    render();
                });
                actionsBox.appendChild(btn);
            });
            const done = document.createElement('button');
            done.type = 'button';
            done.className = 'wb-prompt-btn wb-prompt-cancel';
            done.textContent = doneText || '完成';
            done.addEventListener('click', () => finish(null));
            actionsBox.appendChild(done);
        };
        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            overlay.remove();
            resolve(value);
        };
        render();
        renderActions();

        listBox.addEventListener('click', e => {
            const rowEl = e.target.closest('.wb-cat-sheet-row');
            if (!rowEl) return;
            const id = rowEl.dataset.id;
            if (e.target.closest('.wb-cat-sheet-act')) {
                if (onAct) Promise.resolve(onAct(id)).then(nextId => { if (nextId) render(); });
                return;
            }
            if (multi) {
                // 只改这一行的样子，不整块重渲染：列表不会跳、滚动位置不丢
                const wasPicked = picked.has(id);
                if (wasPicked) picked.delete(id); else picked.add(id);
                rowEl.classList.toggle('is-picked', !wasPicked);
                renderActions();
                return;
            }
            if (onRow) Promise.resolve(onRow(id)).then(value => { if (value !== undefined) finish(value); else render(); });
        });
        overlay.addEventListener('click', e => {
            if (e.target === overlay) finish(null);
        });
    });
}

/** 选择分类（「未分类」也算一个去处，内置「全局」不能移入所以不列出） */
function wbAskCategoryPick(currentId) {
    return new Promise(resolve => {
        const cats = wbCategoryCards().filter(c => c.id !== WB_CAT_GLOBAL_ID && c.id !== currentId);
        const overlay = document.createElement('div');
        overlay.className = 'wb-prompt-overlay';
        overlay.innerHTML = `
            <div class="wb-prompt-card wb-move-card">
                <div class="wb-prompt-title">归入分类</div>
                <div class="wb-move-list">${cats.map(c => `
                    <button type="button" class="wb-move-item" data-id="${wbEscape(c.id)}">${wbEscape(c.name)}<span class="wb-move-item-count">${c.books.length} 本</span></button>
                `).join('')}</div>
                <div class="wb-prompt-actions">
                    <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            overlay.remove();
            resolve(value);
        };
        overlay.querySelectorAll('.wb-move-item').forEach(btn => {
            btn.addEventListener('click', () => finish(btn.dataset.id));
        });
        overlay.querySelector('.wb-prompt-cancel').addEventListener('click', () => finish(null));
        overlay.addEventListener('click', e => { if (e.target === overlay) finish(null); });
    });
}

/** 管理分类：新建 / 重命名 / 拖动排序 / 删除（内置「全局」不可改） */
async function wbOpenCategoryManager() {
    await new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'wb-prompt-overlay';
        overlay.innerHTML = `
            <div class="wb-prompt-card wb-move-card wb-cat-sheet">
                <div class="wb-prompt-title">管理分类</div>
                <div class="wb-cat-sheet-hint">按住 ≡ 上下拖动排序；删除分类只会把世界书放回未分类</div>
                <div class="wb-cat-sheet-list wb-move-list"></div>
                <div class="wb-prompt-actions">
                    <button type="button" class="wb-prompt-btn wb-cat-mgr-new">新建分类</button>
                    <button type="button" class="wb-prompt-btn wb-prompt-cancel wb-cat-mgr-done">完成</button>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        const listBox = overlay.querySelector('.wb-cat-sheet-list');

        const render = () => {
            const cards = wbCategoryCards().filter(c => !c.virtual);
            listBox.innerHTML = cards.map(c => `
                <div class="wb-cat-mgr-row${c.builtin ? ' is-builtin' : ''}" data-cat-id="${wbEscape(c.id)}">
                    <span class="wb-cat-mgr-handle">${c.builtin ? '•' : '≡'}</span>
                    <span class="wb-cat-mgr-name">${wbEscape(c.name)}${c.builtin ? '<span class="wb-cat-mgr-tag">内置</span>' : ''}</span>
                    <span class="wb-cat-mgr-count">${c.books.length} 本</span>
                    ${c.builtin ? '' : '<button type="button" class="wb-cat-mgr-act" data-act="rename">重命名</button>'}
                    ${c.builtin ? '' : '<button type="button" class="wb-cat-mgr-act is-danger" data-act="del">删除</button>'}
                </div>`).join('');
            bindDrag();
        };

        // 触摸/鼠标拖动排序：拖动行只位移，抬手时按指针位置算出落点
        let drag = null;
        const onMove = e => {
            if (!drag) return;
            drag.moved = true;
            const dy = (e.touches ? e.touches[0].clientY : e.clientY) - drag.startY;
            drag.row.style.transform = `translateY(${dy}px)`;
            const y = (e.touches ? e.touches[0].clientY : e.clientY);
            drag.index = drag.rects.filter(r => r.center < y).length;
            drag.rects.forEach((r, i) => {
                r.el.classList.toggle('is-drop-before', i === drag.index);
                r.el.classList.toggle('is-drop-after', i === drag.rects.length - 1 && i === drag.index - 1);
            });
        };
        const stopDrag = async () => {
            if (!drag) return;
            const { row, id, index, ids, moved } = drag;
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', stopDrag);
            document.removeEventListener('touchmove', onMove);
            document.removeEventListener('touchend', stopDrag);
            drag.rects.forEach(r => r.el.classList.remove('is-drop-before', 'is-drop-after'));
            row.style.transform = '';
            drag = null;
            if (!moved) return;
            const others = ids.filter(x => x !== id);
            others.splice(index, 0, id);
            await reorderWbCategories(others);
            render();
            renderWorldBookList();
        };
        const bindDrag = () => {
            const rows = [...listBox.querySelectorAll('.wb-cat-mgr-row:not(.is-builtin)')];
            rows.forEach(row => {
                const handle = row.querySelector('.wb-cat-mgr-handle');
                const start = e => {
                    e.preventDefault();
                    const allRows = [...listBox.querySelectorAll('.wb-cat-mgr-row')];
                    drag = {
                        row,
                        moved: false,
                        id: row.dataset.catId,
                        ids: allRows.map(r => r.dataset.catId),
                        startY: (e.touches ? e.touches[0].clientY : e.clientY),
                        index: 0,
                        rects: allRows.filter(r => r !== row).map(r => {
                            const rect = r.getBoundingClientRect();
                            return { el: r, center: rect.top + rect.height / 2 };
                        })
                    };
                    row.classList.add('is-dragging');
                    document.addEventListener('pointermove', onMove);
                    document.addEventListener('pointerup', stopDrag);
                    document.addEventListener('touchmove', onMove, { passive: true });
                    document.addEventListener('touchend', stopDrag);
                };
                handle.addEventListener('pointerdown', start);
                handle.addEventListener('touchstart', start, { passive: false });
            });
        };

        render();

        listBox.addEventListener('click', async e => {
            const rowEl = e.target.closest('.wb-cat-mgr-row');
            const act = e.target.closest('.wb-cat-mgr-act');
            if (!rowEl || !act) return;
            e.stopPropagation();
            const id = rowEl.dataset.catId;
            if (act.dataset.act === 'rename') {
                const name = await wbAskName('重命名分类', '请输入分类名称', wbCategoryNameOf(id));
                if (name && name.trim()) {
                    await renameWbCategory(id, name.trim());
                    render();
                    renderWorldBookList();
                }
            } else if (act.dataset.act === 'del') {
                const ok = await wbAskConfirm('删除分类', `删除「${wbCategoryNameOf(id)}」后，其中的世界书会回到未分类。`, '删除');
                if (ok) {
                    await deleteWbCategory(id);
                    if (wbCurrentCategoryId === id) wbCurrentCategoryId = null;
                    render();
                    renderWorldBookList();
                }
            }
        });

        overlay.querySelector('.wb-cat-mgr-new').addEventListener('click', async e => {
            e.stopPropagation();
            const name = await wbAskName('新建分类', '请输入分类名称');
            if (name && name.trim()) {
                await createWbCategory(name.trim());
                render();
                renderWorldBookList();
            }
        });
        const close = () => {
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', stopDrag);
            overlay.remove();
            resolve();
        };
        overlay.querySelector('.wb-cat-mgr-done').addEventListener('click', close);
        overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    });
}

/** 分类页「移入世界书」：把其他分类的世界书归到当前分类 */
function wbOpenMoveIntoCategory(catId) {
    const target = catId === WB_CAT_UNCATEGORIZED_ID ? null : catId;
    return wbOpenCatSheet({
        title: '移入' + wbCategoryNameOf(catId),
        hint: '点一本书勾上，可多选，最后按底部「移入」',
        emptyText: '没有其他世界书可以移入',
        rows: () => wbRootFolders()
            .filter(b => !b.global && (b.wbCategoryId || null) !== target)
            .map(b => ({ id: b.id, main: b.name, sub: wbCategoryNameOf(wbCategoryIdOf(b)) })),
        multi: true,
        multiText: '移入',
        onMulti: async ids => {
            let moved = 0;
            for (const bookId of ids) {
                const ok = await assignWbCategory(bookId, catId);
                if (ok) moved++;
            }
            showToast(moved ? `已移入 ${moved} 本` : '没有可移入的世界书');
            renderWorldBookList();
        },
        doneText: '完成'
    });
}

/** 分类页「编辑分类」：改名单、删除，或把某本书移到别的分类 */
function wbOpenCategoryEditor(catId) {
    return wbOpenCatSheet({
        title: '编辑' + wbCategoryNameOf(catId),
        hint: '点「移到…」把世界书归到其他分类',
        emptyText: '这个分类下还没有世界书',
        rows: () => {
            const card = wbCategoryCards().find(c => c.id === catId);
            return (card ? card.books : []).map(b => ({ id: b.id, main: b.name, sub: getFolderEntryIds(b.id).length + ' 个条目' }));
        },
        onAct: async bookId => {
            const picked = await wbAskCategoryPick(catId);
            if (!picked) return false;
            const ok = await assignWbCategory(bookId, picked);
            if (ok) {
                showToast('已移到' + wbCategoryNameOf(picked));
                renderWorldBookList();
            }
            return true;
        },
        extraActions: [
            {
                label: '重命名',
                onClick: async () => {
                    const name = await wbAskName('重命名分类', '请输入分类名称', wbCategoryNameOf(catId));
                    if (name && name.trim()) {
                        await renameWbCategory(catId, name.trim());
                        renderWorldBookList();
                    }
                }
            },
            {
                label: '删除分类',
                danger: true,
                onClick: async () => {
                    const ok = await wbAskConfirm('删除分类', `删除「${wbCategoryNameOf(catId)}」后，其中的世界书会回到未分类。`, '删除');
                    if (ok) {
                        await deleteWbCategory(catId);
                        wbCurrentCategoryId = null;
                        renderWorldBookList();
                        document.querySelectorAll('.wb-cat-sheet').forEach(el => el.closest('.wb-prompt-overlay')?.remove());
                    }
                }
            }
        ],
        doneText: '完成'
    });
}

/**
 * 弹出目标世界书选择弹窗
 * @param {Array<{id:string,name:string}>} folders 候选世界书列表
 * @returns {Promise<string|null>} 选中的世界书 id，取消返回 null
 */
function wbAskMoveTarget(folders, title) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'wb-prompt-overlay';
        const listHtml = folders.map(f => `
            <button type="button" class="wb-move-item" data-id="${wbEscape(f.id)}">${wbEscape(f.name)}</button>
        `).join('');
        overlay.innerHTML = `
            <div class="wb-prompt-card wb-move-card">
                <div class="wb-prompt-title">${wbEscape(title || '移动到')}</div>
                <div class="wb-move-list">${listHtml}</div>
                <div class="wb-prompt-actions">
                    <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            overlay.remove();
            resolve(value);
        };
        overlay.querySelectorAll('.wb-move-item').forEach(btn => {
            btn.addEventListener('click', () => finish(btn.dataset.id));
        });
        overlay.querySelector('.wb-prompt-cancel').addEventListener('click', () => finish(null));
        overlay.addEventListener('click', e => {
            if (e.target === overlay) finish(null);
        });
    });
}

async function moveSelectedWorldBooksToTarget() {
    const count = selectedWorldBookIds.size;
    if (count === 0) return;

    // 循环引用检查：文件夹不能移动到它自身或其子文件夹中（直接从候选列表里排除）
    const isDescendant = (parentId, targetId) => {
        if (!parentId) return false;
        if (parentId === targetId) return true;
        const parent = db.worldBooks.find(wb => wb.id === parentId);
        if (parent && parent.parentId) {
            return isDescendant(parent.parentId, targetId);
        }
        return false;
    };

    const selectedFolders = db.worldBooks.filter(wb => selectedWorldBookIds.has(wb.id) && wb.type === 'folder');
    // 候选目标：所有世界书（文件夹），排除已选中的文件夹自身及其子孙
    const candidates = db.worldBooks.filter(wb => {
        if (wb.type !== 'folder') return false;
        return !selectedFolders.some(sf => sf.id === wb.id || isDescendant(wb.id, sf.id));
    });
    if (candidates.length === 0) {
        showToast('没有可选择的目标世界书');
        return;
    }

    const targetId = await wbAskMoveTarget(candidates);
    if (!targetId) return;
    const target = db.worldBooks.find(wb => wb.id === targetId);
    if (!target) return;

    // 执行移动
    const idsToMove = Array.from(selectedWorldBookIds);
    idsToMove.forEach(id => {
        const item = db.worldBooks.find(wb => wb.id === id);
        if (item) {
            item.parentId = targetId;
        }
    });

    await saveData();
    const purged = purgeEmptyWorldBooks();
    if (purged > 0) {
        await saveData();
        if (purged === 1) showToast(`已移动 ${count} 个项目，1 本空世界书已自动删除`);
        else showToast(`已移动 ${count} 个项目，${purged} 本空世界书已自动删除`);
    } else {
        showToast(`已成功移动 ${count} 个项目`);
    }
    exitWorldBookMultiSelectMode();
    renderWorldBookList();
}

/** 纯复制逻辑：把 ids 指向的条目/子书复制到 targetId 那本书的最后面，返回复制出来的对象（不存盘、不提示） */
function wbCopyItemsToFolder(ids, targetId) {
    const target = db.worldBooks.find(wb => wb && wb.id === targetId && wb.type === 'folder');
    if (!target) return [];
    const selectedSet = new Set(ids || []);
    const hasSelectedAncestor = item => {
        let pid = item.parentId;
        let guard = 0;
        while (pid && guard++ < 30) {
            if (selectedSet.has(pid)) return true;
            const parent = db.worldBooks.find(wb => wb && wb.id === pid);
            pid = parent ? parent.parentId : null;
        }
        return false;
    };

    const stamp = Date.now();
    let seq = 0;
    let maxOrder = -1;
    db.worldBooks.forEach(wb => {
        if (wb && wb.parentId === targetId && Number.isFinite(wb.wbOrder) && wb.wbOrder > maxOrder) maxOrder = wb.wbOrder;
    });
    const nextOrder = () => maxOrder + 1 + (seq++);

    const copies = [];
    const cloneItem = (src, parentId) => {
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = (src.type === 'folder' ? 'wb_f_' : 'wb_') + stamp + '_' + (seq + '_' + Math.random().toString(36).slice(2, 6));
        copy.parentId = parentId;
        copy.wbOrder = nextOrder();
        copy.updatedAt = Date.now();
        // 复制出来的子书不自动带「全局」，分类也不跟着搬（免得一复制就绑到所有角色）
        delete copy.global;
        delete copy.wbCategoryId;
        db.worldBooks.push(copy);
        copies.push(copy);
        if (src.type === 'folder') {
            db.worldBooks.filter(w => w && w.parentId === src.id).forEach(child => cloneItem(child, copy.id));
        }
    };

    Array.from(selectedSet).forEach(id => {
        const item = db.worldBooks.find(wb => wb && wb.id === id);
        if (!item || hasSelectedAncestor(item)) return;
        cloneItem(item, targetId);
    });

    // 放进全局世界书里的副本：跟新建条目一样，自动绑到所有角色和群组（停用的跳过）
    const targetIsGlobal = target.global === true || !!hasGlobalAncestor(targetId);
    if (targetIsGlobal) {
        copies.filter(c => c.type === 'entry').forEach(c => {
            if (wbEntryIsOff(c)) return;
            db.characters.forEach(char => {
                if (!char.worldBookIds) char.worldBookIds = [];
                if (!char.worldBookIds.includes(c.id)) char.worldBookIds.push(c.id);
            });
            db.groups.forEach(group => {
                if (!group.worldBookIds) group.worldBookIds = [];
                if (!group.worldBookIds.includes(c.id)) group.worldBookIds.push(c.id);
            });
        });
    }
    return copies;
}

/** 把选中的条目 / 子书复制一份，加到目标世界书的最后面；本来的不动（单条也能用：多选里只勾一条） */
async function copySelectedWorldBooksToTarget() {
    const count = selectedWorldBookIds.size;
    if (count === 0) return;
    const candidates = db.worldBooks.filter(wb => wb && wb.type === 'folder');
    if (candidates.length === 0) {
        showToast('还没有可以放进去的世界书');
        return;
    }
    const targetId = await wbAskMoveTarget(candidates, '复制到（点一本要放到它最后面的世界书）');
    if (!targetId) return;
    const target = db.worldBooks.find(wb => wb && wb.id === targetId && wb.type === 'folder');
    if (!target) {
        showToast('找不到目标世界书');
        return;
    }

    const copies = wbCopyItemsToFolder(Array.from(selectedWorldBookIds), targetId);
    if (!copies.length) {
        showToast('没有可复制的项目');
        return;
    }

    if (typeof wbTouchBookChain === 'function') wbTouchBookChain(targetId);
    await saveData();
    const entryCount = copies.filter(c => c.type === 'entry').length;
    const folderCount = copies.filter(c => c.type === 'folder').length;
    showToast(`已复制 ${entryCount} 个条目${folderCount ? `（含 ${folderCount} 本子书）` : ''}到「${target.name || '未命名世界书'}」`);
    exitWorldBookMultiSelectMode();
    renderWorldBookList();
}

/** 转义 HTML，条目内容/名称直接拼进 DOM 前使用 */
function wbEscape(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * 液态玻璃风格的输入弹窗（替代 prompt）
 * @param {string} title 标题
 * @param {string} placeholder 输入框占位
 * @param {string} defaultValue 默认值
 * @returns {Promise<string|null>} 确认返回输入的文本，取消返回 null
 */
function wbAskName(title, placeholder, defaultValue) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'wb-prompt-overlay';
        overlay.innerHTML = `
            <div class="wb-prompt-card">
                <div class="wb-prompt-title"></div>
                <input class="wb-prompt-input" type="text">
                <div class="wb-prompt-actions">
                    <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                    <button type="button" class="wb-prompt-btn wb-prompt-ok">确定</button>
                </div>
            </div>
        `;
        overlay.querySelector('.wb-prompt-title').textContent = title || '请输入';
        const input = overlay.querySelector('.wb-prompt-input');
        input.placeholder = placeholder || '';
        input.value = defaultValue || '';
        document.body.appendChild(overlay);

        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            overlay.remove();
            resolve(value);
        };
        const submit = () => {
            const v = input.value.trim();
            finish(v ? v : null);
        };

        overlay.querySelector('.wb-prompt-cancel').addEventListener('click', () => finish(null));
        overlay.querySelector('.wb-prompt-ok').addEventListener('click', submit);
        overlay.addEventListener('click', e => {
            if (e.target === overlay) finish(null);
        });
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                submit();
            } else if (e.key === 'Escape') {
                finish(null);
            }
        });

        setTimeout(() => {
            input.focus();
            input.select();
        }, 60);
    });
}

/* ============================================================
   文本 / 文档导入解析（TXT / Markdown / Word .docx / .doc / RTF）
   对齐糯叽叽：这些格式都可以导入为世界书条目，解析成纯文本
   ============================================================ */
function wbCleanImportedText(text) {
    return String(text == null ? '' : text)
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .replace(/\u00a0/g, ' ')
        .split('\n')
        .map(line => line.replace(/[ \t]+$/g, ''))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function wbDecodeImportBytes(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
    if (!bytes.length) return '';
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
        try { return new TextDecoder('utf-16le').decode(bytes); } catch (e) { /* 继续走默认 */ }
    }
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
        try { return new TextDecoder('utf-16be').decode(bytes); } catch (e) { /* 继续走默认 */ }
    }
    let text = new TextDecoder('utf-8').decode(bytes);
    const bad = (text.match(/\uFFFD/g) || []).length;
    if (bad > Math.max(8, text.length * 0.01)) {
        for (const enc of ['gb18030', 'gbk', 'big5']) {
            try {
                const t = new TextDecoder(enc).decode(bytes);
                const b = (t.match(/\uFFFD/g) || []).length;
                if (b < bad) { text = t; break; }
            } catch (e) { /* 浏览器不支持该编码就跳过 */ }
        }
    }
    return text;
}

function wbDecodeXmlEntities(text) {
    return String(text || '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/&#x([0-9a-fA-F]+);/g, (m, hex) => {
            const n = parseInt(hex, 16);
            return Number.isFinite(n) && n >= 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : '';
        })
        .replace(/&#(\d+);/g, (m, dec) => {
            const n = parseInt(dec, 10);
            return Number.isFinite(n) && n >= 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : '';
        })
        .replace(/&amp;/g, '&');
}

function wbHtmlImportToText(html) {
    let s = String(html || '');
    s = s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/<\?[\s\S]*?\?>/g, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<![^>]*>/g, '');
    s = s.replace(/<\/(p|div|h[1-6]|li|tr|blockquote|text:p|w:p)\s*>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n');
    if (typeof DOMParser !== 'undefined') {
        try {
            const doc = new DOMParser().parseFromString(s, 'text/html');
            if (doc && doc.body) s = doc.body.textContent || '';
        } catch (e) {
            s = s.replace(/<\/?[a-zA-Z][\w:.-]*(?:\s[^<>]*)?\/?>/g, '');
        }
    } else {
        s = s.replace(/<\/?[a-zA-Z][\w:.-]*(?:\s[^<>]*)?\/?>/g, '');
    }
    return wbCleanImportedText(s);
}

function wbWordXmlToText(xml) {
    const source = String(xml || '');
    const paras = [];
    const pRe = /<w:p(?=[\s>])[^>]*>([\s\S]*?)<\/w:p>/g;
    let m;
    while ((m = pRe.exec(source))) {
        const inner = m[1]
            .replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, '')
            .replace(/<w:delText[\s\S]*?<\/w:delText>/g, '');
        let line = '';
        const runRe = /<w:t(?=[\s>])[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/?>|<w:br\b[^>]*\/?>/g;
        let r;
        while ((r = runRe.exec(inner))) {
            if (r[1] !== undefined) line += wbDecodeXmlEntities(r[1]);
            else if (r[0].startsWith('<w:tab')) line += '\t';
            else line += '\n';
        }
        paras.push(line);
    }
    return paras.join('\n');
}

function wbRtfImportToText(rtf) {
    let s = String(rtf || '');
    s = s.replace(/\{\\\*[\s\S]*?\}/g, '');
    s = s.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pgdsctbl)[\s\S]*?\}\s*\}/g, '');
    s = s.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info)[^{}]*\}/g, '');
    // \'hh 十六进制字节：中文 RTF 常见 GBK/UTF-8 字节序列，成串解码，读不出来再退回空格
    s = s.replace(/(?:\\'[0-9a-fA-F]{2})+/g, (seq) => {
        const bytes = [];
        seq.replace(/\\'([0-9a-fA-F]{2})/g, (m, hex) => { bytes.push(parseInt(hex, 16)); });
        const u8 = new Uint8Array(bytes);
        let out = new TextDecoder('utf-8').decode(u8);
        if ((out.match(/\uFFFD/g) || []).length) {
            try {
                const gbk = new TextDecoder('gb18030').decode(u8);
                if ((gbk.match(/\uFFFD/g) || []).length <= (out.match(/\uFFFD/g) || []).length) out = gbk;
            } catch (e) { /* 忽略 */ }
        }
        return out.replace(/\uFFFD/g, ' ');
    });
    s = s.replace(/\\u(-?\d+)[ \t]?\??/g, (m, d) => {
        let code = parseInt(d, 10);
        if (!Number.isFinite(code)) return '';
        if (code < 0) code += 65536;
        return String.fromCharCode(code);
    });
    s = s.replace(/\\par[d]?\b ?/g, '\n')
        .replace(/\\line\b ?/g, '\n')
        .replace(/\\tab\b ?/g, '\t');
    s = s.replace(/\\[a-zA-Z]+-?\d* ?/g, '');
    s = s.replace(/\\([\\{}])/g, '$1').replace(/[{}]/g, '');
    return wbCleanImportedText(s);
}

// 旧版 .doc（OLE 二进制）：没有现成解析库时，抽取 UTF-16LE 的可读文本段
function wbDocBinaryToText(buffer) {
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
    const runs = [];
    let cur = '';
    const isReadable = code => code === 9 || code === 10 || code === 13
        || (code >= 0x20 && code <= 0x7E)
        || (code >= 0x2010 && code <= 0x2027)
        || (code >= 0x3000 && code <= 0x303F)
        || (code >= 0x4E00 && code <= 0x9FFF)
        || (code >= 0xFF00 && code <= 0xFFEF);
    for (let i = 0; i + 1 < u8.length; i += 2) {
        const code = u8[i] | (u8[i + 1] << 8);
        if (isReadable(code)) {
            cur += String.fromCharCode(code);
        } else {
            if (cur.replace(/[\s\r\n\t]/g, '').length >= 6) runs.push(cur);
            cur = '';
        }
    }
    if (cur.replace(/[\s\r\n\t]/g, '').length >= 6) runs.push(cur);
    let text = runs.join('\n');
    const readable = (text.match(/[\u4e00-\u9fffA-Za-z0-9]/g) || []).length;
    if (readable < 12) {
        const decoded = wbDecodeImportBytes(u8);
        const matches = decoded.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffefA-Za-z0-9\s.,!?;:'"()\[\]{}\-—–…]{12,}/g) || [];
        text = matches.join('\n');
    }
    return wbCleanImportedText(text);
}

function wbEnsureJSZipLoaded() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (window.__wbJSZipPromise) return window.__wbJSZipPromise;
    window.__wbJSZipPromise = new Promise(resolve => {
        const s = document.createElement('script');
        s.src = 'libs/jszip.min.js';
        s.async = true;
        const savedDefine = window.define;
        window.define = undefined;
        const restore = () => { if (savedDefine !== undefined && window.define !== savedDefine) window.define = savedDefine; };
        s.onload = () => { restore(); resolve(window.JSZip || null); };
        s.onerror = () => { restore(); window.__wbJSZipPromise = null; resolve(null); };
        (document.body || document.head).appendChild(s);
    });
    return window.__wbJSZipPromise;
}

async function wbDocxImportToText(arrayBuffer) {
    try {
        if (typeof mammoth === 'undefined' && typeof window.ensureMammothLoaded === 'function') {
            await window.ensureMammothLoaded();
        }
        if (typeof mammoth !== 'undefined' && mammoth && typeof mammoth.extractRawText === 'function') {
            const result = await mammoth.extractRawText({ arrayBuffer });
            const text = wbCleanImportedText(result && result.value);
            if (text) return text;
        }
    } catch (e) {
        console.warn('mammoth 解析 docx 失败，尝试 ZIP 回退:', e);
    }
    const JSZip = await wbEnsureJSZipLoaded();
    if (!JSZip) throw new Error('Word 文档解析库未加载，请检查网络后重试。');
    const zip = await JSZip.loadAsync(arrayBuffer);
    const doc = zip.file('word/document.xml');
    if (doc) {
        const xml = await doc.async('string');
        const text = wbCleanImportedText(wbWordXmlToText(xml));
        if (text) return text;
    }
    const odt = zip.file('content.xml');
    if (odt) {
        const xml = await odt.async('string');
        const text = wbCleanImportedText(wbHtmlImportToText(xml.replace(/<text:p[^>]*>/gi, '\n')));
        if (text) return text;
    }
    throw new Error('没有在文档里读到文字内容。');
}

async function wbReadImportFileText(file) {
    const name = String((file && file.name) || '');
    const ext = (name.match(/\.([^.]+)$/) || [])[1] ? (name.match(/\.([^.]+)$/) || [])[1].toLowerCase() : '';
    const buf = await file.arrayBuffer();
    const u8 = new Uint8Array(buf);
    const isZip = u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4B;
    const isOle = u8.length >= 4 && u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0;
    if (isZip || ext === 'docx' || ext === 'odt') {
        return await wbDocxImportToText(buf);
    }
    if (isOle || ext === 'doc') {
        const headBuf = u8.slice(0, Math.min(u8.length, 4096));
        const head = wbDecodeImportBytes(headBuf);
        if (/^\s*\{\\rtf/i.test(head)) return wbRtfImportToText(wbDecodeImportBytes(u8));
        if (/^\s*<(!doctype|html|\?xml|w:worddocument)/i.test(head)) {
            const raw = wbDecodeImportBytes(u8);
            return /<w:t(?=[\s>])/i.test(raw) ? wbWordXmlToText(raw) : wbHtmlImportToText(raw);
        }
        if (isOle) return wbDocBinaryToText(buf);
        return wbCleanImportedText(wbDecodeImportBytes(buf));
    }
    const raw = wbDecodeImportBytes(buf);
    if (ext === 'rtf' || /^\s*\{\\rtf/i.test(raw)) return wbRtfImportToText(raw);
    if (/^\s*<(!doctype|html)/i.test(raw)) return wbHtmlImportToText(raw);
    if (/<w:t(?=[\s>])/i.test(raw)) return wbWordXmlToText(raw);
    return wbCleanImportedText(raw.replace(/^\uFEFF/, ''));
}

function openWorldBookTxtImportModal() {
    const folders = (db.worldBooks || []).filter(item => item && item.type === 'folder' && item.id);
    const folderMap = new Map(folders.map(folder => [folder.id, folder]));
    const folderPath = folder => {
        const parts = [folder.name || '未命名世界书'];
        let parent = folderMap.get(folder.parentId);
        while (parent) {
            parts.unshift(parent.name || '未命名世界书');
            parent = folderMap.get(parent.parentId);
        }
        return parts.join(' / ');
    };

    const overlay = document.createElement('div');
    overlay.className = 'wb-prompt-overlay wb-import-overlay';
    overlay.innerHTML = `
        <div class="wb-prompt-card wb-import-card" role="dialog" aria-modal="true" aria-labelledby="wb-import-title">
            <div class="wb-prompt-title" id="wb-import-title">导入文本 / 文档条目</div>
            <div class="wb-import-field">
                <label class="wb-import-label">TXT / Markdown / Word / RTF 文件</label>
                <button type="button" class="wb-import-file-btn" id="wb-txt-import-pick">选择文件</button>
                <input type="file" id="wb-txt-import-file" accept=".txt,.md,.markdown,.doc,.docx,.rtf,text/plain,text/markdown,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/rtf,text/rtf" hidden>
                <div class="wb-import-file-name" id="wb-txt-import-file-name">尚未选择文件</div>
            </div>
            <div class="wb-import-field">
                <label class="wb-import-label" for="wb-txt-import-target">导入到世界书</label>
                <select class="wb-import-select" id="wb-txt-import-target">
                    <option value="">请选择世界书</option>
                </select>
            </div>
            <div class="wb-import-error" id="wb-txt-import-error" role="alert"></div>
            <div class="wb-prompt-actions">
                <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                <button type="button" class="wb-prompt-btn wb-prompt-ok" disabled>导入</button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    const pickBtn = overlay.querySelector('#wb-txt-import-pick');
    const fileInput = overlay.querySelector('#wb-txt-import-file');
    const fileName = overlay.querySelector('#wb-txt-import-file-name');
    const targetSelect = overlay.querySelector('#wb-txt-import-target');
    const errorEl = overlay.querySelector('#wb-txt-import-error');
    const okBtn = overlay.querySelector('.wb-prompt-ok');
    const cancelBtn = overlay.querySelector('.wb-prompt-cancel');
    let selectedFile = null;
    let importing = false;

    folders
        .map(folder => ({ folder, label: folderPath(folder) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
        .forEach(({ folder, label }) => {
            const option = document.createElement('option');
            option.value = folder.id;
            option.textContent = label;
            targetSelect.appendChild(option);
        });

    const currentFolderId = wbPathStack[wbPathStack.length - 1]?.id;
    if (currentFolderId && folderMap.has(currentFolderId)) targetSelect.value = currentFolderId;
    if (folders.length === 0) errorEl.textContent = '请先新建一本世界书，再导入条目。';

    const updateConfirmState = () => {
        okBtn.disabled = importing || !selectedFile || !targetSelect.value;
    };
    const setError = message => {
        errorEl.textContent = message || '';
    };
    const finish = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
    };
    const onKeyDown = event => {
        if (event.key === 'Escape' && !importing) finish();
    };

    pickBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const fileNameLower = String(file.name || '').toLowerCase();
        const supportedExt = /\.(txt|md|markdown|doc|docx|rtf)$/i.test(fileNameLower);
        const supportedMime = ['text/plain', 'text/markdown', 'text/rtf', 'application/rtf', 'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].indexOf(file.type) >= 0;
        if (!supportedExt && !supportedMime) {
            selectedFile = null;
            fileInput.value = '';
            fileName.textContent = '尚未选择文件';
            setError('请选择 TXT / Markdown / Word / RTF 格式的文件。');
            updateConfirmState();
            return;
        }
        selectedFile = file;
        const size = file.size < 1024 ? `${file.size} B` : `${(file.size / 1024).toFixed(1)} KB`;
        fileName.textContent = `${file.name} · ${size}`;
        setError('');
        updateConfirmState();
    });
    targetSelect.addEventListener('change', () => {
        setError('');
        updateConfirmState();
    });
    cancelBtn.addEventListener('click', () => {
        if (!importing) finish();
    });
    overlay.addEventListener('click', event => {
        if (event.target === overlay && !importing) finish();
    });
    document.addEventListener('keydown', onKeyDown);

    okBtn.addEventListener('click', async () => {
        if (importing || !selectedFile || !targetSelect.value) return;
        importing = true;
        okBtn.disabled = true;
        okBtn.textContent = '导入中…';
        cancelBtn.disabled = true;
        try {
            const raw = await wbReadImportFileText(selectedFile);
            const content = wbCleanImportedText(raw);
            if (!content) throw new Error('文件里没有读到文字内容。');
            const target = folderMap.get(targetSelect.value);
            if (!target) throw new Error('所选世界书不存在，请重新选择。');

            const baseName = selectedFile.name.replace(/\.(txt|md|markdown|doc|docx|rtf)$/i, '').trim() || '导入的条目';
            const siblings = db.worldBooks.filter(item => item.parentId === target.id && item.type === 'entry');
            let name = baseName;
            let suffix = 0;
            while (siblings.some(item => item.name === name)) {
                suffix += 1;
                name = suffix === 1 ? `${baseName}（导入）` : `${baseName}（导入${suffix}）`;
            }

            const newId = `wb_${Date.now()}`;
            db.worldBooks.push({
                id: newId,
                parentId: target.id,
                type: 'entry',
                name,
                content,
                category: '',
                keys: '',
                keysSecondary: '',
                selectiveLogic: 0,
                constant: false,
                useProbability: false,
                probability: 100,
                priority: 'medium',
                position: 0,
                depth: 4,
                role: 0,
                order: 100,
                scanDepth: '',
                caseSensitive: false,
                matchWholeWords: true,
                group: '',
                groupWeight: 100,
                groupOverride: false,
                sticky: 0,
                cooldown: 0,
                delay: 0,
                excludeRecursion: false,
                preventRecursion: false,
                delayUntilRecursion: false,
                disable: false,
                entryType: 'normal',
                _wbV2: true
            });

            if (target.global) {
                db.characters.forEach(char => {
                    if (!char.worldBookIds) char.worldBookIds = [];
                    if (!char.worldBookIds.includes(newId)) char.worldBookIds.push(newId);
                });
                db.groups.forEach(group => {
                    if (!group.worldBookIds) group.worldBookIds = [];
                    if (!group.worldBookIds.includes(newId)) group.worldBookIds.push(newId);
                });
            }

            let persisted = true;
            try {
                await saveData();
            } catch (error) {
                persisted = false;
                console.error('文本条目持久化失败:', error);
            }

            const path = [{ id: null, name: '世界书' }];
            const chain = [];
            let current = target;
            while (current) {
                chain.unshift({ id: current.id, name: current.name });
                current = folderMap.get(current.parentId);
            }
            wbPathStack = path.concat(chain);
            renderWorldBookList();
            finish();
            switchScreen('world-book-screen');
            showToast(persisted ? `已导入「${name}」到「${target.name}」` : '条目已导入，但写入本地存储失败');
        } catch (error) {
            importing = false;
            okBtn.textContent = '导入';
            cancelBtn.disabled = false;
            setError(error && error.message ? error.message : '导入失败，请重试。');
            updateConfirmState();
        }
    });

    updateConfirmState();
    setTimeout(() => pickBtn.focus(), 60);
}

/* ============================================================
   导入世界书 JSON（酒馆 / SillyTavern world info 导出格式）
   默认行为：新建一本世界书，书名 = 文件名，条目全部写进去
   ============================================================ */

// 条目标题里常混着零宽字符、盲文空白、藏文/韩文填充符等隐形水印，导入时清掉
function wbCleanImportName(raw) {
    return String(raw == null ? '' : raw)
        .replace(/[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u206A-\u206F\u2800-\u28FF\u3164\uFFA0\uFEFF]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function wbImportNum(value, fallback) {
    const num = typeof wbToNum === 'function' ? wbToNum(value, fallback) : parseFloat(value);
    return Number.isFinite(num) ? num : fallback;
}

function wbImportFlag(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    const s = String(value).trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'on' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
    return fallback;
}

// 解析成「项目内部条目字段」，id / parentId 由调用方补
function wbParseWorldBookJson(data) {
    if (!data || typeof data !== 'object') throw new Error('文件内容不是有效的 JSON。');

    let rawEntries = null;
    if (Array.isArray(data)) rawEntries = data;
    else if (data.entries) rawEntries = data.entries;
    else if (data.data && data.data.entries) rawEntries = data.data.entries;
    else if (data.world_info && data.world_info.entries) rawEntries = data.world_info.entries;

    if (!rawEntries) throw new Error('没有找到 entries 字段，这可能不是酒馆世界书导出文件。');

    const list = Array.isArray(rawEntries)
        ? rawEntries.slice()
        : Object.keys(rawEntries).map(key => rawEntries[key]).filter(Boolean);

    const toStr = value => (Array.isArray(value) ? value.filter(Boolean).join(',') : String(value == null ? '' : value));
    const entries = [];

    list.forEach((item, index) => {
        if (!item || typeof item !== 'object') return;
        const content = typeof item.content === 'string' ? item.content : String(item.entry == null ? '' : item.entry);
        if (!content.trim()) return;

        const keysSrc = (typeof item.keysRaw === 'string' && item.keysRaw.trim() !== '')
            ? item.keysRaw
            : toStr(item.key !== undefined && item.key !== null ? item.key : item.keys);
        const keysSrcSecondary = (typeof item.keysSecondaryRaw === 'string' && item.keysSecondaryRaw.trim() !== '')
            ? item.keysSecondaryRaw
            : toStr(item.keysecondary !== undefined && item.keysecondary !== null ? item.keysecondary : item.keysSecondary);
        const keys = keysSrc.trim();
        const keysSecondary = keysSrcSecondary.trim();
        const title = wbCleanImportName(item.comment || item.name)
            || wbCleanImportName(keys).slice(0, 24)
            || `条目 ${index + 1}`;

        // 没有关键词的条目在项目里等于永不触发，按项目自身迁移规则转常驻
        const constant = wbImportFlag(item.constant, false) || (!keys && !keysSecondary);
        const wbTypeOk = ['normal', 'html', 'jailbreak', 'world', 'relation', 'storyline', 'location', 'imagegen'];
        const fallbackType = (item.entryType === 'jailbreak' || item.priority === 'limit_break' || item.wbType === 'jailbreak') ? 'jailbreak' : 'normal';
        const wbType = wbTypeOk.indexOf(item.wbType) >= 0 ? item.wbType : fallbackType;
        const entryType = (wbType === 'jailbreak' || item.entryType === 'jailbreak') ? 'jailbreak' : 'normal';
        const priorityRaw = item.priority;
        const priority = (priorityRaw === 'fixed' || priorityRaw === 'high' || priorityRaw === 'low') ? priorityRaw : 'medium';
        const channelRaw = item.channel;
        const channel = (channelRaw === 'online' || channelRaw === 'offline') ? channelRaw : 'all';
        const chatScopeRaw = item.chatScope;
        const chatScope = (chatScopeRaw === 'private' || chatScopeRaw === 'group') ? chatScopeRaw : 'all';
        const onlyOwners = Array.isArray(item.onlyOwners) ? item.onlyOwners.map(String).filter(Boolean) : [];
        const category = item.category == null ? '' : String(item.category);
        const disabled = wbImportFlag(item.disable, false) || item.enabled === false;

        entries.push({
            type: 'entry',
            name: title,
            content,
            category,
            keys,
            keysSecondary,
            selectiveLogic: wbImportNum(item.selectiveLogic, 0),
            constant,
            useProbability: wbImportFlag(item.useProbability, false),
            probability: wbImportNum(item.probability, 100),
            priority,
            position: wbImportNum(item.position, 0) === 4 ? 4 : 0,
            depth: wbImportNum(item.depth, 4),
            role: wbImportNum(item.role, 0),
            order: wbImportNum(item.order, 100),
            scanDepth: item.scanDepth == null ? '' : String(item.scanDepth),
            caseSensitive: wbImportFlag(item.caseSensitive, false),
            matchWholeWords: wbImportFlag(item.matchWholeWords, true),
            group: item.group == null ? '' : String(item.group),
            groupWeight: wbImportNum(item.groupWeight, 100),
            groupOverride: wbImportFlag(item.groupOverride, false),
            sticky: wbImportNum(item.sticky, 0),
            cooldown: wbImportNum(item.cooldown, 0),
            delay: wbImportNum(item.delay, 0),
            excludeRecursion: wbImportFlag(item.excludeRecursion, false),
            preventRecursion: wbImportFlag(item.preventRecursion, false),
            delayUntilRecursion: wbImportFlag(item.delayUntilRecursion, false),
            disable: disabled,
            wbType,
            entryType,
            channel,
            chatScope,
            onlyOwners,
            updatedAt: Date.now(),
            _wbV2: true,
            _wbV3: true
        });
    });

    if (!entries.length) throw new Error('文件里没有可导入的条目内容。');
    return entries;
}

function openWorldBookJsonImportModal() {
    const overlay = document.createElement('div');
    overlay.className = 'wb-prompt-overlay wb-import-overlay';
    overlay.innerHTML = `
        <div class="wb-prompt-card wb-import-card" role="dialog" aria-modal="true" aria-labelledby="wb-json-import-title">
            <div class="wb-prompt-title" id="wb-json-import-title">导入世界书 JSON</div>
            <div class="wb-import-field">
                <label class="wb-import-label">JSON 文件</label>
                <button type="button" class="wb-import-file-btn" id="wb-json-import-pick">选择 JSON 文件</button>
                <input type="file" id="wb-json-import-file" accept=".json,application/json" hidden>
                <div class="wb-import-file-name" id="wb-json-import-file-name">尚未选择文件</div>
            </div>
            <div class="wb-json-import-summary" id="wb-json-import-summary" style="display: none;"></div>
            <div class="wb-import-tip">会自动新建一本世界书，书名取文件名，条目全部写进去。</div>
            <div class="wb-import-error" id="wb-json-import-error" role="alert"></div>
            <div class="wb-prompt-actions">
                <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                <button type="button" class="wb-prompt-btn wb-prompt-ok" disabled>导入</button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    const pickBtn = overlay.querySelector('#wb-json-import-pick');
    const fileInput = overlay.querySelector('#wb-json-import-file');
    const fileNameEl = overlay.querySelector('#wb-json-import-file-name');
    const summaryEl = overlay.querySelector('#wb-json-import-summary');
    const errorEl = overlay.querySelector('#wb-json-import-error');
    const okBtn = overlay.querySelector('.wb-prompt-ok');
    const cancelBtn = overlay.querySelector('.wb-prompt-cancel');

    let selectedFile = null;
    let parsedEntries = null;
    let parsedMeta = null;
    let importing = false;

    const setError = message => { errorEl.textContent = message || ''; };
    const updateConfirmState = () => {
        okBtn.disabled = importing || !selectedFile || !parsedEntries || !parsedEntries.length;
    };
    const finish = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
    };
    const onKeyDown = event => {
        if (event.key === 'Escape' && !importing) finish();
    };

    pickBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        selectedFile = null;
        parsedEntries = null;
        parsedMeta = null;
        summaryEl.style.display = 'none';
        setError('');

        if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
            fileInput.value = '';
            fileNameEl.textContent = '尚未选择文件';
            setError('请选择 JSON 格式的世界书文件。');
            updateConfirmState();
            return;
        }

        const size = file.size < 1024 ? `${file.size} B` : `${(file.size / 1024).toFixed(1)} KB`;
        try {
            const raw = await file.text();
            const data = JSON.parse(raw.replace(/^\uFEFF/, ''));
            parsedEntries = wbParseWorldBookJson(data);
            parsedMeta = (data && data._mie && typeof data._mie === 'object') ? data._mie : null;
            selectedFile = file;
            fileNameEl.textContent = `${file.name} · ${size}`;

            const totalChars = parsedEntries.reduce((sum, entry) => sum + entry.content.length, 0);
            const constantCount = parsedEntries.filter(entry => entry.constant).length;
            const bookName = file.name.replace(/\.json$/i, '').trim() || '导入的世界书';
            summaryEl.style.display = 'block';
            summaryEl.textContent = `将新建「${bookName}」：${parsedEntries.length} 个条目 · 共 ${totalChars.toLocaleString()} 字 · 其中常驻 ${constantCount} 条`;
            setError('');
        } catch (error) {
            fileInput.value = '';
            fileNameEl.textContent = '尚未选择文件';
            setError(error && error.message ? error.message : 'JSON 解析失败，请检查文件格式。');
        }
        updateConfirmState();
    });

    cancelBtn.addEventListener('click', () => { if (!importing) finish(); });
    overlay.addEventListener('click', event => {
        if (event.target === overlay && !importing) finish();
    });
    document.addEventListener('keydown', onKeyDown);

    okBtn.addEventListener('click', async () => {
        if (importing || !selectedFile || !parsedEntries || !parsedEntries.length) return;
        importing = true;
        okBtn.disabled = true;
        okBtn.textContent = '导入中…';
        cancelBtn.disabled = true;
        try {
            const parentId = wbPathStack[wbPathStack.length - 1]?.id ?? null;
            const baseName = selectedFile.name.replace(/\.json$/i, '').trim() || '导入的世界书';
            const siblings = db.worldBooks.filter(item => item && item.type === 'folder' && item.parentId === parentId);
            let bookName = baseName;
            let suffix = 0;
            while (siblings.some(item => item.name === bookName)) {
                suffix += 1;
                bookName = suffix === 1 ? `${baseName}（导入）` : `${baseName}（导入${suffix}）`;
            }

            const folderId = `wb_f_${Date.now()}`;
            const folder = { id: folderId, parentId, type: 'folder', name: bookName, _wbV2: true };
            // MIE 导出的文件带书级设置（_mie.book）：封面、备注、启用、全局、适用模式、全书优先级、递归扫描原样恢复
            const mieBook = (parsedMeta && parsedMeta.book && typeof parsedMeta.book === 'object') ? parsedMeta.book : null;
            if (mieBook) {
                if (typeof mieBook.cover === 'string' && mieBook.cover) folder.cover = mieBook.cover;
                if (mieBook.note) folder.note = String(mieBook.note);
                if (mieBook.enabled === false) folder.enabled = false;
                if (mieBook.global === true) folder.global = true;
                if (mieBook.channel === 'online' || mieBook.channel === 'offline') folder.channel = mieBook.channel;
                if (mieBook.priority === 'fixed' || mieBook.priority === 'high' || mieBook.priority === 'medium' || mieBook.priority === 'low') folder.priority = mieBook.priority;
                if (mieBook.recursion === true) folder.recursion = true;
                if (mieBook.maxRecursionSteps !== undefined && mieBook.maxRecursionSteps !== null) {
                    const steps = parseInt(mieBook.maxRecursionSteps, 10);
                    if (Number.isFinite(steps)) folder.maxRecursionSteps = Math.min(10, Math.max(1, steps));
                }
                folder.updatedAt = Date.now();
                folder._wbV3 = true;
            }
            if (parentId === null && wbViewMode === 'cat' && wbCurrentCategoryId && wbCurrentCategoryId !== WB_CAT_UNCATEGORIZED_ID) {
                folder.wbCategoryId = wbCurrentCategoryId;
            }
            db.worldBooks.push(folder);

            const stamp = Date.now();
            parsedEntries.forEach((entry, index) => {
                db.worldBooks.push(Object.assign({}, entry, {
                    id: `wb_${stamp}_${index}`,
                    parentId: folderId
                }));
            });

            // 备份里的书是「全局世界书」：导入后把它的启用条目绑定到所有角色和群组
            if (folder.global === true && typeof bindGlobalFolderToAll === 'function') {
                try { await bindGlobalFolderToAll(folderId); } catch (e) { console.warn('[世界书导入] 全局绑定失败:', e); }
            }

            let persisted = true;
            try {
                await saveData();
            } catch (error) {
                persisted = false;
                console.error('世界书 JSON 导入持久化失败:', error);
            }

            // 直接进到这本新世界书里，让用户马上看到条目
            const chain = [];
            let node = folder;
            while (node) {
                chain.unshift({ id: node.id, name: node.name });
                node = db.worldBooks.find(item => item && item.type === 'folder' && item.id === node.parentId);
            }
            wbPathStack = [{ id: null, name: '世界书' }].concat(chain);

            renderWorldBookList();
            finish();
            switchScreen('world-book-screen');
            showToast(persisted
                ? `已导入「${bookName}」 · ${parsedEntries.length} 个条目`
                : '条目已导入，但写入本地存储失败');
        } catch (error) {
            importing = false;
            okBtn.textContent = '导入';
            cancelBtn.disabled = false;
            setError(error && error.message ? error.message : '导入失败，请重试。');
            updateConfirmState();
        }
    });

    updateConfirmState();
    setTimeout(() => pickBtn.focus(), 60);
}

async function setupWorldBookApp() {
    await migrateWorldBookPositions();
    await migrateWorldBookCategories();
    await migrateWorldBookModelV2();
    await migrateWorldBookModelV3();
    await ensureWorldBookCategories();
    restoreWbSortMode();
    const addWorldBookBtn = document.getElementById('add-world-book-btn');
    const viewToggleBtn = document.getElementById('world-book-view-toggle-btn');
    const backBtn = document.getElementById('world-book-back-btn');
    const newMenu = document.getElementById('world-book-new-menu');
    
    const editWorldBookForm = document.getElementById('edit-world-book-form');
    const worldBookNameInput = document.getElementById('world-book-name');
    const worldBookContentInput = document.getElementById('world-book-content');
    const worldBookListContainer = document.getElementById('world-book-list-container');
    const worldBookIdInput = document.getElementById('world-book-id');

    // 视图切换（网格 → 列表 → 分类 → 网格）：直接切容器样式 + 重启容器浮现动画。
    // 注意：此处曾用 GSAP Flip 做几何补间，但 absolute:true 会把所有卡片拉出文档流
    // （容器塌陷→内容空白），且每张 3D 卡片逐帧重新栅格化，真机上卡顿白屏 1~2 秒，故弃用。
    let wbViewAnimTimer = null;
    restoreWbViewMode();
    viewToggleBtn.addEventListener('click', () => {
        const wbScreen = document.getElementById('world-book-screen');

        const order = ['grid', 'list', 'cat'];
        wbViewMode = order[(order.indexOf(wbViewMode) + 1) % order.length];
        try { localStorage.setItem('mie_wb_view_mode', wbViewMode); } catch (e) {}
        wbCurrentCategoryId = null;
        syncWbViewIcons();

        // 轻量过渡：重启 wbRise 浮现动画（单层 opacity+transform，低端机也流畅）
        renderWorldBookList();
        worldBookListContainer.style.animation = 'none';
        void worldBookListContainer.offsetWidth; // 强制回流以重新触发动画
        worldBookListContainer.style.animation = '';

        // 动画期间关掉顶栏 backdrop-filter，结束恢复
        wbScreen.classList.add('wb-animating');
        clearTimeout(wbViewAnimTimer);
        wbViewAnimTimer = setTimeout(() => wbScreen.classList.remove('wb-animating'), 550);
    });

    // 书架筛选：全部 / 全局 / 角色
    restoreWbShelfFilter();
    const shelfFilterBar = document.getElementById('wb-shelf-filters');
    if (shelfFilterBar) {
        shelfFilterBar.addEventListener('click', (e) => {
            const trigger = e.target.closest('#wb-shelf-trigger');
            if (trigger) {
                e.stopPropagation();
                wbShelfMenuOpen = !wbShelfMenuOpen;
                wbSyncShelfFilterUI();
                return;
            }
            const chip = e.target.closest('.wb-shelf-chip');
            if (!chip) return;
            e.stopPropagation();
            const next = chip.dataset.wbflt;
            if (next !== 'global' && next !== 'char') wbShelfFilter = 'all';
            else wbShelfFilter = next;
            wbShelfMenuOpen = false;
            try { localStorage.setItem('mie_wb_shelf_filter', wbShelfFilter); } catch (err) {}
            renderWorldBookList();
        });
        // 点下拉菜单外面任意位置收起
        document.addEventListener('click', (e) => {
            if (!wbShelfMenuOpen) return;
            const drop = document.getElementById('wb-shelf-dropdown');
            if (drop && drop.contains(e.target)) return;
            wbShelfMenuOpen = false;
            wbSyncShelfFilterUI();
        });
        // 其他脚本触发页面切换时也强制收起
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && wbShelfMenuOpen) {
                wbShelfMenuOpen = false;
                wbSyncShelfFilterUI();
            }
        });
    }

    // 返回逻辑
    backBtn.addEventListener('click', (e) => {
        e.stopPropagation(); // 阻止冒泡到 body 触发全局 back-btn 逻辑
        if (wbPathStack.length > 1) {
            wbPathStack.pop();
            renderWorldBookList();
        } else if (wbCurrentCategoryId) {
            wbCurrentCategoryId = null;
            renderWorldBookList();
        } else {
            switchScreen('home-screen');
        }
    });

    // 搜索栏：点右上角放大镜展开 / 收起，输入即时按名字过滤当前层级
    const searchToggleBtn = document.getElementById('wb-search-toggle-btn');
    const searchBar = document.getElementById('wb-search-bar');
    const searchInput = document.getElementById('wb-search-input');
    const searchCancel = document.getElementById('wb-search-cancel');
    if (searchToggleBtn && searchBar && searchInput && searchCancel) {
        const wbScreenEl = document.getElementById('world-book-screen');
        searchToggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const show = searchBar.style.display === 'none';
            searchBar.style.display = show ? 'flex' : 'none';
            wbScreenEl.classList.toggle('wb-searching', show);
            if (show) {
                searchInput.focus();
            } else {
                searchInput.value = '';
                wbSearchQuery = '';
                renderWorldBookList();
            }
        });
        searchInput.addEventListener('input', () => {
            wbSearchQuery = searchInput.value;
            renderWorldBookList();
        });
        searchCancel.addEventListener('click', () => {
            searchInput.value = '';
            wbSearchQuery = '';
            searchBar.style.display = 'none';
            wbScreenEl.classList.remove('wb-searching');
            renderWorldBookList();
        });
    }

    // 编辑界面的返回逻辑
    const editBackBtn = document.querySelector('#edit-world-book-screen .back-btn');
    if (editBackBtn) {
        // 移除可能存在的旧监听器（如果有的话）
        const newEditBackBtn = editBackBtn.cloneNode(true);
        editBackBtn.parentNode.replaceChild(newEditBackBtn, editBackBtn);
        
        newEditBackBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            switchScreen('world-book-screen');
        });
    }

    // 新建菜单切换
    addWorldBookBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        newMenu.style.display = newMenu.style.display === 'none' ? 'block' : 'none';
    });

    document.addEventListener('click', () => {
        newMenu.style.display = 'none';
    });

    // 新建世界书（用自定义输入弹窗，避免部分 WebView 不支持 prompt）
    document.getElementById('wb-menu-new-folder').addEventListener('click', async () => {
        const name = await wbAskName('新建世界书', '请输入世界书名称');
        if (name && name.trim()) {
            const currentFolderId = wbPathStack[wbPathStack.length - 1].id;
            const newFolder = {
                id: `wb_f_${Date.now()}`,
                parentId: currentFolderId,
                type: 'folder',
                name: name.trim()
            };
            // 在分类详情页里新建：直接归属该分类（未分类则保持无分类）
            if (currentFolderId === null && wbViewMode === 'cat' && wbCurrentCategoryId && wbCurrentCategoryId !== WB_CAT_UNCATEGORIZED_ID) {
                newFolder.wbCategoryId = wbCurrentCategoryId;
            }
            db.worldBooks.push(newFolder);
            await saveData();
            renderWorldBookList();
        }
    });

    // 分类视图的三种管理入口
    const manageCatsBtn = document.getElementById('wb-menu-manage-cats');
    if (manageCatsBtn) manageCatsBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        newMenu.style.display = 'none';
        await wbOpenCategoryManager();
    });
    const moveIntoCatBtn = document.getElementById('wb-menu-move-into-cat');
    if (moveIntoCatBtn) moveIntoCatBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        newMenu.style.display = 'none';
        await wbOpenMoveIntoCategory(wbCurrentCategoryId);
    });
    const editCatBtn = document.getElementById('wb-menu-edit-cat');
    if (editCatBtn) editCatBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        newMenu.style.display = 'none';
        await wbOpenCategoryEditor(wbCurrentCategoryId);
    });

    // 排序切换：默认顺序 ↔ 最近更新
    const sortRecentItem = document.getElementById('wb-menu-sort-recent');
    if (sortRecentItem) {
        const syncSortLabel = () => {
            sortRecentItem.textContent = wbSortMode === 'recent' ? '恢复默认顺序' : '按最近更新排序';
        };
        syncSortLabel();
        sortRecentItem.addEventListener('click', (e) => {
            e.stopPropagation();
            wbSortMode = wbSortMode === 'recent' ? 'default' : 'recent';
            try { localStorage.setItem('mie_wb_sort_mode', wbSortMode); } catch (err) {}
            syncSortLabel();
            newMenu.style.display = 'none';
            renderWorldBookList();
            showToast(wbSortMode === 'recent' ? '已按最近更新排序' : '已恢复默认顺序');
        });
    }

    // 导出当前这层世界书（含全部子条目）为酒馆格式 JSON
    const exportJsonItem = document.getElementById('wb-menu-export-json');
    if (exportJsonItem) exportJsonItem.addEventListener('click', (e) => {
        e.stopPropagation();
        newMenu.style.display = 'none';
        wbExportCurrentBook();
    });

    // 新建条目
    document.getElementById('wb-menu-new-entry').addEventListener('click', () => {
        currentEditingWorldBookId = null;
        editWorldBookForm.reset();
        document.getElementById('world-book-id').value = '';
        document.getElementById('world-book-category').value = '';
        document.getElementById('world-book-keys').value = '';
        document.getElementById('world-book-keys-secondary').value = '';
        document.getElementById('world-book-selective-logic').value = '0';
        document.getElementById('world-book-constant').checked = false;
        document.getElementById('world-book-prob-toggle').checked = false;
        document.getElementById('world-book-probability').value = '100';
        document.getElementById('world-book-priority').value = 'medium';
        document.getElementById('world-book-wbtype').value = 'normal';
        const chSel = document.getElementById('world-book-channel');
        if (chSel) chSel.value = 'all';
        const csSel = document.getElementById('world-book-chat-scope');
        if (csSel) csSel.value = 'all';
        // 这本书设过「全书优先级」的话，新条目就按书的来
        const wbCurFolder = wbPathStack[wbPathStack.length - 1];
        if (wbCurFolder && wbCurFolder.id) {
            const wbCurFolderReal = db.worldBooks.find(wb => wb && wb.id === wbCurFolder.id);
            if (wbCurFolderReal && wbCurFolderReal.priority) {
                document.getElementById('world-book-priority').value = wbCurFolderReal.priority;
            }
        }
        document.querySelector('input[name="world-book-position"][value="0"]').checked = true;
        document.getElementById('world-book-depth').value = '4';
        document.getElementById('world-book-role').value = '0';
        document.getElementById('world-book-order').value = '100';
        document.getElementById('world-book-scan-depth').value = '';
        document.getElementById('world-book-case').checked = false;
        document.getElementById('world-book-whole-words').checked = true;
        document.getElementById('world-book-group').value = '';
        document.getElementById('world-book-group-weight').value = '100';
        document.getElementById('world-book-group-override').checked = false;
        document.getElementById('world-book-sticky').value = '0';
        document.getElementById('world-book-cooldown').value = '0';
        document.getElementById('world-book-delay').value = '0';
        document.getElementById('world-book-exclude-recursion').checked = false;
        document.getElementById('world-book-prevent-recursion').checked = false;
        document.getElementById('world-book-delay-until-recursion').checked = false;
        wbOnlyOwnersDraft = [];
        wbSyncOnlyOwnersButton();
        wbToggleEntryFormSections();
        switchScreen('edit-world-book-screen');
    });

    document.getElementById('wb-menu-import-txt').addEventListener('click', (e) => {
        e.stopPropagation();
        newMenu.style.display = 'none';
        openWorldBookTxtImportModal();
    });

    const importJsonItem = document.getElementById('wb-menu-import-json');
    if (importJsonItem) {
        importJsonItem.addEventListener('click', (e) => {
            e.stopPropagation();
            newMenu.style.display = 'none';
            openWorldBookJsonImportModal();
        });
    }

    // 位置/概率切换时显示或隐藏对应字段
    document.querySelectorAll('input[name="world-book-position"]').forEach(radio => {
        radio.addEventListener('change', wbToggleEntryFormSections);
    });
    const wbProbToggleEl = document.getElementById('world-book-prob-toggle');
    if (wbProbToggleEl) wbProbToggleEl.addEventListener('change', wbToggleEntryFormSections);

    editWorldBookForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = worldBookNameInput.value.trim();
        const content = worldBookContentInput.value.trim();
        const category = document.getElementById('world-book-category').value.trim();
        const keys = document.getElementById('world-book-keys').value.trim();
        const keysSecondary = document.getElementById('world-book-keys-secondary').value.trim();
        const selectiveLogic = parseInt(document.getElementById('world-book-selective-logic').value, 10) || 0;
        const constant = document.getElementById('world-book-constant').checked;
        const useProbability = document.getElementById('world-book-prob-toggle').checked;
        const probability = Math.min(100, Math.max(0, parseInt(document.getElementById('world-book-probability').value, 10) || 0));
        const priority = document.getElementById('world-book-priority').value;
        const wbTypeEl = document.getElementById('world-book-wbtype');
        const wbType = wbTypeEl ? wbTypeEl.value : 'normal';
        const entryType = wbType === 'jailbreak' ? 'jailbreak' : 'normal';
        const channelEl = document.getElementById('world-book-channel');
        const channelRaw = channelEl ? channelEl.value : 'all';
        const channel = (channelRaw === 'online' || channelRaw === 'offline') ? channelRaw : 'all';
        const chatScopeEl = document.getElementById('world-book-chat-scope');
        const chatScopeRaw = chatScopeEl ? chatScopeEl.value : 'all';
        const chatScope = (chatScopeRaw === 'private' || chatScopeRaw === 'group') ? chatScopeRaw : 'all';
        const positionRadio = document.querySelector('input[name="world-book-position"]:checked');
        const position = positionRadio ? parseInt(positionRadio.value, 10) : 0;
        const depth = Math.max(0, parseInt(document.getElementById('world-book-depth').value, 10) || 4);
        const role = parseInt(document.getElementById('world-book-role').value, 10) || 0;
        const orderRaw = parseInt(document.getElementById('world-book-order').value, 10);
        const order = Number.isFinite(orderRaw) ? orderRaw : 100;
        const scanDepthRaw = document.getElementById('world-book-scan-depth').value.trim();
        const scanDepth = scanDepthRaw === '' ? '' : Math.max(1, parseInt(scanDepthRaw, 10) || 1);
        const caseSensitive = document.getElementById('world-book-case').checked;
        const matchWholeWords = document.getElementById('world-book-whole-words').checked;
        const group = document.getElementById('world-book-group').value.trim();
        const groupWeight = Math.max(1, parseInt(document.getElementById('world-book-group-weight').value, 10) || 100);
        const groupOverride = document.getElementById('world-book-group-override').checked;
        const sticky = Math.max(0, parseInt(document.getElementById('world-book-sticky').value, 10) || 0);
        const cooldown = Math.max(0, parseInt(document.getElementById('world-book-cooldown').value, 10) || 0);
        const delay = Math.max(0, parseInt(document.getElementById('world-book-delay').value, 10) || 0);
        const excludeRecursion = document.getElementById('world-book-exclude-recursion').checked;
        const preventRecursion = document.getElementById('world-book-prevent-recursion').checked;
        const delayUntilRecursion = document.getElementById('world-book-delay-until-recursion').checked;
        const onlyOwners = Array.isArray(wbOnlyOwnersDraft) ? wbOnlyOwnersDraft.slice() : [];
        const currentFolderId = wbPathStack[wbPathStack.length - 1].id;

        if (!name || !content) return showToast('名称和内容不能为空');

        if (currentEditingWorldBookId) {
            const book = db.worldBooks.find(wb => wb.id === currentEditingWorldBookId);
            if (book) {
                Object.assign(book, {
                    name, content, category, keys, keysSecondary, selectiveLogic,
                    constant, useProbability, probability, priority, position, depth,
                    role, order, scanDepth, caseSensitive, matchWholeWords, group,
                    groupWeight, groupOverride, sticky, cooldown, delay,
                    excludeRecursion, preventRecursion, delayUntilRecursion,
                    wbType, entryType, channel, chatScope, updatedAt: Date.now()
                });
                if (onlyOwners.length) book.onlyOwners = onlyOwners;
                else delete book.onlyOwners;
                wbTouchBookChain(book.parentId);
            }
        } else {
            const newId = `wb_${Date.now()}`;
            const newEntry = {
                id: newId,
                parentId: currentFolderId,
                type: 'entry',
                name,
                content,
                category,
                keys, keysSecondary, selectiveLogic,
                constant, useProbability, probability, priority, position, depth,
                role, order, scanDepth, caseSensitive, matchWholeWords, group,
                groupWeight, groupOverride, sticky, cooldown, delay,
                excludeRecursion, preventRecursion, delayUntilRecursion,
                entryType,
                wbType,
                channel,
                chatScope,
                updatedAt: Date.now(),
                _wbV2: true
            };
            if (onlyOwners.length) newEntry.onlyOwners = onlyOwners;
            db.worldBooks.push(newEntry);
            wbTouchBookChain(currentFolderId);
            // 如果父文件夹是全局文件夹，自动绑定到所有角色和群组
            const parentFolder = db.worldBooks.find(wb => wb.id === currentFolderId);
            if (parentFolder && parentFolder.global) {
                db.characters.forEach(char => {
                    if (!char.worldBookIds) char.worldBookIds = [];
                    if (!char.worldBookIds.includes(newId)) char.worldBookIds.push(newId);
                });
                db.groups.forEach(group => {
                    if (!group.worldBookIds) group.worldBookIds = [];
                    if (!group.worldBookIds.includes(newId)) group.worldBookIds.push(newId);
                });
            }
        }
        // 先切换界面并提示，持久化放最后兜底：避免 saveData 在部分 WebView 上
        // 慢/失败时卡在创建页（条目其实已入内存库，表现为"点保存没反应"）
        renderWorldBookList();
        switchScreen('world-book-screen');
        showToast('世界书条目已保存');
        try {
            await saveData();
        } catch (err) {
            console.error('世界书条目持久化失败:', err);
            showToast('提示：条目已创建，但写入本地存储失败');
        }
    });

    // 点击世界书：先播「掀页」动效，动画到点再进入（不再依赖长按）
    worldBookListContainer.addEventListener('click', async e => {
        // 分类卡片：进入该分类的世界书列表
        const catCard = e.target.closest('.wb-cat-card');
        if (catCard) {
            wbCurrentCategoryId = catCard.dataset.catId;
            renderWorldBookList();
            return;
        }

        const itemCard = e.target.closest('.wb-item-card');
        if (!itemCard) return;

        const id = itemCard.dataset.id;
        const item = db.worldBooks.find(wb => wb.id === id);
        if (!item) return;

        // 刚长按选中的这一条，抬手补发的 click 直接忽略，否则会把长按的选中状态抵消
        if (wbLongPressId === id) { wbLongPressId = null; return; }

        if (isWorldBookMultiSelectMode) {
            // 在多选模式下：
            // 1. 如果点击的是封面区域，或者是条目，则切换选中状态
            // 2. 如果点击的是世界书的其他区域（如名称），则进入该世界书
            if (e.target.closest('.wb-icon-wrapper') || item.type === 'entry') {
                toggleWorldBookSelection(id);
            } else if (item.type === 'folder') {
                wbPathStack.push({ id: item.id, name: item.name });
                renderWorldBookList();
            }
            return;
        }

        if (item.type === 'folder') {
            // 点封面直接进条目页：入场动画整段去掉，点了就切页
            wbPathStack.push({ id: item.id, name: item.name });
            renderWorldBookList();
            return;
        }

        // 全局世界书条目：点开关切换启用/停用（停用后角色不读取该条目）
        const switchEl = e.target.closest('.wb-entry-switch');
        if (switchEl) {
            const target = db.worldBooks.find(wb => wb.id === id);
            if (target) {
                const turningOn = target.enabled === false || target.disable === true;
                target.enabled = turningOn;
                target.disable = !turningOn;
                switchEl.classList.toggle('on', turningOn);
                // 全局条目：关闭即从所有角色/群组解绑，开启则绑回
                if (hasGlobalAncestor(id)) await syncGlobalEntryBinding(id);
                saveData().catch(err => console.error('世界书条目开关持久化失败:', err));
            }
            return;
        }

        // 条目：默认点一下进编辑页；开了查看模式就摊成一张大卡片（返回后仍保持，直到再点右上角眼睛）
        if (item.type === 'entry') {
            if (wbEntryViewMode) openWorldBookEntryCard(item);
            else openWorldBookEditor(item);
            return;
        }

        openWorldBookEditor(item);
    });

    // 长按进入多选（翻开封面动画已改为点击触发，不再由 touchstart 驱动）
    let wbLongPressTimer;
    let wbLongPressId = null;   // 长按生效的那一条：抬手时浏览器补发的 click 不能把它取消掉
    worldBookListContainer.addEventListener('touchstart', (e) => {
        const item = e.target.closest('.wb-item-card');
        if (!item) return;
        wbLongPressTimer = setTimeout(() => {
            wbLongPressId = item.dataset.id;
            enterWorldBookMultiSelectMode(item.dataset.id);
            setTimeout(() => { wbLongPressId = null; }, 700);
        }, 600);
    });
    worldBookListContainer.addEventListener('touchend', () => { clearTimeout(wbLongPressTimer); });
    worldBookListContainer.addEventListener('touchmove', () => { clearTimeout(wbLongPressTimer); });
    worldBookListContainer.addEventListener('touchcancel', () => { clearTimeout(wbLongPressTimer); });

    document.getElementById('delete-selected-world-books-btn').addEventListener('click', deleteSelectedWorldBooks);

    // 书内页签：词条 / 设定
    const wbTabsEl = document.getElementById('wb-book-tabs');
    if (wbTabsEl) {
        wbTabsEl.addEventListener('click', (e) => {
            const btn = e.target.closest('.wb-book-tab');
            if (!btn) return;
            const next = btn.dataset.wbtab === 'settings' ? 'settings' : 'entries';
            if (next === wbBookTab) return;
            wbBookTab = next;
            renderWorldBookList();
        });
    }

    // 书内「设定」页的行
    worldBookListContainer.addEventListener('click', async (e) => {
        const row = e.target.closest('.wb-setting-row');
        if (!row) return;
        const topFolder = wbPathStack[wbPathStack.length - 1] || {};
        const folder = db.worldBooks.find(w => w && w.id === topFolder.id);
        await wbHandleSettingRow(row.dataset.act, folder);
    });

    // 长按左侧把手拖动排序（只在多选模式下出把手）
    wbSetupDragSort(worldBookListContainer);

    // 条目内容三件套：导入文件 / 展开编辑 / 清空
    const wbContentFile = document.getElementById('wb-content-file');
    const wbContentImport = document.getElementById('wb-content-import');
    if (wbContentImport && wbContentFile) {
        wbContentImport.addEventListener('click', () => wbContentFile.click());
        wbContentFile.addEventListener('change', async () => {
            const file = wbContentFile.files && wbContentFile.files[0];
            wbContentFile.value = '';
            if (!file) return;
            let text = '';
            try { text = await wbReadTextFile(file); }
            catch (err) { showToast('文件读取失败'); return; }
            if (!text.trim()) { showToast('这个文件是空的'); return; }
            if (worldBookContentInput.value.trim()) {
                const ok = await wbAskConfirm('导入文件', '这条已经有内容了，用文件内容替换掉？', '替换');
                if (!ok) return;
            }
            worldBookContentInput.value = text;
            showToast('已导入 ' + (file.name || '文件'));
        });
    }
    const wbContentExpand = document.getElementById('wb-content-expand');
    if (wbContentExpand) wbContentExpand.addEventListener('click', wbOpenExpandEditor);
    const wbContentClear = document.getElementById('wb-content-clear');
    if (wbContentClear) {
        wbContentClear.addEventListener('click', async () => {
            if (!worldBookContentInput.value.trim()) { showToast('内容已经是空的'); return; }
            const ok = await wbAskConfirm('清空内容', '这条的内容会全部清掉，确定吗？', '清空');
            if (!ok) return;
            worldBookContentInput.value = '';
            showToast('已清空');
        });
    }
    const wbExpandDone = document.getElementById('wb-expand-done');
    if (wbExpandDone) wbExpandDone.addEventListener('click', () => wbCloseExpandEditor(true));
    const wbExpandCancel = document.getElementById('wb-expand-cancel');
    if (wbExpandCancel) wbExpandCancel.addEventListener('click', () => wbCloseExpandEditor(false));
    document.getElementById('move-selected-world-books-btn').addEventListener('click', moveSelectedWorldBooksToTarget);
    const copySelectedBtn = document.getElementById('copy-selected-world-books-btn');
    if (copySelectedBtn) copySelectedBtn.addEventListener('click', copySelectedWorldBooksToTarget);
    const moveUpBtn = document.getElementById('move-up-world-book-btn');
    if (moveUpBtn) moveUpBtn.addEventListener('click', () => { moveSelectedWorldBookUp(); });
    document.getElementById('cancel-wb-multi-select-btn').addEventListener('click', exitWorldBookMultiSelectMode);
    const selectAllBtn = document.getElementById('wb-select-all-btn');
    if (selectAllBtn) selectAllBtn.addEventListener('click', wbToggleSelectAllVisible);
    const expandAllBtnEl = document.getElementById('wb-expand-all-btn');
    if (expandAllBtnEl) expandAllBtnEl.addEventListener('click', wbToggleExpandAllEntries);
    const multiSelectMenuItem = document.getElementById('wb-menu-multi-select');
    if (multiSelectMenuItem) {
        multiSelectMenuItem.addEventListener('click', (e) => {
            e.stopPropagation();
            newMenu.style.display = 'none';
            enterWorldBookMultiSelectMode();
        });
    }
    // 编辑条目页：选「仅限角色 / 群」
    const onlyOwnersBtn = document.getElementById('world-book-only-owners-btn');
    if (onlyOwnersBtn) onlyOwnersBtn.addEventListener('click', wbOpenOnlyOwnersPicker);

    // 世界书条目页右上角查看图标：眼睛 ↔ 划掉的眼睛，图标即状态（不再整块变黑）
    const entryViewModeBtn = document.getElementById('wb-entry-viewmode-btn');
    if (entryViewModeBtn) {
        entryViewModeBtn.addEventListener('click', () => {
            setWbEntryViewMode(!wbEntryViewMode);
            renderWorldBookList();
        });
        syncWbEntryModeIcon();
    }

    // 整本酒馆进阶（批量设置）
    const batchAdvItem = document.getElementById('wb-menu-batch-adv');
    if (batchAdvItem) {
        batchAdvItem.addEventListener('click', (e) => {
            e.stopPropagation();
            newMenu.style.display = 'none';
            openWorldBookBatchModal();
        });
    }
    const batchCloseBtn = document.getElementById('wb-batch-cancel-btn');
    if (batchCloseBtn) batchCloseBtn.addEventListener('click', closeWorldBookBatchModal);
    const batchApplyBtn = document.getElementById('wb-batch-apply-btn');
    if (batchApplyBtn) batchApplyBtn.addEventListener('click', applyWorldBookBatch);
    const batchOverlay = document.getElementById('wb-batch-adv-modal');
    if (batchOverlay) {
        batchOverlay.addEventListener('click', e => {
            if (e.target === batchOverlay) closeWorldBookBatchModal();
        });
    }

}

/** 沿着 parentId 往上找到这本书的顶层世界书 */
function wbRootFolderOf(item) {
    let cur = item;
    let guard = 0;
    while (cur && cur.parentId && guard++ < 30) {
        cur = db.worldBooks.find(w => w && w.id === cur.parentId) || null;
    }
    return (cur && cur.type === 'folder') ? cur : null;
}

/** 「角色」筛选：按角色分组，每组列出它绑定了哪些世界书 */
function renderWbCharShelf(container) {
    container.innerHTML = '';
    container.className = 'wb-char-view';

    const owners = []
        .concat((db.characters || []).map(c => ({ owner: c, kind: 'char' })))
        .concat((db.groups || []).map(g => ({ owner: g, kind: 'group' })));

    const groups = [];
    owners.forEach(({ owner, kind }) => {
        const ids = Array.isArray(owner.worldBookIds) ? owner.worldBookIds : [];
        if (!ids.length) return;
        const books = [];
        const seen = new Set();
        ids.forEach(id => {
            const item = db.worldBooks.find(w => w && w.id === id);
            if (!item) return;
            const root = wbRootFolderOf(item);
            if (!root || seen.has(root.id)) return;
            seen.add(root.id);
            books.push(root);
        });
        if (books.length) groups.push({ owner, kind, books });
    });

    if (!groups.length) {
        container.innerHTML = '<div class="wb-char-empty">还没有角色绑定世界书</div>';
        return;
    }

    groups.forEach(({ owner, kind, books }) => {
        const head = document.createElement('div');
        head.className = 'wb-shelf-group';
        const tag = document.createElement('span');
        tag.className = 'wb-shelf-group-tag';
        tag.textContent = kind === 'group' ? '群组' : '角色';
        head.appendChild(tag);
        head.appendChild(document.createTextNode(`${owner.name || '未命名'} · ${books.length} 本`));
        container.appendChild(head);

        const box = document.createElement('div');
        box.className = 'wb-cat-books-view';
        books.forEach((item, idx) => box.appendChild(buildWbCatBookRow(item, idx)));
        container.appendChild(box);
    });
}

function renderWorldBookList() {
    const container = document.getElementById('world-book-list-container');
    // grid 视图才有书本卡片，提前把 context 和 shader 备好，别等到用户真点下去
    if (window.WorldBookOpen && wbViewMode === 'grid') WorldBookOpen.prewarm();
    const currentFolder = wbPathStack[wbPathStack.length - 1];
    const atRoot = currentFolder.id === null;
    // 分类视图：atCatGrid = 分类卡片首页；inCatPage = 某个分类下的世界书列表页
    const atCatGrid = atRoot && wbViewMode === 'cat' && !wbCurrentCategoryId;
    const inCatPage = atRoot && wbViewMode === 'cat' && !!wbCurrentCategoryId;
    const catIsGlobal = inCatPage && wbCurrentCategoryId === WB_CAT_GLOBAL_ID;

    // 更新标题
    document.getElementById('world-book-title').textContent = atRoot
        ? (inCatPage ? wbCategoryNameOf(wbCurrentCategoryId) : '世界书')
        : currentFolder.name;

    // 书架筛选行（全部 / 全局 / 角色）
    wbSyncShelfFilterUI();

    // 书内页签（词条 / 设定）：只在进到一本世界书里出现；换一本书自动回到「词条」
    const tabsEl = document.getElementById('wb-book-tabs');
    const showTabs = !atRoot && !inCatPage;
    if (showTabs) {
        if (wbBookTabFolderId !== currentFolder.id) {
            wbBookTabFolderId = currentFolder.id;
            wbBookTab = 'entries';
        }
    } else {
        wbBookTabFolderId = null;
        wbBookTab = 'entries';
    }
    if (tabsEl) {
        tabsEl.style.display = showTabs ? 'flex' : 'none';
        tabsEl.querySelectorAll('.wb-book-tab').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.wbtab === wbBookTab);
        });
    }
    // 设定页是「这本书的设置」页：右下角新建和右上角看条目都先收起来
    const onSettingsTab = showTabs && wbBookTab === 'settings';
    const wbFabEl = document.getElementById('wb-fab');
    if (wbFabEl) wbFabEl.style.display = onSettingsTab ? 'none' : '';

    // 新建菜单：第一页只能新建世界书，进入世界书之后才能新建条目/批量设置
    wbVisibleSelectableIds = [];
    const multiSelectMenuItem = document.getElementById('wb-menu-multi-select');
    if (multiSelectMenuItem) multiSelectMenuItem.style.display = (onSettingsTab || atCatGrid || (atRoot && !wbSearchQuery.trim() && wbShelfFilter === 'char')) ? 'none' : 'block';
    const expandAllBtn = document.getElementById('wb-expand-all-btn');
    if (expandAllBtn) expandAllBtn.style.display = atRoot ? 'none' : '';
    const newBookItem = document.getElementById('wb-menu-new-folder');
    const newEntryItem = document.getElementById('wb-menu-new-entry');
    const importTxtItem = document.getElementById('wb-menu-import-txt');
    const batchAdvMenuItem = document.getElementById('wb-menu-batch-adv');
    const manageCatsItem = document.getElementById('wb-menu-manage-cats');
    const moveIntoCatItem = document.getElementById('wb-menu-move-into-cat');
    const editCatItem = document.getElementById('wb-menu-edit-cat');
    if (newBookItem) newBookItem.style.display = (atRoot && !catIsGlobal) ? 'block' : 'none';
    if (newEntryItem) newEntryItem.style.display = atRoot ? 'none' : 'block';
    if (importTxtItem) importTxtItem.style.display = (atRoot && !inCatPage) ? 'block' : 'none';
    if (batchAdvMenuItem) batchAdvMenuItem.style.display = atRoot ? 'none' : 'block';
    if (manageCatsItem) manageCatsItem.style.display = atCatGrid ? 'block' : 'none';
    if (moveIntoCatItem) moveIntoCatItem.style.display = (inCatPage && !catIsGlobal) ? 'block' : 'none';
    if (editCatItem) editCatItem.style.display = (inCatPage && !catIsGlobal && wbCurrentCategoryId !== WB_CAT_UNCATEGORIZED_ID) ? 'block' : 'none';
    const exportJsonMenuItem = document.getElementById('wb-menu-export-json');
    if (exportJsonMenuItem) exportJsonMenuItem.style.display = atRoot ? 'none' : 'block';
    const sortRecentMenuItem = document.getElementById('wb-menu-sort-recent');
    if (sortRecentMenuItem) sortRecentMenuItem.style.display = atRoot ? 'block' : 'none';

    // 排列方式切换、搜索图标只在世界书首页可用
    const viewToggleBtn = document.getElementById('world-book-view-toggle-btn');
    if (viewToggleBtn) viewToggleBtn.style.display = (atRoot && !inCatPage) ? 'flex' : 'none';
    const searchToggleBtn = document.getElementById('wb-search-toggle-btn');
    if (searchToggleBtn) searchToggleBtn.style.display = (atRoot && !inCatPage) ? 'flex' : 'none';

    // 进入世界书条目页：右上角显示查看图标（默认点条目直接进编辑页，开了查看才弹卡片）；回到根目录退出查看模式
    const entryViewModeBtn = document.getElementById('wb-entry-viewmode-btn');
    if (entryViewModeBtn) {
        entryViewModeBtn.style.display = (atRoot || onSettingsTab) ? 'none' : 'flex';
        if (atRoot) {
            setWbEntryViewMode(false);
        }
    }

    // 进入世界书/分类详情页后清掉首页遗留的搜索状态
    if ((!atRoot || inCatPage) && wbSearchQuery) {
        wbSearchQuery = '';
        const wbSearchInput = document.getElementById('wb-search-input');
        const wbSearchBar = document.getElementById('wb-search-bar');
        if (wbSearchInput) wbSearchInput.value = '';
        if (wbSearchBar) wbSearchBar.style.display = 'none';
        document.getElementById('world-book-screen')?.classList.remove('wb-searching');
    }

    // 首页搜索：世界书名称 + 条目名称（附带所在世界书路径，用于定位）
    const q = wbSearchQuery.trim().toLowerCase();
    const wbPathOf = item => {
        const parts = [];
        let pid = item.parentId;
        while (pid) {
            const parent = db.worldBooks.find(w => w.id === pid);
            if (!parent) break;
            parts.unshift(parent.name);
            pid = parent.parentId;
        }
        return parts.join(' / ');
    };
    let currentItems;
    if (atCatGrid) {
        document.getElementById('no-world-books-placeholder').style.display = 'none';
        container.className = 'wb-cat-view';
        container.innerHTML = '';
        renderWbCategoryCards(container);
        updateWorldBookSelectCount();
        return;
    }
    // 书内「设定」页：这本书自己的设置，不显示条目
    if (showTabs && wbBookTab === 'settings') {
        document.getElementById('no-world-books-placeholder').style.display = 'none';
        container.className = 'wb-rows-view';
        container.innerHTML = '';
        // 栈里存的是 {id, name} 轻对象，开关/封面这些得读库里的真身
        const folderReal = db.worldBooks.find(w => w && w.id === currentFolder.id) || currentFolder;
        renderWbBookSettings(container, folderReal);
        updateWorldBookSelectCount();
        return;
    }
    if (inCatPage) {
        const card = wbCategoryCards().find(c => c.id === wbCurrentCategoryId);
        currentItems = card ? card.books : [];
    } else if (q && atRoot) {
        currentItems = db.worldBooks
            .filter(item => String(item.name || '').toLowerCase().includes(q))
            .map(item => ({ ...item, _wbPath: wbPathOf(item) }));
    } else {
        currentItems = db.worldBooks.filter(item => {
            if (atRoot) return !item.parentId && item.type === 'folder';
            return item.parentId === currentFolder.id;
        });
    }
    currentItems = applyWbSort(currentItems);

    // 书架筛选：全局 / 角色（只在书架首页、没在搜索时生效）
    if (atRoot && !q) {
        if (wbShelfFilter === 'global') {
            currentItems = currentItems.filter(item => item.global === true);
        } else if (wbShelfFilter === 'char') {
            document.getElementById('no-world-books-placeholder').style.display = 'none';
            renderWbCharShelf(container);
            wbVisibleSelectableIds = [];
            updateWorldBookSelectCount();
            return;
        }
    }

    document.getElementById('no-world-books-placeholder').style.display = currentItems.length === 0 ? 'block' : 'none';
    // 搜索无结果时给个明确的提示语
    const phEl = document.getElementById('no-world-books-placeholder');
    phEl.innerHTML = inCatPage
        ? '<p>这个分类下还没有世界书</p><p>点击右下角的“+”新建世界书，或把别处的世界书移进来</p>'
        : (atRoot && wbShelfFilter === 'global')
        ? '<p>还没有设为全局的世界书</p><p>进一本书的「设定」，把「全局世界书」打开</p>'
        : q
        ? '<p>没有找到与「' + wbEscape(wbSearchQuery.trim()) + '」匹配的世界书或条目</p>'
        : '<p>你的世界一片混沌...</p>';
    container.innerHTML = '';

    // 世界书内部：条目横排成列表
    if (!atRoot) {
        container.className = 'wb-rows-view' + (wbEntryViewMode ? ' wb-view-mode' : '');
        currentItems.forEach(item => container.appendChild(buildWorldBookRow(item)));
        wbVisibleSelectableIds = currentItems.map(x => x && x.id).filter(Boolean);
        updateWorldBookSelectCount();
        return;
    }

    // 分类详情页：该分类下的世界书用列表行展示
    if (inCatPage) {
        container.className = 'wb-cat-books-view';
        currentItems.forEach((item, idx) => container.appendChild(buildWbCatBookRow(item, idx)));
        wbVisibleSelectableIds = currentItems.map(x => x && x.id).filter(Boolean);
        updateWorldBookSelectCount();
        return;
    }

    container.className = wbViewMode === 'grid' ? 'grid-view' : 'list-view';

    currentItems.forEach((item, idx) => {
        const card = document.createElement('div');
        card.className = 'wb-item-card';
        card.dataset.id = item.id;
        if (isWorldBookMultiSelectMode) {
            card.classList.add('is-selecting');
            if (selectedWorldBookIds.has(item.id)) card.classList.add('selected');
        }

        const globalBadge = (item.type === 'folder' && item.global) ? '<span class="wb-global-badge">全局</span>' : '';

        // 搜索到的条目单独用扁平卡片展示，并标出它所在的世界书
        if (q && item.type === 'entry') {
            card.classList.add('wb-search-entry-card');
            card.innerHTML = `
                <div class="wb-search-entry-name">${wbEscape(item.name)}</div>
                <div class="wb-search-path">${wbEscape(item._wbPath || '')}</div>
            `;
            container.appendChild(card);
            return;
        }

        // 书本结构：封面保留手账本配色，悬停/按住时翻开，内页是空白纸（不印字）
        card.innerHTML = `
            <div class="wb-book wb-page-${idx % 6}">
                <div class="wb-book-page"></div>
                <div class="wb-icon-wrapper wb-cover wb-cover-${idx % 6}${item.cover ? ' has-custom-cover' : ''}">
                    <div class="wb-cover-image"></div>
                    <span class="wb-cover-top">NOTE BOOK</span>
                </div>
            </div>
            <div class="wb-item-name">${wbEscape(item.name)}${globalBadge}</div>
            ${q && item._wbPath ? `<div class="wb-search-path">${wbEscape(item._wbPath)}</div>` : ''}
        `;
        const coverEl = card.querySelector('.wb-cover-image');
        if (coverEl && item.cover) coverEl.style.backgroundImage = `url("${item.cover}")`;
        
        container.appendChild(card);
    });
    wbVisibleSelectableIds = currentItems.map(x => x && x.id).filter(Boolean);
    updateWorldBookSelectCount();
}

/** 世界书内部的一条条目（横排：点一下进去编辑，开了查看模式则把内容摊成一张卡片） */
function buildWorldBookRow(item) {
    const row = document.createElement('div');
    row.className = 'wb-item-card wb-entry-row';
    row.dataset.id = item.id;
    if (isWorldBookMultiSelectMode) {
        row.classList.add('is-selecting');
        if (selectedWorldBookIds.has(item.id)) row.classList.add('selected');
    }

    if (item.type === 'folder') {
        row.classList.add('is-folder-row');
        row.innerHTML = `
            <div class="wb-entry-main">
                <div class="wb-entry-title"><span class="wb-entry-name">${wbEscape(item.name)}</span></div>
            </div>
            <span class="wb-entry-arrow">›</span>
        `;
        wbAttachDragHandle(row);
        return row;
    }

    const rawContent = String(item.content || '');
    const preview = rawContent.replace(/\s+/g, ' ').trim();
    // 多选时点了「全部展开」：条目行直接摊开全文
    const expanded = wbAllExpanded && isWorldBookMultiSelectMode;
    if (expanded) row.classList.add('is-expanded');
    // 全局世界书里的条目：右侧是启用/停用开关；其他世界书条目右侧不放按钮（编辑统一走点条目）
    const inGlobal = !!hasGlobalAncestor(item.id);
    const onlyOwners = Array.isArray(item.onlyOwners) ? item.onlyOwners : [];
    const onlyTag = onlyOwners.length
        ? `<span class="wb-entry-cat wb-entry-only-tag" title="只对这些角色/群生效：${wbEscape(onlyOwners.map(wbOwnerDisplayName).join('、'))}">仅限 ${onlyOwners.length}</span>`
        : '';
    const sideControl = inGlobal ? `
        <button type="button" class="wb-entry-switch${item.enabled === false || item.disable === true ? '' : ' on'}" aria-label="启用条目"><span class="wb-entry-switch-knob"></span></button>
    ` : '';
    row.innerHTML = `
        <div class="wb-entry-main">
            <div class="wb-entry-title">
                <span class="wb-entry-name">${wbEscape(item.name)}</span>
                ${item.category ? `<span class="wb-entry-cat">${wbEscape(item.category)}</span>` : ''}
                ${onlyTag}
            </div>
            <div class="wb-entry-preview${expanded ? ' wb-entry-preview-full' : ''}">${expanded ? (wbEscape(rawContent.trim()) || '（这条还没有内容）') : wbEscape(preview)}</div>
        </div>
        ${sideControl}
        <span class="wb-entry-arrow">›</span>
    `;
    wbAttachDragHandle(row);
    return row;
}

/** 多选模式下给每一行前面塞一个拖动把手（平时不出现，免得干扰点开条目） */
function wbAttachDragHandle(row) {
    if (!isWorldBookMultiSelectMode) return;
    row.insertAdjacentHTML('afterbegin', `
        <span class="wb-drag-handle" aria-label="按住拖动排序">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M5 9h14M5 15h14"></path>
            </svg>
        </span>
    `);
}

/* ---------- 查看模式：条目内容摊成一张大卡片 ---------- */

let wbEntryCardEl = null;
let wbEntryCardEsc = null;

function closeWorldBookEntryCard() {
    const ov = wbEntryCardEl;
    if (!ov) return;
    wbEntryCardEl = null;
    if (wbEntryCardEsc) { document.removeEventListener('keydown', wbEntryCardEsc); wbEntryCardEsc = null; }
    ov.classList.add('closing');
    ov.classList.remove('show');
    setTimeout(() => { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 220);
}

/** 点条目时浮一张大卡片出来，纸面质感跟手账本同色系，内容整段读得完 */
function openWorldBookEntryCard(item) {
    closeWorldBookEntryCard();

    const body = String(item.content || '').trim();
    const cat = String(item.category || '').trim();
    const keys = String(item.keys || item.keysSecondary || '').trim();

    const ov = document.createElement('div');
    ov.className = 'wb-entry-card-overlay';
    ov.innerHTML = `
        <div class="wb-entry-card" role="dialog" aria-label="${wbEscape(item.name)}">
            <div class="wb-entry-card-head">
                <div class="wb-entry-card-title">${wbEscape(item.name)}</div>
                ${cat ? `<span class="wb-entry-card-cat">${wbEscape(cat)}</span>` : ''}
                <button type="button" class="wb-entry-card-close" aria-label="关闭">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>
                </button>
            </div>
            <div class="wb-entry-card-body">${body ? wbEscape(body) : '<span class="wb-entry-card-empty">这条还没有内容</span>'}</div>
            ${keys ? `<div class="wb-entry-card-foot"><span>关键词</span>${wbEscape(keys)}</div>` : ''}
        </div>
    `;
    document.body.appendChild(ov);
    wbEntryCardEl = ov;

    // 下一帧再挂 .show：先有起点姿态，transform/opacity 才有得动
    requestAnimationFrame(() => ov.classList.add('show'));

    ov.addEventListener('click', (e) => {
        if (e.target === ov || e.target.closest('.wb-entry-card-close')) closeWorldBookEntryCard();
    });
    wbEntryCardEsc = (e) => { if (e.key === 'Escape') closeWorldBookEntryCard(); };
    document.addEventListener('keydown', wbEntryCardEsc);
}

// 条目编辑页：按注入位置/概率开关显示或隐藏对应字段
function wbToggleEntryFormSections() {
    const pos = document.querySelector('input[name="world-book-position"]:checked');
    const isChat = pos && pos.value === '4';
    const depthGroup = document.getElementById('wb-depth-group');
    const roleGroup = document.getElementById('wb-role-group');
    if (depthGroup) depthGroup.style.display = isChat ? 'block' : 'none';
    if (roleGroup) roleGroup.style.display = isChat ? 'block' : 'none';
    const probToggle = document.getElementById('world-book-prob-toggle');
    const probGroup = document.getElementById('wb-prob-group');
    if (probGroup) probGroup.style.display = (probToggle && probToggle.checked) ? 'block' : 'none';
}

/* ---------- 条目级「仅限角色 / 群」 ---------- */

/** 'char:13' → 角色名；找不到人时给个能看懂的占位 */
function wbOwnerDisplayName(key) {
    const s = String(key || '');
    const cut = s.indexOf(':');
    const kind = cut >= 0 ? s.slice(0, cut) : 'char';
    const id = cut >= 0 ? s.slice(cut + 1) : s;
    const list = kind === 'group' ? (db.groups || []) : (db.characters || []);
    const found = list.find(o => o && String(o.id) === id);
    return found ? (found.name || '未命名') : ('已删除的' + (kind === 'group' ? '群' : '角色'));
}

/** 把当前草稿写到编辑页的那个按钮上 */
function wbSyncOnlyOwnersButton() {
    const btn = document.getElementById('world-book-only-owners-btn');
    if (!btn) return;
    const ids = wbOnlyOwnersDraft || [];
    if (!ids.length) {
        btn.textContent = '全体角色和群（不限制）';
        btn.classList.remove('has-value');
        return;
    }
    const names = ids.slice(0, 3).map(wbOwnerDisplayName);
    btn.textContent = '仅限：' + names.join('、') + (ids.length > 3 ? ` 等 ${ids.length} 个` : '');
    btn.classList.add('has-value');
}

/** 选「仅限谁」：勾角色 / 群，可多选；一个都不勾＝不限制 */
function wbOpenOnlyOwnersPicker() {
    const owners = [];
    (db.characters || []).forEach(c => {
        if (c && c.id !== undefined && c.id !== null) owners.push({ key: 'char:' + c.id, name: c.name || '未命名角色', tag: '角色' });
    });
    (db.groups || []).forEach(g => {
        if (g && g.id !== undefined && g.id !== null) owners.push({ key: 'group:' + g.id, name: g.name || '未命名群', tag: '群' });
    });
    if (!owners.length) {
        showToast('还没有角色和群');
        return;
    }
    const overlay = document.createElement('div');
    overlay.className = 'wb-prompt-overlay';
    overlay.innerHTML = `
        <div class="wb-prompt-card wb-owner-pick-card" role="dialog" aria-label="仅限角色和群">
            <div class="wb-prompt-title">仅限角色 / 群</div>
            <div class="wb-owner-pick-hint">勾上谁，这条就只给谁用；一个都不勾＝全体角色和群都能用。</div>
            <div class="wb-owner-pick-list">
                ${owners.map(o => `
                    <label class="wb-owner-pick-row">
                        <input type="checkbox" value="${wbEscape(o.key)}">
                        <span class="wb-owner-pick-name">${wbEscape(o.name)}</span>
                        <span class="wb-owner-pick-tag">${o.tag}</span>
                    </label>
                `).join('')}
            </div>
            <div class="wb-owner-pick-quick">
                <button type="button" class="wb-owner-pick-clear">清空勾选（恢复不限制）</button>
            </div>
            <div class="wb-prompt-actions">
                <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                <button type="button" class="wb-prompt-btn wb-prompt-ok">确定</button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    const boxes = Array.from(overlay.querySelectorAll('.wb-owner-pick-row input'));
    const draftSet = new Set(wbOnlyOwnersDraft || []);
    boxes.forEach(b => { b.checked = draftSet.has(b.value); });

    let done = false;
    const finish = (apply) => {
        if (done) return;
        done = true;
        if (apply) {
            wbOnlyOwnersDraft = boxes.filter(b => b.checked).map(b => b.value);
            wbSyncOnlyOwnersButton();
        }
        overlay.remove();
    };
    overlay.querySelector('.wb-owner-pick-clear').addEventListener('click', () => {
        boxes.forEach(b => { b.checked = false; });
    });
    overlay.querySelector('.wb-prompt-cancel').addEventListener('click', () => finish(false));
    overlay.querySelector('.wb-prompt-ok').addEventListener('click', () => finish(true));
    overlay.addEventListener('click', e => {
        if (e.target === overlay) finish(false);
    });
}

/** 打开条目的编辑页 */
function openWorldBookEditor(item) {
    currentEditingWorldBookId = item.id;
    const worldBookIdInput = document.getElementById('world-book-id');
    const worldBookNameInput = document.getElementById('world-book-name');
    const worldBookContentInput = document.getElementById('world-book-content');
    worldBookIdInput.value = item.id;
    worldBookNameInput.value = item.name;
    worldBookContentInput.value = item.content;
    document.getElementById('world-book-category').value = item.category || '';
    document.getElementById('world-book-keys').value = item.keys || '';
    document.getElementById('world-book-keys-secondary').value = item.keysSecondary || '';
    document.getElementById('world-book-selective-logic').value = String(item.selectiveLogic === undefined ? 0 : item.selectiveLogic);
    document.getElementById('world-book-constant').checked = !!item.constant;
    document.getElementById('world-book-prob-toggle').checked = !!item.useProbability;
    document.getElementById('world-book-probability').value = item.probability !== undefined ? item.probability : 100;
    document.getElementById('world-book-priority').value = item.priority || 'medium';
    const wbTypeSelect = document.getElementById('world-book-wbtype');
    if (wbTypeSelect) {
        const t = item.wbType || (item.entryType === 'jailbreak' ? 'jailbreak' : 'normal');
        wbTypeSelect.value = t;
        if (!wbTypeSelect.value) wbTypeSelect.value = 'normal';
    }
    const wbChannelSelect = document.getElementById('world-book-channel');
    if (wbChannelSelect) {
        const ch = (item.channel === 'online' || item.channel === 'offline') ? item.channel : 'all';
        wbChannelSelect.value = ch;
    }
    const wbChatScopeSelect = document.getElementById('world-book-chat-scope');
    if (wbChatScopeSelect) {
        const cs = (item.chatScope === 'private' || item.chatScope === 'group') ? item.chatScope : 'all';
        wbChatScopeSelect.value = cs;
    }

    // 位置：0 系统提示词区 / 4 插入聊天记录
    const posNum = (typeof wbToNum === 'function') ? wbToNum(item.position, 0) : (parseInt(item.position, 10) || 0);
    const positionValue = posNum === 4 ? '4' : '0';
    const positionRadio = document.querySelector(`input[name="world-book-position"][value="${positionValue}"]`);
    if (positionRadio) positionRadio.checked = true;

    document.getElementById('world-book-depth').value = item.depth !== undefined ? item.depth : 4;
    document.getElementById('world-book-role').value = String(item.role === undefined ? 0 : item.role);
    document.getElementById('world-book-order').value = item.order !== undefined ? item.order : 100;
    document.getElementById('world-book-scan-depth').value = item.scanDepth == null ? '' : item.scanDepth;
    document.getElementById('world-book-case').checked = !!item.caseSensitive;
    document.getElementById('world-book-whole-words').checked = item.matchWholeWords !== false;
    document.getElementById('world-book-group').value = item.group || '';
    document.getElementById('world-book-group-weight').value = item.groupWeight !== undefined ? item.groupWeight : 100;
    document.getElementById('world-book-group-override').checked = !!item.groupOverride;
    document.getElementById('world-book-sticky').value = item.sticky !== undefined ? item.sticky : 0;
    document.getElementById('world-book-cooldown').value = item.cooldown !== undefined ? item.cooldown : 0;
    document.getElementById('world-book-delay').value = item.delay !== undefined ? item.delay : 0;
    document.getElementById('world-book-exclude-recursion').checked = !!item.excludeRecursion;
    document.getElementById('world-book-prevent-recursion').checked = !!item.preventRecursion;
    document.getElementById('world-book-delay-until-recursion').checked = !!item.delayUntilRecursion;

    wbOnlyOwnersDraft = Array.isArray(item.onlyOwners) ? item.onlyOwners.slice() : [];
    wbSyncOnlyOwnersButton();

    if (typeof wbToggleEntryFormSections === 'function') wbToggleEntryFormSections();

    switchScreen('edit-world-book-screen');
}

function renderCategorizedWorldBookList(container, books, selectedIds, idPrefix) {
    container.innerHTML = '';
    // 仅显示条目，不显示文件夹
    const entries = books.filter(b => b.type === 'entry');
    
    if (!entries || entries.length === 0) {
        container.innerHTML = '<li style="color: #888; text-align: center; padding: 15px;">暂无世界书条目</li>';
        return;
    }

    const groupedBooks = entries.reduce((acc, book) => {
        const category = book.category || '未分类';
        if (!acc[category]) {
            acc[category] = [];
        }
        acc[category].push(book);
        return acc;
    }, {});

    const sortedCategories = Object.keys(groupedBooks).sort((a, b) => {
        if (a === '未分类') return 1;
        if (b === '未分类') return -1;
        return a.localeCompare(b);
    });

    sortedCategories.forEach(category => {
        const categoryBooks = groupedBooks[category];
        const allInCategorySelected = categoryBooks.every(book => selectedIds.includes(book.id));

        const groupEl = document.createElement('div');
        groupEl.className = 'world-book-category-group';

        groupEl.innerHTML = `
            <div class="world-book-category-header">
                <input type="checkbox" class="category-checkbox" ${allInCategorySelected ? 'checked' : ''}>
                <span class="category-name">${category}</span>
                <span class="category-arrow">▼</span>
            </div>
            <ul class="world-book-items-list">
                ${categoryBooks.map(book => {
                    const isChecked = selectedIds.includes(book.id);
                    return `
                        <li class="world-book-select-item">
                            <input type="checkbox" class="item-checkbox" id="${idPrefix}-${book.id}" value="${book.id}" ${isChecked ? 'checked' : ''}>
                            <label for="${idPrefix}-${book.id}">${book.name}</label>
                        </li>
                    `;
                }).join('')}
            </ul>
        `;
        container.appendChild(groupEl);
    });

    container.querySelectorAll('.world-book-category-header').forEach(header => {
        header.addEventListener('click', (e) => {
            if (e.target.type === 'checkbox') return; 
            const group = header.closest('.world-book-category-group');
            group.classList.toggle('open');
        });
    });

    container.querySelectorAll('.category-checkbox').forEach(checkbox => {
        checkbox.addEventListener('change', (e) => {
            const group = e.target.closest('.world-book-category-group');
            const itemCheckboxes = group.querySelectorAll('.item-checkbox');
            itemCheckboxes.forEach(itemCb => {
                itemCb.checked = e.target.checked;
            });
        });
    });

    container.querySelectorAll('.item-checkbox').forEach(checkbox => {
        checkbox.addEventListener('change', (e) => {
            const group = e.target.closest('.world-book-category-group');
            const categoryCheckbox = group.querySelector('.category-checkbox');
            const allItems = group.querySelectorAll('.item-checkbox');
            const allChecked = Array.from(allItems).every(item => item.checked);
            categoryCheckbox.checked = allChecked;
        });
    });
}

// --- 全屏世界书选择器逻辑 ---
let selectorPathStack = [{ id: null, name: '根目录' }];
let tempSelectedWbIds = new Set();

// 全局世界书条目始终绑定所有角色/群组：保存选择时强制并入，防止被选择器保存操作挤掉
function mergeGlobalWbEntryIds(ids) {
    const merged = new Set(ids || []);
    db.worldBooks.forEach(wb => {
        if (wb && wb.type === 'folder' && wb.global) {
            getFolderEntryIds(wb.id).forEach(id => merged.add(id));
        }
    });
    return Array.from(merged);
}

function openWorldBookSelector(initialSelectedIds) {
    selectorPathStack = [{ id: null, name: '根目录' }];
    tempSelectedWbIds = new Set(initialSelectedIds || []);
    
    document.getElementById('world-book-selection-modal').classList.add('visible');
    renderWorldBookSelectorList();
}

function closeWorldBookSelector() {
    document.getElementById('world-book-selection-modal').classList.remove('visible');
}

function renderWorldBookSelectorList() {
    const container = document.getElementById('world-book-selection-list');
    const currentFolder = selectorPathStack[selectorPathStack.length - 1];
    
    // 更新面包屑
    const breadcrumb = document.getElementById('wb-selector-breadcrumb');
    const backBtn = document.getElementById('wb-selector-back-folder-btn');
    const currentName = document.getElementById('wb-selector-current-folder-name');
    
    if (selectorPathStack.length > 1) {
        breadcrumb.style.display = 'flex';
        backBtn.style.display = 'flex';
        currentName.textContent = currentFolder.name;
    } else {
        // 根目录不显示面包屑（既没有「根目录」这几个字，也不再有多余的分隔线）
        breadcrumb.style.display = 'none';
        backBtn.style.display = 'none';
        currentName.textContent = '';
    }

    // 过滤当前层级内容：根目录只显示世界书文件（文件夹），条目一律进入文件内部再勾选
    const currentItems = db.worldBooks.filter(item => {
        if (currentFolder.id === null) {
            return !item.parentId && item.type === 'folder';
        }
        return item.parentId === currentFolder.id;
    });

    container.innerHTML = '';

    if (currentItems.length === 0) {
        container.innerHTML = '<div class="wb-selector-empty">文件夹为空</div>';
        return;
    }

    // 递归收集文件夹内所有条目 id（用于全选/半选判断）
    const getAllChildEntries = (folderId) => {
        let entries = [];
        db.worldBooks.forEach(wb => {
            if (wb.parentId === folderId) {
                if (wb.type === 'entry') entries.push(wb.id);
                else if (wb.type === 'folder') entries = entries.concat(getAllChildEntries(wb.id));
            }
        });
        return entries;
    };

    // 根目录：全局世界书置顶展示（全局书自动绑定所有角色/群组，此处不可选择或修改）
    const sortedItems = (currentFolder.id === null && currentItems.length > 0)
        ? [...currentItems].sort((a, b) => ((b.global === true) ? 1 : 0) - ((a.global === true) ? 1 : 0))
        : currentItems;

    sortedItems.forEach(item => {
        const row = document.createElement('div');
        row.className = 'wb-selector-row';

        const isFolder = item.type === 'folder';
        const isGlobalBook = isFolder && item.global === true;

        let iconSvg = '';
        if (isFolder) {
            iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 16 16" fill="currentColor"><path d="M.54 3.87.5 3a2 2 0 0 1 2-2h3.672a2 2 0 0 1 1.414.586l.828.828A2 2 0 0 0 9.828 3h3.982a2 2 0 0 1 1.992 2.181l-.637 7A2 2 0 0 1 13.174 14H2.826a2 2 0 0 1-1.991-1.819l-.637-7a1.99 1.99 0 0 1 .342-1.31zM2.19 4a1 1 0 0 0-.996 1.09l.637 7a1 1 0 0 0 .995.91h10.348a1 1 0 0 0 .995-.91l.637-7A1 1 0 0 0 13.81 4H2.19zm4.69-1.707A1 1 0 0 0 6.172 2H2.5a1 1 0 0 0-1 .981l.006.139C1.72 3.042 1.95 3 2.19 3h5.396l-.707-.707z"/></svg>`;
        } else {
            iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 16 16" fill="currentColor"><path d="M14 1a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1h12zM2 0a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V2a2 2 0 0 0-2-2H2z"/><path d="M6 11.5a.5.5 0 0 1 .5-.5h3a.5.5 0 0 1 0 1h-3a.5.5 0 0 1-.5-.5zm-2-3a.5.5 0 0 1 .5-.5h7a.5.5 0 0 1 0 1h-7a.5.5 0 0 1-.5-.5zm-2-3a.5.5 0 0 1 .5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5z"/></svg>`;
        }

        // 右侧控件：全局书无开关（不可动）；其余为滑动开关
        let rightContent = '';
        if (isGlobalBook) {
            rightContent = `
                <span class="wb-selector-global-badge">全局</span>
                <div class="wb-selector-arrow"></div>
            `;
        } else {
            let isOn;
            if (isFolder) {
                const childEntryIds = getAllChildEntries(item.id);
                isOn = childEntryIds.length > 0 && childEntryIds.every(id => tempSelectedWbIds.has(id));
            } else {
                isOn = tempSelectedWbIds.has(item.id);
            }
            rightContent = `
                <button type="button" class="wb-entry-switch${isOn ? ' on' : ''}" data-role="wb-select-switch"><span class="wb-entry-switch-knob"></span></button>
                ${isFolder ? '<div class="wb-selector-arrow"></div>' : ''}
            `;
        }

        row.innerHTML = `
            <div class="wb-selector-icon">${iconSvg}</div>
            <div class="wb-selector-name">${item.name}</div>
            ${rightContent}
        `;
        if (isGlobalBook) row.classList.add('is-global-row');

        row.addEventListener('click', (e) => {
            // 全局世界书：不可在此选择/修改
            if (isGlobalBook) return;

            const switchEl = e.target.closest('.wb-entry-switch');
            if (isFolder) {
                if (switchEl) {
                    // 开关：整本世界书全部条目一起开/关
                    const childEntryIds = getAllChildEntries(item.id);
                    const turningOn = !switchEl.classList.contains('on');
                    childEntryIds.forEach(id => {
                        if (turningOn) tempSelectedWbIds.add(id);
                        else tempSelectedWbIds.delete(id);
                    });
                    switchEl.classList.toggle('on', turningOn);
                } else {
                    // 点击其他区域进入该世界书
                    selectorPathStack.push({ id: item.id, name: item.name });
                    renderWorldBookSelectorList();
                }
            } else {
                // 条目：点击行切换该条目的开关
                const turningOn = !tempSelectedWbIds.has(item.id);
                if (turningOn) tempSelectedWbIds.add(item.id);
                else tempSelectedWbIds.delete(item.id);
                const sw = row.querySelector('.wb-entry-switch');
                if (sw) sw.classList.toggle('on', turningOn);
            }
        });

        container.appendChild(row);
    });
}

// 绑定选择器事件
function bindWbSelectorDom() {
    const backBtn = document.getElementById('wb-selector-back-folder-btn');
    if (backBtn) {
        backBtn.addEventListener('click', () => {
            if (selectorPathStack.length > 1) {
                selectorPathStack.pop();
                renderWorldBookSelectorList();
            }
        });
    }

    const cancelBtn = document.getElementById('cancel-world-book-selection-btn');
    if (cancelBtn) {
        cancelBtn.addEventListener('click', closeWorldBookSelector);
    }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindWbSelectorDom);
else bindWbSelectorDom();

/* ============================================================
   第三次改造：书内「设定」页 / 内容三件套（导入·展开·清空）/ 长按拖动排序
   ============================================================ */

/** 书内「设定」页：这本书自己的设置，一行一项，样式沿用条目行 */
function renderWbBookSettings(container, folder) {
    const entryCount = wbCollectEntriesDeep(folder.id).length;
    const coverText = folder.cover ? '自定义' : '默认';
    const globalOn = !!folder.global;
    const enabledOn = folder.enabled !== false;
    // 浓缩过的条目留着原文，才给「撤销上一次浓缩」这一行
    const condensedCount = wbCollectEntriesDeep(folder.id).filter(e => typeof e._wbPrev === 'string').length;
    // 书级四项：适用模式 / 备注 / 全书优先级 / 递归扫描
    const modeText = folder.channel === 'online' ? '仅线上' : (folder.channel === 'offline' ? '仅线下' : '全部');
    const noteText = String(folder.note || '').trim();
    const noteShort = noteText
        ? (noteText.length > 12 ? noteText.slice(0, 12) + '…' : noteText)
        : '未填写';
    const bookPriority = folder.priority === 'fixed' ? '最高'
        : folder.priority === 'high' ? '高'
        : folder.priority === 'low' ? '低'
        : folder.priority === 'medium' ? '中'
        : '未设置';
    const recursionOn = folder.recursion === true;
    const recursionSteps = (folder.maxRecursionSteps === undefined || folder.maxRecursionSteps === null)
        ? 3 : folder.maxRecursionSteps;

    container.innerHTML = `
        <div class="wb-setting-row" data-act="name">
            <span class="wb-setting-label">名称</span>
            <span class="wb-setting-value">${wbEscape(folder.name || '')}</span>
        </div>
        <div class="wb-setting-row" data-act="cover">
            <span class="wb-setting-label">封面</span>
            <span class="wb-setting-value">${coverText}</span>
        </div>
        <div class="wb-setting-row" data-act="note">
            <span class="wb-setting-label">备注</span>
            <span class="wb-setting-value">${wbEscape(noteShort)}</span>
        </div>
        <div class="wb-setting-row" data-act="global">
            <span class="wb-setting-label">全局世界书</span>
            <span class="wb-setting-switch${globalOn ? ' on' : ''}" role="switch" aria-checked="${globalOn}"></span>
        </div>
        <div class="wb-setting-row" data-act="enabled">
            <span class="wb-setting-label">启用这本书</span>
            <span class="wb-setting-switch${enabledOn ? ' on' : ''}" role="switch" aria-checked="${enabledOn}"></span>
        </div>
        <div class="wb-setting-row" data-act="mode">
            <span class="wb-setting-label">适用模式</span>
            <span class="wb-setting-value">${modeText}</span>
        </div>
        <div class="wb-setting-row" data-act="priority">
            <span class="wb-setting-label">全书优先级</span>
            <span class="wb-setting-value">${bookPriority}</span>
        </div>
        <div class="wb-setting-row" data-act="recursion">
            <span class="wb-setting-label">递归扫描</span>
            <span class="wb-setting-switch${recursionOn ? ' on' : ''}" role="switch" aria-checked="${recursionOn}"></span>
        </div>
        <div class="wb-setting-row" data-act="recursion-steps">
            <span class="wb-setting-label">最大递归轮数</span>
            <span class="wb-setting-value">${recursionSteps} 轮</span>
        </div>
        <div class="wb-setting-row" data-act="export">
            <span class="wb-setting-label">导出世界书 JSON</span>
            <span class="wb-setting-value">${entryCount} 个条目</span>
        </div>
        <div class="wb-setting-row" data-act="report">
            <span class="wb-setting-label">注入明细</span>
            <span class="wb-setting-value">看字数与 token</span>
        </div>
        <div class="wb-setting-row" data-act="condense">
            <span class="wb-setting-label">AI 浓缩整理</span>
            <span class="wb-setting-value">把长条目写短</span>
        </div>
        ${condensedCount ? `
        <div class="wb-setting-row" data-act="undo-condense">
            <span class="wb-setting-label">撤销上一次浓缩</span>
            <span class="wb-setting-value">${condensedCount} 条可还原</span>
        </div>` : ''}
        <div class="wb-setting-row is-danger" data-act="delete">
            <span class="wb-setting-label">删除这本书</span>
            <span class="wb-setting-value">含 ${entryCount} 个条目</span>
        </div>
    `;
}

/** 删掉一本书连它下面所有层级的条目（角色/群组那边也一起解绑） */
async function wbDeleteFolderDeep(folderId) {
    const allIds = new Set([folderId]);
    const walk = (pid) => {
        db.worldBooks.forEach(item => {
            if (item && item.parentId === pid) {
                allIds.add(item.id);
                if (item.type === 'folder') walk(item.id);
            }
        });
    };
    walk(folderId);

    const finalIds = Array.from(allIds);
    try { await dexieDB.worldBooks.bulkDelete(finalIds); } catch (e) { console.error('世界书删除失败:', e); }
    db.worldBooks = db.worldBooks.filter(w => !allIds.has(w.id));
    (db.characters || []).forEach(c => {
        if (c.worldBookIds) c.worldBookIds = c.worldBookIds.filter(id => !allIds.has(id));
    });
    (db.groups || []).forEach(g => {
        if (g.worldBookIds) g.worldBookIds = g.worldBookIds.filter(id => !allIds.has(id));
    });
    await saveData();

    wbPathStack = wbPathStack.filter(p => p.id === null || db.worldBooks.some(w => w.id === p.id));
    if (!wbPathStack.length) wbPathStack = [{ id: null, name: '世界书' }];
    return finalIds.length;
}

/** 书内「设定」页的行点击 */
async function wbHandleSettingRow(act, folder) {
    if (!folder || !folder.id) return;

    if (act === 'name') {
        const next = await wbAskName('修改名称', '请输入世界书名称', folder.name || '');
        if (next === null || next === undefined) return;
        const name = String(next).trim();
        if (!name) return;
        folder.name = name;
        folder.updatedAt = Date.now();
        await saveData();
        const top = wbPathStack[wbPathStack.length - 1];
        if (top && top.id === folder.id) top.name = name;
        renderWorldBookList();
        showToast('名称已保存');
        return;
    }

    if (act === 'cover') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.addEventListener('change', async () => {
            const file = input.files && input.files[0];
            if (!file) return;
            try {
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = reject;
                    reader.readAsDataURL(file);
                });
                folder.cover = dataUrl;
                folder.updatedAt = Date.now();
                await saveData();
                renderWorldBookList();
                showToast('封面已保存');
            } catch (err) {
                showToast('封面读取失败');
            }
        });
        input.click();
        return;
    }

    if (act === 'global') {
        const turningOn = !folder.global;
        folder.global = turningOn;
        if (!folder.global) folder.global = undefined;
        await saveData();
        if (turningOn) await bindGlobalFolderToAll(folder.id);
        else await unbindGlobalFolderFromAll(folder.id);
        renderWorldBookList();
        showToast(turningOn ? '已设为全局世界书' : '已取消全局');
        return;
    }

    if (act === 'enabled') {
        folder.enabled = folder.enabled === false ? true : false;
        folder.updatedAt = Date.now();
        await saveData();
        renderWorldBookList();
        showToast(folder.enabled === false ? '这本书已停用' : '这本书已启用');
        return;
    }

    if (act === 'note') {
        const next = await wbAskName('备注', '只给自己看的备忘，不会发给 AI', folder.note || '');
        if (next === null || next === undefined) return;
        folder.note = String(next).trim();
        folder.updatedAt = Date.now();
        await saveData();
        renderWorldBookList();
        showToast('备注已保存');
        return;
    }

    if (act === 'mode') {
        const cur = (folder.channel === 'online' || folder.channel === 'offline') ? folder.channel : 'all';
        const picked = await wbAskChoice('适用模式', [
            { value: 'all', label: '全部（线上 + 线下）' },
            { value: 'online', label: '仅线上聊天' },
            { value: 'offline', label: '仅线下面对面' }
        ], cur);
        if (picked === null) return;
        folder.channel = picked === 'online' || picked === 'offline' ? picked : 'all';
        folder.updatedAt = Date.now();
        await saveData();
        renderWorldBookList();
        showToast(folder.channel === 'all' ? '全书适用线上与线下' : (folder.channel === 'online' ? '这本书只在线上生效' : '这本书只在线下生效'));
        return;
    }

    if (act === 'priority') {
        const picked = await wbAskChoice('全书优先级', [
            { value: 'fixed', label: '最高' },
            { value: 'high', label: '高' },
            { value: 'medium', label: '中' },
            { value: 'low', label: '低' }
        ], folder.priority || 'medium');
        if (picked === null) return;
        const list = wbCollectEntriesDeep(folder.id);
        list.forEach(e => { e.priority = picked; });
        folder.priority = picked;
        folder.updatedAt = Date.now();
        await saveData();
        renderWorldBookList();
        showToast(`已把 ${list.length} 条设为「${picked === 'fixed' ? '最高' : picked === 'high' ? '高' : picked === 'low' ? '低' : '中'}」`);
        return;
    }

    if (act === 'recursion') {
        folder.recursion = folder.recursion === true ? false : true;
        if (folder.maxRecursionSteps === undefined || folder.maxRecursionSteps === null) folder.maxRecursionSteps = 3;
        folder.updatedAt = Date.now();
        await saveData();
        renderWorldBookList();
        showToast(folder.recursion ? '已开启递归扫描' : '已关闭递归扫描');
        return;
    }

    if (act === 'recursion-steps') {
        const cur = (folder.maxRecursionSteps === undefined || folder.maxRecursionSteps === null) ? 3 : folder.maxRecursionSteps;
        const next = await wbAskName('最大递归轮数', '1 到 10，默认 3', String(cur));
        if (next === null || next === undefined) return;
        const n = parseInt(String(next).trim(), 10);
        if (!Number.isFinite(n)) { showToast('请输入数字'); return; }
        folder.maxRecursionSteps = Math.min(10, Math.max(1, n));
        if (folder.recursion !== true) {
            folder.recursion = true;
            showToast(`已设为 ${folder.maxRecursionSteps} 轮，并开启递归扫描`);
        } else {
            showToast(`最大递归 ${folder.maxRecursionSteps} 轮`);
        }
        folder.updatedAt = Date.now();
        await saveData();
        renderWorldBookList();
        return;
    }

    if (act === 'export') {
        wbExportCurrentBook();
        return;
    }

    if (act === 'report') {
        wbOpenTokenReport(folder.id);
        return;
    }

    if (act === 'condense') {
        wbOpenCondensePanel(folder.id);
        return;
    }

    if (act === 'undo-condense') {
        await wbUndoCondense(folder.id);
        return;
    }

    if (act === 'delete') {
        const count = wbCollectEntriesDeep(folder.id).length;
        const ok = await wbAskConfirm('删除世界书', `确定要删除「${folder.name}」吗？里面的 ${count} 个条目会一起删掉，不可恢复。`, '删除');
        if (!ok) return;
        const removed = await wbDeleteFolderDeep(folder.id);
        exitWorldBookMultiSelectMode();
        renderWorldBookList();
        showToast(`已删除 ${removed} 项`);
    }
}

/* ---------- 条目内容三件套：导入文件 / 展开编辑 / 清空 ---------- */

/** 把文件读成文本（txt/md 直接读，json 也当文本塞进去，不解析） */
function wbReadTextFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsText(file);
    });
}

/** 全屏展开编辑当前条目内容 */
function wbOpenExpandEditor() {
    const src = document.getElementById('world-book-content');
    const ov = document.getElementById('wb-expand-overlay');
    const ta = document.getElementById('wb-expand-textarea');
    const title = document.getElementById('wb-expand-title');
    if (!src || !ov || !ta) return;
    const nameInput = document.getElementById('world-book-name');
    if (title) title.textContent = (nameInput && nameInput.value.trim()) || '编辑内容';
    ta.value = src.value;
    wbExpandOrigin = src.value;
    ov.classList.add('show');
    setTimeout(() => ta.focus(), 30);
}

function wbCloseExpandEditor(apply) {
    const src = document.getElementById('world-book-content');
    const ov = document.getElementById('wb-expand-overlay');
    const ta = document.getElementById('wb-expand-textarea');
    if (!ov) return;
    if (apply && src && ta) src.value = ta.value;
    if (!apply && src && ta) src.value = wbExpandOrigin;
    ov.classList.remove('show');
}

let wbExpandOrigin = '';

/* ---------- 长按拖动排序（多选模式下按住左侧把手） ---------- */

function wbSetupDragSort(container) {
    let dragRow = null;
    let activePointer = null;

    const rowsOf = () => Array.from(container.querySelectorAll('.wb-item-card'));

    const finishDrag = async () => {
        if (!dragRow) return;
        const row = dragRow;
        dragRow = null;
        activePointer = null;
        row.classList.remove('is-dragging');
        container.classList.remove('is-sorting');

        const ids = rowsOf().map(el => el.dataset.id).filter(Boolean);
        ids.forEach((id, i) => {
            const item = db.worldBooks.find(w => w && w.id === id);
            if (item) item.wbOrder = i;
        });
        // 手排过顺序了：把「按最近更新排序」拨回默认，否则松手看见的还是老样子
        if (wbSortMode === 'recent') {
            wbSortMode = 'default';
            try { localStorage.setItem('mie_wb_sort_mode', 'default'); } catch (e) {}
            const mi = document.getElementById('wb-menu-sort-recent');
            if (mi) mi.textContent = '按最近更新排序';
        }
        try { await saveData(); } catch (e) { console.error('世界书排序保存失败:', e); }
        showToast('顺序已保存');
    };

    container.addEventListener('pointerdown', (e) => {
        const handle = e.target.closest('.wb-drag-handle');
        if (!handle) return;
        const row = handle.closest('.wb-item-card');
        if (!row) return;
        dragRow = row;
        activePointer = e.pointerId;
        row.classList.add('is-dragging');
        container.classList.add('is-sorting');
        try { handle.setPointerCapture(e.pointerId); } catch (err) {}
    });

    container.addEventListener('pointermove', (e) => {
        if (!dragRow || activePointer !== e.pointerId) return;
        e.preventDefault();
        const y = e.clientY;
        const rows = rowsOf().filter(el => el !== dragRow);
        let next = null;
        for (const el of rows) {
            const r = el.getBoundingClientRect();
            if (y < r.top + r.height / 2) { next = el; break; }
        }
        if (next) {
            if (dragRow.nextElementSibling !== next) container.insertBefore(dragRow, next);
        } else {
            const last = rows[rows.length - 1];
            if (last && dragRow !== last && dragRow.nextElementSibling !== last.nextElementSibling) {
                container.appendChild(dragRow);
            }
        }
    });

    container.addEventListener('pointerup', (e) => {
        if (!dragRow || activePointer !== e.pointerId) return;
        finishDrag();
    });

    container.addEventListener('pointercancel', () => {
        if (!dragRow) return;
        const row = dragRow;
        dragRow = null;
        activePointer = null;
        row.classList.remove('is-dragging');
        container.classList.remove('is-sorting');
    });
}

/* ---------- 注入明细：这本书到底吃多少 token ---------- */

/** 粗估 token：中文按 1.5 token/字，其它按 0.35，只用来横向比较哪条太肥 */
function wbEstimateTokens(text) {
    const s = String(text || '');
    let cjk = 0, other = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        const isCjk = (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3040 && c <= 0x30ff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0x3400 && c <= 0x4dbf);
        if (isCjk) cjk++; else other++;
    }
    return Math.round(cjk * 1.5 + other * 0.35);
}

function wbBuildTokenReport(folderId) {
    const entries = wbCollectEntriesDeep(folderId);
    const rows = entries.map(entry => {
        const text = String(entry.content || '');
        let kind = 'key';
        if (wbToNum(entry.position, 0) === 4) kind = 'depth';
        else if (entry.constant) kind = 'const';
        return {
            id: entry.id,
            name: entry.name || '未命名',
            chars: text.length,
            tokens: wbEstimateTokens(text),
            kind
        };
    });
    rows.sort((a, b) => (b.tokens - a.tokens) || (b.chars - a.chars));
    const sum = arr => arr.reduce((n, r) => n + r.tokens, 0);
    return {
        rows,
        total: sum(rows),
        chars: rows.reduce((n, r) => n + r.chars, 0),
        constTokens: sum(rows.filter(r => r.kind === 'const')),
        keyTokens: sum(rows.filter(r => r.kind === 'key')),
        depthTokens: sum(rows.filter(r => r.kind === 'depth'))
    };
}

function wbOpenTokenReport(folderId) {
    const report = wbBuildTokenReport(folderId);
    const kindName = { const: '常驻', key: '关键词', depth: '深度' };
    const fmt = n => Number(n || 0).toLocaleString('zh-CN');

    const overlay = document.createElement('div');
    overlay.className = 'wb-prompt-overlay';
    overlay.innerHTML = `
        <div class="wb-report-card">
            <div class="wb-report-head">
                <div class="wb-report-title">注入明细</div>
                <button type="button" class="wb-report-close" aria-label="关闭">✕</button>
            </div>
            <div class="wb-report-sum">
                <div class="wb-report-stat"><b>${fmt(report.rows.length)}</b><span>条目</span></div>
                <div class="wb-report-stat"><b>${fmt(report.chars)}</b><span>字数</span></div>
                <div class="wb-report-stat"><b>≈${fmt(report.total)}</b><span>tokens</span></div>
            </div>
            <div class="wb-report-split">常驻 ${fmt(report.constTokens)} · 关键词 ${fmt(report.keyTokens)} · 深度 ${fmt(report.depthTokens)}</div>
            <div class="wb-report-list">
                ${report.rows.length ? report.rows.map(r => `
                    <div class="wb-report-row">
                        <span class="wb-report-name">${wbEscape(r.name)}</span>
                        <span class="wb-report-kind">${kindName[r.kind] || '关键词'}</span>
                        <span class="wb-report-num">${fmt(r.chars)} 字 · ${fmt(r.tokens)}</span>
                    </div>
                `).join('') : '<div class="wb-report-row"><span class="wb-report-name">这本书还没有条目</span></div>'}
            </div>
            <div class="wb-report-note">按最坏情况算：关键词条目命中才算数，所以实际每轮只会用其中一部分；常驻那部分是每轮固定消耗。估算是中文 1.5 token/字、其他 0.35，跟真实计费会有偏差。</div>
        </div>
    `;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector('.wb-report-close').addEventListener('click', close);
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
}

/* ---------- AI 浓缩整理 ---------- */

async function wbCallAIText(system, user) {
    const api = (typeof db !== 'undefined' && db.apiSettings) || {};
    if (!api.url || !api.key || !api.model) throw new Error('还没配置 API');
    if (typeof buildChatApiRequest !== 'function' || typeof fetchAiResponse !== 'function') {
        throw new Error('这个版本没有可用的 AI 接口');
    }
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
    const { endpoint, headers, requestBody } = buildChatApiRequest(api, messages, { temperature: 0.4 });
    const text = await fetchAiResponse({ ...api, streamEnabled: false }, requestBody, headers, endpoint, false);
    return String(text || '').trim();
}

/** 把一条内容交给 AI 压短；返回压过的正文（失败抛错） */
function wbCondenseOneText(source) {
    const sys = '你是世界书编辑。把用户给的设定条目压短，保留全部专有名词、人名、地名、数字、时间线和因果关系等硬设定，删掉重复修辞与废话。只输出压缩后的正文，不要解释、不要加标题、不要用代码块。';
    const user = `把下面这条设定压缩到原来的一半左右，保留全部关键信息：\n\n${source}`;
    return wbCallAIText(sys, user).then(text => {
        let out = String(text || '').trim();
        out = out.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
        return out;
    });
}

/** 浓缩面板：勾条目 → 逐条压 → 原文留底可撤销 */
function wbOpenCondensePanel(folderId) {
    const all = wbCollectEntriesDeep(folderId).filter(e => String(e.content || '').trim());
    // HTML 条目里是标签和脚本，交给 AI 压容易压坏，直接不列出来
    const entries = all.filter(e => (e.wbType || 'normal') !== 'html');
    const skipped = all.length - entries.length;
    if (!entries.length) { showToast(skipped ? '这本书只有 HTML 条目，不参与浓缩' : '这本书还没有带内容的条目'); return; }

    const overlay = document.createElement('div');
    overlay.className = 'wb-prompt-overlay';
    overlay.innerHTML = `
        <div class="wb-report-card">
            <div class="wb-report-head">
                <div class="wb-report-title">AI 浓缩整理</div>
                <button type="button" class="wb-report-close" aria-label="关闭">✕</button>
            </div>
            <div class="wb-report-note" style="margin:0 0 8px;">勾选要压的条目，AI 会把内容写短，原文留底，事后能撤销。${skipped ? `HTML 条目 ${skipped} 条不参与，免得压坏代码。` : ''}</div>
            <div class="wb-report-list">
                ${entries.map(e => `
                    <label class="wb-condense-row">
                        <input type="checkbox" class="wb-condense-cb" data-id="${wbEscape(e.id)}" checked>
                        <span class="wb-condense-main">${wbEscape(e.name || '未命名')}</span>
                        <span class="wb-condense-num">${String(e.content || '').length} 字</span>
                    </label>
                `).join('')}
            </div>
            <div class="wb-prompt-actions" style="margin-top:12px;">
                <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                <button type="button" class="wb-prompt-btn wb-prompt-ok">开始浓缩</button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    const close = () => overlay.remove();
    overlay.querySelector('.wb-report-close').addEventListener('click', close);
    overlay.querySelector('.wb-prompt-cancel').addEventListener('click', close);
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

    const okBtn = overlay.querySelector('.wb-prompt-ok');
    okBtn.addEventListener('click', async () => {
        const ids = Array.from(overlay.querySelectorAll('.wb-condense-cb'))
            .filter(cb => cb.checked)
            .map(cb => cb.dataset.id);
        const picked = ids.map(id => db.worldBooks.find(w => w && w.id === id)).filter(Boolean);
        if (!picked.length) { showToast('先勾几条要压的'); return; }

        const api = (typeof db !== 'undefined' && db.apiSettings) || {};
        if (!api.url || !api.key || !api.model) { showToast('还没配置 API，先去设置里填'); return; }

        okBtn.disabled = true;
        const cancelBtn = overlay.querySelector('.wb-prompt-cancel');
        cancelBtn.disabled = true;
        let doneCount = 0;
        for (let i = 0; i < picked.length; i++) {
            const entry = picked[i];
            okBtn.textContent = `浓缩中 ${i + 1}/${picked.length}`;
            const src = String(entry.content || '').trim();
            try {
                const out = await wbCondenseOneText(src);
                if (out && out.length < src.length) {
                    entry._wbPrev = src;
                    entry.content = out;
                    entry.updatedAt = Date.now();
                    doneCount++;
                }
            } catch (err) {
                showToast((err && err.message ? err.message : '调用失败') + `，已停下（成功 ${doneCount} 条）`);
                break;
            }
        }
        if (doneCount) {
            wbTouchBookChain(folderId);
            await saveData();
            showToast(`已浓缩 ${doneCount} 条，可在设定页撤销`);
        } else if (!doneCount) {
            showToast('没有条目被改动');
        }
        close();
        renderWorldBookList();
    });
}

/** 撤销上一次浓缩：把留有原文的条目还原 */
async function wbUndoCondense(folderId) {
    const entries = wbCollectEntriesDeep(folderId).filter(e => typeof e._wbPrev === 'string');
    if (!entries.length) { showToast('没有可撤销的浓缩'); return; }
    const ok = await wbAskConfirm('撤销浓缩', `把 ${entries.length} 条还原成浓缩前的原文？`, '撤销');
    if (!ok) return;
    entries.forEach(e => {
        e.content = e._wbPrev;
        delete e._wbPrev;
        e.updatedAt = Date.now();
    });
    wbTouchBookChain(folderId);
    await saveData();
    renderWorldBookList();
    showToast(`已还原 ${entries.length} 条`);
}
