/* ============================================================
   悬浮小手机（mini_phone）：悬浮小手机图标 → 点按弹出手机框，
   框里就是微信 App 的真页面（DOM 原样搬进去，同一个路口的另一扇门，
   数据/功能/消息完全同步）。
   - 仅 phone 模式（db.uiMode==='mie'）显示；微信 App 自己的页面不显示
   - 按住拖动挪位置，松手即落位；快速点按（没拖动）展开
   - 展开动画：从悬浮球位置放大成手机框；点框底横条（Home Indicator）收回
   - 设置入口：美化 App「个性化」分组内、自定义图标下方的折叠项（默认收起，点开有开关 + 五种图标样式：经典手机/灵动岛 iPhone/霓虹渐变手机/白色海豹/暗夜小恶魔 + 手机壳样式：经典白色/白色海豹）
   桥契约（ui.js / settings_customize.js 已挂钩）：
     window.MiniPhone.rehostActive(targetScreen) —— switchScreen 里调用，
       小手机开着时保证 modal 背后的宿主页面不被切屏逻辑熄掉；
       若切到了主 App 的页面（手机框外），自动无声收起小手机。
     window.MiniPhone.renderSettings(container) —— 美化 App 表单重建后注入设置组。
   注意：悬浮球和手机框都挂在 .phone-screen 里——settings.js/settings_chat.js
   在 .phone-screen 上有事件委托，搬进来的微信页面必须保持在这棵子树内。
   ============================================================ */
(function () {
    'use strict';

    const KEY = 'mieMiniPhone';
    const STYLE_KEY = 'mieMiniPhoneStyle';
    const POS_KEY = 'mieMiniPhonePos';

    /* 微信 App 自己的页面：悬浮球在这些页面不显示 */
    const WECHAT_SCREENS = [
        'chat-list-screen', 'chat-room-screen', 'contacts-screen',
        'more-screen', 'moments-screen', 'phone-screen'
    ];

    function cfg() {
        try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function saveCfg(patch) {
        const c = Object.assign(cfg(), patch || {});
        try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* 配额满就算了 */ }
        return c;
    }
    function isEnabled() { return cfg().enabled === true; }
    function isPhoneMode() { return true; } /* 任何 UI 模式都常驻显示 */

    /* ---------- 三种悬浮图标：直接复用「TA 的手机」同款 DOM + peek.css ----------
       peekPhoneInner(style) 来自 chat_room_html.js（全局函数），DOM 结构与
       聊天页右上角手机图标一字不差，样式 100% 一致。
       peek.css 全局加载；三种样式高度都等于 --pp-h，悬浮球统一 46px。 */
    /* peek.css（TA 的手机三种样式）原本只在进入聊天页时懒加载；
       悬浮球与美化设置里的样式预览在别的页面也要用，所以启动时补一份全局引用，避免裸 SVG 撑满页面、悬浮球空白 */
    const PEEK_CSS_HREF = 'css/modules/peek.css?v=20261226pk3';
    function ensurePeekCss() {
        const links = document.querySelectorAll('link[rel="stylesheet"]');
        for (let i = 0; i < links.length; i++) {
            const h = links[i].getAttribute('href') || '';
            if (h.indexOf('modules/peek.css') >= 0) return;
        }
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = PEEK_CSS_HREF;
        link.setAttribute('data-miniphone-peek', '1');
        (document.head || document.documentElement).appendChild(link);
    }

    const STYLE_ALIAS = { a: 'emu', b: 'ape', c: 'kang' }; /* 旧键兼容 */
    const CASE_STYLES = { seal: 1, demon: 1 }; /* 海豹/小恶魔：点击先放大亮屏再展开手机框 */
    function normStyle(s) { s = STYLE_ALIAS[s] || s; return (s === 'emu' || s === 'ape' || s === 'kang' || s === 'seal' || s === 'demon') ? s : 'emu'; }
    /* 展开后的大手机壳样式：默认经典白色 / 白色海豹（外壳照搬悬浮图标海豹造型） */
    function normCase(v) { return v === 'seal' ? 'seal' : 'classic'; }
    function applyCaseSkin(skin) {
        if (!modal || !shell) return;
        const seal = normCase(skin || cfg().caseSkin) === 'seal';
        modal.classList.toggle('mp-case-seal', seal);
        shell.classList.toggle('mp-case-seal', seal);
    }
    function fabPhoneHTML(style) {
        const s = normStyle(style);
        const inner = (typeof peekPhoneInner === 'function') ? peekPhoneInner(s) : '';
        return '<span class="mie-peek-phone mie-st-' + s + '" aria-hidden="true">' + inner + '</span>';
    }
    /* 设置页「经典白色」手机壳缩略图：白壳 + 黑边 + 深色屏，和展开后的大手机框一致 */
    function caseThumbClassic() {
        return '<svg class="mp-case-thumb-classic" viewBox="0 0 64 112" width="31" height="55" aria-hidden="true">' +
            '<defs><linearGradient id="mpctc-scr" x1="0" y1="0" x2=".7" y2="1">' +
            '<stop offset="0" stop-color="#303744"/><stop offset=".35" stop-color="#141a25"/><stop offset="1" stop-color="#090d16"/></linearGradient></defs>' +
            '<rect x="5" y="3" width="54" height="106" rx="15" fill="#ffffff" stroke="#d5d0c8" stroke-width="2"/>' +
            '<rect x="10" y="8" width="44" height="96" rx="10" fill="#0a0c10"/>' +
            '<rect x="12.5" y="10.5" width="39" height="91" rx="8" fill="url(#mpctc-scr)"/>' +
            '<rect x="25" y="13" width="14" height="3.6" rx="1.8" fill="#05070c"/>' +
            '<ellipse cx="23" cy="34" rx="12" ry="16" fill="#ffffff" opacity=".06"/>' +
            '<rect x="29" y="87" width="13" height="2.2" rx="1.1" fill="#ffffff" opacity=".55"/>' +
            '</svg>';
    }

    /* ---------- 状态注入一次 ---------- */
    let styleInjected = false;
    function injectStyle() {
        if (styleInjected) return;
        styleInjected = true;
        ensurePeekCss();
        const css = `
        #miniphone-fab{position:fixed;z-index:2999;width:56px;height:56px;border-radius:18px;
            display:flex;align-items:center;justify-content:center;
            cursor:pointer;touch-action:none;-webkit-user-select:none;user-select:none;
            filter:drop-shadow(0 4px 10px rgba(0,0,0,.28));transition:transform .18s ease;will-change:transform;}
        #miniphone-fab .mie-peek-phone{--pp-h:46px;}
        #miniphone-fab .mie-peek-phone.mie-st-seal,
        #miniphone-fab .mie-peek-phone.mie-st-demon{--pp-h:48px;}
        @keyframes mpFabPop{
            0%{transform:scale(1);}22%{transform:scale(2.55);}40%{transform:scale(2.12);}
            56%{transform:scale(2.4);}72%{transform:scale(2.22);}100%{transform:scale(2.3);}
        }
        #miniphone-fab .mie-peek-phone.pop{animation:mpFabPop .5s ease-out forwards;position:relative;z-index:30;}
        /* 老三种样式点击不弹跳不动画：手机框直接出现在页面上 */
        #miniphone-fab:active{transform:scale(.92);}
        #miniphone-fab.mp-dragging{transition:none;transform:scale(1.12);}
        #miniphone-modal{position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;
            background:rgba(12,12,20,.42);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);
            opacity:0;pointer-events:none;transition:opacity .28s ease;}
        #miniphone-modal.mp-open{opacity:1;pointer-events:auto;}
        /* 白色手机壳：外壳层（带音量键/电源键）+ 内屏框；FLIP 动画作用于壳层 */
        .mp-shell{position:relative;will-change:transform;}
        .mp-sbtn{position:absolute;width:4px;border-radius:3px;
            background:linear-gradient(180deg,#ffffff,#e9e5dc);box-shadow:0 1px 2px rgba(0,0,0,.1);}
        .mp-sbtn.l{left:-4px;border-radius:3px 0 0 3px;}
        .mp-sbtn.r{right:-4px;border-radius:0 3px 3px 0;}
        .mp-sbtn.vol-up{top:22%;height:36px;}
        .mp-sbtn.vol-dn{top:calc(22% + 44px);height:36px;}
        .mp-sbtn.power{top:27%;height:52px;}
        /* 挂绳孔耳片：纯实白正圆凸耳，无任何描线；clip-path 裁掉与黑壳身重叠的左侧，只叠在白边框上 → 整体实白、无缝；
           ::after 是打孔的孔点，银链第一个环从此穿出 */
        .mp-grommet{position:absolute;right:-14px;top:12%;width:28px;height:28px;border-radius:50%;
            background:#fefdfb;z-index:2;clip-path:inset(0 -30px 0 5px);}
        .mp-grommet::after{content:'';position:absolute;left:17px;top:50%;width:7px;height:7px;
            border-radius:50%;background:#2a2622;transform:translateY(-50%);}
        /* 小挂件：3D 建模小海豹 / 灵蛇黑武士吉他；都可用手拖动，松手弹性回弹（JS 物理模拟）
           吉他静止时只用一个黑色小圆环直接扣在挂绳孔边，按住拖动才从环里拉出一条细黑绳 */
        .mp-charm{position:absolute;right:-33.5px;top:calc(12% + 7.9px);width:54px;z-index:2;
            overflow:visible;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;}
        .mp-charm[hidden]{display:none;}
        #mp-chain-rig{filter:drop-shadow(0 1px 2px rgba(0,0,0,.12));}
        #mp-seal-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 3px rgba(0,0,0,.16));}
        #mpg-guitar-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 2.6px rgba(0,0,0,.17));}
        #mpg-ring-rig{filter:drop-shadow(0 1px 1.2px rgba(0,0,0,.24));}
        .mp-charm.mp-dragging #mp-seal-rig,
        .mp-charm.mp-dragging #mpg-guitar-rig{cursor:grabbing;}
        /* 实白手机壳：白色机身 → 黑色屏幕包边 → 纯白屏 */
        .mp-frame{width:min(76vw,350px);height:min(80dvh,700px);border-radius:56px;overflow:hidden;
            background:#0b0b0c;border:9px solid #fefdfb;padding:3.5px;box-sizing:border-box;
            box-shadow:0 18px 50px rgba(0,0,0,.22),0 2px 8px rgba(0,0,0,.1),
                inset 0 0 0 1px rgba(0,0,0,.06);
            display:flex;flex-direction:column;position:relative;z-index:1;}
        /* 状态栏悬浮在页面上方：透明底，刘海区与页面颜色自然融合 */
        .mp-statusbar{position:absolute;top:0;left:0;right:0;height:34px;z-index:60;
            display:flex;align-items:center;justify-content:space-between;
            padding:0 14px;pointer-events:none;}
        .mp-sb-time{font-size:calc(12.5px * var(--app-font-scale, 1));font-weight:700;color:#111;letter-spacing:.2px;margin-left:18px;}
        .mp-island{position:absolute;left:50%;top:7px;transform:translateX(-50%);width:64px;height:20px;
            border-radius:10px;background:#000;display:flex;align-items:center;justify-content:flex-end;
            padding-right:6px;box-sizing:border-box;}
        .mp-island-cam{width:6px;height:6px;border-radius:50%;background:#22265c;
            box-shadow:inset 0 0 2.25px 1.35px #4a52d8;}
        .mp-sb-icons{height:11px;pointer-events:none;margin-right:4px;}
        /* 框内 fixed 元素（微信底栏等）相对框定位，不再跑到手机壳外 */
        .mp-screen-host{position:relative;flex:1;overflow:hidden;background:#fff;display:flex;flex-direction:column;
            transform:translateZ(0);border-radius:43px;}
        .mp-screen-host .screen{width:100%;}
        /* 框内 CHATS 列表：底部收干净，最后一行不贴圆角边（应用全局 CSS 等比缩放时走原版布局） */
        #miniphone-modal #chat-list-screen:not(.mp-scaled) .content{padding-bottom:34px;}
        /* 框内页面顶栏整体下移：避开刘海/状态栏悬浮层（等比缩放时由屏幕安全区 padding 统一处理） */
        #miniphone-modal .screen:not(.mp-scaled) .app-header{padding-top:44px !important;}
        /* 框内聊天「+」功能面板：按钮和间距按壳宽收紧，保持每页 4 列不把第 4 列裁掉 */
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .function-slide,
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .expansion-grid{
            grid-template-columns:repeat(4,minmax(0,1fr)) !important;
            gap:10px 6px !important;padding:22px 12px 14px !important;
        }
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .expansion-item{padding:4px 2px !important;gap:5px !important;min-width:0;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .expansion-item-icon{width:46px !important;height:46px !important;border-radius:14px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .expansion-item-icon svg{width:21px !important;height:21px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .expansion-item-name{font-size:10.5px !important;white-space:nowrap;}
        /* 框内聊天标题：长角色名/群名单行省略，别把手机壳里的头部撑成多行 */
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default:not(.title-centered) .title-container{min-width:0;flex:1 1 0 !important;width:0;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default:not(.title-centered) .title-container>div{max-width:100%;min-width:0;justify-content:flex-start !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;min-width:0;}
        /* 框内 CHATS 列表：隐藏右上角加号/好友申请图标，标题、分类、卡片、名字/预览/时间整体按壳宽收紧 */
        #miniphone-modal #chat-list-screen:not(.mp-scaled) .chat-list-header{padding:44px 16px 2px !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) .chat-list-header .action-btn-group{display:none !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) .chat-list-header .title{font-size:calc(26px * var(--app-font-scale, 1)) !important;line-height:1.15 !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) .chat-category-tabs{padding:1px 16px 5px !important;gap:5px !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) .tab-item{height:30px !important;padding:0 12px !important;font-size:calc(12.5px * var(--app-font-scale, 1)) !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) .tab-item svg{width:14px !important;height:14px !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .list-item{height:62px !important;margin:0 10px 9px !important;padding:7px 12px 7px 10px !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .chat-avatar,
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .group-avatar{width:40px !important;height:40px !important;margin-right:10px !important;border-radius:50% !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .item-details{min-width:0 !important;overflow:hidden !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .item-details-row{min-width:0 !important;margin-bottom:2px !important;gap:4px !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .item-name{flex:1 1 auto !important;min-width:0 !important;font-size:calc(14.5px * var(--app-font-scale, 1)) !important;line-height:1.25 !important;white-space:nowrap !important;overflow:hidden !important;text-overflow:ellipsis !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .item-name svg{width:11px !important;height:11px !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .chat-blocked-tag{font-size:9px !important;padding:1px 4px !important;flex-shrink:0 !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .item-preview-wrapper{min-width:0 !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .item-preview{flex:1 1 auto !important;min-width:0 !important;max-width:100% !important;font-size:calc(11.5px * var(--app-font-scale, 1)) !important;line-height:1.35 !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .item-meta-container{height:32px !important;min-width:40px !important;margin-left:6px !important;flex-shrink:0 !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .item-time{font-size:calc(10px * var(--app-font-scale, 1)) !important;margin-top:0 !important;}
        #miniphone-modal #chat-list-screen:not(.mp-scaled) #chat-list-container .unread-badge{min-width:16px !important;height:16px !important;line-height:16px !important;padding:0 4px !important;font-size:calc(9.5px * var(--app-font-scale, 1)) !important;border-radius:8px !important;margin-top:3px !important;}
        /* 框内聊天页：头部按钮/标题、消息气泡、头像、输入栏整体按壳宽收紧 */
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default{padding:44px 14px 8px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .back-btn,
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .action-btn{width:28px !important;height:28px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .action-btn-group{gap:2px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .back-btn svg,
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .action-btn svg{width:20px !important;height:20px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .title{font-size:calc(14px * var(--app-font-scale, 1)) !important;line-height:1.25 !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .subtitle,
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default #chat-room-status-text{font-size:calc(10.5px * var(--app-font-scale, 1)) !important;line-height:1.2 !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default .online-indicator{width:6px !important;height:6px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #chat-room-header-default #char-status-btn svg{width:14px !important;height:14px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-area{padding:8px 8px 6px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .message-wrapper{margin-bottom:8px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .message-wrapper.group-message{margin-bottom:10px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .message-wrapper.system-notification{font-size:calc(10px * var(--app-font-scale, 1)) !important;margin-bottom:7px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .message-avatar{width:32px !important;height:32px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .group-nickname{font-size:calc(10.5px * var(--app-font-scale, 1)) !important;margin-bottom:1px !important;margin-left:8px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .message-bubble:not(.html-bubble){padding:6px 10px !important;font-size:calc(13.5px * var(--app-font-scale, 1)) !important;line-height:1.38 !important;margin:0 6px !important;max-width:78% !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .group-msg-content{max-width:78% !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .group-msg-content .message-bubble:not(.html-bubble){max-width:100% !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #message-area .message-time{font-size:calc(9px * var(--app-font-scale, 1)) !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) #jump-latest-btn{width:28px !important;height:28px !important;right:8px !important;bottom:10px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-input-area{padding:6px 8px 6px !important;gap:5px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-input-area input{height:32px !important;font-size:calc(13.5px * var(--app-font-scale, 1)) !important;padding:6px 10px !important;padding-right:32px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-input-area .icon-btn.circle-bg{width:28px !important;height:28px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-input-area .icon-btn.input-inner-btn{width:24px !important;height:24px !important;right:3px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-input-area .icon-btn svg{width:17px !important;height:17px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-input-area #sticker-toggle-btn svg{width:17px !important;height:17px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-input-area #get-reply-btn{width:28px !important;height:28px !important;}
        #miniphone-modal #chat-room-screen:not(.mp-scaled) .message-input-area #get-reply-btn svg{width:24px !important;height:24px !important;}
        /* 全局 CSS / 角色自定义气泡 CSS 生效时：把真页面按 390 宽等比缩进悬浮内屏。
           这条层声明必须排在全局 CSS 的 mie-page-preset / mie-globalcss-user 前面，
           层内 !important 才能压过全局 CSS 的 !important，保证宽高/缩放/安全区由手机壳接管。 */
        @layer mie-miniphone, mie-page-preset, mie-globalcss-user;
        @layer mie-miniphone {
            #miniphone-modal .mp-screen-host > .screen.mp-scaled {
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                right: auto !important;
                bottom: auto !important;
                width: var(--mp-fit-vw, 390px) !important;
                height: var(--mp-fit-vh, 844px) !important;
                min-width: 0 !important;
                min-height: 0 !important;
                max-width: none !important;
                max-height: none !important;
                margin: 0 !important;
                flex: 0 0 auto !important;
                box-sizing: border-box !important;
                padding-top: var(--mp-fit-safe-top, 0px) !important;
                padding-right: 0 !important;
                padding-bottom: 0 !important;
                padding-left: 0 !important;
                transform: scale(var(--mp-fit-scale, 1)) !important;
                transform-origin: top left !important;
                overflow: hidden !important;
            }
        }
        /* 框里放 X 帖子详情页时：深色主题下状态栏时间/图标反白，底部横条隐藏，避免压住 X 底栏 */
        #miniphone-modal.mp-host-x .mp-frame{background:#000;border-color:#fefdfb;}
        #miniphone-modal.mp-host-x.mp-dark .mp-sb-time{color:#fff;}
        #miniphone-modal.mp-host-x.mp-dark .mp-sb-icons{filter:brightness(0) invert(1);}
        #miniphone-modal.mp-host-x.mp-dark .mp-home-bar{background:#fff;}
        #miniphone-modal.mp-host-x #x-social-screen{width:100% !important;height:100% !important;max-height:100% !important;}
        /* iPhone 式底部返回横条（Home Indicator）：点它收回小手机 */
        .mp-home-bar{position:absolute;left:50%;bottom:9px;transform:translateX(-50%);
            width:120px;height:5px;border-radius:3px;background:#101010;opacity:.85;z-index:70;cursor:pointer;}
        /* 进到聊天页时横条正好压在输入栏底部，会抢走这一小条区域的点击：那里收起改走「点框外」 */
        #miniphone-modal.mp-hide-home .mp-home-bar{opacity:0;pointer-events:none;}
        /* ===== 大手机壳样式：白色海豹（与悬浮图标同款建模：圆拱顶+壳顶海豹脸+两侧小鳍+毛绒白壳+厚白边） ===== */
        .mp-case-art{display:none;position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:0;
            filter:drop-shadow(0 16px 30px rgba(22,48,74,.26));}
        .mp-shell.mp-case-seal{width:min(88vw,340px,calc(82dvh * .515));aspect-ratio:340/660;}
        .mp-shell.mp-case-seal .mp-case-art{display:block;}
        .mp-shell.mp-case-seal .mp-frame{position:absolute;left:16.4706%;top:18.7879%;width:67.0588%;height:71.5152%;
            border:0;padding:3px;border-radius:35px;background:#080c15;box-shadow:none;z-index:1;}
        .mp-shell.mp-case-seal .mp-screen-host{border-radius:32px;}
        .mp-shell.mp-case-seal .mp-sbtn{display:none;}
        .mp-shell.mp-case-seal .mp-grommet{right:28px;top:19%;width:20px;height:20px;background:#fefefe;}
        .mp-shell.mp-case-seal .mp-grommet::after{left:12px;width:5px;height:5px;}
        .mp-shell.mp-case-seal .mp-charm{right:4.5px;top:calc(19% + 4px);}
        .mp-case-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:10px 15px 4px;}
        .mp-case-btn{border:2px solid #e5e5ea;border-radius:14px;background:#fff;padding:8px 6px 8px;min-width:0;
            display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;font-size:calc(11px * var(--app-font-scale, 1));color:#666;
            text-align:center;line-height:1.25;}
        .mp-case-btn.on{border-color:#3478f6;background:#eef4ff;color:#3478f6;}
        .mp-case-thumb{height:58px;display:flex;align-items:center;justify-content:center;}
        .mp-case-thumb .mie-peek-phone{--pp-h:52px;}
        .mp-case-thumb .mie-peek-phone.mie-st-seal{--pp-h:56px;}
        .mp-style-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:10px 15px;}
        .mp-style-phone{display:flex;align-items:center;justify-content:center;height:48px;}
        .mp-style-btn{border:2px solid #e5e5ea;border-radius:14px;background:#fff;padding:10px 4px 7px;min-width:0;
            display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;font-size:calc(11px * var(--app-font-scale, 1));color:#666;
            text-align:center;line-height:1.25;}
        .mp-style-btn .mie-peek-phone{--pp-h:40px;}
        .mp-style-btn .mie-peek-phone.mie-st-seal,
        .mp-style-btn .mie-peek-phone.mie-st-demon{--pp-h:44px;}
        .mp-style-btn.on{border-color:#3478f6;background:#eef4ff;color:#3478f6;}
        .mp-charm-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:10px 15px 4px;}
        .mp-charm-btn{border:2px solid #e5e5ea;border-radius:14px;background:#fff;padding:8px 6px 8px;min-width:0;
            display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;font-size:calc(11px * var(--app-font-scale, 1));color:#666;
            text-align:center;line-height:1.25;}
        .mp-charm-btn.on{border-color:#3478f6;background:#eef4ff;color:#3478f6;}
        .mp-charm-thumb{height:46px;display:flex;align-items:center;justify-content:center;}
        .mp-charm-thumb svg{height:44px;width:44px;display:block;}
        `;
        const st = document.createElement('style');
        st.id = 'miniphone-style';
        st.textContent = css;
        document.head.appendChild(st);
    }

    /* ---------- 悬浮球 ---------- */
    let fab = null;
    function ensureFab() {
        if (fab) return fab;
        injectStyle();
        fab = document.createElement('div');
        fab.id = 'miniphone-fab';
        fab.innerHTML = fabPhoneHTML(cfg().style);
        const host = document.querySelector('.phone-screen') || document.body;
        host.appendChild(fab);
        bindFab();
        applyFabPos();
        applyFabStyle();
        fab.style.display = 'none';
        return fab;
    }

    function applyFabStyle() {
        if (!fab) return;
        const s = normStyle(cfg().style);
        if (fab.dataset.style !== s) {
            fab.dataset.style = s;
            fab.innerHTML = fabPhoneHTML(s);
        }
    }

    function applyFabPos() {
        if (!fab) return;
        const p = cfg().pos || {};
        const w = 56;
        const maxX = window.innerWidth - w - 6;
        const maxY = window.innerHeight - w - 6;
        let x = (typeof p.x === 'number') ? p.x : maxX;
        let y = (typeof p.y === 'number') ? p.y : Math.round((window.innerHeight - w) / 2); /* 默认：页面中间偏右 */
        fab.style.left = Math.min(Math.max(6, x), Math.max(6, maxX)) + 'px';
        fab.style.top = Math.min(Math.max(6, y), Math.max(6, maxY)) + 'px';
    }

    function bindFab() {
        let drag = null;
        fab.addEventListener('pointerdown', (e) => {
            if (state.open || state.openingAnim) return;
            e.preventDefault();
            try { fab.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            drag = { sx: e.clientX, sy: e.clientY, ox: fab.offsetLeft, oy: fab.offsetTop, moved: false, t: Date.now() };
        });
        fab.addEventListener('pointermove', (e) => {
            if (!drag) return;
            const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
            if (!drag.moved && Math.sqrt(dx * dx + dy * dy) < 8) return;
            drag.moved = true;
            fab.classList.add('mp-dragging');
            fab.style.left = (drag.ox + dx) + 'px';
            fab.style.top = (drag.oy + dy) + 'px';
        });
        const finish = (e) => {
            if (!drag) return;
            const wasMoved = drag.moved;
            fab.classList.remove('mp-dragging');
            drag = null;
            if (wasMoved) {
                saveCfg({ pos: { x: fab.offsetLeft, y: fab.offsetTop } });
            } else if (!state.open && !state.openingAnim) {
                openMini(fab);
            }
        };
        fab.addEventListener('pointerup', finish);
        fab.addEventListener('pointercancel', () => { drag = null; fab.classList.remove('mp-dragging'); });
        window.addEventListener('resize', applyFabPos);
    }

    /* ---------- 可见性：开关 + phone 模式 + 不在微信页面 + 小手机没开着 ---------- */
    function activeScreenId() {
        const s = document.querySelector('.screen.active');
        return s ? s.id : 'home-screen';
    }
    function updateVisibility() {
        if (!fab) return;
        const show = isEnabled() && isPhoneMode() && !state.open
            && WECHAT_SCREENS.indexOf(activeScreenId()) === -1;
        fab.style.display = show ? '' : 'none';
    }

    /* ---------- 手机框 ---------- */
    const state = { open: false, hostScreenId: null, hostMode: 'wechat', xScreen: null, xParent: null, xNext: null, closing: false, opening: false, openingAnim: false, popTimer: 0, openTimer: 0, flipTimer: 0, litOffTimer: 0, fabRect: null };
    let modal = null, shell = null, frame = null, screenHost = null, timeEl = null, timeTimer = null;
    /* 挂件物理引擎（1:1 复刻 React Bits Lanyard 的 XPBD 绳链 + 刚体 pin 抓取手感）：按住挂件可拖到任意位置，松手弹性回弹 */
    let charmSvg = null, charmRig = null, charmChainEls = [];
    let charmCordEl = null, charmCordHlEl = null;
    let charmKind = 'seal', charmEls = null;
    let charmNodes = [], charmBody = null, charmLenPrev = [0, 0, 0, 0], charmImpulse = [0, 0, 0, 0], charmCurve = [], charmCurveLen = 0, charmBounds = null;
    let charmRaf = 0, charmLastT = 0, charmAcc = 0, charmDrag = null, charmQuiet = 0;

    function ensureModal() {
        if (modal) return;
        injectStyle();
        modal = document.createElement('div');
        modal.id = 'miniphone-modal';
        modal.innerHTML = `
            <div class="mp-shell">
                <span class="mp-sbtn l vol-up"></span>
                <span class="mp-sbtn l vol-dn"></span>
                <span class="mp-sbtn r power"></span>
                <!-- 大手机壳：白色海豹外壳（默认隐藏，切到海豹壳样式时显示并接管 .mp-frame 的定位） -->
                <svg class="mp-case-art" viewBox="0 0 340 660" preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                        <linearGradient id="mpcs-body" gradientUnits="userSpaceOnUse" x1="34" y1="26" x2="312" y2="654">
                            <stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#fbfcfd"/>
                            <stop offset=".8" stop-color="#f2f6fa"/><stop offset="1" stop-color="#e4ecf3"/>
                        </linearGradient>
                        <linearGradient id="mpcs-bezel" x1="0" y1="0" x2=".4" y2="1">
                            <stop offset="0" stop-color="#d7e3ee"/><stop offset=".5" stop-color="#c5d4e2"/><stop offset="1" stop-color="#e9f1f7"/>
                        </linearGradient>
                        <linearGradient id="mpcs-muz" x1="0" y1="0" x2=".6" y2="1">
                            <stop offset="0" stop-color="#e2deda"/><stop offset=".55" stop-color="#c9c4bf"/><stop offset="1" stop-color="#aaa49e"/>
                        </linearGradient>
                        <linearGradient id="mpcs-nose" x1="0" y1="0" x2=".6" y2="1">
                            <stop offset="0" stop-color="#7e6558"/><stop offset="1" stop-color="#523d34"/>
                        </linearGradient>
                        <pattern id="mpcs-plush" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(14)">
                            <circle cx="5" cy="6" r="1.6" fill="#a9bccf" opacity=".32"/><circle cx="17" cy="12" r="1.4" fill="#9fb4c8" opacity=".26"/>
                            <circle cx="10" cy="21" r="1.45" fill="#a9bccf" opacity=".28"/><circle cx="22" cy="22" r="1.2" fill="#fff" opacity=".8"/><circle cx="23" cy="4" r="1.4" fill="#fff" opacity=".7"/>
                        </pattern>
                        <clipPath id="mpcs-bodyClip">
                            <path d="M 20 132 C 20 72 62 34 170 26 C 278 34 320 72 320 132 L 320 596 C 320 632 292 648 258 648 L 82 648 C 48 648 20 632 20 596 Z"/>
                            <ellipse cx="18" cy="108" rx="16" ry="14" transform="rotate(-16 18 108)"/>
                            <ellipse cx="322" cy="108" rx="16" ry="14" transform="rotate(16 322 108)"/>
                        </clipPath>
                    </defs>
                    <!-- 厚度层 + 绒毛外廓 -->
                    <g fill="#d3dee8" opacity=".95">
                        <path d="M 26 140 C 26 80 68 42 176 34 C 284 42 326 80 326 140 L 326 604 C 326 640 298 656 264 656 L 88 656 C 54 656 26 640 26 604 Z"/>
                        <ellipse cx="24" cy="116" rx="17" ry="15" transform="rotate(-16 24 116)"/>
                        <ellipse cx="328" cy="116" rx="17" ry="15" transform="rotate(16 328 116)"/>
                    </g>
                    <g fill="#ffffff" stroke="#c6d8e7" stroke-width="2.4">
                        <path d="M 20 132 C 20 72 62 34 170 26 C 278 34 320 72 320 132 L 320 596 C 320 632 292 648 258 648 L 82 648 C 48 648 20 632 20 596 Z"/>
                        <ellipse cx="18" cy="108" rx="18" ry="16" transform="rotate(-16 18 108)"/>
                        <ellipse cx="322" cy="108" rx="18" ry="16" transform="rotate(16 322 108)"/>
                    </g>
                    <g fill="url(#mpcs-body)">
                        <path d="M 20 132 C 20 72 62 34 170 26 C 278 34 320 72 320 132 L 320 596 C 320 632 292 648 258 648 L 82 648 C 48 648 20 632 20 596 Z"/>
                        <ellipse cx="18" cy="108" rx="16" ry="14" transform="rotate(-16 18 108)"/>
                        <ellipse cx="322" cy="108" rx="16" ry="14" transform="rotate(16 322 108)"/>
                    </g>
                    <g clip-path="url(#mpcs-bodyClip)">
                        <rect x="0" y="0" width="340" height="660" fill="url(#mpcs-plush)"/>
                        <ellipse cx="108" cy="124" rx="148" ry="112" fill="#ffffff" opacity=".58"/>
                        <ellipse cx="170" cy="652" rx="170" ry="40" fill="#9fb4c8" opacity=".16"/>
                        <path d="M 50 92 Q 170 24 290 92" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" opacity=".85"/>
                        <path d="M 56 108 Q 170 122 284 108" fill="none" stroke="#a9bccf" stroke-width="5" stroke-linecap="round" opacity=".22"/>
                        <path d="M 29 175 C 24 320 25 475 38 596" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".6"/>
                    </g>
                    <!-- 壳顶海豹脸（与悬浮图标同款五官） -->
                    <g transform="translate(170 69) scale(1.35)">
                        <circle cx="-14" cy="-20" r="2.4" fill="#b3ada8"/><circle cx="14" cy="-20" r="2.4" fill="#b3ada8"/>
                        <circle cx="-20" cy="-4" r="7.4" fill="#3d2c24"/><circle cx="-20" cy="-4" r="5.9" fill="#241711"/>
                        <circle cx="20" cy="-4" r="7.4" fill="#3d2c24"/><circle cx="20" cy="-4" r="5.9" fill="#241711"/>
                        <circle cx="-22.3" cy="-6.8" r="2.2" fill="#ffffff"/><circle cx="-16.8" cy="-0.6" r="1.05" fill="#ffffff" opacity=".8"/>
                        <circle cx="17.7" cy="-6.8" r="2.2" fill="#ffffff"/><circle cx="23.2" cy="-0.6" r="1.05" fill="#ffffff" opacity=".8"/>
                        <ellipse cx="-8.8" cy="13" rx="8" ry="7.4" fill="url(#mpcs-muz)"/>
                        <ellipse cx="8.8" cy="13" rx="8" ry="7.4" fill="url(#mpcs-muz)"/>
                        <ellipse cx="-11.8" cy="10.4" rx="2.8" ry="1.7" fill="#ffffff" opacity=".4"/>
                        <ellipse cx="5.8" cy="10.4" rx="2.8" ry="1.7" fill="#ffffff" opacity=".4"/>
                        <path d="M-3.6 6.8 Q 0 3.4 3.6 6.8 Q 4.7 10.4 0 13 Q -4.7 10.4 -3.6 6.8 Z" fill="url(#mpcs-nose)"/>
                        <ellipse cx="-1.8" cy="5.9" rx="1.7" ry=".9" fill="#ffffff" opacity=".32"/>
                        <path d="M0 13 L0 16.6 M0 16.6 Q-4 20.2 -8 17.6 M0 16.6 Q4 20.2 8 17.6" fill="none" stroke="#6b574c" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                    </g>
                    <!-- 屏幕包边（真正的屏幕由 .mp-frame 叠在同一位置） -->
                    <rect x="46" y="114" width="248" height="492" rx="44" fill="url(#mpcs-bezel)"/>
                    <rect x="56" y="124" width="228" height="472" rx="36" fill="#10141b"/>
                    <rect x="59" y="127" width="222" height="466" rx="33" fill="#080c15"/>
                </svg>
                <div class="mp-frame">
                    <div class="mp-statusbar">
                        <span class="mp-sb-time"> </span>
                        <div class="mp-island"><span class="mp-island-cam"></span></div>
                        <img class="mp-sb-icons" src="img/ios-statusbar-icons.png?v=20261112trim1" alt="" draggable="false">
                    </div>
                    <div class="mp-screen-host"></div>
                    <!-- iPhone 式底部横条：点击收回小手机 -->
                    <div class="mp-home-bar" title="收起"></div>
                </div>
                <!-- 挂绳孔：长在壳右边缘上的连体小耳片，中带穿孔 -->
                <div class="mp-grommet"></div>
                <svg class="mp-charm mp-charm-seal" viewBox="0 0 48 120" aria-hidden="true">
                    <defs>
                        <linearGradient id="mp-chain-metal" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stop-color="#fef2f6"/>
                            <stop offset=".22" stop-color="#fbe2ea"/>
                            <stop offset=".45" stop-color="#f3cad8"/>
                            <stop offset=".66" stop-color="#e5b0c4"/>
                            <stop offset=".84" stop-color="#f7d8e3"/>
                            <stop offset="1" stop-color="#d49db3"/>
                        </linearGradient>
                        <radialGradient id="mp-beadA" cx=".35" cy=".27" r=".82">
                            <stop offset="0" stop-color="#fff8fb"/>
                            <stop offset=".36" stop-color="#fce5ee"/>
                            <stop offset=".66" stop-color="#f5cfde"/>
                            <stop offset=".88" stop-color="#e7b3c6"/>
                            <stop offset="1" stop-color="#d39ab0"/>
                        </radialGradient>
                        <radialGradient id="mp-beadB" cx=".35" cy=".27" r=".82">
                            <stop offset="0" stop-color="#fff4f9"/>
                            <stop offset=".36" stop-color="#f9dbe7"/>
                            <stop offset=".66" stop-color="#efbfd1"/>
                            <stop offset=".88" stop-color="#dea0b6"/>
                            <stop offset="1" stop-color="#c98ca3"/>
                        </radialGradient>
                        <radialGradient id="mp-fur" cx=".34" cy=".24" r=".84">
                            <stop offset="0" stop-color="#ffffff"/>
                            <stop offset=".4" stop-color="#fefcf9"/>
                            <stop offset=".66" stop-color="#f8f2e9"/>
                            <stop offset=".86" stop-color="#ecdfce"/>
                            <stop offset="1" stop-color="#dac6ad"/>
                        </radialGradient>
                        <radialGradient id="mp-limb" cx=".38" cy=".24" r=".86">
                            <stop offset="0" stop-color="#ffffff"/>
                            <stop offset=".46" stop-color="#fcf8f2"/>
                            <stop offset=".8" stop-color="#eee2d0"/>
                            <stop offset="1" stop-color="#d4bfa4"/>
                        </radialGradient>
                        <radialGradient id="mp-eye" cx=".36" cy=".26" r=".82">
                            <stop offset="0" stop-color="#815f4b"/>
                            <stop offset=".42" stop-color="#4c3329"/>
                            <stop offset=".82" stop-color="#2e1c16"/>
                            <stop offset="1" stop-color="#1f120f"/>
                        </radialGradient>
                        <radialGradient id="mp-muz" cx=".36" cy=".24" r=".82">
                            <stop offset="0" stop-color="#fbfbfd"/>
                            <stop offset=".52" stop-color="#dcdde4"/>
                            <stop offset=".84" stop-color="#bfc2ce"/>
                            <stop offset="1" stop-color="#a8acb9"/>
                        </radialGradient>
                        <radialGradient id="mp-brow" cx=".38" cy=".24" r=".82">
                            <stop offset="0" stop-color="#f4f5f8"/>
                            <stop offset=".6" stop-color="#d3d5dd"/>
                            <stop offset="1" stop-color="#adb0bb"/>
                        </radialGradient>
                        <radialGradient id="mp-nose" cx=".36" cy=".24" r=".82">
                            <stop offset="0" stop-color="#876451"/>
                            <stop offset=".45" stop-color="#4c3329"/>
                            <stop offset="1" stop-color="#251611"/>
                        </radialGradient>
                        <filter id="mp-blur" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="1.4"/></filter>
                        <filter id="mp-blur2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation=".7"/></filter>
                        <clipPath id="mp-seal-clip"><ellipse cx="24" cy="73" rx="15.4" ry="18.4"/></clipPath>
                    </defs>
                    <!-- 樱花粉釉面圆环链：上面 4 个圆环，下面竖条全部换成小粉珠（每组可被物理引擎重新排布） -->
                    <!-- 被拉长时露出的细粉弹力绳芯：圆环和小粉珠整截贴着海豹保持原间距，只有这段细绳被拉伸 -->
                    <path id="mp-chain-cord" d="" fill="none" stroke="#e7afc4" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
                    <path id="mp-chain-cord-hl" d="" fill="none" stroke="#fde9f1" stroke-width="0.5" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
                    <g id="mp-chain-rig">
                        <g class="mp-ring" data-cy="5.4" fill="none">
                            <circle cx="24" cy="5.4" r="3.9" stroke="url(#mp-chain-metal)" stroke-width="2.55"/>
                            <path d="M20.18 4.7 A3.9 3.9 0 0 1 24.7 1.58" stroke="#fff9fc" stroke-width=".58" stroke-linecap="round" opacity=".48"/>
                            <path d="M27.35 6.88 A3.9 3.9 0 0 1 23.3 9.22" stroke="#a87489" stroke-width=".52" stroke-linecap="round" opacity=".22"/>
                        </g>
                        <g class="mp-ring" data-cy="12.3" fill="none">
                            <circle cx="24" cy="12.3" r="3.5" stroke="url(#mp-chain-metal)" stroke-width="2.35"/>
                            <path d="M20.57 11.67 A3.5 3.5 0 0 1 24.63 8.87" stroke="#fff9fc" stroke-width=".52" stroke-linecap="round" opacity=".48"/>
                            <path d="M27.01 13.63 A3.5 3.5 0 0 1 23.37 15.73" stroke="#a87489" stroke-width=".48" stroke-linecap="round" opacity=".22"/>
                        </g>
                        <g class="mp-ring" data-cy="18.9" fill="none">
                            <circle cx="24" cy="18.9" r="3.1" stroke="url(#mp-chain-metal)" stroke-width="2.15"/>
                            <path d="M20.96 18.34 A3.1 3.1 0 0 1 24.56 15.86" stroke="#fff9fc" stroke-width=".48" stroke-linecap="round" opacity=".48"/>
                            <path d="M26.67 20.08 A3.1 3.1 0 0 1 23.44 21.94" stroke="#a87489" stroke-width=".44" stroke-linecap="round" opacity=".22"/>
                        </g>
                        <g class="mp-ring" data-cy="24.9" fill="none">
                            <circle cx="24" cy="24.9" r="2.75" stroke="url(#mp-chain-metal)" stroke-width="1.95"/>
                            <path d="M21.31 24.4 A2.75 2.75 0 0 1 24.5 22.2" stroke="#fff9fc" stroke-width=".44" stroke-linecap="round" opacity=".48"/>
                            <path d="M26.36 25.94 A2.75 2.75 0 0 1 23.5 27.6" stroke="#a87489" stroke-width=".4" stroke-linecap="round" opacity=".22"/>
                        </g>
                        <g class="mp-bead" data-cy="30">
                            <circle cx="24" cy="30" r="2.15" fill="url(#mp-beadA)"/>
                            <ellipse cx="23.36" cy="29.28" rx=".77" ry=".52" fill="#fffbfd" opacity=".55"/>
                        </g>
                        <g class="mp-bead" data-cy="34">
                            <circle cx="24" cy="34" r="2" fill="url(#mp-beadB)"/>
                            <ellipse cx="23.4" cy="33.32" rx=".72" ry=".48" fill="#fffbfd" opacity=".55"/>
                        </g>
                        <g class="mp-bead" data-cy="37.8">
                            <circle cx="24" cy="37.8" r="1.86" fill="url(#mp-beadA)"/>
                            <ellipse cx="23.44" cy="37.17" rx=".67" ry=".45" fill="#fffbfd" opacity=".55"/>
                        </g>
                        <g class="mp-bead" data-cy="41.4">
                            <circle cx="24" cy="41.4" r="1.73" fill="url(#mp-beadB)"/>
                            <ellipse cx="23.48" cy="40.81" rx=".62" ry=".42" fill="#fffbfd" opacity=".55"/>
                        </g>
                        <g class="mp-bead" data-cy="44.8">
                            <circle cx="24" cy="44.8" r="1.6" fill="url(#mp-beadA)"/>
                            <ellipse cx="23.52" cy="44.26" rx=".58" ry=".38" fill="#fffbfd" opacity=".55"/>
                        </g>
                        <g class="mp-bead" data-cy="48">
                            <circle cx="24" cy="48" r="1.5" fill="url(#mp-beadB)"/>
                            <ellipse cx="23.55" cy="47.49" rx=".54" ry=".36" fill="#fffbfd" opacity=".55"/>
                        </g>
                        <g class="mp-bead" data-cy="51">
                            <circle cx="24" cy="51" r="1.42" fill="url(#mp-beadA)"/>
                            <ellipse cx="23.57" cy="50.52" rx=".51" ry=".34" fill="#fffbfd" opacity=".55"/>
                        </g>
                        <g class="mp-bead" data-cy="53.8">
                            <circle cx="24" cy="53.8" r="1.34" fill="url(#mp-beadB)"/>
                            <ellipse cx="23.6" cy="53.34" rx=".48" ry=".32" fill="#fffbfd" opacity=".55"/>
                        </g>
                    </g>
                    <!-- 3D 正面坐坐小海豹（形状/颜色/光泽完全保持原样） -->
                    <g id="mp-seal-rig">
                        <ellipse id="mp-seal-hit" cx="24" cy="73" rx="16.5" ry="18" fill="#fff" fill-opacity="0" pointer-events="all"/>
                        <ellipse cx="20.3" cy="94" rx="5" ry="4.6" fill="url(#mp-limb)"/>
                        <ellipse cx="27.7" cy="94" rx="5" ry="4.6" fill="url(#mp-limb)"/>
                        <ellipse cx="19.4" cy="92.5" rx="2.3" ry="1.5" fill="#ffffff" opacity=".4" filter="url(#mp-blur2)"/>
                        <ellipse cx="26.4" cy="92.5" rx="2.3" ry="1.5" fill="#ffffff" opacity=".35" filter="url(#mp-blur2)"/>
                        <ellipse cx="8" cy="68.2" rx="4" ry="7.4" transform="rotate(-38 8 68.2)" fill="url(#mp-limb)"/>
                        <ellipse cx="40" cy="68.2" rx="4" ry="7.4" transform="rotate(38 40 68.2)" fill="url(#mp-limb)"/>
                        <ellipse cx="7.3" cy="65.8" rx="1.5" ry="2.4" transform="rotate(-38 7.3 65.8)" fill="#ffffff" opacity=".45" filter="url(#mp-blur2)"/>
                        <ellipse cx="39" cy="65.8" rx="1.5" ry="2.4" transform="rotate(38 39 65.8)" fill="#ffffff" opacity=".4" filter="url(#mp-blur2)"/>
                        <g clip-path="url(#mp-seal-clip)">
                            <ellipse cx="24" cy="73" rx="15.4" ry="18.4" fill="url(#mp-fur)"/>
                            <ellipse cx="24" cy="99" rx="22" ry="13" fill="#cdb699" opacity=".58" filter="url(#mp-blur)"/>
                            <ellipse cx="16.4" cy="62" rx="5.4" ry="8" transform="rotate(-30 16.4 62)" fill="#ffffff" opacity=".68" filter="url(#mp-blur)"/>
                            <path d="M9.2 80.2 C10.2 87.6 16.2 91.8 24 91.8 C31.8 91.8 37.8 87.6 38.8 80.2" fill="none" stroke="#fff9ef" stroke-width=".9" opacity=".45"/>
                        </g>
                        <ellipse cx="24" cy="97.8" rx="10.5" ry="2.2" fill="#75614d" opacity=".2" filter="url(#mp-blur)"/>
                        <g transform="translate(24 71.2)">
                            <ellipse cx="-3.9" cy="-4.9" rx="1.2" ry=".9" fill="url(#mp-brow)"/>
                            <ellipse cx="3.9" cy="-4.9" rx="1.2" ry=".9" fill="url(#mp-brow)"/>
                            <ellipse cx="-5.6" cy="-1.1" rx="1.74" ry="1.98" fill="url(#mp-eye)"/>
                            <ellipse cx="5.6" cy="-1.1" rx="1.74" ry="1.98" fill="url(#mp-eye)"/>
                            <circle cx="-4.95" cy="-1.86" r=".55" fill="#ffffff" opacity=".95"/>
                            <circle cx="6.25" cy="-1.86" r=".55" fill="#ffffff" opacity=".95"/>
                            <circle cx="-6.08" cy="-.38" r=".25" fill="#ffffff" opacity=".35"/>
                            <circle cx="5.12" cy="-.38" r=".25" fill="#ffffff" opacity=".35"/>
                            <ellipse cx="0" cy="2.25" rx="3.7" ry="2.55" fill="#6e5a4d" opacity=".18" filter="url(#mp-blur2)"/>
                            <circle cx="-1.66" cy="2.78" r="1.86" fill="url(#mp-muz)"/>
                            <circle cx="1.66" cy="2.78" r="1.86" fill="url(#mp-muz)"/>
                            <circle cx="-2.08" cy="2.22" r=".7" fill="#ffffff" opacity=".72"/>
                            <circle cx="1.24" cy="2.22" r=".7" fill="#ffffff" opacity=".72"/>
                            <ellipse cx="0" cy=".45" rx="1.83" ry="1.22" fill="url(#mp-nose)"/>
                            <ellipse cx="-.55" cy=".05" rx=".48" ry=".27" fill="#a37c66" opacity=".6"/>
                        </g>
                    </g>
                </svg>
                                <svg class="mp-charm mp-charm-guitar" viewBox="0 0 48 120" aria-hidden="true" hidden>
                    <defs>
                        <radialGradient id="mpg-body" cx=".33" cy=".23" r=".92">
                            <stop offset="0" stop-color="#373b49"/><stop offset=".3" stop-color="#0d0e13"/>
                            <stop offset=".76" stop-color="#020203"/><stop offset="1" stop-color="#020203"/>
                        </radialGradient>
                        <linearGradient id="mpg-side" x1="0" y1="0" x2="1" y2=".35">
                            <stop offset="0" stop-color="#2b2c35"/><stop offset=".45" stop-color="#0a0a0e"/><stop offset="1" stop-color="#020203"/>
                        </linearGradient>
                        <linearGradient id="mpg-rosette" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stop-color="#fff5d7"/><stop offset=".48" stop-color="#dcb976"/><stop offset="1" stop-color="#8d6a3b"/>
                        </linearGradient>
                        <linearGradient id="mpg-snake" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stop-color="#fff4d2"/><stop offset=".48" stop-color="#d9b573"/><stop offset="1" stop-color="#98713d"/>
                        </linearGradient>
                        <linearGradient id="mpg-board" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stop-color="#1f120d"/><stop offset=".2" stop-color="#2b1b14"/>
                            <stop offset=".55" stop-color="#4a2f23"/><stop offset=".82" stop-color="#2b1b14"/><stop offset="1" stop-color="#1f120d"/>
                        </linearGradient>
                        <linearGradient id="mpg-head" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stop-color="#3b3e4a"/><stop offset=".42" stop-color="#0d0e13"/><stop offset="1" stop-color="#030304"/>
                        </linearGradient>
                        <linearGradient id="mpg-metal" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stop-color="#5b5b63"/><stop offset=".5" stop-color="#29292f"/><stop offset="1" stop-color="#111114"/>
                        </linearGradient>
                        <linearGradient id="mpg-bridge" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stop-color="#4a2f23"/><stop offset=".48" stop-color="#2b1b14"/><stop offset="1" stop-color="#1f120d"/>
                        </linearGradient>
                        <radialGradient id="mpg-hole" cx=".46" cy=".42" r=".66">
                            <stop offset="0" stop-color="#24140e"/><stop offset=".55" stop-color="#0e0806"/><stop offset="1" stop-color="#020101"/>
                        </radialGradient>
                        <linearGradient id="mpg-ring-metal" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stop-color="#959ba7"/><stop offset=".22" stop-color="#454a55"/>
                            <stop offset=".5" stop-color="#14161b"/><stop offset=".76" stop-color="#2e323b"/><stop offset="1" stop-color="#07080a"/>
                        </linearGradient>
                        <filter id="mpg-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.7"/></filter>
                        <filter id="mpg-soft2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation=".6"/></filter>
                        <clipPath id="mpg-bodyClip"><path d="M35.2 129.8 C29.5 130.6 22.4 134.3 21.2 143.2 C20.3 149.8 22.0 154.6 23.0 158.4 C17.6 165.0 13.6 173.0 14.4 181.0 C15.4 190.8 26.8 197.0 40 197.0 C53.2 197.0 64.6 190.8 65.6 181.0 C66.6 172.8 62.0 164.8 54.8 158.6 C52.6 156.4 51.6 153.4 52.8 150.2 C54.2 148.0 56.2 147.0 57.8 146.4 C58.8 146.0 59.0 145.0 58.4 144.0 C55.4 139.2 50.2 134.2 47.4 132.0 C46.6 131.2 45.7 130.3 44.8 129.8 Z"/></clipPath>
                        <clipPath id="mpg-boardClip"><path d="M37.3 84 L42.7 84 L44.25 148.2 Q40 149.4 35.75 148.2 Z"/></clipPath>
                    </defs>
                    <!-- 拉长时才出现的细黑绳（粗 1.05 单位≈1.2px，静止时 opacity=0） -->
                    <path id="mpg-guitar-cord" d="" fill="none" stroke="#0d0e11" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
                    <path id="mpg-guitar-cord-hl" d="" fill="none" stroke="#4a4e59" stroke-width=".3" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
                    <!-- 灵蛇黑武士吉他：总缩放 0.84，琴头小环扣在黑圆环下 -->
                    <g id="mpg-guitar-rig">
                        <rect id="mpg-guitar-hit" x="0" y="9" width="48" height="124" fill="#fff" fill-opacity="0" pointer-events="all"/>
                        <g transform="translate(24 11.8) scale(.84) translate(-40 -59)"><g><g transform="translate(3.5 1.4)"><path d="M35.2 129.8 C29.5 130.6 22.4 134.3 21.2 143.2 C20.3 149.8 22.0 154.6 23.0 158.4 C17.6 165.0 13.6 173.0 14.4 181.0 C15.4 190.8 26.8 197.0 40 197.0 C53.2 197.0 64.6 190.8 65.6 181.0 C66.6 172.8 62.0 164.8 54.8 158.6 C52.6 156.4 51.6 153.4 52.8 150.2 C54.2 148.0 56.2 147.0 57.8 146.4 C58.8 146.0 59.0 145.0 58.4 144.0 C55.4 139.2 50.2 134.2 47.4 132.0 C46.6 131.2 45.7 130.3 44.8 129.8 Z" fill="url(#mpg-side)" stroke="#ece4cf" stroke-opacity=".34" stroke-width=".42"/><path d="M44.8 129.8 C46.6 131.2 47.4 132.0 50.2 134.2 C55.4 139.2 58.4 144.0 57.8 146.4 C56.2 147.0 54.2 148.0 52.8 150.2 C51.6 153.4 52.6 156.4 54.8 158.6 C62.0 164.8 66.6 172.8 65.6 181.0 C64.6 190.8 53.2 197.0 40 197.0" fill="none" stroke="#fff" stroke-width=".45" opacity=".12"/></g><path d="M35.2 129.8 C29.5 130.6 22.4 134.3 21.2 143.2 C20.3 149.8 22.0 154.6 23.0 158.4 C17.6 165.0 13.6 173.0 14.4 181.0 C15.4 190.8 26.8 197.0 40 197.0 C53.2 197.0 64.6 190.8 65.6 181.0 C66.6 172.8 62.0 164.8 54.8 158.6 C52.6 156.4 51.6 153.4 52.8 150.2 C54.2 148.0 56.2 147.0 57.8 146.4 C58.8 146.0 59.0 145.0 58.4 144.0 C55.4 139.2 50.2 134.2 47.4 132.0 C46.6 131.2 45.7 130.3 44.8 129.8 Z" fill="url(#mpg-body)"/><g clip-path="url(#mpg-bodyClip)"><path d="M20.5 142.5 C29.0 131.5 54.5 136.0 60.5 153.0 C56.5 164.5 48.0 170.5 42.0 163.0 C36.5 155.0 27.0 150.5 20.5 155.5 Z" fill="#fff" opacity=".105" filter="url(#mpg-soft)"/><path d="M15.2 181.5 C21.5 192.5 49.0 197.8 64.8 184.0 C63.0 192.8 52.5 197.2 40 197.2 C27.0 197.2 16.6 192.0 15.2 181.5 Z" fill="#eef3ff" opacity=".12" filter="url(#mpg-soft2)"/><path d="M21.4 143.0 C22.7 135.4 28.9 131.0 35.2 129.9" fill="none" stroke="#fff" stroke-width=".56" stroke-linecap="round" opacity=".34"/><path d="M65.6 175.0 C67.2 182.0 62.0 189.2 53.2 192.6" fill="none" stroke="#fff" stroke-width=".45" stroke-linecap="round" opacity=".22"/><path d="M58.4 144.2 C58.9 145.0 58.7 145.9 57.8 146.3 C56.0 147.0 54.2 148.0 52.8 150.2 C51.7 153.4 52.7 156.2 54.8 158.5" fill="none" stroke="#fff" stroke-width=".44" stroke-linecap="round" opacity=".24" filter="url(#mpg-soft2)"/><path d="M57.6 146.7 C56.1 147.3 54.4 148.4 53.5 150.0" fill="none" stroke="#fff" stroke-width=".3" stroke-linecap="round" opacity=".22"/><path d="M25.2 148.4 L32.6 138.8 L36.2 140.3 L26.8 152.2 Z" fill="#fff" opacity=".065" filter="url(#mpg-soft2)"/><path d="M35.2 129.8 C29.5 130.6 22.4 134.3 21.2 143.2 C20.3 149.8 22.0 154.6 23.0 158.4 C17.6 165.0 13.6 173.0 14.4 181.0 C15.4 190.8 26.8 197.0 40 197.0 C53.2 197.0 64.6 190.8 65.6 181.0 C66.6 172.8 62.0 164.8 54.8 158.6 C52.6 156.4 51.6 153.4 52.8 150.2 C54.2 148.0 56.2 147.0 57.8 146.4 C58.8 146.0 59.0 145.0 58.4 144.0 C55.4 139.2 50.2 134.2 47.4 132.0 C46.6 131.2 45.7 130.3 44.8 129.8 Z" fill="none" stroke="#000" stroke-width="2.8" opacity=".45" filter="url(#mpg-soft)"/></g><path d="M35.2 129.8 C29.5 130.6 22.4 134.3 21.2 143.2 C20.3 149.8 22.0 154.6 23.0 158.4 C17.6 165.0 13.6 173.0 14.4 181.0 C15.4 190.8 26.8 197.0 40 197.0 C53.2 197.0 64.6 190.8 65.6 181.0 C66.6 172.8 62.0 164.8 54.8 158.6 C52.6 156.4 51.6 153.4 52.8 150.2 C54.2 148.0 56.2 147.0 57.8 146.4 C58.8 146.0 59.0 145.0 58.4 144.0 C55.4 139.2 50.2 134.2 47.4 132.0 C46.6 131.2 45.7 130.3 44.8 129.8 Z" fill="none" stroke="#000" stroke-width="1.55" opacity=".35" filter="url(#mpg-soft2)"/><path d="M35.2 129.8 C29.5 130.6 22.4 134.3 21.2 143.2 C20.3 149.8 22.0 154.6 23.0 158.4 C17.6 165.0 13.6 173.0 14.4 181.0 C15.4 190.8 26.8 197.0 40 197.0 C53.2 197.0 64.6 190.8 65.6 181.0 C66.6 172.8 62.0 164.8 54.8 158.6 C52.6 156.4 51.6 153.4 52.8 150.2 C54.2 148.0 56.2 147.0 57.8 146.4 C58.8 146.0 59.0 145.0 58.4 144.0 C55.4 139.2 50.2 134.2 47.4 132.0 C46.6 131.2 45.7 130.3 44.8 129.8 Z" fill="none" stroke="#ece4cf" stroke-width=".68" stroke-linejoin="round"/><g clip-path="url(#mpg-bodyClip)" opacity=".5"><path d="M35.2 132 L44.8 132 L45.7 151.2 L34.3 151.2 Z" fill="#000" filter="url(#mpg-soft2)"/></g></g><g><circle cx="40" cy="156.2" r="6.0" fill="url(#mpg-hole)"/><circle cx="40" cy="156.2" r="6.0" fill="none" stroke="#ece4cf" stroke-width=".28" opacity=".45"/><path d="M34.9 154.70 C35.6 157.20 39.6 159.40 40 159.80" fill="none" stroke="#8a5f45" stroke-width=".34" opacity=".35" stroke-linecap="round"/></g><circle cx="40" cy="156.2" r="9" fill="none" stroke="url(#mpg-rosette)" stroke-width=".4"/><circle cx="40" cy="156.2" r="6.6" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35"/><g transform="rotate(0 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(12.857142857142858 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(25.714285714285715 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(38.57142857142857 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(51.42857142857143 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(64.28571428571429 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(77.14285714285714 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(90 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(102.85714285714286 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(115.71428571428572 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(128.57142857142858 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(141.42857142857144 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(154.28571428571428 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(167.14285714285714 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(180 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(192.85714285714286 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(205.71428571428572 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(218.57142857142858 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(231.42857142857142 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(244.28571428571428 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(257.14285714285717 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(270 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(282.85714285714283 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(295.71428571428567 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(308.57142857142856 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(321.4285714285714 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><g transform="rotate(334.2857142857143 40 156.2)"><g transform="translate(40 148.38) scale(0.93)"><path d="M0 -1.42 C1.25 -1.2 1.62 -.2 .62 .3 C-.28 .76 -1.25 .46 -1.2 -.38 C-1.16 -.95 -.4 -1.32 0 -1.42Z" fill="url(#mpg-rosette)"/><path d="M-.82 .48 C-1.52 .9 -1.18 1.46 -.28 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".42" stroke-linecap="round"/><path d="M.55 .3 C1.08 .9 .62 1.42 -.12 1.28" fill="none" stroke="url(#mpg-rosette)" stroke-width=".35" stroke-linecap="round"/><circle cx="0" cy=".96" r=".36" fill="url(#mpg-rosette)"/></g></g><g transform="rotate(347.1428571428571 40 156.2)"><circle cx="40" cy="148.38" r=".31" fill="url(#mpg-rosette)" opacity=".85"/></g><path d="M35.9 84 L44.1 84 L45.6 134.5 C43.8 136.2 36.2 136.2 34.4 134.5 Z" fill="#171110" stroke="#000" stroke-opacity=".45" stroke-width=".4"/><path d="M36.15 89 L35.25 130" stroke="#fff" stroke-width=".35" opacity=".12"/><g><g><path d="M36.55 66.1 L33.9 66.3" stroke="url(#mpg-metal)" stroke-width=".74" stroke-linecap="round"/><ellipse cx="32.45" cy="66.35" rx="1.35" ry="1.161" transform="rotate(-12 32.45 66.35)" fill="url(#mpg-metal)"/><ellipse cx="32.2" cy="66.05" rx="0.54" ry="0.35100000000000003" fill="#fff" opacity=".2"/><circle cx="36.62" cy="66.1" r=".48" fill="url(#mpg-metal)"/></g><g><path d="M36.55 71.3 L33.9 71.5" stroke="url(#mpg-metal)" stroke-width=".74" stroke-linecap="round"/><ellipse cx="32.650000000000006" cy="71.55" rx="1.35" ry="1.161" transform="rotate(-12 32.650000000000006 71.55)" fill="url(#mpg-metal)"/><ellipse cx="32.400000000000006" cy="71.25" rx="0.54" ry="0.35100000000000003" fill="#fff" opacity=".2"/><circle cx="36.62" cy="71.3" r=".48" fill="url(#mpg-metal)"/></g><g><path d="M36.55 76.5 L33.9 76.7" stroke="url(#mpg-metal)" stroke-width=".74" stroke-linecap="round"/><ellipse cx="32.85" cy="76.75" rx="1.35" ry="1.161" transform="rotate(-12 32.85 76.75)" fill="url(#mpg-metal)"/><ellipse cx="32.6" cy="76.45" rx="0.54" ry="0.35100000000000003" fill="#fff" opacity=".2"/><circle cx="36.62" cy="76.5" r=".48" fill="url(#mpg-metal)"/></g><g><path d="M43.45 66.1 L46.1 66.3" stroke="url(#mpg-metal)" stroke-width=".74" stroke-linecap="round"/><ellipse cx="47.55" cy="66.35" rx="1.35" ry="1.161" transform="rotate(12 47.55 66.35)" fill="url(#mpg-metal)"/><ellipse cx="47.3" cy="66.05" rx="0.54" ry="0.35100000000000003" fill="#fff" opacity=".18"/><circle cx="43.38" cy="66.1" r=".48" fill="url(#mpg-metal)"/></g><g><path d="M43.45 71.3 L46.1 71.5" stroke="url(#mpg-metal)" stroke-width=".74" stroke-linecap="round"/><ellipse cx="47.349999999999994" cy="71.55" rx="1.35" ry="1.161" transform="rotate(12 47.349999999999994 71.55)" fill="url(#mpg-metal)"/><ellipse cx="47.099999999999994" cy="71.25" rx="0.54" ry="0.35100000000000003" fill="#fff" opacity=".18"/><circle cx="43.38" cy="71.3" r=".48" fill="url(#mpg-metal)"/></g><g><path d="M43.45 76.5 L46.1 76.7" stroke="url(#mpg-metal)" stroke-width=".74" stroke-linecap="round"/><ellipse cx="47.15" cy="76.75" rx="1.35" ry="1.161" transform="rotate(12 47.15 76.75)" fill="url(#mpg-metal)"/><ellipse cx="46.9" cy="76.45" rx="0.54" ry="0.35100000000000003" fill="#fff" opacity=".18"/><circle cx="43.38" cy="76.5" r=".48" fill="url(#mpg-metal)"/></g><path d="M36.4 84 L34.7 66.8 C34.3 63.5 35.4 61.0 37.5 60.2 L40 58.4 L42.5 60.2 C44.6 61.0 45.7 63.5 45.3 66.8 L43.6 84 Z" fill="url(#mpg-head)" stroke="#ece4cf" stroke-width=".58" stroke-linejoin="round"/><path d="M37.0 62.2 C38.6 60.7 41.4 60.7 43.0 62.2" fill="none" stroke="#fff" stroke-width=".5" stroke-linecap="round" opacity=".24"/><path d="M36.05 70 L35.75 80" fill="none" stroke="#fff" stroke-width=".32" opacity=".12" stroke-linecap="round"/><g opacity=".9"><ellipse cx="40" cy="65.0" rx="2.45" ry="2.7" fill="none" stroke="#f1e4c6" stroke-width=".38" opacity=".62"/><path d="M39.1 65.85 C40.4 66.48 40.82 65.5 40.18 64.8 C39.54 64.1 39.22 63.45 40.4 62.98 C41.0 62.78 41.36 63.36 40.94 63.95" fill="none" stroke="#f1e4c6" stroke-width=".56" stroke-linecap="round"/></g></g><g><g><path d="M37.3 84 L42.7 84 L44.25 148.2 Q40 149.4 35.75 148.2 Z" fill="url(#mpg-board)" stroke="#0e0906" stroke-width=".35" stroke-linejoin="round"/><path d="M37.3 84 L35.75 148.2" stroke="#ece4cf" stroke-width=".43" opacity=".9"/><path d="M42.7 84 L44.25 148.2" stroke="#ece4cf" stroke-width=".43" opacity=".9"/><path d="M37.8 85 L36.45 146.6" stroke="#fff" stroke-width=".25" opacity=".1"/></g><g clip-path="url(#mpg-boardClip)"><g transform="translate(.3 .34)" opacity=".62"><path d="M38.95 96.3 C39.5 98.8 42.4 100.0 41.95 103.1 C41.5 106.0 37.85 106.78 38.32 109.95 C38.78 113.1 42.32 113.82 42.05 117.0 C41.8 120.05 38.25 120.95 38.65 124.0 C38.82 125.55 39.45 126.7 40.15 127.5" fill="none" stroke="#120a06" stroke-width="2.12" stroke-linecap="round"/><path d="M39.6 90.0 C39.1 91.9 38.2 93.7 38.7 95.45" fill="none" stroke="#120a06" stroke-width="1.1816" stroke-linecap="round"/><path d="M-2.3 -1.75 C-1.25 -2.35 0.15 -2.25 1.05 -1.65 C1.85 -1.0 2.65 -0.35 3.6 0.1 C4.05 0.32 4.02 0.95 3.5 1.28 C2.5 1.9 1.4 1.95 0.25 1.72 C-0.95 1.98 -2.05 1.22 -2.3 0.15 Z" fill="#120a06" transform="translate(40.15 127.55) rotate(68)"/></g><path d="M39.6 90.0 C39.1 91.9 38.2 93.7 38.7 95.45" fill="none" stroke="#3d2915" stroke-width="1.0615999999999999" stroke-linecap="round"/><path d="M39.6 90.0 C39.1 91.9 38.2 93.7 38.7 95.45" fill="none" stroke="url(#mpg-snake)" stroke-width="0.6816" stroke-linecap="round"/><path d="M38.95 96.3 C39.5 98.8 42.4 100.0 41.95 103.1 C41.5 106.0 37.85 106.78 38.32 109.95 C38.78 113.1 42.32 113.82 42.05 117.0 C41.8 120.05 38.25 120.95 38.65 124.0 C38.82 125.55 39.45 126.7 40.15 127.5" fill="none" stroke="#3d2915" stroke-width="1.8399999999999999" stroke-linecap="round"/><path d="M38.95 96.3 C39.5 98.8 42.4 100.0 41.95 103.1 C41.5 106.0 37.85 106.78 38.32 109.95 C38.78 113.1 42.32 113.82 42.05 117.0 C41.8 120.05 38.25 120.95 38.65 124.0 C38.82 125.55 39.45 126.7 40.15 127.5" fill="none" stroke="url(#mpg-snake)" stroke-width="1.42" stroke-linecap="round" stroke-linejoin="round"/><path d="M38.95 96.3 C39.5 98.8 42.4 100.0 41.95 103.1 C41.5 106.0 37.85 106.78 38.32 109.95 C38.78 113.1 42.32 113.82 42.05 117.0 C41.8 120.05 38.25 120.95 38.65 124.0 C38.82 125.55 39.45 126.7 40.15 127.5" fill="none" stroke="#fff9e8" stroke-width="0.426" stroke-linecap="round" opacity=".52" transform="translate(-.16 -.09)"/><g transform="translate(40.15 127.55) rotate(68)"><path d="M-2.3 -1.75 C-1.25 -2.35 0.15 -2.25 1.05 -1.65 C1.85 -1.0 2.65 -0.35 3.6 0.1 C4.05 0.32 4.02 0.95 3.5 1.28 C2.5 1.9 1.4 1.95 0.25 1.72 C-0.95 1.98 -2.05 1.22 -2.3 0.15 Z" fill="#120a06" transform="translate(.28 .3)" opacity=".65"/><path d="M-2.3 -1.75 C-1.25 -2.35 0.15 -2.25 1.05 -1.65 C1.85 -1.0 2.65 -0.35 3.6 0.1 C4.05 0.32 4.02 0.95 3.5 1.28 C2.5 1.9 1.4 1.95 0.25 1.72 C-0.95 1.98 -2.05 1.22 -2.3 0.15 Z" fill="url(#mpg-snake)" stroke="#3d2915" stroke-width=".28" stroke-linejoin="round"/><path d="M-1.9 -.65 C-.9 -1.85 .7 -1.85 1.75 -.95 C2.45 -.45 2.95 -.05 3.55 .2" fill="none" stroke="#fff8dc" stroke-width=".42" opacity=".55" stroke-linecap="round"/><path d="M-1.95 -.7 C-.9 -1.95 .65 -1.95 1.75 -1.05" fill="none" stroke="#c39a52" stroke-width=".34" opacity=".55" stroke-linecap="round"/><path d="M-1.95 .7 C-.9 1.8 .5 1.85 1.4 1.55" fill="none" stroke="#8f6a35" stroke-width=".42" opacity=".55" stroke-linecap="round"/><path d="M-.55 -1.95 Q.35 -2.3 1.15 -1.75" fill="none" stroke="#7d5c2e" stroke-width=".32" stroke-linecap="round"/><path d="M-.55 1.95 Q.35 2.3 1.15 1.7" fill="none" stroke="#7d5c2e" stroke-width=".32" stroke-linecap="round"/><ellipse cx=".95" cy="-1.0" rx=".58" ry=".41" transform="rotate(-18 .95 -1.0)" fill="#281608"/><ellipse cx=".95" cy="1.0" rx=".58" ry=".41" transform="rotate(18 .95 1.0)" fill="#281608"/><circle cx=".82" cy="-1.11" r=".16" fill="#fffbe8"/><circle cx=".82" cy=".89" r=".16" fill="#fffbe8"/><circle cx="2.92" cy="-.36" r=".15" fill="#4a3218"/><circle cx="2.92" cy=".36" r=".15" fill="#4a3218"/><path d="M3.62 .16 Q4.12 .12 4.55 .13" fill="none" stroke="url(#mpg-snake)" stroke-width=".42" stroke-linecap="round"/><path d="M4.55 .13 L5.28 -.3" fill="none" stroke="url(#mpg-snake)" stroke-width=".38" stroke-linecap="round"/><path d="M4.55 .13 L5.28 .52" fill="none" stroke="url(#mpg-snake)" stroke-width=".38" stroke-linecap="round"/></g><ellipse cx="40.72" cy="101.4" rx=".35" ry=".21" transform="rotate(-32 40.72 101.4)" fill="#fff7dc" opacity=".58"/><ellipse cx="39.72" cy="105.2" rx=".35" ry=".21" transform="rotate(35 39.72 105.2)" fill="#fff7dc" opacity=".58"/><ellipse cx="40.72" cy="109" rx=".35" ry=".21" transform="rotate(-32 40.72 109)" fill="#fff7dc" opacity=".58"/><ellipse cx="39.72" cy="113" rx=".35" ry=".21" transform="rotate(35 39.72 113)" fill="#fff7dc" opacity=".58"/><ellipse cx="40.72" cy="116.9" rx=".35" ry=".21" transform="rotate(-32 40.72 116.9)" fill="#fff7dc" opacity=".58"/><ellipse cx="39.72" cy="120.8" rx=".35" ry=".21" transform="rotate(35 39.72 120.8)" fill="#fff7dc" opacity=".58"/><ellipse cx="40.72" cy="124.4" rx=".35" ry=".21" transform="rotate(-32 40.72 124.4)" fill="#fff7dc" opacity=".58"/></g><line x1="37.18" y1="88.91" x2="42.82" y2="88.91" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="37.07" y1="93.55" x2="42.93" y2="93.55" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.96" y1="97.92" x2="43.04" y2="97.92" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.86" y1="102.05" x2="43.14" y2="102.05" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.77" y1="105.95" x2="43.23" y2="105.95" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.68" y1="109.63" x2="43.32" y2="109.63" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.60" y1="113.10" x2="43.40" y2="113.10" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.52" y1="116.38" x2="43.48" y2="116.38" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.44" y1="119.47" x2="43.56" y2="119.47" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.37" y1="122.39" x2="43.63" y2="122.39" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.31" y1="125.15" x2="43.69" y2="125.15" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.24" y1="127.75" x2="43.76" y2="127.75" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.18" y1="130.21" x2="43.82" y2="130.21" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.13" y1="132.52" x2="43.87" y2="132.52" stroke="#d4c8b1" stroke-width="0.3" opacity=".74"/><line x1="36.08" y1="134.71" x2="43.92" y2="134.71" stroke="#d4c8b1" stroke-width="0.36" opacity=".74"/><line x1="36.03" y1="136.78" x2="43.97" y2="136.78" stroke="#d4c8b1" stroke-width="0.36" opacity=".74"/><line x1="35.98" y1="138.72" x2="44.02" y2="138.72" stroke="#d4c8b1" stroke-width="0.36" opacity=".74"/><line x1="35.93" y1="140.56" x2="44.07" y2="140.56" stroke="#d4c8b1" stroke-width="0.36" opacity=".74"/><line x1="35.89" y1="142.30" x2="44.11" y2="142.30" stroke="#d4c8b1" stroke-width="0.36" opacity=".74"/><line x1="35.85" y1="143.94" x2="44.15" y2="143.94" stroke="#d4c8b1" stroke-width="0.36" opacity=".74"/><rect x="37.05" y="83.4" width="5.9" height="1.05" rx=".3" fill="#f1ead7"/></g><g transform="translate(0 2.7) translate(40 0) scale(1.12 1) translate(-40 0)"><path d="M30.0 169.7 C28.4 170.0 28.4 174.9 30.5 175.2 L49.5 175.2 C51.6 174.9 51.6 170.0 50.0 169.7 Z" fill="url(#mpg-bridge)" stroke="#000" stroke-opacity=".35" stroke-width=".35"/><path d="M31.2 170.5 L48.8 170.5" stroke="#fff" stroke-width=".35" opacity=".22" stroke-linecap="round"/><rect x="33.2" y="171.15" width="13.6" height=".95" rx=".45" fill="#f1ead7"/><rect x="34.1" y="171.38" width="11.8" height=".3" rx=".15" fill="#fff" opacity=".45"/><g><circle cx="34.1" cy="174.0" r=".72" fill="#f2ecd9"/><circle cx="34.1" cy="174.0" r=".23" fill="#4b3023"/></g><g><circle cx="36.46" cy="174.0" r=".72" fill="#f2ecd9"/><circle cx="36.46" cy="174.0" r=".23" fill="#4b3023"/></g><g><circle cx="38.82" cy="174.0" r=".72" fill="#f2ecd9"/><circle cx="38.82" cy="174.0" r=".23" fill="#4b3023"/></g><g><circle cx="41.18" cy="174.0" r=".72" fill="#f2ecd9"/><circle cx="41.18" cy="174.0" r=".23" fill="#4b3023"/></g><g><circle cx="43.54" cy="174.0" r=".72" fill="#f2ecd9"/><circle cx="43.54" cy="174.0" r=".23" fill="#4b3023"/></g><g><circle cx="45.9" cy="174.0" r=".72" fill="#f2ecd9"/><circle cx="45.9" cy="174.0" r=".23" fill="#4b3023"/></g></g><line x1="33.39" y1="174.55" x2="37.95" y2="84.25" stroke="#dfe0e4" stroke-width="0.32" opacity=".62" stroke-linecap="round"/><line x1="36.04" y1="174.55" x2="38.76" y2="84.25" stroke="#dfe0e4" stroke-width="0.28" opacity=".62" stroke-linecap="round"/><line x1="38.68" y1="174.55" x2="39.58" y2="84.25" stroke="#dfe0e4" stroke-width="0.25" opacity=".62" stroke-linecap="round"/><line x1="41.32" y1="174.55" x2="40.42" y2="84.25" stroke="#dfe0e4" stroke-width="0.2" opacity=".62" stroke-linecap="round"/><line x1="43.96" y1="174.55" x2="41.24" y2="84.25" stroke="#dfe0e4" stroke-width="0.18" opacity=".62" stroke-linecap="round"/><line x1="46.61" y1="174.55" x2="42.05" y2="84.25" stroke="#dfe0e4" stroke-width="0.16" opacity=".62" stroke-linecap="round"/><line x1="33.39" y1="174.55" x2="37.95" y2="84.25" stroke="#fff" stroke-width=".13" opacity=".25"/><g opacity=".42"><line x1="37.95" y1="84.2" x2="36.62" y2="76.9" stroke="#dfe0e4" stroke-width=".18" stroke-linecap="round"/><line x1="38.76" y1="84.2" x2="36.62" y2="71.7" stroke="#dfe0e4" stroke-width=".18" stroke-linecap="round"/><line x1="39.58" y1="84.2" x2="36.62" y2="66.5" stroke="#dfe0e4" stroke-width=".18" stroke-linecap="round"/><line x1="40.42" y1="84.2" x2="43.38" y2="66.5" stroke="#dfe0e4" stroke-width=".18" stroke-linecap="round"/><line x1="41.24" y1="84.2" x2="43.38" y2="71.7" stroke="#dfe0e4" stroke-width=".18" stroke-linecap="round"/><line x1="42.05" y1="84.2" x2="43.38" y2="76.9" stroke="#dfe0e4" stroke-width=".18" stroke-linecap="round"/></g></g>
                        <g id="mpg-guitar-eyelet">
                            <circle cx="24" cy="11" r="1.62" fill="none" stroke="#060608" stroke-opacity=".5" stroke-width="1.75"/>
                            <circle cx="24" cy="11" r="1.62" fill="none" stroke="url(#mpg-ring-metal)" stroke-width="1.08"/>
                            <path d="M22.62 10.38 A1.62 1.62 0 0 1 24.6 9.4" stroke="#f2f5fa" stroke-width=".3" stroke-linecap="round" opacity=".62"/>
                        </g>
                    </g>
                    <!-- 固定在挂绳孔上的小黑圆环：静止时直接和琴头小环扣在一起 -->
                    <g id="mpg-ring-rig">
                        <circle cx="24" cy="5.4" r="2.7" fill="none" stroke="#050506" stroke-width="2.3" opacity=".32"/>
                        <circle cx="24" cy="5.4" r="2.7" fill="none" stroke="url(#mpg-ring-metal)" stroke-width="1.72"/>
                        <path d="M21.78 4.48 A2.7 2.7 0 0 1 24.62 2.76" stroke="#f2f5fa" stroke-width=".42" stroke-linecap="round" opacity=".64"/>
                        <path d="M25.86 7.32 A2.7 2.7 0 0 1 23.22 7.92" stroke="#000" stroke-width=".38" stroke-linecap="round" opacity=".5"/>
                    </g>
                </svg>
            </div>`;
        const host = document.querySelector('.phone-screen') || document.body;
        host.appendChild(modal);
        shell = modal.querySelector('.mp-shell');
        frame = modal.querySelector('.mp-frame');
        screenHost = modal.querySelector('.mp-screen-host');
        timeEl = modal.querySelector('.mp-sb-time');
        initCharmPhysics();
        // 只能通过底部横条收回；点遮罩/页面空白不再关闭
        modal.querySelector('.mp-home-bar').addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            if (!state.closing) closeMini(true);
        });
        /* 点手机框外面（机身壳以外的地方）就收起：手指一按下就收，不用等抬起 */
        modal.addEventListener('pointerdown', (e) => {
            if (!state.open || state.closing) return;
            if (e.target && e.target.closest && e.target.closest('.mp-shell')) return;
            e.preventDefault();
            closeMini(true);
        }, true);
        // 框里的页面就是微信真页面：点会话能进聊天室，发消息/收回复都和主 App 同步
        // （以前这里把 .chat-item 的点击吞掉了，所以在小手机里点会话没反应）
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && state.open) closeMini(true);
        });
    }

    /* ---------- 挂件物理引擎：2D 版 Lanyard（4 节 XPBD 绳链 + 刚体挂件 + pin 抓取） ----------
       海豹：4 个圆环 + 8 颗小粉珠贴着海豹，拉长时只露出中间一小段粉绳芯。
       吉他：静止时用黑色小圆环直接扣在孔边，按住拖动才从环里拉出一条细黑绳，松手弹回。 */
    const CH_N = 4;                 // 与 Lanyard 一致：4 个绳节（3 个自由绳节点 + 挂件顶部挂点）
    const CH_MAX_STEP = 1 / 960;    // 与 Lanyard 相同的 960Hz 子步，保证张力约束稳定
    const CH_ITER = 2;              // Lanyard 每子步 2 次迭代
    const CH_NODE_W = 20;           // 绳节点反向质量（1 / 0.05，同 Lanyard NODE_WEIGHT）
    const CH_G = 1500;              // 重力（与 Lanyard 同量级）
    const CH_W = CH_G / 42;         // 等效世界权重（Lanyard weight = max(gravity, 20)）
    const CH_HOLD = CH_W * 4.95 * 42; // 绳子最大张力（elasticity = 0.5 时的 Lanyard hold）
    const CH_STIFF = CH_W * 10 * CH_N;    // XPBD 绷紧刚度（tanh 饱和，像真绳子拉紧）
    const CH_SPRING = CH_W * 0.3 * CH_N;  // 拉长后的线弹性回弹（spring）
    const CH_BAND_DAMP = CH_W * 0.19 * CH_N; // 绳带阻尼（bandDamping）
    const CH_MAX_V = 850;           // 松手甩飞速度上限（锚点在屏幕右缘，避免弹飞看不见）
    const CH_MAX_W = 8.5;           // 松手旋转角速度上限
    const CH_HALF = 25.2;           // 防止挂件整只弹出屏幕的半径（viewBox 48×120 内）
    const CHARM_SPECS = {
        seal: {
            svgSel: '.mp-charm-seal', rigSel: '#mp-seal-rig', cordSel: '#mp-chain-cord', cordHlSel: '#mp-chain-cord-hl',
            chainSel: '.mp-ring, .mp-bead',
            ay: 5.4, attachY: 54.6, cy: 73, sag: 2.43, invI: 12 / (30.8 * 30.8 + 36.8 * 36.8),
            cordMode: 'beads', cordMin: 0.8
        },
        guitar: {
            svgSel: '.mp-charm-guitar', rigSel: '#mpg-guitar-rig', cordSel: '#mpg-guitar-cord', cordHlSel: '#mpg-guitar-cord-hl',
            chainSel: '',
            ay: 5.4, attachY: 11.0, cy: 100.0, sag: 2.43, invI: 12 / (44.0 * 44.0 + 119.0 * 119.0),
            cordMode: 'rope', cordMin: 0.22
        }
    };
    let CH_AY = 5.4, CH_ATTACH_Y = 54.6, CH_CY = 73, CH_REST = 49.2, CH_SEG = 11.69, CH_BODY = 18.4, CH_INV_I = 0.0052;
    let CH_CORD_MODE = 'beads', CH_CORD_MIN = 0.8;
    function normCharm(v) { return v === 'guitar' ? 'guitar' : 'seal'; }

    function applyCharmChoice(kind) {
        if (!charmEls) return;
        charmKind = (normCharm(kind) === 'guitar' && charmEls.guitar) ? 'guitar' : 'seal';
        const e = charmEls[charmKind], sp = CHARM_SPECS[charmKind];
        if (!e || !sp) return;
        Object.keys(charmEls).forEach((k) => {
            if (k === charmKind) charmEls[k].svg.removeAttribute('hidden');
            else charmEls[k].svg.setAttribute('hidden', '');
        });
        charmSvg = e.svg; charmRig = e.rig; charmCordEl = e.cord; charmCordHlEl = e.cordHl; charmChainEls = e.chainEls;
        CH_AY = sp.ay; CH_ATTACH_Y = sp.attachY; CH_CY = sp.cy;
        CH_REST = CH_ATTACH_Y - CH_AY;
        CH_SEG = (CH_REST - sp.sag) / CH_N;
        CH_BODY = CH_CY - CH_ATTACH_Y;
        CH_INV_I = sp.invI;
        CH_CORD_MODE = sp.cordMode; CH_CORD_MIN = sp.cordMin;
        resetCharmState();
    }

    function initCharmPhysics() {
        if (!modal) return;
        charmEls = {};
        Object.keys(CHARM_SPECS).forEach((kind) => {
            const sp = CHARM_SPECS[kind];
            const svg = modal.querySelector(sp.svgSel), rig = modal.querySelector(sp.rigSel);
            if (!svg || !rig) return;
            charmEls[kind] = {
                svg, rig,
                cord: svg.querySelector(sp.cordSel),
                cordHl: svg.querySelector(sp.cordHlSel),
                chainEls: sp.chainSel ? Array.from(svg.querySelectorAll(sp.chainSel)).map((el) => ({
                    el,
                    cy: parseFloat(el.getAttribute('data-cy')) || 0
                })) : []
            };
            rig.addEventListener('pointerdown', onCharmPointerDown, { passive: false });
        });
        window.addEventListener('pointermove', onCharmPointerMove, { passive: false });
        window.addEventListener('pointerup', onCharmPointerUp);
        window.addEventListener('pointercancel', onCharmPointerUp);
        applyCharmChoice(cfg().charm);
    }

    function clientToCharm(cx, cy) {
        const r = charmSvg.getBoundingClientRect();
        return {
            x: (cx - r.left) / Math.max(1, r.width) * 48,
            y: (cy - r.top) / Math.max(1, r.height) * 120
        };
    }

    function onCharmPointerDown(e) {
        if (!state.open || !charmSvg || !charmRig || !charmBody) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        if (charmDrag) return;
        const p = clientToCharm(e.clientX, e.clientY);
        const b = charmBody;
        // 记录抓取点在刚体局部坐标里的位置：像 Lanyard 一样抓住挂件任意位置都能自然绕抓点转
        const dx = p.x - b.x, dy = p.y - b.y;
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        const lx = dx * c + dy * s;
        const ly = -dx * s + dy * c;
        charmDrag = {
            id: e.pointerId,
            lx, ly,
            rotation: b.angle,
            fromX: p.x, fromY: p.y,
            targetX: p.x, targetY: p.y
        };
        charmQuiet = 0;
        charmSvg.classList.add('mp-dragging');
        try { charmRig.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        wakeCharm();
    }

    function onCharmPointerMove(e) {
        if (!charmDrag || e.pointerId !== charmDrag.id) return;
        e.preventDefault();
        const p = clientToCharm(e.clientX, e.clientY);
        charmDrag.targetX = p.x;
        charmDrag.targetY = p.y;
        charmQuiet = 0;
        wakeCharm();
    }

    function onCharmPointerUp(e) {
        if (!charmDrag || e.pointerId !== charmDrag.id) return;
        // 松手只放开 pin 约束，速度和角速度自然保留 → 绳子张力带着它弹回去、甩动
        const rig = charmRig;
        charmDrag = null;
        if (charmSvg) charmSvg.classList.remove('mp-dragging');
        try { rig && rig.releasePointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        charmQuiet = 0;
        wakeCharm();
    }

    function resetCharmState() {
        const nodes = [];
        const visSeg = CH_REST / CH_N;
        for (let i = 0; i <= CH_N; i++) {
            const x = 24, y = CH_AY + visSeg * i;
            nodes.push({ x, y, px: x, py: y, vx: 0, vy: 0 });
        }
        charmNodes = nodes;
        charmBody = { x: 24, y: CH_CY, px: 24, py: CH_CY, vx: 0, vy: 0, angle: 0, prevAngle: 0, angVel: 0 };
        for (let i = 0; i < CH_N; i++) { charmLenPrev[i] = visSeg; charmImpulse[i] = 0; }
        charmQuiet = 0;
        if (charmSvg) charmSvg.classList.remove('mp-dragging');
        charmDrag = null;
        renderCharm();
    }

    function wakeCharm() {
        if (!state.open || !charmSvg || charmRaf) return;
        charmLastT = 0; charmAcc = 0;
        charmRaf = requestAnimationFrame(charmTick);
    }

    function stopCharm() {
        if (charmRaf) cancelAnimationFrame(charmRaf);
        charmRaf = 0; charmLastT = 0; charmAcc = 0;
        if (charmDrag) {
            charmDrag = null;
            if (charmSvg) charmSvg.classList.remove('mp-dragging');
        }
    }

    function charmTwist(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    // 与 Lanyard pushBody 相同：沿法线冲量同时推动刚体质心和旋转
    function charmPushBody(rx, ry, ix, iy) {
        const b = charmBody;
        b.x += ix;
        b.y += iy;
        b.angle += (rx * iy - ry * ix) * CH_INV_I;
    }

    // 绳节约束：绳子只能拉不能顶；张力 = hold*tanh + spring*伸长 + bandDamping*伸长速度
    function charmSolveSegment(i, h) {
        const nodes = charmNodes;
        const a = nodes[i];
        const wa = i === 0 ? 0 : CH_NODE_W;
        const last = i === CH_N - 1;
        const b = charmBody;
        let bx, by, rx = 0, ry = 0;
        if (last) {
            const s = Math.sin(b.angle), c = Math.cos(b.angle);
            rx = CH_BODY * s; ry = -CH_BODY * c;
            bx = b.x + rx; by = b.y + ry;
        } else {
            bx = nodes[i + 1].x; by = nodes[i + 1].y;
        }
        const dx = bx - a.x, dy = by - a.y;
        const len = Math.hypot(dx, dy);
        const stretch = len - CH_SEG;
        if (stretch <= 0 || len < 1e-7) return;
        const nx = dx / len, ny = dy / len;
        let wb;
        if (last) {
            const cr = rx * ny - ry * nx;
            wb = 1 + CH_INV_I * cr * cr;
        } else {
            wb = CH_NODE_W;
        }
        const wSum = wa + wb;
        if (wSum <= 0) return;
        const rate = (len - charmLenPrev[i]) / h;
        const tension = CH_HOLD * Math.tanh(CH_STIFF * stretch / CH_HOLD) + CH_SPRING * stretch + CH_BAND_DAMP * Math.max(0, rate);
        const room = tension * h * h - charmImpulse[i];
        if (room <= 0) return;
        const lambda = Math.min(stretch / wSum, room);
        charmImpulse[i] += lambda;
        if (wa > 0) {
            a.x += nx * lambda * wa;
            a.y += ny * lambda * wa;
        }
        if (last) {
            charmPushBody(rx, ry, -nx * lambda, -ny * lambda);
        } else {
            const nb = nodes[i + 1];
            nb.x -= nx * lambda * wb;
            nb.y -= ny * lambda * wb;
        }
    }

    // 拖动 pin 约束：把抓取时的局部点钉在指针上，绕抓点自然旋转（同 Lanyard solvePin）
    function charmSolvePin(pinX, pinY) {
        const g = charmDrag, b = charmBody;
        if (!g || !b) return;
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        const rx = g.lx * c - g.ly * s;
        const ry = g.lx * s + g.ly * c;
        const dx = pinX - (b.x + rx), dy = pinY - (b.y + ry);
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-7) return;
        const nx = dx / dist, ny = dy / dist;
        const cr = rx * ny - ry * nx;
        const w = 1 + CH_INV_I * cr * cr;
        const lambda = dist / w;
        charmPushBody(rx, ry, nx * lambda, ny * lambda);
    }

    // 屏幕边界（只防止小海豹从屏幕右缘/底部弹飞看不见；锚点在右缘，边界按当前屏幕动态算）
    function charmUpdateBounds() {
        if (!charmSvg) { charmBounds = null; return; }
        const r = charmSvg.getBoundingClientRect();
        if (!r.width) { charmBounds = null; return; }
        const sc = r.width / 48;
        const half = CH_HALF * sc;
        charmBounds = {
            minX: (3 + half - r.left) / sc,
            maxX: (window.innerWidth - 3 - half - r.left) / sc,
            minY: (3 + half - r.top) / sc,
            maxY: (window.innerHeight - 3 - half - r.top) / sc
        };
    }

    function charmUpdateLengths() {
        const nodes = charmNodes, b = charmBody;
        for (let i = 0; i < CH_N - 1; i++) {
            charmLenPrev[i] = Math.hypot(nodes[i + 1].x - nodes[i].x, nodes[i + 1].y - nodes[i].y);
        }
        const hx = b.x + CH_BODY * Math.sin(b.angle);
        const hy = b.y - CH_BODY * Math.cos(b.angle);
        charmLenPrev[CH_N - 1] = Math.hypot(hx - nodes[CH_N - 1].x, hy - nodes[CH_N - 1].y);
        nodes[CH_N].x = hx; nodes[CH_N].y = hy;
        nodes[CH_N].vx = b.vx + b.angVel * CH_BODY * Math.cos(b.angle);
        nodes[CH_N].vy = b.vy + b.angVel * CH_BODY * Math.sin(b.angle);
    }

    function charmStep(dt) {
        if (!charmBody || !charmNodes.length || dt <= 0) return;
        const steps = Math.max(1, Math.ceil(dt / CH_MAX_STEP - 1e-7));
        const h = dt / steps;
        const nodes = charmNodes, b = charmBody;
        const drag = charmDrag;
        charmUpdateBounds();
        const bounds = charmBounds;
        let fromX = 0, fromY = 0, targetX = 0, targetY = 0, pinX = 0, pinY = 0;
        if (drag) { fromX = drag.fromX; fromY = drag.fromY; targetX = drag.targetX; targetY = drag.targetY; }
        for (let s = 0; s < steps; s++) {
            // 1) 积分绳节点（3 个自由节点）
            for (let i = 1; i < CH_N; i++) {
                const n = nodes[i];
                n.vy += CH_G * h;
                n.px = n.x; n.py = n.y;
                n.x += n.vx * h; n.y += n.vy * h;
            }
            // 2) 积分小海豹刚体；拖动时抓住的点有轻微回正力矩（同 Lanyard grip）
            b.px = b.x; b.py = b.y; b.prevAngle = b.angle;
            if (drag) {
                const diff = charmTwist(drag.rotation - b.angle);
                b.angVel += (85 * diff - 9.0 * b.angVel) * h;
            }
            b.vy += CH_G * h;
            b.x += b.vx * h; b.y += b.vy * h; b.angle += b.angVel * h;
            if (drag) {
                const t = (s + 1) / steps;
                pinX = fromX + (targetX - fromX) * t;
                pinY = fromY + (targetY - fromY) * t;
            }
            for (let i = 0; i < CH_N; i++) charmImpulse[i] = 0;
            // 3) 每子步 2 次迭代：先解 4 节绳子张力，再解拖动 pin
            for (let iter = 0; iter < CH_ITER; iter++) {
                for (let i = 0; i < CH_N; i++) charmSolveSegment(i, h);
                if (drag) charmSolvePin(pinX, pinY);
            }
            // 只把越出屏幕边缘的小海豹拉回可见范围，不干预链子与自由摆动
            if (bounds) {
                if (b.x > bounds.maxX) b.x = bounds.maxX;
                else if (b.x < bounds.minX) b.x = bounds.minX;
                if (b.y < bounds.minY) b.y = bounds.minY;
                else if (b.y > bounds.maxY) b.y = bounds.maxY;
            }
            // 4) 由位置反推速度，再施加阻尼并限速
            const nodeDamp = Math.exp(-2 * h);
            for (let i = 1; i < CH_N; i++) {
                const n = nodes[i];
                n.vx = (n.x - n.px) / h * nodeDamp;
                n.vy = (n.y - n.py) / h * nodeDamp;
            }
            b.vx = (b.x - b.px) / h; b.vy = (b.y - b.py) / h;
            b.angVel = (b.angle - b.prevAngle) / h;
            const linDamp = Math.exp(-3.0 * h);
            b.vx *= linDamp; b.vy *= linDamp;
            b.angVel *= Math.exp(-4.5 * h);
            // 高速时额外的空气阻力：甩得越猛衰减越快
            const curSpeed = Math.hypot(b.vx, b.vy);
            if (curSpeed > 1) {
                const air = 1 / (1 + 0.0045 * curSpeed * h);
                b.vx *= air; b.vy *= air;
            }
            if (curSpeed > CH_MAX_V) { const k = CH_MAX_V / curSpeed; b.vx *= k; b.vy *= k; }
            if (b.angVel > CH_MAX_W) b.angVel = CH_MAX_W;
            else if (b.angVel < -CH_MAX_W) b.angVel = -CH_MAX_W;
            if (bounds) {
                if (b.x >= bounds.maxX - 0.02 && b.vx > 0) b.vx = -b.vx * 0.1;
                else if (b.x <= bounds.minX + 0.02 && b.vx < 0) b.vx = -b.vx * 0.1;
                if (b.y >= bounds.maxY - 0.02 && b.vy > 0) b.vy = -b.vy * 0.1;
                else if (b.y <= bounds.minY + 0.02 && b.vy < 0) b.vy = -b.vy * 0.1;
            }
            charmUpdateLengths();
        }
        if (drag) { drag.fromX = drag.targetX; drag.fromY = drag.targetY; }
    }

    function charmTick(ts) {
        charmRaf = 0;
        if (!state.open || !charmSvg || !charmBody) return;
        if (!charmLastT) charmLastT = ts;
        let dt = (ts - charmLastT) / 1000;
        charmLastT = ts;
        if (dt < 0) dt = 0;
        if (dt > 0.05) dt = 0.05;
        if (dt > 0) charmStep(dt);
        renderCharm();
        if (!charmDrag) {
            const b = charmBody;
            let maxV = Math.hypot(b.vx, b.vy);
            for (let i = 1; i <= CH_N; i++) {
                const n = charmNodes[i];
                const v = Math.hypot(n.vx, n.vy);
                if (v > maxV) maxV = v;
            }
            const quiet = maxV < 5.5 && Math.abs(b.angVel) < 0.07 &&
                Math.abs(b.x - 24) < 0.9 && Math.abs(b.y - CH_CY) < 1.2 && Math.abs(charmTwist(b.angle)) < 0.055;
            charmQuiet = quiet ? charmQuiet + dt : 0;
            if (charmQuiet > 0.4) {
                // 完全停稳后落回原点的精确姿态，保证链条和图标和原版像素一致
                resetCharmState();
                charmLastT = 0; charmAcc = 0;
                return;
            }
        } else {
            charmQuiet = 0;
        }
        charmRaf = requestAnimationFrame(charmTick);
    }

    // 向心 Catmull-Rom（同 Lanyard 的 centripetal 绳带曲线），保证拉伸/打弯时链条顺滑自然
    function charmCatmull(p0, p1, p2, p3, t) {
        const EPS = 1e-5;
        const k1 = Math.sqrt(Math.max(EPS, (p1.x - p0.x) * (p1.x - p0.x) + (p1.y - p0.y) * (p1.y - p0.y)));
        const k2 = k1 + Math.sqrt(Math.max(EPS, (p2.x - p1.x) * (p2.x - p1.x) + (p2.y - p1.y) * (p2.y - p1.y)));
        const k3 = k2 + Math.sqrt(Math.max(EPS, (p3.x - p2.x) * (p3.x - p2.x) + (p3.y - p2.y) * (p3.y - p2.y)));
        const u = k1 + (k2 - k1) * t;
        const A1 = { x: ((k1 - u) * p0.x + (u - 0) * p1.x) / k1, y: ((k1 - u) * p0.y + (u - 0) * p1.y) / k1 };
        const A2 = { x: ((k2 - u) * p1.x + (u - k1) * p2.x) / (k2 - k1), y: ((k2 - u) * p1.y + (u - k1) * p2.y) / (k2 - k1) };
        const A3 = { x: ((k3 - u) * p2.x + (u - k2) * p3.x) / (k3 - k2), y: ((k3 - u) * p2.y + (u - k2) * p3.y) / (k3 - k2) };
        const B1 = { x: ((k2 - u) * A1.x + (u - 0) * A2.x) / k2, y: ((k2 - u) * A1.y + (u - 0) * A2.y) / k2 };
        const B2 = { x: ((k3 - u) * A2.x + (u - k1) * A3.x) / (k3 - k1), y: ((k3 - u) * A2.y + (u - k1) * A3.y) / (k3 - k1) };
        return { x: ((k2 - u) * B1.x + (u - k1) * B2.x) / (k2 - k1), y: ((k2 - u) * B1.y + (u - k1) * B2.y) / (k2 - k1) };
    }

    // 生成等弧长采样曲线，用来把 4 个圆环 + 8 颗小粉珠按原比例排布在绳链上
    function buildCharmCurve() {
        const b = charmBody, N = CH_N;
        if (!b || !charmNodes.length) return;
        const P = [];
        for (let i = 0; i < N; i++) P.push({ x: charmNodes[i].x, y: charmNodes[i].y });
        P.push({ x: b.x + CH_BODY * Math.sin(b.angle), y: b.y - CH_BODY * Math.cos(b.angle) });
        const dense = [];
        const SUB = 18;
        for (let k = 0; k < N; k++) {
            const p0 = P[k === 0 ? 0 : k - 1], p1 = P[k], p2 = P[k + 1], p3 = P[k + 2 > N ? N : k + 2];
            const jam = Math.hypot(p2.x - p1.x, p2.y - p1.y) < 0.05;
            for (let j = (k === 0 ? 0 : 1); j <= SUB; j++) {
                const t = j / SUB;
                if (jam) dense.push({ x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t });
                else dense.push(charmCatmull(p0, p1, p2, p3, t));
            }
        }
        const cum = [0];
        let total = 0;
        for (let i = 1; i < dense.length; i++) {
            total += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
            cum.push(total);
        }
        charmCurveLen = total;
        const M = 40, out = [];
        if (total < 1e-4) {
            const p0 = P[0], pN = P[N];
            for (let j = 0; j <= M; j++) {
                const f = j / M;
                out.push({ x: p0.x + (pN.x - p0.x) * f, y: p0.y + (pN.y - p0.y) * f });
            }
            charmCurve = out;
            return;
        }
        let idx = 0;
        for (let j = 0; j <= M; j++) {
            const target = total * j / M;
            while (idx < dense.length - 2 && cum[idx + 1] < target) idx++;
            const segLen = cum[idx + 1] - cum[idx] || 1e-6;
            const t = Math.max(0, Math.min(1, (target - cum[idx]) / segLen));
            out.push({
                x: dense[idx].x + (dense[idx + 1].x - dense[idx].x) * t,
                y: dense[idx].y + (dense[idx + 1].y - dense[idx].y) * t
            });
        }
        charmCurve = out;
    }

    function charmCurveAt(f) {
        const pts = charmCurve;
        if (!pts || pts.length < 2) return { x: 24, y: CH_AY + CH_REST * f };
        const M = pts.length - 1;
        const u = Math.max(0, Math.min(1, f)) * M;
        const i = Math.min(M - 1, Math.floor(u));
        const t = u - i;
        return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t };
    }

    // 拉长时露出的细粉绳芯：只画锚点到链珠上端之间那一段
    function charmCordPath(fEnd) {
        const pts = charmCurve;
        if (!pts || pts.length < 2 || fEnd <= 0.001) return '';
        const M = pts.length - 1;
        const u = Math.max(0, Math.min(1, fEnd)) * M;
        const last = Math.min(M, Math.floor(u + 1e-6));
        let d = '';
        for (let j = 0; j <= last; j++) d += (j ? ' L ' : 'M ') + pts[j].x.toFixed(2) + ' ' + pts[j].y.toFixed(2);
        if (Math.abs(u - last) > 1e-4) {
            const pe = charmCurveAt(fEnd);
            d += ' L ' + pe.x.toFixed(2) + ' ' + pe.y.toFixed(2);
        }
        return d;
    }

    function renderCharm() {
        if (!charmSvg || !charmBody || !charmRig) return;
        buildCharmCurve();
        const b = charmBody;
        const L = charmCurveLen || CH_REST;
        const deg = b.angle * 180 / Math.PI;
        charmRig.setAttribute('transform',
            'translate(' + (b.x - 24).toFixed(2) + ' ' + (b.y - CH_CY).toFixed(2) + ') rotate(' +
            deg.toFixed(2) + ' 24 ' + CH_CY + ')');
        // 海豹的圆环/小粉珠整截贴着海豹：拉长时保持原始间距，曲线变短时等比例收拢到绳上；吉他无珠链，数组为空
        const shrink = L < CH_REST ? L / CH_REST : 1;
        for (let k = 0; k < charmChainEls.length; k++) {
            const item = charmChainEls[k];
            const fromBottom = CH_ATTACH_Y - item.cy;
            let f;
            if (L >= CH_REST) f = 1 - fromBottom / L;
            else f = (1 - fromBottom / CH_REST) * shrink;
            f = Math.max(0, Math.min(1, f));
            const p = charmCurveAt(f);
            const pa = charmCurveAt(Math.max(0, f - 0.015));
            const pb = charmCurveAt(Math.min(1, f + 0.015));
            const ang = Math.atan2(pb.x - pa.x, pb.y - pa.y) * 180 / Math.PI;
            item.el.setAttribute('transform',
                'translate(' + (p.x - 24).toFixed(2) + ' ' + (p.y - item.cy).toFixed(2) + ') rotate(' + ang.toFixed(2) + ' 24 ' + item.cy + ')');
        }
        // 细绳：海豹只露出链珠上端到挂绳孔之间那截粉绳芯；吉他整条细黑绳从黑圆环连到琴头小环，静止收拢时自动隐藏
        const cordOn = L > CH_REST + CH_CORD_MIN;
        let cordD = '', cordOp = 0;
        if (cordOn) {
            if (CH_CORD_MODE === 'rope') {
                cordD = charmCordPath(1);
                cordOp = Math.min(1, (L - CH_REST) / 2.2);
            } else {
                cordD = charmCordPath(1 - CH_REST / L);
                cordOp = Math.min(1, (L - CH_REST) / 6);
            }
        }
        if (charmCordEl) {
            charmCordEl.setAttribute('d', cordD);
            charmCordEl.setAttribute('opacity', (cordOp * (CH_CORD_MODE === 'rope' ? 1 : 0.95)).toFixed(2));
        }
        if (charmCordHlEl) {
            charmCordHlEl.setAttribute('d', cordD);
            charmCordHlEl.setAttribute('opacity', (cordOp * (CH_CORD_MODE === 'rope' ? 0.55 : 0.62)).toFixed(2));
        }
    }

    function tickTime() {
        if (timeEl) {
            const d = new Date();
            timeEl.textContent = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
        }
    }

    /* ---------- 全局 CSS / 角色自定义气泡 CSS：框内按 390 宽等比缩放适配 ----------
       全局 CSS 生效时，微信所有页面按真机版式画进一个虚拟宽 390 的屏，再整体 transform
       scale 到壳内宽；高度按壳高反推，保证底部输入栏/列表贴底。角色自定义气泡 CSS
       生效（且没开全局 CSS）时，只对聊天页做同样的等比缩放。 */
    function hasGlobalCssActive() {
        if (!document.body || !document.body.classList.contains('has-global-css')) return false;
        const st = document.getElementById('global-css-style');
        return !!(st && (st.textContent || '').trim());
    }
    function hasCustomBubbleCssActive() {
        const sts = document.querySelectorAll('style[id^="custom-bubble-style-for-"]');
        for (let i = 0; i < sts.length; i++) {
            if ((sts[i].textContent || '').trim()) return true;
        }
        return false;
    }
    function applyMiniFit() {
        if (!modal || !screenHost) return;
        const hostRect = screenHost.getBoundingClientRect();
        const hostW = hostRect.width, hostH = hostRect.height;
        if (!hostW || !hostH) return;
        const globalOn = hasGlobalCssActive();
        const customOn = hasCustomBubbleCssActive();
        const baseW = Math.max(320, Math.min(window.innerWidth || 390, 430));
        const scale = hostW / baseW;
        if (!(scale > 0.05)) return;
        const bar = modal.querySelector('.mp-statusbar');
        const barH = (bar && bar.getBoundingClientRect().height) || 34;
        screenHost.style.setProperty('--mp-fit-vw', baseW + 'px');
        screenHost.style.setProperty('--mp-fit-vh', (hostH / scale).toFixed(2) + 'px');
        screenHost.style.setProperty('--mp-fit-scale', scale.toFixed(5));
        screenHost.style.setProperty('--mp-fit-safe-top', (barH / scale).toFixed(2) + 'px');
        WECHAT_SCREENS.forEach((id) => {
            const el = document.getElementById(id);
            if (!el || !screenHost.contains(el)) return;
            const useScale = globalOn || (id === 'chat-room-screen' && customOn);
            el.classList.toggle('mp-scaled', useScale);
        });
    }
    function clearMiniFit() {
        WECHAT_SCREENS.forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.classList.remove('mp-scaled');
        });
        if (screenHost) {
            ['--mp-fit-vw', '--mp-fit-vh', '--mp-fit-scale', '--mp-fit-safe-top'].forEach((k) => screenHost.style.removeProperty(k));
        }
    }

    /* 把微信 App 的真页面搬进手机框（global-bottom-nav 是 .phone-screen 直接子元素，
       不搬的话它 fixed 定位相对视口，会跑到手机壳外面） */
    function moveScreensInto() {
        WECHAT_SCREENS.forEach((id) => {
            const el = document.getElementById(id);
            if (el) screenHost.appendChild(el);
        });
        // 底栏不再进小手机：留在原处并隐藏（z-index 9999 高于 modal，必须压掉）
        const nav = document.getElementById('global-bottom-nav');
        if (nav) { state.navPrevDisplay = nav.style.display; nav.style.display = 'none'; }
    }
    function moveScreensBack() {
        const host = document.querySelector('.phone-screen');
        if (!host) return;
        WECHAT_SCREENS.forEach((id) => {
            const el = document.getElementById(id);
            if (el) host.appendChild(el);
        });
        const nav = document.getElementById('global-bottom-nav');
        if (nav) { nav.style.display = state.navPrevDisplay || ''; state.navPrevDisplay = null; }
    }
    function deactivateWechatScreens() {
        WECHAT_SCREENS.forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.classList.remove('active');
        });
    }
    /* 当前在 X 页面时，小手机框里直接呈现 X 真页面（不搬微信页面）；收起时放回原位 */
    function hostXScreen() {
        const xs = document.getElementById('x-social-screen');
        if (!xs || !screenHost) return false;
        state.xScreen = xs;
        state.xParent = xs.parentNode;
        state.xNext = xs.nextSibling;
        screenHost.appendChild(xs);
        xs.classList.add('active');
        return true;
    }
    function restoreXScreen(keepActive) {
        const xs = state.xScreen || document.getElementById('x-social-screen');
        if (xs && state.xParent) {
            if (state.xNext && state.xNext.parentNode === state.xParent) state.xParent.insertBefore(xs, state.xNext);
            else state.xParent.appendChild(xs);
            if (keepActive !== false) xs.classList.add('active');
        }
        state.xScreen = null; state.xParent = null; state.xNext = null;
    }

    function openMini(fromEl) {
        if (state.open || state.closing || state.openingAnim) return;
        if (!fab) return;
        state.fabRect = fab.getBoundingClientRect();
        const s = normStyle(cfg().style);
        const phoneEl = fab.querySelector('.mie-peek-phone');
        if (CASE_STYLES[s] && phoneEl) {
            // 白色海豹 / 暗夜小恶魔：点击先 Q 弹放大 + 屏幕亮起来，再展开成手机框
            state.openingAnim = true;
            if (state.popTimer) clearTimeout(state.popTimer);
            if (state.openTimer) clearTimeout(state.openTimer);
            if (state.litOffTimer) { clearTimeout(state.litOffTimer); state.litOffTimer = 0; }
            phoneEl.classList.remove('pop', 'lit');
            void phoneEl.offsetWidth;
            const r = state.fabRect;
            const ox = r.left < 70 ? 'left' : (window.innerWidth - r.right < 70 ? 'right' : 'center');
            const oy = r.top < 90 ? 'top' : (window.innerHeight - r.bottom < 90 ? 'bottom' : 'center');
            phoneEl.style.transformOrigin = ox + ' ' + oy;
            phoneEl.classList.add('pop');
            state.popTimer = setTimeout(() => {
                state.popTimer = 0;
                if (state.open || state.closing) return;
                const pe = fab && fab.querySelector('.mie-peek-phone');
                if (pe) pe.classList.add('lit');
            }, 190);
            state.openTimer = setTimeout(() => {
                state.openTimer = 0;
                if (!state.openingAnim || state.closing) return;
                const pe = fab && fab.querySelector('.mie-peek-phone');
                if (!pe) { state.openingAnim = false; return; }
                const zoomRect = pe.getBoundingClientRect();
                pe.classList.remove('pop');
                pe.style.transformOrigin = '';
                state.openingAnim = false;
                openMiniNow(zoomRect, true);
            }, 640);
            return;
        }
        // 老三种样式保持点击直出手机框，无动画
        openMiniNow(state.fabRect, false);
    }

    function openMiniNow(rect, flip) {
        if (state.open || state.closing) return;
        ensureModal();
        applyCaseSkin();
        tickTime();
        if (!timeTimer) timeTimer = setInterval(tickTime, 20000);

        state.hostScreenId = activeScreenId();
        const hostX = state.hostScreenId === 'x-social-screen' && !!document.getElementById('x-social-screen');
        state.hostMode = hostX ? 'x' : 'wechat';
        // 背后宿主页面保持点亮（半透明 backdrop 能看到它，不能熄掉）
        document.querySelectorAll('.screen').forEach((s) => {
            if (s.id !== state.hostScreenId) s.classList.remove('active');
        });
        if (hostX) {
            // X 页面：把 X 真页面直接搬进手机框，不强制切到微信
            const xs = document.getElementById('x-social-screen');
            hostXScreen();
            modal.classList.add('mp-host-x');
            modal.classList.toggle('mp-dark', !!xs && !xs.classList.contains('x-theme-light'));
            modal.classList.add('mp-hide-home');
        } else {
            modal.classList.remove('mp-host-x', 'mp-dark');
            moveScreensInto();
            // 手机框里直接亮微信首页（不走 switchScreen，避免历史栈/底栏副作用）
            const list = document.getElementById('chat-list-screen');
            if (list) {
                list.classList.add('active');
                try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* 渲染失败不影响弹出 */ }
            }
            try { applyMiniFit(); } catch (e) { /* 适配失败不影响弹出 */ }
        }
        state.open = true;
        if (fab) fab.style.display = 'none';
        applyCharmChoice(cfg().charm);

        // 背景遮罩同步直出：禁用过渡，无任何淡入动画
        modal.style.transition = 'none';
        modal.classList.add('mp-open');
        if (!hostX) modal.classList.remove('mp-hide-home');   // 微信每次都从列表页开始，底部横条在
        void modal.offsetWidth;
        modal.style.transition = '';
        // 海豹/小恶魔：从放大亮屏后的图标位置平滑长成手机框
        if (flip && rect && shell) {
            const fr = shell.getBoundingClientRect();
            if (fr.width > 0 && fr.height > 0) {
                const dx = (rect.left + rect.width / 2) - (fr.left + fr.width / 2);
                const dy = (rect.top + rect.height / 2) - (fr.top + fr.height / 2);
                const sx = Math.max(.08, rect.width / fr.width);
                const sy = Math.max(.08, rect.height / fr.height);
                shell.style.transition = 'none';
                shell.style.transform = `translate(${dx}px,${dy}px) scale(${sx},${sy})`;
                shell.style.opacity = '1';
                void shell.offsetWidth;
                shell.style.transition = 'transform .36s cubic-bezier(.2,.8,.25,1)';
                shell.style.transform = '';
                shell.style.opacity = '';
                if (state.flipTimer) clearTimeout(state.flipTimer);
                state.flipTimer = setTimeout(() => {
                    state.flipTimer = 0;
                    if (!state.open || !shell) return;
                    shell.style.transition = '';
                    shell.style.transform = '';
                    shell.style.opacity = '';
                }, 390);
            }
        }
    }

    function closeMini(animated) {
        if (!state.open || state.closing) return;
        state.closing = true;
        if (state.flipTimer) { clearTimeout(state.flipTimer); state.flipTimer = 0; }
        const finish = () => {
            modal.classList.remove('mp-open');
            clearMiniFit();
            if (state.hostMode === 'x') {
                restoreXScreen();
            } else {
                deactivateWechatScreens();
                moveScreensBack();
            }
            modal.classList.remove('mp-host-x', 'mp-dark');
            // 宿主页面回来（打开小手机前你在的那个 App 页面）
            const host = state.hostScreenId ? document.getElementById(state.hostScreenId) : null;
            if (host) host.classList.add('active');
            stopCharm();
            state.open = false;
            state.hostScreenId = null;
            state.hostMode = 'wechat';
            state.closing = false;
            // 熄屏：缩回悬浮球后屏幕渐暗（peek.css 各样式 .lit 的反向过渡）
            const peekEl = fab && fab.querySelector('.mie-peek-phone');
            if (peekEl) {
                peekEl.classList.remove('pop');
                peekEl.style.transformOrigin = '';
            }
            updateVisibility();
            if (peekEl && peekEl.classList.contains('lit')) {
                if (state.litOffTimer) clearTimeout(state.litOffTimer);
                state.litOffTimer = setTimeout(() => {
                    state.litOffTimer = 0;
                    const pe = fab && fab.querySelector('.mie-peek-phone');
                    if (pe && !state.open && !state.openingAnim) pe.classList.remove('lit');
                }, 200);
            }
        };
        if (animated && shell) {
            const rect = (state.fabRect && state.fabRect.width > 0)
                ? state.fabRect
                : (fab && fab.style.display !== 'none' ? fab.getBoundingClientRect() : null);
            if (rect) {
                const fr = shell.getBoundingClientRect();
                const dx = (rect.left + rect.width / 2) - (fr.left + fr.width / 2);
                const dy = (rect.top + rect.height / 2) - (fr.top + fr.height / 2);
                shell.style.transition = 'transform .32s cubic-bezier(.4,.1,.7,1),opacity .28s ease';
                shell.style.transform = `translate(${dx}px,${dy}px) scale(${Math.max(.08, rect.width / fr.width)},${Math.max(.08, rect.height / fr.height)})`;
                shell.style.opacity = '0';
                setTimeout(() => {
                    shell.style.transition = ''; shell.style.transform = ''; shell.style.opacity = '';
                    finish();
                }, 300);
                return;
            }
        }
        finish();
    }

    /* 无声复位：用户在手机框里点到了主 App 的导航（目标页在框外）→ 直接收起 */
    function restoreQuiet() {
        if (!state.open) return;
        modal.classList.remove('mp-open');
        clearMiniFit();
        if (state.hostMode === 'x') restoreXScreen(false);
        else moveScreensBack();
        modal.classList.remove('mp-host-x', 'mp-dark');
        stopCharm();
        state.open = false;
        state.hostScreenId = null;
        state.hostMode = 'wechat';
        updateVisibility();
    }

    /* ---------- ui.js switchScreen 挂钩 ---------- */
    function rehostActive(targetScreen) {
        if (!state.open || !targetScreen) return;
        if (frame && frame.contains(targetScreen)) {
            // 手机框内切屏：把背后的宿主页面重新点亮，别让它黑掉
            const host = state.hostScreenId ? document.getElementById(state.hostScreenId) : null;
            if (host && !frame.contains(host) && !host.classList.contains('active')) {
                host.classList.add('active');
            }
            // 框内切页时 switchScreen 会把全局底栏重新点亮（z-index 比手机框高，会浮到壳外面），压回去
            const nav = document.getElementById('global-bottom-nav');
            if (nav) nav.style.display = 'none';
            // 聊天页里收掉底部横条（它压在输入栏上）；列表页保留
            if (modal) modal.classList.toggle('mp-hide-home', targetScreen.id !== 'chat-list-screen');
            if (state.hostMode === 'wechat') { try { applyMiniFit(); } catch (e) { /* ignore */ } }
            return;
        }
        // 切到了框外的主 App 页面 → 小手机自动收起
        restoreQuiet();
    }

    /* ---------- 美化 App 设置组（个性化分组 · 自定义图标下方，默认折叠，点击展开） ---------- */
    function renderSettings(container) {
        if (!container || document.getElementById('miniphone-group')) return;
        injectStyle();
        const c = cfg();
        const group = document.createElement('div');
        group.id = 'miniphone-group';
        group.innerHTML = `
            <div class="kkt-item" id="miniphone-toggle-item" style="cursor:pointer;">
                <div class="kkt-item-content">
                    <div class="kkt-item-title">悬浮小手机</div>
                </div>
                <span class="kkt-arrow" id="miniphone-arrow" style="transition:transform .2s ease;">›</span>
            </div>
            <div id="miniphone-panel" style="display:none;">
                <div class="kkt-item">
                    <div class="kkt-item-content">
                        <div class="kkt-item-title">开启悬浮小手机</div>
                    </div>
                    <div class="kkt-item-control"><label class="kkt-switch"><input type="checkbox" id="miniphone-enabled"><span class="kkt-slider"></span></label></div>
                </div>
                <div class="kkt-item">
                    <div class="kkt-item-content" style="flex:1;">
                        <div class="kkt-item-title">悬浮图标样式</div>
                        <div class="mp-style-row">
                            <button type="button" class="mp-style-btn" data-style="emu"><span class="mp-style-phone">${fabPhoneHTML('emu')}</span><span>经典手机</span></button>
                            <button type="button" class="mp-style-btn" data-style="ape"><span class="mp-style-phone">${fabPhoneHTML('ape')}</span><span>灵动岛 iPhone</span></button>
                            <button type="button" class="mp-style-btn" data-style="kang"><span class="mp-style-phone">${fabPhoneHTML('kang')}</span><span>霓虹渐变手机</span></button>
                            <button type="button" class="mp-style-btn" data-style="seal"><span class="mp-style-phone">${fabPhoneHTML('seal')}</span><span>白色海豹</span></button>
                            <button type="button" class="mp-style-btn" data-style="demon"><span class="mp-style-phone">${fabPhoneHTML('demon')}</span><span>暗夜小恶魔</span></button>
                        </div>
                    </div>
                </div>
                <div class="kkt-item">
                    <div class="kkt-item-content" style="flex:1;">
                        <div class="kkt-item-title">手机壳样式</div>
                        <div class="mp-case-row">
                            <button type="button" class="mp-case-btn" data-case="classic"><span class="mp-case-thumb">${caseThumbClassic()}</span><span>经典白色</span></button>
                            <button type="button" class="mp-case-btn" data-case="seal"><span class="mp-case-thumb">${fabPhoneHTML('seal')}</span><span>白色海豹</span></button>
                        </div>
                    </div>
                </div>
                <div class="kkt-item">
                    <div class="kkt-item-content" style="flex:1;">
                        <div class="kkt-item-title">手机挂件</div>
                        <div class="mp-charm-row">
                            <button type="button" class="mp-charm-btn" data-charm="seal">
                                <span class="mp-charm-thumb"><svg viewBox="0 0 48 48" aria-hidden="true">
                                    <ellipse cx="9" cy="28" rx="4" ry="7" transform="rotate(-28 9 28)" fill="#efe1cc"/>
                                    <ellipse cx="39" cy="28" rx="4" ry="7" transform="rotate(28 39 28)" fill="#efe1cc"/>
                                    <ellipse cx="24" cy="26" rx="14.5" ry="15.5" fill="#f6ecde" stroke="#e2d2ba" stroke-width="1"/>
                                    <ellipse cx="16.8" cy="21.5" rx="1.9" ry="2.25" fill="#3a2b24"/>
                                    <ellipse cx="31.2" cy="21.5" rx="1.9" ry="2.25" fill="#3a2b24"/>
                                    <circle cx="17.5" cy="20.7" r=".6" fill="#fff"/><circle cx="31.9" cy="20.7" r=".6" fill="#fff"/>
                                    <ellipse cx="20.8" cy="26.5" rx="3.3" ry="2.4" fill="#dfe0e7"/>
                                    <ellipse cx="27.2" cy="26.5" rx="3.3" ry="2.4" fill="#dfe0e7"/>
                                    <ellipse cx="24" cy="24.7" rx="2" ry="1.45" fill="#4c3329"/>
                                    <ellipse cx="19.6" cy="41" rx="4.6" ry="3.4" fill="#f3e6d3"/>
                                    <ellipse cx="28.4" cy="41" rx="4.6" ry="3.4" fill="#f3e6d3"/>
                                </svg></span>
                                <span>白色海豹</span>
                            </button>
                            <button type="button" class="mp-charm-btn" data-charm="guitar">
                                <span class="mp-charm-thumb"><svg viewBox="0 0 48 48" aria-hidden="true">
                                    <circle cx="24" cy="4.6" r="2.6" fill="none" stroke="#16171c" stroke-width="1.3"/>
                                    <g transform="rotate(16 24 26)">
                                        <rect x="22.5" y="5.5" width="3" height="20" rx="1" fill="#2a1d16"/>
                                        <rect x="20" y="4" width="8" height="7.5" rx="2.4" fill="#12141b" stroke="#d9b573" stroke-width=".55"/>
                                        <circle cx="24" cy="7.7" r="1.4" fill="none" stroke="#d9b573" stroke-width=".55"/>
                                        <path d="M19.4 26.5 C13.8 29 12.6 35 15.4 39.3 C18.6 44 29.4 44 32.6 39.3 C35.4 35 34.2 29 28.6 26.5 Z" fill="#0c0d12" stroke="#ece4cf" stroke-width=".9"/>
                                        <circle cx="24" cy="35.2" r="3.6" fill="#1b100c" stroke="#dcb976" stroke-width="1"/>
                                        <rect x="19.4" y="40.4" width="9.2" height="2.6" rx="1.1" fill="#2b1b14"/>
                                        <circle cx="24" cy="17.2" r=".7" fill="#dcb976"/>
                                    </g>
                                </svg></span>
                                <span>灵蛇黑武士</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>`;
        container.appendChild(group);

        // 折叠交互：点击标题展开/收起（默认收起），箭头随展开旋转 90°
        const panel = group.querySelector('#miniphone-panel');
        const arrow = group.querySelector('#miniphone-arrow');
        const toggleItem = group.querySelector('#miniphone-toggle-item');
        let expanded = false;
        toggleItem.addEventListener('click', () => {
            expanded = !expanded;
            panel.style.display = expanded ? '' : 'none';
            toggleItem.style.borderBottom = expanded ? '' : 'none';
            arrow.style.transform = expanded ? 'rotate(90deg)' : '';
        });
        toggleItem.style.borderBottom = 'none';

        const sw = group.querySelector('#miniphone-enabled');
        sw.checked = c.enabled === true;
        sw.addEventListener('change', () => {
            saveCfg({ enabled: sw.checked });
            ensureFab();
            updateVisibility();
            if (typeof showToast === 'function') showToast(sw.checked ? '悬浮小手机已开启' : '悬浮小手机已关闭');
        });
        group.querySelectorAll('.mp-style-btn').forEach((btn) => {
            btn.classList.toggle('on', normStyle(c.style) === btn.dataset.style);
            btn.addEventListener('click', () => {
                saveCfg({ style: btn.dataset.style });
                group.querySelectorAll('.mp-style-btn').forEach((b) => b.classList.toggle('on', b === btn));
                applyFabStyle();
                if (typeof showToast === 'function') showToast('悬浮图标样式已切换');
            });
        });
        group.querySelectorAll('.mp-case-btn').forEach((btn) => {
            btn.classList.toggle('on', normCase(c.caseSkin) === btn.dataset.case);
            btn.addEventListener('click', () => {
                saveCfg({ caseSkin: btn.dataset.case });
                group.querySelectorAll('.mp-case-btn').forEach((b) => b.classList.toggle('on', b === btn));
                applyCaseSkin(btn.dataset.case);
                if (typeof showToast === 'function') showToast('手机壳样式已切换');
            });
        });
        group.querySelectorAll('.mp-charm-btn').forEach((btn) => {
            btn.classList.toggle('on', normCharm(c.charm) === btn.dataset.charm);
            btn.addEventListener('click', () => {
                saveCfg({ charm: btn.dataset.charm });
                group.querySelectorAll('.mp-charm-btn').forEach((b) => b.classList.toggle('on', b === btn));
                try { applyCharmChoice(btn.dataset.charm); } catch (e) { /* 挂件未初始化时下次弹出自动生效 */ }
                if (typeof showToast === 'function') showToast('手机挂件已切换');
            });
        });
    }

    /* ---------- 启动 ---------- */
    function boot() {
        ensureFab();
        updateVisibility();
        // 页面切换探测：悬浮球在微信页面藏、其他页面现
        setInterval(updateVisibility, 400);
        document.addEventListener('click', () => setTimeout(updateVisibility, 60), true);
        window.addEventListener('resize', () => {
            if (state.open && state.hostMode === 'wechat') {
                try { applyMiniFit(); } catch (e) { /* ignore */ }
            }
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    window.MiniPhone = { renderSettings, rehostActive, updateVisibility, refreshFit: applyMiniFit, cfg, saveCfg };
})();
