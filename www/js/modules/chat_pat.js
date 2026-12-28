// --- 拍一拍（js/modules/chat_pat.js） ---
// 仅 WECHAT（C）模式生效：双击角色头像拍一拍；角色可以回拍，也可以按聊天气氛改自己被拍时的后缀。
// 数据：chat.patSuffix = 角色被拍时的后缀（“我拍了拍TA___”）；chat.myPatSuffix = 我被拍时的后缀（角色设置里改）。
(function () {
    'use strict';
    const MAX_LEN = 16;
    // 很久没聊天时角色主动拍一拍：默认 3 天；触发后拍一拍本身会成为最新消息，所以不会重复刷屏，也不另设冷却。
    const INACTIVE_PAT_MS = 3 * 24 * 60 * 60 * 1000;

    function isOn() {
        try {
            if (window.CMode && typeof window.CMode.isEnabled === 'function') return !!window.CMode.isEnabled();
            return localStorage.getItem('mie_ui_mode') === 'c';
        } catch (e) { return false; }
    }
    function nameOf(chat) {
        return (chat && (chat.remarkName || chat.name || chat.realName)) || 'TA';
    }
    function cleanSuffix(s) {
        return String(s == null ? '' : s).replace(/[\r\n]/g, '').trim().slice(0, 40);
    }
    function taSuffix(chat) { return cleanSuffix(chat && chat.patSuffix); }
    function mySuffix(chat) { return cleanSuffix(chat && chat.myPatSuffix); }
    // 拍一拍显示的整行文字
    function lineText(by, chat) {
        const nm = nameOf(chat);
        return by === 'me' ? ('我拍了拍' + nm + taSuffix(chat)) : (nm + '拍了拍我' + mySuffix(chat));
    }
    function pushPat(chat, by, suffix) {
        if (!chat) return null;
        if (!Array.isArray(chat.history)) chat.history = [];
        const msg = {
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            role: by === 'me' ? 'user' : 'assistant',
            content: '[system-display:' + lineText(by, chat) + ']',
            timestamp: Date.now(),
            isContextDisabled: true,
            pat: { by: by, suffix: suffix == null ? '' : suffix }
        };
        chat.history.push(msg);
        return msg;
    }
    // 我双击角色头像 → 拍一拍角色（顺手告诉 AI 被拍了，让它回拍/回话）
    function patByMe(chat) {
        if (!chat) return null;
        const sfx = taSuffix(chat);
        const msg = pushPat(chat, 'me', sfx);
        const hint = '【拍一拍】对方刚刚拍了拍你（显示为“' + lineText('me', chat) + '”）。' +
            '你可以自然回应；想回拍就在回复里加 [拍一拍]，想改自己被拍时的后缀就加 [拍一拍后缀:xxx]。';
        chat.pendingTriggerInject = (chat.pendingTriggerInject || []).concat(hint);
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        return msg;
    }
    // AI 提示词：按真实微信拍一拍的轻互动语义
    function buildPromptSection(chat, chatType) {
        if (!isOn() || chatType !== 'private' || !chat) return '';
        const nm = nameOf(chat);
        const mine = taSuffix(chat);
        const theirs = mySuffix(chat);
        return '\n\n【拍一拍】\n' +
            '- 拍一拍是微信里很轻的互动，像现实里拍肩膀、碰胳膊：不弹通知、不刷屏。\n' +
            '- 适合拍一拍的情境：很久没聊天时轻轻拍对方一下，提醒对方、叫对方来找你；想找对方但不想正式开场，先拍一下探探路；怕打扰对方或不想刷屏时，拍一下当留言。\n' +
            '- 对方双击你的头像拍了拍你时，你可以回拍一下，也可以正常接话，不用强制回拍。\n' +
            '- 你想拍对方时，在回复里写一个 [拍一拍]，会显示成“' + nm + '拍了拍我' + theirs + '”。不用等冷却，想拍就拍；按上面的情境自然使用，不要每句都硬加。\n' +
            '- 你可以根据聊天内容/气氛随时改自己被拍时的后缀：在回复里写 [拍一拍后缀:xxx]（xxx 不超过 12 个字，不带标点），对方拍你时就会显示成“我拍了拍' + nm + 'xxx”。你现在的后缀是“' + (mine || '无') + '”。\n' +
            '- 这些方括号标记只是动作指令，对方看不到，不要解释、不要复述。';
    }
    // 处理 AI 回复里的 [拍一拍] / [拍一拍后缀:xxx]；返回 true 表示这条回复已经被动作吃光，不用再显示气泡
    function onReplyItem(item, chat, chatId, chatType) {
        if (!item || typeof item.content !== 'string' || !chat) return false;
        if (!isOn()) return false;
        let text = item.content;
        let touched = false;
        text = text.replace(/\[拍一拍后缀[:：]\s*([^\[\]]{0,20})\]/g, function (_, s) {
            touched = true;
            chat.patSuffix = cleanSuffix(s);
            return '';
        });
        if (/\[拍一拍\]/.test(text)) {
            const n = (text.match(/\[拍一拍\]/g) || []).length;
            text = text.replace(/\[拍一拍\]/g, '');
            touched = true;
            const sfx = mySuffix(chat);
            for (let i = 0; i < n; i++) pushPat(chat, 'ta', sfx);
        }
        if (!touched) return false;
        item.content = text.replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
        try { if (typeof saveData === 'function') saveData(); } catch (e) { /* ignore */ }
        try { if (typeof window.renderMessages === 'function') window.renderMessages(false, false); } catch (e) { /* ignore */ }
        return !item.content;
    }

    // 很久没聊天：角色主动拍一拍，提醒对方、叫对方来找自己
    async function checkInactivePat() {
        if (!isOn()) return 0;
        const list = (window.db && Array.isArray(window.db.characters)) ? window.db.characters : [];
        if (!list.length) return 0;
        const now = Date.now();
        let count = 0;
        for (let i = 0; i < list.length; i++) {
            const chat = list[i];
            if (!chat || chat.isGroup || chat.type === 'group') continue;
            if (chat.blockedByMe || chat.blockedByChar) continue;
            if (!Array.isArray(chat.history) || !chat.history.length) continue;
            let last = null;
            for (let j = chat.history.length - 1; j >= 0; j--) {
                const m = chat.history[j];
                if (m && Number(m.timestamp)) { last = m; break; }
            }
            if (!last) continue;
            const lastTs = Number(last.timestamp) || 0;
            if (!lastTs || now - lastTs < INACTIVE_PAT_MS) continue;
            // 至少得真正聊过，不是只有空记录/系统提示
            const hasRealChat = chat.history.some(function (m) {
                return m && (m.role === 'user' || m.role === 'assistant') && !m.pat;
            });
            if (!hasRealChat) continue;
            pushPat(chat, 'ta', mySuffix(chat));
            chat.pendingTriggerInject = (chat.pendingTriggerInject || []).concat(
                '【拍一拍】你刚刚主动拍了拍对方（显示为“' + lineText('ta', chat) + '”），没有别的消息；如果对方回应，就自然接着聊。'
            );
            count++;
        }
        if (!count) return 0;
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { /* ignore */ }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
        try {
            if (window.CMode && typeof window.CMode.isEnabled === 'function' && window.CMode.isEnabled()
                && typeof window.CMode.refreshChat === 'function') window.CMode.refreshChat();
        } catch (e) { /* ignore */ }
        return count;
    }

    // ===== 拍一拍后缀里的「炸弹 / 便便」表情：整屏特效（仿微信） =====
    const fxSeen = new Set();
    function fxKind(suffix) {
        const s = String(suffix == null ? '' : suffix);
        if (/\[炸弹\]|💣/.test(s)) return 'bomb';
        if (/\[便便\]|\[大便\]|💩/.test(s)) return 'poop';
        return '';
    }
    function emojiFile(name, fallback) {
        try {
            if (window.WxEmoji && Array.isArray(window.WxEmoji.EMOJIS)) {
                const e = window.WxEmoji.EMOJIS.find(x => x.n === name);
                if (e && e.f) return e.f;
            }
        } catch (e) { /* ignore */ }
        return fallback;
    }
    function markSeen(chat) {
        if (!chat || !Array.isArray(chat.history)) return;
        chat.history.forEach(m => { if (m && m.pat && m.id) fxSeen.add(m.id); });
    }
    // 渲染到某条拍一拍消息时调用：没播过的才播（每条消息只播一次）
    function onRender(msg) {
        if (!msg || !msg.pat || !msg.id || fxSeen.has(msg.id)) return;
        fxSeen.add(msg.id);
        const kind = fxKind(msg.pat.suffix);
        if (!kind) return;
        setTimeout(function () { playFx(kind); }, 30);
    }
    function playFx(kind) {
        const host = document.getElementById('c-app');
        if (!host) return;
        host.querySelectorAll('.c-patfx').forEach(n => n.remove());
        const box = document.createElement('div');
        box.className = 'c-patfx ' + kind;
        if (kind === 'bomb') {
            let sparks = '';
            for (let i = 0; i < 16; i++) {
                const a = i * 22.5 + (i % 2 ? 9 : -7);
                const d = 118 + (i % 3) * 36;
                sparks += '<i class="pf-spark" style="--a:' + a + 'deg;--d:' + d + 'px"></i>';
            }
            let smoke = '';
            for (let i = 0; i < 6; i++) smoke += '<i class="pf-smoke" style="--a:' + (i * 60 + 20) + 'deg"></i>';
            box.innerHTML = '<div class="pf-flash"></div><div class="pf-ring"></div><div class="pf-ring r2"></div>' +
                '<div class="pf-bomb"><img src="' + emojiFile('炸弹', 'assets/wxemoji/104.png') + '" alt=""></div>' +
                sparks + smoke;
            // 整个聊天列表跟着震一下
            const list = document.getElementById('c-list');
            if (list) {
                list.classList.remove('pf-shake');
                void list.offsetWidth;
                list.classList.add('pf-shake');
                setTimeout(function () { list.classList.remove('pf-shake'); }, 950);
            }
        } else {
            const blobs = [[-54, -4, 26], [46, 0, 30], [0, -22, 36], [-26, 22, 24], [28, 24, 22], [-76, 24, 17], [74, 22, 17], [6, 40, 19], [-40, -30, 15], [50, -30, 15]];
            let splat = '';
            blobs.forEach(b => { splat += '<i class="pf-blob" style="--x:' + b[0] + 'px;--y:' + b[1] + 'px;--s:' + b[2] + 'px"></i>'; });
            box.innerHTML = '<div class="pf-splat">' + splat + '</div>' +
                '<div class="pf-poop"><img src="' + emojiFile('便便', 'assets/wxemoji/105.png') + '" alt=""></div>';
            const list = document.getElementById('c-list');
            if (list) {
                list.classList.remove('pf-shake');
                void list.offsetWidth;
                list.classList.add('pf-shake');
                setTimeout(function () { list.classList.remove('pf-shake'); }, 950);
            }
        }
        host.appendChild(box);
        setTimeout(function () { try { box.remove(); } catch (e) { /* ignore */ } }, kind === 'bomb' ? 1750 : 1900);
    }

    window.ChatPat = {
        isOn: isOn,
        lineText: lineText,
        patByMe: patByMe,
        buildPromptSection: buildPromptSection,
        onReplyItem: onReplyItem,
        checkInactivePat: checkInactivePat,
        INACTIVE_PAT_MS: INACTIVE_PAT_MS,
        markSeen: markSeen,
        onRender: onRender,
        fxKind: fxKind,
        playFx: playFx
    };
})();