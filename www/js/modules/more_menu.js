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

    // 绑定状态栏管理界面的按钮事件
    const addStatusPresetBtn = document.getElementById('add-status-preset-btn');
    if (addStatusPresetBtn) {
        addStatusPresetBtn.addEventListener('click', () => {
            openStatusBarEditor();
        });
    }

    const saveStatusPresetBtn = document.getElementById('save-status-preset-btn');
    if (saveStatusPresetBtn) {
        saveStatusPresetBtn.addEventListener('click', saveStatusBarPreset);
    }

    const importStatusPresetBtn = document.getElementById('import-status-preset-btn');
    if (importStatusPresetBtn) importStatusPresetBtn.addEventListener('click', () => document.getElementById('status-preset-import-input').click());

    const statusPresetImportInput = document.getElementById('status-preset-import-input');
    if (statusPresetImportInput) statusPresetImportInput.addEventListener('change', importStatusBarPreset);

    // 状态栏预设搜索
    const searchStatusPresetBtn = document.getElementById('search-status-preset-btn');
    const searchBar = document.getElementById('status-bar-search-bar');
    const searchInput = document.getElementById('status-bar-search-input');
    const searchClearBtn = document.getElementById('status-bar-search-clear');
    if (searchStatusPresetBtn && searchBar) {
        searchStatusPresetBtn.addEventListener('click', () => {
            const willShow = searchBar.style.display === 'none';
            searchBar.style.display = willShow ? 'flex' : 'none';
            if (willShow) {
                setTimeout(() => searchInput && searchInput.focus(), 60);
            } else {
                // 收起时清空并恢复完整列表
                if (searchInput) searchInput.value = '';
                renderStatusBarManager();
            }
        });
    }
    if (searchInput) {
        searchInput.addEventListener('input', renderStatusBarManager);
    }
    if (searchClearBtn) {
        searchClearBtn.addEventListener('click', () => {
            if (searchInput) searchInput.value = '';
            renderStatusBarManager();
            searchInput && searchInput.focus();
        });
    }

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

// 打开状态栏管理界面
function openStatusBarManager() {
    renderStatusBarManager();
    switchScreen('status-bar-manager-screen');
}

// 渲染状态栏预设列表（支持按名称搜索过滤）
function renderStatusBarManager() {
    const listContainer = document.getElementById('status-bar-preset-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    const searchInput = document.getElementById('status-bar-search-input');
    const keyword = (searchInput && searchInput.value || '').trim().toLowerCase();

    let presets = db.statusBarPresets || [];
    if (keyword) {
        presets = presets.filter(p => String(p.name || '').toLowerCase().includes(keyword));
    }

    if (presets.length === 0) {
        listContainer.innerHTML = keyword
            ? '<div class="placeholder-text" style="grid-column: 1/-1;">没有找到名称包含“' + escapeHtml(keyword) + '”的预设</div>'
            : '<div class="placeholder-text" style="grid-column: 1/-1;">暂无预设</div>';
        return;
    }

    presets.forEach(preset => {
        const div = document.createElement('div');
        div.className = 'preset-card';
        div.onclick = (e) => {
            // 如果点击的是按钮，不触发编辑
            if (e.target.closest('.preset-action-btn')) return;
            openStatusBarEditor(preset.id);
        };
        div.innerHTML = `
            <div class="preset-info-col">
                <div class="preset-name">${preset.name}</div>
                <div class="preset-desc">${preset.promptSuffix || '无 Prompt 后缀'}</div>
            </div>
            <div class="preset-actions-col">
                <button class="preset-action-btn" title="导出" onclick="exportStatusBarPreset('${preset.id}')">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
                </button>
                <button class="preset-action-btn delete" title="删除" onclick="deleteStatusBarPreset('${preset.id}', event)">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                </button>
            </div>
        `;
        listContainer.appendChild(div);
    });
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
        // 编辑现有
        const index = db.statusBarPresets.findIndex(p => p.id === id);
        if (index !== -1) {
            db.statusBarPresets[index] = { id, name, promptSuffix, regexPattern, replacePattern };
        }
    } else {
        // 新增
        const newPreset = {
            id: Date.now().toString(),
            name,
            promptSuffix,
            regexPattern,
            replacePattern
        };
        db.statusBarPresets.push(newPreset);
    }

    await saveData();
    showToast('预设已保存');
    openStatusBarManager(); // 返回列表页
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
    
    const newPreset = {
        id: existingIndex !== -1 ? db.statusBarPresets[existingIndex].id : Date.now().toString(),
        name,
        promptSuffix,
        regexPattern,
        replacePattern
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
