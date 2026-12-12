/* 记忆 App：主屏幕「记忆」→ 记忆档案夹
 * 每个角色一个档案夹卡片：左侧角色名 + 从角色档案(char.profile)摘取的信息行，
 * 右侧拍立得样式头像。点开档案夹 = 打开角色资料卡（总结页，openProfileCard）。
 * 不做：许愿瓶副标题、记忆星星计数、收录于时间（用户明确不要）。
 */
(function () {
    'use strict';

    const CSS = `
#memory-screen .mem-body { background:#fff; min-height:100%; padding-bottom:30px; }
#memory-screen .mem-head { display:flex; align-items:flex-end; gap:10px; padding:22px 18px 8px; }
#memory-screen .mem-title { font-size:calc(25px * var(--app-font-scale, 1)); font-weight:800; color:#111; white-space:nowrap; font-family:'Songti SC','Noto Serif SC','STSong',serif; letter-spacing:0.02em; }
#memory-screen .mem-en { font-size:calc(10px * var(--app-font-scale, 1)); color:#b8b8bc; letter-spacing:0.3em; padding:0 0 5px 11px; border-left:1px solid #e2e2e6; white-space:nowrap; }
#memory-screen .mem-count { margin-left:auto; background:#f2f2f4; color:#444; border-radius:16px; padding:6px 13px; font-size:calc(11.5px * var(--app-font-scale, 1)); white-space:nowrap; }
#memory-screen .mem-grid { display:grid; grid-template-columns:1fr 1fr; gap:26px 14px; padding:22px 16px 8px; }
/* 档案夹 = 正方形黑夹板 + 顶部长尾夹 + 一叠纸 + 右上角回形针拍立得 */
#memory-screen .mem-folder { position:relative; cursor:pointer; padding-top:15px; min-width:0; -webkit-tap-highlight-color:transparent; }
#memory-screen .mem-folder-body { position:relative; aspect-ratio:1/1; background:linear-gradient(165deg,#2b2b33,#141419); border:1px solid #0d0d11; border-radius:14px; padding:10px 10px 12px; box-shadow:0 7px 16px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.10); min-width:0; }
#memory-screen .mem-clip { position:absolute; top:-1px; left:50%; transform:translateX(-50%); width:74px; height:16px; background:linear-gradient(#3a3a43,#1b1b21); border:1px solid #0e0e12; border-radius:6px; box-shadow:0 3px 5px rgba(0,0,0,0.32); z-index:4; }
#memory-screen .mem-clip::after { content:''; position:absolute; left:11px; right:11px; top:5px; height:5px; border-radius:3px; background:linear-gradient(#0f0f13,#33333d); }
#memory-screen .mem-prong { position:absolute; top:-9px; width:13px; height:15px; border:2.5px solid #a8aab3; border-bottom:none; border-radius:6px 6px 0 0; background:linear-gradient(#f0f1f4,#bcbec7); box-shadow:0 1px 1px rgba(0,0,0,0.22); }
#memory-screen .mem-prong-l { left:calc(50% - 27px); transform:rotate(-6deg); }
#memory-screen .mem-prong-r { left:calc(50% + 14px); transform:rotate(6deg); }
#memory-screen .mem-paper { position:relative; height:100%; }
#memory-screen .mem-sheet { position:absolute; inset:0; background:#fffefb; border-radius:4px; box-shadow:0 1px 3px rgba(0,0,0,0.28); padding:12px 11px 10px; overflow:hidden; }
#memory-screen .mem-sheet::after { content:''; position:absolute; inset:0; pointer-events:none; background-image:linear-gradient(to right,rgba(190,190,198,0.11) 0 1px,transparent 1px),linear-gradient(to bottom,rgba(190,190,198,0.11) 0 1px,transparent 1px); background-size:15px 15px; }
#memory-screen .mem-sheet-back2 { position:absolute; inset:4px -3px -2px 4px; background:#f7f5ef; border-radius:4px; transform:rotate(-1.8deg); box-shadow:0 1px 2px rgba(0,0,0,0.22); }
#memory-screen .mem-sheet-back1 { position:absolute; inset:2px 1px 0 -2px; background:#fffdf7; border-radius:4px; transform:rotate(1.2deg); box-shadow:0 1px 2px rgba(0,0,0,0.20); }
/* 文字只占左半边，给右上角拍立得让位，避免被头像盖住 */
#memory-screen .mem-name { position:relative; z-index:1; max-width:42%; font-size:calc(12px * var(--app-font-scale, 1)); font-weight:700; color:#26262a; margin:0 0 5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
#memory-screen .mem-info { position:relative; z-index:1; max-width:42%; font-size:calc(9px * var(--app-font-scale, 1)); color:#8d8d92; line-height:1.5; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
#memory-screen .mem-info b { font-weight:600; color:#75757b; }
/* 拍立得：外框只撑白边，照片区自己定比例；头像走 background 而非 <img>，img 在定高盒里会被自身宽高比拽偏尺寸 */
#memory-screen .mem-photo { position:absolute; right:6px; top:14px; width:48%; background:#fff; padding:5px 5px 15px; box-shadow:0 4px 10px rgba(0,0,0,0.26); transform:rotate(4.5deg); z-index:3; }
#memory-screen .mem-photo-img { aspect-ratio:5 / 6; background:#f0f0f2 center/cover no-repeat; }
#memory-screen .mem-pclip { position:absolute; top:-11px; left:50%; margin-left:-6.5px; width:13px; height:24px; z-index:4; pointer-events:none; background-repeat:no-repeat; background-size:13px 24px, 13px 24px; background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 30'><path d='M4.6 26.4 V7.6 a3.4 3.4 0 0 1 6.8 0 V19.6' fill='none' stroke='%23a4a6b0' stroke-width='2.6' stroke-linecap='round'/><path d='M4.6 26.4 V7.6 a3.4 3.4 0 0 1 6.8 0 V19.6' fill='none' stroke='%23eef0f4' stroke-width='1' stroke-linecap='round'/></svg>"),url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 30'><path d='M11.4 22.6 V11.4 a3.1 3.1 0 0 0 -6.2 0 V24.4' fill='none' stroke='%23a4a6b0' stroke-width='2.5' stroke-linecap='round'/><path d='M11.4 22.6 V11.4 a3.1 3.1 0 0 0 -6.2 0 V24.4' fill='none' stroke='%23eef0f4' stroke-width='0.9' stroke-linecap='round'/></svg>"); }
#memory-screen .mem-empty { padding:60px 30px; text-align:center; color:#b8b8bc; font-size:calc(13px * var(--app-font-scale, 1)); }
`;

    // 样式只注一次
    if (!document.getElementById('memory-app-style')) {
        const st = document.createElement('style');
        st.id = 'memory-app-style';
        st.textContent = CSS;
        document.head.appendChild(st);
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    function folderHtml(char) {
        const p = char.profile || {};
        const info = [
            ['性格', p.personality],
            ['喜好', p.likes]
        ].filter(x => x[1]);
        const infoHtml = info.length
            ? info.map(x =>
                '<div class="mem-info"><b>' + esc(x[0]) + '：</b>' + esc(String(x[1]).slice(0, 40)) + '</div>'
            ).join('')
            : '<div class="mem-info">档案资料待…</div>';
        // 头像用背景图而不是 <img>：img 在定高容器里会被自身宽高比拽偏尺寸
        const cssUrl = s => String(s).replace(/["'() ]/g, c => '%' + c.charCodeAt(0).toString(16));
        const avatar = char.avatar ? 'background-image:url("' + cssUrl(char.avatar) + '")' : '';
        return '<div class="mem-folder" data-char="' + esc(char.id) + '" role="button">' +
            '<div class="mem-folder-body">' +
            '<div class="mem-clip"><i class="mem-prong mem-prong-l"></i><i class="mem-prong mem-prong-r"></i></div>' +
            '<div class="mem-paper">' +
            '<div class="mem-sheet-back2"></div>' +
            '<div class="mem-sheet-back1"></div>' +
            '<div class="mem-sheet">' +
            '<div class="mem-name">' + esc(char.remarkName || char.realName || '未命名') + '</div>' +
            infoHtml +
            '</div>' +
            '</div>' +
            '<div class="mem-photo"><span class="mem-pclip"></span><div class="mem-photo-img" style=\'' + avatar + '\'></div></div>' +
            '</div></div>';
    }

    function render() {
        const content = document.getElementById('memory-app-content');
        if (!content) return;
        const chars = (typeof db !== 'undefined' && db.characters) ? db.characters : [];
        let html = '<div class="mem-body">' +
            '<div class="mem-head">' +
            '<div class="mem-title">记忆档案夹</div>' +
            '<div class="mem-en">MEMORY</div>' +
            '<span class="mem-count">' + chars.length + ' 份档案</span>' +
            '</div>';
        if (chars.length) {
            html += '<div class="mem-grid">' + chars.map(folderHtml).join('') + '</div>';
        } else {
            html += '<div class="mem-empty">还没有档案</div>';
        }
        html += '</div>';
        content.innerHTML = html;
    }

    // 点击档案夹 → 角色资料卡（总结页）
    document.addEventListener('click', (e) => {
        const f = e.target.closest && e.target.closest('#memory-screen .mem-folder');
        if (!f) return;
        const charId = f.dataset.char;
        const char = (typeof db !== 'undefined' && db.characters) ? db.characters.find(c => c.id === charId) : null;
        if (!char) return;
        // 拦截默认行为，避免被其它委托当成入口跳到「我的档案」等页面
        e.preventDefault();
        if (typeof openProfileCard === 'function') openProfileCard(charId);
    });

    // 页面每次激活时重渲（数据可能变了）
    const screen = document.getElementById('memory-screen');
    if (screen) {
        new MutationObserver(() => {
            if (screen.classList.contains('active')) render();
        }).observe(screen, { attributes: true, attributeFilter: ['class'] });
        if (screen.classList.contains('active')) render();
    }

    window.MieMemoryApp = { render: render };
})();
