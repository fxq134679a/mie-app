// --- 聊天预设管理 ---

function _getChatPresets() {
    return db.chatPresets || [];
}

function _saveChatPresets(arr) {
    db.chatPresets = arr || [];
    saveData();
}

function _newChatPreset(name) {
    return {
        id: 'cp_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        name: name || '新预设',
        enabled: true,
        promptEntries: [],
        regexRules: []
    };
}

function _newPromptEntry() {
    return {
        id: 'pe_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        title: '',
        content: '',
        enabled: true
    };
}

function _newRegexRule() {
    return {
        id: 'rr_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        name: '',
        pattern: '',
        flags: 'g',
        replacement: '',
        applyOnPrompt: true,   // 送 AI 时（拼历史 / 送请求前）
        applyOnDisplay: true,  // 显示时（气泡渲染前，不改存档）
        role: 'both',          // both: 双方 | user: 用户 | ai: AI
        enabled: true
    };
}

/* 正则规则统一语义：applyOnPrompt / applyOnDisplay 两个时机开关 + role 作用对象。
   兼容旧数据：旧版只有 scope（ai/user/both），界面上的含义是「AI 回复显示前 / 发送给 AI 前 / 两者」，
   旧代码误把它当角色过滤用了。这里按界面本意迁移：ai → 显示时，user → 送 AI 时，both → 两者都开，
   作用对象默认「双方」；有显式 applyOnPrompt/applyOnDisplay/role 的新数据直接按字段读。 */
function chatPresetRuleMeta(rule) {
    const r = rule || {};
    const validRole = (r.role === 'user' || r.role === 'ai' || r.role === 'both') ? r.role : '';
    const hasPhase = r.applyOnPrompt !== undefined || r.applyOnDisplay !== undefined;
    if (hasPhase) {
        return {
            applyOnPrompt: r.applyOnPrompt !== false,
            applyOnDisplay: r.applyOnDisplay !== false,
            role: validRole || 'both'
        };
    }
    if (validRole) return { applyOnPrompt: true, applyOnDisplay: true, role: validRole };
    if (r.scope === 'ai') return { applyOnPrompt: false, applyOnDisplay: true, role: 'both' };
    if (r.scope === 'user') return { applyOnPrompt: true, applyOnDisplay: false, role: 'both' };
    return { applyOnPrompt: true, applyOnDisplay: true, role: 'both' };
}
window.chatPresetRuleMeta = chatPresetRuleMeta;

function chatPresetRuleDesc(rule) {
    const m = chatPresetRuleMeta(rule);
    const phases = [];
    if (m.applyOnPrompt) phases.push('送 AI 时');
    if (m.applyOnDisplay) phases.push('显示时');
    const who = { both: '双方', user: '用户', ai: 'AI' }[m.role] || '双方';
    return (phases.length ? phases.join(' + ') : '未启用') + ' · ' + who;
}
window.chatPresetRuleDesc = chatPresetRuleDesc;

/* ===== 管理列表弹窗 ===== */

function openChatPresetsModal() {
    const modal = document.getElementById('chat-presets-modal');
    const list = document.getElementById('chat-presets-list');
    if (!modal || !list) return;
    renderChatPresetsList();
    modal.style.display = 'flex';
}

function renderChatPresetsList() {
    const list = document.getElementById('chat-presets-list');
    if (!list) return;
    list.innerHTML = '';
    const presets = _getChatPresets();
    if (!presets.length) {
        list.innerHTML = '<p style="color:#888;margin:6px 0;">暂无预设</p>';
        return;
    }
    presets.forEach((p, idx) => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 8px;border-bottom:1px solid #eee;';

        const left = document.createElement('div');
        left.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;';

        const nameRow = document.createElement('div');
        nameRow.style.cssText = 'display:flex;align-items:center;gap:8px;';
        const nameDiv = document.createElement('div');
        nameDiv.style.cssText = 'font-weight:600;font-size:calc(14px * var(--app-font-scale, 1));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        nameDiv.textContent = p.name;
        nameRow.appendChild(nameDiv);

        if (p.isDefault) {
            const defTag = document.createElement('span');
            defTag.style.cssText = 'font-size:calc(11px * var(--app-font-scale, 1));color:#fff;background:#1c1c1e;padding:1px 6px;border-radius:8px;flex-shrink:0;';
            defTag.textContent = '默认';
            nameRow.appendChild(defTag);
        }

        if (p.enabled === false) {
            const offTag = document.createElement('span');
            offTag.style.cssText = 'font-size:calc(11px * var(--app-font-scale, 1));color:#999;background:#eee;padding:1px 6px;border-radius:8px;flex-shrink:0;';
            offTag.textContent = '已禁用';
            nameRow.appendChild(offTag);
        }
        left.appendChild(nameRow);

        const meta = document.createElement('div');
        const entryCount = (p.promptEntries || []).filter(e => e.enabled !== false).length;
        const regexCount = (p.regexRules || []).filter(r => r.enabled !== false).length;
        meta.style.cssText = 'font-size:calc(12px * var(--app-font-scale, 1));color:#999;';
        meta.textContent = `条目 ${entryCount} · 正则 ${regexCount}`;
        left.appendChild(meta);

        row.appendChild(left);

        const btnWrap = document.createElement('div');
        btnWrap.style.cssText = 'display:flex;gap:6px;flex-shrink:0;';

        const toggleLabel = document.createElement('label');
        toggleLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:calc(12px * var(--app-font-scale, 1));color:#666;cursor:pointer;';
        const toggle = document.createElement('input');
        toggle.type = 'checkbox';
        toggle.checked = p.enabled !== false;
        toggle.onchange = function () {
            const all = _getChatPresets();
            all[idx].enabled = toggle.checked;
            _saveChatPresets(all);
            renderChatPresetsList();
        };
        toggleLabel.appendChild(toggle);
        toggleLabel.appendChild(document.createTextNode('启用'));
        btnWrap.appendChild(toggleLabel);

        if (p.isDefault) {
            /* 内置默认预设：只读，只能启停和查看，不可编辑/重命名/删除 */
            const viewBtn = document.createElement('button');
            viewBtn.className = 'btn btn-primary';
            viewBtn.style.cssText = 'padding:5px 10px;border-radius:8px;font-size:calc(12px * var(--app-font-scale, 1));';
            viewBtn.textContent = '查看';
            viewBtn.onclick = function () { openChatPresetEditor(idx); };
            btnWrap.appendChild(viewBtn);
        } else {
            const editBtn = document.createElement('button');
            editBtn.className = 'btn btn-primary';
            editBtn.style.cssText = 'padding:5px 10px;border-radius:8px;font-size:calc(12px * var(--app-font-scale, 1));';
            editBtn.textContent = '编辑';
            editBtn.onclick = function () { openChatPresetEditor(idx); };
            btnWrap.appendChild(editBtn);

            const renameBtn = document.createElement('button');
            renameBtn.className = 'btn';
            renameBtn.style.cssText = 'padding:5px 10px;border-radius:8px;font-size:calc(12px * var(--app-font-scale, 1));';
            renameBtn.textContent = '重命名';
            renameBtn.onclick = function () {
                const newName = prompt('输入新名称：', p.name);
                if (!newName) return;
                const all = _getChatPresets();
                all[idx].name = newName.trim();
                _saveChatPresets(all);
                renderChatPresetsList();
            };
            btnWrap.appendChild(renameBtn);

            const delBtn = document.createElement('button');
            delBtn.className = 'btn btn-danger';
            delBtn.style.cssText = 'padding:5px 10px;border-radius:8px;font-size:calc(12px * var(--app-font-scale, 1));';
            delBtn.textContent = '删除';
            delBtn.onclick = function () {
                if (!confirm('确定删除预设 "' + p.name + '"？')) return;
                const all = _getChatPresets();
                all.splice(idx, 1);
                _saveChatPresets(all);
                renderChatPresetsList();
            };
            btnWrap.appendChild(delBtn);
        }

        row.appendChild(btnWrap);
        list.appendChild(row);
    });
}

/* ===== 编辑器弹窗 ===== */

let _editingChatPresetIdx = -1;

function openChatPresetEditor(idx) {
    _editingChatPresetIdx = idx;
    const modal = document.getElementById('chat-preset-editor-modal');
    if (!modal) return;

    const presets = _getChatPresets();
    const isNew = idx < 0;
    const preset = isNew ? _newChatPreset('') : presets[idx];
    const isDefault = !isNew && !!preset.isDefault;

    const title = document.getElementById('chat-preset-editor-title');
    const nameInput = document.getElementById('chat-preset-editor-name');
    const enabledCheck = document.getElementById('chat-preset-editor-enabled');
    title.textContent = isNew ? '新建预设' : (isDefault ? '默认预设' : '编辑预设');
    title.style.color = '#000';
    nameInput.value = preset.name === '新预设' ? '' : preset.name;
    nameInput.disabled = isDefault;
    enabledCheck.checked = preset.enabled !== false;

    /* 默认预设只读：隐藏添加按钮，条目/正则以只读形式展示（启用勾选框可切换） */
    const addEntryBtn = document.getElementById('chat-preset-add-entry-btn');
    const addRegexBtn = document.getElementById('chat-preset-add-regex-btn');
    if (addEntryBtn) addEntryBtn.style.display = isDefault ? 'none' : '';
    if (addRegexBtn) addRegexBtn.style.display = isDefault ? 'none' : '';

    if (isDefault) {
        renderChatPresetEntriesReadonly(preset.promptEntries || []);
        renderChatPresetRegexesReadonly(preset.regexRules || []);
    } else {
        renderChatPresetEntries(preset.promptEntries || []);
        renderChatPresetRegexes(preset.regexRules || []);
    }

    document.getElementById('chat-presets-modal').style.display = 'none';
    modal.style.display = 'flex';
}

function _collectEditingPreset() {
    const nameInput = document.getElementById('chat-preset-editor-name');
    const enabledCheck = document.getElementById('chat-preset-editor-enabled');
    const presets = _getChatPresets();
    let preset;
    if (_editingChatPresetIdx >= 0) {
        preset = presets[_editingChatPresetIdx];
    } else {
        preset = _newChatPreset('');
        presets.push(preset);
        _editingChatPresetIdx = presets.length - 1;
    }
    preset.name = (nameInput.value || '').trim() || '未命名预设';
    preset.enabled = enabledCheck.checked;
    preset.promptEntries = _collectPromptEntries();
    preset.regexRules = _collectRegexRules();
    _saveChatPresets(presets);
    return preset;
}

function saveChatPresetEditor() {
    const presets = _getChatPresets();
    /* 内置默认预设：只保存启用状态（预设开关 + 各条目开关），内容不可改 */
    if (_editingChatPresetIdx >= 0 && presets[_editingChatPresetIdx] && presets[_editingChatPresetIdx].isDefault) {
        const preset = presets[_editingChatPresetIdx];
        preset.enabled = document.getElementById('chat-preset-editor-enabled').checked;
        const list = document.getElementById('chat-preset-entries-list');
        if (list && Array.isArray(preset.promptEntries)) {
            const boxes = list.children;
            for (let i = 0; i < boxes.length; i++) {
                const check = boxes[i].querySelector('input[data-entry-field="enabled"]');
                if (!check) continue;
                const entryIdx = parseInt(check.dataset.entryIdx, 10);
                if (entryIdx >= 0 && preset.promptEntries[entryIdx]) {
                    preset.promptEntries[entryIdx].enabled = check.checked;
                }
            }
        }
        _saveChatPresets(presets);
        closeChatPresetEditor();
        showToast('默认预设已保存');
        return;
    }
    const nameInput = document.getElementById('chat-preset-editor-name');
    if (!(nameInput.value || '').trim()) {
        showToast('请输入预设名称');
        return;
    }
    _collectEditingPreset();
    closeChatPresetEditor();
    showToast('预设已保存');
}

function closeChatPresetEditor() {
    const modal = document.getElementById('chat-preset-editor-modal');
    if (modal) modal.style.display = 'none';
    _editingChatPresetIdx = -1;
    const listModal = document.getElementById('chat-presets-modal');
    if (listModal) listModal.style.display = 'flex';
    renderChatPresetsList();
}

/* ===== 条目渲染 ===== */

/* 只读条目渲染（内置默认预设用）：内容不可改，仅启用勾选框可切换 */
function renderChatPresetEntriesReadonly(entries) {
    const list = document.getElementById('chat-preset-entries-list');
    if (!list) return;
    list.innerHTML = '';
    if (!entries.length) {
        list.innerHTML = '<div style="font-size:calc(13px * var(--app-font-scale, 1));color:#aaa;padding:8px 4px;">暂无条目</div>';
        return;
    }
    entries.forEach((entry, i) => {
        const box = document.createElement('div');
        box.style.cssText = 'border:1px solid #e5e5ea;border-radius:12px;padding:10px;background:#fafafa;';

        const headRow = document.createElement('div');
        headRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:8px;';

        const titleDiv = document.createElement('div');
        titleDiv.style.cssText = 'flex:1;min-width:0;font-weight:600;font-size:calc(13px * var(--app-font-scale, 1));color:#000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        titleDiv.textContent = (entry.title && entry.title.trim()) ? entry.title.trim() : '未命名条目';
        headRow.appendChild(titleDiv);

        const enableLabel = document.createElement('label');
        enableLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:calc(12px * var(--app-font-scale, 1));color:#666;cursor:pointer;white-space:nowrap;';
        const enableCheck = document.createElement('input');
        enableCheck.type = 'checkbox';
        enableCheck.checked = entry.enabled !== false;
        enableCheck.dataset.entryField = 'enabled';
        enableCheck.dataset.entryIdx = i;
        enableLabel.appendChild(enableCheck);
        enableLabel.appendChild(document.createTextNode('启用'));
        headRow.appendChild(enableLabel);

        box.appendChild(headRow);

        const contentDiv = document.createElement('div');
        contentDiv.style.cssText = 'font-size:calc(13px * var(--app-font-scale, 1));color:#333;line-height:1.6;white-space:pre-wrap;word-break:break-word;';
        contentDiv.textContent = entry.content || '';
        box.appendChild(contentDiv);

        list.appendChild(box);
    });
}

/* 只读正则渲染（内置默认预设用） */
function renderChatPresetRegexesReadonly(rules) {
    const list = document.getElementById('chat-preset-regex-list');
    if (!list) return;
    list.innerHTML = '';
    if (!rules.length) {
        list.innerHTML = '<div style="font-size:calc(13px * var(--app-font-scale, 1));color:#aaa;padding:8px 4px;">暂无正则规则</div>';
        return;
    }
    rules.forEach((rule, i) => {
        const box = document.createElement('div');
        box.style.cssText = 'border:1px solid #e5e5ea;border-radius:12px;padding:10px;background:#fafafa;';
        const headRow = document.createElement('div');
        headRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:6px;';
        const scopeDiv = document.createElement('div');
        scopeDiv.style.cssText = 'flex:1;font-size:calc(12px * var(--app-font-scale, 1));color:#666;';
        const scopeText = (typeof chatPresetRuleDesc === 'function') ? chatPresetRuleDesc(rule) : '送 AI 时 · 双方';
        scopeDiv.textContent = scopeText + (rule.enabled === false ? ' · 已停用' : '');
        headRow.appendChild(scopeDiv);
        box.appendChild(headRow);
        const codeDiv = document.createElement('div');
        codeDiv.style.cssText = 'font-size:calc(13px * var(--app-font-scale, 1));color:#333;font-family:monospace;word-break:break-all;';
        codeDiv.textContent = '/' + (rule.pattern || '') + '/' + (rule.flags || 'g') + ' → ' + (rule.replacement || '(删除)');
        box.appendChild(codeDiv);
        list.appendChild(box);
    });
}

function renderChatPresetEntries(entries) {
    const list = document.getElementById('chat-preset-entries-list');
    if (!list) return;
    list.innerHTML = '';
    if (!entries.length) {
        list.innerHTML = '<div style="font-size:calc(13px * var(--app-font-scale, 1));color:#aaa;padding:8px 4px;">暂无条目</div>';
        return;
    }
    entries.forEach((entry, i) => {
        const box = document.createElement('div');
        box.style.cssText = 'border:1px solid #e5e5ea;border-radius:12px;padding:10px;background:#fafafa;';

        const headRow = document.createElement('div');
        headRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:8px;';

        const titleInput = document.createElement('input');
        titleInput.type = 'text';
        titleInput.placeholder = '条目标题（可选，如：文风要求）';
        titleInput.value = entry.title || '';
        titleInput.dataset.entryField = 'title';
        titleInput.dataset.entryIdx = i;
        titleInput.style.cssText = 'flex:1;padding:6px 10px;border-radius:8px;border:1px solid #ddd;font-size:calc(13px * var(--app-font-scale, 1));';
        headRow.appendChild(titleInput);

        const enableLabel = document.createElement('label');
        enableLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:calc(12px * var(--app-font-scale, 1));color:#666;cursor:pointer;white-space:nowrap;';
        const enableCheck = document.createElement('input');
        enableCheck.type = 'checkbox';
        enableCheck.checked = entry.enabled !== false;
        enableCheck.dataset.entryField = 'enabled';
        enableCheck.dataset.entryIdx = i;
        enableLabel.appendChild(enableCheck);
        enableLabel.appendChild(document.createTextNode('启用'));
        headRow.appendChild(enableLabel);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger';
        delBtn.style.cssText = 'padding:4px 10px;border-radius:8px;font-size:calc(12px * var(--app-font-scale, 1));';
        delBtn.textContent = '删除';
        delBtn.onclick = function () {
            if (!confirm('删除该条目？')) return;
            entries.splice(i, 1);
            renderChatPresetEntries(entries);
        };
        headRow.appendChild(delBtn);

        box.appendChild(headRow);

        const contentArea = document.createElement('textarea');
        contentArea.placeholder = '提示词内容，支持变量：{角色名} {用户名}';
        contentArea.value = entry.content || '';
        contentArea.dataset.entryField = 'content';
        contentArea.dataset.entryIdx = i;
        contentArea.style.cssText = 'width:100%;min-height:90px;padding:8px 10px;border-radius:8px;border:1px solid #ddd;font-size:calc(13px * var(--app-font-scale, 1));box-sizing:border-box;resize:vertical;';
        box.appendChild(contentArea);

        list.appendChild(box);
    });
}

function addChatPresetEntry() {
    const list = document.getElementById('chat-preset-entries-list');
    if (!list) return;
    const entries = _collectPromptEntries();
    entries.push(_newPromptEntry());
    renderChatPresetEntries(entries);
    const boxes = list.querySelectorAll('textarea');
    if (boxes.length) boxes[boxes.length - 1].focus();
}

function _collectPromptEntries() {
    const list = document.getElementById('chat-preset-entries-list');
    if (!list) return [];
    const entries = [];
    const boxes = list.children;
    for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        const titleInput = box.querySelector('input[data-entry-field="title"]');
        const enableCheck = box.querySelector('input[data-entry-field="enabled"]');
        const contentArea = box.querySelector('textarea[data-entry-field="content"]');
        if (!contentArea) continue;
        entries.push({
            id: 'pe_' + i + '_' + Date.now(),
            title: titleInput ? titleInput.value.trim() : '',
            content: contentArea.value,
            enabled: enableCheck ? enableCheck.checked : true
        });
    }
    return entries;
}

/* ===== 正则渲染 ===== */

function renderChatPresetRegexes(rules) {
    const list = document.getElementById('chat-preset-regex-list');
    if (!list) return;
    list.innerHTML = '';
    if (!rules.length) {
        list.innerHTML = '<div style="font-size:calc(13px * var(--app-font-scale, 1));color:#aaa;padding:8px 4px;">暂无正则规则</div>';
        return;
    }
    rules.forEach((rule, i) => {
        const box = document.createElement('div');
        box.style.cssText = 'border:1px solid #e5e5ea;border-radius:12px;padding:10px;background:#fafafa;';

        const headRow = document.createElement('div');
        headRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:8px;';

        const enableLabel = document.createElement('label');
        enableLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:calc(12px * var(--app-font-scale, 1));color:#666;cursor:pointer;';
        const enableCheck = document.createElement('input');
        enableCheck.type = 'checkbox';
        enableCheck.checked = rule.enabled !== false;
        enableCheck.dataset.regexField = 'enabled';
        enableCheck.dataset.regexIdx = i;
        enableLabel.appendChild(enableCheck);
        enableLabel.appendChild(document.createTextNode('启用'));
        headRow.appendChild(enableLabel);

        const _meta = chatPresetRuleMeta(rule);
        const mkChk = (field, label, checked) => {
            const lab = document.createElement('label');
            lab.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:calc(12px * var(--app-font-scale, 1));color:#666;cursor:pointer;white-space:nowrap;';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !!checked;
            cb.dataset.regexField = field;
            cb.dataset.regexIdx = i;
            lab.appendChild(cb);
            lab.appendChild(document.createTextNode(label));
            return lab;
        };
        headRow.appendChild(mkChk('applyOnPrompt', '送 AI 时', _meta.applyOnPrompt));
        headRow.appendChild(mkChk('applyOnDisplay', '显示时', _meta.applyOnDisplay));

        const roleSelect = document.createElement('select');
        roleSelect.dataset.regexField = 'role';
        roleSelect.dataset.regexIdx = i;
        roleSelect.title = '作用于';
        roleSelect.style.cssText = 'padding:4px 8px;border-radius:8px;border:1px solid #ddd;font-size:calc(12px * var(--app-font-scale, 1));';
        roleSelect.innerHTML =
            '<option value="both">作用于 双方</option>' +
            '<option value="user">作用于 用户</option>' +
            '<option value="ai">作用于 AI</option>';
        roleSelect.value = _meta.role;
        headRow.appendChild(roleSelect);

        headRow.appendChild(document.createElement('div')); // spacer

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger';
        delBtn.style.cssText = 'padding:4px 10px;border-radius:8px;font-size:calc(12px * var(--app-font-scale, 1));margin-left:auto;';
        delBtn.textContent = '删除';
        delBtn.onclick = function () {
            if (!confirm('删除该正则规则？')) return;
            rules.splice(i, 1);
            renderChatPresetRegexes(rules);
        };
        headRow.appendChild(delBtn);

        box.appendChild(headRow);

        const patternRow = document.createElement('div');
        patternRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:6px;';
        const slash1 = document.createElement('span');
        slash1.textContent = '/';
        slash1.style.cssText = 'font-size:calc(14px * var(--app-font-scale, 1));color:#888;';
        const patternInput = document.createElement('input');
        patternInput.type = 'text';
        patternInput.placeholder = '正则表达式（不含两侧斜杠）';
        patternInput.value = rule.pattern || '';
        patternInput.dataset.regexField = 'pattern';
        patternInput.dataset.regexIdx = i;
        patternInput.style.cssText = 'flex:1;padding:6px 10px;border-radius:8px;border:1px solid #ddd;font-size:calc(13px * var(--app-font-scale, 1));font-family:monospace;';
        const slash2 = document.createElement('span');
        slash2.textContent = '/';
        slash2.style.cssText = 'font-size:calc(14px * var(--app-font-scale, 1));color:#888;';
        const flagsInput = document.createElement('input');
        flagsInput.type = 'text';
        flagsInput.placeholder = 'g';
        flagsInput.value = rule.flags || 'g';
        flagsInput.dataset.regexField = 'flags';
        flagsInput.dataset.regexIdx = i;
        flagsInput.style.cssText = 'width:52px;padding:6px 8px;border-radius:8px;border:1px solid #ddd;font-size:calc(13px * var(--app-font-scale, 1));font-family:monospace;text-align:center;';
        patternRow.appendChild(slash1);
        patternRow.appendChild(patternInput);
        patternRow.appendChild(slash2);
        patternRow.appendChild(flagsInput);
        box.appendChild(patternRow);

        const replaceRow = document.createElement('div');
        replaceRow.style.cssText = 'display:flex;align-items:center;gap:6px;';
        const arrow = document.createElement('span');
        arrow.textContent = '→';
        arrow.style.cssText = 'font-size:calc(14px * var(--app-font-scale, 1));color:#888;';
        const replaceInput = document.createElement('input');
        replaceInput.type = 'text';
        replaceInput.placeholder = '替换为（留空=删除匹配内容，可用 $1 $2 引用分组）';
        replaceInput.value = rule.replacement || '';
        replaceInput.dataset.regexField = 'replacement';
        replaceInput.dataset.regexIdx = i;
        replaceInput.style.cssText = 'flex:1;padding:6px 10px;border-radius:8px;border:1px solid #ddd;font-size:calc(13px * var(--app-font-scale, 1));font-family:monospace;';
        replaceRow.appendChild(arrow);
        replaceRow.appendChild(replaceInput);
        box.appendChild(replaceRow);

        list.appendChild(box);
    });
}

function addChatPresetRegex() {
    const rules = _collectRegexRules();
    rules.push(_newRegexRule());
    renderChatPresetRegexes(rules);
}

function _collectRegexRules() {
    const list = document.getElementById('chat-preset-regex-list');
    if (!list) return [];
    const rules = [];
    const boxes = list.children;
    for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        const enableCheck = box.querySelector('input[data-regex-field="enabled"]');
        const promptCheck = box.querySelector('input[data-regex-field="applyOnPrompt"]');
        const displayCheck = box.querySelector('input[data-regex-field="applyOnDisplay"]');
        const roleSelect = box.querySelector('select[data-regex-field="role"]');
        const patternInput = box.querySelector('input[data-regex-field="pattern"]');
        const flagsInput = box.querySelector('input[data-regex-field="flags"]');
        const replaceInput = box.querySelector('input[data-regex-field="replacement"]');
        if (!patternInput) continue;
        rules.push({
            id: 'rr_' + i + '_' + Date.now(),
            pattern: patternInput.value,
            flags: (flagsInput.value || 'g').replace(/[^gimsuy]/g, ''),
            replacement: replaceInput.value,
            applyOnPrompt: promptCheck ? promptCheck.checked : true,
            applyOnDisplay: displayCheck ? displayCheck.checked : true,
            role: roleSelect ? roleSelect.value : 'both',
            enabled: enableCheck ? enableCheck.checked : true
        });
    }
    return rules;
}

/* ===== 应用层（供提示词 / 消息处理调用） ===== */

function getBuiltinDefaultChatPreset(scope) {
    const presets = _getChatPresets();
    const sc = scope || 'online_solo';
    const hit = presets.find(p => p && p.isDefault && !p.optIn && (p.scope || 'online_solo') === sc);
    if (hit) return hit;
    return presets.find(p => p && p.isDefault && !p.optIn) || null;
}

/* 时间感知加强开关 = 默认预设启用 + 「时间感知加强」条目启用（兼容旧的全局开关字段） */
function isTimePerceptionEnabled() {
    const def = getBuiltinDefaultChatPreset();
    if (def && def.enabled !== false) {
        const entry = (def.promptEntries || []).find(e => e && e.id === 'pe_time_sense');
        if (entry) return entry.enabled !== false;
    }
    return !!(db.apiSettings && db.apiSettings.timePerceptionEnabled);
}
window.isTimePerceptionEnabled = isTimePerceptionEnabled;

/* 组装本轮生效的预设列表：默认预设（启用时）始终参与，角色专属/全局激活预设叠加（去重）
   scope：线上私聊 / 群聊 / 电话 / 线下，各自一套，互不干扰 */
function _collectActiveChatPresets(character, scope) {
    const sc = scope || 'online_solo';
    const collected = [];
    // 本场景所有内置预设：默认那套一直参与；心绪版这类可选的，点启用才叠加
    const allPresets = _getChatPresets();
    const selfActive = allPresets.some(p => p && p.isDefault && (p.scope || 'online_solo') === sc
        && p.contentPack === 'self' && p.enabled !== false);
    allPresets.forEach(p => {
        if (!p || !p.isDefault) return;
        if (p.basePromptVersion) return;
        if ((p.scope || 'online_solo') !== sc) return;
        if (p.enabled === false) return;
        // 「本体恋」是一整包替代规则：启用时不再叠加默认预设，免得两套聊天规则打架
        if (selfActive && !p.optIn && p.contentPack !== 'self') return;
        collected.push(p);
    });
    const active = getActiveChatPreset(character, sc);
    if (active && active.enabled !== false && !collected.includes(active)) collected.push(active);
    return collected;
}

/* 取当前启用的基础提示词模板（预设 App 里的 UwU / T.T），都没开时返回空字符串 */
function getActiveBasePromptVersion() {
    const list = _getChatPresets();
    const on = list.filter(p => p && p.basePromptVersion && p.enabled !== false);
    return on.length ? on[0].basePromptVersion : '';
}
window.getActiveBasePromptVersion = getActiveBasePromptVersion;

/* 角色（有 members 的是群）——统一取「这个对象绑到某场景的预设 id」 */
function _isGroupLike(obj) {
    return !!obj && Array.isArray(obj.members);
}

function _boundPresetId(obj, scope) {
    if (!obj) return '';
    const map = obj.exclusiveChatPresetByScope || {};
    if (map[scope]) return map[scope];
    // 兼容旧字段：只当线上私聊用
    if (scope === 'online_solo' && obj.exclusiveChatPreset) return obj.exclusiveChatPreset;
    return '';
}

/* 给对象绑定/解绑某场景的预设 */
function setExclusiveChatPreset(obj, scope, presetId) {
    if (!obj) return;
    obj.exclusiveChatPresetByScope = obj.exclusiveChatPresetByScope || {};
    if (presetId) obj.exclusiveChatPresetByScope[scope] = presetId;
    else delete obj.exclusiveChatPresetByScope[scope];
    if (scope === 'online_solo') {
        if (presetId) obj.exclusiveChatPreset = presetId;
        else delete obj.exclusiveChatPreset;
    }
    saveData();
}
window.setExclusiveChatPreset = setExclusiveChatPreset;

/* 某个对象对某预设的板块覆盖：{ presetId: { blockId: false } }，没记录=跟随预设 */
function getPresetBlockOverride(obj, presetId) {
    if (!obj || !obj.presetBlockOverrides) return {};
    return obj.presetBlockOverrides[presetId] || {};
}

function setPresetBlockOverride(obj, presetId, blockId, enabled) {
    if (!obj) return;
    obj.presetBlockOverrides = obj.presetBlockOverrides || {};
    const map = obj.presetBlockOverrides[presetId] || (obj.presetBlockOverrides[presetId] = {});
    if (enabled === null || typeof enabled === 'undefined') delete map[blockId];
    else map[blockId] = enabled;
    if (!Object.keys(map).length) delete obj.presetBlockOverrides[presetId];
    saveData();
}
window.getPresetBlockOverride = getPresetBlockOverride;
window.setPresetBlockOverride = setPresetBlockOverride;

function getActiveChatPreset(character, scope) {
    const sc = scope || 'online_solo';
    const presets = _getChatPresets();
    if (!presets.length) return null;
    let preset = null;
    // 1. 角色 / 群 专属绑定（只认同一场景的预设，避免把私聊预设套到电话上）
    const boundId = _boundPresetId(character, sc);
    // '__default__'：显式指定只用内置默认，不跟随全局启用的那套
    if (boundId === '__default__') return null;
    if (boundId) {
        const bound = presets.find(p => p.id === boundId);
        if (bound && (bound.scope || 'online_solo') === sc) preset = bound;
    }
    // 2. 预设 App 里「启用」的那一套（每个场景各自一个）
    if (!preset && db.presetApp && db.presetApp.activeByScope) {
        const id = db.presetApp.activeByScope[sc];
        if (id) preset = presets.find(p => p.id === id);
    }
    // 3. 旧字段兜底（只对线上私聊）
    if (!preset && sc === 'online_solo' && db.cotSettings && db.cotSettings.activeChatPresetId) {
        preset = presets.find(p => p.id === db.cotSettings.activeChatPresetId);
    }
    if (!preset) return null;
    if (preset.isDefault) return null;   // 内置的走上面的统一收集，不占激活位
    if ((preset.scope || 'online_solo') !== sc) return null;
    return preset.enabled === false ? null : preset;
}

/* 板块的注入位置（对齐糯叽叽）：
   after_context = 按顺序（默认，跟在系统上下文之后，按列表顺序）
   deep          = 历史深度（插进聊天记录倒数第 N 条之前，N 可填）
   tail          = 尾部锁定（整段提示词的最末尾，模型最后看到）
   线上私聊 / 群聊 / 电话 / 线下都按这三处分开注入。 */
const PRESET_POSITIONS = {
    after_context: '按顺序',
    deep: '历史深度',
    tail: '尾部锁定'
};
window.PRESET_POSITIONS = PRESET_POSITIONS;

function _presetEntryPosition(e) {
    const p = e && e.position;
    return (p === 'deep' || p === 'tail') ? p : 'after_context';
}

function _presetEntryDepth(e) {
    const n = parseInt(e && e.depth, 10);
    return Number.isFinite(n) ? Math.max(0, Math.min(99, n)) : 4;
}
window.presetEntryPosition = _presetEntryPosition;
window.presetEntryDepth = _presetEntryDepth;

function _presetEntryRole(e) {
    const r = e && e.role;
    return (r === 'user' || r === 'assistant') ? r : 'system';
}

function _presetNames(character) {
    const isGroup = _isGroupLike(character);
    const charName = isGroup
        ? ((character && character.name) || '大家')
        : ((character && (character.realName || character.name)) || '角色');
    const userName = isGroup
        ? ((character && character.me && character.me.nickname) || '用户')
        : ((character && character.myName) || '用户');
    return { charName, userName, isGroup };
}

function _presetVars(character) {
    return (window.PresetTriggers && typeof window.PresetTriggers.initialVars === 'function')
        ? window.PresetTriggers.initialVars(character)
        : {};
}

/* 预设级生成参数：填了就用预设自己的，留空（undefined）就跟随全局 */
const PRESET_GEN_PARAMS = {
    temperature: { name: '温度', min: 0, max: 2, step: 0.1, digits: 1, hint: '越低越稳，越高越发散' },
    top_p: { name: 'Top P', min: 0, max: 1, step: 0.05, digits: 2, hint: '采样范围，一般不动' },
    max_tokens: { name: '最大 Tokens', min: 0, max: 8192, step: 64, digits: 0, hint: '回复被截断时再调大' },
    frequency_penalty: { name: '频率惩罚', min: -2, max: 2, step: 0.1, digits: 1, hint: '压低重复用词' },
    presence_penalty: { name: '存在惩罚', min: -2, max: 2, step: 0.1, digits: 1, hint: '鼓励说新话题' }
};
window.PRESET_GEN_PARAMS = PRESET_GEN_PARAMS;

// 当前生效的预设里填了的参数（多套叠加，后面的覆盖前面的）
function getActivePresetParams(character, presetScope) {
    const presets = _collectActiveChatPresets(character, presetScope);
    const out = {};
    presets.forEach(p => {
        const params = p && p.params;
        if (!params || typeof params !== 'object') return;
        Object.keys(params).forEach(k => {
            if (PRESET_GEN_PARAMS[k] && Number.isFinite(Number(params[k]))) out[k] = Number(params[k]);
        });
    });
    return out;
}

/* 酒馆宏：{{setvar::名::值}} 存变量（由上往下生效），{{getvar::名}} 读出来。
   同时支持 {{char}} / {{user}} 和旧的 {角色名} / {用户名}。 */
function _presetRenderContent(text, charName, userName, vars) {
    let out = String(text == null ? '' : text);
    out = out.replace(/\{\{\s*setvar\s*::\s*([^:}]+?)\s*::\s*([\s\S]*?)\}\}/g, (m, k, v) => {
        vars[k.trim()] = v;
        return '';
    });
    out = out.replace(/\{\{\s*getvar\s*::\s*([^}]+?)\s*\}\}/g, (m, k) => {
        const v = vars[k.trim()];
        return v === undefined ? '' : v;
    });
    out = out
        .replace(/\{\{\s*char\s*\}\}/gi, charName)
        .replace(/\{\{\s*user\s*\}\}/gi, userName)
        .replace(/\{角色名\}/g, charName)
        .replace(/\{用户名\}/g, userName);
    return out;
}

function buildChatPresetPromptSection(character, presetScope, position) {
    const pos = (position === 'deep' || position === 'tail' || position === 'after_context') ? position : 'after_context';
    // 历史深度板块走聊天记录，不进系统提示词
    if (pos === 'deep') return '';
    const presets = _collectActiveChatPresets(character, presetScope);
    if (!presets.length) return '';
    const { isGroup } = _presetNames(character);
    const { charName, userName } = _presetNames(character);
    const vars = _presetVars(character);   // 宏变量：先装触发器写进去的（全局 + 本聊天），再由上往下累计 setvar
    let section = '';
    presets.forEach(preset => {
        // 线下专属「文风」：跟自己写的板块一样参与注入，只在整段的前半部分出现一次
        if (pos === 'after_context' && preset.styleText && String(preset.styleText).trim()) {
            section += '\n【文风】\n' + String(preset.styleText).trim() + '\n';
        }
        // 角色/群可以单独关掉这套预设里的某几个板块
        const ov = getPresetBlockOverride(character, preset.id);
        const entries = (preset.promptEntries || [])
            .filter(e => e && e.enabled !== false && ov[e.id] !== false && (e.content || '').trim())
            .filter(e => _presetEntryPosition(e) === pos);
        if (!entries.length) return;
        section += '\n\n【聊天预设' + (preset.isDefault ? ' · 默认' : '') + (pos !== 'after_context' ? ' · ' + PRESET_POSITIONS[pos] : '') + '】\n';
        entries.forEach(e => {
            // setvar 先算进变量表，同一块里后面的 getvar 才读得到
            let content = _presetRenderContent(e.content, charName, userName, vars);
            const role = _presetEntryRole(e);
            if (e.title && e.title.trim()) {
                section += `\n<${e.title.trim()}>\n${content}\n</${e.title.trim()}>\n`;
            } else {
                section += `\n${content}\n`;
            }
            if (role !== 'system') {
                // 用非 system 身份发的板块，补一行标注，让模型知道这段是谁说的
                section += `\n（以上一段以 ${role === 'user' ? '我' : '角色'} 的口吻发出）\n`;
            }
        });
    });
    return section;
}

/* 历史深度板块：返回 { content, depth, role } 列表（depth 0 = 最新消息之后，越大越靠前） */
function _collectPresetDepthEntries(character, presetScope) {
    const presets = _collectActiveChatPresets(character, presetScope);
    if (!presets.length) return [];
    const { charName, userName } = _presetNames(character);
    const vars = _presetVars(character);
    const out = [];
    presets.forEach(preset => {
        const ov = getPresetBlockOverride(character, preset.id);
        (preset.promptEntries || []).forEach(e => {
            if (!e || e.enabled === false || ov[e.id] === false) return;
            if (_presetEntryPosition(e) !== 'deep') return;
            if (!String(e.content || '').trim()) return;
            let content = _presetRenderContent(e.content, charName, userName, vars).trim();
            if (!content) return;
            const role = _presetEntryRole(e);
            if (e.title && e.title.trim()) content = `<${e.title.trim()}>\n${content}\n</${e.title.trim()}>`;
            if (role !== 'system') content += `\n（以上一段以 ${role === 'user' ? '我' : '角色'} 的口吻发出）`;
            out.push({ content, depth: _presetEntryDepth(e), role });
        });
    });
    return out;
}

/* 把历史深度板块插进聊天记录数组（原地改）：depth=4 -> 插在倒数第 4 条之前 */
function spliceChatPresetDepthEntries(historySlice, character, presetScope) {
    if (!Array.isArray(historySlice)) return historySlice;
    const entries = _collectPresetDepthEntries(character, presetScope);
    if (!entries.length) return historySlice;
    const byDepth = new Map();
    entries.forEach(e => {
        if (!byDepth.has(e.depth)) byDepth.set(e.depth, []);
        byDepth.get(e.depth).push(e);
    });
    Array.from(byDepth.keys()).sort((a, b) => b - a).forEach(depth => {
        const group = byDepth.get(depth);
        const at = Math.max(0, historySlice.length - depth);
        const neighbor = historySlice[Math.min(at, historySlice.length - 1)] || historySlice[historySlice.length - 1] || null;
        const ts = (neighbor && neighbor.timestamp) || Date.now();
        const injects = group.map(e => ({
            role: e.role === 'user' ? 'user' : (e.role === 'assistant' ? 'assistant' : 'system'),
            content: e.content,
            timestamp: ts,
            _presetDepthInject: true
        }));
        historySlice.splice(at, 0, ...injects);
    });
    return historySlice;
}
window.spliceChatPresetDepthEntries = spliceChatPresetDepthEntries;

/* 预设正则：phase = 'prompt'（送 AI 时）| 'display'（显示时）；target = 'user' | 'ai'（用于 role 过滤） */
function applyChatPresetRegex(text, character, target, presetScope, phase) {
    if (!text || typeof text !== 'string') return text;
    const phaseMode = phase === 'display' ? 'display' : 'prompt';
    const sc = presetScope || (_isGroupLike(character) ? 'online_group' : 'online_solo');
    const presets = _collectActiveChatPresets(character, sc);
    if (!presets.length) return text;
    const { charName, userName } = _presetNames(character);
    let result = text;
    presets.forEach(preset => {
        (preset.regexRules || []).forEach(rule => {
            if (!rule || rule.enabled === false || !rule.pattern) return;
            const meta = (typeof chatPresetRuleMeta === 'function')
                ? chatPresetRuleMeta(rule)
                : { applyOnPrompt: true, applyOnDisplay: true, role: (rule.role || rule.scope || 'both') };
            if (phaseMode === 'prompt' && !meta.applyOnPrompt) return;
            if (phaseMode === 'display' && !meta.applyOnDisplay) return;
            if (target && meta.role !== 'both' && meta.role !== target) return;
            try {
                const flags = rule.flags || 'g';
                const re = new RegExp(rule.pattern, flags.includes('g') ? flags : flags + 'g');
                const repl = String(rule.replacement || '')
                    .replace(/\{\{\s*char\s*\}\}/gi, charName)
                    .replace(/\{\{\s*user\s*\}\}/gi, userName)
                    .replace(/\{角色名\}/g, charName)
                    .replace(/\{用户名\}/g, userName);
                result = result.replace(re, repl);
            } catch (e) {
                console.warn('聊天预设正则无效:', rule.pattern, e.message);
            }
        });
    });
    return result;
}
window.applyChatPresetRegex = applyChatPresetRegex;

/* ===== 事件绑定 ===== */

function setupChatPresetFeatures() {
    const manageBtn = document.getElementById('chat-presets-manage-btn');
    if (manageBtn) manageBtn.addEventListener('click', function () {
        // 已抽成独立 App：这里直接跳过去，旧弹窗只作为兜底保留
        if (window.PresetApp && document.getElementById('preset-app-screen')) {
            window.PresetApp.open();
            return;
        }
        if (window.MieLazyApps && document.getElementById('preset-app-screen')) {
            window.MieLazyApps.ensure('preset-app-screen').then(function (ok) {
                if (ok && window.PresetApp) window.PresetApp.open();
            });
            return;
        }
        openChatPresetsModal();
    });

    const closeBtn = document.getElementById('chat-presets-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', function () {
        document.getElementById('chat-presets-modal').style.display = 'none';
    });

    const newBtn = document.getElementById('chat-preset-new-btn');
    if (newBtn) newBtn.addEventListener('click', function () { openChatPresetEditor(-1); });

    const saveBtn = document.getElementById('chat-preset-editor-save');
    if (saveBtn) saveBtn.addEventListener('click', saveChatPresetEditor);

    const cancelBtn = document.getElementById('chat-preset-editor-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', function () {
        closeChatPresetEditor();
    });

    const addEntryBtn = document.getElementById('chat-preset-add-entry-btn');
    if (addEntryBtn) addEntryBtn.addEventListener('click', addChatPresetEntry);

    const addRegexBtn = document.getElementById('chat-preset-add-regex-btn');
    if (addRegexBtn) addRegexBtn.addEventListener('click', addChatPresetRegex);
}
