// --- 消息操作模块 (编辑、撤回、多选、截图、历史记录管理) ---

let currentMultiSelectMode = 'delete';
let isAddingMessageMode = false;
let addingAfterMessageId = null;

// 长按菜单「复制」：复制这条消息显示出来的那段话（有渲染好的 .bubble-content 就优先取它，去掉状态码/格式标记）
function copyMessagePlainText(messageId, messageWrapper) {
    let text = '';
    try {
        const el = messageWrapper && messageWrapper.querySelector && messageWrapper.querySelector('.message-bubble .bubble-content, .a-bubble, .a-nb-me, .a-gu');
        if (el) text = String(el.innerText || el.textContent || '').trim();
    } catch (e) { /* ignore */ }
    if (!text) {
        try {
            const chat = (currentChatType === 'private')
                ? db.characters.find(c => c.id === currentChatId)
                : db.groups.find(g => g.id === currentChatId);
            const message = chat && (chat.history || []).find(m => m.id === messageId);
            if (message) {
                let raw = String(message.content || '');
                const m = raw.match(/^\[.*?[：:]([\s\S]*)\]$/);
                if (m && m[1]) raw = m[1];
                text = raw.replace(/\[发送时间:.*?\]/g, '').trim();
            }
        } catch (e) { /* ignore */ }
    }
    return text;
}

async function copyMessageText(messageId, messageWrapper) {
    const text = copyMessagePlainText(messageId, messageWrapper);
    if (!text) {
        showToast('这条消息没有可复制的文字');
        return;
    }
    let ok = false;
    try {
        if (navigator.clipboard && window.isSecureContext && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text);
            ok = true;
        }
    } catch (e) { /* 退回旧方式 */ }
    if (!ok) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            try { ta.setSelectionRange(0, ta.value.length); } catch (e) { /* ignore */ }
            ok = document.execCommand('copy');
            ta.remove();
        } catch (e) { ok = false; }
    }
    if (typeof showToast === 'function') showToast(ok ? '已复制' : '复制失败，请长按文字手动复制');
}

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
        invisibleRegex = /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]|\[.*?更换了头像\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?邀请了.*?进入了群聊\]|\[.*?已将.*?移出了群聊\]|\[.*?修改群名为：.*?\]|\[.*?将.*?设为群管理员\]|\[.*?取消了.*?的群管理员身份\]|\[群管理员.*?修改了群公告\]|\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]|\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]|\[.*?的禁言已到期，禁言时长[^\]]+\]|\[system-display:.*?\]/;
    } else {
        invisibleRegex = /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]|\[.*?更换了头像\]|\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?邀请了.*?进入了群聊\]|\[.*?已将.*?移出了群聊\]|\[.*?修改群名为：.*?\]|\[.*?将.*?设为群管理员\]|\[.*?取消了.*?的群管理员身份\]|\[群管理员.*?修改了群公告\]|\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]|\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]|\[.*?的禁言已到期，禁言时长[^\]]+\]|\[system-display:.*?\]/;
    }
    const isInvisibleMessage = invisibleRegex.test(message.content);
    const isWithdrawn = message.isWithdrawn; 

    let menuItems = [];

    if (!isWithdrawn) {
        if (!isImageRecognitionMsg && !isVoiceMessage && !isStickerMessage && !isPhotoVideoMessage && !isTransferMessage && !isGiftMessage && !isInvisibleMessage) {
            menuItems.push({label: '复制', action: () => copyMessageText(messageId, messageWrapper)});
            menuItems.push({label: '编辑', action: () => startMessageEdit(messageId)});
        }
        
        if (!isInvisibleMessage) {
            menuItems.push({label: '引用', action: () => startQuoteReply(messageId)});
            // 贴贴纸：选一枚 emoji 贴成大贴纸（长按可移动，点按删除）
            if (typeof csOpenStickerPicker === 'function') {
                menuItems.push({label: '贴贴纸', action: () => csOpenStickerPicker(messageId, messageWrapper)});
            }
        }

        // 收藏：把这段连前后文一起收进收藏库（keepsake）
        if (!isInvisibleMessage && typeof window.Keepsake?.openSaveDialog === 'function') {
            menuItems.push({label: '收藏', action: () => window.Keepsake.openSaveDialog(currentChatId, currentChatType, messageId)});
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

    // 多选仅 PHONE 模式提供（A / C 模式不出现该入口）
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
                if (typeof capturePendingChatScrollAnchor === 'function') {
                    capturePendingChatScrollAnchor(new Set([messageId]));
                }
                purgeDeletedMessages(chat, new Set([messageId]));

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
    // 进入多选先卸掉头像弹弹乐/河豚手势，避免勾选消息时误触
    if (typeof window.fidgetDetach === 'function') { try { window.fidgetDetach(); } catch (e) {} }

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
    // 退出多选后把头像互动重新接回来
    if (typeof window.fidgetAttach === 'function' && typeof currentChatId !== 'undefined' && currentChatId && currentChatType === 'private') {
        try { window.fidgetAttach(currentChatId); } catch (e) {}
    }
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
    /* 多选顶栏右上角按钮已改造为「进入角色/群聊聊天设置」的入口（点击），
       全选功能保留在长按上，文字固定为「全选」，不再在 全选/取消全选 之间切换 */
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

/* 删除消息 = 这次对话根本没发生过：
   1) 从历史里彻底移除；2) 别的消息里引用它的那截也一起去掉；
   3) 它要是当时那张状态卡的来源，那张卡也撤掉并让顶栏那行字跟着回退。
   只挪 DOM 不清理这些，AI 下一轮还会从引用/状态卡里读到它。 */
function purgeDeletedMessages(chat, idSet) {
    if (!chat || !Array.isArray(chat.history)) return 0;
    const ids = (idSet instanceof Set) ? idSet : new Set(idSet || []);
    if (!ids.size) return 0;
    const removed = chat.history.filter(m => m && ids.has(m.id));
    chat.history = chat.history.filter(m => !(m && ids.has(m.id)));
    /* 镜像输入框：消息被删除后，对应的输入回放轨迹也一起清掉 */
    if (window.MieMirrorTyping && typeof window.MieMirrorTyping.pruneTraces === 'function') {
        try { window.MieMirrorTyping.pruneTraces(chat); } catch (e) { /* 忽略 */ }
    }

    // 引用：被删的那条如果被谁引用过，引用块里是有原文的，必须一起清掉
    chat.history.forEach(m => {
        if (m && m.quote && m.quote.messageId && ids.has(m.quote.messageId)) delete m.quote;
    });

    // 状态卡：删掉的如果是「状态更新」那条，把当时生成的卡也撤掉
    const sp = chat.statusPanel;
    if (sp && Array.isArray(sp.history) && sp.history.length) {
        removed.forEach(msg => {
            if (!msg || !msg.isStatusUpdate) return;
            let best = -1, bestGap = Infinity;
            sp.history.forEach((h, i) => {
                const gap = Math.abs((h && h.timestamp ? h.timestamp : 0) - (msg.timestamp || 0));
                if (gap < bestGap) { bestGap = gap; best = i; }
            });
            if (best >= 0 && bestGap < 15000) sp.history.splice(best, 1);
        });
        const top = sp.history[0] || null;
        sp.currentStatusHtml = top ? (top.html || '') : '';
        sp.currentStatusRaw = top ? (top.raw || '') : '';
    }
    return removed.length;
}

async function deleteSingleMessage(messageId) {
    removeContextMenu();
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat) return;
    if (typeof capturePendingChatScrollAnchor === 'function') {
        capturePendingChatScrollAnchor(new Set([messageId]));
    }
    purgeDeletedMessages(chat, new Set([messageId]));
    if (currentChatType === 'private') {
        recalculateChatStatus(chat);
    }
    await saveData();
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
    const removeIds = new Set(selectedMessageIds);
    if (typeof capturePendingChatScrollAnchor === 'function') {
        capturePendingChatScrollAnchor(removeIds);
    }
    purgeDeletedMessages(chat, removeIds);

    if (currentChatType === 'private') {
        recalculateChatStatus(chat);
    }

    await saveData();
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
        const status = msg.isContextDisabled ? ' <span style="color:red; font-size:calc(10px * var(--app-font-scale, 1));">(已隐藏)</span>' : '';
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
                      `<div style="text-align: center; color: #999; margin: 8px 0; font-size: calc(10px * var(--app-font-scale, 1));">... 共 ${totalToPreview} 条 ...</div>` + 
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
    // 群聊没有单人 realName，不走顶栏状态（保留原行为）
    if (!chat.realName && Array.isArray(chat.members)) return;

    const isAltTheirs = !!(chat.altOf && chat.altSide === 'theirs');
    /* 状态标记统一走容错解析（名字/空格/冒号/括号写歪也能认，名字带正则符号也不炸）。
       记录里有标记 → 用最近一条；没有标记 → 普通角色回落「在线」，小号(theirs)没生成过状态就不显示。 */
    const parsed = (typeof findLastChatStatusUpdate === 'function') ? findLastChatStatusUpdate(chat) : '';
    if (parsed) {
        chat.status = parsed;
    } else if (!isAltTheirs) {
        chat.status = '在线';
    }

    // 如果当前正在该聊天室，实时更新 UI
    if (currentChatId === chat.id) {
        const statusTextEl = document.getElementById('chat-room-status-text');
        if (statusTextEl) {
            const st = String(chat.status || '').trim();
            statusTextEl.textContent = isAltTheirs ? st : (st || '在线');
        }
    }
}

/* =========================================================
   多选栏按钮：document 级事件委托（兜底）
   原实现把取消/删除/全选的直连绑定放在 setupChatRoom 末尾，
   初始化只要中途报过一次错，这些绑定就全部丢失，按钮表现为“没有反应”。
   委托不依赖初始化顺序，节点被重建后也依然有效。

   按钮行为（按需求改造）：
   · 左上角「取消」= 返回（退出多选，回到聊天）
   · 右上角「全选」= 点击进入角色/群聊聊天设置；长按 ≈0.6 秒仍是原「全选/取消全选」
   ========================================================= */
(function setupMultiSelectBarDelegation() {
    if (window.__msBarDelegation) return;
    window.__msBarDelegation = true;
    // 多选悬浮栏按钮按下反馈：与同页左上角返回一致的按压缩放（scale .95 / .16s）
    const msPressClear = () => {
        const pressed = document.querySelectorAll('#multi-select-bar .is-pressing');
        for (let i = 0; i < pressed.length; i++) pressed[i].classList.remove('is-pressing');
    };
    document.addEventListener('pointerdown', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('#delete-selected-btn, #favorite-selected-btn') : null;
        if (!btn) return;
        msPressClear();
        btn.classList.add('is-pressing');
    }, { passive: true });
    document.addEventListener('pointerup', msPressClear, { passive: true });
    document.addEventListener('pointercancel', msPressClear, { passive: true });
    // 长按计时器：pointerdown 起表，0.6s 触发真·全选
    document.addEventListener('pointerdown', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        const btn = t.closest('#select-all-msg-btn');
        if (!btn || !isInMultiSelectMode) return;
        btn.__msLongPress = false;
        btn.__msLongTimer = setTimeout(() => {
            btn.__msLongPress = true;
            toggleSelectAllMessages();
        }, 600);
    });
    const clearLongPress = (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        const btn = t.closest('#select-all-msg-btn');
        if (btn && btn.__msLongTimer) { clearTimeout(btn.__msLongTimer); btn.__msLongTimer = null; }
    };
    document.addEventListener('pointerup', clearLongPress);
    document.addEventListener('pointercancel', clearLongPress);
    document.addEventListener('pointerleave', clearLongPress);
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        msPressClear();
        if (t.closest('#delete-selected-btn')) {
            deleteSelectedChatMessages();
        } else if (t.closest('#favorite-selected-btn')) {
            favoriteSelectedChatMessages();
        } else if (t.closest('#select-all-msg-btn')) {
            if (!isInMultiSelectMode) return;
            const btn = t.closest('#select-all-msg-btn');
            if (btn.__msLongPress) { btn.__msLongPress = false; return; } // 长按已处理过，吞掉这次 click
            // 点击 = 进入角色/群聊聊天设置（与右上角设置按钮同一条路径）
            if (typeof currentChatType !== 'undefined' && currentChatType === 'group') {
                if (typeof loadGroupSettingsToSidebar === 'function') loadGroupSettingsToSidebar();
                switchScreen('group-settings-screen');
            } else {
                if (typeof loadSettingsToSidebar === 'function') loadSettingsToSidebar();
                switchScreen('chat-settings-screen');
            }
        } else if (t.closest('#cancel-multi-select-btn')) {
            if (isInMultiSelectMode) exitChatMultiSelectMode();
        }
    });
})();
