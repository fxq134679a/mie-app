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
    // 参考图用法（lock=锁脸，style=只借画面）与强度（0.1~1，对应界面 10%~100%）
    if (bc.imgGenRefMode !== 'lock' && bc.imgGenRefMode !== 'style') { bc.imgGenRefMode = 'lock'; changed = true; }
    if (!(Number(bc.imgGenRefStrength) > 0)) { bc.imgGenRefStrength = 0.6; changed = true; }
    // 造型库、当前造型、AI 自动挑造型、默认风格、主体
    if (!Array.isArray(bc.imgGenOutfits)) { bc.imgGenOutfits = []; changed = true; }
    if (typeof bc.imgGenOutfitId !== 'string') { bc.imgGenOutfitId = ''; changed = true; }
    if (typeof bc.imgGenOutfitAuto !== 'boolean') { bc.imgGenOutfitAuto = false; changed = true; }
    if (typeof bc.imgGenStyleId !== 'string') { bc.imgGenStyleId = ''; changed = true; }
    if (!bc.imgGenSubject) { bc.imgGenSubject = 'person'; changed = true; }
    if (changed) saveData();
}

function getWorkshopActiveChar() {
    if (!db.workshopSettings || !db.workshopSettings.activeCharId) return null;
    const char = db.characters.find(c => c.id === db.workshopSettings.activeCharId);
    return char || null;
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
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.remarkName || c.name || c.realName || '角色';
            select.appendChild(opt);
        });
        // 恢复上次选中的角色；没有记录就默认第一个
        if (!db.workshopSettings.activeCharId || !db.characters.some(c => c.id === db.workshopSettings.activeCharId)) {
            db.workshopSettings.activeCharId = db.characters.length ? db.characters[0].id : '';
        }
        select.value = db.workshopSettings.activeCharId || '';
    };
    renderSelect();

    select.addEventListener('change', async () => {
        db.workshopSettings.activeCharId = select.value;
        await saveData();
        renderCharPanel();
    });

    // ── 当前角色的专属配置面板 ──
    const renderCharPanel = async () => {
        const char = getWorkshopActiveChar();
        if (!char) {
            panel.innerHTML = '<div class="ws-empty" style="margin: 14px 16px;">还没有角色</div>';
            return;
        }
        const bc = ensureWorkshopBoundChar(char.id);
        const charName = char.remarkName || char.name || char.realName || '角色';
        const ratioVal = bc.imgGenAspectRatio || '';
        const refMode = bc.imgGenRefMode === 'style' ? 'style' : 'lock';
        const refStrengthPct = Math.round((Number(bc.imgGenRefStrength) || 0.6) * 100);
        const subjectVal = bc.imgGenSubject || 'person';
        const stylePresets = (typeof wsStylePresetList === 'function') ? wsStylePresetList() : [];

        panel.innerHTML = `
            <div class="ws-sec-head ws-fold-head" id="ws-char-fold-head">
                <div>
                    <div class="ws-sec-title">${wsEsc(charName)} · 生图配置</div>
                </div>
                <div style="display: flex; align-items: center; gap: 12px;">
                    <label class="kkt-switch" data-no-fold>
                        <input type="checkbox" id="ws-char-imggen-toggle" ${bc.imgGenEnabled ? 'checked' : ''}>
                        <span class="kkt-slider"></span>
                    </label>
                    <span class="ws-chev"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
                </div>
            </div>
            <div class="ws-fold" id="ws-char-fold"><div>
            <div id="ws-char-disabled-hint" style="display: ${bc.imgGenEnabled ? 'none' : 'block'}; margin: 0 16px 10px; font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub); line-height: 1.5;">开关关着：下面的配置不参与出图（不会影响你查看和修改）。</div>
            <div id="ws-char-imggen-panel" style="display: block;">
                <div class="ws-row" style="flex-direction: column; align-items: stretch;">
                    <div class="ws-label" style="margin-bottom: 8px;">画面比例</div>
                    <div class="ws-pill-row" id="ws-char-ratio-row">
                        ${[['', '默认'], ['1:1', '1:1'], ['3:4', '3:4'], ['4:3', '4:3'], ['9:16', '9:16'], ['16:9', '16:9']]
                            .map(([v, t]) => `<button type="button" class="ws-pill ws-ratio-pill ${ratioVal === v ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}
                    </div>
                </div>
                <div class="ws-row" style="flex-direction: column; align-items: stretch; border-top: 1px solid var(--ws-line);">
                    <div class="ws-label" style="margin-bottom: 8px;">正面提示词</div>
                    <textarea id="ws-char-positive" class="ws-textarea" placeholder="正面提示词">${wsEsc(bc.imgGenPositive || '')}</textarea>
                    <div class="ws-label" style="margin: 12px 0 8px;">负面提示词</div>
                    <textarea id="ws-char-negative" class="ws-textarea" style="min-height: 60px;" placeholder="负面提示词">${wsEsc(bc.imgGenNegative || '')}</textarea>
                </div>
                <div class="ws-row" style="flex-direction: column; align-items: stretch; border-top: 1px solid var(--ws-line);">
                    <div class="ws-subhead" id="ws-char-outfit-head" style="display: flex; justify-content: space-between; align-items: center;">
                        <div class="ws-label">造型</div>
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <label style="display: flex; align-items: center; gap: 8px;" data-no-fold>
                                <span style="font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub);">AI 按剧情挑</span>
                                <span class="kkt-switch kkt-switch-small">
                                    <input type="checkbox" id="ws-char-outfit-auto" ${bc.imgGenOutfitAuto ? 'checked' : ''}>
                                    <span class="kkt-slider"></span>
                                </span>
                            </label>
                            <span class="ws-chev ws-chev-sub"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
                        </div>
                    </div>
                    <div class="ws-subfold" id="ws-char-outfit-fold"><div>
                        <div class="ws-pill-row" id="ws-char-outfit-row" style="margin-top: 10px;"></div>
                        <div id="ws-char-outfit-editor"></div>
                        <button type="button" class="ws-btn" id="ws-char-outfit-add" style="margin-top: 10px; align-self: flex-start;">+ 新增造型</button>
                        <div style="font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub); line-height: 1.55; margin-top: 8px;">一套造型 = 一个名字 + 一段外观提示词（例：冬装 = white down jacket, scarf, snow boots）。开了「AI 按剧情挑」，聊天里出图会按描述从这些造型里自己选；关着就用当前选中的那套。</div>
                    </div></div>
                </div>
                <div class="ws-row" style="flex-direction: column; align-items: stretch; border-top: 1px solid var(--ws-line);">
                    <div class="ws-label" style="margin-bottom: 8px;">默认风格</div>
                    <select id="ws-char-style" class="ws-select">
                        <option value="">跟随全局默认</option>
                        ${stylePresets.map(p => `<option value="${p.id}" ${String(bc.imgGenStyleId) === String(p.id) ? 'selected' : ''}>${wsEsc(p.name || '未命名')}</option>`).join('')}
                    </select>
                    <div style="font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub); line-height: 1.55; margin-top: 8px;">风格预设是全局的（在工坊上方「风格预设」里下拉选、点「管理」增删）。留「跟随全局默认」就用上面选的那个；物品／风景出图会自动换成主体映射里指定的那一套。</div>
                </div>
                <div class="ws-row" style="flex-direction: column; align-items: stretch; border-top: 1px solid var(--ws-line);">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                        <div class="ws-label">参考图</div>
                        <div style="display: flex; gap: 6px;">
                            <input type="file" id="ws-char-ref-upload" accept="image/*" multiple style="display: none;">
                            <button type="button" class="ws-btn" id="ws-char-ref-add-btn">+ 添加</button>
                            <button type="button" class="ws-btn" id="ws-char-ref-del-btn">删除</button>
                        </div>
                    </div>
                    <div class="ws-ref-grid" id="ws-char-ref-grid"></div>
                    <div id="ws-char-ref-delbar" style="display: none; margin-top: 8px;">
                        <button type="button" class="ws-btn ws-btn-dark" id="ws-char-ref-delok-btn">删除选中 (0)</button>
                    </div>
                </div>
                <div class="ws-row" style="flex-direction: column; align-items: stretch; border-top: 1px solid var(--ws-line);">
                    <div class="ws-label" style="margin-bottom: 8px;">参考图怎么用</div>
                    <div class="ws-pill-row" id="ws-char-refmode-row">
                        <button type="button" class="ws-pill ws-refmode-pill ${refMode === 'lock' ? 'on' : ''}" data-v="lock">锁脸</button>
                        <button type="button" class="ws-pill ws-refmode-pill ${refMode === 'style' ? 'on' : ''}" data-v="style">只借画面</button>
                    </div>
                    <div style="display: flex; align-items: center; gap: 10px; margin-top: 14px;">
                        <div class="ws-label" style="white-space: nowrap;">锁脸强度</div>
                        <input type="range" id="ws-char-refstrength" min="10" max="100" step="5" value="${refStrengthPct}" style="flex: 1; accent-color: #111;">
                        <div class="ws-label" id="ws-char-refstrength-val" style="width: 48px; text-align: right;">${refStrengthPct}%</div>
                    </div>
                    <div style="font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub); line-height: 1.55; margin-top: 8px;">越高越贴参考图的脸，太高会让姿势、场景、构图被参考图带跑（溶图）。锁脸只有在支持参考图的接口上才生效；「只借画面」时这个值就是画风/构图的贴近程度。</div>
                </div>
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
        panel.querySelector('#ws-char-imggen-toggle').addEventListener('change', async (e) => {
            bc.imgGenEnabled = e.target.checked;
            const hint = panel.querySelector('#ws-char-disabled-hint');
            if (hint) hint.style.display = e.target.checked ? 'none' : 'block';
            await saveData();
        });

        // 比例
        panel.querySelectorAll('.ws-ratio-pill').forEach(pill => {
            pill.addEventListener('click', async () => {
                bc.imgGenAspectRatio = pill.dataset.v;
                panel.querySelectorAll('.ws-ratio-pill').forEach(p => p.classList.toggle('on', p === pill));
                await saveData();
            });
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

        // ── 造型（外观预设） ──
        const outfitRow = panel.querySelector('#ws-char-outfit-row');
        const outfitEditor = panel.querySelector('#ws-char-outfit-editor');

        // 造型折叠
        const outfitFold = panel.querySelector('#ws-char-outfit-fold');
        const outfitHead = panel.querySelector('#ws-char-outfit-head');
        const outfitOpen = !(db.workshopSettings.foldState && db.workshopSettings.foldState.outfit === false);
        if (outfitFold) outfitFold.classList.toggle('open', outfitOpen);
        if (outfitHead) outfitHead.classList.toggle('open', outfitOpen);
        if (outfitHead && outfitFold) {
            outfitHead.addEventListener('click', async (e) => {
                if (e.target.closest('[data-no-fold]') || e.target.closest('.kkt-switch')) return;
                const open = !outfitFold.classList.contains('open');
                outfitFold.classList.toggle('open', open);
                outfitHead.classList.toggle('open', open);
                db.workshopSettings.foldState = { ...(db.workshopSettings.foldState || {}), outfit: open };
                await saveData();
            });
        }

        const renderOutfits = () => {
            const outs = (typeof wsOutfitList === 'function') ? wsOutfitList(bc) : (bc.imgGenOutfits || []);
            outfitRow.innerHTML = `<button type="button" class="ws-pill ws-outfit-pill ${!bc.imgGenOutfitId ? 'on' : ''}" data-id="">不换造型</button>` +
                outs.map(o => `<button type="button" class="ws-pill ws-outfit-pill ${String(bc.imgGenOutfitId) === String(o.id) ? 'on' : ''}" data-id="${o.id}">${wsEsc(o.name || '未命名')}</button>`).join('');

            outfitEditor.innerHTML = outs.length ? outs.map(o => `
                <div data-oid="${o.id}" style="border: 1px solid var(--ws-line); border-radius: 12px; padding: 10px; margin-top: 10px; background: rgba(255,255,255,0.6);">
                    <input type="text" class="ws-input ws-outfit-name" data-oid="${o.id}" value="${wsEsc(o.name || '')}" placeholder="造型名字，例：冬装" style="margin-bottom: 6px;">
                    <textarea class="ws-textarea ws-outfit-prompt" data-oid="${o.id}" placeholder="这套造型的外观提示词，例：white down jacket, red scarf, snow boots" style="min-height: 56px;">${wsEsc(o.prompt || '')}</textarea>
                    <button type="button" class="ws-btn ws-outfit-del" data-oid="${o.id}" style="margin-top: 6px;">删除这套</button>
                </div>`).join('') : '';

            outfitRow.querySelectorAll('.ws-outfit-pill').forEach(pill => {
                pill.addEventListener('click', async () => {
                    bc.imgGenOutfitId = pill.dataset.id || '';
                    outfitRow.querySelectorAll('.ws-outfit-pill').forEach(p => p.classList.toggle('on', p === pill));
                    await saveData();
                });
            });

            outfitEditor.querySelectorAll('.ws-outfit-name').forEach(input => {
                input.addEventListener('change', async () => {
                    const o = (bc.imgGenOutfits || []).find(x => String(x.id) === String(input.dataset.oid));
                    if (!o) return;
                    o.name = input.value.trim();
                    await saveData();
                    renderOutfits();
                });
            });
            outfitEditor.querySelectorAll('.ws-outfit-prompt').forEach(ta => {
                ta.addEventListener('change', async () => {
                    const o = (bc.imgGenOutfits || []).find(x => String(x.id) === String(ta.dataset.oid));
                    if (!o) return;
                    o.prompt = ta.value.trim();
                    await saveData();
                });
            });
            outfitEditor.querySelectorAll('.ws-outfit-del').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const oid = btn.dataset.oid;
                    bc.imgGenOutfits = (bc.imgGenOutfits || []).filter(x => String(x.id) !== String(oid));
                    if (String(bc.imgGenOutfitId) === String(oid)) bc.imgGenOutfitId = '';
                    await saveData();
                    renderOutfits();
                });
            });
        };

        renderOutfits();

        panel.querySelector('#ws-char-outfit-add').addEventListener('click', async () => {
            if (!Array.isArray(bc.imgGenOutfits)) bc.imgGenOutfits = [];
            const id = 'outfit_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
            bc.imgGenOutfits.push({ id: id, name: '', prompt: '' });
            if (!bc.imgGenOutfitId) bc.imgGenOutfitId = id;
            await saveData();
            renderOutfits();
        });

        const outfitAuto = panel.querySelector('#ws-char-outfit-auto');
        if (outfitAuto) {
            outfitAuto.addEventListener('change', async (e) => {
                bc.imgGenOutfitAuto = !!e.target.checked;
                await saveData();
            });
        }

        // ── 默认风格 / 主体 ──
        const styleSelect = panel.querySelector('#ws-char-style');
        if (styleSelect) {
            styleSelect.addEventListener('change', async (e) => {
                bc.imgGenStyleId = e.target.value;
                await saveData();
            });
        }

        panel.querySelectorAll('.ws-subject-pill').forEach(pill => {
            pill.addEventListener('click', async () => {
                bc.imgGenSubject = pill.dataset.v || 'person';
                panel.querySelectorAll('.ws-subject-pill').forEach(p => p.classList.toggle('on', p === pill));
                await saveData();
            });
        });


        // ── 参考图用法 + 锁脸强度 ──
        panel.querySelectorAll('.ws-refmode-pill').forEach(pill => {
            pill.addEventListener('click', async () => {
                bc.imgGenRefMode = pill.dataset.v === 'style' ? 'style' : 'lock';
                panel.querySelectorAll('.ws-refmode-pill').forEach(p => p.classList.toggle('on', p === pill));
                await saveData();
            });
        });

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

        // ── 参考图 ──
        let deleteMode = false;
        const delSel = new Set();

        const getRefs = () => { if (!Array.isArray(bc.imgGenRefs)) bc.imgGenRefs = []; return bc.imgGenRefs; };

        const exitDeleteMode = () => {
            deleteMode = false;
            delSel.clear();
            const bar = panel.querySelector('#ws-char-ref-delbar');
            if (bar) bar.style.display = 'none';
            renderRefs();
        };

        const renderRefs = () => {
            const grid = panel.querySelector('#ws-char-ref-grid');
            if (!grid) return;
            const refs = getRefs();
            if (refs.length === 0) {
                grid.innerHTML = '<div class="ws-empty" style="grid-column: 1 / -1; padding: 14px;">暂无参考图</div>';
                return;
            }
            grid.innerHTML = '';
            refs.forEach(ref => {
                const item = document.createElement('div');
                item.className = 'ws-ref-item' + (deleteMode && delSel.has(ref.id) ? ' del-sel' : '');
                item.innerHTML = `<img src="${ref.src}" alt=""><div class="ws-ref-mask">${deleteMode && delSel.has(ref.id) ? '✓' : ''}</div>`;
                if (deleteMode) {
                    item.addEventListener('click', () => {
                        if (delSel.has(ref.id)) delSel.delete(ref.id); else delSel.add(ref.id);
                        renderRefs();
                    });
                }
                grid.appendChild(item);
            });
        };

        const addBtn = panel.querySelector('#ws-char-ref-add-btn');
        const uploadInput = panel.querySelector('#ws-char-ref-upload');
        addBtn.addEventListener('click', () => uploadInput.click());
        uploadInput.addEventListener('change', async (e) => {
            const files = Array.from(e.target.files || []);
            if (!files.length) return;
            const refs = getRefs();
            for (const file of files) {
                if (file.size > 5 * 1024 * 1024) {
                    showToast(`${file.name} 超过 5MB，已跳过`);
                    continue;
                }
                try {
                    const src = await new Promise((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result);
                        reader.onerror = reject;
                        reader.readAsDataURL(file);
                    });
                    refs.push({ id: 'ref_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), src });
                } catch (err) {
                    console.error('Failed to read reference image:', err);
                }
            }
            await saveData();
            renderRefs();
            e.target.value = null;
            showToast(`已添加 ${files.length} 张参考图`);
        });

        const delBtn = panel.querySelector('#ws-char-ref-del-btn');
        delBtn.addEventListener('click', () => {
            if (deleteMode) { exitDeleteMode(); return; }
            if (getRefs().length === 0) { showToast('暂无参考图'); return; }
            deleteMode = true;
            delSel.clear();
            delBtn.textContent = '取消';
            const bar = panel.querySelector('#ws-char-ref-delbar');
            if (bar) bar.style.display = 'block';
            renderRefs();
        });

        panel.querySelector('#ws-char-ref-delok-btn').addEventListener('click', async () => {
            if (delSel.size === 0) { showToast('请先点选要删除的图片'); return; }
            const n = delSel.size;
            const refs = getRefs();
            bc.imgGenRefs = refs.filter(r => !delSel.has(r.id));
            await saveData();
            const btn = panel.querySelector('#ws-char-ref-del-btn');
            if (btn) btn.textContent = '删除';
            exitDeleteMode();
            showToast(`已删除 ${n} 张`);
        });

        renderRefs();
    };

    renderCharPanel();
}
