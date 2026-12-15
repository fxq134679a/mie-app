/* 记忆 App：主屏幕「记忆」→ 记忆档案夹
 * 每个角色一个档案夹卡片：左侧角色名 + 这个角色「总结」的条数与最近一条，
 * 右侧拍立得样式头像。点开档案夹 = 这个角色的总结列表（和微信 App 功能栏「总结」同一个页面）。
 * 不做：许愿瓶副标题、记忆星星计数、收录于时间（用户明确不要）。
 */
(function () {
    'use strict';

    const CSS = `
#memory-screen .mem-body { background:#fff; min-height:100%; padding-bottom:30px; }
#memory-app-content { padding:0 !important; }
#memory-screen .mem-head { display:flex; align-items:center; gap:9px; padding:calc(env(safe-area-inset-top, 0px) + 16px) 16px 4px 12px; }
#memory-screen .mem-back { flex-shrink:0; width:30px; height:30px; display:flex; align-items:center; justify-content:center; border:none; background:none; padding:0; color:#111; cursor:pointer; -webkit-tap-highlight-color:transparent; }
#memory-screen .mem-back:active { opacity:.5; }
#memory-screen .mem-title { flex:0 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; font-size:calc(22px * var(--app-font-scale, 1)); font-weight:800; color:#111; white-space:nowrap; font-family:'Songti SC','Noto Serif SC','STSong',serif; letter-spacing:0.02em; }
#memory-screen .mem-en { font-size:calc(9.5px * var(--app-font-scale, 1)); color:#c0c0c4; letter-spacing:0.28em; padding-bottom:3px; white-space:nowrap; }
#memory-screen .mem-count { flex-shrink:0; margin-left:auto; background:#f2f2f4; color:#444; border-radius:16px; padding:5px 10px; font-size:calc(10.5px * var(--app-font-scale, 1)); white-space:nowrap; }
#memory-screen .mem-grid { display:grid; grid-template-columns:1fr 1fr; gap:26px 14px; padding:18px 16px 8px; }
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
#memory-screen .mem-num { position:relative; z-index:1; font-family:'Songti SC','Noto Serif SC','STSong',serif; font-size:calc(17px * var(--app-font-scale, 1)); font-weight:800; color:#26262a; line-height:1; }
#memory-screen .mem-num i { font-style:normal; font-size:calc(9px * var(--app-font-scale, 1)); font-weight:600; color:#a0a0a6; margin-left:2px; letter-spacing:0.02em; }
/* 拍立得：外框只撑白边，照片区自己定比例；头像走 background 而非 <img>，img 在定高盒里会被自身宽高比拽偏尺寸 */
#memory-screen .mem-photo { position:absolute; right:6px; top:14px; width:48%; background:#fff; padding:5px 5px 15px; box-shadow:0 4px 10px rgba(0,0,0,0.26); transform:rotate(4.5deg); z-index:3; }
#memory-screen .mem-photo-img { aspect-ratio:5 / 6; background:#f0f0f2 center/cover no-repeat; }
#memory-screen .mem-pclip { position:absolute; top:-11px; left:50%; margin-left:-6.5px; width:13px; height:24px; z-index:4; pointer-events:none; background-repeat:no-repeat; background-size:13px 24px, 13px 24px; background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 30'><path d='M4.6 26.4 V7.6 a3.4 3.4 0 0 1 6.8 0 V19.6' fill='none' stroke='%23a4a6b0' stroke-width='2.6' stroke-linecap='round'/><path d='M4.6 26.4 V7.6 a3.4 3.4 0 0 1 6.8 0 V19.6' fill='none' stroke='%23eef0f4' stroke-width='1' stroke-linecap='round'/></svg>"),url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 30'><path d='M11.4 22.6 V11.4 a3.1 3.1 0 0 0 -6.2 0 V24.4' fill='none' stroke='%23a4a6b0' stroke-width='2.5' stroke-linecap='round'/><path d='M11.4 22.6 V11.4 a3.1 3.1 0 0 0 -6.2 0 V24.4' fill='none' stroke='%23eef0f4' stroke-width='0.9' stroke-linecap='round'/></svg>"); }
#memory-screen .mem-empty { padding:60px 30px; text-align:center; color:#b8b8bc; font-size:calc(13px * var(--app-font-scale, 1)); }
/* 跨角色记忆搜索（记忆宫殿式的「全部记忆」）：只是往档案夹上方加一条，不动原有布局 */
#memory-screen .mem-palace { padding:10px 16px 0; }
#memory-screen .mem-palace-box { display:flex; align-items:center; gap:8px; background:#f4f4f6; border-radius:14px; padding:8px 12px; }
#memory-screen .mem-palace-box svg { flex:0 0 auto; color:#b0b0b6; }
#memory-screen .mem-palace-box input { flex:1; min-width:0; border:none; background:none; outline:none; font-family:inherit; font-size:calc(12.5px * var(--app-font-scale, 1)); color:#222; }
#memory-screen .mem-palace-box input::placeholder { color:#b6b6bc; }
#memory-screen .mem-palace-tip { margin:7px 2px 0; font-size:calc(10px * var(--app-font-scale, 1)); color:#b0b0b6; }
#memory-screen .mem-palace-results { display:flex; flex-direction:column; gap:6px; margin-top:8px; }
#memory-screen .mp-hit { background:#fafafb; border:1px solid #f0f0f2; border-radius:12px; padding:9px 11px; cursor:pointer; -webkit-tap-highlight-color:transparent; }
#memory-screen .mp-hit:active { opacity:.6; }
#memory-screen .mp-hit-top { display:flex; align-items:baseline; gap:6px; }
#memory-screen .mp-hit-name { font-size:calc(11.5px * var(--app-font-scale, 1)); font-weight:700; color:#26262a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:40%; }
#memory-screen .mp-hit-kind { flex:0 0 auto; font-size:calc(9px * var(--app-font-scale, 1)); color:#9a9aa0; background:#f0f0f3; border-radius:7px; padding:1px 5px; }
#memory-screen .mp-hit-title { flex:1; min-width:0; font-size:calc(10.5px * var(--app-font-scale, 1)); color:#8d8d92; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
#memory-screen .mp-hit-snip { margin-top:3px; font-size:calc(10.5px * var(--app-font-scale, 1)); color:#6f6f75; line-height:1.5; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
#memory-screen .mp-hit-snip b { color:#222; font-weight:600; }
#memory-screen .mem-palace-empty { padding:14px 2px; color:#b8b8bc; font-size:calc(11px * var(--app-font-scale, 1)); }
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

    // 这个角色的总结条目（只数「聊天区间总结」，线下写进来的无 range 条目在搜索里能看到，但不算进档案夹数字）
    function journalsOf(char) {
        const list = (char && Array.isArray(char.memoryJournals)) ? char.memoryJournals : [];
        return list.filter(j => j && j.range);
    }

    function latestOf(list) {
        if (!list || !list.length) return null;
        let best = list[list.length - 1];
        let bestTs = Number(best.updatedAt || best.createdAt || 0);
        if (!bestTs) return best;
        for (let i = list.length - 1; i >= 0; i--) {
            const t = Number(list[i].updatedAt || list[i].createdAt || 0);
            if (t >= bestTs) { best = list[i]; bestTs = t; }
        }
        return best;
    }

    function folderHtml(char) {
        const list = journalsOf(char);
        const latest = latestOf(list);
        const title = latest ? (latest.title || String(latest.content || '').slice(0, 24) || '未命名总结') : '';
        const infoHtml = list.length
            ? '<div class="mem-num">' + list.length + '<i>条总结</i></div>' +
              '<div class="mem-info" style="margin-top:5px;-webkit-line-clamp:2;">最近：<b>' + esc(String(title).slice(0, 16)) + '</b></div>'
            : '<div class="mem-info">还没有总结</div>';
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
        const total = chars.reduce((n, c) => n + journalsOf(c).length, 0);
        let html = '<div class="mem-body">' +
            '<div class="mem-head">' +
            '<button class="back-btn mem-back" data-target="home-screen" aria-label="返回主屏幕">' +
            '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.8 10.9 12 4.6l8.2 6.3"/><path d="M6 12.4v6.2a1.3 1.3 0 0 0 1.3 1.3h9.4a1.3 1.3 0 0 0 1.3-1.3v-6.2"/></svg>' +
            '</button>' +
            '<div class="mem-title">记忆档案夹</div>' +
            '<span class="mem-count">' + total + ' 条总结</span>' +
            '</div>' +
            '<div class="mem-palace">' +
            '<div class="mem-palace-box">' +
            '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.4"/><path d="M15.8 15.8 20 20"/></svg>' +
            '<input id="mem-palace-q" type="text" autocomplete="off" placeholder="搜所有角色的记忆：怕黑、面馆、那把伞" value="' + esc(palaceQ) + '">' +
            '</div>' +
            '<div class="mem-palace-tip">聊天 · 线下 · 通话 · 朋友圈 · 群聊，都是同一份记忆</div>' +
            '<div class="mem-palace-results" id="mem-palace-results">' + resultsHtml() + '</div>' +
            '</div>';
        if (chars.length) {
            html += '<div class="mem-grid">' + chars.map(folderHtml).join('') + '</div>';
        } else {
            html += '<div class="mem-empty">还没有档案</div>';
        }
        html += '</div>';
        content.innerHTML = html;
        const inp = content.querySelector('#mem-palace-q');
        if (inp) {
            let timer = null;
            inp.addEventListener('input', () => {
                palaceQ = inp.value.trim();
                if (timer) clearTimeout(timer);
                // 角色多、碎片多时逐字全量扫会卡，压一下
                timer = setTimeout(() => {
                    timer = null;
                    const box = document.getElementById('mem-palace-results');
                    if (box) box.innerHTML = resultsHtml();
                }, 180);
            });
        }
    }

    /* ---------------- 跨角色搜索（全部记忆） ---------------- */
    let palaceQ = '';

    const KIND_LABEL = { chat: '原话', journal: '总结', tmoment: '线下', call: '通话', moment: '朋友圈' };

    function highlight(text) {
        const s = esc(text);
        const terms = palaceQ.split(/[\s,，、]+/).filter(Boolean).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        if (!terms.length) return s;
        return s.replace(new RegExp('(' + terms.join('|') + ')', 'gi'), '<b>$1</b>');
    }

    function isGroupChat(chat) {
        if (!chat) return false;
        try {
            if (typeof db !== 'undefined' && db && Array.isArray(db.groups)) return db.groups.some(g => g && g.id === chat.id);
        } catch (e) { }
        return Array.isArray(chat.memberIds);
    }

    function resultsHtml() {
        if (!palaceQ) return '';
        if (!window.MemoryCore || typeof window.MemoryCore.searchAll !== 'function') return '<div class="mem-palace-empty">记忆模块还没加载好</div>';
        let hits = [];
        try { hits = window.MemoryCore.searchAll(palaceQ, { limit: 30 }); } catch (e) { hits = []; }
        if (!hits.length) return '<div class="mem-palace-empty">没找到相关的记忆</div>';
        return hits.map(h => {
            const g = isGroupChat(h.chat);
            return '<div class="mp-hit" data-char="' + esc(h.charId) + '"' + (g ? ' data-group="1"' : '') + ' role="button">' +
                '<div class="mp-hit-top">' +
                '<span class="mp-hit-name">' + esc(h.charName) + '</span>' +
                '<span class="mp-hit-kind">' + esc(KIND_LABEL[h.kind] || '记忆') + '</span>' +
                '<span class="mp-hit-title">' + esc(h.title || '') + '</span>' +
                '</div>' +
                '<div class="mp-hit-snip">' + highlight(h.snippet || '') + '</div>' +
                '</div>';
        }).join('');
    }

    /* 点搜索结果 → 进这个角色/群聊的总结页（和点档案夹同一个落点） */
    document.addEventListener('click', (e) => {
        const hit = e.target.closest && e.target.closest('#memory-screen .mp-hit');
        if (!hit) return;
        const id = hit.dataset.char;
        const isGroup = hit.dataset.group === '1';
        const chat = isGroup
            ? ((typeof db !== 'undefined' && db.groups) ? db.groups.find(g => g.id === id) : null)
            : ((typeof db !== 'undefined' && db.characters) ? db.characters.find(c => c.id === id) : null);
        if (!chat) return;
        e.preventDefault();
        openCharJournals(chat, isGroup ? 'group' : 'private');
    });

    function openCharJournals(chat, type) {
        if (!chat) return;
        if (typeof odFromDiaryApp !== 'undefined') odFromDiaryApp = false;
        if (typeof odDiaryView !== 'undefined') odDiaryView = false;
        currentChatId = chat.id;
        currentChatType = type || 'private';
        const bb = document.querySelector('#memory-journal-screen .back-btn');
        if (bb) bb.dataset.target = 'memory-screen';
        if (typeof renderJournalList === 'function') renderJournalList();
        if (typeof switchScreen === 'function') switchScreen('memory-journal-screen');
    }

    // 点击档案夹 → 这个角色的总结页（和微信 App 功能栏「总结」同一个页面）
    document.addEventListener('click', (e) => {
        const f = e.target.closest && e.target.closest('#memory-screen .mem-folder');
        if (!f) return;
        const charId = f.dataset.char;
        const char = (typeof db !== 'undefined' && db.characters) ? db.characters.find(c => c.id === charId) : null;
        if (!char) return;
        // 拦截默认行为，避免被其它委托当成入口跳到「我的档案」等页面
        e.preventDefault();
        openCharJournals(char);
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