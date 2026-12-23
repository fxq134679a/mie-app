// --- C 模式：purr 微信风聊天页（js/modules/c_mode.js） ---
// 界面样式与交互参考开源项目 purr（https://github.com/2005selene2005-a11y/purr，MIT License）
// 页面外观与 purr 一致：聊天/朋友圈双 tab、☺表情面板、＋/发送切换、红包拆开弹窗、已读回执。
// 数据与收发完全走 B 的链路：chat.history 单一数据源，角色与聊天内容与 A / B 模式实时同步。
// 与 purr 的差异（按需求定制）：AI 回复不拆条（一条回复一个气泡）；回复由触发按钮手动发起。
(function () {
    'use strict';

    // ==================== 模式开关 ====================
    // URL 参数 ?mode=c 可临时强制 C 模式（不动数据库，调试用）
    const urlModeOverride = (() => {
        try {
            const m = new URLSearchParams(location.search).get('mode');
            return (m === 'c') ? m : null;
        } catch (e) { return null; }
    })();
    const isEnabled = () => {
        if (urlModeOverride) return true;
        if (typeof db === 'undefined' || !db) return false;
        // localStorage 镜像最优先：每次切换模式都同步写镜像，而 IDB 保存是异步的，
        // 手机上保存失败/挂起时 db.uiMode 会停留在旧值（表现为"切换没反应"），以镜像为准
        try {
            const m = localStorage.getItem('mie_ui_mode');
            if (m === 'c') { db.uiMode = 'c'; return true; }
            if (m === 'mie' || m === 'a') return false;
            if (m === null && db.uiMode === 'c') return true;
        } catch (e) { /* ignore */ }
        return db.uiMode === 'c';
    };

    function mirrorMode(mode) {
        try { localStorage.setItem('mie_ui_mode', mode); } catch (e) { /* ignore */ }
    }

    // 供设置页 / 空状态按钮调用：直接切到指定模式并刷新
    async function setMode(mode) {
        if (typeof db === 'undefined' || !db) return;
        if (mode !== 'mie' && mode !== 'a' && mode !== 'c') return;
        db.uiMode = mode;
        mirrorMode(mode);
        // 保存最多等 1.5 秒（手机上 IDB 大写入可能挂起）：镜像已同步写好，
        // 就算保存失败/超时也照样刷新，reload 后靠镜像恢复模式，不会白切
        await Promise.race([
            saveData().catch(function (e) { console.error('[CMode] saveData failed:', e); }),
            new Promise(function (r) { setTimeout(r, 1500); })
        ]);
        if (typeof showToast === 'function') {
            showToast(mode === 'mie' ? '已切换到原生模式，即将刷新' : ('已切换到 ' + mode.toUpperCase() + ' 模式，即将刷新'));
        }
        // 地址栏里的 ?mode= 优先级比数据库高，不清掉会刷新回原模式
        try {
            const u = new URL(location.href);
            if (u.searchParams.has('mode')) {
                u.searchParams.delete('mode');
                history.replaceState(null, '', u.href);
            }
        } catch (e) { /* ignore */ }
        setTimeout(() => location.reload(), 600);
    }

    // ==================== 小工具 ====================
    const chatOf = (id, type) => (type === 'private')
        ? (db.characters || []).find(c => c.id === id)
        : (db.groups || []).find(g => g.id === id);

    const displayName = (chat) => (chat && chat.remarkName) ? chat.remarkName : (chat ? chat.name : '');

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    // 文本里的 [微笑] 这类微信短码换成真图；表情资源没加载时退回纯文本
    const wxEm = (s) => {
        const t = String(s == null ? '' : s);
        return (window.WxEmoji && window.WxEmoji.count()) ? window.WxEmoji.render(t) : esc(t);
    };

    // 文本里的 [表情包：名字] 短码也换成真图（支持「文字 + 表情 + 文字」混排）
    function cRichText(s) {
        const t = String(s == null ? '' : s);
        const re = /\[表情包[：:]([^\[\]]+?)\]/g;
        let out = '', last = 0, m;
        while ((m = re.exec(t))) {
            out += wxEm(t.slice(last, m.index));
            const name = m[1].trim();
            const st = (db.myStickers || []).find(x => x.name === name);
            if (st && (st.data || st.url)) {
                out += '<img class="c-stk-em" src="' + esc(st.data || st.url) + '" alt="[表情包：' + esc(name) + ']">';
            } else {
                out += wxEm(m[0]);
            }
            last = re.lastIndex;
        }
        out += wxEm(t.slice(last));
        return out;
    }

    function fmtTime(ts) {
        const d = new Date(ts), n = new Date();
        const hm = d.toTimeString().slice(0, 5);
        if (d.toDateString() === n.toDateString()) return hm;
        const y = new Date(n.getTime() - 864e5);
        if (d.toDateString() === y.toDateString()) return '昨天 ' + hm;
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
    }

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

    // B 模式不渲染的隐形消息（与 a_mode.js 同一份清单：转账/礼物回执、动态、私聊频道标记等）
    const C_INVISIBLE_RE = new RegExp([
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

    const IMG_URL_RE = /^(https?:\/\/[^\s]+\.(?:jpg|jpeg|png|gif|webp|bmp|svg)|data:image\/[a-z]+;base64,)/i;

    // 消息解析（参照 a_mode 的 displayOf）→ { who: 'me'|'ai'|'sys'|'hide', text, imgs?, stk?, pk?, name? }
    function displayOf(msg, chat) {
        chat = chat || chatOf(currentChatId, currentChatType);
        const raw = String(msg.content == null ? '' : msg.content);
        if (msg.role === 'system') {
            const sm = raw.match(/\[system-display:([\s\S]+?)\]/);
            return { who: 'sys', text: sm ? sm[1].trim() : cleanText(raw) };
        }
        // 角色思维链：面板开启时显示为可展开的 Thinking 条（微信模式同样可见）
        if (msg.isThinking || /^\s*<(?:thinking|think)>/i.test(raw)) {
            if (!(chat && chat.thinkingPanelMode === 'on')) return { who: 'hide', text: '' };
            const thoughtText = thinkingTextOf(msg);
            return thoughtText ? { who: 'thought', text: thoughtText } : { who: 'hide', text: '' };
        }
        if (msg.isWithdrawn) {
            const nm = (chat && (chat.remarkName || chat.name)) || '';
            return { who: 'sys', text: msg.role === 'user' ? '你撤回了一条消息' : (nm ? nm + '撤回了一条消息' : '对方撤回了一条消息') };
        }
        let m;
        // 小小魔法：魔法卡（谁对谁施了魔法）→ 渲染成魔法卡，不走普通气泡
        if (msg.isMagicCard && msg.magicCard) return { who: msg.role === 'user' ? 'me' : 'ai', text: '', magic: msg.magicCard };
        // 拍一拍（仅 WECHAT 模式）：我拍了拍TA / TA拍了拍我
        if (msg.pat && msg.pat.by) {
            const pnm = displayName(chat) || 'TA';
            const psfx = String(msg.pat.suffix == null ? '' : msg.pat.suffix);
            return { who: 'pat', text: msg.pat.by === 'me' ? ('我拍了拍' + pnm + psfx) : (pnm + '拍了拍我' + psfx), pat: { by: msg.pat.by } };
        }
        if ((m = raw.match(/\[system-display:([\s\S]+?)\]/))) return { who: 'sys', text: m[1].trim() };
        // 通话记录 → 不在聊天页显示（角色通过历史记录仍知道通话内容/时长；详情看通话记录页）
        if ((m = raw.match(/\[(视频|语音)通话记录[：:](.*?)[；;](.*?)[；;](.*?)\]/)))
            return { who: 'hide', text: '' };
        if ((m = raw.match(/\[(.*?)邀请(.*?)加入了群聊\]/)))
            return { who: 'sys', text: m[1] + '邀请' + m[2] + '加入了群聊' };
        if ((m = raw.match(/\[(.*?)修改群名为[：:](.*?)\]/)))
            return { who: 'sys', text: m[1] + '修改群名为“' + m[2] + '”' };
        if (C_INVISIBLE_RE.test(raw)) return { who: 'hide', text: '' };

        // 转账：私聊 [xxx给你转账：5元；备注：xx]，群聊 [我 向 张三 转账：5元；备注：xx]
        if ((m = raw.match(/\[(.*?)给你转账[：:]([\d.]+)[元圆]?(?:[；;]\s*备注[：:](.*?))?\]/))) {
            return {
                who: msg.role === 'user' ? 'me' : 'ai', text: '',
                tr: { amount: parseFloat(m[2]) || 0, note: (m[3] || '').trim(), state: msg.transferStatus || '' }
            };
        }
        if ((m = raw.match(/\[(.+?)\s*向\s*(.+?)\s*转账[：:]([\d.]+)[元圆]?(?:[；;]\s*备注[：:](.*?))?\]/))) {
            return {
                who: msg.role === 'user' ? 'me' : 'ai', text: '',
                tr: { amount: parseFloat(m[3]) || 0, note: (m[4] || '').trim(), to: m[2].trim(), state: msg.transferStatus || '' }
            };
        }

        // 红包：新版消息对象（type='red-packet'，group_chat.js / chat_ai.js 生成，带 remark/pool）优先
        if (msg.type === 'red-packet') {
            return { who: msg.role === 'user' ? 'me' : 'ai', pk: { note: msg.remark || '恭喜发财', opened: !!msg.isRevealed }, text: '' };
        }
        // 旧版纯文本红包格式（兼容「个数」可缺省）
        if ((m = raw.match(/\[(.*?)发出了一个拼手气红包[：:](.*?)元(?:[；;]\s*个数[：:](\d+)\s*个)?[；;]留言[：:](.*?)\]/)))
            return { who: msg.role === 'user' ? 'me' : 'ai', pk: { note: m[4] || '恭喜发财' }, text: '' };

        // 照片/视频（URL 列表）
        if ((m = raw.match(/\[(?:.+?)发来的照片\/视频[：:]([\s\S]+?)\]/))) {
            const urls = String(m[1]).split(/[\s,，]+/).map(s => s.trim()).filter(s => IMG_URL_RE.test(s));
            if (urls.length) return { who: msg.role === 'user' ? 'me' : 'ai', imgs: urls };
        }

        // 歌曲（海绵音乐翻唱成品）：[xxx唱的歌：歌名；id=song_xxx] → 音乐卡片
        if ((m = raw.match(/\[(.+?)唱的歌[：:]([^；;\]]+?)[；;]\s*id=([\w-]+)\s*\]/))) {
            return { who: msg.role === 'user' ? 'me' : 'ai', text: '', song: { id: m[3], title: m[2].trim() } };
        }

        // 语音：有真实录音就放录音，没有（角色写的）就把文字念出来
        if (msg.voiceAudio && msg.voiceAudio.data) {
            const vm = raw.match(/\[(?:.+?)的语音[：:]([\s\S]+?)\]/);
            return {
                who: msg.role === 'user' ? 'me' : 'ai', text: '',
                voice: {
                    data: msg.voiceAudio.data,
                    duration: msg.voiceAudio.duration || 1,
                    transcript: vm ? vm[1].trim() : ''
                }
            };
        }
        if ((m = raw.match(/\[(?:.+?)的语音[：:]([\s\S]+?)\]/))) {
            const t = m[1].trim();
            return {
                who: msg.role === 'user' ? 'me' : 'ai', text: '',
                voice: { duration: calculateVoiceDuration(window.MinimaxVoice ? window.MinimaxVoice.stripMarkers(t) : t), transcript: t }
            };
        }
        // 表情包：整条只有表情包时才算单独表情；文字里混排的 [表情包：名字] 留给 cRichText 渲染
        if ((m = raw.match(/^\s*\[(?:.+?)发送的表情包[：:]([\s\S]+?)\]\s*$/i)) ||
            (m = raw.match(/^\s*\[(?:.*?的)?表情包[：:]([\s\S]+?)\]\s*$/i))) {
            const val = m[1].trim();
            const who = msg.role === 'user' ? 'me' : 'ai';
            if (IMG_URL_RE.test(val)) return { who, stk: val };
            if (msg.stickerData) return { who, stk: msg.stickerData };
            const st = (db.myStickers || []).find(s => s.name === val);
            if (st && (st.data || st.url)) return { who, stk: st.data || st.url };
            return { who, text: '[表情包：' + val + ']' };
        }

        // B 的图片消息：content 直接是 base64，真正的说明在 parts 里
        if (Array.isArray(msg.parts) && msg.parts.some(p => p.type === 'image')) {
            const urls = msg.parts.filter(p => p.type === 'image' && p.data).map(p => p.data);
            if (urls.length) return { who: msg.role === 'user' ? 'me' : 'ai', imgs: urls };
        }

        let text = cleanText(raw);
        // [xxx的消息：yyy]（与 B 的 textRegex 一致）→ 只留正文
        // 整条就是这一个包裹时贪婪到最后一个 ]，否则正文里的 [微笑] 会把消息截断
        let wrapName = '';
        const wm = text.match(/^\s*\[(.+?)的消息[：:]([\s\S]+)\]\s*$/) ||
            text.match(/\[(.+?)的消息[：:]([\s\S]+?)\]/);
        if (wm) { wrapName = wm[1].trim(); text = wm[2].trim(); }
        text = text.replace(/\[发送时间[:：].*?\]/g, '').trim();
        // 触感空间：<touch strokes="n" span="s">…</touch>（译文排正文前，sendMessage 已包 [xx的消息：] 外壳）→ 触摸徽章 + 剩余文字
        const tm = text.match(/<touch\s+strokes="(\d+)"\s+span="([\d.]+)s">([\s\S]*?)<\/touch>\s*([\s\S]*)$/);
        if (tm) {
            return {
                who: msg.role === 'user' ? 'me' : 'ai',
                text: tm[4].trim(),
                touch: { strokes: +tm[1], span: tm[2], detail: tm[3].replace(/^[（(].*?[)）]\s*/, '').trim() }
            };
        }
        if (!text && msg.parts) text = msg.parts.filter(p => p.type === 'text').map(p => p.text).join('');
        if (msg.role === 'user') return { who: 'me', text };
        // 开屏语指令不显示在聊天流里
        text = text.replace(/\[.*?更新开屏语[:：][\s\S]*?\]/g, '').trim();
        let name = '';
        if (chat && chat.members && msg.senderId) {
            const mem = chat.members.find(x => x.id === msg.senderId);
            if (mem) name = mem.groupNickname || mem.name || '';
        }
        if (!name && wrapName && chat && chat.members) name = wrapName;
        // 炼金术：纯文本正则（显示前）
        if (window.Alchemy && typeof window.Alchemy.applyText === 'function') {
            try { text = window.Alchemy.applyText(text, 'display', 'ai', chat); } catch (e) { /* 忽略 */ }
        }
        return { who: 'ai', text, name };
    }

    // ==================== 已读回执（C 界面内存态，不写进共享数据） ====================
    const readIds = new Set();
    const expandedStacks = new Set();   // 多图折叠：记住哪些消息处于「展开」状态，列表重建后恢复
    function markAllRead(chat) {
        (chat && chat.history || []).forEach(msg => { if (msg.role === 'user') readIds.add(msg.id); });
    }

    // ==================== 外壳状态 ====================
    const C_TAB_TITLE = { chats: '微信', contacts: '通讯录', discover: '发现', me: '我' };
    let cPage = 'chat';           // 'chat' 聊天页 / 'home' 微信式主页
    let cTab = 'chats';           // chats | contacts | discover | me
    let homeQuery = '';           // 主页搜索框内容
    let homeTabBuilt = '';        // 已建好外壳的 tab
    let homeHtml = '';            // 上一次的内容快照（变了才重绘）
    let homeTop = '';             // 上一次顶栏按钮的形态
    let borrowTimer = null;       // 正在借用 B 模式的某个页面（C 外壳暂时藏起来）
    let borrowBack = 'me';        // 借完回到哪一栏：「我」页的入口回我，「发现」页的 APP 回发现
    let borrowClosed = null;      // 借来的页面是不是已经关掉
    let borrowObs = null;         // 盯 B 那边页面开关，关掉立刻收回，不用等轮询
    let borrowArmed = false;      // 借来的页面确认真的开着了（没确认前不收，免得误判成已关）
    let borrowElId = null;        // 借来的那个东西的元素 id（弹窗类不在 .screen 里）
    let borrowRestore = null;     // 借完不回主页、要回到原来那个界面的场景（聊天页进设置）
    let pageCfg = null;           // 子页面配置
    let pageImg = '';             // 子页面里选的图
    let moSeenTs = (() => {
        try { return Number(localStorage.getItem('mie_c_mo_seen') || 0) || 0; } catch (e) { return 0; }
    })();

    // ==================== WeChat(C)模式自己的日间 / 夜间开关 ====================
    // 只读写 db.cModeTheme，和主屏的 homeScreenMode、body.dark-mode 完全分开，互不影响。
    // 日间＝现在这套白色样式；夜间暂时不加任何样式，只挂 data-c-theme="night"，留着后面写夜间 CSS。
    const cTheme = () => (typeof db !== 'undefined' && db && db.cModeTheme === 'night') ? 'night' : 'day';
    function applyCTheme() {
        const app = document.getElementById('c-app');
        if (app) app.dataset.cTheme = cTheme();
    }
    function setCTheme(v) {
        if (typeof db === 'undefined' || !db) return;
        db.cModeTheme = v === 'night' ? 'night' : 'day';
        applyCTheme();
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        try { if (typeof window.persistGlobalKeysNow === 'function') window.persistGlobalKeysNow(['cModeTheme']); } catch (e) { /* ignore */ }
        document.querySelectorAll('#c-themeseg [data-act="c-theme"]').forEach(b => {
            b.classList.toggle('on', b.dataset.v === db.cModeTheme);
        });
    }

    // ==================== 图标（微信线稿风） ====================
    const IC = {
        // 微信底栏三件套：语音（喇叭+声波）/ 键盘 / 笑脸，都装在圆圈里
        wave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.33"/><path d="M7.9 12 9.84 10.66v2.7Z" fill="currentColor" stroke-width=".3"/><path d="M11.13 9.14a4.62 4.62 0 0 1 0 5.72"/><path d="M13.13 7.1a7.82 7.82 0 0 1 0 9.8"/></svg>',
        keyboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/><g fill="currentColor" stroke="none"><circle cx="8.4" cy="9.6" r=".9"/><circle cx="11" cy="9.6" r=".9"/><circle cx="13.6" cy="9.6" r=".9"/><circle cx="16.2" cy="9.6" r=".9"/><circle cx="8.4" cy="12.2" r=".9"/><circle cx="11" cy="12.2" r=".9"/><circle cx="13.6" cy="12.2" r=".9"/><circle cx="16.2" cy="12.2" r=".9"/><rect x="8" y="14.2" width="8" height="1.8" rx=".9"/></g></svg>',
        smile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.33"/><g fill="currentColor" stroke="none"><circle cx="8.47" cy="8.97" r="1.51"/><circle cx="15.53" cy="8.97" r="1.51"/></g><path d="M6.71 13.13h10.58a5.29 4.67 0 0 1-10.58 0Z"/></svg>',
        // 表情面板分类行的爱心（微信线稿：宽 21 / 高 18.3 / 线宽 1.8）；和下面那个实心红心不是一回事
        heartLn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8.55A4.8 4.8 0 1 0 3.78 11.92L12 20.25L20.22 11.92A4.8 4.8 0 1 0 12 8.55Z"/></svg>',
        keyboardPlain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.6" y="6.2" width="18.8" height="11.6" rx="2.4"/><g fill="currentColor" stroke="none"><circle cx="6.4" cy="9.6" r=".85"/><circle cx="9.4" cy="9.6" r=".85"/><circle cx="12.4" cy="9.6" r=".85"/><circle cx="15.4" cy="9.6" r=".85"/><circle cx="18" cy="9.6" r=".85"/><circle cx="6.4" cy="12.4" r=".85"/><circle cx="9.4" cy="12.4" r=".85"/><circle cx="12.4" cy="12.4" r=".85"/><circle cx="15.4" cy="12.4" r=".85"/><circle cx="18" cy="12.4" r=".85"/><rect x="8" y="14.6" width="8" height="1.7" rx=".85"/></g></svg>',
        del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8.4 5.6h12.2v12.8H8.4L2.8 12Z"/><path d="m11.6 9.4 5 5.2M16.6 9.4l-5 5.2"/></svg>',
        // 语音气泡里的声波（不带圆圈）
        wavePlain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9.4 7.6 5.6 12l3.8 4.4z" fill="currentColor" stroke="none"/><path d="M13 8.6a4.6 4.6 0 0 1 0 6.8"/><path d="M16.2 6a8.6 8.6 0 0 1 0 12"/></svg>',
        back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="15.5 5 8 12 15.5 19"/></svg>',
        chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9.5 5 16.5 12 9.5 19"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
        dots3: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
        dots3h: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5.6" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.4" cy="12" r="1.9"/></svg>',
        star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
        plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"></circle><path d="M12 7.5v9M7.5 12h9"></path></svg>',
        // 加号菜单两项（微信实心白图标：聊天气泡 / 人形+号）
        menuGroup: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 4.4c-4.53 0-8.2 3.02-8.2 6.75 0 2.06 1.13 3.9 2.9 5.14l-.72 3.06c-.09.36.3.64.6.44l3.4-1.72c.63.14 1.3.21 2.02.21 4.53 0 8.2-3.02 8.2-6.75S16.53 4.4 12 4.4Z"/></svg>',
        menuFriend: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="10" cy="7.9" r="3.5"/><path d="M3.4 18.9c.55-3.3 3.3-5.4 6.6-5.4 1.8 0 3.4.6 4.6 1.6v3.8H4.3c-.5 0-.95-.36-.9-.9Z"/><path d="M18.2 11.6c.28 0 .5.22.5.5v1.5h1.5c.28 0 .5.22.5.5v.8c0 .28-.22.5-.5.5h-1.5v1.5c0 .28-.22.5-.5.5h-.8c-.28 0-.5-.22-.5-.5v-1.5h-1.5c-.28 0-.5-.22-.5-.5v-.8c0-.28.22-.5.5-.5h1.5v-1.5c0-.28.22-.5.5-.5h.8Z"/></svg>',
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="6.2"/><path d="m15.6 15.6 4 4"/></svg>',
        heart: '<svg viewBox="0 0 24 24" fill="#fa5151" stroke="none"><path d="M12 20s-7.4-4.6-7.4-9.3A4.2 4.2 0 0 1 12 8.1a4.2 4.2 0 0 1 7.4 2.6C19.4 15.4 12 20 12 20Z"/></svg>',
        cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3.6 8.2h3.1l1.5-2h7.6l1.5 2h3.1v10.4H3.6Z"/><circle cx="12" cy="13.2" r="3.4"/></svg>',
        tabChats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.4 4.6c-3.8.3-6.8 2.9-6.8 6 0 1.9 1.1 3.6 2.8 4.7l-.7 2.2 2.4-1.3c.7.2 1.5.3 2.3.3"/><path d="M21.4 11.4c0-3-2.9-5.4-6.5-5.4s-6.5 2.4-6.5 5.4 2.9 5.4 6.5 5.4c.8 0 1.5-.1 2.2-.3l2.2 1.2-.6-1.9c1.7-1 2.7-2.5 2.7-4.4Z"/><circle cx="12.5" cy="10.9" r=".95" fill="currentColor" stroke="none"/><circle cx="16.3" cy="10.9" r=".95" fill="currentColor" stroke="none"/></svg>',
        tabContacts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="9.4" cy="8.6" r="3.3"/><path d="M3.8 19.4c.5-3 2.8-4.8 5.6-4.8s5.1 1.8 5.6 4.8"/><circle cx="17.2" cy="9.8" r="2.3"/><path d="M16.8 14.5c2 .4 3.3 1.9 3.6 3.9"/></svg>',
        tabDiscover: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><circle cx="12" cy="12" r="8.6"/><path d="M15.6 8.4 13.7 13.7 8.4 15.6l1.9-5.3Z"/></svg>',
        tabMe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="8.2" r="3.6"/><path d="M5.4 19.6c.7-3.4 3.4-5.4 6.6-5.4s5.9 2 6.6 5.4"/></svg>',
        // 「我」页列表的彩色线稿图标（微信风格：单一主色描边，24 网格）
        qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3.6" y="3.6" width="7" height="7" rx="1.3"/><rect x="13.4" y="3.6" width="7" height="7" rx="1.3"/><rect x="3.6" y="13.4" width="7" height="7" rx="1.3"/><path d="M13.4 13.4h3v3h-3zM18.4 13.4v3M13.4 18.4h3M18.4 18.4h2v2h-2z"/></svg>',
        iWallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.8" y="6.6" width="18.4" height="12.8" rx="2.6"/><path d="M2.8 10.4h18.4"/><path d="M16.4 14.6h2.2"/></svg>',
        iFav: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 4.2 14.3 9 19.4 9.6 15.7 13.1 16.6 18.2 12 15.6 7.4 18.2 8.3 13.1 4.6 9.6 9.7 9Z"/></svg>',
        iStk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8.6"/><g fill="currentColor" stroke="none"><circle cx="9.3" cy="10" r="1.05"/><circle cx="14.7" cy="10" r="1.05"/></g><path d="M8.2 14.1a4.4 3.5 0 0 0 7.6 0"/></svg>',
        iBar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2.8" y="5.4" width="18.4" height="13.2" rx="2.4"/><path d="M6.2 9.6h11.6M6.2 12.8h8"/></svg>',
        iCot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.2V12l3.5 2"/></svg>',
        iCal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="3.4" y="5.4" width="17.2" height="15" rx="2.4"/><path d="M8 3.4v3.6M16 3.4v3.6M3.4 10h17.2"/></svg>',
        iPal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.4a8.6 8.6 0 1 0 0 17.2c1.06 0 1.9-.84 1.9-1.9 0-.48-.18-.92-.48-1.26-.3-.34-.44-.79-.44-1.24 0-1.06.84-1.9 1.9-1.9h1.14c2.72 0 4.94-2.22 4.94-4.94A7.98 7.98 0 0 0 12 3.4Z"/><g fill="currentColor" stroke="none"><circle cx="8.2" cy="10" r="1"/><circle cx="12" cy="7.6" r="1"/><circle cx="15.8" cy="10" r="1"/></g></svg>',
        iCall: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 12a8.4 8.4 0 1 0 8.4-8.4"/><path d="M12 7.2V12l3.2 1.9"/><path d="M3.6 4.4v3.8h3.8"/></svg>',
        iBub: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 11.8a8.4 8.4 0 0 1-8.4 8.4 8.5 8.5 0 0 1-3.6-.8L4.2 21l1.7-4.2a8.4 8.4 0 0 1-1.3-4.5 8.4 8.4 0 1 1 15.8-.5Z"/></svg>',
        iSwap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 9.2h11.2M12.2 5.8l3.4 3.4-3.4 3.4"/><path d="M19.6 14.8H8.4M11.8 11.4 8.4 14.8l3.4 3.4"/></svg>',
        iSet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
        friendAdd: '<i class="c-friendadd-mask"></i>',
        // 朋友圈那颗是八色风车，颜色是从用户截图里逐瓣取的，所以不走 currentColor
        iMo: '<svg viewBox="0 0 24 24" stroke="none"><path fill="#E1514F" d="M12 12L5.31 4.57A10 10 0 0 1 11.65 2.01Z"/><path fill="#6C5AD8" d="M12 12L12.52 2.01A10 10 0 0 1 18.82 4.69Z"/><path fill="#3D7CC9" d="M12 12L19.43 5.31A10 10 0 0 1 21.99 11.65Z"/><path fill="#1AA0DC" d="M12 12L21.99 12.52A10 10 0 0 1 19.31 18.82Z"/><path fill="#1CB580" d="M12 12L18.69 19.43A10 10 0 0 1 12.35 21.99Z"/><path fill="#8FCC0B" d="M12 12L11.48 21.99A10 10 0 0 1 5.18 19.31Z"/><path fill="#F0C318" d="M12 12L4.57 18.69A10 10 0 0 1 2.01 12.35Z"/><path fill="#E9A83F" d="M12 12L2.01 11.48A10 10 0 0 1 4.69 5.18Z"/></svg>'
    };

    // ==================== 应用外壳：聊天页（全屏）+ 微信式主页（四底栏）+ 子页面 ====================
    function buildCApp() {
        if (document.getElementById('c-app')) return;
        const app = document.createElement('div');
        app.id = 'c-app';
        app.innerHTML = `
            <section class="c-view on" id="c-cv">
                <header class="c-header">
                    <button class="c-hbtn" id="c-back" title="返回">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="15.5 5 8 12 15.5 19"/></svg>
                    </button>
                    <div class="c-title"><span id="c-name">…</span><small id="c-state"></small></div>
                    <button class="c-hbtn c-right" id="c-more" title="更多">
                        <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>
                    </button>
                </header>
                <div class="c-block-tip" id="c-block-tip" style="display:none"></div>
                <div class="mg-pill" id="mg-pill-c" style="display:none"></div>
                <div id="c-list"></div>
                <div id="c-typing">对方正在输入…</div>
                <footer class="c-foot">
                    <button class="c-btn" id="c-voice" title="语音">${IC.wave}</button>
                    <div class="c-inpwrap">
                        <div id="c-inp" contenteditable="true" role="textbox" aria-label="输入消息" autocapitalize="off" autocomplete="off" spellcheck="false"></div>
                        <div class="c-hold" id="c-hold">按住 说话</div>
                        <button class="c-mic" id="c-mic" title="语音输入">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="10.1" y="6.9" width="3.8" height="7.6" rx="1.9"/><path d="M7.5 12.7a4.5 4.5 0 0 0 9 0"/><path d="M12 17.2v2.6"/></svg>
                        </button>
                    </div>
                    <button class="c-btn" id="c-stk" title="表情包">${IC.smile}</button>
                    <button class="c-btn" id="c-imgbtn" title="更多">${IC.plus}</button>
                    <button class="c-send" id="c-send">发送</button>
                </footer>
                <div class="c-sheet" id="c-panel">
                    <div class="c-sheet-in">
                        <div class="c-em-cats" id="c-em-cats"></div>
                        <div class="c-em-body" id="c-em-body"></div>
                        <div class="c-em-tools">
                            <button class="c-em-del" id="c-em-del" title="删除">${IC.del}</button>
                            <button class="c-em-send" id="c-em-send">发送</button>
                        </div>
                    </div>
                </div>
                <div class="c-sheet" id="c-fns">
                    <div class="c-sheet-in">
                        <div class="c-fn-scroll" id="c-fn-scroll"></div>
                        <div class="c-fn-dots" id="c-fn-dots"></div>
                    </div>
                </div>
                <div id="c-rec">
                    <div class="c-rec-bub"><div class="c-rec-wave" id="c-rec-wave"></div></div>
                    <div class="c-rec-arc">
                        <div class="c-rec-zone" id="c-rec-cancel">取消</div>
                        <div class="c-rec-zone" id="c-rec-txt">滑到这里 转文字</div>
                    </div>
                    <div class="c-rec-tip" id="c-rec-tip">松开 发送</div>
                </div>
            </section>
            <section class="c-view" id="c-hv">
                <header class="c-header">
                    <span class="c-hbtn c-deco" id="c-star">${IC.star}</span>
                    <div class="c-title"><span id="c-home-title">微信</span></div>
                    <button class="c-hbtn c-right" id="c-addbtn" title="添加">${IC.plus}</button>
                </header>
                <div id="c-home-body"></div>
                <nav class="c-tabbar">
                    <button class="c-tab on" data-tab="chats"><span class="c-tab-bg"></span><span class="c-tab-label">微信</span><i class="c-bd" id="c-dot-chats"></i></button>
                    <button class="c-tab" data-tab="contacts"><span class="c-tab-bg"></span><span class="c-tab-label">通讯录</span></button>
                    <button class="c-tab" data-tab="discover"><span class="c-tab-bg"></span><span class="c-tab-label">发现</span><i class="c-bd" id="c-dot-mo"></i></button>
                    <button class="c-tab" data-tab="me"><span class="c-tab-bg"></span><span class="c-tab-label">我</span></button>
                </nav>
            </section>
            <section class="c-page" id="c-page">
                <header class="c-header">
                    <button class="c-hbtn" id="c-page-l" title="取消">${IC.close}</button>
                    <div class="c-title"><span id="c-page-title"></span></div>
                    <button class="c-hbtn c-right c-pgact" id="c-page-r">发送</button>
                </header>
                <div id="c-page-body"></div>
            </section>
            <div class="c-zoom" id="c-zoom"><img alt=""></div>
            <div class="c-modal" id="c-m-pk">
                <div class="c-pkopen">
                    <div id="c-pkfrom"></div><small id="c-pknote"></small>
                    <div class="amt" id="c-pkamt"></div><small id="c-pkbal"></small>
                </div>
            </div>
        `;
        document.body.appendChild(app);
        applyCTheme();

        // --- 聊天页顶栏 ---
        document.getElementById('c-back').addEventListener('click', openCHome);
        // 右上角三个点＝进这个角色的设置页（原来那项「让 TA 回复」改成点自己的头像触发）
        document.getElementById('c-more').addEventListener('click', () => cOpenChatSettings());

        // --- 主页：底栏 + 顶栏加号 + 列表点击（事件委托，重绘后仍有效） ---
        document.querySelectorAll('#c-hv .c-tab').forEach(btn => btn.addEventListener('click', () => setCTab(btn.dataset.tab)));
        document.getElementById('c-addbtn').addEventListener('click', (e) => {
            if (cTab === 'contacts') { openCAddFriend(); return; }
            openCMenu(e.currentTarget, [
                { t: '发起群聊', ic: IC.menuGroup, f: openCGroupCreate },
                { t: '添加朋友', ic: IC.menuFriend, f: openCAddFriend }
            ]);
        });
        const homeBody = app.querySelector('#c-home-body');
        homeBody.addEventListener('click', onHomeClick);

        // --- 通讯录右侧字母索引：点按 / 按住拖动，列表跟到对应分组 ---
        let cIdxDrag = false;
        const cIdxMark = (it) => {
            homeBody.querySelectorAll('.c-cidx-i.on').forEach(x => { if (x !== it) x.classList.remove('on'); });
            if (it) it.classList.add('on');
        };
        const cIdxGo = (it) => {
            if (!it) return;
            cIdxMark(it);
            jumpCIdx(it.dataset.k);
        };
        homeBody.addEventListener('pointerdown', (e) => {
            const it = e.target.closest && e.target.closest('.c-cidx-i');
            if (!it) return;
            cIdxDrag = true;
            try { homeBody.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            e.preventDefault();
            cIdxGo(it);
        });
        homeBody.addEventListener('pointermove', (e) => {
            if (!cIdxDrag) return;
            e.preventDefault();
            const el = document.elementFromPoint(e.clientX, e.clientY);
            const it = el && el.closest ? el.closest('.c-cidx-i') : null;
            if (it) cIdxGo(it);
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => homeBody.addEventListener(ev, () => {
            if (!cIdxDrag) return;
            cIdxDrag = false;
            cIdxMark(null);
        }));
        // 长按某一条聊天＝弹置顶/删除；手机端长按别选中文字、别弹系统菜单
        homeBody.addEventListener('pointerdown', lpDown);
        homeBody.addEventListener('pointermove', lpMove);
        homeBody.addEventListener('pointerup', lpOff);
        homeBody.addEventListener('pointercancel', lpOff);
        homeBody.addEventListener('contextmenu', (e) => e.preventDefault());
        homeBody.addEventListener('input', (e) => {
            if (e.target && e.target.id === 'c-q') {
                homeQuery = e.target.value;
                const sb = e.target.closest('.c-search');
                if (sb) sb.classList.toggle('has-val', !!homeQuery);
                renderCHome(true);
            }
        });
        // 朋友圈整页放在子页面里，行内的赞/评论/看大图也走同一套委托
        document.getElementById('c-page-body').addEventListener('click', onHomeClick);

        // --- 子页面（转账 / 红包 / 发朋友圈 / 评论） ---
        document.getElementById('c-page-l').addEventListener('click', () => {
            if (pageCfg && typeof pageCfg.onBack === 'function') {
                try { pageCfg.onBack(); return; } catch (e) { console.error('[CMode] page back failed:', e); }
            }
            closeCPage();
        });
        document.getElementById('c-page-r').addEventListener('click', () => {
            if (pageCfg && typeof pageCfg.onOk === 'function') {
                try { pageCfg.onOk(document.getElementById('c-page-body')); } catch (e) { console.error('[CMode] page ok failed:', e); }
            }
        });

        // --- 图片放大 ---
        const zoom = app.querySelector('#c-zoom');
        zoom.addEventListener('click', () => zoom.classList.remove('on'));

        // --- 输入栏（微信：语音 / 输入框+麦克风 / ☺ / ＋，有字时 ＋ 换成发送） ---
        const box = app.querySelector('#c-inp');
        const send = app.querySelector('#c-send');
        send.addEventListener('click', () => cSend());
        // Enter 发送（桌面端；移动端用发送键），Shift+Enter 换行；输入法组合中不触发
        box.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) {
                e.preventDefault(); cSend();
            }
        });
        box.addEventListener('input', () => {
            syncSendBtn();
            box.style.height = '40px';
            box.style.height = Math.min(120, box.scrollHeight) + 'px';
        });
        // 记住输入框里的光标位置（点表情面板后光标丢了也能插回原处）
        document.addEventListener('selectionchange', () => {
            const b = document.getElementById('c-inp');
            const sel = window.getSelection();
            if (!b || !sel || !sel.rangeCount) return;
            const r = sel.getRangeAt(0);
            if (b.contains(r.commonAncestorContainer)) cInpRange = r.cloneRange();
        });
        // 点输入框＝收回底部面板（微信：键盘顶掉面板）
        box.addEventListener('pointerdown', closeSheets);
        // iOS 键盘弹出后把消息列表滚到底：壳容器已随 --app-vh 收缩，这里在键盘动画
        // 结束后补两次兜底，保证正在输入/刚发的内容不被键盘挡住看不见
        box.addEventListener('focusin', () => {
            const bump = () => { const l = document.getElementById('c-list'); if (l) l.scrollTop = l.scrollHeight; };
            setTimeout(bump, 400);
            setTimeout(bump, 800);
        });
        app.querySelector('#c-stk').addEventListener('click', () => toggleSheet('em'));
        app.querySelector('#c-imgbtn').addEventListener('click', () => toggleSheet('more'));
        app.querySelector('#c-em-del').addEventListener('click', emBackspace);
        app.querySelector('#c-em-send').addEventListener('click', () => cSend());
        app.querySelector('#c-voice').addEventListener('click', () => setVoiceMode(!cVoiceMode));
        app.querySelector('#c-mic').addEventListener('click', toggleDictation);
        const holdBtn = app.querySelector('#c-hold');
        holdBtn.addEventListener('pointerdown', holdDown);
        holdBtn.addEventListener('contextmenu', (e) => e.preventDefault());
        // 点自己这侧的头像＝催 TA 回一句（原来放在右上角菜单里的「让 TA 回复」）
        app.querySelector('#c-list').addEventListener('click', (e) => {
            if (e.target.closest('.c-av.me')) cTrigger();
        });
        // 拍一拍（仅 WECHAT 模式）：双击角色头像 → 我拍了拍 TA
        let cPatLast = { mid: '', t: 0 };
        app.querySelector('#c-list').addEventListener('click', (e) => {
            const av = e.target.closest('.c-av');
            if (!av || av.classList.contains('me')) return;
            const row = av.closest('.c-row');
            if (!row) return;
            const now = Date.now();
            if (cPatLast.mid === row.dataset.mid && now - cPatLast.t <= 420) {
                cPatLast = { mid: '', t: 0 };
                doCPat();
            } else {
                cPatLast = { mid: row.dataset.mid, t: now };
            }
        });
        app.querySelector('#c-list').addEventListener('click', (e) => {
            const vb = e.target.closest('.c-bub.voice');
            if (vb) { cPlayVoice(vb); return; }
            const sg = e.target.closest('.c-song');
            if (sg && window.Haimian) window.Haimian.togglePlay(sg);
        });

        // --- 红包点击（事件委托，整列表重建后仍有效） ---
        app.querySelector('#c-list').addEventListener('click', (e) => {
            const pk = e.target.closest('.c-pk');
            if (!pk) return;
            const msg = findMsgById(pk.dataset.mid);
            if (msg) openPk(msg);
        });

        // --- 长按气泡：iMessage 胶囊贴表情 + 功能菜单（复用 B 模式同一套 handleMessageLongPress） ---
        // C 模式消息是独立 DOM（c-row/c-bub），B 模式绑在 message-area 上的长按事件根本收不到，
        // 所以这里在 c-list 上再接一套，锚点用 c-bub（有真实尺寸，菜单/胶囊定位都靠它）。
        const cList = app.querySelector('#c-list');
        let cLongPressTimer = null, cLongPressFired = false;
        const cFireLongPress = (row, x, y) => {
            if (typeof handleMessageLongPress !== 'function' || !row || !row.dataset.mid) return;
            const bubble = row.querySelector('.c-bub') || row;
            bubble.dataset.id = row.dataset.mid; // handleMessageLongPress 读 dataset.id
            cLongPressFired = true;
            setTimeout(() => { cLongPressFired = false; }, 600); // 吞掉长按松手的那一下 click
            try { handleMessageLongPress(bubble, x, y); }
            catch (e) { console.error('[CMode] long press failed:', e); }
        };
        cList.addEventListener('touchstart', (e) => {
            if (e.target.closest('.c-av')) return; // 头像点按＝催回复，不做长按
            const row = e.target.closest('.c-row');
            if (!row) return;
            const touch = e.touches[0];
            if (!touch) return;
            clearTimeout(cLongPressTimer);
            cLongPressTimer = setTimeout(() => cFireLongPress(row, touch.clientX, touch.clientY), 400);
        }, { passive: true });
        ['touchend', 'touchmove', 'touchcancel'].forEach(ev => cList.addEventListener(ev, () => {
            clearTimeout(cLongPressTimer);
        }, { passive: true }));
        cList.addEventListener('contextmenu', (e) => {
            const row = e.target.closest('.c-row');
            if (!row) return;
            e.preventDefault();
            clearTimeout(cLongPressTimer);
            cFireLongPress(row, e.clientX, e.clientY);
        });
        // 桌面端：鼠标左键按住 500ms 触发长按菜单（右键 contextmenu 上面已接）
        let cMouseLPStart = null;
        cList.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            if (e.target.closest('.c-av')) return;
            const row = e.target.closest('.c-row');
            if (!row) return;
            cMouseLPStart = { x: e.clientX, y: e.clientY };
            clearTimeout(cLongPressTimer);
            cLongPressTimer = setTimeout(() => cFireLongPress(row, e.clientX, e.clientY), 500);
        });
        cList.addEventListener('mousemove', (e) => {
            if (cMouseLPStart && (Math.abs(e.clientX - cMouseLPStart.x) > 10 || Math.abs(e.clientY - cMouseLPStart.y) > 10)) {
                clearTimeout(cLongPressTimer);
            }
        });
        ['mouseup', 'mouseleave'].forEach(ev => cList.addEventListener(ev, () => clearTimeout(cLongPressTimer)));
        // 长按松手后的 click 会顺手触发头像/红包/语音或把刚弹的菜单关掉，拦掉这一下
        cList.addEventListener('click', (e) => {
            if (!cLongPressFired) return;
            cLongPressFired = false;
            e.stopPropagation();
            e.preventDefault();
        }, true);

        // --- 拆红包弹窗：点背景关闭（purr：onclick="hide('m-pk')"） ---
        app.querySelector('#c-m-pk').addEventListener('click', () => {
            app.querySelector('#c-m-pk').classList.remove('on');
        });
    }

    // ==================== 浮出小菜单（贴在按钮下面，不加遮罩） ====================
    let menuEl = null;
    function closeCMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
    function openCMenu(anchor, items) {
        closeCMenu();
        const app = document.getElementById('c-app');
        if (!app) return;
        menuEl = document.createElement('div');
        menuEl.className = 'c-menu';
        menuEl.innerHTML = items.map((it, i) =>
            '<button' + (it.d ? ' class="danger"' : '') + ' data-i="' + i + '">' + (it.ic ? '<span class="c-menu-ic">' + it.ic + '</span>' : '') + '<span class="c-menu-t">' + esc(it.t) + '</span></button>'
        ).join('');
        app.appendChild(menuEl);
        const ar = anchor.getBoundingClientRect();
        const mh = menuEl.offsetHeight, mw = menuEl.offsetWidth;
        let top = ar.bottom + 6;
        if (top + mh > window.innerHeight - 8) top = Math.max(8, ar.top - mh - 6);
        menuEl.style.top = top + 'px';
        menuEl.style.left = Math.max(8, Math.min(ar.right - mw, window.innerWidth - mw - 8)) + 'px';
        menuEl.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
            const it = items[+b.dataset.i];
            closeCMenu();
            try { it.f(); } catch (e) { console.error('[CMode] menu action failed:', e); }
        }));
        // 点别处收起
        setTimeout(() => {
            const away = (ev) => {
                if (!menuEl) { document.removeEventListener('pointerdown', away, true); return; }
                if (menuEl.contains(ev.target) || anchor.contains(ev.target)) return;
                closeCMenu();
                document.removeEventListener('pointerdown', away, true);
            };
            document.addEventListener('pointerdown', away, true);
        }, 0);
    }

    // ==================== 加号菜单：发起群聊 / 添加朋友（复用 Phone 模式的两个弹窗） ====================
    // 这两个弹窗在 .phone-screen（fixed 层叠上下文）里，z-index 再高也压不过 #c-app。
    // 打开时先搬到 body 直属（同一层叠上下文），关掉后搬回原位并刷新 C 主页列表。
    function watchPhoneModalClose(modal) {
        const tick = setInterval(() => {
            if (!document.body.contains(modal) || !modal.classList.contains('visible')) {
                clearInterval(tick);
                if (modal._cHome && modal.parentElement === document.body) modal._cHome.appendChild(modal);
                try { renderCHome(true); } catch (e) { /* ignore */ }
            }
        }, 400);
        // 兜底：10 秒后无论如何停掉轮询
        setTimeout(() => clearInterval(tick), 10000);
    }
    function openCGroupCreate() {
        const modal = document.getElementById('create-group-modal');
        if (!modal) { cToast('创建群聊弹窗不可用'); return; }
        if (typeof renderMemberSelectionList === 'function') {
            try { renderMemberSelectionList(); } catch (e) { console.error('[CMode] member list failed:', e); }
        }
        if (modal.parentElement !== document.body) { modal._cHome = modal.parentElement; document.body.appendChild(modal); }
        modal.classList.add('visible');
        watchPhoneModalClose(modal);
    }
    function openCAddFriend() {
        const modal = document.getElementById('add-char-modal');
        if (!modal) { cToast('添加朋友弹窗不可用'); return; }
        // 打开时补绑分段切换（iOS WKWebView 启动期绑定可能失效，与 Phone 模式一致）
        if (typeof ensureAddCharTabsBound === 'function') { try { ensureAddCharTabsBound(); } catch (e) { /* 忽略 */ } }
        const form = document.getElementById('add-char-form');
        if (form) form.reset();
        if (modal.parentElement !== document.body) { modal._cHome = modal.parentElement; document.body.appendChild(modal); }
        modal.classList.add('visible');
        watchPhoneModalClose(modal);
    }

    // ==================== 发图片（走 B 的识图链路，自己带一个隐藏的选图框） ====================
    // 支持一次选 1~N 张；多张在聊天里叠成一摞（chat-photo-stack），可左右拨、可展开
    let imgInput = null;
    function pickCImage() {
        if (typeof sendImageForRecognition !== 'function') {
            if (typeof showToast === 'function') showToast('这个界面暂时发不了图片');
            return;
        }
        if (typeof isGenerating !== 'undefined' && isGenerating) {
            if (typeof showToast === 'function') showToast('对方正在回复，等一下再发');
            return;
        }
        if (!imgInput) {
            imgInput = document.createElement('input');
            imgInput.type = 'file';
            imgInput.accept = 'image/*';
            imgInput.multiple = true;                 // 关键：手机相册可多选
            imgInput.style.display = 'none';
            document.body.appendChild(imgInput);
            imgInput.addEventListener('change', async () => {
                const files = Array.prototype.slice.call(imgInput.files || []);
                imgInput.value = '';
                if (!files.length) return;
                try {
                    const urls = [];
                    for (const f of files) {
                        const url = (typeof compressImage === 'function')
                            ? await compressImage(f, { quality: 0.8, maxWidth: 1024, maxHeight: 1024 })
                            : await new Promise((res, rej) => {
                                const fr = new FileReader();
                                fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(f);
                            });
                        urls.push(url);
                    }
                    // 多条一起发：一条消息带 N 个 image parts，聊天里叠成一摞；识图链路仍按最后一条带图处理
                    await sendCImages(urls);
                    scheduleSync(true);
                } catch (e) {
                    console.error('[CMode] image send failed:', e);
                    if (typeof showToast === 'function') showToast('图片没发出去');
                }
            });
        }
        imgInput.click();
    }

    // 一次发多张：复用 B 的数据格式，一条消息里塞 N 个 image part
    async function sendCImages(urls) {
        if (!urls || !urls.length) return;
        if (typeof isGenerating !== 'undefined' && isGenerating) return;
        const chat = (currentChatType === 'private')
            ? db.characters.find(c => c.id === currentChatId)
            : db.groups.find(g => g.id === currentChatId);
        if (!chat) return;
        const myName = (currentChatType === 'private') ? chat.myName : chat.me.nickname;
        const label = urls.length > 1 ? ('发来了 ' + urls.length + ' 张图片') : '发来了一张图片';
        const textPrompt = '[' + myName + label + '：]';
        const parts = [{ type: 'text', text: textPrompt }];
        urls.forEach(u => parts.push({ type: 'image', data: u }));
        const message = {
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            role: 'user',
            content: urls[urls.length - 1],
            parts: parts,
            timestamp: Date.now()
        };
        if (currentChatType === 'group') message.senderId = 'user_me';
        if (!Array.isArray(chat.history)) chat.history = [];
        chat.history.push(message);
        if (typeof addMessageBubble === 'function') addMessageBubble(message, currentChatId, currentChatType);
        if (typeof saveData === 'function') await saveData();
        if (typeof renderChatList === 'function') renderChatList();
        scheduleSync(true);
    }

    // ==================== 语音：底栏切换 / 按住说话 / 框内麦克风转文字 ====================
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let cVoiceMode = false;   // false = 打字，true = 按住说话
    let hold = null;          // 按住说话的一次进行中状态
    let dict = null;          // 麦克风转文字的进行中状态
    let waveTimer = null;
    let cVoiceAudioEl = null;

    function setVoiceMode(on) {
        cVoiceMode = !!on;
        const foot = document.querySelector('#c-app .c-foot');
        if (!foot) return;
        foot.classList.toggle('voice', cVoiceMode);
        document.getElementById('c-voice').innerHTML = cVoiceMode ? IC.keyboard : IC.wave;
        if (cVoiceMode) {
            stopDictation();
            const box = document.getElementById('c-inp');
            if (box) box.blur();
        }
        syncSendBtn();
    }

    // ---- 录音浮层 ----
    function recEl() { return document.getElementById('c-rec'); }
    function startWave() {
        const w = document.getElementById('c-rec-wave');
        if (!w) return;
        if (w.children.length !== 26) {
            let bars = '';
            for (let i = 0; i < 26; i++) bars += '<i></i>';
            w.innerHTML = bars;
        }
        stopWave();
        const list = w.querySelectorAll('i');
        waveTimer = setInterval(() => {
            list.forEach(b => { b.style.height = (4 + Math.random() * 15) + 'px'; });
        }, 90);
    }
    function stopWave() { if (waveTimer) { clearInterval(waveTimer); waveTimer = null; } }
    function setRecTarget(t) {
        if (!hold) return;
        hold.target = t;
        const el = recEl();
        el.classList.toggle('cancel', t === 'cancel');
        el.classList.toggle('text', t === 'text');
        const cz = document.getElementById('c-rec-cancel');
        const tz = document.getElementById('c-rec-txt');
        if (cz) cz.classList.toggle('hot', t === 'cancel');
        if (tz) tz.classList.toggle('hot', t === 'text');
        document.getElementById('c-rec-tip').textContent =
            t === 'cancel' ? '松开 取消' : t === 'text' ? '松开 转文字' : '松开 发送';
    }
    function zoneAt(x, y) {
        const hit = (id) => {
            const r = document.getElementById(id).getBoundingClientRect();
            return x >= r.left - 14 && x <= r.right + 14 && y >= r.top - 26 && y <= r.bottom + 26;
        };
        if (hit('c-rec-cancel')) return 'cancel';
        if (hit('c-rec-txt')) return 'text';
        return 'send';
    }
    function holdMove(e) {
        if (!hold || hold.busy) return;
        const t = zoneAt(e.clientX, e.clientY);
        if (t !== hold.target) setRecTarget(t);
    }

    function holdDown(e) {
        if (hold) return;
        if (e.button) return;
        if (e.cancelable) e.preventDefault();
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先打开一个聊天'); return; }
        hold = { target: 'send', busy: false, t0: Date.now(), stream: null, mr: null, chunks: [],
            recog: null, keepDict: false, final: '', transcript: '', drop: false, noMic: '' };
        hold.maxT = setTimeout(() => holdUp(), 60000);   // 最长 60 秒，和微信一样自动发出去
        recEl().classList.add('on');
        setRecTarget('send');
        startWave();
        window.addEventListener('pointermove', holdMove, true);
        window.addEventListener('pointerup', holdUp, true);
        window.addEventListener('pointercancel', holdUp, true);
        holdStartRec();
    }

    async function holdStartRec() {
        const st = hold;
        if (!st) return;
        try {
            if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
                throw new Error('这个浏览器不支持录音');
            }
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            // 等麦克风期间可能已经松手了：直接把流还回去，不要留下野录音
            if (hold !== st) { stream.getTracks().forEach(t => t.stop()); return; }
            st.stream = stream;
            let mime = '';
            for (const m of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']) {
                if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) { mime = m; break; }
            }
            st.mr = mime ? new MediaRecorder(st.stream, { mimeType: mime }) : new MediaRecorder(st.stream);
            st.mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) st.chunks.push(ev.data); };
            st.mr.start(250);
            holdDictStart(st);
        } catch (err) {
            if (hold !== st) return;
            // 麦克风打不开也先让浮层待着：按住就该一直显示，等松手再提示
            st.noMic = cMicErrText(err);
        }
    }

    // 麦克风错误 → 用户能看懂的指引（IPA 里最常见是 iOS 设置里权限被关）
    function cMicErrText(err) {
        const n = (err && err.name) || '';
        if (n === 'NotAllowedError' || n === 'SecurityError')
            return '麦克风权限被拒绝：请到 iOS 设置 → 隐私与安全性 → 麦克风，允许「章鱼喷墨机」';
        if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return '找不到可用的麦克风';
        if (n === 'NotReadableError') return '麦克风被其他应用占用，关掉后再试';
        return (err && err.message) ? err.message : '打不开麦克风';
    }

    function holdAbort() {
        stopWave();
        window.removeEventListener('pointermove', holdMove, true);
        window.removeEventListener('pointerup', holdUp, true);
        window.removeEventListener('pointercancel', holdUp, true);
        const st = hold;
        hold = null;
        if (st) {
            clearTimeout(st.maxT);
            st.keepDict = false;
            if (st.recog) { try { st.recog.stop(); } catch (e) { /* ignore */ } }
            if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); }
        }
        const el = recEl();
        if (el) { el.classList.remove('on'); el.classList.remove('cancel'); el.classList.remove('text'); }
    }

    // 录音同时后台识别文字：给「转文字」用，也让 AI 读得懂这条语音
    function holdDictStart(st) {
        if (!SR) return;
        try {
            const r = new SR();
            r.lang = localStorage.getItem('voice_lang') || 'zh-CN';
            r.continuous = true;
            r.interimResults = true;
            r.onresult = (ev) => {
                let fin = '', inter = '';
                for (let i = ev.resultIndex; i < ev.results.length; i++) {
                    const t = ev.results[i][0].transcript;
                    if (ev.results[i].isFinal) fin += t; else inter += t;
                }
                st.final += fin;
                st.transcript = (st.final + inter).trim();
            };
            r.onerror = () => { /* 识别挂了不影响录音 */ };
            r.onend = () => { if (st.keepDict) { try { r.start(); } catch (e) { /* ignore */ } } };
            st.keepDict = true;
            r.start();
            st.recog = r;
        } catch (e) { st.recog = null; }
    }

    function holdStopRec(st) {
        return new Promise((resolve) => {
            const cleanup = (res) => {
                if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
                st.mr = null;
                resolve(res);
            };
            if (!st.mr || st.mr.state === 'inactive') { cleanup(null); return; }
            const mr = st.mr;
            mr.onstop = () => {
                if (st.drop) { cleanup(null); return; }
                const blob = new Blob(st.chunks, { type: mr.mimeType || 'audio/webm' });
                if (!blob.size) { cleanup(null); return; }
                const duration = Math.max(1, Math.round((Date.now() - st.t0) / 1000));
                const rd = new FileReader();
                rd.onload = () => resolve({ dataUrl: rd.result, duration });
                rd.onerror = () => cleanup(null);
                rd.readAsDataURL(blob);
            };
            try { mr.stop(); } catch (e) { cleanup(null); }
        });
    }

    async function holdUp(e) {
        const st = hold;
        if (!st || st.busy) return;
        st.busy = true;
        const ms = Date.now() - st.t0;
        let target = st.target;
        if (e && e.type === 'pointercancel') target = 'cancel';   // 系统打断 = 取消，不乱发
        clearTimeout(st.maxT);
        st.keepDict = false;
        if (st.recog) { try { st.recog.stop(); } catch (e) { /* ignore */ } st.recog = null; }
        stopWave();
        window.removeEventListener('pointermove', holdMove, true);
        window.removeEventListener('pointerup', holdUp, true);
        window.removeEventListener('pointercancel', holdUp, true);
        st.drop = target === 'cancel';
        const res = await holdStopRec(st);
        hold = null;
        recEl().classList.remove('on');
        recEl().classList.remove('cancel');
        recEl().classList.remove('text');
        if (target === 'cancel') return;
        if (st.noMic) { cToast('录音失败：' + st.noMic); return; }
        if (ms < 1000) { cToast('说话时间太短'); return; }
        if (!res || !res.dataUrl) { cToast('没录到声音'); return; }
        const txt = (st.transcript || '').trim();
        if (target === 'text') {
            if (!SR) { cToast('这个浏览器不能转文字'); return; }
            if (!txt) { cToast('没听清你说了什么'); return; }
            setVoiceMode(false);
            const old = cInpText().trim();
            cInpSetText(old ? old + ' ' + txt : txt);
            cInpFocusEnd();
            return;
        }
        if (typeof sendMyRawVoiceMessage !== 'function') { cToast('这里暂时发不了语音'); return; }
        sendMyRawVoiceMessage(res.dataUrl, res.duration, txt);
    }

    // ---- 输入框里的麦克风：点亮就直接听写，文字进输入框，不弹任何窗 ----
    function toggleDictation() {
        if (dict) { stopDictation(); return; }
        if (!SR) { cToast('这个浏览器不支持语音转文字'); return; }
        dict = { base: cInpText(), final: '', recog: null, keep: false };
        try {
            const r = new SR();
            r.lang = localStorage.getItem('voice_lang') || 'zh-CN';
            r.continuous = true;
            r.interimResults = true;
            r.onresult = (ev) => {
                let fin = '', inter = '';
                for (let i = ev.resultIndex; i < ev.results.length; i++) {
                    const t = ev.results[i][0].transcript;
                    if (ev.results[i].isFinal) fin += t; else inter += t;
                }
                dict.final += fin;
                cInpSetText(dict.base + dict.final + inter);
            };
            r.onerror = (ev) => {
                if (ev && ev.error === 'not-allowed') { cToast('麦克风权限被拒绝：请到 iOS 设置 → 隐私与安全性 → 麦克风，允许「章鱼喷墨机」'); stopDictation(); }
            };
            r.onend = () => { if (dict && dict.keep) { try { r.start(); } catch (e) { /* ignore */ } } };
            r.start();
            dict.keep = true;
            dict.recog = r;
            document.getElementById('c-mic').classList.add('on');
        } catch (e) {
            dict = null;
            cToast('语音转文字启动失败');
        }
    }

    function stopDictation() {
        if (!dict) return;
        dict.keep = false;
        if (dict.recog) { try { dict.recog.stop(); } catch (e) { /* ignore */ } }
        dict = null;
        const m = document.getElementById('c-mic');
        if (m) m.classList.remove('on');
    }

    // ---- 语音气泡：有录音放录音，没有就让角色把文字念出来 ----
    function stopVoicePlay(el) {
        if (el) el.classList.remove('playing');
        if (cVoiceAudioEl) { try { cVoiceAudioEl.pause(); } catch (e) { /* ignore */ } }
        if (window.MinimaxVoice) { try { window.MinimaxVoice.stop(); } catch (e) { /* ignore */ } }
    }

    function cPlayVoice(el) {
        const chat = chatOf(currentChatId, currentChatType);
        const msg = findMsgById(el.dataset.mid);
        if (!chat || !msg) return;
        const v = displayOf(msg, chat).voice;
        if (!v) return;
        if (el.classList.contains('playing')) { stopVoicePlay(el); return; }
        document.querySelectorAll('#c-list .c-bub.voice.playing').forEach(b => stopVoicePlay(b));
        el.classList.add('playing');
        if (v.data) {
            if (!cVoiceAudioEl || cVoiceAudioEl.src !== v.data) {
                if (cVoiceAudioEl) { try { cVoiceAudioEl.pause(); } catch (e) { /* ignore */ } }
                cVoiceAudioEl = new Audio(v.data);
                ['ended', 'error', 'pause'].forEach(ev =>
                    cVoiceAudioEl.addEventListener(ev, () => el.classList.remove('playing')));
            }
            try { cVoiceAudioEl.currentTime = 0; } catch (e) { /* ignore */ }
            const p = cVoiceAudioEl.play();
            if (p && p.catch) p.catch(() => el.classList.remove('playing'));
            return;
        }
        if (!window.MinimaxVoice) { stopVoicePlay(el); cToast('这里暂时放不了语音'); return; }
        if (!v.transcript) { stopVoicePlay(el); cToast('这条语音没识别出文字'); return; }
        const charId = currentChatType === 'private' ? chat.id : (msg.senderId || null);
        /* 双语模式：只念外文原句，括号里的中文译文不念 */
        const speakText = (chat.bilingualModeEnabled && typeof stripBilingualTranslationForSpeech === 'function')
            ? stripBilingualTranslationForSpeech(v.transcript)
            : v.transcript;
        (async () => {
            try {
                const audio = (window.MinimaxVoice.needsSequence && window.MinimaxVoice.needsSequence(speakText, charId, msg.voiceBed))
                    ? await window.MinimaxVoice.speakSequence(speakText, charId, null, msg.voiceBed)
                    : await window.MinimaxVoice.speak(speakText, charId);
                if (!audio) { el.classList.remove('playing'); return; }
                ['ended', 'error', 'pause'].forEach(ev =>
                    audio.addEventListener(ev, () => el.classList.remove('playing')));
            } catch (e) {
                el.classList.remove('playing');
                cToast(e && e.message ? e.message : '语音生成失败');
            }
        })();
    }

    // ==================== 转账 / 红包（沿用 B 的钱包与消息格式） ====================
    function cMoneySheet(kind) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先打开一个聊天'); return; }
        // 多卡钱包：这里没有选卡入口，按「付款卡」（默认主卡）的余额来提示，跟 Wallet.spend 的扣款口径一致
        const bal = (window.Wallet && typeof Wallet.payBalance === 'function')
            ? Number(Wallet.payBalance()) || 0
            : ((window.Wallet && Wallet.balance) ? Number(Wallet.balance()) || 0 : 0);

        if (kind === 'transfer') {
            if (currentChatType === 'group') { cToast('群聊转账要选人，请回原生模式发'); return; }
            if (typeof sendMyTransfer !== 'function') { cToast('这里暂时发不了转账'); return; }
            openCPage({
                title: '转账',
                html: '<div class="c-form">' +
                    '<div class="c-frow"><span class="c-flb">金额</span><span class="c-famt"><b>¥</b>' +
                    '<input data-focus id="c-f-a" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00"></span></div>' +
                    '<div class="c-frow"><span class="c-flb">备注</span><input id="c-f-r" maxlength="20" placeholder="转账说明（可留空）"></div>' +
                    '<div class="c-fbal">零钱余额 ¥' + bal.toFixed(2) + '</div></div>' +
                    '<button class="c-bigbtn" id="c-f-ok">确定转账</button>',
                onOpen: (body) => {
                    body.querySelector('#c-f-ok').addEventListener('click', () => {
                        const a = Math.round((Number(body.querySelector('#c-f-a').value) || 0) * 100) / 100;
                        if (!(a > 0)) { cToast('请输入有效的金额'); return; }
                        if (window.Wallet && Wallet.canAfford && !Wallet.canAfford(a)) {
                            cToast('零钱不够，还差 ¥' + (a - bal).toFixed(2)); return;
                        }
                        const remark = body.querySelector('#c-f-r').value.trim();
                        closeCPage();
                        try { sendMyTransfer(a, remark); } catch (e) { console.error('[CMode] transfer failed:', e); }
                        scheduleSync(true);
                    });
                }
            });
            return;
        }

        const isGroup = (currentChatType === 'group');
        const n = Math.max(1, isGroup ? (((chat.members || []).length) || 1) : 1);
        openCPage({
            title: isGroup ? '拼手气红包' : '红包',
            html: '<div class="c-form">' +
                '<div class="c-frow"><span class="c-flb">总金额</span><span class="c-famt"><b>¥</b>' +
                '<input data-focus id="c-f-a" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00"></span></div>' +
                (isGroup ? '<div class="c-frow"><span class="c-flb">个数<small>全群 ' + n + ' 人</small></span>' +
                    '<input id="c-f-c" type="number" min="1" max="500" step="1" inputmode="numeric" placeholder="' + n + '"></div>' : '') +
                '<div class="c-frow"><span class="c-flb">留言</span><input id="c-f-r" maxlength="24" placeholder="恭喜发财，大吉大利"></div>' +
                '<div class="c-fbal">零钱余额 ¥' + bal.toFixed(2) + '</div></div>' +
                '<button class="c-bigbtn pk" id="c-f-ok">塞钱进红包</button>',
            onOpen: (body) => {
                body.querySelector('#c-f-ok').addEventListener('click', () => {
                    const a = Math.round((Number(body.querySelector('#c-f-a').value) || 0) * 100) / 100;
                    const cEl = body.querySelector('#c-f-c');
                    const cnt = Math.max(1, Math.min(500, parseInt(cEl ? cEl.value : '', 10) || n));
                    const remark = body.querySelector('#c-f-r').value.trim() || '恭喜发财，大吉大利';
                    if (!(a > 0)) { cToast('请输入有效的金额'); return; }
                    if (isGroup && a < cnt * 0.01) { cToast('金额太小，不够分给 ' + cnt + ' 个人'); return; }
                    if (window.Wallet && Wallet.canAfford && !Wallet.canAfford(a)) {
                        cToast('零钱不够，还差 ¥' + (a - bal).toFixed(2)); return;
                    }
                    closeCPage();
                    cSendPacket(a, cnt, remark);
                });
            }
        });
    }

    async function cSendPacket(amount, count, remark) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (!chat.history) chat.history = [];
        const meName = (currentChatType === 'private')
            ? (chat.myRemarkName || chat.myName || '我')
            : ((chat.me && chat.me.nickname) || '我');
        if (window.Wallet && Wallet.spend) {
            Wallet.spend(amount, {
                type: 'redpacket_out',
                title: currentChatType === 'group' ? '群聊红包' : '发红包',
                subtitle: count + ' 个 · ' + remark
            });
        }
        const pool = (typeof distributeRedPacket === 'function')
            ? distributeRedPacket(amount, count) : [amount];
        const content = '[' + meName + '发出了一个拼手气红包：' + amount + '元；个数：' + count + '个；留言：' + remark + ']';
        const message = {
            id: 'msg_' + Date.now(),
            role: 'user',
            type: 'red-packet',
            content: content,
            parts: [{ type: 'text', text: content }],
            totalAmount: amount,
            count: count,
            remark: remark,
            pool: pool,
            distributions: {},
            isRevealed: false,
            timestamp: Date.now()
        };
        if (currentChatType === 'group') message.senderId = 'user_me';
        chat.history.push(message);
        if (typeof addMessageBubble === 'function') addMessageBubble(message, currentChatId, currentChatType);
        try { await saveData(); } catch (e) { /* ignore */ }
        if (typeof renderChatList === 'function') renderChatList();
        scheduleSync(true);
        cToast('红包已发出');
    }

    // ==================== 零钱（照真微信：黄圆 + 余额 + 充值 / 提现） ====================
    function wltBal() {
        return (window.Wallet && Wallet.balance) ? (Number(Wallet.balance()) || 0) : 0;
    }

    function wltTx() {
        const s = (window.Wallet && Wallet.state) ? Wallet.state() : null;
        return (s && Array.isArray(s.transactions)) ? s.transactions : [];
    }

    function cWallet() {
        openCPage({
            title: '', back: true, plain: true, okText: '零钱明细', okDark: true, onOk: cWalletDetail,
            html: '<div class="c-wlt">' +
                '<div class="c-wlt-ico">¥</div>' +
                '<div class="c-wlt-lb">我的零钱</div>' +
                '<div class="c-wlt-am"><b>¥</b><span>' + wltBal().toFixed(2) + '</span></div>' +
                '<div class="c-wlt-btns">' +
                '<button class="c-wlt-b g" id="c-wlt-in">充值</button>' +
                '<button class="c-wlt-b k" id="c-wlt-out">提现</button>' +
                '</div></div>',
            onOpen: (body) => {
                body.querySelector('#c-wlt-in').addEventListener('click', cRecharge);
                // 提现故意不绑事件：点了没反应
            }
        });
    }

    function wRow(t) {
        const amt = Number(t.amount) || 0;
        return '<div class="c-wrow"><div class="n"><b>' + esc(t.title || '交易') + '</b>' +
            '<small>' + fmtTime(t.time) + '</small></div>' +
            '<div class="a">' + (amt > 0 ? '+' : '-') + Math.abs(amt).toFixed(2) + '</div></div>';
    }

    function cWalletDetail() {
        const list = wltTx().slice(0, 200);
        const open = (html) => openCPage({ title: '零钱明细', back: true, plain: true, onBack: cWallet, html: html });
        if (!list.length) { open('<div class="c-none">还没有明细</div>'); return; }
        const mon = (t) => {
            const d = new Date(t.time);
            return (d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '年') + (d.getMonth() + 1) + '月';
        };
        let html = '<div class="c-wdt">', i = 0;
        while (i < list.length) {
            const m = mon(list[i]);
            let j = i;
            while (j < list.length && mon(list[j]) === m) j++;
            html += '<div class="c-wmon">' + m + '</div><div class="c-wgrp">' +
                list.slice(i, j).map(wRow).join('') + '</div>';
            i = j;
        }
        open(html + '</div>');
    }

    function cRecharge() {
        openCPage({
            title: '充值', back: true, plain: true, onBack: cWallet,
            html: '<div class="c-form">' +
                '<div class="c-frow"><span class="c-flb">充值金额</span><span class="c-famt"><b>¥</b>' +
                '<input data-focus id="c-rc-a" type="number" min="0.01" step="0.01" inputmode="decimal"></span></div>' +
                '<div class="c-fbal">当前零钱 ¥' + wltBal().toFixed(2) + '</div></div>' +
                '<button class="c-bigbtn" id="c-rc-ok">充值</button>',
            onOpen: (body) => {
                body.querySelector('#c-rc-ok').addEventListener('click', () => {
                    const a = Math.round((Number(body.querySelector('#c-rc-a').value) || 0) * 100) / 100;
                    if (!(a > 0)) { cToast('请输入有效的金额'); return; }
                    if (window.Wallet && Wallet.recharge) Wallet.recharge(a);
                    cToast('充值成功');
                    cWallet();
                });
            }
        });
    }

    function syncSendBtn() {
        const has = cInpText().trim();
        document.getElementById('c-send').style.display = has ? 'block' : 'none';
        document.getElementById('c-imgbtn').style.display = has ? 'none' : 'flex';
        const mic = document.getElementById('c-mic');
        // 微信：框里没字才露出麦克风；正在听写时一直露着（好再点一下关掉）
        if (mic) mic.style.display = (!has || dict) && !cVoiceMode ? 'flex' : 'none';
        // ＋ 被发送键顶掉时，它的面板也跟着收起来
        if (has && sheetCur === 'more') closeSheets();
    }

    function findMsgById(id) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat || !chat.history) return null;
        return chat.history.find(x => x.id === id) || null;
    }

    function updateCHeader() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const name = document.getElementById('c-name');
        if (name) name.textContent = displayName(chat) || '…';
        document.title = displayName(chat) || 'mie';
    }

    // ==================== 底部升起的面板：表情 ☺ / 功能集 ＋（微信同款抽屉） ====================
    let sheetCur = '';      // '' | 'em' | 'more'
    let emCat = '';         // '' = 还没选过 | wx | all | recent | kao | 分组名
    let kaoSub = 0;

    function kaoData() {
        // 和 B 模式共用同一份颜文字数据（在「更多 · 表情包」页里编辑）
        if (Array.isArray(db.kaomojiData) && db.kaomojiData.length) return db.kaomojiData;
        try { return (typeof KAOMOJI_DATA === 'undefined') ? [] : KAOMOJI_DATA; } catch (e) { return []; }
    }
    function sheetOf(name) { return document.getElementById(name === 'em' ? 'c-panel' : 'c-fns'); }
    function closeSheets() {
        closeCMenu();
        if (!sheetCur) return;
        const el = sheetOf(sheetCur);
        if (el) el.classList.remove('on');
        sheetCur = '';
        syncBarIcons();
    }
    function toggleSheet(name) {
        if (sheetCur === name) { closeSheets(); return; }
        closeSheets();
        if (name === 'em') buildEmSheet(); else buildFnSheet();
        sheetCur = name;
        const el = sheetOf(name);
        if (el) el.classList.add('on');
        syncBarIcons();
    }
    // 面板开着时 ☺ 变键盘、＋ 变叉，和微信一样
    function syncBarIcons() {
        const stk = document.getElementById('c-stk');
        const more = document.getElementById('c-imgbtn');
        if (stk) stk.innerHTML = sheetCur === 'em' ? IC.keyboardPlain : IC.smile;
        if (more) more.innerHTML = sheetCur === 'more' ? IC.close : IC.plus;
    }

    function emList(cat) {
        const list = db.myStickers || [];
        if (cat === 'recent') return list.slice().sort((a, b) => (b.lastUsedTime || 0) - (a.lastUsedTime || 0)).slice(0, 20);
        if (cat === 'ungrouped') return list.filter(s => !s.group);
        if (cat === 'all') return list;
        return list.filter(s => s.group === cat);
    }
    function buildEmSheet() {
        const cats = document.getElementById('c-em-cats');
        const body = document.getElementById('c-em-body');
        if (!cats || !body) return;
        const list = db.myStickers || [];
        const groups = [];
        list.forEach(s => { const g = s.group || ''; if (g && groups.indexOf(g) < 0) groups.push(g); });
        const kao = kaoData();
        const wx = (window.WxEmoji && window.WxEmoji.count()) ? window.WxEmoji : null;
        if (!emCat) emCat = wx ? 'wx' : 'all';
        if (emCat === 'wx' && !wx) emCat = 'all';
        if (emCat === 'kao' && !kao.length) emCat = 'all';
        if (emCat !== 'all' && emCat !== 'kao' && emCat !== 'wx' &&
            groups.indexOf(emCat) < 0) emCat = wx ? 'wx' : 'all';
        const chip = (id, inner) => '<button class="c-em-cat' + (emCat === id ? ' on' : '') +
            '" data-cat="' + esc(id) + '">' + inner + '</button>';
        let ch = '';
        if (wx) ch += chip('wx', '<img src="' + esc(wx.EMOJIS[0].f) + '" alt="">');
        if (kao.length) ch += chip('kao', IC.heartLn);
        ch += chip('all', '😊');
        groups.forEach(g => {
            const first = list.filter(s => (s.group || '') === g)[0];
            ch += chip(g, first ? '<img src="' + esc(first.data || first.url || '') + '" alt="">' : '📁');
        });
        cats.innerHTML = ch;
        cats.querySelectorAll('.c-em-cat').forEach(b => b.addEventListener('click', () => {
            emCat = b.dataset.cat;
            buildEmSheet();
        }));
        if (emCat === 'wx') { buildWxBody(body, wx); return; }
        if (emCat === 'kao') { buildKaoBody(body, kao); return; }
        const cells = [];
        const grid = (arr) => {
            let h = '<div class="c-em-grid">';
            arr.forEach(s => {
                cells.push(s);
                h += '<img src="' + esc(s.data || s.url || '') + '" alt="' + esc(s.name || '') +
                    '" data-i="' + (cells.length - 1) + '">';
            });
            return h + '</div>';
        };
        let html = '';
        if (emCat === 'all') {
            const recent = emList('recent');
            if (recent.length) html += '<div class="c-em-sec">最近使用</div>' + grid(recent);
            html += '<div class="c-em-sec">所有表情</div>' + grid(list);
        } else {
            const title = emCat === 'ungrouped' ? '未分类' : emCat;
            html += '<div class="c-em-sec">' + esc(title) + '</div>' + grid(emList(emCat));
        }
        if (!list.length) {
            html = '<div class="c-em-empty">还没有表情包<br><small>在原生模式的聊天设置里添加后，这里就能发</small></div>';
        }
        body.innerHTML = html;
        body.querySelectorAll('.c-em-grid img').forEach(img => img.addEventListener('click', () => {
            const s = cells[+img.dataset.i];
            if (!s) return;
            const box = document.getElementById('c-inp');
            // 输入框里有字 → 把表情插到光标处（和微信表情一样，能和文字一起发）；输入框空 → 单发
            if (box && cInpText().trim()) {
                emInsertSticker(s);
                s.lastUsedTime = Date.now();
            } else {
                cSendSticker(s);
            }
        }));
    }
    const WX_REC_MAX = 8;
    function wxRecent(wx) {
        const arr = Array.isArray(db.wxEmojiRecent) ? db.wxEmojiRecent : [];
        return arr.filter(n => wx.has(n)).slice(0, WX_REC_MAX);
    }
    function wxRemember(name) {
        const arr = (Array.isArray(db.wxEmojiRecent) ? db.wxEmojiRecent : []).filter(n => n !== name);
        arr.unshift(name);
        db.wxEmojiRecent = arr.slice(0, WX_REC_MAX);
        try { saveData(); } catch (e) { /* ignore */ }
    }
    function buildWxBody(body, wx) {
        if (!wx) { body.innerHTML = '<div class="c-em-empty">微信表情素材没加载</div>'; return; }
        const idx = {};
        wx.EMOJIS.forEach((e, i) => { idx[e.n] = i; });
        const tile = (i) => {
            const e = wx.EMOJIS[i];
            return '<img src="' + esc(e.f) + '" alt="[' + esc(e.n) + ']" title="[' + esc(e.n) + ']" data-i="' + i + '">';
        };
        const row = (arr) => '<div class="c-em-grid wx">' + arr.map(tile).join('') + '</div>';
        const bind = (el) => el.querySelectorAll('.c-em-grid.wx img')
            .forEach(img => img.addEventListener('click', () => tap(+img.dataset.i)));
        const drawRec = () => {
            const rec = wxRecent(wx).map(n => idx[n]);
            recEl.innerHTML = rec.length ? '<div class="c-em-sec">最近使用</div>' + row(rec) : '';
            bind(recEl);
        };
        function tap(i) {
            const e = wx.EMOJIS[i];
            if (!e) return;
            emInsertText('[' + e.n + ']');
            wxRemember(e.n);
            drawRec();
        }
        body.innerHTML = '<div class="c-em-wxrec"></div><div class="c-em-wxall">' +
            '<div class="c-em-sec">所有表情</div>' + row(wx.EMOJIS.map((e, i) => i)) + '</div>';
        const recEl = body.querySelector('.c-em-wxrec');
        bind(body.querySelector('.c-em-wxall'));
        drawRec();
    }
    function buildKaoBody(body, kao) {
        if (kaoSub >= kao.length) kaoSub = 0;
        let html = '<div class="c-em-sub">' + kao.map((k, i) =>
            '<button class="c-em-pill' + (i === kaoSub ? ' on' : '') + '" data-k="' + i + '">' + esc(k.name) + '</button>'
        ).join('') + '</div>';
        const items = (kao[kaoSub] && kao[kaoSub].items) || [];
        html += items.length
            ? '<div class="c-em-kao-grid">' + items.map(t => '<button class="c-em-kao-item">' + esc(kaoText(t)) + '</button>').join('') + '</div>'
            : '<div class="c-em-empty">这一类还没有颜文字</div>';
        body.innerHTML = html;
        body.querySelectorAll('.c-em-pill').forEach(b => b.addEventListener('click', () => {
            kaoSub = +b.dataset.k;
            buildKaoBody(body, kao);
        }));
        body.querySelectorAll('.c-em-kao-item').forEach(b => b.addEventListener('click', () => emInsertText(b.textContent)));
    }
    // ==================== 输入框（contenteditable：文字里可内嵌表情图片） ====================
    let cInpRange = null;
    function cInpEl() { return document.getElementById('c-inp'); }
    function cInpText() {
        const box = cInpEl();
        if (!box) return '';
        let out = '';
        const walk = (node) => {
            (node.childNodes || []).forEach(n => {
                if (n.nodeType === 3) { out += n.nodeValue || ''; return; }
                if (n.nodeType !== 1) return;
                if (n.tagName === 'IMG') {
                    if (n.dataset && n.dataset.name) out += '[表情包：' + n.dataset.name + ']';
                    return;
                }
                if (n.tagName === 'BR') { out += '\n'; return; }
                if (n.tagName === 'DIV' || n.tagName === 'P') {
                    if (out && !/\n$/.test(out)) out += '\n';
                    walk(n);
                    return;
                }
                walk(n);
            });
        };
        walk(box);
        return out.replace(/\u200b/g, '');
    }
    function cInpSetText(s) {
        const box = cInpEl();
        if (!box) return;
        const t = String(s == null ? '' : s);
        box.innerHTML = '';
        cInpRange = null;
        const re = /\[表情包[：:]([^\[\]]+?)\]/g;
        let last = 0, m;
        const stickers = (typeof db !== 'undefined' && db && db.myStickers) || [];
        while ((m = re.exec(t))) {
            if (m.index > last) box.appendChild(document.createTextNode(t.slice(last, m.index)));
            const name = m[1].trim();
            const st = stickers.find(x => x.name === name);
            if (st && (st.data || st.url)) {
                const img = document.createElement('img');
                img.className = 'c-inp-stk';
                img.dataset.name = name;
                img.src = st.data || st.url;
                img.alt = '[表情包：' + name + ']';
                box.appendChild(img);
            } else {
                box.appendChild(document.createTextNode(m[0]));
            }
            last = re.lastIndex;
        }
        if (last < t.length) box.appendChild(document.createTextNode(t.slice(last)));
        box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function cInpClear() {
        const box = cInpEl();
        if (box) box.innerHTML = '';
        cInpRange = null;
    }
    function cInpFocusEnd() {
        const box = cInpEl();
        if (!box) return;
        box.focus();
        const r = document.createRange();
        r.selectNodeContents(box);
        r.collapse(false);
        const sel = window.getSelection();
        if (sel) { sel.removeAllRanges(); sel.addRange(r); }
        cInpRange = r.cloneRange();
    }
    function cInpInsertNode(node) {
        const box = cInpEl();
        if (!box || !node) return;
        let range = null;
        const sel = window.getSelection && window.getSelection();
        if (sel && sel.rangeCount) {
            const r = sel.getRangeAt(0);
            if (box.contains(r.startContainer)) range = r.cloneRange();
        }
        if (!range && cInpRange && box.contains(cInpRange.startContainer)) range = cInpRange.cloneRange();
        if (!range) {
            range = document.createRange();
            range.selectNodeContents(box);
            range.collapse(false);
        }
        range.deleteContents();
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        cInpRange = range.cloneRange();
        box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function emInsertText(t) {
        if (!t) return;
        cInpInsertNode(document.createTextNode(t));
    }
    function emInsertSticker(s) {
        const box = cInpEl();
        if (!box || !s) return;
        const img = document.createElement('img');
        img.className = 'c-inp-stk';
        img.dataset.name = s.name || '';
        img.src = s.data || s.url || '';
        img.alt = '[表情包：' + (s.name || '') + ']';
        cInpInsertNode(img);
    }
    function emBackspace() {
        const box = cInpEl();
        if (!box || !box.firstChild) return;
        let node = box.lastChild;
        // 跳过编辑器自动留下的空文本节点 / <br>
        while (node && ((node.nodeType === 3 && !node.nodeValue) || (node.nodeType === 1 && node.tagName === 'BR'))) {
            const prev = node.previousSibling;
            if (node.nodeType === 3) node.remove();
            node = prev;
        }
        if (!node) return;
        if (node.nodeType === 1) {
            node.remove();
        } else if (node.nodeType === 3) {
            const arr = Array.from(node.nodeValue || '');
            arr.pop();
            if (arr.length) node.nodeValue = arr.join('');
            else node.remove();
        }
        box.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // 相册（WECHAT/C 模式）：和 PHONE 模式一样弹「输入描述」窗，不直接选本地图
    function cOpenPvModal() {
        const modal = document.getElementById('send-pv-modal');
        const form = document.getElementById('send-pv-form');
        const input = document.getElementById('pv-text-input');
        if (!modal || !form) { cToast('相册功能不可用'); return; }
        if (typeof sendMyPhotoVideo !== 'function') { cToast('相册功能未加载'); return; }
        if (typeof isGenerating !== 'undefined' && isGenerating) { cToast('对方正在回复，等一下再发'); return; }
        form.reset();
        if (modal.parentElement !== document.body) { modal._cHome = modal.parentElement; document.body.appendChild(modal); }
        modal.classList.add('visible');
        // submit 已由 PHONE 的 setupPhotoVideoSystem 绑到 sendMyPhotoVideo，这里只补一次 C 列表刷新，不重复发送
        if (!form._cSyncBound) {
            form.addEventListener('submit', function () {
                if (typeof scheduleSync === 'function') scheduleSync(true);
            });
            form._cSyncBound = true;
        }
        if (!modal._pvBgBound) {
            modal.addEventListener('click', function (e) { if (e.target === modal) modal.classList.remove('visible'); });
            modal._pvBgBound = true;
        }
        watchPhoneModalClose(modal);
        setTimeout(function () { try { input.focus(); } catch (e) {} }, 50);
    }

    // ＋ 面板 = B 模式那套功能集（顺序 / 隐藏都跟着「管理功能集」的配置）
    const C_FN_DO = {
        'photo-video-btn': () => cOpenPvModal(),
        'wallet-btn': () => cMoneySheet('transfer'),
        'red-packet-btn': () => cMoneySheet('redpacket'),
        'voice-message-btn': () => setVoiceMode(true),
        'song-btn': () => cSongRequest(),
        'chat-game-btn': () => { if (window.ChatMagic && typeof window.ChatMagic.openGames === 'function') window.ChatMagic.openGames(); }   // 魔法：打开顶部魔法抽屉（小小魔法）
    };
    const C_FN_ICON = {
        'red-packet-btn': '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5.2 3h13.6A2.2 2.2 0 0 1 21 5.2v13.6A2.2 2.2 0 0 1 18.8 21H5.2A2.2 2.2 0 0 1 3 18.8V5.2A2.2 2.2 0 0 1 5.2 3Zm6.8 3.4a4.9 4.9 0 0 1 4.4 2.8c-1.2.8-2.7 1.2-4.4 1.2s-3.2-.4-4.4-1.2A4.9 4.9 0 0 1 12 6.4Z"/><path fill="#fff" d="M10.7 13h2.6v1.5h2v1.7h-2v2.6h-2.6v-2.6h-2v-1.7h2Z"/></svg>'
    };
    function cFnItems() {
        const nodes = Array.prototype.slice.call(document.querySelectorAll('#panel-function-area .expansion-item'));
        if (!nodes.length) return [];
        let cfg = null;
        try { if (window.MieFunctionPanelManager) cfg = MieFunctionPanelManager.loadConfig(); } catch (e) { cfg = null; }
        const order = (cfg && Array.isArray(cfg.order)) ? cfg.order : [];
        const hidden = (cfg && Array.isArray(cfg.hidden)) ? cfg.hidden : [];
        const map = {};
        nodes.forEach(n => { if (n.id && !map[n.id]) map[n.id] = n; });
        let ids = order.filter(id => map[id] && hidden.indexOf(id) < 0);
        Object.keys(map).forEach(id => { if (ids.indexOf(id) < 0 && hidden.indexOf(id) < 0) ids.push(id); });
        // 红包在 C 模式一直发得出去，管理页里藏了也留着；点歌（海绵音乐）同
        if (map['red-packet-btn'] && ids.indexOf('red-packet-btn') < 0) ids.push('red-packet-btn');
        const items = ids.map(id => {
            const el = map[id];
            const nameEl = el.querySelector('.expansion-item-name');
            const iconEl = el.querySelector('.expansion-item-icon');
            return {
                id: id,
                label: (nameEl && nameEl.textContent.trim()) || id,
                svg: C_FN_ICON[id] || (iconEl ? iconEl.innerHTML : '')
            };
        });
        if (window.Haimian) items.push({
            id: 'song-btn', label: '点歌',
            svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z"/></svg>'
        });
        return items;
    }
    /* 点歌入口：私聊才支持（歌是角色唱的），弹海绵音乐面板 */
    function cSongRequest() {
        if (currentChatType !== 'private') { cToast('群聊暂不支持点歌'); return; }
        if (!window.Haimian) { cToast('唱歌模块未加载'); return; }
        const chat = chatOf(currentChatId, currentChatType);
        const char = (typeof db !== 'undefined' && db.characters) ? db.characters.find(c => c.id === currentChatId) : null;
        const charName = char ? (char.realName || char.remarkName || char.name || 'TA') : 'TA';
        window.Haimian.openSongPanel({
            chatId: currentChatId,
            charId: currentChatId,
            charName: charName,
            sendSong(content, song) {
                const message = {
                    id: 'msg_' + Date.now(),
                    role: 'ai',
                    type: 'song',
                    content: content,
                    parts: [{ type: 'text', text: content }],
                    song: song,
                    timestamp: Date.now()
                };
                chat.history.push(message);
                if (typeof addMessageBubble === 'function') addMessageBubble(message, currentChatId, currentChatType);
                try { saveData(); } catch (e) {}
                if (typeof renderChatList === 'function') renderChatList();
                scheduleSync(true);
            }
        });
    }
    function buildFnSheet() {
        const scroll = document.getElementById('c-fn-scroll');
        const dots = document.getElementById('c-fn-dots');
        if (!scroll || !dots) return;
        const items = cFnItems();
        if (!items.length) {
            scroll.innerHTML = '<div class="c-fn-page"><div class="c-em-empty">功能集是空的<br><small>在原生模式的「管理功能集」里把按钮放回来</small></div></div>';
            dots.innerHTML = '';
            scroll.onscroll = null;
            return;
        }
        const pages = [];
        for (let i = 0; i < items.length; i += 8) pages.push(items.slice(i, i + 8));
        scroll.innerHTML = pages.map(p => '<div class="c-fn-page">' + p.map(it =>
            '<button class="c-fn-cell" data-id="' + esc(it.id) + '"><span class="c-fn-ic">' +
            (it.svg || IC.plus) + '</span><small>' + esc(it.label) + '</small></button>'
        ).join('') + '</div>').join('');
        dots.innerHTML = pages.length > 1 ? pages.map((p, i) => '<i' + (i ? '' : ' class="on"') + '></i>').join('') : '';
        scroll.scrollLeft = 0;
        scroll.onscroll = () => {
            const idx = pages.length > 1 ? Math.round(scroll.scrollLeft / Math.max(1, scroll.clientWidth)) : 0;
            Array.prototype.forEach.call(dots.children, (d, i) => d.classList.toggle('on', i === idx));
        };
        scroll.querySelectorAll('.c-fn-cell').forEach(b => b.addEventListener('click', () => runFn(b.dataset.id)));
    }
    function runFn(id) {
        closeSheets();
        setTimeout(() => {
            try {
                if (C_FN_DO[id]) { C_FN_DO[id](); return; }
                const el = document.getElementById(id);
                if (!el) { cToast('这个功能在这里用不了'); return; }
                el.click();
            } catch (e) { console.error('[CMode] 功能集按钮失败:', e); }
        }, 80);
    }

    // 表情包数量变了：面板开着就立刻重建一次（☺ 常驻显示，空列表时面板里给提示）
    let stickerCount = -1;
    function syncStickerBtn() {
        const n = (db.myStickers || []).length;
        if (n === stickerCount) return;
        stickerCount = n;
        if (sheetCur === 'em') buildEmSheet();
    }

    // 照抄 B 的 sendSticker：内容 [xxx发送的表情包：名字]，消息自带 stickerData
    async function cSendSticker(sticker) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const dbSticker = (db.myStickers || []).find(s => s.id === sticker.id);
        if (dbSticker) dbSticker.lastUsedTime = Date.now();
        const myName = (currentChatType === 'private') ? chat.myName : (chat.me && chat.me.nickname) || '我';
        const messageContent = `[${myName}发送的表情包：${sticker.name}]`;
        const message = {
            id: `msg_${Date.now()}`,
            role: 'user',
            content: messageContent,
            parts: [{ type: 'text', text: messageContent }],
            timestamp: Date.now(),
            stickerData: sticker.data
        };
        if (currentChatType === 'group') message.senderId = 'user_me';
        chat.history.push(message);
        if (typeof addMessageBubble === 'function') addMessageBubble(message, currentChatId, currentChatType);
        await saveData();
        if (typeof renderChatList === 'function') renderChatList();
    }

    // ==================== 主页（模拟微信 App：微信 / 通讯录 / 发现 / 我） ====================
    function cToast(t) { if (typeof showToast === 'function') showToast(t); }

    function fmtListTime(ts) {
        const d = new Date(ts), n = new Date(), day = 864e5;
        if (d.toDateString() === n.toDateString()) return d.toTimeString().slice(0, 5);
        if (d.toDateString() === new Date(n.getTime() - day).toDateString()) return '昨天';
        if (n.getTime() - ts < 6 * day) return ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()];
        return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
    }

    function myInfo() {
        if (typeof getCommunityUserInfo === 'function') return getCommunityUserInfo();
        const c = (db.characters || [])[0];
        return { name: (c && (c.myRemarkName || c.myName)) || '我', avatar: (c && c.myAvatar) || '' };
    }

    function unreadTotal() {
        let n = 0;
        (db.characters || []).forEach(c => { n += Number(c.unreadCount) || 0; });
        (db.groups || []).forEach(g => { n += Number(g.unreadCount) || 0; });
        return n;
    }

    // 会话列表（置顶优先，其次最后一条消息时间）
    function convList() {
        const arr = [];
        (db.characters || []).forEach(c => arr.push({ id: c.id, type: 'private', chat: c }));
        (db.groups || []).forEach(g => arr.push({ id: g.id, type: 'group', chat: g }));
        arr.forEach(x => {
            const h = x.chat.history || [];
            x.ts = h.length ? (h[h.length - 1].timestamp || 0) : 0;
        });
        arr.sort((a, b) => ((b.chat.isPinned ? 1 : 0) - (a.chat.isPinned ? 1 : 0)) || (b.ts - a.ts));
        return arr;
    }

    function convAvatar(x) {
        return x.chat.avatar ||
            (x.type === 'group' && x.chat.members && x.chat.members[0] && x.chat.members[0].avatar) || '';
    }

    function matchQ(x, q) {
        return [displayName(x.chat), x.chat.name, x.chat.realName]
            .filter(Boolean).some(s => String(s).toLowerCase().indexOf(q) >= 0);
    }

    // 列表里的第二行（微信：群聊带[群名]，自己发的带「我：」）
    function previewOf(x) {
        const h = x.chat.history || [];
        if (!h.length) return { pv: '还没有聊过', ts: 0 };
        let info = null;
        for (let i = h.length - 1; i >= 0 && i > h.length - 8; i--) {
            const it = displayOf(h[i], x.chat);
            if (it.who !== 'hide' && (it.text || it.imgs || it.stk || it.pk || it.tr || it.voice || it.song || it.magic)) { info = it; break; }
        }
        const ts = h[h.length - 1].timestamp || 0;
        if (!info) return { pv: x.type === 'group' ? '[' + (displayName(x.chat) || '群聊') + '] [消息]' : '[消息]', ts };
        const t = (info.text || (info.imgs ? '[图片]' : info.stk ? '[表情包]' : info.pk ? '[红包]' : info.tr ? '[转账]' : info.voice ? '[语音]' : info.song ? '[歌曲]' : info.magic ? '[魔法卡]' : '[消息]'))
            .replace(/\[表情包[：:][^\[\]]+?\]/g, '[表情包]');
        const pre = info.who === 'sys' ? '' : (info.who === 'me' ? '我：' : (info.name ? info.name + '：' : ''));
        const grp = x.type === 'group' ? '[' + (displayName(x.chat) || '群聊') + '] ' : '';
        return { pv: grp + pre + t, ts };
    }

    function av2(url, name, cls) {
        return '<span class="c-av2' + (cls ? ' ' + cls : '') + '">' + (url
            ? '<img src="' + esc(url) + '" alt="" loading="lazy">'
            : esc(String(name || '?').charAt(0))) + '</span>';
    }

    function convRow(x) {
        const p = previewOf(x);
        const nm = displayName(x.chat) || '未命名';
        const un = Number(x.chat.unreadCount) || 0;
        const blkTag = (x.type === 'private' && x.chat.blockedByMe) ? '<span class="c-lnm-tag">已拉黑</span>'
            : (x.type === 'private' && x.chat.altOf && x.chat.altSide === 'theirs' && x.chat.altExposed) ? '<span class="c-lnm-tag">已识破</span>'
            : (x.type === 'private' && x.chat.altOf && x.chat.altSide === 'mine') ? '<span class="c-lnm-tag">分身</span>' : '';
        return '<button class="c-lrow' + (x.chat.isPinned ? ' pin' : '') + '" data-act="open" data-id="' + esc(x.id) + '" data-type="' + x.type + '">' +
            '<span class="c-avw">' + av2(convAvatar(x), nm) +
            (un ? '<span class="c-lbg">' + (un > 99 ? '99+' : un) + '</span>' : '') + '</span>' +
            '<span class="c-lmid"><span class="c-lnm">' + esc(nm) + blkTag + '</span><span class="c-lpv">' + wxEm(p.pv) + '</span></span>' +
            '<span class="c-lrt"><span class="c-ltm">' + esc(p.ts ? fmtListTime(p.ts) : '') + '</span></span></button>';
    }

    function contactRow(x) {
        const nm = displayName(x.chat) || '未命名';
        return '<button class="c-crow2" data-act="open" data-id="' + esc(x.id) + '" data-type="' + x.type + '">' +
            av2(convAvatar(x), nm, 'sm') + '<span class="c-cnm">' + esc(nm) + '</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button>';
    }

    function searchHtml() {
        return '<div class="c-search-wrap"><div class="c-search' + (homeQuery ? ' has-val' : '') + '"><span class="c-sic">' + IC.search + '</span>' +
            '<input id="c-q" placeholder="搜索" autocomplete="off" value="' + esc(homeQuery) + '"></div></div>';
    }

    // 仿 iOS 微信主题顶部的「iPad 微信已登录」装饰条（只在微信会话列表这一栏显示）
    function decorHtml() {
        return '<div class="c-decor-top" aria-hidden="true"><i class="c-decor-ipad"></i><span>iPad 微信已登录</span></div>';
    }

    function emptyHtml() {
        return '<div class="c-none"><div class="c-none-t">还没有聊天对象</div></div>';
    }

    function chatsHtml() {
        // 删过记录的会话先收起来（通讯录里还在），再发一条消息就回到这一栏
        const all = convList().filter(x => !x.chat.cHidden);
        if (!all.length) return emptyHtml();
        const q = homeQuery.trim().toLowerCase();
        const list = q ? all.filter(x => matchQ(x, q)) : all;
        if (!list.length) return '<div class="c-none">没有找到相关聊天</div>';
        return '<div class="c-list">' + list.map(convRow).join('') + '</div>';
    }

    // ==================== 长按某条聊天：置顶 / 删除聊天 ====================
    let lpTimer = null;       // 长按计时
    let lpRow = null;         // 正在被按着的那一行
    let lpAt = 0;             // 长按生效的时刻：紧跟着冒出来的那一下 click 要吞掉，别把聊天打开
    let lpX = 0, lpY = 0;

    function lpOff() {
        clearTimeout(lpTimer);
        lpTimer = null;
        if (lpRow) lpRow.classList.remove('hold');
        lpRow = null;
    }

    function lpDown(e) {
        const row = e.target.closest ? e.target.closest('.c-lrow') : null;
        lpOff();
        if (!row) return;
        lpRow = row; lpX = e.clientX; lpY = e.clientY;
        row.classList.add('hold');
        lpTimer = setTimeout(lpFire, 480);
    }

    function lpMove(e) {
        if (!lpRow) return;
        // 手指滑出去了＝想滚动列表，不算长按
        if (Math.abs(e.clientX - lpX) > 10 || Math.abs(e.clientY - lpY) > 10) lpOff();
    }

    function lpFire() {
        const row = lpRow;
        lpTimer = null; lpRow = null;
        if (!row) return;
        lpAt = Date.now();
        openCMenu(row, rowMenu(row.dataset.id, row.dataset.type));
    }

    function rowMenu(id, type) {
        const chat = chatOf(id, type);
        if (!chat) return [];
        return [
            {
                t: chat.isPinned ? '取消置顶' : '置顶聊天', f: () => {
                    chat.isPinned = !chat.isPinned;
                    renderCHome(true);
                    saveData().catch(() => { });
                }
            },
            { t: '删除聊天', d: true, f: () => cDelChat(id, type) }
        ];
    }

    // 只擦记录：角色、总结、记忆、档案一概不动；擦完这条从微信栏收起，通讯录里再发消息就回来
    function cDelChat(id, type) {
        const chat = chatOf(id, type);
        if (!chat) return;
        const nm = displayName(chat) || 'TA';
        if (!confirm('删除与「' + nm + '」的聊天记录？\n角色本身、总结和记忆都会留着。')) return;
        chat.history = [];
        chat.unreadCount = 0;
        chat.cHidden = true;
        if (window.MieBadgeSync) window.MieBadgeSync.update(); // 桌面图标角标同步清减
        if (currentChatId === id) { readIds.clear(); hideTyping(); }
        renderCHome(true);
        saveData().then(() => cToast('聊天记录已删除')).catch(() => cToast('聊天记录已删除'));
    }

    // 有新消息进来（我发的 / 角色发的）就把这条放回微信栏
    function unhideConv(chat) {
        if (!chat || !chat.cHidden) return;
        chat.cHidden = false;
        renderCHome(true);
        saveData().catch(() => { });
    }

    // 右上角三个点＝借 B 那边的角色设置页；返回时落回刚才那个聊天，不回列表
    function cOpenChatSettings() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先回到一个聊天里'); return; }
        // 单聊（角色）：WeChat 模式自己的「聊天详情」页（仿 iOS 微信）
        if (currentChatType === 'private') { openCChatDetail(); return; }
        const isGroup = currentChatType === 'group';
        const scr = isGroup ? 'group-settings-screen' : 'chat-settings-screen';
        const open = () => {
            if (isGroup) { if (typeof loadGroupSettingsToSidebar === 'function') loadGroupSettingsToSidebar(); }
            else if (typeof loadSettingsToSidebar === 'function') loadSettingsToSidebar();
            switchScreen(scr);
        };
        // 借来的设置页关掉、或者从设置里继续进到别的 B 页面时，只要还没回到当前聊天，就继续算「借用中」
        const closed = () => {
            const el = document.getElementById(scr);
            if (el && el.classList.contains('active')) return false;
            const act = document.querySelector('.screen.active');
            return !act || act.id === 'chat-room-screen' || act.id === 'home-screen';
        };
        cBorrow(open, closed, 'chats', scr, () => {
            // 设置页里把角色删掉了 → 那条聊天已经不存在，退回微信栏
            if (!chatOf(currentChatId, currentChatType)) { openCHome(); setCTab('chats'); return; }
            updateCHeader();
            renderCHome(true);
            scheduleSync(true);
        });
    }

    // ==================== 聊天详情（WeChat 模式 · 单聊角色） ====================
    function cdSwitchRow(key, label, on) {
        return '<button type="button" class="c-cd-row c-cd-swrow" data-act="cd-toggle" data-k="' + key + '">' +
            '<span class="c-cd-lb">' + esc(label) + '</span>' +
            '<span class="c-cd-sw' + (on ? ' on' : '') + '"></span></button>';
    }

    function openCChatDetail() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { closeCPage(); return; }
        const nm = displayName(chat) || '未命名';
        const html = '<div class="c-cd">' +
            '<div class="c-cd-members">' +
            '<button type="button" class="c-cd-mem" data-act="cd-profile"><span class="c-cd-av">' + av2(chat.avatar, nm) + '</span>' +
            '<span class="c-cd-nm">' + esc(nm) + '</span></button>' +
            '<button type="button" class="c-cd-mem c-cd-add" data-act="cd-add" title="添加成员"><span class="c-cd-plus"></span></button>' +
            '</div>' +
            '<div class="c-cd-grp"><button type="button" class="c-cd-row" data-act="cd-search">' +
            '<span class="c-cd-lb">查找聊天内容</span><span class="c-cd-chev">' + IC.chev + '</span></button></div>' +
            '<div class="c-cd-grp">' +
            cdSwitchRow('muted', '消息免打扰', !!chat.muted) +
            cdSwitchRow('pinned', '置顶聊天', !!chat.isPinned) +
            cdSwitchRow('remind', '提醒', !!chat.cRemind) +
            '</div>' +
            '<div class="c-cd-grp"><button type="button" class="c-cd-row" data-act="cd-bg">' +
            '<span class="c-cd-lb">设置当前聊天背景</span><span class="c-cd-chev">' + IC.chev + '</span></button></div>' +
            '<div class="c-cd-grp"><button type="button" class="c-cd-row" data-act="cd-clear">' +
            '<span class="c-cd-lb">清空聊天记录</span></button></div>' +
            '<div class="c-cd-grp"><button type="button" class="c-cd-row" data-act="cd-complain">' +
            '<span class="c-cd-lb">投诉</span><span class="c-cd-chev">' + IC.chev + '</span></button></div>' +
            '</div>';
        openCPage({ title: '聊天详情', back: true, chatDetail: true, html: html });
    }

    // ---------- 角色资料卡（聊天详情点角色头像进入，仿 iOS 微信朋友资料页） ----------
    const C_REGIONS = [
        '福建 三明', '福建 厦门', '福建 福州', '广东 广州', '广东 深圳', '浙江 杭州',
        '江苏 南京', '上海 上海', '北京 北京', '四川 成都', '湖北 武汉', '湖南 长沙',
        '山东 青岛', '陕西 西安', '重庆 重庆', '云南 昆明', '安徽 合肥', '河南 郑州'
    ];

    function cdpEnsureInfo(chat) {
        let changed = false;
        if (!chat.cWxid) {
            const letters = 'abcdefghijklmnopqrstuvwxyz';
            const pool = 'abcdefghijklmnopqrstuvwxyz0123456789';
            let s = '';
            for (let i = 0; i < 14; i++) s += pool[Math.floor(Math.random() * pool.length)];
            s = letters[Math.floor(Math.random() * 26)] + letters[Math.floor(Math.random() * 26)] + s.slice(2);
            chat.cWxid = 'wxid_' + s;
            changed = true;
        }
        if (!chat.cRegion) {
            chat.cRegion = C_REGIONS[Math.floor(Math.random() * C_REGIONS.length)];
            changed = true;
        }
        if (changed) saveData().catch(() => { });
    }

    function openCChatProfile() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { closeCPage(); return; }
        cdpEnsureInfo(chat);
        const nm = displayName(chat) || '未命名';
        const nick = chat.realName || chat.name || chat.remarkName || '未命名';
        const wxid = chat.cWxid || '';
        const region = chat.cRegion || '';
        const tagNames = (db.communityGroups || [])
            .filter(g => g && Array.isArray(g.charIds) && g.charIds.indexOf(chat.id) >= 0)
            .map(g => String(g.name || '').trim())
            .filter(Boolean);
        const tagText = tagNames.join('、');
        const dots = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
        const sexIco = '<svg class="c-cdp-sex" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="7.4" r="4"/><path d="M4.4 21c.6-4.7 3.6-7.3 7.6-7.3s7 2.6 7.6 7.3z"/></svg>';
        const chatIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M20 11.6c0 4-3.6 7.1-8 7.1-1 0-2-.2-2.9-.5L4.4 20l1.2-3.6C4.6 15 4 13.4 4 11.6 4 7.6 7.6 4.5 12 4.5s8 3.1 8 7.1z"/></svg>';
        const callIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><rect x="2.6" y="6.4" width="12.6" height="11.2" rx="3"/><path d="M15.2 10.4 21.2 7.3v9.4l-6-3.1z"/></svg>';
        const html = '<div class="c-cdp">' +
            '<div class="c-cdp-top">' +
            '<span class="c-cdp-av">' + av2(chat.avatar, nm) + '</span>' +
            '<div class="c-cdp-info">' +
            '<div class="c-cdp-nm"><span class="c-cdp-nmtx">' + esc(nm) + '</span>' + sexIco + '</div>' +
            '<div class="c-cdp-lines">' +
            '<div class="c-cdp-line">昵称：' + esc(nick) + '</div>' +
            '<div class="c-cdp-line">微信号：' + esc(wxid) + '</div>' +
            '<div class="c-cdp-line">地区：' + esc(region) + '</div>' +
            '</div></div></div>' +
            '<div class="c-cdp-sec">' +
            '<div class="c-cdp-row c-cdp-friend"><span class="c-cdp-lb">朋友资料</span><span class="c-cdp-chev">' + IC.chev + '</span></div>' +
            '<div class="c-cdp-row c-cdp-tagrow"><span class="c-cdp-taglb">标签</span><span class="c-cdp-tagv">' + esc(tagText) + '</span></div>' +
            '</div>' +
            '<div class="c-cdp-sec">' +
            '<div class="c-cdp-row c-cdp-mom"><span class="c-cdp-lb">朋友圈</span><span class="c-cdp-momlist"></span><span class="c-cdp-chev">' + IC.chev + '</span></div>' +
            '</div>' +
            '<div class="c-cdp-actions">' +
            '<button type="button" class="c-cdp-act" data-act="cdp-msg"><span class="c-cdp-actic">' + chatIco + '</span>发消息</button>' +
            '<button type="button" class="c-cdp-act" data-act="cdp-call"><span class="c-cdp-actic">' + callIco + '</span>音视频通话</button>' +
            '</div>' +
            '</div>';
        openCPage({
            title: '', back: true, profile: true, okIcon: dots, okDark: true, html: html,
            onBack: openCChatDetail,
            onOk: openCRoleSettings
        });
    }

    // 资料卡右上角「···」→ WeChat 模式自己的角色设置页（仿 iOS 微信「设置」页，复杂项折叠收纳）
    function rsSwitchRow(label, key, on) {
        return '<button type="button" class="c-rs-row" data-act="rs-toggle" data-k="' + key + '">' +
            '<span class="c-rs-lb">' + esc(label) + '</span>' +
            '<span class="c-cd-sw' + (on ? ' on' : '') + '"></span></button>';
    }

    function cRoleSettingsHtml(chat) {
        const sw = (label, key) => rsSwitchRow(label, key, !!chat[key]);
        const nav = (label, act) => '<button type="button" class="c-rs-row" data-act="' + act + '">' +
            '<span class="c-rs-lb">' + esc(label) + '</span><span class="c-rs-chev">' + IC.chev + '</span></button>';
        const foldRow = (k, label) => '<button type="button" class="c-rs-row c-rs-foldrow" data-act="rs-fold" data-k="' + k + '">' +
            '<span class="c-rs-lb">' + esc(label) + '</span><span class="c-rs-chev">' + IC.chev + '</span></button>';

        const profileFold = '<div class="c-rs-foldbody">' +
            '<label class="c-rs-frow"><span class="c-rs-flb">角色真名</span>' +
            '<input class="c-rs-finp" data-rs-input="realName" value="' + esc(chat.realName || '') + '"></label>' +
            '<label class="c-rs-frow"><span class="c-rs-flb">我的名字</span>' +
            '<input class="c-rs-finp" data-rs-input="myName" value="' + esc(chat.myName || '') + '"></label>' +
            '<label class="c-rs-frow c-rs-fcol"><span class="c-rs-flb">角色人设</span>' +
            '<textarea class="c-rs-fta" data-rs-input="persona" rows="4">' + esc(chat.persona || '') + '</textarea></label>' +
            '<label class="c-rs-frow"><span class="c-rs-flb">最大记忆条数</span>' +
            '<input class="c-rs-finp" type="number" min="1" max="9999" data-rs-input="maxMemory" value="' + esc(chat.maxMemory || 100) + '"></label>' +
            '</div>';

        const chatFold = '<div class="c-rs-foldbody">' +
            sw('消息免打扰', 'muted') +
            sw('置顶聊天', 'isPinned') +
            sw('提醒', 'cRemind') +
            sw('双语模式', 'bilingualModeEnabled') +
            sw('韩语模式', 'koreanModeEnabled') +
            '<div class="c-rs-frow"><span class="c-rs-flb">拍一拍后缀</span>' +
            '<input class="c-rs-finp" data-rs-input="myPatSuffix" maxlength="40" value="' + esc(chat.myPatSuffix || '') + '">' +
            '<button type="button" class="c-pat-em-btn" data-act="pat-em" title="表情">' + IC.smile + '</button></div>' +
            '<div class="c-pat-pv" id="c-pat-pv"></div>' +
            '<div class="c-pat-em-panel" id="c-pat-em-panel"></div>' +
            '</div>';

        const am = chat.avatarMode || 'full';
        const asz = (chat.avatarSize !== undefined && chat.avatarSize !== null && chat.avatarSize !== '') ? chat.avatarSize : 36;
        const displayFold = '<div class="c-rs-foldbody">' +
            '<label class="c-rs-frow"><span class="c-rs-flb">头像显示模式</span>' +
            '<select class="c-rs-fsel" data-rs-select="avatarMode">' +
            ['full:全部显示', 'merge:气泡合并', 'kkt:KKT模式', 'hidden:隐藏头像'].map(o => {
                const p = o.split(':');
                return '<option value="' + p[0] + '"' + (am === p[0] ? ' selected' : '') + '>' + p[1] + '</option>';
            }).join('') +
            '</select></label>' +
            '<label class="c-rs-frow"><span class="c-rs-flb">头像大小</span>' +
            '<input class="c-rs-frange" type="range" min="24" max="60" step="1" data-rs-input="avatarSize" value="' + esc(asz) + '">' +
            '<span class="c-rs-fval" id="c-rs-avsize-val">' + esc(asz) + 'px</span></label>' +
            '</div>';

        return '<div class="c-rs">' +
            '<div class="c-rs-grp">' + nav('编辑备注', 'rs-remark') + nav('设置权限', 'rs-perm') + '</div>' +
            '<div class="c-rs-grp">' + nav('把他推荐给朋友', 'rs-recommend') + '</div>' +
            '<div class="c-rs-grp">' + sw('设为星标朋友', 'cStarred') + sw('加入黑名单', 'blockedByMe') + '</div>' +
            '<div class="c-rs-grp c-rs-foldgrp" data-fold="profile">' + foldRow('profile', '角色资料') + profileFold + '</div>' +
            '<div class="c-rs-grp c-rs-foldgrp" data-fold="chat">' + foldRow('chat', '聊天设置') + chatFold + '</div>' +
            '<div class="c-rs-grp c-rs-foldgrp" data-fold="display">' + foldRow('display', '显示与美化') + displayFold + '</div>' +
            '<div class="c-rs-grp">' + nav('投诉', 'rs-complain') + '</div>' +
            '<div class="c-rs-grp"><button type="button" class="c-rs-row c-rs-danger" data-act="rs-delete">删除联系人</button></div>' +
            '</div>';
    }

    function openCRoleSettings() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先回到一个聊天里'); return; }
        openCPage({
            title: '设置', back: true, chatDetail: true, roleSettings: true, onBack: openCChatProfile,
            html: cRoleSettingsHtml(chat),
            onOpen: (body) => {
                body.querySelectorAll('[data-rs-input]').forEach(inp => {
                    const key = inp.dataset.rsInput;
                    const save = () => {
                        const c = chatOf(currentChatId, currentChatType);
                        if (!c) return;
                        let v = inp.value;
                        if (key === 'maxMemory' || key === 'avatarSize') {
                            v = parseInt(v, 10);
                            if (!isFinite(v)) return;
                        }
                        if (key === 'myPatSuffix') {
                            v = String(v == null ? '' : v).replace(/[\r\n]/g, '').trim().slice(0, 40);
                        }
                        c[key] = v;
                        if (key === 'avatarSize') {
                            const lab = document.getElementById('c-rs-avsize-val');
                            if (lab) lab.textContent = v + 'px';
                        }
                        saveData().catch(() => { });
                        if (key === 'realName' || key === 'myName') { renderCHome(true); updateCHeader(); }
                    };
                    inp.addEventListener('change', save);
                    if (inp.type === 'range') inp.addEventListener('input', save);
                });
                // 拍一拍后缀：微信表情选择 + 效果预览（表情以 [微笑] 短码存，显示时换真图）
                (function () {
                    const patInp = body.querySelector('[data-rs-input="myPatSuffix"]');
                    const patBtn = body.querySelector('.c-pat-em-btn');
                    const patPanel = body.querySelector('#c-pat-em-panel');
                    const patPv = body.querySelector('#c-pat-pv');
                    if (!patInp) return;
                    const wx = (window.WxEmoji && window.WxEmoji.count && window.WxEmoji.count()) ? window.WxEmoji : null;
                    const drawPv = () => {
                        if (!patPv) return;
                        const c = chatOf(currentChatId, currentChatType);
                        const line = (displayName(c) || 'TA') + '拍了拍我' + patInp.value;
                        patPv.innerHTML = wx ? wx.render(line) : esc(line);
                    };
                    if (wx && patPanel) {
                        patPanel.innerHTML = '<div class="c-em-sec">表情</div><div class="c-em-grid wx">' +
                            wx.EMOJIS.map((e, i) => '<img src="' + esc(e.f) + '" alt="[' + esc(e.n) + ']" title="[' + esc(e.n) + ']" data-pi="' + i + '">').join('') +
                            '</div>';
                        patPanel.querySelectorAll('img').forEach(img => img.addEventListener('click', () => {
                            const e = wx.EMOJIS[+img.dataset.pi];
                            if (!e) return;
                            const code = '[' + e.n + ']';
                            const v = patInp.value;
                            const s = patInp.selectionStart == null ? v.length : patInp.selectionStart;
                            const en = patInp.selectionEnd == null ? s : patInp.selectionEnd;
                            if ((v.length - (en - s) + code.length) > 40) return;
                            patInp.value = v.slice(0, s) + code + v.slice(en);
                            const pos = s + code.length;
                            try { patInp.setSelectionRange(pos, pos); } catch (err) { /* ignore */ }
                            patInp.dispatchEvent(new Event('change', { bubbles: true }));
                            drawPv();
                        }));
                    } else if (patBtn && !wx) {
                        patBtn.style.display = 'none';
                    }
                    if (patBtn && patPanel) {
                        patBtn.addEventListener('click', () => {
                            const on = patPanel.classList.toggle('on');
                            patBtn.classList.toggle('on', on);
                        });
                    }
                    patInp.addEventListener('input', drawPv);
                    drawPv();
                })();
                body.querySelectorAll('[data-rs-select]').forEach(sel => {
                    sel.addEventListener('change', () => {
                        const c = chatOf(currentChatId, currentChatType);
                        if (!c) return;
                        c[sel.dataset.rsSelect] = sel.value;
                        saveData().catch(() => { });
                    });
                });
            }
        });
    }

    function rsToggleFold(el) {
        const grp = el && el.closest('.c-rs-foldgrp');
        if (!grp) return;
        grp.classList.toggle('open');
    }

    function rsToggleSwitch(el) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const k = el.dataset.k;
        if (!k) return;
        chat[k] = !chat[k];
        const sw = el.querySelector('.c-cd-sw');
        if (sw) sw.classList.toggle('on', !!chat[k]);
        if (k === 'isPinned') renderCHome(true);
        saveData().catch(() => { });
        if (k === 'blockedByMe') cToast(chat[k] ? '已加入黑名单' : '已移出黑名单');
    }

    function openCRemarkEditor() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        openCPage({
            title: '编辑备注', back: true, chatDetail: true, onBack: openCRoleSettings, okText: '完成',
            html: '<div class="c-rs-edit"><input id="c-rs-remark-in" type="text" placeholder="填写备注名" value="' + esc(chat.remarkName || '') + '" autocomplete="off"></div>',
            onOpen: (body) => { const inp = body.querySelector('#c-rs-remark-in'); if (inp) setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) { } }, 80); },
            onOk: (body) => {
                const inp = body.querySelector('#c-rs-remark-in');
                const v = inp ? inp.value.trim() : '';
                if (!v) { cToast('备注不能为空'); return; }
                const c = chatOf(currentChatId, currentChatType);
                if (!c) return;
                c.remarkName = v;
                saveData().catch(() => { });
                renderCHome(true); updateCHeader();
                openCRoleSettings();
            }
        });
    }

    function openCRolePermPage() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const row = (label, k) => '<button type="button" class="c-cd-row c-cd-swrow" data-act="rs-perm-toggle" data-k="' + k + '">' +
            '<span class="c-cd-lb">' + esc(label) + '</span><span class="c-cd-sw' + (chat[k] ? ' on' : '') + '"></span></button>';
        openCPage({
            title: '设置权限', back: true, chatDetail: true, onBack: openCRoleSettings,
            html: '<div class="c-rs"><div class="c-cd-grp">' +
                row('不让他看我', 'cPermHideMe') + row('不看他', 'cPermHideThem') +
                '</div><div class="c-rs-hint">仅作用于 WeChat 模式下的朋友圈与动态展示，不影响聊天。</div></div>'
        });
    }

    function rsRecommendFriend(el) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const nm = displayName(chat) || 'TA';
        const text = '推荐联系人：' + nm;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => cToast('推荐信息已复制，发给朋友吧')).catch(() => cToast(text));
        } else cToast(text);
    }

    function rsOpenComplain() {
        openCPage({
            title: '投诉', back: true, chatDetail: true, onBack: openCRoleSettings,
            html: '<div class="c-none">暂无投诉记录</div>'
        });
    }

    async function rsDeleteContact() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const nm = displayName(chat) || 'TA';
        if (!confirm('确定要删除联系人「' + nm + '」吗？\n他的聊天记录、总结、记忆会一起消失，找不回来。')) return;
        try { if (window.dexieDB && dexieDB.characters) await dexieDB.characters.delete(chat.id); } catch (e) { /* ignore */ }
        db.characters = (db.characters || []).filter(c => c.id !== chat.id);
        try { await saveData(); } catch (e) { /* ignore */ }
        if (typeof renderChatList === 'function') renderChatList();
        if (window.MieBadgeSync) window.MieBadgeSync.update();
        closeCPage();
        cToast('联系人已删除');
        openCHome();
        setCTab('chats');
    }

    function cdpBackToChat() {
        closeCPage();
        if (cPage === 'chat') {
            applyCChatBg();
            scheduleSync(true);
        }
    }

    function cdpStartVoiceCall() {
        closeCPage();
        setTimeout(() => {
            if (window.VideoCallModule && typeof window.VideoCallModule.startCall === 'function') {
                try { window.VideoCallModule.startCall('voice'); }
                catch (e) { console.error('[CMode] voice call failed:', e); cToast('语音通话启动失败'); }
            } else {
                cToast('通话模块还没加载好');
            }
        }, 40);
    }

    function cdToggle(key) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (key === 'muted') chat.muted = !chat.muted;
        else if (key === 'pinned') chat.isPinned = !chat.isPinned;
        else if (key === 'remind') chat.cRemind = !chat.cRemind;
        const on = key === 'muted' ? !!chat.muted : key === 'pinned' ? !!chat.isPinned : !!chat.cRemind;
        const row = document.querySelector('#c-page-body .c-cd-swrow[data-k="' + key + '"] .c-cd-sw');
        if (row) row.classList.toggle('on', on);
        if (key === 'pinned') renderCHome(true);
        saveData().catch(() => { });
    }

    // 聊天内容搜索页
    function openCChatSearch() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        openCPage({
            title: '查找聊天内容', back: true, onBack: openCChatDetail,
            html: '<div class="c-cds">' +
                '<div class="c-cds-bar"><div class="c-search c-cds-in"><span class="c-sic">' + IC.search + '</span>' +
                '<input id="c-cds-q" placeholder="搜索聊天内容" autocomplete="off"></div></div>' +
                '<div class="c-cds-res" id="c-cds-res"></div></div>',
            onOpen: (body) => {
                const inp = body.querySelector('#c-cds-q');
                const res = body.querySelector('#c-cds-res');
                const draw = () => {
                    const q = (inp.value || '').trim().toLowerCase();
                    if (!q) { res.innerHTML = '<div class="c-cds-hint">输入关键词查找聊天记录</div>'; return; }
                    const hits = (chat.history || []).slice().reverse().filter(m => {
                        const info = displayOf(m, chat);
                        const tx = ((info && info.text) || '') + ' ' + (m && m.content || '');
                        return String(tx).toLowerCase().indexOf(q) >= 0;
                    });
                    if (!hits.length) { res.innerHTML = '<div class="c-cds-hint">没有找到相关聊天记录</div>'; return; }
                    res.innerHTML = hits.map(m => {
                        const info = displayOf(m, chat) || {};
                        let tx = info.text || (info.imgs ? '[图片]' : info.stk ? '[表情包]' : info.pk ? '[红包]' : info.tr ? '[转账]' : info.voice ? '[语音]' : info.song ? '[歌曲]' : '[消息]');
                        const who = info.who === 'me' ? '我' : (info.who === 'sys' ? '' : (displayName(chat) || 'TA'));
                        return '<button type="button" class="c-cdres" data-act="cd-jump" data-mid="' + esc(m.id) + '">' +
                            '<span class="c-cdres-hd"><span>' + esc(who) + '</span><span>' + esc(fmtListTime(m.timestamp || 0)) + '</span></span>' +
                            '<span class="c-cdres-tx">' + esc(String(tx).slice(0, 120)) + '</span></button>';
                    }).join('');
                };
                inp.addEventListener('input', draw);
                draw();
                setTimeout(() => { try { inp.focus(); } catch (e) { /* ignore */ } }, 80);
            }
        });
    }

    function cdJumpMsg(mid) {
        closeCPage();
        setTimeout(() => {
            const row = document.querySelector('#c-list .c-row[data-mid="' + String(mid).replace(/"/g, '\\"') + '"]');
            if (!row) { cToast('这条消息已经不在当前聊天里了'); return; }
            try { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { row.scrollIntoView(); }
            row.classList.add('c-hit');
            setTimeout(() => row.classList.remove('c-hit'), 1200);
        }, 60);
    }

    function cdClearHistory() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (!(chat.history || []).length) { cToast('聊天记录已经是空的'); return; }
        const nm = displayName(chat) || 'TA';
        if (!confirm('清空与「' + nm + '」的聊天记录？\n角色本身、总结和记忆都会留着。')) return;
        chat.history = [];
        chat.unreadCount = 0;
        if (window.MieBadgeSync) window.MieBadgeSync.update();
        if (currentChatId === chat.id) readIds.clear();
        saveData().then(() => { scheduleSync(true); cToast('聊天记录已清空'); }).catch(() => { scheduleSync(true); cToast('聊天记录已清空'); });
        renderCHome(true);
        closeCPage();
    }

    // ---------- WeChat 模式专属聊天背景（每个角色单独存，不影响其他模式） ----------
    let cBgInput = null;
    function applyCChatBg() {
        const cv = document.getElementById('c-cv');
        if (!cv) return;
        const chat = (cPage === 'chat') ? chatOf(currentChatId, currentChatType) : null;
        const bg = chat && chat.cChatBg;
        if (bg) cv.style.backgroundImage = 'url("' + String(bg).replace(/"/g, '') + '")';
        else cv.style.backgroundImage = '';
        cv.classList.toggle('has-cbg', !!bg);
    }

    function openCChatBgPage() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const bg = chat.cChatBg || '';
        const nm = displayName(chat) || 'TA';
        openCPage({
            title: '设置当前聊天背景', back: true, chatDetail: true, onBack: openCChatDetail,
            html: '<div class="c-cdbg">' +
                '<div class="c-cdbg-prev' + (bg ? ' has' : '') + '"' + (bg ? ' style="background-image:url(&quot;' + esc(bg) + '&quot;)"' : '') + '>' +
                (bg ? '' : '<span>当前使用默认背景</span>') + '</div>' +
                '<div class="c-cdbg-btns">' +
                '<button type="button" class="c-cdbg-btn" data-act="cd-bgpick">从相册选择图片</button>' +
                '<button type="button" class="c-cdbg-btn c-cdbg-clear" data-act="cd-bgclear"' + (bg ? '' : ' disabled') + '>恢复默认背景</button>' +
                '</div>' +
                '<div class="c-cdbg-tip">只作用于 WeChat 模式下和「' + esc(nm) + '」的聊天，不会影响其他模式的聊天背景</div>' +
                '</div>'
        });
    }

    function pickCChatBg() {
        if (cBgInput) { try { cBgInput.remove(); } catch (e) { /* ignore */ } cBgInput = null; }
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
        document.body.appendChild(inp);
        cBgInput = inp;
        inp.addEventListener('change', async () => {
            const f = inp.files && inp.files[0];
            if (!f) { try { inp.remove(); } catch (e) { /* ignore */ } cBgInput = null; return; }
            const chat = chatOf(currentChatId, currentChatType);
            if (!chat) { try { inp.remove(); } catch (e) { /* ignore */ } cBgInput = null; return; }
            try {
                const url = (typeof compressImage === 'function')
                    ? await compressImage(f, { quality: 0.82, maxWidth: 1600, maxHeight: 1600 })
                    : await new Promise((res, rej) => {
                        const fr = new FileReader();
                        fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(f);
                    });
                chat.cChatBg = url;
                await saveData();
                applyCChatBg();
                openCChatBgPage();
                cToast('聊天背景已设置');
            } catch (e) {
                console.error('[CMode] chat bg failed:', e);
                cToast('背景图片没设置成功');
            }
            try { inp.remove(); } catch (e) { /* ignore */ }
            cBgInput = null;
        });
        inp.click();
    }

    function clearCChatBg() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat || !chat.cChatBg) return;
        delete chat.cChatBg;
        saveData().catch(() => { });
        applyCChatBg();
        openCChatBgPage();
        cToast('已恢复默认背景');
    }

    // ==================== 通讯录：仿参考图（功能入口 + 拼音首字母分组 + 右侧索引） ====================
    const C_PY_BOUND = ['阿', '八', '嚓', '哒', '妸', '发', '旮', '哈', '讥', '咔', '垃', '妈', '拏', '噢', '妑', '七', '呥', '仨', '它', '屲', '夕', '丫', '匝'];
    const C_PY_LETTERS = 'ABCDEFGHJKLMNOPQRSTWXYZ';
    const C_PY_CACHE = {};
    const C_INDEX_ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').concat('#');
    const C_FEATS = [
        { k: 'newfriends', t: '新的朋友', img: 'newfriends.png' },
        { k: 'onlychat', t: '仅聊天的朋友', img: 'onlychat.png' },
        { k: 'groups', t: '群聊', img: 'groups.png' },
        { k: 'tags', t: '标签', img: 'tags.png' },
        { k: 'official', t: '公众号', img: 'official.png' },
        { k: 'service', t: '服务号', img: 'service.png' },
        { k: 'wecom', t: '企业微信联系人', img: 'wecom.png' }
    ];

    function pinyinInitial(name) {
        const s = String(name || '').trim();
        const ch = s.charAt(0);
        if (!ch) return '#';
        if (/[A-Za-z]/.test(ch)) return ch.toUpperCase();
        if (C_PY_CACHE[ch]) return C_PY_CACHE[ch];
        let r = '#';
        const cp = ch.codePointAt(0);
        if (cp >= 0x3400 && cp <= 0x9fff) {
            try {
                let idx = -1;
                for (let i = 0; i < C_PY_BOUND.length; i++) {
                    if (ch.localeCompare(C_PY_BOUND[i], 'zh-CN') >= 0) idx = i; else break;
                }
                if (idx >= 0) r = C_PY_LETTERS.charAt(idx);
            } catch (e) { /* ignore */ }
        }
        C_PY_CACHE[ch] = r;
        return r;
    }

    function cFeatHtml() {
        return '<div class="c-cfeat">' + C_FEATS.map(f =>
            '<button class="c-cfeat-row" data-act="cfeat" data-k="' + f.k + '">' +
            '<span class="c-cfeat-ic"><img src="assets/contacts-icons/' + f.img + '?v=20261218a" alt=""></span>' +
            '<span class="c-cfeat-nm">' + esc(f.t) + '</span></button>'
        ).join('') + '</div>';
    }

    function cContactRow(x) {
        const nm = displayName(x.chat) || '未命名';
        return '<button class="c-crow2 c-crow-ct" data-act="open" data-id="' + esc(x.id) + '" data-type="' + x.type + '">' +
            av2(convAvatar(x), nm, 'xs') + '<span class="c-cnm">' + esc(nm) + '</span></button>';
    }

    function cIdxHtml() {
        let h = '<div class="c-cidx" id="c-cidx">';
        h += '<span class="c-cidx-i c-cidx-search" data-k="search">' + IC.search + '</span>';
        C_INDEX_ALL.forEach(k => { h += '<span class="c-cidx-i" data-k="' + k + '">' + k + '</span>'; });
        h += '</div>';
        return h;
    }

    function jumpCIdx(k) {
        const host = document.getElementById('c-hl');
        if (!host) return;
        if (k === 'search') { host.scrollTop = 0; return; }
        const el = host.querySelector('.c-csec[data-k="' + k + '"]');
        if (!el) return;
        const cutEl = document.querySelector('#c-home-body > .c-search-wrap');
        const cut = cutEl ? cutEl.getBoundingClientRect().bottom - host.getBoundingClientRect().top : 90;
        const top = el.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
        host.scrollTop = Math.max(0, top - cut);
    }

    function cFeatGo(key) {
        if (key === 'newfriends') { openCAddFriend(); return; }
        if (key === 'groups') {
            const gs = convList().filter(x => x.type === 'group');
            openCPage({
                title: '群聊', back: true,
                html: gs.length ? '<div class="c-cgrp-list">' + gs.map(cContactRow).join('') + '</div>' : '<div class="c-none">还没有群聊</div>'
            });
            return;
        }
        const f = C_FEATS.find(x => x.k === key);
        openCPage({ title: f ? f.t : '', back: true, html: '<div class="c-none">暂无内容</div>' });
    }

    function contactsHtml() {
        const all = convList();
        const q = homeQuery.trim().toLowerCase();
        const keep = x => !q || matchQ(x, q);
        const chars = all.filter(x => x.type === 'private' && keep(x));
        if (q) {
            if (!chars.length) return '<div class="c-none">没有找到相关联系人</div>';
            chars.sort((a, b) => (displayName(a.chat) || '').localeCompare(displayName(b.chat) || '', 'zh-CN'));
            return '<div class="c-clist">' + chars.map(cContactRow).join('') + '</div>';
        }
        let html = cFeatHtml();
        if (!chars.length) return html + '<div class="c-none sm">还没有角色</div>';
        const groups = {};
        chars.forEach(x => {
            const k = pinyinInitial(displayName(x.chat) || '');
            (groups[k] || (groups[k] = [])).push(x);
        });
        const order = C_PY_LETTERS.split('').concat('#');
        html += '<div class="c-clist">' + order.filter(k => groups[k] && groups[k].length).map(k => {
            groups[k].sort((a, b) => (displayName(a.chat) || '').localeCompare(displayName(b.chat) || '', 'zh-CN'));
            return '<div class="c-csec" data-k="' + k + '">' + k + '</div>' + groups[k].map(cContactRow).join('');
        }).join('') + '</div>';
        return html;
    }

    function meRow(act, label, ico, tone) {
        return '<button class="c-cell" data-act="go" data-go="' + act + '">' +
            '<span class="c-cico ' + tone + '">' + ico + '</span>' +
            '<span class="c-cnm3">' + esc(label) + '</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button>';
    }

    function wxId() {
        return String(db.myWxId || '').trim() || 'Bubu12OvO';
    }

    // 除「零钱」是 C 自己画的微信页外，其余每一项都是 B 模式同一个动作，点进去的页面完全复用、不重画
    const ME_GO = {
        wallet: { c: () => cWallet() },
        keepsake: { scr: 'keepsake-screen', run: () => { if (window.Keepsake) window.Keepsake.open(); switchScreen('keepsake-screen'); } },
        sticker: { scr: 'sticker-manager-screen', run: () => window.MieStickerManager.open() },
        status: { scr: 'status-bar-manager-screen', run: () => openStatusBarManager() },
        cot: { scr: 'cot-settings-screen', run: () => switchScreen('cot-settings-screen') },
        calendar: { scr: 'calendar-screen', run: () => { window._calReturnScreen = 'more-screen'; switchScreen('calendar-screen'); } },
        profile: {
            scr: 'my-profile-screen', run: () => {
                if (typeof setupMyProfileScreen === 'function') setupMyProfileScreen();
                switchScreen('my-profile-screen');
            }
        },
        workshop: { scr: 'drawing-workshop-screen', run: () => switchScreen('drawing-workshop-screen') },
        calls: { c: () => { if (window.CallMemo) window.CallMemo.open('all'); else if (window.CallRecordsModule) window.CallRecordsModule.open(); } },
        bubble: { modal: 'bubble-library-overlay', run: () => openBubbleLibraryManager() },
        friends: { c: () => setCTab('contacts') }
    };

    function meGo(key) {
        const g = ME_GO[key];
        if (!g) return;
        if (g.c) { g.c(); return; }
        const closed = () => {
            const el = document.getElementById(g.modal || g.scr);
            if (!el) return true;
            return g.modal ? !el.classList.contains('visible') : !el.classList.contains('active');
        };
        cBorrow(g.run, closed, 'me', g.modal || g.scr);
    }

    // C 外壳是铺满全屏的固定层，借 B 那边的页面时得整块藏起来；那边关掉后再放回原来那一栏
    // 借用期间 B 那边的 App 开合动画整块关掉（window.__cFlatOpen）：点一下整页直接出现，返回也不缩回图标
    function cBorrow(open, closed, back, elId, restore) {
        if (borrowTimer) return;
        closeSheets();
        borrowBack = back || 'me';
        borrowClosed = closed;
        borrowElId = elId || null;
        borrowRestore = restore || null;
        borrowArmed = false;
        const app = document.getElementById('c-app');
        if (app) app.classList.add('borrow');
        window.__cFlatOpen = true;
        try { open(); } catch (e) { console.error('[CMode] 借页面失败:', e); }
        // 同步打开的页面这一刻已经挂上 active，先认下来
        borrowArm();
        let ticks = 0;
        borrowTimer = setInterval(() => {
            // 前 600ms 不收：懒加载 APP 是异步打开的，太早查会以为「没开过」
            if (++ticks > 1500 || !isEnabled() || (ticks >= 3 && borrowArmed && borrowClosed())) endBorrow();
        }, 200);
        watchBorrowClose();
    }

    // 确认「借来的页面真开着」之后才开始判定关闭
    function borrowArm() {
        if (borrowArmed || !borrowClosed || borrowClosed()) return false;
        borrowArmed = true;
        return true;
    }

    // 点返回的那一下就收回 C 外壳，不等轮询；否则中间会闪一帧主屏幕
    function watchBorrowClose() {
        if (!window.MutationObserver) return;
        const nodes = Array.prototype.slice.call(document.querySelectorAll('.screen, .modal-overlay, .action-sheet-overlay'));
        // 借的是弹窗这类不属于 .screen 的东西（气泡库），open() 之后才建出来，单独盯住它
        const own = borrowElId ? document.getElementById(borrowElId) : null;
        if (own && nodes.indexOf(own) < 0) nodes.push(own);
        if (!nodes.length) return;
        borrowObs = new MutationObserver(borrowTick);
        nodes.forEach(n => borrowObs.observe(n, { attributes: true, attributeFilter: ['class', 'style'] }));
    }

    function borrowTick() {
        if (!borrowTimer || !borrowClosed) return;
        if (!borrowArmed) { borrowArm(); return; }
        // 没有开合动画垫着，借来的页面一关就必须同帧收回，慢一帧就把主屏幕露出来了
        if (borrowClosed()) endBorrow();
    }

    function endBorrow() {
        if (!borrowTimer) return;
        clearInterval(borrowTimer);
        borrowTimer = null;
        if (borrowObs) { borrowObs.disconnect(); borrowObs = null; }
        borrowClosed = null;
        borrowArmed = false;
        borrowElId = null;
        window.__cFlatOpen = false;
        const app = document.getElementById('c-app');
        if (app) app.classList.remove('borrow');
        const r = borrowRestore;
        borrowRestore = null;
        if (r) {
            try { r(); } catch (e) { console.error('[CMode] 借用返回失败:', e); openCHome(); }
            return;
        }
        openCHome();
        setCTab(borrowBack);
    }

    // C 模式自己的设置页：目前只有「日间 / 夜间」开关，只作用于微信界面
    function cSettingsHtml() {
        const cur = cTheme();
        return '<div class="c-grp">' +
            '<div class="c-cell c-themerow">' +
            '<div class="c-cnm3"><div class="c-themet">主题模式</div>' +
            '<div class="c-themenote">只作用于微信界面</div></div>' +
            '<div class="c-themeseg" id="c-themeseg" role="group" aria-label="主题模式">' +
            '<button type="button" data-act="c-theme" data-v="day" class="' + (cur === 'day' ? 'on' : '') + '">日间</button>' +
            '<button type="button" data-act="c-theme" data-v="night" class="' + (cur === 'night' ? 'on' : '') + '">夜间</button>' +
            '</div></div></div>';
    }

    function meHtml() {
        const me = myInfo();
        const nFr = (db.characters || []).length;
        let html = '<div class="c-mehd"><div class="c-merow" data-act="go" data-go="profile">' + av2(me.avatar, me.name, 'xl') +
            '<div class="c-meinfo"><div class="c-mename">' + esc(me.name) + '</div>' +
            '<div class="c-mewx">微信号：' + esc(wxId()) + '<span class="c-chev">' + IC.chev + '</span></div></div>' +
            '<button class="c-meqr" data-act="go" data-go="profile">' + IC.qr + '</button></div>' +
            '<div class="c-mepills">' +
            '<button class="c-pill" data-act="go" data-go="status"><i>+</i>状态</button>' +
            '<button class="c-pill" data-act="go" data-go="friends"><i>🐣</i>' + nFr + '个朋友' +
            (unreadTotal() ? '<em class="c-pdot"></em>' : '') + '</button></div></div>';
        html += '<div class="c-grp">' +
            meRow('wallet', '零钱', IC.iWallet, 'g') +
            meRow('keepsake', '收藏', IC.iFav, 'b') +
            meRow('sticker', '表情', IC.iStk, 'o') + '</div>';
        html += '<div class="c-grp">' +
            meRow('status', '状态栏', IC.iBar, 't') +
            meRow('cot', '思维链', IC.iCot, 'p') +
            meRow('calendar', '日历', IC.iCal, 'r') +
            meRow('workshop', '绘图工坊', IC.iPal, 'k') +
            meRow('calls', '通话记录', IC.iCall, 'b') +
            meRow('bubble', '气泡库', IC.iBub, 'o') + '</div>';
        html += '<div class="c-grp">' +
            '<button class="c-cell" data-act="mode2"><span class="c-cico n">' + IC.iSwap + '</span>' +
            '<span class="c-cnm3">切换界面</span><span class="c-cval">wechat</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button>' +
            '<button class="c-cell" data-act="csettings"><span class="c-cico n">' + IC.iSet + '</span>' +
            '<span class="c-cnm3">设置</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button></div>';
        html += '<div class="c-mver">微信风界面参考开源项目 purr（MIT License）</div>';
        return html;
    }

    // ==================== 发现（列表页） ====================
    // 第一组只有「朋友圈」一行，点进去才是整页动态；下面那一组是 phone 模式桌面上的 APP，
    // 名字、图标、点进去的页面全都跟桌面那一份一致（模板由 ui.js 挂成 window.__homeAppItems）
    function moFresh() {
        return (db.communityMoments || []).some(m => m.authorType !== 'user' && (m.timestamp || 0) > moSeenTs);
    }

    function latestMoImg() {
        const list = (db.communityMoments || []).slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        for (const m of list) {
            if (m.images && m.images.length) return m.images[0];
        }
        return '';
    }

    // 发现页 APP 行的图标：照用户那张微信「发现」页重画的线稿（24 网格 / 线宽 1.8 / 描边 currentColor）
    // 键是桌面 APP 的 id；桌面上新冒出来的 APP 走下面的通用图标 + 按名字挑色
    const C_APP_IC = {
        'app-chat': ['g', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.2 4.4c-3.7 0-6.7 2.4-6.7 5.5 0 1.8 1 3.3 2.5 4.3l-.7 2.4 2.6-1.3c.7.2 1.5.3 2.3.3 3.7 0 6.7-2.5 6.7-5.5s-3-5.7-6.7-5.7Z"/><path d="M15.4 9.7c2.7.4 4.8 2.2 4.8 4.6 0 1.5-.8 2.8-2.2 3.7l.6 2-2.3-1.2"/><circle cx="8" cy="9.4" r=".95" fill="currentColor" stroke="none"/><circle cx="12.4" cy="9.4" r=".95" fill="currentColor" stroke="none"/></svg>'],
        'app-api': ['pi', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="3.6" width="16.8" height="16.8" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="16.9" cy="7.1" r=".95" fill="currentColor" stroke="none"/></svg>'],
        'app-worldbook': ['b', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7.2C10.3 5.7 7.8 5 4.6 5.2v12.2c3.2-.2 5.7.5 7.4 2 1.7-1.5 4.2-2.2 7.4-2V5.2c-3.2-.2-5.7.5-7.4 2Z"/><path d="M12 7.2v12.2"/></svg>'],
        'app-customize': ['p', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 19.4l1-4L15.9 5.1a2 2 0 0 1 2.8 0l.9.9a2 2 0 0 1 0 2.8L9.3 19.1l-4.7.3Z"/><path d="M14.2 6.8l3 3"/><path d="M4.2 4.2v3.2M2.6 5.8h3.2"/></svg>'],
        'app-tutorial': ['y', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="5.6" width="17.6" height="12.8" rx="2.8"/><path d="M4.2 7.4 12 13.2l7.8-5.8"/></svg>'],
                'app-widget-market': ['k', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="3.4" width="7.2" height="7.2" rx="2.2"/><rect x="13.4" y="3.4" width="7.2" height="7.2" rx="2.2"/><rect x="3.4" y="13.4" width="7.2" height="7.2" rx="2.2"/><circle cx="17" cy="17" r="3.4"/></svg>'],
        'app-reader': ['o', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5.2 6.2a2 2 0 0 1 2-2h11.6v15.6H7.2a2 2 0 0 1-2-2Z"/><path d="M9.2 8.8h6.4M9.2 12.2h6.4"/></svg>'],
        'app-vocab': ['g', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="5.2" width="17.2" height="13.6" rx="2.6"/><path d="M7.4 15.4l2.6-6.6 2.6 6.6"/><path d="M8.5 13.2h3"/><path d="M16.6 8.8v6.6"/></svg>'],
        'app-placeholder': ['y', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="5.6" width="17.6" height="12.8" rx="3"/><path d="M3.2 10.4h12.4a2.4 2.4 0 0 1 0 4.8H3.2"/><circle cx="15.2" cy="12.8" r=".95" fill="currentColor" stroke="none"/></svg>'],
        'app-x': ['d', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l14 14M19 5 5 19" stroke-width="2.2"/></svg>'],
        'app-knowledge': ['b', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.8" y="5.4" width="4.4" height="13.2" rx="1.3"/><rect x="9.4" y="5.4" width="4.4" height="13.2" rx="1.3"/><rect x="15" y="5.4" width="4.4" height="13.2" rx="1.3" transform="rotate(14 17.2 12)"/></svg>'],
        'app-calendar': ['r', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="5.4" width="17.2" height="14.6" rx="2.8"/><path d="M3.4 10h17.2"/><path d="M8 3.6v3.2M16 3.6v3.2"/><circle cx="9" cy="14" r=".95" fill="currentColor" stroke="none"/><circle cx="13.4" cy="14" r=".95" fill="currentColor" stroke="none"/></svg>'],
        'app-shop': ['o', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 8.2h14.8l1 10.4a1.6 1.6 0 0 1-1.6 1.8H5.2a1.6 1.6 0 0 1-1.6-1.8Z"/><path d="M8.8 8.2V6.6a3.2 3.2 0 0 1 6.4 0v1.6"/></svg>'],
        'app-xiaohongshu': ['r', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="3.6" width="16.8" height="16.8" rx="5"/><path d="M12 16.6l-3.3-3.3a2.35 2.35 0 1 1 3.3-3.3 2.35 2.35 0 1 1 3.3 3.3Z"/></svg>'],
        'app-jili': ['b', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="7.6" width="17.2" height="11.8" rx="3.2"/><path d="M7.4 4.6 9.8 7.6M16.6 4.6 14.2 7.6"/><path d="M9.2 11.8v3M14.8 11.8v3"/></svg>'],
        'app-radio': ['r', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.2 17V6.6l7.4-1.6v10"/><circle cx="8" cy="17.2" r="2.2"/><circle cx="15.4" cy="15.2" r="2.2"/></svg>'],
        'app-tongye': ['g', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8.6 4.4h8.2l3 3v9.4a2 2 0 0 1-2 2H8.6a2 2 0 0 1-2-2V6.4a2 2 0 0 1 2-2Z"/><path d="M12.6 18.8v.8a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2v-9.4a2 2 0 0 1 2-2h1"/></svg>'],
        'app-diary': ['p', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6.4" y="4" width="13.6" height="16" rx="2.4"/><path d="M9.6 4v16"/><path d="M12.2 9h5.2M12.2 12.6h5.2"/><path d="M3.6 7.6h2.8M3.6 12h2.8M3.6 16.4h2.8"/></svg>'],
        'app-memory': ['b', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 8.6a1.7 1.7 0 0 1 1.7-1.7h3.3l2 2.2h6.1a1.7 1.7 0 0 1 1.7 1.7v7.3a1.7 1.7 0 0 1-1.7 1.7H6.3a1.7 1.7 0 0 1-1.7-1.7Z"/><path d="M12 11.8l1.1 2.1 2.3.35-1.65 1.6.4 2.3-2.15-1.1-2.15 1.1.4-2.3-1.65-1.6 2.3-.35Z"/></svg>'],
        'app-have-you-eaten': ['k', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 12.6h16.8c0 4-3.8 6.8-8.4 6.8s-8.4-2.8-8.4-6.8Z"/><path d="M13.4 4.6 19.8 9M16.4 4.2l3.4 2.4"/></svg>'],
    };
    const C_APP_TONES = ['g', 'b', 'o', 't', 'p', 'r', 'y', 'k'];
    // 认不出来的 APP：微信那种「圆角方块里一个圆」的通用图标
    const C_APP_DEF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="4.6"/><circle cx="12" cy="12" r="3.4"/></svg>';

    function appIcon(id, name) {
        const e = C_APP_IC[id];
        if (e) return '<span class="c-aico ' + e[0] + '">' + e[1] + '</span>';
        let h = 0; const key = (name || id || 'app');
        for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
        return '<span class="c-aico ' + C_APP_TONES[h % C_APP_TONES.length] + '">' + C_APP_DEF + '</span>';
    }

    // 发现页自己的顺序：常用的排前面，工具类排最后；钱包和小组件不在这页出现
    const C_DISC_FRONT = ['app-chat', 'app-api', 'app-worldbook', 'app-x', 'app-shop', 'app-xiaohongshu', 'app-diary', 'app-jili', 'app-have-you-eaten'];
    const C_DISC_TAIL = ['app-vocab', 'app-knowledge'];
    const C_DISC_HIDE = ['app-placeholder', 'app-widget-market'];

    function discOrder(list) {
        const named = C_DISC_FRONT.concat(C_DISC_TAIL, C_DISC_HIDE);
        const pick = ids => ids.map(id => {
            for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
            return null;
        }).filter(Boolean);
        const rest = list.filter(a => named.indexOf(a.id) < 0);
        return pick(C_DISC_FRONT).concat(rest, pick(C_DISC_TAIL));
    }

    function cApps() {
        const items = window.__homeAppItems;
        if (!items) return [];
        let ids = [];
        (db.homeLayoutPages || []).forEach(p => { ids = ids.concat(p || []); });
        if (!ids.length) ids = Object.keys(items);
        const out = [];
        ids.forEach(id => {
            const html = items[id];
            if (!html) return;
            const nm = html.match(/<span class="app-name">([^<]*)<\/span>/);
            const ic = html.match(/<img src="([^"]*)"/);
            if (!nm || !ic) return;
            const tg = html.match(/data-target="([^"]*)"/);
            out.push({ id: id, target: tg ? tg[1] : '', name: nm[1].trim(), icon: ic[1] });
        });
        return discOrder(out);
    }

    function discRow(attr, ico, label, tail) {
        return '<button class="c-cell"' + attr + '>' + ico +
            '<span class="c-cnm3">' + esc(label) + '</span>' + (tail || '') +
            '<span class="c-chev">' + IC.chev + '</span></button>';
    }

    function discoverHtml() {
        const thumb = latestMoImg();
        const fresh = moFresh();
        let tail = '';
        if (thumb) tail = '<span class="c-dthumb"><img src="' + esc(thumb) + '" alt="" loading="lazy">' +
            (fresh ? '<i class="c-ddot"></i>' : '') + '</span>';
        else if (fresh) tail = '<i class="c-dsolo"></i>';
        const apps = cApps();
        let html = '<div class="c-grp dsc">' +
            discRow(' data-act="moments"', '<span class="c-cico">' + IC.iMo + '</span>', '朋友圈', tail) +
            '</div>';
        html += '<div class="c-grp dsc">' + (apps.length
            ? apps.map(a => discRow(
                ' data-act="app" data-id="' + esc(a.id) + '" data-target="' + esc(a.target) + '"',
                appIcon(a.id, a.name), a.name)).join('')
            : '<div class="c-none sm">桌面还没有 APP</div>') + '</div>';
        return html;
    }

    // B 模式那边是不是还开着某个 APP（开屏动画那 500ms 里桌面页也还挂着 .active，所以要扫全部）
    function bBusy() {
        const on = document.querySelectorAll('.screen.active');
        for (const s of on) { if (s.id !== 'home-screen') return true; }
        return false;
    }

    function appAnchor(id, target) {
        const nodes = document.querySelectorAll('#home-screen .app-icon');
        for (const a of nodes) {
            const host = a.parentElement;
            if (host && host.dataset && host.dataset.id === id) return a;
            if (target && a.getAttribute('data-target') === target) return a;
        }
        return null;
    }

    function cOpenApp(id, target) {
        const a = appAnchor(id, target);
        const open = a ? () => a.click() : (target ? () => switchScreen(target) : null);
        if (!open) { cToast('桌面上找不到这个 APP'); return; }
        cBorrow(open, () => !bBusy(), 'discover');
    }

    // ==================== 朋友圈（发现页里那一行点开的整页） ====================
    function openCMoments() {
        markMomentsSeen();
        openCPage({
            title: '朋友圈', back: true, plain: true, moPage: true,
            okIcon: IC.cam, okDark: true, onOk: () => cComposeMoment(),
            html: momentsHtml()
        });
        renderCHome(true);
    }

    // 动态页开着时改了数据，只刷这一页；否则照旧刷主页
    function refreshMoPage() {
        const body = document.getElementById('c-page-body');
        if (pageCfg && pageCfg.moPage && body) body.innerHTML = momentsHtml();
        else renderCHome(true);
    }

    function moTime(ts) {
        if (!ts) return '';
        return (typeof formatCommunityTime === 'function') ? formatCommunityTime(ts) : fmtTime(ts);
    }

    function momentsHtml() {
        const me = myInfo();
        const list = (db.communityMoments || []).slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        const style = db.wallpaper ? ' style="background-image:url(&quot;' + esc(db.wallpaper) + '&quot;)"' : '';
        let html = '<div class="c-cover"' + style + '><span class="c-cover-name">' + esc(me.name) + '</span><span class="c-cover-avatar">' + av2(me.avatar, me.name, 'xl') + '</span></div>';
        if (!list.length) {
            html += '<div class="c-none"><div class="c-none-t">朋友圈还空着</div></div>';
        } else {
            html += '<div class="c-mlist">' + list.map(moRow).join('') + '</div>';
        }
        return html;
    }

    function moRow(m) {
        const imgs = (m.images || []).map(u => '<img src="' + esc(u) + '" loading="lazy" data-act="zoom" alt="">').join('');
        const likes = m.likes || [];
        const cmts = m.comments || [];
        let html = '<div class="c-mo">' + av2(m.authorAvatar, m.authorName, 'sm') + '<div class="c-mobd">' +
            '<div class="c-monm">' + esc(m.authorName || 'TA') + '</div>';
        if (m.content) html += '<div class="c-motx">' + wxEm(m.content) + '</div>';
        if (imgs) html += '<div class="c-moimgs' + ((m.images || []).length === 1 ? ' solo' : '') + '">' + imgs + '</div>';
        html += '<div class="c-moftr"><span class="c-motm">' + esc(moTime(m.timestamp)) + '</span>' +
            (m.visibility === 'private' ? '<span class="c-movis">' + (m.authorType === 'character' ? '仅你可见' : '仅自己可见') + '</span>' : '') +
            '<button class="c-moact" data-act="mk" data-id="' + esc(m.id) + '" title="更多">' + IC.dots3h + '</button></div>';
        if (likes.length || cmts.length) {
            html += '<div class="c-moeng">';
            if (likes.length) {
                html += '<div class="c-molk">' + IC.heart + '<span>' +
                    esc(likes.map(l => (typeof l === 'string' ? l : (l && l.name) || 'TA')).join('、')) + '</span></div>';
            }
            if (cmts.length) {
                html += '<div class="c-mocm">' + cmts.map(c => '<div><span class="c-mocna">' + esc(c.author || 'TA') +
                    (c.replyTo ? ' 回复 ' + esc(c.replyTo) : '') + '</span>：<span class="c-moctx">' + esc(c.content) + '</span></div>').join('') + '</div>';
            }
            html += '</div>';
        }
        html += '</div></div>';
        return html;
    }

    function momentMenu(anchor, id) {
        const m = (db.communityMoments || []).find(x => x.id === id);
        if (!m) return;
        const liked = (m.likes || []).indexOf(myInfo().name) >= 0;
        const items = [
            { t: liked ? '取消赞' : '赞', f: () => cLike(id) },
            { t: '评论', f: () => cComment(id) }
        ];
        if (m.authorType === 'user') items.push({ t: '删除', f: () => cDelMo(id) });
        openCMenu(anchor, items);
    }

    async function cLike(id) {
        if (typeof toggleCommunityLike === 'function') {
            try { await toggleCommunityLike(id); } catch (e) { console.error('[CMode] like failed:', e); }
        } else {
            const m = (db.communityMoments || []).find(x => x.id === id);
            if (!m) return;
            if (!m.likes) m.likes = [];
            const nm = myInfo().name;
            const i = m.likes.indexOf(nm);
            if (i >= 0) m.likes.splice(i, 1); else m.likes.push(nm);
            await saveData();
        }
        refreshMoPage();
    }

    function cComment(id) {
        openCPage({
            title: '评论',
            back: true, onBack: openCMoments,
            okText: '发送',
            html: '<textarea class="c-pgta tall" id="c-f-t" data-focus placeholder="写下你的评论…"></textarea>',
            onOk: async (body) => {
                const text = (body.querySelector('#c-f-t').value || '').trim();
                if (!text) { cToast('先写点什么吧'); return; }
                const m = (db.communityMoments || []).find(x => x.id === id);
                if (!m) { closeCPage(); return; }
                if (!m.comments) m.comments = [];
                m.comments.push({
                    id: 'cmt_' + Date.now(), author: myInfo().name, content: text,
                    timestamp: Date.now(), replyTo: null
                });
                await saveData();
                openCMoments();
                if (typeof scheduleCharacterReply === 'function') {
                    try { scheduleCharacterReply(m); } catch (e) { /* ignore */ }
                }
            }
        });
    }

    async function cDelMo(id) {
        const arr = db.communityMoments || [];
        const i = arr.findIndex(x => x.id === id);
        if (i < 0) return;
        arr.splice(i, 1);
        try { await saveData(); } catch (e) { /* ignore */ }
        refreshMoPage();
        cToast('已删除');
    }

    function cComposeMoment() {
        pageImg = '';
        openCPage({
            title: '发表动态',
            back: true, onBack: openCMoments,
            okText: '发表',
            html: '<textarea class="c-pgta" id="c-f-t" data-focus placeholder="这一刻的想法…"></textarea>' +
                '<div class="c-picks"><div id="c-f-imgs"></div><button class="c-pickbtn" id="c-f-pick" type="button">' + IC.cam + '</button></div>',
            onOpen: (body) => body.querySelector('#c-f-pick').addEventListener('click', () => pickMomentImage(body)),
            onOk: (body) => cPostMoment(body)
        });
    }

    let moImgInput = null;
    function pickMomentImage(body) {
        if (!moImgInput) {
            moImgInput = document.createElement('input');
            moImgInput.type = 'file';
            moImgInput.accept = 'image/*';
            moImgInput.style.display = 'none';
            document.body.appendChild(moImgInput);
            moImgInput.addEventListener('change', async () => {
                const f = moImgInput.files && moImgInput.files[0];
                moImgInput.value = '';
                if (!f) return;
                try {
                    pageImg = (typeof compressImage === 'function')
                        ? await compressImage(f, { quality: 0.8, maxWidth: 1080, maxHeight: 1080 })
                        : await new Promise((res, rej) => {
                            const fr = new FileReader();
                            fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(f);
                        });
                } catch (e) { pageImg = ''; cToast('图片读不出来'); }
                const box = document.getElementById('c-f-imgs');
                if (box) box.innerHTML = pageImg
                    ? '<span class="c-picked"><img src="' + esc(pageImg) + '" alt=""><button type="button" id="c-f-drop">✕</button></span>' : '';
                const drop = document.getElementById('c-f-drop');
                if (drop) drop.addEventListener('click', () => {
                    pageImg = '';
                    box.innerHTML = '';
                });
            });
        }
        moImgInput.click();
    }

    async function cPostMoment(body) {
        const text = (body.querySelector('#c-f-t').value || '').trim();
        if (!text && !pageImg) { cToast('写点什么或配张图吧'); return; }
        if (!db.communityMoments) db.communityMoments = [];
        const me = myInfo();
        const moment = {
            id: 'cm_' + Date.now(),
            authorType: 'user',
            authorId: 'user',
            authorName: me.name,
            authorAvatar: me.avatar,
            content: text,
            images: pageImg ? [pageImg] : [],
            likes: [],
            comments: [],
            timestamp: Date.now(),
            visibility: 'public',
            partialChars: []
        };
        db.communityMoments.push(moment);
        try { await saveData(); } catch (e) { console.error('[CMode] moment save failed:', e); }
        pageImg = '';
        openCMoments();
        cToast('动态已发布');
        if (typeof scheduleCharacterReactions === 'function') {
            try { scheduleCharacterReactions(moment); } catch (e) { /* ignore */ }
        }
    }

    function openZoom(src) {
        const z = document.getElementById('c-zoom');
        if (!z || !src) return;
        z.querySelector('img').src = src;
        z.classList.add('on');
    }

    // ==================== 页面切换 / 渲染 ====================
    function showCPage(p) {
        cPage = p;
        if (p !== 'chat') {
            if (hold) holdAbort();
            stopDictation();
            stopVoicePlay(document.querySelector('#c-list .c-bub.voice.playing'));
        }
        const cv = document.getElementById('c-cv');
        const hv = document.getElementById('c-hv');
        if (cv) cv.classList.toggle('on', p === 'chat');
        if (hv) hv.classList.toggle('on', p === 'home');
        closeSheets();
        updateOverlay();
    }

    function openCHome() {
        showCPage('home');
        renderCHome(true);
    }

    function setCTab(t) {
        if (!C_TAB_TITLE[t]) return;
        cTab = t;
        renderCHome(true);
    }

    function paintTopBtns() {
        if (homeTop === cTab) return;
        homeTop = cTab;
        const star = document.getElementById('c-star');
        if (star) star.style.display = cTab === 'chats' ? '' : 'none';
        const add = document.getElementById('c-addbtn');
        if (!add) return;
        const role = cTab === 'chats' ? 'add' : (cTab === 'contacts' ? 'friend' : 'none');
        add.style.display = role === 'none' ? 'none' : '';
        if (role === 'add') {
            add.innerHTML = IC.plus;
            add.title = '添加';
        } else if (role === 'friend') {
            add.innerHTML = IC.friendAdd;
            add.title = '添加朋友';
        }
    }

    function renderCHome(force) {
        const body = document.getElementById('c-home-body');
        if (!body) return;
        const hv = document.getElementById('c-hv');
        if (hv) hv.dataset.tab = cTab;
        document.querySelectorAll('#c-hv .c-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === cTab));
        const title = document.getElementById('c-home-title');
        if (title) title.textContent = C_TAB_TITLE[cTab] || '微信';
        paintTopBtns();
        const searchable = (cTab === 'chats' || cTab === 'contacts');
        if (homeTabBuilt !== cTab) {
            homeTabBuilt = cTab;
            body.dataset.tab = cTab;
            body.innerHTML = (searchable ? searchHtml() : '') + (cTab === 'chats' ? decorHtml() : '') + '<div class="c-scroll tab-' + cTab + '" id="c-hl"></div>' + (cTab === 'contacts' ? cIdxHtml() : '');
        }
        const host = document.getElementById('c-hl');
        if (!host) return;
        const html = cTab === 'chats' ? chatsHtml()
            : cTab === 'contacts' ? contactsHtml()
                : cTab === 'discover' ? discoverHtml() : meHtml();
        if (force || html !== homeHtml) {
            homeHtml = html;
            host.innerHTML = html;
        }
        syncTabBadge();
    }

    function markMomentsSeen() {
        let mx = 0;
        (db.communityMoments || []).forEach(m => { if ((m.timestamp || 0) > mx) mx = m.timestamp; });
        moSeenTs = mx || Date.now();
        try { localStorage.setItem('mie_c_mo_seen', String(moSeenTs)); } catch (e) { /* ignore */ }
    }

    function syncTabBadge() {
        const dot = document.getElementById('c-dot-chats');
        if (dot) {
            const n = unreadTotal();
            dot.textContent = n > 99 ? '99+' : String(n);
            dot.style.display = n ? 'flex' : 'none';
        }
        const md = document.getElementById('c-dot-mo');
        if (md) md.style.display = moFresh() ? 'block' : 'none';
    }

    function onHomeClick(e) {
        if (Date.now() - lpAt < 700) return;   // 长按弹菜单后紧跟着的那一下，别当点击
        const el = e.target.closest('[data-act]');
        if (!el) return;
        const act = el.dataset.act;
        try {
            if (act === 'open') openCChat(el.dataset.id, el.dataset.type);
            else if (act === 'mode2') modeMenu(el);
            else if (act === 'csettings') openCPage({ title: '设置', html: cSettingsHtml() });
            else if (act === 'c-theme') setCTheme(el.dataset.v);
            else if (act === 'moments') openCMoments();
            else if (act === 'app') cOpenApp(el.dataset.id, el.dataset.target);
            else if (act === 'go') meGo(el.dataset.go);
            else if (act === 'mk') momentMenu(el, el.dataset.id);
            else if (act === 'zoom') openZoom(el.getAttribute('src'));
            else if (act === 'cfeat') cFeatGo(el.dataset.k);
            else if (act === 'cd-toggle') cdToggle(el.dataset.k);
            else if (act === 'cd-search') openCChatSearch();
            else if (act === 'cd-bg') openCChatBgPage();
            else if (act === 'cd-clear') cdClearHistory();
            else if (act === 'cd-complain') openCPage({ title: '投诉', back: true, chatDetail: true, onBack: openCChatDetail, html: '<div class="c-none">暂无投诉记录</div>' });
            else if (act === 'cd-add') openCGroupCreate();
            else if (act === 'cd-bgpick') pickCChatBg();
            else if (act === 'cd-bgclear') clearCChatBg();
            else if (act === 'cd-jump') cdJumpMsg(el.dataset.mid);
            else if (act === 'cd-profile') openCChatProfile();
            else if (act === 'cdp-msg') cdpBackToChat();
            else if (act === 'cdp-call') cdpStartVoiceCall();
            else if (act === 'rs-fold') rsToggleFold(el);
            else if (act === 'rs-toggle') rsToggleSwitch(el);
            else if (act === 'rs-remark') openCRemarkEditor();
            else if (act === 'rs-perm') openCRolePermPage();
            else if (act === 'rs-perm-toggle') {
                const c = chatOf(currentChatId, currentChatType);
                if (c && el.dataset.k) { c[el.dataset.k] = !c[el.dataset.k]; const sw = el.querySelector('.c-cd-sw'); if (sw) sw.classList.toggle('on', !!c[el.dataset.k]); saveData().catch(() => { }); }
            }
            else if (act === 'rs-recommend') rsRecommendFriend(el);
            else if (act === 'rs-complain') rsOpenComplain();
            else if (act === 'rs-delete') rsDeleteContact();
        } catch (err) { console.error('[CMode] home action failed:', err); }
    }

    function modeMenu(anchor) {
        const cur = urlModeOverride || (typeof db !== 'undefined' && db && db.uiMode) || 'c';
        const tag = (m) => (cur === m ? '（当前）' : '');
        openCMenu(anchor, [
            { t: 'wechat' + tag('c'), f: () => { if (cur !== 'c') setMode('c'); } },
            { t: 'phone' + tag('mie'), f: () => { if (cur !== 'mie') setMode('mie'); } },
            { t: 'Claude风' + tag('a'), f: () => { if (cur !== 'a') setMode('a'); } }
        ]);
    }

    // ==================== 子页面（转账 / 红包 / 发动态 / 评论） ====================
    function openCPage(o) {
        pageCfg = o;
        const body = document.getElementById('c-page-body');
        document.getElementById('c-page-title').textContent = o.title || '';
        document.getElementById('c-page-l').innerHTML = o.back ? IC.back : IC.close;
        const r = document.getElementById('c-page-r');
        if (o.okText || o.okIcon) {
            r.style.display = 'flex';
            if (o.okIcon) r.innerHTML = o.okIcon; else r.textContent = o.okText || '';
        } else r.style.display = 'none';
        r.classList.toggle('dark', !!o.okDark);
        body.innerHTML = o.html || '';
        const page = document.getElementById('c-page');
        page.classList.toggle('plain', !!o.plain);
        page.classList.toggle('c-mopage', !!o.moPage);
        page.classList.toggle('c-chatdetail', !!o.chatDetail);
        page.classList.toggle('c-cdprofile', !!o.profile);
        page.classList.toggle('c-rolesettings', !!o.roleSettings);
        page.classList.add('on');
        if (typeof o.onOpen === 'function') {
            try { o.onOpen(body); } catch (e) { console.error('[CMode] page open failed:', e); }
        }
        const f = body.querySelector('[data-focus]');
        if (f) setTimeout(() => { try { f.focus(); } catch (e) { /* ignore */ } }, 80);
    }

    function closeCPage() {
        const p = document.getElementById('c-page');
        if (p) p.classList.remove('on');
        pageCfg = null;
        pageImg = '';
    }


    // ==================== 打开聊天 ====================
    function openCChat(id, type) {
        currentChatId = id;          // 全局变量（db.js 顶层 var），sendMessage 等都读它
        currentChatType = type;
        const _c0 = chatOf(id, type);
        if (_c0 && window.ChatPat && typeof window.ChatPat.markSeen === 'function') {
            try { window.ChatPat.markSeen(_c0); } catch (e) { /* ignore */ }
        }
        if (typeof openChatRoom === 'function') {
            openChatRoom(id, type);  // 让 B 切到聊天室 → C 覆盖层自动显示
        }
        closeCPage();
        updateCHeader();
        showCPage('chat');
        applyCChatBg();
        scheduleSync(true);
    }

    // ==================== 渲染（purr 的 bubble + render：整列表重建 + 保底滚动） ====================
    function scheduleSync(force) { requestAnimationFrame(() => cSync(force)); }

    let lastSnap = '';
    function cSync(force) {
        const list = document.getElementById('c-list');
        if (!list || cPage !== 'chat' || !appVisible()) return;
        syncStickerBtn();
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { list.innerHTML = ''; return; }
        if (!chat.history) chat.history = [];

        const blockTip = document.getElementById('c-block-tip');
        if (blockTip) {
            if (currentChatType === 'private' && chat.blockedByChar) {
                blockTip.textContent = '你已被 ' + (displayName(chat) || 'TA') + ' 拉黑，消息 TA 收不到';
                blockTip.style.display = 'block';
            } else {
                blockTip.style.display = 'none';
            }
        }

        // 打字指示：B 侧正在生成（点了触发按钮 / B 侧自动回复）→ 显示，否则收起
        if (typeof isGenerating !== 'undefined' && isGenerating) showTyping();
        else hideTyping();

        // 快照去重：数据没变就别重建（已读数 / 红包拆开数变化也要重画）
        const lastMsg = chat.history[chat.history.length - 1];
        const openedPk = chat.history.reduce((n, m) => n + (m.type === 'red-packet' && m.isRevealed ? 1 : 0), 0);
        const snap = chat.id + ':' + chat.history.length + ':' + (lastMsg ? lastMsg.id : '') + ':' + readIds.size + ':' + openedPk;
        if (!force && snap === lastSnap) return;
        lastSnap = snap;

        const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
        let html = '', lastT = 0;
        chat.history.forEach((msg) => {
            const info = displayOf(msg, chat);
            if (info.who === 'hide' || (!info.text && !info.imgs && !info.stk && !info.pk && !info.tr && !info.voice && !info.song && !info.touch && !info.magic)) return;
            if (msg.timestamp - lastT > 5 * 60 * 1000 ||
                new Date(msg.timestamp).toDateString() !== new Date(lastT).toDateString()) {
                html += '<div class="c-time">' + esc(fmtTime(msg.timestamp)) + '</div>';
            }
            lastT = msg.timestamp;

            if (info.who === 'sys') {
                html += '<div class="c-sys">' + esc(info.text) + '</div>';
                return;
            }

            /* 角色思维链：居中折叠条，点开看思考内容 */
            if (info.who === 'thought') {
                html += '<div class="c-thought-row" data-mid="' + esc(msg.id) + '">' +
                    '<details class="c-thought"><summary><span class="c-thought-caret" aria-hidden="true">▸</span><span>Thinking</span></summary>' +
                    '<div class="c-thought-body">' + esc(info.text) + '</div></details></div>';
                return;
            }

            /* 拍一拍：居中灰字一行（我拍了拍TA / TA拍了拍我），后缀里的 [微笑] 微信表情渲染成图 */
            if (info.pat) {
                html += '<div class="c-pat"><span class="c-pat-t">' + wxEm(info.text) + '</span></div>';
                if (window.ChatPat && typeof window.ChatPat.onRender === 'function') {
                    try { window.ChatPat.onRender(msg); } catch (e) { /* ignore */ }
                }
                return;
            }

            /* 触感空间：纯触摸消息（没附带文字）在聊天流中间显示一小行译文 */
            if (info.touch && !info.text) {
                html += '<div class="c-touchline"><i class="tl-ic">👆</i>' +
                    '<span class="tl-txt">' + esc(info.touch.detail || '轻轻摸了摸你') + '</span>' +
                    '<i class="tl-meta">' + info.touch.strokes + '笔 · ' + info.touch.span + 's</i></div>';
                return;
            }

            const me = info.who === 'me';
            let avUrl = '';
            if (me) avUrl = (currentChatType === 'private') ? (chat.myAvatar || '') : ((chat.me && chat.me.avatar) || '');
            else avUrl = (currentChatType === 'private') ? (chat.avatar || '')
                : ((chat.members || []).find(x => x.id === msg.senderId) || {}).avatar || '';
            const avName = me
                ? ((currentChatType === 'private') ? ((chat.myRemarkName || chat.myName) || '我') : ((chat.me && chat.me.nickname) || '我'))
                : (displayName(chat) || '?');
            // 已读回执（purr：我发的普通消息在对方读过之后显示「已读」；红包不显示）
            const readMark = (me && !info.pk && !info.tr && !info.magic && readIds.has(msg.id)) ? '<span class="c-read">已读</span>' : '';

            html += '<div class="c-row' + (me ? ' me' : '') + '" data-mid="' + esc(msg.id) + '">';
            html += '<div class="c-av' + (me ? ' me' : '') + '">' + (avUrl
                ? '<img src="' + esc(avUrl) + '" alt="">'
                : esc(avName.charAt(0))) + '</div>';
            let body = '<div class="c-body">';
            if (!me && info.name) body += '<div class="c-who">' + esc(info.name) + '</div>';
            if (info.magic) {
                body += '<div class="c-mgcard"><div class="mg-card mg-card--' + esc(info.magic.spellId || 'none') + '">' + (window.ChatMagic && typeof window.ChatMagic.cardInnerHtml === 'function' ? window.ChatMagic.cardInnerHtml(info.magic) : esc(info.magic.name || '')) + '</div></div>';
            } else if (info.pk) {
                body += '<div class="c-pk' + (info.pk.opened ? ' opened' : '') + '" data-mid="' + esc(msg.id) + '"><div class="t"><div class="ic"></div><div>' + esc(info.pk.note) + (info.pk.opened ? '<br><small>已领取</small>' : '') + '</div></div><div class="b">红包</div></div>';
            } else if (info.tr) {
                const st = !me ? '待你收款'
                    : (info.tr.state === 'received' ? '已接收' : info.tr.state === 'returned' ? '已退回' : '待收款');
                body += '<div class="c-tr"><div class="t"><div class="coin">¥</div><div>' +
                    '<div class="a">¥' + (Number(info.tr.amount) || 0).toFixed(2) + '</div>' +
                    '<div class="n">' + esc(info.tr.to ? ('给 ' + info.tr.to) : (info.tr.note || '转账')) + '</div></div></div>' +
                    '<div class="b">微信转账 · ' + st + '</div></div>';
            } else if (info.song) {
                body += '<div class="c-song" data-song="' + esc(info.song.id) + '" role="button">' +
                    '<div class="c-song-ic">' + (window.HaimianSongIcon || '♪') + '</div>' +
                    '<div class="c-song-info"><div class="c-song-title">' + esc(info.song.title) + '</div>' +
                    '<div class="c-song-sub">AI 翻唱 · 点按播放</div></div>' +
                    '<div class="c-song-play"></div></div>';
            } else if (info.voice) {
                const wd = Math.min(210, 84 + info.voice.duration * 12);
                body += '<div class="c-bub voice" data-mid="' + esc(msg.id) + '" style="width:' + wd + 'px">' +
                    '<span class="vdur">' + info.voice.duration + '"</span>' +
                    '<span class="vic">' + IC.wavePlain + '</span></div>';
            } else if (info.stk) {
                body += '<div class="c-bub stk"><img src="' + esc(info.stk) + '" alt="表情包"></div>';
            } else if (info.imgs) {
                // 多张（≥3）用 chat-photo-stack 叠成一摞：可左右拨、展开/收起；1~2 张仍走原样平铺
                if (info.imgs.length >= 3 && typeof createPhotoStack === 'function') {
                    body += '<div class="c-photo-stack" data-mid="' + esc(msg.id) + '"></div>';
                } else {
                    info.imgs.forEach(u => { body += '<div class="c-bub img"><img src="' + esc(u) + '" loading="lazy" alt=""></div>'; });
                }
            } else if (info.touch) {
                /* 触感空间：👆 徽章（点开看译文）+ 剩余文字 */
                body += '<div class="c-bub touch' + (me ? ' me' : '') + '">' +
                    '<span class="ts-chip" data-ts-detail="' + esc(info.touch.detail) + '">👆 ' + info.touch.strokes +
                    '<i>' + info.touch.span + 's</i></span>';
                if (info.text) body += '<div class="ts-rest">' + cRichText(info.text) + '</div>';
                body += '</div>';
            } else {
                body += '<div class="c-bub">' + cRichText(info.text) + '</div>';
            }
            body += '</div>';
            html += body;
            html += readMark;
            html += '</div>';
            /* 拉黑关系成立后：发出的消息在气泡下方挂一行灰色小字 */
            if (me && currentChatType === 'private' && (chat.blockedByMe || chat.blockedByChar)
                && (Number(msg.timestamp) || 0) >= (Number(chat.blockedAt || chat.blockedByCharAt) || 0)) {
                msg.rejected = true;
            }
            if (msg.rejected) {
                html += '<div class="c-reject">消息已发出，但被对方拒收了</div>';
            }
        });
        list.innerHTML = html;
        // 多图折叠：把占位容器初始化成 chat-photo-stack；展开状态按消息 id 记住，列表重建后恢复
        if (typeof createPhotoStack === 'function') {
            Array.prototype.slice.call(list.querySelectorAll('.c-photo-stack')).forEach(function (host) {
                const mid = host.dataset.mid;
                const msg = chat.history.find(function (m) { return m.id === mid; });
                if (!msg || !Array.isArray(msg.parts)) return;
                const images = msg.parts.filter(function (p) { return p.type === 'image' && p.data; })
                    .map(function (p) { return { src: p.data, alt: '' }; });
                if (images.length < 3) return;
                const me = msg.role === 'user';
                const stack = createPhotoStack(host, {
                    images: images,
                    side: me ? 'right' : 'left',
                    minCount: 3,
                    onPhotoClick: function (i, image, ev) {
                        if (ev && ev.stopPropagation) ev.stopPropagation();
                        openZoom(image.src);
                    },
                    onToggle: function (isOpen) {
                        if (isOpen) expandedStacks.add(mid); else expandedStacks.delete(mid);
                        setTimeout(function () { list.scrollTop = list.scrollHeight; }, 60);
                    }
                });
                if (expandedStacks.has(mid)) stack.open();
            });
        }
        // 表情回应 / 贴贴纸：整列表重建后把已贴的内容挂回去（B 模式由 chat_render 负责，C 模式这里补上）
        if (typeof buildReactionRow === 'function' && typeof buildStickerRow === 'function' && typeof csStickerHostOf === 'function') {
            chat.history.forEach((msg) => {
                if (!msg.reactions && !msg.stickers) return;
                const row = list.querySelector(`.c-row[data-mid="${msg.id}"]`);
                if (!row) return;
                if (msg.reactions && msg.reactions.length) row.appendChild(buildReactionRow(msg, chat));
                if (msg.stickers && msg.stickers.length) {
                    const host = csStickerHostOf(row);
                    if (host) host.appendChild(buildStickerRow(msg, chat));
                }
            });
        }
        if (atBottom) list.scrollTop = list.scrollHeight;
    }

    // ==================== 输入中提示 ====================
    let typingTimer = null;
    function showTyping() {
        const t = document.getElementById('c-typing');
        const s = document.getElementById('c-state');
        if (t) t.classList.add('on');
        if (s) s.textContent = '对方正在输入…';
        clearTimeout(typingTimer);
        typingTimer = setTimeout(hideTyping, 90000);
    }
    function hideTyping() {
        const t = document.getElementById('c-typing');
        const s = document.getElementById('c-state');
        if (t) t.classList.remove('on');
        if (s) s.textContent = '';
        clearTimeout(typingTimer);
    }

    // ==================== 发送（走 B 的 sendMessage） ====================
    function cSend() {
        const box = document.getElementById('c-inp');
        const text = cInpText().trim();
        // 触感空间：攒着的触摸译文排在正文前面（只有触摸没打字也允许发）
        const touch = (window.TouchSpaceMIE && window.TouchSpaceMIE.takeForSending()) || '';
        if (!text && !touch) return;
        stopDictation();
        if (typeof window.sendMessage !== 'function' || typeof messageInput === 'undefined') return;
        // B 正在生成时直接拦下：sendMessage 会静默丢弃，字不能丢
        if (typeof isGenerating !== 'undefined' && isGenerating) {
            if (typeof showToast === 'function') showToast('对方正在回复，等一下再发');
            return;
        }
        cInpClear();
        box.style.height = '40px';
        syncSendBtn();
        unhideConv(chatOf(currentChatId, currentChatType));
        messageInput.value = touch ? (touch + (text ? '\n' + text : '')) : text;
        try {
            window.sendMessage();
        } catch (e) {
            console.error('[CMode] send failed:', e);
        }
    }

    // ==================== 触发回复（手动：与 B 的「获取回复」按钮同一链路） ====================
    // 拍一拍：双击角色头像触发（仅 WECHAT 模式）
    function doCPat() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (window.ChatPat && typeof window.ChatPat.patByMe === 'function') {
            window.ChatPat.patByMe(chat);
        } else {
            const pnm = displayName(chat) || 'TA';
            const psfx = String(chat.patSuffix || '');
            if (!Array.isArray(chat.history)) chat.history = [];
            chat.history.push({
                id: 'msg_' + Date.now() + '_' + Math.random(),
                role: 'user',
                content: '[system-display:我拍了拍' + pnm + psfx + ']',
                timestamp: Date.now(),
                isContextDisabled: true,
                pat: { by: 'me', suffix: psfx }
            });
            chat.pendingTriggerInject = (chat.pendingTriggerInject || []).concat('【拍一拍】对方刚刚拍了拍你。');
            try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        }
        scheduleSync(true);
        setTimeout(function () {
            try { const l = document.getElementById('c-list'); if (l) l.scrollTop = l.scrollHeight; } catch (e) { /* ignore */ }
        }, 60);
        if (typeof getAiReply === 'function' && !(typeof isGenerating !== 'undefined' && isGenerating)) {
            showTyping();
            try { getAiReply(currentChatId, currentChatType, false); } catch (e) { hideTyping(); }
        }
    }

    function cTrigger() {
        if (typeof getAiReply !== 'function') return;
        if (typeof isGenerating !== 'undefined' && isGenerating) return;
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (!chat.history || !chat.history.length) {
            if (typeof showToast === 'function') showToast('先说点什么吧');
            return;
        }
        showTyping();
        try {
            getAiReply(currentChatId, currentChatType, false);
        } catch (e) {
            console.error('[CMode] trigger failed:', e);
            hideTyping();
        }
    }

    // ==================== 红包（purr 样子 + B 的钱包结算） ====================
    function openPk(msg) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const chatName = displayName(chat) || 'TA';
        const modal = document.getElementById('c-m-pk');
        const bal0 = (window.Wallet && Wallet.balance) ? Wallet.balance() : 0;
        // 自己发出去的红包：只看发放结果，不再领
        if (msg.role === 'user') {
            document.getElementById('c-pkfrom').textContent = '我发出的红包';
            document.getElementById('c-pknote').textContent = msg.remark || '恭喜发财';
            document.getElementById('c-pkamt').textContent = '¥' + Number(msg.totalAmount || 0).toFixed(2);
            document.getElementById('c-pkbal').textContent = '零钱余额 ¥' + Number(bal0 || 0).toFixed(2);
            modal.classList.add('on');
            return;
        }
        let amount, balance, openedNow = false;
        if (msg.isRevealed || !Array.isArray(msg.pool) || !msg.pool.length) {
            // 已拆过 / 已被 B 侧结算：展示领取结果
            amount = (msg.distributions && msg.distributions['user_me']) || 0;
            balance = (window.Wallet && Wallet.balance) ? Wallet.balance() : 0;
        } else {
            amount = msg.pool.splice(Math.floor(Math.random() * msg.pool.length), 1)[0];
            if (!msg.distributions) msg.distributions = {};
            msg.distributions['user_me'] = amount;
            msg.isRevealed = true;
            openedNow = true;
            if (window.Wallet && Wallet.income) {
                Wallet.income(amount, { type: 'redpacket_in', title: '收到红包', subtitle: `来自 ${chatName} 的红包` });
            }
            balance = (window.Wallet && Wallet.balance) ? Wallet.balance() : 0;
            saveData().then(() => scheduleSync()).catch(() => scheduleSync());
        }
        document.getElementById('c-pkfrom').textContent = chatName + '的红包';
        document.getElementById('c-pknote').textContent = msg.remark || '恭喜发财';
        document.getElementById('c-pkamt').textContent = '¥' + Number(amount || 0).toFixed(2);
        document.getElementById('c-pkbal').textContent = openedNow
            ? ('已存入零钱，余额 ¥' + Number(balance || 0).toFixed(2))
            : ('已领取 · 零钱余额 ¥' + Number(balance || 0).toFixed(2));
        modal.classList.add('on');
    }

    // ==================== 钩子：B 的渲染函数 → 同步 C 界面 ====================
    function setupHooks() {
        // 清洗脏消息：空 parts 数组会让 B 的渲染器崩掉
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
                    if (document.body.classList.contains('c-mode')) {
                        unhideConv(chatOf(targetChatId, targetChatType));
                        if (targetChatId === currentChatId && targetChatType === currentChatType) {
                            // AI 回复落地 → 之前的消息标记已读（purr 的已读语义）
                            if (message && message.role === 'assistant') markAllRead(chatOf(targetChatId, targetChatType));
                            scheduleSync();
                        }
                    }
                } catch (e) { /* ignore */ }
                return r;
            };
        }
        if (typeof window.renderMessages === 'function') {
            const _render = window.renderMessages;
            window.renderMessages = function () {
                let r;
                try {
                    r = _render.apply(this, arguments);
                } catch (e) {
                    console.warn('[CMode] renderMessages error:', e && e.message);
                    scheduleSync();
                    return r;
                }
                try {
                    if (document.body.classList.contains('c-mode')) scheduleSync();
                } catch (e) { /* ignore */ }
                return r;
            };
        }
        if (typeof window.openChatRoom === 'function') {
            const _open = window.openChatRoom;
            window.openChatRoom = function (chatId, type) {
                try { sanitizeHistory(chatOf(chatId, type)); } catch (e) { /* ignore */ }
                const r = _open.apply(this, arguments);
                try {
                    if (document.body.classList.contains('c-mode')) {
                        currentChatId = chatId;
                        currentChatType = type;
                        const _c1 = chatOf(chatId, type);
                        if (_c1 && window.ChatPat && typeof window.ChatPat.markSeen === 'function') {
                            try { window.ChatPat.markSeen(_c1); } catch (e) { /* ignore */ }
                        }
                        updateCHeader();
                        closeSheets();   // 换会话先收起底部面板
                        scheduleSync(true);
                    }
                } catch (e) { /* ignore */ }
                return r;
            };
        }
    }

    // ==================== 覆盖层可见性：跟随 chat-room-screen ====================
    function appVisible() {
        if (borrowTimer) return false;          // 正看着 B 那边借来的页面
        // C 模式里 C 自己就是整个界面外壳：只要启用着 C，就始终由 C 盖在 B 上面，
        // 不再跟随 B 的 chat-room-screen 是否 active（B 被别的操作切到别的 screen 时，以前会露出 phone 页面）
        if (!isEnabled()) return false;
        return true;
    }
    function updateOverlay() {
        const app = document.getElementById('c-app');
        if (!app) return;
        const on = isEnabled() && appVisible();
        /* zk12：签名去重斩断 observer 反馈环——setupScreenWatcher 监听全文档 class 变化，
           renderCHome 重建列表又改 class，无守卫时会无限互喂（主线程被永久占满） */
        const sig = (on ? 1 : 0) + ':' + cPage;
        if (sig === updateOverlay._last) return;
        updateOverlay._last = sig;
        app.classList.toggle('on', on);
        document.body.classList.toggle('c-chat-on', on);
        if (on) {
            applyCTheme();
            if (cPage === 'home') renderCHome();
            else scheduleSync();
            updateCHeader();
        }
    }
    function setupScreenWatcher() {
        new MutationObserver(() => updateOverlay()).observe(document.body, {
            attributes: true, attributeFilter: ['class'], subtree: true
        });
    }

    // ==================== 启动入口 ====================
    function killSplash() {
        try {
            if (window.mieSplash && typeof window.mieSplash.dismiss === 'function') window.mieSplash.dismiss();
        } catch (e) { /* ignore */ }
        const leftover = document.getElementById('mist-splash-overlay');
        if (leftover) leftover.remove();
    }

    let pollTimer = null;
    function startPoll() {
        if (pollTimer) return;
        // purr 的 1.5s 轮询：覆盖层可见时轻量同步（生成状态 / 已读 / 新消息兜底）
        pollTimer = setInterval(() => {
            if (!document.body.classList.contains('c-mode')) return;
            if (!appVisible()) return;
            if (cPage === 'home') {
                // 子页面（转账/发动态）打开时不要重绘背后的列表
                const pg = document.getElementById('c-page');
                if (pg && pg.classList.contains('on')) return;
                renderCHome();
            } else {
                cSync();
            }
        }, 1500);
    }

    function init() {
        if (!isEnabled()) return;
        mirrorMode('c');
        document.body.classList.add('c-mode');
        killSplash();
        setTimeout(killSplash, 1200);   // 兜底：万一开屏是延迟挂载的
        setupHooks();
        setupScreenWatcher();
        buildCApp();
        startPoll();
        syncSendBtn();
        // 启动先落主页（微信栏 = 会话列表），点某一条才进全屏聊天页
        setTimeout(() => {
            try {
                openCHome();
            } catch (e) {
                console.error('[CMode] home open failed:', e);
            }
        }, 60);
    }

    window.CMode = {
        isEnabled, setMode, init, openCHome, showCPage, setCTab, cTrigger, hideTyping,
        get cTheme() { return cTheme(); },
        setCTheme,
        get currentChatId() { return currentChatId; },
        // null = C 界面没开，未读归 B 管；true/false = 用户此刻是否正盯着这个对话
        isViewingChat(id) {
            if (!isEnabled()) return null;
            return cPage === 'chat' && currentChatId === id && appVisible();
        },
    };
})();
