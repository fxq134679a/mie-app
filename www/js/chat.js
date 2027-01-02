// --- 核心聊天逻辑 (js/chat.js) ---
// 此文件保留核心入口和胶水代码，具体功能已拆分至 js/modules/chat_*.js

// 全局函数：显示红包详情
window.showRedPacketDetails = function(message, chat) {
    const modal = document.getElementById('red-packet-details-modal');
    if (!modal) return;

    const amountElem = document.getElementById('red-packet-modal-amount');
    const infoElem = document.getElementById('red-packet-modal-info');
    const listElem = document.getElementById('red-packet-detail-list');

    const isExclusive = message.hbGroupType === 'exclusive' || !!message.hbExclusiveToId;
    const totalCount = message.count || 1;

    // 设置金额
    let myAmount = 0;
    if (message.distributions && message.distributions['user_me'] !== undefined) {
        myAmount = Number(message.distributions['user_me']) || 0;
    } else if (isExclusive && message.senderId === 'user_me') {
        myAmount = Number(message.totalAmount) || 0;
    }
    amountElem.innerHTML = `${myAmount.toFixed(2)}<span>元</span>`;

    // 设置信息
    const grabbedCount = message.distributions ? Object.keys(message.distributions).length : 0;
    if (isExclusive) {
        const targetId = String(message.hbExclusiveToId || '');
        const targetName = message.hbExclusiveToName || '指定成员';
        const targetAmt = message.distributions
            ? message.distributions[targetId === 'user_me' ? 'user_me' : targetId]
            : undefined;
        infoElem.textContent = `专属红包 · 只给 ${targetName}${targetAmt !== undefined ? ' · 已领取' : ' · 待领取'}`;
    } else {
        infoElem.textContent = `共 ${totalCount} 个红包，已领取 ${grabbedCount}/${totalCount} 个`;
    }

    // 渲染列表
    listElem.innerHTML = '';
    if (message.distributions) {
        // 找出运气王
        let maxAmount = 0;
        let luckyId = null;
        if (!isExclusive) {
            Object.entries(message.distributions).forEach(([id, amt]) => {
                if (amt > maxAmount) {
                    maxAmount = amt;
                    luckyId = id;
                }
            });
        }

        Object.entries(message.distributions).forEach(([memId, amt]) => {
            let name = '未知成员';
            let avatar = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
            
            if (memId === 'user_me') {
                name = chat.me ? chat.me.nickname : '我';
                avatar = chat.me ? chat.me.avatar : 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';
            } else {
                const member = chat.members ? (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, memId, null) : null;
                if (member) {
                    name = member.groupNickname;
                    avatar = member.avatar;
                }
            }
            
            const isLucky = !isExclusive && memId === luckyId;
            const timeStr = new Date(message.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});

            const itemDiv = document.createElement('div');
            itemDiv.className = 'red-packet-detail-item';
            itemDiv.innerHTML = `
                <div class="red-packet-detail-user">
                    <img src="${avatar}" class="red-packet-detail-avatar">
                    <div class="red-packet-detail-name-time">
                        <span class="red-packet-detail-name">${name}</span>
                        <span class="red-packet-detail-time">${timeStr}</span>
                    </div>
                </div>
                <div class="red-packet-detail-amount-box">
                    <span class="red-packet-detail-amount">${amt.toFixed(2)}元</span>
                    ${isLucky ? '<span class="red-packet-detail-luck"><svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z"/></svg>运气王</span>' : ''}
                </div>
            `;
            listElem.appendChild(itemDiv);
        });
    }
    if (isExclusive && !listElem.children.length) {
        const empty = document.createElement('div');
        empty.className = 'red-packet-detail-empty';
        empty.textContent = `等待 ${message.hbExclusiveToName || '指定成员'} 领取`;
        listElem.appendChild(empty);
    }

    modal.classList.add('visible');
};

function setupChatRoom() {
    // 重新获取 DOM 元素，因为它们可能是动态注入的
    chatRoomScreen = document.getElementById('chat-room-screen');
    chatExpansionPanel = document.getElementById('chat-expansion-panel');
    panelFunctionArea = document.getElementById('panel-function-area');
    panelStickerArea = document.getElementById('panel-sticker-area');
    messageArea = document.getElementById('message-area');
    chatRoomHeaderDefault = document.getElementById('chat-room-header-default');
    chatRoomHeaderSelect = document.getElementById('chat-room-header-select');
    multiSelectBar = document.getElementById('multi-select-bar');
    multiSelectTitle = document.getElementById('multi-select-title');
    selectCount = document.getElementById('select-count');
    deleteSelectedBtn = document.getElementById('delete-selected-btn');
    chatRoomTitle = document.getElementById('chat-room-title');
    chatRoomStatusText = document.getElementById('chat-room-status-text');
    typingIndicator = document.getElementById('typing-indicator');
    messageInput = document.getElementById('message-input');
    getReplyBtn = document.getElementById('get-reply-btn');
    regenerateBtn = document.getElementById('regenerate-btn');

    const memoryJournalBtn = document.getElementById('memory-journal-btn');
    const deleteHistoryBtn = document.getElementById('delete-history-btn');
    const toggleExpansionBtn = document.getElementById('toggle-expansion-btn');
    const charStatusBtn = document.getElementById('char-status-btn');
    const statusOverlay = document.getElementById('char-status-overlay');
    const statusContent = document.getElementById('char-status-content');
    let statusFav = null; // 当前打开的状态栏 { slidesData, swiper }，供收藏按钮使用

    /* 聊天顶部状态栏入口：点击圆点或旁边的状态文字都能打开状态栏 */
    const openStatusPanel = () => {
        const char = db.characters.find(c => c.id === currentChatId);
        if (!char || !char.statusPanel || !char.statusPanel.enabled) return;

        statusContent.innerHTML = ''; // Clear previous content

            // Prepare data: combine history and current if needed
            let slidesData = [];
            if (char.statusPanel.history && char.statusPanel.history.length > 0) {
                // history is [newest, older, oldest...]
                // We want to display newest last (on the right), so history is on the left
                slidesData = [...char.statusPanel.history].reverse();
            } else if (char.statusPanel.currentStatusHtml) {
                slidesData = [{ html: char.statusPanel.currentStatusHtml, timestamp: Date.now() }];
            }

            if (slidesData.length === 0) {
                statusContent.innerHTML = '<p style="text-align:center; color:#999;">暂无状态信息</p>';
                statusOverlay.classList.add('visible');
                return;
            }

            // Build Swiper Structure
            const swiper = document.createElement('div');
            swiper.className = 'status-swiper';

            // Helper function for Lazy Loading
            const loadSlideContent = (index) => {
                if (index < 0 || index >= slidesData.length) return;
                const slide = swiper.children[index];
                if (!slide) return;
                const slideInner = slide.querySelector('.status-slide-inner');
                if (slideInner.hasChildNodes()) return; // Already loaded

                const item = slidesData[index];
                const htmlContent = item.html;
                if (htmlContent.includes('<!DOCTYPE html>') || htmlContent.includes('<html') || htmlContent.includes('<style') || htmlContent.includes('<script')) {
                    const iframe = document.createElement('iframe');
                    iframe.setAttribute('sandbox', 'allow-scripts');
                    iframe.style.cssText = "width: 100%; height: 100%; min-height: 80vh; border: none; background: transparent; display: block;";
                    iframe.srcdoc = processTemplate(htmlContent, char);
                    slideInner.appendChild(iframe);
                } else {
                    slideInner.innerHTML = processTemplate(htmlContent, char);
                }
            };

            // Create empty slides first
            slidesData.forEach((item, index) => {
                const slide = document.createElement('div');
                slide.className = 'status-slide';
                
                const slideInner = document.createElement('div');
                slideInner.className = 'status-slide-inner';
                // Content will be loaded lazily
                
                slide.appendChild(slideInner);
                swiper.appendChild(slide);
            });

            // Indicator
            const indicator = document.createElement('div');
            indicator.className = 'status-indicator';
            indicator.textContent = `${slidesData.length} / ${slidesData.length}`;

            statusContent.appendChild(swiper);
            statusContent.appendChild(indicator);

            // 记录当前轮播数据，收藏按钮取「正在看的那页」
            statusFav = { slidesData, swiper };

            // Initial Load: Load the last slide (newest) and previous ones
            const lastIndex = slidesData.length - 1;
            loadSlideContent(lastIndex);
            if (lastIndex > 0) loadSlideContent(lastIndex - 1);
            if (lastIndex > 1) loadSlideContent(lastIndex - 2);

            // Scroll to the end (newest) initially
            setTimeout(() => {
                swiper.style.scrollBehavior = 'auto';
                swiper.scrollLeft = swiper.scrollWidth;
                setTimeout(() => {
                    swiper.style.scrollBehavior = 'smooth';
                }, 50);
                updateStatusFavStar();
            }, 0);

            // Scroll Listener for Indicator & Lazy Loading
            swiper.addEventListener('scroll', () => {
                const width = swiper.offsetWidth;
                if (width > 0) {
                    const currentIndex = Math.round(swiper.scrollLeft / width);
                    indicator.textContent = `${currentIndex + 1} / ${slidesData.length}`;
                    updateStatusFavStar();

                    // Lazy load adjacent slides (current +/- 2)
                    for (let i = currentIndex - 2; i <= currentIndex + 2; i++) {
                        loadSlideContent(i);
                    }
                }
            });

            statusOverlay.classList.add('visible');
    };

    if (charStatusBtn) {
        charStatusBtn.addEventListener('click', openStatusPanel);
    }
    const chatRoomSubtitle = document.getElementById('chat-room-subtitle');
    if (chatRoomSubtitle) {
        chatRoomSubtitle.addEventListener('click', (e) => {
            if (e.target.closest('button, a')) return;
            openStatusPanel();
        });
        chatRoomSubtitle.setAttribute('role', 'button');
        chatRoomSubtitle.setAttribute('tabindex', '0');
        chatRoomSubtitle.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openStatusPanel();
            }
        });
    }

    // 收藏按钮：把正在看的那页状态栏存进「更多 → 收藏库」（keepsake）
    // 已收藏时星星变黄，再点一次取消收藏
    const favoriteStatusBtn = document.getElementById('favorite-status-btn');
    // 判断某一页状态栏是否已收藏：新数据按 statusTs 匹配，旧数据兜底按 html 全文比对
    const findStatusFavRec = (item) => {
        if (!window.Keepsake || !item) return null;
        return window.Keepsake.items.find(x =>
            x.kind === 'status' && x.charId === currentChatId &&
            (x.statusTs !== undefined ? x.statusTs === item.timestamp : x.html === item.html)
        ) || null;
    };
    const updateStatusFavStar = () => {
        if (!favoriteStatusBtn) return;
        if (!statusFav || !statusFav.slidesData || !statusFav.slidesData.length) {
            favoriteStatusBtn.classList.remove('fav-on');
            return;
        }
        const { slidesData, swiper } = statusFav;
        const width = swiper.offsetWidth || 1;
        let idx = Math.round(swiper.scrollLeft / width);
        idx = Math.max(0, Math.min(slidesData.length - 1, idx));
        favoriteStatusBtn.classList.toggle('fav-on', !!findStatusFavRec(slidesData[idx]));
    };
    if (favoriteStatusBtn) {
        favoriteStatusBtn.addEventListener('click', () => {
            if (!window.Keepsake) { showToast('收藏库不可用'); return; }
            if (!statusFav || !statusFav.slidesData || !statusFav.slidesData.length) { showToast('没有可收藏的状态'); return; }
            const { slidesData, swiper } = statusFav;
            const width = swiper.offsetWidth || 1;
            let idx = Math.round(swiper.scrollLeft / width);
            idx = Math.max(0, Math.min(slidesData.length - 1, idx));
            const item = slidesData[idx];
            if (!item || !item.html) { showToast('这一页状态不能收藏'); return; }
            const char = db.characters.find(c => c.id === currentChatId);
            const existed = findStatusFavRec(item);
            if (existed) {
                // 已收藏 → 取消收藏
                window.Keepsake.remove(existed.id);
                favoriteStatusBtn.classList.remove('fav-on');
                showToast('已取消收藏');
                return;
            }
            const d = new Date();
            const p2 = n => String(n).padStart(2, '0');
            const title = `状态栏 · ${p2(d.getMonth() + 1)}.${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
            window.Keepsake.add({
                kind: 'status', who: 'you', t: title,
                charId: currentChatId,
                charName: (char && (char.realName || char.name)) || 'Ta',
                html: item.html,
                statusTs: item.timestamp,
                timestamp: Date.now()
            });
            favoriteStatusBtn.classList.add('fav-on');
            showToast('已收藏到收藏库');
        });
    }
    
    if (statusOverlay) {
        statusOverlay.addEventListener('click', (e) => {
            // 点空白处关闭：内容容器铺满整个覆盖层，不能用 target === overlay 判断。
            // 状态内容里的交互元素（快捷回复 / 按钮 / 链接 / iframe 本体）点了不关，
            // 其余（容器空白、非交互区域）一律关闭
            if (e.target.closest('button, a, input, iframe, [data-send-msg]')) return;
            statusOverlay.classList.remove('visible');
        });
    }

    // 状态栏交互事件委托
    if (statusContent) {
        statusContent.addEventListener('click', (e) => {
            const target = e.target.closest('[data-send-msg]');
            if (target) {
                const msg = target.dataset.sendMsg;
                if (msg) {
                    const input = document.getElementById('message-input');
                    if (input) {
                        input.value = msg;
                        document.getElementById('send-message-btn').click();
                        // 关闭状态栏面板
                        statusOverlay.classList.remove('visible');
                    }
                }
            }
        });
    }

    if (toggleExpansionBtn) {
        toggleExpansionBtn.addEventListener('click', () => {
            if (chatExpansionPanel.classList.contains('visible') && panelFunctionArea.style.display !== 'none') {
                showPanel('none');
            } else {
                showPanel('function');
            }
        });
    }

    if (memoryJournalBtn) {
        memoryJournalBtn.addEventListener('click', () => {
            // 从聊天进来：返回键指向聊天室（日记 App 入口会另行改为 diary-screen）
            if (typeof odFromDiaryApp !== 'undefined') odFromDiaryApp = false;
            if (typeof odDiaryView !== 'undefined') odDiaryView = false;
            const bb = document.querySelector('#memory-journal-screen .back-btn');
            if (bb) bb.dataset.target = 'chat-room-screen';
            renderJournalList();
            switchScreen('memory-journal-screen');
            showPanel('none');
        });
    }

    /* 功能栏「日记」：打开这个角色的 Our Diaries 书架 */
    const chatDiaryBtn = document.getElementById('chat-diary-btn');
    if (chatDiaryBtn) {
        chatDiaryBtn.addEventListener('click', () => {
            showPanel('none');
            if (currentChatType !== 'private') { showToast('群聊没有日记本，点「总结」看群聊纪要'); return; }
            if (typeof odFromDiaryApp !== 'undefined') odFromDiaryApp = false;
            if (typeof odDiaryView !== 'undefined') odDiaryView = true;
            const bb = document.querySelector('#memory-journal-screen .back-btn');
            if (bb) bb.dataset.target = 'chat-room-screen';
            renderJournalList();
            switchScreen('memory-journal-screen');
        });
    }

    if (deleteHistoryBtn) {
        deleteHistoryBtn.addEventListener('click', () => {
            openDeleteChunkModal();
            showPanel('none'); 
        });
    }

    const shopBtn = document.getElementById('shop-btn');
    if (shopBtn) {
        shopBtn.addEventListener('click', () => {
            if (typeof openShopScreen === 'function') {
                openShopScreen();
                showPanel('none');
            } else {
                showToast('商城模块未加载');
            }
        });
    }

    const videoCallBtn = document.getElementById('video-call-btn');
    if (videoCallBtn) {
        videoCallBtn.addEventListener('click', () => {
            if (window.VideoCallModule) {
                window.VideoCallModule.showCallTypeModal();
                showPanel('none');
            } else {
                showToast('视频通话模块未加载');
            }
        });
    }

    const groupVoiceBtn = document.getElementById('group-voice-btn');
    if (groupVoiceBtn) {
        groupVoiceBtn.addEventListener('click', () => {
            if (window.GroupVoiceCall) {
                if (typeof window.GroupVoiceCall.openInvitePicker === 'function') window.GroupVoiceCall.openInvitePicker();
                else window.GroupVoiceCall.open();
                showPanel('none');
            } else {
                showToast('群语音模块未加载');
            }
        });
    }

    const groupPollBtn = document.getElementById('group-poll-btn');
    if (groupPollBtn) {
        groupPollBtn.addEventListener('click', () => {
            showPanel('none');
            if (window.GroupActivities) window.GroupActivities.openPollCreator();
            else showToast('群投票模块未加载');
        });
    }
    const groupSolitaireBtn = document.getElementById('group-solitaire-btn');
    if (groupSolitaireBtn) {
        groupSolitaireBtn.addEventListener('click', () => {
            showPanel('none');
            if (window.GroupActivities) window.GroupActivities.openSolitaireCreator();
            else showToast('群接龙模块未加载');
        });
    }

    const nurseryBtn = document.getElementById('chat-nursery-btn');
    if (nurseryBtn) {
        nurseryBtn.addEventListener('click', () => {
            if (currentChatType !== 'private') return;
            showPanel('none');
            if (window.CrabNursery && typeof window.CrabNursery.open === 'function') {
                window.CrabNursery.open(currentChatId, currentChatType);
            } else {
                window.dispatchEvent(new CustomEvent('mie:nursery-open', { detail: { chatId: currentChatId, chatType: currentChatType } }));
            }
        });
    }

    const charGalleryManageBtn = document.getElementById('char-gallery-manage-btn');
    if (charGalleryManageBtn) {
        charGalleryManageBtn.addEventListener('click', () => {
            if (typeof openGalleryManager === 'function') {
                openGalleryManager();
                showPanel('none');
            } else {
                showToast('相册功能未加载');
            }
        });
    }

    const redPacketBtn = document.getElementById('red-packet-btn');
    if (redPacketBtn) {
        redPacketBtn.addEventListener('click', () => {
            if (currentChatType !== 'group') {
                if (window.Hongbao && typeof window.Hongbao.openSendPage === 'function') {
                    window.Hongbao.openSendPage();
                    showPanel('none');
                } else {
                    showToast('红包模块未加载');
                }
                return;
            }
            if (typeof window.openGroupRedPacketModal === 'function') {
                window.openGroupRedPacketModal();
                showPanel('none');
                return;
            }
            document.getElementById('send-red-packet-form').reset();
            document.getElementById('send-red-packet-modal').classList.add('visible');
            showPanel('none');
        });
    }

    const closeRedPacketDetailsBtn = document.getElementById('close-red-packet-details-btn');
    if (closeRedPacketDetailsBtn) {
        closeRedPacketDetailsBtn.addEventListener('click', () => {
            document.getElementById('red-packet-details-modal').classList.remove('visible');
        });
    }

    document.getElementById('send-message-btn').addEventListener('click', sendMessage);
    document.getElementById('send-message-btn').addEventListener('touchend', (e) => {
        e.preventDefault();
        sendMessage();
        setTimeout(() => {
            messageInput.focus();
        }, 50);
    });
    // === Enter / 发送键：覆盖桌面 keydown + iOS 虚拟键盘 beforeinput ===
    // iOS 虚拟键盘 Enter 行为很乱：
    //   中文输入法合成态 Enter 只触发 compositionend，不触发 keydown('Enter')
    //   部分 iOS 版本 Enter 只触发 beforeinput（inputType='insertParagraph'）
    //   外接键盘才稳定触发 keydown('Enter')
    // 策略：三路并行 + IME isComposing 守卫
    let imeComposing = false;
    messageInput.addEventListener('compositionstart', () => { imeComposing = true; });
    messageInput.addEventListener('compositionend', () => {
        imeComposing = false;
        // 中文输入法按 Enter 选词后，如果此时 input 里已经有完整文本（不再是 composition），
        // 则延迟 50ms 检查用户是不是紧接着又按了一次 Enter 要发送 — 这一层交给下面的 keydown/beforeinput 处理
    });

    const trySendFromEnter = (e) => {
        // 守卫1：IME 合成中（中文选词阶段），绝对不发送
        if (imeComposing || e.isComposing || e.keyCode === 229) return;
        // 守卫2：Shift+Enter 留给未来做换行（现在 input 单行，忽略）
        if (e.shiftKey) return;
        // 守卫3：正在生成回复中
        if (isGenerating) return;
        // 守卫3.5：@ 提及选择面板打开时，Enter 先选中第一个候选而不是发送
        if (typeof trySelectFirstMention === 'function' && trySelectFirstMention()) { e.preventDefault(); return; }
        // 守卫4：空文本不发
        if (!messageInput.value.trim()) return;

        e.preventDefault();
        sendMessage();
    };

    // 路径 A：标准 keydown（桌面端、iOS 外接键盘、英文键盘 Enter、中文键盘已结束合成后的 Enter）
    messageInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        trySendFromEnter(e);
    });

    // 路径 B：iOS 虚拟键盘 beforeinput 兜底
    // iOS 16+ 虚拟键盘 Enter 可能只给 beforeinput 不给 keydown；中文输入法合成后的 Enter 也是
    messageInput.addEventListener('beforeinput', (e) => {
        if (!e.data && e.inputType === 'insertParagraph') {
            // insertParagraph == iOS 虚拟键盘按 Enter
            trySendFromEnter(e);
        }
    });

    // 监听输入框聚焦事件：自动收起底部面板，避免与键盘冲突
    messageInput.addEventListener('focus', () => {
        if (chatExpansionPanel.classList.contains('visible')) {
            // 立即禁用动画，防止键盘弹出时面板被顶起
            chatExpansionPanel.classList.add('no-transition');
            showPanel('none');
            // 恢复动画属性
            setTimeout(() => {
                chatExpansionPanel.classList.remove('no-transition');
            }, 100);
        }
    });

    // 群聊 @ 提及：输入 @（行首或空格后）弹出成员选择面板
    messageInput.addEventListener('input', () => {
        if (typeof updateMentionPicker === 'function') updateMentionPicker();
    });

    getReplyBtn.addEventListener('click', () => {
        const _relBusy = (typeof isGenerating !== 'undefined' && isGenerating);
        const _replyPromise = getAiReply(currentChatId, currentChatType);
        if (!_relBusy && currentChatType === 'group' && typeof window.noteGroupReplyTriggerClick === 'function') {
            window.noteGroupReplyTriggerClick(currentChatId, _replyPromise);
        }
    });
    regenerateBtn.addEventListener('click', handleRegenerate);
    
    messageArea.addEventListener('click', (e) => {
        if (isDebugMode) {
            const messageWrapper = e.target.closest('.message-wrapper');
            if (messageWrapper) {
                startDebugEdit(messageWrapper.dataset.id);
                return; 
            }
        }

        if (chatExpansionPanel.classList.contains('visible')) {
            showPanel('none');
            return;
        }

        if (e.target && e.target.id === 'load-more-btn') {
            loadMoreMessages();
        } else if (isInMultiSelectMode) {
            const messageWrapper = e.target.closest('.message-wrapper');
            if (messageWrapper) {
                toggleMessageSelection(messageWrapper.dataset.id);
            }
        } else {
            /* 群聊：点击消息头像 → 成员资料卡 */
            const avatarCardEl = e.target.closest('.message-avatar');
            if (avatarCardEl && currentChatType === 'group') {
                const cardWrap = avatarCardEl.closest('.message-wrapper');
                const groupChat = db.groups.find(g => g.id === currentChatId);
                const cardMsg = groupChat && cardWrap ? groupChat.history.find(m => m.id === cardWrap.dataset.id) : null;
                if (groupChat && cardMsg && cardMsg.role !== 'user' && typeof openGroupMemberCard === 'function') {
                    openGroupMemberCard(groupChat, cardMsg);
                }
                return;
            }

            const voiceBubble = e.target.closest('.voice-bubble');
            if (voiceBubble) {
                const transcript = voiceBubble.closest('.message-wrapper').querySelector('.voice-transcript');
                if (transcript) {
                    transcript.classList.toggle('active');
                }
            }
            
            const bilingualBubble = e.target.closest('.bilingual-bubble');
            if (bilingualBubble) {
                const translationText = bilingualBubble.closest('.message-wrapper').querySelector('.translation-text');
                if (translationText) {
                    translationText.classList.toggle('active');
                }
            }

            const pvCard = e.target.closest('.pv-card');
            if (pvCard) {
                if (pvCard.classList.contains('pdf-flip')) {
                    // 翻面卡：点击照片翻转显示描述，再点翻回
                    pvCard.classList.toggle('is-flipped');
                } else {
                    const imageOverlay = pvCard.querySelector('.pv-card-image-overlay');
                    const footer = pvCard.querySelector('.pv-card-footer');
                    if (imageOverlay) imageOverlay.classList.toggle('hidden');
                    if (footer) footer.classList.toggle('hidden');
                }
            }
            // 非 pv-card 的翻面卡（真实照片、朋友圈动态图）
            const pdfCard = !pvCard ? e.target.closest('.pdf-flip') : null;
            if (pdfCard) {
                pdfCard.classList.toggle('is-flipped');
            }
            const giftCard = e.target.closest('.gift-card');
            if (giftCard) {
                const description = giftCard.closest('.message-wrapper').querySelector('.gift-card-description');
                if (description) {
                    description.classList.toggle('active');
                }
            }
            const transferCard = e.target.closest('.transfer-card.received-transfer');
            if (transferCard && currentChatType === 'private') {
                const messageWrapper = transferCard.closest('.message-wrapper');
                const messageId = messageWrapper.dataset.id;
                const character = db.characters.find(c => c.id === currentChatId);
                const message = character.history.find(m => m.id === messageId);
                if (message && message.transferStatus === 'pending') {
                    handleReceivedTransferClick(messageId);
                }
            }
        }
    });
    
    messageArea.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (e.target.id === 'load-more-btn' || isInMultiSelectMode) return;

        //  Suppress context menu on avatar (for AvatarPuff long-press)
        if (e.target.closest('.message-avatar')) return;

        const messageWrapper = e.target.closest('.message-wrapper');
        if (!messageWrapper) {
            if (e.target.closest('#message-area') && typeof csOpenBgStickerPicker === 'function') {
                csOpenBgStickerPicker(e.clientX, e.clientY);
            }
            return;
        }
        handleMessageLongPress(messageWrapper, e.clientX, e.clientY);
    });

    messageArea.addEventListener('touchstart', (e) => {
        if (e.target.id === 'load-more-btn') return;

        //  Suppress long-press menu when touch starts on avatar (for AvatarPuff)
        if (e.target.closest('.message-avatar')) {
            return;
        }

        const messageWrapper = e.target.closest('.message-wrapper');
        if (!messageWrapper) {
            if (e.target.closest('#message-area') && typeof csOpenBgStickerPicker === 'function') {
                clearTimeout(csBgLongPressTimer);
                csBgLongPressTimer = setTimeout(() => {
                    const touch = e.touches[0];
                    if (touch) csOpenBgStickerPicker(touch.clientX, touch.clientY);
                }, 450);
            }
            return;
        }
        longPressTimer = setTimeout(() => {
            const touch = e.touches[0];
            handleMessageLongPress(messageWrapper, touch.clientX, touch.clientY);
        }, 400);
    });
    messageArea.addEventListener('touchend', () => {
        clearTimeout(longPressTimer);
        clearTimeout(csBgLongPressTimer);
    });
    messageArea.addEventListener('touchmove', () => {
        clearTimeout(longPressTimer);
        clearTimeout(csBgLongPressTimer);
    });

    // 滑到顶自动加载更早的消息：只认用户自己滑（触摸/滚轮/拖动），
    // 程序把 scrollTop 设成 0 不会连环触发；rAF 节流，一帧最多检查一次。
    (function setupChatAutoLoadOlder() {
        if (!messageArea || messageArea.dataset.autoLoadOlderBound === '1') return;
        messageArea.dataset.autoLoadOlderBound = '1';
        let lastInputAt = 0;
        let lockUntil = 0;
        let rafId = 0;
        const markInput = () => { lastInputAt = Date.now(); };
        messageArea.addEventListener('touchmove', markInput, { passive: true });
        messageArea.addEventListener('wheel', markInput, { passive: true });
        messageArea.addEventListener('pointerdown', markInput, { passive: true });
        messageArea.addEventListener('scroll', () => {
            if (rafId) return;
            rafId = requestAnimationFrame(() => {
                rafId = 0;
                const now = Date.now();
                if (now - lastInputAt > 1200 || now < lockUntil) return;
                const room = document.getElementById('chat-room-screen');
                if (!room || !room.classList.contains('active')) return;
                if (document.body.classList.contains('c-mode') || document.body.classList.contains('a-mode')) return;
                if (typeof isInMultiSelectMode !== 'undefined' && isInMultiSelectMode) return;
                if (messageArea.scrollTop > 48) return;
                const loadBtn = document.getElementById('load-more-btn');
                if (!loadBtn || !messageArea.contains(loadBtn)) return;
                lockUntil = now + 450;
                loadMoreMessages();
            });
        }, { passive: true });
    })();

    /* 桌面端：鼠标左键按住 500ms 触发长按菜单（右键 contextmenu 已单独处理） */
    let _mouseLPTimer = null, _mouseLPStart = null, _mouseLPOpen = false;
    messageArea.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        if (e.target.id === 'load-more-btn' || isInMultiSelectMode) return;
        if (e.target.closest('.message-avatar')) return;
        const messageWrapper = e.target.closest('.message-wrapper');
        if (!messageWrapper) return;
        _mouseLPStart = { x: e.clientX, y: e.clientY };
        const sx = e.clientX, sy = e.clientY;
        clearTimeout(_mouseLPTimer);
        _mouseLPTimer = setTimeout(() => {
            _mouseLPOpen = true;
            try {
                if (window.getSelection) window.getSelection().removeAllRanges();
                handleMessageLongPress(messageWrapper, sx, sy);
            } finally {
                setTimeout(() => { _mouseLPOpen = false; }, 350);
            }
        }, 500);
    });
    messageArea.addEventListener('mousemove', (e) => {
        if (_mouseLPStart && (Math.abs(e.clientX - _mouseLPStart.x) > 10 || Math.abs(e.clientY - _mouseLPStart.y) > 10)) {
            clearTimeout(_mouseLPTimer);
        }
    });
    ['mouseup', 'mouseleave'].forEach(ev => messageArea.addEventListener(ev, () => clearTimeout(_mouseLPTimer)));
    /* 长按松手的那一下 click 会把刚弹出的菜单关掉，捕获阶段吞掉这一下 */
    messageArea.addEventListener('click', (e) => {
        if (_mouseLPOpen) { e.stopPropagation(); e.preventDefault(); }
    }, true);

    const messageEditForm = document.getElementById('message-edit-form');
    if(messageEditForm) {
        messageEditForm.addEventListener('submit', (e) => {
            e.preventDefault();
            saveMessageEdit();
        });
    }

    const cancelEditModalBtn = document.getElementById('cancel-edit-modal-btn');
    if(cancelEditModalBtn) {
        cancelEditModalBtn.addEventListener('click', cancelMessageEdit);
    }

    const hideTimestampBtn = document.getElementById('hide-timestamp-btn');
    if (hideTimestampBtn) {
        hideTimestampBtn.addEventListener('click', () => {
            if (!editingMessageId) return;
            
            const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
            const messageIndex = chat.history.findIndex(m => m.id === editingMessageId);
            
            let targetTime;
            if (messageIndex > 0) {
                const prevMsg = chat.history[messageIndex - 1];
                targetTime = prevMsg.timestamp + 60000; 
            } else {
                targetTime = Date.now(); 
            }
            
            const date = new Date(targetTime);
            const Y = date.getFullYear();
            const M = String(date.getMonth() + 1).padStart(2, '0');
            const D = String(date.getDate()).padStart(2, '0');
            const h = String(date.getHours()).padStart(2, '0');
            const m = String(date.getMinutes()).padStart(2, '0');
            
            const timestampInput = document.getElementById('message-edit-timestamp');
            if (timestampInput) {
                timestampInput.value = `${Y}-${M}-${D}T${h}:${m}`;
            }
        });
    }

    /* 多选栏四个按钮已改为 chat_ops.js 里的 document 级事件委托：
       不依赖本函数执行成功与否（一旦 setup 中途报错，这里的直连绑定会全部丢失，表现为按钮“没有反应”） */
    document.getElementById('close-capture-modal-btn').addEventListener('click', () => {
        const m = document.getElementById('capture-result-modal');
        m.classList.remove('visible', 'drawer-open');
        const convo = document.getElementById('capture-convo');
        if (convo) convo.innerHTML = '';
        const prev = document.getElementById('capture-preview-container');
        if (prev) prev.innerHTML = '';
    });
    document.getElementById('cancel-reply-btn').addEventListener('click', cancelQuoteReply);
}

function renderCharBlockBanner(chat) {
    const el = document.getElementById('char-block-banner');
    if (!el) return;
    const isPrivate = !!(chat && db.characters && db.characters.some(c => c.id === chat.id));
    const isFriendRemoved = !!(isPrivate && chat.friendRemoved);
    const room = document.getElementById('chat-room-screen');
    if (room) room.classList.toggle('friend-removed', isFriendRemoved);
    const mi = document.getElementById('message-input');
    if (mi) mi.disabled = isFriendRemoved;
    const grb = document.getElementById('get-reply-btn');
    if (grb) grb.disabled = isFriendRemoved;
    const sendBtn = document.getElementById('send-message-btn');
    if (sendBtn) sendBtn.disabled = isFriendRemoved;
    if (isFriendRemoved) {
        el.style.display = 'none';
        el.textContent = '';
        return;
    }
    if (isPrivate && chat.blockedByMe) {
        el.innerHTML = `<span class="cbb-text">你已拉黑 ${chat.remarkName || chat.name}，TA 的消息收不到</span><button type="button" class="cbb-alt-btn" onclick="event.stopPropagation();MieAltsUI.quickMineFromBanner('${chat.id}')">换个身份找好友</button>`;
        el.style.display = 'flex';
    } else if (isPrivate && chat.blockedByChar) {
        el.innerHTML = `<span class="cbb-text">你已被 ${chat.remarkName || chat.name} 拉黑，消息 TA 收不到</span><button type="button" class="cbb-alt-btn" onclick="event.stopPropagation();getAiReply('${chat.id}','private')">求 TA 原谅</button>`;
        el.style.display = 'flex';
    } else {
        el.style.display = 'none';
        el.textContent = '';
    }
}

function openChatRoom(chatId, type) {
    /* 小号找本尊的聊天：进房前先把对面头像同步成本尊大号当前头像，避免旧数据空头像/失效头像 */
    try { window.MieAlts && typeof window.MieAlts.repairMineAltAvatars === 'function' && window.MieAlts.repairMineAltAvatars(); } catch (_) { }
    const chat = (type === 'private') ? db.characters.find(c => c.id === chatId) : db.groups.find(g => g.id === chatId);
    if (!chat) return;

    // 通知栏点进来的会话：静音这个角色的后续顶栏通知；
    // 手动（从会话列表等）进入则解除静音，恢复正常通知
    if (window.__muteNotifyNextOpen) {
        window.__muteNotifyNextOpen = false;
        (window.__mutedNotifyChats = window.__mutedNotifyChats || new Set()).add(chatId);
    } else if (window.__mutedNotifyChats && window.__mutedNotifyChats.has(chatId)) {
        window.__mutedNotifyChats.delete(chatId);
    }

    // 迁移旧的私聊数据 (仅群聊)
    if (type === 'group' && chat.privateSessions && typeof migratePrivateSessionsToHistory === 'function') {
        migratePrivateSessionsToHistory(chat);
        saveData(); // 迁移后立即保存
    }

    if (chat.unreadCount && chat.unreadCount > 0) {
        chat.unreadCount = 0;
        saveData();
        renderChatList();
        if (window.MieBadgeSync) window.MieBadgeSync.update(); // 查看后桌面图标角标同步清减
    }
    // 记一下「最近打开过这个聊天」：收藏库封面墙按它 + 最后一条消息的时间排序
    // 不在这里额外 saveData，等下一条消息保存时一起落盘即可
    chat.lastOpenedAt = Date.now();
    exitChatMultiSelectMode();
    cancelMessageEdit();
    if (typeof hideMentionPicker === 'function') hideMentionPicker();
    /* 右上角偷看入口的手机样式跟随角色「专属→手机样式」设置 */
    if (typeof renderPeekPhoneIcon === 'function') renderPeekPhoneIcon(chat);
    /* 「专属→上翻历史时显示未读」：换会话时重接滚动监听并清掉上一个角色的计数 */
    if (window.UnseenBelow) window.UnseenBelow.attach(messageArea);
    chatRoomTitle.textContent = (type === 'private') ? (chat.remarkName || chat.name) : chat.name;
    renderCharBlockBanner(chat);
    if (typeof renderGroupNoticeBanner === 'function') renderGroupNoticeBanner(type === 'group' ? chat : null);
    const subtitle = document.getElementById('chat-room-subtitle');
    if (type === 'private') {
        const isAltTheirs = !!(chat.altOf && chat.altSide === 'theirs');
        /* 顶栏状态只认 AI 的 [角色更新状态为：…] 标记，进聊天就按记录重算一次
           （名字/空格/冒号写歪也认，旧值卡死会被纠正）；小号也重算，但记录里没标记时保留原状态、不显示「在线」。
           不要从状态栏卡片的 HTML 里抓文字（那会抓到模板自己的标题/预设名）。 */
        if (typeof recalculateChatStatus === 'function') recalculateChatStatus(chat);
        const statusText = String(chat.status || '').trim();
        /* 角色小号默认顶部不显示状态栏（也不显示「在线」）；开启状态栏并生成状态后才显示 */
        const hideAltEmptyStatus = isAltTheirs && !statusText;
        subtitle.style.display = (chat.showStatus !== false && !hideAltEmptyStatus) ? 'flex' : 'none';
        chatRoomStatusText.textContent = isAltTheirs ? statusText : (statusText || '在线');
        if (typeof applyStatusDotColor === 'function') applyStatusDotColor(chat.id);
    } else {
        subtitle.style.display = 'none';
    }
    getReplyBtn.style.display = 'inline-flex';
    setChatRoomBgImage(chat.chatBg || null);
    // 带壁纸时底部输入栏/功能面板切换为玻璃质感（css: .chat-has-wallpaper）
    chatRoomScreen.classList.toggle('chat-has-wallpaper', !!chat.chatBg);
    if (typeof csRenderBgStickers === 'function') csRenderBgStickers();
    typingIndicator.style.display = 'none';
    isGenerating = false;
    getReplyBtn.disabled = !!(type === 'private' && chat.friendRemoved);
    currentPage = 1;
    chatRoomScreen.className = chatRoomScreen.className.replace(/\bchat-active-[^ ]+\b/g, '');
    chatRoomScreen.classList.add(`chat-active-${chatId}`);
    
    const avatarRadius = chat.avatarRadius !== undefined ? chat.avatarRadius : 50;
    document.documentElement.style.setProperty('--chat-avatar-radius', `${avatarRadius}%`);

    // 头像大小（角色设置 24~60，默认 36px；圆形/方形头像都按同一尺寸缩放）
    const avatarSize = parseInt(chat.avatarSize, 10);
    if (avatarSize) {
        document.documentElement.style.setProperty('--chat-avatar-size', Math.max(24, Math.min(60, avatarSize)) + 'px');
    } else {
        document.documentElement.style.removeProperty('--chat-avatar-size');
    }

    if (chat.showTimestamp) {
        chatRoomScreen.classList.add('show-timestamp');
    } else {
        chatRoomScreen.classList.remove('show-timestamp');
    }
    chatRoomScreen.classList.remove('timestamp-side');

    chatRoomScreen.classList.remove('timestamp-style-bubble', 'timestamp-style-avatar');
    chatRoomScreen.classList.add(`timestamp-style-${chat.timestampStyle || 'bubble'}`);

    const header = document.getElementById('chat-room-header-default');
    if (chat.titleLayout === 'center') {
        header.classList.add('title-centered');
    } else {
        header.classList.remove('title-centered');
    }

    const journalBtnLabel = document.querySelector('#memory-journal-btn .expansion-item-name');
    if (journalBtnLabel) {
        journalBtnLabel.textContent = '总结';
    }

    /* 日记按钮恢复常显（用户要求：功能栏全部显示，不再隐藏） */
    const mjBtn = document.getElementById('memory-journal-btn');
    if (mjBtn) {
        mjBtn.dataset.panelRule = '';
    }

    /* 日记本只属于私聊角色，群聊里让它不占格子 */
    const diaryBtn = document.getElementById('chat-diary-btn');
    if (diaryBtn) {
        diaryBtn.dataset.panelRule = (type === 'private') ? '' : 'hide';
    }

    const starBtn = document.getElementById('char-status-btn');
    if (starBtn) {
        if (type === 'private' && chat.statusPanel && chat.statusPanel.enabled) {
            starBtn.style.display = 'flex';
        } else {
            starBtn.style.display = 'none';
        }
    }

    const redPacketBtn = document.getElementById('red-packet-btn');
    if (redPacketBtn) {
        redPacketBtn.dataset.panelRule = '';   /* 红包恢复常显（私聊点击会提示仅限群聊使用） */
    }

    /* 群语音只属于群聊，私聊里不占格子 */
    const groupVoiceBtn = document.getElementById('group-voice-btn');
    if (groupVoiceBtn) {
        groupVoiceBtn.dataset.panelRule = (type === 'group') ? '' : 'hide';
    }
    /* 群投票 / 群接龙也只属于群聊 */
    const groupPollRule = document.getElementById('group-poll-btn');
    if (groupPollRule) groupPollRule.dataset.panelRule = (type === 'group') ? '' : 'hide';
    const groupSolitaireRule = document.getElementById('group-solitaire-btn');
    if (groupSolitaireRule) groupSolitaireRule.dataset.panelRule = (type === 'group') ? '' : 'hide';

    /* 通话只属于私聊（一对一），群聊里去掉，避免和群语音重复 */
    const videoCallBtnRule = document.getElementById('video-call-btn');
    if (videoCallBtnRule) {
        videoCallBtnRule.dataset.panelRule = (type === 'private') ? '' : 'hide';
    }

    /* 养崽只跟角色私聊出现（每个角色各养一只） */
    const nurseryBtnRule = document.getElementById('chat-nursery-btn');
    if (nurseryBtnRule) {
        nurseryBtnRule.dataset.panelRule = (type === 'private') ? '' : 'hide';
    }

    /* 小号识破入口：只在还没识破的「角色小号」私聊里出现 */
    if (window.MieAltsUI && typeof window.MieAltsUI.syncSuspectEntry === 'function') {
        try { window.MieAltsUI.syncSuspectEntry(chatId, type); } catch (_) { }
    }

    /* 显隐规则随会话类型变了，让功能集重新分页，否则空出来的格子会留在页面上 */
    if (typeof window.refreshFunctionPanelSwiper === 'function') {
        try { window.refreshFunctionPanelSwiper(); } catch (_) { }
    }

    const peekBtn = document.getElementById('peek-btn');
    if (peekBtn) {
        if (type === 'private') {
            // 顶部查手机图标统一隐藏；自定义气泡 CSS 也由 applyPeekBtnVisibility 统一处理
            peekBtn.style.display = 'flex';   // 清掉群聊分支遗留的 display:none
            if (typeof applyPeekBtnVisibility === 'function') {
                applyPeekBtnVisibility(chat);
            } else {
                // 兜底（脚本加载顺序异常时）：同样统一隐藏，只保留点击热区
                peekBtn.classList.remove('mie-peek-css-takeover');
                peekBtn.classList.add('mie-peek-hidden');
                peekBtn.style.setProperty('opacity', '0', 'important');
                peekBtn.style.setProperty('pointer-events', 'auto', 'important');
            }
            peekBtn.classList.remove('has-unread');
            const badge = document.getElementById('gossip-badge');
            if (badge) badge.style.display = 'none';
        } else {
            // 群聊：清掉私聊遗留的隐身态/自定义接管态，否则群聊八卦入口会跟着看不见
            peekBtn.classList.remove('mie-peek-hidden');
            peekBtn.classList.remove('mie-peek-css-takeover');
            peekBtn.style.setProperty('opacity', '1', 'important');
            if (chat.allowGossip) {
                peekBtn.style.display = 'flex';
                // 检查未读
                const unreadMap = (typeof window.readGroupGossipUnread === 'function') ? window.readGroupGossipUnread(chat) : (gossipUnreadMap || {});
                const hasUnread = Object.values(unreadMap).some(count => count > 0);
                const badge = document.getElementById('gossip-badge');
                if (hasUnread) {
                    peekBtn.classList.add('has-unread');
                    if (badge) badge.style.display = 'block';
                } else {
                    peekBtn.classList.remove('has-unread');
                    if (badge) badge.style.display = 'none';
                }
            } else {
                peekBtn.style.display = 'none';
            }
        }
    }

    updateCustomBubbleStyle(chatId, chat.customBubbleCss, chat.useCustomBubbleCss);
    renderMessages(false, true);
    switchScreen('chat-room-screen');

    // 液态玻璃进度条：进房同步该角色的进度（条保持隐藏，右缘左滑唤出）
    if (window.GlassBar) { try { window.GlassBar.sync(chat); } catch (e) { /* 忽略 */ } }

    //  Attach fidget effects for private chats
    if (type === 'private' && typeof fidgetAttach === 'function') {
        setTimeout(() => fidgetAttach(chatId), 100);
    }

    // 星尘画布：每进一次聊天室重新挂到当前的消息区上（A 模式挂在 #a-log，由 a_mode 自己接手）
    if (window.MieStardust && !(window.AMode && window.AMode.isEnabled && window.AMode.isEnabled())) {
        setTimeout(() => window.MieStardust.attach(), 100);
    }
    
    requestAnimationFrame(() => {
        void document.body.offsetHeight; 
    });
    // 切换角色私聊后，悬浮小崽只保留当前角色的那只
    try { if (window.CrabNursery && typeof window.CrabNursery.syncFloat === 'function') window.CrabNursery.syncFloat(); } catch (e) { /* 忽略 */ }
}

/* ============================================================
   群聊 @ 提及：输入 @ 弹出成员选择（头像+名字），选谁 = 这句话对谁说
   消息会带 message.mentions，AI 生成时提示"这句话是特意对 TA 说的"
   ============================================================ */
let _mentionState = { open: false, tokenStart: -1 };

function hideMentionPicker() {
    _mentionState.open = false;
    _mentionState.tokenStart = -1;
    const picker = document.getElementById('mention-picker');
    if (picker) picker.hidden = true;
}

function updateMentionPicker() {
    if (currentChatType !== 'group') { hideMentionPicker(); return; }
    const chat = db.groups.find(g => g.id === currentChatId);
    if (!chat || !Array.isArray(chat.members) || chat.members.length === 0) { hideMentionPicker(); return; }

    const val = messageInput.value;
    // @ 必须在行首或空格后，且到输入末尾连续（正在打字状态）
    const m = val.match(/(^|\s)@([^\s@]*)$/);
    if (!m) { hideMentionPicker(); return; }

    const q = m[2].toLowerCase();
    const candidates = chat.members.filter(mem => {
        const nick = (mem.groupNickname || '').toLowerCase();
        const real = (mem.realName || '').toLowerCase();
        return !q || nick.includes(q) || real.includes(q);
    }).slice(0, 8);
    if (candidates.length === 0) { hideMentionPicker(); return; }

    renderMentionPicker(candidates, m.index + m[1].length);
}

function renderMentionPicker(candidates, tokenStart) {
    const picker = document.getElementById('mention-picker');
    if (!picker) return;
    picker.innerHTML = '<div class="mention-picker-title">选择要 @ 的成员</div>';
    candidates.forEach((mem, idx) => {
        const row = document.createElement('div');
        row.className = 'mention-item' + (idx === 0 ? ' picked' : '');
        row.innerHTML = `<img src="${mem.avatar || ''}" alt=""><span class="mention-info"><span class="mention-name">${mem.groupNickname || mem.realName}</span>${mem.realName && mem.realName !== mem.groupNickname ? `<span class="mention-real">${mem.realName}</span>` : ''}</span><span class="mention-at">@</span>`;
        row.addEventListener('click', () => selectMention(tokenStart, mem));
        picker.appendChild(row);
    });
    picker.hidden = false;
    _mentionState.open = true;
    _mentionState.tokenStart = tokenStart;
}

function selectMention(tokenStart, member) {
    const val = messageInput.value;
    const head = val.slice(0, tokenStart);
    // 把 @token（@xxx）替换成 "@昵称 "，保留后面已输入的正文
    const tail = val.slice(tokenStart).replace(/^@[^\s@]*/, '');
    messageInput.value = head + '@' + (member.groupNickname || member.realName) + ' ' + tail.replace(/^\s+/, '');
    hideMentionPicker();
    messageInput.focus();
}

// Enter 时的快捷选择：面板开着就先选第一个候选（返回 true 表示已消费按键）
function trySelectFirstMention() {
    if (!_mentionState.open) return false;
    const picker = document.getElementById('mention-picker');
    const first = picker ? picker.querySelector('.mention-item') : null;
    if (!first) { hideMentionPicker(); return false; }
    first.click();
    return true;
}

// 从消息文本解析被 @ 的成员（发送时调用）
function parseMentionsFromText(chat, text) {
    const out = [];
    if (!chat || !Array.isArray(chat.members)) return out;
    const seen = new Set();
    [...text.matchAll(/@([^\s@]+)/g)].forEach(mm => {
        const name = mm[1];
        const mem = chat.members.find(m => m.groupNickname === name || m.realName === name || m.originalName === name);
        if (mem && !seen.has(mem.id)) { seen.add(mem.id); out.push({ id: mem.id, name: mem.groupNickname || mem.realName }); }
    });
    return out;
}

// AI 生成时的提及提示：被 @ 的消息 = 特意对 TA 说的
function buildMentionPromptHint(historySlice) {
    if (!historySlice || !historySlice.length) return '';
    const withMentions = historySlice.filter(m => m.role === 'user' && Array.isArray(m.mentions) && m.mentions.length > 0);
    if (!withMentions.length) return '';
    const names = withMentions[withMentions.length - 1].mentions.map(mm => mm.name).join('、');
    return `\n\n[system: 用户最近的一条消息用了 @ 提到（${names}）——这句话是特意对 ${names} 说的，请让被提到的角色优先、明确地回应这句话，其他角色可以自然接话但不要抢走话题。]`;
}

// 解析被引用那条消息的发送者显示名（群聊按成员资料，私聊按备注/真名）
function resolveQuoteSenderName(chat, chatType, quote) {
    if (!chat || !quote) return '';
    const isGroup = chatType === 'group';
    const myName = isGroup
        ? ((chat.me && chat.me.nickname) || '我')
        : (chat.myName || '我');
    if (quote.senderId === 'user_me') return myName;
    if (isGroup) {
        const member = (typeof findGroupMember === 'function')
            ? findGroupMember(chat, quote.senderId, null)
            : ((chat.members || []).find(m => m.id === quote.senderId));
        if (member) return member.groupNickname || member.realName || quote.senderName || '群成员';
        if (quote.messageId) {
            const orig = (chat.history || []).find(m => m.id === quote.messageId);
            if (orig) {
                if (orig.role === 'user') return myName;
                const om = (typeof findGroupMember === 'function')
                    ? findGroupMember(chat, orig.senderId, orig)
                    : ((chat.members || []).find(m => m.id === orig.senderId));
                if (om) return om.groupNickname || om.realName || '群成员';
            }
        }
        if (quote.senderName && quote.senderName !== '未知成员') return quote.senderName;
        return '某位群成员';
    }
    if (quote.senderName) return quote.senderName;
    return chat.remarkName || chat.realName || 'TA';
}

// 用户最新一条消息是引用回复时的定向提示：
// 引用的是谁，就由谁主要回应；不要因为被引用的旧消息里 @ 了别人，就让那个人误以为是在对自己说话。
function buildQuoteReplyPromptHint(historySlice, chat, chatType) {
    if (chatType !== 'group' || !chat || !Array.isArray(historySlice) || !historySlice.length) return '';
    let lastUserMsg = null;
    for (let i = historySlice.length - 1; i >= 0; i--) {
        if (historySlice[i] && historySlice[i].role === 'user') { lastUserMsg = historySlice[i]; break; }
    }
    if (!lastUserMsg || !lastUserMsg.quote || !lastUserMsg.quote.content) return '';
    const quote = lastUserMsg.quote;
    const senderName = resolveQuoteSenderName(chat, chatType, quote) || '某位群成员';
    const myName = (chat.me && chat.me.nickname) || '我';
    const quotedText = String(quote.content || '').replace(/\s+/g, ' ').trim();
    const quotedPreview = quotedText.length > 80 ? quotedText.slice(0, 80) + '…' : quotedText;

    if (senderName === myName) {
        return `\n\n[system: 我最新这条消息是在引用/回应我自己之前发的那条消息（原文：“${quotedPreview}”）。如果原文里出现 @某人，那只是我当时那条旧消息的内容，不代表我现在在直接对那个人说话，请不要让被 @ 的成员误以为我在点他。]`;
    }

    // 用户在这条回复里亲自 @ 的人，不该被当成“只是旧消息里的 @”
    const replyMentionNames = new Set((lastUserMsg.mentions || []).map(mm => mm && mm.name).filter(Boolean));
    const mentionedInQuote = [];
    const mentionRe = /@([^\s@，。！？,.!?:：;；"'“”‘’（）()\[\]【】]+)/g;
    let mm;
    while ((mm = mentionRe.exec(quotedText)) !== null) {
        const n = mm[1];
        if (n && n !== senderName && !replyMentionNames.has(n) && !mentionedInQuote.includes(n)) mentionedInQuote.push(n);
    }

    let hint = `\n\n[system: 我最新这条消息是在【引用回复 ${senderName}】的那条消息（被引用原文：“${quotedPreview}”）。我这句话真正针对的是 ${senderName}，${senderName} 是这一轮最应该接话的人。`;
    if (mentionedInQuote.length) {
        const atNames = mentionedInQuote.map(n => '@' + n).join('、');
        hint += `原文里的 ${atNames} 只是 ${senderName} 当时那条旧消息里提到的人，不是我现在在 @ 或回复的对象。${mentionedInQuote.join('、')} 不要误以为我在问自己，也不要抢着替 ${senderName} 回答（除非确实有自然的插话理由）。`;
    } else {
        hint += `其他成员不要误以为这句话是在对自己说，也不要抢着替 ${senderName} 回答（除非确实有自然的插话理由）。`;
    }
    hint += `]`;
    return hint;
}

// 找到最后一条真正参与对话的消息（跳过系统间隔条、拍一拍等仅展示消息）
function findLastRealChatMessage(history) {
    if (!Array.isArray(history)) return null;
    for (let i = history.length - 1; i >= 0; i--) {
        const m = history[i];
        if (!m || m.isContextDisabled || m.isNurseryPet) continue;
        if (m.role !== 'user' && m.role !== 'assistant') continue;
        const c = typeof m.content === 'string' ? m.content.trim() : '';
        if (c && /^\[system-display:/.test(c)) continue;
        if (!c && !(Array.isArray(m.parts) && m.parts.length)) continue;
        return m;
    }
    return null;
}

// 时间感知间隔条：距上一条真实消息（任意角色）超过 30 分钟时，插入"距离上次聊天已经过去 X"显示条。
// 同一段时间隔只会显示一次；间隔条只用于界面展示，不算作新的聊天消息。
// 返回值：插入了/已存在间隔条时返回 { gapText, gapMs, lastMsgTime, lastMsgRole }（供触发回复时给 AI 注入提示用），否则返回 null。
function maybeInsertTimesenseGap(chat, chatId, chatType) {
    if (typeof isTimePerceptionEnabled !== 'function' || !isTimePerceptionEnabled()) return null;
    if (!chat || !Array.isArray(chat.history) || !chat.history.length) return null;
    const now = new Date();
    const lastRealMsg = findLastRealChatMessage(chat.history);
    if (!lastRealMsg || !lastRealMsg.timestamp) return null;
    const timeGap = now.getTime() - lastRealMsg.timestamp;
    const thirtyMinutes = 30 * 60 * 1000;
    if (timeGap <= thirtyMinutes) return null;

    const tail = chat.history[chat.history.length - 1];
    const tailIsGap = !!(tail && tail.role === 'system' && typeof tail.content === 'string'
        && /^\[system-display:距离上次聊天已经过去/.test(tail.content.trim()));
    if (!tailIsGap) {
        const displayContent = `[system-display:距离上次聊天已经过去 ${formatTimeGap(timeGap)}]`;
        const visualMessage = {
            id: `msg_visual_timesense_${Date.now()}`,
            role: 'system',
            content: displayContent,
            parts: [],
            timestamp: now.getTime() - 2,
            isTimesenseGap: true
        };

        if (chatType === 'group') {
            visualMessage.senderId = 'user_me';
        }

        chat.history.push(visualMessage);
        addMessageBubble(visualMessage, chatId, chatType);
    }
    return {
        gapText: formatTimeGap(timeGap),
        gapMs: timeGap,
        lastMsgTime: lastRealMsg.timestamp,
        lastMsgRole: lastRealMsg.role,
        lastMsgText: (() => {
            let t = (typeof lastRealMsg.content === 'string') ? lastRealMsg.content : '';
            if (!t && Array.isArray(lastRealMsg.parts)) {
                t = lastRealMsg.parts.map(p => (p && p.type === 'text') ? (p.text || '') : (p && p.type === 'image' ? '[图片]' : '')).join(' ');
            }
            t = String(t).replace(/\[发送时间:[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
            return t.length > 160 ? (t.slice(0, 160) + '…') : t;
        })()
    };
}

async function sendMessage() {
    if (isGenerating) return;
    const typed = messageInput.value.trim();
    // 触感空间：攒着的触摸译文排在正文前面（只有触摸没打字也允许发；C 模式已在 cSend 里取过，这里返回空）
    const touch = (window.TouchSpaceMIE && typeof window.TouchSpaceMIE.takeForSending === 'function')
        ? (window.TouchSpaceMIE.takeForSending() || '') : '';
    const text = touch ? (typed ? touch + '\n' + typed : touch) : typed;
    if (!text) return;
    // 150ms 防抖：防 iOS Safari Enter 键有时触发两次 keydown（composition issue）
    if (sendMessage._lastCall && Date.now() - sendMessage._lastCall < 150) return;
    sendMessage._lastCall = Date.now();

    // 关键修复：先校验 chat 存在，再清空 input；否则 iOS Safari 上 Enter 触发但 chat 未就绪时，用户文字直接丢失
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat) {
        console.warn('[sendMessage] chat 不存在，currentChatId=', currentChatId, 'currentChatType=', currentChatType);
        showToast('会话未就绪，请稍后再试');
        return;
    }
    if (currentChatType === 'private' && chat.friendRemoved) return;
    messageInput.value = '';
    if (!chat.history) chat.history = [];

    if (typeof isTimePerceptionEnabled === 'function' && isTimePerceptionEnabled()) {
        maybeInsertTimesenseGap(chat, currentChatId, currentChatType);
        chat.lastUserMessageTimestamp = Date.now();
    }

    let messageContent;
    const systemRegex = /\[system:.*?\]|\[system-display:.*?\]/;
    const inviteRegex = /\[.*?邀请.*?加入群聊\]/;
    const renameRegex = /\[(.*?)修改群名为“(.*?)”\]/;
    const shopOrderRegex = /\[.*?为你下单的商品：.*?\]/;
    const myName = (currentChatType === 'private') ? chat.myName : chat.me.nickname;

    if (renameRegex.test(text)) {
        const match = text.match(renameRegex);
        chat.name = match[2];
        chatRoomTitle.textContent = chat.name;
        messageContent = `[${chat.me.nickname}修改群名为“${chat.name}”]`;
    } else if (systemRegex.test(text) || inviteRegex.test(text) || shopOrderRegex.test(text)) {
        messageContent = text;
    } else {
        let userText = text;
        messageContent = `[${myName}的消息：${userText}]`;
    }

    const message = {
        id: `msg_${Date.now()}`,
        role: 'user',
        content: messageContent,
        parts: [{type: 'text', text: messageContent}],
        timestamp: Date.now()
    };

    if (currentQuoteInfo) {
        message.quote = {
            messageId: currentQuoteInfo.id,
            senderId: currentQuoteInfo.senderId,
            senderName: currentQuoteInfo.senderName || '',
            content: currentQuoteInfo.content
        };
        // 引用的内容已经写进消息里了，输入栏上方那条引用预览立刻收起，
        // 不能等下面的 await saveData()（700ms 防抖 + IndexedDB 写入）回来才收，否则会挂在上面好几秒
        cancelQuoteReply();
    }

    if (currentChatType === 'group') {
        message.senderId = 'user_me';
        const mentions = parseMentionsFromText(chat, text);
        if (mentions.length) message.mentions = mentions;
        hideMentionPicker();
    }
    // 用户思考（附言）：仅在 PHONE 私聊里，把待发送的思考挂到这条消息上（不进入正文）
    if (currentChatType === 'private' && window.MieUserThought) {
        try { window.MieUserThought.attachDraftToMessage(chat, message); } catch (e) { /* 附言异常不影响发消息 */ }
    }
    chat.history.push(message);
    // 向量记忆预热：先把这句话嵌好、把最相关的旧事排好，拼提示词时直接读缓存（不阻塞发送）
    if (window.MemoryCore && typeof window.MemoryCore.warmRecall === 'function') {
        try { window.MemoryCore.warmRecall(chat, text); } catch (e) { /* 预热失败不影响发送 */ }
    }
    addMessageBubble(message, currentChatId, currentChatType);
    if (window.MieUserThought) { try { window.MieUserThought.refreshPending(); } catch (e) { /* 忽略 */ } }
    triggerHapticFeedback('success');

    // 聊天自动记事（AUTO）：写进共享日历，两个日历主题都会显示
    if (typeof calHandleChatAutoNotes === 'function') {
        try { calHandleChatAutoNotes(text, chat, currentChatType); }
        catch (e) { console.warn('[calendar auto note]', e); }
    }

    if (chat.history.length > 0 && chat.history.length % 300 === 0) {
        promptForBackupIfNeeded('history_milestone');
    }

    await saveData();
    renderChatList();
}

// 备份提示
function promptForBackupIfNeeded(triggerType) {
    if (triggerType === 'history_milestone') {
        showToast('uwu提醒您：记得备份噢');
    }
}

/* 群聊成员资料卡：点击聊天记录里的成员头像弹出（头像/昵称/备注/人设/发言统计） */
function openGroupMemberCard(chat, msg) {
    const member = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, msg.senderId, msg);
    if (!member) {
        showToast('无法识别该成员');
        return;
    }
    document.getElementById('member-card-overlay') && document.getElementById('member-card-overlay').remove();

    const msgCount = (chat.history || []).filter(m => m && m.senderId === member.id).length;
    const overlay = document.createElement('div');
    overlay.id = 'member-card-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:100000;display:flex;align-items:center;justify-content:center;padding:30px;';

    const card = document.createElement('div');
    card.style.cssText = 'background:#fff;border-radius:18px;max-width:320px;width:100%;max-height:72vh;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 10px 40px rgba(0,0,0,0.3);';
    const personaHtml = member.persona
        ? `<div style="flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:0 20px 12px;font-size:calc(13px * var(--app-font-scale, 1));color:#666;line-height:1.6;white-space:pre-wrap;max-height:36vh;border-top:1px solid #f0f0f0;padding-top:10px;">${DOMPurify.sanitize(String(member.persona), { ALLOWED_TAGS: [] })}</div>`
        : '';
    const realNameHtml = (member.realName && member.realName !== member.groupNickname)
        ? `<div style="font-size:calc(13px * var(--app-font-scale, 1));color:#999;margin-top:2px;">备注：${member.realName}</div>` : '';

    card.innerHTML = `
        <div style="padding:24px 20px 14px;text-align:center;">
            <img src="${member.avatar || ''}" alt="" style="width:76px;height:76px;border-radius:16px;object-fit:cover;background:#f2f2f2;">
            <div style="font-size:calc(17px * var(--app-font-scale, 1));font-weight:600;margin-top:10px;color:#111;">${member.groupNickname || ''}</div>
            ${realNameHtml}
            <div style="font-size:calc(12px * var(--app-font-scale, 1));color:#bbb;margin-top:4px;">群内发言 ${msgCount} 条</div>
        </div>
        ${personaHtml}
        <div style="display:flex;border-top:1px solid #eee;flex-shrink:0;">
            <button type="button" id="member-card-edit" style="flex:1;padding:14px;background:#fff;border:none;border-right:1px solid #eee;font-size:calc(15px * var(--app-font-scale, 1));color:#333;cursor:pointer;">编辑成员</button>
            <button type="button" id="member-card-close" style="flex:1;padding:14px;background:#fff;border:none;font-size:calc(15px * var(--app-font-scale, 1));color:#007aff;cursor:pointer;">关闭</button>
        </div>`;
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    overlay.querySelector('#member-card-close').addEventListener('click', () => overlay.remove());
    overlay.querySelector('#member-card-edit').addEventListener('click', () => {
        overlay.remove();
        if (typeof openGroupMemberEditModal === 'function') openGroupMemberEditModal(member.id);
    });
    overlay.addEventListener('click', (ev) => { if (ev.target === overlay) overlay.remove(); });
}
window.openGroupMemberCard = openGroupMemberCard;

/* ===== PHONE 模式聊天页：左滑气泡快捷引用 ===== */
(function initPhoneBubbleSwipeQuote() {
    if (window.__mqSwipeQuoteBound) return;

    function setup() {
        const area = document.getElementById('message-area');
        if (!area || area.dataset.mqSwipeQuoteBound === '1') return;
        area.dataset.mqSwipeQuoteBound = '1';
        window.__mqSwipeQuoteBound = true;

        const COMMIT_DIST = 58;
        const FAST_FLICK_V = -0.55;
        const MAX_DRAG = 88;
        const TOUCH_SLOP = 6;

        let gesture = null;
        let activeVisual = null;
        let suppressClickUntil = 0;
        let suppressClickWrapper = null;

        function isPhoneChatScreen() {
            let mode = 'mie';
            try {
                if (typeof db !== 'undefined' && db) mode = db.uiMode || 'mie';
                else if (window.db) mode = window.db.uiMode || 'mie';
            } catch (_) { /* ignore */ }
            if (mode === 'a' || mode === 'c') return false;
            if (document.body.classList.contains('a-mode') || document.body.classList.contains('c-mode')) return false;
            const screen = document.getElementById('chat-room-screen');
            if (!screen || !screen.classList.contains('active')) return false;
            return true;
        }

        function haptic(type) {
            try {
                if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback(type);
            } catch (_) { /* ignore */ }
        }

        function prefersReducedMotion() {
            try {
                return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            } catch (_) { return false; }
        }

        function findSwipeContent(wrapper) {
            if (!wrapper || wrapper.classList.contains('system-notification')) return null;
            const bubbleRow = wrapper.querySelector(':scope > .message-bubble-row');
            if (!bubbleRow) return null;
            let content = null;
            const groupContent = bubbleRow.querySelector(':scope > .group-msg-content');
            const container = groupContent || bubbleRow;
            for (let i = container.children.length - 1; i >= 0; i--) {
                const child = container.children[i];
                if (child.classList.contains('message-info') || child.classList.contains('group-nickname')) continue;
                if (child.classList.contains('msg-rejected-bang')) continue;
                content = child;
                break;
            }
            return content;
        }

        const IGNORE_SELECTOR = 'button, a, input, textarea, select, iframe, video, audio, [contenteditable="true"], pre, table';

        function shouldIgnoreTarget(target, content) {
            if (!target || !content) return true;
            if (!(target === content || content.contains(target))) return true;
            if (target.closest && target.closest('.message-avatar, ' + IGNORE_SELECTOR)) return true;
            return false;
        }

        function removeVisual(v) {
            if (!v) return;
            if (v.timer) { clearTimeout(v.timer); v.timer = null; }
            try {
                const el = v.dragEl || v.content;
                if (el) {
                    el.style.transition = v.origTransition || '';
                    el.style.transform = v.origTransform || '';
                    el.style.willChange = v.origWillChange || '';
                }
                if (v.wrapper) {
                    v.wrapper.classList.remove('mq-swipe-host', 'mq-swipe-dragging', 'mq-swipe-quote-ready');
                }
            } catch (_) { /* ignore */ }
            if (activeVisual === v) activeVisual = null;
        }

        function applyDrag(v, x, y, evt) {
            const raw = Math.max(0, v.startX - x);
            v.rawDist = raw;
            const dist = raw <= MAX_DRAG ? raw : MAX_DRAG + (raw - MAX_DRAG) * 0.18;
            v.dist = dist;

            const now = performance.now();
            const dt = now - (v.prevT || now);
            let freshFlick = false;
            if (dt > 0 && dt < 120) {
                const instV = (x - v.prevX) / dt;
                v.vx = v.vx * 0.55 + instV * 0.45;
                freshFlick = dt < 80 && v.vx < FAST_FLICK_V && raw > 22;
            }
            v.prevX = x;
            v.prevT = now;

            const dragEl = v.dragEl || v.content;
            dragEl.style.transition = 'none';
            dragEl.style.transform = 'translate3d(' + (-dist).toFixed(2) + 'px,0,0)';

            const ready = dist >= COMMIT_DIST || freshFlick;
            if (ready && !v.hapticReady) {
                v.hapticReady = true;
                haptic('light');
            } else if (!ready) {
                v.hapticReady = false;
            }

            if (evt && evt.cancelable) evt.preventDefault();
        }

        function lockHorizontal(v, x, y, evt) {
            v.locked = true;
            v.axis = 'x';
            v.vx = 0;
            v.prevX = x;
            v.prevT = performance.now();
            v.rawDist = 0;
            v.dist = 0;
            v.hapticReady = false;

            if (typeof longPressTimer !== 'undefined') {
                try { clearTimeout(longPressTimer); } catch (_) { /* ignore */ }
            }
            try {
                if (window.getSelection) window.getSelection().removeAllRanges();
            } catch (_) { /* ignore */ }

            if (activeVisual) removeVisual(activeVisual);

            const bubbleRow = v.wrapper.querySelector(':scope > .message-bubble-row');
            // 收到的消息整行一起跟手（头像不挡住气泡）；发出的消息只滑气泡，头像留在原位
            v.dragEl = (v.wrapper.classList.contains('received') && bubbleRow) ? bubbleRow : v.content;
            v.origTransform = v.dragEl.style.transform || '';
            v.origTransition = v.dragEl.style.transition || '';
            v.origWillChange = v.dragEl.style.willChange || '';
            v.wrapper.classList.add('mq-swipe-dragging');
            v.dragEl.style.transition = 'none';
            v.dragEl.style.willChange = 'transform';
            activeVisual = v;
            applyDrag(v, x, y, evt);
            haptic('light');
        }

        function startGesture(pointerType, x, y, target) {
            if (!isPhoneChatScreen()) return;
            try {
                if (typeof isInMultiSelectMode !== 'undefined' && isInMultiSelectMode) return;
            } catch (_) { /* ignore */ }
            if (document.querySelector('.context-menu')) return;

            const wrapper = target && target.closest ? target.closest('.message-wrapper[data-id]') : null;
            if (!wrapper) return;
            const content = findSwipeContent(wrapper);
            if (!content) return;
            if (shouldIgnoreTarget(target, content)) return;

            if (gesture) finishGesture(x, y, null, true);
            if (activeVisual) removeVisual(activeVisual);

            gesture = {
                pointer: pointerType,
                wrapper,
                content,
                startX: x,
                startY: y,
                axis: null,
                locked: false,
                vx: 0,
                prevX: x,
                prevT: performance.now(),
                rawDist: 0,
                dist: 0,
                hapticReady: false,
                timer: null
            };
        }

        function moveGesture(x, y, evt) {
            const v = gesture;
            if (!v) return;
            if (!v.axis) {
                const dx = x - v.startX;
                const dy = y - v.startY;
                const slop = v.pointer === 'mouse' ? 10 : TOUCH_SLOP;
                if (Math.abs(dx) < slop && Math.abs(dy) < slop) return;
                if (Math.abs(dy) > Math.abs(dx) * 1.05) {
                    // 交给列表纵向滚动
                    gesture = null;
                    return;
                }
                if (dx < -slop && Math.abs(dx) >= Math.abs(dy) * 1.15) {
                    if (document.querySelector('.context-menu')) { gesture = null; return; }
                    v.startX = x + slop; // 从锁定点起算，避免起手瞬跳
                    lockHorizontal(v, x, y, evt);
                    return;
                }
                if (dx > slop) { gesture = null; return; }
                return;
            }
            applyDrag(v, x, y, evt);
        }

        function settleVisual(v, committed) {
            if (!v) return;
            const reduced = prefersReducedMotion();
            const dur = reduced ? 160 : 420;
            try {
                const dragEl = v.dragEl || v.content;
                dragEl.style.transition = reduced ? 'transform 0.16s ease-out' : 'transform 0.42s cubic-bezier(0.2, 1.35, 0.35, 1)';
                dragEl.style.transform = 'translate3d(0,0,0)';
            } catch (_) { /* ignore */ }
            if (v.timer) clearTimeout(v.timer);
            v.timer = setTimeout(function () {
                if (activeVisual !== v) return;
                removeVisual(v);
            }, dur + 40);
        }

        function finishGesture(x, y, evt, cancelled) {
            const v = gesture;
            gesture = null;
            if (!v) return;
            if (!v.locked) return;

            const now = performance.now();
            const dt = now - (v.prevT || now);
            if (dt > 0 && dt < 90) {
                const instV = (x - v.prevX) / dt;
                if (Math.abs(instV) > 0.05) v.vx = v.vx * 0.5 + instV * 0.5;
            }
            const raw = Math.max(v.rawDist || 0, v.startX - x);
            const finalDist = raw <= MAX_DRAG ? raw : MAX_DRAG + (raw - MAX_DRAG) * 0.18;
            const freshFlick = dt < 90 && v.vx < FAST_FLICK_V && raw > 22;
            const commit = !cancelled && (finalDist >= COMMIT_DIST || freshFlick);

            suppressClickUntil = now + 500;
            suppressClickWrapper = v.wrapper;
            const msgId = v.wrapper.dataset.id;
            settleVisual(v, commit);
            if (commit) {
                haptic('medium');
                try {
                    if (typeof startQuoteReply === 'function') startQuoteReply(msgId);
                } catch (_) { /* ignore */ }
            }
        }

        function onTouchStart(e) {
            if (e.touches.length !== 1) {
                if (gesture) finishGesture(0, 0, null, true);
                return;
            }
            const t = e.touches[0];
            startGesture('touch', t.clientX, t.clientY, e.target);
        }

        function onTouchMove(e) {
            if (!gesture || gesture.pointer !== 'touch') return;
            if (e.touches.length !== 1) {
                finishGesture(0, 0, null, true);
                return;
            }
            const t = e.touches[0];
            moveGesture(t.clientX, t.clientY, e);
        }

        function onTouchEnd(e) {
            if (!gesture || gesture.pointer !== 'touch') return;
            const t = e.changedTouches && e.changedTouches[0];
            finishGesture(t ? t.clientX : gesture.prevX, t ? t.clientY : gesture.startY, e, false);
        }

        function onTouchCancel() {
            if (!gesture || gesture.pointer !== 'touch') return;
            finishGesture(gesture.prevX, gesture.startY, null, true);
        }

        function onMouseDown(e) {
            if (e.button !== 0) return;
            startGesture('mouse', e.clientX, e.clientY, e.target);
        }

        function onMouseMove(e) {
            if (!gesture || gesture.pointer !== 'mouse') return;
            if ((e.buttons & 1) === 0) {
                finishGesture(e.clientX, e.clientY, e, true);
                return;
            }
            moveGesture(e.clientX, e.clientY, e);
        }

        function onMouseUp(e) {
            if (!gesture || gesture.pointer !== 'mouse') return;
            finishGesture(e.clientX, e.clientY, e, false);
        }

        function onCaptureClick(e) {
            if (!suppressClickWrapper) return;
            if (performance.now() > suppressClickUntil) {
                suppressClickWrapper = null;
                return;
            }
            const w = suppressClickWrapper;
            if (!w.isConnected || w.contains(e.target)) {
                e.preventDefault();
                e.stopImmediatePropagation();
                suppressClickWrapper = null;
                suppressClickUntil = 0;
            }
        }

        function onScreenChanged() {
            if (gesture) finishGesture(gesture.prevX, gesture.startY, null, true);
            if (activeVisual) removeVisual(activeVisual);
        }

        area.addEventListener('touchstart', onTouchStart, { passive: true });
        area.addEventListener('touchmove', onTouchMove, { passive: false });
        area.addEventListener('touchend', onTouchEnd, { passive: true });
        area.addEventListener('touchcancel', onTouchCancel, { passive: true });
        area.addEventListener('mousedown', onMouseDown);
        area.addEventListener('click', onCaptureClick, true);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('blur', onScreenChanged);
        document.addEventListener('mie:screen-changed', onScreenChanged);
    }

    function trySetup() {
        if (window.__mqSwipeQuoteBound) return true;
        const area = document.getElementById('message-area');
        if (!area) return false;
        setup();
        return true;
    }

    if (!trySetup()) {
        let tries = 0;
        const retryTimer = setInterval(function () {
            tries++;
            if (trySetup() || tries > 100) clearInterval(retryTimer);
        }, 100);
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', trySetup, { once: true });
        }
        window.addEventListener('load', trySetup, { once: true });
        document.addEventListener('mie:screen-changed', trySetup);
        try {
            const obs = new MutationObserver(function () {
                if (trySetup()) obs.disconnect();
            });
            obs.observe(document.documentElement, { childList: true, subtree: true });
        } catch (_) { /* ignore */ }
    }
})();
