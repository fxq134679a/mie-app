document.addEventListener('DOMContentLoaded', () => {
    const myProfileHtml = `
        <header class="app-header">
            <button class="back-btn" data-target="contacts-screen">‹</button>
            <div class="title-container"><h1 class="title">我的档案</h1></div>
            <div class="action-btn-group">
                <button type="button" class="mp-hd-scope" id="mp-alt-scope-btn" style="display:none;" aria-label="切换分类">我的<span class="mp-hd-scope-caret">▾</span></button>
                <button type="button" class="mp-hd-add" id="mp-persona-new-btn" aria-label="新建人设" title="新建人设">＋</button>
                <button type="button" class="mp-hd-new" id="mp-alt-new-btn" style="display:none;" aria-label="新建小号" title="新建小号">＋</button>
                <button type="button" class="mp-hd-gear" id="mp-alt-settings-btn" style="display:none;" aria-label="小号设置" title="小号设置">
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="3"></circle>
                        <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.09A1.7 1.7 0 0 0 20.96 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"></path>
                    </svg>
                </button>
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
                    <!-- JS 自动列出正在使用这个人设的角色 -->
                </div>
            </div>

            <!-- 底部编辑栏（仅编辑模式显示） -->
            <div class="mp-bottom-bar mp-edit-only">
                <button class="btn btn-primary mp-save-btn" id="mp-save-btn">保存</button>
                <div class="mp-secondary-actions">
                    <button type="button" class="mp-secondary-btn mp-secondary-danger" id="mp-delete-persona-btn">删除</button>
                </div>
            </div>
        </main>

        <!-- 小号列表 -->
        <div class="mp-alt-list" id="mp-alt-list"></div>
        <div class="mp-alt-empty" id="mp-alt-empty" style="display:none">这里还没有小号</div>

        <!-- 小号详情弹窗 -->
        <div id="mp-alt-panel" class="mp-alt-sheet">
            <div class="mp-alt-sheet-card">
                <div class="mp-alt-sheet-head">
                    <div class="mp-alt-avatar-wrap">
                        <img id="mp-alt-avatar-img" class="mp-alt-avatar" src="" alt="">
                    </div>
                    <div class="mp-alt-sheet-title">
                        <div class="mp-alt-sheet-name" id="mp-alt-title">小号</div>
                        <div class="mp-alt-status" id="mp-alt-status"></div>
                    </div>
                </div>
                <div class="mp-input-group" id="mp-alt-name-group">
                    <input type="text" id="mp-alt-name" class="mp-transparent-input title-input" placeholder="网名">
                </div>
                <div class="mp-alt-readonly-name" id="mp-alt-name-readonly" style="display:none"></div>
                <div class="mp-alt-sheet-actions">
                    <button type="button" class="btn btn-primary" id="mp-alt-chat">去聊天</button>
                    <button type="button" class="btn btn-danger" id="mp-alt-delete">删除这个小号</button>
                </div>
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
    let mpAltScope = 'mine';   // 'mine' = 我的小号 | 'theirs' = 好友的小号

    function getAlts() { return (db.characters || []).filter(c => c.altOf); }

    function renderSeg() {
        const seg = document.getElementById('mp-seg');
        if (!seg || seg.dataset.bound) return;
        seg.dataset.bound = '1';
        seg.querySelectorAll('.mp-seg-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                mpView = btn.dataset.view;
                if (mpView === 'alt') ensureScopeSelection();
                seg.querySelectorAll('.mp-seg-btn').forEach(b => b.classList.toggle('active', b.dataset.view === mpView));
                renderView();
            });
        });
        seg.querySelectorAll('.mp-seg-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === mpView));
    }

    function renderAltMiniList() {
        const wrap = document.getElementById('mp-alt-list');
        if (!wrap) return;
        const scoped = getAlts().filter(a => (mpAltScope === 'theirs') ? a.altSide === 'theirs' : a.altSide !== 'theirs');
        // 潜伏中在前，已识破在后
        const alts = scoped.slice().sort((a, b) => (a.altExposed ? 1 : 0) - (b.altExposed ? 1 : 0));

        const rowHTML = (a) => {
            const nm = window.MieAlts.displayNameOf(a);
            const isTheirs = a.altSide === 'theirs';
            const exposed = !!a.altExposed;
            const days = Math.max(0, Math.floor((Date.now() - (a.altCreatedAt || Date.now())) / 86400000));
            const tag = exposed ? '已识破' : (isTheirs ? '潜伏中' : '分身');
            const sub = exposed ? '已被你认出来' : (isTheirs ? `潜伏第 ${days} 天` : '你在用这个身份');
            const on = mpAltCurrent && mpAltCurrent.id === a.id ? ' active' : '';
            return `<button type="button" class="mp-alt-row${on}" data-id="${a.id}">
                <img class="mp-alt-row-av" src="${a.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg'}" alt="">
                <span class="mp-alt-row-main">
                    <span class="mp-alt-row-name">${nm}</span>
                    <span class="mp-alt-row-sub">${sub}</span>
                </span>
                <span class="mp-alt-row-tag${exposed ? ' is-exposed' : ''}">${tag}</span>
            </button>`;
        };

        const title = mpAltScope === 'theirs' ? '好友的小号' : '我的小号';
        let html = `<div class="mp-alt-group">${title} · ${alts.length}</div>`;
        html += alts.length ? alts.map(rowHTML).join('') : `<div class="mp-alt-group-empty">这里还没有小号</div>`;
        wrap.innerHTML = html;

        wrap.querySelectorAll('.mp-alt-row').forEach(row => {
            row.addEventListener('click', () => {
                mpAltCurrent = (db.characters || []).find(c => c.id === row.dataset.id) || null;
                openAltSheet();
            });
        });
    }

    function openAltSheet() {
        renderAltPanel();
        const p = document.getElementById('mp-alt-panel');
        if (p) p.classList.add('visible');
    }
    function closeAltSheet() {
        const p = document.getElementById('mp-alt-panel');
        if (p) p.classList.remove('visible');
    }

    function renderView() {
        const isAlt = mpView === 'alt';
        const panel = document.getElementById('mp-alt-panel');
        const bigIds = ['mp-info-container'];
        bigIds.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = isAlt ? 'none' : ''; });
        document.querySelectorAll('.mp-carousel-container, .mp-bottom-bar').forEach(el => {
            el.classList.toggle('mp-hide-on-alt', isAlt);
            if (isAlt) el.style.setProperty('display', 'none', 'important');
            else el.style.removeProperty('display');
        });
        const _nb = document.getElementById('mp-alt-new-btn');
        const _gb = document.getElementById('mp-alt-settings-btn');
        const _pn = document.getElementById('mp-persona-new-btn');
        const _sc = document.getElementById('mp-alt-scope-btn');
        if (_nb) _nb.style.display = isAlt ? '' : 'none';
        if (_gb) _gb.style.display = isAlt ? '' : 'none';
        if (_pn) _pn.style.display = isAlt ? 'none' : '';
        if (_sc) _sc.style.display = isAlt ? '' : 'none';
        if (panel) { panel.style.removeProperty('display'); panel.style.removeProperty('flex-direction'); }
        if (!isAlt) closeAltSheet();
        const _screen = document.getElementById('my-profile-screen');
        if (_screen) _screen.classList.toggle('mp-alt-mode', isAlt);
        if (isAlt) {
            syncScopeBtn();
            ensureScopeSelection();
            renderAltMiniList();
            renderAltPanel();
            const empty = document.getElementById('mp-alt-empty');
            if (empty) empty.style.display = getAlts().length ? 'none' : '';
        }
    }

    function scopedAlts() {
        return getAlts().filter(a => (mpAltScope === 'theirs') ? a.altSide === 'theirs' : a.altSide !== 'theirs');
    }
    function ensureScopeSelection() {
        const ok = mpAltCurrent && ((mpAltScope === 'theirs') ? mpAltCurrent.altSide === 'theirs' : mpAltCurrent.altSide !== 'theirs');
        if (!ok) mpAltCurrent = scopedAlts()[0] || null;
    }
    function syncScopeBtn() {
        const btn = document.getElementById('mp-alt-scope-btn');
        if (!btn) return;
        btn.innerHTML = (mpAltScope === 'theirs' ? '好友' : '我的') + '<span class="mp-hd-scope-caret">▾</span>';
    }
    function toggleScopeMenu() {
        let menu = document.getElementById('mp-alt-scope-menu');
        if (menu) { menu.remove(); return; }
        const btn = document.getElementById('mp-alt-scope-btn');
        if (!btn) return;
        menu = document.createElement('div');
        menu.id = 'mp-alt-scope-menu';
        menu.className = 'mp-scope-menu';
        menu.innerHTML = `
            <button type="button" class="mp-scope-item${mpAltScope === 'mine' ? ' active' : ''}" data-scope="mine">我的小号</button>
            <button type="button" class="mp-scope-item${mpAltScope === 'theirs' ? ' active' : ''}" data-scope="theirs">好友的小号</button>`;
        const r = btn.getBoundingClientRect();
        menu.style.top = Math.round(r.bottom + 6) + 'px';
        menu.style.right = Math.max(12, Math.round(window.innerWidth - r.right)) + 'px';
        document.body.appendChild(menu);
        menu.querySelectorAll('.mp-scope-item').forEach(item => {
            item.addEventListener('click', () => {
                mpAltScope = item.dataset.scope;
                menu.remove();
                const keep = document.getElementById('mp-alt-scope-btn');
                if (keep) keep.blur();
                syncScopeBtn();
                ensureScopeSelection();
                closeAltSheet();
                renderAltMiniList();
                renderAltPanel();
            });
        });
        setTimeout(() => {
            const off = (e) => {
                if (menu && !menu.contains(e.target) && !btn.contains(e.target)) {
                    menu.remove();
                    document.removeEventListener('pointerdown', off, true);
                }
            };
            document.addEventListener('pointerdown', off, true);
        }, 0);
    }

    function renderAltPanel() {
        const a = mpAltCurrent;
        const panel = document.getElementById('mp-alt-panel');
        if (!panel || !a) return;
        const owner = window.MieAlts.ownerOf(a);
        const isTheirs = a.altSide === 'theirs';
        const exposed = !!a.altExposed;
        const days = Math.max(0, Math.floor((Date.now() - (a.altCreatedAt || Date.now())) / 86400000));
        document.getElementById('mp-alt-title').textContent = window.MieAlts.displayNameOf(a);
        document.getElementById('mp-alt-status').textContent = exposed
            ? (isTheirs
                ? `潜伏 ${a.altExposedDays || 0} 天后被你识破 · 真实身份 ${owner ? window.MieAlts.displayNameOf(owner) : '未知'}`
                : '已识破')
            : (isTheirs
                ? `潜伏第 ${days} 天 · 正在接近好友${owner ? ' ' + (owner.myName || '你') : ''}`
                : `正在用这个身份接近好友 ${owner ? window.MieAlts.displayNameOf(owner) : ''}`);
        const img = document.getElementById('mp-alt-avatar-img');
        img.src = a.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';
        const group = document.getElementById('mp-alt-name-group');
        const ro = document.getElementById('mp-alt-name-readonly');
        if (isTheirs) {
            /* 好友的小号：名字是他自己取的，只读 */
            if (group) group.style.display = 'none';
            if (ro) { ro.style.display = 'none'; ro.textContent = a.name || ''; }
            img.classList.remove('editable');
        } else {
            if (group) group.style.display = '';
            if (ro) ro.style.display = 'none';
            document.getElementById('mp-alt-name').value = a.myName || '';
            img.classList.add('editable');
        }
    }

    function bindAltPanel() {
        const panel = document.getElementById('mp-alt-panel');
        if (!panel || panel.dataset.bound) return;
        panel.dataset.bound = '1';
        const img = document.getElementById('mp-alt-avatar-img');
        img.addEventListener('click', () => {
            if (!mpAltCurrent || mpAltCurrent.altSide === 'theirs') return;
            document.getElementById('mp-alt-avatar-upload').click();
        });
        document.getElementById('mp-alt-avatar-upload').addEventListener('change', (e) => {
            const f = e.target.files && e.target.files[0];
            if (!f || !mpAltCurrent || mpAltCurrent.altSide === 'theirs') return;
            const r = new FileReader();
            r.onload = () => {
                mpAltCurrent.avatar = r.result;
                document.getElementById('mp-alt-avatar-img').src = r.result;
                saveData();
                renderAltMiniList();
            };
            r.readAsDataURL(f);
            e.target.value = '';
        });
        document.getElementById('mp-alt-name').addEventListener('input', (e) => {
            if (!mpAltCurrent || mpAltCurrent.altSide === 'theirs') return;
            const v = e.target.value.trim();
            if (v) mpAltCurrent.myName = v;
            saveData();
        });
        document.getElementById('mp-alt-chat').addEventListener('click', () => {
            if (!mpAltCurrent) return;
            const id = mpAltCurrent.id;
            closeAltSheet();
            currentChatId = id;
            currentChatType = 'private';
            switchScreen('chat-room-screen');
            openChatRoom(id, 'private');
        });
        document.getElementById('mp-alt-delete').addEventListener('click', async () => {
            if (!mpAltCurrent) return;
            if (!confirm('确定删除这个小号吗？聊天记录会一起删掉')) return;
            const id = mpAltCurrent.id;
            const idx = db.characters.findIndex(c => c.id === id);
            if (idx >= 0) db.characters.splice(idx, 1);
            if (typeof dexieDB !== 'undefined' && dexieDB.characters) { try { await dexieDB.characters.delete(id); } catch (e) { } }
            mpAltCurrent = null;
            closeAltSheet();
            await saveData();
            ensureScopeSelection();
            renderAltMiniList();
            renderView();
            if (typeof renderChatList === 'function') renderChatList();
            showToast('已删除小号');
        });
        panel.addEventListener('click', (e) => { if (e.target === panel) closeAltSheet(); });
    }

    setTimeout(() => {
        renderSeg(); bindAltPanel(); renderView();
        const nb = document.getElementById('mp-alt-new-btn');
        if (nb && !nb.dataset.bound) {
            nb.dataset.bound = '1';
            nb.addEventListener('click', () => { window.MieAltsUI && window.MieAltsUI.openCreateModal(); });
        }
        const gb = document.getElementById('mp-alt-settings-btn');
        if (gb && !gb.dataset.bound) {
            gb.dataset.bound = '1';
            gb.addEventListener('click', () => {
                switchScreen('alt-center-screen');
                if (window.MieAltsCenter) window.MieAltsCenter.render();
            });
        }
        const pn = document.getElementById('mp-persona-new-btn');
        if (pn && !pn.dataset.bound) {
            pn.dataset.bound = '1';
            pn.addEventListener('click', () => {
                if (typeof createNewPersona === 'function') createNewPersona();
            });
        }
        const sc = document.getElementById('mp-alt-scope-btn');
        if (sc && !sc.dataset.bound) {
            sc.dataset.bound = '1';
            sc.addEventListener('click', (e) => { e.stopPropagation(); toggleScopeMenu(); });
        }
    }, 0);
    if (typeof window.switchScreen === 'function') {
        const _origSwitch = window.switchScreen;
        window.switchScreen = function (id) {
            if (id === 'my-profile-screen') { try { renderSeg(); bindAltPanel(); renderView(); } catch (e) { } }
            return _origSwitch.apply(this, arguments);
        };
    }
    window.MieAltsProfileRefresh = () => { renderSeg(); renderView(); };
});
