/* ============================================================
   悬浮小手机（mini_phone）：悬浮小手机图标 → 点按弹出手机框，
   框里就是微信 App 的真页面（DOM 原样搬进去，同一个路口的另一扇门，
   数据/功能/消息完全同步）。
   - 仅 phone 模式（db.uiMode==='mie'）显示；微信 App 自己的页面不显示
   - 按住拖动挪位置，松手即落位；快速点按（没拖动）展开
   - 展开动画：从悬浮球位置放大成手机框；点框底横条（Home Indicator）收回
   - 设置入口：美化 App「个性化」分组内、自定义图标下方的折叠项（默认收起，点开有开关 + 五种图标样式：经典手机/灵动岛 iPhone/霓虹渐变手机/白色海豹/暗夜小恶魔 + 手机壳样式：经典白色/白色海豹/暗夜小恶魔/小怪/蝴蝶结）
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
    function normStyle(s) { s = STYLE_ALIAS[s] || s; return (s === 'emu' || s === 'ape' || s === 'kang' || s === 'seal' || s === 'demon') ? s : 'emu'; }
    /* 展开后的大手机壳样式：默认经典白色 / 海豹 / 暗夜小恶魔 / 小怪 / 蝴蝶结 */
    function normCase(v) { return v === 'seal2' ? 'seal' : ((v === 'seal' || v === 'demon' || v === 'xiaoguai' || v === 'bow') ? v : 'classic'); }
    function applyCaseSkin(skin) {
        if (!modal || !shell) return;
        const kind = normCase(skin || cfg().caseSkin);
        const seal = kind === 'seal';
        const demon = kind === 'demon';
        const xg = kind === 'xiaoguai';
        const bow = kind === 'bow';
        modal.classList.toggle('mp-case-seal', seal);
        modal.classList.toggle('mp-case-demon', demon);
        modal.classList.toggle('mp-case-xiaoguai', xg);
        shell.classList.toggle('mp-case-seal', seal);
        shell.classList.toggle('mp-case-demon', demon);
        shell.classList.toggle('mp-case-xiaoguai', xg);
        modal.classList.toggle('mp-case-bow', bow);
        shell.classList.toggle('mp-case-bow', bow);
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

    /* 设置页「仓鼠」手机壳缩略图：白壳 + 仓鼠头（蜜桃补丁、黑豆眼、粉鼻子、粉星星发夹，纯静态小图） */
    function caseThumbBow() {
        return '<svg class="mp-case-thumb-bow" viewBox="0 0 64 112" width="33" height="58" aria-hidden="true">' +
            '<defs><linearGradient id="mpbt-p" x1="0" y1="0" x2=".8" y2="1">' +
            '<stop offset="0" stop-color="#ffe4bf"/><stop offset=".55" stop-color="#fdd1a0"/><stop offset="1" stop-color="#f2b27c"/></linearGradient></defs>' +
            '<rect x="5" y="21" width="55" height="87" rx="15.5" fill="#e5d6c8"/>' +
            '<rect x="4" y="13.5" width="56" height="91.5" rx="16.5" fill="#fbf8f4" stroke="#dccabb" stroke-width="1.6"/>' +
            '<ellipse cx="10.6" cy="16.4" rx="6.6" ry="5" transform="rotate(-25 10.6 16.4)" fill="#fdd3a2" stroke="#e3ac7b" stroke-width=".8"/>' +
            '<ellipse cx="54" cy="14.6" rx="6.6" ry="5.2" transform="rotate(25 54 14.6)" fill="#fdd3a2" stroke="#e3ac7b" stroke-width=".8"/>' +
            '<path d="M 8 18 C 13 13 21 10 29 9.6 C 26.5 13.8 22 18.2 17.2 20.4 C 13.6 20.8 10.4 20.2 8 18.8 Z" fill="url(#mpbt-p)" stroke="#e3ac7b" stroke-width=".7"/>' +
            '<path d="M 56 16.4 C 51 11.8 43 9.2 35 8.9 C 37.6 13.2 42.2 17.6 47 19.8 C 50.6 20.4 53.6 19.8 56 18.4 Z" fill="url(#mpbt-p)" stroke="#e3ac7b" stroke-width=".7"/>' +
            '<ellipse cx="23" cy="20.8" rx="2.5" ry="1.95" transform="rotate(-40 23 20.8)" fill="#2a2325"/>' +
            '<ellipse cx="42.4" cy="19.6" rx="2.45" ry="1.9" transform="rotate(40 42.4 19.6)" fill="#2a2325"/>' +
            '<ellipse cx="32.6" cy="20.6" rx="2" ry="1.55" fill="#fbaaad"/>' +
            '<path d="M 31.6 21.8 L 33.6 21.8 L 33.7 24.2 C 34.6 25 35.6 26 35.7 27.2 C 35.8 28.1 35 28.6 34.2 28.2 C 33.6 27.8 33.2 26.8 32.6 25.6 C 32 26.8 31.6 27.8 31 28.2 C 30.2 28.6 29.4 28.1 29.5 27.2 C 29.6 26 30.6 25 31.5 24.2 Z" fill="#fbaaad"/>' +
            '<polygon points="48.2,12.4 49.6,15.6 53.1,15.7 50.4,17.9 51.4,21.3 48.2,19.4 45,21.3 46,17.9 43.3,15.7 46.8,15.6" fill="#fbaaad" stroke="#e58b97" stroke-width=".6"/>' +
            '<rect x="10" y="29.5" width="44" height="74.5" rx="11" fill="#0a0c10"/>' +
            '<rect x="21.5" y="32.5" width="21" height="4" rx="2" fill="#05070c"/>' +
            '<rect x="12.4" y="31.8" width="39.2" height="69.8" rx="8.9" fill="none" stroke="#fff" stroke-width="1.1" opacity=".5"/>' +
            '</svg>';
    }
    function caseThumbXiaoguai() {
        return '<svg class="mp-case-thumb-xg" viewBox="-40 -8 420 706" width="35" height="58" aria-hidden="true"><g transform="translate(-16.88 4.77) scale(1.0973 1.0468) translate(170 360) scale(0.945) translate(-170 -360)"><ellipse cx="12" cy="330" rx="18" ry="16" fill="#f4f6f8" stroke="#d3d9df" stroke-width="3"/><ellipse cx="332" cy="326" rx="17" ry="20" fill="#f4f6f8" stroke="#d3d9df" stroke-width="3"/><ellipse cx="99" cy="636" rx="34" ry="21.5" fill="#14206e"/><ellipse cx="241" cy="639" rx="32" ry="21" fill="#79db1e"/><path d="M 170 34.5 C 143 34.5 118 37.5 104 43 C 95 37 77 22 62 11 Q 52 -2 44 12 L 35 55 Q 32 71 43 78 C 23 89 9 108 9 136 C 9 152 14 168 19 184 L 19 590 C 19 624 44 646 84 646 L 256 646 C 296 646 321 624 321 590 L 321 184 C 321 168 326 152 331 136 C 331 108 317 89 297 78 Q 308 71 305 55 L 296 12 Q 288 -2 278 11 C 263 22 245 37 236 43 C 222 37.5 197 34.5 170 34.5 Z" fill="#ffffff" stroke="#d7dde3" stroke-width="3"/><path d="M 48.92 15.3 Q 50.25 8.94 55.42 12.88 L 85.75 35.99 Q 90.92 39.93 84.99 42.6 L 44.79 60.71 Q 38.86 63.38 40.19 57.02 Z" fill="#14206e"/><path d="M 291.08 15.3 Q 289.75 8.94 284.58 12.88 L 254.25 35.99 Q 249.08 39.93 255.01 42.6 L 295.21 60.71 Q 301.14 63.38 299.81 57.02 Z" fill="#79db1e"/><ellipse cx="110" cy="67.5" rx="38" ry="22" transform="rotate(-9 110 67.5)" fill="#fcdc10"/><ellipse cx="124" cy="62.2" rx="9" ry="11.5" fill="#17130f"/><ellipse cx="213.2" cy="62.2" rx="8.4" ry="11.5" fill="#17130f"/><path d="M 160 68 L 178 68 L 169 78 Z" fill="#cb151c"/><g fill="none" stroke="#1a1512" stroke-width="6" stroke-linecap="round"><path d="M 80 73 Q 66 71 52 75"/><path d="M 81 81 Q 67 80 52 88"/><path d="M 82 91 Q 69 93 58 101"/><path d="M 260 73 Q 274 71 288 75"/><path d="M 259 81 Q 273 80 288 88"/><path d="M 258 91 Q 271 93 282 102"/></g><g fill="none" stroke="#79db1e" stroke-width="16" stroke-linecap="round"><path d="M -4 262 L -3 274"/><path d="M 7 260 L 7 274"/><path d="M 18 261 L 17 274"/><path d="M 8 284 L 12 318"/></g><ellipse cx="7" cy="277" rx="16" ry="9" fill="#79db1e"/><ellipse cx="334" cy="272" rx="14" ry="16" fill="#14206e"/><path d="M 332 286 L 328 315" fill="none" stroke="#14206e" stroke-width="16" stroke-linecap="round"/><rect x="46" y="114" width="248" height="492" rx="44" fill="#080c15"/></g></svg>';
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
        /* 手机挂件画起来很重：等手机框展开完再把挂件显示出来，避免打开瞬间卡住 */
        #miniphone-modal:not(.mp-decor) .mp-charm{visibility:hidden;}
        /* 触屏设备关掉全屏毛玻璃，改成纯半透明遮罩，避免打开小手机时整页重绘卡顿 */
        @media (pointer: coarse){
            #miniphone-modal{-webkit-backdrop-filter:none;backdrop-filter:none;background:rgba(12,12,20,.5);}
        }
        #miniphone-fab:active{transform:scale(.92);}
        #miniphone-fab.mp-dragging{transition:none;transform:scale(1.12);}
        #miniphone-modal{position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;
            --mp-phone-w:min(76vw,350px);--mp-phone-h:min(72dvh,650px);
            /* 经典壳缩短到和海豹屏幕同高（同顶部、同底部） */
            --mp-classic-h:min(calc(136.27vw + 18px), 600.9px);
            /* 经典壳下移、海豹壳上移，让两种壳的屏幕顶部落在同一高度 */
            --mp-screen-shift:calc(min(18dvh,162.5px) - min(27.255vw,116.59px) - 4.5px);
            --mp-classic-shift:calc(min(13.627vw,58.3px) - var(--mp-screen-shift));
            background:rgba(12,12,20,.42);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);
            opacity:0;pointer-events:none;transition:opacity .28s ease;}
        #miniphone-modal.mp-open{opacity:1;pointer-events:auto;}
        /* 白色手机壳：外壳层（带音量键/电源键）+ 内屏框；FLIP 动画作用于壳层 */
        .mp-shell{position:relative;will-change:transform;top:var(--mp-classic-shift);}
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
        /* 小挂件：3D 建模小海豹 / 灵蛇黑武士吉他 / 小猫叠叠乐 / 一二小熊 / 海豹饼干；都可用手拖动，松手弹性回弹（JS 物理模拟）
           吉他静止时只用一个黑色小圆环直接扣在挂绳孔边，按住拖动才从环里拉出一条细黑绳 */
        .mp-charm{position:absolute;right:-33.5px;top:calc(12% + 7.9px);width:54px;z-index:2;
            overflow:visible;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;}
        .mp-charm[hidden]{display:none;}
        #mp-chain-rig{filter:drop-shadow(0 1px 2px rgba(0,0,0,.12));}
        #mp-ct-chain-rig{filter:drop-shadow(0 1px 1.2px rgba(60,36,16,.28));}
        #mp-yr-chain-rig{filter:drop-shadow(0 1px 1.2px rgba(60,36,16,.28));}
        #mp-seal-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 3px rgba(0,0,0,.16));}
        #mpg-guitar-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 2.6px rgba(0,0,0,.17));}
        #mp-ct-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 3px rgba(70,42,20,.22));}
        #mp-yr-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 3px rgba(58,36,24,.2));}
        #mp-ck-chain-rig{filter:drop-shadow(0 1px 1.2px rgba(80,44,14,.3));}
        #mp-ck-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 3px rgba(60,32,8,.25));}
        #mpg-ring-rig{filter:drop-shadow(0 1px 1.2px rgba(0,0,0,.24));}
        .mp-charm.mp-dragging #mp-seal-rig,
        .mp-charm.mp-dragging #mpg-guitar-rig,
        .mp-charm.mp-dragging #mp-yr-rig{cursor:grabbing;}
        .mp-charm.mp-dragging #mp-ck-rig{cursor:grabbing;}
        .mp-charm.mp-dragging #mp-ct-rig{cursor:grabbing;}
        #mp-gl-chain-rig{filter:drop-shadow(0 1px .9px rgba(40,50,80,.14));}
        #mp-gl-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 3px rgba(18,22,48,.28));}
        .mp-charm.mp-dragging #mp-gl-rig{cursor:grabbing;}
        #mp-fh-chain-rig{filter:drop-shadow(0 1px .8px rgba(60,40,20,.16));}
        #mp-fh-rig{pointer-events:visiblePainted;cursor:grab;touch-action:none;
            filter:drop-shadow(0 2px 3px rgba(18,22,48,.26));}
        .mp-charm.mp-dragging #mp-fh-rig{cursor:grabbing;}
        /* 闲置微风轻摆：停稳不拖动时，所有挂件绕顶部挂点极慢小幅度荡动（从静止起、回静止收），珠链/圆环晚半拍跟着轻摆 */
        @keyframes mpBreezeBody {
            0%, 100% { transform: translate(24px, 5.4px) rotate(0deg) translate(-24px, -5.4px); }
            25% { transform: translate(24px, 5.4px) rotate(-1.4deg) translate(-24px, -5.4px); }
            75% { transform: translate(24px, 5.4px) rotate(1.4deg) translate(-24px, -5.4px); }
        }
        @keyframes mpBreezeChain {
            0%, 100% { transform: translate(24px, 5.4px) rotate(0deg) translate(-24px, -5.4px); }
            22% { transform: translate(24px, 5.4px) rotate(-1.7deg) translate(-24px, -5.4px); }
            78% { transform: translate(24px, 5.4px) rotate(1.7deg) translate(-24px, -5.4px); }
        }
        .mp-charm.mp-idle #mp-seal-rig{animation: mpBreezeBody 4.4s cubic-bezier(.45,0,.55,1) infinite;}
        .mp-charm.mp-idle #mpg-guitar-rig{animation: mpBreezeBody 4.9s cubic-bezier(.45,0,.55,1) infinite;}
        .mp-charm.mp-idle #mp-ct-rig{animation: mpBreezeBody 4.1s cubic-bezier(.45,0,.55,1) infinite;}
        .mp-charm.mp-idle #mp-yr-rig{animation: mpBreezeBody 4.5s cubic-bezier(.45,0,.55,1) infinite;}
        .mp-charm.mp-idle #mp-ck-rig{animation: mpBreezeBody 4.0s cubic-bezier(.45,0,.55,1) infinite;}
        .mp-charm.mp-idle #mp-gl-rig{animation: mpBreezeBody 4.6s cubic-bezier(.45,0,.55,1) infinite;}
        .mp-charm.mp-idle #mp-fh-rig{animation: mpBreezeBody 4.8s cubic-bezier(.45,0,.55,1) infinite;}
        .mp-charm.mp-idle #mp-chain-rig{animation: mpBreezeChain 4.4s cubic-bezier(.45,0,.55,1) .32s infinite;}
        .mp-charm.mp-idle #mp-ct-chain-rig{animation: mpBreezeChain 4.1s cubic-bezier(.45,0,.55,1) .32s infinite;}
        .mp-charm.mp-idle #mp-yr-chain-rig{animation: mpBreezeChain 4.5s cubic-bezier(.45,0,.55,1) .32s infinite;}
        .mp-charm.mp-idle #mp-ck-chain-rig{animation: mpBreezeChain 4.0s cubic-bezier(.45,0,.55,1) .32s infinite;}
        .mp-charm.mp-idle #mp-gl-chain-rig{animation: mpBreezeChain 4.6s cubic-bezier(.45,0,.55,1) .32s infinite;}
        .mp-charm.mp-idle #mp-fh-chain-rig{animation: mpBreezeChain 4.8s cubic-bezier(.45,0,.55,1) .32s infinite;}
        /* 实白手机壳：白色机身 → 黑色屏幕包边 → 纯白屏 */
        .mp-frame{width:var(--mp-phone-w);height:var(--mp-classic-h);border-radius:56px;overflow:hidden;
            background:#0b0b0c;border:9px solid #fefdfb;padding:3.5px;box-sizing:border-box;
            box-shadow:0 18px 50px rgba(0,0,0,.22),0 2px 8px rgba(0,0,0,.1),
                inset 0 0 0 1px rgba(0,0,0,.06);
            display:flex;flex-direction:column;position:relative;z-index:1;}
        /* 状态栏悬浮在页面上方：透明底，刘海区与页面颜色自然融合 */
        .mp-statusbar{position:absolute;top:0;left:0;right:0;height:34px;z-index:60;
            display:flex;align-items:center;justify-content:space-between;
            padding:0 20px 0 14px;pointer-events:none;}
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
        /* ===== 大手机壳样式：海豹 / 暗夜小恶魔 ===== */
        .mp-case-art{display:none;position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:0;
            filter:drop-shadow(0 16px 30px rgba(22,48,74,.26));}
        .mp-case-art-demon{filter:drop-shadow(0 16px 30px rgba(16,8,24,.45));}
        /* 小恶魔专属：屏幕/手机框外沿的一圈动物绒毛（叠在 .mp-frame 之上，不挡屏幕内容） */
        .mp-case-fur{display:none;position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:1;}
        /* 小恶魔底图/叠层是 340×700（比壳身向下多 40 的透明毛尖余量）：按宽度等比、顶部对齐，多出的毛尖自然垂在壳身下方 */
        .mp-shell.mp-case-demon .mp-case-art-demon,
        .mp-shell.mp-case-demon .mp-case-fur{height:auto;bottom:auto;aspect-ratio:340/700;}
        /* 小恶魔专属：屏幕外圈细黑边，叠在毛边之上，做出真实 iPhone 黑边框的层次 */
        .mp-demon-bezel{display:none;position:absolute;left:50%;top:18.8%;transform:translateX(-50%);
            width:calc(var(--mp-phone-w) - 18px);height:78%;box-sizing:border-box;border-radius:46px;
            border:5px solid #050506;pointer-events:none;z-index:2;
            box-shadow:0 0 0 .6px rgba(0,0,0,.8),inset 0 0 0 .7px rgba(255,255,255,.13),inset 0 0 4px rgba(0,0,0,.55);}
        .mp-shell.mp-case-seal,
        .mp-shell.mp-case-demon{width:min(90vw,385px);aspect-ratio:340/660;top:calc(0px - var(--mp-screen-shift));}
        .mp-shell.mp-case-seal .mp-case-art-seal,
        .mp-shell.mp-case-demon .mp-case-art-demon{display:block;}
        .mp-shell.mp-case-demon .mp-case-fur,
        .mp-shell.mp-case-demon .mp-demon-bezel{display:block;}
        /* 异形壳保持原图 340:660 比例；屏幕宽度、高度和上下位置两种壳完全一致 */
        .mp-shell.mp-case-seal .mp-frame,
        .mp-shell.mp-case-demon .mp-frame{position:absolute;left:50%;top:18.8%;transform:translateX(-50%);
            width:calc(var(--mp-phone-w) - 18px);height:78%;
            border:0;padding:3.5px;border-radius:46px;background:#080c15;box-shadow:none;z-index:1;}
        .mp-shell.mp-case-seal .mp-screen-host,
        .mp-shell.mp-case-demon .mp-screen-host{border-radius:43px;}
        .mp-shell.mp-case-seal .mp-sbtn,
        .mp-shell.mp-case-demon .mp-sbtn{display:none;}
        .mp-shell.mp-case-seal .mp-grommet,
        .mp-shell.mp-case-demon .mp-grommet{right:28px;top:19%;width:20px;height:20px;background:#fefefe;}
        .mp-shell.mp-case-seal .mp-grommet::after,
        .mp-shell.mp-case-demon .mp-grommet::after{left:12px;width:5px;height:5px;}
        .mp-shell.mp-case-seal .mp-charm,
        .mp-shell.mp-case-demon .mp-charm{right:4.5px;top:calc(19% + 4px);}
        .mp-shell.mp-case-demon .mp-grommet{background:#3d344d;box-shadow:inset 0 0 0 1.4px #827199;}
        .mp-shell.mp-case-demon .mp-grommet::after{background:#0b0811;}
        /* ===== 小怪壳（图图家白猫大头）：屏幕定位沿用海豹壳那套，这里补齐自己的选择器 =====
           小怪的画布故意比壳身大一圈（viewBox -40 -8 420 706）：手和脚探出壳外，按比例放大画布避免被投影裁掉 */
        .mp-shell.mp-case-xiaoguai{width:min(90vw,385px);aspect-ratio:340/660;top:calc(0px - var(--mp-screen-shift));}
        .mp-shell.mp-case-xiaoguai .mp-case-art-xiaoguai{display:block;left:-11.76%;top:-1.21%;right:auto;bottom:auto;width:123.53%;height:106.97%;}
        .mp-shell.mp-case-xiaoguai .mp-frame{position:absolute;left:50%;top:18.8%;transform:translateX(-50%);
            width:calc(var(--mp-phone-w) - 18px);height:78%;
            border:0;padding:3.5px;border-radius:46px;background:#080c15;box-shadow:none;z-index:1;}
        .mp-shell.mp-case-xiaoguai .mp-screen-host{border-radius:43px;}
        .mp-shell.mp-case-xiaoguai .mp-sbtn{display:none;}
        .mp-shell.mp-case-xiaoguai .mp-grommet{right:28px;top:19%;width:20px;height:20px;background:#fefefe;}
        .mp-shell.mp-case-xiaoguai .mp-grommet::after{left:12px;width:5px;height:5px;}
        .mp-shell.mp-case-xiaoguai .mp-charm{right:4.5px;top:calc(19% + 4px);}
        /* ===== 仓鼠手机壳（白硅胶全包壳 + 壳顶蜜桃色补丁仓鼠头 + 粉星星发夹）：屏幕定位沿用海豹/小怪那套 ===== */
        .mp-shell.mp-case-bow{width:min(90vw,385px);aspect-ratio:340/660;top:calc(0px - var(--mp-screen-shift));}
        .mp-shell.mp-case-bow .mp-case-art-bow{display:block;z-index:2;filter:drop-shadow(0 10px 18px rgba(80,54,34,.2));}
        .mp-shell.mp-case-bow .mp-frame{position:absolute;left:50%;top:18.8%;transform:translateX(-50%);
            width:calc(var(--mp-phone-w) - 18px);height:78%;
            border:0;padding:3.5px;border-radius:46px;background:#080c15;box-shadow:none;z-index:1;}
        .mp-shell.mp-case-bow .mp-screen-host{border-radius:43px;}
        .mp-shell.mp-case-bow .mp-sbtn{display:none;}
        .mp-shell.mp-case-bow .mp-grommet{right:28px;top:19%;width:20px;height:20px;background:#fefefe;z-index:3;}
        .mp-shell.mp-case-bow .mp-grommet::after{left:12px;width:5px;height:5px;}
        .mp-shell.mp-case-bow .mp-charm{right:4.5px;top:calc(19% + 4px);z-index:3;}
        .mp-case-row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:10px 15px 4px;}
        .mp-case-btn{border:2px solid #e5e5ea;border-radius:14px;background:#fff;padding:8px 6px 8px;min-width:0;
            display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;font-size:calc(11px * var(--app-font-scale, 1));color:#666;
            text-align:center;line-height:1.25;}
        .mp-case-btn.on{border-color:#3478f6;background:#eef4ff;color:#3478f6;}
        .mp-case-thumb{height:58px;display:flex;align-items:center;justify-content:center;}
        .mp-case-thumb .mie-peek-phone{--pp-h:52px;}
        .mp-case-thumb .mie-peek-phone.mie-st-seal,
        .mp-case-thumb .mie-peek-phone.mie-st-demon{--pp-h:56px;}
        .mp-style-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:10px 15px;}
        .mp-style-phone{display:flex;align-items:center;justify-content:center;height:48px;}
        .mp-style-btn{border:2px solid #e5e5ea;border-radius:14px;background:#fff;padding:10px 4px 7px;min-width:0;
            display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;font-size:calc(11px * var(--app-font-scale, 1));color:#666;
            text-align:center;line-height:1.25;}
        .mp-style-btn .mie-peek-phone{--pp-h:40px;}
        .mp-style-btn .mie-peek-phone.mie-st-seal,
        .mp-style-btn .mie-peek-phone.mie-st-demon{--pp-h:44px;}
        .mp-style-btn.on{border-color:#3478f6;background:#eef4ff;color:#3478f6;}
        .mp-charm-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px 15px 4px;}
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
    let fab = null, preloadTimer = 0;
    function preloadModalSoon() {
        if (modal || preloadTimer || !isEnabled()) return;
        preloadTimer = setTimeout(() => {
            preloadTimer = 0;
            if (modal || !isEnabled()) return;
            try { ensureModal(); applyCaseSkin(); } catch (e) { /* 预加载失败就等点击时再建 */ }
        }, 450);
    }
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
        if (show) preloadModalSoon();
    }

    /* ---------- 手机框 ---------- */
    const state = { open: false, hostScreenId: null, hostMode: 'wechat', xScreen: null, xParent: null, xNext: null, closing: false, opening: false, openingAnim: false, popTimer: 0, openTimer: 0, flipTimer: 0, litOffTimer: 0, decorTimer: 0, fabRect: null };
    let modal = null, shell = null, frame = null, screenHost = null, timeEl = null, timeTimer = null;
    /* 挂件物理引擎（1:1 复刻 React Bits Lanyard 的 XPBD 绳链 + 刚体 pin 抓取手感）：按住挂件可拖到任意位置，松手弹性回弹 */
    let charmSvg = null, charmRig = null, charmChainEls = [];
    let charmCordEl = null, charmCordHlEl = null;
    let charmKind = 'seal', charmEls = null;
    let charmNodes = [], charmBody = null, charmLenPrev = [0, 0, 0, 0], charmImpulse = [0, 0, 0, 0], charmCurve = [], charmCurveLen = 0, charmBounds = null;
    let charmRaf = 0, charmLastT = 0, charmAcc = 0, charmDrag = null, charmQuiet = 0;
    let charmViews = null, charmYaw = 0, charmYawVel = 0, charmYawTarget = 0, charmFlipStage = 0;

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
                <svg class="mp-case-art mp-case-art-seal" viewBox="0 0 340 660" preserveAspectRatio="none" aria-hidden="true">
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
                <!-- 大手机壳：小怪（白色猫形厚壳，默认隐藏，切到小怪壳样式时显示并接管 .mp-frame 的定位） -->
<svg class="mp-case-art mp-case-art-xiaoguai" viewBox="-40 -8 420 706" preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                        <linearGradient id="mpxg-body" gradientUnits="userSpaceOnUse" x1="60" y1="30" x2="290" y2="650">
                            <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#ffffff"/>
                            <stop offset=".86" stop-color="#fdfdfe"/><stop offset="1" stop-color="#f6f8fa"/>
                        </linearGradient>
                        <linearGradient id="mpxg-edge" gradientUnits="userSpaceOnUse" x1="0" y1="10" x2="0" y2="650">
                            <stop offset="0" stop-color="#eef2f5"/><stop offset=".45" stop-color="#d7dde3"/><stop offset="1" stop-color="#b8c1ca"/>
                        </linearGradient>
                        <linearGradient id="mpxg-navy" gradientUnits="userSpaceOnUse" x1="44" y1="56" x2="92" y2="16">
                            <stop offset="0" stop-color="#0c1456"/><stop offset=".5" stop-color="#141d6e"/><stop offset="1" stop-color="#2a36a2"/>
                        </linearGradient>
                        <linearGradient id="mpxg-lime" gradientUnits="userSpaceOnUse" x1="252" y1="14" x2="298" y2="66">
                            <stop offset="0" stop-color="#a9f050"/><stop offset=".5" stop-color="#7bdc20"/><stop offset="1" stop-color="#4fbb09"/>
                        </linearGradient>
                        <linearGradient id="mpxg-arml" gradientUnits="userSpaceOnUse" x1="-17" y1="255" x2="16" y2="324">
                            <stop offset="0" stop-color="#a6ec46"/><stop offset=".45" stop-color="#7cdd20"/><stop offset="1" stop-color="#5ac60f"/>
                        </linearGradient>
                        <linearGradient id="mpxg-armr" gradientUnits="userSpaceOnUse" x1="324" y1="252" x2="354" y2="322">
                            <stop offset="0" stop-color="#2a349e"/><stop offset=".5" stop-color="#141d6e"/><stop offset="1" stop-color="#080e50"/>
                        </linearGradient>
                        <linearGradient id="mpxg-footN" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stop-color="#1a2680"/><stop offset="1" stop-color="#0a1050"/>
                        </linearGradient>
                        <linearGradient id="mpxg-footL" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stop-color="#8ee232"/><stop offset="1" stop-color="#5cc410"/>
                        </linearGradient>
                        <radialGradient id="mpxg-knob" cx=".36" cy=".28" r=".82">
                            <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f6f8fa"/><stop offset="1" stop-color="#dce2e8"/>
                        </radialGradient>
                        <linearGradient id="mpxg-yellow" gradientUnits="userSpaceOnUse" x1="78" y1="50" x2="144" y2="86">
                            <stop offset="0" stop-color="#ffe92e"/><stop offset=".5" stop-color="#fcdc10"/><stop offset="1" stop-color="#eecb00"/>
                        </linearGradient>
                        <linearGradient id="mpxg-red" x1="0" y1="0" x2=".4" y2="1">
                            <stop offset="0" stop-color="#ef2d31"/><stop offset=".6" stop-color="#cb151c"/><stop offset="1" stop-color="#9e0a12"/>
                        </linearGradient>
                        <filter id="mpxg-f1" filterUnits="userSpaceOnUse" x="-90" y="-40" width="520" height="760"><feGaussianBlur stdDeviation="1.3"/></filter>
                        <filter id="mpxg-f2" filterUnits="userSpaceOnUse" x="-90" y="-40" width="520" height="760"><feGaussianBlur stdDeviation="2.6"/></filter>
                        <filter id="mpxg-f4" filterUnits="userSpaceOnUse" x="-90" y="-40" width="520" height="760"><feGaussianBlur stdDeviation="4.2"/></filter>
                        <filter id="mpxg-f8" filterUnits="userSpaceOnUse" x="-90" y="-40" width="520" height="760"><feGaussianBlur stdDeviation="7.5"/></filter>
                        <clipPath id="mpxg-clip"><path d="M 170 34.5 C 143 34.5 118 37.5 104 43 C 95 37 77 22 62 11 Q 52 -2 44 12 L 35 55 Q 32 71 43 78 C 23 89 9 108 9 136 C 9 152 14 168 19 184 L 19 590 C 19 624 44 646 84 646 L 256 646 C 296 646 321 624 321 590 L 321 184 C 321 168 326 152 331 136 C 331 108 317 89 297 78 Q 308 71 305 55 L 296 12 Q 288 -2 278 11 C 263 22 245 37 236 43 C 222 37.5 197 34.5 170 34.5 Z"/></clipPath>
                        <clipPath id="mpxg-earL"><path d="M 48.92 15.3 Q 50.25 8.94 55.42 12.88 L 85.75 35.99 Q 90.92 39.93 84.99 42.6 L 44.79 60.71 Q 38.86 63.38 40.19 57.02 Z"/></clipPath>
                        <clipPath id="mpxg-earR"><path d="M 291.08 15.3 Q 289.75 8.94 284.58 12.88 L 254.25 35.99 Q 249.08 39.93 255.01 42.6 L 295.21 60.71 Q 301.14 63.38 299.81 57.02 Z"/></clipPath>
                        <clipPath id="mpxg-yel"><ellipse cx="110" cy="67.5" rx="38" ry="22" transform="rotate(-9 110 67.5)"/></clipPath>
                    </defs>
                    <!-- 造型先按 340x660 基准画好，再整体对齐实拍比例（白壳边框宽度 / 脸部占比），并略微收一点留出手臂的位置 -->
                    <g transform="translate(-16.88 4.77) scale(1.0973 1.0468) translate(170 360) scale(0.945) translate(-170 -360)">
                    <!-- 手臂后方的白色鼓包（在壳身后面，带球面明暗） -->
                    <ellipse cx="15.5" cy="332" rx="15" ry="16" fill="url(#mpxg-knob)" stroke="#d3d9df" stroke-width="1.6"/><ellipse cx="332" cy="330" rx="14.5" ry="17" fill="url(#mpxg-knob)" stroke="#d3d9df" stroke-width="1.6"/>
                    <!-- 两只小脚（在壳身下面，壳底压住的地方加一圈投影，显出厚度） -->
                    <ellipse cx="99" cy="636" rx="34" ry="21.5" fill="url(#mpxg-footN)"/>
                    <ellipse cx="99" cy="647" rx="31" ry="6.5" fill="#02062e" opacity=".55" filter="url(#mpxg-f2)"/>
                    <ellipse cx="88" cy="648" rx="12" ry="4" fill="#ffffff" opacity=".22" filter="url(#mpxg-f2)"/>
                    <ellipse cx="241" cy="639" rx="32" ry="21" fill="url(#mpxg-footL)"/>
                    <ellipse cx="241" cy="650" rx="29" ry="6.5" fill="#2f6a09" opacity=".5" filter="url(#mpxg-f2)"/>
                    <ellipse cx="230" cy="651" rx="11" ry="4" fill="#ffffff" opacity=".26" filter="url(#mpxg-f2)"/>
                    <!-- 白色猫形厚壳：主体（几乎纯白，只留极淡的底光） -->
                    <path d="M 170 34.5 C 143 34.5 118 37.5 104 43 C 95 37 77 22 62 11 Q 52 -2 44 12 L 35 55 Q 32 71 43 78 C 23 89 9 108 9 136 C 9 152 14 168 19 184 L 19 590 C 19 624 44 646 84 646 L 256 646 C 296 646 321 624 321 590 L 321 184 C 321 168 326 152 331 136 C 331 108 317 89 297 78 Q 308 71 305 55 L 296 12 Q 288 -2 278 11 C 263 22 245 37 236 43 C 222 37.5 197 34.5 170 34.5 Z" fill="url(#mpxg-body)"/>
                    <g clip-path="url(#mpxg-clip)">
                        <!-- 外沿一圈：壳体往背面弯下去的圆弧阴影（很淡，白边中间那一条保持纯白） -->
                        <path d="M 170 34.5 C 143 34.5 118 37.5 104 43 C 95 37 77 22 62 11 Q 52 -2 44 12 L 35 55 Q 32 71 43 78 C 23 89 9 108 9 136 C 9 152 14 168 19 184 L 19 590 C 19 624 44 646 84 646 L 256 646 C 296 646 321 624 321 590 L 321 184 C 321 168 326 152 331 136 C 331 108 317 89 297 78 Q 308 71 305 55 L 296 12 Q 288 -2 278 11 C 263 22 245 37 236 43 C 222 37.5 197 34.5 170 34.5 Z" fill="none" stroke="#9aa7b5" stroke-width="10" opacity=".34" filter="url(#mpxg-f4)"/>
                        <!-- 屏幕洞口一圈：手机嵌进厚壳里的内凹阴影 + 洞口边沿接触暗线（立体感主要靠这一圈） -->
                        <rect x="45" y="113" width="250" height="494" rx="45" fill="none" stroke="#7c8998" stroke-width="24" opacity=".28" filter="url(#mpxg-f8)"/>
                        <rect x="44.5" y="112.5" width="251" height="495" rx="46" fill="none" stroke="#59677a" stroke-width="7" opacity=".34" filter="url(#mpxg-f2)"/>
                        <!-- 头顶柔光、两侧高光（凸面反光） -->
                        <ellipse cx="140" cy="50" rx="104" ry="20" fill="#ffffff" opacity=".92" filter="url(#mpxg-f8)"/>
                        <path d="M 30 178 C 22 250 22 330 26 430" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" opacity=".8" filter="url(#mpxg-f4)"/>
                        <path d="M 314 178 C 321 250 321 330 317 430" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" opacity=".6" filter="url(#mpxg-f4)"/>
                    </g>
                    <!-- 壳身外轮廓线：上亮下灰，像塑料壳的倒角边 -->
                    <path d="M 170 34.5 C 143 34.5 118 37.5 104 43 C 95 37 77 22 62 11 Q 52 -2 44 12 L 35 55 Q 32 71 43 78 C 23 89 9 108 9 136 C 9 152 14 168 19 184 L 19 590 C 19 624 44 646 84 646 L 256 646 C 296 646 321 624 321 590 L 321 184 C 321 168 326 152 331 136 C 331 108 317 89 297 78 Q 308 71 305 55 L 296 12 Q 288 -2 278 11 C 263 22 245 37 236 43 C 222 37.5 197 34.5 170 34.5 Z" fill="none" stroke="url(#mpxg-edge)" stroke-width="2.4" stroke-linejoin="round"/>
                    <!-- 耳朵：色块贴进耳朵轮廓（等宽白边），色块内沿压一圈内阴影 + 高光，看起来是嵌在耳朵里的 -->
                    <path d="M 48.92 15.3 Q 50.25 8.94 55.42 12.88 L 85.75 35.99 Q 90.92 39.93 84.99 42.6 L 44.79 60.71 Q 38.86 63.38 40.19 57.02 Z" fill="url(#mpxg-navy)"/>
                    <path d="M 291.08 15.3 Q 289.75 8.94 284.58 12.88 L 254.25 35.99 Q 249.08 39.93 255.01 42.6 L 295.21 60.71 Q 301.14 63.38 299.81 57.02 Z" fill="url(#mpxg-lime)"/>
                    <g clip-path="url(#mpxg-earR)"><circle cx="286.39" cy="17.86" r="2.1" fill="#2e9a2e"/><circle cx="275.42" cy="25.03" r="3" fill="#2e9a2e"/><circle cx="264.58" cy="31.29" r="2.6" fill="#2e9a2e"/><circle cx="282.76" cy="29.82" r="2.9" fill="#2e9a2e"/><circle cx="272.24" cy="38.49" r="2.8" fill="#2e9a2e"/><circle cx="291.93" cy="34.86" r="2.5" fill="#2e9a2e"/><circle cx="283.89" cy="42.61" r="2.8" fill="#2e9a2e"/><circle cx="293.61" cy="50.93" r="2.4" fill="#2e9a2e"/></g>
                    <g clip-path="url(#mpxg-earL)">
                        <path d="M 48.92 15.3 Q 50.25 8.94 55.42 12.88 L 85.75 35.99 Q 90.92 39.93 84.99 42.6 L 44.79 60.71 Q 38.86 63.38 40.19 57.02 Z" fill="none" stroke="#050a3a" stroke-width="10" opacity=".52" filter="url(#mpxg-f2)"/>
                        <ellipse cx="57" cy="34" rx="9" ry="4.5" fill="#ffffff" opacity=".26" transform="rotate(-42 57 34)" filter="url(#mpxg-f1)"/>
                    </g>
                    <g clip-path="url(#mpxg-earR)">
                        <path d="M 291.08 15.3 Q 289.75 8.94 284.58 12.88 L 254.25 35.99 Q 249.08 39.93 255.01 42.6 L 295.21 60.71 Q 301.14 63.38 299.81 57.02 Z" fill="none" stroke="#2e7a06" stroke-width="10" opacity=".52" filter="url(#mpxg-f2)"/>
                        <ellipse cx="279" cy="41" rx="11" ry="4.5" fill="#ffffff" opacity=".3" transform="rotate(-34 279 41)" filter="url(#mpxg-f1)"/>
                    </g>
                    <!-- 脸：黄斑是长在白色皮毛上的椭圆色块（不做投影、不飘出额头），内部压一点内阴影和柔光 -->
                    <ellipse cx="110" cy="67.5" rx="38" ry="22" transform="rotate(-9 110 67.5)" fill="url(#mpxg-yellow)"/>
                    <g clip-path="url(#mpxg-yel)">
                        <ellipse cx="110" cy="67.5" rx="40" ry="24" transform="rotate(-9 110 67.5)" fill="none" stroke="#c9a300" stroke-width="7" opacity=".36" filter="url(#mpxg-f2)"/>
                        <ellipse cx="97" cy="56" rx="24" ry="6" fill="#ffffff" opacity=".4" transform="rotate(-16 97 56)" filter="url(#mpxg-f2)"/>
                    </g>
                    <!-- 眼睛（带一点高光） -->
                    <ellipse cx="124" cy="62.2" rx="7.9" ry="10.3" fill="#17130f"/>
                    <ellipse cx="213.2" cy="62.2" rx="7.3" ry="10.3" fill="#17130f"/>
                    <ellipse cx="121.6" cy="58.4" rx="2.0" ry="2.8" fill="#ffffff" opacity=".72"/>
                    <ellipse cx="211" cy="58.4" rx="1.9" ry="2.8" fill="#ffffff" opacity=".72"/>
                    <!-- 鼻子（高光） -->
                    <path d="M 169 76.6 C 166.6 73.8 160.4 70.2 160.4 67.6 C 160.4 65.4 162.6 64.6 164.8 64.6 L 173.2 64.6 C 175.4 64.6 177.6 65.4 177.6 67.6 C 177.6 70.2 171.4 73.8 169 76.6 Z" fill="url(#mpxg-red)"/>
                    <ellipse cx="167.4" cy="66.6" rx="4.2" ry="1.5" fill="#ffffff" opacity=".4"/>
                    <!-- 嘴 -->
                    <path d="M 149.4 81.4 C 150 86.2 154.4 88.8 159 88.2 C 163.2 87.6 166.6 86.4 168.4 83.8 C 170.2 86.4 173.6 87.6 177.8 88.2 C 182.4 88.8 186.8 86.2 187.4 81.4" fill="#1a1512" opacity=".28" filter="url(#mpxg-f1)" transform="translate(0 1.8)"/>
                    <path d="M 149.4 81.4 C 150 86.2 154.4 88.8 159 88.2 C 163.2 87.6 166.6 86.4 168.4 83.8 C 170.2 86.4 173.6 87.6 177.8 88.2 C 182.4 88.8 186.8 86.2 187.4 81.4" fill="none" stroke="#1a1512" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <!-- 胡须：先投影再画（凸起感） -->
                    <g opacity=".24" filter="url(#mpxg-f1)"><path d="M 82.77 72.83 L 80.72 72.54 L 78.68 72.3 L 76.64 72.12 L 74.6 72 L 72.58 71.95 L 70.56 71.96 L 68.55 72.02 L 66.55 72.15 L 64.55 72.34 L 62.56 72.59 L 60.58 72.9 L 58.6 73.27 L 56.64 73.7 L 54.68 74.19 L 52.73 74.74 L 50.79 75.35 L 51.41 77.45 L 53.33 76.97 L 55.24 76.55 L 57.15 76.19 L 59.06 75.88 L 60.97 75.63 L 62.88 75.45 L 64.79 75.32 L 66.7 75.25 L 68.62 75.24 L 70.53 75.28 L 72.44 75.38 L 74.36 75.55 L 76.27 75.76 L 78.19 76.04 L 80.11 76.37 L 82.03 76.77 Z" fill="#2b3844"/><circle cx="82.4" cy="74.8" r="2" fill="#2b3844"/><circle cx="51.1" cy="76.4" r="1.1" fill="#2b3844"/><path d="M 83.64 80.9 L 81.56 80.86 L 79.49 80.89 L 77.42 81 L 75.35 81.19 L 73.29 81.45 L 71.24 81.8 L 69.19 82.22 L 67.15 82.72 L 65.11 83.29 L 63.07 83.94 L 61.05 84.67 L 59.02 85.47 L 57 86.35 L 54.99 87.3 L 52.98 88.33 L 50.98 89.43 L 52.02 91.37 L 54.02 90.4 L 56.01 89.5 L 58 88.68 L 59.98 87.94 L 61.95 87.28 L 63.93 86.69 L 65.89 86.17 L 67.85 85.73 L 69.81 85.37 L 71.76 85.08 L 73.71 84.87 L 75.65 84.73 L 77.58 84.66 L 79.51 84.66 L 81.44 84.74 L 83.36 84.9 Z" fill="#2b3844"/><circle cx="83.5" cy="82.9" r="2" fill="#2b3844"/><circle cx="51.5" cy="90.4" r="1.1" fill="#2b3844"/><path d="M 83.59 91.65 L 81.75 91.85 L 79.94 92.11 L 78.15 92.45 L 76.37 92.85 L 74.62 93.32 L 72.89 93.87 L 71.19 94.47 L 69.51 95.15 L 67.85 95.9 L 66.21 96.71 L 64.59 97.59 L 63 98.53 L 61.43 99.54 L 59.88 100.62 L 58.36 101.77 L 56.85 102.97 L 58.15 104.63 L 59.66 103.55 L 61.19 102.55 L 62.73 101.61 L 64.28 100.74 L 65.84 99.94 L 67.41 99.21 L 69 98.55 L 70.59 97.95 L 72.2 97.42 L 73.82 96.95 L 75.46 96.56 L 77.1 96.22 L 78.76 95.96 L 80.43 95.76 L 82.11 95.62 L 83.81 95.55 Z" fill="#2b3844"/><circle cx="83.7" cy="93.6" r="1.95" fill="#2b3844"/><circle cx="57.5" cy="103.8" r="1.05" fill="#2b3844"/><path d="M 259.05 76.57 L 260.96 76.2 L 262.87 75.89 L 264.78 75.63 L 266.69 75.43 L 268.61 75.29 L 270.52 75.2 L 272.44 75.17 L 274.36 75.2 L 276.28 75.28 L 278.21 75.42 L 280.13 75.61 L 282.06 75.87 L 283.99 76.18 L 285.92 76.55 L 287.85 76.97 L 289.79 77.46 L 290.41 75.34 L 288.45 74.74 L 286.47 74.19 L 284.5 73.69 L 282.52 73.26 L 280.53 72.88 L 278.54 72.56 L 276.54 72.3 L 274.54 72.1 L 272.53 71.96 L 270.52 71.88 L 268.5 71.85 L 266.48 71.89 L 264.45 71.99 L 262.42 72.14 L 260.39 72.36 L 258.35 72.63 Z" fill="#2b3844"/><circle cx="258.7" cy="74.6" r="2" fill="#2b3844"/><circle cx="290.1" cy="76.4" r="1.1" fill="#2b3844"/><path d="M 258.04 84.9 L 259.91 84.74 L 261.79 84.66 L 263.68 84.66 L 265.58 84.72 L 267.48 84.87 L 269.39 85.08 L 271.31 85.37 L 273.24 85.73 L 275.18 86.17 L 277.13 86.69 L 279.08 87.28 L 281.05 87.94 L 283.02 88.68 L 285 89.5 L 286.98 90.4 L 288.98 91.37 L 290.02 89.43 L 288.02 88.33 L 286.02 87.3 L 284.01 86.35 L 282 85.47 L 280 84.67 L 277.99 83.94 L 275.97 83.29 L 273.96 82.72 L 271.94 82.22 L 269.92 81.8 L 267.9 81.45 L 265.87 81.19 L 263.85 81 L 261.82 80.89 L 259.79 80.86 L 257.76 80.9 Z" fill="#2b3844"/><circle cx="257.9" cy="82.9" r="2" fill="#2b3844"/><circle cx="289.5" cy="90.4" r="1.1" fill="#2b3844"/><path d="M 257.59 95.55 L 259.23 95.62 L 260.86 95.77 L 262.49 95.98 L 264.11 96.27 L 265.72 96.62 L 267.32 97.05 L 268.92 97.56 L 270.52 98.13 L 272.1 98.78 L 273.68 99.5 L 275.26 100.3 L 276.83 101.17 L 278.39 102.12 L 279.94 103.14 L 281.49 104.23 L 283.03 105.41 L 284.37 103.79 L 282.85 102.49 L 281.31 101.26 L 279.75 100.1 L 278.17 99.01 L 276.58 97.99 L 274.97 97.04 L 273.33 96.17 L 271.68 95.37 L 270.02 94.64 L 268.33 93.99 L 266.62 93.41 L 264.89 92.91 L 263.15 92.48 L 261.39 92.13 L 259.61 91.85 L 257.81 91.65 Z" fill="#2b3844"/><circle cx="257.7" cy="93.6" r="1.95" fill="#2b3844"/><circle cx="283.7" cy="104.6" r="1.05" fill="#2b3844"/></g>
                    <path d="M 82.27 70.63 L 80.22 70.34 L 78.18 70.1 L 76.14 69.92 L 74.1 69.8 L 72.08 69.75 L 70.06 69.76 L 68.05 69.82 L 66.05 69.95 L 64.05 70.14 L 62.06 70.39 L 60.08 70.7 L 58.1 71.07 L 56.14 71.5 L 54.18 71.99 L 52.23 72.54 L 50.29 73.15 L 50.91 75.25 L 52.83 74.77 L 54.74 74.35 L 56.65 73.99 L 58.56 73.68 L 60.47 73.43 L 62.38 73.25 L 64.29 73.12 L 66.2 73.05 L 68.12 73.04 L 70.03 73.08 L 71.94 73.18 L 73.86 73.35 L 75.77 73.56 L 77.69 73.84 L 79.61 74.17 L 81.53 74.57 Z" fill="#1a1512"/><circle cx="81.9" cy="72.6" r="2" fill="#1a1512"/><circle cx="50.6" cy="74.2" r="1.1" fill="#1a1512"/><path d="M 83.14 78.7 L 81.06 78.66 L 78.99 78.69 L 76.92 78.8 L 74.85 78.99 L 72.79 79.25 L 70.74 79.6 L 68.69 80.02 L 66.65 80.52 L 64.61 81.09 L 62.57 81.74 L 60.55 82.47 L 58.52 83.27 L 56.5 84.15 L 54.49 85.1 L 52.48 86.13 L 50.48 87.23 L 51.52 89.17 L 53.52 88.2 L 55.51 87.3 L 57.5 86.48 L 59.48 85.74 L 61.45 85.08 L 63.43 84.49 L 65.39 83.97 L 67.35 83.53 L 69.31 83.17 L 71.26 82.88 L 73.21 82.67 L 75.15 82.53 L 77.08 82.46 L 79.01 82.46 L 80.94 82.54 L 82.86 82.7 Z" fill="#1a1512"/><circle cx="83" cy="80.7" r="2" fill="#1a1512"/><circle cx="51" cy="88.2" r="1.1" fill="#1a1512"/><path d="M 83.09 89.45 L 81.25 89.65 L 79.44 89.91 L 77.65 90.25 L 75.87 90.65 L 74.12 91.12 L 72.39 91.67 L 70.69 92.27 L 69.01 92.95 L 67.35 93.7 L 65.71 94.51 L 64.09 95.39 L 62.5 96.33 L 60.93 97.34 L 59.38 98.42 L 57.86 99.57 L 56.35 100.77 L 57.65 102.43 L 59.16 101.35 L 60.69 100.35 L 62.23 99.41 L 63.78 98.54 L 65.34 97.74 L 66.91 97.01 L 68.5 96.35 L 70.09 95.75 L 71.7 95.22 L 73.32 94.75 L 74.96 94.36 L 76.6 94.02 L 78.26 93.76 L 79.93 93.56 L 81.61 93.42 L 83.31 93.35 Z" fill="#1a1512"/><circle cx="83.2" cy="91.4" r="1.95" fill="#1a1512"/><circle cx="57" cy="101.6" r="1.05" fill="#1a1512"/><path d="M 258.55 74.37 L 260.46 74 L 262.37 73.69 L 264.28 73.43 L 266.19 73.23 L 268.11 73.09 L 270.02 73 L 271.94 72.97 L 273.86 73 L 275.78 73.08 L 277.71 73.22 L 279.63 73.41 L 281.56 73.67 L 283.49 73.98 L 285.42 74.35 L 287.35 74.77 L 289.29 75.26 L 289.91 73.14 L 287.95 72.54 L 285.97 71.99 L 284 71.49 L 282.02 71.06 L 280.03 70.68 L 278.04 70.36 L 276.04 70.1 L 274.04 69.9 L 272.03 69.76 L 270.02 69.68 L 268 69.65 L 265.98 69.69 L 263.95 69.79 L 261.92 69.94 L 259.89 70.16 L 257.85 70.43 Z" fill="#1a1512"/><circle cx="258.2" cy="72.4" r="2" fill="#1a1512"/><circle cx="289.6" cy="74.2" r="1.1" fill="#1a1512"/><path d="M 257.54 82.7 L 259.41 82.54 L 261.29 82.46 L 263.18 82.46 L 265.08 82.52 L 266.98 82.67 L 268.89 82.88 L 270.81 83.17 L 272.74 83.53 L 274.68 83.97 L 276.63 84.49 L 278.58 85.08 L 280.55 85.74 L 282.52 86.48 L 284.5 87.3 L 286.48 88.2 L 288.48 89.17 L 289.52 87.23 L 287.52 86.13 L 285.52 85.1 L 283.51 84.15 L 281.5 83.27 L 279.5 82.47 L 277.49 81.74 L 275.47 81.09 L 273.46 80.52 L 271.44 80.02 L 269.42 79.6 L 267.4 79.25 L 265.37 78.99 L 263.35 78.8 L 261.32 78.69 L 259.29 78.66 L 257.26 78.7 Z" fill="#1a1512"/><circle cx="257.4" cy="80.7" r="2" fill="#1a1512"/><circle cx="289" cy="88.2" r="1.1" fill="#1a1512"/><path d="M 257.09 93.35 L 258.73 93.42 L 260.36 93.57 L 261.99 93.78 L 263.61 94.07 L 265.22 94.42 L 266.82 94.85 L 268.42 95.36 L 270.02 95.93 L 271.6 96.58 L 273.18 97.3 L 274.76 98.1 L 276.33 98.97 L 277.89 99.92 L 279.44 100.94 L 280.99 102.03 L 282.53 103.21 L 283.87 101.59 L 282.35 100.29 L 280.81 99.06 L 279.25 97.9 L 277.67 96.81 L 276.08 95.79 L 274.47 94.84 L 272.83 93.97 L 271.18 93.17 L 269.52 92.44 L 267.83 91.79 L 266.12 91.21 L 264.39 90.71 L 262.65 90.28 L 260.89 89.93 L 259.11 89.65 L 257.31 89.45 Z" fill="#1a1512"/><circle cx="257.2" cy="91.4" r="1.95" fill="#1a1512"/><circle cx="283.2" cy="102.4" r="1.05" fill="#1a1512"/>
                    <!-- 左手：亮绿三指小叉 -->
                    <ellipse cx="1.14" cy="287.84" rx="12.5" ry="5.2" fill="#2f5f55" opacity=".34" filter="url(#mpxg-f2)"/><ellipse cx="1.14" cy="278.34" rx="13.97" ry="9.36" fill="url(#mpxg-arml)"/><g fill="none" stroke="url(#mpxg-arml)" stroke-linecap="round" stroke-linejoin="round"><path d="M -9.23 259.26 L -8.36 275.1" stroke-width="6.62"/><path d="M 0.13 256.56 L 0.71 275.1" stroke-width="7.63"/><path d="M 9.49 257.1 L 8.92 275.1" stroke-width="8.21"/><path d="M 3.16 284.1 L 5.03 302.1 L 6.9 315.6" stroke-width="11.81"/><path d="M 5.03 302.1 L 6.9 314.7" stroke-width="13.39"/></g><ellipse cx="-3.18" cy="271.5" rx="2.3" ry="4.14" fill="#ffffff" opacity=".24"/><g fill="none" stroke="#eaff9a" stroke-width="2.2" stroke-linecap="round" opacity=".45"><path d="M -10.09 261.6 L -9.23 273.3"/><path d="M -0.73 259.26 L -0.16 273.3"/><path d="M 8.63 259.8 L 8.05 273.3"/></g>
                    <!-- 右手：藏青连指手套 -->
                    <ellipse cx="339" cy="279.48" rx="11.5" ry="5.4" fill="#1b2a4a" opacity=".34" filter="url(#mpxg-f2)"/><ellipse cx="339" cy="268.98" rx="12.67" ry="17.64" fill="url(#mpxg-armr)"/><path d="M 335.98 285 L 332.67 314.7" fill="none" stroke="url(#mpxg-armr)" stroke-width="13.97" stroke-linecap="round"/><ellipse cx="333.82" cy="258.9" rx="4.32" ry="3.06" fill="#ffffff" opacity=".18" transform="rotate(-24 333.82 258.9)"/>
                    </g>
                </svg>
                <!-- 大手机壳：仓鼠（白色软硅胶全包壳 + 壳顶仓鼠头，默认隐藏，切到仓鼠壳样式时显示并接管 .mp-frame 的定位） -->
                                                                                <svg class="mp-case-art mp-case-art-bow" viewBox="0 0 340 660" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                <linearGradient id="mpb-body" gradientUnits="userSpaceOnUse" x1="46" y1="40" x2="306" y2="652">
                <stop offset="0" stop-color="#ffffff"/><stop offset=".34" stop-color="#fefcfb"/><stop offset=".68" stop-color="#f7f2ed"/><stop offset="1" stop-color="#ece3da"/>
                </linearGradient>
                <linearGradient id="mpb-edge" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#f3e8de"/><stop offset=".55" stop-color="#e7d9cd"/><stop offset="1" stop-color="#d6c4b4"/>
                </linearGradient>
                <linearGradient id="mpb-btn" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#fbf6f0"/><stop offset="1" stop-color="#e7d9cb"/>
                </linearGradient>
                <linearGradient id="mpb-earL" gradientUnits="userSpaceOnUse" x1="28" y1="72" x2="82" y2="126">
                <stop offset="0" stop-color="#ffecd0"/><stop offset=".55" stop-color="#fdd7ab"/><stop offset="1" stop-color="#f3bd8a"/>
                </linearGradient>
                <linearGradient id="mpb-earR" gradientUnits="userSpaceOnUse" x1="312" y1="72" x2="258" y2="126">
                <stop offset="0" stop-color="#ffecd0"/><stop offset=".55" stop-color="#fdd7ab"/><stop offset="1" stop-color="#f3bd8a"/>
                </linearGradient>
                <linearGradient id="mpb-patchL" gradientUnits="userSpaceOnUse" x1="56" y1="76" x2="142" y2="124">
                <stop offset="0" stop-color="#ffe9c9"/><stop offset=".42" stop-color="#fdd3a2"/><stop offset=".82" stop-color="#f8bf87"/><stop offset="1" stop-color="#efa96f"/>
                </linearGradient>
                <linearGradient id="mpb-patchR" gradientUnits="userSpaceOnUse" x1="284" y1="76" x2="198" y2="124">
                <stop offset="0" stop-color="#ffe9c9"/><stop offset=".42" stop-color="#fdd3a2"/><stop offset=".82" stop-color="#f8bf87"/><stop offset="1" stop-color="#efa96f"/>
                </linearGradient>
                <radialGradient id="mpb-eye" cx=".38" cy=".3" r=".85">
                <stop offset="0" stop-color="#3e3739"/><stop offset=".55" stop-color="#262123"/><stop offset="1" stop-color="#161315"/>
                </radialGradient>
                <linearGradient id="mpb-pink" x1="0" y1="0" x2=".7" y2="1">
                <stop offset="0" stop-color="#ffc0c2"/><stop offset=".5" stop-color="#fcaaad"/><stop offset="1" stop-color="#f3919c"/>
                </linearGradient>
                <linearGradient id="mpb-pinks" x1="0" y1="0" x2=".8" y2="1">
                <stop offset="0" stop-color="#ffc3c5"/><stop offset=".45" stop-color="#fbaaaf"/><stop offset="1" stop-color="#f18b98"/>
                </linearGradient>
                <linearGradient id="mpb-shadeB" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#c7af9c" stop-opacity="0"/><stop offset="1" stop-color="#c3a892" stop-opacity=".4"/>
                </linearGradient>
                <linearGradient id="mpb-shadeR" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#c3a892" stop-opacity="0"/><stop offset="1" stop-color="#c3a892" stop-opacity=".22"/>
                </linearGradient>
                <filter id="mpb-b1" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.5"/></filter>
                <clipPath id="mpb-out"><path d="M 74 654 L 266 654 C 298 654 324 628 324 598 L 324 196 C 324 172 322 155 315 143 C 311 136 308 131 306 127 C 313 121 316 114 316 106 C 316 90 308 74 292 68 C 284 65.2 272 66 264 72 C 261.5 73.6 260 75 258 74.5 C 239 67.5 216 64.8 194 65.5 C 186 62 178 60.5 170 60.5 C 162 60.5 154 62 146 65.5 C 124 64.8 101 67.5 82 74.5 C 80 75 78.5 73.6 76 72 C 68 66 56 65.2 48 68 C 32 74 24 90 24 106 C 24 114 27 121 34 127 C 32 131 29 136 25 143 C 18 155 16 172 16 196 L 16 598 C 16 628 42 654 74 654 Z"/></clipPath>
                <mask id="mpb-win" maskUnits="userSpaceOnUse" x="0" y="0" width="340" height="660">
                <rect x="0" y="0" width="340" height="660" fill="#fff"/>
                <rect x="34.0" y="124.43" width="272.0" height="514.1" rx="40.25" fill="#000"/>
                </mask>
                </defs>
                <g mask="url(#mpb-win)">
                <!-- 壳身厚度层（奶白软硅胶侧面，落在手机后面） -->
                <path d="M 74 654 L 266 654 C 298 654 324 628 324 598 L 324 196 C 324 172 322 155 315 143 C 311 136 308 131 306 127 C 313 121 316 114 316 106 C 316 90 308 74 292 68 C 284 65.2 272 66 264 72 C 261.5 73.6 260 75 258 74.5 C 239 67.5 216 64.8 194 65.5 C 186 62 178 60.5 170 60.5 C 162 60.5 154 62 146 65.5 C 124 64.8 101 67.5 82 74.5 C 80 75 78.5 73.6 76 72 C 68 66 56 65.2 48 68 C 32 74 24 90 24 106 C 24 114 27 121 34 127 C 32 131 29 136 25 143 C 18 155 16 172 16 196 L 16 598 C 16 628 42 654 74 654 Z" transform="translate(0 6)" fill="url(#mpb-edge)"/>
                <!-- 侧边按键凸起（先画、被壳身盖住内侧） -->
                <rect x="8" y="238" width="16" height="40" rx="8" fill="url(#mpb-btn)" stroke="#decfc1" stroke-width="1.2"/>
                <rect x="8" y="290" width="16" height="40" rx="8" fill="url(#mpb-btn)" stroke="#decfc1" stroke-width="1.2"/>
                <rect x="316" y="264" width="16" height="66" rx="8" fill="url(#mpb-btn)" stroke="#decfc1" stroke-width="1.2"/>
                <!-- 包裹手机的白色软硅胶壳身：中间按经典手机框外沿开洞，屏幕由经典手机框原样露出（9px 白边+3.5px 黑边+平屏，不压内阴影） -->
                <path d="M 74 654 L 266 654 C 298 654 324 628 324 598 L 324 196 C 324 172 322 155 315 143 C 311 136 308 131 306 127 C 313 121 316 114 316 106 C 316 90 308 74 292 68 C 284 65.2 272 66 264 72 C 261.5 73.6 260 75 258 74.5 C 239 67.5 216 64.8 194 65.5 C 186 62 178 60.5 170 60.5 C 162 60.5 154 62 146 65.5 C 124 64.8 101 67.5 82 74.5 C 80 75 78.5 73.6 76 72 C 68 66 56 65.2 48 68 C 32 74 24 90 24 106 C 24 114 27 121 34 127 C 32 131 29 136 25 143 C 18 155 16 172 16 196 L 16 598 C 16 628 42 654 74 654 Z" fill="url(#mpb-body)"/>
                <g clip-path="url(#mpb-out)">
                <ellipse cx="82" cy="196" rx="108" ry="42" fill="#ffffff" opacity=".8"/>
                <rect x="0" y="0" width="340" height="660" fill="url(#mpb-shadeR)"/>
                <rect x="0" y="560" width="340" height="100" fill="url(#mpb-shadeB)"/>
                </g>
                <!-- 壳顶仓鼠头（和白色壳身一体的 3D 软胶造型，左右镜像对称）：两只耳朵 → 蜜桃色大补丁 → 白脸 → 黑豆眼 → 粉鼻子 → 粉星星发夹 -->
                <g clip-path="url(#mpb-out)">
                <!-- 两只耳朵（在补丁后面，被补丁折边压住内侧） -->
                <path d="M 34 127 C 28 122 24.5 114 24.5 105 C 24.5 89 35 74 51 68.5 C 61 65 73 67 81 74.5 L 82.5 77 L 36 127 Z" transform="translate(0 1.4)" fill="#d99a64" opacity=".45"/>
                <path d="M 306 127 C 312 122 315.5 114 315.5 105 C 315.5 89 305 74 289 68.5 C 279 65 267 67 259 74.5 L 257.5 77 L 304 127 Z" transform="translate(0 1.4)" fill="#d99a64" opacity=".45"/>
                <path d="M 34 127 C 28 122 24.5 114 24.5 105 C 24.5 89 35 74 51 68.5 C 61 65 73 67 81 74.5 L 82.5 77 L 36 127 Z" fill="url(#mpb-earL)" stroke="#e9b383" stroke-width="1.1"/>
                <path d="M 306 127 C 312 122 315.5 114 315.5 105 C 315.5 89 305 74 289 68.5 C 279 65 267 67 259 74.5 L 257.5 77 L 304 127 Z" fill="url(#mpb-earR)" stroke="#e9b383" stroke-width="1.1"/>
                <path d="M 33 103 C 37 89 48 78.5 62 73.5" fill="none" stroke="#fff7ea" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>
                <path d="M 307 103 C 303 89 292 78.5 278 73.5" fill="none" stroke="#fff7ea" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>
                <!-- 左蜜桃色补丁 -->
                <path d="M 82 74.5 C 101 67.5 124 64.8 146 65.5 C 140 75 133 85 126 94 C 120 101 115 108 112.5 114 C 111 117 109.5 118.8 106 119.6 C 98 121.8 86 121.4 76 121.6 C 68 121.9 60 124.4 52 128.2 C 46 130.8 40 130.8 33 127.5 L 82 74.5 Z" transform="translate(0 1.6)" fill="#cf9a72" opacity=".5"/>
                <path d="M 82 74.5 C 101 67.5 124 64.8 146 65.5 C 140 75 133 85 126 94 C 120 101 115 108 112.5 114 C 111 117 109.5 118.8 106 119.6 C 98 121.8 86 121.4 76 121.6 C 68 121.9 60 124.4 52 128.2 C 46 130.8 40 130.8 33 127.5 L 82 74.5 Z" fill="url(#mpb-patchL)"/>
                <path d="M 82 75.6 C 64 91 46 108 33 126" fill="none" stroke="#e6a673" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>
                <path d="M 84 76 C 102 69.6 123 67 143.5 66.2" fill="none" stroke="#fff3e0" stroke-width="2.2" stroke-linecap="round" opacity=".75"/>
                <path d="M 106 119.6 C 98 121.8 86 121.4 76 121.6 C 68 121.9 60 124.4 52 128.2 C 46 130.8 40 130.8 33 127.5" fill="none" stroke="#e7a571" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>
                <!-- 右蜜桃色补丁 -->
                <path d="M 258 74.5 C 239 67.5 216 64.8 194 65.5 C 200 75 207 85 214 94 C 220 101 225 108 227.5 114 C 229 117 230.5 118.8 234 119.6 C 242 121.8 254 121.4 264 121.6 C 272 121.9 280 124.4 288 128.2 C 294 130.8 300 130.8 307 127.5 L 258 74.5 Z" transform="translate(0 1.6)" fill="#cf9a72" opacity=".5"/>
                <path d="M 258 74.5 C 239 67.5 216 64.8 194 65.5 C 200 75 207 85 214 94 C 220 101 225 108 227.5 114 C 229 117 230.5 118.8 234 119.6 C 242 121.8 254 121.4 264 121.6 C 272 121.9 280 124.4 288 128.2 C 294 130.8 300 130.8 307 127.5 L 258 74.5 Z" fill="url(#mpb-patchR)"/>
                <path d="M 258 75.6 C 276 91 294 108 307 126" fill="none" stroke="#e6a673" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>
                <path d="M 256 76 C 238 69.6 217 67 196.5 66.2" fill="none" stroke="#fff3e0" stroke-width="2.2" stroke-linecap="round" opacity=".75"/>
                <path d="M 234 119.6 C 242 121.8 254 121.4 264 121.6 C 272 121.9 280 124.4 288 128.2 C 294 130.8 300 130.8 307 127.5" fill="none" stroke="#e7a571" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>
                <!-- 补丁压在白脸上的柔和投影（贴缝） -->
                <path d="M 146 65.5 C 140 75 133 85 126 94 C 120 101 115 108 112.5 114 C 111 117 109.5 118.8 106 119.6" transform="translate(1.5 0)" fill="none" stroke="#bda592" stroke-width="3" opacity=".32" filter="url(#mpb-b1)"/>
                <path d="M 194 65.5 C 200 75 207 85 214 94 C 220 101 225 108 227.5 114 C 229 117 230.5 118.8 234 119.6" transform="translate(-1.5 0)" fill="none" stroke="#bda592" stroke-width="3" opacity=".32" filter="url(#mpb-b1)"/>
                <!-- 黑豆眼（左右对称斜着的两颗小豆，压在补丁缝上） -->
                <ellipse cx="121.5" cy="101.5" rx="11.6" ry="8.6" transform="rotate(-42 121.5 101.5)" fill="url(#mpb-eye)"/>
                <ellipse cx="218.5" cy="101.5" rx="11.6" ry="8.6" transform="rotate(42 218.5 101.5)" fill="url(#mpb-eye)"/>
                <!-- 粉色小鼻子/小嘴（上圆下分叉，左右对称） -->
                <path d="M 167.8 103.4 L 172.4 103.4 L 172.6 109.6 C 174.6 111.2 177.2 113.4 177.8 116.4 C 178.2 118.5 176.8 120 175.1 119.6 C 173.4 119.2 172.2 117 171.2 114.4 L 170 111.4 L 168.8 114.4 C 167.8 117 166.6 119.2 164.9 119.6 C 163.2 120 161.8 118.5 162.2 116.4 C 162.8 113.4 165.4 111.2 167.4 109.6 Z" transform="translate(0 1)" fill="#d9997f" opacity=".35"/>
                <ellipse cx="170" cy="100.1" rx="9.1" ry="6.9" fill="url(#mpb-pink)"/>
                <path d="M 167.8 103.4 L 172.4 103.4 L 172.6 109.6 C 174.6 111.2 177.2 113.4 177.8 116.4 C 178.2 118.5 176.8 120 175.1 119.6 C 173.4 119.2 172.2 117 171.2 114.4 L 170 111.4 L 168.8 114.4 C 167.8 117 166.6 119.2 164.9 119.6 C 163.2 120 161.8 118.5 162.2 116.4 C 162.8 113.4 165.4 111.2 167.4 109.6 Z" fill="url(#mpb-pink)"/>
                <ellipse cx="167.8" cy="97.6" rx="3.6" ry="1.8" transform="rotate(-16 167.8 97.6)" fill="#ffdcde" opacity=".45"/>
                <!-- 右补丁上的粉星星发夹 + 白色小棒 -->
                <g transform="translate(1 1.6)" opacity=".45" filter="url(#mpb-b1)"><rect x="251" y="93.8" width="17.6" height="5.6" rx="2.8" transform="rotate(16 259.8 96.6)" fill="#a8734e"/><path d="M 254.11 89.80 C 254.03 89.89 253.96 89.98 253.91 90.06 C 253.85 90.15 253.80 90.24 253.77 90.32 C 253.73 90.40 253.70 90.49 253.68 90.57 C 253.66 90.66 253.65 90.74 253.64 90.83 C 253.62 90.91 253.61 91.00 253.61 91.08 C 253.60 91.17 253.60 91.26 253.61 91.35 C 253.62 91.44 253.63 91.53 253.66 91.62 C 253.69 91.72 253.72 91.82 253.77 91.92 C 253.81 92.03 253.87 92.14 253.94 92.25 C 254.00 92.37 254.08 92.49 254.16 92.62 C 254.25 92.74 254.35 92.88 254.45 93.02 C 254.55 93.16 254.66 93.31 254.77 93.47 C 254.88 93.63 255.01 93.79 255.13 93.97 C 255.25 94.14 255.37 94.32 255.50 94.50 C 255.62 94.69 255.74 94.88 255.86 95.08 C 255.98 95.28 256.10 95.48 256.21 95.69 C 256.32 95.89 256.43 96.11 256.52 96.32 C 256.62 96.53 256.70 96.74 256.78 96.96 C 256.85 97.17 256.92 97.38 256.97 97.59 C 257.02 97.80 257.05 98.01 257.08 98.21 C 257.10 98.41 257.10 98.61 257.09 98.79 C 257.09 98.98 257.06 99.16 257.02 99.33 C 256.98 99.50 256.92 99.66 256.85 99.80 C 256.77 99.95 256.68 100.08 256.58 100.20 C 256.48 100.32 256.35 100.43 256.22 100.52 C 256.09 100.61 255.94 100.69 255.78 100.75 C 255.62 100.81 255.45 100.85 255.27 100.88 C 255.09 100.91 254.90 100.93 254.70 100.93 C 254.51 100.92 254.30 100.91 254.09 100.88 C 253.88 100.85 253.67 100.80 253.45 100.75 C 253.24 100.69 253.02 100.62 252.80 100.55 C 252.59 100.47 252.37 100.38 252.15 100.29 C 251.94 100.19 251.73 100.09 251.52 99.98 C 251.31 99.88 251.11 99.76 250.91 99.65 C 250.72 99.54 250.53 99.42 250.34 99.31 C 250.16 99.20 249.98 99.08 249.82 98.97 C 249.65 98.87 249.49 98.76 249.33 98.66 C 249.18 98.56 249.04 98.47 248.90 98.39 C 248.76 98.30 248.63 98.23 248.51 98.16 C 248.39 98.09 248.27 98.04 248.16 97.99 C 248.05 97.94 247.95 97.90 247.85 97.88 C 247.75 97.85 247.65 97.83 247.56 97.82 C 247.47 97.81 247.38 97.81 247.29 97.82 C 247.21 97.83 247.12 97.84 247.04 97.85 C 246.95 97.87 246.87 97.88 246.78 97.91 C 246.70 97.93 246.62 97.95 246.53 97.99 C 246.45 98.03 246.37 98.07 246.29 98.12 C 246.20 98.18 246.12 98.24 246.04 98.32 C 245.95 98.39 245.87 98.48 245.78 98.58 C 245.69 98.68 245.60 98.79 245.50 98.91 C 245.40 99.03 245.31 99.16 245.20 99.30 C 245.10 99.44 244.99 99.60 244.87 99.75 C 244.76 99.91 244.64 100.07 244.51 100.24 C 244.39 100.41 244.25 100.59 244.12 100.76 C 243.98 100.93 243.83 101.11 243.68 101.29 C 243.53 101.46 243.37 101.64 243.21 101.81 C 243.05 101.97 242.88 102.14 242.71 102.30 C 242.53 102.45 242.36 102.60 242.18 102.74 C 242.00 102.87 241.82 103.00 241.63 103.11 C 241.45 103.23 241.26 103.33 241.08 103.41 C 240.89 103.49 240.71 103.56 240.53 103.61 C 240.35 103.66 240.17 103.69 240.00 103.70 C 239.82 103.71 239.65 103.71 239.49 103.68 C 239.33 103.66 239.17 103.61 239.03 103.55 C 238.88 103.49 238.74 103.41 238.62 103.31 C 238.49 103.21 238.37 103.09 238.26 102.96 C 238.16 102.83 238.06 102.68 237.98 102.52 C 237.89 102.36 237.82 102.18 237.76 101.99 C 237.70 101.80 237.66 101.60 237.62 101.40 C 237.58 101.19 237.56 100.97 237.55 100.75 C 237.53 100.53 237.53 100.30 237.54 100.07 C 237.54 99.84 237.56 99.60 237.58 99.37 C 237.61 99.14 237.64 98.90 237.68 98.67 C 237.71 98.44 237.76 98.21 237.81 97.99 C 237.85 97.77 237.90 97.55 237.95 97.35 C 238.01 97.14 238.06 96.93 238.11 96.74 C 238.16 96.55 238.21 96.36 238.26 96.19 C 238.30 96.01 238.35 95.84 238.38 95.69 C 238.42 95.53 238.45 95.38 238.48 95.25 C 238.50 95.11 238.52 94.98 238.53 94.86 C 238.55 94.74 238.55 94.63 238.54 94.53 C 238.54 94.42 238.53 94.33 238.51 94.24 C 238.49 94.15 238.46 94.06 238.43 93.98 C 238.39 93.90 238.35 93.83 238.31 93.75 C 238.27 93.67 238.23 93.60 238.19 93.53 C 238.14 93.45 238.09 93.38 238.03 93.31 C 237.97 93.25 237.91 93.18 237.83 93.12 C 237.75 93.06 237.66 93.00 237.56 92.94 C 237.47 92.88 237.36 92.83 237.23 92.78 C 237.11 92.72 236.98 92.67 236.84 92.62 C 236.69 92.56 236.53 92.51 236.37 92.45 C 236.20 92.40 236.03 92.34 235.84 92.28 C 235.66 92.22 235.46 92.16 235.26 92.09 C 235.06 92.02 234.86 91.95 234.65 91.87 C 234.44 91.79 234.22 91.71 234.01 91.62 C 233.80 91.53 233.58 91.43 233.37 91.33 C 233.16 91.23 232.95 91.12 232.75 91.01 C 232.55 90.89 232.35 90.77 232.17 90.64 C 231.98 90.51 231.81 90.38 231.64 90.24 C 231.48 90.10 231.33 89.95 231.19 89.80 C 231.06 89.65 230.94 89.50 230.83 89.34 C 230.73 89.18 230.65 89.02 230.58 88.86 C 230.51 88.70 230.47 88.54 230.44 88.38 C 230.41 88.22 230.41 88.05 230.42 87.90 C 230.44 87.74 230.47 87.58 230.52 87.43 C 230.58 87.28 230.65 87.13 230.75 86.99 C 230.84 86.84 230.95 86.71 231.08 86.58 C 231.21 86.45 231.35 86.32 231.51 86.21 C 231.67 86.09 231.85 85.99 232.04 85.89 C 232.22 85.79 232.42 85.70 232.63 85.62 C 232.84 85.54 233.05 85.46 233.28 85.40 C 233.50 85.33 233.73 85.28 233.95 85.23 C 234.18 85.18 234.42 85.14 234.64 85.10 C 234.87 85.07 235.11 85.04 235.33 85.01 C 235.55 84.99 235.78 84.97 235.99 84.96 C 236.21 84.94 236.42 84.93 236.62 84.92 C 236.82 84.90 237.01 84.90 237.19 84.88 C 237.37 84.87 237.54 84.86 237.70 84.85 C 237.86 84.84 238.01 84.82 238.15 84.81 C 238.29 84.79 238.42 84.77 238.53 84.74 C 238.65 84.71 238.76 84.68 238.85 84.65 C 238.95 84.61 239.04 84.57 239.12 84.52 C 239.20 84.47 239.27 84.42 239.34 84.37 C 239.40 84.31 239.46 84.25 239.52 84.19 C 239.58 84.13 239.64 84.06 239.70 84.00 C 239.75 83.93 239.80 83.86 239.85 83.78 C 239.90 83.70 239.94 83.62 239.97 83.53 C 240.01 83.44 240.04 83.34 240.06 83.22 C 240.08 83.11 240.10 82.99 240.12 82.86 C 240.13 82.73 240.14 82.58 240.14 82.43 C 240.15 82.28 240.15 82.11 240.16 81.94 C 240.16 81.76 240.16 81.57 240.16 81.38 C 240.16 81.19 240.16 80.98 240.16 80.77 C 240.16 80.56 240.17 80.34 240.18 80.12 C 240.19 79.90 240.20 79.67 240.22 79.44 C 240.24 79.21 240.26 78.97 240.30 78.74 C 240.33 78.51 240.37 78.28 240.41 78.05 C 240.46 77.82 240.52 77.60 240.58 77.38 C 240.65 77.16 240.72 76.95 240.80 76.76 C 240.89 76.56 240.98 76.37 241.08 76.19 C 241.18 76.02 241.29 75.85 241.41 75.71 C 241.52 75.56 241.65 75.43 241.78 75.32 C 241.91 75.21 242.06 75.11 242.20 75.04 C 242.35 74.96 242.50 74.91 242.65 74.87 C 242.81 74.84 242.97 74.82 243.13 74.82 C 243.29 74.83 243.45 74.85 243.62 74.90 C 243.78 74.94 243.95 75.01 244.11 75.09 C 244.27 75.17 244.43 75.27 244.59 75.39 C 244.75 75.51 244.91 75.64 245.06 75.79 C 245.21 75.93 245.36 76.10 245.50 76.27 C 245.64 76.44 245.78 76.62 245.91 76.81 C 246.04 77.00 246.16 77.20 246.28 77.41 C 246.40 77.61 246.51 77.82 246.61 78.02 C 246.72 78.23 246.82 78.44 246.91 78.65 C 247.00 78.85 247.09 79.06 247.17 79.26 C 247.25 79.46 247.33 79.66 247.40 79.84 C 247.47 80.03 247.54 80.21 247.61 80.38 C 247.67 80.55 247.73 80.71 247.80 80.85 C 247.86 81.00 247.92 81.14 247.98 81.27 C 248.04 81.39 248.10 81.51 248.16 81.61 C 248.22 81.71 248.28 81.81 248.35 81.89 C 248.41 81.97 248.48 82.04 248.55 82.10 C 248.62 82.16 248.69 82.21 248.76 82.26 C 248.84 82.31 248.91 82.34 248.99 82.38 C 249.07 82.42 249.15 82.46 249.23 82.49 C 249.31 82.52 249.39 82.55 249.48 82.57 C 249.56 82.59 249.66 82.60 249.76 82.60 C 249.86 82.61 249.96 82.61 250.07 82.59 C 250.19 82.58 250.31 82.56 250.44 82.53 C 250.57 82.51 250.71 82.47 250.86 82.43 C 251.00 82.39 251.16 82.34 251.33 82.29 C 251.49 82.23 251.67 82.18 251.86 82.12 C 252.04 82.06 252.24 81.99 252.44 81.93 C 252.64 81.87 252.85 81.81 253.06 81.75 C 253.28 81.69 253.50 81.63 253.72 81.58 C 253.95 81.52 254.18 81.47 254.41 81.43 C 254.64 81.39 254.87 81.36 255.10 81.33 C 255.34 81.31 255.57 81.29 255.79 81.29 C 256.02 81.28 256.24 81.29 256.45 81.30 C 256.67 81.32 256.88 81.35 257.08 81.39 C 257.27 81.43 257.46 81.49 257.64 81.55 C 257.81 81.62 257.98 81.70 258.12 81.79 C 258.27 81.88 258.40 81.99 258.52 82.10 C 258.64 82.21 258.74 82.34 258.82 82.48 C 258.90 82.61 258.96 82.76 259.01 82.92 C 259.06 83.07 259.08 83.24 259.09 83.40 C 259.10 83.57 259.09 83.75 259.06 83.93 C 259.03 84.11 258.99 84.30 258.93 84.48 C 258.86 84.67 258.78 84.86 258.69 85.05 C 258.60 85.24 258.49 85.43 258.37 85.62 C 258.25 85.81 258.12 85.99 257.98 86.18 C 257.84 86.36 257.68 86.54 257.53 86.71 C 257.37 86.89 257.21 87.06 257.04 87.22 C 256.88 87.38 256.71 87.54 256.54 87.69 C 256.37 87.85 256.20 87.99 256.04 88.13 C 255.88 88.27 255.71 88.40 255.56 88.53 C 255.40 88.66 255.25 88.78 255.11 88.89 C 254.97 89.01 254.84 89.12 254.72 89.22 C 254.60 89.33 254.48 89.42 254.38 89.52 C 254.28 89.62 254.19 89.71 254.11 89.80 Z" fill="#a8734e"/></g>
                <rect x="251" y="93.8" width="17.6" height="5.6" rx="2.8" transform="rotate(16 259.8 96.6)" fill="#fff8f4" stroke="#ebc8b2" stroke-width="1"/>
                <path d="M 254.11 89.80 C 254.03 89.89 253.96 89.98 253.91 90.06 C 253.85 90.15 253.80 90.24 253.77 90.32 C 253.73 90.40 253.70 90.49 253.68 90.57 C 253.66 90.66 253.65 90.74 253.64 90.83 C 253.62 90.91 253.61 91.00 253.61 91.08 C 253.60 91.17 253.60 91.26 253.61 91.35 C 253.62 91.44 253.63 91.53 253.66 91.62 C 253.69 91.72 253.72 91.82 253.77 91.92 C 253.81 92.03 253.87 92.14 253.94 92.25 C 254.00 92.37 254.08 92.49 254.16 92.62 C 254.25 92.74 254.35 92.88 254.45 93.02 C 254.55 93.16 254.66 93.31 254.77 93.47 C 254.88 93.63 255.01 93.79 255.13 93.97 C 255.25 94.14 255.37 94.32 255.50 94.50 C 255.62 94.69 255.74 94.88 255.86 95.08 C 255.98 95.28 256.10 95.48 256.21 95.69 C 256.32 95.89 256.43 96.11 256.52 96.32 C 256.62 96.53 256.70 96.74 256.78 96.96 C 256.85 97.17 256.92 97.38 256.97 97.59 C 257.02 97.80 257.05 98.01 257.08 98.21 C 257.10 98.41 257.10 98.61 257.09 98.79 C 257.09 98.98 257.06 99.16 257.02 99.33 C 256.98 99.50 256.92 99.66 256.85 99.80 C 256.77 99.95 256.68 100.08 256.58 100.20 C 256.48 100.32 256.35 100.43 256.22 100.52 C 256.09 100.61 255.94 100.69 255.78 100.75 C 255.62 100.81 255.45 100.85 255.27 100.88 C 255.09 100.91 254.90 100.93 254.70 100.93 C 254.51 100.92 254.30 100.91 254.09 100.88 C 253.88 100.85 253.67 100.80 253.45 100.75 C 253.24 100.69 253.02 100.62 252.80 100.55 C 252.59 100.47 252.37 100.38 252.15 100.29 C 251.94 100.19 251.73 100.09 251.52 99.98 C 251.31 99.88 251.11 99.76 250.91 99.65 C 250.72 99.54 250.53 99.42 250.34 99.31 C 250.16 99.20 249.98 99.08 249.82 98.97 C 249.65 98.87 249.49 98.76 249.33 98.66 C 249.18 98.56 249.04 98.47 248.90 98.39 C 248.76 98.30 248.63 98.23 248.51 98.16 C 248.39 98.09 248.27 98.04 248.16 97.99 C 248.05 97.94 247.95 97.90 247.85 97.88 C 247.75 97.85 247.65 97.83 247.56 97.82 C 247.47 97.81 247.38 97.81 247.29 97.82 C 247.21 97.83 247.12 97.84 247.04 97.85 C 246.95 97.87 246.87 97.88 246.78 97.91 C 246.70 97.93 246.62 97.95 246.53 97.99 C 246.45 98.03 246.37 98.07 246.29 98.12 C 246.20 98.18 246.12 98.24 246.04 98.32 C 245.95 98.39 245.87 98.48 245.78 98.58 C 245.69 98.68 245.60 98.79 245.50 98.91 C 245.40 99.03 245.31 99.16 245.20 99.30 C 245.10 99.44 244.99 99.60 244.87 99.75 C 244.76 99.91 244.64 100.07 244.51 100.24 C 244.39 100.41 244.25 100.59 244.12 100.76 C 243.98 100.93 243.83 101.11 243.68 101.29 C 243.53 101.46 243.37 101.64 243.21 101.81 C 243.05 101.97 242.88 102.14 242.71 102.30 C 242.53 102.45 242.36 102.60 242.18 102.74 C 242.00 102.87 241.82 103.00 241.63 103.11 C 241.45 103.23 241.26 103.33 241.08 103.41 C 240.89 103.49 240.71 103.56 240.53 103.61 C 240.35 103.66 240.17 103.69 240.00 103.70 C 239.82 103.71 239.65 103.71 239.49 103.68 C 239.33 103.66 239.17 103.61 239.03 103.55 C 238.88 103.49 238.74 103.41 238.62 103.31 C 238.49 103.21 238.37 103.09 238.26 102.96 C 238.16 102.83 238.06 102.68 237.98 102.52 C 237.89 102.36 237.82 102.18 237.76 101.99 C 237.70 101.80 237.66 101.60 237.62 101.40 C 237.58 101.19 237.56 100.97 237.55 100.75 C 237.53 100.53 237.53 100.30 237.54 100.07 C 237.54 99.84 237.56 99.60 237.58 99.37 C 237.61 99.14 237.64 98.90 237.68 98.67 C 237.71 98.44 237.76 98.21 237.81 97.99 C 237.85 97.77 237.90 97.55 237.95 97.35 C 238.01 97.14 238.06 96.93 238.11 96.74 C 238.16 96.55 238.21 96.36 238.26 96.19 C 238.30 96.01 238.35 95.84 238.38 95.69 C 238.42 95.53 238.45 95.38 238.48 95.25 C 238.50 95.11 238.52 94.98 238.53 94.86 C 238.55 94.74 238.55 94.63 238.54 94.53 C 238.54 94.42 238.53 94.33 238.51 94.24 C 238.49 94.15 238.46 94.06 238.43 93.98 C 238.39 93.90 238.35 93.83 238.31 93.75 C 238.27 93.67 238.23 93.60 238.19 93.53 C 238.14 93.45 238.09 93.38 238.03 93.31 C 237.97 93.25 237.91 93.18 237.83 93.12 C 237.75 93.06 237.66 93.00 237.56 92.94 C 237.47 92.88 237.36 92.83 237.23 92.78 C 237.11 92.72 236.98 92.67 236.84 92.62 C 236.69 92.56 236.53 92.51 236.37 92.45 C 236.20 92.40 236.03 92.34 235.84 92.28 C 235.66 92.22 235.46 92.16 235.26 92.09 C 235.06 92.02 234.86 91.95 234.65 91.87 C 234.44 91.79 234.22 91.71 234.01 91.62 C 233.80 91.53 233.58 91.43 233.37 91.33 C 233.16 91.23 232.95 91.12 232.75 91.01 C 232.55 90.89 232.35 90.77 232.17 90.64 C 231.98 90.51 231.81 90.38 231.64 90.24 C 231.48 90.10 231.33 89.95 231.19 89.80 C 231.06 89.65 230.94 89.50 230.83 89.34 C 230.73 89.18 230.65 89.02 230.58 88.86 C 230.51 88.70 230.47 88.54 230.44 88.38 C 230.41 88.22 230.41 88.05 230.42 87.90 C 230.44 87.74 230.47 87.58 230.52 87.43 C 230.58 87.28 230.65 87.13 230.75 86.99 C 230.84 86.84 230.95 86.71 231.08 86.58 C 231.21 86.45 231.35 86.32 231.51 86.21 C 231.67 86.09 231.85 85.99 232.04 85.89 C 232.22 85.79 232.42 85.70 232.63 85.62 C 232.84 85.54 233.05 85.46 233.28 85.40 C 233.50 85.33 233.73 85.28 233.95 85.23 C 234.18 85.18 234.42 85.14 234.64 85.10 C 234.87 85.07 235.11 85.04 235.33 85.01 C 235.55 84.99 235.78 84.97 235.99 84.96 C 236.21 84.94 236.42 84.93 236.62 84.92 C 236.82 84.90 237.01 84.90 237.19 84.88 C 237.37 84.87 237.54 84.86 237.70 84.85 C 237.86 84.84 238.01 84.82 238.15 84.81 C 238.29 84.79 238.42 84.77 238.53 84.74 C 238.65 84.71 238.76 84.68 238.85 84.65 C 238.95 84.61 239.04 84.57 239.12 84.52 C 239.20 84.47 239.27 84.42 239.34 84.37 C 239.40 84.31 239.46 84.25 239.52 84.19 C 239.58 84.13 239.64 84.06 239.70 84.00 C 239.75 83.93 239.80 83.86 239.85 83.78 C 239.90 83.70 239.94 83.62 239.97 83.53 C 240.01 83.44 240.04 83.34 240.06 83.22 C 240.08 83.11 240.10 82.99 240.12 82.86 C 240.13 82.73 240.14 82.58 240.14 82.43 C 240.15 82.28 240.15 82.11 240.16 81.94 C 240.16 81.76 240.16 81.57 240.16 81.38 C 240.16 81.19 240.16 80.98 240.16 80.77 C 240.16 80.56 240.17 80.34 240.18 80.12 C 240.19 79.90 240.20 79.67 240.22 79.44 C 240.24 79.21 240.26 78.97 240.30 78.74 C 240.33 78.51 240.37 78.28 240.41 78.05 C 240.46 77.82 240.52 77.60 240.58 77.38 C 240.65 77.16 240.72 76.95 240.80 76.76 C 240.89 76.56 240.98 76.37 241.08 76.19 C 241.18 76.02 241.29 75.85 241.41 75.71 C 241.52 75.56 241.65 75.43 241.78 75.32 C 241.91 75.21 242.06 75.11 242.20 75.04 C 242.35 74.96 242.50 74.91 242.65 74.87 C 242.81 74.84 242.97 74.82 243.13 74.82 C 243.29 74.83 243.45 74.85 243.62 74.90 C 243.78 74.94 243.95 75.01 244.11 75.09 C 244.27 75.17 244.43 75.27 244.59 75.39 C 244.75 75.51 244.91 75.64 245.06 75.79 C 245.21 75.93 245.36 76.10 245.50 76.27 C 245.64 76.44 245.78 76.62 245.91 76.81 C 246.04 77.00 246.16 77.20 246.28 77.41 C 246.40 77.61 246.51 77.82 246.61 78.02 C 246.72 78.23 246.82 78.44 246.91 78.65 C 247.00 78.85 247.09 79.06 247.17 79.26 C 247.25 79.46 247.33 79.66 247.40 79.84 C 247.47 80.03 247.54 80.21 247.61 80.38 C 247.67 80.55 247.73 80.71 247.80 80.85 C 247.86 81.00 247.92 81.14 247.98 81.27 C 248.04 81.39 248.10 81.51 248.16 81.61 C 248.22 81.71 248.28 81.81 248.35 81.89 C 248.41 81.97 248.48 82.04 248.55 82.10 C 248.62 82.16 248.69 82.21 248.76 82.26 C 248.84 82.31 248.91 82.34 248.99 82.38 C 249.07 82.42 249.15 82.46 249.23 82.49 C 249.31 82.52 249.39 82.55 249.48 82.57 C 249.56 82.59 249.66 82.60 249.76 82.60 C 249.86 82.61 249.96 82.61 250.07 82.59 C 250.19 82.58 250.31 82.56 250.44 82.53 C 250.57 82.51 250.71 82.47 250.86 82.43 C 251.00 82.39 251.16 82.34 251.33 82.29 C 251.49 82.23 251.67 82.18 251.86 82.12 C 252.04 82.06 252.24 81.99 252.44 81.93 C 252.64 81.87 252.85 81.81 253.06 81.75 C 253.28 81.69 253.50 81.63 253.72 81.58 C 253.95 81.52 254.18 81.47 254.41 81.43 C 254.64 81.39 254.87 81.36 255.10 81.33 C 255.34 81.31 255.57 81.29 255.79 81.29 C 256.02 81.28 256.24 81.29 256.45 81.30 C 256.67 81.32 256.88 81.35 257.08 81.39 C 257.27 81.43 257.46 81.49 257.64 81.55 C 257.81 81.62 257.98 81.70 258.12 81.79 C 258.27 81.88 258.40 81.99 258.52 82.10 C 258.64 82.21 258.74 82.34 258.82 82.48 C 258.90 82.61 258.96 82.76 259.01 82.92 C 259.06 83.07 259.08 83.24 259.09 83.40 C 259.10 83.57 259.09 83.75 259.06 83.93 C 259.03 84.11 258.99 84.30 258.93 84.48 C 258.86 84.67 258.78 84.86 258.69 85.05 C 258.60 85.24 258.49 85.43 258.37 85.62 C 258.25 85.81 258.12 85.99 257.98 86.18 C 257.84 86.36 257.68 86.54 257.53 86.71 C 257.37 86.89 257.21 87.06 257.04 87.22 C 256.88 87.38 256.71 87.54 256.54 87.69 C 256.37 87.85 256.20 87.99 256.04 88.13 C 255.88 88.27 255.71 88.40 255.56 88.53 C 255.40 88.66 255.25 88.78 255.11 88.89 C 254.97 89.01 254.84 89.12 254.72 89.22 C 254.60 89.33 254.48 89.42 254.38 89.52 C 254.28 89.62 254.19 89.71 254.11 89.80 Z" fill="url(#mpb-pinks)" stroke="#ec8d9b" stroke-width="1.1"/>
                <path d="M 240.5 84.5 C 242 80 245 77.4 248.5 77" fill="none" stroke="#ffe1e3" stroke-width="2" stroke-linecap="round" opacity=".75"/>
                <path d="M 245.5 89.8 C 241 91.6 238 95.6 238 98.6" fill="none" stroke="#ef8a97" stroke-width="1" stroke-linecap="round" opacity=".45"/>
                </g>
                <!-- 外轮廓柔边 -->
                <path d="M 74 654 L 266 654 C 298 654 324 628 324 598 L 324 196 C 324 172 322 155 315 143 C 311 136 308 131 306 127 C 313 121 316 114 316 106 C 316 90 308 74 292 68 C 284 65.2 272 66 264 72 C 261.5 73.6 260 75 258 74.5 C 239 67.5 216 64.8 194 65.5 C 186 62 178 60.5 170 60.5 C 162 60.5 154 62 146 65.5 C 124 64.8 101 67.5 82 74.5 C 80 75 78.5 73.6 76 72 C 68 66 56 65.2 48 68 C 32 74 24 90 24 106 C 24 114 27 121 34 127 C 32 131 29 136 25 143 C 18 155 16 172 16 196 L 16 598 C 16 628 42 654 74 654 Z" fill="none" stroke="#e6d6c7" stroke-width="1.3"/>
                </g>
                </svg>
                <img class="mp-case-art mp-case-art-demon" src="img/demon_shell_base.webp?v=20261226mp36" alt="" draggable="false">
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
                <img class="mp-case-fur" src="img/demon_shell_innerfur.webp?v=20261226mp36" alt="" draggable="false">
                <div class="mp-demon-bezel" aria-hidden="true"></div>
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
                        <clipPath id="mp-seal-clip-bq"><ellipse cx="24" cy="73" rx="14.1" ry="18.4"/></clipPath>
                    
                        <linearGradient id="mp-seal-edge" x1="0" y1="0" x2="1" y2=".08">
                            <stop offset="0" stop-color="#fffdf8"/>
                            <stop offset=".22" stop-color="#fdf9f1"/>
                            <stop offset=".5" stop-color="#f7eee0"/>
                            <stop offset=".78" stop-color="#e9d8bf"/>
                            <stop offset="1" stop-color="#d3bc9f"/>
                        </linearGradient>
                        <clipPath id="mp-seal-clip-edge">
                            <path d="M22.2 54.3 C26.6 54.6 30.8 59.6 33.2 65.6 C34.6 69.2 35.0 74.0 34.2 79.4 C33.2 84.6 29.6 89.6 24.2 91.8 C22.0 92.8 19.6 93.2 17.9 92.6 C15.9 91.0 14.2 85.2 14.4 78.4 C14.5 75.2 14.1 71.4 14.2 68.0 C14.4 63.2 16.2 58.4 19.2 55.8 C20.2 54.9 21.2 54.4 22.2 54.3 Z"/>
                        </clipPath>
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
                        <g id="mp-seal-view-front" data-view="front">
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
<g id="mp-seal-view-backq" data-view="backq" style="display:none">
<ellipse cx="10.4" cy="69.0" rx="3.4" ry="6.8" transform="rotate(-32 10.4 69.0)" fill="url(#mp-limb)"/>
                        <ellipse cx="9.5" cy="67.0" rx="1.2" ry="2.0" transform="rotate(-32 9.5 67.0)" fill="#ffffff" opacity=".36" filter="url(#mp-blur2)"/>
                        <ellipse cx="20.6" cy="94.2" rx="4.5" ry="4.3" fill="url(#mp-limb)"/>
                        <ellipse cx="29.2" cy="94.3" rx="5.0" ry="4.7" fill="url(#mp-limb)"/>
                        <ellipse cx="19.6" cy="92.6" rx="1.9" ry="1.3" fill="#ffffff" opacity=".34" filter="url(#mp-blur2)"/>
                        <ellipse cx="27.8" cy="92.6" rx="2.3" ry="1.5" fill="#ffffff" opacity=".38" filter="url(#mp-blur2)"/>
                        <g clip-path="url(#mp-seal-clip-bq)">
                            <ellipse cx="24.0" cy="73" rx="14.1" ry="18.4" fill="url(#mp-fur)"/>
                            <ellipse cx="13.4" cy="76.4" rx="8.4" ry="14.8" fill="#c8b091" opacity=".30" filter="url(#mp-blur)"/>
                            <ellipse cx="24.0" cy="99" rx="20.5" ry="13" fill="#cdb699" opacity=".58" filter="url(#mp-blur)"/>
                            <ellipse cx="18.4" cy="62.4" rx="5.0" ry="7.7" transform="rotate(-31 18.4 62.4)" fill="#ffffff" opacity=".68" filter="url(#mp-blur)"/>
                            <ellipse cx="35.0" cy="75.6" rx="4.4" ry="10.6" fill="#dcc8ae" opacity=".26" filter="url(#mp-blur)"/>
                            <path d="M22.8 58.4 C21.9 66.6 20.7 76.0 21.0 85.2" fill="none" stroke="#d6c0a5" stroke-width=".55" opacity=".55"/>
                            <path d="M23.3 58.6 C22.4 66.6 21.3 75.9 21.6 85.0" fill="none" stroke="#fffaf2" stroke-width=".55" opacity=".5"/>
                            <path d="M10.8 80.6 C11.9 87.8 18.0 91.6 24.6 91.5 C31.2 91.4 36.6 87.7 37.8 80.6" fill="none" stroke="#fff9ef" stroke-width=".85" opacity=".40"/>
                        </g>
                        <ellipse cx="21.3" cy="84.5" rx="4.6" ry="3.55" transform="rotate(-14 21.3 84.5)" fill="url(#mp-limb)"/>
                        <ellipse cx="20.1" cy="83.55" rx="1.5" ry=".95" transform="rotate(-14 20.1 83.55)" fill="#ffffff" opacity=".46" filter="url(#mp-blur2)"/>
                        <path d="M21.4 87.2 C22.2 87.9 23.1 88.0 23.9 87.55" fill="none" stroke="#b59c7e" stroke-width=".55" stroke-linecap="round" opacity=".48"/>
                        <ellipse cx="34.6" cy="73.6" rx="1.9" ry="5.8" transform="rotate(38 34.6 73.6)" fill="#bda68a" opacity=".2" filter="url(#mp-blur)"/>
                        <ellipse cx="37.6" cy="69.0" rx="4.0" ry="7.3" transform="rotate(38 37.6 69.0)" fill="url(#mp-limb)"/>
                        <ellipse cx="36.6" cy="66.6" rx="1.4" ry="2.3" transform="rotate(38 36.6 66.6)" fill="#ffffff" opacity=".4" filter="url(#mp-blur2)"/>
                        <ellipse cx="24.2" cy="97.8" rx="10.8" ry="2.2" fill="#75614d" opacity=".2" filter="url(#mp-blur)"/>
                        </g>
                        <g id="mp-seal-view-back" data-view="back" style="display:none">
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
                            <path d="M10.6 61.8 C14.6 56.6 19.6 54.8 24 55.4 C28.4 54.8 33.4 56.6 37.4 61.8" fill="none" stroke="#fffaf2" stroke-width=".8" opacity=".35"/>
                            <path d="M24.4 56.6 C25.5 64.0 25.4 74.5 24.0 85.0" fill="none" stroke="#d6c0a5" stroke-width=".55" opacity=".5"/>
                            <path d="M23.7 56.7 C24.7 64.0 24.6 74.4 23.4 84.8" fill="none" stroke="#fffaf2" stroke-width=".55" opacity=".45"/>
                            <path d="M9.2 80.2 C10.2 87.6 16.2 91.8 24 91.8 C31.8 91.8 37.8 87.6 38.8 80.2" fill="none" stroke="#fff9ef" stroke-width=".9" opacity=".45"/>
                        </g>
                        <ellipse cx="24" cy="83.2" rx="4.8" ry="3.8" fill="url(#mp-limb)"/>
                        <ellipse cx="23.0" cy="82.0" rx="1.55" ry="1.0" fill="#ffffff" opacity=".48" filter="url(#mp-blur2)"/>
                        <path d="M24.2 86.7 C25.2 87.5 26.2 87.5 27.0 86.9" fill="none" stroke="#b59c7e" stroke-width=".55" stroke-linecap="round" opacity=".45"/>
                        <ellipse cx="24" cy="97.8" rx="10.5" ry="2.2" fill="#75614d" opacity=".2" filter="url(#mp-blur)"/>
                        </g>                    



<g id="mp-seal-view-edge" data-view="edge" style="display:none">
                        <!-- 并拢的小脚缩在身体左下方，垫在收窄的肚子底端 -->
                        <ellipse cx="18.9" cy="94.4" rx="3.7" ry="3.9" fill="url(#mp-limb)"/>
                        <ellipse cx="17.8" cy="92.8" rx="1.5" ry="1.1" fill="#ffffff" opacity=".46" filter="url(#mp-blur2)"/>
                        <!-- 侧影：头顶偏左的圆滑大驼峰 + 右侧滚滚大肚子 + 左侧胸腹软褶 + 底部收窄，无尾巴 -->
                        <g clip-path="url(#mp-seal-clip-edge)">
                            <path d="M22.2 54.3 C26.6 54.6 30.8 59.6 33.2 65.6 C34.6 69.2 35.0 74.0 34.2 79.4 C33.2 84.6 29.6 89.6 24.2 91.8 C22.0 92.8 19.6 93.2 17.9 92.6 C15.9 91.0 14.2 85.2 14.4 78.4 C14.5 75.2 14.1 71.4 14.2 68.0 C14.4 63.2 16.2 58.4 19.2 55.8 C20.2 54.9 21.2 54.4 22.2 54.3 Z" fill="url(#mp-seal-edge)"/>
                            <!-- 头顶和背脊左上柔光 -->
                            <ellipse cx="20.0" cy="61.2" rx="3.5" ry="5.6" fill="#ffffff" opacity=".56" filter="url(#mp-blur)"/>
                            <!-- 右侧大肚子鼓面高光 -->
                            <ellipse cx="27.0" cy="70.8" rx="5.4" ry="8.6" fill="#fffdf8" opacity=".48" filter="url(#mp-blur)"/>
                            <!-- 大肚子右下体积阴影 -->
                            <ellipse cx="30.6" cy="83.2" rx="4.0" ry="7.2" fill="#c7aa86" opacity=".34" filter="url(#mp-blur)"/>
                            <!-- 左侧胸腹软褶：一道浅浅的凹窝阴影 + 右侧鼓起的小高光 -->
                            <ellipse cx="16.6" cy="74.4" rx="1.45" ry="5.5" fill="#d1b99c" opacity=".34" filter="url(#mp-blur)"/>
                            <ellipse cx="19.0" cy="76.0" rx="2.3" ry="5.4" fill="#fffdf8" opacity=".34" filter="url(#mp-blur)"/>
                            <path d="M16.9 68.9 C15.6 73.0 15.8 77.6 17.6 81.4" fill="none" stroke="#c9af90" stroke-width=".62" stroke-linecap="round" opacity=".34" filter="url(#mp-blur2)"/>
                            <!-- 肚子底部阴影 -->
                            <ellipse cx="22.4" cy="89.8" rx="7.6" ry="2.6" fill="#cdb699" opacity=".38" filter="url(#mp-blur)"/>
                        </g>
                        <!-- 底部接触阴影 -->
                        <ellipse cx="19.2" cy="98.0" rx="5.6" ry="1.8" fill="#75614d" opacity=".2" filter="url(#mp-blur)"/>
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
                <svg class="mp-charm mp-charm-catstack" viewBox="0 0 48 120" aria-hidden="true" hidden>
                    <defs>
                        <linearGradient id="mpct-topGrad" x1=".42" y1="0" x2=".56" y2="1">
                            <stop offset="0" stop-color="#f58a17"/><stop offset=".14" stop-color="#fb9622"/>
                            <stop offset=".32" stop-color="#fda028"/><stop offset=".50" stop-color="#ffab35"/>
                            <stop offset=".66" stop-color="#ffb84f"/><stop offset=".76" stop-color="#fdca7e"/>
                            <stop offset=".84" stop-color="#f7d2a8"/><stop offset=".92" stop-color="#fbd9b2"/>
                            <stop offset="1" stop-color="#fbd9b2"/>
                        </linearGradient>
                        <linearGradient id="mpct-midGrad" x1=".38" y1="0" x2=".58" y2="1">
                            <stop offset="0" stop-color="#fbc9a4"/><stop offset=".34" stop-color="#fdd2ac"/>
                            <stop offset=".60" stop-color="#fdd3ab"/><stop offset=".84" stop-color="#fdd9b5"/>
                            <stop offset="1" stop-color="#f8d4b0"/>
                        </linearGradient>
                        <linearGradient id="mpct-botGrad" x1=".12" y1="0" x2=".86" y2="1">
                            <stop offset="0" stop-color="#835a45"/><stop offset=".22" stop-color="#96705a"/>
                            <stop offset=".48" stop-color="#a1775f"/><stop offset=".72" stop-color="#aa8068"/>
                            <stop offset="1" stop-color="#b48c73"/>
                        </linearGradient>
                        <linearGradient id="mpct-tailTop" x1="0" y1=".2" x2="1" y2=".55">
                            <stop offset="0" stop-color="#e59048"/><stop offset=".5" stop-color="#db7d38"/>
                            <stop offset="1" stop-color="#e0812c"/>
                        </linearGradient>
                        <linearGradient id="mpct-tailMid" x1="0" y1=".2" x2="1" y2=".55">
                            <stop offset="0" stop-color="#e6914a"/><stop offset=".5" stop-color="#d97e3b"/>
                            <stop offset="1" stop-color="#d28340"/>
                        </linearGradient>
                        <linearGradient id="mpct-tailBot" x1="0" y1=".2" x2="1" y2=".55">
                            <stop offset="0" stop-color="#6f5140"/><stop offset=".5" stop-color="#7a5a47"/>
                            <stop offset="1" stop-color="#8a6852"/>
                        </linearGradient>
                        <radialGradient id="mpct-eye" cx=".62" cy=".24" r=".9">
                            <stop offset="0" stop-color="#b07b62"/><stop offset=".3" stop-color="#8a5744"/>
                            <stop offset=".66" stop-color="#6b4133"/><stop offset="1" stop-color="#55332a"/>
                        </radialGradient>
                        <radialGradient id="mpct-eyeD" cx=".62" cy=".24" r=".9">
                            <stop offset="0" stop-color="#8a6050"/><stop offset=".3" stop-color="#684335"/>
                            <stop offset=".66" stop-color="#4b2d24"/><stop offset="1" stop-color="#361d18"/>
                        </radialGradient>
                        <radialGradient id="mpct-bead" cx=".34" cy=".26" r=".86">
                            <stop offset="0" stop-color="#fff6e0"/><stop offset=".28" stop-color="#f5dcaa"/>
                            <stop offset=".58" stop-color="#dcb173"/><stop offset=".84" stop-color="#aa7c45"/><stop offset="1" stop-color="#704c28"/>
                        </radialGradient>
                        <linearGradient id="mpct-metal" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stop-color="#fff5da"/><stop offset=".24" stop-color="#eac888"/>
                            <stop offset=".5" stop-color="#a97b3f"/><stop offset=".76" stop-color="#e8c380"/><stop offset="1" stop-color="#7d572c"/>
                        </linearGradient>
                        <filter id="mpct-furT" x="-10%" y="-8%" width="120%" height="116%" color-interpolation-filters="sRGB">
                            <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="7" result="n"/>
                            <feDisplacementMap in="SourceGraphic" in2="n" scale=".44" xChannelSelector="R" yChannelSelector="G"/>
                        </filter>
                        <filter id="mpct-furM" x="-10%" y="-8%" width="120%" height="116%" color-interpolation-filters="sRGB">
                            <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="19" result="n"/>
                            <feDisplacementMap in="SourceGraphic" in2="n" scale=".44" xChannelSelector="R" yChannelSelector="G"/>
                        </filter>
                        <filter id="mpct-furB" x="-10%" y="-8%" width="120%" height="116%" color-interpolation-filters="sRGB">
                            <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="31" result="n"/>
                            <feDisplacementMap in="SourceGraphic" in2="n" scale=".44" xChannelSelector="R" yChannelSelector="G"/>
                        </filter>
                        <filter id="mpct-furTail" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
                            <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="2" seed="43" result="n"/>
                            <feDisplacementMap in="SourceGraphic" in2="n" scale=".55" xChannelSelector="R" yChannelSelector="G"/>
                        </filter>
                        <filter id="mpct-grain" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
                            <feTurbulence type="fractalNoise" baseFrequency="1.65 1.95" numOctaves="2" seed="5" result="t"/>
                            <feColorMatrix in="t" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.25  0 0 0 0 0.10  0 0 2.4 0 -1.16" result="d"/>
                            <feComposite in="d" in2="SourceGraphic" operator="in"/>
                        </filter>
                        <filter id="mpct-grainL" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
                            <feTurbulence type="fractalNoise" baseFrequency="1.75 2.05" numOctaves="2" seed="23" result="t"/>
                            <feColorMatrix in="t" type="matrix" values="0 0 0 0 1  0 0 0 0 0.93  0 0 0 0 0.78  0 0 2.4 0 -1.16" result="d"/>
                            <feComposite in="d" in2="SourceGraphic" operator="in"/>
                        </filter>
                        <filter id="mpct-b26" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation="2.6"/></filter>
                        <filter id="mpct-b20" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation="2.0"/></filter>
                        <filter id="mpct-b14" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation="1.4"/></filter>
                        <filter id="mpct-b10" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation="1.0"/></filter>
                        <filter id="mpct-b06" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation=".6"/></filter>
                        <filter id="mpct-b04" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation=".4"/></filter>
                        <clipPath id="mpct-clipTop"><path d="M12.73 65.22 C12.6 65.19 12.47 65.15 12.35 65.1 C12.22 65.05 12.1 64.99 11.99 64.93 C11.87 64.87 11.75 64.8 11.64 64.73 C11.52 64.66 11.41 64.59 11.3 64.52 C11.19 64.44 11.08 64.37 10.97 64.3 C10.86 64.22 10.75 64.15 10.64 64.07 C10.53 64 10.42 63.92 10.31 63.84 C10.21 63.76 10.1 63.68 10 63.59 C9.9 63.5 9.8 63.41 9.7 63.32 C9.61 63.22 9.52 63.13 9.44 63.02 C9.35 62.92 9.27 62.81 9.2 62.7 C9.13 62.59 9.06 62.47 8.99 62.36 C8.93 62.24 8.87 62.12 8.81 62 C8.76 61.88 8.7 61.76 8.65 61.63 C8.6 61.51 8.56 61.38 8.51 61.26 C8.47 61.13 8.44 61 8.4 60.87 C8.37 60.74 8.34 60.61 8.31 60.48 C8.28 60.35 8.26 60.22 8.24 60.09 C8.21 59.96 8.19 59.83 8.17 59.7 C8.14 59.56 8.12 59.43 8.11 59.3 C8.09 59.17 8.08 59.03 8.06 58.9 C8.05 58.77 8.04 58.64 8.03 58.5 C8.02 58.37 8.01 58.24 8 58.1 C8 57.97 7.99 57.84 7.99 57.7 C7.98 57.57 7.98 57.44 7.98 57.3 C7.98 57.17 7.98 57.04 7.99 56.9 C7.99 56.77 7.99 56.64 7.99 56.5 C8 56.37 8 56.24 8 56.1 C8.01 55.97 8.01 55.84 8.02 55.7 C8.02 55.57 8.03 55.44 8.03 55.3 C8.04 55.17 8.05 55.04 8.06 54.9 C8.07 54.77 8.08 54.64 8.09 54.5 C8.1 54.37 8.11 54.24 8.13 54.11 C8.14 53.97 8.15 53.84 8.17 53.71 C8.18 53.58 8.2 53.44 8.22 53.31 C8.23 53.18 8.25 53.05 8.27 52.92 C8.3 52.78 8.32 52.65 8.35 52.52 C8.39 52.39 8.44 52.27 8.49 52.15 C8.54 52.02 8.59 51.9 8.65 51.78 C8.71 51.66 8.79 51.55 8.84 51.43 C8.89 51.31 8.91 51.17 8.95 51.05 C8.98 50.92 9 50.78 9.04 50.66 C9.09 50.54 9.18 50.43 9.23 50.31 C9.29 50.19 9.33 50.06 9.37 49.93 C9.4 49.81 9.39 49.66 9.46 49.55 C9.52 49.44 9.65 49.37 9.76 49.29 C9.86 49.21 9.99 49.15 10.1 49.08 C10.21 49.01 10.33 48.94 10.42 48.84 C10.51 48.75 10.57 48.62 10.64 48.51 C10.71 48.39 10.77 48.27 10.84 48.16 C10.92 48.06 11 47.95 11.09 47.85 C11.17 47.75 11.26 47.64 11.35 47.54 C11.43 47.44 11.52 47.34 11.61 47.25 C11.71 47.15 11.8 47.05 11.89 46.96 C11.98 46.86 12.08 46.77 12.17 46.68 C12.27 46.58 12.36 46.49 12.46 46.39 C12.55 46.3 12.65 46.2 12.74 46.11 C12.83 46.01 12.93 45.92 13.01 45.81 C13.09 45.7 13.14 45.58 13.2 45.46 C13.27 45.35 13.33 45.23 13.41 45.13 C13.5 45.02 13.61 44.94 13.71 44.86 C13.81 44.77 13.92 44.7 14.03 44.62 C14.14 44.54 14.25 44.46 14.36 44.39 C14.47 44.31 14.58 44.24 14.69 44.17 C14.8 44.1 14.92 44.02 15.03 43.95 C15.14 43.87 15.25 43.8 15.35 43.72 C15.46 43.64 15.57 43.56 15.68 43.49 C15.79 43.41 15.9 43.34 16.01 43.27 C16.13 43.2 16.24 43.13 16.36 43.07 C16.48 43.01 16.6 42.95 16.72 42.89 C16.84 42.83 16.96 42.78 17.09 42.73 C17.21 42.68 17.34 42.63 17.46 42.59 C17.59 42.55 17.72 42.52 17.85 42.48 C17.97 42.44 18.1 42.4 18.22 42.35 C18.35 42.3 18.46 42.23 18.58 42.17 C18.7 42.11 18.82 42.04 18.94 41.99 C19.06 41.94 19.19 41.89 19.32 41.86 C19.45 41.82 19.58 41.81 19.71 41.79 C19.84 41.77 19.98 41.77 20.11 41.76 C20.24 41.75 20.38 41.74 20.51 41.74 C20.64 41.73 20.78 41.72 20.91 41.72 C21.04 41.73 21.18 41.73 21.31 41.74 C21.44 41.76 21.57 41.8 21.7 41.83 C21.83 41.87 21.95 41.92 22.08 41.97 C22.2 42.01 22.33 42.05 22.46 42.09 C22.58 42.13 22.71 42.17 22.84 42.22 C22.96 42.26 23.09 42.3 23.22 42.34 C23.34 42.39 23.47 42.43 23.59 42.48 C23.72 42.52 23.84 42.57 23.97 42.61 C24.09 42.66 24.22 42.71 24.34 42.77 C24.46 42.82 24.58 42.89 24.69 42.95 C24.81 43.02 24.92 43.09 25.04 43.16 C25.15 43.23 25.26 43.34 25.38 43.36 C25.5 43.38 25.63 43.35 25.74 43.28 C25.84 43.22 25.89 43.06 25.99 42.97 C26.08 42.88 26.2 42.81 26.32 42.75 C26.43 42.68 26.56 42.63 26.68 42.58 C26.8 42.53 26.93 42.48 27.05 42.42 C27.17 42.37 27.3 42.32 27.42 42.27 C27.54 42.23 27.67 42.18 27.8 42.14 C27.92 42.09 28.05 42.05 28.17 42 C28.29 41.95 28.41 41.89 28.54 41.83 C28.66 41.78 28.77 41.71 28.89 41.65 C29.01 41.6 29.14 41.54 29.26 41.5 C29.39 41.46 29.52 41.43 29.65 41.41 C29.78 41.39 29.92 41.38 30.05 41.37 C30.18 41.36 30.32 41.35 30.45 41.35 C30.58 41.34 30.72 41.35 30.85 41.35 C30.98 41.36 31.12 41.37 31.25 41.38 C31.38 41.39 31.51 41.41 31.65 41.43 C31.78 41.45 31.91 41.47 32.04 41.5 C32.17 41.53 32.3 41.56 32.42 41.61 C32.55 41.66 32.67 41.71 32.79 41.78 C32.9 41.85 33.01 41.92 33.11 42.01 C33.21 42.1 33.28 42.22 33.38 42.31 C33.48 42.4 33.58 42.48 33.7 42.55 C33.81 42.61 33.95 42.65 34.06 42.71 C34.18 42.77 34.29 42.84 34.4 42.92 C34.51 43 34.6 43.1 34.7 43.19 C34.8 43.27 34.9 43.36 35.01 43.44 C35.11 43.53 35.22 43.61 35.32 43.69 C35.42 43.78 35.52 43.87 35.62 43.96 C35.72 44.05 35.8 44.15 35.89 44.25 C35.98 44.35 36.07 44.45 36.16 44.54 C36.26 44.64 36.36 44.72 36.46 44.81 C36.56 44.9 36.67 44.99 36.76 45.08 C36.85 45.18 36.93 45.28 37.01 45.39 C37.09 45.5 37.16 45.61 37.23 45.73 C37.3 45.84 37.37 45.95 37.43 46.07 C37.5 46.19 37.56 46.3 37.63 46.42 C37.69 46.54 37.76 46.65 37.83 46.77 C37.9 46.88 37.96 47 38.02 47.12 C38.09 47.23 38.14 47.36 38.2 47.48 C38.26 47.59 38.33 47.71 38.4 47.82 C38.47 47.94 38.55 48.04 38.62 48.16 C38.68 48.27 38.74 48.39 38.8 48.51 C38.86 48.63 38.91 48.75 38.98 48.87 C39.05 48.99 39.12 49.1 39.2 49.21 C39.27 49.32 39.34 49.43 39.41 49.54 C39.48 49.66 39.56 49.77 39.62 49.89 C39.69 50 39.75 50.12 39.8 50.24 C39.85 50.37 39.88 50.5 39.93 50.62 C39.97 50.75 40.02 50.87 40.06 51 C40.1 51.13 40.15 51.25 40.19 51.38 C40.24 51.5 40.29 51.63 40.33 51.75 C40.37 51.88 40.41 52.01 40.44 52.14 C40.48 52.27 40.5 52.4 40.52 52.53 C40.54 52.66 40.56 52.79 40.58 52.93 C40.6 53.06 40.62 53.19 40.64 53.32 C40.66 53.45 40.68 53.59 40.7 53.72 C40.71 53.85 40.73 53.98 40.75 54.11 C40.77 54.25 40.78 54.38 40.81 54.51 C40.83 54.64 40.86 54.77 40.88 54.9 C40.91 55.03 40.93 55.16 40.96 55.3 C40.98 55.43 41 55.56 41.01 55.69 C41.02 55.83 41.03 55.96 41.03 56.09 C41.03 56.23 41.03 56.36 41.02 56.49 C41 56.62 40.97 56.75 40.94 56.88 C40.91 57.01 40.88 57.14 40.85 57.27 C40.82 57.4 40.79 57.53 40.77 57.67 C40.75 57.8 40.74 57.93 40.73 58.06 C40.72 58.2 40.72 58.33 40.71 58.46 C40.69 58.6 40.67 58.73 40.64 58.86 C40.62 58.99 40.58 59.12 40.54 59.25 C40.5 59.37 40.46 59.5 40.41 59.62 C40.36 59.75 40.31 59.87 40.26 60 C40.21 60.12 40.16 60.24 40.1 60.36 C40.04 60.48 39.98 60.6 39.92 60.72 C39.86 60.84 39.79 60.95 39.73 61.07 C39.66 61.18 39.59 61.3 39.52 61.41 C39.45 61.53 39.38 61.64 39.31 61.75 C39.23 61.86 39.16 61.97 39.08 62.08 C39.01 62.19 38.92 62.29 38.85 62.4 C38.77 62.51 38.7 62.63 38.63 62.74 C38.56 62.85 38.49 62.97 38.42 63.08 C38.34 63.19 38.25 63.29 38.16 63.38 C38.06 63.48 37.96 63.56 37.85 63.64 C37.74 63.72 37.63 63.78 37.51 63.86 C37.4 63.93 37.29 64 37.19 64.09 C37.09 64.17 37.01 64.29 36.9 64.37 C36.8 64.45 36.69 64.54 36.57 64.59 C36.45 64.63 36.31 64.63 36.17 64.62 C36.04 64.62 35.91 64.6 35.78 64.58 C35.65 64.55 35.52 64.51 35.39 64.48 C35.26 64.44 35.13 64.4 35 64.37 C34.88 64.33 34.75 64.29 34.62 64.26 C34.49 64.22 34.36 64.19 34.23 64.17 C34.1 64.15 33.96 64.15 33.83 64.13 C33.7 64.12 33.57 64.09 33.44 64.07 C33.3 64.05 33.17 64.01 33.04 64 C32.91 63.98 32.78 63.98 32.64 63.99 C32.51 63.99 32.38 64.02 32.25 64.04 C32.11 64.05 31.98 64.07 31.85 64.08 C31.72 64.09 31.58 64.08 31.45 64.09 C31.32 64.09 31.18 64.1 31.05 64.12 C30.92 64.15 30.8 64.2 30.67 64.24 C30.54 64.28 30.42 64.34 30.29 64.37 C30.16 64.39 30.02 64.38 29.89 64.37 C29.76 64.35 29.63 64.31 29.5 64.3 C29.36 64.29 29.23 64.3 29.1 64.31 C28.97 64.33 28.84 64.37 28.71 64.4 C28.58 64.43 28.45 64.46 28.32 64.49 C28.19 64.52 28.06 64.56 27.93 64.59 C27.8 64.62 27.67 64.65 27.53 64.65 C27.4 64.66 27.27 64.63 27.14 64.62 C27 64.61 26.87 64.57 26.74 64.57 C26.61 64.56 26.47 64.56 26.34 64.57 C26.21 64.58 26.07 64.6 25.94 64.6 C25.81 64.6 25.67 64.59 25.54 64.58 C25.41 64.57 25.28 64.55 25.14 64.54 C25.01 64.52 24.88 64.51 24.74 64.5 C24.61 64.49 24.48 64.49 24.34 64.49 C24.21 64.48 24.08 64.48 23.95 64.47 C23.81 64.46 23.68 64.45 23.55 64.43 C23.41 64.42 23.28 64.41 23.15 64.38 C23.02 64.36 22.89 64.33 22.76 64.31 C22.63 64.28 22.5 64.24 22.37 64.22 C22.23 64.2 22.1 64.19 21.97 64.18 C21.83 64.18 21.7 64.19 21.57 64.18 C21.43 64.17 21.3 64.15 21.17 64.13 C21.04 64.1 20.92 64.05 20.79 64.02 C20.66 63.99 20.53 63.95 20.4 63.93 C20.26 63.91 20.13 63.9 20 63.89 C19.87 63.87 19.73 63.87 19.6 63.85 C19.47 63.84 19.34 63.81 19.2 63.79 C19.07 63.77 18.94 63.74 18.81 63.75 C18.68 63.76 18.54 63.79 18.42 63.83 C18.29 63.87 18.17 63.94 18.05 64 C17.93 64.05 17.81 64.11 17.7 64.18 C17.58 64.25 17.48 64.33 17.37 64.41 C17.26 64.49 17.15 64.57 17.04 64.64 C16.93 64.71 16.81 64.78 16.69 64.83 C16.57 64.89 16.44 64.93 16.31 64.96 C16.18 64.99 16.05 65 15.92 65.02 C15.78 65.03 15.65 65.04 15.52 65.05 C15.38 65.06 15.25 65.06 15.12 65.07 C14.98 65.07 14.85 65.08 14.72 65.09 C14.58 65.1 14.45 65.12 14.32 65.14 C14.19 65.16 14.06 65.18 13.92 65.2 C13.79 65.22 13.66 65.24 13.53 65.25 C13.39 65.26 13.26 65.27 13.13 65.26 C12.99 65.26 12.86 65.25 12.73 65.22 Z"/></clipPath>
                        <clipPath id="mpct-clipMid"><path d="M13.5 63.69 C13.38 63.74 13.25 63.79 13.13 63.84 C13.01 63.9 12.89 63.95 12.77 64.01 C12.65 64.07 12.53 64.13 12.41 64.19 C12.29 64.25 12.17 64.31 12.05 64.37 C11.94 64.44 11.81 64.49 11.7 64.56 C11.59 64.64 11.48 64.72 11.4 64.82 C11.33 64.93 11.31 65.07 11.26 65.19 C11.21 65.32 11.16 65.44 11.09 65.56 C11.02 65.67 10.93 65.77 10.84 65.87 C10.76 65.97 10.66 66.06 10.57 66.16 C10.47 66.25 10.38 66.35 10.29 66.44 C10.19 66.54 10.1 66.63 10 66.73 C9.91 66.82 9.82 66.92 9.74 67.02 C9.65 67.13 9.57 67.23 9.5 67.34 C9.42 67.45 9.35 67.57 9.28 67.68 C9.21 67.79 9.14 67.91 9.08 68.02 C9.01 68.14 8.95 68.26 8.89 68.37 C8.82 68.49 8.77 68.61 8.71 68.73 C8.65 68.85 8.6 68.98 8.55 69.1 C8.49 69.22 8.43 69.34 8.37 69.46 C8.32 69.58 8.26 69.7 8.21 69.82 C8.15 69.94 8.1 70.06 8.04 70.19 C7.99 70.31 7.95 70.44 7.9 70.56 C7.85 70.69 7.8 70.81 7.76 70.93 C7.72 71.06 7.68 71.19 7.64 71.32 C7.6 71.44 7.56 71.57 7.53 71.7 C7.49 71.83 7.47 71.96 7.44 72.09 C7.41 72.22 7.37 72.35 7.35 72.48 C7.32 72.61 7.29 72.74 7.27 72.87 C7.25 73 7.23 73.14 7.21 73.27 C7.19 73.4 7.17 73.53 7.16 73.66 C7.14 73.8 7.12 73.93 7.11 74.06 C7.1 74.19 7.09 74.33 7.08 74.46 C7.07 74.59 7.07 74.73 7.06 74.86 C7.06 74.99 7.06 75.13 7.06 75.26 C7.06 75.39 7.06 75.53 7.06 75.66 C7.07 75.79 7.07 75.93 7.08 76.06 C7.09 76.19 7.1 76.33 7.12 76.46 C7.13 76.59 7.15 76.72 7.16 76.85 C7.18 76.99 7.2 77.12 7.23 77.25 C7.26 77.38 7.29 77.51 7.32 77.64 C7.36 77.77 7.4 77.89 7.44 78.02 C7.49 78.15 7.53 78.27 7.58 78.4 C7.63 78.52 7.68 78.64 7.74 78.76 C7.8 78.88 7.86 79 7.92 79.12 C7.99 79.23 8.07 79.34 8.13 79.46 C8.19 79.58 8.24 79.7 8.27 79.83 C8.3 79.96 8.3 80.1 8.32 80.23 C8.33 80.36 8.33 80.5 8.36 80.63 C8.4 80.75 8.45 80.88 8.53 80.98 C8.62 81.08 8.74 81.15 8.85 81.22 C8.96 81.29 9.08 81.35 9.2 81.4 C9.32 81.46 9.45 81.51 9.57 81.56 C9.7 81.61 9.82 81.66 9.94 81.71 C10.07 81.76 10.19 81.8 10.32 81.85 C10.44 81.89 10.57 81.94 10.69 81.99 C10.82 82.04 10.94 82.09 11.06 82.14 C11.19 82.19 11.31 82.25 11.43 82.3 C11.55 82.35 11.67 82.41 11.79 82.46 C11.92 82.52 12.04 82.57 12.17 82.61 C12.29 82.65 12.42 82.68 12.55 82.7 C12.69 82.72 12.82 82.73 12.95 82.73 C13.08 82.72 13.22 82.69 13.35 82.67 C13.48 82.64 13.61 82.6 13.74 82.57 C13.86 82.53 13.99 82.49 14.11 82.44 C14.24 82.4 14.36 82.35 14.49 82.3 C14.61 82.25 14.74 82.2 14.86 82.16 C14.99 82.11 15.11 82.06 15.23 82.01 C15.36 81.96 15.48 81.91 15.61 81.87 C15.73 81.82 15.86 81.77 15.98 81.72 C16.11 81.68 16.23 81.63 16.36 81.59 C16.48 81.54 16.61 81.5 16.73 81.46 C16.86 81.41 16.99 81.37 17.11 81.33 C17.24 81.29 17.37 81.26 17.5 81.22 C17.63 81.19 17.76 81.15 17.89 81.12 C18.02 81.09 18.15 81.06 18.28 81.04 C18.41 81.02 18.54 81 18.67 80.98 C18.81 80.96 18.94 80.94 19.07 80.93 C19.2 80.92 19.34 80.93 19.47 80.93 C19.6 80.94 19.74 80.94 19.87 80.96 C20 80.97 20.13 81 20.26 81.03 C20.39 81.05 20.52 81.09 20.65 81.13 C20.78 81.16 20.91 81.2 21.03 81.24 C21.16 81.28 21.28 81.33 21.41 81.38 C21.53 81.42 21.66 81.46 21.79 81.51 C21.91 81.56 22.03 81.61 22.16 81.66 C22.28 81.7 22.41 81.75 22.53 81.8 C22.65 81.85 22.78 81.91 22.9 81.96 C23.02 82.01 23.14 82.07 23.26 82.12 C23.39 82.17 23.51 82.22 23.63 82.27 C23.76 82.32 23.88 82.37 24.01 82.42 C24.13 82.47 24.25 82.52 24.38 82.56 C24.51 82.6 24.63 82.64 24.76 82.68 C24.89 82.71 25.02 82.75 25.15 82.78 C25.28 82.81 25.41 82.84 25.54 82.87 C25.67 82.9 25.8 82.92 25.93 82.94 C26.06 82.96 26.2 82.98 26.33 82.99 C26.46 83.01 26.59 83.02 26.73 83.02 C26.86 83.02 26.99 83.02 27.13 83.01 C27.26 83 27.39 82.99 27.52 82.97 C27.66 82.95 27.79 82.93 27.92 82.91 C28.05 82.88 28.18 82.84 28.31 82.81 C28.44 82.78 28.57 82.74 28.69 82.71 C28.82 82.67 28.95 82.63 29.08 82.59 C29.21 82.56 29.33 82.52 29.46 82.48 C29.59 82.45 29.72 82.41 29.85 82.38 C29.98 82.34 30.1 82.3 30.23 82.27 C30.36 82.23 30.49 82.2 30.62 82.16 C30.75 82.12 30.87 82.08 31 82.04 C31.13 82 31.26 81.97 31.38 81.93 C31.51 81.89 31.64 81.85 31.77 81.81 C31.89 81.77 32.02 81.73 32.15 81.69 C32.28 81.66 32.41 81.62 32.53 81.59 C32.66 81.56 32.79 81.53 32.93 81.5 C33.06 81.48 33.19 81.45 33.32 81.44 C33.45 81.42 33.58 81.41 33.72 81.4 C33.85 81.39 33.98 81.39 34.12 81.4 C34.25 81.4 34.38 81.41 34.52 81.43 C34.65 81.45 34.78 81.48 34.91 81.52 C35.03 81.55 35.16 81.59 35.29 81.63 C35.42 81.67 35.54 81.72 35.67 81.75 C35.8 81.79 35.93 81.82 36.06 81.84 C36.19 81.87 36.32 81.89 36.45 81.9 C36.59 81.9 36.72 81.89 36.85 81.86 C36.98 81.84 37.11 81.8 37.23 81.75 C37.36 81.7 37.48 81.64 37.59 81.58 C37.71 81.51 37.82 81.44 37.92 81.34 C38.01 81.25 38.07 81.13 38.14 81.02 C38.22 80.9 38.28 80.79 38.35 80.67 C38.42 80.56 38.49 80.45 38.55 80.33 C38.62 80.21 38.68 80.09 38.74 79.97 C38.8 79.86 38.86 79.73 38.92 79.62 C38.98 79.5 39.04 79.38 39.11 79.26 C39.17 79.15 39.24 79.03 39.31 78.92 C39.37 78.8 39.44 78.69 39.5 78.57 C39.56 78.45 39.62 78.33 39.68 78.21 C39.73 78.09 39.78 77.97 39.83 77.84 C39.88 77.72 39.93 77.59 39.97 77.46 C40.01 77.34 40.05 77.21 40.09 77.08 C40.12 76.96 40.15 76.83 40.18 76.69 C40.21 76.56 40.24 76.43 40.26 76.3 C40.28 76.17 40.3 76.04 40.31 75.91 C40.33 75.77 40.34 75.64 40.35 75.51 C40.36 75.38 40.37 75.24 40.37 75.11 C40.37 74.98 40.38 74.84 40.37 74.71 C40.37 74.58 40.37 74.44 40.37 74.31 C40.36 74.18 40.36 74.04 40.35 73.91 C40.34 73.78 40.32 73.64 40.31 73.51 C40.3 73.38 40.28 73.25 40.27 73.11 C40.25 72.98 40.23 72.85 40.21 72.72 C40.19 72.59 40.18 72.45 40.16 72.32 C40.13 72.19 40.11 72.06 40.08 71.93 C40.05 71.8 40.03 71.67 40 71.54 C39.97 71.41 39.94 71.28 39.91 71.15 C39.88 71.02 39.84 70.89 39.8 70.76 C39.77 70.63 39.73 70.51 39.69 70.38 C39.65 70.25 39.62 70.12 39.58 70 C39.53 69.87 39.49 69.74 39.45 69.62 C39.4 69.49 39.35 69.37 39.3 69.24 C39.25 69.12 39.21 68.99 39.16 68.87 C39.11 68.75 39.06 68.62 39 68.5 C38.95 68.38 38.9 68.26 38.84 68.14 C38.79 68.01 38.73 67.89 38.67 67.77 C38.61 67.65 38.55 67.54 38.49 67.42 C38.43 67.3 38.36 67.18 38.29 67.07 C38.23 66.95 38.16 66.84 38.09 66.73 C38.02 66.61 37.94 66.5 37.87 66.39 C37.79 66.28 37.71 66.18 37.63 66.07 C37.55 65.96 37.47 65.86 37.4 65.75 C37.32 65.64 37.24 65.53 37.18 65.41 C37.11 65.3 37.04 65.18 36.99 65.06 C36.94 64.94 36.9 64.81 36.85 64.68 C36.81 64.56 36.79 64.42 36.72 64.31 C36.66 64.19 36.58 64.08 36.48 64 C36.38 63.92 36.24 63.87 36.12 63.82 C36 63.76 35.87 63.72 35.75 63.67 C35.62 63.62 35.5 63.58 35.37 63.54 C35.24 63.51 35.11 63.47 34.98 63.44 C34.85 63.4 34.72 63.37 34.59 63.35 C34.46 63.32 34.33 63.29 34.2 63.27 C34.07 63.24 33.94 63.22 33.81 63.2 C33.68 63.18 33.55 63.16 33.41 63.14 C33.28 63.12 33.15 63.1 33.02 63.08 C32.88 63.07 32.75 63.05 32.62 63.04 C32.49 63.02 32.35 63 32.22 62.99 C32.09 62.98 31.96 62.97 31.82 62.95 C31.69 62.94 31.56 62.93 31.43 62.92 C31.29 62.91 31.16 62.91 31.03 62.9 C30.89 62.89 30.76 62.88 30.63 62.87 C30.49 62.86 30.36 62.86 30.23 62.85 C30.09 62.84 29.96 62.84 29.83 62.83 C29.69 62.83 29.56 62.83 29.43 62.82 C29.3 62.82 29.16 62.82 29.03 62.82 C28.9 62.82 28.76 62.81 28.63 62.81 C28.5 62.81 28.36 62.81 28.23 62.81 C28.1 62.81 27.96 62.82 27.83 62.82 C27.7 62.82 27.56 62.82 27.43 62.82 C27.3 62.82 27.16 62.82 27.03 62.82 C26.9 62.83 26.76 62.83 26.63 62.83 C26.5 62.84 26.36 62.84 26.23 62.84 C26.1 62.84 25.96 62.85 25.83 62.85 C25.7 62.85 25.56 62.86 25.43 62.87 C25.3 62.87 25.16 62.87 25.03 62.87 C24.9 62.88 24.76 62.88 24.63 62.88 C24.5 62.89 24.36 62.89 24.23 62.89 C24.1 62.89 23.96 62.9 23.83 62.9 C23.7 62.9 23.56 62.91 23.43 62.91 C23.3 62.91 23.16 62.92 23.03 62.92 C22.9 62.92 22.76 62.93 22.63 62.93 C22.5 62.93 22.36 62.94 22.23 62.94 C22.1 62.94 21.96 62.94 21.83 62.94 C21.7 62.94 21.56 62.95 21.43 62.95 C21.3 62.95 21.17 62.96 21.03 62.96 C20.9 62.96 20.77 62.96 20.63 62.96 C20.5 62.97 20.37 62.97 20.23 62.97 C20.1 62.97 19.97 62.98 19.83 62.98 C19.7 62.98 19.57 62.98 19.43 62.98 C19.3 62.98 19.17 62.99 19.03 62.99 C18.9 62.99 18.77 63 18.63 63 C18.5 63.01 18.37 63.01 18.23 63.01 C18.1 63.02 17.97 63.02 17.83 63.03 C17.7 63.04 17.57 63.04 17.43 63.05 C17.3 63.06 17.17 63.07 17.03 63.08 C16.9 63.09 16.77 63.09 16.64 63.11 C16.5 63.12 16.37 63.13 16.24 63.14 C16.11 63.15 15.97 63.17 15.84 63.18 C15.71 63.2 15.58 63.22 15.44 63.24 C15.31 63.26 15.18 63.27 15.05 63.29 C14.92 63.31 14.79 63.34 14.66 63.37 C14.52 63.4 14.39 63.43 14.27 63.46 C14.14 63.49 14.01 63.53 13.88 63.56 C13.75 63.6 13.62 63.64 13.5 63.69 Z"/></clipPath>
                        <clipPath id="mpct-clipBot"><path d="M14.72 81.66 C14.59 81.7 14.46 81.73 14.34 81.77 C14.21 81.81 14.08 81.84 13.95 81.88 C13.82 81.91 13.69 81.95 13.56 81.99 C13.44 82.02 13.31 82.06 13.18 82.1 C13.05 82.14 12.92 82.18 12.8 82.22 C12.67 82.26 12.54 82.3 12.42 82.35 C12.29 82.39 12.17 82.44 12.04 82.49 C11.92 82.53 11.79 82.58 11.67 82.64 C11.55 82.69 11.43 82.74 11.31 82.8 C11.19 82.86 11.07 82.92 10.95 82.98 C10.83 83.04 10.71 83.1 10.6 83.17 C10.48 83.23 10.36 83.3 10.25 83.37 C10.14 83.45 10.03 83.52 9.92 83.6 C9.82 83.68 9.71 83.77 9.61 83.86 C9.51 83.94 9.42 84.04 9.32 84.13 C9.23 84.23 9.14 84.33 9.05 84.43 C8.97 84.53 8.88 84.63 8.79 84.73 C8.71 84.83 8.62 84.94 8.54 85.04 C8.46 85.15 8.38 85.26 8.32 85.37 C8.25 85.49 8.19 85.61 8.14 85.73 C8.1 85.86 8.07 85.99 8.05 86.12 C8.03 86.25 8.02 86.39 8.01 86.52 C8 86.65 8 86.79 8 86.92 C8.01 87.05 8.04 87.19 8.05 87.32 C8.06 87.45 8.09 87.58 8.09 87.72 C8.09 87.85 8.08 87.98 8.07 88.12 C8.06 88.25 8.03 88.38 8.01 88.51 C7.99 88.64 7.97 88.78 7.95 88.91 C7.93 89.04 7.91 89.17 7.89 89.3 C7.88 89.44 7.86 89.57 7.84 89.7 C7.82 89.83 7.81 89.97 7.79 90.1 C7.77 90.23 7.76 90.36 7.75 90.5 C7.74 90.63 7.73 90.76 7.72 90.9 C7.71 91.03 7.71 91.16 7.71 91.3 C7.71 91.43 7.71 91.56 7.71 91.7 C7.72 91.83 7.72 91.96 7.73 92.1 C7.74 92.23 7.75 92.36 7.77 92.5 C7.78 92.63 7.8 92.76 7.82 92.89 C7.84 93.02 7.86 93.16 7.89 93.29 C7.92 93.42 7.95 93.55 7.98 93.68 C8.01 93.81 8.05 93.93 8.09 94.06 C8.13 94.19 8.17 94.32 8.22 94.44 C8.26 94.57 8.31 94.69 8.35 94.82 C8.4 94.94 8.45 95.07 8.51 95.19 C8.56 95.31 8.61 95.43 8.67 95.55 C8.73 95.67 8.79 95.79 8.86 95.91 C8.93 96.02 9 96.13 9.08 96.24 C9.15 96.35 9.23 96.46 9.31 96.56 C9.4 96.67 9.48 96.77 9.57 96.87 C9.66 96.97 9.74 97.07 9.83 97.17 C9.92 97.27 10.01 97.37 10.11 97.46 C10.2 97.56 10.3 97.65 10.39 97.75 C10.49 97.84 10.59 97.93 10.69 98.02 C10.79 98.1 10.89 98.19 11 98.27 C11.1 98.35 11.21 98.43 11.32 98.51 C11.43 98.58 11.54 98.66 11.65 98.74 C11.76 98.81 11.87 98.89 11.98 98.96 C12.09 99.04 12.2 99.12 12.3 99.2 C12.41 99.27 12.52 99.35 12.63 99.43 C12.74 99.51 12.85 99.58 12.96 99.66 C13.07 99.74 13.18 99.81 13.29 99.89 C13.4 99.96 13.51 100.04 13.62 100.11 C13.73 100.18 13.85 100.25 13.96 100.32 C14.08 100.39 14.19 100.45 14.31 100.51 C14.43 100.58 14.55 100.63 14.67 100.69 C14.79 100.74 14.92 100.79 15.04 100.84 C15.16 100.89 15.29 100.94 15.41 100.99 C15.54 101.03 15.67 101.07 15.79 101.11 C15.92 101.16 16.05 101.2 16.17 101.24 C16.3 101.28 16.43 101.32 16.56 101.36 C16.68 101.4 16.81 101.44 16.94 101.47 C17.07 101.51 17.2 101.55 17.32 101.59 C17.45 101.62 17.58 101.66 17.71 101.69 C17.84 101.73 17.97 101.76 18.1 101.8 C18.23 101.83 18.36 101.86 18.48 101.9 C18.61 101.93 18.74 101.96 18.87 101.99 C19 102.02 19.13 102.05 19.26 102.08 C19.39 102.11 19.52 102.14 19.65 102.17 C19.79 102.19 19.92 102.22 20.05 102.24 C20.18 102.27 20.31 102.29 20.44 102.31 C20.57 102.33 20.71 102.34 20.84 102.36 C20.97 102.37 21.11 102.39 21.24 102.4 C21.37 102.41 21.5 102.42 21.64 102.43 C21.77 102.44 21.9 102.44 22.04 102.45 C22.17 102.46 22.3 102.46 22.44 102.47 C22.57 102.48 22.7 102.48 22.84 102.49 C22.97 102.5 23.1 102.5 23.24 102.51 C23.37 102.51 23.5 102.52 23.64 102.52 C23.77 102.53 23.9 102.53 24.04 102.53 C24.17 102.53 24.3 102.53 24.44 102.53 C24.57 102.53 24.7 102.53 24.84 102.53 C24.97 102.53 25.11 102.53 25.24 102.52 C25.37 102.52 25.51 102.51 25.64 102.51 C25.77 102.5 25.91 102.49 26.04 102.48 C26.17 102.47 26.3 102.46 26.44 102.45 C26.57 102.44 26.7 102.43 26.84 102.42 C26.97 102.4 27.1 102.39 27.23 102.37 C27.37 102.36 27.5 102.34 27.63 102.32 C27.76 102.3 27.9 102.28 28.03 102.26 C28.16 102.24 28.29 102.22 28.42 102.2 C28.55 102.18 28.69 102.16 28.82 102.13 C28.95 102.11 29.08 102.09 29.21 102.07 C29.34 102.04 29.48 102.02 29.61 101.99 C29.74 101.97 29.87 101.94 30 101.91 C30.13 101.88 30.26 101.85 30.39 101.82 C30.52 101.78 30.64 101.75 30.77 101.71 C30.9 101.68 31.03 101.64 31.16 101.61 C31.29 101.57 31.42 101.54 31.55 101.5 C31.68 101.47 31.8 101.43 31.93 101.39 C32.06 101.35 32.18 101.3 32.31 101.26 C32.43 101.21 32.56 101.16 32.68 101.11 C32.8 101.05 32.92 101 33.04 100.94 C33.16 100.88 33.29 100.83 33.4 100.77 C33.52 100.71 33.64 100.64 33.76 100.58 C33.87 100.51 33.98 100.43 34.09 100.36 C34.2 100.29 34.31 100.21 34.42 100.14 C34.54 100.06 34.65 100 34.77 99.93 C34.88 99.86 35 99.8 35.12 99.73 C35.23 99.67 35.35 99.6 35.46 99.53 C35.58 99.46 35.69 99.39 35.79 99.31 C35.9 99.23 36 99.14 36.1 99.05 C36.21 98.97 36.3 98.88 36.4 98.79 C36.5 98.7 36.61 98.61 36.7 98.52 C36.8 98.43 36.9 98.34 36.99 98.24 C37.08 98.15 37.17 98.04 37.25 97.94 C37.34 97.84 37.41 97.73 37.5 97.62 C37.58 97.52 37.66 97.41 37.74 97.31 C37.83 97.2 37.91 97.1 37.99 96.99 C38.07 96.88 38.14 96.77 38.22 96.66 C38.29 96.55 38.37 96.44 38.44 96.33 C38.52 96.22 38.59 96.11 38.66 96 C38.73 95.88 38.8 95.77 38.87 95.66 C38.94 95.54 39.01 95.43 39.07 95.31 C39.14 95.19 39.2 95.08 39.26 94.96 C39.32 94.84 39.39 94.72 39.42 94.59 C39.44 94.46 39.43 94.32 39.43 94.19 C39.44 94.06 39.43 93.92 39.45 93.79 C39.47 93.66 39.52 93.53 39.56 93.41 C39.6 93.28 39.66 93.16 39.7 93.03 C39.75 92.91 39.8 92.78 39.83 92.66 C39.86 92.53 39.88 92.39 39.89 92.26 C39.91 92.13 39.92 91.99 39.93 91.86 C39.94 91.73 39.94 91.59 39.95 91.46 C39.96 91.33 39.96 91.19 39.96 91.06 C39.96 90.93 39.96 90.79 39.96 90.66 C39.96 90.53 39.96 90.39 39.96 90.26 C39.96 90.13 39.96 89.99 39.97 89.86 C39.97 89.73 39.97 89.59 39.96 89.46 C39.96 89.33 39.95 89.19 39.93 89.06 C39.92 88.93 39.9 88.8 39.89 88.66 C39.87 88.53 39.86 88.4 39.84 88.27 C39.82 88.13 39.81 88 39.78 87.87 C39.76 87.74 39.74 87.61 39.7 87.48 C39.67 87.35 39.63 87.22 39.6 87.09 C39.56 86.96 39.52 86.83 39.48 86.71 C39.45 86.58 39.41 86.45 39.37 86.32 C39.34 86.19 39.3 86.07 39.26 85.94 C39.22 85.81 39.18 85.68 39.14 85.56 C39.09 85.43 39.04 85.31 38.99 85.19 C38.93 85.06 38.87 84.95 38.81 84.83 C38.76 84.7 38.7 84.58 38.65 84.46 C38.59 84.34 38.54 84.22 38.49 84.09 C38.43 83.97 38.38 83.85 38.32 83.73 C38.26 83.61 38.2 83.49 38.13 83.38 C38.07 83.26 38 83.14 37.93 83.03 C37.86 82.92 37.79 82.8 37.71 82.7 C37.63 82.59 37.55 82.49 37.46 82.39 C37.37 82.29 37.27 82.19 37.18 82.1 C37.08 82.01 36.98 81.92 36.88 81.83 C36.78 81.74 36.68 81.66 36.57 81.58 C36.46 81.5 36.36 81.42 36.25 81.34 C36.14 81.26 36.04 81.17 35.92 81.11 C35.81 81.04 35.68 80.99 35.56 80.94 C35.43 80.9 35.3 80.87 35.17 80.84 C35.04 80.81 34.91 80.79 34.78 80.76 C34.65 80.73 34.52 80.69 34.39 80.66 C34.26 80.63 34.14 80.59 34.01 80.55 C33.88 80.52 33.75 80.49 33.62 80.46 C33.49 80.43 33.36 80.41 33.22 80.39 C33.09 80.38 32.96 80.37 32.82 80.37 C32.69 80.37 32.56 80.38 32.42 80.38 C32.29 80.39 32.16 80.41 32.02 80.43 C31.89 80.44 31.76 80.47 31.63 80.49 C31.5 80.51 31.37 80.54 31.24 80.57 C31.11 80.6 30.98 80.64 30.85 80.68 C30.72 80.71 30.6 80.76 30.47 80.8 C30.34 80.84 30.22 80.88 30.09 80.93 C29.96 80.97 29.84 81.02 29.71 81.06 C29.59 81.1 29.46 81.15 29.33 81.19 C29.21 81.23 29.08 81.27 28.95 81.31 C28.83 81.35 28.7 81.4 28.57 81.44 C28.45 81.48 28.32 81.53 28.2 81.57 C28.07 81.62 27.94 81.66 27.82 81.7 C27.69 81.74 27.56 81.78 27.43 81.81 C27.3 81.84 27.17 81.87 27.04 81.89 C26.91 81.91 26.77 81.92 26.64 81.92 C26.51 81.93 26.37 81.93 26.24 81.93 C26.11 81.93 25.97 81.92 25.84 81.91 C25.71 81.89 25.57 81.88 25.44 81.86 C25.31 81.84 25.18 81.82 25.05 81.79 C24.92 81.76 24.79 81.72 24.66 81.68 C24.53 81.64 24.41 81.6 24.28 81.55 C24.16 81.5 24.04 81.45 23.91 81.4 C23.79 81.35 23.67 81.3 23.54 81.25 C23.42 81.21 23.29 81.16 23.16 81.12 C23.04 81.07 22.92 81.02 22.79 80.97 C22.67 80.93 22.54 80.88 22.42 80.83 C22.29 80.78 22.17 80.73 22.04 80.69 C21.92 80.64 21.79 80.6 21.66 80.56 C21.54 80.52 21.41 80.49 21.28 80.45 C21.15 80.42 21.02 80.39 20.89 80.36 C20.76 80.33 20.63 80.3 20.5 80.28 C20.36 80.26 20.23 80.24 20.1 80.23 C19.97 80.22 19.83 80.21 19.7 80.21 C19.57 80.21 19.43 80.21 19.3 80.23 C19.17 80.24 19.04 80.27 18.91 80.3 C18.78 80.32 18.65 80.36 18.52 80.4 C18.39 80.44 18.26 80.48 18.14 80.52 C18.01 80.56 17.88 80.6 17.75 80.64 C17.63 80.68 17.5 80.72 17.37 80.76 C17.25 80.81 17.12 80.86 17 80.91 C16.87 80.95 16.75 81 16.63 81.05 C16.5 81.1 16.38 81.14 16.25 81.19 C16.12 81.23 16 81.27 15.87 81.31 C15.74 81.35 15.61 81.39 15.49 81.43 C15.36 81.47 15.23 81.51 15.1 81.55 C14.98 81.58 14.85 81.62 14.72 81.66 Z"/></clipPath>
                        <clipPath id="mpct-clipTailTop"><path d="M9.22 58.48 C9.23 58.62 9.24 58.75 9.25 58.88 C9.25 59.01 9.26 59.15 9.25 59.28 C9.25 59.41 9.25 59.54 9.24 59.68 C9.23 59.81 9.22 59.94 9.2 60.07 C9.18 60.2 9.16 60.33 9.13 60.46 C9.11 60.59 9.08 60.72 9.04 60.85 C9.01 60.98 8.97 61.11 8.93 61.23 C8.89 61.36 8.84 61.48 8.79 61.6 C8.74 61.73 8.68 61.85 8.62 61.96 C8.56 62.08 8.49 62.2 8.42 62.31 C8.35 62.42 8.28 62.53 8.2 62.64 C8.12 62.74 8.04 62.85 7.95 62.95 C7.86 63.04 7.77 63.14 7.67 63.23 C7.57 63.32 7.47 63.4 7.36 63.48 C7.25 63.56 7.14 63.63 7.03 63.69 C6.91 63.76 6.79 63.82 6.67 63.87 C6.55 63.92 6.42 63.96 6.29 64 C6.17 64.03 6.04 64.06 5.9 64.08 C5.77 64.1 5.64 64.11 5.51 64.11 C5.38 64.11 5.24 64.1 5.11 64.08 C4.98 64.07 4.85 64.04 4.72 64.01 C4.59 63.98 4.47 63.94 4.34 63.89 C4.22 63.84 4.1 63.79 3.98 63.73 C3.86 63.67 3.75 63.6 3.64 63.53 C3.52 63.46 3.42 63.38 3.31 63.3 C3.21 63.21 3.11 63.12 3.01 63.03 C2.92 62.94 2.83 62.85 2.74 62.75 C2.65 62.65 2.57 62.54 2.49 62.44 C2.41 62.33 2.33 62.22 2.26 62.11 C2.19 62 2.12 61.89 2.06 61.77 C1.99 61.65 1.93 61.54 1.88 61.42 C1.82 61.3 1.77 61.17 1.72 61.05 C1.67 60.93 1.63 60.8 1.59 60.68 C1.55 60.55 1.51 60.42 1.48 60.29 C1.44 60.17 1.42 60.04 1.39 59.91 C1.37 59.78 1.34 59.64 1.33 59.51 C1.31 59.38 1.29 59.25 1.28 59.12 C1.27 58.99 1.27 58.85 1.27 58.72 C1.26 58.59 1.26 58.46 1.27 58.32 C1.28 58.19 1.29 58.06 1.3 57.93 C1.31 57.79 1.33 57.66 1.35 57.53 C1.37 57.4 1.4 57.27 1.43 57.14 C1.46 57.01 1.49 56.88 1.53 56.76 C1.57 56.63 1.61 56.51 1.66 56.38 C1.71 56.26 1.76 56.14 1.81 56.02 C1.87 55.9 1.93 55.78 1.99 55.66 C2.06 55.55 2.13 55.43 2.2 55.32 C2.28 55.21 2.36 55.11 2.44 55.01 C2.53 54.9 2.62 54.8 2.71 54.71 C2.8 54.62 2.9 54.53 3 54.44 C3.11 54.36 3.21 54.28 3.32 54.21 C3.43 54.14 3.55 54.07 3.67 54.01 C3.79 53.95 3.91 53.9 4.04 53.86 C4.16 53.82 4.29 53.78 4.42 53.75 C4.55 53.73 4.68 53.71 4.81 53.7 C4.95 53.69 5.08 53.69 5.21 53.7 C5.34 53.7 5.48 53.72 5.61 53.75 C5.74 53.77 5.86 53.8 5.99 53.84 C6.12 53.88 6.24 53.93 6.36 53.98 C6.48 54.04 6.6 54.1 6.72 54.17 C6.83 54.23 6.94 54.31 7.05 54.38 C7.16 54.46 7.26 54.54 7.36 54.63 C7.46 54.72 7.55 54.81 7.65 54.91 C7.74 55 7.83 55.1 7.91 55.21 C7.99 55.31 8.07 55.41 8.15 55.52 C8.22 55.63 8.3 55.74 8.36 55.86 C8.43 55.97 8.5 56.09 8.56 56.21 C8.62 56.32 8.67 56.44 8.72 56.57 C8.78 56.69 8.82 56.81 8.87 56.94 C8.91 57.06 8.95 57.19 8.99 57.31 C9.03 57.44 9.06 57.57 9.09 57.7 C9.12 57.83 9.14 57.96 9.16 58.09 C9.19 58.22 9.2 58.35 9.22 58.48 Z"/></clipPath>
                        <clipPath id="mpct-clipTailMid"><path d="M10.08 81.22 C10.1 81.35 10.11 81.49 10.12 81.62 C10.13 81.75 10.14 81.88 10.14 82.02 C10.14 82.15 10.14 82.28 10.14 82.42 C10.13 82.55 10.12 82.68 10.11 82.81 C10.09 82.95 10.07 83.08 10.05 83.21 C10.03 83.34 10 83.47 9.97 83.6 C9.94 83.73 9.9 83.86 9.86 83.98 C9.82 84.11 9.78 84.24 9.73 84.36 C9.68 84.48 9.62 84.6 9.56 84.72 C9.5 84.84 9.44 84.96 9.37 85.07 C9.3 85.19 9.23 85.3 9.15 85.41 C9.08 85.52 8.99 85.62 8.91 85.72 C8.82 85.82 8.73 85.92 8.63 86.01 C8.53 86.1 8.43 86.19 8.33 86.27 C8.22 86.35 8.11 86.43 8 86.5 C7.89 86.56 7.77 86.63 7.65 86.68 C7.53 86.74 7.4 86.79 7.28 86.83 C7.15 86.87 7.02 86.91 6.89 86.93 C6.76 86.96 6.63 86.98 6.5 86.99 C6.37 87 6.23 87 6.1 87 C5.97 86.99 5.83 86.98 5.7 86.96 C5.57 86.94 5.44 86.91 5.31 86.87 C5.18 86.84 5.06 86.79 4.93 86.75 C4.81 86.7 4.69 86.64 4.57 86.58 C4.45 86.52 4.34 86.45 4.23 86.38 C4.12 86.31 4.01 86.23 3.9 86.15 C3.8 86.06 3.7 85.98 3.6 85.89 C3.5 85.79 3.41 85.7 3.32 85.6 C3.23 85.5 3.15 85.4 3.06 85.3 C2.98 85.19 2.91 85.08 2.83 84.97 C2.76 84.86 2.69 84.75 2.62 84.63 C2.56 84.52 2.49 84.4 2.44 84.28 C2.38 84.16 2.32 84.04 2.27 83.92 C2.22 83.79 2.18 83.67 2.13 83.54 C2.09 83.42 2.05 83.29 2.02 83.16 C1.99 83.03 1.95 82.9 1.93 82.77 C1.9 82.64 1.88 82.51 1.86 82.38 C1.84 82.25 1.83 82.11 1.82 81.98 C1.81 81.85 1.8 81.72 1.8 81.58 C1.8 81.45 1.8 81.32 1.8 81.18 C1.81 81.05 1.82 80.92 1.83 80.79 C1.85 80.65 1.87 80.52 1.89 80.39 C1.91 80.26 1.94 80.13 1.97 80 C2 79.87 2.04 79.74 2.08 79.62 C2.12 79.49 2.16 79.36 2.21 79.24 C2.26 79.12 2.32 79 2.38 78.88 C2.44 78.76 2.5 78.64 2.57 78.53 C2.64 78.41 2.71 78.3 2.79 78.19 C2.86 78.08 2.95 77.98 3.03 77.88 C3.12 77.78 3.21 77.68 3.31 77.59 C3.41 77.5 3.51 77.41 3.61 77.33 C3.72 77.25 3.83 77.17 3.94 77.1 C4.05 77.04 4.17 76.97 4.29 76.92 C4.41 76.86 4.54 76.81 4.66 76.77 C4.79 76.73 4.92 76.69 5.05 76.67 C5.18 76.64 5.31 76.62 5.44 76.61 C5.57 76.6 5.71 76.6 5.84 76.6 C5.97 76.61 6.11 76.62 6.24 76.64 C6.37 76.66 6.5 76.69 6.63 76.73 C6.76 76.76 6.88 76.81 7.01 76.85 C7.13 76.9 7.25 76.96 7.37 77.02 C7.49 77.08 7.6 77.15 7.71 77.22 C7.82 77.29 7.93 77.37 8.04 77.45 C8.14 77.54 8.24 77.62 8.34 77.71 C8.44 77.81 8.53 77.9 8.62 78 C8.71 78.1 8.79 78.2 8.88 78.3 C8.96 78.41 9.03 78.52 9.11 78.63 C9.18 78.74 9.25 78.85 9.32 78.97 C9.38 79.08 9.45 79.2 9.5 79.32 C9.56 79.44 9.62 79.56 9.67 79.68 C9.72 79.81 9.76 79.93 9.81 80.06 C9.85 80.18 9.89 80.31 9.92 80.44 C9.95 80.57 9.99 80.7 10.01 80.83 C10.04 80.96 10.06 81.09 10.08 81.22 Z"/></clipPath>
                        <clipPath id="mpct-clipTailBot"><path d="M9.13 94.15 C9.14 94.28 9.15 94.42 9.16 94.55 C9.16 94.68 9.16 94.82 9.16 94.95 C9.16 95.08 9.16 95.22 9.15 95.35 C9.14 95.49 9.12 95.62 9.11 95.75 C9.09 95.88 9.07 96.02 9.04 96.15 C9.01 96.28 8.99 96.41 8.95 96.54 C8.92 96.67 8.88 96.8 8.84 96.93 C8.79 97.05 8.75 97.18 8.7 97.3 C8.65 97.43 8.59 97.55 8.53 97.67 C8.47 97.79 8.41 97.91 8.34 98.02 C8.27 98.14 8.2 98.25 8.12 98.36 C8.04 98.47 7.96 98.58 7.88 98.68 C7.79 98.78 7.7 98.88 7.6 98.97 C7.51 99.07 7.41 99.16 7.31 99.25 C7.2 99.33 7.1 99.41 6.99 99.49 C6.88 99.56 6.76 99.63 6.64 99.69 C6.53 99.76 6.4 99.82 6.28 99.87 C6.16 99.92 6.03 99.96 5.9 100 C5.77 100.03 5.64 100.06 5.51 100.08 C5.38 100.1 5.24 100.12 5.11 100.12 C4.97 100.13 4.84 100.13 4.71 100.12 C4.57 100.11 4.44 100.1 4.31 100.07 C4.18 100.05 4.04 100.02 3.92 99.98 C3.79 99.94 3.66 99.9 3.54 99.85 C3.41 99.8 3.29 99.74 3.17 99.68 C3.05 99.62 2.94 99.55 2.83 99.48 C2.71 99.4 2.6 99.33 2.5 99.24 C2.39 99.16 2.29 99.07 2.19 98.98 C2.09 98.89 2 98.8 1.91 98.7 C1.82 98.6 1.73 98.5 1.65 98.39 C1.56 98.29 1.48 98.18 1.41 98.07 C1.33 97.96 1.26 97.84 1.19 97.73 C1.13 97.61 1.06 97.5 1 97.38 C0.94 97.26 0.89 97.13 0.83 97.01 C0.78 96.89 0.73 96.76 0.69 96.64 C0.64 96.51 0.6 96.38 0.56 96.25 C0.53 96.13 0.49 96 0.47 95.86 C0.44 95.73 0.41 95.6 0.39 95.47 C0.37 95.34 0.35 95.21 0.33 95.07 C0.32 94.94 0.31 94.8 0.3 94.67 C0.3 94.54 0.3 94.4 0.3 94.27 C0.3 94.14 0.3 94 0.31 93.87 C0.32 93.73 0.34 93.6 0.35 93.47 C0.37 93.34 0.39 93.2 0.42 93.07 C0.45 92.94 0.47 92.81 0.51 92.68 C0.54 92.55 0.58 92.42 0.62 92.29 C0.67 92.17 0.71 92.04 0.76 91.92 C0.81 91.79 0.87 91.67 0.93 91.55 C0.99 91.43 1.05 91.31 1.12 91.2 C1.19 91.08 1.26 90.97 1.34 90.86 C1.42 90.75 1.5 90.64 1.58 90.54 C1.67 90.44 1.76 90.34 1.86 90.25 C1.95 90.15 2.05 90.06 2.15 89.97 C2.26 89.89 2.36 89.81 2.47 89.73 C2.58 89.66 2.7 89.59 2.82 89.53 C2.93 89.46 3.06 89.4 3.18 89.35 C3.3 89.3 3.43 89.26 3.56 89.22 C3.69 89.19 3.82 89.16 3.95 89.14 C4.08 89.12 4.22 89.1 4.35 89.1 C4.49 89.09 4.62 89.09 4.75 89.1 C4.89 89.11 5.02 89.12 5.15 89.15 C5.28 89.17 5.42 89.2 5.54 89.24 C5.67 89.28 5.8 89.32 5.92 89.37 C6.05 89.42 6.17 89.48 6.29 89.54 C6.41 89.6 6.52 89.67 6.63 89.74 C6.75 89.82 6.86 89.89 6.96 89.98 C7.07 90.06 7.17 90.15 7.27 90.24 C7.37 90.33 7.46 90.42 7.55 90.52 C7.64 90.62 7.73 90.72 7.81 90.83 C7.9 90.93 7.98 91.04 8.05 91.15 C8.13 91.26 8.2 91.38 8.27 91.49 C8.33 91.61 8.4 91.72 8.46 91.84 C8.52 91.96 8.57 92.09 8.63 92.21 C8.68 92.33 8.73 92.46 8.77 92.58 C8.82 92.71 8.86 92.84 8.9 92.97 C8.93 93.09 8.97 93.22 8.99 93.36 C9.02 93.49 9.05 93.62 9.07 93.75 C9.09 93.88 9.11 94.01 9.13 94.15 Z"/></clipPath>
                    </defs>

                    <path id="mp-ct-cord" d="" fill="none" stroke="#a97a42" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
                    <path id="mp-ct-cord-hl" d="" fill="none" stroke="#fbe7c0" stroke-width=".26" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>

                    <!-- 焦糖奶油小珠链：顶环 + 13 颗小圆珠，都跟着物理绳曲线 -->
                    <g id="mp-ct-chain-rig">
                        <g class="mp-ct-chain" data-cy="5.4">
                            <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="#3a2414" stroke-opacity=".34" stroke-width="2.2"/>
                            <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="url(#mpct-metal)" stroke-width="1.52"/>
                            <path d="M21.86 4.64 A2.6 2.6 0 0 1 24.56 2.8" stroke="#fffbea" stroke-width=".42" stroke-linecap="round" opacity=".78"/>
                            <path d="M26.14 6.8 A2.6 2.6 0 0 1 23.34 7.88" stroke="#5c3c18" stroke-width=".35" stroke-linecap="round" opacity=".5"/>
                        </g>
                        <g class="mp-ct-chain" data-cy="8.9"><circle cx="24" cy="8.9" r="1.5" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.5" cy="8.38" rx="0.49" ry="0.35" fill="#fff" opacity="0.78"/></g>
                        <g class="mp-ct-chain" data-cy="11.47"><circle cx="24" cy="11.47" r="1.46" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.52" cy="10.96" rx="0.48" ry="0.34" fill="#fff" opacity="0.76"/></g>
                        <g class="mp-ct-chain" data-cy="14.05"><circle cx="24" cy="14.05" r="1.43" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.53" cy="13.55" rx="0.47" ry="0.33" fill="#fff" opacity="0.74"/></g>
                        <g class="mp-ct-chain" data-cy="16.62"><circle cx="24" cy="16.62" r="1.39" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.54" cy="16.14" rx="0.46" ry="0.32" fill="#fff" opacity="0.72"/></g>
                        <g class="mp-ct-chain" data-cy="19.2"><circle cx="24" cy="19.2" r="1.35" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.55" cy="18.73" rx="0.45" ry="0.31" fill="#fff" opacity="0.71"/></g>
                        <g class="mp-ct-chain" data-cy="21.77"><circle cx="24" cy="21.77" r="1.32" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.57" cy="21.31" rx="0.43" ry="0.3" fill="#fff" opacity="0.69"/></g>
                        <g class="mp-ct-chain" data-cy="24.35"><circle cx="24" cy="24.35" r="1.28" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.58" cy="23.9" rx="0.42" ry="0.29" fill="#fff" opacity="0.67"/></g>
                        <g class="mp-ct-chain" data-cy="26.92"><circle cx="24" cy="26.92" r="1.24" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.59" cy="26.49" rx="0.41" ry="0.29" fill="#fff" opacity="0.65"/></g>
                        <g class="mp-ct-chain" data-cy="29.5"><circle cx="24" cy="29.5" r="1.21" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.6" cy="29.08" rx="0.4" ry="0.28" fill="#fff" opacity="0.63"/></g>
                        <g class="mp-ct-chain" data-cy="32.07"><circle cx="24" cy="32.07" r="1.17" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.61" cy="31.67" rx="0.39" ry="0.27" fill="#fff" opacity="0.61"/></g>
                        <g class="mp-ct-chain" data-cy="34.65"><circle cx="24" cy="34.65" r="1.13" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.63" cy="34.25" rx="0.37" ry="0.26" fill="#fff" opacity="0.6"/></g>
                        <g class="mp-ct-chain" data-cy="37.23"><circle cx="24" cy="37.23" r="1.1" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.64" cy="36.84" rx="0.36" ry="0.25" fill="#fff" opacity="0.58"/></g>
                        <g class="mp-ct-chain" data-cy="39.8"><circle cx="24" cy="39.8" r="1.06" fill="url(#mpct-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.65" cy="39.43" rx="0.35" ry="0.24" fill="#fff" opacity="0.56"/></g>
                    </g>

                    <g id="mp-ct-rig">
                        <rect id="mp-ct-hit" x="0" y="40" width="43" height="64" fill="#fff" fill-opacity="0" pointer-events="all"/>
                        <!-- 底部：奶茶棕小猫（脸部更深，带左侧毛绒尾巴） -->
                        <g class="mpct-cat mpct-bot">
                            <!-- 尾巴：独立毛绒球，在猫身后面 -->
                            <g class="mpct-tail" filter="url(#mpct-furTail)">
                                <path d="M9.13 94.15 C9.14 94.28 9.15 94.42 9.16 94.55 C9.16 94.68 9.16 94.82 9.16 94.95 C9.16 95.08 9.16 95.22 9.15 95.35 C9.14 95.49 9.12 95.62 9.11 95.75 C9.09 95.88 9.07 96.02 9.04 96.15 C9.01 96.28 8.99 96.41 8.95 96.54 C8.92 96.67 8.88 96.8 8.84 96.93 C8.79 97.05 8.75 97.18 8.7 97.3 C8.65 97.43 8.59 97.55 8.53 97.67 C8.47 97.79 8.41 97.91 8.34 98.02 C8.27 98.14 8.2 98.25 8.12 98.36 C8.04 98.47 7.96 98.58 7.88 98.68 C7.79 98.78 7.7 98.88 7.6 98.97 C7.51 99.07 7.41 99.16 7.31 99.25 C7.2 99.33 7.1 99.41 6.99 99.49 C6.88 99.56 6.76 99.63 6.64 99.69 C6.53 99.76 6.4 99.82 6.28 99.87 C6.16 99.92 6.03 99.96 5.9 100 C5.77 100.03 5.64 100.06 5.51 100.08 C5.38 100.1 5.24 100.12 5.11 100.12 C4.97 100.13 4.84 100.13 4.71 100.12 C4.57 100.11 4.44 100.1 4.31 100.07 C4.18 100.05 4.04 100.02 3.92 99.98 C3.79 99.94 3.66 99.9 3.54 99.85 C3.41 99.8 3.29 99.74 3.17 99.68 C3.05 99.62 2.94 99.55 2.83 99.48 C2.71 99.4 2.6 99.33 2.5 99.24 C2.39 99.16 2.29 99.07 2.19 98.98 C2.09 98.89 2 98.8 1.91 98.7 C1.82 98.6 1.73 98.5 1.65 98.39 C1.56 98.29 1.48 98.18 1.41 98.07 C1.33 97.96 1.26 97.84 1.19 97.73 C1.13 97.61 1.06 97.5 1 97.38 C0.94 97.26 0.89 97.13 0.83 97.01 C0.78 96.89 0.73 96.76 0.69 96.64 C0.64 96.51 0.6 96.38 0.56 96.25 C0.53 96.13 0.49 96 0.47 95.86 C0.44 95.73 0.41 95.6 0.39 95.47 C0.37 95.34 0.35 95.21 0.33 95.07 C0.32 94.94 0.31 94.8 0.3 94.67 C0.3 94.54 0.3 94.4 0.3 94.27 C0.3 94.14 0.3 94 0.31 93.87 C0.32 93.73 0.34 93.6 0.35 93.47 C0.37 93.34 0.39 93.2 0.42 93.07 C0.45 92.94 0.47 92.81 0.51 92.68 C0.54 92.55 0.58 92.42 0.62 92.29 C0.67 92.17 0.71 92.04 0.76 91.92 C0.81 91.79 0.87 91.67 0.93 91.55 C0.99 91.43 1.05 91.31 1.12 91.2 C1.19 91.08 1.26 90.97 1.34 90.86 C1.42 90.75 1.5 90.64 1.58 90.54 C1.67 90.44 1.76 90.34 1.86 90.25 C1.95 90.15 2.05 90.06 2.15 89.97 C2.26 89.89 2.36 89.81 2.47 89.73 C2.58 89.66 2.7 89.59 2.82 89.53 C2.93 89.46 3.06 89.4 3.18 89.35 C3.3 89.3 3.43 89.26 3.56 89.22 C3.69 89.19 3.82 89.16 3.95 89.14 C4.08 89.12 4.22 89.1 4.35 89.1 C4.49 89.09 4.62 89.09 4.75 89.1 C4.89 89.11 5.02 89.12 5.15 89.15 C5.28 89.17 5.42 89.2 5.54 89.24 C5.67 89.28 5.8 89.32 5.92 89.37 C6.05 89.42 6.17 89.48 6.29 89.54 C6.41 89.6 6.52 89.67 6.63 89.74 C6.75 89.82 6.86 89.89 6.96 89.98 C7.07 90.06 7.17 90.15 7.27 90.24 C7.37 90.33 7.46 90.42 7.55 90.52 C7.64 90.62 7.73 90.72 7.81 90.83 C7.9 90.93 7.98 91.04 8.05 91.15 C8.13 91.26 8.2 91.38 8.27 91.49 C8.33 91.61 8.4 91.72 8.46 91.84 C8.52 91.96 8.57 92.09 8.63 92.21 C8.68 92.33 8.73 92.46 8.77 92.58 C8.82 92.71 8.86 92.84 8.9 92.97 C8.93 93.09 8.97 93.22 8.99 93.36 C9.02 93.49 9.05 93.62 9.07 93.75 C9.09 93.88 9.11 94.01 9.13 94.15 Z" fill="none" stroke="#7a5a47" stroke-width="1.1" opacity=".17" filter="url(#mpct-b14)"/>
                                <path d="M9.13 94.15 C9.14 94.28 9.15 94.42 9.16 94.55 C9.16 94.68 9.16 94.82 9.16 94.95 C9.16 95.08 9.16 95.22 9.15 95.35 C9.14 95.49 9.12 95.62 9.11 95.75 C9.09 95.88 9.07 96.02 9.04 96.15 C9.01 96.28 8.99 96.41 8.95 96.54 C8.92 96.67 8.88 96.8 8.84 96.93 C8.79 97.05 8.75 97.18 8.7 97.3 C8.65 97.43 8.59 97.55 8.53 97.67 C8.47 97.79 8.41 97.91 8.34 98.02 C8.27 98.14 8.2 98.25 8.12 98.36 C8.04 98.47 7.96 98.58 7.88 98.68 C7.79 98.78 7.7 98.88 7.6 98.97 C7.51 99.07 7.41 99.16 7.31 99.25 C7.2 99.33 7.1 99.41 6.99 99.49 C6.88 99.56 6.76 99.63 6.64 99.69 C6.53 99.76 6.4 99.82 6.28 99.87 C6.16 99.92 6.03 99.96 5.9 100 C5.77 100.03 5.64 100.06 5.51 100.08 C5.38 100.1 5.24 100.12 5.11 100.12 C4.97 100.13 4.84 100.13 4.71 100.12 C4.57 100.11 4.44 100.1 4.31 100.07 C4.18 100.05 4.04 100.02 3.92 99.98 C3.79 99.94 3.66 99.9 3.54 99.85 C3.41 99.8 3.29 99.74 3.17 99.68 C3.05 99.62 2.94 99.55 2.83 99.48 C2.71 99.4 2.6 99.33 2.5 99.24 C2.39 99.16 2.29 99.07 2.19 98.98 C2.09 98.89 2 98.8 1.91 98.7 C1.82 98.6 1.73 98.5 1.65 98.39 C1.56 98.29 1.48 98.18 1.41 98.07 C1.33 97.96 1.26 97.84 1.19 97.73 C1.13 97.61 1.06 97.5 1 97.38 C0.94 97.26 0.89 97.13 0.83 97.01 C0.78 96.89 0.73 96.76 0.69 96.64 C0.64 96.51 0.6 96.38 0.56 96.25 C0.53 96.13 0.49 96 0.47 95.86 C0.44 95.73 0.41 95.6 0.39 95.47 C0.37 95.34 0.35 95.21 0.33 95.07 C0.32 94.94 0.31 94.8 0.3 94.67 C0.3 94.54 0.3 94.4 0.3 94.27 C0.3 94.14 0.3 94 0.31 93.87 C0.32 93.73 0.34 93.6 0.35 93.47 C0.37 93.34 0.39 93.2 0.42 93.07 C0.45 92.94 0.47 92.81 0.51 92.68 C0.54 92.55 0.58 92.42 0.62 92.29 C0.67 92.17 0.71 92.04 0.76 91.92 C0.81 91.79 0.87 91.67 0.93 91.55 C0.99 91.43 1.05 91.31 1.12 91.2 C1.19 91.08 1.26 90.97 1.34 90.86 C1.42 90.75 1.5 90.64 1.58 90.54 C1.67 90.44 1.76 90.34 1.86 90.25 C1.95 90.15 2.05 90.06 2.15 89.97 C2.26 89.89 2.36 89.81 2.47 89.73 C2.58 89.66 2.7 89.59 2.82 89.53 C2.93 89.46 3.06 89.4 3.18 89.35 C3.3 89.3 3.43 89.26 3.56 89.22 C3.69 89.19 3.82 89.16 3.95 89.14 C4.08 89.12 4.22 89.1 4.35 89.1 C4.49 89.09 4.62 89.09 4.75 89.1 C4.89 89.11 5.02 89.12 5.15 89.15 C5.28 89.17 5.42 89.2 5.54 89.24 C5.67 89.28 5.8 89.32 5.92 89.37 C6.05 89.42 6.17 89.48 6.29 89.54 C6.41 89.6 6.52 89.67 6.63 89.74 C6.75 89.82 6.86 89.89 6.96 89.98 C7.07 90.06 7.17 90.15 7.27 90.24 C7.37 90.33 7.46 90.42 7.55 90.52 C7.64 90.62 7.73 90.72 7.81 90.83 C7.9 90.93 7.98 91.04 8.05 91.15 C8.13 91.26 8.2 91.38 8.27 91.49 C8.33 91.61 8.4 91.72 8.46 91.84 C8.52 91.96 8.57 92.09 8.63 92.21 C8.68 92.33 8.73 92.46 8.77 92.58 C8.82 92.71 8.86 92.84 8.9 92.97 C8.93 93.09 8.97 93.22 8.99 93.36 C9.02 93.49 9.05 93.62 9.07 93.75 C9.09 93.88 9.11 94.01 9.13 94.15 Z" fill="none" stroke="#7a5a47" stroke-width=".5" opacity=".32" filter="url(#mpct-b04)"/>
                                <g clip-path="url(#mpct-clipTailBot)">
                                    <path d="M9.13 94.15 C9.14 94.28 9.15 94.42 9.16 94.55 C9.16 94.68 9.16 94.82 9.16 94.95 C9.16 95.08 9.16 95.22 9.15 95.35 C9.14 95.49 9.12 95.62 9.11 95.75 C9.09 95.88 9.07 96.02 9.04 96.15 C9.01 96.28 8.99 96.41 8.95 96.54 C8.92 96.67 8.88 96.8 8.84 96.93 C8.79 97.05 8.75 97.18 8.7 97.3 C8.65 97.43 8.59 97.55 8.53 97.67 C8.47 97.79 8.41 97.91 8.34 98.02 C8.27 98.14 8.2 98.25 8.12 98.36 C8.04 98.47 7.96 98.58 7.88 98.68 C7.79 98.78 7.7 98.88 7.6 98.97 C7.51 99.07 7.41 99.16 7.31 99.25 C7.2 99.33 7.1 99.41 6.99 99.49 C6.88 99.56 6.76 99.63 6.64 99.69 C6.53 99.76 6.4 99.82 6.28 99.87 C6.16 99.92 6.03 99.96 5.9 100 C5.77 100.03 5.64 100.06 5.51 100.08 C5.38 100.1 5.24 100.12 5.11 100.12 C4.97 100.13 4.84 100.13 4.71 100.12 C4.57 100.11 4.44 100.1 4.31 100.07 C4.18 100.05 4.04 100.02 3.92 99.98 C3.79 99.94 3.66 99.9 3.54 99.85 C3.41 99.8 3.29 99.74 3.17 99.68 C3.05 99.62 2.94 99.55 2.83 99.48 C2.71 99.4 2.6 99.33 2.5 99.24 C2.39 99.16 2.29 99.07 2.19 98.98 C2.09 98.89 2 98.8 1.91 98.7 C1.82 98.6 1.73 98.5 1.65 98.39 C1.56 98.29 1.48 98.18 1.41 98.07 C1.33 97.96 1.26 97.84 1.19 97.73 C1.13 97.61 1.06 97.5 1 97.38 C0.94 97.26 0.89 97.13 0.83 97.01 C0.78 96.89 0.73 96.76 0.69 96.64 C0.64 96.51 0.6 96.38 0.56 96.25 C0.53 96.13 0.49 96 0.47 95.86 C0.44 95.73 0.41 95.6 0.39 95.47 C0.37 95.34 0.35 95.21 0.33 95.07 C0.32 94.94 0.31 94.8 0.3 94.67 C0.3 94.54 0.3 94.4 0.3 94.27 C0.3 94.14 0.3 94 0.31 93.87 C0.32 93.73 0.34 93.6 0.35 93.47 C0.37 93.34 0.39 93.2 0.42 93.07 C0.45 92.94 0.47 92.81 0.51 92.68 C0.54 92.55 0.58 92.42 0.62 92.29 C0.67 92.17 0.71 92.04 0.76 91.92 C0.81 91.79 0.87 91.67 0.93 91.55 C0.99 91.43 1.05 91.31 1.12 91.2 C1.19 91.08 1.26 90.97 1.34 90.86 C1.42 90.75 1.5 90.64 1.58 90.54 C1.67 90.44 1.76 90.34 1.86 90.25 C1.95 90.15 2.05 90.06 2.15 89.97 C2.26 89.89 2.36 89.81 2.47 89.73 C2.58 89.66 2.7 89.59 2.82 89.53 C2.93 89.46 3.06 89.4 3.18 89.35 C3.3 89.3 3.43 89.26 3.56 89.22 C3.69 89.19 3.82 89.16 3.95 89.14 C4.08 89.12 4.22 89.1 4.35 89.1 C4.49 89.09 4.62 89.09 4.75 89.1 C4.89 89.11 5.02 89.12 5.15 89.15 C5.28 89.17 5.42 89.2 5.54 89.24 C5.67 89.28 5.8 89.32 5.92 89.37 C6.05 89.42 6.17 89.48 6.29 89.54 C6.41 89.6 6.52 89.67 6.63 89.74 C6.75 89.82 6.86 89.89 6.96 89.98 C7.07 90.06 7.17 90.15 7.27 90.24 C7.37 90.33 7.46 90.42 7.55 90.52 C7.64 90.62 7.73 90.72 7.81 90.83 C7.9 90.93 7.98 91.04 8.05 91.15 C8.13 91.26 8.2 91.38 8.27 91.49 C8.33 91.61 8.4 91.72 8.46 91.84 C8.52 91.96 8.57 92.09 8.63 92.21 C8.68 92.33 8.73 92.46 8.77 92.58 C8.82 92.71 8.86 92.84 8.9 92.97 C8.93 93.09 8.97 93.22 8.99 93.36 C9.02 93.49 9.05 93.62 9.07 93.75 C9.09 93.88 9.11 94.01 9.13 94.15 Z" fill="url(#mpct-tailBot)"/>
                                    <ellipse cx="4.02" cy="92.49" rx="2.39" ry="2.03" fill="#7d5f4a" opacity="0.34" filter="url(#mpct-b20)"/>
                                    <ellipse cx="3.4" cy="98.5" rx="2.48" ry="1.94" fill="#a5856c" opacity="0.5" filter="url(#mpct-b20)"/>
                                    <ellipse cx="7.03" cy="96.25" rx="1.5" ry="3.8" transform="rotate(-8 7.03 96.25)" fill="#553b2c" opacity="0.42" filter="url(#mpct-b20)"/>
                                    <ellipse cx="1.99" cy="94.92" rx="1.15" ry="3.27" fill="#5c4131" opacity="0.22" filter="url(#mpct-b20)"/>
                                    <g fill="none" stroke-linecap="round">
                <path d="M3.1 97.6Q3.1 98.1 3 98.5 M4.4 91.7Q4.6 91 4.8 90.4 M5 90.1Q5 89.7 4.7 89.5 M3 93.3Q2.7 92.7 2.4 92 M5.3 99.5Q5.7 100 5.9 100.6 M3.2 94.6Q2.6 94.4 2.2 94.2 M4.2 92.1Q4.3 91.4 4.4 90.7 M6.6 97.2Q6.8 97.7 6.8 98.2 M6.6 92.8Q7.1 92.5 7.6 92.4" stroke="#68493a" stroke-width="0.08" opacity="0.09"/>
                <path d="M2.3 96.7Q1.5 96.9 0.9 97.5 M4.7 95.6Q4.8 96.4 4.9 97.2 M2 91Q1.4 90.7 0.9 90.3 M3.4 99.8Q3.4 100.4 3.7 101 M3.9 90.4Q3.5 90 3.5 89.5 M2.8 94.5Q2.1 94.5 1.5 94.8 M3.6 98.8Q3.7 99.5 3.7 100.2 M6.3 90Q6.6 89.6 6.9 89.3" stroke="#5e4230" stroke-width="0.08" opacity="0.09"/>
                <path d="M8.3 97.1Q8.6 97.4 8.8 97.8 M4.7 100.1Q4.6 100.6 4.3 101 M8.7 95.5Q8.9 95.9 9.4 96 M4.7 92.6Q4.5 92.3 4.5 91.8 M1.5 95.7Q1.2 95.9 0.9 96 M5.2 97.1Q5 97.6 5.1 98.1 M6.2 97.1Q6.8 97.5 7.3 97.9 M6.2 92.2Q6.2 91.5 6.5 91 M4.3 91.8Q4.3 91.3 4.4 90.8 M5.5 97.2Q5.3 98 5.1 98.7 M1.7 94.4Q1 94.3 0.2 94.4" stroke="#5e4230" stroke-width="0.08" opacity="0.13"/>
                <path d="M2.6 96.2Q2 96.5 1.3 96.6 M0.4 93.9Q-0.4 94 -1.2 94 M1.7 91.1Q1.4 90.7 1.2 90.3 M4.5 97.1Q4.3 97.8 4.4 98.4 M6.2 97.5Q6.3 97.9 6.7 98.1 M5.1 93.4Q5.5 92.8 5.7 92.1 M1.6 98.2Q1.3 98.4 0.9 98.4 M2.3 90.5Q1.6 90.1 0.9 89.7 M4.7 89.6Q4.5 88.9 4.1 88.3 M4.9 97.1Q4.7 97.7 4.4 98.3 M0.5 95.1Q-0.1 95.2 -0.7 95 M6 89.5Q6 89.1 5.9 88.7 M3.2 89.4Q3.1 88.8 2.8 88.4" stroke="#68493a" stroke-width="0.08" opacity="0.13"/>
                <path d="M2.1 90.8Q2 90.3 2 89.7 M3.8 94.4Q3.2 94.7 2.6 94.7 M1.1 93.2Q0.4 93.3 -0.3 93 M4.3 97.3Q3.7 97.9 3.4 98.6 M0.4 94.1Q0.1 94 -0.3 93.7 M6.9 98.9Q7.4 99.4 7.9 99.6 M3 97.3Q2.9 98 2.6 98.6 M7 94Q7.4 93.9 7.7 94.2 M4.4 89.3Q4.3 88.8 3.8 88.4 M3.5 96.3Q3.2 96.5 3 96.9 M7.5 98Q8.1 98.3 8.7 98.7 M5 95.1Q5.2 95.6 5.2 96" stroke="#5e4230" stroke-width="0.11" opacity="0.13"/>
                <path d="M3.9 93.4Q4 93 3.7 92.6 M7.3 92.6Q7.5 92.2 7.9 92 M1 96.8Q0.4 97.2 -0.2 97.5 M6 96.3Q6.2 97 6.3 97.7 M4.1 98.3Q4.2 99 4.5 99.6 M6.7 93.6Q7 93.3 7.5 93.3 M5 91.1Q5.2 90.5 5.5 89.9 M3.1 95.5Q2.7 95.9 2.4 96.4 M1.6 92Q1.2 91.6 1.1 91.1 M5.7 95.8Q6 96.5 6.3 97.1 M1.9 95.5Q1.1 95.6 0.4 95.9 M8.6 94.3Q9.3 94.7 10.1 94.9 M5 91.9Q5.2 91.4 5 90.9" stroke="#5e4230" stroke-width="0.11" opacity="0.09"/>
                <path d="M6.6 98.6Q7.1 99.1 7.4 99.7 M6.6 95.6Q7 95.9 7.3 96.2 M5.6 90.1Q5.7 89.4 6.2 88.8 M7.4 92.6Q7.7 92.3 8.1 92.1 M2.6 98.2Q2.4 99 2 99.6 M0.8 95.8Q0.1 95.7 -0.6 95.6 M4.3 93.6Q4.3 93 3.9 92.4 M1.5 96.8Q1 96.9 0.5 97.2 M2.7 95.1Q2.2 95.2 1.7 95.1 M5.1 97.2Q5.2 97.8 5.1 98.4 M6.5 96.7Q7.1 97.1 7.3 97.8" stroke="#9c7c64" stroke-width="0.11" opacity="0.18"/>
                <path d="M1.7 93.7Q1.1 93.7 0.6 93.4 M7.6 96Q8.4 96.2 9.1 96.4 M3.3 90.4Q3.3 89.8 3.5 89.2 M2.7 97.8Q2.5 98.5 2.6 99.1 M2.1 98Q1.5 98.2 1.2 98.7 M7 93.2Q7.5 92.7 8.2 92.6 M2.2 92.8Q1.7 92.4 1.1 92 M2.1 92.3Q1.9 91.9 1.7 91.5 M1.4 97.7Q0.9 97.8 0.7 98.2 M6.7 91.6Q6.6 91.2 6.9 90.9 M6.1 93.1Q6.3 92.7 6.6 92.3 M3.6 90.1Q3.4 89.6 3 89.2 M3.4 98.7Q3 99 2.7 99.3 M7 97.8Q7.7 98 8.1 98.5" stroke="#8c6c54" stroke-width="0.11" opacity="0.13"/>
                <path d="M6.2 99Q6.5 99.5 6.9 99.8 M4.8 96.5Q4.8 97.1 5.1 97.6 M7.4 93.8Q7.9 93.9 8.3 93.8 M4.3 99.6Q4.5 100.1 4.3 100.4 M7.5 95.1Q8.1 95.1 8.7 95.2 M2.8 91.5Q2.3 91 1.8 90.5 M3.8 92.6Q3.3 92.3 3 91.9 M3 92.3Q3 91.6 2.7 90.8 M8 97.5Q8.5 98 9.1 98.5 M5.1 97.7Q5.1 98.2 4.9 98.7 M6.4 92.9Q6.7 92.4 7.3 92.1 M3.4 98.1Q3 98.4 2.8 98.8 M4.6 91.1Q4.7 90.5 4.4 89.9 M4.2 90Q4.1 89.5 3.7 89.3 M5.2 89.8Q5.1 89.2 4.8 88.5" stroke="#68493a" stroke-width="0.11" opacity="0.09"/>
                <path d="M5.9 94.6Q6.5 95 7.2 95.2 M2.9 99.1Q2.7 99.8 2.1 100.1 M8.9 93Q9.6 92.8 10.3 92.8 M2.2 93Q1.7 92.7 1.3 92.9 M3.8 93.5Q3.7 92.8 3.5 92.1 M6.3 93.6Q6.6 93.4 6.7 93 M3.7 94.9Q3.1 95.2 2.7 95.7 M3.5 98.7Q3.1 99.2 2.7 99.7 M6 99.7Q5.8 100.2 5.9 100.7 M1.5 98.2Q1 98.8 0.4 99.3 M8.6 93.4Q9 93.1 9.2 92.7 M8.4 96.1Q8.9 96.1 9.4 96.3 M6 93.2Q6.7 92.8 7.5 92.8 M2.3 95.5Q2.1 95.9 1.7 95.9" stroke="#9c7c64" stroke-width="0.08" opacity="0.13"/>
                <path d="M2.9 95Q2.4 94.9 2.1 95 M2.5 90.4Q2.2 90 2.3 89.5 M3.1 92.6Q2.8 92.4 2.4 92.3 M4.1 91.7Q3.7 91.3 3.6 90.8 M6.9 98.1Q6.9 98.5 7.3 98.8 M3.6 93.2Q3.1 93 2.8 92.6 M2.5 95.6Q2.1 95.9 1.6 96.2 M7.3 96.7Q7.7 96.8 8 97.1 M2.1 96.5Q1.8 96.9 1.4 97.2 M2.5 95.3Q2.1 95.7 1.6 95.9 M5 94Q4.9 93.5 4.9 92.9 M4.6 95.4Q4.2 95.9 3.8 96.4 M4.5 97.3Q4.6 97.8 4.6 98.3 M3 91.4Q2.5 91 2.1 90.5 M6.3 92Q6.5 91.5 6.8 91.1 M4.6 92.8Q4.3 92.2 3.9 91.5 M8.5 94.1Q9 94.4 9.5 94.5" stroke="#8c6c54" stroke-width="0.08" opacity="0.13"/>
                <path d="M7.8 92.9Q8.1 92.7 8.5 92.6 M3.8 94.1Q3.1 93.9 2.4 93.5 M2.6 95.4Q2 95.4 1.4 95.6 M2.8 95.7Q2.6 96.2 2.2 96.6 M5.5 91.3Q5.6 90.9 5.8 90.5 M6 99.6Q6.4 100.1 6.6 100.7 M7.3 92.2Q7.7 91.8 8.2 91.6" stroke="#8c6c54" stroke-width="0.08" opacity="0.18"/>
                <path d="M3.5 96.7Q3 97.2 2.8 97.8 M2.5 95.2Q1.8 95 1.1 95.3 M7.4 90.7Q7.2 90.2 7.5 89.7 M4.4 95.1Q3.7 95.5 3.1 96 M6.7 91.8Q7.3 91.2 7.9 90.8 M1.8 96.4Q1.4 96.8 0.8 97.1 M8.6 93.6Q9.2 93.4 9.9 93.4 M1.7 96.7Q1.2 97.1 0.5 97.2 M8.7 92.8Q9.2 92.8 9.6 92.7 M6 89.5Q6.2 89 6.7 88.7 M6.9 93.9Q7.3 93.9 7.8 93.8 M7.1 99Q7.3 99.7 7.1 100.3 M4.7 100Q4.7 100.6 5 101 M3.5 98.2Q3.4 98.7 3.1 98.9" stroke="#68493a" stroke-width="0.11" opacity="0.13"/>
                <path d="M1.8 90.4Q1.4 90.3 1.1 90 M5 99.2Q4.8 99.5 4.6 99.9 M5.9 92.8Q6.1 92.2 6.5 91.9 M2.4 94.3Q2 93.9 1.5 93.7 M4.9 96Q4.8 96.5 4.9 96.9 M8.2 96.2Q8.9 96.4 9.6 96.6 M3.6 90Q3 89.6 2.7 89 M7.4 94.8Q7.9 94.8 8.4 95 M7.7 91.9Q8.2 91.4 8.8 91.1 M9 95.1Q9.6 95.4 10.2 95.8" stroke="#9c7c64" stroke-width="0.08" opacity="0.18"/>
                <path d="M4.1 95Q3.6 95.5 3.2 96 M5.8 90.5Q5.7 90.1 6 89.6 M1.8 93.7Q1.2 93.3 0.6 93.2 M8.6 94.5Q9.3 94.4 9.9 94.5 M4.1 89.3Q4.2 88.6 3.9 88 M4.2 93.4Q3.7 93.1 3.4 92.6 M5.6 96.8Q5.6 97.6 5.7 98.3 M4.2 92.1Q4.3 91.7 4.4 91.2 M1 94.4Q0.5 94.3 0 94 M1.6 95.9Q1.2 96.1 0.9 96.3" stroke="#9c7c64" stroke-width="0.11" opacity="0.13"/>
                <path d="M6.1 94.5Q6.7 94.7 7.3 94.7 M4.1 97.1Q3.8 97.7 3.2 98.1 M1.5 95.7Q1.1 95.7 0.7 95.5 M1 96.4Q0.5 96.7 -0.1 96.8 M3.8 94.9Q3.4 94.7 3 94.9 M5.7 99.4Q6 100 6.4 100.4 M2.5 92.6Q2.1 92.1 1.6 91.8 M5.1 91Q5.2 90.3 4.9 89.7 M5.1 91.7Q5.6 91.3 5.7 90.7 M4.9 96.1Q4.9 96.9 5 97.7 M0.8 92.8Q0.3 92.2 -0.4 91.9 M6.7 91.6Q7.1 91.4 7.2 91.1" stroke="#8c6c54" stroke-width="0.11" opacity="0.18"/>
                </g>
                                    <rect x="0.3" y="89.1" width="8.87" height="11.03" filter="url(#mpct-grain)" opacity=".18"/>
                                    <rect x="0.3" y="89.1" width="8.87" height="11.03" filter="url(#mpct-grainL)" opacity=".16"/>
                                </g>
                                <g fill="none" stroke-linecap="round">
                <path d="M9 94.2Q9.2 94.1 9.4 93.9 M9 95.1Q9.2 95 9.4 94.9 M8.9 95.9Q9.2 96 9.3 95.8 M8.8 96.5Q9 96.5 9.2 96.6 M5.3 99.9Q5.3 100.3 5.4 100.6 M5.1 100Q5 100.2 5.2 100.4 M1.7 98.2Q1.4 98.1 1.2 98.3 M1.6 98Q1.4 98.3 1.1 98.3 M1 97Q0.7 97 0.4 97.1 M0.5 93.8Q0.3 93.7 0.1 93.8 M0.6 92.8Q0.4 92.7 0.2 92.8 M0.7 92.5Q0.5 92.5 0.3 92.4 M0.8 92.3Q0.5 92.4 0.3 92.2 M1.2 91.4Q1 91.1 0.7 90.9 M2.9 89.6Q2.8 89.4 2.7 89.2 M3.8 89.3Q3.8 89 3.6 88.8" stroke="#7c5e48" stroke-width="0.11" opacity="0.62"/>
                <path d="M9 94.2Q9.1 94 9.4 93.9 M8.1 98.1Q8.4 98.2 8.6 98.2 M6.6 99.5Q6.9 99.8 6.8 100.1 M2.6 89.8Q2.7 89.6 2.6 89.3 M2.9 89.6Q2.9 89.4 2.7 89.2 M4.4 89.3Q4.3 89 4.4 88.8 M7.9 91.3Q8.2 91.4 8.5 91.2 M8.7 93Q9.1 93.1 9.4 92.9" stroke="#7c5e48" stroke-width="0.07" opacity="0.78"/>
                <path d="M9 94.2Q9.3 94.1 9.5 94.4 M9 94.9Q9.2 95.1 9.5 94.9 M8.6 97.2Q8.8 97.1 9.1 97.1 M8.2 97.9Q8.3 98.1 8.5 98.2 M4.4 99.9Q4.2 100.1 4.2 100.3 M4 99.8Q4 100.2 3.8 100.4 M4 99.8Q4.1 100 4.1 100.2 M1.8 98.3Q1.6 98.2 1.4 98.5 M1.6 98Q1.3 98.1 1.3 98.3 M0.6 95.5Q0.3 95.6 0.2 95.5 M1.6 90.7Q1.4 90.5 1.2 90.7 M2.2 90.2Q2.2 89.9 1.9 89.7 M8.7 93Q8.9 92.7 9.3 92.7 M8.9 93.8Q9.1 93.5 9.4 93.5" stroke="#7c5e48" stroke-width="0.07" opacity="0.62"/>
                <path d="M9 94.2Q9.3 94.4 9.7 94.6 M8.4 97.6Q8.7 97.9 9 98.1 M8.1 98.1Q8.2 98.5 8.3 98.9 M8.1 98.1Q8.5 98.3 8.9 98.5 M6.9 99.3Q7 99.7 7.1 100.1 M4.8 100Q4.7 100.4 4.5 100.9 M2.4 98.9Q2.3 99.3 2.2 99.6 M1.8 98.3Q1.4 98.5 0.9 98.6 M1.7 98.2Q1.3 98.3 0.8 98.4 M0.5 95Q0 95.2 -0.4 95.5 M2.2 90.2Q2.1 89.7 1.9 89.3 M2.5 89.9Q2.1 89.8 1.7 89.7 M8.3 91.9Q8.8 91.8 9.2 91.6" stroke="#7c5e48" stroke-width="0.08" opacity="0.32"/>
                <path d="M9 94.4Q9.1 94.2 9.4 94.2 M9 94.4Q9.2 94.1 9.5 94.2 M9 95.5Q9.2 95.6 9.4 95.6 M8.7 96.9Q9 97 9.3 97.1 M8.6 97.2Q8.7 97 9 97.2 M7.9 98.4Q8 98.6 8.1 98.8 M5.9 99.8Q6.2 100 6.2 100.4 M2.8 99.3Q2.7 99.5 2.6 99.6 M0.7 96.1Q0.4 96.1 0.2 96 M0.7 92.5Q0.5 92.3 0.5 92 M0.8 92.3Q0.6 92.1 0.6 92 M1.3 91.2Q1.1 91.3 0.9 91.2 M2.2 90.2Q2 89.9 1.8 90 M3.1 89.6Q3 89.2 2.9 88.9" stroke="#9c7c63" stroke-width="0.11" opacity="0.45"/>
                <path d="M9 94.4Q9.2 94.6 9.5 94.6 M8.5 97.4Q8.7 97.2 9 97.3 M8 98.2Q8.3 98.3 8.5 98.6 M7.6 98.7Q7.9 98.9 8 99.2 M7.4 99Q7.5 99.2 7.5 99.4 M5.9 99.8Q5.9 100.2 6.1 100.4 M2.5 99Q2.3 99.2 2.1 99.3 M1.1 97.2Q0.8 97.3 0.5 97.3 M0.5 94.6Q0.1 94.7 -0.2 94.5 M0.5 94Q0.3 93.8 0.1 93.6 M0.9 91.9Q0.7 91.8 0.5 91.8 M3.5 89.4Q3.5 89.1 3.3 88.8 M7.3 90.5Q7.5 90.4 7.7 90.2" stroke="#8a6951" stroke-width="0.07" opacity="0.78"/>
                <path d="M9 94.6Q9.2 94.7 9.4 94.5 M8.9 95.7Q9.1 95.8 9.4 95.8 M8.5 97.4Q8.8 97.6 9.1 97.6 M7.6 98.7Q7.7 99 8 99 M5.5 99.9Q5.5 100.2 5.4 100.5 M4.8 100Q4.9 100.3 4.8 100.6 M1.7 98.2Q1.6 98.5 1.2 98.7 M0.5 94.8Q0.2 94.7 0 94.6 M0.5 94Q0.2 93.8 -0.2 93.8 M1.8 90.6Q1.6 90.4 1.6 90.2 M2.5 89.9Q2.2 90 2 89.8 M2.5 89.9Q2.1 89.8 2 89.5 M4.6 89.3Q4.7 89 4.7 88.7 M7.8 91.1Q8 91 8.2 91 M8.6 92.6Q8.8 92.5 9.1 92.5 M8.7 92.8Q8.9 92.9 9.1 92.7" stroke="#9c7c63" stroke-width="0.07" opacity="0.62"/>
                <path d="M9 94.6Q9.3 94.6 9.4 94.4 M4.6 99.9Q4.7 100.2 4.6 100.5 M4.4 99.9Q4.1 100.1 4.1 100.4 M3.7 99.7Q3.6 100 3.7 100.3 M0.6 95.7Q0.4 95.8 0.2 96 M0.5 95Q0.3 95.1 0.1 95 M2.8 89.7Q2.7 89.5 2.5 89.5 M3.7 89.4Q3.5 89.1 3.3 88.9 M7.3 90.5Q7.6 90.5 7.9 90.4 M8.7 93Q9 93.2 9.4 93.1" stroke="#8a6951" stroke-width="0.07" opacity="0.62"/>
                <path d="M9 94.6Q9.1 94.4 9.4 94.4 M8.7 96.7Q8.9 96.5 9.2 96.6 M6.6 99.5Q6.9 99.7 7 100 M5.7 99.9Q5.8 100.2 6 100.4 M5.3 99.9Q5.3 100.3 5.2 100.6 M1.6 98Q1.3 97.9 1 98.1 M1 97Q0.8 97.2 0.6 97.2 M0.9 96.7Q0.7 96.8 0.6 96.9 M0.5 95.3Q0.2 95.4 -0.1 95.6 M1 91.7Q0.9 91.6 0.7 91.6 M1.4 91.1Q1.1 91 0.8 91.1 M3.1 89.6Q2.9 89.3 2.8 89 M3.8 89.3Q3.7 89.2 3.6 89.1 M6.1 89.6Q6.1 89.4 6 89.2 M6.7 90Q6.9 89.8 6.8 89.5 M6.9 90.1Q7 89.9 7.2 89.7 M7.5 90.7Q7.5 90.4 7.7 90.2" stroke="#6e513d" stroke-width="0.11" opacity="0.78"/>
                <path d="M9 94.7Q9.3 94.6 9.5 94.6 M8.3 97.7Q8.5 98 8.5 98.2 M5.7 99.9Q5.6 100.1 5.7 100.3 M5.1 100Q4.9 100.1 4.8 100.4 M4.2 99.9Q4.3 100.2 4.1 100.5 M3.8 99.8Q3.6 99.8 3.5 100.1 M3.7 99.7Q3.6 100 3.4 100.3 M1.4 97.7Q1.2 97.9 0.9 97.9 M0.6 93Q0.3 93.1 0.2 92.9 M1.4 91.1Q1.2 90.8 1 91" stroke="#9c7c63" stroke-width="0.09" opacity="0.45"/>
                <path d="M9 94.7Q9.3 94.9 9.6 94.8 M8.9 95.7Q9.3 95.8 9.3 96.1 M1.4 97.7Q1.2 98 1.1 98.3 M1.2 97.4Q1 97.6 0.8 97.9 M0.5 94.2Q0.1 94.1 -0.2 94.1 M0.5 93.4Q0.3 93.4 0.1 93.5 M0.9 91.9Q0.6 91.8 0.6 91.5 M3.3 89.5Q3.1 89.5 3 89.2 M4.6 89.3Q4.6 89 4.6 88.8 M5.5 89.4Q5.5 89.1 5.7 88.8 M7.7 90.9Q7.9 90.8 7.8 90.6 M8.4 92.1Q8.5 91.8 8.8 91.8 M8.7 92.8Q8.9 92.8 9.1 92.7" stroke="#9c7c63" stroke-width="0.09" opacity="0.62"/>
                <path d="M9 94.7Q9.3 94.8 9.6 94.8 M8.9 95.9Q9.1 95.8 9.4 95.8 M8.9 96.1Q9.1 96.3 9.4 96.2 M8.8 96.3Q9.1 96.4 9.4 96.5 M7.8 98.6Q7.9 98.7 8 98.9 M5 100Q4.7 100.1 4.8 100.3 M3.1 99.5Q3.1 99.8 2.8 100 M2.7 99.2Q2.7 99.4 2.5 99.7 M1.3 97.5Q1.2 97.8 0.9 98 M0.8 96.5Q0.6 96.3 0.3 96.5 M0.6 95.9Q0.4 96.1 0.1 96.3 M0.5 95.3Q0.3 95.5 0.1 95.5 M2.8 89.7Q2.6 89.5 2.7 89.2 M5.7 89.5Q5.6 89.2 5.6 88.9 M5.9 89.5Q6.2 89.3 6 89 M7 90.2Q7.1 90 7.3 89.8 M7.5 90.7Q7.7 90.4 8 90.4 M7.8 91.1Q8 90.9 8.3 90.9" stroke="#8a6951" stroke-width="0.09" opacity="0.62"/>
                <path d="M9 94.9Q9.3 95.1 9.6 95.2 M8.8 96.5Q9 96.4 9.3 96.3 M8.7 96.7Q9.1 96.8 9.3 97 M8.7 96.9Q8.8 97.1 9 97.2 M7.5 98.8Q7.7 99 7.6 99.2 M7.4 99Q7.4 99.2 7.4 99.4 M7.1 99.2Q7.3 99.4 7.2 99.6 M6.9 99.3Q7.2 99.5 7.5 99.5 M6.9 99.3Q7.2 99.5 7.5 99.5 M3.8 99.8Q3.8 100.1 3.9 100.3 M2.7 99.2Q2.5 99.4 2.2 99.3 M2.4 98.9Q2 99 2.1 99.3 M1.7 98.2Q1.6 98.5 1.5 98.7 M1.3 97.5Q1 97.6 0.9 97.8 M0.5 93.6Q0.4 93.4 0.1 93.4 M0.5 93.4Q0.3 93.4 0.2 93.2 M1.8 90.6Q1.6 90.4 1.4 90.4 M2.6 89.8Q2.6 89.6 2.5 89.5 M3.5 89.4Q3.3 89.1 3 89.1 M4.8 89.3Q4.9 89 4.7 88.8 M8 91.4Q8.3 91.6 8.6 91.5 M8.5 92.3Q8.5 92 8.8 91.9" stroke="#8a6951" stroke-width="0.07" opacity="0.45"/>
                <path d="M9 94.9Q9.2 94.8 9.5 94.9 M9 95.1Q9.3 95 9.5 95.3 M8.9 95.9Q9.2 95.8 9.5 95.7 M8.2 97.9Q8.5 98 8.7 98.3 M5 100Q4.9 100.3 5.2 100.5 M0.6 95.5Q0.4 95.6 0.3 95.8 M0.9 91.9Q0.7 91.7 0.4 91.7 M1.1 91.6Q1 91.3 0.9 91 M4 89.3Q4.1 88.9 3.8 88.7" stroke="#9c7c63" stroke-width="0.11" opacity="0.62"/>
                <path d="M9 95.1Q9.3 95.1 9.6 95.1 M8.8 96.5Q9.2 96.5 9.4 96.3 M3.5 99.6Q3.5 99.9 3.4 100.1 M2.5 99Q2.3 99.1 2.1 99.2 M0.8 96.5Q0.6 96.6 0.4 96.7 M0.5 94.8Q0.2 94.7 0.2 94.9 M0.5 94.4Q0.1 94.3 -0.1 94.5 M0.5 94Q0.3 93.8 0 93.7 M0.6 93.2Q0.4 93 0.2 92.9 M0.6 93Q0.4 92.9 0.2 92.8 M6.2 89.7Q6.3 89.4 6.5 89.3 M6.7 90Q6.8 89.7 7.1 89.7 M7.8 91.1Q8.1 91 8.3 91.1 M8.1 91.6Q8.4 91.5 8.5 91.3" stroke="#8a6951" stroke-width="0.11" opacity="0.62"/>
                <path d="M9 95.3Q9.2 95.6 9.6 95.6 M8.5 97.4Q8.6 97.2 8.9 97.3 M6.4 99.6Q6.2 99.8 6.3 100.2 M3.7 99.7Q3.5 100.1 3.6 100.4 M1.8 98.3Q1.7 98.5 1.5 98.6 M0.7 96.1Q0.4 96.2 0.1 96.3 M0.9 92.1Q0.8 91.8 0.5 91.7 M1.6 90.7Q1.3 90.9 1.1 90.6 M3.8 89.3Q3.9 89.1 3.8 88.8 M4.6 89.3Q4.4 89 4.3 88.8 M6.2 89.7Q6.4 89.5 6.3 89.3" stroke="#8a6951" stroke-width="0.09" opacity="0.45"/>
                <path d="M9 95.3Q9.4 95.3 9.6 95.6 M8.6 97Q8.9 96.9 9.3 97 M8 98.2Q8.2 98.4 8.4 98.4 M7.1 99.2Q7 99.4 7.1 99.6 M6.8 99.4Q7 99.4 7.2 99.7 M5.7 99.9Q5.8 100.2 5.6 100.3 M3.5 99.6Q3.4 99.9 3.5 100.1 M1.5 97.9Q1.3 98.1 1.2 98.4 M0.5 95.2Q0.4 94.9 0.1 94.9 M2.3 90.1Q2 90.1 1.9 89.8 M5 89.3Q4.9 89 5.1 88.8 M8.3 91.9Q8.7 92.1 9 91.8 M8.6 92.5Q8.7 92.7 9.1 92.6" stroke="#6e513d" stroke-width="0.09" opacity="0.62"/>
                <path d="M9 95.3Q9.3 95.4 9.4 95.1 M9 95.5Q9.3 95.5 9.5 95.5 M8.7 96.9Q9 96.8 9.3 96.8 M8.2 97.9Q8.4 98.1 8.5 98.3 M7.8 98.6Q8 98.7 8 98.8 M7.2 99.1Q7.4 99.3 7.3 99.5 M6.8 99.4Q7 99.6 7.2 99.6 M6.8 99.4Q6.9 99.8 7.2 99.7 M6.1 99.8Q6 99.9 6.1 100.1 M2.8 99.3Q2.7 99.5 2.6 99.8 M2.1 98.6Q1.9 98.6 1.7 98.8 M1.3 97.5Q1.2 97.9 0.8 98 M0.8 92.3Q0.6 92.1 0.4 92 M1.2 91.4Q1 91.4 0.8 91.3 M4.2 89.3Q4.2 89 4 88.8 M8.9 93.6Q9.1 93.5 9.3 93.5 M8.9 93.8Q9.1 93.6 9.4 93.7" stroke="#6e513d" stroke-width="0.11" opacity="0.45"/>
                <path d="M9 95.5Q9.2 95.6 9.4 95.6 M8.3 97.7Q8.6 97.7 8.7 98 M2.1 98.6Q1.8 98.6 1.7 98.9 M1.2 97.4Q1 97.5 0.8 97.5 M0.9 96.8Q0.6 96.8 0.4 97 M0.6 95.9Q0.4 95.9 0.3 96.1 M0.6 95.7Q0.5 96 0.1 96 M0.6 95.5Q0.4 95.7 0.2 95.7 M0.6 93.2Q0.2 93.1 -0.1 93.2 M0.6 92.8Q0.4 92.7 0.3 92.5 M1.5 90.9Q1.3 90.7 1.1 90.8 M8.4 92.1Q8.5 91.8 8.8 91.9 M8.5 92.3Q8.7 92.1 8.9 91.9 M8.6 92.6Q8.9 92.4 9.1 92.7 M8.8 93.2Q9 93 9.3 93" stroke="#7c5e48" stroke-width="0.09" opacity="0.78"/>
                <path d="M9 95.5Q9.4 95.5 9.9 95.4 M8.7 96.9Q9.1 96.8 9.4 96.7 M7.1 99.2Q7.1 99.6 7.2 99.9 M6.1 99.8Q5.9 100.1 5.8 100.4 M2.1 98.6Q1.7 98.7 1.4 98.8 M0.9 96.8Q0.5 96.9 0 97 M0.5 94.6Q0.1 94.2 -0.2 93.8 M0.5 94.4Q0.2 94.1 0 93.9 M2.2 90.2Q1.9 89.9 1.7 89.6 M6.4 89.8Q6.4 89.4 6.3 89 M8 91.4Q8.2 91 8.3 90.5 M8.9 93.6Q9.2 93.6 9.6 93.6" stroke="#6e513d" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.9 95.7Q9 95.5 9.3 95.6 M7.4 99Q7.5 99.2 7.5 99.5 M6.6 99.5Q6.9 99.5 7.1 99.8 M6.4 99.6Q6.4 99.9 6.6 100.1 M0.7 96.3Q0.6 96.1 0.3 96.2 M0.7 96.3Q0.5 96.2 0.3 96.4 M0.5 95.2Q0.3 95.1 0.1 95 M0.7 92.6Q0.4 92.6 0.1 92.4 M0.9 92.1Q0.6 92.2 0.3 92 M6.1 89.6Q5.9 89.5 6 89.2 M6.4 89.8Q6.6 89.7 6.7 89.5 M7.2 90.4Q7.4 90.2 7.3 90 M8.2 91.8Q8.2 91.4 8.5 91.2 M8.5 92.3Q8.5 92.1 8.8 92.1" stroke="#9c7c63" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.9 96.1Q9.2 96.1 9.3 96.3 M8.6 97Q8.8 97.2 9 97.1 M4.2 99.9Q4.2 100.2 4.1 100.5 M3.3 99.6Q3.2 99.9 3.3 100.2 M3 99.4Q3 99.7 2.8 99.9 M1.9 98.5Q1.9 98.8 1.6 98.9 M0.5 95Q0.2 95 0 95.1 M1 91.7Q0.8 91.7 0.8 91.5 M2.6 89.8Q2.4 89.6 2.1 89.4 M2.8 89.7Q2.6 89.6 2.5 89.4 M6.6 89.9Q6.7 89.6 7 89.5 M7.9 91.3Q8.1 91.1 8.3 91" stroke="#9c7c63" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.9 96.1Q9.4 96.2 9.9 96.3 M4.2 99.9Q4.1 100.3 4.1 100.7 M3.7 99.7Q3.3 100.1 3 100.4 M0.7 96.3Q0.2 96.2 -0.3 96.2 M0.7 96.3Q0.4 96.2 0 96.2 M0.5 94.8Q0.1 94.9 -0.3 95.1 M0.5 93.4Q0.1 93.5 -0.4 93.6 M1.3 91.2Q0.8 91.3 0.3 91.4 M2.3 90.1Q2.1 89.7 1.8 89.3 M6.1 89.6Q6.4 89.3 6.6 89.1 M7.9 91.3Q8.4 91.1 8.9 90.9 M8.5 92.3Q8.7 92 9 91.7" stroke="#9c7c63" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.9 96.1Q9.1 96.2 9.2 96.3 M3 99.4Q2.8 99.5 2.6 99.6 M1.5 97.9Q1.2 98 1.1 98.3 M0.9 96.8Q0.7 97.1 0.4 96.9 M1.9 90.5Q1.6 90.4 1.4 90.2 M4.2 89.3Q4.2 89 4.3 88.7 M4.4 89.3Q4.5 89 4.5 88.7 M5 89.3Q5.2 89.1 5.2 88.7 M7 90.2Q7.3 90.1 7.6 90.1 M8.1 91.6Q8.3 91.7 8.5 91.5 M8.8 93.2Q9.1 93.1 9.2 93.3 M8.8 93.4Q9 93.2 9.3 93.3" stroke="#6e513d" stroke-width="0.09" opacity="0.45"/>
                <path d="M8.8 96.3Q9.1 96.3 9.3 96.3 M8.3 97.7Q8.6 97.8 8.7 98 M7.9 98.4Q8 98.6 8.2 98.6 M7.8 98.6Q8 98.7 8.2 98.7 M6.4 99.6Q6.6 100 6.4 100.2 M6.3 99.7Q6.1 100 6.3 100.3 M4.6 99.9Q4.6 100.1 4.6 100.3 M4.4 99.9Q4.3 100.2 4.3 100.6 M3 99.4Q2.9 99.6 2.9 99.8 M1.5 97.9Q1.2 97.7 1 98 M0.5 95.2Q0.3 95.4 -0.1 95.4 M0.5 94.4Q0.3 94.2 0.1 94.1 M0.5 93.8Q0.2 93.6 0.1 93.8 M2.3 90.1Q2 90 1.8 89.7 M4.8 89.3Q4.6 89.1 4.7 88.9 M4.8 89.3Q4.7 89.1 4.7 88.8 M5.9 89.5Q6.2 89.4 6.3 89.1 M8.8 93.4Q9.2 93.3 9.5 93.2" stroke="#6e513d" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.8 96.3Q9.1 96.4 9.4 96.5 M8.1 98.1Q8.4 98.2 8.3 98.4 M6.1 99.8Q6.4 99.8 6.4 100.2 M0.6 95.9Q0.4 95.8 0 95.8 M0.5 95Q0.4 95.2 0.1 95.1 M0.6 92.8Q0.3 93 0 92.8 M4.4 89.3Q4.2 89.1 4.4 88.8 M5.9 89.5Q5.9 89.2 6.1 89 M6.7 90Q6.7 89.8 6.9 89.7 M8.4 92.1Q8.7 92 8.6 91.8" stroke="#7c5e48" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.7 96.7Q9 96.6 9.1 96.8 M2.2 98.8Q1.9 98.8 2 99.1 M1.1 97.2Q0.8 97.2 0.8 97.5 M0.8 96.5Q0.6 96.6 0.4 96.5 M0.5 94.6Q0.2 94.7 0 94.9 M0.5 93.8Q0.2 93.7 -0.1 93.8 M0.5 93.4Q0.2 93.3 0.1 93 M1.1 91.6Q0.9 91.5 0.7 91.6 M3.5 89.4Q3.3 89.3 3.3 89 M5.2 89.3Q5.4 89.1 5.6 88.9 M8.3 91.9Q8.6 91.8 8.8 91.7" stroke="#8a6951" stroke-width="0.11" opacity="0.45"/>
                <path d="M8.7 96.7Q9.3 96.6 9.8 96.6 M8.5 97.4Q8.9 97.2 9.4 96.9 M7.8 98.6Q7.9 98.9 8 99.3 M7.6 98.7Q8.1 99.1 8.5 99.4 M7.1 99.2Q7.1 99.7 7.1 100.2 M1.3 97.5Q1 97.8 0.7 98.1 M1.1 97.2Q0.6 97.4 0.2 97.5 M0.8 96.5Q0.4 96.8 0 97 M0.8 96.5Q0.4 96.4 -0.1 96.3 M0.5 94.6Q0.1 94.4 -0.3 94.3 M0.5 93.6Q0.2 93.4 -0.2 93.3 M0.9 92.1Q0.8 91.7 0.7 91.2 M3.5 89.4Q3.5 88.9 3.6 88.4 M3.7 89.4Q3.4 89 3.1 88.6 M5.2 89.3Q5.4 88.9 5.5 88.4 M5.4 89.4Q5.1 89 4.8 88.6 M6.4 89.8Q6.5 89.3 6.6 88.8 M8.7 92.8Q9.2 92.8 9.8 92.7" stroke="#8a6951" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.6 97Q8.8 97.2 8.9 97.4 M8 98.2Q8.2 98.5 8.2 98.7 M6.3 99.7Q6.4 99.9 6.3 100.2 M5 100Q5 100.3 5.1 100.5 M4.2 99.9Q4.4 100.1 4.4 100.5 M3.8 99.8Q3.9 100 4 100.3 M3.3 99.6Q3.2 99.8 3.2 100 M2.8 99.3Q2.6 99.5 2.3 99.6 M1.1 97.2Q0.8 97 0.5 97.2 M0.7 96.3Q0.5 96.4 0.2 96.4 M0.7 96.1Q0.6 96.3 0.4 96.4 M0.5 93.6Q0.4 93.4 0.2 93.5 M1.9 90.5Q1.9 90.2 1.7 90.1 M2 90.3Q1.9 90 1.8 89.7 M3.3 89.5Q3.4 89.2 3.2 89 M3.7 89.4Q3.7 89.2 3.7 89 M5.2 89.3Q5.3 89.1 5.4 88.9 M5.5 89.4Q5.8 89.2 5.8 88.8 M8 91.4Q8.3 91.3 8.6 91.4 M8.7 92.8Q9 92.7 9.1 92.9 M8.9 93.8Q9.2 93.6 9.5 93.8" stroke="#8a6951" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.6 97.2Q8.8 97.5 9.1 97.4 M0.9 96.7Q0.6 96.8 0.3 96.9 M1 91.7Q0.9 91.5 0.7 91.6 M1.1 91.6Q0.9 91.4 0.7 91.4 M1.2 91.4Q1.1 91.1 0.8 91.2 M5.4 89.4Q5.4 89 5.1 88.8 M6.4 89.8Q6.3 89.6 6.4 89.3 M6.6 89.9Q6.9 89.8 6.8 89.5 M7.6 90.8Q7.9 90.6 8.2 90.6 M8.1 91.6Q8.4 91.4 8.5 91.1 M8.9 94Q9.2 93.8 9.4 93.6" stroke="#8a6951" stroke-width="0.11" opacity="0.78"/>
                <path d="M8.4 97.6Q8.6 97.7 8.8 97.8 M7.5 98.8Q7.7 99.1 8 99.1 M7.5 98.8Q7.7 98.9 7.9 99 M5.5 99.9Q5.4 100.2 5.3 100.5 M4 99.8Q3.8 100.1 4 100.3 M3.5 99.6Q3.4 99.9 3.5 100.2 M1 97Q0.8 97.2 0.6 97.4 M0.5 94.6Q0.2 94.6 0.1 94.4 M0.5 93.6Q0.2 93.5 0 93.4 M1.5 90.9Q1.3 91 1.1 90.9 M3.3 89.5Q3.1 89.3 3.3 89.1 M7.3 90.5Q7.6 90.4 7.9 90.5 M7.6 90.8Q7.9 90.8 8.2 90.5 M8.8 93.2Q9.1 93.1 9.2 93.3 M8.8 93.4Q9.1 93.4 9.3 93.3" stroke="#6e513d" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.4 97.6Q8.8 97.6 9 97.9 M8.1 98.1Q8.3 97.9 8.7 98 M3.3 99.6Q3 99.7 2.9 100 M2.2 98.8Q2 99 2.1 99.2 M2.1 98.6Q1.8 98.8 1.7 99.1 M1.9 98.5Q1.8 98.7 1.8 98.9 M0.5 94.2Q0.2 94.2 -0.1 94.1 M1.4 91.1Q1.1 90.9 1.1 90.5 M1.5 90.9Q1.2 90.7 1.1 90.4 M1.8 90.6Q1.6 90.6 1.4 90.5 M2 90.3Q2 90.1 1.8 90 M5 89.3Q4.7 89.2 4.8 88.8 M6.6 89.9Q6.6 89.6 6.6 89.3 M7.7 90.9Q8 90.9 8.2 90.7 M8.6 92.5Q8.6 92.2 8.8 92.1 M8.6 92.5Q8.9 92.4 9.1 92.7" stroke="#7c5e48" stroke-width="0.11" opacity="0.45"/>
                <path d="M8.4 97.6Q8.5 97.8 8.8 97.9 M1.9 98.5Q2 98.8 1.8 98.9 M1.8 98.3Q1.6 98.4 1.5 98.4 M0.5 95.3Q0.2 95.4 0.1 95.6 M0.6 93.2Q0.4 93.3 0.2 93.2 M2.3 90.1Q2.2 89.9 2 89.7 M2.9 89.6Q2.7 89.4 2.7 89.1 M3.7 89.4Q3.5 89.3 3.3 89.1 M5.7 89.5Q5.5 89.3 5.7 89 M5.7 89.5Q5.7 89.3 5.7 89.1 M6.1 89.6Q6.3 89.4 6.6 89.3 M8.2 91.8Q8.3 91.5 8.5 91.3" stroke="#9c7c63" stroke-width="0.07" opacity="0.78"/>
                <path d="M7.9 98.4Q8.1 98.2 8.4 98.4 M7.2 99.1Q7.5 99.1 7.7 99.3 M6.1 99.8Q6.2 100 6.3 100.3 M4.8 100Q4.8 100.1 4.8 100.3 M4.6 99.9Q4.5 100.2 4.4 100.3 M2.5 99Q2.2 99 2 99.2 M0.7 92.6Q0.3 92.7 0 92.5 M0.7 92.5Q0.6 92.2 0.3 92 M1.3 91.2Q1 91.1 0.8 91.2 M5.4 89.4Q5.2 89.2 5.2 88.9 M5.5 89.4Q5.5 89.1 5.4 88.8 M7.9 91.3Q8.2 91.1 8.1 90.8 M8 91.4Q8.1 91.2 8.4 91 M8.6 92.6Q8.8 92.9 9.1 92.8 M8.9 94Q9.2 94.1 9.4 93.8" stroke="#6e513d" stroke-width="0.07" opacity="0.78"/>
                <path d="M7.6 98.7Q7.9 98.6 8.1 98.8 M2.4 98.9Q2.1 99.1 2.1 99.4 M2.4 98.9Q2.3 99.2 2.2 99.5 M2 90.3Q1.8 90.1 1.7 89.8 M3.1 89.6Q3.2 89.4 3.1 89.2 M4 89.3Q3.8 89.2 3.8 88.9 M6.9 90.1Q7.1 89.9 7.4 89.9 M8.3 91.9Q8.6 91.8 8.9 91.7 M8.9 94Q9.2 94 9.4 94" stroke="#7c5e48" stroke-width="0.11" opacity="0.78"/>
                <path d="M7.2 99.1Q7.4 99.3 7.3 99.5 M6.3 99.7Q6.6 99.9 6.5 100.2 M5.5 99.9Q5.5 100.3 5.8 100.5 M2.2 98.8Q2 98.9 1.8 99 M0.9 96.8Q0.7 96.8 0.4 96.9 M0.5 94.4Q0.2 94.4 -0.1 94.4 M1.9 90.5Q1.8 90.1 1.5 90.2 M2.2 90.2Q1.9 90 1.8 89.7 M4.2 89.3Q4.2 89 4 89 M6.4 89.8Q6.3 89.6 6.5 89.3 M7.5 90.7Q7.8 90.6 8 90.5" stroke="#6e513d" stroke-width="0.11" opacity="0.62"/>
                <path d="M7.1 99.2Q7.2 99.5 7.3 99.8 M3.1 99.5Q3.2 99.7 3 99.9 M2.7 99.2Q2.6 99.4 2.4 99.6 M0.5 94.8Q0.2 94.6 -0.2 94.8 M1.6 90.7Q1.4 90.6 1.2 90.7 M7.6 90.8Q7.7 90.6 8 90.6 M8.2 91.8Q8.5 91.6 8.8 91.7 M8.9 93.6Q9.2 93.4 9.5 93.5" stroke="#9c7c63" stroke-width="0.11" opacity="0.78"/>
                <path d="M6.9 99.3Q7.2 99.4 7.1 99.7 M3.1 99.5Q3 99.7 2.8 100 M0.6 93Q0.2 93.1 0 92.9 M1.3 91.2Q1.2 91 0.9 90.9 M5.4 89.4Q5.5 89.1 5.3 89 M6.2 89.7Q6.5 89.4 6.3 89.2" stroke="#7c5e48" stroke-width="0.07" opacity="0.45"/>
                <path d="M5.9 99.8Q6 100.1 6.2 100.3 M5.3 99.9Q5.4 100.2 5.3 100.4 M1.4 97.7Q1.3 97.9 1.2 98.1 M1.2 97.4Q0.9 97.5 0.6 97.6 M0.9 96.7Q0.5 96.8 0.5 97.2 M0.6 95.7Q0.4 95.7 0.1 95.7 M0.7 92.6Q0.3 92.8 0.1 92.5 M7 90.2Q7.2 90 7.1 89.8 M7.2 90.4Q7.4 90.3 7.5 90.1 M7.2 90.4Q7.3 90.1 7.7 90" stroke="#6e513d" stroke-width="0.07" opacity="0.62"/>
                <path d="M5.1 100Q5.4 100 5.5 100.4 M4.8 100Q4.8 100.2 4.6 100.3 M0.5 94.2Q0.2 94.2 0 93.9 M0.9 92.1Q0.5 92 0.4 91.7 M2.5 89.9Q2.2 89.9 1.8 89.8 M4 89.3Q4.2 89 4.1 88.6 M5.2 89.3Q5 89 5.1 88.7 M6.9 90.1Q7.1 89.8 7.4 90 M7.7 90.9Q7.8 90.7 8 90.4 M8.9 93.6Q9 93.8 9.3 93.7" stroke="#7c5e48" stroke-width="0.09" opacity="0.45"/>
                <path d="M9 94.2Q8.5 94 8.2 94.1 M8.5 97.5Q8.4 97.3 8.1 97 M6.1 99.8Q6 99.6 5.7 99.4 M4.5 100Q4.5 99.7 4.6 99.4 M0.8 96.7Q1 96.5 1.4 96.3 M0.5 93.3Q0.8 93.2 1.1 93.1 M3.3 89.4Q3.4 90 3.3 90.3 M6.6 89.8Q6.5 90.2 6.2 90.6 M7.8 91Q7.7 91.3 7.3 91.7" stroke="#7a5b46" stroke-width="0.15" opacity="0.3"/>
                <path d="M9 95.9Q8.6 95.7 8.1 95.6 M7.5 98.9Q7.3 98.6 7 98.1 M2.9 99.4Q3 99.3 3.3 98.9 M1.6 98.2Q2 98.1 2.3 98.1 M0.4 95.1Q0.7 95.1 1 95.1 M0.9 91.7Q1.4 92 1.8 92.2 M1.9 90.3Q2 90.7 2.2 91.2 M5 89.2Q4.6 89.6 4.4 90 M8.6 92.5Q8.2 92.4 8 92.4" stroke="#8f6e56" stroke-width="0.15" opacity="0.3"/>
                </g>
                            </g>
                            <ellipse cx="8" cy="95.06" rx="0.75" ry="4.24" transform="rotate(-4 8 95.06)" fill="#4a3023" opacity="0.52" filter="url(#mpct-b14)"/>
                            <g filter="url(#mpct-furB)">
                                <path d="M14.72 81.66 C14.59 81.7 14.46 81.73 14.34 81.77 C14.21 81.81 14.08 81.84 13.95 81.88 C13.82 81.91 13.69 81.95 13.56 81.99 C13.44 82.02 13.31 82.06 13.18 82.1 C13.05 82.14 12.92 82.18 12.8 82.22 C12.67 82.26 12.54 82.3 12.42 82.35 C12.29 82.39 12.17 82.44 12.04 82.49 C11.92 82.53 11.79 82.58 11.67 82.64 C11.55 82.69 11.43 82.74 11.31 82.8 C11.19 82.86 11.07 82.92 10.95 82.98 C10.83 83.04 10.71 83.1 10.6 83.17 C10.48 83.23 10.36 83.3 10.25 83.37 C10.14 83.45 10.03 83.52 9.92 83.6 C9.82 83.68 9.71 83.77 9.61 83.86 C9.51 83.94 9.42 84.04 9.32 84.13 C9.23 84.23 9.14 84.33 9.05 84.43 C8.97 84.53 8.88 84.63 8.79 84.73 C8.71 84.83 8.62 84.94 8.54 85.04 C8.46 85.15 8.38 85.26 8.32 85.37 C8.25 85.49 8.19 85.61 8.14 85.73 C8.1 85.86 8.07 85.99 8.05 86.12 C8.03 86.25 8.02 86.39 8.01 86.52 C8 86.65 8 86.79 8 86.92 C8.01 87.05 8.04 87.19 8.05 87.32 C8.06 87.45 8.09 87.58 8.09 87.72 C8.09 87.85 8.08 87.98 8.07 88.12 C8.06 88.25 8.03 88.38 8.01 88.51 C7.99 88.64 7.97 88.78 7.95 88.91 C7.93 89.04 7.91 89.17 7.89 89.3 C7.88 89.44 7.86 89.57 7.84 89.7 C7.82 89.83 7.81 89.97 7.79 90.1 C7.77 90.23 7.76 90.36 7.75 90.5 C7.74 90.63 7.73 90.76 7.72 90.9 C7.71 91.03 7.71 91.16 7.71 91.3 C7.71 91.43 7.71 91.56 7.71 91.7 C7.72 91.83 7.72 91.96 7.73 92.1 C7.74 92.23 7.75 92.36 7.77 92.5 C7.78 92.63 7.8 92.76 7.82 92.89 C7.84 93.02 7.86 93.16 7.89 93.29 C7.92 93.42 7.95 93.55 7.98 93.68 C8.01 93.81 8.05 93.93 8.09 94.06 C8.13 94.19 8.17 94.32 8.22 94.44 C8.26 94.57 8.31 94.69 8.35 94.82 C8.4 94.94 8.45 95.07 8.51 95.19 C8.56 95.31 8.61 95.43 8.67 95.55 C8.73 95.67 8.79 95.79 8.86 95.91 C8.93 96.02 9 96.13 9.08 96.24 C9.15 96.35 9.23 96.46 9.31 96.56 C9.4 96.67 9.48 96.77 9.57 96.87 C9.66 96.97 9.74 97.07 9.83 97.17 C9.92 97.27 10.01 97.37 10.11 97.46 C10.2 97.56 10.3 97.65 10.39 97.75 C10.49 97.84 10.59 97.93 10.69 98.02 C10.79 98.1 10.89 98.19 11 98.27 C11.1 98.35 11.21 98.43 11.32 98.51 C11.43 98.58 11.54 98.66 11.65 98.74 C11.76 98.81 11.87 98.89 11.98 98.96 C12.09 99.04 12.2 99.12 12.3 99.2 C12.41 99.27 12.52 99.35 12.63 99.43 C12.74 99.51 12.85 99.58 12.96 99.66 C13.07 99.74 13.18 99.81 13.29 99.89 C13.4 99.96 13.51 100.04 13.62 100.11 C13.73 100.18 13.85 100.25 13.96 100.32 C14.08 100.39 14.19 100.45 14.31 100.51 C14.43 100.58 14.55 100.63 14.67 100.69 C14.79 100.74 14.92 100.79 15.04 100.84 C15.16 100.89 15.29 100.94 15.41 100.99 C15.54 101.03 15.67 101.07 15.79 101.11 C15.92 101.16 16.05 101.2 16.17 101.24 C16.3 101.28 16.43 101.32 16.56 101.36 C16.68 101.4 16.81 101.44 16.94 101.47 C17.07 101.51 17.2 101.55 17.32 101.59 C17.45 101.62 17.58 101.66 17.71 101.69 C17.84 101.73 17.97 101.76 18.1 101.8 C18.23 101.83 18.36 101.86 18.48 101.9 C18.61 101.93 18.74 101.96 18.87 101.99 C19 102.02 19.13 102.05 19.26 102.08 C19.39 102.11 19.52 102.14 19.65 102.17 C19.79 102.19 19.92 102.22 20.05 102.24 C20.18 102.27 20.31 102.29 20.44 102.31 C20.57 102.33 20.71 102.34 20.84 102.36 C20.97 102.37 21.11 102.39 21.24 102.4 C21.37 102.41 21.5 102.42 21.64 102.43 C21.77 102.44 21.9 102.44 22.04 102.45 C22.17 102.46 22.3 102.46 22.44 102.47 C22.57 102.48 22.7 102.48 22.84 102.49 C22.97 102.5 23.1 102.5 23.24 102.51 C23.37 102.51 23.5 102.52 23.64 102.52 C23.77 102.53 23.9 102.53 24.04 102.53 C24.17 102.53 24.3 102.53 24.44 102.53 C24.57 102.53 24.7 102.53 24.84 102.53 C24.97 102.53 25.11 102.53 25.24 102.52 C25.37 102.52 25.51 102.51 25.64 102.51 C25.77 102.5 25.91 102.49 26.04 102.48 C26.17 102.47 26.3 102.46 26.44 102.45 C26.57 102.44 26.7 102.43 26.84 102.42 C26.97 102.4 27.1 102.39 27.23 102.37 C27.37 102.36 27.5 102.34 27.63 102.32 C27.76 102.3 27.9 102.28 28.03 102.26 C28.16 102.24 28.29 102.22 28.42 102.2 C28.55 102.18 28.69 102.16 28.82 102.13 C28.95 102.11 29.08 102.09 29.21 102.07 C29.34 102.04 29.48 102.02 29.61 101.99 C29.74 101.97 29.87 101.94 30 101.91 C30.13 101.88 30.26 101.85 30.39 101.82 C30.52 101.78 30.64 101.75 30.77 101.71 C30.9 101.68 31.03 101.64 31.16 101.61 C31.29 101.57 31.42 101.54 31.55 101.5 C31.68 101.47 31.8 101.43 31.93 101.39 C32.06 101.35 32.18 101.3 32.31 101.26 C32.43 101.21 32.56 101.16 32.68 101.11 C32.8 101.05 32.92 101 33.04 100.94 C33.16 100.88 33.29 100.83 33.4 100.77 C33.52 100.71 33.64 100.64 33.76 100.58 C33.87 100.51 33.98 100.43 34.09 100.36 C34.2 100.29 34.31 100.21 34.42 100.14 C34.54 100.06 34.65 100 34.77 99.93 C34.88 99.86 35 99.8 35.12 99.73 C35.23 99.67 35.35 99.6 35.46 99.53 C35.58 99.46 35.69 99.39 35.79 99.31 C35.9 99.23 36 99.14 36.1 99.05 C36.21 98.97 36.3 98.88 36.4 98.79 C36.5 98.7 36.61 98.61 36.7 98.52 C36.8 98.43 36.9 98.34 36.99 98.24 C37.08 98.15 37.17 98.04 37.25 97.94 C37.34 97.84 37.41 97.73 37.5 97.62 C37.58 97.52 37.66 97.41 37.74 97.31 C37.83 97.2 37.91 97.1 37.99 96.99 C38.07 96.88 38.14 96.77 38.22 96.66 C38.29 96.55 38.37 96.44 38.44 96.33 C38.52 96.22 38.59 96.11 38.66 96 C38.73 95.88 38.8 95.77 38.87 95.66 C38.94 95.54 39.01 95.43 39.07 95.31 C39.14 95.19 39.2 95.08 39.26 94.96 C39.32 94.84 39.39 94.72 39.42 94.59 C39.44 94.46 39.43 94.32 39.43 94.19 C39.44 94.06 39.43 93.92 39.45 93.79 C39.47 93.66 39.52 93.53 39.56 93.41 C39.6 93.28 39.66 93.16 39.7 93.03 C39.75 92.91 39.8 92.78 39.83 92.66 C39.86 92.53 39.88 92.39 39.89 92.26 C39.91 92.13 39.92 91.99 39.93 91.86 C39.94 91.73 39.94 91.59 39.95 91.46 C39.96 91.33 39.96 91.19 39.96 91.06 C39.96 90.93 39.96 90.79 39.96 90.66 C39.96 90.53 39.96 90.39 39.96 90.26 C39.96 90.13 39.96 89.99 39.97 89.86 C39.97 89.73 39.97 89.59 39.96 89.46 C39.96 89.33 39.95 89.19 39.93 89.06 C39.92 88.93 39.9 88.8 39.89 88.66 C39.87 88.53 39.86 88.4 39.84 88.27 C39.82 88.13 39.81 88 39.78 87.87 C39.76 87.74 39.74 87.61 39.7 87.48 C39.67 87.35 39.63 87.22 39.6 87.09 C39.56 86.96 39.52 86.83 39.48 86.71 C39.45 86.58 39.41 86.45 39.37 86.32 C39.34 86.19 39.3 86.07 39.26 85.94 C39.22 85.81 39.18 85.68 39.14 85.56 C39.09 85.43 39.04 85.31 38.99 85.19 C38.93 85.06 38.87 84.95 38.81 84.83 C38.76 84.7 38.7 84.58 38.65 84.46 C38.59 84.34 38.54 84.22 38.49 84.09 C38.43 83.97 38.38 83.85 38.32 83.73 C38.26 83.61 38.2 83.49 38.13 83.38 C38.07 83.26 38 83.14 37.93 83.03 C37.86 82.92 37.79 82.8 37.71 82.7 C37.63 82.59 37.55 82.49 37.46 82.39 C37.37 82.29 37.27 82.19 37.18 82.1 C37.08 82.01 36.98 81.92 36.88 81.83 C36.78 81.74 36.68 81.66 36.57 81.58 C36.46 81.5 36.36 81.42 36.25 81.34 C36.14 81.26 36.04 81.17 35.92 81.11 C35.81 81.04 35.68 80.99 35.56 80.94 C35.43 80.9 35.3 80.87 35.17 80.84 C35.04 80.81 34.91 80.79 34.78 80.76 C34.65 80.73 34.52 80.69 34.39 80.66 C34.26 80.63 34.14 80.59 34.01 80.55 C33.88 80.52 33.75 80.49 33.62 80.46 C33.49 80.43 33.36 80.41 33.22 80.39 C33.09 80.38 32.96 80.37 32.82 80.37 C32.69 80.37 32.56 80.38 32.42 80.38 C32.29 80.39 32.16 80.41 32.02 80.43 C31.89 80.44 31.76 80.47 31.63 80.49 C31.5 80.51 31.37 80.54 31.24 80.57 C31.11 80.6 30.98 80.64 30.85 80.68 C30.72 80.71 30.6 80.76 30.47 80.8 C30.34 80.84 30.22 80.88 30.09 80.93 C29.96 80.97 29.84 81.02 29.71 81.06 C29.59 81.1 29.46 81.15 29.33 81.19 C29.21 81.23 29.08 81.27 28.95 81.31 C28.83 81.35 28.7 81.4 28.57 81.44 C28.45 81.48 28.32 81.53 28.2 81.57 C28.07 81.62 27.94 81.66 27.82 81.7 C27.69 81.74 27.56 81.78 27.43 81.81 C27.3 81.84 27.17 81.87 27.04 81.89 C26.91 81.91 26.77 81.92 26.64 81.92 C26.51 81.93 26.37 81.93 26.24 81.93 C26.11 81.93 25.97 81.92 25.84 81.91 C25.71 81.89 25.57 81.88 25.44 81.86 C25.31 81.84 25.18 81.82 25.05 81.79 C24.92 81.76 24.79 81.72 24.66 81.68 C24.53 81.64 24.41 81.6 24.28 81.55 C24.16 81.5 24.04 81.45 23.91 81.4 C23.79 81.35 23.67 81.3 23.54 81.25 C23.42 81.21 23.29 81.16 23.16 81.12 C23.04 81.07 22.92 81.02 22.79 80.97 C22.67 80.93 22.54 80.88 22.42 80.83 C22.29 80.78 22.17 80.73 22.04 80.69 C21.92 80.64 21.79 80.6 21.66 80.56 C21.54 80.52 21.41 80.49 21.28 80.45 C21.15 80.42 21.02 80.39 20.89 80.36 C20.76 80.33 20.63 80.3 20.5 80.28 C20.36 80.26 20.23 80.24 20.1 80.23 C19.97 80.22 19.83 80.21 19.7 80.21 C19.57 80.21 19.43 80.21 19.3 80.23 C19.17 80.24 19.04 80.27 18.91 80.3 C18.78 80.32 18.65 80.36 18.52 80.4 C18.39 80.44 18.26 80.48 18.14 80.52 C18.01 80.56 17.88 80.6 17.75 80.64 C17.63 80.68 17.5 80.72 17.37 80.76 C17.25 80.81 17.12 80.86 17 80.91 C16.87 80.95 16.75 81 16.63 81.05 C16.5 81.1 16.38 81.14 16.25 81.19 C16.12 81.23 16 81.27 15.87 81.31 C15.74 81.35 15.61 81.39 15.49 81.43 C15.36 81.47 15.23 81.51 15.1 81.55 C14.98 81.58 14.85 81.62 14.72 81.66 Z" fill="none" stroke="url(#mpct-botGrad)" stroke-width="1.1" opacity=".13" filter="url(#mpct-b14)"/>
                                <path d="M14.72 81.66 C14.59 81.7 14.46 81.73 14.34 81.77 C14.21 81.81 14.08 81.84 13.95 81.88 C13.82 81.91 13.69 81.95 13.56 81.99 C13.44 82.02 13.31 82.06 13.18 82.1 C13.05 82.14 12.92 82.18 12.8 82.22 C12.67 82.26 12.54 82.3 12.42 82.35 C12.29 82.39 12.17 82.44 12.04 82.49 C11.92 82.53 11.79 82.58 11.67 82.64 C11.55 82.69 11.43 82.74 11.31 82.8 C11.19 82.86 11.07 82.92 10.95 82.98 C10.83 83.04 10.71 83.1 10.6 83.17 C10.48 83.23 10.36 83.3 10.25 83.37 C10.14 83.45 10.03 83.52 9.92 83.6 C9.82 83.68 9.71 83.77 9.61 83.86 C9.51 83.94 9.42 84.04 9.32 84.13 C9.23 84.23 9.14 84.33 9.05 84.43 C8.97 84.53 8.88 84.63 8.79 84.73 C8.71 84.83 8.62 84.94 8.54 85.04 C8.46 85.15 8.38 85.26 8.32 85.37 C8.25 85.49 8.19 85.61 8.14 85.73 C8.1 85.86 8.07 85.99 8.05 86.12 C8.03 86.25 8.02 86.39 8.01 86.52 C8 86.65 8 86.79 8 86.92 C8.01 87.05 8.04 87.19 8.05 87.32 C8.06 87.45 8.09 87.58 8.09 87.72 C8.09 87.85 8.08 87.98 8.07 88.12 C8.06 88.25 8.03 88.38 8.01 88.51 C7.99 88.64 7.97 88.78 7.95 88.91 C7.93 89.04 7.91 89.17 7.89 89.3 C7.88 89.44 7.86 89.57 7.84 89.7 C7.82 89.83 7.81 89.97 7.79 90.1 C7.77 90.23 7.76 90.36 7.75 90.5 C7.74 90.63 7.73 90.76 7.72 90.9 C7.71 91.03 7.71 91.16 7.71 91.3 C7.71 91.43 7.71 91.56 7.71 91.7 C7.72 91.83 7.72 91.96 7.73 92.1 C7.74 92.23 7.75 92.36 7.77 92.5 C7.78 92.63 7.8 92.76 7.82 92.89 C7.84 93.02 7.86 93.16 7.89 93.29 C7.92 93.42 7.95 93.55 7.98 93.68 C8.01 93.81 8.05 93.93 8.09 94.06 C8.13 94.19 8.17 94.32 8.22 94.44 C8.26 94.57 8.31 94.69 8.35 94.82 C8.4 94.94 8.45 95.07 8.51 95.19 C8.56 95.31 8.61 95.43 8.67 95.55 C8.73 95.67 8.79 95.79 8.86 95.91 C8.93 96.02 9 96.13 9.08 96.24 C9.15 96.35 9.23 96.46 9.31 96.56 C9.4 96.67 9.48 96.77 9.57 96.87 C9.66 96.97 9.74 97.07 9.83 97.17 C9.92 97.27 10.01 97.37 10.11 97.46 C10.2 97.56 10.3 97.65 10.39 97.75 C10.49 97.84 10.59 97.93 10.69 98.02 C10.79 98.1 10.89 98.19 11 98.27 C11.1 98.35 11.21 98.43 11.32 98.51 C11.43 98.58 11.54 98.66 11.65 98.74 C11.76 98.81 11.87 98.89 11.98 98.96 C12.09 99.04 12.2 99.12 12.3 99.2 C12.41 99.27 12.52 99.35 12.63 99.43 C12.74 99.51 12.85 99.58 12.96 99.66 C13.07 99.74 13.18 99.81 13.29 99.89 C13.4 99.96 13.51 100.04 13.62 100.11 C13.73 100.18 13.85 100.25 13.96 100.32 C14.08 100.39 14.19 100.45 14.31 100.51 C14.43 100.58 14.55 100.63 14.67 100.69 C14.79 100.74 14.92 100.79 15.04 100.84 C15.16 100.89 15.29 100.94 15.41 100.99 C15.54 101.03 15.67 101.07 15.79 101.11 C15.92 101.16 16.05 101.2 16.17 101.24 C16.3 101.28 16.43 101.32 16.56 101.36 C16.68 101.4 16.81 101.44 16.94 101.47 C17.07 101.51 17.2 101.55 17.32 101.59 C17.45 101.62 17.58 101.66 17.71 101.69 C17.84 101.73 17.97 101.76 18.1 101.8 C18.23 101.83 18.36 101.86 18.48 101.9 C18.61 101.93 18.74 101.96 18.87 101.99 C19 102.02 19.13 102.05 19.26 102.08 C19.39 102.11 19.52 102.14 19.65 102.17 C19.79 102.19 19.92 102.22 20.05 102.24 C20.18 102.27 20.31 102.29 20.44 102.31 C20.57 102.33 20.71 102.34 20.84 102.36 C20.97 102.37 21.11 102.39 21.24 102.4 C21.37 102.41 21.5 102.42 21.64 102.43 C21.77 102.44 21.9 102.44 22.04 102.45 C22.17 102.46 22.3 102.46 22.44 102.47 C22.57 102.48 22.7 102.48 22.84 102.49 C22.97 102.5 23.1 102.5 23.24 102.51 C23.37 102.51 23.5 102.52 23.64 102.52 C23.77 102.53 23.9 102.53 24.04 102.53 C24.17 102.53 24.3 102.53 24.44 102.53 C24.57 102.53 24.7 102.53 24.84 102.53 C24.97 102.53 25.11 102.53 25.24 102.52 C25.37 102.52 25.51 102.51 25.64 102.51 C25.77 102.5 25.91 102.49 26.04 102.48 C26.17 102.47 26.3 102.46 26.44 102.45 C26.57 102.44 26.7 102.43 26.84 102.42 C26.97 102.4 27.1 102.39 27.23 102.37 C27.37 102.36 27.5 102.34 27.63 102.32 C27.76 102.3 27.9 102.28 28.03 102.26 C28.16 102.24 28.29 102.22 28.42 102.2 C28.55 102.18 28.69 102.16 28.82 102.13 C28.95 102.11 29.08 102.09 29.21 102.07 C29.34 102.04 29.48 102.02 29.61 101.99 C29.74 101.97 29.87 101.94 30 101.91 C30.13 101.88 30.26 101.85 30.39 101.82 C30.52 101.78 30.64 101.75 30.77 101.71 C30.9 101.68 31.03 101.64 31.16 101.61 C31.29 101.57 31.42 101.54 31.55 101.5 C31.68 101.47 31.8 101.43 31.93 101.39 C32.06 101.35 32.18 101.3 32.31 101.26 C32.43 101.21 32.56 101.16 32.68 101.11 C32.8 101.05 32.92 101 33.04 100.94 C33.16 100.88 33.29 100.83 33.4 100.77 C33.52 100.71 33.64 100.64 33.76 100.58 C33.87 100.51 33.98 100.43 34.09 100.36 C34.2 100.29 34.31 100.21 34.42 100.14 C34.54 100.06 34.65 100 34.77 99.93 C34.88 99.86 35 99.8 35.12 99.73 C35.23 99.67 35.35 99.6 35.46 99.53 C35.58 99.46 35.69 99.39 35.79 99.31 C35.9 99.23 36 99.14 36.1 99.05 C36.21 98.97 36.3 98.88 36.4 98.79 C36.5 98.7 36.61 98.61 36.7 98.52 C36.8 98.43 36.9 98.34 36.99 98.24 C37.08 98.15 37.17 98.04 37.25 97.94 C37.34 97.84 37.41 97.73 37.5 97.62 C37.58 97.52 37.66 97.41 37.74 97.31 C37.83 97.2 37.91 97.1 37.99 96.99 C38.07 96.88 38.14 96.77 38.22 96.66 C38.29 96.55 38.37 96.44 38.44 96.33 C38.52 96.22 38.59 96.11 38.66 96 C38.73 95.88 38.8 95.77 38.87 95.66 C38.94 95.54 39.01 95.43 39.07 95.31 C39.14 95.19 39.2 95.08 39.26 94.96 C39.32 94.84 39.39 94.72 39.42 94.59 C39.44 94.46 39.43 94.32 39.43 94.19 C39.44 94.06 39.43 93.92 39.45 93.79 C39.47 93.66 39.52 93.53 39.56 93.41 C39.6 93.28 39.66 93.16 39.7 93.03 C39.75 92.91 39.8 92.78 39.83 92.66 C39.86 92.53 39.88 92.39 39.89 92.26 C39.91 92.13 39.92 91.99 39.93 91.86 C39.94 91.73 39.94 91.59 39.95 91.46 C39.96 91.33 39.96 91.19 39.96 91.06 C39.96 90.93 39.96 90.79 39.96 90.66 C39.96 90.53 39.96 90.39 39.96 90.26 C39.96 90.13 39.96 89.99 39.97 89.86 C39.97 89.73 39.97 89.59 39.96 89.46 C39.96 89.33 39.95 89.19 39.93 89.06 C39.92 88.93 39.9 88.8 39.89 88.66 C39.87 88.53 39.86 88.4 39.84 88.27 C39.82 88.13 39.81 88 39.78 87.87 C39.76 87.74 39.74 87.61 39.7 87.48 C39.67 87.35 39.63 87.22 39.6 87.09 C39.56 86.96 39.52 86.83 39.48 86.71 C39.45 86.58 39.41 86.45 39.37 86.32 C39.34 86.19 39.3 86.07 39.26 85.94 C39.22 85.81 39.18 85.68 39.14 85.56 C39.09 85.43 39.04 85.31 38.99 85.19 C38.93 85.06 38.87 84.95 38.81 84.83 C38.76 84.7 38.7 84.58 38.65 84.46 C38.59 84.34 38.54 84.22 38.49 84.09 C38.43 83.97 38.38 83.85 38.32 83.73 C38.26 83.61 38.2 83.49 38.13 83.38 C38.07 83.26 38 83.14 37.93 83.03 C37.86 82.92 37.79 82.8 37.71 82.7 C37.63 82.59 37.55 82.49 37.46 82.39 C37.37 82.29 37.27 82.19 37.18 82.1 C37.08 82.01 36.98 81.92 36.88 81.83 C36.78 81.74 36.68 81.66 36.57 81.58 C36.46 81.5 36.36 81.42 36.25 81.34 C36.14 81.26 36.04 81.17 35.92 81.11 C35.81 81.04 35.68 80.99 35.56 80.94 C35.43 80.9 35.3 80.87 35.17 80.84 C35.04 80.81 34.91 80.79 34.78 80.76 C34.65 80.73 34.52 80.69 34.39 80.66 C34.26 80.63 34.14 80.59 34.01 80.55 C33.88 80.52 33.75 80.49 33.62 80.46 C33.49 80.43 33.36 80.41 33.22 80.39 C33.09 80.38 32.96 80.37 32.82 80.37 C32.69 80.37 32.56 80.38 32.42 80.38 C32.29 80.39 32.16 80.41 32.02 80.43 C31.89 80.44 31.76 80.47 31.63 80.49 C31.5 80.51 31.37 80.54 31.24 80.57 C31.11 80.6 30.98 80.64 30.85 80.68 C30.72 80.71 30.6 80.76 30.47 80.8 C30.34 80.84 30.22 80.88 30.09 80.93 C29.96 80.97 29.84 81.02 29.71 81.06 C29.59 81.1 29.46 81.15 29.33 81.19 C29.21 81.23 29.08 81.27 28.95 81.31 C28.83 81.35 28.7 81.4 28.57 81.44 C28.45 81.48 28.32 81.53 28.2 81.57 C28.07 81.62 27.94 81.66 27.82 81.7 C27.69 81.74 27.56 81.78 27.43 81.81 C27.3 81.84 27.17 81.87 27.04 81.89 C26.91 81.91 26.77 81.92 26.64 81.92 C26.51 81.93 26.37 81.93 26.24 81.93 C26.11 81.93 25.97 81.92 25.84 81.91 C25.71 81.89 25.57 81.88 25.44 81.86 C25.31 81.84 25.18 81.82 25.05 81.79 C24.92 81.76 24.79 81.72 24.66 81.68 C24.53 81.64 24.41 81.6 24.28 81.55 C24.16 81.5 24.04 81.45 23.91 81.4 C23.79 81.35 23.67 81.3 23.54 81.25 C23.42 81.21 23.29 81.16 23.16 81.12 C23.04 81.07 22.92 81.02 22.79 80.97 C22.67 80.93 22.54 80.88 22.42 80.83 C22.29 80.78 22.17 80.73 22.04 80.69 C21.92 80.64 21.79 80.6 21.66 80.56 C21.54 80.52 21.41 80.49 21.28 80.45 C21.15 80.42 21.02 80.39 20.89 80.36 C20.76 80.33 20.63 80.3 20.5 80.28 C20.36 80.26 20.23 80.24 20.1 80.23 C19.97 80.22 19.83 80.21 19.7 80.21 C19.57 80.21 19.43 80.21 19.3 80.23 C19.17 80.24 19.04 80.27 18.91 80.3 C18.78 80.32 18.65 80.36 18.52 80.4 C18.39 80.44 18.26 80.48 18.14 80.52 C18.01 80.56 17.88 80.6 17.75 80.64 C17.63 80.68 17.5 80.72 17.37 80.76 C17.25 80.81 17.12 80.86 17 80.91 C16.87 80.95 16.75 81 16.63 81.05 C16.5 81.1 16.38 81.14 16.25 81.19 C16.12 81.23 16 81.27 15.87 81.31 C15.74 81.35 15.61 81.39 15.49 81.43 C15.36 81.47 15.23 81.51 15.1 81.55 C14.98 81.58 14.85 81.62 14.72 81.66 Z" fill="none" stroke="url(#mpct-botGrad)" stroke-width=".5" opacity=".30" filter="url(#mpct-b04)"/>
                                <g clip-path="url(#mpct-clipBot)">
                                    <rect x="-1" y="76" width="47" height="34" fill="url(#mpct-botGrad)"/>
                                    <ellipse cx="18.7" cy="89.4" rx="5.75" ry="3.98" fill="#a37961" opacity="0.4" filter="url(#mpct-b26)"/>
                                    <ellipse cx="14.72" cy="88.07" rx="8.4" ry="5.3" transform="rotate(-10 14.72 88.07)" fill="#734e3d" opacity="0.6" filter="url(#mpct-b26)"/>
                                    <ellipse cx="22.67" cy="94.26" rx="9.5" ry="6.85" fill="#7c5947" opacity="0.55" filter="url(#mpct-b26)"/>
                                    <ellipse cx="22.67" cy="94.04" rx="5.75" ry="4.2" fill="#6a4838" opacity="0.42" filter="url(#mpct-b26)"/>
                                    <ellipse cx="35.71" cy="91.39" rx="5.3" ry="9.28" fill="#deb69a" opacity="0.78" filter="url(#mpct-b26)"/>
                                    <ellipse cx="24.88" cy="101.55" rx="11.93" ry="2.56" fill="#d2ab90" opacity="0.45" filter="url(#mpct-b26)"/>
                                    <ellipse cx="12.51" cy="90.28" rx="7.07" ry="7.51" fill="#6f4c3b" opacity="0.36" filter="url(#mpct-b26)"/>
                                    <ellipse cx="32.4" cy="99.56" rx="7.96" ry="3.45" fill="#deb89e" opacity="0.4" filter="url(#mpct-b20)"/>
                                    <ellipse cx="8.53" cy="94.48" rx="2.43" ry="6.63" fill="#c29d80" opacity="0.45" filter="url(#mpct-b20)"/>
                                    <ellipse cx="25.77" cy="83.83" rx="13.7" ry="0.71" fill="#5f3e30" opacity="0.4" filter="url(#mpct-b14)"/>
                                    <ellipse cx="25.77" cy="83.48" rx="12.82" ry="0.49" fill="#593a2c" opacity="0.32" filter="url(#mpct-b10)"/>
                                    <ellipse cx="24.44" cy="103.1" rx="14.14" ry="1.06" fill="#7a5744" opacity="0.35" filter="url(#mpct-b14)"/>
                                    <ellipse cx="16.93" cy="100.23" rx="5.75" ry="1.99" fill="#c8a488" opacity="0.45" filter="url(#mpct-b26)"/>
                                    <ellipse cx="37.04" cy="84.01" rx="2.65" ry="2.03" fill="#dcb79c" opacity="0.5" filter="url(#mpct-b20)"/>
                                    <ellipse cx="14.63" cy="83.3" rx="4.07" ry="1.77" fill="#b48d75" opacity="0.4" filter="url(#mpct-b20)"/>
                                    <ellipse cx="35.05" cy="83.21" rx="3.09" ry="1.77" fill="#c7a189" opacity="0.35" filter="url(#mpct-b20)"/>
                                    <g fill="none" stroke-linecap="round">
                <path d="M14.7 87.5Q14.3 87.1 13.7 87.1 M29.2 87.1Q30.1 87 30.9 87 M38.8 93.5Q39.5 93.4 40.3 93.5 M17.2 100.3Q16.9 100.7 16.6 101.2 M25 102.2Q24.9 102.7 25 103.2 M33.8 80.9Q34 80.4 34.3 79.9 M8.7 91Q8.2 91 7.7 91 M16.7 90.1Q16 89.7 15.2 89.5 M10.7 93Q10.1 93 9.6 92.8 M26.6 101.6Q27 102.1 27.2 102.6 M35.8 97.5Q36.4 97.8 36.8 98.3 M16.6 95.6Q16.3 96 15.8 96.3 M16.3 85Q15.6 84.8 15.1 84.2 M25.3 97Q25.7 97.8 26.2 98.6 M22 85.3Q22 84.7 21.7 84.2 M17.1 97.8Q16.8 98.1 16.5 98.4 M10.3 91.7Q9.3 92 8.4 91.9 M32.4 86.6Q33.2 86.7 34 86.5 M16.5 97.8Q16.5 98.3 16.1 98.6 M9.5 88.8Q9 88.4 8.4 88.3 M20.9 98.9Q20.7 99.3 20.4 99.7 M16.8 98Q16 98.5 15.3 99.3 M20 93.8Q19 93.9 18.2 94.4 M11.1 82.9Q10.5 82.2 9.8 81.5" stroke="#dab89e" stroke-width="0.08" opacity="0.13"/>
                <path d="M31.2 85.1Q31.9 85 32.7 84.8 M25.3 92.8Q25.5 93.6 25.3 94.5 M21.9 92.4Q21.6 92.8 21.3 93.3 M19.5 96.5Q19.4 97 19.2 97.4 M25.7 98.8Q26.2 99.5 26.4 100.4 M29 84.2Q29 83.7 29.2 83.2 M19.5 96.8Q19.4 97.4 19.3 98 M22.1 85.5Q21.5 85.4 21.3 84.9 M27.9 98.7Q28.4 99 28.6 99.4 M30.9 94.4Q31.4 94.7 31.9 95.2 M8.4 90.3Q7.8 90.4 7.1 90.5 M26.4 89.4Q27 89.3 27.5 89.3 M14.1 98.4Q13.8 98.7 13.4 99.1 M9.8 92.1Q9.3 92.2 8.8 92.1 M30.2 90.1Q30.9 89.5 31.8 89.3" stroke="#a57e67" stroke-width="0.11" opacity="0.09"/>
                <path d="M26.7 92.4Q27.2 92.5 27.4 92.9 M11.9 89.7Q11.4 89.6 11 89.4 M25.9 89Q26.6 88.4 27.2 87.7 M35.7 82.8Q36.1 82.5 36.3 82.1 M29.1 95.4Q29.8 95.5 30.3 95.9 M33.6 85.9Q34.2 85.1 35 84.6 M30.8 100.1Q31.1 100.6 31 101.2 M15.6 84.4Q14.9 84.3 14.4 83.9 M21.9 91.4Q21.2 91.8 20.4 92.1 M30.2 101.5Q30.5 101.9 30.9 101.9 M25.8 88Q25.9 87.4 26.3 87 M17.3 88.8Q16.7 88.9 16 88.8 M30 96.1Q30.9 96.3 31.7 96.8 M32.8 100.2Q33.2 100.9 33.3 101.7 M30.4 89.1Q30.9 88.7 31.5 88.7 M38.9 85.8Q39.5 85.6 40.1 85.7 M19.7 93.4Q19.1 93.5 18.6 93.6 M18.3 81.1Q17.7 80.6 17 80.3 M11.9 96.2Q11.2 96.2 10.6 96.1 M26.1 84.9Q26.1 84.1 26.3 83.3 M24.7 89.4Q24.6 88.4 25 87.4 M30.7 94.1Q31 94.5 31.3 95" stroke="#a57e67" stroke-width="0.08" opacity="0.13"/>
                <path d="M15.5 88.1Q15.1 87.9 14.7 87.8 M25 91.3Q25.3 92 25.8 92.6 M28.6 86.6Q29.1 85.9 29.4 85 M20.9 87.2Q20.9 86.8 20.7 86.5 M37.2 94.3Q38.1 94.7 38.9 95.1 M11.6 93Q10.8 93.4 10.3 94 M16 85.2Q15.4 85 14.9 84.5 M8.7 88.8Q8.3 89 7.8 88.9 M8.1 88.4Q7.4 88.5 6.6 88.5 M14.6 96.8Q13.9 97.2 13.1 97.4 M30.2 100.4Q30.6 100.5 30.8 100.9 M37.8 94.3Q38.5 94.9 39.1 95.5 M19.1 89.9Q18.2 89.6 17.3 89.5 M14.5 95.2Q13.6 95.2 12.8 95.4 M12.6 88.4Q12.1 88.3 11.5 88.4 M35.4 82.1Q35.8 81.7 35.9 81.2 M22.8 101.9Q23.1 102.4 23 103.1 M22.4 100.4Q22.4 100.9 22.5 101.3 M37.8 96.8Q38.3 97.2 38.8 97.5 M13 91.1Q12.6 91.6 12.1 91.8 M19.8 99.3Q19.7 99.9 19.5 100.4 M28.1 84.2Q28.8 83.8 29.5 83.5" stroke="#e6c6ad" stroke-width="0.08" opacity="0.18"/>
                <path d="M11.7 85.1Q11.3 84.9 10.7 84.7 M25.7 95.4Q26 96.4 25.9 97.3 M13 87Q12.6 86.5 12 86.4 M16.7 99.8Q16 100.1 15.6 100.7 M27.2 102.1Q27.2 102.9 26.8 103.6 M34.8 92.8Q35.6 92.6 36.3 92.3 M22.1 99.3Q22.2 99.9 22.4 100.4 M14.5 86.9Q13.9 86.3 13.1 85.9 M31.5 93.9Q31.7 94.4 32.2 94.6 M11.9 89.5Q11.1 89.2 10.3 89.2 M20.2 91.1Q19.5 90.9 18.7 90.7 M14.9 87.5Q14.1 87 13.5 86.3 M34.7 85.5Q35.3 85 35.8 84.5 M15.1 100Q14.8 100.4 14.9 100.9 M37.2 93.6Q37.9 93.7 38.7 93.7 M11.3 86.9Q10.7 87.1 10.1 87 M15.2 87.1Q14.3 87.1 13.4 87.1 M32.3 92.2Q33.2 91.9 34.1 91.9 M17.3 84.2Q17 83.7 16.5 83.4 M14.8 89.2Q14.4 88.9 13.9 88.6 M17.4 101.5Q17 102.3 16.7 103 M20.4 96Q20 96.8 20.1 97.8 M29.7 89.8Q30.6 89.8 31.4 89.5 M22.2 100.5Q22 101.2 21.9 102" stroke="#7c5946" stroke-width="0.08" opacity="0.13"/>
                <path d="M14.6 93.5Q13.9 93.8 13.1 93.9 M22.4 82.3Q22.4 81.5 22.4 80.7 M25 83.7Q24.8 83 24.9 82.4 M21.3 93.2Q20.9 93.6 20.9 94.2 M9.4 93.2Q8.4 93 7.4 93 M12.3 87.1Q11.5 87.4 10.7 87.2 M36.3 96.9Q36.8 97.3 37.5 97.3 M15 90.3Q14.5 90.3 14.1 90 M34.3 85.1Q34.7 84.5 35.3 84 M13.2 89.4Q12.8 89.2 12.3 89 M36.9 86.4Q37.5 86.3 38 86.6 M13.4 94.5Q13 94.6 12.7 95 M12.2 88.6Q11.9 88.2 11.4 88 M17.8 96.4Q17.3 97.1 17.2 97.9 M23.4 94.2Q23.2 94.8 22.9 95.4 M23.3 100Q23.1 100.9 23.3 101.8 M17.8 86.9Q17.1 86.5 16.4 86.2 M23.4 84.7Q23.8 83.9 24.1 83 M13.1 90.8Q12.2 90.8 11.3 91 M13.8 87.1Q13.4 86.9 12.9 86.6 M15.5 92.2Q15 92.4 14.6 92.8 M35.7 99.2Q36.6 99.5 37.4 99.9" stroke="#dab89e" stroke-width="0.11" opacity="0.13"/>
                <path d="M13.7 97.6Q12.9 97.5 12 97.8 M36.6 96.3Q37 96.7 37.5 96.9 M23.1 96.1Q23.5 96.9 23.5 97.7 M32.2 98Q32.4 98.6 32.6 99.2 M26.1 94Q26.2 94.4 26.1 94.8 M9.4 85.2Q8.7 85.1 8 85.1 M29.3 89.7Q30.1 90 31 90.2 M21.9 92.2Q21.4 92.7 20.9 93.2 M25.2 91.6Q25.6 92.2 26.2 92.7 M19 87.9Q18.4 88 17.7 87.8 M26.3 85.6Q26.6 85.3 27 85.1 M14.2 88Q13.9 87.4 13.3 87.2 M35.9 93.1Q36.6 93.2 37.3 93.2 M25.7 97.1Q25.9 97.7 26.1 98.3 M35.5 95.9Q35.9 96.1 36 96.5 M21.5 81Q21.1 80.3 21.1 79.5 M30.6 92.1Q31.5 92.3 32.3 92.6 M30.2 86.4Q30.9 86.4 31.6 86.1 M16.6 85.6Q16.2 85.4 15.7 85.5 M16.3 82.7Q15.5 82.2 14.6 82 M17.3 92.6Q16.8 93.5 16 94 M35.8 86.8Q36.3 86.4 36.9 86 M15.8 85.5Q15.5 85 15 84.7 M33.3 86.6Q33.7 86.3 34.2 86.1 M22.3 89Q21.8 89 21.5 88.8 M27.3 85.7Q27.5 85.1 27.6 84.4 M10.1 93.2Q9.6 93.5 9 93.6 M33.7 85Q34.3 84.7 34.9 84.4 M32 89.7Q32.3 89.4 32.7 89.3 M17.8 81.8Q17.5 80.9 16.9 80.1 M35.1 97.5Q35.7 98.3 36.4 99 M34.3 97.2Q34.8 97.2 35.3 97.3 M20.5 96.6Q20.2 97.1 19.7 97.4" stroke="#cfa98f" stroke-width="0.08" opacity="0.13"/>
                <path d="M29.7 85.9Q30 85.6 30.4 85.4 M9.6 95.9Q8.9 96 8.2 96.1 M22.6 83.5Q22.8 82.6 23 81.6 M19.5 87Q18.8 86.6 17.9 86.6 M38.9 93.1Q39.8 92.8 40.8 92.5 M30.9 94.9Q31.7 95.2 32.6 95.1 M30 95Q30.7 95.2 31.4 95.6 M31 86.5Q31.8 85.9 32.7 85.7 M27.8 101.5Q28.2 102.1 28.7 102.5 M34.5 80.7Q34.5 80.3 34.8 80 M35 95.4Q35.4 95.7 35.7 96 M27.8 92.9Q28.5 93.6 28.9 94.4 M34.5 90.4Q35.3 90 36.2 89.7 M23.3 81.4Q23.3 80.9 23.3 80.4 M12 96.9Q11.8 97.5 11.3 97.8 M9.1 86.7Q8.1 86.7 7.1 87" stroke="#7c5946" stroke-width="0.11" opacity="0.13"/>
                <path d="M37.4 96.9Q38 97 38.6 96.8 M23.5 86.5Q23.8 85.8 24.1 85.1 M25 98.7Q25.1 99.3 24.9 99.9 M33.9 86.1Q34.5 85.6 35.2 85.2 M35.7 91.4Q36.4 92 37.2 92.5 M14.2 94.4Q13.6 94.4 12.9 94.5 M15.3 98Q14.5 98.4 13.9 99 M37 91.8Q37.5 91.8 37.9 91.8 M24.9 83.4Q24.8 82.8 24.9 82.1 M10.7 96Q9.8 95.9 8.9 95.7 M25.2 86Q25.2 85.1 25.2 84.3 M33.9 92.3Q34.4 92.1 35 92 M19.4 92.3Q18.6 92.1 17.7 92.3 M32.9 97.4Q33.3 98 33.5 98.8 M36.9 86.3Q37.7 86.1 38.6 86.1 M20 85.3Q19.5 84.5 18.9 83.9 M25.5 98.7Q25.6 99.1 25.8 99.5 M37.7 90.4Q38.6 90 39.5 89.7 M30.4 93.2Q31.1 93.6 31.9 93.7 M23.2 83.1Q22.9 82.4 22.4 81.6" stroke="#dab89e" stroke-width="0.08" opacity="0.18"/>
                <path d="M15.5 92Q14.6 92.3 13.6 92.1 M27.9 87.6Q28.4 87.3 28.9 86.9 M17 93.4Q16.3 93.4 15.6 93.4 M17.8 97.2Q17.5 97.8 16.9 98.3 M27.1 88Q27.9 87.8 28.6 87.5 M26.1 94Q26.3 94.4 26.2 94.8 M28.8 90.9Q29.8 91.1 30.7 91 M33.4 81.1Q34 80.3 34.2 79.3 M26 92.7Q26.5 93.4 27.1 94.1 M11.5 88.8Q10.8 89.1 10.1 89.2 M12 87.3Q11.4 87.3 10.9 87.6 M12.1 88Q11.1 88 10.1 88.3 M19.4 89.9Q19 89.5 18.5 89.3 M16.1 82.2Q15.6 82 15.3 81.5 M28.4 94.7Q28.9 95.2 29 95.9 M26.4 90.2Q26.9 90.3 27.4 90" stroke="#8d6853" stroke-width="0.11" opacity="0.09"/>
                <path d="M31.5 89.8Q32 90 32.6 90.1 M18.6 91.7Q17.9 91.8 17.3 92.3 M9.8 88.4Q9.2 88.1 8.7 87.7 M9.8 84.6Q9.5 84.2 9.1 84.1 M10.7 87.4Q10.1 87.2 9.6 87 M16.6 81.2Q15.9 80.8 15.2 80.3 M30.8 99.4Q31.1 99.7 31.1 100.3 M11 90.5Q10.5 90.8 9.9 90.7 M32.6 98.2Q33 98.6 33.5 98.8 M14.8 98.6Q14.4 98.8 14 99 M25.3 89.7Q25.7 89.6 26.2 89.6 M26.1 93Q26.5 93.9 27 94.8 M31.9 96.5Q32.2 97 32.7 97.1 M33.9 85.8Q34.8 85.4 35.6 85 M25.2 95Q25.4 95.9 25.8 96.6 M13.1 87.2Q12.4 87 11.8 86.4 M32.4 83.8Q32.6 83.4 32.8 82.9 M30.4 85.1Q31.2 85.1 32 84.8" stroke="#a57e67" stroke-width="0.11" opacity="0.13"/>
                <path d="M8.7 87.8Q7.9 88.2 7 88.2 M28 92.2Q28.8 92.8 29.4 93.6 M8.5 89.4Q8.1 89.8 7.5 89.9 M9.3 87.6Q8.7 87.3 8.1 86.9 M15.1 87.3Q14.4 87.2 13.6 87.5 M26 93.3Q26 93.8 26.1 94.2 M30.4 88.7Q31.1 88.1 31.9 87.8 M20.6 87.6Q20.2 87.4 19.7 87.4 M14.3 84Q13.5 83.8 12.8 83.5 M37.8 85.3Q38.8 85.5 39.8 85.3 M32.5 86.2Q33.2 86.2 33.8 85.9 M20.3 88Q19.5 87.7 18.6 87.5 M15.2 85.4Q14.5 85 14 84.3 M30.9 87.1Q31.4 86.4 32 85.8 M14.4 83.3Q13.6 83 12.9 82.4 M23.7 83.4Q23.3 82.6 22.8 82 M18 97.9Q17.2 98.4 16.2 98.6 M26.2 100Q26 100.9 25.9 101.9 M15.4 93.5Q14.7 93.2 14 93.4 M26.6 94.7Q26.9 95 27.3 95.2 M14.3 83.3Q14 82.7 13.5 82.4" stroke="#e6c6ad" stroke-width="0.11" opacity="0.13"/>
                <path d="M24.5 99.3Q24.7 100.3 24.5 101.3 M25.5 98.6Q25.3 99.4 25.4 100.2 M39.6 89Q40.1 89.4 40.7 89.4 M11.9 85.6Q11.1 85.3 10.3 85.3 M15.7 86.8Q15.1 86.4 14.7 85.8 M21.8 81.2Q21.7 80.3 22 79.4 M16.7 94.5Q16.2 95.2 15.5 95.7 M21.6 97.3Q21.3 98.1 21 98.9 M39.1 85.6Q39.8 85.8 40.6 85.6 M24.5 90.1Q25.1 89.7 25.7 89.2 M29.4 84.6Q29.4 84.1 29.8 83.8 M10.7 83.2Q10.3 82.6 9.6 82.4 M11.7 94.6Q11 94.9 10.4 94.9 M11.7 97.2Q11 97.7 10.3 98.2 M26 96.7Q26.3 97.3 26.7 97.7 M34.3 80.9Q35 80.7 35.7 80.4 M16.6 83.8Q16.1 83.1 15.8 82.3 M26.1 85.1Q26 84.6 26.2 84.1 M10.4 92.6Q9.9 92.8 9.6 93.2 M34.4 94.9Q34.9 95.4 35.6 95.6 M9.8 91.8Q9.3 92 8.8 92.2" stroke="#cfa98f" stroke-width="0.11" opacity="0.18"/>
                <path d="M13.2 88.6Q12.4 88.2 11.5 87.9 M35.8 91.8Q36.7 91.7 37.6 91.9 M37.4 89.8Q37.7 89.5 38.2 89.5 M22.4 90.1Q21.6 89.7 20.8 89.2 M33.6 95.7Q34 96.3 34.2 96.8 M39.7 88.6Q40.6 88.6 41.5 88.8 M20.9 87.1Q20.2 86.6 19.6 85.9 M17.9 89.8Q17.3 89.5 16.6 89.6 M12.1 98.6Q11.6 98.8 11.3 99.2 M10.6 90.2Q9.6 90 8.8 89.4 M29.8 93.4Q30.3 93.6 30.8 93.4 M19.6 84.5Q19 84.2 18.4 84" stroke="#a57e67" stroke-width="0.08" opacity="0.09"/>
                <path d="M27.4 84.2Q28.1 83.5 28.9 83.2 M19.2 97.6Q18.5 97.9 18 98.5 M17.7 94.2Q17.2 94.4 16.6 94.3 M18.8 91.2Q18.3 91.1 17.8 91.2 M31.3 88.4Q32.1 88.1 32.7 87.5 M11.9 94.9Q11.3 94.9 10.7 94.8 M27.1 85.9Q27.3 85.1 27.7 84.5 M26.9 97.9Q27.2 98.6 27.6 99.3 M25.5 99.6Q25.9 100.1 26.2 100.6 M27.1 99.2Q26.8 100 26.8 101 M34.9 83.9Q35.5 83.4 35.8 82.7" stroke="#e6c6ad" stroke-width="0.11" opacity="0.18"/>
                <path d="M10.1 86.9Q9.3 86.4 8.6 85.7 M39.1 94.5Q39.8 95.1 40.5 95.6 M34.5 83.6Q35.3 83.2 36.1 83.2 M38.5 84.3Q39.4 84 40.3 83.8 M18.3 96Q17.8 96.4 17.5 97 M17.1 89.1Q16.1 88.9 15.2 88.6 M23.1 84.4Q23.2 83.4 23.7 82.6 M24.5 88.5Q24.8 88.1 24.9 87.7 M16.4 82.3Q16.1 81.8 15.7 81.3 M12.6 89Q11.8 88.7 11.1 88.2 M27.9 101.1Q28 101.9 27.9 102.8 M37.5 92.5Q38.1 92.4 38.7 92.6 M13.2 82.3Q12.7 81.5 12.4 80.7 M25.4 98.1Q25.2 98.9 25.3 99.7" stroke="#7c5946" stroke-width="0.08" opacity="0.09"/>
                <path d="M13.2 92.1Q12.3 92.2 11.4 92.3 M14.9 82.6Q14.3 82.5 13.9 82 M21.8 87.6Q21.4 87.4 21.2 86.9 M36 90.1Q36.7 90.3 37.4 90.2 M32.5 100.8Q32.7 101.3 33 101.7 M38 85.9Q38.8 85.7 39.6 85.9 M9.7 95.3Q8.9 95.2 8.1 95.5 M31.7 100.9Q32.4 101.1 33 101.6 M20.8 83.6Q20.2 83 19.6 82.5 M17.9 83.9Q17.3 83.3 16.6 82.9 M19.7 100.3Q19.4 100.7 18.9 100.9 M38.9 91.8Q39.4 92.1 39.9 92 M32.4 89.9Q32.9 90.2 33.3 90.5 M19.8 82.2Q19.3 81.5 19.1 80.7 M27.9 85.8Q28.3 85 28.9 84.2 M30.1 86.6Q30.3 86.2 30.6 85.8 M30.9 100.6Q31.3 101 31.4 101.6 M33.1 96.7Q33.3 97.3 33.8 97.8 M38 84.1Q38.4 84.3 38.9 84.2 M18.6 80.9Q18.6 80.3 18.4 79.9 M29.1 84.9Q29.1 84.3 29.5 83.9 M21.7 100Q21.9 100.8 22.2 101.6 M11.7 97.4Q11.2 97.7 10.7 97.8 M18.1 85.1Q17.5 84.6 16.9 84.3 M30.5 93.5Q31.2 94 31.8 94.7 M16 100.3Q15.4 100.9 14.7 101.3 M32 97.5Q32.2 97.8 32.3 98.2 M39.5 93.6Q40.2 93.9 40.9 94.4" stroke="#dab89e" stroke-width="0.11" opacity="0.18"/>
                <path d="M34.5 97.5Q34.8 98.1 35.4 98.6 M18.4 90.3Q17.7 90.4 17 90.6 M29.7 101Q29.9 101.6 30.4 102 M29.5 88.7Q30.3 88.2 31.1 87.8 M16.3 86Q15.6 85.6 14.9 85.3 M35.1 89.1Q36 89.2 36.9 89.3 M33.7 90Q34.5 90.1 35.2 90.5 M25.5 98.4Q25.6 99 25.9 99.6 M31.5 91.1Q32.3 91.6 32.9 92.1 M18 87Q17.1 87.1 16.2 86.9 M24.9 85.3Q25.1 84.6 25 83.8 M9.3 93Q8.7 93 8.2 93 M39.7 90.3Q40.3 90.2 40.8 90.6 M32.2 98.2Q32.5 99 33.1 99.7 M30.2 87.6Q30.7 87.7 31.2 87.4 M18.2 81.8Q17.6 81.2 16.8 81 M22.3 101.9Q22.2 102.5 22 103 M14.8 85.8Q14.3 85.7 13.9 85.8 M34 86.9Q34.3 86.4 34.8 86.1 M19.4 88.8Q18.8 88.6 18.3 88.1 M27.7 98.8Q28 99 28.3 99.3 M16 92.9Q15.4 92.9 14.7 92.9 M23 100.5Q23.2 101.2 23.4 101.8 M32.9 96.4Q33.6 96.8 34 97.5 M18 92.3Q17.6 92.5 17.5 92.9" stroke="#cfa98f" stroke-width="0.08" opacity="0.18"/>
                <path d="M25 89.4Q25.1 88.9 25.4 88.4 M32 89.2Q32.9 89.6 33.9 89.7 M22.3 94.8Q22.3 95.3 21.9 95.8 M23.7 84.7Q24.1 84.2 24.3 83.5 M20.4 90.1Q19.9 90.3 19.4 90.3 M29.5 93.7Q30.2 94.3 31 94.8 M33.4 93.5Q34.3 93.4 35.2 93.6 M16.9 81.7Q16.3 81.2 15.8 80.7 M31.1 100.4Q31.5 100.9 32.1 101" stroke="#8d6853" stroke-width="0.08" opacity="0.09"/>
                <path d="M36.7 88.5Q37.3 88.4 37.9 88.4 M20.5 100.8Q20.4 101.4 20.1 101.9 M18.4 97.6Q17.7 98 17.1 98.4 M28.6 96.7Q29.1 97.4 29.8 98 M36.3 94.2Q36.8 94.3 37.3 94.5 M18.3 92.8Q17.8 93.1 17.4 93.7 M22.9 96.5Q22.8 97.3 22.4 98 M30 93.9Q30.5 94.6 30.9 95.4 M21.1 94.6Q20.9 95.4 20.7 96.1 M39.1 93.4Q39.9 93.2 40.8 93.3 M21.5 94.9Q21.1 95.1 20.8 95.5 M29.6 88.3Q30.5 88.3 31.3 87.9 M11.6 88.8Q11.2 88.6 10.8 88.3 M15.6 99.4Q15.1 100.2 14.8 101 M33 89.7Q33.7 89.5 34.3 89.3 M36.6 88.7Q37 88.9 37.5 88.8" stroke="#7c5946" stroke-width="0.11" opacity="0.09"/>
                <path d="M27.2 96Q27.5 96.9 27.4 97.8 M16.8 101.2Q16.6 101.6 16.5 102.1 M31.5 88.2Q31.9 87.9 32.4 87.5 M32.1 88.6Q32.7 88.6 33.3 88.7 M19.2 81.7Q19 81.4 18.6 81.1 M11.2 94.6Q10.7 94.5 10.2 94.7 M15.3 89.9Q14.8 90.1 14.3 90.2 M38.1 89.3Q38.6 89.4 39.1 89.3 M30.1 98.7Q30.3 99.7 30.7 100.6 M33.1 90.6Q33.9 91 34.8 91.3 M31.1 97.3Q31.3 98.1 31.8 98.7 M38.9 94.1Q39.5 94.3 40.1 94.3 M18.4 84.1Q18.1 83.7 18 83.2 M23.2 83.4Q23.5 82.5 23.8 81.6 M19.3 87.5Q18.3 87.3 17.4 87.2 M22.4 90.3Q21.5 90.4 20.7 90.4" stroke="#8d6853" stroke-width="0.11" opacity="0.13"/>
                <path d="M32 86.1Q32.6 85.4 33.2 84.7 M32.8 84.2Q33.1 83.4 33.7 82.9 M35.7 89.9Q36.1 89.8 36.6 89.6 M32.3 87.9Q32.7 88.1 33.1 87.9 M34.5 86.5Q35.1 86.4 35.6 86.2 M37.1 91.6Q37.6 91.9 38 92.2 M16.3 95.9Q15.8 95.9 15.2 96 M36.2 82.9Q36.6 82.5 36.7 81.9 M30.8 88.9Q31.7 88.6 32.6 88.7 M8.2 92.7Q7.5 92.8 6.8 92.7 M19.1 100.7Q18.8 101.5 18.5 102.4 M36.8 90Q37.3 89.7 37.8 89.7 M26.3 92.9Q27.1 93.4 28 93.8 M30 101.6Q30.5 102.1 31.1 102.5" stroke="#e6c6ad" stroke-width="0.08" opacity="0.13"/>
                <path d="M16.3 95.8Q15.7 96.2 15.3 96.7 M14.1 85.4Q13.4 85.2 12.6 85.4 M26.5 93.4Q27.1 94.2 27.6 94.9 M24.8 95.6Q25 96.1 25.3 96.6 M13.3 87.3Q12.6 87.4 11.8 87.5 M26.7 96.3Q27 97.1 27.4 97.8 M30.6 95.8Q31.5 96.2 32.2 96.8 M33.2 88.7Q33.5 88.5 33.9 88.3 M33.4 83.3Q33.6 82.6 34.1 81.9 M18.6 101.1Q18 101.7 17.3 102 M13.9 82.8Q13.2 82.6 12.6 82.3 M36.2 81.8Q36.9 81.6 37.5 81.2 M21.3 86Q21 85.4 20.8 84.8 M36.1 82.7Q36.4 82.3 36.8 82 M8.6 92.3Q7.9 93 7 93.4 M26.1 89.6Q26.8 89.4 27.4 89.1 M25.6 83.4Q26 82.7 26.1 81.8 M12.4 97.8Q11.9 97.9 11.4 97.8 M14.4 81.8Q13.7 81.4 13 81.3 M18.4 81.7Q17.9 81.2 17.2 80.8 M30 93.5Q30.9 93.8 31.8 93.7 M30 99.8Q30.4 100.5 31 101.1" stroke="#cfa98f" stroke-width="0.11" opacity="0.13"/>
                <path d="M23.6 88.7Q23.3 88.4 23 88 M14.7 89.4Q14.3 89.2 13.7 89.3 M32.9 95.8Q33.6 96 34.3 96.4 M12.1 88.6Q11.2 88.5 10.4 88.1 M26.8 97.4Q27.2 98 27.5 98.6 M26.6 89.4Q27 89.3 27.2 88.9 M17.8 94.5Q17.2 94.8 16.6 94.9 M13.6 95.5Q13.2 95.4 12.8 95.6 M18.7 101.5Q18.1 102.2 17.8 103 M9.7 92.3Q8.9 92.1 8.2 91.7 M29.4 89.7Q30.2 89.5 31 89.1 M34.5 99.9Q34.9 100.5 35.6 100.9 M25.2 96.1Q25.3 96.5 25 96.9 M32 87.6Q32.5 86.9 33.3 86.3 M18.8 98.6Q18.7 99.4 18.5 100.2 M36.4 90.3Q37.1 90.4 37.7 90.4 M17.9 83.3Q17.6 82.9 17.1 82.9 M14.7 87.6Q13.8 87.9 12.8 87.9 M32.6 83.3Q32.7 82.7 33.1 82.1" stroke="#8d6853" stroke-width="0.08" opacity="0.13"/>
                </g>
                                    <rect x="-1" y="45" width="47" height="60" filter="url(#mpct-grain)" opacity=".2"/>
                                    <rect x="-1" y="45" width="47" height="60" filter="url(#mpct-grainL)" opacity=".18"/>
                                </g>
                                <g fill="none" stroke-linecap="round">
                <path d="M14.8 81.8Q14.9 81.6 14.7 81.4 M7.9 90.9Q7.5 90.9 7.2 90.8 M7.9 91.1Q7.7 91 7.5 90.8 M7.9 92.5Q7.6 92.6 7.4 92.4 M8.1 93.6Q7.9 93.5 7.6 93.7 M9.4 96.5Q9.2 96.7 8.9 96.9 M9.6 96.6Q9.3 96.7 9 96.7 M12.4 99.1Q12.1 99.3 11.8 99.2 M30 81.1Q30 80.8 29.9 80.5 M29.2 81.4Q29.2 81.1 28.9 81 M27.9 81.9Q27.9 81.6 27.7 81.4 M25.8 82.1Q25.7 81.8 25.8 81.5 M21 80.6Q21.2 80.3 21.4 80.2 M21 80.6Q21.2 80.3 21.1 80.1 M15.9 81.5Q15.8 81.2 15.6 80.9" stroke="#9a735c" stroke-width="0.09" opacity="0.45"/>
                <path d="M14.8 81.8Q14.6 81.7 14.5 81.5 M7.9 91.1Q7.7 91.3 7.4 91.3 M7.9 91.3Q7.6 91.4 7.4 91.2 M8 93.3Q7.8 93.4 7.7 93.2 M8.5 94.8Q8.2 94.8 8 94.7 M8.8 95.5Q8.6 95.3 8.3 95.4 M10.9 98Q10.8 98.3 10.6 98.6 M30.5 80.9Q30.4 80.7 30.2 80.6 M30 81.1Q29.8 80.8 29.5 80.7 M28.4 81.7Q28.5 81.3 28.4 81 M28.1 81.8Q27.8 81.6 27.9 81.3 M26.4 82.1Q26.6 81.9 26.6 81.6 M24.4 81.8Q24.3 81.5 24.3 81.3 M22.5 81Q22.8 80.9 23 80.7 M22.4 81Q22.4 80.7 22.6 80.5 M18.8 80.5Q18.7 80.3 18.7 80" stroke="#b99178" stroke-width="0.07" opacity="0.62"/>
                <path d="M14.8 81.8Q14.5 81.8 14.5 81.5 M14.6 81.9Q14.4 81.7 14.4 81.4 M7.9 90.3Q7.6 90.2 7.6 90 M7.9 91.5Q7.7 91.7 7.4 91.8 M7.9 92.1Q7.6 92.1 7.4 92 M8.4 94.6Q8.1 94.4 7.8 94.6 M8.9 95.7Q8.6 95.6 8.5 95.8 M10.1 97.2Q9.8 97.5 9.5 97.4 M10.2 97.4Q10.1 97.7 9.9 97.9 M12.2 99Q12.2 99.2 12.1 99.5 M30.5 80.9Q30.3 80.9 30.3 80.6 M29.4 81.3Q29.6 81.1 29.6 80.8 M28.6 81.6Q28.9 81.4 28.8 81.1 M28.1 81.8Q27.7 81.7 27.8 81.3 M27.1 82Q26.9 81.8 26.9 81.6 M24.2 81.7Q24 81.5 24.1 81.2 M22.7 81.1Q22.9 80.9 23 80.6 M20.9 80.5Q21 80.3 20.9 80 M19.5 80.4Q19.5 80 19.2 80 M18.9 80.5Q18.9 80.2 19 80.1 M15.9 81.5Q15.9 81.2 16 81 M15 81.8Q14.9 81.4 14.7 81.1" stroke="#b99178" stroke-width="0.09" opacity="0.45"/>
                <path d="M14.6 81.9Q14.4 81.6 14.3 81.4 M7.9 92.1Q7.6 92.2 7.2 92.2 M7.9 92.3Q7.8 92.5 7.6 92.4 M8.1 93.4Q7.9 93.5 7.7 93.6 M8.1 93.6Q8 93.7 7.8 93.8 M9.1 96Q8.9 96.2 8.6 96.4 M10 97.1Q9.8 97.2 9.6 97.3 M10.4 97.5Q10.2 97.7 10 97.8 M10.6 97.8Q10.6 98.1 10.2 98.2 M11.3 98.3Q11.3 98.5 11.1 98.7 M11.9 98.7Q11.6 98.9 11.5 99.3 M29.6 81.3Q29.3 81.1 29.2 80.8 M25.2 82Q25.1 81.8 25 81.6 M21.2 80.6Q21.4 80.4 21.6 80.2 M20.7 80.5Q20.7 80.2 20.8 79.9 M20.5 80.4Q20.3 80.3 20.3 80.1 M18.8 80.5Q18.6 80.4 18.5 80.2 M15.3 81.6Q15.2 81.4 14.9 81.3" stroke="#ab8269" stroke-width="0.07" opacity="0.62"/>
                <path d="M14.6 81.9Q14.4 81.6 14.2 81.4 M14.4 81.9Q14.4 81.7 14.2 81.6 M8 92.7Q7.7 92.7 7.5 92.8 M8.2 94Q8 94.2 7.9 94.4 M8.6 94.9Q8.2 95 8 95.3 M10.9 98Q10.7 98 10.5 98.3 M28.8 81.5Q28.9 81.3 28.8 81.1 M27.3 82Q27.4 81.8 27.2 81.6 M26.6 82.1Q26.8 81.9 26.8 81.6 M26.2 82.1Q26.2 81.8 26.5 81.7 M24 81.6Q24.2 81.3 24.1 81 M23.3 81.3Q23.6 81.3 23.6 81 M21 80.6Q21 80.2 20.8 80 M19.5 80.4Q19.6 80 19.3 79.7 M16.1 81.4Q16.1 81.1 16 80.9" stroke="#9a735c" stroke-width="0.11" opacity="0.62"/>
                <path d="M14.4 81.9Q14.1 81.6 13.9 81.3 M7.9 90.7Q7.4 90.5 6.9 90.3 M7.9 90.7Q7.6 90.4 7.4 90.1 M7.9 92.5Q7.5 92.3 7 92.1 M8.1 93.6Q7.7 93.7 7.3 93.8 M10.5 97.6Q10.1 98 9.8 98.4 M30.7 80.9Q30.5 80.4 30.3 80 M28.1 81.8Q27.9 81.3 27.7 80.9 M27.3 82Q27 81.6 26.7 81.2 M24.6 81.8Q24.8 81.5 25 81.1 M24.4 81.8Q24.7 81.4 25.1 80.9 M24.2 81.7Q24 81.3 23.8 81 M21.8 80.8Q21.7 80.3 21.5 79.9 M20.7 80.5Q20.5 80.2 20.4 79.8 M19.1 80.4Q19 79.9 19 79.4 M18.6 80.6Q18.4 80.1 18.2 79.7 M15.5 81.6Q15.1 81.3 14.7 81" stroke="#9a735c" stroke-width="0.08" opacity="0.32"/>
                <path d="M14.4 81.9Q14.2 82 14.1 81.7 M14.4 81.9Q14.5 81.6 14.5 81.3 M7.9 90.5Q7.6 90.4 7.2 90.5 M7.9 92.3Q7.6 92.2 7.4 91.9 M8.3 94.2Q8.3 94.5 7.9 94.6 M9.6 96.6Q9.6 96.9 9.2 97 M10.2 97.4Q10.1 97.7 9.8 97.8 M10.8 97.9Q10.7 98.2 10.6 98.5 M25 81.9Q24.9 81.7 24.8 81.4 M22 80.8Q22 80.6 22.1 80.5 M21.6 80.7Q21.9 80.5 22 80.2 M20.1 80.4Q20.4 80.2 20.3 79.8 M19.3 80.4Q19.1 80.4 19.1 80.1 M17.4 80.9Q17.5 80.6 17.2 80.3 M17.4 80.9Q17.3 80.6 17.5 80.4 M15.1 81.7Q15 81.5 15.1 81.3" stroke="#ab8269" stroke-width="0.09" opacity="0.78"/>
                <path d="M14.2 82Q14.3 81.7 14.3 81.4 M8 92.7Q7.6 92.7 7.4 92.9 M8 92.7Q7.8 92.8 7.5 92.7 M8 92.9Q7.7 92.7 7.5 92.9 M8.8 95.5Q8.5 95.5 8.5 95.7 M10.5 97.6Q10.5 97.8 10.3 98 M10.8 97.9Q10.6 98 10.4 98.2 M12.1 98.8Q11.8 99 11.9 99.3 M25.8 82.1Q26 81.8 25.8 81.6 M25.6 82Q25.6 81.8 25.7 81.6 M24.8 81.9Q25 81.6 24.8 81.3 M22 80.8Q22.1 80.5 22 80.2 M21.8 80.8Q21.9 80.4 22.2 80.3 M21.4 80.7Q21.7 80.5 21.8 80.2 M21.4 80.7Q21.5 80.5 21.5 80.3 M18 80.7Q18 80.5 17.8 80.2 M16.5 81.3Q16.6 81 16.7 80.7" stroke="#ab8269" stroke-width="0.07" opacity="0.45"/>
                <path d="M14.2 82Q14.3 81.5 14.4 80.9 M7.9 90.5Q7.4 90.6 7 90.7 M7.9 91.9Q7.5 92.1 7.1 92.3 M7.9 92.1Q7.5 92.1 7.1 92.1 M8.1 93.4Q7.6 93.6 7.2 93.8 M8.6 94.9Q8.2 94.9 7.9 94.8 M8.7 95.1Q8.2 95.2 7.8 95.2 M9.3 96.3Q9 96.5 8.6 96.7 M9.7 96.8Q9.4 96.9 9 97.1 M10 97.1Q9.5 97 9 97 M10.1 97.2Q10.1 97.6 10.2 98.1 M10.4 97.5Q10 97.9 9.5 98.2 M10.6 97.8Q10.3 97.9 9.9 98 M11.1 98.1Q11 98.6 10.9 99 M12.2 99Q11.9 99.1 11.5 99.2 M30.9 80.8Q30.9 80.4 30.9 79.9 M29.2 81.4Q29.1 80.9 29 80.5 M28.4 81.7Q28.6 81.2 28.7 80.8 M26.9 82.1Q26.5 81.6 26.2 81.2 M25.6 82Q25.6 81.6 25.6 81.2 M23.9 81.5Q23.5 81.2 23.2 80.8 M22 80.8Q22.1 80.4 22.2 80 M21.8 80.8Q22.1 80.4 22.4 80.1 M18.8 80.5Q18.8 80.1 18.8 79.7 M18.2 80.7Q18 80.2 17.8 79.7 M17.4 80.9Q17.4 80.5 17.4 80 M16.9 81.1Q16.5 80.8 16.1 80.4 M15.3 81.6Q15 81.5 14.7 81.4" stroke="#ab8269" stroke-width="0.08" opacity="0.32"/>
                <path d="M14.2 82Q14.1 81.6 14.3 81.4 M7.9 90.9Q7.5 90.9 7.5 90.6 M8 93.1Q7.7 93.1 7.7 93.3 M9.4 96.5Q9.3 96.7 9.3 97 M11.9 98.7Q11.7 99 11.4 99 M12.4 99.1Q12.2 99.3 12.2 99.6 M28.2 81.7Q28.2 81.4 28.1 81.1 M26.4 82.1Q26.4 81.8 26.2 81.7 M24 81.6Q24.1 81.4 24.2 81.3 M24 81.6Q24 81.4 24.1 81.2 M22.5 81Q22.4 80.8 22.5 80.5 M20.9 80.5Q20.9 80.3 21 80.2 M19.3 80.4Q19.2 80.1 19 79.9 M18 80.7Q18 80.4 18 80.1 M17.1 81.1Q17.1 80.8 16.8 80.7 M15.5 81.6Q15.7 81.4 15.7 81.1" stroke="#b99178" stroke-width="0.11" opacity="0.78"/>
                <path d="M14.2 82Q14.1 81.7 14.2 81.6 M7.9 90.7Q7.8 90.6 7.5 90.5 M8 93.3Q7.7 93.4 7.4 93.2 M8.1 93.4Q7.8 93.3 7.4 93.4 M8.2 93.8Q7.9 93.7 7.8 93.9 M8.6 94.9Q8.5 95.2 8.2 95.4 M9.8 96.9Q10 97.1 9.7 97.3 M10.6 97.8Q10.4 98 10.1 97.9 M30 81.1Q29.8 80.9 30 80.6 M28.8 81.5Q28.7 81.2 28.8 80.9 M27.7 81.9Q27.8 81.7 27.8 81.4 M26.9 82.1Q26.9 81.8 26.7 81.6 M26 82.1Q26.2 81.8 26.4 81.6 M25.2 82Q25.4 81.9 25.4 81.6 M23.7 81.5Q23.7 81.2 23.6 80.9 M23.1 81.3Q23.1 81 23.2 80.7 M22.4 81Q22.3 80.7 22.3 80.5 M20.5 80.4Q20.4 80.2 20.5 80 M19.7 80.4Q19.8 80.2 19.9 80 M18.2 80.7Q18.2 80.4 18.1 80.1 M18 80.7Q17.8 80.7 17.7 80.4 M16.9 81.1Q16.7 81 16.6 80.8" stroke="#ab8269" stroke-width="0.11" opacity="0.78"/>
                <path d="M14 82Q14.2 81.9 14.1 81.6 M10.5 83.4Q10.6 83.3 10.5 83 M9 84.7Q8.8 84.4 8.5 84.4 M8.5 85.5Q8.3 85.2 8 85 M8.3 85.8Q8.1 85.5 7.7 85.6 M8.2 87.5Q8 87.5 7.9 87.3 M8.2 87.5Q8 87.6 7.8 87.4" stroke="#8b6551" stroke-width="0.09" opacity="0.62"/>
                <path d="M14 82Q14.2 81.6 14.4 81.2 M12.3 82.6Q12.4 82 12.5 81.5 M10.2 83.6Q9.8 83.3 9.5 83.1 M8.3 85.8Q8.1 85.3 7.9 84.9 M8.2 86.3Q7.8 86.1 7.3 85.9" stroke="#8b6551" stroke-width="0.08" opacity="0.32"/>
                <path d="M14 82Q13.8 81.9 13.8 81.7 M13.4 82.2Q13.3 82 13.3 81.7 M12.1 82.6Q12 82.4 11.8 82.4 M11 83.1Q10.8 82.9 10.9 82.8 M10.2 83.6Q9.9 83.6 9.8 83.3 M9.4 84.2Q9.2 84.3 9 84 M8.3 85.8Q8.2 85.6 8 85.5 M8.2 86.3Q7.9 86.2 7.7 86" stroke="#8b6551" stroke-width="0.07" opacity="0.62"/>
                <path d="M14 82Q13.8 82 13.8 81.7 M12.3 82.6Q12.3 82.3 12.5 82 M10.8 83.2Q10.9 83 10.8 82.7 M10 83.7Q10 83.5 9.8 83.3 M9.6 84.1Q9.3 84.1 9.3 83.8 M8.2 87.9Q8 87.9 7.8 87.9 M8.2 87.9Q8.1 88.1 7.9 88.1 M8.1 88.7Q7.8 88.8 7.7 88.5 M8.1 88.9Q8 89.1 7.7 89.1 M8 89.5Q7.7 89.3 7.5 89.5" stroke="#8b6551" stroke-width="0.07" opacity="0.45"/>
                <path d="M13.8 82.1Q13.7 81.8 13.9 81.7 M13.2 82.3Q13 82 13.1 81.6 M12.3 82.6Q12.4 82.3 12.2 82.1 M8.7 85.1Q8.7 84.8 8.4 84.8 M8.2 86.3Q8 86.1 7.7 86.2 M8.2 86.9Q8 86.7 7.7 86.6" stroke="#8b6551" stroke-width="0.11" opacity="0.62"/>
                <path d="M13.8 82.1Q13.7 81.8 13.5 81.8 M13.6 82.1Q13.4 82 13.3 81.8 M9.3 84.4Q9.1 84.2 9 83.9 M9.2 84.5Q9.1 84.2 8.7 84.2 M8.1 88.7Q7.8 88.7 7.5 88.9 M8.1 89.1Q7.8 88.9 7.4 88.9" stroke="#8b6551" stroke-width="0.11" opacity="0.45"/>
                <path d="M13.8 82.1Q13.9 81.8 13.7 81.6 M10.7 83.3Q10.4 83.3 10.2 83 M9.2 84.5Q8.9 84.6 8.6 84.4 M8.3 86Q8 85.7 7.6 85.8 M8.2 87.9Q7.9 88 7.6 87.8 M8.2 88.5Q8.1 88.3 7.8 88.3" stroke="#8b6551" stroke-width="0.09" opacity="0.78"/>
                <path d="M13.6 82.1Q13.6 81.8 13.4 81.6 M13.6 82.1Q13.7 81.9 13.6 81.7 M13.2 82.3Q13.4 82.1 13.4 81.8" stroke="#714e3c" stroke-width="0.07" opacity="0.45"/>
                <path d="M13.4 82.2Q13.4 81.9 13.6 81.7 M9.7 84Q9.4 83.8 9.4 83.5 M8.2 86.2Q8.1 86 7.9 85.9 M8.2 86.7Q7.9 86.8 7.5 86.8 M8.2 87.1Q8 87 7.8 87 M8.2 88.3Q7.9 88.3 7.6 88.3 M8.1 89.3Q7.7 89.3 7.5 89.5" stroke="#714e3c" stroke-width="0.09" opacity="0.78"/>
                <path d="M13.4 82.2Q13.4 82 13.3 81.8 M12.7 82.4Q12.7 82.2 12.6 82 M12.5 82.5Q12.3 82.2 12.5 81.9 M11.4 82.9Q11.1 82.7 11.1 82.3 M8.4 85.6Q8.2 85.9 7.8 85.7 M8.1 88.7Q7.8 88.8 7.7 88.5 M8 89.5Q7.8 89.6 7.6 89.5" stroke="#7e5a46" stroke-width="0.07" opacity="0.62"/>
                <path d="M13.2 82.3Q13.1 82 12.9 81.8 M11.2 83Q11.3 82.8 11 82.6 M10.7 83.3Q10.4 83.3 10.3 82.9 M10.3 83.5Q10.4 83.3 10.4 83 M8.3 87.7Q7.9 87.7 7.8 87.9 M8.2 88.3Q8.1 88.1 7.8 88.1 M8.2 88.5Q7.9 88.5 7.6 88.4" stroke="#714e3c" stroke-width="0.09" opacity="0.62"/>
                <path d="M13 82.3Q12.9 82 12.7 82 M11.6 82.9Q11.3 82.7 11.5 82.4 M11.2 83Q11 82.7 11.1 82.4 M10.3 83.5Q10.3 83.3 10.2 83 M10 83.7Q9.8 83.5 9.9 83.3 M8.9 84.8Q8.6 84.9 8.4 84.7 M8.2 86.9Q7.9 87 7.8 87.1" stroke="#7e5a46" stroke-width="0.09" opacity="0.45"/>
                <path d="M13 82.3Q12.7 82.2 12.6 81.9 M10.2 83.6Q10 83.4 9.8 83.3 M9.6 84.1Q9.3 84.2 9.2 83.9 M9 84.7Q8.9 84.5 8.7 84.4 M8.9 84.8Q8.7 84.6 8.5 84.3 M8.3 86Q7.9 85.9 7.9 85.6 M8.2 87.3Q7.8 87.2 7.6 87.6 M8.1 89.1Q7.8 89.1 7.7 88.8 M8 89.9Q7.8 90.2 7.5 90.2 M8 89.9Q7.7 89.9 7.5 89.9" stroke="#7e5a46" stroke-width="0.11" opacity="0.45"/>
                <path d="M13 82.3Q12.9 82 12.6 81.9 M12.3 82.6Q12 82.6 11.8 82.3 M11.7 82.8Q11.5 82.6 11.5 82.3 M9.9 83.9Q9.7 83.6 9.6 83.4 M9.3 84.4Q9 84.2 9 83.8 M8.7 85.1Q8.5 84.9 8.3 84.7 M8.3 87.7Q8 88 7.7 88 M8.2 88.1Q8.1 88 7.8 88 M8.1 88.9Q7.9 88.7 7.6 88.7 M8.1 88.9Q8 88.7 7.7 88.7 M8.1 89.3Q7.7 89.3 7.7 89" stroke="#714e3c" stroke-width="0.07" opacity="0.62"/>
                <path d="M12.8 82.4Q13.1 82.2 13.1 81.8 M9.9 83.9Q9.6 83.6 9.6 83.3 M9.6 84.1Q9.3 84 9 84 M8.6 85.3Q8.2 85.1 8.2 84.8 M8.3 86Q8.1 86 7.9 86.1 M8.2 87.1Q8.1 87.4 7.8 87.5 M8.1 89.1Q8 89.3 7.7 89.3" stroke="#714e3c" stroke-width="0.11" opacity="0.45"/>
                <path d="M12.8 82.4Q13 82.1 13.1 81.8 M12.8 82.4Q13.1 82 13.3 81.7 M8.5 85.5Q8.1 85.2 7.8 84.9 M8.2 86.9Q7.8 87 7.5 87 M8.2 87.5Q7.9 87.5 7.5 87.6 M8.2 88.3Q7.9 88.1 7.6 87.9 M8.1 88.9Q7.7 88.7 7.3 88.5 M8.1 89.3Q7.7 89 7.3 88.6 M8.1 89.3Q7.5 89.5 7 89.7" stroke="#714e3c" stroke-width="0.08" opacity="0.32"/>
                <path d="M12.8 82.4Q12.8 82.1 13 81.9 M11.9 82.7Q11.9 82.4 11.9 82.1 M10.3 83.5Q10.1 83.5 10 83.2 M8.2 86.7Q7.9 86.8 7.8 86.9 M8.2 88.3Q8 88.2 7.7 88.1" stroke="#714e3c" stroke-width="0.09" opacity="0.45"/>
                <path d="M12.8 82.4Q12.8 82 12.7 81.7 M10.7 83.3Q10.4 83.2 10.2 83.1 M8.8 85Q8.5 85.2 8.2 85 M8.8 85Q8.6 84.7 8.5 84.4 M8 89.7Q7.8 89.7 7.5 89.7" stroke="#7e5a46" stroke-width="0.09" opacity="0.62"/>
                <path d="M12.7 82.4Q12.5 82.2 12.2 82 M11.4 82.9Q11 83 10.8 82.7 M11.2 83Q11 82.8 10.8 82.5 M10.2 83.6Q9.9 83.5 9.8 83.2 M9.7 84Q9.7 83.7 9.6 83.4 M9.3 84.4Q9.1 84.1 8.7 84.1 M8.5 85.5Q8.3 85.1 7.9 85.3 M8.2 87.3Q7.9 87.3 7.7 87.4 M8 89.7Q7.6 89.8 7.3 89.6" stroke="#8b6551" stroke-width="0.07" opacity="0.78"/>
                <path d="M12.7 82.4Q12.5 82.1 12.8 82 M12.5 82.5Q12.3 82.5 12.2 82.2 M11.9 82.7Q11.7 82.5 11.7 82.3 M11.7 82.8Q11.5 82.7 11.3 82.5 M8.4 85.6Q8 85.6 7.9 85.3" stroke="#8b6551" stroke-width="0.09" opacity="0.45"/>
                <path d="M12.5 82.5Q12.2 82.5 12 82.2 M12.1 82.6Q12 82.3 12.2 82 M11.7 82.8Q11.8 82.5 11.6 82.4 M10.8 83.2Q10.6 82.9 10.4 82.7 M8.6 85.3Q8.3 85.1 8.1 84.8 M8.4 85.6Q8.2 85.5 8 85.3 M8.2 86.7Q8 86.8 7.7 86.8 M8.2 86.9Q8 87.1 7.7 87.1 M8.2 87.1Q8.1 87.4 7.8 87.4" stroke="#714e3c" stroke-width="0.11" opacity="0.78"/>
                <path d="M12.1 82.6Q12 82.3 11.7 82.1 M9.7 84Q9.5 83.8 9.5 83.6 M9 84.7Q8.8 84.6 8.5 84.6 M8.9 84.8Q8.6 84.8 8.3 84.7 M8.7 85.1Q8.6 84.9 8.3 84.9 M8.2 87.5Q8 87.7 7.7 87.6 M8.3 87.7Q8.1 87.6 7.9 87.6" stroke="#714e3c" stroke-width="0.11" opacity="0.62"/>
                <path d="M11.9 82.7Q11.7 82.6 11.8 82.3 M11.6 82.9Q11.4 82.7 11.4 82.5 M11.6 82.9Q11.6 82.6 11.5 82.3 M11 83.1Q10.8 82.9 10.7 82.6 M10.8 83.2Q10.7 82.9 10.5 82.7 M8.5 85.5Q8.2 85.2 8 84.9 M8.2 86.2Q8.1 85.9 7.9 85.9 M8.1 89.3Q7.7 89.3 7.4 89.4 M8 89.7Q7.9 89.5 7.6 89.5" stroke="#714e3c" stroke-width="0.07" opacity="0.78"/>
                <path d="M11.4 82.9Q11.5 82.8 11.3 82.5 M9.4 84.2Q9.3 84 9.1 83.8 M8.2 88.5Q8 88.3 7.7 88.2 M8 89.5Q7.7 89.5 7.5 89.3 M8 89.9Q7.9 89.7 7.6 89.6" stroke="#7e5a46" stroke-width="0.11" opacity="0.62"/>
                <path d="M11 83.1Q10.7 83 10.8 82.6 M10.5 83.4Q10.6 83.1 10.4 82.9 M8.2 86.2Q7.9 86 7.9 85.8" stroke="#7e5a46" stroke-width="0.09" opacity="0.78"/>
                <path d="M10.5 83.4Q10.5 83.2 10.4 83 M9.2 84.5Q8.8 84.4 8.6 84.1 M8.8 85Q8.6 85 8.4 84.9 M8.2 86.5Q7.9 86.7 7.6 86.7" stroke="#7e5a46" stroke-width="0.11" opacity="0.78"/>
                <path d="M10.3 83.5Q10.2 83 10.1 82.5 M10 83.7Q9.9 83.4 9.8 83 M8.9 84.8Q8.7 84.5 8.6 84.1 M8.3 86Q7.8 85.7 7.4 85.3 M8.2 86.2Q7.8 85.8 7.3 85.5 M8.2 86.5Q7.9 86.2 7.6 85.9 M8.2 86.5Q7.8 86.7 7.5 86.8 M8.2 87.3Q7.9 87.2 7.5 87.2 M8 89.9Q7.8 89.5 7.5 89.1" stroke="#7e5a46" stroke-width="0.08" opacity="0.32"/>
                <path d="M10 83.7Q9.9 83.4 9.5 83.3 M9.9 83.9Q9.9 83.5 9.6 83.2 M9.4 84.2Q9.2 84 9.2 83.7 M8.3 85.8Q8.2 85.6 8 85.6 M8.2 86.5Q7.9 86.3 7.6 86.2 M8.2 87.3Q8 87.4 7.7 87.3 M8.2 88.1Q7.9 88.1 7.7 87.9" stroke="#7e5a46" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.6 85.3Q8.3 85.3 8.1 85.3 M8.2 86.3Q7.9 86.2 7.8 86.4 M8.2 86.5Q7.9 86.8 7.6 86.6 M8.2 88.1Q8.1 88 7.8 87.9" stroke="#8b6551" stroke-width="0.11" opacity="0.78"/>
                <path d="M7.9 90.1Q7.6 90.2 7.3 90.1 M8 93.3Q7.9 93.4 7.7 93.5 M8.4 94.6Q8.2 94.8 7.9 94.9 M8.7 95.1Q8.4 95.1 8.2 95.2 M9.4 96.5Q9.2 96.5 8.9 96.5 M10.6 97.8Q10.6 98 10.4 98.1 M11.1 98.1Q11.1 98.5 10.7 98.7 M11.9 98.7Q11.6 98.8 11.7 99.1 M29.8 81.2Q29.6 81.1 29.5 80.9 M28.2 81.7Q28 81.6 28 81.2 M27.1 82Q27.2 81.8 27.3 81.4 M24.2 81.7Q24.3 81.4 24.4 81.1 M23.9 81.5Q23.9 81.3 23.8 81.1 M22.2 80.9Q22.3 80.7 22.4 80.5 M21.8 80.8Q21.9 80.4 21.6 80.3 M16.9 81.1Q17.1 80.9 16.9 80.7 M16.1 81.4Q16 81.2 16 81" stroke="#9a735c" stroke-width="0.11" opacity="0.45"/>
                <path d="M7.9 90.1Q7.6 90.1 7.5 89.8 M7.9 90.9Q7.7 91.1 7.4 91.1 M7.9 91.5Q7.5 91.3 7.2 91.5 M8.2 93.8Q7.9 93.7 7.6 93.7 M8.4 94.4Q8.3 94.7 7.9 94.8 M8.5 94.8Q8.3 94.7 8.1 94.8 M9 95.8Q8.9 96 8.7 96.2 M9 95.8Q8.8 96 8.6 95.9 M9.2 96.2Q9.1 96.3 9 96.5 M30.5 80.9Q30.5 80.6 30.6 80.4 M27.9 81.9Q27.9 81.5 27.7 81.2 M26.2 82.1Q26 82 26 81.7 M24.6 81.8Q24.8 81.5 25 81.4 M23.1 81.3Q22.9 81 23 80.7 M22.9 81.2Q22.9 81 23 80.8 M17.1 81.1Q17 80.7 16.7 80.6 M16.3 81.3Q16.2 81.1 16.1 80.9 M15.3 81.6Q15.3 81.4 15.1 81.3" stroke="#b99178" stroke-width="0.09" opacity="0.62"/>
                <path d="M7.9 90.1Q7.6 90.2 7.3 90.2 M7.9 91.7Q7.6 91.7 7.4 91.6 M8.4 94.4Q8.1 94.2 7.7 94.2 M8.7 95.3Q8.4 95.4 8.4 95.6 M8.7 95.3Q8.5 95.1 8.2 95.2 M9.3 96.3Q9 96.5 8.9 96.8 M10.5 97.6Q10.3 97.9 10.2 98.1 M30.9 80.8Q31 80.6 30.9 80.3 M28.4 81.7Q28.5 81.3 28.3 81.1 M24.4 81.8Q24.6 81.6 24.8 81.3 M24.4 81.8Q24.4 81.5 24.4 81.2 M22.7 81.1Q22.7 80.8 23 80.7 M21.8 80.8Q21.6 80.5 21.7 80.1 M19.1 80.4Q19.1 80.1 19.3 79.9 M15.5 81.6Q15.5 81.4 15.3 81.2" stroke="#9a735c" stroke-width="0.09" opacity="0.78"/>
                <path d="M7.9 90.3Q7.7 90.1 7.5 89.9 M7.9 90.3Q7.8 90.4 7.5 90.4 M7.9 90.5Q7.7 90.6 7.4 90.8 M8.7 95.3Q8.5 95.4 8.4 95.5 M9.8 96.9Q9.6 97.2 9.3 97.2 M10.4 97.5Q10.2 97.8 10 97.6 M10.5 97.6Q10.4 97.8 10.4 98 M10.8 97.9Q10.6 98 10.6 98.2 M12.1 98.8Q12.2 99.1 12 99.4 M28.1 81.8Q27.8 81.6 27.7 81.2 M27.7 81.9Q27.9 81.8 27.8 81.5 M26.4 82.1Q26.5 81.8 26.3 81.7 M23.9 81.5Q24.1 81.4 24.4 81.2 M19.1 80.4Q19 80.2 19.1 79.9 M18.6 80.6Q18.5 80.3 18.3 80.2 M15 81.8Q14.9 81.5 14.7 81.2" stroke="#9a735c" stroke-width="0.07" opacity="0.62"/>
                <path d="M7.9 90.5Q7.7 90.8 7.5 90.6 M8.7 95.1Q8.5 95.4 8.3 95.2 M9 95.8Q8.8 95.9 8.8 96.2 M10.1 97.2Q9.8 97.5 9.9 97.8 M10.2 97.4Q10 97.6 9.8 97.5 M11.1 98.1Q10.9 98.4 11 98.7 M11.7 98.6Q11.5 98.6 11.2 98.8 M30.7 80.9Q30.7 80.6 30.4 80.5 M29.2 81.4Q29.1 81.2 29.2 80.9 M28.4 81.7Q28.4 81.3 28.6 81.2 M26.6 82.1Q26.8 81.8 26.7 81.6 M25.6 82Q25.5 81.8 25.7 81.6 M25 81.9Q25 81.7 25 81.4 M22 80.8Q22.2 80.7 22.5 80.6 M21.6 80.7Q21.8 80.5 22 80.3 M20.1 80.4Q20 80.1 20.2 79.9 M19.3 80.4Q19.4 80.1 19.1 79.9 M19.1 80.4Q19.1 80.1 19.2 79.8 M18.2 80.7Q17.9 80.5 17.8 80.1 M16.1 81.4Q16.2 81.1 16 80.9 M15.3 81.6Q15.3 81.3 15.6 81.1 M15.1 81.7Q15 81.4 15 81.1" stroke="#ab8269" stroke-width="0.11" opacity="0.62"/>
                <path d="M7.9 90.7Q7.7 90.6 7.4 90.6 M7.9 91.3Q7.6 91.3 7.4 91.3 M8.9 95.7Q8.7 95.6 8.4 95.6 M9.2 96.2Q9 96.3 8.7 96.4 M11.6 98.5Q11.5 98.8 11.2 98.9 M30.7 80.9Q30.5 80.8 30.5 80.5 M29.4 81.3Q29.2 81.1 29.2 80.8 M26.9 82.1Q26.9 81.8 26.8 81.6 M24.6 81.8Q24.6 81.6 24.8 81.4 M22.7 81.1Q22.7 80.9 22.8 80.7 M20.7 80.5Q20.7 80.1 20.5 80 M19.7 80.4Q19.8 80.1 19.6 80" stroke="#9a735c" stroke-width="0.11" opacity="0.78"/>
                <path d="M7.9 90.7Q7.7 90.6 7.5 90.4 M8 92.9Q7.8 92.7 7.4 92.8 M8.2 93.8Q7.9 93.8 7.6 93.7 M8.2 94Q8 94.1 7.8 94 M29.2 81.4Q29.4 81.1 29.1 80.9 M28.6 81.6Q28.7 81.3 28.7 81.1 M28.2 81.7Q28.4 81.4 28.1 81.2 M23.1 81.3Q23.1 81 23.1 80.7 M18.6 80.6Q18.6 80.2 18.4 80 M17.1 81.1Q17.1 80.8 17 80.6 M16.9 81.1Q16.6 81.2 16.5 80.9" stroke="#9a735c" stroke-width="0.07" opacity="0.45"/>
                <path d="M7.9 90.9Q7.5 91.2 7.1 91.4 M8.1 93.6Q7.7 93.8 7.4 94 M9.7 96.8Q9.7 97.2 9.8 97.5 M10.1 97.2Q9.6 97.2 9 97.2 M10.9 98Q10.8 98.5 10.7 98.9 M28.1 81.8Q28 81.3 27.9 80.9 M27.7 81.9Q27.5 81.5 27.3 81.1 M26.4 82.1Q26.3 81.7 26.1 81.3 M25.4 82Q25.8 81.8 26.2 81.6 M23.1 81.3Q22.9 80.8 22.6 80.4 M20.7 80.5Q20.8 80.1 20.9 79.8 M18.4 80.6Q18.1 80.3 17.9 79.9 M17.6 80.9Q17.4 80.4 17.2 79.9 M17.2 81Q16.9 80.7 16.6 80.4" stroke="#b99178" stroke-width="0.08" opacity="0.32"/>
                <path d="M7.9 91.1Q7.6 91.1 7.5 90.9 M8.3 94.2Q8 94.3 7.8 94.5 M8.4 94.6Q8.2 94.6 7.9 94.6 M11.7 98.6Q11.6 98.7 11.4 98.8 M28.6 81.6Q28.7 81.3 28.5 80.9 M27.9 81.9Q27.7 81.6 27.6 81.4 M25.6 82Q25.8 81.8 25.7 81.6 M25.2 82Q25 81.8 25 81.5 M25 81.9Q24.9 81.8 25 81.5 M22.5 81Q22.6 80.8 22.7 80.6 M19.5 80.4Q19.5 80.1 19.5 79.8 M17.6 80.9Q17.5 80.6 17.6 80.3 M16.7 81.2Q16.4 81.1 16.3 80.8 M15.7 81.5Q15.6 81.3 15.6 81.1 M15 81.8Q15 81.5 15 81.2" stroke="#b99178" stroke-width="0.11" opacity="0.45"/>
                <path d="M7.9 91.3Q7.7 91.5 7.5 91.6 M10 97.1Q9.7 97 9.5 97.2 M10.1 97.2Q9.9 97.4 9.7 97.6 M25.4 82Q25.6 81.8 25.5 81.5 M24.8 81.9Q24.9 81.6 24.7 81.4 M23.5 81.4Q23.6 81.2 23.8 81.1 M20.3 80.4Q20.2 80.1 20.4 79.9 M19.9 80.4Q19.7 80.3 19.7 80 M18.6 80.6Q18.4 80.4 18.5 80.2 M15.1 81.7Q15.1 81.4 14.8 81.2" stroke="#ab8269" stroke-width="0.09" opacity="0.45"/>
                <path d="M7.9 91.5Q7.7 91.8 7.3 91.8 M7.9 91.7Q7.7 91.9 7.4 91.9 M7.9 91.9Q7.8 92.2 7.5 92.2 M8.4 94.4Q8.2 94.4 8 94.5 M9.3 96.3Q9.1 96.4 8.8 96.6 M12.2 99Q12 99.2 11.7 99.3 M30.9 80.8Q30.9 80.5 31 80.2 M29.6 81.3Q29.8 81.2 29.7 80.9 M28.8 81.5Q28.7 81.2 28.5 81.2 M27.3 82Q27.1 81.8 27.1 81.6 M23.9 81.5Q23.9 81.2 23.7 81.1 M23.7 81.5Q23.9 81.5 24 81.2 M23.5 81.4Q23.7 81.2 23.6 80.9 M20.1 80.4Q20.3 80.3 20.3 80 M17.2 81Q17.1 81 16.9 80.8 M16.5 81.3Q16.4 80.9 16.5 80.6 M15.7 81.5Q15.8 81.2 16 80.9" stroke="#ab8269" stroke-width="0.07" opacity="0.78"/>
                <path d="M7.9 91.7Q7.6 91.7 7.4 91.8 M8.2 94Q8 94.1 8 94.4 M8.5 94.8Q8.3 94.9 8.1 95.1 M8.6 94.9Q8.5 94.8 8.2 94.9 M8.7 95.1Q8.4 94.9 8.2 95.2 M9.1 96Q8.8 96.1 8.8 96.4 M9.7 96.8Q9.4 96.8 9.3 97.1 M30.3 81Q30 80.9 29.9 80.7 M30.1 81.1Q30.2 80.8 29.9 80.7 M29.6 81.3Q29.3 81.2 29.2 80.9 M29 81.5Q28.7 81.4 28.6 81 M27.5 82Q27.4 81.8 27.4 81.6 M26 82.1Q26 81.7 26 81.4 M26 82.1Q25.8 81.9 26 81.6 M25.8 82.1Q25.7 81.9 25.6 81.6 M25.4 82Q25.2 81.7 25.3 81.4 M23.3 81.3Q23.4 81.1 23.7 81.1 M23.3 81.3Q23.3 81 23.5 80.7 M22.2 80.9Q22.2 80.6 22.1 80.4 M21.4 80.7Q21.5 80.4 21.4 80.2 M21.2 80.6Q21.4 80.3 21.4 80 M20.3 80.4Q20.2 80.1 20.5 79.9 M20.3 80.4Q20.4 80.1 20.5 79.8 M19.9 80.4Q20.1 80.3 20.1 80.1 M16.5 81.3Q16.4 81 16.2 81" stroke="#ab8269" stroke-width="0.09" opacity="0.62"/>
                <path d="M7.9 91.9Q7.5 91.7 7.2 91.9 M8 92.9Q7.8 92.6 7.4 92.7 M8 93.1Q7.8 92.9 7.6 92.8 M30.7 80.9Q30.6 80.6 30.3 80.4 M25.4 82Q25.6 82 25.7 81.7 M21.6 80.7Q21.8 80.5 22 80.3 M18.4 80.6Q18.2 80.5 18.1 80.3 M18.4 80.6Q18.4 80.3 18.6 80" stroke="#b99178" stroke-width="0.09" opacity="0.78"/>
                <path d="M7.9 91.9Q7.7 91.7 7.5 91.6 M7.9 92.1Q7.6 91.9 7.4 92.1 M10.9 98Q11 98.3 10.7 98.4 M11.4 98.4Q11.4 98.7 11.1 98.9 M12.2 99Q12 99.3 12.1 99.6 M30.3 81Q30.1 80.9 30.1 80.6 M29 81.5Q29.1 81.3 29 81 M27.7 81.9Q27.4 81.8 27.3 81.4 M21.2 80.6Q21.1 80.4 21.3 80.2 M19.7 80.4Q19.7 80.1 20 80 M17.6 80.9Q17.5 80.6 17.3 80.4 M17.2 81Q17.1 80.8 16.9 80.6 M16.7 81.2Q16.6 80.8 16.3 80.7" stroke="#b99178" stroke-width="0.07" opacity="0.78"/>
                <path d="M7.9 92.3Q7.7 92.5 7.5 92.3 M7.9 92.5Q7.7 92.4 7.5 92.2 M8.3 94.2Q8.2 94.4 8 94.4 M8.8 95.5Q8.6 95.6 8.6 95.8 M8.9 95.7Q8.7 95.7 8.4 95.8 M9.7 96.8Q9.5 97 9.3 96.9 M11.1 98.1Q10.9 98.3 10.7 98.4 M11.4 98.4Q11.1 98.6 11.2 99 M30.9 80.8Q30.9 80.6 30.9 80.4 M29.8 81.2Q29.8 80.9 29.8 80.6 M29.4 81.3Q29.2 81.1 29 80.9 M26.2 82.1Q26.3 81.9 26.3 81.7 M22.4 81Q22.6 80.7 22.8 80.5 M18.9 80.5Q19.1 80.1 19 79.8 M18.4 80.6Q18.1 80.5 18 80.3 M17.8 80.8Q18 80.5 18 80.2 M17.6 80.9Q17.5 80.5 17.2 80.4" stroke="#9a735c" stroke-width="0.07" opacity="0.78"/>
                <path d="M7.9 92.5Q7.9 92.7 7.6 92.7 M8.1 93.4Q7.8 93.6 7.6 93.8 M9.1 96Q9 96.2 8.7 96.2 M10.4 97.5Q10.1 97.4 9.7 97.6 M11.4 98.4Q11.3 98.6 11.1 98.7 M11.6 98.5Q11.6 98.7 11.5 99 M11.7 98.6Q11.4 98.6 11.2 98.9 M12.1 98.8Q12 99 11.8 99.2 M27.1 82Q26.9 81.9 26.8 81.7 M24.6 81.8Q24.7 81.6 24.9 81.6 M22.2 80.9Q22.4 80.9 22.6 80.6 M18.8 80.5Q18.6 80.3 18.6 80 M16.7 81.2Q16.8 80.9 16.6 80.7 M16.3 81.3Q16 81.2 16.1 81 M15.9 81.5Q15.8 81.2 15.7 81 M15.5 81.6Q15.5 81.3 15.2 81.2" stroke="#ab8269" stroke-width="0.11" opacity="0.45"/>
                <path d="M8 93.1Q7.9 93.3 7.6 93.2 M9.8 96.9Q9.6 96.9 9.5 97.2 M30.3 81Q30.3 80.8 30.1 80.6 M30.1 81.1Q30.2 80.8 30 80.6 M27.3 82Q27 81.8 27.1 81.4 M26.6 82.1Q26.6 81.8 26.8 81.7 M24.2 81.7Q24.3 81.5 24.2 81.3 M23.5 81.4Q23.7 81.1 23.5 80.8 M18.9 80.5Q18.8 80.3 18.8 80.1 M17.8 80.8Q17.6 80.6 17.5 80.3 M17.2 81Q17.4 80.9 17.3 80.6 M15.7 81.5Q15.4 81.4 15.4 81" stroke="#9a735c" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.1 93.6Q7.9 93.8 7.7 93.9 M9.2 96.2Q8.9 96.4 8.6 96.3 M9.3 96.3Q9.3 96.6 9.1 96.8 M9.6 96.6Q9.3 96.8 9.1 96.7 M11.3 98.3Q11 98.5 11 98.9 M11.6 98.5Q11.5 98.8 11.2 98.9 M29.8 81.2Q29.6 80.9 29.3 80.8 M29 81.5Q28.8 81.3 28.9 81.1 M27.5 82Q27.4 81.7 27.4 81.5 M26.9 82.1Q26.8 81.8 27 81.5 M23.7 81.5Q23.5 81.2 23.6 80.9 M22.9 81.2Q23.2 81.2 23.3 80.9 M20.9 80.5Q20.7 80.2 20.9 79.9 M19.9 80.4Q20 80.2 20.1 80 M18.2 80.7Q18.1 80.4 18 80.2 M17.4 80.9Q17.3 80.6 17.4 80.3" stroke="#b99178" stroke-width="0.07" opacity="0.45"/>
                <path d="M9.7 96.8Q9.5 97.1 9.6 97.3 M10 97.1Q9.9 97.3 9.7 97.5 M11.3 98.3Q11.1 98.5 11.1 98.7 M12.4 99.1Q12.1 99 11.8 99.2 M30.1 81.1Q29.9 81 29.8 80.8 M27.5 82Q27.7 81.8 27.5 81.5 M24.8 81.9Q24.9 81.5 25.2 81.4 M22.9 81.2Q22.9 80.9 23 80.6 M20.7 80.5Q20.6 80.2 20.8 80 M20.5 80.4Q20.6 80.1 20.4 79.9 M17.8 80.8Q17.8 80.5 17.8 80.2 M16.3 81.3Q16.3 81.1 16.3 80.8" stroke="#b99178" stroke-width="0.11" opacity="0.62"/>
                <path d="M12.6 99.2Q12.4 99.2 12.2 99.4 M13.7 100Q13.7 100.3 13.7 100.6 M14.2 100.3Q14.1 100.5 14.1 100.7 M14.7 100.5Q14.9 100.7 14.7 101 M18.5 101.7Q18.4 101.9 18.3 102.2 M18.9 101.8Q18.8 102.1 19 102.4 M19.7 102Q19.5 102.3 19.6 102.6 M25.6 102.3Q25.6 102.7 25.3 102.8 M29 101.9Q28.9 102.2 29.1 102.5 M32.4 101Q32.6 101.1 32.7 101.4 M35.5 99.3Q35.7 99.6 35.9 99.8" stroke="#ddb79a" stroke-width="0.07" opacity="0.45"/>
                <path d="M12.6 99.2Q12.4 99.2 12.2 99.3 M12.7 99.3Q12.8 99.5 12.6 99.7 M13.4 99.8Q13.2 100 13.1 100.3 M15.5 100.8Q15.3 101.1 15.1 101.2 M18.3 101.7Q18.2 101.9 18.1 102 M19.1 101.9Q19 102.2 19.2 102.5 M22 102.3Q22.2 102.4 22.3 102.7 M22 102.3Q22 102.6 22.3 102.7 M22.2 102.3Q22.2 102.6 22 102.6 M22.4 102.3Q22.3 102.6 22.6 102.8 M22.6 102.3Q22.6 102.6 22.7 102.8 M22.8 102.3Q23 102.5 23 102.8 M23.4 102.4Q23.3 102.6 23.1 102.9 M23.6 102.4Q23.9 102.6 23.7 102.9 M23.8 102.4Q23.9 102.7 23.8 103 M26.2 102.3Q26.4 102.6 26.2 102.8 M31.1 101.5Q30.9 101.6 31 102 M33 100.8Q32.9 101.1 33.1 101.3 M33.7 100.4Q33.5 100.6 33.6 100.8 M34.3 100Q34.5 100.3 34.6 100.2" stroke="#ddb79a" stroke-width="0.07" opacity="0.78"/>
                <path d="M12.6 99.2Q12.5 99.5 12.2 99.5 M13 99.5Q12.7 99.7 12.7 100 M13.9 100.1Q13.9 100.4 13.7 100.7 M16 101Q16 101.3 16.1 101.5 M18.1 101.6Q18.2 101.9 18.3 102.1 M21.1 102.2Q21 102.5 21 102.7 M23.6 102.4Q23.7 102.6 23.5 102.7 M25 102.4Q25.2 102.6 25 102.8 M25.2 102.4Q25.3 102.6 25.3 102.8 M25.8 102.3Q25.8 102.6 25.6 102.8 M29 101.9Q28.7 102.1 28.8 102.4 M29.8 101.8Q29.8 102.1 30 102.3 M32.2 101.1Q32.2 101.4 32.4 101.5 M34 100.2Q33.9 100.4 34.1 100.7" stroke="#ddb79a" stroke-width="0.09" opacity="0.78"/>
                <path d="M12.7 99.3Q12.4 99.5 12.6 99.8 M12.7 99.3Q12.6 99.5 12.4 99.8 M12.9 99.4Q12.8 99.6 12.8 99.8 M12.9 99.4Q12.6 99.7 12.4 99.6 M15.1 100.7Q15.2 101 15.2 101.3 M15.5 100.8Q15.5 101.1 15.5 101.4 M22 102.3Q22.1 102.5 22.1 102.7 M28.6 102Q28.4 102.3 28.5 102.7 M29.6 101.8Q29.7 102.1 29.5 102.3 M29.8 101.8Q29.7 102.1 29.8 102.5 M31.5 101.4Q31.4 101.5 31.5 101.8 M32.1 101.2Q32.2 101.4 32.4 101.6 M35.4 99.4Q35.4 99.7 35.3 99.9" stroke="#c29b7e" stroke-width="0.11" opacity="0.62"/>
                <path d="M12.9 99.4Q12.6 99.6 12.6 100 M17 101.3Q17 101.7 17.2 101.9 M17.2 101.4Q17.3 101.6 17.1 101.7 M20.3 102.1Q20.1 102.3 20 102.4 M21.6 102.3Q21.4 102.4 21.4 102.7 M24.8 102.4Q24.8 102.6 25 102.8 M26.8 102.3Q26.6 102.5 26.7 102.8 M28.4 102Q28.5 102.2 28.5 102.5 M30.9 101.5Q30.8 101.8 31 102 M31.5 101.4Q31.7 101.7 31.9 101.8 M33.7 100.4Q33.7 100.7 33.7 100.9 M34.9 99.7Q34.9 100 34.9 100.3 M35.4 99.4Q35.7 99.6 35.5 99.8" stroke="#d3ad90" stroke-width="0.09" opacity="0.62"/>
                <path d="M13 99.5Q12.8 99.8 12.8 100.1 M13.5 99.9Q13.7 100.1 13.6 100.4 M13.7 100Q13.9 100.2 13.7 100.5 M13.7 100Q13.5 100 13.4 100.2 M16.8 101.3Q16.9 101.5 17 101.7 M21.3 102.2Q21 102.4 20.9 102.8 M21.3 102.2Q21.1 102.4 21.1 102.7 M21.6 102.3Q21.7 102.6 21.4 102.8 M22.2 102.3Q22.2 102.6 22.3 102.8 M25.2 102.4Q25.1 102.6 25.3 102.8 M26 102.3Q26.3 102.5 26.2 102.9 M27.8 102.1Q27.8 102.5 27.6 102.7 M28.8 102Q28.8 102.2 28.7 102.5 M32.6 101Q32.5 101.2 32.7 101.4 M34.5 99.9Q34.8 100.1 34.9 100.3" stroke="#ddb79a" stroke-width="0.09" opacity="0.62"/>
                <path d="M13 99.5Q12.8 99.8 12.6 100.1 M13.7 100Q13.3 100.2 12.9 100.3 M16 101Q16.3 101.4 16.5 101.8 M17.9 101.6Q18.1 101.9 18.3 102.2 M18.7 101.8Q18.8 102.2 18.9 102.7 M18.9 101.8Q19 102.2 19 102.6 M19.1 101.9Q19.1 102.3 19.1 102.7 M21.8 102.3Q21.9 102.7 21.9 103.1 M22 102.3Q22.3 102.6 22.6 102.8 M22.2 102.3Q22 102.7 21.8 103 M22.4 102.3Q22.5 102.8 22.6 103.3 M23 102.3Q23 102.7 22.9 103.1 M23.6 102.4Q23.7 102.8 23.7 103.3 M25.6 102.3Q25.4 102.6 25.1 102.9 M27.4 102.2Q27.3 102.6 27.2 103 M32.6 101Q33 101.1 33.4 101.2 M33.5 100.5Q33.8 101 34.1 101.4 M33.7 100.4Q33.5 100.9 33.3 101.4 M34 100.2Q33.9 100.6 33.8 101.1 M34.3 100Q34.3 100.5 34.3 101" stroke="#ddb79a" stroke-width="0.08" opacity="0.32"/>
                <path d="M13 99.5Q12.8 99.6 12.7 99.8 M13.4 99.8Q13.2 100.1 13.4 100.3 M14.2 100.3Q14 100.4 13.8 100.5 M16.2 101.1Q16.4 101.4 16.2 101.7 M18.3 101.7Q18.2 102 18.3 102.3 M23.8 102.4Q24.1 102.5 24.1 102.8 M24.8 102.4Q24.8 102.7 25.1 103 M26.4 102.3Q26.4 102.6 26.2 102.6 M26.6 102.3Q26.6 102.6 26.7 102.9 M27.2 102.2Q27.1 102.5 27 102.8 M27.4 102.2Q27.6 102.4 27.7 102.7 M32.1 101.2Q32.3 101.3 32.5 101.5 M32.4 101Q32.2 101.1 32.4 101.4 M33 100.8Q32.8 101 32.9 101.3 M33.3 100.6Q33.2 100.9 33.4 101.1 M33.8 100.3Q34.1 100.6 33.9 100.8 M34.7 99.8Q34.7 100 34.7 100.2 M35.2 99.5Q35.5 99.6 35.5 99.9 M35.7 99.2Q35.6 99.4 35.7 99.6" stroke="#c29b7e" stroke-width="0.07" opacity="0.78"/>
                <path d="M13.2 99.6Q13.3 99.9 13.1 100.1 M14 100.2Q13.9 100.4 13.8 100.6 M14.2 100.3Q14.2 100.6 13.9 100.6 M16.8 101.3Q16.8 101.6 16.8 101.9 M17.2 101.4Q17 101.6 16.9 101.8 M17.6 101.5Q17.4 101.8 17.1 101.9 M17.6 101.5Q17.4 101.7 17.4 101.9 M18.7 101.8Q18.7 102.1 18.6 102.4 M20.9 102.2Q20.7 102.3 20.7 102.5 M23 102.3Q23 102.6 23.1 102.9 M24.2 102.4Q24.5 102.4 24.5 102.7 M26 102.3Q26.1 102.5 26.2 102.8 M26.6 102.3Q26.7 102.5 26.9 102.7 M27.2 102.2Q27.1 102.5 27.1 102.8 M27.4 102.2Q27.3 102.5 27.2 102.8 M28.2 102.1Q28.5 102.2 28.5 102.6 M29.8 101.8Q29.8 102.1 29.8 102.4 M30.2 101.7Q30.3 102 30.5 102 M31.3 101.4Q31.2 101.6 31.2 101.8 M31.7 101.3Q31.8 101.5 32 101.6 M32.6 101Q32.8 101.1 33 101.2" stroke="#ddb79a" stroke-width="0.09" opacity="0.45"/>
                <path d="M13.2 99.6Q13.1 100 12.8 100 M14.9 100.6Q14.9 101 15.1 101.2 M16.4 101.1Q16.6 101.4 16.4 101.7 M17 101.3Q17 101.7 16.7 101.9 M17.8 101.5Q17.5 101.6 17.5 101.8 M18.7 101.8Q18.9 101.9 18.9 102.2 M22.4 102.3Q22.4 102.6 22.5 102.8 M23.2 102.3Q23.2 102.7 23.2 103 M26.8 102.3Q27 102.4 26.9 102.7 M27 102.2Q27 102.6 26.9 102.9 M28 102.1Q28.1 102.3 28.1 102.5 M28 102.1Q27.9 102.5 28.1 102.8 M31.9 101.2Q31.9 101.5 32 101.7 M32.2 101.1Q32.5 101.2 32.4 101.5" stroke="#c29b7e" stroke-width="0.11" opacity="0.78"/>
                <path d="M13.2 99.6Q13.4 99.9 13.2 100.2 M13.5 99.9Q13.3 99.9 13.4 100.2 M14 100.2Q14 100.5 13.7 100.7 M14.4 100.4Q14.2 100.7 14.3 101 M15.8 101Q15.6 101.3 15.3 101.3 M20.3 102.1Q20 102.2 20 102.6 M21.1 102.2Q20.9 102.5 20.8 102.8 M21.1 102.2Q21.1 102.5 21 102.8 M24.6 102.4Q24.5 102.7 24.7 102.9 M26.6 102.3Q26.9 102.5 26.8 102.8 M34.5 99.9Q34.5 100.1 34.7 100.3" stroke="#c29b7e" stroke-width="0.11" opacity="0.45"/>
                <path d="M13.4 99.8Q13.4 100 13.3 100.3 M14.9 100.6Q14.7 100.8 14.7 101.1 M15.5 100.8Q15.3 101 15.2 101.2 M17.6 101.5Q17.8 101.7 17.7 102 M17.9 101.6Q17.8 101.9 17.9 102.3 M18.9 101.8Q18.8 102.1 18.9 102.4 M19.3 101.9Q19.3 102.2 19.4 102.5 M19.5 102Q19.4 102.3 19.7 102.4 M20.1 102.1Q20 102.3 19.9 102.4 M20.3 102.1Q20.2 102.5 19.9 102.6 M20.7 102.2Q20.6 102.4 20.5 102.6 M20.9 102.2Q20.7 102.5 20.8 102.7 M21.4 102.3Q21.2 102.3 21.3 102.7 M21.6 102.3Q21.4 102.4 21.5 102.8 M25.4 102.4Q25.5 102.6 25.4 102.9 M25.8 102.3Q25.8 102.7 26 102.7 M25.8 102.3Q25.6 102.6 25.5 102.8 M28 102.1Q27.8 102.2 27.8 102.6 M28.4 102Q28.3 102.2 28.3 102.4 M28.6 102Q28.5 102.3 28.4 102.5 M30 101.8Q29.9 102 30.1 102.2 M31.9 101.2Q31.7 101.5 31.7 101.8 M33.8 100.3Q33.9 100.6 33.8 100.7 M35 99.6Q35.2 99.8 35.4 99.8" stroke="#c29b7e" stroke-width="0.07" opacity="0.62"/>
                <path d="M13.5 99.9Q13.4 100.1 13.1 100.1 M13.9 100.1Q13.5 100.2 13.5 100.6 M15.1 100.7Q15 101 14.7 101.2 M17.9 101.6Q17.7 101.8 17.5 102 M19.7 102Q19.5 102.3 19.3 102.5 M19.9 102Q19.9 102.3 19.8 102.6 M23.4 102.4Q23.5 102.6 23.6 102.9 M24 102.4Q24.1 102.7 23.9 102.8 M24.2 102.4Q24.2 102.7 24.4 103 M24.2 102.4Q24.3 102.7 24.5 102.8 M25.6 102.3Q25.8 102.6 25.9 102.9 M26.2 102.3Q26.3 102.6 26.1 102.8 M27.6 102.2Q27.6 102.5 27.4 102.6 M28.2 102.1Q28.5 102.2 28.6 102.5 M29.2 101.9Q29.3 102.1 29.5 102.4 M29.4 101.9Q29.4 102.2 29.1 102.3 M31.3 101.4Q31.4 101.6 31.5 101.9 M32.8 100.9Q33 101.1 32.9 101.3 M33.5 100.5Q33.7 100.9 33.5 101.2 M34.5 99.9Q34.5 100.2 34.7 100.4 M34.7 99.8Q34.9 100 35.2 100.2 M35.5 99.3Q35.5 99.6 35.8 99.8" stroke="#ddb79a" stroke-width="0.11" opacity="0.62"/>
                <path d="M13.5 99.9Q13.4 100.2 13.2 100.5 M14.6 100.5Q14.7 100.9 14.8 101.3 M16.8 101.3Q16.9 101.8 17.1 102.3 M18.3 101.7Q17.9 101.9 17.5 102.2 M24 102.4Q24.1 102.9 24.1 103.4 M24.8 102.4Q25.2 102.7 25.5 103.1 M25.8 102.3Q25.6 102.6 25.4 102.9 M26.6 102.3Q26.7 102.6 26.8 103 M27.2 102.2Q27.1 102.6 27 103 M28 102.1Q28.2 102.6 28.3 103.2 M28.2 102.1Q28.3 102.4 28.4 102.8 M28.4 102Q28.3 102.4 28.1 102.7 M30.2 101.7Q30.5 102 30.9 102.3 M31.5 101.4Q31.4 101.8 31.3 102.2 M32.8 100.9Q32.7 101.2 32.7 101.6 M33.3 100.6Q33.4 101.1 33.5 101.5 M35.4 99.4Q35.4 99.9 35.3 100.4" stroke="#c29b7e" stroke-width="0.08" opacity="0.32"/>
                <path d="M13.9 100.1Q13.6 100.3 13.6 100.7 M16.4 101.1Q16.1 101.2 16 101.5 M18.1 101.6Q18 101.9 18.1 102.2 M18.5 101.7Q18.6 102 18.5 102.3 M19.1 101.9Q19.1 102.1 19 102.3 M20.5 102.1Q20.6 102.4 20.7 102.7 M25 102.4Q25.3 102.5 25.2 102.8 M26.4 102.3Q26.6 102.4 26.7 102.7 M27.6 102.2Q27.9 102.3 27.7 102.6 M28.6 102Q28.7 102.4 28.4 102.5 M30 101.8Q30.2 101.9 30.2 102.3 M30.7 101.6Q30.7 101.9 30.5 102.1 M31.3 101.4Q31.5 101.7 31.3 102 M33.3 100.6Q33.5 100.8 33.4 101 M34.2 100.1Q34.2 100.4 34.4 100.6 M34.7 99.8Q34.9 99.8 35 100 M34.9 99.7Q34.8 100 34.9 100.3 M35.7 99.2Q35.5 99.4 35.7 99.7" stroke="#d3ad90" stroke-width="0.11" opacity="0.78"/>
                <path d="M14 100.2Q13.9 100.5 13.6 100.6 M15.1 100.7Q15.2 100.9 15.3 101.2 M17.4 101.4Q17.2 101.8 16.9 101.8 M19.5 102Q19.4 102.2 19.3 102.5 M19.9 102Q19.9 102.2 19.9 102.4 M20.1 102.1Q20.1 102.3 20 102.5 M22.8 102.3Q23 102.6 23.1 102.9 M24.4 102.4Q24.5 102.8 24.2 103 M24.4 102.4Q24.5 102.7 24.6 102.8 M24.6 102.4Q24.7 102.8 25.1 102.8 M26.2 102.3Q26 102.5 26.1 102.8 M29.2 101.9Q29.4 102.1 29.3 102.4 M32.8 100.9Q32.8 101.2 33 101.4 M33.2 100.7Q33.4 100.9 33.7 101" stroke="#d3ad90" stroke-width="0.07" opacity="0.62"/>
                <path d="M14.4 100.4Q14.4 100.6 14.2 100.8 M15.7 100.9Q15.8 101.1 15.6 101.4 M16 101Q16 101.2 15.8 101.4 M19.3 101.9Q19.1 102.3 19.4 102.5 M21.4 102.3Q21.4 102.6 21.2 102.8 M25.4 102.4Q25.4 102.6 25.2 102.7 M30.5 101.6Q30.7 101.8 30.9 102 M34 100.2Q34 100.5 34.3 100.6 M34.2 100.1Q34.2 100.3 34.2 100.5 M35.2 99.5Q35.5 99.5 35.7 99.7 M35.5 99.3Q35.7 99.5 35.6 99.7" stroke="#d3ad90" stroke-width="0.07" opacity="0.78"/>
                <path d="M14.4 100.4Q14.2 100.6 14.1 100.7 M15.3 100.8Q15.1 101 15.2 101.3 M16.2 101.1Q16 101.3 16.1 101.5 M16.6 101.2Q16.6 101.5 16.7 101.8 M17.2 101.4Q16.9 101.5 16.9 101.8 M18.5 101.7Q18.4 102 18.5 102.2 M23.4 102.4Q23.6 102.7 23.4 103 M26 102.3Q26.1 102.7 25.9 102.9 M29.6 101.8Q29.7 102 29.8 102.2 M30.9 101.5Q30.7 101.8 30.9 102 M32.6 101Q32.7 101.3 32.4 101.6 M33.2 100.7Q33.1 101 33.3 101.2" stroke="#d3ad90" stroke-width="0.09" opacity="0.78"/>
                <path d="M14.6 100.5Q14.5 100.8 14.2 101 M14.7 100.5Q14.6 100.9 14.8 101.2 M17.9 101.6Q18.1 101.8 18.1 102.1 M23.2 102.3Q23.3 102.7 23.1 103 M23.6 102.4Q23.6 102.7 23.5 103 M25.2 102.4Q25.3 102.7 25 102.8 M29 101.9Q29 102.2 28.9 102.3 M30.2 101.7Q30.2 102 30 102.2 M31.5 101.4Q31.7 101.6 31.5 101.8 M33.7 100.4Q33.8 100.7 33.6 100.9 M34.3 100Q34.3 100.2 34.3 100.4" stroke="#ddb79a" stroke-width="0.11" opacity="0.78"/>
                <path d="M14.6 100.5Q14.5 100.7 14.6 100.9 M15.8 101Q15.7 101.2 15.6 101.5 M16.2 101.1Q16.1 101.4 16.2 101.7 M17.4 101.4Q17.3 101.7 17.5 101.9 M18.3 101.7Q18.1 101.9 18 102.1 M20.7 102.2Q20.5 102.5 20.3 102.5 M22.4 102.3Q22.7 102.5 22.5 102.8 M25.6 102.3Q25.5 102.7 25.3 102.9 M27.4 102.2Q27.3 102.3 27.3 102.5 M27.6 102.2Q27.6 102.5 27.3 102.6 M31.1 101.5Q31.1 101.8 31.3 102.1 M34 100.2Q34.3 100.3 34.5 100.6" stroke="#c29b7e" stroke-width="0.09" opacity="0.78"/>
                <path d="M14.6 100.5Q14.6 100.7 14.5 100.9 M15.3 100.8Q15.1 100.8 15.1 101.1 M15.7 100.9Q15.5 101.2 15.2 101.3 M16.6 101.2Q16.4 101.4 16.4 101.7 M19.1 101.9Q18.8 102 18.9 102.4 M19.5 102Q19.5 102.3 19.5 102.6 M20.5 102.1Q20.4 102.4 20.5 102.6 M20.7 102.2Q20.7 102.5 20.5 102.8 M20.9 102.2Q20.6 102.3 20.6 102.7 M24 102.4Q23.8 102.6 24 102.9 M28.8 102Q28.6 102.2 28.6 102.5 M30.5 101.6Q30.8 101.7 30.9 101.9 M30.5 101.6Q30.7 101.9 30.8 102.2" stroke="#c29b7e" stroke-width="0.09" opacity="0.45"/>
                <path d="M14.7 100.5Q14.5 100.8 14.5 101.2 M15.7 100.9Q15.6 101.2 15.8 101.4 M23 102.3Q23.3 102.5 23.3 102.8 M23.2 102.3Q23.3 102.6 23.1 102.9 M26.8 102.3Q26.6 102.5 26.6 102.8 M33.5 100.5Q33.5 100.8 33.7 101 M34.3 100Q34.3 100.2 34.4 100.5 M35 99.6Q35.1 99.9 35.3 100.1" stroke="#d3ad90" stroke-width="0.07" opacity="0.45"/>
                <path d="M14.9 100.6Q14.6 100.8 14.5 101.1 M16.8 101.3Q16.8 101.6 17 101.7 M17.8 101.5Q17.9 101.7 17.8 102 M21.4 102.3Q21.5 102.6 21.2 102.7 M22.2 102.3Q22.3 102.5 22.3 102.8 M28.8 102Q29 102.1 29 102.4 M30.2 101.7Q30.4 101.8 30.4 102.1 M32.2 101.1Q32.4 101.4 32.5 101.7 M32.8 100.9Q32.7 101.1 32.7 101.4" stroke="#c29b7e" stroke-width="0.07" opacity="0.45"/>
                <path d="M15.1 100.7Q15.3 101.1 15.6 101.5 M15.7 100.9Q15.5 101.4 15.4 101.9 M15.7 100.9Q16 101.3 16.3 101.7 M20.3 102.1Q19.9 102.3 19.6 102.5 M21.3 102.2Q21.4 102.8 21.5 103.3 M22.8 102.3Q23.1 102.7 23.3 103 M25 102.4Q25.1 102.7 25.2 103.1 M26.4 102.3Q26.7 102.6 27 103 M33.3 100.6Q33.5 101.1 33.6 101.6 M33.8 100.3Q33.8 100.7 33.7 101 M35.2 99.5Q35.5 99.7 35.8 99.9" stroke="#d3ad90" stroke-width="0.08" opacity="0.32"/>
                <path d="M15.3 100.8Q15.4 101.1 15.2 101.3 M16.6 101.2Q16.4 101.4 16.1 101.5 M18.9 101.8Q18.7 102.1 18.8 102.5 M19.3 101.9Q19.2 102.2 19.1 102.5 M21.3 102.2Q21.5 102.4 21.3 102.7 M21.8 102.3Q21.7 102.6 21.7 102.9 M22.8 102.3Q22.6 102.5 22.8 102.7 M27 102.2Q27 102.6 27.1 102.9 M30.3 101.7Q30.5 102 30.2 102.2 M31.9 101.2Q32 101.5 31.8 101.7 M32.1 101.2Q32.2 101.5 32.1 101.8 M34.9 99.7Q35.2 99.7 35.2 100.1 M35.2 99.5Q35.4 99.6 35.5 99.8" stroke="#d3ad90" stroke-width="0.11" opacity="0.62"/>
                <path d="M15.8 101Q15.6 101.1 15.5 101.3 M17 101.3Q16.8 101.6 16.9 101.9 M19.7 102Q19.8 102.3 19.5 102.5 M25 102.4Q24.9 102.6 24.8 102.9 M26.4 102.3Q26.5 102.7 26.7 102.7 M28.4 102Q28.4 102.4 28.4 102.7 M31.1 101.5Q31.4 101.5 31.5 101.8 M32.4 101Q32.6 101.2 32.6 101.4 M33.2 100.7Q33.4 100.9 33.5 101.2" stroke="#d3ad90" stroke-width="0.09" opacity="0.45"/>
                <path d="M16 101Q15.9 101.3 16.1 101.4 M17.4 101.4Q17.2 101.7 17 101.7 M17.8 101.5Q17.7 101.8 17.8 102 M18.7 101.8Q18.6 102.1 18.7 102.4 M19.9 102Q19.8 102.3 19.8 102.5 M21.8 102.3Q22 102.5 21.8 102.8 M22.6 102.3Q22.7 102.5 22.6 102.7 M25.4 102.4Q25.5 102.6 25.5 102.8 M27.2 102.2Q27 102.4 27.1 102.8 M27.8 102.1Q27.8 102.5 28.1 102.6 M29.6 101.8Q29.9 101.9 30 102.3 M30 101.8Q30 102 30.2 102.1 M30.3 101.7Q30.3 101.9 30.5 102 M30.7 101.6Q30.7 101.8 30.6 102 M33 100.8Q33.3 101 33.3 101.4 M35.7 99.2Q35.8 99.5 35.8 99.7" stroke="#ddb79a" stroke-width="0.11" opacity="0.45"/>
                <path d="M16.4 101.1Q16.6 101.5 16.4 101.8 M18.1 101.6Q18.3 101.9 18.3 102.2 M20.5 102.1Q20.6 102.4 20.6 102.6 M22.6 102.3Q22.3 102.5 22.4 102.9 M29.2 101.9Q29.2 102.2 29.3 102.5 M29.4 101.9Q29.5 102.2 29.6 102.5 M30.9 101.5Q31 101.9 30.8 102.1 M31.7 101.3Q31.9 101.4 32.1 101.6 M31.7 101.3Q31.8 101.7 31.5 101.8 M33.3 100.6Q33.5 100.7 33.6 100.9 M33.5 100.5Q33.6 100.9 33.8 101.1 M35.4 99.4Q35.3 99.7 35.4 100" stroke="#ddb79a" stroke-width="0.07" opacity="0.62"/>
                <path d="M20.1 102.1Q20 102.3 20.1 102.5 M23.8 102.4Q23.8 102.7 23.6 102.8 M24.4 102.4Q24.3 102.7 24.5 103 M24.6 102.4Q24.8 102.5 24.8 102.7 M24.8 102.4Q25.1 102.4 25 102.7 M27 102.2Q27 102.6 27.1 102.9 M27.8 102.1Q27.6 102.3 27.7 102.6 M28.2 102.1Q28.2 102.4 28.4 102.7 M29.4 101.9Q29.5 102.1 29.7 102.2" stroke="#c29b7e" stroke-width="0.09" opacity="0.62"/>
                <path d="M21.8 102.3Q21.8 102.6 22 102.8 M23 102.3Q23 102.6 22.8 102.7 M24 102.4Q24.2 102.6 24.4 102.8 M30.3 101.7Q30.1 101.8 30.1 102.1 M30.7 101.6Q30.6 101.8 30.8 102.1 M33.8 100.3Q33.9 100.5 33.9 100.7 M34.2 100.1Q34.4 100.4 34.7 100.4 M35 99.6Q35.3 99.9 35.5 99.8" stroke="#d3ad90" stroke-width="0.11" opacity="0.45"/>
                <path d="M35.8 99.1Q36 99.3 36.3 99.3 M39.1 94.9Q39.4 94.8 39.6 95 M39.3 94.2Q39.7 94.2 39.7 94.5 M39.5 93.2Q39.8 93.3 39.9 93.6 M39.8 89.5Q40 89.4 40.1 89.3 M39.7 88.1Q40 88.1 40.1 87.9 M39.5 87.3Q39.9 87.3 40.1 87.6 M39 85.8Q39.3 85.9 39.5 85.6 M38.4 84.3Q38.7 84.2 38.8 83.9 M38.3 84.2Q38.6 84 38.7 83.7 M38 83.5Q38.3 83.3 38.4 83 M37.5 82.6Q37.7 82.5 37.8 82.6 M37.1 82.2Q36.9 82 37.2 81.9 M36.6 81.8Q36.8 81.6 37 81.5 M36.6 81.8Q36.8 81.7 37 81.5 M35.7 81.2Q35.9 81.1 36 80.9 M35.7 81.2Q35.9 81.2 35.9 80.9 M35.1 81Q35.4 80.8 35.4 80.4 M33.2 80.6Q33.3 80.3 33.2 80.1 M31.9 80.6Q31.6 80.7 31.6 80.3" stroke="#ddb99f" stroke-width="0.09" opacity="0.78"/>
                <path d="M35.8 99.1Q36.1 99.3 36.1 99.6 M36.4 98.5Q36.6 98.8 36.8 98.7 M36.6 98.4Q36.7 98.6 36.7 98.9 M37.1 97.8Q37.3 98 37.5 98 M38.9 95.2Q39.2 95.2 39.5 95.4 M39.1 94.9Q39.1 95.2 39.4 95.4 M39.7 92.6Q40 92.7 40.3 92.7 M39.8 90.9Q40 90.9 40.2 90.8 M39.8 89.7Q40.1 89.7 40.2 89.5 M39.3 86.8Q39.6 86.9 39.9 86.9 M39.3 86.6Q39.6 86.5 39.9 86.4 M39.2 86.2Q39.4 86.2 39.6 86 M38.9 85.4Q39.2 85.3 39.4 85.2 M38.8 85.1Q38.9 84.9 39.1 84.9 M38.7 84.9Q38.9 84.8 39 84.6 M38.5 84.5Q38.7 84.5 38.9 84.4 M37.7 83Q37.8 82.7 38 82.5 M32.8 80.5Q32.9 80.2 32.6 80.1 M32.8 80.5Q32.7 80.3 32.7 80.1 M31.9 80.6Q31.7 80.4 31.5 80.2" stroke="#e5c3ab" stroke-width="0.11" opacity="0.45"/>
                <path d="M35.8 99.1Q35.8 99.4 36.2 99.5 M36 98.9Q35.9 99.2 36.1 99.3 M36.1 98.8Q36.4 98.8 36.7 99 M39.4 93.6Q39.7 93.6 39.9 93.4 M39.4 93.4Q39.7 93.4 40 93.6 M39.6 87.9Q39.8 88.2 40.2 88.1 M39.2 86.2Q39.3 85.9 39.6 85.7 M39.1 86Q39.5 86 39.7 85.7 M38.6 84.7Q38.9 84.6 39.1 84.4 M35.3 81Q35.4 80.8 35.3 80.7 M34.4 80.8Q34.4 80.5 34.6 80.4" stroke="#e5c3ab" stroke-width="0.09" opacity="0.62"/>
                <path d="M36 98.9Q36.1 99.2 36 99.4 M38.2 96.4Q38.2 96.7 38.4 97 M38.3 96.2Q38.5 96.3 38.8 96.4 M38.8 95.4Q39.2 95.5 39.3 95.8 M38.8 95.4Q39 95.5 39.1 95.7 M39.4 93.6Q39.6 93.3 39.9 93.3 M39.6 93Q39.8 93 40 92.9 M39.8 91.7Q40.1 91.8 40.3 91.6 M39.8 89.9Q40.2 89.9 40.2 90.1 M39.8 88.9Q39.9 88.7 40.2 88.7 M39.5 87.5Q39.8 87.4 39.9 87.2 M38.8 85.3Q39.2 85.2 39.2 84.9 M36.5 81.7Q36.5 81.5 36.7 81.3 M36 81.4Q36.2 81.2 36.5 81" stroke="#e5c3ab" stroke-width="0.11" opacity="0.62"/>
                <path d="M36 98.9Q36.2 99.1 36.5 99.1 M37.7 97.1Q37.9 97.3 38 97.5 M37.7 97.1Q37.9 97.1 38.1 97.3 M39.8 90.7Q39.9 90.5 40.2 90.5 M39.8 90.5Q40 90.5 40.3 90.5 M39.6 87.7Q39.8 87.6 39.9 87.4 M39.4 86.9Q39.6 86.7 39.9 86.8 M39 85.8Q39.2 85.8 39.4 85.7 M37.2 82.4Q37.1 82.1 37.4 81.8 M37.2 82.4Q37.3 82.2 37.3 82 M37.1 82.2Q37.2 81.9 37.5 81.8 M34.5 80.9Q34.4 80.6 34.5 80.4 M31.9 80.6Q32 80.4 32.1 80.2" stroke="#e5c3ab" stroke-width="0.11" opacity="0.78"/>
                <path d="M36.1 98.8Q36.2 99 36.3 99.2 M36.6 98.4Q36.9 98.5 37.1 98.5 M36.9 98.1Q37.1 98.2 37.3 98.2 M39.8 91.8Q39.9 92 40.2 91.9 M39.8 91.1Q40.1 91.2 40.3 91 M39.8 90.5Q39.9 90.2 40.2 90.1 M39.8 89.7Q40 89.6 40.2 89.7 M39.8 89.5Q39.9 89.7 40.2 89.7 M39.2 86.4Q39.4 86.2 39.5 86.1 M38.8 85.1Q39 85 39.2 84.9 M38.1 83.6Q38.2 83.4 38.4 83.3 M37.5 82.6Q37.4 82.4 37.6 82.2 M36.9 82.1Q37.1 81.8 37.4 81.6 M36.3 81.6Q36.5 81.4 36.5 81.1 M35.1 81Q35.1 80.7 35.3 80.7 M34.4 80.8Q34.3 80.5 34.6 80.4 M32.6 80.5Q32.9 80.3 32.7 80 M32.4 80.5Q32.2 80.3 32.2 79.9" stroke="#ddb99f" stroke-width="0.09" opacity="0.45"/>
                <path d="M36.1 98.8Q36.3 99.2 36.4 99.6 M38 96.7Q38.1 97.1 38.2 97.5 M39.3 94.6Q39.7 94.8 40.2 95 M39.3 94.2Q39.6 94.4 39.8 94.7 M39.5 93.2Q39.7 93.6 39.9 94 M39.7 92.4Q40 92.3 40.3 92.1 M39.8 91.8Q40.2 91.8 40.7 91.8 M39.7 88.5Q40 88.4 40.4 88.2 M39.5 87.3Q39.9 87.5 40.3 87.7 M39.3 86.8Q39.6 86.5 39.8 86.2 M39 85.8Q39.3 85.3 39.6 84.9 M38.4 84.3Q38.7 84 38.9 83.7 M38.2 83.8Q38.6 83.6 39.1 83.5 M38 83.5Q38.2 83 38.4 82.5 M37.6 82.8Q37.8 82.4 38 82.1 M37.1 82.2Q37.1 81.8 37.1 81.4 M36.6 81.8Q37 81.5 37.3 81.1 M36.2 81.5Q36.5 81.4 36.9 81.3 M35.7 81.2Q36.1 81.1 36.5 80.9 M35.5 81.1Q35.4 80.8 35.3 80.4 M35.1 81Q35.1 80.6 35.1 80.3 M33 80.5Q33.4 80.2 33.7 79.9 M32.4 80.5Q32.4 80.1 32.4 79.7 M31.5 80.7Q31.5 80.2 31.5 79.6 M31.3 80.7Q31.4 80.2 31.5 79.7" stroke="#ddb99f" stroke-width="0.08" opacity="0.32"/>
                <path d="M36.1 98.8Q36.5 98.9 36.5 99.3 M37 98Q37.1 98.3 37.3 98.3 M37.2 97.7Q37.6 97.6 37.8 98 M39.3 94Q39.5 93.9 39.8 93.9 M39.3 93.8Q39.5 93.6 39.7 93.5 M39.6 93Q39.8 93 40 92.9 M39.7 92.2Q39.9 92.5 40.1 92.3 M39.8 90.1Q40 90.2 40.1 90.3 M39.8 89.7Q39.9 89.5 40.2 89.5 M38.5 84.5Q38.7 84.4 38.9 84.4 M36.5 81.7Q36.7 81.6 36.8 81.5 M35.8 81.2Q35.8 80.9 36.1 80.7 M34.9 81Q35.2 80.8 35.2 80.5 M34.2 80.8Q34.3 80.4 34.1 80.2 M34 80.7Q33.9 80.5 34 80.3" stroke="#cda68c" stroke-width="0.07" opacity="0.62"/>
                <path d="M36.3 98.7Q36.6 98.9 36.4 99.1 M36.4 98.5Q36.7 98.6 37 98.7 M38.4 96.1Q38.6 96.2 38.8 96.1 M39.3 94.2Q39.6 94.3 39.9 94.2 M39.8 90.9Q40 90.6 40.3 90.6 M39.7 88.5Q40.1 88.5 40.2 88.2 M39.4 87.1Q39.7 87.1 39.9 87.2 M39.3 86.6Q39.6 86.6 39.8 86.7 M38.5 84.5Q38.6 84.2 39 84.2 M38.2 83.8Q38.4 83.8 38.6 83.7 M37.6 82.8Q37.8 82.9 37.9 82.6 M36.8 82Q37 81.8 37 81.6 M35.8 81.2Q36 81.1 36.1 81 M34.7 80.9Q34.7 80.7 34.6 80.4 M33.6 80.6Q33.7 80.4 33.6 80.2 M32.6 80.5Q32.6 80.2 32.6 80 M31.7 80.6Q31.6 80.4 31.6 80.1 M31.5 80.7Q31.3 80.4 31 80.3 M31.1 80.8Q31.1 80.6 31.1 80.4" stroke="#cda68c" stroke-width="0.11" opacity="0.78"/>
                <path d="M36.3 98.7Q36.5 98.8 36.8 98.9 M36.3 98.7Q36.3 98.9 36.5 99.1 M36.6 98.4Q36.8 98.6 37.1 98.6 M36.9 98.1Q37.1 98.3 37.4 98.4 M37.1 97.8Q37.3 98 37.5 98.2 M38 96.7Q38.2 97 38.5 96.9 M38 96.7Q38 97 38.3 97.1 M38.1 96.6Q38.3 96.8 38.4 97 M38.5 95.9Q38.6 96.2 38.9 96.2 M39 95.1Q39.1 95.4 39.5 95.5 M39.4 93.6Q39.5 93.8 39.8 94 M39.8 91.8Q40 91.9 40.2 91.9 M39.8 91.8Q40 91.8 40.1 91.7 M39.8 91.5Q40 91.5 40.3 91.6 M39.8 89.9Q40 89.9 40.2 90.1 M39.8 89.3Q39.9 89.6 40.4 89.6 M39.5 87.3Q39.7 87.2 40 87.1 M38.1 83.6Q38.3 83.5 38.6 83.5 M37.6 82.8Q37.8 82.7 38 82.5 M35.3 81Q35.5 80.8 35.5 80.4 M33.6 80.6Q33.5 80.4 33.5 80.2 M33.4 80.6Q33.5 80.3 33.5 80 M33.2 80.6Q33.2 80.3 33.1 80 M31.7 80.6Q31.6 80.4 31.7 80.2" stroke="#cda68c" stroke-width="0.07" opacity="0.78"/>
                <path d="M36.4 98.5Q36.8 98.6 37.2 98.6 M37.5 97.4Q37.7 97.8 37.9 98.2 M38.6 95.7Q38.9 96 39.2 96.3 M38.7 95.6Q38.8 96.1 38.8 96.5 M38.8 95.4Q39.2 95.6 39.6 95.9 M39.2 94.7Q39.6 94.5 40 94.4 M39.3 94Q39.8 94.1 40.4 94.2 M39.4 93.6Q39.7 93.5 40.1 93.5 M39.8 89.7Q40.1 89.4 40.4 89.1 M39.7 88.7Q40 89.1 40.3 89.5 M39.7 88.3Q40.2 88.3 40.7 88.3 M39.2 86.2Q39.7 86 40.2 85.8 M38.7 84.9Q38.9 84.6 39.2 84.3 M37.9 83.3Q38.2 83 38.5 82.7 M37.2 82.4Q37.2 82 37.2 81.6 M37.2 82.4Q37.4 81.9 37.5 81.5 M36 81.4Q36.4 81 36.8 80.6 M35.7 81.2Q36.1 80.9 36.5 80.6 M34.2 80.8Q34.2 80.4 34.2 80 M32.8 80.5Q32.5 80.3 32.2 80 M32.2 80.6Q32.5 80.1 32.7 79.7 M31.1 80.8Q31 80.3 30.9 79.9" stroke="#e5c3ab" stroke-width="0.08" opacity="0.32"/>
                <path d="M36.4 98.5Q36.7 98.5 36.8 98.8 M38.9 95.2Q39.1 95.2 39.4 95.3 M39.7 88.7Q40 88.8 40.4 88.7 M39.6 87.7Q39.9 87.7 40 87.4 M39.3 86.8Q39.4 86.5 39.7 86.4 M39 85.6Q39.1 85.3 39.4 85.2 M38.6 84.7Q38.8 84.8 39 84.7 M37.8 83.1Q37.9 82.8 38.2 82.7 M36.5 81.7Q36.4 81.4 36.7 81.2 M33.6 80.6Q33.7 80.3 33.7 80 M33.4 80.6Q33.5 80.2 33.4 79.9 M32.2 80.6Q32.2 80.3 32 80.2" stroke="#cda68c" stroke-width="0.07" opacity="0.45"/>
                <path d="M36.7 98.3Q37 98.5 37.3 98.4 M37.2 97.7Q37.3 98 37.6 98.2 M37.5 97.4Q37.8 97.3 38.1 97.6 M37.9 96.9Q38.1 97.1 38.4 97.1 M39.8 91.3Q40.1 91.4 40.4 91.4 M39.8 91.1Q40.2 91 40.4 91.2 M39.7 88.3Q40 88.2 40.2 88.1 M39.7 88.1Q40 88.1 40.3 87.9 M37.1 82.2Q37.1 81.9 37.4 81.7 M36.2 81.5Q36.5 81.4 36.6 81.2 M35.5 81.1Q35.6 80.8 35.4 80.7 M33.4 80.6Q33.6 80.4 33.7 80.1 M33 80.5Q33.2 80.3 33.1 79.9" stroke="#cda68c" stroke-width="0.09" opacity="0.78"/>
                <path d="M36.7 98.3Q36.9 98.6 37 98.8 M37.4 97.5Q37.6 97.8 37.7 98.1 M37.5 97.4Q37.8 97.6 37.9 97.8 M38.7 95.6Q39 95.6 39 95.9 M38.8 95.4Q38.7 95.7 39 95.9 M39.6 92.8Q40 93 40.3 92.8 M39.7 92.6Q40 92.4 40.3 92.6 M39.8 91.7Q40.1 91.7 40.4 91.8 M39.8 90.1Q40 90.1 40.2 90.1 M39.5 87.3Q39.7 87.4 39.9 87.2 M39.4 87.1Q39.7 87.2 39.8 87.3 M38.6 84.7Q38.8 84.8 39 84.7 M37.7 83Q37.9 82.7 38 82.5 M37.7 83Q37.8 82.7 38.1 82.7" stroke="#cda68c" stroke-width="0.09" opacity="0.45"/>
                <path d="M36.7 98.3Q36.9 98.5 36.9 98.9 M37.6 97.2Q37.8 97.2 38 97.4 M38.4 96.1Q38.4 96.4 38.6 96.6 M39.3 94Q39.5 94.1 39.7 94 M39.7 92.6Q39.9 92.7 40.1 92.6 M39.8 90.9Q40.1 90.9 40.4 91 M39.8 89.1Q40.2 89.1 40.3 88.8 M39.8 89.1Q40 88.9 40.3 89.1 M39.3 86.6Q39.7 86.5 39.8 86.8 M38.8 85.3Q39.1 85 39.1 84.7 M38.7 84.9Q38.9 84.7 39 84.6 M38.3 84.2Q38.4 84.4 38.7 84.2 M37.9 83.3Q38 83.1 38.2 83 M36.3 81.6Q36.5 81.5 36.6 81.2 M35.7 81.2Q35.7 80.9 36 80.8 M32.2 80.6Q32.5 80.5 32.3 80.2" stroke="#e5c3ab" stroke-width="0.09" opacity="0.45"/>
                <path d="M36.9 98.1Q37 98.3 37.2 98.5 M38 96.7Q38.2 96.9 38.3 97.2 M38.2 96.4Q38.5 96.5 38.7 96.5 M38.3 96.2Q38.5 96.1 38.8 96.3 M38.5 95.9Q38.8 96.1 39.1 96 M38.6 95.7Q38.8 96 38.8 96.2 M39.7 92Q40 92 40.3 92.1 M39.8 91.5Q40 91.5 40.2 91.6 M39.4 86.9Q39.7 87.1 40 86.9 M39.2 86.2Q39.5 86 39.6 85.8 M37.9 83.3Q38.1 83.1 38.3 83 M36 81.4Q36.2 81.4 36.4 81.1 M32 80.6Q31.9 80.4 31.9 80.2 M31.3 80.7Q31.4 80.5 31.3 80.3" stroke="#ddb99f" stroke-width="0.07" opacity="0.62"/>
                <path d="M37 98Q37 98.2 37.1 98.4 M38.2 96.4Q38.4 96.6 38.6 96.9 M38.4 96.1Q38.6 95.9 39 96 M39.4 93.4Q39.7 93.5 39.9 93.4 M39.7 92.2Q39.9 92.4 40.2 92.3 M39.8 91.5Q40 91.3 40.3 91.2 M39.7 88.5Q39.9 88.2 40.3 88.1 M39.6 87.9Q39.9 88.1 40.2 88 M39.5 87.5Q39.7 87.8 40.1 87.7 M38.7 84.9Q38.8 85.1 39.1 85 M38 83.5Q38.1 83.2 38.3 83.1 M37.9 83.3Q38.1 83.1 38.2 82.8 M37.3 82.5Q37.6 82.6 37.8 82.3 M36.3 81.6Q36.5 81.3 36.8 81.4 M36 81.4Q36.3 81.2 36.3 80.9 M34.9 81Q35.1 80.6 34.9 80.4 M33 80.5Q33.1 80.3 33.3 80.2 M31.7 80.6Q31.5 80.4 31.3 80.3" stroke="#cda68c" stroke-width="0.11" opacity="0.62"/>
                <path d="M37 98Q37.3 98.1 37.3 98.4 M39.6 92.8Q39.8 93 40.1 93 M39.7 92.4Q40 92.5 40.2 92.4 M39.8 90.1Q40 89.9 40.2 90 M39.8 89.1Q39.9 89.2 40.2 89.3 M39.8 88.9Q40.1 88.8 40.3 89 M39.6 87.9Q39.8 87.6 40.1 87.7 M38.2 83.8Q38.3 83.5 38.6 83.5 M37.3 82.5Q37.5 82.4 37.7 82.4 M36.9 82.1Q37.1 81.8 37.4 81.9 M34.9 81Q34.9 80.7 35.1 80.5 M33.8 80.7Q33.7 80.5 33.7 80.3 M32.4 80.5Q32.2 80.3 32 80.1 M31.5 80.7Q31.6 80.4 31.6 80.1" stroke="#ddb99f" stroke-width="0.11" opacity="0.62"/>
                <path d="M37.1 97.8Q37.4 98 37.6 98.1 M39.3 94.6Q39.4 94.4 39.6 94.5 M39.3 94.2Q39.4 93.9 39.8 94 M39.7 92Q40 92 40.2 91.8 M39.8 90.3Q39.9 90.5 40.2 90.6 M39.2 86.4Q39.4 86.2 39.5 86 M39.1 86Q39.2 85.7 39.5 85.6 M38.9 85.4Q39.2 85.2 39.5 85.3 M38.8 85.1Q39.1 85.2 39.4 84.9 M35.1 81Q35.2 80.8 35.2 80.6 M34 80.7Q34.2 80.5 34.2 80.2 M33.8 80.7Q33.8 80.5 33.9 80.3 M32.8 80.5Q33.1 80.3 33.2 80 M32.4 80.5Q32.4 80.2 32.1 80 M31.3 80.7Q31.1 80.5 31.1 80.2" stroke="#ddb99f" stroke-width="0.07" opacity="0.78"/>
                <path d="M37.2 97.7Q37.2 98 37.5 98 M37.4 97.5Q37.6 97.6 37.6 97.9 M37.5 97.4Q37.7 97.6 37.8 97.9 M39.1 94.9Q39.3 95.1 39.6 95.1 M39.3 94.6Q39.6 94.6 39.8 94.9 M39.3 94.4Q39.6 94.4 39.6 94.7 M39.7 88.1Q39.8 87.8 40.2 87.7 M38.4 84.3Q38.6 84.1 38.9 83.9 M38.3 84Q38.5 83.8 38.7 83.6 M35.5 81.1Q35.8 81.1 35.8 80.8 M34.5 80.9Q34.8 80.8 34.8 80.4 M31.3 80.7Q31 80.6 31 80.3 M31.1 80.8Q31 80.5 31.1 80.3" stroke="#e5c3ab" stroke-width="0.07" opacity="0.45"/>
                <path d="M37.4 97.5Q37.6 97.6 37.8 97.6 M38.6 95.7Q38.9 95.8 39.1 96 M39.3 94.4Q39.4 94.2 39.7 94.3 M39.8 89.3Q40 89.4 40.3 89.3 M39.7 88.3Q40 88.2 40.2 88.3 M39.4 87.1Q39.7 87 40 86.9 M38.4 84.3Q38.7 84.1 38.9 84.3 M37.2 82.4Q37.4 82.2 37.7 82.3 M36.9 82.1Q37.2 81.9 37.2 81.6 M34.4 80.8Q34.6 80.7 34.5 80.4 M34.2 80.8Q34.1 80.4 34.3 80.2 M32.6 80.5Q32.4 80.4 32.5 80" stroke="#e5c3ab" stroke-width="0.07" opacity="0.62"/>
                <path d="M37.6 97.2Q37.8 97.1 38.1 97.2 M37.7 97.1Q37.7 97.3 38 97.3 M39.4 93.4Q39.6 93.3 39.8 93.3 M39.8 91.3Q40.1 91.3 40.3 91.3 M39.8 91.1Q40.1 91.1 40.4 91.1 M39.8 89.3Q40 89.2 40.2 89 M39.7 88.5Q39.9 88.4 40.1 88.3 M39.4 86.9Q39.6 87 39.8 87.1 M36.2 81.5Q36.3 81.3 36.6 81.2 M36.2 81.5Q36.5 81.6 36.7 81.2 M35.5 81.1Q35.7 80.8 35.5 80.6 M33.8 80.7Q34 80.5 34 80.3 M33.2 80.6Q33.4 80.3 33.6 80.1 M33 80.5Q33.1 80.4 33.2 80.2" stroke="#ddb99f" stroke-width="0.11" opacity="0.78"/>
                <path d="M37.6 97.2Q37.9 97.4 38.2 97.4 M38.5 95.9Q38.7 96.2 38.9 96.4 M39.3 94.6Q39.6 94.5 39.6 94.7 M39.3 94.4Q39.4 94.6 39.6 94.5 M39.3 93.8Q39.7 93.9 39.9 93.7 M39.5 93.2Q39.5 93.4 39.8 93.4 M39.7 92.4Q40 92.3 40.3 92.3 M39.8 91.3Q40 91.3 40.3 91.3 M39.3 86.8Q39.4 86.6 39.6 86.5 M39 85.6Q39.3 85.5 39.6 85.3 M38 83.5Q38.3 83.3 38.3 83 M37.6 82.8Q37.9 82.7 37.8 82.4 M37.5 82.6Q37.7 82.4 37.9 82.6 M32.2 80.6Q32.2 80.3 32.2 80.1 M31.5 80.7Q31.3 80.4 31.4 80.1" stroke="#ddb99f" stroke-width="0.11" opacity="0.45"/>
                <path d="M37.9 96.9Q37.7 97.2 38 97.4 M38.7 95.6Q38.6 95.8 38.9 96 M39.2 94.7Q39.4 94.6 39.8 94.6 M39.8 91.7Q39.9 91.4 40.3 91.4 M39.8 90.5Q40 90.4 40.2 90.3 M39.7 88.7Q39.9 88.9 40.1 88.9 M39.2 86.4Q39.4 86.4 39.6 86.5 M39 85.6Q39.2 85.4 39.4 85.6 M38.8 85.3Q39.1 85.2 39.4 85.2 M38.3 84.2Q38.6 83.9 38.7 83.6 M38.2 83.8Q38.5 83.9 38.7 83.7 M34.7 80.9Q34.8 80.7 34.7 80.5 M34.5 80.9Q34.7 80.7 34.8 80.6" stroke="#e5c3ab" stroke-width="0.07" opacity="0.78"/>
                <path d="M37.9 96.9Q38.1 96.7 38.4 97 M38.1 96.6Q38.1 96.8 38.4 96.9 M39 95.1Q39.4 95.2 39.3 95.5 M39.3 93.8Q39.6 93.7 39.9 93.9 M39.6 92.8Q39.9 92.8 40.2 93 M39.8 90.7Q40.1 90.7 40.2 90.5 M39.8 90.3Q39.9 90.1 40.2 90 M39.8 89.5Q40.1 89.4 40.3 89.5 M39.7 88.3Q39.9 88.2 40.2 88.3 M39.6 87.7Q40 87.6 40.2 87.9 M38.9 85.4Q39.2 85.4 39.3 85.2 M35.8 81.2Q36 81 35.9 80.8 M34.7 80.9Q35 80.8 34.9 80.5 M34.2 80.8Q34.3 80.5 34.1 80.3 M34 80.7Q34 80.4 34.3 80.3 M31.1 80.8Q31 80.5 30.9 80.2" stroke="#e5c3ab" stroke-width="0.09" opacity="0.78"/>
                <path d="M38.1 96.6Q38.1 96.9 38.2 97.2 M39.2 94.7Q39.4 94.7 39.7 94.7 M39.3 94Q39.4 93.7 39.7 93.6 M39.7 88.7Q40 88.7 40.4 88.7 M38.3 84Q38.5 84.1 38.7 84 M38.3 84Q38.5 83.9 38.5 83.7" stroke="#cda68c" stroke-width="0.09" opacity="0.62"/>
                <path d="M38.3 96.2Q38.4 96.5 38.7 96.6 M38.7 95.6Q39 95.7 39.2 95.7 M39.2 94.7Q39.5 94.9 39.5 95.1 M39.6 93Q39.7 93.2 40 93.1 M39.7 92.2Q40.1 92.4 40.4 92.2 M39.7 92Q39.9 92.1 40.1 92.1 M39.5 87.5Q39.8 87.5 39.9 87.6 M37.8 83.1Q37.8 82.8 38.1 82.6 M37.3 82.5Q37.5 82.2 37.8 82.1 M36.8 82Q37 81.7 37.3 81.6 M35.3 81Q35.3 80.7 35.1 80.5 M32 80.6Q31.8 80.5 31.8 80.2" stroke="#ddb99f" stroke-width="0.07" opacity="0.45"/>
                <path d="M38.6 95.7Q38.8 96 38.8 96.3 M39 95.1Q39.3 95.2 39.5 95.1 M39.8 89.9Q40 89.7 40.3 89.9 M39.8 88.9Q40 88.6 40.3 88.7 M39 85.8Q39.2 85.6 39.5 85.4 M38.1 83.6Q38.3 83.6 38.6 83.6 M37.8 83.1Q38.1 83.3 38.4 83.1 M36.6 81.8Q36.9 81.6 37.2 81.7" stroke="#ddb99f" stroke-width="0.09" opacity="0.62"/>
                <path d="M38.8 95.4Q39 95.9 39.1 96.3 M39.2 94.7Q39.6 94.8 40.1 94.8 M39.4 93.6Q39.5 93.9 39.7 94.3 M39.8 89.9Q40.1 90.2 40.3 90.4 M39.5 87.5Q39.9 87.8 40.3 88.1 M39.5 87.3Q40 87.3 40.5 87.2 M39.3 86.6Q39.6 86.6 40 86.7 M38.3 84Q38.6 83.9 39 83.9 M38.2 83.8Q38.7 83.8 39.2 83.8 M36 81.4Q36.4 81.1 36.7 80.8 M34.2 80.8Q34.1 80.3 34 79.9 M32.6 80.5Q32.6 80 32.6 79.5 M32.2 80.6Q32 80.3 31.8 80 M31.7 80.6Q31.7 80.3 31.7 79.9" stroke="#cda68c" stroke-width="0.08" opacity="0.32"/>
                <path d="M38.9 95.2Q39 95.4 39.2 95.5 M39.5 93.2Q39.8 93.2 40 93.1 M39.7 92.4Q40 92.5 40.2 92.8 M39.8 90.7Q40 90.5 40.3 90.4 M39.8 90.3Q39.9 90.6 40.3 90.6 M39.1 86Q39.4 85.8 39.6 85.6 M36.8 82Q37.1 81.7 37.4 81.7 M32 80.6Q32.1 80.3 32.3 80" stroke="#cda68c" stroke-width="0.11" opacity="0.45"/>
                <path d="M14.7 81.7Q14.7 82.1 14.8 82.5 M7.8 91.4Q8.2 91.6 8.6 91.7 M7.9 93.1Q8.3 92.8 8.8 92.7 M9.2 96.2Q9.5 96 9.9 96 M27.9 81.7Q28.1 81.9 28.1 82.3 M21.3 80.5Q21.3 81.1 21.3 81.5 M19.6 80.3Q19.9 80.7 20 80.9 M18 80.6Q18.3 80.9 18.5 81.2 M16.4 81.2Q16.2 81.6 16.2 81.8" stroke="#87614b" stroke-width="0.15" opacity="0.3"/>
                <path d="M13.1 82.2Q13.3 82.3 13.6 82.6 M8.1 86.3Q8.5 86.4 8.8 86.5 M8.2 88Q8.7 87.9 9.1 87.9 M7.9 89.7Q8.1 89.7 8.5 89.5" stroke="#7c5844" stroke-width="0.15" opacity="0.3"/>
                <path d="M11.5 82.8Q11.4 83.2 11.4 83.7 M10 83.6Q10 84.2 10.2 84.6 M8.8 84.8Q9.2 84.9 9.5 84.9" stroke="#684736" stroke-width="0.15" opacity="0.3"/>
                <path d="M8.4 94.7Q8.8 94.7 9.2 94.7 M10.3 97.5Q10.7 97.3 11.1 97.3 M11.6 98.6Q12 98.4 12.2 98.1 M29.6 81.2Q29.7 81.4 30 81.9 M26.2 82Q26.4 82.4 26.5 82.8 M24.5 81.7Q24.6 82 24.6 82.4 M22.9 81.1Q22.6 81.4 22.4 81.6" stroke="#9e7760" stroke-width="0.15" opacity="0.3"/>
                <path d="M13 99.6Q13.2 99.4 13.4 99.2 M22.7 102.4Q22.7 102 22.7 101.7 M24.4 102.5Q24.3 102 24 101.8 M29.5 101.9Q29.2 101.6 29.2 101.4 M31.2 101.5Q30.9 101.2 30.5 100.9 M32.8 101Q32.4 100.7 32.2 100.5 M34.3 100.1Q34 99.6 33.7 99.3 M35.7 99.3Q35.3 99 34.9 99" stroke="#ddb79a" stroke-width="0.15" opacity="0.3"/>
                <path d="M14.4 100.5Q14.8 100.1 15.1 99.9 M16 101.1Q16.5 100.8 16.7 100.6 M21 102.3Q21 101.9 21.1 101.3 M27.8 102.2Q27.7 102 27.7 101.6" stroke="#c29b7e" stroke-width="0.15" opacity="0.3"/>
                <path d="M17.7 101.6Q17.6 101.2 17.5 100.7 M19.3 102Q19.4 101.7 19.5 101.4 M26.1 102.4Q26 102 25.9 101.5" stroke="#d3ad90" stroke-width="0.15" opacity="0.3"/>
                <path d="M37 98.1Q36.7 97.8 36.2 97.7 M39 95.4Q38.5 95.1 38.2 95.1 M39.9 90.4Q39.7 90.3 39.4 90.2 M38.3 83.9Q38 83.9 37.5 83.8 M37.4 82.4Q37 82.6 36.5 82.8 M31.2 80.7Q31.1 81.1 31.2 81.5" stroke="#cfa98f" stroke-width="0.15" opacity="0.3"/>
                <path d="M38 96.8Q37.7 96.4 37.5 96 M39.4 93.7Q39 93.6 38.7 93.6 M39.8 92.1Q39.5 92.3 39.3 92.3 M39.8 88.7Q39.3 88.6 38.9 88.6 M39.5 87Q39.3 87.2 38.9 87.5 M39 85.4Q38.8 85.6 38.5 85.9 M36.1 81.3Q35.9 81.8 35.6 82.2 M34.5 80.8Q34.4 81.2 34.3 81.6 M32.9 80.5Q33 80.8 33.3 81.3" stroke="#bd977e" stroke-width="0.15" opacity="0.3"/>
                </g>
                            </g>
                            <g transform="translate(18.39 95.85) rotate(-21)"><ellipse cx=".05" cy=".2" rx="1.71" ry="1.41" fill="#5e3622" opacity=".26" filter="url(#mpct-b06)"/><ellipse cx="0" cy="0" rx="1.38" ry="1.14" fill="url(#mpct-eyeD)"/><ellipse cx="0.36" cy="-0.52" rx="0.72" ry="0.34" fill="#a67d68" opacity=".5" filter="url(#mpct-b04)"/><ellipse cx="0.61" cy="-0.66" rx="0.3" ry="0.18" fill="#c9a18c" opacity=".35" filter="url(#mpct-b04)"/><ellipse cx="-0.33" cy="0.66" rx="1.03" ry="0.43" fill="#2f1812" opacity=".42" filter="url(#mpct-b04)"/></g>
                            <g transform="translate(27.18 95.32) rotate(22)"><ellipse cx=".05" cy=".2" rx="1.69" ry="1.41" fill="#5e3622" opacity=".26" filter="url(#mpct-b06)"/><ellipse cx="0" cy="0" rx="1.36" ry="1.14" fill="url(#mpct-eyeD)"/><ellipse cx="0.35" cy="-0.52" rx="0.71" ry="0.34" fill="#a67d68" opacity=".5" filter="url(#mpct-b04)"/><ellipse cx="0.6" cy="-0.66" rx="0.3" ry="0.18" fill="#c9a18c" opacity=".35" filter="url(#mpct-b04)"/><ellipse cx="-0.33" cy="0.66" rx="1.02" ry="0.43" fill="#2f1812" opacity=".42" filter="url(#mpct-b04)"/></g>
                            <g class="mpct-mouth"><path d="M21 96.03 C20.92 96.39 21.28 96.67 21.68 96.63 C22.02 96.6 22.28 96.23 22.5 95.97 C22.72 96.23 22.98 96.6 23.32 96.63 C23.72 96.67 24.08 96.39 24 96.03" fill="none" stroke="#2e1914" stroke-width="0.68" stroke-linecap="round" stroke-linejoin="round" opacity=".42" transform="translate(0 .12)" filter="url(#mpct-b04)"/><path d="M21 96.03 C20.92 96.39 21.28 96.67 21.68 96.63 C22.02 96.6 22.28 96.23 22.5 95.97 C22.72 96.23 22.98 96.6 23.32 96.63 C23.72 96.67 24.08 96.39 24 96.03" fill="none" stroke="#3f261e" stroke-width="0.54" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 96.03 C20.92 96.39 21.28 96.67 21.68 96.63 C22.02 96.6 22.28 96.23 22.5 95.97 C22.72 96.23 22.98 96.6 23.32 96.63 C23.72 96.67 24.08 96.39 24 96.03" fill="none" stroke="#7a5244" stroke-width="0.17" stroke-linecap="round" opacity=".42" transform="translate(0 -.1)"/></g>
                        </g>
                        <!-- 中间：奶油三花小猫（左上橘、右上灰棕）+ 左侧毛绒尾巴 -->
                        <g class="mpct-cat mpct-mid">
                            <!-- 尾巴：独立毛绒球，在猫身后面 -->
                            <g class="mpct-tail" filter="url(#mpct-furTail)">
                                <path d="M10.08 81.22 C10.1 81.35 10.11 81.49 10.12 81.62 C10.13 81.75 10.14 81.88 10.14 82.02 C10.14 82.15 10.14 82.28 10.14 82.42 C10.13 82.55 10.12 82.68 10.11 82.81 C10.09 82.95 10.07 83.08 10.05 83.21 C10.03 83.34 10 83.47 9.97 83.6 C9.94 83.73 9.9 83.86 9.86 83.98 C9.82 84.11 9.78 84.24 9.73 84.36 C9.68 84.48 9.62 84.6 9.56 84.72 C9.5 84.84 9.44 84.96 9.37 85.07 C9.3 85.19 9.23 85.3 9.15 85.41 C9.08 85.52 8.99 85.62 8.91 85.72 C8.82 85.82 8.73 85.92 8.63 86.01 C8.53 86.1 8.43 86.19 8.33 86.27 C8.22 86.35 8.11 86.43 8 86.5 C7.89 86.56 7.77 86.63 7.65 86.68 C7.53 86.74 7.4 86.79 7.28 86.83 C7.15 86.87 7.02 86.91 6.89 86.93 C6.76 86.96 6.63 86.98 6.5 86.99 C6.37 87 6.23 87 6.1 87 C5.97 86.99 5.83 86.98 5.7 86.96 C5.57 86.94 5.44 86.91 5.31 86.87 C5.18 86.84 5.06 86.79 4.93 86.75 C4.81 86.7 4.69 86.64 4.57 86.58 C4.45 86.52 4.34 86.45 4.23 86.38 C4.12 86.31 4.01 86.23 3.9 86.15 C3.8 86.06 3.7 85.98 3.6 85.89 C3.5 85.79 3.41 85.7 3.32 85.6 C3.23 85.5 3.15 85.4 3.06 85.3 C2.98 85.19 2.91 85.08 2.83 84.97 C2.76 84.86 2.69 84.75 2.62 84.63 C2.56 84.52 2.49 84.4 2.44 84.28 C2.38 84.16 2.32 84.04 2.27 83.92 C2.22 83.79 2.18 83.67 2.13 83.54 C2.09 83.42 2.05 83.29 2.02 83.16 C1.99 83.03 1.95 82.9 1.93 82.77 C1.9 82.64 1.88 82.51 1.86 82.38 C1.84 82.25 1.83 82.11 1.82 81.98 C1.81 81.85 1.8 81.72 1.8 81.58 C1.8 81.45 1.8 81.32 1.8 81.18 C1.81 81.05 1.82 80.92 1.83 80.79 C1.85 80.65 1.87 80.52 1.89 80.39 C1.91 80.26 1.94 80.13 1.97 80 C2 79.87 2.04 79.74 2.08 79.62 C2.12 79.49 2.16 79.36 2.21 79.24 C2.26 79.12 2.32 79 2.38 78.88 C2.44 78.76 2.5 78.64 2.57 78.53 C2.64 78.41 2.71 78.3 2.79 78.19 C2.86 78.08 2.95 77.98 3.03 77.88 C3.12 77.78 3.21 77.68 3.31 77.59 C3.41 77.5 3.51 77.41 3.61 77.33 C3.72 77.25 3.83 77.17 3.94 77.1 C4.05 77.04 4.17 76.97 4.29 76.92 C4.41 76.86 4.54 76.81 4.66 76.77 C4.79 76.73 4.92 76.69 5.05 76.67 C5.18 76.64 5.31 76.62 5.44 76.61 C5.57 76.6 5.71 76.6 5.84 76.6 C5.97 76.61 6.11 76.62 6.24 76.64 C6.37 76.66 6.5 76.69 6.63 76.73 C6.76 76.76 6.88 76.81 7.01 76.85 C7.13 76.9 7.25 76.96 7.37 77.02 C7.49 77.08 7.6 77.15 7.71 77.22 C7.82 77.29 7.93 77.37 8.04 77.45 C8.14 77.54 8.24 77.62 8.34 77.71 C8.44 77.81 8.53 77.9 8.62 78 C8.71 78.1 8.79 78.2 8.88 78.3 C8.96 78.41 9.03 78.52 9.11 78.63 C9.18 78.74 9.25 78.85 9.32 78.97 C9.38 79.08 9.45 79.2 9.5 79.32 C9.56 79.44 9.62 79.56 9.67 79.68 C9.72 79.81 9.76 79.93 9.81 80.06 C9.85 80.18 9.89 80.31 9.92 80.44 C9.95 80.57 9.99 80.7 10.01 80.83 C10.04 80.96 10.06 81.09 10.08 81.22 Z" fill="none" stroke="#d97e3b" stroke-width="1.1" opacity=".17" filter="url(#mpct-b14)"/>
                                <path d="M10.08 81.22 C10.1 81.35 10.11 81.49 10.12 81.62 C10.13 81.75 10.14 81.88 10.14 82.02 C10.14 82.15 10.14 82.28 10.14 82.42 C10.13 82.55 10.12 82.68 10.11 82.81 C10.09 82.95 10.07 83.08 10.05 83.21 C10.03 83.34 10 83.47 9.97 83.6 C9.94 83.73 9.9 83.86 9.86 83.98 C9.82 84.11 9.78 84.24 9.73 84.36 C9.68 84.48 9.62 84.6 9.56 84.72 C9.5 84.84 9.44 84.96 9.37 85.07 C9.3 85.19 9.23 85.3 9.15 85.41 C9.08 85.52 8.99 85.62 8.91 85.72 C8.82 85.82 8.73 85.92 8.63 86.01 C8.53 86.1 8.43 86.19 8.33 86.27 C8.22 86.35 8.11 86.43 8 86.5 C7.89 86.56 7.77 86.63 7.65 86.68 C7.53 86.74 7.4 86.79 7.28 86.83 C7.15 86.87 7.02 86.91 6.89 86.93 C6.76 86.96 6.63 86.98 6.5 86.99 C6.37 87 6.23 87 6.1 87 C5.97 86.99 5.83 86.98 5.7 86.96 C5.57 86.94 5.44 86.91 5.31 86.87 C5.18 86.84 5.06 86.79 4.93 86.75 C4.81 86.7 4.69 86.64 4.57 86.58 C4.45 86.52 4.34 86.45 4.23 86.38 C4.12 86.31 4.01 86.23 3.9 86.15 C3.8 86.06 3.7 85.98 3.6 85.89 C3.5 85.79 3.41 85.7 3.32 85.6 C3.23 85.5 3.15 85.4 3.06 85.3 C2.98 85.19 2.91 85.08 2.83 84.97 C2.76 84.86 2.69 84.75 2.62 84.63 C2.56 84.52 2.49 84.4 2.44 84.28 C2.38 84.16 2.32 84.04 2.27 83.92 C2.22 83.79 2.18 83.67 2.13 83.54 C2.09 83.42 2.05 83.29 2.02 83.16 C1.99 83.03 1.95 82.9 1.93 82.77 C1.9 82.64 1.88 82.51 1.86 82.38 C1.84 82.25 1.83 82.11 1.82 81.98 C1.81 81.85 1.8 81.72 1.8 81.58 C1.8 81.45 1.8 81.32 1.8 81.18 C1.81 81.05 1.82 80.92 1.83 80.79 C1.85 80.65 1.87 80.52 1.89 80.39 C1.91 80.26 1.94 80.13 1.97 80 C2 79.87 2.04 79.74 2.08 79.62 C2.12 79.49 2.16 79.36 2.21 79.24 C2.26 79.12 2.32 79 2.38 78.88 C2.44 78.76 2.5 78.64 2.57 78.53 C2.64 78.41 2.71 78.3 2.79 78.19 C2.86 78.08 2.95 77.98 3.03 77.88 C3.12 77.78 3.21 77.68 3.31 77.59 C3.41 77.5 3.51 77.41 3.61 77.33 C3.72 77.25 3.83 77.17 3.94 77.1 C4.05 77.04 4.17 76.97 4.29 76.92 C4.41 76.86 4.54 76.81 4.66 76.77 C4.79 76.73 4.92 76.69 5.05 76.67 C5.18 76.64 5.31 76.62 5.44 76.61 C5.57 76.6 5.71 76.6 5.84 76.6 C5.97 76.61 6.11 76.62 6.24 76.64 C6.37 76.66 6.5 76.69 6.63 76.73 C6.76 76.76 6.88 76.81 7.01 76.85 C7.13 76.9 7.25 76.96 7.37 77.02 C7.49 77.08 7.6 77.15 7.71 77.22 C7.82 77.29 7.93 77.37 8.04 77.45 C8.14 77.54 8.24 77.62 8.34 77.71 C8.44 77.81 8.53 77.9 8.62 78 C8.71 78.1 8.79 78.2 8.88 78.3 C8.96 78.41 9.03 78.52 9.11 78.63 C9.18 78.74 9.25 78.85 9.32 78.97 C9.38 79.08 9.45 79.2 9.5 79.32 C9.56 79.44 9.62 79.56 9.67 79.68 C9.72 79.81 9.76 79.93 9.81 80.06 C9.85 80.18 9.89 80.31 9.92 80.44 C9.95 80.57 9.99 80.7 10.01 80.83 C10.04 80.96 10.06 81.09 10.08 81.22 Z" fill="none" stroke="#d97e3b" stroke-width=".5" opacity=".32" filter="url(#mpct-b04)"/>
                                <g clip-path="url(#mpct-clipTailMid)">
                                    <path d="M10.08 81.22 C10.1 81.35 10.11 81.49 10.12 81.62 C10.13 81.75 10.14 81.88 10.14 82.02 C10.14 82.15 10.14 82.28 10.14 82.42 C10.13 82.55 10.12 82.68 10.11 82.81 C10.09 82.95 10.07 83.08 10.05 83.21 C10.03 83.34 10 83.47 9.97 83.6 C9.94 83.73 9.9 83.86 9.86 83.98 C9.82 84.11 9.78 84.24 9.73 84.36 C9.68 84.48 9.62 84.6 9.56 84.72 C9.5 84.84 9.44 84.96 9.37 85.07 C9.3 85.19 9.23 85.3 9.15 85.41 C9.08 85.52 8.99 85.62 8.91 85.72 C8.82 85.82 8.73 85.92 8.63 86.01 C8.53 86.1 8.43 86.19 8.33 86.27 C8.22 86.35 8.11 86.43 8 86.5 C7.89 86.56 7.77 86.63 7.65 86.68 C7.53 86.74 7.4 86.79 7.28 86.83 C7.15 86.87 7.02 86.91 6.89 86.93 C6.76 86.96 6.63 86.98 6.5 86.99 C6.37 87 6.23 87 6.1 87 C5.97 86.99 5.83 86.98 5.7 86.96 C5.57 86.94 5.44 86.91 5.31 86.87 C5.18 86.84 5.06 86.79 4.93 86.75 C4.81 86.7 4.69 86.64 4.57 86.58 C4.45 86.52 4.34 86.45 4.23 86.38 C4.12 86.31 4.01 86.23 3.9 86.15 C3.8 86.06 3.7 85.98 3.6 85.89 C3.5 85.79 3.41 85.7 3.32 85.6 C3.23 85.5 3.15 85.4 3.06 85.3 C2.98 85.19 2.91 85.08 2.83 84.97 C2.76 84.86 2.69 84.75 2.62 84.63 C2.56 84.52 2.49 84.4 2.44 84.28 C2.38 84.16 2.32 84.04 2.27 83.92 C2.22 83.79 2.18 83.67 2.13 83.54 C2.09 83.42 2.05 83.29 2.02 83.16 C1.99 83.03 1.95 82.9 1.93 82.77 C1.9 82.64 1.88 82.51 1.86 82.38 C1.84 82.25 1.83 82.11 1.82 81.98 C1.81 81.85 1.8 81.72 1.8 81.58 C1.8 81.45 1.8 81.32 1.8 81.18 C1.81 81.05 1.82 80.92 1.83 80.79 C1.85 80.65 1.87 80.52 1.89 80.39 C1.91 80.26 1.94 80.13 1.97 80 C2 79.87 2.04 79.74 2.08 79.62 C2.12 79.49 2.16 79.36 2.21 79.24 C2.26 79.12 2.32 79 2.38 78.88 C2.44 78.76 2.5 78.64 2.57 78.53 C2.64 78.41 2.71 78.3 2.79 78.19 C2.86 78.08 2.95 77.98 3.03 77.88 C3.12 77.78 3.21 77.68 3.31 77.59 C3.41 77.5 3.51 77.41 3.61 77.33 C3.72 77.25 3.83 77.17 3.94 77.1 C4.05 77.04 4.17 76.97 4.29 76.92 C4.41 76.86 4.54 76.81 4.66 76.77 C4.79 76.73 4.92 76.69 5.05 76.67 C5.18 76.64 5.31 76.62 5.44 76.61 C5.57 76.6 5.71 76.6 5.84 76.6 C5.97 76.61 6.11 76.62 6.24 76.64 C6.37 76.66 6.5 76.69 6.63 76.73 C6.76 76.76 6.88 76.81 7.01 76.85 C7.13 76.9 7.25 76.96 7.37 77.02 C7.49 77.08 7.6 77.15 7.71 77.22 C7.82 77.29 7.93 77.37 8.04 77.45 C8.14 77.54 8.24 77.62 8.34 77.71 C8.44 77.81 8.53 77.9 8.62 78 C8.71 78.1 8.79 78.2 8.88 78.3 C8.96 78.41 9.03 78.52 9.11 78.63 C9.18 78.74 9.25 78.85 9.32 78.97 C9.38 79.08 9.45 79.2 9.5 79.32 C9.56 79.44 9.62 79.56 9.67 79.68 C9.72 79.81 9.76 79.93 9.81 80.06 C9.85 80.18 9.89 80.31 9.92 80.44 C9.95 80.57 9.99 80.7 10.01 80.83 C10.04 80.96 10.06 81.09 10.08 81.22 Z" fill="url(#mpct-tailMid)"/>
                                    <ellipse cx="5.17" cy="79.59" rx="2.39" ry="2.12" fill="#f0a25c" opacity="0.32" filter="url(#mpct-b20)"/>
                                    <ellipse cx="4.2" cy="85.51" rx="2.48" ry="1.94" fill="#f4cfa2" opacity="0.5" filter="url(#mpct-b20)"/>
                                    <ellipse cx="8" cy="83.43" rx="1.5" ry="3.71" transform="rotate(-8 8 83.43)" fill="#b9641f" opacity="0.4" filter="url(#mpct-b20)"/>
                                    <ellipse cx="2.34" cy="81.8" rx="1.15" ry="3.18" fill="#c96f2a" opacity="0.2" filter="url(#mpct-b20)"/>
                                    <g fill="none" stroke-linecap="round">
                <path d="M5.2 80.8Q5 80.1 4.9 79.4 M4.8 85.7Q4.7 86.4 4.8 87.1 M2.2 83.6Q1.8 83.7 1.5 84 M2.8 79.7Q2.3 79.3 2 78.7 M5.5 78.7Q5.2 78.3 5 77.8 M8.9 80.7Q9.5 80.2 10 79.7 M7.6 77.8Q7.7 77.3 7.9 76.7 M9.1 79Q9.5 78.5 10.1 78.1 M3.1 81.7Q2.7 81.4 2.2 81.5 M3.1 78.2Q2.4 77.9 1.6 77.6 M3.8 84.3Q3.1 84.6 2.4 85.1 M4.3 81.5Q3.7 81.3 3.2 80.9" stroke="#bd6a25" stroke-width="0.08" opacity="0.13"/>
                <path d="M4 84.9Q3.9 85.5 3.7 86.1 M6 83.1Q6 83.5 5.8 83.8 M9.4 82.2Q9.9 82.3 10.4 82.2 M8 80.8Q8.4 80 9 79.6 M9 79.5Q9.5 79.4 9.8 79.1 M7.2 82.3Q7.6 82.5 8.1 82.5 M2.4 79.4Q2.1 79.2 1.8 79.1 M3 79.2Q2.5 79 2.1 78.7 M3.2 78.2Q2.7 77.7 2 77.5" stroke="#c8762f" stroke-width="0.11" opacity="0.13"/>
                <path d="M9.4 82.7Q10.1 82.6 10.7 82.8 M5.6 77.2Q5.8 76.5 5.9 75.8 M7.2 77Q7.4 76.3 7.8 75.7 M6.7 79.1Q7 78.7 7.4 78.4 M4.1 85.8Q3.9 86.5 3.3 87 M4.4 83.7Q4 83.7 3.8 84 M6.2 78.4Q6.4 77.6 6.5 76.9 M2.9 81.6Q2.5 81.7 2.1 81.4 M5 82.4Q4.7 82.8 4.4 83.1 M6.9 78.7Q7.4 78.3 7.7 77.9 M4.3 84.9Q4.2 85.7 4 86.4 M6.1 79.4Q6.4 79.1 6.4 78.8 M4.3 77.2Q4 76.5 4 75.7 M3.1 82.5Q2.6 82.7 2 82.6 M4 85.1Q4 85.9 3.8 86.6" stroke="#ea964c" stroke-width="0.08" opacity="0.13"/>
                <path d="M2.8 78.7Q2.7 77.9 2.2 77.3 M5.6 83.6Q5.5 84 5.2 84.2 M6.4 85.9Q6.5 86.4 6.3 86.9 M5.6 84.9Q5.4 85.2 5.3 85.7 M8.4 80.7Q9 80.5 9.6 80.1 M4.8 77.8Q4.6 77.4 4.5 77 M5.4 79.1Q5.2 78.6 4.7 78.3 M8.2 77.8Q8.2 77.2 8.4 76.6 M8.4 86.1Q8.4 86.6 8.6 87.1" stroke="#f4aa64" stroke-width="0.08" opacity="0.18"/>
                <path d="M7.3 83.8Q7.5 84.3 7.4 84.9 M8.5 85.2Q8.9 85.9 9 86.7 M6.8 78.7Q6.8 78 6.7 77.4 M4.9 78.6Q4.8 78.1 4.6 77.7 M9.1 84.7Q9.4 85.2 9.9 85.5 M8.8 84.3Q9.3 84.7 9.9 84.6 M7 82.4Q7.5 82.7 8.1 82.6 M4.1 81.2Q3.6 80.6 2.9 80.3 M6.7 86.2Q6.4 86.8 6.4 87.4 M8.8 85.7Q9 86.2 9.3 86.8" stroke="#bd6a25" stroke-width="0.08" opacity="0.09"/>
                <path d="M8.4 84.5Q8.9 84.9 9.5 85 M7.9 77.5Q8 76.8 7.9 76.1 M4.6 82.6Q4 82.4 3.4 82.6 M9.1 81.3Q9.5 81.2 9.9 81.5 M4.5 82.8Q4 83.2 3.4 83.3 M6.6 82.8Q6.7 83.5 6.9 84.3 M8.3 84.1Q8.6 84.5 9.1 84.7 M2.9 78.4Q2.3 78.3 1.8 77.9 M8.2 82.4Q8.9 82.2 9.7 82.4 M3.4 78.3Q3.2 78 3.2 77.6 M2.5 82.5Q1.8 82.4 1.1 82.1 M3.9 85.9Q3.7 86.3 3.6 86.7 M8.7 81.9Q9.3 81.7 10 81.7" stroke="#c8762f" stroke-width="0.08" opacity="0.13"/>
                <path d="M5.6 77.9Q5.5 77.5 5.2 77.2 M3.7 80.1Q3.5 79.7 3.4 79.4 M9.1 83.8Q9.5 84.2 9.8 84.5 M8.2 81.6Q8.6 81.8 9.1 81.8 M3.7 78.6Q3.5 78.1 3.1 77.7 M3.6 84.6Q3.3 85.1 3.4 85.6 M8 80.6Q8.2 80.2 8.6 80.1 M3.4 83.8Q3 84 2.6 84.1 M6.2 80.1Q6.1 79.6 6.4 79 M5.2 86.7Q5.2 87.4 5.1 88.2 M7 78.6Q7 77.9 7.3 77.3 M6.8 83.7Q6.9 84.4 7.3 84.8 M9.8 80.9Q10.4 81 11.1 80.9 M8.7 78.9Q8.8 78.3 9 77.8 M5.9 80.5Q5.7 80.1 5.8 79.6 M5.5 78.8Q5.4 78.2 5.1 77.6" stroke="#f4aa64" stroke-width="0.11" opacity="0.18"/>
                <path d="M6.5 80.8Q7 80.4 7.5 80 M3.1 78.4Q2.8 77.9 2.4 77.6 M9.6 83Q10 83.2 10.1 83.6 M4.8 85.9Q4.8 86.2 4.6 86.6 M5.1 81.4Q4.6 81.1 4.3 80.6 M4.4 86Q4 86.7 3.4 87.1 M2.3 79.6Q1.9 79.4 1.6 79.1 M5.5 80Q5.3 79.3 5.5 78.5 M4.4 78.8Q4.3 78 4.3 77.3 M8 82.4Q8.4 82.3 8.8 82.4 M4 84.4Q3.3 84.5 2.7 84.8 M9.1 82Q9.7 82.5 10.5 82.6 M1.9 80.5Q1.6 80.4 1.2 80.3 M2.9 81.8Q2.4 81.9 1.9 82" stroke="#ea964c" stroke-width="0.08" opacity="0.18"/>
                <path d="M9.4 79.6Q10.1 79.5 10.8 79.2 M8.1 80.3Q8.6 80.4 9.1 80.1 M7.9 86.2Q7.9 86.7 8.1 87.2 M4 80.1Q3.6 79.9 3.3 79.6 M5.7 83.3Q5.8 84.1 5.7 84.8 M8.7 78.2Q9.3 78 9.7 77.6 M5.5 85.5Q5.8 85.9 5.9 86.4 M4 77.3Q3.7 76.6 3.6 75.9 M2.3 82.5Q1.6 82.8 1 83.2 M8.4 81.1Q8.9 80.6 9.5 80.3 M5.3 79.2Q5 78.7 4.8 78.2 M7.2 80.1Q7.7 80 7.9 79.6 M3.3 81.4Q2.6 81.3 2.1 81.7 M7.2 80.5Q7.3 79.9 7.6 79.4" stroke="#bd6a25" stroke-width="0.11" opacity="0.13"/>
                <path d="M8.4 86Q8.6 86.4 9 86.7 M5.8 84Q5.6 84.7 5.3 85.4 M5.5 83.7Q5.4 84.1 5.7 84.5 M5 85.3Q4.7 85.5 4.5 85.8 M3.7 85.6Q3.5 86 3.5 86.3 M3.5 80Q3.1 79.4 2.5 79.1 M3.9 85.3Q3.5 86 3 86.6 M4.1 81.7Q3.4 81.4 2.8 80.9 M9.3 81.9Q9.8 82.2 10.4 82 M9.5 80.6Q9.8 80.6 10.2 80.5 M4.9 84.7Q4.9 85.1 4.9 85.5 M7 83.4Q7.5 83.9 8.1 84.1 M9.3 84.9Q9.7 85.5 10.2 85.9 M3 83.9Q2.9 84.4 2.4 84.7" stroke="#c8762f" stroke-width="0.08" opacity="0.09"/>
                <path d="M2.4 79.4Q1.8 79.2 1.2 78.9 M7 78.3Q7.5 77.8 8 77.2 M7.1 85.3Q7.2 85.9 7.6 86.3 M5.1 84Q5.3 84.7 5 85.4 M2 80.1Q1.5 79.8 1.4 79.2" stroke="#f4aa64" stroke-width="0.11" opacity="0.13"/>
                <path d="M5 80.6Q4.9 80.2 4.7 79.8 M9.2 85.2Q9.7 85.6 9.9 86.2 M2.5 83.9Q1.8 84.2 1.3 84.7 M5.8 78.5Q6.1 77.9 6.3 77.2 M5.5 86.2Q5.3 86.5 5.4 86.9 M2.8 78.2Q2.7 77.9 2.4 77.7 M7 83.7Q7.5 84 7.8 84.6 M2.5 84Q1.8 84.2 1.1 84.3 M8.3 84.6Q8.9 84.7 9.4 85.1 M6.4 85.8Q6.2 86.1 6.5 86.5 M5.4 85.1Q5.1 85.5 4.9 86.1 M9.3 83Q9.8 83 10.1 83.3 M7 79.2Q7.3 78.9 7.6 78.5 M7.1 86.5Q7.6 86.9 7.8 87.5 M9.2 78.8Q9.5 78.5 10 78.6" stroke="#ea964c" stroke-width="0.11" opacity="0.13"/>
                <path d="M5.7 82.6Q5.9 83.1 5.7 83.6 M9.7 83.7Q10.4 84 11.1 84.3 M6.2 84.7Q6.6 85.2 6.7 85.8 M4.6 79.3Q4.5 78.7 4.2 78.3 M7.5 77.6Q7.5 77.1 7.7 76.7 M3.6 83Q3 83 2.4 83.3 M4 83.3Q3.6 83.6 3.1 83.5 M3.8 79.9Q3.5 79.3 3 78.9 M5.2 83.2Q4.8 83.6 4.8 84.1 M5 83Q4.4 83.5 4.3 84.3" stroke="#bd6a25" stroke-width="0.11" opacity="0.09"/>
                <path d="M5.5 77.5Q5.3 77 5 76.4 M7.7 82.8Q7.9 83.1 8.3 83.1 M3 81.4Q2.4 81.1 1.7 81.1 M8.4 78.1Q8.6 77.7 8.7 77.3 M6.1 80.7Q6.2 80.1 6.7 79.7 M9 83.2Q9.6 83.3 10.2 83.3 M4.8 82.7Q4.3 82.9 3.9 83.1 M9.8 80.7Q10.3 80.6 10.8 80.6 M4.2 79.4Q3.8 78.9 3.2 78.6 M9 84.7Q9.2 84.9 9.5 85.2 M8.4 81.8Q9.1 81.9 9.7 81.9 M9 82.5Q9.7 82.7 10.2 83.3 M9.1 84.3Q9.7 84.4 10.4 84.4" stroke="#c8762f" stroke-width="0.11" opacity="0.09"/>
                <path d="M7.1 77.4Q7.5 76.7 8.1 76.3 M7.9 80Q8.4 79.5 8.8 78.9 M9.6 80.3Q10 80.1 10.5 79.9 M6.8 81.4Q7.5 81.1 8.1 80.9 M4.7 78.7Q4.1 78.2 3.6 77.6 M3.7 83.7Q3.3 84.3 2.8 84.9 M6.4 82.6Q6.3 83.3 6.5 83.9 M3.9 80.4Q3.5 79.8 2.8 79.5 M9.6 82.7Q10.1 82.7 10.6 82.7 M5.6 81.2Q5.3 80.7 5.4 80.2 M2.3 83.7Q2 84 1.6 84 M9.9 81Q10.2 80.7 10.6 80.6" stroke="#f4aa64" stroke-width="0.08" opacity="0.13"/>
                <path d="M5.3 84.4Q5.5 85 5.6 85.6 M5 84.3Q4.9 84.8 4.9 85.2 M6.7 80.6Q7.1 80.3 7.4 79.8 M3.1 85Q2.6 85.5 1.9 85.8 M8.7 84.9Q8.9 85.3 9.1 85.7 M6 78Q6.4 77.7 6.4 77.3 M5.7 77.4Q6 76.7 6.2 76 M6.6 79.2Q6.6 78.8 6.4 78.4 M4.8 78.1Q4.8 77.4 4.3 76.9" stroke="#ea964c" stroke-width="0.11" opacity="0.18"/>
                </g>
                                    <rect x="1.8" y="76.6" width="8.34" height="10.4" filter="url(#mpct-grain)" opacity=".18"/>
                                    <rect x="1.8" y="76.6" width="8.34" height="10.4" filter="url(#mpct-grainL)" opacity=".16"/>
                                </g>
                                <g fill="none" stroke-linecap="round">
                <path d="M9.9 81.2Q10.1 81.1 10.3 80.8 M10 81.8Q10.2 81.9 10.4 81.7 M9.6 84.3Q9.8 84.3 10.1 84.4 M9 85.3Q9.2 85.5 9.4 85.8 M7 86.7Q7 87 7.2 87.1 M5 86.6Q5.1 86.8 5 87.1 M3.3 85.3Q3 85.3 2.7 85.6 M2.8 84.6Q2.4 84.6 2.2 84.8 M2.3 79.5Q2.2 79.3 2 79.1 M2.8 78.4Q2.5 78.4 2.3 78.2 M6 76.8Q5.8 76.6 5.8 76.2 M7.1 77.1Q7.1 76.8 7.1 76.5 M9.8 80.5Q10 80.6 10.2 80.4" stroke="#c96f30" stroke-width="0.11" opacity="0.78"/>
                <path d="M9.9 81.2Q10.2 81 10.6 80.7 M10 81.8Q10.4 81.5 10.8 81.2 M9.9 82.8Q10.3 82.6 10.7 82.4 M2.4 83.7Q1.9 83.7 1.5 83.7 M2 82Q1.6 81.6 1.2 81.3 M2 82Q1.5 81.7 1 81.5 M2 80.4Q1.6 80.5 1.2 80.6 M6 76.8Q6 76.4 5.9 76 M6.4 76.8Q6.3 76.5 6.3 76.2 M9.1 78.9Q9.6 78.7 10.1 78.4" stroke="#c96f30" stroke-width="0.08" opacity="0.32"/>
                <path d="M9.9 81.2Q10.2 81.2 10.4 81 M9.9 83.2Q10.2 83.3 10.5 83.3 M9.8 83.6Q10 83.7 10.2 83.6 M9.8 83.7Q10.1 83.9 10.3 84.1 M8.4 86Q8.6 86.3 8.9 86.3 M6.3 86.8Q6.6 86.9 6.6 87.2 M5.2 86.7Q5.1 87 4.8 87 M2.9 84.7Q2.8 85 2.5 85.1 M2.1 82.7Q1.8 82.8 1.5 82.7 M2.7 78.6Q2.5 78.7 2.3 78.5 M4 77.2Q4.2 77 4 76.7 M6 76.8Q6.1 76.6 6.1 76.4 M6.9 77Q6.7 76.8 6.9 76.6 M7.6 77.4Q7.9 77.2 8.1 77.1" stroke="#c96f30" stroke-width="0.07" opacity="0.78"/>
                <path d="M9.9 81.2Q10.1 81 10.4 81.2 M10 82.2Q10.2 82.3 10.4 82.2 M9.9 82.8Q10.2 82.8 10.3 83 M9.7 83.9Q10 83.8 10.4 83.9 M8.4 86Q8.6 86.2 8.9 86.1 M8.2 86.1Q8.4 86.5 8.3 86.7 M5.7 86.8Q5.7 87.1 5.5 87.2 M4.3 86.2Q4.1 86.4 4.1 86.7 M4.2 86.1Q3.9 86.2 3.7 86.4 M3.9 85.9Q3.6 86.2 3.7 86.5 M3 84.9Q2.7 85 2.6 85.2 M2.2 83.3Q2 83.3 1.8 83.2 M2.1 82.9Q1.9 83 1.6 83.2 M2.1 82.7Q2 83 1.7 83.1 M3.4 77.7Q3.1 77.7 3 77.4 M3.7 77.5Q3.8 77.3 3.6 77.1 M3.9 77.3Q3.7 77.1 3.6 76.9 M4.2 77.2Q4.1 76.9 4.2 76.7 M5.5 76.8Q5.6 76.5 5.5 76.2 M8.9 78.6Q9.2 78.5 9.2 78.2 M9.8 80.7Q10.1 80.7 10.3 80.5 M9.9 81.1Q10.2 81.1 10.3 80.8 M9.9 81.1Q10.1 80.9 10.3 80.7" stroke="#d97e3b" stroke-width="0.09" opacity="0.78"/>
                <path d="M9.9 81.4Q10.1 81.7 10.5 81.6 M10 82Q10.2 82 10.4 82 M10 82.4Q10.3 82.6 10.6 82.6 M9.9 82.8Q10.1 82.9 10.4 82.9 M9.9 83Q10.1 83.2 10.3 83.4 M9.6 84.3Q9.7 84.6 10 84.5 M7.6 86.5Q7.7 86.7 7.8 86.9 M6.5 86.8Q6.6 87.2 6.3 87.2 M6.5 86.8Q6.5 87.2 6.2 87.3 M4.3 86.2Q4.3 86.5 4.3 86.8 M4 86Q3.7 86 3.6 86.3 M2.6 84.2Q2.5 84.5 2.3 84.7 M2 82.2Q1.8 81.9 1.4 81.9 M2.6 78.8Q2.3 78.7 2.1 78.5 M4.5 77Q4.4 76.8 4.4 76.5 M6.8 76.9Q6.6 76.6 6.9 76.3 M6.9 77Q7.1 76.7 6.9 76.6 M9.4 79.4Q9.6 79.4 9.9 79.2" stroke="#e6914a" stroke-width="0.07" opacity="0.78"/>
                <path d="M9.9 81.4Q10.1 81.5 10.3 81.5 M9.9 83.4Q10.2 83.4 10.2 83.7 M7.9 86.4Q7.8 86.6 8.1 86.7 M7.7 86.4Q7.9 86.8 7.7 87 M4.8 86.5Q4.7 86.8 4.9 87.1 M4.6 86.4Q4.5 86.6 4.4 86.8 M2.7 84.4Q2.6 84.6 2.3 84.7 M2.1 82.5Q1.7 82.6 1.4 82.6 M3 78.1Q2.9 77.9 2.7 77.7 M4.5 77Q4.8 76.8 4.7 76.4 M7.1 77.1Q7.4 76.9 7.5 76.6 M7.8 77.5Q8 77.3 7.9 77.1" stroke="#e6914a" stroke-width="0.11" opacity="0.45"/>
                <path d="M9.9 81.4Q10.2 81.4 10.4 81.5 M10 81.6Q10.2 81.8 10.4 81.7 M9.6 84.1Q9.9 84 10.2 83.9 M9.3 84.8Q9.7 85 9.7 85.3 M9 85.3Q8.9 85.6 9.2 85.7 M7.6 86.5Q7.8 86.8 7.7 87.2 M4.5 86.3Q4.3 86.5 4.2 86.7 M3.2 85.2Q3 85.2 2.7 85.3 M2.2 83.1Q1.8 83.1 1.6 82.9 M2.2 79.7Q1.9 79.6 1.9 79.4 M3 78.1Q2.9 77.9 2.7 77.7 M3.3 77.8Q3 77.7 3 77.4 M3.6 77.6Q3.4 77.4 3.2 77.2 M6.6 76.9Q6.8 76.8 6.8 76.5 M9.4 79.6Q9.7 79.5 10 79.5 M9.9 80.9Q10 80.6 10.4 80.5" stroke="#e6914a" stroke-width="0.09" opacity="0.62"/>
                <path d="M10 81.6Q10.3 81.8 10.5 81.6 M9.9 83.2Q10.2 83.2 10.4 82.9 M8.9 85.5Q9.1 85.5 9.2 85.7 M5.9 86.8Q6.1 87 6.2 87.4 M5.7 86.8Q5.7 87 5.7 87.2 M2 82Q1.7 81.9 1.6 81.7 M2.2 79.7Q2.1 79.4 1.9 79.3 M2.4 79.1Q2.2 78.9 2 78.9 M4.7 76.9Q4.6 76.7 4.5 76.4" stroke="#c96f30" stroke-width="0.07" opacity="0.62"/>
                <path d="M10 81.6Q10.2 81.6 10.3 81.4 M9.9 83.2Q10 83.4 10.3 83.5 M2.5 84Q2.2 84.2 2 84 M2.4 83.7Q2.1 83.9 1.7 83.8 M2.3 83.5Q2 83.4 1.8 83.6 M2.3 83.5Q2 83.7 1.9 83.9 M2.4 79.3Q2.1 79.1 1.7 79.1 M4.2 77.2Q4 76.9 4.1 76.6 M6.4 76.8Q6.3 76.6 6.3 76.3 M8.1 77.7Q8 77.5 8.3 77.4" stroke="#c96f30" stroke-width="0.07" opacity="0.45"/>
                <path d="M10 81.8Q10.2 81.9 10.4 81.7 M6.1 86.8Q5.9 87 6 87.4 M2.6 84.2Q2.5 84.4 2.3 84.5 M2.4 83.7Q2.1 83.8 1.8 83.7 M2 81.6Q1.7 81.7 1.6 81.5 M2 80.6Q1.9 80.4 1.7 80.2 M3 78.1Q2.9 77.9 2.8 77.6 M3.3 77.8Q3.3 77.5 2.9 77.5 M4.4 77.1Q4.2 76.8 4.2 76.5 M5.1 76.8Q5.1 76.5 4.9 76.6 M5.8 76.8Q6 76.5 5.9 76.3 M7.3 77.2Q7.5 76.8 7.4 76.5 M9 78.7Q9.1 78.4 9.4 78.5" stroke="#eb9c56" stroke-width="0.11" opacity="0.78"/>
                <path d="M10 81.8Q10 82.1 10.4 82 M10 82Q10.1 81.9 10.3 81.9 M9.8 83.6Q10.2 83.6 10.4 83.8 M8.1 86.3Q8.1 86.6 8.4 86.8 M5.9 86.8Q5.9 87.2 6.1 87.5 M2.1 82.5Q1.8 82.6 1.8 82.8 M2 81.6Q1.6 81.6 1.4 81.7 M5.6 76.8Q5.4 76.7 5.3 76.4 M8.1 77.7Q8 77.5 8.2 77.3 M8.7 78.4Q8.8 78.2 8.9 78 M9.2 79Q9.5 78.9 9.7 78.7 M9.7 80.3Q10 80.2 10.2 80.4 M9.9 80.9Q10.1 80.8 10.3 80.8" stroke="#d97e3b" stroke-width="0.09" opacity="0.62"/>
                <path d="M10 82Q10.4 81.8 10.8 81.5 M9.9 83Q10.3 82.9 10.7 82.8 M6.3 86.8Q6.1 87.2 5.8 87.7 M4.3 86.2Q4.2 86.7 4 87.1 M3.4 85.5Q3.3 86 3.3 86.5 M2.3 83.5Q1.9 83.6 1.6 83.7 M2.1 82.7Q1.7 82.8 1.3 82.9 M2.1 82.5Q1.8 82.8 1.5 83.1 M2.2 79.7Q1.8 79.6 1.3 79.6 M2.7 78.6Q2.2 78.7 1.7 78.7 M3.7 77.5Q3.5 76.9 3.3 76.4 M4.2 77.2Q4.2 76.6 4.3 76.1 M8.6 78.3Q8.6 77.8 8.6 77.4 M9 78.7Q9.4 78.6 9.8 78.4 M9.1 78.9Q9.5 78.8 9.9 78.6 M9.8 80.7Q10.2 80.6 10.6 80.4 M9.9 80.9Q10.3 81 10.7 81.1" stroke="#d97e3b" stroke-width="0.08" opacity="0.32"/>
                <path d="M10 82Q10.3 81.8 10.6 82 M10 82.4Q10.2 82.1 10.5 82.2 M7.6 86.5Q7.7 86.7 7.9 86.8 M7.4 86.6Q7.5 86.9 7.7 87.2 M5.9 86.8Q5.9 87 5.8 87.2 M2.5 78.9Q2.3 78.9 2.1 78.8 M3.4 77.7Q3.5 77.4 3.2 77.3 M5.8 76.8Q6 76.6 6 76.3 M6.2 76.8Q6.2 76.6 6.4 76.4 M7.5 77.3Q7.3 77 7.4 76.6 M9 78.7Q9.2 78.7 9.4 78.6 M9.2 79Q9.4 79.1 9.6 79.1" stroke="#d97e3b" stroke-width="0.07" opacity="0.78"/>
                <path d="M10 82.2Q10.2 82.2 10.3 82 M8.9 85.5Q9.1 85.6 9.2 85.7 M7.9 86.4Q8.1 86.6 8.2 86.8 M7 86.7Q7 87 7.3 87.2 M6.7 86.8Q7 86.9 7 87.2 M4 86Q3.8 86.1 3.7 86.2 M2.2 83.3Q1.9 83.4 1.9 83.7 M2 82.2Q1.6 82.1 1.4 82.3 M2.1 80.2Q1.8 80.2 1.5 80.3 M3.7 77.5Q3.5 77.3 3.5 77.1 M7.9 77.6Q8.2 77.4 8.4 77.3" stroke="#eb9c56" stroke-width="0.11" opacity="0.45"/>
                <path d="M10 82.2Q10.2 82 10.5 82 M8.1 86.3Q8.3 86.6 8.6 86.5 M3.6 85.6Q3.6 85.9 3.3 85.9 M2.5 84Q2.3 83.9 1.9 84 M2.9 78.3Q2.7 78.1 2.5 78.3 M3.6 77.6Q3.4 77.4 3.1 77.3 M5.5 76.8Q5.6 76.6 5.4 76.4 M8.1 77.7Q8.3 77.5 8.5 77.4 M9.3 79.2Q9.6 79.2 9.9 79.3" stroke="#eb9c56" stroke-width="0.09" opacity="0.62"/>
                <path d="M10 82.4Q10.3 82.5 10.5 82.4 M8.4 86Q8.7 86 8.9 86.4 M8.2 86.1Q8.5 86.5 8.3 86.8 M5.7 86.8Q5.4 86.8 5.4 87.2 M2.1 80.2Q1.8 80 1.6 79.9 M2.3 79.5Q2 79.3 2 79 M2.7 78.6Q2.4 78.4 2.2 78.5 M3.9 77.3Q3.6 77 3.7 76.7 M8.4 78Q8.5 78.1 8.7 77.9 M8.7 78.4Q8.9 78.3 9.1 78.2 M9 78.7Q9 78.5 9.2 78.3" stroke="#d97e3b" stroke-width="0.09" opacity="0.45"/>
                <path d="M10 82.6Q10.3 82.5 10.5 82.7 M9.9 82.8Q10.2 82.9 10.3 82.7 M6.9 86.8Q6.9 87 7 87.1 M4.5 86.3Q4.5 86.7 4.4 87 M3.4 85.5Q3.4 85.7 3.3 85.9 M2.2 83.1Q1.8 83.1 1.6 82.9 M2 82.4Q1.8 82.1 1.4 82.1 M2 81.4Q1.7 81.3 1.4 81.2 M2.1 80Q1.8 80 1.6 80.2 M2.4 79.3Q2.1 79.2 1.9 79.1 M3.9 77.3Q3.7 77.1 3.5 76.8 M5.6 76.8Q5.7 76.5 5.8 76.3 M6.4 76.8Q6.4 76.6 6.3 76.4 M7.3 77.2Q7.2 76.9 7.5 76.8 M7.9 77.6Q8.1 77.4 8.3 77.5 M8.2 77.8Q8.4 77.6 8.6 77.5 M9.1 78.9Q9.3 78.6 9.6 78.5 M9.3 79.2Q9.6 79.1 9.8 79.2" stroke="#c96f30" stroke-width="0.09" opacity="0.45"/>
                <path d="M10 82.6Q10.2 82.8 10.5 82.7 M9.7 83.9Q9.9 84 10.1 84 M7.4 86.6Q7.6 86.8 7.8 86.9 M5.4 86.7Q5.1 86.9 5.1 87.2 M4.2 86.1Q4 86.5 4.2 86.7 M3 84.9Q2.7 84.8 2.4 85 M2.1 82.9Q1.9 83 1.7 83.1 M2.3 79.5Q2.3 79.2 2 79 M2.5 78.9Q2.2 79.1 1.9 79 M3.3 77.8Q3.1 77.5 2.8 77.5 M4.5 77Q4.6 76.7 4.4 76.4 M5.1 76.8Q5 76.5 4.8 76.5 M6.4 76.8Q6.6 76.8 6.7 76.5 M6.8 76.9Q6.9 76.7 7.2 76.7 M6.9 77Q7.2 76.8 7 76.5 M7.3 77.2Q7.5 77.1 7.6 76.9 M8.4 78Q8.6 78 8.7 77.8 M8.7 78.4Q8.9 78.1 9.2 78.2 M8.9 78.6Q9 78.4 9 78.2" stroke="#eb9c56" stroke-width="0.09" opacity="0.78"/>
                <path d="M10 82.6Q10.3 82.6 10.7 82.6 M9.8 83.7Q10.2 83.6 10.7 83.5 M9.3 84.8Q9.8 84.8 10.2 84.8 M8.9 85.5Q9.2 85.6 9.6 85.7 M7.2 86.7Q7.3 87 7.4 87.4 M7 86.7Q7.3 87.1 7.5 87.4 M6.5 86.8Q6.6 87.3 6.6 87.8 M2.7 84.4Q2.2 84.3 1.7 84.2 M2.5 84Q2 83.9 1.5 83.8 M2 81.6Q1.6 81.5 1.3 81.4 M2.9 78.3Q2.5 78.1 2 78 M5.1 76.8Q5.3 76.3 5.5 75.9 M7.6 77.4Q7.8 77 8 76.6" stroke="#eb9c56" stroke-width="0.08" opacity="0.32"/>
                <path d="M10 82.6Q10.3 82.8 10.6 82.6 M7.9 86.4Q8 86.7 8.3 86.7 M7.4 86.6Q7.4 86.9 7.5 87.1 M7.2 86.7Q7.5 86.8 7.5 87.1 M2 82Q1.8 81.9 1.6 81.8 M2 81.4Q1.7 81.6 1.3 81.4 M2 80.4Q1.8 80.3 1.6 80.5 M2.1 80Q1.8 80 1.6 80.3 M2.2 79.9Q2 80 1.7 80 M6 76.8Q6 76.4 6.3 76.4 M7.5 77.3Q7.5 77 7.5 76.8 M7.5 77.3Q7.7 77 7.6 76.7" stroke="#c96f30" stroke-width="0.09" opacity="0.78"/>
                <path d="M9.9 83Q10.2 83.2 10.5 83 M9.2 85Q9.4 85.1 9.6 85.2 M7.2 86.7Q7.3 86.8 7.5 86.9 M5.5 86.8Q5.6 87 5.4 87.1 M5.5 86.8Q5.4 87 5.4 87.2 M4.8 86.5Q4.8 86.8 4.9 87.1 M3.4 85.5Q3.2 85.7 3.1 86 M2.9 84.7Q2.6 84.7 2.3 84.7 M2.3 83.5Q2 83.6 1.8 83.5 M2 81.4Q1.8 81.6 1.6 81.5 M2.5 78.9Q2.3 78.9 2.1 78.9 M8.6 78.3Q8.7 78 8.8 77.7 M9.8 80.7Q10 80.5 10.3 80.6" stroke="#d97e3b" stroke-width="0.11" opacity="0.62"/>
                <path d="M9.9 83Q10.2 83.1 10.4 83.3 M9.9 83.4Q10 83.2 10.2 83.3 M9.5 84.5Q9.8 84.6 9.9 84.4 M3.7 85.8Q3.4 86 3.1 85.9 M3.4 85.5Q3.2 85.7 2.9 85.7 M2 82.4Q1.7 82.3 1.5 82.3 M2.2 79.9Q2 79.6 1.6 79.5 M2.8 78.4Q2.6 78.5 2.4 78.3 M4.7 76.9Q4.6 76.6 4.3 76.5 M4.9 76.9Q4.9 76.6 4.7 76.5 M4.9 76.9Q4.6 76.7 4.6 76.4 M9.4 79.4Q9.6 79.3 9.7 79.1 M9.4 79.6Q9.8 79.5 10.1 79.4 M9.7 80.1Q9.8 80.3 10.1 80.2" stroke="#e6914a" stroke-width="0.11" opacity="0.62"/>
                <path d="M9.9 83.4Q10.3 83.4 10.8 83.4 M9.6 84.1Q10.2 84.3 10.7 84.5 M9.3 84.8Q9.6 85.1 10 85.4 M8.1 86.3Q7.9 86.7 7.7 87.1 M2.8 84.6Q2.3 84.7 1.8 84.8 M2.4 83.9Q2.1 83.7 1.8 83.6 M2 81.8Q1.4 81.7 0.9 81.7 M2 81.2Q1.5 81.4 1 81.6 M2.4 79.3Q2.1 79 1.9 78.7 M2.6 78.8Q2.2 78.5 1.7 78.2 M4 77.2Q3.7 76.9 3.4 76.6 M6.9 77Q6.9 76.6 6.9 76.1 M8.5 78.1Q8.7 77.6 8.8 77.1" stroke="#e6914a" stroke-width="0.08" opacity="0.32"/>
                <path d="M9.9 83.4Q9.9 83.7 10.3 83.7 M9.2 85Q9.6 85.1 9.8 84.9 M9.1 85.2Q9.3 85.3 9.4 85.5 M8.5 85.9Q8.7 86.1 8.6 86.3 M6.7 86.8Q6.5 87.1 6.5 87.3 M6.1 86.8Q6.1 87.2 5.9 87.5 M5 86.6Q4.8 86.8 4.8 87.1 M3.1 85Q2.8 85.1 2.4 85.2 M2.4 83.9Q2.3 84 2.1 84.2 M4 77.2Q4 76.9 3.6 76.8 M7.8 77.5Q8 77.2 8.4 77.2 M8.2 77.8Q8.5 77.9 8.7 77.6 M8.5 78.1Q8.6 77.9 8.8 77.8 M9.7 80.3Q10 80.3 10.1 80" stroke="#d97e3b" stroke-width="0.11" opacity="0.78"/>
                <path d="M9.8 83.6Q9.8 83.8 10.1 83.9 M8.5 85.9Q8.8 86.1 8.8 86.3 M4.6 86.4Q4.4 86.6 4.3 86.9 M2.2 83.3Q2.1 83.6 1.8 83.7 M2 80.8Q1.7 80.7 1.4 80.7 M2.7 78.6Q2.5 78.6 2.3 78.5 M8.2 77.8Q8.3 77.6 8.3 77.3 M9.4 79.4Q9.6 79.3 9.7 79.1 M9.8 80.5Q9.9 80.2 10.2 80.4" stroke="#c96f30" stroke-width="0.09" opacity="0.62"/>
                <path d="M9.8 83.7Q10 83.9 10.2 83.8 M9.3 84.8Q9.5 85 9.7 85.2 M9 85.3Q9.3 85.4 9.6 85.4 M4 86Q3.9 86.3 3.7 86.6 M2 82.2Q1.7 82.2 1.6 82 M2.6 78.8Q2.4 78.7 2.1 78.5 M2.9 78.3Q2.6 78.3 2.4 78.2 M4.4 77.1Q4.1 76.8 4.2 76.5 M6.2 76.8Q6.1 76.5 6.4 76.4 M7.6 77.4Q7.5 77.1 7.8 76.9 M7.9 77.6Q8 77.3 8.2 77.1 M8.6 78.3Q8.8 78.3 9.1 78.2 M9.7 80.1Q10 80.2 10.2 79.9 M9.7 80.3Q10.1 80.3 10.4 80.1" stroke="#eb9c56" stroke-width="0.07" opacity="0.78"/>
                <path d="M9.8 83.7Q10 83.7 10.2 83.8 M5.4 86.7Q5.3 87 5.1 87.2 M3.9 85.9Q3.6 86 3.6 86.2 M3.7 85.8Q3.6 86 3.3 86.1 M2.4 83.9Q2.1 83.9 1.9 83.7 M2.4 83.7Q2.1 83.7 2 83.9 M2 81.2Q1.7 81.1 1.4 81 M2 81.2Q1.8 80.9 1.4 81.1 M2.4 79.3Q2 79.2 1.9 78.8 M3.2 78Q2.9 78 2.7 77.9 M4.2 77.2Q4.1 76.9 3.9 76.8 M8.4 78Q8.7 77.8 9 77.9 M8.6 78.3Q9 78.2 9 77.9 M9.5 79.7Q9.7 79.4 10.1 79.4" stroke="#e6914a" stroke-width="0.11" opacity="0.78"/>
                <path d="M9.7 83.9Q10 84.1 10.4 84.1 M9.4 84.7Q9.7 84.8 9.6 85 M9.1 85.2Q9.4 85.2 9.5 85.5 M3.2 85.2Q3 85.5 3 85.8 M3.1 85Q2.7 85.1 2.6 85.4 M2.8 84.6Q2.5 84.7 2.3 84.7 M3.2 78Q2.9 77.8 2.8 77.9 M9.5 79.7Q9.7 79.5 9.9 79.7" stroke="#c96f30" stroke-width="0.11" opacity="0.45"/>
                <path d="M9.6 84.1Q9.9 84.1 10 84.4 M9.6 84.3Q9.9 84.2 10.1 84.5 M9.4 84.7Q9.6 84.5 9.8 84.7 M9.4 84.7Q9.6 84.7 9.9 84.8 M8.1 86.3Q8 86.5 8.1 86.8 M6.9 86.8Q7.1 86.9 7.2 87.1 M6.1 86.8Q6.1 87.2 5.8 87.3 M2.8 84.6Q2.5 84.6 2.2 84.7 M2 81.8Q1.7 81.7 1.5 81.6 M2 81.2Q1.8 81.4 1.5 81.4 M2.6 78.8Q2.3 78.6 2.1 78.7 M4 77.2Q3.7 77.3 3.7 76.9 M4.7 76.9Q4.7 76.6 4.8 76.3 M7.8 77.5Q8 77.3 8.3 77.3 M9.6 79.9Q9.7 79.7 9.9 79.5" stroke="#e6914a" stroke-width="0.07" opacity="0.62"/>
                <path d="M9.6 84.1Q9.9 84 10 84.3 M7.7 86.4Q8 86.6 8.1 87 M4.3 86.2Q4.2 86.5 4.1 86.7 M3.3 85.3Q3 85.2 2.8 85.5 M2.6 84.2Q2.3 84.4 2 84.5 M3.7 77.5Q3.5 77.3 3.3 77.3 M5.3 76.8Q5.2 76.6 5 76.5 M8.5 78.1Q8.8 78 8.8 77.7" stroke="#e6914a" stroke-width="0.07" opacity="0.45"/>
                <path d="M9.5 84.5Q9.7 84.3 9.9 84.6 M8.9 85.5Q8.8 85.8 9.2 86 M8.8 85.6Q9 85.7 9.1 85.7 M7 86.7Q7 87 7.1 87.3 M4.6 86.4Q4.7 86.7 4.6 87.1 M3.7 85.8Q3.6 86.1 3.3 86.2 M3.3 85.3Q3.2 85.5 3.1 85.7 M2.7 84.4Q2.4 84.3 2.3 84.6 M2.2 83.1Q1.9 83.3 1.8 83.6 M2.1 82.7Q1.8 82.9 1.5 82.9 M2 81Q1.7 80.9 1.4 81 M2 80.6Q1.8 80.4 1.6 80.7 M2.1 80.2Q1.9 80 1.7 79.8 M2.2 79.9Q2 79.8 1.8 79.7 M2.4 79.1Q2.1 79.2 1.8 79.2 M6.6 76.9Q6.8 76.7 6.8 76.4 M7.1 77.1Q7.3 76.9 7.4 76.6 M7.6 77.4Q7.8 77.1 8 77 M9.1 78.9Q9.3 78.7 9.5 78.7 M9.2 79Q9.4 78.9 9.4 78.7" stroke="#d97e3b" stroke-width="0.07" opacity="0.62"/>
                <path d="M9.5 84.5Q9.8 84.7 9.9 84.5 M5.2 86.7Q5.1 87 4.9 87.1 M4.8 86.5Q4.9 86.8 4.7 87 M3.9 85.9Q3.7 86.2 3.4 86.3 M3.6 85.6Q3.3 85.8 3 85.9 M2.1 82.5Q1.8 82.8 1.4 82.7 M4.4 77.1Q4.2 76.9 4.1 76.7 M9.3 79.2Q9.5 79.4 9.8 79.3" stroke="#c96f30" stroke-width="0.11" opacity="0.62"/>
                <path d="M9.3 84.8Q9.6 84.7 9.9 84.8 M6.7 86.8Q6.5 86.9 6.5 87.2 M6.5 86.8Q6.7 87.1 6.7 87.4 M3.2 85.2Q3.1 85.4 2.9 85.7 M2 82.4Q1.8 82.5 1.7 82.6 M2 81Q1.7 81 1.6 80.8 M2 80.4Q1.9 80.7 1.6 80.5 M8.5 78.1Q8.6 77.9 8.6 77.7 M8.9 78.6Q9.2 78.6 9.5 78.5 M9.1 78.9Q9.2 78.6 9.5 78.5" stroke="#eb9c56" stroke-width="0.07" opacity="0.45"/>
                <path d="M9.2 85Q9.3 85.3 9.7 85.4 M6.3 86.8Q6.3 87.2 6.6 87.3 M5.8 76.8Q5.6 76.6 5.5 76.3 M9.7 80.1Q9.9 79.9 10 79.7" stroke="#e6914a" stroke-width="0.09" opacity="0.45"/>
                <path d="M9.1 85.2Q9.1 85.4 9.5 85.5 M8.5 85.9Q8.5 86.2 8.8 86.3 M5.5 86.8Q5.4 86.9 5.5 87.1 M3.4 77.7Q3.2 77.5 3.3 77.3 M5.3 76.8Q5.1 76.6 5 76.3 M9.9 80.9Q10.1 80.8 10.2 80.7" stroke="#e6914a" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.8 85.6Q8.7 85.8 9 85.9 M7.7 86.4Q7.6 86.6 7.7 87 M3 84.9Q2.7 85.1 2.5 85.3 M2 80.8Q2 80.6 1.7 80.6 M2 80.6Q1.7 80.6 1.6 80.4 M2.1 80Q2 80.3 1.6 80.3 M2.2 79.7Q2 79.7 1.7 79.6 M5.5 76.8Q5.7 76.6 5.6 76.3 M6.8 76.9Q7 76.8 6.9 76.6" stroke="#d97e3b" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.8 85.6Q9 85.7 9.1 86 M8.7 85.8Q8.9 86 9.1 85.9 M8.2 86.1Q8.3 86.5 8.2 86.7 M6.9 86.8Q6.7 86.9 6.8 87.2 M2.5 84Q2.5 84.3 2.3 84.3 M2.4 83.9Q2.2 84 2.1 84.2 M2 82Q1.6 82 1.5 82.3 M2 81.6Q1.7 81.6 1.6 81.4 M2.8 78.4Q2.6 78.2 2.4 77.9 M5.1 76.8Q5.2 76.6 5.2 76.4 M9.5 79.7Q9.8 79.5 10 79.7 M9.6 79.9Q9.9 80 10.2 79.7" stroke="#eb9c56" stroke-width="0.09" opacity="0.45"/>
                <path d="M8.7 85.8Q8.9 86 9.1 86.1 M5 86.6Q4.7 86.7 4.6 87.1 M3.6 85.6Q3.4 85.9 3.4 86.2 M2.7 84.4Q2.3 84.5 2.1 84.3 M2.1 82.9Q2 83.2 1.7 83.3 M2 81.8Q1.8 81.8 1.5 81.8 M3.2 78Q3.2 77.7 2.9 77.4 M3.6 77.6Q3.3 77.4 3.2 77.1 M9.8 80.5Q10 80.6 10.3 80.6 M9.9 81.1Q10.2 81.1 10.5 81.2" stroke="#eb9c56" stroke-width="0.07" opacity="0.62"/>
                <path d="M8.7 85.8Q9 85.6 9.3 85.9 M6.3 86.8Q6.3 87.1 6.2 87.2 M5.2 86.7Q5.1 86.9 5 87 M3.1 85Q2.9 85.3 2.9 85.6 M2.9 84.7Q2.7 84.9 2.5 84.8 M2 81.8Q1.7 81.6 1.5 81.8 M2 81Q1.7 80.9 1.6 81.1 M2.4 79.1Q2.2 79.2 2 79.1 M5.6 76.8Q5.6 76.5 5.7 76.3 M6.6 76.9Q6.6 76.5 6.3 76.4" stroke="#d97e3b" stroke-width="0.11" opacity="0.45"/>
                <path d="M7.2 86.7Q7.2 86.9 7.4 87.1 M5.4 86.7Q5.2 87 5.1 87.3 M4.5 86.3Q4.6 86.6 4.6 86.9 M4.2 86.1Q4.2 86.4 3.9 86.5 M2 80.8Q1.7 80.8 1.6 80.5 M2 80.4Q1.8 80.3 1.6 80.5 M2.9 78.3Q2.6 78.3 2.4 78.3 M4.9 76.9Q4.6 76.7 4.8 76.3 M5.3 76.8Q5.1 76.5 4.9 76.5 M6.2 76.8Q6.4 76.7 6.6 76.4 M9.4 79.6Q9.7 79.4 9.8 79.1 M9.6 79.9Q9.8 79.9 10 79.9 M9.8 80.7Q10 80.5 10.3 80.4" stroke="#eb9c56" stroke-width="0.11" opacity="0.62"/>
                <path d="M10 81.2Q9.6 81.3 9.1 81.2 M10 82.9Q9.7 82.6 9.2 82.4 M9.5 84.6Q9.4 84.3 9.1 83.9 M7.1 86.8Q6.9 86.3 6.8 85.9 M5.4 86.8Q5.4 86.5 5.4 86.1 M3.9 86.1Q4.4 85.9 4.7 85.7 M2.8 84.8Q3.2 84.7 3.6 84.5 M1.9 81.5Q2.3 81.8 2.8 81.9 M2.1 79.8Q2.7 79.8 3.1 79.7 M2.8 78.3Q3 78.7 3.2 78.8 M7.3 77.1Q6.9 77.4 6.6 77.8 M8.6 78.1Q8.5 78.5 8.2 79" stroke="#e48e46" stroke-width="0.15" opacity="0.3"/>
                <path d="M8.6 86Q8.2 85.7 7.9 85.3 M2.1 83.2Q2.4 83.1 2.9 83 M4.1 77.1Q4.4 77.5 4.5 77.8 M5.7 76.7Q5.7 77 5.7 77.4 M9.5 79.6Q9.2 79.6 8.9 79.5" stroke="#d67d3a" stroke-width="0.15" opacity="0.3"/>
                </g>
                            </g>
                            <ellipse cx="8.8" cy="82.24" rx="0.75" ry="3.8" transform="rotate(-6 8.8 82.24)" fill="#a35418" opacity="0.5" filter="url(#mpct-b14)"/>
                            <g filter="url(#mpct-furM)">
                                <path d="M13.5 63.69 C13.38 63.74 13.25 63.79 13.13 63.84 C13.01 63.9 12.89 63.95 12.77 64.01 C12.65 64.07 12.53 64.13 12.41 64.19 C12.29 64.25 12.17 64.31 12.05 64.37 C11.94 64.44 11.81 64.49 11.7 64.56 C11.59 64.64 11.48 64.72 11.4 64.82 C11.33 64.93 11.31 65.07 11.26 65.19 C11.21 65.32 11.16 65.44 11.09 65.56 C11.02 65.67 10.93 65.77 10.84 65.87 C10.76 65.97 10.66 66.06 10.57 66.16 C10.47 66.25 10.38 66.35 10.29 66.44 C10.19 66.54 10.1 66.63 10 66.73 C9.91 66.82 9.82 66.92 9.74 67.02 C9.65 67.13 9.57 67.23 9.5 67.34 C9.42 67.45 9.35 67.57 9.28 67.68 C9.21 67.79 9.14 67.91 9.08 68.02 C9.01 68.14 8.95 68.26 8.89 68.37 C8.82 68.49 8.77 68.61 8.71 68.73 C8.65 68.85 8.6 68.98 8.55 69.1 C8.49 69.22 8.43 69.34 8.37 69.46 C8.32 69.58 8.26 69.7 8.21 69.82 C8.15 69.94 8.1 70.06 8.04 70.19 C7.99 70.31 7.95 70.44 7.9 70.56 C7.85 70.69 7.8 70.81 7.76 70.93 C7.72 71.06 7.68 71.19 7.64 71.32 C7.6 71.44 7.56 71.57 7.53 71.7 C7.49 71.83 7.47 71.96 7.44 72.09 C7.41 72.22 7.37 72.35 7.35 72.48 C7.32 72.61 7.29 72.74 7.27 72.87 C7.25 73 7.23 73.14 7.21 73.27 C7.19 73.4 7.17 73.53 7.16 73.66 C7.14 73.8 7.12 73.93 7.11 74.06 C7.1 74.19 7.09 74.33 7.08 74.46 C7.07 74.59 7.07 74.73 7.06 74.86 C7.06 74.99 7.06 75.13 7.06 75.26 C7.06 75.39 7.06 75.53 7.06 75.66 C7.07 75.79 7.07 75.93 7.08 76.06 C7.09 76.19 7.1 76.33 7.12 76.46 C7.13 76.59 7.15 76.72 7.16 76.85 C7.18 76.99 7.2 77.12 7.23 77.25 C7.26 77.38 7.29 77.51 7.32 77.64 C7.36 77.77 7.4 77.89 7.44 78.02 C7.49 78.15 7.53 78.27 7.58 78.4 C7.63 78.52 7.68 78.64 7.74 78.76 C7.8 78.88 7.86 79 7.92 79.12 C7.99 79.23 8.07 79.34 8.13 79.46 C8.19 79.58 8.24 79.7 8.27 79.83 C8.3 79.96 8.3 80.1 8.32 80.23 C8.33 80.36 8.33 80.5 8.36 80.63 C8.4 80.75 8.45 80.88 8.53 80.98 C8.62 81.08 8.74 81.15 8.85 81.22 C8.96 81.29 9.08 81.35 9.2 81.4 C9.32 81.46 9.45 81.51 9.57 81.56 C9.7 81.61 9.82 81.66 9.94 81.71 C10.07 81.76 10.19 81.8 10.32 81.85 C10.44 81.89 10.57 81.94 10.69 81.99 C10.82 82.04 10.94 82.09 11.06 82.14 C11.19 82.19 11.31 82.25 11.43 82.3 C11.55 82.35 11.67 82.41 11.79 82.46 C11.92 82.52 12.04 82.57 12.17 82.61 C12.29 82.65 12.42 82.68 12.55 82.7 C12.69 82.72 12.82 82.73 12.95 82.73 C13.08 82.72 13.22 82.69 13.35 82.67 C13.48 82.64 13.61 82.6 13.74 82.57 C13.86 82.53 13.99 82.49 14.11 82.44 C14.24 82.4 14.36 82.35 14.49 82.3 C14.61 82.25 14.74 82.2 14.86 82.16 C14.99 82.11 15.11 82.06 15.23 82.01 C15.36 81.96 15.48 81.91 15.61 81.87 C15.73 81.82 15.86 81.77 15.98 81.72 C16.11 81.68 16.23 81.63 16.36 81.59 C16.48 81.54 16.61 81.5 16.73 81.46 C16.86 81.41 16.99 81.37 17.11 81.33 C17.24 81.29 17.37 81.26 17.5 81.22 C17.63 81.19 17.76 81.15 17.89 81.12 C18.02 81.09 18.15 81.06 18.28 81.04 C18.41 81.02 18.54 81 18.67 80.98 C18.81 80.96 18.94 80.94 19.07 80.93 C19.2 80.92 19.34 80.93 19.47 80.93 C19.6 80.94 19.74 80.94 19.87 80.96 C20 80.97 20.13 81 20.26 81.03 C20.39 81.05 20.52 81.09 20.65 81.13 C20.78 81.16 20.91 81.2 21.03 81.24 C21.16 81.28 21.28 81.33 21.41 81.38 C21.53 81.42 21.66 81.46 21.79 81.51 C21.91 81.56 22.03 81.61 22.16 81.66 C22.28 81.7 22.41 81.75 22.53 81.8 C22.65 81.85 22.78 81.91 22.9 81.96 C23.02 82.01 23.14 82.07 23.26 82.12 C23.39 82.17 23.51 82.22 23.63 82.27 C23.76 82.32 23.88 82.37 24.01 82.42 C24.13 82.47 24.25 82.52 24.38 82.56 C24.51 82.6 24.63 82.64 24.76 82.68 C24.89 82.71 25.02 82.75 25.15 82.78 C25.28 82.81 25.41 82.84 25.54 82.87 C25.67 82.9 25.8 82.92 25.93 82.94 C26.06 82.96 26.2 82.98 26.33 82.99 C26.46 83.01 26.59 83.02 26.73 83.02 C26.86 83.02 26.99 83.02 27.13 83.01 C27.26 83 27.39 82.99 27.52 82.97 C27.66 82.95 27.79 82.93 27.92 82.91 C28.05 82.88 28.18 82.84 28.31 82.81 C28.44 82.78 28.57 82.74 28.69 82.71 C28.82 82.67 28.95 82.63 29.08 82.59 C29.21 82.56 29.33 82.52 29.46 82.48 C29.59 82.45 29.72 82.41 29.85 82.38 C29.98 82.34 30.1 82.3 30.23 82.27 C30.36 82.23 30.49 82.2 30.62 82.16 C30.75 82.12 30.87 82.08 31 82.04 C31.13 82 31.26 81.97 31.38 81.93 C31.51 81.89 31.64 81.85 31.77 81.81 C31.89 81.77 32.02 81.73 32.15 81.69 C32.28 81.66 32.41 81.62 32.53 81.59 C32.66 81.56 32.79 81.53 32.93 81.5 C33.06 81.48 33.19 81.45 33.32 81.44 C33.45 81.42 33.58 81.41 33.72 81.4 C33.85 81.39 33.98 81.39 34.12 81.4 C34.25 81.4 34.38 81.41 34.52 81.43 C34.65 81.45 34.78 81.48 34.91 81.52 C35.03 81.55 35.16 81.59 35.29 81.63 C35.42 81.67 35.54 81.72 35.67 81.75 C35.8 81.79 35.93 81.82 36.06 81.84 C36.19 81.87 36.32 81.89 36.45 81.9 C36.59 81.9 36.72 81.89 36.85 81.86 C36.98 81.84 37.11 81.8 37.23 81.75 C37.36 81.7 37.48 81.64 37.59 81.58 C37.71 81.51 37.82 81.44 37.92 81.34 C38.01 81.25 38.07 81.13 38.14 81.02 C38.22 80.9 38.28 80.79 38.35 80.67 C38.42 80.56 38.49 80.45 38.55 80.33 C38.62 80.21 38.68 80.09 38.74 79.97 C38.8 79.86 38.86 79.73 38.92 79.62 C38.98 79.5 39.04 79.38 39.11 79.26 C39.17 79.15 39.24 79.03 39.31 78.92 C39.37 78.8 39.44 78.69 39.5 78.57 C39.56 78.45 39.62 78.33 39.68 78.21 C39.73 78.09 39.78 77.97 39.83 77.84 C39.88 77.72 39.93 77.59 39.97 77.46 C40.01 77.34 40.05 77.21 40.09 77.08 C40.12 76.96 40.15 76.83 40.18 76.69 C40.21 76.56 40.24 76.43 40.26 76.3 C40.28 76.17 40.3 76.04 40.31 75.91 C40.33 75.77 40.34 75.64 40.35 75.51 C40.36 75.38 40.37 75.24 40.37 75.11 C40.37 74.98 40.38 74.84 40.37 74.71 C40.37 74.58 40.37 74.44 40.37 74.31 C40.36 74.18 40.36 74.04 40.35 73.91 C40.34 73.78 40.32 73.64 40.31 73.51 C40.3 73.38 40.28 73.25 40.27 73.11 C40.25 72.98 40.23 72.85 40.21 72.72 C40.19 72.59 40.18 72.45 40.16 72.32 C40.13 72.19 40.11 72.06 40.08 71.93 C40.05 71.8 40.03 71.67 40 71.54 C39.97 71.41 39.94 71.28 39.91 71.15 C39.88 71.02 39.84 70.89 39.8 70.76 C39.77 70.63 39.73 70.51 39.69 70.38 C39.65 70.25 39.62 70.12 39.58 70 C39.53 69.87 39.49 69.74 39.45 69.62 C39.4 69.49 39.35 69.37 39.3 69.24 C39.25 69.12 39.21 68.99 39.16 68.87 C39.11 68.75 39.06 68.62 39 68.5 C38.95 68.38 38.9 68.26 38.84 68.14 C38.79 68.01 38.73 67.89 38.67 67.77 C38.61 67.65 38.55 67.54 38.49 67.42 C38.43 67.3 38.36 67.18 38.29 67.07 C38.23 66.95 38.16 66.84 38.09 66.73 C38.02 66.61 37.94 66.5 37.87 66.39 C37.79 66.28 37.71 66.18 37.63 66.07 C37.55 65.96 37.47 65.86 37.4 65.75 C37.32 65.64 37.24 65.53 37.18 65.41 C37.11 65.3 37.04 65.18 36.99 65.06 C36.94 64.94 36.9 64.81 36.85 64.68 C36.81 64.56 36.79 64.42 36.72 64.31 C36.66 64.19 36.58 64.08 36.48 64 C36.38 63.92 36.24 63.87 36.12 63.82 C36 63.76 35.87 63.72 35.75 63.67 C35.62 63.62 35.5 63.58 35.37 63.54 C35.24 63.51 35.11 63.47 34.98 63.44 C34.85 63.4 34.72 63.37 34.59 63.35 C34.46 63.32 34.33 63.29 34.2 63.27 C34.07 63.24 33.94 63.22 33.81 63.2 C33.68 63.18 33.55 63.16 33.41 63.14 C33.28 63.12 33.15 63.1 33.02 63.08 C32.88 63.07 32.75 63.05 32.62 63.04 C32.49 63.02 32.35 63 32.22 62.99 C32.09 62.98 31.96 62.97 31.82 62.95 C31.69 62.94 31.56 62.93 31.43 62.92 C31.29 62.91 31.16 62.91 31.03 62.9 C30.89 62.89 30.76 62.88 30.63 62.87 C30.49 62.86 30.36 62.86 30.23 62.85 C30.09 62.84 29.96 62.84 29.83 62.83 C29.69 62.83 29.56 62.83 29.43 62.82 C29.3 62.82 29.16 62.82 29.03 62.82 C28.9 62.82 28.76 62.81 28.63 62.81 C28.5 62.81 28.36 62.81 28.23 62.81 C28.1 62.81 27.96 62.82 27.83 62.82 C27.7 62.82 27.56 62.82 27.43 62.82 C27.3 62.82 27.16 62.82 27.03 62.82 C26.9 62.83 26.76 62.83 26.63 62.83 C26.5 62.84 26.36 62.84 26.23 62.84 C26.1 62.84 25.96 62.85 25.83 62.85 C25.7 62.85 25.56 62.86 25.43 62.87 C25.3 62.87 25.16 62.87 25.03 62.87 C24.9 62.88 24.76 62.88 24.63 62.88 C24.5 62.89 24.36 62.89 24.23 62.89 C24.1 62.89 23.96 62.9 23.83 62.9 C23.7 62.9 23.56 62.91 23.43 62.91 C23.3 62.91 23.16 62.92 23.03 62.92 C22.9 62.92 22.76 62.93 22.63 62.93 C22.5 62.93 22.36 62.94 22.23 62.94 C22.1 62.94 21.96 62.94 21.83 62.94 C21.7 62.94 21.56 62.95 21.43 62.95 C21.3 62.95 21.17 62.96 21.03 62.96 C20.9 62.96 20.77 62.96 20.63 62.96 C20.5 62.97 20.37 62.97 20.23 62.97 C20.1 62.97 19.97 62.98 19.83 62.98 C19.7 62.98 19.57 62.98 19.43 62.98 C19.3 62.98 19.17 62.99 19.03 62.99 C18.9 62.99 18.77 63 18.63 63 C18.5 63.01 18.37 63.01 18.23 63.01 C18.1 63.02 17.97 63.02 17.83 63.03 C17.7 63.04 17.57 63.04 17.43 63.05 C17.3 63.06 17.17 63.07 17.03 63.08 C16.9 63.09 16.77 63.09 16.64 63.11 C16.5 63.12 16.37 63.13 16.24 63.14 C16.11 63.15 15.97 63.17 15.84 63.18 C15.71 63.2 15.58 63.22 15.44 63.24 C15.31 63.26 15.18 63.27 15.05 63.29 C14.92 63.31 14.79 63.34 14.66 63.37 C14.52 63.4 14.39 63.43 14.27 63.46 C14.14 63.49 14.01 63.53 13.88 63.56 C13.75 63.6 13.62 63.64 13.5 63.69 Z" fill="none" stroke="url(#mpct-midGrad)" stroke-width="1.1" opacity=".13" filter="url(#mpct-b14)"/>
                                <path d="M13.5 63.69 C13.38 63.74 13.25 63.79 13.13 63.84 C13.01 63.9 12.89 63.95 12.77 64.01 C12.65 64.07 12.53 64.13 12.41 64.19 C12.29 64.25 12.17 64.31 12.05 64.37 C11.94 64.44 11.81 64.49 11.7 64.56 C11.59 64.64 11.48 64.72 11.4 64.82 C11.33 64.93 11.31 65.07 11.26 65.19 C11.21 65.32 11.16 65.44 11.09 65.56 C11.02 65.67 10.93 65.77 10.84 65.87 C10.76 65.97 10.66 66.06 10.57 66.16 C10.47 66.25 10.38 66.35 10.29 66.44 C10.19 66.54 10.1 66.63 10 66.73 C9.91 66.82 9.82 66.92 9.74 67.02 C9.65 67.13 9.57 67.23 9.5 67.34 C9.42 67.45 9.35 67.57 9.28 67.68 C9.21 67.79 9.14 67.91 9.08 68.02 C9.01 68.14 8.95 68.26 8.89 68.37 C8.82 68.49 8.77 68.61 8.71 68.73 C8.65 68.85 8.6 68.98 8.55 69.1 C8.49 69.22 8.43 69.34 8.37 69.46 C8.32 69.58 8.26 69.7 8.21 69.82 C8.15 69.94 8.1 70.06 8.04 70.19 C7.99 70.31 7.95 70.44 7.9 70.56 C7.85 70.69 7.8 70.81 7.76 70.93 C7.72 71.06 7.68 71.19 7.64 71.32 C7.6 71.44 7.56 71.57 7.53 71.7 C7.49 71.83 7.47 71.96 7.44 72.09 C7.41 72.22 7.37 72.35 7.35 72.48 C7.32 72.61 7.29 72.74 7.27 72.87 C7.25 73 7.23 73.14 7.21 73.27 C7.19 73.4 7.17 73.53 7.16 73.66 C7.14 73.8 7.12 73.93 7.11 74.06 C7.1 74.19 7.09 74.33 7.08 74.46 C7.07 74.59 7.07 74.73 7.06 74.86 C7.06 74.99 7.06 75.13 7.06 75.26 C7.06 75.39 7.06 75.53 7.06 75.66 C7.07 75.79 7.07 75.93 7.08 76.06 C7.09 76.19 7.1 76.33 7.12 76.46 C7.13 76.59 7.15 76.72 7.16 76.85 C7.18 76.99 7.2 77.12 7.23 77.25 C7.26 77.38 7.29 77.51 7.32 77.64 C7.36 77.77 7.4 77.89 7.44 78.02 C7.49 78.15 7.53 78.27 7.58 78.4 C7.63 78.52 7.68 78.64 7.74 78.76 C7.8 78.88 7.86 79 7.92 79.12 C7.99 79.23 8.07 79.34 8.13 79.46 C8.19 79.58 8.24 79.7 8.27 79.83 C8.3 79.96 8.3 80.1 8.32 80.23 C8.33 80.36 8.33 80.5 8.36 80.63 C8.4 80.75 8.45 80.88 8.53 80.98 C8.62 81.08 8.74 81.15 8.85 81.22 C8.96 81.29 9.08 81.35 9.2 81.4 C9.32 81.46 9.45 81.51 9.57 81.56 C9.7 81.61 9.82 81.66 9.94 81.71 C10.07 81.76 10.19 81.8 10.32 81.85 C10.44 81.89 10.57 81.94 10.69 81.99 C10.82 82.04 10.94 82.09 11.06 82.14 C11.19 82.19 11.31 82.25 11.43 82.3 C11.55 82.35 11.67 82.41 11.79 82.46 C11.92 82.52 12.04 82.57 12.17 82.61 C12.29 82.65 12.42 82.68 12.55 82.7 C12.69 82.72 12.82 82.73 12.95 82.73 C13.08 82.72 13.22 82.69 13.35 82.67 C13.48 82.64 13.61 82.6 13.74 82.57 C13.86 82.53 13.99 82.49 14.11 82.44 C14.24 82.4 14.36 82.35 14.49 82.3 C14.61 82.25 14.74 82.2 14.86 82.16 C14.99 82.11 15.11 82.06 15.23 82.01 C15.36 81.96 15.48 81.91 15.61 81.87 C15.73 81.82 15.86 81.77 15.98 81.72 C16.11 81.68 16.23 81.63 16.36 81.59 C16.48 81.54 16.61 81.5 16.73 81.46 C16.86 81.41 16.99 81.37 17.11 81.33 C17.24 81.29 17.37 81.26 17.5 81.22 C17.63 81.19 17.76 81.15 17.89 81.12 C18.02 81.09 18.15 81.06 18.28 81.04 C18.41 81.02 18.54 81 18.67 80.98 C18.81 80.96 18.94 80.94 19.07 80.93 C19.2 80.92 19.34 80.93 19.47 80.93 C19.6 80.94 19.74 80.94 19.87 80.96 C20 80.97 20.13 81 20.26 81.03 C20.39 81.05 20.52 81.09 20.65 81.13 C20.78 81.16 20.91 81.2 21.03 81.24 C21.16 81.28 21.28 81.33 21.41 81.38 C21.53 81.42 21.66 81.46 21.79 81.51 C21.91 81.56 22.03 81.61 22.16 81.66 C22.28 81.7 22.41 81.75 22.53 81.8 C22.65 81.85 22.78 81.91 22.9 81.96 C23.02 82.01 23.14 82.07 23.26 82.12 C23.39 82.17 23.51 82.22 23.63 82.27 C23.76 82.32 23.88 82.37 24.01 82.42 C24.13 82.47 24.25 82.52 24.38 82.56 C24.51 82.6 24.63 82.64 24.76 82.68 C24.89 82.71 25.02 82.75 25.15 82.78 C25.28 82.81 25.41 82.84 25.54 82.87 C25.67 82.9 25.8 82.92 25.93 82.94 C26.06 82.96 26.2 82.98 26.33 82.99 C26.46 83.01 26.59 83.02 26.73 83.02 C26.86 83.02 26.99 83.02 27.13 83.01 C27.26 83 27.39 82.99 27.52 82.97 C27.66 82.95 27.79 82.93 27.92 82.91 C28.05 82.88 28.18 82.84 28.31 82.81 C28.44 82.78 28.57 82.74 28.69 82.71 C28.82 82.67 28.95 82.63 29.08 82.59 C29.21 82.56 29.33 82.52 29.46 82.48 C29.59 82.45 29.72 82.41 29.85 82.38 C29.98 82.34 30.1 82.3 30.23 82.27 C30.36 82.23 30.49 82.2 30.62 82.16 C30.75 82.12 30.87 82.08 31 82.04 C31.13 82 31.26 81.97 31.38 81.93 C31.51 81.89 31.64 81.85 31.77 81.81 C31.89 81.77 32.02 81.73 32.15 81.69 C32.28 81.66 32.41 81.62 32.53 81.59 C32.66 81.56 32.79 81.53 32.93 81.5 C33.06 81.48 33.19 81.45 33.32 81.44 C33.45 81.42 33.58 81.41 33.72 81.4 C33.85 81.39 33.98 81.39 34.12 81.4 C34.25 81.4 34.38 81.41 34.52 81.43 C34.65 81.45 34.78 81.48 34.91 81.52 C35.03 81.55 35.16 81.59 35.29 81.63 C35.42 81.67 35.54 81.72 35.67 81.75 C35.8 81.79 35.93 81.82 36.06 81.84 C36.19 81.87 36.32 81.89 36.45 81.9 C36.59 81.9 36.72 81.89 36.85 81.86 C36.98 81.84 37.11 81.8 37.23 81.75 C37.36 81.7 37.48 81.64 37.59 81.58 C37.71 81.51 37.82 81.44 37.92 81.34 C38.01 81.25 38.07 81.13 38.14 81.02 C38.22 80.9 38.28 80.79 38.35 80.67 C38.42 80.56 38.49 80.45 38.55 80.33 C38.62 80.21 38.68 80.09 38.74 79.97 C38.8 79.86 38.86 79.73 38.92 79.62 C38.98 79.5 39.04 79.38 39.11 79.26 C39.17 79.15 39.24 79.03 39.31 78.92 C39.37 78.8 39.44 78.69 39.5 78.57 C39.56 78.45 39.62 78.33 39.68 78.21 C39.73 78.09 39.78 77.97 39.83 77.84 C39.88 77.72 39.93 77.59 39.97 77.46 C40.01 77.34 40.05 77.21 40.09 77.08 C40.12 76.96 40.15 76.83 40.18 76.69 C40.21 76.56 40.24 76.43 40.26 76.3 C40.28 76.17 40.3 76.04 40.31 75.91 C40.33 75.77 40.34 75.64 40.35 75.51 C40.36 75.38 40.37 75.24 40.37 75.11 C40.37 74.98 40.38 74.84 40.37 74.71 C40.37 74.58 40.37 74.44 40.37 74.31 C40.36 74.18 40.36 74.04 40.35 73.91 C40.34 73.78 40.32 73.64 40.31 73.51 C40.3 73.38 40.28 73.25 40.27 73.11 C40.25 72.98 40.23 72.85 40.21 72.72 C40.19 72.59 40.18 72.45 40.16 72.32 C40.13 72.19 40.11 72.06 40.08 71.93 C40.05 71.8 40.03 71.67 40 71.54 C39.97 71.41 39.94 71.28 39.91 71.15 C39.88 71.02 39.84 70.89 39.8 70.76 C39.77 70.63 39.73 70.51 39.69 70.38 C39.65 70.25 39.62 70.12 39.58 70 C39.53 69.87 39.49 69.74 39.45 69.62 C39.4 69.49 39.35 69.37 39.3 69.24 C39.25 69.12 39.21 68.99 39.16 68.87 C39.11 68.75 39.06 68.62 39 68.5 C38.95 68.38 38.9 68.26 38.84 68.14 C38.79 68.01 38.73 67.89 38.67 67.77 C38.61 67.65 38.55 67.54 38.49 67.42 C38.43 67.3 38.36 67.18 38.29 67.07 C38.23 66.95 38.16 66.84 38.09 66.73 C38.02 66.61 37.94 66.5 37.87 66.39 C37.79 66.28 37.71 66.18 37.63 66.07 C37.55 65.96 37.47 65.86 37.4 65.75 C37.32 65.64 37.24 65.53 37.18 65.41 C37.11 65.3 37.04 65.18 36.99 65.06 C36.94 64.94 36.9 64.81 36.85 64.68 C36.81 64.56 36.79 64.42 36.72 64.31 C36.66 64.19 36.58 64.08 36.48 64 C36.38 63.92 36.24 63.87 36.12 63.82 C36 63.76 35.87 63.72 35.75 63.67 C35.62 63.62 35.5 63.58 35.37 63.54 C35.24 63.51 35.11 63.47 34.98 63.44 C34.85 63.4 34.72 63.37 34.59 63.35 C34.46 63.32 34.33 63.29 34.2 63.27 C34.07 63.24 33.94 63.22 33.81 63.2 C33.68 63.18 33.55 63.16 33.41 63.14 C33.28 63.12 33.15 63.1 33.02 63.08 C32.88 63.07 32.75 63.05 32.62 63.04 C32.49 63.02 32.35 63 32.22 62.99 C32.09 62.98 31.96 62.97 31.82 62.95 C31.69 62.94 31.56 62.93 31.43 62.92 C31.29 62.91 31.16 62.91 31.03 62.9 C30.89 62.89 30.76 62.88 30.63 62.87 C30.49 62.86 30.36 62.86 30.23 62.85 C30.09 62.84 29.96 62.84 29.83 62.83 C29.69 62.83 29.56 62.83 29.43 62.82 C29.3 62.82 29.16 62.82 29.03 62.82 C28.9 62.82 28.76 62.81 28.63 62.81 C28.5 62.81 28.36 62.81 28.23 62.81 C28.1 62.81 27.96 62.82 27.83 62.82 C27.7 62.82 27.56 62.82 27.43 62.82 C27.3 62.82 27.16 62.82 27.03 62.82 C26.9 62.83 26.76 62.83 26.63 62.83 C26.5 62.84 26.36 62.84 26.23 62.84 C26.1 62.84 25.96 62.85 25.83 62.85 C25.7 62.85 25.56 62.86 25.43 62.87 C25.3 62.87 25.16 62.87 25.03 62.87 C24.9 62.88 24.76 62.88 24.63 62.88 C24.5 62.89 24.36 62.89 24.23 62.89 C24.1 62.89 23.96 62.9 23.83 62.9 C23.7 62.9 23.56 62.91 23.43 62.91 C23.3 62.91 23.16 62.92 23.03 62.92 C22.9 62.92 22.76 62.93 22.63 62.93 C22.5 62.93 22.36 62.94 22.23 62.94 C22.1 62.94 21.96 62.94 21.83 62.94 C21.7 62.94 21.56 62.95 21.43 62.95 C21.3 62.95 21.17 62.96 21.03 62.96 C20.9 62.96 20.77 62.96 20.63 62.96 C20.5 62.97 20.37 62.97 20.23 62.97 C20.1 62.97 19.97 62.98 19.83 62.98 C19.7 62.98 19.57 62.98 19.43 62.98 C19.3 62.98 19.17 62.99 19.03 62.99 C18.9 62.99 18.77 63 18.63 63 C18.5 63.01 18.37 63.01 18.23 63.01 C18.1 63.02 17.97 63.02 17.83 63.03 C17.7 63.04 17.57 63.04 17.43 63.05 C17.3 63.06 17.17 63.07 17.03 63.08 C16.9 63.09 16.77 63.09 16.64 63.11 C16.5 63.12 16.37 63.13 16.24 63.14 C16.11 63.15 15.97 63.17 15.84 63.18 C15.71 63.2 15.58 63.22 15.44 63.24 C15.31 63.26 15.18 63.27 15.05 63.29 C14.92 63.31 14.79 63.34 14.66 63.37 C14.52 63.4 14.39 63.43 14.27 63.46 C14.14 63.49 14.01 63.53 13.88 63.56 C13.75 63.6 13.62 63.64 13.5 63.69 Z" fill="none" stroke="url(#mpct-midGrad)" stroke-width=".5" opacity=".30" filter="url(#mpct-b04)"/>
                                <g clip-path="url(#mpct-clipMid)">
                                    <rect x="-1" y="55" width="46" height="40" fill="url(#mpct-midGrad)"/>
                                    <ellipse cx="16.93" cy="68.27" rx="9.06" ry="6.63" transform="rotate(-14 16.93 68.27)" fill="#ee7a20" opacity="1" filter="url(#mpct-b26)"/>
                                    <ellipse cx="15.16" cy="67.3" rx="4.86" ry="3.76" fill="#e36a14" opacity="0.6" filter="url(#mpct-b26)"/>
                                    <ellipse cx="9.86" cy="77.69" rx="2.65" ry="5.75" fill="#dc8c4c" opacity="0.78" filter="url(#mpct-b20)"/>
                                    <ellipse cx="11.4" cy="79.23" rx="2.92" ry="3.54" fill="#d99a60" opacity="0.5" filter="url(#mpct-b20)"/>
                                    <ellipse cx="31.96" cy="67.52" rx="8.4" ry="5.66" transform="rotate(12 31.96 67.52)" fill="#a97f69" opacity="0.95" filter="url(#mpct-b26)"/>
                                    <ellipse cx="32.84" cy="66.5" rx="4.64" ry="2.92" fill="#946a56" opacity="0.4" filter="url(#mpct-b26)"/>
                                    <ellipse cx="35.93" cy="71.28" rx="3.54" ry="3.09" fill="#b58b75" opacity="0.5" filter="url(#mpct-b20)"/>
                                    <ellipse cx="23.12" cy="75.03" rx="7.29" ry="4.2" fill="#fdc08a" opacity="0.55" filter="url(#mpct-b26)"/>
                                    <ellipse cx="12.51" cy="72.16" rx="5.3" ry="4.86" transform="rotate(-15 12.51 72.16)" fill="#f08a2c" opacity="0.55" filter="url(#mpct-b26)"/>
                                    <ellipse cx="24.88" cy="80.12" rx="13.7" ry="2.65" fill="#fcd9b3" opacity="0.62" filter="url(#mpct-b20)"/>
                                    <ellipse cx="24.88" cy="77.91" rx="12.82" ry="1.99" fill="#fde1be" opacity="0.45" filter="url(#mpct-b26)"/>
                                    <ellipse cx="38.5" cy="74.81" rx="2.43" ry="6.41" fill="#fbdcba" opacity="0.45" filter="url(#mpct-b20)"/>
                                    <ellipse cx="10.96" cy="78.88" rx="3.98" ry="2.87" fill="#f6c08e" opacity="0.45" filter="url(#mpct-b20)"/>
                                    <ellipse cx="24.44" cy="65.71" rx="14.37" ry="1.15" fill="#c8834c" opacity="0.42" filter="url(#mpct-b14)"/>
                                    <ellipse cx="24.44" cy="65.18" rx="13.04" ry="0.57" fill="#ad7040" opacity="0.4" filter="url(#mpct-b10)"/>
                                    <g fill="none" stroke-linecap="round">
                <path d="M16.6 77.2Q16 77.9 15.1 78.4 M32.9 70.9Q33.6 70.9 34.1 70.8 M27.1 79.6Q27.4 80.4 27.4 81.2 M26.2 81.9Q26.4 82.7 26.9 83.4 M38.7 73.6Q39.7 73.5 40.6 73.8 M35.6 70.7Q36.4 70.5 37.3 70.7 M24.9 82.7Q25.2 83.2 25 83.7 M9.5 71.3Q8.5 71.3 7.5 71 M16.5 77.7Q16 77.6 15.5 77.4 M19.3 63.5Q19.2 62.7 18.7 62 M10.8 79.5Q10.5 79.8 10.1 80 M38.4 71.3Q39.3 71.3 40.1 70.8 M34.9 71.3Q35.7 71.2 36.5 71.4 M31.2 71.4Q31.7 70.7 32.1 70 M37.3 69.9Q38.1 69.8 39 69.5 M28.4 73.8Q28.7 73.2 29.2 72.8 M39.4 78.4Q39.9 78.4 40.3 78.6 M18.8 65.4Q18.6 64.8 18.2 64.3 M15.6 67.2Q15.1 66.8 14.7 66.4 M25.7 77.6Q26 78 26.3 78.4 M34.7 64.1Q34.9 63.5 35.3 63.1 M12.5 73.9Q12.1 74.1 11.7 73.8 M19.8 68Q19.1 67.8 18.6 67.3 M9.3 78.3Q8.7 78.4 8.2 78.7 M31.9 76.4Q32.8 76.8 33.8 76.8" stroke="#fff0d8" stroke-width="0.11" opacity="0.18"/>
                <path d="M7.1 74.9Q6.1 75 5.3 75.5 M15.5 77.4Q15 77.9 14.3 78.2 M10.3 73.6Q9.9 73.3 9.5 73.1 M29.4 81.8Q29.3 82.8 29.7 83.7 M18.6 67.8Q18.3 67.2 17.9 66.7 M27.7 70.8Q28 70.2 28.6 69.7 M12.9 64.8Q12.5 64.1 12.2 63.4 M16 80.6Q15.4 80.5 15 80.8 M19.5 64Q19.4 63.4 19 62.9 M21.2 64.8Q21 64.2 20.6 63.7 M32.8 71Q32.9 70.5 33.3 70.2 M31.4 72.4Q32 72.1 32.6 71.9 M33.9 65.9Q34.9 65.7 35.8 65.4 M38.8 77.4Q39.4 77.3 40 77.2 M32.1 68.6Q32.9 68.3 33.6 68.1 M21.2 72.6Q20.7 72.4 20.1 72.2 M13 72Q12.6 71.9 12.1 72.1 M26.9 80Q27.8 80.4 28.5 81.1 M11.2 74Q10.6 74.3 10 74.4 M24.6 66.7Q24.7 66.1 25.2 65.6 M11.5 66.5Q10.5 66.6 9.6 66.4 M10.7 78.8Q10.1 78.6 9.6 78.9 M29.3 80.2Q30.1 80.7 30.5 81.4 M12.2 76.6Q11.7 76.5 11.2 76.1 M34.2 79.7Q34.7 79.9 35.2 80.1 M17 73.7Q16.2 73.9 15.4 74 M34.5 74.3Q34.9 74.2 35.3 73.9 M17.8 77.7Q17.1 77.6 16.4 77.9 M25.8 73.3Q26.1 72.6 26.3 71.9 M32.4 73.4Q32.8 73.3 33.3 73.3 M33.4 75.3Q34.3 75.3 35.1 75.4 M10.8 79Q10.1 79.1 9.3 79.3" stroke="#ffe4c4" stroke-width="0.11" opacity="0.18"/>
                <path d="M12.1 66.7Q11.8 66.4 11.4 66.3 M38.1 71.2Q39 71.1 39.8 71.1 M12.6 74.6Q12.1 74.7 11.7 74.6 M31.2 65.4Q31.7 64.8 32.1 64.2 M13.2 80.7Q12.7 80.7 12.3 81 M24.4 73.5Q24.3 73 23.8 72.8 M20.2 64Q19.8 63.7 19.4 63.3 M17.6 76.6Q16.8 77 15.9 77.5 M12.4 76.4Q11.8 76.5 11.2 76.8 M21.6 76.1Q20.9 76.5 20.2 76.6 M16.9 74.9Q16.2 75.1 15.6 75.5 M38.7 72.6Q39.4 72.4 40.2 72.3 M14.3 82.1Q13.9 82.4 13.5 82.5 M23.6 74.4Q22.8 74 22 73.4 M34.3 69.2Q35 68.8 35.5 68.1 M24.9 66.6Q24.6 65.8 24.4 65.1" stroke="#f3c093" stroke-width="0.08" opacity="0.09"/>
                <path d="M21.7 65.2Q21.7 64.4 21.6 63.6 M24.2 77.1Q23.5 77.8 22.9 78.6 M31.1 70.7Q31.8 70.3 32.4 69.6 M20.9 66.5Q20.5 65.7 20.5 64.8 M38.2 76.4Q39.1 76.6 40.1 76.7 M39.1 77.4Q40 77.1 41 77 M38.8 72.8Q39.3 72.7 39.8 72.6 M17.1 67.7Q16.6 67.1 15.9 66.8 M16.6 81.2Q15.8 81.5 14.9 81.4 M24.6 63.7Q24.6 62.9 24.3 62.3 M26 73.3Q26.6 72.6 26.9 71.8 M14.2 75.1Q13.6 75.4 13 75.4 M36.5 71.5Q37.4 71.5 38.3 71.6 M17.3 71Q17.1 70.6 16.8 70.2 M28.9 73.1Q29.6 72.6 30.3 72.2 M14.2 67.9Q13.6 67.4 13 66.8 M22.6 76.1Q21.8 76.3 21 76.3 M14.2 74.4Q13.6 74.4 13.2 74.1 M16.9 69.1Q16.5 68.7 16.1 68.4 M35.6 79.5Q36.1 79.9 36.7 80 M29.6 76.3Q30.1 76.5 30.5 76.8 M35.8 78.5Q36.4 78.8 36.9 79.1 M23.2 68.1Q23.1 67.3 23.3 66.6 M11.9 81.8Q11.1 81.7 10.3 81.7 M23.5 63.1Q23 62.5 22.8 61.7 M38.5 73.4Q39 72.9 39.6 72.6 M32.6 71.6Q33.3 71 34.1 70.5" stroke="#ffe4c4" stroke-width="0.08" opacity="0.18"/>
                <path d="M19.7 73.6Q19.2 73.5 18.7 73.6 M16.3 76.9Q15.8 77.3 15.2 77.4 M29.4 79.2Q30.2 79.2 31 79.5 M19.1 80Q18.7 80.5 18.4 81 M16.7 81Q16.3 81.3 15.8 81.2 M21.1 63.3Q21.3 62.4 21.3 61.4 M29.6 69.3Q29.9 68.4 30.6 67.7 M28 67.8Q28.5 67.1 28.5 66.3 M36.9 72.6Q37.4 72.5 37.7 72.3 M33.5 81.2Q33.9 81.8 34.4 82.4 M14.6 73.3Q13.9 73.5 13.2 73.4 M28.5 68.2Q29 67.3 29.4 66.5 M26.5 76Q27 76.5 27.5 76.9 M13.6 66.3Q12.8 65.8 11.9 65.6 M27.1 66.5Q27.2 65.7 27.5 65 M29.6 80.2Q30.4 80.7 31.3 80.9" stroke="#f3c093" stroke-width="0.11" opacity="0.13"/>
                <path d="M23.5 70.6Q23 69.9 22.5 69.3 M24.8 72.1Q25 71.4 25 70.7 M24.2 68.4Q24.4 67.6 24.7 66.9 M24.7 63.7Q24.4 62.9 24 62.1 M28.2 76.1Q28.6 76.5 29.1 76.6 M30.9 77.3Q31.5 77.4 31.9 77.8 M35.7 64.7Q36.6 64.2 37.4 63.7 M17.3 64.9Q17.1 64.1 16.5 63.5 M22.4 76.9Q21.8 77.1 21.3 77.2 M15.5 65.5Q15.1 65.3 14.6 65.1 M26.7 64.8Q27.1 64.2 27.6 63.7 M39.3 69.6Q39.9 69.5 40.4 69 M19.4 75.2Q19 75 18.7 74.7 M21.8 79.8Q21.5 80.1 21.1 80.4 M39.4 78.2Q40.1 77.8 41 77.6 M25.3 64.6Q25.7 63.9 26.2 63.1 M16.8 79.9Q16.3 80.3 15.7 80.4 M29.3 63.9Q30 63.4 30.4 62.8 M28.3 70.9Q28.3 70 28.4 69.2" stroke="#ffe4c4" stroke-width="0.08" opacity="0.13"/>
                <path d="M23.4 71.3Q23.4 70.9 23.3 70.5 M26 74.8Q26.9 74.6 27.8 74.4 M38 80.6Q38.5 80.7 39 80.6 M28.1 77.5Q28.6 77.9 28.8 78.4 M24.3 71Q24.1 70.4 24.3 69.8 M23 71.4Q22.6 70.7 22 70.1 M18.9 66Q18.4 65.6 17.9 65.1 M30.9 68.7Q31.5 68.6 32.1 68.3 M12.3 78.8Q11.6 79.1 10.8 79.4 M28.4 65.7Q29.1 65.1 29.6 64.3 M36.9 80.6Q37.5 81.1 38.4 81.3 M30.5 65.2Q31 64.5 31.8 64.1 M29.3 68Q29.4 67.4 29.7 66.8 M13.2 74.1Q12.2 73.9 11.3 73.9 M20.4 77.4Q19.6 77.7 18.8 77.7 M24.9 77.8Q25.2 78.7 25.6 79.5 M28.6 71Q28.9 70.3 29.4 69.7 M11.2 81Q10.7 81.3 10.2 81.4 M31.2 63.4Q31.3 62.7 31.7 62 M36.7 70.4Q37.7 70.1 38.5 69.6 M31.8 76.6Q32.4 77 32.9 77.4 M15.4 76.1Q14.5 75.8 13.6 75.8 M10.7 75.8Q9.9 75.4 9 75.2 M17.2 65Q17 64.6 17.1 64.1 M12.8 79.5Q12.3 79.7 11.9 80.1 M25.5 69Q25.7 68.5 25.6 67.9 M30.9 70.6Q31.7 70.3 32.5 70 M32.2 73.5Q32.8 73.3 33.4 73.4 M35.2 75.3Q35.6 75 36.2 75.1 M29.4 66Q30.1 65.5 30.7 65.1 M33.7 75.5Q34.3 75.6 34.9 75.8 M8.8 70.2Q7.8 70.1 6.9 70.3 M8.8 75.3Q8.3 74.9 7.8 74.7 M23.3 70.3Q23.1 69.3 23.1 68.3" stroke="#fff0d8" stroke-width="0.08" opacity="0.13"/>
                <path d="M14.8 67Q14.3 66.8 13.9 66.3 M10.3 77.9Q9.9 78.2 9.4 78.3 M34.5 75.3Q35.5 75.5 36.4 76 M22.5 66.5Q22.5 66 22.3 65.6 M24.1 77.2Q24.3 77.7 24 78.2 M35.1 75.7Q36 75.7 36.9 75.5 M8.5 69.2Q7.7 69.6 6.8 69.5 M34.5 71.1Q35.3 70.7 36 70.2 M35.2 80.5Q35.9 81.1 36.6 81.6 M15 74.9Q14.3 75.2 13.5 75.5 M9.5 78.9Q8.5 78.9 7.6 78.5 M16.4 80.3Q15.8 80.9 15.3 81.5 M40.2 74.6Q41.1 74.4 42 74.1 M28.9 63.1Q29.6 62.4 30.2 61.6 M38.2 67.4Q38.7 67.5 39.2 67.3 M40 77.2Q40.5 76.8 41.2 76.7 M18.7 64.4Q18.6 63.7 18.3 62.9 M15.8 79.5Q15.2 79.6 14.6 80 M16 69.6Q15.5 69.3 14.9 69.4 M37 76.6Q37.8 76.9 38.7 77.4 M22.5 78.3Q22.2 78.5 21.8 78.6 M39.4 72Q39.9 71.7 40.4 71.7 M29.9 64.5Q30.4 63.8 31 63.3 M36.4 81.7Q37.1 82.1 37.8 82.3" stroke="#fff0d8" stroke-width="0.08" opacity="0.18"/>
                <path d="M17.3 69.8Q16.8 69.2 16.7 68.3 M12.3 66.4Q11.9 66.1 11.7 65.6 M22.2 76.4Q21.8 76.4 21.4 76.3 M16.7 72.8Q15.9 72.4 15.3 71.6 M28.1 67.7Q28.8 67 29.2 66.2 M22.2 63.2Q22 62.6 21.7 62.1 M25.9 79.1Q26.2 79.8 26.5 80.5 M9.4 73.1Q8.5 72.9 7.6 72.9 M18.7 70Q18.1 69.4 17.8 68.6 M12.1 79.2Q11.6 79.2 11.2 78.9 M25.1 64.8Q25.5 63.9 25.8 63 M9.4 77.9Q8.8 77.9 8.3 78.2 M33.7 68.5Q34.4 67.9 35.2 67.5 M32.3 64.7Q32.7 64.1 33.3 63.7 M34.1 66.3Q34.8 65.8 35.5 65.2 M29.2 69.2Q29.6 68.3 29.8 67.3 M17.4 73.2Q16.9 72.7 16.4 72.3 M28.3 76.5Q28.6 76.8 29 76.9 M8.7 79.7Q8 79.7 7.3 80.1 M37.4 69.3Q38 69.3 38.6 69.1" stroke="#de9a63" stroke-width="0.08" opacity="0.13"/>
                <path d="M32 80.2Q32.5 80.1 33.1 80.3 M30.9 71.6Q31.4 71.4 31.9 71 M26.1 63.1Q26.3 62.8 26.4 62.4 M34.4 70.9Q35.2 70.6 35.8 70.1 M15.1 74.2Q14.6 74.4 14 74.3 M21 70.1Q20.7 69.1 20.4 68.2 M35.7 77.8Q36.2 77.6 36.8 77.8 M25.2 82.4Q25.6 83 25.8 83.7 M32.9 74.4Q33.5 74.4 34.1 74.7 M20.3 67.7Q20.2 66.8 19.8 66 M15.4 72.9Q14.8 72.6 14.3 72.1 M11 69.2Q10.4 68.9 9.7 68.8 M10.1 68Q9.6 67.8 9.2 67.5 M12.8 79.5Q12.2 79.8 11.8 80.3 M28.6 72.4Q28.9 72 29.5 71.8 M27.5 81.3Q27.8 81.6 28.1 81.8 M38.6 78.1Q39.2 78.5 39.8 78.7 M15.8 65Q15.1 64.7 14.5 64.2 M21.9 77.1Q21.2 77.3 20.4 77.5 M25.6 74.2Q26.1 73.5 26.3 72.7 M33.3 78Q33.9 78.1 34.5 78 M24.6 80.3Q24.4 80.9 24.5 81.5 M11.6 75Q11 74.9 10.4 74.6 M17.5 77.2Q16.9 77.8 16.1 78.2 M19.6 65.9Q19.3 65.1 19 64.4 M8.9 72.2Q8 72.1 7.1 71.7 M24.2 81.4Q24.2 82.1 24 82.7 M24.3 74.4Q24.5 73.9 24.3 73.5 M18.5 74.5Q18 74.5 17.5 74.3 M31.5 70Q32.2 69.5 32.8 68.7 M25 68.7Q24.9 67.9 24.8 67.1 M16.8 67.1Q16.7 66.5 16.5 65.9 M33 79.9Q33.7 80.2 34.3 80.8 M12.2 68Q11.9 67.5 11.6 67" stroke="#ffe4c4" stroke-width="0.11" opacity="0.13"/>
                <path d="M33.4 67.4Q33.9 66.9 34 66.2 M13.1 71.2Q12.7 71.1 12.3 70.9 M29.2 80.5Q29.7 80.6 30.2 80.9 M14.3 68.2Q13.3 68.1 12.5 67.8 M23.8 71.7Q23.8 71.1 23.9 70.5 M25.8 69.7Q25.9 69.3 26 68.9 M21.5 78.4Q21 78.8 20.9 79.3 M25.8 67.1Q25.8 66.6 26.2 66.4 M9.8 72.3Q9.2 72.2 8.8 71.9 M16 79.3Q15.6 79.2 15.1 79.3 M9.5 70Q8.6 69.6 7.7 69.3 M10 67.3Q9.2 67 8.4 66.6 M13.9 65.2Q13.4 64.6 13.1 63.8 M23.8 81.3Q23.5 81.7 23.1 82 M19.7 65Q19.2 64.6 18.6 64.3 M37.2 74.4Q38 74.4 38.7 74.5 M36 70.6Q36.3 70.3 36.6 70 M36.4 70.9Q37.1 70.7 37.8 70.4 M22 63.5Q21.8 62.7 21.6 61.8 M26.7 81.4Q27.4 82.1 27.9 82.9" stroke="#eab07c" stroke-width="0.08" opacity="0.09"/>
                <path d="M16.3 64.6Q16.1 64 16 63.4 M18.7 79.9Q18.2 80.5 17.6 81 M21.3 64.9Q20.8 64.2 20.6 63.5 M34.8 76.3Q35.2 76.2 35.7 75.9 M8.1 72.4Q7.3 72.3 6.5 72.3 M33.6 66.6Q34 66.1 34.1 65.5 M10 77.4Q9.3 77.3 8.7 77 M15.9 74Q15.1 73.5 14.5 72.9 M13.8 64.7Q13.1 64.5 12.4 64.3 M11.8 75.8Q11.3 75.9 10.8 75.9 M34.8 70.6Q35.3 70.6 35.8 70.5 M17.2 80Q16.6 80.4 16 80.8 M33.8 63.5Q34.2 63.1 34.5 62.6 M26.7 80.5Q26.5 81.5 26.6 82.5" stroke="#de9a63" stroke-width="0.11" opacity="0.09"/>
                <path d="M36 71Q36.5 70.9 37.1 70.8 M27.4 79.9Q27.6 80.4 27.8 80.8 M21 75.6Q20.2 75.1 19.3 74.9 M15.3 80.4Q14.7 81 14.4 81.7 M16.5 80.9Q16.3 81.2 16.1 81.6 M32.3 78.2Q32.9 78.4 33.6 78.5 M18.2 79.9Q17.7 80.6 17.1 81.3 M25.6 78.4Q25.9 79.1 26.1 79.8 M38.2 71.1Q38.9 70.9 39.5 70.5 M17.2 67.3Q16.7 67 16.3 66.7 M13.3 69.6Q12.5 69.2 11.6 69 M26.3 78.4Q26.9 79.2 27.1 80.1 M14.3 65.4Q13.9 64.7 13.7 63.9 M36.6 78.2Q37 78.5 37.4 78.6 M19.6 77.8Q19.3 78 19.1 78.4 M38.8 76Q39.6 75.7 40.4 75.8 M29.5 75.5Q30.2 76.1 31.1 76.2 M10.5 68.9Q9.8 68.8 9.1 68.7 M15.2 69.3Q14.9 68.9 14.4 68.8 M10.5 80.6Q9.6 81 8.6 81.1 M25.5 77.3Q26 77.7 26.4 78.3" stroke="#fff0d8" stroke-width="0.11" opacity="0.13"/>
                <path d="M23.1 77.5Q22.3 77.7 21.7 78.3 M24.4 67.2Q24.4 66.4 24 65.7 M19.5 69.5Q18.8 69.4 18.2 69 M20.9 71.9Q20.8 71.2 20.5 70.5 M15.4 66.3Q14.6 66.1 13.9 65.8 M34.1 80.2Q34.6 80.6 35.1 80.8 M33.2 75.5Q34.1 75.6 34.9 75.4 M7.9 77.2Q7.3 77.3 6.8 77.7 M9.9 69.9Q9.5 69.5 9 69.2 M39.7 74.8Q40.5 74.8 41.2 74.9 M36.8 67Q37.7 66.6 38.4 65.9 M19.4 75.8Q18.7 76.1 18.1 76.4 M24.6 80.4Q24.8 80.9 24.8 81.4 M21.8 71.9Q21 71.5 20.3 70.9 M26.4 80.1Q26.6 80.5 26.8 80.9 M20.4 78.9Q20 79.2 19.6 79.4 M36.1 79Q36.9 79.3 37.7 79.4 M28.5 68.8Q28.8 68.4 29.2 68.1 M40.3 74.5Q41.1 74.4 41.8 74.1" stroke="#f3c093" stroke-width="0.11" opacity="0.09"/>
                <path d="M31.2 79.7Q31.7 79.8 32.2 79.9 M32.4 65.1Q32.9 64.5 33.2 63.8 M16.4 75.9Q15.5 75.8 14.5 75.8 M25.9 70.9Q26.4 70.2 26.8 69.4 M36 73.9Q36.6 73.9 37.1 73.9 M11.4 68.5Q10.9 68.6 10.5 68.3 M28.6 74.1Q29.1 74.2 29.6 74.1 M37.5 78.5Q38.1 78.8 38.8 78.7 M20.8 81Q20.4 81.4 20.1 82 M16.2 65.5Q15.8 65.3 15.3 65.1 M14.9 71.9Q14.6 71.4 14.1 71.2 M32.7 74.4Q33.6 74.2 34.5 74.1 M10.4 70.8Q9.5 71.1 8.6 70.9" stroke="#eab07c" stroke-width="0.08" opacity="0.13"/>
                <path d="M30.2 71.7Q30.8 71.5 31.2 71.1 M28.5 63Q28.5 62.4 28.5 61.8 M39.6 76Q40.3 76.2 40.8 76.6 M28.4 72.3Q28.7 71.4 29.1 70.5 M23.5 78.6Q22.7 78.9 22.1 79.5 M38.2 75.5Q38.9 75.2 39.7 75.2 M15.5 64.4Q14.9 63.9 14.2 63.8 M36.8 72.7Q37.6 72.7 38.3 72.8 M14.8 69.9Q14.2 70.1 13.6 69.9 M39.1 72.6Q39.7 72.3 40.3 72 M18.3 68.4Q17.9 67.9 17.7 67.3 M11.3 81.6Q10.8 81.4 10.3 81.6 M12.9 74.3Q12.4 73.9 11.8 73.6" stroke="#eab07c" stroke-width="0.11" opacity="0.09"/>
                <path d="M13.3 70.4Q12.9 70.3 12.4 70.5 M25.6 64Q25.9 63.3 26.2 62.6 M19.5 80.5Q18.5 80.8 17.8 81.4 M25.3 76.6Q25.4 77 25.3 77.4 M9 71.9Q8.1 71.8 7.4 72.2 M12.2 73Q11.3 73.3 10.3 73.3 M34.9 79.6Q35.7 79.5 36.4 79.4 M38.7 68.2Q39 67.9 39.3 67.5 M19.1 80.4Q18.7 81 18.5 81.7 M19 69.2Q18.7 68.6 18.7 68 M35 64Q35.3 63.5 35.2 63 M16.6 79.9Q16.3 80.2 16 80.5 M24.4 82.6Q24.4 83.3 24.5 83.9 M35.2 68.6Q36.2 68.5 37.1 68.5" stroke="#de9a63" stroke-width="0.11" opacity="0.13"/>
                <path d="M21.2 75.5Q20.6 75.4 20.1 75 M13.9 66.7Q13.8 65.8 13.3 65.1 M21.4 81.4Q21.2 81.8 20.8 82.2 M30 81.8Q30.7 82.2 31.1 82.9 M15.8 63.4Q15.4 63.1 14.9 62.9 M26.3 72.6Q26.6 72.1 27.2 71.9 M34.6 68.6Q35.4 68.3 35.9 67.7 M23.8 67.8Q23.6 67.1 23.5 66.3 M7.8 75.6Q7 75.8 6.3 75.9 M35.7 71.2Q36.1 70.6 36.6 70.2 M18.6 73.1Q18.2 72.7 17.8 72.4 M10.5 69.4Q10 69.3 9.7 68.8 M21.3 67.6Q20.8 66.8 20.4 65.9 M33.6 72.8Q34 72.7 34.4 72.6 M38.3 72Q38.9 71.7 39.6 71.8 M22.3 78.5Q22.3 79 22 79.4 M10 68.6Q9.5 68.1 9 67.5 M10.3 73.3Q9.6 73.1 8.9 73.1" stroke="#de9a63" stroke-width="0.08" opacity="0.09"/>
                <path d="M14.8 70.7Q14.1 70.2 13.3 70.2 M8.8 70.8Q8.3 70.6 7.8 70.8 M21.1 80.1Q20.9 80.6 20.5 81 M34.3 66.7Q35.1 66.6 35.9 66.3 M37.9 66.8Q38.7 66.2 39.2 65.4 M23.9 77.4Q23.7 78.1 23.5 78.8 M15.8 80.4Q15.2 80.6 14.8 81 M37.2 70Q38 69.9 38.7 69.5 M36.2 64Q36.7 63.7 37 63.2 M33.3 71.1Q33.9 70.4 34.4 69.6 M10 76.8Q9.3 76.9 8.5 76.7 M19.7 63.1Q19.8 62.4 19.9 61.7 M13.5 63.8Q12.9 63.2 12.1 63" stroke="#eab07c" stroke-width="0.11" opacity="0.13"/>
                <path d="M30.3 67.4Q30.3 66.9 30.4 66.4 M13.6 82.5Q13.1 82.5 12.7 82.7 M9.1 80.8Q8.4 81.1 7.8 81.7 M22.7 73.8Q22.2 73.2 22 72.4 M29.1 65.9Q29.6 65.5 29.8 65 M30.5 77.7Q31 78.2 31.5 78.6 M18.4 78.8Q17.8 78.8 17.3 79.2 M26.5 65.9Q26.7 65.2 26.5 64.4" stroke="#f3c093" stroke-width="0.08" opacity="0.13"/>
                </g>
                                    <rect x="-1" y="40" width="46" height="55" filter="url(#mpct-grain)" opacity=".18"/>
                                    <rect x="-1" y="40" width="46" height="55" filter="url(#mpct-grainL)" opacity=".18"/>
                                </g>
                                <g fill="none" stroke-linecap="round">
                <path d="M13.6 63.8Q13.3 63.8 13.2 63.5 M13.6 63.8Q13.4 63.6 13.3 63.4 M11.1 65.8Q10.8 65.6 10.9 65.4 M10.3 66.7Q10 66.6 9.7 66.6 M10 67Q9.7 66.8 9.7 66.4 M8.9 68.6Q8.8 68.4 8.5 68.5 M14.9 63.5Q15 63.2 14.9 63 M13.7 63.8Q13.8 63.5 13.6 63.3" stroke="#e0792c" stroke-width="0.11" opacity="0.78"/>
                <path d="M13.6 63.8Q13.5 63.5 13.3 63.2 M7.6 72.1Q7.4 72.1 7.2 72.1 M7.6 72.1Q7.2 72 6.9 72.1 M7.5 72.3Q7.2 72.5 7 72.2 M7.3 73.5Q7.1 73.2 6.7 73.2 M17.2 63.2Q17.2 62.9 17.4 62.6 M17.2 63.2Q17 63.1 17.1 62.8 M17 63.2Q16.9 63 16.7 62.8 M15.3 63.4Q15 63.2 15.1 62.9 M15.1 63.5Q15 63.1 14.8 63.1" stroke="#f49040" stroke-width="0.09" opacity="0.45"/>
                <path d="M13.4 63.9Q13.2 63.9 13.1 63.7 M12.8 64.2Q12.7 63.9 12.5 63.6 M12.7 64.2Q12.4 64.2 12.4 64 M11.8 64.7Q11.6 64.5 11.7 64.3 M11 66Q10.7 65.8 10.7 65.5 M10.8 66.1Q10.8 65.8 10.5 65.7 M10.3 66.7Q10 66.6 9.8 66.4 M9.7 67.3Q9.4 67.2 9.3 66.9 M9 68.5Q8.8 68.6 8.6 68.4 M7.7 71.7Q7.6 71.5 7.2 71.4 M7.4 73.3Q7.1 73.4 6.7 73.3 M16.4 63.3Q16.4 62.9 16.2 62.7 M14.1 63.7Q14.1 63.3 13.8 63.1 M14.1 63.7Q14.1 63.4 13.9 63.1" stroke="#e0792c" stroke-width="0.09" opacity="0.78"/>
                <path d="M13.4 63.9Q13.3 63.7 13.3 63.4 M10.5 66.4Q10.3 66.2 10.5 66 M10 67Q9.7 66.8 9.4 66.7 M9.7 67.3Q9.5 67.3 9.2 67.3 M8.8 69Q8.6 69.1 8.4 69 M8.2 70.3Q7.9 70.4 7.5 70.2 M8 70.8Q7.7 70.6 7.7 70.4 M7.5 72.3Q7.4 72.2 7.3 72.1 M7.4 73.3Q7.3 73 6.9 72.9 M7.3 74.1Q7.2 73.8 6.8 73.7 M7.3 74.3Q6.9 74.2 6.7 74 M7.2 75.3Q7.1 75.5 6.9 75.4 M7.2 75.7Q6.9 75.5 6.7 75.3 M15.7 63.4Q15.6 63.2 15.6 63 M15.1 63.5Q14.8 63.3 14.8 63 M13.9 63.7Q14.1 63.5 13.9 63.3" stroke="#f49040" stroke-width="0.11" opacity="0.62"/>
                <path d="M13.4 63.9Q13.2 63.8 13.1 63.6 M13 64.1Q13.2 63.8 13 63.5 M11.5 64.9Q11.3 64.7 11 64.7 M8.7 69.2Q8.5 69.2 8.3 69.2 M8.6 69.4Q8.4 69.2 8.2 69.1 M7.4 72.9Q7.2 73.1 6.9 73.1 M7.2 75.9Q6.9 75.9 6.8 76.2 M15.7 63.4Q15.7 63 15.6 62.7 M13.9 63.7Q13.6 63.7 13.6 63.4" stroke="#e0792c" stroke-width="0.07" opacity="0.78"/>
                <path d="M13.2 64Q13 63.7 13 63.4 M9.2 68.1Q9 67.9 8.9 67.7 M8.7 69.2Q8.3 69.1 8.2 68.8 M8.3 70.1Q8.2 69.7 7.8 69.7 M7.7 71.6Q7.5 71.4 7.2 71.5 M17.4 63.2Q17.3 63 17.4 62.8 M15.3 63.4Q15.3 63.2 15.1 63 M14.5 63.6Q14.2 63.5 14.1 63.2" stroke="#eb8434" stroke-width="0.09" opacity="0.45"/>
                <path d="M13.2 64Q13 63.6 12.9 63.2 M12.8 64.2Q12.5 64.1 12.1 64 M11.5 65.1Q11.1 65.2 10.7 65.3 M11.4 65.3Q11.2 64.8 11 64.4 M10.4 66.6Q10.1 66.4 9.7 66.3 M10.1 66.8Q10 66.5 10 66.1 M9.2 68.1Q9.1 67.7 9 67.3 M8.4 69.9Q8 69.9 7.6 69.9 M7.8 71.4Q7.4 71.3 6.9 71.2 M7.5 72.5Q7.1 72.4 6.6 72.2 M7.5 72.7Q7 72.8 6.4 72.8 M7.4 73.1Q7 72.8 6.6 72.4 M16.1 63.3Q15.9 62.8 15.7 62.4 M15.9 63.3Q15.6 63.1 15.3 62.9 M14.7 63.5Q14.5 63.2 14.2 62.9" stroke="#eb8434" stroke-width="0.08" opacity="0.32"/>
                <path d="M13.2 64Q13.1 63.6 12.8 63.7 M11.5 64.9Q11.4 64.8 11.3 64.6 M9.9 67.1Q9.5 67 9.5 66.6 M9.5 67.6Q9.4 67.3 9.2 67.4 M9.1 68.3Q8.9 68.3 8.8 68.2 M9 68.5Q9 68.1 8.6 68 M7.4 72.9Q7.2 73.1 6.8 73.1 M7.4 73.3Q7.1 73.3 6.9 73.3 M7.2 75.7Q6.9 75.8 6.7 76 M7.2 75.9Q7 76 6.8 76 M16.6 63.3Q16.9 63.1 16.9 62.7" stroke="#f49040" stroke-width="0.09" opacity="0.78"/>
                <path d="M13.2 64Q13.3 63.7 13.1 63.5 M12.1 64.5Q12 64.3 11.9 64.1 M12.1 64.5Q11.8 64.6 11.6 64.3 M11.7 64.8Q11.5 64.5 11.2 64.5 M9 68.5Q8.8 68.4 8.7 68.2 M8.9 68.6Q8.8 68.4 8.5 68.5 M8.9 68.6Q8.8 68.5 8.6 68.4 M7.9 71.2Q7.6 71 7.4 71.1 M7.8 71.4Q7.5 71.4 7.3 71.3 M7.5 72.5Q7.3 72.5 7.1 72.5 M17.2 63.2Q17.5 62.9 17.3 62.6 M16.8 63.3Q16.7 62.9 16.5 62.8 M16.4 63.3Q16.4 63.1 16.5 62.9 M15.9 63.3Q15.6 63.2 15.4 62.8 M15.5 63.4Q15.3 63.2 15.2 63.1" stroke="#e0792c" stroke-width="0.11" opacity="0.45"/>
                <path d="M13 64.1Q12.8 64 12.8 63.7 M11.5 65.1Q11.4 64.8 11.1 64.6 M10.8 66.1Q10.6 66 10.3 65.9 M9.9 67.1Q9.6 66.9 9.7 66.6 M9.7 67.3Q9.5 67.2 9.4 67 M8.7 69.2Q8.6 68.9 8.4 69 M7.7 71.6Q7.6 71.7 7.3 71.7 M7.5 72.3Q7.2 72.4 7 72.1 M7.2 74.7Q6.9 74.6 6.6 74.5 M16.8 63.3Q16.6 63.1 16.5 62.9" stroke="#f49040" stroke-width="0.07" opacity="0.62"/>
                <path d="M13 64.1Q12.8 63.6 12.6 63.1 M12.3 64.4Q12 64.1 11.8 63.9 M11.5 64.9Q11.4 64.6 11.2 64.2 M10.7 66.3Q10.2 66.2 9.6 66.1 M10.5 66.4Q10.5 66 10.5 65.6 M9.7 67.3Q9.4 67.3 9 67.4 M8.2 70.3Q7.7 70.2 7.3 70.1 M8 70.8Q7.8 70.5 7.6 70.3 M7.6 71.9Q7.3 71.6 6.9 71.3 M7.6 72.1Q7.2 72.1 6.8 72.1 M7.3 73.5Q6.9 73.2 6.5 72.9 M7.3 74.1Q6.8 74 6.3 74 M7.3 74.1Q7.1 73.8 6.9 73.5 M7.2 75.7Q7 75.9 6.8 76.2" stroke="#f49040" stroke-width="0.08" opacity="0.32"/>
                <path d="M13 64.1Q13 63.8 12.8 63.7 M12.5 64.3Q12.3 64.1 12.5 64 M11.8 64.7Q11.8 64.4 11.7 64 M11.5 64.9Q11.5 64.6 11.2 64.6 M10.1 66.8Q10 66.7 9.9 66.5 M10 67Q10 66.8 9.8 66.6 M9.3 67.9Q9.1 67.8 8.9 67.9 M7.7 71.7Q7.4 71.6 7.3 71.8 M7.3 73.7Q7 73.6 6.8 73.4" stroke="#eb8434" stroke-width="0.07" opacity="0.62"/>
                <path d="M12.8 64.2Q12.7 63.9 12.7 63.7 M10.4 66.6Q10.3 66.2 9.9 66.1 M10.4 66.6Q10.1 66.6 9.8 66.4 M10.1 66.8Q10.2 66.7 10 66.4 M8 70.6Q7.9 70.3 7.6 70.3 M7.9 71Q7.7 70.9 7.6 70.7 M7.5 72.5Q7.2 72.5 6.9 72.4 M7.3 73.9Q7.1 74 6.8 74 M7.3 73.9Q7 73.7 6.9 73.5 M7.2 75.1Q7 75.1 6.8 75 M16.3 63.3Q16.3 63 16.4 62.8 M15.9 63.3Q15.6 63.2 15.6 62.9 M14.7 63.5Q14.7 63.2 14.5 63.2" stroke="#eb8434" stroke-width="0.11" opacity="0.62"/>
                <path d="M12.8 64.2Q12.6 64.2 12.5 64 M11.5 65.1Q11.1 65.2 10.9 64.9 M10.3 66.7Q10 66.6 10 66.3 M8.9 68.8Q8.8 68.5 8.5 68.5 M8.8 69Q8.6 69 8.4 69 M7.7 71.7Q7.4 71.9 7.1 71.9 M7.2 75.9Q7 75.8 6.7 75.9 M15.1 63.5Q15.1 63.2 15.2 62.9 M13.7 63.8Q13.7 63.6 13.5 63.4" stroke="#eb8434" stroke-width="0.07" opacity="0.45"/>
                <path d="M12.7 64.2Q12.5 64 12.3 64 M12.5 64.3Q12.6 64.1 12.3 63.8 M12.3 64.4Q12 64.3 12 63.9 M10.7 66.3Q10.4 66 10.1 66.2 M8.6 69.4Q8.3 69.3 8.3 69.1 M7.9 71Q7.8 70.8 7.5 70.7 M7.3 73.7Q7.2 73.5 7 73.5 M7.2 75.3Q6.9 75.3 6.8 75 M15.7 63.4Q15.7 63.1 15.8 62.8" stroke="#f49040" stroke-width="0.11" opacity="0.45"/>
                <path d="M12.7 64.2Q12.7 63.9 12.8 63.6 M11.3 65.4Q11 65.6 10.8 65.4 M11.3 65.4Q11.3 65.2 11 65.1 M10.8 66.1Q10.6 66 10.6 65.8 M8.2 70.3Q8.1 70 7.9 69.8 M8.1 70.4Q8 70.3 7.9 70.1 M14.9 63.5Q14.7 63.2 14.5 63.1 M14.5 63.6Q14.5 63.3 14.5 63" stroke="#eb8434" stroke-width="0.09" opacity="0.62"/>
                <path d="M12.5 64.3Q12.4 64 12.1 64 M11.7 64.8Q11.4 64.6 11.6 64.4 M11.4 65.3Q11.4 65 11.2 64.9 M11.1 65.8Q10.8 65.6 10.5 65.7 M10.1 66.8Q10 66.5 9.7 66.5 M8 70.8Q7.9 70.6 7.6 70.5 M7.9 71.2Q7.8 71 7.6 70.9 M7.5 72.7Q7.2 72.8 6.9 72.6 M7.4 73.1Q7.1 73.2 7 73 M7.3 74.3Q7 74.4 6.8 74.2 M7.2 75.5Q7 75.7 6.7 75.8 M16.4 63.3Q16.7 63.2 16.7 62.9" stroke="#eb8434" stroke-width="0.11" opacity="0.45"/>
                <path d="M12.3 64.4Q12.4 64.1 12.3 63.9 M12.1 64.5Q12 64.2 11.7 64.1 M11.2 65.6Q11.2 65.4 11 65.2 M10.7 66.3Q10.7 66 10.6 65.7 M8.9 68.8Q8.8 68.5 8.4 68.4 M8.8 69Q8.6 68.8 8.4 68.7 M7.9 71.2Q7.8 70.9 7.5 70.8 M7.3 73.5Q7.1 73.5 6.8 73.6 M7.2 74.5Q7 74.2 6.6 74.3 M16.3 63.3Q16.1 63.2 16 63 M15.9 63.3Q16 63.2 15.9 63" stroke="#e0792c" stroke-width="0.07" opacity="0.62"/>
                <path d="M12.3 64.4Q12.2 64.1 11.9 64 M10.5 66.4Q10.6 66.2 10.4 66.1 M9.5 67.6Q9.6 67.3 9.3 67 M8.5 69.5Q8.3 69.4 8.1 69.3 M8 70.8Q7.7 70.6 7.3 70.6 M7.6 71.9Q7.3 71.9 7.1 72.1 M7.3 74.1Q7.1 73.9 6.9 74 M14.5 63.6Q14.5 63.3 14.4 63.1 M14.3 63.6Q14.6 63.5 14.6 63.1" stroke="#f49040" stroke-width="0.07" opacity="0.45"/>
                <path d="M12 64.6Q12.1 64.3 11.9 64 M9.2 68.1Q9 68.1 8.7 68.1 M8.5 69.5Q8.2 69.3 7.9 69.5 M8.4 69.7Q8.3 69.6 8.1 69.6 M7.3 73.5Q7.1 73.5 7 73.5 M7.2 74.9Q6.9 74.9 6.7 74.7 M7.2 75.7Q7 75.7 6.8 75.8 M14.7 63.5Q14.8 63.2 14.7 62.9" stroke="#f49040" stroke-width="0.07" opacity="0.78"/>
                <path d="M12 64.6Q11.8 64.5 11.6 64.3 M11.4 65.3Q11.3 64.9 10.9 64.8 M9.6 67.4Q9.5 67.1 9.1 67.1 M9.4 67.8Q9.1 67.9 8.8 67.8 M8.5 69.5Q8.3 69.3 7.9 69.3 M7.6 71.9Q7.4 71.9 7.2 71.7 M7.4 73.1Q7.4 72.8 7 72.7 M7.2 74.5Q7 74.5 6.9 74.7 M7.2 75.3Q6.9 75.4 6.6 75.4" stroke="#f49040" stroke-width="0.09" opacity="0.62"/>
                <path d="M12 64.6Q11.7 64.5 11.7 64.2 M9.9 67.1Q9.7 67 9.6 66.8 M9.6 67.4Q9.4 67.2 9.2 67.2 M8.1 70.4Q7.8 70.3 7.6 70.1 M7.9 71Q7.6 71.1 7.3 71 M7.8 71.4Q7.4 71.3 7.2 71.5 M7.4 73.1Q7.2 73.3 6.9 73.1 M7.3 74.3Q7 74.1 6.7 74.1 M7.2 74.5Q6.9 74.5 6.7 74.3 M15.5 63.4Q15.5 63.1 15.5 62.9 M14.1 63.7Q14 63.3 13.7 63.1" stroke="#e0792c" stroke-width="0.11" opacity="0.62"/>
                <path d="M11.8 64.7Q11.7 64.4 11.5 64.2 M9.4 67.8Q9.3 67.5 9.1 67.4 M9.1 68.3Q8.8 68.2 8.6 68.3 M9.1 68.3Q8.8 68.2 8.6 67.9 M8.4 69.9Q8.1 69.8 7.9 69.7 M8.3 70.1Q8.3 69.8 8 69.6 M7.2 74.7Q7 74.6 6.8 74.7 M7.2 75.1Q7 74.9 6.7 75 M17.4 63.2Q17.3 63 17.4 62.8" stroke="#e0792c" stroke-width="0.09" opacity="0.45"/>
                <path d="M11.8 64.7Q11.5 64.2 11.2 63.8 M8.9 68.8Q8.5 68.4 8.1 68.1 M8.6 69.4Q8.2 69.2 7.8 69.1 M7.3 74.3Q6.8 74 6.3 73.8 M7.2 74.5Q6.9 74.4 6.5 74.3 M15.9 63.3Q15.9 63 16 62.6 M15.5 63.4Q15.2 63.1 14.9 62.8 M13.7 63.8Q13.6 63.4 13.4 63" stroke="#e0792c" stroke-width="0.08" opacity="0.32"/>
                <path d="M11.7 64.8Q11.4 64.7 11.4 64.4 M11 66Q10.7 66.1 10.5 65.8 M9.5 67.6Q9.3 67.6 9.1 67.4 M8.4 69.7Q8.4 69.4 8 69.4 M7.7 71.6Q7.5 71.7 7.3 71.4 M7.2 74.7Q7.1 74.8 6.9 74.8 M7.2 75.1Q7 75 6.8 75 M16.1 63.3Q16.2 63 16.3 62.8 M14.9 63.5Q15 63.2 14.8 62.9" stroke="#e0792c" stroke-width="0.09" opacity="0.62"/>
                <path d="M11.5 65.1Q11.2 65 11 65.1 M11.2 65.6Q11.2 65.3 10.9 65.1 M9.4 67.8Q9.1 67.5 8.8 67.6 M9.3 67.9Q9.2 68.1 8.9 68 M8.4 69.9Q8.1 70 7.8 69.9 M8.3 70.1Q8 70.2 7.7 70.1 M8 70.6Q7.9 70.8 7.7 70.7 M7.2 74.9Q7 75.1 6.7 75 M17 63.2Q16.9 63 17.1 62.8 M17 63.2Q17.2 63 17.1 62.8 M16.8 63.3Q16.9 63 16.7 62.9 M16.3 63.3Q16.1 63 16.2 62.8 M16.1 63.3Q15.8 63 16 62.7 M15.5 63.4Q15.7 63.2 15.6 62.9" stroke="#eb8434" stroke-width="0.09" opacity="0.78"/>
                <path d="M11.4 65.3Q11.3 65 11 64.8 M11.3 65.4Q11.3 65.2 11 65.2 M10.7 66.3Q10.7 66 10.6 65.7 M9.6 67.4Q9.6 67.2 9.4 67 M7.6 72.1Q7.3 72 7 72 M7.3 73.9Q6.9 73.8 6.7 74.1 M7.3 74.1Q7 74.2 6.7 74.1 M7.2 75.5Q7.1 75.2 6.8 75.3 M16.1 63.3Q16.3 63.2 16.3 62.8 M14.3 63.6Q14.5 63.4 14.5 63.1 M14.3 63.6Q14.3 63.4 14.4 63.1" stroke="#f49040" stroke-width="0.11" opacity="0.78"/>
                <path d="M11.2 65.6Q10.9 65.5 11 65.2 M10.4 66.6Q10.3 66.4 10.2 66.1 M9.3 67.9Q9.2 67.6 8.8 67.5 M8.6 69.4Q8.5 69 8.2 68.9 M8.4 69.7Q8.3 69.4 8 69.4 M8.1 70.4Q7.8 70.4 7.6 70.1 M7.5 72.5Q7.2 72.3 6.9 72.4 M7.5 72.7Q7.2 72.6 7 72.4 M7.2 74.9Q7 74.7 6.6 74.6" stroke="#eb8434" stroke-width="0.11" opacity="0.78"/>
                <path d="M11.1 65.8Q10.8 65.8 10.7 65.5 M10.5 66.4Q10.4 66.2 10.4 66.1 M9.2 68.1Q9.1 68.3 8.8 68.1 M8.9 68.8Q8.6 68.7 8.5 68.5 M8 70.6Q7.8 70.4 7.7 70.2 M7.6 71.9Q7.4 71.9 7.2 71.8 M7.4 72.9Q7.1 72.8 6.9 73.1 M7.2 75.5Q6.9 75.4 6.8 75.2 M17.4 63.2Q17.2 63.1 17.3 62.8 M15.3 63.4Q15 63.2 15 62.9 M13.7 63.8Q13.5 63.7 13.5 63.4" stroke="#e0792c" stroke-width="0.07" opacity="0.45"/>
                <path d="M11 66Q10.9 65.6 10.5 65.5 M8.4 69.9Q8.1 69.9 8.1 69.7 M8.2 70.3Q8 70.4 7.7 70.3 M7.8 71.4Q7.5 71.2 7.1 71.2 M7.5 72.7Q7.3 72.9 7 72.8 M7.3 73.7Q7.1 73.9 6.7 73.8 M16.6 63.3Q16.4 63 16.3 62.7 M16.6 63.3Q16.9 63 16.8 62.7 M14.7 63.5Q14.7 63.2 14.4 63 M13.9 63.7Q13.7 63.6 13.7 63.4" stroke="#eb8434" stroke-width="0.07" opacity="0.78"/>
                <path d="M7.2 76.1Q7 76.2 6.8 76.1 M8.4 79.8Q8.1 80 7.9 79.8 M25.6 63Q25.4 62.9 25.5 62.7 M20.8 63.1Q20.7 62.8 20.9 62.5 M20.4 63.1Q20.4 62.9 20.6 62.7 M20.2 63.1Q20.4 62.8 20.3 62.5" stroke="#eaa671" stroke-width="0.11" opacity="0.62"/>
                <path d="M7.2 76.1Q6.9 76 6.6 76.3 M7.3 76.4Q7 76.5 6.9 76.3 M7.5 77.6Q7.3 77.7 7.2 77.8 M7.6 78Q7.6 78.2 7.3 78.3 M7.9 78.7Q7.7 78.9 7.6 79 M27.4 63Q27.3 62.8 27.2 62.7 M27 63Q27.1 62.7 27 62.4 M19.8 63.1Q19.6 63.1 19.6 62.8 M19.6 63.1Q19.6 62.8 19.8 62.5 M19.2 63.1Q19.2 62.9 19.4 62.8 M18.8 63.2Q18.9 62.9 18.8 62.6 M18 63.2Q18.1 62.9 18.1 62.7 M17.8 63.2Q17.9 62.9 18 62.7 M17.6 63.2Q17.7 62.9 17.4 62.8" stroke="#fbd5ae" stroke-width="0.07" opacity="0.62"/>
                <path d="M7.2 76.1Q7.1 75.8 6.8 75.9 M7.3 76.6Q7.1 76.9 6.7 76.8 M7.5 77.6Q7.4 77.4 7.1 77.5 M8.2 79.2Q7.9 79 7.5 79.2 M24 63.1Q24 62.8 24.2 62.7 M21.6 63.1Q21.6 62.7 21.9 62.6 M20.2 63.1Q20.4 62.8 20.3 62.5 M19 63.2Q19.2 63 19.1 62.7 M18.6 63.2Q18.6 62.8 18.7 62.5 M18.2 63.2Q18.4 63 18.3 62.7" stroke="#eaa671" stroke-width="0.09" opacity="0.78"/>
                <path d="M7.3 76.2Q7.1 76 6.8 76.1 M7.4 77.4Q7.1 77.4 7 77.6 M7.7 78.3Q7.6 78.5 7.3 78.7 M7.8 78.5Q7.5 78.5 7.3 78.7 M22.2 63.1Q22.1 62.8 22.3 62.5 M21.6 63.1Q21.6 62.8 21.8 62.5 M20.4 63.1Q20.5 62.9 20.6 62.8 M20 63.1Q20.2 62.9 20.1 62.7 M19.8 63.1Q19.9 62.8 19.8 62.5" stroke="#f6c594" stroke-width="0.09" opacity="0.62"/>
                <path d="M7.3 76.2Q7 76.2 6.8 76.4 M7.3 76.8Q7.1 77 6.9 77.1 M7.7 78.2Q7.4 78 7 78.1 M8.5 80Q8.2 80.1 8.1 80 M8.5 80.2Q8.4 80.4 8.1 80.5 M27 63Q27.2 62.6 27 62.3 M26.8 63Q26.9 62.7 27.1 62.5 M26.4 63Q26.4 62.7 26.6 62.5 M25.8 63Q25.6 62.8 25.8 62.6" stroke="#fbd5ae" stroke-width="0.09" opacity="0.62"/>
                <path d="M7.3 76.2Q7.1 76.1 6.9 76.1 M7.5 77.8Q7.3 77.7 7 77.8 M28.8 63Q28.7 62.8 28.6 62.5 M28.4 63Q28.6 62.8 28.5 62.5 M26.4 63Q26.2 62.8 26.1 62.5 M26 63Q25.9 62.7 26 62.4 M25.2 63Q25.4 62.7 25.1 62.4 M24.2 63.1Q24.2 62.8 24.4 62.6 M21.2 63.1Q21.3 62.8 21.5 62.7 M18.4 63.2Q18.4 62.9 18.6 62.7" stroke="#eaa671" stroke-width="0.07" opacity="0.62"/>
                <path d="M7.3 76.4Q7.1 76.7 6.9 76.5 M7.3 76.6Q7 76.8 6.9 76.6 M7.6 78Q7.3 78 7 77.8 M8.5 80.2Q8.2 80.3 8.1 80.2 M27.6 63Q27.5 62.8 27.3 62.6 M27.2 63Q27.4 62.8 27.4 62.5 M26.4 63Q26.3 62.7 26.5 62.4 M24 63.1Q23.8 62.8 23.9 62.5 M23.6 63.1Q23.7 62.8 23.6 62.5 M22 63.1Q22 62.8 22.2 62.6 M21.8 63.1Q21.6 63 21.7 62.7 M18 63.2Q18.3 63 18.2 62.7 M17.8 63.2Q17.6 63 17.8 62.8" stroke="#fbd5ae" stroke-width="0.11" opacity="0.62"/>
                <path d="M7.3 76.4Q7 76.4 6.8 76.5 M22.6 63.1Q22.8 62.9 22.7 62.6 M22.4 63.1Q22.5 62.9 22.6 62.8 M21 63.1Q20.9 62.8 21.1 62.6 M20 63.1Q20 62.9 20.2 62.7 M19.4 63.1Q19.2 63 19.3 62.7" stroke="#eaa671" stroke-width="0.11" opacity="0.78"/>
                <path d="M7.3 76.4Q6.8 76.6 6.3 76.7 M7.5 77.6Q7.1 77.9 6.6 78.2 M27.2 63Q27 62.5 26.9 62 M25.2 63Q25.2 62.5 25.2 61.9 M23.4 63.1Q23.3 62.6 23.1 62.2 M23 63.1Q23.2 62.6 23.4 62.1 M22.6 63.1Q22.8 62.7 22.9 62.3" stroke="#eaa671" stroke-width="0.08" opacity="0.32"/>
                <path d="M7.3 76.6Q7 76.6 6.8 76.4 M7.4 77.2Q7.3 77 7 77.1 M28.2 63Q28.4 62.7 28.2 62.4 M28.2 63Q28.2 62.7 28.1 62.5 M27.6 63Q27.4 62.8 27.5 62.4 M26.6 63Q26.6 62.8 26.5 62.6 M25.8 63Q25.6 62.7 25.8 62.4 M23.8 63.1Q23.9 62.8 23.8 62.6 M21.6 63.1Q21.7 62.9 21.7 62.7 M21.4 63.1Q21.3 62.8 21.3 62.5 M20.6 63.1Q20.9 63 20.9 62.6 M20.4 63.1Q20.2 63 20.2 62.7 M18.4 63.2Q18.6 63 18.6 62.8 M18.4 63.2Q18.5 62.9 18.4 62.7 M18.2 63.2Q18.3 63 18.3 62.8" stroke="#f6c594" stroke-width="0.07" opacity="0.45"/>
                <path d="M7.3 76.8Q7.1 77.1 6.9 77.3 M7.4 77.4Q7.4 77.2 7.1 77.3 M8.1 79Q7.8 79.1 7.6 79.3 M26.8 63Q27.1 62.9 27 62.6 M26 63Q26.2 62.7 25.9 62.5 M24.6 63Q24.5 63 24.4 62.7 M22.4 63.1Q22.6 62.9 22.7 62.5 M22 63.1Q22.2 62.9 22.2 62.6 M21.8 63.1Q21.6 62.9 21.7 62.6 M19.2 63.1Q19.2 62.9 19.3 62.7 M18.2 63.2Q18.2 62.8 17.8 62.7" stroke="#f6c594" stroke-width="0.11" opacity="0.45"/>
                <path d="M7.3 76.8Q7 76.9 6.9 77.3 M7.4 77.2Q7.2 77.4 7 77.3 M7.7 78.2Q7.4 78.3 7.2 78.1 M7.9 78.7Q7.7 78.7 7.5 78.7 M8 78.9Q7.7 78.7 7.4 78.9 M8.3 79.4Q8.1 79.6 7.8 79.6 M8.4 79.8Q8.2 79.7 8 79.6 M8.5 80Q8.3 79.8 8 79.8 M28.4 63Q28.4 62.7 28.2 62.5 M27.8 63Q27.8 62.7 27.8 62.4 M25.2 63Q25.4 62.8 25.3 62.6 M24.4 63Q24.5 62.8 24.6 62.6 M20.2 63.1Q20.5 63.1 20.4 62.8 M20 63.1Q19.9 62.9 19.7 62.8" stroke="#f6c594" stroke-width="0.11" opacity="0.62"/>
                <path d="M7.4 77Q7 77.1 6.9 77.5 M7.4 77Q7.2 77.3 6.9 77.4 M7.4 77.2Q7.1 77.3 7 77.1 M7.8 78.5Q7.4 78.4 7.2 78.8 M8.1 79Q7.8 79.2 7.8 79.4 M25.2 63Q25.2 62.7 25.2 62.4 M25 63Q25.1 62.7 25 62.5 M23.8 63.1Q23.6 62.9 23.6 62.6 M23.2 63.1Q23.1 62.8 23.3 62.7 M21 63.1Q21.3 63 21.2 62.7 M17.6 63.2Q17.9 63 17.9 62.6" stroke="#eaa671" stroke-width="0.11" opacity="0.45"/>
                <path d="M7.4 77Q7.2 76.9 7 76.9 M7.7 78.2Q7.5 78.3 7.3 78.4 M8.4 79.8Q8.1 79.8 7.9 79.8 M27.4 63Q27.4 62.7 27.6 62.5 M25 63Q24.8 62.9 25 62.7 M23.2 63.1Q23.1 62.9 23 62.7 M23.2 63.1Q23.3 62.9 23.4 62.7 M20.8 63.1Q21.1 62.9 21.1 62.5 M19 63.2Q19.2 63.1 19.3 62.8" stroke="#fbd5ae" stroke-width="0.11" opacity="0.45"/>
                <path d="M7.4 77.4Q7.1 77.2 6.7 77 M28.4 63Q28.2 62.7 28 62.4 M28.2 63Q28.2 62.6 28.2 62.1 M27.8 63Q28.1 62.6 28.3 62.3 M27.8 63Q27.7 62.5 27.6 62 M27.2 63Q26.9 62.7 26.6 62.4 M23.6 63.1Q24 62.7 24.4 62.4 M22.8 63.1Q22.8 62.7 22.8 62.3 M21.6 63.1Q21.9 62.8 22.1 62.5 M21.4 63.1Q21.2 62.7 21 62.4 M20.2 63.1Q20.6 62.8 20.9 62.4 M19.6 63.1Q19.5 62.7 19.4 62.3 M18.4 63.2Q18.7 62.7 18.9 62.3 M18.4 63.2Q18.5 62.7 18.5 62.3" stroke="#f6c594" stroke-width="0.08" opacity="0.32"/>
                <path d="M7.4 77.4Q7.2 77.7 6.9 77.6 M24.4 63Q24.6 62.8 24.5 62.5 M23.4 63.1Q23.3 62.8 23.2 62.6 M22.4 63.1Q22.4 62.9 22.2 62.7 M21.4 63.1Q21.5 62.9 21.6 62.7 M21.2 63.1Q21.1 62.9 21 62.8" stroke="#eaa671" stroke-width="0.09" opacity="0.45"/>
                <path d="M7.5 77.6Q7.3 77.7 7.2 77.9 M8 78.9Q7.7 79.1 7.5 78.9 M28.6 63Q28.7 62.7 28.5 62.4 M28 63Q28.3 62.9 28.3 62.5 M26.8 63Q27 62.7 26.9 62.3 M26.6 63Q26.7 62.6 26.5 62.3 M25.8 63Q25.7 62.7 25.9 62.4 M23.4 63.1Q23.2 62.9 23.1 62.6 M21.2 63.1Q21.4 62.9 21.4 62.6" stroke="#eaa671" stroke-width="0.07" opacity="0.45"/>
                <path d="M7.5 77.8Q7.3 77.9 7.2 77.8 M7.8 78.5Q7.6 78.6 7.5 78.8 M26.2 63Q26 63 26 62.6 M23 63.1Q23.1 62.9 23.2 62.7 M19.2 63.1Q19.2 62.8 19.4 62.5 M18.8 63.2Q18.8 62.9 18.6 62.7" stroke="#eaa671" stroke-width="0.07" opacity="0.78"/>
                <path d="M7.5 77.8Q7.2 77.8 7.1 78.1 M7.7 78.3Q7.4 78.4 7.1 78.6 M8.5 80.2Q8.2 80.3 8 80.2 M28 63Q28.2 62.7 27.9 62.5 M25.4 63Q25.2 62.9 25.2 62.5 M24.8 63Q25 62.8 24.9 62.5 M23 63.1Q23.1 62.8 22.8 62.7 M21.8 63.1Q22 62.8 21.9 62.6 M19.4 63.1Q19.3 62.9 19.4 62.7" stroke="#fbd5ae" stroke-width="0.07" opacity="0.45"/>
                <path d="M7.6 78Q7.5 78.3 7.2 78.4 M23.6 63.1Q23.9 63 23.9 62.6 M22.8 63.1Q22.7 62.9 22.7 62.6" stroke="#fbd5ae" stroke-width="0.09" opacity="0.78"/>
                <path d="M7.7 78.2Q7.3 78.5 7 78.8 M8.5 80.2Q8 80.2 7.5 80.2 M25 63Q25.3 62.8 25.5 62.6 M24.8 63Q24.7 62.6 24.6 62.2 M19 63.2Q19.3 62.9 19.5 62.7 M18 63.2Q18.1 62.7 18.2 62.2" stroke="#fbd5ae" stroke-width="0.08" opacity="0.32"/>
                <path d="M7.7 78.3Q7.5 78.4 7.2 78.4 M8 78.9Q7.8 79 7.6 79 M24.6 63Q24.5 62.8 24.7 62.6 M22.8 63.1Q22.7 62.8 22.7 62.5 M21 63.1Q21.1 62.9 21.2 62.7" stroke="#f6c594" stroke-width="0.09" opacity="0.78"/>
                <path d="M7.9 78.7Q7.6 78.6 7.4 78.8 M8.5 80Q8.1 80 7.8 80.2 M28.8 63Q28.9 62.8 28.9 62.6 M28.2 63Q28.3 62.8 28.4 62.6 M28 63Q28.1 62.6 28.4 62.5 M27.8 63Q27.7 62.7 27.8 62.4 M26 63Q26.2 62.7 26.1 62.4 M24.2 63.1Q24.2 62.7 24.4 62.5 M23.6 63.1Q23.7 62.9 23.8 62.7 M22.8 63.1Q22.9 62.8 22.7 62.7 M20.8 63.1Q20.8 62.7 21.1 62.6" stroke="#f6c594" stroke-width="0.07" opacity="0.78"/>
                <path d="M8.1 79Q8 79.3 7.6 79.4 M8.3 79.6Q8.1 79.7 7.9 79.8 M27.2 63Q27.2 62.8 27.1 62.6 M24.6 63Q24.5 62.8 24.7 62.6 M24 63.1Q24.1 62.8 23.9 62.6 M23.8 63.1Q24 62.7 23.7 62.4 M22.2 63.1Q22.3 62.8 22.2 62.6 M17.8 63.2Q17.8 62.9 17.6 62.7" stroke="#eaa671" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.2 79.2Q7.9 79.4 7.6 79.5 M8.2 79.2Q8 79.4 7.8 79.5 M8.3 79.4Q8.1 79.4 7.9 79.5 M8.3 79.4Q8 79.4 7.7 79.5 M28.8 63Q28.7 62.8 28.6 62.6 M27.6 63Q27.7 62.7 27.6 62.4 M27.2 63Q27.2 62.6 26.9 62.5 M25.6 63Q25.4 62.8 25.5 62.4 M25.4 63Q25.4 62.7 25.6 62.6 M21.4 63.1Q21.2 63 21.1 62.7 M19.8 63.1Q19.7 62.9 19.9 62.6 M19 63.2Q19.1 63 19 62.7 M17.6 63.2Q17.6 62.9 17.6 62.6" stroke="#f6c594" stroke-width="0.11" opacity="0.78"/>
                <path d="M8.3 79.6Q8.4 79.8 8.1 79.9 M28.6 63Q28.8 62.8 28.9 62.5 M28.4 63Q28.2 62.7 28.3 62.4 M24.8 63Q24.7 62.8 24.6 62.6 M24.4 63Q24.2 62.8 24.3 62.5" stroke="#fbd5ae" stroke-width="0.11" opacity="0.78"/>
                <path d="M8.3 79.6Q8.1 79.9 7.8 79.7 M27 63Q27 62.8 27 62.6 M26.6 63Q26.4 62.9 26.3 62.6 M24.8 63Q24.7 62.9 24.7 62.7 M23 63.1Q22.9 62.8 23.1 62.5 M22.6 63.1Q22.7 62.8 22.9 62.7 M22.2 63.1Q22.2 62.8 22.1 62.5 M22 63.1Q22.2 62.7 21.9 62.5 M19.6 63.1Q19.7 62.8 19.9 62.7" stroke="#fbd5ae" stroke-width="0.07" opacity="0.78"/>
                <path d="M8.5 80.4Q8.3 80.3 8 80.2 M11.3 82.1Q11.2 82.3 11.1 82.5 M11.9 82.3Q11.9 82.7 11.6 82.9 M13.1 82.5Q13.4 82.6 13.5 83 M13.9 82.3Q13.8 82.6 13.9 82.9 M15 81.9Q15.1 82.1 15.3 82.2 M18.7 80.8Q18.6 81.1 18.7 81.3 M25.2 82.6Q25.3 82.9 25.1 83 M30.6 82Q30.8 82.3 30.7 82.6 M30.8 81.9Q30.8 82.2 31 82.4 M32.7 81.4Q33 81.5 33 81.9 M33.7 81.2Q33.8 81.6 33.6 81.8 M35.1 81.4Q35.2 81.7 35.3 82.1 M35.9 81.6Q36.1 81.8 36 82.1" stroke="#fde6c8" stroke-width="0.11" opacity="0.78"/>
                <path d="M8.5 80.4Q8.2 80.2 7.9 80 M10.4 81.7Q10.5 82.1 10.6 82.5 M12 82.4Q11.8 82.9 11.6 83.3 M12.2 82.5Q11.8 82.7 11.4 82.9 M12.6 82.5Q12.2 82.7 11.8 82.9 M24.3 82.3Q24.4 82.8 24.6 83.2 M24.3 82.3Q23.9 82.7 23.6 83.1 M26.7 82.9Q26.5 83.4 26.4 83.9 M26.9 82.9Q27 83.3 27.1 83.7 M27.7 82.8Q28 83.1 28.3 83.4 M29.6 82.3Q29.9 82.7 30.1 83.2 M30.8 81.9Q31.2 82.3 31.6 82.6 M31 81.9Q30.9 82.2 30.9 82.6 M31.7 81.7Q31.6 82.2 31.6 82.7 M34.1 81.2Q34.1 81.7 34 82.2 M35.9 81.6Q36.2 81.9 36.5 82.3 M37.5 81.4Q37.6 81.8 37.6 82.2 M37.8 81.2Q38 81.6 38.3 81.9 M38 80.9Q38.5 81 39 81" stroke="#fde6c8" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.5 80.4Q8.4 80.6 8.1 80.5 M8.7 80.9Q8.5 81 8.3 81 M10.9 81.9Q10.8 82.2 11 82.3 M17.3 81.1Q17.5 81.3 17.6 81.5 M20.9 81Q20.9 81.3 20.7 81.6 M21.3 81.2Q21.2 81.3 21 81.5 M22.2 81.5Q22 81.7 21.7 81.9 M26 82.8Q25.8 83 25.8 83.3 M26.2 82.8Q26 83 25.9 83.2 M26.4 82.8Q26.4 83 26.4 83.3 M26.5 82.8Q26.3 83.1 26.4 83.4 M27.5 82.8Q27.2 82.9 27.3 83.3 M27.9 82.7Q27.8 83 27.8 83.3 M29.2 82.4Q29.4 82.7 29.3 83 M30.4 82.1Q30.6 82.2 30.7 82.5 M34.8 81.3Q34.9 81.6 34.7 81.9 M35.3 81.5Q35.5 81.6 35.5 81.9 M38.3 80.4Q38.6 80.4 38.8 80.4" stroke="#fadfbd" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.5 80.4Q8.2 80.2 7.9 80.3 M8.5 80.6Q8.2 80.5 8 80.7 M8.6 80.7Q8.2 80.8 8.1 81.1 M11.1 82Q11.3 82.3 11.2 82.6 M13.9 82.3Q14.1 82.6 14.2 82.9 M14.3 82.2Q14.3 82.6 14.7 82.6 M15.2 81.9Q15.2 82.2 15.3 82.5 M15.7 81.6Q16 81.8 15.9 82.1 M16.1 81.5Q16 81.7 16.2 81.9 M16.3 81.4Q16.6 81.4 16.8 81.8 M20.9 81Q21.1 81.3 20.9 81.6 M21.7 81.3Q21.6 81.6 21.7 81.8 M21.9 81.4Q21.6 81.5 21.5 81.7 M22.6 81.7Q22.4 82 22.6 82.2 M23.2 81.9Q22.9 82.1 22.8 82.4 M26.5 82.8Q26.7 83 26.6 83.2 M29.6 82.3Q29.6 82.6 29.9 82.8 M34.3 81.3Q34.3 81.5 34.3 81.8 M35.9 81.6Q36 81.8 36 82 M36.6 81.7Q36.5 82.1 36.7 82.4 M36.8 81.7Q36.6 81.8 36.7 82.1" stroke="#fde6c8" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.5 80.6Q8.3 80.7 8.2 80.9 M10.4 81.7Q10.4 82 10.1 82.1 M10.4 81.7Q10.1 81.7 10.1 82.1 M13.1 82.5Q12.9 82.7 13.1 83 M13.9 82.3Q14 82.6 14.1 82.8 M14.4 82.1Q14.8 82.3 14.8 82.6 M14.6 82.1Q14.9 82.1 14.9 82.4 M15.2 81.9Q15.2 82.1 15.1 82.2 M15.7 81.6Q15.9 81.9 15.8 82.1 M16.3 81.4Q16.6 81.6 16.7 81.9 M16.5 81.4Q16.3 81.5 16.4 81.7 M17.5 81.1Q17.7 81.1 17.8 81.4 M21.3 81.2Q21.4 81.4 21.3 81.7 M23 81.8Q22.8 82.1 22.8 82.5 M23.7 82.1Q23.8 82.5 23.6 82.8 M24.6 82.5Q24.5 82.8 24.3 82.8 M24.8 82.5Q24.9 82.8 24.7 83.2 M26 82.8Q25.7 82.8 25.6 83.1 M26.2 82.8Q25.9 82.9 25.7 83.3 M26.4 82.8Q26.6 83.1 26.5 83.4 M28.8 82.5Q28.8 82.8 28.6 83 M31.7 81.7Q31.8 81.9 31.9 82.2 M36.1 81.7Q36.2 82 36.3 82.3 M36.3 81.7Q36.1 81.9 35.9 82.1 M37.2 81.6Q37 81.7 37.2 82 M38 80.9Q38.3 81 38.5 81.3 M38.3 80.4Q38.5 80.2 38.9 80.4" stroke="#f3d2ae" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.5 80.6Q8.2 80.5 8.1 80.8 M8.7 80.9Q8.7 81.1 8.4 81.2 M9.3 81.3Q9.1 81.5 9.2 81.8 M11.1 82Q10.9 82.1 10.9 82.4 M14.3 82.2Q14.1 82.4 14.2 82.7 M15.9 81.6Q15.7 81.7 15.9 82 M17.9 81Q18.1 81.1 18.3 81.5 M18.5 80.8Q18.3 81.1 18.5 81.4 M19.5 80.8Q19.5 81 19.4 81.2 M22 81.4Q22 81.7 22.1 81.9 M24.8 82.5Q24.9 82.7 24.8 82.9 M26.4 82.8Q26.3 83.2 26.3 83.5 M28.8 82.5Q29.1 82.5 29.2 82.8 M29.8 82.2Q29.7 82.5 29.7 82.8 M31.5 81.7Q31.6 82 31.5 82.2 M33.5 81.3Q33.4 81.5 33.4 81.7 M34.3 81.3Q34.4 81.6 34.1 81.8 M36.1 81.7Q35.8 81.7 35.8 82 M36.5 81.7Q36.6 81.9 36.6 82.1" stroke="#fadfbd" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.6 80.7Q8.4 80.8 8.2 80.8 M11.9 82.3Q11.6 82.4 11.5 82.6 M16.5 81.4Q16.7 81.6 16.6 81.8 M17.1 81.2Q17 81.4 17 81.6 M20.7 81Q20.6 81.2 20.5 81.6 M26 82.8Q26.1 82.9 26.1 83.1 M28.1 82.7Q28.2 83 28.4 83.2 M30.2 82.1Q30.3 82.3 30.3 82.6 M31 81.9Q31.1 82.1 31.1 82.2 M31.9 81.6Q31.7 81.8 31.7 82.2 M34.1 81.2Q33.9 81.4 33.9 81.8 M37.5 81.4Q37.8 81.6 38.1 81.6" stroke="#fde6c8" stroke-width="0.07" opacity="0.62"/>
                <path d="M8.6 80.7Q8.6 80.9 8.4 81 M9.3 81.3Q9.2 81.5 9 81.7 M9.3 81.3Q9 81.3 9.1 81.6 M11.9 82.3Q11.8 82.5 11.7 82.7 M12.2 82.5Q12.1 82.8 11.8 82.8 M15.4 81.8Q15.4 82.1 15.2 82.4 M17.7 81Q17.8 81.3 18.1 81.4 M20.1 80.8Q20.1 81.2 20.3 81.3 M20.3 80.9Q20.2 81.2 19.9 81.2 M24.6 82.5Q24.7 82.8 24.8 83 M25.4 82.7Q25.2 82.9 25.4 83.1 M26.9 82.9Q27.1 83.1 26.9 83.3 M28.8 82.5Q29 82.8 28.9 83.1 M30.4 82.1Q30.4 82.3 30.5 82.5 M30.4 82.1Q30.5 82.3 30.5 82.6 M37.5 81.4Q37.6 81.6 37.8 81.8 M37.8 81.2Q38.1 81.1 38.4 81.3" stroke="#fde6c8" stroke-width="0.11" opacity="0.45"/>
                <path d="M8.7 80.9Q8.4 81 8.2 81.2 M8.8 81Q8.6 81.1 8.3 81.2 M11.3 82.1Q11.4 82.3 11.2 82.5 M14.8 82Q14.8 82.2 14.9 82.4 M17.5 81.1Q17.6 81.4 17.8 81.5 M18.3 80.9Q18.1 81.1 18.3 81.3 M19.3 80.8Q19.1 80.9 19.2 81.1 M23.3 82Q23.3 82.3 23.1 82.4 M23.9 82.2Q23.8 82.4 23.8 82.6 M26.5 82.8Q26.7 83.1 26.7 83.4 M27.1 82.8Q27.3 83 27.3 83.3 M28.3 82.7Q28.6 82.8 28.8 83 M29.2 82.4Q29.4 82.7 29.6 82.8 M29.6 82.3Q29.8 82.5 30 82.7 M30.8 81.9Q31 82.1 31 82.4 M32.3 81.5Q32.3 81.8 32.5 82 M33.1 81.3Q33.1 81.6 33.1 81.8 M35.9 81.6Q35.9 82 35.9 82.3" stroke="#f3d2ae" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.8 81Q8.7 81.3 8.8 81.5 M8.9 81.1Q8.9 81.4 8.8 81.7 M9.6 81.4Q9.6 81.8 9.8 82 M10 81.6Q9.8 81.7 9.8 82 M17.9 81Q18.1 81.1 18.1 81.4 M18.9 80.8Q19.2 80.9 19.2 81.2 M21.7 81.3Q21.4 81.5 21.3 81.8 M25.4 82.7Q25.7 82.8 25.6 83.2 M25.8 82.8Q25.8 83 25.9 83.2 M27.3 82.8Q27.4 83.1 27.4 83.4 M27.9 82.7Q27.6 82.9 27.7 83.3 M29.4 82.3Q29.6 82.6 29.4 82.7 M32.1 81.5Q32.4 81.7 32.5 82.1 M33.3 81.3Q33.3 81.6 33.5 81.6 M37 81.7Q37.2 81.9 37.3 82.3" stroke="#f3d2ae" stroke-width="0.07" opacity="0.62"/>
                <path d="M8.8 81Q8.4 81.1 8.3 81.4 M12.6 82.5Q12.7 82.8 12.6 83 M12.6 82.5Q12.7 82.8 12.7 83 M19.3 80.8Q19.1 81 19.1 81.3 M19.7 80.8Q19.6 81.1 19.6 81.4 M20.1 80.8Q19.8 81 19.7 81.3 M20.5 80.9Q20.4 81.2 20.3 81.5 M23.5 82.1Q23.6 82.4 23.4 82.7 M24.6 82.5Q24.6 82.7 24.6 82.9 M25.4 82.7Q25.2 82.9 25.3 83.1 M26.7 82.9Q26.6 83.1 26.4 83.4 M27.1 82.8Q27.2 83 27.3 83.2 M29 82.4Q29.3 82.5 29.4 82.8 M31.3 81.8Q31.3 82.1 31.5 82.2" stroke="#fadfbd" stroke-width="0.07" opacity="0.62"/>
                <path d="M8.8 81Q8.5 81.4 8.2 81.8 M9.1 81.2Q8.6 81.3 8.1 81.4 M9.6 81.4Q9.2 81.7 8.8 82 M9.8 81.5Q9.9 81.8 10 82.2 M10.6 81.8Q10.5 82.2 10.5 82.7 M12.2 82.5Q11.9 82.8 11.6 83.1 M12.8 82.6Q12.7 83 12.7 83.5 M13.3 82.5Q13.4 82.9 13.5 83.3 M13.7 82.4Q13.9 82.8 14.1 83.2 M15.9 81.6Q15.8 81.9 15.7 82.3 M16.9 81.2Q16.8 81.7 16.8 82.1 M17.5 81.1Q17.6 81.6 17.7 82.1 M19.5 80.8Q19.1 81.1 18.8 81.3 M20.1 80.8Q20.2 81.4 20.3 81.9 M22 81.4Q21.7 81.8 21.5 82.1 M23.9 82.2Q23.9 82.6 23.9 82.9 M25.4 82.7Q25.2 83.1 25 83.4 M27.9 82.7Q27.7 83.1 27.5 83.5 M31.5 81.7Q31.5 82.2 31.5 82.7 M32.9 81.3Q33.1 81.8 33.3 82.2 M33.5 81.3Q33.5 81.7 33.5 82.2 M37 81.7Q37.2 82 37.4 82.4" stroke="#fadfbd" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.9 81.1Q9.1 81.4 8.9 81.6 M12.4 82.5Q12.2 82.8 12.4 82.9 M12.8 82.6Q12.8 82.9 12.8 83.1 M13.5 82.5Q13.7 82.5 13.8 82.8 M14.4 82.1Q14.5 82.4 14.3 82.6 M16.7 81.3Q16.8 81.6 16.6 81.8 M19.9 80.8Q20.1 81 19.9 81.3 M23 81.8Q22.9 82.1 22.9 82.4 M23.5 82.1Q23.4 82.3 23.2 82.3 M25 82.6Q25 82.8 24.9 83 M25.6 82.7Q25.4 83 25.1 83.1 M28.1 82.7Q28.3 82.8 28.4 83.1 M29 82.4Q29.2 82.5 29.2 82.8 M31.5 81.7Q31.6 82.1 31.4 82.3 M32.3 81.5Q32.3 81.8 32.6 81.9 M32.5 81.4Q32.4 81.7 32.5 82 M32.9 81.3Q33 81.7 33.3 81.8 M33.5 81.3Q33.5 81.6 33.4 81.9 M33.9 81.2Q33.8 81.5 34 81.7 M37.3 81.5Q37.5 81.9 37.2 82.1 M38.2 80.6Q38.5 80.8 38.8 80.8" stroke="#fadfbd" stroke-width="0.07" opacity="0.78"/>
                <path d="M8.9 81.1Q8.7 81.3 8.7 81.6 M10.2 81.6Q10 81.8 9.9 82.1 M11.5 82.2Q11.3 82.1 11.1 82.4 M21.1 81.1Q21 81.4 21.1 81.7 M22.4 81.6Q22.4 81.9 22.3 82.2 M24.3 82.3Q24.1 82.5 24 82.7 M24.8 82.5Q24.6 82.7 24.8 82.9 M26.9 82.9Q27.1 83.1 27.2 83.4 M27.7 82.8Q28 82.8 28 83.2 M28.5 82.6Q28.7 82.8 28.8 83.1 M30.2 82.1Q30.1 82.4 30.1 82.6 M31.2 81.8Q31.2 82 31.3 82.2 M31.3 81.8Q31.2 82 31.2 82.2 M34.1 81.2Q34 81.6 34.3 81.9 M37.3 81.5Q37.3 81.7 37.3 81.9 M38.2 80.6Q38.4 80.9 38.4 81.2" stroke="#fde6c8" stroke-width="0.09" opacity="0.78"/>
                <path d="M9.1 81.2Q9 81.5 8.8 81.7 M10.2 81.6Q10.1 82 10.2 82.3 M10.2 81.6Q10 81.8 10 82 M12.2 82.5Q11.9 82.5 11.8 82.8 M13.7 82.4Q13.8 82.6 13.9 82.8 M14.1 82.3Q14 82.6 14.2 82.8 M16.1 81.5Q16 81.7 16.1 81.9 M16.9 81.2Q16.9 81.5 16.9 81.7 M17.7 81Q17.7 81.3 17.9 81.4 M18.7 80.8Q18.8 81.1 18.8 81.4 M18.7 80.8Q18.7 81.1 18.9 81.1 M27.3 82.8Q27.3 83.2 27.2 83.4 M28.7 82.6Q28.6 82.8 28.8 83 M30.6 82Q30.4 82.1 30.5 82.4 M32.9 81.3Q33 81.7 33.2 81.9 M35.7 81.6Q35.7 81.8 35.7 82 M37.3 81.5Q37.6 81.8 37.8 82 M37.7 81.3Q37.8 81.6 38 81.5" stroke="#fadfbd" stroke-width="0.11" opacity="0.62"/>
                <path d="M9.1 81.2Q9.2 81.5 8.9 81.8 M9.5 81.3Q9.3 81.6 9 81.8 M10.9 81.9Q10.9 82.1 10.8 82.3 M10.9 81.9Q11 82.2 10.9 82.5 M11.7 82.2Q11.5 82.6 11.2 82.6 M12 82.4Q11.8 82.5 11.6 82.7 M12.2 82.5Q12 82.5 11.8 82.8 M13.3 82.5Q13.5 82.8 13.4 83.1 M14.1 82.3Q14.1 82.6 14.3 82.7 M14.8 82Q14.8 82.2 14.8 82.4 M15.7 81.6Q15.8 81.9 16.1 82 M17.1 81.2Q17.2 81.5 16.9 81.6 M17.3 81.1Q17.2 81.4 17.4 81.7 M20.7 81Q20.5 81.2 20.6 81.4 M21.5 81.2Q21.4 81.5 21.2 81.6 M21.9 81.4Q21.6 81.5 21.6 81.9 M24.4 82.4Q24.2 82.6 24 82.8 M25 82.6Q24.9 82.8 24.8 83 M25.6 82.7Q25.7 82.9 25.6 83.1 M26.7 82.9Q26.5 83 26.5 83.3 M28.7 82.6Q28.5 82.7 28.5 83 M29 82.4Q28.8 82.7 28.8 83 M31.2 81.8Q31.2 82.2 31 82.3 M33.3 81.3Q33.2 81.6 33.2 81.9 M33.3 81.3Q33.3 81.5 33.5 81.7 M34.9 81.4Q34.8 81.6 34.5 81.7" stroke="#f3d2ae" stroke-width="0.11" opacity="0.45"/>
                <path d="M9.1 81.2Q9 81.5 8.9 81.9 M11.7 82.2Q11.4 82.4 11.1 82.6 M13.3 82.5Q13.5 82.9 13.7 83.3 M13.5 82.5Q13.7 82.9 14 83.3 M14.8 82Q14.9 82.4 14.9 82.8 M16.3 81.4Q16.7 81.6 17 81.9 M17.1 81.2Q17 81.5 16.8 81.9 M19.1 80.8Q19.3 81.1 19.5 81.5 M21.9 81.4Q21.9 81.8 22 82.2 M22.2 81.5Q22 82 21.8 82.4 M24.6 82.5Q24.4 82.7 24.1 83 M26.7 82.9Q26.7 83.2 26.6 83.6 M29 82.4Q28.8 82.7 28.6 83 M32.1 81.5Q32.4 81.9 32.6 82.3 M34.9 81.4Q34.5 81.6 34.1 81.9 M35.9 81.6Q36 82.1 36.1 82.5 M36.3 81.7Q36 82.1 35.7 82.5 M36.6 81.7Q37 82.1 37.3 82.5" stroke="#f3d2ae" stroke-width="0.08" opacity="0.32"/>
                <path d="M9.1 81.2Q8.9 81.4 8.6 81.4 M10 81.6Q9.8 81.7 9.8 82 M14.6 82.1Q14.7 82.3 14.9 82.3 M16.1 81.5Q16.1 81.8 16.1 82.1 M18.1 80.9Q18 81.2 18.1 81.4 M18.5 80.8Q18.6 80.9 18.7 81.2 M18.9 80.8Q19.1 80.9 19.1 81.2 M19.9 80.8Q19.9 81 19.8 81.2 M21.3 81.2Q21 81.3 20.9 81.6 M21.5 81.2Q21.2 81.3 21.2 81.6 M23.9 82.2Q24 82.4 23.8 82.6 M29.6 82.3Q29.5 82.5 29.7 82.7 M30 82.2Q30.2 82.3 30.3 82.6 M32.5 81.4Q32.5 81.7 32.5 81.9 M32.9 81.3Q32.8 81.6 32.9 81.9 M33.1 81.3Q33.2 81.6 33.2 81.9 M33.7 81.2Q33.9 81.5 33.7 81.8 M36.8 81.7Q36.8 82 37 82.1 M37.9 81.1Q38.2 81.1 38.4 81.3 M38 80.9Q38.2 80.7 38.4 80.9" stroke="#fadfbd" stroke-width="0.09" opacity="0.78"/>
                <path d="M9.5 81.3Q9.3 81.5 9.3 81.7 M10.6 81.8Q10.3 82 10.2 82.2 M15.6 81.7Q15.7 81.9 15.8 82 M15.9 81.6Q16.1 81.8 15.9 82 M18.9 80.8Q18.9 81 19.1 81.2 M21.1 81.1Q21.1 81.4 20.8 81.4 M23.9 82.2Q24.1 82.3 23.9 82.6 M28.7 82.6Q28.9 82.7 29.1 82.9 M31.3 81.8Q31.3 82 31.3 82.2 M34.5 81.3Q34.6 81.5 34.6 81.7 M35.1 81.4Q35.2 81.7 35.2 81.9 M36.5 81.7Q36.4 82 36.2 82.1 M36.8 81.7Q36.8 82 36.7 82.3 M37.5 81.4Q37.6 81.7 37.8 82 M37.8 81.2Q37.9 81.5 38.1 81.6" stroke="#fde6c8" stroke-width="0.09" opacity="0.45"/>
                <path d="M9.5 81.3Q9.2 81.5 9.3 81.7 M9.8 81.5Q9.9 81.8 10 82.1 M11.5 82.2Q11.5 82.5 11.2 82.8 M13.3 82.5Q13.5 82.7 13.4 83 M14.8 82Q15 82.3 15.2 82.4 M16.7 81.3Q16.9 81.3 16.9 81.6 M16.9 81.2Q17.1 81.4 17.2 81.6 M17.1 81.2Q17.2 81.5 17 81.6 M17.3 81.1Q17.4 81.4 17.4 81.8 M19.1 80.8Q19.1 81.1 19 81.3 M20.3 80.9Q20.4 81.1 20.3 81.4 M21.9 81.4Q21.7 81.6 21.8 81.8 M32.1 81.5Q32 81.8 32 82 M32.7 81.4Q32.7 81.6 32.6 81.8 M32.7 81.4Q32.6 81.6 32.8 81.8 M33.1 81.3Q33.2 81.7 33.5 81.7 M34.8 81.3Q34.7 81.6 34.7 81.8" stroke="#f3d2ae" stroke-width="0.09" opacity="0.78"/>
                <path d="M9.6 81.4Q9.6 81.7 9.3 81.8 M9.8 81.5Q10 81.7 9.8 81.9 M10.6 81.8Q10.4 82 10.4 82.2 M12 82.4Q11.9 82.7 11.6 82.7 M13.3 82.5Q13.4 82.7 13.5 83 M13.5 82.5Q13.4 82.7 13.4 82.9 M18.3 80.9Q18.5 81.1 18.6 81.3 M19.7 80.8Q19.9 81 19.9 81.3 M20.5 80.9Q20.5 81.2 20.5 81.5 M22 81.4Q21.8 81.5 21.8 81.8 M22.4 81.6Q22.3 81.8 22.2 82 M23.2 81.9Q22.8 82 22.8 82.4 M24.4 82.4Q24.3 82.7 24.2 83 M27.7 82.8Q27.9 83 27.7 83.3 M27.9 82.7Q28 82.9 28.1 83.1 M38.3 80.4Q38.7 80.4 38.8 80.7" stroke="#fadfbd" stroke-width="0.09" opacity="0.45"/>
                <path d="M9.6 81.4Q9.6 81.6 9.4 81.8 M9.8 81.5Q9.8 81.8 9.8 82 M11.5 82.2Q11.4 82.4 11.2 82.6 M13 82.6Q12.7 82.7 12.6 83.1 M14.4 82.1Q14.6 82.4 14.5 82.6 M16.5 81.4Q16.4 81.6 16.5 81.9 M19.1 80.8Q19 81 19 81.3 M19.3 80.8Q19.5 80.9 19.4 81.2 M22 81.4Q22.1 81.7 21.9 81.8 M22.8 81.7Q22.6 82 22.3 82.1 M22.8 81.7Q22.8 82 22.9 82.2 M23.7 82.1Q23.8 82.4 23.5 82.5 M24.3 82.3Q24.3 82.6 24.3 82.7 M25.2 82.6Q25.2 83 25.1 83.3 M25.8 82.8Q25.6 83 25.5 83.2 M28.3 82.7Q28.1 82.8 28.2 83.1 M28.5 82.6Q28.8 82.7 28.9 83.1 M30 82.2Q30.2 82.5 30 82.8 M31.7 81.7Q31.9 81.8 31.8 82 M31.9 81.6Q31.7 81.7 31.8 82 M33.9 81.2Q33.9 81.5 33.8 81.6 M34.1 81.2Q34.2 81.5 34 81.8 M35.3 81.5Q35.5 81.7 35.3 81.9 M35.7 81.6Q35.8 81.9 35.9 82.1 M36.5 81.7Q36.4 82 36.4 82.2" stroke="#fde6c8" stroke-width="0.07" opacity="0.45"/>
                <path d="M10 81.6Q10 81.9 9.8 82 M12.8 82.6Q12.8 82.9 13.1 83.1 M17.5 81.1Q17.5 81.3 17.6 81.6 M17.9 81Q18 81.3 17.8 81.6 M19.9 80.8Q19.9 81 19.7 81.2 M20.7 81Q20.7 81.2 20.5 81.4 M21.7 81.3Q21.5 81.5 21.6 81.7 M22.6 81.7Q22.5 82 22.7 82.2 M23.7 82.1Q23.7 82.3 23.7 82.5 M24.4 82.4Q24.3 82.6 24.3 82.9 M29.4 82.3Q29.5 82.6 29.7 82.8 M29.8 82.2Q30.2 82.3 30.2 82.7 M33.5 81.3Q33.3 81.4 33.4 81.7 M35.5 81.5Q35.7 81.7 35.6 82.1 M37 81.7Q37.1 81.9 37.3 82" stroke="#fadfbd" stroke-width="0.11" opacity="0.78"/>
                <path d="M10.4 81.7Q10.5 82 10.4 82.3 M10.8 81.8Q10.8 82.2 10.5 82.3 M11.7 82.2Q11.5 82.1 11.4 82.5 M12 82.4Q12.2 82.7 11.9 82.9 M12.4 82.5Q12.4 82.8 12.2 82.9 M12.6 82.5Q12.3 82.7 12.3 83 M15.2 81.9Q15.3 82 15.4 82.2 M15.4 81.8Q15.6 81.8 15.6 82.1 M17.7 81Q17.8 81.4 18.1 81.4 M18.5 80.8Q18.6 81.1 18.4 81.2 M22.2 81.5Q22.1 81.7 22 82 M27.3 82.8Q27.3 83.1 27.2 83.3 M27.5 82.8Q27.6 83 27.7 83.1 M27.7 82.8Q27.8 83 27.9 83.1 M36.1 81.7Q35.9 81.9 36 82.3 M37.8 81.2Q37.9 81.4 38.1 81.6" stroke="#fde6c8" stroke-width="0.11" opacity="0.62"/>
                <path d="M10.6 81.8Q10.5 82.1 10.2 82.2 M11.1 82Q10.9 82.1 10.8 82.3 M11.3 82.1Q11.4 82.3 11.4 82.6 M13.1 82.5Q13.4 82.6 13.6 82.9 M13.5 82.5Q13.4 82.7 13.6 82.9 M18.1 80.9Q18 81.2 18 81.5 M31 81.9Q30.9 82.2 31 82.5 M31.2 81.8Q31.1 82 31.1 82.2 M33.7 81.2Q33.7 81.5 34 81.6 M34.8 81.3Q34.8 81.6 34.9 81.9 M36.3 81.7Q36.2 82 35.9 82.3 M37.9 81.1Q38.1 81.4 38.4 81.3 M38.1 80.8Q38.4 81 38.3 81.3" stroke="#f3d2ae" stroke-width="0.07" opacity="0.78"/>
                <path d="M10.8 81.8Q10.5 81.9 10.3 82.2 M10.8 81.8Q10.6 82.1 10.7 82.2 M13 82.6Q13 82.9 13.2 83 M13.7 82.4Q13.9 82.5 13.9 82.8 M14.1 82.3Q13.9 82.5 14.1 82.7 M15.6 81.7Q15.8 81.9 15.7 82.1 M22.4 81.6Q22.5 81.9 22.6 82.2 M22.8 81.7Q22.5 82 22.6 82.4 M23.5 82.1Q23.8 82.2 23.7 82.6 M24.1 82.3Q23.9 82.5 24 82.7 M27.5 82.8Q27.6 83 27.7 83.3 M28.1 82.7Q28.1 83 28.1 83.4 M28.5 82.6Q28.3 82.9 28.3 83.2 M30.2 82.1Q30.2 82.4 30.2 82.7 M32.1 81.5Q32.3 81.9 32.2 82.2 M33.9 81.2Q34 81.6 34.2 81.7 M34.3 81.3Q34.3 81.6 34.5 81.8 M34.5 81.3Q34.6 81.5 34.5 81.7 M35.3 81.5Q35.2 81.7 35 81.9 M35.7 81.6Q36 81.7 35.9 82.1 M36.3 81.7Q36.1 81.9 36.2 82.1" stroke="#f3d2ae" stroke-width="0.09" opacity="0.45"/>
                <path d="M11.7 82.2Q11.6 82.6 11.3 82.6 M12.8 82.6Q12.7 83 13 83.2 M13 82.6Q12.7 82.7 12.6 83 M14.3 82.2Q14 82.3 14.1 82.7 M15.9 81.6Q15.9 81.8 15.9 82.1 M16.3 81.4Q16.6 81.4 16.7 81.7 M16.7 81.3Q16.8 81.7 16.6 81.9 M18.3 80.9Q18.2 81.1 18.4 81.3 M19.1 80.8Q19.1 81.1 19.3 81.4 M21.5 81.2Q21.4 81.5 21.6 81.7 M22.6 81.7Q22.8 81.8 22.6 82.1 M23.3 82Q23.3 82.3 23 82.5 M26.2 82.8Q26 83.1 26 83.4 M32.3 81.5Q32.5 81.6 32.6 81.8 M34.9 81.4Q34.9 81.7 34.7 81.7 M35.5 81.5Q35.6 81.7 35.6 81.9 M36.6 81.7Q36.6 82 36.8 82.1 M36.6 81.7Q36.5 82 36.8 82.1 M37.9 81.1Q38.1 81 38.3 81.2" stroke="#f3d2ae" stroke-width="0.11" opacity="0.78"/>
                <path d="M12.4 82.5Q12.5 82.8 12.2 83 M15 81.9Q15 82.2 15 82.4 M15.4 81.8Q15.5 82 15.6 82.3 M23.2 81.9Q23.1 82.1 23.1 82.4 M24.1 82.3Q23.8 82.4 23.7 82.7 M26.7 82.9Q26.7 83.1 26.6 83.3 M26.9 82.9Q27.1 83.1 27 83.4 M29.4 82.3Q29.3 82.5 29.4 82.7 M30.8 81.9Q30.9 82.1 31 82.3 M31 81.9Q31.2 82.1 31 82.3 M34.5 81.3Q34.3 81.5 34.2 81.8 M35.1 81.4Q35.3 81.8 35.1 82.1 M37.7 81.3Q37.9 81.5 37.9 81.8 M38 80.9Q38.3 80.9 38.6 81 M38.2 80.6Q38.4 80.5 38.6 80.7" stroke="#fde6c8" stroke-width="0.07" opacity="0.78"/>
                <path d="M13.7 82.4Q13.9 82.5 13.9 82.8 M14.6 82.1Q14.8 82.2 14.8 82.5 M15 81.9Q15.2 82 15.4 82.2 M19.5 80.8Q19.4 81 19.3 81.2 M19.5 80.8Q19.3 80.9 19.4 81.2 M20.1 80.8Q20.2 81 20.2 81.2 M20.3 80.9Q20.2 81.1 20.2 81.4 M20.5 80.9Q20.6 81.1 20.6 81.3 M20.9 81Q20.8 81.3 21 81.4 M21.1 81.1Q21.1 81.5 20.8 81.6 M23 81.8Q22.8 82.1 22.6 82.2 M23.3 82Q23.3 82.3 23.3 82.6 M25.2 82.6Q25 82.8 25.1 83.1 M25.6 82.7Q25.5 82.9 25.3 83.1 M25.8 82.8Q25.8 83 25.6 83.1 M27.1 82.8Q27 83.1 27.3 83.2 M28.3 82.7Q28.5 82.6 28.5 82.9 M29.8 82.2Q30 82.5 29.8 82.8 M30 82.2Q30.1 82.4 30.1 82.7 M30.6 82Q30.7 82.2 30.5 82.4 M32.5 81.4Q32.2 81.5 32.3 81.9 M34.9 81.4Q34.9 81.7 34.7 82 M35.5 81.5Q35.4 81.7 35.4 81.9 M37 81.7Q37.1 81.8 37.2 82.1 M37.2 81.6Q37.4 81.7 37.5 82 M37.2 81.6Q37.3 81.9 37.3 82.2" stroke="#fadfbd" stroke-width="0.11" opacity="0.45"/>
                <path d="M15.6 81.7Q15.6 82.1 15.9 82.3 M16.9 81.2Q17.2 81.3 17.3 81.7 M18.1 80.9Q18.3 81 18.4 81.3 M19.7 80.8Q19.8 81.2 19.5 81.3 M22.2 81.5Q22 81.7 21.9 82.1 M24.1 82.3Q23.9 82.5 23.8 82.7 M24.3 82.3Q24.1 82.6 23.8 82.8 M25 82.6Q25.2 82.8 25 83 M29.2 82.4Q29.4 82.6 29.4 82.8 M31.5 81.7Q31.8 81.9 31.8 82.2 M31.7 81.7Q31.8 81.9 32 82.1 M31.9 81.6Q31.9 81.9 32 82.1 M37.7 81.3Q37.8 81.5 37.8 81.7 M38.1 80.8Q38.2 81 38.5 81.2 M38.1 80.8Q38.2 81 38.3 81.1" stroke="#f3d2ae" stroke-width="0.11" opacity="0.62"/>
                <path d="M38.4 80.2Q38.8 80.3 39 80.5 M39.4 78.3Q39.7 78.4 40 78.5 M40.2 75.7Q40.4 75.9 40.6 75.7 M40.2 75.5Q40.4 75.5 40.6 75.6" stroke="#fde6cf" stroke-width="0.11" opacity="0.62"/>
                <path d="M38.4 80.2Q38.5 80.5 38.8 80.6 M38.7 79.7Q39 79.9 39.3 79.7 M38.8 79.5Q38.9 79.7 39.2 79.8 M38.9 79.4Q39.1 79.6 39.3 79.4 M39.7 77.8Q40 77.8 40.3 78.1 M40 76.7Q40.1 76.8 40.3 77 M40.1 76.5Q40.3 76.5 40.6 76.4" stroke="#fde6cf" stroke-width="0.07" opacity="0.78"/>
                <path d="M38.4 80.2Q38.7 80.3 38.9 80.4 M38.8 79.5Q39 79.6 39.1 79.7 M39.4 78.3Q39.5 78.5 39.7 78.6 M40 76.7Q40.2 76.8 40.4 76.8 M40.2 73.9Q40.5 74 40.6 74.2" stroke="#fde6cf" stroke-width="0.09" opacity="0.45"/>
                <path d="M38.5 80.1Q38.9 80.2 39.1 80.1 M39.2 78.8Q39.4 79 39.5 79.1 M39.5 78.1Q39.7 78.2 39.8 78.4 M39.8 77.6Q40.1 77.6 40.2 77.9 M39.9 77.2Q40.1 77.1 40.4 77.2 M39.9 77.2Q40.2 77.2 40.3 77.5 M40.1 76.3Q40.4 76.3 40.7 76.2 M40.2 74.7Q40.5 74.6 40.8 74.7" stroke="#ffeeda" stroke-width="0.09" opacity="0.45"/>
                <path d="M38.5 80.1Q38.8 80.1 38.9 80.4 M39.3 78.7Q39.5 78.5 39.7 78.7 M39.8 77.6Q40 77.4 40.3 77.4 M40.2 75.5Q40.4 75.7 40.6 75.5" stroke="#fadcbd" stroke-width="0.11" opacity="0.45"/>
                <path d="M38.5 80.1Q38.8 80 39 80 M40.1 76.1Q40.3 75.8 40.7 75.8 M40.2 73.7Q40.6 73.8 40.8 73.5" stroke="#fde6cf" stroke-width="0.09" opacity="0.78"/>
                <path d="M38.6 79.9Q38.9 80 38.9 80.2 M40.2 75.1Q40.5 75.1 40.6 74.8 M40.2 74.1Q40.5 74.2 40.8 74.2 M40.2 73.5Q40.2 73.8 40.6 73.8" stroke="#fde6cf" stroke-width="0.07" opacity="0.62"/>
                <path d="M38.6 79.9Q38.7 80.1 38.9 80.3 M38.7 79.7Q38.8 80 39.1 80.2 M40.2 75.7Q40.4 75.6 40.7 75.6 M40.2 75.5Q40.4 75.4 40.6 75.3 M40.2 74.5Q40.4 74.7 40.6 74.5 M40.2 73.5Q40.4 73.7 40.7 73.7" stroke="#ffeeda" stroke-width="0.09" opacity="0.62"/>
                <path d="M38.6 79.9Q38.9 79.9 39.2 80.1 M39.9 77Q40.2 77 40.5 77 M40.2 75.1Q40.4 74.8 40.8 74.9 M40.2 74.9Q40.3 75.1 40.6 75.2" stroke="#ffeeda" stroke-width="0.07" opacity="0.45"/>
                <path d="M38.7 79.7Q39 79.8 39.3 79.7 M38.9 79.4Q39.2 79.5 39.3 79.8 M38.9 79.4Q39.1 79.4 39.3 79.5 M39.6 78Q39.8 77.9 40 77.9 M39.7 77.8Q39.9 78 40.3 77.9 M39.8 77.4Q40.1 77.5 40.3 77.8 M39.9 77.2Q40.2 77.3 40.3 77.1" stroke="#ffeeda" stroke-width="0.07" opacity="0.62"/>
                <path d="M38.8 79.5Q39.2 79.8 39.7 80.1 M40 76.7Q40.3 77.1 40.5 77.5 M40.2 75.7Q40.7 75.7 41.2 75.8" stroke="#fde6cf" stroke-width="0.08" opacity="0.32"/>
                <path d="M38.8 79.5Q39 79.8 39 80 M39.9 77Q40.2 76.9 40.4 77.1 M40.2 75.3Q40.5 75.4 40.8 75.5 M40.2 74.3Q40.5 74.2 40.8 74.2" stroke="#ffeeda" stroke-width="0.11" opacity="0.78"/>
                <path d="M39 79.2Q39.2 79.3 39.3 79.5 M39 79.2Q39.3 79.2 39.3 79.4 M39.7 77.8Q40 77.6 40.3 77.8 M40.2 74.9Q40.5 75 40.6 74.8" stroke="#fadcbd" stroke-width="0.11" opacity="0.62"/>
                <path d="M39 79.2Q39.3 79.5 39.7 79.8 M39.1 79Q39.3 79.4 39.6 79.8 M39.7 77.8Q40.1 77.7 40.6 77.7 M40.1 76.5Q40.5 76.3 40.9 76.2 M40.2 75.3Q40.6 75.4 40.9 75.5 M40.2 75.1Q40.6 74.9 40.9 74.7 M40.2 74.3Q40.6 74.7 40.9 75 M40.2 73.7Q40.7 73.7 41.2 73.7" stroke="#fadcbd" stroke-width="0.08" opacity="0.32"/>
                <path d="M39 79.2Q39.2 79.4 39.4 79.4" stroke="#fadcbd" stroke-width="0.07" opacity="0.45"/>
                <path d="M39.1 79Q39.3 79.2 39.5 79.1 M39.1 79Q39.2 79.1 39.4 79.2 M39.2 78.8Q39.4 78.7 39.7 78.8" stroke="#ffeeda" stroke-width="0.07" opacity="0.78"/>
                <path d="M39.1 79Q39.5 79.1 40 79.2 M39.4 78.5Q39.7 78.7 40.1 78.9 M39.9 77.2Q40.3 77.5 40.7 77.9 M40.1 76.1Q40.5 75.9 40.9 75.7 M40.2 75.1Q40.5 74.9 40.9 74.7 M40.2 74.5Q40.7 74.5 41.1 74.5 M40.2 74.3Q40.7 74.3 41.3 74.3" stroke="#ffeeda" stroke-width="0.08" opacity="0.32"/>
                <path d="M39.1 79Q39.3 79.1 39.4 79.3 M39.4 78.5Q39.3 78.7 39.6 78.9 M40.2 75.7Q40.4 75.6 40.7 75.7 M40.2 74.3Q40.6 74.4 40.6 74.7 M40.2 74.1Q40.4 73.9 40.6 73.9 M40.2 73.9Q40.5 73.8 40.7 74" stroke="#fadcbd" stroke-width="0.09" opacity="0.78"/>
                <path d="M39.2 78.8Q39.5 78.8 39.8 78.8 M39.8 77.4Q40 77.2 40.3 77.5 M40 76.8Q40.3 76.8 40.6 77 M40.2 75.3Q40.4 75.5 40.7 75.4 M40.2 74.1Q40.5 74.2 40.8 74.1 M40.2 73.7Q40.4 73.8 40.6 73.6" stroke="#fadcbd" stroke-width="0.07" opacity="0.78"/>
                <path d="M39.3 78.7Q39.6 78.7 39.9 78.8 M40.1 76.5Q40.3 76.4 40.6 76.3 M40.2 75.9Q40.4 75.8 40.6 75.6 M40.2 75.9Q40.3 76.1 40.5 75.9 M40.2 75.1Q40.5 75 40.6 74.8 M40.2 74.7Q40.6 74.6 40.7 74.3 M40.2 74.7Q40.4 74.6 40.6 74.6 M40.2 74.3Q40.4 74.5 40.6 74.5 M40.2 73.7Q40.4 73.4 40.8 73.5" stroke="#fadcbd" stroke-width="0.09" opacity="0.45"/>
                <path d="M39.3 78.7Q39.5 78.8 39.5 79 M39.4 78.5Q39.6 78.7 39.9 78.6 M40.1 76.5Q40.4 76.5 40.4 76.3 M40.1 76.1Q40.4 76.2 40.6 76.4" stroke="#fadcbd" stroke-width="0.11" opacity="0.78"/>
                <path d="M39.4 78.5Q39.6 78.5 39.8 78.7 M39.4 78.3Q39.7 78.2 39.9 78.4 M39.6 78Q39.9 78 40.2 77.9 M40 76.8Q40.2 76.8 40.4 76.9" stroke="#ffeeda" stroke-width="0.11" opacity="0.45"/>
                <path d="M39.5 78.1Q39.9 78.3 40.1 78.1 M39.8 77.4Q40.1 77.4 40.2 77.6 M40.2 75.9Q40.4 76.2 40.8 76.1 M40.2 74.5Q40.4 74.3 40.6 74.2" stroke="#fadcbd" stroke-width="0.07" opacity="0.62"/>
                <path d="M39.5 78.1Q39.5 78.4 39.8 78.5 M40.1 76.1Q40.2 75.9 40.5 76 M40.2 74.5Q40.4 74.6 40.6 74.7" stroke="#ffeeda" stroke-width="0.09" opacity="0.78"/>
                <path d="M39.6 78Q39.9 78.1 40.3 78 M40.2 73.9Q40.4 74.1 40.7 74.1 M40.2 73.5Q40.4 73.3 40.6 73.1" stroke="#fde6cf" stroke-width="0.11" opacity="0.78"/>
                <path d="M39.8 77.6Q40 77.8 40.2 77.7" stroke="#fde6cf" stroke-width="0.11" opacity="0.45"/>
                <path d="M39.9 77Q40 77.3 40.3 77.3 M40 76.8Q40.2 76.8 40.5 76.7 M40.2 75.3Q40.4 75.3 40.6 75.4" stroke="#fde6cf" stroke-width="0.09" opacity="0.62"/>
                <path d="M40 76.7Q40.1 76.8 40.4 76.9" stroke="#fadcbd" stroke-width="0.09" opacity="0.62"/>
                <path d="M40.1 76.3Q40.4 76.2 40.5 76" stroke="#ffeeda" stroke-width="0.11" opacity="0.62"/>
                <path d="M40.1 76.3Q40.3 76.3 40.4 76.5 M40.2 74.9Q40.3 74.7 40.6 74.8" stroke="#fde6cf" stroke-width="0.07" opacity="0.45"/>
                <path d="M40.1 73.3Q40.4 73.5 40.8 73.3 M37.7 66.5Q38.1 66.4 38.3 66.5 M36.7 64.7Q36.8 64.6 37 64.4 M34.2 63.4Q34.1 63.2 34.3 63.1 M33.2 63.3Q33.4 63.1 33.5 62.8 M31.8 63.1Q31.7 62.8 31.9 62.5" stroke="#a67c68" stroke-width="0.11" opacity="0.78"/>
                <path d="M40.1 73.3Q40.4 73.4 40.5 73.2 M39.9 71.8Q40.1 71.7 40.4 71.6 M39.4 69.9Q39.7 69.8 39.8 69.5 M39.3 69.7Q39.5 69.4 39.7 69.6 M39 68.9Q39.2 68.7 39.4 68.5 M35.7 63.8Q35.9 63.8 36.1 63.5 M35.7 63.8Q35.9 63.6 36.1 63.3 M33 63.2Q33.2 63 33.1 62.8 M32.4 63.2Q32.4 62.9 32.6 62.8 M31.6 63.1Q31.7 62.9 31.8 62.8 M29.4 63Q29.2 62.9 29.2 62.6 M29.4 63Q29.6 62.7 29.8 62.5 M29.2 63Q29.3 62.6 29 62.4" stroke="#b58973" stroke-width="0.09" opacity="0.45"/>
                <path d="M40.1 73.3Q40.6 73.2 41.2 73 M40.1 72.9Q40.5 72.7 40.9 72.4 M40.1 72.9Q40.5 73.1 40.8 73.4 M39.5 70.4Q40 70.1 40.4 69.9 M35.7 63.8Q36 63.4 36.4 63 M34.6 63.5Q34.5 63 34.5 62.5 M34 63.4Q33.8 63.1 33.6 62.8 M29.6 63Q29.7 62.6 29.8 62.1 M29.2 63Q29.2 62.5 29.2 62" stroke="#b58973" stroke-width="0.08" opacity="0.32"/>
                <path d="M40.1 73.3Q40.3 73.5 40.6 73.4 M39.4 69.9Q39.5 69.7 39.7 69.7 M38.9 68.7Q39.1 68.6 39.4 68.6 M36.8 64.9Q37.1 64.8 37.3 64.7 M36.4 64.1Q36.6 64.1 36.9 63.9 M33.2 63.3Q33.3 63 33.1 62.9 M32.6 63.2Q32.7 62.9 32.4 62.9 M29.6 63Q29.8 62.8 29.6 62.6" stroke="#a67c68" stroke-width="0.11" opacity="0.45"/>
                <path d="M40.1 73.1Q40.4 73 40.7 72.9 M38.8 68.4Q39.1 68.5 39.4 68.5 M38.3 67.5Q38.5 67.5 38.7 67.4 M35.5 63.8Q35.7 63.6 35.9 63.4 M34.6 63.5Q34.3 63.4 34.3 63 M31.6 63.1Q31.7 62.9 31.8 62.6 M31 63.1Q31.1 62.8 31.1 62.5 M29.2 63Q29.2 62.7 29.4 62.6" stroke="#a67c68" stroke-width="0.07" opacity="0.62"/>
                <path d="M40.1 73.1Q40.4 73.2 40.5 73.3 M40 72.5Q40.2 72.3 40.5 72.1 M39.8 71.2Q40.1 71.2 40.3 71.4 M39.5 70.2Q39.8 70 40.1 70.1 M39.1 69.1Q39.3 68.9 39.6 68.8 M39 68.9Q39.3 68.8 39.4 68.5 M38.9 68.7Q39.1 68.6 39.4 68.5 M38.3 67.5Q38.5 67.4 38.7 67.3 M38.2 67.3Q38.5 67.1 38.9 67.2 M37.6 66.3Q37.8 66.1 38 66 M36.9 65.3Q37.1 65.2 37.3 65.1 M35.9 63.9Q35.9 63.6 36 63.2 M33.6 63.3Q33.7 63 34 62.9 M33.4 63.3Q33.2 63.1 33.3 62.8" stroke="#c59a83" stroke-width="0.09" opacity="0.45"/>
                <path d="M40.1 73.1Q40.4 73.2 40.5 73 M40 72.5Q40.2 72.7 40.5 72.6 M39.8 71.4Q40 71.5 40.2 71.4 M39.7 71Q40 71 40.1 70.8 M39.4 70Q39.7 69.9 39.8 70 M39.2 69.5Q39.5 69.7 39.9 69.6 M39.1 69.1Q39.3 69.1 39.5 69.1 M38.9 68.6Q39 68.4 39.3 68.4 M36.8 64.9Q37 64.8 37.2 64.7 M32.6 63.2Q32.8 63.1 32.8 62.8 M31.4 63.1Q31.4 62.7 31.2 62.6 M30.6 63Q30.6 62.8 30.8 62.7 M30.6 63Q30.6 62.7 30.4 62.5" stroke="#c59a83" stroke-width="0.11" opacity="0.45"/>
                <path d="M40.1 72.9Q40.3 72.9 40.4 72.7 M40.1 72.7Q40.2 72.6 40.5 72.6 M39.8 71.6Q40.1 71.3 40.3 71.2 M39.8 71.2Q40 71 40.2 71.2 M39.5 70.4Q39.8 70.3 39.9 70.1 M39.2 69.3Q39.1 69.1 39.4 69 M37.1 65.7Q37.1 65.4 37.4 65.2 M36.8 65.1Q37.1 65.1 37.4 65.2 M36.6 64.4Q36.6 64.2 36.9 64.1 M31.8 63.1Q31.9 62.8 32 62.6 M31.2 63.1Q31.3 62.8 31.4 62.6 M29.6 63Q29.8 62.7 29.6 62.5" stroke="#b58973" stroke-width="0.11" opacity="0.78"/>
                <path d="M40.1 72.9Q40.3 73.2 40.6 73.1 M40 72.3Q40.1 72.1 40.4 72.1 M40 72.3Q40.2 72.1 40.5 72.2 M39.7 71Q40 70.9 40.1 71 M38.5 67.8Q38.8 67.9 38.9 67.7 M38.2 67.1Q38.2 67 38.4 66.8 M37.5 66.2Q37.7 66 37.9 65.9 M36.6 64.5Q36.9 64.5 37.2 64.5 M33.6 63.3Q33.7 63.1 33.5 62.9 M32.8 63.2Q32.5 63 32.6 62.6 M32.4 63.2Q32.4 62.9 32.5 62.7 M32 63.1Q31.9 62.8 32.2 62.8 M30 63Q30.3 62.9 30.2 62.6 M29.6 63Q29.6 62.7 29.9 62.5" stroke="#c59a83" stroke-width="0.07" opacity="0.45"/>
                <path d="M40.1 72.9Q40.4 72.9 40.6 73.1 M39.2 69.3Q39.3 69 39.6 69 M37.8 66.6Q38.1 66.5 38 66.3 M37.6 66.3Q37.9 66.2 38.1 66 M34.4 63.5Q34.4 63.2 34.5 63 M31 63.1Q30.9 62.7 31.2 62.6" stroke="#b58973" stroke-width="0.07" opacity="0.62"/>
                <path d="M40.1 72.7Q40.3 72.8 40.5 72.9 M39.5 70.4Q39.8 70.4 40.1 70.6 M38.2 67.1Q38.4 67.1 38.6 67 M37.6 66.3Q37.8 66.4 38 66.3 M37.4 66Q37.6 66 37.8 65.9 M37.3 65.8Q37.6 65.9 37.8 65.6 M32.6 63.2Q32.5 62.9 32.6 62.6 M30.4 63Q30.5 62.6 30.3 62.4" stroke="#c59a83" stroke-width="0.11" opacity="0.78"/>
                <path d="M40.1 72.7Q40.2 72.5 40.5 72.5 M39.2 69.3Q39.1 69 39.5 68.8 M38.3 67.5Q38.7 67.5 38.6 67.2 M37.8 66.6Q38.1 66.5 38.2 66.6 M34.9 63.6Q35.1 63.3 35.3 63.2 M34.6 63.5Q34.7 63.2 34.5 63 M32.4 63.2Q32.5 62.9 32.5 62.6" stroke="#a67c68" stroke-width="0.11" opacity="0.62"/>
                <path d="M40 72.5Q40.4 72.5 40.8 72.4 M40 72.3Q40.3 71.9 40.6 71.5 M40 72.3Q40.4 72.2 40.7 72.1 M39.8 71.4Q40.3 71.3 40.9 71.2 M39.7 71Q40.1 70.8 40.6 70.5 M39.4 70Q39.8 70.1 40.1 70.1 M39.1 69.1Q39.6 69.1 40.1 69.1 M37.9 66.8Q38.4 66.9 38.9 66.9 M34.4 63.5Q34.1 63.2 33.8 62.9 M32.8 63.2Q32.8 62.9 32.8 62.5 M32.6 63.2Q32.8 62.7 33 62.2 M29 63Q28.9 62.6 28.8 62.3" stroke="#c59a83" stroke-width="0.08" opacity="0.32"/>
                <path d="M40 72.5Q40.3 72.6 40.5 72.7 M39.6 70.6Q39.8 70.7 40.1 70.7 M37.8 66.6Q38.1 66.6 38.3 66.4 M36.8 65.1Q37.2 65 37.2 64.8 M35.9 63.9Q36.1 63.7 36 63.4 M33.8 63.4Q33.8 63.1 33.7 62.9 M32.2 63.1Q32.4 63 32.4 62.7 M30.8 63Q30.8 62.8 30.9 62.6 M30.6 63Q30.7 62.7 30.5 62.7 M29.4 63Q29.2 62.8 29.3 62.5" stroke="#b58973" stroke-width="0.11" opacity="0.62"/>
                <path d="M40 72.3Q40.3 72.3 40.5 72.1 M39.9 71.8Q40 71.6 40.3 71.7 M34.9 63.6Q34.8 63.5 34.8 63.2 M34 63.4Q33.9 63.2 33.9 63 M32.2 63.1Q32 62.9 32.2 62.7" stroke="#b58973" stroke-width="0.09" opacity="0.78"/>
                <path d="M40 72.1Q40.3 72 40.5 72.2 M39.8 71.4Q40 71.1 40.3 71 M37.5 66.2Q37.7 66.2 37.9 66.2 M37.5 66.2Q37.6 65.9 37.7 65.7 M36.6 64.5Q36.9 64.5 37.2 64.4 M36.5 64.2Q36.8 64.3 37.1 64.2 M34.7 63.5Q34.6 63.3 34.6 62.9 M34.2 63.4Q34 63.2 34 62.8 M31.4 63.1Q31.2 62.9 31.2 62.6 M30.2 63Q30.2 62.8 30.4 62.6 M30 63Q30.2 62.8 30.2 62.5" stroke="#c59a83" stroke-width="0.11" opacity="0.62"/>
                <path d="M40 72.1Q40.3 72.1 40.3 71.9 M39.6 70.8Q39.7 70.6 39.9 70.4 M38.5 67.8Q38.9 67.9 39.1 67.7 M38.5 67.8Q38.5 67.5 38.9 67.5 M38.4 67.7Q38.6 67.5 38.7 67.3 M38.2 67.3Q38.3 67 38.5 66.7 M37.9 66.8Q38.2 66.7 38.4 66.7 M34.9 63.6Q35.1 63.3 35.2 63 M33 63.2Q32.9 63.1 32.8 62.9 M32.8 63.2Q32.6 63.1 32.6 62.9" stroke="#c59a83" stroke-width="0.07" opacity="0.78"/>
                <path d="M40 72.1Q40.2 71.9 40.4 71.7 M39.7 71Q39.9 70.8 40.2 70.8 M38.9 68.6Q39.1 68.6 39.3 68.4 M38.8 68.4Q39.1 68.3 39.3 68.1 M37.3 65.8Q37.6 65.9 37.8 65.6 M36.6 64.4Q36.8 64.4 37.1 64.4 M34.2 63.4Q34.1 63.2 34.3 63 M33.8 63.4Q33.6 63.2 33.8 63" stroke="#b58973" stroke-width="0.11" opacity="0.45"/>
                <path d="M39.9 72Q40.2 72 40.5 71.9 M39.3 69.7Q39.6 69.6 39.8 69.9 M39 68.9Q39.3 68.7 39.5 68.9 M38.6 68Q38.8 67.8 39 67.9 M38.6 68Q38.9 68 39.2 68.1 M36.8 64.9Q37.1 64.9 37.1 64.6 M36.2 64Q36.3 63.7 36.1 63.5 M35.5 63.8Q35.5 63.5 35.5 63.3 M35.3 63.7Q35.6 63.5 35.8 63.3 M34.4 63.5Q34.3 63.1 34.1 62.9 M34 63.4Q34.2 63.3 34.1 63 M31.4 63.1Q31.5 62.9 31.7 62.8 M30.8 63Q30.9 62.9 30.9 62.6 M30 63Q30.3 62.8 30.4 62.5 M29.8 63Q30 62.8 29.9 62.5" stroke="#c59a83" stroke-width="0.07" opacity="0.62"/>
                <path d="M39.9 72Q40.2 72 40.5 72.1 M38.4 67.7Q38.6 67.5 38.9 67.6 M37.1 65.7Q37.4 65.5 37.5 65.2 M36.5 64.2Q36.6 64.1 36.8 64.1 M36 64Q36.3 63.8 36.1 63.5 M35.1 63.6Q35.2 63.4 35.4 63.2 M34.6 63.5Q34.5 63.3 34.4 63.1 M33.4 63.3Q33.3 63.1 33.5 62.9 M30.4 63Q30.5 62.8 30.6 62.6" stroke="#b58973" stroke-width="0.07" opacity="0.78"/>
                <path d="M39.9 72Q40.1 72 40.4 72 M39.5 70.2Q39.8 70.3 40.1 70.5 M38.9 68.6Q39.1 68.7 39.4 68.5 M38.2 67.3Q38.6 67.2 38.6 66.9 M37.9 66.8Q38.1 66.7 38.3 66.5 M35.1 63.6Q35 63.4 35.2 63.1 M33.2 63.3Q33.4 63.1 33.3 62.9 M32.2 63.1Q32 62.9 31.8 62.6 M29.8 63Q29.6 62.8 29.7 62.5 M29 63Q29 62.7 28.9 62.4 M29 63Q29 62.7 29.1 62.4" stroke="#c59a83" stroke-width="0.09" opacity="0.78"/>
                <path d="M39.9 71.8Q40.2 71.8 40.5 71.6 M39.8 71.4Q40 71.2 40.2 71.4 M39.2 69.5Q39.4 69.7 39.7 69.6 M38.7 68.2Q39 68 39 67.6 M37.9 66.8Q37.9 66.6 38.2 66.5 M37 65.5Q37.4 65.3 37.7 65.4 M36.6 64.4Q36.9 64.2 37.1 64.1 M36.2 64Q36.3 63.8 36.6 63.8 M35.5 63.8Q35.5 63.5 35.3 63.3 M33.4 63.3Q33.2 63.1 33.3 62.8 M31.6 63.1Q31.7 62.8 31.6 62.6" stroke="#c59a83" stroke-width="0.09" opacity="0.62"/>
                <path d="M39.8 71.6Q40.1 71.3 40.3 71.1 M39.4 70Q39.7 70.1 40 70 M38.9 68.7Q39.2 68.6 39.5 68.5 M36.9 65.3Q37.2 65.4 37.3 65.1 M36.2 64Q36.2 63.7 36.2 63.4 M33.8 63.4Q34 63.4 34 63 M32.8 63.2Q32.9 62.8 32.6 62.6 M32 63.1Q32.2 62.9 32.4 62.7 M30.2 63Q30.2 62.7 30.5 62.6" stroke="#a67c68" stroke-width="0.07" opacity="0.78"/>
                <path d="M39.8 71.6Q40.1 71.6 40.3 71.6 M39.6 70.8Q39.8 70.6 39.9 70.5 M39.6 70.6Q39.8 70.6 40 70.6 M39.4 70Q39.8 70 39.8 69.7 M38.7 68.2Q38.9 68 39.2 68 M37.7 66.5Q37.7 66.2 37.9 66 M36.7 64.7Q36.8 64.4 37.1 64.3 M35.9 63.9Q36.1 63.6 36.3 63.5 M35.7 63.8Q35.8 63.6 36 63.4 M34 63.4Q33.8 63.1 34 62.7 M33.6 63.3Q33.3 63.1 33.5 62.7 M33 63.2Q33.1 62.9 32.9 62.8 M32 63.1Q32.1 62.9 32.1 62.6" stroke="#a67c68" stroke-width="0.09" opacity="0.62"/>
                <path d="M39.8 71.2Q40 71 40.3 70.9 M38.6 68Q38.8 68 39.1 67.9 M37.7 66.5Q38 66.4 38.2 66.3 M36.9 65.3Q37.1 65.1 37.2 64.9 M36 64Q36.1 63.8 36.2 63.6 M35.1 63.6Q35.4 63.6 35.4 63.3 M31.2 63.1Q31.3 62.8 31.1 62.6 M30.4 63Q30.3 62.8 30.4 62.6" stroke="#b58973" stroke-width="0.09" opacity="0.62"/>
                <path d="M39.6 70.8Q39.9 70.7 40.2 70.8 M39.5 70.2Q39.7 70.1 39.9 70 M38.8 68.4Q39.1 68.3 39.1 68 M37.3 65.8Q37.5 65.6 37.7 65.8 M37 65.5Q37.3 65.4 37.5 65.2 M35.3 63.7Q35.4 63.4 35.6 63.4 M34.7 63.5Q34.8 63.2 35.1 63 M34.4 63.5Q34.1 63.4 34.3 63.1 M30.2 63Q30.2 62.8 30.1 62.5 M29.8 63Q29.7 62.7 30 62.5 M29.2 63Q29.1 62.8 29.1 62.5 M29 63Q28.9 62.8 28.9 62.5" stroke="#a67c68" stroke-width="0.09" opacity="0.78"/>
                <path d="M39.6 70.6Q39.9 70.7 40.2 70.8 M39.3 69.7Q39.4 69.5 39.6 69.5 M39.1 69.1Q39.3 69.1 39.4 68.9 M38.7 68.2Q39.1 68.1 39.3 68.3 M37.4 66Q37.7 66 37.7 65.6 M37.4 66Q37.7 66 37.9 65.8 M37 65.5Q37.4 65.4 37.4 65.1 M36.6 64.5Q37 64.6 37.2 64.2 M36.5 64.2Q36.6 64.1 36.6 63.9 M36.4 64.1Q36.5 63.9 36.7 63.8 M36 64Q36.1 63.6 36 63.4 M35.3 63.7Q35.5 63.4 35.6 63.1 M34.7 63.5Q34.7 63.4 34.6 63.2 M31.2 63.1Q31 63 30.9 62.7 M30.8 63Q30.9 62.8 30.7 62.6" stroke="#b58973" stroke-width="0.07" opacity="0.45"/>
                <path d="M39.5 70.4Q39.9 70.4 40.2 70.3 M39.4 69.9Q39.5 70.1 39.9 70 M38.4 67.7Q38.8 67.4 39.1 67.6 M38.1 67Q38.4 67 38.6 66.8 M37.1 65.7Q37.3 65.5 37.5 65.4 M36.8 65.1Q37.1 65.1 37.3 65.2 M36.4 64.1Q36.3 63.8 36.5 63.5 M31 63.1Q31.1 62.7 31.1 62.4" stroke="#a67c68" stroke-width="0.09" opacity="0.45"/>
                <path d="M39.2 69.5Q39.5 69.4 39.7 69.6 M38.2 67.1Q38.4 67.1 38.4 66.9 M38.1 67Q38.4 66.9 38.6 67 M38.1 67Q38.2 66.7 38.3 66.4 M36.7 64.7Q37 64.6 37.3 64.7 M31.8 63.1Q31.8 62.8 31.6 62.7" stroke="#a67c68" stroke-width="0.07" opacity="0.45"/>
                <path d="M38.2 67.1Q38.4 66.7 38.7 66.2 M38.1 67Q38.1 66.5 38.2 66.1 M37.1 65.7Q37.5 65.5 37.9 65.4 M36.9 65.3Q37.3 65.1 37.7 64.8 M36.7 64.7Q37.2 64.7 37.7 64.6 M36.4 64.1Q36.3 63.7 36.2 63.3 M31 63.1Q31.2 62.6 31.4 62.1" stroke="#a67c68" stroke-width="0.08" opacity="0.32"/>
                <path d="M28.6 63Q28.6 62.6 28.3 62.5 M27.8 63Q28.1 62.9 28 62.6 M27.4 63Q27.4 62.7 27.4 62.5 M26.2 63Q26.5 62.9 26.5 62.5 M25.4 63Q25.6 62.8 25.5 62.5 M24.2 63.1Q24.1 62.8 24.4 62.7 M20.6 63.1Q20.4 63 20.4 62.7 M20.6 63.1Q20.8 62.8 20.6 62.5 M19.6 63.1Q19.4 62.9 19.5 62.6 M18.8 63.2Q19 62.9 19 62.6 M18.6 63.2Q18.3 63.1 18.4 62.7" stroke="#f6c594" stroke-width="0.09" opacity="0.45"/>
                <path d="M26.2 63Q26.4 62.9 26.4 62.6 M19.4 63.1Q19.6 63 19.5 62.7 M18.6 63.2Q18.5 62.9 18.4 62.7" stroke="#f6c594" stroke-width="0.07" opacity="0.62"/>
                <path d="M25.6 63Q25.7 62.8 25.6 62.5 M25 63Q25.2 62.9 25.2 62.7 M23.4 63.1Q23.4 62.7 23.6 62.5 M22.6 63.1Q22.6 62.8 22.4 62.7 M18 63.2Q18 62.9 18.1 62.7" stroke="#fbd5ae" stroke-width="0.09" opacity="0.45"/>
                <path d="M13.5 63.8Q13.9 64.1 14.1 64.3 M12 64.5Q12.3 64.9 12.4 65.1 M11 65.7Q11.3 66.3 11.5 66.7 M9 68.4Q9.1 68.7 9.4 69.1 M8.3 69.9Q8.8 69.9 9.1 70.1 M7.7 71.5Q8.1 71.3 8.5 71.2 M16.8 63.2Q16.8 63.4 16.8 63.8 M15.1 63.4Q15.1 63.8 15 64" stroke="#d97429" stroke-width="0.15" opacity="0.3"/>
                <path d="M9.9 67Q10.3 67 10.7 67.2 M7.3 73.1Q7.8 73.1 8.1 73.2 M7.1 74.8Q7.4 74.9 7.9 75.1" stroke="#e98433" stroke-width="0.15" opacity="0.3"/>
                <path d="M7.2 76.4Q7.3 76.5 7.7 76.5 M7.5 78.1Q7.7 77.9 7.9 77.7 M28.6 62.9Q28.7 63.2 28.5 63.4 M25.2 63Q25.1 63.3 25.2 63.7 M21.9 63Q22 63.4 22 63.7" stroke="#e6b07f" stroke-width="0.15" opacity="0.3"/>
                <path d="M8.3 79.6Q8.6 79.5 8.8 79.4 M26.9 62.9Q27 63.3 27 63.6 M23.6 63Q23.5 63.3 23.5 63.8 M20.2 63.1Q20.3 63.4 20.2 64 M18.5 63.1Q18.6 63.5 18.8 64.1" stroke="#f2c095" stroke-width="0.15" opacity="0.3"/>
                <path d="M8.8 81.1Q9 80.9 9.3 80.6 M11.8 82.4Q12 82.2 12.3 81.8 M19.9 80.9Q19.9 80.6 19.8 80.2 M23.1 82Q23.1 81.5 22.9 81 M26.3 82.9Q26.3 82.6 26.2 82.4 M29.6 82.4Q29.7 82.1 29.9 81.5 M31.2 81.9Q31 81.5 30.7 81.3 M34.6 81.4Q34.4 81.2 34.4 80.8 M36.2 81.8Q36.2 81.6 36.5 81.3 M37.7 81.4Q37.6 81.1 37.5 80.9" stroke="#fadfbd" stroke-width="0.15" opacity="0.3"/>
                <path d="M10.3 81.8Q10.6 81.4 11.1 81.2 M15 82Q14.8 81.6 14.8 81.2 M18.2 81Q18.1 80.4 18.2 80 M24.7 82.6Q24.8 82.3 25 82.1 M28 82.8Q28 82.6 27.8 82.3" stroke="#fde6c8" stroke-width="0.15" opacity="0.3"/>
                <path d="M13.5 82.6Q13.2 82.3 12.8 81.9 M16.6 81.4Q16.6 81.1 16.6 80.9 M21.6 81.4Q21.5 81.1 21.4 80.8 M32.9 81.4Q32.7 81.2 32.5 80.9" stroke="#f3d2ae" stroke-width="0.15" opacity="0.3"/>
                <path d="M38.6 80Q38.3 79.9 38 79.6 M40.3 75.3Q39.8 75.3 39.4 75.1 M40.2 73.7Q39.8 73.5 39.4 73.3" stroke="#fadcbd" stroke-width="0.15" opacity="0.3"/>
                <path d="M39.4 78.5Q39.3 78.2 39 77.9 M40 77Q39.6 76.9 39.3 77" stroke="#ffeeda" stroke-width="0.15" opacity="0.3"/>
                <path d="M40 72Q39.6 72.3 39.2 72.5 M37.4 65.9Q37.1 66 36.7 66 M35.3 63.6Q35.2 63.9 35.3 64.1 M33.6 63.3Q33.6 63.6 33.6 64 M32 63Q31.9 63.4 31.7 63.8" stroke="#b08772" stroke-width="0.15" opacity="0.3"/>
                <path d="M39.6 70.4Q39.1 70.4 38.9 70.6 M39 68.8Q38.6 68.9 38.4 68.9 M38.3 67.3Q37.9 67.5 37.4 67.6 M36.7 64.4Q36.6 64.7 36.3 64.9 M30.3 62.9Q30.3 63.2 30.5 63.4" stroke="#98705c" stroke-width="0.15" opacity="0.3"/>
                </g>
                            </g>
                            <g transform="translate(23.25 78) rotate(4)"><ellipse cx=".05" cy=".2" rx="1.54" ry="1.64" fill="#5e3622" opacity=".26" filter="url(#mpct-b06)"/><ellipse cx="0" cy="0" rx="1.24" ry="1.32" fill="url(#mpct-eye)"/><ellipse cx="0.32" cy="-0.61" rx="0.64" ry="0.4" fill="#c48f76" opacity=".5" filter="url(#mpct-b04)"/><ellipse cx="0.55" cy="-0.77" rx="0.27" ry="0.21" fill="#e3b89f" opacity=".35" filter="url(#mpct-b04)"/><ellipse cx="-0.3" cy="0.77" rx="0.93" ry="0.5" fill="#2f1812" opacity=".42" filter="url(#mpct-b04)"/></g>
                            <g transform="translate(31.25 77.77) rotate(6)"><ellipse cx=".05" cy=".2" rx="1.48" ry="1.71" fill="#5e3622" opacity=".26" filter="url(#mpct-b06)"/><ellipse cx="0" cy="0" rx="1.19" ry="1.38" fill="url(#mpct-eye)"/><ellipse cx="0.31" cy="-0.63" rx="0.62" ry="0.41" fill="#c48f76" opacity=".5" filter="url(#mpct-b04)"/><ellipse cx="0.52" cy="-0.8" rx="0.26" ry="0.22" fill="#e3b89f" opacity=".35" filter="url(#mpct-b04)"/><ellipse cx="-0.29" cy="0.8" rx="0.89" ry="0.52" fill="#2f1812" opacity=".42" filter="url(#mpct-b04)"/></g>
                            <g class="mpct-mouth"><path d="M25.92 78.35 C25.85 78.71 26.2 78.98 26.59 78.94 C26.93 78.91 27.18 78.55 27.4 78.29 C27.62 78.55 27.87 78.91 28.21 78.94 C28.6 78.98 28.95 78.71 28.88 78.35" fill="none" stroke="#4a2a20" stroke-width="0.67" stroke-linecap="round" stroke-linejoin="round" opacity=".42" transform="translate(0 .12)" filter="url(#mpct-b04)"/><path d="M25.92 78.35 C25.85 78.71 26.2 78.98 26.59 78.94 C26.93 78.91 27.18 78.55 27.4 78.29 C27.62 78.55 27.87 78.91 28.21 78.94 C28.6 78.98 28.95 78.71 28.88 78.35" fill="none" stroke="#633a2d" stroke-width="0.53" stroke-linecap="round" stroke-linejoin="round"/><path d="M25.92 78.35 C25.85 78.71 26.2 78.98 26.59 78.94 C26.93 78.91 27.18 78.55 27.4 78.29 C27.62 78.55 27.87 78.91 28.21 78.94 C28.6 78.98 28.95 78.71 28.88 78.35" fill="none" stroke="#a06a55" stroke-width="0.17" stroke-linecap="round" opacity=".42" transform="translate(0 -.1)"/></g>
                        </g>
                        <!-- 顶部：橘色小猫（小耳朵心形头顶）+ 左侧毛绒尾巴 -->
                        <g class="mpct-cat mpct-top">
                            <!-- 尾巴：独立毛绒球，在猫身后面 -->
                            <g class="mpct-tail" filter="url(#mpct-furTail)">
                                <path d="M9.22 58.48 C9.23 58.62 9.24 58.75 9.25 58.88 C9.25 59.01 9.26 59.15 9.25 59.28 C9.25 59.41 9.25 59.54 9.24 59.68 C9.23 59.81 9.22 59.94 9.2 60.07 C9.18 60.2 9.16 60.33 9.13 60.46 C9.11 60.59 9.08 60.72 9.04 60.85 C9.01 60.98 8.97 61.11 8.93 61.23 C8.89 61.36 8.84 61.48 8.79 61.6 C8.74 61.73 8.68 61.85 8.62 61.96 C8.56 62.08 8.49 62.2 8.42 62.31 C8.35 62.42 8.28 62.53 8.2 62.64 C8.12 62.74 8.04 62.85 7.95 62.95 C7.86 63.04 7.77 63.14 7.67 63.23 C7.57 63.32 7.47 63.4 7.36 63.48 C7.25 63.56 7.14 63.63 7.03 63.69 C6.91 63.76 6.79 63.82 6.67 63.87 C6.55 63.92 6.42 63.96 6.29 64 C6.17 64.03 6.04 64.06 5.9 64.08 C5.77 64.1 5.64 64.11 5.51 64.11 C5.38 64.11 5.24 64.1 5.11 64.08 C4.98 64.07 4.85 64.04 4.72 64.01 C4.59 63.98 4.47 63.94 4.34 63.89 C4.22 63.84 4.1 63.79 3.98 63.73 C3.86 63.67 3.75 63.6 3.64 63.53 C3.52 63.46 3.42 63.38 3.31 63.3 C3.21 63.21 3.11 63.12 3.01 63.03 C2.92 62.94 2.83 62.85 2.74 62.75 C2.65 62.65 2.57 62.54 2.49 62.44 C2.41 62.33 2.33 62.22 2.26 62.11 C2.19 62 2.12 61.89 2.06 61.77 C1.99 61.65 1.93 61.54 1.88 61.42 C1.82 61.3 1.77 61.17 1.72 61.05 C1.67 60.93 1.63 60.8 1.59 60.68 C1.55 60.55 1.51 60.42 1.48 60.29 C1.44 60.17 1.42 60.04 1.39 59.91 C1.37 59.78 1.34 59.64 1.33 59.51 C1.31 59.38 1.29 59.25 1.28 59.12 C1.27 58.99 1.27 58.85 1.27 58.72 C1.26 58.59 1.26 58.46 1.27 58.32 C1.28 58.19 1.29 58.06 1.3 57.93 C1.31 57.79 1.33 57.66 1.35 57.53 C1.37 57.4 1.4 57.27 1.43 57.14 C1.46 57.01 1.49 56.88 1.53 56.76 C1.57 56.63 1.61 56.51 1.66 56.38 C1.71 56.26 1.76 56.14 1.81 56.02 C1.87 55.9 1.93 55.78 1.99 55.66 C2.06 55.55 2.13 55.43 2.2 55.32 C2.28 55.21 2.36 55.11 2.44 55.01 C2.53 54.9 2.62 54.8 2.71 54.71 C2.8 54.62 2.9 54.53 3 54.44 C3.11 54.36 3.21 54.28 3.32 54.21 C3.43 54.14 3.55 54.07 3.67 54.01 C3.79 53.95 3.91 53.9 4.04 53.86 C4.16 53.82 4.29 53.78 4.42 53.75 C4.55 53.73 4.68 53.71 4.81 53.7 C4.95 53.69 5.08 53.69 5.21 53.7 C5.34 53.7 5.48 53.72 5.61 53.75 C5.74 53.77 5.86 53.8 5.99 53.84 C6.12 53.88 6.24 53.93 6.36 53.98 C6.48 54.04 6.6 54.1 6.72 54.17 C6.83 54.23 6.94 54.31 7.05 54.38 C7.16 54.46 7.26 54.54 7.36 54.63 C7.46 54.72 7.55 54.81 7.65 54.91 C7.74 55 7.83 55.1 7.91 55.21 C7.99 55.31 8.07 55.41 8.15 55.52 C8.22 55.63 8.3 55.74 8.36 55.86 C8.43 55.97 8.5 56.09 8.56 56.21 C8.62 56.32 8.67 56.44 8.72 56.57 C8.78 56.69 8.82 56.81 8.87 56.94 C8.91 57.06 8.95 57.19 8.99 57.31 C9.03 57.44 9.06 57.57 9.09 57.7 C9.12 57.83 9.14 57.96 9.16 58.09 C9.19 58.22 9.2 58.35 9.22 58.48 Z" fill="none" stroke="#d97e38" stroke-width="1.1" opacity=".17" filter="url(#mpct-b14)"/>
                                <path d="M9.22 58.48 C9.23 58.62 9.24 58.75 9.25 58.88 C9.25 59.01 9.26 59.15 9.25 59.28 C9.25 59.41 9.25 59.54 9.24 59.68 C9.23 59.81 9.22 59.94 9.2 60.07 C9.18 60.2 9.16 60.33 9.13 60.46 C9.11 60.59 9.08 60.72 9.04 60.85 C9.01 60.98 8.97 61.11 8.93 61.23 C8.89 61.36 8.84 61.48 8.79 61.6 C8.74 61.73 8.68 61.85 8.62 61.96 C8.56 62.08 8.49 62.2 8.42 62.31 C8.35 62.42 8.28 62.53 8.2 62.64 C8.12 62.74 8.04 62.85 7.95 62.95 C7.86 63.04 7.77 63.14 7.67 63.23 C7.57 63.32 7.47 63.4 7.36 63.48 C7.25 63.56 7.14 63.63 7.03 63.69 C6.91 63.76 6.79 63.82 6.67 63.87 C6.55 63.92 6.42 63.96 6.29 64 C6.17 64.03 6.04 64.06 5.9 64.08 C5.77 64.1 5.64 64.11 5.51 64.11 C5.38 64.11 5.24 64.1 5.11 64.08 C4.98 64.07 4.85 64.04 4.72 64.01 C4.59 63.98 4.47 63.94 4.34 63.89 C4.22 63.84 4.1 63.79 3.98 63.73 C3.86 63.67 3.75 63.6 3.64 63.53 C3.52 63.46 3.42 63.38 3.31 63.3 C3.21 63.21 3.11 63.12 3.01 63.03 C2.92 62.94 2.83 62.85 2.74 62.75 C2.65 62.65 2.57 62.54 2.49 62.44 C2.41 62.33 2.33 62.22 2.26 62.11 C2.19 62 2.12 61.89 2.06 61.77 C1.99 61.65 1.93 61.54 1.88 61.42 C1.82 61.3 1.77 61.17 1.72 61.05 C1.67 60.93 1.63 60.8 1.59 60.68 C1.55 60.55 1.51 60.42 1.48 60.29 C1.44 60.17 1.42 60.04 1.39 59.91 C1.37 59.78 1.34 59.64 1.33 59.51 C1.31 59.38 1.29 59.25 1.28 59.12 C1.27 58.99 1.27 58.85 1.27 58.72 C1.26 58.59 1.26 58.46 1.27 58.32 C1.28 58.19 1.29 58.06 1.3 57.93 C1.31 57.79 1.33 57.66 1.35 57.53 C1.37 57.4 1.4 57.27 1.43 57.14 C1.46 57.01 1.49 56.88 1.53 56.76 C1.57 56.63 1.61 56.51 1.66 56.38 C1.71 56.26 1.76 56.14 1.81 56.02 C1.87 55.9 1.93 55.78 1.99 55.66 C2.06 55.55 2.13 55.43 2.2 55.32 C2.28 55.21 2.36 55.11 2.44 55.01 C2.53 54.9 2.62 54.8 2.71 54.71 C2.8 54.62 2.9 54.53 3 54.44 C3.11 54.36 3.21 54.28 3.32 54.21 C3.43 54.14 3.55 54.07 3.67 54.01 C3.79 53.95 3.91 53.9 4.04 53.86 C4.16 53.82 4.29 53.78 4.42 53.75 C4.55 53.73 4.68 53.71 4.81 53.7 C4.95 53.69 5.08 53.69 5.21 53.7 C5.34 53.7 5.48 53.72 5.61 53.75 C5.74 53.77 5.86 53.8 5.99 53.84 C6.12 53.88 6.24 53.93 6.36 53.98 C6.48 54.04 6.6 54.1 6.72 54.17 C6.83 54.23 6.94 54.31 7.05 54.38 C7.16 54.46 7.26 54.54 7.36 54.63 C7.46 54.72 7.55 54.81 7.65 54.91 C7.74 55 7.83 55.1 7.91 55.21 C7.99 55.31 8.07 55.41 8.15 55.52 C8.22 55.63 8.3 55.74 8.36 55.86 C8.43 55.97 8.5 56.09 8.56 56.21 C8.62 56.32 8.67 56.44 8.72 56.57 C8.78 56.69 8.82 56.81 8.87 56.94 C8.91 57.06 8.95 57.19 8.99 57.31 C9.03 57.44 9.06 57.57 9.09 57.7 C9.12 57.83 9.14 57.96 9.16 58.09 C9.19 58.22 9.2 58.35 9.22 58.48 Z" fill="none" stroke="#d97e38" stroke-width=".5" opacity=".32" filter="url(#mpct-b04)"/>
                                <g clip-path="url(#mpct-clipTailTop)">
                                    <path d="M9.22 58.48 C9.23 58.62 9.24 58.75 9.25 58.88 C9.25 59.01 9.26 59.15 9.25 59.28 C9.25 59.41 9.25 59.54 9.24 59.68 C9.23 59.81 9.22 59.94 9.2 60.07 C9.18 60.2 9.16 60.33 9.13 60.46 C9.11 60.59 9.08 60.72 9.04 60.85 C9.01 60.98 8.97 61.11 8.93 61.23 C8.89 61.36 8.84 61.48 8.79 61.6 C8.74 61.73 8.68 61.85 8.62 61.96 C8.56 62.08 8.49 62.2 8.42 62.31 C8.35 62.42 8.28 62.53 8.2 62.64 C8.12 62.74 8.04 62.85 7.95 62.95 C7.86 63.04 7.77 63.14 7.67 63.23 C7.57 63.32 7.47 63.4 7.36 63.48 C7.25 63.56 7.14 63.63 7.03 63.69 C6.91 63.76 6.79 63.82 6.67 63.87 C6.55 63.92 6.42 63.96 6.29 64 C6.17 64.03 6.04 64.06 5.9 64.08 C5.77 64.1 5.64 64.11 5.51 64.11 C5.38 64.11 5.24 64.1 5.11 64.08 C4.98 64.07 4.85 64.04 4.72 64.01 C4.59 63.98 4.47 63.94 4.34 63.89 C4.22 63.84 4.1 63.79 3.98 63.73 C3.86 63.67 3.75 63.6 3.64 63.53 C3.52 63.46 3.42 63.38 3.31 63.3 C3.21 63.21 3.11 63.12 3.01 63.03 C2.92 62.94 2.83 62.85 2.74 62.75 C2.65 62.65 2.57 62.54 2.49 62.44 C2.41 62.33 2.33 62.22 2.26 62.11 C2.19 62 2.12 61.89 2.06 61.77 C1.99 61.65 1.93 61.54 1.88 61.42 C1.82 61.3 1.77 61.17 1.72 61.05 C1.67 60.93 1.63 60.8 1.59 60.68 C1.55 60.55 1.51 60.42 1.48 60.29 C1.44 60.17 1.42 60.04 1.39 59.91 C1.37 59.78 1.34 59.64 1.33 59.51 C1.31 59.38 1.29 59.25 1.28 59.12 C1.27 58.99 1.27 58.85 1.27 58.72 C1.26 58.59 1.26 58.46 1.27 58.32 C1.28 58.19 1.29 58.06 1.3 57.93 C1.31 57.79 1.33 57.66 1.35 57.53 C1.37 57.4 1.4 57.27 1.43 57.14 C1.46 57.01 1.49 56.88 1.53 56.76 C1.57 56.63 1.61 56.51 1.66 56.38 C1.71 56.26 1.76 56.14 1.81 56.02 C1.87 55.9 1.93 55.78 1.99 55.66 C2.06 55.55 2.13 55.43 2.2 55.32 C2.28 55.21 2.36 55.11 2.44 55.01 C2.53 54.9 2.62 54.8 2.71 54.71 C2.8 54.62 2.9 54.53 3 54.44 C3.11 54.36 3.21 54.28 3.32 54.21 C3.43 54.14 3.55 54.07 3.67 54.01 C3.79 53.95 3.91 53.9 4.04 53.86 C4.16 53.82 4.29 53.78 4.42 53.75 C4.55 53.73 4.68 53.71 4.81 53.7 C4.95 53.69 5.08 53.69 5.21 53.7 C5.34 53.7 5.48 53.72 5.61 53.75 C5.74 53.77 5.86 53.8 5.99 53.84 C6.12 53.88 6.24 53.93 6.36 53.98 C6.48 54.04 6.6 54.1 6.72 54.17 C6.83 54.23 6.94 54.31 7.05 54.38 C7.16 54.46 7.26 54.54 7.36 54.63 C7.46 54.72 7.55 54.81 7.65 54.91 C7.74 55 7.83 55.1 7.91 55.21 C7.99 55.31 8.07 55.41 8.15 55.52 C8.22 55.63 8.3 55.74 8.36 55.86 C8.43 55.97 8.5 56.09 8.56 56.21 C8.62 56.32 8.67 56.44 8.72 56.57 C8.78 56.69 8.82 56.81 8.87 56.94 C8.91 57.06 8.95 57.19 8.99 57.31 C9.03 57.44 9.06 57.57 9.09 57.7 C9.12 57.83 9.14 57.96 9.16 58.09 C9.19 58.22 9.2 58.35 9.22 58.48 Z" fill="url(#mpct-tailTop)"/>
                                    <ellipse cx="4.46" cy="56.87" rx="2.3" ry="2.03" fill="#f2a45c" opacity="0.34" filter="url(#mpct-b20)"/>
                                    <ellipse cx="3.31" cy="62.7" rx="2.39" ry="1.94" fill="#f3cb9e" opacity="0.55" filter="url(#mpct-b20)"/>
                                    <ellipse cx="7.2" cy="60.58" rx="1.41" ry="3.54" transform="rotate(-8 7.2 60.58)" fill="#bb621e" opacity="0.4" filter="url(#mpct-b20)"/>
                                    <ellipse cx="1.9" cy="59.34" rx="1.15" ry="3.09" fill="#c96f2a" opacity="0.22" filter="url(#mpct-b20)"/>
                                    <g fill="none" stroke-linecap="round">
                <path d="M5.2 58.7Q5.2 58 5.3 57.3 M8.5 57.9Q9.1 57.9 9.7 58.2 M3.3 62.8Q3 63.1 2.7 63.3 M6.5 55.2Q6.6 54.8 6.8 54.5 M7.7 58.4Q8.1 58.1 8.4 57.8 M6.3 55.9Q6.3 55.5 6.2 55.1 M8.2 60.3Q8.7 60.8 9.2 61.1 M4.4 61.9Q4.4 62.3 4.4 62.8 M8.6 61.5Q8.8 61.9 9.2 62.1 M5.6 56.6Q5.7 56.2 5.9 55.9 M3.8 60.1Q3.3 60.5 2.7 60.9 M5.8 57.7Q6.2 57.3 6.4 56.8 M7.6 59.4Q8 59.2 8.4 59.2 M6.1 63.2Q6.3 63.9 6.7 64.4 M4.9 62Q4.9 62.5 4.7 62.9 M5.5 58Q5.5 57.2 5.7 56.5 M7.1 56.9Q7.1 56.5 7.4 56.1 M3 60.1Q2.4 60.5 1.9 60.9" stroke="#f2a65e" stroke-width="0.08" opacity="0.18"/>
                <path d="M6.6 56.4Q6.7 56.1 6.7 55.8 M6 58.6Q6.5 58.4 6.7 58 M4.9 55.9Q4.9 55.2 4.9 54.6 M4.9 63.3Q5 63.9 5.3 64.4 M7.5 58.2Q7.9 58.1 8.1 57.8 M7.2 55.7Q7.8 55.3 8.5 55 M2.8 62Q2.3 62.6 1.6 62.9 M4.8 56.8Q4.6 56.1 4.4 55.5 M1.6 57.7Q0.9 57.6 0.2 57.5 M3.6 55.8Q3.4 55.4 3.3 55.1 M5.6 62.9Q5.3 63.3 5.4 63.8 M8.7 60Q9.2 59.9 9.6 60 M4.7 54.7Q4.6 54.3 4.1 54" stroke="#e8954a" stroke-width="0.08" opacity="0.13"/>
                <path d="M2.1 58.8Q1.6 58.5 1.1 58.6 M8.8 58.1Q9.5 58 10.2 58.2 M7.1 58Q7.7 57.8 8.3 58.1 M2.5 58.3Q2.1 58 1.6 57.8 M4.4 56.8Q4.3 56.4 4.4 56 M1.8 56.2Q1.3 56 1 55.7 M2.4 55.5Q2.1 55.1 1.6 55 M6.1 57.1Q6.1 56.6 6 56.1 M2.6 62.2Q2.1 62.7 1.6 63.2 M4 58.2Q3.8 57.8 3.4 57.5 M2.5 60.2Q1.8 60.5 1 60.6 M5.3 62Q5.3 62.5 5.1 63" stroke="#c2691f" stroke-width="0.11" opacity="0.13"/>
                <path d="M4.5 55.6Q4.2 55 3.9 54.5 M4.3 63.4Q4.4 63.8 4.5 64.2 M6.1 54.5Q6.3 53.9 6.8 53.5 M4.3 59.7Q4 59.9 3.6 60 M2.1 61.4Q1.6 61.5 1.3 61.7 M4.4 62.6Q4.5 63 4.6 63.3 M6.2 61.5Q6.6 62.1 7.2 62.4 M5.5 60.8Q5.5 61.4 5.8 61.9 M3.6 61.5Q3.2 61.9 2.8 62.3 M5.5 56.2Q5.8 55.7 6.1 55.2 M5.7 58.6Q6.1 58.4 6.6 58.3 M6.7 55.7Q7.2 55.3 7.5 54.7 M4.3 61.3Q4 61.7 3.7 62.1" stroke="#b5601b" stroke-width="0.11" opacity="0.09"/>
                <path d="M8.1 59.7Q8.5 59.8 8.7 60.2 M7.7 61.1Q8.1 61.5 8.4 62 M2.8 61.5Q2.8 62.3 2.4 63.1 M2.4 58.2Q1.8 57.7 1.2 57.3 M8.3 62.1Q8.6 62.3 9 62.3 M1.8 58.1Q1.2 58.2 0.7 58.2 M6.1 63.5Q6.4 63.9 6.4 64.3 M8.5 59.3Q9 59.5 9.4 59.9 M7.2 55.6Q7.6 55.4 7.8 55 M6.3 60.9Q6.5 61.5 7 61.8 M4.5 58.1Q4.1 57.5 3.7 56.9 M8.4 57.4Q9.1 57.4 9.8 57 M5.1 57.8Q4.6 57.4 4.4 56.8 M3.7 54.5Q3.5 54.1 3.8 53.7 M2.1 60.4Q1.5 60.8 0.9 60.9" stroke="#f2a65e" stroke-width="0.08" opacity="0.13"/>
                <path d="M7.3 56.2Q7.6 55.9 8 55.8 M5 56.5Q5 55.9 5.2 55.4 M5.5 56.3Q5.7 56 5.9 55.7 M7 59.2Q7.8 59.3 8.6 59.1 M5.7 55.8Q5.8 55.1 6 54.4 M4 57.5Q3.7 57.1 3.3 56.6 M2 57.3Q1.3 57 0.5 57 M6.6 58.5Q7.2 58.7 7.9 58.4 M6.3 61.9Q6.5 62.5 6.8 63.1 M8.5 58.1Q9.2 58 9.9 57.7 M8.2 59.2Q8.7 59 9.3 58.9 M7.4 62.9Q7.6 63.4 7.5 64 M5.2 61.3Q5.3 61.8 5.2 62.2 M6.5 63.4Q7 64 7.4 64.5 M6.6 60.5Q6.7 61.1 6.8 61.7 M2 59.7Q1.4 59.9 1.1 60.4 M7.1 62.5Q7.1 63 7.1 63.4 M1.8 58.3Q1.3 58 0.8 57.6" stroke="#e8954a" stroke-width="0.11" opacity="0.13"/>
                <path d="M5.8 62.1Q6 62.8 6 63.5 M3.3 63Q3.3 63.7 3.2 64.5 M5.9 61.2Q6.1 61.9 6.5 62.4 M6.5 55.9Q6.7 55.2 7.2 54.8 M7.5 61.3Q7.7 61.7 8.1 62" stroke="#b5601b" stroke-width="0.08" opacity="0.09"/>
                <path d="M8.4 60.4Q8.8 60.5 9 60.9 M3.2 57.9Q2.5 57.7 1.9 57.7 M2.6 61.8Q2.5 62.2 2.1 62.6 M4.1 54.1Q4 53.4 3.7 52.7 M5.2 55.2Q5.5 54.8 5.6 54.2 M7.3 63.5Q7.8 64.1 8.4 64.5 M7.1 62.2Q7.2 62.6 7.3 63.1 M6.6 61.1Q6.8 61.5 7.3 61.6" stroke="#e8954a" stroke-width="0.08" opacity="0.18"/>
                <path d="M5.9 58.5Q6.1 58.1 6.5 57.8 M5.6 54Q5.9 53.4 6.2 52.9 M2 56.6Q1.5 56.2 0.9 55.8 M3.8 58.6Q3.2 58.3 2.7 58.3 M5.1 63.5Q4.9 63.8 4.7 64.1 M7.9 60.5Q8.5 60.6 9 61 M4.8 64Q4.8 64.3 4.9 64.7 M3 60.9Q2.6 61.3 2.1 61.4 M4 57.6Q3.8 57 3.4 56.5 M4.4 58.8Q3.6 58.5 3.1 57.9 M6.3 59.3Q6.7 59.8 7.3 60 M4.8 61.2Q4.3 61.9 3.9 62.5" stroke="#f2a65e" stroke-width="0.11" opacity="0.13"/>
                <path d="M7.3 56.1Q7.7 55.6 8.2 55.2 M5.3 55.3Q5.1 55 5 54.5 M5.1 60.2Q4.8 60.7 4.4 61.3 M2.2 59.2Q1.6 59.5 0.9 59.4 M2 60.5Q1.4 60.6 0.8 60.5 M5.9 56.4Q6 55.6 6.3 54.8 M6.6 58.3Q7.3 58.1 7.9 57.9 M3.7 54.2Q3.6 53.6 3.9 53 M6.8 56.2Q7 55.8 6.9 55.3" stroke="#b5601b" stroke-width="0.11" opacity="0.13"/>
                <path d="M3.3 54.7Q3.2 54.3 3 53.8 M6.4 63Q6.4 63.6 6.7 64.2 M2 60.1Q1.7 60.4 1.3 60.6 M8.4 60.1Q8.8 60.1 9.2 60.4 M7.8 61.8Q8.2 62.3 8.4 62.8 M2.7 61.8Q2.3 62.2 1.9 62.5 M2.5 62.5Q2 63 1.5 63.3 M6.9 57.9Q7.6 57.9 8.3 57.7 M5.8 56.3Q5.9 55.8 6.1 55.2 M7.4 60.3Q8 60.6 8.5 60.6" stroke="#c2691f" stroke-width="0.08" opacity="0.09"/>
                <path d="M6.6 59.5Q7.2 59.7 7.8 60 M3.2 54.4Q3 53.9 3 53.4 M5.1 60.4Q5.3 61 5.5 61.6 M1.5 59Q1.1 59.2 0.9 59.5 M5.2 57.3Q4.9 56.6 5.1 55.9 M4.3 59.1Q3.8 59.1 3.3 58.8 M2 60.3Q1.6 60.6 1.4 60.9 M2.2 61.9Q1.7 62.5 1.4 63.3 M5.7 61.1Q5.5 61.7 5.7 62.2 M6.6 55.8Q6.4 55.3 6.6 54.9 M6.3 63.9Q6.4 64.6 6.8 65.2" stroke="#f2a65e" stroke-width="0.11" opacity="0.18"/>
                <path d="M8.2 62Q8.3 62.5 8.7 62.8 M5.7 60Q6.2 60.6 6.5 61.3 M3.3 57.7Q2.9 57.4 2.8 57 M4.4 63.5Q4.3 63.9 4.5 64.3 M5.2 60.1Q5.4 60.5 5.4 60.8 M1.7 59.4Q1.1 59.3 0.6 59.7 M3.3 54.3Q3 53.8 3 53.3 M4.7 59.4Q4.2 59.7 3.6 60 M7.1 57Q7.5 56.7 8 56.5 M7.4 62.6Q7.5 63.1 7.6 63.5 M5.6 63.2Q5.6 64 5.8 64.7" stroke="#e8954a" stroke-width="0.11" opacity="0.18"/>
                <path d="M7.3 55.4Q7.4 54.7 7.7 54 M3.1 60.7Q2.8 61.4 2.2 61.9 M5.5 60.5Q5.1 61.1 5.1 61.9 M5.2 54.6Q5.3 54 5.1 53.4 M1.8 59.2Q1.1 59.1 0.4 58.7 M2.6 57.7Q2.1 57.5 1.6 57.5 M4.9 62.2Q4.4 62.5 4.3 63.1 M4.5 59.2Q4 59.3 3.7 59.7 M7.1 59.3Q7.5 59.6 8.1 59.7 M7 63.7Q7.1 64.2 7.1 64.7 M7 55.9Q7.2 55.2 7.6 54.6 M4.4 58.6Q3.7 58.9 2.9 58.8 M4.1 63.5Q3.8 64.1 3.3 64.4 M5.5 54.8Q5.6 54.3 5.6 53.7 M3.5 55.8Q3.4 55.2 3.3 54.6 M5.2 57.8Q5.1 57 5 56.3 M4.4 58.2Q4.2 57.5 3.9 56.8" stroke="#b5601b" stroke-width="0.08" opacity="0.13"/>
                <path d="M6.4 55.2Q6.6 54.6 7 54.3 M6.6 61.9Q6.7 62.5 7.1 62.9 M5.4 54.2Q5.4 53.7 5.2 53.2 M8.8 56.7Q9.2 56.5 9.7 56.5 M2.3 56.7Q2 56.2 1.6 55.8 M3.2 60.9Q2.6 61.2 2.1 61.6 M3.9 58.8Q3.6 58.9 3.2 58.8 M7.3 61.1Q7.9 61.7 8.2 62.4 M7.8 58.4Q8.6 58.2 9.2 57.7 M1.8 60.5Q1.2 60.8 0.7 61 M6.4 61Q6.4 61.6 6.5 62.2 M3.4 58Q3 57.7 2.7 57.3" stroke="#c2691f" stroke-width="0.08" opacity="0.13"/>
                <path d="M9 57.6Q9.5 57.5 9.9 57.7 M5.3 59.6Q5.6 60.3 5.7 61 M6.3 55.9Q6.5 55.4 6.9 55 M9.1 59.5Q9.8 59.4 10.4 59.6 M3.2 56.1Q2.7 55.9 2.4 55.4 M5.7 60.1Q6 60.4 6.4 60.8" stroke="#c2691f" stroke-width="0.11" opacity="0.09"/>
                </g>
                                    <rect x="1.27" y="53.7" width="7.99" height="10.41" filter="url(#mpct-grain)" opacity=".18"/>
                                    <rect x="1.27" y="53.7" width="7.99" height="10.41" filter="url(#mpct-grainL)" opacity=".16"/>
                                </g>
                                <g fill="none" stroke-linecap="round">
                <path d="M9.1 58.5Q9.3 58.4 9.4 58.6 M9.1 58.7Q9.3 58.9 9.6 58.9 M9.1 59.9Q9.3 59.9 9.5 60 M7.5 63.1Q7.8 63.1 8.1 63.3 M3.7 63.4Q3.6 63.6 3.7 63.8 M1.7 60.4Q1.4 60.4 1.2 60.6 M1.5 59.6Q1.3 59.7 1.2 59.9 M1.5 57.6Q1.3 57.8 1.1 57.6 M2.3 55.5Q2 55.3 1.9 55 M2.7 55Q2.5 55 2.3 54.9 M3.7 54.2Q3.5 53.9 3.1 53.9 M5 53.9Q5.2 53.7 5.1 53.4 M5.9 54Q6.2 53.8 6 53.5 M7.6 55.1Q7.9 55 8.1 54.7 M8 55.6Q7.9 55.3 8.2 55.1 M8.2 55.9Q8.4 55.7 8.7 55.7 M8.7 57Q8.9 56.9 9.1 56.8" stroke="#e59048" stroke-width="0.11" opacity="0.78"/>
                <path d="M9.1 58.5Q9.4 58.4 9.7 58.4 M9.1 58.5Q9.3 58.5 9.4 58.3 M2.9 62.7Q2.7 62.7 2.5 63 M2 61.3Q1.8 61.5 1.5 61.4 M1.4 58.6Q1.3 58.5 1 58.5 M1.4 58.2Q1.1 58.2 0.8 58.3 M1.6 57.1Q1.4 57 1.2 57.2 M1.9 56.3Q1.5 56.2 1.5 55.9 M2.8 54.9Q2.7 54.6 2.6 54.4 M4.8 53.9Q4.8 53.6 4.6 53.4 M6.8 54.4Q6.8 54.2 6.9 54 M8.8 57.4Q8.9 57.2 9.1 57.1" stroke="#e99852" stroke-width="0.09" opacity="0.45"/>
                <path d="M9.1 58.7Q9.2 58.5 9.5 58.6 M9.1 58.9Q9.3 59 9.5 59.2 M9.1 59.3Q9.3 59.5 9.7 59.4 M9.1 59.7Q9.2 59.5 9.5 59.5 M9 60.1Q9.3 60.3 9.6 60.2 M8.9 60.8Q9.1 61 9.3 60.8 M8.5 61.9Q8.7 62.2 9.1 62 M8.4 62.1Q8.5 62.2 8.7 62.3 M8.3 62.2Q8.3 62.5 8.6 62.6 M7.7 63Q7.9 63.2 8 63.5 M5.6 63.9Q5.6 64.2 5.5 64.5 M5.6 63.9Q5.4 64.2 5.5 64.5 M2.4 62Q2.1 62.1 2.2 62.3 M1.8 60.7Q1.5 60.8 1.2 60.8 M1.5 59.6Q1.2 59.6 1 59.6 M4.2 54Q4.1 53.6 3.9 53.7" stroke="#e99852" stroke-width="0.11" opacity="0.78"/>
                <path d="M9.1 58.7Q9.4 58.7 9.5 58.9 M9 60.4Q9.1 60.6 9.3 60.7 M8.8 61Q9.1 61.1 9.4 61 M6 63.9Q6 64.2 5.9 64.4 M3.5 63.2Q3.3 63.5 3.1 63.7 M1.8 60.7Q1.7 60.9 1.4 61 M1.4 58.8Q1.1 58.8 0.8 58.8 M1.9 56.2Q1.9 55.9 1.6 55.9 M4 54Q3.8 53.8 3.9 53.5 M5.7 53.9Q5.9 53.7 5.9 53.3 M5.9 54Q6 53.7 6.1 53.5 M6.6 54.3Q6.8 54.2 6.9 54.1 M8.2 55.9Q8.5 56.1 8.7 55.8 M8.9 57.5Q9.2 57.4 9.5 57.4" stroke="#db7d38" stroke-width="0.11" opacity="0.45"/>
                <path d="M9.1 58.9Q9.3 58.9 9.5 58.8 M9.1 59.7Q9.2 59.4 9.6 59.4 M9.1 59.7Q9.3 59.8 9.6 60 M8.1 62.6Q8.3 62.7 8.5 62.9 M7.8 62.9Q7.8 63.1 8 63.3 M7.2 63.4Q7.2 63.6 7.3 63.8 M5.5 63.9Q5.5 64.2 5.7 64.4 M1.5 59.2Q1.1 59.1 0.8 59 M1.5 58Q1.2 58.1 1 58 M1.5 57.5Q1.2 57.4 0.9 57.6 M2.4 55.3Q2.2 55.1 2 55.3 M3.5 54.3Q3.4 54 3.1 54 M3.9 54.1Q3.7 53.9 3.6 53.7 M8.4 56.3Q8.8 56.3 9 56 M8.8 57.2Q9 57 9 56.8 M9 58.1Q9.3 58.2 9.3 57.9" stroke="#db7d38" stroke-width="0.07" opacity="0.62"/>
                <path d="M9.1 58.9Q9.4 58.9 9.6 58.8 M8.9 60.8Q9.1 60.8 9.3 60.8 M7.7 63Q8 63.2 7.9 63.5 M7.4 63.3Q7.5 63.5 7.7 63.6 M6.7 63.7Q7.1 63.8 7.2 64.1 M5.8 63.9Q5.8 64.3 5.6 64.5 M3.7 63.4Q3.7 63.6 3.5 63.7 M3.4 63.1Q3.5 63.3 3.3 63.5 M1.5 57.6Q1.3 57.5 1.1 57.4 M2.1 55.8Q1.9 55.7 1.7 55.5 M2.8 54.9Q2.6 55 2.3 54.7 M6.4 54.2Q6.6 54 6.8 53.8 M7.9 55.4Q8.1 55.6 8.3 55.4 M8.8 57.2Q9 57.2 9.2 57 M8.9 57.5Q9.2 57.4 9.5 57.5" stroke="#d0742f" stroke-width="0.09" opacity="0.78"/>
                <path d="M9.1 59.1Q9.4 59.1 9.7 59.2 M8.5 61.7Q8.7 61.8 8.9 61.8 M8.4 62.1Q8.6 62.2 8.8 62.1 M4.7 63.8Q4.5 64.1 4.3 64.3 M3.2 63Q3 63.1 3 63.3 M1.8 56.5Q1.5 56.5 1.3 56.6 M2.3 55.5Q2 55.3 1.8 55.4 M7.8 55.3Q7.8 55 8 54.8" stroke="#d0742f" stroke-width="0.11" opacity="0.62"/>
                <path d="M9.1 59.1Q9.2 59.3 9.5 59.2 M8.6 61.6Q8.9 61.7 9.1 61.7 M3.5 63.2Q3.4 63.5 3.5 63.8 M2.3 61.8Q2 61.8 1.7 61.9 M1.9 61.1Q1.7 61.2 1.6 61.3 M1.5 59.8Q1.3 59.7 1.1 59.9 M7.2 54.7Q7.5 54.5 7.8 54.6 M8.4 56.3Q8.7 56.1 9 56.3" stroke="#db7d38" stroke-width="0.09" opacity="0.45"/>
                <path d="M9.1 59.1Q9.3 59.3 9.5 59.1 M8.1 62.6Q8.3 62.7 8.6 62.8 M5.3 63.9Q5 64 4.9 64.4 M5.3 63.9Q5.2 64.3 5.5 64.4 M4.3 63.7Q4.1 63.9 3.9 64 M1.5 59.8Q1.4 60 1.1 60 M1.5 59.4Q1.3 59.7 1 59.8 M1.9 56.2Q1.6 55.9 1.3 56.1 M4.8 53.9Q4.6 53.6 4.7 53.3 M8.6 56.6Q8.7 56.4 8.9 56.3" stroke="#db7d38" stroke-width="0.07" opacity="0.78"/>
                <path d="M9.1 59.3Q9.3 59.1 9.7 59 M9 60.4Q9.1 60.4 9.3 60.3 M8.9 60.6Q9 60.9 9.3 60.9 M8.5 61.7Q8.9 61.7 9 62 M3.1 62.9Q3 63.1 2.7 63.3 M2.1 61.4Q1.8 61.4 1.6 61.6 M2 61.3Q1.9 61.5 1.6 61.5 M1.7 60.5Q1.6 60.4 1.3 60.5 M1.7 60.4Q1.4 60.3 1.2 60.2 M1.6 60Q1.3 60.1 1.2 60.4 M1.4 58.4Q1.2 58.3 1 58.4 M1.5 57.8Q1.3 58 1 58 M1.5 57.5Q1.2 57.4 0.9 57.5 M1.7 56.7Q1.4 56.4 1.1 56.6 M2.2 55.6Q2.1 55.5 2 55.3 M5.7 53.9Q5.7 53.7 5.8 53.4 M6.1 54Q6.4 53.9 6.3 53.6" stroke="#d0742f" stroke-width="0.09" opacity="0.62"/>
                <path d="M9.1 59.3Q9.3 59.4 9.6 59.4 M8.8 61.2Q8.9 61.4 9.3 61.4 M7.8 62.9Q8 63.1 7.9 63.3 M7.7 63Q7.6 63.3 7.8 63.6 M6.7 63.7Q6.7 63.8 6.7 64 M5.8 63.9Q5.7 64.1 5.7 64.3 M4.7 63.8Q4.7 64 4.8 64.2 M2.7 62.4Q2.6 62.7 2.5 62.9 M2.6 62.3Q2.3 62.3 2.2 62.5 M2 61.3Q1.8 61.5 1.4 61.6 M1.8 60.9Q1.8 61.2 1.5 61.4 M1.6 60Q1.2 59.9 1.1 60.2 M4.6 53.9Q4.6 53.6 4.6 53.4 M6.1 54Q6.1 53.8 6.1 53.6 M7.4 54.9Q7.5 54.6 7.8 54.5 M8.5 56.4Q8.6 56.3 8.8 56.2" stroke="#e59048" stroke-width="0.11" opacity="0.62"/>
                <path d="M9.1 59.5Q9.3 59.5 9.5 59.6 M7.9 62.7Q8.2 62.8 8.2 63 M4 63.6Q4 63.8 3.8 64 M3.5 63.2Q3.2 63.3 3.2 63.6 M2.8 62.6Q2.6 62.4 2.3 62.6 M1.5 59.6Q1.4 59.7 1.2 59.8 M1.5 57.8Q1.2 57.7 1.1 57.6 M4 54Q4.1 53.9 4.1 53.7 M5 53.9Q4.9 53.7 4.8 53.5 M5.9 54Q6.1 53.9 6.2 53.6 M6.4 54.2Q6.4 53.9 6.4 53.6 M8.9 57.7Q9 57.4 9.3 57.3" stroke="#db7d38" stroke-width="0.09" opacity="0.62"/>
                <path d="M9.1 59.5Q9.2 59.7 9.5 59.9 M6.4 63.8Q6.6 64.1 6.5 64.4 M5.3 63.9Q5.3 64.1 5.2 64.3 M4.5 63.8Q4.3 63.8 4.2 64 M2.7 62.4Q2.4 62.4 2.1 62.4 M2.4 62Q2.1 62 1.9 62.2 M1.5 59.8Q1.3 59.5 0.9 59.7 M1.4 58.6Q1.2 58.7 1.1 58.8 M2 56Q1.9 55.8 1.7 55.8 M2 56Q1.9 55.8 1.7 55.7 M2.9 54.7Q2.7 54.6 2.7 54.4 M5.5 53.9Q5.8 53.6 5.7 53.3 M6.8 54.4Q7 54.2 6.8 53.9 M7.9 55.4Q7.9 55.1 8.3 54.9 M8.6 56.8Q8.9 56.6 9.2 56.6 M9 58.1Q9.2 58.2 9.4 58.1" stroke="#e59048" stroke-width="0.07" opacity="0.62"/>
                <path d="M9.1 59.5Q9.2 59.2 9.5 59.2 M8.9 60.6Q9.1 60.9 9.3 61 M8.4 62.1Q8.7 62.1 8.9 62.4 M5.5 63.9Q5.4 64.2 5.3 64.4 M5.5 63.9Q5.5 64.2 5.6 64.4 M4 63.6Q3.8 63.8 3.8 64 M3.7 63.4Q3.6 63.7 3.3 63.7 M2.2 61.6Q1.9 61.8 1.9 62 M1.4 58.2Q1.1 58.2 1.1 58.4 M1.5 57.5Q1.3 57.4 1.1 57.5 M1.7 56.7Q1.5 56.7 1.3 56.7 M2.1 55.8Q2.1 55.5 1.8 55.4 M5 53.9Q4.8 53.8 4.8 53.5 M5.7 53.9Q5.8 53.7 5.8 53.5 M6.3 54.1Q6.2 53.9 6.1 53.6 M7.1 54.6Q7.2 54.3 7.1 54.1 M8 55.6Q8 55.3 8.2 55.1 M8.8 57.2Q9 57.2 9.3 57.2" stroke="#e99852" stroke-width="0.09" opacity="0.78"/>
                <path d="M9.1 59.9Q9.3 60 9.5 59.8 M9 60.3Q9.2 60.1 9.5 60.2 M8.3 62.2Q8.6 62.3 8.8 62.5 M7.2 63.4Q7.2 63.6 7.4 63.9 M7.1 63.5Q7.3 63.6 7.4 63.8 M7.1 63.5Q7 63.8 7.3 64 M5.6 63.9Q5.7 64.1 5.8 64.3 M3.8 63.5Q3.9 63.7 3.6 63.9 M1.6 60.2Q1.4 60.4 1.1 60.3 M1.8 56.5Q1.5 56.4 1.4 56.6 M3.5 54.3Q3.7 54 3.6 53.7 M8.1 55.8Q8.3 55.9 8.5 55.7 M8.5 56.4Q8.8 56.6 9 56.3" stroke="#e59048" stroke-width="0.11" opacity="0.45"/>
                <path d="M9.1 59.9Q9.6 60 10.1 60.1 M8.8 61Q9.3 61.3 9.8 61.5 M7.5 63.1Q8 63.1 8.4 63 M6.7 63.7Q6.6 64.1 6.5 64.6 M3.7 63.4Q3.7 63.9 3.7 64.4 M1.8 60.9Q1.6 61.3 1.3 61.8 M1.6 60Q1.2 60.2 0.9 60.5 M1.6 60Q1.3 60.3 1 60.5 M1.5 57.6Q1 57.8 0.5 58 M1.7 56.9Q1.2 56.6 0.8 56.4 M2.9 54.7Q2.5 54.4 2 54.1 M4.2 54Q4 53.6 3.8 53.3 M4.6 53.9Q4.5 53.4 4.5 52.8 M5 53.9Q5.1 53.4 5.2 52.9 M7.6 55.1Q7.9 54.8 8.2 54.4 M8.7 57Q9.1 56.8 9.5 56.7" stroke="#e59048" stroke-width="0.08" opacity="0.32"/>
                <path d="M9.1 59.9Q9.2 60.1 9.6 60.1 M8.9 60.8Q9.1 61 9.4 61.1 M6.2 63.9Q6.1 64.1 6.1 64.4 M5.1 63.9Q5.3 64.1 5.4 64.4 M5.1 63.9Q4.9 64.1 5.1 64.3 M1.9 61.1Q1.9 61.4 1.6 61.6 M1.8 56.5Q1.5 56.3 1.2 56.3 M1.9 56.2Q1.7 56.3 1.5 56 M6.6 54.3Q6.9 54.1 7 53.8 M8 55.6Q8.2 55.4 8.4 55.3 M8.6 56.6Q8.7 56.4 8.9 56.4" stroke="#d0742f" stroke-width="0.11" opacity="0.45"/>
                <path d="M9 60.1Q9.2 60.3 9.4 60.2 M7.5 63.1Q7.8 63.3 7.9 63.6 M2.5 62.1Q2.4 62.4 2.1 62.6 M2.3 61.8Q1.9 61.9 1.8 62.2 M2.1 61.4Q1.8 61.4 1.5 61.6 M1.4 59Q1.1 58.9 0.9 59.1 M1.6 57.3Q1.2 57.3 1 57.1 M3.2 54.5Q3.1 54.2 3.1 53.9 M3.9 54.1Q3.8 53.9 3.6 53.8 M8.8 57.4Q9.2 57.3 9.4 57.5 M8.9 57.5Q9.2 57.7 9.5 57.5 M9 58.3Q9.1 58.2 9.3 58.1" stroke="#d0742f" stroke-width="0.07" opacity="0.78"/>
                <path d="M9 60.1Q9.3 60 9.5 60.3 M9 60.3Q9.2 60.4 9.4 60.5 M8.7 61.4Q8.8 61.2 9.1 61.3 M4.5 63.8Q4.3 64 4.1 64.2 M3.1 62.9Q2.9 63.1 2.9 63.4 M2.5 62.1Q2.3 62.3 2.1 62.3 M1.9 61.1Q1.7 61.4 1.3 61.3 M1.4 58.2Q1.2 58.3 1 58.4 M8.7 57Q8.9 56.9 9.2 56.8" stroke="#e99852" stroke-width="0.07" opacity="0.45"/>
                <path d="M9 60.3Q9.2 60.1 9.4 60.2 M8.7 61.4Q8.9 61.5 9.1 61.7 M8.6 61.6Q8.7 61.7 8.9 61.8 M8.1 62.6Q8.3 62.6 8.4 62.7 M7.8 62.9Q8 62.9 8.3 62.9 M6.4 63.8Q6.4 64.1 6.2 64.4 M6.2 63.9Q6.3 64.1 6.1 64.2 M3.2 63Q3.2 63.3 3.1 63.5 M1.6 60.2Q1.3 60.1 1.1 60.4 M4.2 54Q4.2 53.7 4 53.5 M5.3 53.9Q5.6 53.6 5.6 53.2 M6.4 54.2Q6.6 54.1 6.7 54 M7.5 55Q7.8 54.9 7.7 54.7" stroke="#e59048" stroke-width="0.09" opacity="0.45"/>
                <path d="M9 60.4Q9.2 60.4 9.5 60.5 M6.9 63.6Q7 63.8 7.2 63.9 M6.2 63.9Q6.5 63.9 6.6 64.2 M2.7 62.4Q2.4 62.6 2.3 63 M1.7 60.4Q1.3 60.4 1.1 60.2 M1.6 57.1Q1.5 56.9 1.3 56.7 M2.4 55.3Q2.2 55.4 1.9 55.3 M2.9 54.7Q2.7 54.5 2.8 54.3 M5.2 53.9Q5.4 53.7 5.2 53.4" stroke="#e99852" stroke-width="0.11" opacity="0.62"/>
                <path d="M8.9 60.6Q9.2 60.7 9.2 60.9 M8.3 62.2Q8.5 62.5 8.8 62.5 M6.6 63.7Q6.8 63.9 6.7 64.2 M4.5 63.8Q4.5 64.2 4.1 64.3 M4.2 54Q4.2 53.7 4.2 53.4 M4.4 53.9Q4.4 53.7 4.2 53.6 M4.8 53.9Q4.7 53.5 5 53.4 M6.8 54.4Q6.9 54.2 7 54 M7.5 55Q7.7 55.1 8 54.9" stroke="#e59048" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.9 60.8Q9.2 60.6 9.5 60.4 M6.4 63.8Q6.6 64.1 6.8 64.5 M5.5 63.9Q5.5 64.3 5.6 64.7 M4 63.6Q3.6 63.9 3.3 64.2 M2.9 62.7Q2.5 62.8 2.1 63 M2.8 62.6Q2.6 63.1 2.4 63.6 M2.3 61.8Q1.8 62.1 1.4 62.5 M1.6 57.1Q1.3 57.3 1 57.4 M1.6 57.1Q1.5 56.7 1.4 56.3 M2 56Q1.7 55.6 1.4 55.2 M3.4 54.4Q3 54.3 2.7 54.2 M4.6 53.9Q4.6 53.5 4.6 53.1 M7.2 54.7Q7.6 54.6 8 54.4 M8.8 57.2Q9.1 57.1 9.5 57.1" stroke="#e99852" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.8 61Q9.1 61.1 9.3 61.2 M8.5 61.9Q8.8 62 9 61.9 M4 63.6Q3.9 63.9 3.6 63.9 M3.8 63.5Q3.7 63.6 3.6 63.8 M2.8 62.6Q2.7 62.8 2.5 63 M2.4 62Q2.1 62 1.9 62 M1.8 60.7Q1.6 60.7 1.3 60.8 M1.5 58Q1.2 58.1 1 58.2 M2 56Q1.8 55.9 1.8 55.7 M2.1 55.8Q1.8 55.8 1.8 55.6 M4.4 53.9Q4.5 53.7 4.5 53.4 M6.9 54.5Q7 54.2 7.3 54.2 M7.2 54.7Q7.4 54.9 7.6 54.6 M8.6 56.8Q8.9 56.8 9 56.7" stroke="#e99852" stroke-width="0.07" opacity="0.78"/>
                <path d="M8.8 61Q9.1 61.1 9.3 61.3 M7.9 62.7Q8.1 62.9 8.1 63.1 M7.2 63.4Q7.2 63.6 7.4 63.8 M6.9 63.6Q6.8 63.9 7 64.1 M6 63.9Q5.9 64.2 6 64.5 M3.4 63.1Q3.1 63.1 3.1 63.4 M2.6 62.3Q2.4 62.6 2.4 62.8 M2.5 55.2Q2.3 54.9 2.4 54.6 M3.5 54.3Q3.2 54.3 3.1 54 M6.1 54Q6.1 53.8 6 53.7 M7.1 54.6Q7.3 54.3 7.1 54 M8.7 57Q8.9 56.8 9.2 56.9 M8.9 57.7Q9.2 57.7 9.5 57.8" stroke="#e59048" stroke-width="0.07" opacity="0.78"/>
                <path d="M8.8 61.2Q9 61.2 9.3 61.2 M8.5 61.9Q8.6 62.1 8.8 62.1 M7.5 63.1Q7.7 63.4 7.6 63.7 M4.2 63.6Q4 63.8 4 64 M2.1 61.4Q2.2 61.8 1.8 62 M1.4 58.4Q1.1 58.3 0.9 58.2 M3.9 54.1Q3.6 54 3.7 53.7 M6.9 54.5Q7.2 54.5 7.3 54.2 M8.3 56.1Q8.6 55.9 8.9 55.8 M8.3 56.1Q8.4 55.8 8.7 55.7 M8.6 56.8Q8.8 56.5 9.1 56.3 M9 58.3Q9.3 58.2 9.3 58" stroke="#d0742f" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.8 61.2Q9 61.3 9.3 61.4 M8.2 62.4Q8.5 62.4 8.6 62.7 M6.6 63.7Q6.7 64 6.9 64.2 M3.2 63Q3.4 63.2 3.1 63.4 M1.7 60.5Q1.4 60.5 1.2 60.7 M1.6 60Q1.3 59.9 1.1 60.1 M1.5 57.6Q1.1 57.7 0.9 57.4 M1.7 56.9Q1.4 56.6 1.1 56.7 M2.2 55.6Q2.2 55.4 2 55.3 M2.9 54.7Q2.6 54.6 2.6 54.3 M4.6 53.9Q4.6 53.6 4.5 53.5 M6.6 54.3Q6.9 54.1 7 53.8 M9 57.9Q9.3 58 9.3 57.7" stroke="#e59048" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.7 61.4Q8.8 61.2 9.1 61.3 M4.9 63.9Q4.7 64 4.7 64.3 M2.2 61.6Q1.9 61.7 1.6 61.6 M1.7 60.5Q1.4 60.4 1.1 60.6 M1.4 58.4Q1.1 58.6 0.8 58.4 M1.6 57.3Q1.2 57.1 1.1 56.8 M1.9 56.3Q1.6 56.2 1.4 56.2 M3.1 54.6Q3.2 54.4 3 54.1 M3.1 54.6Q2.8 54.4 2.9 54.1 M3.7 54.2Q3.6 54 3.7 53.8 M4 54Q3.9 53.7 4.1 53.7 M4.4 53.9Q4.2 53.7 4 53.5 M8.3 56.1Q8.5 55.8 8.9 55.9 M9 57.9Q9.2 58 9.4 57.9" stroke="#db7d38" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.6 61.6Q8.9 61.7 9.2 61.8 M8.5 61.7Q8.8 61.7 8.9 61.9 M4.2 63.6Q4.1 63.9 3.9 63.9 M2.8 62.6Q2.5 62.6 2.3 62.9 M2.6 62.3Q2.5 62.4 2.3 62.6 M1.4 59Q1.1 59 1 58.7 M3.2 54.5Q3 54.3 3 54 M3.4 54.4Q3.1 54.1 2.8 54.1 M7.8 55.3Q8 55.2 8.2 55" stroke="#db7d38" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.6 61.6Q9 61.6 9.3 61.7 M7.9 62.7Q8.1 63.2 8.3 63.6 M4.9 63.9Q4.8 64.3 4.6 64.7 M1.4 59Q1.1 58.8 0.8 58.6 M1.5 57.5Q1.1 57.7 0.6 57.9 M1.9 56.2Q1.6 55.9 1.3 55.6 M3.1 54.6Q3.2 54.2 3.3 53.8 M4 54Q4.2 53.7 4.4 53.3 M5.7 53.9Q5.8 53.4 5.8 52.9 M7.2 54.7Q7.6 54.6 8 54.5 M8.8 57.4Q9.3 57.5 9.8 57.6" stroke="#db7d38" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.2 62.4Q8.4 62.3 8.7 62.4 M1.7 56.9Q1.4 56.8 1.3 56.6 M3.1 54.6Q2.8 54.6 2.6 54.4 M5.3 53.9Q5.6 53.6 5.5 53.3 M8.2 55.9Q8.4 55.7 8.5 55.5 M9 58.3Q9.3 58.3 9.5 58.5" stroke="#e59048" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.2 62.4Q8.4 62.5 8.7 62.6 M6.6 63.7Q6.4 64 6.5 64.4 M4.3 63.7Q4.3 63.9 4.3 64.1 M2.5 62.1Q2.2 62.2 1.9 62.4 M1.6 60.2Q1.2 60.2 1 60.5 M1.5 59.4Q1.1 59.4 0.8 59.3 M1.4 58.6Q1.2 58.4 0.9 58.5 M2.5 55.2Q2.2 55.1 2.3 54.8 M3.2 54.5Q3.1 54.3 3.1 54.1 M7.2 54.7Q7.5 54.5 7.3 54.3 M8.5 56.4Q8.8 56.6 9.2 56.4 M9 58.1Q9.3 58.1 9.4 58.2" stroke="#d0742f" stroke-width="0.07" opacity="0.62"/>
                <path d="M7.9 62.7Q8 63 8.3 63.1 M5.8 63.9Q5.7 64.2 5.5 64.4 M4.9 63.9Q4.7 64.1 4.8 64.3 M2.9 62.7Q2.8 63.1 2.4 63.1 M1.8 60.9Q1.6 60.9 1.4 60.9 M1.4 59Q1.3 58.8 1 58.8 M1.4 58.8Q1.1 58.7 0.8 58.8 M7.5 55Q7.8 54.8 7.6 54.6 M8.9 57.7Q9.2 57.8 9.3 57.6" stroke="#e99852" stroke-width="0.09" opacity="0.62"/>
                <path d="M7.4 63.3Q7.7 63.3 7.7 63.6 M4.7 63.8Q4.6 64.1 4.5 64.2 M2.2 61.6Q1.9 61.8 1.9 62 M1.6 57.1Q1.3 57 1 57.1 M2.7 55Q2.7 54.8 2.5 54.6 M2.8 54.9Q2.6 54.7 2.3 54.7 M5.5 53.9Q5.5 53.7 5.5 53.4 M6.3 54.1Q6.5 54 6.7 53.7 M6.9 54.5Q7.1 54.6 7.2 54.3 M7.4 54.9Q7.7 54.9 7.8 54.6 M7.6 55.1Q7.7 54.8 8 54.8 M8.1 55.8Q8.3 55.5 8.5 55.3" stroke="#d0742f" stroke-width="0.09" opacity="0.45"/>
                <path d="M7.4 63.3Q7.4 63.5 7.5 63.7 M3.1 62.9Q3 63.1 2.8 63.1 M2.9 62.7Q2.8 62.8 2.6 62.8 M1.5 58Q1.3 58.1 1 58.1 M1.6 57.3Q1.4 57.4 1.1 57.4 M1.7 56.9Q1.4 56.8 1.2 56.7 M1.9 56.3Q1.7 56.2 1.5 56.2 M2.3 55.5Q2 55.4 1.8 55 M5.3 53.9Q5.4 53.5 5.7 53.5 M8.1 55.8Q8.4 55.7 8.6 55.5 M8.8 57.4Q9.2 57.2 9.4 57.5 M9 57.9Q9.3 58 9.4 57.7" stroke="#db7d38" stroke-width="0.11" opacity="0.78"/>
                <path d="M7.1 63.5Q7.2 63.8 7.3 64.1 M6.9 63.6Q7.2 63.7 7.4 63.8 M1.8 60.9Q1.9 61.2 1.6 61.4 M2.2 55.6Q1.9 55.6 2 55.4 M5.5 53.9Q5.7 53.6 5.5 53.3 M7.4 54.9Q7.5 54.5 7.8 54.4 M7.6 55.1Q7.9 55 7.8 54.7 M8.4 56.3Q8.5 55.9 8.8 55.8" stroke="#db7d38" stroke-width="0.11" opacity="0.62"/>
                <path d="M6.7 63.7Q7 63.8 7 64.2 M6.4 63.8Q6.6 63.8 6.6 64.1 M4.2 63.6Q4 64 3.7 63.9 M1.5 59.2Q1.2 59.2 1 59.3 M2.5 55.2Q2.3 54.9 2.4 54.7 M2.7 55Q2.6 54.8 2.6 54.5 M3.4 54.4Q3.2 54.2 3 54.1 M4.6 53.9Q4.5 53.6 4.5 53.3 M7.9 55.4Q7.9 55.1 8.2 55.1" stroke="#e99852" stroke-width="0.07" opacity="0.62"/>
                <path d="M6.2 63.9Q6.1 64.2 6.1 64.6 M6 63.9Q6.3 64.3 6.5 64.6 M5.1 63.9Q5.1 64.4 5.1 64.9 M5.1 63.9Q4.8 64.3 4.5 64.6 M3.1 62.9Q2.7 63.3 2.4 63.6 M2.1 61.4Q1.8 61.9 1.5 62.4 M2 61.3Q1.5 61.4 1.1 61.4 M6.3 54.1Q6.5 53.9 6.8 53.6 M6.9 54.5Q7.3 54.2 7.7 53.9" stroke="#d0742f" stroke-width="0.08" opacity="0.32"/>
                <path d="M6 63.9Q6.3 64 6.3 64.3 M5.1 63.9Q4.7 64 4.7 64.5 M4.9 63.9Q5 64.2 4.7 64.5 M3.8 63.5Q3.9 63.6 3.8 63.9 M3.4 63.1Q3.2 63.2 3 63.4 M1.5 59.2Q1.4 59 1.1 59 M1.4 58.8Q1.2 58.8 0.9 58.8 M1.5 57.8Q1.2 57.9 0.9 58 M5.2 53.9Q5 53.6 4.9 53.4 M6.3 54.1Q6.6 54.2 6.7 53.8 M7.1 54.6Q7.2 54.4 7.3 54.1" stroke="#d0742f" stroke-width="0.11" opacity="0.78"/>
                <path d="M4.3 63.7Q4.4 64 4.2 64.1 M2.3 61.8Q2.1 61.9 1.9 62 M1.5 59.4Q1.2 59.4 0.9 59.4 M1.7 56.7Q1.6 56.4 1.2 56.4 M2.4 55.3Q2.2 55.1 2 55.2 M3.4 54.4Q3.4 54.2 3.3 54 M3.7 54.2Q3.6 53.8 3.8 53.6 M5.2 53.9Q5.2 53.6 5.3 53.4 M7.8 55.3Q7.7 55 8 54.8 M8.6 56.6Q8.9 56.7 9.1 56.4" stroke="#e99852" stroke-width="0.11" opacity="0.45"/>
                <path d="M9.1 58.5Q8.6 58.4 8.4 58.2 M8.6 61.8Q8.2 61.6 8 61.2 M6.2 63.9Q6.3 63.5 6.5 63 M4.6 63.9Q4.5 63.4 4.4 62.9 M3.1 63Q3.3 62.8 3.5 62.7 M1.5 60.1Q1.9 60.1 2.2 60.1 M3.5 54.2Q3.7 54.5 3.7 54.7" stroke="#d67c34" stroke-width="0.15" opacity="0.3"/>
                <path d="M9.1 60.2Q8.8 60 8.3 59.7 M7.6 63.1Q7.4 62.8 7.3 62.3 M2.1 61.7Q2.6 61.5 2.9 61.5 M1.3 58.5Q1.8 58.6 2 58.6 M1.6 56.8Q1.8 57.2 2.1 57.4 M2.3 55.3Q2.9 55.5 3.2 55.4 M5.1 53.8Q4.9 54.2 4.8 54.7 M6.7 54.3Q6.8 54.7 6.7 55 M7.9 55.4Q7.9 55.7 7.7 55.9 M8.8 56.9Q8.3 57 7.9 56.9" stroke="#e58c40" stroke-width="0.15" opacity="0.3"/>
                </g>
                            </g>
                            <ellipse cx="7.91" cy="59.17" rx="0.75" ry="4.15" transform="rotate(-4 7.91 59.17)" fill="#a04e17" opacity="0.5" filter="url(#mpct-b14)"/>
                            <g filter="url(#mpct-furT)">
                                <path d="M12.73 65.22 C12.6 65.19 12.47 65.15 12.35 65.1 C12.22 65.05 12.1 64.99 11.99 64.93 C11.87 64.87 11.75 64.8 11.64 64.73 C11.52 64.66 11.41 64.59 11.3 64.52 C11.19 64.44 11.08 64.37 10.97 64.3 C10.86 64.22 10.75 64.15 10.64 64.07 C10.53 64 10.42 63.92 10.31 63.84 C10.21 63.76 10.1 63.68 10 63.59 C9.9 63.5 9.8 63.41 9.7 63.32 C9.61 63.22 9.52 63.13 9.44 63.02 C9.35 62.92 9.27 62.81 9.2 62.7 C9.13 62.59 9.06 62.47 8.99 62.36 C8.93 62.24 8.87 62.12 8.81 62 C8.76 61.88 8.7 61.76 8.65 61.63 C8.6 61.51 8.56 61.38 8.51 61.26 C8.47 61.13 8.44 61 8.4 60.87 C8.37 60.74 8.34 60.61 8.31 60.48 C8.28 60.35 8.26 60.22 8.24 60.09 C8.21 59.96 8.19 59.83 8.17 59.7 C8.14 59.56 8.12 59.43 8.11 59.3 C8.09 59.17 8.08 59.03 8.06 58.9 C8.05 58.77 8.04 58.64 8.03 58.5 C8.02 58.37 8.01 58.24 8 58.1 C8 57.97 7.99 57.84 7.99 57.7 C7.98 57.57 7.98 57.44 7.98 57.3 C7.98 57.17 7.98 57.04 7.99 56.9 C7.99 56.77 7.99 56.64 7.99 56.5 C8 56.37 8 56.24 8 56.1 C8.01 55.97 8.01 55.84 8.02 55.7 C8.02 55.57 8.03 55.44 8.03 55.3 C8.04 55.17 8.05 55.04 8.06 54.9 C8.07 54.77 8.08 54.64 8.09 54.5 C8.1 54.37 8.11 54.24 8.13 54.11 C8.14 53.97 8.15 53.84 8.17 53.71 C8.18 53.58 8.2 53.44 8.22 53.31 C8.23 53.18 8.25 53.05 8.27 52.92 C8.3 52.78 8.32 52.65 8.35 52.52 C8.39 52.39 8.44 52.27 8.49 52.15 C8.54 52.02 8.59 51.9 8.65 51.78 C8.71 51.66 8.79 51.55 8.84 51.43 C8.89 51.31 8.91 51.17 8.95 51.05 C8.98 50.92 9 50.78 9.04 50.66 C9.09 50.54 9.18 50.43 9.23 50.31 C9.29 50.19 9.33 50.06 9.37 49.93 C9.4 49.81 9.39 49.66 9.46 49.55 C9.52 49.44 9.65 49.37 9.76 49.29 C9.86 49.21 9.99 49.15 10.1 49.08 C10.21 49.01 10.33 48.94 10.42 48.84 C10.51 48.75 10.57 48.62 10.64 48.51 C10.71 48.39 10.77 48.27 10.84 48.16 C10.92 48.06 11 47.95 11.09 47.85 C11.17 47.75 11.26 47.64 11.35 47.54 C11.43 47.44 11.52 47.34 11.61 47.25 C11.71 47.15 11.8 47.05 11.89 46.96 C11.98 46.86 12.08 46.77 12.17 46.68 C12.27 46.58 12.36 46.49 12.46 46.39 C12.55 46.3 12.65 46.2 12.74 46.11 C12.83 46.01 12.93 45.92 13.01 45.81 C13.09 45.7 13.14 45.58 13.2 45.46 C13.27 45.35 13.33 45.23 13.41 45.13 C13.5 45.02 13.61 44.94 13.71 44.86 C13.81 44.77 13.92 44.7 14.03 44.62 C14.14 44.54 14.25 44.46 14.36 44.39 C14.47 44.31 14.58 44.24 14.69 44.17 C14.8 44.1 14.92 44.02 15.03 43.95 C15.14 43.87 15.25 43.8 15.35 43.72 C15.46 43.64 15.57 43.56 15.68 43.49 C15.79 43.41 15.9 43.34 16.01 43.27 C16.13 43.2 16.24 43.13 16.36 43.07 C16.48 43.01 16.6 42.95 16.72 42.89 C16.84 42.83 16.96 42.78 17.09 42.73 C17.21 42.68 17.34 42.63 17.46 42.59 C17.59 42.55 17.72 42.52 17.85 42.48 C17.97 42.44 18.1 42.4 18.22 42.35 C18.35 42.3 18.46 42.23 18.58 42.17 C18.7 42.11 18.82 42.04 18.94 41.99 C19.06 41.94 19.19 41.89 19.32 41.86 C19.45 41.82 19.58 41.81 19.71 41.79 C19.84 41.77 19.98 41.77 20.11 41.76 C20.24 41.75 20.38 41.74 20.51 41.74 C20.64 41.73 20.78 41.72 20.91 41.72 C21.04 41.73 21.18 41.73 21.31 41.74 C21.44 41.76 21.57 41.8 21.7 41.83 C21.83 41.87 21.95 41.92 22.08 41.97 C22.2 42.01 22.33 42.05 22.46 42.09 C22.58 42.13 22.71 42.17 22.84 42.22 C22.96 42.26 23.09 42.3 23.22 42.34 C23.34 42.39 23.47 42.43 23.59 42.48 C23.72 42.52 23.84 42.57 23.97 42.61 C24.09 42.66 24.22 42.71 24.34 42.77 C24.46 42.82 24.58 42.89 24.69 42.95 C24.81 43.02 24.92 43.09 25.04 43.16 C25.15 43.23 25.26 43.34 25.38 43.36 C25.5 43.38 25.63 43.35 25.74 43.28 C25.84 43.22 25.89 43.06 25.99 42.97 C26.08 42.88 26.2 42.81 26.32 42.75 C26.43 42.68 26.56 42.63 26.68 42.58 C26.8 42.53 26.93 42.48 27.05 42.42 C27.17 42.37 27.3 42.32 27.42 42.27 C27.54 42.23 27.67 42.18 27.8 42.14 C27.92 42.09 28.05 42.05 28.17 42 C28.29 41.95 28.41 41.89 28.54 41.83 C28.66 41.78 28.77 41.71 28.89 41.65 C29.01 41.6 29.14 41.54 29.26 41.5 C29.39 41.46 29.52 41.43 29.65 41.41 C29.78 41.39 29.92 41.38 30.05 41.37 C30.18 41.36 30.32 41.35 30.45 41.35 C30.58 41.34 30.72 41.35 30.85 41.35 C30.98 41.36 31.12 41.37 31.25 41.38 C31.38 41.39 31.51 41.41 31.65 41.43 C31.78 41.45 31.91 41.47 32.04 41.5 C32.17 41.53 32.3 41.56 32.42 41.61 C32.55 41.66 32.67 41.71 32.79 41.78 C32.9 41.85 33.01 41.92 33.11 42.01 C33.21 42.1 33.28 42.22 33.38 42.31 C33.48 42.4 33.58 42.48 33.7 42.55 C33.81 42.61 33.95 42.65 34.06 42.71 C34.18 42.77 34.29 42.84 34.4 42.92 C34.51 43 34.6 43.1 34.7 43.19 C34.8 43.27 34.9 43.36 35.01 43.44 C35.11 43.53 35.22 43.61 35.32 43.69 C35.42 43.78 35.52 43.87 35.62 43.96 C35.72 44.05 35.8 44.15 35.89 44.25 C35.98 44.35 36.07 44.45 36.16 44.54 C36.26 44.64 36.36 44.72 36.46 44.81 C36.56 44.9 36.67 44.99 36.76 45.08 C36.85 45.18 36.93 45.28 37.01 45.39 C37.09 45.5 37.16 45.61 37.23 45.73 C37.3 45.84 37.37 45.95 37.43 46.07 C37.5 46.19 37.56 46.3 37.63 46.42 C37.69 46.54 37.76 46.65 37.83 46.77 C37.9 46.88 37.96 47 38.02 47.12 C38.09 47.23 38.14 47.36 38.2 47.48 C38.26 47.59 38.33 47.71 38.4 47.82 C38.47 47.94 38.55 48.04 38.62 48.16 C38.68 48.27 38.74 48.39 38.8 48.51 C38.86 48.63 38.91 48.75 38.98 48.87 C39.05 48.99 39.12 49.1 39.2 49.21 C39.27 49.32 39.34 49.43 39.41 49.54 C39.48 49.66 39.56 49.77 39.62 49.89 C39.69 50 39.75 50.12 39.8 50.24 C39.85 50.37 39.88 50.5 39.93 50.62 C39.97 50.75 40.02 50.87 40.06 51 C40.1 51.13 40.15 51.25 40.19 51.38 C40.24 51.5 40.29 51.63 40.33 51.75 C40.37 51.88 40.41 52.01 40.44 52.14 C40.48 52.27 40.5 52.4 40.52 52.53 C40.54 52.66 40.56 52.79 40.58 52.93 C40.6 53.06 40.62 53.19 40.64 53.32 C40.66 53.45 40.68 53.59 40.7 53.72 C40.71 53.85 40.73 53.98 40.75 54.11 C40.77 54.25 40.78 54.38 40.81 54.51 C40.83 54.64 40.86 54.77 40.88 54.9 C40.91 55.03 40.93 55.16 40.96 55.3 C40.98 55.43 41 55.56 41.01 55.69 C41.02 55.83 41.03 55.96 41.03 56.09 C41.03 56.23 41.03 56.36 41.02 56.49 C41 56.62 40.97 56.75 40.94 56.88 C40.91 57.01 40.88 57.14 40.85 57.27 C40.82 57.4 40.79 57.53 40.77 57.67 C40.75 57.8 40.74 57.93 40.73 58.06 C40.72 58.2 40.72 58.33 40.71 58.46 C40.69 58.6 40.67 58.73 40.64 58.86 C40.62 58.99 40.58 59.12 40.54 59.25 C40.5 59.37 40.46 59.5 40.41 59.62 C40.36 59.75 40.31 59.87 40.26 60 C40.21 60.12 40.16 60.24 40.1 60.36 C40.04 60.48 39.98 60.6 39.92 60.72 C39.86 60.84 39.79 60.95 39.73 61.07 C39.66 61.18 39.59 61.3 39.52 61.41 C39.45 61.53 39.38 61.64 39.31 61.75 C39.23 61.86 39.16 61.97 39.08 62.08 C39.01 62.19 38.92 62.29 38.85 62.4 C38.77 62.51 38.7 62.63 38.63 62.74 C38.56 62.85 38.49 62.97 38.42 63.08 C38.34 63.19 38.25 63.29 38.16 63.38 C38.06 63.48 37.96 63.56 37.85 63.64 C37.74 63.72 37.63 63.78 37.51 63.86 C37.4 63.93 37.29 64 37.19 64.09 C37.09 64.17 37.01 64.29 36.9 64.37 C36.8 64.45 36.69 64.54 36.57 64.59 C36.45 64.63 36.31 64.63 36.17 64.62 C36.04 64.62 35.91 64.6 35.78 64.58 C35.65 64.55 35.52 64.51 35.39 64.48 C35.26 64.44 35.13 64.4 35 64.37 C34.88 64.33 34.75 64.29 34.62 64.26 C34.49 64.22 34.36 64.19 34.23 64.17 C34.1 64.15 33.96 64.15 33.83 64.13 C33.7 64.12 33.57 64.09 33.44 64.07 C33.3 64.05 33.17 64.01 33.04 64 C32.91 63.98 32.78 63.98 32.64 63.99 C32.51 63.99 32.38 64.02 32.25 64.04 C32.11 64.05 31.98 64.07 31.85 64.08 C31.72 64.09 31.58 64.08 31.45 64.09 C31.32 64.09 31.18 64.1 31.05 64.12 C30.92 64.15 30.8 64.2 30.67 64.24 C30.54 64.28 30.42 64.34 30.29 64.37 C30.16 64.39 30.02 64.38 29.89 64.37 C29.76 64.35 29.63 64.31 29.5 64.3 C29.36 64.29 29.23 64.3 29.1 64.31 C28.97 64.33 28.84 64.37 28.71 64.4 C28.58 64.43 28.45 64.46 28.32 64.49 C28.19 64.52 28.06 64.56 27.93 64.59 C27.8 64.62 27.67 64.65 27.53 64.65 C27.4 64.66 27.27 64.63 27.14 64.62 C27 64.61 26.87 64.57 26.74 64.57 C26.61 64.56 26.47 64.56 26.34 64.57 C26.21 64.58 26.07 64.6 25.94 64.6 C25.81 64.6 25.67 64.59 25.54 64.58 C25.41 64.57 25.28 64.55 25.14 64.54 C25.01 64.52 24.88 64.51 24.74 64.5 C24.61 64.49 24.48 64.49 24.34 64.49 C24.21 64.48 24.08 64.48 23.95 64.47 C23.81 64.46 23.68 64.45 23.55 64.43 C23.41 64.42 23.28 64.41 23.15 64.38 C23.02 64.36 22.89 64.33 22.76 64.31 C22.63 64.28 22.5 64.24 22.37 64.22 C22.23 64.2 22.1 64.19 21.97 64.18 C21.83 64.18 21.7 64.19 21.57 64.18 C21.43 64.17 21.3 64.15 21.17 64.13 C21.04 64.1 20.92 64.05 20.79 64.02 C20.66 63.99 20.53 63.95 20.4 63.93 C20.26 63.91 20.13 63.9 20 63.89 C19.87 63.87 19.73 63.87 19.6 63.85 C19.47 63.84 19.34 63.81 19.2 63.79 C19.07 63.77 18.94 63.74 18.81 63.75 C18.68 63.76 18.54 63.79 18.42 63.83 C18.29 63.87 18.17 63.94 18.05 64 C17.93 64.05 17.81 64.11 17.7 64.18 C17.58 64.25 17.48 64.33 17.37 64.41 C17.26 64.49 17.15 64.57 17.04 64.64 C16.93 64.71 16.81 64.78 16.69 64.83 C16.57 64.89 16.44 64.93 16.31 64.96 C16.18 64.99 16.05 65 15.92 65.02 C15.78 65.03 15.65 65.04 15.52 65.05 C15.38 65.06 15.25 65.06 15.12 65.07 C14.98 65.07 14.85 65.08 14.72 65.09 C14.58 65.1 14.45 65.12 14.32 65.14 C14.19 65.16 14.06 65.18 13.92 65.2 C13.79 65.22 13.66 65.24 13.53 65.25 C13.39 65.26 13.26 65.27 13.13 65.26 C12.99 65.26 12.86 65.25 12.73 65.22 Z" fill="none" stroke="url(#mpct-topGrad)" stroke-width="1.1" opacity=".13" filter="url(#mpct-b14)"/>
                                <path d="M12.73 65.22 C12.6 65.19 12.47 65.15 12.35 65.1 C12.22 65.05 12.1 64.99 11.99 64.93 C11.87 64.87 11.75 64.8 11.64 64.73 C11.52 64.66 11.41 64.59 11.3 64.52 C11.19 64.44 11.08 64.37 10.97 64.3 C10.86 64.22 10.75 64.15 10.64 64.07 C10.53 64 10.42 63.92 10.31 63.84 C10.21 63.76 10.1 63.68 10 63.59 C9.9 63.5 9.8 63.41 9.7 63.32 C9.61 63.22 9.52 63.13 9.44 63.02 C9.35 62.92 9.27 62.81 9.2 62.7 C9.13 62.59 9.06 62.47 8.99 62.36 C8.93 62.24 8.87 62.12 8.81 62 C8.76 61.88 8.7 61.76 8.65 61.63 C8.6 61.51 8.56 61.38 8.51 61.26 C8.47 61.13 8.44 61 8.4 60.87 C8.37 60.74 8.34 60.61 8.31 60.48 C8.28 60.35 8.26 60.22 8.24 60.09 C8.21 59.96 8.19 59.83 8.17 59.7 C8.14 59.56 8.12 59.43 8.11 59.3 C8.09 59.17 8.08 59.03 8.06 58.9 C8.05 58.77 8.04 58.64 8.03 58.5 C8.02 58.37 8.01 58.24 8 58.1 C8 57.97 7.99 57.84 7.99 57.7 C7.98 57.57 7.98 57.44 7.98 57.3 C7.98 57.17 7.98 57.04 7.99 56.9 C7.99 56.77 7.99 56.64 7.99 56.5 C8 56.37 8 56.24 8 56.1 C8.01 55.97 8.01 55.84 8.02 55.7 C8.02 55.57 8.03 55.44 8.03 55.3 C8.04 55.17 8.05 55.04 8.06 54.9 C8.07 54.77 8.08 54.64 8.09 54.5 C8.1 54.37 8.11 54.24 8.13 54.11 C8.14 53.97 8.15 53.84 8.17 53.71 C8.18 53.58 8.2 53.44 8.22 53.31 C8.23 53.18 8.25 53.05 8.27 52.92 C8.3 52.78 8.32 52.65 8.35 52.52 C8.39 52.39 8.44 52.27 8.49 52.15 C8.54 52.02 8.59 51.9 8.65 51.78 C8.71 51.66 8.79 51.55 8.84 51.43 C8.89 51.31 8.91 51.17 8.95 51.05 C8.98 50.92 9 50.78 9.04 50.66 C9.09 50.54 9.18 50.43 9.23 50.31 C9.29 50.19 9.33 50.06 9.37 49.93 C9.4 49.81 9.39 49.66 9.46 49.55 C9.52 49.44 9.65 49.37 9.76 49.29 C9.86 49.21 9.99 49.15 10.1 49.08 C10.21 49.01 10.33 48.94 10.42 48.84 C10.51 48.75 10.57 48.62 10.64 48.51 C10.71 48.39 10.77 48.27 10.84 48.16 C10.92 48.06 11 47.95 11.09 47.85 C11.17 47.75 11.26 47.64 11.35 47.54 C11.43 47.44 11.52 47.34 11.61 47.25 C11.71 47.15 11.8 47.05 11.89 46.96 C11.98 46.86 12.08 46.77 12.17 46.68 C12.27 46.58 12.36 46.49 12.46 46.39 C12.55 46.3 12.65 46.2 12.74 46.11 C12.83 46.01 12.93 45.92 13.01 45.81 C13.09 45.7 13.14 45.58 13.2 45.46 C13.27 45.35 13.33 45.23 13.41 45.13 C13.5 45.02 13.61 44.94 13.71 44.86 C13.81 44.77 13.92 44.7 14.03 44.62 C14.14 44.54 14.25 44.46 14.36 44.39 C14.47 44.31 14.58 44.24 14.69 44.17 C14.8 44.1 14.92 44.02 15.03 43.95 C15.14 43.87 15.25 43.8 15.35 43.72 C15.46 43.64 15.57 43.56 15.68 43.49 C15.79 43.41 15.9 43.34 16.01 43.27 C16.13 43.2 16.24 43.13 16.36 43.07 C16.48 43.01 16.6 42.95 16.72 42.89 C16.84 42.83 16.96 42.78 17.09 42.73 C17.21 42.68 17.34 42.63 17.46 42.59 C17.59 42.55 17.72 42.52 17.85 42.48 C17.97 42.44 18.1 42.4 18.22 42.35 C18.35 42.3 18.46 42.23 18.58 42.17 C18.7 42.11 18.82 42.04 18.94 41.99 C19.06 41.94 19.19 41.89 19.32 41.86 C19.45 41.82 19.58 41.81 19.71 41.79 C19.84 41.77 19.98 41.77 20.11 41.76 C20.24 41.75 20.38 41.74 20.51 41.74 C20.64 41.73 20.78 41.72 20.91 41.72 C21.04 41.73 21.18 41.73 21.31 41.74 C21.44 41.76 21.57 41.8 21.7 41.83 C21.83 41.87 21.95 41.92 22.08 41.97 C22.2 42.01 22.33 42.05 22.46 42.09 C22.58 42.13 22.71 42.17 22.84 42.22 C22.96 42.26 23.09 42.3 23.22 42.34 C23.34 42.39 23.47 42.43 23.59 42.48 C23.72 42.52 23.84 42.57 23.97 42.61 C24.09 42.66 24.22 42.71 24.34 42.77 C24.46 42.82 24.58 42.89 24.69 42.95 C24.81 43.02 24.92 43.09 25.04 43.16 C25.15 43.23 25.26 43.34 25.38 43.36 C25.5 43.38 25.63 43.35 25.74 43.28 C25.84 43.22 25.89 43.06 25.99 42.97 C26.08 42.88 26.2 42.81 26.32 42.75 C26.43 42.68 26.56 42.63 26.68 42.58 C26.8 42.53 26.93 42.48 27.05 42.42 C27.17 42.37 27.3 42.32 27.42 42.27 C27.54 42.23 27.67 42.18 27.8 42.14 C27.92 42.09 28.05 42.05 28.17 42 C28.29 41.95 28.41 41.89 28.54 41.83 C28.66 41.78 28.77 41.71 28.89 41.65 C29.01 41.6 29.14 41.54 29.26 41.5 C29.39 41.46 29.52 41.43 29.65 41.41 C29.78 41.39 29.92 41.38 30.05 41.37 C30.18 41.36 30.32 41.35 30.45 41.35 C30.58 41.34 30.72 41.35 30.85 41.35 C30.98 41.36 31.12 41.37 31.25 41.38 C31.38 41.39 31.51 41.41 31.65 41.43 C31.78 41.45 31.91 41.47 32.04 41.5 C32.17 41.53 32.3 41.56 32.42 41.61 C32.55 41.66 32.67 41.71 32.79 41.78 C32.9 41.85 33.01 41.92 33.11 42.01 C33.21 42.1 33.28 42.22 33.38 42.31 C33.48 42.4 33.58 42.48 33.7 42.55 C33.81 42.61 33.95 42.65 34.06 42.71 C34.18 42.77 34.29 42.84 34.4 42.92 C34.51 43 34.6 43.1 34.7 43.19 C34.8 43.27 34.9 43.36 35.01 43.44 C35.11 43.53 35.22 43.61 35.32 43.69 C35.42 43.78 35.52 43.87 35.62 43.96 C35.72 44.05 35.8 44.15 35.89 44.25 C35.98 44.35 36.07 44.45 36.16 44.54 C36.26 44.64 36.36 44.72 36.46 44.81 C36.56 44.9 36.67 44.99 36.76 45.08 C36.85 45.18 36.93 45.28 37.01 45.39 C37.09 45.5 37.16 45.61 37.23 45.73 C37.3 45.84 37.37 45.95 37.43 46.07 C37.5 46.19 37.56 46.3 37.63 46.42 C37.69 46.54 37.76 46.65 37.83 46.77 C37.9 46.88 37.96 47 38.02 47.12 C38.09 47.23 38.14 47.36 38.2 47.48 C38.26 47.59 38.33 47.71 38.4 47.82 C38.47 47.94 38.55 48.04 38.62 48.16 C38.68 48.27 38.74 48.39 38.8 48.51 C38.86 48.63 38.91 48.75 38.98 48.87 C39.05 48.99 39.12 49.1 39.2 49.21 C39.27 49.32 39.34 49.43 39.41 49.54 C39.48 49.66 39.56 49.77 39.62 49.89 C39.69 50 39.75 50.12 39.8 50.24 C39.85 50.37 39.88 50.5 39.93 50.62 C39.97 50.75 40.02 50.87 40.06 51 C40.1 51.13 40.15 51.25 40.19 51.38 C40.24 51.5 40.29 51.63 40.33 51.75 C40.37 51.88 40.41 52.01 40.44 52.14 C40.48 52.27 40.5 52.4 40.52 52.53 C40.54 52.66 40.56 52.79 40.58 52.93 C40.6 53.06 40.62 53.19 40.64 53.32 C40.66 53.45 40.68 53.59 40.7 53.72 C40.71 53.85 40.73 53.98 40.75 54.11 C40.77 54.25 40.78 54.38 40.81 54.51 C40.83 54.64 40.86 54.77 40.88 54.9 C40.91 55.03 40.93 55.16 40.96 55.3 C40.98 55.43 41 55.56 41.01 55.69 C41.02 55.83 41.03 55.96 41.03 56.09 C41.03 56.23 41.03 56.36 41.02 56.49 C41 56.62 40.97 56.75 40.94 56.88 C40.91 57.01 40.88 57.14 40.85 57.27 C40.82 57.4 40.79 57.53 40.77 57.67 C40.75 57.8 40.74 57.93 40.73 58.06 C40.72 58.2 40.72 58.33 40.71 58.46 C40.69 58.6 40.67 58.73 40.64 58.86 C40.62 58.99 40.58 59.12 40.54 59.25 C40.5 59.37 40.46 59.5 40.41 59.62 C40.36 59.75 40.31 59.87 40.26 60 C40.21 60.12 40.16 60.24 40.1 60.36 C40.04 60.48 39.98 60.6 39.92 60.72 C39.86 60.84 39.79 60.95 39.73 61.07 C39.66 61.18 39.59 61.3 39.52 61.41 C39.45 61.53 39.38 61.64 39.31 61.75 C39.23 61.86 39.16 61.97 39.08 62.08 C39.01 62.19 38.92 62.29 38.85 62.4 C38.77 62.51 38.7 62.63 38.63 62.74 C38.56 62.85 38.49 62.97 38.42 63.08 C38.34 63.19 38.25 63.29 38.16 63.38 C38.06 63.48 37.96 63.56 37.85 63.64 C37.74 63.72 37.63 63.78 37.51 63.86 C37.4 63.93 37.29 64 37.19 64.09 C37.09 64.17 37.01 64.29 36.9 64.37 C36.8 64.45 36.69 64.54 36.57 64.59 C36.45 64.63 36.31 64.63 36.17 64.62 C36.04 64.62 35.91 64.6 35.78 64.58 C35.65 64.55 35.52 64.51 35.39 64.48 C35.26 64.44 35.13 64.4 35 64.37 C34.88 64.33 34.75 64.29 34.62 64.26 C34.49 64.22 34.36 64.19 34.23 64.17 C34.1 64.15 33.96 64.15 33.83 64.13 C33.7 64.12 33.57 64.09 33.44 64.07 C33.3 64.05 33.17 64.01 33.04 64 C32.91 63.98 32.78 63.98 32.64 63.99 C32.51 63.99 32.38 64.02 32.25 64.04 C32.11 64.05 31.98 64.07 31.85 64.08 C31.72 64.09 31.58 64.08 31.45 64.09 C31.32 64.09 31.18 64.1 31.05 64.12 C30.92 64.15 30.8 64.2 30.67 64.24 C30.54 64.28 30.42 64.34 30.29 64.37 C30.16 64.39 30.02 64.38 29.89 64.37 C29.76 64.35 29.63 64.31 29.5 64.3 C29.36 64.29 29.23 64.3 29.1 64.31 C28.97 64.33 28.84 64.37 28.71 64.4 C28.58 64.43 28.45 64.46 28.32 64.49 C28.19 64.52 28.06 64.56 27.93 64.59 C27.8 64.62 27.67 64.65 27.53 64.65 C27.4 64.66 27.27 64.63 27.14 64.62 C27 64.61 26.87 64.57 26.74 64.57 C26.61 64.56 26.47 64.56 26.34 64.57 C26.21 64.58 26.07 64.6 25.94 64.6 C25.81 64.6 25.67 64.59 25.54 64.58 C25.41 64.57 25.28 64.55 25.14 64.54 C25.01 64.52 24.88 64.51 24.74 64.5 C24.61 64.49 24.48 64.49 24.34 64.49 C24.21 64.48 24.08 64.48 23.95 64.47 C23.81 64.46 23.68 64.45 23.55 64.43 C23.41 64.42 23.28 64.41 23.15 64.38 C23.02 64.36 22.89 64.33 22.76 64.31 C22.63 64.28 22.5 64.24 22.37 64.22 C22.23 64.2 22.1 64.19 21.97 64.18 C21.83 64.18 21.7 64.19 21.57 64.18 C21.43 64.17 21.3 64.15 21.17 64.13 C21.04 64.1 20.92 64.05 20.79 64.02 C20.66 63.99 20.53 63.95 20.4 63.93 C20.26 63.91 20.13 63.9 20 63.89 C19.87 63.87 19.73 63.87 19.6 63.85 C19.47 63.84 19.34 63.81 19.2 63.79 C19.07 63.77 18.94 63.74 18.81 63.75 C18.68 63.76 18.54 63.79 18.42 63.83 C18.29 63.87 18.17 63.94 18.05 64 C17.93 64.05 17.81 64.11 17.7 64.18 C17.58 64.25 17.48 64.33 17.37 64.41 C17.26 64.49 17.15 64.57 17.04 64.64 C16.93 64.71 16.81 64.78 16.69 64.83 C16.57 64.89 16.44 64.93 16.31 64.96 C16.18 64.99 16.05 65 15.92 65.02 C15.78 65.03 15.65 65.04 15.52 65.05 C15.38 65.06 15.25 65.06 15.12 65.07 C14.98 65.07 14.85 65.08 14.72 65.09 C14.58 65.1 14.45 65.12 14.32 65.14 C14.19 65.16 14.06 65.18 13.92 65.2 C13.79 65.22 13.66 65.24 13.53 65.25 C13.39 65.26 13.26 65.27 13.13 65.26 C12.99 65.26 12.86 65.25 12.73 65.22 Z" fill="none" stroke="url(#mpct-topGrad)" stroke-width=".5" opacity=".30" filter="url(#mpct-b04)"/>
                                <g clip-path="url(#mpct-clipTop)">
                                    <rect x="-1" y="34" width="47" height="38" fill="url(#mpct-topGrad)"/>
                                    <ellipse cx="9.33" cy="56.25" rx="4.77" ry="10.39" fill="#d9751f" opacity="0.68" filter="url(#mpct-b26)"/>
                                    <ellipse cx="19.8" cy="43.87" rx="5.75" ry="3.32" transform="rotate(-25 19.8 43.87)" fill="#e8801c" opacity="0.5" filter="url(#mpct-b20)"/>
                                    <ellipse cx="24.88" cy="47.41" rx="9.5" ry="4.2" fill="#ffb246" opacity="0.55" filter="url(#mpct-b26)"/>
                                    <ellipse cx="35.93" cy="54.04" rx="5.97" ry="8.84" fill="#ffc35a" opacity="0.6" filter="url(#mpct-b26)"/>
                                    <ellipse cx="37.48" cy="59.78" rx="4.64" ry="4.64" fill="#ffd486" opacity="0.55" filter="url(#mpct-b26)"/>
                                    <ellipse cx="24.88" cy="63.54" rx="15.03" ry="2.65" fill="#fbdcb4" opacity="0.72" filter="url(#mpct-b20)"/>
                                    <ellipse cx="22.23" cy="63.1" rx="6.63" ry="1.99" fill="#f9d5a6" opacity="0.45" filter="url(#mpct-b20)"/>
                                    <ellipse cx="9.19" cy="62.66" rx="3.76" ry="2.43" fill="#e3a04c" opacity="0.35" filter="url(#mpct-b20)"/>
                                    <ellipse cx="24.88" cy="65" rx="14.59" ry="0.62" fill="#cf812e" opacity="0.34" filter="url(#mpct-b14)"/>
                                    <ellipse cx="21.35" cy="62.22" rx="5.3" ry="1.77" fill="#fff0d6" opacity="0.5" filter="url(#mpct-b20)"/>
                                    <g fill="none" stroke-linecap="round">
                <path d="M35.1 56.6Q35.6 56.8 36 56.7 M26.8 47.4Q26.6 46.5 26.8 45.6 M11.9 55.6Q11.2 55.7 10.7 56.1 M16.1 63.4Q15.9 64.3 15.5 65.1 M27.5 59.5Q27.6 59.9 27.7 60.4 M34.6 55.5Q34.9 55.8 35.4 55.9 M26.7 44.5Q27 43.6 27.5 42.8 M24.2 50.6Q24.5 50 24.5 49.4 M15.2 63Q14.9 63.7 14.7 64.3 M27.7 55.5Q28.4 55.7 29 55.8 M27.8 56.2Q28.4 56.7 29.1 57.3 M34.3 50.6Q34.8 50 35.4 49.6 M33.7 46Q34.1 45.4 34.3 44.7 M31.4 50.6Q32.3 50.2 33.1 49.7 M34.1 63.2Q34.8 63.8 35.5 64.6 M28.9 45Q28.8 44.1 29.1 43.2 M21.1 56.1Q20.8 56.4 20.4 56.5 M24.7 50Q25.1 49.4 25.4 48.7 M11 54.6Q10.7 54.9 10.2 55 M31.2 48.4Q31.9 48.2 32.5 47.8 M12.1 55.5Q11.4 55.6 10.8 55.4 M20.8 53.8Q20.2 53.7 19.5 53.5 M11.7 49.1Q11 48.5 10.3 47.9 M25.3 54.2Q25.8 53.7 26.2 53.1 M37.9 62.4Q38.5 62.9 39.2 63.2 M33.7 49.7Q34.5 49.7 35.3 49.7" stroke="#ffe2a8" stroke-width="0.08" opacity="0.18"/>
                <path d="M34.1 48Q34.6 47.8 35 47.4 M28.7 57.6Q29.2 57.7 29.7 57.8 M28.9 46.2Q28.9 45.3 28.8 44.4 M24 60.4Q23.9 60.8 23.9 61.3 M40.2 57.5Q40.9 57.7 41.7 57.6 M29.5 55.3Q29.9 55.4 30.3 55.2 M23.4 62Q23.6 62.4 23.6 62.9 M19.6 61.3Q19.2 61.8 18.8 62.2 M28.8 49.4Q29.3 48.9 29.9 48.6 M28.4 59.8Q29 60.6 29.2 61.5 M18.2 58.7Q17.5 59.2 16.7 59.5 M19.2 57.9Q18.8 58.2 18.5 58.6 M36.4 55Q37.2 55 38.1 54.9 M10.1 57.9Q9.3 58.3 8.5 58.6 M13.1 46.7Q12.5 46.4 11.9 46.4 M22.5 58.2Q22 58.8 21.7 59.5 M19.1 43.1Q19.3 42.5 19.3 41.8 M28.2 52.6Q28.4 51.9 28.8 51.3" stroke="#de7f20" stroke-width="0.08" opacity="0.13"/>
                <path d="M31.1 49.2Q32 49 32.7 48.5 M12.7 62.5Q12.2 62.5 11.8 62.7 M17 46.7Q16.4 46.3 16.2 45.6 M12.7 61.3Q12 61.7 11.5 62.2 M16.6 59.4Q16 60 15.4 60.5 M24 55.2Q23.5 55.5 23.2 55.8 M20.3 42.7Q19.9 41.9 20 41.1 M10.2 52.6Q9.8 52.3 9.5 52.1 M33.8 44.7Q33.9 44 34.2 43.4 M30.2 57.6Q30.7 57.4 31.2 57.6 M37.6 48.6Q38 48.2 38.4 47.8 M35.5 48.9Q36 48.2 36.6 47.5 M23.8 43.1Q24.1 42.6 24.3 41.9 M34.5 48.7Q34.8 48.4 35.3 48.3 M34.3 58.4Q34.8 58.6 35.3 58.6 M36.4 60.3Q37.1 60.8 37.5 61.5 M21.9 58.7Q21.4 59.4 20.6 59.8 M21.1 52.1Q20.6 51.8 20.3 51.2 M24.9 59.2Q25 60 25.1 60.7 M33.8 52Q34.4 51.8 35 51.4 M33.4 59.9Q33.9 59.8 34.4 59.9 M10 53.1Q9.4 53 8.9 52.6 M39 59.8Q39.8 60.2 40.6 60.7 M12.3 47.1Q11.8 46.7 11.6 46 M35.5 48.6Q36.4 48.3 37.4 48.3 M22.9 51.6Q22.8 50.9 22.6 50.3" stroke="#ffe2a8" stroke-width="0.11" opacity="0.18"/>
                <path d="M16.1 59.9Q15.7 60.1 15.4 60.4 M23.2 46.6Q23.4 45.8 23.6 45.1 M16.3 49Q15.8 48.3 15.3 47.6 M13.9 53.6Q13.3 53.5 12.7 53.8 M22 48Q22.1 47.4 21.9 46.7 M33 46.1Q33.4 45.9 33.7 45.6 M19.4 47.5Q18.7 47.3 18.2 46.7 M9.2 50.6Q8.5 50.4 7.9 50 M11.9 51.4Q11.3 51.6 10.6 51.7 M11.5 51.7Q11 51.5 10.4 51.3 M25.6 60.3Q25.5 61.2 25.5 62.2 M26.9 53.4Q27.7 53.1 28.5 52.5 M38.7 48.4Q39.4 47.7 40.4 47.5 M39.9 59.3Q40.7 59.2 41.4 59.6 M39 58.9Q39.8 59 40.5 59.1 M37 55.5Q37.6 55.3 38.2 55.5 M32.1 53.9Q32.7 53.8 33.3 53.6 M15.1 44Q14.9 43.1 14.5 42.4 M35.8 55Q36.4 54.7 37 54.5 M15.7 49.6Q14.8 49.3 14 48.8 M28.5 57.6Q29.3 57.8 30.2 57.8 M25.3 52Q25.6 51.2 25.5 50.3 M20.6 44.4Q20.1 43.7 19.6 43 M36 46.8Q36.3 46.5 36.8 46.5 M24 56.3Q23.8 57.1 23.9 57.8" stroke="#ffd27a" stroke-width="0.11" opacity="0.18"/>
                <path d="M37.5 57.5Q38.1 57.5 38.7 57.7 M9.9 52Q9.4 52.2 8.8 52.1 M26.9 47.2Q26.8 46.6 27.1 46 M33.4 55.8Q34 56.4 34.7 56.7 M14.1 56.9Q13.3 56.6 12.5 56.4 M29.5 63.2Q30.2 63.8 30.8 64.3 M23.5 56.7Q23.1 57.5 22.5 58.2 M14.6 48.2Q13.9 47.9 13.1 47.9 M11.3 59Q10.7 59.2 9.9 59.2 M35 57.1Q35.5 57.3 36 57.5 M25.2 43.9Q25.6 43 26.3 42.3 M24.1 52.6Q24.1 52.2 24.4 51.8 M28.3 62.9Q28.4 63.8 28.5 64.6 M20.4 52.7Q19.9 52.7 19.4 52.6 M36.6 54.2Q37.1 54.5 37.6 54.5 M24.3 56.2Q23.8 56.9 23.3 57.7 M37.5 50Q38.2 50.1 39 49.7 M11.1 58.1Q10.6 58.4 10.1 58.7 M26.9 43.2Q27.1 42.7 27.2 42.2 M19.3 44.3Q19 43.8 19.1 43.4 M12.4 60.4Q11.9 61 11.4 61.5 M25.8 62.9Q26.3 63.3 26.6 63.8 M12.7 50.2Q11.9 49.6 11.1 49.1" stroke="#f09a35" stroke-width="0.11" opacity="0.13"/>
                <path d="M17.2 50.2Q16.7 49.5 16 48.9 M21.7 57.5Q21.2 57.4 20.8 57.7 M11.2 49.5Q10.6 49.5 10.1 49.6 M30.6 58.5Q30.9 59.3 31.5 60 M17.2 59.3Q16.6 59.6 16.2 60 M36.6 57.4Q37.2 57.6 37.7 57.8 M12.8 58.7Q12.3 58.9 11.8 59 M15.3 44.8Q15.1 44.2 14.5 44 M37.8 61.5Q38.3 61.6 38.8 61.9 M28.7 54.2Q29.7 54.6 30.7 54.5 M17.2 57.4Q16.6 57.8 15.9 57.7 M16.3 64.4Q16 65.2 15.9 66 M24.9 60.2Q25.1 61.1 25.2 62 M10.2 49.2Q9.4 48.8 8.8 48.2 M29.7 54.7Q30.1 54.7 30.4 54.9 M17.1 50.3Q16.4 50.3 15.7 50.3 M18.8 57.9Q17.9 57.9 17 57.7" stroke="#ffc767" stroke-width="0.11" opacity="0.13"/>
                <path d="M37.6 62.3Q37.9 63.1 38.4 63.8 M32.7 49.6Q33.1 49.1 33.2 48.5 M26.3 57.5Q26.6 58.1 26.8 58.7 M31.5 47.6Q32 46.9 32.4 46.1 M30.6 57.5Q31.5 57.8 32.2 58.3 M31.3 53.5Q31.8 53.5 32.2 53.8 M16.4 62.4Q15.8 62.9 15 63.1 M20.6 55.3Q20 54.9 19.2 54.6 M37.2 46Q37.8 45.3 38.4 44.5 M28.6 43.7Q28.9 43.3 29.2 42.7 M8.7 56.3Q8.3 56.6 7.7 56.9 M32.1 60.4Q32.4 61.1 32.8 61.9 M22.1 49.1Q22.1 48.3 21.9 47.5 M22.9 54.6Q22.2 54.2 21.5 53.6 M29.3 45.4Q29.9 44.8 30.2 44 M13.6 63.8Q13.1 64 12.7 64 M17.7 47.3Q17.3 47.2 17 46.8 M28 56.4Q28.4 56.9 28.7 57.3 M31.9 56.9Q32.8 57.2 33.7 57.4 M36.6 55.3Q37 55.1 37.5 55.1 M30.9 57Q31.1 57.5 31.6 57.8 M36.7 46.1Q37.5 45.9 38.4 45.9" stroke="#e88d29" stroke-width="0.11" opacity="0.13"/>
                <path d="M33.2 59.3Q33.6 59.7 33.8 60.2 M9.6 49.5Q9.1 49.3 8.5 49.1 M36.1 58.6Q37.1 58.6 38 58.8 M37.5 54.6Q38.4 54.4 39.4 54.5 M21.3 52.7Q20.9 52.1 20.3 51.9 M16.6 51Q16.4 50.5 16 50.2 M10.1 58.4Q9.3 58.7 8.7 59.3 M24 48Q23.7 47.5 23.4 47 M25.9 46.8Q25.9 46.3 26 45.8 M14.6 58.4Q13.6 58.6 12.6 58.5 M35.8 60Q36.5 60.5 37.3 60.7 M20.9 56.6Q20.5 56.8 20 56.8 M13.1 49.2Q12.2 48.8 11.3 48.6 M28.5 44.7Q28.3 43.8 28.3 42.9 M32.5 54.2Q33.2 54.1 33.8 54.3 M21 62.8Q20.3 63.4 19.9 64.3 M33.4 54.1Q33.9 53.7 34.5 53.5 M12.8 50.5Q12.1 50.1 11.3 49.9 M22 56.9Q21.5 57.1 21 57.1 M17.5 53.1Q17.1 52.8 16.6 52.6 M15.6 50.5Q14.9 49.9 14.5 49 M24.2 47.5Q24.3 47.1 24.5 46.7" stroke="#e88d29" stroke-width="0.11" opacity="0.09"/>
                <path d="M23.2 46Q23 45.4 23.3 44.8 M34.1 62.7Q34.3 63.3 34.7 63.8 M23.9 46.6Q23.9 46.1 23.7 45.6 M23.8 50.2Q23.9 49.2 24.3 48.3 M19.6 52.8Q19.2 52.4 18.7 52.3 M32.3 62.9Q32.8 63.4 33.4 63.8 M32.8 45.7Q33.7 45.5 34.4 45 M25.5 61.4Q25.8 61.9 25.7 62.4 M30.9 55.4Q31.4 55.1 31.9 55 M39.2 53.5Q40.1 53.2 40.9 52.7 M25.4 53Q25.6 52.5 25.5 52 M22.4 42.9Q22.3 42.4 22 42 M15 59Q14.5 59.3 14 59.4 M28.5 53.6Q29.1 53.6 29.6 53.2 M16.9 63.8Q16.6 64.1 16.4 64.5 M39.8 54.3Q40.6 54.4 41.4 54.4 M19.6 60.6Q19 61 18.3 61 M23.3 52.4Q22.7 52.1 22.2 51.6 M27.8 62.7Q28 63.1 27.8 63.6 M31.6 60.5Q32.4 60.8 33.2 61 M36.4 55Q36.9 54.7 37.6 54.7" stroke="#ffd27a" stroke-width="0.08" opacity="0.18"/>
                <path d="M20.8 50.6Q20.4 50.3 19.9 50.2 M39.4 58.7Q40.3 58.7 41.2 59 M36.6 55.6Q37.1 55.5 37.5 55.7 M26.6 50.8Q27.1 49.9 27.8 49.2 M30.7 47.7Q31.1 47.5 31.3 47 M35.2 45.5Q35.8 45.3 36.3 45 M21.4 50.1Q21.1 49.8 20.8 49.6 M22.3 42.1Q22.3 41.2 22.2 40.3 M36.7 55.5Q37.3 55.7 37.9 56 M30.6 48.4Q30.8 47.7 31.1 47 M18.2 51.3Q17.8 51 17.3 50.9 M13.7 48.5Q13.4 48.1 13.1 47.6 M17.7 52.8Q17.3 52.5 17.1 52.1 M9.9 58.1Q9.1 58.3 8.2 58.4 M27 59.4Q27.4 59.8 27.8 60.3 M19.8 54.4Q19.1 54.6 18.4 54.8 M26.7 47.7Q27.1 46.8 27.8 46.2 M34.8 54.2Q35.2 54.4 35.7 54.6 M33.5 49.5Q33.8 49.3 34.3 49.3 M12.1 63Q11.2 63.4 10.5 64.2 M28.3 54.2Q29 54 29.7 54.1 M31.3 62.6Q31.8 63 32.4 63.2 M31.1 52.6Q31.7 52.5 32.3 52.5" stroke="#ffd27a" stroke-width="0.08" opacity="0.13"/>
                <path d="M12.6 64Q11.9 64.3 11.4 64.9 M21.5 45.5Q21.2 44.8 20.8 44.1 M35.4 54.5Q36 54.2 36.7 54 M38.1 58.5Q38.6 58.4 39.1 58.4 M22 63.7Q21.8 64.2 21.3 64.6 M13.1 53.7Q12.4 53.6 11.6 53.6 M9.6 58.4Q9 59 8.2 59.2 M36.1 55.5Q36.9 55.5 37.5 55.1 M8.7 58.1Q7.9 57.9 7.1 57.6 M9.5 51.4Q9.1 51 8.7 50.9 M36.3 53.7Q36.8 53.9 37.2 54.2 M36.3 64.5Q36.6 65.2 37.2 65.7 M31.7 56.6Q32.5 56.7 33.2 57.2 M19.4 49.2Q18.6 48.8 17.9 48.1 M37 50.3Q38 50.2 39 50.2 M16.2 50.5Q15.5 49.9 14.7 49.7 M34.1 56Q34.7 55.8 35.4 55.9 M20 51.8Q19.1 51.7 18.3 51.3" stroke="#de7f20" stroke-width="0.08" opacity="0.09"/>
                <path d="M15.4 56.4Q15.1 57 14.5 57.2 M26.7 45.6Q26.7 45.1 26.8 44.6 M26.3 57.8Q26.6 58.2 27.1 58.2 M13.6 61.1Q13.4 61.6 13.1 62 M13.1 47.8Q12.4 47.3 11.5 47.1 M22.4 58.7Q22.4 59.2 22.4 59.7 M27.2 49.5Q27.4 48.7 27.9 48 M31.5 58.7Q32.3 58.9 32.9 59.3 M16.3 58.4Q15.8 58.5 15.3 58.8 M11.1 60.1Q10.6 60.6 9.9 61 M40.9 56.4Q41.6 56.3 42.1 55.9 M36.8 51.6Q37.2 51.6 37.6 51.6 M18 43.6Q17.7 43.2 17.4 42.7 M21.9 50.3Q21.5 49.9 21.1 49.4 M39.2 49.8Q39.7 49.8 40.1 49.7 M20.1 56.9Q19.6 57.5 19.1 58 M34.8 55.4Q35.6 54.8 36.5 54.5 M20.7 42.2Q20.4 41.6 19.7 41.2" stroke="#ffc767" stroke-width="0.08" opacity="0.18"/>
                <path d="M10.7 55.4Q10.1 55.4 9.6 55.1 M23.5 50.8Q23.9 50 23.9 49.1 M18.4 55.1Q17.7 55 17.1 54.7 M21.3 57.6Q21 58.3 20.4 58.8 M24.2 56.9Q24.1 57.9 24 58.8 M27.3 48.5Q27.4 48.1 27.7 47.7 M34.8 47.7Q35.3 47.1 35.6 46.4 M32.8 62.6Q33.2 63.3 33.6 64 M36.9 61.2Q37.6 61.3 38.1 61.7 M31.6 58Q32.1 58.3 32.4 58.7 M27.9 43.3Q27.9 42.8 28.2 42.4 M23.9 64.3Q23.4 64.6 23.3 65.1 M20.4 42.9Q20.4 42.1 20.1 41.4 M12.4 48.7Q11.7 48.3 11.1 47.8 M28.5 54.4Q29.3 54.4 30.1 54.4 M15.5 44.2Q15.3 43.3 14.9 42.6 M24.4 46.7Q24.3 46 24.2 45.3" stroke="#f09a35" stroke-width="0.08" opacity="0.13"/>
                <path d="M36.6 45.8Q37.2 45.6 37.5 45.1 M15.5 45.1Q15 44.5 14.8 43.7 M16.2 52.3Q15.6 52.5 15 52.5 M22.2 62.5Q22.4 63.2 22.5 64 M30.9 48Q31.3 47.1 31.8 46.2 M34.7 57.7Q35.2 58.4 35.9 58.7 M37.7 60.3Q38.1 61 38.7 61.4 M39.1 60.8Q39.9 60.9 40.7 60.9 M9.9 62.7Q9 62.7 8.1 62.7 M17.4 56.7Q16.8 56.7 16.3 57 M11.4 58.1Q11 58.4 10.5 58.8 M14.1 46Q13.4 46 12.8 45.5 M25 43.1Q25.1 42.3 25.6 41.7 M31 42.9Q31.1 42.4 31.2 42 M35.5 56.5Q36.2 56.2 36.9 56.2 M40.1 58.9Q40.9 59.2 41.5 59.8 M34.5 51.7Q35.2 51.7 35.9 51.8" stroke="#f09a35" stroke-width="0.08" opacity="0.09"/>
                <path d="M39.2 57.3Q39.9 57.1 40.5 56.8 M35.5 62.9Q36 63.2 36.4 63.5 M30 43.8Q30.4 43.2 30.8 42.8 M13.9 55.3Q13.3 55.7 12.6 56.1 M12.3 57Q11.7 56.9 11.1 56.7 M35.7 51.7Q36.2 51.9 36.9 51.9 M40.3 56.1Q41.1 56.4 41.8 57 M20 43.4Q20 42.5 19.8 41.6 M35.1 52.4Q35.6 52.3 36.1 52 M18.4 52.9Q17.5 52.8 16.5 52.8 M27.2 51.1Q27.7 50.3 28.3 49.5" stroke="#de7f20" stroke-width="0.11" opacity="0.09"/>
                <path d="M15.3 44.2Q14.8 43.5 14.6 42.7 M31.6 45.9Q32.1 45.7 32.4 45.4 M12.2 49Q11.5 48.4 10.6 48.1 M39.1 60.9Q39.7 60.9 40.4 60.9 M20.6 49.9Q20.3 49.4 19.9 49 M30.4 48.2Q30.6 47.7 31.1 47.5 M11.2 52.1Q10.7 52 10.2 51.8 M16.9 45.7Q16.6 44.8 16 44.2 M32 59.8Q32.8 60.2 33.3 60.8 M34.2 56.6Q34.7 57 35.3 57.3 M21.2 51.5Q20.4 51.1 19.6 50.7 M28.9 51.1Q29.8 50.8 30.6 50.4 M12.5 57Q11.5 57 10.5 57.1 M24.8 44.4Q24.7 43.4 24.5 42.5 M39.2 52.1Q39.7 51.8 40.1 51.3" stroke="#ffe2a8" stroke-width="0.08" opacity="0.13"/>
                <path d="M10.5 49.7Q9.7 49.2 9.1 48.4 M22.9 58.8Q22.5 59.4 21.9 59.8 M36.7 49.3Q37.1 49 37.5 49 M33.9 57.1Q34.7 57.3 35.5 57.3 M26.2 45.7Q26.1 44.7 26.1 43.8 M13.4 49.1Q13 48.7 12.7 48.3 M10 53.3Q9.1 52.9 8.2 52.6 M18.8 55.8Q18.4 55.7 17.9 55.6 M29.3 59.5Q29.6 59.9 29.8 60.2 M24.3 49.4Q24 49 23.9 48.4 M18.4 48Q17.8 47.6 17.1 47.5 M12.5 59.8Q11.9 60 11.6 60.6 M19.4 44.9Q18.9 44.7 18.6 44.3 M39.1 53.4Q40 53.5 40.8 53.9 M18.5 63.3Q17.8 63.8 17 64.2" stroke="#e88d29" stroke-width="0.08" opacity="0.13"/>
                <path d="M24.6 62.1Q24.9 62.8 25.2 63.5 M29.6 62.1Q30.3 62.8 30.8 63.7 M25.3 52.1Q25.8 51.3 26.2 50.5 M20.6 59Q20.4 59.8 20.2 60.6 M22.2 58.9Q21.9 59.4 22.1 60 M34.8 52.7Q35.4 52.4 36 52.1 M26.3 62.6Q27 63.1 27.5 63.9 M37.2 58Q37.7 58.1 38.3 58.2 M20.7 51.1Q20.3 50.9 19.9 50.6 M34.3 57Q34.8 57 35.4 57 M29.9 58.5Q30.3 58.6 30.7 58.6 M17.4 48.3Q17.1 47.5 16.8 46.6 M31.8 43Q32.5 42.8 33 42.3 M32.5 51.7Q33.2 51.6 33.9 51.3 M9.8 55.5Q9.2 55.5 8.7 55.3 M15.4 51.5Q15.1 51 14.5 50.8 M23 42.8Q22.6 42.2 22.5 41.6 M15.4 49.4Q14.9 49 14.6 48.5 M28.8 44.9Q29.5 44.4 30.2 43.9" stroke="#ffc767" stroke-width="0.08" opacity="0.13"/>
                <path d="M17 46Q16.5 45.6 16.4 45.1 M22.3 62.3Q21.9 63.1 21.4 63.9 M14.4 55.8Q13.8 55.3 13 55.2 M20.9 48.6Q20.7 47.7 20.5 46.8 M18.4 57.9Q18 57.8 17.6 57.9 M17 47Q16.5 46.6 15.8 46.3 M17.9 43.2Q17.8 42.5 17.5 42 M31 57.5Q31.4 57.6 31.8 57.8 M12.9 48.9Q12.2 49 11.6 48.8 M38.6 57.3Q39.5 57.2 40.3 56.8 M16.4 48.5Q16 47.9 15.6 47.4 M34.4 49.3Q35 49.3 35.5 49.1 M30.6 45.1Q31.1 44.8 31.7 44.5 M28.8 51.6Q29.5 51.3 30.3 51 M14.1 62.6Q13.9 63 13.7 63.3 M32.5 58Q33.1 58.6 33.9 59.1 M25.3 63.3Q25.3 63.9 25.4 64.6 M33.5 56.6Q34.3 56.6 35 56.8 M26.5 57.5Q26.6 58.3 26.9 59.1 M14.5 56.8Q13.9 57.1 13.1 57.3 M28.9 63.1Q29 63.6 29.4 63.9 M23.1 44Q23 43.1 22.6 42.4 M21.1 58.8Q20.5 59.4 19.6 59.7 M10.9 58.8Q10 58.8 9.1 58.5 M20.3 60.5Q19.9 61.2 19.3 61.6 M39.5 54.4Q40.2 54.8 40.9 55.1" stroke="#ffe2a8" stroke-width="0.11" opacity="0.13"/>
                <path d="M29.8 60.7Q30.3 61.2 31 61.5 M26.8 43.6Q26.6 43.1 26.5 42.5 M30.6 46.6Q31.2 45.9 31.4 45 M8.5 60.5Q8.3 61 7.8 61.3 M39.7 50.7Q40.7 50.5 41.6 50.1 M23.3 58.7Q22.9 59.4 22.5 60.1 M9.5 60Q9.1 60 8.7 60.2 M30.1 47.7Q30.6 47.7 30.9 47.4 M11.8 53.1Q10.9 53.3 10 53.4 M22.8 58.5Q22.8 58.9 22.5 59.3 M12.4 60.2Q11.9 60.7 11.2 61 M33.7 43Q34.1 42.3 34.7 41.7 M27.6 46Q27.9 45.6 28.2 45.2 M36.1 52.9Q36.5 52.6 36.9 52.5 M22.6 46.9Q22.5 46.2 22.9 45.6" stroke="#ffc767" stroke-width="0.11" opacity="0.18"/>
                <path d="M24.5 56.2Q24.8 57 24.9 57.9 M39.7 50.4Q40.1 50.1 40.3 49.7 M19.8 59.5Q19.5 59.9 19.3 60.5 M37 62.8Q37.3 63.4 37.8 63.9 M14.7 63Q14.1 63.4 13.5 63.9 M29.1 56.3Q29.4 56.6 29.9 56.6 M33 42.7Q33.1 42.3 33.4 42 M10.1 54.1Q9.1 53.8 8.2 53.4 M16.7 57Q15.7 57 14.8 56.8 M16.1 56.5Q15.4 56.7 14.7 56.9 M15 59Q14.7 59.4 14.4 59.8 M35.5 62.9Q35.7 63.6 36.1 64.3 M16.9 51.1Q16.4 50.7 16.2 50.1 M34 56.6Q34.7 57 35.5 57.3 M18 49.2Q17.3 49.1 16.6 48.6 M23.7 63.7Q23.1 64.4 22.8 65.2 M25.9 48.2Q26.3 47.9 26.2 47.5 M11.1 51.3Q10.7 50.8 10.1 50.7 M33 51.8Q33.7 51.2 34.6 50.7 M27.9 48.4Q28.3 47.8 28.9 47.5 M32.1 47.5Q32.8 46.8 33.2 45.9 M20.9 46.7Q21 46.2 20.7 45.9 M30.9 42.4Q31.5 41.9 32.2 41.4 M24.2 49.9Q24.1 49.5 24.2 49.1" stroke="#de7f20" stroke-width="0.11" opacity="0.13"/>
                <path d="M40.8 55.8Q41.3 56.1 41.8 56.3 M12.1 47.9Q11.6 47.8 11.4 47.4 M13.7 55.8Q12.9 56 12.1 56 M16.5 62Q16.3 62.5 16.1 63.1 M24.2 55.3Q24 55.7 23.7 56.1 M23 48.5Q22.5 47.7 22.1 46.9 M13.2 59.6Q12.7 60.2 12 60.5 M29.3 42.8Q29.6 42.4 30 42.1 M18.8 62.1Q18.5 62.8 18.1 63.5 M28.8 60.3Q29.3 61.1 29.3 61.9" stroke="#f09a35" stroke-width="0.11" opacity="0.09"/>
                <path d="M32.3 48.4Q32.6 47.9 32.9 47.6 M19.4 60.9Q19.4 61.6 19.1 62.2 M35.6 61.1Q36.4 61.1 37.3 61.1 M29.7 55Q30.6 55.1 31.4 54.8 M40 59.5Q40.9 59.3 41.9 59.2 M20.2 46.2Q19.9 45.7 19.8 45.1 M26.5 50.8Q26.8 50.5 26.9 50.1 M38.7 53.8Q39.5 54 40.1 54.4 M13.3 48.1Q12.6 47.7 12.1 47.1 M11.9 51Q11.2 50.6 10.5 50.4 M19.2 48.1Q18.6 48 18.1 47.6 M18.7 60Q18.4 60.6 18 61.2 M10.3 58.4Q9.4 57.9 8.4 57.9 M38.7 57.4Q39.4 57.8 40.2 58 M40.3 52.7Q41.1 52.5 42 52.7 M20.7 42.9Q20.4 42 20.2 41" stroke="#ffd27a" stroke-width="0.11" opacity="0.13"/>
                <path d="M27.4 50.1Q27.9 49.7 28.4 49.3 M35.7 64.4Q36.2 64.7 36.2 65.2 M11.2 52.9Q10.5 52.7 9.8 52.3 M30.7 55.2Q31.7 55.2 32.6 55.5 M36.4 45.9Q36.9 45.6 37.5 45.8 M29.2 52.1Q29.7 51.7 29.8 51 M22.8 59.9Q22.5 60.7 22.5 61.6 M18.6 60.9Q17.9 61.3 17.2 61.8 M25.9 61.5Q26.1 61.9 26.3 62.3 M19.3 57.9Q18.6 58.3 17.8 58.4 M18.5 52.2Q17.8 51.9 17.4 51.4 M35.3 58.9Q36.2 58.9 37.1 59.2 M12.8 61.4Q12.2 61.7 11.8 62.2 M29.4 44.9Q30 44.3 30.8 43.8 M15.9 63.9Q15.3 64.6 14.6 65.2 M39.8 59.9Q40.4 59.8 41 59.9" stroke="#e88d29" stroke-width="0.08" opacity="0.09"/>
                </g>
                                    <rect x="-1" y="32" width="47" height="40" filter="url(#mpct-grain)" opacity=".18"/>
                                    <rect x="-1" y="32" width="47" height="40" filter="url(#mpct-grainL)" opacity=".16"/>
                                </g>
                                <g fill="none" stroke-linecap="round">
                <path d="M12.8 65.1Q12.5 65.1 12.4 65.4 M10.7 63.9Q10.6 64.2 10.7 64.4 M8.9 61.8Q8.6 62 8.3 61.9 M38.8 62.2Q39.1 62.2 39.3 62.2 M34.2 64Q34.3 64.3 34.2 64.5 M34.2 64Q34.2 64.4 34.5 64.5 M32.6 63.8Q32.8 64.1 33 64.3 M28.7 64.2Q28.9 64.2 28.9 64.6 M25.9 64.4Q25.8 64.7 25.6 64.9 M25.9 64.4Q26 64.7 25.9 64.8 M23.4 64.2Q23.3 64.5 23.2 64.7 M22.2 64Q22.4 64.3 22.3 64.6 M21.8 64Q21.9 64.3 21.8 64.7 M20.6 63.8Q20.6 64 20.6 64.2 M14.9 64.9Q15 65.2 14.8 65.2 M13.5 65.1Q13.7 65.4 13.7 65.7" stroke="#fbdab3" stroke-width="0.07" opacity="0.78"/>
                <path d="M12.8 65.1Q12.5 65.3 12.2 65.4 M11.7 64.6Q11.4 64.8 11.2 65 M10.3 63.6Q10 64 9.8 64.4 M10.1 63.5Q9.9 63.9 9.7 64.3 M9 61.9Q8.7 61.8 8.3 61.7 M37.9 63.4Q38.2 63.8 38.5 64.2 M36.8 64.2Q37 64.7 37.1 65.2 M34.2 64Q34.5 64.3 34.8 64.6 M33.1 63.8Q33.4 64.1 33.7 64.4 M32.6 63.8Q32.9 64.2 33.1 64.6 M30.1 64.2Q30.4 64.4 30.8 64.7 M30.1 64.2Q29.8 64.6 29.6 65.1 M27 64.4Q26.8 64.8 26.7 65.2 M21 63.9Q20.7 64.2 20.3 64.5 M19.8 63.7Q20 64 20.3 64.3 M15.7 64.9Q15.4 65.2 15.2 65.5 M15.1 64.9Q15.3 65.4 15.5 65.9 M14.7 64.9Q14.6 65.3 14.5 65.8 M13.5 65.1Q13.5 65.6 13.6 66.2" stroke="#fbdab3" stroke-width="0.08" opacity="0.32"/>
                <path d="M12.8 65.1Q12.6 65.4 12.7 65.7 M10.9 64.1Q10.8 64.4 10.5 64.4 M10.1 63.5Q9.9 63.5 9.7 63.7 M9.7 63.1Q9.3 63.1 9.2 63.4 M9.6 62.9Q9.3 62.9 9 63.1 M9.3 62.6Q9 62.7 8.8 62.9 M38.9 62Q39.3 62.1 39.4 62.4 M38 63.3Q38.3 63.3 38.4 63.5 M37.3 63.8Q37.5 64 37.7 64.2 M34.8 64.2Q34.6 64.3 34.4 64.5 M34.4 64.1Q34.3 64.3 34.5 64.5 M31.6 63.9Q31.8 64.1 31.7 64.3 M31.4 63.9Q31.4 64.2 31.4 64.4 M30.3 64.2Q30.3 64.5 30.3 64.8 M29.9 64.2Q29.8 64.5 29.6 64.6 M20.4 63.8Q20.4 64 20.2 64.1 M17.8 63.9Q18 64.1 17.9 64.4 M16.8 64.6Q16.8 64.9 17 65 M13.1 65.1Q13.1 65.4 13 65.6" stroke="#f8d5aa" stroke-width="0.09" opacity="0.45"/>
                <path d="M12.8 65.1Q12.8 65.5 12.5 65.7 M11.2 64.3Q11.2 64.5 11 64.6 M9.7 63.1Q9.4 63.3 9.1 63.4 M8.9 61.8Q8.6 61.9 8.5 62.1 M38.4 62.8Q38.7 63.1 38.6 63.4 M38.3 63Q38.3 63.2 38.6 63.4 M34.7 64.1Q34.6 64.4 34.6 64.7 M30.6 64.1Q30.7 64.3 30.6 64.5 M27.9 64.4Q28.2 64.5 28.1 64.9 M27.5 64.5Q27.5 64.8 27.3 64.9 M26.7 64.4Q27 64.5 27 64.8 M25.7 64.4Q25.7 64.8 26 65 M25.4 64.4Q25.5 64.6 25.5 64.9 M24.5 64.3Q24.4 64.5 24.4 64.8 M21.4 64Q21.3 64.3 21.5 64.4 M20 63.7Q19.9 63.9 20.1 64.1 M17 64.5Q17.3 64.4 17.5 64.7 M16.3 64.8Q16.2 65.1 16.4 65.3 M14.7 64.9Q14.5 65.2 14.6 65.5 M14.5 65Q14.5 65.3 14.2 65.5 M13.9 65Q14.1 65.2 14 65.5 M13.1 65.1Q13.3 65.3 13.3 65.6" stroke="#f8d5aa" stroke-width="0.11" opacity="0.45"/>
                <path d="M12.6 65Q12.4 65.3 12.6 65.6 M11.9 64.7Q12 65 11.7 65.3 M11.7 64.6Q11.4 64.7 11.2 65 M10.9 64.1Q10.6 64 10.4 64.2 M9.6 62.9Q9.3 62.8 8.9 62.9 M38.4 62.8Q38.4 63 38.6 63.2 M37.9 63.4Q38.1 63.6 38.3 63.8 M37.6 63.6Q37.8 63.8 38 63.8 M36.5 64.4Q36.5 64.8 36.8 64.9 M36 64.4Q35.9 64.7 36.1 64.9 M33.5 63.9Q33.7 64.1 33.8 64.4 M29.9 64.2Q30 64.4 30 64.6 M28.5 64.3Q28.5 64.5 28.6 64.7 M27.9 64.4Q28 64.8 27.7 65 M26.5 64.4Q26.4 64.7 26.3 64.9 M23.4 64.2Q23.1 64.4 23.1 64.8 M21.2 64Q21 64.1 21 64.4 M20.6 63.8Q20.5 64 20.4 64.1 M20.4 63.8Q20.2 63.9 20.2 64.1 M18.2 63.8Q18 64.1 18.3 64.4 M13.5 65.1Q13.4 65.2 13.4 65.5 M13.3 65.1Q13.2 65.3 13.3 65.5" stroke="#fbdab3" stroke-width="0.11" opacity="0.78"/>
                <path d="M12.6 65Q12.3 65.1 12.2 65.4 M10 63.3Q10 63.6 9.9 63.9 M9 62.1Q8.8 62 8.6 62.3 M38.2 63.1Q38.4 63.3 38.6 63.2 M38.2 63.1Q38.5 63.2 38.6 63.5 M36 64.4Q35.8 64.6 35.6 64.8 M35.6 64.4Q35.4 64.6 35.1 64.8 M33.1 63.8Q33 64 32.9 64.3 M32 63.9Q32 64.2 32 64.5 M31 64Q31.3 64 31.4 64.4 M30.6 64.1Q30.7 64.3 30.9 64.4 M28.3 64.3Q28.3 64.6 28.3 64.8 M28.1 64.4Q27.9 64.7 28.1 65 M26.5 64.4Q26.3 64.5 26.4 64.7 M24.5 64.3Q24.4 64.5 24.3 64.7 M20.8 63.9Q21 64 20.9 64.3 M17.1 64.4Q17.3 64.6 17.4 64.9 M16.4 64.7Q16.6 65 16.6 65.2 M16.3 64.8Q16.4 65 16.4 65.3 M16.1 64.8Q16.3 65.1 16.1 65.4 M15.5 64.9Q15.7 65.1 15.6 65.5 M15.3 64.9Q15 65 15 65.4" stroke="#f8d5aa" stroke-width="0.07" opacity="0.62"/>
                <path d="M12.6 65Q12.6 65.3 12.6 65.6 M12.4 65Q12.5 65.2 12.4 65.5 M10.4 63.7Q10.4 63.9 10.3 64.1 M9.6 62.9Q9.4 63.2 9.3 63.4 M36.9 64.1Q37.1 64.3 37.2 64.5 M33.7 63.9Q33.8 64.2 33.8 64.5 M31.4 63.9Q31.7 64 31.8 64.3 M30.1 64.2Q29.9 64.5 29.9 64.8 M29.1 64.2Q29 64.5 29.3 64.6 M26.5 64.4Q26.8 64.5 26.8 64.8 M24.5 64.3Q24.6 64.7 24.5 64.9 M19 63.6Q18.9 63.9 18.7 64.2 M18.2 63.8Q18 64.1 18.1 64.4 M17.8 63.9Q18 64 18.1 64.3 M17.6 64Q17.8 64 17.9 64.3 M15.7 64.9Q15.8 65 15.8 65.3 M15.1 64.9Q15.1 65.1 15.2 65.3 M14.5 65Q14.4 65.2 14.5 65.5 M12.9 65.1Q12.7 65.1 12.7 65.4" stroke="#f2c794" stroke-width="0.11" opacity="0.62"/>
                <path d="M12.4 65Q12.1 65.1 12.1 65.3 M11.2 64.3Q11.1 64.4 11 64.6 M10.7 63.9Q10.7 64.2 10.5 64.2 M9.4 62.8Q9.5 63.1 9.2 63.2 M38.7 62.3Q39 62.2 39.2 62.5 M37.8 63.5Q37.9 63.8 38.2 63.8 M35 64.2Q35 64.4 34.9 64.6 M35 64.2Q34.7 64.4 34.8 64.8 M33.3 63.9Q33.3 64.1 33.1 64.3 M28.9 64.2Q28.6 64.3 28.8 64.6 M28.7 64.2Q28.6 64.5 28.8 64.7 M22.8 64.1Q22.7 64.4 22.8 64.7 M22.4 64.1Q22.3 64.4 22.6 64.4 M21.6 64Q21.3 64.1 21.4 64.4 M20.2 63.7Q20.1 64.1 19.9 64.1 M18.8 63.6Q19 63.9 19 64.2 M18 63.9Q18 64.1 18.1 64.4 M13.7 65.1Q13.5 65.2 13.5 65.6 M13.7 65.1Q13.8 65.2 13.9 65.4" stroke="#f2c794" stroke-width="0.11" opacity="0.45"/>
                <path d="M12.4 65Q12.2 65.1 12.2 65.4 M11.9 64.7Q11.8 64.9 11.6 65 M11.6 64.5Q11.5 64.8 11.7 65.1 M10.1 63.5Q9.9 63.7 10 64 M9.7 63.1Q9.4 63.3 9.3 63.6 M9.4 62.8Q9.2 63.1 8.9 63.1 M39.1 61.8Q39.2 61.6 39.5 61.8 M38.3 63Q38.5 63.3 38.8 63.4 M35.8 64.4Q35.7 64.7 35.5 64.9 M34.4 64.1Q34.4 64.3 34.2 64.5 M32.8 63.8Q32.8 64.1 32.6 64.3 M32.2 63.9Q32 64.1 32.1 64.5 M30.6 64.1Q30.9 64.4 30.7 64.8 M29.9 64.2Q29.9 64.5 29.9 64.8 M28.9 64.2Q28.7 64.5 29 64.6 M27 64.4Q26.9 64.7 26.9 65 M25.4 64.4Q25.2 64.7 25.4 64.9 M19.6 63.7Q19.6 64 19.6 64.2 M17.4 64.2Q17.6 64.4 17.5 64.6 M14.1 65Q14.3 65.3 14.5 65.5" stroke="#fbdab3" stroke-width="0.11" opacity="0.45"/>
                <path d="M12.2 64.9Q12 64.9 12 65.2 M11.6 64.5Q11.6 64.7 11.5 64.9 M10.4 63.7Q10.3 64 10 64.1 M10.3 63.6Q10 63.7 9.9 64 M37.8 63.5Q37.9 63.7 37.8 63.9 M37.4 63.7Q37.6 64 37.9 64.1 M31.6 63.9Q31.7 64.1 31.6 64.3 M30.3 64.2Q30.6 64.4 30.7 64.7 M28.9 64.2Q29 64.4 29.1 64.6 M26.3 64.4Q26.3 64.8 26.1 65 M23.8 64.3Q23.7 64.5 23.7 64.7 M22.6 64.1Q22.7 64.5 22.5 64.8 M22.4 64.1Q22.4 64.3 22.5 64.5 M18.4 63.7Q18.5 64 18.2 64.2 M18.2 63.8Q18.4 64 18.5 64.3 M17.6 64Q17.4 64.3 17.7 64.6 M17.1 64.4Q17.4 64.5 17.3 64.7 M17 64.5Q17 64.7 17 64.9 M15.7 64.9Q15.6 65.2 15.9 65.3 M14.7 64.9Q14.8 65.1 14.9 65.2 M13.9 65Q13.9 65.3 14 65.5" stroke="#f8d5aa" stroke-width="0.11" opacity="0.62"/>
                <path d="M12.2 64.9Q12.1 65.1 12 65.4 M11.7 64.6Q11.4 64.6 11.3 64.9 M10.6 63.8Q10.4 64.1 10.4 64.4 M36.2 64.5Q36.2 64.7 36.4 64.9 M35.8 64.4Q35.7 64.7 35.9 64.9 M33.7 63.9Q33.8 64.1 33.8 64.3 M31 64Q30.8 64.1 31 64.4 M29.7 64.2Q29.8 64.5 29.5 64.7 M28.3 64.3Q28.6 64.4 28.6 64.8 M27.5 64.5Q27.4 64.7 27.3 65 M21 63.9Q20.8 64 20.7 64.3 M19.8 63.7Q19.8 64.1 20.1 64.2 M19.6 63.7Q19.3 63.9 19.4 64.2 M17 64.5Q17 64.8 17.3 65.1 M15.3 64.9Q15.3 65.2 15.4 65.4 M13.5 65.1Q13.8 65.3 13.7 65.7" stroke="#fbdab3" stroke-width="0.09" opacity="0.62"/>
                <path d="M12.2 64.9Q12.5 65 12.3 65.3 M11.6 64.5Q11.5 64.7 11.4 64.9 M36.2 64.5Q36.3 64.7 36.1 64.9 M33.1 63.8Q33.1 64.1 33.2 64.2 M32.4 63.9Q32.2 63.9 32.3 64.3 M31 64Q30.9 64.3 30.8 64.5 M30.4 64.2Q30.4 64.4 30.6 64.6 M19 63.6Q19 63.9 18.8 64 M18.6 63.6Q18.6 63.9 18.8 64 M15.9 64.9Q15.8 65.2 15.8 65.5 M15.1 64.9Q15.3 65 15.3 65.3 M12.9 65.1Q12.7 65.2 12.6 65.5" stroke="#fbdab3" stroke-width="0.09" opacity="0.45"/>
                <path d="M12.1 64.8Q12 65.1 11.8 65.3 M9.8 63.2Q9.7 63.5 9.7 63.7 M35.2 64.3Q35.5 64.4 35.4 64.8 M33.8 64Q33.8 64.2 33.8 64.4 M26.7 64.4Q26.9 64.6 26.9 64.8 M24.1 64.3Q24.3 64.6 24.1 64.8 M22.8 64.1Q22.6 64.4 22.3 64.6 M18.6 63.6Q18.7 63.9 19 64.1 M18.4 63.7Q18.2 64 18.5 64.3 M16.1 64.8Q16.3 65.1 16.3 65.4" stroke="#f2c794" stroke-width="0.07" opacity="0.78"/>
                <path d="M12.1 64.8Q11.8 65.1 11.6 65.3 M10.4 63.7Q10.1 64 9.8 64.3 M10.4 63.7Q10.4 64.3 10.4 64.8 M39.1 61.8Q39.4 62.1 39.7 62.4 M38.6 62.5Q39 62.6 39.4 62.8 M38.5 62.7Q39 62.8 39.4 63 M37.1 64Q37.4 64.2 37.8 64.4 M36.8 64.2Q36.7 64.7 36.6 65.2 M36.8 64.2Q37.2 64.4 37.6 64.6 M36.4 64.4Q36.3 64.9 36.3 65.3 M33.7 63.9Q33.4 64.2 33.1 64.5 M33.3 63.9Q33.2 64.3 33 64.7 M33.1 63.8Q32.9 64.2 32.8 64.5 M31.4 63.9Q31.5 64.5 31.6 65 M30.4 64.2Q30.8 64.4 31.2 64.6 M29.5 64.1Q29.4 64.7 29.4 65.2 M29.3 64.1Q29.1 64.5 29 64.8 M28.5 64.3Q28.6 64.8 28.7 65.2 M23.8 64.3Q24.1 64.6 24.4 64.8 M23.6 64.3Q23.6 64.7 23.6 65 M20.2 63.7Q20 64 19.8 64.3 M18.8 63.6Q18.9 64.1 19 64.6 M18 63.9Q18.2 64.2 18.4 64.6 M16.1 64.8Q16.1 65.4 16.1 65.9 M15.5 64.9Q15.3 65.2 15 65.4 M15.1 64.9Q15.2 65.4 15.4 66" stroke="#f2c794" stroke-width="0.08" opacity="0.32"/>
                <path d="M12.1 64.8Q12.1 65 11.9 65.2 M11.1 64.2Q10.7 64.2 10.6 64.5 M9.3 62.6Q9.1 62.8 8.8 62.9 M9.2 62.4Q9.1 62.6 8.9 62.8 M9.2 62.4Q9.1 62.8 8.8 62.8 M9.1 62.3Q9 62.5 8.9 62.8 M38.9 62Q39.3 62.1 39.2 62.4 M38 63.3Q38.3 63.1 38.6 63.4 M36.9 64.1Q37.1 64.5 37.4 64.6 M35.6 64.4Q35.5 64.7 35.2 64.8 M34 64Q34 64.2 34 64.5 M28.3 64.3Q28.5 64.5 28.4 64.8 M27.3 64.5Q27.1 64.5 27.1 64.8 M25.7 64.4Q25.8 64.7 25.6 64.9 M25.7 64.4Q25.5 64.7 25.7 65 M25.5 64.4Q25.8 64.6 25.9 65 M25.2 64.4Q25 64.5 24.9 64.7 M24.7 64.3Q24.5 64.6 24.7 64.8 M24.3 64.3Q24.3 64.5 24.3 64.7 M23.2 64.2Q23.2 64.5 23 64.7 M21.8 64Q21.5 64.2 21.5 64.5 M20.8 63.9Q20.8 64.2 21 64.5 M20 63.7Q19.9 64 19.7 64.2 M20 63.7Q20 64 19.8 64 M18.6 63.6Q18.7 63.8 18.7 64 M17.8 63.9Q18 64.2 17.8 64.4 M16.8 64.6Q17 64.8 16.8 65 M13.3 65.1Q13.4 65.3 13.5 65.6" stroke="#f8d5aa" stroke-width="0.09" opacity="0.62"/>
                <path d="M12.1 64.8Q11.8 64.7 11.6 65.1 M11.7 64.6Q11.6 64.8 11.5 65 M36.6 64.3Q36.8 64.5 37 64.6 M36.6 64.3Q36.9 64.4 37.2 64.5 M36.4 64.4Q36.2 64.6 36.1 64.9 M35.8 64.4Q35.6 64.7 35.8 65 M33.1 63.8Q33 64.1 32.9 64.4 M29.5 64.1Q29.5 64.4 29.5 64.7 M29.1 64.2Q29.3 64.3 29.4 64.5 M27 64.4Q27.2 64.5 27 64.8 M25.9 64.4Q26 64.8 26.2 65 M25.4 64.4Q25.4 64.6 25.4 64.8 M24.1 64.3Q23.9 64.6 23.9 64.9 M22.6 64.1Q22.4 64.3 22.5 64.6 M21 63.9Q21.1 64.1 21.1 64.3 M18.8 63.6Q19 63.9 18.7 64.1 M17.1 64.4Q17.1 64.7 17.4 64.9 M15.5 64.9Q15.3 65.1 15.2 65.4 M14.1 65Q14.1 65.3 14.2 65.6" stroke="#f2c794" stroke-width="0.09" opacity="0.45"/>
                <path d="M11.9 64.7Q11.7 64.8 11.6 65.1 M39.1 61.8Q39.4 62 39.4 62.3 M37.8 63.5Q38.1 63.5 38.2 63.9 M37.3 63.8Q37.5 64 37.6 64.4 M36.9 64.1Q37.2 64.1 37.4 64.3 M36.8 64.2Q36.8 64.5 36.8 64.7 M36.4 64.4Q36.3 64.8 36.1 65.1 M34 64Q34 64.3 33.8 64.5 M33.5 63.9Q33.4 64.2 33.2 64.4 M32.2 63.9Q32.4 64.1 32.3 64.4 M32 63.9Q31.9 64.1 31.9 64.3 M31.8 63.9Q31.7 64.1 31.8 64.4 M31.4 63.9Q31.6 64.2 31.7 64.5 M30.8 64Q30.9 64.2 30.9 64.4 M28.5 64.3Q28.6 64.5 28.6 64.8 M27.7 64.5Q27.6 64.7 27.8 64.8 M27.5 64.5Q27.5 64.8 27.6 65 M25.2 64.4Q25.1 64.6 25.3 64.7 M24 64.3Q23.8 64.5 23.6 64.8 M23.6 64.3Q23.7 64.5 23.6 64.8 M23.2 64.2Q23 64.4 22.9 64.7 M21.6 64Q21.7 64.2 21.7 64.4 M20.4 63.8Q20.6 64 20.5 64.4 M18 63.9Q18.1 64.2 17.9 64.3" stroke="#f2c794" stroke-width="0.09" opacity="0.62"/>
                <path d="M11.4 64.4Q11.5 64.7 11.2 65 M9 62.1Q9 62.4 8.7 62.6 M38.8 62.2Q39.1 62.2 39.3 62.2 M38.6 62.5Q38.9 62.5 39.1 62.6 M38.5 62.7Q38.6 63 39 63.1 M38.5 62.7Q38.8 62.8 39.1 62.9 M37.9 63.4Q38.1 63.3 38.3 63.6 M37.1 64Q37.3 64.1 37.5 64.4 M35.6 64.4Q35.7 64.7 35.4 64.9 M34.8 64.2Q34.6 64.3 34.7 64.6 M34.8 64.2Q34.8 64.5 34.6 64.7 M34.7 64.1Q34.5 64.4 34.3 64.5 M33.3 63.9Q33.3 64.1 33.3 64.3 M32.2 63.9Q32.3 64.1 32.2 64.3 M30.4 64.2Q30.6 64.4 30.8 64.5 M29.3 64.1Q29.2 64.4 29.1 64.6 M27.3 64.5Q27.1 64.5 26.9 64.9 M24.3 64.3Q24.4 64.6 24.3 65 M22 64Q22.3 64.2 22.2 64.6 M21.2 64Q21 64 20.9 64.3 M18 63.9Q18.2 64 18.3 64.2 M17.4 64.2Q17.5 64.4 17.5 64.6 M17.3 64.3Q17.5 64.4 17.5 64.7 M13.3 65.1Q13.5 65.3 13.4 65.5" stroke="#f2c794" stroke-width="0.09" opacity="0.78"/>
                <path d="M11.4 64.4Q11.1 64.6 11.2 64.9 M11.1 64.2Q11.1 64.4 11 64.7 M10.1 63.5Q10 63.7 9.9 63.9 M9.8 63.2Q9.6 63.5 9.6 63.7 M38.5 62.7Q38.4 62.9 38.7 63.1 M37.6 63.6Q37.7 63.8 37.6 64 M36.8 64.2Q36.9 64.5 37.1 64.7 M35.4 64.3Q35.2 64.6 34.9 64.7 M35 64.2Q35 64.4 35.1 64.6 M33.8 64Q33.7 64.3 33.8 64.5 M31.6 63.9Q31.8 64.2 31.6 64.4 M28.1 64.4Q28.1 64.7 28.1 64.9 M27.3 64.5Q27.1 64.7 27.3 64.9 M27 64.4Q26.9 64.8 27 65.1 M26.3 64.4Q26.2 64.7 26.1 64.9 M25 64.4Q25.2 64.6 25 64.9 M24.3 64.3Q24.3 64.6 24.5 64.7 M19.8 63.7Q19.5 63.9 19.5 64.2 M19.2 63.6Q18.9 63.8 19 64.2 M18.8 63.6Q18.7 63.8 18.7 64.1 M14.7 64.9Q14.8 65.3 14.6 65.5 M14.3 65Q14.4 65.3 14.6 65.5 M14.1 65Q13.9 65.2 14 65.6 M13.9 65Q13.9 65.3 14 65.6" stroke="#fbdab3" stroke-width="0.11" opacity="0.62"/>
                <path d="M11.4 64.4Q11.1 64.6 10.8 64.6 M10.6 63.8Q10.3 64.1 10 64.2 M10 63.3Q9.8 63.7 9.5 63.6 M9.8 63.2Q9.6 63.4 9.4 63.3 M36.5 64.4Q36.4 64.7 36.6 64.9 M34.2 64Q34.2 64.3 33.9 64.4 M33.7 63.9Q33.4 63.9 33.4 64.3 M32 63.9Q32.1 64.2 32.2 64.5 M25 64.4Q24.9 64.6 24.9 64.8 M24.1 64.3Q24.3 64.6 24.3 64.9 M23.8 64.3Q23.9 64.5 24 64.8 M23.6 64.3Q23.5 64.6 23.7 64.6 M22.2 64Q22.2 64.3 22.1 64.6" stroke="#f2c794" stroke-width="0.11" opacity="0.78"/>
                <path d="M11.2 64.3Q11.3 64.5 11 64.7 M10.7 63.9Q10.6 64.2 10.4 64.2 M9.2 62.4Q9 62.3 8.8 62.5 M9 62.1Q8.9 62.3 8.7 62.6 M38.7 62.3Q38.9 62.5 39.1 62.4 M38.3 63Q38.5 63.1 38.7 63.3 M37.6 63.6Q37.7 63.8 37.9 63.9 M32.8 63.8Q32.7 64 32.7 64.3 M32.4 63.9Q32.4 64.2 32.4 64.5 M29.7 64.2Q29.5 64.2 29.3 64.5 M29.3 64.1Q29 64.3 29 64.6 M29.1 64.2Q29.3 64.3 29.3 64.6 M28.5 64.3Q28.7 64.3 28.8 64.6 M27.1 64.5Q26.9 64.6 26.8 64.9 M27.1 64.5Q27.1 64.6 27 64.8 M26.7 64.4Q26.9 64.5 26.8 64.8 M26.3 64.4Q26.3 64.7 26.5 64.8 M25.5 64.4Q25.4 64.8 25.6 65 M24 64.3Q23.8 64.5 23.9 64.8 M21.8 64Q21.6 64.2 21.5 64.4 M21.4 64Q21.1 64 21.2 64.3 M21.2 64Q21.2 64.2 21 64.5 M19.8 63.7Q19.9 63.9 20 64.1 M17.4 64.2Q17.7 64.3 17.9 64.6 M16.8 64.6Q17.1 64.7 17.3 64.9" stroke="#f8d5aa" stroke-width="0.07" opacity="0.78"/>
                <path d="M11.1 64.2Q10.9 64.3 10.7 64.5 M9.3 62.6Q9 62.6 8.7 62.6 M9 61.9Q8.6 62 8.7 62.2 M38.9 62Q39.2 61.9 39.4 62.1 M38.2 63.1Q38.4 63.4 38.7 63.4 M37.4 63.7Q37.6 64 37.6 64.2 M33.5 63.9Q33.3 64.1 33.1 64.2 M32.8 63.8Q32.6 64 32.5 64.3 M32.6 63.8Q32.4 64 32.6 64.3 M31.2 63.9Q31.3 64.2 31.1 64.5 M30.8 64Q30.9 64.2 30.8 64.4 M29.3 64.1Q29.3 64.4 29.6 64.6 M26.1 64.4Q26 64.7 26 65 M24.7 64.3Q24.7 64.6 24.8 64.7 M20.6 63.8Q20.4 64 20.3 64.3 M19.4 63.7Q19.4 63.9 19.4 64.1 M19.2 63.6Q19.3 63.9 19.3 64.1 M18.4 63.7Q18.6 63.8 18.8 64 M17.3 64.3Q17.5 64.5 17.7 64.6 M16.4 64.7Q16.6 65 16.4 65.2 M14.9 64.9Q14.7 65.1 14.8 65.4 M14.9 64.9Q15 65.2 15.2 65.5" stroke="#f8d5aa" stroke-width="0.09" opacity="0.78"/>
                <path d="M10.9 64.1Q10.7 64.2 10.6 64.2 M9.1 62.3Q8.8 62.3 8.5 62.2 M33.3 63.9Q33.3 64.1 33.3 64.3 M32.6 63.8Q32.8 64.1 32.8 64.4 M31.2 63.9Q31.5 64.1 31.3 64.4 M30.4 64.2Q30.5 64.4 30.4 64.6 M26.1 64.4Q26.1 64.6 26.1 64.8 M23.6 64.3Q23.5 64.6 23.3 64.8 M23 64.2Q23.2 64.4 23.2 64.7 M22 64Q22.1 64.2 22.1 64.4 M21.4 64Q21.3 64.4 21.5 64.6 M20.8 63.9Q20.6 64 20.7 64.2 M19.4 63.7Q19.2 63.9 19.1 64.2 M19.2 63.6Q19.1 63.9 19.3 64.1 M17.3 64.3Q17.4 64.4 17.6 64.5 M16.6 64.7Q16.5 64.9 16.7 65.2 M15.1 64.9Q15.2 65.2 15.3 65.4 M12.9 65.1Q12.7 65.3 12.8 65.7" stroke="#fbdab3" stroke-width="0.09" opacity="0.78"/>
                <path d="M10.6 63.8Q10.4 64.1 10.2 64.1 M10.3 63.6Q10.1 63.8 10 64.1 M9.1 62.3Q8.9 62.4 8.7 62.6 M9 61.9Q8.7 62 8.5 61.8 M38.6 62.5Q38.7 62.7 38.9 62.8 M37.1 64Q37.1 64.3 37.2 64.6 M31.2 63.9Q31.3 64.3 31.5 64.3 M30.1 64.2Q30 64.4 29.9 64.5 M28.1 64.4Q28 64.6 28 64.8 M23.4 64.2Q23.3 64.5 23.1 64.6 M23.2 64.2Q23.2 64.5 23.4 64.7 M23 64.2Q23.1 64.5 23.2 64.8 M22.6 64.1Q22.7 64.4 22.5 64.5 M22.4 64.1Q22.1 64.1 22.1 64.5 M21 63.9Q20.9 64 20.8 64.2 M15.9 64.9Q15.9 65.2 15.7 65.3 M13.1 65.1Q13.3 65.3 13.4 65.6" stroke="#fbdab3" stroke-width="0.07" opacity="0.62"/>
                <path d="M10.4 63.7Q10.1 63.8 9.9 64 M37.1 64Q37.3 64.2 37.5 64.3 M35.4 64.3Q35.4 64.7 35.6 64.8 M35.4 64.3Q35.4 64.5 35.3 64.7 M35.2 64.3Q35 64.5 34.8 64.6 M34.4 64.1Q34.3 64.2 34.1 64.4 M29.7 64.2Q29.7 64.5 29.7 64.8 M24.7 64.3Q24.7 64.6 24.7 64.8 M20.2 63.7Q20.1 64.1 19.8 64.2 M19.6 63.7Q19.6 64 19.4 64.2 M19 63.6Q18.9 63.9 18.7 63.9 M16.6 64.7Q16.7 64.9 16.9 65.1 M16.3 64.8Q16.2 65.1 16.4 65.2 M16.1 64.8Q16.2 65.1 16.1 65.3 M15.5 64.9Q15.6 65.2 15.4 65.3" stroke="#f2c794" stroke-width="0.07" opacity="0.45"/>
                <path d="M10.3 63.6Q10.1 63.9 9.7 64 M38.6 62.5Q38.6 62.8 38.9 63 M38.4 62.8Q38.7 62.9 38.7 63.2 M36.2 64.5Q36.4 64.6 36.4 64.9 M25.5 64.4Q25.7 64.8 25.5 65 M22.8 64.1Q22.7 64.4 22.8 64.6 M22.2 64Q22.2 64.4 22.2 64.7 M21.6 64Q21.6 64.2 21.5 64.4 M16.6 64.7Q16.6 65 16.6 65.2" stroke="#f8d5aa" stroke-width="0.07" opacity="0.45"/>
                <path d="M10 63.3Q9.8 63.6 9.8 63.9 M9 61.9Q8.7 62.1 8.5 62.2 M38.8 62.2Q39 62 39.3 62.2 M36.5 64.4Q36.6 64.7 36.4 64.8 M36 64.4Q36.1 64.6 36.2 64.8 M35.2 64.3Q35.3 64.5 35.3 64.8 M34 64Q34 64.3 33.9 64.7 M32.4 63.9Q32.6 63.9 32.6 64.2 M31.8 63.9Q31.8 64.2 31.6 64.3 M30.3 64.2Q30.3 64.5 30.5 64.6 M28.7 64.2Q28.5 64.5 28.7 64.7 M27.1 64.5Q27.1 64.7 27.2 64.8 M24 64.3Q23.9 64.7 23.6 64.8 M22 64Q22.1 64.3 21.8 64.5 M20.2 63.7Q20.1 64.1 20.3 64.3 M17.6 64Q17.7 64.2 17.7 64.4 M16.4 64.7Q16.6 64.9 16.5 65.1 M15.3 64.9Q15.3 65.2 15.5 65.3 M14.5 65Q14.5 65.3 14.4 65.6" stroke="#f8d5aa" stroke-width="0.11" opacity="0.78"/>
                <path d="M9.7 63.1Q9.2 63.3 8.7 63.5 M38.6 62.5Q38.8 62.9 39 63.3 M37.8 63.5Q37.6 63.9 37.4 64.3 M37.3 63.8Q37.6 64.1 37.9 64.4 M36.5 64.4Q36.3 64.9 36.1 65.4 M33.1 63.8Q32.8 64.3 32.6 64.7 M32.6 63.8Q32.8 64.4 32.9 64.9 M29.7 64.2Q29.4 64.4 29 64.6 M27.1 64.5Q27.4 64.9 27.6 65.4 M27.1 64.5Q26.8 64.8 26.5 65.2 M26.5 64.4Q26.3 64.7 26 65 M25.7 64.4Q25.7 64.8 25.6 65.3 M24.7 64.3Q24.6 64.8 24.4 65.2 M24.5 64.3Q24.4 64.9 24.3 65.4 M22.8 64.1Q22.8 64.5 22.8 64.9 M21.4 64Q21.1 64.2 20.9 64.5 M20.8 63.9Q20.9 64.4 21 64.9 M18.4 63.7Q18.3 64.2 18.2 64.6 M17.6 64Q17.7 64.5 17.7 65 M16.8 64.6Q16.8 65.1 16.8 65.5 M16.4 64.7Q16.4 65.2 16.3 65.6 M15.3 64.9Q15.5 65.2 15.8 65.5 M13.1 65.1Q12.9 65.4 12.6 65.8" stroke="#f8d5aa" stroke-width="0.08" opacity="0.32"/>
                <path d="M9.4 62.8Q9.2 62.7 9.1 63 M39.1 61.8Q39.4 61.8 39.5 62.1 M38.7 62.3Q39 62.5 39 62.7 M37.9 63.4Q37.8 63.6 38 63.9 M37.4 63.7Q37.6 63.8 37.7 64 M36.8 64.2Q37.1 64.5 37.4 64.4 M36.6 64.3Q36.8 64.5 36.9 64.7 M36.4 64.4Q36.2 64.7 36.2 64.9 M34.7 64.1Q34.6 64.3 34.4 64.4 M30.8 64Q30.9 64.2 30.9 64.4 M29.5 64.1Q29.5 64.5 29.3 64.7 M27.9 64.4Q28.2 64.6 28.3 65 M27.7 64.5Q27.8 64.7 27.9 64.9 M26.1 64.4Q26.1 64.6 26.2 64.8 M25.2 64.4Q25.1 64.6 24.9 64.8 M25 64.4Q24.9 64.6 24.9 64.9" stroke="#f2c794" stroke-width="0.07" opacity="0.62"/>
                <path d="M8.9 61.8Q8.7 61.6 8.4 61.8 M38 63.3Q38.3 63.5 38.4 63.8 M37.3 63.8Q37.2 64.1 37.4 64.4 M33.8 64Q33.6 64.2 33.8 64.4 M31.8 63.9Q31.9 64.1 32 64.3 M30.1 64.2Q30.1 64.5 30.3 64.6 M29.5 64.1Q29.7 64.4 29.5 64.6 M27.7 64.5Q27.7 64.8 27.5 64.8 M23.8 64.3Q23.6 64.5 23.8 64.7 M23 64.2Q22.9 64.5 22.6 64.6 M19.4 63.7Q19.3 63.9 19.4 64 M15.9 64.9Q15.7 65 15.7 65.2 M15.7 64.9Q15.8 65.2 15.6 65.3 M14.3 65Q14.2 65.2 14.1 65.5 M14.3 65Q14.2 65.2 14.2 65.5 M13.7 65.1Q13.9 65.3 13.8 65.6" stroke="#fbdab3" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.8 61.6Q8.6 61.7 8.6 61.9 M8.1 57.3Q7.9 57.5 7.6 57.4 M8.1 57.1Q7.8 57.3 7.5 57.1 M8.1 56.7Q7.9 56.8 7.6 56.9 M8.2 56.3Q7.9 56.1 7.7 56.3 M9.2 50.7Q9.1 50.5 8.8 50.3" stroke="#ef8d2a" stroke-width="0.11" opacity="0.45"/>
                <path d="M8.8 61.6Q8.5 61.6 8.2 61.9 M8.5 60.5Q8.2 60.5 8 60.5 M8.3 59.7Q8.1 59.7 7.9 59.7 M8.1 56.7Q7.9 56.9 7.6 56.9 M8.2 54.5Q8.1 54.5 7.9 54.4 M8.6 52.2Q8.4 52.2 8.3 52 M10.9 48.4Q10.7 48.5 10.5 48.3 M12.9 46.2Q12.6 46 12.5 45.7" stroke="#f59a30" stroke-width="0.11" opacity="0.78"/>
                <path d="M8.8 61.6Q8.4 61.5 8.3 61.8 M8.2 58.3Q7.9 58.1 7.6 58.1 M8.2 57.9Q7.8 57.7 7.5 57.9 M8.2 56.1Q7.8 56 7.5 55.9 M8.2 55.1Q7.9 55 7.6 54.8 M8.9 51.7Q8.7 51.4 8.3 51.5 M9.3 50.6Q9 50.5 9 50.3 M10.2 49.2Q10.1 49 10 48.8 M10.2 49.2Q10 48.9 10.1 48.6 M11.7 47.4Q11.7 47.2 11.6 47" stroke="#ef8d2a" stroke-width="0.07" opacity="0.78"/>
                <path d="M8.7 61.4Q8.5 61.5 8.4 61.7 M8.2 58.7Q8.1 58.6 7.8 58.5 M8.2 55.3Q7.9 55.5 7.7 55.7 M8.2 55.3Q8 55.5 7.7 55.7 M8.5 52.8Q8.2 52.9 7.8 52.9 M10.5 49Q10.5 48.7 10.2 48.6 M13 46.1Q13 45.8 12.7 45.8" stroke="#f59a30" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.7 61.4Q8.5 61.4 8.2 61.4 M8.2 56.5Q7.8 56.6 7.7 56.8 M8.2 54.9Q8 54.7 7.6 54.8 M8.3 53.9Q8.1 53.7 7.9 53.5 M8.4 53.5Q8.1 53.4 7.9 53.4 M9.1 50.9Q8.9 50.7 8.7 50.8 M10.2 49.2Q10.2 49 10 48.8 M11.3 47.8Q11.1 47.8 11 47.6 M11.6 47.5Q11.2 47.5 11.1 47.1 M12.4 46.6Q12.2 46.7 12 46.6 M13.3 45.5Q13 45.4 12.7 45.4" stroke="#e5831f" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.7 61.4Q8.6 61.7 8.3 61.6 M8.2 58.1Q7.8 58.1 7.5 58.3 M8.1 57.5Q7.9 57.4 7.7 57.3 M8.2 54.7Q8 54.9 7.7 54.8 M9.6 49.6Q9.3 49.6 9 49.4 M9.7 49.5Q9.5 49.6 9.2 49.4 M12.3 46.8Q12.1 46.7 12.1 46.5" stroke="#f59a30" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.7 61.4Q8.4 61.7 8.1 62 M8.4 60.1Q7.9 60.2 7.4 60.4 M8.2 58.7Q7.9 58.8 7.5 59 M8.2 55.1Q7.8 54.8 7.4 54.5 M8.7 52Q8.4 51.8 8.1 51.6 M9.3 50.6Q8.9 50.6 8.5 50.5 M9.3 50.6Q8.8 50.5 8.4 50.4 M9.6 49.6Q9.2 49.5 8.9 49.5 M12.1 46.9Q11.8 46.8 11.5 46.6 M12.3 46.8Q12.1 46.3 11.8 45.8 M12.4 46.6Q12.3 46.3 12.2 46 M12.9 46.2Q12.4 46.2 11.9 46.3" stroke="#f59a30" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.7 61.2Q8.6 61.5 8.3 61.6 M8.5 60.5Q8.2 60.4 7.9 60.4 M8.2 55.9Q7.9 55.9 7.7 55.8 M8.7 52Q8.6 51.9 8.4 51.8 M10.8 48.6Q10.6 48.5 10.4 48.4 M11.2 48Q10.9 47.8 10.9 47.4 M12.6 46.5Q12.4 46.3 12.2 46.4 M13.1 45.9Q12.9 45.7 13 45.4 M13.1 45.9Q13 45.7 12.7 45.5 M13.4 45.4Q13.4 45.1 13.3 44.8" stroke="#f59a30" stroke-width="0.07" opacity="0.62"/>
                <path d="M8.7 61.2Q8.4 61.4 8.1 61.3 M8.3 59.3Q8 59.3 7.9 59.1 M8.5 52.8Q8.2 52.8 8.1 52.9 M8.6 52.2Q8.3 52.4 8 52.2 M8.9 51.7Q8.6 51.6 8.6 51.4 M10.5 49Q10.3 48.8 10.2 48.5 M11.2 48Q11 48 10.7 47.8 M12.3 46.8Q12.3 46.6 12.2 46.3 M12.6 46.5Q12.4 46.2 12.5 45.9" stroke="#e5831f" stroke-width="0.11" opacity="0.45"/>
                <path d="M8.7 61.2Q8.4 61.3 8.1 61.2 M8.4 60.1Q8.1 60.1 8 60.3 M8.4 59.9Q8.1 59.9 8 59.7 M8.2 58.9Q7.9 58.8 7.7 59 M8.2 55.1Q8.1 54.8 7.8 54.8 M8.2 55.1Q8 55 7.7 55.1 M8.2 54.9Q7.9 55 7.7 55.2 M8.4 53.3Q8 53.3 7.9 53.6 M8.4 53.1Q8.2 53 7.9 53.1 M8.4 53.1Q8.1 53.1 8 52.9 M8.6 52.2Q8.4 52.1 8.1 51.9 M9.3 50.6Q9.1 50.4 8.9 50.5 M9.6 49.8Q9.4 49.5 9 49.6 M9.6 49.6Q9.4 49.4 9.1 49.3 M12.9 46.2Q12.7 46.1 12.5 46.1 M13.3 45.5Q13.2 45.3 13.1 45.1" stroke="#f59a30" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.6 61Q8.3 61.1 8.2 61.4 M8.4 60.3Q8.2 60.4 8 60.4 M8.3 59.7Q8 59.7 7.9 59.5 M8.2 58.3Q8 58.2 7.7 58.1 M8.1 56.9Q7.9 56.7 7.7 56.9 M8.2 55.7Q7.9 55.6 7.6 55.5 M8.2 55.5Q8 55.6 7.8 55.5 M8.5 52.6Q8.2 52.6 7.9 52.7 M9.2 50.7Q9.1 50.9 8.8 50.8 M10 49.3Q10 49.1 9.8 48.9 M10.9 48.4Q10.7 48.3 10.6 48.1 M11 48.3Q10.8 48.1 10.5 48 M11.7 47.4Q11.6 47.1 11.3 47" stroke="#f59a30" stroke-width="0.09" opacity="0.45"/>
                <path d="M8.6 61Q8.3 61 8.1 60.9 M8.4 59.9Q8.1 60 8 60.2 M8.1 57.3Q7.8 57.4 7.5 57.2 M8.2 55.9Q7.9 55.9 7.9 55.7 M8.2 55.5Q8 55.6 7.8 55.7 M8.4 53.1Q8.1 53 7.9 53.2 M8.5 52.8Q8.2 52.9 7.9 52.8 M8.7 52Q8.6 51.9 8.4 51.8 M10.8 48.6Q10.5 48.6 10.4 48.3 M11.1 48.1Q10.8 48 10.6 47.8 M11.5 47.6Q11.4 47.5 11.2 47.4 M13.2 45.7Q13.1 45.5 12.9 45.5 M13.2 45.7Q13 45.7 12.8 45.5 M13.2 45.7Q12.9 45.8 12.7 45.6" stroke="#f59a30" stroke-width="0.07" opacity="0.78"/>
                <path d="M8.6 61Q8.3 61 8 61 M8.6 60.8Q8.3 61 8.2 61.3 M8.3 59.5Q8.1 59.7 7.8 59.6 M8.2 58.5Q7.9 58.5 7.8 58.8 M8.2 58.5Q7.9 58.5 7.7 58.7 M8.2 57.9Q8 58.1 7.8 58.1 M8.2 57.9Q7.9 57.9 7.7 57.8 M8.1 57.3Q8.1 57.1 7.8 57.1 M8.2 56.3Q7.9 56.3 7.6 56.2 M8.2 54.7Q8 54.6 7.8 54.7 M8.6 52.4Q8.5 52.2 8.2 52.1 M8.9 51.7Q8.7 51.7 8.5 51.6 M9.2 50.7Q8.8 50.7 8.6 50.9 M10.7 48.8Q10.5 48.6 10.4 48.4 M11.1 48.1Q10.9 48 10.7 47.9 M11.9 47.2Q11.6 47.1 11.6 46.9 M12 47.1Q12 46.9 11.8 46.7 M12.1 46.9Q11.9 47 11.8 46.7 M12.7 46.4Q12.5 46.1 12.5 45.8 M12.9 46.2Q12.7 45.9 12.8 45.6" stroke="#ef8d2a" stroke-width="0.09" opacity="0.45"/>
                <path d="M8.6 61Q8.2 60.9 7.7 60.7 M8.3 59.5Q8 59.3 7.7 59 M8.2 58.5Q7.8 58.7 7.4 59 M8.2 58.3Q7.7 58.4 7.3 58.6 M8.2 58.3Q7.8 57.9 7.4 57.6 M8.2 57.9Q7.7 58 7.3 58.1 M8.2 55.1Q7.9 55 7.5 54.9 M8.3 53.9Q7.8 53.8 7.4 53.7 M8.4 53.5Q7.9 53.7 7.5 53.8 M8.4 53.3Q8.1 53.1 7.8 52.8 M8.9 51.7Q8.5 51.5 8.1 51.3 M9.1 50.9Q8.8 50.6 8.5 50.4 M9.2 50.7Q8.8 50.8 8.5 50.8 M9.6 49.6Q9.2 49.6 8.8 49.6 M9.7 49.5Q9.4 49.4 9.1 49.2 M10.2 49.2Q10.3 48.7 10.4 48.2 M12.1 46.9Q11.7 46.7 11.3 46.4 M12.9 46.2Q12.9 45.9 12.9 45.5" stroke="#ef8d2a" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.6 60.8Q8.3 61.1 8.1 60.9 M8.5 60.5Q8.2 60.7 8 60.8 M8.2 58.7Q7.9 58.7 7.7 58.6 M8.1 57.5Q8 57.2 7.6 57.3 M8.2 56.5Q7.9 56.3 7.6 56.3 M8.2 55.7Q7.9 55.8 7.7 56 M8.3 54.3Q8.1 54.4 7.9 54.3 M8.4 53Q8.1 53 7.8 52.8 M8.5 52.6Q8.3 52.4 8.1 52.3 M9.4 50.4Q9.1 50.2 8.8 50.2 M10.7 48.8Q10.4 48.7 10.3 48.5 M12.4 46.6Q12.5 46.3 12.2 46.1 M12.7 46.4Q12.6 46 12.3 45.8" stroke="#e5831f" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.6 60.8Q8.3 61 7.9 60.9 M8.5 60.6Q8.5 61 8.1 61.1 M8.5 60.6Q8.3 60.8 8.2 61 M8.2 58.1Q7.9 58.1 7.7 58.3 M8.2 56.1Q8 56 7.8 56 M8.2 55.9Q8 55.7 7.7 55.7 M8.3 54.1Q8.1 54.3 7.9 54.2 M8.4 53.5Q8.2 53.3 7.9 53.4 M8.6 52.4Q8.4 52.1 8.3 51.9 M9.6 49.8Q9.2 49.7 9 49.9" stroke="#e5831f" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.5 60.6Q8.4 60.9 8.1 61.1 M8.1 57.7Q7.9 57.7 7.7 57.5 M8.1 57.7Q7.9 57.8 7.6 57.7 M8.1 57.1Q8.1 57.3 7.8 57.3 M8.2 56.1Q7.8 56.1 7.8 55.8 M8.2 54.7Q7.9 54.7 7.6 54.6 M8.7 52Q8.6 51.8 8.4 51.7 M9.1 51.1Q8.7 51.1 8.5 50.9 M9.1 51.1Q8.8 51 8.6 51.2 M9.4 50.2Q9.3 49.9 8.9 49.8 M10 49.3Q10.2 49.1 9.9 48.8 M10.9 48.4Q10.6 48.3 10.6 48.1 M11.2 48Q11.2 47.7 11 47.6 M11.3 47.8Q11.1 47.9 10.8 47.8 M11.6 47.5Q11.7 47.3 11.4 47.2 M13.5 45.2Q13.5 44.9 13.3 44.7" stroke="#e5831f" stroke-width="0.07" opacity="0.62"/>
                <path d="M8.5 60.6Q8.3 61 8.2 61.4 M8.3 54.3Q7.8 54.5 7.3 54.6 M8.4 53.5Q8 53.3 7.7 53 M8.5 52.6Q8 52.3 7.6 52 M8.6 52.4Q8.5 52.1 8.4 51.8 M9.1 51.1Q8.6 51 8.1 50.8 M9.1 51.1Q8.7 51.1 8.2 51 M11.6 47.5Q11.5 47.2 11.5 46.8 M12.1 46.9Q11.9 46.5 11.7 46.1" stroke="#e5831f" stroke-width="0.08" opacity="0.32"/>
                <path d="M8.4 60.3Q8.1 60.3 7.9 60.4 M8.4 60.3Q8.2 60.1 8 60.3 M8.3 59.3Q7.9 59.4 7.7 59.2 M8.1 57.1Q7.9 57.2 7.7 57 M8.3 53.9Q8.1 53.8 7.8 53.8 M9.5 50Q9.3 49.9 9.1 50 M11.3 47.8Q11.1 47.6 11.2 47.5 M11.5 47.6Q11.3 47.4 10.9 47.3 M13.8 45Q13.7 44.6 13.4 44.5" stroke="#e5831f" stroke-width="0.11" opacity="0.78"/>
                <path d="M8.4 60.1Q8.2 60.2 8 60.4 M8.2 59.1Q7.9 59.2 7.9 59.4 M9.3 50.6Q9 50.6 8.8 50.5 M9.5 50Q9.3 50 9.1 50 M9.7 49.5Q9.7 49.3 9.7 48.9 M10.4 49.1Q10.5 48.8 10.3 48.5 M10.8 48.6Q10.6 48.4 10.3 48.4 M12.1 46.9Q12 46.8 11.8 46.8 M13.4 45.4Q13.2 45.2 12.9 45.3" stroke="#f59a30" stroke-width="0.11" opacity="0.45"/>
                <path d="M8.4 60.1Q8.4 60.3 8 60.4 M8.4 59.9Q8.1 60 7.9 59.9 M8.2 59.1Q8 59.1 7.8 59.1 M8.1 57.5Q7.9 57.5 7.9 57.3 M8.2 54.9Q8 55.1 7.7 55.1 M9 51.3Q8.8 51.6 8.4 51.5 M9.1 51.1Q8.7 51.1 8.5 50.9 M11.1 48.1Q11.1 47.8 10.7 47.7 M11.9 47.2Q11.6 47 11.7 46.7 M13.4 45.4Q13.3 45.5 13 45.4 M13.8 45Q13.6 45 13.4 44.9 M14 44.9Q14 44.7 13.9 44.5" stroke="#e5831f" stroke-width="0.07" opacity="0.78"/>
                <path d="M8.3 59.7Q8 59.9 7.8 59.7 M8.2 56.5Q7.9 56.5 7.7 56.6 M8.2 55.5Q7.8 55.5 7.7 55.2 M8.2 55.3Q8 55.1 7.8 55 M8.4 53Q8.1 52.9 7.8 52.8 M9.8 49.4Q9.6 49.3 9.4 49 M9.8 49.4Q9.8 49.1 9.5 49.2 M12 47.1Q11.7 47 11.7 46.7 M13.5 45.2Q13.5 45 13.4 44.8" stroke="#ef8d2a" stroke-width="0.11" opacity="0.78"/>
                <path d="M8.3 59.5Q8.3 59.7 8 59.8 M8.2 59.1Q8.1 59.3 7.8 59.5 M8.2 58.7Q8 58.8 7.7 58.8 M8.1 56.9Q8 56.6 7.6 56.7 M8.8 51.9Q8.6 51.6 8.3 51.5 M9 51.3Q9.1 51.1 8.8 51.1 M9.6 49.8Q9.4 50 9.1 50 M11.6 47.5Q11.5 47.3 11.3 47.1 M12.4 46.6Q12.5 46.3 12.1 46.1 M13.5 45.2Q13.5 45 13.3 45 M13.7 45.1Q13.5 44.9 13.4 44.6 M13.7 45.1Q13.6 44.7 13.3 44.6 M14 44.9Q13.8 44.6 13.6 44.3 M14 44.9Q13.8 44.9 13.6 44.7" stroke="#f59a30" stroke-width="0.11" opacity="0.62"/>
                <path d="M8.3 59.5Q8 59.4 7.7 59.2 M8.3 59.3Q8.1 59.4 7.9 59.4 M8.2 58.1Q7.8 58.1 7.5 58.2 M8.3 54.1Q8 54.1 7.9 53.9 M8.3 53.9Q8 53.8 7.6 53.9 M8.3 53.7Q8 53.8 7.7 53.7 M8.6 52.4Q8.4 52.1 8.2 51.9 M8.8 51.9Q8.7 51.7 8.5 51.6 M9 51.5Q8.8 51.6 8.5 51.6 M9.1 50.9Q8.9 50.7 8.7 50.9 M9.6 49.6Q9.4 49.6 9.2 49.7" stroke="#ef8d2a" stroke-width="0.09" opacity="0.78"/>
                <path d="M8.2 58.9Q8.1 58.7 7.8 58.7 M9.1 50.9Q8.9 50.7 8.6 50.6 M9.4 50.2Q9.3 49.9 9 50 M10 49.3Q9.7 49.3 9.7 49 M10.4 49.1Q10.2 48.8 10 48.9 M12.3 46.8Q12.1 46.6 11.9 46.7 M12.7 46.4Q12.5 46.1 12.6 45.8" stroke="#ef8d2a" stroke-width="0.11" opacity="0.62"/>
                <path d="M8.2 58.9Q8 58.8 7.8 58.8 M8.1 57.7Q8 57.8 7.8 57.9 M8.1 56.7Q7.9 56.7 7.6 56.6 M8.4 53.5Q8.1 53.5 7.9 53.6 M8.4 53.3Q8.3 53.1 8 53 M8.4 53.3Q8.2 53.2 8 53.1 M8.4 53Q8.3 52.8 8.1 52.7 M9.4 50.2Q9.4 49.9 9.1 49.9 M9.8 49.4Q9.5 49.4 9.4 49.1 M11.9 47.2Q11.6 47.1 11.7 46.9 M13 46.1Q12.7 45.9 12.5 45.8 M13.3 45.5Q13.1 45.5 12.9 45.2" stroke="#ef8d2a" stroke-width="0.07" opacity="0.45"/>
                <path d="M8.2 58.5Q8 58.4 7.8 58.5 M8.2 54.5Q7.9 54.5 7.6 54.4 M8.2 54.5Q8 54.7 7.8 54.5 M8.3 54.3Q8 54.4 7.7 54.4 M8.3 54.3Q7.9 54.3 7.7 54.4 M8.3 53.7Q8 53.7 7.9 53.9 M9 51.5Q8.7 51.6 8.4 51.3 M10.4 49.1Q10.2 48.8 9.9 48.7 M11.5 47.6Q11.2 47.4 11.1 47.1 M12.1 46.9Q12 46.8 11.9 46.5 M13 46.1Q12.9 45.8 12.6 45.7" stroke="#e5831f" stroke-width="0.09" opacity="0.45"/>
                <path d="M8.2 58.3Q7.9 58.4 7.5 58.5 M8.5 52.6Q8.3 52.6 8.1 52.7 M9.4 50.4Q9.2 50.1 9 50.2 M10.5 49Q10.3 49 10 48.9 M11 48.3Q10.6 48.2 10.4 48 M13.7 45.1Q13.4 44.9 13 45" stroke="#ef8d2a" stroke-width="0.09" opacity="0.62"/>
                <path d="M8.1 56.9Q8.1 57.2 7.7 57.2 M8.2 55.7Q8 55.7 7.7 55.7 M8.3 54.1Q8 53.9 7.7 54.1 M8.8 51.9Q8.6 51.8 8.4 51.7 M9.7 49.5Q9.5 49.3 9.2 49.3 M10.7 48.8Q10.4 48.6 10.2 48.4 M12 47.1Q11.7 46.9 11.5 46.7 M12.6 46.5Q12.4 46.2 12.3 45.9 M13.1 45.9Q13 45.7 12.8 45.7" stroke="#ef8d2a" stroke-width="0.07" opacity="0.62"/>
                <path d="M8.2 56.3Q7.9 56.3 7.7 56.2 M8.3 53.7Q8.3 53.5 7.9 53.5 M9 51.5Q8.8 51.4 8.6 51.3 M9 51.3Q8.8 51.4 8.5 51.3 M9.4 50.4Q9.1 50.2 9.1 49.9 M9.5 50Q9.3 50 9.1 50 M11 48.3Q10.7 48 10.4 48 M11.7 47.4Q11.5 47.4 11.3 47.3 M13.8 45Q14 44.8 13.8 44.4" stroke="#e5831f" stroke-width="0.11" opacity="0.62"/>
                <path d="M14.1 44.7Q13.9 44.7 13.8 44.5 M14.9 44.2Q14.6 44.1 14.3 44 M15.6 43.7Q15.4 43.8 15.2 43.6 M15.6 43.7Q15.8 43.5 15.5 43.3 M16.1 43.4Q15.8 43.2 15.9 42.8 M16.4 43.2Q16.2 43.2 16.1 43 M17.3 42.8Q17.2 42.6 17 42.5 M18.1 42.6Q18.2 42.2 17.9 42.1 M18.5 42.4Q18.4 42.1 18.4 41.8 M20.9 41.9Q20.7 41.7 20.6 41.4 M21.3 41.9Q21.4 41.7 21.5 41.5 M24.3 42.9Q24.3 42.7 24.4 42.5 M24.9 43.3Q25 43 25.1 42.7 M25.3 43.5Q25.4 43.3 25.4 43 M27.9 42.3Q27.9 42.1 27.9 41.9 M28.8 41.9Q28.7 41.6 28.5 41.5 M29.2 41.7Q29 41.4 29.1 41.2 M31.8 41.6Q32 41.3 31.9 41" stroke="#ffb445" stroke-width="0.11" opacity="0.62"/>
                <path d="M14.1 44.7Q13.9 44.7 13.9 44.4 M14.3 44.6Q14.3 44.4 14.3 44.2 M14.9 44.2Q14.6 44.1 14.5 43.7 M15.6 43.7Q15.5 43.5 15.3 43.5 M16.3 43.3Q16 43.2 15.8 42.9 M18.5 42.4Q18.2 42.3 18 42.2 M20.9 41.9Q21 41.6 21.3 41.4 M25.6 43.5Q25.6 43.2 25.8 43.1 M25.8 43.4Q25.9 43.2 25.7 43 M26.4 42.9Q26.1 42.6 26.2 42.3 M28.4 42.1Q28.4 41.7 28.3 41.4 M31.3 41.5Q31.4 41.3 31.2 41.1" stroke="#ffb445" stroke-width="0.07" opacity="0.62"/>
                <path d="M14.1 44.7Q14 44.4 13.8 44 M17.3 42.8Q17 42.5 16.8 42.2 M17.7 42.7Q17.6 42.2 17.6 41.7 M17.9 42.6Q17.4 42.5 16.9 42.4 M20.5 41.9Q20.7 41.6 21 41.3 M20.9 41.9Q21.2 41.5 21.4 41.1 M21.3 41.9Q21.5 41.5 21.7 41.1 M24.8 43.2Q25.1 43 25.5 42.8 M27.1 42.6Q27.2 42.1 27.2 41.7 M29.7 41.6Q29.8 41.1 30 40.6 M29.9 41.5Q29.7 41.2 29.5 40.8 M32.6 41.8Q32.9 41.6 33.2 41.4" stroke="#ffb445" stroke-width="0.08" opacity="0.32"/>
                <path d="M14.1 44.7Q13.9 44.5 14.1 44.4 M15.4 43.9Q15.2 43.8 15.2 43.5 M17.3 42.8Q17.1 42.7 17.2 42.4 M17.7 42.7Q17.9 42.4 17.6 42.2 M18.8 42.2Q18.9 41.9 18.7 41.6 M21.6 42Q21.5 41.7 21.8 41.5 M24.4 43Q24.7 42.8 24.9 42.6 M24.6 43.1Q24.8 43 25 42.8 M26 43.2Q25.8 43 25.8 42.7 M26.6 42.8Q26.4 42.6 26.4 42.4 M28.1 42.2Q28 41.9 27.7 41.8 M28.6 42Q28.6 41.7 28.5 41.5 M29.9 41.5Q30 41.2 30.2 41 M30.1 41.5Q30.2 41.3 30.1 41.1 M30.7 41.5Q30.7 41.2 30.4 41.1 M31.1 41.5Q31.1 41.3 31.3 41.2" stroke="#ffb445" stroke-width="0.07" opacity="0.78"/>
                <path d="M14.3 44.6Q14.2 44.4 14 44.4 M15.1 44.1Q15.1 43.9 14.9 43.8 M15.8 43.6Q15.6 43.5 15.5 43.3 M19 42.1Q18.8 42 18.9 41.7 M19.5 42Q19.7 41.6 19.4 41.3 M22 42.1Q21.9 41.8 21.9 41.5 M23 42.4Q23.2 42.2 23 42 M23.5 42.6Q23.7 42.4 23.7 42.1 M26.3 43Q26.3 42.7 26.3 42.4 M27.9 42.3Q27.7 42.1 27.6 41.8 M28.8 41.9Q28.9 41.6 28.7 41.4 M30.1 41.5Q30 41.3 29.9 41.1 M30.3 41.5Q30.3 41.2 30.6 41 M31.6 41.6Q31.8 41.2 31.6 41 M33.5 42.6Q33.7 42.4 33.9 42.3" stroke="#ef962a" stroke-width="0.07" opacity="0.62"/>
                <path d="M14.3 44.6Q14 44.7 13.7 44.5 M14.8 44.3Q14.6 44 14.7 43.8 M19.9 41.9Q20 41.7 19.9 41.5 M21.1 41.9Q21.4 41.7 21.3 41.3 M22.2 42.2Q22.2 41.9 22.2 41.6 M23.3 42.6Q23.3 42.3 23.2 42.1 M24.3 42.9Q24.5 42.6 24.7 42.6 M28.1 42.2Q27.8 42 27.9 41.6 M33 42.1Q33.1 41.8 33.2 41.5 M33.6 42.7Q33.8 42.4 34.1 42.4" stroke="#f9a132" stroke-width="0.09" opacity="0.62"/>
                <path d="M14.4 44.5Q14.3 44.3 14.4 44.1 M15.9 43.5Q15.8 43.2 15.5 43 M16.6 43.1Q16.5 42.8 16.7 42.6 M19.7 41.9Q19.8 41.6 19.6 41.4 M20.1 41.9Q20.2 41.7 20.2 41.5 M20.3 41.9Q20.3 41.6 20.4 41.3 M20.7 41.9Q20.7 41.7 20.5 41.5 M24.4 43Q24.6 42.7 24.7 42.4 M27.5 42.4Q27.4 42.2 27.4 42 M30.1 41.5Q29.9 41.4 29.8 41.1 M31.3 41.5Q31.1 41.3 31.3 41 M31.6 41.6Q31.7 41.3 31.9 41.1 M33.8 42.8Q34.1 42.5 34 42.2" stroke="#f9a132" stroke-width="0.07" opacity="0.62"/>
                <path d="M14.4 44.5Q14.5 44.2 14.3 43.9 M14.8 44.3Q14.6 44.2 14.4 44 M16.3 43.3Q16.1 43.1 16.2 42.8 M19.2 42.1Q18.9 42 18.7 41.8 M19.7 41.9Q19.6 41.6 19.3 41.5 M19.9 41.9Q20.1 41.9 20.1 41.6 M20.7 41.9Q20.9 41.7 20.7 41.4 M21.1 41.9Q21.2 41.7 21.2 41.5 M21.8 42Q21.8 41.8 21.8 41.6 M21.8 42Q22 41.8 22.3 41.7 M22.4 42.2Q22.6 42 22.5 41.7 M23.5 42.6Q23.8 42.5 24 42.2 M27.3 42.5Q27.3 42.3 27.2 42.1 M27.5 42.4Q27.4 42.2 27.2 42.1 M27.7 42.3Q27.7 42.1 27.7 41.8 M27.9 42.3Q27.7 42.1 27.6 41.9 M29.7 41.6Q29.6 41.4 29.5 41.2 M31.1 41.5Q30.9 41.3 30.7 41.1 M31.5 41.6Q31.5 41.3 31.7 41.2 M32.7 41.9Q33 41.9 33.2 41.7" stroke="#ef962a" stroke-width="0.11" opacity="0.45"/>
                <path d="M14.4 44.5Q14.3 44 14.1 43.5 M15.3 44Q14.9 43.6 14.5 43.2 M19.2 42.1Q18.7 42 18.2 41.8 M19.4 42Q19 41.6 18.7 41.2 M19.5 42Q19.5 41.4 19.5 40.9 M21.1 41.9Q20.9 41.5 20.6 41.1 M22.2 42.2Q22.2 41.7 22.2 41.3 M22.4 42.2Q22.5 41.9 22.7 41.5 M24.1 42.8Q24.3 42.4 24.5 42.1 M26.9 42.6Q26.7 42.3 26.5 42 M29.9 41.5Q29.9 41.2 29.9 40.8 M31.1 41.5Q30.8 41.2 30.6 40.9 M32.6 41.8Q32.6 41.4 32.6 41" stroke="#ef962a" stroke-width="0.08" opacity="0.32"/>
                <path d="M14.4 44.5Q14.2 44.3 14.3 44.1 M16.8 43Q16.7 42.8 16.6 42.5 M18.1 42.6Q18.2 42.2 17.9 42 M23.2 42.5Q23.2 42.2 23.1 42 M23.7 42.7Q23.6 42.4 23.5 42.1 M24.6 43.1Q24.6 42.7 24.8 42.5 M24.9 43.3Q25.1 43.1 25.2 42.9 M26.9 42.6Q26.7 42.6 26.7 42.3 M28.4 42.1Q28.2 42.1 28.1 41.8 M30.3 41.5Q30.4 41.3 30.5 41.1 M30.3 41.5Q30.3 41.2 30.4 41 M30.9 41.5Q30.9 41.2 30.8 41" stroke="#f9a132" stroke-width="0.07" opacity="0.78"/>
                <path d="M14.6 44.4Q14.4 44.2 14.3 43.9 M15.9 43.5Q16.2 43.3 16 43 M17.1 42.9Q17.1 42.6 17.1 42.4 M22.4 42.2Q22.7 42 22.6 41.6 M24.1 42.8Q24.4 42.7 24.4 42.4 M25.1 43.4Q25.3 43.2 25.6 43 M25.6 43.5Q25.5 43.3 25.3 43.1 M25.8 43.4Q25.8 43.1 25.6 42.9 M26.1 43.1Q25.9 43 25.6 42.8 M26.3 43Q26.1 42.7 26 42.4 M29.3 41.6Q29.2 41.5 29.1 41.2 M33.5 42.6Q33.6 42.3 33.9 42.4 M33.5 42.6Q33.7 42.5 34 42.3" stroke="#f9a132" stroke-width="0.11" opacity="0.62"/>
                <path d="M14.6 44.4Q14.5 44.2 14.2 44.2 M15.3 44Q15.2 43.6 14.9 43.4 M15.4 43.9Q15.4 43.5 15.1 43.5 M21.5 41.9Q21.8 42 21.9 41.6 M26.6 42.8Q26.6 42.6 26.7 42.3 M32.2 41.7Q32.5 41.5 32.3 41.1 M33.1 42.3Q33.3 42.2 33.5 42.2" stroke="#ef962a" stroke-width="0.09" opacity="0.78"/>
                <path d="M14.6 44.4Q14.3 44.2 14.3 43.9 M17.1 42.9Q17 42.7 16.9 42.5 M21.5 41.9Q21.4 41.6 21.7 41.6 M23.9 42.8Q23.9 42.5 24 42.4 M25.3 43.5Q25.2 43.2 25.2 43 M26.6 42.8Q26.3 42.7 26.3 42.3 M28.3 42.1Q28.4 42 28.3 41.8 M32.6 41.8Q32.7 41.6 32.9 41.5" stroke="#ffb445" stroke-width="0.07" opacity="0.45"/>
                <path d="M14.8 44.3Q14.6 44 14.7 43.8 M15.1 44.1Q14.9 43.8 15 43.5 M17.9 42.6Q17.7 42.4 17.5 42.3 M18.5 42.4Q18.3 42.1 18.4 41.7 M22 42.1Q22.3 41.9 22.2 41.6 M22.4 42.2Q22.3 42 22.6 41.8 M24.9 43.3Q24.9 43 25.1 42.7 M25.3 43.5Q25.6 43.3 25.7 43 M29.9 41.5Q29.8 41.3 29.8 41.1 M30.5 41.5Q30.4 41.2 30.6 40.9 M33 42.1Q33 41.8 33.4 41.7" stroke="#ffb445" stroke-width="0.11" opacity="0.78"/>
                <path d="M14.8 44.3Q14.7 43.9 14.7 43.4 M18.1 42.6Q17.9 42.1 17.7 41.7 M18.3 42.5Q18.5 42.1 18.8 41.6 M20.1 41.9Q20.3 41.4 20.4 41 M20.7 41.9Q20.5 41.6 20.2 41.3 M26 43.2Q25.7 43 25.4 42.8 M29.2 41.7Q29.3 41.3 29.5 40.9 M29.3 41.6Q29.2 41.3 29.1 41 M30.3 41.5Q30.4 41 30.4 40.5 M30.7 41.5Q30.3 41.3 30 41.2 M31.8 41.6Q31.8 41.3 31.7 40.9 M32.2 41.7Q31.9 41.3 31.6 40.9" stroke="#f9a132" stroke-width="0.08" opacity="0.32"/>
                <path d="M14.9 44.2Q14.8 44 14.8 43.7 M15.3 44Q15.1 43.8 14.9 43.8 M18.6 42.3Q18.7 42.1 18.7 41.9 M21.3 41.9Q21.4 41.7 21.2 41.5 M22.8 42.4Q22.9 42 22.6 41.9 M23.7 42.7Q23.9 42.5 24 42.3 M24.8 43.2Q25 42.9 25.3 42.9 M25.8 43.4Q25.6 43.2 25.7 43 M26.1 43.1Q26.1 42.8 26 42.5 M26.4 42.9Q26.5 42.6 26.3 42.3 M28.3 42.1Q28.3 41.9 28.2 41.7 M28.4 42.1Q28.2 41.9 28 41.7 M29.3 41.6Q29.5 41.4 29.2 41.2 M29.5 41.6Q29.3 41.3 29.4 41 M30.9 41.5Q31.1 41.3 31.1 41" stroke="#f9a132" stroke-width="0.09" opacity="0.78"/>
                <path d="M15.1 44.1Q14.9 44.1 14.8 43.8 M16.1 43.4Q16 43.1 15.9 42.8 M16.8 43Q16.7 42.8 16.5 42.6 M19.5 42Q19.7 41.7 19.5 41.4 M20.5 41.9Q20.6 41.6 20.8 41.3 M27.1 42.6Q27.3 42.4 27.2 42.1 M33.3 42.4Q33.4 42.1 33.7 42.1" stroke="#ffb445" stroke-width="0.09" opacity="0.62"/>
                <path d="M15.3 44Q15.1 43.7 15.2 43.4 M18.8 42.2Q18.6 42.2 18.4 42 M20.3 41.9Q20.5 41.8 20.5 41.5 M20.9 41.9Q20.9 41.5 21.2 41.4 M21.6 42Q21.8 41.7 21.9 41.5 M23.3 42.6Q23.3 42.3 23.3 41.9 M26.8 42.7Q26.6 42.5 26.6 42.2 M26.9 42.6Q26.9 42.4 26.8 42.1 M27.7 42.3Q27.5 42.2 27.4 42 M32.6 41.8Q32.5 41.6 32.6 41.4 M32.9 42Q33.1 41.8 33.3 41.6" stroke="#ef962a" stroke-width="0.07" opacity="0.45"/>
                <path d="M15.4 43.9Q15.5 43.5 15.4 43.2 M17 43Q16.9 42.6 16.8 42.3 M18.6 42.3Q18.6 42 18.4 42.1 M18.8 42.2Q18.7 42 18.7 41.7 M19.5 42Q19.6 41.7 19.6 41.4 M22.6 42.3Q22.6 42 22.9 42 M22.8 42.4Q23.1 42.4 23.2 42.1 M26.1 43.1Q25.9 43 25.6 42.9 M26.4 42.9Q26.6 42.6 26.4 42.3 M29.2 41.7Q29.1 41.4 29.2 41.1 M29.7 41.6Q29.4 41.5 29.2 41.2 M31.5 41.6Q31.5 41.2 31.7 41 M32.2 41.7Q32 41.6 32.1 41.3 M32.9 42Q33.2 41.9 33.3 41.6" stroke="#f9a132" stroke-width="0.11" opacity="0.78"/>
                <path d="M15.8 43.6Q15.9 43.4 15.7 43.1 M19 42.1Q19 41.9 19.1 41.7 M19.4 42Q19.2 41.9 19.1 41.7 M20.5 41.9Q20.6 41.7 20.5 41.5 M23 42.4Q23 42.1 23.2 42.1 M23 42.4Q23.3 42.3 23.3 41.9 M23.2 42.5Q23.3 42.2 23.3 42 M23.9 42.8Q24 42.5 24.2 42.4 M26.8 42.7Q26.5 42.4 26.7 42.1" stroke="#ef962a" stroke-width="0.11" opacity="0.62"/>
                <path d="M15.8 43.6Q16 43.5 15.8 43.2 M16.4 43.2Q16.2 43 16 42.9 M17 43Q16.9 42.6 17.1 42.4 M17.9 42.6Q17.8 42.4 17.7 42.3 M20.1 41.9Q19.8 41.8 19.8 41.5 M21.3 41.9Q21.4 41.6 21.7 41.5 M26 43.2Q25.8 43.3 25.6 43 M26.3 43Q26.2 42.7 26 42.5 M28.1 42.2Q27.9 42.1 27.8 42 M31.8 41.6Q31.7 41.5 31.7 41.2 M33.1 42.3Q33.4 42 33.7 42.1 M33.3 42.4Q33.5 42.2 33.8 42.2" stroke="#f9a132" stroke-width="0.11" opacity="0.45"/>
                <path d="M15.9 43.5Q15.6 43.5 15.5 43.2 M16.4 43.2Q16.2 43.1 16.1 42.9 M17 43Q17 42.7 16.9 42.4 M18.3 42.5Q18.2 42.2 18 42.1 M19.2 42.1Q19.2 41.7 18.9 41.6 M21.1 41.9Q21.1 41.6 21 41.4 M21.8 42Q21.9 41.7 21.8 41.5 M23.9 42.8Q24.2 42.7 24.1 42.4 M24.3 42.9Q24.5 42.7 24.7 42.6 M24.6 43.1Q24.9 42.9 25 42.5 M27.7 42.3Q27.8 42 27.5 41.7 M32 41.7Q32.2 41.5 32.2 41.2 M32 41.7Q32.3 41.6 32.5 41.3 M32.7 41.9Q32.9 41.8 33.2 41.6" stroke="#ef962a" stroke-width="0.07" opacity="0.78"/>
                <path d="M16.1 43.4Q16.1 43.2 16.1 42.9 M16.8 43Q16.5 42.8 16.3 42.6 M17.5 42.7Q17.4 42.5 17.2 42.3 M17.7 42.7Q17.6 42.4 17.5 42.1 M19 42.1Q18.9 41.8 19.1 41.6 M19.2 42.1Q19.2 41.8 19 41.6 M19.9 41.9Q20 41.7 20 41.4 M22.2 42.2Q22.3 42 22.3 41.8 M25.1 43.4Q25.4 43.2 25.3 42.8 M27.3 42.5Q27.3 42.3 27.3 42.1 M27.5 42.4Q27.5 42.1 27.3 42.1 M29.2 41.7Q29 41.5 28.8 41.3 M29.9 41.5Q29.6 41.3 29.7 41 M30.9 41.5Q30.9 41.2 31 40.9 M32.4 41.8Q32.7 41.6 32.8 41.3" stroke="#ef962a" stroke-width="0.09" opacity="0.62"/>
                <path d="M16.3 43.3Q16.1 43.1 16.1 42.8 M17.7 42.7Q17.4 42.6 17.4 42.3 M20.7 41.9Q20.7 41.5 21 41.4 M23.5 42.6Q23.7 42.4 23.7 42.2 M28.3 42.1Q28.1 42 28 41.8 M28.8 41.9Q29 41.7 28.8 41.5 M30.7 41.5Q30.6 41.1 30.3 41 M30.7 41.5Q30.5 41.5 30.5 41.2 M33.6 42.7Q33.8 42.8 34 42.5" stroke="#f9a132" stroke-width="0.09" opacity="0.45"/>
                <path d="M16.6 43.1Q16.3 43 16.2 42.7 M18.3 42.5Q18.1 42.3 18.2 42.1 M19.4 42Q19.2 41.8 19.2 41.6 M22.2 42.2Q22.2 41.9 22.4 41.8 M24.1 42.8Q24.3 42.6 24.2 42.3 M25.6 43.5Q25.5 43.3 25.5 43.1 M26.9 42.6Q26.7 42.6 26.6 42.3 M27.1 42.6Q27.3 42.4 27.2 42.2 M27.1 42.6Q26.9 42.5 26.9 42.2 M30.5 41.5Q30.4 41.1 30.6 40.9 M32 41.7Q32.2 41.3 32 41 M32.2 41.7Q32.3 41.5 32.5 41.4 M32.7 41.9Q33 41.8 33.2 41.7 M33 42.1Q33.3 41.9 33.4 41.6" stroke="#ef962a" stroke-width="0.11" opacity="0.78"/>
                <path d="M16.6 43.1Q16.6 42.9 16.7 42.7 M17.5 42.7Q17.7 42.6 17.6 42.3 M18.1 42.6Q18 42.3 18.1 42 M22.6 42.3Q22.7 42 22.5 41.8 M23.3 42.6Q23.2 42.4 23.2 42.1 M25.1 43.4Q25.2 43.1 25.1 42.9 M29 41.8Q28.9 41.6 28.9 41.4 M29.5 41.6Q29.5 41.3 29.4 41 M31.6 41.6Q31.8 41.2 31.6 40.9 M33.3 42.4Q33.3 42.1 33.6 41.9 M33.6 42.7Q34 42.6 34 42.2 M33.8 42.8Q34.1 42.8 34.3 42.5" stroke="#ef962a" stroke-width="0.09" opacity="0.45"/>
                <path d="M17.1 42.9Q17.2 42.5 17 42.2 M17.5 42.7Q17.8 42.6 17.7 42.2 M17.9 42.6Q17.8 42.3 17.9 42.1 M19.7 41.9Q19.5 41.8 19.6 41.6 M21.6 42Q21.7 41.7 21.7 41.4 M22.6 42.3Q22.7 42 22.6 41.8 M24.1 42.8Q24 42.6 24.3 42.5 M24.8 43.2Q24.9 42.9 25.2 43 M27.3 42.5Q27.1 42.2 27.2 41.9 M29 41.8Q28.8 41.6 28.8 41.4 M29.3 41.6Q29.2 41.5 29.2 41.3 M29.7 41.6Q29.8 41.3 29.9 41 M31.3 41.5Q31.4 41.2 31.5 41 M32.4 41.8Q32.3 41.5 32.3 41.2 M32.9 42Q32.9 41.7 33.2 41.5" stroke="#ffb445" stroke-width="0.09" opacity="0.78"/>
                <path d="M17.3 42.8Q17.2 42.6 17.1 42.3 M18.3 42.5Q18.5 42.3 18.4 41.9 M23.2 42.5Q23.2 42.2 23.2 42 M26 43.2Q25.8 43.2 25.6 43 M26.8 42.7Q26.6 42.6 26.4 42.5 M28.6 42Q28.5 41.6 28.1 41.7 M30.5 41.5Q30.5 41.3 30.7 41.2 M32.6 41.8Q32.7 41.8 32.9 41.6 M33.1 42.3Q33.4 42.1 33.3 41.9 M33.8 42.8Q33.9 42.5 34.2 42.3" stroke="#f9a132" stroke-width="0.07" opacity="0.45"/>
                <path d="M18.6 42.3Q18.5 42 18.2 41.8 M19.4 42Q19.4 41.8 19.4 41.5 M20.3 41.9Q20.5 41.7 20.6 41.4 M20.5 41.9Q20.6 41.6 20.5 41.3 M21.5 41.9Q21.6 41.7 21.9 41.6 M22 42.1Q22 41.8 21.8 41.6 M22.8 42.4Q22.9 42.2 23 42 M24.8 43.2Q25 43 25.3 42.8 M28.6 42Q28.5 41.7 28.4 41.4 M29.5 41.6Q29.3 41.4 29.1 41.2 M31.1 41.5Q31.2 41.3 31.1 41 M32.4 41.8Q32.4 41.4 32.3 41.1" stroke="#ffb445" stroke-width="0.09" opacity="0.45"/>
                <path d="M20.1 41.9Q20.1 41.6 19.8 41.5 M23.7 42.7Q23.9 42.5 23.9 42.3 M24.4 43Q24.3 42.9 24.4 42.6 M29 41.8Q28.8 41.6 28.6 41.4 M31.5 41.6Q31.6 41.2 31.4 40.9 M31.8 41.6Q31.8 41.4 31.9 41.2" stroke="#ffb445" stroke-width="0.11" opacity="0.45"/>
                <path d="M34 42.9Q34.2 42.6 34.1 42.4 M35.2 43.8Q35.4 43.6 35.4 43.2 M35.8 44.4Q36 44.4 36.1 44.1 M38.6 48.4Q38.7 48.2 39 48.2 M39.1 49.3Q39.4 49.1 39.7 49.1 M39.4 49.8Q39.6 49.7 39.6 49.5 M40.2 52Q40.5 52.2 40.8 52.2 M40.3 52.4Q40.6 52.3 40.9 52.2 M40.5 53.2Q40.7 53.3 41 53.2 M40.5 53.6Q40.8 53.4 41 53.6 M40.5 53.8Q40.7 53.5 41.1 53.4 M40.6 54.3Q40.8 54.2 41 54 M40.9 56.3Q41.1 56.4 41.4 56.5 M40.9 56.3Q41 56.5 41.3 56.5 M40.1 59.9Q40.1 60.3 40.4 60.5 M39.5 61.2Q39.7 61.1 39.9 61.3" stroke="#f8ae3e" stroke-width="0.11" opacity="0.45"/>
                <path d="M34 42.9Q34 42.4 34 42 M34.6 43.3Q34.8 42.8 34.9 42.3 M37.2 46Q37.4 45.5 37.6 45.1 M39.7 50.3Q40 49.9 40.3 49.5 M40 51.3Q40.4 51.3 40.7 51.4 M40 51.4Q40.5 51.3 40.9 51.1 M40.3 52.4Q40.8 52.2 41.2 52 M40.6 54.3Q41.1 54.4 41.6 54.5 M40.7 57.4Q41.2 57.4 41.7 57.4 M39.2 61.7Q39.5 61.6 39.9 61.6" stroke="#f8ae3e" stroke-width="0.08" opacity="0.32"/>
                <path d="M34 42.9Q34.1 42.5 34.5 42.5 M34.5 43.2Q34.7 43.3 34.8 43.1 M36.8 45.4Q37 45.2 36.9 45 M37.1 45.8Q37.5 45.6 37.5 45.3 M39.2 49.5Q39.3 49.3 39.4 49.2 M40.2 59.8Q40.5 59.9 40.6 59.7 M39.6 61Q39.9 61.2 40 61.5 M39.4 61.3Q39.7 61.3 40 61.4" stroke="#ffbd52" stroke-width="0.11" opacity="0.78"/>
                <path d="M34 42.9Q34.2 42.7 34.2 42.4 M35.7 44.2Q35.7 43.9 36 44 M36.4 44.9Q36.6 44.8 36.6 44.6 M37.2 46Q37.2 45.7 37.5 45.6 M38.3 47.9Q38.5 47.9 38.7 47.9 M38.4 48.1Q38.4 47.8 38.6 47.5 M38.5 48.3Q38.8 48.1 39.1 48.2 M38.8 48.8Q39 48.6 39.4 48.7 M39.5 50Q39.8 49.8 39.7 49.5 M40.4 53Q40.6 52.8 40.9 52.7 M40.6 58.3Q40.6 58.5 41 58.5 M40.4 59.2Q40.6 59.3 40.6 59.5 M39.8 60.7Q40.1 60.7 40.4 60.9 M39.2 61.7Q39.4 62 39.8 61.9" stroke="#ffca6b" stroke-width="0.07" opacity="0.45"/>
                <path d="M34.2 43Q34.3 42.8 34.5 42.6 M36.1 44.7Q36.2 44.5 36.3 44.4 M37.2 46Q37.5 45.9 37.4 45.7 M39.4 49.8Q39.4 49.6 39.6 49.5 M39.5 50Q39.6 49.8 39.8 49.7 M40.1 51.6Q40.2 51.5 40.3 51.3 M40.7 54.7Q40.9 54.9 41.1 54.7 M40.8 55.1Q41 55 41.3 55.1 M40.7 57.3Q40.9 57.1 41.1 57.3 M40.5 58.8Q40.7 58.6 41.1 58.8 M40.4 59.2Q40.6 59.4 40.8 59.2" stroke="#f8ae3e" stroke-width="0.09" opacity="0.45"/>
                <path d="M34.2 43Q34.3 42.6 34.6 42.5 M38.6 48.4Q38.8 48.2 39.1 48.1 M39.4 49.8Q39.6 49.6 39.7 49.3 M39.6 50.1Q39.9 50.1 39.9 49.8 M39.7 50.5Q40 50.6 40.3 50.7 M39.8 50.9Q40.1 50.9 40.4 50.7 M39.9 51.1Q40.2 51.1 40.3 50.9 M40.1 51.6Q40.4 51.7 40.6 51.5 M39.7 60.8Q39.9 61 40.2 61.2" stroke="#ffca6b" stroke-width="0.09" opacity="0.78"/>
                <path d="M34.2 43Q34.3 42.9 34.5 42.7 M36.9 45.5Q37 45.4 37.1 45.2 M37.6 46.7Q37.9 46.6 37.9 46.4 M37.8 47Q38 46.9 38.2 46.6 M38.2 47.7Q38.4 47.8 38.6 47.7 M38.6 48.4Q38.7 48.2 39 48.1 M39 49.1Q39.2 49.3 39.5 49.1 M39.6 50.1Q39.8 49.9 40.1 49.9 M40 51.4Q40.3 51.4 40.5 51.4 M40.2 52Q40.5 51.9 40.9 52 M40.4 52.6Q40.7 52.6 40.9 52.4 M40.7 54.9Q40.9 54.8 41 54.8 M40.9 56.1Q41.2 56 41.5 56 M40.9 56.5Q41.1 56.4 41.3 56.4 M40.5 58.6Q40.8 58.8 41.1 58.9 M40.5 58.8Q40.7 58.9 40.8 59.1 M39.7 60.8Q39.9 60.9 40.1 61" stroke="#f8ae3e" stroke-width="0.09" opacity="0.78"/>
                <path d="M34.3 43.1Q34.2 42.8 34.4 42.6 M34.9 43.6Q35.1 43.5 35.3 43.5 M35.8 44.4Q36 44.2 36.2 44.2 M36.2 44.8Q36.5 44.8 36.7 44.5 M40.5 53.2Q40.7 53.1 40.9 53 M40.6 53.9Q40.9 53.9 41.1 53.6 M40.6 54.5Q40.8 54.3 41.1 54.1 M40.8 55.3Q41 55.1 41.3 55 M40.9 55.9Q41 55.7 41.3 55.8 M40.6 57.9Q40.9 57.9 41.2 57.8 M40.3 59.4Q40.6 59.6 40.9 59.6 M40.3 59.6Q40.3 59.9 40.7 59.8" stroke="#ffca6b" stroke-width="0.11" opacity="0.45"/>
                <path d="M34.3 43.1Q34.4 42.8 34.7 42.8 M35.2 43.8Q35.1 43.7 35.3 43.4 M35.5 44.1Q35.7 43.8 36 43.8 M37.7 46.9Q38 46.8 38.2 46.7 M37.8 47Q38 47 38.2 46.9 M38 47.4Q38.2 47.5 38.4 47.3 M40.3 52.4Q40.6 52.5 40.9 52.5 M40.5 53.2Q40.8 53 40.9 52.7 M40.5 53.8Q40.8 53.7 40.9 53.6 M40.9 56.3Q41.1 56.2 41.4 56 M40.9 56.5Q41.1 56.5 41.3 56.4 M40.7 57.1Q41.1 57.1 41 57.3 M40.6 57.9Q40.9 58 41 58.2 M40.5 58.6Q40.9 58.7 41.1 59 M40.3 59.6Q40.6 59.6 40.6 59.9 M39.9 60.5Q40.1 60.7 40.3 61 M39.4 61.3Q39.5 61.6 39.6 61.8" stroke="#ffbd52" stroke-width="0.07" opacity="0.78"/>
                <path d="M34.3 43.1Q34.2 42.8 34.4 42.6 M35.9 44.5Q36.1 44.3 36.3 44.4 M36.2 44.8Q36.4 44.6 36.4 44.4 M38.7 48.6Q39 48.7 39.2 48.5 M40 51.3Q40.3 51.3 40.5 51.3 M40.3 52.2Q40.3 51.9 40.6 51.8 M40.8 55.1Q41.1 55.1 41.4 55.2 M40.9 56.1Q41 56.3 41.2 56.2 M40.8 56.9Q41 56.8 41.2 56.9 M40.8 56.9Q41 57.1 41.3 57.2 M40.4 59Q40.8 58.9 41 59.1" stroke="#ffca6b" stroke-width="0.07" opacity="0.62"/>
                <path d="M34.5 43.2Q34.6 42.9 34.9 42.8 M35.1 43.7Q35.4 43.7 35.6 43.5 M35.9 44.5Q36 44.3 36.2 44.2 M36.5 45.1Q36.7 45 36.8 44.8 M37 45.7Q37.2 45.6 37.4 45.5 M37.3 46.2Q37.5 45.9 37.7 46.1 M39.8 50.7Q40.1 50.7 40.2 50.8 M40.5 53.8Q40.7 53.5 41 53.7 M40.6 54.1Q40.8 54 41.1 54.1 M40.5 58.5Q40.8 58.5 41 58.3 M40.4 59Q40.7 59 40.8 59.3 M40 60.3Q40 60.5 40.3 60.6 M39.5 61.2Q39.8 61.2 40.1 61.4" stroke="#ffbd52" stroke-width="0.11" opacity="0.45"/>
                <path d="M34.5 43.2Q34.6 43.1 34.8 43 M34.6 43.3Q34.9 43.1 34.9 42.8 M34.8 43.5Q35 43.2 35.3 43.3 M37.7 46.9Q37.9 46.7 38 46.5 M38.8 48.8Q38.9 48.6 39.1 48.7 M38.9 49Q39.1 49 39.3 49 M40.4 52.6Q40.6 52.6 40.9 52.7 M40.4 53Q40.7 53 41 52.9 M40.6 54.5Q40.9 54.7 41.3 54.8 M40.7 57.3Q40.9 57 41.2 57 M40.7 57.3Q40.9 57.5 41.1 57.7 M40 60.3Q40.2 60.1 40.6 60.2 M39.6 61Q39.9 61.1 40 61.3 M39.3 61.5Q39.6 61.6 39.8 61.8" stroke="#ffca6b" stroke-width="0.11" opacity="0.62"/>
                <path d="M34.6 43.3Q34.6 43 34.9 42.9 M37.9 47.2Q38.1 46.9 38.4 47 M38 47.4Q38.1 47.6 38.4 47.4 M38.1 47.6Q38.2 47.4 38.3 47.3 M38.5 48.3Q38.6 48 38.9 48.1 M39.6 50.1Q39.9 50 40.2 50.2 M39.7 50.3Q39.8 50.1 40.1 49.9 M40.2 51.8Q40.5 51.8 40.5 51.6 M39.9 60.5Q40 60.7 40.3 60.7 M39.3 61.5Q39.4 61.6 39.6 61.8" stroke="#f8ae3e" stroke-width="0.07" opacity="0.62"/>
                <path d="M34.6 43.3Q34.9 43.1 35 42.7 M37.1 45.8Q37.2 45.6 37.4 45.4 M37.1 45.8Q37.3 45.6 37.3 45.3 M37.3 46.2Q37.4 45.8 37.7 45.7 M37.4 46.3Q37.7 46.1 37.9 46.2 M38.1 47.6Q38.3 47.6 38.6 47.7 M39.9 51.1Q40.2 51 40.2 50.7 M40 51.4Q40.3 51.5 40.5 51.4 M40.4 52.8Q40.6 52.7 40.8 52.8 M40.6 53.9Q40.8 53.7 41.1 53.7 M40.6 58.1Q40.8 57.9 41 58.1 M40.6 58.1Q40.8 58.2 41 58.4 M40.6 58.3Q40.7 58.4 40.9 58.5 M40.3 59.4Q40.5 59.7 40.8 59.7 M40 60.1Q40.1 60.4 40.4 60.5 M39.8 60.7Q40.1 60.8 40.4 60.6" stroke="#f8ae3e" stroke-width="0.07" opacity="0.78"/>
                <path d="M34.8 43.5Q34.7 43.2 34.9 43 M36.1 44.7Q36.1 44.4 36.2 44 M36.8 45.4Q36.8 45.1 37 45 M37 45.7Q36.9 45.4 37.2 45.3 M37.7 46.9Q37.9 46.9 38.1 46.8 M40.9 55.9Q41.2 55.9 41.4 55.8 M40 60.1Q40.3 60.3 40.5 60.5 M40 60.1Q40 60.3 40.3 60.4" stroke="#ffbd52" stroke-width="0.09" opacity="0.62"/>
                <path d="M34.8 43.5Q34.9 43.1 35 42.8 M37.8 47Q38.3 46.9 38.9 46.8 M38.3 47.9Q38.8 47.8 39.3 47.7 M39.2 49.5Q39.4 49 39.6 48.6 M39.8 50.7Q40.1 50.4 40.4 50.1 M39.7 60.8Q40.1 61.1 40.6 61.3 M39.6 61Q39.8 61.3 40.1 61.5 M39.4 61.3Q39.5 61.8 39.5 62.3 M39.4 61.3Q39.9 61.4 40.4 61.5" stroke="#ffbd52" stroke-width="0.08" opacity="0.32"/>
                <path d="M34.8 43.5Q34.8 43.2 35 43.1 M35.4 44Q35.7 43.8 35.6 43.5 M35.4 44Q35.6 43.9 35.9 43.8 M37.2 46Q37.4 45.9 37.6 46 M39.3 49.6Q39.5 49.8 39.8 49.7 M40.5 53.4Q40.7 53.3 40.9 53.2 M40.5 53.6Q40.7 53.8 41 53.8 M40.5 53.6Q40.7 53.4 40.9 53.4 M40.7 54.7Q40.8 54.5 41.1 54.5 M40.9 56.5Q41.2 56.6 41.5 56.4 M40.7 57.1Q40.9 57.2 41.1 57.5 M40.7 57.1Q41 57.1 41 57.3 M40.7 57.4Q40.8 57.3 41.1 57.3 M40.6 58.3Q40.8 58.4 41 58.3 M40.5 58.6Q40.8 58.7 41.1 58.7 M39.2 61.7Q39.4 61.4 39.8 61.6" stroke="#ffca6b" stroke-width="0.07" opacity="0.78"/>
                <path d="M34.8 43.5Q35.1 43.1 35.5 42.8 M35.7 44.2Q35.9 43.9 36.2 43.6 M35.8 44.4Q35.9 44 35.9 43.7 M38.3 47.9Q38.6 48 39 48.1 M38.4 48.1Q38.7 47.7 39 47.3 M38.4 48.1Q38.8 47.7 39.2 47.4 M39.8 50.9Q40.3 50.7 40.7 50.5 M40.6 54.5Q41 54.8 41.4 55 M39.8 60.7Q40.2 60.7 40.7 60.8 M39.7 60.8Q40.1 61.2 40.5 61.6" stroke="#ffca6b" stroke-width="0.08" opacity="0.32"/>
                <path d="M34.9 43.6Q35.2 43.6 35.3 43.3 M35.8 44.4Q35.8 44.2 36 44 M36.5 45.1Q36.8 44.9 36.7 44.7 M38.2 47.7Q38.4 47.5 38.4 47.3 M38.2 47.7Q38.3 47.5 38.5 47.4 M38.4 48.1Q38.6 48 38.8 47.8 M39.1 49.3Q39.3 49.4 39.7 49.3 M40.9 55.7Q41.1 55.9 41.4 55.7 M40.2 59.8Q40.4 59.6 40.6 59.8 M39.6 61Q39.8 61 40 61.2" stroke="#ffca6b" stroke-width="0.11" opacity="0.78"/>
                <path d="M34.9 43.6Q34.9 43.3 35.2 43.3 M36.7 45.2Q36.7 45 36.8 44.7 M38 47.4Q38.2 47.2 38.4 47 M39.2 49.5Q39.4 49.4 39.5 49.3 M39.8 50.7Q39.9 50.5 40.1 50.3 M39.8 50.7Q39.8 50.4 40.1 50.2 M40.7 54.9Q40.9 55.1 41.1 55.1 M40.6 58.1Q40.6 57.9 40.9 57.9" stroke="#ffbd52" stroke-width="0.09" opacity="0.78"/>
                <path d="M35.1 43.7Q35.2 43.4 35.3 43.2 M35.5 44.1Q35.7 43.8 36 43.7 M35.5 44.1Q35.7 44 35.8 43.8 M35.7 44.2Q35.9 44 35.7 43.7 M36.2 44.8Q36.5 44.9 36.8 44.7 M37.3 46.2Q37.4 45.9 37.6 45.7 M37.4 46.3Q37.7 46.2 37.6 46 M37.5 46.5Q37.5 46.2 37.8 45.9 M37.6 46.7Q37.7 46.4 38 46.2 M37.9 47.2Q38.1 47 38.2 46.8 M38.9 49Q39.1 48.9 39.4 49 M38.9 49Q38.8 48.8 39.1 48.6 M39.7 50.3Q39.8 50.1 40.1 49.9 M39.7 50.5Q40 50.6 40.3 50.7 M39.8 50.9Q40.1 50.8 40.4 50.8 M40.8 55.3Q41.1 55.5 41.4 55.4 M40.8 55.5Q41.2 55.4 41.3 55.1 M40.5 58.5Q40.8 58.3 41.1 58.4" stroke="#f8ae3e" stroke-width="0.09" opacity="0.62"/>
                <path d="M35.1 43.7Q35.4 43.4 35.7 43.5 M38.3 47.9Q38.6 47.9 38.9 47.9 M39.8 50.9Q40 50.8 40.2 50.8 M40.3 52.2Q40.5 52.1 40.5 51.9 M40.4 52.8Q40.5 53 40.9 53" stroke="#ffbd52" stroke-width="0.07" opacity="0.62"/>
                <path d="M35.2 43.8Q35.4 43.5 35.5 43.2 M35.7 44.2Q35.8 44.1 36 44 M36.8 45.4Q37 45.1 37 44.8 M37.8 47Q38.1 46.9 38.1 46.6 M39.2 49.5Q39.5 49.3 39.4 49 M40.7 54.7Q40.9 55 41.2 54.9 M40.7 54.9Q41.1 55 41.4 54.7 M40.8 56.7Q41.1 56.7 41.3 56.5 M40.6 57.7Q40.9 57.5 41.3 57.5 M40.5 58.5Q40.8 58.4 41.1 58.4" stroke="#ffbd52" stroke-width="0.11" opacity="0.62"/>
                <path d="M35.4 44Q35.4 43.6 35.7 43.4 M36.4 44.9Q36.4 44.7 36.5 44.5 M36.9 45.5Q37.2 45.3 37.4 45 M37.5 46.5Q37.8 46.6 38.1 46.6 M37.5 46.5Q37.6 46.3 37.8 46.2 M38.3 47.9Q38.5 48 38.6 47.8 M39.1 49.3Q39.4 49.3 39.7 49.1 M40 51.3Q40.3 51.2 40.3 50.9 M40.2 52Q40.5 51.9 40.6 51.6 M40.3 52.2Q40.6 52.1 40.8 52.3 M40.5 53.4Q40.6 53.6 40.9 53.6 M40.8 55.5Q41 55.8 41.3 55.6 M40.8 55.5Q41.1 55.4 41.5 55.3 M40.9 55.9Q41.2 56 41.3 55.7 M40.8 56.7Q41 57 41.3 56.9 M40.7 57.4Q40.9 57.4 41.1 57.5 M40.3 59.4Q40.5 59.5 40.7 59.5 M39.7 60.8Q39.8 61.1 40.1 61.2" stroke="#ffbd52" stroke-width="0.09" opacity="0.45"/>
                <path d="M35.9 44.5Q36 44.3 36.2 44.2 M36.7 45.2Q36.7 44.9 36.9 44.7 M36.9 45.5Q37.1 45.6 37.3 45.4 M39.7 50.3Q39.9 50.2 40.1 50 M40.2 51.8Q40.3 51.6 40.5 51.6 M40.3 52.4Q40.7 52.3 40.9 52.5 M40.4 52.6Q40.6 52.4 40.8 52.3 M40.4 52.8Q40.5 52.5 40.8 52.5 M40.6 54.1Q40.8 54.1 41.1 54.1 M40.6 54.3Q40.9 54.4 41.2 54.3 M40.7 57.4Q40.9 57.5 41.2 57.5 M40.4 59.2Q40.7 59.1 40.9 59.4 M40.2 59.8Q40.4 59.7 40.7 59.8 M40 60.3Q40.2 60.6 40.5 60.6" stroke="#f8ae3e" stroke-width="0.07" opacity="0.45"/>
                <path d="M36.1 44.7Q36.1 44.5 36.1 44.3 M36.4 44.9Q36.6 44.7 36.8 44.6 M36.7 45.2Q36.9 45.2 37.1 45.1 M38.4 48.1Q38.5 47.8 38.8 47.6 M38.5 48.3Q38.7 48 38.8 47.7 M38.7 48.6Q38.7 48.3 38.9 48 M39 49.1Q39.1 48.9 39.4 48.8 M40 51.4Q40.3 51.5 40.4 51.3 M40.5 53.4Q40.7 53.2 40.9 53 M40.4 59Q40.4 59.3 40.7 59.3 M39.9 60.5Q40 60.7 40.2 60.6" stroke="#f8ae3e" stroke-width="0.11" opacity="0.62"/>
                <path d="M36.5 45.1Q36.7 45.1 36.8 44.8 M37.4 46.3Q37.6 46.4 37.8 46.3 M38.1 47.6Q38.3 47.7 38.6 47.7 M40 51.3Q40.2 51.3 40.4 51.3 M40.6 54.3Q40.7 54.1 41 54.1 M40.9 55.7Q41 55.5 41.3 55.6 M40.8 56.7Q41.1 56.7 41.2 57 M40.5 58.8Q40.8 59 41.1 58.8 M40.1 59.9Q40.4 60.1 40.6 59.9 M40.1 59.9Q40.4 59.9 40.7 59.8 M39.5 61.2Q39.5 61.4 39.8 61.6 M39.2 61.7Q39.4 61.7 39.6 61.7" stroke="#f8ae3e" stroke-width="0.11" opacity="0.78"/>
                <path d="M37 45.7Q37.2 45.6 37.4 45.5 M37.6 46.7Q37.9 46.7 38.2 46.4 M37.9 47.2Q38.2 47.1 38.4 47.1 M38.8 48.8Q39.1 48.9 39.3 48.6 M39.3 49.6Q39.6 49.7 39.9 49.4 M39.5 50Q39.7 49.8 40 49.6 M39.9 51.1Q40.2 50.9 40.3 51.1 M40.2 51.8Q40.5 51.8 40.6 51.5 M40.4 53Q40.6 53.1 40.8 53 M40.6 53.9Q40.8 53.8 41 53.6 M40.8 55.3Q41.1 55.3 41.2 55.5 M40.9 55.7Q41.1 55.8 41.2 55.9 M40.6 57.7Q40.8 57.5 41 57.6 M40.6 57.7Q40.7 57.4 41 57.5 M40.6 57.9Q40.8 58 40.9 58.1 M39.4 61.3Q39.7 61.4 39.8 61.7 M39.3 61.5Q39.5 61.7 39.8 61.6" stroke="#ffca6b" stroke-width="0.09" opacity="0.62"/>
                <path d="M38.7 48.6Q38.9 48.4 39.2 48.5 M39.7 50.5Q40 50.4 40.3 50.4 M40.1 51.6Q40.3 51.5 40.4 51.4 M40.6 54.1Q40.8 54 41.1 53.9 M40.6 54.5Q40.8 54.8 41.2 54.7 M40.9 56.1Q41.2 56.2 41.5 56.4 M40.3 59.6Q40.6 59.7 40.9 59.6" stroke="#ffbd52" stroke-width="0.07" opacity="0.45"/>
                <path d="M39 49.1Q39 48.8 39.3 48.9 M39.3 49.6Q39.5 49.5 39.7 49.4 M40.8 55.1Q41 55.1 41.3 55 M40.8 56.9Q41 56.6 41.4 56.7 M39.8 60.7Q40.1 60.7 40.2 61" stroke="#ffca6b" stroke-width="0.09" opacity="0.45"/>
                <path d="M12.7 65.1Q12.6 64.7 12.4 64.3 M11.3 64.4Q11.4 64 11.6 63.6 M9.9 63.4Q10.3 63.2 10.6 62.9 M24.2 64.4Q24.2 63.9 24.4 63.6 M19.2 63.7Q19.2 63.4 18.9 63.2" stroke="#fbdab3" stroke-width="0.15" opacity="0.3"/>
                <path d="M8.9 62.1Q9.4 61.9 9.8 61.6 M35.9 64.5Q35.7 64.2 35.6 63.7 M34.3 64.1Q34.5 64 34.7 63.6 M32.6 63.9Q32.5 63.6 32.4 63.4 M30.9 64.1Q31.2 63.7 31.2 63.3 M20.9 64Q21.3 63.6 21.5 63.2 M17.6 64.2Q17.3 63.8 17.1 63.4" stroke="#f8d5aa" stroke-width="0.15" opacity="0.3"/>
                <path d="M8.4 60.5Q8.8 60.7 9 60.7 M8.1 58.8Q8.6 58.8 8.8 58.7 M8.1 57.1Q8.4 57 8.6 56.9 M8.2 53.7Q8.5 53.7 9 53.8 M9.2 50.5Q9.4 50.7 9.6 51 M10.1 49.2Q10.4 49.5 10.7 49.8 M11.1 47.9Q11.7 48.1 12 48.2 M12.3 46.7Q12.3 46.9 12.5 47.2 M13.3 45.4Q13.6 45.5 14.1 45.7" stroke="#e88524" stroke-width="0.15" opacity="0.3"/>
                <path d="M8.1 55.4Q8.3 55.6 8.6 55.8 M8.6 52.1Q9 52.2 9.2 52.1" stroke="#d6791c" stroke-width="0.15" opacity="0.3"/>
                <path d="M14.6 44.3Q14.9 44.9 15 45.2 M20.8 41.8Q20.6 42.2 20.4 42.3 M22.4 42.2Q22.4 42.6 22.3 43 M27 42.5Q27 42.9 27.2 43 M30.1 41.4Q30.1 41.7 30 42.1 M31.8 41.5Q31.7 41.9 31.7 42.3 M33.3 42.3Q33.1 42.7 32.9 43.2" stroke="#e58c28" stroke-width="0.15" opacity="0.3"/>
                <path d="M16 43.4Q16 43.6 16 44 M17.6 42.6Q17.6 43 17.5 43.2 M19.1 42Q19.4 42.3 19.5 42.8 M24 42.7Q23.9 43 24 43.5 M25.5 43.4Q25.7 43.9 25.9 44.4 M28.5 41.9Q28.5 42.4 28.6 42.7" stroke="#f69c34" stroke-width="0.15" opacity="0.3"/>
                <path d="M34.6 43.2Q34.3 43.4 34 43.5 M37 45.6Q36.8 45.7 36.3 45.9 M40.8 54.9Q40.4 54.9 40 55 M40.9 56.5Q40.4 56.5 40.1 56.2 M40.2 59.8Q39.7 59.5 39.5 59.2" stroke="#f7b04a" stroke-width="0.15" opacity="0.3"/>
                <path d="M35.9 44.4Q35.5 44.5 35.2 44.8 M37.9 47Q37.7 47.1 37.4 47.1 M38.7 48.5Q38.3 48.6 38 48.6 M39.6 50Q39.3 50 39 50.1 M40.2 51.6Q40 51.8 39.7 52.1 M40.5 53.2Q40.2 53.4 39.7 53.7 M40.6 58.2Q40.3 58.2 40 58.1 M39.5 61.3Q39.2 61.1 39.1 60.7" stroke="#ffc468" stroke-width="0.15" opacity="0.3"/>
                <path d="M38.5 62.7Q38.4 62.4 37.9 62.2 M37.4 63.9Q37 63.6 36.6 63.3 M29.3 64.2Q29.4 63.6 29.4 63.3 M27.6 64.6Q27.6 64.2 27.6 63.8 M25.9 64.5Q26 64.1 26 63.9 M22.6 64.2Q22.3 63.8 22.2 63.5 M16.1 64.9Q15.8 64.6 15.7 64.2 M14.4 65Q14.3 64.7 14.5 64.4" stroke="#f2c794" stroke-width="0.15" opacity="0.3"/>
                </g>
                            </g>
                            <g transform="translate(22.81 60.18) rotate(20)"><ellipse cx=".05" cy=".2" rx="1.71" ry="1.41" fill="#5e3622" opacity=".26" filter="url(#mpct-b06)"/><ellipse cx="0" cy="0" rx="1.38" ry="1.14" fill="url(#mpct-eye)"/><ellipse cx="0.36" cy="-0.52" rx="0.72" ry="0.34" fill="#c48f76" opacity=".5" filter="url(#mpct-b04)"/><ellipse cx="0.61" cy="-0.66" rx="0.3" ry="0.18" fill="#e3b89f" opacity=".35" filter="url(#mpct-b04)"/><ellipse cx="-0.33" cy="0.66" rx="1.03" ry="0.43" fill="#2f1812" opacity=".42" filter="url(#mpct-b04)"/></g>
                            <g transform="translate(31.03 60.05) rotate(0)"><ellipse cx=".05" cy=".2" rx="1.56" ry="1.69" fill="#5e3622" opacity=".26" filter="url(#mpct-b06)"/><ellipse cx="0" cy="0" rx="1.26" ry="1.36" fill="url(#mpct-eye)"/><ellipse cx="0.33" cy="-0.63" rx="0.66" ry="0.41" fill="#c48f76" opacity=".5" filter="url(#mpct-b04)"/><ellipse cx="0.55" cy="-0.79" rx="0.28" ry="0.22" fill="#e3b89f" opacity=".35" filter="url(#mpct-b04)"/><ellipse cx="-0.3" cy="0.79" rx="0.95" ry="0.52" fill="#2f1812" opacity=".42" filter="url(#mpct-b04)"/></g>
                            <g class="mpct-mouth"><path d="M25.64 60.27 C25.56 60.63 25.92 60.91 26.32 60.87 C26.66 60.84 26.92 60.47 27.14 60.21 C27.36 60.47 27.62 60.84 27.96 60.87 C28.36 60.91 28.72 60.63 28.64 60.27" fill="none" stroke="#4a2a20" stroke-width="0.68" stroke-linecap="round" stroke-linejoin="round" opacity=".42" transform="translate(0 .12)" filter="url(#mpct-b04)"/><path d="M25.64 60.27 C25.56 60.63 25.92 60.91 26.32 60.87 C26.66 60.84 26.92 60.47 27.14 60.21 C27.36 60.47 27.62 60.84 27.96 60.87 C28.36 60.91 28.72 60.63 28.64 60.27" fill="none" stroke="#633a2d" stroke-width="0.54" stroke-linecap="round" stroke-linejoin="round"/><path d="M25.64 60.27 C25.56 60.63 25.92 60.91 26.32 60.87 C26.66 60.84 26.92 60.47 27.14 60.21 C27.36 60.47 27.62 60.84 27.96 60.87 C28.36 60.91 28.72 60.63 28.64 60.27" fill="none" stroke="#a06a55" stroke-width="0.17" stroke-linecap="round" opacity=".42" transform="translate(0 -.1)"/></g>
                        </g>

                        <!-- 头顶金色小挂环（卡在两只小耳朵的凹口里） -->
                        <g id="mp-ct-eyelet">
                            <circle cx="24.9" cy="44" r="1.15" fill="none" stroke="#2c1a10" stroke-opacity=".45" stroke-width="1.35"/>
                            <circle cx="24.9" cy="44" r="1.15" fill="none" stroke="url(#mpct-metal)" stroke-width=".78"/>
                            <path d="M23.95 43.4 A1.15 1.15 0 0 1 25.3 42.8" stroke="#fff8df" stroke-width=".28" stroke-linecap="round" opacity=".72"/>
                        </g>
                    </g>
                </svg>
                <!-- 一二（白色小熊·坐姿手办 3D 建模复刻 v11）：大福/馒头脸 + 头顶两侧斜坡深棕圆耳 + 大额头低位豆豆眼 ω嘴 + 贴脸颊的大圆粉腮红 + 深棕领巾 + 正下方两粒并排紧挨的小圆胖领结豆 + 坐姿身体底部两只圆拱半椭圆小白爪（照实物正面图：圆鼓鼓的拱形小爪，与肚皮同色不突兀、外侧软折痕+中间竖直爪沟，底部轮廓为椭圆弧不是平线、每只爪有一道清晰的 U 形弧轮廓线与用户画的黄线一致，阴影更轻、两只深棕小脚改为往下垂的内八水滴蛋形）+ 嵌在身体两侧下角的两颗斜贴深棕小椭圆豆豆脚 -->
                <svg class="mp-charm mp-charm-yier" viewBox="0 0 48 120" aria-hidden="true" hidden>
                    <defs>
                        <radialGradient id="mpyr-head" cx=".37" cy=".26" r=".95">
                            <stop offset="0" stop-color="#ffffff"/><stop offset=".42" stop-color="#fdfaf5"/>
                            <stop offset=".74" stop-color="#f6efe6"/><stop offset=".92" stop-color="#e9dccf"/><stop offset="1" stop-color="#dccbb8"/>
                        </radialGradient>
                        <radialGradient id="mpyr-body" cx=".36" cy=".22" r=".95">
                            <stop offset="0" stop-color="#fffefc"/><stop offset=".38" stop-color="#fbf7f0"/>
                            <stop offset=".72" stop-color="#f3eadf"/><stop offset=".9" stop-color="#e7dacb"/><stop offset="1" stop-color="#d8c6b3"/>
                        </radialGradient>
                        <radialGradient id="mpyr-paw" cx=".38" cy=".2" r=".95">
                            <stop offset="0" stop-color="#fdfaf5"/><stop offset=".42" stop-color="#f9f3ea"/>
                            <stop offset=".76" stop-color="#f1e7d9"/><stop offset="1" stop-color="#e4d5c2"/>
                        </radialGradient>
                        <radialGradient id="mpyr-ear" cx=".36" cy=".26" r=".92">
                            <stop offset="0" stop-color="#946149"/><stop offset=".3" stop-color="#7c4e3b"/>
                            <stop offset=".62" stop-color="#643c2d"/><stop offset=".86" stop-color="#4e2c21"/><stop offset="1" stop-color="#3c2019"/>
                        </radialGradient>
                        <radialGradient id="mpyr-eye" cx=".38" cy=".3" r=".85">
                            <stop offset="0" stop-color="#6d4637"/><stop offset=".42" stop-color="#4f2e23"/>
                            <stop offset=".85" stop-color="#341c15"/><stop offset="1" stop-color="#2b1611"/>
                        </radialGradient>
                        <linearGradient id="mpyr-ribbon" x1=".1" y1="0" x2=".8" y2="1">
                            <stop offset="0" stop-color="#7a503f"/><stop offset=".35" stop-color="#5f3a2c"/>
                            <stop offset=".75" stop-color="#4c2c22"/><stop offset="1" stop-color="#3a2019"/>
                        </linearGradient>
                        <radialGradient id="mpyr-foot" cx=".3" cy=".24" r=".92">
                            <stop offset="0" stop-color="#a36c54"/><stop offset=".28" stop-color="#8b5944"/>
                            <stop offset=".58" stop-color="#744435"/><stop offset=".82" stop-color="#5c3528"/><stop offset="1" stop-color="#47261e"/>
                        </radialGradient>
                        <radialGradient id="mpyr-bead" cx=".34" cy=".26" r=".86">
                            <stop offset="0" stop-color="#fff6e0"/><stop offset=".28" stop-color="#f5dcaa"/>
                            <stop offset=".58" stop-color="#dcb173"/><stop offset=".84" stop-color="#aa7c45"/><stop offset="1" stop-color="#704c28"/>
                        </radialGradient>
                        <linearGradient id="mpyr-metal" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stop-color="#fff5da"/><stop offset=".24" stop-color="#eac888"/>
                            <stop offset=".5" stop-color="#a97b3f"/><stop offset=".76" stop-color="#e8c380"/><stop offset="1" stop-color="#7d572c"/>
                        </linearGradient>
                        <filter id="mpyr-blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="1.5"/></filter>
                        <filter id="mpyr-blur1" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="1.0"/></filter>
                        <filter id="mpyr-blur2" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation=".72"/></filter>
                        <filter id="mpyr-blur3" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation=".48"/></filter>
                        <clipPath id="mpyr-headClip"><path d="M24.00 45.00 C29.20 45.00 35.30 47.30 37.90 50.30 C41.80 54.80 45.00 59.60 45.00 72.30 C45.00 76.40 41.20 78.90 37.80 79.15 C33.60 79.20 28.60 79.20 24.00 79.20 C19.40 79.20 14.40 79.20 10.20 79.15 C6.80 78.90 3.00 76.40 3.00 72.30 C3.00 59.60 6.20 54.80 10.10 50.30 C12.70 47.30 18.80 45.00 24.00 45.00 Z"/></clipPath>
                        <clipPath id="mpyr-bodyClip"><path d="M11.6 78.8 C10.5 82.4 9.35 86.8 9.05 90.4 C8.90 92.0 9.55 93.35 11.35 93.5 C11.35 94.55 13.9 94.95 17.9 94.95 C20.7 94.95 23.2 94.15 24.0 92.85 C24.8 94.15 27.3 94.95 30.1 94.95 C34.1 94.95 36.65 94.55 36.65 93.5 C38.45 93.35 39.10 92.0 38.95 90.4 C38.65 86.8 37.5 82.4 36.4 78.8 Z"/></clipPath>
                        <clipPath id="mpyr-footClip"><ellipse cx="0" cy="0" rx="2.8" ry="3.45"/></clipPath>
                    </defs>

                    <!-- 拉长时才露出的焦糖色细绳（静止 opacity=0） -->
                    <path id="mp-yr-cord" d="" fill="none" stroke="#a97a42" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
                    <path id="mp-yr-cord-hl" d="" fill="none" stroke="#fbe7c0" stroke-width=".26" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>

                    <!-- 焦糖奶油小珠链：顶环 + 13 颗小圆珠，都跟着物理绳曲线 -->
                    <g id="mp-yr-chain-rig">
                        <g class="mp-yr-chain" data-cy="5.4">
                            <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="#3a2414" stroke-opacity=".34" stroke-width="2.2"/>
                            <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="url(#mpyr-metal)" stroke-width="1.52"/>
                            <path d="M21.86 4.64 A2.6 2.6 0 0 1 24.56 2.8" stroke="#fffbea" stroke-width=".42" stroke-linecap="round" opacity=".78"/>
                            <path d="M26.14 6.8 A2.6 2.6 0 0 1 23.34 7.88" stroke="#5c3c18" stroke-width=".35" stroke-linecap="round" opacity=".5"/>
                        </g>
                        <g class="mp-yr-chain" data-cy="9.4"><circle cx="24" cy="9.4" r="1.5" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.5" cy="8.88" rx=".5" ry=".34" fill="#fff" opacity=".78"/></g>
                        <g class="mp-yr-chain" data-cy="12.1"><circle cx="24" cy="12.1" r="1.46" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.52" cy="11.59" rx=".49" ry=".33" fill="#fff" opacity=".75"/></g>
                        <g class="mp-yr-chain" data-cy="14.8"><circle cx="24" cy="14.8" r="1.42" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.53" cy="14.3" rx=".48" ry=".32" fill="#fff" opacity=".74"/></g>
                        <g class="mp-yr-chain" data-cy="17.5"><circle cx="24" cy="17.5" r="1.39" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.54" cy="17.01" rx=".47" ry=".31" fill="#fff" opacity=".72"/></g>
                        <g class="mp-yr-chain" data-cy="20.2"><circle cx="24" cy="20.2" r="1.35" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.55" cy="19.73" rx=".45" ry=".31" fill="#fff" opacity=".7"/></g>
                        <g class="mp-yr-chain" data-cy="22.9"><circle cx="24" cy="22.9" r="1.31" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.57" cy="22.44" rx=".44" ry=".3" fill="#fff" opacity=".68"/></g>
                        <g class="mp-yr-chain" data-cy="25.6"><circle cx="24" cy="25.6" r="1.28" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.58" cy="25.15" rx=".43" ry=".29" fill="#fff" opacity=".67"/></g>
                        <g class="mp-yr-chain" data-cy="28.3"><circle cx="24" cy="28.3" r="1.24" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.59" cy="27.87" rx=".41" ry=".28" fill="#fff" opacity=".65"/></g>
                        <g class="mp-yr-chain" data-cy="31.0"><circle cx="24" cy="31.0" r="1.2" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.6" cy="30.58" rx=".4" ry=".27" fill="#fff" opacity=".64"/></g>
                        <g class="mp-yr-chain" data-cy="33.6"><circle cx="24" cy="33.6" r="1.16" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.62" cy="33.19" rx=".39" ry=".26" fill="#fff" opacity=".62"/></g>
                        <g class="mp-yr-chain" data-cy="36.2"><circle cx="24" cy="36.2" r="1.13" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.63" cy="35.8" rx=".38" ry=".25" fill="#fff" opacity=".6"/></g>
                        <g class="mp-yr-chain" data-cy="38.8"><circle cx="24" cy="38.8" r="1.09" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.64" cy="38.42" rx=".36" ry=".24" fill="#fff" opacity=".58"/></g>
                        <g class="mp-yr-chain" data-cy="41.3"><circle cx="24" cy="41.3" r="1.06" fill="url(#mpyr-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.65" cy="40.93" rx=".35" ry=".24" fill="#fff" opacity=".56"/></g>
                    </g>

                    <!-- 一二主体（坐姿手办 3D 建模）：rig 绕重心旋转/平移 -->
                    <g id="mp-yr-rig">
                        <rect id="mp-yr-hit" x="1.5" y="40" width="45" height="58" fill="#fff" fill-opacity="0" pointer-events="all"/>

                        <!-- 深棕圆耳朵：长在大福头上方左右两侧的斜坡上，大半露在头外面 -->
                        <g>
                            <circle cx="9.3" cy="48.27" r="3.82" fill="url(#mpyr-ear)" stroke="#3a2018" stroke-width=".24"/>
                            <ellipse cx="8.14" cy="46.7" rx="1.65" ry=".95" transform="rotate(-30 8.14 46.7)" fill="#fff" opacity=".2" filter="url(#mpyr-blur3)"/>
                        </g>
                        <g>
                            <circle cx="38.7" cy="48.27" r="3.82" fill="url(#mpyr-ear)" stroke="#3a2018" stroke-width=".24"/>
                            <ellipse cx="37.54" cy="46.7" rx="1.65" ry=".95" transform="rotate(-30 37.54 46.7)" fill="#fff" opacity=".2" filter="url(#mpyr-blur3)"/>
                        </g>

                        <!-- 坐姿白色身体：和两只圆鼓鼓前爪一体成型的剪影（底部直接长出两瓣爪子，中间是立体的 U 型爪沟） -->
                        <path d="M11.6 78.8 C10.5 82.4 9.35 86.8 9.05 90.4 C8.90 92.0 9.55 93.35 11.35 93.5 C11.35 94.55 13.9 94.95 17.9 94.95 C20.7 94.95 23.2 94.15 24.0 92.85 C24.8 94.15 27.3 94.95 30.1 94.95 C34.1 94.95 36.65 94.55 36.65 93.5 C38.45 93.35 39.10 92.0 38.95 90.4 C38.65 86.8 37.5 82.4 36.4 78.8 Z" fill="url(#mpyr-body)"/>

                        <!-- 身体与爪子的立体明暗（全部裁进身体轮廓里，不会有贴片边） -->
                        <g clip-path="url(#mpyr-bodyClip)">
                            <!-- 下巴压出的胸口阴影 -->
                            <ellipse cx="24" cy="80.0" rx="13.2" ry="2.6" fill="#ac9681" opacity=".45" filter="url(#mpyr-blur2)"/>
                            <!-- 左上肚皮高光 / 右侧身体暗面 -->
                            <ellipse cx="14.8" cy="86.0" rx="3.8" ry="5.6" transform="rotate(-8 14.8 86.0)" fill="#fff" opacity=".5" filter="url(#mpyr-blur)"/>
                            <ellipse cx="37.9" cy="88.0" rx="3.9" ry="7.2" fill="#cdb9a4" opacity=".5" filter="url(#mpyr-blur)"/>
                            <!-- 底部落地阴影 -->
                            <ellipse cx="24" cy="95.4" rx="15.5" ry="1.7" fill="#b09a84" opacity=".32" filter="url(#mpyr-blur1)"/>
                            <!-- 两侧后脚贴住身体的接触暗部 -->
                            <ellipse cx="12.3" cy="92.6" rx="1.9" ry="2.9" transform="rotate(14 12.3 92.6)" fill="#b39d87" opacity=".24" filter="url(#mpyr-blur1)"/>
                            <ellipse cx="35.7" cy="92.6" rx="1.9" ry="2.9" transform="rotate(-14 35.7 92.6)" fill="#ae9882" opacity=".28" filter="url(#mpyr-blur1)"/>

                            <!-- 左前爪：按用户画的黄色 U 形——每只小爪都是一道清晰的 U 形弧轮廓（外侧往下→圆底→内侧斜着升到正中上端），里面是同色圆鼓爪面 -->
                            <ellipse cx="11.95" cy="92.6" rx="1.15" ry="2.55" transform="rotate(8 11.95 92.6)" fill="#b8a28c" opacity=".18" filter="url(#mpyr-blur1)"/>
                            <path d="M14.55 89.05 C13.65 90.5 13.35 92.25 13.7 93.55 C14.1 94.65 15.55 95.05 17.4 95.05 C19.35 95.05 20.65 94.5 21.75 93.35 C22.95 92.05 23.65 90.6 24.0 89.4 Z" fill="url(#mpyr-paw)"/>
                            <ellipse cx="22.75" cy="92.0" rx=".9" ry="2.0" transform="rotate(28 22.75 92.0)" fill="#dccbb8" opacity=".3" filter="url(#mpyr-blur2)"/>
                            <ellipse cx="14.35" cy="92.4" rx="1.25" ry="2.35" transform="rotate(5 14.35 92.4)" fill="#d9c7b3" opacity=".34" filter="url(#mpyr-blur1)"/>
                            <ellipse cx="17.7" cy="94.78" rx="4.1" ry=".62" fill="#bfa993" opacity=".28" filter="url(#mpyr-blur1)"/>
                            <ellipse cx="17.8" cy="90.35" rx="3.0" ry="1.35" transform="rotate(-3 17.8 90.35)" fill="#fff" opacity=".34" filter="url(#mpyr-blur)"/>
                            <ellipse cx="17.3" cy="90.05" rx="1.9" ry=".5" transform="rotate(-4 17.3 90.05)" fill="#fff" opacity=".26" filter="url(#mpyr-blur3)"/>
                            <path d="M14.55 89.05 C13.65 90.5 13.35 92.25 13.7 93.55 C14.1 94.65 15.55 95.05 17.4 95.05 C19.35 95.05 20.65 94.5 21.75 93.35 C22.95 92.05 23.65 90.6 24.0 89.4" fill="none" stroke="#c4b09c" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" opacity=".26" filter="url(#mpyr-blur2)"/>
                            <path d="M14.55 89.05 C13.65 90.5 13.35 92.25 13.7 93.55 C14.1 94.65 15.55 95.05 17.4 95.05 C19.35 95.05 20.65 94.5 21.75 93.35 C22.95 92.05 23.65 90.6 24.0 89.4" fill="none" stroke="#ab947e" stroke-width=".62" stroke-linecap="round" stroke-linejoin="round" opacity=".48" filter="url(#mpyr-blur3)"/>

                            <!-- 右前爪：镜像的 U 形弧轮廓小爪，光暗比左爪略沉一点 -->
                            <ellipse cx="36.05" cy="92.6" rx="1.15" ry="2.55" transform="rotate(-8 36.05 92.6)" fill="#b39d87" opacity=".22" filter="url(#mpyr-blur1)"/>
                            <path d="M33.45 89.05 C34.35 90.5 34.65 92.25 34.3 93.55 C33.9 94.65 32.45 95.05 30.6 95.05 C28.65 95.05 27.35 94.5 26.25 93.35 C25.05 92.05 24.35 90.6 24.0 89.4 Z" fill="url(#mpyr-paw)"/>
                            <ellipse cx="25.25" cy="92.0" rx=".9" ry="2.0" transform="rotate(-28 25.25 92.0)" fill="#dac8b4" opacity=".33" filter="url(#mpyr-blur2)"/>
                            <ellipse cx="33.65" cy="92.4" rx="1.3" ry="2.4" transform="rotate(-5 33.65 92.4)" fill="#d6c3ae" opacity=".38" filter="url(#mpyr-blur1)"/>
                            <ellipse cx="30.3" cy="94.78" rx="4.1" ry=".62" fill="#baa48e" opacity=".31" filter="url(#mpyr-blur1)"/>
                            <ellipse cx="30.2" cy="90.35" rx="2.9" ry="1.3" transform="rotate(3 30.2 90.35)" fill="#fff" opacity=".27" filter="url(#mpyr-blur)"/>
                            <ellipse cx="30.6" cy="90.05" rx="1.8" ry=".48" transform="rotate(4 30.6 90.05)" fill="#fff" opacity=".2" filter="url(#mpyr-blur3)"/>
                            <path d="M33.45 89.05 C34.35 90.5 34.65 92.25 34.3 93.55 C33.9 94.65 32.45 95.05 30.6 95.05 C28.65 95.05 27.35 94.5 26.25 93.35 C25.05 92.05 24.35 90.6 24.0 89.4" fill="none" stroke="#c4b09c" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" opacity=".29" filter="url(#mpyr-blur2)"/>
                            <path d="M33.45 89.05 C34.35 90.5 34.65 92.25 34.3 93.55 C33.9 94.65 32.45 95.05 30.6 95.05 C28.65 95.05 27.35 94.5 26.25 93.35 C25.05 92.05 24.35 90.6 24.0 89.4" fill="none" stroke="#ab947e" stroke-width=".62" stroke-linecap="round" stroke-linejoin="round" opacity=".52" filter="url(#mpyr-blur3)"/>

                            <!-- 两爪之间的中心细沟：顺着 U 形内弧在正中汇合的窄缝 -->
                            <ellipse cx="24" cy="92.35" rx=".95" ry="2.25" fill="#b8a28c" opacity=".2" filter="url(#mpyr-blur1)"/>
                            <path d="M24 89.65 L24 92.3" fill="none" stroke="#ab947e" stroke-width=".5" stroke-linecap="round" opacity=".28" filter="url(#mpyr-blur3)"/>
                            <ellipse cx="24" cy="94.0" rx="1.45" ry=".52" fill="#b29c86" opacity=".22" filter="url(#mpyr-blur2)"/>
                        </g>

                        <!-- 两只深棕小胖脚：照实物照片——饱满水滴蛋形，往下垂的走势、脚尖朝中间收（内八），嵌在身体两侧下角，底部垂到身体底边以下 -->
                        <ellipse cx="13.05" cy="92.65" rx="2.1" ry="2.85" transform="rotate(-14 13.05 92.65)" fill="#b59e88" opacity=".14" filter="url(#mpyr-blur)"/>
                        <ellipse cx="12.55" cy="92.35" rx="1.7" ry="2.85" transform="rotate(-14 12.55 92.35)" fill="#9c8570" opacity=".2" filter="url(#mpyr-blur2)"/>
                        <ellipse cx="12.75" cy="94.55" rx="1.35" ry=".8" transform="rotate(-14 12.75 94.55)" fill="#a08974" opacity=".16" filter="url(#mpyr-blur2)"/>
                        <ellipse cx="12.8" cy="96.35" rx="2.75" ry=".55" transform="rotate(-8 12.8 96.35)" fill="#3d261d" opacity=".18" filter="url(#mpyr-blur2)"/>
                        <g transform="translate(11.8 92.55) rotate(-14)">
                            <ellipse cx="0" cy="0" rx="2.8" ry="3.45" fill="url(#mpyr-foot)"/>
                            <g clip-path="url(#mpyr-footClip)">
                                <ellipse cx="2.5" cy=".2" rx="1.75" ry="3.7" fill="#3b231a" opacity=".3" filter="url(#mpyr-blur2)"/>
                                <ellipse cx=".2" cy="3.0" rx="2.9" ry="1.3" fill="#3b231a" opacity=".24" filter="url(#mpyr-blur2)"/>
                                <ellipse cx="-1.05" cy="-1.85" rx="1.25" ry=".82" transform="rotate(-30 -1.05 -1.85)" fill="#fff" opacity=".28" filter="url(#mpyr-blur3)"/>
                                <ellipse cx="1.65" cy="1.8" rx=".58" ry="1.3" transform="rotate(-15 1.65 1.8)" fill="#dba688" opacity=".4" filter="url(#mpyr-blur3)"/>
                            </g>
                            <ellipse cx="0" cy="0" rx="2.8" ry="3.45" fill="none" stroke="#3a2018" stroke-width=".2" opacity=".46"/>
                        </g>

                        <ellipse cx="34.95" cy="92.65" rx="2.1" ry="2.85" transform="rotate(14 34.95 92.65)" fill="#b59e88" opacity=".17" filter="url(#mpyr-blur)"/>
                        <ellipse cx="35.45" cy="92.35" rx="1.7" ry="2.85" transform="rotate(14 35.45 92.35)" fill="#9c8570" opacity=".23" filter="url(#mpyr-blur2)"/>
                        <ellipse cx="35.25" cy="94.55" rx="1.35" ry=".8" transform="rotate(14 35.25 94.55)" fill="#a08974" opacity=".18" filter="url(#mpyr-blur2)"/>
                        <ellipse cx="35.2" cy="96.35" rx="2.75" ry=".55" transform="rotate(8 35.2 96.35)" fill="#3d261d" opacity=".18" filter="url(#mpyr-blur2)"/>
                        <g transform="translate(36.2 92.55) rotate(14)">
                            <ellipse cx="0" cy="0" rx="2.8" ry="3.45" fill="url(#mpyr-foot)"/>
                            <g clip-path="url(#mpyr-footClip)">
                                <ellipse cx="-2.5" cy=".2" rx="1.75" ry="3.7" fill="#3b231a" opacity=".32" filter="url(#mpyr-blur2)"/>
                                <ellipse cx="-.2" cy="3.0" rx="2.9" ry="1.3" fill="#3b231a" opacity=".24" filter="url(#mpyr-blur2)"/>
                                <ellipse cx="-1.05" cy="-1.85" rx="1.25" ry=".82" transform="rotate(-30 -1.05 -1.85)" fill="#fff" opacity=".28" filter="url(#mpyr-blur3)"/>
                                <ellipse cx="-1.65" cy="1.8" rx="1.3" ry=".58" transform="rotate(15 -1.65 1.8)" fill="#dba688" opacity=".4" filter="url(#mpyr-blur3)"/>
                            </g>
                            <ellipse cx="0" cy="0" rx="2.8" ry="3.45" fill="none" stroke="#3a2018" stroke-width=".2" opacity=".46"/>
                        </g>

                        <!-- 领口深棕小蝴蝶结：照实物正面图——两粒胖圆小豆子并排紧挨着垂在领巾正下方，总宽约 7 个单位，小巧圆润 -->
                        <path d="M23.75 80.75 C22.1 80.75 20.55 81.7 20.42 82.72 C20.3 83.65 21.15 84.22 22.2 84.15 C23.45 84.07 24.05 83.35 24.02 82.5 C23.98 81.7 24.05 81.05 23.75 80.75 Z" fill="url(#mpyr-ribbon)" stroke="#2e1914" stroke-width=".24" stroke-linejoin="round"/>
                        <path d="M24.25 80.75 C25.9 80.75 27.45 81.7 27.58 82.72 C27.7 83.65 26.85 84.22 25.8 84.15 C24.55 84.07 23.95 83.35 23.98 82.5 C24.02 81.7 23.95 81.05 24.25 80.75 Z" fill="url(#mpyr-ribbon)" stroke="#2e1914" stroke-width=".24" stroke-linejoin="round"/>
                        <ellipse cx="24" cy="82.65" rx=".6" ry="1.5" fill="#2c1712" opacity=".38" filter="url(#mpyr-blur3)"/>
                        <path d="M21.35 82.35 C21.6 81.65 22.25 81.15 22.95 81.0 M26.65 82.35 C26.4 81.65 25.75 81.15 25.05 81.0" fill="none" stroke="#a2735f" stroke-width=".42" stroke-linecap="round" opacity=".55"/>

                        <!-- 深棕细领巾：沿着下巴底边弯成一道浅浅的弧，两头收尖 -->
                        <path d="M10.2 78.85 C15.8 80.15 32.2 80.15 37.8 78.85 L37.55 79.85 C32.0 81.15 16.0 81.15 10.45 79.85 Z" fill="url(#mpyr-ribbon)" stroke="#2c1712" stroke-width=".22" stroke-linejoin="round"/>
                        <path d="M12.6 79.35 C17.8 80.55 30.2 80.55 35.4 79.35" fill="none" stroke="#a27462" stroke-width=".34" stroke-linecap="round" opacity=".5"/>

                        <!-- 大福/馒头脸：顶部圆弧、两侧和脸颊是连贯的 4 段平滑曲线（C1 连续、无棱角），最宽处落在下半脸颊 -->
                        <g clip-path="url(#mpyr-headClip)">
                            <rect x="1.5" y="44" width="45" height="36" fill="url(#mpyr-head)"/>
                            <ellipse cx="43.6" cy="68.5" rx="4.2" ry="11.5" fill="#d0baa5" opacity=".42" filter="url(#mpyr-blur)"/>
                            <ellipse cx="24" cy="79.6" rx="20.5" ry="4.6" fill="#c3ab95" opacity=".5" filter="url(#mpyr-blur)"/>
                            <ellipse cx="6.4" cy="66.5" rx="2.5" ry="8" fill="#fff" opacity=".35" filter="url(#mpyr-blur)"/>
                            <ellipse cx="15.8" cy="51.4" rx="11" ry="6.6" transform="rotate(-16 15.8 51.4)" fill="#fff" opacity=".6" filter="url(#mpyr-blur)"/>
                            <path d="M9.8 51.6 C13.4 47.4 18.4 45.5 24 45.5" fill="none" stroke="#fffdf8" stroke-width=".9" stroke-linecap="round" opacity=".5" filter="url(#mpyr-blur2)"/>
                        </g>
                        <path d="M24.00 45.00 C29.20 45.00 35.30 47.30 37.90 50.30 C41.80 54.80 45.00 59.60 45.00 72.30 C45.00 76.40 41.20 78.90 37.80 79.15 C33.60 79.20 28.60 79.20 24.00 79.20 C19.40 79.20 14.40 79.20 10.20 79.15 C6.80 78.90 3.00 76.40 3.00 72.30 C3.00 59.60 6.20 54.80 10.10 50.30 C12.70 47.30 18.80 45.00 24.00 45.00 Z" fill="none" stroke="#d6c4b1" stroke-width=".3" opacity=".65"/>

                        <!-- 脸：贴着脸颊边缘的大圆粉腮红 + 低位小豆豆眼 + 小 ω 嘴（大额头） -->
                        <g clip-path="url(#mpyr-headClip)">
                            <ellipse cx="8.7" cy="72.85" rx="4.5" ry="4.2" fill="#ec938f" opacity=".48" filter="url(#mpyr-blur)"/>
                            <ellipse cx="39.3" cy="72.85" rx="4.5" ry="4.2" fill="#ec938f" opacity=".48" filter="url(#mpyr-blur)"/>
                            <ellipse cx="8.7" cy="72.85" rx="3.7" ry="3.45" fill="#f2a19b" opacity=".55" filter="url(#mpyr-blur2)"/>
                            <ellipse cx="39.3" cy="72.85" rx="3.7" ry="3.45" fill="#f2a19b" opacity=".55" filter="url(#mpyr-blur2)"/>
                        </g>
                        <ellipse cx="14.64" cy="68.05" rx="2.12" ry="2.2" fill="url(#mpyr-eye)"/>
                        <ellipse cx="33.36" cy="68.05" rx="2.12" ry="2.2" fill="url(#mpyr-eye)"/>
                        <ellipse cx="13.95" cy="67.35" rx=".62" ry=".42" transform="rotate(-25 13.95 67.35)" fill="#fff" opacity=".22"/>
                        <ellipse cx="32.67" cy="67.35" rx=".62" ry=".42" transform="rotate(-25 32.67 67.35)" fill="#fff" opacity=".22"/>
                        <path d="M22.2 69.25 C22.05 70.45 23.55 70.7 23.9 69.6 C23.95 69.42 24.05 69.42 24.1 69.6 C24.45 70.7 25.95 70.45 25.8 69.25" fill="none" stroke="#3c221b" stroke-width=".62" stroke-linecap="round" stroke-linejoin="round"/>

                        <!-- 头顶金色小挂环 -->
                        <g id="mp-yr-eyelet">
                            <circle cx="24" cy="44.35" r="1.55" fill="none" stroke="#2c1a10" stroke-opacity=".55" stroke-width="1.75"/>
                            <circle cx="24" cy="44.35" r="1.55" fill="none" stroke="url(#mpyr-metal)" stroke-width="1.05"/>
                            <path d="M22.62 43.65 A1.55 1.55 0 0 1 24.58 42.81" stroke="#fff8df" stroke-width=".34" stroke-linecap="round" opacity=".74"/>
                        </g>
                    </g>
                </svg>
            <svg class="mp-charm mp-charm-cookie" viewBox="0 0 48 120" aria-hidden="true" hidden>
                                <defs>
                                    <!-- 金棕焦糖珠链 / 金属环 -->
                                    <radialGradient id="mpck-bead" cx=".34" cy=".26" r=".86">
                                        <stop offset="0" stop-color="#fff8e7"/><stop offset=".28" stop-color="#f6dfb2"/>
                                        <stop offset=".58" stop-color="#dcae68"/><stop offset=".84" stop-color="#a9743c"/><stop offset="1" stop-color="#704721"/>
                                    </radialGradient>
                                    <linearGradient id="mpck-metal" x1="0" y1="0" x2="1" y2="1">
                                        <stop offset="0" stop-color="#fff6dd"/><stop offset=".24" stop-color="#edca86"/>
                                        <stop offset=".5" stop-color="#ac7a3d"/><stop offset=".76" stop-color="#e8c07a"/><stop offset="1" stop-color="#7b5226"/>
                                    </linearGradient>
                                    <!-- 海豹身体（奶白大福色） -->
                                    <radialGradient id="mpck-bun" cx=".43" cy=".28" r=".84">
                                        <stop offset="0" stop-color="#fffbf4"/><stop offset=".34" stop-color="#fcf3e4"/>
                                        <stop offset=".62" stop-color="#f7e9d5"/><stop offset=".82" stop-color="#efdcc1"/>
                                        <stop offset=".94" stop-color="#e6ceac"/><stop offset="1" stop-color="#dcbf97"/>
                                    </radialGradient>
                                    <!-- 饼干：上下两块共用色系，顶部亮、边缘烤色深 -->
                                    <linearGradient id="mpck-pan" x1=".2" y1="0" x2=".72" y2="1">
                                        <stop offset="0" stop-color="#ffe6a8"/><stop offset=".24" stop-color="#fac55f"/>
                                        <stop offset=".56" stop-color="#f0ab3f"/><stop offset=".82" stop-color="#dc8826"/><stop offset="1" stop-color="#b35d14"/>
                                    </linearGradient>
                                    <radialGradient id="mpck-panTop" cx=".46" cy=".32" r=".72">
                                        <stop offset="0" stop-color="#fff2cb"/><stop offset=".34" stop-color="#ffde96"/>
                                        <stop offset=".68" stop-color="#f8bf58"/><stop offset="1" stop-color="#e0922c"/>
                                    </radialGradient>
                                    <!-- 挤花奶油 -->
                                    <radialGradient id="mpck-cream" cx=".4" cy=".26" r=".82">
                                        <stop offset="0" stop-color="#fffef9"/><stop offset=".34" stop-color="#fcf8ed"/>
                                        <stop offset=".62" stop-color="#f4ecda"/><stop offset=".84" stop-color="#e8dabf"/>
                                        <stop offset="1" stop-color="#d5c19b"/>
                                    </radialGradient>
                                    <linearGradient id="mpck-creamShade" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0" stop-color="#fffef9" stop-opacity="0"/>
                                        <stop offset=".62" stop-color="#c9b58d" stop-opacity="0"/>
                                        <stop offset="1" stop-color="#b59d73" stop-opacity=".62"/>
                                    </linearGradient>
                                    <!-- 樱桃 -->
                                    <radialGradient id="mpck-cherry" cx=".5" cy=".27" r=".8">
                                        <stop offset="0" stop-color="#ff9c5c"/><stop offset=".18" stop-color="#ff7038"/>
                                        <stop offset=".42" stop-color="#f24e1e"/><stop offset=".66" stop-color="#df3912"/>
                                        <stop offset=".86" stop-color="#ba280c"/><stop offset="1" stop-color="#921c08"/>
                                    </radialGradient>
                                    <!-- 胖爪 -->
                                    <radialGradient id="mpck-paw" cx=".34" cy=".24" r=".86">
                                        <stop offset="0" stop-color="#fff7ea"/><stop offset=".32" stop-color="#fbe8d2"/>
                                        <stop offset=".62" stop-color="#f3d6b5"/><stop offset=".84" stop-color="#e4bc93"/>
                                        <stop offset="1" stop-color="#cf9f72"/>
                                    </radialGradient>
                                    <!-- 棕色五官小件 -->
                                    <radialGradient id="mpck-brown" cx=".34" cy=".28" r=".82">
                                        <stop offset="0" stop-color="#c58f6f"/><stop offset=".34" stop-color="#a2674a"/>
                                        <stop offset=".74" stop-color="#7e4933"/><stop offset="1" stop-color="#5e3323"/>
                                    </radialGradient>
                                    <!-- 灰色五官小件 -->
                                    <radialGradient id="mpck-gray" cx=".34" cy=".28" r=".82">
                                        <stop offset="0" stop-color="#fbf8f1"/><stop offset=".36" stop-color="#d6d1c8"/>
                                        <stop offset=".78" stop-color="#aca69c"/><stop offset="1" stop-color="#8e887e"/>
                                    </radialGradient>
                                    <radialGradient id="mpck-pad" cx=".36" cy=".28" r=".84">
                                        <stop offset="0" stop-color="#f6f2ea"/><stop offset=".38" stop-color="#ddd8ce"/>
                                        <stop offset=".78" stop-color="#b8b2a7"/><stop offset="1" stop-color="#9c958a"/>
                                    </radialGradient>
                                    <filter id="mpck-b2" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.0"/></filter>
                                    <filter id="mpck-b14" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="1.4"/></filter>
                                    <filter id="mpck-b09" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation=".9"/></filter>
                                    <filter id="mpck-b06" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation=".6"/></filter>
                                    <filter id="mpck-b035" x="-90%" y="-90%" width="280%" height="280%"><feGaussianBlur stdDeviation=".35"/></filter>
                                    <filter id="mpck-b016" x="-120%" y="-120%" width="340%" height="340%"><feGaussianBlur stdDeviation=".16"/></filter>
                                    <clipPath id="mpck-bodyClip"><path d="M24 70.15 C32.9 70.15 39.8 72.7 42.9 77.8 C45.3 81.3 45.5 85.4 44.15 88.85 C42.45 92.65 38.3 94.75 32.6 94.8 C28.2 94.92 19.8 94.92 15.4 94.8 C9.7 94.75 5.55 92.65 3.85 88.85 C2.5 85.4 2.7 81.3 5.1 77.8 C8.2 72.7 15.1 70.15 24 70.15 Z"/></clipPath>
                                    <clipPath id="mpck-baseClip"><path d="M6.15 96.4 C5.7 94.5 7.1 93.4 10.2 92.8 C14.2 92.0 19.3 91.7 24 91.7 C28.7 91.7 33.8 92.0 37.8 92.8 C40.9 93.4 42.3 94.5 41.85 96.4 C42.25 97.9 41.4 99.8 39.2 100.6 C36.6 101.6 34.4 102.2 31.4 102.45 C28.4 102.65 26.2 102.5 24 102.5 C21.8 102.5 19.6 102.65 16.6 102.45 C13.6 102.2 11.4 101.6 8.8 100.6 C6.6 99.8 5.75 97.9 6.15 96.4 Z"/></clipPath>
                                    <clipPath id="mpck-topClip"><path d="M6.25 70.4 C5.85 68.3 8.0 67.0 11.8 66.5 C15.5 66.05 19.7 65.95 24 65.95 C28.3 65.95 32.5 66.05 36.2 66.5 C40.0 67.0 42.15 68.3 41.75 70.4 C42.15 72.3 41.1 73.8 38.4 74.2 C35.6 74.75 32.0 74.95 28.5 74.85 C26.7 75.15 25.1 75.15 24 74.95 C22.9 75.15 21.3 75.15 19.5 74.85 C16.0 74.95 12.4 74.75 9.6 74.2 C6.9 73.8 5.85 72.3 6.25 70.4 Z"/></clipPath>
                                    <clipPath id="mpck-creamClip"><path d="M13.4 58.9 C15.2 58.5 16.8 59.0 18.2 59.4 C19.6 59.8 21.0 59.8 22.4 59.4 C23.8 59.0 25.2 59.0 26.6 59.3 C28.0 59.7 29.4 59.8 30.8 59.4 C31.9 59.0 33.0 59.0 34.2 59.5 C36.2 60.2 37.6 61.7 37.7 63.5 C37.8 65.1 37.1 66.6 35.7 67.5 C34.6 68.2 33.4 68.5 32.2 68.3 C31.2 68.8 30.0 69.2 28.7 69.2 C27.5 69.2 26.4 68.9 25.4 68.6 C24.7 68.4 24.1 68.5 23.5 68.8 C22.4 69.3 21.2 69.3 20.1 69.0 C19.2 68.7 18.3 68.6 17.5 69.0 C16.5 69.4 15.3 69.2 14.4 68.7 C13.7 69.0 12.8 68.9 12.1 68.4 C11.1 67.8 10.4 66.8 10.4 65.6 C9.7 64.6 9.4 63.5 9.8 62.4 C10.2 61.3 11.1 60.5 12.2 60.1 C12.5 59.5 12.9 59.1 13.4 58.9 Z"/></clipPath>
                                    <clipPath id="mpck-cherryClip"><path d="M23.5 49.95 C28.35 49.95 31.55 52.35 31.75 55.65 C31.88 57.95 29.75 60.0 26.1 60.5 C24.6 60.7 22.35 60.7 20.85 60.5 C17.2 60.0 15.08 57.95 15.2 55.65 C15.4 52.35 18.65 49.95 23.5 49.95 Z"/></clipPath>
                                    <clipPath id="mpck-pawLClip"><ellipse cx="15.3" cy="94.35" rx="5.35" ry="3.95" transform="rotate(-11 15.3 94.35)"/></clipPath>
                                    <clipPath id="mpck-pawRClip"><ellipse cx="40.15" cy="93.5" rx="5.0" ry="3.65" transform="rotate(7 40.15 93.5)"/></clipPath>
                                </defs>

                                <!-- 拉长时才露出的焦糖色细绳（静止 opacity=0） -->
                                <path id="mp-ck-cord" d="" fill="none" stroke="#a9773f" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
                                <path id="mp-ck-cord-hl" d="" fill="none" stroke="#fbe8c1" stroke-width=".26" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>

                                <!-- 焦糖奶油小珠链：顶环 + 13 颗小圆珠（跟着物理绳曲线） -->
                                <g id="mp-ck-chain-rig">
                                    <g class="mp-ck-chain" data-cy="5.4">
                                        <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="#3a2414" stroke-opacity=".34" stroke-width="2.2"/>
                                        <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="url(#mpck-metal)" stroke-width="1.52"/>
                                        <path d="M21.86 4.64 A2.6 2.6 0 0 1 24.56 2.8" stroke="#fffbea" stroke-width=".42" stroke-linecap="round" opacity=".78"/>
                                        <path d="M26.14 6.8 A2.6 2.6 0 0 1 23.34 7.88" stroke="#5c3c18" stroke-width=".35" stroke-linecap="round" opacity=".5"/>
                                    </g>
                                    <g class="mp-ck-chain" data-cy="9.4"><circle cx="24" cy="9.4" r="1.5" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.5" cy="8.88" rx=".5" ry=".34" fill="#fff" opacity=".78"/></g>
                                    <g class="mp-ck-chain" data-cy="11.96"><circle cx="24" cy="11.96" r="1.46" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.52" cy="11.45" rx=".49" ry=".33" fill="#fff" opacity=".75"/></g>
                                    <g class="mp-ck-chain" data-cy="14.52"><circle cx="24" cy="14.52" r="1.42" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.53" cy="14.02" rx=".48" ry=".32" fill="#fff" opacity=".74"/></g>
                                    <g class="mp-ck-chain" data-cy="17.08"><circle cx="24" cy="17.08" r="1.39" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.54" cy="16.59" rx=".47" ry=".31" fill="#fff" opacity=".72"/></g>
                                    <g class="mp-ck-chain" data-cy="19.64"><circle cx="24" cy="19.64" r="1.35" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.55" cy="19.17" rx=".45" ry=".31" fill="#fff" opacity=".7"/></g>
                                    <g class="mp-ck-chain" data-cy="22.2"><circle cx="24" cy="22.2" r="1.31" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.57" cy="21.74" rx=".44" ry=".3" fill="#fff" opacity=".68"/></g>
                                    <g class="mp-ck-chain" data-cy="24.76"><circle cx="24" cy="24.76" r="1.28" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.58" cy="24.31" rx=".43" ry=".29" fill="#fff" opacity=".67"/></g>
                                    <g class="mp-ck-chain" data-cy="27.32"><circle cx="24" cy="27.32" r="1.24" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.59" cy="26.89" rx=".41" ry=".28" fill="#fff" opacity=".65"/></g>
                                    <g class="mp-ck-chain" data-cy="29.88"><circle cx="24" cy="29.88" r="1.2" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.6" cy="29.46" rx=".4" ry=".27" fill="#fff" opacity=".64"/></g>
                                    <g class="mp-ck-chain" data-cy="32.44"><circle cx="24" cy="32.44" r="1.16" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.62" cy="32.03" rx=".39" ry=".26" fill="#fff" opacity=".62"/></g>
                                    <g class="mp-ck-chain" data-cy="35.0"><circle cx="24" cy="35.0" r="1.13" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.63" cy="34.6" rx=".38" ry=".25" fill="#fff" opacity=".6"/></g>
                                    <g class="mp-ck-chain" data-cy="37.56"><circle cx="24" cy="37.56" r="1.09" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.64" cy="37.18" rx=".36" ry=".24" fill="#fff" opacity=".58"/></g>
                                    <g class="mp-ck-chain" data-cy="40.1"><circle cx="24" cy="40.1" r="1.05" fill="url(#mpck-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.65" cy="39.74" rx=".35" ry=".24" fill="#fff" opacity=".56"/></g>
                                </g>

                                <!-- 海豹饼干主体：rig 绕重心旋转/平移 -->
                                <g id="mp-ck-rig">
                                    <rect id="mp-ck-hit" x="1.5" y="42" width="45" height="62" fill="#fff" fill-opacity="0" pointer-events="all"/>

                                    <!-- ① 底饼干：金黄烤色厚圆饼，承托整只海豹 -->
                                    <g id="mp-ck-base">
                                        <path d="M6.15 96.4 C5.7 94.5 7.1 93.4 10.2 92.8 C14.2 92.0 19.3 91.7 24 91.7 C28.7 91.7 33.8 92.0 37.8 92.8 C40.9 93.4 42.3 94.5 41.85 96.4 C42.25 97.9 41.4 99.8 39.2 100.6 C36.6 101.6 34.4 102.2 31.4 102.45 C28.4 102.65 26.2 102.5 24 102.5 C21.8 102.5 19.6 102.65 16.6 102.45 C13.6 102.2 11.4 101.6 8.8 100.6 C6.6 99.8 5.75 97.9 6.15 96.4 Z" fill="url(#mpck-pan)"/>
                                        <g clip-path="url(#mpck-baseClip)">
                                            <!-- 顶面：前低后高的椭圆亮面 -->
                                            <ellipse cx="24" cy="95.2" rx="17.4" ry="3.35" fill="url(#mpck-panTop)"/>
                                            <!-- 左前/右前烤色高光与底部厚边暗部 -->
                                            <ellipse cx="11.2" cy="96.8" rx="4.6" ry="1.3" transform="rotate(-8 11.2 96.8)" fill="#fff1c8" opacity=".68" filter="url(#mpck-b09)"/>
                                            <ellipse cx="35.8" cy="96.9" rx="4.4" ry="1.25" transform="rotate(7 35.8 96.9)" fill="#ffe9b6" opacity=".52" filter="url(#mpck-b09)"/>
                                            <ellipse cx="24" cy="102.9" rx="18.5" ry="3.1" fill="#99470c" opacity=".62" filter="url(#mpck-b14)"/>
                                            <ellipse cx="24" cy="101.5" rx="14.6" ry="1.1" fill="#ffcf78" opacity=".46" filter="url(#mpck-b14)"/>
                                            <!-- 烤出的柔和小鼓包（左右 + 中间几瓣） -->
                                            <ellipse cx="9.2" cy="98.9" rx="2.7" ry="2.0" fill="#f8be58" opacity=".42" filter="url(#mpck-b09)"/>
                                            <ellipse cx="21.6" cy="98.7" rx="4.5" ry="2.6" fill="#ffd27c" opacity=".28" filter="url(#mpck-b14)"/>
                                            <ellipse cx="30.6" cy="99.6" rx="4.8" ry="2.3" fill="#f5b148" opacity=".35" filter="url(#mpck-b14)"/>
                                            <ellipse cx="38.6" cy="98.4" rx="2.4" ry="2.3" fill="#f9bd58" opacity=".38" filter="url(#mpck-b09)"/>
                                            <!-- 饼干表面的细小烤斑 -->
                                            <circle cx="9.6" cy="97.9" r=".34" fill="#a85b17" opacity=".38"/><circle cx="12.3" cy="100.1" r=".3" fill="#a85b17" opacity=".34"/>
                                            <circle cx="19.2" cy="99.1" r=".36" fill="#ffe7b1" opacity=".5"/><circle cx="25.4" cy="100.8" r=".34" fill="#a85b17" opacity=".34"/>
                                            <circle cx="29.5" cy="98.9" r=".3" fill="#ffe7b1" opacity=".45"/><circle cx="36.2" cy="99.6" r=".36" fill="#a85b17" opacity=".36"/>
                                            <circle cx="39.1" cy="97.2" r=".28" fill="#ffe7b1" opacity=".45"/><circle cx="15.6" cy="101.3" r=".26" fill="#a85b17" opacity=".32"/>
                                            <!-- 底边暗线 -->
                                            <path d="M6.4 97.6 C6.6 99.7 7.4 100.5 9.1 101.0 C13.4 101.9 18.6 102.35 24 102.35 C29.4 102.35 34.6 101.9 38.9 101.0 C40.6 100.5 41.4 99.7 41.6 97.6" fill="none" stroke="#9d4b0e" stroke-width=".5" opacity=".42"/>
                                        </g>
                                    </g>

                                    <!-- ② 奶白海豹身体：圆滚滚的大福/馒头形，宽 42 -->
                                    <g id="mp-ck-body">
                                        <path d="M24 70.15 C32.9 70.15 39.8 72.7 42.9 77.8 C45.3 81.3 45.5 85.4 44.15 88.85 C42.45 92.65 38.3 94.75 32.6 94.8 C28.2 94.92 19.8 94.92 15.4 94.8 C9.7 94.75 5.55 92.65 3.85 88.85 C2.5 85.4 2.7 81.3 5.1 77.8 C8.2 72.7 15.1 70.15 24 70.15 Z" fill="url(#mpck-bun)"/>
                                        <g clip-path="url(#mpck-bodyClip)">
                                            <!-- 顶部被上层饼干压出的暖橙阴影（只有下沿露出来） -->
                                            <ellipse cx="24" cy="73.9" rx="18.8" ry="3.1" fill="#a9641c" opacity=".56" filter="url(#mpck-b14)"/>
                                            <ellipse cx="24" cy="72.6" rx="15.8" ry="2.2" fill="#7f4510" opacity=".36" filter="url(#mpck-b2)"/>
                                            <!-- 左肩亮面 / 上腹大高光 -->
                                            <ellipse cx="14.0" cy="79.2" rx="8.8" ry="5.4" transform="rotate(-16 14.0 79.2)" fill="#fffdf7" opacity=".68" filter="url(#mpck-b2)"/>
                                            <ellipse cx="24.6" cy="76.8" rx="11.8" ry="3.9" fill="#fffaf1" opacity=".5" filter="url(#mpck-b2)"/>
                                            <!-- 右侧边缘暖暗面 + 底部落地阴影 -->
                                            <ellipse cx="43.0" cy="84.6" rx="3.4" ry="9.2" fill="#cbae88" opacity=".56" filter="url(#mpck-b2)"/>
                                            <ellipse cx="7.6" cy="88.8" rx="5.2" ry="5.2" fill="#d1b38c" opacity=".42" filter="url(#mpck-b2)"/>
                                            <ellipse cx="24" cy="94.9" rx="17.4" ry="3.0" fill="#a57c4f" opacity=".6" filter="url(#mpck-b14)"/>
                                            <ellipse cx="30.0" cy="93.8" rx="9.2" ry="1.7" fill="#bd966b" opacity=".42" filter="url(#mpck-b14)"/>
                                            <!-- 脸周围一点柔和的暖色 -->
                                            <ellipse cx="29.2" cy="87.4" rx="8.6" ry="4.7" fill="#f7d6b2" opacity=".27" filter="url(#mpck-b2)"/>
                                            <!-- 脸颊两侧极淡的高光，让大肚子更鼓 -->
                                            <ellipse cx="34.6" cy="78.4" rx="7.4" ry="4.2" transform="rotate(12 34.6 78.4)" fill="#fffaf2" opacity=".34" filter="url(#mpck-b2)"/>
                                        </g>
                                        <!-- 身体轮廓的柔和暖描边，避免纯白背景上发虚 -->
                                        <path d="M24 70.15 C32.9 70.15 39.8 72.7 42.9 77.8 C45.3 81.3 45.5 85.4 44.15 88.85 C42.45 92.65 38.3 94.75 32.6 94.8 C28.2 94.92 19.8 94.92 15.4 94.8 C9.7 94.75 5.55 92.65 3.85 88.85 C2.5 85.4 2.7 81.3 5.1 77.8 C8.2 72.7 15.1 70.15 24 70.15 Z" fill="none" stroke="#d4b58d" stroke-width=".32" opacity=".68"/>
                                    </g>

                                    <!-- ③ 呆萌五官（整体按参考图偏右 5 个单位） -->
                                    <g id="mp-ck-face">
                                        <!-- 两只浅灰小圆眼 -->
                                        <ellipse cx="26.7" cy="82.32" rx=".64" ry=".62" fill="#d9c6aa" opacity=".45" filter="url(#mpck-b035)"/>
                                        <ellipse cx="31.88" cy="82.3" rx=".64" ry=".62" fill="#d9c6aa" opacity=".45" filter="url(#mpck-b035)"/>
                                        <circle cx="26.7" cy="82.3" r=".58" fill="url(#mpck-gray)"/>
                                        <circle cx="31.88" cy="82.28" r=".58" fill="url(#mpck-gray)"/>
                                        <circle cx="26.52" cy="82.1" r=".18" fill="#fffdf7" opacity=".8"/>
                                        <circle cx="31.7" cy="82.08" r=".18" fill="#fffdf7" opacity=".8"/>
                                        <!-- 左右圆胡须豆 -->
                                        <ellipse cx="24.9" cy="88.42" rx="1.14" ry="1.1" fill="#bf9a79" opacity=".42" filter="url(#mpck-b035)"/>
                                        <ellipse cx="34.08" cy="88.08" rx="1.08" ry="1.06" fill="#bf9a79" opacity=".42" filter="url(#mpck-b035)"/>
                                        <ellipse cx="24.74" cy="87.98" rx="1.08" ry="1.05" fill="url(#mpck-brown)"/>
                                        <ellipse cx="33.95" cy="87.64" rx="1.03" ry="1.02" fill="url(#mpck-brown)"/>
                                        <ellipse cx="24.42" cy="87.62" rx=".34" ry=".24" fill="#e2b596" opacity=".42"/>
                                        <ellipse cx="33.64" cy="87.3" rx=".32" ry=".23" fill="#e2b596" opacity=".42"/>
                                        <!-- 左右各两根斜放的棕色胡须短棒 -->
                                        <g transform="translate(20.52 87.17) rotate(42)">
                                            <ellipse cx=".18" cy=".22" rx="1.18" ry=".52" fill="#b28c6c" opacity=".36" filter="url(#mpck-b035)"/>
                                            <rect x="-1.14" y="-.47" width="2.28" height=".94" rx=".47" fill="url(#mpck-brown)"/>
                                            <ellipse cx="-.28" cy="-.2" rx=".56" ry=".14" fill="#e5b99b" opacity=".36"/>
                                        </g>
                                        <g transform="translate(20.39 89.43) rotate(8)">
                                            <ellipse cx=".18" cy=".22" rx="1.16" ry=".52" fill="#b28c6c" opacity=".36" filter="url(#mpck-b035)"/>
                                            <rect x="-1.12" y="-.47" width="2.24" height=".94" rx=".47" fill="url(#mpck-brown)"/>
                                            <ellipse cx="-.3" cy="-.2" rx=".54" ry=".14" fill="#e5b99b" opacity=".34"/>
                                        </g>
                                        <g transform="translate(37.49 86.51) rotate(-42)">
                                            <ellipse cx=".18" cy=".22" rx="1.14" ry=".52" fill="#b28c6c" opacity=".36" filter="url(#mpck-b035)"/>
                                            <rect x="-1.1" y="-.47" width="2.2" height=".94" rx=".47" fill="url(#mpck-brown)"/>
                                            <ellipse cx="-.28" cy="-.2" rx=".54" ry=".14" fill="#e5b99b" opacity=".36"/>
                                        </g>
                                        <g transform="translate(37.36 88.77) rotate(-20)">
                                            <ellipse cx=".18" cy="1.22" rx="1.1" ry=".5" fill="#b28c6c" opacity=".36" filter="url(#mpck-b035)"/>
                                            <rect x="-1.08" y="-.46" width="2.16" height=".92" rx=".46" fill="url(#mpck-brown)"/>
                                            <ellipse cx="-.28" cy="-.2" rx=".52" ry=".14" fill="#e5b99b" opacity=".34"/>
                                        </g>
                                        <!-- 灰白双瓣口鼻垫 + 小棕鼻头 -->
                                        <ellipse cx="28.15" cy="88.98" rx="1.62" ry="1.54" fill="#b6a388" opacity=".34" filter="url(#mpck-b06)"/>
                                        <ellipse cx="30.55" cy="89.16" rx="1.6" ry="1.54" fill="#b6a388" opacity=".34" filter="url(#mpck-b06)"/>
                                        <ellipse cx="27.95" cy="88.62" rx="1.5" ry="1.44" fill="url(#mpck-pad)"/>
                                        <ellipse cx="30.65" cy="88.8" rx="1.48" ry="1.44" fill="url(#mpck-pad)"/>
                                        <ellipse cx="27.45" cy="88.0" rx=".62" ry=".42" transform="rotate(-24 27.45 88.0)" fill="#fffdf8" opacity=".46"/>
                                        <ellipse cx="30.15" cy="88.18" rx=".58" ry=".38" transform="rotate(-24 30.15 88.18)" fill="#fffdf8" opacity=".4"/>
                                        <!-- 两瓣口鼻之间的一点压缝 -->
                                        <path d="M29.22 88.55 C29.42 89.12 29.44 89.58 29.3 90.02" fill="none" stroke="#9f988e" stroke-width=".3" stroke-linecap="round" opacity=".46" filter="url(#mpck-b035)"/>
                                        <!-- 小棕鼻头 -->
                                        <ellipse cx="29.58" cy="87.08" rx=".7" ry=".6" fill="#a78162" opacity=".38" filter="url(#mpck-b035)"/>
                                        <path d="M29.5 86.5 C29.93 86.5 30.18 86.72 30.12 87.06 C30.08 87.32 29.82 87.5 29.52 87.5 C29.22 87.5 28.96 87.32 28.92 87.06 C28.86 86.72 29.1 86.5 29.5 86.5 Z" fill="url(#mpck-brown)"/>
                                        <ellipse cx="29.4" cy="86.74" rx=".22" ry=".12" fill="#e6b99a" opacity=".45"/>
                                    </g>

                                    <!-- ④ 两只胖爪：扒在身体和底饼干前面，左爪更大更低，右爪略小略高 -->
                                    <!-- 爪子压在身体上的软投影（让爪子嵌进肚子里，不是浮在表面） -->
                                    <ellipse cx="16.3" cy="94.7" rx="5.7" ry="3.7" transform="rotate(-10 16.3 94.7)" fill="#8f6238" opacity=".32" filter="url(#mpck-b14)"/>
                                    <ellipse cx="39.6" cy="93.9" rx="5.4" ry="3.5" transform="rotate(6 39.6 93.9)" fill="#8f6238" opacity=".30" filter="url(#mpck-b14)"/>
                                    <g id="mp-ck-paw-left">
                                        <ellipse cx="15.7" cy="96.9" rx="5.6" ry="2.6" transform="rotate(-6 15.7 96.9)" fill="#8f4a0e" opacity=".46" filter="url(#mpck-b14)"/>
                                        <ellipse cx="16.4" cy="94.9" rx="5.1" ry="3.7" transform="rotate(-11 16.4 94.9)" fill="#b88f68" opacity=".42" filter="url(#mpck-b09)"/>
                                        <ellipse cx="15.3" cy="94.35" rx="5.35" ry="3.95" transform="rotate(-11 15.3 94.35)" fill="url(#mpck-paw)"/>
                                        <g clip-path="url(#mpck-pawLClip)">
                                            <ellipse cx="19.2" cy="96.5" rx="3.6" ry="2.8" transform="rotate(-10 19.2 96.5)" fill="#bd8a5e" opacity=".55" filter="url(#mpck-b14)"/>
                                            <ellipse cx="14.6" cy="97.4" rx="5.2" ry="1.8" transform="rotate(-8 14.6 97.4)" fill="#b07c52" opacity=".42" filter="url(#mpck-b14)"/>
                                            <ellipse cx="12.9" cy="92.8" rx="2.4" ry="1.55" transform="rotate(-24 12.9 92.8)" fill="#fffbf2" opacity=".72" filter="url(#mpck-b09)"/>
                                            <ellipse cx="11.9" cy="95.0" rx="1.0" ry="2.2" fill="#fff6e8" opacity=".34" filter="url(#mpck-b09)"/>
                                            <ellipse cx="18.2" cy="93.3" rx="2.0" ry="1.2" transform="rotate(-18 18.2 93.3)" fill="#eac6a0" opacity=".3" filter="url(#mpck-b14)"/>
                                        </g>
                                        <ellipse cx="15.3" cy="94.35" rx="5.35" ry="3.95" transform="rotate(-11 15.3 94.35)" fill="none" stroke="#c99b70" stroke-width=".28" opacity=".58"/>
                                    </g>
                                    <g id="mp-ck-paw-right">
                                        <ellipse cx="40.0" cy="96.2" rx="5.2" ry="2.4" transform="rotate(6 40.0 96.2)" fill="#8f4a0e" opacity=".42" filter="url(#mpck-b14)"/>
                                        <ellipse cx="39.6" cy="94.0" rx="4.8" ry="3.4" transform="rotate(7 39.6 94.0)" fill="#b88f68" opacity=".4" filter="url(#mpck-b09)"/>
                                        <ellipse cx="40.15" cy="93.5" rx="5.0" ry="3.65" transform="rotate(7 40.15 93.5)" fill="url(#mpck-paw)"/>
                                        <g clip-path="url(#mpck-pawRClip)">
                                            <ellipse cx="36.4" cy="95.8" rx="3.2" ry="2.7" transform="rotate(8 36.4 95.8)" fill="#bd8a5e" opacity=".48" filter="url(#mpck-b14)"/>
                                            <ellipse cx="40.2" cy="96.6" rx="5.0" ry="1.7" transform="rotate(7 40.2 96.6)" fill="#aa774d" opacity=".45" filter="url(#mpck-b14)"/>
                                            <ellipse cx="38.1" cy="92.0" rx="2.3" ry="1.45" transform="rotate(-16 38.1 92.0)" fill="#fffbf2" opacity=".7" filter="url(#mpck-b09)"/>
                                            <ellipse cx="42.7" cy="93.4" rx="1.6" ry="2.7" fill="#c99a70" opacity=".32" filter="url(#mpck-b09)"/>
                                        </g>
                                        <ellipse cx="40.15" cy="93.5" rx="5.0" ry="3.65" transform="rotate(7 40.15 93.5)" fill="none" stroke="#c99b70" stroke-width=".28" opacity=".58"/>
                                    </g>

                                    <!-- ⑤ 上饼干：压在身体头顶的厚饼干盘，下沿带几瓣烤出来的小鼓包 -->
                                    <g id="mp-ck-top-pan">
                                        <ellipse cx="24" cy="75.1" rx="17.3" ry="2.3" fill="#92480d" opacity=".38" filter="url(#mpck-b14)"/>
                                        <path d="M6.25 70.4 C5.85 68.3 8.0 67.0 11.8 66.5 C15.5 66.05 19.7 65.95 24 65.95 C28.3 65.95 32.5 66.05 36.2 66.5 C40.0 67.0 42.15 68.3 41.75 70.4 C42.15 72.3 41.1 73.8 38.4 74.2 C35.6 74.75 32.0 74.95 28.5 74.85 C26.7 75.15 25.1 75.15 24 74.95 C22.9 75.15 21.3 75.15 19.5 74.85 C16.0 74.95 12.4 74.75 9.6 74.2 C6.9 73.8 5.85 72.3 6.25 70.4 Z" fill="url(#mpck-pan)"/>
                                        <g clip-path="url(#mpck-topClip)">
                                            <!-- 顶面椭圆亮面 -->
                                            <ellipse cx="24" cy="69.35" rx="16.35" ry="3.0" fill="url(#mpck-panTop)"/>
                                            <!-- 左右肩部高光 -->
                                            <ellipse cx="11.0" cy="68.7" rx="4.6" ry="1.45" transform="rotate(-10 11.0 68.7)" fill="#fff6d7" opacity=".78" filter="url(#mpck-b09)"/>
                                            <ellipse cx="35.8" cy="69.0" rx="4.8" ry="1.4" transform="rotate(8 35.8 69.0)" fill="#ffefc4" opacity=".6" filter="url(#mpck-b09)"/>
                                            <!-- 前沿烤色高光 + 底边厚暗部 -->
                                            <ellipse cx="14.6" cy="72.3" rx="6.2" ry="1.35" fill="#ffe4a0" opacity=".5" filter="url(#mpck-b14)"/>
                                            <ellipse cx="32.6" cy="72.6" rx="6.4" ry="1.3" fill="#ffdc8d" opacity=".4" filter="url(#mpck-b14)"/>
                                            <ellipse cx="24" cy="76.0" rx="19.0" ry="2.6" fill="#9a4a0d" opacity=".6" filter="url(#mpck-b14)"/>
                                            <!-- 前沿鼓包：左、中左、中右、右四瓣的立体弧线 -->
                                            <path d="M8.8 73.2 C9.3 74.3 10.4 74.7 11.8 74.5 C12.8 74.4 13.6 74.0 14.2 73.3" fill="none" stroke="#a85512" stroke-width=".55" stroke-linecap="round" opacity=".42" filter="url(#mpck-b035)"/>
                                            <path d="M17.0 71.9 C17.9 73.2 19.2 74.2 21.1 74.3 C22.3 74.4 23.3 74.1 24.0 73.6" fill="none" stroke="#ab5813" stroke-width=".5" stroke-linecap="round" opacity=".34" filter="url(#mpck-b035)"/>
                                            <path d="M28.2 72.0 C29.0 73.5 30.5 74.4 32.3 74.4 C33.6 74.4 34.7 74.0 35.5 73.3" fill="none" stroke="#a85512" stroke-width=".52" stroke-linecap="round" opacity=".34" filter="url(#mpck-b035)"/>
                                            <path d="M37.8 71.7 C38.6 72.7 39.5 73.1 40.5 72.9" fill="none" stroke="#a85512" stroke-width=".5" stroke-linecap="round" opacity=".4" filter="url(#mpck-b035)"/>
                                            <ellipse cx="19.9" cy="71.9" rx="3.1" ry="1.4" fill="#ffe3a0" opacity=".36" filter="url(#mpck-b09)"/>
                                            <ellipse cx="30.4" cy="72.2" rx="3.2" ry="1.35" fill="#ffde95" opacity=".32" filter="url(#mpck-b09)"/>
                                            <!-- 烤斑 -->
                                            <circle cx="9.8" cy="70.3" r=".32" fill="#a85b17" opacity=".4"/><circle cx="13.2" cy="72.8" r=".28" fill="#a85b17" opacity=".35"/>
                                            <circle cx="17.4" cy="69.4" r=".3" fill="#fff0c4" opacity=".55"/><circle cx="22.2" cy="72.4" r=".32" fill="#a85b17" opacity=".32"/>
                                            <circle cx="27.1" cy="71.1" r=".28" fill="#fff0c4" opacity=".5"/><circle cx="31.8" cy="73.1" r=".32" fill="#a85b17" opacity=".34"/>
                                            <circle cx="36.6" cy="70.8" r=".3" fill="#fff0c4" opacity=".5"/><circle cx="39.4" cy="72.1" r=".28" fill="#a85b17" opacity=".38"/>
                                            <!-- 底边暗线 -->
                                            <path d="M6.3 72.0 C6.3 73.4 7.4 74.2 9.6 74.6 C13.2 75.1 16.4 75.1 19.5 75.2 C21.6 75.4 22.9 75.5 24 75.3 C25.1 75.5 26.4 75.4 28.5 75.2 C31.6 75.1 34.8 75.1 38.4 74.6 C40.6 74.2 41.7 73.4 41.7 72.0" fill="none" stroke="#96440c" stroke-width=".5" opacity=".46"/>
                                        </g>
                                    </g>

                                    <!-- ⑥ 挤花奶油漩涡：胖乎乎一圈裱花，带斜向扭纹 -->
                                    <g id="mp-ck-cream">
                                        <!-- 奶油压在上饼干上的接触阴影 -->
                                        <ellipse cx="24.0" cy="68.35" rx="13.9" ry="2.2" fill="#8b450b" opacity=".62" filter="url(#mpck-b14)"/>
                                        <ellipse cx="19.0" cy="68.95" rx="5.4" ry="1.15" fill="#92480c" opacity=".48" filter="url(#mpck-b09)"/>
                                        <ellipse cx="29.4" cy="69.15" rx="5.6" ry="1.15" fill="#92480c" opacity=".5" filter="url(#mpck-b09)"/>
                                        <!-- 奶油主体：底团 + 一瓣瓣斜着叠起来的挤花奶油卷（右→左叠，每瓣自带左高光、右暗面、压在下瓣上的软影） -->
                                        <path d="M13.4 58.9 C15.2 58.5 16.8 59.0 18.2 59.4 C19.6 59.8 21.0 59.8 22.4 59.4 C23.8 59.0 25.2 59.0 26.6 59.3 C28.0 59.7 29.4 59.8 30.8 59.4 C31.9 59.0 33.0 59.0 34.2 59.5 C36.2 60.2 37.6 61.7 37.7 63.5 C37.8 65.1 37.1 66.6 35.7 67.5 C34.6 68.2 33.4 68.5 32.2 68.3 C31.2 68.8 30.0 69.2 28.7 69.2 C27.5 69.2 26.4 68.9 25.4 68.6 C24.7 68.4 24.1 68.5 23.5 68.8 C22.4 69.3 21.2 69.3 20.1 69.0 C19.2 68.7 18.3 68.6 17.5 69.0 C16.5 69.4 15.3 69.2 14.4 68.7 C13.7 69.0 12.8 68.9 12.1 68.4 C11.1 67.8 10.4 66.8 10.4 65.6 C9.7 64.6 9.4 63.5 9.8 62.4 C10.2 61.3 11.1 60.5 12.2 60.1 C12.5 59.5 12.9 59.1 13.4 58.9 Z" fill="url(#mpck-cream)"/>
                                        <g clip-path="url(#mpck-creamClip)">
                                            <ellipse cx="14.6" cy="61.4" rx="5.2" ry="2.6" fill="#fffef9" opacity=".62" filter="url(#mpck-b14)"/>
                                            <ellipse cx="28.2" cy="60.8" rx="6.8" ry="2.2" fill="#fffef9" opacity=".5" filter="url(#mpck-b14)"/>
                                            <ellipse cx="35.4" cy="64.6" rx="2.8" ry="3.2" fill="#d2be99" opacity=".52" filter="url(#mpck-b14)"/>
                                            <rect x="9" y="61.5" width="30" height="8.5" fill="url(#mpck-creamShade)"/>
                                        </g>
                                        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
                                            <!-- 奶油卷第 6 瓣 -->
                                            <path d="M36.1 61.45 C35.2 63.2 34.4 64.9 34.5 66.95" stroke="#b19568" stroke-width="4.00" opacity=".44" filter="url(#mpck-b09)"/>
                                            <path d="M35.5 61.1 C34.6 62.9 33.8 64.8 33.9 66.8" stroke="#f7f0e0" stroke-width="3.80"/>
                                            <path d="M36.0 61.6 C35.2 63.3 34.4 64.9 34.5 66.55" stroke="#cfba94" stroke-width="1.55" opacity=".62" filter="url(#mpck-b06)"/>
                                            <path d="M34.8 61.1 C34.0 62.8 33.2 64.5 33.15 66.25" stroke="#fffef9" stroke-width="1.35" opacity="0.74" filter="url(#mpck-b06)"/>
                                            <path d="M34.5 61.2 C33.8 62.6 33.2 64.1 33.15 65.45" stroke="#ffffff" stroke-width="0.52" opacity=".6" filter="url(#mpck-b035)"/>
                                            <!-- 奶油卷第 5 瓣 -->
                                            <path d="M32.25 60.85 C31.15 62.75 30.1 64.8 30.55 66.95" stroke="#b19568" stroke-width="4.50" opacity=".44" filter="url(#mpck-b09)"/>
                                            <path d="M31.7 60.5 C30.5 62.5 29.5 64.7 30.0 67.0" stroke="#f8f1e2" stroke-width="4.10"/>
                                            <path d="M32.2 60.95 C31.1 62.8 30.1 64.85 30.5 66.75" stroke="#cfba94" stroke-width="1.70" opacity=".62" filter="url(#mpck-b06)"/>
                                            <path d="M31.0 60.55 C29.9 62.4 29.0 64.5 29.35 66.6" stroke="#fffef9" stroke-width="1.50" opacity="0.78" filter="url(#mpck-b06)"/>
                                            <path d="M30.65 60.7 C29.8 62.2 29.1 63.8 29.1 65.4" stroke="#ffffff" stroke-width="0.58" opacity=".6" filter="url(#mpck-b035)"/>
                                            <!-- 奶油卷第 4 瓣 -->
                                            <path d="M27.8 60.95 C26.65 62.95 25.45 65.0 25.95 67.15" stroke="#b19568" stroke-width="4.80" opacity=".44" filter="url(#mpck-b09)"/>
                                            <path d="M27.2 60.6 C26.0 62.8 24.8 65.0 25.4 67.2" stroke="#f9f3e5" stroke-width="4.40"/>
                                            <path d="M27.75 61.0 C26.65 62.95 25.55 65.0 26.0 66.95" stroke="#cfba94" stroke-width="1.80" opacity=".62" filter="url(#mpck-b06)"/>
                                            <path d="M26.55 60.65 C25.45 62.65 24.3 64.8 24.85 66.85" stroke="#fffef9" stroke-width="1.62" opacity="0.80" filter="url(#mpck-b06)"/>
                                            <path d="M26.1 60.95 C25.2 62.55 24.45 64.3 24.55 65.9" stroke="#ffffff" stroke-width="0.62" opacity=".6" filter="url(#mpck-b035)"/>
                                            <!-- 奶油卷第 3 瓣 -->
                                            <path d="M23.2 60.95 C22.15 63.0 20.95 65.0 21.45 67.1" stroke="#b19568" stroke-width="4.90" opacity=".44" filter="url(#mpck-b09)"/>
                                            <path d="M22.6 60.6 C21.5 62.8 20.3 65.0 20.9 67.1" stroke="#faf4e7" stroke-width="4.50"/>
                                            <path d="M23.15 61.0 C22.1 62.95 20.95 65.0 21.45 66.9" stroke="#cfba94" stroke-width="1.85" opacity=".62" filter="url(#mpck-b06)"/>
                                            <path d="M21.95 60.65 C20.85 62.65 19.75 64.8 20.3 66.75" stroke="#fffef9" stroke-width="1.66" opacity="0.80" filter="url(#mpck-b06)"/>
                                            <path d="M21.45 60.95 C20.55 62.55 19.85 64.25 19.95 65.8" stroke="#ffffff" stroke-width="0.64" opacity=".6" filter="url(#mpck-b035)"/>
                                            <!-- 奶油卷第 2 瓣 -->
                                            <path d="M18.55 60.95 C17.4 63.0 16.25 65.0 16.8 67.0" stroke="#b19568" stroke-width="4.90" opacity=".44" filter="url(#mpck-b09)"/>
                                            <path d="M18.0 60.6 C16.8 62.75 15.65 64.9 16.2 66.9" stroke="#f8f2e4" stroke-width="4.50"/>
                                            <path d="M18.55 61.0 C17.45 62.95 16.3 64.9 16.75 66.7" stroke="#cfba94" stroke-width="1.85" opacity=".62" filter="url(#mpck-b06)"/>
                                            <path d="M17.35 60.65 C16.25 62.65 15.15 64.65 15.65 66.55" stroke="#fffef9" stroke-width="1.68" opacity="0.82" filter="url(#mpck-b06)"/>
                                            <path d="M16.85 60.95 C15.95 62.5 15.25 64.15 15.35 65.65" stroke="#ffffff" stroke-width="0.64" opacity=".6" filter="url(#mpck-b035)"/>
                                            <!-- 奶油卷第 1 瓣 -->
                                            <path d="M14.15 61.25 C13.0 63.15 11.75 65.1 12.95 67.1" stroke="#b19568" stroke-width="5.00" opacity=".44" filter="url(#mpck-b09)"/>
                                            <path d="M13.6 60.9 C12.4 62.95 11.2 65.05 12.5 67.0" stroke="#f6efdf" stroke-width="4.55"/>
                                            <path d="M14.2 61.35 C13.1 63.15 11.95 65.05 13.0 66.8" stroke="#cfba94" stroke-width="1.90" opacity=".62" filter="url(#mpck-b06)"/>
                                            <path d="M12.95 60.95 C11.85 62.9 10.75 64.85 11.8 66.6" stroke="#fffef9" stroke-width="1.62" opacity="0.72" filter="url(#mpck-b06)"/>
                                            <path d="M12.45 61.25 C11.6 62.75 10.95 64.35 11.25 65.75" stroke="#ffffff" stroke-width="0.58" opacity=".6" filter="url(#mpck-b035)"/>
                                        </g>
                                        <!-- 奶油轮廓柔边 -->
                                        <path d="M13.4 58.9 C15.2 58.5 16.8 59.0 18.2 59.4 C19.6 59.8 21.0 59.8 22.4 59.4 C23.8 59.0 25.2 59.0 26.6 59.3 C28.0 59.7 29.4 59.8 30.8 59.4 C31.9 59.0 33.0 59.0 34.2 59.5 C36.2 60.2 37.6 61.7 37.7 63.5 C37.8 65.1 37.1 66.6 35.7 67.5 C34.6 68.2 33.4 68.5 32.2 68.3 C31.2 68.8 30.0 69.2 28.7 69.2 C27.5 69.2 26.4 68.9 25.4 68.6 C24.7 68.4 24.1 68.5 23.5 68.8 C22.4 69.3 21.2 69.3 20.1 69.0 C19.2 68.7 18.3 68.6 17.5 69.0 C16.5 69.4 15.3 69.2 14.4 68.7 C13.7 69.0 12.8 68.9 12.1 68.4 C11.1 67.8 10.4 66.8 10.4 65.6 C9.7 64.6 9.4 63.5 9.8 62.4 C10.2 61.3 11.1 60.5 12.2 60.1 C12.5 59.5 12.9 59.1 13.4 58.9 Z" fill="none" stroke="#c9b48e" stroke-width=".24" opacity=".42"/>
                                    </g>

                                    <!-- ⑦ 樱桃的柔和落影 -->
                                    <ellipse cx="23.5" cy="60.35" rx="6.5" ry="1.55" fill="#8c7650" opacity=".5" filter="url(#mpck-b14)"/>
                                    <ellipse cx="23.2" cy="60.55" rx="4.6" ry=".95" fill="#6f5634" opacity=".4" filter="url(#mpck-b09)"/>

                                    <!-- ⑧ 樱桃：亮红橙、上肩宽下摆微收，带高光斑、橘色底光、细密果点 -->
                                    <g id="mp-ck-cherry">
                                        <path d="M23.5 49.95 C28.35 49.95 31.55 52.35 31.75 55.65 C31.88 57.95 29.75 60.0 26.1 60.5 C24.6 60.7 22.35 60.7 20.85 60.5 C17.2 60.0 15.08 57.95 15.2 55.65 C15.4 52.35 18.65 49.95 23.5 49.95 Z" fill="url(#mpck-cherry)"/>
                                        <g clip-path="url(#mpck-cherryClip)">
                                            <!-- 顶部凹窝的深红 -->
                                            <ellipse cx="23.4" cy="50.8" rx="3.7" ry="1.2" fill="#8b1b08" opacity=".56" filter="url(#mpck-b06)"/>
                                            <!-- 底部被奶油映亮的橘色反光 -->
                                            <ellipse cx="22.6" cy="59.35" rx="5.7" ry="2.8" fill="#ffa347" opacity=".64" filter="url(#mpck-b14)"/>
                                            <ellipse cx="26.2" cy="59.5" rx="3.3" ry="2.0" fill="#ff8f37" opacity=".38" filter="url(#mpck-b14)"/>
                                            <!-- 右侧深红暗面 + 左肩暖亮面 -->
                                            <ellipse cx="31.35" cy="56.0" rx="2.6" ry="4.9" fill="#7d1606" opacity=".62" filter="url(#mpck-b14)"/>
                                            <ellipse cx="28.6" cy="59.0" rx="3.3" ry="2.0" fill="#a2270c" opacity=".35" filter="url(#mpck-b14)"/>
                                            <ellipse cx="18.0" cy="53.0" rx="2.9" ry="2.3" transform="rotate(-28 18.0 53.0)" fill="#ffb173" opacity=".46" filter="url(#mpck-b14)"/>
                                            <!-- 上肩的大块柔光 -->
                                            <ellipse cx="25.7" cy="51.35" rx="4.0" ry=".95" transform="rotate(-6 25.7 51.35)" fill="#ffc18c" opacity=".5" filter="url(#mpck-b09)"/>
                                            <!-- 主高光斑：偏右上，亮白带柔边 -->
                                            <ellipse cx="27.05" cy="52.52" rx="2.45" ry=".92" transform="rotate(-24 27.05 52.52)" fill="#fff7f2" opacity=".82" filter="url(#mpck-b035)"/>
                                            <ellipse cx="27.62" cy="52.34" rx="1.28" ry=".46" transform="rotate(-24 27.62 52.34)" fill="#ffffff" opacity=".94" filter="url(#mpck-b016)"/>
                                            <ellipse cx="28.5" cy="51.8" rx=".56" ry=".28" transform="rotate(-24 28.5 51.8)" fill="#ffffff" opacity=".98"/>
                                            <!-- 左上一点点小反光 -->
                                            <ellipse cx="21.3" cy="51.55" rx="1.5" ry=".4" transform="rotate(-14 21.3 51.55)" fill="#ffd0b0" opacity=".46" filter="url(#mpck-b035)"/>
                                            <!-- 细密果点：浅黄 / 浅橙 / 深红小点 -->
                                            <g fill="#ffd493">
                                                <circle cx="19.8" cy="53.4" r=".14" opacity=".6"/><circle cx="22.2" cy="54.5" r=".11" opacity=".55"/>
                                                <circle cx="24.4" cy="55.3" r=".12" opacity=".5"/><circle cx="26.0" cy="54.7" r=".11" opacity=".5"/>
                                                <circle cx="28.7" cy="55.9" r=".12" opacity=".5"/><circle cx="19.1" cy="55.6" r=".13" opacity=".55"/>
                                                <circle cx="21.4" cy="56.8" r=".12" opacity=".46"/><circle cx="24.0" cy="57.9" r=".13" opacity=".46"/>
                                                <circle cx="26.3" cy="57.5" r=".11" opacity=".5"/><circle cx="29.2" cy="57.3" r=".12" opacity=".44"/>
                                                <circle cx="18.9" cy="52.8" r=".11" opacity=".46"/><circle cx="23.1" cy="52.2" r=".1" opacity=".44"/>
                                                <circle cx="30.0" cy="54.3" r=".1" opacity=".46"/><circle cx="25.4" cy="52.9" r=".1" opacity=".5"/>
                                                <circle cx="20.8" cy="58.2" r=".12" opacity=".46"/><circle cx="27.2" cy="58.8" r=".11" opacity=".42"/>
                                            </g>
                                            <g fill="#8d1b07">
                                                <circle cx="21.0" cy="54.9" r=".13" opacity=".34"/><circle cx="24.7" cy="56.6" r=".12" opacity=".32"/>
                                                <circle cx="28.9" cy="54.6" r=".12" opacity=".38"/><circle cx="26.8" cy="58.2" r=".13" opacity=".34"/>
                                                <circle cx="19.9" cy="57.2" r=".12" opacity=".32"/><circle cx="30.2" cy="55.8" r=".12" opacity=".4"/>
                                            </g>
                                            <!-- 凹窝边缘高光 -->
                                            <path d="M21.5 51.45 C22.1 50.85 23.0 50.42 24.1 50.28" fill="none" stroke="#ffc395" stroke-width=".38" stroke-linecap="round" opacity=".66"/>
                                            <path d="M25.0 50.3 C26.0 50.42 26.9 50.72 27.6 51.16" fill="none" stroke="#ffb27d" stroke-width=".32" stroke-linecap="round" opacity=".46"/>
                                            <!-- 樱桃底部与奶油的接触暗边 -->
                                            <path d="M15.7 58.5 C16.8 59.8 18.6 60.38 20.8 60.48 C22.2 60.6 24.6 60.6 26.1 60.48 C28.2 60.38 30.0 59.8 31.2 58.5" fill="none" stroke="#85200c" stroke-width=".6" stroke-linecap="round" opacity=".46"/>
                                        </g>
                                    </g>

                                    <!-- ⑨ 弯弯的棕色樱桃梗：从顶环扣下来，向左弯一下再落进樱桃顶窝 -->
                                    <g id="mp-ck-stem">
                                        <path d="M24 45.3 C22.4 45.35 20.75 46.15 20.85 47.45 C20.95 48.75 22.25 49.85 22.9 51.6" fill="none" stroke="#5c2f19" stroke-width="1.12" stroke-linecap="round" stroke-linejoin="round"/>
                                        <path d="M20.86 47.5 C20.3 47.1 19.62 46.78 18.95 46.62" fill="none" stroke="#5c2f19" stroke-width=".92" stroke-linecap="round"/>
                                        <path d="M24 45.3 C22.4 45.35 20.75 46.15 20.85 47.45 C20.95 48.75 22.25 49.85 22.9 51.6" fill="none" stroke="#965733" stroke-width=".68" stroke-linecap="round" stroke-linejoin="round"/>
                                        <path d="M20.86 47.5 C20.3 47.1 19.62 46.78 18.95 46.62" fill="none" stroke="#965733" stroke-width=".54" stroke-linecap="round"/>
                                        <path d="M23.55 45.72 C22.55 45.9 21.6 46.4 21.28 47.24 C21.12 47.74 21.3 48.26 21.62 48.78" fill="none" stroke="#c58a5c" stroke-width=".25" stroke-linecap="round" opacity=".62"/>
                                        <ellipse cx="19.05" cy="46.68" rx=".45" ry=".34" fill="#7c4528"/>
                                    </g>

                                    <!-- ⑩ 樱桃梗顶端的金色小挂环（接最后一颗珠） -->
                                    <g id="mp-ck-eyelet">
                                        <circle cx="24" cy="43.35" r="1.85" fill="none" stroke="#3a2414" stroke-opacity=".42" stroke-width="1.95"/>
                                        <circle cx="24" cy="43.35" r="1.85" fill="none" stroke="url(#mpck-metal)" stroke-width="1.25"/>
                                        <path d="M22.36 42.72 A1.85 1.85 0 0 1 24.72 41.7" stroke="#fff9e4" stroke-width=".38" stroke-linecap="round" opacity=".8"/>
                                    </g>
                                </g>
                            </svg>
<svg class="mp-charm mp-charm-glommer" viewBox="0 0 48 120" aria-hidden="true" hidden>
            <defs>
                <linearGradient id="mpgl-body" gradientUnits="userSpaceOnUse" x1="337.6" y1="270" x2="446.4" y2="862">
                    <stop offset="0" stop-color="#393f6e"/><stop offset=".28" stop-color="#404674"/>
                    <stop offset=".5" stop-color="#454c80"/><stop offset=".68" stop-color="#53729b"/>
                    <stop offset=".84" stop-color="#6791b6"/><stop offset="1" stop-color="#78a9d0"/>
                </linearGradient>
                <linearGradient id="mpgl-hair" x1=".2" y1="0" x2=".8" y2="1">
                    <stop offset="0" stop-color="#4b538c"/><stop offset=".55" stop-color="#434a7d"/><stop offset="1" stop-color="#3a4070"/>
                </linearGradient>
                <linearGradient id="mpgl-wingW" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#fcfbf9"/><stop offset=".55" stop-color="#efeeeb"/><stop offset="1" stop-color="#d3d3d1"/>
                </linearGradient>
                <linearGradient id="mpgl-wingP" x1="0" y1="0" x2="1" y2=".2">
                    <stop offset="0" stop-color="#fdf1e3"/><stop offset=".5" stop-color="#efd3b9"/><stop offset="1" stop-color="#d6a887"/>
                </linearGradient>
                <linearGradient id="mpgl-legA" x1=".3" y1="0" x2=".7" y2="1">
                    <stop offset="0" stop-color="#d4641f"/><stop offset=".18" stop-color="#ec7423"/>
                    <stop offset=".5" stop-color="#e86d20"/><stop offset=".74" stop-color="#e06a20"/>
                    <stop offset=".9" stop-color="#cc5e1e"/><stop offset="1" stop-color="#9c4512"/>
                </linearGradient>
                <linearGradient id="mpgl-legB" x1=".3" y1="0" x2=".7" y2="1">
                    <stop offset="0" stop-color="#7a3e1e"/><stop offset=".3" stop-color="#6a3214"/>
                    <stop offset=".6" stop-color="#5c2810"/><stop offset=".85" stop-color="#5a260f"/>
                    <stop offset="1" stop-color="#3f1706"/>
                </linearGradient>
                <radialGradient id="mpgl-eye" cx=".36" cy=".72" r=".9">
                    <stop offset="0" stop-color="#3a3a44"/><stop offset=".3" stop-color="#101016"/>
                    <stop offset=".7" stop-color="#000000"/><stop offset="1" stop-color="#050508"/>
                </radialGradient>
                <linearGradient id="mpgl-peach" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#d08b56"/><stop offset="1" stop-color="#b06f46"/>
                </linearGradient>
                <radialGradient id="mpgl-bead" cx=".34" cy=".26" r=".86">
                    <stop offset="0" stop-color="#fff6e0"/><stop offset=".28" stop-color="#f5dcaa"/>
                    <stop offset=".58" stop-color="#dcb173"/><stop offset=".84" stop-color="#aa7c45"/><stop offset="1" stop-color="#704c28"/>
                </radialGradient>
                <linearGradient id="mpgl-metal" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stop-color="#fff5da"/><stop offset=".24" stop-color="#eac888"/>
                    <stop offset=".5" stop-color="#a97b3f"/><stop offset=".76" stop-color="#e8c380"/><stop offset="1" stop-color="#7d572c"/>
                </linearGradient>
                <!-- 蛛丝：沿整条丝明暗不匀（一闪一哑），避免一条均匀白线像铁丝 -->
                <linearGradient id="mpgl-silk" gradientUnits="userSpaceOnUse" x1="24" y1="6" x2="24" y2="44">
                    <stop offset="0" stop-color="#ffffff" stop-opacity=".22"/>
                    <stop offset=".09" stop-color="#ffffff" stop-opacity=".8"/>
                    <stop offset=".19" stop-color="#f4faff" stop-opacity=".3"/>
                    <stop offset=".31" stop-color="#ffffff" stop-opacity=".92"/>
                    <stop offset=".44" stop-color="#ffffff" stop-opacity=".36"/>
                    <stop offset=".58" stop-color="#ffffff" stop-opacity=".88"/>
                    <stop offset=".72" stop-color="#f2f9ff" stop-opacity=".28"/>
                    <stop offset=".86" stop-color="#ffffff" stop-opacity=".84"/>
                    <stop offset="1" stop-color="#ffffff" stop-opacity=".26"/>
                </linearGradient>
                <clipPath id="mpgl-bodyClip">
                    <ellipse cx="392" cy="566" rx="340" ry="296"/>
                </clipPath>
            </defs>
            <path id="mp-gl-cord" d="" fill="none" stroke="#ffffff" stroke-width=".34" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
                <path id="mp-gl-cord-hl" d="" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
            <g id="mp-gl-chain-rig">
                            <g class="mp-gl-chain" data-cy="5.4">
                                <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="#3a2414" stroke-opacity=".34" stroke-width="2.2"/>
                                <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="url(#mpgl-metal)" stroke-width="1.52"/>
                                <path d="M21.86 4.64 A2.6 2.6 0 0 1 24.56 2.8" stroke="#fffbea" stroke-width=".42" stroke-linecap="round" opacity=".78"/>
                                <path d="M26.14 6.8 A2.6 2.6 0 0 1 23.34 7.88" stroke="#5c3c18" stroke-width=".35" stroke-linecap="round" opacity=".5"/>
                            </g>
                            <g class="mp-gl-chain" data-cy="24.8">
                                <path d="M 24 6.4 C 23.62 14 24.38 22 24.02 30 C 23.84 36 24.16 40 24 43.6" fill="none" stroke="url(#mpgl-silk)" stroke-width=".3" stroke-linecap="round"/>
                                <path d="M 24.1 6.4 C 24.58 14 23.58 22 24.22 30 C 24.46 36 23.8 40 24 43.6" fill="none" stroke="url(#mpgl-silk)" stroke-width=".18" stroke-linecap="round" opacity=".6"/>
                                <path d="M 24.1 26.4 C 24.7 27.6 25.15 29.2 25.25 31" fill="none" stroke="#ffffff" stroke-width=".14" opacity=".3" stroke-linecap="round"/>
                                <path d="M 23.94 33.8 C 23.4 35 23.05 36.4 22.95 38" fill="none" stroke="#ffffff" stroke-width=".12" opacity=".24" stroke-linecap="round"/>
                            </g>
                        </g>
            <g id="mp-gl-rig">
                <rect id="mp-gl-hit" x="1.5" y="40" width="45" height="60" fill="#fff" fill-opacity="0" pointer-events="all"/>
                <g transform="translate(24.00 44.20) scale(0.0515) translate(-455.0 -75.0)">

                <!-- 左翅外侧的随手素描线 -->
                <g fill="none" stroke="#0a0c14" stroke-linecap="round" opacity=".9">
                    <path d="M 258 128 C 272 108 288 100 302 99" stroke-width="7"/>
                    <path d="M 248 186 C 266 175 282 169 298 167" stroke-width="7"/>
                    <path d="M 268 238 C 280 228 292 223 306 221" stroke-width="7"/>
                </g>
                <!-- 翅膀墨线剪影（按参考图描出来的整块黑边轮廓） -->
                <path d="M 355.0 66.0 Q 362.0 64.0 396.5 66.0 Q 431.0 68.0 431.5 73.5 Q 432.0 79.0 437.5 80.5 Q 443.0 82.0 451.0 88.0 Q 459.0 94.0 462.0 93.5 Q 465.0 93.0 467.0 87.0 Q 469.0 81.0 475.0 76.0 Q 481.0 71.0 507.0 73.0 Q 533.0 75.0 538.0 77.0 Q 543.0 79.0 555.0 91.0 Q 567.0 103.0 578.0 119.5 Q 589.0 136.0 590.0 154.0 Q 591.0 172.0 584.0 196.0 Q 577.0 220.0 564.0 242.5 Q 551.0 265.0 553.5 267.5 Q 556.0 270.0 565.0 272.0 Q 574.0 274.0 579.0 278.5 Q 584.0 283.0 589.5 283.0 Q 595.0 283.0 595.0 293.0 Q 595.0 303.0 554.5 303.0 Q 514.0 303.0 493.5 292.0 Q 473.0 281.0 471.0 283.0 Q 469.0 285.0 469.0 292.0 Q 469.0 299.0 466.5 301.0 Q 464.0 303.0 448.0 303.0 Q 432.0 303.0 429.5 298.5 Q 427.0 294.0 421.5 294.0 Q 416.0 294.0 414.0 291.0 Q 412.0 288.0 402.0 285.0 Q 392.0 282.0 390.5 292.5 Q 389.0 303.0 375.5 303.0 Q 362.0 303.0 346.5 298.5 Q 331.0 294.0 319.5 294.0 Q 308.0 294.0 306.0 298.5 Q 304.0 303.0 292.5 303.0 Q 281.0 303.0 281.0 284.0 Q 281.0 265.0 288.5 265.0 Q 296.0 265.0 303.5 258.5 Q 311.0 252.0 320.5 251.5 Q 330.0 251.0 326.0 245.5 Q 322.0 240.0 322.0 226.5 Q 322.0 213.0 313.0 208.5 Q 304.0 204.0 302.0 195.0 Q 300.0 186.0 300.0 172.5 Q 300.0 159.0 302.0 152.5 Q 304.0 146.0 313.5 140.5 Q 323.0 135.0 320.0 133.0 Q 317.0 131.0 317.0 109.5 Q 317.0 88.0 320.5 83.5 Q 324.0 79.0 330.5 78.0 Q 337.0 77.0 342.5 72.5 Q 348.0 68.0 355.0 66.0 Z" fill="#0a0c14"/>
                <!-- 蜜桃色内衬 + 白色羽瓣 + 羽面褶线（都裁在羽瓣范围内） -->
                <clipPath id="mpgl-wingClip">
                    <path d="M 375.5 96.5 Q 380.0 93.0 387.5 93.5 Q 395.0 94.0 400.5 98.0 Q 406.0 102.0 413.0 104.5 Q 420.0 107.0 428.5 114.5 Q 437.0 122.0 441.5 128.5 Q 446.0 135.0 449.0 143.5 Q 452.0 152.0 451.0 192.5 Q 450.0 233.0 448.5 241.0 Q 447.0 249.0 441.5 235.5 Q 436.0 222.0 436.0 209.5 Q 436.0 197.0 434.0 194.5 Q 432.0 192.0 430.5 182.0 Q 429.0 172.0 424.5 161.0 Q 420.0 150.0 415.5 146.5 Q 411.0 143.0 411.0 137.0 Q 411.0 131.0 405.5 119.5 Q 400.0 108.0 389.5 108.0 Q 379.0 108.0 375.5 106.5 Q 372.0 105.0 373.0 104.0 Q 374.0 103.0 372.5 101.5 Q 371.0 100.0 375.5 96.5 Z"/>
                    <path d="M 518.5 108.0 Q 523.0 106.0 526.5 106.5 Q 530.0 107.0 536.5 112.5 Q 543.0 118.0 543.0 120.5 Q 543.0 123.0 549.5 132.0 Q 556.0 141.0 559.0 156.0 Q 562.0 171.0 561.5 176.5 Q 561.0 182.0 557.5 190.5 Q 554.0 199.0 539.0 224.0 Q 524.0 249.0 521.0 252.0 Q 518.0 255.0 516.0 255.0 Q 514.0 255.0 513.0 247.5 Q 512.0 240.0 518.0 233.0 Q 524.0 226.0 527.5 211.0 Q 531.0 196.0 533.5 165.5 Q 536.0 135.0 538.0 134.5 Q 540.0 134.0 538.5 131.0 Q 537.0 128.0 529.5 124.5 Q 522.0 121.0 518.0 115.5 Q 514.0 110.0 518.5 108.0 Z"/>
                    <path d="M 363.5 119.0 Q 365.0 118.0 384.0 118.0 Q 403.0 118.0 406.0 125.5 Q 409.0 133.0 408.5 138.5 Q 408.0 144.0 413.5 147.5 Q 419.0 151.0 423.0 161.5 Q 427.0 172.0 428.5 181.5 Q 430.0 191.0 432.0 194.0 Q 434.0 197.0 435.5 213.0 Q 437.0 229.0 430.5 229.0 Q 424.0 229.0 410.0 233.5 Q 396.0 238.0 383.5 238.0 Q 371.0 238.0 362.5 232.5 Q 354.0 227.0 353.5 224.5 Q 353.0 222.0 356.5 218.5 Q 360.0 215.0 373.5 216.0 Q 387.0 217.0 394.0 213.5 Q 401.0 210.0 400.0 205.5 Q 399.0 201.0 386.0 200.0 Q 373.0 199.0 361.0 193.5 Q 349.0 188.0 345.5 188.0 Q 342.0 188.0 341.5 186.5 Q 341.0 185.0 346.5 183.5 Q 352.0 182.0 351.5 178.5 Q 351.0 175.0 341.5 176.0 Q 332.0 177.0 331.0 175.0 Q 330.0 173.0 330.0 170.0 Q 330.0 167.0 335.5 162.0 Q 341.0 157.0 371.0 158.5 Q 401.0 160.0 400.0 155.5 Q 399.0 151.0 381.5 139.0 Q 364.0 127.0 363.0 123.5 Q 362.0 120.0 363.5 119.0 Z"/>
                    <path d="M 500.0 126.0 Q 499.0 120.0 504.0 121.0 Q 509.0 122.0 521.5 129.5 Q 534.0 137.0 532.0 165.0 Q 530.0 193.0 526.0 209.0 Q 522.0 225.0 516.0 233.5 Q 510.0 242.0 498.0 239.0 Q 486.0 236.0 482.0 231.5 Q 478.0 227.0 478.5 220.0 Q 479.0 213.0 486.0 212.0 Q 493.0 211.0 493.5 207.5 Q 494.0 204.0 488.5 200.0 Q 483.0 196.0 479.5 172.0 Q 476.0 148.0 482.0 150.0 Q 488.0 152.0 497.5 161.0 Q 507.0 170.0 511.5 169.5 Q 516.0 169.0 516.0 164.5 Q 516.0 160.0 508.5 146.0 Q 501.0 132.0 500.0 126.0 Z"/>
                </clipPath>
                <g fill="url(#mpgl-wingP)">
                    <path d="M 375.5 96.5 Q 380.0 93.0 387.5 93.5 Q 395.0 94.0 400.5 98.0 Q 406.0 102.0 413.0 104.5 Q 420.0 107.0 428.5 114.5 Q 437.0 122.0 441.5 128.5 Q 446.0 135.0 449.0 143.5 Q 452.0 152.0 451.0 192.5 Q 450.0 233.0 448.5 241.0 Q 447.0 249.0 441.5 235.5 Q 436.0 222.0 436.0 209.5 Q 436.0 197.0 434.0 194.5 Q 432.0 192.0 430.5 182.0 Q 429.0 172.0 424.5 161.0 Q 420.0 150.0 415.5 146.5 Q 411.0 143.0 411.0 137.0 Q 411.0 131.0 405.5 119.5 Q 400.0 108.0 389.5 108.0 Q 379.0 108.0 375.5 106.5 Q 372.0 105.0 373.0 104.0 Q 374.0 103.0 372.5 101.5 Q 371.0 100.0 375.5 96.5 Z"/>
                    <path d="M 518.5 108.0 Q 523.0 106.0 526.5 106.5 Q 530.0 107.0 536.5 112.5 Q 543.0 118.0 543.0 120.5 Q 543.0 123.0 549.5 132.0 Q 556.0 141.0 559.0 156.0 Q 562.0 171.0 561.5 176.5 Q 561.0 182.0 557.5 190.5 Q 554.0 199.0 539.0 224.0 Q 524.0 249.0 521.0 252.0 Q 518.0 255.0 516.0 255.0 Q 514.0 255.0 513.0 247.5 Q 512.0 240.0 518.0 233.0 Q 524.0 226.0 527.5 211.0 Q 531.0 196.0 533.5 165.5 Q 536.0 135.0 538.0 134.5 Q 540.0 134.0 538.5 131.0 Q 537.0 128.0 529.5 124.5 Q 522.0 121.0 518.0 115.5 Q 514.0 110.0 518.5 108.0 Z"/>
                </g>
                <g fill="url(#mpgl-wingW)">
                    <path d="M 363.5 119.0 Q 365.0 118.0 384.0 118.0 Q 403.0 118.0 406.0 125.5 Q 409.0 133.0 408.5 138.5 Q 408.0 144.0 413.5 147.5 Q 419.0 151.0 423.0 161.5 Q 427.0 172.0 428.5 181.5 Q 430.0 191.0 432.0 194.0 Q 434.0 197.0 435.5 213.0 Q 437.0 229.0 430.5 229.0 Q 424.0 229.0 410.0 233.5 Q 396.0 238.0 383.5 238.0 Q 371.0 238.0 362.5 232.5 Q 354.0 227.0 353.5 224.5 Q 353.0 222.0 356.5 218.5 Q 360.0 215.0 373.5 216.0 Q 387.0 217.0 394.0 213.5 Q 401.0 210.0 400.0 205.5 Q 399.0 201.0 386.0 200.0 Q 373.0 199.0 361.0 193.5 Q 349.0 188.0 345.5 188.0 Q 342.0 188.0 341.5 186.5 Q 341.0 185.0 346.5 183.5 Q 352.0 182.0 351.5 178.5 Q 351.0 175.0 341.5 176.0 Q 332.0 177.0 331.0 175.0 Q 330.0 173.0 330.0 170.0 Q 330.0 167.0 335.5 162.0 Q 341.0 157.0 371.0 158.5 Q 401.0 160.0 400.0 155.5 Q 399.0 151.0 381.5 139.0 Q 364.0 127.0 363.0 123.5 Q 362.0 120.0 363.5 119.0 Z"/>
                    <path d="M 500.0 126.0 Q 499.0 120.0 504.0 121.0 Q 509.0 122.0 521.5 129.5 Q 534.0 137.0 532.0 165.0 Q 530.0 193.0 526.0 209.0 Q 522.0 225.0 516.0 233.5 Q 510.0 242.0 498.0 239.0 Q 486.0 236.0 482.0 231.5 Q 478.0 227.0 478.5 220.0 Q 479.0 213.0 486.0 212.0 Q 493.0 211.0 493.5 207.5 Q 494.0 204.0 488.5 200.0 Q 483.0 196.0 479.5 172.0 Q 476.0 148.0 482.0 150.0 Q 488.0 152.0 497.5 161.0 Q 507.0 170.0 511.5 169.5 Q 516.0 169.0 516.0 164.5 Q 516.0 160.0 508.5 146.0 Q 501.0 132.0 500.0 126.0 Z"/>
                </g>
                <g clip-path="url(#mpgl-wingClip)" fill="none" stroke-linecap="round">
                        <path d="M 358 144 C 376 152 396 152 412 146" stroke="#c4c4c2" stroke-width="6" opacity=".6"/>
                        <path d="M 358 222 C 376 230 396 229 412 222" stroke="#c4c4c2" stroke-width="6" opacity=".6"/>
                        <path d="M 492 160 C 506 170 520 170 532 162" stroke="#c4c4c2" stroke-width="6" opacity=".55"/>
                        <path d="M 486 226 C 498 234 512 232 524 224" stroke="#c4c4c2" stroke-width="6" opacity=".55"/>
                        <path d="M 386 100 C 400 120 416 150 428 182 C 438 208 444 230 444 248" stroke="#b98763" stroke-width="6" opacity=".45"/>
                        <path d="M 530 112 C 540 130 546 152 547 178 C 548 204 542 228 533 248" stroke="#b98763" stroke-width="6" opacity=".45"/>
                </g>


                <g fill="#0a0c14" stroke="#0a0c14" stroke-width="20" stroke-linejoin="round">
                    <path d="M 177 798 C 174 828 184 872 199 905 C 205 918 211 930 216 930 C 221 928 227 904 230 872 C 232 848 231 818 228 800 Z"/>
                    <path d="M 243 828 C 243 854 252 880 262 900 C 266 908 273 910 277 903 C 286 884 295 858 295 836 Z"/>
                    <path d="M 396 858 C 395 892 395 932 397 958 C 398 974 402 989 407 990 C 413 991 421 972 430 946 C 439 920 447 894 449 872 C 450 864 449 860 448 858 Z"/>
                    <path d="M 497 844 C 496 872 497 902 500 926 C 502 940 506 952 510 952 C 514 952 521 938 529 914 C 537 890 546 866 548 846 Z"/>
                </g>    <clipPath id="mpgl-legClip-g1"><path d="M 177 798 C 174 828 184 872 199 905 C 205 918 211 930 216 930 C 221 928 227 904 230 872 C 232 848 231 818 228 800 Z"/></clipPath>
                <clipPath id="mpgl-legClip-g2"><path d="M 243 828 C 243 854 252 880 262 900 C 266 908 273 910 277 903 C 286 884 295 858 295 836 Z"/></clipPath>
                <clipPath id="mpgl-legClip-g3"><path d="M 396 858 C 395 892 395 932 397 958 C 398 974 402 989 407 990 C 413 991 421 972 430 946 C 439 920 447 894 449 872 C 450 864 449 860 448 858 Z"/></clipPath>
                <clipPath id="mpgl-legClip-g4"><path d="M 497 844 C 496 872 497 902 500 926 C 502 940 506 952 510 952 C 514 952 521 938 529 914 C 537 890 546 866 548 846 Z"/></clipPath>
                <path d="M 177 798 C 174 828 184 872 199 905 C 205 918 211 930 216 930 C 221 928 227 904 230 872 C 232 848 231 818 228 800 Z" fill="url(#mpgl-legA)"/>
                <g clip-path="url(#mpgl-legClip-g1)" fill="none" stroke-linecap="round">
                    <path d="M 180 816 C 178 842 187 876 201 904" stroke="#a54a18" stroke-width="13" opacity=".5"/>
                    <path d="M 207 824 C 206 854 209 882 215 904" stroke="#f48a35" stroke-width="13" opacity=".7"/>
                    <path d="M 178 868 C 194 864 214 861 232 864" stroke="#8c3608" stroke-width="12" opacity=".85"/>
                </g>
                <path d="M 243 828 C 243 854 252 880 262 900 C 266 908 273 910 277 903 C 286 884 295 858 295 836 Z" fill="url(#mpgl-legB)"/>
                <g clip-path="url(#mpgl-legClip-g2)" fill="none" stroke-linecap="round">
                    <path d="M 246 870 C 260 866 278 865 293 868" stroke="#8f421c" stroke-width="10" opacity=".8"/>
                    <path d="M 252 883 C 265 880 281 879 294 881" stroke="#45180a" stroke-width="8" opacity=".7"/>
                    <path d="M 258 893 C 266 890 276 889 285 891" stroke="#8a3d18" stroke-width="9" opacity=".75"/>
                    <path d="M 262 902 C 268 900 274 899 279 900" stroke="#431606" stroke-width="6" opacity=".6"/>
                </g>
                <path d="M 396 858 C 395 892 395 932 397 958 C 398 974 402 989 407 990 C 413 991 421 972 430 946 C 439 920 447 894 449 872 C 450 864 449 860 448 858 Z" fill="url(#mpgl-legA)"/>
                <g clip-path="url(#mpgl-legClip-g3)" fill="none" stroke-linecap="round">
                    <path d="M 397 872 C 396 902 396 940 399 964" stroke="#9c4a1b" stroke-width="12" opacity=".55"/>
                    <path d="M 421 884 C 418 908 415 930 413 950" stroke="#f08332" stroke-width="16" opacity=".6"/>
                    <path d="M 396 878 C 412 874 433 872 450 876" stroke="#9c3f0d" stroke-width="10" opacity=".85"/>
                    <path d="M 440 920 C 428 928 413 937 399 945" stroke="#8c3608" stroke-width="12" opacity=".82"/>
                </g>
                <path d="M 497 844 C 496 872 497 902 500 926 C 502 940 506 952 510 952 C 514 952 521 938 529 914 C 537 890 546 866 548 846 Z" fill="url(#mpgl-legB)"/>
                <g clip-path="url(#mpgl-legClip-g4)" fill="none" stroke-linecap="round">
                    <path d="M 500 868 C 514 864 532 862 546 866" stroke="#8a4522" stroke-width="8" opacity=".8"/>
                    <path d="M 499 877 C 514 874 530 872 545 875" stroke="#42200c" stroke-width="7" opacity=".7"/>
                    <path d="M 499 885 C 514 882 530 880 544 883" stroke="#7c3a16" stroke-width="8" opacity=".75"/>
                    <path d="M 500 899 C 512 896 524 895 538 897" stroke="#3a1403" stroke-width="8" opacity=".7"/>
                    <path d="M 501 918 C 510 914 520 912 531 914" stroke="#86401c" stroke-width="8" opacity=".7"/>
                </g>


                <!-- 身体墨线底：大椭圆 + 几撮弧形毛尖 + 外圈小鼓包 -->
                <g fill="#0a0c14" stroke="#0a0c14" stroke-linejoin="round">
                    <ellipse cx="392" cy="566" rx="340" ry="296" stroke-width="30"/>
                    <path d="M 76 572 Q 30 590 12 612 Q 46 628 80 636 Z" stroke-width="12"/>
                    <path d="M 100 692 Q 62 716 52 742 Q 86 750 114 752 Z" stroke-width="12"/>
                    <path d="M 298 838 Q 282 858 272 874 Q 302 874 322 868 Z" stroke-width="10"/>
                    <path d="M 602 796 Q 626 812 642 828 Q 612 836 590 840 Z" stroke-width="10"/>
                    <path d="M 390 272 Q 380 250 372 234 Q 400 246 426 262 Z" stroke-width="10"/>
                    <path d="M 184 334 Q 158 314 140 304 Q 168 302 206 304 Z" stroke-width="10"/>
                    <circle cx="92" cy="482" r="26" stroke-width="0"/>
                    <circle cx="74" cy="562" r="24" stroke-width="0"/>
                    <circle cx="102" cy="690" r="26" stroke-width="0"/>
                    <circle cx="156" cy="784" r="24" stroke-width="0"/>
                    <circle cx="252" cy="846" r="24" stroke-width="0"/>
                    <circle cx="356" cy="862" r="20" stroke-width="0"/>
                    <circle cx="480" cy="856" r="20" stroke-width="0"/>
                    <circle cx="588" cy="816" r="24" stroke-width="0"/>
                    <circle cx="664" cy="750" r="22" stroke-width="0"/>
                </g>
                <!-- 身体铺色 -->
                <ellipse cx="392" cy="566" rx="340" ry="296" fill="url(#mpgl-body)"/>
                <g clip-path="url(#mpgl-bodyClip)">
                    <!-- 左侧冷光勾边（三层由宽到窄） -->
                    <path d="M 94 442 C 68 542 68 650 112 742" fill="none" stroke="#a6d1ef" stroke-width="64" stroke-linecap="round" opacity=".17"/>
                    <path d="M 94 442 C 68 542 68 650 112 742" fill="none" stroke="#b4daf3" stroke-width="40" stroke-linecap="round" opacity=".2"/>
                    <path d="M 100 472 C 82 560 84 640 116 710" fill="none" stroke="#d4ecfa" stroke-width="14" stroke-linecap="round" opacity=".2"/>
                    <!-- 全身绒毛短撇（按参考图采样：位置/走向/长度来自参考图，笔触做成中间鼓两头尖的手绘弯叶形） -->
                    <g fill="#0a0c17" opacity=".93">
            <path d="M347.3 284.5L354.2 292.7L362.4 298.9L371.7 303.1L381.6 305.2L391.8 305.3L401.9 303.9L411.9 301.3L411.9 301.3L401.9 299.5L392.7 297.0L383.9 294.2L375.4 291.4L366.7 288.9L357.5 286.6L347.3 284.5Z"/>
                            <path d="M309.9 294.4L319.5 297.6L328.3 301.9L336.5 307.0L344.2 312.4L352.0 317.7L360.1 323.2L368.3 329.2L368.3 329.2L362.9 320.4L356.2 312.6L348.2 306.4L339.3 301.8L329.7 298.5L319.9 296.2L309.9 294.4Z"/>
                            <path d="M406.7 332.3L403.7 341.9L401.9 351.7L401.8 361.5L403.6 371.0L407.3 380.1L412.5 388.5L418.9 396.3L418.9 396.3L415.6 386.9L413.3 377.9L411.3 369.1L409.6 360.4L408.1 351.5L406.9 342.2L406.7 332.3Z"/>
                            <path d="M250.7 344.5L256.9 352.4L264.3 358.5L272.7 362.7L281.7 364.8L291.1 364.7L300.4 362.8L309.7 359.5L309.7 359.5L300.0 360.2L291.1 359.5L282.9 357.9L275.1 355.7L267.3 352.9L259.3 349.2L250.7 344.5Z"/>
                            <path d="M156.0 372.4L163.8 372.6L171.7 372.5L179.4 371.8L187.0 370.0L194.2 366.8L200.6 362.2L206.4 356.6L206.4 356.6L198.8 358.9L191.6 361.1L184.7 363.6L177.9 366.3L171.0 369.0L163.7 371.2L156.0 372.4Z"/>
                            <path d="M334.6 369.4L337.9 375.9L341.7 382.1L346.2 387.7L351.5 392.7L357.3 396.9L363.6 400.5L370.2 403.6L370.2 403.6L365.2 398.5L360.3 393.3L355.5 388.3L350.5 383.5L345.3 378.8L340.0 374.2L334.6 369.4Z"/>
                            <path d="M220.3 377.9L227.3 383.4L235.0 387.7L243.2 390.4L251.7 391.5L260.4 391.1L268.9 389.3L277.3 386.5L277.3 386.5L268.6 386.6L260.3 385.9L252.4 384.7L244.7 383.3L236.8 381.8L228.8 380.1L220.3 377.9Z"/>
                            <path d="M167.5 466.6L177.6 464.5L187.3 461.1L196.0 456.0L203.3 449.0L208.7 440.5L212.4 430.9L214.7 420.8L214.7 420.8L207.5 427.8L200.3 434.0L193.5 439.9L187.3 446.1L181.2 452.7L174.8 459.7L167.5 466.6Z"/>
                            <path d="M93.6 465.0L99.7 461.4L105.3 457.1L110.1 452.0L113.9 446.2L116.7 439.8L118.5 433.0L119.6 426.0L119.6 426.0L116.2 432.1L112.5 437.8L108.8 443.1L105.2 448.4L101.6 453.8L97.8 459.4L93.6 465.0Z"/>
                            <path d="M130.6 475.6L136.3 471.8L142.4 468.9L148.6 466.7L154.7 464.5L160.5 462.0L166.4 458.9L172.6 455.4L172.6 455.4L165.4 454.7L158.3 455.3L151.7 457.7L145.7 461.3L140.4 465.8L135.5 470.7L130.6 475.6Z"/>
                            <path d="M83.9 503.8L90.0 501.2L95.2 497.5L99.4 492.9L102.6 487.5L104.7 481.6L105.8 475.4L106.3 469.0L106.3 469.0L103.7 474.7L100.8 479.9L97.6 484.7L94.4 489.3L91.1 493.9L87.7 498.7L83.9 503.8Z"/>
                            <path d="M198.0 520.5L208.3 518.9L217.9 516.3L226.5 511.9L233.6 505.3L238.3 496.6L240.4 486.6L240.2 475.9L240.2 475.9L235.9 485.4L231.2 493.1L226.5 499.8L221.4 505.9L215.4 511.7L207.6 516.9L198.0 520.5Z"/>
                            <path d="M83.7 578.1L87.8 565.2L92.5 553.0L97.6 541.3L103.2 529.9L109.4 518.7L116.5 507.6L124.7 496.9L124.7 496.9L114.7 506.1L105.7 516.1L98.1 527.0L92.0 538.8L87.5 551.3L84.8 564.5L83.7 578.1Z"/>
                            <path d="M181.5 570.9L187.7 566.0L194.1 561.2L200.3 556.0L205.8 550.3L210.4 543.7L213.7 536.3L216.1 528.5L216.1 528.5L210.2 534.1L204.8 539.7L200.0 545.7L195.6 552.1L191.3 558.6L186.7 565.0L181.5 570.9Z"/>
                            <path d="M90.9 639.6L98.3 635.5L105.4 631.0L111.6 625.3L115.8 618.1L117.3 609.8L115.8 601.1L112.1 592.8L112.1 592.8L109.2 601.0L106.2 607.8L103.9 613.8L102.1 620.0L99.9 626.6L96.3 633.4L90.9 639.6Z"/>
                            <path d="M104.6 564.8L107.4 572.8L108.6 580.5L108.9 587.8L109.1 594.7L109.6 601.6L110.3 609.3L110.4 618.0L110.4 618.0L115.6 610.7L119.1 602.7L120.2 594.3L118.8 586.0L115.2 578.3L110.2 571.4L104.6 564.8Z"/>
                            <path d="M105.1 582.7L112.1 577.4L118.4 571.3L123.8 564.4L127.9 556.8L130.7 548.6L132.3 540.0L133.3 531.3L133.3 531.3L128.7 538.6L124.0 545.6L119.5 552.6L115.6 559.6L112.0 567.0L108.6 574.8L105.1 582.7Z"/>
                            <path d="M183.2 635.0L195.8 628.5L206.7 619.9L215.8 609.6L222.9 598.0L228.3 585.4L231.9 572.2L234.2 558.4L234.2 558.4L228.9 571.1L222.5 582.8L215.6 593.6L208.2 603.9L200.4 614.0L192.0 624.2L183.2 635.0Z"/>
                            <path d="M117.8 675.1L117.4 661.0L118.8 647.4L121.6 634.4L125.1 621.9L129.2 609.4L133.8 596.7L139.6 583.7L139.6 583.7L130.4 594.7L123.0 606.8L117.9 619.7L115.3 633.3L114.7 647.1L115.7 661.1L117.8 675.1Z"/>
                            <path d="M427.5 620.8L432.1 632.4L435.7 643.9L438.6 655.3L441.0 666.7L442.6 678.3L443.5 690.3L443.3 702.8L443.3 702.8L445.9 690.5L447.2 678.1L446.8 665.8L444.6 653.8L440.6 642.2L434.8 631.1L427.5 620.8Z"/>
                            <path d="M199.6 666.9L203.4 662.1L206.7 657.1L209.1 651.6L210.7 645.9L211.2 639.9L211.0 633.9L210.2 627.9L210.2 627.9L208.5 633.6L206.6 639.1L204.8 644.5L203.3 649.9L202.1 655.3L200.9 661.0L199.6 666.9Z"/>
                            <path d="M147.0 631.3L145.4 636.2L143.9 641.2L143.0 646.3L143.1 651.5L144.5 656.6L147.3 661.1L151.0 665.1L151.0 665.1L150.5 659.8L150.0 655.0L149.2 650.5L148.1 646.0L147.1 641.3L146.6 636.4L147.0 631.3Z"/>
                            <path d="M160.5 696.1L165.2 691.1L168.9 685.6L171.2 679.5L171.9 673.1L171.0 666.6L168.6 660.4L165.1 654.5L165.1 654.5L166.1 661.1L166.3 667.2L165.9 672.9L165.3 678.3L164.3 683.9L162.8 689.8L160.5 696.1Z"/>
                            <path d="M237.5 710.4L244.4 706.3L251.0 701.9L257.0 696.7L262.0 690.6L265.8 683.6L268.4 676.0L269.9 668.0L269.9 668.0L265.6 674.8L261.2 681.0L256.9 687.1L252.7 693.1L248.3 699.1L243.3 705.0L237.5 710.4Z"/>
                            <path d="M115.5 674.5L113.6 680.0L111.9 685.6L110.8 691.4L110.7 697.3L111.8 703.0L113.8 708.6L116.5 713.9L116.5 713.9L116.7 708.0L116.9 702.4L116.9 696.9L116.5 691.5L116.0 685.9L115.5 680.3L115.5 674.5Z"/>
                            <path d="M112.8 695.6L116.0 701.7L119.2 706.9L122.5 711.3L126.2 715.4L130.2 719.5L134.4 724.0L138.4 729.2L138.4 729.2L138.1 722.5L137.0 715.9L134.7 709.6L131.1 704.1L126.0 699.7L119.9 696.8L112.8 695.6Z"/>
                            <path d="M139.1 700.9L146.1 711.6L153.0 722.0L159.7 732.3L166.3 742.6L172.7 753.2L178.9 764.1L184.5 775.5L184.5 775.5L180.9 763.2L176.5 751.3L171.2 739.8L164.9 728.9L157.4 718.7L148.8 709.3L139.1 700.9Z"/>
                            <path d="M194.9 704.7L192.8 716.8L192.3 728.8L193.3 740.7L195.7 752.5L199.3 763.9L203.8 775.0L209.1 785.9L209.1 785.9L205.9 774.3L203.4 762.8L201.4 751.3L199.7 739.8L198.1 728.4L196.6 716.7L194.9 704.7Z"/>
                            <path d="M292.6 752.4L297.7 747.7L302.2 742.4L305.7 736.5L307.9 730.0L308.8 723.2L308.4 716.3L307.0 709.4L307.0 709.4L305.7 716.2L303.9 722.5L302.0 728.4L300.1 734.3L298.1 740.2L295.7 746.3L292.6 752.4Z"/>
                            <path d="M425.8 750.9L429.8 746.3L433.3 741.5L435.9 736.2L437.0 730.4L436.4 724.5L434.1 718.9L430.4 713.7L430.4 713.7L430.9 719.8L430.9 725.2L430.8 730.2L430.6 735.1L430.0 740.2L428.5 745.6L425.8 750.9Z"/>
                            <path d="M611.8 758.9L614.3 753.2L616.9 747.5L619.1 741.6L620.5 735.6L620.8 729.3L619.8 723.0L617.8 716.9L617.8 716.9L616.3 723.1L615.1 729.0L614.4 734.9L614.1 740.8L613.9 746.8L613.2 752.9L611.8 758.9Z"/>
                            <path d="M631.7 765.4L638.0 761.9L642.8 757.0L646.2 751.3L648.3 744.9L649.2 738.3L649.1 731.6L648.3 724.8L648.3 724.8L646.3 731.1L643.7 736.9L641.0 742.3L638.3 747.6L635.8 752.9L633.6 758.7L631.7 765.4Z"/>
                            <path d="M468.4 817.2L474.1 808.3L479.8 799.3L484.9 790.0L489.1 780.3L492.1 770.1L493.6 759.5L494.0 748.8L494.0 748.8L490.2 758.7L486.4 768.5L483.1 778.2L480.0 788.0L476.7 797.9L473.0 807.7L468.4 817.2Z"/>
                            <path d="M367.6 796.4L374.4 791.6L379.9 785.8L383.7 779.1L385.6 771.7L385.5 764.0L383.8 756.3L380.6 748.6L380.6 748.6L381.4 756.7L381.0 764.0L379.8 770.7L377.9 776.9L375.5 783.2L372.1 789.7L367.6 796.4Z"/>
                            <path d="M516.8 807.5L518.9 798.9L521.8 790.7L525.1 782.9L528.4 775.3L531.7 767.5L535.0 759.6L538.8 751.5L538.8 751.5L532.4 757.9L527.0 765.0L522.7 772.8L519.8 781.1L518.0 789.8L517.2 798.6L516.8 807.5Z"/>
                            <path d="M207.8 770.2L209.3 781.5L212.8 791.6L218.4 800.2L226.0 806.8L235.3 811.1L245.7 813.3L257.0 813.8L257.0 813.8L246.3 810.8L237.3 806.6L229.8 801.5L223.4 795.7L217.6 788.8L212.4 780.4L207.8 770.2Z"/>
                            <path d="M445.0 800.9L446.5 795.7L448.8 791.0L451.4 786.6L454.1 782.4L456.5 778.0L458.6 773.2L460.8 768.1L460.8 768.1L455.9 771.0L451.7 774.8L448.7 779.5L446.9 784.6L445.9 790.0L445.4 795.5L445.0 800.9Z"/>
                            <path d="M525.7 823.5L533.7 817.1L541.6 810.6L549.2 803.6L556.0 795.9L561.7 787.4L566.1 778.0L569.3 768.1L569.3 768.1L562.7 776.0L556.4 783.9L550.4 791.8L544.8 800.0L539.0 808.2L532.7 816.2L525.7 823.5Z"/>
                            <path d="M236.6 772.5L243.4 779.2L249.8 786.2L256.1 793.1L262.7 799.4L269.9 805.3L277.5 810.9L285.4 816.5L285.4 816.5L280.8 807.9L275.5 799.8L269.3 792.5L262.0 786.3L253.9 781.1L245.3 776.7L236.6 772.5Z"/>
                            <path d="M401.4 809.1L404.8 805.3L407.8 801.0L410.0 796.5L411.2 791.6L411.6 786.5L411.3 781.4L410.4 776.3L410.4 776.3L408.8 781.1L407.1 785.7L405.5 790.2L404.1 794.6L403.1 799.3L402.3 804.1L401.4 809.1Z"/>
                            <path d="M351.2 781.8L352.0 794.7L354.3 807.1L358.3 819.0L364.1 830.2L371.4 840.3L380.1 849.6L389.8 858.0L389.8 858.0L381.9 848.0L375.1 837.7L369.2 827.2L363.9 816.5L359.2 805.5L354.9 794.0L351.2 781.8Z"/>
                            <path d="M332.7 804.8L336.3 809.8L339.2 814.1L341.6 818.2L343.6 822.3L345.4 826.8L346.5 832.0L346.9 838.0L346.9 838.0L348.7 832.1L349.5 826.3L349.0 820.6L347.0 815.2L343.5 810.6L338.7 807.0L332.7 804.8Z"/>
                            <path d="M429.9 853.3L433.6 849.7L436.9 845.8L439.3 841.4L441.0 836.7L441.9 831.7L442.2 826.6L442.1 821.5L442.1 821.5L439.9 826.0L437.6 830.4L435.5 834.7L433.7 839.0L432.2 843.5L431.0 848.3L429.9 853.3Z"/>
                            <path d="M510.4 839.7L514.6 830.3L519.9 821.8L526.0 814.2L532.4 807.2L539.0 800.4L545.9 793.4L553.6 786.3L553.6 786.3L543.8 790.4L535.0 795.9L527.6 802.9L521.7 811.2L517.1 820.2L513.5 829.8L510.4 839.7Z"/>
                            <path d="M115.4 681.7L117.7 673.9L119.4 666.3L120.9 658.8L122.1 651.4L123.3 643.8L124.7 636.1L126.6 628.3L126.6 628.3L122.3 635.2L118.6 642.3L115.7 649.8L113.8 657.6L113.0 665.6L113.5 673.7L115.4 681.7Z"/>
                            <path d="M75.0 597.8L76.8 590.0L79.2 582.4L81.8 575.0L84.2 567.6L86.1 560.0L87.5 552.2L89.0 544.2L89.0 544.2L84.0 550.8L79.9 557.9L77.0 565.5L75.3 573.4L74.8 581.6L74.8 589.7L75.0 597.8Z"/>
                            <path d="M363.8 822.5L372.5 827.0L380.8 831.5L389.0 835.7L397.3 839.8L405.6 843.9L413.9 848.4L422.2 853.5L422.2 853.5L415.8 846.1L408.7 839.2L401.0 833.3L392.5 828.5L383.4 825.1L373.7 823.1L363.8 822.5Z"/>
                            <path d="M433.0 841.4L442.1 841.9L451.3 842.4L460.4 842.3L469.5 841.2L478.4 838.9L486.9 835.2L495.0 830.6L495.0 830.6L485.9 831.9L477.0 833.2L468.3 834.8L459.7 836.8L451.0 838.9L442.1 840.5L433.0 841.4Z"/>
                            <path d="M122.8 621.9L129.7 616.0L135.9 609.7L141.0 602.6L144.6 594.7L146.2 586.1L145.6 577.1L143.2 568.1L143.2 568.1L142.0 577.1L140.4 585.3L138.5 592.9L136.2 600.4L133.2 607.9L128.8 615.2L122.8 621.9Z"/>
                            <path d="M170.8 739.7L176.8 744.8L181.1 750.4L184.2 756.1L186.6 761.7L188.7 767.6L190.3 774.4L191.2 782.3L191.2 782.3L193.6 774.5L194.3 766.8L193.0 759.4L189.6 752.8L184.4 747.4L178.0 743.2L170.8 739.7Z"/>
                            <path d="M563.5 812.4L567.2 805.3L571.6 798.7L576.2 792.4L580.7 786.2L584.8 779.7L588.6 772.8L592.5 765.6L592.5 765.6L585.7 770.3L579.7 775.8L574.7 782.2L571.0 789.4L568.1 796.9L565.8 804.7L563.5 812.4Z"/>
                            <path d="M76.2 618.0L80.9 612.2L84.8 605.9L87.6 599.1L89.2 592.0L89.6 584.7L89.1 577.3L87.8 570.0L87.8 570.0L86.5 577.2L84.9 584.1L83.1 590.8L81.3 597.3L79.7 604.0L78.0 610.8L76.2 618.0Z"/>
                            <path d="M237.0 743.8L237.6 753.6L239.6 763.0L243.4 771.6L248.8 779.2L255.8 785.5L264.0 790.4L273.0 794.2L273.0 794.2L265.5 788.2L259.1 781.8L253.6 775.1L248.8 768.3L244.3 761.0L240.3 752.9L237.0 743.8Z"/>
                            <path d="M497.7 823.1L503.1 816.7L508.2 810.2L512.7 803.3L516.3 795.8L518.5 787.8L519.0 779.4L518.3 770.9L518.3 770.9L515.5 778.9L512.9 786.4L510.5 793.8L508.2 801.3L505.6 808.7L502.2 816.1L497.7 823.1Z"/>
                            <path d="M187.3 743.5L192.6 750.4L197.1 757.8L201.1 765.3L205.1 772.6L209.3 779.8L214.0 787.0L218.7 794.5L218.7 794.5L217.5 785.6L215.1 777.0L211.4 769.0L206.4 761.8L200.4 755.3L193.9 749.3L187.3 743.5Z"/>
                            <path d="M448.8 831.4L454.4 826.0L459.9 820.5L465.0 814.5L469.1 807.8L471.9 800.5L473.1 792.6L473.2 784.6L473.2 784.6L469.2 791.4L465.4 797.9L462.1 804.5L459.2 811.2L456.3 818.1L453.0 825.0L448.8 831.4Z"/>
                            <path d="M191.9 694.4L190.8 702.7L189.7 711.0L189.0 719.4L189.4 727.8L191.0 736.1L194.1 744.0L198.1 751.6L198.1 751.6L198.0 743.1L197.6 734.9L196.7 726.9L195.2 718.9L193.6 710.9L192.3 702.7L191.9 694.4Z"/>
                            <path d="M92.1 678.5L91.8 668.3L92.6 658.5L93.9 649.2L95.4 640.1L97.0 630.9L99.0 621.3L101.9 611.5L101.9 611.5L95.8 619.9L90.8 628.9L87.5 638.5L86.2 648.5L86.8 658.6L88.9 668.6L92.1 678.5Z"/>
                            <path d="M359.5 818.6L359.0 811.2L359.2 804.1L359.8 797.3L360.3 790.6L360.8 783.8L361.4 776.8L362.5 769.4L362.5 769.4L358.7 775.9L355.8 782.7L354.0 789.9L353.7 797.2L354.7 804.5L356.7 811.6L359.5 818.6Z"/>
                            <path d="M139.6 679.2L143.4 687.2L146.2 695.5L148.3 703.8L150.4 711.9L152.8 720.0L155.6 728.2L158.4 736.8L158.4 736.8L159.7 727.7L159.7 718.6L158.0 709.8L154.7 701.5L150.2 693.7L145.0 686.3L139.6 679.2Z"/>
                            <path d="M292.6 801.2L295.7 808.2L299.7 814.6L304.6 820.2L310.5 824.7L317.1 828.3L324.1 830.9L331.4 832.8L331.4 832.8L325.5 828.3L320.1 823.5L314.9 818.9L309.7 814.4L304.2 810.1L298.5 805.8L292.6 801.2Z"/>
                            <path d="M266.5 776.4L273.3 781.0L279.0 785.3L284.0 789.5L288.7 793.8L293.3 798.7L297.7 804.5L301.5 811.6L301.5 811.6L300.5 803.4L298.4 795.7L294.7 788.8L289.4 783.1L282.7 779.0L275.0 776.7L266.5 776.4Z"/>
                            <path d="M492.4 849.4L496.4 840.9L500.0 833.5L503.8 826.8L508.0 820.7L513.2 814.8L519.6 809.4L527.6 804.6L527.6 804.6L518.5 807.1L510.2 810.8L503.0 815.9L497.2 822.6L493.2 830.6L491.5 839.7L492.4 849.4Z"/>
                            <path d="M454.6 842.8L464.1 839.8L473.6 837.9L483.2 836.4L492.7 835.0L502.1 833.4L511.6 831.4L521.4 829.2L521.4 829.2L511.4 827.8L501.4 827.4L491.6 828.6L482.0 831.1L472.7 834.6L463.6 838.6L454.6 842.8Z"/>
                            <path d="M97.3 646.4L94.2 654.1L91.7 662.0L90.2 670.1L90.2 678.3L91.7 686.4L94.7 694.2L98.7 701.6L98.7 701.6L98.0 693.4L97.8 685.4L97.5 677.8L97.1 670.2L96.7 662.5L96.6 654.6L97.3 646.4Z"/>
                            <path d="M104.8 550.0L109.0 540.8L114.2 532.6L119.8 525.0L125.7 517.7L131.7 510.5L138.1 503.2L145.2 496.0L145.2 496.0L136.0 500.6L127.6 506.3L120.5 513.4L114.8 521.6L110.5 530.6L107.3 540.1L104.8 550.0Z"/>
                            <path d="M317.1 811.3L323.2 802.8L327.6 793.7L330.0 784.2L330.2 774.5L328.2 764.9L324.3 755.6L318.9 746.7L318.9 746.7L322.0 756.5L323.5 765.9L324.1 774.8L323.7 783.5L322.6 792.4L320.5 801.6L317.1 811.3Z"/>
                            <path d="M169.1 677.3L167.4 687.1L166.9 697.0L167.8 706.7L170.0 716.3L173.5 725.4L177.9 734.2L182.9 742.7L182.9 742.7L180.6 733.2L178.9 723.8L177.2 714.5L175.5 705.3L173.6 696.2L171.4 686.9L169.1 677.3Z"/>
                            <path d="M469.0 842.3L470.9 832.2L474.4 823.0L478.7 814.7L483.5 807.1L488.6 799.5L494.2 791.6L501.0 783.7L501.0 783.7L491.5 788.6L483.3 795.0L476.9 802.9L472.6 811.9L470.1 821.7L469.2 831.9L469.0 842.3Z"/>
                    </g>
                    <!-- 头顶垂下的刘海发丝 + 从发簇里伸出的发绺：根都长在头顶墨线 / 发簇里，不是浮在外面的一层 -->
                    <g fill="#0a0c17">
            <path d="M407.0 277.3L405.5 287.1L404.3 296.9L403.6 306.6L403.4 316.2L403.6 325.6L404.2 335.0L405.3 344.1L406.7 353.2L409.0 362.0L409.0 362.0L408.9 352.9L408.8 343.9L408.9 334.8L409.3 325.7L409.9 316.5L410.8 307.2L412.0 297.8L413.3 288.3L415.0 278.7Z"/>
                            <path d="M438.5 282.0L440.3 290.8L441.7 299.4L442.7 307.8L443.3 316.1L443.6 324.2L443.5 332.2L442.9 340.2L442.0 348.1L441.0 356.0L441.0 356.0L444.4 348.7L446.9 340.9L448.8 332.9L450.1 324.6L450.8 316.1L450.9 307.3L450.4 298.4L449.2 289.3L447.5 280.0Z"/>
                            <path d="M466.1 286.0L467.7 292.6L469.0 299.1L469.9 305.5L470.7 311.9L471.1 318.1L471.2 324.3L471.0 330.5L470.5 336.7L470.0 343.0L470.0 343.0L472.7 337.2L474.5 331.1L475.9 324.8L476.8 318.3L477.2 311.7L477.2 304.9L476.6 298.0L475.5 291.0L473.9 284.0Z"/>
                            <path d="M422.2 277.7L421.1 280.3L420.1 283.0L419.3 285.7L418.5 288.6L417.9 291.5L417.5 294.5L417.1 297.6L416.9 300.7L417.0 304.0L417.0 304.0L418.5 301.1L419.8 298.3L421.0 295.5L422.2 292.8L423.4 290.2L424.5 287.6L425.6 285.1L426.8 282.7L427.8 280.3Z"/>
                    </g>
                </g>


                <!-- 发簇铺色：和身体同一套渐变（userSpaceOnUse）→ 和身体连成一整块，没有分界线 -->
                <path d="M 578 322 L 604 296 L 638 310 L 680 294 L 646 354 L 714 336 L 806 368 L 714 416 L 804 470 L 718 482 L 766 528 L 700 518 L 682 548 C 652 522 622 478 598 432 C 582 396 572 354 578 322 Z" fill="url(#mpgl-body)"/>
                <!-- 只描外侧尖角轮廓（靠脑袋那一侧不描线），两头接在头顶墨线上 -->
                <path d="M 578 322 L 604 296 L 638 310 L 680 294 L 646 354 L 714 336 L 806 368 L 714 416 L 804 470 L 718 482 L 766 528 L 700 518 L 682 548" fill="none" stroke="#0a0c14" stroke-width="26" stroke-linejoin="miter" stroke-miterlimit="6" stroke-linecap="round"/>
                <!-- 发根粗墨：像从头顶肉里冒出来的 -->
                <g fill="#0a0c14" opacity=".96">
                    <path d="M598.9 332.4L589.5 342.2L582.0 352.4L576.5 363.2L573.2 374.4L572.0 385.7L573.0 397.0L575.9 408.3L580.8 419.3L588.0 430.0L588.0 430.0L584.6 417.8L582.3 406.7L581.7 396.3L582.7 386.6L585.0 377.5L588.8 368.8L594.0 360.3L600.7 351.9L609.1 343.6Z"/>
                    <path d="M582.4 425.9L577.7 432.0L572.8 437.7L567.7 443.1L562.3 448.2L556.6 453.0L550.5 457.5L544.1 461.8L537.2 465.7L530.0 470.0L530.0 470.0L538.5 469.3L546.5 467.4L554.4 464.7L561.9 461.3L569.1 457.3L575.9 452.5L582.3 447.0L588.2 440.9L593.6 434.1Z"/>
                    <path d="M512.3 461.6L519.0 458.7L525.6 455.5L532.0 451.9L538.3 448.1L544.3 443.9L550.1 439.4L555.7 434.7L561.1 429.7L566.0 424.0L566.0 424.0L559.2 427.0L552.8 430.3L546.3 433.5L539.9 436.5L533.5 439.4L527.1 442.3L520.7 445.1L514.2 447.8L507.7 450.4Z"/>
                </g>
                <!-- 发簇里顺着毛尖的几笔细线 -->
                <g fill="#0a0c14" opacity=".9">
                    <path d="M608.2 357.5L610.1 361.9L612.0 366.2L614.0 370.3L616.1 374.3L618.3 378.2L620.5 381.9L622.8 385.4L625.2 388.9L628.0 392.0L628.0 392.0L627.2 387.9L626.0 383.9L624.8 379.9L623.5 375.8L622.1 371.7L620.7 367.5L619.1 363.2L617.5 358.9L615.8 354.5Z"/>
                    <path d="M664.5 370.0L666.7 373.9L668.9 378.0L671.2 382.2L673.5 386.5L675.8 391.0L678.3 395.5L680.7 400.2L683.2 405.1L686.0 410.0L686.0 410.0L685.2 404.4L684.0 399.0L682.6 393.8L681.1 388.7L679.5 383.9L677.7 379.1L675.8 374.6L673.7 370.2L671.5 366.0Z"/>
                    <path d="M657.2 434.4L660.9 438.4L664.6 442.4L668.4 446.4L672.4 450.4L676.5 454.4L680.6 458.3L684.9 462.3L689.3 466.2L694.0 470.0L694.0 470.0L690.8 464.9L687.3 460.1L683.8 455.5L680.3 450.9L676.8 446.4L673.3 442.0L669.8 437.8L666.3 433.6L662.8 429.6Z"/>
                    <path d="M645.0 472.1L648.1 476.5L651.4 480.9L654.6 485.2L658.0 489.5L661.4 493.7L664.9 497.9L668.5 502.0L672.1 506.1L676.0 510.0L676.0 510.0L673.7 505.0L671.1 500.2L668.4 495.4L665.7 490.7L662.9 486.1L660.0 481.4L657.1 476.9L654.1 472.4L651.0 467.9Z"/>
                    <path d="M721.8 381.9L729.3 382.2L736.8 382.5L744.3 382.6L751.7 382.5L759.1 382.3L766.4 382.0L773.7 381.6L780.9 381.0L788.0 380.0L788.0 380.0L780.9 378.9L773.7 378.2L766.5 377.5L759.2 376.9L751.9 376.2L744.6 375.7L737.2 375.1L729.7 374.6L722.2 374.1Z"/>
                    <path d="M726.8 445.7L734.0 447.9L741.1 450.0L748.2 452.2L755.4 454.3L762.7 456.3L769.9 458.3L777.2 460.4L784.5 462.3L792.0 464.0L792.0 464.0L785.3 460.4L778.4 457.2L771.4 454.1L764.5 451.1L757.5 448.3L750.4 445.6L743.4 443.0L736.3 440.6L729.2 438.3Z"/>
                    <path d="M695.3 339.6L700.2 340.5L705.2 341.2L710.1 341.9L715.0 342.5L720.0 343.0L725.0 343.4L729.9 343.8L734.9 344.1L740.0 344.0L740.0 344.0L735.3 342.1L730.5 340.6L725.7 339.2L720.9 337.9L716.1 336.6L711.3 335.4L706.4 334.3L701.5 333.3L696.7 332.4Z"/>
                </g>


                <!-- 眼下橙影（画在眼睛后面） -->
                <g fill="url(#mpgl-peach)">
                    <!-- 左大眼下沿的橙影：贴着下眼缘的细月牙（最厚约 17px，两头收尖，压在眼睛下面） -->
                    <path d="M530.1 702.3 L523.4 710.4 L514.8 715.9 L505.2 719.2 L494.9 720.2 L484.6 718.9 L474.8 715.1 L466.0 709.3 L458.7 701.6 L453.2 692.5 L449.6 682.5 L448.1 671.9 L449.5 660.7 L460.7 656.5 L464.0 663.9 L467.8 670.6 L472.3 676.5 L477.2 681.7 L482.5 685.9 L488.1 689.4 L494.0 691.9 L500.1 693.6 L506.4 694.3 L512.8 694.2 L519.3 693.1 L525.9 691.1 Z"/>
                    <ellipse cx="704" cy="722" rx="34" ry="20"/>
                    <ellipse cx="646" cy="566" rx="14" ry="15"/>
                    <ellipse cx="576" cy="759" rx="20" ry="16"/>
                    <ellipse cx="620" cy="810" rx="16" ry="12"/>
                </g>
                <clipPath id="mpgl-eyeLClip">
                    <ellipse cx="515" cy="617" rx="71" ry="90" transform="rotate(11 515 617)"/>
                </clipPath>
                <clipPath id="mpgl-eyeRClip">
                    <ellipse cx="712" cy="652" rx="41" ry="91" transform="rotate(9 712 652)"/>
                </clipPath>
                <!-- 大眼（左）：往左下角斜 -->
                <g clip-path="url(#mpgl-eyeLClip)">
                    <ellipse cx="515" cy="617" rx="71" ry="90" transform="rotate(11 515 617)" fill="url(#mpgl-eye)"/>
                    <ellipse cx="540" cy="577" rx="25" ry="26" fill="#ffffff"/>
                    <ellipse cx="458" cy="662" rx="5" ry="12" transform="rotate(11 458 662)" fill="#dcdce0" opacity=".65"/>
                    <path d="M 478 570 C 464 604 464 644 486 672" fill="none" stroke="#7a7a84" stroke-width="7" stroke-linecap="round" opacity=".32"/>
                    <path d="M 500 604 C 490 636 492 666 508 688" fill="none" stroke="#6a6a74" stroke-width="6" stroke-linecap="round" opacity=".3"/>
                    <path d="M 460 600 C 452 628 456 656 470 678" fill="none" stroke="#66666f" stroke-width="5" stroke-linecap="round" opacity=".28"/>
                    <path d="M 514 616 C 506 642 508 668 522 688" fill="none" stroke="#5e5e68" stroke-width="5" stroke-linecap="round" opacity=".24"/>
                    <circle cx="466" cy="690" r="4.2" fill="#ffffff" opacity=".75"/>
                    <circle cx="506" cy="698" r="4.6" fill="#ffffff" opacity=".72"/>
                    <circle cx="540" cy="690" r="5.2" fill="#ffffff" opacity=".8"/>
                    <ellipse cx="557" cy="682" rx="3.0" ry="4.0" fill="#ffffff" opacity=".68"/>
                </g>
                <!-- 大眼（右）：往左下角斜 -->
                <g clip-path="url(#mpgl-eyeRClip)">
                    <ellipse cx="712" cy="652" rx="41" ry="91" transform="rotate(9 712 652)" fill="url(#mpgl-eye)"/>
                    <ellipse cx="729" cy="602" rx="18" ry="20" fill="#ffffff"/>
                    <ellipse cx="682" cy="700" rx="5" ry="13" transform="rotate(9 682 700)" fill="#d8d8dc" opacity=".6"/>
                    <path d="M 694 626 C 684 656 686 690 702 714" fill="none" stroke="#6f6f79" stroke-width="6" stroke-linecap="round" opacity=".32"/>
                    <path d="M 714 666 C 708 688 710 708 720 724" fill="none" stroke="#5e5e68" stroke-width="5" stroke-linecap="round" opacity=".26"/>
                    <path d="M 684 644 C 678 670 680 696 692 716" fill="none" stroke="#66666f" stroke-width="5" stroke-linecap="round" opacity=".26"/>
                    <circle cx="692" cy="722" r="3.4" fill="#ffffff" opacity=".7"/>
                    <circle cx="716" cy="727" r="3.9" fill="#ffffff" opacity=".72"/>
                </g>
                <!-- 小眼（上） -->
                <ellipse cx="646" cy="522" rx="14" ry="35" transform="rotate(3 646 522)" fill="url(#mpgl-eye)"/>
                <ellipse cx="647" cy="501" rx="6" ry="10" fill="#ffffff"/>
                <!-- 小复眼（中）：在左眼右下角外侧，留缝不相碰 -->
                <ellipse cx="577" cy="738" rx="24" ry="31" transform="rotate(8 577 738)" fill="url(#mpgl-eye)"/>
                <ellipse cx="581" cy="716" rx="8" ry="9.5" transform="rotate(10 581 716)" fill="#ffffff"/>
                <circle cx="571" cy="756" r="3" fill="#ffffff" opacity=".6"/>
                <!-- 小复眼（下）：在更下方，留缝不相碰 -->
                <ellipse cx="620" cy="788" rx="21" ry="25" transform="rotate(8 620 788)" fill="url(#mpgl-eye)"/>
                <ellipse cx="622" cy="772" rx="6.5" ry="6.5" fill="#ffffff"/>
                <circle cx="611" cy="800" r="2.6" fill="#ffffff" opacity=".6"/>

                </g>

                <g id="mp-gl-eyelet">
                    <circle cx="24" cy="44.35" r="1.55" fill="none" stroke="#2c1a10" stroke-opacity=".55" stroke-width="1.75"/>
                    <circle cx="24" cy="44.35" r="1.55" fill="none" stroke="url(#mpgl-metal)" stroke-width="1.05"/>
                    <path d="M22.62 43.65 A1.55 1.55 0 0 1 24.58 42.81" stroke="#fff8df" stroke-width=".34" stroke-linecap="round" opacity=".74"/>
                </g>

            </g>
        </svg>
<svg class="mp-charm mp-charm-fish" viewBox="0 0 48 120" aria-hidden="true" hidden>
        <defs>
            <radialGradient id="mpfh-metal" cx=".35" cy=".3" r=".8">
                <stop offset="0" stop-color="#fff5da"/><stop offset=".24" stop-color="#eac888"/>
                <stop offset=".5" stop-color="#a97b3f"/><stop offset=".76" stop-color="#e8c380"/><stop offset="1" stop-color="#7d572c"/>
            </radialGradient>
            <radialGradient id="mpfh-bead" cx=".34" cy=".26" r=".86">
                <stop offset="0" stop-color="#fff6e0"/><stop offset=".28" stop-color="#f5dcaa"/>
                <stop offset=".58" stop-color="#dcb173"/><stop offset=".84" stop-color="#aa7c45"/><stop offset="1" stop-color="#704c28"/>
            </radialGradient>
            <!-- 挂绳（绿色小圆绳） -->
            <linearGradient id="mpfh-rope" gradientUnits="userSpaceOnUse" x1="600" y1="60" x2="700" y2="270">
                <stop offset="0" stop-color="#48bda9"/><stop offset=".35" stop-color="#35a794"/>
                <stop offset=".72" stop-color="#2a9284"/><stop offset="1" stop-color="#1f7d72"/>
            </linearGradient>
            <!-- 鱼头基础青绿色：左上亮 → 右下暗（做出圆柱体明暗） -->
            <linearGradient id="mpfh-teal" gradientUnits="userSpaceOnUse" x1="452" y1="300" x2="862" y2="700">
                <stop offset="0" stop-color="#c9f3f5"/><stop offset=".2" stop-color="#abe7ec"/>
                <stop offset=".46" stop-color="#92dce4"/><stop offset=".7" stop-color="#78cfd9"/>
                <stop offset=".88" stop-color="#5cb7c5"/><stop offset="1" stop-color="#479cac"/>
            </linearGradient>
            <!-- 嘴周围（被白眼球挡住光）的暗面 -->
            <linearGradient id="mpfh-face" gradientUnits="userSpaceOnUse" x1="600" y1="480" x2="640" y2="700">
                <stop offset="0" stop-color="#59a9b6" stop-opacity=".92"/><stop offset=".45" stop-color="#4794a2" stop-opacity=".9"/>
                <stop offset=".82" stop-color="#387f8f" stop-opacity=".82"/><stop offset="1" stop-color="#2e7081" stop-opacity=".62"/>
            </linearGradient>
            <!-- 大白眼球：球面明暗（亮面偏左上，底部轻压暖灰） -->
            <radialGradient id="mpfh-eyeL" cx=".36" cy=".28" r=".8" fx=".3" fy=".2">
                <stop offset="0" stop-color="#ffffff"/><stop offset=".38" stop-color="#fffdf9"/>
                <stop offset=".64" stop-color="#f8f0e4"/><stop offset=".82" stop-color="#eaddc8"/>
                <stop offset=".93" stop-color="#d6c2a9"/><stop offset="1" stop-color="#bfa98f"/>
            </radialGradient>
            <radialGradient id="mpfh-eyeR" cx=".4" cy=".26" r=".8" fx=".34" fy=".18">
                <stop offset="0" stop-color="#ffffff"/><stop offset=".4" stop-color="#fffdf8"/>
                <stop offset=".66" stop-color="#f6eddf"/><stop offset=".84" stop-color="#e7d8c2"/>
                <stop offset=".94" stop-color="#d1bba1"/><stop offset="1" stop-color="#baa287"/>
            </radialGradient>
            <!-- 青蓝厚眼皮（盖在眼球顶上的圆帽） -->
            <linearGradient id="mpfh-lidL" gradientUnits="userSpaceOnUse" x1="480" y1="286" x2="480" y2="360">
                <stop offset="0" stop-color="#a5e4ea"/><stop offset=".4" stop-color="#7dd2dc"/>
                <stop offset=".76" stop-color="#55b6c6"/><stop offset="1" stop-color="#35899c"/>
            </linearGradient>
            <linearGradient id="mpfh-lidR" gradientUnits="userSpaceOnUse" x1="660" y1="250" x2="660" y2="342">
                <stop offset="0" stop-color="#9fe0e7"/><stop offset=".4" stop-color="#77cdd8"/>
                <stop offset=".76" stop-color="#50b0c1"/><stop offset="1" stop-color="#338699"/>
            </linearGradient>
            <!-- 珊瑚厚嘴唇 -->
            <linearGradient id="mpfh-lipU" gradientUnits="userSpaceOnUse" x1="580" y1="530" x2="600" y2="600">
                <stop offset="0" stop-color="#f5a08c"/><stop offset=".45" stop-color="#e8816e"/><stop offset="1" stop-color="#cf6656"/>
            </linearGradient>
            <linearGradient id="mpfh-lipL" gradientUnits="userSpaceOnUse" x1="590" y1="588" x2="600" y2="642">
                <stop offset="0" stop-color="#e07162"/><stop offset=".55" stop-color="#c85345"/><stop offset="1" stop-color="#9b3a30"/>
            </linearGradient>
            <radialGradient id="mpfh-dot" cx=".38" cy=".3" r=".8">
                <stop offset="0" stop-color="#ee7fb0"/><stop offset=".5" stop-color="#cc3f7e"/><stop offset="1" stop-color="#96205a"/>
            </radialGradient>
            <!-- 白 T 恤 -->
            <linearGradient id="mpfh-shirt" gradientUnits="userSpaceOnUse" x1="470" y1="660" x2="780" y2="1070">
                <stop offset="0" stop-color="#fffefa"/><stop offset=".38" stop-color="#f7f5f0"/>
                <stop offset=".72" stop-color="#e4dfd5"/><stop offset="1" stop-color="#c3bdb0"/>
            </linearGradient>
            <linearGradient id="mpfh-sleeveR" gradientUnits="userSpaceOnUse" x1="790" y1="660" x2="930" y2="900">
                <stop offset="0" stop-color="#fffefb"/><stop offset=".5" stop-color="#f2f0ea"/><stop offset="1" stop-color="#cbc6b9"/>
            </linearGradient>
            <linearGradient id="mpfh-sleeveL" gradientUnits="userSpaceOnUse" x1="450" y1="690" x2="350" y2="850">
                <stop offset="0" stop-color="#fdfbf6"/><stop offset=".55" stop-color="#eae6dd"/><stop offset="1" stop-color="#c6c1b4"/>
            </linearGradient>
            <!-- 红短裤 -->
            <linearGradient id="mpfh-red" gradientUnits="userSpaceOnUse" x1="540" y1="1060" x2="700" y2="1380">
                <stop offset="0" stop-color="#ee4034"/><stop offset=".35" stop-color="#d6221b"/>
                <stop offset=".72" stop-color="#b41310"/><stop offset="1" stop-color="#850b0c"/>
            </linearGradient>
            <linearGradient id="mpfh-redDk" gradientUnits="userSpaceOnUse" x1="580" y1="1120" x2="640" y2="1330">
                <stop offset="0" stop-color="#8e0d0e"/><stop offset="1" stop-color="#560607"/>
            </linearGradient>
            <!-- 条纹手脚 -->
            <linearGradient id="mpfh-limb" gradientUnits="userSpaceOnUse" x1="516" y1="1340" x2="640" y2="1690">
                <stop offset="0" stop-color="#8fdbe1"/><stop offset=".5" stop-color="#6dc6d0"/><stop offset="1" stop-color="#4795a5"/>
            </linearGradient>
            <linearGradient id="mpfh-armL" gradientUnits="userSpaceOnUse" x1="336" y1="900" x2="462" y2="980">
                <stop offset="0" stop-color="#93e0e6"/><stop offset=".42" stop-color="#6ec7d1"/><stop offset="1" stop-color="#3f8c9d"/>
            </linearGradient>
            <linearGradient id="mpfh-limbR" gradientUnits="userSpaceOnUse" x1="690" y1="940" x2="900" y2="1060">
                <stop offset="0" stop-color="#96e1e7"/><stop offset=".5" stop-color="#69c3ce"/><stop offset="1" stop-color="#3d8b9c"/>
            </linearGradient>
            <linearGradient id="mpfh-hem" gradientUnits="userSpaceOnUse" x1="500" y1="1050" x2="720" y2="944">
                <stop offset="0" stop-color="#dcd7cb"/><stop offset=".35" stop-color="#f6f3ec"/>
                <stop offset=".72" stop-color="#fffefb"/><stop offset="1" stop-color="#f1eee6"/>
            </linearGradient>
            <linearGradient id="mpfh-tag" gradientUnits="userSpaceOnUse" x1="850" y1="1080" x2="1090" y2="1270">
                <stop offset="0" stop-color="#fbf9f3"/><stop offset=".6" stop-color="#efebe0"/><stop offset="1" stop-color="#d6d0c1"/>
            </linearGradient>
            <filter id="mpfh-b1" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>
            <filter id="mpfh-b2" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="18"/></filter>
            <filter id="mpfh-b3" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="4"/></filter>
            <!-- 毛绒质感柔化：绒面颗粒 / 轮廓短绒 -->
            <filter id="mpfh-fzB" x="-8%" y="-8%" width="116%" height="116%"><feGaussianBlur stdDeviation="1.7"/></filter>
            <filter id="mpfh-fzT" x="-12%" y="-12%" width="124%" height="124%"><feGaussianBlur stdDeviation="1.3"/></filter>

            <clipPath id="mpfh-headClip"><path d="M 452 690 C 450 676 448 658 450 636 C 452 618 454 606 454 596 C 456 562 454 532 456 502 C 450 470 438 432 420 392 C 412 372 404 360 404 348 C 404 322 436 292 484 283 C 512 277 546 282 570 306 C 582 274 612 250 650 244 C 690 238 724 250 754 274 C 786 300 812 342 830 388 C 844 424 852 466 856 506 C 860 548 862 592 864 630 C 866 652 858 672 842 686 L 470 690 Z"/></clipPath>
            <clipPath id="mpfh-eyeLClip"><circle cx="482" cy="403" r="88"/></clipPath>
            <clipPath id="mpfh-eyeRClip"><circle cx="652" cy="393" r="88"/></clipPath>
            <clipPath id="mpfh-shirtClip"><path d="M 468 694 C 520 676 600 666 690 668 C 740 670 780 676 808 690 C 832 716 842 762 848 810 C 852 850 850 884 838 902 C 800 912 700 920 640 930 C 560 945 480 990 440 1030 C 448 1050 470 1062 500 1066 C 560 1072 620 1062 680 1050 C 720 1040 760 1010 800 990 C 800 1010 790 1040 770 1060 C 760 1075 740 1085 720 1090 L 470 1085 C 440 1070 425 1040 425 1000 C 420 960 430 900 440 860 C 400 850 362 840 348 826 C 356 790 380 740 420 710 C 440 696 458 690 470 688 Z"/></clipPath>
            <clipPath id="mpfh-shortsClip"><path d="M 432 1036 C 520 1030 700 1050 806 1076 C 812 1130 812 1200 806 1260 C 802 1320 798 1370 794 1400 C 758 1412 700 1414 676 1400 C 664 1364 656 1330 646 1296 C 640 1282 628 1280 620 1294 C 606 1322 562 1346 505 1345 C 470 1352 440 1330 430 1280 C 420 1220 420 1120 432 1036 Z"/></clipPath>
            <clipPath id="mpfh-armLClip"><path d="M 346 812 C 334 860 330 930 338 1010 C 344 1070 358 1120 382 1146 C 406 1158 438 1146 460 1110 C 446 1060 438 980 434 900 C 432 860 426 826 422 812 Z"/></clipPath>
            <clipPath id="mpfh-armRClip"><path d="M 800 896 C 786 930 752 946 712 954 C 676 962 644 978 628 1006 C 620 1034 636 1056 676 1066 C 730 1078 800 1074 850 1062 C 898 1048 930 1012 940 962 C 944 930 942 906 936 892 C 900 904 840 904 800 896 Z"/></clipPath>
            <!-- 毛绒质感用的裁剪区 -->
            <clipPath id="mpfh-fzLipClip"><path d="M 466 590 C 462 574 478 556 508 544 C 536 526 570 514 604 512 C 638 510 670 518 694 530 C 716 542 730 556 737 572 C 722 578 706 580 686 578 C 660 574 634 572 606 570 C 572 568 540 570 510 576 C 490 580 474 584 466 590 Z"/><path d="M 470 586 C 492 582 520 576 560 572 C 600 568 650 570 690 576 C 710 578 726 576 736 572 C 728 586 700 594 664 596 C 624 598 578 598 536 598 C 506 597 484 592 470 586 Z"/></clipPath>
            <clipPath id="mpfh-fzSleeveLClip"><path d="M 470 694 C 440 706 400 744 372 794 C 362 808 350 820 342 832 C 380 852 420 858 448 856 L 486 702 Z"/></clipPath>
            <clipPath id="mpfh-fzSleeveRClip"><path d="M 800 672 C 840 676 874 702 896 744 C 916 784 930 844 936 890 C 930 906 890 912 838 902 C 800 892 776 862 770 820 C 762 760 776 700 800 678 Z"/></clipPath>
            <clipPath id="mpfh-fzHemClip"><path d="M 486 1026 C 556 1006 652 970 730 940 C 750 934 762 948 754 968 C 744 992 714 1014 678 1028 C 630 1046 556 1058 482 1058 C 460 1054 458 1034 486 1026 Z"/></clipPath>
            <clipPath id="mpfh-fzLegClip"><path d="M 512 1330 C 520 1420 534 1510 552 1600 C 560 1640 566 1668 586 1680 C 608 1690 632 1676 638 1650 C 640 1600 628 1500 616 1400 L 612 1320 Z"/><path d="M 690 1396 C 694 1470 700 1560 710 1640 C 716 1680 730 1704 756 1710 C 782 1714 802 1694 802 1668 C 802 1600 800 1500 800 1400 L 796 1396 Z"/></clipPath>
            <clipPath id="mpfh-fzLidLClip"><path d="M 404 348 C 404 322 436 292 484 283 C 514 277 546 282 570 306 C 578 320 578 336 568 352 C 556 340 540 332 522 328 C 498 322 470 324 448 330 C 432 334 416 340 404 348 Z"/></clipPath>
            <clipPath id="mpfh-fzLidRClip"><path d="M 570 306 C 582 278 610 258 648 252 C 684 246 712 260 726 288 C 730 300 728 322 718 340 C 710 326 692 314 668 310 C 644 306 616 312 596 322 C 582 330 572 340 568 350 C 568 336 568 320 570 306 Z"/></clipPath>
        </defs>

        <!-- 拉长时才露出的金色细绳芯（静止 opacity=0） -->
        <path id="mp-fh-cord" d="" fill="none" stroke="#a97a42" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
        <path id="mp-fh-cord-hl" d="" fill="none" stroke="#fbe7c0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>

        <!-- 金色小珠链：顶环 + 13 颗小圆珠 -->
        <g id="mp-fh-chain-rig">
            <g class="mp-fh-chain" data-cy="5.4">
                <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="#3a2414" stroke-opacity=".34" stroke-width="2.2"/>
                <circle cx="24" cy="5.4" r="2.6" fill="none" stroke="url(#mpfh-metal)" stroke-width="1.52"/>
                <path d="M21.86 4.64 A2.6 2.6 0 0 1 24.56 2.8" stroke="#fffbea" stroke-width=".42" stroke-linecap="round" opacity=".78"/>
                <path d="M26.14 6.8 A2.6 2.6 0 0 1 23.34 7.88" stroke="#5c3c18" stroke-width=".35" stroke-linecap="round" opacity=".5"/>
            </g>
            <g class="mp-fh-chain" data-cy="9.4"><circle cx="24" cy="9.4" r="1.5" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.5" cy="8.88" rx=".5" ry=".34" fill="#fff" opacity=".78"/></g>
            <g class="mp-fh-chain" data-cy="12.1"><circle cx="24" cy="12.1" r="1.46" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.52" cy="11.59" rx=".49" ry=".33" fill="#fff" opacity=".75"/></g>
            <g class="mp-fh-chain" data-cy="14.8"><circle cx="24" cy="14.8" r="1.42" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.53" cy="14.3" rx=".48" ry=".32" fill="#fff" opacity=".74"/></g>
            <g class="mp-fh-chain" data-cy="17.5"><circle cx="24" cy="17.5" r="1.39" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.54" cy="17.01" rx=".47" ry=".31" fill="#fff" opacity=".72"/></g>
            <g class="mp-fh-chain" data-cy="20.2"><circle cx="24" cy="20.2" r="1.35" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.55" cy="19.73" rx=".45" ry=".31" fill="#fff" opacity=".7"/></g>
            <g class="mp-fh-chain" data-cy="22.9"><circle cx="24" cy="22.9" r="1.31" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.57" cy="22.44" rx=".44" ry=".3" fill="#fff" opacity=".68"/></g>
            <g class="mp-fh-chain" data-cy="25.6"><circle cx="24" cy="25.6" r="1.28" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.58" cy="25.15" rx=".43" ry=".29" fill="#fff" opacity=".67"/></g>
            <g class="mp-fh-chain" data-cy="28.3"><circle cx="24" cy="28.3" r="1.24" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.59" cy="27.87" rx=".41" ry=".28" fill="#fff" opacity=".65"/></g>
            <g class="mp-fh-chain" data-cy="31.0"><circle cx="24" cy="31.0" r="1.2" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.6" cy="30.58" rx=".4" ry=".27" fill="#fff" opacity=".64"/></g>
            <g class="mp-fh-chain" data-cy="33.6"><circle cx="24" cy="33.6" r="1.16" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.62" cy="33.19" rx=".39" ry=".26" fill="#fff" opacity=".62"/></g>
            <g class="mp-fh-chain" data-cy="36.2"><circle cx="24" cy="36.2" r="1.13" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.63" cy="35.8" rx=".38" ry=".25" fill="#fff" opacity=".6"/></g>
            <g class="mp-fh-chain" data-cy="38.8"><circle cx="24" cy="38.8" r="1.09" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.64" cy="38.42" rx=".36" ry=".24" fill="#fff" opacity=".58"/></g>
            <g class="mp-fh-chain" data-cy="41.3"><circle cx="24" cy="41.3" r="1.06" fill="url(#mpfh-bead)" stroke="#4c3218" stroke-width=".24"/><ellipse cx="23.65" cy="40.93" rx=".35" ry=".24" fill="#fff" opacity=".56"/></g>
        </g>

        <!-- 路人鱼主体（毛绒挂件） -->
        <g id="mp-fh-rig">
            <rect id="mp-fh-hit" x="10" y="44" width="34" height="72" fill="#fff" fill-opacity="0" pointer-events="all"/>
            <g transform="translate(24.00 44.20) scale(0.0432) translate(-640.0 -55.0)">

                <!-- 头顶挂绳：一截绿色小圆绳，从脑袋顶上穿出来挂到珠链上 -->
                <g>
                    <path d="M 598 280 C 578 228 560 150 572 96 C 580 62 610 46 644 48 C 680 50 708 70 712 102 C 718 156 710 226 692 280" fill="none" stroke="#135e56" stroke-width="42" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M 598 280 C 578 228 560 150 572 96 C 580 62 610 46 644 48 C 680 50 708 70 712 102 C 718 156 710 226 692 280" fill="none" stroke="url(#mpfh-rope)" stroke-width="32" stroke-linecap="round" stroke-linejoin="round"/>
                    <!-- 绳子捻纹 -->
                    <path d="M 598 280 C 578 228 560 150 572 96 C 580 62 610 46 644 48 C 680 50 708 70 712 102 C 718 156 710 226 692 280" fill="none" stroke="#1c7c70" stroke-width="30" stroke-linecap="round" stroke-dasharray="5 27" opacity=".55"/>
                    <path d="M 598 280 C 578 228 560 150 572 96 C 580 62 610 46 644 48 C 680 50 708 70 712 102 C 718 156 710 226 692 280" fill="none" stroke="#9ae6d8" stroke-width="9" stroke-linecap="round" opacity=".55" transform="translate(-5 -4)" filter="url(#mpfh-b3)"/>
                    <!-- 绳根缝进脑袋顶的接口暗影 -->
                    <path d="M 580 274 C 602 290 690 290 710 272 C 692 286 602 286 580 274 Z" fill="#154f5a" opacity=".7"/>
                </g>

                <!-- 鱼头：胶囊状毛绒脑袋（上半截窄圆顶，往下变宽） -->
                <path d="M 452 690 C 450 676 448 658 450 636 C 452 618 454 606 454 596 C 456 562 454 532 456 502 C 450 470 438 432 420 392 C 412 372 404 360 404 348 C 404 322 436 292 484 283 C 512 277 546 282 570 306 C 582 274 612 250 650 244 C 690 238 724 250 754 274 C 786 300 812 342 830 388 C 844 424 852 466 856 506 C 860 548 862 592 864 630 C 866 652 858 672 842 686 L 470 690 Z" fill="url(#mpfh-teal)" stroke="#225f6c" stroke-width="7" stroke-linejoin="round"/>
                <path d="M451.7 643.3q-2 0.3 -4.4 0.3M452.2 636.6q-2 1.1 -4.2 0.3M456.8 579.8q-2.1 1.7 -4.6 2M457 573.6q-1.5 0.1 -3.4 0.7M457.7 509.7q-2.3 -1.4 -5.3 -1.8M453.3 294.7q-1 -1.8 -2.6 -3.8M459.2 292.3q-1 -2.1 -1.7 -4.9M472.8 287.7q0.1 -1.5 -1.1 -2.8M482.6 285.5q-1.1 -1.7 -1 -4.2M492 283.8q-0.8 -2.2 -1.5 -4.9M512.4 283q0.6 -1.3 1.2 -3M520.5 284q1 -1.6 1 -3.7M553.7 295.9q0.2 -2 2 -3.4M574 301.9q-2.4 -0.5 -5.2 -1.3M734.6 263.1q0.3 -1.6 1 -3.3M739.5 266.2q-0.7 -3.5 1.6 -5.8M752.6 275.6q0.6 -1.6 2.3 -2.8M769.6 291.5q0.4 -2.2 2.6 -3.2M775.9 298.5q1.2 -1.8 3.9 -2.7" fill="none" stroke="#b7ebf0" stroke-width="2.2" stroke-linecap="round" opacity="0.5" filter="url(#mpfh-fzT)"/>
        <path d="M453.5 684.6q-2.7 -1 -5.8 0.6M452.4 674.5q-2.2 0.4 -4.9 0.7M454.6 615.5q-1.7 -1.2 -3.9 -1.8M457.1 568q-2.2 1.2 -5 1.5M457.1 544.2q-2.2 -0.5 -4.9 -1.1M437.4 303.4q-0.1 -2.6 -1.6 -4.9M465.7 290q-1.1 -1.7 -1.8 -4M529.4 285.7q-0.6 -2.5 -0.4 -5.3M539.1 288.7q-0.5 -2.5 -0.1 -5.2M544.5 291q2.1 -1.5 3.2 -4.1M576.6 296.8q-2 0.3 -3.7 -0.6M727.6 259.1q1.5 -2.1 2.3 -5.1M759.6 281.6q2.8 -0.8 3.6 -4.1M470.4 687.8q1.6 2.1 0.5 4.7M453.7 687.8q0.8 1.9 1.1 4.2" fill="none" stroke="#8edde5" stroke-width="2.0" stroke-linecap="round" opacity="0.42" filter="url(#mpfh-fzT)"/>
        <path d="M451.8 667.7q-1.6 1.4 -3.7 1.5M451.4 658.5q-2.6 0.6 -5.8 1.2M451.4 652.8q-1.4 -0.5 -3.2 0M452.9 629.9q-1.7 -0.5 -3.9 -0.5M453.5 624.5q-1.9 -2.7 -4.6 -2.9M455.6 607.4q-1.8 -0.6 -4.2 -0.5M456.1 597.6q-2 2.2 -4.3 2.3M456.5 589.6q-1.4 1.2 -3.1 0.9M457.2 558.8q-2.2 -1.2 -4.9 -0.6M457.2 550.9q-2.5 1.2 -5.6 0.8M457.1 533.9q-1.4 1.5 -3.1 1.7M457.3 528.8q-2.6 1.3 -5.8 1.2M457.4 519.1q-1.4 -1.7 -3.2 -1.7M445.6 298.5q-2 -1.4 -3.3 -3.9M501.9 282.9q-0.2 -1.9 0.2 -4.4M562 301.7q-0.2 -3.1 1.5 -5.3M708.1 250.8q-0.6 -2.4 0.4 -4.8M713.3 252.6q0 -2.7 2.2 -5.2M722 256.3q2 -1 3.1 -2.8M747.6 271.8q1 -2.2 3.3 -4.1M763.4 285.3q2.1 -1.1 4 -3.1M459.1 687.8q1.2 2.2 1.6 5" fill="none" stroke="#d3f6f9" stroke-width="2.2" stroke-linecap="round" opacity="0.42" filter="url(#mpfh-fzT)"/>
        <path d="M758.7 280.8q3.8 0.2 5.8 -1.9M775.8 298.5q1.6 -1.2 3.3 -2.8M780.3 303.9q3.8 0.5 6.2 -1.6M790 316.7q1 -2.4 3.9 -3.1M795.9 325.4q1.1 -2.2 4 -2.7M804.8 339.9q0.9 -1.8 3.1 -1.9M809.4 348.2q2 0.5 3.8 -0.3M812.3 353.9q0.7 -2.1 2.5 -3M819.9 369.5q3 0.4 6.1 -0.3M823.1 376.7q2.4 -0.2 5.1 -0.7M825.8 383.3q2 0.7 3.7 -0.3M828.5 390.1q1.4 -0.1 3 -0.4M831.5 398.4q1.5 -0.9 3.5 -1.6M839 422.6q2.9 1.2 5.6 -0.5M846.5 455q1.6 -0.7 3.9 -0.2M849.7 473.9q1.8 -2.4 4.4 -2.6M852 490.1q2.3 -1 5.4 -0.2M854.1 509.7q1.9 0.8 4.2 0.3M854.8 516.5q2.7 1.2 5.8 0.8M855.4 523.5q1.5 -1.2 3.4 -1.2M857.1 546.1q2.7 0.3 5.9 0.5M859.2 579.3q2.6 -0.8 5.8 -1.6M860.2 598.4q1.6 1.6 3.6 1.6M860.5 605.4q2 1.8 4.3 1.5M861.4 622.8q2.2 0 4.8 0.1M861.9 631.2q2 0.7 4.4 0.9M860.4 651.7q3.1 -2 6.1 -1.1" fill="none" stroke="#6cc3cf" stroke-width="2.2" stroke-linecap="round" opacity="0.45" filter="url(#mpfh-fzT)"/>
        <path d="M746.4 270.9q0 -1.7 0.9 -3.2M752.8 275.7q0.5 -1.3 2.1 -2.1M766.9 288.8q1.2 -2.6 3.8 -4.6M770.8 292.9q2.4 -1.1 4.4 -3.4M784.8 309.6q0.9 -2.9 3.4 -4.5M800.1 332q2.2 -1.1 4.2 -3.5M816 361.3q3.2 1.2 5.9 -0.2M833.3 403.6q1.9 0 3.9 -0.8M835.1 409.4q2.1 -0.9 4.7 -1.8M836.7 414.4q1.5 -0.1 3.2 -0.3M841.5 432.2q1.6 -0.6 3.8 -0.7M843.1 439q2.3 1.3 4.7 0.7M845 447.9q1.7 0.4 3.6 0.1M848.5 466q1.2 -0.8 2.8 -1.4M851.2 483.8q1.6 -2.5 4 -3M853.2 500.6q1.6 -1.5 3.9 -0.9M855.9 530.9q1.4 -1.5 3.2 -1.3M856.6 539.9q2.4 -0.4 5.3 -0.9M857.5 552.9q2.5 -1.8 5.8 -1.8M858 560.6q1.5 -0.4 3.4 -0.7M858.6 570.6q2.4 -1.6 5.5 -1.7M859.7 589.1q2.1 -1.1 4.7 -0.4M861.1 616.3q2 -0.9 4.5 -0.1M861.9 641.6q1.4 1.7 3.3 1.5" fill="none" stroke="#4da9b7" stroke-width="2.0" stroke-linecap="round" opacity="0.38" filter="url(#mpfh-fzT)"/>
                <g clip-path="url(#mpfh-headClip)">
                    <!-- 窄圆顶球面高光 -->
                    <ellipse cx="668" cy="266" rx="62" ry="20" fill="#f4fdfe" opacity=".78" filter="url(#mpfh-b2)"/>
                    <ellipse cx="552" cy="300" rx="44" ry="16" fill="#e8fbfc" opacity=".5" filter="url(#mpfh-b2)"/>
                    <!-- 左腮边受光 -->
                    <ellipse cx="468" cy="560" rx="20" ry="66" fill="#d6f8fa" opacity=".4" filter="url(#mpfh-b2)"/>
                    <!-- 右侧体面暗部 -->
                    <path d="M 754 274 C 800 310 830 366 844 430 C 856 490 862 560 864 630 C 866 652 858 672 842 686 C 858 650 854 570 844 500 C 832 420 802 330 754 274 Z" fill="#35869a" opacity=".5" filter="url(#mpfh-b1)"/>
                    <!-- 右缘反光 -->
                    <path d="M 842 420 C 854 470 860 540 862 606 C 862 636 858 656 848 676" fill="none" stroke="#bff0f4" stroke-width="8" opacity=".45" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <!-- 白眼球挡光：嘴周围大暗面 -->
                    <ellipse cx="612" cy="560" rx="180" ry="88" fill="#2f7b8c" opacity=".5" filter="url(#mpfh-b2)"/>
                    <ellipse cx="520" cy="612" rx="92" ry="46" fill="#2a7082" opacity=".3" filter="url(#mpfh-b2)"/>
                    <ellipse cx="560" cy="674" rx="120" ry="20" fill="#74cad6" opacity=".4" filter="url(#mpfh-b1)"/>
                    <!-- 两个圆球在脸上压出的投影（球是凸在脸前面的） -->
                    <ellipse cx="482" cy="480" rx="78" ry="18" fill="#246b7d" opacity=".48" filter="url(#mpfh-b3)"/>
                    <ellipse cx="652" cy="472" rx="80" ry="16" fill="#246b7d" opacity=".46" filter="url(#mpfh-b3)"/>
                    <ellipse cx="756" cy="410" rx="22" ry="66" fill="#246b7d" opacity=".34" filter="url(#mpfh-b1)"/>
                    <circle cx="488" cy="414" r="99" fill="#1b4c5d" opacity=".62" filter="url(#mpfh-b2)"/>
                    <circle cx="658" cy="404" r="98" fill="#1b4c5d" opacity=".6" filter="url(#mpfh-b2)"/>
                    <ellipse cx="492" cy="502" rx="72" ry="15" fill="#164252" opacity=".6" filter="url(#mpfh-b2)"/>
                    <ellipse cx="660" cy="492" rx="74" ry="14" fill="#164252" opacity=".58" filter="url(#mpfh-b2)"/>
                    <!-- 下巴底边暗面 + 脖子折痕 -->
                    <path d="M 404 660 C 520 682 720 684 860 656 L 866 700 L 404 700 Z" fill="#2d7586" opacity=".36" filter="url(#mpfh-b1)"/>
                    <path d="M 430 668 C 540 686 720 688 834 666" fill="none" stroke="#1c5260" stroke-width="8" opacity=".42" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <!-- 唇下投影 -->
                    <ellipse cx="598" cy="616" rx="118" ry="17" fill="#1b5265" opacity=".55" filter="url(#mpfh-b2)"/>
                    <ellipse cx="552" cy="605" rx="58" ry="7" fill="#143c48" opacity=".55" filter="url(#mpfh-b2)"/>
                    <ellipse cx="736" cy="579" rx="16" ry="9" fill="#143c48" opacity=".4" filter="url(#mpfh-b2)"/>
                    <path d="M633.9 435.9q4.5 -4.2 5.2 -10.3M585.3 669.5q1.1 5.8 4.4 10.7M490.6 665q-0.5 -3.4 -2.9 -5.8M716.8 479.9q5.1 3.6 10.6 0.8M827 378q-1.7 -3.1 -3.6 -6.2M510.6 479q2.9 3.7 4.7 8M527.4 634.9q5.4 -0.5 9.2 -4.3M689.7 581.8q1 3.9 0.1 7.9M638.4 475.1q4.3 -4.1 10 -6M576.9 557.7q-0.5 -3.1 -0.5 -6.3M407.5 553.6q3.6 -0.1 7.2 -1M838.4 383.1q4.6 2.1 9.6 3.1M708.1 633.8q-5.7 1.4 -7.6 7M487.6 270.9q-2.4 -3 -6.2 -3.5M813.8 535.2q-5.7 -2.8 -5.6 -9.2M415.4 275q-3.1 -5.5 -2.9 -11.7M497.5 463.2q-2.3 -5.9 1.9 -10.6M465.2 293.6q5.8 -4.7 12.8 -2.2M779.8 684q4.3 1.1 7.5 -1.9M488.4 246.6q2 3.1 5.7 2.8M624 578.9q-4.3 3.3 -5.1 8.6M524.7 674.6q5.9 -2.8 11.6 0.1M672.3 370.8q0.8 -3.6 2.7 -6.8M735.9 526q-3.3 2.3 -3.5 6.4M711.7 252.7q-4.3 2.2 -4.5 7.1M447.9 602.3q1.9 4.2 0.5 8.6M821.3 658q-2.9 2.6 -6.2 4.8M835.3 293.2q-0.5 3.9 2.2 6.8M477 470q2.5 -5.8 6.1 -10.9M863.6 677.7q3.5 -2.6 7.7 -2.1M737.5 408q4.4 0.5 8.1 -1.8M742.1 653.6q4.1 -3.5 7.9 -7.3M743.6 462.2q-2.4 -5.7 -4.5 -11.6M749 421q1.6 -5.6 6.8 -8.1M597.1 492.7q-3.5 4.3 -7 8.6M853.2 546.2q3.5 5.2 7 10.5M652.9 609.7q-4.9 1.3 -6.1 6.2M540.4 654q-4.8 1.8 -9.1 -1.1M406.6 398.3q-4.8 -0.8 -9.6 -1.7M734.3 327.6q-1.8 -3.7 -0.2 -7.5M765.1 351.6q-2.4 3.9 -4.3 8.1M528.9 296q-0.4 5.4 2.1 10.3M652.5 331.3q-5.9 -1.6 -8.7 -7M577.2 675.5q-2.5 -3.3 -2.6 -7.5M708.2 476.7q-4.3 0.7 -6.1 4.6M483.5 507.3q-0.6 5.1 -3.8 9.2M467.6 492.9q-0.3 6.7 5.5 10.1M510.4 449.8q-5.3 -1.7 -9.4 2.2M471 320.3q5.3 -4.2 11.9 -3.2M564.4 579.6q3.1 -0.9 6.1 -0.1M806.1 423q-6.5 2.3 -9.6 8.5M490.7 502.3q-3.5 -1.3 -7.1 -2.5M462.5 582.1q-3.3 -2.6 -5.3 -6.3M832.8 443q1.5 6.4 -3 11.1M734 492.7q4.4 -2.1 5.8 -6.7M793 474.6q-2.3 -3.7 -4.1 -7.7M759 402.8q6.8 -1.9 9.5 -8.3M405.5 478.8q1.9 -5.3 1.6 -10.8M732 317.2q7 1.3 9.3 8M514.3 415.2q-0.4 7 4.8 11.7M598.7 462.5q-1.3 3.5 -0.8 7.2M475.9 496.2q-3.7 4.2 -9.3 3.8M773.2 333.8q2.8 2.4 3.2 6.1M734.4 575.6q2.6 3 3.2 6.9M834 429.7q0.1 -6.6 3.3 -12.4M678 673.9q-5 0 -8.2 -4M634.7 569.1q-4.5 3.9 -10.3 5.3M815 625.1q-3.4 -2.3 -7.5 -2.7M801.6 388.7q3.5 4 7.5 7.4M609.4 575.1q-6.7 0 -12.1 -3.9M623.6 337.4q1.9 2.6 2.8 5.6M536.9 584.5q3.1 -4.5 1.4 -9.7M492.3 511.2q-3.1 -4.1 -8.1 -5.2M424.7 384.9q1.6 -5.1 1.3 -10.4M589 285.3q-3.9 -1.3 -8 -2M415.2 382.4q-2.1 5.2 -3.7 10.6M713.6 571.2q-3.8 0.3 -7.1 2.2M768.7 313.8q3.9 3.5 9.1 2.7M649.2 500.3q1.9 -4 4.3 -7.6M687 386.6q4.9 1.6 9.8 0.1M404.8 411q2.1 -5.3 6.5 -8.9M803.8 517.6q-6 -0.5 -9.6 4.2M494.7 466.2q-4.7 2.9 -10.1 3.8M603.4 353.6q4 -1.7 7.6 0.7M785.7 643.2q6.3 -0.2 12.2 2.2M677.9 602.7q-5.2 1.7 -6.1 7.1M715.3 390.5q1.1 -5.9 6 -9.2M461.1 659.9q-5.8 0.3 -9.6 4.7M579.6 638.7q0.7 7.3 -5.5 11.1M574.8 521.8q1.2 4.5 2.1 9.1M627.6 312.4q-1 -3.7 -4.1 -6.1M856 477q-3.2 -3.5 -7.8 -4.3M809.1 463.1q3.6 -5.4 1.6 -11.6M505.1 250.7q0.3 4.2 4.3 5.6M824.9 268.3q5.3 0.7 8.6 -3.4M643.3 432.3q4.1 2.2 6.2 6.4M406.7 511.4q-0.6 5.1 -0.5 10.3M826.3 449.9q-1 -3.6 -3.5 -6.5M846.8 421.9q1 4.4 -0.5 8.7M448 679q4.1 -1.4 7.6 1.1M460.5 585q2.2 4.9 -0.2 9.8M506 673.5q-4.8 3.8 -7.5 9.3M830.3 291.1q-0.4 -5.4 2.7 -9.8M808 479.3q4.9 4.8 11.5 3M855.7 359.8q1.6 -5.3 -2.3 -9.3M778.9 350.7q0.8 -5.6 -1.2 -10.9M720.7 680.7q5.3 -1.2 7 -6.4M695.4 285.6q3.8 0.8 6.6 -1.8M730.5 371.6q4.8 -2.3 9.9 -4M666.5 306.9q3.1 -0.8 6.3 -0.3M563.9 508q3.7 -0.1 7.2 -1.4M571.9 674.9q3.8 -0.5 6.3 -3.4M582.4 583.3q-4.6 -0.8 -9.1 -2M568.9 250.7q2.2 -4.1 1.5 -8.7M681.3 571.5q3.4 -2.1 7.4 -1.2M817.7 259.1q2 -3.7 4 -7.4M751.7 578.1q2 -2.8 1.1 -6.1M515.8 611.9q-3.7 0.2 -7 -1.6M675.7 566.2q-3.8 0.9 -7.6 1.2M696.4 459.7q-1.7 2.6 -4.3 4.2M717.6 651.1q5.4 1 10.5 -1.2M499.1 584.3q-4.3 3.9 -5.1 9.6M686.2 463.9q0 -4.6 -3 -8.1M718.6 623.1q-5.3 -0.9 -9.4 2.6M639 638.1q0.1 -6.5 -2.1 -12.7M471.6 312.3q-3.9 -3.3 -8.9 -3.5M743 661.1q-1.9 3.5 -5.9 3.6M554.9 606.4q2.3 -2 4.3 -4.3M448.3 617.2q1.3 -3.9 -0.3 -7.8M405.8 396.9q-4.4 -0.9 -8.9 -1.2" fill="none" stroke="#d3f6f9" stroke-width="2.8" stroke-linecap="round" opacity="0.3" filter="url(#mpfh-fzB)"/>
        <path d="M500.9 520.4q3.2 3.7 7.8 5.2M825.6 535.7q2 6.8 8.3 9.9M521.6 406.3q-4.5 -0.9 -7.3 -4.6M538.8 643.6q2.3 -3.4 2.2 -7.5M455.2 588.2q1.6 -3.6 5.5 -4.2M745.5 279.3q3.3 -1.5 6 -3.9M852.5 354.2q-0.3 -7.2 5.9 -10.7M688.8 249.4q-2.3 4.7 -5.6 8.7M785.7 253.7q-0.1 -5.8 0.3 -11.5M602.8 259.3q-2.9 -1.9 -5.2 -4.4M712.8 513.2q-0.7 -3 -2 -5.9M754.4 549.7q3.7 3.7 2.5 8.8M815.1 604.5q5.7 -0.6 10.2 -4.2M807.5 601.8q-3.5 3.2 -8.2 4.1M852.8 472.5q4.1 0.8 8.3 0.7M560.2 366.3q-2.8 -4.5 -6.6 -8.1M554.7 635.3q-4.2 3 -9.2 1.6M697.3 281.9q1.2 -5.3 3.7 -10.1M696.7 596.2q-2.7 -1.4 -5.6 -2.5M617.2 399q-2.1 -5.4 -5 -10.3M826.4 275.2q-3.4 -3.2 -4.7 -7.7M499 395.8q4.9 1.1 8 -2.9M503.1 283.8q5.1 -3.4 7.9 -8.9M536.1 560.1q-5.1 -0.9 -10.2 -0.6M834.7 442.1q6.8 3.3 6.7 10.9M762.4 500.8q-2 -6.1 -4.8 -11.9M533.3 319.7q-4.2 -1.7 -8 -4.1M680.7 474.9q5.1 2.3 9.9 5.1M540 349q7.1 -0.7 11.6 4.9M828.5 404.1q-3 1 -6.1 0.2M820.6 309.9q-3.6 -1.1 -4.7 -4.7M499.8 597.3q-3.3 1 -6.8 0.7M424.8 536.3q-3.8 2.7 -8.4 3.6M513.9 678.4q-1.9 -6 -3.7 -12M834.3 527.7q-6.8 2.3 -9.1 9M544.6 612.6q-1.7 3.5 -1.7 7.4M549.3 673.7q-5.4 3.6 -8.8 9.1M494.9 279.9q4.6 1 9.2 2.5M460.9 683.5q1.6 6 1.3 12.1M649.4 549q5.5 -2.4 11.2 -4.3" fill="none" stroke="#c2f1f5" stroke-width="5" stroke-linecap="round" opacity="0.16" filter="url(#mpfh-fzB)"/>
        <path d="M814.5 518.9q-5.4 1.9 -10.7 4.1M555.6 573.2q-4.5 0.2 -8.9 -0.4M497.4 449.8q-2.2 -5.2 -2.4 -10.9M488.7 272.8q-0.1 -4 -1.1 -7.9M620.6 550.7q-2.8 2.7 -6.7 2.5M551.3 299.5q-4.8 -1.8 -9.8 -1.3M681.1 640.3q-2 5.4 1.4 10M460.8 325.4q4 3.8 9.5 3.1M534.6 612.7q0.4 -6.8 -5.1 -10.9M438 248.2q-3.4 -3.3 -6.7 -6.6M593.1 307.1q-5.6 0.9 -10.5 -2.1M747.5 677.3q-0.7 -4.2 -1 -8.4M756.2 428.5q-1 -3.7 -4.1 -5.8M435.5 553.5q5.9 -1.5 10.7 -5.3M593.6 309.9q3.4 -5.6 10 -6.5M473.3 685q2.6 2 4.9 4.4M816.5 417.3q4.5 -1.8 8.9 0.5M820.9 484.8q4.1 -2.7 8.3 -5.3M768.7 326.2q5.5 3.4 10.5 7.5M809.7 455.8q-4.1 -1.5 -8.4 -0.9M796.1 675.3q3.8 -2.8 8.2 -1M842.4 359.6q2.7 -2.4 6.2 -1.8M570.3 580.5q-3.7 -3 -2.9 -7.7M489.6 379.2q-4.5 1.1 -8.4 3.6M528.3 655.4q0.6 -4 0.3 -8M799.7 326.1q-4.3 -2.7 -9.1 -1.2M820.9 392.1q2.7 -4.6 8 -5.3M594.7 360.2q-0.6 4 1.7 7.3M856.4 640.8q4.5 0.6 7.3 4.2M563.6 464.9q-2.9 -3.9 -4.3 -8.5M667.6 474.5q3.4 4.1 2 9.2M768.8 330.9q0.4 -5.9 1.7 -11.7M453.3 287.6q1 -3.3 3.6 -5.6M583.1 532.2q3.1 -2 5.8 -4.6M827.2 545.8q-4.9 -2.6 -9.8 -5.3M424 410.8q-4.9 -0.5 -8.4 2.9M861.2 255q-3.1 1.7 -3.4 5.3M433.9 331.2q1.4 -5.2 6.6 -6.2M635.1 363.1q-3.3 -1.3 -6.4 -3M570.6 361.4q-3.1 6.4 0.9 12.2M566.4 584.8q3.3 -4.5 4.3 -9.9M720.3 393.9q-4.6 -5.1 -11.3 -6.1M508.1 380.6q-3.3 2.5 -7.4 3.2M640.6 259q4 3.2 9 4.3M803.8 545.5q1.4 3.8 -0.1 7.5M567.1 681.1q-4.6 -0.9 -8.7 -3.2M490.6 671.6q0.2 -6.6 3.3 -12.4M476.3 519.6q2.2 3.6 4.6 7.1M698.5 447.3q0.5 3.9 3.2 6.8M819.5 532.1q-2.6 4.6 -0.9 9.5M456.5 464q2.8 5.4 7.1 9.6M407.7 561q4.2 -0.1 7.4 -3M862 472.6q-2.3 -5.5 -7.9 -7.6M422.3 454.9q1.8 -3.9 6.1 -3.9M613.2 601.6q1.9 4.8 3.8 9.6M524.7 289.6q4.9 0 9.7 1.2M658.2 613.3q-0.4 -4.6 1.5 -8.8M757.8 503.9q5.2 1.3 10.5 0.6M503.8 257.2q4.8 2.9 10.1 1.2M747.8 562.2q4.6 -3.9 3.4 -9.7M593 580.4q2.6 -2.6 5.3 -5.1M529.4 643.8q-2.6 -2.6 -6.1 -1.7M630.8 265.6q-1.3 -6.2 -7.3 -8.1M651.2 447.7q4.1 3.3 7.8 7.1M681.2 355.2q1.7 2.6 2.3 5.7M834.9 548.3q3 -1.7 6.4 -0.7M702.2 588.6q0.3 4.6 -0.9 9M711.1 592.4q-1.5 5.3 0.4 10.5M628.7 636.5q-1.6 3.1 -3.7 5.7M822.1 539.9q-4.8 2.8 -5.6 8.3M456.8 403.5q2.1 -3.4 3.1 -7.3M483.1 682.3q2.7 -3.9 6.1 -7.4M847.1 307.4q-2.1 2.5 -3.6 5.4M794.9 682.2q5.1 2.4 9.8 -0.7M675.4 327.5q-1 6.2 -2.7 12.1M808.6 654.9q4 5.3 9.8 8.4M463.9 522.3q-2.5 -3.6 -0.7 -7.5M422.1 552.7q-2.3 -4.2 -6.3 -6.7M861.3 637.3q-0.5 -3 -2.2 -5.6M588.2 688.4q3.4 0 6.5 1.2M851.2 347.6q1.8 5 -2 8.8M846.8 290.4q-3.2 2.9 -2 7.1M726.6 674.5q0 4.7 -1.1 9.3M484.7 407.8q-3.5 -4 -8.6 -2.5M819.8 297q1.8 6 -2.3 10.8M415.3 575.7q4.6 -3.2 9.2 -6.3M783.4 425.6q-3 5.6 -9.3 5.4M413.1 411.1q2.3 5 7.6 6.2M746 666.3q-5.3 1.1 -8.9 5.1M504.8 309.5q-1 2.9 -0.6 6M629.3 534q0.9 3.4 -0.5 6.6M538.4 529q3.7 -2.8 7.3 -5.6M566.3 569.7q4.9 1.4 9.5 3.3M537.1 270.1q3.5 -6.1 10.3 -7.8M684.1 458.1q2.8 3.4 6.5 5.8M479.6 416.3q-4.5 4.4 -10.5 6.3M530.5 277.4q-5.3 -1 -9.2 2.7M838.3 487q5.1 -3.4 11.1 -4.2M710.8 568.2q1 -4.9 4.7 -8.2M650.8 471.4q2.8 2.3 5 5.1M724.9 282.8q4.5 -1.3 7.7 2.1M577.2 391.3q3.6 2 7.2 0.1M514.6 347.9q-0.2 3.9 -2.3 7.2M587.2 417.4q3.4 -2.4 7.4 -1.1M851.6 677.7q-4.9 -5.3 -11.9 -3.5M491.6 411.1q-0.4 6.2 4.7 9.6M528.1 311q-2.8 2.8 -4.1 6.6M753.2 618.3q4.2 -5.3 10.8 -6.4M756 484.5q-3.1 0.8 -5.8 2.5M623.3 503q-0.9 7.2 5.1 11.3M613.9 249.7q-3.7 -1.6 -4.5 -5.5M650.4 295q1.6 3.7 2.6 7.6M679.9 356q1.9 -2.9 0.8 -6.1M651.2 437.1q-1.7 5.3 -3.7 10.5M664.7 367.5q3.6 -0.2 6.4 1.9M696.1 655.8q-3 0.5 -6 0.4M717.4 421.9q0.3 3.8 -2.9 5.7M682.5 284.8q-3.9 -0.8 -7 1.8" fill="none" stroke="#338b9e" stroke-width="2.8" stroke-linecap="round" opacity="0.26" filter="url(#mpfh-fzB)"/>
        <path d="M546.1 477.6q-5.6 4.5 -4.2 11.5M433.8 247.7q-2.2 -5.7 -7.1 -9.5M677.4 606.4q4 4.4 10 5.2M731 515.3q2 2.5 2.8 5.6M565.9 412q-4.9 -2.8 -7.9 -7.7M751.6 456.2q-1.1 4.5 -1.6 9.1M617.6 471.1q-0.1 3.6 -3.1 5.3M499.5 608.8q6.6 -0.2 11 -5.2M774.8 340.4q-2.1 -4.5 -6.4 -7.1M435.8 306.3q-1.8 -4.9 -7 -5.8M818.6 574.8q5.2 -1.1 8.8 -5M704 443.7q1.8 -3.1 -0.1 -6.1M511 506.2q4.8 0.8 9.6 1.5M719.8 434.4q-5.2 -4.2 -6.1 -10.9M772.2 252.6q-5 1 -10 1.4M607 356.1q-1.6 6 -4.5 11.6M681.4 676.4q6.5 -2.1 11.7 2.4M750.6 377.7q2 -4.7 -0.3 -9.2M659.9 409.7q-0.4 -5.8 0.7 -11.6M643.4 410.6q-3.6 2.6 -8.1 2.5M617.1 327.6q0.5 -3.4 0.8 -6.8M607.3 571.6q-3.1 -1.2 -6.1 0.3M581 680.7q-2.1 3.2 -2.9 6.8M556.7 689.6q-1.6 -4.7 1.3 -8.8M478.4 254.7q-5.7 -2.5 -10.3 -6.7M432.8 537.8q-4.8 3.4 -10.7 3.1M759.4 646.8q-4.4 -3.3 -9.4 -5.5M427.5 503q3.2 3.3 7.2 5.4M662.9 616.6q-5.2 1.6 -10.5 2.3M613.4 351.3q-5.8 -1.1 -11.4 -3M741.2 534.8q-3.5 -2.4 -4 -6.6M849.6 560.3q-4.7 -1.8 -9.5 -3.5M783.3 446.3q-3.5 -1.9 -4 -5.8M791.9 467.3q2.8 -6 -0.4 -11.9" fill="none" stroke="#2b7d90" stroke-width="5" stroke-linecap="round" opacity="0.14" filter="url(#mpfh-fzB)"/>
                    <!-- 粉色斑点（带小球面明暗） -->
                    <g>
                        <ellipse cx="838" cy="396" rx="14" ry="21" transform="rotate(-16 838 396)" fill="url(#mpfh-dot)"/>
                        <ellipse cx="834" cy="389" rx="4.6" ry="7.4" transform="rotate(-16 834 389)" fill="#ff9dc6" opacity=".55"/>
                        <ellipse cx="832" cy="518" rx="14" ry="21" transform="rotate(-10 832 518)" fill="url(#mpfh-dot)"/>
                        <ellipse cx="828" cy="511" rx="4.4" ry="7" transform="rotate(-10 828 511)" fill="#ff9dc6" opacity=".5"/>
                        <ellipse cx="866" cy="596" rx="10" ry="18" transform="rotate(-2 866 596)" fill="url(#mpfh-dot)"/>
                        <ellipse cx="864" cy="590" rx="3.4" ry="5.6" transform="rotate(-2 864 590)" fill="#ff9dc6" opacity=".45"/>
                    </g>
                    <!-- 珊瑚色厚嘴唇：上唇厚哑光、下唇薄深一档，右嘴角尖翘 -->
                    <g>
                        <!-- 上唇 -->
                        <path d="M 466 590 C 462 574 478 556 508 544 C 536 526 570 514 604 512 C 638 510 670 518 694 530 C 716 542 730 556 737 572 C 722 578 706 580 686 578 C 660 574 634 572 606 570 C 572 568 540 570 510 576 C 490 580 474 584 466 590 Z" fill="url(#mpfh-lipU)" stroke="#8f4238" stroke-width="4.2" stroke-linejoin="round"/>
                        <!-- 上唇顶部柔光 -->
                        <path d="M 506 546 C 540 524 584 514 630 518" fill="none" stroke="#f8b6a5" stroke-width="9" opacity=".5" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                        <!-- 右嘴角受光小亮斑 -->
                        <ellipse cx="710" cy="566" rx="24" ry="9" transform="rotate(16 710 566)" fill="#ffd4c7" opacity=".62" filter="url(#mpfh-b2)"/>
                        <!-- 上唇竖纹小褶（毛绒唇纹） -->
                        <path d="M 550 534 C 548 546 548 557 550 566" fill="none" stroke="#a8493d" stroke-width="5" opacity=".3" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                        <path d="M 586 526 C 584 540 584 553 586 565" fill="none" stroke="#a8493d" stroke-width="5" opacity=".3" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                        <path d="M 624 528 C 622 542 622 555 624 566" fill="none" stroke="#a8493d" stroke-width="5" opacity=".28" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                        <path d="M 660 534 C 658 547 658 559 660 570" fill="none" stroke="#a8493d" stroke-width="5" opacity=".26" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                        <!-- 下唇：薄薄一条深珊瑚红 -->
                        <path d="M 470 586 C 492 582 520 576 560 572 C 600 568 650 570 690 576 C 710 578 726 576 736 572 C 728 586 700 594 664 596 C 624 598 578 598 536 598 C 506 597 484 592 470 586 Z" fill="url(#mpfh-lipL)" stroke="#8a3a32" stroke-width="4" stroke-linejoin="round"/>
                        <!-- 下唇中部一点柔亮 -->
                        <path d="M 524 588 C 566 583 622 583 664 587" fill="none" stroke="#f2907e" stroke-width="6" opacity=".4" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                        <!-- 下唇底边压深 -->
                        <path d="M 502 594 C 556 599 620 599 666 594" fill="none" stroke="#9a3a2c" stroke-width="5" opacity=".5" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                        <!-- 上下唇之间的深色嘴缝 -->
                        <path d="M 472 587 C 510 578 560 570 610 570 C 654 572 700 580 730 574" fill="none" stroke="#7f2f2b" stroke-width="5" opacity=".85" stroke-linecap="round"/>
                    </g>
                    <g clip-path="url(#mpfh-fzLipClip)">
                        <path d="M580.2 547.5q-1.4 2.9 -4.6 3.6M474.5 521.8q1.2 -3 4.4 -3.9M735.9 565.1q-2.9 0.1 -4.2 2.6M650.4 593q1.4 4.3 2.4 8.6M604.5 598.5q1 -2.6 3.8 -3M576.2 583q0.4 -4.4 -2.6 -7.7M589.7 547.7q-1.7 -2.3 -4.4 -3.1M644.1 578.9q2.9 -3.8 6.8 -6.7M542.3 552.7q0.9 2.7 -0.5 5.3M631.5 518.3q-3.8 3.7 -8.8 2.1M630 516.6q-5.1 -0.2 -7.8 -4.5M682.8 584.4q-1.3 -2.4 -4 -2.4M628.4 554.2q4.2 -0.1 6.9 -3.3M587.9 520q-0.1 -2.1 -1.3 -3.9M593.4 595.5q-1.9 -1.6 -4.3 -0.9M642.9 511.7q-2 2.7 -3 6M473.5 531.3q-2.4 2.9 -3 6.7M659.8 598q3.5 3 3.9 7.5M736.2 577.6q0.4 -2.9 -1.9 -4.7M646 582.1q3 -3.7 2.4 -8.3M713 596.3q3.3 -1.3 6.3 0.7M625.9 566.9q0.4 -3.9 3.7 -5.9M697 572.7q-1.4 -2.8 -1.3 -5.8M620.1 520q1 -2.6 -0.6 -5M609.7 530.7q-1.2 4.5 1 8.6M495.7 552.6q-0.8 3.2 1.3 5.7M569.5 531.3q-4.1 -3.2 -9.2 -1.9M465.7 540.5q0.4 -3.4 -1.9 -5.9M513.5 593.3q3 4.1 8 3.1M683.7 585.6q-4.8 -1.2 -9.3 -3.2M640.7 532.7q4.9 -0.1 9.3 2M473.9 549.1q2.4 -0.9 4.2 -2.8M632 525.3q-2.7 -3.9 -6.2 -7.1M592.9 559.7q-3.3 -0.4 -6.6 -0.1" fill="none" stroke="#ffc9b8" stroke-width="2.6" stroke-linecap="round" opacity="0.32" filter="url(#mpfh-fzB)"/>
        <path d="M664.6 599.3q-0.4 3.5 1.1 6.7M502.2 557.9q-3.8 2.7 -3.1 7.3M739.3 515.1q-2.9 -1.5 -5 -3.9M483.2 534.1q-1.2 -4.4 0.5 -8.6M737.9 536.7q-2.2 4.4 -6.7 6.3M575.2 554.8q-2.6 1.6 -2.4 4.6M512.7 530.9q-0.2 -2.5 -2.5 -3.4M475.8 579.7q0.4 -2.6 1.2 -5.1M517.9 523.4q0.1 -2.2 -0.9 -4.2M705.9 525.7q1.1 3.1 3.3 5.6M520.8 563.5q3.8 -0.9 4.5 -4.8M638.4 568.2q-0.2 2.1 0 4.3M531 531.5q1.7 4.5 5.2 7.9M478.6 510.1q-1 -2.7 0.2 -5.2M542.6 543q-2.2 -2.8 -3.7 -6M687 574.2q3.6 1.4 7.1 3M673.5 533.5q-2.4 -3.4 -6.5 -3M662 543.9q4.2 -2.4 9 -2.8M616.2 535.4q2 1.9 4.7 2.5M629.9 553.5q-3.5 -3.5 -8.4 -3.9M698 526.1q0.1 5.1 3.8 8.7M716.2 560.2q3.7 0.4 7.3 -0.5M519.5 589q0.6 -5.1 -1.6 -9.8M587.1 562.1q-4.1 -3.5 -9.2 -1.9M733.3 597.7q-1.1 4.8 -3.6 9M601.4 524.5q2 2.3 2.4 5.4M512.1 518.3q2.1 -0.6 4 -1.6M640.8 528.5q-2 -2 -4.6 -3.2M603.5 570.9q-0.7 -4.6 -4.8 -6.8M627.2 550.9q-4.4 -2 -8.4 0.7" fill="none" stroke="#b5503f" stroke-width="2.4" stroke-linecap="round" opacity="0.26" filter="url(#mpfh-fzB)"/>
        <path d="M591.5 511.7q2.2 4.4 5 8.6M635.7 587.3q-0.6 -3.3 -2.4 -6.1M695.8 542.7q1.4 1.9 2.7 4M728.5 519.6q-2.5 -4.4 -6.6 -7.3M618.2 570.4q2.5 -2.6 4.2 -5.6M587.4 521.1q-2.5 3.3 -6.2 5.3M532.1 595.7q4.8 -1.8 9.9 -1.2M546.4 540.9q-3.1 -1.6 -5.4 -4.2M672.6 522q0.2 3.5 1.7 6.7M566.6 539.9q-1.7 -2.3 -0.7 -4.9" fill="none" stroke="#ffd8c9" stroke-width="5" stroke-linecap="round" opacity="0.18" filter="url(#mpfh-fzB)"/>
                    </g>
                </g>

                <!-- ===== 眼球层次（从下到上）：脸面托底影 → 白球 → 球面明暗 → 半圆黑眼珠 → 眼皮帽（含圆滚卷边） ===== -->
                <g>
                    <!-- ① 左眼球：正圆白球，独立凸在脸前 -->
                    <circle cx="482" cy="403" r="88" fill="url(#mpfh-eyeL)" stroke="#7a6853" stroke-width="4.2"/>
                    <path d="M561.6 371q1.9 -0.6 4.3 -1.2M567.2 392.1q1.5 -1 3.6 -0.4M567.6 409.2q1.9 -0.1 4.3 -0.4M562.9 431.5q1.6 3.1 4.6 3.6M559.4 440.1q1.7 2 4.3 3.5M550.6 454.5q2.7 0.2 5 1.9M514.6 482.4q-0.2 1.6 0.6 3.1M490.5 488.4q1.2 1.8 1.6 4.1M471.1 488.2q1.4 2.4 1.3 5.2M463.3 486.8q-0.6 2.2 -2 4.8M436.4 475.7q-1.5 0.9 -2.1 2.7M417.9 460q-2.1 0.6 -3.4 2.7M397.8 419.7q-1.7 1.3 -4 1.4M396.7 393.5q-1.6 0.4 -3.5 0.2M398.1 384.9q-1.6 -0.4 -3.6 -1.1" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.68" filter="url(#mpfh-fzT)"/>
        <path d="M565.4 382.8q1.8 -2.2 4.5 -2.7M537.4 468.6q2.2 1.3 3.3 4.2M500 486.9q0.8 1.3 1.2 3M480.9 488.8q-0.7 1.8 -1.1 4.1M426.4 468.4q-0.7 2.9 -3.6 4.6M412.5 453.4q-0.5 2.1 -2.5 2.8M401.3 432.1q-2.6 0.5 -5.4 2.1M396.2 404.5q-1.6 -0.5 -3.5 -0.1M402.7 370.2q-2.5 -0.4 -5.1 -2M409.2 357.4q-2.1 -1.1 -5 -2.1" fill="none" stroke="#f4ead8" stroke-width="2.0" stroke-linecap="round" opacity="0.52" filter="url(#mpfh-fzT)"/>
        <path d="M565.9 421q2 2.2 4.9 3M543.4 463q1.5 1.8 3 4.3M529.1 474.8q1.5 0.8 1.9 2.8M450.6 482.9q-0.8 1.5 -1.6 3.5M407 444.7q-2.5 0.8 -5.5 2" fill="none" stroke="#d5c4aa" stroke-width="2" stroke-linecap="round" opacity="0.34" filter="url(#mpfh-fzT)"/>
                    <g clip-path="url(#mpfh-eyeLClip)">
                        <path d="M 570 388 A 88 88 0 0 1 486 491 C 436 493 396 458 394 414 C 418 454 458 472 500 468 C 540 462 562 430 570 388 Z" fill="#9a8672" opacity=".62" filter="url(#mpfh-b3)"/>
                        <path d="M 408 446 C 432 478 472 492 510 484" fill="none" stroke="#fbf3e6" stroke-width="9" opacity=".6" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                        <ellipse cx="428" cy="378" rx="28" ry="12" transform="rotate(-28 428 378)" fill="#ffffff" opacity=".9" filter="url(#mpfh-b3)"/>
                        <!-- 眼皮投在球面上的软影 -->
                        <path d="M 394 340 C 430 322 480 314 530 322 C 548 326 564 336 574 350 L 574 378 C 556 354 532 344 504 342 C 470 340 430 350 394 368 Z" fill="#5f5b57" opacity=".55" filter="url(#mpfh-b3)"/>
                        <!-- ② 黑眼珠：整颗正圆，上截被眼皮压住，露出大半颗半圆 -->
                        <circle cx="452" cy="338" r="32" fill="#0b0d10"/>
                        <ellipse cx="440" cy="361" rx="6" ry="2.2" transform="rotate(-18 440 361)" fill="#ffffff" opacity=".28"/>
                        <!-- ③ 眼皮卷边压在眼珠/球面上的接触暗影 -->
                        <path d="M 402 344 C 420 334 440 328 460 326 C 486 322 512 324 532 330 C 550 336 562 344 570 352" transform="translate(0 4)" fill="none" stroke="#183f4b" stroke-width="8" opacity=".5" filter="url(#mpfh-b3)"/>
                        <path d="M537.4 333.7q-2.1 -3 -4.7 -5.8M466.4 386.7q-4 -3.7 -4.2 -9.1M528.1 424.1q-4.7 -0.9 -9.1 1.3M514.8 400.5q2 -4.4 4.3 -8.6M422 367.4q-2.3 3.4 -0.7 7.2M416.2 445.8q-2.8 -2.1 -6.1 -2.7M459 355.9q-1.3 -4.6 -5.2 -7.3M468.8 414.4q0.5 -5.2 4 -9.1M474.4 352q2.5 1.8 5.5 1.8M462.3 373.2q5 -2.9 5.2 -8.6M428.1 333.9q2.6 3 6.5 3.6M542.5 426.8q0.4 -4.7 4.3 -7.5M405.8 338.6q2.5 3.7 5.5 7M497 395q0 -4.4 -2.2 -8.3M461.7 409.3q5.3 -0.4 10.6 0.4M426.9 444.2q2.8 2 3.5 5.4M401.2 385.2q-3.5 1.9 -6 5M541.1 369.9q3.1 4.2 6.3 8.3M540.9 410.2q1 -2.7 3.6 -4M542.3 321.8q-3.2 -2.6 -7.3 -2.6M504.3 418.5q-1.5 -2 -3.1 -3.9M456.5 417.9q2.1 2.5 2.7 5.8M564 410.7q-0.7 5.6 3.8 8.9M466.4 359.7q0.9 3.2 3.1 5.6M464.2 487.5q-1.3 -2.9 -3.4 -5.4M458 343.2q-5.1 0 -7.3 4.6M483.5 453.2q3.8 -1.1 7.8 -0.7M515.9 454.1q4.5 1.2 7.3 4.9M474.4 441.2q-2.4 4.2 -4.2 8.7M474.8 402.2q1.4 -3.3 4.8 -4.2M448.6 401.4q-1.9 -2.9 -4.7 -5M549.5 440.3q-3.3 0.7 -6.6 0.8M552.6 383.3q-4.3 1.7 -8.8 1M460.5 400.8q0 -4.5 1.9 -8.5M563.4 448.1q-3.5 -0.1 -6.6 -1.8M452.5 345.9q-4.2 0.9 -8.2 2.4M481.3 478.8q1.7 3.7 -0.5 7.2M527.7 357.1q-2 3 -1.8 6.6M458.4 468.2q3.3 3.4 8 3.5M483 435q3.5 -2.6 7.9 -2.9M539.1 363.7q-4.9 -0.4 -9.7 -1.1M499.1 386.6q2 -4.4 6.6 -6" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" opacity="0.42" filter="url(#mpfh-fzB)"/>
        <path d="M460.9 435.8q1.9 3.9 -0.4 7.5M457.3 349.2q-4.8 1.1 -6.3 5.8M415.3 482q0.2 4.9 -2.9 8.8M482.1 342q5.4 -0.9 9.3 -4.7M412.9 340.3q4.5 0.9 9.1 0.1M541.2 427.4q5.1 -2.7 9.7 0.6M512.8 398.8q0.5 -2.9 2.1 -5.3M538.3 439.9q0.4 3.3 1.4 6.4M484.2 435.4q-2.1 3.7 -6.3 4.5M498.8 400q4.3 0.4 6.6 3.9M554.6 396q-3.3 -1.8 -6.6 -3.6M561.7 405q1.4 5.4 0.8 10.9M551.4 461.2q1.5 2.5 3.8 4.3M455.8 473.1q-2.6 3.8 -4.4 8.1M475.9 442.6q3.8 2.6 8.4 2.6M539.2 389.4q2.9 -0.6 5.8 -0.2M482.9 353.4q0 -2.8 -0.7 -5.6M422.1 407.2q2.8 0 5.6 -0.8M539.5 424.7q3.4 2.7 7.6 3.6M452.2 391.8q2.4 -3.5 6.6 -2.8M444.3 478.4q3.8 -0.7 6.1 2.5M481.1 378.5q1 4.4 -1.2 8.4M420.2 337.6q-1.4 -5.4 0.9 -10.4M508.1 418.3q-0.4 -2.7 -2 -4.9M495.4 343.4q-0.1 3.8 -1.1 7.4M423.5 451.4q4.1 1.6 8.3 0.3M521.5 335.7q-1.9 1.8 -2.7 4.4M418.5 357.3q-4.3 0.6 -8.3 2.3M445.4 470.5q1.7 -5.8 7.4 -7.9M557.7 449.9q-4.4 -0.3 -7.8 -3.1M487.3 356.6q0.9 5.2 3.4 9.8M562.4 324.4q1.9 -2.4 4.3 -4.3M429.5 455.6q3.8 4.2 4.6 9.8M476.2 455.8q-0.6 5 -4.2 8.7M516.6 447.3q3.8 0.5 5.2 4.1M415.1 375.3q1.7 3.4 0 6.8M552.4 338.9q-5.1 0.6 -7.6 5.1M425.9 370.3q2.7 2.9 5.3 5.9" fill="none" stroke="#d8c9b4" stroke-width="2.4" stroke-linecap="round" opacity="0.24" filter="url(#mpfh-fzB)"/>
        <path d="M531.2 473.1q-3.8 -1 -7.8 -0.7M495.6 387.8q-1 -4 1.6 -7.3M460.4 438.6q-3.5 -3.2 -8.2 -3.9M449.6 378.1q1.7 3.3 3.4 6.6M502.9 464.9q-0.5 3.3 1.1 6.3M466.2 385.4q4.8 1.1 9.3 3.2M530.7 360.2q4 0.2 7.1 -2.2M405.2 455.7q3.6 1.3 5.8 4.5M511.2 363q2.8 -1 5.2 0.7M525.1 453.7q3.5 -0.7 6.6 -2.4M518.7 347.7q-5.7 -1.9 -10.4 1.8M440.2 390.8q3.5 -4.2 6.3 -8.9" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.2" filter="url(#mpfh-fzB)"/>
                    </g>
                    <!-- ④ 左上眼皮：圆帽本体（帽子在最前，先压一圈落在脸/额头上的投影，再画帽本体 + 独立轮廓线） -->
                                            <path d="M 404 348 C 404 322 436 292 484 283 C 514 277 546 282 570 306 C 578 320 578 336 568 352 C 556 340 540 332 522 328 C 498 322 470 324 448 330 C 432 334 416 340 404 348 Z" fill="url(#mpfh-lidL)"/>
                    <ellipse cx="482" cy="298" rx="40" ry="9" fill="#effeff" opacity=".45" filter="url(#mpfh-b3)"/>
                    <!-- 圆滚卷边：暗底 → 蓝管 → 上侧亮线 -->
                    <path d="M 404 348 C 416 340 432 334 448 330 C 470 324 498 322 522 328 C 540 332 556 340 568 352" transform="translate(0 3)" fill="none" stroke="#1b5262" stroke-width="4.5" opacity=".45" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <path d="M 404 348 C 416 340 432 334 448 330 C 470 324 498 322 522 328 C 540 332 556 340 568 352" fill="none" stroke="#2f8698" stroke-width="8" stroke-linecap="round"/>
                    <path d="M 404 348 C 416 340 432 334 448 330 C 470 324 498 322 522 328 C 540 332 556 340 568 352" transform="translate(0 -2.2)" fill="none" stroke="#6ec6d3" stroke-width="3.2" opacity=".75" stroke-linecap="round"/>
                    <g clip-path="url(#mpfh-fzLidLClip)">
                        <path d="M419 309.2q2.2 0.3 4.5 0.1M461.2 308.5q2.9 3.2 6.8 4.9M486.6 318.3q0.5 3.6 3 6.3M435.6 290.2q-2.3 0.2 -4.7 -0.2M449.9 283.3q-2.4 3.3 -4.3 6.8M439.8 283.8q2.9 3.7 7.4 5M507.6 319.4q2 -1.3 2.7 -3.7M546.7 301.3q0.2 -2.9 -0.7 -5.6M447.3 294.2q2.4 -1.1 5 -0.5M448.4 316.4q1.1 1.9 1.4 4M482.6 280.8q2.3 -0.2 4.6 -0.4M570.2 337.1q4 -2.1 6.7 -5.6M498.8 320.9q-0.7 4.3 -1.8 8.5M526.3 293.4q1.8 3.5 5.8 3.5M477.8 298.2q-2.9 3.7 -7.5 4.8M474.6 330q1.2 3.2 -0.1 6.4M544.4 286.9q1.2 2.9 4 4.5M540.4 346.9q-2.1 0.9 -4.1 1.9M532.7 313.6q-1.3 -2.9 -2.7 -5.7M561.1 308q-2.9 -2.4 -6.3 -1" fill="none" stroke="#d9f8fb" stroke-width="2.4" stroke-linecap="round" opacity="0.4" filter="url(#mpfh-fzB)"/>
        <path d="M428.2 310.2q-1.6 -3.1 -2.5 -6.5M425.1 296.8q3.3 2.4 6.4 5.1M509.3 293.4q-4.3 -1.7 -8.6 0.2M526.6 338.5q1.8 -1 3.5 -2.1M479.9 325.6q1.8 3.7 5.2 6.1M538.2 282.2q-2.8 1.1 -5.6 -0.1M486.5 293.1q-5.1 1.3 -8.5 -2.6M461.8 342.6q1.2 -3.5 -0.9 -6.5M575.8 304q-3 -3.7 -7.8 -3.3M457.8 308.4q-2.5 -1.4 -5.3 -1.3M517.7 334.5q1.4 2.3 3 4.4M500.7 343.9q-0.5 3.3 2.2 5.4M479.6 286.5q-4.6 -1.8 -8.7 0.9M550.6 285.2q-1.9 3.2 -5 5.3M555.8 350q-2.5 -2.1 -4.5 -4.6M543.8 292.3q2.4 -1 4.4 0.6" fill="none" stroke="#2f8296" stroke-width="2.2" stroke-linecap="round" opacity="0.26" filter="url(#mpfh-fzB)"/>
                    </g>

                    <!-- ① 右眼球：正圆白球 -->
                    <circle cx="652" cy="393" r="88" fill="url(#mpfh-eyeR)" stroke="#7a6853" stroke-width="4.2"/>
                    <path d="M725.5 348.7q2.7 0.4 4.6 -1.4M731.1 359.7q1 -1.2 2.5 -1.9M734.7 370.2q2.3 -0.6 5.1 -1.4M737.3 403q2.1 0.8 4.7 1.7M731.1 426.3q1.4 1.1 3.2 2.2M724.6 438.7q1.4 1.3 3.1 2.8M705.5 460.1q0.4 1.9 2.3 3.1M697.4 465.8q1.8 1.9 3.7 4.5M662.1 478.2q0.5 2.3 0.7 5.1M636.8 477.5q-1 2.5 -1.7 5.5M622.3 473.5q0.5 1.9 -0.2 3.7M575.7 432.3q-1.9 0.4 -4 1.4M571 421.2q-1.4 1.1 -3.5 1.4M568.1 411q-1.8 1.1 -4.2 1.1M569.2 370.5q-1.9 -1.8 -4.7 -2.1M573.7 357.8q-1.1 -1.7 -3 -2.4" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.68" filter="url(#mpfh-fzT)"/>
        <path d="M737.8 394.9q1.6 -0.3 3.6 -0.7M734.8 415.6q2.6 0.5 5.4 2.1M716.4 449.7q0.6 1.5 1.9 2.7M687.6 471.1q1.4 1 1.5 3M652.3 478.8q1.7 1.6 1.7 3.6M610.1 467.9q-1.4 1.5 -2 3.9M599.7 461q-0.1 3.3 -2.2 5.7M566.2 395.7q-2.4 -1.3 -5.2 -0.7M566.8 382.9q-1.9 0.2 -4.1 0.2" fill="none" stroke="#f4ead8" stroke-width="2.0" stroke-linecap="round" opacity="0.52" filter="url(#mpfh-fzT)"/>
        <path d="M736.9 380.4q1.3 -1.2 3.2 -0.6M677.4 475q2.3 1.3 3.1 3.5M593.7 456q-0.8 1.2 -2.3 2.1M582.6 443.4q-1.3 0.8 -2.8 2" fill="none" stroke="#d5c4aa" stroke-width="2" stroke-linecap="round" opacity="0.34" filter="url(#mpfh-fzT)"/>
                    <g clip-path="url(#mpfh-eyeRClip)">
                        <path d="M 740 380 A 88 88 0 0 1 656 481 C 606 483 570 446 570 402 C 596 442 636 460 678 454 C 714 448 734 420 740 380 Z" fill="#9a8672" opacity=".62" filter="url(#mpfh-b3)"/>
                        <path d="M 578 438 C 602 466 640 480 678 474" fill="none" stroke="#fbf3e6" stroke-width="9" opacity=".58" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                        <ellipse cx="612" cy="366" rx="27" ry="11" transform="rotate(-20 612 366)" fill="#ffffff" opacity=".88" filter="url(#mpfh-b3)"/>
                        <!-- 眼皮投在球面上的软影 -->
                        <path d="M 562 332 C 584 318 616 306 654 306 C 684 306 710 318 728 338 L 728 364 C 708 342 680 334 654 332 C 622 330 592 340 562 358 Z" fill="#5f5b57" opacity=".55" filter="url(#mpfh-b3)"/>
                        <!-- ② 黑眼珠：整颗正圆，上截被眼皮压住 -->
                        <circle cx="622" cy="320" r="31" fill="#0b0d10"/>
                        <ellipse cx="610" cy="342" rx="5.6" ry="2.1" transform="rotate(-18 610 342)" fill="#ffffff" opacity=".26"/>
                        <!-- ③ 接触暗影 -->
                        <path d="M 568 350 C 572 340 582 330 596 322 C 616 312 644 306 668 310 C 692 314 710 326 718 340" transform="translate(0 4)" fill="none" stroke="#183f4b" stroke-width="8" opacity=".5" filter="url(#mpfh-b3)"/>
                        <path d="M608.9 365.8q4.3 -4.4 2.2 -10.1M692 389.1q5.3 1.9 10.2 -0.8M694 460.9q-5.3 0.6 -7.3 5.5M678.4 458.3q1.9 -2.6 5.1 -3M696 473.7q-3.5 -3.7 -8.5 -4.9M645.7 446.8q2 -5.3 0.6 -10.8M566.5 423.5q0.1 -4.8 2.5 -9M626.3 369.8q5.1 -1.3 6.3 -6.4M586.4 394.7q4 -1.6 4.6 -5.9M662 400.3q-0.1 -4.2 -2.8 -7.4M663 435.4q3.4 0.6 4.7 3.7M685.5 464.9q-0.3 -4.7 -0.8 -9.3M687.3 373.5q-5.4 0.4 -10.3 2.8M629.3 364.2q-0.1 4.3 -3.6 7M652.9 319.3q1.2 3.5 4.1 5.9M630.2 409.8q-3 -0.9 -4.1 -3.8M626.7 457.7q1.2 5.4 -0.6 10.6M689.4 348.9q-2.7 -1.5 -4.8 -3.7M685.4 466.1q-3.5 -0.6 -5.9 2.1M573.2 353.3q4.6 -1.9 6 -6.7M711.4 373.1q1.7 -3.2 4.6 -5.5M692.2 461.5q-2.9 2.2 -5.5 4.8M629.9 389.8q2.5 -3 1.2 -6.7M646.9 473.4q-3 -2.5 -3.6 -6.4M583.3 319q-3.6 -1.6 -7.3 -3.2M641.8 472.8q-0.4 -4.7 -3.9 -7.7M595.6 471.6q-4.2 -1.1 -5.9 -5.1M712.3 449.4q1.7 2.2 4.5 2.4M675.9 339.5q-4.8 -0.1 -7.9 3.6M683.7 347.3q3.3 3.6 1.5 8.2M668.7 475.6q3.3 3.7 7.5 6.4M716.9 405.6q-2.5 -3.8 -1.2 -8.2M705.1 417.2q-2.9 -2.5 -5.6 -5.3M595.1 307.4q1.7 2.9 4 5.4M656.8 451.7q-3.4 2.2 -7.4 2.9M661.1 472.4q2.8 -4.6 6.6 -8.4M696.1 404.1q0.3 3.1 0.7 6.2M688.3 400.7q1.8 4 3.9 7.8M719.8 465.2q2.3 1.1 4.5 2.3M566.8 478.9q3.9 -1 7.1 -3.5M632.8 338.5q-2 -2.8 -5.4 -3.7M686.9 398.3q0.3 -4.1 3.1 -7" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" opacity="0.42" filter="url(#mpfh-fzB)"/>
        <path d="M638.6 401.8q-2.7 1.3 -5.7 1.5M639.5 330.7q2.8 3.2 3.5 7.3M733.9 337q-2.7 3.7 -2.9 8.2M608.9 328.1q-1.5 -2.2 -3.8 -3.4M566.9 369.7q-1 2.8 -3.4 4.5M691.3 439.5q-3.1 0.4 -5.9 1.9M635.7 396.2q2.8 -1.4 5.9 -2.1M622.7 393.4q1.5 -2.4 2.8 -4.9M701.7 456.1q-0.8 -4 -2.2 -7.9M566.6 339.7q2.9 3.3 7.3 2.5M679.4 460.1q-3.3 2.7 -7.4 4M700.8 410.8q-2.7 0.8 -5.5 0.5M631.4 466.3q-0.5 -2.6 0.6 -5M683.2 428.1q-3.5 -2.2 -7.5 -3.2M686.9 408.1q-3.8 1 -7.7 0.4M628.6 374q4.1 3.3 9 1.5M603.6 391.2q3 3 7.3 2.7M691.5 308.5q4.4 2 8.2 4.9M604.3 385.6q4 3.3 8.9 1.7M630.6 346.8q3.3 -3.6 2 -8.3M566.9 426.3q1.6 4.3 4.2 8.1M616.8 406.3q-1.7 -5.8 2.5 -10.2M625.7 383.5q4 -0.5 5.6 -4.2M610.5 473.6q-0.1 2.9 1.9 5.1M691.8 340.6q-2.7 -1 -5.6 -1M601.7 429.8q2.2 2.4 4.1 4.9M582.8 342.7q-4 -2.6 -8.5 -0.7M625.2 328.2q-0.3 -4.3 3 -7.1M586.1 411.9q1.1 3.6 0.5 7.3M591 328q1.9 3.9 5 7M681.3 383.6q-0.4 3.3 1.9 5.6M673.8 334.8q5.2 -0.2 9.1 -3.7M570.7 431.4q2.3 -3.4 2.6 -7.4M684.8 472.9q-3 -1.4 -4.7 -4.1M730.4 347q1.9 3.6 0.7 7.5M696.4 431.6q1.1 2.9 3 5.3M676.7 409.7q3.4 -3.4 4.5 -8.1M675 422.3q3.8 4.5 9.5 2.9" fill="none" stroke="#d8c9b4" stroke-width="2.4" stroke-linecap="round" opacity="0.24" filter="url(#mpfh-fzB)"/>
        <path d="M655.7 346q-2.7 2 -6 2.2M580 381.2q4.5 -2.3 9.5 -1.7M721.1 323.5q3.2 -3 5.5 -6.7M701.2 389.8q-0.1 -3.4 -1 -6.7M680.3 329.7q-2 2.2 -4.9 1.7M706.1 347q3 -0.1 5.6 1.3M583.3 429.5q4 3.1 3.4 8.1M656.2 379.6q-4.7 -1.9 -5.1 -7M684.4 433.9q3.3 -0.4 6.2 1.1M582.7 443.1q-3.4 4.7 -9.1 5.8M579.7 355.5q3 1.4 6.4 1.3M669.8 347.5q-4.9 -2.4 -10.1 -4" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.2" filter="url(#mpfh-fzB)"/>
                    </g>
                    <!-- ④ 右上眼皮：圆帽本体（最前层，帽檐右侧在额头上投下一圈暗影 + 独立轮廓线，和脑袋本体分开） -->
                    <path d="M 570 306 C 582 278 610 258 648 252 C 684 246 712 260 726 288 C 730 300 728 322 718 340" transform="translate(5 5)" fill="none" stroke="#1d5666" stroke-width="12" opacity=".3" filter="url(#mpfh-b2)" clip-path="url(#mpfh-headClip)"/>
                                <path d="M 570 306 C 582 278 610 258 648 252 C 684 246 712 260 726 288 C 730 300 728 322 718 340 C 710 326 692 314 668 310 C 644 306 616 312 596 322 C 582 330 572 340 568 350 C 568 336 568 320 570 306 Z" fill="url(#mpfh-lidR)"/>
                    <ellipse cx="652" cy="266" rx="38" ry="8" fill="#eafdfe" opacity=".45" filter="url(#mpfh-b3)"/>
                    <!-- 圆滚卷边 -->
                    <path d="M 568 350 C 572 340 582 330 596 322 C 616 312 644 306 668 310 C 692 314 710 326 718 340" transform="translate(0 3)" fill="none" stroke="#1b5262" stroke-width="4.5" opacity=".45" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <path d="M 568 350 C 572 340 582 330 596 322 C 616 312 644 306 668 310 C 692 314 710 326 718 340" fill="none" stroke="#2f8698" stroke-width="8" stroke-linecap="round"/>
                    <path d="M 568 350 C 572 340 582 330 596 322 C 616 312 644 306 668 310 C 692 314 710 326 718 340" transform="translate(0 -2.2)" fill="none" stroke="#68c2cf" stroke-width="3.2" opacity=".75" stroke-linecap="round"/>
                    <g clip-path="url(#mpfh-fzLidRClip)">
                        <path d="M574.8 342q1 -4.3 -1.4 -8M663.6 314.2q2.2 2 4.9 3.5M603.6 270.6q-1 1.7 -2 3.6M652.8 278.9q1.2 3.9 4.1 6.7M618.1 299.6q-2.5 -2.8 -6.1 -1.8M629.7 315.5q0 -3.1 -1.3 -5.9M658 310.4q-0.3 4.4 1.3 8.5M609.8 344q3.3 0.9 5.8 3.4M575 337.2q4 -0.6 8 0M659.2 326.1q3.7 -1.4 7.1 0.4M575.3 260.8q3.3 -1.1 6.8 -0.6M586.3 291.2q-1.8 -4.8 1.7 -8.6M597.4 256.8q2.1 -2.9 5.3 -4.5M660.2 280.6q-0.3 4.4 -4.3 6.3M677.9 260.9q-0.3 2.6 -2 4.6M689 344.8q-3.2 -1.5 -6.6 -0.3M702.1 254.3q3.3 -2.3 7 -3.7M659.6 332.2q3.3 -1.6 6.3 0.6M611.9 325.7q-3.2 3.5 -8 3.4M630.5 289.2q-1 3.3 -4.3 4.4" fill="none" stroke="#d9f8fb" stroke-width="2.4" stroke-linecap="round" opacity="0.4" filter="url(#mpfh-fzB)"/>
        <path d="M684 310.6q-3.6 -1.7 -7.4 -2.9M626.7 310.8q-0.9 -2.3 -0.8 -4.9M574.9 276.4q1.9 1.8 4.3 2.8M710.9 286.3q-4.9 0.8 -8.2 -2.9M580.7 324.6q3.3 -3.1 5.5 -7.1M712.1 270.1q-0.7 -4.5 -4.4 -7.4M569.3 295.8q-0.6 -2.4 -2.1 -4.3M723.4 312q2.4 -0.3 4.9 -0.4M602.1 309.5q-0.5 -2.4 1.1 -4.4M721.7 275.6q-2.1 2.3 -5.3 1.9M679.6 258.4q-2.8 2.2 -2.4 5.7M671.8 262.3q2.1 -2.1 5.1 -2.2M655.1 267.9q0.4 2 0.5 4.1M664.4 254.3q1.3 2.7 0.2 5.5M605.4 301.9q-1 2.3 -3.5 2.6M670.3 334.3q2 -0.3 4 -0.4" fill="none" stroke="#2f8296" stroke-width="2.2" stroke-linecap="round" opacity="0.26" filter="url(#mpfh-fzB)"/>
                    </g>

                    <!-- 两球相挤的缝 + 眉间小褶 -->
                    <path d="M 572 350 C 578 386 576 426 560 466" fill="none" stroke="#8a745e" stroke-width="13" opacity=".4" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <path d="M 570 352 C 565 360 565 369 570 376" fill="none" stroke="#23606f" stroke-width="8" opacity=".5" stroke-linecap="round" filter="url(#mpfh-b2)"/>

                    <!-- ⑤ 补回头顶 + 左侧轮廓线 -->
                    <path d="M 404 348 C 404 322 436 292 484 283 C 512 277 546 282 570 306 C 582 274 612 250 650 244 C 690 238 724 250 754 274 C 786 300 812 342 830 388 C 844 424 852 466 856 506 C 860 548 862 592 864 630 C 866 652 858 672 842 686" fill="none" stroke="#225f6c" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
                </g>

                <!-- 洗水标（在短裤右边伸出来） -->
                <g transform="rotate(8 970 1175)">
                    <path d="M 848 1090 L 1112 1090 C 1118 1090 1122 1094 1122 1100 L 1112 1256 C 1110 1264 1104 1268 1096 1268 L 836 1268 C 828 1268 824 1262 824 1254 L 838 1098 C 840 1093 844 1090 848 1090 Z" fill="url(#mpfh-tag)" stroke="#a9a394" stroke-width="5"/>
                    <path d="M 852 1100 L 1098 1100" fill="none" stroke="#ffffff" stroke-width="7" opacity=".8"/>
                    <rect x="918" y="1148" width="112" height="46" rx="9" fill="none" stroke="#c8362b" stroke-width="9"/>
                    <text x="974" y="1186" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="42" fill="#c8362b" text-anchor="middle" letter-spacing="-1">gong</text>
                    <text x="974" y="1232" font-family="Arial,sans-serif" font-size="15" fill="#3c3c3a" text-anchor="middle">© 2025 GONG.ALL rights reserved.</text>
                </g>

                <!-- 两条条纹腿（圆柱体明暗） -->
                <g>
                    <path d="M 512 1330 C 520 1420 534 1510 552 1600 C 560 1640 566 1668 586 1680 C 608 1690 632 1676 638 1650 C 640 1600 628 1500 616 1400 L 612 1320 Z" fill="url(#mpfh-limb)" stroke="#1a5b69" stroke-width="7" stroke-linejoin="round"/>
            
                    <path d="M 543 1345 C 552 1440 566 1530 582 1610 C 588 1640 594 1660 600 1672" fill="none" stroke="#1b8496" stroke-width="17" stroke-linecap="round"/>
                    <path d="M 583 1340 C 594 1430 606 1520 616 1600 C 620 1630 622 1650 620 1662" fill="none" stroke="#1b8496" stroke-width="16" stroke-linecap="round"/>
                    <path d="M 566 1400 C 574 1480 590 1560 606 1620" fill="none" stroke="#c8f1f4" stroke-width="7" opacity=".45" stroke-linecap="round"/>
                    <path d="M 628 1380 C 634 1470 638 1570 630 1640" fill="none" stroke="#2b7789" stroke-width="10" opacity=".55" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <path d="M 690 1396 C 694 1470 700 1560 710 1640 C 716 1680 730 1704 756 1710 C 782 1714 802 1694 802 1668 C 802 1600 800 1500 800 1400 L 796 1396 Z" fill="url(#mpfh-limb)" stroke="#1a5b69" stroke-width="7" stroke-linejoin="round"/>
            
                    <path d="M 727 1410 C 728 1500 734 1590 744 1660 C 746 1680 750 1694 754 1700" fill="none" stroke="#1b8496" stroke-width="17" stroke-linecap="round"/>
                    <path d="M 767 1410 C 767 1500 770 1590 776 1660 C 778 1680 780 1694 782 1700" fill="none" stroke="#1b8496" stroke-width="16" stroke-linecap="round"/>
                    <path d="M 742 1440 C 744 1520 748 1600 754 1650" fill="none" stroke="#c8f1f4" stroke-width="7" opacity=".4" stroke-linecap="round"/>
                    <path d="M 798 1420 C 800 1510 800 1610 794 1680" fill="none" stroke="#2b7789" stroke-width="10" opacity=".5" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                </g>
                <g clip-path="url(#mpfh-fzLegClip)">
                    <path d="M566.1 1446.9q4.9 -4 11.2 -4.2M546.5 1344.1q-3.1 5.1 -0.5 10.4M633 1574.1q1.5 4.6 6 6.3M639.7 1411.9q4.1 3.9 5.8 9.2M551.6 1481.6q3.3 -1 4.5 -4.3M596.6 1600.7q2.4 4 4.1 8.4M594.3 1384q1.7 -6.6 7.9 -9.5M573.7 1605.3q-6.7 -0.5 -13.3 -1.6M609.2 1513.8q-3.5 -0.8 -6.6 0.9M539.3 1600.6q-0.3 -3.9 -3.4 -6.1M596.7 1340.4q-6.5 -3.3 -13.3 -0.6M587.2 1517.8q3 -1.5 5.9 -3.1M585.3 1369.4q-5.7 0.4 -10.7 -2.5M539.3 1401.9q3 -2.2 6.7 -2.2M584.6 1486.2q-4.3 -0.3 -6.6 -3.9M614.6 1632.8q0.5 -5.4 -3.4 -9.3M547.8 1416.9q0.5 3.6 3.1 6.3M576.2 1373.7q7.9 1.7 9.8 9.6M546.9 1378.9q-4.3 3 -9.6 2.2M549.2 1640.5q6.1 3 11.6 -1.1M533.9 1417.6q-1.1 -4.5 -5.3 -6.4M522.6 1453.6q6.7 -1.8 11.8 -6.5M587.7 1538.9q1.4 -5.1 6.1 -7.7M534.7 1377q4.2 2.9 9.2 4.3M526.5 1437.9q1.2 3.7 -1.5 6.5M616.9 1411.8q-0.1 4.9 0.1 9.9M563.4 1595.4q3.4 6 9.6 9M625.5 1568.6q4.5 -4 6.6 -9.5M532.1 1357.6q-3.2 -3.2 -3.6 -7.7M552.1 1683.5q2.7 1.8 5.9 2.4M603.8 1466.5q-5.4 -2.2 -10.9 -0.5M522.7 1335.8q3.5 -1.4 7.1 -0.6M574.9 1408.8q3.8 -1.8 5.5 -5.6M575.4 1601.1q2.2 -6.3 7.9 -9.8M578 1518.1q3.5 -4.8 1.1 -10.2M556.4 1343.1q-0.1 -5.7 -4.8 -8.8M568.8 1490.1q2.8 2.3 4.8 5.3M546.8 1362.6q5.2 2.5 5.2 8.2M543.7 1676.5q4.7 1 9.2 2.5M536.5 1436.5q-7.5 0.7 -12.1 -5.4M593.2 1570.6q4.5 -2.2 7.2 -6.4M627.6 1396.8q-0.9 4.8 -5.4 6.7M599 1525q-4.6 1.9 -5.3 6.8M539.7 1553.3q4.4 -3.1 6.8 -8" fill="none" stroke="#d8f8fa" stroke-width="2.6" stroke-linecap="round" opacity="0.4" filter="url(#mpfh-fzB)"/>
        <path d="M539.5 1644.7q6.5 -1 8.4 -7.3M541.6 1348.4q-3.8 4.4 -7.2 9.1M541.3 1616.5q2.3 3.5 6 5.5M633.5 1386.8q0.1 6.1 -1.3 12.1M623.3 1345.4q-4.4 -5.7 -1.5 -12.3M621.5 1645.5q-1.4 4.8 1.7 8.8M626.8 1588.5q-3.8 1.9 -4.1 6.1M612 1490.5q-2.3 -6.6 -7.6 -11.2M522.5 1470.9q-6 -4 -12.5 -1.1M553.9 1496.9q2.6 3 2.5 7M560.9 1608.4q1.1 3.8 4.9 5M602.4 1616.6q-1 -5.9 -2.2 -11.8M568.3 1334.2q1.5 -5.4 4.8 -9.9M608.9 1381.9q5.4 -4.3 11.3 -8.1" fill="none" stroke="#c2f0f4" stroke-width="5" stroke-linecap="round" opacity="0.18" filter="url(#mpfh-fzB)"/>
        <path d="M515.8 1623.6q-4 -4.4 -8.6 -8.3M565.3 1645.5q-4.6 1.1 -7 5.2M630 1491q3.5 0.4 6.3 2.6M552.7 1456.7q-6.2 3.8 -9.3 10.4M609.6 1583.6q-4.3 1.3 -8.3 3.3M635.9 1545.4q-6 -1.8 -11.3 -5.3M631.6 1488.2q4.2 -1.9 8.6 -3M567.7 1571.9q-3.6 5.9 -5.7 12.5M629.6 1621.4q-3.8 -5.1 -5.7 -11.1M609.8 1428.7q-1.9 -6.9 -8.9 -8.4M597.4 1666.1q-4.3 -6 -11.4 -8M515.7 1464q-4.2 5.2 -2 11.5M514 1391.8q-3.2 -6.8 0.6 -13.2M527.5 1322.5q-5.6 -4.3 -5.9 -11.4M586.1 1410.2q-5.5 2 -10.7 4.5M528.3 1580.4q-5.1 0.8 -10.2 0.4M589.3 1539.7q2.2 4.8 6.7 7.3M516.4 1431.5q-4.2 -0.9 -8.5 -1.7M628.4 1387.3q-0.4 -6.8 5.6 -10.2M589.4 1536q-3.5 2.7 -7.9 2.9M571.1 1599.2q5.1 -4 11 -1.2M549.6 1665.6q3.9 0.3 7.1 2.4M542.8 1677.8q-4.2 -4.4 -9.4 -7.6M611.3 1421.2q-5.9 4.8 -5.2 12.4M554.2 1370q-5.9 3.6 -11.7 0M540.6 1388.4q-4.4 -3.4 -9.3 -6.1M564.5 1382q-2.5 6.4 -9.3 7.5M557 1634.6q-3.3 4.7 -7.5 8.7M513.4 1404.2q6.3 -3 12.2 0.9M571.7 1572.4q4.2 -3.1 9.2 -1.5M638.9 1349.9q2.3 -6.6 1 -13.5M571.8 1513.5q3.7 -3.6 7.6 -6.9M552.8 1530.4q-0.2 -5.2 -4.3 -8.4M615.7 1568.8q-6.1 -2 -12.4 -0.4M583.1 1456.9q-6.5 -1.1 -13 -2.3M573.5 1538.9q-3 0.7 -5.8 1.8" fill="none" stroke="#155c6e" stroke-width="2.4" stroke-linecap="round" opacity="0.28" filter="url(#mpfh-fzB)"/>
        <path d="M559 1356.4q5.4 4.1 6.3 10.7M531.9 1640.6q1.9 4.2 4.9 7.7M528.3 1609.3q4.9 -3.4 4.2 -9.4M630 1438.2q3.8 0.8 7 -1.3M596.2 1467.1q-0.9 -4.9 -1.7 -9.7M557.7 1386.8q4.2 1.2 8.3 3M561.6 1640.3q-7.1 -3.6 -13.5 1.2M547.3 1438.4q-4.3 -3.5 -3.4 -8.9M541.3 1587.1q3.6 -1.5 7.3 -2.6M559.3 1569.9q4.6 1 8.8 -1.1M531.4 1566.4q-3 1.6 -6.4 1.8M535.6 1638.2q-2.6 4.6 -6.9 7.7" fill="none" stroke="#104f5e" stroke-width="5" stroke-linecap="round" opacity="0.14" filter="url(#mpfh-fzB)"/>
        <path d="M778.4 1474.4q-1 3.8 -1.3 7.6M777.1 1416.3q-7.4 0.6 -13.1 -4M797.1 1643.7q3.8 -1.1 7.3 1M700.6 1534.7q-3.3 2.2 -7.2 2.7M765.9 1651.1q0.8 -6.6 3 -13M772.9 1543.1q0.2 4.3 2.2 8.1M801.5 1406.9q-6.4 -0.5 -11.3 3.7M721.4 1573.1q-6.1 2.3 -12.2 0.2M767 1650.1q4.8 -6.6 1 -13.8M771.2 1442.2q4.5 -3.2 9 -6.3M795.1 1463.8q2.5 4.1 7 5.9M733.3 1589.8q6.2 0.2 12.4 -0.1M706.3 1691.3q-1.5 3.3 0.8 6.1M696.5 1645.7q4.2 5.7 4 12.8M763.9 1668.7q-5.8 -2.4 -10.7 -6.2M758.9 1442.3q-2 3.4 -1.7 7.3M765.1 1418.5q-3.1 -5.8 -6.7 -11.3M729.9 1631q-2.5 -2.1 -4.8 -4.4M741.6 1604.6q-4.4 -3.6 -8.2 -7.9M783.6 1514.8q1.2 -7.3 -2.7 -13.6M777.9 1419q-2 -5.8 -1.8 -11.9M695.7 1573.1q-2.4 2.7 -3 6.3M724.8 1449.9q-0.5 5 3.3 8.1M764.6 1645.3q5 -0.8 8.3 3M763.1 1513.9q4.9 -4.2 10.1 -8.1M728.5 1444.1q3.4 2.4 7.1 4.4M778.9 1416.3q3.1 -1.9 6.7 -2.9M766.1 1681.1q-3 -3.3 -5.7 -6.7M707.7 1485.5q-4.5 -5.5 -4.3 -12.6M781 1502.8q-0.5 3.9 -2.8 7.2M780.7 1694.7q-4 1.2 -7.6 3.3M737 1561.4q-3 -5 -5.6 -10.3M803.4 1685.3q-7 -2.1 -8.1 -9.3M731.3 1701.1q3.1 -2.7 7.1 -3.8M768.9 1549.8q-0.1 -5.4 -4.8 -8.2M726 1618.4q0.3 3.6 0.5 7.2M701 1546.5q2.6 2.9 3.1 6.7M721.2 1542.6q6.3 -1.2 8.8 -7M730.3 1645.1q4.4 1.3 8.3 -1.1M764.5 1421.5q3 -3.2 2.2 -7.5" fill="none" stroke="#d8f8fa" stroke-width="2.6" stroke-linecap="round" opacity="0.4" filter="url(#mpfh-fzB)"/>
        <path d="M691.6 1522.2q4.1 -4.4 9.4 -7.4M707 1437.2q6.6 -2.4 13.6 -2.6M697.1 1412.9q2.5 -3.7 4.1 -7.9M722.4 1670.4q5 0.2 8.7 3.5M703.6 1494.2q-1.6 7 -6.7 12M724.6 1421.8q-2.7 5.7 -8.2 8.7M714.8 1399q2.8 -3.2 5.6 -6.4M757.6 1660.6q-2.2 2.7 -5.8 3M720.6 1459.5q3.9 1.4 6.4 4.7M727.2 1647.1q-2.9 -6.8 -10.2 -7.9M743.9 1434.8q-3.4 -4.6 -1.1 -9.8M698.7 1454.3q-5.1 -4.6 -9.4 -9.9" fill="none" stroke="#c2f0f4" stroke-width="5" stroke-linecap="round" opacity="0.18" filter="url(#mpfh-fzB)"/>
        <path d="M761.7 1600.7q-2.5 -4.2 -4.5 -8.7M743.9 1638.5q-0.9 -4.7 0.6 -9.2M738.8 1408.7q3.8 2 7.2 4.6M715.6 1700.7q5.5 1.9 10 -1.8M750.3 1554.5q-2.8 -3.7 -7.5 -4M799.5 1514.3q2.8 2.7 5.7 5.5M726.7 1508.7q-1.4 -4.6 1.7 -8.3M753.4 1645.3q4.2 -2.3 4.7 -7M761.4 1465q-6.2 -0.7 -9.6 4.5M733.2 1681.6q-1.6 -3.8 0.2 -7.4M727.1 1597.1q2.4 4.5 1.7 9.5M761.9 1532.9q3.3 -1.8 6.8 -0.2M803.7 1569.1q-5.3 -0.7 -7.6 -5.5M724.8 1654.3q-4.9 2.4 -4.9 7.9M728.6 1537.7q-6.9 1.5 -11.6 6.8M698.6 1524.4q7 1.1 10.7 7.2M754.7 1555.7q3.3 -1.7 6.9 -2.1M724.4 1576.1q-1.4 -4.7 -0.6 -9.6M800.8 1424.1q6.6 -0.2 12.2 -3.4M701 1557.4q0.7 4.2 0 8.5M708.6 1456.4q-4.7 2 -9.8 2.2M785.8 1619.8q-2.7 -3 -6.3 -4.7M771.9 1691.6q-6.5 0.5 -10.9 5.4M768.3 1569.5q3.2 -0.5 6.4 -0.6M717.1 1553.5q0 -5.2 -2.2 -9.9M714.5 1435.7q-5.4 1.8 -10 5.2M777.1 1486.3q-1.3 3.9 -3.5 7.3M742.3 1497.5q7.1 -0.9 9.7 -7.6M746.2 1471.4q2 3.7 6 5M764.8 1541.5q5.9 -3.1 12.5 -4.1M728.8 1494.7q1.5 -3 1 -6.4M690.6 1421q-0.4 -5.7 -2.8 -10.9" fill="none" stroke="#155c6e" stroke-width="2.4" stroke-linecap="round" opacity="0.28" filter="url(#mpfh-fzB)"/>
        <path d="M731.5 1602.7q1.8 -5.2 -1.7 -9.4M717 1507.6q-4 0.2 -7.9 0.7M779.2 1399.7q7 -0.7 11 5M702 1697q0.7 4 2 7.9M698.7 1583.5q3.3 0.3 6.2 -1.3M784.8 1622.9q-3.4 -4.6 -9.1 -4.2M777.9 1647.5q-2.9 1.3 -6 0.6M793.9 1638.2q-2.3 -7.3 -9.7 -9M748.2 1693.1q4.3 2.7 7.9 6.3M757.3 1440q-5 0.6 -9.1 -2.3" fill="none" stroke="#104f5e" stroke-width="5" stroke-linecap="round" opacity="0.14" filter="url(#mpfh-fzB)"/>
                </g>

                <!-- 红短裤 -->
                <g>
                    <!-- 左边翘出来的口袋片 -->
                    <path d="M 446 1104 C 410 1140 372 1190 350 1214 C 372 1232 420 1238 470 1236 L 486 1140 Z" fill="#c91c17" stroke="#6f0a0b" stroke-width="7" stroke-linejoin="round"/>
                    <path d="M 436 1128 C 404 1160 378 1198 360 1216" fill="none" stroke="#f0564d" stroke-width="8" opacity=".5" stroke-linecap="round"/>
                    <path d="M 432 1036 C 520 1030 700 1050 806 1076 C 812 1130 812 1200 806 1260 C 802 1320 798 1370 794 1400 C 758 1412 700 1414 676 1400 C 664 1364 656 1330 646 1296 C 640 1282 628 1280 620 1294 C 606 1322 562 1346 505 1345 C 470 1352 440 1330 430 1280 C 420 1220 420 1120 432 1036 Z" fill="url(#mpfh-red)" stroke="#6f0a0b" stroke-width="7" stroke-linejoin="round"/>
            
                    <g clip-path="url(#mpfh-shortsClip)">
                        <!-- 衣摆压在短裤上的投影 -->
                        <path d="M 430 1040 C 530 1034 700 1054 810 1080 L 812 1130 C 700 1100 540 1092 430 1106 Z" fill="#4a0405" opacity=".55" filter="url(#mpfh-b1)"/>
                        <!-- 裆部/内侧暗影 -->
                        <path d="M 624 1140 C 632 1200 640 1250 648 1296 L 676 1400 C 668 1350 662 1250 652 1150 Z" fill="url(#mpfh-redDk)" opacity=".85" filter="url(#mpfh-b3)"/>
                        <path d="M 470 1130 C 500 1160 520 1230 512 1320 C 500 1350 470 1352 440 1330 L 420 1240 Z" fill="#8c0c0d" opacity=".5" filter="url(#mpfh-b2)"/>
                        <!-- 前口袋弧线 -->
                        <path d="M 690 1128 C 712 1170 744 1210 748 1250 C 750 1280 720 1296 686 1272 C 668 1258 660 1220 658 1180" fill="none" stroke="#8c0c0d" stroke-width="13" opacity=".75" stroke-linecap="round"/>
                        <path d="M 700 1136 C 720 1174 746 1212 748 1250 C 750 1276 722 1290 692 1270" fill="none" stroke="#f2554a" stroke-width="6" opacity=".55" stroke-linecap="round"/>
                        <path d="M 690 1216 C 706 1212 730 1222 742 1244" fill="none" stroke="#7a0a0b" stroke-width="10" opacity=".7" stroke-linecap="round"/>
                        <path d="M 540 1108 C 600 1110 660 1120 700 1134 C 650 1138 580 1134 520 1140 Z" fill="#f46055" opacity=".4" filter="url(#mpfh-b3)"/>
                        <path d="M 520 1300 C 536 1320 552 1332 570 1336" fill="none" stroke="#f46055" stroke-width="10" opacity=".4" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <path d="M507.1 1159q-2.2 -4.5 -7 -5.4M578.6 1116.3q7.1 2.1 14.4 1M726.1 1319q1.5 -4.6 -1.3 -8.7M656.9 1295.2q-1.2 -6.4 -3.7 -12.4M442.3 1331.7q-4.6 -3.3 -9.6 -6.1M427.8 1076.3q-1.1 -5.6 -4.7 -10.1M522 1064.1q-2.9 3.6 -4.4 8M538.2 1353.2q-5.2 -1.5 -9.6 1.7M687.5 1338q3 3.2 6.2 6.2M518.2 1239.3q3.1 -4 6.6 -7.7M714.8 1119.2q5.8 -1.7 10.2 2.3M776.2 1072.1q0.9 5.8 2.7 11.4M645.8 1093.8q-3.5 -2.7 -7.9 -2M794.1 1257.5q1.1 5.7 0.2 11.5M614.5 1084.4q4.5 3 7.8 7.2M717.4 1092.7q2.2 -6.2 5.3 -12M804.5 1065.3q-6.6 -2.4 -13.6 -1.6M521.4 1227.9q4.6 2 9.4 0.4M572.9 1191.1q5.8 -3 10.1 -7.8M507.7 1317.4q-4.7 -3.1 -10.2 -1.9M489 1182.2q-5.2 -2.1 -10.5 -3.8M706.8 1285.6q-0.5 5.4 3.6 8.9M580 1090.8q-5 5.7 -12.5 5.8M485.1 1130.1q-3.1 2.8 -7.3 3.5M599.4 1086.4q-6.1 1.1 -12.1 2.8M610.9 1317.3q-3.7 0.9 -6.2 3.9M668.9 1177.2q-0.5 -6.7 -1.4 -13.4M541.1 1228.5q-0.7 -4.6 -4.3 -7.4M541.7 1145.6q3.8 5.9 10.9 5.4M508.2 1175q5.6 3.4 11.8 1.5M779.6 1241.6q4 3 8.9 3M529 1375.2q-6.8 -1.3 -13.7 -1.8M806.5 1089.2q-5.3 -1.3 -10.4 -3.4M745.4 1365q5.4 3.6 11.8 4.5M623.4 1257.2q0.5 -5.2 1.2 -10.3M682.9 1045.9q6 -4.2 10 -10.3M498.2 1060.6q-5.1 2.5 -10.6 3.4M543.9 1384q-5.9 3.2 -12.5 2.6M628.7 1044.8q0.5 5.6 -0.5 11.1M715.5 1154.9q-1.6 -3.6 -4.1 -6.5M491.9 1384.7q1.7 -3.4 4.2 -6.3M746.9 1183.9q-2.4 6.7 -4 13.6M515 1288.8q-0.5 4.4 -4.1 6.9M450.6 1227.8q-1.9 4 -5.9 5.9M565.2 1341.4q1.4 -6.7 -3.7 -11.2M497.2 1221.6q-2.4 4.1 -2.8 8.8M743.4 1310.6q-2.1 -4.6 -1.5 -9.7M796.3 1265.5q2.1 -6.4 5 -12.5M566.4 1078.6q-3.1 2.3 -5.7 5.1M441.9 1067.2q-6.1 5.4 -4.5 13.4M536.7 1282.4q-4.3 5.3 -1.7 11.6M601.3 1093.9q4.9 -5.3 8.9 -11.3M712.9 1218.8q-0.4 3.9 -3 6.9M431.7 1144.2q5.3 3.2 8.9 8.2M706.7 1279.7q-7.1 -2.2 -14.5 -3.2M493.6 1244q2.7 2.9 2.3 6.8M718.4 1176.4q-6.2 0.4 -10.4 -4.2M740.2 1198.9q-5.9 -3.7 -12.9 -4.3M686.8 1341.7q1.9 4.4 4.1 8.6M741.9 1363.1q5 -4.8 6.4 -11.6M603.4 1330.9q4.9 2.9 5.1 8.5M610.3 1277.4q-3.2 3.9 -1.3 8.6M530.6 1398.3q1.6 -7.9 9 -11M800.5 1213.6q0.2 -4.1 -1.9 -7.7M451.1 1134.2q1.4 5.9 -1.7 11.1M474.8 1137.2q4.3 -2.9 8.4 -6.1M790 1041.7q-0.1 -3.9 2.6 -6.8M507 1163.8q2.8 3.1 1.8 7.2M628.9 1292.3q-4.8 2.5 -5.7 7.8M500.7 1257q-2.7 -4.9 -3.6 -10.5M766.2 1358.2q2 -4.5 6.7 -5.6M569.1 1139.6q3.1 3.3 7.5 2.1M778.2 1185.7q-7.6 -0.5 -14.3 3.3M492.6 1269.6q3.4 -3 6.9 -5.8" fill="none" stroke="#ff8575" stroke-width="2.8" stroke-linecap="round" opacity="0.32" filter="url(#mpfh-fzB)"/>
        <path d="M608.5 1099q2.8 4.6 4 9.8M771.5 1110.9q7 3.8 14.3 0.5M495.2 1390.6q3 5.8 9.4 7.3M733.9 1199.7q-5.7 -1.6 -9.7 2.8M743.8 1319.4q3.8 -0.6 7.7 -0.3M536.7 1166.5q-1.5 4.9 1.3 9.2M480.5 1057.1q2.8 -5.1 8.3 -7.1M519.4 1372.7q-3.8 5.4 -10.5 5.8M684.6 1259.6q3.3 4.2 8.5 3M475.5 1351q1.5 -4.1 5.3 -6.4M743 1266.5q-4.9 5.8 -12.1 8.3M642.7 1114.2q-1.8 -6.5 -8.2 -8.7M437 1121.8q-4 -4 -9.5 -5.4M467.5 1068.9q4.2 -3.8 7.3 -8.5M460 1106.1q-1.1 -4.8 -5.1 -7.8M606.6 1286.2q0 -5.4 4.6 -8.2M606.7 1055.2q-5.3 5.5 -12.8 7.4M782.1 1236.6q3.2 -6.7 9.9 -9.8M625.8 1162.9q-1.6 3.3 -4.3 5.8M698.5 1396.1q7.6 2 11.7 8.8" fill="none" stroke="#ffb2a2" stroke-width="5.5" stroke-linecap="round" opacity="0.16" filter="url(#mpfh-fzB)"/>
        <path d="M627.4 1202.7q3.9 5.6 5.3 12.2M688.9 1093.4q0.9 -4 1.7 -7.9M542.8 1199.1q3.4 2.2 6.3 5M785.9 1246.6q0.5 5.6 -3.3 9.7M619.3 1365q3.9 3.2 2.7 8.1M781.7 1076.4q5.7 1.6 9.2 6.3M668.5 1391.8q-7.5 -3.2 -14.6 0.9M548.9 1065.7q-6.2 -2.4 -7.7 -8.9M706.4 1049.2q5.4 -4.1 8.4 -10.2M510.4 1350.2q1.4 -5 2.3 -10M545.6 1334.6q2.6 7.9 -2.7 14.3M740.2 1338.5q-2 -4.7 -6.9 -6M452.3 1351.5q-3.1 5.2 -7.3 9.7M614.9 1268.6q-5.5 0 -8 4.8M524 1372.5q-1.5 3.8 -4.1 6.9M448.9 1158.2q-5.5 -6.3 -2.2 -14.1M627.3 1107.2q5.5 -2.3 8.1 -7.6M631.2 1040.6q2.6 6 -1 11.5M805.3 1282.1q0.5 -8.4 8 -12.2M460.9 1233.9q3.6 -3.4 8.5 -3.1M609 1169.2q-4.2 -3.6 -6 -8.7M584.4 1153.2q4.4 -1 7.4 2.5M454.4 1390q-4.8 6.5 -12.8 5.5M468.6 1245.9q2.8 -6.5 6.7 -12.4M465.6 1210.3q-2.1 3.8 -6.2 5.2M789.1 1243.5q-5.1 2 -9.4 5.4M747.7 1058.1q3.2 2.5 3.3 6.6M779.7 1198.3q-3.4 3.6 -7.5 6.6M674.5 1363.7q-2.7 -7.6 -10.5 -10M792.4 1161.6q-2 7 1.8 13.2M800.5 1143.6q5.1 3.2 9.3 7.6M671.4 1252.3q-7.6 1.2 -14.5 -1.9M734 1124q-3 3 -6.6 5.3M531.7 1305.7q-5.2 -4.7 -9.1 -10.5M791 1371.3q3.3 -1.8 7.1 -1.5M566.2 1209.1q4.9 1 9.9 0.3M585.2 1144.9q3.1 -6.4 3.1 -13.5M685.7 1276.5q0.3 6.4 3.5 12M535.3 1235.9q6.7 2 13.7 2.3M652.3 1176q-2.1 -6.9 -0.7 -14M805.3 1050q-2.9 3.9 -7 6.3M449.1 1152.1q-3.3 6.3 -7.7 11.9M598.8 1248.3q2.7 3.9 7.5 3.4M670.3 1044.4q0.4 -5.6 -4 -9.1M619.4 1359.8q5.4 6.2 13.5 5.4M581.3 1389.1q5.1 0.1 9.1 3.2M603.4 1130.8q-4.5 2.6 -9.8 3M601.4 1374.3q-6.1 0.4 -10.4 -3.9M795.5 1227.6q3.8 -1.7 7.2 0.8M611.5 1391.6q-6.1 2.1 -11.1 6.3M470.1 1381.2q5.2 -2.4 9.6 1.2M644.2 1164.9q-0.4 6.9 4.1 12.1M430.6 1044.7q-5.1 -3.5 -8.6 -8.6M445.7 1371.5q2.8 2.8 6 5.3M562.3 1377.5q8 -2.4 9.7 -10.6M724.3 1211.8q-4.4 1.4 -8.6 3.5M725.4 1258.6q3.4 5.8 4.3 12.6M787.1 1144.3q-2.2 -6.1 -0.4 -12.3M721.7 1085q-6.8 2 -13.7 3.4M735.4 1363.9q-4.4 1.1 -6.5 5.2M556.6 1044.5q-5.8 -2.6 -11.1 -6.2M634.7 1382.8q-1.1 -6.5 -2.2 -13M684.4 1354.5q-3 5.3 -8.8 7.2M695.8 1184.2q-2.7 -4.1 -5.4 -8.3" fill="none" stroke="#6b0709" stroke-width="2.6" stroke-linecap="round" opacity="0.3" filter="url(#mpfh-fzB)"/>
        <path d="M607.9 1207.6q5.6 -5.5 13.2 -3.5M745.1 1322.5q-6.4 3.3 -9.5 9.9M655 1171.6q-1.8 -3.8 -3.9 -7.6M645.1 1090.8q4.3 5.2 11 5.2M695.2 1053.9q1.8 -3.2 4.7 -5.6M565.8 1339.7q-1.9 -3.2 -5.1 -5M685.7 1304.9q-5.4 4.3 -5.8 11.2M500.1 1166.5q6.9 -2.8 14.2 -1.7M553.7 1270.7q-4.1 2 -8.6 2.1M639.9 1213.4q-1.3 -3.7 0.7 -7.1M800.1 1382.1q-0.2 6.7 -3 12.7M597.8 1348.5q-3.1 -6.4 -1.6 -13.4M493.6 1095.1q7.8 -0.2 12.4 6M526.7 1103.7q-3.4 -3.6 -8.2 -4.7M439.9 1207.6q2.6 -6.4 7.8 -10.9M784.8 1293.3q4.3 1.9 8.6 0" fill="none" stroke="#550405" stroke-width="5" stroke-linecap="round" opacity="0.14" filter="url(#mpfh-fzB)"/>
                    </g>
                </g>

                <!-- 左边垂下的条纹胳膊 -->
                <g>
                    <path d="M 346 812 C 334 860 330 930 338 1010 C 344 1070 358 1120 382 1146 C 406 1158 438 1146 460 1110 C 446 1060 438 980 434 900 C 432 860 426 826 422 812 Z" fill="url(#mpfh-armL)" stroke="#1a5b69" stroke-width="7" stroke-linejoin="round"/>
            
                    <g clip-path="url(#mpfh-armLClip)">
                        <path d="M 368 800 C 352 880 352 980 366 1070 C 371 1105 380 1130 390 1146" fill="none" stroke="#1e8698" stroke-width="18" stroke-linecap="round"/>
                        <path d="M 408 800 C 392 900 396 1020 410 1120" fill="none" stroke="#1e8698" stroke-width="17" stroke-linecap="round"/>
                        <path d="M 386 830 C 380 920 384 1020 394 1090" fill="none" stroke="#c8f1f4" stroke-width="7" opacity=".5" stroke-linecap="round"/>
                        <path d="M 456 990 C 458 1060 446 1110 420 1148" fill="none" stroke="#1f6576" stroke-width="16" opacity=".5" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <path d="M367.4 1052.1q7.7 -0.7 13 5M354.9 878q-3.4 -0.4 -6.5 0.9M375.8 1127.3q-5.7 1.1 -11.2 -0.8M431 947.1q4.1 -1.6 7.4 -4.5M358.7 1135.3q1.3 -5.3 -2.6 -9.1M442.9 826.4q0.7 3.8 -1.3 7.1M379.5 818.3q-2.6 -5 -7 -8.6M420.7 995.3q-3.5 0.6 -6.5 2.5M419.9 979.2q5.1 0.4 10.3 0.9M363.8 1040.8q1.1 -4.8 3.1 -9.3M357 821.1q3.9 2.2 8 4.1M337.9 863.1q1.4 -5.4 2.5 -10.9M407 978.7q-3.2 1.8 -5.4 4.7M405.8 908.2q2.5 -4.9 7.8 -6.4M423.2 897.4q-0.7 -3.4 -1.3 -6.8M355.1 929.6q-3.9 -2.8 -7.8 -5.6M384.8 1067.2q6 -2.2 11.3 1.3M359.7 892.9q-5.2 2.3 -10.6 0.4M384.3 979.8q7.4 0.5 13.3 -3.8M387.3 819.4q2.2 -6.3 2.7 -13M372.4 832.2q-2.8 -2 -6.2 -1.2M370.1 929.3q4.9 -4.4 11.1 -2.2M450.1 947.1q-4.4 -5 -11 -4.8M337.1 911.1q3.4 2.4 7.7 2.7M370 860.5q-2.3 -2.8 -5.7 -3.7M358.8 1128.2q-2 3.2 -1 6.8M355 850.4q2.5 3.1 2.5 7.1M404.7 949.9q0.4 5.6 4.2 9.6M404.9 888.2q-6.2 3.3 -12.8 0.9M394.9 947.2q-3.9 -5.7 -4.6 -12.6M449.3 1050.2q-1.3 6.9 -5.4 12.5M432.6 913.7q-1.9 5.3 -2 10.9" fill="none" stroke="#d8f8fa" stroke-width="2.6" stroke-linecap="round" opacity="0.4" filter="url(#mpfh-fzB)"/>
        <path d="M439.7 1143.1q3.6 -0.1 6.3 -2.5M407.2 1086.8q2.1 -3.2 5.9 -3.1M452.4 1019.1q6.7 -0.6 12.1 -4.7M441 1042.3q5.1 2.3 8.2 7M411.6 1014.1q-2.1 2.9 -3.8 6.1M408.1 1060q-2.4 -3.5 -1.3 -7.7M343.6 1010.5q3.6 3.5 4.4 8.6M423.1 1074q5.2 4.7 10.5 9.2M453.3 1079.9q-3.3 -2.3 -7.2 -1.5M364.2 1102q-0.7 5.1 1.6 9.7" fill="none" stroke="#c2f0f4" stroke-width="5" stroke-linecap="round" opacity="0.18" filter="url(#mpfh-fzB)"/>
        <path d="M382.8 839.6q3.7 1.2 7.1 -0.8M368.6 1101.9q3 6.3 4.1 13.2M448.1 880.5q0.2 4.1 3.3 6.8M431.6 948.8q6.7 -1.5 13.4 -0.3M396.8 1120.1q-4.5 2.8 -3.9 8.1M349.2 836q1.9 -3.2 4.9 -5.2M456.5 1121.8q-6.3 -3.3 -7.5 -10.3M382.5 868.4q-5.2 -0.2 -7.5 -4.9M373.1 1048.7q-4 2.4 -5.3 6.9M352.9 914.7q-2.6 -3.5 -1.1 -7.7M431.1 999.6q-7.2 1.7 -13.6 -1.9M333.6 1039.3q-4.9 3.9 -6.4 9.9M410.1 1090.5q-1.4 -5.3 -1.2 -10.8M356.5 998.4q-3 -1.2 -5.8 -2.8M396.8 988.4q-0.4 -3.3 -0.6 -6.7M392.8 1081.7q5.8 -2 10.8 1.6M375.1 1004.8q-2 4.6 -2.6 9.6M359.9 1056.8q0 -3.1 1.4 -5.9M340.7 859.1q-5.9 0.1 -10.7 -3.1M374 1044.2q-7.6 2.2 -8.9 10M358.9 817.5q-3.1 3.2 -2.1 7.5M349.8 900.2q0.3 -7 2.6 -13.6M425.6 990.3q-5.5 -3.8 -6.5 -10.4M425.7 1132q-6.2 1.7 -12.5 0M387.3 973.1q-1.3 3.6 -1 7.5M342.9 957q1 3.4 -0.1 6.8M439.3 906q-0.5 -5.3 4 -8.2M359.9 1027.5q-7.3 0.6 -12.9 -4.1" fill="none" stroke="#155c6e" stroke-width="2.4" stroke-linecap="round" opacity="0.28" filter="url(#mpfh-fzB)"/>
        <path d="M394.2 1099.2q2.8 3.7 7.4 3.7M390.5 1057.3q4.1 -4.4 8.7 -8.3M365.6 842.5q-4.3 2.3 -9.1 2.8M384.1 1040q5.2 5.5 4.9 13.1M404.7 812.4q4.4 -5.1 4.3 -11.8M354.6 1128.4q3.1 3 7.2 4.3M354 990.6q-4.2 -2.4 -8.7 -4M447.5 898.7q-6.1 -1.7 -11.9 -4.1" fill="none" stroke="#104f5e" stroke-width="5" stroke-linecap="round" opacity="0.14" filter="url(#mpfh-fzB)"/>
                    </g>
                </g>

                <!-- 白 T 恤躯干 + 左袖 -->
                <g>
                    <!-- 左袖（短袖鼓一圈） -->
                    <path d="M 470 694 C 440 706 400 744 372 794 C 362 808 350 820 342 832 C 380 852 420 858 448 856 L 486 702 Z" fill="url(#mpfh-sleeveL)" stroke="#8d897e" stroke-width="6" stroke-linejoin="round"/>
            
                    <path d="M 372 800 C 384 776 404 748 428 724" fill="none" stroke="#d4cfc3" stroke-width="9" opacity=".7" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <g clip-path="url(#mpfh-fzSleeveLClip)">
                        <path d="M457 766.2q4.2 -1.2 8.1 -3.1M404.7 735.5q5.4 3 11 5.6M426.8 825.8q1.4 -4.4 0.4 -8.8M476.1 844.1q4.6 -0.4 7.7 3M349.4 730.2q-3.9 -2.4 -7.6 -5.2M400.9 827q3.4 1.4 7.1 1M352 695.5q1 -6.4 5.3 -11.3M483.8 779.2q5.6 0.8 11.3 0.7M442 750.9q-3.9 1.2 -7 -1.5M456.2 821.2q4.1 0.6 6.5 4M379.3 746.4q5.6 -1.5 10 2.4M461.3 831.1q0.3 6 -4 10.3M483 854.7q-3.8 -0.8 -7.6 0.2M352.1 706.7q5.9 4.3 7.1 11.6M478.8 831.3q-2.1 -5.8 -2.1 -12M436.7 710.5q5.9 2.5 12.4 2.2M374 779.6q0.3 6.5 -4.9 10.5M439.9 717.3q1 5.9 1 11.9M406.8 743.9q4.9 4 10.6 1.2M414.9 788.6q-5.6 0.5 -9.5 4.6M436.2 828.6q-0.7 -5.9 1.6 -11.4M466.2 769.6q-6.6 2.3 -13.4 3.5M468.7 788.4q2.7 -4.3 7.8 -5.3M390.7 707.5q-6.5 2.3 -13.4 1M462.1 756.7q0 -6.1 -4.3 -10.5M429.3 727.3q4.4 3.4 9.9 3.6M382.2 771.8q-2.6 5.8 -3.8 12M431.5 762.8q-3.5 1.3 -7.2 1.1M368.9 854.6q-4.3 -4.9 -10.7 -4.8M349 712q-6.3 -1.3 -10.5 3.5" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" opacity="0.48" filter="url(#mpfh-fzB)"/>
        <path d="M384.7 817.1q6.1 2.4 12 -0.5M461.6 754.7q3.8 0.7 6.8 3M418.5 761.7q-6 -3.9 -5.1 -11M362.9 700.5q-0.5 -3.6 -2.8 -6.4M437.8 764.7q-0.1 4.7 1.4 9.2M473.7 852.2q-3.8 -1.3 -7.8 -1.7M387.7 716.3q3.5 -2.6 7.2 -4.9M361.8 815.9q-1 -3.5 -2 -7M365.4 727.7q-5.7 5.2 -13.3 3.8M468.3 729.9q-3.9 0 -7.8 -0.4" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.22" filter="url(#mpfh-fzB)"/>
        <path d="M423.4 814.9q-3.4 3.8 -8.3 5M477.1 764.9q4.5 -1.2 7.6 2.4M475.3 854q3.3 2.6 4.9 6.4M386.2 760.8q4.3 2.9 9.5 2.5M467.3 776.7q-1.1 -6.9 -3.5 -13.4M434.5 699.6q3.6 -5.9 4.1 -12.7M452.8 708.1q-3.9 -6.4 -2.6 -13.7M382.4 739.7q-6.7 2.3 -8.3 9.1M449.1 785q3.7 -3.7 8.3 -6.2M467.7 807.4q1.4 -6.1 3.4 -12M459.9 752.2q1.6 3.6 3.6 7M427.1 802.9q2.5 -3.9 6.6 -6M404.9 832.5q3.1 -5.4 -0.3 -10.6M407.3 710.5q1.4 -4.9 5 -8.4M352.5 763.5q3.5 -5 6.7 -10.2M420.4 725.2q-1.8 -5.1 -5.9 -8.7M350 714.4q-0.2 5.7 0 11.5M347.4 725.6q-3.4 5.1 -6.5 10.4M368.4 715.8q5 2 9.4 5.2M402.5 819q5 1.6 8.6 -2.2M464.8 843.3q-1.5 4.5 0.9 8.6M480.8 697.9q-4.8 5.6 -2.9 12.8M446.9 717q6.5 0.2 12.9 1.9M345.9 808q2.7 -6.2 9.4 -6.8" fill="none" stroke="#b0a897" stroke-width="2.6" stroke-linecap="round" opacity="0.22" filter="url(#mpfh-fzB)"/>
        <path d="M357.1 752.3q1.6 -5 3.3 -9.9M458 715.8q-3.8 2.7 -4.2 7.4M411.1 798.3q1 6.1 -3.4 10.6M478.5 748.9q-1.5 6.8 -2.7 13.6M427.6 811q-6.9 2 -13.8 0.3M397.6 785.4q-3.5 2.9 -5.5 7M456.8 857.3q4.1 -3.6 6.1 -8.7M356.1 727.6q-1 -6.6 0.8 -13" fill="none" stroke="#a19989" stroke-width="5" stroke-linecap="round" opacity="0.12" filter="url(#mpfh-fzB)"/>
                    </g>
                    <!-- 躯干 -->
                    <path d="M 468 694 C 520 676 600 666 690 668 C 740 670 780 676 808 690 C 832 716 842 762 848 810 C 852 850 850 884 838 902 C 800 912 700 920 640 930 C 560 945 480 990 440 1030 C 448 1050 470 1062 500 1066 C 560 1072 620 1062 680 1050 C 720 1040 760 1010 800 990 C 800 1010 790 1040 770 1060 C 760 1075 740 1085 720 1090 L 470 1085 C 440 1070 425 1040 425 1000 C 420 960 430 900 440 860 C 430 830 436 780 450 740 C 456 718 462 700 470 706 Z" fill="url(#mpfh-shirt)" stroke="#8d897e" stroke-width="6" stroke-linejoin="round"/>
            
                    <g clip-path="url(#mpfh-shirtClip)">
                        <!-- 领口下沿的窄暗影 -->
                        <path d="M 476 692 C 540 712 640 718 720 710 C 760 704 790 698 806 702" fill="none" stroke="#b7b2a5" stroke-width="22" opacity=".55" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                        <!-- 左侧身软阴影（贴着左边身体轮廓往下） -->
                        <path d="M 468 716 C 448 790 440 880 446 980" fill="none" stroke="#cdc7ba" stroke-width="34" opacity=".55" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                        <!-- 右侧袖缝旁的竖向褶皱 -->
                        <path d="M 802 700 C 790 760 786 830 796 900" fill="none" stroke="#b6b0a2" stroke-width="24" opacity=".55" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                        <path d="M 812 760 C 802 800 800 840 808 872" fill="none" stroke="#ffffff" stroke-width="10" opacity=".8" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <!-- 肚子鼓起来的球面大高光 -->
                        <ellipse cx="640" cy="822" rx="146" ry="104" fill="#ffffff" opacity=".9" filter="url(#mpfh-b2)"/>
                        <!-- 左胸腋下两道软褶 -->
                        <path d="M 470 820 C 500 840 536 852 574 852" fill="none" stroke="#d2ccbf" stroke-width="14" opacity=".55" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <path d="M 466 890 C 498 902 534 906 566 902" fill="none" stroke="#d6d0c4" stroke-width="12" opacity=".45" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <!-- 肚子下沿的大折痕：从左侧肋下斜扫到右侧袖口（鼓肚子压住下面衣摆） -->
                        <path d="M 466 966 C 540 958 630 936 712 910 C 752 896 788 884 802 862" fill="none" stroke="#c9c3b5" stroke-width="30" opacity=".6" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                        <path d="M 466 964 C 540 956 630 934 712 908 C 752 894 788 882 802 860" fill="none" stroke="#9c9688" stroke-width="10" opacity=".58" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                        <!-- 折痕下沿的投影 -->
                        <path d="M 486 990 C 556 982 636 960 706 936" fill="none" stroke="#b8b2a4" stroke-width="20" opacity=".45" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                        <!-- 右下角袖缝聚拢的小褶 -->
                        <path d="M 760 880 C 778 890 792 902 800 918" fill="none" stroke="#c2bcae" stroke-width="10" opacity=".6" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <path d="M 744 902 C 766 910 782 920 792 932" fill="none" stroke="#d0cabd" stroke-width="10" opacity=".55" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <path d="M704.4 708.4q1.5 -5.5 4.8 -10.3M742.7 955.6q-3.8 -0.5 -7.6 -0.3M761.2 1053.7q4.6 -3.1 9.5 -5.7M515.8 756.1q-3 3.3 -7.3 4.7M744.9 907.5q0.9 -6.5 5.7 -11M485 820.2q2.2 -3.2 3.7 -6.9M820.3 743.5q2.1 5.4 -0.5 10.5M829.8 992.4q0.7 4 3.9 6.4M729.5 809.2q3.8 0.1 7.4 1.4M830.5 891.2q1.5 4.2 4.3 7.8M555.3 814.9q5.6 -1.8 11.5 -1.8M470.1 860.6q2.8 6.7 3.4 13.9M716.5 997.7q1.8 6.8 8.7 8.2M455.5 716.3q-1.5 6.3 -3.9 12.4M676.3 871.3q3.9 -0.1 7.6 -1.3M454.9 702.6q-0.4 7.1 -5.1 12.4M691.7 826q6.8 -0.3 13.5 0.2M468.3 766.8q-3.1 5 -0.3 10.2M666.4 736.2q2.5 5.5 1.3 11.3M833.5 884q-0.7 -4.3 -3.5 -7.6M752.3 848.1q5.5 -2.1 10.8 -4.6M441.3 696.9q1.1 -7.1 6.2 -12.1M587.6 1019.8q-4.8 3.9 -6.3 10M615.7 887.9q-5.1 3 -5.9 8.9M566.2 1085.8q3.9 -2.4 8.5 -2.1M579.8 860.9q-4.5 1.7 -9.1 0.7M546.7 674.6q1.8 6 3.3 12.2M545.9 965.6q-1.2 -4 -2.6 -7.9M740.8 1037.4q4.2 -3.3 9.2 -5.5M748.5 690.7q-4.2 3.8 -5.4 9.3M752 974.7q-4.6 -1 -8.6 1.6M821.3 950.5q-4.7 5.7 -11.6 8.2M765.3 778.6q2.2 -2.9 5.6 -4.6M595 734.4q3 -2.2 5.3 -5.1M475.4 927.7q2.9 -5.8 6.3 -11.4M761.7 939.2q-4.4 -1.8 -7.4 -5.6M474.2 1034q5.9 0.6 11.5 2.4M555.3 827.2q-1.9 -5.7 -6.2 -9.9M485.9 1007q3.7 1.5 7.4 0.3M665.2 961.5q3.4 3.2 1.9 7.7M650.3 848.9q-0.5 4.4 -1.3 8.7M620.2 666.4q-3.8 6.3 -9.1 11.4M556.1 671.9q-7.8 1.2 -14.4 -3M771.5 678.6q3.3 -6.1 4.8 -12.9M818.7 727.7q6.7 2.7 12.3 -1.9M722.6 796.4q-0.1 5.8 4 10M483.4 1080.2q-2.1 -5.7 -0.3 -11.5M525 734.8q4.5 -1.8 9.2 -2.7M757.7 770.7q3.8 -3 4.3 -7.8M581.5 906.8q-4.2 3.1 -6.9 7.5M697 706.3q-5.8 1.1 -11.3 -1.1M733.9 893.9q-5.9 -0.6 -8.9 -5.8M441.5 894.2q7.6 0.7 14.6 -2M782.6 1019.5q4.3 -0.8 6.3 -4.6M550.6 810.9q0.7 7.6 -2.4 14.6M613.2 1071.6q-2.9 -3.3 -3.5 -7.6M677.5 749q-5.9 4.7 -6.3 12.2M455.2 1009.4q-2.8 -4.6 -4.5 -9.8M555.1 807.5q-2.8 5.3 -4.9 11M539 748.3q-5.8 4.2 -12.5 1.7M766.5 683q3.1 -5.5 9.2 -6.8M840.3 715.4q-3.6 -0.6 -7.2 -1M612.9 666.7q4.9 -3.2 4.4 -9.1M503.4 980.3q-5.8 2.2 -10.6 -1.6M644.7 717.9q-3.2 -5.7 -2.8 -12.2M618.9 999.2q2.9 4.6 7.1 8.1M830.5 1007q-3.1 -8.1 -11.8 -8.8M445.8 915.9q4.9 -1.5 10 -1.8M650.3 1014q2 5.8 8 7.2M541.7 961.2q-2.9 7.2 0.3 14.2M547.6 970.9q-2.1 -5.4 -2.3 -11.1M802.6 753.2q-3.2 -3.2 -6.7 -5.9M692.8 826q-3.2 4.4 -8.4 6.2M591.8 768.3q5 2.2 8.7 6.3M582.6 1023.4q-3.6 3.5 -7.4 6.8M465.9 1019.8q1.1 -6.8 6.7 -10.8M841.5 1020.7q2.4 -6.2 8.6 -8.7M824.8 932.1q0.6 -6.4 0 -12.7M532.6 790q1.3 7.1 -3.5 12.5M707.6 723.6q0.8 -6.9 4.2 -13M785.5 744.4q2.1 7.1 -3.3 12.1M545.3 1052.6q-4.4 1.6 -8.3 -1M783.3 811.4q5.8 6.2 14.1 4.3M732.5 841.3q4.7 -4.9 11.3 -5.9M554.6 1091.8q-5.2 3.9 -10.8 7M580 1058q-3 4.4 -7 7.7M598.2 854.4q-5.3 2 -10.5 0M514.2 1077.1q3.5 1.8 5.4 5.3M673.5 1051.4q4.4 -2.3 8.6 0.3M491.9 863.6q-5.5 -3.6 -9.2 -9.2M515.6 719.4q-4.4 1.6 -8.9 0.2M679.6 1051.8q3.7 -0.1 7.3 1M510.8 901.8q-4.9 2.3 -8.4 6.3M510.3 847.2q-0.9 3.9 -0.4 7.8M754.9 711.5q-6.2 3.6 -6 10.8M472.9 958.5q7.8 0.7 12.4 7M469.2 769.3q-0.2 4.2 -3.8 6.3M841.2 1001.3q-1.5 6 -5.8 10.4M488.9 960.4q-2.7 7 -4.4 14.2M493.4 837.6q5.2 3.5 11.1 5.7M692.8 730.4q2.8 -7.6 10.4 -10.4M827.2 1014q-1.9 -3.6 -6 -3.7M550.2 797.8q4.1 6.1 3.1 13.4M520.5 709.3q4.2 -0.7 5.5 -4.8M485.7 914.7q-7.5 1.7 -13.9 -2.6M802.4 763.6q-1.3 3.6 -1.9 7.4M484.1 984.9q-5.4 -4.8 -5.7 -12M533.1 789.1q-3.9 -6.1 -7.3 -12.4M463.8 759.2q0.6 -7.3 6.1 -12.1M472.3 1004.8q2.1 -4.9 2.2 -10.2M609.7 929.8q0.5 -5.1 4.5 -8.5M812.8 852q3.8 2.1 7.7 3.8M656.5 791.6q-4.2 1.3 -6.2 5.3M631.7 967.8q-0.5 4.6 1.3 8.9M448.5 809.2q-5.6 -0.5 -11.1 0.4M788.7 932.6q3.5 -3.4 2.4 -8.2M817.9 770.5q-3.1 3.7 -2.9 8.5M506.7 816.2q1.4 5.2 1.4 10.6M780.1 850.5q-4.2 -6.1 -2.5 -13.2M671.3 824.6q-3.5 -3.4 -7.7 -6M478.2 671.7q1.5 3.5 3.4 6.7M812.5 729.3q4.6 3 9.4 0.3M668.5 711.6q-4 3.4 -9.2 4M742.8 917.3q3 -2.5 4.7 -5.9M526.9 1054q3.5 -5.9 10.1 -7.8M428 987.1q4.5 -5.7 3 -12.9M662.1 1039.4q-4.4 3.7 -3.2 9.2M495.4 858.3q3.7 1.1 6.8 3.4M523.6 864.5q-1.8 7.3 0.8 14.4M474.1 915.5q-1.6 7.5 -8.1 11.5" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" opacity="0.48" filter="url(#mpfh-fzB)"/>
        <path d="M539.4 684.6q-2.8 3.2 -6.7 4.9M808.5 1041.1q5.2 -5.8 5.8 -13.5M588.3 671.4q-5.4 -0.2 -9.9 2.9M818.4 789.2q-3.1 5.3 -0.2 10.8M617.9 1023.6q-5.1 5 -3.6 12M501.3 1003.8q3.9 -3.3 8.9 -4.5M520.2 1005.1q4.5 2 8.2 5.1M549.5 1079.8q1 -6.5 4.5 -12M757.1 967.8q1.4 -6.7 -3.5 -11.6M689.7 1047q-6.1 -1.9 -12.3 -2.8M505.4 974.6q-4.7 -0.5 -7.9 -3.9M762.9 1032.2q2.8 -5.8 0.8 -11.9M768.9 772.2q4.6 -2.6 5.5 -7.8M477.1 871.3q1.2 -3.6 4 -6.3M700.1 697.2q6.8 -1.2 13.7 -0.9M602.6 798q5 1.7 6.5 6.7M426 1058.3q-7.6 3.6 -9 11.9M482.9 748q-1.8 -7.1 -8.9 -8.6M480.8 1055q-0.7 -6.3 0.5 -12.4M828.9 1038.5q-2.6 6.9 -0.8 14.1M445.6 822.8q3.3 -4.7 9 -4.9M445.7 708q2 -6.7 0.4 -13.4M849.7 992.4q-4.2 -5.7 -8.5 -11.3M701.4 796.1q-6.4 0.9 -8.6 7M647.5 945.9q4.7 -4.4 10.9 -2.4M842.4 963.1q4 -4.8 10.1 -6.3M745.2 927.3q-6.9 -3 -13.1 1.4M829.6 792.6q3.9 -4.3 8.8 -7.6M468.2 1054.5q-3.9 0.8 -7.6 2.4M433.8 977.8q2.3 -7.4 -1.4 -14.3M614.1 782.7q-3.3 -7.2 -10.9 -9.2M592.6 968.8q4.4 -0.1 8.1 -2.4M564.7 747.7q1.5 -4.9 5.5 -8.2M559.2 838.1q3.4 -1.6 6.2 -4.2M480.5 1061.7q-0.2 6.1 4.9 9.4M440.5 941q-4.9 1.3 -9.3 -1M508.5 898.7q1.8 7.4 -3.4 12.9M785.4 922.7q-2.2 5.2 -5.7 9.5M497.8 987.2q-1.4 -3.2 -2.7 -6.5M786.3 979.3q-0.2 4.7 -3.5 8.2M459.3 806.5q1.4 -3.5 4.3 -6M432 979.8q1.9 4.5 3.7 9M452.1 898.7q4.1 -2.9 8.1 -5.9M733 679.3q6.5 1.1 13 0.2" fill="none" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round" opacity="0.24" filter="url(#mpfh-fzB)"/>
        <path d="M552.6 886.7q-3.9 -3 -5.8 -7.4M814.7 1002.5q-6 -0.9 -11.8 -2.7M572.9 803.7q-6.4 -3.9 -13.6 -2.4M601.2 961.3q3.6 2.1 7.4 3.9M523.2 1062.9q-1.4 5.5 -6.4 8.1M845.2 927.6q1.4 4.1 1.2 8.5M738.8 826.7q3.5 -4.3 6.8 -8.8M634.9 779.3q0.2 5.7 -3.1 10.5M809.6 997.2q-3.2 3.8 -7 7M537.7 737.8q-1.5 5.3 -5.3 9.4M641.9 697.5q-4.4 3.7 -10.1 5.1M744.7 848.9q4.9 3.2 8.7 7.4M424.8 885.1q-4.6 -2.6 -9.6 -0.7M700.2 1071.5q0 5.2 2.1 10.1M435.2 733.6q0.5 -4.1 3.2 -7.1M546.3 861.3q-6.2 1 -8.9 6.7M432.8 949.4q2.4 4 2.2 8.7M493.1 876q4.9 1.1 8.9 -2M842.6 845.2q4.3 -1.8 8 -4.6M706 807.2q-4.2 0.7 -8.5 0.8M817.1 809.5q5.6 -3.5 5.1 -10.1M676.5 1031.1q0.1 -7 1.8 -13.8M552.6 699.2q5.3 1.6 9.8 4.6M559.3 780.2q-5.3 -0.8 -9.2 -4.6M556.9 1016.2q-1.7 3.3 -3.4 6.5M836.9 982.2q-1.2 6.3 -7.5 8M599.5 762.5q-6 0.2 -10.4 4.4M476.3 833.3q4.3 0 8.5 -1.3M524.7 886.4q-3.3 -2.4 -3.4 -6.5M566.9 755.3q0.8 8.4 -5.9 13.4M706.9 831.8q8.4 0.9 12.2 8.5M675.2 1004.5q-3.6 -3.6 -4.5 -8.7M532.1 768.2q-5.9 -4.1 -12.7 -6.6M489.1 925.4q-5.6 5.1 -8.5 12.2M538.2 725.1q-4.6 1.4 -6.8 5.6M442.3 910.6q0.2 3.5 0.2 7.1M526.1 888.3q-4.5 -1.9 -8.7 0.6M839.5 968.3q3.6 5.4 10.1 5.4M520.8 773.6q1.7 -4.9 -1.8 -8.8M798.3 995.4q-5.9 2 -11.7 -0.4M801 731.7q-2.6 3.1 -3.7 7M579.5 859q2.6 -5.2 0.5 -10.6M738.3 894q2.1 3.3 3.1 7.1M585 712q-2.4 -7 -6.6 -13.1M659.1 828.5q-1.2 4.3 -3.9 7.8M756.2 1026.1q2.5 -2.9 5 -5.9M652.1 932.1q5.4 1.9 11.2 2.4M690.9 953.2q3.1 -6.9 0.7 -14M672.8 752.6q-4.4 3.6 -9.9 4.7M480.9 865.4q4.7 0.2 7.4 4M496.5 959q0.8 3.5 0.6 7.1M712.4 996.8q2.9 8 11.3 9.1M626.1 782.8q-2.4 -5.6 -0.4 -11.3M684.1 1022.3q3.2 -4.2 7.6 -6.9M738 749.7q0.6 5.4 0.5 10.9M728.8 932.4q3.9 -0.5 6.9 -3.1M669.8 855.5q-0.9 7.1 -0.7 14.3M632.2 690.5q4.7 3.6 7.3 9M477 879.9q3.4 2.3 5.5 5.9M737.4 979.2q-0.8 4.3 0.4 8.6M605.9 874.2q0.9 -8.7 9 -11.9M431.9 976.2q-3.4 6 -9.2 9.8M618 961.7q6.4 -3.5 9.8 -9.9M768 1038.6q-2.3 3.7 -0.5 7.8M510.2 791.5q-3.1 -2.7 -6.1 -5.5M829.8 1023.9q-5.8 -6.6 -2.3 -14.6M596.2 805.1q-7.4 0.8 -13.1 5.7M770.4 682.4q-1.4 4.8 -6.1 6.5M472.6 742.7q3.3 -4.4 8.5 -6M514.5 725.1q-6.8 3.4 -13.6 -0.2M736.5 873.4q4.5 1.1 7.8 -2M694.2 1008q-3.3 5.2 -4.4 11.2M736.2 1016.1q-3.1 5 -9 6.2M648.9 1072.4q3.7 5.1 8.2 9.4M772.5 696.2q-0.3 -5.3 -1.6 -10.4M640.6 923.2q-6.8 -1.7 -11.4 3.7M670 1025q2.3 -3.8 6.1 -6.2M637.6 794.4q3.8 -5.8 10 -9M482.4 1012.7q5.6 2 11.4 1.5M601 758.5q6.6 2.1 13.1 4.4M840.2 787q-2.4 -2.9 -3.5 -6.5M732.9 970.9q-8.2 0.6 -12.7 7.5M461.4 996.6q-3.2 -5.9 -2.9 -12.6M686.9 755.7q3.6 -3.1 8.1 -1.6M694.9 826.2q0.6 4.9 5 7.1M727.5 712.5q0.7 8.4 8.4 11.7M500.7 927.4q-1.7 5.2 2.2 9.1M645.6 708.3q-6.1 -0.2 -11.4 2.8M766.3 1089.7q-2 -7.2 -3.2 -14.6M573.7 881q8.1 -2 14.3 3.5M840 1050.5q2.3 4.5 0.6 9.2M684.4 1055q-2.3 3 -6 3.7M484.2 777.7q1.8 -7 8.9 -8.6M560.3 802.6q-6.9 0.9 -13.4 -1.4M624.7 862.7q-3.9 6.2 -9.7 10.5M563.5 884.2q-5.1 1.1 -10.3 0.9M717.6 904.9q-6.6 3.2 -13.2 0M522.7 978.1q1.4 7 4.3 13.6M433.8 979.6q-4.4 0.1 -8.6 1.2M680.2 980.5q-7.8 -1.1 -13.2 4.5" fill="none" stroke="#b0a897" stroke-width="2.6" stroke-linecap="round" opacity="0.24" filter="url(#mpfh-fzB)"/>
        <path d="M710 1070.5q5.1 1.6 10.2 3.1M557.7 677.8q-1.4 4.8 2 8.5M653.4 1019.3q-1.5 4.1 -4.7 7M839.2 683.2q1.3 5.9 5.7 10M465.8 665.1q-6.5 1.7 -12.7 -1.1M683.5 693.5q-5.2 -2.3 -10.7 -3.2M607.6 995.6q-5 -2.3 -4.9 -7.8M670.9 870.2q-5.7 -4 -10.6 -9M601 724.5q-5.6 0.2 -11 -1.1M709.6 850.6q-7.1 -2.2 -13.4 -6.3M643.2 868.5q3.1 -6.1 -0.3 -12.1M577.6 880.7q4.2 -0.9 5.3 -5M614.9 900.4q5.3 0.4 9.6 -2.8M494 876.8q0.2 5.7 -3 10.5M473.9 1007.9q0.7 5.2 -1.9 9.8M597.1 672q0.9 7.5 -4.9 12.2M650.2 799.9q-5.8 -1.7 -10 2.6M425.1 719.1q2.4 -6.8 5.1 -13.5M541.7 830.5q4.8 -5.6 8.8 -11.9M662.7 855.6q-0.1 -5.6 -3.6 -10M599.9 761.9q1.7 -6.2 4.7 -11.9M809.7 1006.7q2.5 3 2.3 6.9M668.2 819.6q6.2 0.9 11.2 -3M822.7 727.7q-4.7 1.6 -8.4 5M816.8 937.1q6.7 2.4 13.7 3.8M765.8 939.4q6 -1.6 11.7 1.1M726.2 802.9q-6.9 -2.8 -7.9 -10.2M848.2 689.8q6.5 2 9.6 8M625.4 815.9q-6.1 2.4 -10.6 7.2M463.3 795.8q-3.6 -5.8 -2.5 -12.6" fill="none" stroke="#a19989" stroke-width="5" stroke-linecap="round" opacity="0.12" filter="url(#mpfh-fzB)"/>
                    </g>
                </g>

                <!-- 右手叉腰/插兜（弯过来的条纹胳膊）——先画胳膊，袖子再压上去 -->
                <g>
                    <path d="M 800 896 C 786 930 752 946 712 954 C 676 962 644 978 628 1006 C 620 1034 636 1056 676 1066 C 730 1078 800 1074 850 1062 C 898 1048 930 1012 940 962 C 944 930 942 906 936 892 C 900 904 840 904 800 896 Z" fill="url(#mpfh-limbR)" stroke="#1a5b69" stroke-width="7" stroke-linejoin="round"/>
            
                    <g clip-path="url(#mpfh-armRClip)">
                        <!-- 袖子在胳膊上压出的投影 -->
                        <path d="M 790 936 C 834 926 906 918 944 936 L 944 892 L 790 892 Z" fill="#124a5a" opacity=".62" filter="url(#mpfh-b1)"/>
                        <!-- 胳膊上沿受光高光 -->
                        <path d="M 804 908 C 768 934 712 950 664 972 C 644 982 632 998 630 1014" fill="none" stroke="#defafc" stroke-width="12" opacity=".65" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <path d="M 856 890 C 826 916 790 934 744 950 C 700 964 660 984 640 1016" fill="none" stroke="#1c879a" stroke-width="18" stroke-linecap="round"/>
                        <path d="M 918 890 C 918 940 906 986 866 1020 C 826 1052 760 1062 700 1056" fill="none" stroke="#1c879a" stroke-width="18" stroke-linecap="round"/>
                        <path d="M 884 916 C 860 944 820 966 770 984" fill="none" stroke="#d4f5f7" stroke-width="8" opacity=".55" stroke-linecap="round"/>
                        <!-- 胳膊下沿背光 + 贴在短裤上的投影 -->
                        <path d="M 916 1002 C 872 1046 804 1060 726 1058" fill="none" stroke="#15566a" stroke-width="18" opacity=".62" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                        <path d="M884.7 1009.4q-3.4 -0.2 -6.5 1.3M715.6 1012.9q5.3 3.7 7.8 9.5M793.1 938.3q1.6 -5.1 3.4 -10M924.2 927.3q1.2 4.5 -1.5 8.3M723.4 950.9q4.2 1.4 7.5 4.5M939.3 1051q0.4 6.1 0.4 12.2M639.9 1038.7q-6.5 4.1 -6.6 11.8M824.7 983.4q3.6 -4.4 7.1 -8.9M764.6 910.3q-3.5 -3.8 -8.7 -3.6M635.7 947.9q4.4 -3.6 8.9 -7.1M727.4 961.7q0 -6.4 -1.5 -12.6M764.8 943.3q-5.6 2.7 -8 8.5M862.1 922q-4.9 1.5 -6.6 6.3M902.6 1075.3q0.6 -7.1 -3.5 -12.9M693.7 975.2q-3.3 -5.9 -2.7 -12.5M848.9 901.5q-0.2 4.3 -3.9 6.5M856 1012.6q5.8 -0.1 11.1 -2.5M730 1061.2q3.3 -5.6 0.6 -11.5M667.9 1055q2.9 -2.3 3.3 -6M727.2 1073.3q5.2 -2.6 10.9 -2.2M766.1 1046.6q4.6 -2 9.5 -2.8M819 925.8q4 5.5 8.8 10.4M792.5 1041.9q4.9 -5.2 12.1 -5.9M693.7 1008q4.4 -2.4 8.7 0.1M761.9 938.1q-3.3 4.8 -8.4 7.6M636.4 958.9q3.5 6.2 -0.2 12.3M875 1056.1q3.9 -2.9 5.2 -7.7M677.3 902.4q3.1 -3.1 7.4 -4.1M733.1 892.1q-4.3 -2.8 -9.4 -2M835.2 1027.8q2.2 3.8 6.6 4.2M660.7 975.5q-1.4 6.1 1.4 11.7M873.7 1047.5q5.6 -5.6 3.7 -13.2M853.7 971.3q1.4 -4.1 5.6 -5.5M653.6 928.6q-2.5 -2.1 -5.7 -2M749.4 1024.4q3.8 -5.3 8.5 -9.7M693 914.1q-3.5 -6 -0.2 -12M745.8 1001.5q-0.5 -5.3 -3.7 -9.6M683.6 1030.4q6.4 0.3 9.6 5.8M824.9 1020.8q0.4 -5.7 4.8 -9.4M732 919.7q-0.2 4.6 -1.9 8.9M901.8 1062q3.4 6 10.4 6M645.9 956.3q3 -6.8 10.4 -8.3M832.3 936.5q-4.4 -0.7 -7.8 2.1M821.4 964.7q3.6 2.4 5.4 6.2M856.1 996.8q-1.9 3.8 -0.3 7.8M654.9 913.1q-0.5 -5.3 -4.6 -8.7M763 1021.9q-1.6 6.7 -3.6 13.3M882.7 1024.1q-2.6 -3.3 -6.7 -3.1M832.9 947.9q-0.7 -5.2 -5.2 -7.8M744 958.7q-7.3 -1.5 -12.5 3.8M884.6 1050.6q-3.2 1.2 -6.2 -0.4M889 954.5q-7 1 -11.6 -4.5" fill="none" stroke="#d8f8fa" stroke-width="2.6" stroke-linecap="round" opacity="0.4" filter="url(#mpfh-fzB)"/>
        <path d="M835 943.4q-4.7 3.8 -3.8 9.8M846.6 1036.9q4.6 0.4 9.1 1.2M637.1 951.7q-0.4 -3.8 -3.8 -5.5M680.6 945.9q-1.5 5.1 -6.7 6M759.6 985q-6.6 3.1 -8.6 10M819.5 1013.8q5.8 -0.6 9.2 -5.3M723.3 1070.3q-3.7 2.2 -4.1 6.6M680.5 1030.5q-1.3 -7.1 3.5 -12.5M831.2 1027.8q5 -0.8 6.8 -5.5M622.3 977.4q-5.7 -0.3 -9.4 4.1M742.8 1068.5q-5.1 -0.6 -8.2 -4.7M914.8 1009.7q1.7 -5.8 -2.6 -10M719 1075.4q1.5 -5.8 -0.9 -11.3M895.2 995.8q7.7 2.2 13.6 -3.2M712.6 1072.2q-2.6 5.9 0.7 11.5M652.3 897q4.2 4 5.1 9.7" fill="none" stroke="#c2f0f4" stroke-width="5" stroke-linecap="round" opacity="0.18" filter="url(#mpfh-fzB)"/>
        <path d="M688.1 955.5q0.8 -4.1 0.3 -8.3M778.8 948.1q2.6 -2 3.9 -5M646.3 903q-6 -0.7 -11 2.6M832.2 987.7q3.6 -4.1 5.6 -9.3M907 949.2q-5.3 2.4 -10.3 5.4M937 1053.7q5.2 1.3 8.9 -2.6M704.3 950q-1.9 -2.8 -3.4 -5.9M807.9 1030.6q3.2 -5.4 7.8 -9.6M631.5 992.6q1.9 6.3 5.4 11.9M761.5 899.7q-6.3 -4.4 -13.2 -1M937.8 971.3q4.3 7 12.4 6.3M825.8 986.1q-3.3 6 -1.1 12.5M663.4 896.2q-3.2 -3.6 -2.5 -8.4M638.7 1071.4q-5.1 5.9 -3.3 13.4M760.8 1055q-2.7 2.9 -6.8 3.1M826.7 988.9q-0.1 6.8 2.3 13.1M741.1 963.7q6.6 -0.7 10.2 -6.4M686.6 1026q-6.1 -3.6 -6.7 -10.6M825.4 1021q-3.5 -4.5 -1.3 -9.7M648 1074.3q0.5 6.8 -0.7 13.6M809.4 974.3q3.2 -6.4 -0.4 -12.5M842.2 915.8q-2.2 -6 -4.5 -12M748.2 930.9q3.1 -0.8 6.2 -1.3M706.6 1068.5q-0.1 -4.4 -3 -7.7M667.8 938.4q-1.2 -6.4 -6.7 -10M783.9 1063.6q-1.6 -3.3 -5.1 -4.3M834.2 1072.8q-4.8 -0.2 -8.3 -3.4M788.9 925q-5.6 -0.1 -9.7 3.8M700.3 1022.2q0.9 7.4 -4.1 12.8M873 950.8q4.2 -2.6 8.7 -0.5M877.2 973.2q2.3 -2.3 5.1 -4M818.3 1071.3q-3.5 2.2 -7.7 2.2M871.7 1037.1q0.6 -5.6 5.6 -8.2M898.7 987.6q1.4 -3 4.1 -4.9M793.8 984.8q4.4 -4.5 2.6 -10.6M717.4 1014.4q-4.1 5.3 -1.7 11.6M666.7 955.3q-4.1 4.8 -8.5 9.2M667.9 1016.9q-4.3 -6.2 -11.8 -6.9M651.9 907.9q-3.3 2.2 -4.9 5.8M779.7 1034.7q5.7 -3.4 12.3 -2.3M668.5 995.8q-2.1 2.1 -4.2 4.4M888.8 1045.2q3.4 -5.7 10.1 -5.9M622.4 904.1q2.8 -4.2 7.9 -4M796.8 950.1q2 5.7 0.3 11.4" fill="none" stroke="#155c6e" stroke-width="2.4" stroke-linecap="round" opacity="0.28" filter="url(#mpfh-fzB)"/>
        <path d="M917.6 893.6q-3.4 3.4 -2.7 8.1M876.2 977.2q5.8 2.8 11.3 6.1M753.2 937.3q-4.1 1 -7.8 -1M934.8 903.8q-0.1 5 3 8.8M896.3 953.7q1.8 6.3 4.6 12.2M664 1018q-6.5 4.1 -13.6 0.9M911.1 932.6q-1.3 5.7 -4.1 10.9M670.6 931.6q4.3 3.6 5.1 9.2M824 956.7q4.8 1.7 6.7 6.4M772.5 1052.4q2.2 -4.3 1.5 -9.1M716.5 991.5q-0.2 -5.1 0.8 -10M867.6 972q-6.8 -2.2 -13 1.2M851.7 1049.8q1.6 3.5 3.7 6.8M719 934.1q3.3 5.5 9.7 5.1" fill="none" stroke="#104f5e" stroke-width="5" stroke-linecap="round" opacity="0.14" filter="url(#mpfh-fzB)"/>
                    </g>
                </g>

                <!-- 右袖（大鼓袖，压在胳膊外面） -->
                <g>
                    <path d="M 800 672 C 840 676 874 702 896 744 C 916 784 930 844 936 890 C 930 906 890 912 838 902 C 800 892 776 862 770 820 C 762 760 776 700 800 678 Z" fill="url(#mpfh-sleeveR)" stroke="#8d897e" stroke-width="6" stroke-linejoin="round"/>
            
                    <path d="M 812 706 C 800 760 796 820 806 880" fill="none" stroke="#c9c4b8" stroke-width="14" opacity=".6" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                    <path d="M 840 700 C 864 736 884 800 894 856" fill="none" stroke="#ffffff" stroke-width="14" opacity=".7" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <!-- 袖口下沿厚度 + 压在胳膊上的影子 -->
                    <path d="M 838 896 C 870 906 906 902 932 890" fill="none" stroke="#a9a497" stroke-width="10" opacity=".7" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <path d="M 826 914 C 864 922 902 918 930 904" fill="none" stroke="#0f4454" stroke-width="14" opacity=".45" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <g clip-path="url(#mpfh-fzSleeveRClip)">
                        <path d="M908.8 803.4q3 6.1 7.9 10.8M842.8 902.7q-0.9 -4.6 2.4 -8M833.5 725.2q5.1 3.1 6.6 8.9M929.9 784.6q1.6 5.4 4.8 10M829.1 868q-2.4 6.9 -8.4 11.1M839.2 806.4q-4.5 2.2 -5.4 7.1M808.6 887.9q-5 0.2 -9.2 3M809.1 890.5q3.3 7.4 11.5 7.6M882.1 765.3q-5.8 3.6 -7 10.3M905.4 847.7q-6.9 1 -13.9 1.7M834.6 722.6q0.5 3.6 1.8 6.9M925.6 829.1q5.4 0.4 8.2 -4.2M865.3 739.5q-0.8 4.4 -4.4 7.1M911.6 808.8q-2.9 6.3 -1.9 13.2M917.3 772.3q4.8 1.3 9.4 -0.5M823.4 852.4q3.4 1.9 7.3 1.8M914.8 781.4q2.9 -2.1 6 -3.6M831.7 738.4q-6.2 4.3 -13.4 2.1M899.6 787.5q1.2 7.2 6.8 11.8M882.6 838.5q-1.6 -3.7 -5.5 -4.9M819.4 816.9q-0.3 -5.5 -3.4 -9.9M913 869.5q7.4 -2.6 8.5 -10.3M916.7 865.1q-5.5 4.2 -5.1 11.1M894 763.7q-7.6 -0.2 -11.1 6.5M908 803.2q4.7 4.5 10 8.2M834.9 883.2q-3.7 0.1 -7.3 0.7M913.6 726.2q-5.1 -2.6 -8.5 -7.2M890.8 801.5q4.6 -0.3 9.3 0.4M782 862.2q4.1 -0.2 8.1 -1.4M772.6 901.5q0.7 -7.7 -5.2 -12.8M888.7 672.2q4.7 2.6 6.5 7.6M813.8 751.9q-2.7 -3.5 -2.7 -7.9M934.7 788.5q3.5 1.8 4.7 5.5M869.4 870.4q4.4 -4.3 10.2 -2.3M914.3 694.7q4.8 -3.8 4 -9.9M921.4 702.9q0 -5.5 2.8 -10.1M912.5 778.2q-4.1 1.3 -8.2 0.3M893.1 708.2q-2.7 5.5 -6.1 10.6M860.4 845.8q1.5 -6.1 6.1 -10.4M890.5 677.7q2.4 2.8 4.2 6M923.2 860.3q4.5 -5.5 5.2 -12.5M909.1 804.4q-3.4 -1.7 -4.6 -5.3M770.3 732.4q-1.3 -5.5 -6.8 -6.9M922.6 769.9q3.7 3.7 8.4 5.8" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" opacity="0.48" filter="url(#mpfh-fzB)"/>
        <path d="M873 832.5q4.6 0.6 9.1 1.7M837.2 735.1q3.3 -1.8 6.4 -3.7M925.8 788.3q-4.8 -0.4 -7.6 -4.3M878.2 767.7q3.9 -4.1 5.5 -9.5M814 684.9q0.3 5.7 -4.1 9.3M812.8 692.1q1.8 4.7 0.1 9.5M898 788.5q3.1 5.8 2 12.3M896.7 759q-4.2 2 -7.7 5M868.1 849.3q-2.2 -4.6 -6.6 -7.2M873.8 876q-7.1 2.8 -9.6 9.9M916.5 753.8q2.9 4.8 1.8 10.4M860 704.8q3 -3.6 7.7 -4.3M873.6 754.6q-5.3 -2.2 -9.9 1M808.5 844.6q-5.2 1.7 -9.4 -1.8M911.4 680.1q0.8 7.1 -5.2 10.8" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.22" filter="url(#mpfh-fzB)"/>
        <path d="M904.7 704.7q-3 4.2 -7.5 6.9M847.3 699.5q-4 6.7 -0.3 13.5M846.8 829.1q-4.4 6 -0.9 12.5M923.3 908.6q-3.5 -5.1 -1.4 -10.9M826.2 755.5q-4.5 -1 -9 -1.8M907.6 750q1.2 -3.9 2.1 -7.8M924.8 681.1q2.6 -3.5 5.1 -7M934.6 828.9q-4.1 2.5 -8.4 4.8M793.2 821.9q-0.5 6.7 5.1 10.7M838.5 739.4q-2.1 4.8 -7.2 5.2M927.1 828.5q3.4 -1.3 7 -1.8M910.4 707.2q2.8 3.5 3.8 7.8M880.3 870.6q2.1 5.6 1 11.5M799.9 758.8q3.1 5.9 4.9 12.2M889.1 679.3q0.1 -5.3 -3.8 -9M890.6 732.7q-4.5 1.3 -9.2 1.9M773 819.6q4.3 -3.9 9.9 -5.7M816.1 675.1q-5 -3.3 -11 -2.7M889.2 696.9q4.6 -2.1 8.8 -5M818.1 687.3q-1.3 5.1 -5.2 8.7M849 896.3q3.9 -1.3 4.6 -5.3M927 876.7q-5.9 2.3 -9 7.9M834 848.7q0 3.8 1.5 7.4M775.1 830.2q-4.7 -2.5 -9.6 -0.2M847.2 787.5q3.4 -2.2 6.4 -5M808.9 744.5q-3.9 2.9 -8.6 1.5M878.7 809.2q5.7 -1.7 10.7 1.4M794.6 700.5q-2.9 -3.8 -0.9 -8.2M874.4 814.9q1.3 -3.7 3.8 -6.7M899.5 707.9q-3.9 2.4 -8 0.3M826.6 689.2q2.2 6 7.5 9.3M922 839.7q-4.6 -0.1 -7.6 -3.7M782.6 857q0.5 4.6 -2.4 8.2M899.4 870.5q6.3 3.3 9.6 9.6" fill="none" stroke="#b0a897" stroke-width="2.6" stroke-linecap="round" opacity="0.22" filter="url(#mpfh-fzB)"/>
        <path d="M862.2 804.2q-0.2 4.9 -3.8 8.3M921.3 831q-3.5 -5.8 -6.6 -11.8M917.2 806.4q2.9 -6.4 -0.9 -12.3M899.4 909.1q-3.9 -1.2 -7.8 -2.2M778.5 894.2q-4.7 3.7 -4.4 9.7M850.3 857.8q5.6 -0.2 8.9 4.2M810.7 743.8q-3.9 5 -10.1 3.9M886.1 684.6q-4.4 1.9 -8.5 4.3M922.2 707.4q-2.5 -6.3 0.7 -12.3M898.7 754.7q5.9 -4.5 5.6 -12M898.1 844.8q-0.5 5.2 -2.9 9.8M890.8 884q-2.8 -4.9 -8.4 -5.4" fill="none" stroke="#a19989" stroke-width="5" stroke-linecap="round" opacity="0.12" filter="url(#mpfh-fzB)"/>
                    </g>
                </g>

                <!-- 衣摆压在胳膊上（手插进衣服/口袋里的层次）：先投影，再画厚衣摆 -->
                <g>
                    <!-- 衣摆投在胳膊和短裤上的影子 -->
                    <path d="M 496 1042 C 568 1042 644 1024 704 996 C 724 984 744 968 760 948" fill="none" stroke="#0c3e4c" stroke-width="26" opacity=".5" stroke-linecap="round" filter="url(#mpfh-b1)"/>
                    <!-- 衣摆底边厚度（暗面） -->
                    <path d="M 478 1058 C 548 1060 626 1048 676 1030 C 714 1014 746 990 760 962 C 754 966 742 976 724 988 C 694 1008 648 1026 604 1038 C 560 1050 514 1056 478 1058 Z" fill="#9e988a" stroke="#8d897e" stroke-width="4" stroke-linejoin="round"/>
                    <!-- 衣摆正面（亮面布） -->
                    <path d="M 486 1026 C 556 1006 652 970 730 940 C 750 934 762 948 754 968 C 744 992 714 1014 678 1028 C 630 1046 556 1058 482 1058 C 460 1054 458 1034 486 1026 Z" fill="url(#mpfh-hem)" stroke="#8d897e" stroke-width="6" stroke-linejoin="round"/>
            
                    <!-- 衣摆表面高光棱 -->
                    <path d="M 520 1022 C 590 1000 668 968 726 948" fill="none" stroke="#ffffff" stroke-width="10" opacity=".8" stroke-linecap="round" filter="url(#mpfh-b2)"/>
                    <!-- 衣摆靠手一侧的褶子 -->
                    <path d="M 604 1026 C 650 1014 694 992 722 968" fill="none" stroke="#c9c4b8" stroke-width="8" opacity=".55" stroke-linecap="round" filter="url(#mpfh-b3)"/>
                    <g clip-path="url(#mpfh-fzHemClip)">
                        <path d="M504.1 1054.5q4.3 3.4 9.2 1M661.5 993.4q3.6 3 2.7 7.6M726.7 1039.1q-3.2 -2.8 -3.2 -7M628.4 993.5q1.4 -7.2 -2.8 -13.3M580.9 936.5q2.9 -2.6 6.7 -3.6M649.7 987.7q6.7 2.3 11.3 7.7M714.3 995.6q-4.5 0.1 -8.5 -2M503.2 947.3q-6.8 -1.7 -12.9 -5.2M484.2 1035.6q4.5 -2.3 4.4 -7.3M673.4 956.3q7.4 1.4 10.3 8.4M467.6 944.1q-4.2 -4.2 -9.9 -2.7M478.8 1059.9q2.7 -3.6 7 -5.1M614.3 959.3q-2 -6.8 -8 -10.7M544.9 996q2 6.3 -2.8 10.7M552.2 950.4q3.1 -4.6 1.3 -9.8M532.8 940.1q-1.2 3.9 -4.7 5.9M611.5 939.8q6.4 -0.2 12.2 -3.1M670.7 957q-0.7 -5.3 3.3 -8.9M474.9 971q-2.8 -4.1 -0.7 -8.5M601.2 1018.6q-6.1 -0.4 -10.3 -4.9M712.1 998.5q0.5 -6.6 3.9 -12.2M545.1 958q0.3 -3.8 -0.1 -7.6M554.6 1039.6q-4.3 5.6 -10.7 8.4M735 1031.8q-6.9 -0.9 -11.2 4.5M577.9 1021.7q-0.7 -5.5 -4.4 -9.5M713.1 1024.2q-6.8 0.4 -12.7 -3.2M748.3 942q-5.8 -2.1 -11.8 -3.2M564.5 939.4q-2.4 3.4 -4.4 7.1M582.8 986.3q-3.2 2 -4.2 5.7M647.5 1012.8q3.8 -0.7 7.7 -0.9M463.6 1005.7q4.1 -0.8 8.1 -2M701.4 1017.7q2.6 -4.2 0.3 -8.5M515.6 952.3q2.2 -5.5 1.6 -11.4M552.5 971q2.5 4.8 7.5 6.8" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" opacity="0.48" filter="url(#mpfh-fzB)"/>
        <path d="M567.6 994.1q3.1 2.8 5 6.5M599.4 947.3q4.9 4.4 11.4 4.1M463.9 1045.2q-2.7 -2.9 -6.2 -4.6M677.6 1049.3q-0.9 5.9 2.1 10.9M568.8 1050q2.8 6.9 10.1 8.4M647.8 991.8q3.7 -4.6 8.7 -7.7M599.9 963.3q-3.4 -7.1 1.6 -13.3M626.3 1026.5q-3.7 1 -7.2 -0.4M608.7 952.4q4.2 -1.9 7.9 0.8M625.8 1012.2q-5.4 3 -6 9.1M614.8 983.8q2.9 -6.7 9.9 -8.9M693.3 940.4q4 4.3 7 9.4" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.22" filter="url(#mpfh-fzB)"/>
        <path d="M465.3 962.5q1.9 5.1 5 9.6M488 1049.7q4.2 -2.3 5.6 -6.8M513.6 1027.9q-5.9 -2.5 -11.6 0.5M730.7 987q-2 4 -1.8 8.5M546.6 978.1q5.4 3.2 5 9.4M538.1 1050.3q-0.3 6.7 4.2 11.6M607.5 954.3q2.3 5 7.2 7.7M556 937.2q-3.7 2.3 -7.9 3.2M603.9 1048.5q-4.7 -1.3 -9.5 -2M691 1040.4q6.4 -2.9 11.9 1.6M486 1024.2q3.8 3.3 2.9 8.3M665.7 978.3q-6.8 1.6 -10 7.8M643.9 1002.9q4.7 5.1 9.6 10M753 949.5q-0.7 5.1 3.6 7.9M749.1 980.3q-4.3 -3.2 -6.6 -8.1M726.2 1055.2q-2.7 3 -2.4 7M636.9 1045.9q-6.9 -0.6 -10.1 -6.8M691.5 955.3q-1.9 4.7 -3.5 9.6M475.3 1032.7q2.6 6.7 9.8 7.1M498.1 1019.6q-6.4 3 -9.3 9.3M521.5 952.2q4.9 1.4 8.1 5.3M480 1029.1q-2.5 -5.5 -3.4 -11.4M628 1009.6q-5.4 2.5 -10.3 6M594.2 998.2q1.7 -4.4 -0.2 -8.8M700.5 979q4 5.1 4.3 11.7M554.7 944q-1 4.7 -2.1 9.5" fill="none" stroke="#b0a897" stroke-width="2.6" stroke-linecap="round" opacity="0.22" filter="url(#mpfh-fzB)"/>
        <path d="M492.8 996.5q-5.1 0.2 -7.3 4.8M532.1 1010.7q3.8 1.5 4.4 5.6M504.9 953.7q6.1 2.9 12.8 2M519.8 993.9q-0.3 -6.9 -4.6 -12.4M593.2 966.2q-5.6 3 -11.9 3.1M750.6 979.6q3.8 1 7.4 2.4M587.2 972.4q-1 -3.8 -0.9 -7.8M660.9 1042.4q-0.4 4 -3.2 7" fill="none" stroke="#a19989" stroke-width="5" stroke-linecap="round" opacity="0.12" filter="url(#mpfh-fzB)"/>
                    </g>
                </g>
            </g>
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
        },
        catstack: {
            svgSel: '.mp-charm-catstack', rigSel: '#mp-ct-rig', cordSel: '#mp-ct-cord', cordHlSel: '#mp-ct-cord-hl',
            chainSel: '.mp-ct-chain',
            ay: 5.4, attachY: 44.0, cy: 73.5, sag: 1.7, invI: 12 / (21.0 * 21.0 + 60.0 * 60.0),
            cordMode: 'beads', cordMin: 0.45
        },
        yier: {
            svgSel: '.mp-charm-yier', rigSel: '#mp-yr-rig', cordSel: '#mp-yr-cord', cordHlSel: '#mp-yr-cord-hl',
            chainSel: '.mp-yr-chain',
            ay: 5.4, attachY: 44.2, cy: 70.0, sag: 1.7, invI: 12 / (41.0 * 41.0 + 60.0 * 60.0),
            cordMode: 'beads', cordMin: 0.45
        },
        cookie: {
            svgSel: '.mp-charm-cookie', rigSel: '#mp-ck-rig', cordSel: '#mp-ck-cord', cordHlSel: '#mp-ck-cord-hl',
            chainSel: '.mp-ck-chain',
            ay: 5.4, attachY: 43.35, cy: 78.0, sag: 1.7, invI: 12 / (39.0 * 39.0 + 56.0 * 56.0),
            cordMode: 'beads', cordMin: 0.45
        },
        glommer: {
            svgSel: '.mp-charm-glommer', rigSel: '#mp-gl-rig', cordSel: '#mp-gl-cord', cordHlSel: '#mp-gl-cord-hl',
            chainSel: '.mp-gl-chain',
            ay: 5.4, attachY: 44.2, cy: 70.0, sag: 1.7, invI: 12 / (43.0 * 43.0 + 58.0 * 58.0),
            cordMode: 'beads', cordMin: 0.45, cordHlMul: 0
        },
        fish: {
            svgSel: '.mp-charm-fish', rigSel: '#mp-fh-rig', cordSel: '#mp-fh-cord', cordHlSel: '#mp-fh-cord-hl',
            chainSel: '.mp-fh-chain',
            ay: 5.4, attachY: 44.2, cy: 82.0, sag: 1.7, invI: 12 / (26.0 * 26.0 + 72.0 * 72.0),
            cordMode: 'beads', cordMin: 0.45
        }
    };
    let CH_AY = 5.4, CH_ATTACH_Y = 54.6, CH_CY = 73, CH_REST = 49.2, CH_SEG = 11.69, CH_BODY = 18.4, CH_INV_I = 0.0052;
    let CH_CORD_MODE = 'beads', CH_CORD_MIN = 0.8, CH_CORD_HL = -1;
    function normCharm(v) {
        if (v === 'guitar' || v === 'catstack' || v === 'yier' || v === 'cookie' || v === 'glommer' || v === 'fish') return v;
        return 'seal';
    }

    function applyCharmChoice(kind) {
        if (!charmEls) return;
        const nk = normCharm(kind);
        charmKind = charmEls[nk] ? nk : 'seal';
        const e = charmEls[charmKind], sp = CHARM_SPECS[charmKind];
        if (!e || !sp) return;
        Object.keys(charmEls).forEach((k) => {
            if (k === charmKind) charmEls[k].svg.removeAttribute('hidden');
            else { charmEls[k].svg.setAttribute('hidden', ''); charmEls[k].svg.classList.remove('mp-idle'); }
        });
        charmSvg = e.svg; charmRig = e.rig; charmCordEl = e.cord; charmCordHlEl = e.cordHl; charmChainEls = e.chainEls;
        charmViews = e.views || null;
        CH_AY = sp.ay; CH_ATTACH_Y = sp.attachY; CH_CY = sp.cy;
        CH_REST = CH_ATTACH_Y - CH_AY;
        CH_SEG = (CH_REST - sp.sag) / CH_N;
        CH_BODY = CH_CY - CH_ATTACH_Y;
        CH_INV_I = sp.invI;
        CH_CORD_MODE = sp.cordMode; CH_CORD_MIN = sp.cordMin; CH_CORD_HL = (typeof sp.cordHlMul === 'number') ? sp.cordHlMul : -1;
        resetCharmState();
    }

    function initCharmPhysics() {
        if (!modal) return;
        charmEls = {};
        Object.keys(CHARM_SPECS).forEach((kind) => {
            const sp = CHARM_SPECS[kind];
            const svg = modal.querySelector(sp.svgSel), rig = modal.querySelector(sp.rigSel);
            if (!svg || !rig) return;
            const views = {};
            svg.querySelectorAll('[data-view]').forEach((v) => { views[v.getAttribute('data-view')] = v; });
            charmEls[kind] = {
                svg, rig, views,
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
            targetX: p.x, targetY: p.y,
            downX: e.clientX, downY: e.clientY, downT: performance.now(), moved: false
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
        if (Math.hypot(e.clientX - charmDrag.downX, e.clientY - charmDrag.downY) > 6) charmDrag.moved = true;
        charmDrag.targetX = p.x;
        charmDrag.targetY = p.y;
        charmQuiet = 0;
        wakeCharm();
    }

    function onCharmPointerUp(e) {
        if (!charmDrag || e.pointerId !== charmDrag.id) return;
        const g = charmDrag;
        const isTap = e.type === 'pointerup' && !g.moved && (performance.now() - g.downT) < 520;
        // 松手只放开 pin 约束，速度和角速度自然保留 → 绳子张力带着它弹回去、甩动
        const rig = charmRig;
        charmDrag = null;
        if (charmSvg) charmSvg.classList.remove('mp-dragging');
        try { rig && rig.releasePointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        charmQuiet = 0;
        if (isTap && charmKind === 'seal') triggerCharmTap();
        wakeCharm();
    }

    // 海豹轻点翻转：点 1 翻到背面、点 2 翻回正面、点 3 原地转一整圈回正面，之后循环
    function triggerCharmTap() {
        if (charmKind !== 'seal' || !charmBody) return;
        charmFlipStage = charmFlipStage % 3 + 1;
        const stage = charmFlipStage;
        const inc = stage === 3 ? Math.PI * 2 : Math.PI;
        charmYawTarget += inc;
        charmYawVel += stage === 1 ? 8.4 : (stage === 2 ? 9.8 : 14.6);
        const b = charmBody;
        const out = stage === 1 ? 1 : (stage === 2 ? 1.12 : 1.22);
        b.vx += 38 * out;
        b.vy -= stage === 3 ? 92 : (stage === 2 ? 26 : 16);
        b.angVel += (stage === 3 ? 0.55 : 0.30) * out;
        for (let i = 1; i < CH_N; i++) charmNodes[i].vx += 11 * out * (i / CH_N);
        charmQuiet = 0;
        wakeCharm();
    }

    function resetCharmPose() {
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
    }

    function resetCharmState() {
        charmYaw = 0; charmYawVel = 0; charmYawTarget = 0; charmFlipStage = 0;
        resetCharmPose();
        renderCharm();
        if (charmSvg) charmSvg.classList.add('mp-idle');
    }

    // 点击翻转停稳：保留当前朝向（第一下背面、第二下正面、第三下回正面并归零计数）
    function settleCharmPose() {
        const st = charmFlipStage;
        charmYaw = charmTwist(charmYaw);
        charmYawVel = 0;
        charmYawTarget = st === 1 ? Math.PI : 0;
        if (st === 3) charmFlipStage = 0;
        resetCharmPose();
        renderCharm();
    }

    function wakeCharm() {
        if (!state.open || !charmSvg || charmRaf) return;
        charmSvg.classList.remove('mp-idle');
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
        // 收起小手机时把正在翻转/拖动的挂件复位，下次打开仍是正面静止状态
        if (charmSvg && charmBody && (charmFlipStage > 0 || Math.abs(charmYaw) > 0.001 || charmYawTarget !== 0)) resetCharmState();
        if (charmSvg) charmSvg.classList.remove('mp-idle');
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
            // 海豹点击翻转：绕挂绳竖轴的限扭矩 PD 弹簧，转到目标后略过冲再回弹停稳
            if (charmKind === 'seal') {
                let yAcc = 38 * (charmYawTarget - charmYaw) - 8 * charmYawVel;
                if (yAcc > 60) yAcc = 60; else if (yAcc < -60) yAcc = -60;
                charmYawVel += yAcc * h;
                charmYaw += charmYawVel * h;
            }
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
            const yawQuiet = charmKind !== 'seal' ||
                (Math.abs(charmYaw - charmYawTarget) < 0.06 && Math.abs(charmYawVel) < 0.25);
            const quiet = yawQuiet && maxV < 5.5 && Math.abs(b.angVel) < 0.07 &&
                Math.abs(b.x - 24) < 0.9 && Math.abs(b.y - CH_CY) < 1.2 && Math.abs(charmTwist(b.angle)) < 0.055;
            charmQuiet = quiet ? charmQuiet + dt : 0;
            if (charmQuiet > 0.4) {
                // 停稳后精确落回当前朝向：背面/正面/正面，并保留点击段数
                if (charmKind === 'seal' && charmFlipStage > 0) settleCharmPose();
                else resetCharmState();
                if (charmSvg) charmSvg.classList.add('mp-idle');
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

    // 海豹翻面：只用正面 / 后3/4 / 背面 三张图，翻面主体走「纸片翻牌」——先压成窄边再展开
    // 接近背面时用后3/4 图收尾，宽度对齐背面，避免出现穿帮的侧面图
    function charmApplyYawView() {
        if (charmKind !== 'seal' || !charmViews) return;
        const th = charmTwist(charmYaw);
        const a = Math.abs(th), sgn = th < 0 ? -1 : 1;
        const HALF = Math.PI / 2;
        const EDGE_W = 0.67;              // 圆胖侧边建模视图的厚度（相对正/背面宽度）
        const EDGE_FACE = 0.78;           // 正面压到 78% 就切到侧边视图，避免把脸压扁
        const EDGE_A = Math.acos(EDGE_FACE);
        const EDGE_B = Math.PI - EDGE_A;
        const BACKQ_START = 2.56;      // 约 147° 起切后 3/4 收尾
        const BACK_REST = Math.PI - 0.05; // 最后 3° 切回纯背面
        let name = 'front', sx = 1, sy = 1, mirror = false;
        if (a < EDGE_A) {
            name = 'front';
            sx = Math.cos(a);
        } else if (a < EDGE_B) {
            name = 'edge';
            // 侧边视图按 90° 真实厚度建模；斜转到切换点时按投影宽度平滑放宽，保持和正/背面无缝衔接
            const k = Math.abs(a - HALF) / (HALF - EDGE_A);
            const f = EDGE_W + (EDGE_FACE - EDGE_W) * k;
            sx = f / EDGE_W;
            mirror = sgn < 0;
        } else if (a < BACK_REST) {
            if (a < BACKQ_START) {
                name = 'back';
                sx = -Math.cos(a);
            } else {
                const t = (a - BACKQ_START) / (BACK_REST - BACKQ_START);
                name = 'backq';
                // 后 3/4 图本身比背面窄（rx 14.1 vs 15.4），按比例放大到与背面同宽，切换时不跳
                sx = 0.92 + 0.17 * t;
            }
            mirror = sgn < 0;
        } else {
            name = 'back';
            sx = 1;
        }
        if (a < BACK_REST) sy = 1 + 0.05 * Math.sin(a) * Math.sin(a);
        const keys = Object.keys(charmViews);
        for (let i = 0; i < keys.length; i++) {
            const v = charmViews[keys[i]];
            if (v) v.style.display = keys[i] === name ? '' : 'none';
        }
        const el = charmViews[name];
        if (!el) return;
        if ((name === 'front' || name === 'back') && sx > 0.9995 && Math.abs(sy - 1) < 0.0005 && !mirror) el.removeAttribute('transform');
        else {
            const mx = mirror ? -sx : sx;
            el.setAttribute('transform', 'translate(24 ' + CH_CY + ') scale(' + mx.toFixed(3) + ' ' + sy.toFixed(3) + ') translate(-24 -' + CH_CY + ')');
        }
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
        charmApplyYawView();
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
            charmCordHlEl.setAttribute('opacity', (cordOp * (CH_CORD_HL >= 0 ? CH_CORD_HL : (CH_CORD_MODE === 'rope' ? 0.55 : 0.62))).toFixed(2));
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
        if (phoneEl) {
            // 五种图标样式统一：点击先 Q 弹放大 + 屏幕亮起来，再展开成手机框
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
            }, 170);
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
            }, 520);
            return;
        }
        openMiniNow(state.fabRect, true);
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
        modal.classList.remove('mp-decor');
        modal.classList.add('mp-open');
        if (!hostX) modal.classList.remove('mp-hide-home');   // 微信每次都从列表页开始，底部横条在
        void modal.offsetWidth;
        modal.style.transition = '';
        // 手机框先出来，挂件等这一帧真正画完再显示（挂件 SVG 很重，避免打开瞬间跟着一起卡住）
        if (state.decorTimer) { clearTimeout(state.decorTimer); state.decorTimer = 0; }
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (state.decorTimer) { clearTimeout(state.decorTimer); state.decorTimer = 0; }
            state.decorTimer = setTimeout(() => {
                state.decorTimer = 0;
                if (state.open && modal) modal.classList.add('mp-decor');
            }, 120);
        }));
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
            modal.classList.remove('mp-open', 'mp-decor');
            if (state.decorTimer) { clearTimeout(state.decorTimer); state.decorTimer = 0; }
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
        modal.classList.remove('mp-open', 'mp-decor');
        if (state.decorTimer) { clearTimeout(state.decorTimer); state.decorTimer = 0; }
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
                            <button type="button" class="mp-case-btn" data-case="seal"><span class="mp-case-thumb">${fabPhoneHTML('seal')}</span><span>海豹</span></button>
                            <button type="button" class="mp-case-btn" data-case="demon"><span class="mp-case-thumb">${fabPhoneHTML('demon')}</span><span>暗夜小恶魔</span></button>
                            <button type="button" class="mp-case-btn" data-case="xiaoguai"><span class="mp-case-thumb">${caseThumbXiaoguai()}</span><span>小怪</span></button>
                            <button type="button" class="mp-case-btn" data-case="bow"><span class="mp-case-thumb">${caseThumbBow()}</span><span>仓鼠</span></button>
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
                            <button type="button" class="mp-charm-btn" data-charm="catstack">
    <span class="mp-charm-thumb"><svg viewBox="0 0 48 48" aria-hidden="true">
    <defs>
        <radialGradient id="mpct-thTop" cx=".38" cy=".24" r=".9"><stop offset="0" stop-color="#ffb650"/><stop offset=".55" stop-color="#fda435"/><stop offset=".85" stop-color="#f39a33"/><stop offset="1" stop-color="#fbd09c"/></radialGradient>
        <radialGradient id="mpct-thMid" cx=".4" cy=".28" r=".9"><stop offset="0" stop-color="#fde3c6"/><stop offset=".55" stop-color="#fbd5b0"/><stop offset="1" stop-color="#f4c497"/></radialGradient>
        <radialGradient id="mpct-thBot" cx=".42" cy=".3" r=".92"><stop offset="0" stop-color="#b18b74"/><stop offset=".55" stop-color="#9d7761"/><stop offset="1" stop-color="#7e5c48"/></radialGradient>
    </defs>
    <circle cx="9.6" cy="37.2" r="3.4" fill="#8d6953"/>
    <ellipse cx="24" cy="35.6" rx="12.2" ry="7.6" fill="url(#mpct-thBot)"/>
    <ellipse cx="20.4" cy="32.4" rx="6.4" ry="3.7" fill="#6f4d3b" opacity=".62"/>
    <ellipse cx="31.4" cy="36.6" rx="4.4" ry="4.7" fill="#d2ad94" opacity=".65"/>
    <circle cx="20.1" cy="37.5" r="1.02" fill="#4e2f25"/><circle cx="27.1" cy="37.4" r="1.02" fill="#4e2f25"/>
    <path d="M22.6 37.6 C22.5 38.4 23.4 38.6 23.9 38 C24.4 38.6 25.3 38.4 25.2 37.6" fill="none" stroke="#4e2f25" stroke-width=".62" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="9.9" cy="26.4" r="3.25" fill="#ec9a44"/>
    <ellipse cx="24" cy="25.2" rx="11.8" ry="6.9" fill="url(#mpct-thMid)"/>
    <ellipse cx="17.8" cy="21.6" rx="5.8" ry="3.4" fill="#ec8b3c" opacity=".85"/>
    <ellipse cx="29.6" cy="21.4" rx="5.2" ry="3.0" fill="#ab8470" opacity=".85"/>
    <ellipse cx="24.2" cy="28.4" rx="6.4" ry="2.2" fill="#ffe9cf" opacity=".65"/>
    <circle cx="20.8" cy="26.6" r="1.06" fill="#583429"/><circle cx="27.4" cy="26.6" r="1.06" fill="#583429"/>
    <path d="M23.2 26.9 C23.1 27.7 24 27.9 24.5 27.3 C25 27.9 25.9 27.7 25.8 26.9" fill="none" stroke="#583429" stroke-width=".64" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="10.3" cy="15.6" r="3.15" fill="#f0973a"/>
    <circle cx="18.6" cy="8.6" r="4.1" fill="url(#mpct-thTop)"/><circle cx="30.4" cy="8.6" r="4.1" fill="url(#mpct-thTop)"/>
    <ellipse cx="24.5" cy="14.2" rx="12.2" ry="7.6" fill="url(#mpct-thTop)"/>
    <ellipse cx="20.6" cy="10.4" rx="4.4" ry="2.6" fill="#e08a2a" opacity=".45"/>
    <ellipse cx="24.5" cy="18.6" rx="8.4" ry="2.4" fill="#ffe8c8" opacity=".8"/>
    <circle cx="21.4" cy="15.6" r="1.06" fill="#5b3529"/><circle cx="28.2" cy="15.5" r="1.06" fill="#5b3529"/>
    <path d="M23.8 15.9 C23.7 16.7 24.6 16.9 25.1 16.3 C25.6 16.9 26.5 16.7 26.4 15.9" fill="none" stroke="#5b3529" stroke-width=".66" stroke-linecap="round" stroke-linejoin="round"/>
</svg></span>
    <span>小猫叠叠乐</span>
    </button>
                            <button type="button" class="mp-charm-btn" data-charm="yier">
                                <span class="mp-charm-thumb"><svg viewBox="0 0 48 48" aria-hidden="true">
                                    <circle cx="24" cy="2.4" r="1.9" fill="none" stroke="#b58a4d" stroke-width="1.2"/>
                                    <circle cx="24" cy="5.7" r="1.3" fill="#e2b878"/>
                                    <circle cx="24" cy="8.0" r="1.15" fill="#dcb173"/>
                                    <g transform="translate(24 7.6) scale(0.763) translate(-24 -44.5)">
                                        <circle cx="9.3" cy="48.27" r="3.82" fill="#6a4030"/>
                                        <circle cx="38.7" cy="48.27" r="3.82" fill="#6a4030"/>
                                        <path d="M11.6 78.8 C10.5 82.4 9.35 86.8 9.05 90.4 C8.90 92.0 9.55 93.35 11.35 93.5 C11.35 94.55 13.9 94.95 17.9 94.95 C20.7 94.95 23.2 94.15 24.0 92.85 C24.8 94.15 27.3 94.95 30.1 94.95 C34.1 94.95 36.65 94.55 36.65 93.5 C38.45 93.35 39.10 92.0 38.95 90.4 C38.65 86.8 37.5 82.4 36.4 78.8 Z" fill="#fbf7f1" stroke="#dfd0bd" stroke-width=".7"/>
                                        <ellipse cx="11.8" cy="92.6" rx="2.75" ry="3.35" transform="rotate(-14 11.8 92.6)" fill="#6a4030"/>
                                        <ellipse cx="36.2" cy="92.6" rx="2.75" ry="3.35" transform="rotate(14 36.2 92.6)" fill="#6a4030"/>
                                        <path d="M23.75 80.75 C22.1 80.75 20.55 81.7 20.42 82.72 C20.3 83.65 21.15 84.22 22.2 84.15 C23.45 84.07 24.05 83.35 24.02 82.5 C23.98 81.7 24.05 81.05 23.75 80.75 Z" fill="#5a362a"/>
                                        <path d="M24.25 80.75 C25.9 80.75 27.45 81.7 27.58 82.72 C27.7 83.65 26.85 84.22 25.8 84.15 C24.55 84.07 23.95 83.35 23.98 82.5 C24.02 81.7 23.95 81.05 24.25 80.75 Z" fill="#5a362a"/>
                                        <path d="M10.2 78.85 C15.8 80.15 32.2 80.15 37.8 78.85 L37.55 79.85 C32.0 81.15 16.0 81.15 10.45 79.85 Z" fill="#5a362a"/>
                                        <path d="M24.00 45.00 C29.20 45.00 35.30 47.30 37.90 50.30 C41.80 54.80 45.00 59.60 45.00 72.30 C45.00 76.40 41.20 78.90 37.80 79.15 C33.60 79.20 28.60 79.20 24.00 79.20 C19.40 79.20 14.40 79.20 10.20 79.15 C6.80 78.90 3.00 76.40 3.00 72.30 C3.00 59.60 6.20 54.80 10.10 50.30 C12.70 47.30 18.80 45.00 24.00 45.00 Z" fill="#fdfbf7" stroke="#dfd0bd" stroke-width=".7"/>
                                        <ellipse cx="8.7" cy="72.85" rx="3.8" ry="3.65" fill="#f29e9a" opacity=".85"/>
                                        <ellipse cx="39.3" cy="72.85" rx="3.8" ry="3.65" fill="#f29e9a" opacity=".85"/>
                                        <ellipse cx="14.64" cy="68.05" rx="2.15" ry="2.22" fill="#4a2a21"/>
                                        <ellipse cx="33.36" cy="68.05" rx="2.15" ry="2.22" fill="#4a2a21"/>
                                        <path d="M22.2 69.25 C22.05 70.45 23.55 70.7 23.9 69.6 C23.95 69.42 24.05 69.42 24.1 69.6 C24.45 70.7 25.95 70.45 25.8 69.25" fill="none" stroke="#3a211b" stroke-width=".8" stroke-linecap="round" stroke-linejoin="round"/>
                                    </g>
                                </svg></span>
                                <span>一二小熊</span>
                            </button>
                            <button type="button" class="mp-charm-btn" data-charm="cookie">
                                <span class="mp-charm-thumb"><svg viewBox="0 0 48 48" aria-hidden="true">
                                    <path d="M21.2 12.2 C19.6 9.6 20.8 5.6 24.6 5.8" fill="none" stroke="#8f512c" stroke-width="1.3" stroke-linecap="round"/>
                                    <rect x="6.8" y="35.2" width="34.4" height="7.4" rx="3.4" fill="#f0a93d"/>
                                    <ellipse cx="24" cy="35.6" rx="16.2" ry="2.4" fill="#ffd88b"/>
                                    <ellipse cx="24" cy="28.6" rx="16.5" ry="8.8" fill="#f5e5cd"/>
                                    <ellipse cx="15.2" cy="36.0" rx="4.6" ry="3.2" transform="rotate(-10 15.2 36)" fill="#f8e2c4"/>
                                    <ellipse cx="33.2" cy="35.4" rx="4.3" ry="3.0" transform="rotate(8 33.2 35.4)" fill="#f8e2c4"/>
                                    <circle cx="21.0" cy="30.3" r=".65" fill="#a9a399"/><circle cx="27.6" cy="30.3" r=".65" fill="#a9a399"/>
                                    <circle cx="22.5" cy="32.8" r="1.15" fill="#916049"/><circle cx="28.6" cy="32.8" r="1.15" fill="#916049"/>
                                    <ellipse cx="24.8" cy="33.1" rx="1.5" ry="1.35" fill="#c9c4ba"/><ellipse cx="27.0" cy="33.2" rx="1.5" ry="1.35" fill="#d5d0c6"/>
                                    <ellipse cx="25.9" cy="32.2" rx=".72" ry=".58" fill="#8a5138"/>
                                    <rect x="11.2" y="28.5" width="3.6" height="1.5" rx=".75" transform="rotate(24 13 29.25)" fill="#916049"/>
                                    <rect x="33.2" y="28.4" width="3.6" height="1.5" rx=".75" transform="rotate(-24 35 29.15)" fill="#916049"/>
                                    <rect x="8.6" y="17.2" width="30.8" height="7.4" rx="3.4" fill="#f3b24b"/>
                                    <ellipse cx="24" cy="18.0" rx="14.2" ry="2.2" fill="#ffe09d"/>
                                    <path d="M10.8 19.8 C12.4 16.4 16.8 14.3 21.4 14.4 C24.6 14.5 27.6 15.5 30.4 16.1 C34.6 16.9 37.4 18.6 37.4 20.8 C37.4 23.4 34.2 24.6 30.6 24.0 C28.2 23.7 26.0 22.8 23.6 23.1 C20.2 23.6 17.0 24.3 13.8 23.4 C11.5 22.8 10.2 21.4 10.8 19.8 Z" fill="#f7f0e0"/>
                                    <path d="M14.4 20.6 C15.6 18.6 18.2 17.7 20.4 18.2 M22.8 20.2 C24.0 18.6 26.8 18.2 29.0 18.8 M31.0 20.6 C32.0 19.4 34.0 19.4 35.2 20.2" fill="none" stroke="#c7b592" stroke-width="1.0" stroke-linecap="round" opacity=".7"/>
                                    <path d="M23.4 14.2 C22.9 10.8 23.4 7.6 23.9 4.9" fill="none" stroke="#8f512c" stroke-width="1.25" stroke-linecap="round"/>
                                    <ellipse cx="24.3" cy="10.3" rx="6.7" ry="5.5" fill="#ec5523"/>
                                    <ellipse cx="26.2" cy="8.4" rx="2.0" ry=".85" transform="rotate(-22 26.2 8.4)" fill="#fff0e6" opacity=".8"/>
                                    <ellipse cx="24.2" cy="13.4" rx="4.0" ry="1.5" fill="#ff9a45" opacity=".55"/>
                                    <path d="M21.5 10.6 C19.2 8.2 19.4 5.2 21.8 4.0" fill="none" stroke="#8f512c" stroke-width="1.2" stroke-linecap="round"/>
                                </svg></span>
                                <span>海豹饼干</span>
                            </button>
                            <button type="button" class="mp-charm-btn" data-charm="glommer">
                                <span class="mp-charm-thumb"><svg viewBox="0 0 48 48" aria-hidden="true">
                                    <defs>
                                        <linearGradient id="mpgl-th-body" x1=".42" y1="0" x2=".58" y2="1">
                                            <stop offset="0" stop-color="#3c4274"/><stop offset=".55" stop-color="#49507f"/><stop offset="1" stop-color="#6b93b6"/>
                                        </linearGradient>
                                    </defs>
                                    <circle cx="24" cy="2.4" r="1.85" fill="none" stroke="#b58a4d" stroke-width="1.15"/>
                                    <path d="M24 5.0 C 23.72 6.2 24.3 7.4 24 8.8" fill="none" stroke="#aeb9cc" stroke-width=".5" stroke-linecap="round"/>
                                    <path d="M24.08 5.0 C 24.3 6.2 23.72 7.4 24 8.8" fill="none" stroke="#c3ccdb" stroke-width=".32" stroke-linecap="round" opacity=".75"/>
                                    <g fill="#12141f">
                                        <ellipse cx="24" cy="13.9" rx="8.8" ry="4.3"/>
                                    </g>
                                    <g fill="#f3f1ed">
                                        <ellipse cx="19.2" cy="11.5" rx="2.7" ry="1.45" transform="rotate(-24 19.2 11.5)"/>
                                        <ellipse cx="18.9" cy="14.2" rx="3.5" ry="1.75" transform="rotate(-4 18.9 14.2)"/>
                                        <ellipse cx="19.9" cy="16.9" rx="2.7" ry="1.35" transform="rotate(13 19.9 16.9)"/>
                                        <ellipse cx="29.0" cy="11.5" rx="2.4" ry="1.35" transform="rotate(26 29.0 11.5)"/>
                                        <ellipse cx="29.1" cy="14.2" rx="2.6" ry="1.55" transform="rotate(10 29.1 14.2)"/>
                                        <ellipse cx="28.8" cy="16.9" rx="2.4" ry="1.3" transform="rotate(-8 28.8 16.9)"/>
                                    </g>
                                    <ellipse cx="25.6" cy="14.1" rx="1.2" ry="3.9" transform="rotate(-3 25.6 14.1)" fill="#e9c8ab"/>
                                    <ellipse cx="31.3" cy="14.1" rx="1.0" ry="3.7" transform="rotate(5 31.3 14.1)" fill="#e9c8ab"/>
                                    <path d="M26.9 10.2 L27.4 17.8" stroke="#12141f" stroke-width="1.5" stroke-linecap="round"/>
                                    <path d="M15.6 38.6 C 15.7 41.2 16.3 43.5 17.1 44.8 C 17.4 45.3 18.0 45.2 18.2 44.6 C 18.6 43.3 19.0 41.0 18.9 38.6 Z" fill="#e57c28" stroke="#12141f" stroke-width="1.35" stroke-linejoin="round"/>
                                    <path d="M21.7 39.0 C 21.9 41.0 22.4 42.8 23.0 43.8 C 23.3 44.2 23.8 44.1 24.0 43.6 C 24.3 42.4 24.5 40.7 24.4 39.0 Z" fill="#9a4e1e" stroke="#12141f" stroke-width="1.25" stroke-linejoin="round"/>
                                    <path d="M25.4 40.2 C 25.5 42.9 26.0 45.4 26.7 46.7 C 27.0 47.2 27.6 47.1 27.8 46.5 C 28.2 45.1 28.6 42.5 28.5 40.2 Z" fill="#e57c28" stroke="#12141f" stroke-width="1.35" stroke-linejoin="round"/>
                                    <path d="M31.0 40.0 C 31.1 42.2 31.5 44.2 32.0 45.3 C 32.3 45.7 32.8 45.6 33.0 45.1 C 33.4 43.9 33.7 42.0 33.6 40.0 Z" fill="#9a4e1e" stroke="#12141f" stroke-width="1.2" stroke-linejoin="round"/>
                                    <ellipse cx="24" cy="28.6" rx="14.4" ry="12.3" fill="url(#mpgl-th-body)" stroke="#0c0e17" stroke-width="2"/>
                                    <path d="M11.6 25.4 C 10.5 29.2 11.1 33.2 13.4 36.2" fill="none" stroke="#a6d1ef" stroke-width="1.5" stroke-linecap="round" opacity=".55"/>
                                    <path d="M30.2 19.6 L 33.2 16.6 L 38.4 17.8 L 35.0 20.8 L 39.6 22.8 L 34.6 24.4 L 36.2 27.6 L 32.0 25.6 L 29.4 22.8 Z" fill="#47507f" stroke="#0c0e17" stroke-width="1.7" stroke-linejoin="miter" stroke-miterlimit="6"/>
                                    <g fill="none" stroke="#1a2046" stroke-width=".85" stroke-linecap="round" opacity=".8">
                                        <path d="M13.6 25.4 l 1.4 1.3"/><path d="M16.6 21.6 l 1.6 1.0"/><path d="M21.0 19.6 l 1.4 1.3"/>
                                        <path d="M12.8 30.4 l 1.3 1.1"/><path d="M15.4 34.6 l 1.4 1.0"/><path d="M19.6 24.4 l 1.5 1.0"/>
                                        <path d="M18.6 37.2 l 1.4 1.0"/><path d="M23.4 22.4 l 1.4 1.1"/>
                                    </g>
                                    <ellipse cx="29.3" cy="34.4" rx="4.9" ry="3.0" fill="#c68352"/>
                                    <ellipse cx="36.3" cy="34.8" rx="3.3" ry="2.6" fill="#c68352"/>
                                    <ellipse cx="34.7" cy="27.4" rx=".95" ry="1.75" fill="#c68352"/>
                                    <ellipse cx="29.4" cy="31.5" rx="4.3" ry="6.0" transform="rotate(-8 29.4 31.5)" fill="#0a0a10"/>
                                    <ellipse cx="36.3" cy="32.0" rx="2.8" ry="5.2" transform="rotate(-5 36.3 32.0)" fill="#0a0a10"/>
                                    <ellipse cx="34.7" cy="26.6" rx=".95" ry="2.0" fill="#0a0a10"/>
                                    <ellipse cx="31.8" cy="35.5" rx="1.15" ry="1.55" transform="rotate(-12 31.8 35.5)" fill="#0a0a10"/>
                                    <ellipse cx="33.4" cy="37.8" rx=".75" ry="1.05" transform="rotate(-8 33.4 37.8)" fill="#0a0a10"/>
                                    <circle cx="30.4" cy="29.1" r="1.35" fill="#ffffff"/>
                                    <ellipse cx="36.9" cy="29.9" rx=".95" ry="1.05" fill="#ffffff"/>
                                    <circle cx="34.8" cy="25.5" r=".42" fill="#ffffff"/>
                                    <circle cx="31.9" cy="34.2" r=".45" fill="#ffffff"/>
                                    <circle cx="33.5" cy="37.1" r=".32" fill="#ffffff"/>
                                </svg></span>
                                <span>小格罗姆</span>
                            </button>
                            <button type="button" class="mp-charm-btn" data-charm="fish">
                                <span class="mp-charm-thumb"><svg viewBox="0 0 48 48" aria-hidden="true">
                                    <defs>
                                        <linearGradient id="mpfh-th-teal" x1="0" y1="0" x2=".4" y2="1">
                                            <stop offset="0" stop-color="#b4eaee"/><stop offset=".6" stop-color="#86d4dc"/><stop offset="1" stop-color="#5fb9c4"/>
                                        </linearGradient>
                                    </defs>
                                    <circle cx="24" cy="3.2" r="2.5" fill="none" stroke="#b58a4d" stroke-width="1.2"/>
                                    <circle cx="24" cy="7.4" r="1.05" fill="#dcb173" stroke="#6b4722" stroke-width=".4"/>
                                    <circle cx="24" cy="10.0" r="1.0" fill="#dcb173" stroke="#6b4722" stroke-width=".4"/>
                                    <rect x="20.6" y="11.4" width="6.8" height="5.2" rx="1.6" fill="#8fbd3c" stroke="#3f6a1c" stroke-width=".8"/>
                                    <rect x="20.6" y="11.4" width="6.8" height="1.8" rx=".9" fill="#4a7a22"/>
                                    <!-- 鱼头 -->
                                    <path d="M13.4 24.6 C12.6 20.6 14.6 16.6 18.4 15.4 C20.4 14.8 22.2 15.6 24 16.2 C26 15.2 28.4 14.4 31 15 C34.6 15.8 37 19 37.4 23.4 C37.6 25.6 37.4 27.4 37 29.2 C36.4 31.6 33.6 33.4 28 33.6 C22 33.8 15.4 33.2 13.4 30.8 Z" fill="url(#mpfh-th-teal)" stroke="#2a6875" stroke-width="1.1" stroke-linejoin="round"/>
                                    <!-- 白嘟嘴 -->
                                    <ellipse cx="19.2" cy="20.2" rx="5.6" ry="3.9" transform="rotate(-8 19.2 20.2)" fill="#fbf6ec" stroke="#8d7a66" stroke-width=".9"/>
                                    <ellipse cx="27.4" cy="19.6" rx="5.2" ry="3.6" transform="rotate(4 27.4 19.6)" fill="#f3ece0" stroke="#8d7a66" stroke-width=".9"/>
                                    <!-- 眯眼 -->
                                    <ellipse cx="19.6" cy="17.6" rx="2.5" ry=".95" transform="rotate(-6 19.6 17.6)" fill="#111"/>
                                    <ellipse cx="27.2" cy="17.2" rx="2.2" ry=".9" transform="rotate(-4 27.2 17.2)" fill="#111"/>
                                    <!-- 嘴 -->
                                    <path d="M19.4 26.4 C21.4 25.2 26 25.2 28.2 26.4 C27.8 28 26 28.8 23.8 28.8 C21.8 28.8 20 28 19.4 26.4 Z" fill="#ec7a68" stroke="#8a312b" stroke-width=".8"/>
                                    <!-- 粉点 -->
                                    <circle cx="34.2" cy="22.2" r=".95" fill="#cb3d7c"/><circle cx="32.8" cy="26.2" r=".85" fill="#cb3d7c"/>
                                    <!-- 红短裤 -->
                                    <path d="M15.2 36.4 C19 35.2 29 35.2 33.4 36.6 C33.6 39.6 33.2 42 32.6 43.6 C30.6 44 28.4 44 27.2 43.4 L25.6 40.6 L24.6 40.8 L24.2 43.6 C21.8 44.4 18.6 44.2 16.6 43.6 C15.4 41.4 15 38.8 15.2 36.4 Z" fill="#d4201a" stroke="#6f0a0b" stroke-width="1"/>
                                    <!-- 白 T 恤 -->
                                    <path d="M13.4 30.2 C15 29 18 28.4 21 29 C23.4 29.6 25.4 30 27 30 C29.4 29.6 32.2 29.2 34.6 29.8 C36.6 30.6 37.8 32.8 37.4 34.6 C36.4 36.2 32.6 36.2 30 36.6 C26.6 37.2 22 38 19 39 C17.4 39.4 15.4 38.8 14.4 37 L12.2 34.6 C11.6 32.8 12.2 31 13.4 30.2 Z" fill="#f7f5ef" stroke="#8d897e" stroke-width="1" stroke-linejoin="round"/>
                                    <ellipse cx="30.4" cy="34.4" rx="3.6" ry="1.7" fill="#7fd0d8" stroke="#1d6270" stroke-width=".8"/>
                                    <!-- 腿 -->
                                    <rect x="18.8" y="42.4" width="3.2" height="5" rx="1.4" fill="#7fd0d8" stroke="#1d6270" stroke-width=".8"/>
                                    <rect x="27.2" y="42.8" width="3.2" height="4.8" rx="1.4" fill="#7fd0d8" stroke="#1d6270" stroke-width=".8"/>
                                </svg></span>
                                <span>路人鱼</span>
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
        // 切屏时由切屏逻辑发「mie:screen-changed」通知；再盯住各屏的 class 变化（不再每 400ms 轮询空转）
        document.addEventListener('mie:screen-changed', updateVisibility);
        if (typeof MutationObserver !== 'undefined') {
            var __mpObs = new MutationObserver(updateVisibility);
            document.querySelectorAll('.screen').forEach(function (s) {
                __mpObs.observe(s, { attributes: true, attributeFilter: ['class'] });
            });
        } else {
            setInterval(updateVisibility, 400);
        }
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
