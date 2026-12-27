// X社交 APP：帖子详情页（评论区）全屏化 + 参考图排版（2026-12-26）
// ① 顶部返回箭头 / 居中「帖子」/ 右侧三点
// ② 主贴：作者行（头像 + 昵称/@handle + 关注按钮）→ 正文 → 时间 · 日期 · 次查看 → 互动图标行（数字贴在图标旁）
// ③ 去掉「xx 转推 / xx 喜欢 / xx 书签」统计行和全部横线分隔线，只保留无边框的互动行
// ④ 评论区无分隔线，父子回复用左侧细线连接；底部胶囊回复条 + 五图标底栏
(() => {
    const STYLE_ID = 'x-tweet-detail-style';
    const NAV_H = 92;

    const GROK_SVG = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">'
        + '<circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="2.1"></circle>'
        + '<path d="M20.8 3.2L3.2 20.8" stroke="var(--x-bg-primary,#000)" stroke-width="5.6" stroke-linecap="round"></path>'
        + '<path d="M20.8 3.2L3.2 20.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"></path>'
        + '</svg>';
    const DOTS_SVG = '<svg class="xd-more" viewBox="0 0 24 24" aria-hidden="true" style="width:24px;height:24px;fill:#eff3f4">'
        + '<g><circle cx="5" cy="12" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="19" cy="12" r="2"></circle></g>'
        + '</svg>';
    const HOME_PATH = 'M21.591 7.146l-9.071-5.99c-.316-.21-.724-.21-1.04 0l-9.071 5.99c-.26.173-.409.456-.409.757v13.183c0 .502.418.913.929.913h6.638c.511 0 .929-.41.929-.913v-7.28h4.008v7.28c0 .502.418.913.929.913h6.64c.51 0 .928-.41.928-.913V7.904c0-.301-.158-.584-.408-.758z';
    const CHAT_PATH = 'M1.751 10c0-4.42 3.584-8.005 8.005-8.005h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.005zm8.005-6.005c-3.317 0-6.005 2.69-6.005 6.005 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z';
    const BACK_SVG = '<svg class="xd-back" viewBox="0 0 24 24" aria-hidden="true">'
        + '<path d="M15 4.5 7.5 12l7.5 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></path>'
        + '</svg>';

    const css = [
        /* 全屏：让位首页顶栏 */
        '#x-social-screen.x-on-tweet-detail{ background:#000 !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-top-bar{ display:none !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav{ display:flex !important; background:#000 !important; }',
        '#x-social-screen.x-on-tweet-detail .x-pages-container{ background:#000 !important; }',
        '#x-social-screen.x-on-tweet-detail #x-tweet-detail-page{ background:#000 !important; }',

        /* 顶栏：透明、无横线，图标位置和参考图对齐（中心 y≈80.5） */
        '#x-social-screen #x-tweet-detail-page .tweet-detail-header{',
        '    background:rgba(0,0,0,.86) !important; backdrop-filter:blur(12px) !important; -webkit-backdrop-filter:blur(12px) !important;',
        '    border-bottom:none !important; padding:62px 16px 10px !important; box-sizing:border-box !important;',
        '    position:sticky !important; top:0 !important; z-index:20 !important; min-height:108px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-header > div:first-child{',
        '    position:static !important; margin:0 !important; display:flex !important; align-items:center !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-header > div:last-child{',
        '    position:absolute !important; right:18px !important; top:62.5px !important; margin:0 !important;',
        '    width:36px !important; height:36px !important; display:flex !important; align-items:center !important; justify-content:center !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-header > div:first-child > span{',
        '    position:absolute !important; left:50% !important; top:62px !important; transform:translateX(-50%) !important;',
        '    display:block !important; width:max-content !important; height:36px !important; line-height:36px !important;',
        '    text-align:center !important; font-size:calc(16.5px * var(--app-font-scale, 1)) !important; font-weight:700 !important;',
        '    color:#eff3f4 !important; pointer-events:none !important;',
        '}',
        /* 返回箭头：通配 [class*="back-btn"] 会把它 display:none，这里用更高优先级放行 */
        '#x-social-screen #x-tweet-detail-page .tweet-detail-back-btn{',
        '    display:inline-flex !important; align-items:center !important; justify-content:center !important;',
        '    width:36px !important; height:36px !important; margin:0 0 0 -4px !important; position:relative !important; top:1px !important; cursor:pointer !important; color:#eff3f4 !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-back-btn svg{ width:24px !important; height:24px !important; fill:none !important; stroke:currentColor !important; }',
        '#x-social-screen #x-tweet-detail-page #reroll-replies-btn{ width:36px !important; height:36px !important; display:flex !important; align-items:center !important; justify-content:center !important; }',

        /* 主贴：去掉统计行和多余分隔线 */
        '#x-social-screen #x-tweet-detail-page .tweet-detail-item{ padding:17px 16px 0 9px !important; }',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-item > .x-d-author{',
        '    display:flex !important; align-items:center !important; gap:8px !important; margin:0 0 22px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-author > img{',
        '    width:48px !important; height:48px !important; border-radius:50% !important; object-fit:cover !important; flex:0 0 48px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-author > div{ flex:1 1 auto !important; min-width:0 !important; }',
        '#x-social-screen #x-tweet-detail-page .x-d-author > div > div:first-child > span{',
        '    color:#eff3f4 !important; font-weight:700 !important; font-size:calc(17px * var(--app-font-scale, 1)) !important; line-height:20px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-author > div > div:last-child{',
        '    color:#71767b !important; font-size:calc(15px * var(--app-font-scale, 1)) !important; line-height:20px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-follow-btn{',
        '    flex:0 0 auto !important; align-self:flex-start !important; margin:2px 2px 0 0 !important; height:24px !important; min-width:50px !important; padding:0 10px !important; box-sizing:border-box !important;',
        '    border:none !important; border-radius:999px !important; background:#eff3f4 !important; color:#0f1419 !important;',
        '    font-family:inherit !important; font-size:calc(13px * var(--app-font-scale, 1)) !important; font-weight:700 !important; line-height:24px !important;',
        '    text-align:center !important; cursor:pointer !important; white-space:nowrap !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-follow-btn.is-following{',
        '    background:transparent !important; color:#eff3f4 !important; border:1px solid #536471 !important; line-height:22px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-text{',
        '    color:#eff3f4 !important; font-size:calc(17px * var(--app-font-scale, 1)) !important; line-height:1.4 !important;',
        '    margin:0 0 30px !important; padding:0 !important; word-break:break-word !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-metarow{ margin:0 0 11px !important; padding:0 !important; display:block !important; }',
        '#x-social-screen #x-tweet-detail-page .x-d-meta{',
        '    display:flex !important; align-items:center !important; flex-wrap:wrap !important; gap:5px !important;',
        '    color:#71767b !important; font-size:calc(15px * var(--app-font-scale, 1)) !important; line-height:20px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-meta > span{',
        '    color:#71767b !important; font-size:calc(15px * var(--app-font-scale, 1)) !important; font-weight:400 !important; line-height:20px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-meta #tweet-detail-views{ color:#eff3f4 !important; font-weight:700 !important; }',
        '#x-social-screen #x-tweet-detail-page .x-d-meta .x-d-dot{ margin:0 !important; }',
        /* 原来独立的「转推 / 喜欢 / 书签」统计行：隐藏，只留数据给互动行用 */
        '#x-social-screen #x-tweet-detail-page #tweet-detail-stats{ display:none !important; border:none !important; padding:0 !important; margin:0 !important; }',
        /* 互动图标行 */
        '#x-social-screen #x-tweet-detail-page .x-d-actions{',
        '    display:flex !important; align-items:center !important; justify-content:space-between !important;',
        '    padding:0 1px 6px !important; margin:0 -4px 0 0 !important; gap:0 !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-actions .tweet-action{',
        '    display:inline-flex !important; align-items:center !important; justify-content:center !important;',
        '    padding:6px 0 !important; gap:4px !important; border-radius:999px !important;',
        '    flex:0 0 auto !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-actions .tweet-action svg.action-icon{ width:20px !important; height:20px !important; }',
        '#x-social-screen #x-tweet-detail-page .x-d-actions .x-d-act-count{',
        '    color:#71767b !important; font-size:calc(14px * var(--app-font-scale, 1)) !important; font-weight:400 !important; line-height:20px !important; white-space:nowrap !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-d-actions .x-d-act-count.is-zero{ display:none !important; }',
        '#x-social-screen #x-tweet-detail-page .x-d-actions .tweet-action.like .heart-container{ width:20px !important; height:20px !important; flex:0 0 20px !important; }',

        /* 互动行下方不要分隔线，评论直接接在下面 */
        '#x-social-screen #x-tweet-detail-page .x-d-comments-wrap{',
        '    border-top:none !important; border-bottom:none !important; background:#000 !important;',
        '}',

        /* 评论区：无分隔线，条目紧凑 */
        '#x-social-screen #detail-comments-container{ padding:0 0 84px 0 !important; background:#000 !important; }',
        '#x-social-screen #detail-comments-container > div{ border:none !important; border-bottom:none !important; box-shadow:none !important; }',
        '#x-social-screen #x-tweet-detail-page .comment-item{',
        '    position:relative !important; display:flex !important; align-items:flex-start !important; gap:8px !important;',
        '    padding:11px 16px 4px 9px !important; margin:0 !important; background:#000 !important; box-sizing:border-box !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-item.reply-item{',
        '    padding:4px 16px 4px 9px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-item > .tweet-avatar{',
        '    width:48px !important; height:48px !important; border-radius:50% !important; object-fit:cover !important; flex:0 0 48px !important; margin:0 !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-main{ flex:1 1 auto !important; min-width:0 !important; }',
        '#x-social-screen #x-tweet-detail-page .comment-user-info{',
        '    display:flex !important; align-items:center !important; gap:4px !important; flex-wrap:nowrap !important; overflow:hidden !important;',
        '    margin:0 !important; line-height:20px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-user-info .tweet-user-name{',
        '    color:#eff3f4 !important; font-weight:700 !important; font-size:calc(15px * var(--app-font-scale, 1)) !important; line-height:20px !important;',
        '    white-space:nowrap !important; overflow:hidden !important; text-overflow:ellipsis !important; flex:0 1 auto !important; min-width:0 !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-user-info .tweet-user-handle,',
        '#x-social-screen #x-tweet-detail-page .comment-user-info .tweet-time{',
        '    color:#71767b !important; font-size:calc(15px * var(--app-font-scale, 1)) !important; line-height:20px !important;',
        '    flex:0 0 auto !important; white-space:nowrap !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-content{',
        '    color:#eff3f4 !important; font-size:calc(15px * var(--app-font-scale, 1)) !important; line-height:20px !important;',
        '    margin:2px 0 0 !important; word-break:break-word !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-content .reply-to{ color:#1d9bf0 !important; margin-right:4px !important; }',
        '#x-social-screen #x-tweet-detail-page .comment-actions{',
        '    display:flex !important; align-items:center !important; justify-content:space-between !important;',
        '    margin:8px 0 0 !important; gap:2px !important; max-width:100% !important; overflow-x:hidden !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-actions .comment-action{',
        '    gap:2px !important; font-size:calc(12px * var(--app-font-scale, 1)) !important; line-height:16px !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .comment-actions .comment-action svg.action-icon{ width:15px !important; height:15px !important; }',
        '#x-social-screen #x-tweet-detail-page .comment-actions .comment-action span{ font-size:calc(12px * var(--app-font-scale, 1)) !important; line-height:16px !important; }',
        '#x-social-screen #x-tweet-detail-page .comment-actions .comment-action > span.x-c-zero{ display:none !important; }',

        /* 评论线程线：所有头像都在同一列，脚本在相邻头像之间画竖线连起来 */
        '#x-social-screen #x-tweet-detail-page .x-thread-v{',
        '    position:absolute !important; width:1.5px !important; background:rgba(255,255,255,.22) !important; border-radius:2px !important; pointer-events:none !important; z-index:1 !important;',
        '}',

        /* 回复输入条：像参考图一样只是一条圆角胶囊，点开才展开工具行 */
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area{',
        '    bottom:' + NAV_H + 'px !important; background:#000 !important; border-top:none !important;',
        '    padding:8px 9px 0 !important; box-sizing:border-box !important; z-index:15 !important;',
        '}',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area > div{ display:block !important; max-width:100% !important; }',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area #detail-comment-user-avatar{ display:none !important; }',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area > div > div{ width:100% !important; flex:none !important; }',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area textarea#detail-comment-input{',
        '    display:block !important; width:100% !important; box-sizing:border-box !important;',
        '    min-height:35px !important; height:35px !important; max-height:100px !important;',
        '    padding:6px 13px !important; border:none !important; border-radius:17.5px !important;',
        '    background:#202327 !important; color:#eff3f4 !important; font-family:inherit !important;',
        '    font-size:calc(16px * var(--app-font-scale, 1)) !important; line-height:23px !important; resize:none !important; outline:none !important;',
        '}',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area textarea#detail-comment-input::placeholder{ color:#71767b !important; opacity:1 !important; }',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area textarea#detail-comment-input + div{ display:none !important; }',
        /* 点开输入框：展开头像、图片/表情工具和回复按钮 */
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area:focus-within{ padding:10px 12px !important; }',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area:focus-within > div{ display:flex !important; align-items:flex-start !important; gap:10px !important; }',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area:focus-within #detail-comment-user-avatar{ display:block !important; width:32px !important; height:32px !important; margin-top:3px !important; }',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area:focus-within > div > div{ width:auto !important; flex:1 1 auto !important; min-width:0 !important; }',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area:focus-within textarea#detail-comment-input{',
        '    height:auto !important; min-height:38px !important; border-radius:19px !important; padding:8px 14px !important;',
        '}',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area:focus-within textarea#detail-comment-input + div{',
        '    display:flex !important; align-items:center !important; justify-content:space-between !important; margin-top:8px !important;',
        '}',
        /* 点开输入时输入区变高，需要把底栏图标压在最底部（未展开时 92px 含底部留白） */
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area:focus-within{ margin-bottom:0 !important; }',

        /* 底部导航：参考图底部留白（图标行高于底边），详情页显示 5 个图标：首页 / 搜索 / Grok / 通知 / 消息 */
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav{ padding:0 0 26px !important; height:' + NAV_H + 'px !important; min-height:' + NAV_H + 'px !important; box-sizing:border-box !important; align-items:center !important; justify-content:space-around !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav .x-nav-item{ padding:5px 15px !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav .x-nav-item svg{ width:24px !important; height:24px !important; fill:#eff3f4 !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav .x-nav-item.active svg{ fill:#eff3f4 !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav .nav-highlight{ display:none !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav #home-notification-dot{ display:block !important; top:3px !important; right:16px !important; width:6px !important; height:6px !important; border:none !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav [id$="-notification-dot"]:not(#home-notification-dot){ display:none !important; }',
        '#x-social-screen > .x-bottom-nav > .x-nav-item:nth-child(1){ order:1; }',
        '#x-social-screen > .x-bottom-nav > .x-nav-item:nth-child(2){ order:2; }',
        '#x-social-screen > .x-bottom-nav > .x-nav-item:nth-child(3){ order:4; }',
        '#x-social-screen > .x-bottom-nav > .x-nav-item:nth-child(4){ order:5; }',
        '#x-social-screen > .x-bottom-nav > .x-grok-nav-item{',
        '    display:none; order:3; position:relative; align-items:center; justify-content:center; padding:5px 15px; cursor:pointer; color:#eff3f4;',
        '}',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav > .x-grok-nav-item{ display:flex !important; }',
        '#x-social-screen > .x-bottom-nav > .x-grok-nav-item svg{ width:24px; height:24px; display:block; }',

        /* 日间模式 */
        '#x-social-screen.x-theme-light.x-on-tweet-detail{ background:#fff !important; }',
        '#x-social-screen.x-theme-light.x-on-tweet-detail #x-tweet-detail-page,',
        '#x-social-screen.x-theme-light.x-on-tweet-detail .x-pages-container{ background:#fff !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .tweet-detail-header{ background:rgba(255,255,255,.88) !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .tweet-detail-header > div:first-child > span{ color:#0f1419 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .tweet-detail-back-btn{ color:#0f1419 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page #reroll-replies-btn svg{ fill:#0f1419 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-author > div > div:first-child > span{ color:#0f1419 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-author > div > div:last-child{ color:#536471 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-follow-btn{ background:#0f1419 !important; color:#fff !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-follow-btn.is-following{ background:transparent !important; color:#0f1419 !important; border-color:#cfd9de !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-text{ color:#0f1419 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-meta > span,',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-meta #tweet-detail-views{ color:#536471 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-meta #tweet-detail-views{ color:#0f1419 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-actions .x-d-act-count{ color:#536471 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-d-comments-wrap{ border-top:none !important; background:#fff !important; }',
        '#x-social-screen.x-theme-light #detail-comments-container{ background:#fff !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .comment-item{ background:#fff !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .comment-user-info .tweet-user-name{ color:#0f1419 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .comment-user-info .tweet-user-handle,',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .comment-user-info .tweet-time{ color:#536471 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .comment-content{ color:#0f1419 !important; }',
        '#x-social-screen.x-theme-light #x-tweet-detail-page .x-thread-v{ background:rgba(15,20,25,.2) !important; }',
        '#x-social-screen.x-theme-light.x-on-tweet-detail .detail-comment-input-area{ background:#fff !important; }',
        '#x-social-screen.x-theme-light.x-on-tweet-detail .detail-comment-input-area textarea#detail-comment-input{',
        '    background:#eff3f4 !important; color:#0f1419 !important;',
        '}',
        '#x-social-screen.x-theme-light.x-on-tweet-detail > .x-bottom-nav{ background:#fff !important; }',
        '#x-social-screen.x-theme-light.x-on-tweet-detail > .x-bottom-nav .x-nav-item svg,',
        '#x-social-screen.x-theme-light.x-on-tweet-detail > .x-bottom-nav .x-nav-item.active svg{ fill:#0f1419 !important; }',
        '#x-social-screen.x-theme-light > .x-bottom-nav > .x-grok-nav-item{ color:#0f1419; }'
    ].join('\n');

    function ensureStyle() {
        if (document.getElementById(STYLE_ID)) return false;
        const s = document.createElement('style');
        s.id = STYLE_ID;
        s.textContent = css;
        document.head.appendChild(s);
        return true;
    }

    const detailPage = () => {
        const screen = document.getElementById('x-social-screen');
        const pg = document.getElementById('x-tweet-detail-page');
        if (!screen || !pg) return null;
        if (!screen.classList.contains('active')) return null;
        if (getComputedStyle(pg).display === 'none') return null;
        return pg;
    };

    function fmtCount(val) {
        const n = Math.max(0, Math.round(Number(String(val == null ? '' : val).replace(/[,，\s]/g, '')) || 0));
        if (n >= 10000) return (n / 10000).toFixed(1) + '万';
        if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
        return String(n);
    }

    // 底部导航插入 Grok 图标（追加在末尾，CSS order 排到第 3 位，不影响 switchXPage 的原索引）
    function ensureNav(screen) {
        const nav = screen && screen.querySelector(':scope > .x-bottom-nav');
        if (!nav || nav.querySelector('.x-grok-nav-item')) return;
        const g = document.createElement('div');
        g.className = 'x-grok-nav-item';
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', 'Grok');
        g.innerHTML = GROK_SVG;
        g.addEventListener('click', (e) => {
            e.stopPropagation();
            try { if (typeof window.showXToast === 'function') window.showXToast('Grok 开发中', 'info'); } catch (err) { }
        });
        nav.appendChild(g);
    }

    // 首页和消息图标换成参考图里的实心小房子 / 圆气泡
    function decorateNavIcons(screen) {
        const nav = screen && screen.querySelector(':scope > .x-bottom-nav');
        if (!nav) return;
        const items = [...nav.querySelectorAll(':scope > .x-nav-item')];
        const home = items[0] && items[0].querySelector('svg');
        if (home && !home.querySelector('path[d^="M21.591"]')) {
            home.innerHTML = '<g><path d="' + HOME_PATH + '"></path></g>';
        }
        const msg = items[3] && items[3].querySelector('svg');
        if (msg && !msg.querySelector('path[d^="M1.751"]')) {
            msg.innerHTML = '<g><path d="' + CHAT_PATH + '"></path></g>';
        }
    }

    function decorateHeader(pg) {
        const back = pg.querySelector('.tweet-detail-back-btn');
        if (back && !back.querySelector('svg.xd-back')) {
            back.innerHTML = BACK_SVG;
        }
        const more = pg.querySelector('#reroll-replies-btn');
        if (more && !more.querySelector('svg.xd-more')) {
            more.innerHTML = DOTS_SVG;
            more.setAttribute('title', '更多选项');
        }
    }

    // 评论里数量为 0 的数字隐藏（和参考图一致：只有 0 条回复/0 赞/0 转推时不显示数字）
    function syncCommentZeros(pg) {
        pg.querySelectorAll('.comment-actions .comment-action > span').forEach((sp) => {
            if (!sp || sp.closest('.reply-input-container')) return;
            const isZero = /^0+$/.test((sp.textContent || '').trim());
            if (sp.classList.contains('x-c-zero') !== isZero) sp.classList.toggle('x-c-zero', isZero);
        });
    }

    // 把主贴重排成参考图结构：作者行+关注按钮 / 正文 / 时间·日期·次查看 / 互动图标行（数字贴图标）
    function decorateMain(pg) {
        const item = pg.querySelector('.tweet-detail-item');
        if (!item) return;
        const container = pg.querySelector('#tweet-detail-container');
        const tid = (container && container.getAttribute('data-tweet-id')) || '';
        if (item.dataset.xdFor === tid && item.dataset.xdReady === '1') return;

        const kids = [...item.children];
        const author = kids.find(el => el.querySelector(':scope > img'));
        const metaOuter = kids.find(el => el.querySelector('#tweet-detail-views')) || null;
        const metaInner = metaOuter ? metaOuter.querySelector('div') : null;
        const actions = kids.find(el => el.querySelector(':scope > .tweet-action'));
        const stats = item.querySelector('#tweet-detail-stats');

        if (author) {
            author.classList.add('x-d-author');
            if (!author.querySelector(':scope > .x-d-follow-btn')) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'x-d-follow-btn';
                btn.textContent = '关注';
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const on = btn.classList.toggle('is-following');
                    btn.textContent = on ? '正在关注' : '关注';
                });
                author.appendChild(btn);
            }
        }
        if (metaOuter && metaOuter.previousElementSibling && metaOuter.previousElementSibling !== author) {
            metaOuter.previousElementSibling.classList.add('x-d-text');
        }
        if (metaOuter && metaInner) {
            metaOuter.classList.add('x-d-metarow');
            const rawTs = ((metaInner.querySelector('span') || {}).textContent || '').trim();
            let time = '', date = '';
            const m = rawTs.match(/(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2}:\d{2})/);
            if (m) {
                time = m[4];
                date = m[1] + '/' + String(m[2]).padStart(2, '0') + '/' + String(m[3]).padStart(2, '0');
            }
            let viewsEl = metaInner.querySelector('#tweet-detail-views');
            let labelEl = metaInner.querySelector('#tweet-detail-views-label');
            if (!viewsEl) {
                viewsEl = document.createElement('span');
                viewsEl.id = 'tweet-detail-views';
                viewsEl.textContent = '0';
            }
            if (!labelEl) {
                labelEl = document.createElement('span');
                labelEl.id = 'tweet-detail-views-label';
            }
            labelEl.textContent = '次查看';
            const meta = document.createElement('div');
            meta.className = 'x-d-meta';
            const dot = () => {
                const d = document.createElement('span');
                d.className = 'x-d-dot';
                d.textContent = '·';
                meta.appendChild(d);
            };
            const ts = document.createElement('span');
            ts.className = 'x-d-meta-time';
            if (time && date) {
                ts.textContent = time;
                meta.appendChild(ts);
                dot();
                const dt = document.createElement('span');
                dt.className = 'x-d-meta-date';
                dt.textContent = date;
                meta.appendChild(dt);
                dot();
            } else {
                ts.textContent = rawTs;
                meta.appendChild(ts);
                dot();
            }
            meta.appendChild(viewsEl);
            meta.appendChild(labelEl);
            metaOuter.innerHTML = '';
            metaOuter.appendChild(meta);
        }
        if (stats) stats.classList.add('x-d-stats-hidden');

        if (actions) {
            actions.classList.add('x-d-actions');
            ['comment', 'retweet', 'like', 'bookmark'].forEach((kind) => {
                const act = actions.querySelector(':scope > .tweet-action.' + kind);
                if (!act) return;
                let cnt = act.querySelector(':scope > .x-d-act-count');
                if (!cnt) {
                    cnt = document.createElement('span');
                    cnt.className = 'x-d-act-count';
                    cnt.dataset.kind = kind;
                    act.appendChild(cnt);
                }
            });
        }

        const wrap = container ? container.nextElementSibling : null;
        if (wrap && wrap.querySelector && wrap.querySelector('#detail-comments-container')) {
            wrap.classList.add('x-d-comments-wrap');
        }

        item.dataset.xdFor = tid;
        item.dataset.xdReady = '1';
        syncCounts(pg);
    }

    function syncCounts(pg) {
        const item = pg.querySelector('.tweet-detail-item');
        if (!item) return;
        const stats = item.querySelector('#tweet-detail-stats');
        const vals = {};
        if (stats && stats.children) {
            const get = (i) => {
                const row = stats.children[i];
                const sp = row && row.querySelector('span');
                return sp ? sp.textContent : '';
            };
            vals.retweet = get(0);
            vals.like = get(1);
            vals.bookmark = get(2);
        }
        let comments = '';
        try {
            const cur = JSON.parse(sessionStorage.getItem('currentTweetData') || 'null');
            const n = cur && cur.stats ? Number(cur.stats.comments) : NaN;
            if (isFinite(n) && n >= 0) comments = n;
        } catch (e) { }
        const set = (kind, val) => {
            const el = item.querySelector(':scope > .x-d-actions > .tweet-action .x-d-act-count[data-kind="' + kind + '"]');
            if (!el) return;
            const raw = String(val == null ? '' : val).trim();
            const isZero = !raw || /^0+(\.0+)?[Kk万]?$/.test(raw);
            const txt = isZero ? '' : fmtCount(raw);
            const zero = isZero || txt === '0';
            if (el.textContent !== txt) el.textContent = txt;
            if (el.classList.contains('is-zero') !== zero) el.classList.toggle('is-zero', zero);
        };
        set('comment', comments);
        set('retweet', vals.retweet);
        set('like', vals.like);
        set('bookmark', vals.bookmark);
    }

    // 评论线程线：像 X 一样所有头像都在左边同一列，上一头像底部到下一回复头像顶部画一条竖线连起来
    const setStyle = (el, prop, val) => { if (el.style[prop] !== val) el.style[prop] = val; };
    function drawThreads(pg) {
        const list = pg.querySelector('#detail-comments-container');
        if (!list) return;
        const kids = [...list.children].filter(el => el.classList && el.classList.contains('comment-item'));
        const avOf = (el) => el.querySelector(':scope > .tweet-avatar');
        kids.forEach((el, i) => {
            const prev = kids[i - 1];
            const next = kids[i + 1];
            const isReply = el.classList.contains('reply-item');
            // 只有回复项接在评论/上一条回复后面时才连线，而且只有紧挨着的回复才属于同一串
            const connected = isReply && prev && prev.classList && prev.classList.contains('comment-item') && (prev.classList.contains('comment-item'));
            const prevAv = connected ? avOf(prev) : null;
            const av = avOf(el);
            const oldH = el.querySelector(':scope > .x-thread-h');
            if (oldH) oldH.remove();
            if (!connected || !prevAv || !av) {
                const stale = el.querySelector(':scope > .x-thread-v');
                if (stale) stale.remove();
                return;
            }
            const er = el.getBoundingClientRect(), ar = av.getBoundingClientRect(), pr = prevAv.getBoundingClientRect();
            let v = el.querySelector(':scope > .x-thread-v');
            if (!v) { v = document.createElement('span'); v.className = 'x-thread-v'; el.appendChild(v); }
            const cx = ar.left + ar.width / 2 - er.left;
            const top = pr.bottom - er.top + 3;
            const bottom = ar.top - er.top - 4;
            setStyle(v, 'left', Math.round(cx - 1) + 'px');
            setStyle(v, 'top', Math.round(top) + 'px');
            setStyle(v, 'height', Math.max(0, Math.round(bottom - top)) + 'px');
        });
    }

    let queued = false;
    function sync() {
        const pg = detailPage();
        const screen = document.getElementById('x-social-screen');
        if (!screen) return false;
        const on = !!pg;
        if (screen.classList.contains('x-on-tweet-detail') !== on) {
            screen.classList.toggle('x-on-tweet-detail', on);
        }
        if (on) {
            ensureNav(screen);
            decorateNavIcons(screen);
            decorateHeader(pg);
            decorateMain(pg);
            syncCounts(pg);
            syncCommentZeros(pg);
            drawThreads(pg);
        }
        return true;
    }
    function boot() {
        if (!ensureStyle()) { /* 样式已在，继续做状态同步 */ }
        if (!sync()) return false;
        if (!boot.__obs) {
            const screen = document.getElementById('x-social-screen');
            const obsOpts = { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] };
            const runSync = () => {
                queued = false;
                if (boot.__obs) { try { boot.__obs.disconnect(); } catch (e) {} }
                try { sync(); } catch (e) {}
                if (boot.__obs && screen && screen.isConnected) {
                    try { boot.__obs.observe(screen, obsOpts); } catch (e) {}
                }
            };
            boot.__obs = new MutationObserver(() => {
                if (queued) return;
                // 不在推文详情页、也没有残留详情态时，完全不做任何扫描
                if (!detailPage() && !screen.classList.contains('x-on-tweet-detail')) return;
                // 页面不可见时不跑
                try { if (screen.getClientRects().length === 0) return; } catch (e) {}
                queued = true;
                requestAnimationFrame(runSync);
            });
            boot.__obs.observe(screen, obsOpts);
            setInterval(() => {
                if (detailPage() || screen.classList.contains('x-on-tweet-detail')) runSync();
            }, 1200);
        }
        return true;
    }

    const t = setInterval(() => { if (boot()) clearInterval(t); }, 400);
})();