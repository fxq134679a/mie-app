// --- AI 交互模块 ---

/**
 * 把 Gateway 时间线（enhanced_messages.json）整理成一段 system prompt 追加文本，
 * 让 AI 在每次回复前"回忆起"之前的对话 / AI 主动关心过的话，产生连续感。
 * 只取最近 N 条、过滤掉纯粹的自动唤醒内部事件（那些括号包裹、非 AI 生成的）。
 */
function buildHeartbeatTimelineSection(tlMsgs) {
    if (!Array.isArray(tlMsgs) || tlMsgs.length === 0) return '';

    const clean = tlMsgs
        .filter(m => m && m.role && m.content)
        .filter(m => !(m.content.startsWith('（') && m.content.includes('自动唤醒'))) // 过滤 Gateway 内部标记
        .slice(-12); // 只取最近 12 条，控制 token

    if (clean.length === 0) return '';

    const lines = clean.map(m => {
        const roleLabel = m.role === 'user' ? '用户' :
            (m.content.includes('主动唤醒') ? '💗 AI 主动消息' : 'AI');
        return `  - [${roleLabel}] ${String(m.content).trim()}`;
    });

    return `\n\n【Dylan Heartbeat 时间线补充（必须参考，让 AI 有连续感）】\n下面是我们最近的一些互动和 AI 主动发来的消息，你在本次回复中要把这些当作真实发生过的对话来参考：\n${lines.join('\n')}\n（时间线结束）`;
}

// 把“引用回复”在发给 AI 的历史里写清楚：我在回复谁、引用了哪条原文。
// 群聊必须带上被引用发送者的名字，避免 AI 把旧消息里的 @某人 当成当前回复对象。
function formatQuotedHistoryEntry(chat, chatType, msg, normalText, prefix) {
    if (!chat || !msg || !msg.quote || !msg.quote.content) return null;
    const rawText = String(normalText == null ? '' : normalText).trim();
    if (/^\[.*?引用[“"][\s\S]*["”]并回复：/.test(rawText)) return (prefix || '') + rawText;

    const isGroup = chatType === 'group';
    const myName = isGroup ? ((chat.me && chat.me.nickname) || '我') : (chat.myName || '我');
    const quote = msg.quote;
    const quotedSender = (typeof resolveQuoteSenderName === 'function')
        ? resolveQuoteSenderName(chat, chatType, quote)
        : (quote.senderName || (quote.senderId === 'user_me' ? myName : (chat.remarkName || chat.realName || 'TA')));

    const unwrap = (s) => {
        const str = String(s || '').trim();
        const m = str.match(/^\[.*?的消息：([\s\S]*)\]$/);
        return m ? m[1] : str;
    };
    const replyText = unwrap(rawText);
    const quotedContent = String(quote.content || '').trim();
    const pfx = prefix || '';

    if (isGroup) {
        const quotedTarget = (quotedSender === myName) ? '我的' : `${quotedSender}的`;
        if (msg.role === 'user') {
            return `${pfx}[${myName}引用${quotedTarget}消息“${quotedContent}”并回复：${replyText}]`;
        }
        let speakerName = '';
        const sender = (chat.members || []).find(m => m.id === msg.senderId);
        if (sender) speakerName = sender.groupNickname || sender.realName || '';
        if (!speakerName) {
            const sm = rawText.match(/^\[(.+?)(?:的消息|引用[“"])/);
            speakerName = sm ? sm[1] : '某位群成员';
        }
        return `${pfx}[${speakerName}引用${quotedTarget}消息“${quotedContent}”并回复：${replyText}]`;
    }

    // 私聊沿用原有引用格式，不改动既有私聊提示词约定
    if (msg.role === 'user') {
        return `${pfx}[${myName}引用“${quotedContent}”并回复：${replyText}]`;
    }
    return `${pfx}[${chat.remarkName || chat.realName || 'TA'}引用“${quotedContent}”并回复：${replyText}]`;
}

// 群聊引用回复行解析：[{成员真名}引用“{原文}”并回复：{回复内容}]
// 兼容模型仿照历史写出“引用某某的消息”“引用我的消息”等等价写法；找不到返回 null。
function parseGroupQuoteItem(content) {
    const raw = String(content == null ? '' : content).trim();
    const m = raw.match(/^\[([^\[\]\r\n]+?)引用[^“"「『\[\]\r\n]{0,40}?[：:]?\s*[“"「『]([\s\S]+?)["”」』]并回复\s*[：:]\s*([\s\S]+?)\]$/);
    if (!m) return null;
    const senderName = m[1].trim();
    const quotedText = m[2].trim();
    const replyText = m[3].trim();
    if (!senderName || !quotedText || !replyText) return null;
    return { senderName, quotedText, replyText };
}

// 去掉消息外壳：[某某的消息：正文] / [某某的语音：...] → 正文；没有外壳原样返回
function stripGroupMessageWrapperForQuote(text) {
    const raw = String(text == null ? '' : text).trim();
    const m = raw.match(/^\[[^\[\]]*?(?:的消息|的语音|发送的表情包|发来的照片\/视频)[：:]\s*([\s\S]+)\]$/);
    return m ? m[1].trim() : raw;
}

// 按名字找群成员：真名/群昵称/原名/原角色备注名都试一遍，避免引用行里的名字写法略有差异就整条丢掉
function findGroupMemberForQuote(group, name) {
    const raw = String(name == null ? '' : name).trim();
    if (!group || !Array.isArray(group.members) || !raw) return null;
    let m = group.members.find(x => x && (x.realName === raw || x.groupNickname === raw || x.name === raw || x.originalName === raw));
    if (m) return m;
    if (typeof db !== 'undefined' && db && Array.isArray(db.characters)) {
        for (let i = 0; i < group.members.length; i++) {
            const mem = group.members[i];
            if (!mem || !mem.originalCharId) continue;
            const ch = db.characters.find(c => c && c.id === mem.originalCharId);
            if (ch && (ch.realName === raw || ch.name === raw || ch.remarkName === raw)) return mem;
        }
    }
    return null;
}
if (typeof window !== 'undefined') {
    window.parseGroupQuoteItem = parseGroupQuoteItem;
    window.stripGroupMessageWrapperForQuote = stripGroupMessageWrapperForQuote;
}

// --- 星尘雾：【雾】…【/雾】 ---
// 用全角括号而不是 [ ]，避免被 getMixedContent 的方括号切分逻辑提前截断
const STARDUST_OPEN = '【雾】';
const STARDUST_CLOSE = '【/雾】';

function stardustStripMarkers(text) {
    return text.split(STARDUST_OPEN).join('').split(STARDUST_CLOSE).join('');
}

// 输入已 trim 的显示正文，返回去掉标记后的正文 + 相对正文的藏字区间
function stardustParseBody(body) {
    if (body.indexOf(STARDUST_OPEN) === -1 && body.indexOf(STARDUST_CLOSE) === -1) return { text: body, dust: null };
    const opens = body.split(STARDUST_OPEN).length - 1;
    const closes = body.split(STARDUST_CLOSE).length - 1;
    if (opens === 0 || opens !== closes) return { text: stardustStripMarkers(body), dust: null };

    let out = '', ranges = [], cursor = 0, guard = 0;
    while (cursor < body.length && guard++ < 20) {
        const s = body.indexOf(STARDUST_OPEN, cursor);
        if (s === -1) { out += body.slice(cursor); break; }
        const e = body.indexOf(STARDUST_CLOSE, s + STARDUST_OPEN.length);
        if (e === -1) { out += body.slice(cursor, s) + stardustStripMarkers(body.slice(s + STARDUST_OPEN.length)); break; }
        const hidden = stardustStripMarkers(body.slice(s + STARDUST_OPEN.length, e));
        out += body.slice(cursor, s);
        if (hidden.trim().length >= 2) {
            const start = out.length;
            out += hidden;
            ranges.push([start, start + hidden.length]);
        } else {
            out += hidden;
        }
        cursor = e + STARDUST_CLOSE.length;
    }

    const text = stardustStripMarkers(out);
    if (!ranges.length) return { text, dust: null };
    // 防滥用：最多 3 段、整句至少 6 字、至少露出 3 个字、藏起来的字不超过七成
    const hiddenLen = ranges.reduce((sum, r) => sum + (r[1] - r[0]), 0);
    if (ranges.length > 3 || text.length < 6 || text.length - hiddenLen < 3 || hiddenLen > text.length * 0.7) {
        return { text, dust: null };
    }
    return { text, dust: ranges };
}

// 把一条消息内容里的标记拆出来，写成 message.dust 结构
function stardustExtractFromItem(item, allowDust = true) {
    if (!item || item.type !== 'text' || typeof item.content !== 'string') return;
    const c = item.content;
    if (c.indexOf(STARDUST_OPEN) === -1 && c.indexOf(STARDUST_CLOSE) === -1) return;

    const msgMatch = c.match(/\[(?:.+?)的消息[：:]([\s\S]+?)\]/);
    if (!msgMatch) { item.content = stardustStripMarkers(c); return; }

    const rawBody = msgMatch[1];
    const bodyStart = msgMatch.index + msgMatch[0].length - 1 - rawBody.length;
    // 和气泡渲染保持一致：先 trim、去掉发送时间，再算区间
    const display = rawBody.trim().replace(/\[发送时间:.*?\]/g, '').trim();
    const { text, dust } = stardustParseBody(display);
    item.content = c.slice(0, bodyStart) + text + c.slice(bodyStart + rawBody.length);
    if (dust && allowDust) item.dust = dust;
}

// AI 交互逻辑
/* 小号来加人只在和角色实际聊天、收到回复之后，针对当前角色单独判定 */
function notifyAltChatActivity(chat, chatType) {
    if (chatType !== 'private' || !chat || chat.altOf) return;
    if (!window.MieAlts || typeof window.MieAlts.maybeAutoSpawn !== 'function') return;
    setTimeout(function () {
        try { window.MieAlts.maybeAutoSpawn(chat.id); } catch (e) { }
    }, 800);
}

let activeReplyAbortController = null;
let pendingAbortReply = false;
/* Claude 模式底栏停止方块调用：中止当前前台角色的回复请求（fetch / 流式读取会一起取消）
   controller 还没建好（刚点星芒、前置加载中）时先记下 pending，建好后立刻 abort */
function abortAiReply() {
    if (activeReplyAbortController && !activeReplyAbortController.signal.aborted) {
        pendingAbortReply = false;
        try {
            activeReplyAbortController.abort();
            return true;
        } catch (e) { /* ignore */ }
    }
    pendingAbortReply = true;
    return true;
}

async function getAiReply(chatId, chatType, isBackground = false) {
    const _replyStartedAt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (!isBackground) pendingAbortReply = false;
    if (isGenerating && !isBackground) return; 
    // 世界书和表情包改为按需加载：生成回复前确保已读入（后台自动回复也会走这里）
    if (typeof window.mieEnsureTablesLoaded === 'function') {
        try { await window.mieEnsureTablesLoaded(['worldBooks', 'myStickers']); } catch (e) { }
    } 
    
    const chat = (chatType === 'private') ? db.characters.find(c => c.id === chatId) : db.groups.find(g => g.id === chatId);
    if (!chat) return;

    /* 群禁言（仅 PHONE 模式）：触发回复前先结算到期禁言；若全员被禁言则无人能发言 */
    if (chatType === 'group' && typeof window.sweepExpiredGroupMutes === 'function') {
        try { window.sweepExpiredGroupMutes(chat); } catch (e) { /* ignore */ }
    }
    if (chatType === 'group' && typeof window.isPhoneGroupAdminUi === 'function' && window.isPhoneGroupAdminUi()
        && typeof window.getGroupMutedMembers === 'function') {
        const _members = Array.isArray(chat.members) ? chat.members : [];
        const _mutedList = window.getGroupMutedMembers(chat);
        const _mutedIds = new Set(_mutedList.map(m => m && m.memberId).filter(Boolean));
        if (_members.length > 0 && _members.every(m => m && _mutedIds.has(m.id))) {
            if (!isBackground && typeof showToast === 'function') showToast('当前没有可发言的成员');
            return;
        }
    }

    /* 删除好友（只删关系）：保留聊天窗口只读，双方都不再产生新的 API 回复 */
    if (chatType === 'private' && chat.friendRemoved) return;

    /* 恢复好友关系那一次触发：把事件提示取出来消费掉，拼进本轮系统提示词 */
    let friendRelationPrompt = '';
    if (chatType === 'private' && chat.friendRelationPrompt) {
        friendRelationPrompt = String(chat.friendRelationPrompt);
        chat.friendRelationPrompt = '';
    }

    /* 已被我拉黑：TA 仍然会说，但这些话一句都到不了我这边
       —— 不 return，照常生成，生成完统一标成「被拒收」（见函数末尾的收尾段） */
    if (chatType === 'private' && chat.blockedByMe && !chat.blockedAt) chat.blockedAt = Date.now();

    /* TA 拉黑了我：按 AI 键不是求回复，是把话送到 TA 面前，让 TA 决定放不放人 */
    if (chatType === 'private' && chat.blockedByChar) {
        const since = Number(chat.blockedByCharAt) || 0;
        const saidAfter = (chat.history || []).some(m => m.role === 'user' && (Number(m.timestamp) || 0) > since);
        if (!saidAfter) {
            if (!isBackground && typeof showToast === 'function') showToast('先发几句话再让 TA 看吧');
            return;
        }

        /* 两次求原谅之间要隔一会儿，免得连点 */
        const PLEAD_CD = 30 * 60 * 1000;
        const lastPlead = Number(chat.blockedPleadAt) || 0;
        if (lastPlead && Date.now() - lastPlead < PLEAD_CD) {
            const waitMin = Math.max(1, Math.ceil((PLEAD_CD - (Date.now() - lastPlead)) / 60000));
            if (!isBackground && typeof showToast === 'function') showToast(`TA 现在不想碰手机，约 ${waitMin} 分钟后再试试`);
            return;
        }

        let verdict = null;
        if (window.MieBlockOutreach && typeof window.MieBlockOutreach.plead === 'function') {
            try { verdict = await window.MieBlockOutreach.plead(chat); } catch (e) { verdict = null; }
        }
        chat.blockedPleadAt = Date.now();

        if (verdict) {
            if (!verdict.forgive) {
                if (typeof saveData === 'function') { try { await saveData(); } catch (e) { } }
                if (!isBackground && typeof showToast === 'function') {
                    const line = verdict.line ? `「${verdict.line}」\n` : '';
                    showToast(line + 'TA 看完了……还是没有解除拉黑');
                }
                return;
            }
            if (!isBackground && typeof showToast === 'function') showToast('TA 把你从黑名单里放出来了');
        } else {
            /* 没配 API 或判定失败：退回原来的时间规则（满 90 分钟又说过话就心软） */
            const soft = (Date.now() - since) >= 90 * 60 * 1000;
            if (!soft) {
                if (!isBackground && typeof showToast === 'function') {
                    showToast((Date.now() - since) < 30 * 60 * 1000 ? 'TA 还在气头上' : 'TA 有点松动了，再多说两句');
                }
                return;
            }
        }

        chat.blockedByChar = false;
        delete chat.blockedByCharAt;
        chat.blockedByCharReason = '';
        chat.blockedByCharPleadAt = 0;
        chat.blockedByCharJustFreed = true;
        if (typeof saveData === 'function') { try { await saveData(); } catch (e) { } }
        if (typeof renderChatList === 'function') renderChatList();
        if (typeof renderCharBlockBanner === 'function') renderCharBlockBanner(chat);
    }

    // 时间感知：触发回复时（本轮没有新用户消息，如「获取回复」按钮、A/C 模式催回复、
    // 主动发消息后台唤醒），若距上一条消息已超过 30 分钟，先插入间隔显示条，
    // 并把间隔文本带回去给 system prompt 注入提示，让角色对这段时间做出反应。
    let triggerTimesenseGap = null;
    let triggerTimesenseInfo = null;
    if (typeof maybeInsertTimesenseGap === 'function') {
        try {
            const _tsInfo = maybeInsertTimesenseGap(chat, chatId, chatType);
            if (_tsInfo) {
                if (typeof _tsInfo === 'string') {
                    triggerTimesenseGap = _tsInfo;
                    triggerTimesenseInfo = { gapText: _tsInfo, lastMsgRole: '' };
                } else {
                    triggerTimesenseInfo = _tsInfo;
                    triggerTimesenseGap = _tsInfo.gapText || '';
                }
            }
        } catch (e) { console.warn('[TimeSense] 触发回复间隔条插入失败', e); }
    }
    const triggerStaleUserMsg = !!(triggerTimesenseGap && triggerTimesenseInfo && triggerTimesenseInfo.lastMsgRole === 'user');

    if (!isBackground) {
        const sendSound = (chat.charSoundEnabled && chat.charSendSound) ? chat.charSendSound : db.globalSendSound;
        const receiveSound = (chat.charSoundEnabled && chat.charReceiveSound) ? chat.charReceiveSound : db.globalReceiveSound;
        if (sendSound) {
            playSound(sendSound);
        } else {
            AudioManager.unlock(receiveSound);
        }
    }

    let apiConfig = db.apiSettings;
    let _usingExclusiveApi = false;
    let _exclusivePresetName = '';
    
    // 检查是否启用了专属模型
    if (chat.exclusiveApiEnabled && chat.exclusiveApiPreset) {
        const presets = db.apiPresets || [];
        const preset = presets.find(p => p.name === chat.exclusiveApiPreset);
        if (preset && preset.data) {
            apiConfig = {
                ...db.apiSettings, // 继承全局设置（如 streamEnabled 等）
                url: preset.data.apiUrl || db.apiSettings.url,
                key: preset.data.apiKey || db.apiSettings.key,
                model: chat.exclusiveModel || preset.data.model || db.apiSettings.model,
                provider: preset.data.provider || db.apiSettings.provider,
                temperatureEnabled: preset.data.temperatureEnabled !== undefined ? preset.data.temperatureEnabled : db.apiSettings.temperatureEnabled,
                temperature: preset.data.temperature !== undefined ? preset.data.temperature : db.apiSettings.temperature
            };
            _usingExclusiveApi = true;
            _exclusivePresetName = chat.exclusiveApiPreset;
        }
    }

    // 角色专属温度：优先于全局与 API 预设
    if (chat.charTempEnabled && Number.isFinite(Number(chat.charTemperature))) {
        apiConfig = { ...apiConfig, temperatureEnabled: true, temperature: Number(chat.charTemperature) };
    }

    let {url, key, model, provider, streamEnabled} = apiConfig; 
    if (!url || !key || !model) {
        if (!isBackground) {
            /* Claude 模式：没配 API 也想先试闪电边框/停止键，点星芒后保持 5 秒再提示配置；
               这 5 秒内点停止方块会中止等待，不弹提示、不跳 API 设置页。其它模式保持立即提示 */
            const _isAClaudeMode = !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('a-mode'));
            if (_isAClaudeMode) {
                const _now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
                const _waitMs = Math.max(0, 5000 - (_now - _replyStartedAt));
                const _waitCtrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
                if (_waitCtrl) {
                    activeReplyAbortController = _waitCtrl;
                    if (pendingAbortReply) {
                        pendingAbortReply = false;
                        try { _waitCtrl.abort(); } catch (e) { /* ignore */ }
                    }
                }
                let _waitAborted = false;
                try {
                    await new Promise((resolve) => {
                        if (_waitCtrl && _waitCtrl.signal.aborted) { _waitAborted = true; resolve(); return; }
                        const timer = setTimeout(resolve, _waitMs);
                        const onAbort = () => { _waitAborted = true; clearTimeout(timer); resolve(); };
                        if (_waitCtrl) _waitCtrl.signal.addEventListener('abort', onAbort, { once: true });
                    });
                } finally {
                    if (_waitCtrl && activeReplyAbortController === _waitCtrl) activeReplyAbortController = null;
                }
                if (_waitAborted || (_waitCtrl && _waitCtrl.signal.aborted)) return;
            }
            showToast('请先在“api”应用中完成设置！');
            switchScreen('api-settings-screen');
        }
        return;
    }

    // 确保 BLOCKED_API_DOMAINS 存在
    const blockedDomains = (typeof BLOCKED_API_DOMAINS !== 'undefined') ? BLOCKED_API_DOMAINS : [];
    if (blockedDomains.some(domain => url.includes(domain))) {
        if (!isBackground) showToast('当前 API 站点已被屏蔽，无法发送消息！');
        return;
    }

    if (url.endsWith('/')) {
        url = url.slice(0, -1);
    }

    /* 支持 Claude 模式回复中点的停止方块：当前前台回复可被 abortAiReply() 中止 */
    const _abortCtrl = (!isBackground && typeof AbortController !== 'undefined') ? new AbortController() : null;
    if (_abortCtrl) {
        activeReplyAbortController = _abortCtrl;
        if (pendingAbortReply) {
            pendingAbortReply = false;
            try { _abortCtrl.abort(); } catch (e) { /* ignore */ }
        }
    }

    let _replyBatchKey = '';
    if (!isBackground) {
        isGenerating = true;
        window.__mieGeneratingTarget = chatType + ':' + chatId;
        // 前台触发的这轮回复先登记为「进行中的回复批次」：只有用户真正在聊天页里看到第一条
        // 角色回复气泡时（addMessageBubble 里判断），才把整轮标成已读，后续拆条延迟气泡不再
        // 涨未读/弹通知。若用户在回复落地前就离开聊天页，这轮不预设已读，回复照常累计未读+通知。
        _replyBatchKey = chatType + ':' + chatId;
        window.__mieActiveReplyBatches = window.__mieActiveReplyBatches || new Set();
        window.__mieActiveReplyBatches.add(_replyBatchKey);
        if (typeof getReplyBtn !== 'undefined' && getReplyBtn) getReplyBtn.disabled = true;
        if (typeof regenerateBtn !== 'undefined' && regenerateBtn) regenerateBtn.disabled = true;
        const typingName = chatType === 'private' ? (chat.remarkName || chat.name || '') : (chat.name || '');
        if (typeof typingIndicator !== 'undefined' && typingIndicator) {
            typingIndicator.textContent = `“${typingName}”正在输入中...`;
            typingIndicator.style.display = 'block';
        }
        if (typeof messageArea !== 'undefined' && messageArea) messageArea.scrollTop = messageArea.scrollHeight;
        // 思考轨迹样式：回复生成期间先挂一条真实计时的 Thinking 占位，正文输出完成后结算真实耗时
        try {
            if (typeof startThoughtPending === 'function') startThoughtPending(chatId, chatType, chat);
        } catch (e) { /* ignore */ }
    }

    try {
        // 先准备历史记录（世界书扫描与深度注入都依赖它）
        let historySlice = chat.history.slice(-chat.maxMemory);

        // 使用工具函数进行过滤（包含深度克隆、屏蔽过滤、双语修正、状态栏剔除）
        historySlice = filterHistoryForAI(chat, historySlice);
        // 【新增】过滤掉不应进入上下文的消息（如思考过程、被撤回的消息标记等）
        historySlice = historySlice.filter(m => !m.isContextDisabled);

        // 【双重保险】再次过滤掉内容匹配 <thinking> 或 <think> 的消息，防止 isContextDisabled 属性丢失
        historySlice = historySlice.filter(m => {
            if (m.isThinking) return false;
            if (m.content && typeof m.content === 'string') {
                const trimmed = m.content.trim();
                if (trimmed.startsWith('<thinking>') || trimmed.startsWith('<think>')) return false;
            }
            return true;
        });

        // === 换头像意图检测：用户先发图、再单独发"换成头像"时，把那张图回挖附到本轮请求 ===
        // 原因：如果 system prompt 用了历史占位符折叠，之前那条带图的消息会被折成
        // "图片已简略"纯文本，视觉模型实际上没看到图 → 无法根据图片+人设+关系判断。
        // 这里检测意图词 → 从 chat.history 里回挖最近一张用户图片 → 追加到本轮最后一条 user 的 parts。
        let avatarImageReattached = false;
        if (chatType === 'private' && historySlice.length > 0) {
            const lastUserIdx = [...historySlice].reverse().findIndex(m => m.role === 'user');
            if (lastUserIdx !== -1) {
                const lastUser = historySlice[historySlice.length - 1 - lastUserIdx];
                // 先看这条 user 消息自己有没有图片（正常发图+触发回复的情况）
                const selfHasImage = Array.isArray(lastUser.parts) && lastUser.parts.some(p => p && p.type === 'image');

                // 提取这条 user 消息的文字内容做意图匹配
                let lastUserText = '';
                if (Array.isArray(lastUser.parts)) {
                    lastUserText = lastUser.parts.map(p => (p.type === 'text' || p.type === 'html') ? (p.text || '') : '').join(' ');
                } else if (typeof lastUser.content === 'string') {
                    lastUserText = lastUser.content;
                }
                const wantsAvatarChange = /(?:换|改|更).{0,2}(?:头像|头像)|(?:当|作为|改成|换成).{0,2}(?:头像|我的头像|你的头像|这个)/.test(lastUserText);

                if (wantsAvatarChange && !selfHasImage) {
                    // 从 chat.history 往回找最近一条带图的 user 消息，限制 20 条内避免翻太远
                    let foundImg = null;
                    const startIdx = chat.history.length - 1;
                    const limit = Math.max(0, startIdx - 20);
                    for (let i = startIdx; i >= limit; i--) {
                        const m = chat.history[i];
                        if (!m || m.role !== 'user') continue;
                        if (Array.isArray(m.parts)) {
                            const imgPart = m.parts.find(p => p && p.type === 'image' && p.data);
                            if (imgPart) { foundImg = imgPart.data; break; }
                        }
                    }
                    if (foundImg) {
                        // 深度克隆后再改，不污染原 lastUser 对象
                        if (Array.isArray(lastUser.parts)) {
                            lastUser.parts.push({ type: 'image', data: foundImg });
                        } else {
                            lastUser.parts = [
                                { type: 'text', text: typeof lastUser.content === 'string' ? lastUser.content : '' },
                                { type: 'image', data: foundImg }
                            ];
                            lastUser.content = lastUser.parts;
                        }
                        avatarImageReattached = true;
                        console.log('[Avatar-Intent] 检测到换头像意图，已回挖用户图片附到本轮请求');
                    }
                }
            }
        }
        // === 换头像意图检测结束 ===

        // 世界书：酒馆式触发引擎（扫描最近消息 → 关键词/范围/概率/时序 → 优先级分块）
        let wbResult = null;
        if (typeof wbRunForChat === 'function') {
            wbResult = wbRunForChat(chat, chatType, historySlice, chat.history.length);
        }

        let mailboxBlock = '';
        if (chatType === 'private' && window.MailboxRole && typeof window.MailboxRole.prepareForChat === 'function') {
            try {
                let lastUserText = '';
                for (let i = historySlice.length - 1; i >= 0; i--) {
                    const m = historySlice[i];
                    if (!m || m.role !== 'user') continue;
                    if (typeof m.content === 'string') lastUserText = m.content;
                    else if (Array.isArray(m.parts)) lastUserText = m.parts.map(p => (p && (p.type === 'text' || p.type === 'html')) ? (p.text || '') : '').join(' ');
                    break;
                }
                const mailTurn = await window.MailboxRole.prepareForChat(chat, lastUserText);
                mailboxBlock = window.MailboxRole.buildPromptBlock(chat, mailTurn) || '';
            } catch (e) { mailboxBlock = ''; }
        }

        let systemPrompt, requestBody;
        let _mirrorTurn = null;          // 镜像输入框：搭本轮正常回复的车，不额外调模型
        let _cotRequestOn = false;      // 本轮请求是否实际开启并注入了 CoT
        let _cotPrefillUsed = false;    // 是否在请求末尾塞了 assistant:<thinking> 预填
        let _cotFallbackTried = false;  // 接口拒绝预填/返回空时，是否已经自动去掉预填重试过
        if (chatType === 'private') {
            // 随机状态：本轮先挑一条状态预设，提示词与解析共用
            if (typeof pickRandomStatusPreset === 'function') pickRandomStatusPreset(chat);
            systemPrompt = generatePrivateSystemPrompt(chat, wbResult);
            /* 角色收信：信箱里「我 → 角色」的信在这一轮聊天里注入给角色；密码锁的信只提醒 TA 来问密码 */
            if (mailboxBlock) systemPrompt += '\n\n' + mailboxBlock;
            /* 角色自己记日程：有概率、且不在冷却期时才给角色开放这个能力 */
            if (typeof buildCharCalendarWriteHint === 'function') {
                const _calWriteHint = buildCharCalendarWriteHint(chat);
                if (_calWriteHint) systemPrompt += '\n\n' + _calWriteHint;
            }
            /* 双语模式兜底：空模板/自定义预设也要强制注入，避免开了双语还只回外语原文 */
            if (typeof buildBilingualPrivateHint === 'function') {
                const _biHint = buildBilingualPrivateHint(chat);
                if (_biHint) systemPrompt += _biHint;
            }
            /* 小号：只在真出现特殊情况时，在正常聊天提示词里顺带附一句可选指令；不单独调模型 */
            if (window.MieAlts && typeof window.MieAlts.buildInlineAltPrompt === 'function') {
                try {
                    const _altInline = window.MieAlts.buildInlineAltPrompt(chat);
                    if (_altInline) systemPrompt += _altInline;
                } catch (e) { console.warn('[小号] 内联提示注入失败', e); }
            }
        } else {
            // generateGroupSystemPrompt 应该在 group_chat.js 中定义
            if (typeof generateGroupSystemPrompt === 'function') {
                systemPrompt = generateGroupSystemPrompt(chat, wbResult);
            } else {
                systemPrompt = "Group chat system prompt not available.";
            }
            // 群聊引用回复定向提示：我引用的是谁，就由谁主要回应；旧消息里的 @ 不算当前的 @
            if (typeof buildQuoteReplyPromptHint === 'function') {
                systemPrompt += buildQuoteReplyPromptHint(historySlice, chat, chatType);
            }
        }

        // 世界书深度条目：按插入深度拼进聊天记录（0 = 最新消息之后，数字越大越靠前）
        if (wbResult && Array.isArray(wbResult.depthEntries) && wbResult.depthEntries.length > 0 && typeof wbSpliceDepthEntries === 'function') {
            wbSpliceDepthEntries(historySlice, wbResult.depthEntries);
        }

        // 聊天预设「历史深度」板块：按各自深度插进聊天记录（只存在于本次请求，不写回存档）
        if (typeof spliceChatPresetDepthEntries === 'function') {
            try {
                spliceChatPresetDepthEntries(historySlice, chat, chatType === 'group' ? 'online_group' : 'online_solo');
            } catch (e) { console.warn('[聊天预设] 深度注入失败', e); }
        }

        /* 预设 App「触发器规则」：送出消息前 —— 条件成立就改变量 / 注入提示词 */
        if (chat && Array.isArray(chat.pendingTriggerInject) && chat.pendingTriggerInject.length) {
            systemPrompt += '\n\n' + chat.pendingTriggerInject.join('\n\n');
            delete chat.pendingTriggerInject;
        }
        if (window.PresetTriggers) {
            try {
                let lastUserText = '';
                for (let i = historySlice.length - 1; i >= 0; i--) {
                    if (historySlice[i] && historySlice[i].role === 'user') {
                        const c = historySlice[i].content;
                        lastUserText = typeof c === 'string' ? c : (Array.isArray(c) ? c.map(x => (x && x.text) || '').join(' ') : '');
                        break;
                    }
                }
                const _trig = window.PresetTriggers.fire(
                    chat, chat, chatType === 'group' ? 'online_group' : 'online_solo', 'beforeSend',
                    { userMessage: lastUserText, messageCount: (chat.history || []).length, aiReply: '' }
                );
                if (_trig) {
                    if (_trig.systemInjections.length) {
                        systemPrompt += '\n\n' + _trig.systemInjections.join('\n\n');
                    }
                    if (_trig.depthInserts.length) {
                        window.PresetTriggers.spliceDepth(historySlice, _trig.depthInserts);
                    }
                    console.log('[触发器] 送出前命中:', _trig.fired.join(', '));
                }
            } catch (e) { console.warn('[触发器] 送出前执行失败', e); }
        }

        // 识图模型：仅当本轮最后一条 user 消息确实带图（或换头像意图回挖附了图）时才切视觉模型。
        // 不能只看 historySlice 里有没有任何图片——历史里残留的旧图片会导致不必要的模型切换。
        const visionModelName = (db.apiSettings && typeof db.apiSettings.visionModel === 'string') ? db.apiSettings.visionModel.trim() : '';
        let lastUserHasImage = avatarImageReattached;
        if (!lastUserHasImage && historySlice.length > 0) {
            for (let i = historySlice.length - 1; i >= 0; i--) {
                const m = historySlice[i];
                if (m.role === 'user') {
                    lastUserHasImage = Array.isArray(m.parts) && m.parts.some(p => p && p.type === 'image');
                    break;
                }
            }
        }
        if (visionModelName && lastUserHasImage && model !== visionModelName) {
            model = visionModelName;
        }

        // 群聊 @ 提及：被 @ 的消息是用户特意对 TA 说的，注入提示让被点名的角色优先回应
        if (chatType === 'group' && typeof buildMentionPromptHint === 'function') {
            systemPrompt += buildMentionPromptHint(historySlice);
        }

        /* 刚把 TA 从黑名单放出来：先看完被拒收期间攒下的消息，再决定原不原谅 */
        if (chat.blockedByCharJustFreed) {
            systemPrompt += `\n\n[system: 你刚把 TA 从黑名单里放出来。TA 在被拉黑期间发来的消息都攒在下面，先看完再回应；愿不愿意原谅、语气多冷，按你的人设和生气程度来。]`;
            chat.blockedByCharJustFreed = false;
        }

        /* 删除好友后重新加回/接受申请：本轮读取事件并自然回应 */
        if (friendRelationPrompt) {
            systemPrompt += `\n\n[system: ${friendRelationPrompt}]`;
        }

        /* 我拉黑了 TA：TA 知道自己被拉黑，也知道自己说什么都送不到 */
        if (chatType === 'private' && chat.blockedByMe) {
            const since = Number(chat.blockedAt) || 0;
            const mins = since ? Math.max(1, Math.round((Date.now() - since) / 60000)) : 0;
            const elapsedText = mins >= 1440 ? `${Math.floor(mins / 1440)} 天`
                : mins >= 60 ? `${Math.floor(mins / 60)} 个多小时` : `${mins} 分钟`;
            systemPrompt += `\n\n[system: 你已经知道对方把你拉黑了${since ? `（大概 ${elapsedText}前）` : ''}，从那以后你说的话一句都到不了她那里，全被挡在外面。现在你不是在正常聊天，而是在黑名单外面说话。按你的人设发 1~3 句短话：可以质问、可以嘴硬、可以服软、可以赌气、也可以只留一句就停。不要解释这是模拟，不要提「拒收」「系统」「黑名单机制」这类词，不要写旁白。]`;
        }

        /* 我刚把 TA 从黑名单里放出来（我拉黑 TA 的方向） */
        if (chatType === 'private' && chat.blockReleasedJustFreed) {
            systemPrompt += `\n\n[system: 对方刚刚把你从黑名单里放出来了。你在被拉黑期间说过的那些话，她一句都没收到。现在这扇门重新开了——按你的人设反应：可能还在气头上、可能装作没事、可能先试探她是不是真的放你出来了。不要提「系统」「解除拉黑」这类词，用你平时说话的方式表达。]`;
            chat.blockReleasedJustFreed = false;
        }

        // 时间感知：触发回复（无新用户消息）时距上次聊天超过 30 分钟 → 注入间隔提示。
        // 话题没聊完可以按人设追问/调侃为什么这么久没回；聊完了就自然开新话题，一切以人设为准。
        if (triggerTimesenseGap) {
            const nowDateObj = new Date();
            const nowTimeStr = `${pad(nowDateObj.getMonth() + 1)}-${pad(nowDateObj.getDate())} ${pad(nowDateObj.getHours())}:${pad(nowDateObj.getMinutes())}`;
            const who = (chatType === 'private') ? '对方' : '大家';
            let staleHint = '';
            if (triggerStaleUserMsg) {
                const _lm = Number(triggerTimesenseInfo && triggerTimesenseInfo.lastMsgTime) || 0;
                const _ld = _lm ? new Date(_lm) : null;
                const lastTimeStr = _ld
                    ? `${pad(_ld.getMonth() + 1)}-${pad(_ld.getDate())} ${pad(_ld.getHours())}:${pad(_ld.getMinutes())}`
                    : '';
                staleHint = `注意：${who}最后一条消息${lastTimeStr ? `（${lastTimeStr}）` : ''}是 ${triggerTimesenseGap} 前发的旧消息，不是刚刚发的；那条旧消息里如果提到“今天/现在/刚才”，指的是 ${triggerTimesenseGap} 前的那个时间，不是现在。千万不要把旧消息当成${who}刚刚告诉你的事来回应当前状态（例如不要回“今天怎么这么困/怎么没睡觉”）。`;
            }
            systemPrompt += `\n\n[system: 当前真实时间是 ${nowTimeStr}。距离上一条消息已经过去 ${triggerTimesenseGap}。${staleHint}现在没有新消息，是你触发回复、主动来找${who}：请根据你的人设自然处理这段间隔。如果${triggerStaleUserMsg ? '要回应那条旧消息，要明确它是之前说的，用“那天/之前你说…”这类带时间感的说法，而不是把它当成刚刚发生；也可以' : '之前的话题还没聊完，可以按你的性格追问或调侃；也可以'}关心${who}现在怎么样、轻轻问一句之前在忙什么，或开启你现在想聊的新话题。${who}这段时间没回消息的原因你并不知道，不要替${who}编造，也不要把之前提到的活动说成持续了这么久。不要生硬地复述时间，也不要跳出人设。]`;
        }

        // 系统提示词中是否包含聊天记录占位符（红包待领取提示需要在最终请求前注入，见下）
        const hasHistoryPlaceholder = systemPrompt.includes('【动态插入: 聊天记录】');
        
        // 待领取红包：告知角色（提示词里不出现金额；领取后由隐藏指令带出金额）
        if (chatType === 'private' && window.Hongbao && typeof window.Hongbao.buildPendingPrompt === 'function') {
            const hbPending = window.Hongbao.buildPendingPrompt(chat);
            if (hbPending) systemPrompt += hbPending;
        }

        if (!hasHistoryPlaceholder) {
            // 如果没有占位符（如默认的 UwU 版本），则将提示语加在末尾
            systemPrompt += "\n\n以下为当前聊天记录：\n";
        }

        if (typeof buildStickerPromptSection === 'function' && (chatType !== 'private' || chat.stickerReactionEnabled !== false)) {
            systemPrompt += buildStickerPromptSection(chat, chatType);
        }

        if (window.CardDraw && typeof window.CardDraw.buildPromptSection === 'function') {
            systemPrompt += window.CardDraw.buildPromptSection(chat);
        }

        if (window.ChatNote && typeof window.ChatNote.buildPromptSection === 'function') {
            systemPrompt += window.ChatNote.buildPromptSection(chatType);
        }

        if (window.PovSnap && typeof window.PovSnap.buildPromptSection === 'function') {
            systemPrompt += window.PovSnap.buildPromptSection(chatType, chat.snapEnabled);
        }

        // 关键词特效：开启「角色也知道」时，把 14 种特效的触发词写进提示词
        if (window.ChatFx && typeof window.ChatFx.buildPromptSection === 'function' && chatType === 'private') {
            systemPrompt += window.ChatFx.buildPromptSection(chat);
        }

        // 不明液体：开关打开且写了提示词时，注入进度机制（AI 输出【不明液体:数值】驱动进度条）
        if (window.GlassBar && typeof window.GlassBar.buildPromptSection === 'function' && chatType === 'private') {
            systemPrompt += window.GlassBar.buildPromptSection(chat);
        }

        // 情侣空间邀请：只在「这个角色手上有未处理的邀请」时才注入
        if (window.CoupleSpace && typeof window.CoupleSpace.buildPromptSection === 'function') {
            systemPrompt += window.CoupleSpace.buildPromptSection(chatType, chat);
        }

        // 炼金术：规则的提示词通道（常驻 / 触发词命中时才注入）
        if (window.Alchemy && typeof window.Alchemy.buildPromptSection === 'function') {
            try {
                const alchemySection = window.Alchemy.buildPromptSection(chat, chatType, historySlice);
                if (alchemySection) systemPrompt += alchemySection;
            } catch (e) { console.warn('[炼金术] 提示词注入失败', e); }
        }

        // 小小魔法（游戏 → 小小魔法）：有效果时改写本轮回复的说话方式
        if (window.ChatMagic && typeof window.ChatMagic.buildPromptSection === 'function' && chatType === 'private') {
            try {
                const magicSection = window.ChatMagic.buildPromptSection(chat, chatType);
                if (magicSection) systemPrompt += magicSection;
            } catch (e) { console.warn('[小小魔法] 提示词注入失败', e); }
        }

        // 拍一拍（仅 WECHAT 模式）：角色可以回拍、可以改自己拍一拍后缀
        if (window.ChatPat && typeof window.ChatPat.buildPromptSection === 'function' && chatType === 'private') {
            try {
                const patSection = window.ChatPat.buildPromptSection(chat, chatType);
                if (patSection) systemPrompt += patSection;
            } catch (e) { console.warn('[拍一拍] 提示词注入失败', e); }
        }

        /* 镜像输入框：按角色开关生效，只给本轮 system prompt 追加公开演出协议，不额外请求模型 */
        if (chatType === 'private' && chat && chat.mirrorTypingEnabled === true && window.MieMirrorTyping) {
            try {
                _mirrorTurn = window.MieMirrorTyping.createTurn({ chat, chatId, chatType, isBackground });
                const _mirrorPrompt = window.MieMirrorTyping.buildPromptSection(chat);
                if (_mirrorPrompt) systemPrompt += _mirrorPrompt;
            } catch (e) {
                console.warn('[镜像输入框] 提示词注入失败', e);
                _mirrorTurn = null;
            }
        }

        // 用户思考（附言）：只在本轮最后一条真实用户消息后附加存在标记，正文绝不出现在初始请求里
        let userThoughtRound = { attached: false };
        if (chatType === 'private' && window.MieUserThought) {
            try {
                userThoughtRound = window.MieUserThought.attachMarkerToLastUser(historySlice) || userThoughtRound;
                if (userThoughtRound.attached) {
                    systemPrompt += '\n\n' + window.MieUserThought.buildSystemHint(userThoughtRound.messageId);
                }
            } catch (e) { console.warn('[用户思考] 本轮存在标记拼接失败', e); }
        }

        // === CoT 统一解析（OpenAI 兼容与 Gemini 两条链路共用同一套开关/文本） ===
        // 角色设置里的「思维链」默认关闭、不跟随全局：只有角色显式打开（thinkingPanelMode='on'）才请求 CoT。
        const _roleCotOn = !!(chat && chat.thinkingPanelMode === 'on');
        const _cotScope = (chat.isGroup || chat.type === 'group') ? 'online_group' : 'online_solo';
        const cotEnabled = _roleCotOn;
        let cotInstruction = '';
        if (cotEnabled) {
            // 角色专属预设优先；未选/预设失效时回退到当前基础提示词对应的默认思维链（不读全局开关）
            const _baseTpl = (typeof getActiveBasePromptVersion === 'function') ? getActiveBasePromptVersion() : 'uwu';
            const _defaultCotId = _baseTpl === 'tt' ? 'default_tt' : 'default_uwu';
            const _cot = (window.SysBlocks && SysBlocks.cotText)
                ? SysBlocks.cotText(chat, _cotScope, {
                    fallbackId: _defaultCotId,
                    exclusiveId: (chat && chat.exclusiveCotPreset) || '',
                    globalId: '',
                    preferExclusive: true
                })
                : { text: '' };
            cotInstruction = String(_cot.text || '').trim();

            // 思维链风格（默认 / 极简 / 内心剧场 / 理性分析 / 自己写的）挂在思维链后面一起发
            if (cotInstruction && typeof getThinkingStylePrompt === 'function') {
                const _stylePrompt = String(getThinkingStylePrompt(chat) || '').trim();
                if (_stylePrompt) cotInstruction += '\n\n' + _stylePrompt;
            }
            if (cotInstruction) _cotRequestOn = true;
        }

        /* 触发回复且最后一条真实消息是对方很久前发的旧消息：
           把旧消息明确标成「旧消息」，并在请求末尾追加一条当前时刻的系统通知，
           避免旧消息继续被 <user_input> 包成“刚刚发来的用户输入”，让模型误以为那是今天刚说的。 */
        const _staleTriggerFrame = !!(triggerStaleUserMsg && !isBackground);
        let historyForRequest = historySlice;
        if (_staleTriggerFrame) {
            historyForRequest = historySlice.slice();
            const _staleTs = Number(triggerTimesenseInfo && triggerTimesenseInfo.lastMsgTime) || 0;
            let _staleIdx = -1;
            for (let i = historyForRequest.length - 1; i >= 0; i--) {
                const m = historyForRequest[i];
                if (m && m.role === 'user' && !m._presetDepthInject && (!_staleTs || Number(m.timestamp) === _staleTs)) {
                    m._staleGapNote = triggerTimesenseGap;
                    _staleIdx = i;
                    break;
                }
            }
            const _now = new Date();
            const _nowStr = `${pad(_now.getMonth() + 1)}-${pad(_now.getDate())} ${pad(_now.getHours())}:${pad(_now.getMinutes())}`;
            const _ld = _staleTs ? new Date(_staleTs) : null;
            const _lastStr = _ld
                ? `${pad(_ld.getMonth() + 1)}-${pad(_ld.getDate())} ${pad(_ld.getHours())}:${pad(_ld.getMinutes())}`
                : '';
            const _who = (chatType === 'private') ? '对方' : '大家';
            const _lastRawText = String((triggerTimesenseInfo && triggerTimesenseInfo.lastMsgText) || '').trim();
            const _quotePart = _lastRawText ? `旧消息原话是：「${_lastRawText}」。` : '';
            // 没走【动态插入: 聊天记录】占位符的模板：历史直接按消息数组发。把这条旧 user 消息从末尾挪进系统通知里引用，
            // 避免它继续作为最后一条 user 消息被模型当成“刚刚说的话”；旧消息内容仍通过通知完整带给模型。
            if (!hasHistoryPlaceholder && _staleIdx >= 0) {
                const _sm = historyForRequest[_staleIdx];
                const _hasImg = _sm && Array.isArray(_sm.parts) && _sm.parts.some(p => p && p.type === 'image');
                if (!_hasImg) historyForRequest.splice(_staleIdx, 1);
            }
            historyForRequest.push({
                id: `sys_stale_trigger_${Date.now()}`,
                role: 'user',
                timestamp: _now.getTime(),
                _isSystemTrigger: true,
                content: `[系统通知：现在是 ${_nowStr}。距离${_who}上一条消息已经过去 ${triggerTimesenseGap}。${_who}上一条消息${_lastStr ? `（${_lastStr}）` : ''}是 ${triggerTimesenseGap} 前发的旧消息，不是刚刚发的；${_quotePart}旧消息里如果提到“今天/现在/刚才”，指的是 ${_lastStr || '那时候'}，不是现在。现在没有新消息，是你在触发回复、主动找${_who}。请按你的人设自然处理这 ${triggerTimesenseGap} 的间隔：可以关心${_who}现在怎么样、问一句之前在忙什么，或开启你现在想聊的新话题；如果要回应那条旧消息，要用“之前/那天你说…”这类带时间感的说法，不要把旧消息当成${_who}刚刚告诉你的事，不要直接说“今天怎么…”。]`
            });
        }

        if (provider === 'gemini') {
            let lastMsgTimeForAI = 0;
            let lastTimeMarkerForAI = 0;
            const contents = historyForRequest.map(msg => {
                const role = msg.role === 'assistant' ? 'model' : 'user';
                
                let prefix = '';
                const currentMsgTime = msg.timestamp;
                const timeDiff = currentMsgTime - lastMsgTimeForAI;
                const isSameMarkerDay = new Date(currentMsgTime).toDateString() === new Date(lastTimeMarkerForAI).toDateString();
               
               if (lastTimeMarkerForAI === 0 || currentMsgTime - lastTimeMarkerForAI >= 10 * 60 * 1000 || !isSameMarkerDay) {
                   const dateObj = new Date(currentMsgTime);
                   const timeStr = `${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
                   
                   prefix = `[system: ${timeStr}]`;
                   
                   if (typeof isTimePerceptionEnabled === 'function' && isTimePerceptionEnabled() && timeDiff > 30 * 60 * 1000 && lastMsgTimeForAI !== 0) {
                       prefix += `\n[system: 距离上次互动已过去 ${formatTimeGap(timeDiff)}。这段时间对方没回消息的原因你并不知道，不要替对方编造，也不要把上一句提到的活动说成持续了这么久，严禁说"你怎么吃/睡了这么久"这类话。若之前话题没聊完，可按人设问一句对方刚才去干嘛了；若已聊完，轻轻迎接或自然开新话题。反应点到为止，一两句即可。]`;
                   }
                   
                   prefix += '\n';
                   lastTimeMarkerForAI = currentMsgTime;
               }
               if (msg._staleGapNote) {
                   prefix = `[system: 注意：这条是对方在 ${msg._staleGapNote} 前发的旧消息，不是刚刚/今天发的；不要把它当成当前刚发生的事来回应。]\n` + prefix;
               }
                lastMsgTimeForAI = currentMsgTime;

                let parts;
                const applyUserRegex = (text) => {
                    let t = text;
                    if (msg.role === 'user' && !msg._isSystemTrigger && typeof applyChatPresetRegex === 'function') t = applyChatPresetRegex(t, chat, 'user');
                    if (!msg._isSystemTrigger && window.Alchemy && typeof window.Alchemy.applyText === 'function') {
                        try { t = window.Alchemy.applyText(t, 'prompt', 'user', chat); } catch (e) { /* 忽略 */ }
                    }
                    return t;
                };
                if (msg.parts && msg.parts.length > 0) {
                    parts = msg.parts.map(p => {
                        if (p.type === 'text' || p.type === 'html') {
                            let t = p.type === 'html' ? (msg.content || p.text) : p.text;
                            if (msg.aiContext && p === msg.parts[0]) t = t + '\n' + msg.aiContext;
                            return {text: applyUserRegex(t)};
                        } else if (p.type === 'image') {
                            const match = p.data.match(/^data:(image\/(.+));base64,(.*)$/);
                            if (match) {
                                return {inline_data: {mime_type: match[1], data: match[3]}};
                            }
                        }
                        return null;
                    }).filter(p => p);
                } else {
                    parts = [{text: applyUserRegex(msg.content)}];
                }

                // 引用回复：把“我在回复谁 / 引用了哪条原文”带进历史，避免被旧消息里的 @ 带偏
                if (msg.quote && typeof formatQuotedHistoryEntry === 'function') {
                    let baseText = (msg.parts && msg.parts.length > 0)
                        ? msg.parts.map(p => (p && (p.type === 'text' || p.type === 'html')) ? (p.type === 'html' ? (msg.content || p.text) : p.text) : '').join('')
                        : (msg.content || '');
                    if (msg.role === 'user') baseText = applyUserRegex(baseText);
                    const quotedEntry = formatQuotedHistoryEntry(chat, chatType, msg, baseText, '');
                    if (quotedEntry) {
                        const imageParts = (msg.parts || []).filter(p => p && p.type === 'image').map(p => {
                            const match = String(p.data || '').match(/^data:(image\/(.+));base64,(.*)$/);
                            return match ? {inline_data: {mime_type: match[1], data: match[3]}} : null;
                        }).filter(Boolean);
                        parts = [{text: quotedEntry}, ...imageParts];
                    }
                }

                if (prefix) {
                    if (parts.length > 0 && parts[0].text) {
                        parts[0].text = prefix + parts[0].text;
                    } else {
                        parts.unshift({text: prefix});
                    }
                }

                return {role, parts};
            });

            // 【新增】将最新一轮的 user 消息用 <user_input> 框起来
            let lastUserEndIndex = -1;
            for (let i = contents.length - 1; i >= 0; i--) {
                if (contents[i].role === 'user') {
                    lastUserEndIndex = i;
                    break;
                }
            }
            if (lastUserEndIndex !== -1 && !_staleTriggerFrame) {
                let firstUserStartIndex = lastUserEndIndex;
                while (firstUserStartIndex > 0 && contents[firstUserStartIndex - 1].role === 'user') {
                    firstUserStartIndex--;
                }
                
                let firstParts = contents[firstUserStartIndex].parts;
                if (firstParts.length > 0 && firstParts[0].text !== undefined) {
                    firstParts[0].text = "<user_input>\n" + firstParts[0].text;
                } else {
                    firstParts.unshift({text: "<user_input>\n"});
                }
                
                let lastParts = contents[lastUserEndIndex].parts;
                if (lastParts.length > 0 && lastParts[lastParts.length - 1].text !== undefined) {
                    lastParts[lastParts.length - 1].text += "\n</user_input>";
                } else {
                    lastParts.push({text: "\n</user_input>"});
                }
            }

            if (isBackground) {
                contents.push({
                    role: 'user',
                    parts: [{ text: `[系统通知：距离上次互动已有一段时间。请以${chat.realName}的身份主动发起新话题，或自然地延续之前的对话。]` }]
                });
            } else if (historySlice.length > 0 && historySlice[historySlice.length - 1].role === 'assistant') {
                contents.push({
                    role: 'user',
                    parts: [{ text: `[系统通知：我暂未回复，${chat.realName}再次主动发送了消息]` }]
                });
            }

            // 如果有占位符，在 Gemini 模式下，我们将聊天记录格式化为文本并替换占位符
            if (hasHistoryPlaceholder) {
                let historyTextForPlaceholder = "<chat_history>\n";
                
                // 提取除了最后一条用户消息之外的所有历史记录
                let historyContents = [];
                let lastUserContent = null;
                
                if (contents.length > 0) {
                    // 找到最后一条用户消息
                    let lastUserIndex = -1;
                    for (let i = contents.length - 1; i >= 0; i--) {
                        if (contents[i].role === 'user') {
                            lastUserIndex = i;
                            break;
                        }
                    }
                    
                    if (lastUserIndex !== -1) {
                        historyContents = contents.slice(0, lastUserIndex);
                        lastUserContent = contents.slice(lastUserIndex); // 包含最后一条用户消息及其后的系统通知等
                    } else {
                        historyContents = contents;
                    }
                }

                historyContents.forEach(c => {
                    const roleName = c.role === 'model' ? chat.realName : chat.myName;
                    const text = c.parts.map(p => p.text || '').join('');
                    historyTextForPlaceholder += `${roleName}: ${text}\n`;
                });
                historyTextForPlaceholder += "</chat_history>";
                systemPrompt = systemPrompt.replace('【动态插入: 聊天记录】', historyTextForPlaceholder);
                
                // 清空原有的 contents，只保留最后一条用户消息
                if (lastUserContent) {
                    contents = lastUserContent;
                } else {
                    contents = [];
                }
            }

            // Gemini 也吃 CoT：追加到 system_instruction，并在末尾补 [incipere] 触发器；
            // 原生 Gemini 对末尾 model 预填兼容性不一致，这里不塞 assistant/model 预填，靠提示词约束输出 <thinking>。
            if (cotInstruction) {
                systemPrompt = String(systemPrompt || '') + '\n\n' + cotInstruction;
                const _lastGeminiContent = contents[contents.length - 1];
                if (_lastGeminiContent && _lastGeminiContent.role === 'user' && Array.isArray(_lastGeminiContent.parts)) {
                    _lastGeminiContent.parts.push({ text: '\n[incipere]' });
                } else {
                    contents.push({ role: 'user', parts: [{ text: '[incipere]' }] });
                }
            }

            const _pgp = (typeof getActivePresetParams === 'function')
                ? getActivePresetParams(chat, (chat.isGroup || chat.type === 'group') ? 'online_group' : 'online_solo')
                : {};
            const _genConfig = {
                temperature: _pgp.temperature !== undefined ? _pgp.temperature
                    : (apiConfig.temperatureEnabled && apiConfig.temperature !== undefined ? apiConfig.temperature : 1.0)
            };
            if (_pgp.top_p !== undefined) _genConfig.topP = _pgp.top_p;
            if (_pgp.max_tokens !== undefined) _genConfig.maxOutputTokens = Math.round(_pgp.max_tokens);
            requestBody = {
                contents: contents,
                system_instruction: {parts: [{text: systemPrompt}]},
                generationConfig: _genConfig
            };
        } else {
            const messages = [{role: 'system', content: systemPrompt}];
            
            const pushOrMergeMessage = (role, content) => {
                const lastMessage = messages[messages.length - 1];
                if (lastMessage && lastMessage.role === role && role !== 'system') {
                    if (typeof lastMessage.content === 'string' && typeof content === 'string') {
                        lastMessage.content += '\n' + content;
                    } else {
                        let lastContentArr = Array.isArray(lastMessage.content) ? lastMessage.content : [{type: 'text', text: lastMessage.content}];
                        let newContentArr = Array.isArray(content) ? content : [{type: 'text', text: content}];
                        
                        const lastItem = lastContentArr[lastContentArr.length - 1];
                        const firstNewItem = newContentArr[0];
                        
                        if (lastItem.type === 'text' && firstNewItem.type === 'text') {
                            lastItem.text += '\n' + firstNewItem.text;
                            lastContentArr = lastContentArr.concat(newContentArr.slice(1));
                        } else {
                            if (lastItem.type === 'text') {
                                lastItem.text += '\n';
                            } else {
                                lastContentArr.push({type: 'text', text: '\n'});
                            }
                            lastContentArr = lastContentArr.concat(newContentArr);
                        }
                        lastMessage.content = lastContentArr;
                    }
                } else {
                    messages.push({role: role, content: content});
                }
            };

            let lastTimeMarkerForAI = 0;
            let lastMsgTimeForAI = 0;

            historyForRequest.forEach(msg => {
               let content;
               let prefix = '';

               const currentMsgTime = msg.timestamp;
               const isSameMarkerDay = new Date(currentMsgTime).toDateString() === new Date(lastTimeMarkerForAI).toDateString();

               if (lastTimeMarkerForAI === 0 || currentMsgTime - lastTimeMarkerForAI >= 10 * 60 * 1000 || !isSameMarkerDay) {
                   const dateObj = new Date(currentMsgTime);
                   const timeStr = `${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
                   prefix = `[system: ${timeStr}]`;
                   if (typeof isTimePerceptionEnabled === 'function' && isTimePerceptionEnabled() && currentMsgTime - lastMsgTimeForAI > 30 * 60 * 1000 && lastMsgTimeForAI !== 0) {
                       prefix += `\n[system: 距离上次互动已过去 ${formatTimeGap(currentMsgTime - lastMsgTimeForAI)}。这段时间对方没回消息的原因你并不知道，不要替对方编造，也不要把上一句提到的活动说成持续了这么久，严禁说"你怎么吃/睡了这么久"这类话。若之前话题没聊完，可按人设问一句对方刚才去干嘛了；若已聊完，轻轻迎接或自然开新话题。反应点到为止，一两句即可。]`;
                   }
                   prefix += '\n';
                   lastTimeMarkerForAI = currentMsgTime;
               }
               if (msg._staleGapNote) {
                   prefix = `[system: 注意：这条是对方在 ${msg._staleGapNote} 前发的旧消息，不是刚刚/今天发的；不要把它当成当前刚发生的事来回应。]\n` + prefix;
               }
               lastMsgTimeForAI = currentMsgTime;

               let handledQuote = false;
               if (msg.quote && typeof formatQuotedHistoryEntry === 'function') {
                   let baseText = msg.content;
                   if (msg.role === 'user') {
                       const replyTextMatch = String(msg.content || '').match(/^\[.*?的消息：([\s\S]*)\]$/);
                       let replyText = replyTextMatch ? replyTextMatch[1] : (msg.content || '');
                       if (typeof applyChatPresetRegex === 'function') {
                           replyText = applyChatPresetRegex(replyText, chat, 'user');
                       }
                       baseText = replyText;
                   } else if (msg.parts && msg.parts.length > 0) {
                       baseText = msg.parts.map(p => (p && (p.type === 'text' || p.type === 'html')) ? (p.type === 'html' ? (msg.content || p.text) : p.text) : '').join('');
                   }
                   const quotedEntry = formatQuotedHistoryEntry(chat, chatType, msg, baseText, prefix);
                   if (quotedEntry) {
                       const imageParts = (msg.role === 'user' && Array.isArray(msg.parts))
                           ? msg.parts.filter(p => p && p.type === 'image').map(p => ({type: 'image_url', image_url: {url: p.data}}))
                           : [];
                       if (imageParts.length) {
                           pushOrMergeMessage(msg.role, [{type: 'text', text: quotedEntry}, ...imageParts]);
                       } else {
                           pushOrMergeMessage(msg.role, quotedEntry);
                       }
                       handledQuote = true;
                   }
               }
               if (!handledQuote) {
                   const applyUserRegex = (text) => {
                    let t = text;
                    if (msg.role === 'user' && !msg._isSystemTrigger && typeof applyChatPresetRegex === 'function') t = applyChatPresetRegex(t, chat, 'user');
                    if (!msg._isSystemTrigger && window.Alchemy && typeof window.Alchemy.applyText === 'function') {
                        try { t = window.Alchemy.applyText(t, 'prompt', 'user', chat); } catch (e) { /* 忽略 */ }
                    }
                    return t;
                };
                   if (msg.parts && msg.parts.length > 0) {
                       let prefixAdded = false;

                       content = msg.parts.map(p => {
                            if (p.type === 'text' || p.type === 'html') {
                                let raw = p.type === 'html' ? (msg.content || p.text) : p.text;
                                if (msg.aiContext && p === msg.parts[0]) raw = raw + '\n' + msg.aiContext;
                                const textContent = (!prefixAdded) ? (prefix + applyUserRegex(raw)) : applyUserRegex(raw);
                                prefixAdded = true;
                                return {type: 'text', text: textContent};
                           } else if (p.type === 'image') {
                               return {type: 'image_url', image_url: {url: p.data}};
                           }
                           return null;
                       }).filter(p => p);
                   } else {
                       content = prefix + applyUserRegex(msg.content);
                   }
                   
                   if (msg._isSystemTrigger && hasHistoryPlaceholder) {
                       // 占位符模式会把最后一条 user 单独留下；这里保持新旧两条 user 分开，旧消息才能被收进 <chat_history>
                       messages.push({ role: msg.role, content });
                   } else {
                       pushOrMergeMessage(msg.role, content);
                   }
               }
            });

            // 【新增】将最新一轮的 user 消息用 <user_input> 框起来
            let lastUserIndex = -1;
            for (let i = messages.length - 1; i >= 0; i--) {
                if (messages[i].role === 'user') {
                    lastUserIndex = i;
                    break;
                }
            }
            if (lastUserIndex !== -1 && !_staleTriggerFrame) {
                let msg = messages[lastUserIndex];
                if (typeof msg.content === 'string') {
                    msg.content = "<user_input>\n" + msg.content + "\n</user_input>";
                } else if (Array.isArray(msg.content)) {
                    msg.content.unshift({type: 'text', text: "<user_input>\n"});
                    msg.content.push({type: 'text', text: "\n</user_input>"});
                }
            }

            // 如果有占位符，将 messages 数组中的历史记录格式化为文本并替换占位符
            if (hasHistoryPlaceholder) {
                let historyTextForPlaceholder = "<chat_history>\n";
                
                // 找到最后一条用户消息的索引
                let lastUserIndex = -1;
                for (let i = messages.length - 1; i >= 0; i--) {
                    if (messages[i].role === 'user') {
                        lastUserIndex = i;
                        break;
                    }
                }

                // 提取历史记录（跳过第一个 system 消息，且不包含最后一条用户消息）
                const endIndex = lastUserIndex !== -1 ? lastUserIndex : messages.length;
                for (let i = 1; i < endIndex; i++) {
                    const msg = messages[i];
                    const roleName = msg.role === 'assistant' ? chat.realName : chat.myName;
                    let text = '';
                    if (typeof msg.content === 'string') {
                        text = msg.content;
                    } else if (Array.isArray(msg.content)) {
                        text = msg.content.map(p => p.text || '').join('');
                    }
                    historyTextForPlaceholder += `${roleName}: ${text}\n`;
                }
                historyTextForPlaceholder += "</chat_history>";
                
                // 替换 system 消息中的占位符
                if (messages.length > 0 && messages[0].role === 'system') {
                    messages[0].content = messages[0].content.replace('【动态插入: 聊天记录】', historyTextForPlaceholder);
                }

                // 清空原有的历史记录，只保留 system 消息和最后一条用户消息
                if (lastUserIndex !== -1) {
                    const systemMsg = messages[0];
                    const lastUserMsgs = messages.slice(lastUserIndex);
                    messages.length = 0; // 清空数组
                    messages.push(systemMsg, ...lastUserMsgs);
                } else {
                    // 如果没有用户消息，只保留 system 消息
                    messages.splice(1);
                }
            }

            // === 【Heartbeat：注入 Gateway 时间线，给 AI 连续感】 ===
            try {
                const hb = db.apiSettings && db.apiSettings.heartbeat;
                const pref = JSON.parse(localStorage.getItem('miemie_heartbeat_pref') || '{}');
                if (hb && hb.enabled && hb.injectMemory !== false && pref.injectMemory !== false) {
                    const cached = window.__heartbeat_timeline_cache;
                    let tlMsgs = null;
                    if (cached && Date.now() - cached.fetchedAt < 60_000) {
                        tlMsgs = cached.messages;
                    } else {
                        const res = await fetch((hb.url || '').replace(/\/$/, '') + '/v1/timeline');
                        if (res.ok) {
                            const d = await res.json();
                            tlMsgs = d.messages || [];
                            window.__heartbeat_timeline_cache = { messages: tlMsgs, fetchedAt: Date.now() };
                        }
                    }
                    if (tlMsgs && tlMsgs.length > 0 && messages.length > 0 && messages[0].role === 'system') {
                        const hbSection = buildHeartbeatTimelineSection(tlMsgs);
                        messages[0].content += hbSection;
                    }
                }
            } catch (_) { /* 时间线加载失败不阻塞聊天 */ }

            // === 【第三步：处理后台通知与 CoT 序列】 ===
            
            // 1. 如果是后台消息，先插入系统通知（作为任务输入）
            if (isBackground) {
                pushOrMergeMessage('user', `[系统通知：我已有一段时间没有和你互动了，请以${chat.realName}的身份主动地延续之前的对话或发起新话题，或对时间流逝做出反应。]`);
            } else if (historySlice.length > 0 && (function () {
                // 跳过预设深度注入的伪消息，判断真实最后一条是不是角色发的
                for (let i = historySlice.length - 1; i >= 0; i--) {
                    if (!historySlice[i]._presetDepthInject) return historySlice[i].role === 'assistant';
                }
                return false;
            })()) {
                pushOrMergeMessage('user', `[系统通知：我暂未回复，${chat.realName}再次主动发送了消息]`);
            }

            // 2. 插入 CoT 序列（无论前台后台，只要开启就插入）
            // 【关键】只把指令合并进开头的 system，不再在会话中间塞一条 system；
            // 触发器 [incipere] 也由 pushOrMergeMessage 合并进最后一条 user。
            // 这样请求角色始终是标准交替的 system / user / assistant，兼容更多中转站和严格校验的接口。
            if (cotInstruction) {
                const _cotSys = messages[0];
                if (_cotSys && _cotSys.role === 'system') {
                    if (typeof _cotSys.content === 'string') {
                        _cotSys.content += '\n\n' + cotInstruction;
                    } else if (Array.isArray(_cotSys.content)) {
                        _cotSys.content = _cotSys.content.concat([{ type: 'text', text: '\n\n' + cotInstruction }]);
                    } else {
                        _cotSys.content = cotInstruction;
                    }
                } else {
                    messages.unshift({ role: 'system', content: cotInstruction });
                }

                // 插入触发器（若最后一条也是 user 会自动合并，不产生连续两条 user）
                pushOrMergeMessage('user', '[incipere]');

                // 插入 Prefill (预填/强塞)
                const prefillEnabled = !db.cotSettings || db.cotSettings.prefillEnabled !== false;
                if (prefillEnabled) {
                    pushOrMergeMessage('assistant', '<thinking>');
                    _cotPrefillUsed = true;
                }
            }

            const _pgp2 = (typeof getActivePresetParams === 'function')
                ? getActivePresetParams(chat, (chat.isGroup || chat.type === 'group') ? 'online_group' : 'online_solo')
                : {};
            requestBody = {
                model: model, 
                messages: messages, 
                stream: streamEnabled,
                temperature: _pgp2.temperature !== undefined ? _pgp2.temperature
                    : (apiConfig.temperatureEnabled && apiConfig.temperature !== undefined ? apiConfig.temperature : 1.0)
            };
            if (_pgp2.top_p !== undefined) requestBody.top_p = _pgp2.top_p;
            if (_pgp2.max_tokens !== undefined) requestBody.max_tokens = Math.round(_pgp2.max_tokens);
            if (_pgp2.frequency_penalty !== undefined) requestBody.frequency_penalty = _pgp2.frequency_penalty;
            if (_pgp2.presence_penalty !== undefined) requestBody.presence_penalty = _pgp2.presence_penalty;
        }
        
        // 格式化打印日志
        let logText = "========== [发送给 AI 的请求内容] ==========\n";
        if (requestBody.messages) {
            requestBody.messages.forEach(msg => {
                logText += `【${msg.role}】:\n`;
                if (typeof msg.content === 'string') {
                    logText += msg.content + "\n\n";
                } else if (Array.isArray(msg.content)) {
                    let textContent = "";
                    msg.content.forEach(part => {
                        if (part.type === 'text') {
                            textContent += part.text;
                        } else if (part.type === 'image_url') {
                            textContent += "[图片：base64图片已在此简略]";
                        }
                    });
                    logText += textContent + "\n\n";
                }
            });
        } else if (requestBody.contents) {
            if (requestBody.system_instruction && requestBody.system_instruction.parts) {
                logText += `【system】:\n`;
                requestBody.system_instruction.parts.forEach(part => {
                    logText += (part.text || "") + "\n";
                });
                logText += "\n";
            }
            requestBody.contents.forEach(c => {
                logText += `【${c.role}】:\n`;
                let textContent = "";
                if (c.parts) {
                    c.parts.forEach(part => {
                        if (part.text !== undefined) {
                            textContent += part.text;
                        } else if (part.inline_data) {
                            textContent += "[图片：base64图片已在此简略]";
                        }
                    });
                }
                logText += textContent + "\n\n";
            });
        }
        logText += "============================================";
        console.log(logText);

        let endpoint = buildApiEndpoint(url, provider, model, getRandomValue(key), true);
        let headers = (provider === 'gemini') ? {'Content-Type': 'application/json'} : {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`
        };
        const _fetchOnce = () => fetch(endpoint, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(requestBody),
            signal: _abortCtrl ? _abortCtrl.signal : undefined
        });
        // 部分接口（严格校验的 OpenAI 兼容中转 / Claude / 推理模型）不接受末尾 assistant 预填：
        // 去掉我们塞的最后一条 assistant:<thinking>，并把格式要求写回 system 里再重试一次。
        const _stripCotPrefill = () => {
            if (requestBody && Array.isArray(requestBody.messages)) {
                const _last = requestBody.messages[requestBody.messages.length - 1];
                if (_last && _last.role === 'assistant' && typeof _last.content === 'string' && _last.content.trim() === '<thinking>') {
                    requestBody.messages.pop();
                }
                const _sys = requestBody.messages[0];
                if (_sys && _sys.role === 'system') {
                    const _hint = '请先在 <thinking>…</thinking> 中完成思考，再输出正文回复。';
                    if (typeof _sys.content === 'string') {
                        if (!_sys.content.includes('</thinking>')) _sys.content += '\n\n' + _hint;
                    } else if (Array.isArray(_sys.content)) {
                        _sys.content.push({ type: 'text', text: '\n\n' + _hint });
                    }
                }
            }
            _cotPrefillUsed = false;
        };
        // 判断接口报错是否属于「副 API 额度/余额不足」，命中后回退主 API
        const _isQuotaErrorMessage = (status, text) => {
            const s = String(text || '');
            if (status === 402) return true;
            if (/insufficient[_\s-]*(quota|balance|credit|funds)|quota[_\s-]*(exceeded|exhausted|limit)|exceeded[\s\S]{0,24}quota|credit balance|out of credits|payment required|billing_hard_limit/i.test(s)) return true;
            if (/余额不足|额度不足|配额不足|积分不足|余额不够|额度不够|欠费|账户余额|免费额度|额度已用完|额度用尽|配额已用完|配额用尽|使用量.{0,6}(上限|超限)/.test(s)) return true;
            if (status === 429 && /quota|余额|额度|配额|credit/i.test(s)) return true;
            return false;
        };
        // 把已经构建好的请求体转换成目标 API 的格式（OpenAI 兼容 ↔ Gemini），供回退主 API 复用同一份提示词
        const _adaptRequestBodyForProvider = (srcBody, targetProvider) => {
            const targetGemini = targetProvider === 'gemini';
            const srcGemini = !!(srcBody && Array.isArray(srcBody.contents));
            if (targetGemini) {
                let contents, systemText = '';
                const gen = { temperature: 1.0 };
                if (srcGemini) {
                    contents = srcBody.contents || [];
                    systemText = (((srcBody.system_instruction || {}).parts) || []).map(p => p.text || '').join('\n');
                    const og = srcBody.generationConfig || {};
                    if (og.temperature !== undefined) gen.temperature = og.temperature;
                    if (og.topP !== undefined) gen.topP = og.topP;
                    if (og.maxOutputTokens !== undefined) gen.maxOutputTokens = og.maxOutputTokens;
                } else {
                    contents = [];
                    (srcBody.messages || []).forEach(m => {
                        if (m.role === 'system') {
                            systemText += (typeof m.content === 'string' ? m.content : (Array.isArray(m.content) ? m.content.map(p => p.text || '').join('') : '')) + '\n\n';
                            return;
                        }
                        const parts = [];
                        if (typeof m.content === 'string') {
                            parts.push({ text: m.content });
                        } else if (Array.isArray(m.content)) {
                            m.content.forEach(p => {
                                if (!p) return;
                                if (p.type === 'text') parts.push({ text: p.text || '' });
                                else if (p.type === 'image_url' && p.image_url && p.image_url.url) {
                                    const mm = String(p.image_url.url).match(/^data:(image\/[^;]+);base64,(.*)$/);
                                    if (mm) parts.push({ inline_data: { mime_type: mm[1], data: mm[2] } });
                                }
                            });
                        }
                        if (parts.length) contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts });
                    });
                    if (srcBody.temperature !== undefined) gen.temperature = srcBody.temperature;
                    if (srcBody.top_p !== undefined) gen.topP = srcBody.top_p;
                    if (srcBody.max_tokens !== undefined) gen.maxOutputTokens = Math.round(srcBody.max_tokens);
                }
                const out = { contents, generationConfig: gen };
                if (systemText.trim()) out.system_instruction = { parts: [{ text: systemText.trim() }] };
                return out;
            }
            let messages;
            let out;
            if (!srcGemini) {
                messages = srcBody.messages || [];
                out = {
                    model: model,
                    messages: messages,
                    temperature: srcBody.temperature !== undefined ? srcBody.temperature : 1.0
                };
                if (srcBody.top_p !== undefined) out.top_p = srcBody.top_p;
                if (srcBody.max_tokens !== undefined) out.max_tokens = srcBody.max_tokens;
                if (srcBody.frequency_penalty !== undefined) out.frequency_penalty = srcBody.frequency_penalty;
                if (srcBody.presence_penalty !== undefined) out.presence_penalty = srcBody.presence_penalty;
            } else {
                messages = [];
                const sysText = (((srcBody.system_instruction || {}).parts) || []).map(p => p.text || '').join('\n').trim();
                if (sysText) messages.push({ role: 'system', content: sysText });
                (srcBody.contents || []).forEach(c => {
                    const arr = [];
                    (c.parts || []).forEach(p => {
                        if (p.text !== undefined) arr.push({ type: 'text', text: p.text });
                        else if (p.inline_data && p.inline_data.data) {
                            arr.push({ type: 'image_url', image_url: { url: `data:${p.inline_data.mime_type || 'image/png'};base64,${p.inline_data.data}` } });
                        }
                    });
                    if (!arr.length) return;
                    const textOnly = arr.every(x => x.type === 'text');
                    messages.push({ role: c.role === 'model' ? 'assistant' : 'user', content: textOnly ? arr.map(x => x.text).join('') : arr });
                });
                const og = srcBody.generationConfig || {};
                out = { model: model, messages: messages, temperature: og.temperature !== undefined ? og.temperature : 1.0 };
                if (og.topP !== undefined) out.top_p = og.topP;
                if (og.maxOutputTokens !== undefined) out.max_tokens = Math.round(og.maxOutputTokens);
            }
            if (streamEnabled) out.stream = true;
            return out;
        };
        let response = await _fetchOnce();
        if (!response.ok && _cotPrefillUsed && !_cotFallbackTried && (response.status === 400 || response.status === 422)) {
            _cotFallbackTried = true;
            console.warn('[CoT] 接口拒绝了预填格式，去掉 assistant 预填后重试一次:', response.status);
            _stripCotPrefill();
            response = await _fetchOnce();
        }
        if (!response.ok) {
            let _errText = '';
            try { _errText = await response.text(); } catch (e) { _errText = ''; }
            // 角色专属「副 API」额度不足：提示并自动关闭副 API，切回主 API 继续完成这次回复
            if (_usingExclusiveApi && _isQuotaErrorMessage(response.status, _errText)) {
                console.warn('[副API] 额度不足，自动切换主 API 并关闭角色副 API:', _exclusivePresetName);
                try {
                    chat.exclusiveApiEnabled = false;
                    const _exSw = document.getElementById('setting-exclusive-api-enabled');
                    if (_exSw) _exSw.checked = false;
                    const _exContainer = document.getElementById('setting-exclusive-api-container');
                    if (_exContainer) _exContainer.style.display = 'none';
                    if (typeof setExclusiveModelRowVisible === 'function') {
                        try { setExclusiveModelRowVisible('private', false); } catch (e2) { /* ignore */ }
                    }
                    if (typeof saveData === 'function') { try { await saveData(); } catch (e2) { /* ignore */ } }
                } catch (e2) { /* 关闭副 API 失败不阻塞主 API 重试 */ }
                if (!isBackground) {
                    if (typeof showBottomToast === 'function') showBottomToast('副 API 额度不足，自动切换主 API', 2600);
                    else if (typeof showToast === 'function') showToast('副 API 额度不足，自动切换主 API');
                }
                const _mainCfg = db.apiSettings || {};
                if (_mainCfg.url && _mainCfg.key && _mainCfg.model) {
                    apiConfig = _mainCfg;
                    url = String(_mainCfg.url).replace(/\/+$/, '');
                    key = _mainCfg.key;
                    model = _mainCfg.model;
                    provider = _mainCfg.provider || provider;
                    if (_mainCfg.streamEnabled !== undefined) streamEnabled = !!_mainCfg.streamEnabled;
                    requestBody = _adaptRequestBodyForProvider(requestBody, provider);
                    const _fbEndpoint = buildApiEndpoint(url, provider, model, getRandomValue(key), true);
                    const _fbHeaders = (provider === 'gemini') ? {'Content-Type': 'application/json'} : {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${key}`
                    };
                    // 用户思考续写循环还会复用 endpoint / headers，这里同步切到主 API
                    endpoint = _fbEndpoint;
                    headers = _fbHeaders;
                    response = await fetch(_fbEndpoint, {
                        method: 'POST',
                        headers: _fbHeaders,
                        body: JSON.stringify(requestBody),
                        signal: _abortCtrl ? _abortCtrl.signal : undefined
                    });
                    if (response.ok) {
                        _usingExclusiveApi = false;
                    } else {
                        let _fbErrText = '';
                        try { _fbErrText = await response.text(); } catch (e) { _fbErrText = ''; }
                        const _fbError = new Error(`API Error: ${response.status} ${_fbErrText}`);
                        _fbError.response = response;
                        throw _fbError;
                    }
                } else {
                    const error = new Error(`API Error: ${response.status} ${_errText}`);
                    error.response = response;
                    throw error;
                }
            } else {
                const error = new Error(`API Error: ${response.status} ${_errText}`);
                error.response = response;
                throw error;
            }
        }

        // === 用户思考（附言）按需读取闭环：仅当本轮最后一条用户消息带有存在标记时进入 ===
        // 初始请求只含存在标记，不含正文；模型输出 [[OPS_READ:...]] → 本地读取 → 结果作为工具结果续写 → 只展示最终正文
        if (userThoughtRound && userThoughtRound.attached && window.MieUserThought) {
            const UT = window.MieUserThought;
            const _utRunStart = Date.now();
            const _utMaxToolRounds = 2;      // 最多执行 2 轮工具读取（初始响应 + 2 次续写）
            const _utMaxTotalMs = 15000;     // 工具循环总时长上限

            // 只把响应解析成原始文本/原生思考，不落地成聊天气泡
            const _utConsumeResponse = async (resp) => {
                if (streamEnabled) {
                    const r = await processStream(resp, chat, provider, chatId, chatType, isBackground, _cotRequestOn, null, true);
                    return r || { empty: true, fullResponse: '', fullReasoning: '' };
                }
                let result;
                try {
                    result = await resp.json();
                } catch (e) {
                    const text = await resp.text().catch(() => '');
                    console.error('Failed to parse JSON:', text ? text.substring(0, 120) : '');
                    throw new Error(`API返回了非JSON格式数据 (可能是网页HTML)。请检查API地址是否正确。原始内容开头: ${(text || '').substring(0, 50)}...`);
                }
                let fr = '', nr = '';
                if (provider === 'gemini') {
                    const _parts = result.candidates?.[0]?.content?.parts || [];
                    _parts.forEach(p => {
                        if (p && p.thought && typeof p.text === 'string') nr += p.text;
                        else if (p && typeof p.text === 'string') fr += p.text;
                    });
                    if (!_parts.length) fr = result.candidates?.[0]?.content?.parts?.[0]?.text || '';
                } else {
                    const _msg = (result.choices || [])[0]?.message || {};
                    fr = _msg.content || '';
                    const _r = _msg.reasoning_content || _msg.reasoning || '';
                    if (typeof _r === 'string') nr = _r;
                }
                if (_cotRequestOn && fr && !fr.trim().startsWith('<thinking>') && !fr.trim().startsWith('<think>')) {
                    if (fr.includes('</thinking>') || fr.includes('</think>')) fr = '<thinking>' + fr;
                }
                return { empty: (!String(fr || '').trim() && !String(nr || '').trim()), fullResponse: fr, fullReasoning: nr };
            };

            let _utRes = await _utConsumeResponse(response);
            if (_utRes && _utRes.empty && !isBackground) {
                if (_cotPrefillUsed && !_cotFallbackTried) {
                    _cotFallbackTried = true;
                    console.warn('[CoT] 流式返回为空，去掉 assistant 预填后重试一次');
                    _stripCotPrefill();
                    const _retryResp = await _fetchOnce();
                    if (_retryResp.ok) {
                        _utRes = await _utConsumeResponse(_retryResp);
                    } else {
                        _utRes = { empty: true, fullResponse: '', fullReasoning: '' };
                    }
                }
            }

            let _utRounds = 0;
            while (_utRes && !_utRes.empty && UT.hasToolCalls(_utRes.fullResponse)
                && _utRounds < _utMaxToolRounds && (Date.now() - _utRunStart) < _utMaxTotalMs) {
                _utRounds++;
                const _utCalls = UT.extractToolCalls(_utRes.fullResponse);
                const _utResults = UT.executeToolCalls(chat, _utCalls, {
                    onSeen: (m) => { try { UT.refreshBubbleForMessage(m.id, m); } catch (e) { /* 忽略 */ } }
                });
                const _utToolText = UT.formatToolResults(_utResults);

                if (Array.isArray(requestBody.messages)) {
                    let rawAsst = _utRes.fullResponse;
                    const _lastMsg = requestBody.messages[requestBody.messages.length - 1];
                    if (_lastMsg && _lastMsg.role === 'assistant' && typeof _lastMsg.content === 'string' && _lastMsg.content.trim() === '<thinking>') {
                        rawAsst = _lastMsg.content + rawAsst;
                        requestBody.messages.pop();
                    }
                    requestBody.messages.push({ role: 'assistant', content: rawAsst });
                    requestBody.messages.push({ role: 'user', content: _utToolText });
                } else if (Array.isArray(requestBody.contents)) {
                    requestBody.contents.push({ role: 'model', parts: [{ text: _utRes.fullResponse }] });
                    requestBody.contents.push({ role: 'user', parts: [{ text: _utToolText }] });
                }

                // 续写请求绝不打印请求体日志，避免思考正文进入控制台
                response = await fetch(endpoint, {
                    method: 'POST',
                    headers: headers,
                    body: JSON.stringify(requestBody),
                    signal: _abortCtrl ? _abortCtrl.signal : undefined
                });
                if (!response.ok) {
                    let _utErrText = '';
                    try { _utErrText = await response.text(); } catch (e) { _utErrText = ''; }
                    const _utError = new Error(`API Error: ${response.status} ${_utErrText}`);
                    _utError.response = response;
                    throw _utError;
                }
                _utRes = await _utConsumeResponse(response);
            }

            let _utFinal = _utRes && !_utRes.empty ? UT.sanitizeAssistantOutput(_utRes.fullResponse) : '';
            // 本轮若因 CoT 预填吃掉了开头，补全后再做一次清理（清理不会破坏正常内容）
            if (!String(_utFinal || '').trim()) {
                if (typeof showToast === 'function') showToast('AI 返回了空回复，请重试或检查模型/接口');
                return;
            }
            if (_mirrorTurn) {
                try {
                    _mirrorTurn.setCompat(true);
                    _utFinal = _mirrorTurn.feed(_utFinal) + _mirrorTurn.finish();
                    if (!String(_utFinal || '').trim()) {
                        const _fb = _mirrorTurn.fallbackText();
                        if (_fb) _utFinal = _fb;
                    }
                    await _mirrorTurn.beforeReplyRender();
                } catch (mirrorErr) { console.warn('[镜像输入框] 兼容模式解析失败', mirrorErr); }
            }
            await handleAiReplyContent(_utFinal, chat, chatId, chatType, isBackground, (_utRes && _utRes.fullReasoning) || '', _mirrorTurn);
            if (_mirrorTurn) { try { _mirrorTurn.afterReplyRender(); } catch (mirrorErr) { console.warn('[镜像输入框] 轨迹保存失败', mirrorErr); } }
            notifyAltChatActivity(chat, chatType);
            return;
        }
        
        if (streamEnabled) {
            let _streamRes = await processStream(response, chat, provider, chatId, chatType, isBackground, _cotRequestOn, _mirrorTurn);
            if (_streamRes && _streamRes.empty && !isBackground) {
                if (_cotPrefillUsed && !_cotFallbackTried) {
                    _cotFallbackTried = true;
                    console.warn('[CoT] 流式返回为空，去掉 assistant 预填后重试一次');
                    _stripCotPrefill();
                    const _retryResp = await _fetchOnce();
                    if (_retryResp.ok) {
                        _streamRes = await processStream(_retryResp, chat, provider, chatId, chatType, isBackground, _cotRequestOn, _mirrorTurn);
                    } else {
                        _streamRes = { empty: true };
                    }
                }
                if (_streamRes && _streamRes.empty && typeof showToast === 'function') {
                    showToast('AI 返回了空回复，请重试或检查模型/接口');
                }
            }
        } else {
            let result;
            let fullResponse = "";
            let nativeReasoning = "";
            const _readNonStreamResult = (r) => {
                fullResponse = "";
                nativeReasoning = "";
                if (provider === 'gemini') {
                    // gemini：思考段（part.thought）与正文段分开收集
                    const _parts = r.candidates?.[0]?.content?.parts || [];
                    _parts.forEach(p => {
                        if (p.thought && typeof p.text === 'string') nativeReasoning += p.text;
                        else if (typeof p.text === 'string') fullResponse += p.text;
                    });
                    if (!_parts.length) fullResponse = r.candidates?.[0]?.content?.parts?.[0]?.text || "";
                } else {
                    const _msg = (r.choices || [])[0]?.message || {};
                    fullResponse = _msg.content || "";
                    // === 【原生思维链】非流式同样接住思考字段 ===
                    const _r = _msg.reasoning_content || _msg.reasoning || "";
                    if (typeof _r === 'string') nativeReasoning = _r;
                }
            };
            try {
                result = await response.json();
                console.log('【API完整响应数据】:', result);
            } catch (e) {
                const text = await response.text();
                console.error("Failed to parse JSON:", text);
                throw new Error(`API返回了非JSON格式数据 (可能是网页HTML)。请检查API地址是否正确。原始内容开头: ${text.substring(0, 50)}...`);
            }
            _readNonStreamResult(result);
            // 200 但正文/思考全空（有些接口被预填卡住直接返回空）→ 去掉预填重试一次
            if (!String(fullResponse || '').trim() && !String(nativeReasoning || '').trim() && _cotPrefillUsed && !_cotFallbackTried) {
                _cotFallbackTried = true;
                console.warn('[CoT] 接口返回空内容，去掉 assistant 预填后重试一次');
                _stripCotPrefill();
                const _retryResp = await _fetchOnce();
                if (_retryResp.ok) {
                    try {
                        result = await _retryResp.json();
                        console.log('【API重试完整响应数据】:', result);
                        _readNonStreamResult(result);
                    } catch (e) { console.warn('[CoT] 重试响应解析失败:', e); }
                }
            }
            
            // === 【补丁：把被吃掉的开头补回来】 ===
            // CoT 本轮实际开启（含角色「显示思维链=打开」强制开启）且检测到闭合标签时补全
            const cotTagActive = _cotRequestOn;
            // 【修改】去掉了 !isBackground，确保后台模式也能正确补全标签
            if (cotTagActive && fullResponse && !fullResponse.trim().startsWith('<thinking>') && !fullResponse.trim().startsWith('<think>')) {
                 if (fullResponse.includes('</thinking>') || fullResponse.includes('</think>')) {
                     fullResponse = '<thinking>' + fullResponse;
                 }
            }
            // ===================================
            
            
            if (_mirrorTurn) {
                try {
                    _mirrorTurn.setCompat(true); // 非流式：整段拿到后按兼容模式加速演一遍
                    fullResponse = _mirrorTurn.feed(fullResponse) + _mirrorTurn.finish();
                    if (!String(fullResponse || '').trim()) {
                        const _fb = _mirrorTurn.fallbackText();
                        if (_fb) fullResponse = _fb;
                    }
                    await _mirrorTurn.beforeReplyRender();
                } catch (mirrorErr) { console.warn('[镜像输入框] 兼容模式解析失败', mirrorErr); }
            }
            await handleAiReplyContent(fullResponse, chat, chatId, chatType, isBackground, nativeReasoning, _mirrorTurn);
            if (_mirrorTurn) { try { _mirrorTurn.afterReplyRender(); } catch (mirrorErr) { console.warn('[镜像输入框] 轨迹保存失败', mirrorErr); } }
            notifyAltChatActivity(chat, chatType);
        }

    } catch (error) {
        const _aborted = !!(error && (error.name === 'AbortError' || (_abortCtrl && _abortCtrl.signal && _abortCtrl.signal.aborted)));
        if (_aborted) {
            console.log('[AI] 回复生成已被用户暂停/中止');
        } else if (!isBackground) showApiError(error);
        else console.error("Background Auto-Reply Error:", error);
    } finally {
        if (_replyBatchKey) {
            if (window.__mieActiveReplyBatches) {
                window.__mieActiveReplyBatches.delete(_replyBatchKey);
                if (!window.__mieActiveReplyBatches.size) {
                    try { delete window.__mieActiveReplyBatches; } catch (e) { /* ignore */ }
                }
            }
            if (window.__mieReadReplyBatches) {
                window.__mieReadReplyBatches.delete(_replyBatchKey);
                if (!window.__mieReadReplyBatches.size) {
                    try { delete window.__mieReadReplyBatches; } catch (e) { /* ignore */ }
                }
            }
        }
        if (_abortCtrl && activeReplyAbortController === _abortCtrl) activeReplyAbortController = null;
        try {
            if (_mirrorTurn && !_mirrorTurn.isDone()) _mirrorTurn.abort();
        } catch (mirrorErr) { /* 镜像输入框浮窗清理失败不影响正常回复收尾 */ }
        if (!isBackground) {
            if (window.__mieGeneratingTarget === chatType + ':' + chatId) window.__mieGeneratingTarget = '';
            isGenerating = false;
            if (typeof getReplyBtn !== 'undefined' && getReplyBtn) getReplyBtn.disabled = false;
            if (typeof regenerateBtn !== 'undefined' && regenerateBtn) regenerateBtn.disabled = false;
            if (typeof typingIndicator !== 'undefined' && typingIndicator) typingIndicator.style.display = 'none';
            // 出错/中止时兜底收掉思考轨迹的生成中占位
            try {
                if (typeof clearThoughtPending === 'function') clearThoughtPending(chatId, chatType);
            } catch (e) { /* ignore */ }
            // C（微信）模式的「对方正在输入…」也要收掉，不能出错后一直挂着
            try {
                if (window.CMode && typeof window.CMode.hideTyping === 'function') window.CMode.hideTyping();
            } catch (e) { /* ignore */ }
        }
    }
}

async function processStream(response, chat, apiType, targetChatId, targetChatType, isBackground = false, cotRequestOn = false, mirrorTurn = null, deferFinalize = false) {
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let fullResponse = "", fullReasoning = "", accumulatedChunk = "";
    let _mirrorFinished = false;
    const _appendContent = (text) => {
        if (typeof text !== 'string' || !text) return;
        if (mirrorTurn) fullResponse += mirrorTurn.feed(text);
        else fullResponse += text;
    };
    const _consumePayload = (data) => {
        const trimmed = String(data || '').trim();
        if (!trimmed || trimmed === '[DONE]') return;
        let parsed;
        try { parsed = JSON.parse(trimmed); } catch (e) { return; }
        if (!parsed) return;
        const _handleOne = (obj) => {
            if (!obj || typeof obj !== 'object') return;
            if (obj.error) {
                const _em = obj.error.message || obj.error.msg || JSON.stringify(obj.error);
                const _err = new Error('Stream API Error: ' + _em);
                throw _err;
            }
            // OpenAI / DeepSeek / 中转站流式 & 忽略 stream 直接返回的完整 JSON 都兼容
            const _choice = (obj.choices || [])[0] || {};
            const _delta = _choice.delta || _choice.message || {};
            if (typeof _delta.content === 'string') _appendContent(_delta.content);
            else if (Array.isArray(_delta.content)) {
                _delta.content.forEach(part => { if (part && typeof part.text === 'string') _appendContent(part.text); });
            }
            // === 【原生思维链】兼容各家中转站的思考字段名 ===
            // OpenAI 兼容: reasoning_content / reasoning；部分思考流: thinking_delta
            const _rDelta = _delta.reasoning_content || _delta.reasoning || _delta.thinking_delta || "";
            if (typeof _rDelta === 'string') fullReasoning += _rDelta;
            // Anthropic 原生 SSE（部分 Claude 直连中转会走这个格式）
            if (obj.type === 'content_block_delta' && obj.delta) {
                if (obj.delta.type === 'text_delta' && typeof obj.delta.text === 'string') _appendContent(obj.delta.text);
                if (obj.delta.type === 'thinking_delta' && typeof obj.delta.thinking === 'string') fullReasoning += obj.delta.thinking;
            }
        };
        if (Array.isArray(parsed)) parsed.forEach(_handleOne);
        else _handleOne(parsed);
    };
    const _consumeSSEBlock = (block) => {
        const raw = String(block || '');
        if (!raw.trim()) return;
        const dataLines = raw.split(/\r?\n/)
            .filter(line => /^data:/.test(line))
            .map(line => line.replace(/^data:\s?/, ''));
        if (!dataLines.length) return;
        _consumePayload(dataLines.join('\n'));
    };
    for (; ;) {
        const {done, value} = await reader.read();
        if (done) break;
        accumulatedChunk += decoder.decode(value, {stream: true});
        if (apiType === "openai" || apiType === "deepseek" || apiType === "claude" || apiType === "newapi") {
            const parts = accumulatedChunk.split(/\r?\n\r?\n/);
            accumulatedChunk = parts.pop();
            for (const part of parts) _consumeSSEBlock(part);
        }
    }
    accumulatedChunk += decoder.decode();
    if (apiType === "gemini") {
        try {
            const parsedStream = JSON.parse(accumulatedChunk);
            // gemini 思考内容在 part.thought 标记的段落里，正文和思考分开攒
            let _textOut = "", _thoughtOut = "";
            (Array.isArray(parsedStream) ? parsedStream : []).forEach(item => {
                const _parts = item.candidates?.[0]?.content?.parts || [];
                _parts.forEach(p => {
                    if (p.thought && typeof p.text === 'string') _thoughtOut += p.text;
                    else if (typeof p.text === 'string') _textOut += p.text;
                });
            });
            fullReasoning = _thoughtOut;
            if (mirrorTurn) {
                // Gemini 流式在结束时整段解析：按兼容模式喂给镜像输入框。
                mirrorTurn.setCompat(true);
                fullResponse = mirrorTurn.feed(_textOut) + mirrorTurn.finish();
                _mirrorFinished = true;
            } else {
                fullResponse = _textOut;
            }
        } catch (e) {
            console.error("Error parsing Gemini stream:", e, "Chunk:", accumulatedChunk);
            if (!isBackground) showToast("解析Gemini响应失败");
            return { empty: false, failed: true };
        }
    } else if (accumulatedChunk.trim()) {
        // 流结束时最后一块可能没有空行结尾；也可能是中转站无视 stream:true 直接返回了完整 JSON
        const _tail = accumulatedChunk.trim();
        if (/^data:/m.test(_tail)) _consumeSSEBlock(_tail);
        else _consumePayload(_tail);
    }
    if (mirrorTurn && !_mirrorFinished) {
        fullResponse += mirrorTurn.finish();
        _mirrorFinished = true;
    }
    if (mirrorTurn && !String(fullResponse || '').trim()) {
        const _mirrorFallback = mirrorTurn.fallbackText();
        if (_mirrorFallback) fullResponse = _mirrorFallback;
    }
    // 空回复（接口 200 但没有任何正文/思考内容）
    if (!String(fullResponse || '').trim() && !String(fullReasoning || '').trim()) {
        return { empty: true };
    }
    // === 【补丁：补全流式输出时丢失的开头标签】 ===
    // 无论前台后台，只要本轮 CoT 开启且被预填吃掉了开头，都要补回来
    const cotEnabled = !!cotRequestOn;
    // 【修改】去掉了 !isBackground，确保后台模式也能正确补全标签
    if (cotEnabled && fullResponse && !fullResponse.trim().startsWith('<thinking>') && !fullResponse.trim().startsWith('<think>')) {
         // 这里判断：如果内容里有闭合的 </thinking> 或 </think> 但开头没有 <thinking>，说明开头被 Prefill 吃掉了
         if (fullResponse.includes('</thinking>') || fullResponse.includes('</think>')) {
             fullResponse = '<thinking>' + fullResponse;
         }
    }

    // ===================
    if (deferFinalize) {
        // 用户思考工具循环：先只把原始文本交回 getAiReply，等读取/续写完成后再统一落地成聊天气泡
        return { empty: false, fullResponse, fullReasoning };
    }
    if (mirrorTurn) {
        try { await mirrorTurn.beforeReplyRender(); } catch (mirrorErr) { console.warn('[镜像输入框] 流式收尾失败', mirrorErr); }
    }
    await handleAiReplyContent(fullResponse, chat, targetChatId, targetChatType, isBackground, fullReasoning, mirrorTurn);
    if (mirrorTurn) { try { mirrorTurn.afterReplyRender(); } catch (mirrorErr) { console.warn('[镜像输入框] 轨迹保存失败', mirrorErr); } }
    notifyAltChatActivity(chat, targetChatType);
    return { empty: false, fullResponse, fullReasoning };
}

// 提取 markdown 格式的思维链（**标题** 段落 模式），返回 { thinking, response } 或 null
function extractMarkdownThinking(text) {
    if (!text) return null;
    const trimmed = text.trimStart();
    // 匹配连续的 **标题** 段落 块：每个块以 **...** 开头，后跟非空文本，以换行+下一个 ** 或连续换行结束
    const sectionRegex = /\*\*[^*\n]{2,80}\*\*\s*[^\n]+(?:\n(?!\s*\*\*[^*\n]{2,80}\*\*\s)[^\n]*)*/g;
    const sections = [];
    let match;
    let lastEnd = 0;
    const startOffset = text.length - trimmed.length;
    while ((match = sectionRegex.exec(trimmed)) !== null) {
        // 确保块之间是连续的（只间隔换行）
        if (sections.length > 0 && match.index > lastEnd + 2) break;
        sections.push(match[0]);
        lastEnd = match.index + match[0].length;
    }
    // 至少 2 个连续块才判定为思维链（避免误伤普通加粗文本）
    if (sections.length < 2) return null;
    const thinkingEnd = startOffset + lastEnd;
    // 跳过思维链后的空行
    let responseStart = thinkingEnd;
    while (responseStart < text.length && (text[responseStart] === '\n' || text[responseStart] === '\r')) {
        responseStart++;
    }
    const thinking = text.substring(startOffset, thinkingEnd).trim();
    const response = text.substring(responseStart);
    // 如果去掉思维链后剩余内容太少，可能整段都是思维链
    if (!response || response.trim().length < 5) return null;
    return { thinking, response };
}

/* 角色在聊天里写信 → 落进信箱 APP（标记可以夹在普通消息里，拆掉后剩下的照常发送） */
const CHAT_LETTER_TAG = /<letter\b([^>]*)>([\s\S]*?)<\/letter>/i;
const CHAT_LETTER_STYLE = /style\s*=\s*["']?([a-zA-Z]+)/i;
const CHAT_LETTER_ENV_STYLES = ['cream', 'midnight', 'sakura', 'emerald'];
const CHAT_LETTER_GAP_MS = 20 * 60 * 1000;
// 角色在聊天里写日记：<journal title="短标题">正文</journal> → 收进 TA 的日记本
const CHAT_DIARY_TAG = /<journal(?:\s+title=["']([^"']*)["'])?\s*>([\s\S]*?)<\/journal>/i;
const CHAT_DIARY_GAP_MS = 30 * 60 * 1000;
// 拆掉标记后若只剩空的 [名字的消息：] 外壳，这条就别上屏
function isBareAiMsg(content) {
    const t = (content || '').trim();
    const w = unwrapAiMsgWrapper(t);
    return w ? w.body.trim() === '' : t === '';
}
// 角色在聊天里递纸条：<note style="note|kraft|grid">正文</note> → 揉成纸团的气泡
const CHAT_NOTE_TAG = /^<note([^>]*)>([\s\S]*?)<\/note>$/i;
const CHAT_NOTE_STYLE = /style\s*=\s*["']?([a-zA-Z]+)/i;

function pickChatEnvelopeStyle(roleId, specified) {
    const raw = String(specified || '').trim().toLowerCase();
    const alias = { french: 'cream', wax: 'cream', gold: 'midnight', star: 'midnight', celestial: 'midnight', pink: 'sakura', washi: 'sakura', green: 'emerald', botanical: 'emerald', leaf: 'emerald' };
    const picked = CHAT_LETTER_ENV_STYLES.includes(raw) ? raw : (alias[raw] || '');
    if (picked) return picked;
    try {
        if (window.Mailbox && typeof window.Mailbox.nextEnvelopeStyle === 'function') {
            const next = window.Mailbox.nextEnvelopeStyle(roleId);
            if (CHAT_LETTER_ENV_STYLES.includes(next)) return next;
        }
    } catch (e) { /* 信箱未加载时本地轮换 */ }
    const list = (window.db && Array.isArray(db.mailboxLetters)) ? db.mailboxLetters : [];
    const last = list.find((l) => l && String(l.fromRoleId) === String(roleId) && CHAT_LETTER_ENV_STYLES.includes(l.envelopeStyle));
    const lastIdx = last ? CHAT_LETTER_ENV_STYLES.indexOf(last.envelopeStyle) : -1;
    let h = 2166136261;
    for (const ch of `${roleId}|${Date.now()}|${list.length}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    const pool = lastIdx >= 0 ? CHAT_LETTER_ENV_STYLES.filter((_, i) => i !== lastIdx) : CHAT_LETTER_ENV_STYLES;
    return pool[h % pool.length] || 'cream';
}

function createMailboxLetterFromChat(character, body, style) {
    if (!character || !window.db) return null;
    const text = String(body || '').replace(/\r\n/g, '\n').trim();
    if (!text) return null;
    if (!Array.isArray(db.mailboxLetters)) db.mailboxLetters = [];
    const roleId = String(character.id);
    const now = Date.now();
    const recent = db.mailboxLetters.find((l) => l && String(l.fromRoleId) === roleId && now - Date.parse(l.createdAt || '') < CHAT_LETTER_GAP_MS);
    if (recent) return null;
    const letter = {
        id: `mb_${now}_${Math.random().toString(36).slice(2, 8)}`,
        from: 'contact',
        to: 'self',
        fromRoleId: roleId,
        toRoleId: 'self',
        fromName: character.remarkName || character.realName || character.name || 'TA',
        toName: character.myName || '你',
        envelopeStyle: pickChatEnvelopeStyle(roleId, style),
        content: text.slice(0, 4000),
        createdAt: new Date(now).toISOString(),
        readAt: null,
        reply: null,
        allowReply: true,
        hidden: false,
        purgeAt: null,
        isUnlocked: true,
        fromChat: true
    };
    db.mailboxLetters.unshift(letter);
    try { if (typeof saveData === 'function') saveData(); } catch (e) { /* 保存失败也先放进内存 */ }
    const box = document.getElementById('mailbox-screen');
    if (box && box.classList.contains('active') && window.Mailbox && typeof window.Mailbox.render === 'function') window.Mailbox.render();
    return letter;
}

/* 角色在聊天里写日记 → 收进 TA 的日记本（chat.roleDiaries，日记与总结分家，不进总结页） */
function createJournalFromChat(character, rawTitle, body) {
    if (!character || !window.db) return null;
    const text = String(body || '').replace(/\r\n/g, '\n').trim().slice(0, 4000);
    if (!text) return null;
    const now = Date.now();
    if (!Array.isArray(character.roleDiaries)) character.roleDiaries = [];
    const tooSoon = character.roleDiaries.some(j => j && now - Number(j.createdAt || 0) < CHAT_DIARY_GAP_MS);
    if (tooSoon) return null;
    const d = new Date(now);
    const title = String(rawTitle || '').trim().slice(0, 30) || `${d.getMonth() + 1}月${d.getDate()}日`;
    const entry = {
        id: `journal_${now}`,
        range: { start: 0, end: 0 },
        startMessageId: null,
        endMessageId: null,
        title,
        content: text,
        createdAt: now,
        chatId: character.id,
        chatType: 'private',
        isFavorited: false,
        manual: true,
        fromChat: true
    };
    character.roleDiaries.push(entry);
    try { if (typeof saveData === 'function') saveData(); } catch (e) { /* 保存失败也先留在内存 */ }
    const screen = document.getElementById('memory-journal-screen');
    if (screen && screen.classList.contains('active') && typeof renderJournalList === 'function') renderJournalList();
    return entry;
}

// ===== 角色唱歌（海绵音乐）：AI 回复里的 [xx想唱：歌名|歌手] → 后台录制 → 歌曲卡片落进聊天 =====
function startAiSing(chat, targetChatId, targetChatType, rawQuery) {
    if (!window.Haimian || typeof window.Haimian.singForChat !== 'function' || targetChatType !== 'private') return;
    const charName = chat.remarkName || chat.realName || chat.name || 'TA';
    const title = String(rawQuery || '').split(/[|｜]/)[0].trim();
    if (!title) return;
    const notice = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        role: 'system',
        content: `[system-display:${charName}正在录制《${title}》…]`,
        timestamp: Date.now(),
        isContextDisabled: true
    };
    chat.history.push(notice);
    if (typeof addMessageBubble === 'function') addMessageBubble(notice, targetChatId, targetChatType);
    const env = {
        chatId: targetChatId,
        charId: targetChatId,
        charName: charName,
        sendSong(content, song) {
            const message = {
                id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                role: 'assistant',
                type: 'song',
                content: content,
                parts: [{ type: 'text', text: content }],
                song: song,
                timestamp: Date.now()
            };
            chat.history.push(message);
            if (typeof addMessageBubble === 'function') addMessageBubble(message, targetChatId, targetChatType);
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* 忽略 */ } }
            if (typeof renderChatList === 'function') renderChatList();
        }
    };
    window.Haimian.singForChat(env, rawQuery)
        .then(() => { if (typeof showToast === 'function') showToast('《' + title + '》唱好啦 🎵'); })
        .catch(err => {
            console.warn('[Haimian] AI唱歌失败:', err);
            const failNotice = {
                id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                role: 'system',
                content: `[system-display:《${title}》没唱成：${String((err && err.message) || err).slice(0, 80)}]`,
                timestamp: Date.now(),
                isContextDisabled: true
            };
            chat.history.push(failNotice);
            if (typeof addMessageBubble === 'function') addMessageBubble(failNotice, targetChatId, targetChatType);
        });
}

// ===== 自定义回复条数：客户端硬约束（模型不遵守提示词时兜底生效） =====
// 解析 [名字的消息：正文] 包装；不匹配返回 null
function unwrapAiMsgWrapper(content) {
    const m = (content || '').trim().match(/^\[([^：\[\]]{1,30}?)的消息[：:]([\s\S]*)\]$/);
    return m ? { name: m[1], body: m[2] } : null;
}
// 按句末标点/换行拆句
function splitSentencesForReply(text) {
    const out = []; let buf = '';
    for (const ch of text) {
        buf += ch;
        if ('。！？!?…\n'.includes(ch)) { out.push(buf); buf = ''; }
    }
    if (buf.trim()) out.push(buf);
    return out.filter(s => s.trim());
}
function clampReplyCountToRange(messages, chat) {
    if (!chat || !chat.replyCountEnabled || !Array.isArray(messages) || messages.length === 0) return messages;
    let min = parseInt(chat.replyCountMin, 10) || 3;
    let max = parseInt(chat.replyCountMax, 10) || 8;
    if (min < 1) min = 1;
    if (max < min) max = min;
    let items = messages.filter(m => (m.content || '').trim() !== '');
    if (items.length === 0) return items;

    // —— 超上限：从末尾挑多余的「普通文本消息」，并入保留的最后一条普通消息（内容不丢） ——
    if (items.length > max) {
        let need = items.length - max;
        const overflow = []; const kept = [];
        for (let i = items.length - 1; i >= 0; i--) {
            const w = unwrapAiMsgWrapper(items[i].content);
            const plain = w && !/[<\[]/.test(w.body);
            if (need > 0 && plain) { overflow.unshift(items[i]); need--; }
            else kept.unshift(items[i]);
        }
        if (overflow.length) {
            const texts = overflow.map(it => {
                const w = unwrapAiMsgWrapper(it.content);
                return (w ? w.body : it.content).trim();
            }).filter(Boolean);
            if (texts.length) {
                let tIdx = -1;
                for (let i = kept.length - 1; i >= 0; i--) {
                    if (unwrapAiMsgWrapper(kept[i].content)) { tIdx = i; break; }
                }
                if (tIdx !== -1) {
                    const tw = unwrapAiMsgWrapper(kept[tIdx].content);
                    kept[tIdx].content = `[${tw.name}的消息：${tw.body.trim()}\n${texts.join('\n')}]`;
                } else {
                    const name = (unwrapAiMsgWrapper(overflow[0].content) || {}).name || 'unknown';
                    kept.push({ type: 'text', content: `[${name}的消息：${texts.join('\n')}]` });
                }
                items = kept;
                console.log(`[回复条数] 超出上限，已把 ${overflow.length} 条并入最后一条普通消息`);
            }
        }
    }

    // —— 不足下限：把最长的普通文本消息按句子拆成多条补齐 ——
    let guard = 24;
    while (items.length < min && guard-- > 0) {
        let bestIdx = -1, bestLen = 0, bestW = null;
        for (let i = 0; i < items.length; i++) {
            const w = unwrapAiMsgWrapper(items[i].content);
            if (!w || /[<\[]/.test(w.body)) continue;      // 含标签/指令的不拆
            if (splitSentencesForReply(w.body).length < 2) continue;
            if (w.body.length > bestLen) { bestLen = w.body.length; bestIdx = i; bestW = w; }
        }
        if (bestIdx === -1) break;
        const sc = splitSentencesForReply(bestW.body);
        const half = Math.max(1, Math.round(sc.length / 2));
        const partA = sc.slice(0, half).join('').trim();
        const partB = sc.slice(half).join('').trim();
        if (!partA || !partB) break;
        const orig = items[bestIdx];
        const a = Object.assign({}, orig, { content: `[${bestW.name}的消息：${partA}]` });
        const b = { type: orig.type, content: `[${bestW.name}的消息：${partB}]` };
        items.splice(bestIdx, 1, a, b);
        console.log(`[回复条数] 不足下限，已把一条长消息按句拆分为两条`);
    }
    return items;
}

// 状态栏节流计数：一「次回复」= 点一次按钮触发的那连着几条气泡，整轮只算 1 次
function csStatusReplyRoundsSince(history) {
    let rounds = 0;
    let inRound = false;
    const hist = history || [];
    for (let i = hist.length - 1; i >= 0; i--) {
        const hm = hist[i];
        if (hm.isStatusUpdate) break;
        if (hm.role === 'assistant' && !hm.isThinking) {
            if (!inRound) { inRound = true; rounds++; }
        } else if (hm.role !== 'assistant') {
            inRound = false;
        }
    }
    return rounds;
}

// 状态栏节奏判定：0 = 不生成；没出过状态时先放行一次，之后每 limit 次回复才允许再更新
function csStatusAllowed(char, history) {
    const sp = char && char.statusPanel;
    if (!sp) return false;
    const limit = sp.historyLimit !== undefined ? sp.historyLimit : 3;
    if (!(limit > 0)) return false;
    const everHadStatus = Array.isArray(sp.history) && sp.history.length > 0;
    return everHadStatus ? csStatusReplyRoundsSince(history) >= limit : true;
}

// 思维链消息最多保留最近 50 条，超出部分裁掉（chat_ai 内多处以同样逻辑清理，统一收口）
function pruneThinkingMsgs(chat) {
    const maxThinkingMsgs = 50;
    let count = 0;
    const idsToRemove = new Set();
    for (let i = chat.history.length - 1; i >= 0; i--) {
        if (chat.history[i].isThinking) {
            count++;
            if (count > maxThinkingMsgs) idsToRemove.add(chat.history[i].id);
        }
    }
    if (idsToRemove.size > 0) chat.history = chat.history.filter(m => !idsToRemove.has(m.id));
}

async function handleAiReplyContent(fullResponse, chat, targetChatId, targetChatType, isBackground = false, nativeReasoning = "", mirrorTurn = null) {
    /* 生成途中被删好友：这一轮还没落地的回复直接作废，不能事后再冒出来 */
    if (targetChatType === 'private' && chat && chat.friendRemoved) {
        if (typeof endThoughtPending === 'function') { try { endThoughtPending(targetChatId, targetChatType); } catch (e) { } }
        return;
    }
    /* 兜底：不管走哪条链路，镜像输入框的协议区块都不能进正常消息/触发器 */
    if (window.MieMirrorTyping && typeof window.MieMirrorTyping.stripResidual === 'function') {
        try { fullResponse = window.MieMirrorTyping.stripResidual(fullResponse); } catch (e) { /* 解析失败时保留原文 */ }
    }
    /* 用户思考：工具调用标记/存在标记精确回声都不能进正文、存档或历史回放 */
    if (window.MieUserThought && typeof window.MieUserThought.sanitizeAssistantOutput === 'function') {
        try { fullResponse = window.MieUserThought.sanitizeAssistantOutput(fullResponse); } catch (e) { /* 忽略 */ }
    }
    const rawResponse = fullResponse;

    // 思考轨迹样式：正文响应已返回，先停表拿走生成中占位，记录真实耗时给下面的思考消息
    let _thoughtElapsedMs = 0;
    if (!isBackground && typeof endThoughtPending === 'function') {
        try {
            _thoughtElapsedMs = endThoughtPending(targetChatId, targetChatType) || 0;
        } catch (e) {
            _thoughtElapsedMs = 0;
        }
    }

    /* 预设 App「触发器规则」：角色回复后 —— 改变量；要注入的提示词留到下一次请求 */
    if (window.PresetTriggers && chat) {
        try {
            const _t = window.PresetTriggers.fire(
                chat, chat, targetChatType === 'group' ? 'online_group' : 'online_solo', 'afterReply',
                { aiReply: String(rawResponse || ''), userMessage: '', messageCount: (chat.history || []).length }
            );
            if (_t) {
                if (_t.systemInjections.length) {
                    chat.pendingTriggerInject = (chat.pendingTriggerInject || []).concat(_t.systemInjections);
                    if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
                }
                console.log('[触发器] 回复后命中:', _t.fired.join(', '));
            }
        } catch (e) { console.warn('[触发器] 回复后执行失败', e); }
    }
    // 情侣空间邀请：识别 <couple-accept> / <couple-decline>，定关系并摘掉标签
    if (window.CoupleSpace && typeof window.CoupleSpace.onReply === 'function' && targetChatType === 'private') {
        fullResponse = window.CoupleSpace.onReply(fullResponse, chat, targetChatType);
    }
    // 不明液体：解析【不明液体:数值】驱动进度条，标记从展示文本剔除
    if (window.GlassBar && typeof window.GlassBar.onReply === 'function' && targetChatType === 'private') {
        fullResponse = window.GlassBar.onReply(fullResponse, chat);
    }
    /* 线下邀请函：TA 答应用 [赴约接受]，拒绝用 [赴约婉拒]；摘掉标记并更新卡片状态 */
    if (fullResponse && targetChatType === 'private' && chat) {
        const accRe = /\[赴约接受\]/;
        const decRe = /\[赴约婉拒\]/;
        if (accRe.test(fullResponse) || decRe.test(fullResponse)) {
            const accepted = accRe.test(fullResponse);
            fullResponse = fullResponse.replace(accRe, '').replace(decRe, '');
            if (window.MieTmoment && window.MieTmoment.markInviteReply) {
                window.MieTmoment.markInviteReply(chat.id, accepted);
            }
        }
    }
    /* 拉黑我：TA 真的被惹毛时输出 [拉黑我:原因]，摘掉标签并落一条拉黑 */
    if (fullResponse && targetChatType === 'private' && chat) {
        const blockMatch = fullResponse.match(/\[拉黑我[:：]\s*([^\[\]]{0,60})\]/);
        if (blockMatch) {
            fullResponse = fullResponse.replace(blockMatch[0], '');
            if (chat.allowBlockMe !== false && !chat.blockedByChar) {
                chat.blockedByChar = true;
                chat.blockedByCharAt = Date.now();
                chat.blockedByCharReason = (blockMatch[1] || '').trim();
                if (typeof saveData === 'function') { try { await saveData(); } catch (e) { } }
                if (typeof renderChatList === 'function') renderChatList();
                if (typeof renderCharBlockBanner === 'function') renderCharBlockBanner(chat);
            }
        }
    }
    /* 小号申请（跟正常回复搭车）：模型在回复末尾带出的隐藏 [小号申请：{...}]，摘掉并转成排期，不额外调模型 */
    if (fullResponse && targetChatType === 'private' && chat && window.MieAlts && typeof window.MieAlts.consumeInlineAltTag === 'function') {
        try { fullResponse = window.MieAlts.consumeInlineAltTag(chat, fullResponse); } catch (e) { console.warn('[小号] 内联申请解析失败', e); }
    }
    // === 【原生思维链】推理模型经 API 直接返回的思考流（reasoning_content / gemini thought）===
    // 优先级高于 <thinking> 标签：有原生思考时，正文里残留的思考标签视为重复内容直接剔除
    const nativeReasonText = String(nativeReasoning || '').trim();
    if (nativeReasonText && chat && Array.isArray(chat.history)) {
        fullResponse = String(fullResponse || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '');
        const nativeThinkingMsg = {
            id: `msg_${Date.now()}_${Math.random()}`,
            role: 'assistant',
            content: `<thinking>\n${nativeReasonText}\n</thinking>`,
            reasoning: nativeReasonText, // 原文另存一份，渲染面板优先用它
            timestamp: Date.now(),
            isThinking: true,
            isContextDisabled: true,
            thinkDurationMs: _thoughtElapsedMs
        };
        chat.history.push(nativeThinkingMsg);
        pruneThinkingMsgs(chat);
        addMessageBubble(nativeThinkingMsg, targetChatId, targetChatType);
    }

    // === 【兜底】推理模型只输出了原生思考、没有正文：提示而不是无声无息 ===
    if (nativeReasonText && !String(fullResponse || '').trim()) {
        try { await saveData(); } catch (e) { }
        if (typeof renderChatList === 'function') renderChatList();
        console.warn('【思维链兜底】AI 只输出了原生思考（reasoning）但没有正文，已保留思维链并跳过本次回复。');
        if (!isBackground) showToast('这次只收到思考过程，没有正文回复（可重试或换个模型）');
        return;
    }

    // === 【兜底】接口 200 但正文、原生思考全空：明确提示，不再无声无息 ===
    if (!String(fullResponse || '').trim() && !nativeReasonText) {
        console.warn('【空回复兜底】AI 返回了空内容（无正文、无思考）');
        if (!isBackground) showToast('AI 返回了空回复，请重试或检查模型/接口');
        return;
    }

    if (fullResponse) {
        // 0. 统一 <think> 标签为 <thinking>（部分模型输出 <think> 而非 <thinking>）
        fullResponse = fullResponse.replace(/<think>([\s\S]*?)<\/think>/g, '<thinking>$1</thinking>');
        fullResponse = fullResponse.replace(/^<think>([\s\S]*)$/g, '<thinking>$1</thinking>');

        // 1. 移除 [incipere] 标签
        fullResponse = fullResponse.replace(/\[incipere\]/g, "");

        // 2. 捕获并分离 <thinking> 内容
        const lastThinkingIndex = fullResponse.lastIndexOf('</thinking>');
        if (lastThinkingIndex !== -1) {
            // 截取从开头到最后一个 </thinking> 的所有内容（包括标签本身）
            const thinkingContent = fullResponse.substring(0, lastThinkingIndex + 11); // 11 是 '</thinking>'.length
            
            // 创建思考过程消息对象
            const thinkingMsg = {
                id: `msg_${Date.now()}_${Math.random()}`,
                role: 'assistant',
                content: thinkingContent,
                timestamp: Date.now(),
                isThinking: true,
                isContextDisabled: true, // 【关键】标记为不进入上下文
                thinkDurationMs: _thoughtElapsedMs
            };
            
            // 存入历史记录
            chat.history.push(thinkingMsg);

            // 【新增】清理旧的思维链消息，仅保留最近 50 条
            const maxThinkingMsgs = 50;
            let thinkingCount = 0;
            const idsToRemove = new Set();
            // 从后往前遍历，保留最近的 50 个，其他的标记为待删除
            for (let i = chat.history.length - 1; i >= 0; i--) {
                if (chat.history[i].isThinking) {
                    thinkingCount++;
                    if (thinkingCount > maxThinkingMsgs) {
                        idsToRemove.add(chat.history[i].id);
                    }
                }
            }
            if (idsToRemove.size > 0) {
                chat.history = chat.history.filter(m => !idsToRemove.has(m.id));
            }
            
            // 添加到界面气泡（由于 regex 设置，会被隐藏，仅 Debug 模式可见）
            addMessageBubble(thinkingMsg, targetChatId, targetChatType);
            
            // 从即将显示的文本中移除思考内容
            fullResponse = fullResponse.substring(lastThinkingIndex + 11);
        }

        // 2a. 捕获并分离方括号内心旁白 [[THOUGHT:...]]（角色专属思维链）
        // 支持多个标记、全/半角冒号；未闭合标记按教程丢弃剩余内容，防止思考泄进正文气泡
        if (typeof splitThoughtMarkers === 'function' && /\[\[\s*THOUGHT\s*[:：]/i.test(fullResponse)) {
            const thoughtResult = splitThoughtMarkers(fullResponse);
            if (thoughtResult.thoughts.length) {
                const thoughtText = thoughtResult.thoughts.join('\n\n').trim();
                const bracketThinkingMsg = {
                    id: `msg_${Date.now()}_${Math.random()}`,
                    role: 'assistant',
                    content: `<thinking>\n${thoughtText}\n</thinking>`,
                    reasoning: thoughtText,
                    timestamp: Date.now(),
                    isThinking: true,
                    isContextDisabled: true, // 【关键】标记为不进入上下文
                    thinkDurationMs: _thoughtElapsedMs
                };
                chat.history.push(bracketThinkingMsg);
                pruneThinkingMsgs(chat);
                addMessageBubble(bracketThinkingMsg, targetChatId, targetChatType);
            }
            if (thoughtResult.thoughts.length || thoughtResult.reply.trim() !== String(fullResponse).trim()) {
                fullResponse = thoughtResult.reply;
            }
        }

        // 2a-2. 未闭合的 <thinking>/<think> 兜底：标签到结尾都算思考，绝不把半截思考漏进正文
        const openThinkMatch = fullResponse.match(/<(?:thinking|think)>/i);
        if (openThinkMatch) {
            const openEnd = openThinkMatch.index + openThinkMatch[0].length;
            const tailThought = fullResponse.slice(openEnd).replace(/<\/(?:thinking|think)>\s*$/i, '').trim();
            fullResponse = fullResponse.slice(0, openThinkMatch.index).trim();
            if (tailThought) {
                const unclosedThinkingMsg = {
                    id: `msg_${Date.now()}_${Math.random()}`,
                    role: 'assistant',
                    content: `<thinking>\n${tailThought}\n</thinking>`,
                    reasoning: tailThought,
                    timestamp: Date.now(),
                    isThinking: true,
                    isContextDisabled: true,
                    thinkDurationMs: _thoughtElapsedMs
                };
                chat.history.push(unclosedThinkingMsg);
                pruneThinkingMsgs(chat);
                addMessageBubble(unclosedThinkingMsg, targetChatId, targetChatType);
            }
        }

        // 2b. 捕获并分离 markdown 格式的思维链（Gemini 等模型输出 **标题** 段落 格式）
        const mdThinkingResult = extractMarkdownThinking(fullResponse);
        if (mdThinkingResult) {
            const thinkingMsg = {
                id: `msg_${Date.now()}_${Math.random()}`,
                role: 'assistant',
                content: mdThinkingResult.thinking,
                timestamp: Date.now(),
                isThinking: true,
                isContextDisabled: true,
                thinkDurationMs: _thoughtElapsedMs
            };
            chat.history.push(thinkingMsg);

            const maxThinkingMsgs = 50;
            let thinkingCount = 0;
            const idsToRemove = new Set();
            for (let i = chat.history.length - 1; i >= 0; i--) {
                if (chat.history[i].isThinking) {
                    thinkingCount++;
                    if (thinkingCount > maxThinkingMsgs) {
                        idsToRemove.add(chat.history[i].id);
                    }
                }
            }
            if (idsToRemove.size > 0) {
                chat.history = chat.history.filter(m => !idsToRemove.has(m.id));
            }

            addMessageBubble(thinkingMsg, targetChatId, targetChatType);
            fullResponse = mdThinkingResult.response;
        }

        // === 【兜底】模型只输出了思考、没有正文：给出提示，避免无声无息 ===
        if (!fullResponse || !fullResponse.trim()) {
            try { await saveData(); } catch (e) { }
            if (typeof renderChatList === 'function') renderChatList();
            console.warn('【思维链兜底】AI 只输出了思考过程但没有正文，已保留思维链消息并跳过本次回复。');
            if (!isBackground) showToast('这次只收到思考过程，没有正文回复（可重试或换个模型）');
            return;
        }

        // --- 收藏库·keepsake：识别 AI 回复里的 ⟪封存⟫⟪泡⟫⟪前情⟫ 标记，替 ta 落库并擦掉标记 ---
        if (window.Keepsake && targetChatType === 'private') {
            try {
                fullResponse = await window.Keepsake.runMarks(fullResponse, chat);
            } catch (ksErr) { console.warn('[Keepsake] runMarks 失败，原文继续:', ksErr); }
        }

        // --- 朋友圈指令解析 ---
        const momentPostWithImageRegex = /\[(.*?)\s*发布了一条带图动态[：:](.*?)\|([\s\S]+?)\]/;
        const momentPostRegex = /\[(.*?)\s*发布了一条动态[：:]([\s\S]+?)\]/;
        const momentPrivatePostWithImageRegex = /\[(.*?)\s*发布了一条私密带图动态[：:](.*?)\|([\s\S]+?)\]/;
        const momentPrivatePostRegex = /\[(.*?)\s*发布了一条私密动态[：:]([\s\S]+?)\]/;
        const momentCommentRegex = /\[(.*?)\s*(?:评论了|回复了)\s*(.*?)(?:(?:的|在)动态["“'‘](.*?)["”'’])?(?:下的评论)?[：:]\s*([\s\S]+?)\]/;
        const momentSignatureRegex = /\[(.*?)\s*更新了个性签名[：:]([\s\S]+?)\]/;

        let momentPostWithImageMatch, momentPostMatch, momentPrivatePostWithImageMatch, momentPrivatePostMatch, momentCommentMatch, momentSignatureMatch;

        // 动态落地：记进本聊天档案 →（公开才）冒一句系统提示 → 推进全局动态页
        const landMoment = (author, momentContent, isPrivate, imageDesc) => {
            if (!chat.moments) chat.moments = [];
            const record = {
                id: `moment_${Date.now()}`,
                author: author,
                content: momentContent,
                timestamp: Date.now(),
                isPrivate: !!isPrivate,
                likes: [],
                comments: []
            };
            if (imageDesc) record.imageDescription = imageDesc;
            chat.moments.unshift(record);

            if (!isPrivate) {
                const notificationMsg = {
                    id: `msg_${Date.now()}_${Math.random()}`,
                    role: 'system',
                    content: `[system-display:您关注的 ${author} 发布了新动态]`,
                    timestamp: Date.now(),
                    isContextDisabled: true
                };
                chat.history.push(notificationMsg);
                addMessageBubble(notificationMsg, targetChatId, targetChatType);
            }

            pushMomentToCommunity(chat, author, momentContent, null, isPrivate ? 'private' : 'public', imageDesc || '');
        };
        
        // --- 状态栏块整块保护：先摘出来，拆完气泡后再作为独立一条放回 ---
        let heldStatusBlocks = [];
        if (targetChatType === 'private' && typeof holdStatusBlocks === 'function') {
            const statusChar = db.characters.find(c => c.id === targetChatId) || chat;
            const held = holdStatusBlocks(statusChar, fullResponse);
            if (held.blocks.length) {
                heldStatusBlocks = [held.blocks[held.blocks.length - 1]];
                fullResponse = held.text;
            }
        }

        let messagesToProcess = getMixedContent(fullResponse).filter(item => item.content.trim() !== '');
        let remainingMessages = [];

        for (const item of messagesToProcess) {
            if (item.content && item.content.indexOf('颜文字') >= 0 && window.ChatKaomoji && typeof window.ChatKaomoji.resolveMarkers === 'function') {
                try {
                    item.content = window.ChatKaomoji.resolveMarkers(item.content, chat);
                    if (isBareAiMsg(item.content)) continue;
                } catch (e) { /* ignore */ }
            }
            if (targetChatType === 'group' && window.GroupActivities && typeof window.GroupActivities.consumeAiMarkers === 'function') {
                try {
                    item.content = window.GroupActivities.consumeAiMarkers(chat, item.content);
                    if (!String(item.content || '').trim()) continue;
                } catch (e) { /* ignore */ }
            }
            const content = item.content.trim();
            momentPostWithImageMatch = content.match(momentPostWithImageRegex);
            momentPostMatch = content.match(momentPostRegex);
            momentPrivatePostWithImageMatch = content.match(momentPrivatePostWithImageRegex);
            momentPrivatePostMatch = content.match(momentPrivatePostRegex);
            momentCommentMatch = content.match(momentCommentRegex);
            momentSignatureMatch = content.match(momentSignatureRegex);

            let isMomentAction = false;

            if (momentPostWithImageMatch) {
                isMomentAction = true;
                landMoment(momentPostWithImageMatch[1].trim(), momentPostWithImageMatch[3].trim(), false, momentPostWithImageMatch[2].trim());
            }
            else if (momentPrivatePostWithImageMatch) {
                isMomentAction = true;
                landMoment(momentPrivatePostWithImageMatch[1].trim(), momentPrivatePostWithImageMatch[3].trim(), true, momentPrivatePostWithImageMatch[2].trim());
            }
            else if (momentPostMatch) {
                isMomentAction = true;
                landMoment(momentPostMatch[1].trim(), momentPostMatch[2].trim(), false);
            }
            else if (momentPrivatePostMatch) {
                isMomentAction = true;
                landMoment(momentPrivatePostMatch[1].trim(), momentPrivatePostMatch[2].trim(), true);
            }
            else if (momentCommentMatch) {
                isMomentAction = true;
                const commenter = momentCommentMatch[1].trim();
                const commentedOn = momentCommentMatch[2].trim();
                const momentSnippet = momentCommentMatch[3] ? momentCommentMatch[3].trim() : null;
                const commentContent = momentCommentMatch[4].trim();

                // 先落到真实动态：评论会真的出现在朋友圈/动态 APP 里
                let landedOnReal = false;
                if (chat.momentsEnabled !== false && commentContent && typeof communityFindMoment === 'function') {
                    const realMoment = communityFindMoment(momentSnippet, commentedOn, targetChatType === 'private' ? chat.id : null);
                    if (realMoment) {
                        const selfNames = [chat.realName, chat.name, chat.remarkName].filter(Boolean);
                        const isSelf = commenter === '我' || selfNames.some(n => commenter === n || commenter.includes(n) || n.includes(commenter));
                        const authorDisplay = isSelf
                            ? ((chat.remarkName && chat.remarkName.trim()) || chat.realName || chat.name)
                            : commenter;
                        const replyTo = content.includes('回复了') && commentedOn && commentedOn !== authorDisplay ? commentedOn : null;
                        landedOnReal = await communityAddMomentComment(realMoment, authorDisplay, commentContent, replyTo);
                        if (landedOnReal) {
                            const noticeMsg = {
                                id: `msg_${Date.now()}_${Math.random()}`,
                                role: 'system',
                                content: `[system-display:${authorDisplay}评论了${realMoment.authorName}的动态]`,
                                timestamp: Date.now(),
                                isContextDisabled: true
                            };
                            chat.history.push(noticeMsg);
                            addMessageBubble(noticeMsg, targetChatId, targetChatType);
                        }
                    }
                }

                if (!landedOnReal && chat.moments && chat.moments.length > 0) {
                    let targetMoment = null;
                    if (momentSnippet) {
                        targetMoment = chat.moments.find(m => m.content.includes(momentSnippet));
                    }
                    if (!targetMoment) {
                        targetMoment = chat.moments.sort((a, b) => b.timestamp - a.timestamp)[0];
                    }

                    if (targetMoment) {
                        if (!targetMoment.comments) targetMoment.comments = [];
                        const newComment = {
                            id: `comment_${Date.now()}`,
                            author: commenter,
                            content: commentContent,
                            timestamp: Date.now()
                        };
                        const isReplyToComment = content.includes('回复了') && content.includes('下的评论');
                        if (isReplyToComment || (commentedOn !== chat.realName && commentedOn !== '自己')) {
                             newComment.replyTo = commentedOn;
                        }
                        targetMoment.comments.push(newComment);
                        if (commentedOn === chat.myName || commentedOn === '你') {
                            const notificationMsg = {
                                id: `msg_${Date.now()}_${Math.random()}`,
                                role: 'system',
                                content: `[system-display:您在${chat.realName}的动态下的评论被回复了]`,
                                timestamp: Date.now(),
                                isContextDisabled: true
                            };
                            chat.history.push(notificationMsg);
                            addMessageBubble(notificationMsg, targetChatId, targetChatType);
                        }
                    }
                }
            }
            else if (momentSignatureMatch) {
                isMomentAction = true;
                const newSignature = momentSignatureMatch[2].trim();
                chat.momentsSignature = newSignature;
                
                if (document.getElementById('moments-screen').classList.contains('active')) {
                    renderMomentsScreen();
                }
            }

            if (isMomentAction) {
                const originalCmdMsg = {
                    id: `msg_${Date.now()}_${Math.random()}`,
                    role: 'assistant',
                    content: content,
                    timestamp: Date.now(),
                    isContextDisabled: false
                };
                chat.history.push(originalCmdMsg);
                addMessageBubble(originalCmdMsg, targetChatId, targetChatType);
            } else {
                remainingMessages.push(item);
            }
        }
        
        fullResponse = remainingMessages.map(item => item.content).join('\n');
        // --- 朋友圈指令解析结束 ---

        // 聊天预设正则（作用于AI回复）
        if (typeof applyChatPresetRegex === 'function') {
            fullResponse = applyChatPresetRegex(fullResponse, chat, 'ai');
        }

        // 炼金术正则（可作用于AI回复入库前；显示期还会再跑一遍，这里只处理勾了「发 AI 前」的）
        if (window.Alchemy && typeof window.Alchemy.applyText === 'function') {
            try { fullResponse = window.Alchemy.applyText(fullResponse, 'prompt', 'ai', chat); }
            catch (e) { console.warn('[炼金术] 回复处理失败', e); }
        }

        // --- 红包结算逻辑 ---
        const redPacketMsg = [...chat.history].reverse().find(m => m.type === 'red-packet' && !m.isRevealed && !m.keepUnrevealed);
        if (redPacketMsg) {
            redPacketMsg.isRevealed = true;
            // 触发重新渲染红包消息
            setTimeout(() => {
                if (currentChatId === chat.id) {
                    renderMessages(false, false);
                }
            }, 500);
        }

        const receiveSound = (chat.charSoundEnabled && chat.charReceiveSound) ? chat.charReceiveSound : db.globalReceiveSound;
        if (receiveSound) {
            playSound(receiveSound);
        }
        // ... 后续代码保持不变 ...
        console.log('【AI原始返回内容】:', rawResponse);
        let cleanedResponse = fullResponse.replace(/^\[system:.*?\]\s*/, '').replace(/^\(时间:.*?\)\s*/, '');
        const trimmedResponse = cleanedResponse.trim();
        let messages;

        if (trimmedResponse.startsWith('<') && trimmedResponse.endsWith('>')) {
            messages = [{ type: 'html', content: trimmedResponse }];
        } else {
            messages = getMixedContent(fullResponse).filter(item => item.content.trim() !== '');
            // 先把【雾】标记拆成 message.dust，剩下的正文照常走后续正则
            const stardustAllowed = targetChatType !== 'private' || chat.stardustEnabled !== false;
            messages.forEach(item => stardustExtractFromItem(item, stardustAllowed));
            // 自定义回复条数：客户端兜底强制生效（模型不遵守提示词时在这里裁切）
            if (targetChatType === 'private') {
                messages = clampReplyCountToRange(messages, chat);
            }
        }

        // 状态栏块整块放回：放在拆条与条数裁切之后，保证它只作为最后一条「状态更新」被解析
        if (heldStatusBlocks.length) {
            messages = messages.concat(heldStatusBlocks.map(b => ({ type: 'text', content: b })));
        }

        let firstMessageProcessed = false;
        let mirrorBubbleIndex = 0;

        // 给角色抽：这轮已经替 TA 抽好了牌。若模型没按要求写 [抽卡:卡池] 标记，也把牌直接发出来，不能吞掉
        if (targetChatType === 'private' && chat && window.CardDraw && typeof window.CardDraw.hasPendingDraw === 'function' && window.CardDraw.hasPendingDraw(chat)) {
            const hasCardMarker = /\[抽卡[:：]\s*([^\[\]|：]{1,30}?)(?:[|｜]\s*([^\[\]]{0,80}))?\]/.test(fullResponse || '');
            if (!hasCardMarker) {
                const pendingDraw = window.CardDraw.takePendingDraw(chat);
                if (pendingDraw) {
                    const cardsMsg = {
                        id: `msg_${Date.now()}_${Math.random()}`,
                        role: 'assistant',
                        content: window.CardDraw.cardsMarkup([pendingDraw], 'assistant'),
                        draws: [JSON.parse(JSON.stringify(pendingDraw))],
                        isCardDraw: true,
                        timestamp: Date.now()
                    };
                    chat.history.push(cardsMsg);
                    addMessageBubble(cardsMsg, targetChatId, targetChatType);
                }
            }
        }

        for (const item of messages) {
            // 拍一拍（仅 WECHAT 模式）：[拍一拍后缀:xxx] 改自己被拍后缀；[拍一拍] 回拍对方
            if (targetChatType === 'private' && window.ChatPat && typeof window.ChatPat.onReplyItem === 'function') {
                try {
                    if (window.ChatPat.onReplyItem(item, chat, targetChatId, targetChatType)) continue;
                } catch (e) { console.warn('[拍一拍] 解析失败', e); }
            }
            // 群管理员根据聊天内容自发修改群公告（仅 PHONE 模式）：指令本身不上屏，由系统替换公告并写入系统提示
            if (targetChatType === 'group' && typeof window.parseGroupNoticeUpdateCommand === 'function') {
                const noticeCmd = window.parseGroupNoticeUpdateCommand(item.content);
                if (noticeCmd) {
                    try {
                        const noticeRes = (typeof window.applyGroupNoticeUpdateCommand === 'function')
                            ? window.applyGroupNoticeUpdateCommand(chat, noticeCmd.senderName, noticeCmd.content)
                            : null;
                        if (noticeRes && noticeRes.ok) {
                            if (typeof addMessageBubble === 'function') addMessageBubble(noticeRes.message, targetChatId, targetChatType);
                            if (typeof renderGroupNoticeBanner === 'function' && currentChatId === chat.id) renderGroupNoticeBanner(chat);
                        }
                    } catch (e) { console.warn('[群公告] 自动更新失败', e); }
                    continue;
                }
            }
            // 群管理员根据聊天内容自发禁言/踢人（仅 PHONE 模式）：指令不上屏，由系统执行并写入系统提示
            if (targetChatType === 'group' && typeof window.parseGroupAdminMuteCommand === 'function') {
                const adminMuteCmd = window.parseGroupAdminMuteCommand(item.content);
                if (adminMuteCmd) {
                    try {
                        const adminMuteRes = (typeof window.applyGroupAdminMuteCommand === 'function')
                            ? window.applyGroupAdminMuteCommand(chat, adminMuteCmd.adminName, adminMuteCmd.targetName, adminMuteCmd.duration)
                            : null;
                        if (adminMuteRes && adminMuteRes.ok) {
                            if (typeof addMessageBubble === 'function') addMessageBubble(adminMuteRes.message, targetChatId, targetChatType);
                            if (typeof window.updateGroupMuteEntry === 'function') window.updateGroupMuteEntry(chat);
                        }
                    } catch (e) { console.warn('[群管理] 自动禁言失败', e); }
                    continue;
                }
            }
            if (targetChatType === 'group' && typeof window.parseGroupAdminKickCommand === 'function') {
                const adminKickCmd = window.parseGroupAdminKickCommand(item.content);
                if (adminKickCmd) {
                    try {
                        const adminKickRes = (typeof window.applyGroupAdminKickCommand === 'function')
                            ? window.applyGroupAdminKickCommand(chat, adminKickCmd.adminName, adminKickCmd.targetName)
                            : null;
                        if (adminKickRes && adminKickRes.ok) {
                            if (typeof addMessageBubble === 'function') addMessageBubble(adminKickRes.message, targetChatId, targetChatType);
                        }
                    } catch (e) { console.warn('[群管理] 自动踢人失败', e); }
                    continue;
                }
            }
            // 自动剔除不存在的表情包
            const stickerRegex = /\[(?:.*?的)?表情包：(.+?)\]/i;
            const stickerMatch = item.content.match(stickerRegex);
            if (stickerMatch) {
                const stickerName = stickerMatch[1].trim();
                const groups = (chat.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(s => s && s !== '未分类');
                let targetSticker = null;

                if (groups.length > 0) {
                    // 1. 绑定了分组：只在勾选分组的表情包中查找（与提示词侧列表一致），
                    //    取消勾选的分组立即失效，不再全局兜底
                    targetSticker = db.myStickers.find(s => stickerGroupsOf(s).some(g => groups.includes(g)) && s.name === stickerName);
                } else {
                    // 2. 未绑定任何分组：不限制，在所有表情包中查找
                    targetSticker = db.myStickers.find(s => s.name === stickerName);
                }

                // 3. 如果完全找不到，则剔除该消息
                if (!targetSticker) {
                    console.log(`[Auto-Filter] 剔除不存在或未勾选分组的表情包: ${stickerName}`);
                    continue;
                }
            }

            // --- 角色盲抽卡：[抽卡:卡池名|想说的note] ---
            const cardDrawMatch = item.content.match(/\[抽卡[:：]\s*([^\[\]|：]{1,30}?)(?:[|｜]\s*([^\[\]]{0,80}))?\]/);
            if (cardDrawMatch) {
                item.content = item.content.replace(cardDrawMatch[0], '').trim();
                const aiDraw = (targetChatType === 'private' && window.CardDraw) ? window.CardDraw.drawForAi(cardDrawMatch[1], cardDrawMatch[2] || '', 'you', chat) : null;
                if (aiDraw) {
                    const cardsMsg = {
                        id: `msg_${Date.now()}_${Math.random()}`,
                        role: 'assistant',
                        content: window.CardDraw.cardsMarkup([aiDraw], 'assistant'),
                        draws: [JSON.parse(JSON.stringify(aiDraw))],
                        isCardDraw: true,
                        timestamp: Date.now()
                    };
                    chat.history.push(cardsMsg);
                    addMessageBubble(cardsMsg, targetChatId, targetChatType);
                } else if (cardDrawMatch[1]) {
                    // 抽不出来（没有这个卡池等）：不假装抽到了
                    item.content = item.content || '';
                }
                if (!item.content.trim()) continue;
            }

            // --- 角色唱歌（私聊）：[xx想唱：歌名|歌手] → 海绵音乐后台录制，完成后发歌曲卡片 ---
            if (targetChatType === 'private' && window.Haimian) {
                const singMatch = item.content.match(/\[[^\[\]]{0,15}想唱[：:]([^\[\]]{1,60}?)\]/);
                if (singMatch) {
                    item.content = item.content.replace(singMatch[0], '').trim();
                    startAiSing(chat, targetChatId, targetChatType, singMatch[1].trim());
                    if (!item.content.trim()) continue;
                }
            }

            // --- AI 红包：[hb:金额:留言]（私聊）→ 转成 B 的红包消息对象（A/B/C 统一渲染与钱包结算） ---
            const hbMatch = targetChatType === 'private'
                ? item.content.match(/\[(?:hb|红包)[:：]\s*(\d+(?:\.\d{1,2})?)\s*元?\s*[:：]\s*([^\[\]]{0,40}?)\]/i)
                : null;
            if (hbMatch) {
                const hbAmount = Math.min(parseFloat(hbMatch[1]) || 0, 200);
                const hbNote = (hbMatch[2] || '').trim() || '恭喜发财';
                item.content = item.content.replace(hbMatch[0], '').trim();
                if (hbAmount > 0) {
                    const packetMsg = {
                        id: `msg_${Date.now()}_${Math.random()}`,
                        role: 'assistant',
                        type: 'red-packet',
                        hbPrivate: true,
                        hbDirection: 'received',
                        content: `[${chat.remarkName || chat.name || 'TA'}发出了一个拼手气红包：${hbAmount}元；个数：1个；留言：${hbNote}]`,
                        totalAmount: hbAmount,
                        count: 1,
                        remark: hbNote,
                        pool: [hbAmount],
                        distributions: {},
                        isRevealed: false,
                        keepUnrevealed: true,   // 私聊红包：等用户拆，别被下一轮自动结算掉
                        timestamp: Date.now()
                    };
                    chat.history.push(packetMsg);
                    addMessageBubble(packetMsg, targetChatId, targetChatType);
                }
                if (!item.content.trim()) continue;
            }

            // --- AI 更换头像（私聊）：[xx更换了头像] → 把最近用户发来的图片设为角色头像（旧头像被替换） ---
            if (targetChatType === 'private') {
                const avatarChangeMatch = item.content.match(/\[(?:[^\[\]]{0,15}?)更换了头像\]/);
                if (avatarChangeMatch) {
                    item.content = item.content.replace(avatarChangeMatch[0], '').trim();
                    // 找最近一条带图片的用户消息（本轮对话发的那张），最多往前翻 20 条（匹配上面意图检测的范围）
                    let newAvatar = null;
                    for (let i = chat.history.length - 1; i >= 0 && chat.history.length - i <= 20; i--) {
                        const m = chat.history[i];
                        if (m.role !== 'user' || !Array.isArray(m.parts)) continue;
                        const imgPart = m.parts.find(pt => pt.type === 'image' && pt.data);
                        if (imgPart) { newAvatar = imgPart.data; break; }
                    }
                    if (newAvatar) {
                        chat.avatar = newAvatar;   // 私聊 chat 就是 db.characters 里的角色对象，直接替换
                        // 刷联系人列表、聊天页所有 assistant 气泡头像、以及可能的设置弹窗头像预览
                        if (typeof renderContactList === 'function') renderContactList();
                        // 聊天页 assistant 气泡：.message-wrapper.received 或 .message-bubble.received 里的 .message-avatar
                        document.querySelectorAll('#chat-room-screen .received img.message-avatar, .message-wrapper.received img.message-avatar').forEach(img => {
                            img.src = newAvatar;
                        });
                        // 通用兜底：所有 src 等于旧头像的 img 也一起替换（避免漏掉其他容器）
                        const charId = chat.id;
                        document.querySelectorAll('img').forEach(img => {
                            if (img.src === newAvatar) return;
                            // 微信等容器里可能有 data-char-id 绑定的头像
                            if (img.dataset && img.dataset.charId === String(charId)) {
                                img.src = newAvatar;
                            }
                        });
                        // 写回持久化（chat.history 外的 db.characters 也要同步，避免重载丢失）
                        if (typeof saveData === 'function') { saveData().catch(() => {}); }
                    }
                    // 没找到图片（AI 幻觉输出了指令）：只吞掉标记，头像保持不变
                    if (!item.content.trim()) continue;
                }
            }

            // --- 角色写信（私聊）：<letter style="...">正文</letter> 落进信箱 ---
            if (targetChatType === 'private') {
                const letterMatch = item.content.match(CHAT_LETTER_TAG);
                if (letterMatch) {
                    const letterChar = db.characters.find(c => c.id === targetChatId) || chat;
                    const styleMatch = (letterMatch[1] || '').match(CHAT_LETTER_STYLE);
                    const letter = createMailboxLetterFromChat(letterChar, letterMatch[2], styleMatch ? styleMatch[1] : '');
                    item.content = item.content.replace(letterMatch[0], '').trim();
                    if (letter) {
                        const notice = {
                            id: `msg_${Date.now()}_${Math.random()}`,
                            role: 'system',
                            content: `[system-display:${letterChar.realName || 'TA'}写了一封信，放进了你的信箱]`,
                            timestamp: Date.now(),
                            isContextDisabled: true
                        };
                        chat.history.push(notice);
                        addMessageBubble(notice, targetChatId, targetChatType);
                    }
                    if (isBareAiMsg(item.content)) continue;
                }
            }

            // --- 角色写日记（私聊）：<journal title="…">正文</journal> 收进 TA 的日记本 ---
            if (targetChatType === 'private') {
                const diaryMatch = item.content.match(CHAT_DIARY_TAG);
                if (diaryMatch) {
                    const diaryChar = db.characters.find(c => c.id === targetChatId) || chat;
                    const madeDiary = createJournalFromChat(diaryChar, diaryMatch[1], diaryMatch[2]);
                    item.content = item.content.replace(diaryMatch[0], '').trim();
                    if (madeDiary) {
                        const notice = {
                            id: `msg_${Date.now()}_${Math.random()}`,
                            role: 'system',
                            content: `[system-display:${diaryChar.realName || 'TA'}写了一篇日记：《${madeDiary.title}》，收进了 TA 的日记本]`,
                            timestamp: Date.now(),
                            isContextDisabled: true
                        };
                        chat.history.push(notice);
                        addMessageBubble(notice, targetChatId, targetChatType);
                    }
                    if (isBareAiMsg(item.content)) continue;
                }
            }

            // --- 角色自己记日程（私聊）：[日程：日期 时间｜地点｜事项] 记进 TA 的日历 ---
            if (targetChatType === 'private' && typeof calConsumeCharSchedule === 'function') {
                const calChar = db.characters.find(c => c.id === targetChatId) || chat;
                const calRes = calConsumeCharSchedule(item.content, calChar, chat);
                if (calRes && calRes.hadMarker) {
                    item.content = calRes.text.trim();
                    if (calRes.saved) {
                        const sv = calRes.saved;
                        const locTxt = sv.location ? ` · ${sv.location}` : '';
                        const notice = {
                            id: `msg_${Date.now()}_${Math.random()}`,
                            role: 'system',
                            content: `[system-display:🗓️ ${sv.charName}记了一笔日程：${sv.monthDay} ${sv.startTime} ${sv.title}${locTxt}]`,
                            timestamp: Date.now(),
                            isContextDisabled: true
                        };
                        chat.history.push(notice);
                        addMessageBubble(notice, targetChatId, targetChatType);
                    }
                    if (isBareAiMsg(item.content)) continue;
                }
            }

            // --- 角色递纸条（私聊）：<note style="…">正文</note> 变成聊天里的纸团 ---
            if (targetChatType === 'private' && window.ChatNote) {
                const noteMatch = item.content.trim().match(CHAT_NOTE_TAG);
                if (noteMatch) {
                    const styleMatch = (noteMatch[1] || '').match(CHAT_NOTE_STYLE);
                    const madeNote = window.ChatNote.createRoleNote(chat, targetChatId, styleMatch && styleMatch[1], noteMatch[2]);
                    if (madeNote) continue;
                    item.content = item.content.replace(/<\/?note[^>]*>/gi, '').trim();
                    if (!item.content.trim()) continue;
                }
            }

            // --- 角色打印聊天记录（私聊）：<pov-snap match="…" context="N"/> 变成一张照片 ---
            if (window.PovSnap && targetChatType === 'private') {
                const snapParse = window.PovSnap.parseMarker(item.content);
                if (snapParse) {
                    item.content = snapParse.leftover;
                    let snapRes = { ok: true };
                    if (snapParse.attrs) {
                        snapRes = await window.PovSnap.createFromMarker(chat, targetChatId, targetChatType, snapParse.attrs);
                        if (!snapRes.ok) {
                            let why = 'TA想打印一段聊天记录，但没找准要打印哪句，这次没打印';
                            if (snapRes.reason === 'notfound') why = `想打印的那句「${String(snapRes.target || '').slice(0, 20)}」在记录里没找到，这次没打印`;
                            else if (snapRes.reason === 'render') why = `打印失败了：${snapRes.error || '未知原因'}`;
                            if (typeof showToast === 'function') showToast(why);
                            const snapNotice = {
                                id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                                role: 'system',
                                content: `[system-display:${why}]`,
                                parts: [],
                                timestamp: Date.now()
                            };
                            chat.history.push(snapNotice);
                            if (typeof addMessageBubble === 'function') addMessageBubble(snapNotice, targetChatId, targetChatType);
                        }
                    }
                    if (!item.content.trim()) continue;
                }
            }

            // --- 视频/语音通话邀请检测 ---
            const callInviteRegex = /\[(.*?)向(.*?)发起了(视频|语音)通话\]/;
            const callInviteMatch = item.content.match(callInviteRegex);
            if (callInviteMatch) {
                // 视频通话已下线：角色发来的「视频通话」邀请一律降级成语音通话
                if (callInviteMatch[3] === '视频') {
                    item.content = item.content.replace('视频通话', '语音通话');
                }
                const type = 'voice';
                // 触发来电界面
                if (window.VideoCallModule && typeof window.VideoCallModule.receiveCall === 'function') {
                    window.VideoCallModule.receiveCall(type);
                }
                // 不将此消息显示为普通气泡，或者显示为系统通知
                // 这里选择显示为系统通知样式的消息
                const message = {
                    id: `msg_${Date.now()}_${Math.random()}`,
                    role: 'system', // 使用 system 角色
                    content: item.content.trim(),
                    timestamp: Date.now()
                };
                chat.history.push(message);
                addMessageBubble(message, targetChatId, targetChatType);
                continue; // 跳过后续处理
            }

            // --- 表情回应 / 背景贴纸检测 ---
            const csReactMatch = item.content.match(/\[贴表情(?::([^\[\]:：]{1,12}))?[:：]([^\[\]:：]{1,10})\]/);
            const csBgMatch = item.content.match(/\[贴背景(?::([^\[\]:：]{1,12}))?[:：]([^\[\]:：]{1,10})\]/);
            const csReactionAllowed = targetChatType !== 'private' || chat.stickerReactionEnabled !== false;
            if (csReactMatch) {
                if (csReactionAllowed) csApplyAiReaction(chat, targetChatType, csReactMatch[1], csReactMatch[2].trim());
                continue;
            }
            if (csBgMatch) {
                if (csReactionAllowed) csApplyAiBgSticker(chat, targetChatType, csBgMatch[1], csBgMatch[2].trim(), targetChatId, targetChatType);
                continue;
            }

            if (targetChatType === 'private') {
                const char = db.characters.find(c => c.id === targetChatId);
                const statusCfg = (char && typeof getStatusConfig === 'function') ? getStatusConfig(char) : null;
                if (char && char.statusPanel && char.statusPanel.enabled && statusCfg && statusCfg.regexPattern) {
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
                    const match = regex.exec(item.content);
                    
                    if (match) {
                        const rawStatus = match[0];

                        // 更新频率控制：每 x 次回复最多更新 1 次状态栏（0 = 不生成）
                        const statusAllowed = csStatusAllowed(char, chat.history);

                        if (!statusAllowed) {
                            item.content = String(item.content || '').replace(rawStatus, '').trim();
                            if (item.parts && Array.isArray(item.parts)) {
                                item.parts = item.parts
                                    .map(p => (p.type === 'text' && p.text) ? Object.assign({}, p, { text: String(p.text).replace(rawStatus, '').trim() }) : p)
                                    .filter(p => !(p.type === 'text' && !p.text));
                            }
                            if (isBareAiMsg(item.content)) continue;
                        } else {

                        const html = renderStatusTemplate(statusCfg.replacePattern, match);
                        // Save to history
                        if (!char.statusPanel.history) char.statusPanel.history = [];
                        
                        // Add new status to the beginning
                        char.statusPanel.history.unshift({
                            raw: rawStatus,
                            html: html,
                            timestamp: Date.now()
                        });

                        // Keep only last 20 items
                        if (char.statusPanel.history.length > 20) {
                            char.statusPanel.history = char.statusPanel.history.slice(0, 20);
                        }

                        char.statusPanel.currentStatusRaw = rawStatus;
                        char.statusPanel.currentStatusHtml = html;
                        /* 顶栏状态不跟卡片 HTML 走：卡片里是模板标题/预设名，不是角色状态 */
                        
                        item.isStatusUpdate = true;
                        item.statusSnapshot = {
                            regex: pattern,
                            replacePattern: statusCfg.replacePattern
                        };
                        }
                        }
                    } catch (e) {
                        console.error("状态栏正则解析错误:", e);
                    }
                }
            }

            // 如果是后台模式，跳过延迟，直接处理
            if (!isBackground) {
                let delay;
                if (targetChatType === 'group') {
                    /* 330 群聊节奏：每次生成的一轮群消息按顺序逐条显示，每条之间随机停 1~2.8 秒，模拟成员们陆续发出 */
                    delay = 1000 + Math.random() * 1800;
                } else if (!firstMessageProcessed) {
                    delay = 400 + Math.random() * 400;
                } else {
                    delay = 900 + Math.random() * 1300;
                }
                await new Promise(resolve => setTimeout(resolve, delay));
                
                // 如果开启了多条消息提示音，且不是第一条消息（第一条已由系统默认逻辑播放），则播放提示音
                const multiMsgEnabled = chat.charSoundEnabled ? chat.charMultiMsgSound : db.multiMsgSoundEnabled;
                const multiReceiveSound = (chat.charSoundEnabled && chat.charReceiveSound) ? chat.charReceiveSound : db.globalReceiveSound;
                if (firstMessageProcessed && multiMsgEnabled && multiReceiveSound) {
                    playSound(multiReceiveSound);
                }
            }
            firstMessageProcessed = true;

            const aiWithdrawRegex = /\[(.*?)撤回了一条消息：([\s\S]*?)\]/;
            const aiWithdrawRegexEn = /\[(?:system:\s*)?(.*?) withdrew a message\. Original: ([\s\S]*?)\]/;
            
            const withdrawMatch = item.content.match(aiWithdrawRegex) || item.content.match(aiWithdrawRegexEn);

            if (withdrawMatch) {
                const characterName = withdrawMatch[1];
                const originalContent = withdrawMatch[2].trim();
                if (targetChatType === 'group') {
                    const _wSender = chat.members.find(m => (m.realName === characterName || m.groupNickname === characterName));
                    if (_wSender && typeof window.isGroupMemberMuted === 'function' && window.isGroupMemberMuted(chat, _wSender.id)) continue;
                }

                // --- 【新增兜底机制】检查上一条消息是否为重复输出 ---
                if (chat.history.length > 0) {
                    const lastMsg = chat.history[chat.history.length - 1];
                    // 提取上一条消息的纯文本内容（剥离包装标签）
                    let lastMsgPureContent = lastMsg.content;
                    const textMatch = lastMsg.content.match(/\[.*?的消息[：:]([\s\S]+?)\]/);
                    if (textMatch) {
                        lastMsgPureContent = textMatch[1].trim();
                    } else {
                        lastMsgPureContent = lastMsgPureContent.trim();
                    }

                    // 检查内容是否匹配且发送者一致
                    const isSameContent = (lastMsgPureContent === originalContent);
                    let isSameSender = false;
                    if (targetChatType === 'private') {
                        isSameSender = (lastMsg.role === 'assistant');
                    } else {
                        const sender = chat.members.find(m => (m.realName === characterName || m.groupNickname === characterName));
                        isSameSender = (sender && lastMsg.senderId === sender.id);
                    }

                    if (isSameContent && isSameSender) {
                        console.log(`[Withdraw-Fallback] 检测到重复输出，移除上一条消息: ${lastMsg.id}`);
                        chat.history.pop(); // 从历史记录移除
                        // 从 DOM 移除
                        const lastMsgEl = messageArea.querySelector(`.message-wrapper[data-id="${lastMsg.id}"]`);
                        if (lastMsgEl) lastMsgEl.remove();
                    }
                }
                // ----------------------------------------------

                const normalContent = `[${characterName}的消息：${originalContent}]`;
                
                const message = {
                    id: `msg_${Date.now()}_${Math.random()}`,
                    role: 'assistant',
                    content: normalContent,
                    parts: [{type: 'text', text: normalContent}],
                    timestamp: Date.now(),
                    originalContent: originalContent, 
                    isWithdrawn: false 
                };

                if (targetChatType === 'group') {
                    const sender = chat.members.find(m => (m.realName === characterName || m.groupNickname === characterName));
                    if (sender) {
                        message.senderId = sender.id;
                    }
                }

                chat.history.push(message);
                addMessageBubble(message, targetChatId, targetChatType);
                
                setTimeout(async () => {
                    message.isWithdrawn = true;
                    message.content = `[${characterName}撤回了一条消息：${originalContent}]`;
                    
                    await saveData();
                    
                    if ((targetChatType === 'private' && currentChatId === chat.id) || 
                        (targetChatType === 'group' && currentChatId === chat.id)) {
                         renderMessages(false, true);
                    }
                }, 2000);

                continue; 
            }

            if (targetChatType === 'private') {
                // 镜像输入框：每出一条普通文字气泡，等输入框把对应的那次 send 演完再出现
                if (mirrorTurn && item.type === 'text' && unwrapAiMsgWrapper(item.content)) {
                    try { await mirrorTurn.waitForSend(mirrorBubbleIndex); } catch (e) { /* ignore */ }
                    mirrorBubbleIndex++;
                }
                const character = chat;
                const myName = character.myName;

                const aiQuoteRegex = new RegExp(`\\[${character.realName}引用[“"](.*?)["”]并回复：([\\s\\S]*?)\\]`);
                const aiQuoteMatch = item.content.match(aiQuoteRegex);

                if (aiQuoteMatch) {
                    const quotedText = aiQuoteMatch[1];
                    const replyText = aiQuoteMatch[2];

                    const originalMessage = chat.history.slice().reverse().find(m => {
                        if (m.role === 'user') {
                            const userMessageMatch = m.content.match(/\[.*?的消息：([\s\S]+?)\]/);
                            const userMessageText = userMessageMatch ? userMessageMatch[1] : m.content;
                            return userMessageText.trim() === quotedText.trim();
                        }
                        return false;
                    });

                    if (originalMessage) {
                        const message = {
                            id: `msg_${Date.now()}_${Math.random()}`,
                            role: 'assistant',
                            content: `[${character.realName}的消息：${replyText}]`,
                            parts: [{ type: 'text', text: `[${character.realName}的消息：${replyText}]` }],
                            timestamp: Date.now(),
                            isStatusUpdate: item.isStatusUpdate,
                            statusSnapshot: item.statusSnapshot,
                            quote: {
                                messageId: originalMessage.id,
                                senderId: 'user_me',
                                content: quotedText
                            }
                        };
                        chat.history.push(message);
                        addMessageBubble(message, targetChatId, targetChatType);
                    } else {
                        const message = {
                            id: `msg_${Date.now()}_${Math.random()}`,
                            role: 'assistant',
                            content: `[${character.realName}的消息：${replyText}]`,
                            parts: [{ type: 'text', text: `[${character.realName}的消息：${replyText}]` }],
                            timestamp: Date.now(),
                            isStatusUpdate: item.isStatusUpdate,
                            statusSnapshot: item.statusSnapshot
                        };
                        chat.history.push(message);
                        addMessageBubble(message, targetChatId, targetChatType);
                    }
                } else {
                    const receivedTransferRegex = new RegExp(`\\[${character.realName}的转账：.*?元；备注：.*?\\]`);
                    const giftRegex = new RegExp(`\\[${character.realName}送来的礼物：.*?\\]`);

                    const message = {
                        id: `msg_${Date.now()}_${Math.random()}`,
                        role: 'assistant',
                        content: item.content.trim(),
                        parts: [{type: item.type, text: item.content.trim()}],
                        timestamp: Date.now(),
                        isStatusUpdate: item.isStatusUpdate,
                        statusSnapshot: item.statusSnapshot
                    };

                    if (Array.isArray(item.dust)) message.dust = item.dust;

                    if (receivedTransferRegex.test(message.content)) {
                        message.transferStatus = 'pending';
                    } else if (giftRegex.test(message.content)) {
                        message.giftStatus = 'sent';
                    }

                    chat.history.push(message);
                    addMessageBubble(message, targetChatId, targetChatType);

                    // 自动生图：角色发来的照片/视频直接调生图接口画进气泡里
                    if (chat.autoImageGen && typeof autoGenerateChatPhoto === 'function' &&
                        /发来的照片\/视频[：:]/.test(message.content)) {
                        autoGenerateChatPhoto(chat, message.id);
                    }
                }

            } else if (targetChatType === 'group') {
                const group = chat;
                
                // 优先检查是否为私聊消息
                const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
                const privateEndRegex = /^\[Private-End: (.*?) -> (.*?)\]$/;
                
                if (privateRegex.test(item.content) || privateEndRegex.test(item.content)) {
                    const match = item.content.match(privateRegex) || item.content.match(privateEndRegex);
                    let senderId = 'unknown';
                    
                    if (match) {
                        const senderName = match[1];
                        // 尝试匹配发送者
                        if (senderName === group.me.nickname) {
                            senderId = 'user_me';
                        } else {
                            const sender = group.members.find(m => m.realName === senderName || m.groupNickname === senderName);
                            if (sender) senderId = sender.id;
                        }
                    }
                    // 群禁言（仅 PHONE 模式）：被禁言成员私聊消息也一律不输出
                    if (senderId !== 'unknown' && senderId !== 'user_me' && typeof window.isGroupMemberMuted === 'function' && window.isGroupMemberMuted(group, senderId)) {
                        continue;
                    }
                    // 私聊通知 (不拦截)
                    if (group.allowGossip && typeof handleGossipMessage === 'function') {
                        handleGossipMessage(group, item.content);
                    }

                    const message = {
                        id: `msg_${Date.now()}_${Math.random()}`,
                        role: 'assistant',
                        content: item.content.trim(),
                        parts: [{type: item.type, text: item.content.trim()}],
                        timestamp: Date.now(),
                        senderId: senderId
                    };
                    group.history.push(message);
                    addMessageBubble(message, targetChatId, targetChatType);
                    continue; // 私聊消息处理完毕，跳过后续普通消息匹配
                }

                const groupTransferRegex = /\[(.*?)\s*向\s*(.*?)\s*转账：([\d.,]+)元；备注：(.*?)\]/;
                const transferMatch = item.content.match(groupTransferRegex);

                /* 引用回复：[{成员真名}引用“{原文}”并回复：{回复内容}]
                   支持引用用户或其他成员的消息；找到被引用的原文时挂 quote 对象走引用气泡渲染，
                   找不到（AI 改写了原文）时降级为普通消息，不再整条丢弃 */
                const quoteItem = parseGroupQuoteItem(item.content);

                const r = /\[(.*?)((?:的消息|的语音|发送的表情包|发来的照片\/视频))：/;
                const nameMatch = item.content.match(r);

                if (quoteItem && !transferMatch) {
                    const senderName = quoteItem.senderName;
                    const quotedText = quoteItem.quotedText;
                    const replyText = quoteItem.replyText;
                    const sender = findGroupMemberForQuote(group, senderName);
                    if (sender) {
                        if (typeof window.isGroupMemberMuted === 'function' && window.isGroupMemberMuted(group, sender.id)) continue;
                        const cleanQuoted = stripGroupMessageWrapperForQuote(quotedText) || quotedText;
                        const originalMessage = group.history.slice().reverse().find(m => {
                            const raw = String(m.content || '').trim();
                            if (!raw) return false;
                            if (raw === quotedText || raw === cleanQuoted) return true;
                            const rawBody = stripGroupMessageWrapperForQuote(raw);
                            return rawBody === cleanQuoted || rawBody === quotedText;
                        });
                        const replyContent = `[${senderName}的消息：${replyText}]`;
                        let fixedReplyContent = replyContent;
                        if (redPacketMsg && typeof window.fixGroupRedPacketReplyText === 'function') {
                            fixedReplyContent = window.fixGroupRedPacketReplyText(replyContent, sender, redPacketMsg, group);
                            if (fixedReplyContent === null) continue;
                        }
                        const message = {
                            id: `msg_${Date.now()}_${Math.random()}`,
                            role: 'assistant',
                            content: fixedReplyContent,
                            parts: [{type: 'text', text: fixedReplyContent}],
                            timestamp: Date.now(),
                            senderId: sender.id
                        };
                        if (Array.isArray(item.dust)) message.dust = item.dust;
                        if (originalMessage) {
                            message.quote = {
                                messageId: originalMessage.id,
                                senderId: originalMessage.role === 'user' ? 'user_me' : (originalMessage.senderId || ''),
                                content: cleanQuoted
                            };
                        }
                        group.history.push(message);
                        addMessageBubble(message, targetChatId, targetChatType);
                        continue;
                    }
                    // 发送者不在成员表里 → 落到下面的普通消息链路处理
                }

                if (transferMatch) {
                    const senderName = transferMatch[1];
                    const sender = group.members.find(m => (m.realName === senderName || m.groupNickname === senderName));
                    if (sender) {
                        if (typeof window.isGroupMemberMuted === 'function' && window.isGroupMemberMuted(group, sender.id)) continue;
                        const message = {
                            id: `msg_${Date.now()}_${Math.random()}`,
                            role: 'assistant',
                            content: item.content.trim(),
                            parts: [{type: item.type, text: item.content.trim()}],
                            timestamp: Date.now(),
                            senderId: sender.id,
                            transferStatus: 'pending'
                        };
                        group.history.push(message);
                        addMessageBubble(message, targetChatId, targetChatType);
                    }
                } else if (nameMatch || item.char) {
                    const senderName = item.char || (nameMatch[1]);
                    const sender = group.members.find(m => (m.realName === senderName || m.groupNickname === senderName));
                    console.log(sender)
                    if (sender) {
                        if (typeof window.isGroupMemberMuted === 'function' && window.isGroupMemberMuted(group, sender.id)) continue;
                        let fixedContent = item.content.trim();
                        if (redPacketMsg && typeof window.fixGroupRedPacketReplyText === 'function') {
                            fixedContent = window.fixGroupRedPacketReplyText(fixedContent, sender, redPacketMsg, group);
                            if (fixedContent === null) continue;
                        }
                        const message = {
                            id: `msg_${Date.now()}_${Math.random()}`,
                            role: 'assistant',
                            content: fixedContent,
                            parts: [{type: item.type, text: fixedContent}],
                            timestamp: Date.now(),
                            senderId: sender.id
                        };
                        if (Array.isArray(item.dust)) message.dust = item.dust;
                        group.history.push(message);
                        addMessageBubble(message, targetChatId, targetChatType);
                    }
                }
            }
        }

        /* 我拉黑 TA 期间：TA 说出口的每一句都收不到，统一下「被拒收」标记。
           标记落盘保存，后面就算解除拉黑也保留（那些话当时确实没送到）。 */
        if (targetChatType === 'private' && chat.blockedByMe) {
            const since = Number(chat.blockedAt) || 0;
            let marked = 0;
            (chat.history || []).forEach(m => {
                if (m && m.role === 'assistant' && !m.rejected && (Number(m.timestamp) || 0) >= since) {
                    m.rejected = true;
                    m.rejectedByMe = true;
                    marked++;
                }
            });
            if (marked && currentChatId === chat.id && typeof renderMessages === 'function') {
                try { renderMessages(false, true); } catch (e) { /* 渲染失败不影响落盘 */ }
            }
            /* 同一轮里让 TA 决定：大号发验证消息 / 开小号 / 什么都不做 */
            if (window.MieBlockOutreach && typeof window.MieBlockOutreach.onTriggerBlocked === 'function') {
                try { window.MieBlockOutreach.onTriggerBlocked(chat); } catch (e) { }
            }
        }

        await saveData();
        renderChatList();

        // 小小魔法：角色每回复一次算一轮，扣 1 轮；扣完自动失效并提示
        if (targetChatType === 'private' && window.ChatMagic && typeof window.ChatMagic.onReply === 'function') {
            try { window.ChatMagic.onReply(chat, targetChatType); } catch (e) { console.warn('[小小魔法] 轮次扣减失败', e); }
        }

        // 微信聊天联动：角色回复完后，按聊天内容小概率/被明确要求去发一条 Instagram 帖子或快拍（异步，不阻塞聊天）
        if (targetChatType === 'private' && !chat.blockedByMe && typeof window.igMaybeTriggerFromChat === 'function') {
            try { window.igMaybeTriggerFromChat(chat); } catch (e) { console.warn('[ig] 聊天触发 Ins 失败', e); }
        }

        // 后台/隐藏期间产生的 AI 消息 → 交给通知中心（免打扰/去重/三路投递在里面处理）
        // 拉黑期间 TA 的话是「被拒收」的，不该再推通知打扰用户
        // 画中画保活时 document.hidden 可能不准，优先用 MieAppState（原生前后台监听兜底）
        const _appInBg = (window.MieAppState && typeof window.MieAppState.isBackground === 'function')
            ? window.MieAppState.isBackground()
            : (document.hidden || document.visibilityState === 'hidden');
        if ((isBackground || _appInBg) && !chat.blockedByMe && window.MieNotify && typeof window.MieNotify.message === 'function') {
            try { window.MieNotify.message(chat, targetChatType); } catch (e) { console.error('notify failed:', e); }
        }

        // 触发独立的电量检查（不阻塞主流程）
        if (window.BatteryInteraction && typeof window.BatteryInteraction.triggerIndependentCheck === 'function') {
            window.BatteryInteraction.triggerIndependentCheck(chat);
        }
    }
}

async function handleRegenerate() {
    if (isGenerating) return;

    const chat = (currentChatType === 'private')
        ? db.characters.find(c => c.id === currentChatId)
        : db.groups.find(g => g.id === currentChatId);

    if (!chat || !chat.history || chat.history.length === 0) {
        showToast('没有可供重新生成的内容。');
        return;
    }

    const lastUserMessageIndex = chat.history.map(m => m.role).lastIndexOf('user');

    if (lastUserMessageIndex === -1 || lastUserMessageIndex === chat.history.length - 1) {
        showToast('AI尚未回复，无法重新生成。');
        return;
    }

    const originalLength = chat.history.length;
    chat.history.splice(lastUserMessageIndex + 1);

    if (chat.history.length === originalLength) {
        showToast('未找到AI的回复，无法重新生成。');
        return;
    }
    
    if (currentChatType === 'private') {
        recalculateChatStatus(chat);
    }

    await saveData();
    
    currentPage = 1; 
    renderMessages(false, true); 
    // 重回后立刻按「页面现有最后一条」刷新聊天预览，回复失败时也不会停在旧消息上
    if (typeof renderChatList === 'function') renderChatList();

    await getAiReply(currentChatId, currentChatType);
}

function pushMomentToCommunity(chat, authorName, content, images, visibility, imageDescription) {
    if (!db.communityMoments) db.communityMoments = [];
    if (chat.momentsEnabled === false) return;

    const displayName = (chat.remarkName && chat.remarkName.trim()) || chat.realName || chat.name || authorName;
    const moment = {
        id: `cm_chat_${Date.now()}`,
        authorType: 'character',
        authorId: chat.id,
        authorName: displayName,
        authorAvatar: chat.avatar || '',
        content: content,
        images: images || [],
        likes: [],
        comments: [],
        timestamp: Date.now(),
        visibility: visibility === 'private' ? 'private' : 'public'
    };
    if (imageDescription) moment.imageDescription = String(imageDescription).trim();
    db.communityMoments.push(moment);
    saveData();
    if (typeof renderCommunityFeed === 'function') renderCommunityFeed();
    if (typeof scheduleCharacterReactions === 'function') scheduleCharacterReactions(moment);
}
