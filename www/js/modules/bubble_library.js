/* ════════════════════════════════════════════════════════
   气泡库 · 图片气泡主题（内置 + 用户导入）
   ─────────────────────────────────────────────
   · 内置主题来自 .ktheme 主题包提取；用户可在全屏气泡库页
     导入 .ktheme / 成对 PNG，自主删除、搜索、选用
   · 九宫格 border-image 拉伸：切角区不变形，肚皮随文字拉伸
   · 全屏页两种用法：
       openBubbleLibraryOverlay({ current, onPick })  选择模式
       美化 App → 气泡库 → 管理与全局默认
   ════════════════════════════════════════════════════════ */

const BUBBLE_LIBRARY = [
    {
        id: 'pochacco',
        name: '帕恰狗',
        send: 'img/bubbles/pochacco-send.png',
        receive: 'img/bubbles/pochacco-receive.png',
        /* 九宫格切片（源图 126x100 @2x）：左右切角包住耳朵和眼睛，上56 包住整张脸，下18 是肚皮；
           显示宽度 ×1.3 放大，让小狗脸更清晰可爱 */
        sendSlice: '56 26 18 48',
        sendWidth: '36px 17px 12px 31px',
        receiveSlice: '56 45 18 27',
        receiveWidth: '36px 30px 12px 17px',
        textColor: '#333333'
    }
];

/* ── 用户气泡库（存 db.userBubbleThemes）────────────── */
function getUserBubbleThemes() {
    if (typeof db === 'undefined') return [];
    if (!Array.isArray(db.userBubbleThemes)) db.userBubbleThemes = [];
    return db.userBubbleThemes;
}
function getAllBubbleThemes() {
    return BUBBLE_LIBRARY.concat(getUserBubbleThemes());
}
function isUserBubbleTheme(id) {
    return getUserBubbleThemes().some(t => t.id === id);
}
function getBubbleTheme(id) {
    if (!id) return null;
    return getAllBubbleThemes().find(t => t.id === id) || null;
}
/* 聊天生效主题：聊天自带选择 > 全局默认 */
function getEffectiveBubbleTheme(chat) {
    if (!chat) return null;
    const own = getBubbleTheme(chat.bubbleThemeId);
    if (own) return own;
    if (typeof db !== 'undefined' && db.defaultBubbleThemeId) return getBubbleTheme(db.defaultBubbleThemeId);
    return null;
}

/* 气泡库基础样式（选择卡片），只注入一次 */
(function _injectBubbleLibBaseStyle() {
    if (document.getElementById('bubble-lib-base-style')) return;
    const st = document.createElement('style');
    st.id = 'bubble-lib-base-style';
    st.textContent = `
        .bubble-lib-row { display: flex; gap: 10px; overflow-x: auto; padding: 4px 2px 8px; -webkit-overflow-scrolling: touch; }
        .bubble-lib-card { flex: none; width: 108px; border: 2px solid transparent; border-radius: 12px; padding: 8px 6px 6px; text-align: center; cursor: pointer; background: rgba(0,0,0,0.03); transition: border-color .15s, background .15s; }
        .bubble-lib-card.selected { border-color: var(--primary-color, #ff6b9d); background: rgba(255,107,157,0.08); }
        .bubble-lib-sample-box { height: 64px; display: flex; align-items: center; justify-content: center; margin-bottom: 6px; }
        .bubble-lib-sample { display: inline-block; max-width: 100%; font-size: calc(12px * var(--app-font-scale, 1)); line-height: 1.4; word-break: keep-all; white-space: nowrap; }
        .bubble-lib-sample.is-default { background: #fff; border: 1px solid #e5e5e5; border-radius: 14px; padding: 7px 12px; color: #333; }
        .bubble-lib-sample.is-default::after { content: ''; }
        .bubble-lib-name { font-size: calc(12px * var(--app-font-scale, 1)); color: #666; }
        .bubble-lib-card.selected .bubble-lib-name { color: var(--primary-color, #ff6b9d); font-weight: 600; }
    `;
    document.head.appendChild(st);
})();

/* 渲染气泡库选择卡片到指定容器（旧版横排，保留兼容）
   containerId: 容器元素 id
   selectedId:  当前选中的主题 id（'' = 不使用）
   onPick:      点选回调 (themeId) => void  */
function renderBubbleLibraryPicker(containerId, selectedId, onPick) {
    const box = document.getElementById(containerId);
    if (!box) return;
    box.innerHTML = '';
    box.dataset.sel = selectedId || '';

    const mkCard = (id, name, sampleHTML) => {
        const card = document.createElement('div');
        card.className = 'bubble-lib-card' + ((selectedId || '') === id ? ' selected' : '');
        card.dataset.themeId = id;
        const sampleBox = document.createElement('div');
        sampleBox.className = 'bubble-lib-sample-box';
        sampleBox.innerHTML = sampleHTML;
        const nameEl = document.createElement('div');
        nameEl.className = 'bubble-lib-name';
        nameEl.textContent = name;
        card.appendChild(sampleBox);
        card.appendChild(nameEl);
        card.addEventListener('click', () => {
            box.querySelectorAll('.bubble-lib-card').forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');
            box.dataset.sel = id;
            if (typeof onPick === 'function') onPick(id);
        });
        return card;
    };

    const mkImageSample = (imgPath, slice, width, textColor) => {
        /* 预览用缩小版边框：真实 border-width 直接放小卡片会把内容区挤到文字竖排 */
        const w = _scaleWidthStr(width, 0.62);
        return `<span class="bubble-lib-sample" style="border-style:solid;border-color:transparent;border-width:${w};border-image-source:url('${imgPath}');border-image-slice:${slice} fill;border-image-repeat:stretch;color:${textColor};">你好呀</span>`;
    };

    box.appendChild(mkCard('', '默认气泡', '<span class="bubble-lib-sample is-default">你好呀</span>'));
    getAllBubbleThemes().forEach(t => {
        box.appendChild(mkCard(t.id, t.name, mkImageSample(t.receive, t.receiveSlice, t.receiveWidth, t.textColor)));
    });
}

/* 把选中主题的气泡样式注入页面（清掉旧注入，未选中时不注入）
   同时作用于 B 模式（.message-bubble）和 A 模式（#a-app .a-bubble / .a-gu） */
/* 气泡整体缩放（% → 0.5~1.5 倍）：只缩放气泡边框/内边距，聊天文字字号不变 */
function _bubbleScaleOf(theme) {
    const s = Number(theme && theme.bubbleScale);
    return Number.isFinite(s) && s > 0 ? Math.max(0.5, Math.min(1.5, s / 100)) : 1;
}
/* 气泡位置偏移上限（创建页滑杆按整页动态限位，这里只防历史异常数据） */
const _BL_BUBBLE_POS_LIMIT = 1200;
function _blClampBubbleOffset(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.max(-_BL_BUBBLE_POS_LIMIT, Math.min(_BL_BUBBLE_POS_LIMIT, Math.round(n)));
}
function _bubbleScaleWidthStr(str, k) {
    return String(str || '').trim().split(/\s+/).map(v => {
        const n = parseFloat(v);
        return (Number.isFinite(n) ? +(n * k).toFixed(1) : 0) + 'px';
    }).join(' ');
}
function _bubbleSendWidth(theme) { return _bubbleScaleWidthStr(theme && theme.sendWidth, _bubbleScaleOf(theme)); }
function _bubbleRecvWidth(theme) { return _bubbleScaleWidthStr(theme && theme.receiveWidth, _bubbleScaleOf(theme)); }
/* 左侧整块造型（如蘑菇伞盖）单独拆出来做定比浮层：贴着对应边框外沿、高度按原图比例跟着宽度走，不随气泡高度拉伸 */
function _bubbleCapBox(theme, recv) {
    if (!theme || !theme.sendCap || !(Number(theme.capW) > 0) || !(Number(theme.capH) > 0)) return null;
    const parts = String(recv ? _bubbleRecvWidth(theme) : _bubbleSendWidth(theme)).trim().split(/\s+/).map(v => parseFloat(v) || 0);
    if (parts.length !== 4) return null;
    const edge = recv ? parts[1] : parts[3];
    const top = parts[0];
    const h = Math.round(edge * Number(theme.capH) / Number(theme.capW) * 10) / 10;
    if (!(edge > 0) || !(h > 0)) return null;
    return { edge: +edge.toFixed(1), top: +top.toFixed(1), w: +edge.toFixed(1), h, url: theme.sendCap };
}
function _bubbleCapCss(theme, sentSelector, recvSelector) {
    const s = _bubbleCapBox(theme, false), r = _bubbleCapBox(theme, true);
    if (!s || !r) return '';
    const base = `content:'';position:absolute;background-repeat:no-repeat;background-size:100% 100%;pointer-events:none;z-index:2;`;
    return `
${sentSelector}::before { ${base} left: -${s.edge}px; top: -${s.top}px; width: ${s.w}px; height: ${s.h}px; background-image: url("${s.url}"); }
${recvSelector}::before { ${base} right: -${r.edge}px; top: -${r.top}px; width: ${r.w}px; height: ${r.h}px; background-image: url("${r.url}"); transform: scaleX(-1); }
`;
}

/* 文字位置：优先数值 textPad {t,r,b,l}（创建页可调）；否则回退九宫格 textPos；
   跟着「气泡大小」一起等比缩放，保证放大/缩小时文字在气泡里的相对位置不变 */
function _bubbleTextPadRaw(theme) {
    const p = theme && theme.textPad;
    if (p && typeof p === 'object') {
        const n = v => Math.max(0, Math.round(Number(v) || 0));
        return { t: n(p.t), r: n(p.r), b: n(p.b), l: n(p.l) };
    }
    const parts = String((theme && theme.textPos) || 'center-center').split('-');
    const v = parts[0] || 'center', h = parts[1] || 'center';
    return {
        t: v === 'bottom' ? 12 : 2,
        r: h === 'left' ? 16 : 4,
        b: v === 'top' ? 14 : 4,
        l: h === 'right' ? 14 : 4
    };
}
function _bubbleTextPosPad(theme) {
    const k = _bubbleScaleOf(theme);
    const p = _bubbleTextPadRaw(theme);
    const sc = v => Math.round(v * k * 10) / 10;
    return `${sc(p.t)}px ${sc(p.r)}px ${sc(p.b)}px ${sc(p.l)}px`;
}
/* 角色侧底图水平镜像，左右内边距跟着镜像互换，这样拉伸切线变化时两边文字都不会跟着跑 */
function _bubbleTextPosPadRecv(theme) {
    const k = _bubbleScaleOf(theme);
    const p = _bubbleTextPadRaw(theme);
    const sc = v => Math.round(v * k * 10) / 10;
    return `${sc(p.t)}px ${sc(p.l)}px ${sc(p.b)}px ${sc(p.r)}px`;
}
/* 负数文字位置（左/上）：padding 无法为负，钳到 0 后用 translate 把内容推到内容框左上角；
   右/下为负只是去掉内侧留白，不再反过来影响文字起点 */
function _bubbleTextPosShiftFor(theme, recv) {
    const p = theme && theme.textPad;
    if (!p || typeof p !== 'object') return '';
    const k = _bubbleScaleOf(theme);
    const num = v => Math.round(Number(v) || 0);
    const x = (recv ? num(p.r) : num(p.l)) < 0 ? (recv ? num(p.r) : num(p.l)) : 0;
    const y = num(p.t) < 0 ? num(p.t) : 0;
    if (!x && !y) return '';
    const rx = Math.round(x * k * 10) / 10, ry = Math.round(y * k * 10) / 10;
    return `translate(${rx}px, ${ry}px)`;
}
function _bubbleTextPosShift(theme) {
    return _bubbleTextPosShiftFor(theme, false);
}

/* 互斥规则：某个模式开了「自定义气泡样式」，该模式就不再套气泡库（关掉自定义气泡样式才能用气泡库） */
function chatBubbleThemeModes(chat) {
    return {
        b: !!chat && !chat.useCustomBubbleCss,
        a: !!chat && !chat.aUseCustomBubbleCss
    };
}

function applyBubbleThemeStyle(chatId, themeId, opts) {
    opts = opts || {};
    document.querySelectorAll('style[id^="bubble-theme-for-"]').forEach(el => el.remove());
    const theme = getBubbleTheme(themeId);
    if (!theme || !chatId) return;

    /* 九宫格左右边框会吃掉内容宽度：短消息（如"111"）会被挤到一字一行。
       全局是 border-box，min-width 要连边框和内边距一起算，保证内容区至少能横排 ~3.4 个字 */
    const _w = (s) => String(s || '').trim().split(/\s+/).map(v => parseFloat(v) || 0);
    const _lr = (arr) => (arr[1] || 0) + (arr[3] || 0);
    const pad = _bubbleTextPosPad(theme);
    const recvPad = _bubbleTextPosPadRecv(theme);
    const sendW = _bubbleSendWidth(theme);
    const recvW = _bubbleRecvWidth(theme);
    const _pv = _w(pad);
    const padLR = (_pv[1] || 0) + (_pv[3] || 0);
    const sendBase = Math.ceil(_lr(_w(sendW)) + padLR);
    const recvBase = Math.ceil(_lr(_w(recvW)) + padLR);
    /* 拉伸区域模型：气泡宽度随文字长短变化，不再用 aspect-ratio 锁原图宽高比；头像始终按聊天页默认位置固定 */
    const bubbleX = _blClampBubbleOffset(theme.bubbleX);
    const bubbleY = _blClampBubbleOffset(theme.bubbleY);
    const shift = _bubbleTextPosShift(theme);
    const recvShift = _bubbleTextPosShiftFor(theme, true);
    const shiftCss = shift ? `display:inline-block; transform:${shift};` : '';
    const recvShiftRule = (shift || recvShift)
        ? `.message-bubble.received .bubble-content { transform: ${recvShift || 'none'}; ${recvShift ? 'display:inline-block;' : ''} }`
        : '';

    const st = document.createElement('style');
    st.id = 'bubble-theme-for-' + chatId;
    let css = '';
    /* 纯 CSS 气泡（没存图片）：不覆盖气泡外观，外观全靠下面的 customCss */
    const hasImg = !!(theme.send || theme.receive);
    /* 左右两边可各自有文字色（旧气泡只有统一 textColor 时回退） */
    const sendColor = theme.sendTextColor || theme.textColor || '#333333';
    const recvColor = theme.receiveTextColor || theme.textColor || '#333333';
    /* B 模式（自定义气泡样式开着时跳过，互斥） */
    if (hasImg && !opts.skipB) {
        if (theme.layerV4 && theme.layer) {
            css += `\n/* 气泡库主题（分层）：${theme.name} */\n` + _blLayerCss(theme, '.message-bubble', false);
        } else {
        css += `
/* 气泡库主题：${theme.name} */
.message-bubble {
    background: transparent !important;
    background-image: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    border-style: solid;
    border-color: transparent;
    border-image-repeat: stretch;
    padding: ${pad} !important;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.13));
}
.message-bubble.sent {
    border-image-source: url("${theme.send}");
    border-image-slice: ${theme.sendSlice} fill;
    border-width: ${sendW};
    color: ${sendColor} !important;
}
.message-bubble.received {
    border-image-source: url("${theme.receive}");
    border-image-slice: ${theme.receiveSlice} fill;
    border-width: ${recvW};
    padding: ${recvPad} !important;
    color: ${recvColor} !important;
}
.message-bubble.sent, .message-bubble.received { left: ${bubbleX}px; top: ${bubbleY}px; }
.message-bubble .bubble-content { color: ${recvColor} !important; text-shadow: none !important; ${shiftCss} }
${recvShiftRule}
.message-bubble.sent .bubble-content { color: ${sendColor} !important; }
`;
        css += _bubbleCapCss(theme, '.message-bubble.sent', '.message-bubble.received');
        }
    }
    /* A 模式（自定义气泡样式开着时跳过，互斥） */
    if (hasImg && !opts.skipA) {
        css += `
#a-app .a-bubble {
    background: transparent !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    border-style: solid;
    border-color: transparent;
    border-image-source: url("${theme.send}");
    border-image-slice: ${theme.sendSlice} fill;
    border-image-repeat: stretch;
    border-width: ${sendW};
    min-width: calc(${sendBase}px + 3.4em);
    padding: ${pad} !important;
    color: ${sendColor} !important;
    /* 白底背景图气泡（如帕恰狗白狗）靠 drop-shadow 勾出轮廓 */
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.16));
}
#a-app .a-gu {
    background: transparent !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    border-style: solid;
    border-color: transparent;
    display: inline-block;
    border-image-source: url("${theme.receive}");
    border-image-slice: ${theme.receiveSlice} fill;
    border-image-repeat: stretch;
    border-width: ${recvW};
    min-width: calc(${recvBase}px + 3.4em);
    padding: ${recvPad} !important;
    color: ${recvColor} !important;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.16));
}
#a-app .a-bubble, #a-app .a-gu { position: relative; left: ${bubbleX}px; top: ${bubbleY}px; }
`;
        css += _bubbleCapCss(theme, '#a-app .a-bubble', '#a-app .a-gu');
    }
    st.textContent = css;
    /* 创建页的自定义美化 CSS（用户写的，作用于聊天气泡） */
    if (typeof theme.customCss === 'string' && theme.customCss.trim()) {
        st.textContent += '\n/* 用户自定义 CSS */\n' + theme.customCss;
    }
    document.head.appendChild(st);
    _blScheduleMarkBubbleLines();
}

/* 给聊天气泡打「单行 / 多行」标记：分层气泡据此分别套用单行/多行的左右图案缩放 */
let _blLineMarkTimer = null;
let _blLineObserver = null;
function _blCountBubbleLines(bubble) {
    try {
        const c = bubble && bubble.querySelector('.bubble-content');
        if (!c) return 1;
        const range = document.createRange();
        range.selectNodeContents(c);
        const rects = range.getClientRects();
        if (!rects || !rects.length) return 1;
        const tops = [];
        for (let i = 0; i < rects.length; i++) {
            const r = rects[i];
            if (r.width <= 0 || r.height <= 0) continue;
            const tol = Math.max(3, r.height * 0.45);
            if (!tops.some(t => Math.abs(t - r.top) < tol)) tops.push(r.top);
        }
        return Math.max(1, tops.length);
    } catch (e) { return 1; }
}
/* 多行自动调节倍数：按行数算（不依赖左右内边距，避免宽度变化引起循环），单行=1 */
function _blSetBubbleAutoScale(bubble, lines) {
    try {
        if (!bubble || !bubble.style) return 1;
        const n = Math.max(1, Math.min(12, Math.round(Number(lines) || 1)));
        const cs = getComputedStyle(bubble);
        let lh = parseFloat(cs.lineHeight);
        if (!Number.isFinite(lh)) lh = (parseFloat(cs.fontSize) || 15) * 1.4;
        const pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
        const singleH = Math.max(1, pt + pb + lh);
        const ratio = Math.max(1, Math.min(2.2, 1 + (n - 1) * lh / singleH));
        bubble.style.setProperty('--bl-autos', ratio.toFixed(3));
        return ratio;
    } catch (e) { return 1; }
}
function _blMarkBubbleLines(root) {
    const scope = root && root.querySelectorAll ? root : document;
    let list;
    if (scope !== document && scope.classList && scope.classList.contains('message-bubble')) list = [scope];
    else if (scope !== document && scope.querySelectorAll) list = [...scope.querySelectorAll('.message-bubble')];
    else list = [...document.querySelectorAll('.message-bubble')];
    list.forEach(b => {
        if (!b.querySelector('.bubble-content')) return;
        const lines = _blCountBubbleLines(b);
        const multi = lines > 1;
        if (multi) {
            if (!b.classList.contains('bl-multi')) { b.classList.add('bl-multi'); b.classList.remove('bl-one'); }
            else if (b.classList.contains('bl-one')) b.classList.remove('bl-one');
        } else {
            if (!b.classList.contains('bl-one')) { b.classList.add('bl-one'); b.classList.remove('bl-multi'); }
            else if (b.classList.contains('bl-multi')) b.classList.remove('bl-multi');
        }
        _blSetBubbleAutoScale(b, lines);
    });
}
function _blMarkBubbleLineNow() {
    try { _blMarkBubbleLines(document); } catch (e) { /* 忽略 */ }
}
function _blScheduleMarkBubbleLines() {
    clearTimeout(_blLineMarkTimer);
    _blLineMarkTimer = setTimeout(_blMarkBubbleLineNow, 60);
}
(function _blInitBubbleLineObserver() {
    if (typeof MutationObserver === 'undefined') return;
    const attach = () => {
        try {
            if (_blLineObserver) _blLineObserver.disconnect();
            _blLineObserver = new MutationObserver(muts => {
                for (let i = 0; i < muts.length; i++) {
                    const m = muts[i];
                    if (m.type === 'characterData' || (m.addedNodes && m.addedNodes.length)) {
                        _blScheduleMarkBubbleLines();
                        return;
                    }
                }
            });
            _blLineObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
            _blScheduleMarkBubbleLines();
        } catch (e) { /* 忽略 */ }
    };
    if (document.body) attach(); else window.addEventListener('DOMContentLoaded', attach);
    window.addEventListener('resize', _blScheduleMarkBubbleLines);
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
        try { document.fonts.ready.then(_blScheduleMarkBubbleLines); } catch (e) { /* 忽略 */ }
    }
})();

/* 根据 chatId 从数据库读主题并注入（供进聊天室等时机调用）
   群聊时同时叠加「成员专属气泡」样式层 */
function applyBubbleThemeForChat(chatId) {
    if (!chatId || typeof db === 'undefined') return;
    const chat = (db.characters || []).find(c => c.id === chatId) || (db.groups || []).find(g => g.id === chatId);
    if (!chat) return;
    const eff = getEffectiveBubbleTheme(chat);
    /* 互斥：自定义气泡样式开着的模式不套气泡库 */
    const modes = chatBubbleThemeModes(chat);
    if (eff && (modes.b || modes.a)) {
        applyBubbleThemeStyle(chatId, eff.id, { skipB: !modes.b, skipA: !modes.a });
    } else {
        applyBubbleThemeStyle(chatId, '');
    }
    /* 群聊：叠加成员专属气泡（有专属的成员用专属，没设的成员吃群聊原有样式） */
    if (typeof applyGroupMemberBubbleStyles === 'function') applyGroupMemberBubbleStyles(chatId);
}

/* ════════════════════════════════════════════════════════
   群聊成员专属气泡
   · group.memberBubbleThemes = { [memberId]: bubbleThemeId }
   · 只改该成员气泡的外观（九宫格贴图/文字色/内边距），
     聊天页自定义 CSS 照常生效；没设专属的成员吃群聊原有气泡样式
   ════════════════════════════════════════════════════════ */

/* 主题共用量计算（与 applyBubbleThemeStyle 同一套口径） */
function _bubbleThemeMetrics(theme) {
    const _w = (s) => String(s || '').trim().split(/\s+/).map(v => parseFloat(v) || 0);
    const _lr = (arr) => (arr[1] || 0) + (arr[3] || 0);
    const pad = _bubbleTextPosPad(theme);
    const sendW = _bubbleSendWidth(theme);
    const recvW = _bubbleRecvWidth(theme);
    const _pv = _w(pad);
    const padLR = (_pv[1] || 0) + (_pv[3] || 0);
    return {
        pad, recvPad: _bubbleTextPosPadRecv(theme), sendW, recvW,
        sendBase: Math.ceil(_lr(_w(sendW)) + padLR),
        recvBase: Math.ceil(_lr(_w(recvW)) + padLR),
        shift: _bubbleTextPosShift(theme),
        recvShift: _bubbleTextPosShiftFor(theme, true)
    };
}

/* 单个成员的气泡作用域 CSS（received 侧，选择器比全局主题更specific，!important 同级时胜出）
   同时覆盖 B 模式（.message-bubble）与 A 模式（#a-app .a-gu） */
function _memberBubbleRule(mid, theme) {
    const m = _bubbleThemeMetrics(theme);
    const shiftCss = m.recvShift ? `display:inline-block; transform:${m.recvShift};` : 'transform:none;';
    const recvColor = theme.receiveTextColor || theme.textColor || '#333333';
    const mBx = _blClampBubbleOffset(theme.bubbleX);
    const mBy = _blClampBubbleOffset(theme.bubbleY);
    const mCap = _bubbleCapBox(theme, true);
    const mCapRule = mCap ? `
.message-bubble.received[data-mid="${mid}"]::before, #a-app .a-gu[data-mid="${mid}"]::before {
    content: ''; position: absolute; right: -${mCap.edge}px; top: -${mCap.top}px; width: ${mCap.w}px; height: ${mCap.h}px;
    background-image: url("${mCap.url}"); background-repeat: no-repeat; background-size: 100% 100%;
    transform: scaleX(-1); pointer-events: none; z-index: 2;
}` : '';
    const memberSel = `.message-bubble.received[data-mid="${mid}"]`;
    const memberBCss = (theme.layerV4 && theme.layer)
        ? _blLayerCss(theme, memberSel, true)
        : `
${memberSel} {
    background: transparent !important;
    background-image: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    border-style: solid;
    border-color: transparent;
    border-image-repeat: stretch;
    border-image-source: url("${theme.receive}");
    border-image-slice: ${theme.receiveSlice} fill;
    border-width: ${m.recvW};
    padding: ${m.recvPad} !important;
    left: ${mBx}px;
    top: ${mBy}px;
    color: ${recvColor} !important;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.13));
}
${memberSel} .bubble-content { color: ${recvColor} !important; text-shadow: none !important; ${shiftCss} }`;
    return `
/* 成员专属气泡：${theme.name} */
${memberBCss}
#a-app .a-gu[data-mid="${mid}"] {
    background: transparent !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    border-style: solid;
    border-color: transparent;
    border-image-source: url("${theme.receive}") !important;
    border-image-slice: ${theme.receiveSlice} fill !important;
    border-image-repeat: stretch;
    border-width: ${m.recvW} !important;
    min-width: calc(${m.recvBase}px + 3.4em);
    padding: ${m.recvPad} !important;
    left: ${mBx}px;
    top: ${mBy}px;
    color: ${recvColor} !important;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.16));
}
#a-app .a-gu[data-mid="${mid}"] .a-txt, #a-app .a-gu[data-mid="${mid}"] { color: ${recvColor} !important; }
${mCapRule}
`;
}

/* 注入当前群聊的成员专属气泡样式层（进群聊 / 改设置 / 改气泡库后调用） */
function applyGroupMemberBubbleStyles(chatId) {
    document.querySelectorAll('style[id^="member-bubbles-for-"]').forEach(el => el.remove());
    if (!chatId || typeof db === 'undefined') return;
    const group = (db.groups || []).find(g => g.id === chatId);
    if (!group) return;
    const map = group.memberBubbleThemes || {};
    let css = '';
    Object.keys(map).forEach(mid => {
        const theme = getBubbleTheme(map[mid]);
        if (theme && theme.receive) css += _memberBubbleRule(String(mid), theme);
        /* 主题自带的自定义 CSS：与全局气泡库同语义，作用于聊天页（编辑气泡里的代码改了就生效） */
        if (theme && typeof theme.customCss === 'string' && theme.customCss.trim()) {
            css += '\n/* 成员气泡「' + theme.name + '」自定义 CSS */\n' + theme.customCss + '\n';
        }
    });
    if (!css) return;
    const st = document.createElement('style');
    st.id = 'member-bubbles-for-' + chatId;
    st.textContent = '/* 群聊成员专属气泡 */\n' + css;
    document.head.appendChild(st);
}

/* ════════════════════════════════════════════════════════
   全屏气泡库（白色液态玻璃风）
   · 顶栏：返回 ‹ | 标题居中 | 右上角液态玻璃 ＋（进入创建页）
   · 选择模式(pick)：点卡片即选用（聊天 / 群成员气泡）
   · 管理模式(manage)：点已创建气泡进详情编辑页（改名 / CSS / 图片 / 贴纸），不再设为全局
   · 创建页：命名 / 本地上传异形背景图 / 贴纸合成 / 文字九宫格定位
   ════════════════════════════════════════════════════════ */

let _blOnPick = null;
let _blCurrent = '';
let _blMode = 'pick'; /* pick=选用气泡 | manage=气泡库管理（点卡片进详情编辑，不设全局） */
let _blOverlayReady = false;

/* 豹宝图标图库状态 */
let _bbpStyle = 'thin';
let _bbpQuery = '';

/* 创建页状态 */
const _blCreate = {
    mode: 'upload',                    // 新建/普通气泡只走 upload；'css' 仅用于编辑旧版纯 CSS 气泡
    tab: 'basic',                      // 当前分类标签：basic / shape / sticker / css
    editingId: null,                   // 非空 = 正在编辑已有气泡（保存时原地更新，id 不变）
    name: '',
    sendRaw: '',                       // 唯一上传的底图（用户方向，原比例保留）
    sendSrc: '', recvSrc: '',          // 用户边原图 / 角色边自动水平翻转图
    capSrc: '', capW: 0, capH: 0,      // 整侧造型浮层（从原图左列定比裁出，不随气泡高度拉伸）
    sendGeo: null, recvGeo: null,
    recvAuto: true,                    // 角色边是否由用户底图自动翻转生成
    srcW: 0, srcH: 0,                  // 当前 sendSrc 的像素尺寸
    cuts: null,                        // 用户方向图的九宫格切线（源图 px）：{x1,x2,y1,y2}
    boxCuts: null,                     // 内容框定位基准（气泡原始直筒段，不随拉伸切线收窄而变）
    geoK: 0,                           // 源图 px → CSS px 的显示比例（边框宽度由它算）
    sliceMode: 'stretch',              // 'stretch' = 修改拉伸区域；'content' = 修改内容区域
    bubbleX: 0, bubbleY: 0,            // 气泡整体左右 / 上下移动（px，-40~40）；头像固定不动，只作参考
    bubbleScale: 100,                  // 气泡大小（%），50~150，等比缩放气泡边框和文字内边距（字号不变）
    textPad: { t: 4, r: 10, b: 4, l: 10 },   // 文字位置数值（px）
    textBox: null,                     // 内容区域框（源图比例 {x1,y1,x2,y2}），与拉伸切线互相独立
    layerData: null,                   // 异形气泡分层素材（外壳 + 左右装饰 + 切片），旧版普通气泡为 null
    layerImg: null,                    // 当前分层素材用的裁剪后源图（拖切线重算用）
    layerMeta: null,                   // 连通块分析结果（拖切线重算用）
    artScale: { oneL: 100, oneR: 100, multiL: 100, multiR: 100 }, // 单行/多行 × 左/右图案缩放（%）
    multiMode: 'auto',                 // 多行方式：auto=头尾单独放大贴合；stretch=按可调节的拉伸范围做九宫格拉伸
    stickers: [], activeStickerId: '',  // 可同时贴多张：{ id, libId, src, x, y, scale }，x/y 为相对气泡的百分比
    bgOX: 0, bgOY: 0, bgSX: 100, bgSY: 100, // 背景移动/压缩（%）
    customCss: ''
};
/* 贴纸库管理模式：勾选若干已上传贴纸后删除 */
let _blStkManageMode = false;
let _blStkManagePick = new Set();

/* 上传底图的基准显示高度（CSS px）：整张底图按这个高度等比缩放来算四边 slice 的边框宽度，
   中间区随文字长短拉伸。以前用 aspect-ratio 锁原图比例 + 边框一律 40px，短句也被撑得巨大 */
const _BL_BASE_H = 60;
/* 创建页预览固定示例：一条单行短句 + 一条多行长句，同时展示用户/角色两个方向和两个头像 */
const _BL_PREVIEW_SHORT = '你在干嘛我好想你';
const _BL_PREVIEW_LONG = '刚刚伸手去接雪花，落在掌心的那朵最像小猫。拍给你看，好不好？';
const _BL_DEFAULT_CUTS = (W, H) => ({
    x1: Math.round(W * 0.24), x2: Math.round(W * 0.78),
    y1: Math.round(H * 0.30), y2: Math.round(H * 0.72)
});
/* ── 内容区域框（独立于拉伸切线）：源图比例 0~1 ── */
function _blRoundPad(v) {
    return Math.round((Number(v) || 0) * 10) / 10;
}
function _blNormalizeTextBox(box, minW, minH) {
    const mw = Math.max(0.01, Number(minW) || 0.04);
    const mh = Math.max(0.01, Number(minH) || 0.04);
    const u = v => Math.max(0, Math.min(1, Number(v) || 0));
    let x1 = u(box && box.x1), x2 = u(box && box.x2);
    let y1 = u(box && box.y1), y2 = u(box && box.y2);
    if (x2 < x1) { const mid = (x1 + x2) / 2; x1 = mid; x2 = mid; }
    if (y2 < y1) { const mid = (y1 + y2) / 2; y1 = mid; y2 = mid; }
    if (x2 - x1 < mw) {
        const mid = (x1 + x2) / 2;
        x1 = mid - mw / 2; x2 = mid + mw / 2;
        if (x1 < 0) { x1 = 0; x2 = mw; }
        if (x2 > 1) { x2 = 1; x1 = 1 - mw; }
    }
    if (y2 - y1 < mh) {
        const mid = (y1 + y2) / 2;
        y1 = mid - mh / 2; y2 = mid + mh / 2;
        if (y1 < 0) { y1 = 0; y2 = mh; }
        if (y2 > 1) { y2 = 1; y1 = 1 - mh; }
    }
    return { x1, y1, x2, y2 };
}
function _blBoxFromPad(cuts, tp, W, H, k, minW, minH) {
    if (!cuts || !W || !H) return null;
    const kk = Number(k) > 0 ? Number(k) : (_BL_BASE_H / H);
    const p = tp || {};
    const x1 = (cuts.x1 + (Number(p.l) || 0) / kk) / W;
    const x2 = (cuts.x2 - (Number(p.r) || 0) / kk) / W;
    const y1 = (cuts.y1 + (Number(p.t) || 0) / kk) / H;
    const y2 = (cuts.y2 - (Number(p.b) || 0) / kk) / H;
    return _blNormalizeTextBox({ x1, y1, x2, y2 }, minW, minH);
}
function _blBoxToPad(box, cuts, W, H, k) {
    if (!box || !cuts || !W || !H) return { t: 0, r: 0, b: 0, l: 0 };
    const kk = Number(k) > 0 ? Number(k) : (_BL_BASE_H / H);
    return {
        t: _blRoundPad((box.y1 * H - cuts.y1) * kk),
        r: _blRoundPad((cuts.x2 - box.x2 * W) * kk),
        b: _blRoundPad((cuts.y2 - box.y2 * H) * kk),
        l: _blRoundPad((box.x1 * W - cuts.x1) * kk)
    };
}
function _blEnsureTextBox() {
    if (!_blCreate.cuts || !_blCreate.srcW || !_blCreate.srcH) return null;
    if (_blCreate.textBox) return _blCreate.textBox;
    /* 新建/老主题没有内容框状态时：至少给一个方便拖动的可见框，不改预览文字位置 */
    _blCreate.textBox = _blBoxFromPad(_blCreate.boxCuts || _blCreate.cuts, _blCreate.textPad, _blCreate.srcW, _blCreate.srcH, _blCreate.geoK, 0.12, 0.30);
    return _blCreate.textBox;
}

/* 长按状态 */
let _blLPFired = false;
let _blLPTimer = null;

function _ensureBubbleLibOverlay() {
    if (_blOverlayReady) return;
    const st = document.createElement('style');
    st.id = 'bubble-lib-overlay-style';
    st.textContent = `
        /* ── 气泡库主页面：白色为主 · 液态玻璃 ── */
        #bubble-library-overlay { position: fixed; inset: 0; z-index: 10000; display: none; flex-direction: column;
            background: linear-gradient(165deg, #f8f9fc 0%, #eef1f7 48%, #f4f0f6 100%); }
        #bubble-library-overlay.visible { display: flex; }
        .blo-header { position: relative; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;
            padding: calc(10px + env(safe-area-inset-top, 0px)) 14px 10px;
            background: rgba(255,255,255,0.55);
            -webkit-backdrop-filter: blur(24px) saturate(1.7); backdrop-filter: blur(24px) saturate(1.7);
            border-bottom: 1px solid rgba(255,255,255,0.7); }
        .blo-title { position: absolute; left: 50%; transform: translateX(-50%); font-size: calc(17px * var(--app-font-scale, 1)); font-weight: 700; color: #2b2b31; letter-spacing: .5px; pointer-events: none; }
        .blo-back { width: 38px; height: 38px; border-radius: 50%; border: none; cursor: pointer;
            background: rgba(255,255,255,0.75); color: #4a4a52; font-size: calc(24px * var(--app-font-scale, 1)); line-height: 1;
            display: flex; align-items: center; justify-content: center;
            box-shadow: 0 4px 14px rgba(31,41,66,0.10), inset 0 1px 0 rgba(255,255,255,0.9); }
        .blo-back:active { transform: scale(.93); }
        .blo-plus { width: 38px; height: 38px; border-radius: 50%; border: none; cursor: pointer;
            background: rgba(255,255,255,0.78); color: #ff5c95; font-size: calc(22px * var(--app-font-scale, 1)); font-weight: 300; line-height: 1;
            display: flex; align-items: center; justify-content: center;
            -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
            box-shadow: 0 6px 18px rgba(31,41,66,0.14), inset 0 1px 0 rgba(255,255,255,0.95); }
        .blo-plus:active { transform: scale(.92); }
        .blo-search { padding: 12px 14px 4px; flex-shrink: 0; }
        .blo-search input { width: 100%; box-sizing: border-box; border: 1px solid rgba(255,255,255,0.85); outline: none;
            background: rgba(255,255,255,0.62);
            -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
            border-radius: 16px; padding: 10px 16px; font-size: calc(14px * var(--app-font-scale, 1));
            box-shadow: inset 0 1px 4px rgba(31,41,66,0.06); }
        .blo-grid { flex: 1; overflow-y: auto; display: grid; grid-template-columns: repeat(3, 1fr); gap: 34px 10px;
            padding: 14px 14px calc(26px + env(safe-area-inset-bottom, 0px)); align-content: start; -webkit-overflow-scrolling: touch; }
        .blo-card { position: relative; text-align: center; cursor: pointer; border-radius: 18px; padding: 10px 6px;
            background: rgba(255,255,255,0.72);
            -webkit-backdrop-filter: blur(16px) saturate(1.5); backdrop-filter: blur(16px) saturate(1.5);
            border: 1.5px solid rgba(255,255,255,0.9);
            box-shadow: 0 8px 24px rgba(31,41,66,0.08);
            transition: transform .12s, box-shadow .2s, border-color .15s; }
        .blo-card:active { transform: scale(.97); }
        .blo-card.selected { border-color: rgba(255,107,157,0.7); background: rgba(255,255,255,0.92);
            box-shadow: 0 8px 26px rgba(255,107,157,0.20); }
        .blo-preview { height: 92px; display: flex; align-items: center; justify-content: center; margin-bottom: 0; overflow: hidden; }
        .blo-preview.is-css { display: block; margin: 0 -2px; }
        .blo-preview .bubble-lib-sample { font-size: calc(12px * var(--app-font-scale, 1)); }
        .blo-name { position: absolute; top: 100%; left: 0; right: 0; margin-top: 8px; text-align: center; line-height: 1.3;
            font-size: calc(12px * var(--app-font-scale, 1)); color: #3c3c43; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .blo-card.selected .blo-name { color: #ff5c95; font-weight: 700; }
        .blo-badge { position: absolute; top: 8px; left: 8px; font-size: calc(9px * var(--app-font-scale, 1)); background: rgba(255,107,157,0.14);
            color: #ff5c95; border-radius: 8px; padding: 2px 7px; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
        .blo-del { position: absolute; top: 2px; right: 4px; border: none; background: none; font-size: calc(17px * var(--app-font-scale, 1)); color: #c6c8d0; cursor: pointer; padding: 5px; line-height: 1; }
        .blo-del:active { color: #ff5a5a; }
        .blo-empty { grid-column: 1 / -1; text-align: center; color: #9a9aa4; padding: 48px 0; font-size: calc(13px * var(--app-font-scale, 1)); }
        .blo-hint { padding: 0 16px 6px; font-size: calc(11px * var(--app-font-scale, 1)); color: #a8aab4; text-align: center; flex-shrink: 0; }
        /* ── 长按气泡操作单（液态玻璃） ── */
        #bubble-theme-actions { position: fixed; inset: 0; z-index: 10040; display: flex; align-items: flex-end; justify-content: center;
            background: rgba(24,26,33,0.30); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
            opacity: 0; transition: opacity .18s; padding: 0 14px calc(22px + env(safe-area-inset-bottom, 0px)); }
        #bubble-theme-actions.visible { opacity: 1; }
        .bta-sheet { width: 100%; max-width: 360px; background: rgba(255,255,255,0.92);
            -webkit-backdrop-filter: blur(28px) saturate(1.7); backdrop-filter: blur(28px) saturate(1.7);
            border-radius: 26px; padding: 12px; box-shadow: 0 24px 60px rgba(20,24,38,0.28);
            display: flex; flex-direction: column; gap: 6px;
            transform: translateY(14px); transition: transform .18s; }
        #bubble-theme-actions.visible .bta-sheet { transform: translateY(0); }
        .bta-title { text-align: center; font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 700; color: #2f2f36; padding: 6px 0 8px;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bta-btn { border: none; cursor: pointer; border-radius: 18px; padding: 13px; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600;
            color: #2f2f36; background: rgba(31,41,66,0.05); }
        .bta-btn:active { transform: scale(.97); background: rgba(31,41,66,0.10); }
        .bta-btn.danger { color: #ff3b30; }
        .bta-btn.cancel { font-weight: 700; background: linear-gradient(135deg, #ff9cba, #ff6b9d); color: #fff;
            box-shadow: 0 8px 20px rgba(255,107,157,0.28); }
        .blo-default-sample { display: inline-block; background: rgba(255,255,255,0.95); border: 1px solid #e7e8ee; border-radius: 16px; padding: 10px 15px; color: #333; font-size: calc(12px * var(--app-font-scale, 1)); box-shadow: 0 3px 10px rgba(31,41,66,0.06); }
        .blo-actions { display: flex; align-items: center; gap: 8px; }
        .blo-baobao { width: 38px; height: 38px; border-radius: 50%; border: none; cursor: pointer;
            background: rgba(255,255,255,0.78); display: flex; align-items: center; justify-content: center;
            -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
            box-shadow: 0 6px 18px rgba(31,41,66,0.14), inset 0 1px 0 rgba(255,255,255,0.95); }
        .blo-baobao img { width: 23px; height: 23px; object-fit: contain; pointer-events: none; }
        .blo-baobao:active { transform: scale(.92); }

        /* ── 豹宝图标图库 ── */
        #baobao-picker-overlay { position: fixed; inset: 0; z-index: 10020; display: none; flex-direction: column;
            background: linear-gradient(165deg, #f8f9fc 0%, #eef1f7 48%, #f4f0f6 100%); }
        #baobao-picker-overlay.visible { display: flex; }
        .bbp-header { position: relative; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;
            padding: calc(10px + env(safe-area-inset-top, 0px)) 14px 10px;
            background: rgba(255,255,255,0.55);
            -webkit-backdrop-filter: blur(24px) saturate(1.7); backdrop-filter: blur(24px) saturate(1.7);
            border-bottom: 1px solid rgba(255,255,255,0.7); }
        .bbp-count { min-width: 38px; height: 26px; box-sizing: border-box; padding: 0 10px; border-radius: 13px;
            display: flex; align-items: center; justify-content: center; font-size: calc(11px * var(--app-font-scale, 1)); font-weight: 700;
            color: #ff5c95; background: rgba(255,107,157,0.13); }
        .bbp-search { padding: 12px 14px 2px; flex-shrink: 0; }
        .bbp-search input { width: 100%; box-sizing: border-box; border: 1px solid rgba(255,255,255,0.85); outline: none;
            background: rgba(255,255,255,0.62);
            -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
            border-radius: 16px; padding: 10px 16px; font-size: calc(14px * var(--app-font-scale, 1));
            box-shadow: inset 0 1px 4px rgba(31,41,66,0.06); }
        .bbp-styles { display: flex; gap: 8px; overflow-x: auto; padding: 10px 14px 4px; flex-shrink: 0;
            -webkit-overflow-scrolling: touch; scrollbar-width: none; }
        .bbp-styles::-webkit-scrollbar { display: none; }
        .bbp-chip { flex: none; border: 1px solid rgba(255,255,255,0.9); background: rgba(255,255,255,0.62); color: #555863;
            border-radius: 14px; padding: 7px 13px; font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer; white-space: nowrap;
            box-shadow: 0 3px 10px rgba(31,41,66,0.05); }
        .bbp-chip.active { background: linear-gradient(135deg, #ff9cba, #ff6b9d); color: #fff; border-color: transparent;
            box-shadow: 0 6px 16px rgba(255,107,157,0.28); }
        .bbp-grid { flex: 1; overflow-y: auto; display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px;
            padding: 10px 14px 14px; align-content: start; -webkit-overflow-scrolling: touch; }
        .bbp-tile { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 9px 4px 7px;
            border-radius: 16px; background: rgba(255,255,255,0.72); border: 1px solid rgba(255,255,255,0.9);
            box-shadow: 0 5px 14px rgba(31,41,66,0.06); cursor: pointer; transition: transform .12s; }
        .bbp-tile:active { transform: scale(.94); }
        .bbp-tile img { width: 34px; height: 34px; object-fit: contain; pointer-events: none; }
        .bbp-tile span { font-size: calc(9.5px * var(--app-font-scale, 1)); color: #6b6e7a; text-align: center; white-space: nowrap; overflow: hidden;
            text-overflow: ellipsis; max-width: 100%; line-height: 1.2; }
        .bbp-empty { grid-column: 1 / -1; text-align: center; color: #9a9aa4; padding: 48px 0; font-size: calc(13px * var(--app-font-scale, 1)); }
        .bbp-footer { flex-shrink: 0; text-align: center; font-size: calc(10px * var(--app-font-scale, 1)); color: #9a9aa4;
            padding: 0 14px calc(10px + env(safe-area-inset-bottom, 0px)); line-height: 1.5; }
        #bbp-preview { position: fixed; inset: 0; z-index: 10030; display: none; align-items: center; justify-content: center;
            background: rgba(24,26,33,0.35); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); padding: 28px; }
        #bbp-preview.visible { display: flex; }
        .bbp-preview-card { width: 100%; max-width: 280px; background: rgba(255,255,255,0.94); border-radius: 26px;
            padding: 22px 18px 18px; text-align: center; box-shadow: 0 24px 60px rgba(20,24,38,0.24);
            display: flex; flex-direction: column; align-items: center; gap: 8px; }
        .bbp-preview-icon { width: 120px; height: 120px; display: flex; align-items: center; justify-content: center; }
        .bbp-preview-icon img { width: 110px; height: 110px; object-fit: contain; }
        .bbp-preview-name { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700; color: #2b2b31; }
        .bbp-preview-meta { font-size: calc(11px * var(--app-font-scale, 1)); color: #8b8e99; }
        .bbp-preview-close { margin-top: 8px; width: 100%; border: none; border-radius: 16px; padding: 11px;
            font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 700; color: #fff; background: linear-gradient(135deg, #ff9cba, #ff6b9d);
            cursor: pointer; box-shadow: 0 8px 20px rgba(255,107,157,0.3); }
        .bbp-preview-close:active { transform: scale(.97); }

        /* ── 气泡创建页：设置 App 风格（白灰极简 / 横排设置行 / 可折叠分组 / 顶部纯文字标签） ── */
        #bubble-creator-overlay { position: fixed; inset: 0; z-index: 10010; display: none; flex-direction: column;
            color: #111113; background: #f2f2f4; background-image: none; }
        #bubble-creator-overlay.visible { display: flex; }
        .bcr-header { position: relative; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;
            padding: calc(10px + env(safe-area-inset-top, 0px)) 14px 10px;
            background: #ffffff; border-bottom: 1px solid transparent; }
        #bubble-creator-overlay .blo-back { width: 38px; height: 38px; border-radius: 50%; cursor: pointer;
            border: none; background: transparent; color: #111113;
            display: flex; align-items: center; justify-content: center; padding: 0 0 2px; box-shadow: none;
            font-size: calc(26px * var(--app-font-scale, 1)); line-height: 1; }
        #bubble-creator-overlay .blo-back:active { transform: scale(.94); background: #ececef; }
        .bcr-title-text { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
            max-width: calc(100% - 190px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            font-size: calc(17px * var(--app-font-scale, 1)); font-weight: 600; color: #111113;
            letter-spacing: .2px; pointer-events: none; }
        .bcr-save-top { flex: none; height: 34px; padding: 0 15px; border: none; border-radius: 17px; cursor: pointer;
            background: #f2f2f4; color: #111113; font-family: inherit; font-size: calc(14px * var(--app-font-scale, 1));
            font-weight: 600; line-height: 1; white-space: nowrap; -webkit-tap-highlight-color: transparent; }
        .bcr-save-top:active { transform: scale(.96); background: #e7e7ea; }
        #bubble-creator-overlay.mode-css .bcr-mode-up { display: none; }
        #bubble-creator-overlay.mode-upload .bcr-mode-css { display: none; }
        #bubble-creator-overlay.mode-css .bcr-tabs-wrap { display: none; }
        /* 顶栏正下方、预览上方：纯文字标签，无胶囊无边框；选中项文字下方一条短横线 */
        .bcr-tabs-wrap { flex: none; position: relative; z-index: 3; padding: 0 14px; background: #ffffff; border-bottom: none; }
        .bcr-tabs { display: flex; align-items: center; gap: 0; padding: 0; border-radius: 0; background: transparent; }
        .bcr-tab { position: relative; flex: 1; min-width: 0; border: none; background: transparent; color: #8e8e93; font: inherit;
            font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; padding: 9px 4px 11px; border-radius: 0;
            cursor: pointer; -webkit-tap-highlight-color: transparent; transition: color .18s; }
        .bcr-tab.on { color: #111113; font-weight: 700; background: transparent; box-shadow: none; }
        .bcr-tab.on::after { content: ''; position: absolute; left: 50%; bottom: 4px; width: 20px; height: 3px;
            transform: translateX(-50%); border-radius: 2px; background: #111113; display: block; }
        /* 预览区固定夹在标签栏与滚动区之间，滚动内容时纹丝不动 */
        .bcr-preview-dock { flex: none; position: relative; z-index: 10; margin: 0;
            background: #ffffff; border: none; border-radius: 0; box-shadow: 0 1px 0 rgba(0,0,0,0.04); }
        .bcr-preview-dock .bcr-preview-card { margin: 0; border: none; border-radius: 0; padding: 0; background: transparent;
            box-shadow: none; overflow: visible; }
        .bcr-preview-dock .bcr-preview { height: 272px; min-height: 0; padding: 4px 10px 6px; gap: 4px; background: transparent; overflow: visible; }
        /* 滚动内容区：浅灰底 + 白色圆角分组卡（对齐设置 App） */
        .bcr-body { flex: 1; min-height: 0; overflow-y: auto; padding: 10px 14px calc(16px + env(safe-area-inset-bottom, 0px));
            display: flex; flex-direction: column; gap: 10px; background: transparent; -webkit-overflow-scrolling: touch; }
        .bcr-panel { display: none; flex-direction: column; gap: 10px; }
        .bcr-panel.active { display: flex; }
        .bcr-card { background: #ffffff; border: 1px solid rgba(0,0,0,0.03); border-radius: 22px; padding: 0; overflow: hidden;
            box-shadow: 0 6px 18px rgba(33,28,32,0.06), inset 0 1.5px 1px rgba(255,255,255,0.95); }
        .bcr-label { font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 700; color: #111113; margin-bottom: 10px;
            display: flex; justify-content: space-between; align-items: center; }
        .bcr-head { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700; color: #111113; display: flex;
            justify-content: space-between; align-items: center; gap: 10px; min-height: 50px; box-sizing: border-box;
            padding: 10px 18px; user-select: none; -webkit-user-select: none; }
        .bcr-collapsible > .bcr-head, .bcr-picker-row { cursor: pointer; -webkit-tap-highlight-color: transparent; }
        .bcr-collapsible > .bcr-head:active, .bcr-picker-row:active { background: rgba(0,0,0,0.025); }
        .bcr-chev { display: block; flex: none; font-size: calc(20px * var(--app-font-scale, 1)); line-height: 1;
            color: rgba(0,0,0,0.34); font-weight: 600; transform: rotate(90deg); transition: transform .2s ease; }
        .bcr-collapsible.collapsed > .bcr-head .bcr-chev { transform: rotate(0deg); }
        .bcr-collapsible.collapsed > .bcr-card-body { display: none; }
        .bcr-card-body { display: block; margin-top: 0; border-top: 1px solid rgba(0,0,0,0.06); }
        /* 同一标签页下所有设置项收进一张白色分组卡，组与组之间只用一条细分隔线 */
        .bcr-group > * + * { border-top: 1px solid rgba(0,0,0,0.06); }
        .bcr-subsection { display: block; }
        .bcr-uploads { display: block; }
        .bcr-picker-right { display: inline-flex; align-items: center; gap: 4px; flex: none; }
        .bcr-up-val { font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 400; color: #8e8e93; }
        .bcr-chev-static { transform: none; color: rgba(0,0,0,0.28); font-size: calc(19px * var(--app-font-scale, 1)); }
        .bcr-up-label { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700; color: #111113; }
        .bcr-up-icon, .bcr-up-text { display: none; }
        /* 数值行：名称在左、数值在右（设置 App 列表行） */
        .bcr-size-row { display: flex; align-items: center; gap: 0; padding: 0 18px 12px; }
        .bcr-size-row .bcr-size-slider { flex: 1; width: auto; min-width: 0; }
        .bcr-size-num { width: 44px; height: 30px; box-sizing: border-box; border: none; background: transparent; padding: 0;
            font-family: inherit; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; text-align: right;
            outline: none; color: #111113; -webkit-appearance: none; appearance: none; }
        .bcr-size-num::-webkit-outer-spin-button, .bcr-size-num::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        .bcr-size-num:focus { color: #111113; }
        .bcr-head-value { display: inline-flex; align-items: center; gap: 4px; flex: none; }
        .bcr-size-unit { flex: none; font-size: calc(13px * var(--app-font-scale, 1)); color: #8e8e93; }
        .bcr-num-row { display: flex; flex-direction: column; gap: 0; }
        .bcr-num { width: 100%; min-height: 46px; box-sizing: border-box; display: flex; flex-direction: row;
            align-items: center; justify-content: space-between; gap: 12px; padding: 0 18px; flex: none; }
        .bcr-num-row .bcr-num + .bcr-num { border-top: 1px solid rgba(0,0,0,0.06); }
        /* 气泡位置：左右 / 上下移动直接用滑杆（不再用数值输入框） */
        .bcr-pos-row { width: 100%; min-height: 46px; box-sizing: border-box; display: flex; flex-direction: row;
            align-items: center; justify-content: flex-start; gap: 14px; padding: 0 18px; flex: none; }
        .bcr-pos-row + .bcr-pos-row { border-top: 1px solid rgba(0,0,0,0.06); }
        .bcr-pos-row label { flex: none; width: 64px; font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 500;
            color: #111113; text-align: left; }
        #bubble-creator-overlay .bcr-pos-row .bcr-size-slider { flex: 1; width: auto; min-width: 0; }
        .bcr-num.bcr-row-sep { border-top: 1px solid rgba(0,0,0,0.06); }
        .bcr-num label { flex: 1; min-width: 0; font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 500;
            color: #111113; text-align: left; }
        .bcr-num input { flex: none; width: 76px; height: 36px; box-sizing: border-box; border: none; background: transparent;
            border-radius: 10px; padding: 0; font-family: inherit; font-size: calc(15px * var(--app-font-scale, 1));
            font-weight: 600; text-align: right; outline: none; color: #111113; -webkit-appearance: none; appearance: none; }
        .bcr-num input::-webkit-outer-spin-button, .bcr-num input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        .bcr-num input:focus { background: #f5f5f7; }
        /* 基础页第一项：气泡名称 */
        .bcr-name-row { min-height: 50px; }
        .bcr-name-row label { flex: none; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700; }
        .bcr-name-row input { flex: 1 1 auto; width: auto; min-width: 0; margin-left: 10px; padding: 0 8px; margin-right: -8px;
            text-align: right; font-weight: 500; }
        .bcr-name-row input::placeholder { color: #c7c7cc; font-weight: 400; opacity: 1; }
        .bcr-arrow-row { display: flex; gap: 8px; justify-content: center; padding: 10px 18px 4px; }
        .bcr-arrow { border: none; background: #f2f2f4; color: #111113; border-radius: 12px;
            width: 42px; height: 36px; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer; }
        .bcr-arrow:active { transform: scale(.92); background: #e8e8eb; }
        .bcr-sticker-tools { display: flex; flex-direction: column; gap: 0; border-top: 1px solid rgba(0,0,0,0.06); }
        .bcr-sticker-tools #bcr-stkxy { width: 100%; }
        .bcr-stk-size { display: flex; align-items: center; padding: 8px 18px 14px; }
        .bcr-stk-size .bcr-size-slider { flex: 1; width: auto; min-width: 0; }
        .bcr-css { display: block; width: calc(100% - 36px); box-sizing: border-box; margin: 10px 18px 14px; border: none;
            background: #f5f5f7; border-radius: 14px; padding: 12px; font-size: calc(12px * var(--app-font-scale, 1));
            font-family: Consolas, Menlo, monospace; line-height: 1.5; color: #111113; outline: none;
            resize: vertical; min-height: 120px; }
        .bcr-css:focus { box-shadow: 0 0 0 2px rgba(17,17,19,0.14); }
        .bcr-ktheme-btn { width: 100%; border: none; background: #f2f2f4; color: #111113;
            border-radius: 18px; padding: 11px; font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer; }
        .bcr-ktheme-btn:active { transform: scale(.98); }
        /* 预览区：复用聊天页消息区宽度（左右各 10px）、头像大小和 15px 字号；气泡可在预览里直接拖动 */
        .bcr-preview-card { flex: none; margin: 0; padding: 0; background: transparent; box-shadow: none; border-radius: 0; }
        .bcr-preview { padding: 8px 10px 12px; background: transparent;
            display: flex; flex-direction: column; justify-content: center; gap: 10px; min-height: 0; }
        .bcr-row { display: flex; align-items: flex-start; width: 100%; }
        .bcr-row.sent { flex-direction: row-reverse; }
        .bcr-avatar-wrap { position: relative; flex-shrink: 0; }
        .bcr-avatar { display: block; width: var(--chat-avatar-size, 36px); height: var(--chat-avatar-size, 36px);
            border-radius: var(--chat-avatar-radius, 50%); object-fit: cover; background: #f5f5f7; }
        .bcr-bubble { display: block; box-sizing: border-box; border-style: solid; border-color: transparent; border-image-repeat: stretch;
            margin: 0 8px; max-width: 75%; font-size: calc(15px * var(--app-font-scale, 1)); line-height: 1.4; word-break: break-word;
            white-space: pre-wrap; position: relative; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.11)); touch-action: none; }
        .bcr-bubble .bubble-content { display: inline-block; }
        .bcr-default-bubble { display: block; box-sizing: border-box; max-width: 75%; margin: 0 8px; padding: 9px 13px; border-radius: 18px;
            background: #f1f1f4; color: #111113; border: none; box-shadow: none; position: relative;
            font-size: calc(15px * var(--app-font-scale, 1)); line-height: 1.4;
            word-break: break-word; white-space: pre-wrap; touch-action: none; }
        .bcr-default-bubble.sent { background: #111113; color: #ffffff; border-radius: 18px 18px 5px 18px; }
        .bcr-default-bubble.received { border-radius: 18px 18px 18px 5px; }
        .bcr-stk { position: absolute; z-index: 5; pointer-events: auto; cursor: grab; touch-action: none;
            user-select: none; -webkit-user-select: none; -webkit-user-drag: none; -webkit-touch-callout: none;
            filter: drop-shadow(0 2px 4px rgba(0,0,0,0.16)); }
        .bcr-stk:active { cursor: grabbing; }
        /* 贴纸库：跟设置 App 一致的白色圆角方格 + 右上角管理 */
        .bcr-stk-lib-head { display: flex; align-items: center; justify-content: space-between; padding: 4px 4px 0; min-height: 26px; }
        .bcr-stk-lib-head > span { font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600; color: #111113; }
        .bcr-stk-lib-manage { border: none; background: transparent; color: #8e8e93; padding: 4px 2px; cursor: pointer;
            font-family: inherit; font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 500; }
        .bcr-stk-lib-manage.on { color: #111113; font-weight: 600; }
        .bcr-stk-lib { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
        .bcr-stk-lib-empty { grid-column: 1 / -1; min-height: 72px; border-radius: 16px; background: rgba(17,17,19,0.04);
            color: #8e8e93; font-size: calc(12px * var(--app-font-scale, 1)); display: flex; align-items: center; justify-content: center; }
        .bcr-stk-tile { position: relative; aspect-ratio: 1; display: flex; align-items: center; justify-content: center;
            box-sizing: border-box; padding: 8px; border-radius: 16px; border: none; background: #fff;
            box-shadow: 0 4px 12px rgba(33,28,32,0.05); overflow: hidden; cursor: pointer;
            -webkit-tap-highlight-color: transparent; }
        .bcr-stk-tile img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; pointer-events: none; }
        .bcr-stk-check { position: absolute; top: 6px; right: 6px; width: 20px; height: 20px; box-sizing: border-box;
            border-radius: 50%; border: 1.5px solid #c7c7cc; background: #fff; display: none;
            align-items: center; justify-content: center; font-size: 12px; font-weight: 700; line-height: 1; color: #fff; }
        .bcr-stk-lib.managing .bcr-stk-tile .bcr-stk-check { display: flex; }
        .bcr-stk-tile.picked .bcr-stk-check { background: #111113; border-color: #111113; }
        .bcr-stk-tile.picked .bcr-stk-check::after { content: '✓'; }
        .bcr-stk-lib-bar { display: none; gap: 10px; }
        .bcr-stk-lib-del { flex: 1; height: 44px; border: none; border-radius: 22px; background: #111113; color: #fff;
            font-family: inherit; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer; }
        .bcr-stk-lib-del:disabled { background: #e5e5ea; color: #a1a1a6; cursor: default; }
        /* 删除确认：只有标题 + 取消/删除两个按钮 */
        .bcr-confirm-mask { position: fixed; inset: 0; z-index: 30; background: rgba(0,0,0,0.35);
            display: flex; align-items: center; justify-content: center; padding: 24px; box-sizing: border-box; }
        .bcr-confirm-card { width: 100%; max-width: 280px; background: #fff; border-radius: 22px; padding: 22px 16px 14px;
            box-sizing: border-box; box-shadow: 0 16px 40px rgba(0,0,0,0.18); }
        .bcr-confirm-title { text-align: center; font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 600; color: #111113; margin-bottom: 18px; }
        .bcr-confirm-btns { display: flex; gap: 10px; }
        .bcr-confirm-btns button { flex: 1; height: 42px; border: none; border-radius: 21px; cursor: pointer;
            font-family: inherit; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; }
        .bcr-confirm-btns #bcr-stk-confirm-cancel { background: #f2f2f4; color: #111113; }
        .bcr-confirm-btns #bcr-stk-confirm-ok { background: #111113; color: #fff; }
        /* 拉伸区域 / 内容区域 编辑器：纯文字子标签 + 浅灰画布 */
        .bcr-slice-tabs { display: flex; gap: 0; margin: 0 18px 10px; padding: 0; border-radius: 0; background: transparent;
            border-bottom: 1px solid rgba(0,0,0,0.06); }
        .bcr-slice-tab { position: relative; flex: 1; border: none; border-radius: 0; padding: 6px 4px 10px; cursor: pointer;
            font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 600; color: #8e8e93; background: transparent; }
        .bcr-slice-tab.on { color: #111113; font-weight: 700; background: transparent; box-shadow: none; }
        .bcr-slice-tab.on::after { content: ''; position: absolute; left: 50%; bottom: -1px; width: 24px; height: 2px; transform: translateX(-50%);
            border-radius: 2px; background: #111113; }
        .bcr-slice-stage { position: relative; background: #f5f5f7; border-radius: 16px; border: none; padding: 10px; margin: 0 14px 14px; text-align: center; overflow: hidden; }
        .bcr-slice-empty { padding: 28px 0; color: #8e8e93; font-size: calc(12px * var(--app-font-scale, 1)); }
        .bcr-slice-wrap { position: relative; display: inline-block; max-width: 100%; vertical-align: top; user-select: none;
            -webkit-user-select: none; touch-action: none; }
        .bcr-slice-wrap > img { display: block; max-width: 100%; max-height: 240px; pointer-events: none; -webkit-user-drag: none; }
        .bcr-slice-overlay { position: absolute; inset: 0; overflow: visible; }
        .bcr-slice-box { position: absolute; border: 2px dashed #111113; background: rgba(17,17,19,0.05); border-radius: 4px;
            box-sizing: border-box; pointer-events: none; }
        .bcr-slice-hit { position: absolute; z-index: 2; touch-action: none; }
        .bcr-slice-hit.v { top: 0; bottom: 0; width: 26px; margin-left: -13px; cursor: ew-resize; }
        .bcr-slice-hit.h { left: 0; right: 0; height: 26px; margin-top: -13px; cursor: ns-resize; }
        .bcr-slice-hit.v::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; width: 0;
            transform: translateX(-1px); border-left: 2px dashed #111113; }
        .bcr-slice-hit.h::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 0;
            transform: translateY(-1px); border-top: 2px dashed #111113; }
        .bcr-slice-hit::after { content: ''; position: absolute; left: 50%; top: 50%; width: 8px; height: 8px;
            margin: -4px 0 0 -4px; border-radius: 50%; background: #fff; border: 2px solid #111113;
            box-shadow: 0 2px 6px rgba(0,0,0,0.18); }
        .bcr-slice-overlay.mode-stretch .bcr-slice-box,
        .bcr-slice-overlay.mode-stretch .bcr-slice-hit[data-mode="content"] { display: none; }
        .bcr-slice-overlay.mode-content .bcr-slice-hit[data-mode="stretch"] { display: none; }
        .bcr-artscale { margin: 0 14px 14px; padding: 2px 14px 10px; background: #f5f5f7; border-radius: 16px; box-sizing: border-box; }
        .bcr-artscale-head { padding: 9px 0 3px; font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 700; color: #111113; }
        .bcr-artscale-mode { display: flex; background: #e9e9ee; border-radius: 12px; padding: 2px; margin: 3px 0 2px; }
        .bcr-artscale-mode button { flex: 1; height: 32px; border: none; border-radius: 10px; background: transparent;
            font-family: inherit; font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 600; color: #6e6e73; cursor: pointer; }
        .bcr-artscale-mode button.on { background: #111113; color: #ffffff; }
        .bcr-artscale.mode-stretch .bcr-artscale-head:not(:first-child),
        .bcr-artscale.mode-stretch .bcr-artscale-row { display: none; }
        .bcr-artscale-row { display: flex; align-items: center; gap: 10px; min-height: 36px; }
        .bcr-artscale-row > span { flex: none; width: 64px; font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 500; color: #6e6e73; }
        .bcr-artscale-row .bcr-size-slider { flex: 1; width: auto; min-width: 0; }
        .bcr-artscale-row > em { flex: none; width: 44px; text-align: right; font-style: normal; font-size: calc(13px * var(--app-font-scale, 1));
            font-weight: 600; color: #111113; font-variant-numeric: tabular-nums; }
        .bcr-mini-btn { border: none; background: #f2f2f4; color: #111113; border-radius: 999px; padding: 6px 12px;
            font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer; }
        /* 气泡大小滑杆：普通细轨道 + 黑色圆点，纯 CSS 无液态玻璃 / 无动画，滚动和拖动更省 */
        .bcr-size-slider { width: 100%; margin: 0; accent-color: #111113; }
        #bubble-creator-overlay .bcr-size-slider {
            -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 24px;
            margin: 0; padding: 0; border: 0; outline: none; background: transparent; cursor: pointer;
            --lg-fill: 0%; --lg-accent: #111113; --lg-track: #e2e2e7;
        }
        #bubble-creator-overlay .bcr-size-slider::-webkit-slider-runnable-track {
            height: 4px; border-radius: 2px; background: #e2e2e7; box-shadow: none;
        }
        #bubble-creator-overlay .bcr-size-slider::-webkit-slider-thumb {
            -webkit-appearance: none; appearance: none; width: 18px; height: 18px; margin-top: -7px;
            border: none; border-radius: 50%; background: #111113; box-shadow: none;
            transition: none; transform: none;
        }
        #bubble-creator-overlay .bcr-size-slider:active::-webkit-slider-thumb {
            transform: none; background: #111113; box-shadow: none;
            -webkit-backdrop-filter: none; backdrop-filter: none;
        }
        #bubble-creator-overlay .bcr-size-slider::-moz-range-track {
            height: 4px; border-radius: 2px; background: #e2e2e7; box-shadow: none;
        }
        #bubble-creator-overlay .bcr-size-slider::-moz-range-progress {
            height: 4px; border-radius: 2px; background: #111113;
        }
        #bubble-creator-overlay .bcr-size-slider::-moz-range-thumb {
            width: 18px; height: 18px; border: none; border-radius: 50%; background: #111113; box-shadow: none;
        }
    `;
    document.head.appendChild(st);

    const ov = document.createElement('div');
    ov.id = 'bubble-library-overlay';
    ov.innerHTML = `
        <div class="blo-header">
            <button class="blo-back" id="blo-back">‹</button>
            <div class="blo-title" id="blo-title">气泡库</div>
            <div class="blo-actions">
                <button class="blo-baobao" id="blo-baobao" aria-label="豹宝图标"><img src="assets/baobao-icons/svg/thin/seal-face.svg" alt=""></button>
                <button class="blo-plus" id="blo-plus" aria-label="创建气泡">＋</button>
            </div>
        </div>
        <div class="blo-search"><input id="blo-search" type="text" placeholder="搜索气泡名字"></div>
        <div class="blo-grid" id="blo-grid"></div>
        <input type="file" id="blo-file" accept=".ktheme,.zip,image/png" multiple style="display:none">`;
    document.body.appendChild(ov);

    /* ── 豹宝图标图库（压在气泡库上面）── */
    const bbp = document.createElement('div');
    bbp.id = 'baobao-picker-overlay';
    bbp.innerHTML = `
        <div class="bbp-header">
            <button class="blo-back" id="bbp-back">‹</button>
            <div class="blo-title">豹宝图标</div>
            <div class="bbp-count" id="bbp-count">0</div>
        </div>
        <div class="bbp-search"><input id="bbp-search" type="text" placeholder="搜索图标名字，比如 搜索、睡觉"></div>
        <div class="bbp-styles" id="bbp-styles"></div>
        <div class="bbp-grid" id="bbp-grid"></div>
        <div class="bbp-footer">图标：豹宝图标 by @唐幡 · CC BY-NC 4.0 · 仅限非商业使用</div>`;
    document.body.appendChild(bbp);

    const bbpp = document.createElement('div');
    bbpp.id = 'bbp-preview';
    bbpp.innerHTML = `
        <div class="bbp-preview-card">
            <div class="bbp-preview-icon" id="bbp-preview-icon"></div>
            <div class="bbp-preview-name" id="bbp-preview-name"></div>
            <div class="bbp-preview-meta" id="bbp-preview-meta"></div>
            <button type="button" class="bbp-preview-close" id="bbp-preview-close">关闭</button>
        </div>`;
    document.body.appendChild(bbpp);

    /* ── 气泡创建页（全屏，压在气泡库上面）── */
    const cr = document.createElement('div');
    cr.id = 'bubble-creator-overlay';
    cr.innerHTML = `
        <div class="bcr-header">
            <button class="blo-back" id="bcr-back" aria-label="返回">‹</button>
            <div class="bcr-title-text">创建气泡</div>
            <button type="button" class="bcr-save-top" id="bcr-save-big">创建</button>
        </div>
        <div class="bcr-tabs-wrap">
            <div class="bcr-tabs" id="bcr-tabs">
                <button type="button" class="bcr-tab bcr-mode-up on" data-tab="basic">基础</button>
                <button type="button" class="bcr-tab bcr-mode-up" data-tab="shape">拉伸</button>
                <button type="button" class="bcr-tab bcr-mode-up" data-tab="sticker">贴纸</button>
                <button type="button" class="bcr-tab bcr-mode-css" data-tab="css">样式</button>
            </div>
        </div>
        <div class="bcr-preview-dock">
            <div class="bcr-card bcr-preview-card">
                <div class="bcr-preview" id="bcr-preview"></div>
            </div>
        </div>
        <div class="bcr-body">
            <div class="bcr-panel bcr-mode-up active" data-panel="basic">
                <div class="bcr-card bcr-group" id="bcr-basic-group">
                    <div class="bcr-num bcr-name-row">
                        <label for="bcr-title">气泡名称</label>
                        <input type="text" id="bcr-title" maxlength="12" placeholder="未命名" autocomplete="off" aria-label="气泡名称">
                    </div>
                    <div class="bcr-subsection" id="bcr-sec-bgimg">
                        <div class="bcr-num bcr-picker-row" id="bcr-up-send" role="button" tabindex="0" aria-label="选择气泡背景图">
                            <span class="bcr-up-label">气泡背景图</span>
                            <span class="bcr-picker-right"><span class="bcr-up-val" id="bcr-up-send-val">未上传</span><span class="bcr-chev bcr-chev-static">›</span></span>
                        </div>
                        <input type="file" id="bcr-file-send" accept="image/png,image/webp,image/jpeg" style="display:none">
                    </div>
                    <div class="bcr-subsection" id="bcr-sec-bubblescale">
                        <div class="bcr-head bcr-head-static">
                            <span>气泡大小</span>
                            <span class="bcr-head-value">
                                <input type="number" class="bcr-size-num" id="bcr-bubblesize-num" min="50" max="150" step="5" value="100" inputmode="numeric">
                                <span class="bcr-size-unit">%</span>
                            </span>
                        </div>
                        <div class="bcr-size-row">
                            <input type="range" class="bcr-size-slider lgr-skip" id="bcr-bubblesize" min="50" max="150" step="5" value="100">
                        </div>
                    </div>
                    <div class="bcr-subsection bcr-collapsible" id="bcr-sec-bubblepos">
                        <div class="bcr-head"><span>气泡位置</span><span class="bcr-chev">›</span></div>
                        <div class="bcr-card-body">
                            <div class="bcr-num-row" id="bcr-bubblepos"></div>
                        </div>
                    </div>
                </div>
            </div>
            <div class="bcr-panel bcr-mode-up" data-panel="shape">
                <div class="bcr-card bcr-group" id="bcr-shape-group">
                    <div class="bcr-subsection bcr-collapsible" id="bcr-sec-slice">
                        <div class="bcr-head"><span>拉伸区域</span><span class="bcr-chev">›</span></div>
                        <div class="bcr-card-body">
                            <div class="bcr-slice-tabs">
                                <button type="button" class="bcr-slice-tab on" data-smode="stretch">修改拉伸区域</button>
                                <button type="button" class="bcr-slice-tab" data-smode="content">修改内容区域</button>
                            </div>
                            <div class="bcr-slice-stage" id="bcr-slice-editor"></div>
                            <div class="bcr-artscale" id="bcr-artscale" style="display:none">
                                <div class="bcr-artscale-head">多行气泡处理</div>
                                <div class="bcr-artscale-mode" id="bcr-multimode">
                                    <button type="button" data-mmode="auto" class="on">放大头尾</button>
                                    <button type="button" data-mmode="stretch">拉伸范围</button>
                                </div>
                                <div class="bcr-artscale-head">单行气泡</div>
                                <div class="bcr-artscale-row"><span>左边图案</span><input type="range" class="bcr-size-slider lgr-skip" data-art="oneL" min="50" max="180" step="5" value="100" aria-label="单行气泡左边图案大小"><em data-art-val="oneL">100%</em></div>
                                <div class="bcr-artscale-row"><span>右边图案</span><input type="range" class="bcr-size-slider lgr-skip" data-art="oneR" min="50" max="180" step="5" value="100" aria-label="单行气泡右边图案大小"><em data-art-val="oneR">100%</em></div>
                                <div class="bcr-artscale-head">多行气泡</div>
                                <div class="bcr-artscale-row"><span>左边图案</span><input type="range" class="bcr-size-slider lgr-skip" data-art="multiL" min="50" max="180" step="5" value="100" aria-label="多行气泡左边图案大小"><em data-art-val="multiL">100%</em></div>
                                <div class="bcr-artscale-row"><span>右边图案</span><input type="range" class="bcr-size-slider lgr-skip" data-art="multiR" min="50" max="180" step="5" value="100" aria-label="多行气泡右边图案大小"><em data-art-val="multiR">100%</em></div>
                            </div>
                        </div>
                    </div>
                    <div class="bcr-subsection bcr-collapsible" id="bcr-sec-textpad">
                        <div class="bcr-head"><span>文字位置</span><span class="bcr-chev">›</span></div>
                        <div class="bcr-card-body">
                            <div class="bcr-num-row" id="bcr-textpad"></div>
                        </div>
                    </div>
                    <div class="bcr-subsection bcr-collapsible" id="bcr-sec-bgadj">
                        <div class="bcr-head"><span>背景调整</span><span class="bcr-chev">›</span></div>
                        <div class="bcr-card-body">
                            <div class="bcr-num-row" id="bcr-bgadj"></div>
                        </div>
                    </div>
                </div>
            </div>
            <div class="bcr-panel bcr-mode-up" data-panel="sticker">
                <div class="bcr-card" id="bcr-sec-sticker">
                    <div class="bcr-head"><span>贴纸</span><button type="button" class="bcr-mini-btn" id="bcr-sticker-del" style="display:none">移除贴纸</button></div>
                    <div class="bcr-card-body">
                        <div class="bcr-num bcr-upload-row" id="bcr-up-sticker" role="button" tabindex="0" aria-label="选择贴纸">
                            <span class="bcr-up-label">贴纸图片</span>
                            <span class="bcr-picker-right"><span class="bcr-up-val" id="bcr-up-sticker-val">未上传</span><span class="bcr-chev bcr-chev-static">›</span></span>
                        </div>
                        <input type="file" id="bcr-file-sticker" accept="image/png,image/webp" style="display:none">
                        <div class="bcr-sticker-tools" id="bcr-sticker-tools" style="display:none">
                            <div class="bcr-num-row" id="bcr-stkxy"></div>
                            <div class="bcr-arrow-row">
                                <button type="button" class="bcr-arrow" id="bcr-stk-left" aria-label="左移">←</button>
                                <button type="button" class="bcr-arrow" id="bcr-stk-up" aria-label="上移">↑</button>
                                <button type="button" class="bcr-arrow" id="bcr-stk-down" aria-label="下移">↓</button>
                                <button type="button" class="bcr-arrow" id="bcr-stk-right" aria-label="右移">→</button>
                            </div>
                            <div class="bcr-stk-size">
                                <input type="range" class="bcr-size-slider lgr-skip" id="bcr-stksize" min="5" max="90" value="32">
                            </div>
                        </div>
                    </div>
                </div>
                <div class="bcr-stk-lib-head">
                    <span>贴纸库</span>
                    <button type="button" class="bcr-stk-lib-manage" id="bcr-stk-manage">管理</button>
                </div>
                <div class="bcr-stk-lib" id="bcr-stk-library"></div>
                <div class="bcr-stk-lib-bar" id="bcr-stk-lib-bar">
                    <button type="button" class="bcr-stk-lib-del" id="bcr-stk-lib-del" disabled>删除</button>
                </div>
            </div>
            <div class="bcr-panel bcr-mode-css" data-panel="css">
                <div class="bcr-card" id="bcr-sec-css">
                    <div class="bcr-head"><span>自定义 CSS</span></div>
                    <div class="bcr-card-body">
                        <div class="bcr-num bcr-name-row">
                            <label for="bcr-title-css">气泡名称</label>
                            <input type="text" id="bcr-title-css" maxlength="12" placeholder="未命名" autocomplete="off" aria-label="气泡名称">
                        </div>
                        <textarea class="bcr-css" id="bcr-css" rows="8" spellcheck="false" placeholder="写 .message-bubble / .message-bubble.sent / .received 的样式"></textarea>
                        <div class="bcr-num bcr-picker-row bcr-row-sep" id="bcr-import-txt" role="button" tabindex="0" aria-label="导入 TXT 或 CSS">
                            <span class="bcr-up-label">导入 TXT / CSS</span>
                            <span class="bcr-picker-right"><span class="bcr-chev bcr-chev-static">›</span></span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <input type="file" id="bcr-file-txtcss" accept=".txt,.csv,.css,text/plain,text/csv,text/css" style="display:none">
        <div class="bcr-confirm-mask" id="bcr-stk-confirm" style="display:none">
            <div class="bcr-confirm-card" role="dialog" aria-modal="true" aria-label="删除贴纸">
                <div class="bcr-confirm-title">删除贴纸</div>
                <div class="bcr-confirm-btns">
                    <button type="button" id="bcr-stk-confirm-cancel">取消</button>
                    <button type="button" id="bcr-stk-confirm-ok">删除</button>
                </div>
            </div>
        </div>`;
    document.body.appendChild(cr);

    /* ── 气泡库事件 ── */
    document.getElementById('blo-back').addEventListener('click', _closeBubbleLibOverlay);
    document.getElementById('blo-search').addEventListener('input', () => _renderBubbleLibGrid(document.getElementById('blo-search').value.trim()));
    document.getElementById('blo-plus').addEventListener('click', _openPlusMenu);
    document.getElementById('blo-file').addEventListener('change', _handleBubbleImport);

    /* ── 加号底部菜单：创建气泡 / 管理聊天预设 ── */
    function _openPlusMenu() {
        let menu = document.getElementById('blo-plus-menu');
        if (!menu) {
            menu = document.createElement('div');
            menu.id = 'blo-plus-menu';
            menu.style.cssText = 'position:fixed;inset:0;z-index:10015;background:rgba(0,0,0,0.35);display:none;align-items:flex-end;justify-content:center;';
            menu.innerHTML = '<div style="width:88%;max-width:360px;margin:0 auto 24px;background:#fff;border-radius:16px;overflow:hidden;">'
                + '<button type="button" id="blo-pm-create" style="display:block;width:100%;padding:16px 0;border:none;border-bottom:0.5px solid rgba(0,0,0,0.08);background:#fff;font-size:calc(15px * var(--app-font-scale, 1));color:#111;cursor:pointer;">创建气泡</button>'
                + '<button type="button" id="blo-pm-import" style="display:block;width:100%;padding:16px 0;border:none;border-bottom:0.5px solid rgba(0,0,0,0.08);background:#fff;font-size:calc(15px * var(--app-font-scale, 1));color:#111;cursor:pointer;">导入气泡</button>'
                + '<button type="button" id="blo-pm-mymanage" style="display:block;width:100%;padding:16px 0;border:none;border-bottom:0.5px solid rgba(0,0,0,0.08);background:#fff;font-size:calc(15px * var(--app-font-scale, 1));color:#111;cursor:pointer;">管理气泡</button>'
                + '<button type="button" id="blo-pm-manage" style="display:block;width:100%;padding:16px 0;border:none;background:#fff;font-size:calc(15px * var(--app-font-scale, 1));color:#111;cursor:pointer;">管理气泡预设</button>'
                + '<button type="button" id="blo-pm-cancel" style="display:block;width:calc(100% - 16px);margin:8px;padding:14px 0;border:none;border-radius:16px;background:#f2f3f7;font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;color:#111;cursor:pointer;">取消</button>'
                + '</div>';
            document.body.appendChild(menu);
            menu.addEventListener('click', (e) => { if (e.target === menu) menu.style.display = 'none'; });
            menu.querySelector('#blo-pm-cancel').addEventListener('click', () => { menu.style.display = 'none'; });
            menu.querySelector('#blo-pm-create').addEventListener('click', () => {
                menu.style.display = 'none';
                _openBubbleCreator();
            });
            menu.querySelector('#blo-pm-import').addEventListener('click', () => {
                menu.style.display = 'none';
                document.getElementById('blo-file').click();
            });
            menu.querySelector('#blo-pm-mymanage').addEventListener('click', () => {
                menu.style.display = 'none';
                _openBubbleManage();
            });
            menu.querySelector('#blo-pm-manage').addEventListener('click', () => {
                menu.style.display = 'none';
                if (typeof openManagePresetsModal === 'function') openManagePresetsModal();
                else showToast('预设管理组件未加载');
            });
        }
        menu.style.display = 'flex';
    }

    /* ── 豹宝图标图库事件 ── */
    document.getElementById('blo-baobao').addEventListener('click', _bbpOpen);
    document.getElementById('bbp-back').addEventListener('click', _bbpClose);
    document.getElementById('bbp-search').addEventListener('input', (e) => {
        _bbpQuery = e.target.value.trim();
        _bbpRenderGrid();
    });
    document.getElementById('bbp-styles').addEventListener('click', (e) => {
        const chip = e.target.closest('.bbp-chip');
        if (!chip) return;
        _bbpStyle = chip.dataset.style;
        _bbpRenderStyles();
        _bbpRenderGrid();
    });
    document.getElementById('bbp-grid').addEventListener('click', (e) => {
        const tile = e.target.closest('.bbp-tile');
        if (tile) _bbpShowPreview(tile.dataset.name);
    });
    document.getElementById('bbp-preview-close').addEventListener('click', _bbpClosePreview);
    bbpp.addEventListener('click', (e) => { if (e.target === bbpp) _bbpClosePreview(); });

    /* ── 创建页事件 ── */
    document.getElementById('bcr-back').addEventListener('click', _closeBubbleCreator);
    document.getElementById('bcr-save-big').addEventListener('click', _blSaveCreated);
    /* 旧 CSS 气泡编辑面板里的 TXT / CSS 导入 */
    document.getElementById('bcr-import-txt').addEventListener('click', () => document.getElementById('bcr-file-txtcss').click());
    document.getElementById('bcr-up-send').addEventListener('click', () => document.getElementById('bcr-file-send').click());
    document.getElementById('bcr-up-sticker').addEventListener('click', () => document.getElementById('bcr-file-sticker').click());
    document.getElementById('bcr-file-send').addEventListener('change', e => _blHandleBubbleUpload(e, 'send'));
    document.getElementById('bcr-file-sticker').addEventListener('change', e => _blHandleBubbleUpload(e, 'sticker'));
    document.getElementById('bcr-sticker-del').addEventListener('click', e => {
        e.stopPropagation();
        _blRemoveActiveSticker();
        _blRenderCreatorTools();
    });
    /* 贴纸库：普通模式点贴纸就再贴一张到气泡上（可重复贴多张）；管理模式多选后删除 */
    document.getElementById('bcr-stk-library').addEventListener('click', e => {
        const tile = e.target && e.target.closest ? e.target.closest('.bcr-stk-tile') : null;
        if (!tile) return;
        const item = _getBubbleStickerLibrary().find(x => x.id === tile.dataset.id);
        if (!item) return;
        if (_blStkManageMode) {
            if (_blStkManagePick.has(item.id)) _blStkManagePick.delete(item.id);
            else _blStkManagePick.add(item.id);
            _blRenderStickerLibrary();
        } else {
            _blAddSticker(item.src, item.id);
            _blRenderCreatorTools();
        }
    });
    document.getElementById('bcr-stk-manage').addEventListener('click', () => {
        if (!_getBubbleStickerLibrary().length) return;
        _blStkManageMode = !_blStkManageMode;
        _blStkManagePick.clear();
        _blRenderStickerLibrary();
    });
    document.getElementById('bcr-stk-lib-del').addEventListener('click', () => {
        if (!_blStkManagePick.size) return;
        const mask = document.getElementById('bcr-stk-confirm');
        if (mask) mask.style.display = 'flex';
    });
    document.getElementById('bcr-stk-confirm-cancel').addEventListener('click', () => {
        const mask = document.getElementById('bcr-stk-confirm');
        if (mask) mask.style.display = 'none';
    });
    document.getElementById('bcr-stk-confirm-ok').addEventListener('click', () => {
        const mask = document.getElementById('bcr-stk-confirm');
        if (mask) mask.style.display = 'none';
        _blDeletePickedStickers();
    });
    document.getElementById('bcr-stk-confirm').addEventListener('click', e => {
        if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
    });
    /* 分类标签切换：基础 / 拉伸 / 贴纸 */
    document.querySelectorAll('#bcr-tabs .bcr-tab').forEach(btn => {
        btn.addEventListener('click', () => _blSetCreatorTab(btn.dataset.tab));
    });
    /* 气泡名称：位于「基础」第一行；旧 CSS 气泡的样式面板里也有一个同名输入框 */
    const _blBindNameInput = (inp, other) => {
        if (!inp) return;
        inp.addEventListener('input', () => {
            _blCreate.name = inp.value;
            if (other && other.value !== inp.value) other.value = inp.value;
        });
        inp.addEventListener('focus', () => { try { inp.select(); } catch (e) { /* 忽略 */ } });
        inp.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
        });
    };
    _blBindNameInput(document.getElementById('bcr-title'), document.getElementById('bcr-title-css'));
    _blBindNameInput(document.getElementById('bcr-title-css'), document.getElementById('bcr-title'));
    document.getElementById('bcr-stksize').addEventListener('input', e => {
        const v = Math.max(5, Math.min(90, Number(e.target.value) || 32));
        if (!_blActiveSticker()) return;
        _blSetStickerProp('stickerScale', v);
        const numEl = document.querySelector('#bcr-stkxy .bcr-num[data-key="stickerScale"] input');
        if (numEl) numEl.value = v;
        _blRenderCreatorPreview();
    });
    const bsRange = document.getElementById('bcr-bubblesize');
    const bsNum = document.getElementById('bcr-bubblesize-num');
    if (bsRange) bsRange.addEventListener('input', e => _blSetBubbleScale(e.target.value));
    document.querySelectorAll('#bcr-artscale input[data-art]').forEach(inp => {
        inp.addEventListener('input', e => {
            const key = e.target.dataset.art;
            if (!key) return;
            const n = Math.max(40, Math.min(200, Math.round(Number(e.target.value) || 100)));
            _blCreate.artScale = _blNormalizeArtScale({ ...(_blCreate.artScale || {}), [key]: n });
            _blSyncArtScaleUi();
            _blRenderCreatorPreview();
        });
    });
    document.querySelectorAll('#bcr-multimode button[data-mmode]').forEach(btn => {
        btn.addEventListener('click', () => {
            _blCreate.multiMode = _blNormalizeMultiMode(btn.dataset.mmode);
            _blSyncArtScaleUi();
            _blRenderCreatorPreview();
        });
    });
    if (bsNum) {
        bsNum.addEventListener('input', e => {
            if (String(e.target.value).trim() === '') return;
            const n = Number(e.target.value);
            if (!Number.isFinite(n)) return;
            const v = Math.max(50, Math.min(150, Math.round(n)));
            _blCreate.bubbleScale = v;
            _blSyncBubbleScaleSlider(v);
            _blRenderCreatorPreview();
            _blSyncSliceEditor();
        });
        const commitScale = e => {
            _blSetBubbleScale(e.target.value);
            e.target.value = _blCreate.bubbleScale;
        };
        bsNum.addEventListener('change', commitScale);
        bsNum.addEventListener('blur', commitScale);
    }
    /* 导入 TXT / CSS：只用于旧版纯 CSS 气泡，填进当前编辑框，不再从 CSS 新建气泡 */
    document.getElementById('bcr-file-txtcss').addEventListener('change', async e => {
        const files = Array.from((e.target.files || []));
        e.target.value = '';
        if (!files.length) return;
        const f = files[0];
        const r = new FileReader();
        r.onload = () => {
            const txt = String(r.result || '');
            if (!txt.trim()) { if (typeof showToast === 'function') showToast('这个文件是空的'); return; }
            const ta = document.getElementById('bcr-css');
            if (ta) ta.value = txt;
            _blCreate.customCss = txt;
            _blSyncPreviewCss();
            const nmEl = document.getElementById('bcr-title');
            if (nmEl && !nmEl.value.trim()) {
                nmEl.value = f.name.replace(/\.(txt|csv|css)$/i, '').slice(0, 12);
                _blCreate.name = nmEl.value;
            }
            if (typeof showToast === 'function') showToast('已导入到自定义 CSS');
        };
        r.onerror = () => { if (typeof showToast === 'function') showToast('这个文件读不出来'); };
        r.readAsText(f, 'utf-8');
    });
    document.getElementById('bcr-css').addEventListener('input', e => {
        _blCreate.customCss = e.target.value;
        _blSyncPreviewCss();
    });
    const nudge = (dx, dy) => {
        if (!_blActiveSticker()) return;
        _blSetStickerProp('stickerX', _blGetStickerProp('stickerX') + dx);
        _blSetStickerProp('stickerY', _blGetStickerProp('stickerY') + dy);
        _blSyncCreatorNumFields();
        _blRenderCreatorPreview();
    };
    document.getElementById('bcr-stk-left').addEventListener('click', () => nudge(-2, 0));
    document.getElementById('bcr-stk-right').addEventListener('click', () => nudge(2, 0));
    document.getElementById('bcr-stk-up').addEventListener('click', () => nudge(0, -2));
    document.getElementById('bcr-stk-down').addEventListener('click', () => nudge(0, 2));
    document.querySelectorAll('#bcr-sec-slice .bcr-slice-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            _blCreate.sliceMode = btn.dataset.smode === 'content' ? 'content' : 'stretch';
            _blSyncSliceEditor();
        });
    });
    document.getElementById('bcr-slice-editor').addEventListener('pointerdown', _blSlicePointerDown);
    _blBindPreviewBubbleDrag();
    /* 分组头点击折叠 / 展开（气泡位置、拉伸区域、文字位置、背景调整） */
    document.querySelectorAll('#bubble-creator-overlay .bcr-collapsible > .bcr-head').forEach(head => {
        head.addEventListener('click', e => {
            if (e.target.closest('button, input, select, textarea, a')) return;
            const sec = head.closest('.bcr-collapsible');
            if (sec) sec.classList.toggle('collapsed');
        });
    });
    /* 设置行支持键盘回车/空格触发选择文件 */
    ['bcr-up-send', 'bcr-up-sticker', 'bcr-import-txt'].forEach(id => {
        const row = document.getElementById(id);
        if (!row) return;
        row.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); }
        });
    });

    _blBuildCreatorFields();
    _blOverlayReady = true;
}

/* 数值输入框（label + number input）：输入时夹到范围内，失焦时回写夹紧后的值 */
function _blNumField(label, value, min, max, onInput) {
    const wrap = document.createElement('div');
    wrap.className = 'bcr-num';
    const lab = document.createElement('label');
    lab.textContent = label;
    const inp = document.createElement('input');
    inp.type = 'number'; inp.min = min; inp.max = max; inp.step = 1;
    const clamp = v => Math.min(max, Math.max(min, v));
    let last = clamp(Number(value) || 0);
    inp.value = last;
    const commit = (raw, rewrite) => {
        const n = Number(raw);
        if (!Number.isFinite(n)) return;
        const v = clamp(n);
        last = v;
        if (rewrite) inp.value = v;
        onInput(v);
    };
    inp.addEventListener('focus', () => {
        const n = Number(inp.value);
        if (Number.isFinite(n)) last = clamp(n);
    });
    inp.addEventListener('input', () => {
        const raw = String(inp.value).trim();
        if (raw === '' || raw === '-' || raw === '+' || raw === '.') return;
        commit(raw, false);
    });
    inp.addEventListener('change', () => {
        const raw = String(inp.value).trim();
        if (raw === '') { inp.value = last; onInput(last); return; }
        commit(raw, true);
    });
    inp.addEventListener('blur', () => {
        const raw = String(inp.value).trim();
        if (raw === '') { inp.value = last; return; }
        const n = Number(raw);
        inp.value = Number.isFinite(n) ? clamp(n) : last;
    });
    wrap.appendChild(lab); wrap.appendChild(inp);
    return wrap;
}

/* 一次性构建：背景调整 / 文字位置 / 贴纸 X·Y·大小 数值控件 */
function _blBuildCreatorFields() {
    const bgBox = document.getElementById('bcr-bgadj');
    if (bgBox && !bgBox.childElementCount) {
        [['左右移动', 'bgOX', -50, 50], ['上下移动', 'bgOY', -50, 50],
         ['左右压缩', 'bgSX', 50, 200], ['上下压缩', 'bgSY', 50, 200]].forEach(([label, key, min, max]) => {
            const f = _blNumField(label, _blCreate[key], min, max, v => {
                _blCreate[key] = v;
                _blScheduleBgAdjust();
            });
            f.dataset.key = key;
            bgBox.appendChild(f);
        });
    }
    const tpBox = document.getElementById('bcr-textpad');
    if (tpBox && !tpBox.childElementCount) {
        [['上', 't'], ['右', 'r'], ['下', 'b'], ['左', 'l']].forEach(([label, key]) => {
            const f = _blNumField(label, _blCreate.textPad[key], -60, 60, v => {
                _blCreate.textPad[key] = v;
                if (_blCreate.cuts && _blCreate.srcW && _blCreate.srcH) {
                    _blCreate.textBox = _blBoxFromPad(_blCreate.boxCuts || _blCreate.cuts, _blCreate.textPad, _blCreate.srcW, _blCreate.srcH, _blCreate.geoK, 0.04, 0.04);
                }
                _blRenderCreatorPreview();
                _blSyncSliceEditor();
            });
            f.dataset.key = key;
            tpBox.appendChild(f);
        });
    }
    const bpBox = document.getElementById('bcr-bubblepos');
    if (bpBox && !bpBox.childElementCount) {
        [['左右移动', 'bubbleX', 'bcr-bubblepos-x'], ['上下移动', 'bubbleY', 'bcr-bubblepos-y']].forEach(([label, key, id]) => {
            const row = document.createElement('div');
            row.className = 'bcr-pos-row';
            row.dataset.key = key;
            const lab = document.createElement('label');
            lab.textContent = label;
            lab.htmlFor = id;
            const sl = document.createElement('input');
            sl.type = 'range';
            sl.className = 'bcr-size-slider lgr-skip';
            sl.id = id;
            sl.dataset.key = key;
            sl.min = -100; sl.max = 100; sl.step = 1; sl.value = _blClampBubbleOffset(_blCreate[key]);
            sl.addEventListener('input', e => {
                _blCreate[key] = _blClampBubbleOffset(e.target.value);
                _blApplyPreviewBubbleOffset();
            });
            row.appendChild(lab);
            row.appendChild(sl);
            bpBox.appendChild(row);
        });
    }
    const skBox = document.getElementById('bcr-stkxy');
    if (skBox && !skBox.childElementCount) {
        [['X', 'stickerX', 0, 100], ['Y', 'stickerY', 0, 100], ['大小', 'stickerScale', 5, 90]].forEach(([label, key, min, max]) => {
            const f = _blNumField(label, _blGetStickerProp(key), min, max, v => {
                if (!_blActiveSticker()) return;
                _blSetStickerProp(key, v);
                if (key === 'stickerScale') {
                    const sizeEl = document.getElementById('bcr-stksize');
                    if (sizeEl) sizeEl.value = v;
                }
                _blRenderCreatorPreview();
            });
            f.dataset.key = key;
            skBox.appendChild(f);
        });
    }
}

/* 气泡大小：50~150%，同步滑杆/数字框并刷新预览与内容区域框 */
function _blSetBubbleScale(v) {
    const n = Math.max(50, Math.min(150, Math.round(Number(v) || 100)));
    _blCreate.bubbleScale = n;
    _blSyncBubbleScaleSlider(n);
    const num = document.getElementById('bcr-bubblesize-num');
    if (num) num.value = n;
    _blRenderCreatorPreview();
    _blSyncSliceEditor();
}
function _blSyncBubbleScaleSlider(v) {
    const sl = document.getElementById('bcr-bubblesize');
    if (sl) sl.value = v;
}
/* 单行/多行 × 左/右 装饰图案缩放滑杆同步（只有分层异形气泡显示） */
function _blSyncArtScaleUi() {
    const box = document.getElementById('bcr-artscale');
    const hasLayer = !!(_blCreate.layerData && _blCreate.layerData.shellSrc);
    if (box) box.style.display = hasLayer ? 'block' : 'none';
    const s = _blNormalizeArtScale(_blCreate.artScale);
    document.querySelectorAll('#bcr-artscale input[data-art]').forEach(inp => {
        const key = inp.dataset.art;
        if (!key) return;
        const v = s[key];
        if (document.activeElement !== inp) inp.value = String(v);
        const val = document.querySelector(`#bcr-artscale [data-art-val="${key}"]`);
        if (val) val.textContent = v + '%';
    });
    const mm = _blNormalizeMultiMode(_blCreate.multiMode);
    document.querySelectorAll('#bcr-multimode button[data-mmode]').forEach(btn => {
        btn.classList.toggle('on', btn.dataset.mmode === mm);
    });
    const asBox = document.getElementById('bcr-artscale');
    if (asBox) asBox.classList.toggle('mode-stretch', mm === 'stretch');
}

/* 气泡位置：整页可用范围内动态限位（两个预览气泡都必须完整留在页面里，不被裁切） */
function _blGetBubblePosBounds() {
    const lim = _BL_BUBBLE_POS_LIMIT;
    const fallback = { minX: -lim, maxX: lim, minY: -lim, maxY: lim };
    const ov = document.getElementById('bubble-creator-overlay');
    const pv = document.getElementById('bcr-preview');
    if (!ov || !pv) return fallback;
    const or = ov.getBoundingClientRect();
    if (!or.width || !or.height) return fallback;
    const bubbles = [...pv.querySelectorAll('.bcr-bubble, .bcr-default-bubble')];
    if (!bubbles.length) return fallback;
    const curX = _blClampBubbleOffset(_blCreate.bubbleX);
    const curY = _blClampBubbleOffset(_blCreate.bubbleY);
    let loX = -1e9, hiX = 1e9, loY = -1e9, hiY = 1e9, any = false;
    bubbles.forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const baseL = r.left - curX, baseT = r.top - curY;
        const baseR = baseL + r.width, baseB = baseT + r.height;
        loX = Math.max(loX, or.left - baseL);
        hiX = Math.min(hiX, or.right - baseR);
        loY = Math.max(loY, or.top - baseT);
        hiY = Math.min(hiY, or.bottom - baseB);
        any = true;
    });
    if (!any) return fallback;
    let minX = Math.max(-lim, Math.ceil(loX)), maxX = Math.min(lim, Math.floor(hiX));
    let minY = Math.max(-lim, Math.ceil(loY)), maxY = Math.min(lim, Math.floor(hiY));
    if (minX > maxX) { minX = 0; maxX = 0; }
    if (minY > maxY) { minY = 0; maxY = 0; }
    return { minX, maxX, minY, maxY };
}
function _blApplyPreviewBubbleOffset() {
    const x = _blClampBubbleOffset(_blCreate.bubbleX);
    const y = _blClampBubbleOffset(_blCreate.bubbleY);
    document.querySelectorAll('#bcr-preview .bcr-bubble, #bcr-preview .bcr-default-bubble').forEach(el => {
        el.style.left = x + 'px';
        el.style.top = y + 'px';
    });
}
function _blSyncBubblePosSliders() {
    const bx = document.getElementById('bcr-bubblepos-x');
    const by = document.getElementById('bcr-bubblepos-y');
    if (!bx && !by) return;
    const b = _blGetBubblePosBounds();
    let changed = false;
    const sync = (el, key, min, max) => {
        if (!el) return;
        el.min = String(min);
        el.max = String(max);
        let v = _blClampBubbleOffset(_blCreate[key]);
        if (v < min) v = min;
        if (v > max) v = max;
        if (Number(_blCreate[key]) !== v) { _blCreate[key] = v; changed = true; }
        el.value = String(v);
    };
    sync(bx, 'bubbleX', b.minX, b.maxX);
    sync(by, 'bubbleY', b.minY, b.maxY);
    if (changed) _blApplyPreviewBubbleOffset();
}
function _blSyncBubblePosSliderValues() {
    const bx = document.getElementById('bcr-bubblepos-x');
    const by = document.getElementById('bcr-bubblepos-y');
    if (bx) bx.value = String(_blClampBubbleOffset(_blCreate.bubbleX));
    if (by) by.value = String(_blClampBubbleOffset(_blCreate.bubbleY));
}

/* 把状态同步回数值输入框 */
function _blSyncCreatorNumFields() {
    document.querySelectorAll('#bcr-bgadj input, #bcr-textpad input, #bcr-stkxy input').forEach(inp => {
        const box = inp.closest('.bcr-num');
        const key = box && box.dataset.key;
        if (!key) return;
        if (['t', 'r', 'b', 'l'].includes(key)) inp.value = _blCreate.textPad[key];
        else if (['stickerX', 'stickerY', 'stickerScale'].includes(key)) { if (_blActiveSticker()) inp.value = _blGetStickerProp(key); }
        else inp.value = _blCreate[key];
    });
    const sizeEl = document.getElementById('bcr-stksize');
    if (sizeEl && _blActiveSticker()) sizeEl.value = _blGetStickerProp('stickerScale');
    _blSyncBubbleScaleSlider(_blCreate.bubbleScale);
    const bsNum = document.getElementById('bcr-bubblesize-num');
    if (bsNum && document.activeElement !== bsNum) bsNum.value = _blCreate.bubbleScale;
    _blSyncBubblePosSliders();
    _blSyncArtScaleUi();
}

/* ══ 豹宝图标图库（本地图标：assets/baobao-icons） ══ */
function _bbpData() {
    return window.BAOBAO_ICON_DATA || null;
}

function _bbpEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function _bbpAvailableIcons() {
    const data = _bbpData();
    if (!data) return [];
    const q = _bbpQuery.toLowerCase();
    let list = data.icons.filter(i => !q || `${i.label} ${i.name}`.toLowerCase().includes(q));
    if (_bbpStyle.includes('sleep')) list = list.filter(i => i.sleep);
    return list;
}

function _bbpOpen() {
    _ensureBubbleLibOverlay();
    const ov = document.getElementById('baobao-picker-overlay');
    if (!ov) return;
    _bbpStyle = 'thin';
    _bbpQuery = '';
    const si = document.getElementById('bbp-search');
    if (si) si.value = '';
    _bbpRenderStyles();
    _bbpRenderGrid();
    ov.classList.add('visible');
    const grid = document.getElementById('bbp-grid');
    if (grid) grid.scrollTop = 0;
}

function _bbpClose() {
    _bbpClosePreview();
    const ov = document.getElementById('baobao-picker-overlay');
    if (ov) ov.classList.remove('visible');
}

function _bbpStyleList() {
    const data = _bbpData();
    return data && Array.isArray(data.styles) ? data.styles : [];
}

function _bbpStyleLabel(id) {
    const s = _bbpStyleList().find(x => x.id === id);
    return s ? s.label : id;
}

function _bbpRenderStyles() {
    const box = document.getElementById('bbp-styles');
    if (!box) return;
    box.innerHTML = _bbpStyleList().map(s =>
        `<button type="button" class="bbp-chip${s.id === _bbpStyle ? ' active' : ''}" data-style="${_bbpEsc(s.id)}">${_bbpEsc(s.label)}</button>`
    ).join('');
}

function _bbpRenderGrid() {
    const grid = document.getElementById('bbp-grid');
    if (!grid) return;
    const data = _bbpData();
    if (!data) {
        grid.innerHTML = '<div class="bbp-empty">图标数据未加载</div>';
        return;
    }
    const list = _bbpAvailableIcons();
    const counter = document.getElementById('bbp-count');
    if (counter) counter.textContent = String(list.length);
    if (!list.length) {
        grid.innerHTML = '<div class="bbp-empty">没有找到图标</div>';
        return;
    }
    grid.innerHTML = list.map(i => {
        const src = `assets/baobao-icons/svg/${_bbpStyle}/${_bbpEsc(i.name)}.svg`;
        return `<button type="button" class="bbp-tile" data-name="${_bbpEsc(i.name)}" title="${_bbpEsc(i.label)}">
            <img src="${src}" alt="${_bbpEsc(i.label)}" draggable="false">
            <span>${_bbpEsc(i.label)}</span>
        </button>`;
    }).join('');
}

function _bbpShowPreview(name) {
    const data = _bbpData();
    if (!data) return;
    const icon = data.icons.find(i => i.name === name);
    if (!icon) return;
    const box = document.getElementById('bbp-preview');
    const iconBox = document.getElementById('bbp-preview-icon');
    if (!box || !iconBox) return;
    iconBox.innerHTML = `<img src="assets/baobao-icons/svg/${_bbpStyle}/${encodeURIComponent(icon.name)}.svg" alt="${_bbpEsc(icon.label)}">`;
    document.getElementById('bbp-preview-name').textContent = icon.label;
    const typeLabel = icon.type === 'seal' ? '海豹' : '动作';
    document.getElementById('bbp-preview-meta').textContent = `${_bbpStyleLabel(_bbpStyle)} · ${typeLabel} · ${icon.name}`;
    box.classList.add('visible');
}

function _bbpClosePreview() {
    const box = document.getElementById('bbp-preview');
    if (box) box.classList.remove('visible');
}

function _closeBubbleLibOverlay() {
    _bbpClose();
    const ov = document.getElementById('bubble-library-overlay');
    if (ov) ov.classList.remove('visible');
}

function _openBubbleCreator(theme) {
    _ensureBubbleLibOverlay();
    const editing = !!(theme && theme.id);
    if (editing) {
        _blPrefillCreator(theme);
    } else {
        _blResetCreator();
    }
    const saveBtn = document.getElementById('bcr-save-big');
    if (saveBtn) saveBtn.textContent = editing ? '保存修改' : '创建';
    const headTitle = document.querySelector('#bubble-creator-overlay .bcr-title-text');
    if (headTitle) headTitle.textContent = editing ? '编辑气泡' : '创建气泡';
    /* 新建只能上传；只有编辑旧版纯 CSS 气泡时才进样式面板 */
    const legacyCss = editing && !(theme.send || theme.receive) && !!String(theme.customCss || '').trim();
    _blSetCreatorMode(legacyCss ? 'css' : 'upload');
    _blSyncNameInputs();
    document.querySelectorAll('#bubble-creator-overlay .bcr-collapsible.collapsed').forEach(c => c.classList.remove('collapsed'));
    document.getElementById('bubble-creator-overlay').classList.add('visible');
}

/* 创建方式：新建固定 upload；css 仅用于编辑旧版纯 CSS 气泡 */
function _blSetCreatorMode(mode) {
    const prevMode = _blCreate.mode;
    _blCreate.mode = mode === 'css' ? 'css' : 'upload';
    if (prevMode !== _blCreate.mode) _blCreate.tab = _blCreate.mode === 'css' ? 'css' : 'basic';
    const ov = document.getElementById('bubble-creator-overlay');
    if (ov) {
        ov.classList.toggle('mode-css', _blCreate.mode === 'css');
        ov.classList.toggle('mode-upload', _blCreate.mode === 'upload');
    }
    _blSyncCreatorTabs();
    const body = document.querySelector('#bubble-creator-overlay .bcr-body');
    if (body) body.scrollTop = 0;
    _blRenderCreatorPreview();
}

/* 顶部分类标签：让每类功能一步直达，顶部预览固定常驻；切换标签时回到该组第一项 */
function _blSetCreatorTab(tab) {
    _blCreate.tab = tab;
    _blSyncCreatorTabs();
    const body = document.querySelector('#bubble-creator-overlay .bcr-body');
    if (body) body.scrollTop = 0;
}
function _blSyncCreatorTabs() {
    const mode = _blCreate.mode === 'css' ? 'css' : 'upload';
    const valid = mode === 'css' ? ['css'] : ['basic', 'shape', 'sticker'];
    let tab = _blCreate.tab;
    if (!valid.includes(tab)) tab = mode === 'css' ? 'css' : 'basic';
    _blCreate.tab = tab;
    document.querySelectorAll('#bcr-tabs .bcr-tab').forEach(b => {
        b.classList.toggle('on', b.dataset.tab === tab);
    });
    document.querySelectorAll('#bubble-creator-overlay .bcr-panel').forEach(p => {
        p.classList.toggle('active', p.dataset.panel === tab);
    });
}
function _blSyncNameInputs() {
    ['bcr-title', 'bcr-title-css'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = _blCreate.name || '';
    });
}

/* 编辑模式：把已有气泡的资料灌回创建页（名字/图片/拉伸区域/内容区域/气泡位置/CSS 均可改） */
async function _blPrefillCreator(theme) {
    _blResetCreator();
    _blCreate.editingId = theme.id;
    _blCreate.name = theme.name || '';
    _blCreate.customCss = theme.customCss || '';
    if (Number.isFinite(Number(theme.bubbleX))) _blCreate.bubbleX = _blClampBubbleOffset(theme.bubbleX);
    if (Number.isFinite(Number(theme.bubbleY))) _blCreate.bubbleY = _blClampBubbleOffset(theme.bubbleY);
    if (Number.isFinite(Number(theme.bubbleScale)) && Number(theme.bubbleScale) > 0) {
        _blCreate.bubbleScale = Math.max(50, Math.min(150, Math.round(Number(theme.bubbleScale))));
    }
    const base = theme.send || theme.receive || '';
    const hasBoth = !!(theme.send && theme.receive);
    const storedMirror = hasBoth && theme.recvMirrored === true;
    const sharedLegacy = hasBoth && theme.send === theme.receive;
    const needDerive = !!base && (!hasBoth || sharedLegacy);
    _blCreate.sendRaw = base;
    _blCreate.capSrc = theme.sendCap || '';
    _blCreate.capW = Number(theme.capW) > 0 ? Number(theme.capW) : 0;
    _blCreate.capH = Number(theme.capH) > 0 ? Number(theme.capH) : 0;
    if (base && hasBoth && !sharedLegacy) {
        _blCreate.sendSrc = theme.send;
        _blCreate.recvSrc = theme.receive;
        _blCreate.recvAuto = storedMirror;
        try {
            const sImg = await _blLoadImage(theme.send);
            const W = sImg.naturalWidth || sImg.width, H = sImg.naturalHeight || sImg.height;
            _blCreate.srcW = W; _blCreate.srcH = H;
            const sl = String(theme.sendSlice || '').trim().split(/\s+/).map(v => parseInt(v, 10) || 0);
            if (theme.sliceV2 && sl.length === 4 && sl[0] > 0 && sl[3] > 0 && W - sl[1] > sl[3]) {
                _blCreate.cuts = { x1: sl[3], x2: W - sl[1], y1: sl[0], y2: H - sl[2] };
                const ws = String(theme.sendWidth || '').trim().split(/\s+/).map(v => parseFloat(v) || 0);
                _blCreate.geoK = (ws.length === 4 && sl[0] > 0 && ws[0] > 0) ? ws[0] / sl[0] : (_BL_BASE_H / H);
                _blCreate.sendGeo = { slice: theme.sendSlice, width: theme.sendWidth, textColor: theme.sendTextColor || theme.textColor, ratio: null };
                _blCreate.recvGeo = { slice: theme.receiveSlice, width: theme.receiveWidth, textColor: theme.receiveTextColor || theme.textColor, ratio: null };
            } else {
                /* 旧版单张上传/旧成对图：按新算法重算拉伸区与紧凑边框宽度 */
                const imgR = await _blLoadImage(theme.receive);
                const RW = imgR.naturalWidth || imgR.width, RH = imgR.naturalHeight || imgR.height;
                const color = theme.sendTextColor || theme.receiveTextColor || theme.textColor || '#333333';
                if (storedMirror || sharedLegacy) {
                    const cuts = _blComputeCutsV2(sImg);
                    const k = _BL_BASE_H / H;
                    _blCreate.cuts = cuts; _blCreate.geoK = k;
                    _blCreate.sendGeo = _blGeoFromCuts(W, H, cuts, color, k, false);
                    _blCreate.recvGeo = _blGeoFromCuts(RW, RH,
                        hadCutsOnMirror(cuts, W, H, RW, RH), color, k, true);
                } else {
                    const cutsS = _blComputeCutsV2(sImg), cutsR = _blComputeCutsV2(imgR);
                    const kS = _BL_BASE_H / H, kR = _BL_BASE_H / RH;
                    _blCreate.cuts = cutsS; _blCreate.geoK = kS;
                    _blCreate.sendGeo = _blGeoFromCuts(W, H, cutsS, color, kS, false);
                    _blCreate.recvGeo = _blGeoFromCuts(RW, RH, cutsR, color, kR, false);
                }
            }
        } catch (e) { /* 图片读取失败时保持空状态 */ }
    } else if (base) {
        /* 旧版单图两边共用 / 只有一边：用用户底图按新算法重新生成，角色边自动水平翻转 */
        _blCreate.sendSrc = base;
        _blCreate.recvSrc = '';
        _blCreate.recvAuto = true;
    }
    if (theme.textPad && typeof theme.textPad === 'object') {
        _blCreate.textPad = { t: Number(theme.textPad.t) || 0, r: Number(theme.textPad.r) || 0, b: Number(theme.textPad.b) || 0, l: Number(theme.textPad.l) || 0 };
    }
    if (theme.boxCuts && typeof theme.boxCuts === 'object'
        && ['x1', 'x2', 'y1', 'y2'].every(k => Number.isFinite(Number(theme.boxCuts[k])))) {
        const bc = theme.boxCuts;
        _blCreate.boxCuts = { x1: Math.round(Number(bc.x1)), x2: Math.round(Number(bc.x2)), y1: Math.round(Number(bc.y1)), y2: Math.round(Number(bc.y2)) };
    } else if (_blCreate.cuts) {
        _blCreate.boxCuts = { ..._blCreate.cuts };
    }
    if (theme.textBox && typeof theme.textBox === 'object') {
        const tb = theme.textBox;
        if ([tb.x1, tb.y1, tb.x2, tb.y2].every(v => Number.isFinite(Number(v)))) {
            _blCreate.textBox = _blNormalizeTextBox(tb, 0.04, 0.04);
        }
    }
    if (theme.layerV4 && theme.layer && theme.layer.shellSrc) {
        const L = theme.layer;
        _blCreate.layerData = L;
        _blCreate.artScale = _blNormalizeArtScale(theme.artScale);
        _blCreate.multiMode = _blNormalizeMultiMode(theme.multiMode);
        _blCreate.capSrc = ''; _blCreate.capW = 0; _blCreate.capH = 0;
        if (L.W > 0 && L.H > 0) {
            _blCreate.boxCuts = { x1: L.x1, x2: L.x2, y1: L.yt, y2: L.yb };
        }
        const sc = theme.stretchCuts;
        if (sc && ['x1', 'x2', 'y1', 'y2'].every(k => Number.isFinite(Number(sc[k])))) {
            _blCreate.cuts = { x1: Math.round(Number(sc.x1)), x2: Math.round(Number(sc.x2)), y1: Math.round(Number(sc.y1)), y2: Math.round(Number(sc.y2)) };
        }
        if (_blCreate.sendSrc) {
            _blLoadImage(_blCreate.sendSrc).then(img => {
                const meta = {};
                _blComputeCutsV2(img, meta);
                if (meta.irregular) {
                    _blCreate.layerImg = img; _blCreate.layerMeta = meta;
                    if (!(sc && ['x1', 'x2', 'y1', 'y2'].every(k => Number.isFinite(Number(sc[k]))))) {
                        const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
                        const k = _BL_BASE_H / H, color = theme.sendTextColor || theme.textColor || '#333333';
                        _blCreate.cuts = { x1: L.x1, x2: L.x2, y1: L.yt, y2: L.yb };
                        _blCreate.geoK = k;
                        _blCreate.sendGeo = _blGeoFromCuts(W, H, _blCreate.cuts, color, k);
                        _blCreate.recvGeo = _blGeoFromCuts(W, H, _blMirrorCuts(_blCreate.cuts, W, H), color, k);
                        _blSyncSliceEditor(); _blRenderCreatorPreview();
                    }
                }
            }).catch(() => {});
        }
    }
    _blSyncNameInputs();
    const cssEl = document.getElementById('bcr-css');
    if (cssEl) cssEl.value = _blCreate.customCss;
    _blSyncPreviewCss();
    _blSyncCreatorNumFields();
    _blRenderCreatorTools();
    if (needDerive) {
        if (!theme.sliceV2) _blCreate.textPad = { t: 4, r: 10, b: 4, l: 10 };
        await _blApplyBgAdjust();
        _blSyncCreatorNumFields();
        _blRenderCreatorPreview();
    }
}

/* 角色边镜像时的切线换算：尺寸相同直接左右互换，不同尺寸按比例换算（兼容旧成对图） */
function hadCutsOnMirror(cuts, W, H, RW, RH) {
    if (RW === W && RH === H) return { x1: W - cuts.x2, x2: W - cuts.x1, y1: cuts.y1, y2: cuts.y2 };
    const sx = RW / W, sy = RH / H;
    return {
        x1: Math.round((W - cuts.x2) * sx), x2: Math.round((W - cuts.x1) * sx),
        y1: Math.round(cuts.y1 * sy), y2: Math.round(cuts.y2 * sy)
    };
}

function _closeBubbleCreator() {
    const cr = document.getElementById('bubble-creator-overlay');
    if (cr) cr.classList.remove('visible');
}

function _blResetCreator() {
    _blCreate.editingId = null;
    _blCreate.name = '';
    _blCreate.tab = 'basic';
    _blCreate.sendRaw = '';
    _blCreate.sendSrc = ''; _blCreate.recvSrc = '';
    _blCreate.capSrc = ''; _blCreate.capW = 0; _blCreate.capH = 0;
    _blCreate.sendGeo = null; _blCreate.recvGeo = null;
    _blCreate.recvAuto = true;
    _blCreate.srcW = 0; _blCreate.srcH = 0;
    _blCreate.cuts = null; _blCreate.boxCuts = null; _blCreate.geoK = 0;
    _blCreate.sliceMode = 'stretch';
    _blCreate.bubbleX = 0; _blCreate.bubbleY = 0;
    _blCreate.bubbleScale = 100;
    _blCreate.textPad = { t: 4, r: 10, b: 4, l: 10 };
    _blCreate.textBox = null;
    _blCreate.layerData = null; _blCreate.layerImg = null; _blCreate.layerMeta = null;
    _blCreate.artScale = _blDefaultArtScale();
    _blCreate.multiMode = 'auto';
    _blCreate.stickers = []; _blCreate.activeStickerId = '';
    _blStkManageMode = false; _blStkManagePick.clear();
    _blCreate.bgOX = 0; _blCreate.bgOY = 0; _blCreate.bgSX = 100; _blCreate.bgSY = 100;
    _blCreate.customCss = '';
    _blSyncNameInputs();
    const cssEl = document.getElementById('bcr-css');
    if (cssEl) cssEl.value = '';
    _blSyncPreviewCss();
    _blSyncCreatorNumFields();
    _blRenderCreatorTools();
}

/* 上传图 → dataURL：只做等比限尺寸压缩（原比例保留），不改画幅；背景图兼容 JPG */
function _blFileToDataURL(file, maxDim, allowJpeg) {
    return new Promise((resolve, reject) => {
        const nm = String((file && file.name) || ''), tp = String((file && file.type) || '');
        const isPngWebp = /^image\/(png|webp)$/i.test(tp) || /\.(png|webp)$/i.test(nm);
        const isJpeg = /^image\/jpe?g$/i.test(tp) || /\.jpe?g$/i.test(nm);
        if (!isPngWebp && !(allowJpeg && isJpeg)) {
            reject(new Error(allowJpeg ? '请选 PNG / WebP / JPG 图片' : '请选 PNG / WebP 图片'));
            return;
        }
        const fr = new FileReader();
        fr.onerror = reject;
        fr.onload = async () => {
            try {
                const img = await _blLoadImage(fr.result);
                const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                const k = Math.max(w, h) > maxDim ? maxDim / Math.max(w, h) : 1;
                if (k === 1) { resolve(fr.result); return; }
                const c = document.createElement('canvas');
                c.width = Math.round(w * k); c.height = Math.round(h * k);
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                resolve(c.toDataURL(allowJpeg && isJpeg ? 'image/jpeg' : 'image/png', 0.92));
            } catch (err) { reject(err); }
        };
        fr.readAsDataURL(file);
    });
}

/* 判断图片是否有透明区域（决定用哪种切片算法） */
function _blImgHasAlpha(img) {
    try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < d.length; i += 40) { if (d[i] < 200) return true; }
        return false;
    } catch (e) { return true; }
}

/* 按中心区平均亮度自动选深/浅文字色 */
function _blAutoTextColor(img) {
    try {
        const c = document.createElement('canvas');
        c.width = 32; c.height = 32;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 32, 32);
        const d = ctx.getImageData(0, 0, 32, 32).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) {
            const o = (y * 32 + x) * 4;
            if (d[o + 3] > 100) { r += d[o]; g += d[o + 1]; b += d[o + 2]; n++; }
        }
        if (!n) return '#333333';
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / n;
        return lum > 140 ? '#333333' : '#ffffff';
    } catch (e) { return '#333333'; }
}

/* 不透明矩形图：按比例给四角留切片，避免整图被拉伸；显示边框封顶，别把文字区挤没 */
function _blDefaultGeo(img) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const t = Math.round(h * 0.28), r = Math.round(w * 0.22), b = Math.round(h * 0.28), l = Math.round(w * 0.22);
    const half = v => Math.max(6, Math.min(20, Math.round(v / 2))) + 'px';
    return {
        slice: `${t} ${r} ${b} ${l}`,
        width: `${half(t)} ${half(r)} ${half(b)} ${half(l)}`,
        textColor: _blAutoTextColor(img),
        ratio: +(w / h).toFixed(4)
    };
}

function _blGeoFor(img) {
    return _blComputeNineSlice(img) || _blDefaultGeo(img);
}

/* 把源图切线（{x1,x2,y1,y2}，源图自身方向）转成九宫格 slice / 紧凑边框宽度。
   k = 源图 px → CSS px 的显示比例；边框宽度 = 对应切片源像素 × k，四角等比不变形 */
function _blGeoFromCuts(W, H, cuts, color, k) {
    const w = Math.max(1, Math.round(W || 1)), h = Math.max(1, Math.round(H || 1));
    const kk = (Number(k) > 0) ? Number(k) : (_BL_BASE_H / h);
    const x1 = Math.max(1, Math.min(w - 2, Math.round(Number(cuts && cuts.x1) || w * 0.22)));
    const x2 = Math.max(x1 + 1, Math.min(w - 1, Math.round(Number(cuts && cuts.x2) || w * 0.78)));
    const y1 = Math.max(1, Math.min(h - 2, Math.round(Number(cuts && cuts.y1) || h * 0.28)));
    const y2 = Math.max(y1 + 1, Math.min(h - 1, Math.round(Number(cuts && cuts.y2) || h * 0.72)));
    const t = y1, r = w - x2, b = h - y2, l = x1;
    const px = v => (Math.round(Math.max(0.5, v * kk) * 10) / 10) + 'px';
    return {
        slice: `${t} ${r} ${b} ${l}`,
        width: `${px(t)} ${px(r)} ${px(b)} ${px(l)}`,
        textColor: color || '#333333',
        ratio: null
    };
}

/* 水平镜像图的切线：同一张图翻转后，左右切线互换 */
function _blMirrorCuts(cuts, W, H) {
    const c = cuts || _BL_DEFAULT_CUTS(W, H);
    return { x1: W - c.x2, x2: W - c.x1, y1: c.y1, y2: c.y2 };
}

/* ── 分层气泡（layerV4，异形带装饰底图）：外壳+装饰分离，单行锁边拉伸、多行只拉直筒 ── */
function _blDefaultArtScale() {
    return { oneL: 100, oneR: 100, multiL: 100, multiR: 100 };
}
function _blNormalizeArtScale(src) {
    const d = _blDefaultArtScale();
    if (!src || typeof src !== 'object') return d;
    const one = v => {
        const n = Math.round(Number(v));
        return Number.isFinite(n) ? Math.max(40, Math.min(200, n)) : 100;
    };
    return { oneL: one(src.oneL), oneR: one(src.oneR), multiL: one(src.multiL), multiR: one(src.multiR) };
}
/* 多行气泡处理方式：auto=头尾单独放大贴合（默认），stretch=按可调节的拉伸范围做九宫格拉伸 */
function _blNormalizeMultiMode(v) {
    return (v === 'stretch' || v === 'stretchArt') ? 'stretch' : 'auto';
}
function _blRoundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
}
/* 从裁剪后的透明底图构建分层素材：干净胶囊外壳（保留原底纹/描边+尾巴）+ 左/右装饰图 */
function _blBuildLayerData(img, cuts, meta) {
    try {
        if (!img || !cuts || !meta || !meta.irregular || !meta.labels || !meta.rects || !meta.bodyBox) return null;
        const W = meta.W || img.naturalWidth || img.width, H = meta.H || img.naturalHeight || img.height;
        if (!W || !H) return null;
        const labels = meta.labels, mainId = meta.mainId, rects = meta.rects;
        const x1 = Math.max(2, Math.min(W - 4, Math.round(Number(cuts.x1) || 0)));
        const x2 = Math.min(W - 2, Math.max(x1 + 4, Math.round(Number(cuts.x2) || 0)));
        const yt = Math.max(1, Math.round(meta.bodyBox.y1)), yb = Math.min(H - 1, Math.round(meta.bodyBox.y2));
        if (yb - yt < 6) return null;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.drawImage(img, 0, 0, W, H);
        const srcData = cx.getImageData(0, 0, W, H).data;
        /* 非主体连通块按中心分到左/右装饰组 */
        const leftIds = new Uint8Array((meta.compCount || 0) + 1);
        const rightIds = new Uint8Array((meta.compCount || 0) + 1);
        let rightMinX = W;
        for (let id = 1; id <= (meta.compCount || 0); id++) {
            if (id === mainId) continue;
            if ((meta.areas && meta.areas[id]) < 6) continue;
            const mx = (rects.rx0[id] + rects.rx1[id]) / 2;
            if (mx < W / 2) leftIds[id] = 1;
            else { rightIds[id] = 1; if (rects.rx0[id] < rightMinX) rightMinX = rects.rx0[id]; }
        }
        /* 左侧造型（主体在 x1 左边的部分，如蘑菇头）与左侧零散装饰拆开：
           多行自动调节时只放大左侧造型，让它像单行一样包住气泡左端，零散爱心保持原大小 */
        const lw = x1, lh = H;
        const mArr = new Uint8ClampedArray(lw * lh * 4);
        const lArr = new Uint8ClampedArray(lw * lh * 4);
        for (let y = 0; y < H; y++) {
            const row = y * W;
            for (let x = 0; x < lw; x++) {
                const id = labels[row + x];
                if (!id) continue;
                const isMainLeft = id === mainId;
                const isLeftDeco = id !== mainId && leftIds[id];
                if (!isMainLeft && !isLeftDeco) continue;
                const so = (row + x) * 4, d0 = (y * lw + x) * 4;
                const target = isMainLeft ? mArr : lArr;
                target[d0] = srcData[so]; target[d0 + 1] = srcData[so + 1]; target[d0 + 2] = srcData[so + 2]; target[d0 + 3] = srcData[so + 3];
            }
        }
        const mcv = document.createElement('canvas'); mcv.width = lw; mcv.height = lh;
        mcv.getContext('2d').putImageData(new ImageData(mArr, lw, lh), 0, 0);
        const lcv = document.createElement('canvas'); lcv.width = lw; lcv.height = lh;
        lcv.getContext('2d').putImageData(new ImageData(lArr, lw, lh), 0, 0);
        /* 右装饰：只取主体之外的零散装饰（圆角尾巴由外壳负责） */
        let artRW = 1, artRH = H;
        const rcv = document.createElement('canvas');
        if (rightMinX < W) {
            artRW = W - rightMinX; artRH = H;
            rcv.width = artRW; rcv.height = artRH;
            const rArr = new Uint8ClampedArray(artRW * artRH * 4);
            for (let y = 0; y < H; y++) {
                const row = y * W;
                for (let x = rightMinX; x < W; x++) {
                    const id = labels[row + x];
                    if (!id || id === mainId || !rightIds[id]) continue;
                    const so = (row + x) * 4, d0 = (y * artRW + (x - rightMinX)) * 4;
                    rArr[d0] = srcData[so]; rArr[d0 + 1] = srcData[so + 1]; rArr[d0 + 2] = srcData[so + 2]; rArr[d0 + 3] = srcData[so + 3];
                }
            }
            rcv.getContext('2d').putImageData(new ImageData(rArr, artRW, artRH), 0, 0);
        } else {
            rcv.width = 1; rcv.height = 1;
        }
        /* 外壳：原图直筒段横向铺成干净胶囊，圆角/描边由原色补全，尾巴取回主体像素 */
        let mainMaxX = x1, mainMinY = yt, mainMaxY = yb;
        for (let y = 0; y < H; y++) {
            const row = y * W;
            for (let x = 0; x < W; x++) if (labels[row + x] === mainId) {
                if (x > mainMaxX) mainMaxX = x;
                if (y < mainMinY) mainMinY = y;
                if (y > mainMaxY) mainMaxY = y;
            }
        }
        const xR = Math.max(x1 + 4, mainMaxX + 1);
        const rad = Math.max(2, Math.round((yb - yt) / 2));
        let xL = Math.max(0, x1 - Math.round(rad * 0.6));
        if (xR - xL < rad * 2 + 2) xL = Math.max(0, xR - rad * 2 - 2);
        const shell = document.createElement('canvas'); shell.width = W; shell.height = H;
        const sctx = shell.getContext('2d');
        sctx.save();
        _blRoundRectPath(sctx, xL, yt, xR - xL, yb - yt, rad);
        sctx.clip();
        sctx.drawImage(img, x1, yt, x2 - x1, yb - yt, xL, yt, xR - xL, yb - yt);
        sctx.restore();
        const cxp = Math.max(0, Math.min(W - 1, Math.round((x1 + x2) / 2)));
        let sy = Math.min(H - 1, yt + Math.max(2, Math.round((yb - yt) * 0.025)));
        let so = (sy * W + cxp) * 4;
        if (srcData[so + 3] < 80) { sy = yt + 2; so = (sy * W + cxp) * 4; }
        const strokeCol = `rgba(${srcData[so]},${srcData[so + 1]},${srcData[so + 2]},${(Math.max(120, srcData[so + 3]) / 255).toFixed(3)})`;
        const SW = Math.max(4, Math.round((yb - yt) * 0.045));
        sctx.lineWidth = SW;
        sctx.strokeStyle = strokeCol;
        _blRoundRectPath(sctx, xL + SW / 2, yt + SW / 2, (xR - xL) - SW, (yb - yt) - SW, Math.max(1, rad - SW / 2));
        sctx.stroke();
        /* 尾巴（以及主体在右下角的尖角）：从 yb 附近开始的主体像素原样贴回外壳 */
        try {
            const tcv = document.createElement('canvas'); tcv.width = W; tcv.height = H;
            const tcx = tcv.getContext('2d');
            tcx.drawImage(img, 0, 0, W, H);
            const tdata = tcx.getImageData(0, 0, W, H);
            const td = tdata.data;
            const ty0 = Math.max(0, yb - 6);
            for (let y = ty0; y < H; y++) {
                const row = y * W;
                for (let x = x2; x < W; x++) {
                    const idx = row + x, o = idx * 4;
                    if (labels[idx] !== mainId) { td[o + 3] = 0; }
                }
                for (let x = 0; x < x2; x++) {
                    const o = (row + x) * 4;
                    td[o + 3] = 0;
                }
            }
            for (let y = 0; y < ty0; y++) {
                for (let x = 0; x < W; x++) td[(y * W + x) * 4 + 3] = 0;
            }
            tcx.putImageData(tdata, 0, 0);
            sctx.drawImage(tcv, 0, 0);
        } catch (eTail) { /* 忽略尾巴贴回 */ }
        const cy = Math.round((yt + yb) / 2);
        const sliceTop = Math.max(1, cy - 1);
        const sliceBottom = Math.max(1, H - (cy + 1));
        const sliceLeft = Math.max(1, x1);
        const sliceRight = Math.max(1, W - x2);
        return {
            shellSrc: shell.toDataURL('image/png'),
            artMSrc: mcv.toDataURL('image/png'),
            artLSrc: lcv.toDataURL('image/png'),
            artRSrc: rcv.toDataURL('image/png'),
            artLW: lw, artLH: lh, artRW: artRW, artRH: artRH,
            W: W, H: H, x1: x1, x2: x2, yt: yt, yb: yb, cy: cy,
            shellX: xL, shellR: xR,
            sliceTop: sliceTop, sliceRight: sliceRight, sliceBottom: sliceBottom, sliceLeft: sliceLeft
        };
    } catch (e) { return null; }
}
/* 分层气泡的尺寸口径（创建页预览和聊天注入共用） */
function _blLayerMetrics(theme) {
    const L = theme && theme.layerV4 && theme.layer;
    if (!L || !L.shellSrc || !(L.W > 0) || !(L.H > 0)) return null;
    const bscale = _bubbleScaleOf(theme);
    const kb = (_BL_BASE_H / L.H) * bscale;
    const tp = _bubbleTextPadRaw(theme);
    const sc = v => Math.round(v * bscale * 10) / 10;
    const top = Math.round((L.yt * kb + sc(tp.t)) * 10) / 10;
    const bottom = Math.round(((L.H - L.yb) * kb + sc(tp.b)) * 10) / 10;
    const sendLeft = Math.round((L.x1 * kb + sc(tp.l)) * 10) / 10;
    const sendRight = Math.round(((L.W - L.x2) * kb + sc(tp.r)) * 10) / 10;
    const recvLeft = Math.round(((L.W - L.x2) * kb + sc(tp.l)) * 10) / 10;
    const recvRight = Math.round((L.x1 * kb + sc(tp.r)) * 10) / 10;
    const borderW = [L.sliceTop, L.sliceRight, L.sliceBottom, L.sliceLeft].map(v => (Math.round(v * kb * 10) / 10) + 'px').join(' ');
    const artH = Math.round(L.H * kb * 10) / 10;
    const artLW = Math.round(L.artLW * kb * 10) / 10;
    const artRW = Math.round(L.artRW * kb * 10) / 10;
    return { L, bscale, kb, top, bottom, sendLeft, sendRight, recvLeft, recvRight, borderW, artH, artLW, artRW };
}
/* 生成单/多行图案缩放的 CSS 变量块：左侧造型（蘑菇头）锚定右缘向外放大，不压文字；多行 auto 模式乘 --bl-autos 自动倍数 */
function _blLayerArtVars(m, artScale, multiMode) {
    const s = _blNormalizeArtScale(artScale);
    const px = v => (Math.round(v * 10) / 10) + 'px';
    const mode = _blNormalizeMultiMode(multiMode);
    const anchor = px(m.artLW);
    const base = `--bl-mlw:${px(m.artLW * s.oneL / 100)};--bl-mlh:${px(m.artH * s.oneL / 100)};--bl-mpos:calc(${anchor} - var(--bl-mlw));` +
        `--bl-alw:${px(m.artLW * s.oneL / 100)};--bl-alh:${px(m.artH * s.oneL / 100)};` +
        `--bl-arw:${px(m.artRW * s.oneR / 100)};--bl-arh:${px(m.artH * s.oneR / 100)};`;
    const mwBase = m.artLW * s.multiL / 100, mhBase = m.artH * s.multiL / 100;
    const headVars = mode === 'auto'
        ? `--bl-mlw:calc(${px(mwBase)} * var(--bl-autos, 1));--bl-mlh:calc(${px(mhBase)} * var(--bl-autos, 1));`
        : `--bl-mlw:${px(mwBase)};--bl-mlh:${px(mhBase)};`;
    const multi = headVars +
        `--bl-alw:${px(m.artLW * s.multiL / 100)};--bl-alh:${px(m.artH * s.multiL / 100)};` +
        `--bl-arw:${px(m.artRW * s.multiR / 100)};--bl-arh:${px(m.artH * s.multiR / 100)};`;
    return { base, multi };
}
/* 「拉伸范围」模式：标准九宫格（点9图）拉伸，直接使用原始底图和切线 slice；
   上下左右切线的位置就是可调节的拉伸范围，头尾/四角保持原尺寸，只有中间区域随气泡拉伸 */
function _blStretchModeCss(theme, baseSel, recvOnly) {
    const pad = _bubbleTextPosPad(theme), recvPad = _bubbleTextPosPadRecv(theme);
    const sendW = _bubbleSendWidth(theme), recvW = _bubbleRecvWidth(theme);
    const bx = _blClampBubbleOffset(theme.bubbleX), by = _blClampBubbleOffset(theme.bubbleY);
    const sendColor = theme.sendTextColor || theme.textColor || '#333333';
    const recvColor = theme.receiveTextColor || theme.textColor || '#333333';
    const shift = _bubbleTextPosShift(theme), recvShift = _bubbleTextPosShiftFor(theme, true);
    const shiftCss = shift ? `display:inline-block; transform:${shift};` : '';
    const recvShiftCss = recvShift ? `display:inline-block; transform:${recvShift};` : '';
    const reset = `
${baseSel} {
    background: transparent !important;
    background-image: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    border-style: solid;
    border-color: transparent;
    border-image-repeat: stretch;
    left: ${bx}px; top: ${by}px;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.13));
}
`;
    if (recvOnly) {
        return reset + `
${baseSel} {
    border-image-source: url("${theme.receive}");
    border-image-slice: ${theme.receiveSlice} fill;
    border-width: ${recvW};
    padding: ${recvPad} !important;
    color: ${recvColor} !important;
}
${baseSel} .bubble-content { color: ${recvColor} !important; text-shadow: none !important; ${recvShiftCss} }
`;
    }
    return reset + `
${baseSel}.sent {
    border-image-source: url("${theme.send}");
    border-image-slice: ${theme.sendSlice} fill;
    border-width: ${sendW};
    padding: ${pad} !important;
    color: ${sendColor} !important;
}
${baseSel}.received {
    border-image-source: url("${theme.receive}");
    border-image-slice: ${theme.receiveSlice} fill;
    border-width: ${recvW};
    padding: ${recvPad} !important;
    color: ${recvColor} !important;
}
${baseSel} .bubble-content { color: ${recvColor} !important; text-shadow: none !important; ${shiftCss} }
${baseSel}.sent .bubble-content { color: ${sendColor} !important; ${shiftCss} }
${recvShift ? `${baseSel}.received .bubble-content { display: inline-block; transform: ${recvShift}; }` : ''}
`;
}
/* 聊天页/群成员气泡的分层 CSS。baseSel 形如 '.message-bubble'；recvOnly 供群成员专属气泡使用 */
function _blLayerCss(theme, baseSel, recvOnly) {
    if (_blNormalizeMultiMode(theme.multiMode) === 'stretch') return _blStretchModeCss(theme, baseSel, recvOnly);
    const m = _blLayerMetrics(theme);
    if (!m) return '';
    const L = m.L, av = _blLayerArtVars(m, theme.artScale, theme.multiMode);
    const as = _blNormalizeArtScale(theme.artScale);
    const extraL = sc => Math.max(0, L.artLW * m.kb * (sc - 1));
    const extraR = sc => Math.max(0, L.artRW * m.kb * (sc - 1));
    const rd = v => Math.round(v * 10) / 10;
    const sendLOne = rd(m.sendLeft + extraL(as.oneL / 100));
    const sendROne = rd(m.sendRight + extraR(as.oneR / 100));
    const sendLMulti = rd(m.sendLeft + extraL(as.multiL / 100));
    const sendRMulti = rd(m.sendRight + extraR(as.multiR / 100));
    const recvLOne = rd(m.recvLeft + extraR(as.oneR / 100));
    const recvROne = rd(m.recvRight + extraL(as.oneL / 100));
    const recvLMulti = rd(m.recvLeft + extraR(as.multiR / 100));
    const recvRMulti = rd(m.recvRight + extraL(as.multiL / 100));
    const sendColor = theme.sendTextColor || theme.textColor || '#333333';
    const recvColor = theme.receiveTextColor || theme.textColor || '#333333';
    const shift = _bubbleTextPosShift(theme), recvShift = _bubbleTextPosShiftFor(theme, true);
    const shiftCss = shift ? `display:inline-block; transform:${shift};` : '';
    const bx = _blClampBubbleOffset(theme.bubbleX), by = _blClampBubbleOffset(theme.bubbleY);
    const cap = s => `${baseSel}${s}`;
    /* 装饰层画布向四周外扩：蘑菇头放大后可能超出气泡盒子，外扩后背景不再被盒子边缘直直切掉 */
    const maxArtExtent = Math.max(m.artH * 2.2 * 2, m.artLW * 2.2 * 2, m.artRW * 2);
    const bleed = Math.max(32, Math.ceil(maxArtExtent + 16));
    const common = `
${baseSel} {
    position: relative;
    isolation: isolate;
    background: transparent !important;
    background-image: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    box-shadow: none !important;
    border: 0 !important;
    border-radius: 0 !important;
    overflow: visible !important;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.13));
    --bl-bleed: ${bleed}px;
    ${av.base}
}
${baseSel}::before {
    content: ''; position: absolute; inset: 0; pointer-events: none; z-index: -2;
    box-sizing: border-box; border-style: solid; border-color: transparent;
    border-width: ${m.borderW};
    border-image-source: url("${L.shellSrc}");
    border-image-slice: ${L.sliceTop} ${L.sliceRight} ${L.sliceBottom} ${L.sliceLeft} fill;
    border-image-repeat: stretch;
    border-image-width: ${m.borderW};
}
${baseSel}::after {
    content: ''; position: absolute; inset: calc(-1 * var(--bl-bleed)); pointer-events: none; z-index: -1;
    background-image: url("${L.artMSrc || L.artLSrc}"), url("${L.artLSrc}"), url("${L.artRSrc}");
    background-position: calc(var(--bl-bleed) + var(--bl-mpos)) center, var(--bl-bleed) center, calc(100% - var(--bl-bleed)) center;
    background-repeat: no-repeat, no-repeat, no-repeat;
    background-size: var(--bl-mlw) var(--bl-mlh), var(--bl-alw) var(--bl-alh), var(--bl-arw) var(--bl-arh);
}
${baseSel}.bl-multi { ${av.multi} }
`;
    const sentRule = recvOnly ? '' : `
${cap('.sent')} {
    padding: ${m.top}px ${sendROne}px ${m.bottom}px ${sendLOne}px !important;
    color: ${sendColor} !important;
    left: ${bx}px; top: ${by}px;
}
${cap('.sent.bl-multi')} {
    padding: ${m.top}px ${sendRMulti}px ${m.bottom}px ${sendLMulti}px !important;
}
${cap('.sent')} .bubble-content { color: ${sendColor} !important; text-shadow: none !important; ${shiftCss} }
`;
    const recvRule = `
${cap('.received')} {
    padding: ${m.top}px ${recvROne}px ${m.bottom}px ${recvLOne}px !important;
    color: ${recvColor} !important;
    left: ${bx}px; top: ${by}px;
}
${cap('.received.bl-multi')} {
    padding: ${m.top}px ${recvRMulti}px ${m.bottom}px ${recvLMulti}px !important;
}
${cap('.received')}::before, ${cap('.received')}::after { transform: scaleX(-1); }
${cap('.received')} .bubble-content { color: ${recvColor} !important; text-shadow: none !important; ${recvShift ? `display:inline-block; transform:${recvShift};` : ''} }
`;
    return common + sentRule + recvRule;
}

/* 自动找拉伸区域：带透明装饰的异形底图（爱心/星星散在气泡外）用主连通块找气泡本体的直边，
   普通圆角气泡 / 不透明 JPG 用固定比例切线。返回源图像素切线 */
function _blComputeCutsV2(img, meta) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const dft = _BL_DEFAULT_CUTS(w, h);
    if (meta) { meta.bodyBox = null; meta.irregular = false; meta.labels = null; meta.W = w; meta.H = h; }
    try {
        if (!w || !h) return dft;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, w, h).data;
        const mask = new Uint8Array(w * h);
        let opaque = 0;
        for (let i = 0, p = 3; i < mask.length; i++, p += 4) {
            if (d[p] > 80) { mask[i] = 1; opaque++; }
        }
        if (opaque < w * h * 0.02) return dft;
        /* 找最大连通块（主气泡本体；散落装饰块面积小会被排除） */
        const labels = new Int32Array(w * h);
        const stack = new Int32Array(w * h);
        const areas = new Int32Array(4096);
        let bestId = 0, bestArea = 0, nextId = 0;
        for (let i = 0; i < mask.length; i++) {
            if (!mask[i] || labels[i]) continue;
            if (nextId + 1 >= areas.length) break;
            nextId++;
            let sp = 0, area = 0;
            stack[sp++] = i; labels[i] = nextId;
            while (sp > 0) {
                const q = stack[--sp]; area++;
                const x = q % w, y = (q - x) / w;
                if (x > 0 && mask[q - 1] && !labels[q - 1]) { labels[q - 1] = nextId; stack[sp++] = q - 1; }
                if (x + 1 < w && mask[q + 1] && !labels[q + 1]) { labels[q + 1] = nextId; stack[sp++] = q + 1; }
                if (y > 0 && mask[q - w] && !labels[q - w]) { labels[q - w] = nextId; stack[sp++] = q - w; }
                if (y + 1 < h && mask[q + w] && !labels[q + w]) { labels[q + w] = nextId; stack[sp++] = q + w; }
            }
            areas[nextId] = area;
            if (area > bestArea) { bestArea = area; bestId = nextId; }
        }
        /* 普通气泡：主连通块几乎就是整张图（占比高），固定比例切线即可 */
        if (!bestId || bestArea > w * h * 0.62) return dft;

        const colTop = new Int32Array(w).fill(-1), colBot = new Int32Array(w).fill(-1);
        const bodyRows = [];
        for (let y = 0; y < h; y++) {
            const base = y * w;
            let run = 0, maxRun = 0, bestS = -1, bestE = -1, s = -1;
            for (let x = 0; x < w; x++) {
                const on = labels[base + x] === bestId;
                if (on) {
                    if (colTop[x] < 0) colTop[x] = y;
                    colBot[x] = y;
                    if (s < 0) s = x;
                    run++;
                    if (run > maxRun) { maxRun = run; bestS = s; bestE = x; }
                } else { run = 0; s = -1; }
            }
            if (maxRun >= w * 0.45) bodyRows.push({ y, s: bestS, e: bestE });
        }
        if (bodyRows.length < h * 0.12) return dft;
        const midRow = bodyRows[Math.floor(bodyRows.length / 2)];
        const centerX = Math.max(0, Math.min(w - 1, Math.round((midRow.s + midRow.e) / 2)));
        const refTop = colTop[centerX], refBot = colBot[centerX];
        if (refTop < 0 || refBot < 0) return dft;
        const tol = Math.max(2, Math.round(h * 0.01));
        let runStart = -1, bestFlatS = -1, bestFlatE = -1, bestFlatLen = 0;
        for (let x = 0; x <= w; x++) {
            const ok = x < w && colTop[x] >= 0 && Math.abs(colTop[x] - refTop) <= tol && Math.abs(colBot[x] - refBot) <= tol;
            if (ok) { if (runStart < 0) runStart = x; }
            else if (runStart >= 0) {
                const len = x - runStart;
                if (runStart <= centerX && x - 1 >= centerX) { bestFlatS = runStart; bestFlatE = x - 1; bestFlatLen = len; break; }
                if (len > bestFlatLen) { bestFlatLen = len; bestFlatS = runStart; bestFlatE = x - 1; }
                runStart = -1;
            }
        }
        if (bestFlatS < 0 || bestFlatLen < w * 0.12) return dft;
        let x1 = bestFlatS, x2 = bestFlatE + 1;
        let y1 = bodyRows[0].y, y2 = bodyRows[bodyRows.length - 1].y + 1;
        /* 留一点边距给圆角/描边，防止切线贴边 */
        const minX = Math.max(2, Math.round(w * 0.05)), maxX = w - minX;
        x1 = Math.max(minX, Math.min(maxX - 4, x1));
        x2 = Math.min(maxX, Math.max(x1 + 4, x2));
        const minY = Math.max(2, Math.round(h * 0.05)), maxY = h - minY;
        y1 = Math.max(minY, Math.min(maxY - 4, y1));
        y2 = Math.min(maxY, Math.max(y1 + 4, y2));
        if (x2 - x1 < w * 0.12 || y2 - y1 < h * 0.12) return dft;
        if (meta) meta.bodyBox = { x1, x2, y1: bodyRows[0].y, y2: bodyRows[bodyRows.length - 1].y + 1 };
        /* 侧边装饰（涂鸦/爱心/蘑菇等）不能跟着纵向拉伸：
           在黑底白字这类四角装饰气泡里，找一段左右两侧只剩直线描边/纯填充的稳定行带，
           把上下装饰完整留在四角；整个侧面都是造型的素材则只取最稳的一小条做纵向伸缩，
           上下轮廓保持原图比例，避免装饰被拉长。 */
        try {
            const refY = bodyRows[Math.floor(bodyRows.length / 2)].y;
            const refMask = new Uint8Array(w);
            let refCount = 0;
            for (let x = 0; x < w; x++) {
                if (x >= x1 && x < x2) continue;
                if (mask[refY * w + x]) { refMask[x] = 1; refCount++; }
            }
            if (refCount > 0) {
                const thr = Math.max(3, Math.round(refCount * 0.12));
                const startY = bodyRows[0].y, endY = bodyRows[bodyRows.length - 1].y;
                let s = -1, bestS = -1, bestE = -1, bestLen = 0;
                const flush = (e) => {
                    if (s >= 0 && s <= refY && e >= refY && (e - s + 1) > bestLen) {
                        bestLen = e - s + 1; bestS = s; bestE = e;
                    }
                    s = -1;
                };
                for (let y = startY; y <= endY; y++) {
                    let diff = 0;
                    const base = y * w;
                    for (let x = 0; x < w; x++) {
                        if (x >= x1 && x < x2) continue;
                        if ((mask[base + x] ? 1 : 0) !== refMask[x]) { diff++; if (diff > thr) break; }
                    }
                    if (diff <= thr) { if (s < 0) s = y; }
                    else flush(y - 1);
                }
                if (s >= 0) flush(endY);
                if (bestS >= 0 && bestLen >= Math.max(6, Math.round(h * 0.015))) {
                    if ((x2 - x1) < w * 0.42) {
                        /* 四角装饰型：整段稳定带都可以纵向拉伸（只含直线描边/渐变填充） */
                        y1 = bestS; y2 = bestE + 1;
                    } else {
                        /* 整侧造型型：只拉伸中间极窄一条，上下轮廓按原比例固定在四角 */
                        const mid = Math.round((bestS + bestE) / 2);
                        const half = Math.max(1, Math.round(h * 0.004));
                        y1 = Math.max(bestS, mid - half);
                        y2 = Math.min(bestE + 1, mid + half + 1);
                        if (meta) meta.sideCap = true;
                    }
                }
            }
        } catch (e3) { /* 忽略，保留原切线 */ }
        /* 分层渲染（layerV4）需要的连通块信息：主气泡/装饰分组，仅异形图有效 */
        if (meta) {
            try {
                const count = nextId;
                const rx0 = new Int32Array(count + 1), ry0 = new Int32Array(count + 1);
                const rx1 = new Int32Array(count + 1), ry1 = new Int32Array(count + 1);
                rx0.fill(w); ry0.fill(h);
                for (let y = 0; y < h; y++) {
                    const base = y * w;
                    for (let x = 0; x < w; x++) {
                        const id = labels[base + x];
                        if (!id) continue;
                        if (x < rx0[id]) rx0[id] = x;
                        if (x > rx1[id]) rx1[id] = x;
                        if (y < ry0[id]) ry0[id] = y;
                        if (y > ry1[id]) ry1[id] = y;
                    }
                }
                meta.irregular = true;
                meta.labels = labels;
                meta.mainId = bestId;
                meta.compCount = count;
                meta.areas = areas;
                meta.rects = { rx0, ry0, rx1, ry1 };
            } catch (e4) { /* 忽略 */ }
        }
        return { x1, x2, y1, y2 };
    } catch (e) { return dft; }
}

async function _blHandleBubbleUpload(ev, which) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
        const dataUrl = await _blFileToDataURL(file, which === 'sticker' ? 600 : 1000, which !== 'sticker');
        if (which === 'sticker') {
            const libItem = _saveBubbleStickerToLibrary(dataUrl);
            _blAddSticker(dataUrl, libItem && libItem.id);
            _blRenderCreatorTools();
        } else {
            /* 只上传用户方向的一张底图，角色方向在 _blApplyBgAdjust 里自动水平翻转 */
            const hadRaw = !!_blCreate.sendRaw;
            _blCreate.sendRaw = dataUrl;
            _blCreate.recvAuto = true;
            if (!hadRaw && !_blCreate.editingId) _blCreate.textPad = { t: 4, r: 10, b: 4, l: 10 };
            await _blApplyBgAdjust();
        }
    } catch (err) {
        if (typeof showToast === 'function') showToast('图片处理失败：' + (err && err.message ? err.message : '请重试'));
    }
}

/* 背景调整（防抖）：把原图按 移动/压缩 参数重绘到同尺寸画布，再按新图算九宫格切片 */
let _blBgAdjTimer = null;
function _blScheduleBgAdjust() {
    clearTimeout(_blBgAdjTimer);
    _blBgAdjTimer = setTimeout(() => { _blApplyBgAdjust(); }, 260);
}

/* 裁掉四周的透明边距（留 2px 呼吸边），让九宫格切片贴紧图形、比例还原更准。无透明边距时原样返回 */
function _blTrimAlpha(img) {
    try {
        const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) return img;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, w, h).data;
        let top = h, bottom = -1, left = w, right = -1;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (d[(y * w + x) * 4 + 3] > 24) {
                    if (y < top) top = y; if (y > bottom) bottom = y;
                    if (x < left) left = x; if (x > right) right = x;
                }
            }
        }
        if (bottom < 0) return img;
        const pad = 2;
        top = Math.max(0, top - pad); left = Math.max(0, left - pad);
        bottom = Math.min(h - 1, bottom + pad); right = Math.min(w - 1, right + pad);
        const tw = right - left + 1, th = bottom - top + 1;
        if (tw === w && th === h) return img;
        const c2 = document.createElement('canvas');
        c2.width = tw; c2.height = th;
        c2.getContext('2d').drawImage(img, left, top, tw, th, 0, 0, tw, th);
        return c2;
    } catch (e) { return img; }
}

/* 整侧造型气泡（左边整块蘑菇等插画）：九宫格只能拉伸切片，没法把整块插画定比保留。
   这里从原图裁出左侧列做定比浮层 cap；主体底图把左侧列换成「按原图描边颜色/填充渐变画出的圆角气泡左壁」，
   竖线直段随高度伸缩，浮层始终按原比例贴在左上角，长文字也不会把蘑菇拉长 */
function _blBuildSideCap(trimmed, cuts, bodyBox) {
    try {
        if (!trimmed || !cuts || !bodyBox) return null;
        const W = trimmed.naturalWidth || trimmed.width, H = trimmed.naturalHeight || trimmed.height;
        if (!W || !H) return null;
        const x1 = Math.max(1, Math.round(cuts.x1));
        const top = Math.max(0, Math.round(bodyBox.y1));
        const bot = Math.min(H, Math.round(bodyBox.y2));
        const bh = bot - top;
        if (x1 < W * 0.1 || bh < H * 0.2 || x1 >= W - 2) return null;
        const xL = Math.round(x1 * 0.24);
        const R = Math.max(4, Math.round(bh * 0.33));
        const SW = Math.max(3, Math.round(bh * 0.085));
        const xR = Math.min(Math.round(cuts.x2) - 4, x1 + Math.max(30, Math.round((cuts.x2 - x1) * 0.18)));
        if (xR <= xL + R + 4 || xR >= W - 1) return null;
        const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
        /* 读原图像素，取接缝前一列作为模板：同一行的描边/渐变颜色沿水平方向铺到左侧 */
        const readCv = mk(), readCtx = readCv.getContext('2d', { willReadFrequently: true });
        readCtx.drawImage(trimmed, 0, 0);
        const srcData = readCtx.getImageData(0, 0, W, H).data;
        const tx = Math.max(0, xR - 1);
        const strokePx = Math.round(SW / 2);
        const sOff = ((top + Math.min(SW, Math.max(1, bh - 1)) - 1) * W + tx) * 4;
        const stroke = [srcData[sOff], srcData[sOff + 1], srcData[sOff + 2], 253];
        const leftPath = (ctx, inset) => {
            const L = xL + inset, T = top + inset, B = bot - inset;
            const r = Math.max(1, R - inset), right = W + 8;
            ctx.beginPath();
            ctx.moveTo(right, T);
            ctx.lineTo(L + r, T);
            ctx.arc(L + r, T + r, r, -Math.PI / 2, Math.PI, true);
            ctx.lineTo(L, B - r);
            ctx.arc(L + r, B - r, r, Math.PI, Math.PI / 2, true);
            ctx.lineTo(right, B);
            ctx.closePath();
        };
        /* 模板行自带原图上下描边和渐变，铺满外轮廓；左侧圆弧另外补描边，接缝处颜色与原图相邻列一致 */
        const strokeColor = `rgba(${stroke[0]},${stroke[1]},${stroke[2]},${(stroke[3] / 255).toFixed(3)})`;
        const fillCv = mk(), fctx = fillCv.getContext('2d');
        const strip = fctx.createImageData(xR - xL, bh);
        for (let yy = 0; yy < bh; yy++) {
            const srow = ((top + yy) * W + tx) * 4;
            const r = srcData[srow], g = srcData[srow + 1], b = srcData[srow + 2], al = srcData[srow + 3];
            for (let xx = 0; xx < xR - xL; xx++) {
                const o = (yy * (xR - xL) + xx) * 4;
                strip.data[o] = r; strip.data[o + 1] = g; strip.data[o + 2] = b; strip.data[o + 3] = al;
            }
        }
        fctx.putImageData(strip, xL, top);
        fctx.globalCompositeOperation = 'destination-in';
        fctx.fillStyle = '#fff';
        leftPath(fctx, 0); fctx.fill();
        fctx.globalCompositeOperation = 'source-over';
        const arcCv = mk(), actx = arcCv.getContext('2d');
        actx.fillStyle = strokeColor;
        leftPath(actx, 0); actx.fill();
        actx.globalCompositeOperation = 'destination-out';
        leftPath(actx, SW); actx.fill();
        actx.globalCompositeOperation = 'destination-in';
        actx.fillRect(0, 0, xL + R + 2, H);
        actx.globalCompositeOperation = 'source-over';
        const synthCv = mk(), sctx = synthCv.getContext('2d');
        sctx.drawImage(fillCv, 0, 0);
        sctx.drawImage(arcCv, 0, 0);
        /* 拼回底图：左列换成合成气泡左壁，右侧保持原素材 */
        const baseCv = mk(), bctx = baseCv.getContext('2d');
        bctx.drawImage(trimmed, 0, 0);
        bctx.clearRect(0, 0, xR, H);
        bctx.drawImage(synthCv, 0, 0, xR, H, 0, 0, xR, H);
        /* 定比浮层：原图最左一列（蘑菇伞盖 + 左侧装饰） */
        const capCv = document.createElement('canvas');
        capCv.width = x1; capCv.height = H;
        capCv.getContext('2d').drawImage(trimmed, 0, 0, x1, H, 0, 0, x1, H);
        return { base: baseCv, capData: capCv.toDataURL('image/png'), capW: x1, capH: H };
    } catch (e) { return null; }
}

/* 角色边底图：把用户底图水平翻转（文字/贴纸不跟着翻） */
function _blMirrorCanvas(img) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0);
    return c;
}

async function _blApplyBgAdjust() {
    if (!_blCreate.sendRaw) return;
    const clampNum = (v, lo, hi, dft) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dft;
    };
    const ox = clampNum(_blCreate.bgOX, -50, 50, 0), oy = clampNum(_blCreate.bgOY, -50, 50, 0);
    const sx = clampNum(_blCreate.bgSX, 50, 200, 100) / 100;
    const sy = clampNum(_blCreate.bgSY, 50, 200, 100) / 100;
    const needs = ox !== 0 || oy !== 0 || sx !== 1 || sy !== 1;
    let src = _blCreate.sendRaw;
    if (needs) {
        const img = await _blLoadImage(src);
        const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const ctx = c.getContext('2d');
        const dw = W * sx, dh = H * sy;
        const dx = (W - dw) / 2 + ox / 100 * W;
        const dy = (H - dh) / 2 + oy / 100 * H;
        ctx.drawImage(img, dx, dy, dw, dh);
        src = c.toDataURL('image/png');
    }
    const trimmed = _blTrimAlpha(await _blLoadImage(src));
    const W = trimmed.naturalWidth || trimmed.width, H = trimmed.naturalHeight || trimmed.height;
    const cutMeta = {};
    let cuts = _blComputeCutsV2(trimmed, cutMeta);
    const k = _BL_BASE_H / H;
    const color = _blAutoTextColor(trimmed);
    let visual = trimmed, capSrc = '', capW = 0, capH = 0;
    let layerData = null;
    /* 异形带装饰底图：走分层渲染（外壳+左右装饰），旧 sideCap 方案会拉伸糊边，不再使用 */
    if (cutMeta.irregular && cutMeta.bodyBox) {
        const layerCuts = { x1: cuts.x1, x2: cuts.x2, y1: cutMeta.bodyBox.y1, y2: cutMeta.bodyBox.y2 };
        const built = _blBuildLayerData(trimmed, layerCuts, cutMeta);
        if (built) {
            /* 切线默认取气泡直筒本体（上下留出完整圆角/头尾）；用户拖动上下切线即可调节多行时的拉伸范围 */
            cuts = layerCuts;
            layerData = built;
            visual = trimmed;
            _blCreate.layerData = built;
            _blCreate.layerImg = trimmed;
            _blCreate.layerMeta = cutMeta;
        }
    }
    if (!layerData) {
        _blCreate.layerData = null; _blCreate.layerImg = null; _blCreate.layerMeta = null;
        if (cutMeta.sideCap && cutMeta.bodyBox) {
            const built = _blBuildSideCap(trimmed, cuts, cutMeta.bodyBox);
            if (built) { visual = built.base; capSrc = built.capData; capW = built.capW; capH = built.capH; }
        }
    }
    _blCreate.capSrc = capSrc; _blCreate.capW = capW; _blCreate.capH = capH;
    _blCreate.sendSrc = visual.toDataURL('image/png');
    _blCreate.srcW = W; _blCreate.srcH = H;
    _blCreate.cuts = cuts; _blCreate.geoK = k;
    _blCreate.boxCuts = cutMeta.bodyBox || cuts;
    _blCreate.textBox = null;
    _blCreate.sendGeo = _blGeoFromCuts(W, H, cuts, color, k);
    /* 角色边：同一张图自动水平翻转（左右切线跟着镜像） */
    const mirrored = _blMirrorCanvas(visual);
    _blCreate.recvSrc = mirrored.toDataURL('image/png');
    _blCreate.recvGeo = _blGeoFromCuts(W, H, _blMirrorCuts(cuts, W, H), color, k);
    _blCreate.recvAuto = true;
    _blRenderCreatorTools();
}

/* 贴纸实例（同一气泡可贴多张，每张独立位置/大小） */
function _blActiveSticker() {
    const arr = _blCreate.stickers || [];
    if (!arr.length) return null;
    return arr.find(x => x.id === _blCreate.activeStickerId) || arr[arr.length - 1];
}
function _blAddSticker(src, libId) {
    if (!src) return null;
    if (!Array.isArray(_blCreate.stickers)) _blCreate.stickers = [];
    /* 新贴纸依次错开一点位置，连续贴多张时不会完全叠在一起 */
    const spots = [[82, 18], [62, 34], [42, 50], [68, 68], [28, 72], [50, 18]];
    const [x, y] = spots[_blCreate.stickers.length % spots.length];
    const item = { id: 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), libId: libId || '', src: src, x: x, y: y, scale: 32 };
    _blCreate.stickers.push(item);
    _blCreate.activeStickerId = item.id;
    return item;
}
function _blRemoveActiveSticker() {
    const arr = _blCreate.stickers || [];
    const cur = _blActiveSticker();
    if (!cur) return;
    const idx = arr.findIndex(x => x.id === cur.id);
    if (idx > -1) arr.splice(idx, 1);
    const next = arr[arr.length - 1];
    _blCreate.activeStickerId = next ? next.id : '';
}
function _blGetStickerProp(key) {
    const s = _blActiveSticker();
    if (!s) return key === 'stickerScale' ? 32 : 50;
    if (key === 'stickerX') return s.x;
    if (key === 'stickerY') return s.y;
    return s.scale;
}
function _blSetStickerProp(key, v) {
    const s = _blActiveSticker();
    if (!s) return;
    const n = Math.round(Number(v) || 0);
    if (key === 'stickerX') s.x = Math.max(0, Math.min(100, n));
    else if (key === 'stickerY') s.y = Math.max(0, Math.min(100, n));
    else if (key === 'stickerScale') s.scale = Math.max(5, Math.min(90, n));
}
/* 贴纸定位 CSS（预览用）：X/Y 为中心点百分比 */
function _blStickerCss(st) {
    return `left:${st.x}%;top:${st.y}%;transform:translate(-50%,-50%);width:${st.scale}%;`;
}

/* 预览区同步用户自定义 CSS（不再往全局 head 注入，只在预览 iframe 里生效） */
let _blPvTimer = null;
function _blSyncPreviewCss() {
    const old = document.getElementById('bcr-css-style');
    if (old) old.remove();
    clearTimeout(_blPvTimer);
    _blPvTimer = setTimeout(_blRenderCreatorPreview, 240);
}

function _blEscHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* 预览里用的用户头像：和聊天页发送方头像取同一来源（当前私聊的 myAvatar → 角色 myAvatar → 我的头像） */
function _blGetUserAvatar() {
    try {
        if (typeof db !== 'undefined') {
            if (typeof currentChatType !== 'undefined' && currentChatType === 'private' && typeof currentChatId !== 'undefined') {
                const cur = (db.characters || []).find(x => x && x.id === currentChatId);
                if (cur && cur.myAvatar) return cur.myAvatar;
            }
            const first = (db.characters || []).find(x => x && x.myAvatar);
            if (first) return first.myAvatar;
            if (db.me && db.me.avatar) return db.me.avatar;
        }
    } catch (e) { /* 忽略 */ }
    return 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';
}

/* 预览里用的角色头像：当前私聊角色 avatar → 第一个角色 avatar → 默认头像 */
function _blGetRoleAvatar() {
    try {
        if (typeof db !== 'undefined') {
            if (typeof currentChatType !== 'undefined' && currentChatType === 'private' && typeof currentChatId !== 'undefined') {
                const cur = (db.characters || []).find(x => x && x.id === currentChatId);
                if (cur && cur.avatar) return cur.avatar;
            }
            const first = (db.characters || []).find(x => x && x.avatar);
            if (first) return first.avatar;
        }
    } catch (e) { /* 忽略 */ }
    return 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
}

/* 拉伸区域 / 内容区域 编辑器：重建（换图/回填时） */
function _blRenderSliceEditor() {
    const stage = document.getElementById('bcr-slice-editor');
    if (!stage) return;
    if (!_blCreate.sendSrc || !_blCreate.sendGeo || !_blCreate.srcW || !_blCreate.srcH) {
        stage.innerHTML = '<div class="bcr-slice-empty"></div>';
        return;
    }
    const mode = _blCreate.sliceMode === 'content' ? 'content' : 'stretch';
    stage.innerHTML = `<div class="bcr-slice-wrap" id="bcr-slice-wrap">
        <img src="${_blCreate.sendSrc}" alt="" draggable="false">
        <div class="bcr-slice-overlay mode-${mode}" id="bcr-slice-overlay">
            <div class="bcr-slice-box" id="bcr-slice-box"></div>
            <div class="bcr-slice-hit v" data-mode="stretch" data-handle="x1"></div>
            <div class="bcr-slice-hit v" data-mode="stretch" data-handle="x2"></div>
            <div class="bcr-slice-hit h" data-mode="stretch" data-handle="y1"></div>
            <div class="bcr-slice-hit h" data-mode="stretch" data-handle="y2"></div>
            <div class="bcr-slice-hit v" data-mode="content" data-handle="cl"></div>
            <div class="bcr-slice-hit v" data-mode="content" data-handle="cr"></div>
            <div class="bcr-slice-hit h" data-mode="content" data-handle="ct"></div>
            <div class="bcr-slice-hit h" data-mode="content" data-handle="cb"></div>
        </div>
    </div>`;
    _blSyncSliceEditor();
}

/* 只更新虚线和内容框的位置（拖动时调用，不重建 DOM） */
function _blSyncSliceEditor() {
    const ov = document.getElementById('bcr-slice-overlay');
    if (!ov) return;
    const W = _blCreate.srcW, H = _blCreate.srcH, cuts = _blCreate.cuts;
    if (!W || !H || !cuts) return;
    const mode = _blCreate.sliceMode === 'content' ? 'content' : 'stretch';
    ov.classList.toggle('mode-stretch', mode === 'stretch');
    ov.classList.toggle('mode-content', mode === 'content');
    document.querySelectorAll('#bcr-sec-slice .bcr-slice-tab').forEach(b => {
        b.classList.toggle('on', b.dataset.smode === mode);
    });
    const setPos = (handle, prop, pct) => {
        const el = ov.querySelector(`.bcr-slice-hit[data-handle="${handle}"]`);
        if (el) el.style[prop] = Math.max(0, Math.min(100, pct)) + '%';
    };
    const x1p = cuts.x1 / W * 100, x2p = cuts.x2 / W * 100;
    const y1p = cuts.y1 / H * 100, y2p = cuts.y2 / H * 100;
    setPos('x1', 'left', x1p); setPos('x2', 'left', x2p);
    setPos('y1', 'top', y1p); setPos('y2', 'top', y2p);
    /* 内容区域：独立的内容框（不跟拉伸切线绑定，切线再窄也不会被压成一条线） */
    const tbox = _blEnsureTextBox();
    if (!tbox) return;
    const cx1 = tbox.x1 * 100, cx2 = tbox.x2 * 100;
    const cy1 = tbox.y1 * 100, cy2 = tbox.y2 * 100;
    const box = document.getElementById('bcr-slice-box');
    if (box) {
        box.style.left = cx1 + '%'; box.style.top = cy1 + '%';
        box.style.width = (cx2 - cx1) + '%'; box.style.height = (cy2 - cy1) + '%';
    }
    setPos('cl', 'left', cx1); setPos('cr', 'left', cx2);
    setPos('ct', 'top', cy1); setPos('cb', 'top', cy2);
}

/* 应用新的拉伸切线：重算用户边 / 角色边（镜像）的九宫格。
   文字位置按旧切线换算成源图锚点后保持不变，内容框与预览文字都不会被拉伸切线带着跑 */
function _blApplyStretchCuts(c) {
    if (!c || !_blCreate.srcW || !_blCreate.srcH || !_blCreate.cuts) return;
    const W = _blCreate.srcW, H = _blCreate.srcH;
    const k = _blCreate.geoK || (_BL_BASE_H / H);
    const oldCuts = _blCreate.cuts, tp = _blCreate.textPad || { t: 0, r: 0, b: 0, l: 0 };
    _blEnsureTextBox();
    const anchor = {
        l: oldCuts.x1 + (Number(tp.l) || 0) / k,
        r: oldCuts.x2 - (Number(tp.r) || 0) / k,
        t: oldCuts.y1 + (Number(tp.t) || 0) / k,
        b: oldCuts.y2 - (Number(tp.b) || 0) / k
    };
    const color = (_blCreate.sendGeo && _blCreate.sendGeo.textColor) || '#333333';
    const isLayered = !!_blCreate.layerData;
    _blCreate.cuts = c;
    _blCreate.textPad = {
        t: isLayered ? tp.t : _blRoundPad((anchor.t - c.y1) * k),
        r: _blRoundPad((c.x2 - anchor.r) * k),
        b: isLayered ? tp.b : _blRoundPad((c.y2 - anchor.b) * k),
        l: _blRoundPad((anchor.l - c.x1) * k)
    };
    _blCreate.sendGeo = _blGeoFromCuts(W, H, c, color, k);
    _blCreate.recvGeo = _blGeoFromCuts(W, H, _blMirrorCuts(c, W, H), color, k);
    if (_blCreate.layerData && _blCreate.layerImg && _blCreate.layerMeta) {
        const bc = _blCreate.boxCuts || _blCreate.layerMeta.bodyBox;
        const rebuilt = _blBuildLayerData(_blCreate.layerImg,
            { x1: c.x1, x2: c.x2, y1: bc.y1, y2: bc.y2 }, _blCreate.layerMeta);
        if (rebuilt) _blCreate.layerData = rebuilt;
    }
    _blRenderCreatorPreview();
    _blSyncSliceEditor();
    _blSyncCreatorNumFields();
}

/* 按比例设置某条切线（测试和拖动共用）；handle: x1/x2/y1/y2 */
function _blSetCutFrac(handle, frac) {
    if (!_blCreate.cuts || !_blCreate.srcW || !_blCreate.srcH) return;
    const W = _blCreate.srcW, H = _blCreate.srcH;
    const c = { ..._blCreate.cuts };
    const f = Math.max(0, Math.min(1, Number(frac) || 0));
    if (handle === 'x1' || handle === 'x2') {
        const gap = Math.max(4, Math.round(W * 0.06));
        const v = Math.round(f * W);
        if (handle === 'x1') c.x1 = Math.max(2, Math.min(c.x2 - gap, v));
        else c.x2 = Math.min(W - 2, Math.max(c.x1 + gap, v));
    } else if (handle === 'y1' || handle === 'y2') {
        const gap = Math.max(4, Math.round(H * 0.06));
        const v = Math.round(f * H);
        if (handle === 'y1') c.y1 = Math.max(2, Math.min(c.y2 - gap, v));
        else c.y2 = Math.min(H - 2, Math.max(c.y1 + gap, v));
    } else return;
    _blApplyStretchCuts(c);
}

/* 编辑器拖动：拉伸模式拖 4 条切线；内容模式拖内容框四边（换算成 文字位置 的 上/右/下/左） */
function _blSlicePointerDown(e) {
    const hit = e.target && e.target.closest ? e.target.closest('.bcr-slice-hit') : null;
    if (!hit) return;
    if (!_blCreate.cuts || !_blCreate.srcW || !_blCreate.srcH) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const wrap = document.getElementById('bcr-slice-wrap');
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    e.preventDefault();
    const kind = hit.dataset.handle;
    const sx = e.clientX, sy = e.clientY;
    const origCuts = { ..._blCreate.cuts };
    const origBox = _blEnsureTextBox() ? { ..._blCreate.textBox } : null;
    const W = _blCreate.srcW, H = _blCreate.srcH;
    const k = _blCreate.geoK || (_BL_BASE_H / H);
    const onMove = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (kind === 'x1' || kind === 'x2' || kind === 'y1' || kind === 'y2') {
            const c = { ...origCuts };
            if (kind === 'x1' || kind === 'x2') {
                const gap = Math.max(4, Math.round(W * 0.06));
                const v = Math.round(origCuts[kind] + dx / rect.width * W);
                if (kind === 'x1') c.x1 = Math.max(2, Math.min(origCuts.x2 - gap, v));
                else c.x2 = Math.min(W - 2, Math.max(origCuts.x1 + gap, v));
            } else {
                const gap = Math.max(4, Math.round(H * 0.06));
                const v = Math.round(origCuts[kind] + dy / rect.height * H);
                if (kind === 'y1') c.y1 = Math.max(2, Math.min(origCuts.y2 - gap, v));
                else c.y2 = Math.min(H - 2, Math.max(origCuts.y1 + gap, v));
            }
            _blApplyStretchCuts(c);
        } else {
            /* 拖动内容框：直接改独立的源图比例框，再按当前拉伸切线换算成文字位置（不反向限制内容框） */
            if (!origBox) return;
            const nb = { ...origBox };
            const minGap = 0.04;
            const fx = dx / rect.width, fy = dy / rect.height;
            if (kind === 'cl') nb.x1 = Math.max(0, Math.min(origBox.x2 - minGap, origBox.x1 + fx));
            else if (kind === 'cr') nb.x2 = Math.min(1, Math.max(origBox.x1 + minGap, origBox.x2 + fx));
            else if (kind === 'ct') nb.y1 = Math.max(0, Math.min(origBox.y2 - minGap, origBox.y1 + fy));
            else if (kind === 'cb') nb.y2 = Math.min(1, Math.max(origBox.y1 + minGap, origBox.y2 + fy));
            else return;
            _blCreate.textBox = _blNormalizeTextBox(nb, 0.04, 0.04);
            _blCreate.textPad = _blBoxToPad(_blCreate.textBox, _blCreate.boxCuts || _blCreate.cuts, W, H, k);
            _blRenderCreatorPreview();
            _blSyncSliceEditor();
            _blSyncCreatorNumFields();
        }
    };
    const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
}

/* 贴纸库（存 db.bubbleStickerLibrary，随 db 一起持久化） */
function _getBubbleStickerLibrary() {
    if (typeof db === 'undefined') return [];
    if (!Array.isArray(db.bubbleStickerLibrary)) db.bubbleStickerLibrary = [];
    return db.bubbleStickerLibrary;
}
function _saveBubbleStickerToLibrary(src) {
    if (!src) return null;
    const arr = _getBubbleStickerLibrary();
    const exist = arr.find(x => x && x.src === src);
    if (exist) return exist;
    const item = { id: 'stk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), src: src };
    arr.push(item);
    if (typeof saveData === 'function') {
        try { const p = saveData(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 忽略 */ }
    }
    return item;
}
function _blRenderStickerLibrary() {
    const box = document.getElementById('bcr-stk-library');
    if (!box) return;
    const btn = document.getElementById('bcr-stk-manage');
    const bar = document.getElementById('bcr-stk-lib-bar');
    const del = document.getElementById('bcr-stk-lib-del');
    const arr = _getBubbleStickerLibrary().filter(x => x && x.id && x.src);
    if (btn) {
        btn.textContent = _blStkManageMode ? '完成' : '管理';
        btn.classList.toggle('on', _blStkManageMode);
        btn.style.visibility = arr.length ? 'visible' : 'hidden';
    }
    box.classList.toggle('managing', _blStkManageMode);
    if (!arr.length) {
        box.innerHTML = '<div class="bcr-stk-lib-empty">暂无贴纸</div>';
    } else {
        box.innerHTML = arr.map(item => {
            const picked = _blStkManageMode && _blStkManagePick.has(item.id);
            return `<button type="button" class="bcr-stk-tile${picked ? ' picked' : ''}" data-id="${_blEscHtml(item.id)}" aria-label="贴纸">`
                + `<img src="${_blEscHtml(item.src)}" alt=""><span class="bcr-stk-check"></span></button>`;
        }).join('');
    }
    if (bar) bar.style.display = _blStkManageMode ? 'flex' : 'none';
    if (del) del.disabled = _blStkManagePick.size === 0;
    if (!_blStkManageMode) _blStkManagePick.clear();
}
function _blDeletePickedStickers() {
    if (!_blStkManagePick.size) return;
    const ids = new Set(_blStkManagePick);
    const arr = _getBubbleStickerLibrary();
    const removedSrcs = new Set();
    const keep = [];
    arr.forEach(x => {
        if (x && ids.has(x.id)) removedSrcs.add(x.src);
        else keep.push(x);
    });
    if (typeof db !== 'undefined') db.bubbleStickerLibrary = keep;
    /* 预览里已经贴上去的对应贴纸也一起清掉，不影响别的贴纸 */
    const keptStks = (_blCreate.stickers || []).filter(s => s && !(s.libId && ids.has(s.libId)) && !removedSrcs.has(s.src));
    _blCreate.stickers = keptStks;
    if (!keptStks.some(s => s.id === _blCreate.activeStickerId)) {
        _blCreate.activeStickerId = keptStks.length ? keptStks[keptStks.length - 1].id : '';
    }
    _blStkManageMode = false;
    _blStkManagePick.clear();
    if (typeof saveData === 'function') {
        try { const p = saveData(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 忽略 */ }
    }
    _blRenderCreatorTools();
}

/* 上传块 / 贴纸工具 重渲染 */
function _blRenderCreatorTools() {
    /* 设置 App 风格：上传项只显示横排文字状态，不再铺大图预览 */
    const sendVal = document.getElementById('bcr-up-send-val');
    if (sendVal) sendVal.textContent = _blCreate.sendSrc ? '已上传' : '未上传';
    const upSend = document.getElementById('bcr-up-send');
    if (upSend) upSend.classList.toggle('filled', !!_blCreate.sendSrc);
    const hasStk = (_blCreate.stickers || []).length > 0;
    const stkVal = document.getElementById('bcr-up-sticker-val');
    if (stkVal) stkVal.textContent = hasStk ? '已上传' : '未上传';
    const upStk = document.getElementById('bcr-up-sticker');
    if (upStk) upStk.classList.toggle('filled', hasStk);

    const tools = document.getElementById('bcr-sticker-tools');
    if (tools) tools.style.display = hasStk ? 'flex' : 'none';
    const delBtn = document.getElementById('bcr-sticker-del');
    if (delBtn) delBtn.style.display = hasStk ? '' : 'none';
    _blRenderStickerLibrary();
    _blSyncCreatorNumFields();
    _blRenderSliceEditor();
    _blRenderCreatorPreview();
}

/* 预览里的气泡和贴纸都可直接拖动：
   · 贴纸：拖动改「贴纸 X / Y」百分比（0~100），可拖到气泡正中盖住气泡
   · 气泡：拖动改「气泡位置」，头像固定不动，只作参考 */
function _blBindPreviewBubbleDrag() {
    const pv = document.getElementById('bcr-preview');
    if (!pv) return;
    pv.addEventListener('pointerdown', e => {
        if (_blCreate.mode === 'css') return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const stkEl = e.target && e.target.closest ? e.target.closest('.bcr-stk') : null;
        if (stkEl && pv.contains(stkEl)) {
            const sid = stkEl.getAttribute('data-sid');
            const item = (_blCreate.stickers || []).find(s => s.id === sid);
            const bub = stkEl.closest('.bcr-bubble, .bcr-default-bubble');
            if (!item || !bub) return;
            /* 按到哪张就拖哪张；工具里的 X / Y / 大小也跟着切到这一张 */
            _blCreate.activeStickerId = item.id;
            _blSyncCreatorNumFields();
            const rect = bub.getBoundingClientRect();
            /* 贴纸 left/top 的百分比是相对气泡 padding box（不含边框）算的，拖动换算用 clientWidth/Height 才对齐 */
            const bw = bub.clientWidth || rect.width, bh = bub.clientHeight || rect.height;
            if (bw < 1 || bh < 1) return;
            const sx = e.clientX, sy = e.clientY;
            const ox = Number(item.x) || 0, oy = Number(item.y) || 0;
            const cl = v => Math.max(0, Math.min(100, Math.round(v)));
            e.preventDefault();
            const onMove = ev => {
                item.x = cl(ox + (ev.clientX - sx) / bw * 100);
                item.y = cl(oy + (ev.clientY - sy) / bh * 100);
                _blRenderCreatorPreview();
                _blSyncCreatorNumFields();
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
            };
            window.addEventListener('pointermove', onMove, { passive: false });
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
            return;
        }
        const bub = e.target && e.target.closest ? e.target.closest('.bcr-bubble, .bcr-default-bubble') : null;
        if (!bub || !pv.contains(bub)) return;
        const sx = e.clientX, sy = e.clientY;
        const ox = _blClampBubbleOffset(_blCreate.bubbleX), oy = _blClampBubbleOffset(_blCreate.bubbleY);
        const bounds = _blGetBubblePosBounds();
        const clx = v => Math.max(bounds.minX, Math.min(bounds.maxX, Math.round(v)));
        const cly = v => Math.max(bounds.minY, Math.min(bounds.maxY, Math.round(v)));
        e.preventDefault();
        const onMove = ev => {
            const dx = ev.clientX - sx, dy = ev.clientY - sy;
            _blCreate.bubbleX = clx(ox + dx);
            _blCreate.bubbleY = cly(oy + dy);
            _blApplyPreviewBubbleOffset();
            _blSyncBubblePosSliderValues();
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
        };
        window.addEventListener('pointermove', onMove, { passive: false });
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
    });
}

/* 创建页实时预览：和聊天页完全同宽的消息区（左右各 10px），
   上面一条用户单行短气泡（用户头像在右），下面一条角色多行长气泡（角色头像在左），
   使用同一套字号/行高/头像尺寸/最大宽度/文字位置，改上/下/左/右这里和聊天页完全同步 */
function _blRenderCreatorPreview() {
    const pv = document.getElementById('bcr-preview');
    if (!pv) return;
    if (_blCreate.mode === 'css') {
        pv.innerHTML = '';
        pv.appendChild(_blCssPreviewIframe());
        return;
    }
    const bscale = Math.max(0.5, Math.min(1.5, (Number(_blCreate.bubbleScale) || 100) / 100));
    const sc = v => Math.round(Math.max(0, Math.round(Number(v) || 0)) * bscale * 10) / 10;
    const tp = _blCreate.textPad;
    const pad = `${sc(tp.t)}px ${sc(tp.r)}px ${sc(tp.b)}px ${sc(tp.l)}px`;
    /* 角色侧底图水平镜像：左右内边距互换，保证两边文字起点跟内容框一致 */
    const recvPad = `${sc(tp.t)}px ${sc(tp.l)}px ${sc(tp.b)}px ${sc(tp.r)}px`;
    /* 负数文字位置（左/上）：padding 钳到 0，超出部分用 translate 补（跟着气泡缩放） */
    const sx = ((Number(tp.l) || 0) < 0 ? Number(tp.l) : 0) * bscale;
    const sy = ((Number(tp.t) || 0) < 0 ? Number(tp.t) : 0) * bscale;
    const rsx = ((Number(tp.r) || 0) < 0 ? Number(tp.r) : 0) * bscale;
    const r1 = v => Math.round(v * 10) / 10;
    const shiftSty = (sx || sy) ? `display:inline-block;transform:translate(${r1(sx)}px,${r1(sy)}px);` : '';
    const recvShiftSty = (rsx || sy) ? `display:inline-block;transform:translate(${r1(rsx)}px,${r1(sy)}px);` : '';
    const stks = (_blCreate.stickers || []).filter(s => s && s.src)
        .map(s => `<img class="bcr-stk" data-sid="${_blEscHtml(s.id)}" src="${_blEscHtml(s.src)}" draggable="false" alt="" style="${_blStickerCss(s)}">`)
        .join('');
    const userAvatarUrl = _blEscHtml(_blGetUserAvatar());
    const roleAvatarUrl = _blEscHtml(_blGetRoleAvatar());
    const bubbleX = _blClampBubbleOffset(_blCreate.bubbleX);
    const bubbleY = _blClampBubbleOffset(_blCreate.bubbleY);
    const offsetSty = `position:relative;left:${bubbleX}px;top:${bubbleY}px;`;
    /* 头像固定不动，只作为移动气泡的参考；8px 间距与聊天页 .message-bubble 默认 margin 完全一致 */
    const userAvatar = `<div class="bcr-avatar-wrap"><img class="bcr-avatar" src="${userAvatarUrl}" alt=""></div>`;
    const roleAvatar = `<div class="bcr-avatar-wrap"><img class="bcr-avatar" src="${roleAvatarUrl}" alt=""></div>`;
    const shortText = _BL_PREVIEW_SHORT;
    const longText = _BL_PREVIEW_LONG;
    const layerData = _blCreate.layerData;
    const pvMode = _blNormalizeMultiMode(_blCreate.multiMode);
    if (layerData && layerData.shellSrc && pvMode !== 'stretch') {
        const sendCol = (_blCreate.sendGeo && _blCreate.sendGeo.textColor) || '#333333';
        const recvCol = (_blCreate.recvGeo && _blCreate.recvGeo.textColor) || sendCol;
        const tempTheme = {
            layerV4: true, layer: layerData, artScale: _blNormalizeArtScale(_blCreate.artScale),
            multiMode: _blNormalizeMultiMode(_blCreate.multiMode),
            bubbleScale: Math.round(bscale * 100), textPad: tp,
            sendTextColor: sendCol, receiveTextColor: recvCol, textColor: sendCol,
            bubbleX: 0, bubbleY: 0
        };
        let layerStyle = document.getElementById('bcr-preview-layer-style');
        if (!layerStyle) {
            layerStyle = document.createElement('style');
            layerStyle.id = 'bcr-preview-layer-style';
            document.head.appendChild(layerStyle);
        }
        layerStyle.textContent = _blLayerCss(tempTheme, '#bcr-preview .bcr-bubble', false);
        const mkLayerBubble = (cls, lineCls, text, shiftCss) => `<span class="bcr-bubble ${cls} bl-layered ${lineCls}" style="${offsetSty}"><span class="bubble-content" style="${shiftCss}">${_blEscHtml(text)}</span>${stks}</span>`;
        const sentBubble = mkLayerBubble('sent', 'bl-one', shortText, shiftSty);
        const recvBubble = mkLayerBubble('received', 'bl-multi', longText, recvShiftSty);
        pv.innerHTML = `<div class="bcr-row sent">${userAvatar}${sentBubble}</div>`
            + `<div class="bcr-row received">${roleAvatar}${recvBubble}</div>`;
        /* 多行预览按实际行数写入自动放大倍数（左侧造型随高度放大） */
        try {
            const sentEl = pv.querySelector('.bcr-bubble.sent');
            const recvEl = pv.querySelector('.bcr-bubble.received');
            if (sentEl) _blSetBubbleAutoScale(sentEl, _blCountBubbleLines(sentEl));
            if (recvEl) _blSetBubbleAutoScale(recvEl, _blCountBubbleLines(recvEl));
        } catch (eAuto) { /* 忽略 */ }
        _blSyncBubblePosSliders();
        _blSyncArtScaleUi();
        return;
    }
    const oldLayerStyle = document.getElementById('bcr-preview-layer-style');
    if (oldLayerStyle) oldLayerStyle.remove();
    if (!_blCreate.sendSrc || !_blCreate.sendGeo) {
        pv.innerHTML = `<div class="bcr-row sent">${userAvatar}<span class="bcr-default-bubble sent" style="${offsetSty}">${_blEscHtml(shortText)}${stks}</span></div>`
            + `<div class="bcr-row received">${roleAvatar}<span class="bcr-default-bubble received" style="${offsetSty}">${_blEscHtml(longText)}${stks}</span></div>`;
        _blSyncBubblePosSliders();
        return;
    }
    const sendGeo = _blCreate.sendGeo;
    const recvGeo = _blCreate.recvGeo || sendGeo;
    const capTag = (cls, geo) => {
        if (!_blCreate.capSrc || !(_blCreate.capW > 0) || !(_blCreate.capH > 0)) return '';
        const p = String(_bubbleScaleWidthStr(geo.width, bscale)).trim().split(/\s+/).map(v => parseFloat(v) || 0);
        if (p.length !== 4) return '';
        const recv = cls === 'received';
        const edge = recv ? p[1] : p[3], top = p[0];
        const h = Math.round(edge * _blCreate.capH / _blCreate.capW * 10) / 10;
        if (!(edge > 0) || !(h > 0)) return '';
        const pos = recv ? `right:-${edge}px;transform:scaleX(-1);` : `left:-${edge}px;`;
        return `<span class="bcr-cap" aria-hidden="true" style="position:absolute;${pos}top:-${top}px;width:${edge}px;height:${h}px;background-image:url('${_blCreate.capSrc}');background-repeat:no-repeat;background-size:100% 100%;pointer-events:none;z-index:2;"></span>`;
    };
    const mkBubble = (cls, src, geo, text, padCss, shiftCss) => `<span class="bcr-bubble ${cls}" style="border-width:${_bubbleScaleWidthStr(geo.width, bscale)};border-image-source:url('${src}');border-image-slice:${geo.slice} fill;color:${geo.textColor || '#333'};padding:${padCss};${offsetSty}"><span class="bubble-content" style="${shiftCss}">${_blEscHtml(text)}</span>${stks}${capTag(cls, geo)}</span>`;
    const sentBubble = mkBubble('sent', _blCreate.sendSrc, sendGeo, shortText, pad, shiftSty);
    const recvBubble = mkBubble('received', _blCreate.recvSrc || _blCreate.sendSrc, recvGeo, longText, recvPad, recvShiftSty);
    pv.innerHTML = `<div class="bcr-row sent">${userAvatar}${sentBubble}</div>`
        + `<div class="bcr-row received">${roleAvatar}${recvBubble}</div>`;
    _blSyncBubblePosSliders();
}

/* CSS 模式预览：和「角色设置 → 自定义气泡样式」那个预览同一套做法
   把用户 CSS 原样灌进一个沙箱 iframe（选择器像真实页面一样命中，且绝不污染外层） */
function _blCssPreviewIframe() {
    const css = String(_blCreate.customCss || '').trim();
    const safeCss = css.replace(/<\/(style|script)/gi, '<\\/$1');
    const fallback = css ? '' : `
        .message-bubble{max-width:72%;padding:9px 13px;border-radius:16px;font-size:calc(14px * var(--app-font-scale, 1));line-height:1.45;
            box-shadow:0 2px 8px rgba(31,41,66,.10);}
        .message-bubble.received{background:#fff;color:#333;border-bottom-left-radius:5px;}
        .message-bubble.sent{background:#d7ecff;color:#123149;border-bottom-right-radius:5px;}
    `;
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.style.cssText = 'width:100%;height:210px;border:none;display:block;background:transparent;border-radius:14px;';
    const userAv = _blEscHtml(_blGetUserAvatar());
    const roleAv = _blEscHtml(_blGetRoleAvatar());
    frame.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
        html,body{height:100%;margin:0;padding:0;background:transparent;font-family:-apple-system,'PingFang SC',sans-serif;}
        #chat-room-screen{min-height:100%;box-sizing:border-box;padding:16px 10px;display:flex;flex-direction:column;justify-content:center;gap:12px;}
        .message-bubble-row{display:flex;align-items:flex-start;width:100%;gap:8px;}
        .message-bubble-row.sent-row{justify-content:flex-end;}
        .message-bubble-row.received-row{justify-content:flex-start;}
        .pv-avatar{flex:none;width:36px;height:36px;border-radius:50%;object-fit:cover;background:#eee;display:block;}
        ${fallback}
    </style><style>${safeCss}</style><style>
        /* 用户 CSS 之后兜底：预览里除气泡外的一切保持透明，不铺背景 */
        html,body,#chat-room-screen{background:transparent !important;background-image:none !important;border:none !important;box-shadow:none !important;}
    </style></head><body>
    <div id="chat-room-screen">
        <div class="message-bubble-row sent-row"><div class="message-bubble sent">${_blEscHtml(_BL_PREVIEW_SHORT)}</div><img class="pv-avatar" src="${userAv}" alt=""></div>
        <div class="message-bubble-row received-row"><img class="pv-avatar" src="${roleAv}" alt=""><div class="message-bubble received">${_blEscHtml(_BL_PREVIEW_LONG)}</div></div>
    </div>
    </body></html>`;
    return frame;
}

/* 贴纸合成进气泡图（X/Y 中心点百分比 + 大小），返回 PNG dataURL */
function _blComposeSticker(srcImg, stickerImg, xPct, yPct, scaleFrac) {
    const W = srcImg.naturalWidth || srcImg.width, H = srcImg.naturalHeight || srcImg.height;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.drawImage(srcImg, 0, 0);
    const sw = W * scaleFrac;
    const sh = sw * (stickerImg.naturalHeight || stickerImg.height) / (stickerImg.naturalWidth || stickerImg.width);
    const x = W * xPct / 100 - sw / 2;
    const y = H * yPct / 100 - sh / 2;
    ctx.drawImage(stickerImg, x, y, sw, sh);
    return c.toDataURL('image/png');
}

/* 把当前气泡上贴的所有贴纸按顺序一起烘焙进气泡图（保存后聊天里跟着气泡显示） */
async function _blComposeStickers(srcImg, list) {
    const W = srcImg.naturalWidth || srcImg.width, H = srcImg.naturalHeight || srcImg.height;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.drawImage(srcImg, 0, 0);
    for (const s of list) {
        const img = await _blLoadImage(s.src);
        const sw = W * (Math.max(5, Math.min(90, Number(s.scale) || 32)) / 100);
        const sh = sw * (img.naturalHeight || img.height) / (img.naturalWidth || img.width);
        const x = W * (Number(s.x) || 0) / 100 - sw / 2;
        const y = H * (Number(s.y) || 0) / 100 - sh / 2;
        ctx.drawImage(img, x, y, sw, sh);
    }
    return c.toDataURL('image/png');
}

async function _blSaveCreated() {
    /* 「基础」第一行的名称输入框就是气泡名字（旧 CSS 气泡在样式面板里） */
    const nameEl = _blCreate.mode === 'css'
        ? (document.getElementById('bcr-title-css') || document.getElementById('bcr-title'))
        : document.getElementById('bcr-title');
    const name = ((nameEl && nameEl.value.trim()) || String(_blCreate.name || '').trim()) || '我的气泡';
    const hasImg = !!(_blCreate.sendSrc || _blCreate.recvSrc);
    const hasCss = !!String(_blCreate.customCss || '').trim();
    if (!hasImg && !hasCss) {
        if (typeof showToast === 'function') showToast('先上传气泡背景图');
        return;
    }
    try {
        let send = '', recv = '', sendGeo = null, recvGeo = null;
        if (hasImg) {
            /* 只上传了一边时，另一边沿用同一张图 */
            send = _blCreate.sendSrc || _blCreate.recvSrc;
            recv = _blCreate.recvSrc || _blCreate.sendSrc;
            sendGeo = _blCreate.sendGeo || _blCreate.recvGeo;
            recvGeo = _blCreate.recvGeo || _blCreate.sendGeo;
            const stkList = (_blCreate.stickers || []).filter(s => s && s.src);
            if (stkList.length) {
                const sImg = await _blLoadImage(send), rImg = await _blLoadImage(recv);
                send = await _blComposeStickers(sImg, stkList);
                recv = await _blComposeStickers(rImg, stkList);
            }
        }
        const layer = _blCreate.layerData && _blCreate.layerData.shellSrc ? _blCreate.layerData : null;
        /* 纯 CSS 气泡：不存图片，只靠 customCss 生效（聊天里按「无图主题」处理） */
        const payload = hasImg ? {
            name,
            send, receive: recv,
            layerV4: !!layer,
            layer: layer ? {
                shellSrc: layer.shellSrc, artMSrc: layer.artMSrc, artLSrc: layer.artLSrc, artRSrc: layer.artRSrc,
                artLW: layer.artLW, artLH: layer.artLH, artRW: layer.artRW, artRH: layer.artRH,
                W: layer.W, H: layer.H, x1: layer.x1, x2: layer.x2, yt: layer.yt, yb: layer.yb, cy: layer.cy,
                shellX: layer.shellX, shellR: layer.shellR,
                sliceTop: layer.sliceTop, sliceRight: layer.sliceRight,
                sliceBottom: layer.sliceBottom, sliceLeft: layer.sliceLeft
            } : null,
            artScale: _blNormalizeArtScale(_blCreate.artScale),
            multiMode: _blNormalizeMultiMode(_blCreate.multiMode),
            sendCap: _blCreate.capSrc || '', capW: _blCreate.capW || 0, capH: _blCreate.capH || 0,
            sendSlice: sendGeo.slice, sendWidth: sendGeo.width,
            receiveSlice: recvGeo.slice, receiveWidth: recvGeo.width,
            sendRatio: null, receiveRatio: null,
            sliceV2: true,
            layoutV3: true,
            boxCuts: _blCreate.boxCuts ? {
                x1: Math.round(Number(_blCreate.boxCuts.x1) || 0), x2: Math.round(Number(_blCreate.boxCuts.x2) || 0),
                y1: Math.round(Number(_blCreate.boxCuts.y1) || 0), y2: Math.round(Number(_blCreate.boxCuts.y2) || 0)
            } : null,
            stretchCuts: _blCreate.cuts ? {
                x1: Math.round(Number(_blCreate.cuts.x1) || 0), x2: Math.round(Number(_blCreate.cuts.x2) || 0),
                y1: Math.round(Number(_blCreate.cuts.y1) || 0), y2: Math.round(Number(_blCreate.cuts.y2) || 0)
            } : null,
            stretchV1: true,
            textColor: sendGeo.textColor || recvGeo.textColor || '#333333',
            sendTextColor: sendGeo.textColor || '#333333',
            receiveTextColor: recvGeo.textColor || '#333333',
            recvMirrored: _blCreate.recvAuto !== false,
            textPad: { ..._blCreate.textPad },
            textBox: _blCreate.textBox ? {
                x1: +Number(_blCreate.textBox.x1).toFixed(4), y1: +Number(_blCreate.textBox.y1).toFixed(4),
                x2: +Number(_blCreate.textBox.x2).toFixed(4), y2: +Number(_blCreate.textBox.y2).toFixed(4)
            } : null,
            bubbleScale: Math.max(50, Math.min(150, Math.round(Number(_blCreate.bubbleScale) || 100))),
            bubbleX: _blClampBubbleOffset(_blCreate.bubbleX),
            bubbleY: _blClampBubbleOffset(_blCreate.bubbleY),
            customCss: _blCreate.customCss || ''
        } : {
            name,
            send: '', receive: '',
            sendSlice: '', sendWidth: '', receiveSlice: '', receiveWidth: '',
            textColor: '#333333',
            textPad: { ..._blCreate.textPad },
            customCss: _blCreate.customCss || '',
            cssOnly: true
        };
        const editingId = _blCreate.editingId;
        if (editingId) {
            /* 编辑模式：原地更新（id 不变，所有已选用该气泡的聊天/成员自动跟随） */
            const arr = getUserBubbleThemes();
            const idx = arr.findIndex(t => t.id === editingId);
            if (idx > -1) Object.assign(arr[idx], payload);
            if (typeof saveData === 'function') await saveData();
            _closeBubbleCreator();
            _renderBubbleLibGrid((document.getElementById('blo-search') || { value: '' }).value.trim());
            /* 当前聊天若正在用这个气泡（全局/聊天级/群成员级），立即重应用 */
            if (typeof currentChatId !== 'undefined' && currentChatId && typeof applyBubbleThemeForChat === 'function') {
                try { applyBubbleThemeForChat(currentChatId); } catch (e) { /* 忽略 */ }
            }
            /* 群设置的成员气泡列表若在屏上，同步刷新名字 */
            if (typeof renderGroupMemberBubbleList === 'function') { try { renderGroupMemberBubbleList(); } catch (e) { /* 忽略 */ } }
            if (typeof showToast === 'function') showToast(`「${name}」已更新`);
        } else {
            const theme = Object.assign({ id: 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7) }, payload);
            getUserBubbleThemes().push(theme);
            if (typeof saveData === 'function') await saveData();
            _closeBubbleCreator();
            _renderBubbleLibGrid((document.getElementById('blo-search') || { value: '' }).value.trim());
            if (typeof showToast === 'function') showToast(`「${name}」已加入气泡库`);
        }
    } catch (err) {
        if (typeof showToast === 'function') showToast('保存失败：' + (err && err.message ? err.message : '请重试'));
    }
}

/* 批量导入：每个文件建一个纯 CSS 气泡，数字命名（1,2,3…），避开已占用名字，直接入库 */
async function _blBatchImportCss(files) {
    const readOne = f => new Promise((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => resolve('');
        r.readAsText(f, 'utf-8');
    });
    const texts = await Promise.all(files.map(readOne));
    const usable = texts.filter(t => t.trim());
    if (!usable.length) {
        if (typeof showToast === 'function') showToast('选中的文件都是空的');
        return;
    }
    /* 已占用名字集合：内置 + 用户气泡 */
    const used = new Set(BUBBLE_LIBRARY.map(t => String(t.name || '').trim()));
    getUserBubbleThemes().forEach(t => used.add(String(t.name || '').trim()));
    const arr = getUserBubbleThemes();
    let next = 1;
    usable.forEach(txt => {
        while (used.has(String(next))) next++;
        const name = String(next++);
        used.add(name);
        arr.push({
            id: 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
            name,
            send: '', receive: '',
            sendSlice: '', sendWidth: '', receiveSlice: '', receiveWidth: '',
            textColor: '#333333',
            textPad: { t: 2, r: 4, b: 4, l: 4 },
            customCss: txt,
            cssOnly: true
        });
    });
    if (typeof saveData === 'function') await saveData();
    _blResetCreator();
    _closeBubbleCreator();
    _renderBubbleLibGrid((document.getElementById('blo-search') || { value: '' }).value.trim());
    if (typeof showToast === 'function') showToast(`已批量导入 ${usable.length} 个气泡`);
}

function _scaleWidthStr(widthStr, k) {
    return String(widthStr || '').split(' ').map(v => {
        const n = parseFloat(v);
        return (Number.isFinite(n) ? Math.max(2, Math.round(n * k)) : 0) + 'px';
    }).join(' ');
}

/* 纯 CSS 气泡在气泡库卡片里的缩略预览：单条气泡塞进沙箱 iframe */
function _blCssCardFrame(css) {
    const safeCss = String(css || '').replace(/<\/(style|script)/gi, '<\\/$1');
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('scrolling', 'no');
    frame.style.cssText = 'width:100%;height:92px;border:none;display:block;background:transparent;pointer-events:none;';
    frame.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
        html,body{height:100%;margin:0;padding:0;background:transparent;overflow:hidden;
            font-family:-apple-system,'PingFang SC',sans-serif;}
        .stage{height:100%;box-sizing:border-box;padding:0 6px;display:flex;align-items:center;justify-content:center;}
        /* 用户没写到的部分给一版中性底，保证任何 CSS 都能看出形状 */
        .message-bubble{display:inline-block;max-width:88%;font-size:calc(12px * var(--app-font-scale, 1));line-height:1.4;padding:7px 10px;
            border-radius:14px;background:rgba(255,255,255,.94);color:#333;border:1px solid #e7e8ee;
            box-shadow:0 2px 8px rgba(31,41,66,.06);}
    </style><style>${safeCss}</style><style>
        html,body,.stage{background:transparent !important;background-image:none !important;border:none !important;
            box-shadow:none !important;outline:none !important;}
    </style></head><body>
    <div class="stage"><div class="message-bubble received">你好呀</div></div>
    </body></html>`;
    return frame;
}

function _mkBloPreview(theme) {
    const box = document.createElement('div');
    box.className = 'blo-preview';
    if (theme && !theme.receive && String(theme.customCss || '').trim()) {
        /* 纯 CSS 气泡：卡片里也要看到用户 CSS 的真实样子（沙箱 iframe，避样式泄漏） */
        box.classList.add('is-css');
        box.appendChild(_blCssCardFrame(theme.customCss));
        return box;
    }
    if (!theme || !theme.receive) {
        /* 默认气泡 / 空 CSS 气泡都用素色示例 */
        box.innerHTML = '<span class="blo-default-sample">你好呀</span>';
        return box;
    }
    const w = _scaleWidthStr(theme.receiveWidth, 0.62 * _bubbleScaleOf(theme));
    box.innerHTML = `<span class="bubble-lib-sample" style="border-style:solid;border-color:transparent;border-width:${w};border-image-source:url('${theme.receive}');border-image-slice:${theme.receiveSlice} fill;border-image-repeat:stretch;color:${theme.receiveTextColor || theme.textColor || '#333'};">你好呀</span>`;
    return box;
}

function _renderBubbleLibGrid(filter) {
    const grid = document.getElementById('blo-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const q = (filter || '').toLowerCase();

    const mkCard = (id, name, theme, deletable) => {
        if (q && !name.toLowerCase().includes(q)) return;
        const card = document.createElement('div');
        card.className = 'blo-card' + ((_blCurrent || '') === id ? ' selected' : '');
        card.appendChild(_mkBloPreview(theme));
        const nameEl = document.createElement('div');
        nameEl.className = 'blo-name';
        nameEl.textContent = name;
        card.appendChild(nameEl);
        if (id && typeof db !== 'undefined' && id === (db.defaultBubbleThemeId || '')) {
            const badge = document.createElement('div');
            badge.className = 'blo-badge';
            badge.textContent = '全局';
            card.appendChild(badge);
        }
        if (deletable) {
            card.dataset.userTheme = '1';
        }
        card.addEventListener('click', () => {
            if (_blMode === 'manage') {
                /* 气泡库管理模式：点卡片进详情编辑页（改名 / 自定义 CSS / 图片 / 贴纸），不再设为全局 */
                const theme = id && isUserBubbleTheme(id) ? getBubbleTheme(id) : null;
                if (theme) {
                    _openBubbleCreator(theme);
                } else if (typeof showToast === 'function') {
                    showToast('内置气泡不能修改，选一个自己创建的气泡');
                }
                return;
            }
            if (typeof _blOnPick === 'function') _blOnPick(id);
            _closeBubbleLibOverlay();
        });
        grid.appendChild(card);
    };

    mkCard('', '默认气泡', null, false);
    getAllBubbleThemes().forEach(t => mkCard(t.id, t.name, t, isUserBubbleTheme(t.id)));
    if (!grid.children.length) {
        const empty = document.createElement('div');
        empty.className = 'blo-empty';
        empty.textContent = '没有找到匹配的气泡';
        grid.appendChild(empty);
    }
}

/* ══════ 管理气泡：自定义气泡的编辑 / 删除（＋ 菜单第二项进这里） ══════ */
function _bmgEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function _ensureBubbleManageOverlay() {
    if (document.getElementById('bubble-manage-overlay')) return;
    const st = document.createElement('style');
    st.id = 'bubble-manage-style';
    st.textContent = `
        #bubble-manage-overlay { position: fixed; inset: 0; z-index: 10005; display: none; flex-direction: column;
            background: linear-gradient(180deg,#fbfbfd 0%,#f4f5f8 100%);
            font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; }
        #bubble-manage-overlay.visible { display: flex; }
        .bmg-header { flex: none; display: flex; align-items: center; padding: calc(env(safe-area-inset-top, 0px) + 10px) 14px 12px;
            background: rgba(255,255,255,0.82); border-bottom: 0.5px solid rgba(0,0,0,0.08);
            -webkit-backdrop-filter: blur(22px) saturate(1.8); backdrop-filter: blur(22px) saturate(1.8); }
        .bmg-back { width: 34px; height: 34px; border: none; background: rgba(0,0,0,0.05); border-radius: 50%;
            font-size: calc(22px * var(--app-font-scale, 1)); line-height: 1; color: #111; display: flex; align-items: center; justify-content: center;
            cursor: pointer; padding: 0 0 3px 0; flex: none; }
        .bmg-title { flex: 1; text-align: center; font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 600; color: #111; letter-spacing: .3px; }
        .bmg-count { flex: none; width: 34px; text-align: right; font-size: calc(12px * var(--app-font-scale, 1)); color: #9aa0ad; font-family: ui-monospace, Menlo, Consolas, monospace; }
        .bmg-body { flex: 1; overflow-y: auto; padding: 14px 14px calc(24px + env(safe-area-inset-bottom, 0px)); -webkit-overflow-scrolling: touch; }
        .bmg-list { display: flex; flex-direction: column; gap: 10px; }
        .bmg-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px 10px 10px; border-radius: 18px;
            background: rgba(255,255,255,0.92); border: 0.5px solid rgba(0,0,0,0.07);
            box-shadow: 0 8px 20px rgba(20,22,30,0.06), inset 0 1px 0 rgba(255,255,255,0.9); }
        .bmg-thumb { flex: none; width: 46px; height: 46px; border-radius: 12px; background: #f2f3f7;
            display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .bmg-thumb img { max-width: 92%; max-height: 92%; object-fit: contain; }
        .bmg-main { flex: 1; min-width: 0; }
        .bmg-name { font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600; color: #111; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .bmg-sub { margin-top: 4px; font-size: calc(10.5px * var(--app-font-scale, 1)); color: #9aa0ad; font-family: ui-monospace, Menlo, Consolas, monospace; }
        .bmg-btn { flex: none; height: 30px; padding: 0 12px; border: 0.5px solid rgba(0,0,0,0.13); border-radius: 10px;
            background: #fff; color: #111; font: inherit; font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer;
            -webkit-tap-highlight-color: transparent; }
        .bmg-btn.ghost { background: transparent; color: #b0392f; border-color: rgba(176,57,47,0.28); }
        .bmg-btn:active { transform: scale(.96); }
        .bmg-empty { padding: 60px 20px; text-align: center; font-size: calc(13px * var(--app-font-scale, 1)); color: #9aa0ad; letter-spacing: 1px; }
    `;
    document.head.appendChild(st);

    const ov = document.createElement('div');
    ov.id = 'bubble-manage-overlay';
    ov.innerHTML = `
        <div class="bmg-header">
            <button class="bmg-back" id="bmg-back">‹</button>
            <div class="bmg-title">管理气泡</div>
            <div class="bmg-count" id="bmg-count">0</div>
        </div>
        <div class="bmg-body"><div class="bmg-list" id="bmg-list"></div></div>`;
    document.body.appendChild(ov);
    ov.querySelector('#bmg-back').addEventListener('click', _closeBubbleManage);
}

function _closeBubbleManage() {
    const ov = document.getElementById('bubble-manage-overlay');
    if (ov) ov.classList.remove('visible');
}

function _renderBubbleManageList() {
    const list = document.getElementById('bmg-list');
    if (!list) return;
    const arr = getUserBubbleThemes();
    const cnt = document.getElementById('bmg-count');
    if (cnt) cnt.textContent = String(arr.length);
    if (!arr.length) {
        list.innerHTML = '<div class="bmg-empty">还没有自定义气泡<br>用「创建气泡」做一个，或用 .ktheme / TXT / CSS 导入</div>';
        return;
    }
    list.innerHTML = arr.map(t => {
        const sub = t.cssOnly ? '纯 CSS 气泡' : ((t.customCss || t.css) ? '图片气泡 · 带自定义 CSS' : (t.receive || t.send ? '图片气泡' : '气泡'));
        return `<div class="bmg-row" data-id="${_bmgEsc(t.id)}">
            <div class="bmg-thumb">${t.receive ? `<img src="${_bmgEsc(t.receive)}" alt="">` : '<span style="font-size:calc(11px * var(--app-font-scale, 1));font-weight:700;color:#8a8f9d;letter-spacing:.5px;">CSS</span>'}</div>
            <div class="bmg-main">
                <div class="bmg-name">${_bmgEsc(t.name || '未命名气泡')}</div>
                <div class="bmg-sub">${_bmgEsc(sub)}</div>
            </div>
            <button type="button" class="bmg-btn" data-edit="${_bmgEsc(t.id)}">编辑</button>
            <button type="button" class="bmg-btn ghost" data-del="${_bmgEsc(t.id)}">删除</button>
        </div>`;
    }).join('');
    list.querySelectorAll('[data-edit]').forEach(btn => {
        btn.addEventListener('click', () => {
            const theme = getBubbleTheme(btn.dataset.edit);
            if (theme) _openBubbleCreator(theme);
        });
    });
    list.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.del;
            const theme = getBubbleTheme(id);
            const name = (theme && theme.name) || '这个气泡';
            if (!confirm(`删除气泡「${name}」？删除后不可恢复。`)) return;
            const a = getUserBubbleThemes();
            const idx = a.findIndex(t => t.id === id);
            if (idx > -1) a.splice(idx, 1);
            if (typeof db !== 'undefined') {
                if (db.defaultBubbleThemeId === id) db.defaultBubbleThemeId = '';
                (db.characters || []).forEach(c => { if (c.bubbleThemeId === id) c.bubbleThemeId = ''; });
                (db.groups || []).forEach(g => {
                    if (g.bubbleThemeId === id) g.bubbleThemeId = '';
                    if (g.memberBubbleThemes) {
                        Object.keys(g.memberBubbleThemes).forEach(mid => { if (g.memberBubbleThemes[mid] === id) delete g.memberBubbleThemes[mid]; });
                    }
                });
            }
            if (typeof saveData === 'function') await saveData();
            _renderBubbleManageList();
            _renderBubbleLibGrid((document.getElementById('blo-search') || { value: '' }).value.trim());
            if (typeof showToast === 'function') showToast('已删除');
        });
    });
}

function _openBubbleManage() {
    _ensureBubbleManageOverlay();
    _renderBubbleManageList();
    const ov = document.getElementById('bubble-manage-overlay');
    if (ov) ov.classList.add('visible');
}

/* 长按气泡 → 编辑/删除 操作单（气泡库已改为走「管理气泡」，此函数保留兼容旧调用） */
function _removeBubbleThemeActions() {
    const ov = document.getElementById('bubble-theme-actions');
    if (ov) ov.remove();
}

function _openBubbleThemeActions(id, name) {
    _removeBubbleThemeActions();
    const ov = document.createElement('div');
    ov.id = 'bubble-theme-actions';
    ov.innerHTML = `
        <div class="bta-sheet">
            <div class="bta-title">${String(name || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))}</div>
            <button type="button" class="bta-btn" data-act="edit">编辑气泡</button>
            <button type="button" class="bta-btn danger" data-act="del">删除气泡</button>
            <button type="button" class="bta-btn cancel" data-act="cancel">取消</button>
        </div>`;
    document.body.appendChild(ov);
    requestAnimationFrame(() => ov.classList.add('visible'));
    ov.addEventListener('click', async (e) => {
        const btn = e.target.closest('.bta-btn');
        const act = btn ? btn.dataset.act : (e.target === ov ? 'cancel' : '');
        if (!act) return;
        _removeBubbleThemeActions();
        if (act === 'edit') {
            const theme = getBubbleTheme(id);
            if (theme && isUserBubbleTheme(id)) _openBubbleCreator(theme);
        } else if (act === 'del') {
            if (!confirm(`删除气泡「${name}」？删除后不可恢复。`)) return;
            const arr = getUserBubbleThemes();
            const idx = arr.findIndex(t => t.id === id);
            if (idx > -1) arr.splice(idx, 1);
            if (typeof db !== 'undefined') {
                if (db.defaultBubbleThemeId === id) db.defaultBubbleThemeId = '';
                /* 清掉所有聊天/群成员对这个气泡的选用 */
                (db.characters || []).forEach(c => { if (c.bubbleThemeId === id) c.bubbleThemeId = ''; });
                (db.groups || []).forEach(g => {
                    if (g.bubbleThemeId === id) g.bubbleThemeId = '';
                    if (g.memberBubbleThemes) {
                        Object.keys(g.memberBubbleThemes).forEach(mid => { if (g.memberBubbleThemes[mid] === id) delete g.memberBubbleThemes[mid]; });
                    }
                });
            }
            if (typeof saveData === 'function') await saveData();
            _renderBubbleLibGrid(document.getElementById('blo-search').value.trim());
            if (typeof showToast === 'function') showToast('已删除');
        }
    });
}

function openBubbleLibraryOverlay(opts) {
    opts = opts || {};
    _ensureBubbleLibOverlay();
    _blOnPick = opts.onPick || null;
    _blCurrent = opts.current || '';
    _blMode = opts.mode === 'manage' ? 'manage' : 'pick';
    document.getElementById('blo-title').textContent = opts.title || '气泡库';
    document.getElementById('blo-search').value = '';
    _renderBubbleLibGrid('');
    document.getElementById('bubble-library-overlay').classList.add('visible');
}
/* 美化 App 入口：气泡库管理。点气泡进详情编辑页，不再设为全局默认 */
function openBubbleLibraryManager() {
    openBubbleLibraryOverlay({
        current: (typeof db !== 'undefined' && db.defaultBubbleThemeId) || '',
        title: '气泡库',
        mode: 'manage'
    });
}

/* ════════════════════════════════════════════════════════
   导入：.ktheme（zip）拆包 / 成对 PNG
   ════════════════════════════════════════════════════════ */

function _blInflate(u8) {
    if (typeof pako !== 'undefined' && pako.inflateRaw) return pako.inflateRaw(u8);
    throw new Error('缺少解压组件');
}

function _blBlobToDataURL(blob) {
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = reject;
        fr.readAsDataURL(blob);
    });
}

async function _blReadZipEntries(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
        if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('不是有效的 zip / ktheme 文件');
    const count = dv.getUint16(eocd + 10, true);
    let ptr = dv.getUint32(eocd + 16, true);
    const entries = [];
    for (let i = 0; i < count; i++) {
        if (ptr + 46 > u8.length || dv.getUint32(ptr, true) !== 0x02014b50) break;
        const method = dv.getUint16(ptr + 10, true);
        const csize = dv.getUint32(ptr + 20, true);
        const nameLen = dv.getUint16(ptr + 28, true);
        const extraLen = dv.getUint16(ptr + 30, true);
        const commentLen = dv.getUint16(ptr + 32, true);
        const lho = dv.getUint32(ptr + 42, true);
        const name = new TextDecoder().decode(u8.subarray(ptr + 46, ptr + 46 + nameLen));
        entries.push({ name, method, csize, lho });
        ptr += 46 + nameLen + extraLen + commentLen;
    }
    const extract = async (entry) => {
        const nameLen = dv.getUint16(entry.lho + 26, true);
        const extraLen = dv.getUint16(entry.lho + 28, true);
        const start = entry.lho + 30 + nameLen + extraLen;
        const data = u8.subarray(start, start + entry.csize);
        return entry.method === 0 ? data : _blInflate(data);
    };
    return { entries, extract };
}

/* 用 alpha 通道自动算九宫格切片：找"完整直边"边界，
   圆角/尾巴/耳朵等留在四角切片里不参与拉伸 */
function _blComputeNineSlice(img) {
    try {
        const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) return null;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, w, h).data;
        const rowW = new Array(h).fill(0), colH = new Array(w).fill(0);
        let maxW = 0, maxH = 0;
        for (let y = 0; y < h; y++) {
            let rw = 0;
            const base = y * w * 4;
            for (let x = 0; x < w; x++) {
                if (d[base + x * 4 + 3] > 24) { rw++; colH[x]++; }
            }
            rowW[y] = rw; if (rw > maxW) maxW = rw;
        }
        for (let x = 0; x < w; x++) if (colH[x] > maxH) maxH = colH[x];
        if (!maxW || !maxH) return null;

        /* 旧算法用 60% 宽度判断“够满了”，圆角矩形顶边/左边本身就有 70%~85% 宽，
           会被误判成直边导致切片只有 2px、圆角和尾巴全被拉成直角。这里改成贴近满宽才算直边 */
        const tolW = Math.max(1, Math.round(maxW * 0.004));
        const tolH = Math.max(1, Math.round(maxH * 0.004));
        let top = 0; while (top < h && rowW[top] < maxW - tolW) top++;
        let botI = h - 1; while (botI >= 0 && rowW[botI] < maxW - tolW) botI--;
        let left = 0; while (left < w && colH[left] < maxH - tolH) left++;
        let rightI = w - 1; while (rightI >= 0 && colH[rightI] < maxH - tolH) rightI--;
        if (top > botI || left > rightI) return null;
        let t = top, b = h - 1 - botI, l = left, r = w - 1 - rightI;
        /* 整圆/云朵等没有长直边的异形：退回按比例切，防止切片占掉半张图 */
        if (botI - top + 1 < h * 0.2 || t + b > h * 0.55) { t = Math.round(h * 0.28); b = t; }
        if (rightI - left + 1 < w * 0.2 || l + r > w * 0.55) { l = Math.round(w * 0.22); r = l; }
        t = Math.max(0, Math.min(t, h - 8)); b = Math.max(0, Math.min(b, h - 8));
        l = Math.max(0, Math.min(l, w - 8)); r = Math.max(0, Math.min(r, w - 8));
        if (t + b > Math.floor(h * 0.5)) { t = Math.floor(h * 0.25); b = t; }
        if (l + r > Math.floor(w * 0.5)) { l = Math.floor(w * 0.25); r = l; }
        if (!t && !r && !b && !l) return null;

        const half = v => Math.max(6, Math.min(40, Math.round(v / 2))) + 'px';
        /* 文字颜色：中心区亮度 */
        let rr = 0, g = 0, bb = 0, n = 0;
        const cx0 = Math.floor(w * 0.32), cx1 = Math.ceil(w * 0.68);
        const cy0 = Math.floor(h * 0.32), cy1 = Math.ceil(h * 0.68);
        for (let y = cy0; y < cy1; y += 2) for (let x = cx0; x < cx1; x += 2) {
            const o = (y * w + x) * 4;
            if (d[o + 3] > 100) { rr += d[o]; g += d[o + 1]; bb += d[o + 2]; n++; }
        }
        const lum = n ? (rr * 0.299 + g * 0.587 + bb * 0.114) / n : 255;
        return {
            slice: `${t} ${r} ${b} ${l}`,
            width: `${half(t)} ${half(r)} ${half(b)} ${half(l)}`,
            textColor: lum > 140 ? '#333333' : '#ffffff',
            ratio: +(w / h).toFixed(4)
        };
    } catch (e) {
        return null;
    }
}

function _blLoadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

async function _blThemeFromPair(sendBlob, receiveBlob, name) {
    const [sendData, receiveData] = await Promise.all([
        _blBlobToDataURL(sendBlob), _blBlobToDataURL(receiveBlob)
    ]);
    const img = await _blLoadImage(receiveData);
    const geo = _blComputeNineSlice(img) || {
        slice: '40 40 14 40',
        width: '20px 20px 7px 20px',
        textColor: _blAutoTextColor(img),
        ratio: +(((img.naturalWidth || img.width) / (img.naturalHeight || img.height)).toFixed(4))
    };
    return {
        id: 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        name,
        send: sendData,
        receive: receiveData,
        sendSlice: geo.slice, sendWidth: geo.width,
        receiveSlice: geo.slice, receiveWidth: geo.width,
        sendRatio: geo.ratio || null, receiveRatio: geo.ratio || null,
        textColor: geo.textColor
    };
}

async function _blImportKtheme(file) {
    const buf = await file.arrayBuffer();
    const { entries, extract } = await _blReadZipEntries(buf);
    const pngs = entries.filter(e => /\.png$/i.test(e.name) && !/\.DS_Store/i.test(e.name));
    /* 找成对的 Send / Receive（排除 Selected 选中态图） */
    const bubbles = pngs.filter(e => /bubble/i.test(e.name) && !/selected/i.test(e.name));
    const pool = bubbles.length ? bubbles : pngs;
    const sends = pool.filter(e => /send/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
    const receives = pool.filter(e => /receive/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
    if (!sends.length || !receives.length) throw new Error('包里没找到成对的聊天气泡图');
    /* 按编号分组（Send01/Send02...），有多套就都收进来 */
    const groupOf = e => {
        const m = e.name.match(/(\d+)\.(?:png)$/i) || e.name.match(/(\d+)(?:Selected)?@/i);
        return m ? m[1] : '';
    };
    const pairs = [];
    const usedRecv = new Set();
    for (const s of sends) {
        const g = groupOf(s);
        let r = receives.find(x => !usedRecv.has(x) && groupOf(x) === g);
        if (!r) r = receives.find(x => !usedRecv.has(x));
        if (r) { usedRecv.add(r); pairs.push([s, r]); }
    }
    if (!pairs.length) throw new Error('包里没找到成对的聊天气泡图');
    const baseName = file.name.replace(/\.(ktheme|zip)$/i, '') || '导入气泡';
    const themes = [];
    for (let i = 0; i < pairs.length; i++) {
        const [s, r] = pairs[i];
        const sendBlob = new Blob([await extract(s)], { type: 'image/png' });
        const recvBlob = new Blob([await extract(r)], { type: 'image/png' });
        const name = pairs.length > 1 ? `${baseName} ${i + 1}` : baseName;
        themes.push(await _blThemeFromPair(sendBlob, recvBlob, name));
    }
    return themes;
}

async function _handleBubbleImport(ev) {
    const files = Array.from(ev.target.files || []);
    ev.target.value = '';
    if (!files.length) return;
    try {
        let imported = 0;
        for (const f of files) {
            if (/\.png$/i.test(f.name)) continue; /* PNG 单独处理 */
            const themes = await _blImportKtheme(f);
            getUserBubbleThemes().push(...themes);
            imported += themes.length;
        }
        const pngs = files.filter(f => /\.png$/i.test(f.name));
        if (pngs.length >= 2) {
            /* 成对 PNG：文件名带 send/发送 的是发送气泡，否则第一个当发送 */
            let send = pngs.find(f => /send|发送/i.test(f.name));
            let recv = pngs.find(f => f !== send && /receive|recv|接收/i.test(f.name));
            if (!recv) recv = pngs.find(f => f !== send) || pngs[1];
            if (!send) send = pngs[0];
            const name = prompt('给这套气泡起个名字：', '我的气泡');
            if (name) {
                const theme = await _blThemeFromPair(send, recv, name.trim());
                getUserBubbleThemes().push(theme);
                imported++;
            }
        } else if (pngs.length === 1) {
            if (typeof showToast === 'function') showToast('PNG 需要一次选两张（发送 + 接收）');
        }
        if (imported > 0) {
            if (typeof saveData === 'function') await saveData();
            _renderBubbleLibGrid(document.getElementById('blo-search').value.trim());
            if (typeof showToast === 'function') showToast(`导入成功，新增 ${imported} 套气泡`);
        }
    } catch (err) {
        if (typeof showToast === 'function') showToast('导入失败：' + (err && err.message ? err.message : '文件解析出错'));
    }
}

/* 旧版已保存的用户气泡自动升级到新切线：四角/整侧造型不再随气泡高度或气泡大小被拉伸。
   只处理旧单图上传生成、带用户底图且未升级过的主题，升级后写回数据库并刷新当前聊天 */
let _blMigrateRunning = false;
/* 旧版 sideCap 异形气泡升级成分层素材：把当时拆出去的左侧定比浮层贴回底图，再重新拆外壳/装饰 */
async function _blUpgradeThemeToLayer(t) {
    if (!t || t.layerV4 || t.cssOnly || !t.sendCap || !(Number(t.capW) > 0)) return false;
    try {
        const base = await _blLoadImage(t.send);
        const cap = await _blLoadImage(t.sendCap);
        const W = base.naturalWidth || base.width, H = base.naturalHeight || base.height;
        if (!W || !H) return false;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const ctx = cv.getContext('2d');
        ctx.drawImage(base, 0, 0, W, H);
        const cw = Math.min(W, cap.naturalWidth || cap.width || Number(t.capW) || 0);
        const ch = Math.min(H, cap.naturalHeight || cap.height || H);
        if (cw > 0) ctx.drawImage(cap, 0, 0, cw, ch);
        const meta = {};
        const cuts = _blComputeCutsV2(cv, meta);
        if (!meta.irregular || !meta.bodyBox) return false;
        const lc = { x1: cuts.x1, x2: cuts.x2, y1: meta.bodyBox.y1, y2: meta.bodyBox.y2 };
        const layer = _blBuildLayerData(cv, lc, meta);
        if (!layer) return false;
        const color = t.sendTextColor || t.receiveTextColor || t.textColor || _blAutoTextColor(cv);
        const k = _BL_BASE_H / H;
        const stg = _blGeoFromCuts(W, H, lc, color, k);
        const rrg = _blGeoFromCuts(W, H, _blMirrorCuts(lc, W, H), color, k);
        t.send = cv.toDataURL('image/png');
        t.receive = _blMirrorCanvas(cv).toDataURL('image/png');
        t.layerV4 = true;
        t.layer = {
            shellSrc: layer.shellSrc, artMSrc: layer.artMSrc, artLSrc: layer.artLSrc, artRSrc: layer.artRSrc,
            artLW: layer.artLW, artLH: layer.artLH, artRW: layer.artRW, artRH: layer.artRH,
            W: layer.W, H: layer.H, x1: layer.x1, x2: layer.x2, yt: layer.yt, yb: layer.yb, cy: layer.cy,
            shellX: layer.shellX, shellR: layer.shellR,
            sliceTop: layer.sliceTop, sliceRight: layer.sliceRight,
            sliceBottom: layer.sliceBottom, sliceLeft: layer.sliceLeft
        };
        t.artScale = _blNormalizeArtScale(t.artScale);
        t.multiMode = _blNormalizeMultiMode(t.multiMode);
        t.stretchCuts = { x1: lc.x1, x2: lc.x2, y1: lc.y1, y2: lc.y2 };
        t.stretchV1 = true;
        t.sendSlice = stg.slice; t.sendWidth = stg.width;
        t.receiveSlice = rrg.slice; t.receiveWidth = rrg.width;
        t.sendCap = ''; t.capW = 0; t.capH = 0;
        t.boxCuts = { ...lc };
        t.sliceV2 = true; t.layoutV3 = true; t.recvMirrored = true;
        return true;
    } catch (e) { return false; }
}
/* 旧 layerV4 主题补齐：独立左侧造型 artMSrc、以及「拉伸范围」模式所需的原始切线 stretchCuts */
async function _blRefreshLayerV4(t) {
    if (!t || !t.layerV4 || !t.layer || !/^data:image\//.test(String(t.send || ''))) return false;
    if (t.layer.artMSrc && t.stretchCuts && t.stretchV1 === true && t.multiMode !== undefined) return false;
    try {
        const img = await _blLoadImage(t.send);
        const meta = {};
        const cuts = _blComputeCutsV2(img, meta);
        if (!meta.irregular || !meta.bodyBox) return false;
        const lc = { x1: cuts.x1, x2: cuts.x2, y1: meta.bodyBox.y1, y2: meta.bodyBox.y2 };
        const layer = _blBuildLayerData(img, lc, meta);
        if (!layer) return false;
        const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
        const color = t.sendTextColor || t.receiveTextColor || t.textColor || '#333333';
        const k = _BL_BASE_H / H;
        const stg = _blGeoFromCuts(W, H, lc, color, k);
        const rrg = _blGeoFromCuts(W, H, _blMirrorCuts(lc, W, H), color, k);
        t.layer = {
            shellSrc: layer.shellSrc, artMSrc: layer.artMSrc, artLSrc: layer.artLSrc, artRSrc: layer.artRSrc,
            artLW: layer.artLW, artLH: layer.artLH, artRW: layer.artRW, artRH: layer.artRH,
            W: layer.W, H: layer.H, x1: layer.x1, x2: layer.x2, yt: layer.yt, yb: layer.yb, cy: layer.cy,
            shellX: layer.shellX, shellR: layer.shellR,
            sliceTop: layer.sliceTop, sliceRight: layer.sliceRight,
            sliceBottom: layer.sliceBottom, sliceLeft: layer.sliceLeft
        };
        t.artScale = _blNormalizeArtScale(t.artScale);
        t.multiMode = _blNormalizeMultiMode(t.multiMode);
        t.stretchCuts = { x1: lc.x1, x2: lc.x2, y1: lc.y1, y2: lc.y2 };
        t.stretchV1 = true;
        t.sendSlice = stg.slice; t.sendWidth = stg.width;
        t.receiveSlice = rrg.slice; t.receiveWidth = rrg.width;
        t.boxCuts = { ...lc };
        return true;
    } catch (e) { return false; }
}

async function _blMigrateStoredThemes() {
    if (_blMigrateRunning || typeof db === 'undefined' || !db) return false;
    _blMigrateRunning = true;
    let changed = 0;
    try {
        const arr = getUserBubbleThemes();
        for (const t of arr) {
            if (!t || t.cssOnly) continue;
            if (t.layerV4) {
                if (t.layer && (!t.layer.artMSrc || !t.stretchCuts || t.stretchV1 !== true || t.multiMode === undefined)) {
                    if (await _blRefreshLayerV4(t)) changed++;
                }
                continue;
            }
            /* 旧版异形气泡（侧边定比浮层）：升级为分层渲染，单行/多行拉伸都不再糊边 */
            if (t.layoutV3 && t.sendCap && Number(t.capW) > 0 && /^data:image\//.test(String(t.send || ''))) {
                if (await _blUpgradeThemeToLayer(t)) changed++;
                continue;
            }
            if (t.layoutV3 || !t.sliceV2 || t.recvMirrored === false) continue;
            if (!String(t.id || '').startsWith('user_') || !/^data:image\//.test(String(t.send || ''))) continue;
            try {
                const img = await _blLoadImage(t.send);
                const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
                if (!W || !H) continue;
                const meta = {};
                const cuts = _blComputeCutsV2(img, meta);
                const k = _BL_BASE_H / H;
                const color = t.sendTextColor || t.receiveTextColor || t.textColor || _blAutoTextColor(img);
                const imgCv = document.createElement('canvas');
                imgCv.width = W; imgCv.height = H;
                imgCv.getContext('2d').drawImage(img, 0, 0);
                let visual = imgCv, capSrc = '', capW = 0, capH = 0;
                if (meta.sideCap && meta.bodyBox) {
                    const built = _blBuildSideCap(img, cuts, meta.bodyBox);
                    if (built) { visual = built.base; capSrc = built.capData; capW = built.capW; capH = built.capH; }
                }
                t.send = visual.toDataURL('image/png');
                t.receive = _blMirrorCanvas(visual).toDataURL('image/png');
                const sg = _blGeoFromCuts(W, H, cuts, color, k);
                const rg = _blGeoFromCuts(W, H, _blMirrorCuts(cuts, W, H), color, k);
                t.sendSlice = sg.slice; t.sendWidth = sg.width;
                t.receiveSlice = rg.slice; t.receiveWidth = rg.width;
                t.sendCap = capSrc; t.capW = capW; t.capH = capH;
                const box = meta.bodyBox || cuts;
                t.boxCuts = { x1: Math.round(Number(box.x1) || 0), x2: Math.round(Number(box.x2) || 0), y1: Math.round(Number(box.y1) || 0), y2: Math.round(Number(box.y2) || 0) };
                t.layoutV3 = true;
                changed++;
            } catch (e) { /* 单个主题升级失败不影响其它主题 */ }
        }
        if (changed && typeof saveData === 'function') await saveData();
    } catch (e) { /* 忽略 */ }
    _blMigrateRunning = false;
    if (changed) {
        try {
            if (typeof currentChatId !== 'undefined' && currentChatId && typeof applyBubbleThemeForChat === 'function') applyBubbleThemeForChat(currentChatId);
        } catch (e) { /* 忽略 */ }
        try {
            const box = document.getElementById('blo-grid');
            if (box && typeof _renderBubbleLibGrid === 'function') _renderBubbleLibGrid((document.getElementById('blo-search') || { value: '' }).value.trim());
        } catch (e) { /* 忽略 */ }
    }
    return changed > 0;
}
(function _blScheduleStoredThemeMigration() {
    let tries = 0, passes = 0;
    const tick = () => {
        if (typeof db === 'undefined' || !db) { if (tries++ < 30) setTimeout(tick, 400); return; }
        Promise.resolve(_blMigrateStoredThemes()).catch(() => {}).then(() => {
            /* 数据库可能稍后才写完：再多检查几轮，避免刚启动读到空列表就放弃 */
            passes++;
            if (passes < 4) setTimeout(tick, 1600);
        });
    };
    setTimeout(tick, 600);
})();
