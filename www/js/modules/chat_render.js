// --- 消息渲染模块 ---

// 原声语音消息当前播放的 Audio 元素（全局同一时间只播一条）
let rawVoiceAudioEl = null;

// 群系统提示里，群主（用户本人）在界面上显示为「你」；消息原文/角色上下文仍保留「群主」
function groupSystemActorLabel(actor, chat) {
    const a = String(actor == null ? '' : actor).trim();
    if (!a) return a;
    if (a === '群主' || a === '我') return '你';
    const meName = chat && chat.me && (chat.me.nickname || chat.me.name);
    if (meName && a === String(meName).trim()) return '你';
    return a;
}

// 头像框包装：给头像 img 外套一层带背景头像框的 span（CSS ::after 绘制框，偏移由 CSS 变量控制）
// 私聊传角色/我的框；群聊传成员专属头像框（group.memberAvatarFrames[senderId]）或我的框
function applyAvatarFrame(avatarImg, frame, chatType) {
    if (!frame || (!frame.src && !frame.mediaId)) return avatarImg;
    const wrap = document.createElement('span');
    wrap.className = 'avatar-frame-wrap';
    // 合并/Kkt 模式下头像是隐形占位，框画在这层 ::after 上必须跟着消失（只藏 img 会留下空框）
    if (avatarImg.classList.contains('avatar-invisible')) wrap.classList.add('avatar-invisible');
    else if (avatarImg.classList.contains('avatar-hidden')) wrap.classList.add('avatar-hidden');
    wrap.style.setProperty('--frame-dx', (frame.dx || 0) + 'px');
    wrap.style.setProperty('--frame-dy', (frame.dy || 0) + 'px');
    wrap.style.setProperty('--frame-scale', (frame.scale || 100) / 100);
    if (frame.src) {
        // 旧数据：dataURL 直接用
        wrap.style.setProperty('--frame-img', `url("${frame.src}")`);
    } else if (frame.mediaId && window.FrameMediaStore) {
        // 新数据：大文件存 IndexedDB，异步取 Blob URL 画到这层框上
        FrameMediaStore.getUrl(frame.mediaId)
            .then(url => { wrap.style.setProperty('--frame-img', `url("${url}")`); })
            .catch(() => { /* 素材缺失就只不画框 */ });
    }
    wrap.appendChild(avatarImg);
    return wrap;
}

/* 头像显示模式是应用的核心设置，不能被自定义气泡 CSS 里的 !important 规则改写。
   给头像元素及其所在的 .message-info / 头像框容器直接写行内 !important——行内 !important
   在 CSS 优先级里高于任何样式表规则，主题写什么都盖不掉。
   同时把可见状态下的隐藏/替换类属性（滤镜透明、裁剪、遮罩、背景图、content 替换等）
   一并锁成正常值，确保主题只能画头像外框，不能把真实头像换掉。 */
function applyAvatarModeGuard(avatarImg, messageInfo, state) {
    if (!avatarImg) return;
    const wrap = avatarImg.parentElement && avatarImg.parentElement.classList && avatarImg.parentElement.classList.contains('avatar-frame-wrap')
        ? avatarImg.parentElement : null;
    const set = (el, props) => {
        if (!el || !el.style) return;
        Object.keys(props).forEach(k => el.style.setProperty(k, props[k], 'important'));
    };
    // 标记头像容器：配套的兜底样式会关掉它的 ::before / ::after，防止自定义 CSS 在伪元素上画假头像
    if (messageInfo) messageInfo.classList.add('mie-avatar-guard');
    if (state === 'hide') {
        set(avatarImg, { display: 'none', visibility: 'hidden', opacity: '0' });
        set(wrap, { display: 'none', visibility: 'hidden', opacity: '0' });
        return;
    }
    if (messageInfo) {
        // 主题常把 .message-info 压窄/裁切来迁就假头像贴纸，这里恢复成按真实头像自适应
        set(messageInfo, {
            display: 'flex', visibility: 'visible', opacity: '1',
            width: 'auto', 'min-width': '0', 'max-width': 'none',
            height: 'auto', 'max-height': 'none', flex: '0 0 auto', overflow: 'visible',
            filter: 'none', '-webkit-filter': 'none',
            'clip-path': 'none', '-webkit-clip-path': 'none', mask: 'none', '-webkit-mask': 'none',
            'mix-blend-mode': 'normal',
            'background-color': 'transparent', 'background-image': 'none'
        });
    }
    if (state === 'ghost') {
        set(avatarImg, { display: 'block', visibility: 'hidden', opacity: '0' });
        set(wrap, { display: 'inline-flex', visibility: 'hidden', opacity: '0' });
    } else {
        const keepRealAvatar = {
            display: 'block',
            visibility: 'visible',
            opacity: '1',
            filter: 'none',
            '-webkit-filter': 'none',
            'clip-path': 'none',
            '-webkit-clip-path': 'none',
            mask: 'none',
            '-webkit-mask': 'none',
            'mix-blend-mode': 'normal',
            'background-image': 'none',
            content: 'normal',
            'object-position': 'center',
            'pointer-events': 'auto'
        };
        // 养崽小螃蟹头像有自己固定的 44px/contain 样式，不套聊天头像的尺寸和圆角
        const isPetAvatar = avatarImg.classList && avatarImg.classList.contains('pn-chat-avatar');
        if (!isPetAvatar) {
            // 旧主题会把真实头像压成 31x18 的小框或改成直角，这里按应用自己的头像大小/形状设置锁回来
            Object.assign(keepRealAvatar, {
                width: 'var(--chat-avatar-size, 36px)',
                height: 'var(--chat-avatar-size, 36px)',
                'min-width': '0',
                'min-height': '0',
                'max-width': 'none',
                'max-height': 'none',
                'border-radius': 'var(--chat-avatar-radius, 50%)',
                'object-fit': 'cover'
            });
        }
        set(avatarImg, keepRealAvatar);
        set(wrap, Object.assign({}, keepRealAvatar, { display: 'inline-flex', width: 'auto', height: 'auto', overflow: 'visible' }));
    }
}

/* 连续消息判断用的发送者身份：养崽小螃蟹得算独立一个“人”，
   否则它插在角色连发中间时会被并进角色那一组，头像跟着被藏掉。 */
function avatarSenderKey(msg) {
    if (!msg) return '';
    if (msg.isNurseryPet) return 'nursery_pet:' + (msg.petId || '');
    return msg.role === 'user' ? 'user' : (msg.senderId || msg.senderName || 'assistant');
}

// 角色发来的「照片/视频」有两种形态：没出图时是文字卡，出图后是照片卡
function buildPvTextCardElement(desc, isSent) {
    const el = document.createElement('div');
    el.className = 'pv-card pdf-flip';
    el.innerHTML = `<img class="pv-card-photo" src="${isSent ? 'https://i.postimg.cc/L8NFrBrW/1752307494497.jpg' : 'https://i.postimg.cc/1tH6ds9g/1752301200490.jpg'}" alt="照片">
                <div class="pdf-desc-face"><div class="pdf-desc-text">${desc}</div></div>
                <div class="pv-card-footer"><svg viewBox="0 0 24 24"><path d="M4,4H20A2,2 0 0,1 22,6V18A2,2 0 0,1 20,20H4A2,2 0 0,1 2,18V6A2,2 0 0,1 4,4M4,6V18H20V6H4M10,9A1,1 0 0,1 11,10A1,1 0 0,1 10,11A1,1 0 0,1 9,10A1,1 0 0,1 10,9M8,17L11,13L13,15L17,10L20,14V17H8Z"></path></svg><span>照片/视频 · 点击看描述</span></div>`;
    return el;
}

// 生成图已被清理/已缺失时的占位：和普通清理图片保持一致的 [图片已清理] 气泡
function buildPvClearedCardElement(isSent) {
    const el = document.createElement('div');
    el.className = 'message-bubble ' + (isSent ? 'sent' : 'received');
    el.innerHTML = '<span class="bubble-content">[图片已清理]</span>';
    return el;
}

// 自动生图的照片卡：尺寸沿用文字卡（出图时不会跳版），图片按 id 从隔空投送相册表异步读入
function buildPvPhotoCardElement(desc, photoId) {
    const el = document.createElement('div');
    el.className = 'pv-card pdf-flip pv-card-pending';
    el.innerHTML = `<img class="pv-card-photo" alt="照片">
                <div class="pdf-desc-face"><div class="pdf-desc-text">${desc}</div></div>` +
                (photoId ? '' : `<div class="pv-card-busy" role="status"><span class="pv-card-busy-dot"></span><span class="pv-card-busy-text">生成中</span></div>`);
    if (!photoId) return el;
    const downgrade = () => {
        const fallback = buildPvClearedCardElement(false);
        el.className = fallback.className;
        el.innerHTML = fallback.innerHTML;
    };
    if (!window.dexieDB || !dexieDB.characterPhotos) { downgrade(); return el; }
    dexieDB.characterPhotos.get(Number(photoId)).then(photo => {
        if (!photo || !photo.image) { downgrade(); return; }
        const imgEl = el.querySelector('.pv-card-photo');
        if (!imgEl) return;
        imgEl.src = `data:image/png;base64,${photo.image}`;
        el.classList.remove('pv-card-pending');
    }).catch(() => { downgrade(); });
    return el;
}

/* 引用(回复)发送者名字解析：兼容无 senderId、只有 senderName 的转换备份。
   顺序：quote.senderId='user_me' → 我；无 id 且名字=我/我的昵称 → 我；按 id+senderName 智能匹配成员；
   全部落空时直接显示 quote.senderName，不再显示「未知成员」 */
function resolveQuotedSenderName(chat, quote) {
    if (quote.senderId === 'user_me') {
        return (currentChatType === 'private')
            ? ((chat.myRemarkName && chat.myRemarkName.trim()) || chat.myName || 'User')
            : ((chat.me && chat.me.nickname) || '我');
    }
    if (currentChatType === 'private') return chat.remarkName;
    if (!quote.senderId && quote.senderName && (quote.senderName === '我' || (chat.me && quote.senderName === chat.me.nickname))) {
        return (chat.me && chat.me.nickname) || '我';
    }
    const sender = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, quote.senderId, quote);
    return sender ? sender.groupNickname : (quote.senderName || '未知成员');
}

/* ============================================================
   导入备份自愈：老备份/跨App转换的消息常见三种残缺——
   ① 没有 id（长按菜单/编辑/删除都按 id 找消息，缺了直接装死）
   ② role 不是 user/assistant（char/ai/缺失 → 归一为 assistant）
   ③ 群成员消息被错标成 user（渲染跑到右边，"角色的气泡不显示"）
   每次渲染前跑一遍，直接改写 chat.history（下次保存自然落库）
   ============================================================ */
/* 长聊天每次重绘都全量扫 history 太重：记住已检查到的进度，只补查新追加的消息；
   备份导入/切换会话/数组头变化时自动回退为全量检查。 */
const _legacyNormCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
function normalizeLegacyHistory(chat) {
    if (!chat || !Array.isArray(chat.history)) return;
    const h = chat.history;
    let start = 0;
    if (_legacyNormCache) {
        const c = _legacyNormCache.get(chat);
        const firstId = h[0] && h[0].id;
        const lastMsg = h.length ? h[h.length - 1] : null;
        const lastId = lastMsg && lastMsg.id;
        if (c && c.len === h.length && c.firstId === firstId && c.lastId === lastId) return;
        if (c && c.firstId === firstId && h.length > c.len) start = c.len;
    }
    const isGroup = Array.isArray(chat.members);
    const myNames = new Set(['我', chat.me && chat.me.nickname].filter(Boolean));
    for (let i = start; i < h.length; i++) {
        const m = h[i];
        if (!m || typeof m !== 'object') continue;
        // ① 补 id（timestamp+下标保证唯一）
        if (!m.id) m.id = 'msg_legacy_' + (m.timestamp || 0) + '_' + i;
        // ② role 归一化
        if (m.role !== 'user' && m.role !== 'assistant') m.role = 'assistant';
        // ③ 时间戳兜底（缺了时间线会变 Invalid Date）
        if (!m.timestamp) m.timestamp = Date.now() + i;
        // ④ 群聊纠偏：错标成 user 的成员消息恢复为 assistant
        if (isGroup && m.role === 'user' && m.senderId !== 'user_me') {
            const sname = m.senderName;
            if (sname && myNames.has(sname)) continue; // 明确是我本人 → 保持
            const mem = (window.findGroupMember || function (c, id, msg) {
                return (c.members || []).find(x => x.id === id);
            })(chat, m.senderId, m);
            if (mem) m.role = 'assistant';
        }
    }
    if (_legacyNormCache) _legacyNormCache.set(chat, { len: h.length, firstId: h[0] && h[0].id, lastId: h.length ? (h[h.length - 1] && h[h.length - 1].id) : undefined });
}

/* 删除消息前记下「当前视野里第一条不会被删的气泡」的位置；
   重绘后把它放回原来的屏幕高度，避免删掉视野上方消息时整页往上跳。 */
let _pendingChatScrollAnchor = null;
function capturePendingChatScrollAnchor(ids) {
    _pendingChatScrollAnchor = null;
    if (!messageArea) return;
    const removeSet = (ids instanceof Set) ? ids : new Set(ids || []);
    const areaRect = messageArea.getBoundingClientRect();
    const rows = messageArea.querySelectorAll('.message-wrapper[data-id]');
    for (let i = 0; i < rows.length; i++) {
        const el = rows[i];
        const id = el.dataset.id;
        if (!id || removeSet.has(id)) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom <= areaRect.top + 1) continue;
        _pendingChatScrollAnchor = { id: id, offset: r.top - areaRect.top };
        return;
    }
}
window.capturePendingChatScrollAnchor = capturePendingChatScrollAnchor;

function applyLazyImageAttrs(root) {
    if (!root) return;
    const imgs = [];
    if (root.nodeType === 1 && root.tagName === 'IMG') imgs.push(root);
    if (typeof root.querySelectorAll === 'function') {
        const found = root.querySelectorAll('img');
        for (let i = 0; i < found.length; i++) imgs.push(found[i]);
    }
    for (let i = 0; i < imgs.length; i++) {
        const img = imgs[i];
        if (!img.hasAttribute('loading')) img.setAttribute('loading', 'lazy');
        if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
    }
}

function renderMessages(isLoadMore = false, forceScrollToBottom = false) {
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat || !chat.history) return;
    normalizeLegacyHistory(chat);
    const pendingAnchor = _pendingChatScrollAnchor;
    _pendingChatScrollAnchor = null;
    const oldScrollHeight = isLoadMore ? messageArea.scrollHeight : 0;
    const oldScrollTop = isLoadMore ? messageArea.scrollTop : 0;
    const totalMessages = chat.history.length;
    
    // 确保 MESSAGES_PER_PAGE 存在
    const pageSize = (typeof MESSAGES_PER_PAGE !== 'undefined') ? MESSAGES_PER_PAGE : 20;
    // 删除消息后总页数可能变少：把页码收回有效范围，避免停在空页
    const maxPage = Math.max(1, Math.ceil(totalMessages / pageSize));
    if (currentPage > maxPage) currentPage = maxPage;
    if (currentPage < 1) currentPage = 1;

    // 首次/整页重绘要画出「已加载的全部页」（第 2 页＝最近 100 条），
    // 只有 loadMore 才是单独把更早的一页 prepend 到现有列表上方。
    let start, end;
    if (isLoadMore) {
        end = totalMessages - (currentPage - 1) * pageSize;
        start = Math.max(0, end - pageSize);
    } else {
        start = Math.max(0, totalMessages - currentPage * pageSize);
        end = totalMessages;
    }
    const messagesToRender = chat.history.slice(start, end);
    if (!isLoadMore) messageArea.innerHTML = '';
    if (typeof csCloseTrashBadge === 'function') csCloseTrashBadge();
    const fragment = document.createDocumentFragment();
    
    let lastMsgTime = 0;
    
    if (start > 0) {
        lastMsgTime = chat.history[start - 1].timestamp;
    }

    /* 正则每条消息只构建一次（以前每次都重复 new RegExp），并按顺序记录上一条可见消息 */
    const momentsRegex = /\[(?:.*?)\s*(?:发布了一条(?:私密)?(?:带图)?动态|评论了.*?|回复.*?|更新了个性签名)[：:][\s\S]+?\]/;
    const foreignMomentRegex = /用户刚刚发布了一条动态\s*[(（]/;
    const _invisibleParts = [
        /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
        chat.showStatusUpdateMsg ? null : /\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]/.source,
        /\[.*?已接收礼物\]/.source,
        /\[system:.*?\]/.source,
        /\[.*?邀请.*?加入了群聊\]/.source,
        /\[.*?邀请了.*?进入了群聊\]/.source,
        /\[.*?已将.*?移出了群聊\]/.source,
        /\[.*?修改群名为：.*?\]/.source,
        /\[.*?将.*?设为群管理员\]/.source,
        /\[.*?取消了.*?的群管理员身份\]/.source,
        /\[群主给.*?设置了群头衔[：:].*?\]/.source,
        /\[群主撤下了.*?的群头衔\]/.source,
        /\[群管理员.*?修改了群公告\]/.source,
        /\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]/.source,
        /\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]/.source,
        /\[.*?的禁言已到期，禁言时长[^\]]+\]/.source,
        chat.showStatusUpdateMsg ? null : /\[system-display:.*?\]/.source,
        /\[.*?同意了.*?的代付请求\]/.source,
        /\[.*?拒绝了.*?的代付请求\]/.source,
        /<thinking>[\s\S]*?<\/thinking>/.source,
        /^<thinking>[\s\S]*/.source,
        /<think>[\s\S]*?<\/think>/.source,
        /^<think>[\s\S]*/.source,
        momentsRegex.source,
        /\[(视频|语音)通话记录[：:][\s\S]*?\]/.source,
        foreignMomentRegex.source
    ].filter(Boolean);
    const invisibleRegex = new RegExp(_invisibleParts.join('|'));
    const isSystemMsgRegex = /\[system:.*?\]|\[system-display:.*?\]|\[群主给.*?设置了群头衔[：:].*?\]|\[群主撤下了.*?的群头衔\]/;
    let prevVisibleMsg = null;

    messagesToRender.forEach((msg, index) => {
        const currentMsgTime = msg.timestamp;
        const timeDiff = currentMsgTime - lastMsgTime;
        const isSameDay = new Date(currentMsgTime).toDateString() === new Date(lastMsgTime).toDateString();
        
        if (timeDiff > 10 * 60 * 1000 || !isSameDay || lastMsgTime === 0) {
            const timeDivider = document.createElement('div');
            timeDivider.className = 'message-wrapper system-notification time-divider'; 
            
            const timeText = formatTimeDivider(currentMsgTime);
            
            timeDivider.innerHTML = `<div class="system-notification-bubble" style="background-color: transparent; color: #999; font-size: calc(12px * var(--app-font-scale, 1)); padding: 2px 8px;">${timeText}</div>`;
            fragment.appendChild(timeDivider);
        }
        lastMsgTime = currentMsgTime;

        let isContinuous = false;
        const isSystemMsg = isSystemMsgRegex.test(msg.content) || !!(msg && msg.groupVoiceLog);
        
        if (!isSystemMsg && prevVisibleMsg) {
            // 连续消息只看当前这一页里前面的消息（按顺序记录上一条可见消息，不再每条都回头全扫）
            const prevMsg = prevVisibleMsg;
            const currentSender = avatarSenderKey(msg);
            const prevSender = avatarSenderKey(prevMsg);
            const timeGap = msg.timestamp - prevMsg.timestamp;
            const isTimeClose = timeGap < 10 * 60 * 1000;
            if (currentSender === prevSender && isTimeClose) {
                isContinuous = true;
            }
        }
        if (!msg.groupVoiceLog && !invisibleRegex.test(msg.content)) prevVisibleMsg = msg;

        const bubble = createMessageBubbleElement(msg, isContinuous, chat);
        if (bubble) fragment.appendChild(bubble);
    });
    applyLazyImageAttrs(fragment);
    const existingLoadBtn = document.getElementById('load-more-btn');
    if (existingLoadBtn) existingLoadBtn.remove();
    messageArea.prepend(fragment);
    
    if (totalMessages > currentPage * pageSize) {
        const loadMoreButton = document.createElement('button');
        loadMoreButton.id = 'load-more-btn';
        loadMoreButton.className = 'load-more-btn';
        loadMoreButton.textContent = '加载更早的消息';
        messageArea.prepend(loadMoreButton);
    }
    if (typeof restoreThoughtPending === 'function') restoreThoughtPending();
    if (window.MieUserThought) { try { window.MieUserThought.refreshPending(); } catch (e) { /* 忽略 */ } }
    if (window.MieGlassLazy) { window.MieGlassLazy.scan(messageArea); window.MieGlassLazy.refresh(); }
    let anchorApplied = false;
    if (pendingAnchor && pendingAnchor.id) {
        const rows = messageArea.querySelectorAll('.message-wrapper[data-id]');
        let target = null;
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].dataset.id === pendingAnchor.id) { target = rows[i]; break; }
        }
        if (target) {
            // 先按旧屏幕位置落回去（临时关掉平滑滚动，避免动画和锚点打架）
            messageArea.style.scrollBehavior = 'auto';
            const delta = (target.getBoundingClientRect().top - messageArea.getBoundingClientRect().top) - pendingAnchor.offset;
            messageArea.scrollTop += delta;
            messageArea.style.scrollBehavior = '';
            if (window.MieGlassLazy) window.MieGlassLazy.refresh();
            anchorApplied = true;
        }
    }
    if (!anchorApplied && forceScrollToBottom) {
        // 进入聊天室的首次定位：临时禁用平滑滚动，直接落在最底部，
        // 避免页面先停在顶部再平滑滚到最近的 messages（scroll-behavior: smooth 导致）
        setTimeout(() => {
            messageArea.style.scrollBehavior = 'auto';
            messageArea.scrollTop = messageArea.scrollHeight;
            messageArea.style.scrollBehavior = '';
            if (window.MieGlassLazy) window.MieGlassLazy.refresh();
        }, 0);
    } else if (!anchorApplied && isLoadMore) {
        // 向上加载：保留原来的 scrollTop + 新增高度差，人在任何位置都不会跳
        messageArea.style.scrollBehavior = 'auto';
        messageArea.scrollTop = oldScrollTop + Math.max(0, messageArea.scrollHeight - oldScrollHeight);
        if (window.MieGlassLazy) window.MieGlassLazy.refresh();
        // 恢复平滑滚动 (使用 setTimeout 确保渲染周期完成)
        setTimeout(() => {
            messageArea.style.scrollBehavior = '';
        }, 0);
    }
}

function loadMoreMessages() {
    currentPage++;
    renderMessages(true, false);
}

// === 思维链面板：角色默认关闭、不跟随全局；只有角色打开「思维链」才显示 ===
function isThinkingPanelVisible(chat) {
    return !!(chat && chat.thinkingPanelMode === 'on');
}

// === 思考轨迹（Thought Line）生成中占位：等真实 AI 回复返回后，把真实耗时写进思考消息 ===
var thoughtPending = null;
var thoughtPendingSeq = 0;

function thoughtClockNow() {
    return (window.performance && typeof performance.now === 'function') ? performance.now() : Date.now();
}

function thoughtPendingKey(chatId, chatType) {
    return (chatType || 'private') + ':' + chatId;
}

function isThoughtLineStyle(chat) {
    return !!(chat && chat.thinkingPanelMode === 'on' && chat.cotStyle === 'thoughtline' && window.ThoughtLine);
}

function findChatForThought(chatId, chatType) {
    var list = (chatType === 'group') ? (db.groups || []) : (db.characters || []);
    return list.find(function (c) { return c && c.id === chatId; }) || null;
}

function startThoughtPending(chatId, chatType, chat) {
    if (thoughtPending) clearThoughtPending();
    chatType = chatType || 'private';
    chat = chat || findChatForThought(chatId, chatType);
    if (!chat || typeof isDebugMode !== 'undefined' && isDebugMode) return null;
    // Claude / C 模式不使用 phone 的 #message-area，避免在隐藏页里挂占位
    if (document.body && (document.body.classList.contains('a-mode') || document.body.classList.contains('c-mode'))) return null;
    if (!isThoughtLineStyle(chat) || !messageArea) return null;
    var mid = '__tl_pending_' + (++thoughtPendingSeq) + '_' + Date.now();
    var wrap = document.createElement('div');
    wrap.className = 'message-wrapper cot-panel-row cot-tl-row cot-tl-pending';
    wrap.dataset.tlPending = '1';
    var tl = document.createElement('div');
    tl.className = 'thought-line';
    wrap.appendChild(tl);
    messageArea.appendChild(wrap);
    var startedAt = thoughtClockNow();
    thoughtPending = {
        key: thoughtPendingKey(chatId, chatType),
        chatId: chatId,
        chatType: chatType,
        mid: mid,
        startedAt: startedAt,
        wrap: wrap,
        tl: tl
    };
    try { window.ThoughtLine.attach(tl, mid, '', { working: true, startedAt: startedAt }); } catch (e) { /* ignore */ }
    try { messageArea.scrollTop = messageArea.scrollHeight; } catch (e) { /* ignore */ }
    return mid;
}

// 回复内容解析完成：停表并拿走临时占位，返回真实耗时（ms）
function endThoughtPending(chatId, chatType) {
    if (!thoughtPending) return 0;
    if (chatId != null) {
        var key = thoughtPendingKey(chatId, chatType || thoughtPending.chatType);
        if (thoughtPending.key !== key) return 0;
    }
    var p = thoughtPending;
    thoughtPending = null;
    var elapsed = Math.max(0, thoughtClockNow() - p.startedAt);
    try { if (window.ThoughtLine && window.ThoughtLine.forget) window.ThoughtLine.forget(p.mid); } catch (e) { /* ignore */ }
    try { if (p.wrap && p.wrap.parentNode) p.wrap.parentNode.removeChild(p.wrap); } catch (e) { /* ignore */ }
    return elapsed;
}

function clearThoughtPending(chatId, chatType) {
    if (!thoughtPending) return;
    if (chatId != null) {
        var key = thoughtPendingKey(chatId, chatType || thoughtPending.chatType);
        if (thoughtPending.key !== key) return;
    }
    endThoughtPending(null, null);
}

// renderMessages 重绘消息区后，把还在生成中的思考占位补回底部
function restoreThoughtPending() {
    if (!thoughtPending || !messageArea) return;
    if (thoughtPending.key !== thoughtPendingKey(currentChatId, currentChatType)) return;
    if (thoughtPending.wrap && thoughtPending.wrap.isConnected) {
        messageArea.appendChild(thoughtPending.wrap);
        return;
    }
    var mid = thoughtPending.mid;
    var startedAt = thoughtPending.startedAt;
    var wrap = document.createElement('div');
    wrap.className = 'message-wrapper cot-panel-row cot-tl-row cot-tl-pending';
    wrap.dataset.tlPending = '1';
    var tl = document.createElement('div');
    tl.className = 'thought-line';
    wrap.appendChild(tl);
    messageArea.appendChild(wrap);
    thoughtPending.wrap = wrap;
    thoughtPending.tl = tl;
    try { window.ThoughtLine.attach(tl, mid, '', { working: true, startedAt: startedAt }); } catch (e) { /* ignore */ }
}

// === 思维链面板：把一条思考消息渲染成 AI 气泡上方「Thinking」液态玻璃胶囊（默认收起，点开看内容） ===
// 角色把「思维链样式」选成「思考轨迹（Thought Line）」时，换成星光 + 计时 + 完成后可展开正文的样式
function createThinkingPanelElement(message, chat) {
    let text = String(message.reasoning || message.content || '');
    if (typeof splitThoughtMarkers === 'function' && /\[\[\s*THOUGHT\s*[:：]/i.test(text)) {
        const parsed = splitThoughtMarkers(text);
        if (parsed.thoughts.length) text = parsed.thoughts.join('\n\n');
    }
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, (m) => m.replace(/<\/?think>/gi, ''))
               .replace(/^<thinking>/i, '').replace(/<\/thinking>$/i, '')
               .replace(/<thinking>/i, '').replace(/<\/thinking>/i, '')
               .trim();
    if (!text) return null;

    if (chat && chat.cotStyle === 'thoughtline' && window.ThoughtLine) {
        const tlWrap = document.createElement('div');
        tlWrap.dataset.id = message.id;
        tlWrap.className = 'message-wrapper cot-panel-row cot-tl-row';
        if (message.isContextDisabled) tlWrap.classList.add('context-disabled');
        const tl = document.createElement('div');
        tl.className = 'thought-line';
        tlWrap.appendChild(tl);
        // 思考消息在回复正文输出完成后才写入 history：直接渲染完成态，点开看思维链正文
        try { window.ThoughtLine.attach(tl, message.id, text, { working: false, elapsedMs: Number(message.thinkDurationMs) || 0 }); } catch (e) { /* ignore */ }
        return tlWrap;
    }

    const wrapper = document.createElement('div');
    wrapper.dataset.id = message.id;
    wrapper.className = 'message-wrapper cot-panel-row';
    if (message.isContextDisabled) wrapper.classList.add('context-disabled');

    const panel = document.createElement('details');
    panel.className = 'cot-think-panel';
    panel.innerHTML = `<summary><span class="cot-think-caret" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4 2.9 L8.9 6 L4 9.1 Z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg></span><span class="cot-think-label">Thinking</span></summary>`;
    const body = document.createElement('div');
    body.className = 'cot-think-body';
    body.textContent = text;
    panel.appendChild(body);

    wrapper.appendChild(panel);
    return wrapper;
}

/* 养崽小螃蟹在聊天里的插话：和角色同侧（左），头像直接用当前小螃蟹形象，不套头像框/圆框 */
function createNurseryPetBubbleElement(message, chat, isContinuous = false) {
    const wrapper = document.createElement('div');
    wrapper.className = 'message-wrapper received pn-chat-row';
    const avatarMode = (chat && chat.avatarMode) || 'full';
    let avatarState = 'show';
    if (avatarMode === 'hidden') avatarState = 'hide';
    else if (avatarMode !== 'full' && isContinuous) avatarState = 'ghost';
    if (avatarState === 'hide') wrapper.classList.add('no-avatar-layout');
    else if (avatarState === 'ghost') wrapper.classList.add('avatar-invisible-layout');
    if (message.id) wrapper.dataset.id = message.id;
    const row = document.createElement('div');
    row.className = 'message-bubble-row';
    const info = document.createElement('div');
    info.className = 'message-info';
    const avatarImg = document.createElement('img');
    let art = message.petArt || '';
    if (!art && window.CrabNurseryCore && chat && chat.id) {
        try {
            const pet = window.CrabNurseryCore.getPet(chat.id);
            if (pet) art = (window.CrabNurseryCore.stageInfo(pet, message.timestamp || Date.now()).stage || {}).art || '';
        } catch (e) { /* ignore */ }
    }
    avatarImg.src = art;
    avatarImg.alt = message.petName || '小团子';
    avatarImg.className = 'message-avatar pn-chat-avatar' + (avatarState === 'hide' ? ' avatar-hidden' : avatarState === 'ghost' ? ' avatar-invisible' : '');
    avatarImg.setAttribute('draggable', 'false');
    info.appendChild(avatarImg);
    applyAvatarModeGuard(avatarImg, info, avatarState);
    const bubble = document.createElement('div');
    bubble.className = 'message-bubble received pn-chat-bubble';
    const textSpan = document.createElement('span');
    textSpan.className = 'bubble-content';
    textSpan.textContent = String(message.content || '');
    bubble.appendChild(textSpan);
    const timeSpan = document.createElement('span');
    timeSpan.className = 'message-time';
    const d = new Date(message.timestamp || Date.now());
    timeSpan.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if ((chat && chat.timestampStyle || 'bubble') === 'bubble') bubble.appendChild(timeSpan);
    row.appendChild(info);
    row.appendChild(bubble);
    wrapper.appendChild(row);
    return wrapper;
}

function createMessageBubbleElement(message, isContinuous = false, chatOverride = null) {
    const chat = chatOverride || ((currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId));
    /* 群语音通话记录卡片：独立居中渲染，不套角色头像与普通气泡 */
    if (message && message.groupVoiceLog) {
        const wrapper = document.createElement('div');
        wrapper.dataset.id = message.id || '';
        wrapper.className = 'message-wrapper group-call-log-row';
        const rec = ((chat && chat.callHistory) || []).find(r => r && r.id === message.callRecordId) || null;
        const durSec = rec ? rec.duration : 0;
        const mm = Math.floor((Number(durSec) || 0) / 60);
        const ss = Math.floor((Number(durSec) || 0) % 60);
        const durText = message.callDuration || (rec ? (mm ? (mm + '分' + ss + '秒') : (ss + '秒')) : '');
        const hasSummary = !!(rec && rec.summary);
        const pending = !!(rec && rec.summaryStatus === 'pending');
        const card = document.createElement('div');
        card.className = 'gclog-card';
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', '查看群语音通话记录');
        const icon = document.createElement('div');
        icon.className = 'gclog-icon';
        icon.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
        const main = document.createElement('div');
        main.className = 'gclog-main';
        const title = document.createElement('div');
        title.className = 'gclog-title';
        const titleText = document.createElement('span');
        titleText.textContent = '群语音通话已结束';
        title.appendChild(titleText);
        if (durText) {
            const dur = document.createElement('span');
            dur.className = 'gclog-dur';
            dur.textContent = durText;
            title.appendChild(dur);
        }
        const sub = document.createElement('div');
        sub.className = 'gclog-sub';
        sub.textContent = pending ? '正在生成通话总结…' : (hasSummary ? '点击查看总结' : '点击查看通话记录');
        main.appendChild(title);
        main.appendChild(sub);
        const arrow = document.createElement('span');
        arrow.className = 'gclog-arrow';
        arrow.textContent = '›';
        arrow.style.cssText = 'color:#c7b7c0;font-size:20px;line-height:1;flex:none;';
        card.appendChild(icon);
        card.appendChild(main);
        card.appendChild(arrow);
        card.addEventListener('click', function () {
            if (window.GroupVoiceCall && typeof window.GroupVoiceCall.showRecordDetail === 'function') {
                window.GroupVoiceCall.showRecordDetail((chat && chat.id) || currentChatId, message.callRecordId);
            }
        });
        wrapper.appendChild(card);
        return wrapper;
    }
    /* 养崽小螃蟹插话：独立渲染，不走角色头像框/气泡主题/回复解析 */
    if (message && message.isNurseryPet) return createNurseryPetBubbleElement(message, chat, isContinuous);
    // 这里需要把 isThinking 从 message 里解构出来
    let {role, content, timestamp, id, transferStatus, giftStatus, stickerData, senderId, quote, isWithdrawn, originalContent, isStatusUpdate, isThinking} = message;

    /* 群聊兼容：转换备份可能没有 senderId 只有 senderName —— 先按名字解析出成员 id，
       头像/昵称/引用/头像框/成员气泡样式等后续链路全部走正常匹配 */
    if (currentChatType === 'group' && !senderId && role !== 'user' && message.senderName) {
        const sm = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, null, message);
        if (sm) senderId = sm.id;
    }
    
    // 【新增补丁】如果内容以 <thinking> 或 <think> 开头，强制标记为 isThinking
    // 防止因为数据库加载导致 isThinking 属性丢失，或者正则没匹配到的情况
    if (content && typeof content === 'string') {
        // 兜底机制：将误写的 [char发来的照片：xxx] 或 [char发来的视频：xxx] 修正为 [char发来的照片/视频：xxx]
        content = content.replace(/\[(.+?)发来的(照片|视频)[：:]([\s\S]+?)\]/g, '[$1发来的照片/视频：$3]');
        
        if (content.trim().startsWith('<thinking>') || content.trim().startsWith('<think>')) {
            isThinking = true;
        }
    }

    // 方括号内心旁白 [[THOUGHT:...]]：兜底剥离，绝不把标记和思考原样显示到普通气泡
    if (role === 'assistant' && !isThinking && typeof content === 'string' &&
        typeof splitThoughtMarkers === 'function' && /\[\[\s*THOUGHT\s*[:：]/i.test(content)) {
        content = splitThoughtMarkers(content).reply;
        if (!content || !content.trim()) return null;
    }

    // 思考消息：思维链面板开着 → 渲染成可展开的「思维链」条；关着 → 不渲染（调试模式仍走下方原逻辑）
    if (isThinking && !isDebugMode) {
        if (!isThinkingPanelVisible(chat)) return null;
        return createThinkingPanelElement(message, chat);
    }
    // 拦截：如果是状态更新，且没开调试模式，直接不渲染
    if (isStatusUpdate && !isDebugMode) return null;

    // ... 后续代码不变 ...


    const avatarMode = chat.avatarMode || 'full';
    let avatarClass = 'message-avatar';
    let avatarState = 'show';
    
    if (avatarMode === 'hidden') {
        avatarClass += ' avatar-hidden';
        avatarState = 'hide';
    } else if (avatarMode === 'kkt') {
        if (role === 'user') {
            avatarClass += ' avatar-hidden';
            avatarState = 'hide';
        } else if (isContinuous) {
            avatarClass += ' avatar-invisible';
            avatarState = 'ghost';
        }
    } else if (avatarMode === 'merge') {
        if (isContinuous) {
            avatarClass += ' avatar-invisible';
            avatarState = 'ghost';
        }
    }

    const isBilingualMode = chat.bilingualModeEnabled;
    let bilingualMatch = null;
    // 增加 && !isThinking，防止思考内容被当成双语消息解析
    if (isBilingualMode && role === 'assistant' && !isThinking) {
        // 修改正则以兼容 "的消息：" 和 "回复：" (包括 "并回复")
const contentMatch = content.match(/^\[.*?(?:消息|回复)[：:]([\s\S]+)\]$/);
        if (contentMatch) {
            const mainText = contentMatch[1].trim();
            
            // 优先尝试匹配「」
            const lastCloseBracket = mainText.lastIndexOf('」');
            if (lastCloseBracket > -1) {
                const lastOpenBracket = mainText.lastIndexOf('「', lastCloseBracket);
                if (lastOpenBracket > -1) {
                    const chineseText = mainText.substring(lastOpenBracket + 1, lastCloseBracket).trim();
                    const foreignText = mainText.substring(0, lastOpenBracket).trim();
                    if (foreignText && chineseText) {
                        bilingualMatch = [null, foreignText, chineseText];
                    }
                }
            }

            // 如果没有匹配到「」，则回退匹配 () 或 （）以兼容旧消息
            if (!bilingualMatch) {
                const lastCloseParen = Math.max(mainText.lastIndexOf(')'), mainText.lastIndexOf('）'));
                if (lastCloseParen > -1) {
                    const lastOpenParen = Math.max(
                        mainText.lastIndexOf('(', lastCloseParen),
                        mainText.lastIndexOf('（', lastCloseParen)
                    );
                    if (lastOpenParen > -1) {
                        const chineseText = mainText.substring(lastOpenParen + 1, lastCloseParen).trim();
                        const foreignText = mainText.substring(0, lastOpenParen).trim();
                        if (foreignText && chineseText) {
                            bilingualMatch = [null, foreignText, chineseText];
                        }
                    }
                }
            }
        }
    }

    /* 净化后按原文渲染（星尘雾由外层 renderBubbleText 分段处理） */
    function wrapForeignText(text) {
        return DOMPurify.sanitize(text);
    }

    /* 星尘：message.dust 是相对这段正文的 [起,止] 字符区间，把区间包成 .mie-dust，
       区间外的文字照旧走净化/韩语拆词。可以有好几段雾，也可以横跨换行。 */
    function renderBubbleText(text, dust) {
        const len = text.length;
        const ranges = [];
        if (Array.isArray(dust)) {
            for (const r of dust) {
                if (!Array.isArray(r)) continue;
                const s = Math.max(0, Math.min(len, r[0] | 0));
                const e = Math.max(0, Math.min(len, r[1] | 0));
                if (e > s) ranges.push([s, e]);
            }
            ranges.sort((a, b) => a[0] - b[0]);
        }
        if (!ranges.length) return wrapForeignText(text);

        let html = '';
        let cursor = 0;
        for (const [s, e] of ranges) {
            if (s < cursor) continue;
            if (s > cursor) html += wrapForeignText(text.slice(cursor, s));
            html += '<span class="mie-dust">' + wrapForeignText(text.slice(s, e)) + '</span>';
            cursor = e;
        }
        if (cursor < len) html += wrapForeignText(text.slice(cursor));
        return html;
    }

    if (bilingualMatch) {
        let foreignText = bilingualMatch[1].trim();
        let chineseText = bilingualMatch[2].trim();
        // 预设正则「显示时」：只改显示，不改存档
        if (typeof applyChatPresetRegex === 'function') {
            try {
                foreignText = applyChatPresetRegex(foreignText, chat, 'ai', undefined, 'display');
                chineseText = applyChatPresetRegex(chineseText, chat, 'ai', undefined, 'display');
            } catch (e) { /* 忽略单条 */ }
        }
        const wrapper = document.createElement('div');
        wrapper.dataset.id = id;
        wrapper.className = 'message-wrapper received';
        if (message.isContextDisabled) wrapper.classList.add('context-disabled');
        
        if (currentChatType === 'group') {
            wrapper.classList.add('group-message');
        }

        let avatarUrl = chat.avatar;
        let senderNickname = '';
        if (currentChatType === 'group') {
            const sender = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, senderId, message);
            if (sender) {
                avatarUrl = sender.avatar;
                senderNickname = sender.groupNickname;
            } else {
                avatarUrl = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
                if (message.senderName && message.senderName !== '旁白') senderNickname = message.senderName;
            }
        }

        const bubbleRow = document.createElement('div');
        bubbleRow.className = 'message-bubble-row';
        const timeString = `${pad(new Date(timestamp).getHours())}:${pad(new Date(timestamp).getMinutes())}`;
        
        const bubbleElement = document.createElement('div');
        bubbleElement.className = 'message-bubble received bilingual-bubble';
        
        const styleMode = chat.bilingualBubbleStyle || 'under';

        if (styleMode === 'inner' || styleMode === 'inner-no-line') {
            if (styleMode === 'inner-no-line') {
                bubbleElement.classList.add('inner-no-line-style');
            } else {
                bubbleElement.classList.add('inner-style');
            }
            
            bubbleElement.innerHTML =
                '<div class="bilingual-foreign-block">' + wrapForeignText(foreignText) + '</div>' +
                '<div class="bilingual-divider"></div>' +
                '<div class="translation-inner">' + DOMPurify.sanitize(chineseText) + '</div>';
        } else {
            bubbleElement.innerHTML = wrapForeignText(foreignText);
        }

        const themeKey = chat.theme || 'white_pink';
        const theme = colorThemes[themeKey] || colorThemes['white_pink'];
        const bubbleTheme = theme.received;
        if (!chat.useCustomBubbleCss) {
            bubbleElement.style.backgroundColor = bubbleTheme.bg;
            bubbleElement.style.color = bubbleTheme.text;
        }
        
        // Time Stamp Logic for Bilingual
        const timeSpan = document.createElement('span');
        timeSpan.className = 'message-time';
        timeSpan.textContent = timeString;

        const timestampStyle = chat.timestampStyle || 'bubble';

        // Append Time Stamp to Bubble (if style is bubble)
        if (timestampStyle === 'bubble') {
            bubbleElement.appendChild(timeSpan);
        }

        const messageInfo = document.createElement('div');
        messageInfo.className = 'message-info';
        const avatarImg = document.createElement('img');
        avatarImg.src = avatarUrl;
        avatarImg.className = avatarClass;
        // 头像框：私聊按角色区分（角色框/我的框）；群聊用成员专属头像框，自己发送用我的框
        const afFrame = (currentChatType === 'group')
            ? (role === 'user' ? chat.myAvatarFrame : ((chat.memberAvatarFrames || {})[senderId] || null))
            : (role === 'user' ? chat.myAvatarFrame : chat.avatarFrame);
        messageInfo.appendChild(applyAvatarFrame(avatarImg, afFrame, currentChatType));
        applyAvatarModeGuard(avatarImg, messageInfo, avatarState);

        if (timestampStyle === 'avatar') {
            messageInfo.appendChild(timeSpan);
        }

        if (currentChatType === 'group') {
            const contentContainer = document.createElement('div');
            contentContainer.className = 'group-msg-content';
            
            if (senderNickname) {
                const nicknameDiv = document.createElement('div');
                nicknameDiv.className = 'group-nickname';
                const titleBadge = (typeof window.createGroupTitleBadgeElement === 'function')
                    ? window.createGroupTitleBadgeElement(chat, senderId, message) : null;
                if (titleBadge) nicknameDiv.appendChild(titleBadge);
                const nicknameText = document.createElement('span');
                nicknameText.className = 'group-nickname-text';
                nicknameText.textContent = senderNickname;
                nicknameDiv.appendChild(nicknameText);
                contentContainer.appendChild(nicknameDiv);
            }
            
            contentContainer.appendChild(bubbleElement);
            bubbleRow.appendChild(messageInfo);
            bubbleRow.appendChild(contentContainer);
        } else {
            bubbleRow.appendChild(messageInfo);
            bubbleRow.appendChild(bubbleElement);
        }

        wrapper.appendChild(bubbleRow);

        if (styleMode === 'under') {
            const translationDiv = document.createElement('div');
            translationDiv.className = 'translation-text';
            translationDiv.textContent = chineseText;
            wrapper.appendChild(translationDiv);
        }

        // --- 【新增】在双语消息中注入引用(回复)气泡渲染逻辑 ---
        if (quote) {
            let quotedSenderName = '';
            // 解析被引用人的名字
            if (quote.senderId === 'user_me') {
                quotedSenderName = (currentChatType === 'private')
                    ? ((chat.myRemarkName && chat.myRemarkName.trim()) || chat.myName || 'User')
                    : chat.me.nickname;
            } else {
                quotedSenderName = resolveQuotedSenderName(chat, quote);
            }
            
            // 创建引用气泡 DOM
            const quoteDiv = document.createElement('div');
            quoteDiv.className = 'quoted-message';
            const sanitizedQuotedText = DOMPurify.sanitize(quote.content, { ALLOWED_TAGS: [] });
            quoteDiv.innerHTML = `<span class="quoted-sender">回复 ${quotedSenderName}</span><p class="quoted-text">${sanitizedQuotedText}</p>`;
            
            // 将引用气泡插入到双语主气泡的前面 (CSS绝对定位会自动处理位置)
            bubbleElement.prepend(quoteDiv);
        }
        // ---------------------------------------------------

        /* 群聊成员气泡：标记发送者，供「成员专属气泡」作用域样式选择 */
        if (currentChatType === 'group' && senderId) {
            const bb = wrapper.querySelector('.message-bubble');
            if (bb) bb.dataset.mid = senderId;
        }
        // 双语/引用气泡也是提前 return，必须在这里补挂表情回应/贴纸，否则返回再进就丢了
        if (typeof window.csAttachTapbacksToRow === 'function') window.csAttachTapbacksToRow(wrapper, message, chat);
        return wrapper;
    }

    const timeSkipRegex = /\[system-display:([\s\S]+?)\]/;
    const inviteRegex = /\[(.*?)邀请(.*?)加入了群聊\]/;
    const inviteEnterRegex = /\[(.*?)邀请了(.*?)进入了群聊\]/;
    const kickRegex = /\[(.*?)已将(.*?)移出了群聊\]/;
    const renameRegex = /\[(.*?)修改群名为[：:](.*?)\]/;
    const adminSetRegex = /\[(.*?)将(.*?)设为群管理员\]/;
    const adminCancelRegex = /\[(.*?)取消了(.*?)的群管理员身份\]/;
    const titleSetRegex = /^\[群主给(.+?)设置了群头衔[：:](.+?)\]$/;
    const titleRevokeRegex = /^\[群主撤下了(.+?)的群头衔\]$/;
    const noticeUpdateRegex = /^\[群管理员(.*?)修改了群公告\]$/;
    const groupMuteRegex = /^\[(群主|群管理员.+?)将(.+?)禁言了([^\]]+)\]$/;
    const groupUnmuteRegex = /^\[(群主|群管理员.+?)解除了(.+?)的禁言，禁言时长([^\]]+)\]$/;
    const groupMuteExpireRegex = /^\[(.+?)的禁言已到期，禁言时长([^\]]+)\]$/;
    const updateStatusRegex = /\[(.*?)\s*更新状态为\s*[：:]\s*(.*?)\]/;
    const callInviteRegex = /\[(.*?)向(.*?)发起了(视频|语音)通话\]/;
    const callRejectRegex = /\[(.*?)拒绝了(.*?)的(视频|语音)通话\]/;

    const timeSkipMatch = content.match(timeSkipRegex);
    const inviteMatch = content.match(inviteRegex);
    const inviteEnterMatch = content.match(inviteEnterRegex);
    const kickMatch = content.match(kickRegex);
    const renameMatch = content.match(renameRegex);
    const adminSetMatch = content.match(adminSetRegex);
    const adminCancelMatch = content.match(adminCancelRegex);
    const titleSetMatch = content.match(titleSetRegex);
    const titleRevokeMatch = content.match(titleRevokeRegex);
    const noticeUpdateMatch = content.match(noticeUpdateRegex);
    const groupMuteMatch = content.match(groupMuteRegex);
    const groupUnmuteMatch = content.match(groupUnmuteRegex);
    const groupMuteExpireMatch = content.match(groupMuteExpireRegex);
    const updateStatusMatch = content.match(updateStatusRegex);
    const callInviteMatch = content.match(callInviteRegex);
    const callRejectMatch = content.match(callRejectRegex);

    // 私聊消息正则
    const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
    const privateEndRegex = /^\[Private-End: (.*?) -> (.*?)\]$/;

    let invisibleRegex;
    const momentsRegex = /\[(?:.*?)\s*(?:发布了一条(?:私密)?(?:带图)?动态|评论了.*?|回复.*?|更新了个性签名)[：:][\s\S]+?\]/;
    // 外来备份（其他项目转换格式）的动态评论提示："用户刚刚发布了一条动态(ID: N)，内容摘要是...请你...发表评论"
    const foreignMomentRegex = /用户刚刚发布了一条动态\s*[(（]/;
    if (chat.showStatusUpdateMsg) {
        // 在末尾添加 |<thinking>[\s\S]*?<\/thinking>
        invisibleRegex = new RegExp([
            /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
            /\[.*?更换了头像\]/.source,
            /\[.*?已接收礼物\]/.source,
            /\[system:.*?\]/.source,
            /\[系统情景通知：.*?\]/.source,
            /\[.*?同意了.*?的代付请求\]/.source,
            /\[.*?拒绝了.*?的代付请求\]/.source,
            /<thinking>[\s\S]*?<\/thinking>/.source,
            /^<thinking>[\s\S]*/.source,
            /<think>[\s\S]*?<\/think>/.source,
            /^<think>[\s\S]*/.source,
            momentsRegex.source,
            foreignMomentRegex.source
        ].join('|'));
    } else {
        // 在末尾添加 |<thinking>[\s\S]*?<\/thinking>
        invisibleRegex = new RegExp([
            /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
            /\[.*?更换了头像\]/.source,
            /\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]/.source,
            /\[.*?已接收礼物\]/.source,
            /\[system:.*?\]/.source,
            /\[系统情景通知：.*?\]/.source,
            /\[.*?同意了.*?的代付请求\]/.source,
            /\[.*?拒绝了.*?的代付请求\]/.source,
            /<thinking>[\s\S]*?<\/thinking>/.source,
            /^<thinking>[\s\S]*/.source,
            /<think>[\s\S]*?<\/think>/.source,
            /^<think>[\s\S]*/.source,
            momentsRegex.source,
            foreignMomentRegex.source
        ].join('|'));
    }

    let isDebugHiddenMsg = false;
    // 在这里增加 || isThinking，只要标记为思考中，就强制走隐形消息逻辑
    if (invisibleRegex.test(content) || privateRegex.test(content) || privateEndRegex.test(content) || isThinking) {
        if (!isDebugMode) return null; 
        isDebugHiddenMsg = true;       
    }

    const wrapper = document.createElement('div');
    wrapper.dataset.id = id;
    if (isDebugHiddenMsg) {
        wrapper.className = 'message-wrapper received';
        if (message.isContextDisabled) wrapper.classList.add('context-disabled'); 
        const bubbleRow = document.createElement('div');
        bubbleRow.className = 'message-bubble-row';
        const bubble = document.createElement('div');
        bubble.className = 'message-bubble debug-visible'; 
        bubble.textContent = content; 
        bubbleRow.appendChild(bubble);
        wrapper.appendChild(bubbleRow);
        return wrapper;
    }

    if (isWithdrawn) {
        wrapper.className = 'message-wrapper system-notification';
        if (message.isContextDisabled) wrapper.classList.add('context-disabled');
        const withdrawnText = (role === 'user') ? '你撤回了一条消息' : `${chat.remarkName || chat.name}撤回了一条消息`;
        wrapper.innerHTML = `<div><span class="withdrawn-message">${withdrawnText}</span></div><div class="withdrawn-content">${originalContent ? DOMPurify.sanitize(originalContent.replace(/\[.*?的消息[：:]([\s\S]+?)\]/, '$1')) : ''}</div>`;
        const withdrawnMessageSpan = wrapper.querySelector('.withdrawn-message');
        if (withdrawnMessageSpan) {
            withdrawnMessageSpan.addEventListener('click', () => {
                const withdrawnContent = wrapper.querySelector('.withdrawn-content');
                if (withdrawnContent && withdrawnContent.textContent.trim()) {
                    withdrawnContent.classList.toggle('active');
                }
            });
        }
        return wrapper;
    }
    // 【新增】 && !isThinking —— 只有当不是思考过程时，才允许渲染成系统通知气泡
    if ((timeSkipMatch || inviteMatch || inviteEnterMatch || kickMatch || renameMatch || adminSetMatch || adminCancelMatch || titleSetMatch || titleRevokeMatch || noticeUpdateMatch || groupMuteMatch || groupUnmuteMatch || groupMuteExpireMatch || (updateStatusMatch && chat.showStatusUpdateMsg) || callInviteMatch || callRejectMatch) && !isThinking) {
        wrapper.className = 'message-wrapper system-notification';
        if (message.isContextDisabled) wrapper.classList.add('context-disabled');
        let bubbleText = '';
        if (timeSkipMatch) bubbleText = timeSkipMatch[1];
        if (inviteMatch) bubbleText = `${groupSystemActorLabel(inviteMatch[1], chat)}邀请${inviteMatch[2]}加入了群聊`;
        if (inviteEnterMatch) bubbleText = `${groupSystemActorLabel(inviteEnterMatch[1], chat)}邀请了${inviteEnterMatch[2]}进入了群聊`;
        if (kickMatch) { const a = groupSystemActorLabel(kickMatch[1], chat); bubbleText = `${a}${a === '你' ? '把' : '已将'}${kickMatch[2]}移出了群聊`; }
        if (renameMatch) bubbleText = `${groupSystemActorLabel(renameMatch[1], chat)}修改群名为“${renameMatch[2]}”`;
        if (adminSetMatch) { const a = groupSystemActorLabel(adminSetMatch[1], chat); bubbleText = `${a}${a === '你' ? '把' : '将'}${adminSetMatch[2]}设为群管理员`; }
        if (adminCancelMatch) bubbleText = `${groupSystemActorLabel(adminCancelMatch[1], chat)}取消了${adminCancelMatch[2]}的群管理员身份`;
        if (titleSetMatch) bubbleText = `你给${titleSetMatch[1]}设置了群头衔“${titleSetMatch[2]}”`;
        if (titleRevokeMatch) bubbleText = `你撤下了${titleRevokeMatch[1]}的群头衔`;
        if (noticeUpdateMatch) bubbleText = `群管理员${noticeUpdateMatch[1]}修改了群公告`;
        if (groupMuteMatch) { const a = groupSystemActorLabel(groupMuteMatch[1], chat); bubbleText = `${a}${a === '你' ? '把' : '将'}${groupMuteMatch[2]}禁言了${groupMuteMatch[3]}`; }
        if (groupUnmuteMatch) bubbleText = `${groupSystemActorLabel(groupUnmuteMatch[1], chat)}解除了${groupUnmuteMatch[2]}的禁言（禁言时长：${groupUnmuteMatch[3]}）`;
        if (groupMuteExpireMatch) bubbleText = `${groupMuteExpireMatch[1]}的禁言已到期（禁言时长：${groupMuteExpireMatch[2]}）`;
        if (updateStatusMatch) bubbleText = `${String(updateStatusMatch[1]).trim()} 更新状态为：${String(updateStatusMatch[2]).trim()}`;
        if (callInviteMatch) bubbleText = `${callInviteMatch[1]}向${callInviteMatch[2]}发起了${callInviteMatch[3]}通话`;
        if (callRejectMatch) bubbleText = `${callRejectMatch[1]}拒绝了${callRejectMatch[2]}的${callRejectMatch[3]}通话`;
        wrapper.innerHTML = '';
        const bubbleEl = document.createElement('div');
        bubbleEl.className = 'system-notification-bubble';
        bubbleEl.textContent = bubbleText;
        wrapper.appendChild(bubbleEl);
        return wrapper;
    }

    const isSent = (role === 'user') || !!(message && message.isCallRecord && (message.callDirection || 'outgoing') === 'outgoing');
    let avatarUrl, bubbleTheme, senderNickname = '';
    const themeKey = chat.theme || 'white_pink';
    const theme = colorThemes[themeKey] || colorThemes['white_pink'];
    let messageSenderId = isSent ? 'user_me' : senderId;
    if (isSent) {
        avatarUrl = (currentChatType === 'private') ? chat.myAvatar : chat.me.avatar;
        bubbleTheme = theme.sent;
    } else {
        if (currentChatType === 'private') {
            avatarUrl = chat.avatar;
        } else {
            const sender = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, senderId, message);
            if (sender) {
                avatarUrl = sender.avatar;
                senderNickname = sender.groupNickname;
            } else {
                avatarUrl = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
                if (message.senderName && message.senderName !== '旁白') senderNickname = message.senderName;
            }
        }
        bubbleTheme = theme.received;
    }
    const timeString = `${pad(new Date(timestamp).getHours())}:${pad(new Date(timestamp).getMinutes())}`;
    wrapper.className = `message-wrapper ${isSent ? 'sent' : 'received'}`;
    if (message.isContextDisabled) wrapper.classList.add('context-disabled');
    if (currentChatType === 'group' && !isSent) {
        wrapper.classList.add('group-message');
    }
    if (avatarClass.includes('avatar-hidden')) {
        wrapper.classList.add('no-avatar-layout');
    }
    if (avatarClass.includes('avatar-invisible')) {
        wrapper.classList.add('avatar-invisible-layout');
    }
    /* 拒收状态只在我「被 TA 拉黑」时成立：我发出去的消息送不到
       （我拉黑 TA 时我自己照常能发，不带拒收标记；TA 那边的话由 chat_ai 落 rejected） */
    if (currentChatType === 'private' && chat && message.role === 'user'
        && chat.blockedByChar
        && (Number(message.timestamp) || 0) >= (Number(chat.blockedByCharAt) || 0)) {
        message.rejected = true;
    }
    const bubbleRow = document.createElement('div');
    bubbleRow.className = 'message-bubble-row';
    /* 我发出的线下邀请函：整封卡片居中显示，等 TA 回复；TA 答应后出现「欣然赴约」 */
    if (message.tmInvite) {
        const inv = message.tmInvite;
        wrapper.className = 'message-wrapper tm-letter-row';
        const card = document.createElement('div');
        card.className = 'tm-letter';
        const who = (chat.realName || chat.name || 'TA');
        card.innerHTML = `<div class="tm-letter-paper">
            <div class="tm-letter-brand">Invitation</div>
            <div class="tm-letter-sub">· 永恒之约 ·</div>
            <div class="tm-letter-invite">诚邀您赴约</div>
            <div class="tm-letter-with">与 ${DOMPurify.sanitize(who, { ALLOWED_TAGS: [] })} 的邂逅</div>
        </div>`;
        if (inv.outline) {
            const o = document.createElement('div');
            o.className = 'tm-letter-meta';
            o.textContent = '大纲 · ' + inv.outline;
            card.appendChild(o);
        }
        if (inv.opening) {
            const p = document.createElement('div');
            p.className = 'tm-letter-meta';
            p.textContent = '开场白 · ' + inv.opening;
            card.appendChild(p);
        }
        const foot = document.createElement('div');
        foot.className = 'tm-letter-foot';
        if (inv.accepted) {
            const go = document.createElement('button');
            go.type = 'button';
            go.className = 'tm-letter-go';
            go.textContent = '✦ 欣然赴约 ✦ →';
            go.addEventListener('click', ev => {
                ev.stopPropagation();
                if (window.MieTmoment && window.MieTmoment.acceptInviteCard) window.MieTmoment.acceptInviteCard(message.id);
            });
            foot.appendChild(go);
        } else if (inv.declined) {
            foot.textContent = '这次没能赴约';
        } else {
            foot.textContent = '等待回复中...';
        }
        card.appendChild(foot);
        wrapper.appendChild(card);
        return wrapper;
    }
    let bubbleElement;
    const urlRegex = /^(https?:\/\/[^\s]+\.(?:jpg|jpeg|png|gif|webp|bmp|svg)|data:image\/[a-z]+;base64,)/i;
    
    const sentStickerRegex = /\[(?:.+?)发送的表情包[：:](.+?)\]/i;
    const receivedStickerRegex = /\[(?:.*?的)?表情包[：:](.+?)\]/i;
    
    const voiceRegex = /\[(?:.+?)的语音[：:]([\s\S]+?)\]/;
    const photoVideoRegex = /\[(?:.+?)发来的照片\/视频[：:]([\s\S]+?)\]/;
    const privateSentTransferRegex = /\[.*?给你转账[：:]([\d.,]+)元[；;]备注[：:](.*?)\]/;
    const privateReceivedTransferRegex = /\[.*?的转账[：:]([\d.,]+)元[；;]备注[：:](.*?)\]/;
    const groupTransferRegex = /\[(.*?)\s*向\s*(.*?)\s*转账[：:]([\d.,]+)元[；;]备注[：:](.*?)\]/;
    const privateGiftRegex = /\[(?:.+?)送来的礼物[：:]([\s\S]+?)\]/;
    const groupGiftRegex = /\[(.*?)\s*向\s*(.*?)\s*送来了礼物[：:]([\s\S]+?)\]/;
    const imageRecogRegex = /\[.*?发来了一张图片[：:]\]/;
    const textRegex = /\[(?:.+?)的消息[：:]([\s\S]+?)\]/;
    const redPacketRegex = /\[(.*?)发出了一个拼手气红包[：:](.*?)元[；;]留言[：:](.*?)\]/;
    
    // 新版购物车小票格式: [A为B下单了：配送方式|总价|商品名 x数量]
    const shopOrderRegexNew = /\[(.*?)为(.*?)下单了[：:](.*?)\|(.*?)\|(.*?)\]/;
    // 代付请求格式: [A向B发起了代付请求:总价|商品名 x数量]
    const shopPayRequestRegex = /\[(.*?)向(.*?)发起了代付请求[：:](.*?)\|(.*?)\]/;
    
    // 通话记录格式: [视频通话记录：时间；时长；总结] 或 [语音通话记录：...]
    const callRecordRegex = /\[(视频|语音)通话记录[：:](.*?)[；;](.*?)[；;](.*?)\]/;
    
    // 转发聊天记录正则
    const forwardedChatRegex = new RegExp(`<${chat.realName}转发的聊天记录>([\\s\\S]+?)<\\/${chat.realName}转发的聊天记录>`);
    
    const shopOrderMatchNew = content.match(shopOrderRegexNew);
    const shopPayRequestMatch = content.match(shopPayRequestRegex);
    const callRecordMatch = content.match(callRecordRegex);
    const forwardedChatMatch = content.match(forwardedChatRegex);
    
    const sentStickerMatch = content.match(sentStickerRegex);
    const receivedStickerMatch = content.match(receivedStickerRegex);
    const voiceMatch = content.match(voiceRegex);
    const photoVideoMatch = content.match(photoVideoRegex);
    const privateSentTransferMatch = content.match(privateSentTransferRegex);
    const privateReceivedTransferMatch = content.match(privateReceivedTransferRegex);
    const groupTransferMatch = content.match(groupTransferRegex);
    const privateGiftMatch = content.match(privateGiftRegex);
    const groupGiftMatch = content.match(groupGiftRegex);
    const imageRecogMatch = content.match(imageRecogRegex);
    const textMatch = content.match(textRegex);
    const redPacketMatch = content.match(redPacketRegex);
    
    if (message && message.isCardDeck && message.deck &&
        window.CardDraw && typeof window.CardDraw.deckMarkup === 'function') {
        // 给角色抽：直接显示摊开的牌组，不套聊天气泡
        const deckWrap = document.createElement('div');
        deckWrap.className = 'dc-draw-msg dc-deck-msg ' + (isSent ? 'sent' : 'received');
        deckWrap.innerHTML = window.CardDraw.deckMarkup(message.deck, isSent ? 'user' : 'assistant');
        bubbleElement = deckWrap;
    } else if (message && message.isCardDraw && Array.isArray(message.draws) && message.draws.length &&
        window.CardDraw && typeof window.CardDraw.cardsMarkup === 'function') {
        // 抽卡：整张卡直接落在聊天流里，不套聊天气泡
        const cardWrap = document.createElement('div');
        cardWrap.className = 'dc-draw-msg ' + (isSent ? 'sent' : 'received');
        cardWrap.innerHTML = window.CardDraw.cardsMarkup(message.draws, isSent ? 'user' : 'assistant');
        bubbleElement = cardWrap;
    } else if (message && message.isMagicCard && message.magicCard && window.ChatMagic) {
        bubbleElement = window.ChatMagic.buildCard(message);
    } else if (message && message.isPovSnap && message.povSnap && window.PovSnap) {
        bubbleElement = window.PovSnap.buildCard(message);
    } else if (message && message.isNote && message.note) {
        const st = (window.CrumplePaper && window.CrumplePaper.styles[message.note.style]) || {};
        bubbleElement = document.createElement('div');
        bubbleElement.className = `note-ball ${isSent ? 'sent' : 'received'}`;
        bubbleElement.setAttribute('role', 'button');
        bubbleElement.setAttribute('aria-label', '打开小纸条');
        bubbleElement.innerHTML = `
            <span class="nb-face">
                <span class="nb-crease c1"></span>
                <span class="nb-crease c2"></span>
                <span class="nb-crease c3"></span>
                <span class="nb-shine"></span>
            </span>
            <span class="nb-label">${DOMPurify.sanitize(st.label || '小纸条')} · 点开</span>`;
        bubbleElement.style.setProperty('--nb-paper', st.paper || '#f7f4ea');
        bubbleElement.style.setProperty('--nb-ink', st.ink || '#31405c');
        bubbleElement.addEventListener('click', function () {
            if (window.ChatNote) window.ChatNote.openFromBubble(message.note, bubbleElement);
        });
    } else if (message && message.pickupCard) {
        // 昨夜拾音卡：实时通话守夜录到的原声，由角色挑一段发进聊天
        const p = message.pickupCard;
        bubbleElement = document.createElement('div');
        bubbleElement.className = 'pickup-card';
        bubbleElement.innerHTML = `
            <div class="pickup-card-head">
                <svg class="pickup-card-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
                <span class="pickup-card-title">昨夜拾音</span>
            </div>
            <div class="pickup-card-meta">${p.time} · ${p.name} · ${p.duration}"</div>
            <button class="pickup-card-play" type="button">${p.audioData ? '▶ 播放' : '原声未保留'}</button>
        `;
        const pickupBtn = bubbleElement.querySelector('.pickup-card-play');
        if (p.audioData) {
            pickupBtn.addEventListener('click', () => {
                if (bubbleElement.classList.contains('pickup-playing')) {
                    if (window._pickupAudio) window._pickupAudio.pause();
                    return;
                }
                document.querySelectorAll('.pickup-card.pickup-playing').forEach(c => c.classList.remove('pickup-playing'));
                if (window._pickupAudio) { window._pickupAudio.pause(); window._pickupAudio = null; }
                const au = new Audio(p.audioData);
                window._pickupAudio = au;
                const resetPickup = () => { bubbleElement.classList.remove('pickup-playing'); pickupBtn.textContent = '▶ 播放'; };
                au.addEventListener('ended', resetPickup);
                au.addEventListener('error', resetPickup);
                au.addEventListener('pause', resetPickup);
                bubbleElement.classList.add('pickup-playing');
                pickupBtn.textContent = '❚❚ 暂停';
                au.play().catch(resetPickup);
            });
        } else {
            pickupBtn.disabled = true;
        }
    } else if (message && (message.type === 'group-poll' || message.type === 'group-solitaire') && window.GroupActivities && typeof window.GroupActivities.activityCardHtml === 'function') {
        const tmp = document.createElement('div');
        tmp.innerHTML = window.GroupActivities.activityCardHtml(message, chat);
        bubbleElement = tmp.firstElementChild || tmp;
    } else if (redPacketMatch || message.type === 'red-packet') {
        const senderName = redPacketMatch ? redPacketMatch[1] : (isSent ? '你' : '用户');
        const regexRemark = redPacketMatch ? redPacketMatch[3] : '';
        const remark = message.remark || regexRemark || '恭喜发财，大吉大利';

        // 私聊红包（用户发出 / 角色发来）：走红包样式 + 竖版红包卡片
        if (window.Hongbao && (currentChatType === 'private' || message.hbPrivate)) {
            bubbleElement = window.Hongbao.buildPrivateCard(message, chat, { isSent, remark });
        } else if (window.Hongbao) {
            // 群聊红包：沿用拼手气领取逻辑，套上好友 / 用户红包样式
            const isExclusiveGroupPacket = message.hbGroupType === 'exclusive' || !!message.hbExclusiveToId;
            bubbleElement = window.Hongbao.buildGroupCard(message, chat, { isSent, senderName, remark });
            bubbleElement.style.cursor = 'pointer';
            bubbleElement.addEventListener('click', async () => {
                // 专属红包只给指定成员；不是自己的一律只能看详情、不能领
                if (isExclusiveGroupPacket && String(message.hbExclusiveToId || '') !== 'user_me') {
                    if (typeof showRedPacketDetails === 'function') {
                        showRedPacketDetails(message, chat);
                    }
                    return;
                }
                if (!message.isRevealed) {
                    if (message.distributions && message.distributions['user_me']) {
                        if (typeof showRedPacketDetails === 'function') {
                            showRedPacketDetails(message, chat);
                        }
                        return;
                    }
                    if (message.pool && message.pool.length > 0) {
                        const randomIndex = Math.floor(Math.random() * message.pool.length);
                        const grabbedAmount = message.pool.splice(randomIndex, 1)[0];
                        if (!message.distributions) message.distributions = {};
                        message.distributions['user_me'] = grabbedAmount;

                        if (!isSent && grabbedAmount > 0 && window.Wallet) {
                            Wallet.income(grabbedAmount, {
                                type: 'redpacket_in',
                                title: '收到群红包',
                                subtitle: isExclusiveGroupPacket ? `来自 ${senderName} 的专属红包` : `来自 ${senderName} 的拼手气红包`
                            });
                        }

                        if (message.pool.length === 0) {
                            message.isRevealed = true;
                        }

                        await saveData();

                        if (typeof showRedPacketDetails === 'function') {
                            showRedPacketDetails(message, chat);
                        }
                    } else {
                        showToast('手慢了，红包派完了');
                        message.isRevealed = true;
                        await saveData();
                        if (typeof showRedPacketDetails === 'function') {
                            showRedPacketDetails(message, chat);
                        }
                    }
                } else {
                    if (typeof showRedPacketDetails === 'function') {
                        showRedPacketDetails(message, chat);
                    }
                }
            });
        } else {
        bubbleElement = document.createElement('div');
        bubbleElement.className = 'red-packet-card';
        bubbleElement.innerHTML = `
            <div class="red-packet-top">
                <div class="red-packet-icon">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" class="bi bi-piggy-bank" viewBox="0 0 16 16">
                      <path d="M5 6.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0zm1.138-1.496A6.613 6.613 0 0 1 7.964 4.5c.666 0 1.303.097 1.893.273a.5.5 0 0 0 .286-.958A7.602 7.602 0 0 0 7.964 3.5c-.734 0-1.441.103-2.102.292a.5.5 0 1 0 .276.962z"/>
                      <path fill-rule="evenodd" d="M7.964 1.527c-2.977 0-5.571 1.704-6.32 4.125h-.55A1 1 0 0 0 .11 6.824l.254 1.46a1.5 1.5 0 0 0 1.478 1.243h.263c.3.513.688.978 1.145 1.382l-.729 2.477a.5.5 0 0 0 .48.641h2a.5.5 0 0 0 .471-.332l.482-1.351c.635.173 1.31.267 2.011.267.707 0 1.388-.095 2.028-.272l.543 1.372a.5.5 0 0 0 .465.316h2a.5.5 0 0 0 .478-.645l-.761-2.506C13.81 9.895 14.5 8.559 14.5 7.069c0-.145-.007-.29-.02-.431.261-.11.508-.266.705-.444.315.306.815.306.815-.417 0 .223-.5.223-.461-.026a.95.95 0 0 0 .09-.255.7.7 0 0 0-.202-.645.58.58 0 0 0-.707-.098.735.735 0 0 0-.375.562c-.024.243.082.48.32.654a2.112 2.112 0 0 1-.259.153c-.534-2.664-3.284-4.595-6.442-4.595zM2.516 6.26c.455-2.066 2.667-3.733 5.448-3.733 3.146 0 5.536 2.114 5.536 4.542 0 1.254-.624 2.41-1.67 3.248a.5.5 0 0 0-.165.535l.66 2.175h-.985l-.59-1.487a.5.5 0 0 0-.629-.288c-.661.23-1.39.359-2.157.359a6.558 6.558 0 0 1-2.157-.359.5.5 0 0 0-.635.304l-.525 1.471h-.979l.633-2.15a.5.5 0 0 0-.17-.534 4.649 4.649 0 0 1-1.284-1.541.5.5 0 0 0-.446-.275h-.56a.5.5 0 0 1-.492-.414l-.254-1.46h.933a.5.5 0 0 0 .488-.393zm12.621-.857a.565.565 0 0 1-.098.21.704.704 0 0 1-.044-.025c-.146-.09-.157-.175-.152-.223a.236.236 0 0 1 .117-.173c.049-.027.08-.021.113.012a.202.202 0 0 1 .064.199z"/>
                    </svg>
                </div>
                <div class="red-packet-info">
                    <div class="red-packet-remark">${DOMPurify.sanitize(remark)}</div>
                    <div class="red-packet-type">拼手气红包</div>
                </div>
            </div>
        `;

        // 绑定点击事件
        bubbleElement.style.cursor = 'pointer';
        bubbleElement.addEventListener('click', async () => {
            if (!message.isRevealed) {
                if (message.distributions && message.distributions['user_me']) {
                    // 已经抢过，直接显示详情
                    if (typeof showRedPacketDetails === 'function') {
                        showRedPacketDetails(message, chat);
                    }
                    return;
                }
                if (message.pool && message.pool.length > 0) {
                    // 随机抽取一个金额
                    const randomIndex = Math.floor(Math.random() * message.pool.length);
                    const grabbedAmount = message.pool.splice(randomIndex, 1)[0];
                    if (!message.distributions) message.distributions = {};
                    message.distributions['user_me'] = grabbedAmount;

                    if (!isSent && grabbedAmount > 0 && window.Wallet) {
                        Wallet.income(grabbedAmount, {
                            type: 'redpacket_in',
                            title: '收到群红包',
                            subtitle: `来自 ${senderName} 的拼手气红包`
                        });
                    }
                    
                    // 如果池子空了，标记为已揭晓
                    if (message.pool.length === 0) {
                        message.isRevealed = true;
                    }
                    
                    await saveData();
                    
                    // 领取成功后显示详情
                    if (typeof showRedPacketDetails === 'function') {
                        showRedPacketDetails(message, chat);
                    }
                } else {
                    showToast('手慢了，红包派完了');
                    message.isRevealed = true;
                    await saveData();
                    if (typeof showRedPacketDetails === 'function') {
                        showRedPacketDetails(message, chat);
                    }
                }
            } else {
                // 已揭晓，直接显示详情
                if (typeof showRedPacketDetails === 'function') {
                    showRedPacketDetails(message, chat);
                }
            }
        });
        }
    } else if (forwardedChatMatch) {
        const chatContent = forwardedChatMatch[1].trim();
        // 截取前两行作为预览
        const lines = chatContent.split('\n').filter(line => line.trim() !== '');
        const previewLines = lines.slice(0, 3).map(line => {
            // 简单截断过长的行
            return line.length > 20 ? line.substring(0, 20) + '...' : line;
        }).join('<br>');
        
        bubbleElement = document.createElement('div');
        bubbleElement.className = 'forwarded-chat-card';
        bubbleElement.innerHTML = `
            <div class="forwarded-chat-title">${chat.realName}的聊天记录</div>
            <div class="forwarded-chat-preview">${DOMPurify.sanitize(previewLines)}</div>
            <div class="forwarded-chat-footer">聊天记录</div>
        `;
        
        // 绑定点击事件，显示完整聊天记录
        bubbleElement.addEventListener('click', () => {
            if (typeof showForwardedChatModal === 'function') {
                showForwardedChatModal(chatContent, chat.realName);
            }
        });
    } else if (callRecordMatch) {
        // 通话记录气泡：谁打给谁就落在谁那边；显示电话图标 + 语音/视频通话 + 时长/未接通，点开看详情
        const type = callRecordMatch[1];
        const durationStr = message.callDuration || callRecordMatch[3];
        const answered = message.callAnswered != null ? !!message.callAnswered : (durationStr !== '0秒' && durationStr !== '未接通');
        const timeLabel = answered ? durationStr : '未接通';
        bubbleElement = document.createElement('div');
        bubbleElement.className = `message-bubble call-record-bubble ${(message.callDirection || 'outgoing') === 'incoming' ? 'received' : 'sent'}`;
        bubbleElement.innerHTML = `<span class="call-record-main"><svg class="call-record-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg><span class="call-record-label">${type}通话</span><span class="call-record-duration">${timeLabel}</span></span>`;
        bubbleElement.title = '点击查看通话详情';
        bubbleElement.style.cursor = 'pointer';
        if (message.callRecordId) {
            bubbleElement.addEventListener('click', () => {
                if (window.VideoCallModule && typeof window.VideoCallModule.showDetailModal === 'function') {
                    window.VideoCallModule.showDetailModal(message.callRecordId);
                }
            });
        }
    } else if (shopOrderMatchNew) {
        // 角色点外卖消息：[A为B下单了：配送方式|总价|商品名 x数量]
        // 统一走 ShopOrderCard（A / C 两套样式按消息稳定随机）
        const ocData = window.ShopOrderCard ? window.ShopOrderCard.parse(content, message) : null;
        if (ocData && window.ShopOrderCard) {
            bubbleElement = window.ShopOrderCard.buildElement(ocData, {
                msg: message,
                chat: chat,
                isSent: isSent
            });
        } else {
            bubbleElement = document.createElement('div');
            bubbleElement.className = 'message-bubble ' + (isSent ? 'sent' : 'received');
            bubbleElement.textContent = content;
        }

    } else if (shopPayRequestMatch) {
        // 代付请求 - 美团外卖风格
        // [A向B发起了代付请求:总价|商品名 x数量]
        const totalPrice = shopPayRequestMatch[3];
        const itemsStr = shopPayRequestMatch[4];

        bubbleElement = document.createElement('div');
        bubbleElement.className = 'pay-bubble';
        bubbleElement.style.cursor = 'pointer';
        bubbleElement.dataset.msgId = id;

        let statusTag = '';
        if (message.payStatus === 'paid') {
            statusTag = '<span class="pay-bubble-status paid">已支付</span>';
        } else if (message.payStatus === 'rejected') {
            statusTag = '<span class="pay-bubble-status rejected">已拒绝</span>';
        }

        bubbleElement.innerHTML = `
            <div class="pay-bubble-top">
                <span class="pay-bubble-icon">🥡</span>
                <span class="pay-bubble-brand">美团外卖</span>
                <span class="pay-bubble-sep">|</span>
                <span class="pay-bubble-sub">外卖美食奶茶咖啡...</span>
                <span class="pay-bubble-safe">交易保障</span>
            </div>
            <div class="pay-bubble-greet">Hi，你和我的距离只差一顿外卖~</div>
            <div class="pay-bubble-yellow">
                <div class="pay-bubble-yellow-inner">
                    <div class="pay-bubble-cta">来帮我代付吧 ~</div>
                    <div class="pay-bubble-card">
                        <div class="pay-bubble-card-label">代付金额</div>
                        <div class="pay-bubble-card-price">¥${totalPrice}</div>
                        <button class="pay-bubble-btn" data-pay-action="detail">查看详情</button>
                    </div>
                </div>
            </div>
            <div class="pay-bubble-bottom">
                <span class="pay-bubble-mini-icon">◆</span>
                <span>小程序</span>
                ${statusTag}
            </div>
        `;

        // 点击气泡打开详情页
        bubbleElement.addEventListener('click', () => {
            openPayDetailModal(message, chat, id, shopPayRequestMatch);
        });

    } else if ((isSent && sentStickerMatch) || (!isSent && receivedStickerMatch)) {
        bubbleElement = document.createElement('div');
        bubbleElement.className = 'image-bubble';
        let stickerSrc = '';
        
        if (isSent && stickerData) {
            stickerSrc = stickerData;
        } else {
            const stickerName = isSent ? sentStickerMatch[1].trim() : receivedStickerMatch[1].trim();
            
            const groups = (chat.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
            
            let targetSticker = null;
            if (groups.length > 0) {
                targetSticker = db.myStickers.find(s => stickerGroupsOf(s).some(g => groups.includes(g)) && s.name === stickerName);
            }
            
            if (!targetSticker) {
                targetSticker = db.myStickers.find(s => s.name === stickerName);
            }
            
            if (targetSticker) {
                stickerSrc = targetSticker.data;
            } else {
                stickerSrc = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg'; 
            }
        }
        bubbleElement.innerHTML = `<img loading="lazy" decoding="async" src="${stickerSrc}" alt="表情包">`;
    } else if (privateGiftMatch || groupGiftMatch) {
        const match = privateGiftMatch || groupGiftMatch;
        bubbleElement = document.createElement('div');
        bubbleElement.className = 'gift-card';
        if (giftStatus === 'received') {
            bubbleElement.classList.add('received');
        }
        let giftText;
        if (groupGiftMatch) {
            const from = groupGiftMatch[1];
            const to = groupGiftMatch[2];
            giftText = isSent ? `你送给 ${to} 的礼物` : `${from} 送给 ${to} 的礼物`;
        } else {
            giftText = isSent ? '您有一份礼物～' : '您有一份礼物～';
        }
        bubbleElement.innerHTML = `<img src="https://i.postimg.cc/rp0Yg31K/chan-75.png" alt="gift" class="gift-card-icon"><div class="gift-card-text">${giftText}</div><div class="gift-card-received-stamp">已查收</div>`;
        const description = groupGiftMatch ? groupGiftMatch[3].trim() : match[1].trim();
        const descriptionDiv = document.createElement('div');
        descriptionDiv.className = 'gift-card-description';
        descriptionDiv.textContent = description;
        wrapper.appendChild(descriptionDiv);
    } else if (voiceMatch) {
        const hasVoiceAudio = !!message.voiceAudio;
        bubbleElement = document.createElement('div');
        bubbleElement.className = 'voice-bubble';
        if (!chat.useCustomBubbleCss) {
            bubbleElement.style.backgroundColor = bubbleTheme.bg;
            bubbleElement.style.color = bubbleTheme.text;
        }
        const voiceTextClean = window.MinimaxVoice ? window.MinimaxVoice.stripMarkers(voiceMatch[1]) : String(voiceMatch[1]).trim();
        const durLabel = hasVoiceAudio ? (message.voiceAudio.duration + '"') : calculateVoiceDuration(voiceTextClean) + '"';
        bubbleElement.innerHTML = `<svg class="play-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"></path></svg><span class="duration">${durLabel}</span>`;
        // 点击语音气泡播放
        bubbleElement.style.cursor = 'pointer';
        bubbleElement.addEventListener('click', async () => {
            const activeRawVoice = message.voiceAudio && message.voiceAudio.data;
            if (bubbleElement.classList.contains('voice-playing')) {
                if (activeRawVoice && rawVoiceAudioEl) { rawVoiceAudioEl.pause(); }
                else if (!message.voiceAudio && window.MinimaxVoice) window.MinimaxVoice.stop();
                bubbleElement.classList.remove('voice-playing');
                return;
            }
            document.querySelectorAll('.voice-bubble.voice-playing').forEach(b => b.classList.remove('voice-playing'));
            if (message.voiceAudio) {
                // 原声消息（不管是用户还是角色发的）：播放真实录音
                // 录音还在后台补全时先忽略点击，补全后即可正常播放
                if (!activeRawVoice) return;
                if (window.MinimaxVoice) window.MinimaxVoice.stop();
                if (!rawVoiceAudioEl || rawVoiceAudioEl.src !== activeRawVoice) {
                    if (rawVoiceAudioEl) { rawVoiceAudioEl.pause(); rawVoiceAudioEl = null; }
                    rawVoiceAudioEl = new Audio(activeRawVoice);
                    const bubble = bubbleElement;
                    rawVoiceAudioEl.addEventListener('ended', () => bubble.classList.remove('voice-playing'));
                    rawVoiceAudioEl.addEventListener('error', () => bubble.classList.remove('voice-playing'));
                    rawVoiceAudioEl.addEventListener('pause', () => bubble.classList.remove('voice-playing'));
                }
                bubbleElement.classList.add('voice-playing');
                try { await rawVoiceAudioEl.play(); } catch (e) { bubbleElement.classList.remove('voice-playing'); }
                return;
            }
            // 用户发的"文字占位"语音条（通过语音识别转文字发送，没有真实录音数据）：点击没声音
            // 只有角色发的语音条才会走下面的 MinimaxVoice.speak 生成 TTS 播放
            // 注：这里原本会弹「这条语音是文字转写，无真实录音可播放」，按需求已静默处理
            if (message && message.role === 'user') {
                return;
            }
            if (!window.MinimaxVoice) return;
            let charId = null;
            if (currentChatType === 'private') charId = chat.id;
            else if (message.characterId) charId = message.characterId;
            else if (message.senderName) {
                const mc = (db.characters || []).find(c => c.name === message.senderName || c.realName === message.senderName);
                if (mc) charId = mc.id;
            }
            if (bubbleElement.classList.contains('voice-playing')) {
                window.MinimaxVoice.stop();
                bubbleElement.classList.remove('voice-playing');
                return;
            }
            document.querySelectorAll('.voice-bubble.voice-playing').forEach(b => b.classList.remove('voice-playing'));
            window.MinimaxVoice.stop();
            bubbleElement.classList.add('voice-playing');
            try {
                const rawVoiceText = voiceMatch[1].trim();
                /* 双语模式：语音条里挂着的中文译文只用于看，不该念出来 */
                const voiceText = (chat.bilingualModeEnabled && typeof stripBilingualTranslationForSpeech === 'function')
                    ? stripBilingualTranslationForSpeech(rawVoiceText)
                    : rawVoiceText;
                const translationDropped = voiceText !== rawVoiceText;
                /* 之前合成过的音频可能把译文也念进去了：这条的缓存丢掉重合成（只有真的砍掉译文时才动，不误伤普通语音） */
                if (translationDropped && message.genVoiceAudio && message.genVoiceAudio.data) {
                    const cachedSrc = message.genVoiceAudio.srcText;
                    const plain = window.MinimaxVoice.stripMarkers ? window.MinimaxVoice.stripMarkers(voiceText) : voiceText;
                    if (!cachedSrc || cachedSrc !== plain) {
                        message.genVoiceAudio = null;
                        if (typeof saveData === 'function') { try { saveData(); } catch (e) {} }
                    }
                }
                let audio;
                const plan = window.MinimaxVoice.planVoice ? window.MinimaxVoice.planVoice(voiceText, charId, message.voiceBed) : { bed: null, hasShot: false };
                /* 音色ID被改过/删过重填的话，消息上固化的旧音频作废，用当前音色重说一遍再固化 */
                if (message.genVoiceAudio && message.genVoiceAudio.data
                    && window.MinimaxVoice.genVoiceStale && window.MinimaxVoice.genVoiceStale(message, charId)) {
                    message.genVoiceAudio = null;
                    if (typeof saveData === 'function') { try { saveData(); } catch (e) {} }
                }
                if (message.genVoiceAudio && message.genVoiceAudio.data) {
                    // 已生成过：直接回放固化在消息上的音频，不再重新生成
                    // 垫底场景音按当时定下的一起铺（message.voiceBed 记着），听完淡出
                    window.MinimaxVoice.stop();
                    if (message.voiceBed && message.voiceBed !== 'none' && window.MinimaxVoice.playBedStored) {
                        window.MinimaxVoice.playBedStored(message.voiceBed);
                    }
                    audio = new Audio(message.genVoiceAudio.data);
                    const fadeBed = () => { if (window.MinimaxVoice.stopBedSoft) window.MinimaxVoice.stopBedSoft(); };
                    audio.addEventListener('ended', fadeBed);
                    audio.addEventListener('error', fadeBed);
                    audio.addEventListener('pause', fadeBed);
                    audio.play().catch(() => fadeBed());
                } else if (window.MinimaxVoice.needsSequence && window.MinimaxVoice.needsSequence(voiceText, charId, message.voiceBed)) {
                    audio = await window.MinimaxVoice.speakSequence(voiceText, charId, null, message.voiceBed);
                    // 记下这条语音垫了什么，下次点开还是同一层，不会一次有一次没有
                    if (message.voiceBed === undefined) {
                        message.voiceBed = window.MinimaxVoice.bedForStore(plan.bed);
                        if (typeof saveData === 'function') { try { saveData(); } catch (e) {} }
                    }
                    // 只有一段人声的（比如只垫了雨声）也固化到消息上：之后点开走上面的回放，零请求
                    if (window.MinimaxVoice.persistToMessage) window.MinimaxVoice.persistToMessage(message, voiceText, charId);
                } else {
                    audio = await window.MinimaxVoice.speak(voiceText, charId);
                    // 首次播放后把音频固化到消息上，划掉后台重启后仍直接回放
                    if (window.MinimaxVoice.persistToMessage) window.MinimaxVoice.persistToMessage(message, voiceText, charId);
                }
                audio.addEventListener('ended', () => bubbleElement.classList.remove('voice-playing'));
                audio.addEventListener('error', () => bubbleElement.classList.remove('voice-playing'));
                audio.addEventListener('pause', () => bubbleElement.classList.remove('voice-playing'));
                if (!audio || audio.ended || audio.paused) bubbleElement.classList.remove('voice-playing');
            } catch (e) {
                bubbleElement.classList.remove('voice-playing');
                if (typeof showToast === 'function') showToast(e.message || '语音生成失败');
            }
        });
        if (!hasVoiceAudio) { // 原声消息不显示文字转写
            const transcriptDiv = document.createElement('div');
            transcriptDiv.className = 'voice-transcript';
            transcriptDiv.textContent = voiceTextClean;
            wrapper.appendChild(transcriptDiv);
        }
    } else if (photoVideoMatch) {
        const pvContent = photoVideoMatch[1].trim();

        if (currentChatType === 'private' && !isSent && message.genPhotoCleared) {
            bubbleElement = buildPvClearedCardElement(false);
        } else if (currentChatType === 'private' && !isSent && message.genPhotoId) {
            // 自动生图已经出图：按消息上记的 id 读回真图
            bubbleElement = buildPvPhotoCardElement(pvContent, message.genPhotoId);
        } else {
            let galleryItem = null;
            if (currentChatType === 'private' && !isSent && chat.useRealGallery && chat.gallery) {
                galleryItem = chat.gallery.find(item => item.name === pvContent) || null;
            }
            if (galleryItem) {
                bubbleElement = document.createElement('div');
                bubbleElement.className = 'image-bubble pdf-flip';
                bubbleElement.innerHTML = `<img loading="lazy" decoding="async" class="pdf-photo" src="${galleryItem.url}" alt="${pvContent}" style="cursor: pointer;">
                    <div class="pdf-desc-face"><div class="pdf-desc-text">${pvContent}</div></div>`;
            } else {
                bubbleElement = buildPvTextCardElement(pvContent, isSent);
            }
        }
    } else if (privateSentTransferMatch || privateReceivedTransferMatch || groupTransferMatch) {
        const isSentTransfer = !!privateSentTransferMatch || (groupTransferMatch && isSent);
        const match = privateSentTransferMatch || privateReceivedTransferMatch || groupTransferMatch;
        let amount, remarkText, titleText;
        if (groupTransferMatch) {
            const from = groupTransferMatch[1];
            const to = groupTransferMatch[2];
            amount = parseFloat(groupTransferMatch[3].replace(/,/g, '')).toFixed(2);
            remarkText = groupTransferMatch[4] || '';
            
            const myName = (currentChatType === 'private') ? chat.myName : chat.me.nickname;
            const isToMe = (to === myName);

            if (isSent) {
                titleText = `向 ${to} 转账`;
            } else {
                if (isToMe) {
                    titleText = `${from} 向你转账`;
                } else {
                    titleText = `${from} 向 ${to} 转账`;
                }
            }
        } else {
            amount = parseFloat(match[1].replace(/,/g, '')).toFixed(2);
            remarkText = match[2] || '';
            titleText = isSentTransfer ? '给你转账' : '转账';
        }
        bubbleElement = document.createElement('div');
        bubbleElement.className = `transfer-card ${isSentTransfer ? 'sent-transfer' : 'received-transfer'}`;
        
        let statusText = isSentTransfer ? '待查收' : '转账给你';
        if (groupTransferMatch && !isSent) {
            const to = groupTransferMatch[2];
            const myName = (currentChatType === 'private') ? chat.myName : chat.me.nickname;
            if (to === myName) {
                statusText = '转账给你';
            } else {
                statusText = '转账给Ta';
            }
        }
        
        if (transferStatus === 'received') {
            statusText = '已收款';
            bubbleElement.classList.add('received');
        } else if (transferStatus === 'returned') {
            statusText = '已退回';
            bubbleElement.classList.add('returned');
        }
        if ((transferStatus !== 'pending' && currentChatType === 'private') || currentChatType === 'group') {
            bubbleElement.style.cursor = 'default';
        }
        const remarkHTML = remarkText ? `<p class="transfer-remark">${remarkText}</p>` : '';
        bubbleElement.innerHTML = `<div class="overlay"></div><div class="transfer-content"><p class="transfer-title">${titleText}</p><p class="transfer-amount">¥${amount}</p>${remarkHTML}<p class="transfer-status">${statusText}</p></div>`;
    } else if (imageRecogMatch || urlRegex.test(content)) {
        bubbleElement = document.createElement('div');
        bubbleElement.className = 'image-bubble';
        bubbleElement.innerHTML = `<img loading="lazy" decoding="async" src="${content}" alt="图片消息">`;
    } else if (textMatch) {
        bubbleElement = document.createElement('div');
        bubbleElement.className = `message-bubble ${isSent ? 'sent' : 'received'}`;
        let userText = textMatch[1].trim().replace(/\[发送时间:.*?\]/g, '').trim();
        /* 触感空间：<touch strokes="n" span="s">…</touch> → 触摸徽章 + 剩余文字 */
        const touchMatch = userText.match(/<touch\s+strokes="(\d+)"\s+span="([\d.]+)s">([\s\S]*?)<\/touch>\s*([\s\S]*)$/);
        if (touchMatch) {
            bubbleElement.classList.add('touch');
            const chip = document.createElement('span');
            chip.className = 'ts-chip';
            chip.dataset.tsDetail = touchMatch[3].replace(/^[（(].*?[)）]\s*/, '').trim();
            chip.textContent = '👆 ' + (+touchMatch[1]);
            const dur = document.createElement('i');
            dur.textContent = touchMatch[2] + 's';
            chip.appendChild(dur);
            bubbleElement.appendChild(chip);
            userText = touchMatch[4].trim();
        }
        /* 聊天预设正则「显示时」：只改显示，历史里仍保留原文 */
        if (userText && typeof applyChatPresetRegex === 'function') {
            try { userText = applyChatPresetRegex(userText, chat, isSent ? 'user' : 'ai', undefined, 'display'); }
            catch (e) { /* 忽略单条 */ }
        }
        /* 炼金术：纯文本正则（显示前）。文本清理只影响显示，历史里还是原文 */
        if (userText && window.Alchemy && typeof window.Alchemy.applyText === 'function') {
            try { userText = window.Alchemy.applyText(userText, 'display', isSent ? 'user' : 'ai', chat); }
            catch (e) { /* 忽略单条 */ }
        }
        /* 渲染回复文本（星尘区间由 renderBubbleText 按区间分段） */
        if (userText) {
            const contentEl = document.createElement('span');
            contentEl.className = 'bubble-content';
            contentEl.innerHTML = renderBubbleText(userText, chat.stardustEnabled === false ? null : message.dust);
            bubbleElement.appendChild(contentEl);
            if (window.MieEmoText) {
                try { window.MieEmoText.apply(contentEl, chat); } catch (e) { /* 忽略 */ }
            }
        }
        if (!chat.useCustomBubbleCss) {
            bubbleElement.style.backgroundColor = bubbleTheme.bg;
            bubbleElement.style.color = bubbleTheme.text;
        }
    } else if (message && Array.isArray(message.parts) && message.parts[0].type === 'html') {
        bubbleElement = document.createElement('div');
        bubbleElement.className = `message-bubble ${isSent ? 'sent' : 'received'} html-bubble`;
        let htmlContent = message.parts[0].text;
        /* 炼金术：命中规则就把 <标记> 块换成模板渲染出来的卡片（关掉开关立刻回到原样，不动历史） */
        let alchemyHit = null;
        if (window.Alchemy && typeof window.Alchemy.renderBlock === 'function') {
            try { alchemyHit = window.Alchemy.renderBlock(htmlContent, chat, isSent ? 'user' : 'ai'); }
            catch (e) { console.warn('[炼金术] 渲染失败', e); }
        }
        if (alchemyHit && alchemyHit.html) htmlContent = alchemyHit.html;
        if (htmlContent.includes('<!DOCTYPE html>') || htmlContent.includes('<html')) {
            const processedHtml = processTemplate(htmlContent, chat);
            if (alchemyHit) {
                /* 模板正文里全是引号，走 srcdoc 属性会被截断：改成直接写属性，高度由模板脚本报回来再撑开 */
                const frame = document.createElement('iframe');
                frame.style.cssText = `width: 100%; min-width: 250px; height: ${alchemyHit.height || 420}px; border: none; background: white; border-radius: 10px;`;
                frame.setAttribute('data-alchemy-id', alchemyHit.id);
                frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-forms');
                frame.srcdoc = processedHtml;
                bubbleElement.appendChild(frame);
            } else {
                bubbleElement.innerHTML = `<iframe srcdoc="${processedHtml.replace(/"/g, '"')}" style="width: 100%; min-width: 250px; height: 350px; border: none; background: white; border-radius: 10px;"></iframe>`;
            }
        } else {
            const processedHtml = processTemplate(htmlContent, chat);
            bubbleElement.innerHTML = DOMPurify.sanitize(processedHtml, { ADD_TAGS: ['style'], ADD_ATTR: ['style'] });
        }
    } else {
        bubbleElement = document.createElement('div');
        bubbleElement.className = `message-bubble ${isSent ? 'sent' : 'received'}`;
        let displayedContent = content;
        const plainTextMatch = content.match(/^\[.*?[：:]([\s\S]*)\]$/);
        if (plainTextMatch && plainTextMatch[1]) {
            displayedContent = plainTextMatch[1].trim();
        }
        displayedContent = displayedContent.replace(/\[发送时间:.*?\]/g, '').trim();

        /* 聊天预设正则「显示时」：只改显示，历史里仍保留原文 */
        if (typeof applyChatPresetRegex === 'function') {
            try { displayedContent = applyChatPresetRegex(displayedContent, chat, isSent ? 'user' : 'ai', undefined, 'display'); }
            catch (e) { /* 忽略单条 */ }
        }

        /* 炼金术：纯文本正则（显示前）——清理类规则只影响显示，历史里还是原文 */
        if (window.Alchemy && typeof window.Alchemy.applyText === 'function') {
            try { displayedContent = window.Alchemy.applyText(displayedContent, 'display', isSent ? 'user' : 'ai', chat); }
            catch (e) { /* 忽略单条 */ }
        }

        const statusCfg = (typeof getStatusConfig === 'function') ? getStatusConfig(chat) : (chat.statusPanel || {});
        // 随机状态可能来自不同预设，优先用这条消息自己记录的正则隐藏状态码
        const statusHideRegex = (message && message.statusSnapshot && message.statusSnapshot.regex) || statusCfg.regexPattern;
        if (currentChatType === 'private' && !isSent && chat.statusPanel && chat.statusPanel.enabled && statusHideRegex && !isDebugMode) {
            try {
                let pattern = statusHideRegex;
                let flags = 'gs';

                const matchParts = pattern.match(/^\/(.*?)\/([a-z]*)$/);
                if (matchParts) {
                    pattern = matchParts[1];
                    flags = matchParts[2] || 'gs';
                    if (!flags.includes('g')) flags += 'g';
                }

                const regex = new RegExp(pattern, flags);
                displayedContent = displayedContent.replace(regex, '').trim();
            } catch (e) {
                console.error("渲染时隐藏状态码失败:", e);
            }
        }

        /* 此时此刻（线下模式）：解析 [线下邀请:…] / [惊喜上门:…] 标记 → 气泡内邀请卡片 */
        let tmMarker = null;
        if (!isSent && currentChatType === 'private' && typeof window.MieTmoment !== 'undefined') {
            try {
                const _tm = window.MieTmoment.extractMarkers(displayedContent);
                if (_tm.invite || _tm.surprise) {
                    tmMarker = _tm;
                    displayedContent = _tm.clean;
                }
            } catch (e) { /* 忽略 */ }
        }

        /* 历史消息/纯文本消息渲染（星尘区间由 renderBubbleText 处理） */
        bubbleElement.innerHTML = `<span class="bubble-content">${renderBubbleText(displayedContent, chat.stardustEnabled === false ? null : message.dust)}</span>`;

        if (window.MieEmoText) {
            try { window.MieEmoText.apply(bubbleElement.querySelector('.bubble-content'), chat); } catch (e) { /* 忽略 */ }
        }

        if (tmMarker) {
            try {
                const inv = window.MieTmoment.ensureInviteForMessage(chat.id, message, tmMarker.surprise || tmMarker.invite, tmMarker.surprise ? 'surprise' : 'invite');
                const card = document.createElement('div');
                card.className = 'tm-invite-card';
                const typeEl = document.createElement('div');
                typeEl.className = 'tm-invite-type';
                typeEl.textContent = tmMarker.surprise ? '惊 喜 上 门' : '线 下 邀 请 函';
                const bodyEl = document.createElement('div');
                bodyEl.className = 'tm-invite-body';
                bodyEl.textContent = `「${tmMarker.surprise || tmMarker.invite}」`;
                card.appendChild(typeEl);
                card.appendChild(bodyEl);
                if (tmMarker.surprise) {
                    if (message.tsurpriseDone) {
                        const done = document.createElement('div');
                        done.className = 'tm-invite-done';
                        done.textContent = '你开了门——';
                        card.appendChild(done);
                    } else {
                        const acts = document.createElement('div');
                        acts.className = 'tm-invite-actions';
                        const go = document.createElement('button');
                        go.type = 'button';
                        go.className = 'tmiv-yes';
                        go.textContent = '去开门';
                        go.addEventListener('click', ev => {
                            ev.stopPropagation();
                            message.tsurpriseDone = true;
                            saveData();
                            window.MieTmoment.openSurprise(chat.id, tmMarker.surprise);
                        });
                        acts.appendChild(go);
                        card.appendChild(acts);
                    }
                } else if (inv.accepted) {
                    const done = document.createElement('div');
                    done.className = 'tm-invite-done';
                    done.textContent = '已接受 · 进入线下剧情';
                    card.appendChild(done);
                } else if (inv.ignored) {
                    const done = document.createElement('div');
                    done.className = 'tm-invite-done';
                    done.textContent = '已忽略';
                    card.appendChild(done);
                } else {
                    const acts = document.createElement('div');
                    acts.className = 'tm-invite-actions';
                    const yes = document.createElement('button');
                    yes.type = 'button';
                    yes.className = 'tmiv-yes';
                    yes.textContent = '接受';
                    yes.addEventListener('click', ev => {
                        ev.stopPropagation();
                        window.MieTmomentUI.acceptInviteFromChat(inv.id);
                    });
                    const no = document.createElement('button');
                    no.type = 'button';
                    no.className = 'tmiv-no';
                    no.textContent = '不了';
                    no.addEventListener('click', ev => {
                        ev.stopPropagation();
                        window.MieTmomentUI.ignoreInviteFromChat(inv.id);
                        renderMessages();
                    });
                    acts.appendChild(yes);
                    acts.appendChild(no);
                    card.appendChild(acts);
                }
                bubbleElement.appendChild(card);
            } catch (e) {
                console.warn('[TM] 邀请卡片渲染失败:', e);
            }
        }
        if (!chat.useCustomBubbleCss) {
            bubbleElement.style.backgroundColor = bubbleTheme.bg;
            bubbleElement.style.color = bubbleTheme.text;
        }
    }
    const groupNickBadge = (currentChatType === 'group' && !isSent && senderNickname && typeof window.getGroupTitleBadgeHtml === 'function')
        ? window.getGroupTitleBadgeHtml(chat, senderId, message) : '';
    const nicknameHTML = (currentChatType === 'group' && !isSent && senderNickname)
        ? `<div class="group-nickname">${groupNickBadge}<span class="group-nickname-text">${senderNickname}</span></div>` : '';

    // Time Stamp Logic
    const timeSpan = document.createElement('span');
    timeSpan.className = 'message-time';
    timeSpan.textContent = timeString;

    const timestampStyle = chat.timestampStyle || 'bubble';

    // Append Time Stamp to Bubble (if style is bubble)
    // 注意：旧小票 (receipt-bubble) 和新外卖卡片 (shop-wm) 内部自带时间/日期信息，不需要外部时间戳
    // 红包 (red-packet-card) 也不需要外部时间戳
    if (bubbleElement && timestampStyle === 'bubble' && !bubbleElement.classList.contains('receipt-bubble') && !bubbleElement.classList.contains('shop-wm') && !bubbleElement.classList.contains('red-packet-card') && !bubbleElement.classList.contains('mg-card') && !bubbleElement.classList.contains('ga-card')) {
        bubbleElement.appendChild(timeSpan);
    }
    
    // Create message-info element manually to allow appending timestamp if needed
    const messageInfo = document.createElement('div');
    messageInfo.className = 'message-info';
    const avatarImg = document.createElement('img');
    avatarImg.src = avatarUrl;
    avatarImg.className = avatarClass;
    // 头像框：私聊按发送方区分；群聊接收用成员专属头像框，自己发送用我的框
    const afFrame = (currentChatType === 'group')
        ? (isSent ? chat.myAvatarFrame : ((chat.memberAvatarFrames || {})[senderId] || null))
        : (isSent ? chat.myAvatarFrame : chat.avatarFrame);
    messageInfo.appendChild(applyAvatarFrame(avatarImg, afFrame, currentChatType));
    applyAvatarModeGuard(avatarImg, messageInfo, avatarState);

    if (timestampStyle === 'avatar') {
        messageInfo.appendChild(timeSpan);
    }

    if (currentChatType === 'group' && !isSent) {
        // 群聊接收消息布局：头像左侧，右侧垂直排列昵称和气泡
        const contentContainer = document.createElement('div');
        contentContainer.className = 'group-msg-content';
        
        if (nicknameHTML) {
            contentContainer.innerHTML += nicknameHTML;
        }
        
        if (bubbleElement) {
            if (quote) {
                let quotedSenderName = '';
                if (quote.senderId === 'user_me') {
                    quotedSenderName = (currentChatType === 'private')
                        ? ((chat.myRemarkName && chat.myRemarkName.trim()) || chat.myName || 'User')
                        : chat.me.nickname;
                } else {
                    quotedSenderName = resolveQuotedSenderName(chat, quote);
                }
                const quoteDiv = document.createElement('div');
                quoteDiv.className = 'quoted-message';
                const sanitizedQuotedText = DOMPurify.sanitize(quote.content, { ALLOWED_TAGS: [] });
                quoteDiv.innerHTML = `<span class="quoted-sender">回复 ${quotedSenderName}</span><p class="quoted-text">${sanitizedQuotedText}</p>`;
                bubbleElement.prepend(quoteDiv);
            }
            contentContainer.appendChild(bubbleElement);
        }
        
        bubbleRow.appendChild(messageInfo);
        bubbleRow.appendChild(contentContainer);
    } else {
        // 私聊或发送消息布局：保持原样
        bubbleRow.appendChild(messageInfo);
        
        if (bubbleElement) {
            if (quote) {
                let quotedSenderName = '';
                if (quote.senderId === 'user_me') {
                    quotedSenderName = (currentChatType === 'private')
                        ? ((chat.myRemarkName && chat.myRemarkName.trim()) || chat.myName || 'User')
                        : chat.me.nickname;
                } else {
                    quotedSenderName = resolveQuotedSenderName(chat, quote);
                }
                const quoteDiv = document.createElement('div');
                quoteDiv.className = 'quoted-message';
                const sanitizedQuotedText = DOMPurify.sanitize(quote.content, { ALLOWED_TAGS: [] });
                quoteDiv.innerHTML = `<span class="quoted-sender">回复 ${quotedSenderName}</span><p class="quoted-text">${sanitizedQuotedText}</p>`;
                bubbleElement.prepend(quoteDiv);
            }
            bubbleRow.appendChild(bubbleElement);
        }
    }
    /* 群聊成员气泡：标记发送者，供「成员专属气泡」作用域样式选择 */
    if (currentChatType === 'group' && !isSent && senderId && bubbleElement && bubbleElement.classList.contains('message-bubble')) {
        bubbleElement.dataset.mid = senderId;
    }
    wrapper.prepend(bubbleRow);
    // 表情回应 / 贴贴纸：统一走 chat_stickers 的 helper（幂等，重复调用不会出两颗）
    if (typeof window.csAttachTapbacksToRow === 'function') {
        window.csAttachTapbacksToRow(wrapper, message, chat);
    } else {
        if (message.reactions && message.reactions.length > 0 && typeof buildReactionRow === 'function') {
            wrapper.appendChild(buildReactionRow(message, chat));
        }
        if (message.stickers && message.stickers.length > 0 && typeof buildStickerRow === 'function') {
            wrapper.appendChild(buildStickerRow(message, chat));
        }
    }
    /* 拒收：气泡旁边一个红 !，下面一行灰字（对齐糯叽叽）
       - 我发的：TA 拉黑了我 → 挂在气泡左侧
       - TA 发的：我拉黑了 TA → 挂在气泡右侧 */
    if (message && message.rejected) {
        const isMine = message.role === 'user';
        const bang = document.createElement('span');
        bang.className = 'msg-rejected-bang ' + (isMine ? 'on-sent' : 'on-received');
        bang.textContent = '!';
        if (bubbleRow) bubbleRow.appendChild(bang);
        const rejectTip = document.createElement('div');
        rejectTip.className = 'msg-rejected-tip';
        const whoName = (chat && (chat.remarkName || chat.name)) || 'TA';
        rejectTip.textContent = isMine
            ? '消息已发出，但被对方拒收了'
            : `你已把 ${whoName} 拉黑，这条消息被拒收`;
        wrapper.appendChild(rejectTip);
    }
    /* 群聊「自动生成语音」：开启后给填了角色音色的成员消息自动合成语音，气泡上加小喇叭按钮 */
    if (window.GroupAutoVoice && typeof window.GroupAutoVoice.decorateBubble === 'function') {
        try { window.GroupAutoVoice.decorateBubble(wrapper, chat, message); } catch (e) { /* 忽略 */ }
    }
    /* 镜像输入框：有历史输入轨迹的角色消息，在气泡下方挂「回放输入」 */
    if (!isSent && window.MieMirrorTyping && typeof window.MieMirrorTyping.decorateBubble === 'function') {
        try { window.MieMirrorTyping.decorateBubble(wrapper, chat, message); } catch (e) { /* 忽略 */ }
    }
    /* 用户思维链：由 MieUserThought.refreshAll 统一挂在本轮最上面气泡之上（与角色同款折叠条），此处不再改气泡内部 */
    return wrapper;
}

// 代付详情全屏弹窗
window.openPayDetailModal = function(message, chat, msgId, payMatch) {
    const totalPrice = payMatch[3];
    const itemsStr = payMatch[4];
    const payStatus = message.payStatus || 'pending';

    // 解析商品
    const items = itemsStr.split(/,\s*/).map(s => {
        const parts = s.match(/(.+?)\s*x(\d+)$/);
        if (parts) return { name: parts[1], qty: parseInt(parts[2], 10) };
        return { name: s, qty: 1 };
    });

    const isPaid = payStatus === 'paid';
    const isRejected = payStatus === 'rejected';
    const isPending = !isPaid && !isRejected;
    const isFromRole = message.role === 'assistant'; // 角色发来的代付请求 -> 用户可以点支付
    const canPay = isPending && isFromRole && !message.isPovSnap;

    // 角色头像
    const avatar = chat.avatar || '';
    const realName = chat.realName || '好友';

    // 店铺名（从第一条商品推断）
    const shopName = '附近美食外卖';

    let itemsHtml = items.map((it, idx) => `
        <div class="pd-item-row">
            <div class="pd-item-img" style="background:${['#ffe8d6','#d6e8ff','#e8ffd6','#ffe0e8','#fff3d6'][idx%5]}; display:flex; align-items:center; justify-content:center; font-size:calc(28px * var(--app-font-scale, 1));">🍜</div>
            <div class="pd-item-info">
                <div class="pd-item-name">${DOMPurify.sanitize(it.name)}</div>
                <div class="pd-item-desc">1人份 · x${it.qty}</div>
            </div>
            <div class="pd-item-price">¥${(parseFloat(totalPrice) / Math.max(items.length, 1)).toFixed(2)}</div>
        </div>
    `).join('');

    // 头部留言（气泡里没有，这里写一个默认的可爱话语）
    const greetMsg = isFromRole
        ? '我们友谊的小船更加稳固了~'
        : '快来帮我付一下吧~';

    // 状态卡片（上半部分）
    let statusCardHtml = '';
    if (isPaid) {
        statusCardHtml = `
            <div class="pd-status paid">
                <div class="pd-check">✓</div>
                <div class="pd-status-title">支付成功</div>
                <div class="pd-status-amount">¥${totalPrice}</div>
                <div class="pd-status-sub">他人代付</div>
            </div>
        `;
    } else if (isRejected) {
        statusCardHtml = `
            <div class="pd-status rejected">
                <div class="pd-check">✕</div>
                <div class="pd-status-title">已拒绝支付</div>
                <div class="pd-status-amount">¥${totalPrice}</div>
                <div class="pd-status-sub">代付请求已取消</div>
            </div>
        `;
    } else {
        statusCardHtml = `
            <div class="pd-status pending">
                <div class="pd-check-pending">🥡</div>
                <div class="pd-status-title">待支付</div>
                <div class="pd-status-amount">¥${totalPrice}</div>
                <div class="pd-status-sub">请确认后完成支付</div>
            </div>
        `;
    }

    // 按钮区
    let actionArea = '';
    if (canPay) {
        actionArea = `
            <div class="pd-notice">
                <div class="pd-notice-title">付款须知</div>
                <div class="pd-notice-item">1.代付订单创建后15分钟内未付款，订单会自动取消，可以重新下单。</div>
                <div class="pd-notice-item">2.当代付订单退款成功后，实付金额将原路退还代付人。</div>
            </div>
            <div class="pd-actions">
                <button class="pd-btn pd-btn-secondary" data-pay-detail-close>取消</button>
                <button class="pd-btn pd-btn-primary" data-pay-detail-action="pay">确认支付 ¥${totalPrice}</button>
            </div>
        `;
    } else if (isPaid || isRejected) {
        actionArea = `
            <div class="pd-notice">
                <div class="pd-notice-title">付款须知</div>
                <div class="pd-notice-item">1.代付订单创建后15分钟内未付款，订单会自动取消，可以重新下单。</div>
                <div class="pd-notice-item">2.当代付订单退款成功后，实付金额将原路退还代付人。</div>
            </div>
            <div class="pd-actions">
                <button class="pd-btn pd-btn-primary" data-pay-detail-close>完成</button>
            </div>
        `;
    } else {
        // 用户发的代付请求（自己不能付自己的）
        actionArea = `
            <div class="pd-notice">
                <div class="pd-notice-title">付款须知</div>
                <div class="pd-notice-item">1.代付订单创建后15分钟内未付款，订单会自动取消，可以重新下单。</div>
                <div class="pd-notice-item">2.当代付订单退款成功后，实付金额将原路退还代付人。</div>
            </div>
            <div class="pd-actions">
                <button class="pd-btn pd-btn-secondary" data-pay-detail-close>关闭</button>
            </div>
        `;
    }

    // 构建全屏弹窗
    const overlay = document.createElement('div');
    overlay.className = 'pay-detail-overlay';
    overlay.innerHTML = `
        <div class="pay-detail-page">
            <div class="pd-topbar">
                <button class="pd-back" data-pay-detail-close>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                </button>
                <div class="pd-title">代付详情</div>
                <div class="pd-topbar-right"></div>
            </div>

            <div class="pd-scroll">
                <div class="pd-user">
                    <img class="pd-avatar" src="${DOMPurify.sanitize(avatar)}" alt="">
                    <div class="pd-user-info">
                        <div class="pd-user-name">${DOMPurify.sanitize(realName)}</div>
                        <div class="pd-user-greet">${DOMPurify.sanitize(greetMsg)}</div>
                    </div>
                </div>

                ${statusCardHtml}

                ${actionArea}

                <div class="pd-section">
                    <div class="pd-section-title">${shopName}</div>
                    <div class="pd-items">${itemsHtml}</div>
                </div>
            </div>
        </div>
    `;

    // 事件绑定
    const close = () => overlay.remove();
    overlay.querySelectorAll('[data-pay-detail-close]').forEach(btn => btn.addEventListener('click', close));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    const payBtn = overlay.querySelector('[data-pay-detail-action="pay"]');
    if (payBtn) {
        payBtn.addEventListener('click', () => {
            // 代付支付前也需要输入支付密码
            const amountNum = parseFloat(totalPrice) || 0;
            if (amountNum > 0 && window.Wallet) {
                const canPayAny = typeof Wallet.canAffordAny === 'function' ? Wallet.canAffordAny(amountNum) : Wallet.canAfford(amountNum);
                if (!canPayAny) {
                    showToast(`钱包余额不足，还差 ¥${Math.max(0, amountNum - Wallet.balance()).toFixed(2)}`);
                    return;
                }
            }
            const doPay = async () => {
                if (amountNum > 0 && window.Wallet) {
                    const paid = Wallet.spend(amountNum, {
                        type: 'payment',
                        title: '代付',
                        subtitle: `${realName} · ${String(itemsStr || '').slice(0, 28)}`
                    });
                    if (!paid) { showToast('钱包余额不足'); return; }
                }
                close();
                if (typeof window.sendPayResponse === 'function') {
                    await window.sendPayResponse(msgId, 'pay');
                }
            };
            if (amountNum > 0 && typeof showPayPassword === 'function') {
                showPayPassword({
                    amount: totalPrice,
                    title: '代付确认',
                    fromLabel: 'FROM',
                    fromValue: '余额',
                    toLabel: 'TO',
                    toValue: realName + ' 的外卖订单',
                    item: itemsStr.slice(0, 20),
                    onSuccess: doPay
                });
            } else {
                doPay();
            }
        });
    }

    document.body.appendChild(overlay);
};

// 全局函数：处理代付响应
window.sendPayResponse = async function(msgId, action) {
    const chat = db.characters.find(c => c.id === currentChatId);
    if (!chat) return;

    const msg = chat.history.find(m => m.id === msgId);
    if (!msg) return;

    // 1. 更新原消息状态
    msg.payStatus = action === 'pay' ? 'paid' : 'rejected';
    
    // 2. 刷新界面（为了让原消息的小票立刻变成"已支付/已拒绝"状态）
    const wrapper = document.querySelector(`.message-wrapper[data-id="${msgId}"]`);
    if (wrapper) {
         renderMessages(false, false);
    }

    // 3. 构建指令消息文本
    const myName = chat.myName;
    const realName = chat.realName;
    let responseText = '';
    
    if (action === 'pay') {
        responseText = `[${myName}同意了${realName}的代付请求]`;
    } else {
        responseText = `[${myName}拒绝了${realName}的代付请求]`;
    }

    // 4. 【关键修改】直接手动添加消息，不走发送按钮逻辑
    // 这样就不会被包裹成 [用户消息：...] 了
    const newMsg = {
        id: 'msg-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
        role: 'user',
        content: responseText,
        timestamp: Date.now(),
        // isStatusUpdate: true 标记为状态更新类消息
    };

    chat.history.push(newMsg);
    
    // 5. 保存并刷新到底部
    if (typeof saveData === 'function') await saveData(); 
    renderMessages(false, true); 
};


/**
 * 新消息入场动画：从下方 14px 淡入并轻微放大
 * 仅在聊天页可见时执行；没有 GSAP 时静默跳过
 */
function animateMessageIn(el) {
    if (!el || !window.gsap) return;
    if (!el.offsetParent) return; // 页面不可见（后台生成消息）时不播
    gsap.fromTo(el,
        { autoAlpha: 0, y: 14, scale: 0.985 },
        {
            autoAlpha: 1,
            y: 0,
            scale: 1,
            duration: 0.34,
            ease: 'power2.out',
            clearProps: 'transform,opacity,visibility'
        }
    );
}

/* 追加新消息后把聊天页 DOM 收在「已加载页数 × 每页 50 条」以内：
   常驻聊天页也不会越聊越多气泡；被收掉的只是界面上最早的气泡，历史数据一条不动，
   顶部「加载更早的消息」仍能把它们重新画出来。 */
function pruneMessageWindowForAppend(chat) {
    if (!messageArea || !chat || !Array.isArray(chat.history)) return;
    const pageSize = (typeof MESSAGES_PER_PAGE !== 'undefined') ? MESSAGES_PER_PAGE : 50;
    const maxKeep = Math.max(pageSize, (Number(currentPage) || 1) * pageSize);
    const getBubbles = () => messageArea.querySelectorAll('.message-wrapper[data-id]');
    const oldHeight = messageArea.scrollHeight;
    const oldTop = messageArea.scrollTop;
    let removed = 0;
    let guard = 0;
    while (getBubbles().length > maxKeep && guard++ < 2000) {
        const first = getBubbles()[0];
        if (!first) break;
        let prev = first.previousElementSibling;
        while (prev && prev.classList.contains('time-divider')) {
            const p = prev.previousElementSibling;
            prev.remove();
            prev = p;
        }
        first.remove();
        removed++;
    }
    if (removed) {
        // 收掉的是列表最上面的旧气泡：把 scrollTop 扣掉同样的高度，正在看的位置不跳
        const removedHeight = Math.max(0, oldHeight - messageArea.scrollHeight);
        if (removedHeight > 0) {
            messageArea.style.scrollBehavior = 'auto';
            messageArea.scrollTop = Math.max(0, oldTop - removedHeight);
            messageArea.style.scrollBehavior = '';
        }
    }
    const needBtn = chat.history.length > maxKeep;
    let btn = document.getElementById('load-more-btn');
    if (needBtn && !btn) {
        btn = document.createElement('button');
        btn.id = 'load-more-btn';
        btn.className = 'load-more-btn';
        btn.textContent = '加载更早的消息';
        messageArea.prepend(btn);
    } else if (!needBtn && btn) {
        btn.remove();
    }
}

function addMessageBubble(message, targetChatId, targetChatType) {
    // 用户在会话里发消息 = 回复过：解除该会话的通知静音（离开聊天页后恢复弹通知）
    if (message && message.role === 'user' && window.__mutedNotifyChats && window.__mutedNotifyChats.has(targetChatId)) {
        window.__mutedNotifyChats.delete(targetChatId);
    }
    // 关键词特效：消息落进当前聊天时检测触发词并播放演出（内部自带可见性与开关判断）
    if (window.ChatFx && typeof window.ChatFx.onMessage === 'function') {
        try { window.ChatFx.onMessage(message, targetChatId, targetChatType); } catch (e) { console.warn('[ChatFx]', e); }
    }
    // 群聊自动生成语音：角色消息一落地就按群设置后台合成（不在看这个群也照常生成）
    if (targetChatType === 'group' && window.GroupAutoVoice && typeof window.GroupAutoVoice.onMessage === 'function') {
        try {
            const gvGroup = (db.groups || []).find(g => g.id === targetChatId);
            if (gvGroup) window.GroupAutoVoice.onMessage(gvGroup, message);
        } catch (e) { /* 忽略 */ }
    }
    // 用户是否真的正在看这个聊天：B 模式看聊天室屏幕是否激活；C（微信）模式看自己的聊天页。
    // 注意不能只比较 chat id——AI 回复生成期间用户切去别的页面时 currentChatId 不会重置。
    // C 模式用自己的聊天页，B 的 chat-room-screen 不是 active，所以不能拿 chatRoomVisible 判 C 模式。
    const roomEl = document.getElementById('chat-room-screen');
    const chatRoomVisible = !!(roomEl && roomEl.classList.contains('active'));
    const cView = (window.CMode && typeof window.CMode.isViewingChat === 'function')
        ? window.CMode.isViewingChat(targetChatId) : null;
    const sameChat = targetChatId === currentChatId && targetChatType === currentChatType;
    const viewingThisChat = (cView !== null)
        ? (cView === true && sameChat)
        : (sameChat && chatRoomVisible);
    // 自己发出的消息（role === 'user'）永远不算「收到新消息」：不涨未读红点、不弹角色通知栏。
    const isOwnMessage = !!(message && message.role === 'user');
    const replyBatchKey = (targetChatType || '') + ':' + targetChatId;
    // 正看着这个聊天时，第一条真正落地的角色回复气泡出现，才把当前这轮回复标成已读：
    // 之后用户再离开，剩余拆条延迟气泡不重复涨未读/弹通知；如果离开时一条回复都还没落地，
    // 这轮不会被标已读，回复在别处落地时照常累计未读红点并弹顶部通知栏。
    const visibleAssistantReply = !!(message && message.role === 'assistant' &&
        message.isThinking !== true && !/^\s*<think(?:ing)?[\s>]/i.test(String(message.content || '')));
    if (viewingThisChat && !isOwnMessage && visibleAssistantReply &&
        window.__mieActiveReplyBatches && window.__mieActiveReplyBatches.has(replyBatchKey)) {
        window.__mieReadReplyBatches = window.__mieReadReplyBatches || new Set();
        window.__mieReadReplyBatches.add(replyBatchKey);
    }
    if (!viewingThisChat) {
        if (isOwnMessage) return;
        const senderChat = (targetChatType === 'private')
            ? db.characters.find(c => c.id === targetChatId)
            : db.groups.find(g => g.id === targetChatId);
        
        if (senderChat) {
            let invisibleRegex;
            const momentsRegexSource = /\[(?:.*?)\s*(?:发布了一条(?:私密)?(?:带图)?动态|评论了.*?|回复.*?|更新了个性签名)[：:][\s\S]+?\]/.source;
            if (senderChat.showStatusUpdateMsg) {
                // 在末尾添加 |<thinking>[\s\S]*?<\/thinking>
                invisibleRegex = new RegExp([
                    /\[system:.*?\]/.source,
                    /\[system-display:.*?\]/.source,
                    /\[群管理员.*?修改了群公告\]/.source,
        /\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]/.source,
        /\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]/.source,
        /\[.*?的禁言已到期，禁言时长[^\]]+\]/.source,
                    /\[.*?已接收礼物\]/.source,
                    /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
                    /\[.*?同意了.*?的代付请求\]/.source,
                    /\[.*?拒绝了.*?的代付请求\]/.source,
                    /\[.*?拒绝了.*?的(?:视频|语音)通话\]/.source,
                    /<thinking>[\s\S]*?<\/thinking>/.source,
                    /^<thinking>[\s\S]*/.source,
                    /<think>[\s\S]*?<\/think>/.source,
                    /^<think>[\s\S]*/.source,
                    momentsRegexSource
                ].join('|'));
            } else {
                // 在末尾添加 |<thinking>[\s\S]*?<\/thinking>
                invisibleRegex = new RegExp([
                    /\[system:.*?\]/.source,
                    /\[system-display:.*?\]/.source,
                    /\[群管理员.*?修改了群公告\]/.source,
        /\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]/.source,
        /\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]/.source,
        /\[.*?的禁言已到期，禁言时长[^\]]+\]/.source,
                    /\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]/.source,
                    /\[.*?已接收礼物\]/.source,
                    /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
                    /\[.*?同意了.*?的代付请求\]/.source,
                    /\[.*?拒绝了.*?的代付请求\]/.source,
                    /\[.*?拒绝了.*?的(?:视频|语音)通话\]/.source,
                    /<thinking>[\s\S]*?<\/thinking>/.source,
                    /^<thinking>[\s\S]*/.source,
                    /<think>[\s\S]*?<\/think>/.source,
                    /^<think>[\s\S]*/.source,
                    momentsRegexSource
                ].join('|'));
            }
            // 状态栏卡片 / 思考过程这类「聊天里看不见」的消息：不算未读，也不弹顶栏通知。
            // （顶栏通知只放角色真正说出口的话，别把状态栏内容糊上去）
            const hiddenNotice = !!(message && (message.isStatusUpdate === true || message.isThinking === true));

            // 这轮回复已在用户看着聊天时落地过（第一条已读）：后续拆条气泡按已读处理，不涨未读、不弹顶栏通知
            const replyBatchRead = !!(window.__mieReadReplyBatches && window.__mieReadReplyBatches.has(replyBatchKey));
            if (!hiddenNotice && !invisibleRegex.test(message.content) && !replyBatchRead) {
                senderChat.unreadCount = (senderChat.unreadCount || 0) + 1;
                saveData();
                renderChatList();
                if (window.MieBadgeSync) window.MieBadgeSync.update(); // 桌面图标角标跟随未读数
            }
            
            let senderName, senderAvatar;
            if (targetChatType === 'private') {
                senderName = senderChat.remarkName;
                senderAvatar = senderChat.avatar;
            } else { 
                const sender = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(senderChat, message.senderId, message);
                if (sender) {
                    senderName = sender.groupNickname;
                    senderAvatar = sender.avatar;
                } else { 
                    senderName = senderChat.name;
                    senderAvatar = senderChat.avatar;
                }
            }

            let previewText = message.content;
            if (message && message.isCardDraw) previewText = '[抽卡]';

            if (previewText && typeof previewText === 'string') {
                previewText = previewText.replace(/\[(.+?)发来的(照片|视频)[：:]([\s\S]+?)\]/g, '[$1发来的照片/视频：$3]');
            }

            const textMatch = previewText.match(/\[.*?的消息[：:]([\s\S]+?)\]/);
            if (textMatch) {
                let innerText = textMatch[1];
                // 双语模式：通知预览只显示外语原文，剥掉末尾的「中文翻译」/（中文翻译）
                if (senderChat && senderChat.bilingualModeEnabled) {
                    const lastClose = innerText.lastIndexOf('」');
                    if (lastClose > -1) {
                        const lastOpen = innerText.lastIndexOf('「', lastClose);
                        if (lastOpen > -1 && innerText.substring(0, lastOpen).trim()) {
                            innerText = innerText.substring(0, lastOpen).trim();
                        }
                    } else {
                        const lastCloseParen = Math.max(innerText.lastIndexOf(')'), innerText.lastIndexOf('）'));
                        if (lastCloseParen > -1) {
                            const lastOpenParen = Math.max(
                                innerText.lastIndexOf('(', lastCloseParen),
                                innerText.lastIndexOf('（', lastCloseParen)
                            );
                            if (lastOpenParen > -1 && innerText.substring(0, lastOpenParen).trim()) {
                                innerText = innerText.substring(0, lastOpenParen).trim();
                            }
                        }
                    }
                }
                previewText = window.MieStardust ? window.MieStardust.redact(innerText, senderChat.stardustEnabled === false ? null : message.dust) : innerText;
            } else {
                if (message.isPovSnap) previewText = '对方发了一张图片';
                else if (/\[.*?的表情包[：:].*?\]/.test(previewText)) previewText = '[表情包]';
                else if (/\[.*?的语音[：:].*?\]/.test(previewText)) previewText = '[语音]';
                else if (/\[.*?发来的照片\/视频[：:].*?\]/.test(previewText)) previewText = '[照片/视频]';
                else if (/\[.*?的转账[：:].*?\]/.test(previewText) || /\[.*?向.*?转账[：:].*?\]/.test(previewText)) previewText = '[转账]';
                else if (/\[.*?送来的礼物[：:].*?\]/.test(previewText)) previewText = '[礼物]';
                else if (/\[.*?发来了一张图片[：:]\]/.test(previewText)) previewText = '[图片]';
                else if (/\[商城订单[：:].*?\]/.test(previewText)) previewText = '[商城订单]';
                else if (message.parts && message.parts.some(p => p.type === 'html')) previewText = '[互动]';
            }
            
            // ── 通知正文清洗：状态栏卡片 / 系统标记 / 思考过程都不能进顶栏通知 ──
            // 状态栏卡片是角色自己配的格式（JSON、竖线分隔、HTML 都有），消息正文里还留着原文，
            // 直接用就会把「心情：…｜地点：…」这类内容糊到通知栏上。
            let notifyText = String(previewText || '');
            if (senderChat && senderChat.statusPanel && senderChat.statusPanel.enabled &&
                typeof holdStatusBlocks === 'function') {
                try {
                    const held = holdStatusBlocks(senderChat, notifyText);
                    if (held.blocks.length) notifyText = held.text;
                } catch (e) { /* 正则写坏了就按原样继续，不能影响收消息 */ }
            }
            notifyText = notifyText
                .replace(/\[system:[^\]]*\]/g, ' ')
                .replace(/\[system-display:[^\]]*\]/g, ' ')
                .replace(/<thinking>[\s\S]*?<\/thinking>/gi, ' ')
                .replace(/<\/?think[^>]*>/gi, ' ')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();

            // 通知静音中的会话：只累计未读，不弹这个角色的顶栏通知
            // 时间感知间隔条（距离上次聊天…）：纯视觉展示，不弹顶栏通知
            // 状态栏 / 思考过程、剥完不剩字的：也不弹，顶栏只显示角色真正说的话
            if (!hiddenNotice && notifyText && !replyBatchRead &&
                !(window.__mutedNotifyChats && window.__mutedNotifyChats.has(targetChatId)) &&
                !/^\[system-display:距离上次聊天/.test(previewText || '')) {
                const noticePayload = {
                    avatar: senderAvatar,
                    name: senderName,
                    chatId: targetChatId,
                    chatType: targetChatType,
                    message: notifyText.substring(0, 50)
                };
                // 悬浮小手机功能开启且悬浮图标在屏幕上时：不弹顶部通知栏，改在悬浮图标右上角亮小感叹号
                let onFab = false;
                if (window.MiniPhone && typeof window.MiniPhone.notifyIncoming === 'function') {
                    try { onFab = window.MiniPhone.notifyIncoming(noticePayload) === true; } catch (e) { onFab = false; }
                }
                if (!onFab) showToast(noticePayload);
            }
        }
        return; 
    }

    if (currentChatType === 'private') {
        const character = db.characters.find(c => c.id === currentChatId);
        /* 状态标记统一走 utils 里的容错解析（名字/空格/冒号/括号写歪也能认，名字带正则符号也不炸） */
        const liveStatusUpdate = (character && typeof parseChatStatusUpdate === 'function')
            ? parseChatStatusUpdate(message.content, character) : '';
        const transferActionRegex = new RegExp(`\\[${character.realName}(接收|退回)${character.myName}的转账\\]`);
        const giftReceivedRegex = new RegExp(`\\[${character.realName}已接收礼物\\]`);
        
        // AI 回应用户的代付请求
        const payAgreedRegex = new RegExp(`\\[${character.realName}同意了${character.myName}的代付请求\\]`);
        const payRejectedRegex = new RegExp(`\\[${character.realName}拒绝了${character.myName}的代付请求\\]`);
        
        // 用户回应 AI 的代付请求 (通过按钮触发的指令)
        const userPayAgreedRegex = new RegExp(`\\[${character.myName}同意了${character.realName}的代付请求\\]`);
        const userPayRejectedRegex = new RegExp(`\\[${character.myName}拒绝了${character.realName}的代付请求\\]`);

        if (liveStatusUpdate) {
            character.status = liveStatusUpdate;
            chatRoomStatusText.textContent = liveStatusUpdate;
            if (!character.showStatusUpdateMsg) {
                return;
            }
        }
        if (message.content.match(giftReceivedRegex) && message.role === 'assistant') {
            const lastPendingGiftIndex = character.history.slice().reverse().findIndex(m => m.role === 'user' && /送来的礼物[：:]/.test(m.content) && m.giftStatus !== 'received');
            if (lastPendingGiftIndex !== -1) {
                const actualIndex = character.history.length - 1 - lastPendingGiftIndex;
                const giftMsg = character.history[actualIndex];
                giftMsg.giftStatus = 'received';
                const giftCardOnScreen = messageArea.querySelector(`.message-wrapper[data-id="${giftMsg.id}"] .gift-card`);
                if (giftCardOnScreen) {
                    giftCardOnScreen.classList.add('received');
                }
            }
            return;
        }
        
        // 处理 AI 同意/拒绝 用户的请求
        if (message.content.match(payAgreedRegex) && message.role === 'assistant') {
            const lastPendingPayIndex = character.history.slice().reverse().findIndex(m => m.role === 'user' && /发起了代付请求[：:]/.test(m.content) && m.payStatus !== 'paid' && m.payStatus !== 'rejected');
            if (lastPendingPayIndex !== -1) {
                const actualIndex = character.history.length - 1 - lastPendingPayIndex;
                const payMsg = character.history[actualIndex];
                payMsg.payStatus = 'paid';
                const receiptBubble = messageArea.querySelector(`.message-wrapper[data-id="${payMsg.id}"] .receipt-bubble`);
                if (receiptBubble) {
                    // 更新底部状态文字
                    const statusSpan = receiptBubble.querySelector('.pay-status-text');
                    if (statusSpan) statusSpan.textContent = '已支付';
                    
                    // 移除操作按钮（如果存在）
                    const actions = receiptBubble.querySelector('.receipt-actions');
                    if (actions) actions.remove();
                }
                const payBubble = messageArea.querySelector(`.message-wrapper[data-id="${payMsg.id}"] .pay-bubble`);
                if (payBubble) {
                    let st = payBubble.querySelector('.pay-bubble-status');
                    if (!st) {
                        const bottom = payBubble.querySelector('.pay-bubble-bottom');
                        if (bottom) { st = document.createElement('span'); bottom.appendChild(st); }
                    }
                    if (st) { st.className = 'pay-bubble-status paid'; st.textContent = '已支付'; }
                }
            }
            return;
        }
        if (message.content.match(payRejectedRegex) && message.role === 'assistant') {
            const lastPendingPayIndex = character.history.slice().reverse().findIndex(m => m.role === 'user' && /发起了代付请求[：:]/.test(m.content) && m.payStatus !== 'paid' && m.payStatus !== 'rejected');
            if (lastPendingPayIndex !== -1) {
                const actualIndex = character.history.length - 1 - lastPendingPayIndex;
                const payMsg = character.history[actualIndex];
                payMsg.payStatus = 'rejected';
                const receiptBubble = messageArea.querySelector(`.message-wrapper[data-id="${payMsg.id}"] .receipt-bubble`);
                if (receiptBubble) {
                    // 更新底部状态文字
                    const statusSpan = receiptBubble.querySelector('.pay-status-text');
                    if (statusSpan) statusSpan.textContent = '已拒绝';
                    
                    // 移除操作按钮（如果存在）
                    const actions = receiptBubble.querySelector('.receipt-actions');
                    if (actions) actions.remove();
                }
                const payBubble = messageArea.querySelector(`.message-wrapper[data-id="${payMsg.id}"] .pay-bubble`);
                if (payBubble) {
                    let st = payBubble.querySelector('.pay-bubble-status');
                    if (!st) {
                        const bottom = payBubble.querySelector('.pay-bubble-bottom');
                        if (bottom) { st = document.createElement('span'); bottom.appendChild(st); }
                    }
                    if (st) { st.className = 'pay-bubble-status rejected'; st.textContent = '已拒绝'; }
                }
            }
            return;
        }

        // 角色领取用户红包（隐藏指令）：[角色名领取了用户名 的红包] / [角色名领取了红包]
        const _hbEscRe = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const hbClaimActionRegex = new RegExp(`\\[${_hbEscRe(character.realName)}领取了?(?:${_hbEscRe(character.myName)}的)?红包(?:[：:]\\s*[\\d.]+\\s*元)?\\]`);
        if (message.role === 'assistant' && hbClaimActionRegex.test(String(message.content || '')) && window.Hongbao) {
            const amt = window.Hongbao.claimByAssistant(message, character);
            if (amt != null) {
                message.content = `[${character.realName}领取了${character.myName}的红包：${Number(amt).toFixed(2)}元]`;
                if (Array.isArray(message.parts)) message.parts = [{ type: 'text', text: message.content }];
                try {
                    const claimedPkt = [...character.history].reverse().find(m => m && m.type === 'red-packet' && m.hbDirection === 'sent' && m.hbClaimed);
                    if (claimedPkt && messageArea) {
                        const w = messageArea.querySelector(`.message-wrapper[data-id="${claimedPkt.id}"]`);
                        const oldPkt = w && w.querySelector('.hb-pkt');
                        if (oldPkt) oldPkt.replaceWith(window.Hongbao.buildPrivateCard(claimedPkt, character, { isSent: true }));
                    }
                } catch (e) { console.warn('[红包] 刷新卡片失败', e); }
                try { const _p = saveData(); if (_p && _p.catch) _p.catch(() => {}); } catch (e) {}
            }
            return;
        }

        // 处理 用户 同意/拒绝 AI 的请求 (虽然按钮点击已经更新了状态，但这里处理指令消息本身的显示逻辑)
        if (message.content.match(userPayAgreedRegex) || message.content.match(userPayRejectedRegex)) {
            // 这条指令消息本身不需要特殊处理，它只是作为聊天记录存在
            // 状态更新已经在 sendPayResponse 中完成了
            // 但如果用户手动输入这条指令，我们也应该尝试更新状态
            if (message.role === 'user') {
                 const isAgreed = !!message.content.match(userPayAgreedRegex);
                 const lastPendingPayIndex = character.history.slice().reverse().findIndex(m => m.role === 'assistant' && /发起了代付请求[：:]/.test(m.content) && !m.payStatus);
                 
                 if (lastPendingPayIndex !== -1) {
                    const actualIndex = character.history.length - 1 - lastPendingPayIndex;
                    const payMsg = character.history[actualIndex];
                    // 只有当状态未设置时才更新，避免覆盖
                    if (!payMsg.payStatus) {
                        payMsg.payStatus = isAgreed ? 'paid' : 'rejected';
                        // 刷新界面
                        renderMessages(false, false);
                    }
                 }
            }
            return;
        }

        if (message.content.match(transferActionRegex) && message.role === 'assistant') {
            const action = message.content.match(transferActionRegex)[1];
            const statusToSet = action === '接收' ? 'received' : 'returned';
            const lastPendingTransferIndex = character.history.slice().reverse().findIndex(m => m.role === 'user' && /给你转账[：:]/.test(m.content) && m.transferStatus === 'pending');
            if (lastPendingTransferIndex !== -1) {
                const actualIndex = character.history.length - 1 - lastPendingTransferIndex;
                const transferMsg = character.history[actualIndex];
                transferMsg.transferStatus = statusToSet;

                if (statusToSet === 'returned' && !message.__walletRefunded && window.Wallet) {
                    message.__walletRefunded = true;
                    const amountMatch = String(transferMsg.content || '').match(/[：:]\s*([\d.]+)\s*元/);
                    const amount = amountMatch ? parseFloat(amountMatch[1]) : 0;
                    if (amount > 0) {
                        Wallet.income(amount, {
                            type: 'refund',
                            title: `${character.realName}退回了转账`,
                            subtitle: '转账已原路退回'
                        });
                    }
                }
                const transferCardOnScreen = messageArea.querySelector(`.message-wrapper[data-id="${transferMsg.id}"] .transfer-card`);
                if (transferCardOnScreen) {
                    transferCardOnScreen.classList.remove('received', 'returned');
                    transferCardOnScreen.classList.add(statusToSet);
                    const statusElem = transferCardOnScreen.querySelector('.transfer-status');
                    if (statusElem) statusElem.textContent = statusToSet === 'received' ? '已收款' : '已退回';
                }
            }
        } else {
            let isContinuous = false;
            let invisibleRegex;
            const momentsRegexSource = /\[(?:.*?)\s*(?:发布了一条(?:私密)?(?:带图)?动态|评论了.*?|回复.*?|更新了个性签名)[：:][\s\S]+?\]/.source;
            if (character.showStatusUpdateMsg) {
                // 修改：正则末尾增加了 |<thinking>[\s\S]*?<\/thinking>
                invisibleRegex = new RegExp([
                    /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
                    /\[.*?已接收礼物\]/.source,
                    /\[.*?同意了.*?的代付请求\]/.source,
                    /\[.*?拒绝了.*?的代付请求\]/.source,
                    /\[system:.*?\]/.source,
                    /\[.*?邀请.*?加入了群聊\]/.source,
                    /\[.*?邀请了.*?进入了群聊\]/.source,
                    /\[.*?已将.*?移出了群聊\]/.source,
                    /\[.*?修改群名为：.*?\]/.source,
        /\[.*?将.*?设为群管理员\]/.source,
        /\[.*?取消了.*?的群管理员身份\]/.source,
        /\[群主给.*?设置了群头衔[：:].*?\]/.source,
        /\[群主撤下了.*?的群头衔\]/.source,
        /\[群管理员.*?修改了群公告\]/.source,
        /\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]/.source,
        /\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]/.source,
        /\[.*?的禁言已到期，禁言时长[^\]]+\]/.source,
                    /\[system-display:.*?\]/.source,
                    /\[.*?拒绝了.*?的(?:视频|语音)通话\]/.source,
                    /<thinking>[\s\S]*?<\/thinking>/.source,
                    /^<thinking>[\s\S]*/.source,
                    /<think>[\s\S]*?<\/think>/.source,
                    /^<think>[\s\S]*/.source,
                    momentsRegexSource
                ].join('|'));
            } else {
                // 修改：正则末尾增加了 |<thinking>[\s\S]*?<\/thinking>
                invisibleRegex = new RegExp([
                    /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
                    /\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]/.source,
                    /\[.*?已接收礼物\]/.source,
                    /\[.*?同意了.*?的代付请求\]/.source,
                    /\[.*?拒绝了.*?的代付请求\]/.source,
                    /\[system:.*?\]/.source,
                    /\[.*?邀请.*?加入了群聊\]/.source,
                    /\[.*?邀请了.*?进入了群聊\]/.source,
                    /\[.*?已将.*?移出了群聊\]/.source,
                    /\[.*?修改群名为：.*?\]/.source,
        /\[.*?将.*?设为群管理员\]/.source,
        /\[.*?取消了.*?的群管理员身份\]/.source,
        /\[群主给.*?设置了群头衔[：:].*?\]/.source,
        /\[群主撤下了.*?的群头衔\]/.source,
        /\[群管理员.*?修改了群公告\]/.source,
        /\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]/.source,
        /\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]/.source,
        /\[.*?的禁言已到期，禁言时长[^\]]+\]/.source,
                    /\[system-display:.*?\]/.source,
                    /\[.*?拒绝了.*?的(?:视频|语音)通话\]/.source,
                    /<thinking>[\s\S]*?<\/thinking>/.source,
                    /^<thinking>[\s\S]*/.source,
                    /<think>[\s\S]*?<\/think>/.source,
                    /^<think>[\s\S]*/.source,
                    momentsRegexSource
                ].join('|'));
            }
            const isSystemMsg = /\[system:.*?\]|\[system-display:.*?\]|\[群主给.*?设置了群头衔[：:].*?\]|\[群主撤下了.*?的群头衔\]/.test(message.content);

            if (!isSystemMsg && character.history.length > 1) {
                let prevMsg = null;
                for (let i = character.history.length - 2; i >= 0; i--) {
                    const candidate = character.history[i];
                    if (!invisibleRegex.test(candidate.content)) {
                        prevMsg = candidate;
                        break;
                    }
                }

                if (prevMsg) {
                    const currentSender = avatarSenderKey(message);
                    const prevSender = avatarSenderKey(prevMsg);
                    const timeGap = message.timestamp - prevMsg.timestamp;
                    const isTimeClose = timeGap < 10 * 60 * 1000;

                    if (currentSender === prevSender && isTimeClose) {
                        isContinuous = true;
                    }
                }
            }

            const bubbleElement = createMessageBubbleElement(message, isContinuous, character);
            applyLazyImageAttrs(bubbleElement);
            if (bubbleElement) {
                // Check for timestamp display
                const history = character.history;
                let shouldShowTimestamp = false;
                if (history.length >= 2) {
                    const prevMsg = history[history.length - 2];
                    const timeDiff = message.timestamp - prevMsg.timestamp;
                    const isSameDay = new Date(message.timestamp).toDateString() === new Date(prevMsg.timestamp).toDateString();
                    if (timeDiff > 10 * 60 * 1000 || !isSameDay) {
                        shouldShowTimestamp = true;
                    }
                } else if (history.length === 1) {
                    shouldShowTimestamp = true;
                }

                const sharedArrival = !!(window.BubbleArrival && BubbleArrival.isEnabled(character));
                const unseenOn = !!(window.UnseenBelow && UnseenBelow.isEnabled(character));
                const stayInHistory = unseenOn && !UnseenBelow.isPinned(messageArea);
                const beforeArrival = sharedArrival ? BubbleArrival.capture(messageArea) : null;
                const arriving = [];

                if (shouldShowTimestamp) {
                    const timeDivider = document.createElement('div');
                    timeDivider.className = 'message-wrapper system-notification time-divider';
                    const timeText = formatTimeDivider(message.timestamp);
                    timeDivider.innerHTML = `<div class="system-notification-bubble" style="background-color: transparent; color: #999; font-size: calc(12px * var(--app-font-scale, 1)); padding: 2px 8px;">${timeText}</div>`;
                    messageArea.appendChild(timeDivider);
                    arriving.push(timeDivider);
                }

                messageArea.appendChild(bubbleElement);
                arriving.push(bubbleElement);
                if (sharedArrival && !stayInHistory) {
                    BubbleArrival.pinToBottom(messageArea);
                    BubbleArrival.run(messageArea, beforeArrival, arriving, el => BubbleArrival.sideOf(el));
                    pruneMessageWindowForAppend(character);
                } else if (stayInHistory) {
                    UnseenBelow.onMessageAppended(bubbleElement);
                } else {
                    animateMessageIn(bubbleElement);
                    pruneMessageWindowForAppend(character);
                    messageArea.scrollTop = messageArea.scrollHeight;
                }
            }
        }
    } else { 
        const group = db.groups.find(g => g.id === currentChatId);
        let isContinuous = false;
        let invisibleRegex;
        const momentsRegexSource = /\[(?:.*?)\s*(?:发布了一条(?:私密)?(?:带图)?动态|评论了.*?|回复.*?|更新了个性签名)[：:][\s\S]+?\]/.source;
        if (group.showStatusUpdateMsg) {
            // 修改：正则末尾增加了 |<thinking>[\s\S]*?<\/thinking>
            invisibleRegex = new RegExp([
                /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
                /\[.*?已接收礼物\]/.source,
                /\[system:.*?\]/.source,
                /\[.*?邀请.*?加入了群聊\]/.source,
                    /\[.*?邀请了.*?进入了群聊\]/.source,
                    /\[.*?已将.*?移出了群聊\]/.source,
                /\[.*?修改群名为：.*?\]/.source,
        /\[.*?将.*?设为群管理员\]/.source,
        /\[.*?取消了.*?的群管理员身份\]/.source,
        /\[群主给.*?设置了群头衔[：:].*?\]/.source,
        /\[群主撤下了.*?的群头衔\]/.source,
        /\[群管理员.*?修改了群公告\]/.source,
        /\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]/.source,
        /\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]/.source,
        /\[.*?的禁言已到期，禁言时长[^\]]+\]/.source,
                /\[system-display:.*?\]/.source,
                /\[.*?拒绝了.*?的(?:视频|语音)通话\]/.source,
                /<thinking>[\s\S]*?<\/thinking>/.source,
                /^<thinking>[\s\S]*/.source,
                /<think>[\s\S]*?<\/think>/.source,
                /^<think>[\s\S]*/.source,
                momentsRegexSource
            ].join('|'));
        } else {
            // 修改：正则末尾增加了 |<thinking>[\s\S]*?<\/thinking>
            invisibleRegex = new RegExp([
                /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]/.source,
                /\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]/.source,
                /\[.*?已接收礼物\]/.source,
                /\[system:.*?\]/.source,
                /\[.*?邀请.*?加入了群聊\]/.source,
                    /\[.*?邀请了.*?进入了群聊\]/.source,
                    /\[.*?已将.*?移出了群聊\]/.source,
                /\[.*?修改群名为：.*?\]/.source,
        /\[.*?将.*?设为群管理员\]/.source,
        /\[.*?取消了.*?的群管理员身份\]/.source,
        /\[群主给.*?设置了群头衔[：:].*?\]/.source,
        /\[群主撤下了.*?的群头衔\]/.source,
        /\[群管理员.*?修改了群公告\]/.source,
        /\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]/.source,
        /\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]/.source,
        /\[.*?的禁言已到期，禁言时长[^\]]+\]/.source,
                /\[system-display:.*?\]/.source,
                /\[.*?拒绝了.*?的(?:视频|语音)通话\]/.source,
                /<thinking>[\s\S]*?<\/thinking>/.source,
                /^<thinking>[\s\S]*/.source,
                /<think>[\s\S]*?<\/think>/.source,
                /^<think>[\s\S]*/.source,
                momentsRegexSource
            ].join('|'));
        }
        const isSystemMsg = /\[system:.*?\]|\[system-display:.*?\]|\[群主给.*?设置了群头衔[：:].*?\]|\[群主撤下了.*?的群头衔\]/.test(message.content);

        if (!isSystemMsg && group.history.length > 1) {
            let prevMsg = null;
            for (let i = group.history.length - 2; i >= 0; i--) {
                const candidate = group.history[i];
                if (!invisibleRegex.test(candidate.content)) {
                    prevMsg = candidate;
                    break;
                }
            }

            if (prevMsg) {
                const currentSender = avatarSenderKey(message);
                const prevSender = avatarSenderKey(prevMsg);
                const timeGap = message.timestamp - prevMsg.timestamp;
                const isTimeClose = timeGap < 10 * 60 * 1000;

                if (currentSender === prevSender && isTimeClose) {
                    isContinuous = true;
                }
            }
        }

        const bubbleElement = createMessageBubbleElement(message, isContinuous, group);
        applyLazyImageAttrs(bubbleElement);
        if (bubbleElement) {
            // Check for timestamp display
            const history = group.history;
            let shouldShowTimestamp = false;
            if (history.length >= 2) {
                const prevMsg = history[history.length - 2];
                const timeDiff = message.timestamp - prevMsg.timestamp;
                const isSameDay = new Date(message.timestamp).toDateString() === new Date(prevMsg.timestamp).toDateString();
                if (timeDiff > 10 * 60 * 1000 || !isSameDay) {
                    shouldShowTimestamp = true;
                }
            } else if (history.length === 1) {
                shouldShowTimestamp = true;
            }

            const sharedArrival = !!(window.BubbleArrival && BubbleArrival.isEnabled(group));
            const unseenOn = !!(window.UnseenBelow && UnseenBelow.isEnabled(group));
            const stayInHistory = unseenOn && !UnseenBelow.isPinned(messageArea);
            const beforeArrival = sharedArrival ? BubbleArrival.capture(messageArea) : null;
            const arriving = [];

            if (shouldShowTimestamp) {
                const timeDivider = document.createElement('div');
                timeDivider.className = 'message-wrapper system-notification time-divider';
                const timeText = formatTimeDivider(message.timestamp);
                timeDivider.innerHTML = `<div class="system-notification-bubble" style="background-color: transparent; color: #999; font-size: calc(12px * var(--app-font-scale, 1)); padding: 2px 8px;">${timeText}</div>`;
                messageArea.appendChild(timeDivider);
                arriving.push(timeDivider);
            }

            messageArea.appendChild(bubbleElement);
            arriving.push(bubbleElement);
            if (sharedArrival && !stayInHistory) {
                BubbleArrival.pinToBottom(messageArea);
                BubbleArrival.run(messageArea, beforeArrival, arriving, el => BubbleArrival.sideOf(el));
                pruneMessageWindowForAppend(group);
            } else if (stayInHistory) {
                UnseenBelow.onMessageAppended(bubbleElement);
            } else {
                animateMessageIn(bubbleElement);
                pruneMessageWindowForAppend(group);
                messageArea.scrollTop = messageArea.scrollHeight;
            }
        }
    }
    if (window.MieGlassLazy) { window.MieGlassLazy.scan(messageArea); window.MieGlassLazy.refresh(); }
}
