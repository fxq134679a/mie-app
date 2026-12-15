// --- 角色切换与专属生图配置（zk8：单角色面板，无「添加角色」，无人物/非人物分类） ---

function wsEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 取当前选中角色的绑定配置（没有就懒创建）
function ensureWorkshopBoundChar(charId) {
    if (!db.workshopSettings) db.workshopSettings = {};
    if (!Array.isArray(db.workshopSettings.boundCharacters)) db.workshopSettings.boundCharacters = [];
    let bc = db.workshopSettings.boundCharacters.find(b => b.charId === charId);
    if (!bc) {
        bc = { charId: charId, imgGenEnabled: false, imgGenAspectRatio: '', imgGenPositive: '', imgGenNegative: '', imgGenRefs: [], imgGenRefMode: 'lock', imgGenRefStrength: 0.6, imgGenOutfits: [], imgGenOutfitId: '', imgGenOutfitAuto: false, imgGenStyleId: '', imgGenSubject: 'person' };
        db.workshopSettings.boundCharacters.push(bc);
    }
    migrateWorkshopBoundChar(bc);
    return bc;
}

// 旧数据迁移：人物/非人物分类提示词 → 单套；分类参考图 → 平铺
function migrateWorkshopBoundChar(bc) {
    let changed = false;
    if (bc.imgGenPrompts && (bc.imgGenPrompts.people || bc.imgGenPrompts['non-people'])) {
        const p = bc.imgGenPrompts;
        if (!bc.imgGenPositive) bc.imgGenPositive = [p.people && p.people.positive, p['non-people'] && p['non-people'].positive].filter(Boolean).join(', ');
        if (!bc.imgGenNegative) bc.imgGenNegative = [p.people && p.people.negative, p['non-people'] && p['non-people'].negative].filter(Boolean).join(', ');
        delete bc.imgGenPrompts;
        changed = true;
    }
    if (bc.imgGenRefs && !Array.isArray(bc.imgGenRefs)) {
        const old = bc.imgGenRefs || {};
        bc.imgGenRefs = [...(old.people || []), ...(old['non-people'] || [])];
        changed = true;
    }
    if (!Array.isArray(bc.imgGenRefs)) { bc.imgGenRefs = []; changed = true; }
    // 参考图拆成两类：face=锁脸、scene=只借画面；老数据按原来的「参考图怎么用」归位
    bc.imgGenRefs.forEach(r => {
        if (!r || r.kind === 'face' || r.kind === 'scene') return;
        r.kind = bc.imgGenRefMode === 'style' ? 'scene' : 'face';
        changed = true;
    });
    // 参考图用法（lock=锁脸，style=只借画面）与强度（0.1~1，对应界面 10%~100%）
    if (bc.imgGenRefMode !== 'lock' && bc.imgGenRefMode !== 'style') { bc.imgGenRefMode = 'lock'; changed = true; }
    if (!(Number(bc.imgGenRefStrength) > 0)) { bc.imgGenRefStrength = 0.6; changed = true; }
    // 造型库、当前造型、AI 自动挑造型、默认风格、主体
    if (!Array.isArray(bc.imgGenOutfits)) { bc.imgGenOutfits = []; changed = true; }
    if (typeof bc.imgGenOutfitId !== 'string') { bc.imgGenOutfitId = ''; changed = true; }
    // 多选造型：imgGenOutfitIds 是选中的那几套（可以多套，出图时随机挑一套）
    if (!Array.isArray(bc.imgGenOutfitIds)) {
        bc.imgGenOutfitIds = bc.imgGenOutfitId ? [bc.imgGenOutfitId] : [];
        changed = true;
    }
    if (typeof bc.imgGenOutfitAuto !== 'boolean') { bc.imgGenOutfitAuto = false; changed = true; }
    if (typeof bc.imgGenStyleId !== 'string') { bc.imgGenStyleId = ''; changed = true; }
    if (!bc.imgGenSubject) { bc.imgGenSubject = 'person'; changed = true; }
    if (changed) saveData();
}

function getWorkshopActiveChar() {
    if (!db.workshopSettings) return null;
    const id = db.workshopSettings.activeCharId;
    const char = id ? db.characters.find(c => c.id === id) : null;
    // 记录的角色被删掉时，退回第一个角色，避免整块面板空成「还没有角色」
    if (char) return char;
    const first = db.characters.find(c => !c.altOf);
    return first || null;
}

function initWorkshopCharManagement() {
    const select = document.getElementById('workshop-char-select');
    const panel = document.getElementById('workshop-char-panel');
    if (!select || !panel) return;

    if (!db.workshopSettings) db.workshopSettings = {};

    // ── 角色下拉：列出全部角色 ──
    const renderSelect = () => {
        select.innerHTML = '';
        db.characters.forEach(c => {
            if (c.altOf) return; // 小号不进绘图工坊
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.remarkName || c.name || c.realName || '角色';
            select.appendChild(opt);
        });
        // 恢复上次选中的角色；没有记录就默认第一个
        if (!db.workshopSettings.activeCharId || !db.characters.some(c => c.id === db.workshopSettings.activeCharId && !c.altOf)) {
            const first = db.characters.find(c => !c.altOf);
            db.workshopSettings.activeCharId = first ? first.id : '';
        }
        select.value = db.workshopSettings.activeCharId || '';
    };
    renderSelect();

    select.addEventListener('change', async () => {
        db.workshopSettings.activeCharId = select.value;
        await saveData();
        renderCharPanel();
        // 上方「风格预设」下拉和「造型」区块都是跟着当前角色走的，切角色要一起重画
        if (typeof renderWorkshopStyleSelect === 'function') renderWorkshopStyleSelect();
        if (typeof renderWorkshopOutfitPanel === 'function') renderWorkshopOutfitPanel();
        if (typeof renderWorkshopRulesCharSwitch === 'function') renderWorkshopRulesCharSwitch();
        if (typeof renderWorkshopSubjectPills === 'function') renderWorkshopSubjectPills();
    });

    // ── 当前角色的专属配置面板 ──
    const renderCharPanel = async () => {
        const char = getWorkshopActiveChar();
        if (!char) {
            panel.innerHTML = '<div class="ws-empty" style="margin: 14px 16px;">还没有角色</div>';
            return;
        }
        const bc = ensureWorkshopBoundChar(char.id);
        const ratioVal = bc.imgGenAspectRatio || '';
        const refStrengthPct = Math.round((Number(bc.imgGenRefStrength) || 0.6) * 100);
        const promptsOpen = !!bc.imgGenPromptsOpen;
        const ratios = [['', '默认'], ['1:1', '1:1'], ['3:4', '3:4'], ['4:3', '4:3'], ['9:16', '9:16'], ['16:9', '16:9']];

        panel.innerHTML = `
            <div class="ws-sec-head ws-fold-head" id="ws-char-fold-head">
                <div class="ws-sec-title">生图配置</div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <select id="ws-char-ratio" class="ws-select" data-no-fold title="画面比例">
                        ${ratios.map(([v, t]) => `<option value="${v}" ${ratioVal === v ? 'selected' : ''}>${t}</option>`).join('')}
                    </select>
                    <label class="kkt-switch" data-no-fold>
                        <input type="checkbox" id="ws-char-imggen-toggle" ${bc.imgGenEnabled ? 'checked' : ''}>
                        <span class="kkt-slider"></span>
                    </label>
                    <span class="ws-chev"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
                </div>
            </div>
            <div class="ws-fold" id="ws-char-fold"><div>
                <div class="ws-row ws-subhead ${promptsOpen ? 'open' : ''}" id="ws-char-prompt-head">
                    <div class="ws-label">提示词</div>
                    <span class="ws-chev ws-chev-sub"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
                </div>
                <div class="ws-simplefold ${promptsOpen ? 'open' : ''}" id="ws-char-prompt-fold"><div style="padding: 0 16px 14px;">
                    <div class="ws-prompt-caption">正面</div>
                    <textarea id="ws-char-positive" class="ws-textarea" style="min-height: 70px;">${wsEsc(bc.imgGenPositive || '')}</textarea>
                    <div class="ws-prompt-caption" style="margin-top: 12px;">负面</div>
                    <textarea id="ws-char-negative" class="ws-textarea" style="min-height: 54px;">${wsEsc(bc.imgGenNegative || '')}</textarea>
                </div></div>

                <div class="ws-row" style="flex-direction: column; align-items: stretch;">
                    <div class="ws-ref-head">
                        <div class="ws-label">锁脸参考图</div>
                        <button type="button" class="ws-link-btn" data-refadd="face">＋ 添加</button>
                    </div>
                    <div class="ws-ref-grid" id="ws-ref-grid-face"></div>
                    <div class="ws-ref-head" style="margin-top: 16px;">
                        <div class="ws-label">画面参考图</div>
                        <button type="button" class="ws-link-btn" data-refadd="scene">＋ 添加</button>
                    </div>
                    <div class="ws-ref-grid" id="ws-ref-grid-scene"></div>
                    <div style="display: flex; align-items: center; gap: 10px; margin-top: 16px;">
                        <div class="ws-label" style="white-space: nowrap;">锁脸强度</div>
                        <input type="range" id="ws-char-refstrength" min="10" max="100" step="5" value="${refStrengthPct}" style="flex: 1; accent-color: #111;">
                        <div class="ws-label" id="ws-char-refstrength-val" style="width: 48px; text-align: right;">${refStrengthPct}%</div>
                    </div>
                    <input type="file" id="ws-ref-upload-face" accept="image/*" multiple style="display: none;">
                    <input type="file" id="ws-ref-upload-scene" accept="image/*" multiple style="display: none;">
                </div>
            </div></div>
        `;

        // 生图配置折叠
        const charCard = document.getElementById('workshop-char-card');
        const charFoldHead = panel.querySelector('#ws-char-fold-head');
        const charFoldOpen = !(db.workshopSettings.foldState && db.workshopSettings.foldState.char === false);
        if (charCard) charCard.classList.toggle('open', charFoldOpen);
        if (charFoldHead) {
            charFoldHead.addEventListener('click', async (e) => {
                if (e.target.closest('[data-no-fold]') || e.target.closest('.kkt-switch')) return;
                const open = !(charCard && charCard.classList.contains('open'));
                if (charCard) charCard.classList.toggle('open', open);
                db.workshopSettings.foldState = { ...(db.workshopSettings.foldState || {}), char: open };
                await saveData();
            });
        }

        // 总开关
        panel.querySelector('#ws-char-imggen-toggle').addEventListener('change', async (e) => {
            bc.imgGenEnabled = e.target.checked;
            await saveData();
        });

        // 画面比例（右上角下拉）
        panel.querySelector('#ws-char-ratio').addEventListener('change', async (e) => {
            bc.imgGenAspectRatio = e.target.value;
            await saveData();
        });

        // 提示词小折叠
        const promptHead = panel.querySelector('#ws-char-prompt-head');
        const promptFold = panel.querySelector('#ws-char-prompt-fold');
        promptHead.addEventListener('click', async () => {
            const open = !(promptFold && promptFold.classList.contains('open'));
            if (promptFold) promptFold.classList.toggle('open', open);
            promptHead.classList.toggle('open', open);
            bc.imgGenPromptsOpen = open;
            await saveData();
        });

        // 提示词
        panel.querySelector('#ws-char-positive').addEventListener('change', async (e) => {
            bc.imgGenPositive = e.target.value.trim();
            await saveData();
        });
        panel.querySelector('#ws-char-negative').addEventListener('change', async (e) => {
            bc.imgGenNegative = e.target.value.trim();
            await saveData();
        });

        // 锁脸强度
        const strengthInput = panel.querySelector('#ws-char-refstrength');
        const strengthVal = panel.querySelector('#ws-char-refstrength-val');
        if (strengthInput) {
            const syncStrengthLabel = () => {
                if (strengthVal) strengthVal.textContent = strengthInput.value + '%';
            };
            strengthInput.addEventListener('input', syncStrengthLabel);
            strengthInput.addEventListener('change', async () => {
                bc.imgGenRefStrength = Number(strengthInput.value) / 100;
                syncStrengthLabel();
                await saveData();
            });
        }

        // ── 参考图：锁脸 / 画面 两块 ──
        const getRefs = () => { if (!Array.isArray(bc.imgGenRefs)) bc.imgGenRefs = []; return bc.imgGenRefs; };
        const kindOf = (r) => (r && r.kind === 'scene' ? 'scene' : 'face');

        const renderRefs = () => {
            ['face', 'scene'].forEach(kind => {
                const grid = panel.querySelector('#ws-ref-grid-' + kind);
                if (!grid) return;
                const list = getRefs().filter(r => kindOf(r) === kind && r.src);
                if (!list.length) {
                    grid.innerHTML = '<div class="ws-empty" style="grid-column: 1 / -1; padding: 12px;">还没有</div>';
                    return;
                }
                grid.innerHTML = list.map(r => `
                    <div class="ws-ref-item" data-rid="${r.id}">
                        <img src="${r.src}" alt="">
                        <button type="button" class="ws-ref-x" data-del="${r.id}" aria-label="删除">×</button>
                    </div>`).join('');
                grid.querySelectorAll('[data-del]').forEach(btn => {
                    btn.addEventListener('click', async (e) => {
                        e.stopPropagation();
                        bc.imgGenRefs = getRefs().filter(r => String(r.id) !== String(btn.dataset.del));
                        await saveData();
                        renderRefs();
                        showToast('已删除这张');
                    });
                });
            });
        };

        const readFile = (file) => new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });

        panel.querySelectorAll('[data-refadd]').forEach(btn => {
            const kind = btn.dataset.refadd === 'scene' ? 'scene' : 'face';
            const input = panel.querySelector('#ws-ref-upload-' + kind);
            btn.addEventListener('click', () => input && input.click());
            if (!input) return;
            input.addEventListener('change', async (e) => {
                const files = Array.from(e.target.files || []);
                if (!files.length) return;
                let added = 0;
                for (const file of files) {
                    if (file.size > 5 * 1024 * 1024) {
                        showToast(`${file.name} 超过 5MB，已跳过`);
                        continue;
                    }
                    try {
                        const src = await readFile(file);
                        getRefs().push({ id: 'ref_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), src, kind });
                        added++;
                    } catch (err) {
                        console.error('Failed to read reference image:', err);
                    }
                }
                await saveData();
                renderRefs();
                e.target.value = null;
                if (added) showToast(`已添加 ${added} 张${kind === 'scene' ? '画面' : '锁脸'}参考图`);
            });
        });

        renderRefs();
    };

    renderCharPanel();
    if (typeof renderWorkshopOutfitPanel === 'function') renderWorkshopOutfitPanel();
}
// ── 造型（独立区块）：列表选择 + 弹窗编辑 ──
let wsOutfitEditingId = null;

function wsOutfitContext() {
    if (typeof getWorkshopActiveChar !== 'function' || typeof ensureWorkshopBoundChar !== 'function') return null;
    const char = getWorkshopActiveChar();
    if (!char) return null;
    return { bc: ensureWorkshopBoundChar(char.id) };
}

function wsEnsureOutfitModal() {
    if (document.getElementById('ws-outfit-modal')) return;
    const host = document.querySelector('.phone-screen') || document.body;
    const modal = document.createElement('div');
    modal.id = 'ws-outfit-modal';
    modal.innerHTML = `
        <div class="wom-panel" role="dialog" aria-modal="true">
            <div class="wom-head">
                <div class="wom-title" id="wom-title">新增造型</div>
                <button type="button" class="wom-close" id="wom-close" aria-label="关闭">×</button>
            </div>
            <div class="wom-body">
                <label class="wom-label" for="wom-name">名字</label>
                <input type="text" class="ws-input" id="wom-name" placeholder="例：冬装 / 睡衣 / 制服" autocomplete="off">
                <label class="wom-label" for="wom-prompt">外观提示词</label>
                <textarea class="ws-textarea" id="wom-prompt" placeholder="例：white down jacket, red scarf, snow boots"></textarea>
            </div>
            <div class="wom-foot">
                <button type="button" class="wom-del" id="wom-del">删除</button>
                <button type="button" class="wom-btn" id="wom-cancel">取消</button>
                <button type="button" class="wom-btn primary" id="wom-save">保存</button>
            </div>
        </div>`;
    host.appendChild(modal);

    modal.querySelector('#wom-close').addEventListener('click', wsCloseOutfitModal);
    modal.querySelector('#wom-cancel').addEventListener('click', wsCloseOutfitModal);
    modal.querySelector('#wom-save').addEventListener('click', wsSaveOutfitModal);
    modal.querySelector('#wom-del').addEventListener('click', wsDeleteOutfitFromModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) wsCloseOutfitModal(); });
}

function wsOpenOutfitModal(outfitId) {
    wsEnsureOutfitModal();
    const modal = document.getElementById('ws-outfit-modal');
    const ctx = wsOutfitContext();
    if (!modal || !ctx) return;
    wsOutfitEditingId = outfitId || null;
    const o = outfitId ? (ctx.bc.imgGenOutfits || []).find(x => String(x.id) === String(outfitId)) : null;
    modal.querySelector('#wom-title').textContent = o ? '编辑造型' : '新增造型';
    modal.querySelector('#wom-name').value = o ? (o.name || '') : '';
    modal.querySelector('#wom-prompt').value = o ? (o.prompt || '') : '';
    modal.querySelector('#wom-del').style.display = o ? 'block' : 'none';
    modal.style.display = 'flex';
    setTimeout(() => {
        const input = modal.querySelector('#wom-name');
        if (input) input.focus();
    }, 60);
}

function wsCloseOutfitModal() {
    const modal = document.getElementById('ws-outfit-modal');
    if (modal) modal.style.display = 'none';
    wsOutfitEditingId = null;
}

async function wsSaveOutfitModal() {
    const ctx = wsOutfitContext();
    const modal = document.getElementById('ws-outfit-modal');
    if (!ctx || !modal) return;
    const bc = ctx.bc;
    const name = modal.querySelector('#wom-name').value.trim();
    const prompt = modal.querySelector('#wom-prompt').value.trim();
    if (!name && !prompt) {
        showToast('名字和外观词至少写一样');
        return;
    }
    if (!Array.isArray(bc.imgGenOutfits)) bc.imgGenOutfits = [];
    if (wsOutfitEditingId) {
        const o = bc.imgGenOutfits.find(x => String(x.id) === String(wsOutfitEditingId));
        if (o) {
            o.name = name || '未命名';
            o.prompt = prompt;
        }
    } else {
        const id = 'outfit_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        bc.imgGenOutfits.push({ id: id, name: name || '未命名', prompt: prompt });
        if (!Array.isArray(bc.imgGenOutfitIds)) bc.imgGenOutfitIds = [];
        if (!bc.imgGenOutfitIds.length) bc.imgGenOutfitIds.push(id);
        bc.imgGenOutfitId = bc.imgGenOutfitIds[0] || '';
    }
    await saveData();
    wsCloseOutfitModal();
    renderWorkshopOutfitPanel();
}

async function wsDeleteOutfitFromModal() {
    const ctx = wsOutfitContext();
    if (!ctx || !wsOutfitEditingId) return;
    if (!confirm('删掉这套造型？')) return;
    const bc = ctx.bc;
    bc.imgGenOutfits = (bc.imgGenOutfits || []).filter(x => String(x.id) !== String(wsOutfitEditingId));
    bc.imgGenOutfitIds = (Array.isArray(bc.imgGenOutfitIds) ? bc.imgGenOutfitIds : []).filter(x => String(x) !== String(wsOutfitEditingId));
    bc.imgGenOutfitId = bc.imgGenOutfitIds[0] || '';
    await saveData();
    wsCloseOutfitModal();
    renderWorkshopOutfitPanel();
}

function renderWorkshopOutfitPanel() {
    const box = document.getElementById('workshop-outfit-panel');
    if (!box) return;
    const char = (typeof getWorkshopActiveChar === 'function') ? getWorkshopActiveChar() : null;
    if (!char) {
        box.innerHTML = '<div class="ws-empty" style="margin: 14px 16px;">还没有角色</div>';
        return;
    }
    const bc = ensureWorkshopBoundChar(char.id);

    box.innerHTML = `
        <div class="ws-outfit-pad">
            <div class="ws-outfit-list ${bc.imgGenOutfitAuto ? 'is-locked' : ''}" id="ws-outfit-list"></div>
            <div class="ws-outfit-foot">
                <button type="button" class="ws-link-btn" id="ws-outfit-add">＋ 新增造型</button>
                <label class="ws-outfit-auto" data-no-fold>
                    <span>按剧情选</span>
                    <span class="kkt-switch kkt-switch-small">
                        <input type="checkbox" id="ws-outfit-auto" ${bc.imgGenOutfitAuto ? 'checked' : ''}>
                        <span class="kkt-slider"></span>
                    </span>
                </label>
            </div>
        </div>`;

    const list = box.querySelector('#ws-outfit-list');

    const selIds = () => {
        if (!Array.isArray(bc.imgGenOutfitIds)) bc.imgGenOutfitIds = [];
        return bc.imgGenOutfitIds;
    };

    const renderList = () => {
        const outs = (typeof wsOutfitList === 'function') ? wsOutfitList(bc) : (bc.imgGenOutfits || []);
        const ids = selIds().map(String);
        const noneOn = ids.length === 0;

        const rowHTML = (id, name, sub, on) => `
            <div class="ws-outfit-item ${on ? 'on' : ''}" data-id="${id}">
                <span class="ws-outfit-dot"></span>
                <div class="ws-outfit-text">
                    <div class="ws-outfit-name-text">${wsEsc(name)}</div>
                    ${sub ? `<div class="ws-outfit-sub">${wsEsc(sub)}</div>` : ''}
                </div>
                ${id ? `<button type="button" class="ws-outfit-edit" data-edit="${id}" aria-label="编辑">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>
                </button>` : ''}
            </div>`;

        list.innerHTML = rowHTML('', '不换造型', '只用角色的正面提示词', noneOn) +
            outs.map(o => {
                const p = String(o.prompt || '').trim();
                const sub = p ? (p.length > 34 ? p.slice(0, 34) + '…' : p) : '还没填外观词';
                return rowHTML(o.id, o.name || '未命名', sub, ids.includes(String(o.id)));
            }).join('');

        list.querySelectorAll('.ws-outfit-item').forEach(item => {
            item.addEventListener('click', async (e) => {
                if (e.target.closest('[data-edit]')) return;
                if (bc.imgGenOutfitAuto) {
                    showToast('现在是「按剧情选」，关掉才能自己挑');
                    return;
                }
                const id = item.dataset.id || '';
                const arr = selIds();
                if (!id) {
                    bc.imgGenOutfitIds = [];
                } else {
                    const idx = arr.findIndex(x => String(x) === String(id));
                    if (idx >= 0) arr.splice(idx, 1);
                    else arr.push(id);
                }
                // 单值字段留一份，兼容旧逻辑
                bc.imgGenOutfitId = (bc.imgGenOutfitIds && bc.imgGenOutfitIds[0]) || '';
                await saveData();
                renderList();
            });
        });

        list.querySelectorAll('[data-edit]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                wsOpenOutfitModal(btn.dataset.edit);
            });
        });
    };

    renderList();

    box.querySelector('#ws-outfit-add').addEventListener('click', () => wsOpenOutfitModal(null));

    const auto = box.querySelector('#ws-outfit-auto');
    if (auto) {
        auto.addEventListener('change', async (e) => {
            bc.imgGenOutfitAuto = !!e.target.checked;
            await saveData();
            list.classList.toggle('is-locked', bc.imgGenOutfitAuto);
        });
    }
}
