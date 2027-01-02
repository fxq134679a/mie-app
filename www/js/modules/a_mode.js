// --- A 模式 v2：A 原生界面（真实 A 的 DOM 结构），数据与收发走 B 的链路 (js/modules/a_mode.js) ---
(function () {
    'use strict';

    // ==================== 模式开关 ====================
    // URL 参数 ?mode=a / ?mode=mie 可临时强制模式（不动数据库，调试用）
    const urlModeOverride = (() => {
        try {
            const m = new URLSearchParams(location.search).get('mode');
            return (m === 'a' || m === 'mie') ? m : null;
        } catch (e) { return null; }
    })();
    const isEnabled = () => {
        if (urlModeOverride) return urlModeOverride === 'a';
        if (typeof db === 'undefined' || !db) return false;
        // localStorage 镜像最优先：切换时同步写镜像，IDB 保存失败/挂起时以镜像为准
        try {
            const m = localStorage.getItem('mie_ui_mode');
            if (m === 'a') { db.uiMode = 'a'; return true; }
            if (m === 'mie' || m === 'c') return false;
            if (m === null && db.uiMode === 'a') return true;
        } catch (e) { /* ignore */ }
        return db.uiMode === 'a';
    };

    function mirrorMode(mode) {
        try { localStorage.setItem('mie_ui_mode', mode); } catch (e) { /* ignore */ }
    }

    async function toggle() {
        if (typeof db === 'undefined' || !db) return;
        db.uiMode = isEnabled() ? 'mie' : 'a';
        mirrorMode(db.uiMode);
        // 保存最多等 1.5 秒（手机上 IDB 大写入可能挂起）：镜像已同步写好，
        // 就算保存失败/超时也照样刷新，reload 后靠镜像恢复模式
        await Promise.race([
            saveData().catch(function (e) { console.error('[AMode] saveData failed:', e); }),
            new Promise(function (r) { setTimeout(r, 1500); })
        ]);
        // 切换模式不弹底部提示（直接刷新）
        setTimeout(() => location.reload(), 600);
    }

    // ==================== 小工具 ====================
    const chatOf = (id, type) => (type === 'private')
        ? (db.characters || []).find(c => c.id === id)
        : (db.groups || []).find(g => g.id === id);

    function cleanText(raw) {
        let t = String(raw == null ? '' : raw);
        t = t.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').replace(/^<thinking>[\s\S]*/i, '');
        t = t.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^<think>[\s\S]*/i, '');
        if (typeof stripThoughtMarkers === 'function') t = stripThoughtMarkers(t);
        t = t.replace(/\[system:.*?\]/g, '');
        return t.trim();
    }

    // 思维链消息：提取纯思考文本（兼容 reasoning、<thinking> 和 [[THOUGHT:...]]）
    function thinkingTextOf(msg) {
        let t = String((msg && (msg.reasoning || msg.content)) || '');
        if (typeof splitThoughtMarkers === 'function' && /\[\[\s*THOUGHT\s*[:：]/i.test(t)) {
            const parsed = splitThoughtMarkers(t);
            if (parsed.thoughts.length) t = parsed.thoughts.join('\n\n');
        }
        t = t.replace(/<think>[\s\S]*?<\/think>/gi, (m) => m.replace(/<\/?think>/gi, ''))
             .replace(/^<thinking>/i, '').replace(/<\/thinking>$/i, '')
             .replace(/<thinking>/i, '').replace(/<\/thinking>/i, '').trim();
        return t;
    }

    // B 模式不渲染的隐形消息（转账/礼物回执、动态、开屏语、系统情景通知、私聊频道标记等）
    const A_INVISIBLE_RE = new RegExp([
        /\[.*?(?:(?:接收|退回)[\s\S]*?的转账|领取了[\s\S]*?的红包).*?\]/.source,
        /\[.*?已接收礼物\]/.source,
        /\[system:.*?\]/.source,
        /\[系统情景通知[:：].*?\]/.source,
        /\[.*?更新开屏语[:：].*?\]/.source,
        /\[.*?同意了.*?的代付请求\]/.source,
        /\[.*?拒绝了.*?的代付请求\]/.source,
        /\[(?:.*?)\s*(?:发布了一条(?:私密)?(?:带图)?动态|评论了.*?|回复.*?|更新了个性签名)[:：][\s\S]+?\]/.source,
        /用户刚刚发布了一条动态\s*[(（]/.source,   // 外来转换备份的动态评论提示
        /\[Private: [\s\S]*?\]/.source,
        /\[Private-End:.*?\]/.source
    ].join('|'));

    // 状态栏：把角色「状态栏」设置里那条正则命中的指令从正文剥掉（照搬 B 的解析，含 /xxx/gs 写法）
    function stripStatusMarker(text, chat) {
        const sp = chat && chat.statusPanel;
        if (!text || !sp || !sp.enabled || !sp.regexPattern) return text;
        try {
            let pattern = sp.regexPattern;
            let flags = 'gs';
            const mp = pattern.match(/^\/(.*?)\/([a-z]*)$/);
            if (mp) {
                pattern = mp[1];
                flags = mp[2] || 'gs';
                if (!flags.includes('g')) flags += 'g';
            }
            return text.replace(new RegExp(pattern, flags), '').trim();
        } catch (e) {
            console.error('[AMode] 状态栏正则无效:', e);
            return text;
        }
    }

    function displayOf(msg, chat) {
        chat = chat || chatOf(currentChatId, currentChatType);
        const raw = String(msg.content == null ? '' : msg.content);
        // 养崽小螃蟹在聊天里的插话：正常显示在左侧，头像用当时的小螃蟹形象（无框）
        if (msg.isNurseryPet) {
            return { who: 'ai', text: raw, nurseryPet: { art: msg.petArt || '', name: msg.petName || '小团子' } };
        }
        // 状态栏卡片：整条不进聊天流，内容只在顶栏状态面板里看（与 B 一致）
        if (msg.isStatusUpdate) return { who: 'hide', text: '' };
        // 原声语音消息（真实录音）
        if (msg.voiceAudio && msg.voiceAudio.data) {
            return { who: msg.role === 'user' ? 'me' : 'ai', voice: msg.voiceAudio, text: '' };
        }
        // 表情包消息：直接显示贴纸图片（与 PHONE 模式一致，不显示 [xxx发送的表情包：名字] 文本）
        if (msg.stickerData) {
            return { who: msg.role === 'user' ? 'me' : 'ai', imgs: [msg.stickerData] };
        }
        if (msg.role === 'system') return { who: 'sys', text: cleanText(raw) };
        // 角色思维链：面板开启时显示为可展开的 Thinking 条
        if (msg.isThinking || /^\s*<(?:thinking|think)>/i.test(raw)) {
            if (!(chat && chat.thinkingPanelMode === 'on')) return { who: 'hide', text: '' };
            const thoughtText = thinkingTextOf(msg);
            return thoughtText ? { who: 'thought', text: thoughtText } : { who: 'hide', text: '' };
        }
        if (msg.isWithdrawn) {
            const nm = (chat && (chat.remarkName || chat.name)) || '';
            return { who: 'sys', text: msg.role === 'user' ? '你撤回了一条消息' : (nm ? nm + '撤回了一条消息' : '对方撤回了一条消息') };
        }
        // 事件类消息 → 系统通知样式（与 B 一致）
        let m;
        // 群主（用户本人）的群操作在界面上显示为「你」；消息原文仍保留「群主」供角色读取
        const meActorLabel = (actor) => {
            const a = String(actor == null ? '' : actor).trim();
            if (!a) return a;
            if (a === '群主' || a === '我') return '你';
            const meName = chat && chat.me && (chat.me.nickname || chat.me.name);
            if (meName && a === String(meName).trim()) return '你';
            return a;
        };
        if ((m = raw.match(/\[(视频|语音)通话记录[：:](.*?)[；;](.*?)[；;](.*?)\]/)))
            return { who: 'sys', text: (m[1] === '视频' ? '视频通话结束 ' : '语音通话结束 ') + m[3] };
        if ((m = raw.match(/\[(.*?)向(.*?)发起了(视频|语音)通话\]/)))
            return { who: 'sys', text: m[1] + '向' + m[2] + '发起了' + m[3] + '通话' };
        if ((m = raw.match(/\[(.*?)拒绝了(.*?)的(视频|语音)通话\]/)))
            return { who: 'sys', text: m[1] + '拒绝了' + m[2] + '的' + m[3] + '通话' };
        if ((m = raw.match(/\[system-display:([\s\S]+?)\]/)))
            return { who: 'sys', text: m[1].trim() };
        if ((m = raw.match(/\[(.*?)邀请(.*?)加入了群聊\]/)))
            return { who: 'sys', text: meActorLabel(m[1]) + '邀请' + m[2] + '加入了群聊' };
        if ((m = raw.match(/\[(.*?)邀请了(.*?)进入了群聊\]/)))
            return { who: 'sys', text: meActorLabel(m[1]) + '邀请了' + m[2] + '进入了群聊' };
        if ((m = raw.match(/\[(.*?)已将(.*?)移出了群聊\]/))) {
            const a = meActorLabel(m[1]);
            return { who: 'sys', text: a + (a === '你' ? '把' : '已将') + m[2] + '移出了群聊' };
        }
        if ((m = raw.match(/\[(.*?)修改群名为[：:](.*?)\]/)))
            return { who: 'sys', text: meActorLabel(m[1]) + '修改群名为“' + m[2] + '”' };
        // 群头衔仅 PHONE/普通模式使用，A 模式不展示这类历史事件
        if (/^\[群主给[^\]]+?设置了群头衔[：:][^\]]+?\]\s*$/.test(raw) || /^\[群主撤下了[^\]]+?的群头衔\]\s*$/.test(raw))
            return { who: 'hide', text: '' };
        if ((m = raw.match(/\[(.*?)\s*更新状态为\s*[：:]\s*(.*?)\]/))) {
            const stVal = (chat && typeof parseChatStatusUpdate === 'function') ? parseChatStatusUpdate(raw, chat) : '';
            if (chat && stVal) chat.status = stVal;
            return (chat && chat.showStatusUpdateMsg)
                ? { who: 'sys', text: String(m[1]).trim() + ' 更新状态为：' + String(m[2]).trim() }
                : { who: 'hide', text: '' };
        }
        if (A_INVISIBLE_RE.test(raw)) return { who: 'hide', text: '' };

        // 角色点外卖 / 下单：[A为B下单了：配送方式|金额|商品清单] → 渲染外卖卡片（不显示原始指令）
        if ((m = raw.match(/\[(.*?)为(.*?)下单了[：:](.*?)\|(.*?)\|(.*?)\]/))) {
            const ocData = window.ShopOrderCard && window.ShopOrderCard.parse(raw, msg);
            if (ocData) return { who: msg.role === 'user' ? 'me' : 'ai', text: '', orderCard: ocData };
        }

        // 图片 / 表情包
        if ((m = raw.match(/\[(?:.+?)发来的照片\/视频[：:]([\s\S]+?)\]/)) ||
            (m = raw.match(/\[(?:.*?的)?表情包[：:]([\s\S]+?)\]/i)) ||
            (m = raw.match(/\[(?:.+?)发送的表情包[：:]([\s\S]+?)\]/i))) {
            const urls = String(m[1]).split(/[\s,，]+/).map(s => s.trim())
                .filter(s => /^(https?:\/\/[^\s]+\.(?:jpg|jpeg|png|gif|webp|bmp|svg)|data:image\/[a-z]+;base64,)/i.test(s));
            if (urls.length) return { who: msg.role === 'user' ? 'me' : 'ai', imgs: urls };
        }

        let text = cleanText(raw);
        // [xxx的消息：yyy]（兼容半角/全角冒号，与 B 的 textRegex 一致）→ 只留正文
        let wrapName = '';
        const wm = text.match(/\[(.+?)的消息[：:]([\s\S]+?)\]/);
        if (wm) { wrapName = wm[1].trim(); text = wm[2].trim(); }
        text = text.replace(/\[发送时间[:：].*?\]/g, '').trim();
        // 触感空间：<touch strokes="n" span="s">…</touch> → 触摸徽章 + 剩余文字
        const tm = text.match(/<touch\s+strokes="(\d+)"\s+span="([\d.]+)s">([\s\S]*?)<\/touch>\s*([\s\S]*)$/);
        if (tm) {
            return {
                who: msg.role === 'user' ? 'me' : 'ai',
                text: tm[4].trim(),
                touch: { strokes: +tm[1], span: tm[2], detail: tm[3].replace(/^[（(].*?[)）]\s*/, '').trim() }
            };
        }
        if (!text && msg.parts) text = msg.parts.filter(p => p.type === 'text').map(p => p.text).join('');
        if (msg.role === 'user') {
            if (typeof applyChatPresetRegex === 'function') {
                try { text = applyChatPresetRegex(text, chat, 'user', undefined, 'display'); } catch (e) { /* 忽略 */ }
            }
            return { who: 'me', text };
        }
        // 开屏语指令不显示在聊天流里
        text = text.replace(/\[.*?更新开屏语[:：][\s\S]*?\]/g, '').trim();
        // 状态栏卡片指令（角色「状态栏」设置里的正则）不进气泡，内容只在顶栏状态面板里看
        text = stripStatusMarker(text, chat);
        let name = '';
        if (chat && chat.members && msg.senderId) {
            const mem = chat.members.find(x => x.id === msg.senderId);
            if (mem) name = mem.groupNickname || mem.name || '';
        }
        // 群聊里成员查不到时，用 [xx的消息：] 包装里的名字兜底
        if (!name && wrapName && chat && chat.members) name = wrapName;
        // 炼金术：纯文本正则（显示前）
        if (window.Alchemy && typeof window.Alchemy.applyText === 'function') {
            try { text = window.Alchemy.applyText(text, 'display', 'ai', chat); } catch (e) { /* 忽略 */ }
        }
        // 聊天预设正则「显示时」：只改显示，不改存档
        if (typeof applyChatPresetRegex === 'function') {
            try { text = applyChatPresetRegex(text, chat, 'ai', undefined, 'display'); } catch (e) { /* 忽略 */ }
        }
        return { who: 'ai', text, name };
    }

    function fmtTime(ts) {
        const d = new Date(ts);
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const today = new Date().toDateString() === d.toDateString();
        if (today) return hh + ':' + mm;
        return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh + ':' + mm;
    }

    // ==================== A 应用外壳 ====================
    const ICONS = {
        menu: '<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/>',
        dots: '<circle cx="12" cy="5" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.7" fill="currentColor" stroke="none"/>',
        plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
        sticker: '<circle cx="12" cy="12" r="9"/><path d="M8.7 9.7h.01M15.3 9.7h.01" stroke-width="2.5"/><path d="M8.2 13.9c1 1.35 2.25 2.05 3.8 2.05s2.8-.7 3.8-2.05"/>',
        up: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
        stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
        back: '<line x1="15" y1="5" x2="8" y2="12"/><line x1="8" y1="12" x2="15" y2="19"/>',
        // 与功能面板「语音」按钮同款麦克风图标（实心，不走 stroke）
        voice: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg>'
    };
    const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
    const REPLY_TRIGGER_HTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2c.55 4.55 4.25 8.25 8.8 8.8-4.55.55-8.25 4.25-8.8 8.8-.55-4.55-4.25-8.25-8.8-8.8 4.55-.55 8.25-4.25 8.8-8.8Z"/></svg>';

    function buildAApp() {
        if (document.getElementById('a-app')) return;
        const app = document.createElement('div');
        app.id = 'a-app';
        app.innerHTML = `
            <div id="a-bgimg"></div>
            <header class="a-header">
                <button class="a-iconbtn" id="a-menu-btn" title="聊天列表">${svg(ICONS.menu)}</button>
                <div class="a-title"><h1 id="a-name"></h1><div class="sub" id="a-sub"></div></div>
                <button class="a-iconbtn" id="a-dots-btn" title="设置">${svg(ICONS.dots)}</button>
            </header>
            <div id="a-log"></div>
            <footer class="a-foot">
                <div class="a-typing" id="a-typing"><span class="a-typing-text">对方正在输入</span><span class="a-typing-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></div>
                <div id="a-sticker-slot"></div>
                <div class="a-composer">
            <div id="a-expansion-slot"></div>
            <textarea id="a-box" rows="1" placeholder="说点什么…" autocomplete="off"></textarea>
                    <div class="a-ctlrow">
                        <button class="a-ctl" id="a-plus" title="功能面板">${svg(ICONS.plus)}</button>
                        <button class="a-ctl" id="a-voice" title="语音" aria-label="语音" aria-pressed="false" data-state="idle"><span class="a-voice-mic" aria-hidden="true">${ICONS.voice}</span><span class="a-voice-orb" aria-hidden="true"></span><span class="a-vp-capsule" aria-hidden="true"></span><span class="a-vp-glyph" aria-hidden="true"><span class="a-vp-stop"></span></span><span class="a-vp-time" aria-hidden="true">0:00</span><canvas class="a-vp-wave" aria-hidden="true"></canvas><span class="a-vp-cancel" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6 8.5 12l6 6"/></svg><span>取消</span></span></button>
                        <button class="a-ctl" id="a-sticker" title="表情" aria-label="表情" aria-pressed="false">${svg(ICONS.sticker)}</button>
                        <span class="a-gap"></span>
                        <span class="a-reply-reserve" aria-hidden="true"></span>
                        <span class="a-sling-slot" id="a-sling-slot"></span>
                        <button class="a-send" id="a-send" title="发送" data-glass-skip>${svg(ICONS.up)}</button>
                    </div>
                </div>
            </footer>
        `;
        document.body.appendChild(app);
        applyTitleCenter();

        /* 滑动消息列表时先临时关掉顶栏/输入栏的实时毛玻璃，停手一会儿再恢复：
           模糊每帧都要重算，滚动长列表时最吃手机 GPU；这个开关只影响滑动那一下 */
        const aLogEl = document.getElementById('a-log');
        bindAMessageLongPress(aLogEl);
        let aScrollIdleTimer = 0;
        if (aLogEl) {
            aLogEl.addEventListener('scroll', () => {
                if (!app.classList.contains('a-scrolling')) app.classList.add('a-scrolling');
                clearTimeout(aScrollIdleTimer);
                aScrollIdleTimer = setTimeout(() => app.classList.remove('a-scrolling'), 140);
            }, { passive: true });
        }

        document.getElementById('a-menu-btn').addEventListener('click', openDrawer);
        document.getElementById('a-dots-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            aOpenSettings();
        });

        const box = document.getElementById('a-box');
        const send = document.getElementById('a-send');
        /* 点发送键时不抢走输入框焦点，键盘保持打开，可以接着发下一句 */
        send.addEventListener('mousedown', (e) => e.preventDefault());
        send.addEventListener('click', () => {
            /* 闪电边框模式：角色回复中发送键变成停止方块，点一下暂停（中止）本轮生成 */
            if (send.classList.contains('a-stop-mode')) {
                if (typeof abortAiReply === 'function') {
                    try { abortAiReply(); } catch (e) { console.error('[AMode] abort failed:', e); }
                }
                /* 点击瞬间就收起闪电、箭头复位；请求中止完成后 done() 再做一次兜底清理 */
                stopAElectricRun();
                return;
            }
            aSend(false);
            const b = document.getElementById('a-box');
            if (b) { try { b.focus({ preventScroll: true }); } catch (e) { try { b.focus(); } catch (e2) { /* ignore */ } } }
        });
        box.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); aSend(false); }
        });
        box.addEventListener('input', () => {
            box.style.height = 'auto';
            box.style.height = Math.min(box.scrollHeight, 120) + 'px';
        });
        box.addEventListener('focus', () => refreshAReplyTrigger());
        box.addEventListener('blur', () => setTimeout(refreshAReplyTrigger, 0));
        /* 点聊天页空白处：收起键盘（输入框失焦），之后才会出现底栏的星芒回复按钮 */
        app.addEventListener('pointerdown', (e) => {
            const b = document.getElementById('a-box');
            if (!b || document.activeElement !== b) return;
            const t = e.target;
            if (!t || typeof t.closest !== 'function') return;
            if (t.closest('.a-composer, #chat-expansion-panel, .a-title, button, a, input, textarea, select, summary, [contenteditable="true"], .a-touch, .a-imgs, .a-mact, .cot-think-panel')) return;
            b.blur();
        });
        document.getElementById('a-plus').addEventListener('click', openExpansionPanel);
        document.getElementById('a-sticker').addEventListener('click', toggleAStickerPanel);
        /* 加号右边的语音快捷按钮：不再打开旧语音弹窗；点击后在原位向右展开 Voice Pill，本地识别直接写入输入框 */
        setupAVoicePill();
        document.querySelector('.a-title').addEventListener('click', openAStatus);
    }

    const displayName = (chat) => (chat && chat.remarkName) ? chat.remarkName : (chat ? chat.name : '');

    function updateAHeader() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const name = document.getElementById('a-name');
        const sub = document.getElementById('a-sub');
        if (name) name.textContent = displayName(chat);
        if (sub) sub.textContent = currentChatType === 'group'
            ? ((chat.members || []).length + ' 个成员')
            : (chat.status || '在线');
    }

    // ==================== 状态面板（点顶栏名字下方的状态打开） ====================
    // 数据与 B 的 #char-status-btn 同源：历史 → 当前状态；B 的浮层在 B 页面里，
    // A 外壳盖在它上面（z-index 1400 > 1000），所以这里挂一个同款式、同 class 的浮层。

    function statusSlides(char) {
        const sp = char.statusPanel || {};
        if ((sp.history || []).length) return sp.history.slice().reverse();
        if (sp.currentStatusHtml) return [{ html: sp.currentStatusHtml, timestamp: Date.now() }];
        return [];
    }

    function aStatusOverlay() {
        let ov = document.getElementById('a-status-overlay');
        if (ov) return ov;
        ov = document.createElement('div');
        ov.id = 'a-status-overlay';
        ov.className = 'status-panel-overlay';
        ov.style.cssText = 'position:fixed;z-index:1600;';
        ov.innerHTML = '<div class="status-panel-content" id="a-status-content"></div>';
        document.body.appendChild(ov);
        ov.addEventListener('click', e => {
            const q = e.target.closest && e.target.closest('[data-send-msg]');
            if (q) {
                const text = (q.dataset.sendMsg || '').trim();
                const box = document.getElementById('a-box');
                if (text && box) { box.value = text; aSend(true); }
                ov.classList.remove('visible');
                return;
            }
            // 状态卡片里的可点元素不算「空白」，其余点哪儿都关
            if (e.target.closest && e.target.closest('button, a, input, iframe')) return;
            ov.classList.remove('visible');
        });
        return ov;
    }

    function closeAStatus() {
        const ov = document.getElementById('a-status-overlay');
        if (ov) ov.classList.remove('visible');
    }

    function openAStatus() {
        if (currentChatType !== 'private') return;
        const char = (db.characters || []).find(c => c.id === currentChatId);
        if (!char) return;
        const ov = aStatusOverlay();
        const content = document.getElementById('a-status-content');
        content.innerHTML = '';
        const slides = statusSlides(char);
        if (!slides.length) {
            content.innerHTML = '<p style="text-align:center; color:#999;">暂无状态信息</p>';
            ov.classList.add('visible');
            return;
        }
        const tpl = html => (typeof processTemplate === 'function' ? processTemplate(html, char) : String(html || ''));
        const swiper = document.createElement('div');
        swiper.className = 'status-swiper';
        slides.forEach(() => {
            const slide = document.createElement('div');
            slide.className = 'status-slide';
            const inner = document.createElement('div');
            inner.className = 'status-slide-inner';
            slide.appendChild(inner);
            swiper.appendChild(slide);
        });
        const indicator = document.createElement('div');
        indicator.className = 'status-indicator';
        indicator.textContent = '1 / ' + slides.length;
        content.appendChild(swiper);
        content.appendChild(indicator);

        const load = i => {
            if (i < 0 || i >= slides.length) return;
            const slide = swiper.children[i];
            const inner = slide && slide.firstChild;
            if (!inner || inner.hasChildNodes()) return;
            const html = String(slides[i].html || '');
            if (html.includes('<!DOCTYPE html>') || html.includes('<html') || html.includes('<style') || html.includes('<script')) {
                const f = document.createElement('iframe');
                f.setAttribute('sandbox', 'allow-scripts');
                f.style.cssText = 'width:100%;height:100%;min-height:80vh;border:none;background:transparent;display:block;';
                f.srcdoc = tpl(html);
                inner.appendChild(f);
            } else {
                inner.innerHTML = tpl(html);
            }
        };
        const last = slides.length - 1;
        load(last);
        if (last > 0) load(last - 1);
        if (last > 1) load(last - 2);
        swiper.addEventListener('scroll', () => {
            const w = swiper.offsetWidth || 1;
            const idx = Math.round(swiper.scrollLeft / w);
            indicator.textContent = (idx + 1) + ' / ' + slides.length;
            for (let i = idx - 2; i <= idx + 2; i++) load(i);
        });
        ov.classList.add('visible');
        setTimeout(() => {
            swiper.style.scrollBehavior = 'auto';
            swiper.scrollLeft = swiper.scrollWidth;
            indicator.textContent = slides.length + ' / ' + slides.length;
            setTimeout(() => { swiper.style.scrollBehavior = 'smooth'; }, 50);
        }, 0);
    }

    // 聊天背景（只取 B 的聊天设置 → 聊天背景 char.chatBg / group.chatBg；壁纸保持清晰，不再做模糊）
    let _aAppliedBgKey = null;
    function applyChatBg(chat) {
        const el = document.getElementById('a-bgimg');
        if (!el) return;
        let bg = '';
        try { bg = chat && chat.chatBg ? String(chat.chatBg) : ''; } catch (e) { /* ignore */ }
        // 同一个壁纸只贴一次、只采样一次：aSync 每次触发都会调用这里，重复贴图/重采样很浪费
        const _bgKey = bg ? ('bg:' + bg) : 'none';
        if (_aAppliedBgKey === _bgKey) return;
        _aAppliedBgKey = _bgKey;
        el.dataset.bg = bg;
        el.style.backgroundImage = bg ? 'url("' + bg.replace(/"/g, '%22') + '")' : 'none';
        el.classList.toggle('on', !!bg);
        // Claude 模式聊天壁纸模糊已关闭：始终清晰显示
        el.style.filter = '';
        el.classList.remove('blurred');
        // 顶栏透明了，壁纸深浅决定顶栏文字用深墨还是浅墨
        sampleHeaderInk(bg);
        // 背景变了 → 重新采样玻璃三带（规范 §4）
        _lgCurrentBg = bg;
        refreshGlassSample();
    }

    /* 设置里改了聊天背景后立刻贴到 Claude 聊天页 */
    function refreshChatBg() {
        try { applyChatBg(chatOf(currentChatId, currentChatType)); } catch (e) { /* ignore */ }
    }
    /* Claude 模式不再支持聊天壁纸模糊：设置里拖动模糊度时保持壁纸清晰 */
    function previewChatBgBlur() {
        const el = document.getElementById('a-bgimg');
        if (!el) return;
        el.style.filter = '';
        el.classList.remove('blurred');
    }

    /* 壁纸顶部一条的平均亮度决定顶栏墨色：偏暗用浅墨（加 a-head-light），偏亮用默认深墨 */
    let _hdInkFor = null;
    function sampleHeaderInk(src) {
        const app = document.getElementById('a-app');
        if (!app) return;
        const set = (light) => app.classList.toggle('a-head-light', !!light);
        if (!src) { _hdInkFor = null; set(false); return; }
        if (_hdInkFor === src) return;
        _hdInkFor = src;
        try {
            const img = new Image();
            img.onload = () => {
                try {
                    const c = document.createElement('canvas');
                    const W = 20, H = 12;
                    c.width = W; c.height = H;
                    const g = c.getContext('2d');
                    g.drawImage(img, 0, 0, W, H);            // 整图压到 20×12，顶上 3 行≈顶栏覆盖区域
                    const data = g.getImageData(0, 0, W, 3).data;
                    let sum = 0, n = 0;
                    for (let i = 0; i < data.length; i += 4) {
                        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
                        n++;
                    }
                    set(n ? (sum / n) < 148 : false);
                } catch (e) { set(false); }               // 跨域图污染画布 → 维持深墨
            };
            img.onerror = () => set(false);
            img.src = src;
        } catch (e) { set(false); }
    }

    // ==================== 消息渲染（A 样式） ====================
    function bubbleOff() {
        try { return (db && db.aModeBubble === 'off'); } catch (e) { return false; }
    }
    function timeDivider(ts) {
        const d = document.createElement('div');
        d.className = 'a-time';
        d.textContent = fmtTime(ts);
        return d;
    }

    // ==================== 原声语音气泡（真实录音播放） ====================
    let aVoiceAudioEl = null;
    let aPlayingVoiceId = null; // 正在播放的消息 id（跨重渲染保留播放态）
    function buildAVoiceBubble(va, msgId) {
        const b = document.createElement('div');
        b.className = 'a-voice' + (msgId && msgId === aPlayingVoiceId ? ' playing' : '');
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>' +
            '<span class="a-voice-dur">' + (va.duration || 1) + '"</span>' +
            '<span class="a-voice-wave"><i></i><i></i><i></i></span>';
        b.addEventListener('click', () => {
            if (b.classList.contains('playing')) {
                if (aVoiceAudioEl) aVoiceAudioEl.pause();
                return;
            }
            document.querySelectorAll('.a-voice.playing').forEach(x => x.classList.remove('playing'));
            if (aVoiceAudioEl) { aVoiceAudioEl.pause(); }
            aVoiceAudioEl = new Audio(va.data);
            aVoiceAudioEl.addEventListener('ended', () => { b.classList.remove('playing'); if (aPlayingVoiceId === msgId) aPlayingVoiceId = null; });
            aVoiceAudioEl.addEventListener('error', () => { b.classList.remove('playing'); if (aPlayingVoiceId === msgId) aPlayingVoiceId = null; });
            aVoiceAudioEl.addEventListener('pause', () => { b.classList.remove('playing'); if (aPlayingVoiceId === msgId) aPlayingVoiceId = null; });
            b.classList.add('playing');
            if (msgId) aPlayingVoiceId = msgId;
            aVoiceAudioEl.play().catch(() => { b.classList.remove('playing'); if (aPlayingVoiceId === msgId) aPlayingVoiceId = null; });
        });
        return b;
    }

    // ==================== 星尘雾：A 模式分段 ====================
    /* dust 是相对 text 的 [起,止] 区间，把区间包成 .mie-dust span（画布引擎认这个类）。
       aSync 是整段 innerHTML 重建，雾的揭开状态记在 revealedDust 里（键=消息id+段序号），
       重渲染后按它恢复 .open，不然点开的句子下一帧又被雾回去 */
    const revealedDust = new Set();
    function wrapAText(chat, text, dust, rk) {
        const frag = document.createDocumentFragment();
        const seg = (str, fogged, dk) => {
            if (!str) return;
            if (fogged) {
                const sp = document.createElement('span');
                sp.className = 'mie-dust';
                if (dk) {
                    sp.dataset.dk = dk;
                    if (revealedDust.has(dk)) sp.classList.add('open');
                }
                sp.textContent = str;
                frag.appendChild(sp);
            } else {
                frag.appendChild(document.createTextNode(str));
            }
        };
        const len = text.length;
        const ranges = (Array.isArray(dust) ? dust : [])
            .filter(r => Array.isArray(r))
            .map(r => [Math.max(0, Math.min(len, r[0] | 0)), Math.max(0, Math.min(len, r[1] | 0))])
            .filter(r => r[1] > r[0])
            .sort((a, b) => a[0] - b[0]);
        if (!ranges.length) { seg(text, false); return frag; }
        let cursor = 0;
        let idx = 0;
        for (const [s, e] of ranges) {
            if (s < cursor) continue;
            seg(text.slice(cursor, s), false);
            seg(text.slice(s, e), true, (rk || '') + idx);
            idx++;
            cursor = e;
        }
        seg(text.slice(cursor), false);
        return frag;
    }

    /* #a-log 事件委托（只绑一次）：星尘雾点击揭开/藏回 */
    let aDictBound = false;
    function bindADictHandlers() {
        if (aDictBound) return;
        const log = document.getElementById('a-log');
        if (!log) return;
        aDictBound = true;

        log.addEventListener('click', (e) => {
            /* 星尘雾：点一下揭开/藏回。引擎只负责动画，这里记录揭开状态，
               aSync 整段重建后靠 dataset.dk 恢复 */
            const dust = e.target.closest('.mie-dust');
            if (dust && dust.dataset.dk) {
                /* 不 stopPropagation：后面的画布引擎还要接同一事件去做化开动画 */
                const revealing = !dust.classList.contains('open');
                if (revealing) revealedDust.add(dust.dataset.dk);
                else revealedDust.delete(dust.dataset.dk);
            }
        });
    }

    /* aSync 快照去重：aSync 每次都 log.innerHTML='' 全量重建所有消息 DOM，
       群聊几百条时一次重建就是上百毫秒；而重建又会改变元素 class →
       触发 setupScreenWatcher 的 MutationObserver → updateOverlay → scheduleSync
       → 再全量重建……无限循环把主线程打满（表现为整个页面巨卡、滑动解锁后像"进不去"）。
       对齐 cSync 的做法：数据快照没变就不重建；B 侧 hook（renderMessages 等）显式标脏。 */
    let aSyncSnap = '';
    let aSyncDirty = true;
    /* Claude 模式消息分页：与 B（phone）模式一致，默认只渲染最近 MESSAGES_PER_PAGE 条，
       点顶部「加载更早的消息」再一页一页往前加载；换会话/重进聊天重置回第一页 */
    let aPageFirst = -1;
    let aPageChatKey = '';
    let aKeepScroll = null;
    function aPageSize() {
        return (typeof MESSAGES_PER_PAGE !== 'undefined' && MESSAGES_PER_PAGE > 0) ? MESSAGES_PER_PAGE : 50;
    }
    function aResetPage() {
        aPageFirst = -1;
        aPageChatKey = '';
        aKeepScroll = null;
        aSyncDirty = true;
    }
    function aLoadOlder() {
        const log = document.getElementById('a-log');
        if (!log || aPageFirst <= 0) return;
        aKeepScroll = { h: log.scrollHeight, top: log.scrollTop };
        aPageFirst = Math.max(0, aPageFirst - aPageSize());
        aSyncDirty = true;
        scheduleSync();
    }
    /* 已经点了星芒 / 正在等角色回复的会话（按 chatType:chatId 记）：
       点完星芒后就算 aSync 重建也不能把图标又画出来；换会话不互相影响 */
    const aReplyPending = new Set();
    /* 最近一次渲染出来的最后一条真正消息是谁说的：'me' 时（且输入框没在输入、也没在等回复）才显示星芒 */
    let aLastTalkWho = null;
    /* 触感空间：气泡里的触摸徽章（点一下展开译文，和 C 模式同一套 .ts-chip） */
    function buildATouchBubble(info) {
        const wrap = document.createElement('div');
        wrap.className = 'a-touch';
        const chip = document.createElement('span');
        chip.className = 'ts-chip';
        chip.dataset.tsDetail = info.touch.detail;
        chip.textContent = '👆 ' + info.touch.strokes;
        const dur = document.createElement('i');
        dur.textContent = info.touch.span + 's';
        chip.appendChild(dur);
        wrap.appendChild(chip);
        if (info.text) {
            const rest = document.createElement('div');
            rest.className = 'ts-rest';
            rest.textContent = info.text;
            wrap.appendChild(rest);
        }
        return wrap;
    }
    function buildThoughtPanel(item, chat) {
        const t = (item && typeof item === 'object') ? item : { id: '', text: String(item == null ? '' : item), ts: 0 };
        if (chat && chat.cotStyle === 'thoughtline' && window.ThoughtLine) {
            const tl = document.createElement('div');
            tl.className = 'thought-line';
            const ts = Number(t.ts) || 0;
            // 回复正文输出完成后才渲染思考消息：直接完成态，点击展开思维链正文
            try { window.ThoughtLine.attach(tl, t.id || ('atk' + ts), t.text || '', { working: false, elapsedMs: Number(t.durationMs) || 0 }); } catch (e) { /* ignore */ }
            return tl;
        }
        const panel = document.createElement('details');
        panel.className = 'cot-think-panel';
        panel.innerHTML = '<summary><span class="cot-think-caret" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4 2.9 L8.9 6 L4 9.1 Z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg></span><span class="cot-think-label">Thinking</span></summary>';
        const tbody = document.createElement('div');
        tbody.className = 'cot-think-body';
        tbody.textContent = t.text || '';
        panel.appendChild(tbody);
        return panel;
    }

    /* 底栏发送键左边的「让 TA 回一句」星芒按钮：
       只有输入框失焦（键盘收起）、最后一条是自己发的、且没在等回复时才出现；
       点下去立刻收起图标并让角色回复。玻璃效果复用 #a-send 的 GlassButton 配置。 */
    function dismissAReplyTrigger() {
        const btn = document.querySelector('#a-app .a-reply-trigger');
        const row = document.querySelector('#a-app .a-ctlrow');
        if (row) row.classList.remove('has-reply-trigger');
        if (!btn) return;
        try {
            if (btn.__agController && typeof btn.__agController.destroy === 'function') btn.__agController.destroy();
        } catch (e) { /* ignore */ }
        btn.remove();
    }

    // ==================== 闪电边框（Claude 模式 · 底栏输入框） ====================
    // 开关和参数都按角色保存在角色对象上（chat.aElectricBorder / chat.aElectricOptions），
    // 开启后点星芒触发回复时出现 React Bits ElectricBorder，只在该角色窗口生效；
    // 同时发送键箭头变停止方块；回复完成/点方块中止/开关关闭后淡出并恢复箭头。
    let aElectricRun = false;
    let aElectricRunKey = '';
    let aElectricFadeToken = 0;
    let aElectricCtrl = null;
    let aElectricPreviewCtrl = null;
    let aElectricSaveTimer = 0;
    let aElectricRefreshUI = null;
    const A_EB_MIGRATED_KEY = 'mie_a_electric_per_char_v1';
    const A_EB_DEFAULTS = Object.freeze({
        color: '#e4e4e7', preset: 'silver', speed: 1, chaos: 0.25, spread: 0.3,
        thickness: 1.5, strands: 2, glow: 0.4, intensity: 0.8, arcs: 0,
        flicker: 0.15, borderRadius: 24, offset: 0, cursorRadius: 90,
        interactive: false, intro: true
    });
    const A_EB_PRESETS = [
        { id: 'silver', label: 'Silver 银色', color: '#e4e4e7' },
        { id: 'ice', label: 'Cyan 冰蓝', color: '#7df9ff' },
        { id: 'violet', label: 'Violet 紫电', color: '#a78bfa' },
        { id: 'amber', label: 'Amber 琥珀', color: '#ffb347' },
        { id: 'emerald', label: 'Emerald 翡翠', color: '#34d399' },
        { id: 'rose', label: 'Rose 玫红', color: '#ff6b9d' }
    ];
    const A_EB_SLIDERS = [
        { key: 'speed', label: '速度', min: 0.1, max: 3, step: 0.05, unit: '' },
        { key: 'chaos', label: '混乱度', min: 0, max: 2, step: 0.01, unit: '' },
        { key: 'spread', label: '扩散', min: 0, max: 2, step: 0.01, unit: '' },
        { key: 'thickness', label: '粗细', min: 0.5, max: 6, step: 0.1, unit: 'px' },
        { key: 'strands', label: '电流股数', min: 1, max: 6, step: 1, unit: '' },
        { key: 'glow', label: '发光', min: 0, max: 3, step: 0.01, unit: '' },
        { key: 'intensity', label: '强度', min: 0, max: 2, step: 0.01, unit: '' },
        { key: 'arcs', label: '电弧', min: 0, max: 4, step: 0.1, unit: '' },
        { key: 'flicker', label: '闪烁', min: 0, max: 1, step: 0.01, unit: '' },
        { key: 'borderRadius', label: '圆角', min: 0, max: 48, step: 1, unit: 'px' },
        { key: 'offset', label: '偏移', min: -16, max: 24, step: 1, unit: 'px' },
        { key: 'cursorRadius', label: '光标半径', min: 30, max: 200, step: 1, unit: 'px' }
    ];
    const A_EB_SLIDER_MAP = {};
    A_EB_SLIDERS.forEach(s => { A_EB_SLIDER_MAP[s.key] = s; });
    function aEbStepDecimals(step) {
        const t = String(step);
        return t.indexOf('.') >= 0 ? t.split('.')[1].length : 0;
    }
    function aEbFormatVal(meta, v) {
        const dec = aEbStepDecimals(meta.step);
        const n = dec > 0 ? Number(Number(v).toFixed(dec)) : Math.round(Number(v));
        return String(n) + (meta.unit || '');
    }
    function aEbNormalizeNum(key, raw) {
        const meta = A_EB_SLIDER_MAP[key];
        if (!meta) return Number(raw) || 0;
        let v = Number(raw);
        if (!isFinite(v)) v = A_EB_DEFAULTS[key];
        v = Math.max(meta.min, Math.min(meta.max, v));
        if (meta.step >= 1) v = Math.round(v);
        else v = Number(v.toFixed(aEbStepDecimals(meta.step)));
        return v;
    }
    function aEbPresetForColor(color) {
        const c = String(color || '').toLowerCase();
        const hit = A_EB_PRESETS.find(p => p.color.toLowerCase() === c);
        return hit ? hit.id : 'custom';
    }
    function aElectricMigrateLegacy(chat) {
        if (!chat || !chat.id) return;
        let done = false;
        try { done = localStorage.getItem(A_EB_MIGRATED_KEY) === '1'; } catch (e) { /* ignore */ }
        if (done) return;
        try { localStorage.setItem(A_EB_MIGRATED_KEY, '1'); } catch (e) { /* ignore */ }
        let legacyOn = false;
        let legacyOpts = null;
        try {
            legacyOn = db && db.aModeElectricBorder === true;
            legacyOpts = (db && db.aModeElectricOptions && typeof db.aModeElectricOptions === 'object') ? db.aModeElectricOptions : null;
        } catch (e) { /* ignore */ }
        if (!legacyOn && !legacyOpts) return;
        if (chat.aElectricBorder === undefined) chat.aElectricBorder = legacyOn;
        if (!chat.aElectricOptions && legacyOpts) {
            const o = {
                color: legacyOpts.color, preset: legacyOpts.preset,
                interactive: legacyOpts.interactive, intro: legacyOpts.intro
            };
            A_EB_SLIDERS.forEach(meta => { if (legacyOpts[meta.key] != null) o[meta.key] = legacyOpts[meta.key]; });
            chat.aElectricOptions = o;
        }
        try {
            if (db) {
                db.aModeElectricBorder = false;
                db.aModeElectricOptions = null;
            }
        } catch (e) { /* ignore */ }
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
    }
    function aElectricTargetChat(chatArg) {
        if (chatArg && typeof chatArg === 'object') return chatArg;
        try {
            if (currentChatType !== 'private' || !currentChatId) return null;
            const chat = (db.characters || []).find(c => c && c.id === currentChatId) || null;
            if (chat) aElectricMigrateLegacy(chat);
            return chat;
        } catch (e) { return null; }
    }
    function aElectricGetOptions(chatArg) {
        const d = A_EB_DEFAULTS;
        const chat = aElectricTargetChat(chatArg);
        const raw = (chat && chat.aElectricOptions && typeof chat.aElectricOptions === 'object') ? chat.aElectricOptions : {};
        const color = /^#[0-9a-f]{6}$/i.test(raw.color || '') ? String(raw.color).toLowerCase() : d.color;
        const preset = typeof raw.preset === 'string' && raw.preset ? raw.preset : aEbPresetForColor(color);
        const out = { color, preset, interactive: raw.interactive === true, intro: raw.intro !== false };
        A_EB_SLIDERS.forEach(meta => { out[meta.key] = aEbNormalizeNum(meta.key, raw[meta.key] != null ? raw[meta.key] : d[meta.key]); });
        return out;
    }
    function aElectricEnabled(chatArg) {
        const chat = aElectricTargetChat(chatArg);
        return !!(chat && chat.aElectricBorder === true);
    }
    function aElectricSyncPreview(opts) {
        const o = opts || aElectricGetOptions();
        const box = document.getElementById('a-eb-preview');
        if (box) box.style.borderRadius = o.borderRadius + 'px';
        if (aElectricPreviewCtrl && typeof aElectricPreviewCtrl.setOptions === 'function') {
            try { aElectricPreviewCtrl.setOptions(o); } catch (e) { /* ignore */ }
        }
    }
    function aElectricEnsurePreview() {
        const box = document.getElementById('a-eb-preview');
        if (!box || !window.AElectricBorder || typeof window.AElectricBorder.create !== 'function') return null;
        if (aElectricPreviewCtrl && aElectricPreviewCtrl.canvas && aElectricPreviewCtrl.canvas.isConnected && aElectricPreviewCtrl.canvas.parentNode === box) {
            aElectricSyncPreview();
            try { aElectricPreviewCtrl.setActive(true); } catch (e) { /* ignore */ }
            box.classList.add('a-eb-on');
            return aElectricPreviewCtrl;
        }
        const opts = Object.assign({}, aElectricGetOptions(), { active: true, intro: true, theme: 'dark', glowColor: null });
        aElectricPreviewCtrl = window.AElectricBorder.create(box, opts);
        if (aElectricPreviewCtrl) {
            box.classList.add('a-eb-on');
            try { aElectricPreviewCtrl.refresh(); } catch (e) { /* ignore */ }
        }
        return aElectricPreviewCtrl;
    }
    function aElectricPersist(immediate) {
        if (aElectricSaveTimer) { clearTimeout(aElectricSaveTimer); aElectricSaveTimer = 0; }
        if (immediate) {
            try { saveData(); } catch (e) { /* ignore */ }
        } else {
            aElectricSaveTimer = setTimeout(() => {
                aElectricSaveTimer = 0;
                try { saveData(); } catch (e) { /* ignore */ }
            }, 220);
        }
    }
    function aElectricApplyOptions(patch, immediate, chatArg) {
        const chat = aElectricTargetChat(chatArg);
        const next = Object.assign({}, aElectricGetOptions(chat), patch || {});
        if (patch && patch.color != null && patch.preset == null) next.preset = aEbPresetForColor(next.color);
        if (chat) chat.aElectricOptions = next;
        else if (db) db.aModeElectricOptions = next;
        if (aElectricCtrl && typeof aElectricCtrl.setOptions === 'function') {
            try { aElectricCtrl.setOptions(next); } catch (e) { /* ignore */ }
        }
        aElectricSyncPreview(next);
        aElectricPersist(!!immediate);
        return next;
    }
    function aEnsureElectric() {
        const composer = document.querySelector('#a-app .a-composer');
        if (!composer || !window.AElectricBorder || typeof window.AElectricBorder.create !== 'function') return null;
        const opts = aElectricGetOptions();
        if (aElectricCtrl && aElectricCtrl.canvas && aElectricCtrl.canvas.isConnected && aElectricCtrl.canvas.parentNode === composer) {
            try { if (typeof aElectricCtrl.setOptions === 'function') aElectricCtrl.setOptions(opts); } catch (e) { /* ignore */ }
            return aElectricCtrl;
        }
        aElectricCtrl = window.AElectricBorder.create(composer, Object.assign({}, opts, {
            glowColor: null, theme: 'dark'
        }));
        return aElectricCtrl;
    }
    function aElectricRefreshSettingUI() {
        if (typeof aElectricRefreshUI === 'function') {
            try { aElectricRefreshUI(); } catch (e) { /* ignore */ }
        }
    }
    function aElectricOnChatChanged() {
        aElectricFadeToken++;
        aElectricRun = false;
        aElectricRunKey = '';
        const composer = document.querySelector('#a-app .a-composer');
        if (aElectricCtrl) {
            try { aElectricCtrl.setActive(false); } catch (e) { /* ignore */ }
            try { if (typeof aElectricCtrl.setOptions === 'function') aElectricCtrl.setOptions(aElectricGetOptions()); } catch (e) { /* ignore */ }
        }
        if (composer) composer.classList.remove('a-eb-on');
        setASendStopIcon(false);
        aElectricRefreshSettingUI();
    }

    // ==================== 底栏语音胶囊（React Bits micro/voice-pill，向右展开）+ 本地听写 ====================
    // 点击 #a-voice 不再打开旧语音弹窗：按钮原地向右展开成深色胶囊（计时 + 音波 + 停止方块），
    // 识别优先用原生壳本地 SFSpeechRecognizer（Capacitor OctoSpeech），其次 Web Speech API；
    // 识别文字直接写进 #a-box 输入框，不自动发送，不弹任何窗。
    let aVp = null;
    const A_VP_LOOP = 4.8;
    const A_VP_SYLLABLES = [
        [0.1, 0.16, 0.9], [0.3, 0.12, 0.7], [0.5, 0.2, 1], [0.95, 0.14, 0.8],
        [1.15, 0.1, 0.6], [1.3, 0.22, 0.95], [1.9, 0.16, 0.85], [2.12, 0.12, 0.7],
        [2.3, 0.18, 0.9], [2.55, 0.1, 0.5], [3.05, 0.24, 1], [3.4, 0.12, 0.75], [3.6, 0.16, 0.9]
    ];
    const A_VP_MAX_HIST = 80;
    const A_VP_SAMPLE_TIME = 1 / 15;
    const A_VP_CANCEL_DIST = 64;
    const A_VP_HOLD_AFTER = 300;
    const A_VP_SLIDE_MIN = 4;

    function aVoicePillActive() { return !!(aVp && aVp.active); }
    function aVpToast(msg) {
        try { if (typeof showToast === 'function') showToast(msg, 5000); } catch (e) { /* ignore */ }
    }
    function aVpLang() {
        try { return localStorage.getItem('voice_lang') || 'zh-CN'; } catch (e) { return 'zh-CN'; }
    }
    function aVpNativeSpeech() {
        try {
            const Cap = window.Capacitor;
            if (Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform()
                && Cap.Plugins && Cap.Plugins.OctoSpeech) return Cap.Plugins.OctoSpeech;
        } catch (e) { /* ignore */ }
        return null;
    }
    function aVpSpeechErrorText(code) {
        switch (code) {
            case 'not-allowed':
            case 'service-not-allowed':
                return '麦克风权限被拒绝：请到系统设置里允许本应用使用麦克风后再试';
            case 'audio-capture':
                return '麦克风被占用或不可用，请关掉其他录音/通话应用后重试';
            case 'network':
                return '语音识别服务暂时不可用，请稍后再试';
            case 'language-not-supported':
                return '当前识别语言不可用，请在语音设置里换一种语言';
            case 'native-error':
                return '本地语音识别出错，请再试一次';
            case 'start-failed':
                return '语音识别启动失败，请再试一次';
            default:
                return '语音识别出错（' + (code || '未知') + '）';
        }
    }
    function aVpSimLevel(t) {
        const u = ((t % A_VP_LOOP) + A_VP_LOOP) % A_VP_LOOP;
        let a = 0.06;
        for (let i = 0; i < A_VP_SYLLABLES.length; i++) {
            const s = A_VP_SYLLABLES[i][0], d = A_VP_SYLLABLES[i][1], p = A_VP_SYLLABLES[i][2];
            const x = (u - s) / d;
            if (x >= 0 && x <= 1) a = Math.max(a, p * 0.5 * (1 - Math.cos(2 * Math.PI * x)));
        }
        return a * (0.7 + 0.3 * Math.abs(Math.sin(2 * Math.PI * 7.1 * u)));
    }
    function aVpClock(ms) {
        const s = Math.floor(Math.max(0, ms) / 1000);
        return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }
    function aVpWriteBox(value) {
        const box = document.getElementById('a-box');
        if (!box) return;
        const next = String(value == null ? '' : value);
        if (box.value === next) return;
        box.value = next;
        try { box.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* ignore */ }
    }
    function aVpRemoveNativeHandles(s) {
        if (!s || !s.handles || !s.handles.length) return;
        const list = s.handles.splice(0);
        list.forEach(h => { try { if (h && typeof h.remove === 'function') h.remove(); } catch (e) { /* ignore */ } });
    }
    function aVpCleanupEngine(s) {
        if (!s) return;
        clearTimeout(s.cleanupTimer);
        s.cleanupTimer = 0;
        const eng = s.engine;
        s.engine = null;
        if (eng && eng.type === 'web' && eng.recog) {
            const r = eng.recog;
            try { r.onstart = r.onresult = r.onerror = r.onend = null; } catch (e) { /* ignore */ }
            try { if (typeof r.abort === 'function') r.abort(); else if (typeof r.stop === 'function') r.stop(); } catch (e) { /* ignore */ }
        }
        aVpRemoveNativeHandles(s);
    }
    function aVpStopEngineSoft(s) {
        const eng = s && s.engine;
        if (!eng) return;
        if (eng.type === 'native') {
            try { eng.native.stop(); } catch (e) { /* ignore */ }
        } else if (eng.type === 'web' && eng.recog) {
            const r = eng.recog;
            try { r.onend = null; } catch (e) { /* ignore */ }
            try { r.stop(); } catch (e) { /* ignore */ }
        }
    }
    function aVpAbortEngine(s) {
        if (!s) return;
        const eng = s.engine;
        if (eng) {
            if (eng.type === 'native') {
                try { eng.native.stop(); } catch (e) { /* ignore */ }
            } else if (eng.type === 'web' && eng.recog) {
                const r = eng.recog;
                try { r.onstart = r.onresult = r.onerror = r.onend = null; } catch (e) { /* ignore */ }
                try { if (typeof r.abort === 'function') r.abort(); else if (typeof r.stop === 'function') r.stop(); } catch (e) { /* ignore */ }
            }
        }
        s.engine = null;
        clearTimeout(s.cleanupTimer);
        s.cleanupTimer = 0;
        aVpRemoveNativeHandles(s);
    }
    function aVpHandleResult(s, text, isFinal, session) {
        if (!s || session !== s.session) return;
        if (s.active) {
            s.lastText = String(text || '');
            aVpWriteBox(s.baseText + s.lastText);
            return;
        }
        // 停止后的 0.9 秒软收尾：原生/网页识别最后一条 final 可能晚到，用户没改过输入框就补上
        if (s.finalizeSession === session) {
            const t = String(text || '').trim();
            if (!t) return;
            const box = document.getElementById('a-box');
            const committed = s.baseText + (s.committedText || '');
            if (box && box.value === committed) {
                s.committedText = t;
                s.lastText = String(text || '');
                aVpWriteBox(s.baseText + t);
            }
        }
    }
    function aVpFail(session, msg) {
        const s = aVp;
        if (!s || s.session !== session || !s.active) return;
        const text = String(s.lastText || '').trim();
        if (text) {
            aVpStopCommit();
        } else {
            s.active = false;
            aVpEndVisual(s);
            aVpAbortEngine(s);
            s.finalizeSession = 0;
            aVpWriteBox(s.baseText);
            refreshAReplyTrigger();
        }
        if (msg) aVpToast(msg);
    }
    function aVpStartEngine(s, session) {
        const native = aVpNativeSpeech();
        if (native && typeof native.start === 'function' && typeof native.addListener === 'function') {
            s.engine = { type: 'native', native };
            try {
                s.handles.push(native.addListener('result', (ev) => {
                    if (s.session !== session) return;
                    const text = (ev && ev.text) || '';
                    aVpHandleResult(s, text, !!(ev && ev.isFinal), session);
                }));
                s.handles.push(native.addListener('error', () => {
                    if (s.session !== session || !s.active) return;
                    aVpFail(session, aVpSpeechErrorText('native-error'));
                }));
                const p = native.start({ lang: aVpLang() });
                Promise.resolve(p).catch(() => {
                    if (s.session !== session) return;
                    aVpFail(session, aVpSpeechErrorText('start-failed'));
                });
            } catch (e) {
                s.engine = null;
                aVpRemoveNativeHandles(s);
                aVpToast(aVpSpeechErrorText('start-failed'));
                return false;
            }
            return true;
        }
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
            aVpToast('当前环境不支持语音识别，请用打字');
            return false;
        }
        let r;
        try { r = new SR(); } catch (e) {
            aVpToast(aVpSpeechErrorText('start-failed'));
            return false;
        }
        s.engine = { type: 'web', recog: r };
        s.finalText = '';
        try {
            r.lang = aVpLang();
            r.continuous = true;
            r.interimResults = true;
        } catch (e) { /* ignore */ }
        r.onresult = (ev) => {
            if (s.session !== session) return;
            let fin = '', interim = '';
            const results = ev && ev.results;
            const start = ev && typeof ev.resultIndex === 'number' ? ev.resultIndex : 0;
            if (results) {
                for (let i = start; i < results.length; i++) {
                    const res = results[i];
                    const t = res && res[0] ? (res[0].transcript || '') : '';
                    if (res && res.isFinal) fin += t; else interim += t;
                }
            }
            if (fin) s.finalText += fin;
            aVpHandleResult(s, (s.finalText || '') + interim, false, session);
        };
        r.onerror = (ev) => {
            if (s.session !== session) return;
            const code = (ev && ev.error) || '';
            if (code === 'aborted' || code === 'no-speech') return;
            aVpFail(session, aVpSpeechErrorText(code));
        };
        r.onend = () => {
            if (s.session !== session) return;
            // 部分浏览器说一段会自动结束；用户还在听写就续上
            if (s.active && s.engine && s.engine.recog === r) {
                setTimeout(() => {
                    if (!s.active || s.session !== session || !s.engine || s.engine.recog !== r) return;
                    try { r.start(); } catch (e) { /* ignore */ }
                }, 180);
            }
        };
        try {
            r.start();
        } catch (e) {
            s.engine = null;
            try { r.onresult = r.onerror = r.onend = null; } catch (e2) { /* ignore */ }
            aVpToast(aVpSpeechErrorText('start-failed'));
            return false;
        }
        return true;
    }
    function aVpDrawWave(s, level, dt) {
        const canvas = s.wave;
        if (!canvas) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const rect = canvas.getBoundingClientRect();
        const W = Math.max(1, Math.round(rect.width * dpr));
        const H = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== W || canvas.height !== H) {
            canvas.width = W;
            canvas.height = H;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        s.acc = Math.max(s.acc, level);
        s.tick += dt;
        if (s.tick >= A_VP_SAMPLE_TIME) {
            s.tick %= A_VP_SAMPLE_TIME;
            s.hist.push(s.acc);
            s.acc = 0;
            if (s.hist.length > A_VP_MAX_HIST) s.hist.shift();
        }
        const bw = 2 * dpr;
        const step = 3 * dpr;
        const shift = (s.tick / A_VP_SAMPLE_TIME) * step;
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = s.waveColor || '#18181b';
        for (let i = 0; i < s.hist.length; i++) {
            const v = s.hist[s.hist.length - 1 - i];
            const x = i * step + shift; // 向右展开：最新音波贴着计时，旧条向右流走
            if (x > W) break;
            const h = Math.max(bw, (0.1 + 0.9 * v) * H);
            const fade = 1 - Math.max(0, Math.min(1, x / Math.max(1, W)));
            const t = Math.max(0, Math.min(1, fade / 0.55));
            ctx.globalAlpha = (0.35 + 0.65 * v) * (t * t * (3 - 2 * t));
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') ctx.roundRect(x, (H - h) / 2, bw, h, bw / 2);
            else ctx.rect(x, (H - h) / 2, bw, h);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
    function aVpFrame(now) {
        const s = aVp;
        if (!s || !s.active) return;
        const dt = Math.min((now - s.last) / 1000, 0.05);
        s.last = now;
        const target = aVpSimLevel((now - s.startedAt) / 1000);
        const tau = Math.max(1, target > s.env ? 40 : 240) / 1000;
        s.env += (target - s.env) * (1 - Math.exp(-dt / tau));
        if (s.timeEl) {
            const text = aVpClock(now - s.startedAt);
            if (s.timeEl.textContent !== text) s.timeEl.textContent = text;
        }
        aVpDrawWave(s, s.env, dt);
        s.raf = requestAnimationFrame(aVpFrame);
    }
    function aVpResetSlide() {
        const s = aVp;
        if (!s) return;
        s.sliding = false;
        try { s.btn.removeAttribute('data-sliding'); s.btn.style.setProperty('--vp-cancel', '0'); s.btn.style.setProperty('--vp-slide', '0px'); } catch (e) { /* ignore */ }
    }
    function aVpEndVisual(s) {
        if (!s) return;
        if (s.raf) cancelAnimationFrame(s.raf);
        s.raf = 0;
        s.pointerId = null;
        s.sliding = false;
        try {
            s.btn.classList.remove('a-vp-on', 'a-vp-pressed');
            s.btn.removeAttribute('data-sliding');
            s.btn.style.setProperty('--vp-cancel', '0');
            s.btn.style.setProperty('--vp-slide', '0px');
            s.btn.setAttribute('aria-pressed', 'false');
            s.btn.setAttribute('data-state', 'idle');
        } catch (e) { /* ignore */ }
    }
    function aVpStart() {
        const s = aVp;
        if (!s || s.active) return;
        aVpAbortEngine(s);
        clearTimeout(s.cleanupTimer);
        s.cleanupTimer = 0;
        const box = document.getElementById('a-box');
        s.baseText = box ? box.value : '';
        s.lastText = '';
        s.finalText = '';
        s.committedText = '';
        s.finalizeSession = 0;
        s.session = (s.session || 0) + 1;
        s.active = true;
        s.startedAt = performance.now();
        s.last = s.startedAt;
        s.env = 0;
        s.hist = new Array(A_VP_MAX_HIST).fill(0);
        s.tick = 0;
        s.acc = 0;
        s.sliding = false;
        const btn = s.btn;
        btn.classList.add('a-vp-on');
        s.waveColor = '#18181b';
        try { s.waveColor = (getComputedStyle(btn).getPropertyValue('--vp-accent') || '').trim() || '#18181b'; } catch (e) { /* ignore */ }
        btn.classList.remove('a-vp-pressed');
        btn.removeAttribute('data-sliding');
        btn.style.setProperty('--vp-cancel', '0');
        btn.style.setProperty('--vp-slide', '0px');
        btn.setAttribute('aria-pressed', 'true');
        btn.setAttribute('data-state', 'listening');
        if (s.timeEl) s.timeEl.textContent = '0:00';
        if (s.wave) {
            const ctx = s.wave.getContext('2d');
            if (ctx) { try { ctx.clearRect(0, 0, s.wave.width, s.wave.height); } catch (e) { /* ignore */ } }
        }
        const panel = document.getElementById('chat-expansion-panel');
        if (panel && panel.classList.contains('visible') && typeof showPanel === 'function') showPanel('none');
        const ok = aVpStartEngine(s, s.session);
        if (!ok) {
            s.active = false;
            aVpEndVisual(s);
            aVpCleanupEngine(s);
            refreshAReplyTrigger();
            return;
        }
        s.raf = requestAnimationFrame(aVpFrame);
        refreshAReplyTrigger(); // 录音中隐藏星芒，展开方向保持干净
    }
    function aVpStopCommit() {
        const s = aVp;
        if (!s || !s.active) return;
        const session = s.session;
        const text = String(s.lastText || '').trim();
        s.active = false;
        aVpEndVisual(s);
        aVpStopEngineSoft(s);
        if (text) {
            s.committedText = text;
            aVpWriteBox(s.baseText + text);
            s.finalizeSession = session;
            clearTimeout(s.cleanupTimer);
            s.cleanupTimer = setTimeout(() => {
                if (s.session !== session) return;
                s.finalizeSession = 0;
                aVpCleanupEngine(s);
            }, 900);
        } else {
            s.finalizeSession = 0;
            aVpWriteBox(s.baseText);
            aVpCleanupEngine(s);
            aVpToast('没有识别到语音内容，请再说一次');
        }
        refreshAReplyTrigger();
    }
    function aVpCancel() {
        const s = aVp;
        if (!s || !s.active) return;
        s.active = false;
        aVpEndVisual(s);
        aVpAbortEngine(s);
        s.finalizeSession = 0;
        aVpWriteBox(s.baseText);
        refreshAReplyTrigger();
    }
    function setupAVoicePill() {
        const btn = document.getElementById('a-voice');
        if (!btn) return;
        const wave = btn.querySelector('.a-vp-wave');
        if (wave) { wave.width = 1; wave.height = 1; }
        aVp = {
            btn, wave,
            timeEl: btn.querySelector('.a-vp-time'),
            active: false, session: 0, baseText: '', lastText: '', finalText: '', interimText: '',
            committedText: '', finalizeSession: 0, engine: null, handles: [], cleanupTimer: 0,
            pointerId: null, ownPress: false, downX: 0, downAt: 0, sliding: false, lastPointerTs: 0,
            suppressClick: false, suppressTimer: 0,
            raf: 0, last: 0, startedAt: 0, env: 0, hist: new Array(A_VP_MAX_HIST).fill(0), tick: 0, acc: 0
        };
        const s = aVp;

        btn.addEventListener('pointerdown', (e) => {
            if (e && e.isPrimary === false) return;
            if (e && e.pointerType === 'mouse' && e.button !== 0) return;
            s.lastPointerTs = performance.now();
            clearTimeout(s.suppressTimer);
            s.suppressClick = true; // 本次指针序列结束后紧跟的 click 不再二次触发
            if (s.pointerId !== null) return;
            s.pointerId = e.pointerId;
            s.downX = e.clientX;
            s.downAt = (typeof e.timeStamp === 'number' && e.timeStamp > 0) ? e.timeStamp : performance.now(); // 用事件时间戳，主线程卡顿时短按也不会被误判成长按
            try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            btn.classList.add('a-vp-pressed');
            s.ownPress = !s.active;
            if (!s.active) aVpStart();
            if (e.cancelable) e.preventDefault();
        });
        btn.addEventListener('pointermove', (e) => {
            if (!s || s.pointerId !== e.pointerId || !s.active || !s.ownPress) return;
            const dx = e.clientX - s.downX;
            if (!s.sliding && dx > -A_VP_SLIDE_MIN) return;
            s.sliding = true;
            btn.setAttribute('data-sliding', '');
            const pull = Math.min(A_VP_CANCEL_DIST + 24, Math.max(0, -dx));
            const progress = Math.min(1, pull / A_VP_CANCEL_DIST);
            btn.style.setProperty('--vp-cancel', progress.toFixed(3));
            btn.style.setProperty('--vp-slide', (-pull * 0.25).toFixed(1) + 'px');
            if (progress >= 1) {
                s.pointerId = null;
                s.lastPointerTs = performance.now();
                clearTimeout(s.suppressTimer);
                s.suppressTimer = setTimeout(() => { s.suppressClick = false; }, 2500);
                btn.classList.remove('a-vp-pressed');
                aVpResetSlide();
                try { if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
                aVpCancel();
            }
        });
        const onUp = (e) => {
            if (!s || s.pointerId !== e.pointerId) return;
            s.pointerId = null;
            s.lastPointerTs = performance.now(); // 真实指针抬起后紧跟着的 click 一律忽略（长按后抬起也不会被误当成再点一下）
            clearTimeout(s.suppressTimer);
            s.suppressTimer = setTimeout(() => { s.suppressClick = false; }, 2500); // 若本次指针序列没有产生 click（滑出/取消），过一会儿恢复键盘激活
            btn.classList.remove('a-vp-pressed');
            const wasSliding = s.sliding;
            if (wasSliding) aVpResetSlide();
            try { if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            if (e.type !== 'pointerup' && s.active) aVpCancel();
            if (!s.active) return;
            if (e.type !== 'pointerup') return;
            const held = ((typeof e.timeStamp === 'number' && e.timeStamp > 0) ? e.timeStamp : performance.now()) - s.downAt;
            if (s.ownPress) {
                if (held >= A_VP_HOLD_AFTER) aVpStopCommit(); // 按住说话：松手结束
                // 短按：保持听写（再点一下结束），与官网 mode=auto 一致
            } else {
                aVpStopCommit(); // 录音中再点一下：结束
            }
        };
        btn.addEventListener('pointerup', onUp);
        btn.addEventListener('pointercancel', onUp);
        btn.addEventListener('lostpointercapture', onUp);
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
            if (s.suppressClick) { s.suppressClick = false; clearTimeout(s.suppressTimer); return; } // 真实指针点击已在 pointerup 处理
            if (performance.now() - (s.lastPointerTs || 0) < 700) return;
            if (s.active) aVpStopCommit(); else aVpStart();
        });
        // 点页面其他位置 / 切后台：结束并保留已识别文字
        document.addEventListener('pointerdown', (e) => {
            if (!aVoicePillActive()) return;
            const t = e.target;
            if (t && typeof t.closest === 'function' && t.closest('#a-voice')) return;
            aVpStopCommit();
        }, true);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && aVoicePillActive()) {
                e.preventDefault();
                aVpCancel();
            }
        });
        window.addEventListener('blur', () => { if (aVoicePillActive()) aVpStopCommit(); });
        document.addEventListener('visibilitychange', () => { if (document.hidden && aVoicePillActive()) aVpStopCommit(); });
    }

    // ==================== 语音图标样式（默认麦克风 / React Bits Strands 光丝球） ====================
    // db.aVoiceIconStyle: 'mic'（默认，麦克风图标）| 'strands'（Strands 光丝，参数面板可调 + 实时预览）
    // db.aVoiceStrands: Strands 参数（默认 Ember 余烬配色，对齐 reactbits.dev/animations/strands?preset=ember…
    //                   参数范围 / 预置 / 默认值全部照官网 StrandsDemo 的 Customize 面板）
    let aVoiceOrbCtrl = null;       // 底栏语音按钮里的 Strands 实例
    let aVoicePreviewCtrl = null;   // 设置面板里的实时预览实例
    let aVoiceSaveTimer = 0;

    const A_VS_PRESETS = [
        { id: 'siri', label: 'Siri', patch: {} },
        { id: 'listening', label: 'Listening 聆听', patch: { listening: true } },
        { id: 'calm', label: 'Calm 平静', patch: { energy: 0 } },
        { id: 'ribbon', label: 'Ribbon 光带', patch: { glass: false } },
        { id: 'aurora', label: 'Aurora 极光', patch: { colors: ['#00e08a', '#3dffb0', '#00c2a8', '#c8fff0', '#7fe3ff', '#2f6bff', '#6a4dff'] } },
        { id: 'ember', label: 'Ember 余烬', patch: { colors: ['#ff2a1f', '#ff5a2e', '#ff7a1a', '#ffe2a8', '#ffb37a', '#ff3d2e', '#c42a6a'] } }
    ];
    // LOOK：切预设时会被重置的参数（对齐官网 applyPreset）
    const A_VS_LOOK_DEFAULTS = Object.freeze({
        colors: ['#d95b56', '#ba5046', '#ffa24c', '#ffe0b3', '#93f1ff', '#3569fa', '#193d9b'],
        count: 3, speed: 1, amplitude: 1, waviness: 1, energy: 0.65,
        thickness: 1, spread: 1, glow: 1, taper: 1, intensity: 1, saturation: 1,
        hueShift: 0, scale: 1, glass: true, glassSize: 1, refraction: 1, rim: 1, dispersion: 1,
        listening: false
    });
    const A_VS_DEFAULTS = Object.freeze(Object.assign({}, A_VS_LOOK_DEFAULTS, {
        preset: 'ember',
        colors: ['#ff2a1f', '#ff5a2e', '#ff7a1a', '#ffe2a8', '#ffb37a', '#ff3d2e', '#c42a6a'],
        interactive: true, clickPulse: true, intro: true
    }));
    const A_VS_SLIDERS = [
        { key: 'count', label: '股数', min: 1, max: 3, step: 1 },
        { key: 'speed', label: '速度', min: 0, max: 2.5, step: 0.05 },
        { key: 'amplitude', label: '振幅', min: 0, max: 2, step: 0.05 },
        { key: 'waviness', label: '波曲', min: 0.4, max: 2.5, step: 0.05 },
        { key: 'energy', label: '活力', min: 0, max: 1, step: 0.01 },
        { key: 'thickness', label: '粗细', min: 0.3, max: 2.5, step: 0.05 },
        { key: 'spread', label: '展开', min: 0, max: 2.5, step: 0.05 },
        { key: 'glow', label: '光晕', min: 0, max: 2.5, step: 0.05 },
        { key: 'taper', label: '收束', min: 0.3, max: 3, step: 0.05 },
        { key: 'intensity', label: '亮度', min: 0.2, max: 2, step: 0.05 },
        { key: 'saturation', label: '饱和度', min: 0, max: 2, step: 0.05 },
        { key: 'hueShift', label: '色相偏移', min: 0, max: 1, step: 0.01 },
        { key: 'scale', label: '光宽', min: 0.5, max: 1.6, step: 0.05 },
        { key: 'glassSize', label: '玻璃大小', min: 0.5, max: 1.15, step: 0.01, glassOnly: true },
        { key: 'refraction', label: '折射', min: 0, max: 2, step: 0.05, glassOnly: true },
        { key: 'rim', label: '边缘高光', min: 0, max: 2.5, step: 0.05, glassOnly: true },
        { key: 'dispersion', label: '色散', min: 0, max: 2.5, step: 0.05, glassOnly: true }
    ];
    const A_VS_SLIDER_MAP = {};
    A_VS_SLIDERS.forEach(s => { A_VS_SLIDER_MAP[s.key] = s; });
    const A_VS_HEX_RE = /^#[0-9a-f]{6}$/i;

    function aVoiceStyle() { return (db && db.aVoiceIconStyle === 'strands') ? 'strands' : 'mic'; }
    function aVsFormatVal(meta, v) {
        const dec = aEbStepDecimals(meta.step);
        const n = dec > 0 ? Number(Number(v).toFixed(dec)) : Math.round(Number(v));
        return String(n);
    }
    function aVsNormalizeNum(key, raw) {
        const meta = A_VS_SLIDER_MAP[key];
        if (!meta) return Number(raw) || 0;
        let v = Number(raw);
        if (!isFinite(v)) v = A_VS_DEFAULTS[key];
        v = Math.max(meta.min, Math.min(meta.max, v));
        if (meta.step >= 1) v = Math.round(v);
        else v = Number(v.toFixed(aEbStepDecimals(meta.step)));
        return v;
    }
    function aVsCleanColors(raw) {
        if (!Array.isArray(raw)) return null;
        const list = raw.map(c => String(c || '').trim().toLowerCase()).filter(c => A_VS_HEX_RE.test(c)).slice(0, 8);
        return list.length ? list : null;
    }
    function aVsPresetByColors(colors) {
        const key = colors.join(',');
        const hit = A_VS_PRESETS.find(p => p.patch && p.patch.colors && p.patch.colors.join(',') === key);
        return hit ? hit.id : 'custom';
    }
    function aVoiceGetOptions() {
        const d = A_VS_DEFAULTS;
        const raw = (db && db.aVoiceStrands && typeof db.aVoiceStrands === 'object') ? db.aVoiceStrands : {};
        const colors = aVsCleanColors(raw.colors) || d.colors.slice();
        const out = {
            colors,
            preset: (typeof raw.preset === 'string' && raw.preset) ? raw.preset : aVsPresetByColors(colors),
            glass: raw.glass !== false,
            listening: raw.listening === true,
            interactive: raw.interactive !== false,
            clickPulse: raw.clickPulse !== false,
            intro: raw.intro !== false
        };
        A_VS_SLIDERS.forEach(meta => { out[meta.key] = aVsNormalizeNum(meta.key, raw[meta.key] != null ? raw[meta.key] : d[meta.key]); });
        return out;
    }
    function aVoicePersist(immediate) {
        if (aVoiceSaveTimer) { clearTimeout(aVoiceSaveTimer); aVoiceSaveTimer = 0; }
        if (immediate) {
            try { saveData(); } catch (e) { /* ignore */ }
        } else {
            aVoiceSaveTimer = setTimeout(() => {
                aVoiceSaveTimer = 0;
                try { saveData(); } catch (e) { /* ignore */ }
            }, 220);
        }
    }
    function aVoiceSyncInstances(next) {
        [aVoiceOrbCtrl, aVoicePreviewCtrl].forEach(ctrl => {
            if (!ctrl || typeof ctrl.setOptions !== 'function') return;
            try { ctrl.setOptions(next); } catch (e) { /* ignore */ }
        });
    }
    function aVoiceApplyOptions(patch, immediate) {
        const next = Object.assign({}, aVoiceGetOptions(), patch || {});
        if (patch && patch.colors && patch.preset == null) next.preset = aVsPresetByColors(next.colors);
        db.aVoiceStrands = next;
        aVoiceSyncInstances(next);
        aVoicePersist(!!immediate);
        return next;
    }
    function aVoiceApplyPreset(presetId) {
        const p = A_VS_PRESETS.find(x => x.id === presetId);
        if (!p) return aVoiceGetOptions();
        const cur = aVoiceGetOptions();
        const next = Object.assign({}, cur, A_VS_LOOK_DEFAULTS, { colors: A_VS_LOOK_DEFAULTS.colors.slice() });
        if (p.patch && p.patch.colors) next.colors = p.patch.colors.slice();
        Object.assign(next, p.patch || {});
        next.preset = p.id;
        db.aVoiceStrands = next;
        aVoiceSyncInstances(next);
        aVoicePersist(true);
        return next;
    }
    function aVoiceDestroyOrb() {
        if (!aVoiceOrbCtrl) return;
        try { aVoiceOrbCtrl.destroy(); } catch (e) { /* ignore */ }
        aVoiceOrbCtrl = null;
    }
    /* 按当前样式刷新底栏语音按钮：mic → 麦克风图标；strands → 挂 Strands 画布（WebGL2 不可用时仍用麦克风） */
    function applyAVoiceIcon() {
        const btn = document.getElementById('a-voice');
        if (!btn) return;
        const orb = btn.querySelector('.a-voice-orb');
        if (aVoiceStyle() !== 'strands' || !window.MieStrands || typeof window.MieStrands.create !== 'function') {
            btn.classList.remove('a-voice--strands');
            aVoiceDestroyOrb();
            return;
        }
        if (!aVoiceOrbCtrl || !aVoiceOrbCtrl.canvas || !aVoiceOrbCtrl.canvas.isConnected) {
            aVoiceDestroyOrb();
            if (!orb) return;
            orb.innerHTML = '';
            aVoiceOrbCtrl = window.MieStrands.create(orb, aVoiceGetOptions());
            if (!aVoiceOrbCtrl) {
                // 拿不到 WebGL2：保持默认麦克风图标
                btn.classList.remove('a-voice--strands');
                return;
            }
        }
        btn.classList.add('a-voice--strands');
        try { aVoiceOrbCtrl.setOptions(aVoiceGetOptions()); } catch (e) { /* ignore */ }
        try { aVoiceOrbCtrl.resize(); } catch (e) { /* ignore */ }
    }
    function aVoiceDestroyPreview() {
        if (!aVoicePreviewCtrl) return;
        try { aVoicePreviewCtrl.destroy(); } catch (e) { /* ignore */ }
        aVoicePreviewCtrl = null;
    }
    function aVoiceEnsurePreview() {
        const box = document.getElementById('a-vs-preview');
        if (!box || !window.MieStrands || typeof window.MieStrands.create !== 'function') return null;
        if (aVoicePreviewCtrl && aVoicePreviewCtrl.canvas && aVoicePreviewCtrl.canvas.isConnected && aVoicePreviewCtrl.canvas.parentNode === box) {
            try { aVoicePreviewCtrl.setOptions(aVoiceGetOptions()); } catch (e) { /* ignore */ }
            return aVoicePreviewCtrl;
        }
        aVoiceDestroyPreview();
        box.innerHTML = '';
        aVoicePreviewCtrl = window.MieStrands.create(box, aVoiceGetOptions());
        if (aVoicePreviewCtrl) {
            try { aVoicePreviewCtrl.restart(); } catch (e) { /* ignore */ }
        }
        return aVoicePreviewCtrl;
    }

    // ==================== 发送按钮样式（iOS 液态玻璃 / React Bits SlingButton 吊带） ====================
    // 默认沿用原来的液态玻璃箭头；切到 Sling 后底栏发送键换成 React Bits micro/sling-button 的圆钮：
    // 可点击发送，也可按住拖动蓄力、松手弹射（参数全部收在弹窗里，实时预览）。
    // 尺寸默认 34px：整枚按钮（含外圈底座）的外径，与底栏 iOS 液态玻璃发送键 / 星芒触发回复按钮（34×34）同大小
    const A_SLING_DEFAULTS = Object.freeze({
        padColor: '#f5f5f5', iconColor: '#18181b', accentColor: '#18181b', wellColor: 'rgba(124, 136, 152, 0.26)', bandColor: '#52525b',
        size: 34, strokeWidth: 3, armAt: 48, maxPull: 160, launchSpeed: 2600, recoil: 0.2, flight: 120,
        particles: 14, spread: 60, axis: 'any', tapSends: true
    });
    const A_SLING_COLORS = [
        { key: 'padColor', label: '按钮底色' },
        { key: 'iconColor', label: '图标颜色' },
        { key: 'accentColor', label: '强调色' },
        { key: 'wellColor', label: '底座颜色' },
        { key: 'bandColor', label: '弹力带色' }
    ];
    const A_SLING_SLIDERS = [
        { key: 'size', label: '尺寸', min: 24, max: 96, step: 1, unit: 'px' },
        { key: 'strokeWidth', label: '描边粗细', min: 1, max: 8, step: 0.5, unit: 'px' },
        { key: 'armAt', label: '蓄力距离', min: 12, max: 120, step: 1, unit: 'px' },
        { key: 'maxPull', label: '最大拉伸', min: 80, max: 320, step: 5, unit: 'px' },
        { key: 'launchSpeed', label: '弹射速度', min: 400, max: 6000, step: 100, unit: 'px/s' },
        { key: 'recoil', label: '回弹', min: 0, max: 1, step: 0.05, unit: '' },
        { key: 'flight', label: '飞行距离', min: 20, max: 400, step: 5, unit: 'px' },
        { key: 'particles', label: '粒子数', min: 0, max: 28, step: 1, unit: '' },
        { key: 'spread', label: '散射角', min: 0, max: 180, step: 5, unit: '°' }
    ];
    const A_SLING_SLIDER_MAP = {};
    A_SLING_SLIDERS.forEach(s => { A_SLING_SLIDER_MAP[s.key] = s; });
    let aSendSlingCtrl = null;
    let aSlPreviewCtrl = null;
    let aSlingSaveTimer = 0;

    function aSendStyle() { return (db && db.aSendStyle === 'sling') ? 'sling' : 'glass'; }
    // 一次性迁移：旧版默认尺寸 56px 对底栏来说偏大，改用 34px（与液态玻璃发送键一致）
    function aMigrateSlingSize() {
        if (!db || db.aSlingSizeV2 === true) return;
        const raw = db.aSlingOptions;
        if (raw && typeof raw === 'object' && Number(raw.size) === 56) {
            db.aSlingOptions = Object.assign({}, raw, { size: A_SLING_DEFAULTS.size });
            try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSlingOptions']); } catch (e) { /* ignore */ }
        }
        db.aSlingSizeV2 = true;
        try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSlingSizeV2']); } catch (e) { /* ignore */ }
    }
    // 颜色：支持 #rrggbb 与 rgba(...)（底座默认是透明白）
    const A_SL_RGBA_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i;
    function aSlColorValid(v) { v = String(v || '').trim(); return A_VS_HEX_RE.test(v) || A_SL_RGBA_RE.test(v); }
    function aSlColorToHex(v) {
        v = String(v || '').trim();
        if (A_VS_HEX_RE.test(v)) return v.toLowerCase();
        const m = A_SL_RGBA_RE.exec(v);
        if (!m) return '#ffffff';
        const h = n => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0');
        return ('#' + h(m[1]) + h(m[2]) + h(m[3])).toLowerCase();
    }
    function aSlColorAlpha(v) {
        const m = A_SL_RGBA_RE.exec(String(v || '').trim());
        if (!m) return 1;
        const a = m[4] === undefined ? 1 : parseFloat(m[4]);
        return isFinite(a) ? Math.max(0, Math.min(1, a)) : 1;
    }
    function aSlColorLabel(v) {
        const hex = aSlColorToHex(v).toUpperCase();
        const a = aSlColorAlpha(v);
        return a < 1 ? hex + ' ' + Math.round(a * 100) + '%' : hex;
    }
    function aSlHexToRgba(hex, a) {
        const h = aSlColorToHex(hex);
        const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
        return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + Number(a.toFixed(2)) + ')';
    }
    // 一次性迁移：旧版默认底座是黑圈 #27272a，改成透明的白色（0.38 白）
    function aMigrateSlingWell() {
        if (!db || db.aSlingWellV3 === true) return;
        const raw = db.aSlingOptions;
        const wc = raw && typeof raw === 'object' ? String(raw.wellColor || '').trim().toLowerCase() : '';
        if (wc === '#27272a' || wc === '#27272aee') {
            db.aSlingOptions = Object.assign({}, raw, { wellColor: A_SLING_DEFAULTS.wellColor });
            try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSlingOptions']); } catch (e) { /* ignore */ }
        }
        db.aSlingWellV3 = true;
        try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSlingWellV3']); } catch (e) { /* ignore */ }
    }
    // 一次性迁移：旧版"透明白"底座 rgba(255,255,255,0.38) 在白色底栏上几乎看不见，外框显得小一圈；
    // 换成带一点冷灰蓝的淡色玻璃底座（低饱和、同透明度级别，不会突兀），外框一眼可见
    function aMigrateSlingWellV5() {
        if (!db || db.aSlingWellV5 === true) return;
        const raw = db.aSlingOptions;
        const wc = raw && typeof raw === 'object' ? String(raw.wellColor || '').replace(/\s+/g, '').toLowerCase() : '';
        if (wc === 'rgba(255,255,255,0.38)' || wc === 'rgb(255,255,255)') {
            db.aSlingOptions = Object.assign({}, raw, { wellColor: A_SLING_DEFAULTS.wellColor });
            try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSlingOptions']); } catch (e) { /* ignore */ }
        }
        db.aSlingWellV5 = true;
        try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSlingWellV5']); } catch (e) { /* ignore */ }
    }
    // 一次性迁移：旧版默认强调色是近白 #f5f5f5（深色底上才看得见），浅色聊天底栏里拖拽时的带子/进度弧/粒子全隐身，
    // 默认改为和图标一致的深色 #18181b，浅色底栏上清晰可见
    function aMigrateSlingAccent() {
        if (!db || db.aSlingAccentV4 === true) return;
        const raw = db.aSlingOptions;
        const ac = raw && typeof raw === 'object' ? String(raw.accentColor || '').trim().toLowerCase() : '';
        if (ac === '#f5f5f5') {
            db.aSlingOptions = Object.assign({}, raw, { accentColor: A_SLING_DEFAULTS.accentColor });
            try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSlingOptions']); } catch (e) { /* ignore */ }
        }
        db.aSlingAccentV4 = true;
        try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSlingAccentV4']); } catch (e) { /* ignore */ }
    }
    function aSlFormatVal(meta, v) {
        const dec = aEbStepDecimals(meta.step);
        const n = dec > 0 ? Number(Number(v).toFixed(dec)) : Math.round(Number(v));
        return String(n) + (meta.unit || '');
    }
    function aSlNormalizeNum(key, raw) {
        const meta = A_SLING_SLIDER_MAP[key];
        if (!meta) return Number(raw) || 0;
        let v = Number(raw);
        if (!isFinite(v)) v = A_SLING_DEFAULTS[key];
        v = Math.max(meta.min, Math.min(meta.max, v));
        if (meta.step >= 1) v = Math.round(v);
        else v = Number(v.toFixed(aEbStepDecimals(meta.step)));
        return v;
    }
    function aSlingGetOptions() {
        const d = A_SLING_DEFAULTS;
        const raw = (db && db.aSlingOptions && typeof db.aSlingOptions === 'object') ? db.aSlingOptions : {};
        const out = {};
        A_SLING_COLORS.forEach(c => {
            const v = String(raw[c.key] || '').trim().toLowerCase();
            out[c.key] = aSlColorValid(v) ? v : d[c.key];
        });
        A_SLING_SLIDERS.forEach(meta => { out[meta.key] = aSlNormalizeNum(meta.key, raw[meta.key] != null ? raw[meta.key] : d[meta.key]); });
        out.axis = (raw.axis === 'horizontal' || raw.axis === 'vertical') ? raw.axis : 'any';
        out.tapSends = raw.tapSends !== false;
        // 蓄力距离不能超过最大拉伸的 0.8 倍（原版 ARM = min(armAt, 0.8 * maxPull)）
        const armCap = Math.max(1, Math.floor(out.maxPull * 0.8));
        if (out.armAt > armCap) out.armAt = armCap;
        return out;
    }
    // 圆钮质感：底色是默认的近白时，直接挂上顶栏/触发回复星芒同款的 iOS 液态玻璃引擎（LGGlassA.button），
// 拿到一模一样的玻璃折射+高光；用户把「按钮底色」改成别的颜色时退回纯色，保证颜色参数仍有效
function aSlGlassWanted(o) {
        const pc = String((o && o.padColor) || '').trim().toLowerCase();
        return pc === '#f5f5f5' || pc === '#ffffff';
    }
    function aSlSyncGlass(ctrl, o) {
        const pad = ctrl && ctrl.pad;
        if (!pad || !window.LGGlassA || typeof window.LGGlassA.button !== 'function') return;
        /* 注意：玻璃引擎 destroy 后不会清 pad.__agController，是否已挂载以 dataset.agAttached + 画布为准 */
        const attached = pad.dataset.agAttached != null && !!pad.querySelector('canvas[data-glass-canvas]');
        if (aSlGlassWanted(o)) {
            if (!attached) { try { window.LGGlassA.button(pad); } catch (e) { /* ignore */ } }
        } else if (attached && pad.__agController) {
            try { pad.__agController.destroy(); } catch (e) { /* ignore */ }
        }
    }
    function aSlingSyncInstances(next) {
        if (aSendSlingCtrl) { try { aSendSlingCtrl.setOptions(next); } catch (e) { /* ignore */ } aSlSyncGlass(aSendSlingCtrl, next); }
        if (aSlPreviewCtrl) { try { aSlPreviewCtrl.setOptions(next); } catch (e) { /* ignore */ } aSlSyncGlass(aSlPreviewCtrl, next); }
    }
    function aSlingPersistNow() {
        try {
            if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['aSendStyle', 'aSlingOptions']);
        } catch (e) { /* ignore */ }
    }
    function aSlingPersist(immediate) {
        if (aSlingSaveTimer) { clearTimeout(aSlingSaveTimer); aSlingSaveTimer = 0; }
        if (immediate) {
            aSlingPersistNow();   // 滑杆松手/开关切换：立刻单条落盘，马上刷新也不丢
            try { saveData(); } catch (e) { /* ignore */ }
        } else {
            aSlingSaveTimer = setTimeout(() => {
                aSlingSaveTimer = 0;
                aSlingPersistNow();
                try { saveData(); } catch (e) { /* ignore */ }
            }, 220);
        }
    }
    function aSlingApplyOptions(patch, immediate) {
        const next = Object.assign({}, aSlingGetOptions(), patch || {});
        db.aSlingOptions = next;
        const norm = aSlingGetOptions();
        db.aSlingOptions = norm;
        aSlingSyncInstances(norm);
        aSlingPersist(!!immediate);
        return norm;
    }
    function aOnSlingSend() {
        const send = document.getElementById('a-send');
        if (send && send.classList.contains('a-stop-mode')) {
            if (typeof abortAiReply === 'function') {
                try { abortAiReply(); } catch (e) { console.error('[AMode] abort failed:', e); }
            }
            stopAElectricRun();
            return;
        }
        aSend(false);
        const b = document.getElementById('a-box');
        if (b) { try { b.focus({ preventScroll: true }); } catch (e) { try { b.focus(); } catch (e2) { /* ignore */ } } }
    }
    /* 按当前样式刷新底栏发送按钮：glass → 原液态玻璃箭头；sling → 挂 MieSling 实例 */
    function applyASendStyle() {
        const app = document.getElementById('a-app');
        if (!app) return;
        const slot = document.getElementById('a-sling-slot');
        const want = aSendStyle() === 'sling' && !!window.MieSling && !!slot;
        app.classList.toggle('a-send-sling', want);
        if (!want) {
            if (aSendSlingCtrl) { try { aSendSlingCtrl.destroy(); } catch (e) { /* ignore */ } aSendSlingCtrl = null; }
            if (slot) slot.innerHTML = '';
        } else {
            if (!aSendSlingCtrl || !aSendSlingCtrl.root || !aSendSlingCtrl.root.isConnected) {
                slot.innerHTML = '';
                aSendSlingCtrl = window.MieSling.create(slot, aSlingGetOptions(), { onSend: aOnSlingSend });
            }
            if (aSendSlingCtrl) {
                try { aSendSlingCtrl.setOptions(aSlingGetOptions()); } catch (e) { /* ignore */ }
                aSlSyncGlass(aSendSlingCtrl, aSlingGetOptions());
                const send = document.getElementById('a-send');
                try { aSendSlingCtrl.setIcon(send && send.classList.contains('a-stop-mode') ? 'stop' : 'up'); } catch (e) { /* ignore */ }
            }
        }
        // 切回液态玻璃：#a-send 重新显形，玻璃引擎重测一次位置/尺寸
        const sendBtn = document.getElementById('a-send');
        if (sendBtn && sendBtn.__agController && typeof sendBtn.__agController.refresh === 'function') {
            requestAnimationFrame(() => { try { if (sendBtn.isConnected) sendBtn.__agController.refresh(); } catch (e) { /* ignore */ } });
        }
    }
    function setASendStopIcon(stop) {
        const send = document.getElementById('a-send');
        if (!send) return;
        send.classList.toggle('a-stop-mode', !!stop);
        const old = send.querySelector('svg');
        if (old) old.outerHTML = svg(stop ? ICONS.stop : ICONS.up);
        send.title = stop ? '暂停生成' : '发送';
        send.setAttribute('aria-label', stop ? '暂停生成' : '发送');
        // Sling 发送键同步换图标（回复中 → 停止方块；结束 → 箭头）
        if (aSendSlingCtrl) { try { aSendSlingCtrl.setIcon(stop ? 'stop' : 'up'); } catch (e) { /* ignore */ } }
    }
    function setAElectricState(on, force) {
        const want = !!on && (!!force || aElectricEnabled());
        if (want) {
            aElectricFadeToken++;
            const ctrl = aEnsureElectric();
            if (ctrl) {
                try { ctrl.setActive(true); } catch (e) { /* ignore */ }
                const composer = document.querySelector('#a-app .a-composer');
                if (composer) composer.classList.add('a-eb-on');
            }
            setASendStopIcon(true);
        } else {
            const composer = document.querySelector('#a-app .a-composer');
            setASendStopIcon(false);
            const ctrl = aElectricCtrl;
            const token = ++aElectricFadeToken;
            const playing = !!(ctrl && (typeof ctrl.isActive === 'function' ? ctrl.isActive() : true));
            if (!playing) {
                if (composer) composer.classList.remove('a-eb-on');
                return;
            }
            try { ctrl.setActive(false); } catch (e) { /* ignore */ }
            /* 与 React Bits 原版一致：点停止方块 / 回复完成后不立刻把画布透明度切 0，
               保留 .a-eb-on 让 WebGL 里的电流按原版 0.4s 指数衰减自然淡出，淡完再收起类名 */
            let settled = false;
            const finish = () => {
                if (settled) return;
                settled = true;
                if (token !== aElectricFadeToken) return;
                const comp = document.querySelector('#a-app .a-composer');
                if (comp) comp.classList.remove('a-eb-on');
            };
            if (typeof ctrl.whenIdle === 'function') {
                ctrl.whenIdle(finish);
                setTimeout(finish, 3600); // 极端慢帧 / 后台标签页兜底
            } else {
                setTimeout(finish, 480);
            }
        }
    }
    function stopAElectricRun() {
        if (!aElectricRun) {
            aElectricRunKey = '';
            // 兜底：即使状态标记丢了也确保按钮/画布复位
            if (document.getElementById('a-send') && document.getElementById('a-send').classList.contains('a-stop-mode')) setAElectricState(false, true);
            return;
        }
        aElectricRun = false;
        aElectricRunKey = '';
        setAElectricState(false, true);
    }
    function aReplyTriggerBusy() {
        if (typeof isGenerating !== 'undefined' && isGenerating) return true;
        if (aVoicePillActive()) return true; // 语音胶囊录音中不显示星芒，避免挤进展开区域
        return aReplyPending.has(currentChatType + ':' + currentChatId);
    }
    function aChatInputFocused() {
        const ae = document.activeElement;
        const comp = document.querySelector('#a-app .a-composer');
        return !!(ae && comp && comp.contains(ae));
    }
    function refreshAReplyTrigger() {
        if (!isEnabled()) return;
        const show = appVisible() && aLastTalkWho === 'me' && !aReplyTriggerBusy() && !aChatInputFocused();
        const existing = document.querySelector('#a-app .a-reply-trigger');
        if (show && !existing) mountAReplyTrigger();
        else if (!show && existing) dismissAReplyTrigger();
    }
    function mountAReplyTrigger() {
        const row = document.querySelector('#a-app .a-ctlrow');
        const send = document.getElementById('a-send');
        if (!row || !send) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'a-reply-trigger';
        btn.setAttribute('data-glass-skip', '');
        btn.title = '让 TA 回一句';
        btn.setAttribute('aria-label', '让 TA 回一句');
        btn.innerHTML = REPLY_TRIGGER_HTML;
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (aReplyTriggerBusy()) return;
            if (typeof getAiReply !== 'function') return;
            dismissAReplyTrigger();
            aTriggerReply();
        });
        row.classList.add('has-reply-trigger');
        const anchor = document.getElementById('a-sling-slot') || send;
        row.insertBefore(btn, anchor);
        /* 先按最终位置挂好玻璃，再用下一帧开始入场动画：避免镜片采样到缩放中的位置，
           同时发送键位置由 .a-reply-reserve 占位保持不变，不会突然跳动 */
        const attachGlass = () => {
            if (!btn.isConnected) return false;
            if (window.LGGlassA && typeof window.LGGlassA.button === 'function') {
                window.LGGlassA.button(btn);
                return true;
            }
            return false;
        };
        const playEnter = () => {
            if (!btn.isConnected) return;
            btn.classList.add('a-reply-show');
            /* 动画播完后把 will-change 收掉，避免手机端一直留着独立合成层出倒影/重影 */
            setTimeout(() => {
                if (btn.isConnected) btn.classList.add('a-reply-done');
            }, 520);
        };
        if (attachGlass()) {
            requestAnimationFrame(playEnter);
        } else {
            requestAnimationFrame(playEnter);
            setTimeout(attachGlass, 120);
        }
    }

    function aSync() {
        const log = document.getElementById('a-log');
        if (!log || !appVisible()) return;
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat || !chat.history) return;
        // 背景每次都先贴一遍（设置里换了壁纸、从设置返回聊天都要立刻生效，不被下面的早退挡掉）
        applyChatBg(chat);

        /* 分页窗口：默认最近 50 条；换会话重置，历史变短时把窗口收回最后一页 */
        const aChatKey = currentChatId + ':' + currentChatType;
        const aTotalNow = chat.history.length;
        if (aPageChatKey !== aChatKey) {
            aPageChatKey = aChatKey;
            aPageFirst = -1;
            aKeepScroll = null;
        }
        if (aPageFirst < 0) aPageFirst = Math.max(0, aTotalNow - aPageSize());
        else aPageFirst = Math.min(aPageFirst, Math.max(0, aTotalNow - aPageSize()));

        const lastMsg = chat.history[chat.history.length - 1];
        const aBaseSnap = [
            currentChatId, currentChatType,
            chat.avatarMode || 'full',
            chat.cotStyle === 'thoughtline' ? 1 : 0,
            bubbleOff() ? 1 : 0,
            chat.stardustEnabled === false ? 0 : 1,
            (chat.members || []).length,
            chat.memberAvatarFrames ? Object.keys(chat.memberAvatarFrames).length : 0
        ].join('|');
        const snap = aBaseSnap + '|' + aTotalNow + '|' + (lastMsg ? (lastMsg.id || lastMsg.timestamp || '') : '');
        const aWasDirty = aSyncDirty;
        if (!aWasDirty && snap === aSyncSnap) return;
        aSyncSnap = snap;
        aSyncDirty = false;

        bindADictHandlers();
        hideTypingIfReplied(chat);
        harvestSplashQuote(chat);
        /* 气泡进场动画（整列同推）：重建前先记下旧行位置，重建后按新旧 key 做位移/淡入 */
        const aSameChat = log.dataset.aChatKey === aChatKey;
        const aOldHistLen = parseInt(log.dataset.aHistLen || '0', 10);
        const aNewMsgs = (aSameChat && chat.history.length > aOldHistLen) ? chat.history.slice(aOldHistLen) : [];
        /* 新消息增量追加：只在原列表尾部补新来的消息，不再把整页 50 条拆掉重画。
           编辑/删除/换头像模式/加载更早/气泡关闭/带思维链等情况仍然走整页重绘。 */
        let aAppendMode = false;
        if (!aWasDirty && aSameChat && !aKeepScroll && !bubbleOff() &&
            log.dataset.aBaseSnap === aBaseSnap && aOldHistLen > 0 && aTotalNow > aOldHistLen &&
            aOldHistLen <= aTotalNow && aPageFirst <= aOldHistLen &&
            aTotalNow - aOldHistLen <= 12) {
            const prevLastMsg = chat.history[aOldHistLen - 1];
            const prevLastId = prevLastMsg && prevLastMsg.id ? String(prevLastMsg.id) : '';
            const lastRow = log.lastElementChild;
            const newHasThought = aNewMsgs.some(m => m && displayOf(m, chat).who === 'thought');
            if (prevLastId && prevLastId === String(log.dataset.aLastMid || '') &&
                lastRow && !lastRow.classList.contains('thought') && !newHasThought) {
                aAppendMode = true;
            }
        }
        const aRenderFrom = aAppendMode ? aOldHistLen : aPageFirst;
        let aOldRows = null;
        if (!aKeepScroll && aNewMsgs.length) {
            aOldRows = new Map();
            const oldBox = log.getBoundingClientRect();
            for (const el of log.children) {
                const k = el.dataset.hKey;
                if (!k) continue;
                const r = el.getBoundingClientRect();
                if (r.bottom < oldBox.top - 4 || r.top > oldBox.bottom + 4) continue;
                aOldRows.set(k, r.top);
            }
        }
        log.dataset.aChatKey = aChatKey;
        if (!aAppendMode) log.innerHTML = '';
        const aFrag = document.createDocumentFragment();
        // 头像显示模式（与 B 一致：full 全部 / merge 连续合并 / kkt 自己无头像 / hidden 隐藏）
        const avMode = chat.avatarMode || 'full';
        const myAvatar = (currentChatType === 'private') ? (chat.myAvatar || '') : ((chat.me && chat.me.avatar) || '');
        const avatarStateOf = (who, isContinuous) => {
            if (avMode === 'hidden' || (who === 'me' && avMode === 'kkt')) return 'none';
            if (avMode !== 'full' && isContinuous) return 'ghost';   // merge / kkt：连续消息占位但不显示
            return 'show';
        };
        const avatarUrlOf = (msg, who) => {
            if (who === 'me') return myAvatar;
            if (msg.isNurseryPet) {
                if (msg.petArt) return msg.petArt;
                try {
                    if (window.CrabNurseryCore && chat && (chat.id || currentChatId)) {
                        const pet = window.CrabNurseryCore.getPet(chat.id || currentChatId);
                        if (pet) return ((window.CrabNurseryCore.stageInfo(pet, msg.timestamp || Date.now()) || {}).stage || {}).art || '';
                    }
                } catch (e) { /* ignore */ }
                return '';
            }
            if (currentChatType === 'private') return chat.avatar || '';
            const mem = (chat.members || []).find(x => x.id === msg.senderId);
            return (mem && mem.avatar) || '';
        };

        let lastT = aAppendMode
            ? Number(log.dataset.aLastT || 0)
            : ((aPageFirst > 0 && chat.history[aPageFirst - 1] && chat.history[aPageFirst - 1].timestamp) ? chat.history[aPageFirst - 1].timestamp : 0);
        let lastKey = aAppendMode ? (log.dataset.aLastSender || null) : null;
        let lastTs = aAppendMode ? Number(log.dataset.aLastTs || 0) : 0;
        let lastTalkWho = aAppendMode ? (aLastTalkWho || null) : null;
        const applyAEmotext = (el) => {
            if (el && window.MieEmoText) {
                try { window.MieEmoText.apply(el, chat); } catch (e) { /* 忽略 */ }
            }
        };
        // 操作键按「每一轮回复」挂：角色一轮里连发多条时，只挂在最后一条下面；
// 下一轮角色回复的末条也保留自己的操作键。
        const actEligible = new Set();
        // 每条消息的解析结果（正则/炼金术/预设正则）只算一次：下面操作键判断和真正渲染都要用
        const aInfoCache = new Map();
        const aInfoAt = (idx) => {
            if (!aInfoCache.has(idx)) aInfoCache.set(idx, displayOf(chat.history[idx], chat));
            return aInfoCache.get(idx);
        };
        chat.history.forEach((m, i) => {
            if (i < aRenderFrom) return;
            const inf = aInfoAt(i);
            if (inf.who !== 'ai' || inf.nurseryPet || !(inf.text || inf.imgs || inf.voice || inf.touch)) return;
            let lastInRound = true;
            for (let j = i + 1; j < chat.history.length; j++) {
                const nf = aInfoAt(j);
                if (nf.who === 'hide' || nf.who === 'thought' || nf.who === 'sys') continue;
                if (nf.who === 'ai') lastInRound = false;
                break;
            }
            if (lastInRound) actEligible.add(i);
        });
        // Thinking 条不单独占一行：先暂存，挂到后面那条角色回复的正文上方（第一个字上面）
        const pendingThoughts = [];
        const flushStandaloneThoughts = () => {
            if (!pendingThoughts.length) return;
            const row = document.createElement('div');
            row.className = 'a-row thought';
            if (avMode !== 'hidden') {
                const sp = document.createElement('div');
                sp.className = 'a-avatar ghost';
                row.appendChild(sp);
            }
            const tbody = document.createElement('div');
            tbody.className = 'a-body';
            pendingThoughts.forEach(t => tbody.appendChild(buildThoughtPanel(t, chat)));
            pendingThoughts.length = 0;
            row.appendChild(tbody);
            aFrag.appendChild(row);
        };
        chat.history.forEach((msg, index) => {
            if (index < aRenderFrom) return;
            const info = aInfoAt(index);
            if (info.who === 'hide' || (!info.text && !info.imgs && !info.voice && !info.touch && !info.orderCard)) return;
            if (info.who !== 'thought' && info.who !== 'ai' && pendingThoughts.length) flushStandaloneThoughts();
            if (msg.timestamp - lastT > 10 * 60 * 1000 ||
                new Date(msg.timestamp).toDateString() !== new Date(lastT).toDateString()) {
                const td = timeDivider(msg.timestamp);
                td.dataset.hKey = 't' + index;
                aFrag.appendChild(td);
            }
            lastT = msg.timestamp;

            if (info.who === 'thought') {
                pendingThoughts.push({ id: msg.id || '', text: info.text, ts: msg.timestamp || 0, durationMs: msg.thinkDurationMs || 0 });
                lastKey = null;
                lastTs = msg.timestamp;
                return;
            }

            const row = document.createElement('div');
            row.dataset.hKey = 'm' + index;
            if (msg.id) row.dataset.mid = String(msg.id);
            const senderKey = msg.role === 'user' ? 'user'
                : (msg.isNurseryPet ? ('nursery_pet:' + (msg.petId || '')) : (msg.senderId || 'assistant'));

            if (info.who === 'sys') {
                row.className = 'a-row sys';
                const s = document.createElement('div');
                s.className = 'a-sys';
                s.textContent = info.text;
                row.appendChild(s);
                lastKey = null;
                aFrag.appendChild(row);
                return;
            }

            const isContinuous = lastKey === senderKey && (msg.timestamp - lastTs) < 10 * 60 * 1000;
            lastKey = senderKey;
            lastTs = msg.timestamp;

            const body = document.createElement('div');
            body.className = 'a-body';
            const avState = avatarStateOf(info.who, isContinuous);
            row.className = 'a-row' + (info.who === 'me' ? ' me' : '') + (info.nurseryPet ? ' pn-chat-row' : '') + (avState !== 'none' ? ' has-av' : '');
            /* 成员专属头像框：群聊按 senderId 取，自己发送用我的框；私聊角色/我的框；小螃蟹插话不套角色头像框 */
            const memberFrames = (currentChatType === 'group' && chat.memberAvatarFrames) ? chat.memberAvatarFrames : {};
            const msgFrame = (msg.role === 'user') ? (chat.myAvatarFrame || null)
                : (msg.isNurseryPet ? null : (currentChatType === 'group' ? (memberFrames[msg.senderId] || null) : (chat.avatarFrame || null)));
            const avEl = (state, url, frame, isPet) => {
                const hasFrame = frame && (frame.src || frame.mediaId);
                const a = document.createElement('div');
                a.className = 'a-avatar' + (state === 'ghost' ? ' ghost' : '') + (hasFrame ? ' has-frame' : '') + (isPet ? ' pn-chat-av' : '');
                if (state === 'show' && url) a.style.backgroundImage = 'url("' + String(url).replace(/"/g, '%22') + '")';
                if (hasFrame) {
                    a.style.setProperty('--frame-dx', (frame.dx || 0) + 'px');
                    a.style.setProperty('--frame-dy', (frame.dy || 0) + 'px');
                    a.style.setProperty('--frame-scale', (frame.scale || 100) / 100);
                    if (frame.src) {
                        a.style.setProperty('--frame-img', 'url("' + frame.src + '")');
                    } else if (frame.mediaId && window.FrameMediaStore) {
                        FrameMediaStore.getUrl(frame.mediaId)
                            .then(u => { a.style.setProperty('--frame-img', 'url("' + u + '")'); })
                            .catch(() => { /* 素材缺失就不画框 */ });
                    }
                }
                return a;
            };

            if (info.who === 'me') {
                if (avState !== 'none') row.appendChild(avEl(avState, avatarUrlOf(msg, 'me'), msgFrame));
                if (info.orderCard) {
                    const ocEl = window.ShopOrderCard && window.ShopOrderCard.buildElement(info.orderCard, { msg: msg, chat: chat, isSent: true });
                    if (ocEl) body.appendChild(ocEl);
                } else if (info.voice) {
                    body.appendChild(buildAVoiceBubble(info.voice, msg.id));
                } else if (info.imgs) {
                    const box = document.createElement('div');
                    box.className = 'a-imgs';
                    info.imgs.forEach(u => { const im = document.createElement('img'); im.src = u; im.loading = 'lazy'; box.appendChild(im); });
                    body.appendChild(box);
                } else if (info.touch) {
                    const b = buildATouchBubble(info);
                    b.classList.add('a-bubble');
                    body.appendChild(b);
                } else if (bubbleOff()) {
                    const b = document.createElement('div');
                    b.className = 'a-nb-me';
                    b.textContent = info.text;
                    applyAEmotext(b);
                    body.appendChild(b);
                } else {
                    const b = document.createElement('div');
                    b.className = 'a-bubble';
                    b.textContent = info.text;
                    applyAEmotext(b);
                    body.appendChild(b);
                }
                lastTalkWho = 'me';
                row.appendChild(body);
            } else {
                if (avState !== 'none') row.appendChild(avEl(avState, avatarUrlOf(msg, 'ai'), msgFrame, !!info.nurseryPet));
                if (info.name) {
                    const n = document.createElement('div');
                    n.className = 'a-who';
                    n.textContent = info.name;
                    body.appendChild(n);
                }
                if (pendingThoughts.length) {
                    pendingThoughts.forEach(t => body.appendChild(buildThoughtPanel(t, chat)));
                    pendingThoughts.length = 0;
                }
                if (info.orderCard) {
                    const ocEl = window.ShopOrderCard && window.ShopOrderCard.buildElement(info.orderCard, { msg: msg, chat: chat, isSent: false });
                    if (ocEl) body.appendChild(ocEl);
                } else if (info.voice) {
                    body.appendChild(buildAVoiceBubble(info.voice, msg.id));
                } else if (info.imgs) {
                    const box = document.createElement('div');
                    box.className = 'a-imgs';
                    info.imgs.forEach(u => { const im = document.createElement('img'); im.src = u; im.loading = 'lazy'; box.appendChild(im); });
                    body.appendChild(box);
                } else if (info.touch) {
                    const g = buildATouchBubble(info);
                    g.classList.add('a-gu');
                    if (!bubbleOff()) g.classList.add('bub');
                    body.appendChild(g);
                    if (bubbleOff() && actEligible.has(index)) body.appendChild(buildMsgActs(info.text, msg, index));
                } else {
                    const g = document.createElement('div');
                    g.className = 'a-gu' + (bubbleOff() ? '' : ' bub');
                    /* 群聊成员气泡：标记发送者，供成员专属气泡作用域样式 */
                    if (currentChatType === 'group' && msg.senderId) g.dataset.mid = msg.senderId;
                    /* 星尘雾：与 B 模式同一开关（chat.stardustEnabled），雾住的那几句包成 .mie-dust，
                       点一下由画布引擎化开（openAChat 里已把引擎挂到 #a-log） */
                    const frag = wrapAText(chat, info.text, chat.stardustEnabled === false ? null : msg.dust, msg.id || info.text);
                    if (frag.childNodes.length) g.appendChild(frag);
                    else g.textContent = info.text;
                    applyAEmotext(g);
                    body.appendChild(g);
                    /* 无气泡模式：每一轮回复只在这一轮最后一条下面挂操作键 */
                    if (bubbleOff() && actEligible.has(index)) body.appendChild(buildMsgActs(info.text, msg, index));
                }
                lastTalkWho = 'ai';
                row.appendChild(body);
            }
            if (info.who === 'ai' && !info.nurseryPet && window.MieMirrorTyping && typeof window.MieMirrorTyping.createReplayButton === 'function') {
                try {
                    const mirrorReplayBtn = window.MieMirrorTyping.createReplayButton(chat, msg);
                    if (mirrorReplayBtn) body.appendChild(mirrorReplayBtn);
                } catch (e) { /* 忽略 */ }
            }
            aFrag.appendChild(row);
        });
        flushStandaloneThoughts();
        log.appendChild(aFrag);
        /* 顶部「加载更早的消息」：还有更早的消息时显示，点一下往前多加载一页 */
        if (aPageFirst > 0 && !(aAppendMode && document.getElementById('a-load-more-btn'))) {
            const loadBtn = document.createElement('button');
            loadBtn.type = 'button';
            loadBtn.id = 'a-load-more-btn';
            loadBtn.className = 'a-load-more-btn';
            loadBtn.textContent = '加载更早的消息';
            loadBtn.addEventListener('click', aLoadOlder);
            log.insertBefore(loadBtn, log.firstChild);
        }
        /* 记住这次画到哪儿、最后一条是谁说的，下次来新消息才能只追加不重画 */
        log.dataset.aHistLen = String(aTotalNow);
        log.dataset.aBaseSnap = aBaseSnap;
        log.dataset.aLastT = String(lastT);
        log.dataset.aLastTs = String(lastTs);
        log.dataset.aLastSender = lastKey == null ? '' : String(lastKey);
        log.dataset.aLastMid = (lastMsg && lastMsg.id) ? String(lastMsg.id) : '';
        aLastTalkWho = lastTalkWho;
        if (lastTalkWho === 'ai') aReplyPending.delete(currentChatType + ':' + currentChatId);
        refreshAReplyTrigger();
        // 上面遍历历史时可能刚把「更新状态为」写进 chat.status，顶栏跟着刷新
        updateAHeader();
        if (aKeepScroll) {
            // 点了「加载更早的消息」：保持当前看到的位置不跳动
            const keep = aKeepScroll;
            aKeepScroll = null;
            log.scrollTop = Math.max(0, keep.top + (log.scrollHeight - keep.h));
        } else {
            log.scrollTop = log.scrollHeight;
        }
        if (aOldRows) animateAArrival(log, chat, aOldRows);
        /* 只给屏幕附近的 Thinking 面板/气泡保留背景模糊，滑远了摘掉 */
        if (window.MieGlassLazy) { window.MieGlassLazy.scan(log); window.MieGlassLazy.refresh(); }
        /* Claude 模式接入不明液体进度条：切换角色/开关状态时同步一次（用户从右缘滑出） */
        const aGlassKey = aChatKey + '|' + (chat.liquidBarEnabled === true ? '1' : '0');
        if (log.dataset.aGlassKey !== aGlassKey) {
            log.dataset.aGlassKey = aGlassKey;
            if (window.GlassBar && typeof window.GlassBar.sync === 'function') {
                try { window.GlassBar.sync(chat); } catch (e) { /* 忽略 */ }
            }
        }
        /* Claude 模式新消息接入聊天关键词特效 */
        if (aNewMsgs.length && window.ChatFx && typeof window.ChatFx.onMessage === 'function') {
            for (const nm of aNewMsgs) {
                try { window.ChatFx.onMessage(nm, currentChatId, currentChatType); } catch (e) { /* 忽略 */ }
            }
        }
    }

    /* Claude 模式气泡进场动画：classic=新消息淡入；shared=整列同推（新消息从侧下方滑入并淡入） */
    function animateAArrival(log, chat, before) {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const rows = Array.from(log.children).filter(el => el.dataset.hKey);
        const entering = rows.filter(el => !before.has(el.dataset.hKey));
        if (!entering.length) return;
        const EASE = 'cubic-bezier(0.3, 0.3, 0.4, 1)';
        const DUR = 320;
        const shared = chat.bubbleArrivalMode === 'shared';
        let push = 0;
        if (shared) {
            for (const el of rows) {
                const wasRank = before.get(el.dataset.hKey);
                if (wasRank == null) continue;
                const delta = wasRank - el.getBoundingClientRect().top;
                if (Math.abs(delta) > 0.5) { push = delta; break; }
            }
            if (!push && before.size === 0) {
                push = entering.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0) + 12;
            }
        }
        const box = log.getBoundingClientRect();
        for (const el of rows) {
            const r = el.getBoundingClientRect();
            if (r.bottom < box.top - 4 || r.top > box.bottom + 4) continue;
            const wasTop = before.get(el.dataset.hKey);
            if (wasTop != null) {
                if (!shared) continue;
                const dy = wasTop - r.top;
                if (Math.abs(dy) < 0.5) continue;
                el.animate(
                    [{ transform: `translateY(${dy}px)` }, { transform: 'translate(0, 0)' }],
                    { duration: DUR, easing: EASE }
                );
            } else if (shared) {
                const isMe = el.classList.contains('me');
                const bub = el.querySelector('.a-bubble, .a-gu');
                const w = bub ? bub.getBoundingClientRect().width : r.width * 0.6;
                const dx = (isMe ? 1 : -1) * w * 0.25;
                el.animate(
                    [
                        { transform: `translate(${dx}px, ${push}px)`, opacity: 0.35 },
                        { transform: 'translate(0, 0)', opacity: 1 }
                    ],
                    { duration: DUR, easing: EASE }
                );
            } else {
                el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
            }
        }
    }

    // ==================== 消息操作键（复制 / 分享 / 朗读 / 赞 / 踩 / 重新生成） ====================
    const ACT_ICONS = {
        copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
        share: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
        voice: '<polygon points="4 2.5 20 12 4 21.5 4 2.5"/>',
        up: '<path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3z"/><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>',
        down: '<path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3z"/><path d="M17 2h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/>',
        retry: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    };
    function buildMsgActs(text, msg, index) {
        const bar = document.createElement('div');
        bar.className = 'a-mact';
        const acts = [
            ['copy', '复制', () => {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text).then(() => {
                        if (typeof showToast === 'function') showToast('已复制');
                    });
                }
            }],
            ['share', '分享', () => { /* 暂不放动作 */ }],
            ['voice', '朗读', () => aSpeakMsg(text, msg)],
            ['up', '赞', () => { /* 暂不放动作 */ }],
            ['down', '踩', () => { /* 暂不放动作 */ }],
            ['retry', '重新生成', () => aRegenerate(index)],
        ];
        acts.forEach(([k, tip, fn]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.title = tip;
            b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (ACT_ICONS[k] || '') + '</svg>';
            b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
            bar.appendChild(b);
        });
        return bar;
    }

    /* 朗读：走语音配置（按角色选引擎和音色），不碰浏览器自带的 TTS */
    async function aSpeakMsg(text, msg) {
        if (!window.MinimaxVoice) return;
        const charId = (currentChatType === 'private') ? currentChatId : ((msg && msg.senderId) || currentChatId);
        try {
            if (window.MinimaxVoice.needsSequence && window.MinimaxVoice.needsSequence(text, charId)) {
                await window.MinimaxVoice.speakSequence(text, charId);
            } else {
                await window.MinimaxVoice.speak(text, charId);
            }
        } catch (e) {
            if (typeof showToast === 'function') showToast('语音：' + ((e && e.message) || '合成失败'));
        }
    }

    /* 重新生成：把这条回复（连同它之后的）退回，再让角色重答这一次 */
    async function aRegenerate(index) {
        if (typeof isGenerating !== 'undefined' && isGenerating) return;
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat || !Array.isArray(chat.history)) return;
        if (index <= 0 || index >= chat.history.length) return;
        chat.history.splice(index);
        if (currentChatType === 'private' && typeof recalculateChatStatus === 'function') recalculateChatStatus(chat);
        if (typeof saveData === 'function') await saveData();
        aSyncDirty = true;
        scheduleSync();
        if (typeof getAiReply !== 'function') return;
        showTyping();
        try {
            await getAiReply(currentChatId, currentChatType);
        } catch (e) {
            console.error('[AMode] regenerate failed:', e);
            hideTyping();
        }
    }

    // ==================== 长按气泡：功能菜单（复制/编辑/收藏/撤回/接收照片/新增/删除/分支） ====================
    // A 模式消息是独立 DOM（.a-row[data-mid]），B 模式绑在 #message-area 上的长按收不到；
    // 这里在 #a-log 上单独绑一套，菜单沿用全局液态玻璃 createContextMenu（锚点＝气泡本体）。
    function aMessageInvisibleRegex(chat) {
        if (chat && chat.showStatusUpdateMsg) {
            return /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]|\[.*?更换了头像\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?邀请了.*?进入了群聊\]|\[.*?已将.*?移出了群聊\]|\[.*?修改群名为：.*?\]|\[.*?将.*?设为群管理员\]|\[.*?取消了.*?的群管理员身份\]|\[群管理员.*?修改了群公告\]|\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]|\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]|\[.*?的禁言已到期，禁言时长[^\]]+\]|\[system-display:.*?\]/;
        }
        return /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]|\[.*?更换了头像\]|\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?邀请了.*?进入了群聊\]|\[.*?已将.*?移出了群聊\]|\[.*?修改群名为：.*?\]|\[.*?将.*?设为群管理员\]|\[.*?取消了.*?的群管理员身份\]|\[群管理员.*?修改了群公告\]|\[(?:群主|群管理员.*?)将.*?禁言了[^\]]+\]|\[(?:群主|群管理员.*?)解除了.*?的禁言，禁言时长[^\]]+\]|\[.*?的禁言已到期，禁言时长[^\]]+\]|\[system-display:.*?\]/;
    }

    // 消息编辑 / 新增弹窗是 Phone 页面里的绝对定位弹层，会被 A 外壳（z-index 1400）压住：
    // 打开期间搬进 #a-app，关掉后放回原位，再通知 A 重画并提示保存结果。
    function aOpenPhoneModalForChat(modal, successText) {
        if (!modal) return;
        const app = document.getElementById('a-app');
        if (!modal._aChatHome) modal._aChatHome = modal.parentElement;
        if (app && modal.parentElement !== app) app.appendChild(modal);
        modal.style.zIndex = '5000';
        const form = modal.querySelector('form');
        if (form && !form._aChatSubmitHooked) {
            form._aChatSubmitHooked = true;
            form.addEventListener('submit', () => {
                const ta = modal.querySelector('#message-edit-textarea');
                if (ta && ta.value.trim()) modal._aChatSaved = true;
            });
        }
        if (!modal._aChatBackdrop) {
            modal._aChatBackdrop = true;
            modal.addEventListener('click', (ev) => {
                if (ev.target !== modal) return;
                modal.classList.remove('visible');
                if (typeof cancelMessageEdit === 'function') { try { cancelMessageEdit(); } catch (e) { /* ignore */ } }
            });
        }
        modal.classList.add('visible');
        clearInterval(modal._aChatWatch);
        modal._aChatWatch = setInterval(() => {
            if (modal.classList.contains('visible')) return;
            clearInterval(modal._aChatWatch);
            modal._aChatWatch = null;
            const saved = !!modal._aChatSaved;
            modal._aChatSaved = false;
            if (modal._aChatHome && modal.parentElement === app) modal._aChatHome.appendChild(modal);
            modal.style.zIndex = '';
            aSyncDirty = true;
            scheduleSync();
            if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
            if (saved && successText && typeof showToast === 'function') showToast(successText);
        }, 200);
        setTimeout(() => {
            if (modal._aChatWatch) { clearInterval(modal._aChatWatch); modal._aChatWatch = null; }
        }, 120000);
    }

    function aEditMessage(messageId) {
        if (typeof startMessageEdit !== 'function') return;
        startMessageEdit(messageId);
        aOpenPhoneModalForChat(document.getElementById('message-edit-modal'), '已保存');
    }

    function aAddNewMessage(messageId) {
        if (typeof startAddNewMessage !== 'function') return;
        startAddNewMessage(messageId);
        aOpenPhoneModalForChat(document.getElementById('message-edit-modal'), '已添加');
    }

    // 删除：先立刻从历史和界面拿掉（不等 saveData 的防抖/写库），再后台落盘
    function aDeleteMessage(messageId) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat || typeof purgeDeletedMessages !== 'function') return;
        if (typeof removeContextMenu === 'function') { try { removeContextMenu(); } catch (e) { /* ignore */ } }
        const removed = purgeDeletedMessages(chat, new Set([messageId]));
        if (!removed) return;
        if (currentChatType === 'private' && typeof recalculateChatStatus === 'function') {
            try { recalculateChatStatus(chat); } catch (e) { /* ignore */ }
        }
        aSyncDirty = true;
        scheduleSync();
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
        if (typeof showToast === 'function') showToast('已删除');
        Promise.resolve().then(() => (typeof saveData === 'function' ? saveData() : null)).catch(() => { /* ignore */ });
    }

    function openAMessageMenu(row, x, y) {
        const chat = chatOf(currentChatId, currentChatType);
        const messageId = row && row.dataset ? row.dataset.mid : '';
        const message = chat && (chat.history || []).find(m => m.id === messageId);
        if (!chat || !message) return;
        if (typeof removeContextMenu === 'function') { try { removeContextMenu(); } catch (e) { /* ignore */ } }
        if (window.getSelection) { try { window.getSelection().removeAllRanges(); } catch (e) { /* ignore */ } }

        const content = String(message.content || '');
        const isImageRecognitionMsg = message.parts && message.parts.some(p => p.type === 'image');
        const isVoiceMessage = /\[.*?的语音：.*?\]/.test(content);
        const isStickerMessage = /\[.*?的表情包：.*?\]|\[.*?发送的表情包：.*?\]/.test(content);
        const isPhotoVideoMessage = /\[.*?发来的照片\/视频：.*?\]/.test(content);
        const isTransferMessage = /\[.*?给你转账：.*?\]|\[.*?的转账：.*?\]|\[.*?向.*?转账：.*?\]/.test(content);
        const isGiftMessage = /\[.*?送来的礼物：.*?\]|\[.*?向.*?送来了礼物：.*?\]/.test(content);
        const isInvisibleMessage = aMessageInvisibleRegex(chat).test(content);
        const isWithdrawn = !!message.isWithdrawn;
        const canEditText = !isImageRecognitionMsg && !isVoiceMessage && !isStickerMessage && !isPhotoVideoMessage && !isTransferMessage && !isGiftMessage && !isInvisibleMessage;

        const items = [];
        if (!isWithdrawn && canEditText) {
            items.push({ label: '复制', action: () => { if (typeof copyMessageText === 'function') copyMessageText(messageId, row); } });
            items.push({ label: '编辑', action: () => aEditMessage(messageId) });
        }
        if (!isWithdrawn && !isInvisibleMessage && window.Keepsake && typeof window.Keepsake.openSaveDialog === 'function') {
            items.push({ label: '收藏', action: () => window.Keepsake.openSaveDialog(currentChatId, currentChatType, messageId) });
        }
        if (!isWithdrawn && message.role === 'user') {
            items.push({ label: '撤回', action: () => { if (typeof withdrawMessage === 'function') withdrawMessage(messageId); } });
        }
        if (!isWithdrawn && message.role === 'assistant') {
            items.push({ label: '接收照片', action: () => { if (typeof receiveAirDropPhoto === 'function') receiveAirDropPhoto(messageId); } });
            items.push({ label: '新增', action: () => aAddNewMessage(messageId) });
        }
        items.push({ label: '删除', danger: true, action: () => aDeleteMessage(messageId) });
        items.push({ label: '从这里创建分支', action: () => { if (typeof createBranchArchiveAtMessage === 'function') createBranchArchiveAtMessage(messageId); } });
        if (!items.length || typeof createContextMenu !== 'function') return;

        const anchor = row.querySelector('.a-bubble, .a-gu, .a-nb-me, .a-touch, .a-imgs, .a-voice') || row.querySelector('.a-body') || row;
        try { if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('medium'); } catch (e) { /* ignore */ }
        createContextMenu(items, x, y, anchor, null);
    }

    function bindAMessageLongPress(log) {
        if (!log || log._aLongPressBound) return;
        log._aLongPressBound = true;
        let timer = null, fired = false, mouseStart = null;
        const pickRow = (e) => {
            const t = e.target;
            if (!t || typeof t.closest !== 'function') return null;
            if (t.closest('button, a, input, textarea, select, .a-mact, .a-load-more-btn')) return null;
            const row = t.closest('.a-row[data-mid]');
            return row || null;
        };
        const fire = (row, x, y) => {
            if (!row || !row.dataset.mid) return;
            fired = true;
            setTimeout(() => { fired = false; }, 600); // 吞掉长按松手的那一下 click
            try { openAMessageMenu(row, x, y); }
            catch (e) { console.error('[AMode] long press failed:', e); }
        };
        log.addEventListener('touchstart', (e) => {
            const row = pickRow(e);
            if (!row) return;
            const touch = e.touches && e.touches[0];
            if (!touch) return;
            clearTimeout(timer);
            timer = setTimeout(() => fire(row, touch.clientX, touch.clientY), 400);
        }, { passive: true });
        ['touchend', 'touchmove', 'touchcancel'].forEach(ev => log.addEventListener(ev, () => clearTimeout(timer), { passive: true }));
        log.addEventListener('contextmenu', (e) => {
            const row = pickRow(e);
            if (!row) return;
            e.preventDefault();
            clearTimeout(timer);
            if (document.querySelector('.context-menu')) return; // 触摸长按已弹出菜单时，压掉紧随其后的系统 contextmenu
            fire(row, e.clientX, e.clientY);
        });
        // 桌面端：鼠标左键按住 500ms 触发长按菜单（右键 contextmenu 上面已接）
        log.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            const row = pickRow(e);
            if (!row) return;
            mouseStart = { x: e.clientX, y: e.clientY };
            clearTimeout(timer);
            timer = setTimeout(() => fire(row, e.clientX, e.clientY), 500);
        });
        log.addEventListener('mousemove', (e) => {
            if (mouseStart && (Math.abs(e.clientX - mouseStart.x) > 10 || Math.abs(e.clientY - mouseStart.y) > 10)) clearTimeout(timer);
        });
        ['mouseup', 'mouseleave'].forEach(ev => log.addEventListener(ev, () => clearTimeout(timer)));
        // 长按松手后的 click 会顺手触发语音/星尘/把刚弹的菜单关掉，拦掉这一下
        log.addEventListener('click', (e) => {
            if (!fired) return;
            fired = false;
            e.stopPropagation();
            e.preventDefault();
        }, true);
    }

    function scheduleSync() { requestAnimationFrame(aSync); }

    // ==================== 输入中提示 ====================
    let typingTimer = null;
    let petWasTyping = false;
    function showTyping() {
        petWasTyping = true;
        try { if (window.APetX && APetX.petSet) APetX.petSet('typing'); } catch (e) { /* ignore */ }
        try { if (window.CrabRunwayA && CrabRunwayA.setChatState) CrabRunwayA.setChatState('replying'); } catch (e) { /* ignore */ }
        const t = document.getElementById('a-typing');
        if (!t) return;
        t.classList.add('on');
        clearTimeout(typingTimer);
        typingTimer = setTimeout(hideTyping, 90000);
    }
    function hideTyping() {
        const t = document.getElementById('a-typing');
        if (t) t.classList.remove('on');
        clearTimeout(typingTimer);
        try { if (window.CrabRunwayA && CrabRunwayA.setChatState) CrabRunwayA.setChatState('idle'); } catch (e) { /* ignore */ }
    }
    // 只有当最后一条不再是用户消息（AI 已回复）时才收起"正在输入"
    function hideTypingIfReplied(chat) {
        const h = chat && chat.history;
        const last = h && h.length ? h[h.length - 1] : null;
        if (!last || last.role !== 'user') {
            hideTyping();
            if (petWasTyping) {
                petWasTyping = false;
                try { if (window.APetX && APetX.petSet) APetX.petSet('done', 3000); } catch (e) { /* ignore */ }
                try { if (window.CrabRunwayA && CrabRunwayA.setChatState) CrabRunwayA.setChatState('done', String(last && last.content != null ? last.content : '')); } catch (e) { /* ignore */ }
            }
        }
    }

    // ==================== 发送（走 B 的 sendMessage） ====================
    // triggerReply=false：只发送消息（右下角 ↑ 和回车都是这个），角色回复由消息旁的星芒按钮触发
    // triggerReply=true ：状态卡片里的快捷回复：发完顺手叫角色回话
    function aSend(triggerReply) {
        /* 闪电边框回复进行中：发送键此时是停止方块，键盘回车也不发送新消息 */
        if (aElectricRun) return;
        const box = document.getElementById('a-box');
        if (!box) return;
        const text = (box.value || '').trim();
        const hasTouch = !!(window.TouchSpaceMIE && typeof window.TouchSpaceMIE.hasTouch === 'function' && window.TouchSpaceMIE.hasTouch());
        if (!text && !hasTouch && !triggerReply) return;
        if (typeof window.sendMessage !== 'function' || typeof messageInput === 'undefined') return;
        if (text || hasTouch) {
            box.value = '';
            box.style.height = 'auto';
            messageInput.value = text;
            try { if (window.CrabRunwayA && CrabRunwayA.onSend) CrabRunwayA.onSend(); } catch (e) { /* ignore */ }
            try {
                window.sendMessage();
            } catch (e) {
                console.error('[AMode] send failed:', e);
                box.value = text;
                messageInput.value = '';
                return;
            }
        }
        if (!triggerReply) {
            try { box.focus(); } catch (e) { /* ignore */ }
            return;
        }
        aTriggerReply();
    }

    function aTriggerReply() {
        const chatId = currentChatId, chatType = currentChatType;
        const key = chatType + ':' + chatId;
        if (aReplyPending.has(key)) return;
        if (typeof isGenerating !== 'undefined' && isGenerating) return;
        if (typeof getAiReply !== 'function') return;
        if (aElectricEnabled()) {
            aElectricRun = true;
            aElectricRunKey = key;
            setAElectricState(true, true);
        }
        aReplyPending.add(key);
        const done = () => {
            aReplyPending.delete(key);
            if (!aElectricRunKey || aElectricRunKey === key) stopAElectricRun();
            try {
                /* 用户中途停止生成 / 接口失败：最后一条仍是用户消息，手动收起「正在输入」与小人打字态 */
                const list = chatType === 'group' ? (db.groupChats || []) : (db.characters || []);
                const chat = list.find((c) => c && c.id === chatId);
                const h = chat && chat.history;
                const last = h && h.length ? h[h.length - 1] : null;
                if (!last || last.role === 'user') {
                    hideTyping();
                    if (petWasTyping) {
                        petWasTyping = false;
                        try { if (window.APetX && APetX.petSet) APetX.petSet('idle'); } catch (e) { /* ignore */ }
                    }
                }
            } catch (e) { /* ignore */ }
            try {
                if (document.body.classList.contains('a-mode')) {
                    // 只调度、不标脏：新回复期间 aSync 只往列表尾巴补新气泡，结束时不再整页重画一次
                    refreshAReplyTrigger();
                    scheduleSync();
                }
            } catch (e) { /* ignore */ }
        };
        showTyping();
        try {
            const r = getAiReply(chatId, chatType);
            if (chatType === 'group' && typeof window.noteGroupReplyTriggerClick === 'function') {
                window.noteGroupReplyTriggerClick(chatId, r);
            }
            if (r && typeof r.then === 'function') {
                r.then(done, (e) => {
                    console.error('[AMode] reply failed:', e);
                    hideTyping();
                    done();
                });
            } else done();
        } catch (e) {
            console.error('[AMode] reply failed:', e);
            hideTyping();
            done();
        }
    }

    // ==================== 「+」功能面板（复用 B 的展开面板） ====================
    let panelHome = null;
    function aPanelIsOpenInSlot() {
        const panel = document.getElementById('chat-expansion-panel');
        const slot = document.getElementById('a-expansion-slot');
        const stkSlot = document.getElementById('a-sticker-slot');
        return !!(panel && (panel.parentNode === slot || panel.parentNode === stkSlot) && panel.classList.contains('visible'));
    }
    function syncAStickerBtn() {
        const btn = document.getElementById('a-sticker');
        if (!btn) return;
        const panel = document.getElementById('chat-expansion-panel');
        const area = document.getElementById('panel-sticker-area');
        const open = aPanelIsOpenInSlot();
        const stickerShown = open && !!(area && area.style.display !== 'none');
        btn.classList.toggle('on', open);
        btn.classList.toggle('active', stickerShown);
        btn.setAttribute('aria-pressed', stickerShown ? 'true' : 'false');
        if (panel) panel.classList.toggle('a-sticker-open', stickerShown);
    }
    function toggleAStickerPanel() {
        const panel = document.getElementById('chat-expansion-panel');
        const stkSlot = document.getElementById('a-sticker-slot');
        const fnSlot = document.getElementById('a-expansion-slot');
        if (!panel || !stkSlot || !fnSlot || typeof showPanel !== 'function') return;
        if (!aPanelIsOpenInSlot()) return;
        const area = document.getElementById('panel-sticker-area');
        const stickerShown = !!(area && area.style.display !== 'none');
        if (stickerShown) {
            showPanel('none');
            syncAStickerBtn();
            return;
        }
        if (!panelHome) panelHome = panel.parentNode;
        const box = document.getElementById('a-box');
        if (box) { try { box.blur(); } catch (e) { /* ignore */ } }
        try { currentStickerMode = 'sticker'; } catch (e) { /* ignore */ }
        // 表情/颜文字面板搬到输入栏外面（底栏上方独立浮卡），不挤在输入条玻璃壳里
        stkSlot.appendChild(panel);
        showPanel('sticker');
        syncAStickerBtn();
    }
    function openExpansionPanel() {
        const panel = document.getElementById('chat-expansion-panel');
        const slot = document.getElementById('a-expansion-slot');
        if (!panel || !slot || typeof showPanel !== 'function') return;
        applyAFeatureLabelColor();
        // 已开着就收起（再点一次 + 收回）
        if (panel.classList.contains('visible') && panel.parentNode === slot) {
            showPanel('none');
            syncAStickerBtn();
            return;
        }
        if (!panelHome) panelHome = panel.parentNode;
        slot.appendChild(panel);
        showPanel('function');
        syncAStickerBtn();
    }
    // 点空白处收起：点在 A 界面里但不在这块面板/加号上
    function setupPanelBlankClose() {
        document.addEventListener('click', (e) => {
            if (!document.body.classList.contains('a-mode')) return;
            const panel = document.getElementById('chat-expansion-panel');
            if (!panel || !panel.classList.contains('visible')) return;
            if (panel.contains(e.target) || e.target.closest('#a-plus') || e.target.closest('#a-sticker')) return;
            if (typeof showPanel === 'function') showPanel('none');
        }, true);
    }
    function watchExpansionPanel() {
        const panel = document.getElementById('chat-expansion-panel');
        if (!panel) return;
        new MutationObserver(() => {
            const slot = document.getElementById('a-expansion-slot');
            const stkSlot = document.getElementById('a-sticker-slot');
            if (!panel.classList.contains('visible') && panelHome && (panel.parentNode === slot || panel.parentNode === stkSlot)) {
                panelHome.insertBefore(panel, panelHome.firstChild);
            }
            syncAStickerBtn();
        }).observe(panel, { attributes: true, attributeFilter: ['class'] });
        const area = document.getElementById('panel-sticker-area');
        if (area) {
            new MutationObserver(() => syncAStickerBtn()).observe(area, { attributes: true, attributeFilter: ['style', 'class'] });
        }
    }

    // ==================== 设置（B 的聊天设置页） ====================
    /* Claude（A）模式角色设置重新归类：
       角色 / 我 / 聊天与回复 / 外观与气泡 / 互动与特效 / 模型与高级 / 数据管理
       把原 B 的四个 Tab 里的一块块内容搬进新分类，旧 Tab 隐藏；
       原节点（输入框、开关、事件）原样保留，保存逻辑不变 */
    const A_CLAUDE_CATS = [
        { id: 'role', label: '角色' },
        { id: 'me', label: '我' },
        { id: 'chat', label: '聊天与回复' },
        { id: 'look', label: '外观与气泡' },
        { id: 'fx', label: '互动与特效' },
        { id: 'advanced', label: '模型与高级' },
        { id: 'data', label: '数据管理' }
    ];
    const A_OLD_TABS = ['setting-tab-basic', 'setting-tab-func', 'setting-tab-style', 'setting-tab-exclusive'];

    /* 小号聊天（cs-alt-mode）有自己的分类，把搬走的节点按原顺序还回原 Tab */
    function restoreASettingSections() {
        const wrap = document.getElementById('a-claude-cats');
        if (!wrap) return;
        const moved = Array.from(wrap.querySelectorAll('[data-a-orig-tab]'));
        moved.sort((a, b) => (+a.dataset.aOrigIdx || 0) - (+b.dataset.aOrigIdx || 0));
        moved.forEach((el) => {
            const tab = document.getElementById(el.dataset.aOrigTab);
            if (tab) tab.appendChild(el);
            delete el.dataset.aOrigTab;
            delete el.dataset.aOrigIdx;
        });
        wrap.remove();
        const title = document.querySelector('#chat-settings-screen .app-header .title');
        if (title) title.textContent = '聊天设置';
    }

    function setupASettingSections() {
        const scr = document.getElementById('chat-settings-screen');
        if (!scr) return;
        if (scr.classList.contains('cs-alt-mode')) { restoreASettingSections(); return; }

        const title = scr.querySelector('.app-header .title');
        if (title) title.textContent = '角色设置';

        let wrap = document.getElementById('a-claude-cats');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'a-claude-cats';
            A_CLAUDE_CATS.forEach((cfg) => {
                const cat = document.createElement('section');
                cat.className = 'a-cat';
                cat.dataset.cat = cfg.id;
                const head = document.createElement('button');
                head.type = 'button';
                head.className = 'a-sec-head';
                head.setAttribute('aria-expanded', 'true');
                head.innerHTML = '<span class="a-sec-label">' + cfg.label + '</span><span class="a-sec-caret" aria-hidden="true">›</span>';
                head.addEventListener('click', (ev) => {
                    ev.preventDefault();
                    const collapsed = cat.classList.toggle('a-collapsed');
                    head.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
                });
                const body = document.createElement('div');
                body.className = 'a-cat-body';
                cat.appendChild(head);
                cat.appendChild(body);
                wrap.appendChild(cat);
            });
            const form = document.getElementById('chat-settings-form');
            if (form) form.appendChild(wrap);
            else {
                const content = scr.querySelector('.content');
                if (content) content.appendChild(wrap);
            }
        }

        // 旧 Tab 都标 active：温度滑块等逻辑会检查 active 才挂载
        A_OLD_TABS.forEach((id) => {
            const t = document.getElementById(id);
            if (t) t.classList.add('active');
        });

        const bodyOf = (catId) => {
            const cat = wrap.querySelector('.a-cat[data-cat="' + catId + '"]');
            return cat ? cat.querySelector('.a-cat-body') : null;
        };
        const move = (el, catId) => {
            const body = bodyOf(catId);
            if (!el || !body) return;
            if (!el.dataset.aOrigTab) {
                const parent = el.parentElement;
                if (parent && parent.classList.contains('settings-tab-content')) {
                    el.dataset.aOrigTab = parent.id;
                    el.dataset.aOrigIdx = String(Array.prototype.indexOf.call(parent.children, el));
                }
            }
            body.appendChild(el);
        };

        // 角色（角色头像/真名/备注/人设 + 关联世界书）→ 角色；我的资料 → 我
        const basic = document.getElementById('setting-tab-basic');
        if (basic) {
            Array.from(basic.children).forEach((ch) => {
                if (ch.classList.contains('a-sec-head')) { ch.remove(); return; }
                move(ch, ch.id === 'cs-group-mine' ? 'me' : 'role');
            });
        }
        // 功能：聊天相关 → 聊天与回复；拉黑/清空记录/删除角色 → 数据管理
        const func = document.getElementById('setting-tab-func');
        if (func) {
            Array.from(func.children).forEach((ch) => {
                if (ch.classList.contains('a-sec-head')) { ch.remove(); return; }
                move(ch, ch.classList.contains('kkt-danger-btn') ? 'data' : 'chat');
            });
        }
        // 美化：界面/气泡/头像/背景 → 外观与气泡；气象/情绪 → 互动与特效
        const style = document.getElementById('setting-tab-style');
        if (style) {
            Array.from(style.children).forEach((ch) => {
                if (ch.classList.contains('a-sec-head')) { ch.remove(); return; }
                move(ch, ch.id === 'a-weather-section' ? 'fx' : 'look');
            });
        }
        // 专属：模型与回复 → 模型与高级；气泡动画/墨水/不明液体等 → 互动与特效
        const excl = document.getElementById('setting-tab-exclusive');
        if (excl) {
            Array.from(excl.children).forEach((ch) => {
                if (ch.classList.contains('a-sec-head')) { ch.remove(); return; }
                if (ch.id === 'a-weather-section') { move(ch, 'fx'); return; }
                if (ch.id === 'setting-exclusive-appearance' || ch.id === 'setting-exclusive-fx' || ch.id === 'setting-liquid-fold') {
                    move(ch, 'fx');
                } else {
                    move(ch, 'advanced');
                }
            });
        }
        // 动态注入的气象/情绪块（不论挂在哪个旧 Tab 下都归到互动与特效）
        const weather = document.getElementById('a-weather-section');
        if (weather) move(weather, 'fx');
    }

    let aSettingScreenObserved = false;
    /* 空闲时提前把「角色设置」整页搭好（归类 + 搬行 + 挂玻璃画布），
       这样点开设置时不用再现场归类、建 DOM，玻璃第一帧来得更快 */
    let aWarmTimer = 0, aWarmFor = '';
    function warmClaudeSettings() {
        if (!isEnabled()) return;
        const scr = document.getElementById('chat-settings-screen');
        if (!scr || scr.classList.contains('active') || scr.classList.contains('cs-alt-mode')) return;
        if (currentChatType !== 'private' || !currentChatId) return;
        const key = currentChatId + ':private';
        if (aWarmFor === key && document.getElementById('a-claude-cats')) return;
        if (typeof loadSettingsToSidebar !== 'function') return;
        try {
            restoreASettingSections();
            loadSettingsToSidebar();
            setupASettingSections();
            aWarmFor = key;
            try { aElectricRefreshSettingUI(); } catch (e) { /* ignore */ }
            try { if (window.AGlassPanels) window.AGlassPanels.refresh(); } catch (e) { /* ignore */ }
        } catch (e) { console.warn('[AMode] warm settings failed', e && e.message); }
    }
    function scheduleWarmSettings() {
        if (aWarmTimer) clearTimeout(aWarmTimer);
        aWarmTimer = setTimeout(() => { aWarmTimer = 0; warmClaudeSettings(); }, 600);
    }

    function watchASettingScreen() {
        if (aSettingScreenObserved) return;
        const scr = document.getElementById('chat-settings-screen');
        if (!scr) return;
        aSettingScreenObserved = true;
        // 只响应「进入 / 离开设置页」的 active 变化；设置页内部重建时改到根节点上的其他 class
        // （例如小号精简布局的 cs-alt-mode）不应被当成关闭设置页，否则会无限重新预热
        let wasActive = scr.classList.contains('active');
        new MutationObserver(() => {
            if (!isEnabled()) return;
            const active = scr.classList.contains('active');
            if (active === wasActive) return;
            wasActive = active;
            if (!active) {
                aCloseAllLookModals();
                setTimeout(refreshChatBg, 0);
                // 设置页关闭后聊天底栏重新可见：立刻按当前尺寸重排语音球画布（避免停在隐藏时的 1×1）
                try { applyAVoiceIcon(); } catch (e) { /* ignore */ }
                // 离开设置后：作废预热并稍后重新预热（把刚保存的值也带进去）
                if (aWarmFor) { aWarmFor = ''; scheduleWarmSettings(); }
                return;
            }
            setTimeout(() => {
                try { setupASettingSections(); } catch (e) { console.warn('[AMode] settings layout failed', e); }
                try { aElectricRefreshSettingUI(); } catch (e) { /* ignore */ }
                try { refreshChatBg(); } catch (e) { /* ignore */ }
                try { if (window.AGlassPanels) window.AGlassPanels.refresh(); } catch (e) { /* ignore */ }
            }, 0);
        }).observe(scr, { attributes: true, attributeFilter: ['class'] });
    }

    function aOpenSettings() {
        if (currentChatType === 'private' && typeof loadSettingsToSidebar === 'function') {
            const scrEl = document.getElementById('chat-settings-screen');
            const warmed = aWarmFor === (currentChatId + ':private') && !!document.getElementById('a-claude-cats') && !(scrEl && scrEl.classList.contains('cs-alt-mode'));
            if (!warmed) {
                // 先还原旧 Tab：loadSettingsToSidebar 里的「小号聊天精简布局」和气泡折叠要按原结构处理
                restoreASettingSections();
                loadSettingsToSidebar();
                setupASettingSections();   // 必须在 loadSettingsToSidebar（含气泡折叠/模式分流）之后
            }
            // 已预热过：分类 / 行 / 玻璃画布都已就绪，直接进（不再搬 DOM、不再重建）
            switchScreen('chat-settings-screen');
            try { aElectricRefreshSettingUI(); } catch (e) { /* ignore */ }
            try { if (window.AGlassPanels) window.AGlassPanels.refresh(); } catch (e) { /* ignore */ }
            setTimeout(() => { try { if (window.AGlassPanels) window.AGlassPanels.refresh(); } catch (e) { /* ignore */ } }, 80);
        } else if (currentChatType === 'group' && typeof loadGroupSettingsToSidebar === 'function') {
            loadGroupSettingsToSidebar();
            switchScreen('group-settings-screen');
        }
    }

    // ==================== 聊天列表（A 的 Chats 整页） ====================
    /* 状态栏、思考过程这类消息在聊天流里是看不见的，列表预览也要跳过它们，
       露出角色真正说的最后一句话 */
    function previewMsgOf(h) {
        for (let i = h.length - 1; i >= 0; i--) {
            const m = h[i];
            if (m && !m.isStatusUpdate && !m.isThinking) return m;
        }
        return null;
    }

    function buildChatsSheet() {
        if (document.getElementById('a-chats')) return;
        const sheet = document.createElement('div');
        sheet.id = 'a-chats';
        sheet.innerHTML = `
            <div class="a-chats-head">
                <button class="a-iconbtn" id="a-chats-close">${svg(ICONS.back)}</button>
                <div class="a-chats-title">Chats</div>
                <span style="width:40px;flex:none;"></span>
            </div>
            <div class="a-chats-body" id="a-chats-body"></div>
        `;
        document.body.appendChild(sheet);
        document.getElementById('a-chats-close').addEventListener('click', () => {
            document.getElementById('a-chats').classList.remove('on');
        });
        sheet.addEventListener('click', (e) => {
            const crow = e.target.closest('.a-crow');
            if (!crow) return;
            document.getElementById('a-chats').classList.remove('on');
            openAChat(crow.dataset.id, crow.dataset.type);
        });
    }

    function openChatsSheet() {
        buildChatsSheet();
        const body = document.getElementById('a-chats-body');
        body.innerHTML = '';
        const list = [];
        (db.characters || []).forEach(c => list.push({ id: c.id, type: 'private', chat: c }));
        (db.groups || []).forEach(g => list.push({ id: g.id, type: 'group', chat: g }));
        list.sort((a, b) => {
            const ta = (a.chat.history || []).length ? a.chat.history[a.chat.history.length - 1].timestamp : 0;
            const tb = (b.chat.history || []).length ? b.chat.history[b.chat.history.length - 1].timestamp : 0;
            return tb - ta;
        });
        if (!list.length) {
            const empty = document.createElement('div');
            empty.className = 'a-chats-empty';
            empty.textContent = '还没有聊天';
            body.appendChild(empty);
        }
        list.forEach(({ id, type, chat }) => {
            const h = chat.history || [];
            const lastVisible = previewMsgOf(h);
            const last = lastVisible ? displayOf(lastVisible, chat) : null;
            const ts = h.length ? h[h.length - 1].timestamp : 0;
            const row = document.createElement('button');
            row.className = 'a-crow';
            row.dataset.id = id;
            row.dataset.type = type;
            const mid = document.createElement('div');
            mid.className = 'a-cmid';
            const cn = document.createElement('div');
            cn.className = 'a-cn';
            cn.textContent = displayName(chat);
            const cp = document.createElement('div');
            cp.className = 'a-cp';
            let prev = last ? (last.orderCard ? '[外卖]' : (last.text || '…')) : '开始聊天吧';
            /* 雾住的句子不能在列表里漏出来（与 B 的聊天列表同规则） */
            if (last && window.MieStardust && chat.stardustEnabled !== false) {
                prev = window.MieStardust.redact(prev, lastVisible.dust);
            }
            cp.textContent = prev;
            mid.appendChild(cn);
            mid.appendChild(cp);
            const ct = document.createElement('div');
            ct.className = 'a-ct';
            ct.textContent = ts ? fmtTime(ts) : '';
            row.appendChild(mid);
            row.appendChild(ct);
            body.appendChild(row);
        });
        document.getElementById('a-chats').classList.add('on');
        if (window.MieGlassLazy) {
            window.MieGlassLazy.scan(document.getElementById('a-chats'));
            window.MieGlassLazy.refresh();
        }
    }

    // ==================== 打开聊天 ====================
    function openAChat(id, type) {
        currentChatId = id;
        currentChatType = type;
        aElectricOnChatChanged();
        aResetPage();
        rememberChat(id, type);
        closeAStatus();
        try { if (window.CrabRunwayA && CrabRunwayA.resetForChat) CrabRunwayA.resetForChat(); } catch (e) { /* ignore */ }
        try { if (window.SnowPostA && SnowPostA.resetForChat) SnowPostA.resetForChat(); } catch (e) { /* ignore */ }
        if (typeof openChatRoom === 'function') {
            openChatRoom(id, type);   // 会让 chat-room-screen 变 active → 覆盖层自动显示
        }
        // A 模式用自己的气泡样式（与 B 分开），并清掉 B 的注入防止污染
        if (typeof updateACustomBubbleStyle === 'function') {
            const ch = chatOf(id, type);
            updateACustomBubbleStyle(id, ch ? (ch.aCustomBubbleCss || '') : '', !!(ch && ch.aUseCustomBubbleCss));
        }
        applyAFeatureLabelColor(id);
        updateAHeader();
        scheduleSync();
        // 星尘画布挂到 A 的聊天流上（openChatRoom 里 B 的挂载已按模式跳过，这里直接接手）
        if (window.MieStardust) setTimeout(() => window.MieStardust.attach('a'), 120);
        // 空闲时把 Claude 模式的「角色设置」整页提前搭好（切到 Claude 模式 / 换角色都会走这里）
        scheduleWarmSettings();
        // 每次进入角色聊天界面都显示开屏
        scheduleSplash();
    }

    // 功能面板文字颜色（角色设置里自定义，'' = 跟随默认）
    function applyAFeatureLabelColor(id) {
        const app = document.getElementById('a-app');
        if (!app) return;
        const ch = (db.characters || []).find(c => c.id === (id || currentChatId));
        const color = ch && ch.featureLabelColor;
        if (color) app.style.setProperty('--a-func-label-color', color);
        else app.style.removeProperty('--a-func-label-color');
    }

    const LAST_CHAT_KEY = 'mie_a_last_chat_v1';
    function rememberChat(id, type) {
        if (id == null || id === '') return;
        try {
            localStorage.setItem(LAST_CHAT_KEY, JSON.stringify({
                id: String(id), type: type === 'group' ? 'group' : 'private', t: Date.now(),
            }));
        } catch (e) { /* ignore */ }
    }
    function findLastChat() {
        try {
            const v = JSON.parse(localStorage.getItem(LAST_CHAT_KEY) || 'null');
            if (!v || v.id == null) return null;
            const type = v.type === 'group' ? 'group' : 'private';
            const list = type === 'group' ? db.groups : db.characters;
            const found = (list || []).find(c => String(c.id) === String(v.id));
            return found ? { id: found.id, type } : null;
        } catch (e) { return null; }
    }
    function findMostRecentChat() {
        let best = null, bestTime = -1;
        const scan = (list, type) => (list || []).forEach((c) => {
            const h = c.history || [];
            const t = h.length ? (h[h.length - 1].timestamp || 0) : 0;
            if (t > bestTime) { bestTime = t; best = { id: c.id, type }; }
        });
        scan(db.characters, 'private');
        scan(db.groups, 'group');
        return best;
    }

    // ==================== 覆盖层可见性：跟随 chat-room-screen ====================
    function appVisible() {
        const room = document.getElementById('chat-room-screen');
        return !!(room && room.classList.contains('active'));
    }
    let overlayOn = null;
    function updateOverlay() {
        const app = document.getElementById('a-app');
        if (!app) return;
        const on = isEnabled() && appVisible();
        const changed = overlayOn !== on;
        /* zk12：状态没变直接返回——classList.toggle 在状态不变时也会重设属性产生 mutation，
           不加守卫会让 subtree class 观察者无限自触发（主线程被微任务级联焊死） */
        if (!changed) return;
        overlayOn = on;
        app.classList.toggle('on', on);
        document.body.classList.toggle('a-chat-on', on);
        try { if (window.SnowPostA && SnowPostA.sync) SnowPostA.sync(); } catch (e) { /* ignore */ }
        if (on) {
            // A 壳子真正显形后再放开启动前对原主屏的遮挡，避免首次启动先闪一下 PHONE 主屏
            document.documentElement.classList.remove('a-boot');
            updateAHeader();
            scheduleSync();
            if (splashPending) {
                splashPending = false;
                clearTimeout(splashTimer);
                if (shouldShowSplashNow()) {
                    splashTimer = setTimeout(() => {
                        if (document.body.classList.contains('a-chat-on') && shouldShowSplashNow()) showSplash();
                    }, 0);
                }
            }
        } else closeAStatus();   // 浮层是 body 上的固定层，A 壳一收就得跟着收
        // 壳一显形/一收起就让螃蟹重算该不该按住：设置页里点返回时它不然会先闪出来再弹走
        if (changed && window.AMaple && window.AMaple.sync) {
            try { window.AMaple.sync(); } catch (e) { /* ignore */ }
        }
    }
    function setupScreenWatcher() {
        new MutationObserver(() => updateOverlay()).observe(document.body, {
            attributes: true, attributeFilter: ['class'], subtree: true
        });
    }

    // ==================== 锁屏 ====================
    let lockClockTimer = null;
    let lockUnlocked = false;

    function buildLockScreen() {
        if (document.getElementById('a-lock')) return;
        lockUnlocked = false;
        const lock = document.createElement('div');
        lock.id = 'a-lock';
        lock.innerHTML = `
            <div class="al-inner">
                <div class="al-time" id="al-time">--:--</div>
                <div class="al-date" id="al-date"></div>
            </div>
            <div class="al-track" id="al-track">
                <span class="al-hint">slide to unlock</span>
                <div class="al-knob" id="al-knob">${svg('<path d="M9 6l6 6-6 6"/>')}</div>
            </div>
        `;
        document.body.appendChild(lock);
        updateLockClock();
        lockClockTimer = setInterval(updateLockClock, 15000);
        setupLockDrag(lock);
    }

    function updateLockClock() {
        const t = document.getElementById('al-time');
        const d = document.getElementById('al-date');
        if (!t || !d) return;
        const n = new Date();
        t.textContent = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
        const week = ['日', '一', '二', '三', '四', '五', '六'][n.getDay()];
        d.textContent = `${n.getMonth() + 1}月${n.getDate()}日 星期${week}`;
    }

    function setupLockDrag(lock) {
        const track = lock.querySelector('#al-track');
        const knob = lock.querySelector('#al-knob');
        if (!track || !knob) return;

        let startX = 0, curX = 0, dragging = false, downX = 0;
        const maxOffset = () => Math.max(1, track.offsetWidth - knob.offsetWidth - 10);

        const onDown = (x) => { dragging = true; downX = x; startX = x - curX; knob.classList.add('dragging'); };
        const onMove = (x) => {
            if (!dragging || lockUnlocked) return;
            curX = Math.max(0, Math.min(maxOffset(), x - startX));
            knob.style.transform = `translateX(${curX}px)`;
            const hint = track.querySelector('.al-hint');
            if (hint) hint.style.opacity = String(Math.max(0, 1 - curX / (maxOffset() * 0.45)));
        };
        const onUp = () => {
            if (!dragging) return;
            dragging = false;
            knob.classList.remove('dragging');
            if (curX > maxOffset() * 0.7) {
                unlockLockScreen();
            } else {
                curX = 0;
                knob.style.transform = '';
                const hint = track.querySelector('.al-hint');
                if (hint) hint.style.opacity = '';
            }
        };

        knob.addEventListener('pointerdown', (e) => { e.preventDefault(); onDown(e.clientX); });
        // 直接点轨道也能解锁：pointerdown 先记下起点，click 才不会被"拖动过"的判断拦住
        track.addEventListener('pointerdown', (e) => { downX = e.clientX; });
        window.addEventListener('pointermove', (e) => onMove(e.clientX));
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        track.addEventListener('click', (e) => {
            if (lockUnlocked) return;
            if (Math.abs(e.clientX - downX) > 12) return;
            unlockLockScreen();
        });
    }

    function unlockLockScreen() {
        if (lockUnlocked) return;
        lockUnlocked = true;
        const lock = document.getElementById('a-lock');
        if (lockClockTimer) { clearInterval(lockClockTimer); lockClockTimer = null; }
        if (lock) {
            lock.classList.add('hide');
            setTimeout(() => lock.remove(), 460);
        }
        const recent = findLastChat() || findMostRecentChat();
        if (recent) {
            openAChat(recent.id, recent.type);
        } else {
            if (typeof showToast === 'function') showToast('还没有聊天');
            openDrawer();
        }
    }

    /* 没有锁屏/时间页：切到 Claude 模式直接进最近在聊的那个角色 */
    function enterApp() {
        if (lockUnlocked) return false;
        lockUnlocked = true;
        if (lockClockTimer) { clearInterval(lockClockTimer); lockClockTimer = null; }
        const lock = document.getElementById('a-lock');
        if (lock) lock.remove();
        const recent = findLastChat() || findMostRecentChat();
        if (recent) { openAChat(recent.id, recent.type); return true; }
        return false;
    }

    // ==================== A 模式开屏（他/我头像 + 开屏语 + 语录库） ====================
    const A_SPLASH_CONFIG_KEY = 'mie_a_splash_v2';
    const A_SPLASH_LEGACY_MARK = 'mie_a_splash_legacy_migrated';
    const SPLASH_FALLBACK_QUOTE = '今天也会是温柔的一天';
    const SPLASH_PERIODS = [
        { id: 'morning', label: '早晨', range: '05:00～10:59', start: 5, end: 11 },
        { id: 'noon', label: '中午', range: '11:00～13:59', start: 11, end: 14 },
        { id: 'afternoon', label: '下午', range: '14:00～16:59', start: 14, end: 17 },
        { id: 'dusk', label: '傍晚', range: '17:00～18:59', start: 17, end: 19 },
        { id: 'evening', label: '晚上', range: '19:00～22:59', start: 19, end: 23 },
        { id: 'late', label: '深夜／凌晨', range: '23:00～04:59', start: 23, end: 5 },
        { id: 'daily', label: '日常与关系互动', range: '任意时段', start: -1, end: -1 },
    ];
    // 一年里的常见节日（勾选后才会额外生成；“在一起纪念日”按情侣空间绑定日期动态加入）
    const SPLASH_HOLIDAY_GROUPS = [
        { group: '传统节日', items: ['腊八节', '小年', '除夕', '春节', '元宵节', '龙抬头', '清明节', '端午节', '七夕节', '中元节', '中秋节', '重阳节', '冬至'] },
        { group: '公历节日', items: ['元旦', '情人节', '妇女节', '植树节', '愚人节', '劳动节', '青年节', '母亲节', '520', '儿童节', '父亲节', '建党节', '建军节', '教师节', '国庆节', '万圣夜', '平安夜', '圣诞节', '跨年'] },
        { group: '其他节日', items: ['感恩节'] },
    ];
    const SPLASH_SOLAR_FIXED = {
        '01-01': '元旦', '02-14': '情人节', '03-08': '妇女节', '03-12': '植树节',
        '04-01': '愚人节', '05-01': '劳动节', '05-04': '青年节', '05-20': '520',
        '06-01': '儿童节', '07-01': '建党节', '08-01': '建军节', '09-10': '教师节',
        '10-01': '国庆节', '10-31': '万圣夜', '12-24': '平安夜', '12-25': '圣诞节', '12-31': '跨年',
    };
    const SPLASH_LUNAR_FIXED = {
        '1-1': '春节', '1-15': '元宵节', '2-2': '龙抬头', '5-5': '端午节',
        '7-7': '七夕节', '7-15': '中元节', '8-15': '中秋节', '9-9': '重阳节',
        '12-8': '腊八节', '12-23': '小年',
    };
    let splashGone = false;
    let splashTimer = null;
    let splashHideTimer = null;
    let splashCleanTimer = null;
    let splashPending = false;
    let splashShownRun = false;
    let splashShownDay = '';
    let splashRuntimeExport = null;

    function splashLocalDayKey(d) {
        const dt = d instanceof Date ? d : new Date(d || Date.now());
        return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
    }
    function splashConfigRead() {
        try {
            const c = JSON.parse(localStorage.getItem(A_SPLASH_CONFIG_KEY) || '{}');
            return c && typeof c === 'object' ? c : {};
        } catch (e) { return {}; }
    }
    function splashTriggerGet() {
        const t = splashConfigRead().trigger;
        return (t === 'chat' || t === 'off' || t === 'app') ? t : 'app';
    }
    function splashTriggerSet(t) {
        const v = (t === 'chat' || t === 'off') ? t : 'app';
        const cfg = splashConfigRead();
        cfg.trigger = v;
        try { localStorage.setItem(A_SPLASH_CONFIG_KEY, JSON.stringify(cfg)); } catch (e) { /* ignore */ }
        return v;
    }
    function shouldShowSplashNow() {
        const trig = splashTriggerGet();
        if (trig === 'off') return false;
        if (trig === 'chat') return true;
        return !splashShownRun || splashShownDay !== splashLocalDayKey(new Date());
    }
    function markSplashShown() {
        splashShownRun = true;
        splashShownDay = splashLocalDayKey(new Date());
    }
    function currentPeriodCode(d) {
        const h = (d instanceof Date ? d : new Date()).getHours();
        if (h >= 5 && h < 11) return 'morning';
        if (h >= 11 && h < 14) return 'noon';
        if (h >= 14 && h < 17) return 'afternoon';
        if (h >= 17 && h < 19) return 'dusk';
        if (h >= 19 && h < 23) return 'evening';
        return 'late';
    }
    let _splashLunarFmt = null;
    function splashLunarParts(d) {
        try {
            if (!_splashLunarFmt) _splashLunarFmt = new Intl.DateTimeFormat('en-u-ca-chinese', { year: 'numeric', month: 'numeric', day: 'numeric' });
            const parts = _splashLunarFmt.formatToParts(d instanceof Date ? d : new Date(d));
            let month = 0, day = 0;
            for (const p of parts) {
                if (p.type === 'month') { const m = /(\d+)/.exec(p.value || ''); if (m) month = parseInt(m[1], 10); }
                else if (p.type === 'day') { const m = /(\d+)/.exec(p.value || ''); if (m) day = parseInt(m[1], 10); }
            }
            return { month, day };
        } catch (e) { return { month: 0, day: 0 }; }
    }
    function splashSolarTermDay(year, kind) {
        const y = year % 100;
        if (kind === 'qingming') return Math.floor(y * 0.2422 + 4.81) - Math.floor(y / 4);
        if (kind === 'dongzhi') return Math.floor(y * 0.2422 + 21.94) - Math.floor(y / 4);
        return 0;
    }
    function splashWeekdayOfMonth(year, monthIndex, weekday, nth) {
        const first = new Date(year, monthIndex, 1);
        const offset = (weekday - first.getDay() + 7) % 7;
        return 1 + offset + (nth - 1) * 7;
    }
    function splashHolidayList(chat) {
        const groups = SPLASH_HOLIDAY_GROUPS.map(g => ({ group: g.group, items: g.items.slice() }));
        try {
            if (chat && splashCoupleInfo(chat)) {
                groups[groups.length - 1].items.push('在一起纪念日');
            }
        } catch (e) { /* ignore */ }
        return groups;
    }
    function splashHolidayNamesOn(d, chat) {
        const dt = d instanceof Date ? d : new Date(d || Date.now());
        const out = [];
        const mm = String(dt.getMonth() + 1).padStart(2, '0');
        const dd = String(dt.getDate()).padStart(2, '0');
        const solar = SPLASH_SOLAR_FIXED[mm + '-' + dd];
        if (solar) out.push(solar);
        const y = dt.getFullYear();
        if (dt.getMonth() === 3 && dt.getDate() === splashSolarTermDay(y, 'qingming')) out.push('清明节');
        if (dt.getMonth() === 11 && dt.getDate() === splashSolarTermDay(y, 'dongzhi')) out.push('冬至');
        if (dt.getMonth() === 4 && dt.getDate() === splashWeekdayOfMonth(y, 4, 0, 2)) out.push('母亲节');
        if (dt.getMonth() === 5 && dt.getDate() === splashWeekdayOfMonth(y, 5, 0, 3)) out.push('父亲节');
        if (dt.getMonth() === 10 && dt.getDate() === splashWeekdayOfMonth(y, 10, 4, 4)) out.push('感恩节');
        const lunar = splashLunarParts(dt);
        const lm = lunar.month + '-' + lunar.day;
        if (SPLASH_LUNAR_FIXED[lm]) out.push(SPLASH_LUNAR_FIXED[lm]);
        try {
            const tm = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1);
            const tl = splashLunarParts(tm);
            if (tl.month === 1 && tl.day === 1) out.push('除夕');
        } catch (e) { /* ignore */ }
        try {
            const couple = chat && splashCoupleInfo(chat);
            if (couple) {
                const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(couple.since);
                if (m && Number(m[1]) < y && Number(m[2]) === dt.getMonth() + 1 && Number(m[3]) === dt.getDate()) out.push('在一起纪念日');
            }
        } catch (e) { /* ignore */ }
        return out.filter((v, i, a) => v && a.indexOf(v) === i);
    }

    function splashQuoteId() {
        return 'sq_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    }
    function splashMakeQuote(text, by, period, holiday) {
        return {
            id: splashQuoteId(),
            text: String(text == null ? '' : text).trim(),
            by: by === 'me' ? 'me' : 'friend',
            period: period || 'any',
            holiday: holiday || '',
            ts: Date.now(),
        };
    }
    function splashSaveSoon() {
        try {
            if (typeof saveData === 'function') {
                const r = saveData();
                if (r && typeof r.catch === 'function') r.catch(() => {});
            }
        } catch (e) { /* ignore */ }
    }
    function splashLegacyCustomQuotes() {
        try {
            const raw = localStorage.getItem('mie_splash_config_v1');
            if (!raw) return [];
            const c = JSON.parse(raw);
            const qs = Array.isArray(c && c.quotes) ? c.quotes.filter(q => typeof q === 'string' && q.trim()) : [];
            if (!qs.length) return [];
            const def = (window.MistSplashDefaults && Array.isArray(window.MistSplashDefaults.quotes)) ? window.MistSplashDefaults.quotes : [];
            const same = qs.length === def.length && qs.every((q, i) => q === def[i]);
            return same ? [] : qs;
        } catch (e) { return []; }
    }
    // 每个角色一本语录库：没有就首次建档；兼容旧的单句开屏语和旧的全局自定义语录
    function ensureQuoteLibrary(chat) {
        if (!chat) return [];
        let changed = false;
        if (!Array.isArray(chat.splashQuotes)) {
            const list = [];
            if (typeof chat.splashQuote === 'string' && chat.splashQuote.trim()) {
                list.push(splashMakeQuote(chat.splashQuote, 'friend', 'daily', ''));
            }
            let legacy = splashLegacyCustomQuotes();
            if (legacy.length) {
                let claimed = false;
                try { claimed = localStorage.getItem(A_SPLASH_LEGACY_MARK) === '1'; } catch (e) { /* ignore */ }
                if (!claimed) {
                    try { localStorage.setItem(A_SPLASH_LEGACY_MARK, '1'); } catch (e) { /* ignore */ }
                } else {
                    legacy = [];
                }
            }
            legacy.forEach((q) => {
                const t = q.trim();
                if (t && !list.some(it => it.text === t)) list.push(splashMakeQuote(t, 'me', 'any', ''));
            });
            chat.splashQuotes = list;
            const hLen = Array.isArray(chat.history) ? chat.history.length : 0;
            chat.splashHarvestCursor = Math.max(0, hLen - 1);
            changed = true;
        } else {
            const seen = new Set();
            const clean = [];
            chat.splashQuotes.forEach((it) => {
                if (typeof it === 'string') { it = splashMakeQuote(it, 'friend', 'daily', ''); changed = true; }
                if (!it || typeof it !== 'object') { changed = true; return; }
                if (!it.id) { it.id = splashQuoteId(); changed = true; }
                if (typeof it.text !== 'string' || !it.text.trim()) { changed = true; return; }
                it.text = it.text.trim();
                if (it.by !== 'me' && it.by !== 'friend') { it.by = 'friend'; changed = true; }
                if (!it.period) { it.period = it.by === 'me' ? 'any' : 'daily'; changed = true; }
                if (it.holiday == null) { it.holiday = ''; changed = true; }
                if (seen.has(it.id)) { it.id = splashQuoteId(); changed = true; }
                seen.add(it.id);
                clean.push(it);
            });
            if (clean.length !== chat.splashQuotes.length) { chat.splashQuotes = clean; changed = true; }
            if (typeof chat.splashHarvestCursor !== 'number') {
                chat.splashHarvestCursor = Array.isArray(chat.history) ? chat.history.length : 0;
                changed = true;
            }
        }
        if (changed) splashSaveSoon();
        splashRuntimeExport = chat.splashQuotes;
        return chat.splashQuotes;
    }
    function pickQuoteFromPool(pool, lastId) {
        if (!Array.isArray(pool) || !pool.length) return null;
        let choices = pool.filter(q => q && q.id !== lastId);
        if (!choices.length) choices = pool;
        return choices[Math.floor(Math.random() * choices.length)] || null;
    }
    // 开屏选句：先看今天现实节日，再看当前时段，最后兜底日常 / 任意 / 全部
    function pickSplashQuote(chat, opts) {
        const o = opts || {};
        const now = o.now instanceof Date ? o.now : new Date(o.now || Date.now());
        const items = chat ? ensureQuoteLibrary(chat) : [];
        const done = (item, source) => {
            if (item && o.commit && chat && item.id) {
                if (chat.splashLastQuoteId !== item.id) {
                    chat.splashLastQuoteId = item.id;
                    splashSaveSoon();
                }
            }
            return { text: item ? item.text : SPLASH_FALLBACK_QUOTE, item: item || null, source: source };
        };
        if (!chat) return done(null, 'fallback');
        const holidays = splashHolidayNamesOn(now, chat);
        if (holidays.length) {
            const pool = items.filter(q => q && q.holiday && holidays.indexOf(q.holiday) >= 0);
            const hit = pickQuoteFromPool(pool, chat.splashLastQuoteId);
            if (hit) return done(hit, 'holiday');
        }
        const period = currentPeriodCode(now);
        const timePool = items.filter(q => q && !q.holiday && (q.period === period || q.period === 'any'));
        const timeHit = pickQuoteFromPool(timePool, chat.splashLastQuoteId);
        if (timeHit) return done(timeHit, 'period');
        const dailyPool = items.filter(q => q && !q.holiday && (q.period === 'daily' || q.period === 'any' || !q.period));
        const dailyHit = pickQuoteFromPool(dailyPool, chat.splashLastQuoteId);
        if (dailyHit) return done(dailyHit, 'daily');
        const plainPool = items.filter(q => q && !q.holiday);
        const anyHit = pickQuoteFromPool(plainPool, chat.splashLastQuoteId);
        if (anyHit) return done(anyHit, 'all');
        return done(null, 'fallback');
    }
    // 进聊天后 320ms 弹开屏；首次启动时聊天页可能还在懒加载，等 A 壳子真正显形再弹
    function scheduleSplash() {
        clearTimeout(splashTimer);
        splashPending = false;
        if (!shouldShowSplashNow()) return;
        splashTimer = setTimeout(() => {
            if (!shouldShowSplashNow()) return;
            if (document.body.classList.contains('a-chat-on')) {
                showSplash();
            } else {
                splashPending = true;
            }
        }, 320);
    }
    // AI 可在聊天中用 [角色名更新开屏语：xxx] 更新开屏语（隐藏指令）
    const SPLASH_CMD = /\[(?:[^\[\]]{0,30}?)更新开屏语[：:]([\s\S]*?)\]/;
    function harvestSplashQuote(chat) {
        if (!chat || !Array.isArray(chat.history)) return;
        const lib = ensureQuoteLibrary(chat);
        const h = chat.history;
        const start = (typeof chat.splashHarvestCursor === 'number') ? chat.splashHarvestCursor : h.length;
        if (start >= h.length) return;
        let changed = false;
        const re = new RegExp(SPLASH_CMD.source, 'g');
        for (let i = start; i < h.length; i++) {
            const m = h[i];
            if (!m || m.role === 'user') continue;
            const c = m.content;
            const text = typeof c === 'string' ? c : '';
            if (!text) continue;
            re.lastIndex = 0;
            let hit;
            while ((hit = re.exec(text))) {
                const q = (hit[1] || '').trim();
                if (q && q.length <= 80 && !lib.some(it => it.text === q)) {
                    lib.push(splashMakeQuote(q, 'friend', 'daily', ''));
                    changed = true;
                }
            }
        }
        chat.splashHarvestCursor = h.length;
        if (changed) splashSaveSoon();
    }
    // 情侣空间绑定信息：spaces 里存了各角色各自的绑定关系（多角色互不影响），兼容旧的单角色 charId/since
    function splashCoupleInfo(chat) {
        if (!chat || !chat.id || chat.altOf) return null;
        try {
            const cs = db && db.coupleSpace;
            if (!cs || typeof cs !== 'object') return null;
            const id = String(chat.id);
            const spaces = (cs.spaces && typeof cs.spaces === 'object' && !Array.isArray(cs.spaces)) ? cs.spaces : null;
            const sp = spaces && spaces[id] && typeof spaces[id] === 'object' ? spaces[id] : null;
            const active = String(cs.charId || '') === id;
            if (!sp && !active) return null;
            return { since: String((sp && sp.since) || (active && cs.since) || '').trim() };
        } catch (e) { return null; }
    }
    // 未绑定情侣空间：统计「有给这个角色发过消息」的天数（同一天发多条只算一天，没发消息的日子不算）
    function splashChatDayCount(chat) {
        const seen = new Set();
        const h = (chat && Array.isArray(chat.history)) ? chat.history : [];
        for (let i = 0; i < h.length; i++) {
            const m = h[i];
            if (!m || m.role !== 'user') continue;
            let t = Number(m.timestamp || m.time || 0);
            if (!isFinite(t) || t <= 0) continue;
            if (t < 1e11) t *= 1000;   // 兼容早期秒级时间戳
            const d = new Date(t);
            if (isNaN(d.getTime())) continue;
            seen.add(d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate());
        }
        return seen.size;
    }
    function splashDays(chat) {
        try {
            const couple = splashCoupleInfo(chat);
            if (couple) {
                // 绑定了情侣空间：从绑定当天（since）算第 1 天
                const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(couple.since);
                let days = 1;
                if (m) {
                    const base = Date.UTC(+m[1], +m[2] - 1, +m[3]);
                    const now = new Date();
                    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
                    days = Math.max(1, Math.floor((today - base) / 86400000) + 1);
                }
                return '在一起第 ' + days + ' 天';
            }
            return '一起聊了 ' + splashChatDayCount(chat) + ' 天';
        } catch (e) { return ''; }
    }
    function paintSplashFaces(chat) {
        const her = document.querySelector('#a-splash .sp-face.her');
        const me = document.querySelector('#a-splash .sp-face.me');
        if (!her || !me) return;
        const herUrl = chat ? (chat.avatar || (chat.members && chat.members[0] && chat.members[0].avatar) || '') : '';
        const meUrl = chat ? (chat.myAvatar || '') : '';
        [[her, herUrl, '他'], [me, meUrl, '我']].forEach(([el, url, fallback]) => {
            if (url) {
                el.style.backgroundImage = 'url("' + String(url).replace(/"/g, '%22') + '")';
                el.classList.add('has');
            } else {
                el.style.backgroundImage = '';
                el.classList.remove('has');
                el.innerHTML = '<span>' + fallback + '</span>';
            }
        });
    }
    function showSplash() {
        if (!document.body.classList.contains('a-mode')) return;
        if (!shouldShowSplashNow()) return;
        const chat = chatOf(currentChatId, currentChatType);
        harvestSplashQuote(chat);
        const picked = pickSplashQuote(chat, { commit: true });
        let root = document.getElementById('a-splash');
        if (!root) {
            root = document.createElement('div');
            root.id = 'a-splash';
            root.innerHTML =
                '<div class="sp-in">' +
                '<div class="sp-faces">' +
                '<div class="sp-face her"><span>他</span></div>' +
                '<div class="sp-face me"><span>我</span></div>' +
                '</div>' +
                '<div class="sp-hello" id="a-sp-hello"></div>' +
                '<div class="sp-days" id="a-sp-days"></div>' +
                '</div>';
            document.body.appendChild(root);
        }
        splashGone = false;
        clearTimeout(splashHideTimer);
        clearTimeout(splashCleanTimer);
        paintSplashFaces(chat);
        const hello = root.querySelector('#a-sp-hello');
        const days = root.querySelector('#a-sp-days');
        if (hello) hello.textContent = picked.text;
        if (days) days.textContent = splashDays(chat);
        markSplashShown();
        document.body.classList.add('a-splash-on');
        root.classList.remove('out');
        root.classList.add('show');
        requestAnimationFrame(() => {
            requestAnimationFrame(() => root.classList.add('in'));
        });
        const leave = () => {
            if (splashGone) return;
            splashGone = true;
            root.classList.add('out');
            clearTimeout(splashHideTimer);
            clearTimeout(splashCleanTimer);
            splashHideTimer = setTimeout(() => document.body.classList.remove('a-splash-on'), 620);
            splashCleanTimer = setTimeout(() => {
                root.classList.remove('show', 'in', 'out');
            }, 1000);
        };
        root.onclick = leave;
        root.ontouchend = (e) => { e.preventDefault(); leave(); };
    }

    function showLockScreen() {
        // 锁屏（显示时间那一页）已去掉：进来直接就是聊天页
        enterApp();
    }

    // ==================== 抽屉（左缘把手 / 左上角 → 功能栏） ====================
    // B 全部 APP（启动逻辑对齐 ui.js 里桌面图标的渲染钩子）
    const DRAWER_APPS = [
        { label: '推特', icon: 'x', target: 'x-social-screen' },
        { label: 'instagram', icon: 'camera', target: 'instagram-screen' },
        { label: '日记', icon: 'note', target: 'diary-screen' },
        { label: '抖音', icon: 'video', target: 'douyin-screen' },
        { label: '小红书', icon: 'news', target: 'xiaohongshu-screen' },
        { label: '情侣空间', icon: 'heart', run: () => { if (window.CoupleSpace && typeof CoupleSpace.open === 'function') CoupleSpace.open(); } },
        { label: '桌宠', icon: 'seal', run: () => { if (window.APetX) window.APetX.open(); } },
        { label: '叽哩叽哩', icon: 'play', target: 'jili-screen' },
        { label: '此时此刻', icon: 'moon', target: 'tmoment-screen' },
        { label: '记忆', icon: 'folder', target: 'memory-screen' },
        { label: '世界书', icon: 'globe', run: () => { if (typeof renderWorldBookList === 'function') renderWorldBookList(); switchScreen('world-book-screen'); } },
        { label: '预设', icon: 'sliders', target: 'preset-app-screen' },
        { label: '炼金术', icon: 'flask', target: 'alchemy-screen' },
        { label: '知识库', icon: 'box', run: () => { switchScreen('knowledge-screen'); if (typeof window.renderKnowledge === 'function') window.renderKnowledge(); } },
        { label: '吃了么', icon: 'food', run: () => { if (window.FoodApp && typeof window.FoodApp.open === 'function') window.FoodApp.open(); else switchScreen('have-you-eaten-screen'); } },
        { label: '日历', icon: 'cal', target: 'calendar-screen' },
        { label: '信箱', icon: 'mail', run: () => { if (window.Mailbox) window.Mailbox.render(); switchScreen('mailbox-screen'); } },
        { label: '同页', icon: 'pen', run: () => { if (typeof window.TongyeOpen === 'function') window.TongyeOpen(); } },
        { label: '美化', icon: 'spark', run: () => { if (typeof renderCustomizeForm === 'function') renderCustomizeForm(); switchScreen('customize-screen'); } },
        { label: '钱包', icon: 'wallet', run: () => { if (typeof window.openWalletScreen === 'function') window.openWalletScreen(); } },
        { label: '商城', icon: 'bag', run: () => { if (typeof window.openShopScreen === 'function') window.openShopScreen(); else switchScreen('shop-screen'); } },
        { label: 'Steam', icon: 'gamepad', target: 'game-lobby-screen' },
        { label: '开屏语', icon: 'spark', run: () => { if (window.ASplashSet) ASplashSet.open(); } },
        { label: 'App Store', icon: 'apps', target: 'app-store-screen' },
        { label: 'API 设置', icon: 'chip', run: () => { if (window.AApiSet) AApiSet.open(); } },
    ];
    const DRAWER_PREVIEW_COUNT = 6;   // 默认只显示 6 个 APP，点「展开」看全部
    let drawerExpanded = false;
    // 侧栏展开状态不跨次保留：每次收起侧栏都回到折叠，想查看更多要重新点「展开全部」
    try { localStorage.removeItem('a_drawer_expanded'); } catch (e) { /* ignore */ }

    const DRAWER_ICONS = {
        crab: '<path d="M7.5 8.5C6 7 6.5 5 7.8 4.5M16.5 8.5C18 7 17.5 5 16.2 4.5"/><ellipse cx="12" cy="13" rx="4.5" ry="3.5"/><circle cx="10.3" cy="12.2" r="0.4" fill="currentColor" stroke="none"/><circle cx="13.7" cy="12.2" r="0.4" fill="currentColor" stroke="none"/><path d="M7.5 8.5c1.2 1 2.8 1.5 4.5 1.5s3.3-0.5 4.5-1.5"/><path d="M3.5 13.5h4M16.5 13.5h4M4.5 17.5l3.2-1.6M19.5 17.5l-3.2-1.6M7 20l2.6-2M17 20l-2.6-2"/>',
        seal: '<path stroke-width="1.5" d="M3.4 12 3.45 12.96 3.64 14.02 3.92 14.94 4.3 15.82 4.84 16.76 5.41 17.53 6.16 18.31 6.9 18.92 7.8 19.51 8.67 19.93 9.57 20.25 10.51 20.47 11.46 20.58 12.54 20.58 13.49 20.47 14.43 20.25 15.33 19.93 16.2 19.51 17.01 18.99 17.84 18.31 18.59 17.53 19.16 16.76 19.65 15.93 20.04 15.05 20.33 14.14 20.52 13.2 20.6 12.24 20.56 11.16 20.39 10.09 20.12 9.17 19.76 8.28 19.27 7.4M17.33 5.25 16.3 4.55 15.22 4.03 14.08 3.66 12.9 3.45 11.7 3.41 10.51 3.53 9.34 3.82 8.23 4.27 7.19 4.87 6.25 5.61 5.41 6.47 4.71 7.44 4.14 8.5 3.73 9.63 3.48 10.8 3.4 12"/><circle cx="10.85" cy="13.4" r="1.37" stroke="none" class="tt-muzzle" fill="currentColor" fill-opacity=".3"/><circle cx="13.15" cy="13.4" r="1.37" stroke="none" class="tt-muzzle" fill="currentColor" fill-opacity=".3"/><circle cx="12" cy="12.42" r="0.62" fill="currentColor" stroke="none"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M7.6 11.12a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"/><path stroke="none" class="tt-blush" fill="#F08AA8" fill-opacity=".85" d="M7.08 13.07A0.95 0.55 0 1 0 8.98 13.07A0.95 0.55 0 1 0 7.08 13.07Z"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M14.1 11.12a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"/><path stroke="none" class="tt-blush" fill="#F08AA8" fill-opacity=".85" d="M15.02 13.07A0.95 0.55 0 1 0 16.92 13.07A0.95 0.55 0 1 0 15.02 13.07Z"/>',
        island: '<rect x="3" y="9.25" width="18" height="6.5" rx="3.25"/><circle cx="8" cy="12.5" r="1.4" fill="currentColor" stroke="none"/><path d="M12.5 12.5h5"/>',
        chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
        cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
        pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
        news: '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9h4"/><path d="M18 14h-8"/><path d="M15 18h-5"/><path d="M10 6h8v4h-8V6z"/>',
        box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
        chip: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/>',
        spark: '<path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2L12 3z"/>',
        camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
        play: '<polygon points="5 3 19 12 5 21 5 3"/>',
        globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
        bag: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>',
        moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
        heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
        folder: '<path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
        x: '<path d="M4 4l16 16M20 4L4 20"/>',
        video: '<rect x="2.5" y="5" width="14" height="14" rx="3"/><path d="M16.5 10l5-3v10l-5-3"/>',
        sliders: '<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="17" r="2"/>',
        flask: '<path d="M9 3h6"/><path d="M10 3v6l-5 8a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 17l-5-8V3"/><path d="M7.5 16h9"/>',
        food: '<path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M9 7c0-1.5 1-1.5 1-3M13 7c0-1.5 1-1.5 1-3"/>',
        apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><path d="M16.75 14v5.5M14 16.75h5.5"/>',
        wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="16.5" cy="14.5" r="1.2" fill="currentColor" stroke="none"/>',
        gamepad: '<path d="M7 8h10a4 4 0 0 1 3.9 4.9l-1 4.2a2.4 2.4 0 0 1-4.4.7L14.5 16h-5l-1 1.8a2.4 2.4 0 0 1-4.4-.7l-1-4.2A4 4 0 0 1 7 8z"/><path d="M8 11.5v3M6.5 13h3"/><circle cx="15.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="17.5" cy="14" r="1" fill="currentColor" stroke="none"/>',
        map: '<polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/>',
        abc: '<path d="M4 7V5h16v2M9 20h6M12 4v16"/>',
        note: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
        mail: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><polyline points="2.5 7 12 14 21.5 7"/>',
        grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
        swap: '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>',
        tear: '<path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.7-.7 1.7-1.7 0-.5-.2-.9-.5-1.2-.3-.4-.5-.8-.5-1.2 0-.9.7-1.7 1.7-1.7H16c3.3 0 6-2.7 6-6 0-5-4.5-8.2-10-8.2z"/><circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="10.5" cy="6.8" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="6.8" r="1" fill="currentColor" stroke="none"/><circle cx="17.4" cy="10.5" r="1" fill="currentColor" stroke="none"/>',
        chev: '<polyline points="6 9 12 15 18 9"/>'
    };
    const drawerSvg = (p, cls) => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

    function ensureDrawer() {
        if (document.getElementById('a-drawer-wrap')) return;
        const wrap = document.createElement('div');
        wrap.id = 'a-drawer-wrap';
        wrap.innerHTML = `
            <div class="a-drawer-scrim" id="a-drawer-scrim"></div>
            <nav class="a-drawer" id="a-drawer">
                <div class="ad-brand"><span>功能</span><button type="button" class="ad-bt-set" id="ad-bt-set" aria-label="调节蓝眼泪"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="7" x2="20" y2="7"/><circle cx="9" cy="7" r="2" fill="currentColor" stroke="none"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="10" cy="17" r="2" fill="currentColor" stroke="none"/></svg></button></div>
                <div class="ad-nav">
                    <div class="ad-apps" id="ad-apps"></div>
                    <button class="ad-item ad-expand" id="ad-expand">
                        <span id="ad-expand-label">展开</span>
                        ${drawerSvg(DRAWER_ICONS.chev)}
                    </button>
                    <div class="ad-label">好友</div>
                    <div class="ad-chars" id="ad-chars"></div>
                </div>
                <div class="ad-foot">
                    <button class="ad-item" id="ad-theme" type="button" aria-pressed="false" aria-label="侧栏主题" title="侧栏主题">
                        ${drawerSvg(DRAWER_ICONS.tear)}
                    </button>
                    <button class="ad-item" id="ad-switch" type="button" aria-label="切换模式" title="切换模式">
                        ${drawerSvg(DRAWER_ICONS.swap)}
                    </button>
                </div>
            </nav>
        `;
        document.body.appendChild(wrap);
        if (window.BlueTearsSidebar) window.BlueTearsSidebar.attach(wrap);
                renderDrawerApps();
        renderDrawerChars();
        wrap.addEventListener('click', (e) => {
            if (e.target.id === 'a-drawer-scrim') { closeDrawer(); return; }
            const charItem = e.target.closest('.ad-char');
            if (charItem) {
                closeDrawer();
                setTimeout(() => openAChat(charItem.dataset.id, charItem.dataset.type), 80);
                return;
            }
            if (e.target.closest('#ad-expand')) {
                drawerExpanded = !drawerExpanded;
                renderDrawerApps();
                return;
            }
            const item = e.target.closest('.ad-item');
            if (!item) return;
            const idx = item.getAttribute('data-ad-index');
            closeDrawer();
            if (idx !== null) {
                const it = DRAWER_APPS[+idx];
                if (it && typeof it.run === 'function') {
                    setTimeout(it.run, 80);
                } else if (it && it.target) {
                    setTimeout(() => { if (typeof switchScreen === 'function') switchScreen(it.target); }, 80);
                }
                return;
            }
            if (item.id === 'ad-switch') { toggle(); return; }
        });
    }

    function renderDrawerApps() {
        const box = document.getElementById('ad-apps');
        const expandLabel = document.getElementById('ad-expand-label');
        if (!box) return;
        const count = drawerExpanded ? DRAWER_APPS.length : Math.min(DRAWER_PREVIEW_COUNT, DRAWER_APPS.length);
        box.innerHTML = DRAWER_APPS.slice(0, count).map((it, i) => `
            <button class="ad-item" data-ad-index="${i}">
                ${drawerSvg(DRAWER_ICONS[it.icon] || DRAWER_ICONS.box, it.icon === 'seal' ? 'ad-ico-seal' : '')}
                <span>${it.label}</span>
            </button>`).join('');
        if (expandLabel) {
            expandLabel.textContent = drawerExpanded ? '收起' : '展开全部';
            const expandBtn = document.getElementById('ad-expand');
            if (expandBtn) expandBtn.classList.toggle('open', drawerExpanded);
        }
    }

    function renderDrawerChars() {
        const box = document.getElementById('ad-chars');
        if (!box) return;
        box.innerHTML = '';
        const list = [];
        (db.characters || []).forEach(c => list.push({ id: c.id, type: 'private', chat: c }));
        (db.groups || []).forEach(g => list.push({ id: g.id, type: 'group', chat: g }));
        list.sort((a, b) => {
            const ta = (a.chat.history || []).length ? a.chat.history[a.chat.history.length - 1].timestamp : 0;
            const tb = (b.chat.history || []).length ? b.chat.history[b.chat.history.length - 1].timestamp : 0;
            return tb - ta;
        });
        if (!list.length) {
            const empty = document.createElement('div');
            empty.className = 'ad-chars-empty';
            empty.textContent = '还没有好友';
            box.appendChild(empty);
            return;
        }
        list.forEach(({ id, type, chat }) => {
            const h = chat.history || [];
            const lastVisible = previewMsgOf(h);
            const last = lastVisible ? displayOf(lastVisible, chat) : null;
            const ts = h.length ? h[h.length - 1].timestamp : 0;
            const row = document.createElement('button');
            row.className = 'ad-char';
            row.dataset.id = id;
            row.dataset.type = type;
            const mid = document.createElement('span');
            mid.className = 'adc-main';
            const name = document.createElement('span');
            name.className = 'adc-name';
            name.textContent = displayName(chat) || '未命名';
            const prev = document.createElement('span');
            prev.className = 'adc-prev';
            let previewText = last ? (last.orderCard ? '[外卖]' : (last.text || '…')) : '开始聊天吧';
            if (last && window.MieStardust && chat.stardustEnabled !== false) {
                previewText = window.MieStardust.redact(previewText, lastVisible.dust);
            }
            prev.textContent = previewText;
            mid.appendChild(name);
            mid.appendChild(prev);
            const time = document.createElement('span');
            time.className = 'adc-time';
            time.textContent = ts ? fmtTime(ts) : '';
            row.appendChild(mid);
            row.appendChild(time);
            box.appendChild(row);
        });
    }

    function openDrawer() {
        ensureDrawer();
        renderDrawerChars();
        requestAnimationFrame(() => {
            const w = document.getElementById('a-drawer-wrap');
            if (w) w.classList.add('open');
        });
    }

    function closeDrawer() {
        const w = document.getElementById('a-drawer-wrap');
        if (w) w.classList.remove('open');
        // 回到角色聊天/收起侧栏后，APP 列表恢复折叠，下次打开只显示前几个
        if (drawerExpanded) {
            drawerExpanded = false;
            renderDrawerApps();
        }
        try { localStorage.removeItem('a_drawer_expanded'); } catch (e) { /* ignore */ }
    }

    function ensureEdgeHandle() {
        if (document.getElementById('a-edge-handle')) return;
        const handle = document.createElement('div');
        handle.id = 'a-edge-handle';
        handle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
        document.body.appendChild(handle);
    }

    // iOS 键盘弹起时打个标记：安全区那 34px 沉到键盘底下，底部会露出一条
    // 和输入卡颜色对不上的死空间（css 按这个标记收掉）
    function setupKeyboardChrome() {
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
        const vv = window.visualViewport;
        if (!isIOS || !vv) return;
        const sync = () => {
            const kb = Math.round((window.innerHeight || 0) - vv.height - (vv.offsetTop || 0));
            document.body.classList.toggle('a-kb-up', kb > 80);
        };
        vv.addEventListener('resize', sync);
        vv.addEventListener('scroll', sync);
        document.addEventListener('focusout', () => setTimeout(sync, 450));
    }

    // ==================== 导航覆盖：A 模式下"回主屏幕"= 回聊天 ====================
    function setupNavOverrides() {
        document.body.addEventListener('click', (e) => {
            if (!document.body.classList.contains('a-mode')) return;
            const back = e.target.closest('.back-btn[data-target="home-screen"], .hidden-back-btn[data-target="home-screen"]');
            if (back) {
                e.preventDefault();
                e.stopPropagation();
                if (currentChatId) {
                    switchScreen('chat-room-screen');
                } else {
                    openChatsSheet();
                }
                return;
            }
            if (e.target.closest('#a-edge-handle')) {
                e.preventDefault();
                openDrawer();
            }
        }, true);
    }

    // ==================== 钩子：B 的渲染函数 → 同步 A 界面 ====================
    function setupHooks() {
        // 清洗脏消息：空 parts 数组会让 B 的渲染器崩掉（parts[0].type 读取 undefined）
        function sanitizeHistory(chat) {
            if (!chat || !Array.isArray(chat.history)) return;
            for (const m of chat.history) {
                if (m && Array.isArray(m.parts) && m.parts.length === 0) delete m.parts;
            }
        }
        if (typeof window.addMessageBubble === 'function') {
            const _add = window.addMessageBubble;
            window.addMessageBubble = function (message, targetChatId, targetChatType) {
                const r = _add.apply(this, arguments);
                try {
                    if (document.body.classList.contains('a-mode') &&
                        targetChatId === currentChatId && targetChatType === currentChatType) {
                        // 只有新消息时不标脏：让 aSync 自己判断能不能只追加新气泡（不再整页重画）
                        scheduleSync();
                    }
                } catch (e) { /* ignore */ }
                return r;
            };
        }
        if (typeof window.renderMessages === 'function') {
            const _render = window.renderMessages;
            window.renderMessages = function () {
                // A（Claude）模式里普通模式的那份聊天 DOM 根本看不见：不重复画那份 50 条气泡，
                // 只把数据整理一下并通知 A 自己重画；A 下面有自己的分页/渲染
                if (document.body.classList.contains('a-mode') && isEnabled()) {
                    try {
                        const c = chatOf(currentChatId, currentChatType);
                        if (c && typeof normalizeLegacyHistory === 'function') normalizeLegacyHistory(c);
                    } catch (e) { /* ignore */ }
                    aSyncDirty = true;   // 编辑/撤回/删除/分页等：A 仍强制重建
                    scheduleSync();
                    return;
                }
                let r;
                try {
                    r = _render.apply(this, arguments);
                } catch (e) {
                    // B 渲染器对脏数据崩溃时不中断 A 模式流程（A 层自己从 history 渲染）
                    console.warn('[AMode] renderMessages error:', e && e.message);
                    if (document.body.classList.contains('a-mode')) scheduleSync();
                    return r;
                }
                try {
                    if (document.body.classList.contains('a-mode')) {
                        aSyncDirty = true;   // B 重渲（编辑/撤回/删除/分页等）→ 强制 A 重建
                        scheduleSync();
                    }
                } catch (e) { /* ignore */ }
                return r;
            };
        }
        if (typeof window.openChatRoom === 'function') {
            const _open = window.openChatRoom;
            window.openChatRoom = function (chatId, type) {
                try {
                    sanitizeHistory(chatOf(chatId, type));
                } catch (e) { /* ignore */ }
                const r = _open.apply(this, arguments);
                try {
                    if (document.body.classList.contains('a-mode')) {
                        currentChatId = chatId;
                        currentChatType = type;
                        rememberChat(chatId, type);
                        // 不管从哪儿进聊天（列表 / 通知 / 商店），A 的整页 CSS 都得跟着这套界面贴上去
                        if (typeof updateACustomBubbleStyle === 'function') {
                            const ch = chatOf(chatId, type);
                            updateACustomBubbleStyle(chatId, ch ? (ch.aCustomBubbleCss || '') : '', !!(ch && ch.aUseCustomBubbleCss));
                        }
                        aSyncDirty = true;   // 切换会话：强制重建
                        aPageFirst = -1;
                        aPageChatKey = '';
                        aKeepScroll = null;
                        updateAHeader();
                        scheduleSync();
                    }
                } catch (e) { /* ignore */ }
                return r;
            };
        }
    }

    function aEbPanelHtml(opts) {
        const presetHtml = A_EB_PRESETS.map(p => `<option value="${p.id}"${opts.preset === p.id ? ' selected' : ''}>${p.label}</option>`).join('')
            + `<option value="custom"${opts.preset === 'custom' ? ' selected' : ''}>Custom 自定义</option>`;
        const slidersHtml = A_EB_SLIDERS.map(meta => {
            const val = opts[meta.key];
            const pct = ((val - meta.min) / (meta.max - meta.min)) * 100;
            return `<label class="a-eb-ctrl"><span class="a-eb-name">${meta.label}</span><input type="range" class="a-eb-range" data-eb-key="${meta.key}" min="${meta.min}" max="${meta.max}" step="${meta.step}" value="${val}" style="--p:${pct.toFixed(1)}%" aria-label="${meta.label}"><span class="a-eb-val" data-eb-val="${meta.key}">${aEbFormatVal(meta, val)}</span></label>`;
        }).join('');
        return `
        <div class="a-eb-panel" id="a-eb-panel" aria-hidden="true">
            <div class="a-eb-stage">
                <div class="a-eb-preview" id="a-eb-preview" style="border-radius:${opts.borderRadius}px">
                    <div class="a-eb-preview-title">Electric Border</div>
                    <div class="a-eb-preview-sub">实时预览</div>
                </div>
            </div>
            <div class="a-eb-controls">
                <label class="a-eb-ctrl a-eb-ctrl-select"><span class="a-eb-name">预设</span><select id="a-eb-preset" class="a-eb-select" aria-label="预设">${presetHtml}</select></label>
                <label class="a-eb-ctrl a-eb-ctrl-color"><span class="a-eb-name">颜色</span><span class="a-eb-color-wrap"><input type="color" id="a-eb-color" value="${opts.color}" aria-label="颜色"><span class="a-eb-hex" id="a-eb-color-hex">${opts.color.toUpperCase()}</span></span></label>
                ${slidersHtml}
                <div class="a-eb-toggles">
                    <div class="a-eb-toggle-row"><span class="a-eb-name">交互响应</span><label class="kkt-switch"><input type="checkbox" id="a-eb-interactive"${opts.interactive ? ' checked' : ''}><span class="kkt-slider"></span></label></div>
                    <div class="a-eb-toggle-row"><span class="a-eb-name">入场动画</span><label class="kkt-switch"><input type="checkbox" id="a-eb-intro"${opts.intro ? ' checked' : ''}><span class="kkt-slider"></span></label></div>
                </div>
            </div>
        </div>`;
    }

    function aVsColorsHtml(colors) {
        const chips = colors.map((c, i) => `<span class="a-vs-chip"><input type="color" data-vs-color="${i}" value="${c}" aria-label="颜色 ${i + 1}"><button type="button" class="a-vs-chip-x" data-vs-color-del="${i}" aria-label="删除颜色 ${i + 1}"${colors.length <= 1 ? ' disabled' : ''}>×</button></span>`).join('');
        return chips + `<button type="button" class="a-vs-chip-add" id="a-vs-color-add" aria-label="添加颜色"${colors.length >= 8 ? ' disabled' : ''}>＋</button>`;
    }
    function aVsPanelHtml(opts) {
        const style0 = (db && db.aVoiceIconStyle === 'strands') ? 'strands' : 'mic';
        const presetHtml = A_VS_PRESETS.map(p => `<option value="${p.id}"${opts.preset === p.id ? ' selected' : ''}>${p.label}</option>`).join('')
            + `<option value="custom"${opts.preset === 'custom' ? ' selected' : ''}>Custom 自定义</option>`;
        const slidersHtml = A_VS_SLIDERS.map(meta => {
            const val = opts[meta.key];
            const pct = ((val - meta.min) / (meta.max - meta.min)) * 100;
            const disabled = meta.glassOnly && !opts.glass;
            return `<label class="a-eb-ctrl a-vs-ctrl${disabled ? ' a-vs-disabled' : ''}" data-vs-row="${meta.key}"><span class="a-eb-name">${meta.label}</span><input type="range" class="a-eb-range a-vs-range" data-vs-key="${meta.key}" min="${meta.min}" max="${meta.max}" step="${meta.step}" value="${val}" style="--p:${pct.toFixed(1)}%" aria-label="${meta.label}"${disabled ? ' disabled' : ''}><span class="a-eb-val" data-vs-val="${meta.key}">${aVsFormatVal(meta, val)}</span></label>`;
        }).join('');
        return `
        <div class="a-eb-panel a-vs-panel${style0 === 'strands' ? ' a-vs-strands-on' : ''}" id="a-vs-panel" aria-hidden="true">
            <div class="a-vs-style" role="radiogroup" aria-label="语音图标样式">
                <button type="button" class="a-vs-style-opt${style0 === 'mic' ? ' on' : ''}" data-vs-style="mic" role="radio" aria-checked="${style0 === 'mic' ? 'true' : 'false'}">默认麦克风</button>
                <button type="button" class="a-vs-style-opt${style0 === 'strands' ? ' on' : ''}" data-vs-style="strands" role="radio" aria-checked="${style0 === 'strands' ? 'true' : 'false'}">光丝 Strands</button>
            </div>
            <div class="a-vs-stage">
                <div class="a-vs-preview" id="a-vs-preview"><span class="a-vs-mic-glyph" aria-hidden="true">${ICONS.voice}</span></div>
                <div class="a-vs-stage-cap" id="a-vs-stage-cap">${style0 === 'strands' ? '实时预览' : '默认麦克风图标'}</div>
            </div>
            <div class="a-vs-strands" id="a-vs-strands">
                <div class="a-eb-controls">
                    <div class="a-eb-ctrl a-vs-colors-row"><span class="a-eb-name">颜色</span><div class="a-vs-colors" id="a-vs-colors">${aVsColorsHtml(opts.colors)}</div></div>
                    <label class="a-eb-ctrl a-eb-ctrl-select"><span class="a-eb-name">预设</span><select id="a-vs-preset" class="a-eb-select" aria-label="预设">${presetHtml}</select></label>
                    ${slidersHtml}
                    <div class="a-eb-toggles a-vs-toggles">
                        <div class="a-eb-toggle-row"><span class="a-eb-name">玻璃</span><label class="kkt-switch"><input type="checkbox" id="a-vs-glass"${opts.glass ? ' checked' : ''}><span class="kkt-slider"></span></label></div>
                        <div class="a-eb-toggle-row"><span class="a-eb-name">聆听</span><label class="kkt-switch"><input type="checkbox" id="a-vs-listening"${opts.listening ? ' checked' : ''}><span class="kkt-slider"></span></label></div>
                        <div class="a-eb-toggle-row"><span class="a-eb-name">交互</span><label class="kkt-switch"><input type="checkbox" id="a-vs-interactive"${opts.interactive ? ' checked' : ''}><span class="kkt-slider"></span></label></div>
                        <div class="a-eb-toggle-row"><span class="a-eb-name">点击脉冲</span><label class="kkt-switch"><input type="checkbox" id="a-vs-clickpulse"${opts.clickPulse ? ' checked' : ''}><span class="kkt-slider"></span></label></div>
                        <div class="a-eb-toggle-row"><span class="a-eb-name">入场</span><label class="kkt-switch"><input type="checkbox" id="a-vs-intro"${opts.intro ? ' checked' : ''}><span class="kkt-slider"></span></label></div>
                    </div>
                </div>
            </div>
        </div>`;
    }

    function aSendPanelHtml(opts) {
        const style0 = aSendStyle();
        const colorsHtml = A_SLING_COLORS.map(c => {
            const val = opts[c.key];
            return `<label class="a-eb-ctrl a-sl-color-row"><span class="a-eb-name">${c.label}</span><span class="a-eb-color-wrap"><input type="color" class="a-sl-color" data-sl-color="${c.key}" value="${aSlColorToHex(val)}" aria-label="${c.label}"><span class="a-eb-hex" data-sl-hex="${c.key}">${aSlColorLabel(val)}</span></span></label>`;
        }).join('');
        const slidersHtml = A_SLING_SLIDERS.map(meta => {
            const val = opts[meta.key];
            const pct = ((val - meta.min) / (meta.max - meta.min)) * 100;
            return `<label class="a-eb-ctrl a-sl-ctrl"><span class="a-eb-name">${meta.label}</span><input type="range" class="a-eb-range a-sl-range" data-sl-key="${meta.key}" min="${meta.min}" max="${meta.max}" step="${meta.step}" value="${val}" style="--p:${pct.toFixed(1)}%" aria-label="${meta.label}"><span class="a-eb-val" data-sl-val="${meta.key}">${aSlFormatVal(meta, val)}</span></label>`;
        }).join('');
        const axis = opts.axis || 'any';
        return `
        <div class="a-eb-panel a-sl-panel${style0 === 'sling' ? ' a-sl-sling-on' : ''}" id="a-send-panel" aria-hidden="true">
            <div class="a-vs-style a-sl-style" role="radiogroup" aria-label="发送按钮样式">
                <button type="button" class="a-vs-style-opt${style0 === 'glass' ? ' on' : ''}" data-sl-style="glass" role="radio" aria-checked="${style0 === 'glass' ? 'true' : 'false'}">iOS 液态玻璃</button>
                <button type="button" class="a-vs-style-opt${style0 === 'sling' ? ' on' : ''}" data-sl-style="sling" role="radio" aria-checked="${style0 === 'sling' ? 'true' : 'false'}">Sling 吊带</button>
            </div>
            <div class="a-sl-stage">
                <div class="a-sl-preview" id="a-sl-preview"><div class="a-sl-glass-mock"><span class="a-sl-glass-btn" aria-hidden="true">${svg(ICONS.up)}</span></div></div>
                <div class="a-sl-stage-cap" id="a-sl-stage-cap">${style0 === 'sling' ? 'Sling 吊带 · 可拖拽试一下' : '当前 · iOS 液态玻璃'}</div>
            </div>
            <div class="a-sl-sling" id="a-sl-sling">
                <div class="a-eb-controls">
                    ${colorsHtml}
                    ${slidersHtml}
                    <label class="a-eb-ctrl a-eb-ctrl-select"><span class="a-eb-name">轴向</span><select id="a-sl-axis" class="a-eb-select" aria-label="轴向">
                        <option value="any"${axis === 'any' ? ' selected' : ''}>任意 Any</option>
                        <option value="horizontal"${axis === 'horizontal' ? ' selected' : ''}>水平 Horizontal</option>
                        <option value="vertical"${axis === 'vertical' ? ' selected' : ''}>垂直 Vertical</option>
                    </select></label>
                    <div class="a-eb-toggles">
                        <div class="a-eb-toggle-row"><span class="a-eb-name">点击即发送</span><label class="kkt-switch"><input type="checkbox" id="a-sl-tapsends"${opts.tapSends ? ' checked' : ''}><span class="kkt-slider"></span></label></div>
                    </div>
                </div>
            </div>
        </div>`;
    }

    // ==================== A 外观设置 · 参数弹窗（闪电边框 / 语音图标共用） ====================
    // 点「闪电边框」「语音图标」两行不再在设置卡片里内联展开，而是弹出居中的玻璃弹窗：
    // 实时预览 + 全部可调参数都在弹窗里，点遮罩 / ✕ / Esc 关闭。
    const aLookModalHooks = new WeakMap();   // modal → { onOpen, onClose }
    let aLookEscBound = false;
    function aLookEscHandler(ev) {
        if (ev.key !== 'Escape') return;
        const cur = document.querySelector('.a-look-modal.open');
        if (cur) { ev.preventDefault(); aLookModalSetOpen(cur, false); }
    }
    function aLookModalSetOpen(modal, open) {
        if (!modal) return;
        const wasOpen = modal.classList.contains('open');
        const want = !!open;
        if (wasOpen === want) return;
        if (want) {
            // 同一时间只留一个外观弹窗
            document.querySelectorAll('.a-look-modal.open').forEach(m => { if (m !== modal) aLookModalSetOpen(m, false); });
        }
        modal.classList.toggle('open', want);
        modal.setAttribute('aria-hidden', want ? 'false' : 'true');
        const hooks = aLookModalHooks.get(modal);
        if (want) modal._prevFocus = document.activeElement;
        if (hooks) {
            try { if (want && typeof hooks.onOpen === 'function') hooks.onOpen(); if (!want && typeof hooks.onClose === 'function') hooks.onClose(); } catch (e) { /* ignore */ }
        }
        if (want) {
            const x = modal.querySelector('.a-look-modal-x');
            if (x) { try { x.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        } else if (modal._prevFocus && typeof modal._prevFocus.focus === 'function') {
            try { modal._prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
            modal._prevFocus = null;
        }
        const anyOpen = !!document.querySelector('.a-look-modal.open');
        document.body.classList.toggle('a-look-modal-open', anyOpen);
        if (anyOpen && !aLookEscBound) {
            document.addEventListener('keydown', aLookEscHandler, true);
            aLookEscBound = true;
        } else if (!anyOpen && aLookEscBound) {
            document.removeEventListener('keydown', aLookEscHandler, true);
            aLookEscBound = false;
        }
    }
    function aCloseAllLookModals() {
        document.querySelectorAll('.a-look-modal.open').forEach(m => aLookModalSetOpen(m, false));
    }
    function aEnsureLookModal(id, title, panelEl) {
        let modal = document.getElementById(id);
        if (!modal) {
            modal = document.createElement('div');
            modal.id = id;
            modal.className = 'a-look-modal';
            modal.setAttribute('aria-hidden', 'true');
            modal.innerHTML = `<div class="a-look-modal-scrim" data-look-close></div>
                <div class="a-look-modal-sheet" role="dialog" aria-modal="true" aria-label="${title}">
                    <div class="a-look-modal-head">
                        <span class="a-look-modal-title">${title}</span>
                        <button type="button" class="a-look-modal-x" data-look-close aria-label="关闭">✕</button>
                    </div>
                    <div class="a-look-modal-body"></div>
                </div>`;
            modal.addEventListener('click', (e) => {
                const closer = e.target && e.target.closest ? e.target.closest('[data-look-close]') : null;
                if (closer) { e.preventDefault(); aLookModalSetOpen(modal, false); }
            });
            document.body.appendChild(modal);
        }
        if (panelEl) {
            const body = modal.querySelector('.a-look-modal-body');
            if (panelEl.parentElement !== body) {
                body.innerHTML = '';
                body.appendChild(panelEl);
            }
        }
        return modal;
    }

    // ==================== A 外观设置注入（聊天设置 · 美化标签顶部） ====================
function injectALookSettings() {
        const tab = document.getElementById('setting-tab-style');
        if (!tab || document.getElementById('a-mode-look-group')) return;
        const ebOpts = aElectricGetOptions();
        const vsOpts = aVoiceGetOptions();
        const slOpts = aSlingGetOptions();
        const group = document.createElement('div');
        group.className = 'kkt-group a-mode-look-group';
        group.id = 'a-mode-look-group';
        group.innerHTML = `
            <div class="kkt-item" id="a-mode-glass-row">
                <div class="kkt-item-label">玻璃质感</div>
                <div class="kkt-item-control">
                    <select id="a-mode-glass-select" style="border:none; background:transparent; text-align:right;">
                        <option value="frost">磨砂</option>
                        <option value="clear">通透</option>
                    </select>
                    <span class="kkt-arrow">›</span>
                </div>
            </div>
            <div class="kkt-item">
                <div class="kkt-item-label">气泡</div>
                <div class="kkt-item-control">
                    <label class="kkt-switch">
                        <input type="checkbox" id="a-mode-bubble-toggle">
                        <span class="kkt-slider"></span>
                    </label>
                </div>
            </div>
            <div class="kkt-item">
                <div class="kkt-item-label">角色名居中</div>
                <div class="kkt-item-control">
                    <label class="kkt-switch">
                        <input type="checkbox" id="a-mode-title-center">
                        <span class="kkt-slider"></span>
                    </label>
                </div>
            </div>
            <div class="kkt-item" id="a-mode-electric-row">
                <div class="kkt-item-label">闪电边框</div>
                <div class="kkt-item-control">
                    <span class="a-eb-caret" aria-hidden="true">›</span>
                    <label class="kkt-switch">
                        <input type="checkbox" id="a-mode-electric-toggle">
                        <span class="kkt-slider"></span>
                    </label>
                </div>
            </div>
            <div class="kkt-item" id="a-mode-voice-row">
                <div class="kkt-item-label">语音图标</div>
                <div class="kkt-item-control">
                    <span class="a-vs-cur" id="a-mode-voice-val">默认麦克风</span>
                    <span class="a-vs-caret" aria-hidden="true">›</span>
                </div>
            </div>
            <div class="kkt-item" id="a-mode-send-row">
                <div class="kkt-item-label">发送按钮</div>
                <div class="kkt-item-control">
                    <span class="a-vs-cur" id="a-mode-send-val">iOS 液态玻璃</span>
                    <span class="a-vs-caret" aria-hidden="true">›</span>
                </div>
            </div>
        `;
        tab.insertBefore(group, tab.firstChild);

        // 两块参数面板都搬进各自的弹窗（点设置行弹出，不再在卡片里内联展开）
        const makePanel = (html) => { const tmp = document.createElement('div'); tmp.innerHTML = html.trim(); return tmp.firstElementChild; };
        const ebPanel = makePanel(aEbPanelHtml(ebOpts));
        const ebModal = aEnsureLookModal('a-eb-modal', '闪电边框', ebPanel);
        const vsPanel = makePanel(aVsPanelHtml(vsOpts));
        const vsModal = aEnsureLookModal('a-vs-modal', '语音图标', vsPanel);
        const slPanel = makePanel(aSendPanelHtml(slOpts));
        const slModal = aEnsureLookModal('a-send-modal', '发送按钮样式', slPanel);

        const glassSel = group.querySelector('#a-mode-glass-select');
        const bubbleToggle = group.querySelector('#a-mode-bubble-toggle');
        const titleCenterToggle = group.querySelector('#a-mode-title-center');
        const electricRow = group.querySelector('#a-mode-electric-row');
        const electricToggle = group.querySelector('#a-mode-electric-toggle');
        const ebPreset = ebPanel.querySelector('#a-eb-preset');
        const ebColor = ebPanel.querySelector('#a-eb-color');
        const ebHex = ebPanel.querySelector('#a-eb-color-hex');
        const ebInteractive = ebPanel.querySelector('#a-eb-interactive');
        const ebIntro = ebPanel.querySelector('#a-eb-intro');
        glassSel.value = glassVal() >= 92 ? 'clear' : 'frost';
        bubbleToggle.checked = db.aModeBubble !== 'off';
        titleCenterToggle.checked = db.aModeTitleCenter !== false;
        let ebCharId = '';

        function syncEbForm(o) {
            ebPreset.value = o.preset;
            ebColor.value = o.color;
            ebHex.textContent = o.color.toUpperCase();
            ebPanel.querySelectorAll('.a-eb-range').forEach(inp => {
                const key = inp.dataset.ebKey;
                const meta = A_EB_SLIDER_MAP[key];
                if (!meta) return;
                const val = o[key];
                if (String(inp.value) !== String(val)) inp.value = val;
                inp.style.setProperty('--p', (((val - meta.min) / (meta.max - meta.min)) * 100).toFixed(1) + '%');
                const out = ebPanel.querySelector(`[data-eb-val="${key}"]`);
                if (out) out.textContent = aEbFormatVal(meta, val);
            });
            ebInteractive.checked = o.interactive === true;
            ebIntro.checked = o.intro !== false;
        }
        function syncElectricUI() {
            const chat = aElectricTargetChat();
            const cid = chat ? String(chat.id) : '';
            ebCharId = cid;
            electricToggle.dataset.charId = cid;
            electricToggle.checked = !!(chat && chat.aElectricBorder === true);
            const opts = aElectricGetOptions(chat);
            syncEbForm(opts);
            if (aElectricPreviewCtrl && document.getElementById('a-eb-preview')) aElectricSyncPreview(opts);
        }
        function currentEbChat() {
            const chat = aElectricTargetChat();
            if (!chat) return null;
            if (ebCharId !== String(chat.id)) {
                syncElectricUI();
                return null;
            }
            return chat;
        }
        aElectricRefreshUI = syncElectricUI;
        aLookModalHooks.set(ebModal, {
            onOpen() {
                syncElectricUI();
                ebPanel.classList.add('open');
                ebPanel.setAttribute('aria-hidden', 'false');
                electricRow.classList.add('a-eb-open');
                requestAnimationFrame(() => {
                    aElectricEnsurePreview();
                    try { if (aElectricPreviewCtrl) aElectricPreviewCtrl.refresh(); } catch (e) { /* ignore */ }
                });
            },
            onClose() {
                ebPanel.classList.remove('open');
                ebPanel.setAttribute('aria-hidden', 'true');
                electricRow.classList.remove('a-eb-open');
                try { if (aElectricPreviewCtrl) aElectricPreviewCtrl.setActive(false); } catch (e) { /* ignore */ }
                const pv = document.getElementById('a-eb-preview');
                if (pv) pv.classList.remove('a-eb-on');
            }
        });
        syncElectricUI();
        // 点「闪电边框」整行（开关以外）→ 弹出参数弹窗；开关打开时自动弹出，关闭时收起弹窗
        electricRow.addEventListener('click', (e) => {
            if (e.target && e.target.closest && e.target.closest('.kkt-switch')) return;
            aLookModalSetOpen(ebModal, true);
        });
        ebPreset.addEventListener('change', () => {
            if (!currentEbChat()) return;
            const p = A_EB_PRESETS.find(x => x.id === ebPreset.value);
            if (!p) return;
            const next = aElectricApplyOptions({ preset: p.id, color: p.color }, true);
            syncEbForm(next);
        });
        const onEbColor = (immediate) => {
            if (!currentEbChat()) return;
            const col = String(ebColor.value || '').toLowerCase();
            const next = aElectricApplyOptions({ color: col }, immediate);
            syncEbForm(next);
        };
        ebColor.addEventListener('input', () => onEbColor(false));
        ebColor.addEventListener('change', () => onEbColor(true));
        ebPanel.querySelectorAll('.a-eb-range').forEach(inp => {
            const key = inp.dataset.ebKey;
            const meta = A_EB_SLIDER_MAP[key];
            if (!meta) return;
            const apply = (immediate) => {
                if (!currentEbChat()) return;
                const val = aEbNormalizeNum(key, inp.value);
                const out = ebPanel.querySelector(`[data-eb-val="${key}"]`);
                if (out) out.textContent = aEbFormatVal(meta, val);
                inp.style.setProperty('--p', (((val - meta.min) / (meta.max - meta.min)) * 100).toFixed(1) + '%');
                aElectricApplyOptions({ [key]: val }, immediate);
            };
            inp.addEventListener('input', () => apply(false));
            inp.addEventListener('change', () => apply(true));
        });
        ebInteractive.addEventListener('change', () => {
            if (!currentEbChat()) return;
            aElectricApplyOptions({ interactive: ebInteractive.checked === true }, true);
        });
        ebIntro.addEventListener('change', () => {
            if (!currentEbChat()) return;
            aElectricApplyOptions({ intro: ebIntro.checked !== false }, true);
        });

        electricToggle.addEventListener('change', async () => {
            const chat = currentEbChat();
            if (!chat) return;
            chat.aElectricBorder = electricToggle.checked === true;
            if (!electricToggle.checked) {
                const key = currentChatType + ':' + currentChatId;
                if (aElectricRun && aElectricRunKey === key) stopAElectricRun();
                aLookModalSetOpen(ebModal, false);
            } else {
                aLookModalSetOpen(ebModal, true);
                const key = currentChatType + ':' + currentChatId;
                if (aElectricRun && aElectricRunKey === key) setAElectricState(true, true);
            }
            try { await saveData(); } catch (e) { console.error('[AMode] save failed:', e); }
        });
        titleCenterToggle.addEventListener('change', async () => {
            db.aModeTitleCenter = titleCenterToggle.checked;
            applyTitleCenter();
            try { await saveData(); } catch (e) { console.error('[AMode] save failed:', e); }
        });
        bubbleToggle.addEventListener('change', async () => {
            db.aModeBubble = bubbleToggle.checked ? 'on' : 'off';
            try { await saveData(); } catch (e) { console.error('[AMode] save failed:', e); }
            aSyncDirty = true;   // 气泡开关变了：强制重建
            scheduleSync();
        });
        glassSel.addEventListener('change', async () => {
            db.aModeGlass = glassSel.value === 'clear' ? 100 : 20;
            applyGlassTune();
            try { if (window.AGlassPanels) window.AGlassPanels.setMode(glassSel.value); } catch (e) { /* ignore */ }
            try { await saveData(); } catch (e) { console.error('[AMode] save failed:', e); }
        });
        try { if (window.AGlassPanels) window.AGlassPanels.refresh(); } catch (e) { /* ignore */ }

        // ---------- 语音图标弹窗：顶部选样式（默认麦克风 / 光丝 Strands）+ 实时预览 + Strands 参数 ----------
        const voiceRow = group.querySelector('#a-mode-voice-row');
        const voiceVal = group.querySelector('#a-mode-voice-val');
        const vsColorsBox = vsPanel.querySelector('#a-vs-colors');
        const vsStageCap = vsPanel.querySelector('#a-vs-stage-cap');

        function vsSetDisabled(glassOn) {
            vsPanel.querySelectorAll('.a-vs-ctrl').forEach(row => {
                const meta = A_VS_SLIDER_MAP[row.dataset.vsRow];
                if (!meta || !meta.glassOnly) return;
                const off = !glassOn;
                row.classList.toggle('a-vs-disabled', off);
                const inp = row.querySelector('input');
                if (inp) inp.disabled = off;
            });
        }
        function vsRenderColors(colors) {
            if (vsColorsBox) vsColorsBox.innerHTML = aVsColorsHtml(colors);
        }
        function vsSyncForm(o) {
            const presetSel = vsPanel.querySelector('#a-vs-preset');
            if (presetSel) presetSel.value = o.preset;
            vsRenderColors(o.colors);
            vsPanel.querySelectorAll('.a-vs-range').forEach(inp => {
                const key = inp.dataset.vsKey;
                const meta = A_VS_SLIDER_MAP[key];
                if (!meta) return;
                const val = o[key];
                if (String(inp.value) !== String(val)) inp.value = val;
                inp.style.setProperty('--p', (((val - meta.min) / (meta.max - meta.min)) * 100).toFixed(1) + '%');
                const out = vsPanel.querySelector(`[data-vs-val="${key}"]`);
                if (out) out.textContent = aVsFormatVal(meta, val);
            });
            vsSetDisabled(o.glass);
            const setChk = (id, v) => { const el = vsPanel.querySelector('#' + id); if (el) el.checked = !!v; };
            setChk('a-vs-glass', o.glass === true);
            setChk('a-vs-listening', o.listening === true);
            setChk('a-vs-interactive', o.interactive !== false);
            setChk('a-vs-clickpulse', o.clickPulse !== false);
            setChk('a-vs-intro', o.intro !== false);
        }
        function vsApplyStyleUI(style) {
            const strands = style === 'strands';
            vsPanel.classList.toggle('a-vs-strands-on', strands);
            vsPanel.querySelectorAll('.a-vs-style-opt').forEach(btn => {
                const on = (btn.dataset.vsStyle === 'strands') === strands;
                btn.classList.toggle('on', on);
                btn.setAttribute('aria-checked', on ? 'true' : 'false');
            });
            if (voiceVal) voiceVal.textContent = strands ? '光丝 Strands' : '默认麦克风';
            if (vsStageCap) vsStageCap.textContent = strands ? '实时预览' : '默认麦克风图标';
        }
        // 按当前样式刷新弹窗里的预览舞台：光丝 → 挂 Strands 画布；麦克风 → 显示麦克风图标
        function vsEnsureStage() {
            const box = vsPanel.querySelector('#a-vs-preview');
            if (!box) return;
            if (aVoiceStyle() === 'strands') {
                const glyph = box.querySelector('.a-vs-mic-glyph');
                if (glyph) glyph.remove();
                box.classList.add('has-canvas');
                aVoiceEnsurePreview();
            } else {
                box.classList.remove('has-canvas');
                aVoiceDestroyPreview();
                box.innerHTML = `<span class="a-vs-mic-glyph" aria-hidden="true">${ICONS.voice}</span>`;
            }
        }
        aLookModalHooks.set(vsModal, {
            onOpen() {
                vsSyncForm(aVoiceGetOptions());
                vsApplyStyleUI(aVoiceStyle());
                vsPanel.classList.add('open');
                vsPanel.setAttribute('aria-hidden', 'false');
                voiceRow.classList.add('a-eb-open');
                vsEnsureStage();
                requestAnimationFrame(() => {
                    vsEnsureStage();
                    try { if (aVoicePreviewCtrl) aVoicePreviewCtrl.resize(); } catch (e) { /* ignore */ }
                });
            },
            onClose() {
                vsPanel.classList.remove('open');
                vsPanel.setAttribute('aria-hidden', 'true');
                voiceRow.classList.remove('a-eb-open');
                aVoiceDestroyPreview();
            }
        });
        vsApplyStyleUI(aVoiceStyle());
        // 点「语音图标」整行 → 弹出设置弹窗
        voiceRow.addEventListener('click', () => aLookModalSetOpen(vsModal, true));
        // 弹窗顶部：切换语音图标样式
        vsPanel.querySelectorAll('.a-vs-style-opt').forEach(btn => {
            btn.addEventListener('click', async () => {
                const style = btn.dataset.vsStyle === 'strands' ? 'strands' : 'mic';
                if (aVoiceStyle() === style) return;
                db.aVoiceIconStyle = style;
                applyAVoiceIcon();
                vsApplyStyleUI(style);
                vsEnsureStage();
                try { await saveData(); } catch (e) { console.error('[AMode] save failed:', e); }
            });
        });
        // 颜色 chips：改色 / 删除 / 添加（事件委托，增删会重建内部 DOM）
        vsColorsBox.addEventListener('input', (e) => {
            const inp = e.target && e.target.closest ? e.target.closest('input[data-vs-color]') : null;
            if (!inp) return;
            const cur = aVoiceGetOptions();
            cur.colors[+inp.dataset.vsColor] = String(inp.value || '').toLowerCase();
            const next = aVoiceApplyOptions({ colors: cur.colors }, false);
            const presetSel = vsPanel.querySelector('#a-vs-preset');
            if (presetSel) presetSel.value = next.preset;
        });
        vsColorsBox.addEventListener('change', (e) => {
            const inp = e.target && e.target.closest ? e.target.closest('input[data-vs-color]') : null;
            if (inp) aVoicePersist(true);
        });
        vsColorsBox.addEventListener('click', (e) => {
            const t = e.target && e.target.closest ? e.target.closest('[data-vs-color-del], #a-vs-color-add') : null;
            if (!t || t.disabled) return;
            const cur = aVoiceGetOptions();
            if (t.id === 'a-vs-color-add') {
                if (cur.colors.length >= 8) return;
                const free = A_VS_LOOK_DEFAULTS.colors.find(c => cur.colors.indexOf(c) < 0) || '#ffffff';
                cur.colors.push(free);
            } else {
                if (cur.colors.length <= 1) return;
                cur.colors.splice(+t.dataset.vsColorDel, 1);
            }
            const next = aVoiceApplyOptions({ colors: cur.colors }, true);
            vsRenderColors(next.colors);
            const presetSel = vsPanel.querySelector('#a-vs-preset');
            if (presetSel) presetSel.value = next.preset;
        });
        vsPanel.querySelector('#a-vs-preset').addEventListener('change', (e) => {
            vsSyncForm(aVoiceApplyPreset(e.target.value));
        });
        vsPanel.querySelectorAll('.a-vs-range').forEach(inp => {
            const key = inp.dataset.vsKey;
            const meta = A_VS_SLIDER_MAP[key];
            if (!meta) return;
            const apply = (immediate) => {
                const val = aVsNormalizeNum(key, inp.value);
                const out = vsPanel.querySelector(`[data-vs-val="${key}"]`);
                if (out) out.textContent = aVsFormatVal(meta, val);
                inp.style.setProperty('--p', (((val - meta.min) / (meta.max - meta.min)) * 100).toFixed(1) + '%');
                aVoiceApplyOptions({ [key]: val }, immediate);
            };
            inp.addEventListener('input', () => apply(false));
            inp.addEventListener('change', () => apply(true));
        });
        vsPanel.querySelector('#a-vs-glass').addEventListener('change', (e) => {
            const next = aVoiceApplyOptions({ glass: e.target.checked === true }, true);
            vsSetDisabled(next.glass);
        });
        vsPanel.querySelector('#a-vs-listening').addEventListener('change', (e) => aVoiceApplyOptions({ listening: e.target.checked === true }, true));
        vsPanel.querySelector('#a-vs-interactive').addEventListener('change', (e) => aVoiceApplyOptions({ interactive: e.target.checked === true }, true));
        vsPanel.querySelector('#a-vs-clickpulse').addEventListener('change', (e) => aVoiceApplyOptions({ clickPulse: e.target.checked === true }, true));
        vsPanel.querySelector('#a-vs-intro').addEventListener('change', (e) => aVoiceApplyOptions({ intro: e.target.checked === true }, true));

        // ---------- 发送按钮弹窗：顶部选样式（iOS 液态玻璃 / Sling 吊带）+ 实时预览 + Sling 参数 ----------
        const sendRow = group.querySelector('#a-mode-send-row');
        const sendVal = group.querySelector('#a-mode-send-val');
        const slPreviewBox = slPanel.querySelector('#a-sl-preview');
        const slStageCap = slPanel.querySelector('#a-sl-stage-cap');
        const slRangeEls = slPanel.querySelectorAll('.a-sl-range');
        const slColorEls = slPanel.querySelectorAll('.a-sl-color');
        const slAxisSel = slPanel.querySelector('#a-sl-axis');
        const slTapSends = slPanel.querySelector('#a-sl-tapsends');

        function slSyncForm(o) {
            slColorEls.forEach(inp => {
                const key = inp.dataset.slColor;
                const hex = aSlColorToHex(o[key]);
                if (String(inp.value || '').toLowerCase() !== hex) inp.value = hex;
                const lbl = slPanel.querySelector(`[data-sl-hex="${key}"]`);
                if (lbl) lbl.textContent = aSlColorLabel(o[key]);
            });
            slRangeEls.forEach(inp => {
                const key = inp.dataset.slKey;
                const meta = A_SLING_SLIDER_MAP[key];
                if (!meta) return;
                const val = o[key];
                if (String(inp.value) !== String(val)) inp.value = val;
                inp.style.setProperty('--p', (((val - meta.min) / (meta.max - meta.min)) * 100).toFixed(1) + '%');
                const out = slPanel.querySelector(`[data-sl-val="${key}"]`);
                if (out) out.textContent = aSlFormatVal(meta, val);
            });
            slAxisSel.value = o.axis;
            slTapSends.checked = o.tapSends !== false;
        }
        function slApplyStyleUI(style) {
            const sling = style === 'sling';
            slPanel.classList.toggle('a-sl-sling-on', sling);
            slPanel.querySelectorAll('.a-sl-style .a-vs-style-opt').forEach(btn => {
                const on = (btn.dataset.slStyle === 'sling') === sling;
                btn.classList.toggle('on', on);
                btn.setAttribute('aria-checked', on ? 'true' : 'false');
            });
            if (sendVal) sendVal.textContent = sling ? 'Sling 吊带' : 'iOS 液态玻璃';
            if (slStageCap) slStageCap.textContent = sling ? 'Sling 吊带 · 可拖拽试一下' : '当前 · iOS 液态玻璃';
        }
        function slDestroyPreview() {
            if (aSlPreviewCtrl) {
                try { aSlPreviewCtrl.destroy(); } catch (e) { /* ignore */ }
                aSlPreviewCtrl = null;
            }
        }
        // 按当前样式刷新弹窗预览舞台：Sling → 挂可拖拽实例；液态玻璃 → 显示玻璃圆钮示意
        function slEnsureStage() {
            if (!slPreviewBox) return;
            if (aSendStyle() === 'sling' && window.MieSling) {
                if (aSlPreviewCtrl && aSlPreviewCtrl.root && aSlPreviewCtrl.root.isConnected && aSlPreviewCtrl.root.parentNode === slPreviewBox) {
                    try { aSlPreviewCtrl.setOptions(aSlingGetOptions()); } catch (e) { /* ignore */ }
                    aSlSyncGlass(aSlPreviewCtrl, aSlingGetOptions());
                    return;
                }
                slDestroyPreview();
                slPreviewBox.innerHTML = '';
                aSlPreviewCtrl = window.MieSling.create(slPreviewBox, aSlingGetOptions(), {});
                aSlSyncGlass(aSlPreviewCtrl, aSlingGetOptions());
            } else {
                slDestroyPreview();
                slPreviewBox.innerHTML = `<div class="a-sl-glass-mock"><span class="a-sl-glass-btn" aria-hidden="true">${svg(ICONS.up)}</span></div>`;
            }
        }
        aLookModalHooks.set(slModal, {
            onOpen() {
                slSyncForm(aSlingGetOptions());
                slApplyStyleUI(aSendStyle());
                slPanel.classList.add('open');
                slPanel.setAttribute('aria-hidden', 'false');
                sendRow.classList.add('a-eb-open');
                slEnsureStage();
                requestAnimationFrame(() => { slEnsureStage(); });
            },
            onClose() {
                slPanel.classList.remove('open');
                slPanel.setAttribute('aria-hidden', 'true');
                sendRow.classList.remove('a-eb-open');
                slDestroyPreview();
            }
        });
        slApplyStyleUI(aSendStyle());
        // 点「发送按钮」整行 → 弹出设置弹窗
        sendRow.addEventListener('click', () => aLookModalSetOpen(slModal, true));
        // 弹窗顶部：切换发送按钮样式
        slPanel.querySelectorAll('.a-sl-style .a-vs-style-opt').forEach(btn => {
            btn.addEventListener('click', async () => {
                const style = btn.dataset.slStyle === 'sling' ? 'sling' : 'glass';
                if (aSendStyle() === style) return;
                db.aSendStyle = style;
                applyASendStyle();
                slApplyStyleUI(style);
                slEnsureStage();
                aSlingPersistNow();
                try { await saveData(); } catch (e) { console.error('[AMode] save failed:', e); }
            });
        });
        // 5 个颜色：按钮底色 / 图标色 / 强调色 / 底座色 / 弹力带色
        slColorEls.forEach(inp => {
            const key = inp.dataset.slColor;
            const onColor = (immediate) => {
                const cur = aSlingGetOptions()[key];
                let val = aSlColorToHex(inp.value);
                // 底座色默认是透明白：从拾色器改色时保留原来的透明度，仍是半透明
                if (key === 'wellColor') {
                    const a = aSlColorAlpha(cur);
                    if (a < 1) val = aSlHexToRgba(val, a);
                }
                const next = aSlingApplyOptions({ [key]: val }, immediate);
                slSyncForm(next);
            };
            inp.addEventListener('input', () => onColor(false));
            inp.addEventListener('change', () => onColor(true));
        });
        // 9 个滑杆（尺寸 / 描边粗细 / 蓄力距离 / 最大拉伸 / 弹射速度 / 回弹 / 飞行距离 / 粒子数 / 散射角）
        slRangeEls.forEach(inp => {
            const key = inp.dataset.slKey;
            const meta = A_SLING_SLIDER_MAP[key];
            if (!meta) return;
            const apply = (immediate) => {
                const val = aSlNormalizeNum(key, inp.value);
                const out = slPanel.querySelector(`[data-sl-val="${key}"]`);
                if (out) out.textContent = aSlFormatVal(meta, val);
                inp.style.setProperty('--p', (((val - meta.min) / (meta.max - meta.min)) * 100).toFixed(1) + '%');
                const next = aSlingApplyOptions({ [key]: val }, immediate);
                slSyncForm(next);   // 蓄力距离 ↔ 最大拉伸 互相约束时同步另一条滑杆
            };
            inp.addEventListener('input', () => apply(false));
            inp.addEventListener('change', () => apply(true));
        });
        slAxisSel.addEventListener('change', () => {
            const next = aSlingApplyOptions({ axis: slAxisSel.value }, true);
            slSyncForm(next);
        });
        slTapSends.addEventListener('change', () => {
            const next = aSlingApplyOptions({ tapSends: slTapSends.checked === true }, true);
            slSyncForm(next);
        });
    }
    function applyTitleCenter() {
        const app = document.getElementById('a-app');
        if (app) app.classList.toggle('a-title-center', db.aModeTitleCenter !== false);
        /* 胶囊移动后玻璃镜片和背景快照要跟着重新量位置 */
        const title = app && app.querySelector('.a-title');
        if (title && title.__agController && typeof title.__agController.refresh === 'function') {
            requestAnimationFrame(() => {
                try {
                    if (title.isConnected) title.__agController.refresh();
                } catch (e) { /* ignore */ }
            });
        }
    }

    function applyLookClasses() {
        /* Claude 模式只保留液态玻璃风格（经典/液态玻璃切换已移除） */
        document.body.classList.add('a-look-glass');
        applyTitleCenter();
        refreshGlassSample();
        try {
            if (window.LGGlassA && typeof window.LGGlassA.attachAll === 'function') window.LGGlassA.attachAll();
        } catch (e) { /* ignore */ }
        try {
            if (window.AGlassPanels) {
                window.AGlassPanels.setMode(glassVal() >= 92 ? 'clear' : 'frost');
                window.AGlassPanels.refresh();
            }
        } catch (e) { /* ignore */ }
    }

    // 玻璃质感：0=磨砂 100=透明（滑杆 = 规范 §5 的材质强度 0→1.5，100 即规范原设计 1.0）
    function glassVal() {
        const v = +(db.aModeGlass == null ? 100 : db.aModeGlass);
        return Math.max(0, Math.min(100, isNaN(v) ? 100 : v));
    }

    /* ---------- 液态玻璃令牌引擎（专业规范） ----------
       采样：背景图按头部/中部/底部三个带各取 5×3 网格，去掉最暗最亮各 2 点后求均值；
       亮度 luma=(0.299R+0.587G+0.114B)/255，texture=亮暗极差，chroma=平均饱和度。
       墨水：luma<0.5 用亮字（滞回 ±0.05 防闪烁，记忆在 db.aGlassInk）；
       密度决定薄/厚 tint（亮玻璃 6%→22%，暗玻璃 10%→30%）；饱和度保留防染色。 */
    function _lgClamp01(x) { return Math.max(0, Math.min(1, x)); }

    function _lgBandStats(pts) {
        if (!pts || pts.length < 5) return null;
        const luma = p => (0.299 * p.r + 0.587 * p.g + 0.114 * p.b) / 255;
        const sorted = pts.slice().sort((a, b) => luma(a) - luma(b));
        const kept = sorted.slice(2, sorted.length - 2); // 丢最暗 2 + 最亮 2
        if (!kept.length) return null;
        let sl = 0, chroma = 0;
        kept.forEach(p => {
            sl += luma(p);
            chroma += (Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b)) / 255;
        });
        return {
            luma: sl / kept.length,
            texture: _lgClamp01(luma(sorted[sorted.length - 1]) - luma(sorted[0])),
            chroma: _lgClamp01(chroma / kept.length)
        };
    }

    const _lgSampleCache = new Map(); // bg -> bands|null
    let _lgLastBands = null;          // 当前聊天的三带采样结果
    let _lgCurrentBg = '';

    function _lgSampleBands(bg) {
        if (!bg) return Promise.resolve(null);
        if (_lgSampleCache.has(bg)) return Promise.resolve(_lgSampleCache.get(bg));
        return new Promise(resolve => {
            try {
                const img = new Image();
                img.onload = () => {
                    try {
                        const W = 64;
                        const H = Math.max(8, Math.round(W * img.naturalHeight / Math.max(1, img.naturalWidth)));
                        const cv = document.createElement('canvas');
                        cv.width = W; cv.height = H;
                        const cx = cv.getContext('2d');
                        cx.drawImage(img, 0, 0, W, H);
                        const data = cx.getImageData(0, 0, W, H).data;
                        const zone = (y0, y1) => {
                            const pts = [];
                            for (let gy = 0; gy < 3; gy++) {
                                for (let gx = 0; gx < 5; gx++) {
                                    const x = Math.min(W - 1, Math.round((gx + 0.5) / 5 * W));
                                    const y = Math.min(H - 1, Math.round((y0 + (gy + 0.5) / 3 * (y1 - y0)) * H));
                                    const i = (y * W + x) * 4;
                                    if (data[i + 3] > 10) pts.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
                                }
                            }
                            return _lgBandStats(pts);
                        };
                        const bands = { t: zone(0, 0.3), m: zone(0.35, 0.65), b: zone(0.7, 1) };
                        _lgSampleCache.set(bg, bands);
                        resolve(bands);
                    } catch (e) { resolve(null); } // 画布污染等
                };
                img.onerror = () => resolve(null);
                img.src = bg;
            } catch (e) { resolve(null); }
        });
    }

    function _lgBandTokens(st, inkMemory, unreadable) {
        const v = glassVal();
        const scale = v / 100 * 1.5;
        // 最右端"透明"：切换参考 liquid-glass-note 的 clear 材质（blur 0 / tint 近零 / 边缘厚度高光 + 近远两层投影）
        const clear = v >= 92;
        const blur = clear ? 0 : Math.round(4 + (100 - v) * 0.24);
        let dark = inkMemory === 'dark';
        if (st) {
            if (Math.abs(st.luma - 0.5) > 0.05) dark = st.luma < 0.5; // 滞回防闪烁
        } else if (unreadable) {
            dark = false; // 背景不可读：墨水取主题（亮）
        }
        if (clear) {
            // clear 材质：无模糊、极轻 smoke（只保文字可读），亮暗背景分别给边缘厚度与投影
            const satKept = st ? Math.max(0.45, 1 - 0.75 * st.chroma) : 1;
            return {
                dark,
                tint: dark ? 'rgba(16,18,22,0.10)' : 'rgba(255,255,255,0.05)',
                filter: 'blur(0px) saturate(' + Math.round((dark ? 165 : 185) * satKept) + '%) brightness(1)',
                edge: dark
                    ? 'inset 1.5px 1.5px 1px -1px rgba(255,255,255,.40), inset -1.5px -1.5px 1px -1px rgba(255,255,255,.22), inset 0 0 0 .5px rgba(255,255,255,.14), 0 7px 18px rgba(0,0,0,.30), 0 2px 5px rgba(0,0,0,.18)'
                    : 'inset 1.5px 1.5px 1px -1px rgba(255,255,255,.95), inset -1.5px -1.5px 1px -1px rgba(255,255,255,.42), inset 0 0 0 .5px rgba(255,255,255,.38), 0 7px 18px rgba(20,26,38,.105), 0 2px 5px rgba(20,26,38,.035)',
                ink: dark ? 'rgba(255,255,255,.94)' : 'rgba(0,0,0,.86)',
                inkDim: dark ? 'rgba(235,235,245,.64)' : 'rgba(60,60,67,.70)',
                blend: dark ? 'plus-lighter' : 'multiply',
                hi: dark ? 0.14 : 0.45
            };
        }
        const thin = dark ? 0.10 : 0.06, dense = dark ? 0.30 : 0.22;
        const inkBright = dark ? 0.94 : 0.14;
        const density = st
            ? _lgClamp01(0.55 * (1 - Math.abs(st.luma - inkBright)) + 0.7 * st.texture + 0.3 * st.chroma)
            : 1; // 不可读背景用高密度 tint
        const alpha = Math.min(0.72, (thin + (dense - thin) * density) * scale);
        const satKept = st ? Math.max(0.45, 1 - 0.75 * st.chroma) : 1;
        const bright = dark ? 0.85 : (scale > 0 ? (1 + 0.06 * Math.min(1, scale)) : 1); // 亮度提升随滑杆变薄
        return {
            dark,
            tint: (dark ? 'rgba(16,18,22,' : 'rgba(255,255,255,') + alpha.toFixed(3) + ')',
            filter: 'blur(' + blur + 'px) saturate(' + Math.round((dark ? 165 : 180) * satKept) + '%) brightness(' + bright.toFixed(3) + ')',
            edge: dark
                ? 'inset 1.5px 1.5px 1px -1px rgba(255,255,255,.32), inset -1.5px -1.5px 1px -1px rgba(255,255,255,.18), inset 0 0 0 .5px rgba(255,255,255,.10), 0 0 0 .5px rgba(0,0,0,.45), 0 6px 24px rgba(0,0,0,.28)'
                : 'inset 1.5px 1.5px 1px -1px rgba(255,255,255,.95), inset -1.5px -1.5px 1px -1px rgba(255,255,255,.55), inset 0 0 0 .5px rgba(255,255,255,.30), 0 0 0 .5px rgba(0,0,0,.06), 0 6px 24px rgba(0,0,0,.08)',
            ink: dark ? 'rgba(255,255,255,.94)' : 'rgba(0,0,0,.86)',
            inkDim: dark ? 'rgba(235,235,245,.64)' : 'rgba(60,60,67,.70)',
            blend: dark ? 'plus-lighter' : 'multiply',
            hi: dark ? 0.10 : 0.30
        };
    }

    async function applyGlassTune() {
        // 旧变量保留（兼容其他引用处）
        const v = glassVal();
        const bs = document.body.style;
        bs.setProperty('--glass-blur', Math.round((100 - v) * 0.38) + 'px');
        bs.setProperty('--glass-tint', (0.28 + (100 - v) * 0.0044).toFixed(3));
        bs.setProperty('--glass-tint-d', (0.3 + (100 - v) * 0.0026).toFixed(3));
        const app = document.getElementById('a-app');
        if (!app || !document.body.classList.contains('a-look-glass')) return;
        const inkMem = (db && db.aGlassInk && typeof db.aGlassInk === 'object') ? db.aGlassInk : {};
        let inkChanged = false;
        ['t', 'm', 'b'].forEach(band => {
            const st = _lgLastBands ? _lgLastBands[band] : null;
            const tk = _lgBandTokens(st, inkMem[band], !_lgLastBands);
            const want = tk.dark ? 'dark' : 'light';
            if (inkMem[band] !== want) { inkMem[band] = want; inkChanged = true; }
            const s = app.style;
            s.setProperty('--lg-tint-' + band, tk.tint);
            s.setProperty('--lg-filter-' + band, tk.filter);
            s.setProperty('--lg-edge-' + band, tk.edge);
            s.setProperty('--lg-ink-' + band, tk.ink);
            s.setProperty('--lg-ink-dim-' + band, tk.inkDim);
            s.setProperty('--lg-blend-' + band, tk.blend);
            s.setProperty('--lg-hi-' + band, String(tk.hi));
        });
        if (db) {
            db.aGlassInk = inkMem;
            if (inkChanged) { try { saveData(); } catch (e) { /* ignore */ } }
        }
    }

    async function refreshGlassSample() {
        if (!document.body.classList.contains('a-look-glass')) { _lgLastBands = null; return; }
        _lgLastBands = await _lgSampleBands(_lgCurrentBg);
        applyGlassTune();
    }
    function glassLabel(v) {
        return v >= 92 ? '透明' : '磨砂';
    }

    // ==================== 启动入口 ====================
    function killSplash() {
        // A 模式下彻底清掉 B 的开屏残留：它 z-index 是 int 最大值，
        // 播完即使透明也仍拦截所有点击（新浏览器身份下 localStorage 记号缺失时会挂载）
        try {
            if (window.mieSplash && typeof window.mieSplash.dismiss === 'function') window.mieSplash.dismiss();
        } catch (e) { /* ignore */ }
        const leftover = document.getElementById('mist-splash-overlay');
        if (leftover) leftover.remove();
    }

    function init() {
        if (!isEnabled()) {
            document.documentElement.classList.remove('a-boot');
            return;
        }
        mirrorMode('a');
        document.body.classList.add('a-mode');
        applyLookClasses();
        killSplash();
        setTimeout(killSplash, 1200);   // 兜底：万一开屏是延迟挂载的
        setupHooks();
        setupScreenWatcher();
        setupNavOverrides();
        ensureEdgeHandle();
        setupKeyboardChrome();
        ensureDrawer();
        buildAApp();
        aMigrateSlingSize(); // 旧默认 56px → 34px 一次性迁移（与液态玻璃发送键同大小）
        aMigrateSlingWell(); // 旧默认底座 #27272a → 淡色玻璃一次性迁移
        aMigrateSlingWellV5(); // 旧默认透明白底座 → 带一点冷灰蓝的淡色玻璃一次性迁移
        aMigrateSlingAccent(); // 旧默认强调色 #f5f5f5 → 深色 #18181b 一次性迁移（浅色底可见）
        applyASendStyle();   // 底栏发送键：按设置切 液态玻璃 / Sling 吊带
        applyAVoiceIcon();   // 底栏语音按钮：按设置挂 Strands 光丝球 / 默认麦克风
        watchExpansionPanel();
        setupPanelBlankClose();
        injectALookSettings();
        watchASettingScreen();
        const openedChat = enterApp();   // 不再弹锁屏（时间页），直接进聊天
        relocatePageModals();
        try { if (window.APetX && APetX.boot) APetX.boot(); } catch (e) { /* ignore */ }
        try { if (window.CrabRunwayA && CrabRunwayA.boot) CrabRunwayA.boot(); } catch (e) { console.warn('[AMode] 小螃蟹跑道挂载失败', e); }
        try { if (window.SnowPostA && SnowPostA.boot) SnowPostA.boot(); } catch (e) { console.warn('[AMode] 圣诞雪景挂载失败', e); }
        try { if (window.AMaple && AMaple.boot) AMaple.boot(); } catch (e) { console.warn('[AMode] 螃蟹挂载失败', e); }
        updateOverlay();
        // A 界面已搭好：有聊天时等 A 壳子真正显形（updateOverlay）再放开遮挡，防止懒加载期间闪 PHONE 主屏；
        // 没有聊天 / 懒加载失败时兜底放开，避免一直白屏
        if (!openedChat) document.documentElement.classList.remove('a-boot');
        else setTimeout(() => {
            if (!document.body.classList.contains('a-chat-on')) document.documentElement.classList.remove('a-boot');
        }, 5000);
    }

    /* A 模式下把页面级弹窗（语音/转账/礼物/剧情等）搬进 #a-app：
       .modal-overlay 是 absolute 定位，#a-app 是 fixed 全屏，搬进来既保证铺满
       又天然盖过 A 界面所有层，彻底避免 z-index 被压住打不开的问题 */
    function relocatePageModals() {
        const app = document.getElementById('a-app');
        if (!app) return;
        const ids = ['send-voice-modal', 'send-transfer-modal', 'send-gift-modal', 'time-skip-modal'];
        ids.forEach((id) => {
            const m = document.getElementById(id);
            if (m && m.parentElement !== app) app.appendChild(m);
        });
    }

    window.AMode = {
        isEnabled, toggle, init, showLockScreen, openDrawer, closeDrawer, openChatsSheet,
        splashDaysText: splashDays,
        splashPeriods: SPLASH_PERIODS,
        splashPeriodNow(date) { return currentPeriodCode(date || new Date()); },
        splashTrigger: splashTriggerGet,
        setSplashTrigger: splashTriggerSet,
        splashShouldShowNow: shouldShowSplashNow,
        splashHolidayGroups: splashHolidayList,
        splashHolidayNamesOn: splashHolidayNamesOn,
        splashQuoteLib: ensureQuoteLibrary,
        splashMakeQuote,
        splashPickQuote: pickSplashQuote,
        splashSaveSoon,
        splashFallbackQuote: SPLASH_FALLBACK_QUOTE,
        get currentChatId() { return currentChatId; },
        isViewingChat(id) {
            return !!(isEnabled() && appVisible() && currentChatType === 'private' && String(currentChatId) === String(id));
        },
        refreshChat() { aSyncDirty = true; scheduleSync(); },
        applyAFeatureLabelColor,
        refreshChatBg, previewChatBgBlur,
    };
})();