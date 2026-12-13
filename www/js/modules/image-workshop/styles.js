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
    modal.innerHTML = `
        <div class="wsm-panel" role="dialog" aria-modal="true" aria-labelledby="wsm-title">
            <div class="wsm-head">
                <div class="wsm-head-text">
                    <div class="wsm-title" id="wsm-title">风格预设</div>
                    <div class="wsm-sub">正向补充 + 负向补充（可空）</div>
                </div>
                <div class="wsm-head-actions">
                    <button type="button" class="wsm-manage" id="ws-style-modal-manage">管理</button>
                    <button type="button" class="wsm-close" id="ws-style-modal-close" aria-label="关闭">×</button>
                </div>
            </div>
            <div id="ws-style-modal-list" class="wsm-list"></div>
            <div class="wsm-foot">
                <button type="button" class="wsm-btn" id="ws-style-modal-add">+ 新增风格</button>
                <button type="button" class="wsm-btn primary" id="ws-style-modal-done">完成</button>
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
        if (inputs.length) {
            const last = inputs[inputs.length - 1];
            last.focus();
            last.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
    });
    modal.addEventListener('click', (e) => { if (e.target === modal) wsCloseStyleModal(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.classList.contains('open')) wsCloseStyleModal();
    });
}

function wsOpenStyleModal(opts) {
    wsEnsureStyleModal();
    const modal = document.getElementById('ws-style-modal');
    modal.dataset.managing = opts && opts.managing ? '1' : '';
    modal.querySelector('#ws-style-modal-manage').textContent = modal.dataset.managing === '1' ? '完成管理' : '管理';
    modal.classList.add('open');
    renderStyleModalList();
}

function wsCloseStyleModal() {
    const modal = document.getElementById('ws-style-modal');
    if (modal) modal.classList.remove('open');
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
    list.innerHTML = presets.map((p, i) => `
        <div class="wsm-card" data-sid="${p.id}">
            <div class="wsm-card-top">
                <span class="wsm-idx">${i + 1}</span>
                <input type="text" class="ws-input ws-style-name" data-sid="${p.id}" value="${wsEsc(p.name || '')}" placeholder="风格名字，例：厚涂 / 胶片">
                ${managing ? '<button type="button" class="wsm-del ws-style-del" data-sid="' + p.id + '">删除</button>' : ''}
            </div>
            <label class="wsm-field-label">正向补充</label>
            <textarea class="ws-textarea ws-style-pos" data-sid="${p.id}" placeholder="例：painterly, thick brush, warm tones">${wsEsc(p.positive || '')}</textarea>
            <label class="wsm-field-label">负向补充</label>
            <textarea class="ws-textarea ws-style-neg" data-sid="${p.id}" placeholder="可空。例：photo, 3d, lowres">${wsEsc(p.negative || '')}</textarea>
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
            (db.workshopSettings.boundCharacters || []).forEach(b => {
                if (b && String(b.imgGenStyleId) === String(sid)) b.imgGenStyleId = '';
            });
            await saveData();
            renderStyleModalList();
        });
    });
}

// ── 页面上的下拉与按钮 ──
// 上面这个下拉 = 当前角色的风格（存 bc.imgGenStyleId）；预设库本身是共用的
function wsActiveCharStyleBC() {
    if (typeof getWorkshopActiveChar !== 'function' || typeof ensureWorkshopBoundChar !== 'function') return null;
    const char = getWorkshopActiveChar();
    if (!char) return null;
    return ensureWorkshopBoundChar(char.id);
}

function renderWorkshopStyleSelect() {
    const sel = document.getElementById('workshop-style-current');
    if (!sel) return;
    const presets = (typeof wsStylePresetList === 'function') ? wsStylePresetList() : [];
    const bc = wsActiveCharStyleBC();
    const cur = bc ? (bc.imgGenStyleId || '') : '';
    sel.innerHTML = '<option value="">不指定（跟着预设库的默认走）</option>' +
        presets.map(p => `<option value="${p.id}" ${String(cur) === String(p.id) ? 'selected' : ''}>${wsEsc(p.name || '未命名')}</option>`).join('');
}

function renderWorkshopSubjectMap() {
    const box = document.getElementById('workshop-subject-map');
    if (!box) return;
    const presets = (typeof wsStylePresetList === 'function') ? wsStylePresetList() : [];
    const map = (db.workshopSettings && db.workshopSettings.subjectStyleMap) || {};
    box.innerHTML = wsStyleSubjectOptions().map(([k, label]) => `
        <div class="ws-subject-row">
            <div class="ws-label">${label}</div>
            <select class="ws-select ws-subject-style" data-subject="${k}">
                <option value="">跟随角色风格</option>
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
            const bc = wsActiveCharStyleBC();
            if (!bc) { showToast('请先在顶部选择一个角色'); renderWorkshopStyleSelect(); return; }
            bc.imgGenStyleId = sel.value || '';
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

