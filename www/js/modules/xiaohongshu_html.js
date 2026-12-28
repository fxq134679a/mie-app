// ============================================================
// 小红书 APP —— 静态 HTML 注入（xiaohongshu_html.js）
// 参考 js/modules/shop_html.js / video_call.js 的模式：
// 全局函数 injectXiaohongshuHTML() 把静态骨架一次性注入
// #xiaohongshu-screen（容器本身已是 .screen，不嵌套 .screen）。
// 动态区域由 js/modules/xiaohongshu.js 负责渲染。
// ============================================================

/* global document, window */

function injectXiaohongshuHTML() {
    var screen = document.getElementById("xiaohongshu-screen");
    if (!screen) return;

    var html = ''
        // 小红书模块内缺失的 CSS（cp-refresh-indicator / cp-spin / cp-bilingual /
        // 设置开关）由本模块自带的最小样式补齐，其余样式全部来自
        // css/modules/xiaohongshu.css。
        + '<style id="xhs-inline-style">'
        + '@keyframes xhsDotBlink{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-2px)}}'
        + '@keyframes xhsSpin{to{transform:rotate(360deg)}}'
        + '#xhs-busy-indicator{position:absolute;top:calc(var(--cp-appbar-safe-top,0px) + 12px);left:50%;transform:translateX(-50%);z-index:80;display:flex;align-items:center;gap:8px;background:rgba(28,25,32,.9);color:#fff;font-size:calc(12px * var(--app-font-scale, 1));line-height:1;padding:8px 14px;border-radius:999px;pointer-events:none;box-shadow:0 6px 18px rgba(0,0,0,.22);white-space:nowrap}'
        + '#xhs-busy-indicator .cp-refresh-indicator-dots{display:inline-flex;gap:3px}'
        + '#xhs-busy-indicator .cp-refresh-indicator-dots i{width:4px;height:4px;border-radius:50%;background:currentColor;animation:xhsDotBlink 1.2s infinite}'
        + '#xhs-busy-indicator .cp-refresh-indicator-dots i:nth-child(2){animation-delay:.15s}'
        + '#xhs-busy-indicator .cp-refresh-indicator-dots i:nth-child(3){animation-delay:.3s}'
        + '.cp-spin{display:inline-block;width:1em;height:1em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:xhsSpin .8s linear infinite;vertical-align:-.14em}'
        + '.cp-bilingual-original{color:inherit}'
        + '.cp-bilingual-toggle{display:inline-block;margin:0 5px;padding:1px 7px;border-radius:999px;border:1px solid rgba(0,0,0,.14);background:rgba(255,255,255,.72);color:#8a858f;font-size:.86em;line-height:1.5;cursor:pointer;user-select:none;white-space:nowrap;vertical-align:baseline}'
        + '.cp-bilingual--light .cp-bilingual-toggle{border-color:rgba(255,255,255,.45);background:rgba(0,0,0,.35);color:rgba(255,255,255,.85)}'
        + '.cp-bilingual-toggle:hover{color:#ff2442;border-color:#ff2442}'
        + '.cp-bilingual--light .cp-bilingual-toggle:hover{color:#fff;background:rgba(255,36,66,.55)}'
        + '.cp-bilingual-translation{color:#8a858f}'
        + '.cp-bilingual--light .cp-bilingual-translation{color:rgba(255,255,255,.82)}'
        + '.cp-bilingual-inline-separator{display:inline}'
        + '.cp-bilingual-divider{display:block;height:1px;margin:6px 0;background:rgba(0,0,0,.1)}'
        + '.cp-bilingual--light .cp-bilingual-divider{background:rgba(255,255,255,.28)}'
        + '.xhs-toggle{position:relative;width:44px;height:26px;border-radius:999px;border:0;background:#ddd;padding:0;cursor:pointer;transition:background .18s;flex:none}'
        + '.xhs-toggle::after{content:"";position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:transform .18s}'
        + '.xhs-toggle.is-checked{background:#ff2442}'
        + '.xhs-toggle.is-checked::after{transform:translateX(18px)}'
        + '</style>'
        + '<section class="xhs-app cp-xhs-module" id="xhs-app">'
        +   '<header class="cp-xhs-appbar xhs-appbar" id="xhs-appbar">'
        // 首页左上角：参考真实小红的「气泡」图标（仅装饰，点击穿透；首页靠单击左上角返回主屏幕）
        +     '<span class="cp-xhs-home-bubble" id="xhs-home-bubble" aria-hidden="true">'
        +       '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.7 18.1a2.2 2.2 0 0 0 2.2 2.2H12a8.3 8.3 0 1 0-8.3-8.3z"/></svg>'
        +     '</span>'
        // 子页面（附近 / 消息）左上角返回键：图标改为图片里的气泡样式
        +     '<button type="button" class="back-btn cp-float-back" data-target="home-screen" aria-label="返回桌面">'
        +       '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.7 18.1a2.2 2.2 0 0 0 2.2 2.2H12a8.3 8.3 0 1 0-8.3-8.3z"/></svg>'
        +     '</button>'
        +     '<div class="cp-xhs-header-stack" id="xhs-header-titles"></div>'
        +     '<div class="cp-appbar-actions" id="xhs-appbar-actions">'
        // 首页右上角：放大镜搜索图标（与图片布局一致）
        +       '<button type="button" class="xhs-topbar-search" data-action="topbar-search" aria-label="搜索">'
        +         '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7.3"/><path d="M20.3 20.3l-4.2-4.2"/></svg>'
        +       '</button>'
        +     '</div>'
        +   '</header>'
        +   '<div class="cp-refresh-indicator cp-refresh-indicator--floating" id="xhs-busy-indicator" style="display:none" aria-live="polite">'
        +     '<span class="cp-refresh-indicator-text" id="xhs-busy-text"></span>'
        +     '<span class="cp-refresh-indicator-dots" aria-hidden="true"><i></i><i></i><i></i></span>'
        +   '</div>'
        +   '<main class="cp-xhs-body" id="xhs-body">'
        +     '<div class="cp-xhs-thread-screen xhs-dm-thread-screen" id="xhs-screen-dm" style="display:none"></div>'
        +     '<div class="cp-xhs-video-detail-screen xhs-video-detail-screen" id="xhs-screen-video" style="display:none"></div>'
        +     '<div class="cp-xhs-scroll cp-xhs-scroll--detail xhs-detail-page" id="xhs-screen-detail" style="display:none"></div>'
        +     '<div class="cp-xhs-scroll" id="xhs-screen-main" style="display:none">'
        +       '<section class="cp-xhs-home" id="xhs-pane-home" style="display:none"></section>'
        +       '<section class="cp-xhs-home" id="xhs-pane-video" style="display:none"></section>'
        +       '<section class="cp-xhs-panel cp-xhs-message-page xhs-message-page" id="xhs-pane-messages" style="display:none"></section>'
        +       '<section class="cp-xhs-profile xhs-profile" id="xhs-pane-profile" style="display:none"></section>'
        +     '</div>'
        +   '</main>'
        +   '<div class="xhs-comment-dismiss-layer" id="xhs-comment-dismiss-layer" data-action="comment-composer-dismiss" aria-hidden="true" style="display:none"></div>'
        +   '<nav class="cp-xhs-tabbar xhs-tabbar" id="xhs-tabbar" aria-label="小红书导航"></nav>'
        +   '<!-- 设置：整页展示（从「我的」左上角菜单 → 设置 进入），覆盖在顶栏/底栏之上 -->'
        +   '<section class="xhs-settings-page" id="xhs-settings-page" role="dialog" aria-modal="true" aria-label="小红书设置" style="display:none"></section>'
        +   '<!-- 角色个人主页：从「我的 → 关注 / 粉丝」列表点击角色进入 -->'
        +   '<section class="xhs-character-page" id="xhs-character-page" role="dialog" aria-modal="true" aria-label="角色主页" style="display:none"></section>'
        +   '<!-- 笔记分享：底部「分享至」弹层 + 微信好友全屏选择 -->'
        +   '<div class="xhs-share-layer" id="xhs-share-layer" style="display:none"></div>'
        +   '<div class="xhs-profile-drawer-backdrop" id="xhs-profile-drawer" style="display:none">'
        +     '<aside class="xhs-profile-drawer" id="xhs-profile-drawer-panel" role="dialog" aria-modal="true" aria-label="菜单"></aside>'
        +   '</div>'
        +   '<div class="xhs-modal-backdrop" id="xhs-modal-publish" style="display:none">'
        +     '<section class="xhs-publish-sheet" id="xhs-publish-sheet"></section>'
        +   '</div>'
        +   '<div class="xhs-modal-backdrop" id="xhs-modal-profile" style="display:none">'
        +     '<section class="xhs-profile-edit-sheet" id="xhs-profile-sheet"></section>'
        +   '</div>'
        +   '<div class="xhs-modal-backdrop" id="xhs-modal-confirm" style="display:none">'
        +     '<section class="xhs-confirm-sheet" id="xhs-confirm-sheet" role="dialog" aria-modal="true"></section>'
        +   '</div>'
        +   '<div class="xhs-modal-backdrop" id="xhs-modal-list" style="display:none">'
        +     '<section class="xhs-profile-list-sheet" id="xhs-profile-list-sheet" role="dialog" aria-modal="true"></section>'
        +   '</div>'
        +   '<input type="file" accept="image/*" multiple id="xhs-publish-file-input" hidden />'
        +   '<input type="file" accept="video/*" id="xhs-publish-video-input" hidden />'
        +   '<input type="file" accept="image/*" id="xhs-cover-file-input" hidden />'
        +   '<input type="file" accept="image/*" id="xhs-avatar-file-input" hidden />'
        +   '<input type="file" accept="image/*" multiple id="xhs-library-file-input" hidden />'
        + '</section>';

    screen.innerHTML = html;
}

injectXiaohongshuHTML();
