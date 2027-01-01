// --- 聊天列表与文件夹管理模块 ---

// 聊天列表屏幕逻辑
function setupChatListScreen() {
    renderChatList();

    // 初始化商城系统 (集成点)
    if (typeof setupShopSystem === 'function') {
        setupShopSystem();
    }
    
    // 绑定旧按钮事件 (如果存在)
    const addChatBtn = document.getElementById('add-chat-btn');
    if(addChatBtn) {
        addChatBtn.addEventListener('click', () => {
            const addCharModal = document.getElementById('add-char-modal');
            const addCharForm = document.getElementById('add-char-form');
            // 打开时补绑分段切换（iOS WKWebView 启动期绑定可能失效）
            if (typeof ensureAddCharTabsBound === 'function') { try { ensureAddCharTabsBound(); } catch (e) { /* 忽略 */ } }
            addCharModal.classList.add('visible');
            addCharForm.reset();
        });
    }

    // 绑定右上角「液态玻璃加号」整合入口（原三个独立按钮已并入菜单）
    const plusWrap = document.getElementById('chat-plus-wrap');
    const plusBtn = document.getElementById('chat-plus-btn');
    const plusImport = document.getElementById('plus-import');
    const plusSep = document.getElementById('plus-sep');
    // 「导入或设置」隐藏时，它上面那道分隔线一起藏
    const syncImportRow = () => {
        const hide = !!db.stUnlocked;
        if (plusImport) plusImport.style.display = hide ? 'none' : '';
        if (plusSep) plusSep.style.display = hide ? 'none' : '';
    };
    const addCharModal = document.getElementById('add-char-modal');
    const addCharForm = document.getElementById('add-char-form');
    const createGroupModal = document.getElementById('create-group-modal');
    const cardInput = document.getElementById('character-card-input');

    // 原版 GlassMenu（WebGL）：能_attach 就交 给它（玻璃从按钮里长出来的那种），
    // 失败（无 WebGL2）则保留 lg-pop 的 CSS 兜底路径
    const plusGM = (window.GlassMenu && plusWrap && plusBtn)
        ? window.GlassMenu.attach({ wrap: plusWrap, anchor: plusBtn, panel: document.getElementById('chat-plus-menu') })
        : null;

    const closePlusMenu = () => {
        if (!plusWrap) return;
        if (plusGM) { plusGM.close(); return; }
        plusWrap.classList.remove('open');
        if (plusBtn) plusBtn.setAttribute('aria-expanded', 'false');
    };

    plusBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!plusWrap) return;
        if (plusGM) {
            // 已永久解锁认证的玩家：菜单里不再显示「导入或设置」（导入走导入酒馆卡入口）
            syncImportRow();
            plusGM.toggle();
            return;
        }
        if (plusWrap.classList.contains('open')) {
            closePlusMenu();
        } else {
            // 已永久解锁认证的玩家：菜单里不再显示「导入或设置」（导入走导入酒馆卡入口）
            syncImportRow();
            plusWrap.classList.add('open');
            plusBtn.setAttribute('aria-expanded', 'true');
        }
    });

    if (!plusGM) {
        // Esc 同官方 GlassMenu：外壳往回吸，菜单跟着倒放（WebGL 模式下 GlassMenu 自己监听）
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && plusWrap && plusWrap.classList.contains('open')) {
                closePlusMenu();
            }
        });

        // 点外面收起菜单
        document.addEventListener('click', (e) => {
            if (plusWrap && plusWrap.classList.contains('open') && !plusWrap.contains(e.target)) {
                closePlusMenu();
            }
        });
    }

    document.getElementById('plus-add-char')?.addEventListener('click', () => {
        closePlusMenu();
        if (addCharModal && addCharForm) {
            // 打开时补绑分段切换（iOS WKWebView 启动期绑定可能失效）
            if (typeof ensureAddCharTabsBound === 'function') { try { ensureAddCharTabsBound(); } catch (e) { /* 忽略 */ } }
            addCharModal.classList.add('visible');
            addCharForm.reset();
        }
    });

    document.getElementById('plus-create-group')?.addEventListener('click', () => {
        closePlusMenu();
        renderMemberSelectionList();
        createGroupModal?.classList.add('visible');
    });

    plusImport?.addEventListener('click', () => {
        closePlusMenu();
        // 检查是否已解锁 SillyTavern 认证
        if (db.stUnlocked) {
            cardInput.click();
        } else {
            const unlockModal = document.getElementById('st-unlock-modal');
            if (unlockModal) {
                unlockModal.classList.add('visible');
            } else {
                // 如果模态框不存在（可能还没加载），回退到直接导入
                cardInput.click();
            }
        }
    });

    // LINE 全局美化的兼容按钮：仅在对应 CSS 显示，点击复用上面的原功能
    document.getElementById('add-chat-btn-kkt')?.addEventListener('click', () => {
        document.getElementById('plus-add-char')?.click();
    });
    document.getElementById('create-group-btn-kkt')?.addEventListener('click', () => {
        document.getElementById('plus-create-group')?.click();
    });
    document.getElementById('import-btn-kkt')?.addEventListener('click', () => {
        document.getElementById('plus-import')?.click();
    });
    document.getElementById('chat-search-entry-kkt')?.addEventListener('click', () => {
        window._searchReturnScreen = 'chat-list-screen';
        if (window.SearchSystem) window.SearchSystem.open();
    });
    // 全局 CSS 美化兼容：CHATS 页搜索框（默认隐藏，仅由对应全局 CSS 显示）→ 复用 FRIENDS 页「搜索好友」面板
    document.getElementById('chat-list-search-entry')?.addEventListener('click', () => {
        if (typeof openFriendSearch === 'function') openFriendSearch();
    });
    
    cardInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            handleCharacterImport(file);
        }
        e.target.value = null;
    });

    const chatListContainer = document.getElementById('chat-list-container');
    // 聊天列表条目按压反馈（方案 5：底色轻染 + 头像微亮）
    let pressedListItem = null;
    let pressPointerId = null;
    let pressStartX = 0;
    let pressStartY = 0;
    const clearListPress = () => {
        if (pressedListItem) pressedListItem.classList.remove('is-pressed');
        pressedListItem = null;
        pressPointerId = null;
    };
    if (!chatListContainer.dataset.pressBound) {
        chatListContainer.dataset.pressBound = '1';
        chatListContainer.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const chatItem = e.target.closest('.chat-item');
            if (!chatItem) return;
            clearListPress();
            pressedListItem = chatItem;
            pressPointerId = e.pointerId;
            pressStartX = e.clientX;
            pressStartY = e.clientY;
            chatItem.classList.add('is-pressed');
        });
        window.addEventListener('pointerup', (e) => {
            if (pressPointerId === null || e.pointerId === pressPointerId) clearListPress();
        }, { passive: true });
        window.addEventListener('pointercancel', (e) => {
            if (pressPointerId === null || e.pointerId === pressPointerId) clearListPress();
        }, { passive: true });
        window.addEventListener('pointermove', (e) => {
            if (!pressedListItem || e.pointerId !== pressPointerId) return;
            if (Math.abs(e.clientX - pressStartX) > 8 || Math.abs(e.clientY - pressStartY) > 8) clearListPress();
        }, { passive: true });
        window.addEventListener('blur', clearListPress);
        document.addEventListener('visibilitychange', () => { if (document.hidden) clearListPress(); });
        chatListContainer.addEventListener('contextmenu', clearListPress, true);
    }
    chatListContainer.addEventListener('click', (e) => {
        clearListPress();
        const chatItem = e.target.closest('.chat-item');
        if (chatItem) {
            currentChatId = chatItem.dataset.id;
            currentChatType = chatItem.dataset.type;

            const chat = (currentChatType === 'private') 
                ? db.characters.find(c => c.id === currentChatId) 
                : db.groups.find(g => g.id === currentChatId);
            
            if (chat) {
                updateCustomBubbleStyle(currentChatId, chat.customBubbleCss, chat.useCustomBubbleCss);
            }

            openChatRoom(currentChatId, currentChatType);
        }
    });

    chatListContainer.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        clearListPress();
        const chatItem = e.target.closest('.chat-item');
        if (!chatItem) return;
        handleChatListLongPress(chatItem.dataset.id, chatItem.dataset.type, e.clientX, e.clientY);
    });
    chatListContainer.addEventListener('touchstart', (e) => {
        const chatItem = e.target.closest('.chat-item');
        if (!chatItem) return;
        longPressTimer = setTimeout(() => {
            clearListPress();
            const touch = e.touches[0];
            handleChatListLongPress(chatItem.dataset.id, chatItem.dataset.type, touch.clientX, touch.clientY);
        }, 400);
    });
    chatListContainer.addEventListener('touchend', () => clearTimeout(longPressTimer));
    chatListContainer.addEventListener('touchmove', () => clearTimeout(longPressTimer));
    
    setupFolderManagement();
    setupImportConfirmModal();
}

// 文件夹管理
function setupFolderManagement() {
    const folderModal = document.getElementById('folder-manage-modal');
    const folderNameInput = document.getElementById('folder-name-input');
    const confirmBtn = document.getElementById('folder-confirm-btn');
    const deleteBtn = document.getElementById('folder-delete-btn');
    const cancelBtn = document.getElementById('folder-cancel-btn');

    window.openCreateFolderModal = () => {
        currentFolderActionTarget = null; 
        document.getElementById('folder-modal-title').textContent = '新建文件夹';
        folderNameInput.value = '';
        deleteBtn.style.display = 'none';
        folderModal.classList.add('visible');
    };

    window.openEditFolderModal = (folderId) => {
        const folder = db.chatFolders.find(f => f.id === folderId);
        if (!folder) return;
        
        currentFolderActionTarget = folderId; 
        document.getElementById('folder-modal-title').textContent = '管理文件夹';
        folderNameInput.value = folder.name;
        deleteBtn.style.display = 'block';
        folderModal.classList.add('visible');
    };

    confirmBtn.addEventListener('click', async () => {
        const name = folderNameInput.value.trim();
        if (!name) return showToast('请输入文件夹名称');

        if (currentFolderActionTarget) {
            const folder = db.chatFolders.find(f => f.id === currentFolderActionTarget);
            if (folder) folder.name = name;
            showToast('文件夹已更新');
        } else {
            const newFolder = {
                id: `folder_${Date.now()}`,
                name: name
            };
            if (!db.chatFolders) db.chatFolders = [];
            db.chatFolders.push(newFolder);
            showToast('文件夹已创建');
        }
        
        await saveData();
        renderChatFolders();
        folderModal.classList.remove('visible');
    });

    deleteBtn.addEventListener('click', async () => {
        if (!currentFolderActionTarget) return;
        if (confirm('确定删除此文件夹吗？其中的聊天不会被删除，将归入"全部"列表。')) {
            db.chatFolders = db.chatFolders.filter(f => f.id !== currentFolderActionTarget);
            
            db.characters.forEach(c => { if (c.folderId === currentFolderActionTarget) delete c.folderId; });
            db.groups.forEach(g => { if (g.folderId === currentFolderActionTarget) delete g.folderId; });
            
            if (currentFolderId === currentFolderActionTarget) {
                currentFolderId = 'all';
            }

            await saveData();
            renderChatFolders();
            renderChatList(); 
            folderModal.classList.remove('visible');
            showToast('文件夹已删除');
        }
    });

    cancelBtn.addEventListener('click', () => folderModal.classList.remove('visible'));

    const moveFolderModal = document.getElementById('move-to-folder-modal');
    const folderSelectionList = document.getElementById('folder-selection-list');
    const closeMoveModalBtn = document.getElementById('close-move-folder-modal');
    let chatToMove = null;

    window.openMoveToFolderModal = (chatId, chatType) => {
        chatToMove = { id: chatId, type: chatType };
        folderSelectionList.innerHTML = '';
        
        const removeLi = document.createElement('li');
        removeLi.className = 'list-item';
        removeLi.textContent = '❌ 移出文件夹 (归入全部)';
        removeLi.onclick = async () => {
            await moveChatToFolder(null);
            moveFolderModal.classList.remove('visible');
        };
        folderSelectionList.appendChild(removeLi);

        if (db.chatFolders && db.chatFolders.length > 0) {
            db.chatFolders.forEach(folder => {
                const li = document.createElement('li');
                li.className = 'list-item';
                li.textContent = `📁 ${folder.name}`;
                li.onclick = async () => {
                    await moveChatToFolder(folder.id);
                    moveFolderModal.classList.remove('visible');
                };
                folderSelectionList.appendChild(li);
            });
        } else {
            const emptyLi = document.createElement('li');
            emptyLi.textContent = '暂无自定义文件夹';
            emptyLi.style.padding = '15px';
            emptyLi.style.color = '#999';
            emptyLi.style.textAlign = 'center';
            folderSelectionList.appendChild(emptyLi);
        }
        
        moveFolderModal.classList.add('visible');
    };

    closeMoveModalBtn.addEventListener('click', () => moveFolderModal.classList.remove('visible'));

    async function moveChatToFolder(folderId) {
        if (!chatToMove) return;
        const { id, type } = chatToMove;
        const chat = (type === 'private') ? db.characters.find(c => c.id === id) : db.groups.find(g => g.id === id);
        
        if (chat) {
            if (folderId) {
                chat.folderId = folderId;
                showToast('已移动到文件夹');
            } else {
                delete chat.folderId; 
                showToast('已移出文件夹');
            }
            await saveData();
            renderChatList();
        }
    }
}

function renderChatFolders() {
    const container = document.getElementById('chat-category-tabs');
    if (!container) return;
    
    container.innerHTML = ''; 

    const allTab = document.createElement('div');
    allTab.className = `tab-item ${currentFolderId === 'all' ? 'active pill-black' : 'pill-white'}`;
    allTab.textContent = 'All';
    allTab.onclick = () => {
        currentFolderId = 'all';
        renderChatFolders(); 
        renderChatList();    
    };
    container.appendChild(allTab);

    if (db.chatFolders && db.chatFolders.length > 0) {
        db.chatFolders.forEach(folder => {
            const tab = document.createElement('div');
            tab.className = `tab-item ${currentFolderId === folder.id ? 'active pill-black' : 'pill-white'}`;
            tab.textContent = folder.name;
            
            tab.onclick = () => {
                currentFolderId = folder.id;
                renderChatFolders();
                renderChatList();
            };

            tab.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                window.openEditFolderModal(folder.id);
            });
            let pressTimer;
            tab.addEventListener('touchstart', () => {
                pressTimer = setTimeout(() => window.openEditFolderModal(folder.id), 500);
            });
            tab.addEventListener('touchend', () => clearTimeout(pressTimer));
            
            container.appendChild(tab);
        });
    }

    const addTab = document.createElement('div');
    addTab.className = 'tab-item tab-manage';
    addTab.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" class="bi bi-list-stars" viewBox="0 0 16 16">
<path fill-rule="evenodd" d="M5 11.5a.5.5 0 0 1 .5-.5h9a.5.5 0 0 1 0 1h-9a.5.5 0 0 1-.5-.5zm0-4a.5.5 0 0 1 .5-.5h9a.5.5 0 0 1 0 1h-9a.5.5 0 0 1-.5-.5zm0-4a.5.5 0 0 1 .5-.5h9a.5.5 0 0 1 0 1h-9a.5.5 0 0 1-.5-.5z"/>
<path d="M2.242 2.194a.27.27 0 0 1 .516 0l.162.53c.035.115.14.194.258.194h.551c.259 0 .37.333.164.493l-.468.363a.277.277 0 0 0-.094.3l.173.569c.078.256-.213.462-.423.3l-.417-.324a.267.267 0 0 0-.328 0l-.417.323c-.21.163-.5-.043-.423-.299l.173-.57a.277.277 0 0 0-.094-.299l-.468-.363c-.206-.16-.095-.493.164-.493h.55a.271.271 0 0 0 .259-.194l.162-.53zm0 4a.27.27 0 0 1 .516 0l.162.53c.035.115.14.194.258.194h.551c.259 0 .37.333.164.493l-.468.363a.277.277 0 0 0-.094.3l.173.569c.078.255-.213.462-.423.3l-.417-.324a.267.267 0 0 0-.328 0l-.417.323c-.21.163-.5-.043-.423-.299l.173-.57a.277.277 0 0 0-.094-.299l-.468-.363c-.206-.16-.095-.493.164-.493h.55a.271.271 0 0 0 .259-.194l.162-.53zm0 4a.27.27 0 0 1 .516 0l.162.53c.035.115.14.194.258.194h.551c.259 0 .37.333.164.493l-.468.363a.277.277 0 0 0-.094.3l.173.569c.078.255-.213.462-.423.3l-.417-.324a.267.267 0 0 0-.328 0l-.417.323c-.21.163-.5-.043-.423-.299l.173-.57a.277.277 0 0 0-.094-.299l-.468-.363c-.206-.16-.095-.493.164-.493h.55a.271.271 0 0 0 .259-.194l.162-.53z"/>
</svg>`;
    addTab.onclick = () => window.openCreateFolderModal();
    container.appendChild(addTab);
}

function handleChatListLongPress(chatId, chatType, x, y) {
    clearTimeout(longPressTimer);
    // 清除可能存在的文本选择，防止干扰菜单点击
    if (window.getSelection) {
        window.getSelection().removeAllRanges();
    }
    const chatItem = (chatType === 'private') ? db.characters.find(c => c.id === chatId) : db.groups.find(g => g.id === chatId);
    if (!chatItem) return;
    const itemName = chatType === 'private' ? (chatItem.remarkName || chatItem.realName || chatItem.name || 'TA') : chatItem.name;
    const menuItems = [
        {
            label: chatItem.isPinned ? '取消置顶' : '置顶聊天',
            action: async () => {
                chatItem.isPinned = !chatItem.isPinned;
                await saveData();
                renderChatList();
            }
        },
        {
            label: '移动到文件夹...',
            action: () => {
                window.openMoveToFolderModal(chatId, chatType);
            }
        },
        {
            label: '删除聊天',
            danger: true,
            action: async () => {
                const isPrivate = chatType === 'private';
                const msg = isPrivate ? '' : `确定要删除群聊“${itemName}”吗？此操作不可恢复。`;
                const ok = (typeof window.mieAskConfirm === 'function')
                    ? await window.mieAskConfirm('删除聊天', msg, '删除')
                    : confirm(msg || '删除聊天');
                if (!ok) return;
                if (isPrivate) {
                    /* 长按删除只删聊天窗口里的记录：角色本体、设置、总结、日记、信件和记忆全部保留，
                       之后可在 FRIENDS 的角色档案里点头像重新开启聊天窗口 */
                    chatItem.history = [];
                    chatItem.unreadCount = 0;
                    chatItem.cHidden = true;
                    if (window.readIds && typeof window.readIds.clear === 'function') {
                        try { window.readIds.clear(); } catch (e) { }
                    }
                    await saveData();
                    renderChatList();
                    if (window.MieBadgeSync) window.MieBadgeSync.update();
                } else {
                    await dexieDB.groups.delete(chatId);
                    db.groups = db.groups.filter(g => g.id !== chatId);
                    if (typeof syncAllGroupSharedMemory === 'function') {
                        try { if (syncAllGroupSharedMemory()) await saveData(); } catch (e) { }
                    }
                    renderChatList();
                    showToast('群聊已删除');
                }
            }
        }
    ];
    createContextMenu(menuItems, x, y);
}

// 确认弹窗：优先用页面里的液态玻璃确认框（iOS WKWebView 下原生 confirm 不稳定）
if (typeof window.mieAskConfirm !== 'function') {
    window.mieAskConfirm = async function (title, message, okText) {
        try {
            if (typeof window.wbAskConfirm === 'function') {
                return await window.wbAskConfirm(title, message, okText || '确定');
            }
        } catch (e) { /* 退回原生确认 */ }
        return window.confirm(message || title || '确认');
    };
}

// 聊天窗口：长按删除只是隐藏并清空记录；角色档案里确认开启新聊天时把窗口放回来
window.MieChatWindow = {
    async reopen(charId) {
        const ch = (db.characters || []).find(c => c && String(c.id) === String(charId));
        if (!ch) return false;
        ch.cHidden = false;
        ch.unreadCount = 0;
        if (!Array.isArray(ch.history)) ch.history = [];
        ch.chatRestoredAt = Date.now();
        await saveData();
        renderChatList();
        if (window.MieBadgeSync) window.MieBadgeSync.update();
        const box = document.getElementById('chat-list-container');
        if (box) box.scrollTop = 0;
        return true;
    }
};

// ===== 聊天列表增量渲染缓存（只更新有变化的行，历史摘要按新增消息增量计算）=====
const _MIE_CHAT_INVISIBLE_RE_SHOW = /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]|\[.*?更换了头像\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?邀请了.*?进入了群聊\]|\[.*?已将.*?移出了群聊\]|\[.*?修改群名为：.*?\]|\[.*?将.*?设为群管理员\]|\[.*?取消了.*?的群管理员身份\]|\[群管理员.*?修改了群公告\]|\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]|\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]|\[.*?的禁言已到期，禁言时长[^\]]+\]|\[system-display:.*?\]/;
const _MIE_CHAT_INVISIBLE_RE_HIDE = /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]|\[.*?更换了头像\]|\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?邀请了.*?进入了群聊\]|\[.*?已将.*?移出了群聊\]|\[.*?修改群名为：.*?\]|\[.*?将.*?设为群管理员\]|\[.*?取消了.*?的群管理员身份\]|\[群管理员.*?修改了群公告\]|\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]|\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]|\[.*?的禁言已到期，禁言时长[^\]]+\]|\[system-display:.*?\]/;
const _MIE_CHAT_URL_RE = /^(https?:\/\/[^\s]+\.(?:jpg|jpeg|png|gif|webp|bmp|svg)|data:image\/[a-z]+;base64,)/i;
const _MIE_CHAT_IMAGE_RECOG_RE = /\[.*?发来了一张图片：\]/;
const _MIE_CHAT_VOICE_RE = /\[.*?的语音：.*?\]/;
const _MIE_CHAT_PHOTO_VIDEO_RE = /\[.*?发来的照片\/视频：.*?\]/;
const _MIE_CHAT_TRANSFER_RE = /\[.*?的转账：.*?元.*?\]|\[.*?给你转账：.*?元.*?\]|\[.*?向.*?转账：.*?元.*?\]/;
const _MIE_CHAT_STICKER_RE = /\[.*?的表情包：.*?\]|\[.*?发送的表情包：.*?\]/;
const _MIE_CHAT_GIFT_RE = /\[.*?送来的礼物：.*?\]|\[.*?向.*?送来了礼物：.*?\]/;
const _mieChatSummaryCache = new Map();
const _mieChatRowCache = new Map();

function _mieChatInvisibleRe(showStatusUpdateMsg) {
    return showStatusUpdateMsg ? _MIE_CHAT_INVISIBLE_RE_SHOW : _MIE_CHAT_INVISIBLE_RE_HIDE;
}

function _mieChatSummaryRefsValid(entry, history, flag) {
    if (!entry || entry.historyRef !== history || entry.showStatusUpdateMsg !== flag) return false;
    const re = _mieChatInvisibleRe(flag);
    if (entry.lastMsgRef) {
        const hm = history[entry.lastMsgIndex];
        if (hm !== entry.lastMsgRef || hm.isStatusUpdate || hm.isThinking || hm.isWithdrawn || re.test(hm.content) || (Number(hm.timestamp) || 0) !== entry.lastMsgTs) return false;
    }
    if (entry.timeRef) {
        const tm = history[entry.timeIndex];
        if (tm !== entry.timeRef || tm.isWithdrawn || tm.isStatusUpdate || tm.isThinking || (Number(tm.timestamp) || 0) !== entry.timeTs) return false;
    }
    if (entry.lastEverRef) {
        const em = history[entry.lastEverIndex];
        if (em !== entry.lastEverRef || (Number(em.timestamp) || 0) !== entry.lastEverTs) return false;
    }
    return true;
}

function _mieChatScanRange(history, start, base, flag) {
    const re = _mieChatInvisibleRe(flag);
    let maxTs = base ? base.maxTs : 0;
    let timeTs = base ? base.timeTs : -Infinity;
    let timeRef = base ? base.timeRef : null;
    let timeIndex = base ? base.timeIndex : -1;
    let timeHas = base ? base.timeHas : false;
    let lastMsgRef = base ? base.lastMsgRef : null;
    let lastMsgTs = base ? base.lastMsgTs : -Infinity;
    let lastMsgIndex = base ? base.lastMsgIndex : -1;
    let lastEverRef = base ? base.lastEverRef : null;
    let lastEverTs = base ? base.lastEverTs : -Infinity;
    let lastEverIndex = base ? base.lastEverIndex : -1;
    for (let i = start; i < history.length; i++) {
        const hm = history[i];
        if (!hm) continue;
        const ts = Number(hm.timestamp) || 0;
        if (ts > maxTs) maxTs = ts;
        if (!lastEverRef || ts >= lastEverTs) {
            lastEverRef = hm;
            lastEverTs = ts;
            lastEverIndex = i;
        }
        if (hm.isWithdrawn || hm.isStatusUpdate || hm.isThinking) continue;
        if (!timeHas || ts >= timeTs) {
            timeTs = ts;
            timeRef = hm;
            timeIndex = i;
            timeHas = true;
        }
        if (!re.test(hm.content)) {
            if (!lastMsgRef || ts >= lastMsgTs) {
                lastMsgRef = hm;
                lastMsgTs = ts;
                lastMsgIndex = i;
            }
        }
    }
    return {
        historyRef: history,
        length: history.length,
        firstRef: history[0] || null,
        lastRef: history[history.length - 1] || null,
        showStatusUpdateMsg: flag,
        maxTs, timeTs, timeRef, timeIndex, timeHas,
        lastMsgRef, lastMsgTs, lastMsgIndex,
        lastEverRef, lastEverTs, lastEverIndex
    };
}

function _mieGetChatListSummary(chat) {
    const history = Array.isArray(chat.history) ? chat.history : null;
    const key = chat.type + ':' + chat.id;
    const flag = !!chat.showStatusUpdateMsg;
    if (!history || history.length === 0) {
        const empty = {
            historyRef: history, length: 0, firstRef: null, lastRef: null,
            showStatusUpdateMsg: flag, maxTs: 0, timeTs: -Infinity, timeRef: null,
            timeIndex: -1, timeHas: false, lastMsgRef: null, lastMsgTs: -Infinity,
            lastMsgIndex: -1, lastEverRef: null, lastEverTs: -Infinity, lastEverIndex: -1
        };
        const prev = _mieChatSummaryCache.get(key);
        if (prev && prev.length === 0 && prev.historyRef === history && prev.showStatusUpdateMsg === flag) return prev;
        _mieChatSummaryCache.set(key, empty);
        return empty;
    }
    const entry = _mieChatSummaryCache.get(key);
    // 常见情况：历史只追加了新消息（发消息/收回复），只扫新增的那几条
    if (entry && entry.historyRef === history && entry.showStatusUpdateMsg === flag
        && entry.length < history.length
        && _mieChatSummaryRefsValid(entry, history, flag)
        && (entry.length === 0 || history[entry.length - 1] === entry.lastRef)) {
        const next = _mieChatScanRange(history, entry.length, entry, flag);
        _mieChatSummaryCache.set(key, next);
        return next;
    }
    if (entry && entry.historyRef === history && entry.length === history.length
        && entry.firstRef === (history[0] || null) && entry.lastRef === history[history.length - 1]
        && _mieChatSummaryRefsValid(entry, history, flag)) {
        return entry;
    }
    const fresh = _mieChatScanRange(history, 0, null, flag);
    _mieChatSummaryCache.set(key, fresh);
    return fresh;
}

function _mieBuildChatPreviewText(chat, summary) {
    let lastMessageText = '开始聊天吧...';
    const lastMsg = summary.lastMsgRef;
    if (lastMsg) {
        if (lastMsg.groupVoiceLog) {
            lastMessageText = '[群语音通话]';
        } else if (lastMsg.isCardDeck || lastMsg.isCardDraw) {
            lastMessageText = '[抽卡]';
        } else if (lastMsg.isMagicCard) {
            lastMessageText = '[魔法卡]';
        } else if (lastMsg.isPovSnap) {
            lastMessageText = '[图片]';
        } else if (_MIE_CHAT_GIFT_RE.test(lastMsg.content)) {
            lastMessageText = '[礼物]';
        } else if (_MIE_CHAT_STICKER_RE.test(lastMsg.content)) {
            lastMessageText = '[表情包]';
        } else if (_MIE_CHAT_VOICE_RE.test(lastMsg.content)) {
            lastMessageText = '[语音]';
        } else if (_MIE_CHAT_PHOTO_VIDEO_RE.test(lastMsg.content)) {
            lastMessageText = '[照片/视频]';
        } else if (_MIE_CHAT_TRANSFER_RE.test(lastMsg.content)) {
            lastMessageText = '[转账]';
        } else if (_MIE_CHAT_IMAGE_RECOG_RE.test(lastMsg.content) || (lastMsg.parts && lastMsg.parts.some(p => p.type === 'image'))) {
            lastMessageText = '[图片]';
        } else if (typeof lastMsg.content === 'string' && lastMsg.content.indexOf('[小红书] ') === 0) {
            lastMessageText = lastMsg.content;
        } else if ((lastMsg.parts && lastMsg.parts.some(p => p.type === 'html'))) {
            lastMessageText = '[互动]';
        } else {
            let text = lastMsg.content.trim();
            const plainTextMatch = text.match(/^\[.*?：([\s\S]*)\]$/);
            if (plainTextMatch && plainTextMatch[1]) {
                text = plainTextMatch[1].trim();
            }
            // 双语模式：列表预览只显示外语原文，剥掉末尾的「中文翻译」/（中文翻译）
            if (chat.bilingualModeEnabled && lastMsg.role === 'assistant') {
                const lastClose = text.lastIndexOf('」');
                if (lastClose > -1) {
                    const lastOpen = text.lastIndexOf('「', lastClose);
                    if (lastOpen > -1 && text.substring(0, lastOpen).trim()) {
                        text = text.substring(0, lastOpen).trim();
                    }
                } else {
                    const lastCloseParen = Math.max(text.lastIndexOf(')'), text.lastIndexOf('）'));
                    if (lastCloseParen > -1) {
                        const lastOpenParen = Math.max(
                            text.lastIndexOf('(', lastCloseParen),
                            text.lastIndexOf('（', lastCloseParen)
                        );
                        if (lastOpenParen > -1 && text.substring(0, lastOpenParen).trim()) {
                            text = text.substring(0, lastOpenParen).trim();
                        }
                    }
                }
            }
            text = text.replace(/\[发送时间:.*?\]$/, '').trim();
            if (window.MieStardust && (chat.type === 'group' || chat.stardustEnabled !== false)) text = window.MieStardust.redact(text, lastMsg.dust);
            const htmlRegex = /<[a-z][\s\S]*>/i;
            if (htmlRegex.test(text)) {
                lastMessageText = '[互动]';
            } else {
                lastMessageText = _MIE_CHAT_URL_RE.test(text) ? '[图片]' : text;
            }
        }
    } else if (summary.length > 0 && summary.lastEverRef) {
        /* 全是不可见消息时兜底：同样按时间戳取最新一条系统类消息 */
        const lastEverMsg = summary.lastEverRef;
        const inviteRegex = /\[(.*?)邀请(.*?)加入了群聊\]/;
        const inviteEnterRegex = /\[.*?邀请了.*?进入了群聊\]/;
        const kickRegex = /\[.*?已将.*?移出了群聊\]/;
        const renameRegex = /\[.*?修改群名为：.*?\]/;
        const adminSetRegex = /\[.*?将.*?设为群管理员\]/;
        const adminCancelRegex = /\[.*?取消了.*?的群管理员身份\]/;
        const noticeUpdateRegex = /\[群管理员.*?修改了群公告\]/;
        const groupMuteRegex = /\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]/;
        const groupUnmuteRegex = /\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]/;
        const groupMuteExpireRegex = /\[.*?的禁言已到期，禁言时长[^\]]+\]/;
        const timeSkipRegex = /\[system-display:([\s\S]+?)\]/;
        const timeSkipMatch = lastEverMsg.content.match(timeSkipRegex);
        if (timeSkipMatch) {
            lastMessageText = timeSkipMatch[1];
        } else if (inviteRegex.test(lastEverMsg.content) || inviteEnterRegex.test(lastEverMsg.content)) {
            lastMessageText = '新成员加入了群聊';
        } else if (kickRegex.test(lastEverMsg.content)) {
            lastMessageText = /^\[群管理员/.test(lastEverMsg.content) ? '群管理员将成员移出了群聊' : '群主将成员移出了群聊';
        } else if (adminSetRegex.test(lastEverMsg.content)) {
            lastMessageText = '成员已设为群管理员';
        } else if (adminCancelRegex.test(lastEverMsg.content)) {
            lastMessageText = '成员已取消群管理员';
        } else if (noticeUpdateRegex.test(lastEverMsg.content)) {
            lastMessageText = '群管理员修改了群公告';
        } else if (groupMuteRegex.test(lastEverMsg.content)) {
            lastMessageText = '成员已被禁言';
        } else if (groupUnmuteRegex.test(lastEverMsg.content)) {
            lastMessageText = '成员已解除禁言';
        } else if (groupMuteExpireRegex.test(lastEverMsg.content)) {
            lastMessageText = '成员禁言已到期';
        } else if (renameRegex.test(lastEverMsg.content)) {
            lastMessageText = '群聊名称已修改';
        } else {
            lastMessageText = 'ta正在等你';
        }
    }
    return lastMessageText;
}

function _mieChatTimeString(summary) {
    let ts = null;
    if (summary.timeHas) ts = summary.timeTs;
    else if (summary.length > 0 && summary.lastEverRef) ts = summary.lastEverTs;
    if (ts === null) return '';
    const date = new Date(ts);
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === now.toDateString()) {
        return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    } else if (date.toDateString() === yesterday.toDateString()) {
        return '昨天';
    }
    return `${pad(date.getMonth() + 1)}月${pad(date.getDate())}日`;
}

function _mieMakePinSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'currentColor');
    svg.style.color = '#999';
    svg.style.marginLeft = '4px';
    svg.style.flexShrink = '0';
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z');
    svg.appendChild(path);
    return svg;
}

function _mieCreateChatRow(chat) {
    const li = document.createElement('li');
    li.className = 'list-item chat-item';
    li.dataset.id = chat.id;
    li.dataset.type = chat.type;
    const img = document.createElement('img');
    img.className = 'chat-avatar';
    const details = document.createElement('div');
    details.className = 'item-details';
    const row = document.createElement('div');
    row.className = 'item-details-row';
    row.style.justifyContent = 'flex-start';
    row.style.alignItems = 'center';
    const nameEl = document.createElement('div');
    nameEl.className = 'item-name';
    row.appendChild(nameEl);
    details.appendChild(row);
    const previewWrapper = document.createElement('div');
    previewWrapper.className = 'item-preview-wrapper';
    const previewEl = document.createElement('div');
    previewEl.className = 'item-preview';
    previewWrapper.appendChild(previewEl);
    details.appendChild(previewWrapper);
    const meta = document.createElement('div');
    meta.className = 'item-meta-container';
    const timeEl = document.createElement('span');
    timeEl.className = 'item-time';
    const unreadEl = document.createElement('span');
    unreadEl.className = 'unread-badge';
    meta.appendChild(timeEl);
    meta.appendChild(unreadEl);
    li.appendChild(img);
    li.appendChild(details);
    li.appendChild(meta);
    return { li, img, row, nameEl, previewEl, timeEl, unreadEl, blockedEl: null, pinEl: null, state: {} };
}

function _mieUpdateChatRow(rec, chat, desired) {
    const s = rec.state;
    if (s.pinned !== desired.pinned) {
        rec.li.classList.toggle('pinned', desired.pinned);
        s.pinned = desired.pinned;
    }
    if (s.blocked !== desired.blocked) {
        rec.li.classList.toggle('blocked', desired.blocked);
        s.blocked = desired.blocked;
    }
    if (s.avatarClass !== desired.avatarClass) {
        rec.img.className = desired.avatarClass ? 'chat-avatar ' + desired.avatarClass : 'chat-avatar';
        s.avatarClass = desired.avatarClass;
    }
    if (s.avatarSrc !== desired.avatarSrc) {
        if (desired.avatarSrc) rec.img.setAttribute('src', desired.avatarSrc);
        else rec.img.removeAttribute('src');
        s.avatarSrc = desired.avatarSrc;
    }
    if (s.alt !== desired.alt) {
        rec.img.setAttribute('alt', desired.alt);
        s.alt = desired.alt;
    }
    if (s.name !== desired.name) {
        rec.nameEl.textContent = desired.name;
        s.name = desired.name;
    }
    if (s.blockedTag !== desired.blockedTag) {
        if (desired.blockedTag) {
            if (!rec.blockedEl) {
                rec.blockedEl = document.createElement('span');
                rec.blockedEl.className = 'chat-blocked-tag';
            }
            rec.blockedEl.textContent = desired.blockedTag;
            rec.row.insertBefore(rec.blockedEl, rec.pinEl || null);
        } else if (rec.blockedEl) {
            rec.blockedEl.remove();
            rec.blockedEl = null;
        }
        s.blockedTag = desired.blockedTag;
    }
    if (s.pinBadge !== desired.pinBadge) {
        if (desired.pinBadge) {
            if (!rec.pinEl) rec.pinEl = _mieMakePinSvg();
            rec.row.appendChild(rec.pinEl);
        } else if (rec.pinEl) {
            rec.pinEl.remove();
            rec.pinEl = null;
        }
        s.pinBadge = desired.pinBadge;
    }
    if (s.preview !== desired.preview) {
        rec.previewEl.innerHTML = desired.preview;
        s.preview = desired.preview;
    }
    if (s.time !== desired.time) {
        rec.timeEl.textContent = desired.time;
        s.time = desired.time;
    }
    if (s.unreadClass !== desired.unreadClass) {
        rec.unreadEl.className = 'unread-badge' + (desired.unreadClass ? ' ' + desired.unreadClass : '');
        s.unreadClass = desired.unreadClass;
    }
    if (s.unreadText !== desired.unreadText) {
        rec.unreadEl.textContent = desired.unreadText;
        s.unreadText = desired.unreadText;
    }
}

function renderChatList() {
    const chatListContainer = document.getElementById('chat-list-container');

    /* 小号来加人的判定只在和角色实际聊天时触发（见 chat_ai.js），
       不在聊天列表渲染/启动时批量生成，避免一打开就冒出一堆陌生人 */
    /* 另一条路：拉黑满 30 分钟后，进页面就按现实时间补一次「门外动作」判定
       （用大号发验证消息 / 开小号 / 什么都不做，由角色自己按人设决定） */
    if (window.MieBlockOutreach && typeof window.MieBlockOutreach.maybeDue === 'function') {
        try { (db.characters || []).filter(c => c && c.blockedByMe).forEach(c => window.MieBlockOutreach.maybeDue(c)); } catch (err) { }
    }

    /* 右上角好友申请图标上的红点 */
    if (window.MieAltsCenter) { try { window.MieAltsCenter.refreshBadge(); } catch (err) { } }
    if (document.getElementById('chat-category-tabs').children.length === 0) {
        renderChatFolders();
    }

    const allChats = [
        ...(db.characters || []).filter(c => c && !c.cHidden).map(c => ({...c, type: 'private'})),
        ...db.groups.map(g => ({
            ...g,
            type: 'group'
        }))
    ];
    
    let filteredChats;
    if (currentFolderId === 'all') {
        filteredChats = allChats.filter(chat => !chat.folderId);
    } else {
        filteredChats = allChats.filter(chat => chat.folderId === currentFolderId);
    }

    const placeholder = document.getElementById('no-chats-placeholder');
    const placeholderDisplay = filteredChats.length === 0 ? 'block' : 'none';
    if (placeholder && placeholder.style.display !== placeholderDisplay) placeholder.style.display = placeholderDisplay;
    
    /* 排序同样按时间戳取最新消息，不信任数组顺序（最后一条未必是最新的）；从好友档案重新开启的空聊天按开启时间排 */
    /* 每个会话的历史摘要走缓存：没变的历史不再重复全量扫描，只有发消息/改历史时才更新 */
    const preparedChats = filteredChats.map(chat => ({
        chat,
        summary: _mieGetChatListSummary(chat)
    }));
    const chatMaxTs = (item) => Math.max(item.summary.maxTs, Number(item.chat.chatRestoredAt) || 0);
    preparedChats.sort((a, b) => {
        /* 置顶判断按真假值统一：旧角色没有 isPinned 字段（undefined），新小号带 false，
           直接 !== 会把 undefined 当成另一档，导致刚通过的好友没排到最上面 */
        const aPinned = !!a.chat.isPinned, bPinned = !!b.chat.isPinned;
        if (aPinned !== bPinned) return aPinned ? -1 : 1;
        return chatMaxTs(b) - chatMaxTs(a);
    });
    const desiredNodes = [];
    const desiredKeys = new Set();

    preparedChats.forEach(({ chat, summary }) => {
        const lastMessageText = _mieBuildChatPreviewText(chat, summary);
        const timeString = _mieChatTimeString(summary);
        const key = chat.type + ':' + chat.id;
        desiredKeys.add(key);
        let rec = _mieChatRowCache.get(key);
        if (!rec) {
            rec = _mieCreateChatRow(chat);
            _mieChatRowCache.set(key, rec);
        }
        const blockedTag = (chat.type === 'private' && chat.blockedByMe) ? '已拉黑'
            : (chat.type === 'private' && chat.altOf && chat.altSide === 'theirs' && chat.altExposed) ? '已识破'
            : (chat.type === 'private' && chat.altOf && chat.altSide === 'mine') ? '分身' : '';
        const avatarClass = chat.type === 'group' ? 'group-avatar' : '';
        const itemName = chat.type === 'private' ? (chat.remarkName || chat.name) : chat.name;
        const unreadCount = chat.unreadCount || 0;
        const unreadClass = unreadCount > 0 ? 'visible' : '';
        const unreadText = unreadCount > 99 ? '99+' : String(unreadCount);
        _mieUpdateChatRow(rec, chat, {
            pinned: !!chat.isPinned,
            blocked: chat.type === 'private' && !!chat.blockedByMe,
            avatarClass,
            avatarSrc: chat.avatar || '',
            alt: itemName == null ? '' : String(itemName),
            name: itemName == null ? '' : String(itemName),
            blockedTag,
            pinBadge: !!chat.isPinned,
            preview: lastMessageText,
            time: timeString,
            unreadClass,
            unreadText
        });
        desiredNodes.push(rec.li);
    });

    for (const [key, rec] of _mieChatRowCache) {
        if (!desiredKeys.has(key)) {
            if (rec.li.parentNode === chatListContainer) rec.li.remove();
            _mieChatRowCache.delete(key);
        }
    }
    const desiredSet = new Set(desiredNodes);
    Array.from(chatListContainer.children).forEach(el => {
        if (!desiredSet.has(el) && el.classList.contains('chat-item')) el.remove();
    });
    let cursor = chatListContainer.firstElementChild;
    desiredNodes.forEach(node => {
        if (node === cursor) {
            cursor = cursor.nextElementSibling;
        } else {
            chatListContainer.insertBefore(node, cursor);
        }
    });
}
