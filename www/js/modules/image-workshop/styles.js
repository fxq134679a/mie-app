// --- 风格预设（全局）：一个预设 = 一段正向补充 + 一段负向补充 ---
// 交互：上面下拉选「当前风格」，右边「管理」打开弹窗（管理模式下可删除），「新增风格」也走同一个弹窗

function wsStyleSubjectOptions() {
    return [['person', '人物（单人）'], ['two', '双人 / 多人'], ['object', '物品'], ['scenery', '风景']];
}

function wsEnsureStyleSettings() {
    if (!db.workshopSettings) db.workshopSettings = {};
    const s = db.workshopSettings;
    if (!Array.isArray(s.stylePresets)) s.stylePresets = [];
    if (!s.subjectStyleMap || typeof s.subjectStyleMap !== 'object') s.subjectStyleMap = {};
    if (s.skipCharTagsOnObject === undefined) s.skipCharTagsOnObject = true;
    if (typeof s.defaultStyleId !== 'string') s.defaultStyleId = '';
}

function wsNewStyleId() {
    return 'style_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}

// ── 弹窗 ──
function wsEnsureStyleModal() {
    if (document.getElementById('ws-style-modal')) return;
    const host = document.querySelector('.phone-screen') || document.body;
    const modal = document.createElement('div');
    modal.id = 'ws-style-modal';
    modal.style.cssText = 'position:absolute;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,0.32);';
    modal.innerHTML = `
        <div style="width:88%;max-height:76%;background:#fff;border-radius:20px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 60px rgba(0,0,0,0.22);">
            <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 16px 12px;border-bottom:1px solid var(--ws-line);">
                <div style="font-size:calc(15px * var(--app-font-scale, 1));font-weight:700;">风格预设</div>
                <div style="display:flex;align-items:center;gap:8px;">
                    <button type="button" class="ws-btn" id="ws-style-modal-manage">管理</button>
                    <button type="button" class="ws-btn" id="ws-style-modal-close" style="padding:4px 10px;font-size:16px;">×</button>
                </div>
            </div>
            <div id="ws-style-modal-list" style="padding:12px 14px;overflow-y:auto;flex:1;"></div>
            <div style="display:flex;gap:10px;padding:12px 14px 16px;border-top:1px solid var(--ws-line);">
                <button type="button" class="ws-btn" id="ws-style-modal-add" style="flex:1;">+ 新增风格</button>
                <button type="button" class="ws-btn ws-btn-dark" id="ws-style-modal-done" style="flex:1;">完成</button>
            </div>
        </div>`;
    host.appendChild(modal);

    modal.querySelector('#ws-style-modal-close').addEventListener('click', () => wsCloseStyleModal());
    modal.querySelector('#ws-style-modal-done').addEventListener('click', () => wsCloseStyleModal());
    modal.querySelector('#ws-style-modal-manage').addEventListener('click', () => {
        modal.dataset.managing = modal.dataset.managing === '1' ? '' : '1';
        modal.querySelector('#ws-style-modal-manage').textContent = modal.dataset.managing === '1' ? '完成管理' : '管理';
        renderStyleModalList();
    });
    modal.querySelector('#ws-style-modal-add').addEventListener('click', async () => {
        db.workshopSettings.stylePresets.push({ id: wsNewStyleId(), name: '', positive: '', negative: '' });
        await saveData();
        renderStyleModalList();
        const inputs = modal.querySelectorAll('.ws-style-name');
        if (inputs.length) inputs[inputs.length - 1].focus();
    });
    modal.addEventListener('click', (e) => { if (e.target === modal) wsCloseStyleModal(); });
}

function wsOpenStyleModal(opts) {
    wsEnsureStyleModal();
    const modal = document.getElementById('ws-style-modal');
    modal.dataset.managing = opts && opts.managing ? '1' : '';
    modal.querySelector('#ws-style-modal-manage').textContent = modal.dataset.managing === '1' ? '完成管理' : '管理';
    modal.style.display = 'flex';
    renderStyleModalList();
}

function wsCloseStyleModal() {
    const modal = document.getElementById('ws-style-modal');
    if (modal) modal.style.display = 'none';
    renderWorkshopStyleSelect();
    renderWorkshopSubjectMap();
}

function renderStyleModalList() {
    const list = document.getElementById('ws-style-modal-list');
    const modal = document.getElementById('ws-style-modal');
    if (!list || !modal) return;
    const presets = (typeof wsStylePresetList === 'function') ? wsStylePresetList() : [];
    const managing = modal.dataset.managing === '1';

    if (!presets.length) {
        list.innerHTML = '<div class="ws-empty" style="padding: 18px;">还没有风格。点下面「+ 新增风格」建一个。</div>';
        return;
    }
    list.innerHTML = presets.map(p => `
        <div data-sid="${p.id}" style="border: 1px solid var(--ws-line); border-radius: 14px; padding: 10px; margin-bottom: 10px; background: #fff;">
            <input type="text" class="ws-input ws-style-name" data-sid="${p.id}" value="${wsEsc(p.name || '')}" placeholder="风格名字，例：厚涂 / 胶片 / 白底商品图" style="margin-bottom: 6px;">
            <textarea class="ws-textarea ws-style-pos" data-sid="${p.id}" placeholder="正向补充，例：painterly, thick brush, warm tones" style="min-height: 52px;">${wsEsc(p.positive || '')}</textarea>
            <textarea class="ws-textarea ws-style-neg" data-sid="${p.id}" placeholder="负向补充（可空），例：photo, 3d, lowres" style="min-height: 44px; margin-top: 6px;">${wsEsc(p.negative || '')}</textarea>
            ${managing ? `<button type="button" class="ws-btn ws-style-del" data-sid="${p.id}" style="margin-top: 8px;">删除这个风格</button>` : ''}
        </div>`).join('');

    const find = (sid) => presets.find(p => String(p.id) === String(sid));

    list.querySelectorAll('.ws-style-name').forEach(input => {
        input.addEventListener('change', async () => {
            const p = find(input.dataset.sid);
            if (!p) return;
            p.name = input.value.trim();
            await saveData();
            renderWorkshopStyleSelect();
            renderWorkshopSubjectMap();
        });
    });
    list.querySelectorAll('.ws-style-pos').forEach(ta => {
        ta.addEventListener('change', async () => {
            const p = find(ta.dataset.sid);
            if (!p) return;
            p.positive = ta.value.trim();
            await saveData();
        });
    });
    list.querySelectorAll('.ws-style-neg').forEach(ta => {
        ta.addEventListener('change', async () => {
            const p = find(ta.dataset.sid);
            if (!p) return;
            p.negative = ta.value.trim();
            await saveData();
        });
    });
    list.querySelectorAll('.ws-style-del').forEach(btn => {
        btn.addEventListener('click', async () => {
            const sid = btn.dataset.sid;
            db.workshopSettings.stylePresets = presets.filter(p => String(p.id) !== String(sid));
            const map = db.workshopSettings.subjectStyleMap || {};
            Object.keys(map).forEach(k => { if (String(map[k]) === String(sid)) delete map[k]; });
            if (String(db.workshopSettings.defaultStyleId) === String(sid)) db.workshopSettings.defaultStyleId = '';
            await saveData();
            renderStyleModalList();
        });
    });
}

// ── 页面上的下拉与按钮 ──
function renderWorkshopStyleSelect() {
    const sel = document.getElementById('workshop-style-current');
    if (!sel) return;
    const presets = (typeof wsStylePresetList === 'function') ? wsStylePresetList() : [];
    const cur = (db.workshopSettings && db.workshopSettings.defaultStyleId) || '';
    sel.innerHTML = '<option value="">不指定（按角色自己的选）</option>' +
        presets.map(p => `<option value="${p.id}" ${String(cur) === String(p.id) ? 'selected' : ''}>${wsEsc(p.name || '未命名')}</option>`).join('');
}

function renderWorkshopSubjectMap() {
    const box = document.getElementById('workshop-subject-map');
    if (!box) return;
    const presets = (typeof wsStylePresetList === 'function') ? wsStylePresetList() : [];
    const map = (db.workshopSettings && db.workshopSettings.subjectStyleMap) || {};
    box.innerHTML = wsStyleSubjectOptions().map(([k, label]) => `
        <div style="display: flex; align-items: center; gap: 10px; padding: 6px 0;">
            <div class="ws-label" style="width: 92px; flex: none;">${label}</div>
            <select class="ws-select ws-subject-style" data-subject="${k}" style="flex: 1;">
                <option value="">跟随当前风格</option>
                ${presets.map(p => `<option value="${p.id}" ${String(map[k]) === String(p.id) ? 'selected' : ''}>${wsEsc(p.name || '未命名')}</option>`).join('')}
            </select>
        </div>`).join('');

    box.querySelectorAll('.ws-subject-style').forEach(sel => {
        sel.addEventListener('change', async () => {
            if (!db.workshopSettings.subjectStyleMap) db.workshopSettings.subjectStyleMap = {};
            if (sel.value) db.workshopSettings.subjectStyleMap[sel.dataset.subject] = sel.value;
            else delete db.workshopSettings.subjectStyleMap[sel.dataset.subject];
            await saveData();
        });
    });
}

function initWorkshopStyles() {
    wsEnsureStyleSettings();
    renderWorkshopStyleSelect();
    renderWorkshopSubjectMap();

    const sel = document.getElementById('workshop-style-current');
    if (sel && !sel.dataset.bound) {
        sel.dataset.bound = '1';
        sel.addEventListener('change', async () => {
            db.workshopSettings.defaultStyleId = sel.value || '';
            await saveData();
        });
    }

    const addBtn = document.getElementById('workshop-style-add');
    if (addBtn && !addBtn.dataset.bound) {
        addBtn.dataset.bound = '1';
        addBtn.addEventListener('click', () => wsOpenStyleModal({ managing: false }));
    }

    const manageBtn = document.getElementById('workshop-style-manage');
    if (manageBtn && !manageBtn.dataset.bound) {
        manageBtn.dataset.bound = '1';
        manageBtn.addEventListener('click', () => wsOpenStyleModal({ managing: true }));
    }

    const skip = document.getElementById('workshop-skip-char-tags');
    if (skip && !skip.dataset.bound) {
        skip.dataset.bound = '1';
        skip.checked = db.workshopSettings.skipCharTagsOnObject !== false;
        skip.addEventListener('change', async () => {
            db.workshopSettings.skipCharTagsOnObject = !!skip.checked;
            await saveData();
        });
    }
}
