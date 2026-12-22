// --- 拍一拍（js/modules/chat_pat.js） ---
// 仅 WECHAT（C）模式生效：双击角色头像拍一拍；角色可以回拍，也可以按聊天气氛改自己被拍时的后缀。
// 数据：chat.patSuffix = 角色被拍时的后缀（“我拍了拍TA___”）；chat.myPatSuffix = 我被拍时的后缀（角色设置里改）。
(function () {
    'use strict';
    const MAX_LEN = 16;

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
        return String(s == null ? '' : s).replace(/[\[\]\r\n]/g, '').trim().slice(0, MAX_LEN);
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
    // AI 提示词：告诉角色可以回拍、可以改自己的拍一拍后缀
    function buildPromptSection(chat, chatType) {
        if (!isOn() || chatType !== 'private' || !chat) return '';
        const nm = nameOf(chat);
        const mine = taSuffix(chat);
        const theirs = mySuffix(chat);
        return '\n\n【拍一拍】\n' +
            '- 对方可以双击你的头像拍一拍你。\n' +
            '- 你想拍一拍对方时，在回复里写一个 [拍一拍]，会显示成“' + nm + '拍了拍我' + theirs + '”。\n' +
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
            const n = Math.min(3, (text.match(/\[拍一拍\]/g) || []).length);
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

    window.ChatPat = {
        isOn: isOn,
        lineText: lineText,
        patByMe: patByMe,
        buildPromptSection: buildPromptSection,
        onReplyItem: onReplyItem
    };
})();