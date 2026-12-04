// --- 消息操作模块 (编辑、撤回、多选、截图、历史记录管理) ---

let currentMultiSelectMode = 'delete'; // 'delete' or 'capture'
let isAddingMessageMode = false;
let addingAfterMessageId = null;

function handleMessageLongPress(messageWrapper, x, y) {
    if (isInMultiSelectMode) return;
    clearTimeout(longPressTimer);
    // 清除可能存在的文本选择，防止干扰菜单点击
    if (window.getSelection) {
        window.getSelection().removeAllRanges();
    }
    const messageId = messageWrapper.dataset.id;
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const message = chat.history.find(m => m.id === messageId);
    if (!message) return;

    const isImageRecognitionMsg = message.parts && message.parts.some(p => p.type === 'image');
    const isVoiceMessage = /\[.*?的语音：.*?\]/.test(message.content);
    const isStickerMessage = /\[.*?的表情包：.*?\]|\[.*?发送的表情包：.*?\]/.test(message.content);
    const isPhotoVideoMessage = /\[.*?发来的照片\/视频：.*?\]/.test(message.content);
    const isTransferMessage = /\[.*?给你转账：.*?\]|\[.*?的转账：.*?\]|\[.*?向.*?转账：.*?\]/.test(message.content);
    const isGiftMessage = /\[.*?送来的礼物：.*?\]|\[.*?向.*?送来了礼物：.*?\]/.test(message.content);
    
    let invisibleRegex;
    if (chat.showStatusUpdateMsg) {
        invisibleRegex = /\[.*?(?:接收|退回).*?的转账\]|\[.*?更换了头像\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?修改群名为：.*?\]|\[system-display:.*?\]/;
    } else {
        invisibleRegex = /\[.*?(?:接收|退回).*?的转账\]|\[.*?更换了头像\]|\[.*?更新状态为：.*?\]|\[.*?更新开屏语[：:].*?\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?修改群名为：.*?\]|\[system-display:.*?\]/;
    }
    const isInvisibleMessage = invisibleRegex.test(message.content);
    const isWithdrawn = message.isWithdrawn; 

    let menuItems = [];

    if (!isWithdrawn) {
        if (!isImageRecognitionMsg && !isVoiceMessage && !isStickerMessage && !isPhotoVideoMessage && !isTransferMessage && !isGiftMessage && !isInvisibleMessage) {
            menuItems.push({label: '编辑', action: () => startMessageEdit(messageId)});
        }
        
        if (!isInvisibleMessage) {
            menuItems.push({label: '引用', action: () => startQuoteReply(messageId)});
            // 贴贴纸：选一枚 emoji 贴成大贴纸（长按可移动，点按删除）
            if (typeof csOpenStickerPicker === 'function') {
                menuItems.push({label: '贴贴纸', action: () => csOpenStickerPicker(messageId, messageWrapper)});
            }
        }

        // 存泡泡：把这段连前后文一起封进收藏库（keepsake）
        if (!isInvisibleMessage && typeof window.Keepsake?.openSaveDialog === 'function') {
            menuItems.push({label: '存泡泡', action: () => window.Keepsake.openSaveDialog(currentChatId, currentChatType, messageId)});
        }

        if (message.role === 'user') {
            menuItems.push({label: '撤回', action: () => withdrawMessage(messageId)});
        }
        
        if (message.role === 'assistant') {
            menuItems.push({label: '接收照片', action: () => receiveAirDropPhoto(messageId)});
            menuItems.push({label: '新增', action: () => startAddNewMessage(messageId)});
            // 哒哒哒：对收到的消息使用
            if (!isInvisibleMessage && !isVoiceMessage && !isStickerMessage && !isPhotoVideoMessage && !isTransferMessage && !isGiftMessage) {
                menuItems.push({label: '哒哒哒', action: () => {
                    if (typeof window.fidgetBubbleGun === 'function') {
                        window.fidgetBubbleGun(messageWrapper);
                    } else {
                        showToast('趣味互动模块未加载');
                    }
                }});
            }
        }
    }

    menuItems.push({
        label: isDebugMode ? '退出调试' : '进入调试',
        action: () => {
            isDebugMode = !isDebugMode;
            showToast(isDebugMode ? '已进入调试模式' : '已退出调试模式');
            renderMessages(false, true); 
        }
    });

    // 多选/长截图仅 PHONE 模式提供（A / C 模式不出现该入口）
    const isPhoneMode = !(db && (db.uiMode === 'a' || db.uiMode === 'c'));
    if (isPhoneMode) {
        menuItems.push({label: '多选', action: () => enterChatMultiSelectMode(messageId, 'delete')});
    }
    menuItems.push({label: '删除', action: () => deleteSingleMessage(messageId)});
    menuItems.push({label: '从这里创建分支', action: () => createBranchArchiveAtMessage(messageId)});

    if (menuItems.length > 0) {
        triggerHapticFeedback('medium');
        // iMessage 式：长按直接弹胶囊表情栏（气泡上方优先），功能菜单在气泡下方并避开胶囊
        let barInfo = null;
        if (!isWithdrawn && !isInvisibleMessage && typeof csOpenReactionBar === 'function') {
            try { barInfo = csOpenReactionBar(message, messageWrapper); } catch (e) { barInfo = null; }
        }
        const menuOpts = barInfo
            ? (barInfo.placed === 'above' ? { aboveGap: barInfo.height } : { belowGap: barInfo.height })
            : null;
        createContextMenu(menuItems, x, y, messageWrapper, menuOpts);
    }
}

function startDebugEdit(messageId) {
    exitChatMultiSelectMode();
    editingMessageId = messageId;
    isRawEditMode = true; 

    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const message = chat.history.find(m => m.id === messageId);
    if (!message) return;

    const modal = document.getElementById('message-edit-modal');
    const textarea = document.getElementById('message-edit-textarea');
    const title = modal.querySelector('h3');
    const deleteBtn = document.getElementById('debug-delete-msg-btn'); 

    if (!modal.dataset.originalTitle) modal.dataset.originalTitle = title.textContent;
    title.textContent = "调试/编辑源码";

    const textMatch = message.content.match(/^\[(.*?)的消息：([\s\S]+?)\]$/);
    if (message.quote && textMatch) {
        const name = textMatch[1];
        const text = textMatch[2];
        const quoteContent = message.quote.content;
        textarea.value = `[${name}引用“${quoteContent}”并回复：${text}]`;
    } else {
        textarea.value = message.content; 
    }

    const timestampInput = document.getElementById('message-edit-timestamp');
    const timestampGroup = document.getElementById('message-edit-timestamp-group');
    if (timestampInput && timestampGroup) {
        const date = new Date(message.timestamp);
        const Y = date.getFullYear();
        const M = String(date.getMonth() + 1).padStart(2, '0');
        const D = String(date.getDate()).padStart(2, '0');
        const h = String(date.getHours()).padStart(2, '0');
        const m = String(date.getMinutes()).padStart(2, '0');
        timestampInput.value = `${Y}-${M}-${D}T${h}:${m}`;
        timestampInput.dataset.originalValue = timestampInput.value;
        timestampGroup.style.display = 'flex';
    }
    
    if (deleteBtn) {
        deleteBtn.style.display = 'block';
        const newDeleteBtn = deleteBtn.cloneNode(true);
        deleteBtn.parentNode.replaceChild(newDeleteBtn, deleteBtn);
        
        newDeleteBtn.addEventListener('click', async () => {
            if (confirm('【调试模式】确定要永久删除这条消息吗？')) {
                chat.history = chat.history.filter(m => m.id !== messageId);
                
                if (currentChatType === 'private') {
                    recalculateChatStatus(chat);
                }

                await saveData(); 
                renderMessages(false, true); 
                cancelMessageEdit(); 
                showToast('消息已删除');
            }
        });
    }

    modal.classList.add('visible');
    textarea.focus();
}

function startQuoteReply(messageId) {
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const message = chat.history.find(m => m.id === messageId);
    if (!message) return;

    let senderName = '';
    let senderId = '';
    if (message.role === 'user') {
        senderName = (currentChatType === 'private')
            ? ((chat.myRemarkName && chat.myRemarkName.trim()) || chat.myName || 'User')
            : chat.me.nickname;
        senderId = 'user_me';
    } else { 
        if (currentChatType === 'private') {
            senderName = chat.remarkName;
            senderId = chat.id;
        } else {
            const sender = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, message.senderId, message);
            senderName = sender ? sender.groupNickname : '未知成员';
            senderId = sender ? sender.id : 'unknown';
        }
    }
    
    let previewContent = message.content;
    const textMatch = message.content.match(/\[.*?的消息：([\s\S]+?)\]/);
    if (textMatch) {
        previewContent = textMatch[1];
    } else if (/\[.*?的表情包：.*?\]/.test(message.content)) {
        previewContent = '[表情包]';
    } else if (/\[.*?的语音：.*?\]/.test(message.content)) {
        previewContent = '[语音]';
    } else if (/\[.*?发来的照片\/视频：.*?\]/.test(message.content)) {
        previewContent = '[照片/视频]';
    } else if (message.parts && message.parts.some(p => p.type === 'image')) {
        previewContent = '[图片]';
    }
    
    currentQuoteInfo = {
        id: message.id,
        senderId: senderId,
        senderName: senderName,
        content: previewContent.substring(0, 100) 
    };

    const previewBar = document.getElementById('reply-preview-bar');
    previewBar.querySelector('.reply-preview-name').textContent = `回复 ${senderName}`;
    previewBar.querySelector('.reply-preview-text').textContent = currentQuoteInfo.content;
    previewBar.classList.add('visible');
    
    messageInput.focus();
}

function cancelQuoteReply() {
    currentQuoteInfo = null;
    const previewBar = document.getElementById('reply-preview-bar');
    previewBar.classList.remove('visible');
}

function startAddNewMessage(messageId) {
    exitChatMultiSelectMode();
    isAddingMessageMode = true;
    addingAfterMessageId = messageId;
    isRawEditMode = false;
    
    const modal = document.getElementById('message-edit-modal');
    const textarea = document.getElementById('message-edit-textarea');
    const title = document.getElementById('message-edit-modal-title');
    const typeGroup = document.getElementById('message-edit-type-group');
    const typeSelect = document.getElementById('message-edit-type');
    
    if (title) title.textContent = "新增角色消息";
    if (typeGroup) typeGroup.style.display = 'block';
    if (typeSelect) {
        typeSelect.value = 'text';
        textarea.placeholder = "输入文字内容...";
        
        // 绑定类型切换事件
        typeSelect.onchange = () => {
            switch(typeSelect.value) {
                case 'text': textarea.placeholder = "输入文字内容..."; break;
                case 'voice': textarea.placeholder = "输入语音内容..."; break;
                case 'image': textarea.placeholder = "输入照片/视频描述或URL..."; break;
                case 'sticker': textarea.placeholder = "输入表情包名称..."; break;
            }
        };
    }
    
    textarea.value = '';
    
    const timestampGroup = document.getElementById('message-edit-timestamp-group');
    if (timestampGroup) timestampGroup.style.display = 'none';
    
    modal.classList.add('visible');
    textarea.focus();
}

function startMessageEdit(messageId) {
    exitChatMultiSelectMode();
    editingMessageId = messageId;
    isRawEditMode = false;
    isAddingMessageMode = false;
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const message = chat.history.find(m => m.id === messageId);
    if (!message) return;

    const modal = document.getElementById('message-edit-modal');
    const textarea = document.getElementById('message-edit-textarea');
    const title = document.getElementById('message-edit-modal-title');
    const typeGroup = document.getElementById('message-edit-type-group');
    
    if (title) title.textContent = "编辑消息";
    if (typeGroup) typeGroup.style.display = 'none';

    let contentToEdit = message.content;
    const plainTextMatch = contentToEdit.match(/^\[.*?：([\s\S]*)\]$/);
    if (plainTextMatch && plainTextMatch[1]) {
        contentToEdit = plainTextMatch[1].trim();
    }
    contentToEdit = contentToEdit.replace(/\[发送时间:.*?\]/g, '').trim();
    
    textarea.value = contentToEdit;

    const timestampInput = document.getElementById('message-edit-timestamp');
    const timestampGroup = document.getElementById('message-edit-timestamp-group');
    if (timestampInput && timestampGroup) {
        const date = new Date(message.timestamp);
        const Y = date.getFullYear();
        const M = String(date.getMonth() + 1).padStart(2, '0');
        const D = String(date.getDate()).padStart(2, '0');
        const h = String(date.getHours()).padStart(2, '0');
        const m = String(date.getMinutes()).padStart(2, '0');
        timestampInput.value = `${Y}-${M}-${D}T${h}:${m}`;
        timestampInput.dataset.originalValue = timestampInput.value;
        timestampGroup.style.display = 'flex';
    }

    modal.classList.add('visible');
    textarea.focus();
}

async function saveMessageEdit() {
    const newText = document.getElementById('message-edit-textarea').value.trim();
    if (!newText) {
        cancelMessageEdit();
        return;
    }
    
    if (!isAddingMessageMode && !editingMessageId) {
        cancelMessageEdit();
        return;
    }

    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    
    if (isAddingMessageMode) {
        const targetIndex = chat.history.findIndex(m => m.id === addingAfterMessageId);
        if (targetIndex === -1) {
            cancelMessageEdit();
            return;
        }
        
        const targetMessage = chat.history[targetIndex];
        let senderName = '';
        let senderId = '';
        
        if (currentChatType === 'private') {
            senderName = chat.realName;
            senderId = chat.id;
        } else {
            const sender = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, targetMessage.senderId, targetMessage);
            senderName = sender ? (sender.realName || sender.groupNickname) : '未知成员';
            senderId = targetMessage.senderId;
        }
        
        const typeSelect = document.getElementById('message-edit-type');
        const msgType = typeSelect ? typeSelect.value : 'text';
        let formattedContent = '';
        
        switch(msgType) {
            case 'text':
                formattedContent = `[${senderName}的消息：${newText}]`;
                break;
            case 'voice':
                formattedContent = `[${senderName}的语音：${newText}]`;
                break;
            case 'image':
                formattedContent = `[${senderName}发来的照片/视频：${newText}]`;
                break;
            case 'sticker':
                formattedContent = `[${senderName}的表情包：${newText}]`;
                break;
            default:
                formattedContent = `[${senderName}的消息：${newText}]`;
        }
        
        const newMessage = {
            id: `msg_${Date.now()}_${Math.random()}`,
            role: 'assistant',
            content: formattedContent,
            parts: [{type: 'text', text: formattedContent}],
            timestamp: targetMessage.timestamp + 1,
            senderId: senderId
        };
        
        chat.history.splice(targetIndex + 1, 0, newMessage);
        
    } else {
        const messageIndex = chat.history.findIndex(m => m.id === editingMessageId);
        if (messageIndex === -1) {
            cancelMessageEdit();
            return;
        }

        if (isRawEditMode) {
            const quoteRegex = /^\[(.*?)引用[“"]([\s\S]*?)[”"]并回复：([\s\S]*?)\]$/;
            const match = newText.match(quoteRegex);

            if (match) {
                const name = match[1];
                const quoteContent = match[2];
                const replyText = match[3];

                if (chat.history[messageIndex].quote) {
                    chat.history[messageIndex].quote.content = quoteContent;

                    const targetContent = quoteContent.trim();
                    const originalMessage = chat.history.slice().reverse().find(m => {
                        if (m.id === chat.history[messageIndex].id) return false;
                        let text = m.content;
                        const plainTextMatch = text.match(/^\[.*?：([\s\S]*)\]$/);
                        if (plainTextMatch && plainTextMatch[1]) {
                            text = plainTextMatch[1].trim();
                        }
                        text = text.replace(/\[发送时间:.*?\]$/, '').trim();
                        return text === targetContent;
                    });

                    if (originalMessage) {
                        let newSenderId;
                        if (originalMessage.role === 'user') {
                            newSenderId = 'user_me';
                        } else {
                            newSenderId = originalMessage.senderId || (currentChatType === 'private' ? chat.id : 'unknown');
                        }
                        chat.history[messageIndex].quote.senderId = newSenderId;
                        chat.history[messageIndex].quote.messageId = originalMessage.id;
                    }
                }
                chat.history[messageIndex].content = `[${name}的消息：${replyText}]`;
            } else {
                chat.history[messageIndex].content = newText;
            }

            if (chat.history[messageIndex].parts) {
                chat.history[messageIndex].parts = [{type: 'text', text: chat.history[messageIndex].content}];
            }
        } else {
            const oldContent = chat.history[messageIndex].content;
            const prefixMatch = oldContent.match(/(\[.*?的(?:消息|语音|表情包|照片\/视频)[：:])[\s\S]+\]/);
            let newContent;

            if (prefixMatch && prefixMatch[1]) {
                const prefix = prefixMatch[1];
                newContent = `${prefix}${newText}]`;
            } else {
                newContent = newText;
            }

            chat.history[messageIndex].content = newContent;
            if (chat.history[messageIndex].parts) {
                chat.history[messageIndex].parts = [{type: 'text', text: newContent}];
            }
        }

        const timestampInput = document.getElementById('message-edit-timestamp');
        if (timestampInput && timestampInput.value) {
            if (timestampInput.value !== timestampInput.dataset.originalValue) {
                const newTime = new Date(timestampInput.value).getTime();
                if (!isNaN(newTime)) {
                    chat.history[messageIndex].timestamp = newTime;
                    chat.history.sort((a, b) => a.timestamp - b.timestamp);
                }
            }
        }
        
        if (currentChatType === 'private') {
            recalculateChatStatus(chat);

            const statusCfg = (typeof getStatusConfig === 'function') ? getStatusConfig(chat) : (chat.statusPanel || {});
            if (chat.statusPanel && chat.statusPanel.enabled && statusCfg.regexPattern) {
                try {
                    let pattern = statusCfg.regexPattern;
                    let flags = 'gs'; 

                    const matchParts = pattern.match(/^\/(.*?)\/([a-z]*)$/);
                    if (matchParts) {
                        pattern = matchParts[1];
                        flags = matchParts[2] || 'gs';
                        if (!flags.includes('s')) flags += 's';
                    }

                    const regex = new RegExp(pattern, flags);
                    const match = regex.exec(chat.history[messageIndex].content);
                    
                    if (match) {
                        const rawStatus = match[0];
                        chat.statusPanel.currentStatusRaw = rawStatus;
                        
                        const html = renderStatusTemplate(statusCfg.replacePattern, match);
                        chat.statusPanel.currentStatusHtml = html;
                        
                        chat.history[messageIndex].isStatusUpdate = true;
                        chat.history[messageIndex].statusSnapshot = {
                            regex: pattern,
                            replacePattern: statusCfg.replacePattern
                        };
                    } else {
                        chat.history[messageIndex].isStatusUpdate = false;
                        delete chat.history[messageIndex].statusSnapshot;
                    }
                } catch (e) {
                    console.error("编辑时解析状态栏错误:", e);
                }
            }
        }
    }

    await saveData();
    currentPage = 1;
    renderMessages(false, true);
    renderChatList();
    
    cancelMessageEdit();
}

function cancelMessageEdit() {
    editingMessageId = null;
    isRawEditMode = false; 
    isAddingMessageMode = false;
    addingAfterMessageId = null;
    
    const modal = document.getElementById('message-edit-modal');
    const deleteBtn = document.getElementById('debug-delete-msg-btn');
    if (deleteBtn) deleteBtn.style.display = 'none';

    const timestampInput = document.getElementById('message-edit-timestamp');
    const timestampGroup = document.getElementById('message-edit-timestamp-group');
    if (timestampInput && timestampGroup) {
        timestampInput.value = '';
        timestampGroup.style.display = 'none';
    }
    
    const typeGroup = document.getElementById('message-edit-type-group');
    if (typeGroup) typeGroup.style.display = 'none';

    if (modal) {
        modal.classList.remove('visible');
        const title = document.getElementById('message-edit-modal-title');
        if (title) {
            title.textContent = "编辑消息";
        }
    }
}

function enterChatMultiSelectMode(initialMessageId, mode = 'delete') {
    isInMultiSelectMode = true;
    currentMultiSelectMode = mode;

    chatRoomHeaderDefault.style.display = 'none';
    chatRoomHeaderSelect.style.display = 'flex';
    document.querySelector('.chat-input-wrapper').style.display = 'none';

    multiSelectBar.classList.add('visible');
    const titleEl = document.getElementById('multi-select-title');
    if (titleEl) titleEl.textContent = '选择消息';

    chatRoomScreen.classList.add('multi-select-active');
    selectedMessageIds.clear();
    if (initialMessageId) {
        toggleMessageSelection(initialMessageId);
    }
    updateSelectAllBtnState();
}

function exitChatMultiSelectMode() {
    isInMultiSelectMode = false;
    chatRoomHeaderDefault.style.display = 'flex';
    chatRoomHeaderSelect.style.display = 'none';
    document.querySelector('.chat-input-wrapper').style.display = 'block';

    multiSelectBar.classList.remove('visible');

    chatRoomScreen.classList.remove('multi-select-active');
    selectedMessageIds.forEach(id => {
        const el = messageArea.querySelector(`.message-wrapper[data-id="${id}"]`);
        if (el) el.classList.remove('multi-select-selected');
    });
    selectedMessageIds.clear();
    currentMultiSelectMode = 'delete';
}

function toggleMessageSelection(messageId) {
    const el = messageArea.querySelector(`.message-wrapper[data-id="${messageId}"]`);
    if (!el) return;
    if (selectedMessageIds.has(messageId)) {
        selectedMessageIds.delete(messageId);
        el.classList.remove('multi-select-selected');
    } else {
        selectedMessageIds.add(messageId);
        el.classList.add('multi-select-selected');
    }

    if (selectCount) selectCount.textContent = `已选 ${selectedMessageIds.size} 项`;
    if (typeof deleteSelectedBtn !== 'undefined' && deleteSelectedBtn) deleteSelectedBtn.disabled = selectedMessageIds.size === 0;
    const favBtn = document.getElementById('favorite-selected-btn');
    if (favBtn) favBtn.disabled = selectedMessageIds.size === 0;
    updateSelectAllBtnState();
}

function toggleSelectAllMessages() {
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat || !chat.history) return;
    const visibleMsgs = messageArea.querySelectorAll('.message-wrapper[data-id]');
    const allSelected = visibleMsgs.length > 0 && Array.from(visibleMsgs).every(el => selectedMessageIds.has(el.dataset.id));
    if (allSelected) {
        selectedMessageIds.clear();
        visibleMsgs.forEach(el => el.classList.remove('multi-select-selected'));
    } else {
        visibleMsgs.forEach(el => {
            selectedMessageIds.add(el.dataset.id);
            el.classList.add('multi-select-selected');
        });
    }
    if (selectCount) selectCount.textContent = `已选 ${selectedMessageIds.size} 项`;
    if (typeof deleteSelectedBtn !== 'undefined' && deleteSelectedBtn) deleteSelectedBtn.disabled = selectedMessageIds.size === 0;
    const favBtn = document.getElementById('favorite-selected-btn');
    if (favBtn) favBtn.disabled = selectedMessageIds.size === 0;
    updateSelectAllBtnState();
}

function updateSelectAllBtnState() {
    const btn = document.getElementById('select-all-msg-btn');
    if (!btn) return;
    const visibleMsgs = messageArea.querySelectorAll('.message-wrapper[data-id]');
    const allSelected = visibleMsgs.length > 0 && Array.from(visibleMsgs).every(el => selectedMessageIds.has(el.dataset.id));
    btn.textContent = allSelected ? '取消全选' : '全选';
}

/* 收藏：把选中的消息按聊天顺序存进收藏库（Menu 页「收藏库」，语音条带音频可回放） */
function favoriteSelectedChatMessages() {
    if (!isInMultiSelectMode || !selectedMessageIds.size) return;
    if (window.Keepsake && typeof window.Keepsake.favoriteMessages === 'function') {
        window.Keepsake.favoriteMessages(currentChatId, currentChatType, Array.from(selectedMessageIds));
    } else {
        showToast('收藏库模块未加载');
    }
}

/* 长截图：把选中对话填进全屏预览页 */
function fillCaptureConvo() {
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const convo = document.getElementById('capture-convo');
    if (!convo || !chat) return;
    convo.innerHTML = '';
    chat.history.filter(m => selectedMessageIds.has(m.id)).forEach(msg => {
        const originalEl = messageArea.querySelector(`.message-wrapper[data-id="${msg.id}"]`);
        if (originalEl) {
            const clone = originalEl.cloneNode(true);
            clone.classList.remove('multi-select-selected');
            clone.style.marginBottom = '15px';
            convo.appendChild(clone);
        }
    });
}

/* 长截图：打开全屏页并让抽屉上滑（previewHTML 为抽屉内初始内容，通常为生成中转圈） */
function openCaptureResult(previewHTML) {
    const modal = document.getElementById('capture-result-modal');
    const storeBtn = document.getElementById('pov-store-btn');
    const saveBtn = document.getElementById('download-capture-btn');
    const preview = document.getElementById('capture-preview-container');
    if (!modal || !preview) return;
    preview.innerHTML = previewHTML || '';
    if (saveBtn) saveBtn.disabled = true;
    if (storeBtn) storeBtn.style.display = 'none';
    modal.classList.add('visible');
    requestAnimationFrame(() => requestAnimationFrame(() => modal.classList.add('drawer-open')));
}

let captureInFlight = false;
async function generateCapture() {
    if (!isInMultiSelectMode || captureInFlight) return;
    // TA 视角：选中的几条按角色自己的目光重排（TA 的话在右边）再打印
    if (window.PovSnap && window.PovSnap.isPovMode()) {
        try {
            const povUrl = await window.PovSnap.captureSelected(selectedMessageIds);
            if (!povUrl) return;
            fillCaptureConvo();
            const povContainer = document.getElementById('capture-preview-container');
            povContainer.innerHTML = '';
            const povImg = document.createElement('img');
            povImg.src = povUrl;
            povContainer.appendChild(povImg);
            const povDownload = document.getElementById('download-capture-btn');
            if (povDownload) {
                povDownload.disabled = false;
                povDownload.onclick = () => {
                    const link = document.createElement('a');
                    link.href = povUrl;
                    link.download = `pov_view_${Date.now()}.png`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                };
            }
            const povStore = document.getElementById('pov-store-btn');
            if (povStore) {
                povStore.style.display = '';
                povStore.dataset.snapIds = JSON.stringify(Array.from(selectedMessageIds));
            }
            const povModal = document.getElementById('capture-result-modal');
            povModal.classList.add('visible');
            requestAnimationFrame(() => requestAnimationFrame(() => povModal.classList.add('drawer-open')));
            exitChatMultiSelectMode();
        } catch (povError) {
            console.error('TA视角打印失败:', povError);
            showToast('TA视角打印失败');
        }
        return;
    }
    const storeBtn = document.getElementById('pov-store-btn');
    if (storeBtn) storeBtn.style.display = 'none';

    captureInFlight = true;
    try {
        if (selectedMessageIds.size === 0) { showToast('请先勾选消息再生成截图'); return; }
        // html2canvas 可能加载慢或失败：放在勾选校验之后，失败时给出提示而不是无响应
        const h2c = (window.PovSnap && typeof window.PovSnap.ensureH2C === 'function')
            ? await window.PovSnap.ensureH2C() : null;
        if (!h2c && typeof html2canvas !== 'function') {
            showToast('截图组件还没加载好，请稍后再试');
            return;
        }

        showToast('正在生成截图，请稍候...', 3000);

    // 全屏预览页 + 抽屉先上滑，抽屉里显示生成中
    fillCaptureConvo();
    openCaptureResult('<div class="capture-loading"><div class="capture-spinner"></div>正在生成长图…</div>');
    
    // 1. 获取选中的消息元素并排序
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const sortedMessages = chat.history.filter(m => selectedMessageIds.has(m.id));
    
    // 2. 创建临时容器
    const tempContainer = document.createElement('div');
    tempContainer.style.position = 'absolute';
    tempContainer.style.top = '-9999px';
    tempContainer.style.left = '0';
    tempContainer.style.width = '400px'; // 固定宽度模拟手机
    tempContainer.style.backgroundColor = '#f5f5f5'; // 默认背景
    if (chat.chatBg) {
        tempContainer.style.backgroundImage = `url(${chat.chatBg})`;
        tempContainer.style.backgroundSize = 'cover';
        tempContainer.style.backgroundPosition = 'center';
    } else if (chat.theme) {
        // 应用主题背景色
        const theme = colorThemes[chat.theme] || colorThemes['white_pink'];
        // 这里简单处理，如果需要更精确的主题背景，可能需要更多逻辑
    }
    
    tempContainer.style.padding = '20px';
    tempContainer.style.display = 'flex';
    tempContainer.style.flexDirection = 'column';
    
    // 3. 克隆并处理消息元素
    // 为了保证样式正确，我们需要重新渲染这些消息，或者克隆现有的 DOM
    // 这里选择重新渲染，因为现有的 DOM 可能包含多选状态的样式
    
    // 临时借用 createMessageBubbleElement，但需要注意它依赖全局状态
    // 我们可以手动构建或者克隆现有的 DOM 并移除 .multi-select-selected 类
    
    sortedMessages.forEach(msg => {
        const originalEl = messageArea.querySelector(`.message-wrapper[data-id="${msg.id}"]`);
        if (originalEl) {
            const clone = originalEl.cloneNode(true);
            clone.classList.remove('multi-select-selected');
            clone.style.marginBottom = '15px';
            
            // 处理一些可能在截图时显示不正常的元素
            // 例如：如果是 HTML 气泡，iframe 可能无法被 html2canvas 捕获
            // 这里暂时不做特殊处理，html2canvas 对 iframe 支持有限
            
            tempContainer.appendChild(clone);
        }
    });
    
    // 添加水印
    
    
    document.body.appendChild(tempContainer);
    
    try {
        // 4. 生成截图
        const canvas = await (h2c || html2canvas)(tempContainer, {
            useCORS: true, // 允许跨域图片
            scale: 2, // 提高清晰度
            backgroundColor: null // 透明背景
        });
        
        const imgUrl = canvas.toDataURL('image/png');

        // 5. 抽屉里展示长图，保存按钮亮起
        const previewContainer = document.getElementById('capture-preview-container');
        previewContainer.innerHTML = '';
        const img = document.createElement('img');
        img.src = imgUrl;
        previewContainer.appendChild(img);

        // 设置保存按钮（右上角下载图标）
        const downloadBtn = document.getElementById('download-capture-btn');
        if (downloadBtn) {
            downloadBtn.disabled = false;
            downloadBtn.onclick = () => {
                const link = document.createElement('a');
                link.href = imgUrl;
                link.download = `uwu_chat_${new Date().getTime()}.png`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
            };
        }

        exitChatMultiSelectMode();

    } catch (error) {
        console.error('截图生成失败:', error);
        showToast('截图生成失败，请重试');
    } finally {
        document.body.removeChild(tempContainer);
    }
    } catch (outerError) {
        console.error('长截图流程失败:', outerError);
        showToast('截图生成失败，请重试');
    } finally {
        captureInFlight = false;
    }
}

async function deleteSingleMessage(messageId) {
    removeContextMenu();
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat) return;
    chat.history = chat.history.filter(m => m.id !== messageId);
    if (currentChatType === 'private') {
        recalculateChatStatus(chat);
    }
    await saveData();
    currentPage = 1;
    renderMessages(false, true);
    renderChatList();
    showToast('已删除 1 条消息');
}

async function deleteSelectedChatMessages() {
    if (!isInMultiSelectMode) return;
    if (selectedMessageIds.size === 0) { showToast('请先勾选要删除的消息'); return; }
    const deletedCount = selectedMessageIds.size;
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat) { showToast('找不到当前聊天，无法删除'); return; }
    chat.history = chat.history.filter(m => !selectedMessageIds.has(m.id));

    if (currentChatType === 'private') {
        recalculateChatStatus(chat);
    }

    await saveData();
    currentPage = 1;
    renderMessages(false, true);
    renderChatList();
    exitChatMultiSelectMode();
    showToast(`已删除 ${deletedCount} 条消息`);
}

async function withdrawMessage(messageId) {
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat) return;

    const messageIndex = chat.history.findIndex(m => m.id === messageId);
    if (messageIndex === -1) return;

    const message = chat.history[messageIndex];
    const messageTime = message.timestamp;
    const now = Date.now();

    if (now - messageTime > 2 * 60 * 1000) {
        showToast('超过2分钟的消息无法撤回');
        return;
    }

    message.isWithdrawn = true;
    message.reactions = [];
    message.stickers = [];

    const cleanContentMatch = message.content.match(/\[.*?的消息：([\s\S]+?)\]/);
    const cleanOriginalContent = cleanContentMatch ? cleanContentMatch[1] : message.content;
    message.originalContent = cleanOriginalContent; 

    const myName = (currentChatType === 'private') ? chat.myName : chat.me.nickname;

    message.content = `[${myName} 撤回了一条消息：${cleanOriginalContent}]`;

    if (currentChatType === 'private') {
        recalculateChatStatus(chat);
    }

    await saveData();

    currentPage = 1;
    renderMessages(false, true);
    renderChatList();
    showToast('消息已撤回');
    triggerHapticFeedback('medium');
}

function openDeleteChunkModal() {
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat || !chat.history || chat.history.length === 0) {
        showToast('当前没有聊天记录可管理');
        return;
    }
    const totalMessages = chat.history.length;
    const rangeInfo = document.getElementById('delete-chunk-range-info');
    rangeInfo.textContent = `当前聊天总消息数: ${totalMessages}`;
    
    // 计算并显示已隐藏的范围
    updateHiddenRangesInfo(chat);
    
    document.getElementById('delete-chunk-form').reset();
    document.getElementById('delete-chunk-preview-box').innerHTML = '<p style="color: #999; text-align: center; margin-top: 30px;">输入范围以预览内容</p>';
    
    document.getElementById('delete-chunk-modal').classList.add('visible');
}

function updateHiddenRangesInfo(chat) {
    const hiddenInfo = document.getElementById('delete-chunk-hidden-info');
    if (!hiddenInfo) return;

    if (!chat.history || chat.history.length === 0) {
        hiddenInfo.textContent = '';
        return;
    }

    const ranges = [];
    let start = -1;

    for (let i = 0; i < chat.history.length; i++) {
        const isHidden = chat.history[i].isContextDisabled;
        if (isHidden) {
            if (start === -1) start = i; // Start of a range
        } else {
            if (start !== -1) {
                // End of a range
                ranges.push(start === i - 1 ? `${start + 1}` : `${start + 1}-${i}`);
                start = -1;
            }
        }
    }
    // Handle case where range goes until the end
    if (start !== -1) {
        ranges.push(start === chat.history.length - 1 ? `${start + 1}` : `${start + 1}-${chat.history.length}`);
    }

    if (ranges.length > 0) {
        hiddenInfo.textContent = `当前已隐藏范围: ${ranges.join(', ')}`;
        hiddenInfo.style.display = 'block';
    } else {
        hiddenInfo.textContent = '';
        hiddenInfo.style.display = 'none';
    }
}

function generateRangePreview(chat, startIndex, endIndex) {
    const previewBox = document.getElementById('delete-chunk-preview-box');
    if (!previewBox) return;

    if (startIndex < 0 || endIndex > chat.history.length || startIndex >= endIndex) {
        previewBox.innerHTML = '<p style="color: #999; text-align: center; margin-top: 30px;">无效的范围</p>';
        return;
    }

    const messagesToPreview = chat.history.slice(startIndex, endIndex);
    const totalToPreview = messagesToPreview.length;
    let previewHtml = '';

    if (totalToPreview === 0) {
        previewBox.innerHTML = '<p style="color: #999; text-align: center; margin-top: 30px;">范围为空</p>';
        return;
    }

    const renderMsg = (msg) => {
        const contentMatch = msg.content.match(/\[.*?的消息：([\s\S]+)\]/);
        let text = contentMatch ? contentMatch[1] : msg.content;
        text = text.replace(/</g, '<').replace(/>/g, '>'); // Escape HTML
        const sender = msg.role === 'user' ? '我' : (chat.remarkName || chat.name || '对方');
        const status = msg.isContextDisabled ? ' <span style="color:red; font-size:10px;">(已隐藏)</span>' : '';
        return `<div style="margin-bottom:4px; padding-bottom:4px; border-bottom:1px solid #eee;">
            <span style="font-weight:600; color:#555;">${sender}</span>${status}: 
            <span style="color:#666;">${text.substring(0, 60)}${text.length > 60 ? '...' : ''}</span>
        </div>`;
    };

    if (totalToPreview <= 5) {
        previewHtml = messagesToPreview.map(renderMsg).join('');
    } else {
        const firstThree = messagesToPreview.slice(0, 3);
        const lastTwo = messagesToPreview.slice(-2);
        
        previewHtml = firstThree.map(renderMsg).join('') + 
                      `<div style="text-align: center; color: #999; margin: 8px 0; font-size: 10px;">... 共 ${totalToPreview} 条 ...</div>` + 
                      lastTwo.map(renderMsg).join('');
    }
    
    previewBox.innerHTML = previewHtml;
}

function setupDeleteHistoryChunk() {
    const deleteChunkModal = document.getElementById('delete-chunk-modal');
    const startInput = document.getElementById('delete-range-start');
    const endInput = document.getElementById('delete-range-end');
    
    // Real-time Preview Logic
    const updatePreview = () => {
        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        if (!chat) return;
        
        const s = parseInt(startInput.value);
        const e = parseInt(endInput.value);
        
        if (!isNaN(s) && !isNaN(e) && s > 0 && e >= s && e <= chat.history.length) {
            generateRangePreview(chat, s - 1, e);
        }
    };

    startInput.addEventListener('input', updatePreview);
    endInput.addEventListener('input', updatePreview);

    // Button Actions
    const btnBlock = document.getElementById('btn-block-range');
    const btnRestore = document.getElementById('btn-restore-range');
    const btnDelete = document.getElementById('btn-delete-range');
    
    const getRange = () => {
        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        const s = parseInt(startInput.value);
        const e = parseInt(endInput.value);
        if (!chat || isNaN(s) || isNaN(e) || s <= 0 || e < s || e > chat.history.length) {
            showToast('请输入有效的起止范围');
            return null;
        }
        return { chat, startIndex: s - 1, endIndex: e, count: e - s + 1 };
    };

    if (btnBlock) {
        btnBlock.addEventListener('click', async () => {
            const range = getRange();
            if (!range) return;
            
            let changedCount = 0;
            const modifiedIds = [];
            for (let i = range.startIndex; i < range.endIndex; i++) {
                if (!range.chat.history[i].isContextDisabled) {
                    range.chat.history[i].isContextDisabled = true;
                    modifiedIds.push(range.chat.history[i].id);
                    changedCount++;
                }
            }
            
            if (changedCount > 0) {
                await saveData();
                showToast(`已屏蔽 ${changedCount} 条消息`);
                // Update DOM in-place
                modifiedIds.forEach(id => {
                    const el = document.querySelector(`.message-wrapper[data-id="${id}"]`);
                    if (el) el.classList.add('context-disabled');
                });
                updateHiddenRangesInfo(range.chat);
                generateRangePreview(range.chat, range.startIndex, range.endIndex);
            } else {
                showToast('选中范围内没有需要屏蔽的消息');
            }
        });
    }

    if (btnRestore) {
        btnRestore.addEventListener('click', async () => {
            const range = getRange();
            if (!range) return;
            
            let changedCount = 0;
            const modifiedIds = [];
            for (let i = range.startIndex; i < range.endIndex; i++) {
                const msg = range.chat.history[i];
                // 检查是否为思维链消息 (isThinking 标记或内容以 <thinking> 或 <think> 开头)
                const isThinkingMsg = msg.isThinking || (msg.content && typeof msg.content === 'string' && (msg.content.trim().startsWith('<thinking>') || msg.content.trim().startsWith('<think>')));
                
                if (msg.isContextDisabled && !isThinkingMsg) {
                    msg.isContextDisabled = false;
                    modifiedIds.push(msg.id);
                    changedCount++;
                }
            }
            
            if (changedCount > 0) {
                await saveData();
                showToast(`已恢复 ${changedCount} 条消息`);
                // Update DOM in-place
                modifiedIds.forEach(id => {
                    const el = document.querySelector(`.message-wrapper[data-id="${id}"]`);
                    if (el) el.classList.remove('context-disabled');
                });
                updateHiddenRangesInfo(range.chat);
                generateRangePreview(range.chat, range.startIndex, range.endIndex);
            } else {
                showToast('选中范围内没有被屏蔽的消息');
            }
        });
    }

    // Delete Logic (With Confirmation)
    const confirmDeleteModal = document.getElementById('delete-chunk-confirm-modal');
    const confirmDeleteBtn = document.getElementById('confirm-delete-chunk-btn');
    const cancelDeleteBtn = document.getElementById('cancel-delete-chunk-btn');
    
    let pendingDeleteRange = null;

    if (btnDelete) {
        btnDelete.addEventListener('click', () => {
            const range = getRange();
            if (range) {
                pendingDeleteRange = range;
                confirmDeleteModal.classList.add('visible');
            }
        });
    }

    if (confirmDeleteBtn) {
        confirmDeleteBtn.addEventListener('click', async () => {
            if (!pendingDeleteRange) return;
            
            const { chat, startIndex, count } = pendingDeleteRange;
            chat.history.splice(startIndex, count);

            if (currentChatType === 'private') {
                recalculateChatStatus(chat);
            }

            await saveData();
            confirmDeleteModal.classList.remove('visible');
            deleteChunkModal.classList.remove('visible');
            showToast(`已永久删除 ${count} 条消息`);
            
            currentPage = 1;
            renderMessages(false, true);
            renderChatList();
            
            pendingDeleteRange = null;
        });
    }

    if (cancelDeleteBtn) {
        cancelDeleteBtn.addEventListener('click', () => {
            confirmDeleteModal.classList.remove('visible');
            pendingDeleteRange = null;
        });
    }

    document.getElementById('close-delete-modal-btn').addEventListener('click', () => {
        deleteChunkModal.classList.remove('visible');
    });
}

// 重新计算并更新角色状态
function recalculateChatStatus(chat) {
    if (!chat || !chat.history) return;
    
    // 仅针对私聊且非群聊
    // 注意：虽然函数参数叫 chat，但在调用处需确保是 private 类型或者在这里判断
    // 由于群聊没有状态栏，这里主要针对 private
    // 但为了通用性，我们可以检查 chat.realName 是否存在
    
    if (!chat.realName) return; // 简单判断，群聊通常没有单人的 realName 用于状态更新（群聊逻辑不同）

    const updateStatusRegex = new RegExp(`\\[${chat.realName}更新状态为：(.*?)\\]`);
    let foundStatus = '在线'; // 默认状态

    // 倒序遍历历史记录
    for (let i = chat.history.length - 1; i >= 0; i--) {
        const msg = chat.history[i];
        // 忽略被撤回的消息
        if (msg.isWithdrawn) continue;

        const match = msg.content.match(updateStatusRegex);
        if (match) {
            foundStatus = match[1];
            break; // 找到最近的一个状态，停止遍历
        }
    }

    // 更新状态
    chat.status = foundStatus;
    
    // 如果当前正在该聊天室，实时更新 UI
    if (currentChatId === chat.id) {
        const statusTextEl = document.getElementById('chat-room-status-text');
        if (statusTextEl) {
            statusTextEl.textContent = foundStatus;
        }
    }
}

/* =========================================================
   多选栏按钮：document 级事件委托（兜底）
   原实现把取消/删除/全选/长截图的直连绑定放在 setupChatRoom 末尾，
   初始化只要中途报过一次错，这些绑定就全部丢失，按钮表现为“没有反应”。
   委托不依赖初始化顺序，节点被重建后也依然有效。
   ========================================================= */
(function setupMultiSelectBarDelegation() {
    if (window.__msBarDelegation) return;
    window.__msBarDelegation = true;
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('#delete-selected-btn')) {
            deleteSelectedChatMessages();
        } else if (t.closest('#generate-capture-btn')) {
            generateCapture();
        } else if (t.closest('#favorite-selected-btn')) {
            favoriteSelectedChatMessages();
        } else if (t.closest('#select-all-msg-btn')) {
            if (isInMultiSelectMode) toggleSelectAllMessages();
        } else if (t.closest('#cancel-multi-select-btn')) {
            if (isInMultiSelectMode) exitChatMultiSelectMode();
        }
    });
})();
