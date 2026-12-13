document.addEventListener('DOMContentLoaded', () => {
    const myProfileHtml = `
        <header class="app-header">
            <button class="back-btn" data-target="contacts-screen">‹</button>
            <div class="title-container"><h1 class="title">我的档案</h1></div>
            <div class="action-btn-group">
                <button type="button" class="mp-edit-btn" id="mp-edit-btn">编辑</button>
            </div>
        </header>
        <main class="content" style="padding: 0; display: flex; flex-direction: column;">
            <!-- 背景模糊层（黑白简约模式下隐藏） -->
            <div id="mp-bg-blur" class="mp-bg-blur"></div>

            <!-- 身份切换：大号 / 小号 -->
            <div class="mp-seg" id="mp-seg">
                <button type="button" class="mp-seg-btn active" data-view="main">大号</button>
                <button type="button" class="mp-seg-btn" data-view="alt">小号</button>
            </div>

            <!-- 顶部头像轮播 -->
            <div class="mp-carousel-container">
                <div class="mp-carousel" id="mp-carousel">
                    <!-- JS 动态生成头像卡片 -->
                </div>
                <div class="mp-carousel-indicators" id="mp-carousel-indicators"></div>
            </div>

            <!-- 信息编辑区 -->
            <div class="mp-info-container" id="mp-info-container">
                <div class="mp-info-header">
                    <span class="mp-section-title">基础档案</span>
                </div>

                <div class="mp-input-group">
                    <input type="text" id="mp-name-input" class="mp-transparent-input title-input" placeholder="输入昵称">
                </div>
                
                <div class="mp-input-group">
                    <textarea id="mp-persona-input" class="mp-transparent-input" rows="4" placeholder="在此输入通用人设/状态描述..."></textarea>
                </div>

                <div class="mp-divider"></div>

                <div class="mp-section-title" style="margin-bottom: 10px;">已绑定角色</div>
                <div class="mp-tags-container" id="mp-tags-container">
                    <!-- JS 生成 Tag -->
                    <button class="mp-tag-add mp-edit-only" id="mp-add-binding-btn">+ 添加</button>
                </div>
            </div>

            <!-- 底部编辑栏（仅编辑模式显示） -->
            <div class="mp-bottom-bar mp-edit-only">
                <button class="btn btn-primary mp-save-btn" id="mp-save-btn">保存并同步当前人设</button>
                <div class="mp-secondary-actions">
                    <button type="button" class="mp-secondary-btn" id="mp-set-active-btn">设为展示名片</button>
                    <button type="button" class="mp-secondary-btn mp-secondary-danger" id="mp-delete-persona-btn">删除此档案</button>
                </div>
            </div>
        </main>

        <!-- 小号设置面板 -->
        <div id="mp-alt-panel" class="mp-alt-panel" style="display:none;">
            <div class="mp-alt-list" id="mp-alt-list"></div>
            <div class="mp-alt-empty" id="mp-alt-empty" style="display:none">还没有小号，点上面的「＋ 新建小号」创建一个</div>
            <div class="mp-alt-avatar-row">
                <img id="mp-alt-avatar-img" class="mp-alt-avatar" src="" alt="">
                <div class="mp-alt-avatar-side">
                    <div class="mp-section-title" id="mp-alt-title">小号设置</div>
                    <div class="mp-alt-status" id="mp-alt-status"></div>
                </div>
            </div>
            <div class="mp-input-group"><input type="text" id="mp-alt-name" class="mp-transparent-input title-input" placeholder="网名"></div>
            <div class="mp-input-group"><textarea id="mp-alt-persona" class="mp-transparent-input" rows="3" placeholder="小号的说话方式 / 人设"></textarea></div>
            <div class="mp-input-group" id="mp-alt-hint-row"><input type="text" id="mp-alt-hint" class="mp-transparent-input" placeholder="对外的身份说法（例：同城大学生）"></div>
            <div class="mp-input-group" id="mp-alt-tell-row"><input type="text" id="mp-alt-tell" class="mp-transparent-input" placeholder="会露出的破绽（例：句尾爱加「啧」）"></div>
            <div class="mp-alt-actions">
                <button type="button" class="btn btn-primary" id="mp-alt-chat">去聊天</button>
                <button type="button" class="btn btn-danger" id="mp-alt-delete">删除小号</button>
            </div>
        </div>
        <input type="file" id="mp-alt-avatar-upload" accept="image/*" style="display:none;">

        <!-- 专属设定侧滑板 -->
        <div id="mp-exclusive-sheet" class="action-sheet-overlay" style="align-items: flex-end;">
            <div class="action-sheet-content mp-exclusive-panel">
                <div class="mp-panel-header">
                    <div class="mp-panel-char-info">
                        <img src="" id="mp-panel-char-avatar" class="mp-panel-avatar">
                        <span id="mp-panel-char-name">角色名</span>
                    </div>
                    <button class="icon-btn-simple" id="mp-panel-close-btn">×</button>
                </div>
                <div class="mp-panel-body">
                    <label class="mp-label">专属设定 (附加在通用设定之后)</label>
                    <textarea id="mp-panel-input" rows="4" placeholder="例如：是好友的姐姐，性格要更温柔..."></textarea>
                    
                    <div class="mp-panel-option">
                        <label class="kkt-switch">
                            <input type="checkbox" id="mp-panel-override-check">
                            <span class="kkt-slider"></span>
                        </label>
                        <span>完全覆盖通用设定 (不拼接)</span>
                    </div>
                </div>
                <div class="mp-panel-footer">
                    <button class="btn btn-danger btn-small" id="mp-panel-unbind-btn">解除绑定</button>
                    <button class="btn btn-primary" id="mp-panel-confirm-btn">确认修改</button>
                </div>
            </div>
        </div>

        <!-- 角色选择模态框 -->
        <div id="mp-char-select-modal" class="modal-overlay">
            <div class="modal-window">
                <h3>选择要绑定的角色</h3>
                <div id="mp-char-select-list" class="mp-select-list">
                    <!-- JS 生成 -->
                </div>
                <div style="display: flex; gap: 10px; margin-top: 15px;">
                    <button class="btn btn-primary" id="mp-char-select-confirm" style="flex:1;">确定</button>
                    <button class="btn btn-neutral" id="mp-char-select-cancel" style="flex:1;">取消</button>
                </div>
            </div>
        </div>
        
        <!-- 头像上传 Input -->
        <input type="file" id="mp-carousel-avatar-upload" accept="image/*" style="display:none;">
    `;
    const container = document.getElementById('my-profile-screen');
    if (container) {
        container.innerHTML = myProfileHtml;
    }

    /* ===== 小号与分身：大号/小号 顶部切换 ===== */
    let mpView = 'main';       // 'main' = 大号 | 'alt' = 小号
    let mpAltCurrent = null;   // 小号视图里当前选中的小号

    function getAlts() { return (db.characters || []).filter(c => c.altOf); }

    function renderSeg() {
        const seg = document.getElementById('mp-seg');
        if (!seg || seg.dataset.bound) return;
        seg.dataset.bound = '1';
        seg.querySelectorAll('.mp-seg-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                mpView = btn.dataset.view;
                if (mpView === 'alt' && !mpAltCurrent) mpAltCurrent = getAlts()[0] || null;
                seg.querySelectorAll('.mp-seg-btn').forEach(b => b.classList.toggle('active', b.dataset.view === mpView));
                renderView();
            });
        });
        seg.querySelectorAll('.mp-seg-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === mpView));
    }

    function renderAltMiniList() {
        const wrap = document.getElementById('mp-alt-list');
        if (!wrap) return;
        const alts = getAlts();
        let html = alts.map(a => {
            const nm = window.MieAlts.displayNameOf(a);
            const mark = a.altExposed ? '（已识破）' : (a.altSide === 'theirs' ? '（潜伏中）' : '（分身）');
            return `<button type="button" class="mp-id-chip ${mpAltCurrent && mpAltCurrent.id === a.id ? 'active' : ''}" data-id="${a.id}">${nm}${mark}</button>`;
        }).join('');
        html += `<button type="button" class="mp-id-chip mp-id-add" data-id="+">＋ 新建小号</button>`;
        wrap.innerHTML = html;
        wrap.querySelectorAll('.mp-id-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const id = chip.dataset.id;
                if (id === '+') { window.MieAltsUI && window.MieAltsUI.openCreateModal(); return; }
                mpAltCurrent = (db.characters || []).find(c => c.id === id) || null;
                renderAltMiniList();
                renderAltPanel();
            });
        });
    }

    function renderView() {
        const isAlt = mpView === 'alt';
        const panel = document.getElementById('mp-alt-panel');
        const bigIds = ['mp-info-container'];
        bigIds.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = isAlt ? 'none' : ''; });
        document.querySelectorAll('.mp-carousel-container, .mp-bottom-bar').forEach(el => el.style.display = isAlt ? 'none' : '');
        if (panel) panel.style.display = isAlt ? '' : 'none';
        if (isAlt) {
            renderAltMiniList();
            renderAltPanel();
            const empty = document.getElementById('mp-alt-empty');
            if (empty) empty.style.display = getAlts().length ? 'none' : '';
        }
    }

    function renderAltPanel() {
        const panel = document.getElementById('mp-alt-panel');
        if (!panel) return;
        const a = mpAltCurrent;
        const emptyTip = document.getElementById('mp-alt-empty');
        if (!a) {
            panel.querySelectorAll('.mp-alt-avatar-row, .mp-input-group, .mp-alt-actions').forEach(el => el.style.display = 'none');
            return;
        }
        panel.querySelectorAll('.mp-alt-avatar-row, .mp-input-group, .mp-alt-actions').forEach(el => el.style.display = '');
        const owner = window.MieAlts.ownerOf(a);
        const isTheirs = a.altSide === 'theirs';
        document.getElementById('mp-alt-title').textContent = `${a.altExposed ? '已识破的小号' : (isTheirs ? '好友的小号' : '我的分身')} · ${window.MieAlts.displayNameOf(a)}`;
        document.getElementById('mp-alt-status').textContent = isTheirs
            ? (a.altExposed ? `潜伏 ${a.altExposedDays || 0} 天后被识破，真实身份：${owner ? window.MieAlts.displayNameOf(owner) : '未知'}`
                            : `潜伏第 ${Math.max(0, Math.floor((Date.now() - (a.altCreatedAt || Date.now())) / 86400000))} 天 · 正在接近好友${owner ? ' ' + (owner.myName || '你') : ''}`)
            : `正在用这个身份接近好友 ${owner ? window.MieAlts.displayNameOf(owner) : ''}`;
        document.getElementById('mp-alt-name').value = isTheirs ? (a.name || '') : (a.myName || '');
        document.getElementById('mp-alt-persona').value = isTheirs ? (a.altPersonaAppend || '') : (a.myPersona || '');
        document.getElementById('mp-alt-hint').value = a.altPersonaHint || '';
        document.getElementById('mp-alt-tell').value = a.altTellSign || '';
        document.getElementById('mp-alt-hint-row').style.display = isTheirs ? '' : 'none';
        document.getElementById('mp-alt-tell-row').style.display = isTheirs ? '' : 'none';
        document.getElementById('mp-alt-avatar-img').src = a.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';
    }

    function bindAltPanel() {
        const panel = document.getElementById('mp-alt-panel');
        if (!panel || panel.dataset.bound) return;
        panel.dataset.bound = '1';
        document.getElementById('mp-alt-avatar-img').addEventListener('click', () => document.getElementById('mp-alt-avatar-upload').click());
        document.getElementById('mp-alt-avatar-upload').addEventListener('change', (e) => {
            const f = e.target.files && e.target.files[0];
            if (!f || !mpAltCurrent) return;
            const r = new FileReader();
            r.onload = () => {
                mpAltCurrent.avatar = r.result;
                document.getElementById('mp-alt-avatar-img').src = r.result;
                saveData(); renderAltSwitch();
            };
            r.readAsDataURL(f);
        });
        panel.addEventListener('input', () => {
            if (!mpAltCurrent) return;
            const isTheirs = mpAltCurrent.altSide === 'theirs';
            const name = document.getElementById('mp-alt-name').value.trim();
            const persona = document.getElementById('mp-alt-persona').value;
            if (isTheirs) {
                if (name) { mpAltCurrent.name = name; mpAltCurrent.realName = name; }
                mpAltCurrent.altPersonaAppend = persona;
                const owner = window.MieAlts.ownerOf(mpAltCurrent);
                mpAltCurrent.persona = ((owner && owner.persona) ? owner.persona + '\n' : '') + (persona ? '[小号设定]' + persona : '');
            } else {
                if (name) mpAltCurrent.myName = name;
                mpAltCurrent.myPersona = persona;
            }
            mpAltCurrent.altPersonaHint = document.getElementById('mp-alt-hint').value.trim();
            mpAltCurrent.altTellSign = document.getElementById('mp-alt-tell').value.trim();
            saveData();
        });
        document.getElementById('mp-alt-chat').addEventListener('click', () => {
            if (!mpAltCurrent) return;
            currentChatId = mpAltCurrent.id;
            currentChatType = 'private';
            switchScreen('chat-room-screen');
            openChatRoom(mpAltCurrent.id, 'private');
        });
        document.getElementById('mp-alt-delete').addEventListener('click', async () => {
            if (!mpAltCurrent) return;
            if (!confirm('确定删除这个小号吗？聊天记录会一起删掉')) return;
            const idx = db.characters.findIndex(c => c.id === mpAltCurrent.id);
            if (idx >= 0) db.characters.splice(idx, 1);
            if (typeof dexieDB !== 'undefined' && dexieDB.characters) { try { await dexieDB.characters.delete(mpAltCurrent.id); } catch (e) { } }
            mpAltCurrent = null;
            await saveData();
            renderAltMiniList();
            renderView();
            if (typeof renderChatList === 'function') renderChatList();
            showToast('已删除小号');
        });
    }

    setTimeout(() => { renderSeg(); bindAltPanel(); renderView(); }, 0);
    if (typeof window.switchScreen === 'function') {
        const _origSwitch = window.switchScreen;
        window.switchScreen = function (id) {
            if (id === 'my-profile-screen') { try { renderSeg(); bindAltPanel(); renderView(); } catch (e) { } }
            return _origSwitch.apply(this, arguments);
        };
    }
    window.MieAltsProfileRefresh = () => { renderSeg(); renderView(); };
});
