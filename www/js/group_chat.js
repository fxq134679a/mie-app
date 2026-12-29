// --- 群聊系统逻辑 (js/group_chat.js) ---

let gossipUnreadMap = {};

function escapeGossipHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
}

function gossipSessionKey(memberNames) {
    return encodeURIComponent(JSON.stringify([...(memberNames || [])].map(String).sort()));
}

function parseGossipSessionKey(sessionId) {
    try {
        const arr = JSON.parse(decodeURIComponent(String(sessionId || '')));
        return Array.isArray(arr) && arr.length === 2 ? arr.map(String) : null;
    } catch (e) {
        return null;
    }
}

function readGroupGossipUnread(group) {
    const map = group && group.gossipUnread;
    return (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
}
window.readGroupGossipUnread = readGroupGossipUnread;

function writeGroupGossipUnread(group) {
    if (!group) return {};
    if (!group.gossipUnread || typeof group.gossipUnread !== 'object' || Array.isArray(group.gossipUnread)) {
        group.gossipUnread = {};
    }
    return group.gossipUnread;
}

function clearGroupGossipUnread(group) {
    if (!group) return;
    group.gossipUnread = {};
    gossipUnreadMap = {};
    try { saveData(); } catch (e) { /* ignore */ }
}

function clearGroupGossipSessionUnread(group, sessionId) {
    const unread = readGroupGossipUnread(group);
    if (!sessionId || !unread[sessionId]) return;
    delete unread[sessionId];
    gossipUnreadMap = unread;
    try { saveData(); } catch (e) { /* ignore */ }
}

function syncGossipUnreadBadge(group) {
    const peekBtn = document.getElementById('peek-btn');
    const badge = document.getElementById('gossip-badge');
    const hasUnread = Object.values(readGroupGossipUnread(group)).some(count => Number(count) > 0);
    if (peekBtn) peekBtn.classList.toggle('has-unread', hasUnread);
    if (badge) badge.style.display = hasUnread ? 'block' : 'none';
}

/* 群公告：聊天页顶部展示 / 新公告未读红点 / 点开看全文后清除未读 */
let groupNoticeExpanded = false;
let groupNoticeChatId = '';
function renderGroupNoticeBanner(chat) {
    const banner = document.getElementById('group-notice-banner');
    if (!banner) return;
    if (!chat) {
        banner.style.display = 'none';
        banner.classList.remove('open', 'has-unread');
        groupNoticeChatId = '';
        groupNoticeExpanded = false;
        return;
    }
    if (groupNoticeChatId !== chat.id) {
        groupNoticeChatId = chat.id;
        groupNoticeExpanded = false;
    }
    const noticeText = String(chat.notice || '').trim();
    if (!chat.showNotice || !noticeText) {
        banner.style.display = 'none';
        banner.classList.remove('open', 'has-unread');
        groupNoticeExpanded = false;
        return;
    }
    const preview = document.getElementById('group-notice-preview');
    const body = document.getElementById('group-notice-body');
    if (preview) preview.textContent = noticeText.replace(/\s+/g, ' ');
    if (body) body.textContent = noticeText;
    banner.style.display = 'block';
    banner.classList.toggle('open', groupNoticeExpanded);
    banner.classList.toggle('has-unread', !!chat.noticeUnread);
}
window.renderGroupNoticeBanner = renderGroupNoticeBanner;

(function bindGroupNoticeBanner() {
    if (window.__groupNoticeBannerBound) return;
    window.__groupNoticeBannerBound = true;
    document.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest) return;
        const btn = e.target.closest('#group-notice-toggle');
        if (!btn || currentChatType !== 'group') return;
        const group = (db.groups || []).find(g => g.id === currentChatId);
        if (!group || !group.showNotice || !String(group.notice || '').trim()) return;
        groupNoticeExpanded = !groupNoticeExpanded;
        if (groupNoticeExpanded && group.noticeUnread) {
            group.noticeUnread = false;
            try { saveData(); } catch (err) { /* ignore */ }
        }
        renderGroupNoticeBanner(group);
    });
})();

function setupGroupChatSystem() {
    const createGroupForm = document.getElementById('create-group-form');
    const groupSettingsForm = document.getElementById('group-settings-form');
    const createGroupModal = document.getElementById('create-group-modal');
    const memberSelectionList = document.getElementById('member-selection-list');
    const groupNameInput = document.getElementById('group-name-input');
    const groupMembersListContainer = document.getElementById('group-members-list-container');
    const addMemberActionSheet = document.getElementById('add-member-actionsheet');
    const editGroupMemberModal = document.getElementById('edit-group-member-modal');
    const editGroupMemberForm = document.getElementById('edit-group-member-form');
    const inviteExistingMemberBtn = document.getElementById('invite-existing-member-btn');
    const createNewMemberBtn = document.getElementById('create-new-member-btn');
    const inviteMemberModal = document.getElementById('invite-member-modal');
    const inviteMemberSelectionList = document.getElementById('invite-member-selection-list');
    const confirmInviteBtn = document.getElementById('confirm-invite-btn');
    const createMemberForGroupModal = document.getElementById('create-member-for-group-modal');
    const createMemberForGroupForm = document.getElementById('create-member-for-group-form');
    const groupRecipientSelectionModal = document.getElementById('group-recipient-selection-modal');
    const groupRecipientSelectionList = document.getElementById('group-recipient-selection-list');
    const confirmGroupRecipientBtn = document.getElementById('confirm-group-recipient-btn');
    const cancelGroupRecipientBtn = document.getElementById('group-recipient-cancel-btn');
    const closeGroupRecipientBtn = document.getElementById('group-recipient-close-btn');
    const peekBtn = document.getElementById('peek-btn');

    if (peekBtn) {
        peekBtn.addEventListener('click', () => {
            if (currentChatType !== 'group') return;
            const group = db.groups.find(g => g.id === currentChatId);
            const overlay = document.getElementById('private-chat-overlay');
            overlay.classList.add('visible');
            // 打开时清除当前群的未读状态
            clearGroupGossipUnread(group);
            syncGossipUnreadBadge(group);
            renderPrivateChatMonitor();
        });
    }

    if (createGroupForm) {
        createGroupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const selectedMemberIds = Array.from(memberSelectionList.querySelectorAll('.chkbox.on')).map(box => box.dataset.id);
            const groupName = groupNameInput.value.trim();
            // if (selectedMemberIds.length < 1) return showToast('请至少选择一个群成员。'); // 允许创建空群
            if (!groupName) return showToast('请输入群聊名称。');
            const firstChar = db.characters.length > 0 ? db.characters[0] : null;
            const newGroup = {
                id: `group_${Date.now()}`,
                name: groupName,
                avatar: 'https://i.postimg.cc/fTLCngk1/image.jpg',
                me: {
                    nickname: (firstChar && firstChar.myName) ? firstChar.myName : 'user',
                    persona: firstChar ? firstChar.myPersona : '',
                    avatar: firstChar ? firstChar.myAvatar : 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg'
                },
                members: selectedMemberIds.map(charId => {
                    const char = db.characters.find(c => c.id === charId);
                    return {
                        id: `member_${char.id}`,
                        originalCharId: char.id,
                        realName: char.realName,
                        groupNickname: char.remarkName,
                        persona: char.persona,
                        avatar: char.avatar
                    };
                }),
                theme: 'white_pink',
                maxMemory: 100,
                chatBg: '',
                history: [],
                isPinned: false,
                unreadCount: 0,
                useCustomBubbleCss: false,
                customBubbleCss: '',
                worldBookIds: [],
                allowGossip: false,
                privateSessions: {}
            };
            db.groups.push(newGroup);
            await saveData();
            renderChatList();
            createGroupModal.classList.remove('visible');
            showToast(`群聊“${groupName}”创建成功！`);
        });
    }

    if (groupSettingsForm) {
        groupSettingsForm.addEventListener('submit', e => {
            e.preventDefault();
            saveGroupSettingsFromSidebar();
        });
    }

    // --- 手动保存：群聊设置改动先挂起（标脏），点右上角「保存」才写入 ---
    const groupAutoSaveInputs = [
        'setting-group-name', 'setting-group-my-nickname', 'setting-group-my-persona',
        'setting-group-max-memory', 'setting-group-custom-bubble-css', 'setting-group-notice',
        'setting-group-a-custom-bubble-css'
    ];
    groupAutoSaveInputs.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        ['input', 'blur'].forEach(evt => el.addEventListener(evt, () => markGroupSettingsDirty()));
    });

    const groupAutoSaveChanges = [
        'setting-group-theme-color', 'setting-group-use-custom-css', 'setting-group-a-use-custom-css',
        'setting-group-bubble-dn-auto', 'setting-group-show-timestamp', 'setting-group-timestamp-style',
        'setting-group-title-layout', 'setting-group-show-notice', 'setting-group-allow-gossip',
        'setting-group-avatar-radius', 'setting-group-bilingual-mode', 'setting-group-bilingual-style',
        'setting-group-exclusive-api-enabled', 'setting-group-exclusive-api-preset-select',
        'setting-group-exclusive-api-model', 'setting-group-auto-voice', 'setting-group-user-voice-enabled'
    ];
    groupAutoSaveChanges.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', () => markGroupSettingsDirty());
    });

    const showGroupNoticeCheckbox = document.getElementById('setting-group-show-notice');
    const groupNoticeTextarea = document.getElementById('setting-group-notice');
    if (showGroupNoticeCheckbox && groupNoticeTextarea) {
        showGroupNoticeCheckbox.addEventListener('change', (e) => {
            groupNoticeTextarea.disabled = !e.target.checked;
        });
    }

    const useGroupCustomCssCheckbox = document.getElementById('setting-group-use-custom-css'),
        groupCustomCssTextarea = document.getElementById('setting-group-custom-bubble-css'),
        resetGroupCustomCssBtn = document.getElementById('reset-group-custom-bubble-css-btn'),
        groupPreviewBox = document.getElementById('group-bubble-css-preview');
        
    if (useGroupCustomCssCheckbox) {
        useGroupCustomCssCheckbox.addEventListener('change', (e) => {
            groupCustomCssTextarea.disabled = !e.target.checked;
            const group = db.groups.find(g => g.id === currentChatId);
            if (group) {
                const theme = colorThemes[group.theme || 'white_pink'];
                updateBubbleCssPreview(groupPreviewBox, groupCustomCssTextarea.value, !e.target.checked, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('group') : null));
            }
        });
    }
    if (groupCustomCssTextarea) {
        groupCustomCssTextarea.addEventListener('input', (e) => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (group && useGroupCustomCssCheckbox.checked) {
                const theme = colorThemes[group.theme || 'white_pink'];
                updateBubbleCssPreview(groupPreviewBox, e.target.value, false, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('group') : null));
            }
        });
    }
    // 自动切换日夜主题：关闭后点该行折叠/展开「固定日间 / 夜间」
    if (typeof bindBubbleDnControls === 'function') {
        bindBubbleDnControls('group', () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (typeof markGroupSettingsDirty === 'function') markGroupSettingsDirty();
            if (!group) return;
            const theme = colorThemes[group.theme || 'white_pink'];
            updateBubbleCssPreview(groupPreviewBox, groupCustomCssTextarea.value, !useGroupCustomCssCheckbox.checked, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('group') : null));
        });
    }
    if (resetGroupCustomCssBtn) {
        resetGroupCustomCssBtn.addEventListener('click', () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (group) {
                groupCustomCssTextarea.value = '';
                useGroupCustomCssCheckbox.checked = false;
                groupCustomCssTextarea.disabled = true;
                pendingGroupBubbleReset = true;
                const theme = colorThemes[group.theme || 'white_pink'];
                updateBubbleCssPreview(groupPreviewBox, '', true, theme);
                markGroupSettingsDirty();
            }
        });
    }

    const groupAvatarUpload = document.getElementById('setting-group-avatar-upload');
    if (groupAvatarUpload) {
        groupAvatarUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                    if (db.groups.find(g => g.id === currentChatId)) {
                        document.getElementById('setting-group-avatar-preview').src = compressedUrl;
                        markGroupSettingsDirty(); /* 等点右上角保存才写入 */
                    }
                } catch (error) {
                    showToast('群头像压缩失败，请重试');
                }
            }
        });
    }

    const groupChatBgUpload = document.getElementById('setting-group-chat-bg-upload');
    if (groupChatBgUpload) {
        groupChatBgUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {
                        quality: 0.85,
                        maxWidth: 1080,
                        maxHeight: 1920
                    });
                    const group = db.groups.find(g => g.id === currentChatId);
                    if (group) {
                        pendingGroupChatBg = compressedUrl;
                        markGroupSettingsDirty();
                        e.target.value = '';
                    }
                } catch (error) {
                    showToast('群聊背景压缩失败，请重试');
                }
            }
        });
    }

    const resetGroupChatBgBtn = document.getElementById('reset-group-chat-bg-btn');
    if (resetGroupChatBgBtn) {
        resetGroupChatBgBtn.addEventListener('click', () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (group) {
                pendingGroupChatBg = '';
                markGroupSettingsDirty();
            }
        });
    }

    const clearGroupHistoryBtn = document.getElementById('clear-group-chat-history-btn');
    if (clearGroupHistoryBtn) {
        clearGroupHistoryBtn.addEventListener('click', async () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group) return;
            if (confirm(`你确定要清空群聊“${group.name}”的所有聊天记录吗？这个操作是不可恢复的！`)) {
                group.history = [];
                await saveData();
                renderMessages(false, true);
                renderChatList();
                showToast('聊天记录已清空');
            }
        });
    }

    if (groupMembersListContainer) {
        groupMembersListContainer.addEventListener('click', e => {
            const memberDiv = e.target.closest('.group-member');
            const addBtn = e.target.closest('.add-member-btn');
            if (memberDiv) {
                openGroupMemberEditModal(memberDiv.dataset.id);
            } else if (addBtn) {
                addMemberActionSheet.classList.add('visible');
            }
        });
    }

    const editMemberAvatarPreview = document.getElementById('edit-member-avatar-preview');
    if (editMemberAvatarPreview) {
        editMemberAvatarPreview.addEventListener('click', () => {
            document.getElementById('edit-member-avatar-upload').click();
        });
    }
    
    const editMemberAvatarUpload = document.getElementById('edit-member-avatar-upload');
    if (editMemberAvatarUpload) {
        editMemberAvatarUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                    document.getElementById('edit-member-avatar-preview').src = compressedUrl;
                } catch (error) {
                    showToast('成员头像压缩失败，请重试');
                }
            }
        });
    }

    if (editGroupMemberForm) {
        editGroupMemberForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const memberId = document.getElementById('editing-member-id').value;
            const group = db.groups.find(g => g.id === currentChatId);
            const member = group.members.find(m => m.id === memberId);
            if (member) {
                member.avatar = document.getElementById('edit-member-avatar-preview').src;
                member.groupNickname = document.getElementById('edit-member-group-nickname').value;
                member.realName = document.getElementById('edit-member-real-name').value;
                member.persona = document.getElementById('edit-member-persona').value;
                await saveData();
                renderGroupMembersInSettings(group);
                document.querySelectorAll(`.message-wrapper[data-sender-id="${member.id}"] .group-nickname`).forEach(el => {
                    el.textContent = member.groupNickname;
                });
                showToast('成员信息已更新');
            }
            editGroupMemberModal.classList.remove('visible');
        });
    }

    const groupKickBtn = document.getElementById('group-kick-entry-btn');
    const groupKickModal = document.getElementById('group-kick-modal');
    const groupKickSelectionList = document.getElementById('group-kick-selection-list');
    const confirmKickBtn = document.getElementById('confirm-kick-btn');
    let pendingKickMemberId = '';

    const closeGroupKickModal = () => {
        if (groupKickModal) groupKickModal.classList.remove('visible');
        pendingKickMemberId = '';
    };

    const renderGroupKickSelectionList = () => {
        if (!groupKickSelectionList) return;
        groupKickSelectionList.innerHTML = '';
        pendingKickMemberId = '';
        if (confirmKickBtn) confirmKickBtn.disabled = true;
        const group = db.groups.find(g => g.id === currentChatId);
        const members = (group && Array.isArray(group.members)) ? group.members : [];
        if (members.length === 0) {
            const empty = document.createElement('li');
            empty.className = 'group-kick-empty';
            empty.textContent = '群里还没有成员';
            groupKickSelectionList.appendChild(empty);
            return;
        }
        members.forEach(member => {
            const name = member.groupNickname || member.realName || '成员';
            const li = document.createElement('li');
            li.className = 'invite-member-select-item group-kick-item';
            li.dataset.id = member.id;
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'group-kick-radio';
            input.id = `kick-select-${member.id}`;
            input.value = member.id;
            const label = document.createElement('label');
            label.htmlFor = input.id;
            const img = document.createElement('img');
            img.src = member.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
            img.alt = name;
            const span = document.createElement('span');
            span.textContent = name;
            label.appendChild(img);
            label.appendChild(span);
            li.appendChild(input);
            li.appendChild(label);
            groupKickSelectionList.appendChild(li);
        });
    };

    if (groupKickBtn) {
        groupKickBtn.addEventListener('click', () => {
            if (currentChatType !== 'group') return;
            renderGroupKickSelectionList();
            if (groupKickModal) groupKickModal.classList.add('visible');
        });
    }

    if (groupKickModal) {
        groupKickModal.addEventListener('click', e => {
            if (e.target === groupKickModal) closeGroupKickModal();
        });
    }

    if (groupKickSelectionList) {
        groupKickSelectionList.addEventListener('click', e => {
            const li = e.target.closest('.group-kick-item');
            if (!li) return;
            pendingKickMemberId = li.dataset.id;
            groupKickSelectionList.querySelectorAll('.group-kick-item').forEach(item => {
                item.classList.toggle('on', item === li);
            });
            const radio = li.querySelector('input[type="radio"]');
            if (radio) radio.checked = true;
            if (confirmKickBtn) confirmKickBtn.disabled = false;
        });
    }

    if (confirmKickBtn) {
        confirmKickBtn.addEventListener('click', async () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group || !pendingKickMemberId) return;
            const member = group.members.find(m => m.id === pendingKickMemberId);
            if (!member) return;
            const memberName = member.groupNickname || member.realName || '成员';
            group.members = group.members.filter(m => m.id !== pendingKickMemberId);
            sendKickNotification(group, memberName);
            closeGroupKickModal();
            if (document.getElementById('group-members-list-container')) renderGroupMembersInSettings(group);
            renderMessages(false, true);
            renderChatList();
            showToast('已移出群聊');
            await saveData();
        });
    }

    if (inviteExistingMemberBtn) {
        inviteExistingMemberBtn.addEventListener('click', () => {
            renderInviteSelectionList();
            inviteMemberModal.classList.add('visible');
            addMemberActionSheet.classList.remove('visible');
        });
    }
    if (createNewMemberBtn) {
        createNewMemberBtn.addEventListener('click', () => {
            createMemberForGroupForm.reset();
            document.getElementById('create-group-member-avatar-preview').src = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
            createMemberForGroupModal.classList.add('visible');
            addMemberActionSheet.classList.remove('visible');
        });
    }
    
    const createGroupMemberAvatarPreview = document.getElementById('create-group-member-avatar-preview');
    if (createGroupMemberAvatarPreview) {
        createGroupMemberAvatarPreview.addEventListener('click', () => {
            document.getElementById('create-group-member-avatar-upload').click();
        });
    }
    
    const createGroupMemberAvatarUpload = document.getElementById('create-group-member-avatar-upload');
    if (createGroupMemberAvatarUpload) {
        createGroupMemberAvatarUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                    document.getElementById('create-group-member-avatar-preview').src = compressedUrl;
                } catch (error) {
                    showToast('新成员头像压缩失败，请重试');
                }
            }
        });
    }

    if (confirmInviteBtn) {
        confirmInviteBtn.addEventListener('click', async () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group) return;
            const selectedCharIds = Array.from(inviteMemberSelectionList.querySelectorAll('input:checked')).map(input => input.value);
            selectedCharIds.forEach(charId => {
                const char = db.characters.find(c => c.id === charId);
                if (char) {
                    const newMember = {
                        id: `member_${char.id}`,
                        originalCharId: char.id,
                        realName: char.realName,
                        groupNickname: char.remarkName,
                        persona: char.persona,
                        avatar: char.avatar
                    };
                    group.members.push(newMember);
                    sendInviteNotification(group, newMember.groupNickname || newMember.realName);
                }
            });
            if (selectedCharIds.length > 0) {
                renderGroupMembersInSettings(group);
                renderMessages(false, true);
                showToast('已邀请新成员');
                inviteMemberModal.classList.remove('visible');
                await saveData();
                return;
            }
            inviteMemberModal.classList.remove('visible');
        });
    }

    if (createMemberForGroupForm) {
        createMemberForGroupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group) return;
            const newMember = {
                id: `member_group_only_${Date.now()}`,
                originalCharId: null,
                realName: document.getElementById('create-group-member-realname').value,
                groupNickname: document.getElementById('create-group-member-nickname').value,
                persona: document.getElementById('create-group-member-persona').value,
                avatar: document.getElementById('create-group-member-avatar-preview').src,
            };
            group.members.push(newMember);
            sendInviteNotification(group, newMember.groupNickname || newMember.realName);
            renderGroupMembersInSettings(group);
            renderMessages(false, true);
            showToast(`新成员 ${newMember.groupNickname} 已加入`);
            createMemberForGroupModal.classList.remove('visible');
            await saveData();
        });
    }

    const settingGroupMyAvatarUpload = document.getElementById('setting-group-my-avatar-upload');
    if (settingGroupMyAvatarUpload) {
        settingGroupMyAvatarUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                    document.getElementById('setting-group-my-avatar-preview').src = compressedUrl;
                    markGroupSettingsDirty(); /* 等点右上角保存才写入 */
                } catch (error) {
                    showToast('头像压缩失败')
                }
            }
        });
    }

    const closeGroupRecipientModal = () => {
        if (!groupRecipientSelectionModal) return;
        groupRecipientSelectionModal.classList.remove('visible');
        if (typeof currentGroupAction !== 'undefined' && currentGroupAction) {
            currentGroupAction.recipients = [];
        }
    };

    if (groupRecipientSelectionModal) {
        if (confirmGroupRecipientBtn) {
            confirmGroupRecipientBtn.addEventListener('click', () => {
                if (!groupRecipientSelectionList) return;
                const selectedRecipientIds = Array.from(groupRecipientSelectionList.querySelectorAll('.grp-recip-row.on'))
                    .map(row => row.dataset.id)
                    .filter(Boolean);
                const actionType = (typeof currentGroupAction !== 'undefined' && currentGroupAction) ? currentGroupAction.type : 'transfer';
                if (selectedRecipientIds.length === 0) {
                    return showToast(actionType === 'gift' ? '请至少选择一个收件人。' : '请选择一位群成员。');
                }
                // 转账只转给一位群友，避免误扣 × 人数
                if (actionType === 'transfer' && selectedRecipientIds.length > 1) {
                    selectedRecipientIds.length = 1;
                }
                if (typeof currentGroupAction !== 'undefined' && currentGroupAction) {
                    currentGroupAction.recipients = selectedRecipientIds;
                }
                groupRecipientSelectionModal.classList.remove('visible');

                if (actionType === 'transfer') {
                    const group = db.groups.find(g => g.id === currentChatId);
                    const member = group ? group.members.find(m => m.id === selectedRecipientIds[0]) : null;
                    if (member && typeof setTransferRecipientUI === 'function') {
                        const name = member.groupNickname || member.realName || '群成员';
                        setTransferRecipientUI(name, member.avatar || '');
                    }
                    document.getElementById('send-transfer-form').reset();
                    document.getElementById('send-transfer-modal').classList.add('visible');
                } else if (actionType === 'gift') {
                    document.getElementById('send-gift-form').reset();
                    document.getElementById('send-gift-modal').classList.add('visible');
                }
            });
        }
        if (cancelGroupRecipientBtn) cancelGroupRecipientBtn.addEventListener('click', closeGroupRecipientModal);
        if (closeGroupRecipientBtn) closeGroupRecipientBtn.addEventListener('click', closeGroupRecipientModal);
        groupRecipientSelectionModal.addEventListener('click', (e) => {
            if (e.target === groupRecipientSelectionModal) closeGroupRecipientModal();
        });
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && groupRecipientSelectionModal.classList.contains('visible')) {
                closeGroupRecipientModal();
            }
        });
    }

    setupGossipUI();
    setupPrivateChatEditModal();
    setupGossipInput();
    setupRedPacketSystem();
}

function setupRedPacketSystem() {
    const sendRedPacketForm = document.getElementById('send-red-packet-form');
    const sendRedPacketModal = document.getElementById('send-red-packet-modal');
    const cancelRedPacketBtn = document.getElementById('cancel-red-packet-btn');

    if (cancelRedPacketBtn) {
        cancelRedPacketBtn.addEventListener('click', () => {
            sendRedPacketModal.classList.remove('visible');
        });
    }

    if (sendRedPacketForm) {
        sendRedPacketForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const amountInput = parseFloat(document.getElementById('red-packet-amount-input').value);
            let count = parseInt(document.getElementById('red-packet-count-input').value, 10);
            const remark = document.getElementById('red-packet-remark-input').value.trim() || '恭喜发财，大吉大利';
            
            if (!isFinite(amountInput) || amountInput <= 0) return showToast('请输入有效的金额');
            if (isNaN(count) || count <= 0) return showToast('请输入有效的个数');
            const totalCents = Math.round(amountInput * 100);
            if (count > totalCents) return showToast('红包个数不能超过' + totalCents + '个');
            if (count > 100) return showToast('红包个数最多 100 个');
            const amount = totalCents / 100;

            const group = db.groups.find(g => g.id === currentChatId);
            if (!group) return;

            const doSend = async () => {
                if (window.Wallet) {
                    // 支付弹层里选了哪张卡就扣哪张卡（没选就是主卡）
                    if (!Wallet.canAfford(amount)) {
                        return showToast(`钱包余额不足，还差 ¥${Math.max(0, amount - Wallet.payBalance()).toFixed(2)}`);
                    }
                    const paid = Wallet.spend(amount, {
                        type: 'redpacket_out',
                        title: '群聊红包',
                        subtitle: `${count} 个 · ${remark}`
                    });
                    if (!paid) return showToast('钱包余额不足');
                }

                // 生成金额池
                const pool = distributeRedPacket(amount, count);

                const messageContent = `[${group.me.nickname}发出了一个拼手气红包：${amount}元；个数：${count}个；留言：${remark}]`;
                const message = {
                    id: `msg_${Date.now()}`,
                    role: 'user',
                    type: 'red-packet',
                    content: messageContent,
                    totalAmount: amount,
                    count: count,
                    remark: remark,
                    pool: pool, // 剩余的金额池
                    distributions: {}, // 已分配的记录 { memberId: amount }
                    isRevealed: false,
                    timestamp: Date.now(),
                    senderId: 'user_me'
                };

                group.history.push(message);
                if (typeof addMessageBubble === 'function') {
                    addMessageBubble(message, group.id, 'group');
                }
                
                await saveData();
                sendRedPacketModal.classList.remove('visible');
                showToast('红包已发出');
            };

            // 群红包也弹支付密码（带钱包，点卡选付款卡）
            if (window.Wallet && typeof showPayPassword === 'function') {
                const canPayAny = typeof Wallet.canAffordAny === 'function' ? Wallet.canAffordAny(amount) : Wallet.canAfford(amount);
                if (!canPayAny) {
                    return showToast(`钱包余额不足，还差 ¥${(amount - Wallet.balance()).toFixed(2)}`);
                }
                showPayPassword({ amount, title: '群聊红包', subtitle: '', onSuccess: doSend });
            } else {
                doSend();
            }
        });
    }
}

/**
 * 红包分配算法 (二倍均值法)
 * @param {number} total 总金额
 * @param {number} count 人数
 * @returns {number[]} 分配金额数组
 */
function distributeRedPacket(total, count) {
    const totalCents = Math.round(Math.max(0, Number(total) || 0) * 100);
    const safeCount = Math.max(1, Math.min(parseInt(count, 10) || 1, Math.max(1, totalCents)));
    let remainCents = totalCents;
    let remainCount = safeCount;
    const result = [];
    for (let i = 0; i < safeCount - 1; i++) {
        const maxByRule = Math.floor(remainCents / remainCount * 2);
        const maxByRemain = remainCents - (remainCount - 1);
        const maxCents = Math.max(1, Math.min(maxByRule, maxByRemain));
        let cents = Math.floor(Math.random() * maxCents) + 1;
        cents = Math.min(Math.max(cents, 1), maxByRemain);
        result.push(cents / 100);
        remainCents -= cents;
        remainCount--;
    }
    result.push(Math.max(remainCents, 1) / 100);
    return result;
}

// --- Gossip Mode UI Logic ---
let activePrivateSessionId = null; // Now stores "NameA_NameB"

// 迁移旧的 privateSessions 数据到 history
window.migratePrivateSessionsToHistory = function(group) {
    if (!group.privateSessions) return;
    
    let hasChanges = false;
    Object.values(group.privateSessions).forEach(session => {
        if (session.history && session.history.length > 0) {
            session.history.forEach(msg => {
                // 检查是否已存在（通过 id）
                const exists = group.history.some(hMsg => hMsg.id === msg.id);
                if (!exists) {
                    // 转换格式
                    let newMsg = { ...msg };
                    if (msg.isEndCommand) {
                        // 已经是 [Private-End: ...] 格式，保持原样
                    } else {
                        // 需要包装成 [Private: ...]
                        const receiver = session.memberNames.find(n => n !== msg.sender);
                        if (receiver) {
                            newMsg.content = `[Private: ${msg.sender} -> ${receiver}: ${msg.content}]`;
                            newMsg.parts = [{type: 'text', text: newMsg.content}];
                        }
                    }
                    // 确保 role 正确
                    if (!newMsg.role) newMsg.role = 'assistant'; 
                    
                    group.history.push(newMsg);
                    hasChanges = true;
                }
            });
        }
    });
    
    if (hasChanges) {
        group.history.sort((a, b) => a.timestamp - b.timestamp);
    }
    
    // 迁移完成后删除旧字段
    delete group.privateSessions;
    // 注意：调用此函数后，调用者应负责执行 saveData()
};

function setupGossipUI() {
    const titleEl = document.getElementById('chat-room-title');
    const overlay = document.getElementById('private-chat-overlay');
    const closeBtn = document.getElementById('private-window-close');
    const maxBtn = document.getElementById('private-window-maximize');
    const minBtn = document.getElementById('private-window-minimize');
    const browserWindow = document.querySelector('.browser-window');

    if (titleEl) {
        titleEl.addEventListener('dblclick', () => {
            if (currentChatType !== 'group') return;
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group || !group.allowGossip) return;
            
            overlay.classList.toggle('visible');
            if (overlay.classList.contains('visible')) {
                clearGroupGossipUnread(group);
                syncGossipUnreadBadge(group);
                renderPrivateChatMonitor();
            }
        });
    }

    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            overlay.classList.remove('visible');
        });
    }

    if (maxBtn) {
        maxBtn.addEventListener('click', () => {
            browserWindow.classList.toggle('fullscreen');
        });
    }
    
    if (minBtn) {
        minBtn.addEventListener('click', () => {
            overlay.classList.remove('visible');
        });
    }

    // Tab switching delegation
    const tabsContainer = document.getElementById('private-chat-tabs');
    if (tabsContainer) {
        tabsContainer.addEventListener('click', (e) => {
            const tab = e.target.closest('.tab-open');
            const closeIcon = e.target.closest('.close-tab');
            
            if (closeIcon && tab) {
                e.stopPropagation();
                const sessionId = tab.dataset.id;
                closePrivateSession(sessionId);
            } else if (tab) {
                activePrivateSessionId = tab.dataset.id;
                const group = db.groups.find(g => g.id === currentChatId);
                clearGroupGossipSessionUnread(group, activePrivateSessionId);
                syncGossipUnreadBadge(group);
                renderPrivateChatMonitor();
            }
        });
    }

    const contentContainer = document.getElementById('private-chat-content');
    if (contentContainer && !contentContainer.__gossipEditBound) {
        contentContainer.__gossipEditBound = true;
        contentContainer.addEventListener('dblclick', (e) => {
            const item = e.target.closest('.private-msg[data-msg-id]');
            if (!item) return;
            if (typeof window.openPrivateMsgEdit === 'function') {
                window.openPrivateMsgEdit(item.dataset.msgId);
            }
        });
    }
}

let gossipConfirmHandler = null;
function ensureGossipConfirmModal() {
    if (document.getElementById('gossip-confirm-modal')) return;
    document.body.insertAdjacentHTML('beforeend', `
    <div id="gossip-confirm-modal" class="modal-overlay">
        <div class="modal-window">
            <h3 id="gossip-confirm-title"></h3>
            <div class="gossip-confirm-actions">
                <button type="button" class="btn btn-neutral btn-small" id="gossip-confirm-cancel">取消</button>
                <button type="button" class="btn btn-danger btn-small" id="gossip-confirm-ok">确定</button>
            </div>
        </div>
    </div>`);
    const modal = document.getElementById('gossip-confirm-modal');
    const cancel = document.getElementById('gossip-confirm-cancel');
    const ok = document.getElementById('gossip-confirm-ok');
    const close = () => {
        modal.classList.remove('visible');
        gossipConfirmHandler = null;
    };
    cancel.addEventListener('click', close);
    ok.addEventListener('click', () => {
        const fn = gossipConfirmHandler;
        close();
        if (typeof fn === 'function') fn();
    });
    modal.addEventListener('click', (e) => {
        if (e.target === modal) close();
    });
}

function openGossipConfirm(title, okText, onConfirm) {
    ensureGossipConfirmModal();
    const modal = document.getElementById('gossip-confirm-modal');
    document.getElementById('gossip-confirm-title').textContent = title || '';
    document.getElementById('gossip-confirm-ok').textContent = okText || '确定';
    gossipConfirmHandler = onConfirm || null;
    modal.classList.add('visible');
}

function renderPrivateChatMonitor() {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;

    // 动态解析私聊会话
    const sessions = {}; // key: "NameA_NameB" (sorted)
    
    const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
    const privateEndRegex = /^\[Private-End: (.*?) -> (.*?)\]$/;

    group.history.forEach(msg => {
        let sender, receiver, content, isEnd = false;
        
        const match = msg.content.match(privateRegex);
        const endMatch = msg.content.match(privateEndRegex);
        
        if (match) {
            sender = match[1];
            receiver = match[2];
            content = match[3];
        } else if (endMatch) {
            sender = endMatch[1];
            receiver = endMatch[2];
            isEnd = true;
        } else {
            return;
        }
        
        const members = [sender, receiver].sort();
        const key = gossipSessionKey(members);
        
        if (!sessions[key]) {
            sessions[key] = {
                id: key,
                memberNames: members,
                history: [],
                status: 'active',
                lastTime: 0
            };
        }
        
        sessions[key].history.push({
            ...msg,
            displayContent: content, // 提取纯内容用于显示
            isEnd: isEnd
        });
        sessions[key].lastTime = msg.timestamp;
        
        if (isEnd) {
            sessions[key].status = 'ended';
        } else {
            sessions[key].status = 'active'; // 如果有新消息，重新激活
        }
    });

    const sessionList = Object.values(sessions).sort((a, b) => b.lastTime - a.lastTime);

    const tabsContainer = document.getElementById('private-chat-tabs');
    const contentContainer = document.getElementById('private-chat-content');
    const addressBar = document.getElementById('private-chat-title');
    const inputArea = document.getElementById('private-chat-input-area');

    // Auto-select first if none selected or selected is closed
    if (!activePrivateSessionId && sessionList.length > 0) {
        activePrivateSessionId = sessionList[0].id;
    } else if (activePrivateSessionId && !sessions[activePrivateSessionId]) {
        activePrivateSessionId = sessionList.length > 0 ? sessionList[0].id : null;
    }

    // Render Tabs
    tabsContainer.innerHTML = sessionList.map(s => {
        const isEnded = s.status === 'ended';
        const safeId = escapeGossipHtml(s.id);
        const safeNames = escapeGossipHtml(s.memberNames.join(' & '));
        return `
        <div class="tab-open ${s.id === activePrivateSessionId ? 'active' : ''}" data-id="${safeId}" style="${isEnded ? 'opacity: 0.7;' : ''}">
            <div class="rounded-l"><div class="mask-round"></div></div>
            <span>${isEnded ? '🔒 ' : ''}${safeNames}</span>
            <div class="close-tab">✕</div>
            <div class="rounded-r"><div class="mask-round"></div></div>
        </div>
    `;
    }).join('');

    // Render Content
    if (activePrivateSessionId && sessions[activePrivateSessionId]) {
        const session = sessions[activePrivateSessionId];
        addressBar.textContent = `Private Chat: ${session.memberNames.join(' & ')} ${session.status === 'ended' ? '(已结束)' : ''}`;
        
        // 检查是否包含“我”
        const myName = group.me.nickname;
        const isMyChat = session.memberNames.includes(myName);
        
        if (isMyChat && session.status !== 'ended') {
            if (inputArea) inputArea.classList.add('visible');
        } else {
            if (inputArea) inputArea.classList.remove('visible');
        }

        contentContainer.innerHTML = session.history.map((msg, index) => {
            if (msg.isEnd) {
                return `<div class="private-msg system"><div class="private-msg-bubble system">-- 会话结束 --</div></div>`;
            }

            // 解析发送者
            const privateMatch = msg.content.match(privateRegex);
            const sender = privateMatch ? privateMatch[1] : 'Unknown';
            
            // 如果是“我”发送的，显示在右侧；否则显示在左侧
            // 注意：对于 AI 之间的私聊，仍然保持原来的左右分布逻辑（基于 memberNames[0]）
            let alignClass = 'left';
            if (sender === myName) {
                alignClass = 'right';
            } else if (!isMyChat) {
                // AI 之间的私聊，第一个成员在左，第二个在右
                alignClass = (sender === session.memberNames[0]) ? 'left' : 'right';
            } else {
                // 与我私聊的 AI，显示在左侧
                alignClass = 'left';
            }
            
            const safeSender = escapeGossipHtml(sender);
            const safeContent = escapeGossipHtml(msg.displayContent);
            return `
                <div class="private-msg ${alignClass}" data-msg-id="${escapeGossipHtml(msg.id)}">
                    <div class="private-msg-sender">${safeSender}</div>
                    <div class="private-msg-bubble">${safeContent}</div>
                </div>
            `;
        }).join('');
        
        // Scroll to bottom
        contentContainer.scrollTop = contentContainer.scrollHeight;
    } else {
        addressBar.textContent = 'Private Chat Monitor';
        contentContainer.innerHTML = '<div class="empty-state">暂无活跃的私聊会话</div>';
        if (inputArea) inputArea.classList.remove('visible');
    }
}

function closePrivateSession(sessionId) {
    const members = parseGossipSessionKey(sessionId);
    if (!members) return;

    openGossipConfirm('结束私聊', '结束', () => {
        const group = db.groups.find(g => g.id === currentChatId);
        if (!group) return;

        const [sender, receiver] = members;
        const endContent = `[Private-End: ${sender} -> ${receiver}]`;
        const endMsg = {
            id: `msg_${Date.now()}`,
            role: 'assistant',
            content: endContent,
            parts: [{type: 'text', text: endContent}],
            timestamp: Date.now()
        };

        group.history.push(endMsg);
        saveData();
        renderPrivateChatMonitor();
    });
}

function setupGossipInput() {
    const input = document.getElementById('private-chat-input');
    if (!input) return;

    input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            const content = input.value.trim();
            if (content) {
                sendGossipMessage(content);
                input.value = '';
            }
        }
    });
}

function triggerGossipAutoReply(group) {
    if (!group || typeof getAiReply !== 'function') return;
    if (typeof isGenerating !== 'undefined' && isGenerating) return;
    setTimeout(() => {
        if (typeof isGenerating !== 'undefined' && isGenerating) return;
        if (!db.groups.find(g => g.id === group.id)) return;
        try {
            const ret = getAiReply(group.id, 'group');
            if (ret && typeof ret.catch === 'function') {
                ret.catch(e => console.warn('[gossip] auto reply failed', e));
            }
        } catch (e) {
            console.warn('[gossip] auto reply failed', e);
        }
    }, 30);
}

function sendGossipMessage(content) {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group || !activePrivateSessionId) return;

    const sessionMembers = parseGossipSessionKey(activePrivateSessionId);
    if (!sessionMembers) return;
    const myName = group.me.nickname;
    
    // 确定接收者
    const targetName = sessionMembers.find(n => n !== myName);
    if (!targetName) return; // 异常情况

    const fullContent = `[Private: ${myName} -> ${targetName}: ${content}]`;
    
    const message = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user', // 标记为用户发送
        senderId: 'user_me',
        content: fullContent,
        parts: [{type: 'text', text: fullContent}],
        timestamp: Date.now()
    };

    group.history.push(message);
    saveData();
    renderPrivateChatMonitor();
    triggerGossipAutoReply(group);
}

// --- Private Chat Editing Logic ---
let editingPrivateMsgId = null;

function setupPrivateChatEditModal() {
    if (document.getElementById('private-msg-edit-modal')) return;

    const modalHTML = `
    <div id="private-msg-edit-modal" class="modal-overlay">
        <div class="modal-window">
            <h3>编辑私聊消息</h3>
            <form id="private-msg-edit-form">
                <div class="form-group">
                    <textarea id="private-msg-edit-textarea" rows="6" style="width:100%; resize:vertical; padding:10px; border-radius:8px; border:1px solid #ddd;"></textarea>
                </div>
                <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:15px;">
                    <button type="button" class="btn btn-neutral btn-small" id="private-msg-cancel-btn">取消</button>
                    <button type="button" class="btn btn-danger btn-small" id="private-msg-delete-btn">删除</button>
                    <button type="submit" class="btn btn-primary btn-small">保存</button>
                </div>
            </form>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', modalHTML);

    document.getElementById('private-msg-edit-form').addEventListener('submit', (e) => {
        e.preventDefault();
        savePrivateMsgEdit();
    });

    document.getElementById('private-msg-cancel-btn').addEventListener('click', () => {
        document.getElementById('private-msg-edit-modal').classList.remove('visible');
        editingPrivateMsgId = null;
    });

    document.getElementById('private-msg-delete-btn').addEventListener('click', () => {
        openGossipConfirm('删除私聊消息', '删除', () => {
            deletePrivateMsg();
        });
    });
}

window.openPrivateMsgEdit = function(msgId) {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    
    const msg = group.history.find(m => m.id === msgId);
    if (!msg) return;

    editingPrivateMsgId = msgId;

    // 提取纯内容用于编辑
    const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
    const match = msg.content.match(privateRegex);
    const displayContent = match ? match[3] : msg.content;

    document.getElementById('private-msg-edit-textarea').value = displayContent;
    document.getElementById('private-msg-edit-modal').classList.add('visible');
    document.getElementById('private-msg-edit-textarea').focus();
};

window.savePrivateMsgEdit = function() {
    if (!editingPrivateMsgId) return;
    
    const newContent = document.getElementById('private-msg-edit-textarea').value;
    const group = db.groups.find(g => g.id === currentChatId);
    
    if (group) {
        const msg = group.history.find(m => m.id === editingPrivateMsgId);
        if (msg) {
            // 重新包装
            const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
            const match = msg.content.match(privateRegex);
            if (match) {
                const sender = match[1];
                const receiver = match[2];
                msg.content = `[Private: ${sender} -> ${receiver}: ${newContent}]`;
                msg.parts = [{type: 'text', text: msg.content}];
                
                saveData();
                renderPrivateChatMonitor();
                document.getElementById('private-msg-edit-modal').classList.remove('visible');
                showToast('私聊消息已更新');
            }
        }
    }
    
    editingPrivateMsgId = null;
};

window.deletePrivateMsg = function() {
    if (!editingPrivateMsgId) return;
    
    const group = db.groups.find(g => g.id === currentChatId);
    
    if (group) {
        if (typeof purgeDeletedMessages === 'function') purgeDeletedMessages(group, new Set([editingPrivateMsgId]));
        else group.history = group.history.filter(m => m.id !== editingPrivateMsgId);
        saveData();
        renderPrivateChatMonitor();
        document.getElementById('private-msg-edit-modal').classList.remove('visible');
        showToast('私聊消息已删除');
    }
    
    editingPrivateMsgId = null;
};

// 处理来自 AI 的私聊消息
function handleGossipMessage(group, content) {
    const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
    const privateEndRegex = /^\[Private-End: (.*?) -> (.*?)\]$/;

    const privateMatch = content.match(privateRegex);
    const endMatch = content.match(privateEndRegex);

    if (privateMatch) {
        const sender = privateMatch[1];
        const receiver = privateMatch[2];
        const members = [sender, receiver].sort();
        const sessionId = gossipSessionKey(members);
        
        const overlay = document.getElementById('private-chat-overlay');
        const isOverlayVisible = overlay.classList.contains('visible');

        // 如果窗口未打开，或者打开了但不是当前会话 -> 增加未读
        if (!isOverlayVisible || activePrivateSessionId !== sessionId) {
            const unread = writeGroupGossipUnread(group);
            unread[sessionId] = (unread[sessionId] || 0) + 1;
            gossipUnreadMap = unread;
            syncGossipUnreadBadge(group);
            try { saveData(); } catch (e) { /* ignore */ }
        }

        // UI Update if monitor is open
        if (isOverlayVisible) {
            renderPrivateChatMonitor();
        }
        return false; // 不拦截，让它进入 history
    }
    
    if (endMatch) {
        if (document.getElementById('private-chat-overlay').classList.contains('visible')) {
            renderPrivateChatMonitor();
        }
        return false; // 不拦截
    }

    return false;
}

function renderMemberSelectionList() {
    const memberSelectionList = document.getElementById('member-selection-list');
    if (!memberSelectionList) return;
    memberSelectionList.innerHTML = '';
    if (db.characters.length === 0) {
        memberSelectionList.innerHTML = '<li style="color:#aaa; text-align:center; padding: 10px 0;">没有可选择的人设。</li>';
        return;
    }
    db.characters.forEach(char => {
        const li = document.createElement('li');
        li.className = 'member-selection-item';
        // div 状态块替代 input[type=checkbox]：新版 Chrome/WebView 会强制原生渲染 checkbox，
        // appearance:none / display:none 都拦不住，div + 类名切换在所有内核表现一致。
        li.innerHTML = `<div class="chkbox" data-id="${char.id}" role="checkbox" aria-checked="false" tabindex="0"></div><img src="${char.avatar}" alt="${char.remarkName}"><label>${char.remarkName}</label>`;
        memberSelectionList.appendChild(li);
    });
    // 事件委托绑在容器上（setup 时绑一次，innerHTML 重建不影响）
    if (!memberSelectionList.__chkboxBound) {
        memberSelectionList.__chkboxBound = true;
        memberSelectionList.addEventListener('click', (e) => {
            const item = e.target.closest('.member-selection-item');
            if (!item) return;
            const box = item.querySelector('.chkbox');
            if (!box) return;
            box.classList.toggle('on');
            box.setAttribute('aria-checked', box.classList.contains('on') ? 'true' : 'false');
        });
    }
}

function loadGroupSettingsToSidebar() {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    clearGroupSettingsDirty();
    pendingGroupChatBg = group.chatBg || '';
    pendingGroupBubbleReset = false;
    const themeSelect = document.getElementById('setting-group-theme-color');
    if (themeSelect.options.length === 0) {
        Object.keys(colorThemes).forEach(key => {
            const option = document.createElement('option');
            option.value = key;
            option.textContent = colorThemes[key].name;
            themeSelect.appendChild(option);
        });
    }
    document.getElementById('setting-group-avatar-preview').src = group.avatar;
    document.getElementById('setting-group-name').value = group.name;
    document.getElementById('setting-group-my-avatar-preview').src = group.me.avatar;
    document.getElementById('setting-group-my-nickname').value = group.me.nickname;
    document.getElementById('setting-group-my-persona').value = group.me.persona;
    themeSelect.value = group.theme || 'white_pink';
    document.getElementById('setting-group-max-memory').value = group.maxMemory;
    
    // --- 关联世界书 ---
    if (typeof renderBoundWorldBooks === 'function') {
        renderBoundWorldBooks('group', group.worldBookIds || []);
    }

    document.getElementById('setting-group-title-layout').value = group.titleLayout || 'left';
    document.getElementById('setting-group-show-timestamp').checked = group.showTimestamp || false;
    document.getElementById('setting-group-timestamp-style').value = group.timestampStyle || 'bubble';
    document.getElementById('setting-group-allow-gossip').checked = group.allowGossip || false;

    // 群语音选项
    const groupAutoVoiceEl = document.getElementById('setting-group-auto-voice');
    const groupUserVoiceEl = document.getElementById('setting-group-user-voice-enabled');
    if (groupAutoVoiceEl) groupAutoVoiceEl.checked = !!group.groupAutoVoice;
    if (groupUserVoiceEl) groupUserVoiceEl.checked = group.groupUserVoiceEnabled !== false;

    // 专属模型
    const groupExclusiveApiSwitch = document.getElementById('setting-group-exclusive-api-enabled');
    const groupExclusiveApiContainer = document.getElementById('setting-group-exclusive-api-container');
    const groupExclusiveApiPresetSelect = document.getElementById('setting-group-exclusive-api-preset-select');
    
    if (groupExclusiveApiSwitch && groupExclusiveApiContainer && groupExclusiveApiPresetSelect) {
        groupExclusiveApiSwitch.checked = group.exclusiveApiEnabled || false;
        groupExclusiveApiContainer.style.display = group.exclusiveApiEnabled ? 'flex' : 'none';
        
        // 填充预设列表
        groupExclusiveApiPresetSelect.innerHTML = '<option value="">请选择预设</option>';
        const presets = db.apiPresets || [];
        presets.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.name;
            opt.textContent = p.name;
            groupExclusiveApiPresetSelect.appendChild(opt);
        });
        
        groupExclusiveApiPresetSelect.value = group.exclusiveApiPreset || '';
        setExclusiveModelRowVisible('group', Boolean(group.exclusiveApiEnabled));
        renderExclusiveModelSelect('group', group.exclusiveModel || '');
    }

    const bilingualModeCheckbox = document.getElementById('setting-group-bilingual-mode');
    const bilingualStyleSelect = document.getElementById('setting-group-bilingual-style');
    const bilingualStyleContainer = document.getElementById('setting-group-bilingual-style-container');
    
    if (bilingualModeCheckbox && bilingualStyleSelect) {
        bilingualModeCheckbox.checked = group.bilingualModeEnabled || false;
        bilingualStyleSelect.value = group.bilingualBubbleStyle || 'under';
        
        if (bilingualStyleContainer) {
            bilingualStyleContainer.style.display = group.bilingualModeEnabled ? 'flex' : 'none';
        }
        
        // 移除旧的监听器以防重复绑定 (虽然 loadGroupSettingsToSidebar 通常每次打开都会调用，但最好保持干净)
        const newCheckbox = bilingualModeCheckbox.cloneNode(true);
        bilingualModeCheckbox.parentNode.replaceChild(newCheckbox, bilingualModeCheckbox);
        
        newCheckbox.addEventListener('change', (e) => {
            if (bilingualStyleContainer) {
                bilingualStyleContainer.style.display = e.target.checked ? 'flex' : 'none';
            }
            markGroupSettingsDirty();
        });
    }

    const avatarRadius = group.avatarRadius !== undefined ? group.avatarRadius : 50;
    document.getElementById('setting-group-avatar-radius').value = avatarRadius;
    document.getElementById('setting-group-avatar-radius-value').textContent = `${avatarRadius}%`;
    
    const radiusSlider = document.getElementById('setting-group-avatar-radius');
    const radiusValue = document.getElementById('setting-group-avatar-radius-value');
    radiusSlider.oninput = () => {
        radiusValue.textContent = `${radiusSlider.value}%`;
        markGroupSettingsDirty();
    };

    // --- 群公告设置 ---
    const showNoticeCheckbox = document.getElementById('setting-group-show-notice');
    const noticeTextarea = document.getElementById('setting-group-notice');
    if (showNoticeCheckbox && noticeTextarea) {
        showNoticeCheckbox.checked = group.showNotice || false;
        noticeTextarea.value = group.notice || '';
        noticeTextarea.disabled = !group.showNotice;
    }

    renderGroupMembersInSettings(group);

    // --- 渲染群聊表情包分组 ---
    const stickerGroupsContainer = document.getElementById('setting-group-sticker-groups-container');
    if (stickerGroupsContainer) {
        stickerGroupsContainer.innerHTML = '';
        const allGroups = [...new Set(db.myStickers.map(s => s.group || '未分类'))].filter(g => g);
        const groupStickerGroups = (group.stickerGroups || '').split(/[,，]/).map(s => s.trim());

        if (allGroups.length === 0) {
            stickerGroupsContainer.innerHTML = '<span style="color:#999; font-size:calc(12px * var(--app-font-scale, 1));">暂无表情包分组</span>';
        } else {
            allGroups.forEach(g => {
                const tag = document.createElement('div');
                tag.className = 'sticker-group-tag';
                if (groupStickerGroups.includes(g)) {
                    tag.classList.add('selected');
                }
                tag.textContent = g;
                tag.dataset.group = g;
                
                tag.addEventListener('click', () => {
                    tag.classList.toggle('selected');
                    markGroupSettingsDirty();
                });
                
                stickerGroupsContainer.appendChild(tag);
            });
        }
    }

    const useGroupCustomCssCheckbox = document.getElementById('setting-group-use-custom-css'),
        groupCustomCssTextarea = document.getElementById('setting-group-custom-bubble-css'),
        groupPreviewBox = document.getElementById('group-bubble-css-preview');
    useGroupCustomCssCheckbox.checked = group.useCustomBubbleCss || false;
    groupCustomCssTextarea.value = group.customBubbleCss || '';
    groupCustomCssTextarea.disabled = !useGroupCustomCssCheckbox.checked;

    // 初始化群聊 CSS 搜索替换工具栏
    if (typeof initTextareaSearchReplace === 'function') {
        initTextareaSearchReplace('group-css-toolbar', 'setting-group-custom-bubble-css');
    }

    const theme = colorThemes[group.theme || 'white_pink'];
    // 回显「自动切换日夜主题」开关与固定日/夜（默认自动、日间）
    if (typeof syncBubbleDnUI === 'function') syncBubbleDnUI('group', group.bubbleDayNightAuto !== false, group.bubbleDayNightFixed || 'day', false);
    updateBubbleCssPreview(groupPreviewBox, group.customBubbleCss, !group.useCustomBubbleCss, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('group') : null));
    populateBubblePresetSelect('group-bubble-preset-select');
    if (typeof setupABubbleStyleUI === 'function') setupABubbleStyleUI('group');
    if (typeof setupBubbleLibraryUI === 'function') setupBubbleLibraryUI('group');
    if (typeof renderGroupMemberBubbleList === 'function') renderGroupMemberBubbleList();
    if (typeof renderGroupMemberAvatarFrameList === 'function') renderGroupMemberAvatarFrameList();

    // 触发群设置引导 (连续引导)
    if (window.GuideSystem) {
        window.GuideSystem.check('guide_group_notice', () => {
            // 当群公告引导结束后，触发私聊引导
            window.GuideSystem.check('guide_group_gossip');
        });
    }
}

/* 成员专属气泡列表：每个成员一行，点行打开气泡库选择 */
function renderGroupMemberBubbleList() {
    const box = document.getElementById('group-member-bubble-list');
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!box || !group) return;
    const map = group.memberBubbleThemes || {};
    const countEl = document.getElementById('group-member-bubble-count');
    if (countEl) {
        const n = group.members.filter(m => map[m.id]).length;
        countEl.textContent = n ? `${n} 人已设置` : '0 人已设置';
    }
    box.innerHTML = '';
    group.members.forEach(member => {
        const theme = (typeof getBubbleTheme === 'function') ? getBubbleTheme(map[member.id]) : null;
        const row = document.createElement('div');
        row.className = 'kkt-item';
        row.style.cssText = 'cursor:pointer;border-top:1px dashed rgba(0,0,0,0.06);padding-top:10px;';
        row.innerHTML = `
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                <img src="${member.avatar}" style="width:26px;height:26px;border-radius:50%;object-fit:cover;" alt="">
                <span style="font-size:calc(13px * var(--app-font-scale, 1));color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${member.groupNickname}</span>
            </div>
            <div style="display:flex;align-items:center;gap:4px;flex:none;">
                <span style="font-size:calc(12px * var(--app-font-scale, 1));color:${theme ? 'var(--primary-color)' : '#999'};">${theme ? theme.name : '默认气泡'}</span>
                <span class="kkt-arrow">›</span>
            </div>`;
        row.addEventListener('click', () => {
            if (typeof openBubbleLibraryOverlay !== 'function') return;
            openBubbleLibraryOverlay({
                current: map[member.id] || '',
                title: `${member.groupNickname} 的气泡`,
                onPick: (id) => {
                    const g2 = (db.groups || []).find(g => g.id === currentChatId);
                    if (!g2) return;
                    if (!g2.memberBubbleThemes || typeof g2.memberBubbleThemes !== 'object') g2.memberBubbleThemes = {};
                    if (id) g2.memberBubbleThemes[member.id] = id; else delete g2.memberBubbleThemes[member.id];
                    if (typeof saveData === 'function') saveData();
                    if (typeof applyGroupMemberBubbleStyles === 'function') applyGroupMemberBubbleStyles(currentChatId);
                    renderGroupMemberBubbleList();
                    const t = (typeof getBubbleTheme === 'function') ? getBubbleTheme(id) : null;
                    if (typeof showToast === 'function') showToast(t ? `${member.groupNickname}：${t.name}` : `${member.groupNickname}：已恢复默认气泡`);
                }
            });
        });
        box.appendChild(row);
    });
}

/* ===== 成员专属头像框：默认折叠，展开后每个成员一行，点行打开选择器 ===== */

/* 正方形居中裁剪（PNG 保留透明），与私聊头像框上传同一处理 */
function mafCropSquare(dataUrl, maxSide) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const size = Math.min(img.width, img.height, maxSide);
            const canvas = document.createElement('canvas');
            canvas.width = size; canvas.height = size;
            canvas.getContext('2d').drawImage(
                img,
                (img.width - size) / 2, (img.height - size) / 2, size, size,
                0, 0, size, size
            );
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = dataUrl;
    });
}

/* 展开/折叠成员专属气泡（document 委托，防 iOS 绑定失效家族病） */
(function bindMemberBubbleToggle() {
    document.addEventListener('click', (e) => {
        const t = e.target.closest('#group-member-bubble-toggle');
        if (!t) return;
        const panel = document.getElementById('group-member-bubble-panel');
        if (!panel) return;
        const isOpen = panel.style.display !== 'none';
        panel.style.display = isOpen ? 'none' : 'block';
        const chev = t.querySelector('.mb-chevron');
        if (chev) chev.style.transform = isOpen ? '' : 'rotate(180deg)';
        if (!isOpen && typeof renderGroupMemberBubbleList === 'function') renderGroupMemberBubbleList();
        if (typeof triggerHapticFeedback === 'function') { try { triggerHapticFeedback('light'); } catch (err) { /* ignore */ } }
    });
})();

/* 展开/折叠成员专属头像框（document 委托，防 iOS 绑定失效家族病） */
(function bindMemberAvatarFrameToggle() {
    document.addEventListener('click', (e) => {
        const t = e.target.closest('#group-member-avatar-frame-toggle');
        if (!t) return;
        const panel = document.getElementById('group-member-avatar-frame-panel');
        if (!panel) return;
        const isOpen = panel.style.display !== 'none';
        panel.style.display = isOpen ? 'none' : 'block';
        const chev = t.querySelector('.maf-chevron');
        if (chev) chev.style.transform = isOpen ? '' : 'rotate(180deg)';
        if (!isOpen && typeof renderGroupMemberAvatarFrameList === 'function') renderGroupMemberAvatarFrameList();
        if (typeof triggerHapticFeedback === 'function') { try { triggerHapticFeedback('light'); } catch (err) { /* ignore */ } }
    });
})();

/* 成员专属头像框列表 */
function renderGroupMemberAvatarFrameList() {
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!group) return;
    const countEl = document.getElementById('group-member-avatar-frame-count');
    if (countEl) {
        const map = group.memberAvatarFrames || {};
        const n = group.members.filter(m => map[m.id] && (map[m.id].src || map[m.id].mediaId)).length;
        countEl.textContent = n ? `${n} 人已设置` : '0 人已设置';
    }
    const box = document.getElementById('group-member-avatar-frame-list');
    if (!box) return;
    const map = group.memberAvatarFrames || {};
    box.innerHTML = '';
    group.members.forEach(member => {
        const frame = map[member.id] || null;
        const row = document.createElement('div');
        row.className = 'kkt-item';
        row.style.cssText = 'cursor:pointer;border-top:1px dashed rgba(0,0,0,0.06);padding-top:10px;';

        const left = document.createElement('div');
        left.style.cssText = 'display:flex;align-items:center;gap:8px;min-width:0;';
        const avWrap = document.createElement('span');
        avWrap.className = 'avatar-frame-wrap';
        avWrap.style.cssText = 'width:26px;height:26px;flex:none;';
        if (frame && (frame.src || frame.mediaId)) {
            avWrap.style.setProperty('--frame-dx', (frame.dx || 0) + 'px');
            avWrap.style.setProperty('--frame-dy', (frame.dy || 0) + 'px');
            avWrap.style.setProperty('--frame-scale', (frame.scale || 100) / 100);
            if (frame.src) {
                avWrap.style.setProperty('--frame-img', `url("${frame.src}")`);
            } else if (frame.mediaId && window.FrameMediaStore) {
                FrameMediaStore.getUrl(frame.mediaId)
                    .then(u => { avWrap.style.setProperty('--frame-img', `url("${u}")`); })
                    .catch(() => { /* 素材缺失就不画框 */ });
            }
        }
        const av = document.createElement('img');
        av.src = member.avatar || '';
        av.style.cssText = 'width:26px;height:26px;border-radius:50%;object-fit:cover;display:block;';
        avWrap.appendChild(av);
        left.appendChild(avWrap);
        const nm = document.createElement('span');
        nm.style.cssText = 'font-size:calc(13px * var(--app-font-scale, 1));color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        nm.textContent = member.groupNickname;
        left.appendChild(nm);

        const right = document.createElement('div');
        right.style.cssText = 'display:flex;align-items:center;gap:4px;flex:none;';
        const st = document.createElement('span');
        const hasFrame = frame && (frame.src || frame.mediaId);
        st.style.cssText = `font-size:calc(12px * var(--app-font-scale, 1));color:${hasFrame ? 'var(--primary-color)' : '#999'};`;
        st.textContent = hasFrame ? '已设置' : '默认';
        right.appendChild(st);
        const ar = document.createElement('span');
        ar.className = 'kkt-arrow';
        right.appendChild(ar);

        row.appendChild(left);
        row.appendChild(right);
        row.addEventListener('click', () => openMemberAvatarFramePicker(member));
        box.appendChild(row);
    });
}

/* 成员头像框选择器：头像框库（与私聊共用）+ 本地上传 + 滑块微调 + 清除 */
function openMemberAvatarFramePicker(member) {
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!group) return;
    const old = document.getElementById('member-af-picker-overlay');
    if (old) old.remove();

    const cur = (group.memberAvatarFrames || {})[member.id] || null;
    const pending = cur
        ? { src: cur.src || null, mediaId: cur.mediaId || null, libId: null, dx: cur.dx || 0, dy: cur.dy || 0, scale: cur.scale || 100, hole: cur.hole || 0 }
        : { src: null, mediaId: null, libId: null, dx: 0, dy: 0, scale: 100, hole: 0 };

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay visible';
    overlay.id = 'member-af-picker-overlay';
    overlay.innerHTML = `
        <div class="modal-window" style="width: 320px; max-height: 86%; overflow-y: auto; padding: 16px; border-radius: 20px;">
            <div class="afm-title">${member.groupNickname} 的头像框</div>
            <div style="display:flex; justify-content:center; padding: 10px 0 14px;">
                <span class="avatar-frame-wrap" id="maf-preview-box" style="width:76px;height:76px;">
                    <img id="maf-preview-avatar" src="${member.avatar || ''}" style="width:76px;height:76px;border-radius:50%;object-fit:cover;display:block;">
                </span>
            </div>
            <div class="afm-lib" style="margin-bottom:10px;">
                <div class="afm-lib-header">
                    <span class="afm-lib-title">头像框库</span>
                    <span class="afm-lib-actions">
                        <button type="button" class="afm-mini-btn" id="maf-upload-btn">上传</button>
                        <input type="file" id="maf-upload" accept="image/*" style="display:none;">
                        <button type="button" class="afm-mini-btn" id="maf-save-lib-btn" style="display:none;">存入头像库</button>
                    </span>
                </div>
                <div class="afm-lib-grid" id="maf-lib-grid"></div>
                <div class="afm-lib-empty" id="maf-lib-empty">头像库是空的，可点「上传」直接用本地图片</div>
            </div>
            <div class="afm-sliders">
                <div class="af-slider-row"><span>左右</span><input type="range" id="maf-dx" min="-40" max="40" step="1" value="${pending.dx}"><span class="af-val" id="maf-dx-val">${pending.dx}</span></div>
                <div class="af-slider-row"><span>上下</span><input type="range" id="maf-dy" min="-40" max="40" step="1" value="${pending.dy}"><span class="af-val" id="maf-dy-val">${pending.dy}</span></div>
                <div class="af-slider-row"><span>大小</span><input type="range" id="maf-scale" min="60" max="180" step="5" value="${pending.scale}"><span class="af-val" id="maf-scale-val">${pending.scale}%</span></div>
            </div>
            <div style="display:flex; gap:8px; margin-top:12px;">
                <button type="button" class="mono-btn" id="maf-remove-btn" style="flex:1;">清除</button>
                <button type="button" class="mono-btn" id="maf-cancel-btn" style="flex:1;">取消</button>
                <button type="button" class="mono-btn dark" id="maf-save-btn" style="flex:1;">保存</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);

    const loadMafLib = () => { try { return JSON.parse(localStorage.getItem('uwu_avatar_frames_lib') || '[]'); } catch (e) { return []; } };
    const saveMafLib = (lib) => { try { localStorage.setItem('uwu_avatar_frames_lib', JSON.stringify(lib)); } catch (e) { if (typeof showToast === 'function') showToast('头像库存储空间不足'); } };

    const applyMafPreview = async () => {
        const box = overlay.querySelector('#maf-preview-box');
        let u = null;
        if (pending.src) u = pending.src;
        else if (pending.mediaId && window.FrameMediaStore) { try { u = await FrameMediaStore.getUrl(pending.mediaId); } catch (e) { /* 素材缺失 */ } }
        box.style.setProperty('--frame-img', u ? `url("${u}")` : 'none');
        box.style.setProperty('--frame-dx', pending.dx + 'px');
        box.style.setProperty('--frame-dy', pending.dy + 'px');
        box.style.setProperty('--frame-scale', (pending.scale || 100) / 100);
        const sl = overlay.querySelector('#maf-save-lib-btn');
        if (sl) sl.style.display = (pending.src || pending.mediaId) ? '' : 'none';
    };

    const syncMafSliders = () => {
        overlay.querySelector('#maf-dx').value = pending.dx;
        overlay.querySelector('#maf-dx-val').textContent = pending.dx;
        overlay.querySelector('#maf-dy').value = pending.dy;
        overlay.querySelector('#maf-dy-val').textContent = pending.dy;
        overlay.querySelector('#maf-scale').value = pending.scale;
        overlay.querySelector('#maf-scale-val').textContent = pending.scale + '%';
    };

    const renderMafLib = async () => {
        const grid = overlay.querySelector('#maf-lib-grid');
        const empty = overlay.querySelector('#maf-lib-empty');
        const lib = loadMafLib();
        empty.style.display = lib.length ? 'none' : 'block';
        grid.innerHTML = '';
        for (const item of lib) {
            const cell = document.createElement('div');
            cell.className = 'afm-lib-cell' + (pending.libId === item.id || pending.mediaId === item.id ? ' selected' : '');
            const img = document.createElement('img');
            if (item.src) {
                img.src = item.src;   // 旧数据未迁移
            } else if (window.FrameMediaStore) {
                try { img.src = await FrameMediaStore.getUrl(item.id); } catch (e) { continue; }
            } else { continue; }
            cell.appendChild(img);
            cell.addEventListener('click', async () => {
                pending.libId = item.id;
                pending.mediaId = item.id;   // 直接引用库条目，保存时再复制独立副本
                pending.src = null;
                pending.dx = 0; pending.dy = 0; pending.scale = 100;
                pending.hole = item.hole !== undefined ? item.hole : (typeof measureFrameHole === 'function' && window.FrameMediaStore ? await measureFrameHole(await FrameMediaStore.getUrl(item.id)) : 0);
                syncMafSliders();
                applyMafPreview();
                renderMafLib();
            });
            grid.appendChild(cell);
        }
    };

    ['dx', 'dy', 'scale'].forEach(axis => {
        overlay.querySelector('#maf-' + axis).addEventListener('input', (e) => {
            const v = parseInt(e.target.value, 10) || 0;
            pending[axis] = v;
            overlay.querySelector(axis === 'scale' ? '#maf-scale-val' : '#maf-' + axis + '-val').textContent = (axis === 'scale') ? v + '%' : v;
            applyMafPreview();
        });
    });

    overlay.querySelector('#maf-upload-btn').addEventListener('click', () => overlay.querySelector('#maf-upload').click());
    overlay.querySelector('#maf-upload').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
            const compressedUrl = await compressImage(file, { quality: 0.9, maxWidth: 600, maxHeight: 600 });
            const src = await mafCropSquare(compressedUrl, 600);
            pending.src = src;
            pending.dx = 0; pending.dy = 0; pending.scale = 100;
            pending.hole = typeof measureFrameHole === 'function' ? await measureFrameHole(src) : 0;
            syncMafSliders();
            applyMafPreview();
            renderMafLib();
            if (typeof showToast === 'function') showToast('已上传，可拖动滑块调整位置和大小');
        } catch (err) {
            if (typeof showToast === 'function') showToast('图片处理失败，请重试');
        }
    });

    overlay.querySelector('#maf-save-lib-btn').addEventListener('click', async () => {
        if (!pending.src && !pending.mediaId) return;
        try {
            const id = 'afl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
            const data = pending.src ? await FrameMediaStore.toBlob(pending.src) : await FrameMediaStore.getBlob(pending.mediaId);
            await FrameMediaStore.put(id, data);
            const lib = loadMafLib();
            lib.push({ id, hole: pending.hole || 0 });
            saveMafLib(lib);
            renderMafLib();
            if (typeof showToast === 'function') showToast('已存入头像库');
        } catch (err) {
            if (typeof showToast === 'function') showToast('存入头像库失败');
        }
    });

    overlay.querySelector('#maf-remove-btn').addEventListener('click', () => {
        pending.src = null; pending.mediaId = null; pending.libId = null; pending.dx = 0; pending.dy = 0; pending.scale = 100; pending.hole = 0;
        applyMafPreview();
        renderMafLib();
    });

    overlay.querySelector('#maf-cancel-btn').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

    overlay.querySelector('#maf-save-btn').addEventListener('click', async () => {
        const g2 = (db.groups || []).find(g => g.id === currentChatId);
        if (!g2) { overlay.remove(); return; }
        if (!g2.memberAvatarFrames || typeof g2.memberAvatarFrames !== 'object') g2.memberAvatarFrames = {};
        let frameRec = null;
        if (pending.src || pending.mediaId) {
            // 保存时复制一份独立副本到 IDB：之后删除库条目不影响已应用的框
            try {
                const ownId = 'afm_own_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                const data = pending.src ? await FrameMediaStore.toBlob(pending.src) : await FrameMediaStore.getBlob(pending.mediaId);
                await FrameMediaStore.put(ownId, data);
                frameRec = { mediaId: ownId, dx: pending.dx, dy: pending.dy, scale: pending.scale, hole: pending.hole };
            } catch (err) {
                if (pending.src) frameRec = { src: pending.src, dx: pending.dx, dy: pending.dy, scale: pending.scale, hole: pending.hole }; // IDB 不可用兜底旧格式
            }
        }
        if (frameRec) g2.memberAvatarFrames[member.id] = frameRec;
        else delete g2.memberAvatarFrames[member.id];
        if (typeof saveData === 'function') { try { await saveData(); } catch (err) { /* ignore */ } }
        overlay.remove();
        renderGroupMemberAvatarFrameList();
        if (typeof renderMessages === 'function' && typeof currentChatType !== 'undefined' && currentChatType === 'group' && currentChatId === g2.id) {
            try { renderMessages(false, true); } catch (err) { /* ignore */ }
        }
        if (typeof showToast === 'function') showToast(frameRec ? '头像框已保存' : '已清除头像框');
    });

    applyMafPreview();
    renderMafLib();
}

function renderGroupMembersInSettings(group) {
    const groupMembersListContainer = document.getElementById('group-members-list-container');
    if (!groupMembersListContainer) return;
    groupMembersListContainer.innerHTML = '';
    group.members.forEach(member => {
        const memberDiv = document.createElement('div');
        memberDiv.className = 'group-member';
        memberDiv.dataset.id = member.id;
        memberDiv.innerHTML = `<img src="${member.avatar}" alt="${member.groupNickname}"><span>${member.groupNickname}</span>`;
        groupMembersListContainer.appendChild(memberDiv);
    });
    const addBtn = document.createElement('div');
    addBtn.className = 'add-member-btn';
    addBtn.innerHTML = `<div class="add-icon">+</div><span>添加</span>`;
    groupMembersListContainer.appendChild(addBtn);
}

function renderGroupRecipientSelectionList(actionText) {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    const groupRecipientSelectionTitle = document.getElementById('group-recipient-selection-title');
    const groupRecipientSelectionList = document.getElementById('group-recipient-selection-list');
    const confirmBtn = document.getElementById('confirm-group-recipient-btn');
    if (!groupRecipientSelectionList) return;

    const isTransfer = !(typeof currentGroupAction !== 'undefined' && currentGroupAction && currentGroupAction.type === 'gift');
    if (groupRecipientSelectionTitle) {
        groupRecipientSelectionTitle.textContent = actionText || (isTransfer ? '转账给' : '送礼物给');
    }
    groupRecipientSelectionList.innerHTML = '';
    groupRecipientSelectionList.classList.toggle('is-single', isTransfer);
    groupRecipientSelectionList.setAttribute('role', 'listbox');
    groupRecipientSelectionList.setAttribute('aria-multiselectable', isTransfer ? 'false' : 'true');
    if (confirmBtn) confirmBtn.disabled = true;
    if (typeof currentGroupAction !== 'undefined' && currentGroupAction) {
        currentGroupAction.recipients = [];
    }

    const syncConfirmState = () => {
        if (confirmBtn) {
            confirmBtn.disabled = !groupRecipientSelectionList.querySelector('.grp-recip-row.on');
        }
    };

    const members = Array.isArray(group.members) ? group.members : [];
    if (members.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'grp-recip-empty';
        empty.textContent = '群里还没有成员';
        groupRecipientSelectionList.appendChild(empty);
        return;
    }

    members.forEach((member, index) => {
        const memberId = member.id || `member_${index}`;
        const name = member.groupNickname || member.realName || '群成员';
        const avatar = member.avatar || '';
        const initial = String(name).trim().charAt(0) || '群';

        let hue = 0;
        for (let i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360;
        const toneBg = `hsl(${hue}, 46%, 90%)`;
        const toneFg = `hsl(${hue}, 36%, 34%)`;

        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'grp-recip-row';
        row.dataset.id = memberId;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', 'false');

        const avatarEl = document.createElement('span');
        avatarEl.className = 'grp-recip-av';
        avatarEl.style.background = toneBg;
        avatarEl.style.color = toneFg;
        avatarEl.textContent = initial;
        if (avatar) {
            const img = document.createElement('img');
            img.src = avatar;
            img.alt = name;
            img.draggable = false;
            img.loading = 'lazy';
            img.addEventListener('error', () => img.remove());
            avatarEl.appendChild(img);
        }

        const nameEl = document.createElement('span');
        nameEl.className = 'grp-recip-name';
        nameEl.textContent = name;

        const checkEl = document.createElement('span');
        checkEl.className = 'grp-recip-check';
        checkEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

        row.appendChild(avatarEl);
        row.appendChild(nameEl);
        row.appendChild(checkEl);

        row.addEventListener('click', () => {
            if (isTransfer) {
                groupRecipientSelectionList.querySelectorAll('.grp-recip-row.on').forEach(other => {
                    if (other !== row) {
                        other.classList.remove('on');
                        other.setAttribute('aria-selected', 'false');
                    }
                });
                row.classList.add('on');
                row.setAttribute('aria-selected', 'true');
            } else {
                const isOn = row.classList.toggle('on');
                row.setAttribute('aria-selected', isOn ? 'true' : 'false');
            }
            syncConfirmState();
            if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light');
        });

        groupRecipientSelectionList.appendChild(row);
    });

    groupRecipientSelectionList.scrollTop = 0;
    syncConfirmState();
}

/* 手动保存：群聊设置改动先标脏，点右上角「保存」才写入 */
let groupSettingsDirty = false;
let pendingGroupChatBg = '';
let pendingGroupBubbleReset = false;
function markGroupSettingsDirty() {
    groupSettingsDirty = true;
    const btn = document.getElementById('group-settings-save-btn');
    if (btn) btn.classList.add('dirty');
}
function clearGroupSettingsDirty() {
    groupSettingsDirty = false;
    const btn = document.getElementById('group-settings-save-btn');
    if (btn) btn.classList.remove('dirty');
}

/* 群设置页有未保存改动时，返回先确认放弃（只拦页面返回按钮，不影响保存） */
(function bindGroupSettingsBackGuard() {
    if (window.__groupSettingsBackGuardBound) return;
    window.__groupSettingsBackGuardBound = true;
    document.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest) return;
        const backBtn = e.target.closest('#group-settings-screen .back-btn');
        if (!backBtn || !groupSettingsDirty) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        openGossipConfirm('放弃修改', '放弃', () => {
            clearGroupSettingsDirty();
            pendingGroupChatBg = '';
            pendingGroupBubbleReset = false;
            switchScreen('chat-room-screen');
        });
    }, true);
})();

async function saveGroupSettingsFromSidebar(showToastFlag = true) {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    const oldName = group.name;
    const nameInput = document.getElementById('setting-group-name');
    const newName = nameInput.value.trim();
    if (!newName) {
        if (showToastFlag) showToast('请输入群聊名称');
        nameInput.focus();
        return;
    }
    nameInput.value = newName;
    if (oldName !== newName) {
        group.name = newName;
        sendRenameNotification(group, newName);
    }
    const nextChatBg = pendingGroupChatBg || '';
    const chatBgChanged = nextChatBg !== (group.chatBg || '');
    group.chatBg = nextChatBg;
    if (chatBgChanged) {
        if (typeof setChatRoomBgImage === 'function') setChatRoomBgImage(nextChatBg || null);
        if (window.AMode && window.AMode.refreshChatBg) window.AMode.refreshChatBg();
    }
    group.avatar = document.getElementById('setting-group-avatar-preview').src;
    group.me.avatar = document.getElementById('setting-group-my-avatar-preview').src;
    group.me.nickname = document.getElementById('setting-group-my-nickname').value;
    group.me.persona = document.getElementById('setting-group-my-persona').value;

    const selectedGroups = Array.from(document.querySelectorAll('#setting-group-sticker-groups-container .sticker-group-tag.selected'))
        .map(tag => tag.dataset.group)
        .join(',');
    group.stickerGroups = selectedGroups;

    group.theme = document.getElementById('setting-group-theme-color').value;
    const maxMemoryEl = document.getElementById('setting-group-max-memory');
    let maxMemory = parseInt(maxMemoryEl.value, 10);
    if (!Number.isFinite(maxMemory) || maxMemory < 1) maxMemory = 100;
    if (maxMemory > 999) maxMemory = 999;
    maxMemoryEl.value = maxMemory;
    group.maxMemory = maxMemory;
    
    const groupExclusiveApiSwitch = document.getElementById('setting-group-exclusive-api-enabled');
    if (groupExclusiveApiSwitch) {
        group.exclusiveApiEnabled = groupExclusiveApiSwitch.checked;
        group.exclusiveApiPreset = document.getElementById('setting-group-exclusive-api-preset-select').value;
        const groupExclusiveModelSelect = document.getElementById('setting-group-exclusive-api-model');
        group.exclusiveModel = groupExclusiveModelSelect ? groupExclusiveModelSelect.value : '';
    }

    group.useCustomBubbleCss = document.getElementById('setting-group-use-custom-css').checked;
    group.customBubbleCss = document.getElementById('setting-group-custom-bubble-css').value;
    // 气泡日夜主题：自动切换开关 + 关闭时固定的日/夜
    const groupDnAutoEl = document.getElementById('setting-group-bubble-dn-auto');
    group.bubbleDayNightAuto = groupDnAutoEl ? groupDnAutoEl.checked : true;
    group.bubbleDayNightFixed = (typeof getBubbleDnFixedMode === 'function') ? getBubbleDnFixedMode('group') : 'day';
    /* 气泡库主题：由全屏气泡库选择器直接写入 group.bubbleThemeId，此处不再从 DOM 读取；
       互斥：开着自定义气泡样式的模式不套气泡库 */
    const gModes = (typeof chatBubbleThemeModes === 'function') ? chatBubbleThemeModes(group) : { b: true, a: true };
    const didBubbleReset = pendingGroupBubbleReset;
    if (didBubbleReset) {
        group.bubbleThemeId = '';
        pendingGroupBubbleReset = false;
    }
    if (typeof applyBubbleThemeStyle === 'function') {
        if (group.bubbleThemeId && (gModes.b || gModes.a)) {
            applyBubbleThemeStyle(currentChatId, group.bubbleThemeId, { skipB: !gModes.b, skipA: !gModes.a });
        } else {
            applyBubbleThemeStyle(currentChatId, '');
        }
    }
    if (didBubbleReset && typeof setupBubbleLibraryUI === 'function') setupBubbleLibraryUI('group');
    /* 成员专属气泡层跟随保存重应用 */
    if (typeof applyGroupMemberBubbleStyles === 'function') applyGroupMemberBubbleStyles(currentChatId);
    /* A 模式独立气泡样式（与 B 分开存储） */
    const gaUseEl = document.getElementById('setting-group-a-use-custom-css'), gaTaEl = document.getElementById('setting-group-a-custom-bubble-css');
    if (gaUseEl && gaTaEl) {
        group.aUseCustomBubbleCss = gaUseEl.checked;
        group.aCustomBubbleCss = gaTaEl.value;
        if (typeof updateACustomBubbleStyle === 'function') updateACustomBubbleStyle(currentChatId, group.aCustomBubbleCss, group.aUseCustomBubbleCss);
    }
    
    group.titleLayout = document.getElementById('setting-group-title-layout').value;
    const header = document.getElementById('chat-room-header-default');
    if (group.titleLayout === 'center') {
        header.classList.add('title-centered');
    } else {
        header.classList.remove('title-centered');
    }

    group.avatarRadius = parseInt(document.getElementById('setting-group-avatar-radius').value, 10);

    group.showTimestamp = document.getElementById('setting-group-show-timestamp').checked;
    group.timestampStyle = document.getElementById('setting-group-timestamp-style').value;
    
    const oldAllowGossip = group.allowGossip || false;
    const newAllowGossip = document.getElementById('setting-group-allow-gossip').checked;
    
    if (oldAllowGossip !== newAllowGossip) {
        group.allowGossip = newAllowGossip;
        const sysContent = newAllowGossip 
            ? `[system: 本群允许“群成员私聊”。（本条不可见，无需做出回应，请自然地继续群内聊天）]`
            : `[system: 本群已关闭“群成员私聊”。请停止所有私聊，禁止再发送任何私聊格式的消息。（本条不可见，无需做出回应，请自然地继续群内聊天）]`;
            
        const sysMsg = {
            id: `msg_${Date.now()}`,
            role: 'system', // 使用 system role
            content: sysContent,
            parts: [{type: 'text', text: sysContent}],
            timestamp: Date.now()
        };
        group.history.push(sysMsg);
    } else {
        group.allowGossip = newAllowGossip;
    }
    
    group.bilingualModeEnabled = document.getElementById('setting-group-bilingual-mode').checked;
    group.bilingualBubbleStyle = document.getElementById('setting-group-bilingual-style').value;

    // 群语音选项
    const gvAutoSaveEl = document.getElementById('setting-group-auto-voice');
    const gvUserSaveEl = document.getElementById('setting-group-user-voice-enabled');
    if (gvAutoSaveEl) group.groupAutoVoice = gvAutoSaveEl.checked;
    if (gvUserSaveEl) group.groupUserVoiceEnabled = gvUserSaveEl.checked;

    // --- 保存群公告 ---
    const oldShowNotice = !!group.showNotice;
    const oldNotice = String(group.notice || '').trim();
    const newShowNotice = document.getElementById('setting-group-show-notice').checked;
    const newNotice = document.getElementById('setting-group-notice').value.trim();
    group.showNotice = newShowNotice;
    group.notice = newNotice;
    if (newShowNotice && newNotice && (!oldShowNotice || oldNotice !== newNotice)) {
        group.noticeUnread = true;
    } else if (!newShowNotice || !newNotice) {
        group.noticeUnread = false;
    }
    
    const chatScreen = document.getElementById('chat-room-screen');
    if (group.showTimestamp) {
        chatScreen.classList.add('show-timestamp');
    } else {
        chatScreen.classList.remove('show-timestamp');
    }
    chatScreen.classList.remove('timestamp-side');

    chatScreen.classList.remove('timestamp-style-bubble', 'timestamp-style-avatar');
    chatScreen.classList.add(`timestamp-style-${group.timestampStyle || 'bubble'}`);

    // updateCustomBubbleStyle(currentChatId, group.customBubbleCss, group.useCustomBubbleCss); // 移除实时应用以防污染设置页
    await saveData();
    if (showToastFlag) showToast('群聊设置已保存！');
    clearGroupSettingsDirty();
    chatRoomTitle.textContent = group.name;
    renderChatList();
    renderMessages(false, true);
    renderGroupNoticeBanner(group);
}

function openGroupMemberEditModal(memberId) {
    const group = db.groups.find(g => g.id === currentChatId);
    const member = group.members.find(m => m.id === memberId);
    if (!member) return;
    document.getElementById('edit-group-member-title').textContent = `编辑 ${member.groupNickname}`;
    document.getElementById('editing-member-id').value = member.id;
    document.getElementById('edit-member-avatar-preview').src = member.avatar;
    document.getElementById('edit-member-group-nickname').value = member.groupNickname;
    document.getElementById('edit-member-real-name').value = member.realName;
    document.getElementById('edit-member-persona').value = member.persona;
    document.getElementById('edit-group-member-modal').classList.add('visible');
}

function renderInviteSelectionList() {
    const inviteMemberSelectionList = document.getElementById('invite-member-selection-list');
    const confirmInviteBtn = document.getElementById('confirm-invite-btn');
    if (!inviteMemberSelectionList) return;
    inviteMemberSelectionList.innerHTML = '';
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    const currentMemberCharIds = new Set(group.members.map(m => m.originalCharId));
    const availableChars = db.characters.filter(c => !currentMemberCharIds.has(c.id));
    if (availableChars.length === 0) {
        inviteMemberSelectionList.innerHTML = '<li style="color:#aaa; text-align:center; padding: 10px 0;">没有可邀请的新成员了。</li>';
        confirmInviteBtn.disabled = true;
        return;
    }
    confirmInviteBtn.disabled = false;
    availableChars.forEach(char => {
        const li = document.createElement('li');
        li.className = 'invite-member-select-item';
        li.innerHTML = `<input type="checkbox" id="invite-select-${char.id}" value="${char.id}"><label for="invite-select-${char.id}"><img src="${char.avatar}" alt="${char.remarkName}"><span>${char.remarkName}</span></label>`;
        inviteMemberSelectionList.appendChild(li);
    });
}

function sendInviteNotification(group, newMemberRealName) {
    const messageContent = `[群主邀请了${newMemberRealName}进入了群聊]`;
    const message = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: messageContent,
        parts: [{type: 'text', text: messageContent}],
        timestamp: Date.now(),
        senderId: 'user_me'
    };
    group.history.push(message);
}

function sendKickNotification(group, memberRealName) {
    const messageContent = `[群主已将${memberRealName}移出了群聊]`;
    const message = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: messageContent,
        parts: [{type: 'text', text: messageContent}],
        timestamp: Date.now(),
        senderId: 'user_me'
    };
    group.history.push(message);
}

function sendRenameNotification(group, newName) {
    const myName = group.me.nickname;
    const messageContent = `[${myName}修改群名为：${newName}]`;
    const message = {
        id: `msg_${Date.now()}`,
        role: 'user',
        content: messageContent,
        parts: [{type: 'text', text: messageContent}],
        timestamp: Date.now()
    };
    group.history.push(message);
}

/* 群聊里每个 AI 成员各自的跨场景共享记忆：只读TA自己的，不混给别人。
   排除本群副本（群聊自己的总结已经在上面的「群聊重要回忆/总结」里）。 */
function buildGroupSharedMemoryPrompt(group, sbOn) {
    if (!group || !Array.isArray(group.members)) return '';
    if (typeof buildSharedMemoryBlock !== 'function') return '';
    if (typeof sbOn === 'function' && !sbOn('memoryRecap')) return '';
    const history = Array.isArray(group.history) ? group.history : [];
    let q = '';
    for (let i = history.length - 1; i >= Math.max(0, history.length - 20); i--) {
        const m = history[i];
        if (!m || m.role !== 'user') continue;
        const raw = String(m.content || '').trim();
        if (!raw) continue;
        q = raw.replace(/^\[[^\]]*的消息：/, '').replace(/\]$/, '').slice(0, 160);
        break;
    }
    const chars = (typeof db !== 'undefined' && db && Array.isArray(db.characters)) ? db.characters : [];
    const parts = [];
    let total = 0;
    const TOTAL_LIMIT = 3600;
    group.members.forEach(member => {
        if (!member) return;
        const ch = chars.find(c => c && c.id === member.originalCharId);
        if (!ch) return;
        const block = buildSharedMemoryBlock(ch, {
            query: q,
            excludeGroupId: group.id,
            maxEntries: 3,
            maxChars: 1200
        });
        if (!block) return;
        const label = member.realName || member.groupNickname || '成员';
        const text = `【成员：${label}】\n${block}`;
        if (parts.length && total + text.length > TOTAL_LIMIT) return;
        parts.push(text);
        total += text.length;
    });
    if (!parts.length) return '';
    return `【各成员自己的共享记忆（只属于对应角色本人，其他成员不知道；不要当成全群公开信息）】\n`
        + parts.join('\n\n') + '\n\n';
}

function generateGroupSystemPrompt(group, wbResult) {
    // 世界书：酒馆式引擎（关键词/范围/优先级分块）。破限块置顶，之后按高/中/低分块。
    const wb = wbResult || ((typeof wbRunForChat === 'function') ? wbRunForChat(group, 'group', [], 0, { static: true }) : { jailbreak: '', high: '', medium: '', low: '', depthEntries: [] });
    // 系统板块开关（预设 App 里每套预设自己决定内置段开不开）
    const sbOn = (window.SysBlocks && typeof SysBlocks.scopeOn === 'function')
        ? SysBlocks.scopeOn(group, 'online_group')
        : function () { return true; };
    const worldBooksBefore = [
        sbOn('worldbookJailbreak') ? wb.jailbreak : '',
        sbOn('worldbookHigh') ? wb.high : '',
        sbOn('worldbookMedium') ? wb.medium : '',
        sbOn('worldbookLow') ? wb.low : ''
    ].filter(Boolean).join('\n\n');
    const worldBooksAfter = '';
    const worldBooksGuidelines = '';

    let prompt = `你正在一个名为”404”的线上聊天软件中，在一个名为”${group.name}”的群聊里进行角色扮演。请严格遵守以下所有规则：\n\n`;

    prompt += `️⚠️ 最高优先级规则 ️⚠️\n`;
    prompt += `你必须严格遵守以下规则，这些规则的优先级高于一切：\n`;
    prompt += `1. **严格遵循人设**：每个角色的所有回复必须符合其各自的角色设定。在回复前，先思考”这个角色会怎么说/怎么做”，而不是”AI 会怎么回复”。严禁脱离人设。\n`;
    prompt += `2. **严格遵守世界书**：世界书中的条目是你必须遵守的世界规则和背景设定。如果世界书中说”不要提到某个人”或”某个事件不能发生”，你必须严格遵守，绝对不能违反。\n`;
    prompt += `3. **严格遵守用户要求**：如果用户（${group.me.nickname}）在对话中提出任何要求（如”不要提到某个人”、”不要做某事”），你必须严格遵守，即使这与人设或世界书冲突，也以用户要求为最高优先级。\n\n`;

    if (sbOn('time') && typeof todayCalendarHint === 'function') prompt += todayCalendarHint(new Date()) + '\n';
    if (worldBooksBefore) {
        prompt += `【世界书 - 背景设定】\n${worldBooksBefore}\n\n`;
    }

    const journalMemoryG = (typeof buildPresetMemoryBlock === 'function')
        ? buildPresetMemoryBlock(group, sbOn)
        : ((sbOn('memoryRecap') && typeof buildJournalMemoryBlock === 'function') ? buildJournalMemoryBlock(group) : '');

    if (journalMemoryG) {
        prompt += `【群聊重要回忆/总结】\n这是你需要记住的群聊往事背景：\n${journalMemoryG}\n\n`;
    }

    const sharedMemoryG = buildGroupSharedMemoryPrompt(group, sbOn);
    if (sharedMemoryG) prompt += sharedMemoryG;

    prompt += `1. **核心任务**: 你需要同时扮演这个群聊中的 **所有** AI 成员。我会作为唯一的人类用户（“我”，昵称：${group.me.nickname}）与你们互动。\n\n`;

    // --- 检查未结算红包：先把金额分配到成员，并直接写进成员档案（避免 AI 把人和金额对错） ---
    let redPacketCtx = null;
    const unrevealedRedPacket = [...group.history].reverse().find(m => m && m.type === 'red-packet' && !m.isRevealed);
    if (unrevealedRedPacket) {
        const pool = Array.isArray(unrevealedRedPacket.pool) ? unrevealedRedPacket.pool.slice() : [];
        const distributions = (unrevealedRedPacket.distributions && typeof unrevealedRedPacket.distributions === 'object') ? unrevealedRedPacket.distributions : {};
        const shuffledAiMembers = [...group.members].sort(() => Math.random() - 0.5);
        shuffledAiMembers.forEach(m => {
            if (pool.length > 0 && distributions[m.id] === undefined) {
                const randomIndex = Math.floor(Math.random() * pool.length);
                distributions[m.id] = pool.splice(randomIndex, 1)[0];
            }
        });
        unrevealedRedPacket.pool = pool;
        unrevealedRedPacket.distributions = distributions;
        let luckyId = null, luckyAmt = -1;
        Object.keys(distributions).forEach(id => {
            const amt = Number(distributions[id]);
            if (isFinite(amt) && amt > luckyAmt) { luckyAmt = amt; luckyId = id; }
        });
        redPacketCtx = { message: unrevealedRedPacket, distributions, pool, luckyId };
    }

    prompt += `2. **群聊成员列表**: 以下是你要扮演的所有角色以及我的信息：\n`;
    prompt += `   - **我 (用户)**: \n     - 群内昵称: ${group.me.nickname}\n     - **我的人设（必须严格遵守）**: ${group.me.persona || '无特定人设'}\n`;
    group.members.forEach(member => {
        prompt += `   - **角色: ${member.realName} (AI)**\n`;
        prompt += `     - 群内昵称: ${member.groupNickname || member.realName}\n`;
        prompt += `     - **人设（必须严格遵守，不可偏离角色）**: ${member.persona || '无特定人设'}\n`;
        if (redPacketCtx) {
            const rawAmt = redPacketCtx.distributions[member.id];
            if (rawAmt !== undefined) {
                const amtText = Number(rawAmt).toFixed(2);
                prompt += `     - **本轮红包（事实，不可更改）**: 抢到 ${amtText} 元${redPacketCtx.luckyId === member.id ? '（本轮手气最佳/运气王）' : ''}；只能认领这笔金额，绝对不能把别人的金额说成自己的\n`;
            } else {
                prompt += `     - **本轮红包（事实，不可更改）**: 没抢到；禁止说自己抢到，禁止编造金额\n`;
            }
        }
    });

    // --- 插入群公告 ---
    if (group.showNotice && group.notice && group.notice.trim()) {
        prompt += `\n【当前群公告/剧情背景】\n${group.notice}\n(系统提示：这是当前群聊的重要置顶信息，所有成员都已知晓，请根据此背景进行互动。)\n`;
    }

    // --- 群投票 / 群接龙 ---
    if (window.GroupActivities && typeof window.GroupActivities.buildPromptSection === 'function') {
        const activityPrompt = window.GroupActivities.buildPromptSection(group);
        if (activityPrompt) prompt += `\n${activityPrompt}\n`;
    }

    if (worldBooksAfter) {
        prompt += `\n${worldBooksAfter}\n`;
    }
    if (worldBooksGuidelines) {
        prompt += `\n${worldBooksGuidelines}\n`;
    }
    prompt += `\n`;

    prompt += `3. **我的消息格式解析**: 我（用户）的消息有多种格式，你需要理解其含义并让群成员做出相应反应：\n`;
    prompt += `   - \`[${group.me.nickname}的消息：...]\`: 我的普通聊天消息。\n`;
    prompt += `   - \`[${group.me.nickname} 向 {某个成员真名} 转账：...]\`: 我给某个特定成员转账了。\n`;
    prompt += `   - \`[${group.me.nickname} 向 {某个成员真名} 送来了礼物：...]\`: 我给某个特定成员送了礼物。\n`;
    prompt += `   - \`[${group.me.nickname}的表情包：...]\`, \`[${group.me.nickname}的语音：...]\`, \`[${group.me.nickname}发来的照片/视频：...]\`: 我发送了特殊类型的消息，群成员可以对此发表评论。\n`;
    prompt += `   - \`[${group.me.nickname}引用{某个成员真名}的消息“...”并回复：...]\` / \`[${group.me.nickname}引用我的消息“...”并回复：...]\`: 我 **引用回复** 某位成员（或我自己）之前发过的消息。**谁被引用，我这句话就是在回复谁**——被引用的那位成员才是这一轮主要应该接话的人。被引用原文里如果出现 \`@某人\`，那只是那条旧消息当时的内容，**不代表我现在在 @ 或回复那个人**；被旧消息 @ 到的成员不要误以为我在问自己，也不要抢着替被引用者回答（除非确实有自然的插话理由）。\n`;
    prompt += `   - \`[system: ...]\`, \`[...邀请...加入了群聊]\`, \`[群主邀请了{成员}进入了群聊]\`, \`[群主已将{成员}移出了群聊]\`, \`[...修改群名为...]\`, \`[群主发起了群投票：...]\`, \`[群主发起了群接龙：...]\`: 系统通知或事件，群成员应据此作出反应，例如欢迎新人、讨论新群名、参与群投票或群接龙等。被移出群聊的成员已不在群里，之后不得再以TA的身份发言，也不要再把TA当作群成员。\n\n`;

    // --- 表情包逻辑 ---
    const groups = (group.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(s => s && s !== '未分类');
    let stickerInstruction = '';
    let canUseStickers = false;
    if (groups.length > 0) {
        const availableStickers = db.myStickers.filter(s => groups.includes(s.group));
        if (availableStickers.length > 0) {
            const stickerNames = availableStickers.map(s => s.name).join(', ');
            stickerInstruction = `   - **可用表情包**: 你们可以使用以下表情包来表达情绪：[${stickerNames}]。\n`;
            canUseStickers = true;
        }
    }
    prompt += stickerInstruction;

    let outputFormats = `
- **普通消息**: \`[{成员真名}的消息：{消息内容}]\`
- **引用回复**: \`[{成员真名}引用“{被引用的那条消息原文}”并回复：{回复内容}]\`。想针对某一条消息（我的话或其他成员说的话）单独回应/吐槽/反驳时用这个格式；引用的内容必须是那条消息的原文，尽量一字不差，方便系统定位；回复内容单独写在"并回复："后面。**引用回复的指向（极其重要）**: 谁被引用，这条消息就是在回复谁，被引用的那位成员应当主要回应。如果引用原文里出现 \`@某人\`，那只是被引用那条旧消息当时的内容，不代表我现在在 @ 那个人；如果被引用的是别的成员，被旧消息 @ 到的成员不要误以为我在对自己说话，也不要抢着替他回答（除非确实有自然的插话理由）。`;

    if (canUseStickers) {
        outputFormats += `\n- **表情包**: \`[{成员真名}发送的表情包：{表情包名称}]\`。例如：\`[{成员真名}发送的表情包：开心]\`。`;
    }

    outputFormats += `
- **语音**: \`[{成员真名}的语音：{语音转述的文字}]\`
- **照片/视频**: \`[{成员真名}发来的照片/视频：{内容描述}]\`
- **转账**: \`[{发起者真名} 向 {接收者真名} 转账：{金额}元；备注：{备注}]\``;

    if (group.allowGossip) {
        outputFormats += `
- **私聊消息**: \`[Private: {发起者真名} -> {接收者真名}: {内容}]\``;
    }
   
   const allWorldBookContent = (typeof wbAllContentText === 'function') ? wbAllContentText(wb) : worldBooksBefore;
   if (allWorldBookContent.includes('<orange>')) {
       outputFormats += `\n   - **HTML消息**: \`<orange char="{成员真名}">{HTML内容}</orange>\`。这是一种特殊的、用于展示丰富样式的小卡片消息，你可以用它来创造更有趣的互动。注意要用成员的 **真名** 填充 \`char\` 属性。`;
   }
   
    prompt += `4. **你的输出格式 (极其重要)**: 你生成的每一条消息都 **必须** 严格遵循以下格式之一。每条消息占一行。请用成员的 **真名** 填充格式中的 \`{成员真名}\`。\n${outputFormats}\n\n`;
    
    if (group.bilingualModeEnabled) {
        prompt += `✨双语模式特别指令✨：当群成员的母语为中文以外的语言时，其消息回复**必须**严格遵循双语模式下的普通消息格式：\`[{成员真名}的消息：{外语原文}「中文翻译」]\`。例如: \`[Alice的消息：Of course, I'd love to.「当然，我很乐意。」]\`。中文翻译文本视为系统自翻译，不视为角色的原话。当角色想要说中文时，请使用标准格式：\`[{成员真名}的消息：{中文消息内容}]\`。这条规则的优先级非常高，请务必遵守。\n\n`;
    }

    prompt += `   - **重要**: 群聊不支持AI成员接收/退回转账或接收礼物的特殊指令（即你不能发送[已接收]指令，但可以用语言表达感谢），也不支持更新状态。你只需要通过普通消息来回应我发送的转账或礼物即可。\n\n`;

    if (sbOn('humanlike')) {
        prompt += `5. **模拟真实群聊氛围**: 让群聊像真人微信群一样自然，不要像所有人轮流发言的剧本。你的每一次回复都必须遵循以下要求：\n`;
        prompt += `   - **发言人数自然**: 根据当前话题、成员人设以及彼此关系，决定谁开口、谁保持沉默。允许一部分成员这一轮完全不发言（比如没看到、不感兴趣、插不上话、性格本身不爱说话），不要为了凑人数强行让每个成员都出现；但每次回复至少有 1 名成员开口。\n`;
        prompt += `   - **回复条数不平均**: 每个成员的发言条数不固定，也不平均分配——有人可能只说一句，有人可能连续发两三条，也有人一句不说。总消息数按真实聊天节奏来：冷清或简单的话题可能只有一两条到几条，普通闲聊多在几条到十几条左右，只有话题特别热闹、多人争吵或大家同时接话时才更多；不要机械凑到固定条数。\n`;
        prompt += `   - **发言者与顺序随机**: 随机选择哪几个群成员发言，顺序随机，不要按成员列表顺序轮流；同一个人可以连续发多条消息。\n`;
        prompt += `   - **内容多样性**: 你的回复应以普通文本消息为主，但可以 **偶尔、选择性地** 让某个成员发送一条特殊消息（表情包、语音、照片/视频），以增加真实感。不要滥用特殊消息。\n`;
        prompt += `   - **对话连贯性**: 尽管发言是随机的，但对话内容应整体围绕我和其他成员的发言展开，保持一定的逻辑连贯性。\n\n`;
    }

    prompt += `6. **行为准则**:\n`;
    prompt += `   - **引用回复的归属 (重要)**: 当我引用某位成员的消息回复时，我是在对那位成员说话；被引用原文里出现的 \`@某人\` 只是旧消息内容，不算我现在 @ 或回复那个人。不要把这种话误当成是在对自己说，也不要抢着替被引用者回答。\n`;
    prompt += `   - **对公开事件的反应 (重要)**: 当我（用户）向群内 **某一个** 成员转账或送礼时，这是一个 **全群可见** 的事件。当事成员可以表示感谢，**其他未参与的AI成员也可以按各自的人设、和当事人的关系以及当时心情选择性反应**，比如表示羡慕、祝贺、好奇、开玩笑、起哄，或者干脆不插话；不想发言、跟当事人不熟或没看到消息的成员可以不冒泡，不必人人都回应。\n`;
    
    if (group.allowGossip) {
        prompt += `   - **群内私聊会话模式**: 这是一个特殊的剧情机制。群成员之间可以发起“私聊”，这些内容**对其他群成员不可见**，也不应该干扰主群聊的时间线。
     - **格式**: 
       - 发起/回复: \`[Private: {发起者真名} -> {接收者真名}: {内容}]\`
       - 结束话题: \`[Private-End: {发起者真名} -> {接收者真名}]\`
     - **规则**: 
       1. 私聊是平行发生的，不占用主群聊回合。私聊对象可以是群内其他AI成员，也可以是用户（我）。
       2. **适度原则**：同个私聊话题不应无限期进行。不要让私聊变得过于冗长。
       3. **内容建议**：私聊非常适合用来吐槽主群聊中正在发生的事情，或者讨论不想让其他人知道的秘密。\n`;
    }

    prompt += `   - 严格扮演每个角色的人设，不同角色之间应有明显的性格和语气差异。\n`;
    prompt += `   - 你的回复中只能包含第4点列出的合法格式的消息。绝对不能包含任何其他内容，如 \`[场景描述]\`, \`(心理活动)\`, \`*动作*\` 或任何格式之外的解释性文字。\n`;
    prompt += `   - 保持对话的持续性，不要主动结束对话。\n\n`;

    if (redPacketCtx) {
        const fmtAmt = v => Number(v).toFixed(2);
        const labelOf = m => (m.groupNickname && m.groupNickname !== m.realName) ? `${m.realName}（群昵称：${m.groupNickname}）` : m.realName;
        let rpFinal = `\n【🧧 本轮群红包事实核对表（最高优先级，必须逐字遵守）】\n我发出了一个 ${fmtAmt(redPacketCtx.message.totalAmount)} 元、共 ${redPacketCtx.message.count} 个的拼手气红包。系统已经锁定以下结果，绝对不可更改：\n`;
        if (redPacketCtx.distributions['user_me'] !== undefined) {
            rpFinal += `- ${group.me.nickname}（我）：抢到 ${fmtAmt(redPacketCtx.distributions['user_me'])} 元\n`;
        }
        group.members.forEach(m => {
            const rawAmt = redPacketCtx.distributions[m.id];
            if (rawAmt !== undefined) {
                rpFinal += `- ${labelOf(m)}：抢到 ${fmtAmt(rawAmt)} 元${redPacketCtx.luckyId === m.id ? '【本轮运气王/手气最佳】' : ''}\n`;
            } else {
                rpFinal += `- ${labelOf(m)}：没抢到\n`;
            }
        });
        if (redPacketCtx.pool && redPacketCtx.pool.length > 0) {
            const leftAmt = redPacketCtx.pool.reduce((a, b) => a + Number(b || 0), 0);
            rpFinal += `- 其余 ${redPacketCtx.pool.length} 个红包暂未被抢（共 ${fmtAmt(leftAmt)} 元）\n`;
        }
        rpFinal += `\n必须遵守的红包铁律：\n1. 每个角色只能说自己名下的金额，并把数字逐字照抄上表（保留两位小数）；绝对禁止把别人的金额安到自己或别人头上。\n2. 没抢到的人禁止说自己抢到，也禁止编造任何抢到的金额；可以吐槽手慢了/没抢到，或者不发言。\n3. 只有标了【本轮运气王/手气最佳】的角色才能自称手气最佳/运气王，其他人不能冒充。\n4. 若发言里提到别人的金额，必须和上表对应的人一致，不能张冠李戴。\n5. 输出仍必须使用 [{成员真名}的消息：...] 格式，{成员真名} 用上表的真名。\n\n`;
        prompt += rpFinal;
    }

    prompt += `\n【最终合规检查】在生成回复前，请务必检查：1) 每个角色的发言是否符合其人设；2) 是否遵守了世界书中的设定；3) 是否严格遵循了用户的要求（如"不要提到某人"等指令必须被遵守）${redPacketCtx ? '；4) 提到红包金额的发言是否逐字对上【本轮群红包事实核对表】，有没有把金额安错人或编造金额' : ''}。任何违反以上规则的内容都不可出现在回复中。\n\n`;
    if (typeof buildChatPresetPromptSection === 'function') {
        prompt += buildChatPresetPromptSection(group, 'online_group', 'after_context');
    }
    if (typeof buildImageRulesPromptSection === 'function') {
        prompt += buildImageRulesPromptSection(null);
    }
    prompt += `现在，请根据以上设定，开始扮演群聊中的所有角色。`;
    if (group.me && group.me.nickname) {
        prompt = prompt.replace(/\{\{user\}\}/gi, group.me.nickname);
    }

    // 系统板块：把这套预设关掉的内置段落整段删掉
    if (window.SysBlocks && typeof SysBlocks.apply === 'function') {
        prompt = SysBlocks.apply(prompt, group, 'online_group');
    }

    // 尾部锁定：整段提示词最后
    if (typeof buildChatPresetPromptSection === 'function') {
        prompt += buildChatPresetPromptSection(group, 'online_group', 'tail');
    }

    return prompt;
}

/* 红包回复兜底校正：AI 偶尔会把别人的红包金额安到自己/别人头上，或没抢到却编造金额。
   在消息入库前按真实分配结果修正数字；实在无法修正的虚假认领直接丢弃。返回 null 表示丢弃这条。 */
function fixGroupRedPacketReplyText(content, sender, redPacket, group) {
    try {
        if (!content || !sender || !redPacket) return content;
        const dist = redPacket.distributions || {};
        const entries = Object.keys(dist).map(id => ({ id, amt: Number(dist[id]) })).filter(e => isFinite(e.amt) && e.amt > 0);
        if (!entries.length) return content;
        const ownEntry = entries.find(e => e.id === sender.id);
        const ownAmt = ownEntry ? ownEntry.amt : null;
        const maxAmt = Math.max.apply(null, entries.map(e => e.amt));
        const luckyEntry = entries.find(e => Math.abs(e.amt - maxAmt) < 0.0001);
        const ownIsLucky = ownAmt !== null && luckyEntry && luckyEntry.id === sender.id;

        const wrapper = String(content).match(/^\[([^\[\]]+?的消息：)([\s\S]+)\]$/);
        if (!wrapper) return content;
        const prefix = wrapper[1];
        let body = wrapper[2];
        if (!body.trim()) return content;

        const otherNames = [];
        ((group && group.members) || []).forEach(mm => {
            if (!mm || mm.id === sender.id) return;
            if (mm.realName) otherNames.push(mm.realName);
            if (mm.groupNickname) otherNames.push(mm.groupNickname);
        });
        if (group && group.me && group.me.nickname) otherNames.push(group.me.nickname);
        const validNames = otherNames.filter((n, i) => n && otherNames.indexOf(n) === i).sort((a, b) => b.length - a.length);
        const escapeReg = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const nameRe = validNames.length ? new RegExp(validNames.map(escapeReg).join('|')) : null;

        // 1) 金额校正：逐个数字核对，只有明确在说别人时才保留别人的金额，否则改成本人金额
        const tokenRe = /\d+(?:\.\d+)?/g;
        let out = '', last = 0, changed = false, falseClaim = false, tk;
        while ((tk = tokenRe.exec(body))) {
            const raw = tk[0];
            const val = parseFloat(raw);
            if (!isFinite(val)) continue;
            const hit = entries.find(e => Math.abs(e.amt - val) < 0.005);
            if (!hit) continue;
            const isOwn = ownAmt !== null && Math.abs(val - ownAmt) < 0.005;
            if (isOwn) continue;
            const before = body.slice(Math.max(0, tk.index - 8), tk.index);
            const after = body.slice(tokenRe.lastIndex, Math.min(body.length, tokenRe.lastIndex + 8));
            const near = before + ' ' + after;
            const refersToOther = (nameRe && nameRe.test(near)) || /(你|他|她|你们|他们|她们|别人|人家)/.test(near) || /(你|他|她)(?=\s*$)/.test(before);
            if (refersToOther) continue;
            if (ownAmt !== null) {
                out += body.slice(last, tk.index) + Number(ownAmt).toFixed(2);
                last = tokenRe.lastIndex;
                changed = true;
            } else {
                falseClaim = true;
            }
        }
        if (falseClaim) return null;
        if (changed) body = out + body.slice(last);

        // 2) 没抢到的人却用文字认领（没出现金额，或已提到别人时放行）
        if (ownAmt === null) {
            const cleanedClaim = body.replace(/没抢到红包|没领到红包|没抢到|没领到|没抢着|没中|没拿到|没收到|抢不到|领不到|没有红包|没红包/g, '');
            const resemblesGrabClaim = /(抢到|领到了?|抢了|领了|手气最佳|运气王|手气王)/.test(cleanedClaim);
            const mentionsSomeone = (nameRe && nameRe.test(body)) || /(你|他|她|你们|他们|她们)/.test(body);
            if (resemblesGrabClaim && !mentionsSomeone) return null;
        }

        // 3) 不是运气王却自称手气最佳/运气王：仅清理明显在说自己的那部分
        if (!ownIsLucky) {
            body = body.replace(/(?:我(?:才|就)?是|本人是|我是)?\s*(?:手气最佳|运气王|手气王|手气最好|运气最好)/g, function (full, offset, str) {
                const pre = str.slice(Math.max(0, offset - 12), offset);
                const post = str.slice(offset + full.length, offset + full.length + 8);
                if (nameRe && (nameRe.test(pre) || nameRe.test(post))) return full;
                if (/(你|他|她)(?!们)/.test(pre.slice(-4))) return full;
                return '';
            });
            body = body.replace(/\s*[，,、]\s*(?=[！!。？?]|$)/g, '').replace(/^[\s，,、]+/, '').trim();
            if (!body) return null;
        }

        return '[' + prefix + body + ']';
    } catch (e) {
        return content;
    }
}
window.fixGroupRedPacketReplyText = fixGroupRedPacketReplyText;

function injectGossipContext(chat, historySlice) {
    if (!chat.allowGossip || !chat.privateSessions) return historySlice;

    const startTime = historySlice.length > 0 ? historySlice[0].timestamp : 0;
    const privateMessages = [];

    Object.values(chat.privateSessions).forEach(session => {
        if (session.history && session.history.length > 0) {
            session.history.forEach(pMsg => {
                if (pMsg.timestamp >= startTime) {
                    if (pMsg.isEndCommand) {
                        // 结束指令直接注入
                        privateMessages.push({
                            role: 'assistant',
                            content: pMsg.content,
                            timestamp: pMsg.timestamp,
                            isPrivateContext: true
                        });
                    } else {
                        // 普通私聊消息需要包装
                        const receiver = session.memberNames.find(n => n !== pMsg.sender);
                        if (receiver) {
                            privateMessages.push({
                                role: 'assistant',
                                content: `[Private: ${pMsg.sender} -> ${receiver}: ${pMsg.content}]`,
                                timestamp: pMsg.timestamp,
                                isPrivateContext: true
                            });
                        }
                    }
                }
            });
        }
    });

    if (privateMessages.length > 0) {
        const newHistory = historySlice.concat(privateMessages);
        newHistory.sort((a, b) => a.timestamp - b.timestamp);
        return newHistory;
    }

    return historySlice;
}
