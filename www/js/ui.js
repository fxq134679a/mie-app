// --- 界面交互逻辑 (js/ui.js) ---

/* wbAskConfirm 全局兜底：世界书模块是懒加载的，启动后 window.wbAskConfirm 不存在，
   消费方（小组件删除等）会退回原生 confirm——iOS WKWebView 对原生 confirm 的实现
   不完全可靠（可能吞掉弹窗/返回 false）。这里提前挂一个同款页面内弹窗，
   类名复用 worldbook.css 的样式；worldbook.js 懒加载后同名函数会自然覆盖它。 */
if (typeof window.wbAskConfirm !== 'function') {
    window.wbAskConfirm = function (title, message, okText) {
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.className = 'wb-prompt-overlay';
            overlay.innerHTML = `
                <div class="wb-prompt-card">
                    <div class="wb-prompt-title"></div>
                    <div class="wb-prompt-msg"></div>
                    <div class="wb-prompt-actions">
                        <button type="button" class="wb-prompt-btn wb-prompt-cancel">取消</button>
                        <button type="button" class="wb-prompt-btn wb-prompt-ok">${String(okText || '确定').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]))}</button>
                    </div>
                </div>
            `;
            overlay.querySelector('.wb-prompt-title').textContent = title || '确认';
            overlay.querySelector('.wb-prompt-msg').textContent = message || '';
            document.body.appendChild(overlay);
            let done = false;
            const finish = value => { if (done) return; done = true; overlay.remove(); resolve(value); };
            overlay.querySelector('.wb-prompt-cancel').addEventListener('click', () => finish(false));
            overlay.querySelector('.wb-prompt-ok').addEventListener('click', () => finish(true));
            overlay.addEventListener('click', e => { if (e.target === overlay) finish(false); });
        });
    };
}

// DOM 元素缓存 (将在脚本加载时初始化)
const homeScreen = document.getElementById('home-screen');
let chatRoomScreen = document.getElementById('chat-room-screen');
let chatExpansionPanel = document.getElementById('chat-expansion-panel');
let panelFunctionArea = document.getElementById('panel-function-area');
let panelStickerArea = document.getElementById('panel-sticker-area');
let messageArea = document.getElementById('message-area');
let chatRoomHeaderDefault = document.getElementById('chat-room-header-default');
let chatRoomHeaderSelect = document.getElementById('chat-room-header-select');
let multiSelectBar = document.getElementById('multi-select-bar');
let multiSelectTitle = document.getElementById('multi-select-title');
let selectCount = document.getElementById('select-count');
let deleteSelectedBtn = document.getElementById('delete-selected-btn');
let chatRoomTitle = document.getElementById('chat-room-title');
let chatRoomStatusText = document.getElementById('chat-room-status-text');
let typingIndicator = document.getElementById('typing-indicator');
let messageInput = document.getElementById('message-input');
let getReplyBtn = document.getElementById('get-reply-btn');
let regenerateBtn = document.getElementById('regenerate-btn');

// 绑定功能面板按钮
function setupAirDropPanelBtn() {
    const airdropPanelBtn = document.getElementById('airdrop-panel-btn');
    if (airdropPanelBtn) {
        // 移除旧的监听器以防重复绑定
        const newBtn = airdropPanelBtn.cloneNode(true);
        airdropPanelBtn.parentNode.replaceChild(newBtn, airdropPanelBtn);
        
        newBtn.addEventListener('click', async () => {
            document.getElementById('chat-expansion-panel').classList.remove('visible');
            if (currentChatType !== 'private') {
                showToast('隔空投送仅支持私聊');
                return;
            }
            const chat = db.characters.find(c => c.id === currentChatId);
            if (!chat) return;

            if (!dexieDB) {
                showToast('数据库未就绪');
                return;
            }

            try {
                const photos = await dexieDB.characterPhotos.where('charId').equals(chat.id).reverse().sortBy('timestamp');
                if (photos.length > 0) {
                    showAirDropPreview(photos[0], chat);
                } else {
                    showToast('TA的相册空空如也');
                }
            } catch (error) {
                console.error("Load AirDrop Error:", error);
                showToast('加载失败');
            }
        });
    }
}

// 导航历史栈（供左滑返回手势使用）
const screenHistory = [];

// 快拍场景共用的 API 文本生成：返回一句短文案，失败时静默回退
async function igStoryApiText(charId, prompt) {
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return '';
    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) return '';
    let endpoint, headers, requestBody;
    if (provider === 'gemini') {
        endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { 'Content-Type': 'application/json' };
        requestBody = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 1.0 } };
    } else {
        endpoint = `${url}/v1/chat/completions`;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
        requestBody = { model, messages: [{ role: 'user', content: prompt }], temperature: 1.0 };
    }
    try {
        const content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
        return String(content || '').replace(/```/g, '').trim().slice(0, 80);
    } catch (e) { return ''; }
}

// 用户回复角色快拍 / 回复角色上一条回复 → 角色再调用 API 回一句
async function igNotifyStoryReply(charId, userText, opts) {
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return;
    const o = opts || {};
    const thread = Array.isArray(o.thread) ? o.thread.slice(-6) : [];
    const prompt = `以 Instagram 用户的身份回复别人对你快拍的私信。
你的身份：${igCharDisplayName(c)}
人设：${(c.persona || '').slice(0, 200)}
${thread.length ? '最近对话：\n' + thread.join('\n') + '\n' : ''}对方最新回复：${String(userText).slice(0, 80)}
只输出一句回复（20字以内，口语化，符合人设），不要解释。`;
    const reply = await igStoryApiText(charId, prompt);
    const nextThread = thread.concat(['对方：' + String(userText).slice(0, 80), '你：' + (reply || String(userText).slice(0, 20))]);
    setTimeout(() => igAddNotification(charId, o.notifType || 'storyReply', reply || String(userText).slice(0, 30),
        Object.assign({ thread: nextThread, storyId: o.storyId || '' }, o.extra || {})), 1500 + Math.random() * 2500);
}

// 角色评论用户的快拍
async function igGenerateStoryComment(charId, story) {
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return;
    const prompt = `以 Instagram 用户的身份评论别人刚发的快拍。
你的身份：${igCharDisplayName(c)}
人设：${(c.persona || '').slice(0, 200)}
对方快拍文案：${String((story && story.caption) || '').slice(0, 80) || '（无文案）'}
只输出一句公开评论（20字以内，口语化，符合人设），不要解释。`;
    const text = await igStoryApiText(charId, prompt);
    const comment = text || '好好看';
    setTimeout(() => igAddNotification(charId, 'storyComment', comment, {
        thread: ['对方快拍：' + String((story && story.caption) || '').slice(0, 80), '你：' + comment],
        storyId: (story && story.id) || '',
        thumb: (story && story.img && story.img.startsWith('data:')) ? story.img : ''
    }), 2000 + Math.random() * 3000);
}

// 用户在通知里回复角色的快拍/评论 → 再走一次 API，形成可持续的多轮对话
async function igSendStoryThreadReply(notif, text) {
    const t = String(text || '').trim();
    if (!t) return;
    await igNotifyStoryReply(notif.charId, t, {
        thread: Array.isArray(notif.thread) ? notif.thread : [],
        storyId: notif.storyId || '',
        extra: { replyTo: notif.id, thumb: notif.thumb || '' }
    });
    notif.read = true;
    if (typeof saveData === 'function') saveData();
    igUpdateNotifBadge();
}

// ===== 主动回复评论：用户发帖/快拍后，角色在设定的"发布后 N~M 小时"内调用 API 回复 =====
// 任务按真实时间排期。App 被划掉不会执行，下次打开时把所有到期任务合并成一次 API 调用补发。
function igGetReplyTasks() {
    if (!Array.isArray(db.igReplyTasks)) db.igReplyTasks = [];
    return db.igReplyTasks;
}

// 发帖/快拍时入队：按回复时间区间分组，同区间共享一个到期时刻，组内每个角色带自己的评论条数
function igQueueReplyFor(kind, ref) {
    const now = Date.now();
    const groups = {};
    (db.characters || []).forEach(c => {
        const s = igGetCharPostSetting(c.id);
        if (!s.replyEnabled) return;
        const min = Math.max(0, Number(s.replyMinHours) || 0);
        const max = Math.max(min, Number(s.replyMaxHours) || min);
        const key = min + '~' + max;
        if (!groups[key]) groups[key] = { min, max, members: [] };
        const count = Math.max(1, Math.min(20, parseInt(s.replyCount, 10) || 1));
        groups[key].members.push({ charId: c.id, count });
    });
    if (!Object.keys(groups).length) return;
    const caption = String((ref && (ref.caption || ref.desc)) || '').slice(0, 80);
    const thumb = (ref && ref.img && String(ref.img).startsWith('data:')) ? ref.img : '';
    const refId = (ref && ref.id) || '';
    Object.keys(groups).forEach(key => {
        const g = groups[key];
        const delayH = g.min + Math.random() * (g.max - g.min);
        igGetReplyTasks().push({
            id: 'rt_' + now + '_' + key + '_' + Math.floor(Math.random() * 100000),
            kind, refId, caption, thumb,
            members: g.members,
            windowKey: key,
            dueAt: now + delayH * 3600000,
            createdAt: now,
            done: false
        });
    });
    if (typeof saveData === 'function') saveData();
}

// 一次 API 调用批量生成所有（到期任务里所有角色）的评论，再逐条落成通知
async function igBatchReplyComments(items) {
    if (!items.length) return;
    // 按 角色+内容 聚合出每条要生成的评论数
    const agg = [];
    const seen = {};
    items.forEach(it => {
        const k = it.charId + '|' + it.kind + '|' + it.refId;
        if (seen[k] === undefined) {
            seen[k] = agg.length;
            agg.push(Object.assign({}, it, { count: Math.max(1, it.count || 1) }));
        }
    });
    const blocks = agg.map((g, i) => {
        const c = (db.characters || []).find(x => x.id === g.charId);
        const name = c ? igCharDisplayName(c) : '角色';
        const persona = c ? String(c.persona || '').slice(0, 150) : '';
        return `${i + 1}. 角色「${name}」${persona ? '（人设：' + persona + '）' : ''} 给${g.kind === 'story' ? '快拍' : '帖子'}「${g.caption || '（无文案）'}」写 ${g.count} 条评论`;
    }).join('\n');
    const myHandle = igGetMyHandle();
    const prompt = `以 Instagram 用户的身份，替下列角色给对方刚发的帖子/快拍写公开评论。
${blocks}
要求：每条评论 1~20 字，口语化，符合各自人设，像真实好友随手评论。只有当内容适合公开 @ 用户时（比如帖子是在官宣、发合照、起哄调侃），才在评论里写 @${myHandle}；普通夸赞闲聊不要 @。只输出 JSON 数组，格式：[{"i":1,"texts":["评论1","评论2"]}]，i 对应上面序号，texts 条数与要求一致，不要任何其他文字。`;

    let results = null;
    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (url && model) {
        let endpoint, headers, requestBody;
        if (provider === 'gemini') {
            endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
            headers = { 'Content-Type': 'application/json' };
            requestBody = { contents: [{ role: 'user', parts: [{ text: '你是一个只输出 JSON 数据的 API 接口。' + prompt }] }], generationConfig: { temperature: 1.0 } };
        } else {
            endpoint = `${url}/v1/chat/completions`;
            headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
            requestBody = { model, messages: [{ role: 'system', content: '你是一个只输出 JSON 数据的 API 接口。' }, { role: 'user', content: prompt }], temperature: 1.0 };
        }
        try {
            let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
            content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
            const m = content.match(/\[[\s\S]*\]/);
            results = JSON.parse(m ? m[0] : content);
        } catch (e) { results = null; }
    }

    agg.forEach((g, i) => {
        const row = Array.isArray(results) ? results.find(r => Number(r.i) === i + 1) : null;
        const texts = (row && Array.isArray(row.texts) && row.texts.length) ? row.texts : null;
        for (let n = 0; n < g.count; n++) {
            const comment = String((texts && texts[n]) || (g.kind === 'story' ? '好好看' : '真好看！')).slice(0, 80);
            const extra = {
                storyId: g.refId || '',
                thumb: g.thumb || '',
                replyTarget: g.kind,
                thread: [(g.kind === 'story' ? '对方快拍：' : '对方帖子：') + (g.caption || ''), '你：' + comment]
            };
            if (g.kind === 'post' && g.refId) extra.postId = g.refId;
            // 补发时按任务本该触发的时刻作为通知时间（从发布时间起算，而不是打开 App 的时刻）
            if (g.dueAt && g.dueAt < Date.now()) extra.timestamp = g.dueAt;
            igAddNotification(g.charId, g.kind === 'story' ? 'storyComment' : 'comment', comment, extra);
            if (comment.includes('@' + myHandle)) igAddNotification(g.charId, 'mention', '', Object.assign({}, extra, { mentionIn: g.kind === 'story' ? 'story' : 'comment' }));
        }
    });
}

async function igRunReplyEngine() {
    const tasks = igGetReplyTasks();
    if (!tasks.length) return;
    const now = Date.now();
    const due = tasks.filter(t => !t.done && (t.dueAt || 0) <= now);
    if (!due.length) return;
    const items = [];
    due.forEach(t => {
        if (Array.isArray(t.members) && t.members.length) {
            t.members.forEach(m => items.push({
                charId: m.charId, kind: t.kind, caption: t.caption || '', thumb: t.thumb || '', refId: t.refId || '', count: m.count || 1, dueAt: t.dueAt
            }));
        } else if (t.charId) { // 兼容旧任务结构
            items.push({ charId: t.charId, kind: t.kind, caption: t.caption || '', thumb: t.thumb || '', refId: t.refId || '', count: 1, dueAt: t.dueAt });
        }
    });
    if (!items.length) { due.forEach(t => { t.done = true; }); }
    else {
        try { await igBatchReplyComments(items); }
        catch (e) {
            items.forEach(it => igAddNotification(it.charId, it.kind === 'story' ? 'storyComment' : 'comment', '真好看！', Object.assign({ replyTarget: it.kind, storyId: it.refId || '' }, (it.dueAt && it.dueAt < Date.now()) ? { timestamp: it.dueAt } : {})));
        }
    }
    due.forEach(t => { t.done = true; t.repliedAt = Date.now(); });
    if (typeof saveData === 'function') saveData();
}

function igInitReplyEngine() {
    // 启动即检查一次（App 被划掉后重新打开，把所有到期任务合并成一次 API 补发）
    setTimeout(() => igRunReplyEngine(), 1500);
    // 运行中定时巡检
    setInterval(() => igRunReplyEngine(), 60000);
    // 切到前台时再查一次
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) igRunReplyEngine();
    });
}

// ===== Instagram 通知：角色点赞/评论/关注/回复快拍/发布快拍 =====
function igGetNotifications() {
    if (!Array.isArray(db.igNotifications)) db.igNotifications = [];
    return db.igNotifications;
}

function igAddNotification(charId, type, text, extra) {
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return;
    const list = igGetNotifications();
    const item = Object.assign({
        id: 'n_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
        charId,
        type,
        name: igCharDisplayName(c),
        avatar: c.avatar || '',
        text: String(text || '').slice(0, 80),
        timestamp: Date.now(),
        read: false
    }, extra || {});
    list.unshift(item);
    if (list.length > 200) list.length = 200;
    if (typeof saveData === 'function') saveData();
    igUpdateNotifBadge();
    // 社交 APP 通知栏：角色关注 / 角色主动发帖 → 顶部 iOS 横幅
    try {
        if (window.MieSocialNotify) {
            if (type === 'follow') {
                MieSocialNotify.show({ app: 'instagram', lead: item.name, body: '关注了你', dedupeKey: 'ig-follow-' + charId + '-' + Math.floor(Date.now() / 4000) });
            } else if (type === 'post') {
                let cap = '';
                try {
                    const posts = (db.igCharPosts && Array.isArray(db.igCharPosts[charId])) ? db.igCharPosts[charId] : [];
                    const post = posts.find(p => p && p.id === (extra && extra.postId)) || posts[0];
                    cap = String((post && post.desc) || '').replace(/\s+/g, ' ').trim();
                } catch (e) { cap = ''; }
                if (cap.length > 36) cap = cap.slice(0, 36).replace(/[，。！？,.!?;；：:\s]+$/, '') + '…';
                MieSocialNotify.show({ app: 'instagram', lead: item.name, body: '发布了一条新帖子' + (cap ? '：' + cap : ''), dedupeKey: 'ig-post-' + (extra && extra.postId || item.id) });
            }
        }
    } catch (e) { /* 横幅异常不影响通知落库 */ }
    const screen = document.getElementById('ig-notif-screen');
    if (screen && screen.classList.contains('active') && typeof igRenderNotifications === 'function') igRenderNotifications();
}

function igUnreadNotifCount() {
    return igGetNotifications().filter(n => !n.read).length;
}

function igUpdateNotifBadge() {
    const n = igUnreadNotifCount();
    document.querySelectorAll('.ig-nav-btn[data-ig-nav="notify"] .ig-nav-badge').forEach(badge => {
        badge.textContent = n > 99 ? '99+' : String(n);
        badge.style.display = n ? 'block' : 'none';
    });
}

function igNotifAgo(ts) {
    const m = Math.floor((Date.now() - (ts || Date.now())) / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + '分钟';
    const h = Math.floor(m / 60);
    if (h < 24) return h + '小时';
    const d = Math.floor(h / 24);
    if (d < 7) return d + '天';
    const dt = new Date(ts);
    return (dt.getMonth() + 1) + '月' + dt.getDate() + '日';
}

function igNotifGroup(ts) {
    const now = Date.now();
    const t = ts || now;
    const d = (now - t) / 86400000;
    // 自然日「昨天」：落在昨天 00:00 ~ 今天 00:00 之间
    const today0 = new Date(); today0.setHours(0, 0, 0, 0);
    const todayStart = today0.getTime();
    if (t >= todayStart - 86400000 && t < todayStart) return '昨天';
    if (d < 3) return '精选动态';
    if (d < 7) return '过去 7 天';
    if (d < 30) return '过去 30 天';
    return '更早';
}
const IG_NOTIF_VERB = {
    like: '赞了你的帖子',
    comment: '评论了你的帖子',
    follow: '关注了你',
    reply: '回复了你的评论',
    storyReply: '回复了你的快拍',
    storyComment: '评论了你的快拍',
    storyPost: '发布了快拍照片',
    post: '刚刚分享了一篇帖子',
    mention: '提到了你'
};

function igGetMyHandle() {
    try {
        const me = igGetMyInfo();
        return String((me && (me.handle || me.name)) || 'uwu用户123').replace(/^@+/, '').trim() || 'uwu用户123';
    } catch (e) { return 'uwu用户123'; }
}

// 多个角色短时间发快拍合并成一条：A 和其他 N 位用户 近期发布了快拍（2 小时内合并，24 小时内追加）
function igAddStoryPostNotification(charId, story) {
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return;
    const list = igGetNotifications();
    const now = Date.now();
    const thumb = story && story.img && String(story.img).startsWith('data:') ? story.img : '';
    const name = igCharDisplayName(c);
    const recent = list.find(n => n.type === 'storyPost' && Array.isArray(n.users) && n.users.length && (now - (n.timestamp || 0)) < 24 * 3600000);
    const already = recent && recent.users.some(u => u.charId === charId);
    const hit = recent && !already && !recent.read && (now - (recent.timestamp || 0)) < 2 * 3600000 ? recent : null;
    const bump = obj => { obj.timestamp = now; obj.read = false; if (thumb) obj.thumb = thumb; const i = list.indexOf(obj); if (i > 0) { list.splice(i, 1); list.unshift(obj); } };
    if (hit) {
        hit.users.push({ charId, name, avatar: c.avatar || '', thumb });
        bump(hit);
    } else if (already) {
        // 这个角色已经在这条合并通知里了：只刷新时间和已读状态，不重复建一条
        bump(recent);
    } else {
        list.unshift({
            id: 'n_' + now + '_' + Math.floor(Math.random() * 100000) + 's',
            charId, type: 'storyPost', name, avatar: c.avatar || '', text: '',
            timestamp: now, read: false,
            users: [{ charId, name, avatar: c.avatar || '', thumb }],
            thumb
        });
        if (list.length > 200) list.length = 200;
    }
    if (typeof saveData === 'function') saveData();
    if (typeof igUpdateNotifBadge === 'function') igUpdateNotifBadge();
    const screen = document.getElementById('ig-notif-screen');
    if (screen && screen.classList.contains('active') && typeof igRenderNotifications === 'function') igRenderNotifications();
}

function igNotifLikers(n) {
    if (Array.isArray(n.likers) && n.likers.length) return n.likers;
    return [{ charId: n.charId, name: n.name || '角色', avatar: n.avatar || '' }];
}

// 点赞通知合并：同一帖子 24 小时内的多个角色点赞合成一条（A、B 和其他用户赞了你的帖子）
function igAddLikeNotification(charId, postId) {
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return;
    const list = igGetNotifications();
    const now = Date.now();
    const name = igCharDisplayName(c);
    const avatar = c.avatar || '';
    const target = postId
        ? list.find(n => n && n.type === 'like' && n.postId === postId && (now - (n.timestamp || now)) < 86400000)
        : null;
    if (target) {
        if (!Array.isArray(target.likers)) target.likers = [{ charId: target.charId, name: target.name, avatar: target.avatar }];
        if (!target.likers.some(l => l.charId === charId)) target.likers.push({ charId, name, avatar });
        target.read = false;
        target.timestamp = now;
        if (typeof saveData === 'function') saveData();
        igUpdateNotifBadge();
        const scr = document.getElementById('ig-notif-screen');
        if (scr && scr.classList.contains('active') && typeof igRenderNotifications === 'function') igRenderNotifications();
        return;
    }
    igAddNotification(charId, 'like', '', { postId: postId || '', likers: [{ charId, name, avatar }] });
}

function igRenderNotifications() {
    const list = document.getElementById('ig-notif-list');
    if (!list) return;
    const nameEl = document.getElementById('ig-notif-username');
    if (nameEl) {
        const me = igGetMyInfo();
        nameEl.textContent = me.handle || me.name || 'uwu用户123';
    }
    const items = igGetNotifications();
    if (!items.length) {
        list.innerHTML = '<div style="text-align:center;color:#b0b0b8;font-size:calc(13px * var(--app-font-scale, 1));padding:60px 20px;">暂无通知</div>';
        return;
    }
    const groupNames = ['精选动态', '昨天', '过去 7 天', '过去 30 天', '更早'];
    const grouped = {};
    groupNames.forEach(g => { grouped[g] = []; });
    items.forEach(n => { const g = igNotifGroup(n.timestamp); (grouped[g] || grouped['更早']).push(n); });
    // 组内按时间倒序（补发多条通知时保证顺序正确）
    groupNames.forEach(g => grouped[g].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)));

    const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.3-4.8-9.6-8.5C.4 9 2.1 5.5 5.6 4.8c2.2-.4 4.3.5 5.4 2.4 1.1-1.9 3.2-2.8 5.4-2.4 3.5.7 5.2 4.2 3.2 7.7C19.3 16.2 12 21 12 21z" fill="#fff"/></svg>';
    const esc = igEscapeHtml;

    list.innerHTML = groupNames.map(g => {
        if (!grouped[g].length) return '';
        return `<div class="ig-notif-section-title">${g}</div>` + grouped[g].map(n => {
            const storyThread = n.type === 'storyReply' || n.type === 'storyComment';
            const hasStoryRing = n.type === 'storyPost' && !(Array.isArray(n.users) && n.users.length > 1); // 彩色环只在角色发布快拍时显示
            const posts = (db.igCharPosts && db.igCharPosts[n.charId]) || [];
            let myPosts = [];
            try { myPosts = igGetPosts() || []; } catch (e) { myPosts = []; }
            let allCharPosts = [];
            try { Object.keys(db.igCharPosts || {}).forEach(k => { if (Array.isArray(db.igCharPosts[k])) allCharPosts = allCharPosts.concat(db.igCharPosts[k]); }); } catch (e) {}
            const postObj = n.postId ? (posts.find(p => p && p.id === n.postId) || myPosts.find(p => p && p.id === n.postId) || allCharPosts.find(p => p && p.id === n.postId)) : null;
            const postImg = (postObj && postObj.img) || (posts.find(p => p && p.img) || {}).img || '';
            const thumb = n.thumb || postImg;
            let avatarHtml = '';
            let textHtml = '';
            if (n.type === 'like') {
                const likers = igNotifLikers(n);
                const av1 = likers[0].avatar || n.avatar || IG_DEFAULT_AVATAR;
                const av2 = likers[1] ? (likers[1].avatar || IG_DEFAULT_AVATAR) : '';
                avatarHtml = av2
                    ? `<div class="ig-notif-likeavatar double"><img class="a1" src="${av1}" onerror="this.src=IG_DEFAULT_AVATAR"><img class="a2" src="${av2}" onerror="this.src=IG_DEFAULT_AVATAR"><span class="ig-notif-heart-badge">${HEART_SVG}</span></div>`
                    : `<div class="ig-notif-likeavatar single"><img class="a1" src="${av1}" onerror="this.src=IG_DEFAULT_AVATAR"><span class="ig-notif-heart-badge">${HEART_SVG}</span></div>`;
                const names = likers.slice(0, 2).map(l => `<b>${esc(l.name || '角色')}</b>`).join('、');
                const tail = likers.length > 1 ? ' 和其他用户赞了你的帖子。' : ' 赞了你的帖子。';
                textHtml = names + tail;
            } else if (n.type === 'storyPost' && Array.isArray(n.users) && n.users.length > 1) {
                // 多个角色同时发快拍：A 和其他 N 位用户 近期发布了快拍（叠放两个彩环头像）
                const us = n.users;
                const u1 = us[0], u2 = us[1];
                avatarHtml = `<div class="ig-notif-storystack"><div class="ig-notif-ring s1"><img class="ig-notif-avatar" src="${u1.avatar || IG_DEFAULT_AVATAR}" onerror="this.src=IG_DEFAULT_AVATAR"></div><div class="ig-notif-ring s2"><img class="ig-notif-avatar" src="${u2.avatar || IG_DEFAULT_AVATAR}" onerror="this.src=IG_DEFAULT_AVATAR"></div></div>`;
                textHtml = `<b>${esc(u1.name || '角色')}</b> 和其他 ${us.length - 1} 位用户 近期发布了快拍。`;
            } else if (n.type === 'followGrowth') {
                // 发帖涨粉的路人粉丝通知：不依赖角色 charId
                avatarHtml = `<div><img class="ig-notif-avatar" src="${n.avatar || IG_DEFAULT_AVATAR}" onerror="this.src=IG_DEFAULT_AVATAR"></div>`;
                const cnt = Math.max(1, Number(n.count) || 1);
                const first = esc((Array.isArray(n.names) && n.names[0]) || n.name || '新粉丝');
                textHtml = cnt > 1
                    ? `<b>${first}</b> 等 ${cnt.toLocaleString('en-US')} 人关注了你。`
                    : `<b>${first}</b> 关注了你。`;
            } else {
                avatarHtml = `<div class="${hasStoryRing ? 'ig-notif-ring' : ''}"><img class="ig-notif-avatar" src="${n.avatar || IG_DEFAULT_AVATAR}" onerror="this.src=IG_DEFAULT_AVATAR"></div>`;
                let verb = IG_NOTIF_VERB[n.type] || n.type;
                if (n.type === 'mention') verb = n.mentionIn === 'comment' ? '在评论中提到了你' : (n.mentionIn === 'story' ? '在快拍中提到了你' : '在帖子中提到了你');
                const noText = n.type === 'post' || n.type === 'storyPost' || n.type === 'mention';
                const text = (!noText && n.text) ? '：' + esc(n.text) : '。';
                textHtml = `<b>${esc(n.name || '角色')}</b> ${esc(verb)}${text}`;
            }
            return `
        <div class="ig-notif-row ${n.read ? '' : 'unread'}" data-notif-id="${esc(n.id || '')}">
            <div class="ig-notif-avatar-slot">${avatarHtml}</div>
            <div class="ig-notif-body">
                <div class="ig-notif-text">${textHtml}<span class="ig-notif-time">${igNotifAgo(n.timestamp)}</span></div>
                ${storyThread ? `<div class="ig-notif-replybox">
                    <input class="ig-notif-reply-input" type="text" placeholder="回复…">
                    <button class="ig-notif-reply-send">发送</button>
                </div>` : ''}
            </div>
            ${n.type === 'follow' && !n.followBackDone ? '<button class="ig-notif-follow-btn">回关</button>' : ''}
            ${thumb ? `<img class="ig-notif-thumb" src="${thumb}" onerror="this.style.display='none'">` : ''}
        </div>`;
        }).join('');
    }).join('');

    list.querySelectorAll('.ig-notif-row').forEach(row => {
        const n = items.find(x => x.id === row.dataset.notifId);
        if (!n) return;
        const markRead = () => {
            n.read = true;
            if (typeof saveData === 'function') saveData();
            igUpdateNotifBadge();
        };
        const replyBox = row.querySelector('.ig-notif-replybox');
        row.addEventListener('click', () => {
            markRead();
            if (replyBox) {
                const open = replyBox.style.display === 'flex';
                replyBox.style.display = open ? 'none' : 'flex';
                if (!open) replyBox.querySelector('.ig-notif-reply-input')?.focus();
                return;
            }
            if ((db.characters || []).some(c => c.id === n.charId)) igOpenCharProfile(n.charId);
            else if (n.type === 'followGrowth' && n.postId && typeof igOpenPostDetail === 'function') igOpenPostDetail(n.postId);
        });
        row.querySelector('.ig-notif-follow-btn')?.addEventListener('click', e => {
            e.stopPropagation();
            markRead();
            if (!db.igFollowState) db.igFollowState = {};
            db.igFollowState[n.charId] = true;
            n.followBackDone = true;
            if (typeof saveData === 'function') saveData();
            igRenderNotifications();
        });
        replyBox?.addEventListener('click', e => e.stopPropagation());
        replyBox?.querySelector('.ig-notif-reply-send')?.addEventListener('click', e => {
            e.stopPropagation();
            const input = replyBox.querySelector('.ig-notif-reply-input');
            const text = (input?.value || '').trim();
            if (!text) return;
            if (input) input.value = '';
            replyBox.style.display = 'none';
            markRead();
            igSendStoryThreadReply(n, text);
        });
    });
}
function igMarkAllNotifRead() {
    igGetNotifications().forEach(n => { n.read = true; });
    if (typeof saveData === 'function') saveData();
    igUpdateNotifBadge();
}

function igBindNotifications() {
    document.getElementById('ig-notif-back')?.addEventListener('click', () => {
        window.__isBackNavigation = true;
        switchScreen('instagram-screen');
        window.__isBackNavigation = false;
    });
    igUpdateNotifBadge();
}

// Instagram 首页快拍栏渲染：你的快拍 + 最多 4 个角色，有活跃快拍的角色排前面
function renderInstagramStories() {
    const row = document.getElementById('ig-stories-row');
    if (!row) return;
    const info = igGetMyInfo();
    const myActive = igActiveIgStories('me');
    const myUnseen = myActive.some(s => !s.seen);
    const chars = (db.characters || []).slice();
    const hasActive = c => igActiveIgStories(c.id).length > 0;
    // 有快拍的角色往前排，其余按原顺序往后排，最多显示 4 个
    const ordered = chars.filter(hasActive).concat(chars.filter(c => !hasActive(c))).slice(0, 4);
    row.innerHTML = `
        <button class="ig-story-item" data-story="me">
            <div class="ig-story-avatar-wrap">
                <div class="ig-story-ring ${myUnseen ? '' : 'plain'}"><img src="${info.avatar}" alt="${info.name}"></div>
                <div class="ig-story-plus">+</div>
            </div>
            <span class="ig-story-name">你的快拍</span>
        </button>
        ${ordered.map(c => {
            const act = igActiveIgStories(c.id);
            const unseen = act.some(s => !s.seen);
            // 有未看快拍 → 彩圈；快拍已看过但还在时效内 → 灰圈；快拍过期/没有 → 不显示框
            const ringCls = !act.length ? 'none' : (unseen ? '' : 'plain');
            return `
        <button class="ig-story-item" data-story="${c.id}">
            <div class="ig-story-ring ${ringCls}"><img src="${c.avatar || ''}" alt="${c.name || ''}" onerror="this.style.visibility='hidden'"></div>
            <span class="ig-story-name">${c.name || c.realName || '角色'}</span>
        </button>`;
        }).join('')}
    `;
    row.querySelectorAll('.ig-story-item[data-story]').forEach(item => {
        item.addEventListener('click', () => {
            const cid = item.dataset.story;
            if (cid === 'me' && !igActiveIgStories('me').length) return;
            if (cid !== 'me' && !igActiveIgStories(cid).length) return; // 快拍已过期，不响应点击
            igOpenStoryViewer(cid);
        });
    });
}

// ===== Instagram 快拍：数据 + 全屏播放器 =====
const IG_STORY_TTL = 24 * 60 * 60 * 1000;
const IG_STORY_DURATION = 5000;
let igStoryState = null;

function igGetStories() {
    if (!db.igStories) db.igStories = {};
    return db.igStories;
}

function igActiveIgStories(charId) {
    const now = Date.now();
    const list = (igGetStories()[charId] || []).filter(s => s && s.expiresAt > now);
    if (list.length !== (igGetStories()[charId] || []).length) {
        igGetStories()[charId] = list;
        if (typeof saveData === 'function') saveData();
    }
    return list.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

function igStoryUsers() {
    const all = igGetStories();
    return Object.keys(all)
        .filter(cid => igActiveIgStories(cid).length > 0)
        .sort((a, b) => {
            const la = Math.max.apply(null, igActiveIgStories(a).map(s => s.timestamp || 0));
            const lb = Math.max.apply(null, igActiveIgStories(b).map(s => s.timestamp || 0));
            return lb - la;
        });
}

function igStoryLoad(userIndex, storyIndex) {
    const st = igStoryState;
    const ov = document.getElementById('ig-story-viewer');
    if (!st || !ov) return;
    st.userIndex = userIndex;
    st.stories = igActiveIgStories(st.users[userIndex]);
    if (!st.stories.length) { igStoryNext(); return; }
    st.index = Math.max(0, Math.min(storyIndex, st.stories.length - 1));
    st.elapsed = 0;
    st.last = 0;
    const s = st.stories[st.index];
    const isMe = st.users[userIndex] === 'me';
    const c = (db.characters || []).find(x => x.id === st.users[userIndex]);
    const me = igGetMyInfo();
    const avatar = ov.querySelector('#ig-story-avatar');
    avatar.src = isMe ? me.avatar : ((c && c.avatar) || IG_DEFAULT_AVATAR);
    ov.querySelector('#ig-story-name').textContent = isMe ? (me.handle || me.name) : (igCharDisplayName(c || { id: st.users[userIndex] }) || '角色');
    const replyBar = ov.querySelector('.ig-story-reply');
    if (replyBar) replyBar.style.display = isMe ? 'none' : '';
    ov.querySelector('#ig-story-time').textContent = igStoryAgo(s.timestamp);
    ov.querySelector('#ig-story-media').src = igStoryMedia(s);
    const capEl = ov.querySelector('#ig-story-caption');
    if (capEl) {
        capEl.textContent = s.caption || '';
        capEl.style.display = '';
    }
    ov.querySelector('#ig-story-progress').innerHTML = st.stories.map((_, i) =>
        `<div class="ig-story-seg" data-idx="${i}"><i style="width:${i < st.index ? 100 : 0}%"></i></div>`
    ).join('');
    if (!s.seen) {
        s.seen = true;
        if (typeof saveData === 'function') saveData();
        if (typeof renderInstagramStories === 'function') renderInstagramStories();
    }
}

// 快拍配图：独立生图优先；否则引用当次帖子配图（不复制 base64，省 5MB 配额）
function igStoryMedia(s) {
    if (!s) return '';
    if (s.img) return s.img;
    const posts = (db.igCharPosts && db.igCharPosts[s.charId]) || [];
    const post = posts.find(p => p && p.id === s.imgRef);
    if (post && post.img) return post.img;
    return igMakeTextImage(s.caption || 'NO PHOTO', 1080, 1920);
}

function igStoryAgo(ts) {
    const m = Math.floor((Date.now() - (ts || Date.now())) / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟';
    const h = Math.floor(m / 60);
    if (h < 24) return h + ' 小时';
    return Math.floor(h / 24) + ' 天';
}

function igStoryLoop(ts) {
    const st = igStoryState;
    const ov = document.getElementById('ig-story-viewer');
    if (!st || !ov || ov.style.display === 'none') return;
    if (!st.last) st.last = ts;
    const dt = ts - st.last;
    st.last = ts;
    if (!st.paused) st.elapsed += dt;
    const fill = ov.querySelector(`#ig-story-progress .ig-story-seg[data-idx="${st.index}"] i`);
    if (fill) fill.style.width = Math.min(100, (st.elapsed / IG_STORY_DURATION) * 100) + '%';
    if (st.elapsed >= IG_STORY_DURATION) igStoryNext();
    if (igStoryState === st) st.raf = requestAnimationFrame(igStoryLoop);
}

function igStoryNext() {
    const st = igStoryState;
    if (!st) return;
    if (st.index + 1 < st.stories.length) { igStoryLoad(st.userIndex, st.index + 1); return; }
    if (st.userIndex + 1 < st.users.length) { igStoryLoad(st.userIndex + 1, 0); return; }
    igCloseStoryViewer();
}

function igStoryPrev() {
    const st = igStoryState;
    if (!st) return;
    if (st.elapsed > 1000) { igStoryLoad(st.userIndex, st.index); return; }
    if (st.index > 0) { igStoryLoad(st.userIndex, st.index - 1); return; }
    if (st.userIndex > 0) {
        const prev = st.userIndex - 1;
        const list = igActiveIgStories(st.users[prev]);
        igStoryLoad(prev, Math.max(0, list.length - 1));
    }
}

function igOpenStoryViewer(charId) {
    const ov = document.getElementById('ig-story-viewer');
    if (!ov) return;
    const users = igStoryUsers();
    if (!users.length) return;
    igCloseStoryViewer();
    const userIndex = Math.max(0, users.indexOf(charId));
    igStoryState = { users, userIndex, stories: [], index: 0, elapsed: 0, last: 0, paused: false, raf: 0 };
    ov.style.display = 'flex';
    igStoryLoad(userIndex, 0);
    igStoryState.raf = requestAnimationFrame(igStoryLoop);
}

function igCloseStoryViewer() {
    const ov = document.getElementById('ig-story-viewer');
    if (igStoryState && igStoryState.raf) cancelAnimationFrame(igStoryState.raf);
    igStoryState = null;
    if (!ov) return;
    ov.style.display = 'none';
    const input = ov.querySelector('#ig-story-reply-input');
    if (input) input.value = '';
}

function igBindStoryViewer() {
    const ov = document.getElementById('ig-story-viewer');
    if (!ov || ov.dataset.bound) return;
    ov.dataset.bound = '1';
    ov.querySelector('#ig-story-close').addEventListener('click', igCloseStoryViewer);
    const replyInput = ov.querySelector('#ig-story-reply-input');
    ov.querySelector('#ig-story-reply-send').addEventListener('click', () => {
        const text = (replyInput?.value || '').trim();
        if (!text) { showToast('请输入回复'); return; }
        showToast('已回复');
        if (replyInput) replyInput.value = '';
        const st = igStoryState;
        if (!st || st.users[st.userIndex] === 'me') return;
        const s = st.stories[st.index];
        igNotifyStoryReply(st.users[st.userIndex], text, {
            thread: (s && Array.isArray(s.thread)) ? s.thread : [],
            storyId: (s && s.id) || '',
            extra: { thumb: s ? igStoryMedia(s) : '' }
        });
    });
    ov.querySelector('#ig-story-like').addEventListener('click', () => showToast('已赞'));
    let touchHandled = false;
    const tapPrev = () => { if (!touchHandled) igStoryPrev(); };
    const tapNext = () => { if (!touchHandled) igStoryNext(); };
    ov.querySelector('#ig-story-tap-left').addEventListener('click', tapPrev);
    ov.querySelector('#ig-story-tap-right').addEventListener('click', tapNext);
    let sx = 0, sy = 0, pressTimer = null, held = false;
    ov.addEventListener('touchstart', (e) => {
        if (e.target.closest('#ig-story-reply-input, #ig-story-reply-send, #ig-story-like, #ig-story-close')) return;
        const t = e.touches[0];
        sx = t.clientX; sy = t.clientY; held = false;
        pressTimer = setTimeout(() => {
            held = true;
            if (igStoryState) igStoryState.paused = true;
        }, 350);
    }, { passive: true });
    ov.addEventListener('touchmove', () => {
        if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    }, { passive: true });
    ov.addEventListener('touchend', (e) => {
        if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
        if (!igStoryState) return;
        if (held) {
            igStoryState.paused = false;
            held = false;
            return;
        }
        const t = e.changedTouches[0];
        const dx = t.clientX - sx, dy = t.clientY - sy;
        touchHandled = true;
        setTimeout(() => { touchHandled = false; }, 400);
        if (dy > 70 && Math.abs(dy) > Math.abs(dx)) { igCloseStoryViewer(); return; }
        if (Math.abs(dx) > 60) { dx < 0 ? igStoryNext() : igStoryPrev(); return; }
        (t.clientX < window.innerWidth * 0.35 ? igStoryPrev : igStoryNext)();
    }, { passive: true });
}

// ===== Instagram 新帖子页面 =====
const IG_PHOTOS_KEY = 'uwu_ig_photos';
const IG_POSTS_KEY = 'uwu_ig_posts';

function igGetPhotos() {
    try {
        const raw = JSON.parse(localStorage.getItem(IG_PHOTOS_KEY)) || [];
        // 兼容旧格式（纯字符串）
        return raw.map(p => (typeof p === 'string' ? { img: p, desc: '' } : p));
    } catch (e) { return []; }
}
function igSavePhotos(photos) { localStorage.setItem(IG_PHOTOS_KEY, JSON.stringify(photos)); }
function igGetPosts() {
    try { return JSON.parse(localStorage.getItem(IG_POSTS_KEY)) || []; } catch (e) { return []; }
}
function igSavePosts(posts) { localStorage.setItem(IG_POSTS_KEY, JSON.stringify(posts)); }

// Ins 内"我"的资料：完全独立于微信的人设/资料。
// 首次使用时从当前人设播种一次初始值，之后只读写 db.igProfile，两边互不影响。
function igGetMyInfo() {
    if (!db.igProfile) {
        let seed = { name: 'uwu用户123', avatar: 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg', bio: '' };
        let activePersona = null;
        if (db.activePersonaId) activePersona = db.myPersonaPresets.find(p => p.id === db.activePersonaId);
        if (!activePersona && db.myPersonaPresets && db.myPersonaPresets.length > 0) activePersona = db.myPersonaPresets[0];
        if (activePersona) {
            seed.name = activePersona.name || seed.name;
            seed.avatar = activePersona.avatar || seed.avatar;
            seed.bio = activePersona.persona || '';
        } else if (db.characters && db.characters.length > 0) {
            seed.name = db.characters[0].myName || seed.name;
            seed.avatar = db.characters[0].myAvatar || seed.avatar;
        }
        db.igProfile = { name: seed.name, handle: seed.name, avatar: seed.avatar, bio: seed.bio, followers: 21, following: 4, popularity: 'unknown' };
        if (typeof saveData === 'function') saveData();
    }
    return {
        name: db.igProfile.name || 'uwu用户123',
        handle: db.igProfile.handle || db.igProfile.name || 'uwu用户123',
        avatar: db.igProfile.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg',
        bio: db.igProfile.bio || '',
        followers: (typeof db.igProfile.followers === 'number') ? db.igProfile.followers : 21,
        following: (typeof db.igProfile.following === 'number') ? db.igProfile.following : 4,
        popularity: db.igProfile.popularity || 'unknown'
    };
}

// 选择中的图片（页面临时状态）
let igSelectedPhoto = null;
let igComposeMode = 'post';

function igSetComposeMode(mode) {
    igComposeMode = mode === 'story' ? 'story' : 'post';
    document.querySelectorAll('#ig-compose-switch button').forEach(b => {
        b.classList.toggle('active', b.dataset.composeMode === igComposeMode);
    });
    const title = document.querySelector('#ig-new-post-screen .title');
    if (title) title.textContent = igComposeMode === 'story' ? '新快拍' : '新帖子';
}

function igRenderGallery() {
    const grid = document.getElementById('ig-newpost-gallery');
    if (!grid) return;
    const photos = igGetPhotos();
    grid.innerHTML = `
        <div id="ig-newpost-camera" title="上传图片" style="background:#111;aspect-ratio:1;cursor:pointer;display:flex;align-items:center;justify-content:center;box-sizing:border-box;">
            <svg viewBox="0 0 24 24" style="width:28px;height:28px;" fill="none" stroke="#ffffff" stroke-width="1.8"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>
        </div>
        ${photos.map(p => `
            <div class="ig-photo-cell ${igSelectedPhoto === p.img ? 'selected' : ''}" data-photo="${p.img}" style="aspect-ratio:1;overflow:hidden;cursor:pointer;position:relative;">
                <img src="${p.img}" style="width:100%;height:100%;object-fit:cover;display:block;">
                ${igSelectedPhoto === p.img ? '<div style="position:absolute;top:4px;right:4px;width:18px;height:18px;border-radius:50%;background:#3897f0;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:calc(11px * var(--app-font-scale, 1));color:#fff;">✓</div>' : ''}
            </div>`).join('')}
    `;
    document.getElementById('ig-newpost-camera')?.addEventListener('click', () => {
        document.getElementById('ig-newpost-input')?.click();
    });
    grid.querySelectorAll('.ig-photo-cell').forEach(cell => {
        cell.addEventListener('click', () => {
            igSelectedPhoto = cell.dataset.photo;
            const img = document.getElementById('ig-newpost-preview-img');
            if (img) { img.src = igSelectedPhoto; img.style.display = 'block'; }
            document.getElementById('ig-newpost-edit').style.display = 'block';
            igRenderGallery();
        });
        // 长按 500ms 删除图片
        let pressTimer = null;
        const startPress = () => {
            pressTimer = setTimeout(() => {
                pressTimer = null;
                if (confirm('删除这张图片？')) {
                    const list = igGetPhotos().filter(p => p.img !== cell.dataset.photo);
                    igSavePhotos(list);
                    if (igSelectedPhoto === cell.dataset.photo) {
                        igSelectedPhoto = null;
                        const img = document.getElementById('ig-newpost-preview-img');
                        if (img) { img.style.display = 'none'; img.src = ''; }
                        document.getElementById('ig-newpost-edit').style.display = 'none';
                    }
                    igRenderGallery();
                    showToast('已删除');
                }
            }, 500);
        };
        const cancelPress = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
        cell.addEventListener('touchstart', startPress, { passive: true });
        cell.addEventListener('touchend', cancelPress);
        cell.addEventListener('touchmove', cancelPress);
        cell.addEventListener('mousedown', startPress);
        cell.addEventListener('mouseup', cancelPress);
        cell.addEventListener('mouseleave', cancelPress);
    });
}

// 编辑图片描述弹窗
function igOpenDescEditor() {
    if (!igSelectedPhoto) return;
    const photos = igGetPhotos();
    const item = photos.find(p => p.img === igSelectedPhoto);
    let overlay = document.getElementById('ig-desc-modal');
    if (overlay) overlay.remove();
    overlay = document.createElement('div');
    overlay.id = 'ig-desc-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:9999;display:flex;align-items:center;justify-content:center;';
    overlay.innerHTML = `
        <div style="width:360px;max-width:88%;background:#fff;padding:18px;border-radius:16px;">
            <h3 style="margin:0 0 10px 0;font-size:calc(15px * var(--app-font-scale, 1));color:#1a1a1a;">图片描述</h3>
            <textarea id="ig-desc-input" placeholder="写点描述..." style="width:100%;height:90px;resize:none;border:1px solid #d3e3f8;border-radius:12px;padding:10px;font-size:calc(14px * var(--app-font-scale, 1));box-sizing:border-box;outline:none;">${item ? (item.desc || '') : ''}</textarea>
            <div style="display:flex;gap:10px;margin-top:12px;justify-content:flex-end;">
                <button id="ig-desc-cancel" style="padding:8px 18px;border-radius:12px;border:1px solid #d3e3f8;background:#fff;color:#1a1a1a;cursor:pointer;">取消</button>
                <button id="ig-desc-save" style="padding:8px 22px;border-radius:12px;border:none;background:linear-gradient(135deg,#d0e0fd,#b8d0f8);color:#1a1a1a;font-weight:600;cursor:pointer;">保存</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
    overlay.querySelector('#ig-desc-cancel').addEventListener('click', () => overlay.remove());
    overlay.querySelector('#ig-desc-save').addEventListener('click', () => {
        const desc = overlay.querySelector('#ig-desc-input').value.trim();
        const list = igGetPhotos();
        const it = list.find(p => p.img === igSelectedPhoto);
        if (it) { it.desc = desc; igSavePhotos(list); }
        overlay.remove();
        showToast('描述已保存');
    });
}

// Instagram 个人主页渲染
function igRenderProfileGrid() {
    const grid = document.getElementById('ig-profile-grid');
    const posts = igGetPosts();
    grid.innerHTML = posts.length === 0
        ? '<div style="grid-column:1/-1;text-align:center;color:#999;font-size:calc(13px * var(--app-font-scale, 1));padding:40px 20px;">还没有帖子</div>'
        : posts.map(post => `<div class="ig-profile-cell" data-pid="${post.id}" style="cursor:pointer;"><img src="${post.img}" alt="帖子"></div>`).join('');
    // 点击帖子 → 帖子详情页
    grid.querySelectorAll('.ig-profile-cell').forEach(cell => {
        cell.addEventListener('click', () => igOpenPostDetail(cell.dataset.pid));
    });
}

// 帖子详情页：头部信息 + 大图 + 文案 + 评论列表（可下滑）
function igOpenPostDetail(postId) {
    const post = igGetPosts().find(p => p.id === postId);
    if (!post) return;
    if (!Array.isArray(post.comments)) post.comments = [];
    const info = igGetMyInfo();
    const total = post.comments.length + post.comments.reduce((n, c) => n + (c.replies?.length || 0), 0);
    const rowHtml = (c, isReply) => `
        <div style="display:flex;gap:10px;padding:${isReply ? '6px' : '10px'} 14px;${isReply ? 'margin-left:42px;' : ''}">
            <img src="${c.avatar || IG_DEFAULT_AVATAR}" style="width:${isReply ? 26 : 34}px;height:${isReply ? 26 : 34}px;border-radius:50%;object-fit:cover;flex:none;background:#f0f0f0;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:calc(12.5px * var(--app-font-scale, 1));font-weight:600;color:#1a1a1a;">${igEscapeHtml(c.name)}</div>
                <div style="font-size:calc(13.5px * var(--app-font-scale, 1));color:#262626;margin-top:2px;word-break:break-word;line-height:1.45;">${isReply && c.pname ? `<span style="color:#385185;font-weight:500;">@${igEscapeHtml(c.pname)}</span> ` : ''}${igEscapeHtml(c.text)}</div>
                <div style="font-size:calc(10.5px * var(--app-font-scale, 1));color:#999;margin-top:3px;">${igFormatTime(c.timestamp || Date.now())}</div>
            </div>
        </div>`;
    const cmtsHtml = post.comments.map(c => rowHtml(c) + (c.replies?.length ? c.replies.map(r => rowHtml({ ...r, pname: c.name }, true)).join('') : '')).join('');
    document.getElementById('ig-post-detail-content').innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;padding:12px 14px;">
            <img src="${info.avatar || IG_DEFAULT_AVATAR}" style="width:38px;height:38px;border-radius:50%;object-fit:cover;background:#f0f0f0;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:calc(13.5px * var(--app-font-scale, 1));font-weight:600;color:#1a1a1a;">${igEscapeHtml(info.handle)}</div>
                <div style="font-size:calc(11px * var(--app-font-scale, 1));color:#999;margin-top:1px;">${igFormatTime(post.timestamp || Date.now())}</div>
            </div>
        </div>
        <div class="ig-post-media">
            <img src="${post.img}" style="width:100%;display:block;background:#000;" alt="帖子图片">
        </div>
        <div style="padding:12px 14px 4px;font-size:calc(13.5px * var(--app-font-scale, 1));color:#1a1a1a;line-height:1.5;">${post.desc ? `<span style="font-weight:600;margin-right:6px;">${igEscapeHtml(info.handle)}</span>${igEscapeHtml(post.desc)}` : '<span style="color:#999;">（无文案）</span>'}</div>
        <div style="padding:12px 14px;border-bottom:1px solid #f0f0f0;margin-top:6px;font-size:calc(12.5px * var(--app-font-scale, 1));color:#666;">评论 ${total}</div>
        <div>${cmtsHtml || '<div style="text-align:center;color:#999;font-size:calc(13px * var(--app-font-scale, 1));padding:30px 20px;">还没有评论</div>'}</div>`;
    window.__isBackNavigation = true;
    switchScreen('ig-post-detail-screen');
    window.__isBackNavigation = false;
}

function renderInstagramProfile() {
    const info = igGetMyInfo();
    const posts = igGetPosts();
    document.getElementById('ig-profile-name').textContent = info.handle;
    document.getElementById('ig-profile-username').textContent = info.name;
    const handleEl = document.getElementById('ig-profile-handle');
    if (handleEl) handleEl.textContent = info.name;
    document.getElementById('ig-profile-avatar').src = info.avatar;
    document.getElementById('ig-profile-posts-n').textContent = posts.length;
    document.getElementById('ig-profile-followers-n').textContent = igFmtNum(info.followers);
    document.getElementById('ig-profile-following-n').textContent = info.following;
    const followersDeltaEl = document.getElementById('ig-profile-followers-delta');
    if (followersDeltaEl) {
        let delta7 = 0;
        try {
            const since = Date.now() - 7 * 86400000;
            delta7 = igGetGrowthState().log.reduce((sum, x) => sum + ((x && (Number(x.createdAt) || 0) >= since) ? (Number(x.delta) || 0) : 0), 0);
        } catch (e) { delta7 = 0; }
        followersDeltaEl.textContent = delta7 > 0 ? '+' + igFmtNum(delta7) : '';
    }
    document.getElementById('ig-profile-bio').textContent = info.bio || 'U W U';
    igRenderProfileGrid();
    // 主页 tab 切换（帖子 / 视频）
    document.querySelectorAll('#ig-profile-screen .ig-profile-tab').forEach(tab => {
        if (tab.dataset.igBound) return;
        tab.dataset.igBound = '1';
        tab.addEventListener('click', () => {
            document.querySelectorAll('#ig-profile-screen .ig-profile-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const grid = document.getElementById('ig-profile-grid');
            if (tab.dataset.igTab === 'videos') {
                grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#999;font-size:calc(13px * var(--app-font-scale, 1));padding:40px 20px;">还没有视频</div>';
            } else if (tab.dataset.igTab === 'tagged') {
                grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#999;font-size:calc(13px * var(--app-font-scale, 1));padding:40px 20px;">还没有被标记的照片</div>';
            } else {
                igRenderProfileGrid();
            }
        });
    });
}


const IG_HEART_MARKUP = '<span class="heart-container"><span class="svg-container">' +
    '<svg class="svg-outline" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>' +
    '<svg class="svg-filled" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>' +
    '<svg class="svg-celebrate" viewBox="0 0 24 24"><path d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.5 16.1l-.15-.13C7.14 14.79 4 11.92 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 3.42-3.14 6.29-7.85 10.47l-.15.12z"/></svg>' +
'</span></span>';

const IG_ICONS = {
    heart: IG_HEART_MARKUP,
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" stroke-width="1.8"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5z"/></svg>',
    repost: '<svg viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" stroke-width="1.8"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" stroke-width="1.8"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" stroke-width="1.8"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>'
};
const igLikedPosts = new Set();
const igSavedPosts = new Set();

function igFormatTime(ts) {
    const diff = Date.now() - ts;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 604800000) return Math.floor(diff / 86400000) + ' 天前';
    const d = new Date(ts);
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function igRandInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

// 按热度等级随机生成互动数：点赞 > 转发 > 评论 > 推荐
function igGenerateCounts() {
    const tier = (db.igProfile && db.igProfile.popularity) || 'unknown';
    let likes;
    if (tier === 'top') likes = igRandInt(400000, 2000000);
    else if (tier === 'rising') likes = igRandInt(10000, 100000);
    else likes = igRandInt(0, 40);
    const reposts = likes > 0 ? igRandInt(Math.floor(likes * 0.2), Math.max(Math.floor(likes * 0.2), likes - 1)) : 0;
    const comments = reposts > 0 ? igRandInt(0, reposts - 1) : 0;
    const recommends = comments > 0 ? igRandInt(0, comments - 1) : 0;
    return { likes, reposts, comments, recommends };
}

// 确保每条帖子都有互动数（首次生成后持久化，不再变化）
function igEnsureCounts() {
    const posts = igGetPosts();
    let changed = false;
    posts.forEach(p => {
        if (!p.counts) { p.counts = igGenerateCounts(); changed = true; }
    });
    if (changed) igSavePosts(posts);
    return posts;
}

function igFmtNum(n) {
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + 'w';
    return n.toLocaleString('en-US');
}

// ===== Instagram 发帖涨粉：内容评估 → 本地动态计算流量/转粉 → 分批到账 =====
// 不在代码里写死"照片类型→流量/涨粉"映射：每次发帖让 AI 看原图+文案，现打一组连续分；
// 本地公式只用这些分数 + 账号体量 + 随机波动算曝光、互动和转粉。没配置 API / 看不了图时，
// 用图片像素特征 + 文案特征 + 随机波动本地兜底，依然不是固定题材查表。
const IG_GROWTH_CONFIG = {
    version: 1,
    // 不同账号体量的初始探索曝光基数（后续会被内容分、粉丝量、随机波动、连发衰减大幅拉开）
    exploreBase: { unknown: 1500, rising: 120000, top: 4000000 },
    followerReachRate: [0.12, 0.32],      // 粉丝看到帖子的比例（随画质浮动）
    viralChance: [0.04, 0.26],            // 基础爆款概率 → 吸睛+话题度高时最高概率
    viralMultiplier: [2, 6],              // 爆款时曝光再乘的随机倍数
    likeRate: [0.025, 0.13],              // 曝光→点赞率
    commentRate: [0.012, 0.08],           // 点赞→评论率
    repostRate: [0.015, 0.11],            // 点赞→转发率
    sendRate: [0.008, 0.055],             // 点赞→分享率
    profileVisitRate: [0.008, 0.05],      // 曝光→点进主页率
    followRate: [0.025, 0.26],            // 主页访客→关注率
    directFollowRate: [0.002, 0.008],     // 点赞者直接点关注的比例
    recentPostPenalty: 0.78,              // 短时间连发，后续帖子探索流量衰减系数
    recentPostWindowMs: 2 * 60 * 60 * 1000,
    batchDelays: {                        // 分批延迟到账（毫秒）；可在 db.igGrowth.config.batchDelays 覆盖
        first: [2200, 4800],
        second: [16000, 42000],
        third: [65000, 150000]
    },
    maxLog: 100,
    namePools: {
        prefixes: ['momo', 'luna', 'nini', 'sora', 'mika', 'kiwi', 'lulu', 'yuki', 'nana', 'coco', 'mimi', '阿梨', '小鹿', '七七', '栗子', '椰椰', '阿栀', '桃桃', '泡芙', '小满', '阿葵', '莓莓', '小羊', '阿圆'],
        suffixes: ['', '_', '.jpg', 'oo', 'ing', 'daily', '酱', '同学', '日记', '0912', 'x', 'luv']
    }
};

function igGrowthClamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function igGrowthClamp01(v) { const n = Number(v); return isFinite(n) ? igGrowthClamp(n, 0, 1) : 0; }

function igGetGrowthConfig() {
    const base = IG_GROWTH_CONFIG;
    const custom = (db && db.igGrowth && db.igGrowth.config && typeof db.igGrowth.config === 'object') ? db.igGrowth.config : null;
    if (!custom) return base;
    const cfg = Object.assign({}, base);
    Object.keys(custom).forEach(k => {
        const cv = custom[k];
        const bv = base[k];
        if (cv && typeof cv === 'object' && !Array.isArray(cv) && bv && typeof bv === 'object' && !Array.isArray(bv)) {
            cfg[k] = Object.assign({}, bv, cv);
        } else if (cv !== undefined) {
            cfg[k] = cv;
        }
    });
    return cfg;
}

function igGetGrowthState() {
    if (!db.igGrowth || typeof db.igGrowth !== 'object') db.igGrowth = {};
    const gs = db.igGrowth;
    if (!Array.isArray(gs.pending)) gs.pending = [];
    if (!Array.isArray(gs.log)) gs.log = [];
    return gs;
}

function igAnalyzeImageMetrics(dataUrl) {
    return new Promise(resolve => {
        const fallback = { brightness: 0.5, contrast: 0.2, saturation: 0.4, sharpness: 0.1, colorfulness: 0.2, resolution: 0.5 };
        if (!dataUrl || typeof Image === 'undefined') return resolve(fallback);
        const img = new Image();
        img.onload = () => {
            try {
                const N = 48;
                const canvas = document.createElement('canvas');
                canvas.width = N; canvas.height = N;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, N, N);
                const data = ctx.getImageData(0, 0, N, N).data;
                const lum = new Float32Array(N * N);
                let lumSum = 0, satSum = 0, colorSum = 0;
                for (let i = 0, p = 0; i < data.length; i += 4, p++) {
                    const r = data[i], g = data[i + 1], b = data[i + 2];
                    const l = 0.299 * r + 0.587 * g + 0.114 * b;
                    lum[p] = l; lumSum += l;
                    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
                    satSum += mx > 0 ? (mx - mn) / mx : 0;
                    colorSum += Math.abs(r - g) + Math.abs(g - b) + Math.abs(r - b);
                }
                const mean = lumSum / (N * N);
                let varSum = 0, edgeSum = 0, edgeN = 0;
                for (let y = 0; y < N; y++) {
                    for (let x = 0; x < N; x++) {
                        const p = y * N + x;
                        varSum += (lum[p] - mean) * (lum[p] - mean);
                        if (x < N - 1) { edgeSum += Math.abs(lum[p] - lum[p + 1]); edgeN++; }
                        if (y < N - 1) { edgeSum += Math.abs(lum[p] - lum[p + N]); edgeN++; }
                    }
                }
                resolve({
                    brightness: igGrowthClamp01(mean / 255),
                    contrast: igGrowthClamp01(Math.sqrt(varSum / (N * N)) / 90),
                    saturation: igGrowthClamp01((satSum / (N * N)) / 0.75),
                    sharpness: igGrowthClamp01((edgeSum / Math.max(1, edgeN)) / 42),
                    colorfulness: igGrowthClamp01((colorSum / (N * N)) / 240),
                    resolution: igGrowthClamp01(Math.max(img.width || 0, img.height || 0) / 720)
                });
            } catch (e) { resolve(fallback); }
        };
        img.onerror = () => resolve(fallback);
        img.src = dataUrl;
    });
}

function igLocalFanNames(list, want) {
    const cfg = igGetGrowthConfig();
    const pools = cfg.namePools || IG_GROWTH_CONFIG.namePools;
    const out = [];
    const seen = new Set();
    (Array.isArray(list) ? list : []).forEach(n => {
        const s = String(n || '').trim().slice(0, 20);
        if (s && !seen.has(s) && out.length < 24) { seen.add(s); out.push(s); }
    });
    let guard = 0;
    while (out.length < Math.max(1, want || 8) && guard < 200) {
        guard++;
        const pre = pools.prefixes[Math.floor(Math.random() * pools.prefixes.length)] || 'fan';
        const suf = pools.suffixes[Math.floor(Math.random() * pools.suffixes.length)] || '';
        const n = pre + suf;
        if (!seen.has(n)) { seen.add(n); out.push(n); }
    }
    return out;
}

function igLocalAssessFromMetrics(metrics, caption) {
    const m = metrics || {};
    const brightness = Number(m.brightness) || 0.5;
    const contrast = Number(m.contrast) || 0.2;
    const saturation = Number(m.saturation) || 0.4;
    const sharpness = Number(m.sharpness) || 0.1;
    const colorfulness = Number(m.colorfulness) || 0.2;
    const resolution = Number(m.resolution) || 0.5;
    const cap = String(caption || '').trim();
    const len = cap.length;
    const hashCount = (cap.match(/#/g) || []).length;
    const emojiCount = (cap.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || []).length;
    const hasQ = /[?？]/.test(cap);
    const hasEx = /[!！]/.test(cap);
    const wordCount = cap ? (cap.match(/[\u4e00-\u9fa5]|[A-Za-z0-9]+/g) || []).length : 0;
    const interactionDrive = igGrowthClamp01(len / 80 * 0.35 + hashCount * 0.1 + emojiCount * 0.07 + (hasQ ? 0.16 : 0) + (hasEx ? 0.08 : 0));
    const infoDrive = igGrowthClamp01(len / 140 * 0.45 + hashCount * 0.06 + wordCount / 36 * 0.3);
    const rnd = () => (Math.random() * 2 - 1);
    const penal = Math.max(0, 0.16 - brightness) * 0.55 + Math.max(0, brightness - 0.88) * 0.45;
    const q = igGrowthClamp(0.24 + sharpness * 0.52 + contrast * 0.34 + saturation * 0.16 + colorfulness * 0.1 + resolution * 0.1 - penal, 0.12, 0.95);
    const scores = {
        visual: Math.round(igGrowthClamp(q * 100 + rnd() * 10, 10, 96)),
        attention: Math.round(igGrowthClamp((q * 0.56 + 0.26 + interactionDrive * 0.08 + rnd() * 0.16) * 100, 12, 96)),
        followValue: Math.round(igGrowthClamp((q * 0.34 + 0.24 + infoDrive * 0.26 + interactionDrive * 0.06 + rnd() * 0.13) * 100, 8, 94)),
        buzz: Math.round(igGrowthClamp((0.24 + interactionDrive * 0.34 + rnd() * 0.24) * 100, 8, 95)),
        captionFit: Math.round(igGrowthClamp((len ? 0.34 + interactionDrive * 0.36 + infoDrive * 0.12 + rnd() * 0.09 : 0.16 + rnd() * 0.12) * 100, 5, 95)),
        risk: Math.round(igGrowthClamp((0.46 - q * 0.34 + (resolution < 0.25 ? 0.16 : 0) + rnd() * 0.14) * 100, 2, 88))
    };
    return { scores, fanNames: igLocalFanNames([], 8), vibe: '', typeDesc: '', source: 'local', visionUsed: false };
}

function igNormalizeAssessmentScore(v, def) {
    let n = Number(v);
    if (!isFinite(n)) n = def;
    if (n > 0 && n <= 1) n *= 100;
    else if (n > 1 && n <= 10) n *= 10;
    return Math.round(igGrowthClamp(n, 0, 100));
}

function igParseAssessmentJson(text) {
    let s = String(text || '').trim().replace(/```json/gi, '').replace(/```/g, '').trim();
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start >= 0 && end > start) s = s.slice(start, end + 1);
    const obj = JSON.parse(s);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not object');
    const pick = (...keys) => { for (const k of keys) { if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k]; } return undefined; };
    const scores = {
        visual: igNormalizeAssessmentScore(pick('visualQuality', 'visual', 'quality', 'beauty', 'aesthetic'), 50),
        attention: igNormalizeAssessmentScore(pick('attention', 'eyeCatch', 'attractiveness', 'impact'), 50),
        followValue: igNormalizeAssessmentScore(pick('followValue', 'followAppeal', 'followPotential', 'followScore'), 50),
        buzz: igNormalizeAssessmentScore(pick('buzz', 'buzzScore', 'discussion', 'topicPower', 'controversy'), 40),
        captionFit: igNormalizeAssessmentScore(pick('captionFit', 'caption', 'copyFit'), 45),
        risk: igNormalizeAssessmentScore(pick('risk', 'riskScore', 'limitRisk', 'moderationRisk'), 15)
    };
    let fanNames = [];
    const rawNames = pick('fanNames', 'names', 'fans');
    if (Array.isArray(rawNames)) {
        fanNames = rawNames.map(x => {
            if (typeof x === 'string') return x;
            if (x && typeof x === 'object') return x.name || x.nickname || '';
            return '';
        }).map(x => String(x || '').trim().slice(0, 20)).filter(Boolean);
        fanNames = Array.from(new Set(fanNames)).slice(0, 12);
    }
    return { scores, fanNames, vibe: String(pick('vibe', 'summary') || '').slice(0, 100), typeDesc: String(pick('typeDesc', 'contentType', 'type') || '').slice(0, 60) };
}

function igIsVisionUnsupportedError(err) {
    const msg = String((err && (err.message || err.body || '')) || err || '');
    return /(vision|image_url|image input|multimodal|多模态|图片|图像|视觉).{0,40}(not\s*support|unsupported|not\s*allowed|invalid|unknown|不支持|无法|错误)|(not\s*support|unsupported|不支持|无法|cannot).{0,25}(image|vision|图片|图像|视觉)|does not support vision|image_url.*invalid/i.test(msg);
}

function igExtractPostAssessmentPrompt(post, withImage) {
    const caption = String((post && post.desc) || '').trim();
    const me = (function () { try { return igGetMyInfo(); } catch (e) { return {}; } })();
    const tier = (db && db.igProfile && db.igProfile.popularity) || 'unknown';
    return `你是 Instagram 的推荐系统内容评估器。请只根据这条帖子的真实照片画面和文案，客观预估它在 Instagram 上的内容表现。
【账号】${me.name || '用户'}（热度等级：${tier}，现有粉丝：${me.followers || 0}）
【文案】${caption ? caption : '（无文案）'}
${withImage ? '【照片】见随消息附上的图片。' : '【照片】当前接口无法读取图片，只能根据文案判断。'}
请按以下维度分别给出 0~100 的连续分数（整数，不要都给 70~80，不同内容要明显拉开差距）：
- visualQuality 画面质量：清晰度、构图、光线、色彩、审美质感
- attention 吸睛度：第一眼让人停留的欲望（人物颜值/身材/氛围/穿搭/光彩/表情/场景冲击等都可以体现，越强越高）
- followValue 转粉价值：看完后让人想长期关注这个账号的程度（个人风格/持续内容价值/颜值身材一致性/实用或可模仿/人格感）
- buzz 话题度：让人想评论、转发、争论、玩梗的潜力（明星感、热点、争议、反差、性感氛围等都可以加分）
- captionFit 文案吸引力：文案与照片的搭配度、互动引导、信息量（无文案按偏低）
- risk 限流风险：模糊、过暗、广告感、低质拼接、过度擦边或违规、重复图等（越高越容易被压流量）
另外给出：
- vibe：一句话描述这条帖子的感觉
- typeDesc：一句话描述画面内容
- fanNames：5~8 个可能会因此关注她的普通 Instagram 用户昵称（中英文混合、自然真实、不要明星名、不要重复）
注意：性感/明星/高颜值可以 attention、buzz 很高，但 followValue 要结合内容是否值得长期关注来判断；普通随手拍各项应偏低；以上只是判断维度，不要套用固定题材分数。
只输出 JSON，不要任何解释或 Markdown：
{"vibe":"","typeDesc":"","visualQuality":0,"attention":0,"followValue":0,"buzz":0,"captionFit":0,"risk":0,"fanNames":[""]}`;
}

async function igRequestPostAssessment(apiConfig, post, withImage) {
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) throw new Error('NO_API_CONFIG');
    const baseUrl = String(url).replace(/\/+$/, '');
    const systemPrompt = '你是一个只输出 JSON 数据的 Instagram 内容评估接口，不输出任何解释文字。';
    const prompt = igExtractPostAssessmentPrompt(post, withImage);
    let requestBody, endpoint, headers;
    if (provider === 'gemini') {
        endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key || '')}`;
        headers = { 'Content-Type': 'application/json' };
        const parts = [{ text: systemPrompt + '\n\n' + prompt }];
        if (withImage && post && post.img) {
            const m = /^data:([^;,]+)/.exec(post.img);
            const mime = m ? m[1] : 'image/jpeg';
            const b64 = String(post.img).includes(',') ? String(post.img).slice(String(post.img).indexOf(',') + 1) : '';
            if (b64) parts.push({ inline_data: { mime_type: mime, data: b64 } });
        }
        requestBody = { contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.65, maxOutputTokens: 600 } };
    } else {
        endpoint = `${baseUrl}/v1/chat/completions`;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key || ''}` };
        let userContent = prompt;
        if (withImage && post && post.img) {
            userContent = [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: post.img, detail: 'low' } }
            ];
        }
        requestBody = {
            model: model,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userContent }
            ],
            temperature: 0.65,
            max_tokens: 600
        };
    }
    const content = await fetchAiResponse(Object.assign({}, apiConfig, { streamEnabled: false }), requestBody, headers, endpoint, false);
    return String(content || '');
}

async function igAssessPostContent(post) {
    const caption = String((post && post.desc) || '').trim();
    const metrics = await igAnalyzeImageMetrics(post && post.img);
    const local = igLocalAssessFromMetrics(metrics, caption);
    let apiConfig = null;
    try { apiConfig = resolveAuxiliaryApiConfig('instagram'); } catch (e) { apiConfig = null; }
    if (!apiConfig || !apiConfig.url || !apiConfig.model) {
        return Object.assign({}, local, { source: 'local', visionUsed: false });
    }
    try {
        const text = await igRequestPostAssessment(apiConfig, post, true);
        const parsed = igParseAssessmentJson(text);
        return {
            scores: parsed.scores,
            fanNames: parsed.fanNames.length ? parsed.fanNames : igLocalFanNames([], 8),
            vibe: parsed.vibe, typeDesc: parsed.typeDesc,
            source: 'ai', visionUsed: true
        };
    } catch (err) {
        if (!igIsVisionUnsupportedError(err)) {
            return Object.assign({}, local, { source: 'local-fallback', visionUsed: false });
        }
        // 接口不支持看图：去掉图片再试一次纯文案评估，并把本地像素特征混进去兜底
        try {
            const text = await igRequestPostAssessment(apiConfig, post, false);
            const parsed = igParseAssessmentJson(text);
            const ai = parsed.scores;
            const blend = (a, b, w) => Math.round(igGrowthClamp(a * (1 - w) + b * w, 0, 100));
            const scores = {
                visual: blend(ai.visual, local.scores.visual, 0.55),
                attention: blend(ai.attention, local.scores.attention, 0.5),
                followValue: blend(ai.followValue, local.scores.followValue, 0.4),
                buzz: blend(ai.buzz, local.scores.buzz, 0.35),
                captionFit: blend(ai.captionFit, local.scores.captionFit, 0.25),
                risk: blend(ai.risk, local.scores.risk, 0.35)
            };
            return {
                scores,
                fanNames: parsed.fanNames.length ? parsed.fanNames : local.fanNames,
                vibe: parsed.vibe, typeDesc: parsed.typeDesc,
                source: 'ai-text', visionUsed: false
            };
        } catch (e2) {
            return Object.assign({}, local, { source: 'local-fallback', visionUsed: false });
        }
    }
}

// 动态公式：内容分（0~100）× 账号体量 × 随机波动 + 爆款尾部 + 连发衰减。
// 返回互动数、主页访客和本轮预计涨粉；不在任何地方按"照片类型"写死倍率。
function igComputePostGrowth(scores, opts) {
    const cfg = igGetGrowthConfig();
    const tier = (db && db.igProfile && db.igProfile.popularity) || 'unknown';
    let followers = 0;
    try { followers = Math.max(0, Number(igGetMyInfo().followers) || 0); } catch (e) { followers = 21; }
    const s = scores || {};
    const q = igGrowthClamp01((Number(s.visual) || 0) / 100);
    const att = igGrowthClamp01((Number(s.attention) || 0) / 100);
    const fv = igGrowthClamp01((Number(s.followValue) || 0) / 100);
    const bz = igGrowthClamp01((Number(s.buzz) || 0) / 100);
    const cf = igGrowthClamp01((Number(s.captionFit) || 0) / 100);
    const risk = igGrowthClamp01((Number(s.risk) || 0) / 100);

    const exploreBase = Number(cfg.exploreBase && cfg.exploreBase[tier]) || Number(cfg.exploreBase && cfg.exploreBase.unknown) || 1500;
    const contentBoost = 0.35 + 0.75 * att + 0.55 * q + 0.25 * cf + 0.35 * bz;
    const riskFactor = Math.max(0.15, 1 - 0.75 * risk);
    const jitter = 0.58 + Math.random() * 1.04;
    let reach = exploreBase * contentBoost * riskFactor * jitter;
    const viralChance = Math.max(0, (Number(cfg.viralChance[0]) || 0.04) + ((Number(cfg.viralChance[1]) || 0.26) - (Number(cfg.viralChance[0]) || 0.04)) * (att * 0.55 + bz * 0.45)) * (1 - risk * 0.65);
    const viral = Math.random() < viralChance;
    if (viral) {
        const vm0 = Number(cfg.viralMultiplier[0]) || 2;
        const vm1 = Number(cfg.viralMultiplier[1]) || 6;
        reach *= vm0 + Math.random() * Math.max(0, vm1 - vm0);
    }
    const fr0 = Number(cfg.followerReachRate[0]) || 0.12;
    const fr1 = Number(cfg.followerReachRate[1]) || 0.32;
    const followerReach = followers * (fr0 + (fr1 - fr0) * q);
    // 短时间连续发帖，后面几条探索流量递减
    let recentPosts = 0;
    try {
        const allPosts = Array.isArray(opts && opts.posts) ? opts.posts : igGetPosts();
        const now = Date.now();
        const win = Number(cfg.recentPostWindowMs) || 7200000;
        recentPosts = allPosts.filter(p => p && p.id !== (opts && opts.currentPostId) && !p.charId && (now - (Number(p.timestamp) || 0)) >= 0 && (now - (Number(p.timestamp) || 0)) < win).length;
    } catch (e) { recentPosts = 0; }
    const penalty = Number(cfg.recentPostPenalty) || 0.78;
    const frequencyFactor = Math.pow(penalty, Math.min(4, recentPosts));
    reach = Math.max(20, Math.round(reach * frequencyFactor + followerReach));

    const lr = cfg.likeRate || [0.025, 0.13];
    const cr = cfg.commentRate || [0.012, 0.08];
    const rr = cfg.repostRate || [0.015, 0.11];
    const sr = cfg.sendRate || [0.008, 0.055];
    const pr = cfg.profileVisitRate || [0.008, 0.05];
    const followR = cfg.followRate || [0.025, 0.26];
    const dfr = cfg.directFollowRate || [0.002, 0.008];

    const likeRate = Number(lr[0]) + (Number(lr[1]) - Number(lr[0])) * (att * 0.45 + q * 0.35 + bz * 0.2);
    const likes = Math.max(0, Math.round(reach * likeRate * (0.86 + Math.random() * 0.28)));
    const commentRate = Number(cr[0]) + (Number(cr[1]) - Number(cr[0])) * (bz * 0.65 + att * 0.35);
    let comments = likes > 0 ? Math.max(0, Math.round(likes * commentRate * (0.75 + Math.random() * 0.5))) : 0;
    const repostRate = Number(rr[0]) + (Number(rr[1]) - Number(rr[0])) * (att * 0.4 + bz * 0.6);
    const reposts = likes > 0 ? Math.max(0, Math.round(likes * repostRate * (0.75 + Math.random() * 0.5))) : 0;
    const sendRate = Number(sr[0]) + (Number(sr[1]) - Number(sr[0])) * (att * 0.5 + cf * 0.5);
    const recommends = likes > 0 ? Math.max(0, Math.round(likes * sendRate * (0.75 + Math.random() * 0.5))) : 0;

    const profileVisitRate = Number(pr[0]) + (Number(pr[1]) - Number(pr[0])) * (att * 0.55 + q * 0.3 + cf * 0.15);
    const profileVisits = Math.max(0, Math.round(reach * profileVisitRate * (0.72 + Math.random() * 0.56)));
    const followRate = Number(followR[0]) + (Number(followR[1]) - Number(followR[0])) * (fv * 0.85 + cf * 0.15);
    const followerRaw = profileVisits * followRate * (0.7 + Math.random() * 0.65)
        + likes * (Number(dfr[0]) + (Number(dfr[1]) - Number(dfr[0])) * fv);
    const followerGain = followerRaw < 0.9 ? 0 : Math.max(1, Math.round(followerRaw));

    return {
        tier, reach, likes, comments, reposts, recommends: recommends, profileVisits,
        followerGain, viral, frequencyFactor, recentPosts,
        rates: { likeRate, commentRate, repostRate, sendRate, profileVisitRate, followRate }
    };
}

function igBuildFollowerBatches(post, totalGain, fanNames) {
    const cfg = igGetGrowthConfig();
    const total = Math.max(0, Math.round(Number(totalGain) || 0));
    if (!total) return [];
    const count = total <= 1 ? 1 : (total <= 4 ? 2 : 3);
    let parts = [];
    if (count === 1) {
        parts = [total];
    } else if (count === 2) {
        const a = Math.max(1, Math.min(total - 1, Math.round(total * (0.32 + Math.random() * 0.16))));
        parts = [a, total - a];
    } else {
        let a = Math.max(1, Math.min(total - 2, Math.round(total * (0.16 + Math.random() * 0.08))));
        let b = Math.max(1, Math.min(total - a - 1, Math.round(total * (0.28 + Math.random() * 0.08))));
        let c = total - a - b;
        if (c < 1) { b = Math.max(1, total - a - 1); c = total - a - b; }
        if (c < 1) { a = Math.max(1, total - 2); b = 1; c = 1; }
        parts = [a, b, c];
    }
    const delays = cfg.batchDelays || IG_GROWTH_CONFIG.batchDelays;
    const ranges = count === 1 ? [delays.first] : (count === 2 ? [delays.first, delays.second] : [delays.first, delays.second, delays.third]);
    const pool = igLocalFanNames(fanNames, Math.max(8, count * 4));
    const now = Date.now();
    let cursor = 0;
    return parts.map((n, i) => {
        const r = Array.isArray(ranges[i]) ? ranges[i] : [3000, 6000];
        const lo = Number(r[0]) || 0, hi = Math.max(lo, Number(r[1]) || lo);
        const delay = Math.round(lo + Math.random() * (hi - lo));
        const names = [];
        for (let k = 0; k < 2 && cursor < pool.length; k++, cursor++) {
            if (!names.includes(pool[cursor])) names.push(pool[cursor]);
        }
        if (!names.length) names.push(pool[0] || '新粉丝');
        return {
            id: 'igb_' + now + '_' + i + '_' + Math.floor(Math.random() * 100000),
            postId: post && post.id ? post.id : '',
            count: n,
            names,
            dueAt: now + delay,
            createdAt: now
        };
    });
}

function igApplyPostGrowthAssessment(post, assessment, postsRef) {
    if (!post || !assessment || !assessment.scores) return null;
    if (post.igGrowth && post.igGrowth.planned) return post.igGrowth;
    const calc = igComputePostGrowth(assessment.scores, { currentPostId: post.id });
    post.counts = { likes: calc.likes, comments: calc.comments, reposts: calc.reposts, recommends: calc.recommends };
    const fanNames = igLocalFanNames(assessment.fanNames && assessment.fanNames.length ? assessment.fanNames : [], 10);
    const batches = igBuildFollowerBatches(post, calc.followerGain, fanNames);
    const now = Date.now();
    post.igGrowth = {
        v: 1,
        status: 'done',
        planned: true,
        assessedAt: now,
        source: assessment.source || 'local',
        visionUsed: !!assessment.visionUsed,
        vibe: assessment.vibe || '',
        typeDesc: assessment.typeDesc || '',
        scores: assessment.scores,
        calculation: calc,
        expectedFollowers: calc.followerGain,
        batchIds: batches.map(b => b.id)
    };
    if (batches.length) {
        const gs = igGetGrowthState();
        gs.pending.push(...batches);
        if (typeof saveData === 'function') saveData();
    }
    // 写入最新帖子列表，避免覆盖发帖后期间产生的评论等字段
    try {
        const latest = igGetPosts();
        const idx = latest.findIndex(p => p && p.id === post.id);
        if (idx >= 0) {
            latest[idx] = Object.assign({}, latest[idx], { counts: post.counts, igGrowth: post.igGrowth });
            igSavePosts(latest);
        } else if (Array.isArray(postsRef)) {
            igSavePosts(postsRef);
        }
        // 同步发布回调里持有的 posts 数组引用（路人评论完成时可能拿它再保存一次）
        if (Array.isArray(postsRef)) {
            const i2 = postsRef.findIndex(p => p && p.id === post.id);
            if (i2 >= 0) Object.assign(postsRef[i2], { counts: post.counts, igGrowth: post.igGrowth });
        }
    } catch (e) { /* 存储失败不阻塞 */ }
    igSchedulePendingGrowth();
    if (typeof renderInstagramPosts === 'function') {
        const scr = document.getElementById('instagram-screen');
        if (scr && scr.classList.contains('active')) {
            try { renderInstagramPosts(); } catch (e) { /* 忽略渲染异常 */ }
        }
    }
    return post.igGrowth;
}

let igGrowthTimers = {};
let igGrowthFlushLock = false;

function igSchedulePendingGrowth() {
    let gs;
    try { gs = igGetGrowthState(); } catch (e) { return; }
    const active = new Set();
    gs.pending.forEach(b => {
        if (!b || !b.id) return;
        active.add(b.id);
        if (igGrowthTimers[b.id]) return;
        const delay = Math.max(0, (Number(b.dueAt) || 0) - Date.now());
        if (delay > 2147483000) return;
        igGrowthTimers[b.id] = setTimeout(() => {
            delete igGrowthTimers[b.id];
            try { igFlushDueGrowth(); } catch (e) { /* 后台异常不影响页面 */ }
        }, delay + 40);
    });
    Object.keys(igGrowthTimers).forEach(id => {
        if (!active.has(id)) { clearTimeout(igGrowthTimers[id]); delete igGrowthTimers[id]; }
    });
}

function igAddFollowerGrowthNotification(batch) {
    const list = igGetNotifications();
    const now = Date.now();
    const names = Array.isArray(batch.names) ? batch.names.map(x => String(x || '').trim()).filter(Boolean) : [];
    const count = Math.max(1, Math.floor(Number(batch.count) || 1));
    const first = names[0] || '新粉丝';
    const target = batch.postId ? list.find(n => n && n.type === 'followGrowth' && n.postId === batch.postId && !n.read && (now - (n.timestamp || 0)) < 86400000) : null;
    if (target) {
        target.count = (Number(target.count) || 0) + count;
        target.names = Array.from(new Set((Array.isArray(target.names) ? target.names : []).concat(names))).slice(0, 6);
        target.timestamp = now;
        target.read = false;
        const i = list.indexOf(target);
        if (i > 0) { list.splice(i, 1); list.unshift(target); }
    } else {
        list.unshift({
            id: 'n_' + now + '_' + Math.floor(Math.random() * 100000) + 'g',
            charId: '', type: 'followGrowth', name: first, avatar: '', text: '',
            names: Array.from(new Set(names)).slice(0, 6), count,
            postId: batch.postId || '', timestamp: now, read: false
        });
        if (list.length > 200) list.length = 200;
    }
    if (typeof saveData === 'function') saveData();
    if (typeof igUpdateNotifBadge === 'function') igUpdateNotifBadge();
    return target || list[0];
}

function igRefreshGrowthUI(totalDelta) {
    const isActive = id => { const el = document.getElementById(id); return !!(el && el.classList.contains('active')); };
    if (isActive('ig-profile-screen') && typeof renderInstagramProfile === 'function') {
        try { renderInstagramProfile(); } catch (e) { /* 忽略 */ }
    }
    if (isActive('ig-notif-screen') && typeof igRenderNotifications === 'function') {
        try { igRenderNotifications(); } catch (e) { /* 忽略 */ }
    }
    if (totalDelta > 0 && ['instagram-screen', 'ig-profile-screen', 'ig-notif-screen', 'ig-edit-profile-screen', 'ig-following-screen', 'ig-post-detail-screen'].some(isActive)) {
        if (typeof showToast === 'function') showToast('＋' + igFmtNum(totalDelta) + ' 粉丝');
    }
}

function igDeliverGrowthBatch(batchId, opts) {
    const gs = igGetGrowthState();
    const idx = gs.pending.findIndex(b => b && b.id === batchId);
    if (idx < 0) return 0;
    const batch = gs.pending[idx];
    // 帖子已被删除：直接丢弃该批，不涨粉
    let exists = true;
    try { exists = igGetPosts().some(p => p && p.id === batch.postId); } catch (e) { exists = true; }
    gs.pending.splice(idx, 1);
    if (!exists) {
        if (typeof saveData === 'function') saveData();
        igSchedulePendingGrowth();
        return 0;
    }
    const count = Math.max(0, Math.floor(Number(batch.count) || 0));
    if (count > 0) {
        const info = igGetMyInfo();
        const cur = (typeof db.igProfile.followers === 'number') ? db.igProfile.followers : info.followers;
        db.igProfile.followers = Math.max(0, Math.round(cur + count));
        gs.log.unshift({ id: batch.id, postId: batch.postId || '', delta: count, names: Array.isArray(batch.names) ? batch.names : [], createdAt: Date.now() });
        const maxLog = Number(igGetGrowthConfig().maxLog) || 100;
        if (gs.log.length > maxLog) gs.log.length = maxLog;
        igAddFollowerGrowthNotification(batch);
        // 社交 APP 通知栏：路人涨粉到账 → 顶部 iOS 横幅
        try {
            if (window.MieSocialNotify) {
                const names = Array.isArray(batch.names) ? batch.names.map(x => String(x || '').trim()).filter(Boolean) : [];
                const lead = names[0] || '';
                const body = count === 1
                    ? '关注了你'
                    : (lead ? '等 ' + count + ' 人关注了你' : count + ' 人关注了你');
                MieSocialNotify.show({ app: 'instagram', lead, body, dedupeKey: 'ig-growth-' + batch.id });
            }
        } catch (e) { /* 横幅异常不影响涨粉到账 */ }
    }
    if (typeof saveData === 'function') saveData();
    if (!opts || !opts.skipRefresh) igRefreshGrowthUI(count);
    return count;
}

function igFlushDueGrowth() {
    if (igGrowthFlushLock) return 0;
    let gs;
    try { gs = igGetGrowthState(); } catch (e) { return 0; }
    const now = Date.now();
    const due = gs.pending.filter(b => b && Number(b.dueAt) <= now).map(b => b.id);
    if (!due.length) {
        igSchedulePendingGrowth();
        return 0;
    }
    igGrowthFlushLock = true;
    let total = 0;
    try {
        due.forEach(id => { total += igDeliverGrowthBatch(id, { skipRefresh: true }); });
    } finally {
        igGrowthFlushLock = false;
    }
    igSchedulePendingGrowth();
    if (total > 0) igRefreshGrowthUI(total);
    return total;
}

function igInitFollowerGrowth() {
    const run = () => { try { igFlushDueGrowth(); } catch (e) { /* 忽略 */ } };
    setTimeout(run, 1000);
    setInterval(run, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
}

function igCharHash(id) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return h;
}

// 角色实际帖子数：读取 db.igCharPosts[charId]（角色发帖功能待做，当前为 0）
function igCharPostCount(charId) {
    return (db.igCharPosts && Array.isArray(db.igCharPosts[charId])) ? db.igCharPosts[charId].length : 0;
}

// ===== INS 评论设置（≡ 菜单）=====
function igGetCommentSettings() {
    if (!db.igCommentSettings) db.igCommentSettings = {};
    const s = db.igCommentSettings;
    // 一次性迁移：角色评论/路人评论默认改为关闭
    if (s._v2Defaults !== true) {
        s.charEnabled = false;
        s.strangerEnabled = false;
        s._v2Defaults = true;
    }
    if (s.charEnabled === undefined) s.charEnabled = false;
    if (s.charMin === undefined) s.charMin = 1;
    if (s.charMax === undefined) s.charMax = 3;
    if (s.delayMin === undefined) s.delayMin = 0;
    if (s.delayMax === undefined) s.delayMax = 0;
    if (s.strangerEnabled === undefined) s.strangerEnabled = false;
    if (s.strangerMin === undefined) s.strangerMin = 2;
    if (s.strangerMax === undefined) s.strangerMax = 5;
    if (s.strangerPrompt === undefined) s.strangerPrompt = '';
    return s;
}

function igOpenCommentSettings() {
    const s = igGetCommentSettings();
    document.getElementById('ig-cs-char-enabled').checked = s.charEnabled;
    document.getElementById('ig-cs-char-min').value = s.charMin;
    document.getElementById('ig-cs-char-max').value = s.charMax;
    document.getElementById('ig-cs-delay-min').value = s.delayMin;
    document.getElementById('ig-cs-delay-max').value = s.delayMax;
    document.getElementById('ig-cs-stranger-enabled').checked = s.strangerEnabled;
    document.getElementById('ig-cs-stranger-min').value = s.strangerMin;
    document.getElementById('ig-cs-stranger-max').value = s.strangerMax;
    igRenderAutoPostList();
    igRenderAutoStoryList();
    igRenderAutoReplyList();
    igRenderImgGenList();
    igRenderStoryImgGenList();
    switchScreen('ig-comment-settings-screen');
}

function igBindCommentSettings() {
    document.getElementById('ig-profile-menu-btn')?.addEventListener('click', igOpenCommentSettings);
    // 返回：回到 Ins 个人主页
    document.getElementById('ig-cs-back')?.addEventListener('click', () => {
        window.__isBackNavigation = true;
        switchScreen('ig-profile-screen');
        window.__isBackNavigation = false;
    });
    // 保存：读取全部设置 → 校验 → 持久化 → 返回
    document.getElementById('ig-cs-save')?.addEventListener('click', () => {
        const s = igGetCommentSettings();
        const charEnabledBefore = !!s.charEnabled;
        s.charEnabled = document.getElementById('ig-cs-char-enabled').checked;
        s.charMin = Math.max(0, parseInt(document.getElementById('ig-cs-char-min').value, 10) || 0);
        s.charMax = Math.max(s.charMin, parseInt(document.getElementById('ig-cs-char-max').value, 10) || 0);
        s.delayMin = Math.max(0, parseFloat(document.getElementById('ig-cs-delay-min').value) || 0);
        s.delayMax = Math.max(s.delayMin, parseFloat(document.getElementById('ig-cs-delay-max').value) || 0);
        s.strangerEnabled = document.getElementById('ig-cs-stranger-enabled').checked;
        s.strangerMin = Math.max(0, parseInt(document.getElementById('ig-cs-stranger-min').value, 10) || 0);
        s.strangerMax = Math.max(s.strangerMin, parseInt(document.getElementById('ig-cs-stranger-max').value, 10) || 0);
        saveData().then(() => {
            // 从关到开：回填所有还没生成过角色评论的旧帖
            if (!charEnabledBefore && s.charEnabled) igBackfillCharComments();
            showToast('评论设置已保存');
            window.__isBackNavigation = true;
            switchScreen('ig-profile-screen');
            window.__isBackNavigation = false;
        });
    });
}

// ===== 角色主动发帖（任务1：≡ 菜单设置入口） =====
// 每角色发帖设置：db.igCharPostSettings[charId] = { enabled, startHour, endHour, minPerDay, maxPerDay, useGallery }
function igGetPostSettings() {
    if (!db.igCharPostSettings) db.igCharPostSettings = {};
    return db.igCharPostSettings;
}

function igRenderAutoPostList() {
    const wrap = document.getElementById('ig-ap-char-list');
    if (!wrap) return;
    const settings = igGetPostSettings();
    const chars = db.characters || [];
    if (!chars.length) {
        wrap.innerHTML = '<div style="color:#b0b0b8;font-size:calc(13px * var(--app-font-scale, 1));text-align:center;padding:12px 0;">暂无角色</div>';
        return;
    }
    wrap.innerHTML = chars.map(c => {
        const st = settings[c.id] || {};
        const on = !!st.enabled;
        return `<div class="ig-ap-row" data-cid="${c.id}" style="display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid rgba(142,142,142,0.1);cursor:pointer;">
            <img src="${c.avatar || IG_DEFAULT_AVATAR}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex:none;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:calc(14px * var(--app-font-scale, 1));font-weight:500;color:#1a1a1a;">${igEscapeHtml(igCharDisplayName(c) || '')}</div>
            </div>
            <label class="ig-switch" style="transform:scale(0.92);" onclick="event.stopPropagation();"><input type="checkbox" data-ap-toggle="${c.id}" ${on ? 'checked' : ''}><span class="track"></span></label>
        </div>`;
    }).join('');
    // 开关：立即生效保存；开启即接入发帖调度
    wrap.querySelectorAll('[data-ap-toggle]').forEach(t => {
        t.addEventListener('change', () => {
            const s = igGetPostSettings();
            const cid = t.dataset.apToggle;
            if (!s[cid]) s[cid] = {};
            s[cid].enabled = t.checked;
            // 开关切换后重新按现实时间起算，避免关掉再开时把关闭期间的旧计划一口气补出来
            if (typeof igGetAutoPostPlan === 'function') delete igGetAutoPostPlan()[cid];
            if (typeof saveData === 'function') saveData();
            if (t.checked && typeof igScheduleCharTimers === 'function') igScheduleCharTimers(cid);
            igRenderAutoPostList();
        });
    });
    // 点击行：进入单角色发帖详情设置
    wrap.querySelectorAll('.ig-ap-row').forEach(row => {
        row.addEventListener('click', () => igOpenAutoPostDetail(row.dataset.cid));
    });
}

// ===== 主动快拍（每角色）：每 N 天随机发 M 条，按真实时间跨天补发 =====
function igRenderAutoStoryList() {
    const wrap = document.getElementById('ig-as-char-list');
    if (!wrap) return;
    const settings = igGetPostSettings();
    const chars = db.characters || [];
    if (!chars.length) {
        wrap.innerHTML = '<div style="color:#b0b0b8;font-size:calc(13px * var(--app-font-scale, 1));text-align:center;padding:12px 0;">暂无角色</div>';
        return;
    }
    wrap.innerHTML = chars.map(c => {
        const on = !!(settings[c.id] && settings[c.id].storyEnabled);
        return `<div class="ig-ap-row" data-cid="${c.id}" style="display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid rgba(142,142,142,0.1);cursor:pointer;">
            <img src="${c.avatar || IG_DEFAULT_AVATAR}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex:none;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:calc(14px * var(--app-font-scale, 1));font-weight:500;color:#1a1a1a;">${igEscapeHtml(igCharDisplayName(c) || '')}</div>
            </div>
            <label class="ig-switch" style="transform:scale(0.92);" onclick="event.stopPropagation();"><input type="checkbox" data-as-toggle="${c.id}" ${on ? 'checked' : ''}><span class="track"></span></label>
        </div>`;
    }).join('');
    wrap.querySelectorAll('[data-as-toggle]').forEach(t => {
        t.addEventListener('change', () => {
            const cid = t.dataset.asToggle;
            const s = igGetCharPostSetting(cid);
            s.storyEnabled = t.checked;
            if (t.checked) {
                if (typeof igScheduleCharStoryTimers === 'function') igScheduleCharStoryTimers(cid);
            } else {
                delete igGetAutoStoryPlan()[cid];
            }
            if (typeof saveData === 'function') saveData();
            igRenderAutoStoryList();
        });
    });
    wrap.querySelectorAll('.ig-ap-row').forEach(row => {
        row.addEventListener('click', () => igOpenAutoStoryDetail(row.dataset.cid));
    });
}

let igAsDetailCharId = null;

function igOpenAutoStoryDetail(charId) {
    igAsDetailCharId = charId;
    const c = (db.characters || []).find(x => x.id === charId);
    document.getElementById('ig-asd-title').textContent = `${c ? (igCharDisplayName(c)) : '角色'} · 主动快拍`;
    const s = igGetCharPostSetting(charId);
    document.getElementById('ig-asd-days').value = s.storyCycleDays;
    document.getElementById('ig-asd-count').value = s.storyPerCycle;
    switchScreen('ig-as-detail-screen');
}

function igBindAutoStoryDetail() {
    const screen = document.getElementById('ig-as-detail-screen');
    if (!screen) return;
    document.getElementById('ig-asd-back').addEventListener('click', () => {
        window.__isBackNavigation = true;
        switchScreen('ig-comment-settings-screen');
        window.__isBackNavigation = false;
    });
    document.getElementById('ig-asd-save').addEventListener('click', () => {
        if (!igAsDetailCharId) return;
        const days = parseInt(document.getElementById('ig-asd-days').value, 10);
        const count = parseInt(document.getElementById('ig-asd-count').value, 10);
        if (isNaN(days) || days < 1 || days > 365) { showToast('周期天数需在 1~365 之间'); return; }
        if (isNaN(count) || count < 1 || count > 20) { showToast('每周期条数需在 1~20 之间'); return; }
        const s = igGetCharPostSetting(igAsDetailCharId);
        s.storyCycleDays = days;
        s.storyPerCycle = count;
        delete igGetAutoStoryPlan()[igAsDetailCharId];
        if (s.storyEnabled && typeof igScheduleCharStoryTimers === 'function') igScheduleCharStoryTimers(igAsDetailCharId);
        saveData().then(() => {
            showToast('快拍设置已保存');
            igRenderAutoStoryList();
            window.__isBackNavigation = true;
            switchScreen('ig-comment-settings-screen');
            window.__isBackNavigation = false;
        });
    });
}

// ===== 主动回复评论（每角色）：用户发帖/发快拍后，按设定延迟调用 API 生成评论/回复 =====
function igRenderAutoReplyList() {
    const wrap = document.getElementById('ig-ar-char-list');
    if (!wrap) return;
    const settings = igGetPostSettings();
    const chars = db.characters || [];
    if (!chars.length) {
        wrap.innerHTML = '<div style="color:#b0b0b8;font-size:calc(13px * var(--app-font-scale, 1));text-align:center;padding:12px 0;">暂无角色</div>';
        return;
    }
    wrap.innerHTML = chars.map(c => {
        const on = !!(settings[c.id] && settings[c.id].replyEnabled);
        return `<div class="ig-ap-row" data-cid="${c.id}" style="display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid rgba(142,142,142,0.1);cursor:pointer;">
            <img src="${c.avatar || IG_DEFAULT_AVATAR}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex:none;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:calc(14px * var(--app-font-scale, 1));font-weight:500;color:#1a1a1a;">${igEscapeHtml(igCharDisplayName(c) || '')}</div>
            </div>
            <label class="ig-switch" style="transform:scale(0.92);" onclick="event.stopPropagation();"><input type="checkbox" data-ar-toggle="${c.id}" ${on ? 'checked' : ''}><span class="track"></span></label>
        </div>`;
    }).join('');
    wrap.querySelectorAll('[data-ar-toggle]').forEach(t => {
        t.addEventListener('change', () => {
            const cid = t.dataset.arToggle;
            const s = igGetCharPostSetting(cid);
            s.replyEnabled = t.checked;
            if (typeof saveData === 'function') saveData();
            igRenderAutoReplyList();
        });
    });
    wrap.querySelectorAll('.ig-ap-row').forEach(row => {
        row.addEventListener('click', () => igOpenAutoReplyDetail(row.dataset.cid));
    });
}

let igArDetailCharId = null;

function igOpenAutoReplyDetail(charId) {
    igArDetailCharId = charId;
    const c = (db.characters || []).find(x => x.id === charId);
    document.getElementById('ig-ard-title').textContent = `${c ? igCharDisplayName(c) : '角色'} · 主动回复`;
    const s = igGetCharPostSetting(charId);
    document.getElementById('ig-ard-min').value = s.replyMinHours;
    document.getElementById('ig-ard-max').value = s.replyMaxHours;
    document.getElementById('ig-ard-count').value = s.replyCount;
    switchScreen('ig-ar-detail-screen');
}

function igBindAutoReplyDetail() {
    const screen = document.getElementById('ig-ar-detail-screen');
    if (!screen) return;
    document.getElementById('ig-ard-back').addEventListener('click', () => {
        window.__isBackNavigation = true;
        switchScreen('ig-comment-settings-screen');
        window.__isBackNavigation = false;
    });
    document.getElementById('ig-ard-save').addEventListener('click', () => {
        if (!igArDetailCharId) return;
        let min = parseFloat(document.getElementById('ig-ard-min').value);
        let max = parseFloat(document.getElementById('ig-ard-max').value);
        let count = parseInt(document.getElementById('ig-ard-count').value, 10);
        if (isNaN(min) || isNaN(max) || min < 0 || max < 0 || max > 168) { showToast('时间需在 0~168 小时之间'); return; }
        if (max < min) { const t = min; min = max; max = t; }
        if (isNaN(count) || count < 1 || count > 20) { showToast('评论条数需在 1~20 之间'); return; }
        const s = igGetCharPostSetting(igArDetailCharId);
        s.replyMinHours = min;
        s.replyMaxHours = max;
        s.replyCount = count;
        const done = () => {
            showToast('回复设置已保存');
            igRenderAutoReplyList();
            window.__isBackNavigation = true;
            switchScreen('ig-comment-settings-screen');
            window.__isBackNavigation = false;
        };
        if (typeof saveData === 'function') { const r = saveData(); if (r && typeof r.then === 'function') r.then(done); else done(); }
        else done();
    });
}

// ===== 发帖生图开关（每角色）：开启后发帖配图调用绘图工坊生图 API =====
function igRenderImgGenList() {
    const wrap = document.getElementById('ig-ig-char-list');
    if (!wrap) return;
    const settings = igGetPostSettings();
    const chars = db.characters || [];
    if (!chars.length) {
        wrap.innerHTML = '<div style="color:#b0b0b8;font-size:calc(13px * var(--app-font-scale, 1));text-align:center;padding:12px 0;">暂无角色</div>';
        return;
    }
    wrap.innerHTML = chars.map(c => {
        const on = !!(settings[c.id] && settings[c.id].imgGen);
        return `<div style="display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid rgba(142,142,142,0.1);">
            <img src="${c.avatar || IG_DEFAULT_AVATAR}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex:none;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:calc(14px * var(--app-font-scale, 1));font-weight:500;color:#1a1a1a;">${igEscapeHtml(igCharDisplayName(c) || '')}</div>
            </div>
            <label class="ig-switch" style="transform:scale(0.92);"><input type="checkbox" data-imggen-toggle="${c.id}" ${on ? 'checked' : ''}><span class="track"></span></label>
        </div>`;
    }).join('');
    wrap.querySelectorAll('[data-imggen-toggle]').forEach(t => {
        t.addEventListener('change', () => {
            const s = igGetCharPostSetting(t.dataset.imggenToggle);
            s.imgGen = t.checked;
            if (typeof saveData === 'function') saveData();
        });
    });
}

// ===== 快拍生图开关（每角色）：开启后快拍配图调用绘图工坊生图 API =====
function igRenderStoryImgGenList() {
    const wrap = document.getElementById('ig-sg-char-list');
    if (!wrap) return;
    const settings = igGetPostSettings();
    const chars = db.characters || [];
    if (!chars.length) {
        wrap.innerHTML = '<div style="color:#b0b0b8;font-size:calc(13px * var(--app-font-scale, 1));text-align:center;padding:12px 0;">暂无角色</div>';
        return;
    }
    wrap.innerHTML = chars.map(c => {
        const on = !!(settings[c.id] && settings[c.id].storyImgGen);
        return `<div style="display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid rgba(142,142,142,0.1);">
            <img src="${c.avatar || IG_DEFAULT_AVATAR}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex:none;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:calc(14px * var(--app-font-scale, 1));font-weight:500;color:#1a1a1a;">${igEscapeHtml(igCharDisplayName(c) || '')}</div>
            </div>
            <label class="ig-switch" style="transform:scale(0.92);"><input type="checkbox" data-storyimggen-toggle="${c.id}" ${on ? 'checked' : ''}><span class="track"></span></label>
        </div>`;
    }).join('');
    wrap.querySelectorAll('[data-storyimggen-toggle]').forEach(t => {
        t.addEventListener('change', () => {
            const s = igGetCharPostSetting(t.dataset.storyimggenToggle);
            s.storyImgGen = t.checked;
            if (typeof saveData === 'function') saveData();
        });
    });
}

// ===== 任务3：单角色主动发帖详情设置 =====
let igApDetailCharId = null;

// 每角色设置默认值（首次打开时初始化）
function igGetCharPostSetting(charId) {
    const all = igGetPostSettings();
    if (!all[charId]) all[charId] = { enabled: false, startHour: 9, endHour: 23, minPerDay: 1, maxPerDay: 3, postCycleDays: 1, useGallery: true };
    const s = all[charId];
    if (s.startHour === undefined) s.startHour = 9;
    if (s.endHour === undefined) s.endHour = 23;
    if (s.minPerDay === undefined) s.minPerDay = 1;
    if (s.maxPerDay === undefined) s.maxPerDay = 3;
    if (s.postCycleDays === undefined) s.postCycleDays = 1;
    if (s.useGallery === undefined) s.useGallery = true;
    if (s.fanPrompt === undefined) s.fanPrompt = '';
    if (s.imgGen === undefined) s.imgGen = false;
    if (s.storyImgGen === undefined) s.storyImgGen = false;
    if (s.storyEnabled === undefined) s.storyEnabled = false;
    if (s.storyCycleDays === undefined) s.storyCycleDays = 2;
    if (s.storyPerCycle === undefined) s.storyPerCycle = 2;
    if (s.replyEnabled === undefined) s.replyEnabled = false;
    if (s.replyMinHours === undefined) s.replyMinHours = 0.5;
    if (s.replyMaxHours === undefined) s.replyMaxHours = 2;
    if (s.replyCount === undefined) s.replyCount = 1;
    return s;
}

function igOpenAutoPostDetail(charId) {
    igApDetailCharId = charId;
    const c = (db.characters || []).find(x => x.id === charId);
    document.getElementById('ig-apd-title').textContent = `${c ? (igCharDisplayName(c)) : '角色'} · 主动发帖`;
    const s = igGetCharPostSetting(charId);
    document.getElementById('ig-apd-start').value = s.startHour;
    document.getElementById('ig-apd-end').value = s.endHour;
    document.getElementById('ig-apd-cycle-days').value = s.postCycleDays;
    document.getElementById('ig-apd-min').value = s.minPerDay;
    document.getElementById('ig-apd-max').value = s.maxPerDay;
    document.getElementById('ig-apd-use-gallery').checked = s.useGallery;
    document.getElementById('ig-apd-gallery-count').textContent = `共 ${(db.igCharGalleries?.[charId] || []).length} 张图片`;
    switchScreen('ig-ap-detail-screen');
}

function igBindAutoPostDetail() {
    const screen = document.getElementById('ig-ap-detail-screen');
    if (!screen) return;
    // 返回 → 回 Ins 设置页
    document.getElementById('ig-apd-back').addEventListener('click', () => {
        window.__isBackNavigation = true;
        switchScreen('ig-comment-settings-screen');
        window.__isBackNavigation = false;
    });
    // 图库入口
    document.getElementById('ig-apd-gallery-entry').addEventListener('click', () => {
        if (igApDetailCharId) igOpenGallery(igApDetailCharId);
    });
    // 保存：校验并持久化
    document.getElementById('ig-apd-save').addEventListener('click', () => {
        if (!igApDetailCharId) return;
        const startHour = parseInt(document.getElementById('ig-apd-start').value, 10);
        const endHour = parseInt(document.getElementById('ig-apd-end').value, 10);
        const postCycleDays = parseInt(document.getElementById('ig-apd-cycle-days').value, 10);
        const minPerDay = parseInt(document.getElementById('ig-apd-min').value, 10);
        const maxPerDay = parseInt(document.getElementById('ig-apd-max').value, 10);
        const useGallery = document.getElementById('ig-apd-use-gallery').checked;
        if (isNaN(startHour) || isNaN(endHour) || startHour < 0 || endHour < 0 || startHour > 23 || endHour > 23) { showToast('时间段需在 0~23 点之间'); return; }
        if (startHour > endHour) { showToast('开始时间需早于结束时间'); return; }
        if (isNaN(postCycleDays) || postCycleDays < 1 || postCycleDays > 365) { showToast('周期天数需在 1~365 之间'); return; }
        if (isNaN(minPerDay) || isNaN(maxPerDay) || minPerDay < 0 || maxPerDay < 0 || minPerDay > maxPerDay) { showToast('每周期条数需满足 最少 ≤ 最多'); return; }
        const s = igGetCharPostSetting(igApDetailCharId);
        s.startHour = startHour; s.endHour = endHour;
        s.postCycleDays = postCycleDays;
        s.minPerDay = minPerDay; s.maxPerDay = maxPerDay;
        s.useGallery = useGallery;
        // 改了周期或条数就重新按现实时间排一次计划
        delete igGetAutoPostPlan()[igApDetailCharId];
        if (s.enabled && typeof igScheduleCharTimers === 'function') igScheduleCharTimers(igApDetailCharId);
        saveData().then(() => {
            showToast('发帖设置已保存');
            igRenderAutoPostList();
            window.__isBackNavigation = true;
            switchScreen('ig-comment-settings-screen');
            window.__isBackNavigation = false;
        });
    });
}

// ===== 任务4：角色主动发帖引擎 =====
// 每个开启的角色按现实时间循环：每 postCycleDays 天为一轮，在设定时间段内随机排 minPerDay~maxPerDay 个发帖时刻。
// 计划持久化 db.igAutoPostPlan[charId] = { cycleStart, items:[{at,done}] }；
// App 被划掉没运行时也在按真实时间走，下次打开会把错过的最近一轮按原计划时刻补出来（最多 maxPerDay 条），不会靠后台计时。

function igBeijingNow() {
    return new Date(Date.now() + 8 * 3600000 + new Date().getTimezoneOffset() * 60000);
}

function igGetAutoPostPlan() {
    if (!db.igAutoPostPlan) db.igAutoPostPlan = {};
    return db.igAutoPostPlan;
}

const igScheduledKeys = new Set(); // 内存防重复挂定时器：`post|${charId}|${at}`

function igPostCycleMs(s) {
    const days = Math.max(1, Math.min(365, parseInt(s.postCycleDays, 10) || 1));
    return days * 86400000;
}

// 把北京时间某天某小时转成真实时间戳
function igBeijingEpoch(y, m, d, h, min, sec) {
    return Date.UTC(y, m, d, h, min, sec || 0) - 8 * 3600000;
}

function igNextBeijingWindowStart(now, startHour) {
    const b = new Date(now + 8 * 3600000);
    return Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() + 1, startHour, 0, 0) - 8 * 3600000;
}

// 为一轮（cycleStart ~ cycleStart+cycleMs）生成随机发帖时刻：只落在每天 startHour~endHour 内
// 返回 null 表示这一轮已经没有可用的时间段（比如只设 1 天且今天的时间段已经过了）
function igPostSlots(cycleStart, cycleMs, s, minAt) {
    const days = Math.max(1, Math.round(cycleMs / 86400000));
    const minN = Math.max(0, parseInt(s.minPerDay, 10) || 0);
    const maxN = Math.max(minN, parseInt(s.maxPerDay, 10) || minN);
    const n = minN + Math.floor(Math.random() * (maxN - minN + 1));
    if (n <= 0) return [];
    const startHour = Math.min(23, Math.max(0, parseInt(s.startHour, 10) || 0));
    const endHour = Math.min(23, Math.max(startHour, parseInt(s.endHour, 10) || startHour));
    const b = new Date(cycleStart + 8 * 3600000);
    const y0 = b.getUTCFullYear(), m0 = b.getUTCMonth(), d0 = b.getUTCDate();
    const floor = Math.max(cycleStart + 60000, Number(minAt) || 0);
    const ranges = [];
    for (let i = 0; i < days; i++) {
        const ref = new Date(Date.UTC(y0, m0, d0 + i));
        const ws = igBeijingEpoch(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate(), startHour, 0, 0);
        const we = igBeijingEpoch(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate(), endHour, 59, 59);
        const a = Math.max(ws, floor);
        const z = Math.min(we, cycleStart + cycleMs - 1000);
        if (z > a) ranges.push([a, z]);
    }
    if (!ranges.length) return null;
    const total = ranges.reduce((sum, r) => sum + (r[1] - r[0]), 0);
    const out = [];
    for (let i = 0; i < n; i++) {
        let pick = Math.random() * total;
        let at = ranges[0][0];
        for (const r of ranges) {
            const len = r[1] - r[0];
            if (pick < len) { at = r[0] + Math.floor(pick); break; }
            pick -= len;
            at = r[0];
        }
        out.push(at);
    }
    out.sort((x, y) => x - y);
    return out;
}

// 确保当前角色有一份符合现实时间的发帖计划；返回 { plan, missed }，missed 是 App 没开期间错过、需要补发的计划时刻
function igEnsurePlan(charId) {
    const s = igGetCharPostSetting(charId);
    const cycleMs = igPostCycleMs(s);
    const maxN = Math.max(0, parseInt(s.maxPerDay, 10) || 0);
    const plans = igGetAutoPostPlan();
    const now = Date.now();
    let plan = plans[charId];
    if (!plan || !plan.cycleStart) {
        // 旧版按天计划或首次启用：按当前现实时间重新起一轮
        let cycleStart = now;
        let slots = igPostSlots(cycleStart, cycleMs, s, now + 60000);
        if (slots === null) {
            // 今天的时间段已经过去，顺延到明天的时间段开始第一轮
            cycleStart = igNextBeijingWindowStart(now, s.startHour);
            slots = igPostSlots(cycleStart, cycleMs, s, 0) || [];
        }
        plan = plans[charId] = { cycleStart, items: slots.map(at => ({ at, done: false })) };
        saveData();
        return { plan, missed: [] };
    }
    const missed = [];
    let advanced = 0;
    while (now >= plan.cycleStart + cycleMs && advanced < 400) {
        (plan.items || []).forEach(it => { if (!it.done && it.at <= now) missed.push(it.at); });
        plan.cycleStart += cycleMs;
        const currentCycle = plan.cycleStart + cycleMs > now;
        const slots = igPostSlots(plan.cycleStart, cycleMs, s, currentCycle ? now + 60000 : 0) || [];
        plan.items = slots.map(at => ({ at, done: false }));
        advanced++;
    }
    if (advanced > 0) {
        // 跨了很多轮时只补最近一轮里错过的，最多 maxN 条，避免一下子刷屏
        if (missed.length > maxN) missed.splice(0, missed.length - maxN);
        saveData();
    }
    return { plan, missed };
}

function igScheduleCharTimers(charId) {
    const s = igGetCharPostSetting(charId);
    if (!s.enabled) return;
    const res = igEnsurePlan(charId);
    const plan = res.plan;
    const now = Date.now();
    if (res.missed.length) {
        // 现实时间里已经错过的时刻：下次打开时尽快补发，保留原计划时刻
        plan.items.forEach(it => { if (it.at <= now) it.done = true; });
        res.missed.forEach((at, i) => {
            const delay = igRandInt(0, 5000) + i * 1200;
            setTimeout(() => {
                if (!igGetCharPostSetting(charId).enabled) return;
                igCharAutoPost(charId, { scheduledAt: at });
            }, delay);
        });
        saveData();
        return;
    }
    plan.items.forEach(it => {
        if (it.done) return;
        if (it.at <= now) { it.done = true; setTimeout(() => { if (igGetCharPostSetting(charId).enabled) igCharAutoPost(charId, { scheduledAt: it.at }); }, igRandInt(0, 5000)); return; }
        const key = `post|${charId}|${it.at}`;
        if (igScheduledKeys.has(key)) return;
        igScheduledKeys.add(key);
        setTimeout(() => {
            if (!igGetCharPostSetting(charId).enabled) return;
            const cur = igGetAutoPostPlan()[charId];
            const item = cur && (cur.items || []).find(x => x.at === it.at && !x.done);
            if (!item) return;
            item.done = true;
            saveData();
            igCharAutoPost(charId, { scheduledAt: it.at });
        }, Math.max(0, it.at - Date.now()));
    });
    saveData();
}

// 引擎启动：为所有开启的角色挂定时器；每分钟巡检一次，并在页面回到前台时立刻按现实时间校准/补发
function igInitAutoPostEngine() {
    const run = () => {
        const settings = igGetPostSettings();
        Object.keys(settings).forEach(cid => {
            if (settings[cid].enabled) igScheduleCharTimers(cid);
        });
    };
    run();
    setInterval(run, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
    window.addEventListener('focus', run);
}

// ===== 主动快拍引擎：每 N 天随机 M 条；按真实时间推进，App 没开期间的周期下次打开补发 =====
function igGetAutoStoryPlan() {
    if (!db.igAutoStoryPlan) db.igAutoStoryPlan = {};
    return db.igAutoStoryPlan;
}

function igStorySlots(start, cycleMs, count) {
    const slots = [];
    for (let i = 0; i < count; i++) slots.push({ at: start + Math.floor(Math.random() * cycleMs), done: false });
    return slots.sort((a, b) => a.at - b.at);
}

// 按真实时间把计划推进到当前周期；返回最近一个错过周期里待补发的时刻
function igEnsureStoryPlan(charId) {
    const s = igGetCharPostSetting(charId);
    const days = Math.max(1, s.storyCycleDays || 2);
    const count = Math.max(1, s.storyPerCycle || 2);
    const cycleMs = days * 24 * 60 * 60 * 1000;
    const plans = igGetAutoStoryPlan();
    const now = Date.now();
    let plan = plans[charId];
    if (!plan) {
        plan = plans[charId] = { cycleStart: now, items: igStorySlots(now, cycleMs, count) };
        saveData();
        return { plan, missed: [] };
    }
    let missed = [];
    let advanced = 0;
    while (now >= plan.cycleStart + cycleMs && advanced++ < 200) {
        plan.items.forEach(it => { if (!it.done && it.at <= now) missed.push(it.at); });
        plan.cycleStart += cycleMs;
        plan.items = igStorySlots(plan.cycleStart, cycleMs, count);
    }
    if (missed.length > count) missed = missed.slice(-count);
    if (advanced > 1) saveData();
    return { plan, missed };
}

function igScheduleCharStoryTimers(charId) {
    const s = igGetCharPostSetting(charId);
    if (!s.storyEnabled) return;
    const r = igEnsureStoryPlan(charId);
    const plan = r.plan;
    const now = Date.now();
    let due = [];
    if (r.missed.length) {
        due = r.missed.slice();
        // 补发只补错过的一个周期，本周期已到期的跳过，避免一次超发
        plan.items.forEach(it => { if (it.at <= now) it.done = true; });
    } else {
        plan.items.forEach(it => {
            if (it.done) return;
            if (it.at <= now) { it.done = true; due.push(it.at); return; }
            const key = `story|${charId}|${it.at}`;
            if (igScheduledKeys.has(key)) return;
            igScheduledKeys.add(key);
            setTimeout(() => {
                const cur = igGetAutoStoryPlan()[charId];
                const item = cur && cur.items.find(x => x.at === it.at && !x.done);
                if (!item) return;
                item.done = true;
                saveData();
                igGenAutoStories(charId, [it.at]);
            }, it.at - Date.now());
        });
    }
    if (due.length) igGenAutoStories(charId, due);
    saveData();
}

function igInitAutoStoryEngine() {
    const run = () => {
        const cur = igGetPostSettings();
        Object.keys(cur).forEach(cid => { if (cur[cid].storyEnabled) igScheduleCharStoryTimers(cid); });
    };
    run();
    setInterval(run, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
    window.addEventListener('focus', run);
}

// 一次 LLM 调用生成一批快拍文案；timestamp 用计划时刻（补发时落在过去），有效期从生成时刻起算
async function igGenAutoStories(charId, timestamps, opts) {
    opts = opts || {};
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c || !timestamps.length) return false;
    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) return false;

    let activePersona = null;
    if (db.activePersonaId) activePersona = (db.myPersonaPresets || []).find(p => p.id === db.activePersonaId);
    if (!activePersona && db.myPersonaPresets?.length) activePersona = db.myPersonaPresets[0];
    const userPersona = activePersona?.persona ? activePersona.persona.slice(0, 200) : '';
    const wbs = (c.worldBookIds || []).map(id => db.worldBooks?.find(wb => wb.id === id)).filter(wb => wb && wb.disable !== true && wb.enabled !== false).map(wb => wb.content).join('\n');
    const history = (c.history || []).slice(-20)
        .filter(m => m && typeof m.content === 'string' && m.content.trim() && !m.isThinking)
        .map(m => `${m.role === 'user' ? '用户' : (igCharDisplayName(c))}: ${m.content.replace(/<[^>]+>/g, '').slice(0, 80)}`)
        .join('\n');
    const heat = (db.igCharProfiles && db.igCharProfiles[charId] && db.igCharProfiles[charId].heatLevel) || 'unknown';
    const heatDesc = heat === 'top' ? '顶流（几十万到几百万粉丝）' : heat === 'rising' ? '小红（一万到十万粉丝）' : '默默无闻（几百粉丝以内）';

    const prompt = `你正在以一位 Instagram 用户的身份发快拍。
【你的身份】${igCharDisplayName(c)}
人设：${(c.persona || '').slice(0, 300)}
${wbs ? `相关设定：${wbs.slice(0, 300)}` : ''}
${history ? `你最近的生活/聊天记录：\n${history}` : ''}
${userPersona ? `【你的好友（用户）】${userPersona}` : ''}
【你的热度】${heatDesc}
${opts.chatHint ? `【本次补充情境】${String(opts.chatHint).slice(0, 300)}` : ''}

【要求】
1. 生成 ${timestamps.length} 条快拍，每条像真实生活随手拍，面向平台大众
2. 每条含 caption（20字以内，快拍上的文字）和 imageDesc（配图画面描述：要具体描写一张图长什么样，包括主体/场景/动作、环境细节、光线、色调、构图和画风，40~90字；只写画面本身，不要出现文字、字幕、水印、拼图）
3. 只输出 JSON：{"stories":[{"caption":"...","imageDesc":"..."}]}，不要任何解释`;

    let requestBody, endpoint, headers;
    if (provider === 'gemini') {
        endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { 'Content-Type': 'application/json' };
        requestBody = { contents: [{ role: 'user', parts: [{ text: '你是一个只输出 JSON 数据的 API 接口。' + prompt }] }], generationConfig: { temperature: 1.0 } };
    } else {
        endpoint = `${url}/v1/chat/completions`;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
        requestBody = {
            model: model,
            messages: [
                { role: 'system', content: '你是一个只输出 JSON 数据的 API 接口。' },
                { role: 'user', content: prompt }
            ],
            temperature: 1.0
        };
    }

    try {
        let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
        content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
        const m = content.match(/\{[\s\S]*\}/);
        const obj = JSON.parse(m ? m[0] : content);
        const items = Array.isArray(obj) ? obj : (Array.isArray(obj.stories) ? obj.stories : [obj]);
        const s = igGetCharPostSetting(charId);
        const now = Date.now();
        const list = igGetStories();
        if (!Array.isArray(list[charId])) list[charId] = [];
        for (let i = 0; i < timestamps.length; i++) {
            const it = items[i] || items[items.length - 1] || {};
            const caption = String(it.caption || '').slice(0, 100);
            let imageDesc = String(it.imageDesc || '').slice(0, 240);
            let img = null;
            if (s.storyImgGen && typeof generateImageFromTags === 'function') {
                try {
                    const b64 = await generateImageFromTags(imageDesc || caption || '日常随手分享', c);
                    if (b64) img = String(b64).startsWith('data:') ? b64 : 'data:image/png;base64,' + b64;
                } catch (imgErr) {
                    console.warn('[ig] 主动快拍生图失败，回退图库/文字图', imgErr);
                }
            }
            if (!img && s.useGallery) {
                // 没开生图（或生图失败）时，从角色图库里随机选一张当背景图，把快拍文字直接写在背景图上；可重复使用
                const gallery = (db.igCharGalleries && db.igCharGalleries[charId]) || [];
                if (gallery.length) {
                    const pick = gallery[igRandInt(0, gallery.length - 1)];
                    img = await igMakeBgTextImage(pick.img, caption || imageDesc || '日常随手分享', 1080, 1920);
                }
            }
            if (!img) img = igMakeTextImage(caption || imageDesc || 'NO PHOTO', 1080, 1920);
            const storyObj = {
                id: 'cs_' + timestamps[i] + '_' + i,
                charId,
                img,
                caption,
                imageDesc,
                timestamp: timestamps[i],
                expiresAt: now + IG_STORY_TTL,
                seen: false
            };
            list[charId].unshift(storyObj);
            igAddStoryPostNotification(charId, storyObj);
        }
        saveData();
        if (typeof renderInstagramStories === 'function') renderInstagramStories();
        return true;
    } catch (err) {
        console.warn('[ig] 主动快拍生成失败', err);
        showToast('快拍生成失败');
        return false;
    }
}

// ===== 微信聊天联动：角色回复后，小概率会顺手发一条 Ins；对方在聊天里明确叫它去发 Ins 时也会发 =====
const IG_CHAT_POST_CHANCE = 0.035;
const IG_CHAT_STORY_CHANCE = 0.03;
const IG_CHAT_RANDOM_COOLDOWN_MS = 30 * 60 * 1000;

function igChatPlainText(content) {
    return String(content || '')
        .replace(/<think(?:ing)?[\s\S]*?<\/think(?:ing)?>/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/^\[[^\]\n]{1,30}?的消息[:：]\s*([\s\S]*)\]$/, '$1')
        .trim();
}

function igGetChatShareState() {
    if (!db.igChatShareState) db.igChatShareState = {};
    return db.igChatShareState;
}

// 识别“叫角色去发 Ins / 快拍”的明确请求；同时排除“别发 / 不要发”这类否定句
function igDetectInsRequest(text) {
    let raw = String(text || '').replace(/<[^>]+>/g, '').replace(/\s+/g, '').toLowerCase();
    if (!raw) return { requested: false, negated: false, kind: '' };
    const negProbe = raw.replace(/要不要|能不能|可不可以|会不会|能不能够/g, '');
    const negated = /(别|不要|不用|不许|不准|不想|先别|暂时别|别去|不要去)(?:去)?(?:发|更|更新|晒|po|post|上传|分享|快拍|帖子)/i.test(negProbe)
        || /(发|更|更新|晒|po|post|快拍|帖子).{0,4}(算了|不用了|不要了)/i.test(negProbe);
    if (negated) return { requested: false, negated: true, kind: '' };
    const hasIns = /(instagram|insta|\bins\b|\big\b)/i.test(raw)
        || /(?:发|更|更新|晒|拍|po|post|上传|分享|营业).{0,6}(?:ins|ig)/i.test(raw)
        || /(?:ins|ig).{0,6}(?:发|更|更新|晒|拍|po|post|上传|分享|营业)/i.test(raw);
    const hasVerb = /(发|更|更新|晒|po|post|上传|分享|营业|来一?[条个张]|整一?[条个张]|拍)/i.test(raw);
    const explicitStory = /(快拍|story|stories)/i.test(raw) && hasVerb;
    const explicitIns = hasIns && hasVerb;
    if (!explicitIns && !explicitStory) return { requested: false, negated: false, kind: '' };
    let kind = '';
    if (/(快拍|story|stories)/i.test(raw)) kind = 'story';
    else if (/(帖|帖子|post|动态|照片|图)/i.test(raw)) kind = 'post';
    else kind = 'any';
    return { requested: true, negated: false, kind };
}

async function igTriggerChatShare(charId, opts) {
    opts = opts || {};
    const s = igGetCharPostSetting(charId);
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return false;
    if (opts.kind === 'story') {
        if (!s.storyEnabled) return false;
        return await igGenAutoStories(charId, [Date.now()], { chatHint: opts.chatHint || '' });
    }
    if (!s.enabled) return false;
    return await igCharAutoPost(charId, { chatHint: opts.chatHint || '', noAutoStory: true });
}

// 在微信私聊里，角色回复完后调用；返回 { kind, explicit } 或 null（测试也可直接调用）
function igMaybeTriggerFromChat(chat) {
    if (!chat || !chat.id) return null;
    const hist = Array.isArray(chat.history) ? chat.history : [];
    let lastUserIdx = -1;
    for (let i = hist.length - 1; i >= 0; i--) {
        if (hist[i] && hist[i].role === 'user' && !hist[i].isThinking) { lastUserIdx = i; break; }
    }
    if (lastUserIdx < 0) return null;
    const userMsg = hist[lastUserIdx];
    const replies = hist.slice(lastUserIdx + 1).filter(m => m && m.role === 'assistant' && !m.isThinking && !m.isStatusUpdate);
    if (!replies.length) return null;
    const userText = igChatPlainText(userMsg.content);
    const replyText = replies.map(m => igChatPlainText(m.content)).filter(Boolean).join(' ');
    if (!userText) return null;
    // 同一轮用户消息只判断一次，避免“重新生成/重复保存”触发两次
    const dedupeKey = String(userMsg.id || `${userMsg.timestamp || ''}|${userText.slice(0, 60)}`);
    if (chat._igLastChatShareKey === dedupeKey) return null;
    chat._igLastChatShareKey = dedupeKey;

    const s = igGetCharPostSetting(chat.id);
    if (!s.enabled && !s.storyEnabled) return null;

    const req = igDetectInsRequest(userText);
    if (req.negated) return null;
    let kind = '';
    let explicit = false;
    let chatHint = '';
    if (req.requested) {
        explicit = true;
        if (req.kind === 'story') {
            if (s.storyEnabled) kind = 'story';
        } else if (req.kind === 'post') {
            if (s.enabled) kind = 'post';
        } else if (s.enabled) {
            kind = 'post';
        } else if (s.storyEnabled) {
            kind = 'story';
        }
        if (!kind) return null;
        chatHint = `对方刚在微信聊天里明确让你去发 Instagram${kind === 'story' ? '快拍' : '帖子'}，原话是：“${userText.slice(0, 120)}”。请按要求发一条${kind === 'story' ? '快拍' : '帖子'}，结合角色人设、你们的关系和最近聊天内容自然发挥。`;
    } else {
        const state = igGetChatShareState();
        const lastAt = Number(state[chat.id] && state[chat.id].lastRandomAt) || 0;
        if (Date.now() - lastAt < IG_CHAT_RANDOM_COOLDOWN_MS) return null;
        const roll = Math.random();
        const postP = s.enabled ? IG_CHAT_POST_CHANCE : 0;
        const storyP = s.storyEnabled ? IG_CHAT_STORY_CHANCE : 0;
        if (roll < postP) kind = 'post';
        else if (roll < postP + storyP) kind = 'story';
        if (!kind) return null;
        state[chat.id] = { lastRandomAt: Date.now() };
        saveData();
        chatHint = `你刚和对方在微信聊完天（对方说：“${userText.slice(0, 80)}”，你刚回复：“${replyText.slice(0, 80)}”），突然想把此刻的心情或生活分享到 Instagram。请让这条${kind === 'story' ? '快拍' : '帖子'}自然呼应刚才聊到的话题或情绪，结合你的性格、你们的关系和最近聊天内容来写，不要直接暴露私聊隐私。`;
    }

    const delay = explicit ? igRandInt(600, 2000) : igRandInt(1500, 4500);
    setTimeout(() => {
        igTriggerChatShare(chat.id, { kind, chatHint, explicit }).catch(e => console.warn('[ig] 聊天触发生成失败', e));
    }, delay);
    return { kind, explicit };
}

window.igMaybeTriggerFromChat = igMaybeTriggerFromChat;
window.igTriggerChatShare = igTriggerChatShare;

// 催更弹窗（Instagram 风底部半屏）：选中角色 → 立即生成发布一条帖子（不受时间段限制，同样遵守图库规则与热度等级）
// 入口：首页按住往下拉松手（下拉刷新）触发，右上角爱心点击不再触发
function igOpenBoostPicker() {
    const chars = db.characters || [];
    if (!chars.length) { showToast('暂无角色'); return; }
    document.getElementById('ig-heart-pick-overlay')?.remove();
    const scr = document.getElementById('instagram-screen');
    if (!scr) return;
    const ov = document.createElement('div');
    ov.id = 'ig-heart-pick-overlay';
    ov.className = 'ig-boost-overlay';
    const selected = new Set();
    ov.innerHTML = `
        <div class="ig-boost-sheet" role="dialog" aria-modal="true" aria-label="催更">
            <div class="ig-boost-handle"></div>
            <div class="ig-boost-head">
                <div class="ig-boost-title">催更</div>
            </div>
            <div class="ig-boost-list">
                ${chars.map(c => `
                    <button type="button" class="ig-boost-row" data-boost-cid="${c.id}">
                        <span class="ig-boost-ava"><img src="${c.avatar || IG_DEFAULT_AVATAR}" alt=""></span>
                        <span class="ig-boost-name">${igEscapeHtml(igCharDisplayName(c) || '')}</span>
                        <span class="ig-boost-check" data-boost-check>
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                        </span>
                    </button>`).join('')}
            </div>
            <div class="ig-boost-foot">
                <button type="button" class="ig-boost-btn ig-boost-cancel" id="ig-heart-pick-cancel">取消</button>
                <button type="button" class="ig-boost-btn ig-boost-go" id="ig-heart-pick-go" disabled>立即催更</button>
            </div>
        </div>`;
    scr.appendChild(ov);
    // 强制回流后再加 show，保证底部弹入动画生效
    void ov.offsetHeight;
    ov.classList.add('show');
    const close = () => {
        if (!ov.classList.contains('show')) return;
        ov.classList.remove('show');
        setTimeout(() => ov.remove(), 260);
    };
    const syncSelection = () => {
        ov.querySelectorAll('.ig-boost-row').forEach(row => {
            row.classList.toggle('on', selected.has(row.dataset.boostCid));
        });
        const go = ov.querySelector('#ig-heart-pick-go');
        go.disabled = selected.size === 0;
        go.textContent = selected.size ? `立即催更（${selected.size}）` : '立即催更';
    };
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    ov.querySelector('#ig-heart-pick-cancel').addEventListener('click', close);
    ov.querySelectorAll('.ig-boost-row').forEach(row => {
        row.addEventListener('click', () => {
            const cid = row.dataset.boostCid;
            if (selected.has(cid)) selected.delete(cid); else selected.add(cid);
            syncSelection();
        });
    });
    ov.querySelector('#ig-heart-pick-go').addEventListener('click', async () => {
        if (!selected.size || refreshing) { showToast('请至少选择一位角色'); return; }
        const ids = [...selected];
        ov.remove();
        showToast(`正在催更 ${ids.length} 位角色…`);
        const results = await Promise.allSettled(ids.map(cid => igCharAutoPost(cid)));
        const ok = results.filter(r => r.status === 'fulfilled' && r.value !== false).length;
        const failed = ids.length - ok;
        renderInstagramPosts();
        if (failed) showToast(`${ok} 位发帖成功，${failed} 位失败`);
    });
}
window.igOpenBoostPicker = igOpenBoostPicker;

// 首页下拉刷新（Q 弹回弹）：按住页面往下拖 → 松手回弹 → 弹出催更弹窗
function igInitPullRefresh() {
    const scr = document.getElementById('instagram-screen');
    if (!scr) return;
    const content = scr.querySelector('main.content');
    if (!content) return;
    let wrap = document.getElementById('ig-pull-wrap');
    if (!wrap) {
        const stories = document.getElementById('ig-stories-row');
        const feed = document.getElementById('ig-posts-feed');
        if (!stories || !feed) return;
        wrap = document.createElement('div');
        wrap.id = 'ig-pull-wrap';
        content.insertBefore(wrap, stories);
        wrap.appendChild(stories);
        wrap.appendChild(feed);
        const ind = document.createElement('div');
        ind.id = 'ig-refresh-ind';
        ind.setAttribute('aria-hidden', 'true');
        ind.innerHTML = '<div class="ig-refresh-spinner"><svg viewBox="0 0 36 36" width="26" height="26"><defs><linearGradient id="igRefreshGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f9ce34"/><stop offset="0.5" stop-color="#ee2a7b"/><stop offset="1" stop-color="#6228d7"/></linearGradient></defs><circle class="ig-refresh-track" cx="18" cy="18" r="13" fill="none" stroke="#efefef" stroke-width="3"/><circle class="ig-refresh-arc" cx="18" cy="18" r="13" fill="none" stroke="url(#igRefreshGrad)" stroke-width="3" stroke-linecap="round" stroke-dasharray="81.68" stroke-dashoffset="81.68"/></svg></div><div class="ig-refresh-label">下拉催更</div>';
        content.insertBefore(ind, wrap);
    }
    const ind = document.getElementById('ig-refresh-ind');
    if (!ind) return;
    const spin = ind.querySelector('.ig-refresh-spinner');
    const arc = ind.querySelector('.ig-refresh-arc');
    const label = ind.querySelector('.ig-refresh-label');
    const CIRC = 2 * Math.PI * 13;
    const MAX_PULL = 92, THRESHOLD = 56, HOLD = 46, IND_H = 46;
    let startY = 0, startX = 0, tracking = false, axis = '', pulling = false, pull = 0, refreshing = false, springTimer = 0;

    const setPull = (p) => {
        pull = p;
        wrap.style.transform = p > 0 ? `translate3d(0,${p}px,0)` : '';
        ind.style.transform = `translate3d(0,${p - IND_H}px,0)`;
        ind.style.opacity = p > 0 ? String(Math.min(1, p / 22)) : '';
        const prog = Math.min(1, p / THRESHOLD);
        arc.style.strokeDashoffset = String(CIRC * (1 - prog * 0.8));
        spin.style.transform = `rotate(${(prog * 270).toFixed(1)}deg)`;
        ind.classList.toggle('ready', p >= THRESHOLD);
        label.textContent = p >= THRESHOLD ? '松开催更' : '下拉催更';
    };
    const resetSpring = () => {
        clearTimeout(springTimer);
        wrap.classList.remove('ig-spring');
        ind.classList.remove('ig-spring');
    };
    const springBack = (delay) => {
        wrap.classList.add('ig-spring');
        ind.classList.add('ig-spring');
        wrap.style.transform = '';
        ind.style.transform = '';
        ind.style.opacity = '';
        ind.classList.remove('ready', 'loading');
        spin.classList.remove('spinning');
        spin.style.transform = '';
        arc.style.strokeDashoffset = '';
        label.textContent = '下拉催更';
        pull = 0;
        springTimer = setTimeout(resetSpring, delay || 520);
    };
    const endPull = (cancelled) => {
        if (!tracking && !pulling) return;
        tracking = false;
        if (!pulling) return;
        pulling = false;
        // 拖动后松手会误触帖子/快拍点击，短暂吞掉这次 click
        const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
        content.addEventListener('click', swallow, true);
        setTimeout(() => content.removeEventListener('click', swallow, true), 420);
        const shouldOpen = !cancelled && pull >= THRESHOLD && !refreshing;
        if (shouldOpen) {
            refreshing = true;
            ind.classList.add('ready', 'loading');
            spin.classList.add('spinning');
            arc.style.strokeDashoffset = String(CIRC * 0.2);
            label.textContent = '正在催更…';
            clearTimeout(springTimer);
            wrap.classList.add('ig-spring');
            ind.classList.add('ig-spring');
            wrap.style.transform = `translate3d(0,${HOLD}px,0)`;
            ind.style.transform = `translate3d(0,${HOLD - IND_H}px,0)`;
            ind.style.opacity = '1';
            pull = HOLD;
            springTimer = setTimeout(() => {
                refreshing = false;
                springBack(520);
                // 回弹同时弹出催更弹窗
                try { igOpenBoostPicker(); } catch (e) { console.warn('[ig] 打开催更弹窗失败', e); }
            }, 480);
        } else {
            springBack(520);
        }
    };
    const canStart = () => {
        if (refreshing) return false;
        if (!scr.classList.contains('active')) return false;
        if (content.scrollTop > 0) return false;
        if (scr.querySelector('#ig-heart-pick-overlay, .ig-cmt-overlay')) return false;
        const sv = document.getElementById('ig-story-viewer');
        if (sv && sv.style.display !== 'none') return false;
        if (document.getElementById('ig-new-post-screen')?.classList.contains('active')) return false;
        return true;
    };
    content.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        if (!canStart()) return;
        resetSpring();
        startY = e.touches[0].clientY;
        startX = e.touches[0].clientX;
        tracking = true; axis = ''; pulling = false; pull = 0;
        wrap.style.transform = '';
        ind.style.opacity = '';
        ind.style.transform = `translate3d(0,${-IND_H}px,0)`;
    }, { passive: true });
    content.addEventListener('touchmove', (e) => {
        if (!tracking) return;
        if (e.touches.length !== 1) { if (pulling) endPull(true); tracking = false; return; }
        const dy = e.touches[0].clientY - startY;
        const dx = e.touches[0].clientX - startX;
        if (!axis) {
            if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
            if (dy > 0 && Math.abs(dy) > Math.abs(dx) && content.scrollTop <= 0) {
                axis = 'v';
                resetSpring();
            } else {
                tracking = false;
                return;
            }
        }
        if (axis !== 'v') return;
        if (content.scrollTop > 0) { endPull(true); return; }
        if (dy <= 0) { if (pulling) setPull(0); return; }
        if (e.cancelable) e.preventDefault();
        pulling = true;
        setPull(Math.min(MAX_PULL, dy * 0.52));
    }, { passive: false });
    content.addEventListener('touchend', () => endPull(false), { passive: true });
    content.addEventListener('touchcancel', () => endPull(true), { passive: true });
    // 切屏/打开快拍或新帖时复位，避免把位移带出去
    const resetAll = () => { if (refreshing) return; tracking = false; pulling = false; resetSpring(); wrap.style.transform = ''; ind.style.opacity = ''; ind.style.transform = `translate3d(0,${-IND_H}px,0)`; };
    window.addEventListener('ig:pull-reset', resetAll);
}
window.igInitPullRefresh = igInitPullRefresh;

// 右上角爱心：点击进入通知页（点赞/评论/关注消息）；首页仍保留下拉刷新
function igBindHeartBoost() {
    const btn = document.getElementById('ig-heart-btn');
    if (btn) {
        btn.style.cursor = 'pointer';
        btn.title = '通知';
        btn.setAttribute('aria-label', '通知');
        btn.addEventListener('click', () => {
            igRenderNotifications();
            igMarkAllNotifRead();
            switchScreen('ig-notif-screen');
        });
    }
    igInitPullRefresh();
}

// 角色帖子的互动数：按该角色 heatLevel 三档生成，点赞 > 转发 > 评论 > 推荐
function igGenerateCharCounts(charId) {
    const tier = (db.igCharProfiles && db.igCharProfiles[charId] && db.igCharProfiles[charId].heatLevel) || 'unknown';
    let likes;
    if (tier === 'top') likes = igRandInt(400000, 2000000);
    else if (tier === 'rising') likes = igRandInt(10000, 100000);
    else likes = igRandInt(0, 40);
    const reposts = likes > 0 ? igRandInt(Math.floor(likes * 0.2), Math.max(Math.floor(likes * 0.2), likes - 1)) : 0;
    const comments = reposts > 0 ? igRandInt(0, reposts - 1) : 0;
    const recommends = comments > 0 ? igRandInt(0, comments - 1) : 0;
    return { likes, reposts, comments, recommends };
}

// 在画布中央写白字（自动换行、带阴影），供文字图/背景图共用
function igPaintCardText(ctx, w, h, text) {
    const str = String(text || '').trim() || '分享日常';
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    const fontSize = str.length > 60 ? 46 : str.length > 36 ? 58 : str.length > 16 ? 74 : 92;
    ctx.font = `bold ${fontSize}px sans-serif`;
    const maxW = w - 150;
    const lines = [];
    let line = '';
    for (const ch of str) {
        if (ch === '\n') { lines.push(line); line = ''; continue; }
        if (line && ctx.measureText(line + ch).width > maxW) { lines.push(line); line = ch; }
        else line += ch;
    }
    if (line) lines.push(line);
    const lh = fontSize * 1.42;
    const startY = h / 2 - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => ctx.fillText(l, w / 2, startY + i * lh));
    ctx.restore();
}

// 黑底白字文字图（默认 1080x1080；快拍可传竖版 1080x1920）
function igMakeTextImage(text, w, h) {
    w = w || 1080; h = h || 1080;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    igPaintCardText(ctx, w, h, text);
    return canvas.toDataURL('image/jpeg', 0.85);
}

// 图库背景图 + 文字：把帖子/快拍内容直接写在背景图上（背景铺满居中裁剪，加暗色蒙层保证白字清晰）
function igMakeBgTextImage(bgSrc, text, w, h) {
    w = w || 1080; h = h || 1080;
    return new Promise(resolve => {
        let done = false;
        const finish = (canvas) => {
            if (done) return;
            done = true;
            try { resolve(canvas.toDataURL('image/jpeg', 0.86)); }
            catch (e) { resolve(igMakeTextImage(text, w, h)); }
        };
        const img = new Image();
        img.onload = () => {
            if (done) return;
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) { done = true; resolve(igMakeTextImage(text, w, h)); return; }
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, w, h);
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
                const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
                ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
                const grad = ctx.createLinearGradient(0, 0, 0, h);
                grad.addColorStop(0, 'rgba(0,0,0,0.18)');
                grad.addColorStop(0.5, 'rgba(0,0,0,0.26)');
                grad.addColorStop(1, 'rgba(0,0,0,0.52)');
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, w, h);
            }
            igPaintCardText(ctx, w, h, text);
            finish(canvas);
        };
        img.onerror = () => {
            if (done) return;
            done = true;
            resolve(igMakeTextImage(text, w, h));
        };
        img.src = bgSrc;
    });
}

// 角色主动发一次帖：AI 生成面向大众的文案+配图描述 → 选图库图或黑底文字图 → 落库
// opts: { scheduledAt: 原计划时刻（补发时落在过去）, chatHint: 聊天触发时的补充情境, noAutoStory: 聊天触发时不额外随机发快拍 }
async function igCharAutoPost(charId, opts) {
    opts = opts || {};
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return false;
    const s = igGetCharPostSetting(charId);
    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) { showToast('请先在设置中配置 API，角色发帖失败'); return false; }

    // 上下文：角色人设 + 世界书 + 最近20条聊天 + 用户人设
    let activePersona = null;
    if (db.activePersonaId) activePersona = (db.myPersonaPresets || []).find(p => p.id === db.activePersonaId);
    if (!activePersona && db.myPersonaPresets?.length) activePersona = db.myPersonaPresets[0];
    const userPersona = activePersona?.persona ? activePersona.persona.slice(0, 200) : '';
    const wbs = (c.worldBookIds || []).map(id => db.worldBooks?.find(wb => wb.id === id)).filter(wb => wb && wb.disable !== true && wb.enabled !== false).map(wb => wb.content).join('\n');
    const history = (c.history || []).slice(-20)
        .filter(m => m && typeof m.content === 'string' && m.content.trim() && !m.isThinking)
        .map(m => `${m.role === 'user' ? '用户' : (igCharDisplayName(c))}: ${m.content.replace(/<[^>]+>/g, '').slice(0, 80)}`)
        .join('\n');
    const heat = (db.igCharProfiles && db.igCharProfiles[charId] && db.igCharProfiles[charId].heatLevel) || 'unknown';
    const heatDesc = heat === 'top' ? '顶流（几十万到几百万粉丝）' : heat === 'rising' ? '小红（一万到十万粉丝）' : '默默无闻（几百粉丝以内）';

    const myHandle = igGetMyHandle();
    const prompt = `你正在以一位 Instagram 用户的身份发帖。
【你的身份】${igCharDisplayName(c)}
人设：${(c.persona || '').slice(0, 300)}
${wbs ? `相关设定：${wbs.slice(0, 300)}` : ''}
${history ? `你最近的生活/聊天记录：\n${history}` : ''}
${userPersona ? `【你的好友（用户）】${userPersona}` : ''}
【用户的 Instagram 账号】@${myHandle}
【你的热度】${heatDesc}
${opts.chatHint ? `【本次补充情境】${String(opts.chatHint).slice(0, 300)}` : ''}

【要求】
1. 发一条面向平台大众的帖子（不是对特定人说话），内容符合人设、像真实生活分享
2. caption：帖子文案（可带 emoji 和 #标签，20字以内）
3. 是否 @用户：只有当这条内容本身和用户有关、适合公开点名时才 @用户——比如官宣恋情/关系、发两人的合照、一起出游/约会/纪念日/一起做的某件事、感谢或表白、给用户庆生等；这时把 @${myHandle} 自然写进 caption，并把 mentionUser 设为 true，同时 imageDesc 要按“两个人一起”的画面来写（例如合照、两人同框）；日常单人照、普通心情或与用户无关的内容不要 @，mentionUser 设为 false
4. imageDesc：配图画面描述——要具体描写这张图的样子，像给画师或摄影师的画面说明：主体是谁或什么、在做什么、周围环境和细节、光线、色调、构图、画风，40~90字；只写画面本身，不要出现文字、字幕、水印，也不要用“一张……的图片”这种笼统说法
5. 只输出 JSON：{"caption":"...","imageDesc":"...","mentionUser":false}，不要任何解释`;

    let requestBody, endpoint, headers;
    if (provider === 'gemini') {
        endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { 'Content-Type': 'application/json' };
        requestBody = { contents: [{ role: 'user', parts: [{ text: '你是一个只输出 JSON 数据的 API 接口。' + prompt }] }], generationConfig: { temperature: 1.0 } };
    } else {
        endpoint = `${url}/v1/chat/completions`;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
        requestBody = {
            model: model,
            messages: [
                { role: 'system', content: '你是一个只输出 JSON 数据的 API 接口。' },
                { role: 'user', content: prompt }
            ],
            temperature: 1.0
        };
    }

    try {
        let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
        content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
        const m = content.match(/\{[\s\S]*\}/);
        const obj = JSON.parse(m ? m[0] : content);
        const caption = String(obj.caption || '').slice(0, 100);
        const mentionMe = obj.mentionUser === true || obj.mention === true;
        let imageDesc = String(obj.imageDesc || '').slice(0, 240);

        // 配图：开启发帖生图 → 调绘图工坊生图 API（角色提示词/参考图取自工坊配置）；
        // 没开生图、未配置或生成失败 → 从 INS 图库随机选一张当背景图，把帖子内容直接写在背景图上（可重复使用）；图库为空再用黑底文字图
        let img = null;
        if (s.imgGen && typeof generateImageFromTags === 'function') {
            try {
                showToast(`${igCharDisplayName(c)} 正在生成帖子配图…`);
                const b64 = await generateImageFromTags(imageDesc || caption || '日常随手分享', c);
                if (b64) img = String(b64).startsWith('data:') ? b64 : 'data:image/png;base64,' + b64;
            } catch (imgErr) {
                console.warn('[ig] 发帖生图失败，回退备用配图', imgErr);
                showToast('生图失败，已使用备用配图');
            }
        }
        if (!img) {
            const gallery = (db.igCharGalleries && db.igCharGalleries[charId]) || [];
            if (s.useGallery && gallery.length) {
                const pick = gallery[igRandInt(0, gallery.length - 1)];
                img = await igMakeBgTextImage(pick.img, caption || imageDesc || '分享日常');
            } else {
                img = igMakeTextImage(caption || imageDesc || 'NO PHOTO');
            }
        }

        const post = {
            id: 'cp_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            charId,
            img,
            desc: caption,
            imageDesc,
            counts: igGenerateCharCounts(charId),
            timestamp: Number(opts.scheduledAt) || Date.now(),
            comments: []
        };
        if (!db.igCharPosts) db.igCharPosts = {};
        if (!Array.isArray(db.igCharPosts[charId])) db.igCharPosts[charId] = [];
        db.igCharPosts[charId].unshift(post);
        // 角色发帖 -> 通知（右上角爱心里的 刚刚分享了一篇帖子）
        igAddNotification(charId, 'post', '', Object.assign({ postId: post.id }, opts.scheduledAt ? { timestamp: Number(opts.scheduledAt) } : {}));
        // 帖子里 @ 了用户（官宣/合照等）-> 额外生成「在帖子中提到了你」通知
        if (mentionMe || caption.includes('@' + myHandle)) {
            if (!String(post.desc || '').includes('@' + myHandle)) post.desc = (post.desc ? post.desc + ' ' : '') + '@' + myHandle;
            igAddNotification(charId, 'mention', '', Object.assign({ postId: post.id, mentionIn: 'post' }, opts.scheduledAt ? { timestamp: Number(opts.scheduledAt) } : {}));
        }

        // 每次发帖有 50% 概率同步发一条快拍，24 小时后自动过期（主动快拍开启或聊天指定发帖时让位，避免重复）
        if (!opts.noAutoStory && !s.storyEnabled && Math.random() < 0.5) {
            const now = Date.now();
            const story = {
                id: 'cs_' + now + '_' + Math.floor(Math.random() * 1000),
                charId,
                imgRef: post.id,
                caption,
                timestamp: now,
                expiresAt: now + IG_STORY_TTL,
                seen: false
            };
            if (s.storyImgGen && typeof generateImageFromTags === 'function') {
                try {
                    const b64 = await generateImageFromTags(imageDesc || caption || '日常随手分享', c);
                    if (b64) story.img = String(b64).startsWith('data:') ? b64 : 'data:image/png;base64,' + b64;
                } catch (imgErr) {
                    console.warn('[ig] 快拍生图失败，复用帖子配图', imgErr);
                }
            }
            const stories = igGetStories();
            if (!Array.isArray(stories[charId])) stories[charId] = [];
            stories[charId].unshift(story);
            igAddStoryPostNotification(charId, story);
        }

        saveData();
        if (typeof renderInstagramStories === 'function') renderInstagramStories();
        if (typeof renderInstagramPosts === 'function') { try { renderInstagramPosts(); } catch (e) { /* 不在 Ins 页时忽略 */ } }
        showToast(`${igCharDisplayName(c)} 发布了新帖子`);
        // 自动生成评论区（5~10条路人，异步）
        igGenerateCharPostComments(charId, post);
        return true;
    } catch (err) {
        showToast('角色发帖生成失败');
        return false;
    }
}

// ===== 任务2：角色专属 INS 图库 =====
// db.igCharGalleries[charId] = [{id, img(base64 480px方图)}]：角色发帖/快拍没开生图时，从图库随机选一张当背景图，把内容写在背景上（可重复用）
let igGalCharId = null;   // 当前图库角色
let igGalManage = false;  // 是否管理模式
const igGalSelected = new Set();

function igGetGallery(charId) {
    if (!db.igCharGalleries) db.igCharGalleries = {};
    if (!db.igCharGalleries[charId]) db.igCharGalleries[charId] = [];
    return db.igCharGalleries[charId];
}

function igOpenGallery(charId) {
    igGalCharId = charId;
    igGalManage = false;
    igGalSelected.clear();
    const c = (db.characters || []).find(x => x.id === charId);
    document.getElementById('ig-gal-title').textContent = `${c ? (igCharDisplayName(c)) : '角色'} · INS图库`;
    igRenderGalleryPage();
    switchScreen('ig-gallery-screen');
}

function igRenderGalleryPage() {
    const grid = document.getElementById('ig-gal-grid');
    if (!grid || !igGalCharId) return;
    const items = igGetGallery(igGalCharId);
    const manageBtn = document.getElementById('ig-gal-manage');
    const actionbar = document.getElementById('ig-gal-actionbar');
    manageBtn.textContent = igGalManage ? '完成' : '管理';
    actionbar.classList.toggle('visible', igGalManage && items.length > 0);
    document.getElementById('ig-gal-delete').textContent = `删除所选 (${igGalSelected.size})`;

    let html = '';
    if (!igGalManage) {
        html += `<div class="ig-gal-upload" id="ig-gal-upload-tile"></div>`;
    }
    html += items.map((it, i) => `
        <div class="ig-gal-cell ${igGalSelected.has(it.id) ? 'selected' : ''}" data-gidx="${i}">
            <div class="ig-gal-imgwrap">
                <img src="${it.img}">
                ${igGalManage ? `<div class="ig-gal-check">${igGalSelected.has(it.id) ? '✓' : ''}</div>` : ''}
            </div>
        </div>`).join('');
    grid.innerHTML = html;

    // 上传入口
    grid.querySelector('#ig-gal-upload-tile')?.addEventListener('click', () => {
        document.getElementById('ig-gal-input').click();
    });
    // 管理模式下点格子切换选中
    if (igGalManage) {
        grid.querySelectorAll('.ig-gal-cell').forEach(cell => {
            cell.addEventListener('click', () => {
                const it = igGetGallery(igGalCharId)[parseInt(cell.dataset.gidx, 10)];
                if (!it) return;
                igGalSelected.has(it.id) ? igGalSelected.delete(it.id) : igGalSelected.add(it.id);
                igRenderGalleryPage();
            });
        });
    }
}

function igBindGalleryPage() {
    const screen = document.getElementById('ig-gallery-screen');
    if (!screen) return;
    // 返回 → 回单角色发帖详情设置
    document.getElementById('ig-gal-back').addEventListener('click', () => {
        window.__isBackNavigation = true;
        switchScreen('ig-ap-detail-screen');
        window.__isBackNavigation = false;
    });
    // 管理/完成切换
    document.getElementById('ig-gal-manage').addEventListener('click', () => {
        igGalManage = !igGalManage;
        igGalSelected.clear();
        igRenderGalleryPage();
    });
    // 批量删除
    document.getElementById('ig-gal-delete').addEventListener('click', () => {
        if (!igGalSelected.size) { showToast('请先勾选图片'); return; }
        const items = igGetGallery(igGalCharId).filter(it => !igGalSelected.has(it.id));
        db.igCharGalleries[igGalCharId] = items;
        igGalSelected.clear();
        saveData();
        igRenderGalleryPage();
        showToast('已删除');
    });
    document.getElementById('ig-gal-cancel').addEventListener('click', () => {
        igGalManage = false;
        igGalSelected.clear();
        igRenderGalleryPage();
    });
    // 批量上传：居中截方 → 480px jpeg 0.8
    document.getElementById('ig-gal-input').addEventListener('change', (ev) => {
        const files = [...ev.target.files];
        if (!files.length || !igGalCharId) return;
        let done = 0;
        const items = igGetGallery(igGalCharId);
        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    const size = Math.min(img.width, img.height);
                    const scale = Math.min(1, 480 / size);
                    const out = Math.round(size * scale);
                    const canvas = document.createElement('canvas');
                    canvas.width = out; canvas.height = out;
                    canvas.getContext('2d').drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, out, out);
                    items.unshift({ id: 'g_' + Date.now() + '_' + Math.floor(Math.random() * 1000), img: canvas.toDataURL('image/jpeg', 0.8) });
                    if (++done === files.length) {
                        saveData();
                        ev.target.value = '';
                        igRenderGalleryPage();
                        showToast(`已上传 ${files.length} 张图片`);
                    }
                };
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
    });
}

// 角色的 Ins 互动数据：db.igCharProfiles 手动设置优先，否则由 id 稳定生成
function igCharStats(char) {
    const ov = (db.igCharProfiles && db.igCharProfiles[char.id]) || {};
    const h = igCharHash(char.id || char.name || 'x');
    return {
        posts: igCharPostCount(char.id),
        followers: typeof ov.followers === 'number' ? ov.followers : (h >>> 3) % 1900000 + 10000,
        following: typeof ov.following === 'number' ? ov.following : (h >>> 7) % 900 + 50
    };
}

function igCharIgProfile(char) {
    const ov = (db.igCharProfiles && db.igCharProfiles[char.id]) || {};
    return {
        name: ov.name || char.name || '角色',
        handle: ov.handle || char.name || 'user',
        bio: (ov.bio !== undefined && ov.bio !== '') ? ov.bio : ((char.persona || '').slice(0, 40) || 'Instagram 用户')
    };
}

// 对外展示名：AI/手动生成的 Ins 昵称优先，其次微信备注/真名/角色名
function igCharDisplayName(char) {
    const ov = (db.igCharProfiles && db.igCharProfiles[char.id]) || {};
    return ov.name || char.remarkName || char.realName || char.name || '角色';
}

function igIsCharFollowed(charId) {
    if (!db.igFollowState) db.igFollowState = {};
    if (db.igFollowState[charId] === undefined) db.igFollowState[charId] = true;
    return db.igFollowState[charId];
}

function igToggleCharFollow(charId) {
    if (!db.igFollowState) db.igFollowState = {};
    db.igFollowState[charId] = !igIsCharFollowed(charId);
    if (typeof saveData === 'function') saveData();
    if (db.igFollowState[charId] && Math.random() < 0.7) {
        const c = (db.characters || []).find(x => x.id === charId);
        setTimeout(() => igAddNotification(charId, 'follow', ''), 1500 + Math.random() * 3000);
    }
}

// "关注的人"列表
function renderFollowingList() {
    const list = document.getElementById('ig-following-list');
    if (!list) return;
    const chars = db.characters || [];
    if (chars.length === 0) {
        list.innerHTML = '<div style="text-align:center;color:#8e8e8e;font-size:calc(13px * var(--app-font-scale, 1));padding:60px 20px;">还没有创建角色</div>';
        return;
    }
    list.innerHTML = chars.map(c => {
        const igp = igCharIgProfile(c);
        const displayName = igCharDisplayName(c);
        return `
        <div class="ig-follow-row" data-char-id="${c.id}">
            <img src="${c.avatar || ''}" class="ig-follow-avatar" alt="${igEscapeHtml(displayName)}">
            <div class="ig-follow-info">
                <div class="ig-follow-name">${igEscapeHtml(displayName)}</div>
                <div class="ig-follow-sub">${igp.bio}</div>
            </div>
            <button class="ig-follow-btn ${igIsCharFollowed(c.id) ? 'followed' : ''}">${igIsCharFollowed(c.id) ? '已关注' : '关注'}</button>
        </div>`;
    }).join('');
    list.querySelectorAll('.ig-follow-row').forEach(row => {
        const cid = row.dataset.charId;
        row.querySelector('.ig-follow-avatar')?.addEventListener('click', () => openIgCharProfile(cid));
        row.querySelector('.ig-follow-info')?.addEventListener('click', () => openIgCharProfile(cid));
        row.querySelector('.ig-follow-btn')?.addEventListener('click', (ev) => {
            ev.stopPropagation();
            igToggleCharFollow(cid);
            renderFollowingList();
        });
    });
}

// 角色 Ins 主页（参考 Instagram 他人主页模板）
function openIgCharProfile(charId) {
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c) return;
    const stats = igCharStats(c);
    const followed = igIsCharFollowed(c.id);
    const igp = igCharIgProfile(c);
    document.getElementById('ig-char-name-title').textContent = igp.handle;
    document.getElementById('ig-char-profile-body').innerHTML = `
        <div class="ig-char-top">
            <img src="${c.avatar || ''}" class="ig-char-avatar" alt="${igp.name}">
            <div class="ig-char-stats">
                <div class="ig-char-stat name">${igp.name}</div>
                <div class="ig-char-stats-row">
                    <div class="ig-char-stat"><b>${stats.posts}</b><span>帖子</span></div>
                    <div class="ig-char-stat"><b>${igFmtNum(stats.followers)}</b><span>粉丝</span></div>
                    <div class="ig-char-stat"><b>${stats.following}</b><span>关注</span></div>
                </div>
            </div>
        </div>
        <div class="ig-char-bio">${igp.bio}</div>
        <div class="ig-char-btns">
            <button class="ig-char-follow-btn ${followed ? 'followed' : ''}" id="ig-char-follow-btn">${followed ? '已关注' : '关注'}</button>
            <button class="ig-char-msg-btn" id="ig-char-msg-btn">发消息</button>
            <button class="ig-char-more-btn" title="推荐用户">
                <svg viewBox="0 0 24 24" style="width:20px;height:20px;" fill="none" stroke="#1a1a1a" stroke-width="1.8"><circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5"/><path d="M18 8v6M15 11h6"/></svg>
            </button>
        </div>
        <div class="ig-char-tabs">
            <div class="ig-char-tab active"><svg viewBox="0 0 24 24" style="width:22px;height:22px;" fill="none" stroke="#1a1a1a" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg></div>
            <div class="ig-char-tab"><svg viewBox="0 0 24 24" style="width:22px;height:22px;" fill="none" stroke="#1a1a1a" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M10 9l5 3-5 3z"/></svg></div>
            <div class="ig-char-tab"><svg viewBox="0 0 24 24" style="width:22px;height:22px;" fill="none" stroke="#1a1a1a" stroke-width="1.8"><path d="M4 9v10h16V9M2 9h20l-2-5H4z"/><path d="M9 13h6"/></svg></div>
            <div class="ig-char-tab"><svg viewBox="0 0 24 24" style="width:22px;height:22px;" fill="none" stroke="#1a1a1a" stroke-width="1.8"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.5 3.5-5.5 7-5.5s6.2 2 7 5.5"/></svg></div>
        </div>
        <div class="ig-char-grid"><div style="grid-column:1/-1;text-align:center;color:#8e8e8e;font-size:calc(13px * var(--app-font-scale, 1));padding:50px 20px;">暂无帖子</div></div>`;
    document.getElementById('ig-char-follow-btn')?.addEventListener('click', () => {
        igToggleCharFollow(c.id);
        openIgCharProfile(c.id);
    });
    document.getElementById('ig-char-msg-btn')?.addEventListener('click', () => showToast('发消息功能即将上线'));
    document.querySelector('#ig-char-profile-body .ig-char-more-btn')?.addEventListener('click', () => openIgCharSettings(c));
    document.getElementById('ig-char-profile-more')?.addEventListener('click', (e) => {
        e.stopPropagation();
        createContextMenu([
            { label: '加载主页', action: () => igLoadCharProfile(c) },
            { label: '编辑', action: () => openIgCharSettings(c) }
        ], 0, 0, e.currentTarget);
    });
    switchScreen('ig-char-profile-screen');
}

// 三点菜单 → 用 AI 依据角色人设 + 世界书生成 Ins 主页
const igCharProfileLoading = {};
function igClampCount(v) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(0, Math.min(9999999999, n)) : 0;
}

async function igLoadCharProfile(c) {
    if (!c || igCharProfileLoading[c.id]) return;
    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    if (!apiConfig?.url || !apiConfig?.model) {
        showToast('请先在设置中配置 API');
        return;
    }

    igCharProfileLoading[c.id] = true;
    showToast('正在生成 Ins 主页...');
    const wbs = (c.worldBookIds || []).map(id => db.worldBooks?.find(wb => wb.id === id)).filter(wb => wb && wb.disable !== true && wb.enabled !== false).map(wb => wb.content).join('\n');
    const prompt = `请根据角色人设和相关设定，生成一份符合角色的 Instagram 主页资料。

【角色人设】
${(c.persona || '暂无人设').slice(0, 1200)}

【相关设定/世界书】
${(wbs || '暂无').slice(0, 1200)}

【要求】
1. name：Instagram 昵称，符合角色气质，12字以内
2. bio：个性签名，符合角色语气，40字以内
3. followers：粉丝数（纯数字）
4. following：关注数（纯数字）
只输出 JSON：{"name":"...","bio":"...","followers":123,"following":45}，不要解释。`;

    try {
        const messages = [
            { role: 'system', content: '你只输出 JSON，不输出任何其他内容。' },
            { role: 'user', content: prompt }
        ];
        const req = buildChatApiRequest(apiConfig, messages, { temperature: 1.0 });
        let content = await fetchAiResponse(apiConfig, req.requestBody, req.headers, req.endpoint);
        content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
        const m = content.match(/\{[\s\S]*\}/);
        const obj = JSON.parse(m ? m[0] : content);
        const name = String(obj.name || '').trim();
        const bio = String(obj.bio || '').trim();
        if (!name) throw new Error('empty profile name');

        const prev = (db.igCharProfiles && db.igCharProfiles[c.id]) || {};
        if (!db.igCharProfiles) db.igCharProfiles = {};
        db.igCharProfiles[c.id] = {
            ...prev,
            name,
            bio,
            followers: igClampCount(obj.followers),
            following: igClampCount(obj.following)
        };
        if (typeof saveData === 'function') saveData();
        renderFollowingList();
        if (document.querySelector('.screen.active')?.id === 'ig-char-profile-screen') {
            openIgCharProfile(c.id);
        }
        showToast('Ins 主页已生成');
    } catch (err) {
        showToast('生成失败，请检查 API');
    } finally {
        delete igCharProfileLoading[c.id];
    }
}

// 角色右上角 ••• → 编辑 Ins 主页弹窗（昵称 / 签名 / 粉丝数 / 关注数）
function openIgCharSettings(c) {
    const stats = igCharStats(c);
    const igp = igCharIgProfile(c);
    const ov = (db.igCharProfiles && db.igCharProfiles[c.id]) || {};
    const overlay = document.createElement('div');
    overlay.id = 'ig-char-settings-modal';
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
        <div class="modal-window">
            <h3>编辑 Ins 主页</h3>
            <div class="form-group">
                <label>Ins 昵称</label>
                <input id="ig-char-set-name" type="text" maxlength="30" value="${igEscapeHtml(igp.name)}" placeholder="输入 Ins 昵称">
            </div>
            <div class="form-group">
                <label>个性签名</label>
                <textarea id="ig-char-set-bio" maxlength="80" placeholder="输入个性签名">${igEscapeHtml((ov.bio !== undefined && ov.bio !== '') ? ov.bio : ((c.persona || '').slice(0, 40)))}</textarea>
            </div>
            <div style="display:flex;gap:10px;">
                <div class="form-group" style="flex:1;">
                    <label>粉丝数</label>
                    <input id="ig-char-set-followers" type="number" min="0" value="${stats.followers}">
                </div>
                <div class="form-group" style="flex:1;">
                    <label>关注数</label>
                    <input id="ig-char-set-following" type="number" min="0" value="${stats.following}">
                </div>
            </div>
            <div style="display:flex;gap:10px;">
                <button id="ig-char-set-cancel" class="btn btn-neutral" type="button">取消</button>
                <button id="ig-char-set-save" class="btn" type="button">保存</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('visible'));
    const close = () => {
        overlay.classList.remove('visible');
        setTimeout(() => overlay.remove(), 200);
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('#ig-char-set-cancel').addEventListener('click', close);
    overlay.querySelector('#ig-char-set-save').addEventListener('click', () => {
        const name = overlay.querySelector('#ig-char-set-name').value.trim();
        const bio = overlay.querySelector('#ig-char-set-bio').value.trim();
        const followers = parseInt(overlay.querySelector('#ig-char-set-followers').value, 10);
        const following = parseInt(overlay.querySelector('#ig-char-set-following').value, 10);
        if (!db.igCharProfiles) db.igCharProfiles = {};
        db.igCharProfiles[c.id] = {
            ...(db.igCharProfiles[c.id] || {}),
            name: name || undefined,
            bio: bio,
            followers: isNaN(followers) ? undefined : igClampCount(followers),
            following: isNaN(following) ? undefined : igClampCount(following)
        };
        if (typeof saveData === 'function') saveData();
        close();
        openIgCharProfile(c.id);
        showToast('已保存');
    });
}

function renderInstagramPosts() {
    const feed = document.getElementById('ig-posts-feed');
    if (!feed) return;
    const info = igGetMyInfo();
    const myName = info.handle;
    const myAvatar = info.avatar;
    const myPosts = igEnsureCounts();
    // 合并角色帖子：db.igCharPosts 展平，按时间倒序混入 feed
    const charPostList = [];
    Object.keys(db.igCharPosts || {}).forEach(cid => {
        const c = (db.characters || []).find(x => x.id === cid);
        if (!c) return;
        (db.igCharPosts[cid] || []).forEach(p => {
            charPostList.push({ ...p, _author: { name: igCharDisplayName(c), avatar: c.avatar || IG_DEFAULT_AVATAR }, _charId: cid, isChar: true });
        });
    });
    const allPosts = [
        ...myPosts.map(p => ({ ...p, _author: { name: myName, avatar: myAvatar }, isChar: false })),
        ...charPostList
    ].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    if (allPosts.length === 0) {
        // 正在「发布中...」时不显示空态，等帖子出来直接进信息流
        feed.innerHTML = document.querySelector('#ig-uploading-row .ig-uploading') ? '' : '<div style="text-align:center;color:#999;font-size:calc(13px * var(--app-font-scale, 1));padding:40px 20px;">还没有帖子</div>';
        return;
    }
    feed.innerHTML = allPosts.map(post => `
        <div class="ig-post" data-post-id="${post.id}" ${post.isChar ? `data-char-id="${post._charId}"` : ''}>
            <div class="ig-post-header" ${post.isChar ? 'style="cursor:pointer;"' : ''}>
                <img src="${post._author.avatar || IG_DEFAULT_AVATAR}" class="ig-post-avatar" alt="${igEscapeHtml(post._author.name)}">
                <span class="ig-post-name">${igEscapeHtml(post._author.name)}</span>
                <button class="ig-post-dots" title="更多">•••</button>
            </div>
            <div class="ig-post-media">
            <img src="${post.img}" class="ig-post-img" alt="帖子图片">
        </div>
            <div class="ig-post-actions">
                <div class="ig-post-actions-left">
                    <button class="ig-post-icon ig-post-like">${IG_ICONS.heart}</button>
                    <span class="ig-post-count">${post.counts ? igFmtNum(post.counts.likes) : ''}</span>
                    <button class="ig-post-icon ig-post-comment">${IG_ICONS.comment}</button>
                    <span class="ig-post-count">${post.counts ? igFmtNum(post.counts.comments) : ''}</span>
                    <button class="ig-post-icon ig-post-repost">${IG_ICONS.repost}</button>
                    <span class="ig-post-count">${post.counts ? igFmtNum(post.counts.reposts) : ''}</span>
                    <button class="ig-post-icon ig-post-send">${IG_ICONS.send}</button>
                    <span class="ig-post-count">${post.counts ? igFmtNum(post.counts.recommends) : ''}</span>
                </div>
                <button class="ig-post-icon ig-post-save">${IG_ICONS.bookmark}</button>
            </div>
            ${post.desc ? `<div class="ig-post-desc"><span class="ig-post-desc-name">${igEscapeHtml(post._author.name)}</span>${igEscapeHtml(post.desc)}</div>` : ''}
            <div class="ig-post-time">${igFormatTime(post.timestamp || Date.now())}</div>
        </div>`).join('');
    // 交互：点赞 / 收藏
    feed.querySelectorAll('.ig-post').forEach(card => {
        const id = card.dataset.postId;
        const isChar = !!card.dataset.charId;
        const likeBtn = card.querySelector('.ig-post-like');
        const saveBtn = card.querySelector('.ig-post-save');
        const countEl = likeBtn.nextElementSibling;
        if (igLikedPosts.has(id)) {
            likeBtn.classList.add('liked');
            likeBtn.querySelector('.heart-container')?.classList.add('liked');
        }
        if (igSavedPosts.has(id)) { saveBtn.classList.add('saved'); }
        likeBtn.addEventListener('click', () => {
            const hc = likeBtn.querySelector('.heart-container');
            if (igLikedPosts.has(id)) {
                igLikedPosts.delete(id);
                likeBtn.classList.remove('liked');
                hc?.classList.remove('liked');
                if (post.counts) post.counts.likes = Math.max(0, (post.counts.likes || 0) - 1);
            } else {
                igLikedPosts.add(id);
                likeBtn.classList.add('liked');
                hc?.classList.add('liked');
                if (post.counts) post.counts.likes = (post.counts.likes || 0) + 1;
            }
            if (countEl && post.counts) countEl.textContent = igFmtNum(post.counts.likes);
        });
        saveBtn.addEventListener('click', () => {
            const svg = saveBtn.querySelector('svg');
            if (igSavedPosts.has(id)) { igSavedPosts.delete(id); svg.setAttribute('fill', 'none'); saveBtn.classList.remove('saved'); }
            else { igSavedPosts.add(id); svg.setAttribute('fill', '#1a1a1a'); saveBtn.classList.add('saved'); }
        });
        card.querySelector('.ig-post-comment').addEventListener('click', () => igOpenComments(id));
        card.querySelector('.ig-post-repost').addEventListener('click', () => showToast('转发功能即将上线'));
        card.querySelector('.ig-post-send').addEventListener('click', () => showToast('分享给好友功能即将上线'));
        // 角色帖子：点头像/名字进角色主页
        if (isChar) {
            card.querySelector('.ig-post-header').addEventListener('click', () => openIgCharProfile(card.dataset.charId));
        }
        card.querySelector('.ig-post-dots').addEventListener('click', () => {
            if (!confirm('删除这条帖子？')) return;
            if (isChar) {
                const cid = card.dataset.charId;
                if (db.igCharPosts && Array.isArray(db.igCharPosts[cid])) {
                    db.igCharPosts[cid] = db.igCharPosts[cid].filter(p => p.id !== id);
                    saveData();
                }
            } else {
                igSavePosts(igGetPosts().filter(p => p.id !== id));
            }
            renderInstagramPosts();
            showToast('已删除');
        });
    });
}

// ===== Ins 评论系统：数据结构 + 半屏评论弹窗 =====
// 评论存在帖子对象上：post.comments = [{id, who:'user'|'char'|'stranger', charId, name, avatar, text, timestamp, likes, liked, replies:[{...同结构无replies}]}]
const IG_DEFAULT_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#e2e5e9"/><circle cx="32" cy="25" r="11" fill="#fff"/><path d="M10 58c3-12 12-17 22-17s19 5 22 17z" fill="#fff"/></svg>');
const IG_COMMENT_HEART_SVG = '<svg viewBox="0 0 24 24" style="width:14px;height:14px;display:block;" fill="none" stroke="#1a1a1a" stroke-width="1.8"><path d="M12 21c-5.2-3.6-9-6.9-9-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 4.1-3.8 7.4-9 11z"/></svg>';
function igEscapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function igOpenComments(postId) {
    // 避免重复打开
    document.querySelector('.ig-cmt-overlay')?.remove();
    // 用户帖子和角色帖子统一查找
    let found = null;
    const myPostsArr = igGetPosts();
    let post = myPostsArr.find(p => p.id === postId);
    if (post) {
        found = { post, save: () => igSavePosts(myPostsArr) };
    } else {
        for (const cid of Object.keys(db.igCharPosts || {})) {
            const arr = db.igCharPosts[cid];
            const cp = arr.find(p => p.id === postId);
            if (cp) { found = { post: cp, save: () => saveData() }; break; }
        }
    }
    if (!found) return;
    post = found.post;
    if (!Array.isArray(post.comments)) post.comments = [];

    const my = igGetMyInfo();
    const overlay = document.createElement('div');
    overlay.className = 'ig-cmt-overlay';
    overlay.style.cssText = 'position:absolute;inset:0;background:rgba(0,0,0,0.35);z-index:120;display:flex;align-items:flex-end;';
    overlay.innerHTML = `
        <div class="ig-cmt-sheet" style="width:100%;height:62vh;background:#fff;border-radius:18px 18px 0 0;display:flex;flex-direction:column;overflow:hidden;transform:translateY(100%);transition:transform .3s cubic-bezier(.32,.72,.32,1);box-sizing:border-box;">
            <div style="flex:none;padding:8px 14px 10px;position:relative;">
                <div style="width:36px;height:4px;border-radius:2px;background:#e4e4e8;margin:0 auto;"></div>
                <div style="text-align:center;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;color:#1a1a1a;margin-top:8px;">评论</div>
                <button class="ig-cmt-close" style="position:absolute;right:14px;top:24px;background:none;border:none;font-size:calc(15px * var(--app-font-scale, 1));color:#8e8e8e;cursor:pointer;">✕</button>
            </div>
            <div class="ig-cmt-list" style="flex:1;overflow-y:auto;padding:2px 16px 10px;-webkit-overflow-scrolling:touch;"></div>
            <div class="ig-cmt-inputbar" style="flex:none;display:flex;align-items:center;gap:10px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));border-top:1px solid #f0f0f0;background:#fff;">
                <img class="ig-cmt-my-avatar" src="${my.avatar || IG_DEFAULT_AVATAR}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;flex:none;">
                <input class="ig-cmt-input" type="text" placeholder="添加评论…" style="flex:1;min-width:0;padding:10px 14px;border:none;background:#f2f3f5;border-radius:20px;font-size:calc(14px * var(--app-font-scale, 1));outline:none;color:#1a1a1a;">
                <button class="ig-cmt-send" style="flex:none;border:none;background:none;color:#e1306c;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;cursor:pointer;display:none;">发布</button>
            </div>
        </div>`;
    document.getElementById('instagram-screen').appendChild(overlay);

    const sheet = overlay.querySelector('.ig-cmt-sheet');
    const listEl = overlay.querySelector('.ig-cmt-list');
    const inputEl = overlay.querySelector('.ig-cmt-input');
    const sendBtn = overlay.querySelector('.ig-cmt-send');
    let replyTarget = null; // 当前回复的评论对象
    let kbOffset = 0;

    const applyTransform = () => { sheet.style.transform = `translateY(${kbOffset > 5 ? -kbOffset : 0}px)`; };
    requestAnimationFrame(() => applyTransform());

    // 键盘适配：键盘弹出时弹窗整体上移，避免输入框被遮挡
    const vv = window.visualViewport;
    const onVvResize = () => { if (!vv) return; kbOffset = window.innerHeight - vv.height; applyTransform(); listEl.scrollTop = listEl.scrollHeight; };
    vv?.addEventListener('resize', onVvResize);

    const save = found.save;

    const heartHtml = (c) => `<span class="ig-cmt-like" data-cid="${c.id}" data-rid="${c.rid || ''}" style="flex:none;display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px 2px;cursor:pointer;min-width:18px;">
            <span style="display:block;transform:scale(${c.liked ? '1.15' : '1'});">${IG_COMMENT_HEART_SVG.replace('fill="none" stroke="#1a1a1a"', `fill="${c.liked ? '#ff3040' : 'none'}" stroke="${c.liked ? '#ff3040' : '#1a1a1a'}"`)}</span>
            ${c.likes > 0 ? `<span style="font-size:calc(11px * var(--app-font-scale, 1));color:#8e8e8e;">${igFmtNum(c.likes)}</span>` : ''}
        </span>`;

    const rowHtml = (c, isReply) => `
        <div data-ig-row data-who="${c.who || 'user'}" data-del-cid="${c.id}" data-del-rid="${c.rid || ''}" style="display:flex;gap:10px;padding:10px 0;${isReply ? 'margin-left:42px;padding:6px 0;' : ''}">
            <img src="${c.avatar || IG_DEFAULT_AVATAR}" style="width:${isReply ? 24 : 34}px;height:${isReply ? 24 : 34}px;border-radius:50%;object-fit:cover;flex:none;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:calc(13px * var(--app-font-scale, 1));font-weight:600;color:#1a1a1a;">${igEscapeHtml(c.name)}</div>
                <div style="font-size:calc(14px * var(--app-font-scale, 1));color:#1a1a1a;line-height:1.45;word-break:break-word;">${isReply && c.pname ? `<span style="color:#385185;font-weight:500;">@${igEscapeHtml(c.pname)}</span> ` : ''}${igEscapeHtml(c.text)}</div>
                <div style="display:flex;align-items:center;gap:14px;margin-top:3px;font-size:calc(12px * var(--app-font-scale, 1));color:#a0a0a8;">
                    <span>${igFormatTime(c.timestamp)}</span>
                    ${!isReply ? '<span class="ig-cmt-reply" data-cid="' + c.id + '" style="cursor:pointer;font-weight:500;">回复</span>' : ''}
                </div>
            </div>
            ${heartHtml(c)}
        </div>`;

    const renderList = () => {
        if (!post.comments.length) {
            listEl.innerHTML = '<div style="text-align:center;color:#b0b0b8;font-size:calc(13px * var(--app-font-scale, 1));padding:56px 20px;">暂无评论，快来抢沙发～</div>';
            return;
        }
        listEl.innerHTML = post.comments.map(c =>
            rowHtml(c, false) + (c.replies || []).map(r => rowHtml({ ...r, rid: c.id, pname: c.name }, true)).join('')
        ).join('');
        listEl.querySelectorAll('.ig-cmt-like').forEach(el => {
            el.addEventListener('click', () => {
                const cid = el.dataset.cid, rid = el.dataset.rid;
                const parent = post.comments.find(x => x.id === cid);
                const item = rid ? (parent?.replies || []).find(x => x.id === rid) : parent;
                if (!item) return;
                item.liked = !item.liked;
                item.likes = Math.max(0, (item.likes || 0) + (item.liked ? 1 : -1));
                save(); renderList();
            });
        });
        listEl.querySelectorAll('.ig-cmt-reply').forEach(el => {
            el.addEventListener('click', () => {
                const parent = post.comments.find(x => x.id === el.dataset.cid);
                if (!parent) return;
                replyTarget = parent;
                inputEl.placeholder = `回复 @${parent.name}：`;
                inputEl.focus();
            });
        });
        // 长按删除角色/路人评论（含其楼中楼）
        listEl.querySelectorAll('[data-ig-row]').forEach(el => {
            const who = el.dataset.who;
            if (who !== 'char' && who !== 'stranger') return;
            let pressTimer = null;
            const start = () => {
                pressTimer = setTimeout(() => {
                    pressTimer = null;
                    if (confirm('删除这条评论？')) {
                        const cid = el.dataset.delCid, rid = el.dataset.delRid;
                        if (rid) {
                            const parent = post.comments.find(x => x.id === rid);
                            if (parent) parent.replies = (parent.replies || []).filter(x => x.id !== cid);
                        } else {
                            post.comments = post.comments.filter(x => x.id !== cid);
                        }
                        save();
                        renderList();
                        showToast('已删除');
                    }
                }, 600);
            };
            const cancel = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
            el.addEventListener('touchstart', start, { passive: true });
            el.addEventListener('touchend', cancel);
            el.addEventListener('touchmove', cancel);
            el.addEventListener('mousedown', start);
            el.addEventListener('mouseup', cancel);
            el.addEventListener('mouseleave', cancel);
            el.addEventListener('contextmenu', (e) => e.preventDefault());
        });
    };
    renderList();

    // 输入框有内容时显示"发布"
    inputEl.addEventListener('input', () => { sendBtn.style.display = inputEl.value.trim() ? 'block' : 'none'; });
    inputEl.addEventListener('focus', () => { setTimeout(() => { onVvResize(); }, 150); });

    const doSend = () => {
        const text = inputEl.value.trim();
        if (!text) return;
        const base = { who: 'user', name: my.handle || my.name || '我', avatar: my.avatar || '', text, timestamp: Date.now(), likes: 0, liked: false };
        let target;
        if (replyTarget && post.comments.includes(replyTarget)) {
            if (!Array.isArray(replyTarget.replies)) replyTarget.replies = [];
            replyTarget.replies.push({ id: 'c_' + Date.now(), ...base });
            target = replyTarget;
        } else {
            target = { id: 'c_' + Date.now(), ...base, replies: [] };
            post.comments.push(target);
        }
        replyTarget = null;
        inputEl.placeholder = '添加评论…';
        inputEl.value = '';
        sendBtn.style.display = 'none';
        save();
        renderList();
        listEl.scrollTop = listEl.scrollHeight;
        // 触发回复：角色帖新评论 → 楼主回复+50%路人（任务3）；回复已有评论/继续对话 → 连续回复链（任务4）
        if (post.charId !== undefined && t.who === 'user' && !(t.replies || []).length) {
            setTimeout(() => igTriggerCharPostReply(post, t, listEl), 800);
        } else {
            setTimeout(() => igChainReply(post, t, listEl), 800);
        }
    };
    sendBtn.addEventListener('click', doSend);
    inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSend(); });

    const close = () => {
        vv?.removeEventListener('resize', onVvResize);
        window.__igSheet = null;
        sheet.style.transform = 'translateY(100%)';
        setTimeout(() => overlay.remove(), 300);
    };
    overlay.querySelector('.ig-cmt-close').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    // 弹窗注册表：定时器插入角色评论时若该帖弹窗正开着，就刷新列表
    window.__igSheet = { postId: post.id, rerender: renderList };

    // 路人评论：打开时若开启且未生成过 → 立即生成，排在最上面
    igMaybeGenerateStrangers(post, listEl, renderList, save);
    // 角色评论：补偿到期的 pending → 调度未来的 → 首次生成 pending 队列
    igResumePostPendingChars(post, renderList, save);
    igMaybeGenerateCharComments(post, listEl, renderList, save);
}

// 路人评论生成：发帖后后台自动生成（无 listEl 也能跑），按账号热度分层点赞 + 路人互评楼中楼
// 角色帖子不走路人开关：其评论区由发帖引擎自动生成（任务2），这里只负责触发补生成
async function igMaybeGenerateStrangers(post, listEl, rerender, save) {
    if (post.charId !== undefined) { igBackfillCharPostComments(post, listEl); return; }
    const s = igGetCommentSettings();
    if (!s.strangerEnabled) return;
    if (!Array.isArray(post.comments)) post.comments = [];
    if (post.strangersDone || post.comments.some(c => c.who === 'stranger')) return;
    if (post._strangerBusy) return;
    post._strangerBusy = true;
    const finish = () => { post._strangerBusy = false; };
    const count = s.strangerMin + Math.floor(Math.random() * (s.strangerMax - s.strangerMin + 1));
    if (count <= 0) { post.strangersDone = true; if (save) save(); return; }

    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) { finish(); return; } // 未配置 API 时静默跳过，等配置后再生成

    // 按账号热度决定评论点赞数区间（与角色帖同档）
    const tier = (db.igProfile && db.igProfile.popularity) || 'unknown';
    const heatDesc = tier === 'top' ? '顶流（几十万到几百万粉丝，评论区非常热闹）' : tier === 'rising' ? '小红（一万到十万粉丝，评论区较活跃）' : '默默无闻（几百粉丝以内，评论区冷清）';
    const likeRange = tier === 'top' ? '200~50000' : tier === 'rising' ? '30~3000' : '0~30';
    const likeFallback = igReplyLikeBase(post); // [min,max] 兜底

    // 生成中状态（插在列表最上面；后台模式无列表则跳过）
    let loadingEl = null;
    if (listEl) {
        loadingEl = document.createElement('div');
        loadingEl.style.cssText = 'text-align:center;color:#b0b0b8;font-size:calc(12.5px * var(--app-font-scale, 1));padding:14px 0;';
        loadingEl.textContent = '路人评论生成中…';
        listEl.prepend(loadingEl);
    }

    const me = igGetMyInfo();
    const prompt = `请为一个 Instagram 帖子的评论区生成路人评论。
【楼主】${me.name || '用户'}（${heatDesc}）
【帖子文案】${post.desc ? post.desc : '（图片帖子，无文案）'}
${s.strangerPrompt ? `【路人设定】${s.strangerPrompt}` : '【路人设定】普通的 Instagram 用户，昵称随机自然，评论简短口语化。'}
【要求】
1. 生成 ${count} 条路人评论，模拟真实 Instagram 评论区氛围
2. 路人是平台陌生大众，不认识楼主；语气自然多样（夸赞/玩梗/提问/闲聊/纯表情），与帖子内容相关
3. 允许路人之间互动：部分评论可回复其他路人，在 replyTo 填对方 idx（从 0 开始的序号）；大部分 replyTo 为 -1
4. likes 为该条评论的点赞数（${likeRange} 之间的数字），越热闹评论点赞越高
5. 只输出 JSON 数组：[{"idx":0,"name":"昵称","text":"评论","likes":123,"replyTo":-1}]，不要任何其他解释文字`;

    let requestBody, endpoint, headers;
    if (provider === 'gemini') {
        endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { 'Content-Type': 'application/json' };
        requestBody = { contents: [{ role: 'user', parts: [{ text: '你是一个只输出 JSON 数据的 API 接口。' + prompt }] }], generationConfig: { temperature: 1.0 } };
    } else {
        endpoint = `${url}/v1/chat/completions`;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
        requestBody = {
            model: model,
            messages: [
                { role: 'system', content: '你是一个只输出 JSON 数据的 API 接口。' },
                { role: 'user', content: prompt }
            ],
            temperature: 1.0
        };
    }

    try {
        let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
        content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
        const m = content.match(/\[[\s\S]*\]/);
        const arr = JSON.parse(m ? m[0] : content);
        if (!Array.isArray(arr)) throw new Error('empty');
        const now = Date.now();
        const randLike = () => likeFallback[0] + Math.floor(Math.random() * (likeFallback[1] - likeFallback[0] + 1));
        const mk = (name, text, likes, ts) => ({
            id: 'c_' + now + '_s' + Math.floor(Math.random() * 100000),
            who: 'stranger', name: String(name || '用户').slice(0, 20), avatar: '',
            text: String(text || '').slice(0, 120),
            timestamp: ts,
            likes: Math.max(0, Math.floor(Number(likes)) || randLike()), liked: false, replies: []
        });
        const built = [];
        arr.filter(x => x && (x.text || x.content)).slice(0, count).forEach(x => {
            const ts = (post.timestamp || now) + (5 * 60000) + Math.floor(Math.random() * 23 * 3600000);
            const item = mk(x.name, x.text || x.content, x.likes, ts);
            const rt = parseInt(x.replyTo, 10);
            if (!isNaN(rt) && rt >= 0 && rt < built.length) {
                item.timestamp = built[rt].timestamp + 60000 + Math.floor(Math.random() * 2 * 3600000);
                built[rt].replies = built[rt].replies || [];
                built[rt].replies.push(item);
            } else {
                built.push(item);
            }
        });
        if (!built.length) throw new Error('empty');
        post.comments = built.concat(post.comments);
        post.strangersDone = true;
        delete post._strangerBusy;
        if (save) save(); else if (typeof igSavePosts === 'function') igSavePosts(igGetPosts());
        loadingEl?.remove();
        rerender?.();
    } catch (err) {
        finish();
        loadingEl?.remove();
        if (listEl) showToast('路人评论生成失败');
    }
}

// ===== 任务5：点赞数分层细化 + IG格式 =====
// 按帖子楼主的热度决定评论/回复的点赞数区间（角色帖看角色热度，用户帖看自己热度）
function igReplyLikeBase(post) {
    let tier = 'unknown';
    if (post.charId !== undefined) {
        tier = (db.igCharProfiles && db.igCharProfiles[post.charId] && db.igCharProfiles[post.charId].heatLevel) || 'unknown';
    } else {
        tier = (db.igProfile && db.igProfile.popularity) || 'unknown';
    }
    if (tier === 'top') return [80, 6000];
    if (tier === 'rising') return [20, 800];
    return [0, 12];
}
function igRandReplyLike(post, scale = 1) {
    const [a, b] = igReplyLikeBase(post);
    return Math.floor(igRandInt(a, b) * scale);
}

// ===== 任务2：角色发帖自动生成评论区（5~10条路人 + 路人互评楼中楼 + 点赞按热度分层） =====
// 角色帖子的路人评论统一由本函数负责（发帖时生成、打开评论区时补生成），不受全局"路人评论"开关限制
async function igGenerateCharPostComments(charId, post, listEl) {
    const c = (db.characters || []).find(x => x.id === charId);
    if (!c || !post) return;
    if (!Array.isArray(post.comments)) post.comments = [];
    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) return; // 未配置 API 静默跳过，打开评论区时会重试

    const heat = (db.igCharProfiles && db.igCharProfiles[charId] && db.igCharProfiles[charId].heatLevel) || 'unknown';
    const heatDesc = heat === 'top' ? '顶流（几十万到几百万粉丝，评论区非常热闹）' : heat === 'rising' ? '小红（一万到十万粉丝，评论区较活跃）' : '默默无闻（几百粉丝以内，评论区冷清）';
    const likeRange = heat === 'top' ? '200~50000' : heat === 'rising' ? '30~3000' : '0~30';
    const s = igGetCharPostSetting(charId);
    const fanPrompt = s.fanPrompt || '普通社交平台用户：路人随意自然，有夸赞、玩梗、提问、闲聊，小部分互相回复';
    const count = 5 + Math.floor(Math.random() * 6); // 5~10

    const loadingEl = (() => {
        if (!listEl) return null;
        const el = document.createElement('div');
        el.style.cssText = 'text-align:center;color:#b0b0b8;font-size:calc(12.5px * var(--app-font-scale, 1));padding:14px 0;';
        el.textContent = '评论区生成中…';
        listEl.prepend(el);
        return el;
    })();

    const prompt = `请为一个 Instagram 帖子的评论区生成路人评论。
【楼主】${igCharDisplayName(c)}（${heatDesc}）
人设：${(c.persona || '').slice(0, 200)}
【帖子文案】${post.desc || '（图片帖子，无文案）'}
【评论区路人设定】${fanPrompt}
【要求】
1. 生成 ${count} 条路人评论，模拟真实 Instagram 评论区氛围
2. 路人是平台陌生大众，不是楼主好友；语气自然多样（夸赞/玩梗/提问/闲聊/纯表情），与帖子内容相关
3. 允许路人之间互动：部分评论可回复其他路人，在 replyTo 填对方评论的 idx（从0开始的序号）；大部分评论 replyTo 为 -1
4. likes 为该条评论的点赞数（${likeRange} 之间的数字）
5. 只输出 JSON 数组：[{"idx":0,"name":"昵称","text":"评论","likes":123,"replyTo":-1}]，不要任何解释`;

    let requestBody, endpoint, headers;
    if (provider === 'gemini') {
        endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { 'Content-Type': 'application/json' };
        requestBody = { contents: [{ role: 'user', parts: [{ text: '你是一个只输出 JSON 数据的 API 接口。' + prompt }] }], generationConfig: { temperature: 1.0 } };
    } else {
        endpoint = `${url}/v1/chat/completions`;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
        requestBody = { model, messages: [{ role: 'system', content: '你是一个只输出 JSON 数据的 API 接口。' }, { role: 'user', content: prompt }], temperature: 1.0 };
    }

    try {
        let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
        content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
        const m = content.match(/\[[\s\S]*\]/);
        const arr = JSON.parse(m ? m[0] : content);
        if (!Array.isArray(arr)) throw new Error('empty');

        const mkComment = (name, text, likes, ts) => ({
            id: 'c_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
            who: 'stranger', name: String(name || '用户').slice(0, 20), avatar: '',
            text: String(text || '').slice(0, 120), timestamp: ts,
            likes: Math.max(0, Math.floor(Number(likes) || 0)), liked: false, replies: []
        });
        const built = [];
        arr.forEach((x, i) => {
            if (!x || (!x.text && !x.content)) return;
            const ts = post.timestamp + (5 * 60000) + Math.floor(Math.random() * 23 * 3600000); // 发帖后5分钟~23小时
            const item = mkComment(x.name, x.text || x.content, x.likes, ts);
            const rt = parseInt(x.replyTo, 10);
            if (!isNaN(rt) && rt >= 0 && rt < built.length) {
                // 回复其他路人：楼中楼，时间晚于被回复者
                item.timestamp = built[rt].timestamp + 60000 + Math.floor(Math.random() * 2 * 3600000);
                built[rt].replies.push(item);
            } else {
                built.push(item);
            }
        });
        if (!built.length) throw new Error('empty');
        post.comments = post.comments.concat(built);
        post.strangersDone = true;
        saveData();
        loadingEl?.remove();
        if (window.__igSheet && window.__igSheet.postId === post.id) window.__igSheet.rerender();
    } catch (err) {
        loadingEl?.remove();
        if (listEl) showToast('评论区生成失败');
    }
}

// 角色帖子打开评论区时若无路人评论 → 后台补生成
function igBackfillCharPostComments(post, listEl) {
    if (post.charId === undefined) return;
    if (post.strangersDone || (post.comments || []).some(x => x.who === 'stranger')) return;
    igGenerateCharPostComments(post.charId, post, listEl);
}

// ===== 任务3：我们评论角色帖子 → 楼主角色回复我们 + 50%概率路人插话 + 角色按人设选择性回复路人 =====
async function igTriggerCharPostReply(post, userComment, listEl) {
    if (post.charId === undefined || !userComment) return;
    const c = (db.characters || []).find(x => x.id === post.charId);
    if (!c) return;
    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) return;
    const s = igGetCharPostSetting(post.charId);
    const fanPrompt = s.fanPrompt || '普通社交平台用户：语气随意自然';

    // 上下文：这条评论下的现有对话 + 评论区其他路人 + 角色人设/世界书 + 聊天记录
    const threadText = (userComment.replies || [])
        .map(r => `${r.who === 'user' ? '我' : r.name}: ${r.text}`).join('\n');
    const strangers = (post.comments || []).filter(x => x.who === 'stranger').slice(0, 4)
        .map((x, i) => `${i + 1}. ${x.name}：${x.text}`).join('\n');
    const wbs = (c.worldBookIds || []).map(id => db.worldBooks?.find(wb => wb.id === id)).filter(wb => wb && wb.disable !== true && wb.enabled !== false).map(wb => wb.content).join('\n').slice(0, 200);
    const history = (c.history || []).slice(-10)
        .filter(m => m && typeof m.content === 'string' && m.content.trim() && !m.isThinking)
        .map(m => `${m.role === 'user' ? '用户' : (igCharDisplayName(c))}: ${m.content.replace(/<[^>]+>/g, '').slice(0, 60)}`)
        .join('\n');

    const prompt = `Instagram 帖子评论区场景。
【楼主】${igCharDisplayName(c)}
人设：${(c.persona || '').slice(0, 250)}
${wbs ? `相关设定：${wbs}` : ''}
${history ? `你和用户的聊天记录（供了解你们的关系）：\n${history}` : ''}
【帖子文案】${post.desc || '（图片帖子，无文案）'}
【评论区路人设定】${fanPrompt}
【评论区其他路人评论】${strangers || '（暂无）'}
【我（用户）刚刚评论了】"${userComment.text}"
${threadText ? `【这条评论下已有的对话】\n${threadText}` : ''}

【要求】
1. charReply：楼主对我的评论的回复（符合人设、口语化、30字以内，简单评论就简短回复甚至只回emoji）
2. charFanReplies：楼主根据人设自行决定是否顺便回复评论区里的其他路人（0~2条，可以完全不回）；每条含 name（必须是上面列出的路人昵称）和 text
3. fanReplies：路人看到我的评论后对我的插话（0~2条，陌生人语气、不认识我）；每条含 name（新路人昵称）和 text
4. 只输出 JSON：{"charReply":"...","charFanReplies":[],"fanReplies":[]}，不要任何解释`;

    // 生成中提示（列表底部）
    const loadingEl = document.createElement('div');
    if (listEl) {
        loadingEl.style.cssText = 'text-align:center;color:#b0b0b8;font-size:calc(12.5px * var(--app-font-scale, 1));padding:12px 0;';
        loadingEl.textContent = '正在回复…';
        listEl.appendChild(loadingEl);
        listEl.scrollTop = listEl.scrollHeight;
    }

    const pushReply = (target, item) => {
        if (!target) return;
        if (!Array.isArray(target.replies)) target.replies = [];
        target.replies.push(item);
    };

    setTimeout(async () => {
        let requestBody, endpoint, headers;
        if (provider === 'gemini') {
            endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
            headers = { 'Content-Type': 'application/json' };
            requestBody = { contents: [{ role: 'user', parts: [{ text: '你是一个只输出 JSON 数据的 API 接口。' + prompt }] }], generationConfig: { temperature: 1.0 } };
        } else {
            endpoint = `${url}/v1/chat/completions`;
            headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
            requestBody = { model, messages: [{ role: 'system', content: '你是一个只输出 JSON 数据的 API 接口。' }, { role: 'user', content: prompt }], temperature: 1.0 };
        }
        try {
            let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
            content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
            const m = content.match(/\{[\s\S]*\}/);
            const obj = JSON.parse(m ? m[0] : content);
            let changed = false;
            const mk = (who, name, text, likes) => ({
                id: 'c_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
                who, name: String(name || '').slice(0, 20), avatar: who === 'char' ? (c.avatar || '') : '',
                text: String(text || '').slice(0, 120), timestamp: Date.now(),
                likes: Math.max(0, Math.floor(Number(likes) || likes)), liked: false
            });

            // 1. 楼主回复我
            const cr = String(obj.charReply || '').trim();
            if (cr) {
                pushReply(userComment, mk('char', igCharDisplayName(c), cr, igRandReplyLike(post, 0.6)));
                igAddNotification(post.charId, 'reply', cr);
                changed = true;
            }
            // 2. 楼主选择性回复其他路人（找到对应路人评论挂楼中楼）
            if (Array.isArray(obj.charFanReplies)) {
                obj.charFanReplies.forEach(r => {
                    const t = String(r?.text || '').trim();
                    if (!t) return;
                    const fan = post.comments.filter(x => x.who === 'stranger').find(x => x.name === r.name || x.name.includes(r.name));
                    if (fan) { pushReply(fan, mk('char', igCharDisplayName(c), t, igRandReplyLike(post, 0.6))); changed = true; }
                });
            }
            // 3. 50% 概率路人插话回复我
            if (Math.random() < 0.5 && Array.isArray(obj.fanReplies)) {
                obj.fanReplies.forEach(r => {
                    const t = String(r?.text || '').trim();
                    if (!t) return;
                    pushReply(userComment, mk('stranger', r.name || '网友', t, igRandReplyLike(post)));
                    changed = true;
                });
            }
            if (changed) {
                saveData();
                loadingEl?.remove();
                if (window.__igSheet && window.__igSheet.postId === post.id) window.__igSheet.rerender();
            } else {
                loadingEl?.remove();
            }
        } catch (err) {
            loadingEl?.remove();
            if (listEl) showToast('回复生成失败');
        }
    }, 1200 + Math.floor(Math.random() * 2800));
}

// ===== 任务4：连续回复链（适用所有帖子） =====
// 我们回复某条评论后，对方（角色或路人）继续回复我们；每次我们再发言都再次触发，直到我们停手
// 对方一次可回 1~10 条消息（AI 根据内容决定），模拟真人连续回复
function igChainResolveReplier(post, target) {
    if (target.who === 'stranger') return { kind: 'stranger', name: target.name };
    if (target.who === 'char' || target.charId !== undefined) {
        const cid = target.charId !== undefined ? target.charId : post.charId;
        return { kind: 'char', char: (db.characters || []).find(x => x.id === cid) };
    }
    // target 是我们自己发的评论：从楼中楼里判断最后回复我们的是谁
    const reps = [...(target.replies || [])].reverse();
    const lastCharRep = reps.find(r => r.who === 'char');
    if (lastCharRep) {
        const cid = lastCharRep.charId !== undefined ? lastCharRep.charId : post.charId;
        return { kind: 'char', char: (db.characters || []).find(x => x.id === cid) };
    }
    const lastStranger = reps.find(r => r.who === 'stranger');
    if (lastStranger) return { kind: 'stranger', name: lastStranger.name };
    return null;
}

async function igChainReply(post, target, listEl) {
    const r = igChainResolveReplier(post, target);
    if (!r || (r.kind === 'char' && !r.char)) return;
    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) return;
    const s = post.charId !== undefined ? igGetCharPostSetting(post.charId) : null;
    const fanPrompt = s?.fanPrompt || '普通社交平台用户：语气随意自然';

    // 完整互评对话（按时间顺序）
    const dialog = (target.replies || []).map(x =>
        `${x.who === 'user' ? '我' : x.name}: ${x.text}`).join('\n');
    const myName = r.kind === 'char' ? (r.char.remarkName || r.char.name) : r.name;

    let personaBlock = '';
    if (r.kind === 'char') {
        const c = r.char;
        const wbs = (c.worldBookIds || []).map(id => db.worldBooks?.find(wb => wb.id === id)).filter(wb => wb && wb.disable !== true && wb.enabled !== false).map(wb => wb.content).join('\n').slice(0, 200);
        const history = (c.history || []).slice(-10)
            .filter(m => m && typeof m.content === 'string' && m.content.trim() && !m.isThinking)
            .map(m => `${m.role === 'user' ? '用户' : (igCharDisplayName(c))}: ${m.content.replace(/<[^>]+>/g, '').slice(0, 60)}`)
            .join('\n');
        personaBlock = `人设：${(c.persona || '').slice(0, 250)}\n${wbs ? `相关设定：${wbs}\n` : ''}${history ? `你和用户的聊天记录（供了解你们的关系）：\n${history}\n` : ''}`;
    }

    const prompt = `Instagram 评论区连续对话场景。
【你的身份】${myName}（楼主是 ${(db.characters || []).find(x => x.id === post.charId)?.remarkName || (db.characters || []).find(x => x.id === post.charId)?.name || '该帖子作者'}）
${personaBlock}${r.kind === 'stranger' ? `路人设定：${fanPrompt}。你是平台陌生人，不认识"我"，语气像普通网友。\n` : ''}
【帖子文案】${post.desc || '（图片帖子，无文案）'}
【这条评论下的完整对话（按顺序）】
${dialog || '（还没有对话，我刚刚评论了）'}

【要求】
1. 你（${myName}）现在回复"我"在这条评论下的最新发言
2. 可以一次发 1~10 条消息，像真人一样根据内容决定（简单回应1条，聊得来就连发几条）
3. 每条简短口语化（30字以内），符合身份
4. 只输出 JSON 数组：[{"text":"..."},{"text":"..."}]，不要任何解释`;

    const loadingEl = document.createElement('div');
    if (listEl) {
        loadingEl.style.cssText = 'text-align:center;color:#b0b0b8;font-size:calc(12.5px * var(--app-font-scale, 1));padding:12px 0;';
        loadingEl.textContent = `${myName} 正在回复…`;
        listEl.appendChild(loadingEl);
        listEl.scrollTop = listEl.scrollHeight;
    }

    setTimeout(async () => {
        let requestBody, endpoint, headers;
        if (provider === 'gemini') {
            endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
            headers = { 'Content-Type': 'application/json' };
            requestBody = { contents: [{ role: 'user', parts: [{ text: '你是一个只输出 JSON 数据的 API 接口。' + prompt }] }], generationConfig: { temperature: 1.0 } };
        } else {
            endpoint = `${url}/v1/chat/completions`;
            headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
            requestBody = { model, messages: [{ role: 'system', content: '你是一个只输出 JSON 数据的 API 接口。' }, { role: 'user', content: prompt }], temperature: 1.0 };
        }
        try {
            let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
            content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
            const m = content.match(/\[[\s\S]*\]/);
            const arr = JSON.parse(m ? m[0] : content);
            if (!Array.isArray(arr) || !arr.length) throw new Error('empty');
            if (!Array.isArray(target.replies)) target.replies = [];
            arr.forEach((x, i) => {
                const t = String(x?.text || '').trim();
                if (!t) return;
                target.replies.push({
                    id: 'c_' + Date.now() + '_' + i + '_' + Math.floor(Math.random() * 100000),
                    who: r.kind === 'char' ? 'char' : 'stranger',
                    charId: r.kind === 'char' ? r.char.id : undefined,
                    name: myName, avatar: r.kind === 'char' ? (r.char.avatar || '') : '',
                    text: t.slice(0, 120), timestamp: Date.now() + i,
                    likes: igRandReplyLike(post, r.kind === 'char' ? 0.6 : 1), liked: false
                });
            });
            saveData();
            loadingEl?.remove();
            if (window.__igSheet && window.__igSheet.postId === post.id) window.__igSheet.rerender();
        } catch (err) {
            loadingEl?.remove();
            if (listEl) showToast('回复生成失败');
        }
    }, 1500 + Math.floor(Math.random() * 3500));
}

// ===== 任务5：角色评论生成 + 延时调度 =====
// 首次打开帖子时一次性生成所有角色评论 → 存入 post.pendingChars（含未来发布时间 at）
// 到点后由定时器移入 post.comments（插在路人评论下面）；刷新后由补偿逻辑恢复定时器/补插到期评论

// 把一条 pending 角色评论正式插入 post.comments（排在路人评论块之后）
function igInsertCharComment(post, item) {
    const myHandle = igGetMyHandle();
    let ctext = String(item.text || '');
    if ((item.mentionUser === true || ctext.includes('@' + myHandle)) && !ctext.includes('@' + myHandle)) ctext = (ctext + ' @' + myHandle).trim();
    const isMention = ctext.includes('@' + myHandle);
    const comment = {
        id: item.id,
        who: 'char',
        charId: item.charId,
        name: item.name,
        avatar: item.avatar || '',
        text: ctext,
        timestamp: Date.now(),
        likes: Math.floor(Math.random() * 30),
        liked: false,
        replies: []
    };
    const idx = post.comments.findIndex(c => c.who !== 'stranger');
    if (idx === -1) post.comments.push(comment);
    else post.comments.splice(idx, 0, comment);
    if (igGetPosts().some(p => p.id === post.id)) {
        if (item.charId) {
            igAddNotification(item.charId, 'comment', ctext, { postId: post.id });
            if (isMention) igAddNotification(item.charId, 'mention', '', { postId: post.id, mentionIn: 'comment' });
        }
        if (item.charId && Math.random() < 0.5) igAddLikeNotification(item.charId, post.id);
    }
}

// 定时器触发：按帖子 id 重新读取最新数据，从 pending 移入正式评论；若该帖弹窗开着就刷新列表
function igFirePendingChar(postId, item) {
    // 用户帖子和角色帖子统一查找
    let save;
    let post = null;
    const myPostsArr = igGetPosts();
    post = myPostsArr.find(x => x.id === postId);
    if (post) {
        save = () => igSavePosts(myPostsArr);
    } else {
        for (const cid of Object.keys(db.igCharPosts || {})) {
            const arr = db.igCharPosts[cid];
            const cp = arr.find(p => p.id === postId);
            if (cp) { post = cp; save = () => saveData(); break; }
        }
    }
    if (!post) return;
    post.pendingChars = (post.pendingChars || []).filter(p => p.id !== item.id);
    igInsertCharComment(post, item);
    save();
    if (window.__igSheet && window.__igSheet.postId === postId) window.__igSheet.rerender();
}

// 单帖补偿：把已到期的 pending 立即插入，未到期的挂上定时器
function igResumePostPendingChars(post, rerender, save) {
    const pending = post.pendingChars || [];
    if (!pending.length) return;
    const now = Date.now();
    const due = pending.filter(p => p.at <= now);
    const future = pending.filter(p => p.at > now);
    if (due.length) {
        due.forEach(item => igInsertCharComment(post, item));
        post.pendingChars = future;
        save();
        rerender?.();
    }
    future.forEach(item => setTimeout(() => igFirePendingChar(post.id, item), item.at - Date.now()));
}

// 回填：开启角色评论后，给所有还没生成过角色评论的帖子（用户帖+角色帖）补生成；逐帖错开 4 秒防 API 峰值
function igBackfillCharComments() {
    const s = igGetCommentSettings();
    if (!s.charEnabled) return;
    const targets = [];
    igGetPosts().forEach(p => { if (!p.charsDone && !(p.pendingChars?.length)) targets.push(p); });
    Object.values(db.igCharPosts || {}).forEach(arr => {
        if (Array.isArray(arr)) arr.forEach(p => { if (!p.charsDone && !(p.pendingChars?.length)) targets.push(p); });
    });
    targets.forEach((post, i) => {
        setTimeout(() => {
            const alive = igGetPosts().find(x => x.id === post.id) || Object.values(db.igCharPosts || {}).flatMap(a => a).find(x => x.id === post.id);
            if (alive && !alive.charsDone && !(alive.pendingChars?.length)) {
                igMaybeGenerateCharComments(alive, null, () => { if (window.__igSheet) window.__igSheet.rerender(); }, () => saveData());
            }
        }, i * 4000);
    });
    if (targets.length) showToast(`将为 ${targets.length} 条帖子补充角色评论`);
}

// 首次生成角色评论队列（一次性 API 调用生成全部角色的评论）
async function igMaybeGenerateCharComments(post, listEl, rerender, save) {
    const s = igGetCommentSettings();
    if (!s.charEnabled) return;
    if (!Array.isArray(post.comments)) post.comments = [];
    if (post.charsDone || post.pendingChars?.length) return;
    // 已开启「主动回复评论」的角色不再走这里的即时评论，避免与设定时间的补发评论重复
    const chars = (db.characters || []).filter(c => {
        if (!c || !(c.name || c.remarkName)) return false;
        const ps = igGetCharPostSetting(c.id);
        return !(ps && ps.replyEnabled);
    });
    if (!chars.length) { post.charsDone = true; save(); return; }
    const count = s.charMin + Math.floor(Math.random() * (s.charMax - s.charMin + 1));
    if (count <= 0) { post.charsDone = true; save(); return; }

    // 随机挑 count 个不同角色
    const picked = [...chars].sort(() => Math.random() - 0.5).slice(0, count);

    const apiConfig = resolveAuxiliaryApiConfig('instagram');
    const { url, key, model, provider } = apiConfig || {};
    if (!url || !model) return; // 未配置 API 时静默跳过，等配置后再生成

    let loadingEl = null;
    if (listEl) {
        loadingEl = document.createElement('div');
        loadingEl.style.cssText = 'text-align:center;color:#b0b0b8;font-size:calc(12.5px * var(--app-font-scale, 1));padding:14px 0;';
        loadingEl.textContent = '角色评论生成中…';
        listEl.prepend(loadingEl);
    }

    // 组装上下文：角色人设 + 绑定世界书 + 最近20条聊天 + 用户人设
    let activePersona = null;
    if (db.activePersonaId) activePersona = (db.myPersonaPresets || []).find(p => p.id === db.activePersonaId);
    if (!activePersona && db.myPersonaPresets?.length) activePersona = db.myPersonaPresets[0];
    const userPersona = activePersona?.persona ? activePersona.persona.slice(0, 200) : '';

    const charBlocks = picked.map((c, i) => {
        const wbs = (c.worldBookIds || []).map(id => db.worldBooks?.find(wb => wb.id === id)).filter(wb => wb && wb.disable !== true && wb.enabled !== false).map(wb => wb.content).join('\n');
        const history = (c.history || []).slice(-20)
            .filter(m => m && typeof m.content === 'string' && m.content.trim() && !m.isThinking)
            .map(m => `${m.role === 'user' ? '用户' : (igCharDisplayName(c))}: ${m.content.replace(/<[^>]+>/g, '').slice(0, 80)}`)
            .join('\n');
        return `【角色${i + 1}】名字：${igCharDisplayName(c)}
人设：${(c.persona || '').slice(0, 200)}${wbs ? `\n相关设定：${wbs.slice(0, 300)}` : ''}${history ? `\n最近聊天记录：\n${history}` : ''}`;
    }).join('\n\n');

    const myHandle = igGetMyHandle();
    const prompt = `请为一条 Instagram 帖子生成角色评论。以下是你在微信聊天中认识的好友。
【帖子内容】${post.desc ? post.desc : '（图片帖子，无文案）'}
${userPersona ? `【用户形象】${userPersona}\n` : ''}【用户账号】@${myHandle}
${charBlocks}

【要求】
1. 每个角色以自己的性格、语气和与用户的关系，给这条帖子写 1 条评论（1~20字，口语化，可以带表情符号）
2. 评论要符合角色人设，像真实好友随手评论
3. 是否 @用户：只有当回应本身适合公开点用户的名时才 @，比如帖子是在官宣、发合照、讲和用户有关的事，或者起哄调侃要把本人叫出来；这时把 @${myHandle} 写进评论并把 mentionUser 设为 true；普通夸赞、闲聊不要 @，mentionUser 设为 false
4. 只输出 JSON 数组，格式：[{"name":"角色名","text":"评论内容","mentionUser":false}]，不要任何其他解释文字`;

    let requestBody, endpoint, headers;
    if (provider === 'gemini') {
        endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { 'Content-Type': 'application/json' };
        requestBody = { contents: [{ role: 'user', parts: [{ text: '你是一个只输出 JSON 数据的 API 接口。' + prompt }] }], generationConfig: { temperature: 1.0 } };
    } else {
        endpoint = `${url}/v1/chat/completions`;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
        requestBody = {
            model: model,
            messages: [
                { role: 'system', content: '你是一个只输出 JSON 数据的 API 接口。' },
                { role: 'user', content: prompt }
            ],
            temperature: 1.0
        };
    }

    try {
        let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
        content = String(content || '').replace(/```json/g, '').replace(/```/g, '').trim();
        const m = content.match(/\[[\s\S]*\]/);
        const arr = JSON.parse(m ? m[0] : content);
        const now = Date.now();
        const baseDelayH = s.delayMin, spanH = Math.max(0, s.delayMax - s.delayMin);
        const pending = (Array.isArray(arr) ? arr : [])
            .filter(x => x && (x.text || x.content))
            .slice(0, count)
            .map((x, i) => {
                const src = picked.find(c => (igCharDisplayName(c)) === x.name) || picked[i % picked.length];
                const delayMs = Math.round((baseDelayH + Math.random() * spanH) * 3600000);
                let ctext = String(x.text || x.content || '');
                const wantMention = x.mentionUser === true || x.mention === true;
                if (wantMention && !ctext.includes('@' + myHandle)) ctext = (ctext + ' @' + myHandle).trim();
                return {
                    id: 'c_' + now + '_ch' + i,
                    charId: src.id,
                    name: src.remarkName || src.name,
                    avatar: src.avatar || '',
                    text: ctext,
                    mentionUser: wantMention || ctext.includes('@' + myHandle),
                    at: now + delayMs
                };
            });
        if (!pending.length) throw new Error('empty');
        post.pendingChars = (post.pendingChars || []).concat(pending);
        post.charsDone = true;
        save();
        loadingEl?.remove();
        // 立即补偿到期的 + 为未来的挂定时器
        igResumePostPendingChars(post, rerender, save);
    } catch (err) {
        loadingEl?.remove();
        if (listEl) showToast('角色评论生成失败');
    }
}


function initInstagramNewPost() {
    igSetComposeMode('post');
    document.querySelectorAll('#ig-compose-switch button').forEach(btn => {
        btn.addEventListener('click', () => igSetComposeMode(btn.dataset.composeMode));
    });
    // 左上角相机图标 → 滑出新帖子页
    document.getElementById('ig-open-newpost')?.addEventListener('click', () => {
        igSetComposeMode('post');
        igSelectedPhoto = null;
        const previewImg = document.getElementById('ig-newpost-preview-img');
        if (previewImg) { previewImg.style.display = 'none'; previewImg.src = ''; }
        const editBtn = document.getElementById('ig-newpost-edit');
        if (editBtn) editBtn.style.display = 'none';
        const captionBox = document.getElementById('ig-newpost-caption');
        if (captionBox) captionBox.value = '';
        igRenderGallery();
        switchScreen('ig-new-post-screen');
    });
    // 顶部角落空白热区 → 返回上一页（替代原来的右滑返回手势；右上角为主，左上角兼容加号上方）
    document.querySelectorAll('#ig-topback-hotzone, #ig-topback-hotzone-left').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof goBackScreen === 'function') goBackScreen();
        });
    });
    // 编辑主页
    document.getElementById('ig-edit-profile-btn')?.addEventListener('click', () => {
        const info = igGetMyInfo();
        document.getElementById('ig-edit-avatar-preview').src = info.avatar;
        document.getElementById('ig-edit-name').value = info.name === 'uwu用户123' ? '' : info.name;
        document.getElementById('ig-edit-handle').value = info.handle === info.name ? '' : info.handle;
        document.getElementById('ig-edit-bio').value = info.bio;
        const igEditFollowersInput = document.getElementById('ig-edit-followers');
        if (igEditFollowersInput) igEditFollowersInput.value = info.followers;
        document.getElementById('ig-edit-following').value = info.following;
        const tier = (db.igProfile && db.igProfile.popularity) || 'unknown';
        document.querySelectorAll('#ig-edit-popularity button').forEach(b => {
            const active = b.dataset.tier === tier;
            b.style.background = active ? '#1a1a1a' : '#fff';
            b.style.color = active ? '#fff' : '#1a1a1a';
            b.style.borderColor = active ? '#1a1a1a' : '#dbdbdb';
        });
        switchScreen('ig-edit-profile-screen');
    });
    // 热度等级选择
    document.querySelectorAll('#ig-edit-popularity button').forEach(b => {
        b.addEventListener('click', () => {
            document.querySelectorAll('#ig-edit-popularity button').forEach(x => {
                x.style.background = '#fff';
                x.style.color = '#1a1a1a';
                x.style.borderColor = '#dbdbdb';
            });
            b.style.background = '#1a1a1a';
            b.style.color = '#fff';
            b.style.borderColor = '#1a1a1a';
        });
    });
    // 分享主页（占位）
    document.getElementById('ig-share-profile-btn')?.addEventListener('click', () => showToast('分享功能即将上线'));
    // 点粉丝/关注数字 → 关注的人列表
    ['ig-profile-followers-n', 'ig-profile-following-n'].forEach(id => {
        document.getElementById(id)?.addEventListener('click', () => {
            renderFollowingList();
            switchScreen('ig-following-screen');
        });
    });
    // 更换头像
    const editAvatarInput = document.getElementById('ig-edit-avatar-input');
    const openEditAvatar = () => editAvatarInput?.click();
    document.getElementById('ig-edit-avatar-preview')?.addEventListener('click', openEditAvatar);
    document.getElementById('ig-edit-avatar-hint')?.addEventListener('click', openEditAvatar);
    editAvatarInput?.addEventListener('change', (ev) => {
        const file = ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const size = Math.min(img.width, img.height);
                const scale = Math.min(1, 400 / size);
                const out = Math.round(size * scale);
                const canvas = document.createElement('canvas');
                canvas.width = out; canvas.height = out;
                canvas.getContext('2d').drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, out, out);
                document.getElementById('ig-edit-avatar-preview').src = canvas.toDataURL('image/jpeg', 0.85);
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
        ev.target.value = '';
    });
    // 保存编辑
    document.getElementById('ig-edit-profile-save')?.addEventListener('click', () => {
        const avatar = document.getElementById('ig-edit-avatar-preview').src;
        const name = document.getElementById('ig-edit-name').value.trim();
        const bio = document.getElementById('ig-edit-bio').value.trim();
        const igEditFollowersInput = document.getElementById('ig-edit-followers');
        const followers = igEditFollowersInput ? parseInt(igEditFollowersInput.value, 10) : NaN;
        const following = parseInt(document.getElementById('ig-edit-following').value, 10);
        const selectedTierBtn = document.querySelector('#ig-edit-popularity button[style*="background: rgb(26, 26, 26)"]');
        const newTier = selectedTierBtn ? selectedTierBtn.dataset.tier : ((db.igProfile && db.igProfile.popularity) || 'unknown');
        const oldTier = (db.igProfile && db.igProfile.popularity) || 'unknown';
        if (newTier !== oldTier) {
            // 热度等级变了：旧帖子按新等级重算；已有发帖涨粉评估的新帖子保留当时的真实互动数据
            igSavePosts(igGetPosts().map(p => (p && p.igGrowth) ? p : ({ ...p, counts: undefined })));
        }
        const prev = db.igProfile || {};
        const currentInfo = igGetMyInfo();
        const handleVal = document.getElementById('ig-edit-handle').value.trim();
        db.igProfile = {
            ...prev,
            name: name || 'uwu用户123',
            handle: handleVal || name || prev.handle || 'uwu用户123',
            avatar: avatar.startsWith('data:') ? avatar : (prev.avatar || ''),
            bio: bio,
            followers: (typeof currentInfo.followers === 'number') ? currentInfo.followers : (isNaN(followers) ? (prev.followers || 0) : followers),
            following: isNaN(following) ? (prev.following || 0) : following,
            popularity: newTier
        };
        if (typeof saveData === 'function') saveData();
        renderInstagramProfile();
        showToast('已保存');
        window.__isBackNavigation = true;
        switchScreen('ig-profile-screen');
        window.__isBackNavigation = false;
    });
    // 底部导航点击：5 个图标点谁谁变黑（先切选中态，再执行对应跳转）
    document.querySelectorAll('.ig-nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const nav = btn.dataset.igNav;
            const bar = btn.closest('.ig-bottom-nav');
            if (bar) bar.querySelectorAll('.ig-nav-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            if (nav === 'home') {
                window.__isBackNavigation = true;
                switchScreen('instagram-screen');
                window.__isBackNavigation = false;
            } else if (nav === 'me') {
                try { if (typeof igFlushDueGrowth === 'function') igFlushDueGrowth(); } catch (e) { /* 忽略 */ }
                renderInstagramProfile();
                switchScreen('ig-profile-screen');
            } else if (nav === 'notify') {
                // 底栏第三个图标：页面先留空，占位不渲染任何内容
                switchScreen('ig-blank-screen');
            } else {
                showToast('即将上线');
            }
        });
    });
    // 预览区"编辑"按钮 → 编辑图片描述
    document.getElementById('ig-newpost-edit')?.addEventListener('click', igOpenDescEditor);
    // X 返回
    document.getElementById('ig-newpost-close')?.addEventListener('click', () => {
        window.__isBackNavigation = true;
        switchScreen('instagram-screen');
        window.__isBackNavigation = false;
    });
    // 上传图片
    document.getElementById('ig-newpost-input')?.addEventListener('change', (ev) => {
        const file = ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                // 居中截成正方形，压缩到 480px 存 localStorage
                const size = Math.min(img.width, img.height);
                const scale = Math.min(1, 480 / size);
                const out = Math.round(size * scale);
                const canvas = document.createElement('canvas');
                canvas.width = out; canvas.height = out;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, out, out);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
                const photos = igGetPhotos();
                photos.unshift({ img: dataUrl, desc: '' });
                igSavePhotos(photos);
                igSelectedPhoto = dataUrl;
                const previewImg = document.getElementById('ig-newpost-preview-img');
                if (previewImg) { previewImg.src = dataUrl; previewImg.style.display = 'block'; }
                const editBtn = document.getElementById('ig-newpost-edit');
                if (editBtn) editBtn.style.display = 'block';
                igRenderGallery();
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
        ev.target.value = '';
    });
    // 发帖「发布中...」行：回首页后在信息流顶部显示封面缩略图 + 渐变进度条，约 2.6 秒走完后帖子才进入信息流
    const igStartPostUpload = (post, done) => {
        const rowWrap = document.getElementById('ig-uploading-row');
        if (!rowWrap) { done(); return; }
        // 首页内容被下拉刷新包进 #ig-pull-wrap 时，把这一行挪到信息流正上方（stories 与 feed 之间）
        const feedEl = document.getElementById('ig-posts-feed');
        if (feedEl && feedEl.parentNode && rowWrap.nextElementSibling !== feedEl) {
            feedEl.parentNode.insertBefore(rowWrap, feedEl);
        }
        rowWrap.style.display = 'block';
        const row = document.createElement('div');
        row.className = 'ig-uploading';
        row.innerHTML = '<img class="ig-uploading-thumb" alt=""><div class="ig-uploading-body"><div class="ig-uploading-text">发布中...</div><div class="ig-uploading-track"><div class="ig-uploading-fill"></div></div></div>';
        row.querySelector('.ig-uploading-thumb').src = post.img;
        rowWrap.insertBefore(row, rowWrap.firstChild);
        const fill = row.querySelector('.ig-uploading-fill');
        const track = row.querySelector('.ig-uploading-track');
        const syncGrad = () => { const w = track.clientWidth; if (w > 0) fill.style.backgroundSize = w + 'px 100%'; };
        syncGrad();
        const DURATION = 2600;
        const start = performance.now();
        let doneCalled = false;
        const finish = () => {
            if (doneCalled) return; doneCalled = true;
            row.style.display = 'none';
            row.remove();
            if (!rowWrap.querySelector('.ig-uploading')) rowWrap.style.display = 'none';
            done();
        };
        const tick = (now) => {
            if (doneCalled) return;
            const t = Math.min(1, (now - start) / DURATION);
            const p = 1 - Math.pow(1 - t, 1.9); // 先快后慢，自然滑到 100%
            syncGrad();
            fill.style.width = (p * 100).toFixed(1) + '%';
            if (t >= 1) { setTimeout(finish, 140); return; }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    };
    // 发布（文案取自"添加文案"输入框；展示位置待定，先存入帖子列表）
    document.getElementById('ig-newpost-publish')?.addEventListener('click', () => {
        if (!igSelectedPhoto) return showToast('请先选择一张图片');
        const caption = (document.getElementById('ig-newpost-caption')?.value || '').trim();
        const item = igGetPhotos().find(p => p.img === igSelectedPhoto);
        const desc = caption || (item ? (item.desc || '') : '');
        if (igComposeMode === 'story') {
            const now = Date.now();
            const stories = igGetStories();
            if (!Array.isArray(stories.me)) stories.me = [];
            const story = {
                id: 'myStory_' + now,
                charId: 'me',
                img: igSelectedPhoto,
                caption: desc,
                timestamp: now,
                expiresAt: now + IG_STORY_TTL,
                seen: false
            };
            stories.me.unshift(story);
            if (stories.me.length > 50) stories.me.length = 50;
            if (typeof saveData === 'function') saveData();
            showToast('已发布');
            if (typeof renderInstagramStories === 'function') renderInstagramStories();
            igQueueReplyFor('story', story);
            (db.characters || []).forEach(c => {
                const sp = igGetCharPostSetting(c.id);
                if (!sp.replyEnabled && Math.random() < 0.8) {
                    setTimeout(() => igGenerateStoryComment(c.id, story), 2000 + Math.random() * 3000);
                }
            });
            igSelectedPhoto = null;
            const captionBox = document.getElementById('ig-newpost-caption');
            if (captionBox) captionBox.value = '';
            window.__isBackNavigation = true;
            switchScreen('instagram-screen');
            window.__isBackNavigation = false;
            return;
        }
        const post = {
            id: 'igpost_' + Date.now(),
            img: igSelectedPhoto,
            desc,
            timestamp: Date.now(),
            counts: { likes: 0, comments: 0, reposts: 0, recommends: 0 },
            igGrowth: { status: 'assessing' }
        };
        // 发帖时调用一次 AI 内容评估（在线上传动画期间并行跑，不阻塞帖子进入信息流）
        const growthAssessmentPromise = igAssessPostContent(post).catch(async () => {
            try { return igLocalAssessFromMetrics(await igAnalyzeImageMetrics(post.img), post.desc); } catch (e) { return null; }
        });
        // 回首页后先显示「发布中...」进度条，走完再把帖子写入信息流
        igStartPostUpload(post, () => {
            const posts = igGetPosts();
            posts.unshift(post);
            localStorage.setItem(IG_POSTS_KEY, JSON.stringify(posts));
            showToast('已发布');
            if (typeof renderInstagramPosts === 'function') renderInstagramPosts();
            // 评估返回后写入这条帖子的内容流量、互动数和后续分批涨粉
            growthAssessmentPromise.then(assessment => {
                if (assessment && assessment.scores) igApplyPostGrowthAssessment(post, assessment, posts);
            });
            // 角色评论开启时，2秒后自动为帖子安排角色评论
            if (igGetCommentSettings().charEnabled) setTimeout(() => igBackfillCharComments(), 2000);
            // 路人评论开启时，发帖后后台立即生成（热度点赞 + 路人互评），不依赖打开评论区
            if (igGetCommentSettings().strangerEnabled) igMaybeGenerateStrangers(post, null, null, () => igSavePosts(posts));
            igQueueReplyFor('post', post);
            (db.characters || []).forEach(c => {
                const sp = igGetCharPostSetting(c.id);
                if (!sp.replyEnabled && Math.random() < 0.5) {
                    setTimeout(() => igAddLikeNotification(c.id, post.id), 1500 + Math.random() * 3000);
                }
            });
        });
        igSelectedPhoto = null;
        const captionBox = document.getElementById('ig-newpost-caption');
        if (captionBox) captionBox.value = '';
        window.__isBackNavigation = true;
        switchScreen('instagram-screen');
        window.__isBackNavigation = false;
    });
}
initInstagramNewPost();
igBindCommentSettings();
igBindGalleryPage();
igBindAutoPostDetail();
igBindAutoStoryDetail();
igBindAutoReplyDetail();
igInitAutoPostEngine();
igInitAutoStoryEngine();
igInitReplyEngine();
igInitFollowerGrowth();
igBindHeartBoost();
igBindStoryViewer();
igBindNotifications();

// ===== App 开合特效已移除：切屏直接切换，不再做开合动画 =====
// 仅保留清理职责：终止历史 GSAP 时间线并释放残留内联样式，
// 防止旧版本动画半途被打断留下的缩放中间态把页面钉在窄条上
const animateScreenSwitch = (prevScreen, targetId) => {
    if (window.__appMorphTl) {
        window.__appMorphTl.kill();
        window.__appMorphTl = null;
    }
    window.__appMorphing = false;
    document.body.classList.remove('morph-lean');
    // 常规切屏没有开合动画，直接清内联样式即可；不再每次切屏都走 gsap.set(clearProps)
    const props = ['position', 'top', 'left', 'width', 'height', 'transform', 'transformOrigin', 'opacity', 'borderRadius', 'willChange'];
    const release = (el) => {
        if (!el || !el.style) return;
        for (let i = 0; i < props.length; i++) {
            if (el.style[props[i]]) el.style.removeProperty(props[i].replace(/[A-Z]/g, m => '-' + m.toLowerCase()));
        }
    };
    release(document.getElementById('home-screen'));
    release(document.getElementById(targetId));
    release(prevScreen);
};

// ===== 微信 APP 页面推入转场（20261226push1）=====
// 只在 B（微信）模式的微信内页面切换时生效：
// - 设置/详情等二级页：新页从右滑入，旧页左退 90px 并压暗 25%，返回反向（280ms）
// - 聊天页进出、底部 tab 互切：只做 180ms 轻淡入，不位移不压暗，避免消息列表/壁纸重绘拖慢
// - 其它独立 APP（桌面、小手机 peek、Ins/X/小红书/抖音/叽里叽里等）不参与
const MIE_PUSH_SKIP_RE = /^(home-screen$|peek-|ig-|instagram-screen$|x-social-screen$|xiaohongshu-screen$|douyin-screen$|jili-screen$|tmoment-screen$|have-you-eaten-screen$|game-lobby-screen$|app-store-screen$|microapp-runner-screen$|preset-app-screen$|alchemy-screen$|shop-screen$)/;
const MIE_PUSH_TAB_IDS = { 'chat-list-screen': 1, 'contacts-screen': 1, 'phone-screen': 1, 'more-screen': 1 };
let __miePushCleanup = null;
let __mieHomeFadeCleanup = null;

window.__mieFinishScreenPush = function () {
    if (!__miePushCleanup) return;
    const fn = __miePushCleanup;
    __miePushCleanup = null;
    try { fn(); } catch (e) { /* 忽略 */ }
};

window.__mieFinishHomeFade = function () {
    if (!__mieHomeFadeCleanup) return;
    const fn = __mieHomeFadeCleanup;
    __mieHomeFadeCleanup = null;
    try { fn(); } catch (e) { /* 忽略 */ }
};

window.__miePlayScreenPush = function (prev, target, isBack) {
    // 手势已经手动演完滑动转场，切屏时不再重复播推入/淡入动画
    if (window.__mieSkipNextScreenPush) { window.__mieSkipNextScreenPush = false; return; }
    if (!prev || !target || prev === target) return;
    const body = document.body;
    if (!body || body.classList.contains('a-mode') || body.classList.contains('c-mode')) return;
    if (prev.parentElement !== target.parentElement) return; // 同在一个容器（.phone-screen）里的顶层页面才做转场
    const pid = prev.id || '';
    const tid = target.id || '';
    if (MIE_PUSH_SKIP_RE.test(pid) || MIE_PUSH_SKIP_RE.test(tid)) return;
    // 角色设置页左上角返回：直接切回聊天页，不再播 280ms 反向推入，返回要立刻响应
    if (isBack && pid === 'chat-settings-screen' && tid === 'chat-room-screen') return;
    try {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    } catch (e) { /* 忽略 */ }

    // 只淡入的范围：底部 tab 互切、聊天页 ↔ 列表/底部 tab（消息列表和壁纸最重）；
    // 聊天页 ↔ 设置/详情等二级页仍用完整推入，和普通页面一样
    const isTabSwitch = !!(MIE_PUSH_TAB_IDS[pid] && MIE_PUSH_TAB_IDS[tid]);
    // PHONE 模式底栏四个 tab 互切直接切换，不挂整屏淡入/固定定位层（重排+合成最耗时，会卡一下）
    if (isTabSwitch) return;
    const isRoomListSwitch = (pid === 'chat-room-screen' && !!MIE_PUSH_TAB_IDS[tid])
        || (tid === 'chat-room-screen' && !!MIE_PUSH_TAB_IDS[pid]);
    const isFade = isTabSwitch || isRoomListSwitch;
    const dur = isFade ? 180 : 280;

    const bgOf = (el) => {
        try {
            const c = getComputedStyle(el).backgroundColor;
            if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') return c;
            return getComputedStyle(body).backgroundColor || '#ffffff';
        } catch (e) { return '#ffffff'; }
    };

    const oldCls = ['mie-t-old'];
    const newCls = ['mie-t-new'];
    if (isFade) {
        newCls.push('mie-t-fade');
    } else if (isBack) {
        oldCls.push('mie-t-back');
        newCls.push('mie-t-back', 'mie-t-dim', 'mie-t-dim-out');
    } else {
        oldCls.push('mie-t-fwd', 'mie-t-dim', 'mie-t-dim-in');
        newCls.push('mie-t-fwd');
    }

    const oldBg = prev.style.backgroundColor;
    const newBg = target.style.backgroundColor;
    prev.style.backgroundColor = bgOf(prev);
    target.style.backgroundColor = bgOf(target);
    prev.style.setProperty('--mie-t-dur', dur + 'ms');
    target.style.setProperty('--mie-t-dur', dur + 'ms');
    oldCls.forEach(c => prev.classList.add(c));
    newCls.forEach(c => target.classList.add(c));

    let done = false;
    let timer = 0;
    const cleanup = () => {
        if (done) return;
        done = true;
        if (timer) { clearTimeout(timer); timer = 0; }
        target.removeEventListener('animationend', onEnd);
        oldCls.forEach(c => prev.classList.remove(c));
        newCls.forEach(c => target.classList.remove(c));
        prev.style.backgroundColor = oldBg;
        target.style.backgroundColor = newBg;
        prev.style.removeProperty('--mie-t-dur');
        target.style.removeProperty('--mie-t-dur');
        if (__miePushCleanup === cleanup) __miePushCleanup = null;
    };
    const onEnd = (e) => { if (!e || e.target === target) cleanup(); };
    // 新页动画结束即收尾；旧页 ::after 压暗层不冒泡，另有定时器兜底
    target.addEventListener('animationend', onEnd);
    __miePushCleanup = cleanup;
    timer = setTimeout(cleanup, dur + 80);
};


// 屏幕切换
const switchScreen = (targetId) => {
    // Claude 模式：功能 APP 里的「返回 / 回主屏」统一回到 Claude 聊天页，而不是普通主屏幕
    if (targetId === 'home-screen' && document.body.classList.contains('a-mode')) {
        if (typeof currentChatId !== 'undefined' && currentChatId) {
            targetId = 'chat-room-screen';
        } else if (typeof openChatsSheet === 'function') {
            try { openChatsSheet(); } catch (e) { /* 忽略 */ }
            return;
        }
    }
    // 同一次点击会被「图标自身监听」和「全局点击委托」各触发一次，
    // 第二次会把开合动画刚加回 active 的页面瞬间藏掉（看起来就是硬切），这里去重
    const nowT = performance.now();
    if (targetId === window.__lastSwitchTarget && nowT - (window.__lastSwitchAt || -1e9) < 150) {
        window.__isBackNavigation = false;
        return;
    }
    window.__lastSwitchTarget = targetId;
    window.__lastSwitchAt = nowT;
    // 若上一次返回主屏的淡出还没播完就切去别的页面，先把旧淡出层收干净
    if (window.__mieFinishHomeFade) {
        try { window.__mieFinishHomeFade(); } catch (e) { /* 忽略 */ }
    }

    // 按 APP 懒加载：脚本 / 样式 / 大块数据没就绪时先加载，加载完再进入页面
    if (window.MieLazyApps && window.MieLazyApps.hasScreen(targetId) && !window.MieLazyApps.isLoaded(targetId)) {
        if (window.__mieLazyPendingScreen === targetId) return;
        // 懒加载时这次切屏被推迟了：记住「是不是返回导航」，加载完再进页面时按返回播反向转场
        const pendingBack = !!window.__isBackNavigation;
        window.__isBackNavigation = false;
        window.__mieLazyPendingScreen = targetId;
        if (typeof showToast === 'function') showToast('正在打开…', 800);
        window.MieLazyApps.ensure(targetId).then((ok) => {
            if (window.__mieLazyPendingScreen !== targetId) return;
            window.__mieLazyPendingScreen = null;
            if (!ok) {
                if (typeof showToast === 'function') showToast('加载失败，请重试');
                return;
            }
            window.__lastSwitchTarget = null;
            window.__lastSwitchAt = 0;
            if (pendingBack) window.__isBackNavigation = true;
            switchScreen(targetId);
        });
        return;
    }
    window.__mieLazyPendingScreen = null;

    // pp.js 已改为启动后懒加载：X 模块没就绪时先把请求挂起，加载完自动进入，
    // 不能继续往下走——否则会把所有 screen 的 active 摘掉导致全屏熄灭
    if (targetId === 'x-social-screen' && !document.getElementById('x-social-screen')) {
        if (window.MieLazy && !window.MieLazy.isReady()) {
            const accepted = window.MieLazy.requestX();
            if (!accepted && typeof showToast === 'function') showToast('X 模块加载中，马上就好…');
            return;
        }
    }

    // 图标对应的页面可能由独立浮层/模块打开（如桌宠 #a-petx-page），并不存在同名 .screen；
    // 盲目隐藏当前页会让返回后主屏空白。目标页面不在 DOM 时保持当前页不动。
    if (!document.getElementById(targetId)) {
        window.__isBackNavigation = false;
        return;
    }

    // 角色设置左上角返回：页面瞬间切回聊天页，这次点击特效不清理，跟着切到新页面继续播完（和保存按钮一样立刻看到效果）
    const __fxFrom = document.querySelector('.screen.active');
    if (__fxFrom && __fxFrom.id === 'chat-settings-screen' && targetId === 'chat-room-screen' && window.__isBackNavigation) {
        if (window.ClickEffect && typeof window.ClickEffect.keepThroughSwitch === 'function') {
            try { window.ClickEffect.keepThroughSwitch(1000); } catch (e) { /* 忽略 */ }
        }
    }
    // 切页时整页会重排，正在播放的点击特效（爱心/花瓣等）合成层被丢弃后会卡在按钮上不消失，
    // 这里在切换前一次性收干净
    if (window.ClickEffect && typeof window.ClickEffect.clear === 'function') {
        try { window.ClickEffect.clear(); } catch (e) { /* 忽略 */ }
    }

    const prevScreen = document.querySelector('.screen.active');
    const tabToTab = !!(prevScreen && MIE_PUSH_TAB_IDS[prevScreen.id] && MIE_PUSH_TAB_IDS[targetId]);
    // 上一次页面转场还没播完就被新切屏打断时，先把旧转场收干净
    if (typeof window.__mieFinishScreenPush === 'function') {
        try { window.__mieFinishScreenPush(); } catch (e) { /* 忽略 */ }
    }
    const __wasBackNav = !!window.__isBackNavigation;
    // 记录导航历史：进入新 screen 前把当前 screen 压栈（返回导航时不重复记录；回到主屏幕则清空）
    // 回主屏清历史不受「返回导航」标记影响：右上角返回按钮直达主屏时也要清干净
    if (targetId === 'home-screen') screenHistory.length = 0;
    if (!window.__isBackNavigation) {
        const activeScreen = document.querySelector('.screen.active');
        const currentId = activeScreen ? activeScreen.id : 'home-screen';
        if (targetId === 'home-screen') {
            screenHistory.length = 0;
        } else if (currentId && currentId !== targetId && currentId !== 'home-screen') {
            screenHistory.push(currentId);
            if (screenHistory.length > 30) screenHistory.shift();
        }
    }
    window.__isBackNavigation = false;

    // 离开角色设置页时销毁温度滑块（避免后台一直跑 canvas）
    if (targetId !== 'chat-settings-screen' && window.ClawdTemp) {
        try { window.ClawdTemp.release(); } catch (e) { /* 忽略 */ }
    }

    // 离开聊天室时才清理聊天室专属样式/动效；底栏 tab 互切不做这些全 DOM 查询
    const leavingChatRoom = !!prevScreen && prevScreen.id === 'chat-room-screen' && targetId !== 'chat-room-screen';
    if (leavingChatRoom) {
        const customStyles = document.querySelectorAll('style[id^="custom-bubble-style-for-"]');
        customStyles.forEach(style => style.remove());
        // A 模式的整页美化 CSS 同样只在聊天页生效
        document.querySelectorAll('style[id^="a-custom-bubble-style-for-"]').forEach(style => style.remove());
        // 离开聊天室时同时清掉气泡库主题注入
        document.querySelectorAll('style[id^="bubble-theme-for-"]').forEach(style => style.remove());
        //  Detach fidget effects when leaving chat
        if (typeof fidgetDetach === 'function') {
            fidgetDetach();
        }
        if (window.MieStardust) {
            window.MieStardust.detach();
        }
    } else if (targetId === 'chat-room-screen') {
        // 设置页的实时预览 CSS 不跟着回聊天页（没保存的代码不该继续贴在页面上）
        document.querySelectorAll('style.a-bubble-preview-style').forEach(style => style.remove());
        // 返回聊天室时重新应用样式
        if (typeof currentChatId !== 'undefined' && currentChatId) {
            const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
            if (chat) {
                if (isAClaudeUI()) {
                    // A 模式只套 A 自己那份，不回落到 PHONE 的字段
                    if (typeof updateACustomBubbleStyle === 'function') {
                        updateACustomBubbleStyle(currentChatId, chat.aCustomBubbleCss, !!chat.aUseCustomBubbleCss);
                    }
                } else {
                    updateCustomBubbleStyle(currentChatId, chat.customBubbleCss, chat.useCustomBubbleCss);
                }
            }
        }
    }
    
    // 修复：实时获取所有 screen 元素，确保动态创建的页面也能被正确隐藏
    if (tabToTab) {
        // 底栏四个 tab 互切：只需摘掉上一页，省掉全量遍历
        if (prevScreen) prevScreen.classList.remove('active');
    } else {
        document.querySelectorAll('.screen').forEach(screen => screen.classList.remove('active'));
    }
    const targetScreen = document.getElementById(targetId);
    if (targetScreen) targetScreen.classList.add('active');
    // 所有 APP 返回主屏幕：当前页整页轻淡出，结束立即移除类名和背景色
    try {
        const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (prevScreen && targetId === 'home-screen' && prevScreen.id !== 'home-screen' && !reduceMotion) {
            const oldBg = prevScreen.style.backgroundColor;
            let fadeBg = '';
            try {
                const c = getComputedStyle(prevScreen).backgroundColor;
                if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') fadeBg = c;
                else fadeBg = getComputedStyle(document.body).backgroundColor || '#ffffff';
            } catch (e) { fadeBg = '#ffffff'; }
            if (fadeBg) prevScreen.style.backgroundColor = fadeBg;
            prevScreen.classList.add('mie-close-fade');
            let done = false;
            let timer = 0;
            const cleanup = () => {
                if (done) return;
                done = true;
                if (timer) { clearTimeout(timer); timer = 0; }
                prevScreen.removeEventListener('animationend', onEnd);
                prevScreen.classList.remove('mie-close-fade');
                prevScreen.style.backgroundColor = oldBg;
                if (__mieHomeFadeCleanup === cleanup) __mieHomeFadeCleanup = null;
            };
            const onEnd = (e) => { if (!e || (e.target === prevScreen && e.animationName === 'mie-close-fade-tx')) cleanup(); };
            prevScreen.addEventListener('animationend', onEnd);
            __mieHomeFadeCleanup = cleanup;
            timer = setTimeout(cleanup, 380);
        }
    } catch (e) { /* 淡出失败不影响切屏 */ }
    // 微信 APP 页面转场：挂临时类播放推入/返回/轻淡入，结束自动清理
    if (targetScreen && typeof window.__miePlayScreenPush === 'function') {
        try { window.__miePlayScreenPush(prevScreen, targetScreen, __wasBackNav); } catch (e) { /* 动画失败不影响切屏 */ }
    }
    // 切屏通知：靠轮询盯页面切换的模块（悬浮小手机、下拉刷新看门、聊天小闹钟等）改为听这一声，不用再定时空转
    try {
        window.switchScreen = switchScreen;
        document.dispatchEvent(new CustomEvent('mie:screen-changed', { detail: { id: targetId, prev: prevScreen ? prevScreen.id : '' } }));
    } catch (e) { /* 忽略 */ }

    // 自定义气泡日夜主题：聊天页按当前角色/群聊的固定设置，离开聊天页回到主屏模式
    try { applyEffectiveDarkMode(); } catch (e) { /* 忽略 */ }

    // 常驻小手机：小手机开着时，modal 背后的宿主 App 页面不能被切屏逻辑熄掉
    try { window.MiniPhone && window.MiniPhone.rehostActive && window.MiniPhone.rehostActive(targetScreen); } catch (e) { /* 未开启小手机时是空操作 */ }

    // 返回聊天室时把消息区落回最近一条消息：
    // screen 隐藏用 display:none，期间浏览器会重置其内部 scrollTop，回来就停在顶部
    if (targetId === 'chat-room-screen') {
        const ma = document.getElementById('message-area');
        if (ma && ma.scrollHeight) {
            ma.style.scrollBehavior = 'auto';
            ma.scrollTop = ma.scrollHeight;
            ma.style.scrollBehavior = '';
        }
    }

    // iOS 键盘把窗口/固定容器顶出后，残留的滚动偏移与容器压缩会带进下一个页面
    // （表现为页面整体上移、底部一条黑块）。切屏时若无输入框在聚焦，一律清掉。
    try {
        const isEditEl = (x) => !!(x && (x.tagName === 'INPUT' || x.tagName === 'TEXTAREA' || x.isContentEditable === true));
        const ae0 = document.activeElement;
        // iOS 点按钮不会让输入框自动失焦：焦点可能还停在上一屏（马上要隐藏）的输入框上，
        // 键盘不收、视口偏移不散，带进后续所有页面。切屏时先把旧焦点 blur 掉再做清理。
        if (isEditEl(ae0) && !(targetScreen && targetScreen.contains(ae0))) {
            try { ae0.blur(); } catch (e) { /* 忽略 */ }
        }
        const ae = document.activeElement;
        const stillEditing = isEditEl(ae);
        if (!stillEditing) {
            if (window.scrollY || window.pageYOffset) window.scrollTo(0, 0);
            if (document.body && document.body.scrollTop) document.body.scrollTop = 0;
            const rs = document.documentElement.style;
            if (rs.getPropertyValue('--app-top')) rs.removeProperty('--app-top');
            if (rs.getPropertyValue('--app-vh')) rs.removeProperty('--app-vh');
            // 根背景若被误染成近黑色（底部黑色按钮/区块被取样），一并清掉，
            // 让 ios-viewport 按新页面重新取色
            const rbg = (rs.backgroundColor || '').toLowerCase();
            if (rbg === 'black' || rbg === 'rgb(0, 0, 0)' || rbg === '#000' || rbg === '#000000') {
                rs.removeProperty('background-color');
            }
            // 底栏四个 tab 互切时视口尺寸没变，不再同步派发 resize（会触发全站监听器对新页面强制重排/重设玻璃）
            if (!tabToTab) window.dispatchEvent(new Event('resize'));
        }
    } catch (e) { /* 忽略 */ }

    // 查手机 App 详情页现在是 peek-screen 手机框内部的 DOM 子节点：
    // 子页面 active 时必须让宿主 peek-screen 保持 active，否则父级 display:none 会把整棵子树藏掉（表现为全屏空白）
    if (targetScreen && targetScreen.closest('#peek-phone-wall')) {
        const peekHost = document.getElementById('peek-screen');
        if (peekHost) peekHost.classList.add('active');
    }

    // iOS 式 App 开合动画（GSAP）
    try { animateScreenSwitch(prevScreen, targetId); } catch (e) { /* 动画失败不影响切屏 */ }

    // 信箱等按需渲染的页面：打开时再刷新内容（此时 db 已加载完）
    if (targetId === 'mailbox-screen' && window.Mailbox) {
        try { window.Mailbox.render(); } catch (e) { /* 渲染失败不影响切屏 */ }
    }

    // 预设 App：每次进来按当前数据重绘（场景、预设卡、启用态）
    if (targetId === 'preset-app-screen' && window.PresetApp) {
        try { window.PresetApp.render(); } catch (e) { /* 渲染失败不影响切屏 */ }
    }

    // 炼金术：进来按当前规则重绘列表
    if (targetId === 'alchemy-screen' && window.Alchemy) {
        try { window.Alchemy.render(); } catch (e) { /* 渲染失败不影响切屏 */ }
    }
    
    // 关闭所有覆盖层和侧边栏
    const overlays = document.querySelectorAll('.modal-overlay, .action-sheet-overlay, .settings-sidebar');
    overlays.forEach(o => o.classList.remove('visible', 'open'));
    // 清理上下文菜单
    removeContextMenu();

    // 离开设置页面时清空CSS预览区域，防止预览样式(可能是全局的)污染其他页面
    if (prevScreen && (prevScreen.id === 'chat-settings-screen' || prevScreen.id === 'group-settings-screen') && targetId !== 'chat-settings-screen' && targetId !== 'group-settings-screen') {
        document.querySelectorAll('.bubble-css-preview').forEach(el => el.innerHTML = '');
    }

    // 控制全局底栏显示与状态
    const globalNav = document.getElementById('global-bottom-nav');
    if (globalNav) {
        if (targetId === 'chat-list-screen' || targetId === 'contacts-screen' || targetId === 'more-screen' || targetId === 'phone-screen') {
            globalNav.style.display = 'flex';
            // 更新选中状态
            const navItems = globalNav.querySelectorAll('.nav-item');
            navItems.forEach(item => {
                if (item.getAttribute('data-target') === targetId) {
                    item.classList.add('active');
                } else {
                    item.classList.remove('active');
                }
            });
        } else {
            globalNav.style.display = 'none';
        }
    }

    // Instagram 底部导航选中态（首页=home / 我的=me / 通知=notify）
    if (targetId === 'instagram-screen') {
        try { if (typeof igFlushDueGrowth === 'function') igFlushDueGrowth(); } catch (e) { /* 忽略 */ }
        document.querySelectorAll('#instagram-screen .ig-nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.igNav === 'home');
        });
        renderInstagramStories();
        renderInstagramPosts();
    }
    if (targetId === 'ig-profile-screen') {
        try { if (typeof igFlushDueGrowth === 'function') igFlushDueGrowth(); } catch (e) { /* 忽略 */ }
        document.querySelectorAll('#ig-profile-screen .ig-nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.igNav === 'me');
        });
    }
    if (targetId === 'ig-notif-screen' || targetId === 'ig-blank-screen') {
        const sc = document.getElementById(targetId);
        if (sc) sc.querySelectorAll('.ig-nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.igNav === 'notify');
        });
    }

    if (targetId === 'more-screen') {
        renderMoreScreen();
    }

    // 视频背景只在 Menu 页播放，离开时暂停，省电省内存
    if (window.MieMenuBg) {
        try { window.MieMenuBg.onScreenChange(targetId === 'more-screen'); } catch (e) { /* 不影响切屏 */ }
    }

    // 搜索页：液态玻璃背景 + 日夜（同时接管搜索页夜间时的底栏配色）
    if (window.MieSearchGlass) {
        try { window.MieSearchGlass.onScreenChange(targetId); } catch (e) { /* 不影响切屏 */ }
    }

    // 联系人页每次打开都重渲染：角色可能在本次会话中途被创建/导入/恢复
    // （添加好友、酒馆卡导入、备份恢复、日记/偷看生成角色等），启动时渲染的那一份早就过期了。
    // 只要 db.characters 里有这个角色，打开联系人页就必须能看到他的卡片。
    if (targetId === 'contacts-screen') {
        if (typeof renderMyProfile === 'function') { try { renderMyProfile(); } catch (e) { /* 不影响切屏 */ } }
        if (typeof renderContactList === 'function') { try { renderContactList(); } catch (e) { /* 不影响切屏 */ } }
    }

    if (targetId === 'world-book-screen') {
        if (typeof renderWorldBookList === 'function') renderWorldBookList();
    }

    // 此时此刻：从主页图标进来时也必须把内容画出来（否则是一张空壳白屏）
    if (targetId === 'tmoment-screen' && window.MieTmoment && typeof window.MieTmoment.mount === 'function') {
        try { window.MieTmoment.mount(); } catch (e) { /* 渲染失败不影响切屏 */ }
        try {
            if (typeof window.MieTmoment.onScreenEnter === 'function') {
                window.MieTmoment.onScreenEnter(prevScreen ? prevScreen.id : '');
            }
        } catch (e) { /* 开屏失败不影响阅读 */ }
    }

    // App Store：每次进入重绘已安装列表；微应用运行页按待打开的应用装载 HTML
    if (targetId === 'app-store-screen' && window.MieAppStore && typeof window.MieAppStore.render === 'function') {
        try { window.MieAppStore.render(); } catch (e) { console.warn('[AppStore] 渲染失败:', e); }
    }
    if (targetId === 'microapp-runner-screen' && window.MieAppStore && typeof window.MieAppStore.onRunnerShown === 'function') {
        try { window.MieAppStore.onRunnerShown(); } catch (e) { console.warn('[AppStore] 打开微应用失败:', e); }
    } else if (targetId !== 'microapp-runner-screen' && window.MieAppStore && typeof window.MieAppStore.onRunnerHidden === 'function') {
        try { window.MieAppStore.onRunnerHidden(); } catch (e) { /* 忽略 */ }
    }
};

// 返回上一个页面（页面内返回按钮 / Instagram 右上角热区调用）
const goBackScreen = () => {
    window.__isBackNavigation = true;
    const prev = screenHistory.pop();
    switchScreen(prev || 'home-screen');
};
window.goBackScreen = goBackScreen;

function renderMoreScreen() {
    /* QQ 空间玻璃主题：更多页背景跟随动态页的 db.wallpaper */
    try {
        const moreScreenEl = document.getElementById('more-screen');
        if (moreScreenEl) {
            const qqWallpaper = db.wallpaper || 'https://i.postimg.cc/W4Z9R9x4/ins-1.jpg';
            moreScreenEl.style.setProperty('--qq-menu-bg', 'url("' + String(qqWallpaper).replace(/"/g, '%22') + '")', 'important');
        }
    } catch (e) {}

    let myName = 'User Name';
    let myAvatar = 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';

    let activePersona = null;
    if (db.activePersonaId) {
        activePersona = db.myPersonaPresets.find(p => p.id === db.activePersonaId);
    }
    
    if (!activePersona && db.myPersonaPresets && db.myPersonaPresets.length > 0) {
        activePersona = db.myPersonaPresets[0];
    }

    if (activePersona) {
        myName = activePersona.name || 'User';
        myAvatar = activePersona.avatar || myAvatar;
    } else if (db.characters && db.characters.length > 0) {
        const firstChar = db.characters[0];
        myName = firstChar.myName || 'User Name';
        myAvatar = firstChar.myAvatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';
    }
    
    // 双头像：角色(左) + 该角色设置里的用户头像(右)，实时引用——角色设置里改头像这里跟着变
    const duoCharEl = document.getElementById('more-duo-char-avatar');
    const duoUserEl = document.getElementById('more-duo-user-avatar');

    // 选定角色：db.moreDuoCharId 优先；没选过/已删 → 最近聊天的角色；再没有 → 第一个角色
    let duoC = (db.characters || []).find(c => c.id === db.moreDuoCharId) || null;
    if (!duoC) {
        let best = -1;
        (db.characters || []).forEach(c => {
            const last = (c.history && c.history.length) ? c.history[c.history.length - 1] : null;
            const t = last ? (last.timestamp || 0) : 0;
            if (t > best) { best = t; duoC = c; }
        });
        if (!duoC) duoC = (db.characters || [])[0] || null;
    }

    if (duoCharEl) duoCharEl.src = duoC ? (duoC.avatar || '') : '';
    if (duoUserEl) duoUserEl.src = duoC ? (duoC.myAvatar || duoC.avatar || '') : '';

    // 头像框：角色设置里给「角色 / 我」选的框，同样叠在这一页的两张头像上
    (function applyMenuFrames() {
        const put = (imgEl, frame) => {
            if (!imgEl || !imgEl.parentNode) return;
            let wrap = imgEl.parentElement;
            if (!wrap || !wrap.classList.contains('avatar-frame-wrap')) {
                wrap = document.createElement('span');
                wrap.className = 'avatar-frame-wrap mv-av-wrap';
                imgEl.parentNode.insertBefore(wrap, imgEl);
                wrap.appendChild(imgEl);
            }
            const hasFrame = frame && (frame.src || frame.mediaId);
            wrap.style.setProperty('--frame-dx', ((frame && frame.dx) || 0) + 'px');
            wrap.style.setProperty('--frame-dy', ((frame && frame.dy) || 0) + 'px');
            wrap.style.setProperty('--frame-scale', ((frame && frame.scale) || 100) / 100);
            if (!hasFrame) {
                wrap.style.setProperty('--frame-img', 'none');
                wrap.dataset.frameToken = '';
                return;
            }
            if (frame.src) {
                wrap.style.setProperty('--frame-img', `url("${frame.src}")`);
                return;
            }
            const token = String(frame.mediaId);
            wrap.dataset.frameToken = token;
            if (window.FrameMediaStore) {
                FrameMediaStore.getUrl(frame.mediaId)
                    .then(u => {
                        if (wrap.isConnected && wrap.dataset.frameToken === token) {
                            wrap.style.setProperty('--frame-img', `url("${u}")`);
                        }
                    })
                    .catch(() => { /* 素材缺失就不画框 */ });
            }
        };
        put(duoCharEl, duoC && duoC.avatarFrame);
        put(duoUserEl, duoC && duoC.myAvatarFrame);
    })();

    // ===== Menu 版式C：名字 / 头像形状 / 数据条 / 日期 =====
    try {
        const charNameEl = document.getElementById('more-char-name');
        const userNameEl = document.getElementById('more-user-name');
        const charName = duoC ? (duoC.remarkName || duoC.realName || duoC.name || '') : '';
        const userRaw = duoC ? (duoC.myRemarkName || duoC.myName || '') : '';
        const userName = (userRaw && userRaw !== 'user') ? userRaw : (myName || '');

        if (charNameEl) charNameEl.textContent = charName || '未选择角色';
        if (userNameEl) userNameEl.textContent = userName || '我';

        // 头像形状跟随「角色头像框设置」：50% 圆形 / 0% 方形
        const stageEl = document.getElementById('more-duo-stage');
        if (stageEl) {
            const r = (duoC && duoC.avatarRadius !== undefined) ? duoC.avatarRadius : 50;
            stageEl.style.setProperty('--mv-av-radius', r + '%');
        }

        // 日期
        const dateEl = document.getElementById('more-date');
        if (dateEl) {
            const now = new Date();
            const mm = String(now.getMonth() + 1).padStart(2, '0');
            const dd = String(now.getDate()).padStart(2, '0');
            dateEl.textContent = now.getFullYear() + ' · ' + mm + ' · ' + dd;
        }

        // 数据：次对话 / 在一起 / 认识
        const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const daysFrom = (ts) => {
            if (!ts) return 0;
            const d = new Date(ts);
            if (isNaN(d.getTime())) return 0;
            return Math.max(0, Math.round((dayStart(new Date()) - dayStart(d)) / 86400000));
        };
        const parseSince = (s) => {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
            return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : 0;
        };

        const hist = (duoC && Array.isArray(duoC.history)) ? duoC.history : [];
        const chatCount = hist.filter(m => m && m.role === 'user').length;
        const firstTs = hist.reduce((min, m) => {
            const t = m && (m.timestamp || m.time || 0);
            return (t && (!min || t < min)) ? t : min;
        }, 0);
        const knownDays = firstTs ? daysFrom(firstTs) : 0;
        const cw = db.coupleWidget || {};
        const sinceTs = (!cw.charId || (duoC && cw.charId === duoC.id)) ? parseSince(cw.since) : 0;
        const togetherDays = sinceTs ? daysFrom(sinceTs) : knownDays;

        const chatsEl = document.getElementById('mv-stat-chats');
        const togetherEl = document.getElementById('mv-stat-together');
        const knownEl = document.getElementById('mv-stat-known');
        if (chatsEl) chatsEl.textContent = chatCount;
        if (togetherEl) togetherEl.textContent = togetherDays;
        if (knownEl) knownEl.textContent = knownDays;
    } catch (e) {}

    // 红线造型：从参考图描摹出来的点位，x、y 都以「两个头像之间的间距」为 1 个单位
    const THREAD_SHAPE_REF = [
        [0, 0.02], [0.047, -0.011], [0.078, -0.02], [0.109, -0.021], [0.14, -0.013], [0.171, 0.003],
        [0.202, 0.024], [0.233, 0.046], [0.264, 0.064], [0.295, 0.078], [0.326, 0.081], [0.357, 0.072],
        [0.388, 0.048], [0.419, 0.019], [0.45, -0.012], [0.481, -0.038], [0.512, -0.06], [0.543, -0.075],
        [0.574, -0.086], [0.605, -0.093], [0.632, -0.095], [0.657, -0.093], [0.678, -0.087], [0.696, -0.078],
        [0.709, -0.067], [0.717, -0.049], [0.721, -0.02], [0.722, -0.001],
        // 环结：从交叉点往左绕一圈再回来
        [0.707, 0.001], [0.686, 0.005], [0.665, 0.012], [0.65, 0.022], [0.642, 0.034], [0.643, 0.046],
        [0.653, 0.056], [0.667, 0.058], [0.684, 0.052], [0.7, 0.041], [0.713, 0.023], [0.72, 0.005],
        [0.723, -0.002],
        // 尾段：几乎水平，末尾上挑收在头像边上
        [0.735, 0], [0.775, 0.002], [0.822, 0.004], [0.868, 0.006], [0.907, 0.005], [0.93, 0.001],
        [0.953, -0.008], [0.977, -0.029], [1, -0.052]
    ];

    // 两个头像之间的「红线」：按参考图逐点描摹的手绘细线，按真实排版位置画
    try {
        const stageEl = document.getElementById('more-duo-stage');
        const threadSvg = document.getElementById('more-thread');
        const threadPath = threadSvg ? threadSvg.querySelector('path') : null;
        const drawMenuThread = function () {
            if (!stageEl || !threadSvg || !threadPath || !duoCharEl || !duoUserEl) return;
            const ra = duoCharEl.getBoundingClientRect();
            const rb = duoUserEl.getBoundingClientRect();
            const rs = stageEl.getBoundingClientRect();
            if (!ra.width || !rb.width || !rs.width) { threadPath.setAttribute('d', ''); return; }
            const W = Math.round(rs.width), H = Math.round(rs.height);
            threadSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
            const x1 = ra.right - rs.left, y1 = ra.top + ra.height / 2 - rs.top;
            const x2 = rb.left - rs.left, y2 = rb.top + rb.height / 2 - rs.top;
            const g = x2 - x1;
            if (g <= 12) { threadPath.setAttribute('d', ''); return; }
            const my = (y1 + y2) / 2;

            // 造型按参考图 1:1 描摹：坐标以「两个头像的间距」为 1 个单位（纵向同理）
            // 左起小波峰 → 一个缓谷 → 一个大拱 → 拱脚处绕成倾斜的细椭圆环结（自我交叉）→ 几乎平直的尾段 → 末尾上挑
            const P = [];
            const SHAPE = THREAD_SHAPE_REF;
            // 小屏上按参考图的原始比例会被压得很细，所以起伏略作纵向加强、环结以交叉点为锚放大一点
            const yE = 1.35, loopS = 1.45;
            const px = SHAPE[27][0], py = SHAPE[27][1]; // 交叉点（来线与环结相遇处）
            for (let i = 0; i < SHAPE.length; i++) {
                let f = SHAPE[i][0], dy = SHAPE[i][1];
                if (i > 27 && i < 41) { // 环结那一段：以交叉点为锚点放大（保持扁椭圆的形状，不再纵向拉长）
                    f = px + (f - px) * loopS;
                    dy = py + (dy - py) * loopS;
                } else {
                    dy *= yE;
                }
                P.push([x1 + f * g, my + dy * g]);
            }

            // Catmull-Rom → 三次贝塞尔，整条线连续光滑，环结处自然自我交叉
            const n = (v) => v.toFixed(1);
            let d = 'M ' + n(P[0][0]) + ' ' + n(P[0][1]);
            for (let i = 0; i < P.length - 1; i++) {
                const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || P[i + 1];
                d += ' C ' + n(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + n(p1[1] + (p2[1] - p0[1]) / 6)
                    + ' ' + n(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + n(p2[1] - (p3[1] - p1[1]) / 6)
                    + ' ' + n(p2[0]) + ' ' + n(p2[1]);
            }
            threadPath.setAttribute('d', d);
        };
        window.__drawMenuThread = drawMenuThread;
        if (!window.__menuThreadResizeBound) {
            window.__menuThreadResizeBound = true;
            window.addEventListener('resize', function () {
                requestAnimationFrame(function () { if (window.__drawMenuThread) window.__drawMenuThread(); });
            });
        }
        drawMenuThread();
        requestAnimationFrame(drawMenuThread);
        setTimeout(drawMenuThread, 260); // 头像框异步加载后再校一次
    } catch (e) {}

    // 全局主题：MORE 页顶部名字同步为用户自己的名字
    try {
        const themeUserName = (duoC && duoC.myName) || myName || '';
        document.documentElement.style.setProperty('--more-name', JSON.stringify(themeUserName));
    } catch (e) {}

    // 头像区背景（更多页设置里上传的图）
    const duoStage = document.getElementById('more-duo-stage');
    if (duoStage) {
        duoStage.style.backgroundImage = db.moreDuoBg ? `url('${db.moreDuoBg}')` : 'none';
    }

    // 应用自定义背景图
    const bgLayer = document.querySelector('.glass-background-layer');
    if (bgLayer && db.moreProfileCardBg) {
        bgLayer.style.backgroundImage = `url('${db.moreProfileCardBg}')`;
    }

    // Menu 整页背景（设置页 →「Menu 页背景」）
    if (window.MieMenuBg) window.MieMenuBg.apply();

    // 触发搜索引导
    if (window.GuideSystem) {
        window.GuideSystem.check('guide_search_entry');
    }
}

function setupMoreCardBgModal() {
    const modal = document.getElementById('more-card-bg-modal');
    const form = document.getElementById('more-card-bg-form');
    const preview = document.getElementById('more-card-bg-preview');
    const urlInput = document.getElementById('more-card-bg-url-input');
    const fileUpload = document.getElementById('more-card-bg-file-upload');
    
    // 绑定点击事件到背景层
    // 注意：由于 renderMoreScreen 可能会被多次调用，我们需要使用事件委托或者确保只绑定一次
    // 这里我们使用事件委托绑定到 document，在 renderMoreScreen 中不需要重复绑定
    document.body.addEventListener('click', (e) => {
        // 只要点击了更多界面的个人卡片区域（包括背景和内容），都触发更换背景
        // 这样可以避免因为内容层遮挡背景层导致点击无效
        // 2026-01-21 修改：将点击范围限定在背景层 (glass-background-layer)，避免点击头像/名字触发
        if (e.target.classList.contains('glass-background-layer')) {
            // 打开模态框
            modal.classList.add('visible');
            urlInput.value = '';
            fileUpload.value = null;
            preview.style.backgroundImage = `url('${db.moreProfileCardBg || 'https://i.postimg.cc/XvFDdTKY/Smart-Select-20251013-023208.jpg'}')`;
            preview.innerHTML = '';
        }
    });

    // URL 输入预览
    urlInput.addEventListener('input', () => {
        if (urlInput.value) {
            preview.style.backgroundImage = `url('${urlInput.value}')`;
            preview.innerHTML = '';
        }
    });

    // 文件上传预览
    fileUpload.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                preview.style.backgroundImage = `url('${e.target.result}')`;
                preview.innerHTML = '';
                // 临时存储 base64，提交时使用
                fileUpload.dataset.base64 = e.target.result;
            };
            reader.readAsDataURL(file);
        }
    });

    // 保存
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        let newBg = db.moreProfileCardBg;

        if (fileUpload.files.length > 0 && fileUpload.dataset.base64) {
            newBg = fileUpload.dataset.base64;
        } else if (urlInput.value) {
            newBg = urlInput.value;
        }

        if (newBg !== db.moreProfileCardBg) {
            db.moreProfileCardBg = newBg;
            await saveData();
            renderMoreScreen(); // 重新渲染以应用更改
            showToast('背景已更新');
        }
        
        modal.classList.remove('visible');
        // 清理
        fileUpload.dataset.base64 = '';
    });
}

// 右键菜单（液态玻璃 · 果冻弹出；传 anchor 时以气泡框形式出现在选中元素上方，带指向小箭头）
const CTX_ICONS = [
    { re: /加载|刷新|主页/, svg: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v4h-4"/>' },
    { re: /复制/, svg: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>' },
    { re: /转发|发送/, svg: '<path d="M14 5l6 5-6 5v-3.5C8 11.5 5 14 4 17.5c0-6 3.5-9.5 10-9.8V5z"/>' },
    { re: /收藏|存泡泡/, svg: '<path fill="currentColor" stroke="none" d="M12 2.6 21 7.7 12 12.8 3 7.7z"/><path fill="currentColor" stroke="none" d="M3.7 9.6 11.2 13.9v8.5L3.7 18.1z"/><path fill="currentColor" stroke="none" d="M20.3 9.6 12.8 13.9v8.5l7.5-4.3z"/>' },
    { re: /删除/, svg: '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/>' },
    { re: /多选|全选/, svg: '<rect x="3" y="4" width="8" height="8" rx="2"/><path d="M13 6h8M13 10h6"/><rect x="3" y="14" width="8" height="8" rx="2"/><path d="M13 16h8M13 20h6"/>' },
    { re: /编辑|修改/, svg: '<path d="M4 20h4l11-11a2.1 2.1 0 0 0-3-3L5 17v3z"/>' },
    { re: /引用/, svg: '<path fill="currentColor" stroke="none" d="M9.6 5.2C6.3 6.7 4.3 9.5 4.3 12.9c0 3.1 1.9 5.2 4.6 5.2 2.3 0 3.9-1.6 3.9-3.8 0-2.1-1.5-3.6-3.6-3.6-.3 0-.6 0-.9.1.4-1.4 1.5-2.5 3-3.1L9.6 5.2z"/><path fill="currentColor" stroke="none" d="M19.3 5.2c-3.3 1.5-5.3 4.3-5.3 7.7 0 3.1 1.9 5.2 4.6 5.2 2.3 0 3.9-1.6 3.9-3.8 0-2.1-1.5-3.6-3.6-3.6-.3 0-.6 0-.9.1.4-1.4 1.5-2.5 3-3.1l-1.7-2.5z"/>' },
    { re: /撤回|撤销/, svg: '<path d="M9 14l-5-5 5-5"/><path d="M4 9h9a6 6 0 0 1 6 6v4"/>' },
    { re: /提醒|铃/, svg: '<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 20a2 2 0 0 0 4 0"/>' },
    { re: /朗读|语音/, svg: '<path d="M4 10v4h4l5 4V6l-5 4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>' },
    { re: /翻译/, svg: '<path d="M4 5h8M8 3v2c0 4-2 7-4 8"/><path d="M6 9c1 3 3 5 6 6"/><path d="M13 21l4-9 4 9M14.5 18h5"/>' },
    { re: /搜一搜|搜索/, svg: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.5-4.5"/>' },
    { re: /表情|贴表情/, svg: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="9.5" r="1" fill="currentColor" stroke="none"/>' },
    { re: /贴纸/, svg: '<path d="M12 3l1.9 4.6L18.5 9l-4.6 1.9L12 15.5l-1.9-4.6L5.5 9l4.6-1.4z"/><path d="M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z"/>' },
    { re: /照片|图片|接收/, svg: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-6 6"/>' },
    { re: /新增|添加|加一条/, svg: '<path d="M12 5v14M5 12h14"/>' },
    { re: /哒哒哒|水枪|滋/, svg: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/>' },
    { re: /调试|终端/, svg: '<path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12"/>' },
    { re: /分支/, svg: '<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="9" r="2.5"/><path d="M6 7.5v9M6 12c6 0 8-1 12-4"/>' },
    { re: /置顶/, svg: '<path d="M12 3v10M8 7l4-4 4 4"/><path d="M5 13h14l-1.5 8h-11L5 13z"/>' },
    { re: /未读/, svg: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none"/>' }
];

function ctxIconFor(label) {
    for (const it of CTX_ICONS) {
        if (it.re.test(label)) {
            return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${it.svg}</svg>`;
        }
    }
    // 没映射到的：取 label 里的第一个 emoji 当图标，没有就用圆点
    const em = label.match(/(\p{Extended_Pictographic})/u);
    return em ? `<span style="font-size:calc(19px * var(--app-font-scale, 1));line-height:1">${em[1]}</span>`
              : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/></svg>`;
}

function createContextMenu(items, x, y, anchor, opts) {
    removeContextMenu(true); // 清旧菜单，但保留刚弹出的胶囊表情栏
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    // 锚定气泡的两列网格布局必须先于测量生效：若先按默认单列 flex 量高（约两倍），
    // 底部气泡翻转上移时会因虚高算出负值被钳到屏幕顶部，菜单远离气泡
    if (anchor && anchor.getBoundingClientRect) menu.classList.add('ctx-bubble');

    menu.style.visibility = 'hidden';
    document.body.appendChild(menu);

    items.forEach(item => {
        const menuItem = document.createElement('div');
        menuItem.className = 'context-menu-item';
        if (item.danger) menuItem.classList.add('danger');
        const icon = ctxIconFor(item.label);
        // 去掉 label 开头的 emoji（已用图形图标代替），其余文字保留
        const text = item.label.replace(/^[\p{Extended_Pictographic}\u{FE0F}\u{200D}]+\s*/u, '').trim() || item.label;
        menuItem.innerHTML = `<span class="ctx-ico">${icon}</span><span class="ctx-txt">${text}</span>`;
        menuItem.onclick = () => {
            item.action();
            removeContextMenu();
        };
        menu.appendChild(menuItem);
    });

    const winWidth = window.innerWidth;
    const winHeight = window.innerHeight;
    const padding = 10; // 屏幕边缘间距

    // 矫正前的首次测量（隐藏状态下先摊开以便量尺寸）
    // 注意：菜单带果冻缩放动画，getBoundingClientRect 会量到动画中途的缩小值，
    // 必须用 offsetWidth/offsetHeight（布局尺寸，不受 transform 影响）
    menu.style.left = '0px';
    menu.style.top = '0px';
    const rect = { width: menu.offsetWidth, height: menu.offsetHeight };

    if (anchor && anchor.getBoundingClientRect) {
        // iMessage 式：长方形液态玻璃菜单出现在选中气泡的正下方，气泡带选中态
        anchor.classList.add('ctx-selected');
        const ar = anchor.getBoundingClientRect();
        let left = ar.left + ar.width / 2 - rect.width / 2;
        left = Math.max(padding, Math.min(left, winWidth - rect.width - padding));
        // 默认贴在气泡下方；下方放不下才翻到上方。belowGap/aboveGap：为胶囊表情栏预留的空间
        const belowGap = (opts && opts.belowGap) || 0;
        const aboveGap = (opts && opts.aboveGap) || 0;
        let top = ar.bottom + 8 + belowGap;
        menu.classList.add('ctx-below');
        if (top + rect.height > winHeight - padding) {
            top = Math.max(padding + 30 + aboveGap, ar.top - rect.height - 8 - aboveGap);
            menu.classList.remove('ctx-below');
            menu.classList.add('ctx-above');
        }
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
    } else {
        // 旧模式：跟随长按坐标
        if (x + rect.width > winWidth - padding) x = winWidth - rect.width - padding;
        if (x < padding) x = padding;
        if (y + rect.height > winHeight - padding) y = y - rect.height;
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;
    }
    menu.style.visibility = 'visible';

    document.addEventListener('click', () => removeContextMenu(), {once: true});
}

function removeContextMenu(keepBar) {
    const menu = document.querySelector('.context-menu');
    if (menu) menu.remove();
    // 一并收走长按弹出的胶囊表情栏（keepBar=true 时不收，供 createContextMenu 初始化用）
    if (!keepBar && typeof csCloseReactionBar === 'function') csCloseReactionBar();
    // 解除气泡选中态（B: message-wrapper / C: c-bub / A: a-bubble·a-gu 等）
    document.querySelectorAll('.message-wrapper.ctx-selected, .c-bub.ctx-selected, .a-bubble.ctx-selected, .a-gu.ctx-selected, .a-nb-me.ctx-selected, .a-touch.ctx-selected, .a-imgs.ctx-selected, .a-voice.ctx-selected').forEach(el => el.classList.remove('ctx-selected'));
}

/* 当前跑的是不是 A（Claude）界面：优先问 AMode（它认 ?mode= 链接参数），
   AMode 还没起来时退回 db.uiMode 记号 */
function isAClaudeUI() {
    if (typeof window.AMode !== 'undefined' && window.AMode && typeof window.AMode.isEnabled === 'function') {
        return !!window.AMode.isEnabled();
    }
    return !!(typeof db !== 'undefined' && db && db.uiMode === 'a');
}

/* ===== 自定义气泡：日夜主题（自动跟随主屏 / 固定日间或夜间） ===== */
function getChatBubbleDarkOverride(chat, customActive) {
    // 返回 true=固定夜间，false=固定日间，null=自动跟随主屏
    if (!chat) return null;
    const active = (typeof customActive === 'boolean') ? customActive : !!(chat.useCustomBubbleCss && chat.customBubbleCss);
    if (!active) return null;
    if (chat.bubbleDayNightAuto !== false) return null;
    return chat.bubbleDayNightFixed === 'night';
}

// 给定当前聊天的气泡设置，刷新 body.dark-mode（只影响用 body.dark-mode 写的日夜 CSS）
function applyChatBubbleDarkMode(chat, enabled, css) {
    let dark = !!(typeof db !== 'undefined' && db && db.homeScreenMode && db.homeScreenMode !== 'day');
    if (chat && !isAClaudeUI()) {
        const active = (typeof enabled === 'boolean' ? enabled : !!chat.useCustomBubbleCss)
            && (typeof css === 'string' ? !!css.trim() : !!chat.customBubbleCss);
        const override = getChatBubbleDarkOverride(chat, active);
        if (override !== null) dark = override;
    }
    document.body.classList.toggle('dark-mode', dark);
}

// 按当前激活的页面刷新日夜：在聊天页看当前聊天的固定设置，其余页面跟随主屏
function applyEffectiveDarkMode() {
    let chat = null;
    try {
        const chatScreen = document.getElementById('chat-room-screen');
        if (chatScreen && chatScreen.classList.contains('active') && typeof currentChatId !== 'undefined' && currentChatId) {
            chat = (db.characters || []).find(c => c.id === currentChatId)
                || (db.groups || []).find(g => g.id === currentChatId) || null;
        }
    } catch (err) { /* 忽略 */ }
    if (chat) applyChatBubbleDarkMode(chat);
    else document.body.classList.toggle('dark-mode', !!(typeof db !== 'undefined' && db && db.homeScreenMode && db.homeScreenMode !== 'day'));
}
window.applyEffectiveDarkMode = applyEffectiveDarkMode;

// 设置页「自动切换日夜主题」控件 id 映射（private / group）
function getBubbleDnControlIds(kind) {
    if (kind === 'group') return {
        autoId: 'setting-group-bubble-dn-auto',
        rowId: 'group-bubble-dn-auto-row',
        panelId: 'group-bubble-dn-fixed-panel',
        arrowId: 'group-bubble-dn-arrow'
    };
    return {
        autoId: 'setting-bubble-dn-auto',
        rowId: 'bubble-dn-auto-row',
        panelId: 'bubble-dn-fixed-panel',
        arrowId: 'bubble-dn-arrow'
    };
}
function _styleBubbleDnPanel(panel, mode) {
    if (!panel) return;
    panel.dataset.fixedMode = mode === 'night' ? 'night' : 'day';
    panel.querySelectorAll('.bubble-dn-opt').forEach(btn => {
        const on = btn.dataset.mode === panel.dataset.fixedMode;
        btn.style.background = on ? '#fff' : 'transparent';
        btn.style.color = on ? '#111' : '#777';
        btn.style.boxShadow = on ? '0 1px 3px rgba(0,0,0,0.1)' : 'none';
    });
}
function syncBubbleDnUI(kind, auto, fixed, panelOpen) {
    const ids = getBubbleDnControlIds(kind);
    const autoEl = document.getElementById(ids.autoId);
    const panel = document.getElementById(ids.panelId);
    const arrow = document.getElementById(ids.arrowId);
    if (autoEl) autoEl.checked = typeof auto === 'boolean' ? auto : true;
    _styleBubbleDnPanel(panel, fixed === 'night' ? 'night' : 'day');
    const isAuto = !autoEl || autoEl.checked;
    if (panel) {
        if (typeof panelOpen === 'boolean') panel.style.display = (panelOpen && !isAuto) ? 'block' : 'none';
        else if (isAuto) panel.style.display = 'none';
    }
    if (arrow) {
        arrow.style.visibility = isAuto ? 'hidden' : 'visible';
        arrow.style.transform = (panel && panel.style.display !== 'none') ? 'rotate(90deg)' : 'rotate(0deg)';
    }
}
function getBubbleDnFixedMode(kind) {
    const ids = getBubbleDnControlIds(kind);
    const panel = document.getElementById(ids.panelId);
    return (panel && panel.dataset.fixedMode === 'night') ? 'night' : 'day';
}
function getBubbleDnPreviewDark(kind) {
    const ids = getBubbleDnControlIds(kind);
    const autoEl = document.getElementById(ids.autoId);
    if (!autoEl) return null;
    if (autoEl.checked) return null; // 自动：跟随主屏
    return getBubbleDnFixedMode(kind) === 'night';
}
function bindBubbleDnControls(kind, onPreviewRefresh) {
    const ids = getBubbleDnControlIds(kind);
    const autoEl = document.getElementById(ids.autoId);
    const row = document.getElementById(ids.rowId);
    const panel = document.getElementById(ids.panelId);
    if (!autoEl || autoEl.dataset.dnBound) return;
    autoEl.dataset.dnBound = '1';
    autoEl.addEventListener('change', () => {
        const isAuto = autoEl.checked;
        syncBubbleDnUI(kind, isAuto, getBubbleDnFixedMode(kind), !isAuto);
        if (typeof onPreviewRefresh === 'function') onPreviewRefresh();
    });
    if (row) {
        row.addEventListener('click', (ev) => {
            if (ev.target.closest('label, input, .lgs-switch, .mono-switch')) return;
            if (autoEl.checked) return;
            const openNow = panel && panel.style.display !== 'none';
            syncBubbleDnUI(kind, false, getBubbleDnFixedMode(kind), !openNow);
        });
    }
    if (panel) {
        panel.querySelectorAll('.bubble-dn-opt').forEach(btn => {
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                syncBubbleDnUI(kind, false, btn.dataset.mode === 'night' ? 'night' : 'day', true);
                if (typeof onPreviewRefresh === 'function') onPreviewRefresh();
            });
        });
    }
}

// 更新气泡样式
function updateCustomBubbleStyle(chatId, css, enabled) {
    // 同步应用气泡库主题（进聊天室等所有走这里都会带上）
    if (typeof applyBubbleThemeForChat === 'function' && chatId) applyBubbleThemeForChat(chatId);
    const STYLE_TAG_CLASS = 'dynamic-chat-style-tag';
    const existingStyles = document.querySelectorAll(`.${STYLE_TAG_CLASS}, style[id^="custom-bubble-style-for-"], style[id^="bubble-font-for-"]`);
    existingStyles.forEach(el => el.remove());

    // 获取 chat 对象以支持模板变量
    let chat = null;
    if (typeof db !== 'undefined') {
        chat = db.characters.find(c => c.id === chatId) || db.groups.find(g => g.id === chatId);
    }

    // 自定义气泡的日夜主题：自动跟随主屏，或按本角色/群聊的设置固定日间/夜间
    applyChatBubbleDarkMode(chat, enabled, css);

    /* 气泡字体：chat.bubbleFont 存字体库预设名（美化 APP 字体库），空 = 默认字体。
       注意：全局字体规则是「html body * { font-family:… !important }」，会给气泡里
       每个子元素单独指定字体；只在 .message-bubble 上写 font-family 会被子元素的
       自身声明盖掉（继承打不过声明），看起来就是「设置了没生效」。
       所以这里必须连气泡内所有文字节点一起指定，选择器特异性(0,1,0)高于(0,0,2)。 */
    const bubbleFontFamily = (chat && chat.bubbleFont && typeof getPresetFontFamily === 'function')
        ? getPresetFontFamily(chat.bubbleFont)
        : '';
    if (bubbleFontFamily) {
        const FONT_SCOPE = '.message-bubble, #a-app .a-bubble, #a-app .a-gu, #a-app .a-nb-me';
        const FONT_CHILD = '.message-bubble *:where(:not(svg):not(svg *):not(i):not(.iconfont):not([class*="icon"]):not(code):not(pre):not(kbd):not(samp)), ' +
            '#a-app .a-bubble *:where(:not(svg):not(svg *):not(i):not(.iconfont):not([class*="icon"]):not(code):not(pre):not(kbd):not(samp)), ' +
            '#a-app .a-gu *:where(:not(svg):not(svg *):not(i):not(.iconfont):not([class*="icon"]):not(code):not(pre):not(kbd):not(samp)), ' +
            '#a-app .a-nb-me *:where(:not(svg):not(svg *):not(i):not(.iconfont):not([class*="icon"]):not(code):not(pre):not(kbd):not(samp))';
        const fontEl = document.createElement('style');
        fontEl.id = `bubble-font-for-${chatId}`;
        fontEl.className = STYLE_TAG_CLASS;
        fontEl.textContent = `${FONT_SCOPE} { font-family: ${bubbleFontFamily} !important; }\n${FONT_CHILD} { font-family: ${bubbleFontFamily} !important; }`;
        document.head.appendChild(fontEl);
    }

    // A（Claude）模式不注入 PHONE 的自定义 CSS：两个模式的整页美化各管各的页面（字体已单独注入）
    if (isAClaudeUI()) {
        try { window.MiniPhone && window.MiniPhone.refreshFit && window.MiniPhone.refreshFit(); } catch (e) { /* ignore */ }
        return;
    }

    if (!enabled || !css) {
        try { window.MiniPhone && window.MiniPhone.refreshFit && window.MiniPhone.refreshFit(); } catch (e) { /* ignore */ }
        return;
    }

    // 处理模板变量 ({{char_avatar}}, {{user_avatar}} 等)
    // processTemplate 定义在 js/utils.js 中
    const processedCss = (typeof processTemplate === 'function' && chat && css) ? processTemplate(css, chat) : css;

    const styleElement = document.createElement('style');
    styleElement.id = `custom-bubble-style-for-${chatId}`;
    styleElement.className = STYLE_TAG_CLASS;

    styleElement.textContent = processedCss;

    document.head.appendChild(styleElement);

    // 底层头像兜底：自定义气泡 CSS 只能给头像加圆角/边框/阴影，不能替换或藏掉真实头像。
    // 头像本体由 chat_render.js 的 applyAvatarModeGuard 用行内 !important 锁住；
    // 这里用超高优先级样式关掉 .message-info 上的 ::before / ::after，防止主题画假头像盖在上面。
    const avatarGuardStyle = document.createElement('style');
    avatarGuardStyle.id = `custom-bubble-style-for-${chatId}-avatar-guard`;
    avatarGuardStyle.className = STYLE_TAG_CLASS;
    avatarGuardStyle.textContent = [
        'html body:not(#__mie_avatar_guard_b1__):not(#__mie_avatar_guard_b2__):not(#__mie_avatar_guard_b3__) #chat-room-screen #message-area .message-wrapper .message-info.mie-avatar-guard::before,',
        'html body:not(#__mie_avatar_guard_b1__):not(#__mie_avatar_guard_b2__):not(#__mie_avatar_guard_b3__) #chat-room-screen #message-area .message-wrapper .message-info.mie-avatar-guard::after {',
        '  content: none !important; display: none !important; width: 0 !important; height: 0 !important;',
        '  opacity: 0 !important; visibility: hidden !important; background: none !important;',
        '  border: 0 !important; box-shadow: none !important; transform: none !important;',
        '}'
    ].join('\n');
    document.head.appendChild(avatarGuardStyle);

    try { window.MiniPhone && window.MiniPhone.refreshFit && window.MiniPhone.refreshFit(); } catch (e) { /* ignore */ }
}

function updateBubbleCssPreview(previewContainer, css, useDefault, theme, darkOverride) {
    previewContainer.innerHTML = '';

    const sentBubble = document.createElement('div');
    sentBubble.className = 'message-bubble sent';
    sentBubble.textContent = '这是我方气泡。';
    sentBubble.style.alignSelf = 'flex-end';
    sentBubble.style.borderBottomRightRadius = '5px';

    const receivedBubble = document.createElement('div');
    receivedBubble.className = 'message-bubble received';
    receivedBubble.textContent = '这是对方气泡。';
    receivedBubble.style.alignSelf = 'flex-start';
    receivedBubble.style.borderBottomLeftRadius = '5px';

    [sentBubble, receivedBubble].forEach(bubble => {
        bubble.style.maxWidth = '70%';
        bubble.style.padding = '8px 12px';
        bubble.style.wordWrap = 'break-word';
        bubble.style.lineHeight = '1.4';
    });

    if (useDefault || !css) {
        sentBubble.style.backgroundColor = theme.sent.bg;
        sentBubble.style.color = theme.sent.text;
        sentBubble.style.borderRadius = '18px';
        sentBubble.style.borderBottomRightRadius = '5px';
        receivedBubble.style.backgroundColor = theme.received.bg;
        receivedBubble.style.color = theme.received.text;
        receivedBubble.style.borderRadius = '18px';
        receivedBubble.style.borderBottomLeftRadius = '5px';
    } else {
        // 用户 CSS 是完整样式表（可能不止气泡，还有图标/底栏等选择器），
        // 不能整段包进 #previewId{...} 的大括号里（会变成非法/无效嵌套导致预览失效）。
        // 改为 iframe 沙箱：CSS 原样注入，提供一个仿聊天室的小舞台
        // （#chat-room-screen + 气泡 + 底栏 mock），选择器像真实页面一样命中，且绝不污染设置页。
        let processedCss = css;
        try {
            if (typeof processTemplate === 'function' && typeof currentChatId !== 'undefined' && currentChatId) {
                const chat = (db.characters || []).find(c => c.id === currentChatId) || (db.groups || []).find(g => g.id === currentChatId);
                if (chat) processedCss = processTemplate(css, chat);
            }
        } catch (err) { /* 模板处理失败就用原文 */ }
        // 防 </style> 提前闭合把注入撕开
        const safeCss = String(processedCss).replace(/<\/(style|script)/gi, '<\\/$1');
        const mock = document.createElement('iframe');
        // allow-same-origin 仅为可访问性/预览读取；不给 allow-scripts，沙箱内脚本禁跑
        mock.setAttribute('sandbox', 'allow-same-origin');
        mock.style.cssText = 'width:100%;height:100%;min-height:110px;border:none;display:block;background:transparent;border-radius:12px;';
        mock.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
            /* 最小骨架：只给气泡定位用，背景一律透明 */
            html,body{height:100%;margin:0;padding:0;background:transparent;font-family:-apple-system,'PingFang SC',sans-serif;}
            #chat-room-screen{min-height:100%;box-sizing:border-box;padding:16px 14px;display:flex;flex-direction:column;justify-content:center;gap:10px;}
            .message-bubble-row{display:flex;width:100%;}
            .message-bubble-row.sent-row{justify-content:flex-end;}
            .message-bubble-row.received-row{justify-content:flex-start;}
            .message-bubble{max-width:70%;padding:8px 12px;border-radius:18px;word-wrap:break-word;line-height:1.4;font-size:calc(15px * var(--app-font-scale, 1));background:transparent;color:inherit;}
        </style><style>${safeCss}</style><style>
            /* 用户 CSS 之后兜底：预览里除气泡外的一切保持外层预览容器的原底色，不做任何背景替换 */
            html,body,#chat-room-screen{background:transparent !important;background-image:none !important;border:none !important;box-shadow:none !important;}
        </style></head><body${((typeof darkOverride === 'boolean') ? darkOverride : (typeof db !== 'undefined' && db && db.homeScreenMode && db.homeScreenMode !== 'day')) ? ' class="dark-mode"' : ''}>
        <div id="chat-room-screen">
            <div class="message-bubble-row received-row">
                <div class="message-bubble received">这是对方气泡。</div>
            </div>
            <div class="message-bubble-row sent-row">
                <div class="message-bubble sent">这是我方气泡。</div>
            </div>
        </div>
        </body></html>`;
        previewContainer.appendChild(mock);
    }
    if (!previewContainer.querySelector('iframe')) {
        previewContainer.appendChild(receivedBubble);
        previewContainer.appendChild(sentBubble);
    }
}

// 主屏幕逻辑
let currentPageIndex = 0;
let homeSortables = [];
let isHomeEditMode = false;
let homeClickMove = null;    // 点击式移动模式：null | 'apps' | 'widgets'（点「移动」按钮进入，免去长按拖动）
let homeMoveSelected = null; // 点击式移动：当前点选中的网格元素
let homePressTimer = null;
let lastHomeDragEndTime = 0;
let editModeEnterTime = 0;

/**
 * 初始分页计算算法：仅在迁移旧数据或初始化时使用
 * 将小组件按顺序填充到 4x6 的网格页面中，返回 ID 的二维数组
 */
function calculatePagesFromIds(ids, allItemsHtmlMap) {
    const PAGE_COLS = 4;
    const PAGE_ROWS = 6;
    let pages = [];
    let currentPageIds = [];
    let grid = Array(PAGE_ROWS).fill(null).map(() => Array(PAGE_COLS).fill(false));
    let currR = 0;
    let currC = 0;

    ids.forEach(id => {
        const html = allItemsHtmlMap[id];
        if (!html) return;
        
        let rows = 1, cols = 1;
        const match = html.match(/grid-item-(\d+)x(\d+)/);
        if (match) {
            rows = parseInt(match[1]);
            cols = parseInt(match[2]);
        }
        
        let placed = false;
        while (currR <= PAGE_ROWS - rows) {
            let canFit = true;
            if (currC + cols > PAGE_COLS) {
                canFit = false;
            } else {
                for (let i = 0; i < rows; i++) {
                    for (let j = 0; j < cols; j++) {
                        if (grid[currR + i][currC + j]) {
                            canFit = false;
                            break;
                        }
                    }
                    if (!canFit) break;
                }
            }

            if (canFit) {
                for (let i = 0; i < rows; i++) {
                    for (let j = 0; j < cols; j++) {
                        grid[currR + i][currC + j] = true;
                    }
                }
                currentPageIds.push(id);
                placed = true;
                currC += cols;
                if (currC >= PAGE_COLS) {
                    currC = 0;
                    currR++;
                }
                break;
            } else {
                currC++;
                if (currC >= PAGE_COLS) {
                    currC = 0;
                    currR++;
                }
            }
        }
        
        if (!placed) {
            pages.push(currentPageIds);
            currentPageIds = [id];
            grid = Array(PAGE_ROWS).fill(null).map(() => Array(PAGE_COLS).fill(false));
            currR = 0;
            currC = 0;
            if (rows <= PAGE_ROWS && cols <= PAGE_COLS) {
                for (let i = 0; i < rows; i++) {
                    for (let j = 0; j < cols; j++) {
                        grid[i][j] = true;
                    }
                }
                currC = cols;
                if (currC >= PAGE_COLS) {
                    currC = 0;
                    currR = 1;
                }
            }
        }
    });
    
    if (currentPageIds.length > 0) {
        pages.push(currentPageIds);
    }
    
    while (pages.length < 2) {
        pages.push([]);
    }
    
    return pages;
}

/* ===== 主屏点击式移动：4x6 网格格子 =====
   桌面默认是 CSS Grid 自动流式排布（按 DOM 顺序一行行填）。为了让「移动」时点任意空白格子
   都能把 APP/小组件落到那一格，给被移动的元素记一个「钉住位置」{r,c}（db.homeLayoutPins，
   按元素 id 记，页由它所在 homeLayoutPages 决定）。渲染时把钉住的格子写成 inline grid-row/column，
   其余元素仍按原顺序自动避开它流式排布；没钉住时和原来完全一样。 */
const HOME_GRID_ROWS = 6;
const HOME_GRID_COLS = 4;

function homeItemSpan(el) {
    const cls = (el && el.className) || '';
    const m = String(cls).match(/grid-item-(\d+)x(\d+)/);
    if (m) return { rows: parseInt(m[1], 10) || 1, cols: parseInt(m[2], 10) || 1 };
    return { rows: 1, cols: 1 };
}

function homeGetPins() {
    return (db.homeLayoutPins && typeof db.homeLayoutPins === 'object') ? db.homeLayoutPins : {};
}

// 模拟一页在「钉住位置 + 自动流式排布」下的占格情况；与浏览器 CSS Grid 的 auto-placement 规则一致
function homeSimulatePage(items, pins) {
    const R = HOME_GRID_ROWS, C = HOME_GRID_COLS;
    const occ = Array.from({ length: R }, () => Array(C).fill(false));
    const placed = {};
    const pinnedIds = new Set();
    // 1) 先放有明确位置（钉住）的元素（与 CSS Grid 规则一致：定位元素先占格）
    items.forEach(it => {
        const p = pins && pins[it.id];
        if (!p || !Number.isInteger(p.r) || !Number.isInteger(p.c)) return;
        const rows = it.rows || 1, cols = it.cols || 1;
        if (p.r < 0 || p.c < 0 || p.r + rows > R || p.c + cols > C) return;
        for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (occ[p.r + i][p.c + j]) return;
        for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) occ[p.r + i][p.c + j] = true;
        placed[it.id] = { r: p.r, c: p.c, pinned: true };
        pinnedIds.add(it.id);
    });
    // 2) 剩下的按顺序自动流式排（光标只前进不回退）
    let curR = 0, curC = 0;
    items.forEach(it => {
        if (pinnedIds.has(it.id)) return;
        const rows = it.rows || 1, cols = it.cols || 1;
        let r = curR, c = curC, pos = null;
        while (r < R) {
            if (c + cols > C) { r++; c = 0; continue; }
            let fits = r + rows <= R;
            for (let i = 0; i < rows && fits; i++) {
                for (let j = 0; j < cols; j++) {
                    if (occ[r + i][c + j]) { fits = false; break; }
                }
            }
            if (fits) { pos = { r, c }; break; }
            c++;
            if (c >= C) { c = 0; r++; }
        }
        if (!pos) { placed[it.id] = null; return; }
        for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) occ[pos.r + i][pos.c + j] = true;
        placed[it.id] = { r: pos.r, c: pos.c, pinned: false };
        curC = pos.c + cols;
        curR = pos.r;
        if (curC >= C) { curC = 0; curR++; }
    });
    return { occ, placed };
}

function homeGridItems(grid) {
    return Array.from(grid.children)
        .filter(el => el.hasAttribute('data-id'))
        .map(el => { const s = homeItemSpan(el); return { id: el.getAttribute('data-id'), rows: s.rows, cols: s.cols }; });
}

// 把合法的钉住位置写到元素 inline style（不合法/冲突的忽略，自动流回去）
function applyHomePinsToGrids() {
    const pins = homeGetPins();
    if (!Object.keys(pins).length) return;
    document.querySelectorAll('.home-grid-layout').forEach(grid => {
        const els = Array.from(grid.children).filter(el => el.hasAttribute('data-id'));
        const sim = homeSimulatePage(homeGridItems(grid), pins);
        els.forEach(el => {
            const id = el.getAttribute('data-id');
            const pl = sim.placed[id];
            const sp = homeItemSpan(el);
            if (pl && pl.pinned) {
                el.style.gridRow = `${pl.r + 1} / span ${sp.rows}`;
                el.style.gridColumn = `${pl.c + 1} / span ${sp.cols}`;
            } else {
                el.style.gridRow = '';
                el.style.gridColumn = '';
            }
        });
    });
}

function clearHomeMoveSlots() {
    document.querySelectorAll('.home-grid-layout > .home-move-slot').forEach(el => el.remove());
}

// 在每一页的空白格子画虚线框（点击即可把选中的 APP/小组件移到那一格）
function renderHomeMoveSlots() {
    clearHomeMoveSlots();
    if (!isHomeEditMode || !homeClickMove) return;
    const span = homeMoveSelected ? homeItemSpan(homeMoveSelected) : { rows: 1, cols: 1 };
    const pins = homeGetPins();
    document.querySelectorAll('.home-grid-layout').forEach((grid, pageIndex) => {
        const sim = homeSimulatePage(homeGridItems(grid), pins);
        for (let r = 0; r + span.rows <= HOME_GRID_ROWS; r++) {
            for (let c = 0; c + span.cols <= HOME_GRID_COLS; c++) {
                let free = true;
                for (let i = 0; i < span.rows && free; i++) {
                    for (let j = 0; j < span.cols; j++) {
                        if (sim.occ[r + i][c + j]) { free = false; break; }
                    }
                }
                if (!free) continue;
                const slot = document.createElement('div');
                slot.className = 'home-move-slot';
                slot.dataset.row = r;
                slot.dataset.col = c;
                slot.dataset.page = pageIndex;
                slot.style.gridRow = `${r + 1} / span ${span.rows}`;
                slot.style.gridColumn = `${c + 1} / span ${span.cols}`;
                grid.appendChild(slot);
            }
        }
    });
}

/* 桌面 App 启动统一入口：方块桌面的图标点击 + 桌面排法（垂丝/横渡/灯串/纸夹/散摞）都走这一份。
   以前两边各写各的 —— 排法里直接 switchScreen(target)，美化/知识库/日历/吃了么/商城/钱包/情侣空间
   这些要「先渲染/走专属 open」的 App 就漏了；后加 App 也只补了方块那边。现在统一在这儿接。 */
function launchHomeApp(target, opts) {
    if (!target) return;
    opts = opts || {};
    const microId = opts.microId || '';
    if (microId && window.MieAppStore && typeof window.MieAppStore.openFromIcon === 'function') {
        try { window.MieAppStore.openFromIcon(microId); return; } catch (e) { console.warn('[home] 打开微应用失败:', e); }
    }
    const safe = (fn) => { try { fn(); } catch (e) { console.warn('[home] 启动钩子失败:', target, e); } };
    if (target === 'world-book-screen') {
        safe(() => { if (typeof renderWorldBookList === 'function') renderWorldBookList(); });
        switchScreen(target);
    } else if (target === 'customize-screen') {
        safe(() => { if (typeof renderCustomizeForm === 'function') renderCustomizeForm(); });
        switchScreen(target);
    } else if (target === 'api-settings-screen') {
        switchScreen(target);
    } else if (target === 'knowledge-screen') {
        switchScreen(target);
        safe(() => { if (window.renderKnowledge) window.renderKnowledge(); });
    } else if (target === 'calendar-screen') {
        window._calReturnScreen = 'home-screen';
        switchScreen(target);
    } else if (target === 'have-you-eaten-screen') {
        if (window.FoodApp && typeof window.FoodApp.open === 'function') safe(() => window.FoodApp.open());
        else switchScreen(target);
    } else if (target === 'widget-market-screen') {
        safe(() => { if (typeof renderWidgetMarket === 'function') renderWidgetMarket(); });
        switchScreen(target);
    } else if (target === 'shop-screen') {
        if (typeof window.openShopScreen === 'function') safe(() => window.openShopScreen());
        else switchScreen(target);
    } else if (target === 'wallet-screen') {
        if (typeof window.openWalletScreen === 'function') safe(() => window.openWalletScreen());
        else switchScreen(target);
    } else if (target === 'couple-space') {
        if (window.CoupleSpace && typeof window.CoupleSpace.open === 'function') safe(() => window.CoupleSpace.open());
        else safe(() => { if (typeof showToast === 'function') showToast('情侣空间暂时打不开'); });
    } else if (target === 'petx') {
        safe(() => { if (window.APetX && typeof window.APetX.open === 'function') window.APetX.open(); });
    } else {
        switchScreen(target);
    }
}
window.launchHomeApp = launchHomeApp;

function setupHomeScreen() {    currentPageIndex = 0;
    // 一次性清理残留的「爱疯锁屏时间4×2」白色时间组件实例：
    // 旧包删除时写盘失败（DataCloneError）导致刷新后反复复活；模板本身仍保留在「我的组件」里，需要时可手动重新添加。
    try {
        const CLOCK_CLEAN_KEY = 'mie_cleanup_clock_widget_v1';
        if (!localStorage.getItem(CLOCK_CLEAN_KEY) && Array.isArray(db.addedWidgets) && Array.isArray(db.widgetTemplates)) {
            const clockTplIds = new Set(db.widgetTemplates.filter(t => t && (t.id === 'mie-0452ae6f' || /爱疯锁屏时间/.test(t.name || ''))).map(t => t.id));
            const removedIds = clockTplIds.size ? db.addedWidgets.filter(w => w && clockTplIds.has(w.templateId)).map(w => w.id) : [];
            if (removedIds.length) {
                db.addedWidgets = db.addedWidgets.filter(w => !removedIds.includes(w.id));
                if (Array.isArray(db.homeLayoutPages)) {
                    db.homeLayoutPages = db.homeLayoutPages.map(page => (page || []).filter(id => !removedIds.includes(id))).filter(page => page.length > 0);
                    if (db.homeLayoutPages.length === 0) db.homeLayoutPages = [[]];
                }
                if (Array.isArray(db.homeLayoutOrder)) {
                    db.homeLayoutOrder = db.homeLayoutOrder.filter(id => !removedIds.includes(id));
                }
                if (db.homeLayoutPins && typeof db.homeLayoutPins === 'object') {
                    removedIds.forEach(id => delete db.homeLayoutPins[id]);
                }
                const markDone = () => { try { localStorage.setItem(CLOCK_CLEAN_KEY, '1'); } catch (e) { } };
                if (typeof persistGlobalKeysNow === 'function' && typeof dexieDB !== 'undefined' && dexieDB) {
                    persistGlobalKeysNow(['addedWidgets', 'homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins'])
                        .then(ok => { if (ok !== false) markDone(); })
                        .catch(() => { });
                } else {
                    try { if (typeof saveData === 'function') saveData(); } catch (e) { }
                    markDone();
                }
            } else {
                try { localStorage.setItem(CLOCK_CLEAN_KEY, '1'); } catch (e) { }
            }
        }
    } catch (e) { console.warn('[home] 清理锁屏时间组件失败:', e); }

    /* 主屏实际用到的图标 id 自动收集：美化 App 的自定义图标页直接读这份清单，
       以后新增桌面 App 只要在这里用 getIcon('xxx-screen') 就会自动出现，不用再手工补名单 */
    const usedHomeIconIds = [];
    const getIcon = (id) => {
        if (defaultIcons[id] && !usedHomeIconIds.includes(id)) usedHomeIconIds.push(id);
        return db.customIcons[id] || defaultIcons[id].url;
    };
    // 防叠绑定：homeScreen 元素本身不随重渲更换，setupHomeScreen 每跑一次这里 addEventListener 就叠一层，
    // 一次点击会被处理 N 次（点击式移动下表现为选中即被搬走）。先卸旧再绑新。
    const hsBind = (type, fn, opts) => {
        homeScreen.__hsHandlers = homeScreen.__hsHandlers || {};
        const prev = homeScreen.__hsHandlers[type];
        if (prev) homeScreen.removeEventListener(type, prev, opts);
        homeScreen.__hsHandlers[type] = fn;
        homeScreen.addEventListener(type, fn, opts);
    };
    if (!db.insWidgetSettings) {
        db.insWidgetSettings = {
            avatar1: 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg',
            bubble1: '„- ω -„',
            avatar2: 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg',
            bubble2: 'ｷ...✩'
        };
    }
    const insWidget = db.insWidgetSettings;

    // 定义所有可用的组件和应用
    const allItems = {
        'app-have-you-eaten': `<div class="grid-item-1x1" data-id="app-have-you-eaten"><a href="#" class="app-icon" data-target="have-you-eaten-screen"><img src="${getIcon('have-you-eaten-screen')}" alt="吃了么" class="icon-img"><span class="app-name">${defaultIcons['have-you-eaten-screen'].name}</span></a></div>`,
        'app-chat': `<div class="grid-item-1x1" data-id="app-chat"><a href="#" class="app-icon" data-target="chat-list-screen"><img src="${getIcon('chat-list-screen')}" alt="微信" class="icon-img"><span class="app-name">${defaultIcons['chat-list-screen'].name}</span></a></div>`,
        'app-douyin': `<div class="grid-item-1x1" data-id="app-douyin"><a href="#" class="app-icon" data-target="douyin-screen"><img src="${getIcon('douyin-screen')}" alt="抖音" class="icon-img"><span class="app-name">抖音</span></a></div>`,
        'app-api': `<div class="grid-item-1x1" data-id="app-api"><a href="#" class="app-icon" data-target="instagram-screen"><img src="${getIcon('instagram-screen')}" alt="instagram" class="icon-img"><span class="app-name">instagram</span></a></div>`,
                'app-worldbook': `<div class="grid-item-1x1" data-id="app-worldbook"><a href="#" class="app-icon" data-target="world-book-screen"><img src="${getIcon('world-book-screen')}" alt="World Book" class="icon-img"><span class="app-name">${defaultIcons['world-book-screen'].name}</span></a></div>`,
        /* 预设 App：提示词预设独立页（从聊天设置里抽出来） */
        'app-preset': `<div class="grid-item-1x1" data-id="app-preset"><a href="#" class="app-icon" data-target="preset-app-screen"><img src="${getIcon('preset-app-screen')}" alt="预设" class="icon-img"><span class="app-name">预设</span></a></div>`,
        /* 炼金术 App：正则 / HTML 模板（把 AI 输出的标记块渲染成卡片） */
        'app-alchemy': `<div class="grid-item-1x1" data-id="app-alchemy"><a href="#" class="app-icon" data-target="alchemy-screen"><img src="${getIcon('alchemy-screen')}" alt="炼金术" class="icon-img"><span class="app-name">炼金术</span></a></div>`,
        'app-customize': `<div class="grid-item-1x1" data-id="app-customize"><a href="#" class="app-icon" data-target="customize-screen"><img src="${getIcon('customize-screen')}" alt="Customize" class="icon-img"><span class="app-name">${defaultIcons['customize-screen'].name}</span></a></div>`,
        'app-tutorial': `<div class="grid-item-1x1" data-id="app-tutorial"><a href="#" class="app-icon" data-target="mailbox-screen"><img src="${getIcon('mailbox-screen')}" alt="信箱" class="icon-img"><span class="app-name">${defaultIcons['mailbox-screen'].name}</span></a></div>`,
                'app-games': `<div class="grid-item-1x1" data-id="app-games"><a href="#" class="app-icon" data-target="game-lobby-screen"><img src="${getIcon('game-lobby-screen')}" alt="Steam" class="icon-img"><span class="app-name">${defaultIcons['game-lobby-screen'].name}</span></a></div>`,
        'app-widget-market': `<div class="grid-item-1x1" data-id="app-widget-market"><a href="#" class="app-icon" data-target="widget-market-screen"><img src="${getIcon('widget-market-screen')}" alt="小组件" class="icon-img"><span class="app-name">小组件</span></a></div>`,
                'app-placeholder': `<div class="grid-item-1x1" data-id="app-placeholder"><a href="#" class="app-icon" data-target="wallet-screen" onclick="openWalletScreen(); return false;"><img src="${getIcon('placeholder-app')}" alt="钱包" class="icon-img"><span class="app-name">${defaultIcons['placeholder-app'].name}</span></a></div>`,
        'app-x': `<div class="grid-item-1x1" data-id="app-x"><a href="#" class="app-icon" data-target="x-social-screen"><img src="${getIcon('x-social-screen')}" alt="X" class="icon-img"><span class="app-name">推特</span></a></div>`,
        'app-knowledge': `<div class="grid-item-1x1" data-id="app-knowledge"><a href="#" class="app-icon" data-target="knowledge-screen"><img src="${getIcon('knowledge-screen')}" alt="知识库" class="icon-img"><span class="app-name">知识库</span></a></div>`,
        'app-calendar': `<div class="grid-item-1x1" data-id="app-calendar"><a href="#" class="app-icon" data-target="calendar-screen"><img src="${getIcon('calendar-screen')}" alt="日历" class="icon-img"><span class="app-name">${defaultIcons['calendar-screen'].name}</span></a></div>`,
        /* App Store：导入/管理/运行糯叽机格式微应用（动态安装的微应用也由 MieAppStore 追加到 allItems） */
        'app-store': `<div class="grid-item-1x1" data-id="app-store"><a href="#" class="app-icon" data-target="app-store-screen"><img src="${getIcon('app-store-screen')}" alt="App Store" class="icon-img"><span class="app-name">${defaultIcons['app-store-screen'].name}</span></a></div>`,
        'app-shop': `<div class="grid-item-1x1" data-id="app-shop"><a href="#" class="app-icon" data-target="shop-screen" onclick="openShopScreen(); return false;"><img src="${getIcon('shop-screen')}" alt="商城" class="icon-img"><span class="app-name">${defaultIcons['shop-screen'].name}</span></a></div>`,
        'app-xiaohongshu': `<div class="grid-item-1x1" data-id="app-xiaohongshu"><a href="#" class="app-icon" data-target="xiaohongshu-screen"><img src="${getIcon('xiaohongshu-screen')}" alt="小红书" class="icon-img"><span class="app-name">${defaultIcons['xiaohongshu-screen'].name}</span></a></div>`,
        'app-jili': `<div class="grid-item-1x1" data-id="app-jili"><a href="#" class="app-icon" data-target="jili-screen"><img src="${getIcon('jili-screen')}" alt="叽哩叽哩" class="icon-img"><span class="app-name">${defaultIcons['jili-screen'].name}</span></a></div>`,
                'app-tongye': `<div class="grid-item-1x1" data-id="app-tongye"><a href="#" class="app-icon" data-target="tongye-screen"><img src="${getIcon('tongye-screen')}" alt="同页" class="icon-img"><span class="app-name">${defaultIcons['tongye-screen'].name}</span></a></div>`,
        'app-diary': `<div class="grid-item-1x1" data-id="app-diary"><a href="#" class="app-icon" data-target="diary-screen"><img src="${getIcon('diary-screen')}" alt="日记" class="icon-img"><span class="app-name">${defaultIcons['diary-screen'].name}</span></a></div>`,
        'app-memory': `<div class="grid-item-1x1" data-id="app-memory"><a href="#" class="app-icon" data-target="memory-screen"><img src="${getIcon('memory-screen')}" alt="记忆" class="icon-img"><span class="app-name">${defaultIcons['memory-screen'].name}</span></a></div>`,
        'app-tmoment': `<div class="grid-item-1x1" data-id="app-tmoment"><a href="#" class="app-icon" data-target="tmoment-screen"><img src="${getIcon('tmoment-screen')}" alt="此时此刻" class="icon-img"><span class="app-name">${defaultIcons['tmoment-screen'].name}</span></a></div>`,
        /* 桌宠 App：点击打开现有桌宠页面（#a-petx-page，由 a_petx.js 构建） */
        'app-petx': `<div class="grid-item-1x1" data-id="app-petx"><a href="#" class="app-icon" data-target="petx"><img src="${getIcon('petx-screen')}" alt="桌宠" class="icon-img"><span class="app-name">桌宠</span></a></div>`,
        /* 情侣空间 App：点击打开情侣空间页（无独立 screen，走 onclick） */
        'app-couple-space': `<div class="grid-item-1x1" data-id="app-couple-space"><a href="#" class="app-icon" data-arrange="couple-space" onclick="if(window.CoupleSpace&&CoupleSpace.open){CoupleSpace.open();}return false;"><img src="${getIcon('couple-space-screen')}" alt="情侣空间" class="icon-img"><span class="app-name">情侣空间</span></a></div>`
    };
    // C 模式（微信界面）的「发现」页要列同一份桌面 APP，模板在这里挂出去给它解析
    window.__homeAppItems = allItems;
    // 底部状态栏 3 个图标（设置/夜间/存储）也支持自定义，补进清单末尾
    ['day-mode-btn', 'night-mode-btn', 'storage-analysis-screen'].forEach(id => {
        if (defaultIcons[id] && !usedHomeIconIds.includes(id)) usedHomeIconIds.push(id);
    });
    window.__homeAppIconOrder = usedHomeIconIds.slice();

    // 收集需要执行的 JS 代码
    const widgetScripts = [];

    // 注入自定义小组件
    if (db.addedWidgets && db.widgetTemplates) {
        // 渲染前确保模板 CSS 已注入：否则小组件会以裸文本显示（乱码）
        if (typeof window.injectWidgetTemplateStyles === 'function') window.injectWidgetTemplateStyles();
        db.addedWidgets.forEach(instance => {
            const template = db.widgetTemplates.find(t => t.id === instance.templateId);
            if (template) {
                // 修复：必须替换 {{id}} 占位符，否则 HTML 无法匹配注入的 CSS 选择器
                let html = template.html.replace(/{{id}}/g, template.id);
                // 替换变量
                const vars = { ...template.defaultVars, ...instance.vars };
                for (const [key, value] of Object.entries(vars)) {
                    html = html.replace(new RegExp(`{{${key}}}`, 'g'), value);
                }
                
                // 收集 JS 代码
                if (template.js) {
                    let jsCode = template.js.replace(/{{id}}/g, template.id);
                    for (const [key, value] of Object.entries(vars)) {
                        jsCode = jsCode.replace(new RegExp(`{{${key}}}`, 'g'), value);
                    }
                    widgetScripts.push({ id: instance.id, code: jsCode });
                }
                
                // 转换尺寸类名（template.size 是「宽x高」，grid-item 类名是「行x列」）
                let sizeClass = `grid-item-${template.size}`;
                const __sizeClassMap = { '4x2': 'grid-item-2x4', '4x1': 'grid-item-1x4', '2x1': 'grid-item-1x2', '1x2': 'grid-item-2x1', '2x4': 'grid-item-4x2', '4x6': 'grid-item-6x4' };
                if (__sizeClassMap[template.size]) sizeClass = __sizeClassMap[template.size];
                
                allItems[instance.id] = `
                    <div class="${sizeClass}" data-id="${instance.id}">
                        <div class="custom-widget-container" style="width:100%; height:100%; position:relative;">
                            ${html}
                            <button class="delete-widget-btn" data-id="${instance.id}" style="display:none; position:absolute; top:-5px; right:-5px; background:#ff3b30; color:white; border:none; border-radius:50%; width:24px; height:24px; cursor:pointer; z-index:10; align-items:center; justify-content:center; font-size:calc(14px * var(--app-font-scale, 1));">×</button>
                        </div>
                    </div>`;
            }
        });
    }

    // App Store 安装的微应用：动态挂进主屏（每个已安装应用一个图标）
    try {
        if (window.MieAppStore && typeof window.MieAppStore.getHomeItems === 'function') {
            const microItems = window.MieAppStore.getHomeItems() || {};
            Object.keys(microItems).forEach(id => { if (!allItems[id]) allItems[id] = microItems[id]; });
        }
    } catch (e) { console.warn('[home] 加载微应用图标失败:', e); }

    // 确保所有项目都在 allItems 中，并处理新添加的项目
    const allItemIds = Object.keys(allItems);
    
    // 数据结构迁移与初始化
    if (!db.homeLayoutPages) {
        const order = db.homeLayoutOrder || ['app-chat', 'app-douyin', 'app-api', 'app-worldbook', 'app-customize', 'app-tutorial', 'app-widget-market', 'app-calendar', 'app-shop', 'app-xiaohongshu', 'app-jili', 'app-tongye', 'app-memory', 'app-have-you-eaten', 'app-placeholder'];
        db.homeLayoutPages = calculatePagesFromIds(order, allItems);
        saveData();
    }

    // 检查是否有新添加但未在分页中的项目
    // 清掉旧数据里残留的檐廊 App（app-engawa）位置
    if (db.homeLayoutPages.some(page => Array.isArray(page) && page.includes('app-engawa'))) {
        db.homeLayoutPages = db.homeLayoutPages.map(page => (page || []).filter(id => id !== 'app-engawa'));
        saveData();
    }

    // 清掉旧数据里残留的单词本 App（app-vocab，App 已移除）
    let cleanedVocabApp = false;
    if (Array.isArray(db.homeLayoutPages) && db.homeLayoutPages.some(page => Array.isArray(page) && page.includes('app-vocab'))) {
        db.homeLayoutPages = db.homeLayoutPages.map(page => (page || []).filter(id => id !== 'app-vocab'));
        cleanedVocabApp = true;
    }
    if (Array.isArray(db.homeLayoutOrder) && db.homeLayoutOrder.includes('app-vocab')) {
        db.homeLayoutOrder = db.homeLayoutOrder.filter(id => id !== 'app-vocab');
        cleanedVocabApp = true;
    }
    if (db.homeLayoutPins && typeof db.homeLayoutPins === 'object' && db.homeLayoutPins['app-vocab']) {
        delete db.homeLayoutPins['app-vocab'];
        cleanedVocabApp = true;
    }
    if (db.customIcons && typeof db.customIcons === 'object' && db.customIcons['vocab-book-screen']) {
        delete db.customIcons['vocab-book-screen'];
        cleanedVocabApp = true;
    }
    if (cleanedVocabApp) saveData();

    // 清掉旧数据里残留的藏宝地图 App（app-treasure-map）位置、图标和独立服务地址（App 已移除）
    let cleanedTreasureMap = false;
    if (Array.isArray(db.homeLayoutPages) && db.homeLayoutPages.some(page => Array.isArray(page) && page.includes('app-treasure-map'))) {
        db.homeLayoutPages = db.homeLayoutPages.map(page => (page || []).filter(id => id !== 'app-treasure-map'));
        cleanedTreasureMap = true;
    }
    if (Array.isArray(db.homeLayoutOrder) && db.homeLayoutOrder.includes('app-treasure-map')) {
        db.homeLayoutOrder = db.homeLayoutOrder.filter(id => id !== 'app-treasure-map');
        cleanedTreasureMap = true;
    }
    if (db.homeLayoutPins && typeof db.homeLayoutPins === 'object' && db.homeLayoutPins['app-treasure-map']) {
        delete db.homeLayoutPins['app-treasure-map'];
        cleanedTreasureMap = true;
    }
    if (db.customIcons && typeof db.customIcons === 'object' && db.customIcons['treasure-map-screen']) {
        delete db.customIcons['treasure-map-screen'];
        cleanedTreasureMap = true;
    }
    try { localStorage.removeItem('mie_treasure_map_url'); } catch (e) { }
    if (cleanedTreasureMap) {
        if (typeof persistGlobalKeysNow === 'function') {
            persistGlobalKeysNow(['homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins', 'customIcons']).catch(() => {});
        } else {
            saveData();
        }
    }

    // 清掉旧数据里残留的控制台 App（app-console）位置、图标（App 已移除）
    let cleanedConsoleApp = false;
    if (Array.isArray(db.homeLayoutPages) && db.homeLayoutPages.some(page => Array.isArray(page) && page.includes('app-console'))) {
        db.homeLayoutPages = db.homeLayoutPages.map(page => (page || []).filter(id => id !== 'app-console'));
        cleanedConsoleApp = true;
    }
    if (Array.isArray(db.homeLayoutOrder) && db.homeLayoutOrder.includes('app-console')) {
        db.homeLayoutOrder = db.homeLayoutOrder.filter(id => id !== 'app-console');
        cleanedConsoleApp = true;
    }
    if (db.homeLayoutPins && typeof db.homeLayoutPins === 'object' && db.homeLayoutPins['app-console']) {
        delete db.homeLayoutPins['app-console'];
        cleanedConsoleApp = true;
    }
    if (db.customIcons && typeof db.customIcons === 'object' && db.customIcons['console-screen']) {
        delete db.customIcons['console-screen'];
        cleanedConsoleApp = true;
    }
    try { localStorage.removeItem('console_theme'); } catch (e) { }
    if (cleanedConsoleApp) {
        if (typeof persistGlobalKeysNow === 'function') {
            persistGlobalKeysNow(['homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins', 'customIcons']).catch(() => {});
        } else {
            saveData();
        }
    }

    // 清掉旧数据里残留的阅读器（app-reader）与网易云音乐（app-radio）位置、图标（App 已移除）
    let cleanedReaderRadio = false;
    ['app-reader', 'app-radio'].forEach(function (rid) {
        if (Array.isArray(db.homeLayoutPages) && db.homeLayoutPages.some(page => Array.isArray(page) && page.includes(rid))) {
            db.homeLayoutPages = db.homeLayoutPages.map(page => (page || []).filter(id => id !== rid));
            cleanedReaderRadio = true;
        }
        if (Array.isArray(db.homeLayoutOrder) && db.homeLayoutOrder.includes(rid)) {
            db.homeLayoutOrder = db.homeLayoutOrder.filter(id => id !== rid);
            cleanedReaderRadio = true;
        }
        if (db.homeLayoutPins && typeof db.homeLayoutPins === 'object' && db.homeLayoutPins[rid]) {
            delete db.homeLayoutPins[rid];
            cleanedReaderRadio = true;
        }
    });
    ['reader-bookshelf-screen', 'radio-screen'].forEach(function (sid) {
        if (db.customIcons && typeof db.customIcons === 'object' && db.customIcons[sid]) {
            delete db.customIcons[sid];
            cleanedReaderRadio = true;
        }
    });
    if (cleanedReaderRadio) {
        if (typeof persistGlobalKeysNow === 'function') {
            persistGlobalKeysNow(['homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins', 'customIcons']).catch(() => {});
        } else {
            saveData();
        }
    }

    // 预设 App：插到「世界书」右边（同为提示词类），只执行一次，之后存于 homeLayoutPages
    if (allItems['app-preset'] && !db.homeLayoutPages.flat().includes('app-preset')) {
        let placed = false;
        for (let p = 0; p < db.homeLayoutPages.length && !placed; p++) {
            const idx = db.homeLayoutPages[p].indexOf('app-worldbook');
            if (idx >= 0) {
                db.homeLayoutPages[p].splice(idx + 1, 0, 'app-preset');
                placed = true;
            }
        }
        if (!placed) {
            if (!db.homeLayoutPages[0]) db.homeLayoutPages[0] = [];
            db.homeLayoutPages[0].push('app-preset');
        }
        saveData();
    }

    if (allItems['app-alchemy'] && !db.homeLayoutPages.flat().includes('app-alchemy')) {
        let placed = false;
        for (let p = 0; p < db.homeLayoutPages.length && !placed; p++) {
            const idx = db.homeLayoutPages[p].indexOf('app-preset');
            if (idx >= 0) {
                db.homeLayoutPages[p].splice(idx + 1, 0, 'app-alchemy');
                placed = true;
            }
        }
        if (!placed) {
            if (!db.homeLayoutPages[0]) db.homeLayoutPages[0] = [];
            db.homeLayoutPages[0].push('app-alchemy');
        }
        saveData();
    }

    // 记忆 App：插到「日记」右边，只执行一次，之后存于 homeLayoutPages
    if (allItems['app-memory'] && !db.homeLayoutPages.flat().includes('app-memory')) {
        let placed = false;
        for (let p = 0; p < db.homeLayoutPages.length && !placed; p++) {
            const idx = db.homeLayoutPages[p].indexOf('app-diary');
            if (idx >= 0) {
                db.homeLayoutPages[p].splice(idx + 1, 0, 'app-memory');
                placed = true;
            }
        }
        if (!placed) {
            if (!db.homeLayoutPages[0]) db.homeLayoutPages[0] = [];
            db.homeLayoutPages[0].push('app-memory');
        }
        saveData();
    }

    const existingIds = new Set(db.homeLayoutPages.flat());
    let hasNewItems = false;
    allItemIds.forEach(id => {
        if (!existingIds.has(id)) {
            // 将新项目添加到第一页，溢出逻辑会自动处理
            if (!db.homeLayoutPages[0]) db.homeLayoutPages[0] = [];
            db.homeLayoutPages[0].push(id);
            hasNewItems = true;
        }
    });

    let pagesChanged = false;
    // 先清理空页面
    const originalLength = db.homeLayoutPages.length;
    db.homeLayoutPages = db.homeLayoutPages.filter(page => page.length > 0);
    if (db.homeLayoutPages.length === 0) {
        db.homeLayoutPages = [[]];
    }
    if (db.homeLayoutPages.length !== originalLength) {
        pagesChanged = true;
    }

    // 溢出处理逻辑：如果某一页超过 6 行，将多余的组件推送到下一页
    for (let p = 0; p < db.homeLayoutPages.length; p++) {
        let pageIds = db.homeLayoutPages[p];
        let validIds = [];
        let overflowIds = [];
        
        let grid = Array(6).fill(null).map(() => Array(4).fill(false));
        let currR = 0, currC = 0;
        let overflowStarted = false;
        
        for (let id of pageIds) {
            if (overflowStarted) {
                overflowIds.push(id);
                continue;
            }
            
            const html = allItems[id];
            if (!html) continue;
            let rows = 1, cols = 1;
            const match = html.match(/grid-item-(\d+)x(\d+)/);
            if (match) { rows = parseInt(match[1]); cols = parseInt(match[2]); }
            
            let placed = false;
            while (currR <= 6 - rows) {
                let canFit = true;
                if (currC + cols > 4) canFit = false;
                else {
                    for (let i=0; i<rows; i++) for (let j=0; j<cols; j++) if (grid[currR+i][currC+j]) canFit = false;
                }
                if (canFit) {
                    for (let i=0; i<rows; i++) for (let j=0; j<cols; j++) grid[currR+i][currC+j] = true;
                    validIds.push(id);
                    placed = true;
                    currC += cols;
                    if (currC >= 4) { currC = 0; currR++; }
                    break;
                } else {
                    currC++;
                    if (currC >= 4) { currC = 0; currR++; }
                }
            }
            
            if (!placed) {
                overflowStarted = true;
                overflowIds.push(id);
            }
        }
        
        if (overflowIds.length > 0) {
            db.homeLayoutPages[p] = validIds;
            if (p + 1 >= db.homeLayoutPages.length) {
                db.homeLayoutPages.push([]);
            }
            // 将溢出项插入到下一页的最前面
            db.homeLayoutPages[p+1] = [...overflowIds, ...db.homeLayoutPages[p+1]];
            pagesChanged = true;
        }
    }
    
    // 再次清理可能产生的空页面
    const afterOverflowLength = db.homeLayoutPages.length;
    db.homeLayoutPages = db.homeLayoutPages.filter(page => page.length > 0);
    if (db.homeLayoutPages.length === 0) {
        db.homeLayoutPages = [[]];
    }
    if (db.homeLayoutPages.length !== afterOverflowLength) {
        pagesChanged = true;
    }
    
    if (pagesChanged || hasNewItems) saveData();

    // ── 桌面排法（lianhuan 移植）：非方块模式交给 HomeArrange 渲染画布 ──
    if ((db.homeArrange || 'grid') !== 'grid' && window.HomeArrange) {
        // 排法里的 App 清单：先按用户自己桌面的排布顺序（首页 → 后面各页）取，没排进去的再补上，
        // 保证方块桌面里有的 App（包括后加的知识库/日历/小红书/商城/情侣空间…）在排法里一个不少；
        // 一页放不下由 HomeArrange 自己分页。App Store 装的微应用要带 appId（microapp::appId）；
        // 情侣空间这类没有独立 screen 的（只写了 onclick）走 data-arrange 标记，由 launchHomeApp 统一打开。
        const arrangeApps = [];
        const arrangedSeen = new Set();
        const pushArrangeApp = (id) => {
            if (arrangedSeen.has(id)) return;
            const h = allItems[id];
            if (!h) return;
            const nm = h.match(/<span class="app-name">([^<]*)<\/span>/) || h.match(/alt="([^"]+)"/);
            if (!nm) return;
            const micro = h.match(/data-microapp-id="([^"]+)"/);
            const tm = h.match(/data-target="([^"]+)"/);
            const ar = h.match(/data-arrange="([^"]+)"/);
            let target = '';
            if (micro && micro[1]) target = 'microapp::' + micro[1];
            else if (tm && tm[1]) target = tm[1];
            else if (ar && ar[1]) target = ar[1];
            if (!target) return;
            arrangedSeen.add(id);
            arrangeApps.push({ name: nm[1], target: target });
        };
        if (Array.isArray(db.homeLayoutPages)) db.homeLayoutPages.forEach(page => (page || []).forEach(pushArrangeApp));
        allItemIds.forEach(pushArrangeApp);
        window.HomeArrange.setup(homeScreen, arrangeApps);
        updateClock();
        applyWallpaper(db.wallpaper);
        return;
    }

    // 生成 HTML
    let swiperHtml = '';
    let indicatorHtml = '';
    
    db.homeLayoutPages.forEach((pageIds, index) => {
        let pageHtml = pageIds.map(id => allItems[id] || '').join('');
        swiperHtml += `
        <div class="home-screen-page">
            <div class="home-grid-layout" id="home-grid-layout-${index + 1}" style="min-height: 500px;">
                ${pageHtml}
            </div>
        </div>`;
        indicatorHtml += `<span class="dot ${index === 0 ? 'active' : ''}"></span>`;
    });

    const homeScreenHTML = `
    <div class="home-screen-swiper" id="home-screen-swiper">
        ${swiperHtml}
    </div>
    <div class="page-indicator">
        ${indicatorHtml}
    </div>
    <div class="dock-container">
        <div class="dock dock-normal">
            <a href="#" class="app-icon" id="day-mode-btn" data-target="api-settings-screen" title="设置"><img src="${getIcon('day-mode-btn')}" alt="设置" class="icon-img"></a>
            <a href="#" class="app-icon" id="night-mode-btn"><img src="${getIcon('night-mode-btn')}" alt="夜间" class="icon-img"></a>
            <a href="#" class="app-icon" data-target="storage-analysis-screen"><img src="${getIcon('storage-analysis-screen')}" alt="存储" class="icon-img"></a>
        </div>
        <div class="dock dock-edit" style="display: none;">
            <a href="#" class="app-icon" id="move-widgets-btn" title="移动">
                <div class="icon-img" style="background: rgba(255,255,255,0.8); display: flex; align-items: center; justify-content: center; border-radius: 15px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
                    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 9 2 12 5 15"></polyline><polyline points="9 5 12 2 15 5"></polyline><polyline points="15 19 12 22 9 19"></polyline><polyline points="19 9 22 12 19 15"></polyline><line x1="2" y1="12" x2="22" y2="12"></line><line x1="12" y1="2" x2="12" y2="22"></line></svg>
                </div>
            </a>
            <a href="#" class="app-icon" id="add-widget-btn">
                <div class="icon-img" style="background: rgba(255,255,255,0.8); display: flex; align-items: center; justify-content: center; border-radius: 15px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
                    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                </div>
            </a>
            <a href="#" class="app-icon" id="finish-edit-btn">
                <div class="icon-img" style="background: rgba(255,255,255,0.8); display: flex; align-items: center; justify-content: center; border-radius: 15px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
                    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                </div>
            </a>
        </div>
    </div>`;

    
    homeScreen.innerHTML = homeScreenHTML;
    applyHomePinsToGrids();

    // 执行收集到的小组件 JS 代码
    // 先清理旧的脚本标签，并顺手关掉旧小组件开过的定时器（谁开的循环谁负责关，避免组件删了闹钟还在转）
    document.querySelectorAll('.widget-dynamic-script').forEach(el => el.remove());
    try {
        const __wtOld = window.__mieWidgetTimers || {};
        Object.keys(__wtOld).forEach(wid => {
            (__wtOld[wid] || []).forEach(pair => {
                try { if (pair[0] === 't') clearTimeout(pair[1]); else clearInterval(pair[1]); } catch (e) { /* 忽略 */ }
            });
        });
    } catch (e) { /* 忽略 */ }
    window.__mieWidgetTimers = {};
    widgetScripts.forEach(scriptData => {
        // 语法预检：语法坏掉的旧小组件代码（变量替换后可能产生非法 token）
        // 不再注入执行 —— 否则解析错误会以 Uncaught 冒到启动错误钩子上，
        // 每次刷新都糊一张「启动出错」到加载页。只跳过坏组件并在控制台记录。
        try {
            new Function(scriptData.code);
        } catch (e) {
            console.error(`小组件 ${scriptData.id} 的代码存在语法错误，已跳过执行：`, e);
            return;
        }
        try {
            const scriptEl = document.createElement('script');
            scriptEl.className = 'widget-dynamic-script';
            scriptEl.setAttribute('data-widget-id', scriptData.id);
            // 使用 IIFE 包装，避免变量污染全局作用域；顺带把组件里开的定时器记在它自己名下，桌面重画/组件删除时统一关掉
            const widKey = JSON.stringify(String(scriptData.id));
            scriptEl.textContent = `(function() { 
var __mieIds = [];
window.__mieWidgetTimers = window.__mieWidgetTimers || {};
window.__mieWidgetTimers[${widKey}] = __mieIds;
var setInterval = function(fn, ms) { var id = window.setInterval(fn, ms); __mieIds.push(['i', id]); return id; };
var setTimeout = function(fn, ms) { var id = window.setTimeout(fn, ms); __mieIds.push(['t', id]); return id; };
${scriptData.code}
 })();`;
            document.body.appendChild(scriptEl);
        } catch (e) {
            console.error(`Error executing script for widget ${scriptData.id}:`, e);
        }
    });

    // 拦截长按菜单，防止与编辑模式冲突
    hsBind('contextmenu', (e) => {
        // 如果长按的是可编辑元素（如签名档），则允许弹出系统菜单
        if (e.target.closest('[contenteditable="true"]')) {
            return;
        }
        // 否则阻止默认菜单弹出，确保顺利进入编辑模式
        e.preventDefault();
        // 右键（PC）/系统长按菜单（Android）落在桌面空白或图标上时，直接进入编辑模式
        if (!isHomeEditMode && !e.target.closest('.dock-container, .delete-widget-btn, .modal-overlay, .widget-add-modal')) {
            enterHomeEditMode();
        }
    }, true); // 捕获阶段，防止小组件内部拦截

    // 禁用 App 图标（锚点）的原生拖拽/预览，否则编辑模式下图标无法被 Sortable 拖动
    hsBind('dragstart', (e) => e.preventDefault());

    // iOS/安卓 可靠长按（捕获阶段注册，防止小组件内部 stopPropagation 吞事件）
    // 长按 桌面空白处 或 组件/APP 图标 均可进入编辑模式
    let hpTimer = null, hpX = 0, hpY = 0;
    const hpBlocked = (e) => !!e.target.closest('.dock-container, [contenteditable="true"], .delete-widget-btn, .modal-overlay, .widget-add-modal, .lh-mode-wrap');
    hsBind('touchstart', (e) => {
        if (isHomeEditMode) return;
        if (hpBlocked(e)) return;
        const t = e.touches[0];
        hpX = t.clientX; hpY = t.clientY;
        clearTimeout(hpTimer);
        hpTimer = setTimeout(() => {
            hpTimer = null;
            enterHomeEditMode();
            if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('heavy');
        }, 550);
    }, { passive: true, capture: true });
    hsBind('touchmove', (e) => {
        if (!hpTimer) return;
        const t = e.touches[0];
        // 10px 内的抖动不算滑动，避免长按总被打断
        if (Math.abs(t.clientX - hpX) > 10 || Math.abs(t.clientY - hpY) > 10) {
            clearTimeout(hpTimer); hpTimer = null;
        }
    }, { passive: true, capture: true });
    const hpCancel = () => { if (hpTimer) { clearTimeout(hpTimer); hpTimer = null; } };
    hsBind('touchend', hpCancel, { passive: true, capture: true });
    hsBind('touchcancel', hpCancel, { passive: true, capture: true });

    // PC 端鼠标长按（左键按住 550ms）：进入编辑模式
    let mpTimer = null, mpX = 0, mpY = 0;
    hsBind('mousedown', (e) => {
        if (isHomeEditMode || e.button !== 0) return;
        if (hpBlocked(e)) return;
        mpX = e.clientX; mpY = e.clientY;
        clearTimeout(mpTimer);
        mpTimer = setTimeout(() => {
            mpTimer = null;
            enterHomeEditMode();
        }, 550);
    }, true);
    hsBind('mousemove', (e) => {
        if (!mpTimer) return;
        // 拖动超过 10px 视为翻页拖拽，取消长按
        if (Math.abs(e.clientX - mpX) > 10 || Math.abs(e.clientY - mpY) > 10) {
            clearTimeout(mpTimer); mpTimer = null;
        }
    }, true);
    const mpCancel = () => { if (mpTimer) { clearTimeout(mpTimer); mpTimer = null; } };
    hsBind('mouseup', mpCancel, true);
    hsBind('mouseleave', mpCancel, true);

    // 监听滑动事件更新指示器
    const swiper = document.getElementById('home-screen-swiper');
    if (swiper) {
        swiper.addEventListener('scroll', () => {
            const pageIndex = Math.round(swiper.scrollLeft / swiper.clientWidth);
            updatePageIndicator(pageIndex);
        });

        // PC 端鼠标拖拽翻页逻辑
        let isDown = false;
        let startX;
        let scrollLeft;
        let dragDistance = 0;

        swiper.addEventListener('mousedown', (e) => {
            // 可编辑元素、网格项（编辑模式下归 Sortable 管）、Dock 不触发翻页拖拽；
            // 编辑模式下空白处依然允许鼠标拖拽翻页（与 iOS 行为一致）
            if (e.target.closest('[contenteditable]') || e.target.closest('.home-grid-layout > div') || e.target.closest('.dock-container')) return;
            
            isDown = true;
            dragDistance = 0;
            swiper.style.scrollSnapType = 'none'; // 拖拽时临时禁用吸附，保证丝滑
            swiper.style.cursor = 'grabbing';
            startX = e.pageX - swiper.offsetLeft;
            scrollLeft = swiper.scrollLeft;
        });

        const handleDragEnd = () => {
            if (!isDown) return;
            isDown = false;
            swiper.style.cursor = '';
            
            // 恢复吸附前，根据拖拽距离判断是否需要主动翻页
            const threshold = 50; // 触发翻页的最小拖拽距离
            const pageWidth = swiper.clientWidth;
            const currentPage = Math.round(scrollLeft / pageWidth);
            
            if (Math.abs(dragDistance) > threshold) {
                // 拖拽距离足够，主动滚动到下一页/上一页
                const targetPage = dragDistance > 0 ? currentPage - 1 : currentPage + 1;
                // 确保目标页在合法范围内
                const maxPage = swiper.children.length - 1;
                const finalPage = Math.max(0, Math.min(targetPage, maxPage));
                
                swiper.scrollTo({
                    left: finalPage * pageWidth,
                    behavior: 'smooth'
                });
            } else {
                // 拖拽距离不够，回弹到当前页
                swiper.scrollTo({
                    left: currentPage * pageWidth,
                    behavior: 'smooth'
                });
            }

            // 延迟恢复吸附，等待平滑滚动动画完成
            setTimeout(() => {
                swiper.style.scrollSnapType = 'x mandatory';
            }, 300);
        };

        swiper.addEventListener('mouseleave', handleDragEnd);
        swiper.addEventListener('mouseup', handleDragEnd);

        swiper.addEventListener('mousemove', (e) => {
            if (!isDown) return;
            e.preventDefault();
            const x = e.pageX - swiper.offsetLeft;
            dragDistance = x - startX;
            const walk = dragDistance * 1.5; // 滚动速度倍率
            swiper.scrollLeft = scrollLeft - walk;
        });
    }

    const polaroidImage = db.homeWidgetSettings?.polaroidImage;
    if (polaroidImage) {
        updatePolaroidImage(polaroidImage);
    }

    updateClock();
    applyWallpaper(db.wallpaper);
    applyHomeScreenMode(db.homeScreenMode);
    
    // 底部第 2 个图标：日夜模式（弹出像素开关）
    document.getElementById('night-mode-btn')?.addEventListener('click', (e) => {
        e.preventDefault();
        openDayNightPop();
    });
    
    // 绑定应用点击事件
    homeScreen.querySelectorAll('.app-icon[data-target]').forEach(icon => {
        icon.addEventListener('click', (e) => {
            e.preventDefault();
            if (isHomeEditMode) return; // 编辑模式下禁止点击
            const target = icon.getAttribute('data-target');
            const microId = icon.getAttribute('data-microapp-id');
            if (microId && window.MieAppStore && typeof window.MieAppStore.openFromIcon === 'function') {
                e.stopPropagation();
                window.MieAppStore.openFromIcon(microId);
                return;
            }
            // 各 App 的前置渲染 / 专属打开都在 launchHomeApp 里，桌面排法也从这里走（不再两边各写一份）
            launchHomeApp(target);
        });
    });

    // 绑定编辑模式按钮
    // 「移动」按钮：弹出选择（移动 APP 图标 / 移动小组件），进入可拖动状态
    const moveWidgetsBtn = document.getElementById('move-widgets-btn');
    if (moveWidgetsBtn) {
        moveWidgetsBtn.addEventListener('click', (e) => {
            e.preventDefault();
            openHomeMoveMenu();
        });
    }

    const addWidgetBtn = document.getElementById('add-widget-btn');
    if (addWidgetBtn) {
        addWidgetBtn.addEventListener('click', (e) => {
            e.preventDefault();
            if (typeof renderWidgetAddModal === 'function') {
                renderWidgetAddModal();
            }
            const modal = document.getElementById('widget-add-modal');
            if (modal) modal.classList.add('visible');
        });
    }
    
    const closeWidgetAddModalBtn = document.getElementById('close-widget-add-modal-btn');
    const widgetAddModal = document.getElementById('widget-add-modal');
    if (closeWidgetAddModalBtn && widgetAddModal) {
        closeWidgetAddModalBtn.addEventListener('click', () => {
            widgetAddModal.classList.remove('visible');
        });
        // 点击遮罩层关闭
        widgetAddModal.addEventListener('click', (e) => {
            if (e.target === widgetAddModal) {
                widgetAddModal.classList.remove('visible');
            }
        });
    }

    const finishEditBtn = document.getElementById('finish-edit-btn');
    if (finishEditBtn) {
        finishEditBtn.addEventListener('click', (e) => {
            e.preventDefault();
            exitHomeEditMode();
        });
    }

    // 绑定删除小组件按钮
    homeScreen.querySelectorAll('.delete-widget-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            e.preventDefault();
            const instanceId = btn.getAttribute('data-id');
            const msg = '确定要删除这个小组件吗？';
            // 用页面内确认弹窗替代原生 confirm：部分 WebView 会吞掉原生 confirm，点了「确定」也没反应
            const ok = (typeof wbAskConfirm === 'function')
                ? await wbAskConfirm('删除小组件', msg, '确定')
                : confirm(msg);
            if (!ok) return;
            // 备份旧值：写盘失败时要还原，避免界面显示删了、实际刷新又回来
            const prevAddedWidgets = db.addedWidgets;
            const prevLayoutPages = db.homeLayoutPages;
            const prevLayoutOrder = db.homeLayoutOrder;
            const hadPin = !!(db.homeLayoutPins && typeof db.homeLayoutPins === 'object' && db.homeLayoutPins[instanceId]);
            const prevPin = hadPin ? db.homeLayoutPins[instanceId] : undefined;
            db.addedWidgets = (db.addedWidgets || []).filter(w => w.id !== instanceId);
            // 从分页数据中删除
            if (Array.isArray(db.homeLayoutPages)) {
                db.homeLayoutPages = db.homeLayoutPages.map(page => page.filter(id => id !== instanceId));
                db.homeLayoutPages = db.homeLayoutPages.filter(page => page.length > 0);
                if (db.homeLayoutPages.length === 0) db.homeLayoutPages = [[]];
            }
            if (Array.isArray(db.homeLayoutOrder)) {
                db.homeLayoutOrder = db.homeLayoutOrder.filter(id => id !== instanceId);
            }
            if (!db.homeLayoutPins || typeof db.homeLayoutPins !== 'object') db.homeLayoutPins = {};
            if (db.homeLayoutPins[instanceId]) delete db.homeLayoutPins[instanceId];
            // 关键数据立即落盘（不走 700ms 防抖、不等全库大写入）：
            // 手机上全库分块写要数秒，删完马上杀 App 会静默丢 → 重启后组件「复活」
            let persistOk = true;
            if (typeof persistGlobalKeysNow === 'function') {
                try { persistOk = (await persistGlobalKeysNow(['addedWidgets', 'homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins'])) !== false; } catch (err) { persistOk = false; }
            }
            if (!persistOk) {
                db.addedWidgets = prevAddedWidgets;
                db.homeLayoutPages = prevLayoutPages;
                db.homeLayoutOrder = prevLayoutOrder;
                if (db.homeLayoutPins && typeof db.homeLayoutPins === 'object') {
                    if (hadPin) db.homeLayoutPins[instanceId] = prevPin;
                    else delete db.homeLayoutPins[instanceId];
                }
                if (typeof showToast === 'function') showToast('删除失败，请重试');
                return;
            }
            try { await saveData(); } catch (err) { console.error('删除小组件保存失败:', err); }
            const wasEdit = isHomeEditMode;
            const keepPageIndex = captureHomePageIndex();
            setupHomeScreen();
            // 删除后保持编辑模式（否则 isHomeEditMode 仍是 true 但编辑界面已消失，点图标会被误拦）
            if (wasEdit) enterHomeEditMode();
            // 重渲后留在原来那一页（不再跳回第一页）
            restoreHomePageIndex(keepPageIndex);
        });
    });

    updateBatteryStatus();

    const homeWidgetContainer = homeScreen.querySelector('.home-widget-container');

    // Central Circle Click
    const centralCircle = homeWidgetContainer?.querySelector('.central-circle');
    if (centralCircle) {
        centralCircle.addEventListener('click', () => {
            if (isHomeEditMode) return;
            const modal = document.getElementById('ins-widget-avatar-modal');
            const preview = document.getElementById('ins-widget-avatar-preview');
            const urlInput = document.getElementById('ins-widget-avatar-url-input');
            const fileUpload = document.getElementById('ins-widget-avatar-file-upload');
            const targetInput = document.getElementById('ins-widget-avatar-target');

            targetInput.value = 'centralCircle'; 
            preview.style.backgroundImage = `url("${db.homeWidgetSettings.centralCircleImage}")`;
            preview.innerHTML = '';
            urlInput.value = '';
            fileUpload.value = null;
            modal.classList.add('visible');
        });
    }

    // Blur to Save Logic
    hsBind('blur', async (e) => {
        const target = e.target;
        if (target.hasAttribute('contenteditable')) {
            const oval = target.closest('.satellite-oval');
            if (oval) { 
                const part = oval.dataset.widgetPart;
                const prop = target.classList.contains('satellite-emoji') ? 'emoji' : 'text';
                const newValue = target.textContent.trim();

                if (db.homeWidgetSettings[part] && db.homeWidgetSettings[part][prop] !== newValue) {
                    db.homeWidgetSettings[part][prop] = newValue;
                    await saveData();
                    showToast('小组件已更新');
                }
            } else if (target.id === 'widget-signature') { 
                const newSignature = target.textContent.trim();
                if (db.homeSignature !== newSignature) {
                    db.homeSignature = newSignature;
                    await saveData();
                    showToast('签名已保存');
                }
            } else if (target.id === 'ins-widget-bubble-1' || target.id === 'ins-widget-bubble-2') { 
                 const bubbleId = target.id === 'ins-widget-bubble-1' ? 'bubble1' : 'bubble2';
                 const newText = target.textContent.trim();
                 if (db.insWidgetSettings[bubbleId] !== newText) {
                     db.insWidgetSettings[bubbleId] = newText;
                     await saveData();
                     showToast('小组件文字已保存');
                 }
            }
        }
    }, true); 
    
    const signatureWidget = document.getElementById('widget-signature');
    if (signatureWidget) {
        signatureWidget.textContent = db.homeSignature || '';
    }

    hsBind('click', (e) => {
        // 编辑模式下的点击拦截逻辑
        if (isHomeEditMode) {
            // 点击式移动：点页面上的虚线空白格子 → 把选中的元素移过去
            const moveSlot = e.target.closest('.home-move-slot');
            if (moveSlot) {
                e.preventDefault();
                e.stopPropagation();
                handleHomeMoveSlotClick(moveSlot);
                return;
            }
            // 检查点击的是否是网格内的小组件或应用图标
            const gridItem = e.target.closest('.home-grid-layout > div');
            if (gridItem) {
                // 如果点击的是删除按钮，放行
                if (e.target.closest('.delete-widget-btn')) {
                    return;
                }
                // 点击式移动模式：点选 → 再点目标位置（期间 APP 锁住不打开）
                if (homeClickMove) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleHomeClickMove(gridItem);
                    return;
                }
                // 普通编辑模式：拦截所有点击，防止触发跳转或小组件内部逻辑（APP 锁住不打开）
                e.preventDefault();
                e.stopPropagation();
                return;
            }

            // 网格间隙/空白处（虚线格子以外的空白）：提示点虚线格子，不再默默追加到页尾
            if (homeClickMove && homeMoveSelected) {
                const grid = e.target.closest('.home-grid-layout');
                if (grid) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof showToast === 'function') showToast('点虚线格子选择要移到的位置');
                    return;
                }
            }
        }

        const activeEl = document.activeElement;
        if (activeEl && activeEl.hasAttribute('contenteditable') && e.target !== activeEl) {
            activeEl.blur();
        }

        // 点击空白处退出编辑模式（长按进入后的 1.5s 内松手合成的 click 不算，防止刚进就退出）
        if (isHomeEditMode && Date.now() - editModeEnterTime > 1500 && !e.target.closest('.home-grid-layout > div')) {
            exitHomeEditMode();
        }
    }, true); // 使用捕获阶段以确保最高优先级拦截

    homeScreen.querySelectorAll('.satellite-emoji').forEach(span => {
        span.addEventListener('input', (e) => {
            const chars = [...e.target.textContent];
            if (chars.length > 1) {
                e.target.textContent = chars[0];
                const range = document.createRange();
                const sel = window.getSelection();
                range.selectNodeContents(e.target);
                range.collapse(false);
                sel.removeAllRanges();
                sel.addRange(range);
            }
        });
    });

    // 初始化 SortableJS（defer 加载，若尚未就绪由 index.html 的 onload 兜底触发）
    if (typeof Sortable !== 'undefined') {
        initHomeSortables();
    }
}

let lastPageFlipTime = 0;
const flipCooldown = 800; // 翻页冷却时间 800ms
let edgeFlipInterval = null;
let currentDragX = 0;

function initHomeSortables() {
    const gridLayouts = document.querySelectorAll('.home-grid-layout');
    const swiper = document.getElementById('home-screen-swiper');
    
    // 清理旧的实例
    homeSortables.forEach(sortable => sortable.destroy());
    homeSortables = [];

    if (typeof Sortable === 'undefined') {
        console.error("SortableJS not loaded");
        return;
    }

    // 小组件内部脚本可能 stopPropagation 吞掉 pointerdown/touchstart，导致网格收不到事件、组件拖不动。
    // 兜底：document 捕获阶段记录落在网格项内的事件；若它没能在冒泡阶段到达顶层（被拦截），
    // 延迟一拍把克隆事件派发到网格项本身，让 Sortable 正常接管（组件内部监听不会再次触发）。
    // pointer 家族与 touch 家族分开兜底：设备可能两种事件都发，但 Sortable 只绑其中一族。
    if (!document.__homePdBridge) {
        document.__homePdBridge = true;
        const pendingSet = new Set();
        ['pointerdown', 'touchstart'].forEach(family => {
            document.addEventListener(family, (e) => {
                if (family === 'pointerdown' && (!e.isPrimary || (e.button !== undefined && e.button !== 0))) return;
                const item = e.target.closest ? e.target.closest('.home-grid-layout > div') : null;
                if (!item) return;
                const st = { item, evt: e, family, seen: false };
                pendingSet.add(st);
                setTimeout(() => {
                    pendingSet.delete(st);
                    if (st.seen || !st.item.isConnected) return;
                    const src = st.evt;
                    try {
                        if (family === 'pointerdown') {
                            st.item.dispatchEvent(new PointerEvent('pointerdown', {
                                bubbles: true, cancelable: true, composed: true,
                                pointerId: src.pointerId, pointerType: src.pointerType, isPrimary: src.isPrimary,
                                button: src.button, buttons: src.buttons,
                                clientX: src.clientX, clientY: src.clientY
                            }));
                        } else {
                            const t = (src.touches && src.touches[0]) || src.changedTouches[0];
                            const tt = new Touch({ identifier: t ? t.identifier : 1, target: st.item, clientX: t ? t.clientX : 0, clientY: t ? t.clientY : 0 });
                            st.item.dispatchEvent(new TouchEvent('touchstart', {
                                bubbles: true, cancelable: true, touches: [tt], targetTouches: [tt], changedTouches: [tt]
                            }));
                        }
                    } catch (err) { /* 忽略克隆失败 */ }
                }, 0);
            }, true);
            document.addEventListener(family, () => {
                pendingSet.forEach(s => { if (s.family === family) s.seen = true; });
            }, false);
        });
    }

    const handleGlobalDrag = (e) => {
        currentDragX = e.clientX || (e.touches && e.touches[0].clientX) || 0;
    };

    gridLayouts.forEach(layout => {
        const sortable = new Sortable(layout, {
            group: 'home-grid',
            animation: 150,
            ghostClass: 'sortable-ghost',
            dragClass: 'sortable-drag',
            delay: 550, // 与长按进编辑模式的 550ms 对齐：长按图标即出虚影并开始拖拽
            delayOnTouchOnly: false,
            forceFallback: true,
            fallbackOnBody: true,
            scroll: false, // 禁用默认滚动
            filter: '.home-move-slot', // 空白虚线格子只响应点击，不参与拖拽
            preventOnFilter: false,
            onStart: function() {
                if (swiper) swiper.style.scrollSnapType = 'none';
                
                // 动态添加一个空页，以便可以拖拽到新页
                const newPageIdx = document.querySelectorAll('.home-grid-layout').length + 1;
                const newPage = document.createElement('div');
                newPage.className = 'home-screen-page';
                newPage.innerHTML = `<div class="home-grid-layout edit-mode" id="home-grid-layout-${newPageIdx}" style="min-height: 500px;"></div>`;
                swiper.appendChild(newPage);
                
                // 为新页初始化 Sortable
                const newLayout = newPage.querySelector('.home-grid-layout');
                const newSortable = new Sortable(newLayout, {
                    group: 'home-grid',
                    animation: 150,
                    ghostClass: 'sortable-ghost',
                    dragClass: 'sortable-drag',
                    delay: 0,
                    delayOnTouchOnly: false,
                    forceFallback: true,
                    fallbackOnBody: true,
                    scroll: false,
                    filter: '.home-move-slot',
                    preventOnFilter: false
                });
                homeSortables.push(newSortable);

                // 更新指示器
                const indicator = document.querySelector('.page-indicator');
                if (indicator) {
                    const dot = document.createElement('span');
                    dot.className = 'dot';
                    indicator.appendChild(dot);
                }
                
                // 挂载全局位置监听
                window.addEventListener('mousemove', handleGlobalDrag);
                window.addEventListener('touchmove', handleGlobalDrag);

                // 启动边缘检测定时器
                if (edgeFlipInterval) clearInterval(edgeFlipInterval);
                edgeFlipInterval = setInterval(() => {
                    if (!swiper) return;
                    const now = Date.now();
                    if (now - lastPageFlipTime < flipCooldown) return;

                    const edgeThreshold = 60;
                    const screenWidth = window.innerWidth;
                    const pageWidth = swiper.clientWidth;
                    const maxScroll = swiper.scrollWidth - pageWidth;

                    if (currentDragX > 0 && currentDragX < edgeThreshold && swiper.scrollLeft > 0) {
                        const targetScroll = Math.max(0, swiper.scrollLeft - pageWidth);
                        swiper.scrollTo({ left: targetScroll, behavior: 'smooth' });
                        lastPageFlipTime = now;
                        if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light');
                    } else if (currentDragX > screenWidth - edgeThreshold && swiper.scrollLeft < maxScroll) {
                        const targetScroll = Math.min(maxScroll, swiper.scrollLeft + pageWidth);
                        swiper.scrollTo({ left: targetScroll, behavior: 'smooth' });
                        lastPageFlipTime = now;
                        if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light');
                    }
                }, 100);
            },
            onChoose: function (evt) {
                if (!isHomeEditMode) {
                    // 检查是否点击了可编辑元素，如果是则不进入编辑模式
                    if (evt.originalEvent.target.closest('[contenteditable]')) {
                        evt.preventDefault();
                        return;
                    }
                    enterHomeEditMode();
                    if (typeof triggerHapticFeedback === 'function') {
                        triggerHapticFeedback('heavy');
                    }
                }
            },
            onEnd: async function (evt) {
                lastHomeDragEndTime = Date.now();
                // 拖到别处松手：这个元素改成按新的 DOM 顺序排，清掉它之前钉住的格子
                if (evt && evt.item && evt.oldIndex !== evt.newIndex) {
                    const draggedId = evt.item.getAttribute('data-id');
                    if (draggedId && db.homeLayoutPins && db.homeLayoutPins[draggedId]) {
                        delete db.homeLayoutPins[draggedId];
                    }
                }
                // 获取所有页面的新顺序，保存为二维数组实现持久化分页
                let newPages = [];
                document.querySelectorAll('.home-grid-layout').forEach(grid => {
                    const gridOrder = Array.from(grid.children).map(el => el.getAttribute('data-id')).filter(Boolean);
                    newPages.push(gridOrder);
                });
                
                // 过滤掉空页面
                newPages = newPages.filter(page => page.length > 0);
                if (newPages.length === 0) newPages = [[]]; // 至少保留一页
                
                db.homeLayoutPages = newPages;
                
                // 同时更新旧的扁平化 order 以保持兼容性
                db.homeLayoutOrder = newPages.flat();
                if (!db.homeLayoutPins || typeof db.homeLayoutPins !== 'object') db.homeLayoutPins = {};

                // 桌面顺序立即单独落盘（不等 700ms 防抖 + 全库大写入，避免挪完马上刷新/关 App 又弹回原位）
                if (typeof persistGlobalKeysNow === 'function') {
                    await persistGlobalKeysNow(['homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins']);
                }
                if (typeof saveData === 'function') {
                    saveData();
                }
                
                // 重新渲染以应用溢出处理逻辑
                const wasEditMode = isHomeEditMode;
                const keepPageIndex = captureHomePageIndex();
                setupHomeScreen();
                if (wasEditMode) {
                    enterHomeEditMode();
                }
                // 重渲后留在原来那一页（不再跳回第一页）
                restoreHomePageIndex(keepPageIndex);
                if (swiper) swiper.style.scrollSnapType = 'x mandatory';

                // 清理全局监听和定时器
                window.removeEventListener('mousemove', handleGlobalDrag);
                window.removeEventListener('touchmove', handleGlobalDrag);
                if (edgeFlipInterval) {
                    clearInterval(edgeFlipInterval);
                    edgeFlipInterval = null;
                }
                currentDragX = 0;
            }
        });
        homeSortables.push(sortable);
    });
}

// ===== 移动模式选择弹层（编辑模式 Dock 的「移动」按钮） =====
function openHomeMoveMenu() {
    // 防止重复弹层
    document.getElementById('home-move-menu-modal')?.remove();
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'home-move-menu-modal';
    modal.innerHTML = `
        <div class="modal-window" style="width: 300px; max-width: 86%; text-align: center;">
            <div style="font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 700; color: #1c1c1e; padding: 6px 0 14px;">选择要移动的内容</div>
            <button id="home-move-apps-btn" style="display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 13px; margin-bottom: 10px; border: none; border-radius: 14px; background: #f2f2f7; font-size: calc(15px * var(--app-font-scale, 1)); color: #1c1c1e; cursor: pointer;">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2"></rect><line x1="10" y1="19" x2="14" y2="19"></line></svg>
                移动 APP 图标
            </button>
            <button id="home-move-widgets-btn" style="display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 13px; margin-bottom: 6px; border: none; border-radius: 14px; background: #f2f2f7; font-size: calc(15px * var(--app-font-scale, 1)); color: #1c1c1e; cursor: pointer;">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2"></rect><rect x="13" y="3" width="8" height="8" rx="2"></rect><rect x="3" y="13" width="8" height="8" rx="2"></rect><rect x="13" y="13" width="8" height="8" rx="2"></rect></svg>
                移动小组件
            </button>
            <button id="home-move-cancel-btn" style="width: 100%; padding: 12px 0 4px; border: none; background: transparent; font-size: calc(14px * var(--app-font-scale, 1)); color: #999; cursor: pointer;">取消</button>
        </div>`;
    homeScreen.appendChild(modal);
    requestAnimationFrame(() => modal.classList.add('visible'));

    const close = () => { modal.classList.remove('visible'); setTimeout(() => modal.remove(), 250); };
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelector('#home-move-cancel-btn').addEventListener('click', close);

    const startMove = (mode, label) => {
        close();
        homeClickMove = mode;               // 进入点击式移动：点选 → 再点页面上的空白虚线格子
        if (!isHomeEditMode) enterHomeEditMode();
        renderHomeMoveSlots();              // 一进来就把整页可放的位置画成虚线格子
        if (typeof showToast === 'function') {
            const swiper = document.getElementById('home-screen-swiper');
            const pageIdx = swiper ? Math.round(swiper.scrollLeft / Math.max(1, swiper.clientWidth)) : 0;
            const grid = document.querySelectorAll('.home-grid-layout')[pageIdx];
            const hasSlot = !!(grid && grid.querySelector('.home-move-slot'));
            showToast(hasSlot
                ? '先点选要移动的「' + label + '」，再点页面上的虚线格子即可移动'
                : '这一页已经排满啦，滑到下一页再点虚线格子移动「' + label + '」', 3200);
        }
    };
    modal.querySelector('#home-move-apps-btn').addEventListener('click', () => startMove('apps', 'APP 图标'));
    modal.querySelector('#home-move-widgets-btn').addEventListener('click', () => startMove('widgets', '小组件'));
}

// 点击式移动：gridItem 是被点击的网格项（.home-grid-layout 直接子元素）
function handleHomeClickMove(gridItem) {
    if (!homeClickMove) return;
    const isApp = !!gridItem.querySelector('.app-icon[data-target]');
    const matching = (homeClickMove === 'apps') === isApp;

    // 还没选中 → 点选（模式不匹配的元素不能选，但后面可以被当作目标位置）
    if (!homeMoveSelected) {
        if (!matching) {
            if (typeof showToast === 'function') {
                showToast(homeClickMove === 'apps' ? '这个不是 APP 图标，点小组件前先在「移动」里选「移动小组件」' : '这个不是小组件');
            }
            return;
        }
        homeMoveSelected = gridItem;
        gridItem.classList.add('move-selected');
        renderHomeMoveSlots();   // 选中后按它的尺寸刷新虚线格子（如 2x2 小组件）
        if (typeof showToast === 'function' && !gridItem.parentElement.querySelector('.home-move-slot')) {
            showToast('这一页没有空格子啦，滑到下一页点虚线格子');
        }
        if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light');
        return;
    }

    // 点的是同一个 → 取消选中
    if (homeMoveSelected === gridItem) {
        gridItem.classList.remove('move-selected');
        homeMoveSelected = null;
        renderHomeMoveSlots();
        return;
    }

    // 点的是别的元素 → 移到它前面（跨页也可以），然后持久化
    // 这是按顺序插入，清掉被移动元素之前钉住的格子，让它按新顺序自动排
    homeMoveSelected.classList.remove('move-selected');
    const moving = homeMoveSelected;
    homeMoveSelected = null;
    const movedId = moving.getAttribute('data-id');
    if (movedId && db.homeLayoutPins && db.homeLayoutPins[movedId]) {
        delete db.homeLayoutPins[movedId];
        moving.style.gridRow = '';
        moving.style.gridColumn = '';
    }
    gridItem.parentElement.insertBefore(moving, gridItem);
    persistHomeLayoutAfterClickMove();
    if (typeof showToast === 'function') showToast('已移动');
}

// 点击虚线格子：把选中的网格元素钉到这个格子（r/c 从 0 开始）
function handleHomeMoveSlotClick(slot) {
    if (!homeClickMove) return;
    if (!homeMoveSelected) {
        if (typeof showToast === 'function') {
            showToast(homeClickMove === 'apps' ? '先点选要移动的 APP 图标，再点虚线格子' : '先点选要移动的小组件，再点虚线格子');
        }
        return;
    }
    const moving = homeMoveSelected;
    const id = moving.getAttribute('data-id');
    const r = parseInt(slot.dataset.row, 10);
    const c = parseInt(slot.dataset.col, 10);
    const targetGrid = slot.parentElement;
    if (!id || !targetGrid || isNaN(r) || isNaN(c)) return;

    moving.classList.remove('move-selected');
    homeMoveSelected = null;

    if (!db.homeLayoutPins || typeof db.homeLayoutPins !== 'object') db.homeLayoutPins = {};
    db.homeLayoutPins[id] = { r, c };
    // 跨页移动：先把元素挪到目标页（具体格子由上面的钉住位置决定，不靠 DOM 顺序）
    if (moving.parentElement !== targetGrid) targetGrid.appendChild(moving);
    if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light');
    if (typeof showToast === 'function') showToast('已移动到这一格');
    persistHomeLayoutAfterClickMove();
}

// 点击式移动后的持久化（与拖拽 onEnd 同一套：收集分页 → 存库 → 重渲 → 回到编辑模式）
async function persistHomeLayoutAfterClickMove() {
    let newPages = [];
    document.querySelectorAll('.home-grid-layout').forEach(grid => {
        newPages.push(Array.from(grid.children).map(el => el.getAttribute('data-id')).filter(Boolean));
    });
    newPages = newPages.filter(page => page.length > 0);
    if (newPages.length === 0) newPages = [[]];

    db.homeLayoutPages = newPages;
    db.homeLayoutOrder = newPages.flat();
    if (!db.homeLayoutPins || typeof db.homeLayoutPins !== 'object') db.homeLayoutPins = {};
    if (typeof persistGlobalKeysNow === 'function') {
        await persistGlobalKeysNow(['homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins']);
    }
    if (typeof saveData === 'function') {
        saveData();
    }

    const wasEdit = isHomeEditMode;
    const oldSwiper = document.getElementById('home-screen-swiper');
    const keepScrollLeft = oldSwiper ? oldSwiper.scrollLeft : 0;
    setupHomeScreen();
    if (wasEdit) enterHomeEditMode();
    // 重渲后留在用户刚才看的那一页（不然点完目标格子会跳回第一页）
    const newSwiper = document.getElementById('home-screen-swiper');
    if (newSwiper) {
        newSwiper.scrollLeft = keepScrollLeft;
        updatePageIndicator(Math.round(keepScrollLeft / Math.max(1, newSwiper.clientWidth)));
    }
    renderHomeMoveSlots();
}

function enterHomeEditMode() {
    isHomeEditMode = true;
    editModeEnterTime = Date.now();
    const gridLayouts = document.querySelectorAll('.home-grid-layout');

    // 安全网：渲染时 Sortable 可能尚未 defer 加载完（initHomeSortables 直接跳过了），
    // 拖到进入编辑模式这一刻如果库已就绪但实例为空，补初始化，否则整块桌面拖不动
    if (typeof Sortable !== 'undefined' && homeSortables.length === 0 && gridLayouts.length) {
        initHomeSortables();
    }

    gridLayouts.forEach(layout => {
        layout.classList.add('edit-mode');
        
        // 禁用所有 contenteditable
        layout.querySelectorAll('[contenteditable]').forEach(el => {
            el.setAttribute('data-editable', 'true');
            el.removeAttribute('contenteditable');
        });

        // 显示删除按钮
        layout.querySelectorAll('.delete-widget-btn').forEach(btn => {
            btn.style.display = 'flex';
        });
    });

    // 将所有 Sortable 实例的 delay 设为 0
    homeSortables.forEach(sortable => {
        sortable.option('delay', 0);
    });

    // 切换 Dock
    const dockNormal = document.querySelector('.dock-normal');
    const dockEdit = document.querySelector('.dock-edit');
    if (dockNormal && dockEdit) {
        dockNormal.style.display = 'none';
        dockEdit.style.display = 'flex';
    }

    // 如果正处在「移动」模式，编辑界面出来后把空白虚线格子也画上
    renderHomeMoveSlots();
}

function exitHomeEditMode() {
    isHomeEditMode = false;
    clearHomeMoveSlots();
    // 清理点击式移动状态
    if (homeMoveSelected) {
        homeMoveSelected.classList.remove('move-selected');
        homeMoveSelected = null;
    }
    homeClickMove = null;
    const gridLayouts = document.querySelectorAll('.home-grid-layout');
    
    gridLayouts.forEach(layout => {
        layout.classList.remove('edit-mode');
        
        // 恢复 contenteditable
        layout.querySelectorAll('[data-editable="true"]').forEach(el => {
            el.setAttribute('contenteditable', 'true');
            el.removeAttribute('data-editable');
        });

        // 隐藏删除按钮
        layout.querySelectorAll('.delete-widget-btn').forEach(btn => {
            btn.style.display = 'none';
        });
    });

    // 恢复 delay 为 550（与长按进编辑模式对齐）
    homeSortables.forEach(sortable => {
        sortable.option('delay', 550);
    });

    // 切换 Dock
    const dockNormal = document.querySelector('.dock-normal');
    const dockEdit = document.querySelector('.dock-edit');
    if (dockNormal && dockEdit) {
        dockNormal.style.display = 'flex';
        dockEdit.style.display = 'none';
    }
}


function updateClock() {
    const now = new Date();
    const timeString = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const dateString = `${now.getFullYear()}年${pad(now.getMonth() + 1)}月${pad(now.getDate())}日`;

    const homeTimeDisplay = document.getElementById('time-display');
    const homeDateDisplay = document.getElementById('date-display');
    if (homeTimeDisplay) homeTimeDisplay.textContent = timeString;
    if (homeDateDisplay) homeDateDisplay.textContent = dateString;

    const peekTimeDisplay = document.getElementById('peek-time-display');
    const peekDateDisplay = document.getElementById('peek-date-display');
    if (peekTimeDisplay) peekTimeDisplay.textContent = timeString;
    if (peekDateDisplay) peekDateDisplay.textContent = dateString;

    const peekSbTime = document.getElementById('peek-sb-time');
    if (peekSbTime) peekSbTime.textContent = timeString;
}

function updatePageIndicator(index) {
    const safeIdx = Math.max(0, parseInt(index, 10) || 0);
    currentPageIndex = safeIdx;
    const dots = document.querySelectorAll('.page-indicator .dot');
    dots.forEach((dot, i) => {
        dot.classList.toggle('active', i === safeIdx);
    });
}

// 记录/恢复主屏当前页：setupHomeScreen() 重建 DOM 后 scrollLeft 会归零，编辑模式下删除/拖动重渲后用它留在原页
function captureHomePageIndex() {
    const swiper = document.getElementById('home-screen-swiper');
    if (!swiper || !swiper.clientWidth) return 0;
    return Math.max(0, Math.round(swiper.scrollLeft / swiper.clientWidth));
}

function restoreHomePageIndex(pageIndex) {
    const apply = () => {
        const swiper = document.getElementById('home-screen-swiper');
        if (!swiper) return;
        const pageCount = swiper.querySelectorAll('.home-screen-page').length || swiper.children.length || 1;
        const idx = Math.max(0, Math.min(Number.isFinite(pageIndex) ? pageIndex : 0, pageCount - 1));
        const pageWidth = swiper.clientWidth || window.innerWidth || 1;
        swiper.scrollLeft = idx * pageWidth;
        updatePageIndicator(idx);
    };
    apply();
    // WebView 刚 innerHTML 完有时首帧宽度还没稳定，再补一帧
    requestAnimationFrame(apply);
}

function applyWallpaper(url) {
    if (homeScreen) homeScreen.style.backgroundImage = `url(${url})`;
}

async function applyHomeScreenMode(mode) {
    const xScreen = document.getElementById('x-social-screen');
    db.homeScreenMode = mode;
    // 自定义气泡等美化 CSS 的日夜规则（body.dark-mode）跟随主屏日/夜切换（聊天页若固定了日/夜则按固定值）
    applyEffectiveDarkMode();
    // 全局 CSS 美化：按日/夜自动套用对应的预设（未选择则回退到全局 CSS 输入框内容）
    try { applyEffectiveGlobalCss(); } catch (e) { /* ignore */ }
    if (mode === 'day') {
        homeScreen.classList.add('day-mode');
        if (xScreen) xScreen.classList.add('day-mode');
    } else {
        homeScreen.classList.remove('day-mode');
        if (xScreen) xScreen.classList.remove('day-mode');
    }
    // 微信「更多」页的 Menu 外观：主屏夜间时跟随夜间，主屏回日间即恢复用户自己选的外观
    try {
        if (window.MieMenuBg && MieMenuBg.setHomeNight) MieMenuBg.setHomeNight(mode !== 'day');
    } catch (e) { /* ignore */ }
    // 角色设置页风格同样跟随主屏夜间
    try {
        if (window.CharSettingsTheme && CharSettingsTheme.setHomeNight) CharSettingsTheme.setHomeNight(mode !== 'day');
    } catch (e) { /* ignore */ }
    // 微信 Chats 列表：夜间用「夜间主题」，日间用「日间主题」
    try {
        if (window.MieChatListBg && MieChatListBg.refreshForHomeMode) MieChatListBg.refreshForHomeMode();
    } catch (e) { /* ignore */ }
    // Friends 页：夜间用夜间背景 + 夜间 UI，日间恢复
    try {
        if (window.MieContactsBg && MieContactsBg.refreshForHomeMode) MieContactsBg.refreshForHomeMode();
    } catch (e) { /* ignore */ }
    await saveData();
    // 页面预设：开启时按主屏日/夜整套套用对应预设
    try {
        if (window.PagePresets && PagePresets.onHomeModeChange) await PagePresets.onHomeModeChange(mode);
    } catch (e) { /* ignore */ }
}

// ===== 日夜模式悬浮开关（无背景，浮在底栏图标上方） =====
let _dnPopInst = null;
let _dnPopOutside = null;

function openDayNightPop() {
    if (document.getElementById('dn-pop')) { closeDayNightPop(); return; }
    const btn = document.getElementById('night-mode-btn');
    if (!btn || !window.PixelToggle) return;
    const host0 = document.querySelector('.phone-screen') || document.body;
    const hostRect = host0.getBoundingClientRect();
    const pop = document.createElement('div');
    pop.className = 'dn-pop';
    pop.id = 'dn-pop';
    pop.style.width = Math.min(340, hostRect.width - 24) + 'px';
    const mountEl = document.createElement('div');
    pop.appendChild(mountEl);
    host0.appendChild(pop);
    _dnPopInst = window.PixelToggle.mount(mountEl, {
        checked: db.homeScreenMode === 'day',
        sound: true,
        height: 250,
        onCheckedChange: (isDay) => {
            applyHomeScreenMode(isDay ? 'day' : 'night');
            updateDayNightPopMeta(isDay);
        }
    });
    updateDayNightPopMeta(db.homeScreenMode === 'day');
    const rect = btn.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    let left = rect.left + rect.width / 2 - hostRect.left - w / 2;
    left = Math.max(6, Math.min(left, hostRect.width - w - 6));
    let top = rect.top - hostRect.top - h - 8;
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    _dnPopOutside = (e) => {
        if (!pop.contains(e.target) && !btn.contains(e.target)) closeDayNightPop();
    };
    document.addEventListener('pointerdown', _dnPopOutside, true);
}

function updateDayNightPopMeta(isDay) {
    if (_dnPopInst && _dnPopInst.root) {
        const b = _dnPopInst.root.querySelector('.pixel-switch');
        if (b) b.setAttribute('aria-label', isDay ? '日间模式' : '夜间模式');
    }
}

function closeDayNightPop() {
    const pop = document.getElementById('dn-pop');
    if (pop) pop.remove();
    if (_dnPopInst) { _dnPopInst.destroy(); _dnPopInst = null; }
    if (_dnPopOutside) { document.removeEventListener('pointerdown', _dnPopOutside, true); _dnPopOutside = null; }
}

/* ===== 自定义字体按需加载 =====
   以前启动时会把字体库里所有上传字体一次性读盘 + 注册 FontFace，字体一多就拖慢启动、常驻内存。
   现在只记录「用到哪个加载哪个」：全局字体、日记/纸条/用户字体、气泡字体等真正被选中的字体
   在首次被引用时（getPresetFontFamily / ChatNote.fontFamilyFor / applyGlobalFont / 管理预览）才加载。 */
const _customFontLoaded = new Set();      // 已注入 document.fonts 的 fontFamily
const _customFontLoading = new Map();     // fontFamily -> 加载中的 Promise（同一字体并发只读一次）

function _findCustomFontPreset(presetOrFamily) {
    if (!presetOrFamily || !Array.isArray(db.fontPresets)) return null;
    if (typeof presetOrFamily === 'object') {
        return (presetOrFamily.isCustom && presetOrFamily.fontFamily && presetOrFamily.id) ? presetOrFamily : null;
    }
    const key = String(presetOrFamily);
    const byFamily = db.fontPresets.find(p => p && p.isCustom && p.fontFamily === key);
    if (byFamily) return byFamily;
    return db.fontPresets.find(p => p && p.isCustom && p.id === key) || null;
}

function ensureCustomFontLoaded(presetOrFamily) {
    const preset = _findCustomFontPreset(presetOrFamily);
    if (!preset) return Promise.resolve(false);
    const family = preset.fontFamily;
    if (_customFontLoaded.has(family)) return Promise.resolve(true);
    if (_customFontLoading.has(family)) return _customFontLoading.get(family);
    const task = (async () => {
        try {
            if (!dexieDB || !dexieDB.customFonts) return false;
            const fontData = await dexieDB.customFonts.get(preset.id);
            if (!fontData) return false;
            let arrayBuffer = null;
            if (fontData.fsPath && window.MieFontStore) {
                // 原生文件仓记录（IPA 模式）：Documents/mie_font_<id>.bin
                try { arrayBuffer = await MieFontStore.read(fontData.fsPath); } catch (e) { console.warn('原生字体读取失败:', e); }
            } else if (fontData.file && typeof fontData.file.arrayBuffer === 'function') {
                arrayBuffer = await fontData.file.arrayBuffer();
            }
            if (!arrayBuffer) return false;
            const fontFace = new FontFace(family, arrayBuffer);
            const loadedFace = await fontFace.load();
            document.fonts.add(loadedFace);
            _customFontLoaded.add(family);
            console.log(`Custom font ${family} loaded on demand.`);
            return true;
        } catch (error) {
            console.error(`Failed to load custom font ${family}:`, error);
            return false;
        } finally {
            _customFontLoading.delete(family);   // 失败后下次还能重试
        }
    })();
    _customFontLoading.set(family, task);
    return task;
}

// 删除/覆盖字体时清掉已加载的字形，避免旧字体残留
function forgetCustomFont(family) {
    if (!family) return;
    _customFontLoaded.delete(family);
    _customFontLoading.delete(family);
    try {
        document.fonts.forEach(font => {
            if (font.family === family || font.family === `"${family}"` || font.family === `'${family}'`) {
                document.fonts.delete(font);
            }
        });
    } catch (e) { /* 忽略 */ }
}

async function injectCustomFont(preset) {
    if (!preset || !preset.isCustom || !preset.fontFamily || !preset.id) return;
    // 上传/手动调用时立即加载这一款；启动时不再调用全部字体
    _customFontLoaded.delete(preset.fontFamily);
    return ensureCustomFontLoaded(preset);
}

async function loadAllCustomFonts() {
    if (!db.fontPresets) return;
    // 保留旧函数：显式需要时把字体库全部加载（管理预览等场景用；启动流程不再走这里）
    const customPresets = db.fontPresets.filter(p => p.isCustom);
    for (const preset of customPresets) {
        await ensureCustomFontLoaded(preset);
    }
}

// 启动时只预加载当前正在用的全局自定义字体，其余字体等用到再加载
async function preloadBootCustomFonts() {
    if (!db || !db.fontUrl) return;
    if (String(db.fontUrl).startsWith('CustomFont_')) {
        await ensureCustomFontLoaded(db.fontUrl);
    }
}

/* 字体库预设 → CSS font-family。本地上传字体按需加载（不阻塞启动）；URL 预设惰性注入 @font-face（family 名用字体名）。 */
function getPresetFontFamily(name) {
    if (!name || !db.fontPresets) return '';
    const p = db.fontPresets.find(x => x.name === name);
    if (!p) return '';
    if (p.isCustom && p.fontFamily) {
        try { ensureCustomFontLoaded(p); } catch (e) { /* 忽略 */ }
        return `"${p.fontFamily}", serif`;
    }
    if (p.url) {
        const styleId = 'url-font-face-' + name.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_');
        if (!document.getElementById(styleId)) {
            const st = document.createElement('style');
            st.id = styleId;
            st.textContent = `@font-face { font-family: "${name}"; src: url("${p.url}"); font-display: swap; }`;
            document.head.appendChild(st);
        }
        return `"${name}", serif`;
    }
    return '';
}

/* 日记正文字体：db.journalFont 是默认档位，db.journalRoleFonts 按角色覆盖，值都存字体库预设名 */
function getJournalFontName(charId) {
    const map = (db.journalRoleFonts && typeof db.journalRoleFonts === 'object') ? db.journalRoleFonts : {};
    return (charId && map[String(charId)]) || db.journalFont || '';
}

/* 等角色日记字体（含本地上传 / 链接字体）真正加载好再画布贴图，避免翻页时还是回退字体 */
async function ensureJournalFontReady(charId) {
    const name = getJournalFontName(charId);
    if (!name || !db.fontPresets) return '';
    const preset = db.fontPresets.find(x => x && x.name === name);
    if (!preset) return '';
    if (preset.isCustom && preset.fontFamily) {
        try { await ensureCustomFontLoaded(preset); } catch (e) { /* 忽略 */ }
        try { await document.fonts.load(`16px "${preset.fontFamily}"`); } catch (e) { /* 忽略 */ }
        return `"${preset.fontFamily}", serif`;
    }
    if (preset.url) {
        const family = getPresetFontFamily(name);
        try { await document.fonts.load(`16px "${name}"`); } catch (e) { /* 忽略 */ }
        return family;
    }
    return getPresetFontFamily(name);
}

function applyJournalFont(charId) {
    const styleId = 'journal-font-style';
    let st = document.getElementById(styleId);
    if (!st) {
        st = document.createElement('style');
        st.id = styleId;
        document.head.appendChild(st);
    }
    const family = getPresetFontFamily(getJournalFontName(charId));
    st.textContent = family
        ? `.od-entry-zoom .odc-title, .od-entry-zoom .odc-body { font-family: ${family} !important; }`
        : '';
}

/* 状态栏圆点颜色：聊天顶栏状态文字左边的小点（.online-indicator）。
   db.statusDotColor 按角色存色值，空 = 默认绿色（base.css 的 --online-status-color） */
function applyStatusDotColor(charId) {
    const screen = document.getElementById('chat-room-screen');
    if (!screen) return;
    const c = (typeof db !== 'undefined' && db && Array.isArray(db.characters)) ? db.characters.find(x => x.id === charId) : null;
    const color = (c && c.statusDotColor) ? String(c.statusDotColor) : '';
    if (color) screen.style.setProperty('--online-status-color', color);
    else screen.style.removeProperty('--online-status-color');
}

const GLOBAL_FONT_FALLBACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif";

function applyGlobalFont(fontValue, isCustom = false) {
    const styleId = 'global-font-style';
    let styleElement = document.getElementById(styleId);
    if (!styleElement) {
        styleElement = document.createElement('style');
        styleElement.id = styleId;
        document.head.appendChild(styleElement);
    }
    let family = GLOBAL_FONT_FALLBACK;
    let face = '';
    if (fontValue) {
        if (isCustom) {
            family = `'${fontValue}', ${GLOBAL_FONT_FALLBACK}`;
            // 全局字体选的是本地上传字体：按需单独加载这一款，不再等整个字体库
            try { if (typeof ensureCustomFontLoaded === 'function') ensureCustomFontLoaded(fontValue); } catch (e) { /* 忽略 */ }
        } else {
            face = `@font-face { font-family: 'CustomGlobalFont'; src: url('${fontValue}'); font-display: swap; }`;
            family = `'CustomGlobalFont', ${GLOBAL_FONT_FALLBACK}`;
        }
    }
    // 只改 --font-family 是不够的：各模块里有大量硬编码 font-family（含各模块直接写 body），
    // 继承链会被它们截断。故再补一条通配规则强制套用全局字体。
    // 选择器用 html body / html body *（特异性 0,0,2）而不是 :where()（特异性 0）：
    // 这样主题 CSS、全局 CSS、状态图标 CSS 里的 * / body * 通配字体盖不掉它，
    // 而按角色单独设字体的 class 规则（气泡、日记、纸条）特异性更高，依旧优先；
    // 内联 font-family 的节点由 [style*="font-family"] 排除，保持不变。
    const exclusions = ':where(:not(svg):not(svg *):not(i):not(.iconfont):not([class*="icon"]):not(code):not(pre):not(kbd):not(samp):not([style*="font-family"]))';
    // 选「默认字体」时同样落一条强制规则：否则任意一处 font-family 都会盖掉系统字体，
    // 出现「字体设置显示默认、全页却是别的字体」。
    const scope = fontValue
        ? `html body, html body *${exclusions} { font-family: ${family} !important; }`
        : `html body, html body *${exclusions} { font-family: ${GLOBAL_FONT_FALLBACK} !important; }`;
    styleElement.innerHTML = face + `:root { --font-family: ${family}; }` + scope;
    if (fontValue && !isCustom) { try { document.fonts && document.fonts.load(`16px 'CustomGlobalFont'`); } catch (e) { /* 忽略 */ } }
}

// 全局 CSS 美化：用户代码必须盖过主题/页面自带样式（含 !important 与内联样式）
// ① 所有声明自动升级 !important（@keyframes 内除外，加了会失效）
// ② 用户 CSS 整体包进独立 cascade layer（见 wrapGlobalCssInUserLayer），
//    layer 内的 !important 优先级高于一切未分层的 !important，
//    夜间主题 body.clb-night-body #global-bottom-nav / #global-bottom-nav.mv-night 这类
//    高特异性自带样式也压不过用户写的底栏/胶囊/图标代码
// ③ 选择器别名映射：底栏（.tabbar / #tab-bar / .tab-item 等）→ #global-bottom-nav / .nav-item；
//    页面根节点（.contacts-screen / .friends-screen / .more-screen / .menu-screen 等）→ #contacts-screen / #more-screen
// ④ style 元素永远保持在整个文档所有 style/link 之后（后到者胜），MutationObserver 守护位置

// 页面根节点别名：主题 CSS 常按页面名写成 .more-screen / .menu-screen / .friends-screen 之类，
// 实际 DOM 是 id="more-screen" / id="contacts-screen"，这里在选择器层面映射过去，
// 让排版、布局、字号、颜色等整页样式都能对得上节点。
const GLOBAL_PAGE_ALIASES = [
    [/(?<![\w-])[.#](?:contacts-screen|friends-screen|contacts-page|friends-page-root)(?![\w-])/gi, '#contacts-screen'],
    [/(?<![\w-])[.#](?:more-screen|menu-screen|more-menu-screen|more-page)(?![\w-])/gi, '#more-screen'],
    [/(?<![\w-])[.#](?:chats-screen|chats-page|chat-list-page)(?![\w-])/gi, '#chat-list-screen']
];
// 微信 App 底部导航的真实结构：#global-bottom-nav.bottom-nav > .nav-item（svg / img.nav-icon-img / .nav-badge）
// 用户从别处抄来的主题常写成 .tabbar / #tab-bar / .tab-item 之类，这里只在「选择器」层面做映射
const GLOBAL_NAV_ROOT_ALIASES = [
    /(?<![\w-])#(?:bottom-?nav|bottom-?nav-?bar|bottom-?bar|bottom-?tabs?|bottom-?tab(?:-?bar)?|tab-?bar|tabbar|wechat-?tab-?bar|wx-?tab-?bar)(?![\w-])/gi,
    /(?<![\w-])\.(?:bottom-?nav-?bar|bottom-?bar|bottom-?tabs?|bottom-?tab(?:-?bar)?|tab-?bar|tabbar|nav-?bar|bottom-?navigation|wechat-?tab-?bar|wechat-?tabbar|wx-?tab-?bar|wx-?tabbar)(?![\w-])/gi
];
function rewriteBottomNavAliases(prelude) {
    if (!prelude) return prelude;
    let sel = prelude;
    // 页面根节点别名（对所有选择器都做）
    GLOBAL_PAGE_ALIASES.forEach(pair => { pair[0].lastIndex = 0; sel = sel.replace(pair[0], pair[1]); });
    // 底栏别名
    const hasAlias = GLOBAL_NAV_ROOT_ALIASES.some(re => { re.lastIndex = 0; return re.test(sel); });
    if (!hasAlias && !/(?:\.bottom-nav|#global-bottom-nav)(?![\w-])/.test(sel)) return sel;
    if (hasAlias) {
        GLOBAL_NAV_ROOT_ALIASES.forEach(re => { re.lastIndex = 0; sel = sel.replace(re, '#global-bottom-nav'); });
    }
    sel = sel
        .replace(/(?<![\w-])\.(?:tab-?icon-?img|tab-?bar-?icon-?img)(?![\w-])/gi, '.nav-icon-img')
        .replace(/(?<![\w-])\.(?:nav-?btn|tab-?bar-?item|tab-?bar-?btn|tab-?item|tab-?btn|bottom-?nav-?item)(?![\w-])/gi, '.nav-item')
        .replace(/(?<![\w-])\.(?:tab-?icon|tab-?bar-?icon)(?![\w-])/gi, '.nav-item')
        .replace(/(?<![\w-])\.(?:tab-?badge|tab-?bar-?badge)(?![\w-])/gi, '.nav-badge');
    return sel;
}

function elevateGlobalCssDeclarations(css) {
    if (!css || !css.trim()) return '';
    let out = '';
    let buf = '';
    let depth = 0;
    const kfStack = []; // 每层块是否处于 @keyframes 内
    const len = css.length;
    const hasImportant = (s) => /\!\s*important\s*$/i.test(s);
    const isDecl = (s) => depth > 0 && s.indexOf(':') >= 0 && s.indexOf('{') === -1 && s.indexOf(';') === -1 && !/^\s*@/.test(s);
    for (let i = 0; i < len; i++) {
        const ch = css[i];
        if (ch === '"' || ch === "'") { // 字符串整段吞掉（data URL 里有 ; 和 :）
            let j = i + 1;
            while (j < len) {
                if (css[j] === '\\') { j += 2; continue; }
                if (css[j] === ch) { j++; break; }
                j++;
            }
            buf += css.slice(i, Math.min(j, len));
            i = j - 1;
            continue;
        }
        if (ch === '/' && css[i + 1] === '*') { // 注释整段吞掉
            const end = css.indexOf('*/', i + 2);
            const stop = end === -1 ? len : end + 2;
            buf += css.slice(i, stop);
            i = stop - 1;
            continue;
        }
        if (ch === '{') {
            const inKf = /@keyframes/i.test(buf) || (kfStack.length && kfStack[kfStack.length - 1]);
            kfStack.push(inKf);
            if (!inKf && !/^\s*@/.test(buf)) buf = rewriteBottomNavAliases(buf);
            depth++;
            out += buf + ch;
            buf = '';
            continue;
        }
        if (ch === ';') {
            let s = buf.replace(/\s+$/, '');
            if (isDecl(s) && !hasImportant(s) && !(kfStack.length && kfStack[kfStack.length - 1])) s += ' !important';
            out += s + ';';
            buf = '';
            continue;
        }
        if (ch === '}') {
            let s = buf.replace(/\s+$/, '');
            // } 前可能是不带分号的最后一条声明
            if (isDecl(s) && !hasImportant(s) && !(kfStack.length && kfStack[kfStack.length - 1])) s += ' !important';
            depth = Math.max(0, depth - 1);
            kfStack.pop();
            out += s + '}';
            buf = '';
            continue;
        }
        buf += ch;
    }
    out += buf;
    return out;
}

let _globalCssPosObserver = null;
// 把用户 CSS 包进独立 cascade layer：层内 !important 的优先级高于所有「未分层 !important」
// （与选择器特异性、写入顺序无关），这样夜间底栏等自带 !important 规则不再盖掉用户样式。
// 开头的 @charset / @import / @namespace 必须留在最外层，否则会失效。
// 「页面预设」背景层 mie-page-preset 排在 mie-globalcss-user 前面：!important 时排在前面的层更优先，
// 所以页面预设里上传的页面背景能压过全局 CSS 预设里的页面背景；其余样式仍按全局 CSS 生效。
function wrapGlobalCssInUserLayer(css, extraBeforeLayer) {
    const src = css || '';
    const extra = extraBeforeLayer || '';
    let head = '';
    let rest = src;
    const leadRe = /^\s*@(?:charset|import|namespace)\b[^;{}]*;/i;
    let m;
    while ((m = leadRe.exec(rest))) {
        head += m[0].trim() + '\n';
        rest = rest.slice(m[0].length);
    }
    if (!rest.trim()) return head + '@layer mie-critical, mie-miniphone, mie-page-preset, mie-globalcss-user;\n' + extra;
    return head + '@layer mie-critical, mie-miniphone, mie-page-preset, mie-globalcss-user;\n' + extra + '@layer mie-globalcss-user {\n' + rest + '\n}\n';
}

// 美化页里的折叠设置面板（灵动岛 / 点击特效 / 魔法光效 / 聊天设置灵动岛）：
// 用户全局 CSS 会被自动加 !important 并放进 mie-globalcss-user 层，如果预设里写了
// `.island-cfg { display:none }` 之类的规则，展开后内容就会被整个隐藏。
// 这里把展开态放进比用户层更早的 mie-critical 层，用 !important 保证展开时一定可见。
function ensureCriticalUiLayerCss() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('mie-critical-ui-style')) return;
    const style = document.createElement('style');
    style.id = 'mie-critical-ui-style';
    style.textContent = `@layer mie-critical, mie-miniphone, mie-page-preset, mie-globalcss-user;
@layer mie-critical {
/* 用户全局 CSS 会被抬成 !important 并放进 mie-globalcss-user 层；预设里若有
   .island-cfg { display:none } 之类规则，展开后的设置面板会被整体隐藏。
   这里只在「展开态」把面板容器本身恢复到比用户层更早的 mie-critical 层，
   内部控件继续沿用原有样式，不改动布局。 */
#customize-screen #island-fake-cfg.is-open,
#customize-screen #click-fx-cfg.is-open,
#customize-screen #magic-fx-cfg.is-open,
#chat-settings-screen .island-settings-group.is-open .island-cfg {
    display: flex !important;
    visibility: visible !important;
    opacity: 1 !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    position: relative !important;
    z-index: 2 !important;
    color: #333 !important;
}
/* 养崽首次确认弹窗：扁平简洁风；放进 mie-critical 层，避免全局 CSS 把按钮/文字颜色盖到看不见 */
#pn-confirm-modal {
    background: rgba(0, 0, 0, 0.42) !important;
    backdrop-filter: blur(6px) !important;
    -webkit-backdrop-filter: blur(6px) !important;
}
#pn-confirm-modal:not(.open) { display: none !important; }
#pn-confirm-modal.open { display: flex !important; }
#pn-confirm-modal .pn-modal-card {
    width: 100% !important;
    max-width: 300px !important;
    border-radius: 22px !important;
    background: #fff !important;
    border: 1px solid rgba(0, 0, 0, 0.06) !important;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.14) !important;
    padding: 24px 20px 20px !important;
    text-align: center !important;
    color: #222 !important;
    opacity: 1 !important;
    visibility: visible !important;
}
#pn-confirm-modal .pn-modal-icon {
    width: 86px !important;
    height: 86px !important;
    margin: 0 auto 8px !important;
    border-radius: 0 !important;
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    overflow: visible !important;
}
#pn-confirm-modal .pn-modal-icon img,
#pn-confirm-modal .pn-modal-icon svg {
    width: 112px !important;
    height: 112px !important;
    max-width: none !important;
    object-fit: contain !important;
    display: block !important;
}
#pn-confirm-modal .pn-modal-title {
    font-size: 18px !important;
    font-weight: 700 !important;
    color: #222 !important;
    -webkit-text-fill-color: #222 !important;
    line-height: 1.45 !important;
    margin: 0 0 20px !important;
    padding: 0 !important;
    background: none !important;
    opacity: 1 !important;
    visibility: visible !important;
    word-break: break-word !important;
}
#pn-confirm-modal .pn-modal-actions {
    display: flex !important;
    gap: 10px !important;
    margin: 0 !important;
}
#pn-confirm-modal .pn-modal-actions button {
    flex: 1 1 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    width: auto !important;
    height: 44px !important;
    min-height: 0 !important;
    padding: 0 12px !important;
    border: none !important;
    border-radius: 12px !important;
    outline: none !important;
    box-shadow: none !important;
    text-shadow: none !important;
    font: inherit !important;
    font-size: 15px !important;
    font-weight: 600 !important;
    line-height: 1 !important;
    opacity: 1 !important;
    visibility: visible !important;
    transform: none !important;
    cursor: pointer !important;
}
#pn-confirm-modal .pn-modal-cancel {
    background: #f3f3f5 !important;
    color: #555 !important;
    -webkit-text-fill-color: #555 !important;
}
#pn-confirm-modal .pn-modal-cancel:hover,
#pn-confirm-modal .pn-modal-cancel:active { background: #e9e9ec !important; }
#pn-confirm-modal .pn-modal-ok {
    background: #ee6f57 !important;
    color: #fff !important;
    -webkit-text-fill-color: #fff !important;
    box-shadow: none !important;
}
#pn-confirm-modal .pn-modal-ok:hover,
#pn-confirm-modal .pn-modal-ok:active { background: #e25f48 !important; }
#pn-confirm-modal .pn-modal-actions button:active { transform: scale(0.98) !important; }
}`;
    document.head.appendChild(style);
}
ensureCriticalUiLayerCss();

// 页面预设：给 FRIENDS / CHATS / MENU 的预设背景单独建一层（优先级高于全局 CSS 层），
// 这样页面预设里上传了背景图时，即使全局 CSS 预设里也画了页面背景，仍以页面预设上传的为准；
// 没上传的页面不加规则，继续由全局 CSS / 默认样式决定。传空对象即清空。
function applyPagePresetBackgrounds(cfg) {
    cfg = cfg || {};
    const urlCss = (u) => 'url("' + String(u || '').replace(/["\\\r\n]/g, '') + '")';
    const hasAny = !!(cfg.contactsBg || cfg.chatsBg || cfg.menuBg);
    let el = document.getElementById('page-preset-bg-style');
    if (!hasAny) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
    if (!el) {
        el = document.createElement('style');
        el.id = 'page-preset-bg-style';
        (document.body || document.head).appendChild(el);
    }
    let css = '@layer mie-page-preset {\n';
    if (cfg.contactsBg) {
        css += '#contacts-screen#contacts-screen { background: ' + urlCss(cfg.contactsBg) + ' center center / cover no-repeat !important; }\n';
        css += '#contacts-screen#contacts-screen .content, #contacts-screen#contacts-screen .friends-section, #contacts-screen#contacts-screen .app-header { background: transparent !important; background-image: none !important; }\n';
    }
    if (cfg.chatsBg) {
        css += '#chat-list-screen#chat-list-screen { background-image: ' + urlCss(cfg.chatsBg) + ' !important; background-size: cover !important; background-position: center center !important; background-repeat: no-repeat !important; }\n';
    }
    if (cfg.menuBg) {
        css += '#more-screen#more-screen { background: ' + urlCss(cfg.menuBg) + ' center center / cover no-repeat !important; }\n';
        css += '#more-screen#more-screen .content.mv-content, #more-screen#more-screen .app-header { background: transparent !important; background-image: none !important; }\n';
    }
    css += '}\n';
    el.textContent = css;
}

// 自定义 CSS 生效时，FRIENDS（#contacts-screen）和 MENU（#more-screen）不再画自带的页面背景
// （白底、联系人/菜单页上传的背景图、Menu 背景视频、夜间渐变、顶部白雾/磨砂条），
// 统一交给用户 CSS 决定；用户 CSS 在 @layer 里，写了 background 照样能盖过这里的 transparent。
// 用双 #id 提特异性，确保压过 contacts.css / more_menu.css / more-menu-v3.css 里带 .contacts-night-mode / .more-night 的 !important 规则。
const GLOBAL_CSS_OWNED_PAGES_RESET = `
/* [全局 CSS 生效] FRIENDS / MENU 自带页面背景让位给自定义 CSS */
#contacts-screen#contacts-screen,
#contacts-screen#contacts-screen .content,
#contacts-screen#contacts-screen .friends-section {
    background: transparent !important;
    background-image: none !important;
}
#more-screen#more-screen,
#more-screen#more-screen .app-header,
#more-screen#more-screen .content.mv-content {
    background: transparent !important;
    background-image: none !important;
}
#more-screen#more-screen .app-header.mv-head {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    box-shadow: none !important;
    border-bottom-color: transparent !important;
}
#more-screen#more-screen #more-bg-layer,
#more-screen#more-screen .mv-bg-layer {
    display: none !important;
}
#more-screen#more-screen.more-has-bg::before,
#more-screen#more-screen.more-has-video::before {
    display: none !important;
}
`;

// FRIENDS / MENU 的页面背景由脚本状态决定（.contacts-has-bg / .more-has-bg / 夜间模式），
// 开关全局 CSS 后让它们按 body.has-global-css 重新计算一次
function refreshGlobalCssOwnedPages() {
    try { if (window.MieContactsBg && typeof MieContactsBg.apply === 'function') MieContactsBg.apply(); } catch (e) { /* ignore */ }
    try { if (window.MieMenuBg && typeof MieMenuBg.apply === 'function') MieMenuBg.apply(); } catch (e) { /* ignore */ }
}

function ensureGlobalCssStyleLast(styleElement) {
    if (!styleElement || !styleElement.parentNode) return;
    const all = Array.prototype.slice.call(document.querySelectorAll('style, link[rel="stylesheet"]'));
    const pos = all.indexOf(styleElement);
    if (pos !== -1 && pos !== all.length - 1) {
        // 有样式表排在用户 CSS 之后 → 把用户 CSS 移到 body 末尾（后到者胜）
        document.body.appendChild(styleElement);
    }
}

function applyGlobalCss(css) {
    const styleId = 'global-css-style';
    const rawCss = css || '';
    const active = !!rawCss.trim();
    let styleElement = document.getElementById(styleId);

    if (!styleElement) {
        styleElement = document.createElement('style');
        styleElement.id = styleId;
        (document.body || document.head).appendChild(styleElement);
        // 守护位置：任何后注入的样式表都不能压过用户 CSS
        if (!_globalCssPosObserver && typeof MutationObserver !== 'undefined') {
            _globalCssPosObserver = new MutationObserver(() => ensureGlobalCssStyleLast(styleElement));
            _globalCssPosObserver.observe(document.head, { childList: true });
            if (document.body) _globalCssPosObserver.observe(document.body, { childList: true });
        }
    }

    // 标记 body：FRIENDS / MENU 的背景脚本据此让位给自定义 CSS
    if (document.body) document.body.classList.toggle('has-global-css', active);

    styleElement.innerHTML = active
        ? wrapGlobalCssInUserLayer(elevateGlobalCssDeclarations(rawCss), GLOBAL_CSS_OWNED_PAGES_RESET)
        : '';
    ensureGlobalCssStyleLast(styleElement);
    refreshGlobalCssOwnedPages();
    try { window.MiniPhone && window.MiniPhone.refreshFit && window.MiniPhone.refreshFit(); } catch (e) { /* ignore */ }
}

// 全局 CSS 美化：按当前日/夜模式选择生效的样式。
// 优先用对应模式（日间/夜间）选中的预设；没有选中或预设已不存在时，回退到输入框里的全局 CSS。
function resolveEffectiveGlobalCss() {
    if (typeof db === 'undefined' || !db) return '';
    var mode = db.homeScreenMode === 'day' ? 'day' : 'night';
    var key = mode === 'night' ? 'globalCssNightPreset' : 'globalCssDayPreset';
    var name = db[key] ? String(db[key]) : '';
    if (name) {
        var presets = Array.isArray(db.globalCssPresets) ? db.globalCssPresets : [];
        var preset = presets.find(function (p) { return p && p.name === name; });
        if (preset && typeof preset.css === 'string') return preset.css;
    }
    return typeof db.globalCss === 'string' ? db.globalCss : '';
}

function applyEffectiveGlobalCss() {
    applyGlobalCss(resolveEffectiveGlobalCss());
}

function applyFontSize(scale) {
    document.documentElement.style.setProperty('--app-font-scale', scale);
}

// 统一面板控制函数
function showPanel(type) {
    triggerHapticFeedback('light');
    if (typeof closeKaomojiPopup === 'function') closeKaomojiPopup();
    const toggleExpansionBtn = document.getElementById('toggle-expansion-btn');
    const panel = document.getElementById('chat-expansion-panel');
    const chatScreen = document.getElementById('chat-room-screen');
    const syncStickerDock = () => {
        if (window.MieStickerPanel && typeof window.MieStickerPanel.syncDock === 'function') {
            window.MieStickerPanel.syncDock();
        }
    };

    if (type === 'none') {
        chatExpansionPanel.classList.remove('visible');
        if (toggleExpansionBtn) toggleExpansionBtn.classList.remove('rotate-45');
        syncStickerDock();
        // 收起动画结束后再撤掉浮卡定位，避免中途跳到输入栏下方
        if (panel.__stkCloseT) clearTimeout(panel.__stkCloseT);
        panel.__stkCloseT = setTimeout(() => {
            panel.__stkCloseT = null;
            if (panel.classList.contains('visible')) return;
            panel.classList.remove('sticker-float');
            if (chatScreen) chatScreen.classList.remove('sticker-above-bar');
            syncStickerDock();
        }, 240);
        return;
    }

    if (panel.__stkCloseT) { clearTimeout(panel.__stkCloseT); panel.__stkCloseT = null; }
    chatExpansionPanel.classList.add('visible');

    if (type === 'function') {
        panel.classList.remove('sticker-float');
        if (chatScreen) chatScreen.classList.remove('sticker-above-bar');
        panelFunctionArea.style.display = 'flex';
        panelStickerArea.style.display = 'none';
        
        // 初始化功能面板的分页滑动
        if (!document.querySelector('.function-swiper-wrapper')) {
            setupFunctionPanelSwiper();
        }

        if (toggleExpansionBtn) toggleExpansionBtn.classList.add('rotate-45');

        // 触发功能面板引导
        if (window.GuideSystem) {
            if (currentChatType === 'private') {
                window.GuideSystem.check('guide_char_gallery');
            } else if (currentChatType === 'group') {
                window.GuideSystem.check('guide_group_summary');
            }
        }
        syncStickerDock();
    } else if (type === 'sticker') {
        // 表情面板：浮在输入栏上方（双耳索引浮卡），功能面板仍在输入栏下方
        panel.classList.add('sticker-float');
        if (chatScreen) chatScreen.classList.add('sticker-above-bar');
        panelFunctionArea.style.display = 'none';
        panelStickerArea.style.display = 'flex';
        if (toggleExpansionBtn) toggleExpansionBtn.classList.remove('rotate-45');
        renderStickerCategories();
        renderStickerGrid();
        syncStickerDock();
    }

    // 面板展开动画（0.22s）跑完再贴底：动画中途改 scrollTop 会再多一次大列表重排，看着更卡
    let scrolled = false;
    const settleScroll = () => {
        if (scrolled) return;
        scrolled = true;
        if (messageArea) messageArea.scrollTop = messageArea.scrollHeight;
    };
    if (panel.__settleH) panel.removeEventListener('transitionend', panel.__settleH);
    panel.__settleH = function (e) {
        if (e.target !== panel || e.propertyName !== 'height') return;
        panel.removeEventListener('transitionend', panel.__settleH);
        panel.__settleH = null;
        settleScroll();
    };
    panel.addEventListener('transitionend', panel.__settleH);
    setTimeout(settleScroll, 280);
}

function initKeyboardDetection() {
    const vv = window.visualViewport;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const root = document.documentElement;

    // ── 全程窗口钉扎（不限编辑态）──
    // App 是 position:fixed 容器，窗口应永远停在 0。iOS WKWebView 在非编辑态也可能
    // 把窗口滚走（橡皮筋回弹、滚动链、系统手势残留），表现为：页面整体视觉上移、
    // 底部露出底色黑块，而触摸命中判定仍在原坐标——点什么都「没反应」。
    // 监听到窗口滚动立刻钉回（无输入框聚焦时；编辑态由下方 fitToVisual 专门管理）。
    const pinWindowScroll = () => {
        const ae = document.activeElement;
        let editingNow = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable === true));
        if (editingNow) {
            // 焦点留在已隐藏的输入框上（iOS 点返回不自动 blur）→ 键盘不收、窗口被顶住，
            // 整页上移 + 底部黑块会一直挂着。这种「假编辑态」主动 blur，按非编辑态钉回。
            const sc = (ae.closest && ae.closest('.screen')) || null;
            const hidden = (ae.offsetParent === null) || (sc && !sc.classList.contains('active'));
            if (!hidden) return;
            try { ae.blur(); } catch (e) { /* 忽略 */ }
            editingNow = false;
        }
        if (editingNow) return;
        if (window.scrollY !== 0 || (window.pageYOffset || 0) !== 0) window.scrollTo(0, 0);
        if (document.body && document.body.scrollTop !== 0) document.body.scrollTop = 0;
    };
    window.addEventListener('scroll', pinWindowScroll, { passive: true });
    if (vv) {
        vv.addEventListener('scroll', pinWindowScroll, { passive: true });
        vv.addEventListener('resize', pinWindowScroll, { passive: true });
    }

    // 初始化应用保存的高度
    if (db.savedKeyboardHeight) {
        root.style.setProperty('--panel-height', `${db.savedKeyboardHeight}px`);
    }

    let maxViewportHeight = (vv && vv.height) ? vv.height : window.innerHeight;

    if (vv) {
        vv.addEventListener('resize', () => {
            const currentHeight = vv.height;
            const activeEl = document.activeElement;
            const isInputFocused = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable === true);

            // 如果高度变小了，且输入框聚焦，说明键盘弹出了
            if (currentHeight < maxViewportHeight && isInputFocused) {
                const diff = maxViewportHeight - currentHeight;
                // 简单的阈值判断，防止误判
                if (diff > 150) {
                    const keyboardHeight = diff;

                    // iOS 下，键盘弹出时我们不应该增加 --panel-height，因为浏览器会自动调整视口
                    // 增加高度会导致输入框被顶得过高，遮挡消息
                    if (!isIOS) {
                        root.style.setProperty('--panel-height', `${keyboardHeight}px`);
                    }

                    // 保存到 DB (防抖)
                    if (db.savedKeyboardHeight !== keyboardHeight) {
                        db.savedKeyboardHeight = keyboardHeight;
                        if (typeof saveData === 'function') {
                            saveData();
                        }
                    }

                    // 键盘弹出后，确保消息区域滚动到底部
                    const activeScreen = document.querySelector('.screen.active');
                    if (activeScreen && activeScreen.id === 'chat-room-screen' && messageArea) {
                        setTimeout(() => {
                            messageArea.scrollTop = messageArea.scrollHeight;
                        }, 100);
                    }
                    // C 模式微信壳聊天页：键盘弹出后同样把消息列表滚到底（正在输入/刚发的内容立刻可见）
                    const cAppEl = document.getElementById('c-app');
                    if (cAppEl && cAppEl.classList.contains('on')) {
                        const cList = document.getElementById('c-list');
                        if (cList) setTimeout(() => { cList.scrollTop = cList.scrollHeight; }, 120);
                    }
                }
            } else if (currentHeight > maxViewportHeight) {
                // 可能是地址栏收起导致的高度增加，更新最大高度
                maxViewportHeight = currentHeight;
            }
        });
    }

    // ── iOS 键盘防顶起 + 输入框防遮挡 ──
    // 病根：iOS 键盘弹出时 WebKit 会原生滚动页面，position:fixed 的 .phone-screen
    // 被一起顶出屏幕（整页上移、输入框看不见）。旧修复只在 focusin 后 50ms
    // scrollTo(0,0) 一次——键盘动画要 300ms+，根本顶不回去。
    // 新配方（与 x_bridge.js 同款思路）：
    //   1) 编辑期间持续监听 visualViewport 的 scroll/resize，实时把窗口钉回 0，
    //      并把容器 top/height 对齐到真实可视区（键盘弹出时容器自动收缩，
    //      聊天页底栏等贴底元素会抬到键盘上方）；
    //   2) 键盘动画结束后，把聚焦的输入框滚进 App 自己的滚动容器可视范围。
    if (isIOS) {
        const isEditable = (el) => {
            if (!el) return false;
            const tag = (el.tagName || '').toUpperCase();
            return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable === true;
        };
        let editing = false;
        let restoreTimer = 0;

        const fitToVisual = () => {
            if (!editing) return;
            if (window.scrollY !== 0) window.scrollTo(0, 0);
            if (document.body.scrollTop !== 0) document.body.scrollTop = 0;
            if (!vv) return;
            const top = Math.max(0, Math.round(vv.offsetTop || 0));
            const h = Math.round(vv.height || window.innerHeight);
            const innerH = Math.round(window.innerHeight || h);
            if (top > 0) root.style.setProperty('--app-top', top + 'px');
            else root.style.removeProperty('--app-top');
            // 可视区真的被键盘吃掉一大块才压容器高度（避免和 ios-viewport 的预留带逻辑打架）
            if (h > 0 && innerH - h > 80) root.style.setProperty('--app-vh', h + 'px');
            else root.style.removeProperty('--app-vh');
            // 视口每次变化都重新把聚焦的输入框滚进可视区（键盘动画分多帧，一次不够）
            scheduleReveal();
        };

        // 把聚焦输入框滚进最近的滚动容器可视范围（容器已对齐可视区，不用动 window）
        const revealFocused = () => {
            const el = document.activeElement;
            if (!isEditable(el)) return;
            let node = el.parentElement, scroller = null;
            while (node && node !== document.body) {
                const oy = getComputedStyle(node).overflowY;
                // 必须真的能滚（scrollHeight 大于 clientHeight），跳过 overflow:auto 但内容不溢出的伪滚动容器
                if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 4) { scroller = node; break; }
                node = node.parentElement;
            }
            if (!scroller) return;
            // 键盘弹出时给滚动容器垫上键盘高度，屏幕最底部的输入框也能滚到键盘上方
            if (vv) {
                const kb = Math.round((window.innerHeight || 0) - (vv.height || 0));
                if (kb > 120) {
                    if (scroller.dataset.kbPad === undefined) scroller.dataset.kbPad = scroller.style.paddingBottom || '';
                    scroller.style.paddingBottom = 'max(' + (scroller.dataset.kbPad || '0px') + ', ' + kb + 'px)';
                }
            }
            const sRect = scroller.getBoundingClientRect();
            const eRect = el.getBoundingClientRect();
            if (eRect.top < sRect.top) {
                scroller.scrollTop -= (sRect.top - eRect.top) + 12;
            } else if (eRect.bottom > sRect.bottom) {
                scroller.scrollTop += (eRect.bottom - sRect.bottom) + 12;
            }
        };

        // 键盘动画期间 reveal 要跟着视口变化反复跑，去抖调度
        let revealTimer = 0;
        const scheduleReveal = () => {
            clearTimeout(revealTimer);
            revealTimer = setTimeout(revealFocused, 320);
        };

        document.addEventListener('focusin', (e) => {
            if (!isEditable(e.target)) return;
            editing = true;
            clearTimeout(restoreTimer);
            window.scrollTo(0, 0);
            document.body.scrollTop = 0;
            fitToVisual();
            // 键盘弹出动画约 250-350ms，结束后把输入框滚进可视区（两次兜底 + 视口变化跟随）
            setTimeout(revealFocused, 400);
            setTimeout(revealFocused, 800);
        });

        document.addEventListener('focusout', (e) => {
            if (!isEditable(e.target)) return;
            // 键盘收起动画期间继续贴合，动画结束后恢复常态
            clearTimeout(restoreTimer);
            restoreTimer = setTimeout(() => {
                if (isEditable(document.activeElement)) return; // 期间又聚焦了别的输入框
                editing = false;
                root.style.removeProperty('--app-top');
                root.style.removeProperty('--app-vh');
                // 还原被键盘垫高的滚动容器
                document.querySelectorAll('[data-kb-pad]').forEach(sc => {
                    sc.style.paddingBottom = sc.dataset.kbPad || '';
                    delete sc.dataset.kbPad;
                });
                window.scrollTo(0, 0);
                document.body.scrollTop = 0;
                // 触发 ios-viewport 重新量预留带
                window.dispatchEvent(new Event('resize'));
            }, 400);
        });

        if (vv) {
            vv.addEventListener('scroll', fitToVisual);
            vv.addEventListener('resize', fitToVisual);
        }
    }
}

// 底部导航栏逻辑
function setupBottomNavigation() {
    document.querySelectorAll('.bottom-nav .nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            const targetId = item.getAttribute('data-target');
            if (targetId) {
                // 切换屏幕
                switchScreen(targetId);
                
                // 更新所有底部导航栏的选中状态
                document.querySelectorAll('.bottom-nav .nav-item').forEach(nav => {
                    if (nav.getAttribute('data-target') === targetId) {
                        nav.classList.add('active');
                    } else {
                        nav.classList.remove('active');
                    }
                });
            }
        });
    });

    // 玻璃质感选中胶囊已按需求移除：点击底栏图标不再出现圆形玻璃效果，仅保留图标变色
}

function setupPhoneScreen() {
    const bubble = document.getElementById('burnout-bubble');
    if (bubble) {
        bubble.addEventListener('click', () => {
            document.getElementById('burnout-update-modal').classList.add('visible');
        });
    }
}

/**
 * 功能集面板翻页入场动画：当前页按钮依次弹入
 * 没有 GSAP 时静默跳过
 */
function animateFunctionPage(slide) {
    if (!slide || !window.gsap) return;
    const visibleItems = Array.from(slide.children).filter(el => el.style.display !== 'none');
    if (visibleItems.length === 0) return;
    gsap.fromTo(visibleItems,
        { autoAlpha: 0, y: 12 },
        {
            autoAlpha: 1,
            y: 0,
            duration: 0.3,
            ease: 'power2.out',
            stagger: 0.035,
            overwrite: 'auto',
            clearProps: 'transform,opacity,visibility'
        }
    );
}

// —— 功能集排版：管理功能集已禁用（用户要求），一律默认顺序 + 全部显示 ——
function loadPanelConfig() {
    // 直接返回空配置：不读「管理功能集」保存的 order/hidden，
    // 按钮按原始 DOM 顺序排列，显隐只由按钮自带的 data-panel-rule 决定
    return { order: [], hidden: [] };
}

// 按保存的 order 排位；配置里没有的（其他模块动态注入的新按钮）保持原有相对顺序排在末尾
function orderPanelItems(items, cfg) {
    const rank = {};
    (cfg.order || []).forEach((id, i) => { if (!(id in rank)) rank[id] = i; });
    const placed = [];
    const rest = [];
    items.forEach(el => { (el.id && el.id in rank ? placed : rest).push(el); });
    placed.sort((a, b) => rank[a.id] - rank[b.id]);
    return placed.concat(rest);
}

// 显隐优先级：按钮自带规则 > 管理功能集里的隐藏
// data-panel-rule: '' 跟随配置 / 'hide' 强制隐藏 / 'show' 强制显示
function isPanelItemHidden(el, hiddenSet) {
    const rule = el.dataset ? el.dataset.panelRule : '';
    if (rule === 'hide') return true;
    if (rule === 'show') return false;
    return hiddenSet.has(el.id);
}

function gotoPanelPage(wrapper, index) {
    const width = wrapper.offsetWidth;
    if (width <= 0) return;
    if (window.gsap && window.ScrollToPlugin) {
        // 动画期间临时关掉 scroll-snap，避免吸附打断补间
        wrapper.style.scrollSnapType = 'none';
        gsap.to(wrapper, {
            scrollTo: { x: index * width, autoKill: true },
            duration: 0.42,
            ease: 'power2.inOut',
            onComplete: () => { wrapper.style.scrollSnapType = ''; }
        });
    } else {
        wrapper.scrollTo({ left: index * width, behavior: 'smooth' });
    }
}

// 重新分页：只有可见按钮参与分页，隐藏的按钮不占格子（挂在末页 DOM 里保住引用）
// keepPage=true 时停在当前页，注入/切换会话类型后不会跳回第一页
function layoutFunctionPanelSlides(wrapper, pagination, keepPage) {
    const allItems = Array.from(wrapper.querySelectorAll('.expansion-item'));
    if (allItems.length === 0) return 0;

    const cfg = loadPanelConfig();
    const hiddenSet = new Set(cfg.hidden || []);
    const ordered = orderPanelItems(allItems, cfg);
    ordered.forEach(el => { el.style.display = isPanelItemHidden(el, hiddenSet) ? 'none' : ''; });

    const items = ordered.filter(el => el.style.display !== 'none');
    const hiddenItems = ordered.filter(el => el.style.display === 'none');

    const itemsPerPage = 8;
    const pageCount = Math.max(1, Math.ceil(items.length / itemsPerPage));

    let page = 0;
    if (keepPage === true) {
        page = Math.round(wrapper.scrollLeft / (wrapper.offsetWidth || 1));
    }
    if (page > pageCount - 1) page = pageCount - 1;
    if (page < 0) page = 0;

    const slides = [];
    for (let i = 0; i < pageCount; i++) {
        const slide = document.createElement('div');
        slide.className = 'function-slide';
        items.slice(i * itemsPerPage, (i + 1) * itemsPerPage).forEach(el => slide.appendChild(el));
        if (i === pageCount - 1) hiddenItems.forEach(el => slide.appendChild(el));
        slides.push(slide);
    }
    wrapper.innerHTML = '';
    slides.forEach(slide => wrapper.appendChild(slide));

    if (pagination) {
        pagination.innerHTML = '';
        for (let i = 0; i < pageCount; i++) {
            const dot = document.createElement('span');
            dot.className = 'dot' + (i === page ? ' active' : '');
            dot.addEventListener('click', () => gotoPanelPage(wrapper, i));
            pagination.appendChild(dot);
        }
        pagination.style.display = pageCount > 1 ? '' : 'none';
    }

    wrapper.scrollLeft = page * (wrapper.offsetWidth || 0);
    return pageCount;
}

function setupFunctionPanelSwiper() {
    const panelArea = document.getElementById('panel-function-area');
    if (!panelArea) return;
    const originalGrid = panelArea.querySelector('.expansion-grid');
    if (!originalGrid) return;

    const allItems = Array.from(originalGrid.querySelectorAll('.expansion-item'));
    if (allItems.length === 0) return;

    const swiperContainer = document.createElement('div');
    swiperContainer.className = 'function-swiper-container';

    const wrapper = document.createElement('div');
    wrapper.className = 'function-swiper-wrapper';

    const pagination = document.createElement('div');
    pagination.className = 'function-pagination';

    originalGrid.remove();
    allItems.forEach(el => wrapper.appendChild(el));
    // 排序 + 显隐 + 分页统一交给 layout
    layoutFunctionPanelSlides(wrapper, pagination);

    swiperContainer.appendChild(wrapper);
    swiperContainer.appendChild(pagination);
    panelArea.appendChild(swiperContainer);

    // 记录当前页，只在换页时播放一次入场动画
    let activePageIndex = 0;
    let settleTimer = null;

    function setActivePage(index) {
        const dots = pagination.querySelectorAll('.dot');
        dots.forEach((d, i) => d.classList.toggle('active', i === index));
        activePageIndex = index;
        // 不再播放整页入场动画：每次翻页把按钮隐藏再淡入会产生「闪一下/刷新」感
    }

    // 绑定滚动事件更新 pagination（滚停后才播入场动画，避免拖动中乱跳）
    wrapper.addEventListener('scroll', () => {
        const width = wrapper.offsetWidth;
        if (width <= 0) return;
        const index = Math.round(wrapper.scrollLeft / width);
        const dots = pagination.querySelectorAll('.dot');
        dots.forEach((d, i) => d.classList.toggle('active', i === index));
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => setActivePage(index), 90);
    });

    // 桌面端鼠标拖拽翻页
    let dragStartX = 0;
    let dragCurrentX = 0;
    let isDragging = false;

    wrapper.addEventListener('mousedown', (e) => {
        isDragging = true;
        dragStartX = e.pageX;
        dragCurrentX = dragStartX;
        wrapper.style.scrollBehavior = 'auto';
        wrapper.style.cursor = 'grabbing';
    });

    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        dragCurrentX = e.pageX;
        const diff = dragCurrentX - dragStartX;
        wrapper.scrollLeft = wrapper.scrollLeft - diff;
        dragStartX = dragCurrentX;
        const width = wrapper.offsetWidth;
        if (width > 0) {
            const index = Math.round(wrapper.scrollLeft / width);
            const dots = pagination.querySelectorAll('.dot');
            dots.forEach((d, i) => d.classList.toggle('active', i === index));
        }
    });

    window.addEventListener('mouseup', () => {
        if (!isDragging) return;
        isDragging = false;
        wrapper.style.scrollBehavior = 'smooth';
        wrapper.style.cursor = '';
        const width = wrapper.offsetWidth;
        if (width > 0) {
            const index = Math.round(wrapper.scrollLeft / width);
            wrapper.scrollTo({ left: index * width, behavior: 'smooth' });
            setActivePage(index);
        }
    });

    wrapper.addEventListener('dragstart', (e) => e.preventDefault());
}

// 按钮增减 / 会话类型切换后重排：始终按最新配置重新分页
function refreshFunctionPanelSwiper() {
    const panelArea = document.getElementById('panel-function-area');
    if (!panelArea) return;

    const container = panelArea.querySelector('.function-swiper-container');
    if (!container) {
        setupFunctionPanelSwiper();
        return;
    }
    const wrapper = container.querySelector('.function-swiper-wrapper');
    if (!wrapper) {
        setupFunctionPanelSwiper();
        return;
    }
    layoutFunctionPanelSlides(wrapper, container.querySelector('.function-pagination'), true);
}

window.refreshFunctionPanelSwiper = refreshFunctionPanelSwiper;

// 按最新配置彻底重建加号面板（管理功能集保存后调用）
function rebuildFunctionPanelSwiper() {
    refreshFunctionPanelSwiper();
}

window.rebuildFunctionPanelSwiper = rebuildFunctionPanelSwiper;
