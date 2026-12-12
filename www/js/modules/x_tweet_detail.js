// X社交 APP：帖子详情页（评论区）全屏化
// ① 隐藏首页顶栏，页面占满全屏，底部保留导航栏
// ② 顶部返回图标（被通配 back-btn 隐藏规则误伤，这里放行并贴到左上角）
// ③ 标题「帖子」居中，顶栏去掉底色与分隔线，避开状态栏
// ④ 回复输入框抬到底栏上方，做成胶囊输入条
// ⑤ 评论与回复：双方头像之间画一条连接线（真 X 的父子线程线）
(() => {
    const STYLE_ID = 'x-tweet-detail-style';
    const NAV_H = 68;

    const css = [
        /* 全屏：让位首页顶栏 */
        '#x-social-screen.x-on-tweet-detail{ background:#000 !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-top-bar{ display:none !important; }',
        '#x-social-screen.x-on-tweet-detail > .x-bottom-nav{ display:flex !important; }',
        '#x-social-screen.x-on-tweet-detail .x-pages-container{ background:#000 !important; }',
        '#x-social-screen.x-on-tweet-detail #x-tweet-detail-page{ background:#000 !important; }',

        /* 顶栏：透明、无横线、避开状态栏，标题居中 */
        '#x-social-screen #x-tweet-detail-page .tweet-detail-header{',
        '    background:transparent !important; backdrop-filter:none !important; -webkit-backdrop-filter:none !important;',
        '    border-bottom:none !important; padding:44px 15px 8px !important; position:sticky !important; top:0;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-header > div:first-child{',
        '    position:absolute !important; left:15px !important; top:44px !important; margin:0 !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-header > div:last-child{',
        '    position:absolute !important; right:15px !important; top:44px !important; margin:0 !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-header span{',
        '    display:block !important; width:100% !important; text-align:center !important;',
        '    font-size:calc(17px * var(--app-font-scale, 1)) !important; font-weight:700 !important; color:#fff !important;',
        '}',
        /* 返回图标：通配 [class*="back-btn"] 会把它 display:none，这里用更高优先级放行 */
        '#x-social-screen #x-tweet-detail-page .tweet-detail-back-btn{',
        '    display:inline-flex !important; align-items:center; justify-content:center;',
        '    width:30px; height:30px; margin:0 !important; cursor:pointer;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-detail-back-btn svg{ width:22px !important; height:22px !important; fill:#fff !important; }',

        /* 主贴与评论：作者行保持一行 */
        '#x-social-screen #x-tweet-detail-page .tweet-user-info{ flex-wrap:nowrap !important; overflow:hidden !important; min-width:0 !important; }',
        '#x-social-screen #x-tweet-detail-page .tweet-user-name{',
        '    white-space:nowrap !important; overflow:hidden !important; text-overflow:ellipsis !important;',
        '    flex:0 1 auto !important; min-width:0 !important;',
        '}',
        '#x-social-screen #x-tweet-detail-page .tweet-user-handle,',
        '#x-social-screen #x-tweet-detail-page .tweet-time{ flex:0 0 auto !important; white-space:nowrap !important; }',

        /* 评论区：去掉包裹边框，条目之间不留横线 */
        '#x-social-screen #detail-comments-container > div{ border:none !important; }',
        '#x-social-screen #x-tweet-detail-page .comment-item{ position:relative; }',

        /* 父子线程线：脚本按实测坐标插入 .x-thread-v / .x-thread-h 两段 */
        '#x-social-screen #x-tweet-detail-page .x-thread-v,',
        '#x-social-screen #x-tweet-detail-page .x-thread-h{',
        '    position:absolute; width:2px; background:rgba(255,255,255,.24); border-radius:2px; pointer-events:none;',
        '}',
        '#x-social-screen #x-tweet-detail-page .x-thread-h{ height:2px; width:auto; }',

        /* 回复输入条：抬到底栏上方，胶囊样式 */
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area{',
        '    bottom:' + NAV_H + 'px !important; background:#000 !important; border-top:none !important;',
        '    padding:8px 15px 10px !important;',
        '}',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area textarea#detail-comment-input{',
        '    background:rgba(255,255,255,.07) !important; border:1px solid rgba(255,255,255,.14) !important;',
        '    border-radius:20px !important; padding:9px 14px !important; min-height:38px !important;',
        '    font-size:calc(15px * var(--app-font-scale, 1)) !important;',
        '}',
        '#x-social-screen.x-on-tweet-detail .detail-comment-input-area #detail-comment-user-avatar{',
        '    width:32px !important; height:32px !important;',
        '}',
        /* 日间模式 */
        '.day-mode #x-social-screen.x-on-tweet-detail{ background:#fff !important; }',
        '.day-mode #x-social-screen.x-on-tweet-detail #x-tweet-detail-page,',
        '.day-mode #x-social-screen.x-on-tweet-detail .x-pages-container{ background:#fff !important; }',
        '.day-mode #x-social-screen #x-tweet-detail-page .tweet-detail-header span{ color:#0f1419 !important; }',
        '.day-mode #x-social-screen .tweet-detail-back-btn svg{ fill:#0f1419 !important; }',
        '.day-mode #x-social-screen #x-tweet-detail-page .comment-item.has-replies::after{ background:rgba(0,0,0,.18) !important; }',
        '.day-mode #x-social-screen.x-on-tweet-detail .detail-comment-input-area{ background:#fff !important; }',
        '.day-mode #x-social-screen.x-on-tweet-detail .detail-comment-input-area textarea#detail-comment-input{',
        '    background:rgba(0,0,0,.05) !important; border-color:rgba(0,0,0,.1) !important; color:#0f1419 !important;',
        '}'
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

    // 父评论头像 → 回复头像：竖段挂在父项、横段挂在每条回复项，坐标全部实测
    function drawThreads(pg) {
        const list = pg.querySelector('#detail-comments-container');
        if (!list) return;
        const kids = [...list.children];
        const avOf = (el) => el.querySelector('.tweet-avatar');
        kids.forEach((el, i) => {
            const cls = el.classList;
            if (!cls) return;
            if (cls.contains('reply-item')) return;
            const old = el.querySelector(':scope > .x-thread-v');
            if (old) old.remove();
            const replies = [];
            for (let j = i + 1; j < kids.length; j++) {
                if (kids[j].classList && kids[j].classList.contains('reply-item')) replies.push(kids[j]);
                else break;
            }
            const pav = avOf(el);
            if (!replies.length || !pav) return;
            const er = el.getBoundingClientRect(), pr = pav.getBoundingClientRect();
            const cx = pr.left + pr.width / 2 - er.left;
            const last = avOf(replies[replies.length - 1]) || replies[replies.length - 1];
            const lr = last.getBoundingClientRect();
            const v = document.createElement('span');
            v.className = 'x-thread-v';
            v.style.left = Math.round(cx - 1) + 'px';
            v.style.top = Math.round(pr.bottom - er.top + 4) + 'px';
            v.style.height = Math.max(0, Math.round(lr.top + lr.height / 2 - pr.bottom - 4)) + 'px';
            el.appendChild(v);
            replies.forEach((rep) => {
                const rav = avOf(rep);
                if (!rav) return;
                const old2 = rep.querySelector(':scope > .x-thread-h');
                if (old2) old2.remove();
                const rr = rep.getBoundingClientRect(), ar = rav.getBoundingClientRect();
                const startX = cx + er.left - rr.left;
                const h = document.createElement('span');
                h.className = 'x-thread-h';
                h.style.left = Math.round(startX) + 'px';
                h.style.top = Math.round(ar.top + ar.height / 2 - rr.top - 1) + 'px';
                h.style.width = Math.max(0, Math.round((ar.left - rr.left) - startX)) + 'px';
                rep.appendChild(h);
            });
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
        if (on) drawThreads(pg);
        return true;
    }
    function boot() {
        if (!ensureStyle()) { /* 样式已在，继续做状态同步 */ }
        if (!sync()) return false;
        if (!boot.__obs) {
            boot.__obs = new MutationObserver(() => {
                if (queued) return;
                queued = true;
                requestAnimationFrame(() => { queued = false; sync(); });
            });
            const screen = document.getElementById('x-social-screen');
            boot.__obs.observe(screen, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
            setInterval(sync, 1200);
        }
        return true;
    }

    const t = setInterval(() => { if (boot()) clearInterval(t); }, 400);
})();
