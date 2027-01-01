// --- C 模式：purr 微信风聊天页（js/modules/c_mode.js） ---
// 界面样式与交互参考开源项目 purr（https://github.com/2005selene2005-a11y/purr，MIT License）
// 页面外观与 purr 一致：聊天/朋友圈双 tab、☺表情面板、＋功能面板、红包拆开弹窗、已读回执。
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
        // 切换模式不弹底部提示（直接刷新）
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

    // 状态栏正文在微信里只用于更新顶部状态栏，绝不能漏成聊天气泡：
    // 优先按消息自带正则/当前预设正则剥离，再用心声 JSON 兜底（兼容【心声】前缀、被截断、正则未命中）。
    function cStripStatusText(text, msg, chat) {
        let t = String(text == null ? '' : text);
        if (!t || !chat || !chat.statusPanel || !chat.statusPanel.enabled) return t;
        const apply = (rawPat) => {
            if (!rawPat) return;
            let pattern = String(rawPat);
            let flags = 'gs';
            const mm = pattern.match(/^\/(.*?)\/([a-z]*)$/);
            if (mm) {
                pattern = mm[1];
                flags = mm[2] || 'gs';
            }
            if (!flags.includes('g')) flags += 'g';
            if (!flags.includes('s')) flags += 's';
            try { t = t.replace(new RegExp(pattern, flags), ''); } catch (e) { /* ignore */ }
        };
        apply(msg && msg.statusSnapshot && msg.statusSnapshot.regex);
        const cfg = (typeof getStatusConfig === 'function') ? getStatusConfig(chat) : null;
        apply(cfg && cfg.regexPattern);
        const xs = t.match(/\{\s*["']?t["']?\s*:\s*["']xinsheng["']/);
        if (xs && xs.index !== undefined) {
            t = t.slice(0, xs.index)
                .replace(/```(?:json)?\s*$/i, '')
                .replace(/【[^】]{1,16}】\s*$/, '')
                .trim();
        }
        if (t && /^(?:```(?:json)?\s*)?(?:【[^】]{1,16}】|心声|状态栏?)(?:\s*```)?$/i.test(t.trim())) t = '';
        return t;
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
    // 角色发来的照片：没出图时和 B 模式一样先显示默认占位图，出图后再换真图（不把描述当文字气泡）
    const C_PV_DEFAULT_PHOTO = 'https://i.postimg.cc/1tH6ds9g/1752301200490.jpg';
    const C_PV_DEFAULT_PHOTO_ME = 'https://i.postimg.cc/L8NFrBrW/1752307494497.jpg';
    const cGenPhotoCache = new Map();
    const cGenPhotoPending = new Set();
    function cGenPhotoKey(msg) { return String(msg && msg.id || '') + ':' + String(msg && msg.genPhotoId || ''); }
    function cResolveGenPhoto(msg) {
        if (!msg || !msg.genPhotoId || msg.role === 'user') return;
        if (!window.dexieDB || !dexieDB.characterPhotos) return;
        const key = cGenPhotoKey(msg);
        if (cGenPhotoCache.has(key) || cGenPhotoPending.has(key)) return;
        cGenPhotoPending.add(key);
        dexieDB.characterPhotos.get(Number(msg.genPhotoId)).then(function (photo) {
            cGenPhotoPending.delete(key);
            if (photo && photo.image) {
                const raw = String(photo.image);
                cGenPhotoCache.set(key, /^data:/i.test(raw) ? raw : 'data:image/png;base64,' + raw);
                try { scheduleSync(true); } catch (e) { /* ignore */ }
                return;
            }
            // 照片已被清理/删除：标记消息为「图片已清理」，不再显示默认网图
            delete msg.genPhotoId;
            msg.genPhotoCleared = true;
            try { scheduleSync(true); } catch (e) { /* ignore */ }
            try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        }).catch(function () { cGenPhotoPending.delete(key); });
    }

    // 通话时长 → 微信气泡里的 mm:ss（历史记录里是「10分36秒」「36秒」等写法）
    function cCallDurationText(s) {
        let t = String(s == null ? '' : s).replace(/\s+/g, '').trim();
        if (!t) return '00:00';
        let sec = -1, mm;
        if ((mm = t.match(/^(?:(\d+)分(?:钟)?)?(\d+)秒$/))) sec = (parseInt(mm[1] || '0', 10) || 0) * 60 + (parseInt(mm[2], 10) || 0);
        else if ((mm = t.match(/^(\d+):(\d{1,2})$/))) sec = (parseInt(mm[1], 10) || 0) * 60 + (parseInt(mm[2], 10) || 0);
        else if (/^\d+$/.test(t)) sec = parseInt(t, 10) || 0;
        if (sec < 0) return t;
        const m = Math.floor(sec / 60), r = sec % 60;
        return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }

    // 被撤回消息的原文：优先用 originalContent，兼容旧数据里包着的 [xxx的消息：…] / 语音壳
    function cRecallOriginal(t) {
        t = String(t == null ? '' : t).trim();
        const wm = t.match(/^\s*\[(.+?)的消息[：:]([\s\S]+)\]\s*$/);
        if (wm) t = wm[2].trim();
        const vm = t.match(/^\s*\[(?:.+?)的语音[：:]([\s\S]+?)\]\s*$/);
        if (vm) t = vm[1].trim();
        const pm = t.match(/^\s*\[(?:.+?)发来的(?:照片\/视频|照片|视频)[：:]([\s\S]+?)\]\s*$/);
        if (pm) t = '[图片]';
        if (IMG_URL_RE.test(t) || /^data:(?:image|audio)\//i.test(t)) return /^data:audio\//i.test(t) ? '[语音]' : '[图片]';
        if (t.length > 400 && /^[A-Za-z0-9+/=\s]+$/.test(t)) return '[图片]';
        return t;
    }

    // 双语聊天模式：把「外语原文「中文翻译」」拆成气泡正文（只放外语）＋译文（长按翻译时直接用，不再调接口）
    function cSplitBilingualText(text) {
        const s = String(text == null ? '' : text);
        const valid = (foreign, trans) => {
            if (!foreign || !trans) return false;
            if (!/[\u3400-\u9fff]/.test(trans)) return false;   // 括号里得有中文才当译文
            return /[\u3040-\u30ff\uac00-\ud7afA-Za-z\u0400-\u04ff\u0e00-\u0e7f\u0600-\u06ff]/.test(foreign); // 正文得是外语
        };
        const lastCloseBracket = s.lastIndexOf('」');
        if (lastCloseBracket > -1) {
            const lastOpenBracket = s.lastIndexOf('「', lastCloseBracket);
            if (lastOpenBracket > -1) {
                const trans = s.substring(lastOpenBracket + 1, lastCloseBracket).trim();
                const foreign = s.substring(0, lastOpenBracket).trim();
                if (valid(foreign, trans)) return { foreign, translation: trans };
            }
        }
        const lastCloseParen = Math.max(s.lastIndexOf(')'), s.lastIndexOf('）'));
        if (lastCloseParen > -1) {
            const lastOpenParen = Math.max(
                s.lastIndexOf('(', lastCloseParen),
                s.lastIndexOf('（', lastCloseParen)
            );
            if (lastOpenParen > -1) {
                const trans = s.substring(lastOpenParen + 1, lastCloseParen).trim();
                const foreign = s.substring(0, lastOpenParen).trim();
                if (valid(foreign, trans)) return { foreign, translation: trans };
            }
        }
        return null;
    }

    // 消息解析（参照 a_mode 的 displayOf）→ { who: 'me'|'ai'|'sys'|'hide', text, imgs?, stk?, pk?, name? }
    function displayOf(msg, chat) {
        chat = chat || chatOf(currentChatId, currentChatType);
        const raw = String(msg.content == null ? '' : msg.content);
        // 养崽小螃蟹在聊天里的插话：正常显示在左侧，头像用当时的小螃蟹形象（无框）
        if (msg.isNurseryPet) {
            return { who: 'ai', text: raw, nurseryPet: { art: msg.petArt || '', name: msg.petName || '小团子' } };
        }
        if (msg.role === 'system') {
            const sm = raw.match(/\[system-display:([\s\S]+?)\]/);
            return { who: 'sys', text: sm ? sm[1].trim() : cleanText(raw) };
        }
        // 状态栏更新消息整条隐藏（只留顶部状态栏，不显示成气泡）
        if (msg.isStatusUpdate) return { who: 'hide', text: '' };
        // 微信（wechat）模式不显示思维链：思考消息一律隐藏（思维链只在 phone / Claude 模式里显示）
        if (msg.isThinking || /^\s*<(?:thinking|think)>/i.test(raw)) {
            return { who: 'hide', text: '' };
        }
        if (msg.isWithdrawn || /^\s*\[[\s\S]*?撤回了一条消息[：:][\s\S]*\]\s*$/.test(raw)) {
            const rw = raw.match(/^\s*\[[\s\S]*?撤回了一条消息[：:]([\s\S]*)\]\s*$/);
            const orig = cRecallOriginal(msg.originalContent || (rw ? rw[1] : ''));
            const mine = msg.role === 'user';
            let nm = '';
            if (!mine) {
                let mem = null;
                if (chat && chat.members && msg.senderId) mem = (chat.members.find(x => x.id === msg.senderId) || null);
                nm = mem ? (mem.groupNickname || mem.realName || mem.name || '') : displayName(chat);
                nm = String(nm || '').trim();
            }
            return {
                who: 'sys',
                text: mine ? '你撤回了一条消息' : (nm ? '"' + nm + '" 撤回了一条消息' : '对方撤回了一条消息'),
                recall: { by: mine ? 'me' : 'ai', original: orig }
            };
        }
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
        // 小纸条：显示成纸团气泡（点开摊开看字），正文不外露
        if (msg.isNote && msg.note && msg.note.text) {
            return { who: msg.role === 'user' ? 'me' : 'ai', text: '', note: msg.note };
        }
        // 小小魔法：魔法卡（谁对谁施了魔法）→ 渲染成魔法卡，不走普通气泡
        if (msg.isMagicCard && msg.magicCard) return { who: msg.role === 'user' ? 'me' : 'ai', text: '', magic: msg.magicCard };
        if (msg.isCardDeck && msg.deck) return { who: msg.role === 'user' ? 'me' : 'ai', text: '', cardDeck: msg.deck };
        if (msg.isCardDraw && Array.isArray(msg.draws) && msg.draws.length) return { who: msg.role === 'user' ? 'me' : 'ai', text: '', cardDraw: msg.draws };
        // 拍一拍（仅 WECHAT 模式）：我拍了拍TA / TA拍了拍我
        if (msg.pat && msg.pat.by) {
            const pnm = displayName(chat) || 'TA';
            const psfx = String(msg.pat.suffix == null ? '' : msg.pat.suffix);
            return { who: 'pat', text: msg.pat.by === 'me' ? ('我拍了拍' + pnm + psfx) : (pnm + '拍了拍我' + psfx), pat: { by: msg.pat.by } };
        }
        if ((m = raw.match(/\[system-display:([\s\S]+?)\]/))) return { who: 'sys', text: m[1].trim() };
        // 通话记录：微信式白气泡（摄像机线稿图标 + 「通话时长 mm:ss」）
        if ((m = raw.match(/\[(视频|语音)通话记录[：:](.*?)[；;](.*?)[；;](.*?)\]/)))
            return {
                who: msg.role === 'user' ? 'me' : 'ai', text: '',
                call: { type: m[1], duration: cCallDurationText(m[3]) }
            };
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
        // 群头衔仅 PHONE/普通模式使用，C 模式不展示这类历史事件
        if (/^\[群主给[^\]]+?设置了群头衔[：:][^\]]+?\]\s*$/.test(raw) || /^\[群主撤下了[^\]]+?的群头衔\]\s*$/.test(raw))
            return { who: 'hide', text: '' };
        // 角色更新状态：和 A/B 一致，只更新状态，不显示成普通聊天气泡
        if ((m = raw.match(/[\[【]\s*([^\[\]【】\r\n:：]{0,30}?)\s*更新状态为\s*[：:]\s*([^\[\]【】]{0,60}?)[\]】]/))) {
            const stVal = (chat && typeof parseChatStatusUpdate === 'function') ? parseChatStatusUpdate(raw, chat) : '';
            if (chat && stVal) chat.status = stVal;
            return (chat && chat.showStatusUpdateMsg)
                ? { who: 'sys', text: String(m[1]).trim() + ' 更新状态为：' + String(m[2]).trim() }
                : { who: 'hide', text: '' };
        }
        if (C_INVISIBLE_RE.test(raw)) return { who: 'hide', text: '' };

        // 群投票 / 群接龙卡片
        if (msg.type === 'group-poll' && msg.poll) {
            return { who: msg.role === 'user' ? 'me' : 'ai', text: '', activity: msg };
        }
        if (msg.type === 'group-solitaire' && msg.solitaire) {
            return { who: msg.role === 'user' ? 'me' : 'ai', text: '', activity: msg };
        }

        // 角色点外卖 / 下单：[A为B下单了：配送方式|金额|商品清单] → 渲染外卖卡片（不显示原始指令）
        if ((m = raw.match(/\[(.*?)为(.*?)下单了[：:](.*?)\|(.*?)\|(.*?)\]/))) {
            const ocData = window.ShopOrderCard && window.ShopOrderCard.parse(raw, msg);
            if (ocData) return { who: msg.role === 'user' ? 'me' : 'ai', text: '', orderCard: ocData };
        }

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

        // 照片/视频：带图片地址直接显示图片；只有画面描述/相册照片名时按 B 模式显示照片卡
        // （已有生成图用真图，相册同名照片用相册图，否则用默认照片图，绝不把描述漏成文字气泡）
        if ((m = raw.match(/\[(?:.+?)发来的(?:照片\/视频|照片|视频)[：:]([\s\S]+?)\]/))) {
            const pvDesc = String(m[1]).trim();
            const who = msg.role === 'user' ? 'me' : 'ai';
            const urls = pvDesc.split(/[\s,，]+/).map(function (s) { return s.trim(); }).filter(function (s) { return IMG_URL_RE.test(s); });
            if (urls.length) return { who, text: '', imgs: urls };
            if (who === 'ai' && chat && chat.useRealGallery && Array.isArray(chat.gallery)) {
                const gi = chat.gallery.find(function (item) { return item && item.name === pvDesc; });
                if (gi && gi.url) return { who, text: '', imgs: [gi.url] };
            }
            if (who === 'ai' && msg.genPhotoCleared) return { who, text: '[图片已清理]' };
            if (who === 'ai' && msg.genPhotoId) cResolveGenPhoto(msg);
            const genSrc = (who === 'ai' && msg.genPhotoId) ? cGenPhotoCache.get(cGenPhotoKey(msg)) : '';
            return { who, text: '', imgs: [genSrc || (who === 'me' ? C_PV_DEFAULT_PHOTO_ME : C_PV_DEFAULT_PHOTO)] };
        }

        // 歌曲（海绵音乐翻唱成品）：[xxx唱的歌：歌名；id=song_xxx] → 音乐卡片
        if ((m = raw.match(/\[(.+?)唱的歌[：:]([^；;\]]+?)[；;]\s*id=([\w-]+)\s*\]/))) {
            return { who: msg.role === 'user' ? 'me' : 'ai', text: '', song: { id: m[3], title: m[2].trim() } };
        }

        // 语音：有真实录音就放录音，没有（角色写的）就把文字念出来
        if (msg.voiceAudio) {
            const vm = raw.match(/\[(?:.+?)的语音[：:]([\s\S]+?)\]/);
            return {
                who: msg.role === 'user' ? 'me' : 'ai', text: '',
                voice: {
                    data: msg.voiceAudio.data || '',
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
        // 历史/异常状态栏消息兜底：剥掉状态 JSON 后没有正文就整条隐藏
        if (chat && chat.statusPanel && chat.statusPanel.enabled) {
            text = cStripStatusText(text, msg, chat);
            if (!text) return { who: 'hide', text: '' };
        }
        // 开屏语指令不显示在聊天流里
        text = text.replace(/\[.*?更新开屏语[:：][\s\S]*?\]/g, '').trim();
        let name = '';
        if (chat && (chat.members || chat.formerMembers) && !msg.isNurseryPet) {
            const mem = (typeof window.findGroupMember === 'function')
                ? window.findGroupMember(chat, msg.senderId, msg)
                : ((chat.members || []).find(x => x.id === msg.senderId) || null);
            if (mem) name = mem.groupNickname || mem.realName || mem.name || '';
        }
        if (!name && msg.senderName) name = String(msg.senderName);
        if (!name && wrapName && chat && chat.members) name = wrapName;
        // 双语聊天模式：微信气泡只显示外语原文，括号里的中文译文留给长按「翻译」时直接显示在气泡下方
        let biTranslation = '';
        if (chat && chat.bilingualModeEnabled) {
            const bi = cSplitBilingualText(text);
            if (bi) { text = bi.foreign; biTranslation = bi.translation; }
        }
        // 炼金术：纯文本正则（显示前）
        if (window.Alchemy && typeof window.Alchemy.applyText === 'function') {
            try { text = window.Alchemy.applyText(text, 'display', 'ai', chat); } catch (e) { /* 忽略 */ }
        }
        return biTranslation ? { who: 'ai', text, name, biTranslation } : { who: 'ai', text, name };
    }

    // ==================== 已读回执（C 界面内存态，不写进共享数据） ====================
    const readIds = new Set();
    const expandedStacks = new Set();   // 多图折叠：记住哪些消息处于「展开」状态，列表重建后恢复
    // 微信风长按气泡菜单 / 绿色文字选中 / 多选（仅当前聊天、纯界面态）
    let cMultiMode = false;
    let cMultiSel = new Set();
    let cMultiPrevTitle = '';   // 进入多选前的顶栏标题，退出时恢复
    let cSelBubble = null;
    let cCtxMask = null;
    let cCtxMenu = null;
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
    const cHomeTabCache = {};     // 四个 tab 的 DOM 缓存：切回直接复用节点，不再整页 innerHTML 重建
    let homeTop = '';             // 上一次顶栏按钮的形态
    const HOME_SEARCH_SHIFT = { chats: 94, contacts: 46 }; // 首页下滑后搜索框(+iPad横幅)完全滑到顶栏后的位移
    let homePullRaf = 0;          // 首页滚动隐藏搜索栏的 rAF 句柄
    let borrowTimer = null;       // 正在借用 B 模式的某个页面（C 外壳暂时藏起来）
    let borrowBack = 'me';        // 借完回到哪一栏：「我」页的入口回我，「发现」页的 APP 回发现
    let borrowClosed = null;      // 借来的页面是不是已经关掉
    let borrowObs = null;         // 盯 B 那边页面开关，关掉立刻收回，不用等轮询
    let borrowArmed = false;      // 借来的页面确认真的开着了（没确认前不收，免得误判成已关）
    let borrowElId = null;        // 借来的那个东西的元素 id（弹窗类不在 .screen 里）
    let borrowRestore = null;     // 借完不回主页、要回到原来那个界面的场景（聊天页进设置）
    let pageCfg = null;           // 子页面配置
    let pageImg = '';             // 子页面里选的图
    let cWdraft = { cardId: '', amount: '' }; // 零钱提现草稿：选中的到账银行卡 + 键盘输入的金额（换卡时保留）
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
        heartLn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path stroke="currentColor" d="M12 8.55A4.8 4.8 0 1 0 3.78 11.92L12 20.25L20.22 11.92A4.8 4.8 0 1 0 12 8.55Z"/></svg>',
        keyboardPlain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.32" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><g fill="currentColor" stroke="none"><rect x="6.28" y="7.82" width="2.02" height="2.02" rx=".35"/><rect x="9.42" y="7.82" width="2.02" height="2.02" rx=".35"/><rect x="12.56" y="7.82" width="2.02" height="2.02" rx=".35"/><rect x="15.70" y="7.82" width="2.02" height="2.02" rx=".35"/><rect x="6.28" y="10.96" width="2.02" height="2.02" rx=".35"/><rect x="9.42" y="10.96" width="2.02" height="2.02" rx=".35"/><rect x="12.56" y="10.96" width="2.02" height="2.02" rx=".35"/><rect x="15.70" y="10.96" width="2.02" height="2.02" rx=".35"/><rect x="8.9" y="15.12" width="6.2" height="2.02" rx=".35"/></g></svg>',
        del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8.4 5.6h12.2v12.8H8.4L2.8 12Z"/><path d="m11.6 9.4 5 5.2M16.6 9.4l-5 5.2"/></svg>',
        // 语音气泡里的声波（不带圆圈）
        wavePlain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9.4 7.6 5.6 12l3.8 4.4z" fill="currentColor" stroke="none"/><path d="M13 8.6a4.6 4.6 0 0 1 0 6.8"/><path d="M16.2 6a8.6 8.6 0 0 1 0 12"/></svg>',
        // 通话气泡里的摄像机线稿（参考图 2：圆角机身 + 右侧镜头）
        callCam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.6" y="6.7" width="12.2" height="10.6" rx="2.1"/><path d="M14.8 10.5 20.3 7.7a.7.7 0 0 1 1.1.6v7.4a.7.7 0 0 1-1.1.6l-5.5-2.8"/></svg>',
        // 视频缩略图上的播放按钮（白圈 + 白三角）
        play: '<svg viewBox="0 0 24 24" fill="none" stroke="none"><circle cx="12" cy="12" r="10" fill="rgba(0,0,0,.32)" stroke="#ffffff" stroke-width="1.6"/><path d="M9.8 7.8 16.6 12l-6.8 4.2z" fill="#ffffff"/></svg>',
        back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="15.5 5 8 12 15.5 19"/></svg>',
        chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9.5 5 16.5 12 9.5 19"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
        dots3: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
        dots3h: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5.6" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.4" cy="12" r="1.9"/></svg>',
        // 朋友圈帖子右下角的「两个点」（真实微信就是两个点，不是三个点）
        dots2: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="8.1" cy="12" r="1.85"/><circle cx="15.9" cy="12" r="1.85"/></svg>',
        // 朋友圈操作菜单里的评论气泡线稿
        moCmt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 5.2h15.6v11.2h-9.6L5.6 19.2v-2.8H4.2z"/></svg>',
        star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
        plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"></circle><path d="M12 7.5v9M7.5 12h9"></path></svg>',
        check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.6 4.6 4.5L19 7.2"/></svg>',
        // 加号菜单（微信实心白图标：聊天气泡 / 人形+号 / 扫一扫 / 收付款）
        menuGroup: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 4.4c-4.53 0-8.2 3.02-8.2 6.75 0 2.06 1.13 3.9 2.9 5.14l-.72 3.06c-.09.36.3.64.6.44l3.4-1.72c.63.14 1.3.21 2.02.21 4.53 0 8.2-3.02 8.2-6.75S16.53 4.4 12 4.4Z"/></svg>',
        menuFriend: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="9.3" cy="8" r="4.2"/><path d="M1.8 20.4c.5-4.4 3.6-6.8 7.5-6.8s7 2.4 7.5 6.8Z"/><path d="M18.9 6.9v6.6M15.6 10.2h6.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
        menuScan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9.8V7.5A2.5 2.5 0 0 1 7.5 5h2.3"/><path d="M14.2 19h2.3a2.5 2.5 0 0 0 2.5-2.5v-2.3"/><path d="M4.2 12h15.6" stroke-width="2.2"/></svg>',
        menuPay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.4V5.8A1.8 1.8 0 0 1 5.8 4h2.6"/><path d="M15.6 4h2.6A1.8 1.8 0 0 1 20 5.8v2.6"/><path d="M20 15.6v2.6a1.8 1.8 0 0 1-1.8 1.8h-2.6"/><path d="M8.4 20H5.8A1.8 1.8 0 0 1 4 18.2v-2.6"/><path d="m8.2 11.9 2.6 2.8 5.1-5.6" stroke-width="2.3"/></svg>',
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="6.2"/><path d="m15.6 15.6 4 4"/></svg>',
        heart: '<svg viewBox="0 0 24 24" fill="#fa5151" stroke="none"><path d="M12 20s-7.4-4.6-7.4-9.3A4.2 4.2 0 0 1 12 8.1a4.2 4.2 0 0 1 7.4 2.6C19.4 15.4 12 20 12 20Z"/></svg>',
        cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3.6 8.2h3.1l1.5-2h7.6l1.5 2h3.1v10.4H3.6Z"/><circle cx="12" cy="13.2" r="3.4"/></svg>',
        camSolid: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path fill-rule="evenodd" clip-rule="evenodd" d="M9 4.3h6c.5 0 1 .3 1.2.7l1 1.8h2.6A2.2 2.2 0 0 1 22 9v8.4a2.2 2.2 0 0 1-2.2 2.2H4.2A2.2 2.2 0 0 1 2 17.4V9a2.2 2.2 0 0 1 2.2-2.2h2.6l1-1.8c.2-.4.7-.7 1.2-.7Zm3 5.6a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6Z"/></svg>',
        tabChats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.4 4.6c-3.8.3-6.8 2.9-6.8 6 0 1.9 1.1 3.6 2.8 4.7l-.7 2.2 2.4-1.3c.7.2 1.5.3 2.3.3"/><path d="M21.4 11.4c0-3-2.9-5.4-6.5-5.4s-6.5 2.4-6.5 5.4 2.9 5.4 6.5 5.4c.8 0 1.5-.1 2.2-.3l2.2 1.2-.6-1.9c1.7-1 2.7-2.5 2.7-4.4Z"/><circle cx="12.5" cy="10.9" r=".95" fill="currentColor" stroke="none"/><circle cx="16.3" cy="10.9" r=".95" fill="currentColor" stroke="none"/></svg>',
        tabContacts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="9.4" cy="8.6" r="3.3"/><path d="M3.8 19.4c.5-3 2.8-4.8 5.6-4.8s5.1 1.8 5.6 4.8"/><circle cx="17.2" cy="9.8" r="2.3"/><path d="M16.8 14.5c2 .4 3.3 1.9 3.6 3.9"/></svg>',
        tabDiscover: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><circle cx="12" cy="12" r="8.6"/><path d="M15.6 8.4 13.7 13.7 8.4 15.6l1.9-5.3Z"/></svg>',
        tabMe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="8.2" r="3.6"/><path d="M5.4 19.6c.7-3.4 3.4-5.4 6.6-5.4s5.9 2 6.6 5.4"/></svg>',
        // 「我」页列表的彩色线稿图标（微信风格：单一主色描边，24 网格）
        qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3.6" y="3.6" width="7" height="7" rx="1.3"/><rect x="13.4" y="3.6" width="7" height="7" rx="1.3"/><rect x="3.6" y="13.4" width="7" height="7" rx="1.3"/><path d="M13.4 13.4h3v3h-3zM18.4 13.4v3M13.4 18.4h3M18.4 18.4h2v2h-2z"/></svg>',
        iWallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 11.4a8.2 8.2 0 1 1-2.7-5.9"/><path d="M4.3 20.5l1-4.3"/><path d="M8.2 11.8l2.7 2.6 5.2-5.5"/></svg>',
        iFav: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2 4 7.6 12 12l8-4.4Z" stroke="#4A90F2"/><path d="M4 7.6v8.8L12 21" stroke="#F4B62B"/><path d="M20 7.6v8.8L12 21" stroke="#F25C5C"/><path d="M12 12v9" stroke="#F4B62B"/></svg>',
        iChat: '<svg viewBox="0 0 24 24" fill="none" stroke="#2F8CEB" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="4.6" width="17.2" height="14.8" rx="1.6"/><path d="M4.9 16.6l4.2-4.4 3.4 3.1 2.4-2.2 4.4 4.3"/></svg>',
        iWorks: '<svg viewBox="0 0 24 24" fill="none" stroke="#2E8CEC" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="9.2" width="11.2" height="11.2" rx="1.5"/><path d="M6.8 6.2h10.3a1.7 1.7 0 0 1 1.7 1.7v10.3"/><path d="M10 3.6h8.7a1.7 1.7 0 0 1 1.7 1.7V14"/></svg>',
        iShop: '<svg viewBox="0 0 24 24" fill="none" stroke="#F26B4E" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 5.4h15.2l1.6 4.6a2.7 2.7 0 0 1-2.6 2.8 2.8 2.8 0 0 1-2.3-1.2 2.8 2.8 0 0 1-4.5 0 2.8 2.8 0 0 1-4.5 0 2.8 2.8 0 0 1-2.3 1.2 2.7 2.7 0 0 1-2.6-2.8Z"/><path d="M5 13.6v4.2a2.2 2.2 0 0 0 2.2 2.2h9.6a2.2 2.2 0 0 0 2.2-2.2v-4.2"/><path d="M9 19.8c.4-1.3 1.5-2 3-2s2.6.7 3 2"/></svg>',        iStk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8.6"/><g fill="currentColor" stroke="none"><circle cx="9.3" cy="10" r="1.05"/><circle cx="14.7" cy="10" r="1.05"/></g><path d="M8.2 14.1a4.4 3.5 0 0 0 7.6 0"/></svg>',
        iBar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2.8" y="5.4" width="18.4" height="13.2" rx="2.4"/><path d="M6.2 9.6h11.6M6.2 12.8h8"/></svg>',
        iCot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.2V12l3.5 2"/></svg>',
        iCal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="3.4" y="5.4" width="17.2" height="15" rx="2.4"/><path d="M8 3.4v3.6M16 3.4v3.6M3.4 10h17.2"/></svg>',
        iPal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.4a8.6 8.6 0 1 0 0 17.2c1.06 0 1.9-.84 1.9-1.9 0-.48-.18-.92-.48-1.26-.3-.34-.44-.79-.44-1.24 0-1.06.84-1.9 1.9-1.9h1.14c2.72 0 4.94-2.22 4.94-4.94A7.98 7.98 0 0 0 12 3.4Z"/><g fill="currentColor" stroke="none"><circle cx="8.2" cy="10" r="1"/><circle cx="12" cy="7.6" r="1"/><circle cx="15.8" cy="10" r="1"/></g></svg>',
        iCall: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 12a8.4 8.4 0 1 0 8.4-8.4"/><path d="M12 7.2V12l3.2 1.9"/><path d="M3.6 4.4v3.8h3.8"/></svg>',
        iBub: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 11.8a8.4 8.4 0 0 1-8.4 8.4 8.5 8.5 0 0 1-3.6-.8L4.2 21l1.7-4.2a8.4 8.4 0 0 1-1.3-4.5 8.4 8.4 0 1 1 15.8-.5Z"/></svg>',
        iSwap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 9.2h11.2M12.2 5.8l3.4 3.4-3.4 3.4"/><path d="M19.6 14.8H8.4M11.8 11.4 8.4 14.8l3.4 3.4"/></svg>',
        iHb: '<svg viewBox="0 0 24 24" fill="none" stroke="#FA5151" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4.8" y="3.2" width="14.4" height="17.6" rx="2.8"/><path d="M4.8 7.4c4.4 2.7 10 2.7 14.4 0"/><circle cx="12" cy="11.8" r="2"/></svg>',
        iSet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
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
                    <button class="c-hbtn c-ms-hcancel" id="c-ms-hcancel" type="button">取消</button>
                    <div class="c-title"><span id="c-name">…</span><small id="c-state"></small></div>
                    <button class="c-hbtn c-right" id="c-more" title="更多">
                        <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>
                    </button>
                </header>
                <div class="c-block-tip" id="c-block-tip" style="display:none"></div>
                <div class="mg-pill" id="mg-pill-c" style="display:none"></div>
                <div class="c-group-notice" id="c-group-notice" style="display:none"></div>
                <div id="c-list"></div>
                <footer class="c-foot">
                    <button class="c-btn" id="c-voice" title="语音">${IC.wave}</button>
                    <div class="c-inpcol">
                        <div class="c-inpwrap">
                            <div id="c-inp" contenteditable="true" role="textbox" aria-label="输入消息" autocapitalize="off" autocomplete="off" spellcheck="false"></div>
                            <div class="c-hold" id="c-hold">按住 说话</div>
                            <button class="c-mic" id="c-mic" title="语音输入">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="10.1" y="6.9" width="3.8" height="7.6" rx="1.9"/><path d="M7.5 12.7a4.5 4.5 0 0 0 9 0"/><path d="M12 17.2v2.6"/></svg>
                            </button>
                        </div>
                        <div class="c-quote" id="c-quote">
                            <div class="c-quote-body">
                                <span class="c-quote-lbl" id="c-quote-lbl"></span>
                                <span class="c-quote-txt" id="c-quote-txt"></span>
                            </div>
                            <button type="button" class="c-quote-x" id="c-quote-x" aria-label="取消引用"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>
                        </div>
                    </div>
                    <button class="c-btn" id="c-stk" title="表情包">${IC.smile}</button>
                    <button class="c-btn" id="c-imgbtn" title="更多">${IC.plus}</button>
                </footer>
                <div class="c-sheet" id="c-panel">
                    <div class="c-sheet-in">
                        <div class="c-em-cats" id="c-em-cats"></div>
                        <div class="c-em-grab"></div>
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
        // 预加载底栏四个图标的常态/选中态/夜间态，切 tab 时直接换图，不再现解码卡一下
        ['chat', 'chat_on', 'contacts', 'contacts_on', 'discover', 'discover_on', 'me', 'me_on', 'chat_d', 'contacts_d', 'discover_d', 'me_d'].forEach(n => {
            const im = new Image();
            im.decoding = 'async';
            im.src = 'assets/wx-theme/' + n + '.png';
        });

        // --- 聊天页顶栏 ---
        document.getElementById('c-back').addEventListener('click', openCHome);
        document.getElementById('c-ms-hcancel').addEventListener('click', exitCMultiSelect);
        // 右上角三个点＝进这个角色的设置页（原来那项「让 TA 回复」改成点自己的头像触发）
        document.getElementById('c-more').addEventListener('click', () => cOpenChatSettings());
        // 点击顶栏角色名字：打开这个角色的状态栏页面（单聊）
        const cChatTitle = app.querySelector('#c-cv > .c-header .c-title');
        if (cChatTitle) {
            cChatTitle.addEventListener('click', () => openCStatus());
            cChatTitle.setAttribute('role', 'button');
            cChatTitle.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCStatus(); }
            });
        }

        // --- 主页：底栏 + 顶栏加号 + 列表点击（事件委托，重绘后仍有效） ---
        document.querySelectorAll('#c-hv .c-tab').forEach(btn => btn.addEventListener('click', () => setCTab(btn.dataset.tab)));
        document.getElementById('c-addbtn').addEventListener('click', (e) => {
            openCMenu(e.currentTarget, [
                { t: '发起群聊', ic: IC.menuGroup, f: openCGroupCreate },
                { t: '添加朋友', ic: IC.menuFriend, f: openCAddFriend },
                { t: '扫一扫', ic: IC.menuScan, f: function () { /* 仅展示，不触发功能 */ } },
                { t: '收付款', ic: IC.menuPay, f: function () { /* 仅展示，不触发功能 */ } }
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
            const rb = document.getElementById('c-page-r');
            if (rb && rb.disabled) return;
            if (pageCfg && typeof pageCfg.onOk === 'function') {
                try { pageCfg.onOk(document.getElementById('c-page-body')); } catch (e) { console.error('[CMode] page ok failed:', e); }
            }
        });

        // --- 图片放大 ---
        const zoom = app.querySelector('#c-zoom');
        zoom.addEventListener('click', () => zoom.classList.remove('on'));

        // --- 输入栏（微信：语音 / 输入框+麦克风 / ☺ / ＋） ---
        const box = app.querySelector('#c-inp');
        app.querySelector('#c-quote-x').addEventListener('click', () => cClearQuote());
        // 回车发送（手机键盘回车键 / 桌面 Enter 都走这里），Shift+Enter 换行；输入法组合中不触发
        box.addEventListener('keydown', (e) => {
            if ((e.key === 'Enter' || e.keyCode === 13) && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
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
        app.querySelector('#c-group-notice').addEventListener('click', (e) => {
            if (e.target.closest('.c-gnotice-head')) cToggleGroupNotice();
        });
        // 拍一拍（仅 WECHAT 模式）：单击角色头像打开资料卡，双击仍是「我拍了拍 TA」。
        // 单击延迟 260ms 等第二下：第二下在双击窗口内就取消打开资料卡、改拍一拍。
        let cPatLast = { mid: '', t: 0 };
        let cAvTapTimer = null;
        app.querySelector('#c-list').addEventListener('click', (e) => {
            const av = e.target.closest('.c-av');
            if (!av || av.classList.contains('me')) {
                // 点了列表里其它地方（或自己的头像）：取消还没触发的角色资料卡
                if (cAvTapTimer) { clearTimeout(cAvTapTimer); cAvTapTimer = null; }
                cPatLast = { mid: '', t: 0 };
                return;
            }
            const row = av.closest('.c-row');
            if (!row) return;
            const now = Date.now();
            if (cPatLast.mid === row.dataset.mid && now - cPatLast.t <= 420) {
                cPatLast = { mid: '', t: 0 };
                if (cAvTapTimer) { clearTimeout(cAvTapTimer); cAvTapTimer = null; }
                cPatAnimateAvatar(row, av);
                doCPat();
            } else {
                cPatLast = { mid: row.dataset.mid, t: now };
                if (currentChatType !== 'private') return;
                if (cAvTapTimer) clearTimeout(cAvTapTimer);
                cAvTapTimer = setTimeout(() => {
                    cAvTapTimer = null;
                    cPatLast = { mid: '', t: 0 };
                    openCChatProfile(true);
                }, 260);
            }
        });
        app.querySelector('#c-list').addEventListener('click', (e) => {
            // 角色撤回消息：点一下展开 / 收起被撤回的原文
            const rec = e.target.closest('.c-recall.can-open .c-recall-t');
            if (rec) {
                const wrap = rec.closest('.c-recall');
                if (wrap) {
                    const mid = wrap.dataset.mid || '';
                    const open = !wrap.classList.contains('open');
                    wrap.classList.toggle('open', open);
                    rec.setAttribute('aria-expanded', open ? 'true' : 'false');
                    if (open) cRecallOpen.add(mid); else cRecallOpen.delete(mid);
                }
                return;
            }
            const vb = e.target.closest('.c-bub.voice');
            if (vb) {
                // 点语音：播放同时在下边展开「转文字」白色气泡（再点收起）
                const mid = vb.dataset.mid;
                let tEl = null;
                if (vb.parentElement) {
                    Array.prototype.forEach.call(vb.parentElement.querySelectorAll('.c-vtxt'), (el) => {
                        if (el.dataset.vtxt === mid) tEl = el;
                    });
                }
                if (tEl) {
                    const open = !tEl.classList.contains('on');
                    tEl.classList.toggle('on', open);
                    if (open) cVoiceTxtOpen.add(mid); else cVoiceTxtOpen.delete(mid);
                }
                cPlayVoice(vb);
                return;
            }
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
            if (cMultiMode || !row || !row.dataset.mid) return;
            cLongPressFired = true;
            setTimeout(() => { cLongPressFired = false; }, 600); // 吞掉长按松手的那一下 click
            try { openCMessageMenu(row, x, y); }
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
            if (cCtxMenu) return; // 触摸长按已弹出菜单时，压掉紧随其后的系统 contextmenu，不重复重建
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

        // 滑到顶自动加载更早：只认用户主动滑动（touchmove/wheel/拖动），
        // 程序把 scrollTop 设成 0 不会连环触发；rAF 节流 + 450ms 冷却。
        let cListLastInputAt = 0;
        let cAutoLoadLockUntil = 0;
        let cAutoLoadRaf = 0;
        const cMarkListInput = () => { cListLastInputAt = Date.now(); };
        cList.addEventListener('touchmove', cMarkListInput, { passive: true });
        cList.addEventListener('wheel', cMarkListInput, { passive: true });
        cList.addEventListener('pointerdown', cMarkListInput, { passive: true });
        cList.addEventListener('scroll', () => {
            if (cAutoLoadRaf) return;
            cAutoLoadRaf = requestAnimationFrame(() => {
                cAutoLoadRaf = 0;
                const now = Date.now();
                if (now - cListLastInputAt > 1200 || now < cAutoLoadLockUntil) return;
                if (cPage !== 'chat' || !appVisible() || cMultiMode) return;
                if (cList.scrollTop > 48) return;
                if (!cList.querySelector('.c-load-more')) return;
                cAutoLoadLockUntil = now + 450;
                cLoadOlderPage();
            });
        }, { passive: true });
        // 多选态：点任意一条消息＝勾选/取消，不再触发头像/语音/红包等点按
        cList.addEventListener('click', (e) => {
            if (!cMultiMode) return;
            const row = e.target.closest('.c-row');
            if (!row || !row.dataset.mid) return;
            e.stopImmediatePropagation();
            e.preventDefault();
            toggleCMultiMsg(row.dataset.mid);
        }, true);

        // --- 拆红包弹窗：点背景关闭（purr：onclick="hide('m-pk')"） ---
        app.querySelector('#c-m-pk').addEventListener('click', () => {
            app.querySelector('#c-m-pk').classList.remove('on');
        });
    }

    // ==================== 浮出小菜单（贴在按钮下面，不加遮罩） ====================
    let menuEl = null;
    function closeCMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } closeMoActionMenu(); }
    let moActionEl = null, moActionAway = null;
    function closeMoActionMenu() {
        if (moActionAway) { document.removeEventListener('pointerdown', moActionAway, true); moActionAway = null; }
        if (moActionEl) { moActionEl.remove(); moActionEl = null; }
    }
    function openMoActionMenu(anchor, items) {
        if (menuEl) { menuEl.remove(); menuEl = null; }
        closeMoActionMenu();
        const app = document.getElementById('c-app');
        if (!app || !anchor) return;
        moActionEl = document.createElement('div');
        moActionEl.className = 'c-mo-menu';
        moActionEl.innerHTML = items.map((it, i) =>
            '<button type="button"' + (it.danger ? ' class="danger"' : '') + ' data-i="' + i + '">' +
            (it.ic ? '<span class="c-mo-menu-ic">' + it.ic + '</span>' : '') +
            '<span class="c-mo-menu-t">' + esc(it.t) + '</span></button>'
        ).join('');
        app.appendChild(moActionEl);
        const ar = anchor.getBoundingClientRect();
        const mh = moActionEl.offsetHeight, mw = moActionEl.offsetWidth;
        // 目标样式：横向深灰条贴在「··」按钮左边，右侧小三角指向按钮
        let left = ar.left - mw - 9;
        let place = 'left';
        if (left < 8) {
            left = Math.min(ar.right + 9, window.innerWidth - mw - 8);
            place = 'right';
        }
        moActionEl.classList.toggle('right', place === 'right');
        const top = Math.max(8, Math.min(ar.top + ar.height / 2 - mh / 2, window.innerHeight - mh - 8));
        moActionEl.style.left = Math.max(8, left) + 'px';
        moActionEl.style.top = top + 'px';
        moActionEl.querySelectorAll('button').forEach(b => b.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const it = items[+b.dataset.i];
            closeMoActionMenu();
            try { it.f(); } catch (e) { console.error('[CMode] moment menu action failed:', e); }
        }));
        moActionAway = (ev) => {
            if (!moActionEl) return;
            if (moActionEl.contains(ev.target) || anchor.contains(ev.target)) return;
            closeMoActionMenu();
        };
        setTimeout(() => { if (moActionEl && moActionAway) document.addEventListener('pointerdown', moActionAway, true); }, 0);
    }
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
        let top = ar.bottom + 10;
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

    // ==================== 微信风长按气泡菜单 / 绿色选中文字 / 多选（C 专属） ====================
    function cMsgPlainText(msg, chat) {
        if (!msg) return '';
        const info = displayOf(msg, chat) || {};
        return String(info.text || '').trim();
    }

    // 微信风轻提示（居中深色小方块，和 Phone 顶部白条区分开）
    function cWxToast(text) {
        const app = document.getElementById('c-app');
        if (!app) { if (typeof showToast === 'function') showToast(text); return; }
        app.querySelectorAll('.c-wx-toast').forEach((el) => el.remove());
        const el = document.createElement('div');
        el.className = 'c-wx-toast';
        el.textContent = String(text || '');
        app.appendChild(el);
        requestAnimationFrame(() => el.classList.add('on'));
        clearTimeout(cWxToast._timer);
        cWxToast._timer = setTimeout(() => {
            el.classList.remove('on');
            setTimeout(() => el.remove(), 220);
        }, 1400);
    }
    try { window.__cWxToast = cWxToast; } catch (e) { /* ignore */ }

    // 微信风确认框（白底圆角 + 细分隔线 + 取消/红色删除）
    function cWxConfirm(opts) {
        opts = opts || {};
        return new Promise((resolve) => {
            const host = document.getElementById('c-app') || document.body;
            const mask = document.createElement('div');
            mask.className = 'c-wx-dlg-mask';
            mask.innerHTML = '<div class="c-wx-dlg" role="dialog" aria-modal="true">' +
                '<div class="c-wx-dlg-body">' +
                '<div class="c-wx-dlg-title">' + esc(opts.title || '提示') + '</div>' +
                (opts.text ? '<div class="c-wx-dlg-text">' + esc(opts.text) + '</div>' : '') +
                '</div><div class="c-wx-dlg-btns">' +
                '<button type="button" class="c-wx-dlg-btn" data-dlg="cancel">' + esc(opts.cancelText || '取消') + '</button>' +
                '<button type="button" class="c-wx-dlg-btn ' + (opts.danger ? 'danger' : 'ok') + '" data-dlg="ok">' + esc(opts.okText || '确定') + '</button>' +
                '</div></div>';
            let done = false;
            const finish = (v) => { if (done) return; done = true; mask.remove(); resolve(v); };
            mask.addEventListener('click', (ev) => { if (ev.target === mask) finish(false); });
            const cancelBtn = mask.querySelector('[data-dlg="cancel"]');
            const okBtn = mask.querySelector('[data-dlg="ok"]');
            [[cancelBtn, false], [okBtn, true]].forEach(function (pair) {
                const btn = pair[0], val = pair[1];
                if (!btn) return;
                // 按下去要有明确的反馈：pointerdown 加按压态（iOS WebView 的 :active 经常不触发），
                // 松手后保留 110ms 再关闭，让「删除」这类按钮能看清按下的那一下
                const down = () => { btn.classList.add('is-pressing'); };
                const up = () => { btn.classList.remove('is-pressing'); };
                btn.addEventListener('pointerdown', down, { passive: true });
                btn.addEventListener('pointerup', up, { passive: true });
                btn.addEventListener('pointercancel', up, { passive: true });
                btn.addEventListener('pointerleave', up, { passive: true });
                btn.addEventListener('click', () => {
                    if (done) return;
                    btn.classList.add('is-pressing');
                    setTimeout(() => finish(val), 110);
                });
            });
            host.appendChild(mask);
        });
    }

    // 微信风输入框（新窗口命名等）
    function cWxPrompt(opts) {
        opts = opts || {};
        return new Promise((resolve) => {
            const host = document.getElementById('c-app') || document.body;
            const mask = document.createElement('div');
            mask.className = 'c-wx-dlg-mask';
            mask.innerHTML = '<div class="c-wx-dlg c-wx-dlg-prompt" role="dialog" aria-modal="true">' +
                '<div class="c-wx-dlg-body">' +
                '<div class="c-wx-dlg-title">' + esc(opts.title || '') + '</div>' +
                '<input type="text" class="c-wx-dlg-input" maxlength="24" placeholder="' + esc(opts.placeholder || '') + '" value="' + esc(opts.value || '') + '">' +
                '</div><div class="c-wx-dlg-btns">' +
                '<button type="button" class="c-wx-dlg-btn" data-dlg="cancel">' + esc(opts.cancelText || '取消') + '</button>' +
                '<button type="button" class="c-wx-dlg-btn ok" data-dlg="ok">' + esc(opts.okText || '确定') + '</button>' +
                '</div></div>';
            const input = mask.querySelector('.c-wx-dlg-input');
            let done = false;
            const finish = (v) => { if (done) return; done = true; mask.remove(); resolve(v); };
            mask.addEventListener('click', (ev) => { if (ev.target === mask) finish(null); });
            mask.querySelector('[data-dlg="cancel"]').addEventListener('click', () => finish(null));
            mask.querySelector('[data-dlg="ok"]').addEventListener('click', () => finish(input.value));
            input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); finish(input.value); } });
            host.appendChild(mask);
            setTimeout(() => { try { input.focus(); input.select(); } catch (e) { /* ignore */ } }, 30);
        });
    }

    function cCopyText(text) {
        if (!text) { cWxToast('没有可复制的文字'); return; }
        const done = () => cWxToast('已复制');
        const fallback = () => {
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.setAttribute('readonly', '');
                ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
                document.body.appendChild(ta);
                ta.select();
                ta.setSelectionRange(0, ta.value.length);
                const ok = document.execCommand('copy');
                ta.remove();
                if (ok) done(); else cWxToast('复制失败');
            } catch (e) { cWxToast('复制失败'); }
        };
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(text).then(done).catch(fallback);
            } else fallback();
        } catch (e) { fallback(); }
    }

    // 微信风「翻译」：只改 C 模式当前会话的显示，不动原消息、不改设置
    function cTranslateApiConfig(chat) {
        let cfg = Object.assign({}, (db && db.apiSettings) || {});
        if (chat && chat.exclusiveApiEnabled && chat.exclusiveApiPreset) {
            const preset = ((db && db.apiPresets) || []).find((p) => p.name === chat.exclusiveApiPreset);
            if (preset && preset.data) {
                cfg = Object.assign({}, cfg, {
                    url: preset.data.apiUrl || cfg.url,
                    key: preset.data.apiKey || cfg.key,
                    model: chat.exclusiveModel || preset.data.model || cfg.model,
                    provider: preset.data.provider || cfg.provider
                });
            }
        }
        return cfg;
    }

    async function cRequestTranslation(text, chat) {
        const cfg = cTranslateApiConfig(chat);
        if (!cfg.url || !cfg.key || !cfg.model) throw new Error('请先在“api”应用中完成设置');
        const cjkCount = (String(text).match(/[\u3400-\u9fff]/g) || []).length;
        const target = cjkCount > 0 ? '英文' : '简体中文';
        const sys = '你是翻译助手。请把用户发来的文字翻译成' + target + '。只输出译文，不要解释、不要加引号、不要重复原文。';
        const key = (typeof getRandomValue === 'function') ? getRandomValue(cfg.key) : cfg.key;
        const req = buildChatApiRequest(
            { provider: cfg.provider || 'openai', model: cfg.model, key, url: cfg.url },
            [{ role: 'system', content: sys }, { role: 'user', content: String(text) }],
            { temperature: 0.2 }
        );
        const res = await fetch(req.endpoint, {
            method: 'POST', headers: req.headers, body: JSON.stringify(req.requestBody)
        });
        if (!res.ok) throw new Error('翻译失败，请稍后再试');
        const data = await res.json();
        let out = '';
        if ((cfg.provider || 'openai') === 'gemini') {
            out = (((data.candidates || [])[0] || {}).content || {}).parts?.[0]?.text || '';
        } else {
            out = (((data.choices || [])[0] || {}).message || {}).content || '';
        }
        out = String(out).trim().replace(/^[「『"'“”]+|[」』"'“”]+$/g, '').trim();
        if (!out) throw new Error('翻译失败，请稍后再试');
        return out;
    }

    async function cTranslateMessage(mid) {
        const chat = chatOf(currentChatId, currentChatType);
        const msg = findMsgById(mid);
        if (!chat || !msg) return;
        const info = displayOf(msg, chat) || {};
        const text = String(info.text || '').trim();
        if (!text) { cWxToast('没有可翻译的文字'); return; }
        const old = cTrans.get(mid);
        if (old && old.open) return;
        const token = (cTrans._seq = (cTrans._seq || 0) + 1);
        // 双语模式：生成时括号里已经带好中文译文 → 直接显示，不再调翻译接口（也不会翻成英文）
        if (info.biTranslation) {
            cTrans.set(mid, { open: true, loading: false, text: String(info.biTranslation), token });
            cSync(true);
            return;
        }
        cTrans.set(mid, { open: true, loading: true, text: '', token });
        cSync(true);
        try {
            const out = await cRequestTranslation(text, chat);
            const cur = cTrans.get(mid);
            if (!cur || cur.token !== token || !cur.open) return;
            cTrans.set(mid, { open: true, loading: false, text: out, token });
            cSync(true);
        } catch (e) {
            const cur = cTrans.get(mid);
            if (cur && cur.token === token) cTrans.delete(mid);
            console.error('[CMode] translate failed:', e);
            cWxToast((e && e.message) ? e.message : '翻译失败，请稍后再试');
            cSync(true);
        }
    }

    function cCancelTranslation(mid) {
        if (!cTrans.has(mid)) return;
        cTrans.delete(mid);
        cSync(true);
    }

    // 收藏（直接写入 C 的收藏库，提示走微信风；不再触发 Phone 的引导 toast）
    async function cFavoriteMessages(chat, ids) {
        if (!chat) return false;
        if (!(window.Keepsake && typeof window.Keepsake.add === 'function')) { cWxToast('收藏库模块未加载'); return false; }
        const set = new Set(ids || []);
        const msgs = (chat.history || []).filter((m) => set.has(m.id) && !m.isThinking && !m.isWithdrawn && !m.isStatusUpdate);
        if (!msgs.length) { cWxToast('没有可收藏的消息'); return false; }
        const isPrivate = currentChatType === 'private';
        const myName = isPrivate
            ? ((chat.myRemarkName && String(chat.myRemarkName).trim()) || chat.myName || '我')
            : ((chat.me && chat.me.nickname) || '我');
        const roleName = isPrivate ? (chat.realName || chat.remarkName || chat.name || 'Ta') : (chat.name || '群聊');
        const roleRemark = isPrivate ? (chat.remarkName || '') : '';
        const myAvatar = isPrivate ? (chat.myAvatar || '') : ((chat.me && chat.me.avatar) || '');
        const lines = msgs.map((m) => {
            const info = (typeof displayOf === 'function') ? (displayOf(m, chat) || {}) : {};
            const line = { w: m.role === 'user' ? 'you' : 'ta', text: String(m.content || '') };
            if (Number(m.timestamp)) line.ts = Number(m.timestamp);
            // 聊天记录详情用：发送者、头像、消息类型、语音原声/时长、图片、引用。
            if (m.role === 'user') {
                line.senderName = myName;
                line.senderAvatar = myAvatar;
                line.senderKey = 'me';
            } else if (isPrivate) {
                line.senderName = roleName;
                line.senderAvatar = chat.avatar || '';
                line.senderKey = 'role';
            } else {
                const mem = (chat.members || []).find(x => x.id === m.senderId) || null;
                const nm = mem ? (mem.groupNickname || mem.realName || mem.name || '') : '';
                line.senderName = nm || roleName;
                line.senderAvatar = mem ? (mem.avatar || '') : '';
                line.senderKey = 'm:' + (m.senderId || nm || 'x');
            }
            const va = (m.voiceAudio && m.voiceAudio.data) ? m.voiceAudio : ((m.genVoiceAudio && m.genVoiceAudio.data) ? m.genVoiceAudio : null);
            if (info.voice || va) {
                line.type = 'voice';
                const data = (info.voice && info.voice.data) || (va && va.data) || '';
                if (data) line.aud = data;
                const vm = String(m.content || '').match(/\[(?:.+?)的语音[：:]([\s\S]+?)\]/);
                if (vm) line.transcript = vm[1].trim();
                const dur = Number((info.voice && info.voice.duration) || (va && va.duration) || 0);
                if (dur) line.dur = dur;
            } else if (info.imgs && info.imgs.length) {
                line.type = 'image';
                line.imgs = info.imgs.slice(0, 4);
            } else if (info.stk) {
                line.type = 'image';
                line.imgs = [info.stk];
            } else {
                line.type = 'text';
            }
            if (m.quote && m.quote.content) {
                let qn = '';
                if (m.quote.senderId === 'user_me') qn = myName;
                else if (isPrivate) qn = roleName;
                else if (typeof cQuoteSenderName === 'function') qn = cQuoteSenderName(m, chat);
                line.quote = { name: qn, content: String(m.quote.content).replace(/\s+/g, ' ').trim().slice(0, 300) };
            }
            return line;
        });
        const firstText = (lines[0].text || '').replace(/\s+/g, ' ').trim();
        const today = (typeof fmtD === 'function') ? fmtD(Date.now()) : new Date().toLocaleDateString('zh-CN');
        const charName = roleName;
        let vDur = 0;
        if (msgs.length === 1 && lines[0].type === 'voice') {
            vDur = Math.max(1, Math.round(Number(lines[0].dur) || Math.max(1, String(lines[0].transcript || '').replace(/\s+/g, '').length * 0.18)));
            lines[0].dur = vDur;
        }
        const voiceTitle = (msgs.length === 1 && lines[0].type === 'voice') ? ('语音 ' + vDur + '"') : '';
        const hasMe = msgs.some(m => m.role === 'user'), hasTa = msgs.some(m => m.role !== 'user');
        const recordTitle = msgs.length > 1
            ? (!isPrivate ? (roleName + '的聊天记录')
                : (hasMe && hasTa ? (myName + '和' + roleName + '的聊天记录')
                    : (hasMe ? (myName + '的聊天记录') : (roleName + '的聊天记录'))))
            : '';
        try {
            await window.Keepsake.add({
                charId: currentChatId, charName, who: 'you',
                t: voiceTitle || firstText.slice(0, 12) || (today + '的对话'),
                ctx: [], lines, pre: { you: '', ta: '' }, kind: 'chat',
                recordTitle,
                myName, roleName, roleRemark, myAvatar,
                isGroup: !isPrivate
            });
            cWxToast('已收藏');
            return true;
        } catch (e) {
            console.error('[CMode] favorite failed:', e);
            cWxToast('收藏失败');
            return false;
        }
    }

    // 撤回（复制 Phone 的 2 分钟规则，但提示与刷新走 C）
    async function cWithdrawMessage(mid) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const msg = (chat.history || []).find((m) => m.id === mid);
        if (!msg) return;
        if (Date.now() - (Number(msg.timestamp) || 0) > 2 * 60 * 1000) {
            cWxToast('超过2分钟的消息无法撤回');
            return;
        }
        msg.isWithdrawn = true;
        msg.reactions = [];
        msg.stickers = [];
        const mm = String(msg.content || '').match(/\[.*?的消息：([\s\S]+?)\]/);
        const original = mm ? mm[1] : String(msg.content || '');
        msg.originalContent = original;
        const myName = (currentChatType === 'private')
            ? (chat.myName || '你')
            : ((chat.me && chat.me.nickname) || '我');
        msg.content = '[' + myName + ' 撤回了一条消息：' + original + ']';
        readIds.delete(mid);
        if (currentChatType === 'private' && typeof recalculateChatStatus === 'function') {
            try { recalculateChatStatus(chat); } catch (e) { /* ignore */ }
        }
        try { await saveData(); } catch (e) { /* ignore */ }
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
        cSync(true);
        cWxToast('消息已撤回');
    }

    // 从这条消息起开一个新窗口（原生 prompt 换成微信风输入框；切换存档后直接刷新 C 聊天）
    async function cNewWindowAtMessage(mid) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat || !Array.isArray(chat.history)) return;
        const idx = chat.history.findIndex((m) => m.id === mid);
        if (idx < 0) return;
        try {
            if (typeof syncChatActiveArchive === 'function') syncChatActiveArchive(chat, true);
            const source = (typeof getActiveArchive === 'function')
                ? getActiveArchive(chat)
                : ((chat.archives || []).find((a) => a.id === chat.activeArchiveId) || (chat.archives || [])[0]);
            if (!source) { cWxToast('没有可用的存档'); return; }
            const suggested = (typeof makeArchiveName === 'function')
                ? makeArchiveName('新窗口')
                : ('新窗口 · ' + new Date().toLocaleDateString('zh-CN'));
            const name = await cWxPrompt({ title: '新窗口名称', value: suggested, okText: '打开' });
            if (name === null) return;
            const data = (typeof cloneArchiveValue === 'function')
                ? cloneArchiveValue(source.data)
                : JSON.parse(JSON.stringify(source.data || {}));
            data.history = (data.history || []).slice(0, idx + 1);
            const included = new Set(data.history.map((m) => m.id));
            if (Array.isArray(data.memoryJournals)) {
                data.memoryJournals = data.memoryJournals.filter((journal) => {
                    if (typeof journalBelongsToBranch === 'function') return journalBelongsToBranch(journal, included, idx + 1);
                    if (journal.startMessageId && journal.endMessageId) {
                        return included.has(journal.startMessageId) && included.has(journal.endMessageId);
                    }
                    return !journal.range || Number(journal.range.end) <= idx + 1;
                });
            }
            if (Array.isArray(data.callHistory)) {
                data.callHistory = data.callHistory.filter((c) => !c.timestamp || c.timestamp <= (data.history[idx].timestamp || Infinity));
            }
            data.lastUserMessageTimestamp = [...data.history].reverse().find((m) => m.role === 'user')?.timestamp || null;
            const now = Date.now();
            const archive = {
                id: (typeof createArchiveId === 'function') ? createArchiveId() : ('archive_' + now + '_' + Math.random().toString(36).slice(2, 8)),
                name: String(name).trim() || suggested,
                createdAt: now, updatedAt: now,
                origin: { archiveId: source.id, archiveName: source.name, messageId: mid, createdAt: now },
                data
            };
            if (!Array.isArray(chat.archives)) chat.archives = [];
            chat.archives.push(archive);
            if (typeof applyArchiveData === 'function') applyArchiveData(chat, archive);
            await saveData();
            if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
            cSync(true);
            cWxToast('已在新窗口打开');
        } catch (e) {
            console.error('[CMode] new window failed:', e);
            cWxToast('新窗口打开失败');
        }
    }

    // 把 Phone 的消息编辑/新增弹窗搬到 body，避免被 #c-app 压住；关闭后同步 C 聊天
    function cOpenPhoneModalForChat(modal, successText) {
        if (!modal) return;
        if (!modal._cChatHome) modal._cChatHome = modal.parentElement;
        if (modal.parentElement !== document.body) document.body.appendChild(modal);
        const form = modal.querySelector('form');
        if (form && !form._cChatSubmitHooked) {
            form._cChatSubmitHooked = true;
            form.addEventListener('submit', () => {
                const ta = modal.querySelector('#message-edit-textarea');
                if (ta && ta.value.trim()) modal._cChatSaved = true;
            });
        }
        if (!modal._cChatBackdrop) {
            modal._cChatBackdrop = true;
            modal.addEventListener('click', (ev) => {
                if (ev.target !== modal) return;
                modal.classList.remove('visible');
                if (typeof cancelMessageEdit === 'function') { try { cancelMessageEdit(); } catch (e) { /* ignore */ } }
            });
        }
        modal.classList.add('visible');
        clearInterval(modal._cChatWatch);
        modal._cChatWatch = setInterval(() => {
            if (modal.classList.contains('visible')) return;
            clearInterval(modal._cChatWatch);
            modal._cChatWatch = null;
            const saved = !!modal._cChatSaved;
            modal._cChatSaved = false;
            if (modal._cChatHome && modal.parentElement === document.body) modal._cChatHome.appendChild(modal);
            if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
            cSync(true);
            if (saved && successText) cWxToast(successText);
        }, 200);
        setTimeout(() => {
            if (modal._cChatWatch) { clearInterval(modal._cChatWatch); modal._cChatWatch = null; }
        }, 120000);
    }

    function cEditMessage(mid) {
        if (typeof startMessageEdit !== 'function') { cWxToast('编辑模块未加载'); return; }
        startMessageEdit(mid);
        cOpenPhoneModalForChat(document.getElementById('message-edit-modal'), '已保存');
    }

    function cAddNewMessage(mid) {
        if (typeof startAddNewMessage !== 'function') { cWxToast('新增模块未加载'); return; }
        startAddNewMessage(mid);
        cOpenPhoneModalForChat(document.getElementById('message-edit-modal'), '已添加');
    }

    function cFidgetBubble(row) {
        const bubble = row && row.querySelector('.c-bub');
        const avatar = row && row.querySelector('.c-av');
        if (!window.BubbleGun || !bubble || !avatar) { cWxToast(window.BubbleGun ? '找不到目标' : '趣味互动模块未加载'); return; }
        try { window.BubbleGun.fire(bubble, avatar); } catch (e) { console.error('[CMode] bubble gun failed:', e); }
    }

    // 长按菜单图标：按微信参考图复刻（收藏=立体方块，多选=三行方块+横线+对勾，引用=白圆底双引号），其余用同套白色实心图形
    const C_WX_CTX_IC = {
        copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M8.7 6V5.2A1.7 1.7 0 0 1 10.4 3.5h7.9A1.7 1.7 0 0 1 20 5.2v7.9a1.7 1.7 0 0 1-1.7 1.7h-.8"/><rect x="4" y="7.6" width="11.2" height="13" rx="2.4" fill="currentColor"/></svg>',
        fav: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.6 21 7.7 12 12.8 3 7.7z"/><path fill="currentColor" d="M3.7 9.6 11.2 13.9v8.5L3.7 18.1z"/><path fill="currentColor" d="M20.3 9.6 12.8 13.9v8.5l7.5-4.3z"/></svg>',
        del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.2 4.2h5.6c.6 0 1 .4 1 1v1.4H8.2V5.2c0-.6.4-1 1-1z"/><path fill="currentColor" d="M4.4 7.4h15.2v1.9H4.4z"/><path fill="currentColor" d="M6.3 10h11.4l-.8 9.1c-.1 1-.9 1.7-1.9 1.7H9c-1 0-1.8-.7-1.9-1.7z"/><path fill="#4b4b4b" d="M10.1 12.4h1.5v6h-1.5zM12.4 12.4H14v6h-1.5z"/></svg>',
        multi: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect x="3" y="3.7" width="3.4" height="3.4"/><rect x="3" y="9.3" width="3.4" height="3.4"/><rect x="3" y="14.9" width="3.4" height="3.4"/><rect x="8.6" y="4.2" width="11.6" height="2.4"/><rect x="8.6" y="9.8" width="11.6" height="2.4"/><rect x="8.6" y="15.4" width="6.4" height="2.4"/></g><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter" d="m14.7 15.9 2.5 2.5 4.6-5.8"/></svg>',
        quote: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><g fill="#4b4b4b" transform="translate(-0.2 0)"><path d="M9.5 7.7 10.9 8.3 8.7 12h2.3v4.3H7.2v-5z"/><path transform="translate(6.7 0)" d="M9.5 7.7 10.9 8.3 8.7 12h2.3v4.3H7.2v-5z"/></g></svg>',
        edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.9 5.1 18.9 9.1M4.5 19.5l1-4.3L16.7 4a2.1 2.1 0 0 1 3 0l.3.3a2.1 2.1 0 0 1 0 3L8.8 18.5z"/><path d="M13.4 7.2 16.8 10.6"/></svg>',
        undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7 4.8 11.2 9 15.4"/><path d="M5 11.2h8.1a5.4 5.4 0 0 1 5.4 5.4v.8"/></svg>',
        photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.4"/><path d="m3.5 16 4.8-4.5 4.2 4 2.8-2.5 5.2 4.6"/><circle cx="16.2" cy="9.2" r="1.4" fill="currentColor" stroke="none"/></svg>',
        plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
        fidget: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M4 7.2A4.2 4.2 0 0 1 8.2 3h7.6A4.2 4.2 0 0 1 20 7.2v5.1a4.2 4.2 0 0 1-4.2 4.2h-4.2l-3.8 2.9c-.5.4-1.2 0-1.2-.6v-2.6A4.2 4.2 0 0 1 4 12.3zM8.3 11.4a1.15 1.15 0 1 0 0-2.3 1.15 1.15 0 0 0 0 2.3zM12 11.4a1.15 1.15 0 1 0 0-2.3 1.15 1.15 0 0 0 0 2.3zM15.7 11.4a1.15 1.15 0 1 0 0-2.3 1.15 1.15 0 0 0 0 2.3z"/><path fill="currentColor" d="M19.4 2.4l.4 1.2 1.2.4-1.2.4-.4 1.2-.4-1.2-1.2-.4 1.2-.4z"/></svg>',
        // 复刻微信「问小微」图标：左右两枚竖向白色圆点
        newchat: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect x="5.3" y="7.2" width="5.1" height="9.6" rx="2.55"/><rect x="13.6" y="7.2" width="5.1" height="9.6" rx="2.55"/></g></svg>',
        translate: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2.8" y="9" width="11.2" height="11" rx="1.8"/><rect x="9.8" y="3.8" width="11.4" height="11" rx="1.8" fill="#4b4b4b"/></g><text x="8.4" y="17.4" fill="currentColor" font-size="7.2" font-weight="600" font-family="PingFang SC,Microsoft YaHei,Arial,sans-serif" text-anchor="middle">文</text><text x="15.5" y="12" fill="currentColor" font-size="7.2" font-weight="700" font-family="Arial,sans-serif" text-anchor="middle">A</text></svg>',
        untranslate: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2.8" y="9" width="11.2" height="11" rx="1.8"/><rect x="9.8" y="3.8" width="11.4" height="11" rx="1.8" fill="#4b4b4b"/></g><text x="8.4" y="17.4" fill="currentColor" font-size="7.2" font-weight="600" font-family="PingFang SC,Microsoft YaHei,Arial,sans-serif" text-anchor="middle">文</text><text x="15.5" y="12" fill="currentColor" font-size="7.2" font-weight="700" font-family="Arial,sans-serif" text-anchor="middle">A</text><path d="M4.4 4.7 19.5 19.4" stroke="#4b4b4b" stroke-width="3.7" stroke-linecap="round"/><path d="M4.4 4.7 19.5 19.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        debug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.2" y="4.2" width="17.6" height="15.6" rx="3.6"/><path d="M7.4 9.6l2.8 2.4-2.8 2.4M12.6 14.8h4"/></svg>'
    };
    function cWxCtxIcon(key) { return C_WX_CTX_IC[key] || C_WX_CTX_IC.edit; }

    function cClearSelection() {
        if (!cSelBubble) return;
        const bubble = cSelBubble;
        cSelBubble = null;
        try {
            bubble.classList.remove('c-sel-on');
            const dots = bubble.querySelector('.c-sel-dots');
            if (dots) dots.remove();
            bubble.querySelectorAll('.c-sel-hl').forEach((sp) => {
                if (!sp.parentNode) return;
                while (sp.firstChild) sp.parentNode.insertBefore(sp.firstChild, sp);
                sp.remove();
            });
            bubble.normalize();
        } catch (e) { /* ignore */ }
    }

    // 微信式绿色文字选中：把气泡内每个文字节点包一层浅绿底，并挂首尾两个绿色圆点手柄
    function cSelectBubbleText(bubble) {
        cClearSelection();
        if (!bubble || !bubble.classList.contains('c-bub')) return;
        if (bubble.matches('.img, .stk, .voice, .call, .touch')) return;
        const walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT, null);
        const textNodes = [];
        while (walker.nextNode()) {
            const n = walker.currentNode;
            if (!n.nodeValue || !n.nodeValue.trim()) continue;
            textNodes.push(n);
        }
        if (!textNodes.length) return;
        textNodes.forEach((n) => {
            const span = document.createElement('span');
            span.className = 'c-sel-hl';
            n.parentNode.insertBefore(span, n);
            span.appendChild(n);
        });
        bubble.classList.add('c-sel-on');
        cSelBubble = bubble;
        try {
            const spans = bubble.querySelectorAll('.c-sel-hl');
            if (!spans.length) return;
            const rectOf = (el, which) => {
                const r = document.createRange();
                r.selectNodeContents(el);
                const rs = r.getClientRects();
                if (!rs.length) return null;
                return which === 'first' ? rs[0] : rs[rs.length - 1];
            };
            const fr = rectOf(spans[0], 'first');
            const lr = rectOf(spans[spans.length - 1], 'last');
            const br = bubble.getBoundingClientRect();
            if (!fr || !lr) return;
            const wrap = document.createElement('span');
            wrap.className = 'c-sel-dots';
            const mk = (x, y, cls) => {
                const d = document.createElement('i');
                d.className = 'c-sel-dot ' + cls;
                d.style.left = (x - br.left) + 'px';
                d.style.top = (y - br.top) + 'px';
                wrap.appendChild(d);
            };
            mk(fr.left + 1, fr.top + 2, 'start');
            mk(lr.right - 1, lr.bottom - 2, 'end');
            bubble.appendChild(wrap);
        } catch (e) { /* 手柄定位失败不影响高亮 */ }
    }

    function cCloseMessageMenu() {
        if (cCtxMenu) { cCtxMenu.remove(); cCtxMenu = null; }
        if (cCtxMask) { cCtxMask.remove(); cCtxMask = null; }
        cClearSelection();
    }

    function openCMessageMenu(row, x, y) {
        const app = document.getElementById('c-app');
        const chat = chatOf(currentChatId, currentChatType);
        const msg = row && row.dataset.mid ? findMsgById(row.dataset.mid) : null;
        if (!app || !row || !chat || !msg) return;
        // 清掉可能残留的 Phone 菜单/胶囊条，C 模式绝不展示贴表情胶囊与贴纸入口
        if (typeof removeContextMenu === 'function') { try { removeContextMenu(); } catch (e) { /* ignore */ } }
        cCloseMessageMenu();

        const bubble = row.querySelector('.c-bub') || row.querySelector('.c-pk, .c-tr, .c-song') || row;
        const text = cMsgPlainText(msg, chat);

        // 与 Phone 长按完全同源的判定：决定哪些功能真实可用（不编造微信专属功能，也不放贴贴纸）
        const isImageRecognitionMsg = msg.parts && msg.parts.some((p) => p.type === 'image');
        const isVoiceMessage = /\[.*?的语音：.*?\]/.test(msg.content);
        const isStickerMessage = /\[.*?的表情包：.*?\]|\[.*?发送的表情包：.*?\]/.test(msg.content);
        const isPhotoVideoMessage = /\[.*?发来的(?:照片\/视频|照片|视频)[：:].*?\]/.test(msg.content);
        const isTransferMessage = /\[.*?给你转账：.*?\]|\[.*?的转账：.*?\]|\[.*?向.*?转账：.*?\]/.test(msg.content);
        const isGiftMessage = /\[.*?送来的礼物：.*?\]|\[.*?向.*?送来了礼物：.*?\]/.test(msg.content);
        const invisibleRegex = chat.showStatusUpdateMsg
            ? /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]|\[.*?更换了头像\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?邀请了.*?进入了群聊\]|\[.*?已将.*?移出了群聊\]|\[.*?修改群名为：.*?\]|\[system-display:.*?\]/
            : /\[.*?(?:(?:接收|退回).*?的转账|.*?领取了.*?的红包.*?)\]|\[.*?更换了头像\]|\[.*?更新状态为\s*[：:].*?\]|\[.*?更新开屏语[：:].*?\]|\[.*?已接收礼物\]|\[system:.*?\]|\[.*?邀请.*?加入了群聊\]|\[.*?邀请了.*?进入了群聊\]|\[.*?已将.*?移出了群聊\]|\[.*?修改群名为：.*?\]|\[system-display:.*?\]/;
        const isInvisibleMessage = invisibleRegex.test(msg.content || '');
        const isWithdrawn = !!msg.isWithdrawn;
        const canEditText = !isImageRecognitionMsg && !isVoiceMessage && !isStickerMessage && !isPhotoVideoMessage && !isTransferMessage && !isGiftMessage && !isInvisibleMessage;
        const canFidget = !isInvisibleMessage && !isVoiceMessage && !isStickerMessage && !isPhotoVideoMessage && !isTransferMessage && !isGiftMessage;
        const hasKeepsake = !!(window.Keepsake && typeof window.Keepsake.add === 'function');

        // 第一行沿用微信长按布局（复制/收藏/删除/多选/引用），后面接 Phone 长按里真实存在的功能
        const items = [];
        if (!isWithdrawn && text) items.push({ t: '复制', ic: 'copy', run: () => cCopyText(text) });
        if (!isWithdrawn && hasKeepsake) items.push({ t: '收藏', ic: 'fav', run: () => cFavoriteMessages(chat, [msg.id]) });
        items.push({ t: '删除', ic: 'del', run: () => cDeleteSingleMessage(msg.id) });
        items.push({ t: '多选', ic: 'multi', run: () => enterCMultiSelect(msg.id) });
        if (!isWithdrawn && !isInvisibleMessage) items.push({ t: '引用', ic: 'quote', run: () => cStartQuoteReply(msg.id) });
        const canTranslate = !!text && !isImageRecognitionMsg && !isVoiceMessage && !isStickerMessage && !isPhotoVideoMessage && !isTransferMessage && !isGiftMessage && !isInvisibleMessage;
        if (!isWithdrawn && canTranslate) {
            const tr = cTrans.get(msg.id);
            const trOpen = !!(tr && tr.open);
            items.push({ t: trOpen ? '取消翻译' : '翻译', ic: trOpen ? 'untranslate' : 'translate', run: () => trOpen ? cCancelTranslation(msg.id) : cTranslateMessage(msg.id) });
        }
        if (!isWithdrawn) {
            if (canEditText) items.push({ t: '编辑', ic: 'edit', run: () => cEditMessage(msg.id) });
            if (msg.role === 'user') items.push({ t: '撤回', ic: 'undo', run: () => cWithdrawMessage(msg.id) });
            if (msg.role === 'assistant') {
                items.push({ t: '接收照片', ic: 'photo', run: () => { if (typeof receiveAirDropPhoto === 'function') receiveAirDropPhoto(msg.id); else cWxToast('投送模块未加载'); } });
                items.push({ t: '新增', ic: 'plus', run: () => cAddNewMessage(msg.id) });
            }
        }
        // 从这条消息起开一个新窗口（复刻微信「问小微」双圆点图标）；「哒哒哒」「进入/退出调试」按需求在 C 微信风菜单中隐藏
        items.push({ t: '新窗口', ic: 'newchat', run: () => cNewWindowAtMessage(msg.id) });
        if (!items.length) return;

        if (text) cSelectBubbleText(bubble);

        const mask = document.createElement('div');
        mask.className = 'c-wx-ctx-mask';
        mask.addEventListener('click', cCloseMessageMenu);
        mask.addEventListener('contextmenu', (e) => { e.preventDefault(); cCloseMessageMenu(); });
        app.appendChild(mask);
        cCtxMask = mask;

        let gridHtml = '';
        items.forEach((it, i) => {
            if (i > 0 && i % 5 === 0) gridHtml += '<span class="c-wx-ctx-sep" aria-hidden="true"></span>';
            gridHtml += '<button type="button" class="c-wx-ctx-item" data-i="' + i + '" data-ic="' + esc(it.ic) + '">' +
                '<span class="c-wx-ctx-ic">' + cWxCtxIcon(it.ic) + '</span>' +
                '<span class="c-wx-ctx-t">' + esc(it.t) + '</span></button>';
        });
        const menu = document.createElement('div');
        menu.className = 'c-wx-ctx tail-down';
        menu.innerHTML = '<div class="c-wx-ctx-grid">' + gridHtml + '</div><span class="c-wx-ctx-tail" aria-hidden="true"></span>';
        app.appendChild(menu);
        cCtxMenu = menu;

        const aRect = app.getBoundingClientRect();
        const bRect = bubble.getBoundingClientRect();
        const appW = app.clientWidth || window.innerWidth;
        const appH = app.clientHeight || window.innerHeight;
        const mw = menu.offsetWidth;
        const mh = menu.offsetHeight;
        let left = bRect.left - aRect.left + bRect.width / 2 - mw / 2;
        left = Math.max(12, Math.min(left, appW - mw - 12));
        let top = bRect.top - aRect.top - mh - 14;
        let tail = 'down';
        if (top < 8) {
            top = bRect.bottom - aRect.top + 14;
            tail = 'up';
        }
        if (top + mh > appH - 8) top = Math.max(8, appH - mh - 8);
        menu.style.left = Math.round(left) + 'px';
        menu.style.top = Math.round(top) + 'px';
        menu.classList.toggle('tail-down', tail === 'down');
        menu.classList.toggle('tail-up', tail === 'up');
        const tx = bRect.left - aRect.left + bRect.width / 2 - left;
        menu.style.setProperty('--ctx-tail-x', Math.round(Math.max(22, Math.min(mw - 22, tx))) + 'px');

        menu.querySelectorAll('.c-wx-ctx-item').forEach((btn) => btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const it = items[+btn.dataset.i];
            if (!it) return;
            cCloseMessageMenu();
            try { it.run(); } catch (e) { console.error('[CMode] msg menu action failed:', e); }
        }));
        try { if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('medium'); } catch (e) { /* ignore */ }
    }

    function cDeleteSingleMessage(mid) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (typeof purgeDeletedMessages !== 'function') { cToast('删除模块未加载'); return; }
        cCaptureMessageAnchor(new Set([mid]));
        const removed = purgeDeletedMessages(chat, new Set([mid]));
        if (!removed) { cToast('消息不存在'); return; }
        readIds.delete(mid);
        if (currentChatType === 'private' && typeof recalculateChatStatus === 'function') {
            try { recalculateChatStatus(chat); } catch (e) { /* ignore */ }
        }
        // 先立即重绘聊天页，别等 saveData 的 700ms 防抖 + IndexedDB 整表写入后再消失
        try { cSync(true); } catch (e) { console.warn('[CMode] delete render failed:', e); }
        cWxToast('已删除');
        Promise.resolve()
            .then(() => saveData())
            .catch(() => { })
            .then(() => {
                if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
            });
    }

    // ---------- 引用回复（复用 B 的 currentQuoteInfo，输入栏上方挂 C 自己的引用条） ----------
    function cQuoteInfoFor(msg, chat) {
        let senderName = '';
        let senderId = '';
        if (msg.role === 'user') {
            senderName = (currentChatType === 'private')
                ? ((chat.myRemarkName && chat.myRemarkName.trim()) || chat.myName || 'User')
                : ((chat.me && chat.me.nickname) || '我');
            senderId = 'user_me';
        } else if (currentChatType === 'private') {
            senderName = chat.remarkName || chat.realName || chat.name || 'TA';
            senderId = chat.id;
        } else {
            const sender = (window.findGroupMember || function (c, i) { return (c.members || []).find(m => m.id === i); })(chat, msg.senderId, msg);
            senderName = sender ? (sender.groupNickname || sender.name || '未知成员') : '未知成员';
            senderId = sender ? sender.id : 'unknown';
        }
        let previewContent = String(msg.content || '');
        const m = previewContent.match(/\[.*?的消息：([\s\S]+?)\]/);
        if (m) previewContent = m[1];
        else if (/\[.*?(?:发送的)?表情包：.*?\]/.test(previewContent)) previewContent = '[表情包]';
        else if (/\[.*?的语音：.*?\]/.test(previewContent)) previewContent = '[语音]';
        else if (/\[.*?发来的(?:照片\/视频|照片|视频)：.*?\]/.test(previewContent)) previewContent = '[照片/视频]';
        else if (msg.parts && msg.parts.some(p => p.type === 'image')) previewContent = '[图片]';
        return { id: msg.id, senderId, senderName, content: previewContent.substring(0, 100) };
    }

    // 消息气泡下方灰色引用条：解析被引用那句话的发送者名字
    function cQuoteSenderName(msg, chat) {
        const q = msg.quote || {};
        const myName = (currentChatType === 'private')
            ? ((chat.myRemarkName && String(chat.myRemarkName).trim()) || chat.myName || '我')
            : ((chat.me && chat.me.nickname) || '我');
        if (q.senderId === 'user_me') return myName;
        if (currentChatType === 'private') {
            return msg.role === 'user'
                ? (chat.remarkName || chat.realName || chat.name || 'TA')
                : myName;
        }
        if (q.senderId) {
            const m = (typeof window.findGroupMember === 'function')
                ? window.findGroupMember(chat, q.senderId, q)
                : (chat.members || []).find(x => x.id === q.senderId);
            if (m) return m.groupNickname || m.realName || m.name || '未知成员';
            if (q.senderName) return String(q.senderName);
        }
        const orig = q.messageId ? (chat.history || []).find(x => x.id === q.messageId) : null;
        if (orig) {
            if (orig.role === 'user') return myName;
            const om = (typeof window.findGroupMember === 'function')
                ? window.findGroupMember(chat, orig.senderId, orig)
                : (chat.members || []).find(x => x.id === orig.senderId);
            if (om) return om.groupNickname || om.realName || om.name || '未知成员';
            if (orig.senderName) return String(orig.senderName);
        }
        return msg.role === 'user' ? (chat.name || 'TA') : myName;
    }

    function cStartQuoteReply(mid) {
        const chat = chatOf(currentChatId, currentChatType);
        const msg = findMsgById(mid);
        if (!chat || !msg) return;
        const q = cQuoteInfoFor(msg, chat);
        currentQuoteInfo = q;
        const lbl = document.getElementById('c-quote-lbl');
        const txt = document.getElementById('c-quote-txt');
        const bar = document.getElementById('c-quote');
        if (lbl) lbl.textContent = q.senderName + '：';
        if (txt) txt.textContent = q.content;
        if (bar) bar.classList.add('on');
        const bbar = document.getElementById('reply-preview-bar');
        if (bbar) bbar.classList.remove('visible');
        try { if (typeof closeSheets === 'function') closeSheets(); } catch (e) { /* ignore */ }
        const inp = document.getElementById('c-inp');
        if (inp) { try { inp.focus(); } catch (e) { /* ignore */ } }
    }

    function cClearQuote() {
        currentQuoteInfo = null;
        const bar = document.getElementById('c-quote');
        if (bar) bar.classList.remove('on');
        const bbar = document.getElementById('reply-preview-bar');
        if (bbar) bbar.classList.remove('visible');
    }

    // ---------- C 模式多选（照微信：顶栏取消 + 底部 5 个纯图标按钮；仅收藏/删除可用） ----------
    function cMultiUpdateBar() {
        const n = cMultiSel.size;
        const el = document.getElementById('c-ms-n');
        if (el) el.textContent = String(n);
        const t = document.getElementById('c-name');
        if (cMultiMode && t) t.textContent = '已选择 ' + n + ' 条';
    }

    function cEnsureMultiBar() {
        const cv = document.getElementById('c-cv');
        if (!cv) return null;
        let bar = document.getElementById('c-msbar');
        if (bar) { cMultiUpdateBar(); return bar; }
        bar = document.createElement('div');
        bar.id = 'c-msbar';
        bar.className = 'c-msbar';
        // 图标顺序照微信参考图：转发 / 复制 / 收藏(方块) / 删除(垃圾桶) / 更多(···)
        const ico = {
            fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.6 5.3 19.6 10.8l-6 5.5v-3.2c-4.9-.2-8.2 1.6-10.4 5.6.1-6.2 3.4-10.4 10.4-11V5.3Z"/></svg>',
            copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.2" y="4" width="11.3" height="14" rx="1.3"/><rect x="4.5" y="7.6" width="11.3" height="12.4" rx="1.3" fill="var(--c-msbar-bg, #f7f7f7)"/></svg>',
            fav: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.4 20 7.9v8.2L12 20.6 4 16.1V7.9z"/><path d="M4 7.9 12 12.3l8-4.4M12 12.3v8.3"/></svg>',
            del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.3 6.8h15.4M9.2 6.8V4.5h5.6v2.3M6.4 6.8l.9 12.8h9.4l.9-12.8M10 10.4v5.6M14 10.4v5.6"/></svg>',
            more: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><circle cx="5.2" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="18.8" cy="12" r="1.8"/></svg>'
        };
        bar.innerHTML = '<div class="c-msbar-in">' +
            '<button type="button" class="c-ms-act" data-ms="fwd" aria-label="转发"><span class="c-ms-ic">' + ico.fwd + '</span></button>' +
            '<button type="button" class="c-ms-act" data-ms="copy" aria-label="复制"><span class="c-ms-ic">' + ico.copy + '</span></button>' +
            '<button type="button" class="c-ms-act" data-ms="fav" aria-label="收藏"><span class="c-ms-ic">' + ico.fav + '</span></button>' +
            '<button type="button" class="c-ms-act" data-ms="del" aria-label="删除"><span class="c-ms-ic">' + ico.del + '</span></button>' +
            '<button type="button" class="c-ms-act" data-ms="more" aria-label="更多"><span class="c-ms-ic">' + ico.more + '</span></button>' +
            '</div>';
        cv.appendChild(bar);
        // 底栏按钮按压反馈：pointerdown 立刻加 .is-pressing，松手后保留 90ms 再收起（避免 iOS 上 :active 不生效）
        if (!window.__cMsPressBound) {
            window.__cMsPressBound = true;
            const clearMsPress = (delay) => {
                clearTimeout(window.__cMsPressTimer);
                window.__cMsPressTimer = setTimeout(() => {
                    document.querySelectorAll('#c-msbar .c-ms-act.is-pressing').forEach((x) => x.classList.remove('is-pressing'));
                }, delay || 0);
            };
            document.addEventListener('pointerdown', (e) => {
                const btn = e.target && e.target.closest ? e.target.closest('#c-msbar .c-ms-act') : null;
                if (!btn) return;
                clearTimeout(window.__cMsPressTimer);
                btn.classList.add('is-pressing');
            }, { passive: true });
            document.addEventListener('pointerup', () => clearMsPress(90), { passive: true });
            document.addEventListener('pointercancel', () => clearMsPress(0), { passive: true });
        }
        bar.addEventListener('click', (e) => {
            const b = e.target.closest('[data-ms]');
            if (!b) return;
            const act = b.dataset.ms;
            // 只有第 3 个（收藏）和第 4 个（删除）有功能，其余先不接
            if (act === 'fav') cMultiFavorite();
            else if (act === 'del') cMultiDelete();
        });
        cMultiUpdateBar();
        return bar;
    }

    function cApplyMultiState(list) {
        if (!cMultiMode || !list) return;
        const ids = new Set();
        list.querySelectorAll('.c-row[data-mid]').forEach((row) => {
            const mid = row.dataset.mid;
            ids.add(mid);
            let chk = row.querySelector('.c-ms-chk');
            if (!chk) {
                chk = document.createElement('button');
                chk.type = 'button';
                chk.className = 'c-ms-chk';
                chk.setAttribute('aria-label', '选择消息');
                chk.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="5,12.5 10,17.5 19,7.5"/></svg>';
                row.appendChild(chk);
            }
            const on = cMultiSel.has(mid);
            chk.classList.toggle('on', on);
            row.classList.toggle('c-ms-sel', on);
        });
        Array.from(cMultiSel).forEach((id) => { if (!ids.has(id)) cMultiSel.delete(id); });
        cMultiUpdateBar();
    }

    function toggleCMultiMsg(mid) {
        if (!cMultiMode || !mid) return;
        if (cMultiSel.has(mid)) cMultiSel.delete(mid); else cMultiSel.add(mid);
        const row = document.querySelector('#c-list .c-row[data-mid="' + String(mid).replace(/"/g, '\\"') + '"]');
        if (row) {
            const on = cMultiSel.has(mid);
            row.classList.toggle('c-ms-sel', on);
            const chk = row.querySelector('.c-ms-chk');
            if (chk) chk.classList.toggle('on', on);
        }
        cMultiUpdateBar();
    }

    function enterCMultiSelect(mid) {
        if (cMultiMode) exitCMultiSelect();
        cMultiMode = true;
        cMultiSel = new Set();
        if (mid) cMultiSel.add(mid);
        const cv = document.getElementById('c-cv');
        if (cv) cv.classList.add('c-ms-on');
        const nameEl = document.getElementById('c-name');
        cMultiPrevTitle = nameEl ? nameEl.textContent : '';
        cEnsureMultiBar();
        const list = document.getElementById('c-list');
        if (list) cApplyMultiState(list);
        cMultiUpdateBar();
        try { if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light'); } catch (e) { /* ignore */ }
    }

    function exitCMultiSelect() {
        if (!cMultiMode) return;
        cMultiMode = false;
        cMultiSel.clear();
        const cv = document.getElementById('c-cv');
        if (cv) cv.classList.remove('c-ms-on');
        const bar = document.getElementById('c-msbar');
        if (bar) bar.remove();
        const nameEl = document.getElementById('c-name');
        if (nameEl) {
            const chat = chatOf(currentChatId, currentChatType);
            if (chat) cApplyHeaderName(chat);
            else nameEl.textContent = cMultiPrevTitle || nameEl.textContent;
        }
        const list = document.getElementById('c-list');
        if (list) {
            list.querySelectorAll('.c-ms-chk').forEach(el => el.remove());
            list.querySelectorAll('.c-row.c-ms-sel').forEach(el => el.classList.remove('c-ms-sel'));
        }
    }

    async function cMultiFavorite() {
        if (!cMultiMode || !cMultiSel.size) { cWxToast('请先选择消息'); return; }
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { exitCMultiSelect(); return; }
        const ids = Array.from(cMultiSel);
        exitCMultiSelect();
        await cFavoriteMessages(chat, ids);
    }

    async function cMultiDelete() {
        if (!cMultiMode || !cMultiSel.size) { cWxToast('请先选择消息'); return; }
        const n = cMultiSel.size;
        const sure = await cWxConfirm({ title: '删除消息', text: '删除选中的 ' + n + ' 条消息？', okText: '删除', danger: true });
        if (!sure) return;
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { exitCMultiSelect(); return; }
        if (typeof purgeDeletedMessages !== 'function') { cWxToast('删除模块未加载'); return; }
        const ids = new Set(cMultiSel);
        cCaptureMessageAnchor(ids);
        purgeDeletedMessages(chat, ids);
        ids.forEach((id) => readIds.delete(id));
        if (currentChatType === 'private' && typeof recalculateChatStatus === 'function') {
            try { recalculateChatStatus(chat); } catch (e) { /* ignore */ }
        }
        exitCMultiSelect();
        // 先把界面上的消息立即拿掉（cSync 只重画当前可见的最近 50 条）；
        // saveData() 有 700ms 防抖且可能整表写 IndexedDB，绝不能等它回包才重绘，否则要卡好几秒
        try { cSync(true); } catch (e) { console.warn('[CMode] multi delete render failed:', e); }
        cWxToast('已删除 ' + n + ' 条消息');
        Promise.resolve()
            .then(() => saveData())
            .catch(() => { })
            .then(() => {
                if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
            });
    }

    // ==================== C 模式内复用的 Phone 弹窗（酒馆认证等） ====================
    // 这些弹窗在 .phone-screen（fixed 层叠上下文）里，z-index 再高也压不过 #c-app。
    // 打开时先搬到 body 直属（同一层叠上下文），关掉后搬回原位并刷新 C 主页列表。
    function watchPhoneModalClose(modal) {
        if (!modal || modal._cWatch) return;
        modal._cWatch = true;
        const tick = setInterval(() => {
            if (!document.body.contains(modal) || !modal.classList.contains('visible')) {
                clearInterval(tick);
                modal._cWatch = false;
                if (modal._cHome && modal.parentElement === document.body) modal._cHome.appendChild(modal);
                try { renderCHome(true); } catch (e) { /* ignore */ }
            }
        }, 400);
        // 兜底：60 秒后无论如何停掉轮询
        setTimeout(() => { clearInterval(tick); modal._cWatch = false; }, 60000);
    }
    function showCPhoneModal(modal) {
        if (!modal) return;
        if (!modal._cBackdropBound) {
            modal._cBackdropBound = true;
            modal.addEventListener('click', function (ev) { if (ev.target === modal) modal.classList.remove('visible'); });
        }
        if (modal.parentElement !== document.body) { modal._cHome = modal.parentElement; document.body.appendChild(modal); }
        modal.classList.add('visible');
        watchPhoneModalClose(modal);
    }

    // ==================== 发起群聊（微信风：取消 / 发起群聊 / 完成 + 分组列表 + 右侧字母索引） ====================
    const C_GC_INDEX = 'ABCDEFGHIJKLMNOPQRSTWXYZ'.split('').concat('#');

    function cGcRowHtml(x) {
        const nm = displayName(x.chat) || x.chat.realName || '未命名';
        return '<button type="button" class="c-gc-row" data-cgc-id="' + esc(x.id) + '" aria-pressed="false">' +
            '<span class="c-gc-chk">' + IC.check + '</span>' +
            av2(convAvatar(x), nm, 'c-gc-av') +
            '<span class="c-gc-nm">' + esc(nm) + '</span></button>';
    }

    function cGcListHtml(q) {
        const chars = (db.characters || []).map(c => ({ id: c.id, type: 'private', chat: c }))
            .filter(x => displayName(x.chat) || x.chat.realName);
        const query = String(q || '').trim().toLowerCase();
        let list = chars;
        if (query) {
            list = chars.filter(x => [displayName(x.chat), x.chat.realName].some(s => String(s || '').toLowerCase().indexOf(query) >= 0));
        }
        if (!list.length) return '<div class="c-gc-none">' + (query ? '没有找到相关联系人' : '还没有可选择的联系人') + '</div>';
        list.sort((a, b) => (displayName(a.chat) || '').localeCompare(displayName(b.chat) || '', 'zh-CN'));
        if (query) return '<div class="c-gc-flat">' + list.map(cGcRowHtml).join('') + '</div>';
        const groups = {};
        list.forEach(x => {
            const k = pinyinInitial(displayName(x.chat) || x.chat.realName || '');
            (groups[k] || (groups[k] = [])).push(x);
        });
        return C_GC_INDEX.filter(k => groups[k] && groups[k].length).map(k =>
            '<div class="c-gc-sec" data-k="' + k + '">' + k + '</div>' + groups[k].map(cGcRowHtml).join('')
        ).join('');
    }

    function cGcIdxHtml() {
        let h = '<div class="c-cidx c-gc-idx" id="c-gc-idx">';
        h += '<span class="c-cidx-i c-cidx-search" data-k="search">' + IC.search + '</span>';
        C_GC_INDEX.forEach(k => { h += '<span class="c-cidx-i" data-k="' + k + '">' + k + '</span>'; });
        h += '</div>';
        return h;
    }

    async function createCGroupFromSelection(ids) {
        const chosen = (db.characters || []).filter(c => ids.indexOf(c.id) >= 0);
        if (!chosen.length) return;
        const names = chosen.map(c => displayName(c) || c.realName || '未命名');
        const groupName = names.length === 1
            ? names[0] + '的群聊'
            : names.slice(0, 4).join('、') + (names.length > 4 ? '等' : '');
        const firstChar = (db.characters || [])[0] || null;
        const newGroup = {
            id: `group_${Date.now()}`,
            name: groupName,
            avatar: 'https://i.postimg.cc/fTLCngk1/image.jpg',
            me: {
                nickname: (firstChar && firstChar.myName) ? firstChar.myName : 'user',
                persona: firstChar ? firstChar.myPersona : '',
                avatar: (firstChar && firstChar.myAvatar) || (typeof window.defaultCharAvatar === 'function' ? window.defaultCharAvatar() : '')
            },
            members: chosen.map(char => ({
                id: `member_${char.id}`,
                originalCharId: char.id,
                realName: char.realName,
                groupNickname: char.remarkName,
                persona: char.persona,
                avatar: char.avatar
            })),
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
        if (!Array.isArray(db.groups)) db.groups = [];
        db.groups.push(newGroup);
        try { await saveData(); } catch (e) { console.error('[CMode] group save failed:', e); }
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
        if (typeof renderContactList === 'function') { try { renderContactList(); } catch (e) { /* ignore */ } }
        closeCPage();
        try { renderCHome(true); } catch (e) { /* ignore */ }
        cToast('群聊“' + groupName + '”创建成功');
    }

    function openCGroupCreate() {
        const selected = new Set();
        function syncOK() {
            const r = document.getElementById('c-page-r');
            if (!r) return;
            const off = selected.size === 0;
            r.disabled = off;
            r.classList.toggle('off', off);
        }
        openCPage({
            title: '发起群聊',
            leftText: '取消',
            okText: '完成',
            okDisabled: true,
            groupCreate: true,
            html: '<div class="c-nf-searchwrap c-gc-searchwrap"><div class="c-nf-search">' + IC.search +
                '<input id="c-gc-q" type="text" autocomplete="off" enterkeyhint="search" placeholder="搜索"></div></div>' +
                '<div class="c-gc-list" id="c-gc-list">' + cGcListHtml('') + '</div>' + cGcIdxHtml(),
            onOpen: function (body) {
                const list = body.querySelector('#c-gc-list');
                const q = body.querySelector('#c-gc-q');
                const sbox = body.querySelector('.c-nf-search');
                const idx = body.querySelector('#c-gc-idx');
                if (!list || !idx) return;
                const updateRows = () => {
                    list.querySelectorAll('.c-gc-row').forEach(row => {
                        const on = selected.has(row.dataset.cgcId);
                        row.classList.toggle('on', on);
                        row.setAttribute('aria-pressed', on ? 'true' : 'false');
                    });
                };
                list.addEventListener('click', (e) => {
                    const row = e.target.closest && e.target.closest('.c-gc-row');
                    if (!row) return;
                    const id = row.dataset.cgcId;
                    if (selected.has(id)) selected.delete(id); else selected.add(id);
                    updateRows();
                    syncOK();
                });
                if (q) {
                    q.addEventListener('input', () => {
                        if (sbox) sbox.classList.toggle('has-val', !!q.value);
                        list.innerHTML = cGcListHtml(q.value);
                        list.scrollTop = 0;
                        updateRows();
                    });
                }
                let drag = false;
                const mark = (it) => {
                    idx.querySelectorAll('.c-cidx-i.on').forEach(x => { if (x !== it) x.classList.remove('on'); });
                    if (it) it.classList.add('on');
                };
                const jump = (k) => {
                    if (k === 'search') {
                        list.scrollTop = 0;
                        if (q) { try { q.focus(); } catch (e) { /* ignore */ } }
                        return;
                    }
                    // 搜索状态下按字母：先退出搜索，再跳到对应分组
                    if (q && q.value) {
                        q.value = '';
                        if (sbox) sbox.classList.remove('has-val');
                        list.innerHTML = cGcListHtml('');
                        updateRows();
                    }
                    const sec = list.querySelector('.c-gc-sec[data-k="' + k + '"]');
                    if (!sec) return;
                    const top = sec.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
                    list.scrollTop = Math.max(0, top);
                };
                const go = (it) => { if (!it) return; mark(it); jump(it.dataset.k); };
                idx.addEventListener('pointerdown', (e) => {
                    const it = e.target.closest && e.target.closest('.c-cidx-i');
                    if (!it) return;
                    drag = true;
                    try { idx.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
                    e.preventDefault();
                    go(it);
                });
                idx.addEventListener('pointermove', (e) => {
                    if (!drag) return;
                    e.preventDefault();
                    const el = document.elementFromPoint(e.clientX, e.clientY);
                    const it = el && el.closest ? el.closest('.c-cidx-i') : null;
                    if (it && idx.contains(it)) go(it);
                });
                ['pointerup', 'pointercancel'].forEach(ev => idx.addEventListener(ev, () => {
                    if (!drag) return;
                    drag = false;
                    mark(null);
                }));
                updateRows();
                syncOK();
            },
            onOk: async function () {
                if (!selected.size) return;
                await createCGroupFromSelection(Array.from(selected));
            }
        });
    }

    // ==================== 添加朋友（微信风创建角色页，不再借用 Phone 的白色弹窗） ====================
    let cAfPersona = '';
    let cAfPersonaFile = '';

    function openCAddFriend() {
        cAfPersona = '';
        cAfPersonaFile = '';
        function syncOK() {
            const r = document.getElementById('c-page-r');
            if (!r) return;
            const real = document.getElementById('c-af-real');
            const remark = document.getElementById('c-af-remark');
            const my = document.getElementById('c-af-my');
            const ok = !!(real && remark && my &&
                real.value.trim() && remark.value.trim() && (my.value.trim() || cAfPersona));
            r.disabled = !ok;
            r.classList.toggle('off', !ok);
        }
        openCPage({
            title: '添加朋友',
            leftText: '取消',
            okText: '创建',
            okDisabled: true,
            addFriend: true,
            html: '<div class="c-af-wrap">' +
                '<div class="c-af-card">' +
                '<div class="c-af-row"><label for="c-af-real">好友名字</label><input id="c-af-real" type="text" autocomplete="off" placeholder="好友的真实名字"></div>' +
                '<div class="c-af-row"><label for="c-af-remark">好友备注</label><input id="c-af-remark" type="text" autocomplete="off" placeholder="你对好友的称呼"></div>' +
                '<div class="c-af-row"><label for="c-af-my">我的姓名</label><input id="c-af-my" type="text" autocomplete="off" placeholder="你希望好友如何称呼你"></div>' +
                '</div>' +
                '<div class="c-af-card">' +
                '<button type="button" class="c-af-cell" id="c-af-txt-btn"><span class="c-af-cell-t">上传人设（TXT / Word）</span><span class="c-af-cell-v" id="c-af-txt-v">TXT / DOCX</span><span class="c-chev">' + IC.chev + '</span></button>' +
                '<button type="button" class="c-af-cell" id="c-af-cardbtn"><span class="c-af-cell-t">导入酒馆角色卡</span><span class="c-af-cell-v">PNG / JSON</span><span class="c-chev">' + IC.chev + '</span></button>' +
                '</div>' +
                '<input type="file" id="c-af-txt" accept=".txt,.docx,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" style="display:none">' +
                '</div>',
            onOpen: function (body) {
                const real = body.querySelector('#c-af-real');
                const remark = body.querySelector('#c-af-remark');
                const my = body.querySelector('#c-af-my');
                const txtBtn = body.querySelector('#c-af-txt-btn');
                const txtInput = body.querySelector('#c-af-txt');
                const txtVal = body.querySelector('#c-af-txt-v');
                const cardBtn = body.querySelector('#c-af-cardbtn');
                [real, remark, my].forEach(el => { if (el) el.addEventListener('input', syncOK); });
                if (txtBtn && txtInput) {
                    txtBtn.addEventListener('click', () => txtInput.click());
                    txtInput.addEventListener('change', async () => {
                        const file = txtInput.files && txtInput.files[0];
                        txtInput.value = '';
                        if (!file) return;
                        if (!/\.(txt|docx)$/i.test(file.name || '')) { cToast('只支持 .txt / .docx 文件'); return; }
                        try {
                            let text = '';
                            const isDocx = /\.docx$/i.test(file.name || '');
                            if (isDocx) {
                                if (typeof window.readPersonaFileText === 'function') {
                                    if (txtVal) txtVal.textContent = '正在读取 Word…';
                                    text = await window.readPersonaFileText(file);
                                } else {
                                    if (typeof window.ensureMammothLoaded === 'function') await window.ensureMammothLoaded();
                                    if (typeof mammoth === 'undefined') throw new Error('Word 解析组件未加载');
                                    const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
                                    text = String((r && r.value) || '').replace(/\n{3,}/g, '\n\n').trim();
                                }
                            } else if (typeof readTxtFile === 'function') text = await readTxtFile(file);
                            else text = await file.text();
                            text = String(text || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
                            if (!text) { if (txtVal) { txtVal.textContent = 'TXT / DOCX'; txtVal.classList.remove('on'); } cToast('这个文件里没有文字内容'); return; }
                            cAfPersona = String(text);
                            cAfPersonaFile = file.name;
                            if (txtVal) { txtVal.textContent = file.name; txtVal.classList.add('on'); }
                            if (real && !real.value.trim()) real.value = 'char';
                            if (remark && !remark.value.trim()) remark.value = 'char';
                            if (my) my.placeholder = '可留空';
                            cToast(isDocx ? 'Word 文档已载入，创建后自动写入人设' : 'TXT 已载入，创建后自动写入人设');
                            syncOK();
                        } catch (e) {
                            console.error('[CMode] persona file read failed:', e);
                            if (txtVal) { txtVal.textContent = 'TXT / DOCX'; txtVal.classList.remove('on'); }
                            cToast('人设文件读取失败：' + String(e && e.message || '请重试'));
                        }
                    });
                }
                if (cardBtn) {
                    cardBtn.addEventListener('click', () => {
                        const cardInput = document.getElementById('character-card-input');
                        if (!cardInput) { cToast('导入组件未加载，请刷新页面'); return; }
                        closeCPage();
                        if (db.stUnlocked) { cardInput.click(); return; }
                        const unlockModal = document.getElementById('st-unlock-modal');
                        if (unlockModal) showCPhoneModal(unlockModal);
                        else cardInput.click();
                    });
                }
                syncOK();
            },
            onOk: async function () {
                const realEl = document.getElementById('c-af-real');
                const remarkEl = document.getElementById('c-af-remark');
                const myEl = document.getElementById('c-af-my');
                if (!realEl || !remarkEl || !myEl) return;
                const realName = realEl.value.trim();
                const remarkName = remarkEl.value.trim();
                const myName = myEl.value.trim();
                if (!realName || !remarkName) { cToast('请填写好友名字和好友备注'); return; }
                if (!myName && !cAfPersona) { cToast('请填写我的姓名'); return; }
                const newChar = {
                    peekData: {},
                    id: `char_${Date.now()}`,
                    realName: realName,
                    remarkName: remarkName,
                    persona: cAfPersona,
                    avatar: (typeof window.defaultCharAvatar === 'function' ? window.defaultCharAvatar() : ''),
                    myName: myName || 'user',
                    myRemarkName: '',
                    myPersona: '',
                    myAvatar: (typeof window.defaultCharAvatar === 'function' ? window.defaultCharAvatar() : ''),
                    theme: 'white_pink',
                    maxMemory: 100,
                    chatBg: '',
                    history: [],
                    isPinned: false,
                    status: '在线',
                    worldBookIds: [],
                    useCustomBubbleCss: false,
                    customBubbleCss: '',
                    bilingualBubbleStyle: 'under',
                    koreanModeEnabled: false,
                    unreadCount: 0,
                    memoryJournals: [],
                    journalWorldBookIds: [],
                    peekScreenSettings: { wallpaper: '', customIcons: {}, unlockAvatar: '' },
                    lastUserMessageTimestamp: null,
                    statusPanel: {
                        enabled: false,
                        promptSuffix: '',
                        regexPattern: '',
                        replacePattern: '',
                        historyLimit: 3,
                        currentStatusRaw: '',
                        currentStatusHtml: '',
                        history: []
                    },
                    autoReply: { enabled: false, interval: 60, lastTriggerTime: 0 },
                    communitySettings: { enabled: true, allowComment: true }
                };
                if (!Array.isArray(db.characters)) db.characters = [];
                db.characters.push(newChar);
                try { await saveData(); } catch (e) { console.error('[CMode] character save failed:', e); }
                if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
                if (typeof renderContactList === 'function') { try { renderContactList(); } catch (e) { /* ignore */ } }
                closeCPage();
                try { renderCHome(true); } catch (e) { /* ignore */ }
                cToast('好友“' + remarkName + '”添加成功');
                if (typeof promptForBackupIfNeeded === 'function') {
                    try { promptForBackupIfNeeded('new_char'); } catch (e) { /* ignore */ }
                }
            }
        });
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
                const all = Array.prototype.slice.call(imgInput.files || []);
                imgInput.value = '';
                if (!all.length) return;
                // 一次最多发 9 张（微信同款上限）；多选超出的不硬塞，避免 iPhone 一口气解码太多大图卡死/闪退
                const files = all.slice(0, 9);
                if (all.length > files.length && typeof showToast === 'function') showToast('一次最多发 9 张，已取前 9 张');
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
                        // 一张一张来，中间让出主线程，给上一张大图的解码内存一点回收时间
                        await new Promise(resolve => setTimeout(resolve, 0));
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
    const cVoiceTxtOpen = new Set();   // 语音点开后展开「转文字」气泡的消息 id
    const cRecallOpen = new Set();     // 角色撤回消息点开后展开原文的消息 id
    const cTrans = new Map();          // 微信风「翻译」：mid -> { open, loading, text, token }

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
        // 立刻收尾并先关掉按住浮层；语音气泡先插进去，录音编码/转码在后台补
        const stopPromise = holdStopRec(st);
        hold = null;
        const el = recEl();
        if (el) {
            el.classList.remove('on');
            el.classList.remove('cancel');
            el.classList.remove('text');
        }
        if (target === 'cancel') { try { await stopPromise; } catch (e) {} return; }
        if (st.noMic) { st.drop = true; try { await stopPromise; } catch (e) {} cToast('录音失败：' + st.noMic); return; }
        if (ms < 1000) { st.drop = true; try { await stopPromise; } catch (e) {} cToast('说话时间太短'); return; }
        const txt = (st.transcript || '').trim();
        if (target === 'text') {
            const res = await stopPromise;
            if (!res || !res.dataUrl) { cToast('没录到声音'); return; }
            if (!SR) { cToast('这个浏览器不能转文字'); return; }
            const finalTxt = (st.transcript || '').trim();
            if (!finalTxt) { cToast('没听清你说了什么'); return; }
            setVoiceMode(false);
            const old = cInpText().trim();
            cInpSetText(old ? old + ' ' + finalTxt : finalTxt);
            cInpFocusEnd();
            return;
        }
        if (typeof sendMyRawVoiceMessage !== 'function' && typeof insertMyRawVoicePending !== 'function') {
            st.drop = true; try { await stopPromise; } catch (e) {} cToast('这里暂时发不了语音'); return;
        }
        const dur = Math.max(1, Math.round(ms / 1000));
        const handle = (typeof insertMyRawVoicePending === 'function') ? insertMyRawVoicePending(dur, txt) : null;
        const res = await stopPromise;
        if (!res || !res.dataUrl) {
            if (handle && typeof dropMyVoicePending === 'function') dropMyVoicePending(handle);
            cToast('没录到声音');
            return;
        }
        const finalTxt = (st.transcript || txt).trim();
        if (handle && typeof fillMyRawVoice === 'function') {
            fillMyRawVoice(handle, res.dataUrl, res.duration || dur, finalTxt);
        } else if (typeof sendMyRawVoiceMessage === 'function') {
            sendMyRawVoiceMessage(res.dataUrl, res.duration || dur, finalTxt);
        }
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
        if (msg.voiceAudio && !msg.voiceAudio.data) return; // 录音还在后台补全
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
    function cChangeBal() {
        if (window.Wallet && typeof Wallet.changeBalance === 'function') return Number(Wallet.changeBalance()) || 0;
        return (window.Wallet && Wallet.balance) ? Number(Wallet.balance()) || 0 : 0;
    }
    function cMoneySheet(kind) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先打开一个聊天'); return; }
        const bal = cChangeBal();

        if (kind === 'transfer') {
            if (currentChatType === 'group') { cToast('群聊转账要选人，请回原生模式发'); return; }
            if (typeof sendMyTransfer !== 'function') { cToast('这里暂时发不了转账'); return; }
            cdpEnsureInfo(chat);
            const who = chat.remarkName || displayName(chat) || '角色';
            const realTail = Array.from(String(chat.realName || who).trim() || who).slice(-1)[0];
            const whoTitle = who + ' (**' + realTail + ')';
            const wx = chat.cWxid || '';
            const delIco = '<svg viewBox="0 0 24 24" fill="none"><path d="M9.2 5.2h10.2A1.6 1.6 0 0 1 21 6.8v10.4a1.6 1.6 0 0 1-1.6 1.6H9.2L3 12z" fill="#191919"/><path d="m11 9.4 5.2 5.2M16.2 9.4 11 14.6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>';
            const closeIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 5l14 14M19 5 5 19"/></svg>';
            const checkIco = '<svg viewBox="0 0 24 24" fill="none"><path d="M4.5 12.5l5 5 10-11" stroke="#07c160" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
            const chevIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
            const downIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
            const bankIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18L12 4 3 10z"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/></svg>';
            const bankTones = { paypal: '#2f74c0', wise: '#c0392b', stripe: '#2f9e68' };
            const bankDefs = (window.Wallet && Array.isArray(Wallet.CARDS)) ? Wallet.CARDS : [];
            const bankRows = bankDefs.map((def) =>
                '<button type="button" class="c-tf-pmrow" data-pm="' + esc(def.id) + '">' +
                '<span class="c-tf-pmbk" style="background:' + (bankTones[def.id] || '#2f74c0') + '">' + bankIco + '</span>' +
                '<span class="c-tf-pmlb">' + esc(def.name) + '<small data-pm-bal="' + esc(def.id) + '"></small></span>' +
                '<span class="c-tf-pmck">' + checkIco + '</span></button>').join('');
            const keys = ['1','2','3','4','5','6','7','8','9'].map(k =>
                '<button type="button" class="c-tf-k" data-k="' + k + '">' + k + '</button>').join('');
            const pkeys = ['1','2','3','4','5','6','7','8','9'].map(k =>
                '<button type="button" class="c-tf-pk" data-pk="' + k + '">' + k + '</button>').join('');
            openCPage({
                title: '', back: true, transfer: true,
                html: '<div class="c-tf">' +
                    '<div class="c-tf-head"><div class="c-tf-who">' +
                    '<div class="c-tf-nm">转账给 ' + esc(whoTitle) + '</div>' +
                    '<div class="c-tf-wx">微信号：' + esc(wx) + '</div>' +
                    '</div>' + av2(chat.avatar, who, 'tfav') + '</div>' +
                    '<div class="c-tf-card">' +
                    '<div class="c-tf-lb">转账金额</div>' +
                    '<div class="c-tf-amtrow"><span class="c-tf-yen">¥</span><span class="c-tf-amt" id="c-tf-amt"></span><span class="c-tf-cur"></span></div>' +
                    '<div class="c-tf-line"></div>' +
                    '<button type="button" class="c-tf-note" id="c-tf-note">添加转账说明</button>' +
                    '</div>' +
                    '<div class="c-tf-keys">' + keys +
                    '<button type="button" class="c-tf-k c-tf-del" data-k="del" aria-label="删除">' + delIco + '</button>' +
                    '<button type="button" class="c-tf-k c-tf-ok" id="c-tf-ok">转账</button>' +
                    '<button type="button" class="c-tf-k c-tf-k0" data-k="0">0</button>' +
                    '<button type="button" class="c-tf-k c-tf-kd" data-k=".">.</button>' +
                    '</div>' +
                    '<div class="c-tf-load" id="c-tf-load"><div class="c-tf-loadin">' +
                    '<div class="c-tf-loadtxt">微信支付</div>' +
                    '<div class="c-tf-dots"><i></i><i></i><i></i></div>' +
                    '</div></div>' +
                    '<div class="c-tf-pay" id="c-tf-pay"><div class="c-tf-sheet">' +
                    '<button type="button" class="c-tf-px" id="c-tf-px" aria-label="关闭">' + closeIco + '</button>' +
                    '<div class="c-tf-ptt">向' + esc(whoTitle) + ' 转账</div>' +
                    '<div class="c-tf-pamt"><span class="c-tf-py">¥</span><span class="c-tf-pnum" id="c-tf-pnum">0.00</span></div>' +
                    '<div class="c-tf-pline"></div>' +
                    '<div class="c-tf-prow"><span class="c-tf-plb">付款方式</span><button type="button" class="c-tf-pchg" id="c-tf-pchg">更改' + chevIco + '</button></div>' +
                    '<div class="c-tf-pcard"><span class="c-tf-coin" id="c-tf-pico">¥</span><span class="c-tf-pcn" id="c-tf-pcn">零钱</span><span class="c-tf-chk">' + checkIco + '</span></div>' +
                    '<div class="c-tf-pw" id="c-tf-pw"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
                    '<div class="c-tf-pkeys">' + pkeys +
                    '<span class="c-tf-pk c-tf-pspace"></span>' +
                    '<button type="button" class="c-tf-pk c-tf-pk0" data-pk="0">0</button>' +
                    '<button type="button" class="c-tf-pk c-tf-pdel" data-pk="del" aria-label="删除">' + delIco + '</button>' +
                    '</div><div class="c-tf-psafe"></div>' +
                    '</div></div>' +
                    '<div class="c-tf-pm" id="c-tf-pm"><div class="c-tf-pmsheet">' +
                    '<div class="c-tf-pmhead"><button type="button" class="c-tf-pmback" id="c-tf-pmback" aria-label="收起">' + downIco + '</button>' +
                    '<div class="c-tf-pmtt">选择付款方式</div><span class="c-tf-pmsp"></span></div>' +
                    '<div class="c-tf-pmlist">' +
                    '<button type="button" class="c-tf-pmrow" data-pm="change"><span class="c-tf-pmcoin">¥</span>' +
                    '<span class="c-tf-pmlb">零钱<small data-pm-bal="change"></small></span><span class="c-tf-pmck">' + checkIco + '</span></button>' +
                    '<div class="c-tf-pmsec">银行卡</div>' + bankRows +
                    '</div><div class="c-tf-pmsafe"></div>' +
                    '</div></div>' +
                    '<div class="c-tf-mask" id="c-tf-mask"><div class="c-tf-dlg">' +
                    '<div class="c-tf-dlgtt">添加转账说明</div>' +
                    '<input class="c-tf-dlgin" id="c-tf-nin" maxlength="20" placeholder="转账说明" autocomplete="off">' +
                    '<div class="c-tf-dlgbt"><button type="button" id="c-tf-nc">取消</button><button type="button" id="c-tf-nk">确定</button></div>' +
                    '</div></div><div class="c-tf-tip" id="c-tf-tip"></div></div>',
                onOpen: (body) => {
                    const amtEl = body.querySelector('#c-tf-amt');
                    const noteEl = body.querySelector('#c-tf-note');
                    const mask = body.querySelector('#c-tf-mask');
                    const nin = body.querySelector('#c-tf-nin');
                    const tipEl = body.querySelector('#c-tf-tip');
                    let amt = '';
                    let remark = '';
                    let tipTimer = 0;
                    let pwd = '';
                    let paying = false;
                    let payAmount = 0;
                    let payTimer = 0;
                    let payMethod = 'change'; // 默认零钱；也可以改成某张银行卡
                    const tfEl = body.querySelector('.c-tf');
                    const loadEl = body.querySelector('#c-tf-load');
                    const payEl = body.querySelector('#c-tf-pay');
                    const pmEl = body.querySelector('#c-tf-pm');
                    const picoEl = body.querySelector('#c-tf-pico');
                    const pcnEl = body.querySelector('#c-tf-pcn');
                    const pwEls = Array.from(body.querySelectorAll('#c-tf-pw i'));
                    const payMethodDef = (id) => ((window.Wallet && Array.isArray(Wallet.CARDS)) ? Wallet.CARDS : []).find((d) => d.id === id) || null;
                    const payMethodBal = (id) => {
                        if (!window.Wallet) return 0;
                        if (id === 'change') return cChangeBal();
                        try { return Number(Wallet.cardBalance(id)) || 0; } catch (e) { return 0; }
                    };
                    const drawPayMethod = () => {
                        const def = payMethod === 'change' ? null : payMethodDef(payMethod);
                        if (picoEl) {
                            picoEl.classList.toggle('bk', !!def);
                            picoEl.innerHTML = def ? bankIco : '¥';
                        }
                        if (pcnEl) pcnEl.textContent = def ? def.name : '零钱';
                    };
                    const drawPmList = () => {
                        if (!pmEl) return;
                        pmEl.querySelectorAll('[data-pm]').forEach((row) => {
                            const id = row.getAttribute('data-pm');
                            row.classList.toggle('on', id === payMethod);
                            const small = row.querySelector('[data-pm-bal]');
                            if (small) small.textContent = '(剩余 ¥' + payMethodBal(id).toFixed(2) + ')';
                        });
                    };
                    const closePm = () => { if (pmEl) pmEl.classList.remove('on'); };
                    const openPm = () => { if (!pmEl) return; drawPmList(); pmEl.classList.add('on'); };
                    const drawPwd = () => pwEls.forEach((el, i) => el.classList.toggle('on', i < pwd.length));
                    const resetPay = () => {
                        clearTimeout(payTimer);
                        paying = false;
                        pwd = '';
                        payMethod = 'change';
                        drawPwd();
                        drawPayMethod();
                        closePm();
                        payEl.classList.remove('on');
                        loadEl.classList.remove('on');
                        tfEl.classList.remove('busy');
                        if (window.Wallet && typeof Wallet.clearPendingPayCard === 'function') Wallet.clearPendingPayCard();
                    };
                    const submitPay = () => {
                        if (paying) return;
                        if (window.Wallet && typeof Wallet.canAffordWith === 'function' && !Wallet.canAffordWith(payAmount, payMethod)) {
                            tip('余额不足，请更换付款方式');
                            pwd = '';
                            drawPwd();
                            return;
                        }
                        paying = true;
                        if (window.Wallet && typeof Wallet.setPendingPayCard === 'function') Wallet.setPendingPayCard(payMethod);
                        payTimer = setTimeout(() => {
                            closeCPage();
                            try { sendMyTransfer(payAmount, remark); } catch (e) { console.error('[CMode] transfer failed:', e); }
                            if (window.Wallet && typeof Wallet.clearPendingPayCard === 'function') Wallet.clearPendingPayCard(payMethod);
                            scheduleSync(true);
                        }, 320);
                    };
                    drawPayMethod();
                    const payPress = (k) => {
                        if (paying) return;
                        if (k === 'del') pwd = pwd.slice(0, -1);
                        else if (pwd.length < 6) pwd += k;
                        drawPwd();
                        if (pwd.length === 6) submitPay();
                    };
                    const tip = (msg) => {
                        tipEl.textContent = msg;
                        tipEl.classList.add('on');
                        clearTimeout(tipTimer);
                        tipTimer = setTimeout(() => tipEl.classList.remove('on'), 1800);
                    };
                    const drawAmt = () => { amtEl.textContent = amt; };
                    const press = (k) => {
                        if (k === 'del') {
                            amt = amt.slice(0, -1);
                        } else if (k === '.') {
                            if (!amt) amt = '0.';
                            else if (amt.indexOf('.') < 0) amt += '.';
                        } else if (amt === '0') {
                            amt = k;
                        } else if (amt.indexOf('.') >= 0) {
                            if (amt.split('.')[1].length >= 2) return;
                            amt += k;
                        } else {
                            if (amt.length >= 8) return;
                            amt += k;
                        }
                        drawAmt();
                    };
                    body.querySelector('.c-tf-keys').addEventListener('click', (e) => {
                        const key = e.target.closest('[data-k]');
                        if (key) press(key.dataset.k);
                    });
                    body.querySelector('.c-tf-pkeys').addEventListener('click', (e) => {
                        const key = e.target.closest('[data-pk]');
                        if (key) payPress(key.dataset.pk);
                    });
                    body.querySelector('#c-tf-px').addEventListener('click', resetPay);
                    const pchg = body.querySelector('#c-tf-pchg');
                    if (pchg) pchg.addEventListener('click', openPm);
                    const pmBack = body.querySelector('#c-tf-pmback');
                    if (pmBack) pmBack.addEventListener('click', closePm);
                    if (pmEl) {
                        pmEl.addEventListener('click', (e) => {
                            const row = e.target.closest('[data-pm]');
                            if (row) {
                                const id = row.getAttribute('data-pm');
                                if (id && id !== payMethod) {
                                    payMethod = id;
                                    pwd = '';
                                    drawPwd();
                                    drawPayMethod();
                                }
                                closePm();
                                return;
                            }
                            if (e.target === pmEl) closePm();
                        });
                    }
                    const closeNote = () => mask.classList.remove('on');
                    noteEl.addEventListener('click', () => {
                        nin.value = remark;
                        mask.classList.add('on');
                        setTimeout(() => { try { nin.focus(); } catch (e) { /* ignore */ } }, 60);
                    });
                    body.querySelector('#c-tf-nc').addEventListener('click', closeNote);
                    mask.addEventListener('click', (e) => { if (e.target === mask) closeNote(); });
                    const saveNote = () => {
                        remark = String(nin.value || '').trim().slice(0, 20);
                        noteEl.textContent = remark || '添加转账说明';
                        noteEl.classList.toggle('has-note', !!remark);
                        closeNote();
                    };
                    body.querySelector('#c-tf-nk').addEventListener('click', saveNote);
                    nin.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveNote(); } });
                    body.querySelector('#c-tf-ok').addEventListener('click', () => {
                        if (loadEl.classList.contains('on') || payEl.classList.contains('on')) return;
                        const a = Math.round((Number(amt) || 0) * 100) / 100;
                        if (!(a > 0)) { tip('请输入有效的金额'); return; }
                        if (window.Wallet && typeof Wallet.canAffordAny === 'function' && !Wallet.canAffordAny(a)) {
                            tip('余额不够，还差 ¥' + Math.max(0, a - (Number(Wallet.balance()) || 0)).toFixed(2)); return;
                        }
                        payAmount = a;
                        body.querySelector('#c-tf-pnum').textContent = a.toFixed(2);
                        tfEl.classList.add('busy');
                        loadEl.classList.add('on');
                        clearTimeout(payTimer);
                        payTimer = setTimeout(() => {
                            loadEl.classList.remove('on');
                            payEl.classList.add('on');
                        }, 820);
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
                    if (!(bal + 0.001 >= a)) {
                        cToast('零钱不够，还差 ¥' + Math.max(0, a - bal).toFixed(2)); return;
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
                subtitle: count + ' 个 · ' + remark,
                cardId: 'change'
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
        return cChangeBal();
    }

    function wltTx() {
        const s = (window.Wallet && Wallet.state) ? Wallet.state() : null;
        return (s && Array.isArray(s.transactions)) ? s.transactions : [];
    }

    // ==================== 服务（照真微信：绿卡收付款/钱包 + 白卡功能网格） ====================
    function cService() {
        const bal = wltBal();
        const payIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.4V6a2 2 0 0 1 2-2h2.4"/><path d="M15.6 4H18a2 2 0 0 1 2 2v2.4"/><path d="M20 15.6V18a2 2 0 0 1-2 2h-2.4"/><path d="M8.4 20H6a2 2 0 0 1-2-2v-2.4"/><path d="m8.2 11.7 2.7 2.8 5-5.4"/></svg>';
        const walletIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.4" width="18" height="13.2" rx="2.2"/><path d="M20.4 10.3h-4.3a1.7 1.7 0 0 0 0 3.4h4.3"/><circle cx="16.7" cy="12" r=".65" fill="currentColor" stroke="none"/></svg>';
        const items = [
            { k: 'calendar', l: '日历', ico: IC.iCal, tone: 'r' },
            { k: 'calls', l: '通话记录', ico: IC.iCall, tone: 'b' },
            { k: 'cot', l: '思维链', ico: IC.iCot, tone: 'p' },
            { k: 'workshop', l: '绘图工坊', ico: IC.iPal, tone: 't' },
            { k: 'status', l: '状态栏', ico: IC.iBar, tone: 'b' },
            { k: 'bubble', l: '气泡库', ico: IC.iBub, tone: 'o' }
        ];
        const grid = items.map(it => '<button class="c-svc-item" data-act="go" data-go="' + it.k + '">' +
            '<span class="c-cico ' + it.tone + '">' + it.ico + '</span>' +
            '<span class="c-svc-nm">' + it.l + '</span></button>').join('');
        openCPage({
            title: '服务', back: true, service: true, okDark: true,
            okIcon: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
            html: '<div class="c-svc">' +
                '<div class="c-svc-hero">' +
                '<button class="c-svc-col" id="c-svc-pay" aria-label="收付款"><span class="c-svc-big">' + payIco + '</span><span class="c-svc-lb">收付款</span></button>' +
                '<button class="c-svc-col has-amt" id="c-svc-wlt" aria-label="钱包"><span class="c-svc-big">' + walletIco + '</span><span class="c-svc-lb">钱包</span><span class="c-svc-amt">¥' + bal.toFixed(2) + '</span></button>' +
                '</div>' +
                '<div class="c-svc-card">' +
                '<div class="c-svc-cap">常用功能</div>' +
                '<div class="c-svc-grid">' + grid + '</div>' +
                '</div></div>',
            onOpen: (body) => {
                body.querySelector('#c-svc-pay').addEventListener('click', cPayCode);
                body.querySelector('#c-svc-wlt').addEventListener('click', cWallet);
            }
        });
    }

    function cPayCode() {
        openCPage({
            title: '收付款', back: true, onBack: cService,
            html: '<div class="c-svc-pay"><div class="c-svc-payqr">' + IC.qr + '</div>' +
                '<div class="c-svc-paytx">向商家付款</div></div>'
        });
    }

    function cWallet() {
        openCPage({
            title: '', back: true, plain: true, okText: '零钱明细', okDark: true, onOk: cWalletDetail, onBack: cService,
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
                body.querySelector('#c-wlt-out').addEventListener('click', cWithdraw);
            }
        });
    }

    // ==================== 零钱提现（照微信截图：到账银行卡 + 白卡金额 + 自绘数字键盘） ====================
    function cWdBanks() {
        const cards = (window.Wallet && Array.isArray(Wallet.CARDS)) ? Wallet.CARDS : [];
        return cards.map((def) => {
            const tail = String(def.number || '').replace(/\s+/g, '').slice(-4);
            const short = def.short || String(def.name || '').replace(/卡$/, '');
            const color = def.id === 'wise' ? '#e14b4b' : (def.id === 'stripe' ? '#2f9d6f' : '#2b7de0');
            const mark = def.id === 'wise' ? '工' : (def.id === 'stripe' ? '农' : '建');
            return { id: def.id, short: short, tail: tail, color: color, mark: mark };
        });
    }
    function cWdBico(b) {
        return '<span class="c-wdraw-bico" style="background:' + b.color + '">' + b.mark + '</span>';
    }
    function cWdKeypadHtml() {
        const delIco = '<svg viewBox="0 0 24 24" fill="none"><path d="M8.7 5.2h11.9a1.9 1.9 0 0 1 1.9 1.9v9.8a1.9 1.9 0 0 1-1.9 1.9H8.7a2 2 0 0 1-1.55-.75L3.1 12l4.05-6.05A2 2 0 0 1 8.7 5.2Z" fill="#191919"/><path d="m10.7 9.1 5.6 5.8M16.3 9.1l-5.6 5.8" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/></svg>';
        const key = (k, label, cls) => '<button type="button" class="c-wdraw-key' + (cls ? ' ' + cls : '') + '" data-wdk="' + k + '">' + label + '</button>';
        return '<div class="c-wdraw-kp"><div class="c-wdraw-kpgrid">' +
            key('1', '1') + key('2', '2') + key('3', '3') + key('del', delIco, 'del') +
            key('4', '4') + key('5', '5') + key('6', '6') +
            key('ok', '确定', 'ok') +
            key('7', '7') + key('8', '8') + key('9', '9') +
            key('0', '0', 'zero') + key('.', '.') +
            '</div></div>';
    }

    function cWithdraw() {
        const banks = cWdBanks();
        if (!banks.length) { cToast('钱包里还没有银行卡'); return; }
        const cur = banks.find((b) => b.id === cWdraft.cardId) || banks[0];
        const bal = wltBal();
        let amt = String(cWdraft.amount || '');
        if (amt && !/^\d*(\.\d{0,2})?$/.test(amt)) amt = '';
        cWdraft.amount = amt;
        const html = '<div class="c-wdraw">' +
            '<div class="c-wdraw-top">' +
            '<button type="button" class="c-wdraw-bank" id="c-wdraw-bank">' +
            '<span class="c-wdraw-blb">到账银行卡</span>' +
            '<span class="c-wdraw-bmain">' + cWdBico(cur) + '<span class="c-wdraw-bnm" id="c-wdraw-banknm">' + esc(cur.short) + '（' + cur.tail + '）</span></span>' +
            '<span class="c-wdraw-chev">' + IC.chev + '</span>' +
            '<span class="c-wdraw-bsub">2小时内到账</span>' +
            '</button></div>' +
            '<div class="c-wdraw-sheet"><div class="c-wdraw-inner">' +
            '<div class="c-wdraw-arow"><span class="c-wdraw-alb">提现金额</span>' +
            '<span class="c-wdraw-free">提现免费额度¥995.00<i class="c-wdraw-info">i</i></span></div>' +
            '<div class="c-wdraw-input"><span class="yen">¥</span><span class="val' + (amt ? '' : ' empty') + '" id="c-wdraw-val">' + esc(amt) + '</span></div>' +
            '<div class="c-wdraw-line"></div>' +
            '<div class="c-wdraw-balrow"><span>当前零钱余额' + bal.toFixed(2) + '元，</span><button type="button" id="c-wdraw-all">全部提现</button></div>' +
            '<div class="c-wdraw-line"></div>' +
            '</div></div>' +
            cWdKeypadHtml() +
            '</div>';
        openCPage({
            title: '零钱提现', back: false, withdraw: true, okIcon: IC.dots3, okDark: true,
            onBack: () => { cWdraft = { cardId: '', amount: '' }; cWallet(); },
            onOk: () => cToast('提现将转入所选银行卡，2小时内到账'),
            html: html,
            onOpen: (body) => {
                const valEl = body.querySelector('#c-wdraw-val');
                const okBtn = body.querySelector('.c-wdraw-key.ok');
                const refresh = () => {
                    const v = cWdraft.amount || '';
                    valEl.textContent = v;
                    valEl.classList.toggle('empty', !v);
                    const n = Number(v || 0);
                    okBtn.classList.toggle('on', n > 0);
                    okBtn.setAttribute('aria-disabled', n > 0 ? 'false' : 'true');
                };
                const press = (k) => {
                    let s = cWdraft.amount || '';
                    if (k === 'del') s = s.slice(0, -1);
                    else if (k === '.') {
                        if (!s) s = '0.';
                        else if (s.indexOf('.') < 0) s += '.';
                    } else if (/^\d$/.test(k)) {
                        if (s === '0') s = '';
                        const dot = s.indexOf('.');
                        if (dot >= 0) { if (s.length - dot - 1 >= 2) return; }
                        else if (s.length >= 8) return;
                        s += k;
                    }
                    cWdraft.amount = s;
                    refresh();
                };
                body.querySelector('.c-wdraw-kpgrid').addEventListener('click', (e) => {
                    const btn = e.target.closest('[data-wdk]');
                    if (!btn) return;
                    const k = btn.getAttribute('data-wdk') || '';
                    if (k !== 'ok') { press(k); return; }
                    const a = Math.round((Number(cWdraft.amount) || 0) * 100) / 100;
                    if (!(a > 0)) { cToast('请输入提现金额'); return; }
                    if (a > bal + 0.001) { cToast('零钱不足'); return; }
                    const res = (window.Wallet && Wallet.withdrawToCard) ? Wallet.withdrawToCard(cur.id, a) : { ok: false };
                    if (!res || !res.ok) {
                        cToast(res && res.reason === 'insufficient' ? '零钱不足' : '提现失败，请检查金额');
                        return;
                    }
                    cWdraft = { cardId: '', amount: '' };
                    cToast('已提现到' + cur.short + '（' + cur.tail + '）');
                    cWallet();
                });
                body.querySelector('#c-wdraw-all').addEventListener('click', () => {
                    if (!(bal > 0)) { cToast('当前零钱余额为 0'); return; }
                    cWdraft.amount = bal.toFixed(2);
                    refresh();
                });
                body.querySelector('#c-wdraw-bank').addEventListener('click', cWithdrawBanks);
                refresh();
            }
        });
    }

    // 选择到账银行卡：列出「钱包 APP」里的银行卡（余额读取 Wallet.cardBalance）
    function cWithdrawBanks() {
        const banks = cWdBanks();
        const curId = banks.some((b) => b.id === cWdraft.cardId) ? cWdraft.cardId : (banks[0] ? banks[0].id : '');
        const rows = banks.map((b) => {
            const cb = window.Wallet ? (Number(Wallet.cardBalance(b.id)) || 0) : 0;
            return '<button type="button" class="c-wdraw-brow' + (b.id === curId ? ' on' : '') + '" data-wd-card="' + esc(b.id) + '">' +
                cWdBico(b) +
                '<span class="c-wdraw-brk"><b>' + esc(b.short) + '（' + b.tail + '）</b>' +
                '<small>储蓄卡 · 可用余额 ¥' + cb.toFixed(2) + '</small></span>' +
                '<span class="c-wdraw-ck">' + IC.check + '</span></button>';
        }).join('');
        openCPage({
            title: '选择到账银行卡', back: true, plain: true, bankPick: true,
            onBack: cWithdraw,
            html: '<div class="c-wdraw-blist">' + rows + '</div>',
            onOpen: (body) => {
                body.querySelectorAll('[data-wd-card]').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        cWdraft.cardId = btn.getAttribute('data-wd-card') || '';
                        cWithdraw();
                    });
                });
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
        // 发送键已去掉：☺ 和 ＋ 始终留在输入栏旁边，按键盘回车发送
        const plus = document.getElementById('c-imgbtn');
        if (plus) plus.style.display = 'flex';
        const mic = document.getElementById('c-mic');
        // 微信：框里没字才露出麦克风；正在听写时一直露着（好再点一下关掉）
        if (mic) mic.style.display = (!has || dict) && !cVoiceMode ? 'flex' : 'none';
    }

    function findMsgById(id) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat || !chat.history) return null;
        return chat.history.find(x => x.id === id) || null;
    }

    // ==================== 状态面板（点顶栏角色名字打开） ====================
    // 数据与 B 的 #char-status-btn 同源：历史 → 当前状态；共用 status-panel-overlay 样式。
    function cStatusSlides(char) {
        const sp = char.statusPanel || {};
        if ((sp.history || []).length) return sp.history.slice().reverse();
        if (sp.currentStatusHtml) return [{ html: sp.currentStatusHtml, timestamp: Date.now() }];
        return [];
    }

    function cStatusOverlay() {
        let ov = document.getElementById('c-status-overlay');
        if (ov) return ov;
        ov = document.createElement('div');
        ov.id = 'c-status-overlay';
        ov.className = 'status-panel-overlay';
        ov.style.cssText = 'position:fixed;z-index:1600;';
        ov.innerHTML = '<div class="status-panel-content" id="c-status-content"></div>';
        document.body.appendChild(ov);
        ov.addEventListener('click', e => {
            const q = e.target.closest && e.target.closest('[data-send-msg]');
            if (q) {
                const text = (q.dataset.sendMsg || '').trim();
                const inp = document.getElementById('c-inp');
                if (text && inp) {
                    inp.textContent = text;
                    try { syncSendBtn(); } catch (err) { /* ignore */ }
                    try { cSend(); } catch (err) { /* ignore */ }
                }
                ov.classList.remove('visible');
                return;
            }
            // 状态卡片里的可点元素不算「空白」，其余点哪儿都关
            if (e.target.closest && e.target.closest('button, a, input, iframe')) return;
            ov.classList.remove('visible');
        });
        return ov;
    }

    function openCStatus() {
        if (cMultiMode || currentChatType !== 'private') return;
        const char = (db.characters || []).find(c => c.id === currentChatId);
        if (!char) return;
        const ov = cStatusOverlay();
        const content = document.getElementById('c-status-content');
        content.innerHTML = '';
        const slides = cStatusSlides(char);
        if (!slides.length) {
            content.innerHTML = '<p style="text-align:center;color:#999;margin-top:40vh;">暂无状态信息</p>';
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

    let cTypingActive = false;
    const C_TYPING_DOTS_HTML = '<span class="c-type-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>';
    function cApplyHeaderName(chat) {
        const name = document.getElementById('c-name');
        if (!name) return;
        if (cMultiMode) {
            name.classList.remove('c-title-typing');
            name.textContent = '已选择 ' + cMultiSel.size + ' 条';
            return;
        }
        if (cTypingActive) {
            if (name.classList.contains('c-title-typing') && name.querySelector('.c-type-dots')) return;
            name.classList.add('c-title-typing');
            name.innerHTML = '对方正在输入中' + C_TYPING_DOTS_HTML;
            return;
        }
        name.classList.remove('c-title-typing');
        name.textContent = chat ? (displayName(chat) || '…') : '…';
    }
    function updateCHeader() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        cApplyHeaderName(chat);
        const titleEl = document.querySelector('#c-cv > .c-header .c-title');
        if (titleEl) titleEl.classList.toggle('c-title-clickable', currentChatType === 'private');
        document.title = (!cMultiMode && cTypingActive) ? '对方正在输入中...' : (displayName(chat) || 'mie');
    }

    // ==================== 底部升起的面板：表情 ☺ / 功能集 ＋（微信同款抽屉） ====================
    let sheetCur = '';      // '' | 'em' | 'more'
    let emCat = '';         // '' = 还没选过 | search | wx | fav | 分组名
    let emSearchQ = '';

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
        if (cat === 'fav') return list.filter(s => s.fav);
        return list.filter(s => stickerGroupsOf(s).includes(cat));
    }
    function wxFavNames() { return Array.isArray(db.cWxFavEmojis) ? db.cWxFavEmojis : []; }
    function toggleWxFav(name) {
        if (!Array.isArray(db.cWxFavEmojis)) db.cWxFavEmojis = [];
        const i = db.cWxFavEmojis.indexOf(name);
        if (i >= 0) db.cWxFavEmojis.splice(i, 1); else db.cWxFavEmojis.unshift(name);
        try { saveData(); } catch (e) { /* ignore */ }
        cToast(i >= 0 ? '已取消收藏' : '已收藏');
        if (emCat === 'fav') buildEmSheet();
    }
    function toggleStickerFav(s) {
        const st = (db.myStickers || []).find(x => x.id === s.id) || s;
        st.fav = !st.fav;
        try { saveData(); } catch (e) { /* ignore */ }
        cToast(st.fav ? '已收藏' : '已取消收藏');
        if (emCat === 'fav') buildEmSheet();
    }
    // 点一下发送/插入，长按 0.5 秒收藏/取消收藏
    function bindEmTile(el, onTap, onLong) {
        let timer = null, longFired = false, sx = 0, sy = 0;
        const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
        el.addEventListener('pointerdown', (e) => {
            if (e.button !== undefined && e.button !== 0) return;
            longFired = false; sx = e.clientX; sy = e.clientY;
            clear();
            timer = setTimeout(() => {
                timer = null; longFired = true;
                try { if (onLong) onLong(); } catch (err) { console.error('[CMode] emoji longpress failed:', err); }
            }, 520);
        });
        el.addEventListener('pointermove', (e) => {
            if (timer && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) clear();
        });
        el.addEventListener('pointerup', clear);
        el.addEventListener('pointercancel', clear);
        el.addEventListener('pointerleave', clear);
        el.addEventListener('contextmenu', (e) => e.preventDefault());
        el.addEventListener('click', (e) => {
            if (longFired) { longFired = false; e.preventDefault(); e.stopPropagation(); return; }
            try { if (onTap) onTap(); } catch (err) { console.error('[CMode] emoji tap failed:', err); }
        });
    }
    function emTapSticker(s) {
        const box = document.getElementById('c-inp');
        // 输入框里有字 → 把表情插到光标处（和微信表情一样，能和文字一起发）；输入框空 → 单发
        if (box && cInpText().trim()) {
            emInsertSticker(s);
            s.lastUsedTime = Date.now();
        } else {
            cSendSticker(s);
        }
    }
    function emPackGridHtml(items) {
        const showDesc = db.cStickerShowDesc !== false;
        return '<div class="c-em-packgrid' + (showDesc ? '' : ' c-em-packgrid-nodesc') + '">' + items.map((s, i) =>
            '<button class="c-em-packcell" data-i="' + i + '">' +
            '<img src="' + esc(s.data || s.url || '') + '" alt="" draggable="false">' +
            (showDesc ? '<span>' + esc(s.name || '') + '</span>' : '') + '</button>'
        ).join('') + '</div>';
    }
    function bindEmPackCells(body, items) {
        body.querySelectorAll('.c-em-packcell').forEach(el => {
            const s = items[+el.dataset.i];
            if (!s) return;
            bindEmTile(el, () => emTapSticker(s), () => toggleStickerFav(s));
        });
    }
    // 表情分类行专用细线图标（按参考图形状/线宽单独调，不影响其它页面）
    const EM_IC_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="6.5"/><path d="m15.55 15.55 4.85 4.85"/></svg>';
    const EM_IC_HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19.9C11.4 19.3 3.35 14.3 3.35 9.35 3.35 7 5.2 5.3 7.45 5.3 9.15 5.3 10.75 6.2 11.65 7.6L12 8.15 12.35 7.6C13.25 6.2 14.85 5.3 16.55 5.3 18.8 5.3 20.65 7 20.65 9.35 20.65 14.3 12.6 19.3 12 19.9Z"/></svg>';    function buildEmSheet() {
        const cats = document.getElementById('c-em-cats');
        const body = document.getElementById('c-em-body');
        if (!cats || !body) return;
        const list = db.myStickers || [];
        const groups = [];
        list.forEach(s => stickerGroupsOf(s).forEach(g => { if (g && groups.indexOf(g) < 0) groups.push(g); }));
        const wx = (window.WxEmoji && window.WxEmoji.count()) ? window.WxEmoji : null;
        const valid = emCat === 'search' || emCat === 'fav' || (emCat === 'wx' && wx) || (groups.indexOf(emCat) >= 0);
        if (!emCat || !valid) emCat = wx ? 'wx' : (groups[0] || 'fav');
        const chip = (id, inner, cls) => '<button class="c-em-cat' + (cls ? ' ' + cls : '') + (emCat === id ? ' on' : '') +
            '" data-cat="' + esc(id) + '">' + inner + '</button>';
        let ch = '';
        ch += chip('search', EM_IC_SEARCH, 'ic');
        if (wx) ch += chip('wx', IC.smile, 'ic');
        ch += chip('fav', EM_IC_HEART, 'ic');
        groups.forEach(g => {
            const first = list.filter(s => stickerGroupsOf(s).includes(g))[0];
            ch += chip(g, first ? '<img src="' + esc(first.data || first.url || '') + '" alt="">' : '📁', 'group');
        });
        cats.innerHTML = ch;
        cats.querySelectorAll('.c-em-cat').forEach(b => b.addEventListener('click', () => {
            const next = b.dataset.cat;
            if (next === 'search' && emCat !== 'search') emSearchQ = '';
            emCat = next;
            buildEmSheet();
            if (emCat === 'search') {
                const inp = body.querySelector('#c-em-search-inp');
                if (inp) setTimeout(() => { try { inp.focus(); } catch (e) {} }, 60);
            }
        }));
        if (emCat === 'search') { buildEmSearchBody(body, wx); return; }
        if (emCat === 'wx') { buildWxBody(body, wx); return; }
        if (emCat === 'fav') { buildFavBody(body, wx); return; }
        buildEmPackBody(body, emCat, list);
    }
    function buildEmPackBody(body, group, list) {
        const items = list.filter(s => stickerGroupsOf(s).includes(group));
        let html = '<div class="c-em-packhead"><span class="c-em-packname">' + esc(group || '') + '</span></div>';
        if (!items.length) html += '<div class="c-em-empty">这个表情包里还没有表情</div>';
        else html += emPackGridHtml(items);
        body.innerHTML = html;
        bindEmPackCells(body, items);
    }
    function buildFavBody(body, wx) {
        const list = db.myStickers || [];
        const favStk = list.filter(s => s.fav);
        const favWx = wxFavNames().filter(n => wx && wx.has(n));
        let html = '';
        if (favWx.length && wx) {
            const idx = {};
            wx.EMOJIS.forEach((e, i) => { idx[e.n] = i; });
            html += '<div class="c-em-sec">收藏的表情</div><div class="c-em-grid wx">' +
                favWx.map(n => idx[n]).filter(i => i !== undefined).map(i => {
                    const e = wx.EMOJIS[i];
                    return '<img src="' + esc(e.f) + '" alt="[' + esc(e.n) + ']" title="[' + esc(e.n) + ']" data-wi="' + i + '">';
                }).join('') + '</div>';
        }
        if (favStk.length) {
            if (!favWx.length) html += '<div class="c-em-sec">收藏的表情</div>';
            html += emPackGridHtml(favStk);
        }
        if (!html) html = '<div class="c-em-empty">还没有收藏的表情</div>';
        body.innerHTML = html;
        body.querySelectorAll('.c-em-grid.wx img').forEach(img => {
            const e = wx.EMOJIS[+img.dataset.wi];
            if (!e) return;
            bindEmTile(img, () => { emInsertWx(e.n); wxRemember(e.n); }, () => toggleWxFav(e.n));
        });
        bindEmPackCells(body, favStk);
    }
    function buildEmSearchBody(body, wx) {
        body.innerHTML = '<div class="c-em-searchbar">' + IC.search +
            '<input id="c-em-search-inp" type="text" placeholder="搜索" autocomplete="off" enterkeyhint="search" value="' + esc(emSearchQ) + '"></div>' +
            '<div class="c-em-searchres"></div>';
        const inp = body.querySelector('#c-em-search-inp');
        const res = body.querySelector('.c-em-searchres');
        const draw = () => {
            const q = emSearchQ.trim().toLowerCase();
            if (!q) { res.innerHTML = ''; return; }
            const list = db.myStickers || [];
            const stk = list.filter(s => String(s.name || '').toLowerCase().includes(q) || stickerGroupsOf(s).join(' ').toLowerCase().includes(q));
            let html = '';
            if (wx) {
                const idx = [];
                wx.EMOJIS.forEach((e, i) => { if (String(e.n || '').toLowerCase().includes(q)) idx.push(i); });
                if (idx.length) html += '<div class="c-em-sec">表情</div><div class="c-em-grid wx">' +
                    idx.map(i => { const e = wx.EMOJIS[i]; return '<img src="' + esc(e.f) + '" alt="[' + esc(e.n) + ']" title="[' + esc(e.n) + ']" data-wi="' + i + '">'; }).join('') + '</div>';
            }
            if (stk.length) html += '<div class="c-em-sec">表情包</div>' + emPackGridHtml(stk);
            if (!html) html = '<div class="c-em-empty">没有找到表情</div>';
            res.innerHTML = html;
            res.querySelectorAll('.c-em-grid.wx img').forEach(img => {
                const e = wx.EMOJIS[+img.dataset.wi];
                if (!e) return;
                bindEmTile(img, () => { emInsertWx(e.n); wxRemember(e.n); }, () => toggleWxFav(e.n));
            });
            bindEmPackCells(res, stk);
        };
        inp.addEventListener('input', () => { emSearchQ = inp.value || ''; draw(); });
        draw();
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
            .forEach(img => {
                const e = wx.EMOJIS[+img.dataset.i];
                if (!e) return;
                bindEmTile(img, () => tap(+img.dataset.i), () => toggleWxFav(e.n));
            });
        function tap(i) {
            const e = wx.EMOJIS[i];
            if (!e) return;
            emInsertWx(e.n);
            wxRemember(e.n);
            drawRec();
        }
        body.innerHTML = '<div class="c-em-wxrec"></div><div class="c-em-wxall">' +
            '<div class="c-em-sec">所有表情</div>' + row(wx.EMOJIS.map((e, i) => i)) + '</div>';
        const recEl = body.querySelector('.c-em-wxrec');
        const drawRec = () => {
            const rec = wxRecent(wx).map(n => idx[n]);
            recEl.innerHTML = rec.length ? '<div class="c-em-sec">最近使用</div>' + row(rec) : '';
            bind(recEl);
        };
        bind(body.querySelector('.c-em-wxall'));
        drawRec();
    }    // ==================== 输入框（contenteditable：文字里可内嵌表情图片） ====================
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
                    if (n.dataset && n.dataset.wx) out += '[' + n.dataset.wx + ']';
                    else if (n.dataset && n.dataset.name) out += '[表情包：' + n.dataset.name + ']';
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
        // 表情包：[表情包：名字]；微信小黄脸：[调皮] 这类短码（回填/听写拼接时也要显示成表情图）
        const wxNames = (window.WxEmoji && Array.isArray(window.WxEmoji.EMOJIS))
            ? window.WxEmoji.EMOJIS.map(e => e.n).filter(n => /^[\u4e00-\u9fa5A-Za-z0-9]+$/.test(n))
                .sort((a, b) => b.length - a.length).join('|')
            : '';
        const re = new RegExp('\\[表情包[：:]([^\\[\\]]+?)\\]' + (wxNames ? '|\\[(' + wxNames + ')\\]' : ''), 'g');
        let last = 0, m;
        const stickers = (typeof db !== 'undefined' && db && db.myStickers) || [];
        while ((m = re.exec(t))) {
            if (m.index > last) box.appendChild(document.createTextNode(t.slice(last, m.index)));
            if (m[2] !== undefined) {
                const wxImg = cWxInpImg(m[2]);
                box.appendChild(wxImg || document.createTextNode(m[0]));
                last = re.lastIndex;
                continue;
            }
            const name = (m[1] || '').trim();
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
    function cWxInpImg(name) {
        const wx = window.WxEmoji;
        if (!wx || typeof wx.has !== 'function' || typeof wx.src !== 'function' || !wx.has(name)) return null;
        const img = document.createElement('img');
        img.className = 'c-inp-stk c-inp-wx';
        img.dataset.wx = name;
        img.src = wx.src(name) || '';
        img.alt = '[' + name + ']';
        img.title = '[' + name + ']';
        img.draggable = false;
        return img;
    }
    function emInsertWx(name) {
        if (!name) return;
        const img = cWxInpImg(name);
        if (!img) { emInsertText('[' + name + ']'); return; }
        cInpInsertNode(img);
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
        'chat-game-btn': () => { if (window.ChatMagic && typeof window.ChatMagic.openGames === 'function') window.ChatMagic.openGames(); },   // 魔法：打开顶部魔法抽屉（小小魔法）
        'group-poll-btn': () => { if (window.GroupActivities) window.GroupActivities.openPollCreator(); else cToast('群投票模块未加载'); },
        'group-solitaire-btn': () => { if (window.GroupActivities) window.GroupActivities.openSolitaireCreator(); else cToast('群接龙模块未加载'); },
        'chat-nursery-btn': () => {
            if (window.CrabNursery && typeof window.CrabNursery.open === 'function') window.CrabNursery.open(currentChatId, currentChatType);
            else window.dispatchEvent(new CustomEvent('mie:nursery-open', { detail: { chatId: currentChatId, chatType: currentChatType } }));
        }
    };
    const C_FN_ICON = {
        'chat-nursery-btn': '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path fill="none" stroke-width="1.5" d="M3.4 12 3.45 12.96 3.64 14.02 3.92 14.94 4.3 15.82 4.84 16.76 5.41 17.53 6.16 18.31 6.9 18.92 7.8 19.51 8.67 19.93 9.57 20.25 10.51 20.47 11.46 20.58 12.54 20.58 13.49 20.47 14.43 20.25 15.33 19.93 16.2 19.51 17.01 18.99 17.84 18.31 18.59 17.53 19.16 16.76 19.65 15.93 20.04 15.05 20.33 14.14 20.52 13.2 20.6 12.24 20.56 11.16 20.39 10.09 20.12 9.17 19.76 8.28 19.27 7.4M17.33 5.25 16.3 4.55 15.22 4.03 14.08 3.66 12.9 3.45 11.7 3.41 10.51 3.53 9.34 3.82 8.23 4.27 7.19 4.87 6.25 5.61 5.41 6.47 4.71 7.44 4.14 8.5 3.73 9.63 3.48 10.8 3.4 12"/><circle cx="10.85" cy="13.4" r="1.37" fill="currentColor" fill-opacity=".3" stroke="none"/><circle cx="13.15" cy="13.4" r="1.37" fill="currentColor" fill-opacity=".3" stroke="none"/><circle cx="12" cy="12.42" r="0.62" fill="currentColor" stroke="none"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M7.6 11.12a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"/><path stroke="none" fill="#F08AA8" fill-opacity=".85" d="M7.08 13.07A0.95 0.55 0 1 0 8.98 13.07A0.95 0.55 0 1 0 7.08 13.07Z"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M14.1 11.12a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"/><path stroke="none" fill="#F08AA8" fill-opacity=".85" d="M15.02 13.07A0.95 0.55 0 1 0 16.92 13.07A0.95 0.55 0 1 0 15.02 13.07Z"/></svg>',
        'red-packet-btn': '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.2 2.8h11.6a3.4 3.4 0 0 1 3.4 3.4v11.6a3.4 3.4 0 0 1-3.4 3.4H6.2a3.4 3.4 0 0 1-3.4-3.4V6.2a3.4 3.4 0 0 1 3.4-3.4ZM4.5 7.4c2 2.1 4.7 3.1 7.5 3.1s5.5-1 7.5-3.1c.2-.2.5-.1.5.2v1.8c0 .2-.1.3-.2.5-2.1 2.2-4.9 3.4-7.8 3.4s-5.7-1.2-7.8-3.4c-.1-.2-.2-.3-.2-.5V7.6c0-.3.3-.4.5-.2ZM12 12.2a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6ZM12 13.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Z"/></svg>'
    };
    function cFnItems() {
        const nodes = Array.prototype.slice.call(document.querySelectorAll('#panel-function-area .expansion-item'));
        if (!nodes.length) return [];
        let cfg = null;
        try { if (window.MieFunctionPanelManager) cfg = MieFunctionPanelManager.loadConfig(); } catch (e) { cfg = null; }
        const order = (cfg && Array.isArray(cfg.order)) ? cfg.order : [];
        const hidden = (cfg && Array.isArray(cfg.hidden)) ? cfg.hidden : [];
        const map = {};
        nodes.forEach(n => {
            if (!n.id || n.id === 'chat-nursery-btn' || map[n.id]) return;
            const groupOnly = n.id === 'group-poll-btn' || n.id === 'group-solitaire-btn' || n.id === 'group-voice-btn';
            if (groupOnly && currentChatType !== 'group') return;
            if (n.dataset.panelRule === 'hide' && !groupOnly) return;
            map[n.id] = n;
        });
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
        // 养崽入口：只跟角色私聊出现（每个角色各养一只）
        if (currentChatType === 'private') items.push({
            id: 'chat-nursery-btn', label: '养崽',
            svg: C_FN_ICON['chat-nursery-btn']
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
            if (it.who !== 'hide' && (it.text || it.imgs || it.stk || it.pk || it.tr || it.voice || it.song || it.magic || it.call || it.orderCard || it.cardDeck || it.cardDraw)) { info = it; break; }
        }
        const ts = h[h.length - 1].timestamp || 0;
        if (!info) return { pv: x.type === 'group' ? '[' + (displayName(x.chat) || '群聊') + '] [消息]' : '[消息]', ts };
        const t = ((info.cardDeck || info.cardDraw) ? '[抽卡]' : info.orderCard ? '[外卖]' : (info.text || (info.imgs ? '[图片]' : info.stk ? '[表情包]' : info.pk ? '[红包]' : info.tr ? '[转账]' : info.voice ? '[语音]' : info.song ? '[歌曲]' : info.magic ? '[魔法卡]' : info.call ? '[通话]' : '[消息]')))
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

    // 仿 iOS 微信主题顶部的「已登录 Windows 电脑」装饰条（只在微信会话列表这一栏显示）
    function decorHtml() {
        return '<div class="c-decor-top" aria-hidden="true"><i class="c-decor-ipad"></i><span>已登录 Windows 电脑</span></div>';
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

    // 右上角三个点：单聊 → C 模式自己的「聊天详情」；群聊 → C 模式自己的「聊天信息」（与 PHONE 原生设置页完全分开）
    function cOpenChatSettings() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先回到一个聊天里'); return; }
        if (currentChatType === 'private') { openCChatDetail(); return; }
        if (currentChatType === 'group') { openCGroupSettings(); return; }
        cToast('暂不支持这个聊天的设置');
    }

    // ==================== 群聊「聊天信息」页（WeChat 模式独立页面，仿 iOS 微信，与 PHONE 原生设置页完全分开） ====================
    function cgsGroup() {
        if (currentChatType !== 'group') return null;
        const g = (db.groups || []).find(x => x.id === currentChatId);
        if (g) {
            if (!Array.isArray(g.members)) g.members = [];
            if (!g.me || typeof g.me !== 'object') g.me = { nickname: '我', persona: '', avatar: '' };
        }
        return g || null;
    }
    function cgsScroll() {
        const b = document.getElementById('c-page-body');
        return b ? (b.scrollTop || 0) : 0;
    }
    function cgsSave() { try { saveData().catch(() => { }); } catch (e) { /* ignore */ } }
    function cgsRefreshChat() {
        try { renderCHome(true); } catch (e) { /* ignore */ }
        try { updateCHeader(); } catch (e) { /* ignore */ }
        try { scheduleSync(true); } catch (e) { /* ignore */ }
    }
    function cgsNameOf(m) { return (m && (m.groupNickname || m.realName || m.name)) || '未命名'; }
    function cgsSwitchRow(label, on, k) {
        return '<button type="button" class="c-gs-row c-gs-swrow" data-act="cgs-toggle" data-k="' + esc(k) + '">' +
            '<span class="c-gs-lb">' + esc(label) + '</span><span class="c-cd-sw' + (on ? ' on' : '') + '"></span></button>';
    }
    function cgsLinkRow(label, value, act, extra) {
        return '<button type="button" class="c-gs-row" data-act="' + esc(act) + '"' + (extra || '') + '>' +
            '<span class="c-gs-lb">' + esc(label) + '</span>' +
            '<span class="c-gs-val">' + (value == null || value === '' ? '' : value) + '</span>' +
            '<span class="c-gs-chev">' + IC.chev + '</span></button>';
    }
    function cgsSelectRow(label, field, cur, opts) {
        const options = opts.map(o => '<option value="' + esc(o[0]) + '"' + (String(cur) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
        return '<div class="c-gs-row"><span class="c-gs-lb">' + esc(label) + '</span>' +
            '<select class="c-gs-sel" data-cgs-select="' + esc(field) + '">' + options + '</select>' +
            '<span class="c-gs-chev">' + IC.chev + '</span></div>';
    }
    function cGroupSettingsHtml(g) {
        const me = g.me || {};
        const meName = me.nickname || '我';
        const members = g.members || [];
        const mbMap = g.memberBubbleThemes || {};
        const afMap = g.memberAvatarFrames || {};
        const mbCnt = members.filter(m => mbMap[m.id]).length;
        const afCnt = members.filter(m => afMap[m.id]).length;
        const theme = g.theme || 'white_pink';
        const showTimestamp = !!g.showTimestamp;
        const dnAuto = g.bubbleDayNightAuto !== false;

        // —— 成员头像网格（我 + 群成员 + 加号）——
        let memTiles = '<button type="button" class="c-gs-mem" data-act="cgs-me">' +
            '<span class="c-gs-av">' + av2(me.avatar, meName) + '</span><span class="c-gs-mnm">' + esc(meName) + '</span></button>';
        members.forEach((m, i) => {
            const nm = cgsNameOf(m);
            memTiles += '<button type="button" class="c-gs-mem' + (i >= 15 ? ' extra' : '') + '" data-act="cgs-member" data-mid="' + esc(m.id) + '">' +
                '<span class="c-gs-av">' + av2(m.avatar, nm) + '</span><span class="c-gs-mnm">' + esc(nm) + '</span></button>';
        });
        memTiles += '<button type="button" class="c-gs-mem c-gs-addmem" data-act="cgs-add-member" title="添加群成员">' +
            '<span class="c-gs-addbox"><span class="c-gs-plus"></span></span></button>';
        let membersHtml = '<div class="c-gs-members" id="c-gs-members"><div class="c-gs-memgrid">' + memTiles + '</div>' +
            (members.length > 15 ? '<button type="button" class="c-gs-more" data-act="cgs-more"><span class="c-gs-moret">更多群成员</span><span class="c-gs-chevd">' + IC.chev + '</span></button>' : '') +
            '</div>';

        // —— 群信息 ——
        const noticeText = String(g.notice || '').trim();
        let noticeBlock = '<button type="button" class="c-gs-noticerow" data-act="cgs-notice">' +
            '<span class="c-gs-noticehd"><span class="c-gs-lb">群公告</span><span class="c-gs-chev">' + IC.chev + '</span></span>';
        if (g.showNotice && noticeText) {
            noticeBlock += '<span class="c-gs-noticetx">' + esc(noticeText) + '</span>';
        } else if (noticeText) {
            noticeBlock += '<span class="c-gs-noticeempty">已关闭群公告</span>';
        } else {
            noticeBlock += '<span class="c-gs-noticeempty">未设置群公告</span>';
        }
        noticeBlock += '</button>';
        let infoHtml = '<div class="c-gs-grp">' +
            cgsLinkRow('群聊名称', esc(g.name || '未命名'), 'cgs-name') +
            cgsLinkRow('群头像', '<span class="c-gs-miniav">' + av2(g.avatar, g.name || '群') + '</span>', 'cgs-avatar') +
            noticeBlock +
            cgsLinkRow('查找聊天内容', '', 'cgs-search') +
            '</div>';

        // —— 消息开关 ——
        let msgHtml = '<div class="c-gs-grp">' +
            cgsSwitchRow('消息免打扰', !!g.muted, 'muted') +
            cgsSwitchRow('置顶聊天', !!g.isPinned, 'isPinned') +
            cgsSwitchRow('提醒', !!g.cRemind, 'cRemind') +
            '</div>';

        // —— 我的群信息 ——
        const myPersonaPreview = String(me.persona || '').replace(/\s+/g, ' ').trim();
        let meHtml = '<div class="c-gs-grp">' +
            cgsLinkRow('我的头像', '<span class="c-gs-miniav">' + av2(me.avatar, meName) + '</span>', 'cgs-me') +
            cgsLinkRow('我的群昵称', esc(me.nickname || '未设置'), 'cgs-me') +
            cgsLinkRow('我的人设', myPersonaPreview ? esc(myPersonaPreview.slice(0, 16)) + (myPersonaPreview.length > 16 ? '…' : '') : '未设置', 'cgs-me') +
            '</div>';

        // —— 群聊功能 ——
        let featHtml = '<div class="c-gs-grp">' +
            cgsSwitchRow('使用专属模型', !!g.exclusiveApiEnabled, 'exclusiveApiEnabled');
        if (g.exclusiveApiEnabled) {
            const presets = db.apiPresets || [];
            const presetOpts = '<option value="">请选择预设</option>' + presets.map(p =>
                '<option value="' + esc(p.name) + '"' + (g.exclusiveApiPreset === p.name ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
            featHtml += '<div class="c-gs-row"><span class="c-gs-lb">选择 API 预设</span>' +
                '<select class="c-gs-sel" data-cgs-select="exclusiveApiPreset">' + presetOpts + '</select>' +
                '<span class="c-gs-chev">' + IC.chev + '</span></div>';
            const model = g.exclusiveModel || '';
            const preset = presets.find(p => p.name === g.exclusiveApiPreset);
            const pm = (preset && preset.data && preset.data.model) ? preset.data.model : '';
            const modelOpts = '<option value="">请先拉取模型</option>' +
                (model ? '<option value="' + esc(model) + '" selected>' + esc(model) + '</option>' : '') +
                (pm && pm !== model ? '<option value="' + esc(pm) + '">' + esc(pm) + '</option>' : '');
            featHtml += '<div class="c-gs-row c-gs-modelrow"><span class="c-gs-lb">专属模型</span>' +
                '<select class="c-gs-sel" id="c-gs-model-sel" data-cgs-select="exclusiveModel">' + modelOpts + '</select>' +
                '<button type="button" class="c-gs-minibtn" data-act="cgs-model-fetch">拉取</button></div>';
        }
        featHtml += cgsSwitchRow('开启允许群内私聊', !!g.allowGossip, 'allowGossip') +
            cgsSwitchRow('自动语音', !!g.groupAutoVoice, 'groupAutoVoice') +
            cgsSwitchRow('我的语音', g.groupUserVoiceEnabled !== false, 'groupUserVoiceEnabled') +
            '</div>';

        // —— 聊天与显示 ——
        const themeList = (typeof colorThemes !== 'undefined' && colorThemes) ? Object.keys(colorThemes).map(k => [k, colorThemes[k].name || k]) : [['white_pink', '白/粉']];
        let dispHtml = '<div class="c-gs-grp">' +
            cgsSelectRow('主题颜色', 'theme', theme, themeList) +
            cgsLinkRow('聊天背景', g.cChatBg ? '已设置' : '默认', 'cgs-bg');
        if (g.cChatBg) dispHtml += cgsLinkRow('恢复默认背景', '', 'cgs-bg-clear');
        dispHtml += cgsSwitchRow('显示时间戳', showTimestamp, 'showTimestamp');
        if (showTimestamp) {
            dispHtml += cgsSelectRow('时间戳位置', 'timestampStyle', g.timestampStyle || 'bubble', [
                ['bubble', '跟随气泡'], ['avatar', '头像下方']
            ]);
        }
        dispHtml += cgsSelectRow('顶部标题布局', 'titleLayout', g.titleLayout || 'left', [
                ['left', '居左 (默认)'], ['center', '居中']
            ]) +
            '<div class="c-gs-row"><span class="c-gs-lb">最大记忆轮数</span>' +
            '<input class="c-gs-num" type="number" inputmode="numeric" min="1" max="999" id="c-gs-maxmem" value="' + esc(String(g.maxMemory || 100)) + '"></div>';

        // 表情包分组
        let stkGroups = [];
        try { stkGroups = [...new Set((db.myStickers || []).reduce((all, s) => all.concat(stickerGroupsOf(s)), []))]; } catch (e) { stkGroups = []; }
        const picked = String(g.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        dispHtml += '<div class="c-gs-block"><div class="c-gs-blockhd"><span class="c-gs-lb">可用表情包分组</span></div>';
        if (stkGroups.length) {
            dispHtml += '<div class="c-gs-chips">' + stkGroups.map(gr =>
                '<button type="button" class="c-gs-chip' + (picked.includes(gr) ? ' on' : '') + '" data-act="cgs-sticker" data-g="' + esc(gr) + '">' + esc(gr) + '</button>').join('') + '</div>';
        } else {
            dispHtml += '<span class="c-gs-muted">暂无表情包分组</span>';
        }
        dispHtml += '</div>';

        // 颜文字分类
        let kaoGroups = [];
        try {
            if (window.ChatKaomoji && typeof window.ChatKaomoji.getAllCategories === 'function') kaoGroups = window.ChatKaomoji.getAllCategories();
            else kaoGroups = [...new Set((db.kaomojiData || []).filter(c => c && !c.hidden).map(c => c.name).filter(Boolean))];
        } catch (e) { kaoGroups = []; }
        const pickedKao = String(g.kaomojiGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        dispHtml += '<div class="c-gs-block"><div class="c-gs-blockhd"><span class="c-gs-lb">可用颜文字分类</span></div>';
        if (kaoGroups.length) {
            dispHtml += '<div class="c-gs-chips">' + kaoGroups.map(gr =>
                '<button type="button" class="c-gs-chip' + (pickedKao.includes(gr) ? ' on' : '') + '" data-act="cgs-kaomoji" data-g="' + esc(gr) + '">' + esc(gr) + '</button>').join('') + '</div>';
        } else {
            dispHtml += '<span class="c-gs-muted">暂无颜文字分类</span>';
        }
        dispHtml += '</div></div>';

        // —— 世界书 / 气泡增强 ——
        const wbBound = (g.worldBookIds || []).filter(id => {
            const b = (db.worldBooks || []).find(x => x && x.type === 'entry' && x.id === id);
            return !!b;
        }).length;
        const eff = (typeof getEffectiveBubbleTheme === 'function') ? getEffectiveBubbleTheme(g) : null;
        const effName = (eff && eff.name) ? eff.name : '默认气泡';
        let extHtml = '<div class="c-gs-grp">' +
            cgsLinkRow('关联世界书', wbBound ? ('已关联 ' + wbBound + ' 条') : '未关联', 'cgs-wb') +
            cgsLinkRow('气泡库', esc(effName), 'cgs-bubble');
        // 成员专属气泡：折叠面板
        extHtml += '<button type="button" class="c-gs-row c-gs-exprow" data-act="cgs-mb-toggle">' +
            '<span class="c-gs-lb">成员专属气泡</span><span class="c-gs-val">' + mbCnt + ' 人已设置</span>' +
            '<span class="c-gs-chev c-gs-rot">' + IC.chev + '</span></button>' +
            '<div class="c-gs-subpanel" id="c-gs-mbpanel">' +
            (members.length ? members.map(m => {
                const tid = mbMap[m.id]; const th = (tid && typeof getBubbleTheme === 'function') ? getBubbleTheme(tid) : null;
                return '<button type="button" class="c-gs-subrow" data-act="cgs-member-bubble" data-mid="' + esc(m.id) + '">' +
                    '<span class="c-gs-subav">' + av2(m.avatar, cgsNameOf(m)) + '</span>' +
                    '<span class="c-gs-subnm">' + esc(cgsNameOf(m)) + '</span>' +
                    '<span class="c-gs-subval">' + esc(th ? th.name : '默认气泡') + '</span>' +
                    '<span class="c-gs-chev">' + IC.chev + '</span></button>';
            }).join('') : '<div class="c-gs-muted" style="padding:12px 16px;">暂无群成员</div>') + '</div>';
        // 成员专属头像框：折叠面板
        extHtml += '<button type="button" class="c-gs-row c-gs-exprow" data-act="cgs-maf-toggle">' +
            '<span class="c-gs-lb">成员专属头像框</span><span class="c-gs-val">' + afCnt + ' 人已设置</span>' +
            '<span class="c-gs-chev c-gs-rot">' + IC.chev + '</span></button>' +
            '<div class="c-gs-subpanel" id="c-gs-mafpanel">' +
            (members.length ? members.map(m => {
                const has = !!afMap[m.id];
                return '<button type="button" class="c-gs-subrow" data-act="cgs-member-af" data-mid="' + esc(m.id) + '">' +
                    '<span class="c-gs-subav">' + av2(m.avatar, cgsNameOf(m)) + '</span>' +
                    '<span class="c-gs-subnm">' + esc(cgsNameOf(m)) + '</span>' +
                    '<span class="c-gs-subval">' + (has ? '已设置' : '未设置') + '</span>' +
                    '<span class="c-gs-chev">' + IC.chev + '</span></button>';
            }).join('') : '<div class="c-gs-muted" style="padding:12px 16px;">暂无群成员</div>') + '</div></div>';

        // —— 自定义气泡样式 ——
        let cssHtml = '<div class="c-gs-grp">' +
            cgsSwitchRow('自定义气泡样式', !!g.useCustomBubbleCss, 'useCustomBubbleCss') +
            cgsLinkRow('气泡样式编辑', g.useCustomBubbleCss ? '已开启' : '未开启', 'cgs-css') +
            cgsSwitchRow('自动切换日夜主题', dnAuto, 'bubbleDayNightAuto');
        if (!dnAuto) {
            cssHtml += cgsSelectRow('固定主题', 'bubbleDayNightFixed', g.bubbleDayNightFixed || 'day', [['day', '日间'], ['night', '夜间']]);
        }
        cssHtml += '</div>';

        return membersHtml + infoHtml + msgHtml + meHtml + featHtml + dispHtml + extHtml + cssHtml +
            '<div class="c-gs-grp"><button type="button" class="c-gs-row c-gs-danger" data-act="cgs-clear">清空聊天记录</button></div>';
    }
    function openCGroupSettings(opts) {
        opts = opts || {};
        const g = cgsGroup();
        if (!g) { cToast('当前不是群聊'); return; }
        const scroll = typeof opts.scroll === 'number' ? opts.scroll : 0;
        openCPage({
            title: '聊天信息 (' + (g.members.length + 1) + ')',
            back: true, chatInfo: true,
            okIcon: IC.search, okDark: true, onOk: openCGSearch,
            html: '<div class="c-gs">' + cGroupSettingsHtml(g) + '</div>',
            onOpen: function (body) {
                body.querySelectorAll('[data-cgs-select]').forEach(sel => {
                    sel.addEventListener('click', e => e.stopPropagation());
                    sel.addEventListener('change', () => {
                        const gg = cgsGroup(); if (!gg) return;
                        const f = sel.dataset.cgsSelect;
                        gg[f] = sel.value;
                        if (f === 'bubbleDayNightFixed') {
                            try { if (typeof syncBubbleDnUI === 'function') syncBubbleDnUI('group', false, sel.value, true); } catch (e) { /* ignore */ }
                        }
                        cgsSave(); cgsRefreshChat();
                    });
                });
                const mm = body.querySelector('#c-gs-maxmem');
                if (mm) {
                    mm.addEventListener('change', () => {
                        const gg = cgsGroup(); if (!gg) return;
                        let n = parseInt(mm.value, 10); if (!n || n < 1) n = 1; if (n > 999) n = 999;
                        mm.value = String(n); gg.maxMemory = n; cgsSave();
                    });
                }
                if (scroll) requestAnimationFrame(() => { try { body.scrollTop = scroll; } catch (e) { /* ignore */ } });
            }
        });
    }

    function cgsReadImage(file, maxW) {
        if (typeof compressImage === 'function') return compressImage(file, { quality: 0.85, maxWidth: maxW || 600, maxHeight: maxW || 600 });
        return new Promise((res, rej) => {
            const fr = new FileReader();
            fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file);
        });
    }
    function cgsToggle(el) {
        const g = cgsGroup(); const k = el && el.dataset ? el.dataset.k : '';
        if (!g || !k) return;
        const sc = cgsScroll();
        const oldAllow = !!g.allowGossip;
        if (k === 'bubbleDayNightAuto') {
            const cur = g[k] !== false;
            g[k] = !cur;
            if (!g[k] && !g.bubbleDayNightFixed) {
                g.bubbleDayNightFixed = (typeof getBubbleDnFixedMode === 'function') ? getBubbleDnFixedMode('group') : 'day';
            }
            try { if (typeof syncBubbleDnUI === 'function') syncBubbleDnUI('group', g[k] !== false, g.bubbleDayNightFixed || 'day', false); } catch (e) { /* ignore */ }
        } else {
            g[k] = !g[k];
        }
        if (k === 'allowGossip' && oldAllow !== !!g.allowGossip) {
            if (!Array.isArray(g.history)) g.history = [];
            const sysContent = g.allowGossip
                ? '[system: 本群允许“群成员私聊”。（本条不可见，无需做出回应，请自然地继续群内聊天）]'
                : '[system: 本群已关闭“群成员私聊”。请停止所有私聊，禁止再发送任何私聊格式的消息。（本条不可见，无需做出回应，请自然地继续群内聊天）]';
            g.history.push({ id: 'msg_' + Date.now(), role: 'system', content: sysContent, parts: [{ type: 'text', text: sysContent }], timestamp: Date.now() });
        }
        if (k === 'useCustomBubbleCss') {
            try { if (typeof updateCustomBubbleStyle === 'function') updateCustomBubbleStyle(currentChatId, g.customBubbleCss || '', !!g.useCustomBubbleCss); } catch (e) { /* ignore */ }
        }
        if (k === 'isPinned') { try { renderCHome(true); } catch (e) { /* ignore */ } }
        cgsSave(); cgsRefreshChat();
        openCGroupSettings({ scroll: sc });
    }
    function cgsToggleSticker(el) {
        const g = cgsGroup(); if (!g) return;
        const gr = el.dataset.g || '';
        if (!gr) return;
        const list = String(g.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        const i = list.indexOf(gr);
        if (i >= 0) list.splice(i, 1); else list.push(gr);
        g.stickerGroups = list.join(',');
        el.classList.toggle('on', list.includes(gr));
        cgsSave();
    }
    function cgsToggleKaomoji(el) {
        const g = cgsGroup(); if (!g) return;
        const gr = el.dataset.g || '';
        if (!gr) return;
        const list = String(g.kaomojiGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        const i = list.indexOf(gr);
        if (i >= 0) list.splice(i, 1); else list.push(gr);
        g.kaomojiGroups = list.join(',');
        el.classList.toggle('on', list.includes(gr));
        cgsSave();
    }
    function cgsTogglePanel(el, panelId) {
        const p = document.getElementById(panelId);
        if (!p) return;
        const on = p.classList.toggle('open');
        el.classList.toggle('open', on);
    }
    function cgsToggleMore(el) {
        const box = document.getElementById('c-gs-members');
        if (!box) return;
        const on = box.classList.toggle('expanded');
        el.classList.toggle('open', on);
        const tx = el.querySelector('.c-gs-moret');
        if (tx) tx.textContent = on ? '收起群成员' : '更多群成员';
    }
    async function cgsModelFetch(btn) {
        const g = cgsGroup(); if (!g) return;
        if (!g.exclusiveApiPreset) { cToast('请先选择 API 预设！'); return; }
        const preset = (db.apiPresets || []).find(p => p.name === g.exclusiveApiPreset);
        const data = (preset && preset.data) ? preset.data : {};
        let apiUrl = (data.apiUrl || '').trim();
        const apiKey = (data.apiKey || '').trim();
        const provider = data.provider || 'newapi';
        if (!apiUrl || !apiKey) { cToast('这个预设还没填 API 地址和密钥！'); return; }
        if (apiUrl.endsWith('/')) apiUrl = apiUrl.slice(0, -1);
        if (typeof BLOCKED_API_DOMAINS !== 'undefined' && BLOCKED_API_DOMAINS.some(domain => apiUrl.includes(domain))) {
            cToast('该 API 站点已被屏蔽，无法使用！'); return;
        }
        const endpoint = provider === 'gemini'
            ? (apiUrl + '/v1beta/models?key=' + (typeof getRandomValue === 'function' ? getRandomValue(apiKey) : apiKey))
            : (apiUrl + '/v1/models');
        const sel = document.getElementById('c-gs-model-sel');
        const cur = g.exclusiveModel || '';
        if (btn) { btn.disabled = true; btn.textContent = '拉取中'; }
        try {
            const headers = provider === 'gemini' ? {} : { Authorization: 'Bearer ' + apiKey };
            const response = await fetch(endpoint, { method: 'GET', headers });
            if (!response.ok) throw new Error('网络响应错误: ' + response.status);
            const payload = await response.json();
            const models = provider === 'gemini'
                ? (payload.models || []).map(m => m.name.replace('models/', ''))
                : (payload.data || []).map(m => m.id);
            if (sel) {
                sel.innerHTML = '';
                if (!models.length) {
                    sel.innerHTML = '<option value="">未找到可用模型</option>';
                } else {
                    models.forEach(m => {
                        const opt = document.createElement('option');
                        opt.value = m; opt.textContent = m;
                        sel.appendChild(opt);
                    });
                    const keep = models.includes(cur) ? cur : (data.model || models[0]);
                    if (keep && models.includes(keep)) sel.value = keep;
                    g.exclusiveModel = sel.value;
                }
                cgsSave();
            }
            cToast(models.length ? '模型列表拉取成功！' : '未找到可用模型');
        } catch (err) {
            console.error('[CMode] group model fetch failed:', err);
            cToast((err && err.message) ? err.message : '拉取失败');
            if (sel) sel.innerHTML = '<option value="">拉取失败</option>';
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '拉取'; }
        }
    }
    function openCGNameEdit() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        openCPage({
            title: '群聊名称', back: true, chatDetail: true, okText: '完成',
            html: '<div class="c-gs-editwrap"><div class="c-gs-editcard"><input id="c-gs-name-in" type="text" maxlength="40" placeholder="输入群聊名称" value="' + esc(g.name || '') + '" autocomplete="off"></div></div>',
            onBack: () => openCGroupSettings({ scroll: sc }),
            onOpen: body => { const inp = body.querySelector('#c-gs-name-in'); if (inp) setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) { /* ignore */ } }, 80); },
            onOk: body => {
                const inp = body.querySelector('#c-gs-name-in');
                const v = inp ? (inp.value || '').trim() : '';
                if (!v) { cToast('群聊名称不能为空'); return; }
                if (v !== g.name) {
                    g.name = v;
                    try { if (typeof sendRenameNotification === 'function') sendRenameNotification(g, v); } catch (e) { /* ignore */ }
                    cgsSave(); cgsRefreshChat();
                }
                openCGroupSettings({ scroll: sc });
            }
        });
    }
    function pickCGSAvatar() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.addEventListener('change', async () => {
            const f = inp.files && inp.files[0];
            if (!f) { try { inp.remove(); } catch (e) { /* ignore */ } return; }
            try {
                const url = await cgsReadImage(f, 400);
                g.avatar = url;
                cgsSave(); cgsRefreshChat();
                if (document.getElementById('c-page') && document.getElementById('c-page').classList.contains('on')) openCGroupSettings({ scroll: sc });
                cToast('群头像已更新');
            } catch (e) {
                console.error('[CMode] group avatar failed:', e);
                cToast('图片处理失败，请重试');
            }
            try { inp.remove(); } catch (e) { /* ignore */ }
        });
        inp.click();
    }
    function openCGNoticeEdit() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        const enabled = !!g.showNotice;
        openCPage({
            title: '群公告', back: true, chatDetail: true, okText: '完成',
            html: '<div class="c-gs-editwrap">' +
                '<div class="c-gs-grp"><button type="button" class="c-gs-row c-gs-swrow" id="c-gs-notice-en"><span class="c-gs-lb">启用群公告</span><span class="c-cd-sw' + (enabled ? ' on' : '') + '"></span></button></div>' +
                '<div class="c-gs-editcard c-gs-noticecard"><textarea id="c-gs-notice-ta" placeholder="输入群公告"' + (enabled ? '' : ' disabled') + '>' + esc(g.notice || '') + '</textarea></div></div>',
            onBack: () => openCGroupSettings({ scroll: sc }),
            onOpen: body => {
                const sw = body.querySelector('#c-gs-notice-en');
                const ta = body.querySelector('#c-gs-notice-ta');
                sw.dataset.on = enabled ? '1' : '0';
                sw.addEventListener('click', () => {
                    const on = sw.dataset.on !== '1';
                    sw.dataset.on = on ? '1' : '0';
                    sw.querySelector('.c-cd-sw').classList.toggle('on', on);
                    ta.disabled = !on;
                    if (on) setTimeout(() => { try { ta.focus(); } catch (e) { /* ignore */ } }, 50);
                });
            },
            onOk: body => {
                const on = body.querySelector('#c-gs-notice-en').dataset.on === '1';
                const ta = body.querySelector('#c-gs-notice-ta');
                const oldShow = !!g.showNotice;
                const oldText = String(g.notice || '').trim();
                g.showNotice = on;
                g.notice = ta ? ta.value.trim() : '';
                if (on && g.notice && (!oldShow || oldText !== g.notice)) {
                    g.noticeUnread = true;
                } else if (!on || !g.notice) {
                    g.noticeUnread = false;
                }
                cgsSave(); cgsRefreshChat();
                cNoticeSig = ''; cRenderGroupNotice(g);
                openCGroupSettings({ scroll: sc });
                cToast('群公告已保存');
            }
        });
    }
    function openCGSearch() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        openCPage({
            title: '查找聊天内容', back: true, chatDetail: true,
            onBack: () => openCGroupSettings({ scroll: sc }),
            html: '<div class="c-cds">' +
                '<div class="c-cds-bar"><div class="c-search c-cds-in"><span class="c-sic">' + IC.search + '</span>' +
                '<input id="c-gs-q" placeholder="搜索聊天内容" autocomplete="off"></div></div>' +
                '<div class="c-cds-res" id="c-gs-res"></div></div>',
            onOpen: body => {
                const inp = body.querySelector('#c-gs-q');
                const res = body.querySelector('#c-gs-res');
                const draw = () => {
                    const q = (inp.value || '').trim().toLowerCase();
                    if (!q) { res.innerHTML = '<div class="c-cds-hint">搜索群聊记录</div>'; return; }
                    const hits = (g.history || []).slice().reverse().filter(m => {
                        const info = displayOf(m, g);
                        const tx = ((info && info.text) || '') + ' ' + (m && m.content || '');
                        return String(tx).toLowerCase().indexOf(q) >= 0;
                    });
                    if (!hits.length) { res.innerHTML = '<div class="c-cds-hint">没有找到相关聊天记录</div>'; return; }
                    res.innerHTML = hits.map(m => {
                        const info = displayOf(m, g) || {};
                        let tx = info.text || (info.imgs ? '[图片]' : info.stk ? '[表情包]' : info.pk ? '[红包]' : info.tr ? '[转账]' : info.voice ? '[语音]' : info.song ? '[歌曲]' : info.call ? '[通话]' : '[消息]');
                        const who = info.who === 'me' ? '我' : (info.who === 'sys' ? '' : (info.name || '群成员'));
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
    function openCGMeEdit() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        let tmp = g.me.avatar || '';
        openCPage({
            title: '我的群信息', back: true, chatDetail: true, okText: '完成',
            html: '<div class="c-gs-editwrap">' +
                '<div class="c-gs-editcard c-gs-meavcard"><button type="button" class="c-gs-meavbtn" id="c-gs-meav-btn" title="更换头像">' +
                '<span class="c-gs-meav" id="c-gs-meav">' + av2(tmp, g.me.nickname || '我') + '</span>' +
                '<span class="c-gs-meavtip">更换群头像</span></button>' +
                '<input type="file" id="c-gs-meav-file" accept="image/*" style="display:none;"></div>' +
                '<div class="c-gs-editcard"><div class="c-gs-editlab">我的群昵称</div><input id="c-gs-mename" type="text" maxlength="30" placeholder="输入群昵称" value="' + esc(g.me.nickname || '') + '" autocomplete="off"></div>' +
                '<div class="c-gs-editcard"><div class="c-gs-editlab">我的人设</div><textarea id="c-gs-mepersona" placeholder="输入人设">' + esc(g.me.persona || '') + '</textarea></div></div>',
            onBack: () => openCGroupSettings({ scroll: sc }),
            onOpen: body => {
                const file = body.querySelector('#c-gs-meav-file');
                const box = body.querySelector('#c-gs-meav');
                body.querySelector('#c-gs-meav-btn').addEventListener('click', () => file.click());
                file.addEventListener('change', async () => {
                    const f = file.files && file.files[0];
                    if (!f) return;
                    file.value = '';
                    try {
                        const url = await cgsReadImage(f, 400);
                        tmp = url;
                        const nmEl = body.querySelector('#c-gs-mename');
                        box.innerHTML = av2(url, (nmEl && nmEl.value) || g.me.nickname || '我');
                    } catch (e) { cToast('图片处理失败，请重试'); }
                });
            },
            onOk: body => {
                g.me.avatar = tmp;
                g.me.nickname = (body.querySelector('#c-gs-mename').value || '').trim();
                g.me.persona = body.querySelector('#c-gs-mepersona').value;
                cgsSave(); cgsRefreshChat();
                openCGroupSettings({ scroll: sc });
                cToast('我的群信息已保存');
            }
        });
    }
    function openCGMenEdit(mid) {
        const g = cgsGroup(); if (!g) return;
        const m = g.members.find(x => x.id === mid);
        if (!m) { cToast('成员不存在'); return; }
        const sc = cgsScroll();
        const oldNm = cgsNameOf(m);
        let tmp = m.avatar || '';
        openCPage({
            title: '群成员信息', back: true, chatDetail: true, okText: '完成',
            html: '<div class="c-gs-editwrap">' +
                '<div class="c-gs-editcard c-gs-meavcard"><button type="button" class="c-gs-meavbtn" id="c-gs-memav-btn" title="更换头像">' +
                '<span class="c-gs-meav" id="c-gs-memav">' + av2(tmp, oldNm) + '</span>' +
                '<span class="c-gs-meavtip">更换成员头像</span></button>' +
                '<input type="file" id="c-gs-memav-file" accept="image/*" style="display:none;"></div>' +
                '<div class="c-gs-editcard"><div class="c-gs-editlab">群昵称</div><input id="c-gs-memnick" type="text" maxlength="30" placeholder="输入群昵称" value="' + esc(m.groupNickname || '') + '" autocomplete="off"></div>' +
                '<div class="c-gs-editcard"><div class="c-gs-editlab">真实姓名 / 角色名</div><input id="c-gs-memreal" type="text" maxlength="30" placeholder="输入真实姓名或角色名" value="' + esc(m.realName || '') + '" autocomplete="off"></div>' +
                '<div class="c-gs-editcard"><div class="c-gs-editlab">人设</div><textarea id="c-gs-mempersona" placeholder="输入人设">' + esc(m.persona || '') + '</textarea></div>' +
                (g.members.length > 1 ? '<div class="c-gs-grp" style="margin-top:16px;"><button type="button" class="c-gs-row c-gs-danger" id="c-gs-memremove">移出群聊</button></div>' : '') +
                '</div>',
            onBack: () => openCGroupSettings({ scroll: sc }),
            onOpen: body => {
                const file = body.querySelector('#c-gs-memav-file');
                const box = body.querySelector('#c-gs-memav');
                body.querySelector('#c-gs-memav-btn').addEventListener('click', () => file.click());
                file.addEventListener('change', async () => {
                    const f = file.files && file.files[0];
                    if (!f) return;
                    file.value = '';
                    try {
                        const url = await cgsReadImage(f, 400);
                        tmp = url;
                        const nEl = body.querySelector('#c-gs-memnick');
                        box.innerHTML = av2(url, (nEl && nEl.value) || oldNm);
                    } catch (e) { cToast('图片处理失败，请重试'); }
                });
                const rm = body.querySelector('#c-gs-memremove');
                if (rm) rm.addEventListener('click', () => {
                    if (!confirm('将「' + oldNm + '」移出群聊？')) return;
                    try { if (typeof window.snapshotGroupMemberOnRemoval === 'function') window.snapshotGroupMemberOnRemoval(g, m); } catch (e) { /* ignore */ }
                    g.members = g.members.filter(x => x.id !== m.id);
                    if (!Array.isArray(g.history)) g.history = [];
                    g.history.push({ id: 'msg_' + Date.now(), role: 'system', content: '[群主已将' + oldNm + '移出了群聊]', timestamp: Date.now() });
                    cgsSave(); cgsRefreshChat();
                    openCGroupSettings({ scroll: sc });
                    cToast('已移出群聊');
                    if (typeof window.triggerGroupEventReply === 'function') window.triggerGroupEventReply(g, 420);
                });
            },
            onOk: body => {
                m.avatar = tmp;
                m.groupNickname = (body.querySelector('#c-gs-memnick').value || '').trim() || oldNm;
                m.realName = (body.querySelector('#c-gs-memreal').value || '').trim() || m.realName;
                m.persona = body.querySelector('#c-gs-mempersona').value;
                cgsSave(); cgsRefreshChat();
                openCGroupSettings({ scroll: sc });
                cToast('成员信息已保存');
            }
        });
    }
    function openCGAddMembers() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        const inGroup = new Set();
        g.members.forEach(m => {
            if (m.originalCharId) inGroup.add(m.originalCharId);
            if (m.id) inGroup.add(String(m.id).replace(/^member_/, ''));
        });
        const cands = (typeof getGroupInviteAvailableChars === 'function')
            ? getGroupInviteAvailableChars(g)
            : (db.characters || []).filter(c => c && !c.altOf && !inGroup.has(c.id));
        const html = '<div class="c-gs-editwrap">' + (cands.length
            ? '<div class="c-gs-pickwrap">' + cands.map(c => {
                const nm = ((typeof displayName === 'function') ? displayName(c) : '') || c.remarkName || c.name || '未命名';
                return '<button type="button" class="c-gs-pick" data-pick-id="' + esc(c.id) + '">' +
                    '<span class="c-gs-pick-av">' + av2(c.avatar, nm) + '</span>' +
                    '<span class="c-gs-pick-nm">' + esc(nm) + '</span><span class="c-gs-check"></span></button>';
            }).join('') + '</div>'
            : '<div class="c-none">没有可邀请的联系人</div>') + '</div>';
        openCPage({
            title: '添加群成员', back: true, chatDetail: true, okText: '完成',
            html,
            onBack: () => openCGroupSettings({ scroll: sc }),
            onOpen: body => { body.querySelectorAll('.c-gs-pick').forEach(btn => btn.addEventListener('click', () => btn.classList.toggle('on'))); },
            onOk: body => {
                const ids = [...body.querySelectorAll('.c-gs-pick.on')].map(b => b.dataset.pickId);
                if (!ids.length) { cToast('请选择要邀请的成员'); return; }
                const names = [];
                ids.forEach(id => {
                    const c = (db.characters || []).find(x => x.id === id);
                    if (!c) return;
                    const nm = ((typeof displayName === 'function') ? displayName(c) : '') || c.remarkName || c.name || '成员';
                    g.members.push({
                        id: 'member_' + c.id, originalCharId: c.id,
                        realName: c.realName || nm, groupNickname: c.remarkName || nm,
                        persona: c.persona || '', avatar: c.avatar || ''
                    });
                    names.push(nm);
                });
                if (!names.length) return;
                if (!Array.isArray(g.history)) g.history = [];
                g.history.push({ id: 'msg_' + Date.now(), role: 'system', content: '[群主邀请了' + names.join('、') + '进入了群聊]', timestamp: Date.now() });
                cgsSave(); cgsRefreshChat();
                openCGroupSettings({ scroll: sc });
                cToast('已添加群成员');
                if (typeof window.triggerGroupEventReply === 'function') window.triggerGroupEventReply(g, 420);
            }
        });
    }
    function openCGWorldBooks() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        const entries = (db.worldBooks || []).filter(b => b && b.type === 'entry');
        const globalIds = new Set();
        try {
            (db.worldBooks || []).forEach(wb => {
                if (wb && wb.type === 'folder' && wb.global && typeof getFolderEntryIds === 'function') {
                    getFolderEntryIds(wb.id).forEach(id => globalIds.add(id));
                }
            });
        } catch (e) { /* ignore */ }
        const sel = new Set((g.worldBookIds || []).filter(id => !globalIds.has(id)));
        const html = '<div class="c-gs-editwrap">' + (entries.length
            ? '<div class="c-gs-wbwrap">' + entries.map(b => {
                const isGlob = globalIds.has(b.id);
                const isSel = isGlob || sel.has(b.id);
                return '<button type="button" class="c-gs-wbrow' + (isSel ? ' on' : '') + (isGlob ? ' global' : '') + '" data-wb-id="' + esc(b.id) + '"' + (isGlob ? ' disabled' : '') + '>' +
                    '<span class="c-gs-wbnm">' + esc(b.name || '未命名条目') + '<small>' + esc(b.category || '未分类') + (isGlob ? ' · 全局自动绑定' : '') + '</small></span>' +
                    '<span class="c-gs-check"></span></button>';
            }).join('') + '</div>'
            : '<div class="c-none">还没有世界书条目</div>') + '</div>';
        openCPage({
            title: '关联世界书', back: true, chatDetail: true, okText: '完成',
            html,
            onBack: () => openCGroupSettings({ scroll: sc }),
            onOpen: body => { body.querySelectorAll('.c-gs-wbrow').forEach(row => { if (row.disabled) return; row.addEventListener('click', () => row.classList.toggle('on')); }); },
            onOk: body => {
                const ids = [...body.querySelectorAll('.c-gs-wbrow.on')].map(r => r.dataset.wbId);
                let merged = ids;
                try { if (typeof mergeGlobalWbEntryIds === 'function') merged = mergeGlobalWbEntryIds(ids); } catch (e) { /* ignore */ }
                g.worldBookIds = merged;
                cgsSave();
                openCGroupSettings({ scroll: sc });
                cToast('关联世界书已保存');
            }
        });
    }
    function openCGBubblePick() {
        const g = cgsGroup(); if (!g) return;
        if (typeof openBubbleLibraryOverlay !== 'function') { cToast('气泡库暂时不可用'); return; }
        const sc = cgsScroll();
        openBubbleLibraryOverlay({
            current: g.bubbleThemeId || '',
            title: '选择群聊气泡',
            onPick: function (id) {
                const gg = cgsGroup(); if (!gg) return;
                gg.bubbleThemeId = id || '';
                try {
                    if (typeof applyBubbleThemeStyle === 'function') {
                        const modes = (typeof chatBubbleThemeModes === 'function') ? chatBubbleThemeModes(gg) : { b: true, a: true };
                        applyBubbleThemeStyle(currentChatId, gg.bubbleThemeId, { skipB: !modes.b, skipA: !modes.a });
                    }
                } catch (e) { /* ignore */ }
                cgsSave(); cgsRefreshChat();
                openCGroupSettings({ scroll: sc });
            }
        });
    }
    function openCGMemberBubble(mid) {
        const g = cgsGroup(); if (!g) return;
        const m = g.members.find(x => x.id === mid); if (!m) return;
        if (typeof openBubbleLibraryOverlay !== 'function') { cToast('气泡库暂时不可用'); return; }
        const sc = cgsScroll();
        openBubbleLibraryOverlay({
            current: (g.memberBubbleThemes || {})[mid] || '',
            title: cgsNameOf(m) + ' 的专属气泡',
            onPick: function (id) {
                const gg = cgsGroup(); if (!gg) return;
                if (!gg.memberBubbleThemes || typeof gg.memberBubbleThemes !== 'object') gg.memberBubbleThemes = {};
                if (id) gg.memberBubbleThemes[mid] = id; else delete gg.memberBubbleThemes[mid];
                try { if (typeof applyGroupMemberBubbleStyles === 'function') applyGroupMemberBubbleStyles(currentChatId); } catch (e) { /* ignore */ }
                cgsSave(); cgsRefreshChat();
                openCGroupSettings({ scroll: sc });
            }
        });
    }
    function openCGMemberAf(mid) {
        const g = cgsGroup(); if (!g) return;
        const m = g.members.find(x => x.id === mid); if (!m) return;
        if (typeof openMemberAvatarFramePicker !== 'function') { cToast('头像框设置暂时不可用'); return; }
        const sc = cgsScroll();
        openMemberAvatarFramePicker(m);
        const ov = document.getElementById('member-af-picker-overlay');
        if (ov) {
            ov.addEventListener('click', function (e) {
                const hit = e.target.closest('#maf-save-btn,#maf-remove-btn,#maf-cancel-btn') || e.target === ov;
                if (!hit) return;
                setTimeout(() => {
                    const page = document.getElementById('c-page');
                    if (page && page.classList.contains('on') && document.body.classList.contains('c-mode')) openCGroupSettings({ scroll: sc });
                    cgsRefreshChat();
                }, 450);
            });
        }
    }
    function openCGCssPage() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        openCPage({
            title: '自定义气泡样式', back: true, chatDetail: true, okText: '完成',
            html: '<div class="c-gs-csspage">' +
                '<div class="c-gs-csscard">' +
                '<div class="c-gs-cssprev" id="c-gs-cssprev"></div>' +
                '<textarea id="c-gs-css-ta" class="c-gs-cssta" placeholder="输入 CSS" autocapitalize="off" autocomplete="off" spellcheck="false">' + esc(g.customBubbleCss || '') + '</textarea>' +
                '<div class="c-gs-cssfoot"><button type="button" class="c-gs-cssbtn" id="c-gs-css-reset">重置为空</button></div>' +
                '</div></div>',
            onBack: () => openCGroupSettings({ scroll: sc }),
            onOpen: body => {
                const ta = body.querySelector('#c-gs-css-ta');
                const prev = body.querySelector('#c-gs-cssprev');
                const draw = () => {
                    if (typeof updateBubbleCssPreview !== 'function') return;
                    const theme = ((typeof colorThemes !== 'undefined' && colorThemes) ? colorThemes[g.theme || 'white_pink'] : null) ||
                        { sent: { bg: '#95ec69', text: '#000' }, received: { bg: '#fff', text: '#000' } };
                    let dark = null;
                    try { if (typeof getBubbleDnPreviewDark === 'function') dark = getBubbleDnPreviewDark('group'); } catch (e) { dark = null; }
                    updateBubbleCssPreview(prev, ta.value, !g.useCustomBubbleCss, theme, dark);
                };
                let timer = 0;
                ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(draw, 240); });
                body.querySelector('#c-gs-css-reset').addEventListener('click', () => { ta.value = ''; draw(); });
                draw();
            },
            onOk: body => {
                const ta = body.querySelector('#c-gs-css-ta');
                g.customBubbleCss = ta ? ta.value : '';
                try { if (typeof updateCustomBubbleStyle === 'function') updateCustomBubbleStyle(currentChatId, g.customBubbleCss, !!g.useCustomBubbleCss); } catch (e) { /* ignore */ }
                cgsSave(); cgsRefreshChat();
                openCGroupSettings({ scroll: sc });
                cToast('气泡样式已保存');
            }
        });
    }
    function pickCGSBg() {
        const g = cgsGroup(); if (!g) return;
        const sc = cgsScroll();
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.addEventListener('change', async () => {
            const f = inp.files && inp.files[0];
            if (!f) { try { inp.remove(); } catch (e) { /* ignore */ } return; }
            try {
                const url = await cgsReadImage(f, 1600);
                g.cChatBg = url;
                cgsSave();
                try { applyCChatBg(); } catch (e) { /* ignore */ }
                if (document.getElementById('c-page') && document.getElementById('c-page').classList.contains('on')) openCGroupSettings({ scroll: sc });
                cToast('聊天背景已设置');
            } catch (e) {
                console.error('[CMode] group chat bg failed:', e);
                cToast('背景图片没设置成功');
            }
            try { inp.remove(); } catch (e) { /* ignore */ }
        });
        inp.click();
    }
    function clearCGSBg() {
        const g = cgsGroup(); if (!g) return;
        if (!g.cChatBg) return;
        const sc = cgsScroll();
        delete g.cChatBg;
        cgsSave();
        try { applyCChatBg(); } catch (e) { /* ignore */ }
        openCGroupSettings({ scroll: sc });
        cToast('已恢复默认背景');
    }
    function cgsClearHistory() {
        const g = cgsGroup(); if (!g) return;
        if (!(g.history || []).length) { cToast('聊天记录已经是空的'); return; }
        if (!confirm('清空「' + (g.name || '群聊') + '」的聊天记录？\n角色本身、总结和记忆都会留着。')) return;
        g.history = [];
        g.unreadCount = 0;
        if (window.MieBadgeSync) { try { window.MieBadgeSync.update(); } catch (e) { /* ignore */ } }
        if (currentChatId === g.id) readIds.clear();
        cgsSave(); cgsRefreshChat();
        closeCPage();
        cToast('聊天记录已清空');
    }

    // ==================== 聊天详情（WeChat 模式 · 单聊角色） ====================
    function cdSwitchRow(key, label, on) {
        return '<button type="button" class="c-cd-row c-cd-swrow" data-act="cd-toggle" data-k="' + key + '">' +
            '<span class="c-cd-lb">' + esc(label) + '</span>' +
            '<span class="c-cd-sw' + (on ? ' on' : '') + '"></span></button>';
    }

    let cProfileOrigin = 'detail'; // 资料卡返回去向：detail=聊天详情，chat=直接从聊天页头像打开

    function openCChatDetail() {
        cProfileOrigin = 'detail';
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

    // ===== 角色朋友圈（WeChat 资料卡 → 朋友圈）：数据与 phone 模式动态共用 db.communityMoments =====
    function cRoleMomentsOf(chat) {
        if (!chat) return [];
        const nm = String(chat.name || chat.realName || '').trim();
        return (db.communityMoments || []).filter(m => {
            if (!m || m.authorType !== 'character') return false;
            if (m.authorId && chat.id) return m.authorId === chat.id;
            return !!(nm && m.authorName === nm);
        }).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
    }

    // 视频动态字段兼容：videoDataUrl/videoPoster 为主，也兼容 moment.video（字符串或对象）
    function cMomentVideoSrc(m) {
        if (!m) return '';
        if (typeof m.videoDataUrl === 'string' && m.videoDataUrl) return m.videoDataUrl;
        if (m.video && typeof m.video === 'object') return String(m.video.src || m.video.url || m.video.data || '');
        if (typeof m.video === 'string') return m.video;
        return '';
    }
    function cMomentVideoPoster(m) {
        if (!m) return '';
        if (typeof m.videoPoster === 'string' && m.videoPoster) return m.videoPoster;
        if (m.video && typeof m.video === 'object') return String(m.video.poster || '');
        return '';
    }

    function cMomentMediaList(m) {
        if (!m) return [];
        const out = [];
        (Array.isArray(m.images) ? m.images : []).forEach(src => { if (src) out.push({ type: 'image', src: src }); });
        const vs = cMomentVideoSrc(m);
        if (vs) out.push({ type: 'video', src: vs, poster: cMomentVideoPoster(m) });
        return out;
    }

    // 资料卡「朋友圈」右侧预览：取最近 5 条带图/视频的动态，每条取第一张媒体；纯文字动态不占预览位
    function cRoleMomentPreview(chat, limit) {
        const max = limit || 5;
        const out = [];
        const list = cRoleMomentsOf(chat);
        for (let i = 0; i < list.length && out.length < max; i++) {
            const media = cMomentMediaList(list[i]);
            if (media.length) out.push(media[0]);
        }
        return out;
    }

    // 个性签名：手动在「朋友资料 → 朋友圈」改过的优先 → AI 更新过的 → 角色档案生成时的个性签名；都没有就为空
    function cMomentSignature(chat) {
        if (!chat) return '';
        if (typeof chat.cMomentSignature === 'string') return chat.cMomentSignature.trim();
        if (chat.momentsSignature) return String(chat.momentsSignature).trim();
        const q = chat.profile && chat.profile.quote;
        return q ? String(q).trim() : '';
    }

    function cdpMomPreviewHtml(chat) {
        const media = cRoleMomentPreview(chat, 5);
        if (!media.length) return '';
        return media.map(it => {
            if (it.type === 'video') {
                const st = it.poster ? ' style="background-image:url(&quot;' + esc(it.poster) + '&quot;)"' : '';
                return '<span class="c-cdp-momph c-cdp-momvid"' + st + '><span class="c-playico">' + IC.play + '</span></span>';
            }
            return '<img class="c-cdp-momth" src="' + esc(it.src) + '" alt="">';
        }).join('');
    }

    function cRoleMomentRow(m) {
        const d = new Date(Number(m.timestamp) || Date.now());
        const day = d.getDate();
        const mon = (d.getMonth() + 1) + '月';
        const text = m.content ? wxEm(m.content) : '';
        const imgs = (Array.isArray(m.images) ? m.images : []).filter(Boolean);
        const vsrc = cMomentVideoSrc(m);
        const poster = cMomentVideoPoster(m);
        let body = '';
        if (imgs.length || vsrc) {
            // 参考微信相册：媒体方图在左（多条时 2×2 小网格），文案在右侧顶部、无灰底气泡
            const parts = [];
            imgs.forEach(u => { parts.push('<img src="' + esc(u) + '" loading="lazy" data-act="zoom" alt="">'); });
            if (vsrc) {
                parts.push('<button type="button" class="c-rmo-vid" data-act="cvideo" data-src="' + esc(vsrc) + '"' +
                    (poster ? ' style="background-image:url(&quot;' + esc(poster) + '&quot;)"' : '') +
                    ' aria-label="播放视频"><span class="c-playico">' + IC.play + '</span></button>');
            }
            let mediaHtml = parts.slice(0, 4).join('');
            if (parts.length > 4) mediaHtml += '<span class="c-rmo-more">+' + (parts.length - 4) + '</span>';
            body = '<div class="c-rmo-post">' +
                '<div class="c-rmo-media' + (parts.length === 1 ? ' one' : '') + '">' + mediaHtml + '</div>' +
                (text ? '<div class="c-rmo-cap">' + text + '</div>' : '') +
                '</div>';
        } else if (text) {
            body = '<div class="c-rmo-tx">' + text + '</div>';
        }
        return '<div class="c-rmo" data-mid="' + esc(m.id || '') + '">' +
            '<div class="c-rmo-date"><span class="c-rmo-day">' + day + '</span><span class="c-rmo-mon">' + mon + '</span></div>' +
            '<div class="c-rmo-bd">' + body + '</div></div>';
    }

    function roleMomentsHtml(chat) {
        if (!chat) return '';
        const nm = displayName(chat) || chat.name || 'TA';
        const cover = typeof chat.cMomentCover === 'string' ? chat.cMomentCover : '';
        const sig = cMomentSignature(chat);
        const list = cRoleMomentsOf(chat);
        let html = '<div class="c-rmo-hero">' +
            (cover ? '<img class="c-rmo-coverimg" src="' + esc(cover) + '" alt="">' : '') +
            '<div class="c-rmo-shade"></div>' +
            '<div class="c-rmo-hname">' + esc(nm) + '</div>' +
            '<div class="c-rmo-hav">' + av2(chat.avatar, nm, 'xl') + '</div>' +
            '</div>' +
            '<div class="c-rmo-sigrow">' + (sig ? '<div class="c-rmo-sig">' + esc(sig) + '</div>' : '') + '</div>';
        if (list.length) html += '<div class="c-rmo-list">' + list.map(cRoleMomentRow).join('') + '</div>';
        else html += '<div class="c-rmo-empty">还没有发过朋友圈</div>';
        return html;
    }

    function openCRoleMoments() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { closeCPage(); return; }
        openCPage({
            title: '', back: true, roleMom: true,
            html: roleMomentsHtml(chat),
            onBack: () => openCChatProfile()
        });
    }

    function pickCMomentCover(cb) {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.addEventListener('change', async () => {
            const f = inp.files && inp.files[0];
            try { inp.remove(); } catch (e) { /* ignore */ }
            if (!f) return;
            try {
                const url = (typeof compressImage === 'function')
                    ? await compressImage(f, { quality: 0.82, maxWidth: 1280, maxHeight: 1280 })
                    : await new Promise((res, rej) => {
                        const fr = new FileReader();
                        fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(f);
                    });
                if (url) cb(url);
            } catch (e) {
                console.error('[CMode] moment cover read failed:', e);
                cToast('背景图读取失败');
            }
        });
        inp.click();
    }

    // 资料卡「朋友资料」→ 朋友圈设置（展开修改个性签名 / 朋友圈背景）
    function openCFriendInfoPage() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { closeCPage(); return; }
        let sig = cMomentSignature(chat);
        let pendingCover = typeof chat.cMomentCover === 'string' ? chat.cMomentCover : '';
        let coverTouched = false;
        openCPage({
            title: '朋友资料', back: true, friendInfo: true, okText: '保存',
            onBack: () => openCChatProfile(),
            html: '<div class="c-frinfo"><div class="c-frinfo-grp">' +
                '<button type="button" class="c-frinfo-fold" id="c-fi-fold" aria-expanded="false">' +
                '<span class="c-cdp-lb">朋友圈</span>' +
                '<span class="c-frinfo-chev">' + IC.chev + '</span></button>' +
                '<div class="c-frinfo-body" id="c-fi-body">' +
                '<div class="c-fi-field"><span class="c-fi-lb">个性签名</span>' +
                '<textarea class="c-fi-ta" id="c-fi-sig" maxlength="80" placeholder="未设置个性签名">' + esc(sig) + '</textarea>' +
                '<div class="c-fi-count" id="c-fi-sigcnt">' + sig.length + '/80</div></div>' +
                '<div class="c-fi-field"><span class="c-fi-lb">朋友圈背景</span>' +
                '<div class="c-fi-cover" id="c-fi-cover"></div>' +
                '<div class="c-fi-btns"><button type="button" class="c-fi-btn primary" id="c-fi-cover-pick">更换背景</button>' +
                '<button type="button" class="c-fi-btn" id="c-fi-cover-clear">恢复默认</button></div></div>' +
                '</div></div></div>',
            onOpen: (body) => {
                const grp = body.querySelector('.c-frinfo-grp');
                const fold = body.querySelector('#c-fi-fold');
                const ta = body.querySelector('#c-fi-sig');
                const cnt = body.querySelector('#c-fi-sigcnt');
                const cov = body.querySelector('#c-fi-cover');
                const clr = body.querySelector('#c-fi-cover-clear');
                const paintCover = () => {
                    if (!cov) return;
                    cov.classList.toggle('has', !!pendingCover);
                    cov.style.backgroundImage = pendingCover ? 'url("' + pendingCover + '")' : '';
                    cov.textContent = pendingCover ? '' : '默认背景';
                    if (clr) clr.disabled = !pendingCover;
                };
                fold.addEventListener('click', () => {
                    const open = grp.classList.toggle('open');
                    fold.setAttribute('aria-expanded', open ? 'true' : 'false');
                });
                if (ta) {
                    const syncCnt = () => { if (cnt) cnt.textContent = String(ta.value.length) + '/80'; };
                    ta.addEventListener('input', syncCnt);
                    syncCnt();
                }
                paintCover();
                body.querySelector('#c-fi-cover-pick').addEventListener('click', () => {
                    pickCMomentCover((url) => { pendingCover = url; coverTouched = true; paintCover(); });
                });
                if (clr) clr.addEventListener('click', () => { pendingCover = ''; coverTouched = true; paintCover(); });
            },
            onOk: (body) => {
                const ta = body.querySelector('#c-fi-sig');
                if (!ta) return;
                let v = String(ta.value || '').replace(/\r\n/g, '\n').trim();
                if (v.length > 80) v = v.slice(0, 80);
                chat.momentsSignature = v;
                chat.cMomentSignature = v;
                if (coverTouched) chat.cMomentCover = pendingCover || '';
                openCChatProfile();
                cToast('已保存');
                try { saveData().catch((e) => console.error('[CMode] friend info save failed:', e)); } catch (e) { console.error('[CMode] friend info save failed:', e); }
            }
        });
    }

    function openCChatProfile(fromChat) {
        if (typeof fromChat === 'boolean') cProfileOrigin = fromChat ? 'chat' : 'detail';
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
            '<div class="c-cdp-row c-cdp-friend" role="button" tabindex="0" data-act="cdp-friend"><span class="c-cdp-lb">朋友资料</span><span class="c-cdp-chev">' + IC.chev + '</span></div>' +
            '<div class="c-cdp-row c-cdp-tagrow"><span class="c-cdp-taglb">标签</span><span class="c-cdp-tagv">' + esc(tagText) + '</span></div>' +
            '</div>' +
            '<div class="c-cdp-sec">' +
            '<div class="c-cdp-row c-cdp-mom" role="button" tabindex="0" data-act="cdp-mom"><span class="c-cdp-lb">朋友圈</span><span class="c-cdp-momlist">' + cdpMomPreviewHtml(chat) + '</span><span class="c-cdp-chev">' + IC.chev + '</span></div>' +
            '</div>' +
            '<div class="c-cdp-actions">' +
            '<button type="button" class="c-cdp-act" data-act="cdp-msg"><span class="c-cdp-actic">' + chatIco + '</span>发消息</button>' +
            '<button type="button" class="c-cdp-act" data-act="cdp-call"><span class="c-cdp-actic">' + callIco + '</span>音视频通话</button>' +
            '</div>' +
            '</div>';
        openCPage({
            title: '', back: true, profile: true, okIcon: dots, okDark: true, html: html,
            onBack: () => { if (cProfileOrigin === 'chat') cdpBackToChat(); else openCChatDetail(); },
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
        return '<div class="c-rs">' +
            '<div class="c-rs-grp">' + nav('编辑备注', 'rs-remark') + '</div>' +
            '<div class="c-rs-grp">' + nav('把他推荐给朋友', 'rs-recommend') + '</div>' +
            '<div class="c-rs-grp">' + sw('加入黑名单', 'blockedByMe') + '</div>' +
            '<div class="c-rs-grp">' + nav('角色资料', 'rs-profile') + '</div>' +
            '<div class="c-rs-grp">' + nav('聊天设置', 'rs-chat') + '</div>' +
            '<div class="c-rs-grp"><button type="button" class="c-rs-row" data-act="rs-imessage"><span class="c-rs-lb">iMessage 号码</span><span id="c-rs-imessage-val" style="flex:none;color:#8c8c8c;font-size:calc(14px * var(--app-font-scale, 1));max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span><span class="c-rs-chev">' + IC.chev + '</span></button></div>' +
            '<div class="c-rs-grp">' + nav('显示与美化', 'rs-display') + '</div>' +
            '<div class="c-rs-grp"><button type="button" class="c-rs-row c-rs-danger" data-act="rs-delete">删除联系人</button></div>' +
            '</div>';
    }

    const CRS_TEMP_LEVELS = [
        { id: 'low', label: '低', temp: 0.2 },
        { id: 'medium', label: '中', temp: 0.6 },
        { id: 'high', label: '高', temp: 1.0 },
        { id: 'xhigh', label: '较高', temp: 1.5 },
        { id: 'max', label: '最高', temp: 2.0 }
    ];
    const CRS_DEFAULT_TRUE = ['momentsEnabled', 'shopInteractionEnabled', 'allowBlockMe', 'snapEnabled', 'stickerReactionEnabled', 'bubbleDayNightAuto'];

    function crsSec(title) {
        return '<div class="c-set-sec">' + esc(title) + '</div>';
    }
    function crsSwitchRow(label, key, on, page) {
        return '<button type="button" class="c-gs-row c-gs-swrow" data-act="rset-toggle" data-k="' + esc(key) + '" data-page="' + esc(page || 'chat') + '">' +
            '<span class="c-gs-lb">' + esc(label) + '</span><span class="c-cd-sw' + (on ? ' on' : '') + '"></span></button>';
    }
    function crsSelectRow(label, key, cur, opts) {
        const options = opts.map(o => '<option value="' + esc(o[0]) + '"' + (String(cur) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
        return '<div class="c-gs-row"><span class="c-gs-lb">' + esc(label) + '</span>' +
            '<select class="c-gs-sel" data-rset-select="' + esc(key) + '">' + options + '</select>' +
            '<span class="c-gs-chev">' + IC.chev + '</span></div>';
    }
    function crsNumRow(label, key, val, min, max) {
        return '<div class="c-gs-row"><span class="c-gs-lb">' + esc(label) + '</span>' +
            '<input class="c-gs-num" type="number" inputmode="numeric" min="' + esc(String(min)) + '" max="' + esc(String(max)) + '" data-rset-num="' + esc(key) + '" value="' + esc(String(val)) + '"></div>';
    }
    function crsLinkRow(label, value, act) {
        return '<button type="button" class="c-gs-row" data-act="' + esc(act) + '">' +
            '<span class="c-gs-lb">' + esc(label) + '</span>' +
            '<span class="c-gs-val">' + (value == null ? '' : value) + '</span>' +
            '<span class="c-gs-chev">' + IC.chev + '</span></button>';
    }
    function crsGet(chat, key) {
        if (!chat || !key) return undefined;
        if (key.indexOf('.') < 0) return chat[key];
        return key.split('.').reduce((o, k) => (o && typeof o === 'object') ? o[k] : undefined, chat);
    }
    function crsSet(chat, key, val) {
        if (!chat || !key) return;
        if (key.indexOf('.') < 0) { chat[key] = val; return; }
        const parts = key.split('.');
        let o = chat;
        for (let i = 0; i < parts.length - 1; i++) {
            if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
            o = o[parts[i]];
        }
        o[parts[parts.length - 1]] = val;
    }
    function crsDefaultCotPresetId(chat) {
        const list = (db.cotPresets || []).filter(p => p && p.id);
        if (chat && chat.exclusiveCotPreset && list.some(p => p.id === chat.exclusiveCotPreset)) return chat.exclusiveCotPreset;
        const tpl = (typeof getActiveBasePromptVersion === 'function') ? getActiveBasePromptVersion() : 'uwu';
        const prefer = tpl === 'tt' ? 'default_tt' : 'default_uwu';
        if (list.some(p => p.id === prefer)) return prefer;
        const alt = tpl === 'tt' ? 'default_uwu' : 'default_tt';
        if (list.some(p => p.id === alt)) return alt;
        const firstChat = list.find(p => String(p.id).indexOf('default_call') !== 0);
        return firstChat ? firstChat.id : (list[0] ? list[0].id : '');
    }

    function cRoleDataHtml(chat) {
        const stkCount = String(chat.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean).length;
        const kaoCount = String(chat.kaomojiGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean).length;
        const wbBound = (chat.worldBookIds || []).filter(id => {
            const b = (db.worldBooks || []).find(x => x && x.type === 'entry' && x.id === id);
            return !!b;
        }).length;
        const personaCount = Array.isArray(db.myPersonaPresets) ? db.myPersonaPresets.length : 0;
        const avRow = (label, key, src, name) =>
            '<button type="button" class="c-gs-row" data-act="rsd-av" data-k="' + key + '">' +
            '<span class="c-gs-lb">' + esc(label) + '</span>' +
            '<span class="c-gs-miniav c-gs-av-thumb">' + av2(src, name) + '</span>' +
            '<span class="c-gs-chev">' + IC.chev + '</span></button>';
        const field = (label, key, val, ph, maxLen) =>
            '<div class="c-rd-sec"><div class="c-rd-lb">' + esc(label) + '</div>' +
            '<div class="c-rd-box"><input class="c-rd-inp" data-rsd-input="' + esc(key) + '"' +
            (maxLen ? ' maxlength="' + maxLen + '"' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') +
            ' value="' + esc(val || '') + '" autocomplete="off"></div></div>';
        const area = (label, key, val, ph) =>
            '<div class="c-rd-sec"><div class="c-rd-lb">' + esc(label) + '</div>' +
            '<div class="c-rd-box c-rd-box-ta"><textarea class="c-rd-ta" data-rsd-input="' + esc(key) + '" rows="5" placeholder="' + esc(ph || '') + '">' + esc(val || '') + '</textarea></div></div>';
        return '<div class="c-gs">' +
            '<div class="c-gs-grp">' +
                avRow('角色头像', 'avatar', chat.avatar, chat.realName || displayName(chat) || '角色') +
                avRow('我的头像', 'myAvatar', chat.myAvatar, chat.myName || chat.myRemarkName || '我') +
            '</div>' +
            '<div class="c-rd c-rd-ingrp">' +
                field('角色真名', 'realName', chat.realName, '角色真名') +
                field('备注名', 'remarkName', chat.remarkName, '备注名', 40) +
                field('角色微信号', 'cWxid', chat.cWxid, '微信号', 40) +
                field('角色地区', 'cRegion', chat.cRegion, '地区', 30) +
                area('角色人设', 'persona', chat.persona, '角色人设') +
                field('我的名字', 'myName', chat.myName, '我的名字') +
                field('我的昵称', 'myRemarkName', chat.myRemarkName, '我的昵称', 40) +
                area('我的人设', 'myPersona', chat.myPersona, '我的人设') +
            '</div>' +
            '<div class="c-gs-grp">' +
                crsLinkRow('表情包', stkCount ? ('已选 ' + stkCount + ' 组') : '未选择', 'rsd-stickers') +
                crsLinkRow('颜文字', kaoCount ? ('已选 ' + kaoCount + ' 个分类') : '未选择', 'rsd-kaomoji') +
                crsLinkRow('关联世界书', wbBound ? ('已关联 ' + wbBound + ' 条') : '未关联', 'rsd-wb') +
                crsLinkRow('人设预设', personaCount ? (personaCount + ' 个') : '暂无', 'rsd-persona') +
            '</div>' +
            '</div>';
    }

    function cRoleDataCommit(body) {
        const c = chatOf(currentChatId, currentChatType);
        if (!c || !body) return;
        body.querySelectorAll('[data-rsd-input]').forEach(inp => {
            const key = inp.dataset.rsdInput;
            if (key === 'persona') { c.persona = inp.value; return; }
            if (key === 'myPersona') { c.myPersona = inp.value; return; }
            if (key === 'cWxid') { c.cWxid = String(inp.value || '').replace(/\s+/g, '').slice(0, 40); return; }
            if (key === 'cRegion') { c.cRegion = String(inp.value || '').trim().slice(0, 30); return; }
            if (key === 'remarkName' || key === 'myRemarkName' || key === 'realName' || key === 'myName') {
                c[key] = String(inp.value || '').trim();
            }
        });
        saveData().catch(() => { });
        renderCHome(true); updateCHeader();
    }

    function openCRoleDataPage() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先回到一个聊天里'); return; }
        cdpEnsureInfo(chat);
        openCPage({
            title: '角色资料', back: true, chatDetail: true, roleData: true, okText: '完成',
            html: cRoleDataHtml(chat),
            onBack: () => {
                cRoleDataCommit(document.getElementById('c-page-body'));
                openCRoleSettings();
            },
            onOpen: body => {
                body.querySelectorAll('[data-rsd-input]').forEach(inp => {
                    inp.addEventListener('input', () => cRoleDataCommit(body));
                    inp.addEventListener('change', () => cRoleDataCommit(body));
                });
            },
            onOk: body => {
                cRoleDataCommit(body);
                openCRoleSettings();
            }
        });
    }

    function pickCRoleAvatar(kind) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.addEventListener('change', async () => {
            const f = inp.files && inp.files[0];
            if (!f) { try { inp.remove(); } catch (e) { /* ignore */ } return; }
            try {
                const url = await cgsReadImage(f, 600);
                const cc = chatOf(currentChatId, currentChatType);
                if (!cc) { try { inp.remove(); } catch (e) { /* ignore */ } return; }
                if (kind === 'myAvatar') cc.myAvatar = url; else cc.avatar = url;
                try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                try { renderCHome(true); updateCHeader(); } catch (e) { /* ignore */ }
                openCRoleDataPage();
                cToast(kind === 'myAvatar' ? '我的头像已更新' : '角色头像已更新');
            } catch (e) {
                console.error('[CMode] role avatar failed:', e);
                cToast('头像没设置成功');
            }
            try { inp.remove(); } catch (e) { /* ignore */ }
        });
        inp.click();
    }

    function openCRoleStickerPicker() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        let all = [];
        try {
            if (typeof getAllStickerGroups === 'function') all = getAllStickerGroups();
            else all = [...new Set((db.myStickers || []).reduce((arr, s) => arr.concat(stickerGroupsOf(s)), []))];
        } catch (e) { all = []; }
        const picked = new Set(String(chat.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean));
        const html = '<div class="c-gs-editwrap">' + (all.length
            ? '<div class="c-gs-wbwrap">' + all.map(g =>
                '<button type="button" class="c-gs-wbrow' + (picked.has(g) ? ' on' : '') + '" data-group="' + esc(g) + '">' +
                '<span class="c-gs-wbnm">' + esc(g) + '</span><span class="c-gs-check"></span></button>').join('') + '</div>'
            : '<div class="c-none">暂无表情包分组</div>') + '</div>';
        openCPage({
            title: '表情包', back: true, chatDetail: true, roleData: true, okText: '完成',
            html,
            onBack: () => openCRoleDataPage(),
            onOpen: body => {
                body.querySelectorAll('.c-gs-wbrow').forEach(row => row.addEventListener('click', () => row.classList.toggle('on')));
            },
            onOk: body => {
                const ids = [...body.querySelectorAll('.c-gs-wbrow.on')].map(r => r.dataset.group);
                const cc = chatOf(currentChatId, currentChatType);
                if (cc) {
                    cc.stickerGroups = ids.join(',');
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                }
                openCRoleDataPage();
                cToast('表情包分组已更新');
            }
        });
    }

    function openCRoleKaomojiPicker() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        let all = [];
        try {
            if (window.ChatKaomoji && typeof window.ChatKaomoji.getAllCategories === 'function') all = window.ChatKaomoji.getAllCategories();
            else all = [...new Set((db.kaomojiData || []).filter(c => c && !c.hidden).map(c => c.name).filter(Boolean))];
        } catch (e) { all = []; }
        const picked = new Set(String(chat.kaomojiGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean));
        const previewOf = (name) => {
            try {
                if (window.ChatKaomoji && typeof window.ChatKaomoji.getCategoryPreview === 'function') {
                    return window.ChatKaomoji.getCategoryPreview(name, 3).join('  ');
                }
            } catch (e) { /* ignore */ }
            return '';
        };
        const html = '<div class="c-gs-editwrap">' + (all.length
            ? '<div class="c-gs-wbwrap">' + all.map(g =>
                '<button type="button" class="c-gs-wbrow kao' + (picked.has(g) ? ' on' : '') + '" data-group="' + esc(g) + '">' +
                '<span class="c-gs-wbnm">' + esc(g) + '</span><span class="c-gs-wbprev">' + esc(previewOf(g)) + '</span><span class="c-gs-check"></span></button>').join('') + '</div>'
            : '<div class="c-none">暂无颜文字分类</div>') + '</div>';
        openCPage({
            title: '颜文字', back: true, chatDetail: true, roleData: true, okText: '完成',
            html,
            onBack: () => openCRoleDataPage(),
            onOpen: body => {
                body.querySelectorAll('.c-gs-wbrow').forEach(row => row.addEventListener('click', () => row.classList.toggle('on')));
            },
            onOk: body => {
                const ids = [...body.querySelectorAll('.c-gs-wbrow.on')].map(r => r.dataset.group);
                const cc = chatOf(currentChatId, currentChatType);
                if (cc) {
                    cc.kaomojiGroups = ids.join(',');
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                }
                openCRoleDataPage();
                cToast('颜文字分类已更新');
            }
        });
    }

    function openCRoleWorldBooks() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const entries = (db.worldBooks || []).filter(b => b && b.type === 'entry');
        const globalIds = new Set();
        try {
            (db.worldBooks || []).forEach(wb => {
                if (wb && wb.type === 'folder' && wb.global && typeof getFolderEntryIds === 'function') {
                    getFolderEntryIds(wb.id).forEach(id => globalIds.add(id));
                }
            });
        } catch (e) { /* ignore */ }
        const sel = new Set((chat.worldBookIds || []).filter(id => !globalIds.has(id)));
        const html = '<div class="c-gs-editwrap">' + (entries.length
            ? '<div class="c-gs-wbwrap">' + entries.map(b => {
                const isGlob = globalIds.has(b.id);
                const isSel = isGlob || sel.has(b.id);
                return '<button type="button" class="c-gs-wbrow' + (isSel ? ' on' : '') + (isGlob ? ' global' : '') + '" data-wb-id="' + esc(b.id) + '"' + (isGlob ? ' disabled' : '') + '>' +
                    '<span class="c-gs-wbnm">' + esc(b.name || '未命名条目') + '<small>' + esc(b.category || '未分类') + (isGlob ? ' · 全局自动绑定' : '') + '</small></span>' +
                    '<span class="c-gs-check"></span></button>';
            }).join('') + '</div>'
            : '<div class="c-none">还没有世界书条目</div>') + '</div>';
        openCPage({
            title: '关联世界书', back: true, chatDetail: true, roleData: true, okText: '完成',
            html,
            onBack: () => openCRoleDataPage(),
            onOpen: body => { body.querySelectorAll('.c-gs-wbrow').forEach(row => { if (row.disabled) return; row.addEventListener('click', () => row.classList.toggle('on')); }); },
            onOk: body => {
                const ids = [...body.querySelectorAll('.c-gs-wbrow.on')].map(r => r.dataset.wbId);
                let merged = ids;
                try { if (typeof mergeGlobalWbEntryIds === 'function') merged = mergeGlobalWbEntryIds(ids); } catch (e) { /* ignore */ }
                const cc = chatOf(currentChatId, currentChatType);
                if (cc) {
                    cc.worldBookIds = Array.isArray(merged) ? merged : Array.from(merged || []);
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                }
                openCRoleDataPage();
                cToast('关联世界书已保存');
            }
        });
    }

    function openCRolePersonaPresets() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const list = Array.isArray(db.myPersonaPresets) ? db.myPersonaPresets : [];
        const rows = list.map((p, i) =>
            '<div class="c-gs-row c-set-prow">' +
            '<button type="button" class="c-set-papply" data-apply-i="' + i + '">' +
            '<span class="c-gs-lb">' + esc(p.name || '未命名') + '</span><span class="c-gs-val">应用</span></button>' +
            '<button type="button" class="c-gs-minibtn" data-del-i="' + i + '">删除</button></div>').join('');
        const html = '<div class="c-gs-editwrap"><div class="c-gs-grp">' +
            '<button type="button" class="c-gs-row" data-persona-save="1"><span class="c-gs-lb">保存当前我的人设</span><span class="c-gs-chev">' + IC.chev + '</span></button>' +
            rows +
            '</div></div>';
        openCPage({
            title: '人设预设', back: true, chatDetail: true, roleData: true,
            html,
            onBack: () => openCRoleDataPage(),
            onOpen: body => {
                body.querySelectorAll('[data-persona-save]').forEach(btn => btn.addEventListener('click', async () => {
                    const cc = chatOf(currentChatId, currentChatType);
                    if (!cc) return;
                    const persona = String(cc.myPersona || '').trim();
                    const avatar = cc.myAvatar || '';
                    if (!persona && !avatar) { cToast('人设和头像都为空，无法保存'); return; }
                    const name = prompt('请输入预设名称（将覆盖同名预设）：');
                    if (!name) return;
                    const arr = Array.isArray(db.myPersonaPresets) ? db.myPersonaPresets : (db.myPersonaPresets = []);
                    const idx = arr.findIndex(p => p && p.name === name);
                    const preset = { name, persona, avatar };
                    if (idx >= 0) arr[idx] = preset; else arr.push(preset);
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                    cToast('我的人设预设已保存');
                    openCRolePersonaPresets();
                }));
                body.querySelectorAll('.c-set-papply').forEach(btn => btn.addEventListener('click', () => {
                    const cc = chatOf(currentChatId, currentChatType);
                    const idx = parseInt(btn.dataset.applyI, 10);
                    const p = (db.myPersonaPresets || [])[idx];
                    if (!cc || !p) return;
                    const newPersona = String(p.persona || '').trim();
                    const newAvatar = p.avatar || '';
                    if (!newPersona && !newAvatar) { cToast('该预设没有内容，未做任何修改'); return; }
                    if (newPersona) cc.myPersona = newPersona;
                    if (newAvatar) cc.myAvatar = newAvatar;
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                    cToast('预设已应用');
                    openCRoleDataPage();
                }));
                body.querySelectorAll('[data-del-i]').forEach(btn => btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.delI, 10);
                    const arr = Array.isArray(db.myPersonaPresets) ? db.myPersonaPresets : [];
                    if (!arr[idx]) return;
                    if (!confirm('确认删除该预设？')) return;
                    arr.splice(idx, 1);
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                    openCRolePersonaPresets();
                }));
            }
        });
    }

    function openCRoleSettings() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先回到一个聊天里'); return; }
        openCPage({
            title: '设置', back: true, chatDetail: true, roleSettings: true, onBack: openCChatProfile,
            html: cRoleSettingsHtml(chat)
        });
    }

    function cRoleChatSettingsHtml(chat) {
        const replyOn = !!chat.replyCountEnabled;
        const bilingualOn = !!chat.bilingualModeEnabled;
        const modelOn = !!chat.exclusiveApiEnabled;
        const tempOn = !!(chat.charTempEnabled && Number.isFinite(Number(chat.charTemperature)));
        const cotOn = chat.thinkingPanelMode === 'on';
        const statusOn = !!(chat.statusPanel && chat.statusPanel.enabled);
        const autoReplyOn = !!(chat.autoReply && chat.autoReply.enabled);
        const soundOn = !!chat.charSoundEnabled;
        const canPostMoment = ((chat.communitySettings || {}).enabled !== false);
        const temp = tempOn ? Number(chat.charTemperature) : 1.0;
        let tIdx = 2, best = Infinity;
        CRS_TEMP_LEVELS.forEach((l, i) => { const d = Math.abs(l.temp - temp); if (d < best) { best = d; tIdx = i; } });
        const tempLv = CRS_TEMP_LEVELS[tIdx];

        let h = '';
        h += crsSec('聊天');
        h += '<div class="c-gs-grp">' +
            crsSwitchRow('消息免打扰', 'muted', !!chat.muted, 'chat') +
            crsSwitchRow('置顶聊天', 'isPinned', !!chat.isPinned, 'chat') +
            crsSwitchRow('提醒', 'cRemind', !!chat.cRemind, 'chat') +
            '</div>';
        h += '<div class="c-gs-grp"><div class="c-rs-frow"><span class="c-rs-flb">拍一拍后缀</span>' +
            '<input class="c-rs-finp" data-rset-input="myPatSuffix" maxlength="40" value="' + esc(chat.myPatSuffix || '') + '">' +
            '<button type="button" class="c-pat-em-btn" data-act="pat-em" title="表情">' + IC.smile + '</button></div>' +
            '<div class="c-pat-pv" id="c-pat-pv"></div><div class="c-pat-em-panel" id="c-pat-em-panel"></div></div>';

        h += crsSec('AI 与回复');
        let ai = '';
        ai += crsNumRow('最大记忆轮数', 'maxMemory', chat.maxMemory || 100, 1, 9999);
        ai += crsSwitchRow('自定义回复条数', 'replyCountEnabled', replyOn, 'chat');
        if (replyOn) {
            ai += '<div class="c-gs-block c-set-pairblock"><div class="c-gs-blockhd"><span class="c-gs-lb">回复条数范围</span></div>' +
                '<div class="c-set-pair"><input type="number" inputmode="numeric" min="1" max="50" data-rset-num="replyCountMin" value="' + esc(String(chat.replyCountMin || 3)) + '">' +
                '<span>至</span><input type="number" inputmode="numeric" min="1" max="50" data-rset-num="replyCountMax" value="' + esc(String(chat.replyCountMax || 8)) + '"><span>条</span></div></div>';
        }
        ai += crsSwitchRow('双语聊天模式', 'bilingualModeEnabled', bilingualOn, 'chat');
        ai += crsSelectRow('翻译显示样式', 'bilingualBubbleStyle', chat.bilingualBubbleStyle || 'under', [
            ['under', '气泡外 (默认)'], ['inner', '气泡内'], ['inner-no-line', '气泡内 (无分割线)']
        ]);
        ai += crsSwitchRow('专属模型', 'exclusiveApiEnabled', modelOn, 'chat');
        if (modelOn) {
            const presets = db.apiPresets || [];
            const presetOpts = [['', '请选择预设']].concat(presets.map(p => [p.name, p.name]));
            ai += crsSelectRow('API 预设', 'exclusiveApiPreset', chat.exclusiveApiPreset || '', presetOpts);
            const preset = presets.find(p => p.name === chat.exclusiveApiPreset);
            const pm = (preset && preset.data && preset.data.model) ? preset.data.model : '';
            const model = chat.exclusiveModel || '';
            let modelOpts = '<option value="">请先拉取模型</option>';
            if (model) modelOpts += '<option value="' + esc(model) + '" selected>' + esc(model) + '</option>';
            if (pm && pm !== model) modelOpts += '<option value="' + esc(pm) + '">' + esc(pm) + '</option>';
            ai += '<div class="c-gs-row c-gs-modelrow"><span class="c-gs-lb">专属模型</span>' +
                '<select class="c-gs-sel" id="c-rset-model-sel" data-rset-select="exclusiveModel">' + modelOpts + '</select>' +
                '<button type="button" class="c-gs-minibtn" data-act="rset-model-fetch">拉取</button></div>';
        }
        const chatPresets = (db.chatPresets || []).filter(p => p && (p.scope || 'online_solo') === 'online_solo' && !p.basePromptVersion);
        const curPreset = (chat.exclusiveChatPresetByScope && chat.exclusiveChatPresetByScope.online_solo) || chat.exclusiveChatPreset || '';
        ai += crsSelectRow('聊天预设', 'exclusiveChatPreset', curPreset, [['', '跟随全局']].concat(chatPresets.map(p => [p.id, p.name || p.id])));
        ai += crsSwitchRow('温度', 'charTempEnabled', tempOn, 'chat');
        if (tempOn) {
            ai += '<div class="c-gs-block"><div class="c-gs-blockhd"><span class="c-gs-lb">温度档位</span>' +
                '<span class="c-gs-rv" id="c-rset-temp-v">' + tempLv.label + ' · ' + Number(chat.charTemperature).toFixed(1) + '</span></div>' +
                '<input type="range" class="c-gs-range af-range" data-rset-temp min="0" max="4" step="1" value="' + tIdx + '"></div>';
        }
        ai += crsSwitchRow('思维链', 'thinkingPanelMode', cotOn, 'chat');
        if (cotOn) {
            const cotOpts = (db.cotPresets || []).filter(p => p && p.id).map(p => [p.id, p.name || p.id]);
            if (!cotOpts.length) cotOpts.push(['', '默认']);
            ai += crsSelectRow('思维链预设', 'exclusiveCotPreset', crsDefaultCotPresetId(chat), cotOpts);
            ai += crsSelectRow('思维链样式', 'cotStyle', chat.cotStyle || 'classic', [
                ['classic', '原版'], ['thoughtline', '思考轨迹']
            ]);
        }
        ai += crsSwitchRow('镜像输入框', 'mirrorTypingEnabled', !!chat.mirrorTypingEnabled, 'chat');
        h += '<div class="c-gs-grp">' + ai + '</div>';

        h += crsSec('角色状态');
        let st = crsSwitchRow('角色状态栏', 'statusPanel.enabled', statusOn, 'chat');
        if (statusOn) st += crsLinkRow('状态栏详细设置', '格式 / 预设', 'rset-status');
        h += '<div class="c-gs-grp">' + st + '</div>';

        h += crsSec('互动功能');
        let inter = '';
        inter += crsSwitchRow('朋友圈互动', 'momentsEnabled', chat.momentsEnabled !== false, 'chat');
        inter += crsSwitchRow('可发动态', 'communitySettings.enabled', canPostMoment, 'chat');
        inter += crsSwitchRow('商城互动', 'shopInteractionEnabled', chat.shopInteractionEnabled !== false, 'chat');
        inter += crsSwitchRow('允许 TA 拉黑我', 'allowBlockMe', chat.allowBlockMe !== false, 'chat');
        inter += crsSwitchRow('主动发消息', 'autoReply.enabled', autoReplyOn, 'chat');
        if (autoReplyOn) {
            const interval = (chat.autoReply && chat.autoReply.interval) ? chat.autoReply.interval : 60;
            inter += '<div class="c-gs-row"><span class="c-gs-lb">主动发消息间隔</span>' +
                '<input class="c-gs-num" type="number" inputmode="numeric" min="1" max="1440" data-rset-num="autoReplyInterval" value="' + esc(String(interval)) + '">' +
                '<span class="c-gs-unit">分钟</span></div>';
        }
        inter += crsSwitchRow('主动通话', 'videoCallEnabled', !!chat.videoCallEnabled, 'chat');
        inter += crsSwitchRow('真实相册', 'useRealGallery', !!chat.useRealGallery, 'chat');
        inter += crsSwitchRow('自动生图', 'autoImageGen', !!chat.autoImageGen, 'chat');
        inter += crsSwitchRow('打印聊天记录', 'snapEnabled', chat.snapEnabled !== false, 'chat');
        inter += crsSwitchRow('贴表情', 'stickerReactionEnabled', chat.stickerReactionEnabled !== false, 'chat');
        if (chat.stickerReactionEnabled !== false) {
            inter += crsLinkRow('贴表情设置', '角色表情 / 用户表情', 'rset-stickers-edit');
        }
        h += '<div class="c-gs-grp">' + inter + '</div>';

        h += crsSec('通话与声音');
        let cs = '';
        const callChars = (window.LivlivCall && window.LivlivCall.CHARACTERS) || [];
        cs += crsSelectRow('通话形象', 'livlivCharacter', chat.livlivCharacter || '', [['', '默认 (Sena)']].concat(callChars.map(c => [c.id, c.name])));
        cs += crsSwitchRow('语音通话播放声音', 'charCallVoice', !!chat.charCallVoice, 'chat');
        cs += crsSwitchRow('通话环境音识别', 'charCallSoundWatch', !!chat.charCallSoundWatch, 'chat');
        cs += crsSwitchRow('专属提示音', 'charSoundEnabled', soundOn, 'chat');
        if (soundOn) {
            const sendOpts = (typeof charSoundOptionsHTML === 'function') ? charSoundOptionsHTML(chat.charSendSound || '') : '<option value="">跟随全局提示音</option>';
            const recvOpts = (typeof charSoundOptionsHTML === 'function') ? charSoundOptionsHTML(chat.charReceiveSound || '') : '<option value="">跟随全局提示音</option>';
            cs += '<div class="c-gs-row c-set-sndrow"><span class="c-gs-lb">发送提示音</span>' +
                '<select class="c-gs-sel c-set-sndsel" data-rset-select="charSendSound">' + sendOpts + '</select>' +
                '<button type="button" class="c-gs-minibtn" data-act="rset-sound-test" data-kind="send">试听</button></div>';
            cs += '<div class="c-gs-row c-set-sndrow"><span class="c-gs-lb">收到提示音</span>' +
                '<select class="c-gs-sel c-set-sndsel" data-rset-select="charReceiveSound">' + recvOpts + '</select>' +
                '<button type="button" class="c-gs-minibtn" data-act="rset-sound-test" data-kind="receive">试听</button></div>';
            cs += crsSwitchRow('多条消息连续提示音', 'charMultiMsgSound', !!chat.charMultiMsgSound, 'chat');
        }
        const hbOpts = [['classic', '吉伊卡哇'], ['hashbrown', '薯饼猫猫'], ['lantern', '灯笼高挂'], ['koi', '锦鲤送福'], ['poster', '海豹海报']];
        cs += crsSelectRow('好友红包样式', 'hbStyleFriend', chat.hbStyleFriend || 'classic', hbOpts);
        cs += crsSelectRow('用户红包样式', 'hbStyleUser', chat.hbStyleUser || 'classic', hbOpts);
        h += '<div class="c-gs-grp">' + cs + '</div>';

        return h;
    }

    function cRoleDisplayHtml(chat) {
        const dnAuto = chat.bubbleDayNightAuto !== false;
        const eff = (typeof getEffectiveBubbleTheme === 'function') ? getEffectiveBubbleTheme(chat) : null;
        const effName = (eff && eff.name) ? eff.name : '默认气泡';
        const fonts = Array.isArray(db.fontPresets) ? db.fontPresets : [];
        const fontCur = fonts.some(p => p && p.name === chat.bubbleFont) ? chat.bubbleFont : '';
        const fontOpts = [['', '默认字体']].concat(fonts.filter(p => p && p.name).map(p => [p.name, p.name]));
        const am = chat.avatarMode || 'full';
        const asz = (chat.avatarSize !== undefined && chat.avatarSize !== null && chat.avatarSize !== '') ? parseInt(chat.avatarSize, 10) || 36 : 36;

        let h = '';
        h += crsSec('气泡');
        let bub = '';
        bub += crsSwitchRow('自定义气泡样式', 'useCustomBubbleCss', !!chat.useCustomBubbleCss, 'display');
        bub += crsLinkRow('气泡样式编辑', chat.useCustomBubbleCss ? '已开启' : '未开启', 'rset-css');
        bub += crsSwitchRow('自动切换日夜主题', 'bubbleDayNightAuto', dnAuto, 'display');
        if (!dnAuto) {
            bub += crsSelectRow('固定主题', 'bubbleDayNightFixed', chat.bubbleDayNightFixed || 'day', [['day', '日间'], ['night', '夜间']]);
        }
        bub += crsLinkRow('气泡库', esc(effName), 'rset-bubble');
        bub += crsSelectRow('气泡字体', 'bubbleFont', fontCur, fontOpts);
        h += '<div class="c-gs-grp">' + bub + '</div>';

        h += crsSec('头像');
        let av = '';
        av += crsSelectRow('头像显示模式', 'avatarMode', am, [['full', '全部显示'], ['merge', '气泡合并'], ['kkt', 'KKT模式'], ['hidden', '隐藏头像']]);
        av += '<div class="c-gs-block"><div class="c-gs-blockhd"><span class="c-gs-lb">头像大小</span>' +
            '<span class="c-gs-rv" id="c-role-avsize-v">' + esc(String(asz)) + 'px</span></div>' +
            '<input type="range" class="c-gs-range af-range" data-rset-avsize min="24" max="60" step="1" value="' + esc(String(asz)) + '"></div>';
        h += '<div class="c-gs-grp">' + av + '</div>';

        h += crsSec('聊天背景');
        h += '<div class="c-gs-grp">' + crsLinkRow('聊天背景', chat.cChatBg ? '已设置' : '默认', 'rset-bg') + '</div>';

        h += crsSec('消息显示');
        h += '<div class="c-gs-grp">' +
            crsSwitchRow('聊天内显示状态更新消息', 'showStatusUpdateMsg', !!chat.showStatusUpdateMsg, 'display') +
            '</div>';
        return h;
    }

    function crsCollectChat(body, chat) {
        if (!body || !chat) return;
        const rmin = body.querySelector('[data-rset-num="replyCountMin"]');
        const rmax = body.querySelector('[data-rset-num="replyCountMax"]');
        if (rmin || rmax) {
            let mi = parseInt(rmin && rmin.value, 10) || 3;
            let ma = parseInt(rmax && rmax.value, 10) || 8;
            mi = Math.max(1, Math.min(50, mi));
            ma = Math.max(1, Math.min(50, ma));
            if (ma < mi) ma = mi;
            chat.replyCountMin = mi;
            chat.replyCountMax = ma;
            if (rmin) rmin.value = String(mi);
            if (rmax) rmax.value = String(ma);
        }
        body.querySelectorAll('[data-rset-num]').forEach(inp => {
            const k = inp.dataset.rsetNum;
            if (k === 'replyCountMin' || k === 'replyCountMax') return;
            let v = parseInt(inp.value, 10);
            if (!isFinite(v)) return;
            if (k === 'maxMemory') {
                v = Math.max(1, Math.min(9999, v));
                chat.maxMemory = v;
                inp.value = String(v);
            } else if (k === 'autoReplyInterval') {
                v = Math.max(1, Math.min(1440, v));
                if (!chat.autoReply) chat.autoReply = { enabled: false, interval: 60, lastTriggerTime: 0 };
                chat.autoReply.interval = v;
                inp.value = String(v);
            }
        });
        body.querySelectorAll('[data-rset-select]').forEach(sel => crsApplySelect(chat, sel));
        const pat = body.querySelector('[data-rset-input="myPatSuffix"]');
        if (pat) chat.myPatSuffix = String(pat.value == null ? '' : pat.value).replace(/[\r\n]/g, '').trim().slice(0, 40);
        const temp = body.querySelector('[data-rset-temp]');
        if (temp && chat.charTempEnabled) {
            const lv = CRS_TEMP_LEVELS[parseInt(temp.value, 10)];
            if (lv) chat.charTemperature = lv.temp;
        }
    }

    function crsApplySelect(chat, sel) {
        if (!chat || !sel) return;
        const k = sel.dataset.rsetSelect;
        if (!k) return;
        if (k === 'exclusiveChatPreset') {
            if (typeof setExclusiveChatPreset === 'function') {
                try { setExclusiveChatPreset(chat, 'online_solo', sel.value); return; } catch (e) { /* fallback */ }
            }
            chat.exclusiveChatPreset = sel.value || '';
            if (!chat.exclusiveChatPresetByScope || typeof chat.exclusiveChatPresetByScope !== 'object') chat.exclusiveChatPresetByScope = {};
            chat.exclusiveChatPresetByScope.online_solo = sel.value || '';
            return;
        }
        if (k === 'charSendSound' || k === 'charReceiveSound') {
            chat[k] = (typeof charSoundResolve === 'function') ? charSoundResolve(sel.value) : sel.value;
            return;
        }
        if (k === 'hbStyleFriend') {
            chat.hbStyleFriend = sel.value || 'classic';
            try { db.hbStyleFriendGlobal = chat.hbStyleFriend; } catch (e) { /* ignore */ }
            return;
        }
        if (k === 'hbStyleUser') {
            chat.hbStyleUser = sel.value || 'classic';
            try { db.hbStyleUserGlobal = chat.hbStyleUser; } catch (e) { /* ignore */ }
            return;
        }
        if (k === 'bubbleDayNightFixed') {
            chat.bubbleDayNightFixed = sel.value || 'day';
            try { if (typeof syncBubbleDnUI === 'function') syncBubbleDnUI('private', chat.bubbleDayNightAuto !== false, chat.bubbleDayNightFixed, true); } catch (e) { /* ignore */ }
            return;
        }
        if (k === 'bubbleFont') {
            chat.bubbleFont = sel.value || '';
            return;
        }
        chat[k] = sel.value;
    }

    function crsBindPat(body) {
        const patInp = body.querySelector('[data-rset-input="myPatSuffix"]');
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
        patInp.addEventListener('change', () => {
            const c = chatOf(currentChatId, currentChatType);
            if (!c) return;
            c.myPatSuffix = String(patInp.value == null ? '' : patInp.value).replace(/[\r\n]/g, '').trim().slice(0, 40);
            patInp.value = c.myPatSuffix;
            try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
            drawPv();
        });
        drawPv();
    }

    function crsBindChat(body) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!body || !chat) return;
        const save = () => {
            const cc = chatOf(currentChatId, currentChatType);
            if (!cc) return;
            crsCollectChat(body, cc);
            try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
        };
        body.querySelectorAll('[data-rset-select]').forEach(sel => {
            sel.addEventListener('click', e => e.stopPropagation());
            sel.addEventListener('change', () => { save(); });
        });
        body.querySelectorAll('[data-rset-num]').forEach(inp => {
            inp.addEventListener('change', () => { save(); });
        });
        const temp = body.querySelector('[data-rset-temp]');
        if (temp) {
            const paint = () => {
                const p = Math.max(0, Math.min(4, parseInt(temp.value, 10) || 0)) / 4 * 100;
                temp.style.setProperty('--c-gs-p', p + '%');
                const lv = CRS_TEMP_LEVELS[parseInt(temp.value, 10)] || CRS_TEMP_LEVELS[2];
                const lab = body.querySelector('#c-rset-temp-v');
                if (lab) lab.textContent = lv.label + ' · ' + lv.temp.toFixed(1);
                const cc = chatOf(currentChatId, currentChatType);
                if (cc && cc.charTempEnabled) cc.charTemperature = lv.temp;
            };
            paint();
            temp.addEventListener('input', paint);
            temp.addEventListener('change', () => { save(); });
        }
        crsBindPat(body);
    }

    function openCRoleChatSettings(opts) {
        opts = opts || {};
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先回到一个聊天里'); return; }
        const scroll = typeof opts.scroll === 'number' ? opts.scroll : 0;
        openCPage({
            title: '聊天设置', back: true, chatDetail: true, roleData: true, okText: '完成',
            html: '<div class="c-gs">' + cRoleChatSettingsHtml(chat) + '</div>',
            onBack: () => {
                const body = document.getElementById('c-page-body');
                const cc = chatOf(currentChatId, currentChatType);
                if (body && cc) { crsCollectChat(body, cc); try { saveData().catch(() => { }); } catch (e) { /* ignore */ } }
                openCRoleSettings();
            },
            onOpen: body => {
                crsBindChat(body);
                if (scroll) requestAnimationFrame(() => { try { body.scrollTop = scroll; } catch (e) { /* ignore */ } });
            },
            onOk: body => {
                const cc = chatOf(currentChatId, currentChatType);
                if (body && cc) { crsCollectChat(body, cc); try { saveData().catch(() => { }); } catch (e) { /* ignore */ } }
                const sc = body ? body.scrollTop : 0;
                const k = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.rsetSelect : '';
                void k;
                openCRoleSettings();
            }
        });
    }

    function openCRoleStatusPage(sc) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (!chat.statusPanel) chat.statusPanel = { enabled: false, promptSuffix: '', regexPattern: '', replacePattern: '', historyLimit: 3, randomEnabled: false };
        const sp = chat.statusPanel;
        const presets = db.statusBarPresets || [];
        const presetOpts = '<option value="">手动填写</option>' + presets.map(p =>
            '<option value="' + esc(p.id) + '"' + (p.id === (sp.presetId || '') ? ' selected' : '') + '>' + esc(p.name || '未命名') + '</option>').join('');
        const html = '<div class="c-gs-editwrap">' +
            '<div class="c-gs-grp"><div class="c-gs-row"><span class="c-gs-lb">状态栏预设</span>' +
            '<select class="c-gs-sel" id="c-rset-status-preset">' + presetOpts + '</select><span class="c-gs-chev">' + IC.chev + '</span></div></div>' +
            '<div class="c-gs-grp">' +
            '<div class="c-gs-block"><div class="c-gs-blockhd"><span class="c-gs-lb">状态栏格式要求</span></div>' +
            '<textarea class="c-set-ta" id="c-rset-status-prompt" placeholder="描述角色状态栏的输出格式">' + esc(sp.promptSuffix || '') + '</textarea></div>' +
            '<div class="c-gs-block"><div class="c-gs-blockhd"><span class="c-gs-lb">提取正则</span></div>' +
            '<textarea class="c-set-ta c-set-ta-sm" id="c-rset-status-regex" spellcheck="false" autocapitalize="off" placeholder="从回复里提取状态栏">' + esc(sp.regexPattern || '') + '</textarea></div>' +
            '<div class="c-gs-block"><div class="c-gs-blockhd"><span class="c-gs-lb">正则替换式</span></div>' +
            '<textarea class="c-set-ta c-set-ta-sm" id="c-rset-status-replace" spellcheck="false" autocapitalize="off" placeholder="把状态栏从正文里去掉">' + esc(sp.replacePattern || '') + '</textarea></div>' +
            '</div>' +
            '<div class="c-gs-grp">' +
            '<button type="button" class="c-gs-row c-gs-swrow" id="c-rset-status-random-row"><span class="c-gs-lb">随机生成预设</span><span class="c-cd-sw' + (sp.randomEnabled ? ' on' : '') + '"></span></button>' +
            '<div class="c-gs-row"><span class="c-gs-lb">每多少轮生成一次状态</span>' +
            '<input class="c-gs-num" type="number" inputmode="numeric" min="0" max="999" id="c-rset-status-limit" value="' + esc(String(sp.historyLimit === undefined ? 3 : sp.historyLimit)) + '"></div>' +
            '</div></div>';
        const collect = (body, cc) => {
            if (!body || !cc) return;
            if (!cc.statusPanel) cc.statusPanel = {};
            const sel = body.querySelector('#c-rset-status-preset');
            const promptEl = body.querySelector('#c-rset-status-prompt');
            const regexEl = body.querySelector('#c-rset-status-regex');
            const replaceEl = body.querySelector('#c-rset-status-replace');
            const limitEl = body.querySelector('#c-rset-status-limit');
            const randRow = body.querySelector('#c-rset-status-random-row');
            cc.statusPanel.presetId = sel ? (sel.value || '') : '';
            cc.statusPanel.promptSuffix = promptEl ? promptEl.value : '';
            cc.statusPanel.regexPattern = regexEl ? regexEl.value : '';
            cc.statusPanel.replacePattern = replaceEl ? replaceEl.value : '';
            let lim = parseInt(limitEl && limitEl.value, 10);
            if (!isFinite(lim) || lim < 0) lim = 3;
            cc.statusPanel.historyLimit = Math.min(999, lim);
            if (limitEl) limitEl.value = String(cc.statusPanel.historyLimit);
            cc.statusPanel.randomEnabled = !!(randRow && randRow.querySelector('.c-cd-sw.on'));
        };
        openCPage({
            title: '角色状态栏', back: true, chatDetail: true, roleData: true, okText: '完成',
            html,
            onBack: () => {
                const body = document.getElementById('c-page-body');
                const cc = chatOf(currentChatId, currentChatType);
                collect(body, cc);
                try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                openCRoleChatSettings({ scroll: sc });
            },
            onOpen: body => {
                const sel = body.querySelector('#c-rset-status-preset');
                if (sel) sel.addEventListener('change', () => {
                    const p = (db.statusBarPresets || []).find(x => x.id === sel.value);
                    if (p) {
                        const pe = body.querySelector('#c-rset-status-prompt');
                        const re = body.querySelector('#c-rset-status-regex');
                        const rp = body.querySelector('#c-rset-status-replace');
                        if (pe) pe.value = p.promptSuffix || '';
                        if (re) re.value = p.regexPattern || '';
                        if (rp) rp.value = p.replacePattern || '';
                    }
                    const cc = chatOf(currentChatId, currentChatType);
                    collect(body, cc);
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                });
                const randRow = body.querySelector('#c-rset-status-random-row');
                if (randRow) randRow.addEventListener('click', () => {
                    const sw = randRow.querySelector('.c-cd-sw');
                    if (sw) sw.classList.toggle('on');
                    const cc = chatOf(currentChatId, currentChatType);
                    collect(body, cc);
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                });
                body.querySelectorAll('.c-set-ta, #c-rset-status-limit').forEach(el => {
                    el.addEventListener('change', () => {
                        const cc = chatOf(currentChatId, currentChatType);
                        collect(body, cc);
                        try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                    });
                });
            },
            onOk: body => {
                const cc = chatOf(currentChatId, currentChatType);
                collect(body, cc);
                try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                openCRoleChatSettings({ scroll: sc });
            }
        });
    }

    function openCRoleReactionPage(sc) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const html = '<div class="c-set-see"><div id="c-rset-ai-emojis"></div><div id="c-rset-picker-emojis"></div></div>';
        openCPage({
            title: '贴表情', back: true, chatDetail: true, roleData: true, okText: '完成',
            html,
            onBack: () => openCRoleChatSettings({ scroll: sc }),
            onOpen: body => {
                if (typeof renderStickerEmojiEditor !== 'function') { cToast('贴表情设置暂时不可用'); return; }
                const hostAi = body.querySelector('#c-rset-ai-emojis');
                const hostPicker = body.querySelector('#c-rset-picker-emojis');
                const cc0 = chatOf(currentChatId, currentChatType);
                if (!cc0) return;
                renderStickerEmojiEditor(hostAi, Array.isArray(cc0.stickerEmojis) ? cc0.stickerEmojis : [], {
                    title: '角色表情', withMeaning: true, hideMeaning: true,
                    onChange: list => {
                        const cc = chatOf(currentChatId, currentChatType);
                        if (!cc) return;
                        cc.stickerEmojis = list;
                        try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                    }
                });
                const pickerDefaults = (cc0.reactionPickerSet) ? []
                    : ((typeof db !== 'undefined' && Array.isArray(db.reactionPickerEmojis) && db.reactionPickerEmojis.length)
                        ? db.reactionPickerEmojis
                        : (typeof CS_REACTION_EMOJIS !== 'undefined' ? CS_REACTION_EMOJIS.slice() : []));
                renderStickerEmojiEditor(hostPicker, Array.isArray(cc0.reactionPickerEmojis) ? cc0.reactionPickerEmojis : [], {
                    title: '用户的表情', withMeaning: true, hideMeaning: true, defaults: pickerDefaults,
                    onChange: list => {
                        const cc = chatOf(currentChatId, currentChatType);
                        if (!cc) return;
                        cc.reactionPickerEmojis = list;
                        cc.reactionPickerSet = true;
                        try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                    }
                });
            },
            onOk: () => openCRoleChatSettings({ scroll: sc })
        });
    }

    function applyCRoleBubbleFont(chat) {
        let st = document.getElementById('c-role-bubble-font');
        const fam = (chat && chat.bubbleFont && typeof getPresetFontFamily === 'function') ? getPresetFontFamily(chat.bubbleFont) : '';
        if (!fam) { if (st) st.remove(); return; }
        if (!st) { st = document.createElement('style'); st.id = 'c-role-bubble-font'; document.head.appendChild(st); }
        st.textContent = '#c-app .c-bub, #c-app .c-bub *:where(:not(svg):not(svg *):not(i):not([class*="icon"]):not(code):not(pre)){font-family:' + fam + ' !important;}';
    }

    function crsBindDisplay(body) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!body || !chat) return;
        const save = () => {
            const cc = chatOf(currentChatId, currentChatType);
            if (!cc) return;
            body.querySelectorAll('[data-rset-select]').forEach(sel => crsApplySelect(cc, sel));
            const rg = body.querySelector('[data-rset-avsize]');
            if (rg) {
                let v = parseInt(rg.value, 10);
                if (!isFinite(v)) v = 36;
                v = Math.max(24, Math.min(60, v));
                cc.avatarSize = v;
                const lab = body.querySelector('#c-role-avsize-v');
                if (lab) lab.textContent = v + 'px';
            }
            applyCRoleBubbleFont(cc);
            try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
        };
        body.querySelectorAll('[data-rset-select]').forEach(sel => {
            sel.addEventListener('click', e => e.stopPropagation());
            sel.addEventListener('change', () => { save(); });
        });
        const rg = body.querySelector('[data-rset-avsize]');
        if (rg) {
            const paint = () => {
                const v = Math.max(24, Math.min(60, parseInt(rg.value, 10) || 36));
                const p = (v - 24) / (60 - 24) * 100;
                rg.style.setProperty('--c-gs-p', p + '%');
                const lab = body.querySelector('#c-role-avsize-v');
                if (lab) lab.textContent = v + 'px';
                const cc = chatOf(currentChatId, currentChatType);
                if (cc) cc.avatarSize = v;
            };
            paint();
            rg.addEventListener('input', paint);
            rg.addEventListener('change', () => { save(); });
        }
    }

    function openCRoleDisplayPage(opts) {
        opts = opts || {};
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { cToast('先回到一个聊天里'); return; }
        const scroll = typeof opts.scroll === 'number' ? opts.scroll : 0;
        const collect = body => {
            const cc = chatOf(currentChatId, currentChatType);
            if (!body || !cc) return;
            body.querySelectorAll('[data-rset-select]').forEach(sel => crsApplySelect(cc, sel));
            const rg = body.querySelector('[data-rset-avsize]');
            if (rg) {
                const v = Math.max(24, Math.min(60, parseInt(rg.value, 10) || 36));
                cc.avatarSize = v;
            }
            applyCRoleBubbleFont(cc);
            try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
        };
        openCPage({
            title: '显示与美化', back: true, chatDetail: true, roleData: true, okText: '完成',
            html: '<div class="c-gs">' + cRoleDisplayHtml(chat) + '</div>',
            onBack: () => {
                collect(document.getElementById('c-page-body'));
                openCRoleSettings();
            },
            onOpen: body => {
                crsBindDisplay(body);
                if (scroll) requestAnimationFrame(() => { try { body.scrollTop = scroll; } catch (e) { /* ignore */ } });
            },
            onOk: body => {
                collect(body);
                openCRoleSettings();
            }
        });
    }

    function openCRoleCssPage(sc) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        openCPage({
            title: '自定义气泡样式', back: true, chatDetail: true, roleData: true, okText: '完成',
            html: '<div class="c-gs-csspage">' +
                '<div class="c-gs-csscard">' +
                '<div class="c-gs-cssprev" id="c-role-cssprev"></div>' +
                '<textarea id="c-role-css-ta" class="c-gs-cssta" placeholder="输入 CSS" autocapitalize="off" autocomplete="off" spellcheck="false">' + esc(chat.customBubbleCss || '') + '</textarea>' +
                '<div class="c-gs-cssfoot"><button type="button" class="c-gs-cssbtn" id="c-role-css-reset">重置为空</button></div>' +
                '</div></div>',
            onBack: () => openCRoleDisplayPage({ scroll: sc }),
            onOpen: body => {
                const ta = body.querySelector('#c-role-css-ta');
                const prev = body.querySelector('#c-role-cssprev');
                const draw = () => {
                    if (typeof updateBubbleCssPreview !== 'function') return;
                    const cc = chatOf(currentChatId, currentChatType);
                    const theme = ((typeof colorThemes !== 'undefined' && colorThemes) ? colorThemes[(cc && cc.theme) || 'white_pink'] : null) ||
                        { sent: { bg: '#95ec69', text: '#000' }, received: { bg: '#fff', text: '#000' } };
                    let dark = null;
                    try { if (typeof getBubbleDnPreviewDark === 'function') dark = getBubbleDnPreviewDark('private'); } catch (e) { dark = null; }
                    updateBubbleCssPreview(prev, ta.value, !(cc && cc.useCustomBubbleCss), theme, dark);
                };
                let timer = 0;
                ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(draw, 240); });
                body.querySelector('#c-role-css-reset').addEventListener('click', () => { ta.value = ''; draw(); });
                draw();
            },
            onOk: body => {
                const ta = body.querySelector('#c-role-css-ta');
                const cc = chatOf(currentChatId, currentChatType);
                if (cc) {
                    cc.customBubbleCss = ta ? ta.value : '';
                    try { if (typeof updateCustomBubbleStyle === 'function') updateCustomBubbleStyle(currentChatId, cc.customBubbleCss, !!cc.useCustomBubbleCss); } catch (e) { /* ignore */ }
                    try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                }
                openCRoleDisplayPage({ scroll: sc });
                cToast('气泡样式已保存');
            }
        });
    }

    function openCRoleBubblePick(sc) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (typeof openBubbleLibraryOverlay !== 'function') { cToast('气泡库暂时不可用'); return; }
        openBubbleLibraryOverlay({
            current: chat.bubbleThemeId || '',
            title: '选择聊天气泡',
            onPick: function (id) {
                const cc = chatOf(currentChatId, currentChatType);
                if (!cc) return;
                cc.bubbleThemeId = id || '';
                try {
                    if (typeof applyBubbleThemeStyle === 'function') {
                        const modes = (typeof chatBubbleThemeModes === 'function') ? chatBubbleThemeModes(cc) : { b: true, a: true };
                        applyBubbleThemeStyle(currentChatId, cc.bubbleThemeId, { skipB: !modes.b, skipA: !modes.a });
                    }
                } catch (e) { /* ignore */ }
                try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
                try { scheduleSync(true); } catch (e) { /* ignore */ }
                openCRoleDisplayPage({ scroll: sc });
            }
        });
    }

    async function crsModelFetch(btn) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        if (!chat.exclusiveApiPreset) { cToast('请先选择 API 预设！'); return; }
        const preset = (db.apiPresets || []).find(p => p.name === chat.exclusiveApiPreset);
        const data = (preset && preset.data) ? preset.data : {};
        let apiUrl = (data.apiUrl || '').trim();
        const apiKey = (data.apiKey || '').trim();
        const provider = data.provider || 'newapi';
        if (!apiUrl || !apiKey) { cToast('这个预设还没填 API 地址和密钥！'); return; }
        if (apiUrl.endsWith('/')) apiUrl = apiUrl.slice(0, -1);
        if (typeof BLOCKED_API_DOMAINS !== 'undefined' && BLOCKED_API_DOMAINS.some(domain => apiUrl.includes(domain))) {
            cToast('该 API 站点已被屏蔽，无法使用！'); return;
        }
        const endpoint = provider === 'gemini'
            ? (apiUrl + '/v1beta/models?key=' + (typeof getRandomValue === 'function' ? getRandomValue(apiKey) : apiKey))
            : (apiUrl + '/v1/models');
        const sel = document.getElementById('c-rset-model-sel');
        const cur = chat.exclusiveModel || '';
        if (btn) { btn.disabled = true; btn.textContent = '拉取中'; }
        try {
            const headers = provider === 'gemini' ? {} : { Authorization: 'Bearer ' + apiKey };
            const response = await fetch(endpoint, { method: 'GET', headers });
            if (!response.ok) throw new Error('网络响应错误: ' + response.status);
            const payload = await response.json();
            const models = provider === 'gemini'
                ? (payload.models || []).map(m => m.name.replace('models/', ''))
                : (payload.data || []).map(m => m.id);
            if (sel) {
                sel.innerHTML = '';
                if (!models.length) {
                    sel.innerHTML = '<option value="">未找到可用模型</option>';
                } else {
                    models.forEach(m => {
                        const opt = document.createElement('option');
                        opt.value = m; opt.textContent = m;
                        sel.appendChild(opt);
                    });
                    const keep = models.includes(cur) ? cur : (data.model || models[0]);
                    if (keep && models.includes(keep)) sel.value = keep;
                    const cc = chatOf(currentChatId, currentChatType);
                    if (cc) cc.exclusiveModel = sel.value;
                }
                try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
            }
            cToast(models.length ? '模型列表拉取成功！' : '未找到可用模型');
        } catch (err) {
            console.error('[CMode] role model fetch failed:', err);
            cToast((err && err.message) ? err.message : '拉取失败');
            if (sel) sel.innerHTML = '<option value="">拉取失败</option>';
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '拉取'; }
        }
    }

    function rsToggleField(el) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const key = el && el.dataset ? el.dataset.k : '';
        if (!key) return;
        const body = document.getElementById('c-page-body');
        const sc = body ? (body.scrollTop || 0) : 0;
        if (key === 'thinkingPanelMode') {
            chat.thinkingPanelMode = (chat.thinkingPanelMode === 'on') ? 'off' : 'on';
        } else if (key === 'communitySettings.enabled') {
            chat.communitySettings = chat.communitySettings || {};
            chat.communitySettings.enabled = !(chat.communitySettings.enabled !== false);
        } else if (CRS_DEFAULT_TRUE.indexOf(key) >= 0) {
            chat[key] = !(chat[key] !== false);
        } else if (key.indexOf('.') >= 0) {
            crsSet(chat, key, !crsGet(chat, key));
        } else {
            chat[key] = !chat[key];
        }
        if (key === 'charTempEnabled' && chat.charTempEnabled && !Number.isFinite(Number(chat.charTemperature))) {
            chat.charTemperature = 1.0;
        }
        if (key === 'allowBlockMe' && chat.allowBlockMe === false && chat.blockedByChar) {
            chat.blockedByChar = false;
            delete chat.blockedByCharAt;
            delete chat.blockedByCharReason;
            try { if (typeof renderCharBlockBanner === 'function') renderCharBlockBanner(chat); } catch (e) { /* ignore */ }
        }
        if (key === 'useCustomBubbleCss') {
            try { if (typeof updateCustomBubbleStyle === 'function') updateCustomBubbleStyle(currentChatId, chat.customBubbleCss || '', !!chat.useCustomBubbleCss); } catch (e) { /* ignore */ }
        }
        if (key === 'bubbleDayNightAuto') {
            if (!chat.bubbleDayNightAuto && !chat.bubbleDayNightFixed) {
                chat.bubbleDayNightFixed = (typeof getBubbleDnFixedMode === 'function') ? getBubbleDnFixedMode('private') : 'day';
            }
            try { if (typeof syncBubbleDnUI === 'function') syncBubbleDnUI('private', chat.bubbleDayNightAuto !== false, chat.bubbleDayNightFixed || 'day', false); } catch (e) { /* ignore */ }
        }
        if (key === 'isPinned' || key === 'muted') { try { renderCHome(true); } catch (e) { /* ignore */ } }
        if (key === 'statusPanel.enabled') { try { scheduleSync(true); } catch (e) { /* ignore */ } }
        try { saveData().catch(() => { }); } catch (e) { /* ignore */ }
        const page = el.dataset.page || 'chat';
        if (page === 'display') openCRoleDisplayPage({ scroll: sc });
        else openCRoleChatSettings({ scroll: sc });
    }

    function rsToggleFold(el) {
        const grp = el && el.closest('.c-rs-foldgrp');
        if (!grp) return;
        grp.classList.toggle('open');
    }

    async function rsToggleSwitch(el) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const k = el.dataset.k;
        if (!k) return;
        if (k === 'blockedByMe') { await rsToggleBlockSwitch(el, chat); return; }
        chat[k] = !chat[k];
        const sw = el.querySelector('.c-cd-sw');
        if (sw) sw.classList.toggle('on', !!chat[k]);
        if (k === 'isPinned') renderCHome(true);
        saveData().catch(() => { });
    }

    /* 加入黑名单开关：和 PHONE 模式「拉黑好友 / 解除拉黑」保持同一套字段与联动 */
    async function rsToggleBlockSwitch(el, chat) {
        const sw = el.querySelector('.c-cd-sw');
        const refreshBlockUI = () => {
            if (typeof loadSettingsToSidebar === 'function') { try { loadSettingsToSidebar(); } catch (e) { /* ignore */ } }
            if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
            try { renderCHome(true); } catch (e) { /* ignore */ }
            if (typeof renderCharBlockBanner === 'function') { try { renderCharBlockBanner(chat); } catch (e) { /* ignore */ } }
        };
        if (chat.blockedByMe) {
            if (!confirm('确定要解除拉黑该好友吗？')) return;
            chat.blockedByMe = false;
            delete chat.blockedAt;
            chat.blockReleasedAt = Date.now();
            chat.blockReleasedJustFreed = true;
            chat.blockOutreachDone = false;
            if (sw) sw.classList.remove('on');
            refreshBlockUI();
            cToast('已移出黑名单');
            try { await saveData(); } catch (e) { /* ignore */ }
        } else {
            if (!confirm('确定要拉黑该好友吗？')) return;
            chat.blockedByMe = true;
            chat.blockedAt = Date.now();
            chat.altAutoAt = Date.now();
            chat.blockOutreachDone = false;
            chat.blockOutreachAt = 0;
            chat.blockOutreachAction = '';
            chat.blockOutreachNextAt = 0;
            chat.unreadCount = 0;
            if (sw) sw.classList.add('on');
            refreshBlockUI();
            cToast('已加入黑名单');
            try { await saveData(); } catch (e) { /* ignore */ }
        }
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
                '</div></div>'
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
    function openCChatSearch(prefill, fromChat) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        const pre = String(prefill || '').trim();
        openCPage({
            title: '查找聊天内容', back: true, onBack: fromChat ? cdpBackToChat : openCChatDetail,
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
                        let tx = info.text || (info.imgs ? '[图片]' : info.stk ? '[表情包]' : info.pk ? '[红包]' : info.tr ? '[转账]' : info.voice ? '[语音]' : info.song ? '[歌曲]' : info.call ? '[通话]' : '[消息]');
                        const who = info.who === 'me' ? '我' : (info.who === 'sys' ? '' : (displayName(chat) || 'TA'));
                        return '<button type="button" class="c-cdres" data-act="cd-jump" data-mid="' + esc(m.id) + '">' +
                            '<span class="c-cdres-hd"><span>' + esc(who) + '</span><span>' + esc(fmtListTime(m.timestamp || 0)) + '</span></span>' +
                            '<span class="c-cdres-tx">' + esc(String(tx).slice(0, 120)) + '</span></button>';
                    }).join('');
                };
                inp.addEventListener('input', draw);
                if (pre) inp.value = pre;
                draw();
                if (!pre) setTimeout(() => { try { inp.focus(); } catch (e) { /* ignore */ } }, 80);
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
    let cBgBackCb = null;
    function applyCChatBg() {
        const cv = document.getElementById('c-cv');
        if (!cv) return;
        const chat = (cPage === 'chat') ? chatOf(currentChatId, currentChatType) : null;
        const bg = chat && chat.cChatBg;
        if (bg) cv.style.backgroundImage = 'url("' + String(bg).replace(/"/g, '') + '")';
        else cv.style.backgroundImage = '';
        cv.classList.toggle('has-cbg', !!bg);
    }

    function openCChatBgPage(backCb) {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) return;
        cBgBackCb = (typeof backCb === 'function') ? backCb : null;
        const bg = chat.cChatBg || '';
        const nm = displayName(chat) || 'TA';
        openCPage({
            title: '设置当前聊天背景', back: true, chatDetail: true, onBack: cBgBackCb || openCChatDetail,
            html: '<div class="c-cdbg">' +
                '<div class="c-cdbg-prev' + (bg ? ' has' : '') + '"' + (bg ? ' style="background-image:url(&quot;' + esc(bg) + '&quot;)"' : '') + '>' +
                (bg ? '' : '<span>当前使用默认背景</span>') + '</div>' +
                '<div class="c-cdbg-btns">' +
                '<button type="button" class="c-cdbg-btn" data-act="cd-bgpick">从相册选择图片</button>' +
                '<button type="button" class="c-cdbg-btn c-cdbg-clear" data-act="cd-bgclear"' + (bg ? '' : ' disabled') + '>恢复默认背景</button>' +
                '</div>' +
                '' +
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
                openCChatBgPage(cBgBackCb || undefined);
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
        openCChatBgPage(cBgBackCb || undefined);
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

    let cNewFriendQuery = '';

    function cNewFriendCount() {
        if (!window.MieAlts || typeof window.MieAlts.pendingRequests !== 'function') return 0;
        try { return (window.MieAlts.pendingRequests() || []).length; } catch (e) { return 0; }
    }

    function cNfDayLabel(ts) {
        const now = new Date();
        const d = new Date(Number(ts) || Date.now());
        const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const days = Math.round((a - b) / 86400000);
        if (days <= 0) return '今天';
        const names = ['今天', '昨天', '两天前', '三天前', '四天前', '五天前', '六天前', '七天前', '八天前', '九天前', '十天前'];
        if (days < names.length) return names[days];
        if (days < 30) return days + '天前';
        return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    }

    function cNfEmptyHtml(msg) {
        return '<div class="c-nf-empty">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">' +
            '<circle cx="12" cy="8" r="3.5"/><path d="M5.4 19.6c.7-3.4 3.4-5.4 6.6-5.4s5.9 2 6.6 5.4"/></svg>' +
            '<span>' + esc(msg) + '</span></div>';
    }

    function cNfRowHtml(r) {
        const accepted = r.status === 'accepted';
        const hasAlt = accepted && r.acceptedAltId && (db.characters || []).some(c => c.id === r.acceptedAltId);
        const tag = r.isBigAccount ? '<span class="c-nf-tag">本人</span>' : '';
        const av = '<img class="c-nf-av" src="' + esc(r.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg') + '" alt="">';
        const main = '<div class="c-nf-main">' +
            '<div class="c-nf-name">' + esc(r.name || '新朋友') + tag + '</div>' +
            '<div class="c-nf-msg">' + esc(r.intro || '请求添加你为朋友') + '</div>' +
            '</div>';
        if (accepted) {
            const side = '<span class="c-nf-added">' + (r.isBigAccount ? '已解除' : '已添加') + '</span>';
            return '<div class="c-nf-row' + (hasAlt ? ' is-link' : '') + '"' +
                (hasAlt ? ' data-act="cf-open" data-id="' + esc(r.acceptedAltId) + '"' : '') + '>' +
                av + main + '<div class="c-nf-side">' + side + '</div></div>';
        }
        const id = esc(r.id);
        const btn = '<button type="button" class="c-nf-btn" data-act="cf-accept" data-id="' + id + '">' +
            (r.isBigAccount ? '解除拉黑' : '接受') + '</button>';
        return '<div class="c-nf-swipe" data-nf-swipe="' + id + '">' +
            '<div class="c-nf-swipe-act"><button type="button" class="c-nf-ignore" data-act="cf-ignore" data-id="' + id + '">忽略</button></div>' +
            '<div class="c-nf-row c-nf-row-pend">' + av + main + '<div class="c-nf-side">' + btn + '</div></div>' +
            '</div>';
    }

    function cNfIgnoredRowHtml(r) {
        return '<div class="c-nf-row c-nf-row-ign">' +
            '<img class="c-nf-av" src="' + esc(r.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg') + '" alt="">' +
            '<div class="c-nf-main"><div class="c-nf-name">' + esc(r.name || '新朋友') + '</div>' +
            '<div class="c-nf-msg">' + esc(r.intro || '请求添加你为朋友') + '</div></div></div>';
    }

    function cNewFriendsListHtml() {
        if (!window.MieAlts || typeof window.MieAlts.requests !== 'function') {
            return cNfEmptyHtml('小号功能还没加载');
        }
        const A = window.MieAlts;
        let pend = [];
        try { pend = A.pendingRequests() || []; } catch (e) { /* ignore */ }
        const all = A.requests() || [];
        const acc = all.filter(r => r && r.status === 'accepted');
        const ign = all.filter(r => r && r.status === 'ignored');
        const q = cNewFriendQuery.trim().toLowerCase();
        const match = r => !q || [r.name, r.intro, r.ownerName].some(s => String(s || '').toLowerCase().indexOf(q) >= 0);
        const main = pend.filter(match).concat(acc.filter(match)).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        const ignored = ign.filter(match);
        let html = '';
        if (main.length) {
            const order = [];
            const groups = {};
            main.forEach(r => {
                const label = cNfDayLabel(r.createdAt);
                if (!groups[label]) { groups[label] = []; order.push(label); }
                groups[label].push(r);
            });
            html += order.map(label => '<div class="c-nf-sec">' + esc(label) + '</div>' + groups[label].map(cNfRowHtml).join('')).join('');
        } else {
            html += cNfEmptyHtml(q ? '没有找到相关申请' : '暂时没有新的朋友');
        }
        if (ignored.length) {
            html += '<div class="c-nf-sec c-nf-sec-sub">已忽略 · ' + ignored.length + '</div>' + ignored.map(cNfIgnoredRowHtml).join('');
        }
        return html;
    }

    function cNewFriendsHtml() {
        return '<div class="c-nf-searchwrap"><div class="c-nf-search' + (cNewFriendQuery ? ' has-val' : '') + '">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' +
            '<circle cx="10.8" cy="10.8" r="6.2"/><path d="M15.5 15.5 20 20"/></svg>' +
            '<input id="c-nf-q" type="text" autocomplete="off" enterkeyhint="search" placeholder="账号/手机号" value="' + esc(cNewFriendQuery) + '">' +
            '</div></div><div id="c-nf-list" class="c-nf-list">' + cNewFriendsListHtml() + '</div>';
    }

    function renderCNewFriendsList() {
        const box = document.getElementById('c-nf-list');
        if (box) box.innerHTML = cNewFriendsListHtml();
    }

    function cNfRefreshBadge() {
        if (window.MieAltsCenter && typeof window.MieAltsCenter.refreshBadge === 'function') {
            try { window.MieAltsCenter.refreshBadge(); return; } catch (e) { /* ignore */ }
        }
        const b = document.getElementById('c-newfriend-badge');
        if (!b) return;
        const n = cNewFriendCount();
        b.textContent = n > 99 ? '99+' : String(n);
        b.style.display = n > 0 ? '' : 'none';
    }

    function cNfAfterChange() {
        renderCNewFriendsList();
        if (cTab === 'contacts') { try { renderCHome(true); } catch (e) { /* ignore */ } }
        cNfRefreshBadge();
    }

    function openCNewFriends() {
        cNewFriendQuery = '';
        openCPage({
            title: '新的朋友',
            back: true,
            okIcon: IC.dots3,
            okDark: true,
            newFriends: true,
            html: cNewFriendsHtml(),
            onOpen: function (body) {
                const inp = body.querySelector('#c-nf-q');
                const box = body.querySelector('.c-nf-search');
                if (!inp) return;
                inp.addEventListener('input', function () {
                    cNewFriendQuery = inp.value;
                    if (box) box.classList.toggle('has-val', !!cNewFriendQuery);
                    renderCNewFriendsList();
                });
                const list = body.querySelector('#c-nf-list');
                if (!list) return;
                const SW = 76;
                let drag = null;
                let suppressClickUntil = 0;
                const closeSwipes = function (except) {
                    list.querySelectorAll('.c-nf-swipe.is-open').forEach(function (w) {
                        if (w === except) return;
                        w.classList.remove('is-open');
                        const row = w.querySelector('.c-nf-row');
                        if (row) row.style.transform = '';
                    });
                };
                const swrap = body.querySelector('.c-nf-searchwrap');
                if (swrap) swrap.addEventListener('pointerdown', function () { closeSwipes(); });
                inp.addEventListener('focus', function () { closeSwipes(); });
                list.addEventListener('pointerdown', function (e) {
                    if (e.button && e.button !== 0) return;
                    if (e.target.closest && e.target.closest('[data-act="cf-ignore"]')) return;
                    const wrap = e.target.closest && e.target.closest('.c-nf-swipe');
                    if (!wrap) { closeSwipes(); return; }
                    const row = wrap.querySelector('.c-nf-row');
                    if (!row) return;
                    closeSwipes(wrap);
                    drag = {
                        wrap: wrap,
                        row: row,
                        id: e.pointerId,
                        sx: e.clientX,
                        sy: e.clientY,
                        base: wrap.classList.contains('is-open') ? -SW : 0,
                        dx: wrap.classList.contains('is-open') ? -SW : 0,
                        active: false
                    };
                });
                list.addEventListener('pointermove', function (e) {
                    if (!drag || e.pointerId !== drag.id) return;
                    const mx = e.clientX - drag.sx;
                    const my = e.clientY - drag.sy;
                    if (!drag.active) {
                        if (Math.abs(mx) < 6) return;
                        if (Math.abs(my) > Math.abs(mx)) { drag = null; return; }
                        drag.active = true;
                        drag.wrap.classList.add('is-dragging');
                        try { drag.wrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
                    }
                    drag.dx = Math.max(-SW, Math.min(0, drag.base + mx));
                    drag.row.style.transform = 'translateX(' + drag.dx + 'px)';
                });
                const endDrag = function (e) {
                    if (!drag || (e && e.pointerId !== drag.id)) return;
                    const d = drag;
                    drag = null;
                    const moved = d.active;
                    d.wrap.classList.remove('is-dragging');
                    if (moved) {
                        const open = d.dx < -SW * 0.42;
                        d.wrap.classList.toggle('is-open', open);
                        d.row.style.transform = '';
                        suppressClickUntil = Date.now() + 90;
                    }
                };
                list.addEventListener('pointerup', endDrag);
                list.addEventListener('pointercancel', endDrag);
                list.addEventListener('lostpointercapture', endDrag);
                list.addEventListener('click', function (e) {
                    if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); return; }
                    const actEl = e.target.closest && e.target.closest('[data-act]');
                    if (actEl) {
                        if (actEl.dataset.act === 'cf-accept') closeSwipes();
                        return;
                    }
                    const wrap = e.target.closest && e.target.closest('.c-nf-swipe');
                    if (wrap && wrap.classList.contains('is-open')) {
                        e.preventDefault();
                        e.stopPropagation();
                        wrap.classList.remove('is-open');
                        const row = wrap.querySelector('.c-nf-row');
                        if (row) row.style.transform = '';
                    } else {
                        closeSwipes();
                    }
                }, true);
            }
        });
    }

    function cNfAccept(id) {
        if (!window.MieAlts) return;
        const A = window.MieAlts;
        const req = (A.requests() || []).find(r => r.id === id);
        if (!req || req.status !== 'pending') return;
        if (req.isBigAccount) {
            const back = A.acceptBigAccountPlea(id);
            cNfAfterChange();
            if (back) {
                cToast('已把「' + (back.remarkName || back.name) + '」放出黑名单');
                if (typeof renderCHome === 'function') { try { renderCHome(true); } catch (e) { /* ignore */ } }
                openCChat(back.id, 'private');
            }
            return;
        }
        const alt = A.acceptAltRequest(id);
        cNfAfterChange();
        if (alt && cTab === 'chats' && typeof renderCHome === 'function') {
            try { renderCHome(true); } catch (e) { /* ignore */ }
        }
        // 通过好友申请只把新聊天放到聊天列表最上面，留在「新的朋友」页，不自动跳进聊天页
    }

    function cNfIgnore(id) {
        if (!window.MieAlts || typeof window.MieAlts.ignoreAltRequest !== 'function') return;
        if (!window.MieAlts.ignoreAltRequest(id)) return;
        cNfAfterChange();
        cToast('已忽略');
    }

    function cFeatHtml() {
        const nfN = cNewFriendCount();
        return '<div class="c-cfeat">' + C_FEATS.map(f => {
            const badge = f.k === 'newfriends'
                ? '<span class="c-cfeat-badge" id="c-newfriend-badge" style="' + (nfN > 0 ? '' : 'display:none') + '">' + (nfN > 99 ? '99+' : nfN) + '</span>'
                : '';
            return '<button class="c-cfeat-row" data-act="cfeat" data-k="' + f.k + '">' +
                '<span class="c-cfeat-ic"><img src="assets/contacts-icons/' + f.img + '?v=20261218a" alt=""></span>' +
                '<span class="c-cfeat-nm">' + esc(f.t) + '</span>' + badge + '</button>';
        }).join('') + '</div>';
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

    // 首页：顶栏（微信/加号这一行）固定不动；搜索框和 iPad 横幅随列表上滑，滑到顶栏后面藏起来
    function applyHomePull() {
        homePullRaf = 0;
        const hv = document.getElementById('c-hv');
        if (!hv) return;
        const host = document.getElementById('c-hl');
        const searchable = (cTab === 'chats' || cTab === 'contacts');
        const maxShift = searchable ? (HOME_SEARCH_SHIFT[cTab] || 0) : 0;
        const shift = (searchable && host) ? Math.max(0, Math.min(maxShift, host.scrollTop || 0)) : 0;
        hv.style.setProperty('--c-search-shift', shift + 'px');
    }
    function queueHomePull() {
        if (homePullRaf) return;
        homePullRaf = requestAnimationFrame(applyHomePull);
    }

    function jumpCIdx(k) {
        const host = document.getElementById('c-hl');
        if (!host) return;
        if (k === 'search') { host.scrollTop = 0; queueHomePull(); return; }
        const el = host.querySelector('.c-csec[data-k="' + k + '"]');
        if (!el) return;
        const hdEl = document.querySelector('#c-hv > .c-header');
        // 下滑后搜索框已收进顶栏后面，字母顶栏贴在固定顶栏下沿（44 + 安全区）
        const cut = hdEl ? hdEl.getBoundingClientRect().height : 44;
        const top = el.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
        host.scrollTop = Math.max(0, top - cut);
    }

    function cFeatGo(key) {
        if (key === 'newfriends') { openCNewFriends(); return; }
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
        // 每个字母分一组包一层：组标题 sticky 常驻、下一组顶上来时把他顶走（不会多组叠在同一行）
        html += '<div class="c-clist">' + order.filter(k => groups[k] && groups[k].length).map(k => {
            groups[k].sort((a, b) => (displayName(a.chat) || '').localeCompare(displayName(b.chat) || '', 'zh-CN'));
            return '<div class="c-cgrp2"><div class="c-csec" data-k="' + k + '">' + k + '</div>' + groups[k].map(cContactRow).join('') + '</div>';
        }).join('') + '</div>';
        return html;
    }

    function meRow(act, label, ico, tone) {
        return '<button class="c-cell" data-act="go" data-go="' + act + '">' +
            '<span class="c-cico ' + tone + '">' + ico + '</span>' +
            '<span class="c-cnm3">' + esc(label) + '</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button>';
    }

    function meCatRow(cat, label, ico, tone) {
        return '<button class="c-cell" data-act="mecat" data-cat="' + cat + '">' +
            '<span class="c-cico ' + tone + '">' + ico + '</span>' +
            '<span class="c-cnm3">' + esc(label) + '</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button>';
    }

    // 「我」页里的三个功能分类：点分类行进去，再选具体功能
    const ME_CATS = {
        moments: {
            t: '朋友圈',
            items: [
                { k: 'calendar', l: '日历', ico: IC.iCal, tone: 'r' },
                { k: 'calls', l: '通话记录', ico: IC.iCall, tone: 'b' }
            ]
        },
        works: {
            t: '作品',
            items: [
                { k: 'cot', l: '思维链', ico: IC.iCot, tone: 'p' },
                { k: 'workshop', l: '绘图工坊', ico: IC.iPal, tone: 't' }
            ]
        },
        shop: {
            t: '小店与卡包',
            items: [
                { k: 'status', l: '状态栏', ico: IC.iBar, tone: 'b' },
                { k: 'bubble', l: '气泡库', ico: IC.iBub, tone: 'o' }
            ]
        }
    };

    function openCMeCat(catKey) {
        const cat = ME_CATS[catKey];
        if (!cat) return;
        const rows = cat.items.map(it => meRow(it.k, it.l, it.ico, it.tone)).join('');
        openCPage({ title: cat.t, back: true, html: '<div class="c-grp">' + rows + '</div>' });
    }

    function wxId() {
        return String(db.myWxId || '').trim() || 'Bubu12OvO';
    }

    // 除「零钱」是 C 自己画的微信页外，其余每一项都是 B 模式同一个动作，点进去的页面完全复用、不重画
    const ME_GO = {
        wallet: { c: () => cService() },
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

    // C 模式自己的设置页：主题模式 + 个人红包样式 + 切换界面
    function cPersonalHbName() {
        try {
            if (window.Hongbao) {
                const id = window.Hongbao.personalStyleId();
                const st = window.Hongbao.STYLES && window.Hongbao.STYLES[id];
                if (st && st.name) return st.name;
            }
        } catch (e) { /* ignore */ }
        return '吉伊卡哇';
    }
    function cSettingsHtml() {
        const cur = cTheme();
        return '<div class="c-grp">' +
            '<div class="c-cell c-themerow">' +
            '<div class="c-cnm3"><div class="c-themet">主题模式</div>' +
            '</div>' +
            '<div class="c-themeseg" id="c-themeseg" role="group" aria-label="主题模式">' +
            '<button type="button" data-act="c-theme" data-v="day" class="' + (cur === 'day' ? 'on' : '') + '">日间</button>' +
            '<button type="button" data-act="c-theme" data-v="night" class="' + (cur === 'night' ? 'on' : '') + '">夜间</button>' +
            '</div></div></div>' +
            '<div class="c-grp">' +
            '<button class="c-cell" data-act="chbstyle"><span class="c-cico n">' + IC.iHb + '</span>' +
            '<span class="c-cnm3">个人红包样式</span><span class="c-cval" id="c-hbstyle-cur">' + esc(cPersonalHbName()) + '</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button></div>' +
            '<div class="c-grp">' +
            '<button class="c-cell" data-act="mode2"><span class="c-cico n">' + IC.iSwap + '</span>' +
            '<span class="c-cnm3">切换界面</span><span class="c-cval">wechat</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button></div>';
    }

    function meHtml() {
        const me = myInfo();
        let html = '<div class="c-mehd"><div class="c-merow" data-act="go" data-go="profile">' + av2(me.avatar, me.name, 'xl') +
            '<div class="c-meinfo"><div class="c-mename">' + esc(me.name) + '</div>' +
            '<div class="c-mewx"><span>微信号：' + esc(wxId()) + '</span><span class="c-chev">' + IC.chev + '</span></div>' +
            '<div class="c-mepills">' +
            '<button class="c-pill" data-act="go" data-go="status"><i>+</i>状态</button>' +
            '<button class="c-pill c-pill-ring" data-act="go" data-go="status" aria-label="状态"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="7.7" stroke-dasharray="41.5 7" transform="rotate(-58 12 12)"/></svg></button></div></div>' +
            '<button class="c-meqr" data-act="go" data-go="profile">' + IC.qr + '</button></div></div>';
        html += '<div class="c-grp">' +
            meRow('wallet', '服务', IC.iWallet, 'g') + '</div>';
        html += '<div class="c-grp">' +
            meRow('keepsake', '收藏', IC.iFav, 'b') +
            meRow('sticker', '表情', IC.iStk, 'y') + '</div>';
        html += '<div class="c-grp">' +
            '<button class="c-cell" data-act="csettings"><span class="c-cico b">' + IC.iSet + '</span>' +
            '<span class="c-cnm3">设置</span>' +
            '<span class="c-chev">' + IC.chev + '</span></button></div>';

        return html;
    }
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
                'app-placeholder': ['y', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="5.6" width="17.6" height="12.8" rx="3"/><path d="M3.2 10.4h12.4a2.4 2.4 0 0 1 0 4.8H3.2"/><circle cx="15.2" cy="12.8" r=".95" fill="currentColor" stroke="none"/></svg>'],
        'app-x': ['d', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l14 14M19 5 5 19" stroke-width="2.2"/></svg>'],
        'app-knowledge': ['b', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.8" y="5.4" width="4.4" height="13.2" rx="1.3"/><rect x="9.4" y="5.4" width="4.4" height="13.2" rx="1.3"/><rect x="15" y="5.4" width="4.4" height="13.2" rx="1.3" transform="rotate(14 17.2 12)"/></svg>'],
        'app-calendar': ['r', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="5.4" width="17.2" height="14.6" rx="2.8"/><path d="M3.4 10h17.2"/><path d="M8 3.6v3.2M16 3.6v3.2"/><circle cx="9" cy="14" r=".95" fill="currentColor" stroke="none"/><circle cx="13.4" cy="14" r=".95" fill="currentColor" stroke="none"/></svg>'],
        'app-shop': ['o', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 8.2h14.8l1 10.4a1.6 1.6 0 0 1-1.6 1.8H5.2a1.6 1.6 0 0 1-1.6-1.8Z"/><path d="M8.8 8.2V6.6a3.2 3.2 0 0 1 6.4 0v1.6"/></svg>'],
        'app-xiaohongshu': ['r', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="3.6" width="16.8" height="16.8" rx="5"/><path d="M12 16.6l-3.3-3.3a2.35 2.35 0 1 1 3.3-3.3 2.35 2.35 0 1 1 3.3 3.3Z"/></svg>'],
        'app-jili': ['b', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="7.6" width="17.2" height="11.8" rx="3.2"/><path d="M7.4 4.6 9.8 7.6M16.6 4.6 14.2 7.6"/><path d="M9.2 11.8v3M14.8 11.8v3"/></svg>'],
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

    // 发现页一级入口：照微信「发现」页的分组与文案
    // 朋友圈 / 视频号·直播 / 扫一扫·听一听 / 看一看·搜一搜 / 附近的人 / 游戏 / 小程序
    // 一级页不再把所有 APP 一条条铺开；点分类进入聚合页，里面再按微信发现页这几类分成短卡片区块
    const C_DISC_IC = {
        channels: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5.1 6.9c-2 1.3-1.3 4.7 1.6 6.2 2 1 4 .7 5.3-1 1.3 1.7 3.3 2 5.3 1 2.9-1.5 3.6-4.9 1.6-6.2-1.8-1.2-4 .2-6.9 4.4-2.9-4.2-5.1-5.6-6.9-4.4Z"/><path d="M8.6 4.8 7.2 2.9M15.4 4.8l1.4-1.9"/></svg>',
        live: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="4.1"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/></svg>',
        scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.2V6.4A2.4 2.4 0 0 1 6.4 4h1.8M15.8 4h1.8A2.4 2.4 0 0 1 20 6.4v1.8M20 15.8v1.8a2.4 2.4 0 0 1-2.4 2.4h-1.8M8.2 20H6.4A2.4 2.4 0 0 1 4 17.6v-1.8"/><path d="M4.2 12h15.6"/></svg>',
        listen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9.2 17.4V6.3l8.2-1.9v11.1"/><path d="M9.2 9l8.2-1.9"/><circle cx="6.9" cy="17.5" r="2.3" fill="currentColor" stroke="none"/><circle cx="15.1" cy="15.6" r="2.3" fill="currentColor" stroke="none"/></svg>',
        look: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.4l1.9 4.1 4.5.6-3.3 3.1.8 4.5-3.9-2.1-3.9 2.1.8-4.5-3.3-3.1 4.5-.6Z"/><circle cx="12" cy="11.2" r="1.9"/></svg>',
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.4v17.2M4.6 7.7l14.8 8.6M19.4 7.7 4.6 16.3"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/></svg>',
        nearby: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="10.6" r="2.8"/><path d="M7.7 19c.4-2.6 2.1-4.2 4.3-4.2s3.9 1.6 4.3 4.2"/><path d="M5.2 6a8.7 8.7 0 0 1 2.7-2.2M18.8 6a8.7 8.7 0 0 0-2.7-2.2"/></svg>',
        game: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.4 4.3 12 12 20.6" stroke="#fa5151"/><path d="M12 3.4 19.7 12 12 20.6" stroke="#3d8bff"/><path d="M4.3 12h15.4" stroke="#07c160"/><path d="M12 3.4v17.2" stroke="#f5b50a"/></svg>',
        mini: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="M14.7 8c-1.1-1.1-2.9-1.2-4.1-.2-1.3 1.1-1.4 3-.5 4.3.9 1.1 2.5 1.3 3.8.4"/><path d="M9.3 16c1.1 1.1 2.9 1.2 4.1.2 1.3-1.1 1.4-3 .5-4.3"/></svg>'
    };

    // 点分类后的分类页：只显示当前分类相关的 APP，不再把所有分类全铺出来；每张卡片 2~3 个 APP
    const C_DISC_HUB_SECTIONS = [
        { key: 'video', name: '视频号', tone: 'o', icon: C_DISC_IC.channels, cards: [['app-douyin', 'app-jili']] },
        { key: 'live', name: '直播', tone: 'k', icon: C_DISC_IC.live, cards: [['app-douyin', 'app-jili']] },
        { key: 'look', name: '看一看', tone: 'y', icon: C_DISC_IC.look, cards: [['app-xiaohongshu', 'app-x', 'app-api']] },
        { key: 'listen', name: '听一听', tone: 'r', icon: C_DISC_IC.listen, cards: [['app-douyin', 'app-jili']] },
        { key: 'nearby', name: '附近的人', tone: 'b', icon: C_DISC_IC.nearby, cards: [['app-tmoment', 'app-couple-space', 'app-have-you-eaten']] },
        { key: 'search', name: '搜一搜', tone: 'r', icon: C_DISC_IC.search, cards: [['app-knowledge', 'app-worldbook', 'app-memory']] },
        { key: 'tools', name: '扫一扫', tone: 'b', icon: C_DISC_IC.scan, cards: [['app-calendar', 'app-tutorial', 'app-store']] },
        { key: 'mini', name: '小程序', tone: 'p', icon: C_DISC_IC.mini, cards: [['app-preset', 'app-alchemy', 'app-customize'], ['app-diary', 'app-tongye', 'app-shop']] }
    ];
    // 微信（app-chat）本身不在发现页出现；钱包、小组件也不在这页出现
    const C_DISC_HIDE = ['app-chat', 'app-placeholder', 'app-widget-market'];

    function cApps() {
        const items = window.__homeAppItems;
        if (!items) return [];
        let ids = [];
        (db.homeLayoutPages || []).forEach(p => { ids = ids.concat(p || []); });
        if (!ids.length) ids = Object.keys(items);
        const out = [], seen = {};
        ids.forEach(id => {
            if (C_DISC_HIDE.indexOf(id) >= 0 || seen[id]) return;
            const html = items[id];
            if (!html) return;
            const nm = html.match(/<span class="app-name">([^<]*)<\/span>/);
            const ic = html.match(/<img src="([^"]*)"/);
            if (!nm || !ic) return;
            const tg = html.match(/data-target="([^"]*)"/);
            seen[id] = 1;
            out.push({ id: id, target: tg ? tg[1] : '', name: nm[1].trim(), icon: ic[1] });
        });
        return out;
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
        const hubRow = (hub, title, tone, icon) => discRow(
            ' data-act="dischub" data-hub="' + hub + '" data-title="' + esc(title) + '"',
            '<span class="c-cico ' + tone + '">' + icon + '</span>', title);
        let html = '<div class="c-grp dsc">' +
            discRow(' data-act="moments"', '<span class="c-cico">' + IC.iMo + '</span>', '朋友圈', tail) +
            '</div>';
        html += '<div class="c-grp dsc">' + hubRow('video', '视频号', 'o', C_DISC_IC.channels) + hubRow('live', '直播', 'k', C_DISC_IC.live) + '</div>';
        html += '<div class="c-grp dsc">' + hubRow('tools', '扫一扫', 'b', C_DISC_IC.scan) + hubRow('listen', '听一听', 'r', C_DISC_IC.listen) + '</div>';
        html += '<div class="c-grp dsc">' + hubRow('look', '看一看', 'y', C_DISC_IC.look) + hubRow('search', '搜一搜', 'r', C_DISC_IC.search) + '</div>';
        html += '<div class="c-grp dsc">' + hubRow('nearby', '附近的人', 'b', C_DISC_IC.nearby) + '</div>';
        html += '<div class="c-grp dsc">' + discRow(' data-act="app" data-id="app-games" data-target="game-lobby-screen"', '<span class="c-cico">' + C_DISC_IC.game + '</span>', '游戏') + '</div>';
        html += '<div class="c-grp dsc">' + hubRow('mini', '小程序', 'p', C_DISC_IC.mini) + '</div>';
        return html;
    }

    function discHubHtml(firstKey) {
        const map = {};
        cApps().forEach(a => { map[a.id] = a; });
        const assigned = {};
        C_DISC_HUB_SECTIONS.forEach(sec => sec.cards.forEach(ids => ids.forEach(id => { assigned[id] = 1; })));
        const extras = Object.keys(map).filter(id => !assigned[id] && id !== 'app-games');   // 游戏走一级入口直达 Steam，不重复放进分类页
        const picked = firstKey ? C_DISC_HUB_SECTIONS.filter(s => s.key === firstKey) : [];
        const sections = picked.length ? picked : C_DISC_HUB_SECTIONS.slice();
        let any = false, html = '<div class="c-dh-wrap">';
        sections.forEach(sec => {
            const idsCards = sec.cards.slice();
            if (sec.key === 'mini' && extras.length) idsCards.push(extras);
            const cards = idsCards.map(ids => ids.map(id => map[id]).filter(Boolean)).filter(rows => rows.length);
            if (!cards.length) return;
            any = true;
            html += '<div class="c-dh-sec" data-sec="' + sec.key + '">' +
                '<div class="c-dh-hd"><span class="c-dh-ic c-cico ' + sec.tone + '">' + sec.icon + '</span><span>' + esc(sec.name) + '</span></div>' +
                cards.map(rows => '<div class="c-grp dsc c-dh-card">' + rows.map(a => discRow(
                    ' data-act="app" data-id="' + esc(a.id) + '" data-target="' + esc(a.target) + '"',
                    appIcon(a.id, a.name), a.name)).join('') + '</div>').join('') +
                '</div>';
        });
        html += '</div>';
        return any ? html : '<div class="c-none sm">桌面还没有 APP</div>';
    }

    function openCDiscHub(firstKey, title) {
        openCPage({
            title: title || '发现',
            back: true,
            discHub: true,
            html: discHubHtml(firstKey)
        });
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
            okIcon: IC.camSolid, okDark: true, onOk: () => cComposeMoment(),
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
        const mVs = cMomentVideoSrc(m), mVp = cMomentVideoPoster(m);
        const likes = m.likes || [];
        const cmts = m.comments || [];
        let html = '<div class="c-mo" data-id="' + esc(m.id) + '">' + av2(m.authorAvatar, m.authorName, 'sm') + '<div class="c-mobd">' +
            '<div class="c-monm">' + esc(m.authorName || 'TA') + '</div>';
        if (m.content) html += '<div class="c-motx">' + wxEm(m.content) + '</div>';
        if (imgs) html += '<div class="c-moimgs' + ((m.images || []).length === 1 ? ' solo' : '') + '">' + imgs + '</div>';
        if (mVs) html += '<div class="c-moimgs solo c-mo-vidwrap"><button type="button" class="c-rmo-vid" data-act="cvideo" data-src="' + esc(mVs) + '"' +
            (mVp ? ' style="background-image:url(&quot;' + esc(mVp) + '&quot;)"' : '') +
            ' aria-label="播放视频"><span class="c-playico">' + IC.play + '</span></button></div>';
        html += '<div class="c-moftr"><span class="c-motm">' + esc(moTime(m.timestamp)) + '</span>' +
            (m.visibility === 'private' ? '<span class="c-movis">' + (m.authorType === 'character' ? '仅你可见' : '仅自己可见') + '</span>' : '') +
            '<button class="c-moact" data-act="mk" data-id="' + esc(m.id) + '" title="更多">' + IC.dots2 + '</button></div>';
        if (likes.length || cmts.length) {
            html += '<div class="c-moeng">';
            if (likes.length) {
                html += '<div class="c-molk">' + IC.heartLn + '<span>' +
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
            { t: liked ? '取消' : '赞', ic: IC.heartLn, f: () => cLike(id) },
            { t: '评论', ic: IC.moCmt, f: () => cComment(id) }
        ];
        if (m.authorType === 'user') items.push({ t: '删除', danger: true, f: () => cDelMo(id) });
        openMoActionMenu(anchor, items);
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

    // 视频播放浮层（朋友圈/资料卡里的视频动态：点缩略图后显示并播放）
    function ensureCVideoOverlay() {
        let ov = document.getElementById('c-video');
        if (ov) return ov;
        const app = document.getElementById('c-app');
        if (!app) return null;
        ov = document.createElement('div');
        ov.id = 'c-video';
        ov.className = 'c-video';
        ov.innerHTML = '<button type="button" class="c-video-x" aria-label="关闭">×</button><video controls playsinline preload="metadata"></video>';
        app.appendChild(ov);
        ov.addEventListener('click', (e) => {
            if (e.target === ov || (e.target.closest && e.target.closest('.c-video-x'))) closeCVideo();
        });
        return ov;
    }
    function openCVideo(src) {
        if (!src) return;
        const ov = ensureCVideoOverlay();
        if (!ov) return;
        const v = ov.querySelector('video');
        if (!v) return;
        if (v.getAttribute('src') !== src) v.setAttribute('src', src);
        ov.classList.add('on');
        try { const p = v.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { /* ignore */ }
    }
    function closeCVideo() {
        const ov = document.getElementById('c-video');
        if (!ov) return;
        const v = ov.querySelector('video');
        try { if (v) v.pause(); } catch (e) { /* ignore */ }
        ov.classList.remove('on');
    }

    // ==================== 页面切换 / 渲染 ====================
    // 页面推入转场：新页（聊天页）从右侧滑入 350ms，旧页（微信主页）同时向左后退 90px 并压暗 25%，返回时反向。
    // 只动 transform + 伪元素 opacity，动画结束即撤掉全部类名，不常驻 will-change。
    let cRouteTimer = 0, cRouteSeq = 0;
    function stopCRouteAnim() {
        const app = document.getElementById('c-app');
        if (app) app.classList.remove('c-route-anim', 'c-route-fwd', 'c-route-back', 'c-route-go');
        if (cRouteTimer) { clearTimeout(cRouteTimer); cRouteTimer = 0; }
        cRouteSeq++;
    }
    function cPrefersReducedMotion() {
        try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
    }
    function showCPage(p, anim) {
        cPage = p;
        if (p !== 'chat') {
            if (hold) holdAbort();
            stopDictation();
            stopVoicePlay(document.querySelector('#c-list .c-bub.voice.playing'));
            cCloseMessageMenu();
            exitCMultiSelect();
            cClearQuote();
            // iOS 点返回不会让输入框自动失焦：焦点留在隐藏的 #c-inp 上，键盘不收/视口偏移残留，
            // 会表现为整页上移、底部露出黑块并带到其它页面。离开聊天页时主动 blur。
            try {
                const ci = document.getElementById('c-inp');
                if (ci && (document.activeElement === ci || ci.contains(document.activeElement))) ci.blur();
            } catch (e) { /* 忽略 */ }
        }
        const app = document.getElementById('c-app');
        const cv = document.getElementById('c-cv');
        const hv = document.getElementById('c-hv');
        if (app && app.classList.contains('c-route-anim')) stopCRouteAnim();
        const canAnim = !!(anim && app && cv && hv && app.classList.contains('on') && !cPrefersReducedMotion());
        if (!canAnim) {
            if (cv) cv.classList.toggle('on', p === 'chat');
            if (hv) hv.classList.toggle('on', p === 'home');
            closeSheets();
            updateOverlay();
            try { if (window.CrabNursery && typeof window.CrabNursery.syncChatHint === 'function') window.CrabNursery.syncChatHint(); } catch (e) { /* ignore */ }
            return;
        }
        if (cRouteTimer) { clearTimeout(cRouteTimer); cRouteTimer = 0; }
        const seq = ++cRouteSeq;
        if (p === 'chat') {
            hv.classList.add('on');
            cv.classList.add('on');
            app.classList.remove('c-route-back', 'c-route-go');
            app.classList.add('c-route-anim', 'c-route-fwd');
            void cv.offsetWidth; // 先让初始位置（右侧屏外 / 主页原位）落定，再启动过渡
            requestAnimationFrame(() => {
                if (seq !== cRouteSeq) return;
                app.classList.add('c-route-go');
                cRouteTimer = setTimeout(() => {
                    if (seq !== cRouteSeq) return;
                    cRouteTimer = 0;
                    hv.classList.remove('on');
                    app.classList.remove('c-route-anim', 'c-route-fwd', 'c-route-go');
                }, 370);
            });
        } else {
            cv.classList.add('on');
            hv.classList.add('on');
            app.classList.remove('c-route-fwd', 'c-route-go');
            app.classList.add('c-route-anim', 'c-route-back');
            void cv.offsetWidth;
            requestAnimationFrame(() => {
                if (seq !== cRouteSeq) return;
                app.classList.add('c-route-go');
                cRouteTimer = setTimeout(() => {
                    if (seq !== cRouteSeq) return;
                    cRouteTimer = 0;
                    cv.classList.remove('on');
                    app.classList.remove('c-route-anim', 'c-route-back', 'c-route-go');
                }, 370);
            });
        }
        closeSheets();
        updateOverlay();
        try { if (window.CrabNursery && typeof window.CrabNursery.syncChatHint === 'function') window.CrabNursery.syncChatHint(); } catch (e) { /* ignore */ }
    }

    function openCHome() {
        const cv = document.getElementById('c-cv');
        // 左边缘右滑返回已经由手势把聊天页滑出去，不再叠加反向推入动画
        const fromChat = cPage === 'chat' && cv && !cv.classList.contains('chat-swipe-dragging');
        showCPage('home', fromChat ? 'back' : '');
        renderCHome(true);
    }

    // 右滑返回时先把底下的微信主页（会话列表）画好、备着露出；不切换当前页面
    function prepareCHomeUnder() {
        try { renderCHome(true); } catch (e) { /* ignore */ }
    }

    function setCTab(t) {
        if (!C_TAB_TITLE[t]) return;
        if (cTab === t && homeTabBuilt === t) return;
        cTab = t;
        renderCHome(false, true);
    }

    function paintTopBtns() {
        if (homeTop === cTab) return;
        homeTop = cTab;
        const star = document.getElementById('c-star');
        if (star) star.style.display = cTab === 'chats' ? '' : 'none';
        const add = document.getElementById('c-addbtn');
        if (!add) return;
        const role = cTab === 'chats' ? 'add' : 'none';
        add.style.display = role === 'none' ? 'none' : '';
        if (role === 'add') {
            add.innerHTML = IC.plus;
            add.title = '添加';
        }
    }

    function renderCHome(force, fromTabClick) {
        const body = document.getElementById('c-home-body');
        if (!body) return;
        const hv = document.getElementById('c-hv');
        if (hv) hv.dataset.tab = cTab;
        document.querySelectorAll('#c-hv .c-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === cTab));
        const title = document.getElementById('c-home-title');
        if (title) title.textContent = C_TAB_TITLE[cTab] || '微信';
        paintTopBtns();

        // 不是底栏点击触发的刷新＝有数据/搜索变化，把其它 tab 的缓存标脏，切回时再重算
        if (!fromTabClick) {
            Object.keys(cHomeTabCache).forEach(k => { if (cHomeTabCache[k]) cHomeTabCache[k].dirty = true; });
        }

        // 首次进入：四个 tab 各建一个常驻滚动面板（只隐藏不销毁），切 tab 时直接显示对应面板，
        // 不再整页 innerHTML 重建、也不会把已解码的头像图片丢掉重载
        let panes = body.querySelectorAll('.c-scroll[data-c-pane]');
        if (panes.length !== 4) {
            body.innerHTML = searchHtml() + decorHtml()
                + '<div class="c-scroll tab-chats" data-c-pane="chats"></div>'
                + '<div class="c-scroll tab-contacts" data-c-pane="contacts"></div>'
                + '<div class="c-scroll tab-discover" data-c-pane="discover"></div>'
                + '<div class="c-scroll tab-me" data-c-pane="me"></div>'
                + cIdxHtml();
            panes = body.querySelectorAll('.c-scroll[data-c-pane]');
        }
        const paneOf = (t) => body.querySelector('.c-scroll[data-c-pane="' + t + '"]');
        const oldTab = homeTabBuilt;
        if (oldTab && oldTab !== cTab) {
            const oldPane = paneOf(oldTab);
            if (oldPane) {
                cHomeTabCache[oldTab] = cHomeTabCache[oldTab] || { content: '', scrollTop: 0 };
                cHomeTabCache[oldTab].scrollTop = oldPane.scrollTop || 0;
                oldPane.classList.add('c-pane-off');
                oldPane.removeAttribute('id');
            }
        }
        const cache = cHomeTabCache[cTab] || (cHomeTabCache[cTab] = { content: '', scrollTop: 0, dirty: false });
        const host = paneOf(cTab);
        if (!host) return;
        if (host.id !== 'c-hl') host.id = 'c-hl';
        host.classList.remove('c-pane-off');
        panes.forEach(p => { if (p !== host) p.classList.add('c-pane-off'); });
        homeTabBuilt = cTab;
        body.dataset.tab = cTab;

        // 底栏切换且缓存有效：直接用上次的列表，不重新拼 HTML（省掉每点一次 10ms 左右的拼串+解析）
        if (!(fromTabClick && cache.content && !cache.dirty)) {
            const html = cTab === 'chats' ? chatsHtml()
                : cTab === 'contacts' ? contactsHtml()
                    : cTab === 'discover' ? discoverHtml() : meHtml();
            if (html !== cache.content || force || !host.firstChild) {
                homeHtml = html;
                cache.content = html;
                host.innerHTML = html;
            } else {
                homeHtml = cache.content;
            }
        } else {
            homeHtml = cache.content;
        }
        cache.dirty = false;
        const q = document.getElementById('c-q');
        if (q) {
            if (q.value !== homeQuery) q.value = homeQuery;
            const sb = q.closest('.c-search');
            if (sb) sb.classList.toggle('has-val', !!homeQuery);
        }
        if (oldTab !== cTab) {
            const top = cache.scrollTop || 0;
            // 新面板显示后本来就在顶部，top=0 不写 scrollTop，避免切换瞬间同步触发布局
            if (top > 0) host.scrollTop = top;
            if (hv) hv.style.setProperty('--c-search-shift', Math.max(0, Math.min(HOME_SEARCH_SHIFT[cTab] || 0, top)) + 'px');
        }
        if (!host._cPullBound) {
            host._cPullBound = true;
            host.addEventListener('scroll', queueHomePull, { passive: true });
        }
        queueHomePull();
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
        let el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
        // 兜底：如果点在首页上方的悬浮层（iPad 横幅 / 搜索底色条，非搜索胶囊本身），
        // 按坐标找它下面压着的会话行，避免 iOS 毛玻璃层把首条会话的点击吃掉。
        if (!el && cPage === 'home' && cTab === 'chats' && e.target && e.target.closest
            && (e.target.closest('.c-decor-top') || (e.target.closest('.c-search-wrap') && !e.target.closest('.c-search')))) {
            const rows = document.querySelectorAll('#c-hl .c-lrow');
            for (let i = 0; i < rows.length; i++) {
                const r = rows[i].getBoundingClientRect();
                if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { el = rows[i]; break; }
            }
        }
        if (!el) return;
        const act = el.dataset.act;
        try {
            if (act === 'open') openCChat(el.dataset.id, el.dataset.type);
            else if (act === 'mode2') modeMenu(el);
            else if (act === 'csettings') openCPage({ title: '设置', back: true, html: cSettingsHtml() });
            else if (act === 'c-theme') setCTheme(el.dataset.v);
            else if (act === 'chbstyle') { if (window.Hongbao && window.Hongbao.openStylePicker) window.Hongbao.openStylePicker(); }
            else if (act === 'moments') openCMoments();
            else if (act === 'app') cOpenApp(el.dataset.id, el.dataset.target);
            else if (act === 'dischub') openCDiscHub(el.dataset.hub, el.dataset.title);
            else if (act === 'go') meGo(el.dataset.go);
            else if (act === 'mecat') openCMeCat(el.dataset.cat);
            else if (act === 'mk') momentMenu(el, el.dataset.id);
            else if (act === 'zoom') openZoom(el.getAttribute('src'));
            else if (act === 'cfeat') cFeatGo(el.dataset.k);
            else if (act === 'cf-accept') cNfAccept(el.dataset.id);
            else if (act === 'cf-ignore') cNfIgnore(el.dataset.id);
            else if (act === 'cf-open') openCChat(el.dataset.id, 'private');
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
            else if (act === 'cgs-me') openCGMeEdit();
            else if (act === 'cgs-member') openCGMenEdit(el.dataset.mid);
            else if (act === 'cgs-add-member') openCGAddMembers();
            else if (act === 'cgs-more') cgsToggleMore(el);
            else if (act === 'c-gnotice-toggle') cToggleGroupNotice();
            else if (act === 'cgs-name') openCGNameEdit();
            else if (act === 'cgs-avatar') pickCGSAvatar();
            else if (act === 'cgs-notice') openCGNoticeEdit();
            else if (act === 'cgs-search') openCGSearch();
            else if (act === 'cgs-toggle') cgsToggle(el);
            else if (act === 'cgs-bg') pickCGSBg();
            else if (act === 'cgs-bg-clear') clearCGSBg();
            else if (act === 'cgs-bubble') openCGBubblePick();
            else if (act === 'cgs-mb-toggle') cgsTogglePanel(el, 'c-gs-mbpanel');
            else if (act === 'cgs-member-bubble') openCGMemberBubble(el.dataset.mid);
            else if (act === 'cgs-maf-toggle') cgsTogglePanel(el, 'c-gs-mafpanel');
            else if (act === 'cgs-member-af') openCGMemberAf(el.dataset.mid);
            else if (act === 'cgs-css') openCGCssPage();
            else if (act === 'cgs-wb') openCGWorldBooks();
            else if (act === 'cgs-sticker') cgsToggleSticker(el);
        else if (act === 'cgs-kaomoji') cgsToggleKaomoji(el);
            else if (act === 'cgs-model-fetch') cgsModelFetch(el);
            else if (act === 'cgs-clear') cgsClearHistory();
            else if (act === 'cdp-msg') cdpBackToChat();
            else if (act === 'cdp-call') cdpStartVoiceCall();
            else if (act === 'cdp-friend') openCFriendInfoPage();
            else if (act === 'cdp-mom') openCRoleMoments();
            else if (act === 'cvideo') openCVideo(el.dataset.src);
            else if (act === 'rs-profile') openCRoleDataPage();
            else if (act === 'rs-chat') openCRoleChatSettings();
            else if (act === 'rs-imessage') { if (window.UranusBridge && typeof window.UranusBridge.openPicker === 'function') window.UranusBridge.openPicker(currentChatId); }
            else if (act === 'rs-display') openCRoleDisplayPage();
            else if (act === 'rs-fold') rsToggleFold(el);
            else if (act === 'rs-toggle') rsToggleSwitch(el);
            else if (act === 'rs-remark') openCRemarkEditor();
            else if (act === 'rsd-av') pickCRoleAvatar(el.dataset.k);
            else if (act === 'rsd-stickers') openCRoleStickerPicker();
        else if (act === 'rsd-kaomoji') openCRoleKaomojiPicker();
            else if (act === 'rsd-wb') openCRoleWorldBooks();
            else if (act === 'rsd-persona') openCRolePersonaPresets();
            else if (act === 'rset-toggle') rsToggleField(el);
            else if (act === 'rset-status') { const sc = (document.getElementById('c-page-body') || {}).scrollTop || 0; openCRoleStatusPage(sc); }
            else if (act === 'rset-stickers-edit') { const sc = (document.getElementById('c-page-body') || {}).scrollTop || 0; openCRoleReactionPage(sc); }
            else if (act === 'rset-css') { const sc = (document.getElementById('c-page-body') || {}).scrollTop || 0; openCRoleCssPage(sc); }
            else if (act === 'rset-bubble') { const sc = (document.getElementById('c-page-body') || {}).scrollTop || 0; openCRoleBubblePick(sc); }
            else if (act === 'rset-bg') openCChatBgPage(() => openCRoleDisplayPage());
            else if (act === 'rset-model-fetch') crsModelFetch(el);
            else if (act === 'rset-sound-test') {
                const c = chatOf(currentChatId, currentChatType);
                const kind = el.dataset.kind;
                let raw = '';
                if (c) raw = (kind === 'send') ? (c.charSendSound || '') : (c.charReceiveSound || '');
                if (!raw) raw = (kind === 'send') ? (db.globalSendSound || '') : (db.globalReceiveSound || '');
                if (raw && typeof playSound === 'function') { try { playSound(raw); } catch (e) { /* ignore */ } }
                else if (raw) { try { new Audio(raw).play(); } catch (e) { /* ignore */ } }
                else cToast('还没有设置提示音');
            }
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
        const l = document.getElementById('c-page-l');
        l.classList.toggle('c-pgtext', !!o.leftText);
        if (o.leftText) {
            l.textContent = o.leftText;
            l.title = o.leftText;
        } else {
            l.innerHTML = o.back ? IC.back : IC.close;
            l.title = o.back ? '返回' : '关闭';
        }
        const r = document.getElementById('c-page-r');
        if (o.okText || o.okIcon) {
            r.style.display = 'flex';
            if (o.okIcon) r.innerHTML = o.okIcon; else r.textContent = o.okText || '';
        } else r.style.display = 'none';
        r.classList.toggle('dark', !!o.okDark);
        r.disabled = !!o.okDisabled;
        r.classList.toggle('off', !!o.okDisabled);
        body.innerHTML = o.html || '';
        const page = document.getElementById('c-page');
        page.classList.toggle('plain', !!o.plain);
        page.classList.toggle('c-service', !!o.service);
        page.classList.toggle('c-transfer', !!o.transfer);
        page.classList.toggle('c-mopage', !!o.moPage);
        page.classList.toggle('c-chatdetail', !!o.chatDetail);
        page.classList.toggle('c-chatinfo', !!o.chatInfo);
        page.classList.toggle('c-cdprofile', !!o.profile);
        page.classList.toggle('c-rolesettings', !!o.roleSettings);
        page.classList.toggle('c-roledata', !!o.roleData);
        page.classList.toggle('c-newfriends', !!o.newFriends);
        page.classList.toggle('c-groupcreate', !!o.groupCreate);
        page.classList.toggle('c-addfriend', !!o.addFriend);
        page.classList.toggle('c-dischub', !!o.discHub);
        page.classList.toggle('c-frinfo', !!o.friendInfo);
        page.classList.toggle('c-rmom', !!o.roleMom);
        page.classList.toggle('c-withdraw', !!o.withdraw);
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
    // 微信模式进聊天页：只做 C 自己需要的最小准备，不再调用 B 的 openChatRoom。
    // B 的 openChatRoom 会整屏渲染消息、挂特效/壁纸/字体样式，在从 PHONE 模式同步过来的长聊天上
    // 又重又容易出错；它一抛错整次点击就被外层 catch 吃掉（表现为点会话没反应），
    // 极端长/重聊天还会把 iOS WebView 拖到闪退重载。
    function prepareCOpenChat(chat, id, type) {
        if (!chat) return;
        try {
            if (Array.isArray(chat.history)) {
                for (const m of chat.history) {
                    if (m && Array.isArray(m.parts) && m.parts.length === 0) delete m.parts;
                }
            }
        } catch (e) { /* ignore */ }
        // 通知栏点进来时静音该会话后续顶栏通知（和 B 逻辑一致）
        if (window.__muteNotifyNextOpen) {
            window.__muteNotifyNextOpen = false;
            (window.__mutedNotifyChats = window.__mutedNotifyChats || new Set()).add(id);
        } else if (window.__mutedNotifyChats && window.__mutedNotifyChats.has(id)) {
            window.__mutedNotifyChats.delete(id);
        }
        // 群聊里旧的“私聊小窗”记录并入群聊历史（与 B 一致，出错不影响进入）
        if (type === 'group' && chat.privateSessions && typeof migratePrivateSessionsToHistory === 'function') {
            try {
                migratePrivateSessionsToHistory(chat);
                const p = saveData();
                if (p && typeof p.catch === 'function') p.catch(function () { /* ignore */ });
            } catch (e) { /* ignore */ }
        }
        if (chat.unreadCount && chat.unreadCount > 0) {
            chat.unreadCount = 0;
            try {
                const p = saveData();
                if (p && typeof p.catch === 'function') p.catch(function () { /* ignore */ });
            } catch (e) { /* ignore */ }
            try { if (window.MieBadgeSync) window.MieBadgeSync.update(); } catch (e) { /* ignore */ }
        }
        chat.lastOpenedAt = Date.now();
        // 清掉 B 侧多选 / 编辑 / @ 待选的残留状态（有就清，没有就跳过）
        try { if (typeof exitChatMultiSelectMode === 'function') exitChatMultiSelectMode(); } catch (e) { /* ignore */ }
        try { if (typeof cancelMessageEdit === 'function') cancelMessageEdit(); } catch (e) { /* ignore */ }
        try { if (typeof hideMentionPicker === 'function') hideMentionPicker(); } catch (e) { /* ignore */ }
    }

    function openCChat(id, type) {
        const chat = chatOf(id, type);
        if (!chat) {
            if (typeof showToast === 'function') showToast('会话不存在');
            return;
        }
        // 先把聊天页切出来：清菜单/多选/引用/背景这些收尾步骤各自包一层，
        // 任何一步出错都不能挡住进入聊天页。
        try { cCloseMessageMenu(); } catch (e) { /* ignore */ }
        try { exitCMultiSelect(); } catch (e) { /* ignore */ }
        try { cClearQuote(); } catch (e) { /* ignore */ }
        const fromChatList = cPage === 'home' && cTab === 'chats' && appVisible()
            && !document.querySelector('#c-page.on');
        currentChatId = id;          // 全局变量（db.js 顶层 var），sendMessage 等都读它
        currentChatType = type;
        try { closeCPage(); } catch (e) { /* ignore */ }
        try { closeSheets(); } catch (e) { /* ignore */ }
        try { updateCHeader(); } catch (e) { /* ignore */ }
        showCPage('chat', fromChatList ? 'fwd' : '');
        try { if (window.ChatPat && typeof window.ChatPat.markSeen === 'function') window.ChatPat.markSeen(chat); } catch (e) { /* ignore */ }
        try { prepareCOpenChat(chat, id, type); } catch (e) { console.warn('[CMode] prepare chat failed:', e && e.message); }
        // 不再调用 B 的 openChatRoom：C 有自己的聊天页和渲染，B 每次进聊天都要整屏重画并挂一堆特效，
        // 在同步过来的长聊天/带壁纸角色上既慢又可能抛错或闪退，导致点了会话没反应或整页重载。
        try { applyCChatBg(); } catch (e) { /* ignore */ }
        try { applyCRoleBubbleFont(chat); } catch (e) { /* ignore */ }
        cOpenScroll = true;       // 进聊天先落到底部最新消息
        scheduleSync(true);
        try { if (window.CrabNursery && typeof window.CrabNursery.syncChatHint === 'function') window.CrabNursery.syncChatHint(); } catch (e) { /* ignore */ }
    }

    // ==================== 渲染（purr 的 bubble + render：整列表重建 + 保底滚动） ====================
    // 同一帧里可能被 showCPage / openCChat / B 的 addMessageBubble 连续触发多次，
    // 合并成一次 rAF 重绘，避免进聊天页时同一份消息连画两遍。
    let syncRaf = 0;
    let syncPendingForce = false;
    function scheduleSync(force) {
        if (force) syncPendingForce = true;
        if (syncRaf) return;
        syncRaf = requestAnimationFrame(() => {
            syncRaf = 0;
            const f = syncPendingForce;
            syncPendingForce = false;
            cSync(f);
        });
    }

    let lastSnap = '';
    // 微信模式也只先画最近 50 条，点顶部「加载更早的消息」再往前加，避免长聊天每次整页重画上千条
    const C_PAGE_SIZE = 50;
    let cPageFirst = 0;
    let cPageChatKey = '';
    let cKeepScroll = null;
    let cKeepAnchor = null;
    let cOpenScroll = false;

    let cNoticeChatKey = '';
    let cNoticeExpanded = false;
    let cNoticeSig = '';

    function cRenderGroupNotice(chat) {
        const box = document.getElementById('c-group-notice');
        if (!box) return;
        const key = (currentChatType || '') + ':' + ((chat && chat.id) || '');
        const noticeText = (chat && currentChatType === 'group') ? String(chat.notice || '').trim() : '';
        if (!chat || currentChatType !== 'group' || !chat.showNotice || !noticeText) {
            box.style.display = 'none';
            box.innerHTML = '';
            cNoticeSig = '';
            cNoticeExpanded = false;
            cNoticeChatKey = key;
            return;
        }
        if (cNoticeChatKey !== key) {
            cNoticeChatKey = key;
            cNoticeExpanded = false;
            cNoticeSig = '';
        }
        const sig = key + '|' + noticeText + '|' + (chat.noticeUnread ? '1' : '0') + '|' + (cNoticeExpanded ? '1' : '0');
        if (sig === cNoticeSig) {
            box.style.display = 'block';
            return;
        }
        cNoticeSig = sig;
        const preview = noticeText.replace(/\s+/g, ' ');
        box.style.display = 'block';
        box.classList.toggle('open', cNoticeExpanded);
        box.classList.toggle('has-unread', !!chat.noticeUnread);
        box.innerHTML =
            '<button type="button" class="c-gnotice-head" data-act="c-gnotice-toggle">' +
                '<span class="c-gnotice-dot"></span>' +
                '<span class="c-gnotice-label">群公告</span>' +
                '<span class="c-gnotice-preview">' + esc(preview) + '</span>' +
                '<svg class="c-gnotice-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>' +
            '</button>' +
            '<div class="c-gnotice-body">' + esc(noticeText) + '</div>';
    }

    function cToggleGroupNotice() {
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat || currentChatType !== 'group') return;
        if (!chat.showNotice || !String(chat.notice || '').trim()) return;
        cNoticeExpanded = !cNoticeExpanded;
        if (cNoticeExpanded && chat.noticeUnread) {
            chat.noticeUnread = false;
            try { saveData(); } catch (e) { /* ignore */ }
        }
        cRenderGroupNotice(chat);
    }

    function cLoadOlderPage() {
        const list = document.getElementById('c-list');
        if (!list || cPageFirst <= 0) return false;
        cKeepAnchor = null;
        cKeepScroll = { top: list.scrollTop, height: list.scrollHeight };
        cPageFirst = Math.max(0, cPageFirst - C_PAGE_SIZE);
        cSync(true);
        return true;
    }

    function cCaptureMessageAnchor(ids) {
        cKeepAnchor = null;
        const list = document.getElementById('c-list');
        if (!list) return;
        const removeSet = (ids instanceof Set) ? ids : new Set(ids || []);
        const areaRect = list.getBoundingClientRect();
        const rows = list.querySelectorAll('.c-row[data-mid]');
        for (let i = 0; i < rows.length; i++) {
            const el = rows[i];
            const id = el.dataset.mid;
            if (!id || removeSet.has(id)) continue;
            const r = el.getBoundingClientRect();
            if (r.bottom <= areaRect.top + 1) continue;
            cKeepAnchor = { id: id, offset: r.top - areaRect.top };
            return;
        }
    }

    function cSync(force) {
        const list = document.getElementById('c-list');
        if (!list || cPage !== 'chat' || !appVisible()) return;
        syncStickerBtn();
        const chat = chatOf(currentChatId, currentChatType);
        if (!chat) { list.innerHTML = ''; cRenderGroupNotice(null); return; }
        if (!chat.history) chat.history = [];
        cRenderGroupNotice(chat);

        const cTotal = chat.history.length;
        const cKey = chat.id + '|' + currentChatType;
        if (cKey !== cPageChatKey) {
            cPageChatKey = cKey;
            cPageFirst = Math.max(0, cTotal - C_PAGE_SIZE);
            cKeepScroll = null;
            cKeepAnchor = null;
        }
        if (cPageFirst > cTotal) cPageFirst = Math.max(0, cTotal - C_PAGE_SIZE);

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
        // 只统计当前窗口里的 50 条，避免每次 1.5s 轮询都把上万条历史 reduce 一遍
        const visibleMsgs = chat.history.slice(cPageFirst);
        const lastMsg = chat.history[chat.history.length - 1];
        let openedPk = 0;
        let pickedUpOrders = 0;
        for (let i = 0; i < visibleMsgs.length; i++) {
            const vm = visibleMsgs[i];
            if (vm && vm.type === 'red-packet' && vm.isRevealed) openedPk++;
            if (vm && vm.isPickedUp) pickedUpOrders++;
        }
        // 最近几条的撤回状态 / 内容长度也进快照：角色 2 秒后撤回时 id 不变，轮询也能及时重画
        let recentSig = '';
        for (let i = Math.max(0, chat.history.length - 8); i < chat.history.length; i++) {
            const m = chat.history[i];
            if (m) recentSig += (m.isWithdrawn ? 'w' : 'n') + String(m.content || '').length + 'g' + (m.genPhotoId || '') + ',';
        }
        const snap = chat.id + ':' + chat.history.length + ':' + (lastMsg ? lastMsg.id : '') + ':' + recentSig + ':' + readIds.size + ':' + openedPk + ':' + pickedUpOrders + ':' + cPageFirst + ':' + (chat.avatarMode || 'full');
        if (!force && snap === lastSnap) return;
        lastSnap = snap;

        const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
        let html = (cPageFirst > 0)
            ? '<button type="button" class="c-load-more">加载更早的消息</button>'
            : '';
        let lastT = 0;
        const cAvatarMode = chat.avatarMode || 'full';
        let cPrevAvKey = '';
        let cPrevAvTs = 0;
        visibleMsgs.forEach((msg) => {
            if (msg && msg.genPhotoId) cResolveGenPhoto(msg);
            const info = displayOf(msg, chat);
            if (info.who === 'hide' || (!info.text && !info.imgs && !info.stk && !info.pk && !info.tr && !info.voice && !info.song && !info.touch && !info.magic && !info.call && !info.note && !info.orderCard && !info.activity && !info.cardDeck && !info.cardDraw)) return;
            if (msg.timestamp - lastT > 5 * 60 * 1000 ||
                new Date(msg.timestamp).toDateString() !== new Date(lastT).toDateString()) {
                html += '<div class="c-time">' + esc(fmtTime(msg.timestamp)) + '</div>';
            }
            lastT = msg.timestamp;

            if (info.who === 'sys') {
                if (info.recall) {
                    const ro = info.recall;
                    const canOpen = ro.by !== 'me' && !!ro.original;
                    const isOpen = canOpen && cRecallOpen.has(msg.id);
                    html += '<div class="c-recall' + (canOpen ? ' can-open' : '') + (isOpen ? ' open' : '') + '" data-mid="' + esc(msg.id) + '">' +
                        (canOpen
                            ? '<button type="button" class="c-recall-t" aria-expanded="' + (isOpen ? 'true' : 'false') + '">' + esc(info.text) + '</button>'
                            : '<span class="c-recall-t">' + esc(info.text) + '</span>') +
                        (canOpen ? '<div class="c-recall-orig"><div class="c-recall-orig-in">' + cRichText(ro.original) + '</div></div>' : '') +
                        '</div>';
                } else {
                    html += '<div class="c-sys">' + esc(info.text) + '</div>';
                }
                return;
            }

            /* 角色思维链：微信（wechat）模式不显示（displayOf 已隐藏，这里兜底） */
            if (info.who === 'thought') {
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
            const isNurseryPet = !!info.nurseryPet;
            /* 头像显示模式：与 PHONE / Claude 模式同一套规则
               full 全部显示 / merge 连续消息只留第一条 / kkt 连续消息只留第一条且自己没有头像 / hidden 全部不显示 */
            const avKey = isNurseryPet ? ('nursery_pet:' + (msg.petId || ''))
                : (me ? 'user' : ('ai:' + (currentChatType === 'group' ? (msg.senderId || msg.senderName || '') : '')));
            const avContinuous = !!cPrevAvKey && cPrevAvKey === avKey && (Number(msg.timestamp) - cPrevAvTs) < 10 * 60 * 1000;
            cPrevAvKey = avKey;
            cPrevAvTs = Number(msg.timestamp) || 0;
            let avState = 'show';
            if (cAvatarMode === 'hidden' || (cAvatarMode === 'kkt' && me)) avState = 'none';
            else if (cAvatarMode !== 'full' && avContinuous) avState = 'ghost';
            let avUrl = '';
            let groupSender = null;
            if (!me && !isNurseryPet && currentChatType === 'group') {
                groupSender = (typeof window.findGroupMember === 'function')
                    ? window.findGroupMember(chat, msg.senderId, msg)
                    : ((chat.members || []).find(x => x.id === msg.senderId) || null);
            }
            if (isNurseryPet) {
                avUrl = info.nurseryPet.art || '';
                if (!avUrl && window.CrabNurseryCore && chat && chat.id) {
                    try {
                        const pet = window.CrabNurseryCore.getPet(chat.id);
                        if (pet) avUrl = ((window.CrabNurseryCore.stageInfo(pet, msg.timestamp || Date.now()).stage || {}).art) || '';
                    } catch (e) { /* ignore */ }
                }
            }
            else if (me) avUrl = (currentChatType === 'private') ? (chat.myAvatar || '') : ((chat.me && chat.me.avatar) || '');
            else avUrl = (currentChatType === 'private') ? (chat.avatar || '')
                : (groupSender ? (groupSender.avatar || '') : (msg.senderAvatar || ''));
            const avName = me
                ? ((currentChatType === 'private') ? ((chat.myRemarkName || chat.myName) || '我') : ((chat.me && chat.me.nickname) || '我'))
                : (isNurseryPet ? (info.nurseryPet.name || '小团子')
                    : ((currentChatType === 'group')
                        ? ((groupSender && (groupSender.groupNickname || groupSender.realName || groupSender.name)) || info.name || msg.senderName || displayName(chat) || '?')
                        : (displayName(chat) || '?')));
            // 微信模式不显示「已读」回执（消息气泡旁保持干净）
            const readMark = '';

            html += '<div class="c-row' + (me ? ' me' : '') + (isNurseryPet ? ' pn-chat-row' : '') + '" data-mid="' + esc(msg.id) + '">';
            const patAnimCls = (!me && window.__cPatAnim && window.__cPatAnim.mid === msg.id && Date.now() < window.__cPatAnim.until) ? ' c-pat-wobble' : '';
            if (avState !== 'none') {
                const avStyle = avState === 'ghost'
                    ? ' style="display:flex!important;visibility:hidden!important;opacity:0!important"'
                    : ' style="display:flex!important;visibility:visible!important;opacity:1!important"';
                html += '<div class="c-av' + (me ? ' me' : '') + (isNurseryPet ? ' pn-chat-av' : '') + patAnimCls + '"' + avStyle + '>' + (avUrl
                    ? '<img src="' + esc(avUrl) + '" alt="">'
                    : esc(avName.charAt(0))) + '</div>';
            }
            let body = '<div class="c-body' + (info.orderCard ? ' c-body-card' : '') + '">';
            if (!me && info.name) {
                body += '<div class="c-who">' + esc(info.name) + '</div>';
            }
            if (info.activity && window.GroupActivities) {
                body += '<div class="ga-wrap">' + window.GroupActivities.activityCardHtml(msg, chat) + '</div>';
            } else if (info.cardDeck && window.CardDraw && typeof window.CardDraw.deckMarkup === 'function') {
                body += '<div class="dc-draw-msg dc-deck-msg ' + (me ? 'sent' : 'received') + '">' + window.CardDraw.deckMarkup(info.cardDeck, me ? 'user' : 'assistant') + '</div>';
            } else if (info.cardDraw && window.CardDraw && typeof window.CardDraw.cardsMarkup === 'function') {
                body += '<div class="dc-draw-msg ' + (me ? 'sent' : 'received') + '">' + window.CardDraw.cardsMarkup(info.cardDraw, me ? 'user' : 'assistant') + '</div>';
            } else if (info.note) {
                const nst = (window.CrumplePaper && window.CrumplePaper.styles && window.CrumplePaper.styles[info.note.style]) || {};
                const nlabel = nst.label || '小纸条';
                body += '<div class="c-note-wrap"><button type="button" class="note-ball ' + (me ? 'sent' : 'received') + '" data-note-mid="' + esc(msg.id) + '" aria-label="打开小纸条" style="--nb-paper:' + esc(nst.paper || '#f7f4ea') + ';--nb-ink:' + esc(nst.ink || '#31405c') + ';">' +
                    '<span class="nb-face"><span class="nb-crease c1"></span><span class="nb-crease c2"></span><span class="nb-crease c3"></span><span class="nb-shine"></span></span>' +
                    '<span class="nb-label">' + esc(nlabel) + ' · 点开</span></button></div>';
            } else if (info.magic) {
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
            } else if (info.orderCard) {
                body += (window.ShopOrderCard ? window.ShopOrderCard.buildHTML(info.orderCard, { msg: msg, chat: chat, isSent: me }) : '');
            } else if (info.voice) {
                const dur = Math.max(1, Math.round(Number(info.voice.duration) || 1));
                const wd = Math.min(200, 80 + dur * 5);
                body += '<div class="c-bub voice" data-mid="' + esc(msg.id) + '" style="width:' + wd + 'px">' +
                    '<span class="vdur">' + esc(info.voice.duration) + '"</span>' +
                    '<span class="vic">' + IC.wavePlain + '</span></div>';
                const vt = String(info.voice.transcript || '').trim();
                if (vt) {
                    body += '<div class="c-vtxt' + (cVoiceTxtOpen.has(msg.id) ? ' on' : '') + '" data-vtxt="' + esc(msg.id) + '">' + cRichText(vt) + '</div>';
                }
            } else if (info.call) {
                body += '<div class="c-bub call" data-mid="' + esc(msg.id) + '">' +
                    '<span class="call-ic">' + IC.callCam + '</span>' +
                    '<span class="call-tx">通话时长 ' + esc(info.call.duration) + '</span></div>';
            } else if (info.stk) {
                body += '<div class="c-bub stk"><img src="' + esc(info.stk) + '" alt="表情包"></div>';
            } else if (info.imgs) {
                // 多张（≥3）用 chat-photo-stack 叠成一摞：可左右拨、展开/收起；1~2 张仍走原样平铺
                if (info.imgs.length >= 3 && typeof createPhotoStack === 'function') {
                    body += '<div class="c-photo-stack" data-mid="' + esc(msg.id) + '"></div>';
                } else {
                    info.imgs.forEach(u => { body += '<div class="c-bub img"><img src="' + esc(u) + '" loading="lazy" data-act="zoom" alt=""></div>'; });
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
            // 微信引用回复：气泡下方灰色引用条（发送者：被引用的那句话）
            const mqText = (msg.quote && msg.quote.content) ? String(msg.quote.content).replace(/\s+/g, ' ').trim() : '';
            if (mqText) {
                const mqName = cQuoteSenderName(msg, chat);
                body += '<div class="c-mquote">' + esc(mqName + '：' + mqText) + '</div>';
            }
            // 微信风翻译结果：紧跟在被翻译的气泡下面（深灰圆角卡片 + 译文 + 由微信提供翻译支持）
            const tr = cTrans.get(msg.id);
            if (tr && tr.open && info.text && !info.magic && !info.pk && !info.tr && !info.song && !info.voice && !info.call && !info.stk && !info.imgs && !info.touch && !info.orderCard) {
                body += '<div class="c-trans" data-trans="' + esc(msg.id) + '">' +
                    (tr.loading
                        ? '<div class="c-trans-txt c-trans-loading">翻译中…</div>'
                        : '<div class="c-trans-txt">' + esc(tr.text || '') + '</div>' +
                          '<div class="c-trans-src"><span class="c-trans-chk"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="m7.5 12.3 3 3 6-6.3" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>由微信提供翻译支持</div>') +
                    '</div>';
            }
            if (!me && window.MieMirrorTyping && typeof window.MieMirrorTyping.replayButtonHTML === 'function') {
                try { body += window.MieMirrorTyping.replayButtonHTML(chat, msg); } catch (e) { /* 忽略 */ }
            }
            body += '</div>';
            html += body;
            html += readMark;
            html += '</div>';
            /* 拒收规则与 PHONE 模式一致：我被 TA 拉黑时，我发的消息被拒收；
               我拉黑 TA 时，TA 的消息由 chat_ai 打 rejected 标记 */
            if (me && currentChatType === 'private' && chat.blockedByChar
                && (Number(msg.timestamp) || 0) >= (Number(chat.blockedByCharAt) || 0)) {
                msg.rejected = true;
            }
            if (msg.rejected) {
                const rejectTxt = me ? '消息已发出，但被对方拒收了' : ('你已把 ' + (displayName(chat) || 'TA') + ' 拉黑，这条消息被拒收');
                html += '<div class="c-reject">' + esc(rejectTxt) + '</div>';
            }
        });
        if (cCtxMenu) cCloseMessageMenu();
        list.innerHTML = html;
        // 加载更早：每次往前多放 50 条，并记住滚动锚点，别让人一下跳到最新消息
        const olderBtn = list.querySelector('.c-load-more');
        if (olderBtn) {
            olderBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                cLoadOlderPage();
            });
        }
        // 小纸条：点纸团 → 摊开真纸看字
        Array.prototype.slice.call(list.querySelectorAll('.note-ball[data-note-mid]')).forEach(function (el) {
            el.addEventListener('click', function (e) {
                e.stopPropagation();
                const mid = el.dataset.noteMid;
                const m = (chat.history || []).find(function (x) { return x.id === mid; });
                if (m && m.note && window.ChatNote && typeof window.ChatNote.openFromBubble === 'function') {
                    try { window.ChatNote.openFromBubble(m.note, el); } catch (err) { /* ignore */ }
                }
            });
        });
        // 多图折叠：把占位容器初始化成 chat-photo-stack；展开状态按消息 id 记住，列表重建后恢复
        if (typeof createPhotoStack === 'function') {
            Array.prototype.slice.call(list.querySelectorAll('.c-photo-stack')).forEach(function (host) {
                const mid = host.dataset.mid;
                const msg = visibleMsgs.find(function (m) { return m.id === mid; });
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
            visibleMsgs.forEach((msg) => {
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
        if (cMultiMode) cApplyMultiState(list);
        if (cOpenScroll) {
            cOpenScroll = false;
            cKeepScroll = null;
            cKeepAnchor = null;
            list.scrollTop = list.scrollHeight;
        } else if (cKeepScroll) {
            const keep = cKeepScroll;
            cKeepScroll = null;
            list.scrollTop = keep.top + Math.max(0, list.scrollHeight - keep.height);
        } else if (cKeepAnchor) {
            const keep = cKeepAnchor;
            cKeepAnchor = null;
            const rows = list.querySelectorAll('.c-row[data-mid]');
            let target = null;
            for (let i = 0; i < rows.length; i++) {
                if (rows[i].dataset.mid === keep.id) { target = rows[i]; break; }
            }
            if (target) {
                const delta = (target.getBoundingClientRect().top - list.getBoundingClientRect().top) - keep.offset;
                list.scrollTop += delta;
            } else if (atBottom) {
                list.scrollTop = list.scrollHeight;
            }
        } else if (atBottom) list.scrollTop = list.scrollHeight;
    }

    // ==================== 输入中提示 ====================
    // 微信模式：不在输入栏上方显示文字，而是把顶栏角色名换成「对方正在输入中...」
    let typingTimer = null;
    function showTyping() {
        cTypingActive = true;
        const s = document.getElementById('c-state');
        if (s) s.textContent = '';
        const chat = chatOf(currentChatId, currentChatType);
        if (chat) cApplyHeaderName(chat);
        if (!cMultiMode) document.title = '对方正在输入中...';
        clearTimeout(typingTimer);
        typingTimer = setTimeout(hideTyping, 90000);
    }
    function hideTyping() {
        const was = cTypingActive;
        cTypingActive = false;
        const s = document.getElementById('c-state');
        if (s) s.textContent = '';
        clearTimeout(typingTimer);
        if (was) {
            const chat = chatOf(currentChatId, currentChatType);
            if (chat) {
                cApplyHeaderName(chat);
                document.title = displayName(chat) || 'mie';
            }
        }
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
            cClearQuote();
        } catch (e) {
            console.error('[CMode] send failed:', e);
        }
    }

    // ==================== 触发回复（手动：与 B 的「获取回复」按钮同一链路） ====================
    // 拍一拍头像晃动：双击角色头像时头像往左歪再往右歪，晃一下（仿微信）
    function cPatAnimateAvatar(row, av) {
        const mid = (row && row.dataset && row.dataset.mid) || '';
        const until = Date.now() + 650;
        window.__cPatAnim = { mid: mid, until: until };
        const restart = function (el) {
            if (!el) return;
            el.classList.remove('c-pat-wobble');
            void el.offsetWidth;
            el.classList.add('c-pat-wobble');
        };
        restart(av);
        setTimeout(function () {
            if (window.__cPatAnim && window.__cPatAnim.until === until) window.__cPatAnim = null;
            try {
                const list = document.getElementById('c-list');
                if (list) list.querySelectorAll('.c-av.c-pat-wobble').forEach(function (el) { el.classList.remove('c-pat-wobble'); });
            } catch (e) { /* ignore */ }
        }, 700);
    }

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
            const _relGid = currentChatId;
            const _relIsGroup = currentChatType === 'group';
            const _replyPromise = getAiReply(currentChatId, currentChatType, false);
            if (_relIsGroup && typeof window.noteGroupReplyTriggerClick === 'function') {
                window.noteGroupReplyTriggerClick(_relGid, _replyPromise);
            }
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
        const bal0 = cChangeBal();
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
            balance = cChangeBal();
        } else {
            amount = msg.pool.splice(Math.floor(Math.random() * msg.pool.length), 1)[0];
            if (!msg.distributions) msg.distributions = {};
            msg.distributions['user_me'] = amount;
            msg.isRevealed = true;
            openedNow = true;
            if (window.Wallet && Wallet.income) {
                Wallet.income(amount, { type: 'redpacket_in', title: '收到红包', subtitle: `来自 ${chatName} 的红包` });
            }
            balance = cChangeBal();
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
                // C 模式整个界面由 C 覆盖层负责：所有“打开聊天”统一走 C 自己的轻量入口，
                // 不执行 B 的整屏渲染，避免从 PHONE 同步来的长聊天点会话无反应/卡死/闪退。
                if (document.body.classList.contains('c-mode')) {
                    try {
                        openCChat(chatId, type);
                    } catch (e) {
                        console.warn('[CMode] openChatRoom failed:', e && e.message);
                        try { if (typeof showToast === 'function') showToast('打开聊天失败，请重试'); } catch (_) { /* ignore */ }
                    }
                    return;
                }
                try { sanitizeHistory(chatOf(chatId, type)); } catch (e) { /* ignore */ }
                const r = _open.apply(this, arguments);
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
        isEnabled, setMode, init, openCHome, prepareHome: prepareCHomeUnder, showCPage, setCTab, cTrigger, hideTyping, refreshChat: () => scheduleSync(true),
        get cTheme() { return cTheme(); },
        setCTheme,
        get currentChatId() { return currentChatId; },
        refreshStickerPanel() { if (sheetCur === 'em') buildEmSheet(); },
        // null = C 界面没开，未读归 B 管；true/false = 用户此刻是否正盯着这个对话
        isViewingChat(id) {
            if (!isEnabled()) return null;
            return cPage === 'chat' && currentChatId === id && appVisible();
        },
    };
})();
