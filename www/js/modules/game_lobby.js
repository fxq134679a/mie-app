// —— Steam（游戏大厅）——
// 主页 App「Steam」：导入本地 .html / .js / .json 小游戏，选角色一起玩。
// 游戏跑在 iframe 里，通过 window.Nuojiji 拿角色数据、叫 AI 说话、存档、发战报。
(function () {
    const SCREEN_ID = 'game-lobby-screen';
    const PLAYER_ID = 'game-player-screen';
    const MAX_CHARS = 4;
    const MAX_SIZE = 2 * 1024 * 1024;

    let playing = null;
    let playChars = [];
    let tab = 'lib';
    let activeCharId = null;      // 角色最近一次被用到的（getChar/pickChars/ai 指定的），和糯叽叽官方行为一致
    let gameStateHandler = null;  // 游戏注册的状态回调（Nuojiji.onGameStateRequest）

    const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ESC_MAP[m]);
    const toast = msg => { if (typeof window.showToast === 'function') window.showToast(msg); };

    // 只读：没加载完时不要凭空造一个空数组写回 db，免得覆盖已存的库
    function games() {
        return Array.isArray(db.customGames) ? db.customGames : [];
    }
    function ensureGames() {
        if (!Array.isArray(db.customGames)) db.customGames = [];
        return db.customGames;
    }

    function charName(c) { return c.remarkName || c.name || c.realName || '角色'; }
    function charPersona(c) { return c.persona || c.description || c.personality || ''; }

    function sizeText(html) {
        const kb = Math.max(1, Math.round(String(html || '').length / 1024));
        return kb + ' KB';
    }
    function dateText(ts) {
        if (!ts) return '';
        const d = new Date(ts);
        return (d.getMonth() + 1) + '/' + d.getDate();
    }

    // 每个游戏一张「封面」：按名字散列挑一个蒸汽蓝的渐变，稳定不变
    const GRADS = [
        'linear-gradient(135deg,#2a475e 0%,#0f1a26 100%)',
        'linear-gradient(135deg,#3d5a74 0%,#12202c 100%)',
        'linear-gradient(135deg,#4a3a63 0%,#141a2a 100%)',
        'linear-gradient(135deg,#1f5148 0%,#0e1c1c 100%)',
        'linear-gradient(135deg,#6b4a2a 0%,#1b1a12 100%)',
        'linear-gradient(135deg,#33416b 0%,#101426 100%)'
    ];
    function gradFor(s) {
        let h = 0;
        s = String(s || '');
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return GRADS[h % GRADS.length];
    }

    // ---------- 页面 ----------
    function buildHtml() {
        return `
<style>
#${SCREEN_ID} { background: #1b2838; }
#${SCREEN_ID} .st-top {
    background: #171a21; border-bottom: none; box-shadow: none;
    backdrop-filter: none; -webkit-backdrop-filter: none;
}
#${SCREEN_ID} .st-back { color: #c7d5e0; }
#${SCREEN_ID} .st-brand {
    flex: 1; text-align: center; font-weight: 800; letter-spacing: .24em;
    font-size: calc(13px * var(--app-font-scale, 1)); color: #dbe6ef; text-indent: .24em;
}
#${SCREEN_ID} .st-add {
    width: 30px; height: 30px; border-radius: 4px; border: none; cursor: pointer;
    background: #2a475e; color: #66c0f4; font-size: 18px; line-height: 1;
    display: flex; align-items: center; justify-content: center;
}
#${SCREEN_ID} .st-tabs { display: flex; gap: 2px; background: #171a21; padding: 0 10px; position: relative; z-index: 3; }
#${SCREEN_ID} .st-tab {
    padding: 8px 14px 9px; background: transparent; border: none; cursor: pointer;
    color: #8f98a0; font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 700;
    letter-spacing: .06em; border-bottom: 2px solid transparent;
}
#${SCREEN_ID} .st-tab.on {
    color: #fff; border-bottom-color: #66c0f4;
    background: linear-gradient(180deg, rgba(102,192,244,.14), rgba(102,192,244,0));
}
#${SCREEN_ID} .st-body { background: #1b2838; padding: 14px 12px 44px; color: #c7d5e0; }
#${SCREEN_ID} .st-secttl {
    font-size: calc(11px * var(--app-font-scale, 1)); color: #8f98a0; letter-spacing: .12em;
    margin: 0 2px 10px; text-transform: uppercase; display: flex; justify-content: space-between;
}
#${SCREEN_ID} .st-list { display: flex; flex-direction: column; gap: 8px; }
#${SCREEN_ID} .st-row {
    position: relative; display: flex; align-items: stretch; min-height: 76px;
    border-radius: 4px; overflow: hidden; cursor: pointer;
    background: linear-gradient(90deg, rgba(42,71,94,.60) 0%, rgba(23,33,45,.60) 58%, rgba(23,33,45,.28) 100%);
    box-shadow: 0 1px 3px rgba(0,0,0,.35); transition: background .15s ease;
}
#${SCREEN_ID} .st-row:active { background: linear-gradient(90deg, rgba(58,96,126,.78) 0%, rgba(30,43,58,.78) 100%); }
#${SCREEN_ID} .st-thumb {
    width: 120px; flex: none; position: relative; overflow: hidden;
    display: flex; align-items: center; justify-content: center;
}
#${SCREEN_ID} .st-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
#${SCREEN_ID} .st-thumb .st-glyph { font-size: 24px; opacity: .5; line-height: 1; }
#${SCREEN_ID} .st-info {
    flex: 1; min-width: 0; padding: 9px 6px 9px 10px;
    display: flex; flex-direction: column; justify-content: center; gap: 3px;
}
#${SCREEN_ID} .st-rname {
    color: #fff; font-size: calc(13.5px * var(--app-font-scale, 1)); font-weight: 600; letter-spacing: .01em;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
#${SCREEN_ID} .st-tags {
    color: #8f98a0; font-size: calc(11px * var(--app-font-scale, 1)); line-height: 1.4;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
#${SCREEN_ID} .st-date { color: #4f7186; font-size: calc(10px * var(--app-font-scale, 1)); line-height: 1.4; }
#${SCREEN_ID} .st-pricebox {
    flex: none; display: flex; align-items: center; justify-content: flex-end;
    padding: 9px 12px 9px 2px;
}
#${SCREEN_ID} .st-price { color: #ffffff; font-size: calc(12.5px * var(--app-font-scale, 1)); font-weight: 600; white-space: nowrap; }
#${SCREEN_ID} .st-price.free { color: #8f98a0; font-weight: 400; }
#${SCREEN_ID} .gl-empty {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 8px; padding: 30px 16px 10px; text-align: center; color: #8f98a0;
    font-size: calc(12px * var(--app-font-scale, 1)); line-height: 1.8;
}
#${SCREEN_ID} .gl-empty .gl-emoji { font-size: 34px; opacity: .8; }
#${SCREEN_ID} .gl-empty .gl-btn { max-width: 180px; margin-top: 4px; }
#${SCREEN_ID} .st-note {
    margin-top: 12px; padding: 12px 13px; border-radius: 5px; background: rgba(42,71,94,.42);
    border-left: 3px solid #66c0f4; font-size: calc(11px * var(--app-font-scale, 1));
    line-height: 1.95; color: #97a9b8;
}
#${SCREEN_ID} .st-banner {
    height: 108px; border-radius: 6px; padding: 14px; box-sizing: border-box;
    background: linear-gradient(120deg, #2a475e, #0d1620); display: flex; flex-direction: column;
    justify-content: flex-end; box-shadow: 0 1px 5px rgba(0,0,0,.4);
}
#${SCREEN_ID} .st-b-title { color: #fff; font-size: calc(17px * var(--app-font-scale, 1)); font-weight: 700; }
#${SCREEN_ID} .st-b-sub { color: #8f98a0; font-size: calc(11px * var(--app-font-scale, 1)); margin-top: 3px; }

/* 选角色弹窗 */
#${SCREEN_ID} .gl-overlay {
    position: absolute; inset: 0; z-index: 9999; background: rgba(6,10,15,.62);
    display: flex; align-items: flex-end; justify-content: center;
}
#${SCREEN_ID} .gl-sheet {
    width: 100%; max-width: 520px; max-height: 90%; overflow-y: auto;
    background: #1b2838; color: #c7d5e0; border-radius: 8px 8px 0 0; padding: 18px 16px 22px;
    border-top: 1px solid #2a475e; box-shadow: 0 -6px 24px rgba(0,0,0,.5);
}
#${SCREEN_ID} .gl-sheet h3 { margin: 0 0 4px; font-size: 16px; font-weight: 700; color: #fff; }
#${SCREEN_ID} .gl-sub { font-size: 12px; color: #8f98a0; margin-bottom: 14px; }
#${SCREEN_ID} .gl-pick {
    display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 4px;
    background: rgba(42,71,94,.45); border: 1px solid transparent; margin-bottom: 7px; cursor: pointer;
}
#${SCREEN_ID} .gl-pick.on { border-color: #66c0f4; background: rgba(102,192,244,.14); }
#${SCREEN_ID} .gl-av {
    width: 32px; height: 32px; border-radius: 50%; background: #2a475e; flex: none; overflow: hidden;
    display: flex; align-items: center; justify-content: center; font-size: 12px; color: #8f98a0;
}
#${SCREEN_ID} .gl-av img { width: 100%; height: 100%; object-fit: cover; }
#${SCREEN_ID} .gl-pn { flex: 1; font-size: 13.5px; color: #dbe6ef; }
#${SCREEN_ID} .gl-ck { width: 16px; height: 16px; border-radius: 3px; border: 1.5px solid #4a6b84; }
#${SCREEN_ID} .gl-pick.on .gl-ck { background: #66c0f4; border-color: #66c0f4; }
#${SCREEN_ID} .gl-row2 { display: flex; gap: 10px; margin-top: 14px; }
#${SCREEN_ID} .gl-btn {
    flex: 1; height: 42px; border-radius: 4px; border: none; cursor: pointer;
    font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 700;
    background: #2a475e; color: #c7d5e0;
}
#${SCREEN_ID} .gl-btn.main { background: linear-gradient(90deg, #4c6b22, #a4d007); color: #fff; }
#${SCREEN_ID} .gl-btn.danger { background: #7d2a2a; color: #ffe3e3; }
#${SCREEN_ID} .gl-overlay.center { align-items: center; padding: 0 16px; box-sizing: border-box; }
#${SCREEN_ID} .gl-sheet.gl-card {
    width: 100%; max-width: 290px; border-radius: 10px; padding: 20px 18px 16px;
    border-top: none; box-shadow: 0 12px 40px rgba(0,0,0,.55);
}
#${SCREEN_ID} .gl-sheet.gl-card h3 { text-align: center; font-size: 15px; }
#${SCREEN_ID} .gl-sheet.gl-card .gl-sub { text-align: center; margin-bottom: 6px; }

/* 入库表单 */
#${SCREEN_ID} .st-form { display: flex; flex-direction: column; gap: 11px; }
#${SCREEN_ID} .st-label { display: block; font-size: calc(10.5px * var(--app-font-scale, 1)); color: #8f98a0; letter-spacing: .06em; margin-bottom: 5px; }
#${SCREEN_ID} .st-input {
    width: 100%; box-sizing: border-box; background: #16202c; border: 1px solid #2a475e;
    border-radius: 4px; color: #dbe6ef; font-size: calc(13px * var(--app-font-scale, 1));
    padding: 9px 10px; outline: none; font-family: inherit;
}
#${SCREEN_ID} .st-input:focus { border-color: #66c0f4; }
#${SCREEN_ID} .st-input::placeholder { color: #4a5c6b; }
#${SCREEN_ID} .st-coverpick {
    height: 82px; border-radius: 4px; border: 1px dashed #2a475e; background: rgba(42,71,94,.28);
    display: flex; align-items: center; justify-content: center; gap: 6px; color: #66c0f4;
    font-size: calc(12px * var(--app-font-scale, 1)); cursor: pointer; position: relative; overflow: hidden;
}
#${SCREEN_ID} .st-coverpick img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
#${SCREEN_ID} .st-coverpick .st-cpTxt {
    position: relative; z-index: 1; padding: 4px 9px; border-radius: 3px;
    background: rgba(0,0,0,.55); color: #dbe6ef; font-size: calc(11px * var(--app-font-scale, 1));
}

/* 邀请好友：头部/搜索固定在上下，只滚中间列表 */
#${SCREEN_ID} .gl-sheet-fixed {
    display: flex; flex-direction: column; max-height: 84%; overflow: hidden; padding-bottom: 14px;
}
#${SCREEN_ID} .gl-head { flex: none; }
#${SCREEN_ID} .gl-head .st-input { margin-top: 10px; }
#${SCREEN_ID} .gl-count { font-size: calc(10.5px * var(--app-font-scale, 1)); color: #5f7284; margin-left: 6px; font-weight: 400; vertical-align: middle; }
#${SCREEN_ID} .gl-list {
    flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch;
    padding: 10px 0 4px; overscroll-behavior: contain;
}
#${SCREEN_ID} .gl-none {
    padding: 24px 4px; text-align: center; color: #5f7284;
    font-size: calc(12px * var(--app-font-scale, 1));
}
#${SCREEN_ID} .gl-row2 { flex: none; }
/* 运行器 */
#${PLAYER_ID} { background: #0b1219; }
#${PLAYER_ID} .st-top { background: #171a21; border-bottom: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; }
#${PLAYER_ID} .gp-title {
    flex: 1; text-align: center; font-size: calc(13px * var(--app-font-scale, 1));
    font-weight: 600; color: #c7d5e0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 6px;
}
#${PLAYER_ID} .gp-body { flex: 1; position: relative; background: #000; overflow: hidden; }
#${PLAYER_ID} #gp-stage { position: absolute; inset: 0; }
#${PLAYER_ID} #gp-stage iframe { width: 100%; height: 100%; border: 0; display: block; background: #fff; }
/* 游戏结果「分享给角色」选人弹层 */
#${PLAYER_ID} .gp-ov {
    position: absolute; inset: 0; z-index: 9999; background: rgba(6,10,15,.62);
    display: flex; align-items: flex-end; justify-content: center;
}
#${PLAYER_ID} .gp-sheet {
    width: 100%; max-width: 520px; max-height: 78%; overflow-y: auto; box-sizing: border-box;
    background: #1b2838; color: #c7d5e0; border-radius: 8px 8px 0 0; padding: 18px 16px 20px;
    border-top: 1px solid #2a475e; box-shadow: 0 -6px 24px rgba(0,0,0,.5);
}
#${PLAYER_ID} .gp-sheet h3 { margin: 0 0 4px; font-size: 16px; font-weight: 700; color: #fff; }
#${PLAYER_ID} .gp-sub { font-size: 12px; color: #8f98a0; margin-bottom: 12px; }
#${PLAYER_ID} .gp-row {
    display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 4px;
    background: rgba(42,71,94,.45); margin-bottom: 7px; cursor: pointer;
}
#${PLAYER_ID} .gp-row:active { background: rgba(58,96,126,.72); }
#${PLAYER_ID} .gp-av {
    width: 34px; height: 34px; border-radius: 50%; background: #2a475e; flex: none; overflow: hidden;
    display: flex; align-items: center; justify-content: center; font-size: 12px; color: #8f98a0;
}
#${PLAYER_ID} .gp-av img { width: 100%; height: 100%; object-fit: cover; }
#${PLAYER_ID} .gp-pn { flex: 1; min-width: 0; font-size: 13.5px; color: #dbe6ef; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#${PLAYER_ID} .gp-tag { flex: none; font-size: 11.5px; color: #66c0f4; }
#${PLAYER_ID} .gp-cancel {
    margin-top: 10px; height: 40px; line-height: 40px; text-align: center; border-radius: 4px;
    background: #2a475e; color: #c7d5e0; font-size: 13px; font-weight: 700; cursor: pointer;
}
/* 多选角色（Nuojiji.pickChars） */
#${PLAYER_ID} .gp-row.sel { background: rgba(102,192,244,.24); }
#${PLAYER_ID} .gp-check {
    width: 20px; height: 20px; border-radius: 4px; border: 1.5px solid #5b7284; flex: none;
    display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700;
    color: #0b1219; background: rgba(0,0,0,.18); box-sizing: border-box;
}
#${PLAYER_ID} .gp-row.sel .gp-check { background: #66c0f4; border-color: #66c0f4; }
#${PLAYER_ID} .gp-row.sel .gp-check::after { content: '✓'; }
#${PLAYER_ID} .gp-ok {
    margin-top: 10px; height: 40px; line-height: 40px; text-align: center; border-radius: 4px;
    background: #66c0f4; color: #0b1219; font-size: 13px; font-weight: 700; cursor: pointer;
}
#${PLAYER_ID} .gp-ok.off { background: #2a475e; color: #5f7284; cursor: default; }
#${PLAYER_ID} .gp-none { padding: 20px 4px; text-align: center; color: #8f98a0; font-size: calc(12.5px * var(--app-font-scale, 1)); }
</style>

<div id="${SCREEN_ID}" class="screen">
    <header class="app-header st-top">
        <button class="back-btn st-back" data-target="home-screen">‹</button>
        <div class="st-brand">STEAM</div>
        <button class="st-add" id="gl-import-btn" title="导入游戏">＋</button>
    </header>
    <div class="st-tabs">
        <button class="st-tab on" data-tab="lib">库</button>
        <button class="st-tab" data-tab="store">商店</button>
    </div>
    <main class="content st-body" style="overflow-y:auto;">
        <div id="st-lib">
            <div class="st-secttl"><span>我的游戏</span><span id="st-count"></span></div>
            <div class="st-list" id="gl-grid"></div>
            <div class="gl-empty" id="gl-empty">
                <div class="gl-emoji">🎮</div>
                <div>库是空的<br>点右上角「＋」导入一个网页小游戏<br><span style="font-size:10.5px;color:#5b6b78;">微信传来的 .txt 也能直接导，会自动认出来</span></div>
                <button class="gl-btn main" id="gl-demo">先玩个示例</button>
            </div>
        </div>
        <div id="st-store" style="display:none;">
            <div class="st-banner">
                <div class="st-b-title">商店</div>
                <div class="st-b-sub">没有连接任何服务器</div>
            </div>
            <div class="st-note">
                Steam 商店里的游戏是别人服务器上的内容，带账号和授权，搬不过来。<br>
                这里能做的只有一件事：别人给你一个 <b>.html</b> 文件，你从「库 → ＋」导进来玩。
            </div>
        </div>
    </main>
    <input type="file" id="gl-file" accept=".html,.htm,.js,.json,.txt,text/html,text/plain,application/json" style="display:none;">
</div>

<div id="${PLAYER_ID}" class="screen">
    <header class="app-header st-top">
        <button class="back-btn" id="gp-close" style="color:#c7d5e0;">‹</button>
        <div class="gp-title" id="gp-title">游戏</div>
        <button class="back-btn" id="gp-restart" title="重开" style="font-size:16px;color:#c7d5e0;">↻</button>
    </header>
    <div class="gp-body"><div id="gp-stage"></div></div>
</div>`;
    }

    // ---------- 渲染 ----------
    function priceOf(g) {
        const p = (g.price == null ? '' : String(g.price)).trim();
        if (!p) return null;
        if (p === '0' || p === '免费') return { text: '免费', free: true };
        if (/^[0-9]+(\.[0-9]+)?$/.test(p)) return { text: '¥' + p, free: false };
        return { text: p, free: false };
    }

    function dateLine(ts) {
        if (!ts) return '';
        const d = new Date(ts);
        return '发行于：' + d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
    }

    function render() {
        const grid = document.getElementById('gl-grid');
        const empty = document.getElementById('gl-empty');
        const count = document.getElementById('st-count');
        if (!grid || !empty) return;
        const list = games();
        if (count) count.textContent = list.length ? list.length + ' 个' : '';
        if (!list.length) {
            grid.innerHTML = '';
            empty.style.display = 'flex';
            return;
        }
        empty.style.display = 'none';
        grid.innerHTML = list.map(g => {
            const pr = priceOf(g);
            return `
            <div class="st-row" data-gid="${esc(g.id)}">
                <div class="st-thumb" style="background:${gradFor(g.name)}">
                    ${g.image ? '<img src="' + esc(g.image) + '" alt="">' : '<span class="st-glyph">🎮</span>'}
                </div>
                <div class="st-info">
                    <div class="st-rname">${esc(g.name)}</div>
                    ${g.tags ? '<div class="st-tags">' + esc(g.tags) + '</div>' : ''}
                    <div class="st-date">${dateLine(g.createdAt)}</div>
                </div>
                <div class="st-pricebox">${pr ? '<span class="st-price' + (pr.free ? ' free' : '') + '">' + esc(pr.text) + '</span>' : ''}</div>
            </div>`;
        }).join('');
    }
    // ---------- 导入 ----------
    function wrapJs(code) {
        return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            + '<style>html,body{margin:0;height:100%;font-family:system-ui,-apple-system,sans-serif;}'
            + '#app{height:100%;}</style></head><body><div id="app"></div><script>' + code + '<\/script></body></html>';
    }

    function makeGame(filename, ext, text) {
        const baseName = String(filename).replace(/\.txt$/i, '');
        let name = baseName.replace(/\.[^.]+$/, '') || '未命名游戏';
        let explicitName = '';
        let html = '';

        if (ext === 'json') {
            let j;
            try { j = JSON.parse(text); } catch (e) { throw new Error('JSON 格式不对'); }
            if (j && typeof j.html === 'string') html = j.html;
            else if (j && typeof j.code === 'string') html = wrapJs(j.code);
            else throw new Error('JSON 里要有 html 或 code 字段');
            if (j.name) explicitName = String(j.name);
        } else if (ext === 'js') {
            html = wrapJs(text);
        } else if (ext === 'txt') {
            // 微信/QQ 传来的 html 常被加上 .txt 后缀，看内容判断
            const head = String(text).slice(0, 3000).toLowerCase();
            if (head.indexOf('<!doctype') >= 0 || head.indexOf('<html') >= 0 || head.indexOf('<body') >= 0) {
                html = text;
            } else {
                throw new Error('这个 txt 看起来不是网页文件');
            }
        } else {
            html = text;
        }

        if (!html.trim()) throw new Error('内容是空的');

        // 名字：JSON 里指定的 > 网页标题 > 文件名
        if (explicitName) {
            name = explicitName;
        } else {
            const m = html.match(/<title[^>]*>([\s\S]{1,80}?)<\/title>/i);
            if (m && m[1].trim()) name = m[1].trim();
        }

        return {
            id: 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            name: name.slice(0, 40),
            html: html,
            createdAt: Date.now()
        };
    }

    function demoGame() {
        const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  html,body{margin:0;height:100%;font-family:system-ui,-apple-system,"PingFang SC",sans-serif;
    background:radial-gradient(circle at 50% 0%,#2a475e,#0b1219 70%);color:#c7d5e0;}
  #app{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;box-sizing:border-box;}
  h1{font-size:19px;margin:0;font-weight:700;color:#fff;letter-spacing:.04em;}
  .score{font-size:12px;color:#8f98a0;letter-spacing:.06em;}
  .btns{display:flex;gap:12px;}
  button{width:80px;height:80px;border-radius:6px;border:1px solid #2a475e;background:#17212b;
    font-size:26px;cursor:pointer;color:#fff;transition:transform .1s;}
  button:active{transform:scale(.94);border-color:#66c0f4;}
  #say{min-height:46px;font-size:13.5px;line-height:1.75;color:#c7d5e0;text-align:center;max-width:300px;}
  .tip{font-size:10.5px;color:#5b6b78;letter-spacing:.02em;}
</style></head>
<body><div id="app">
  <h1>猜拳 · <span id="who">对面</span></h1>
  <div class="score" id="score">你 0 : 0 对面</div>
  <div class="btns">
    <button data-m="0">✊</button><button data-m="1">✌️</button><button data-m="2">🖐</button>
  </div>
  <div id="say">选一个出手吧</div>
  <div class="tip">示例游戏：能读到角色，也能让角色说话</div>
</div>
<script>
(function(){
  var N = window.Nuojiji || {};
  var names = ['石头','剪刀','布'];
  var char = (N.chars && N.chars[0]) ? N.chars[0] : null;
  var who = char ? char.name : '对面';
  var you = 0, ai = 0, busy = false;
  document.getElementById('who').textContent = who;
  function render(){ document.getElementById('score').textContent = '你 ' + you + ' : ' + ai + ' ' + who; }
  document.querySelectorAll('button[data-m]').forEach(function(b){
    b.addEventListener('click', function(){
      if (busy) return;
      var mine = parseInt(b.getAttribute('data-m'), 10);
      var theirs = Math.floor(Math.random() * 3);
      var sayEl = document.getElementById('say');
      if (mine === theirs) { sayEl.textContent = '都是' + names[mine] + '，平了'; }
      else if ((mine + 1) % 3 === theirs) { you++; sayEl.textContent = '你出' + names[mine] + '，' + who + '出' + names[theirs] + '，你赢了'; }
      else { ai++; sayEl.textContent = '你出' + names[mine] + '，' + who + '出' + names[theirs] + '，你输了'; }
      render();
      if (!N.ai) return;
      busy = true;
      N.ai('我们在猜拳。我出' + names[mine] + '，你出' + names[theirs] + '。用一句话回应我，别解释规则。')
        .then(function(t){ sayEl.textContent = who + '：' + t; })
        .catch(function(e){ sayEl.textContent = (e && e.message) ? e.message : '（角色没说话）'; })
        .then(function(){ busy = false; });
    });
  });
})();
<\/script>
</body></html>`;
        return { id: 'g_demo', name: '猜拳（示例）', html: html, createdAt: Date.now() };
    }

    function importFile(file) {
        if (!file) return;
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (['html', 'htm', 'js', 'json', 'txt'].indexOf(ext) < 0) { toast('只支持 .html / .js / .json（.txt 也行）'); return; }
        if (file.size > MAX_SIZE) { toast('文件超过 2MB，先精简一下再导入'); return; }
        const reader = new FileReader();
        reader.onload = function () {
            try {
                const draft = makeGame(file.name, ext, String(reader.result || ''));
                openImportModal(draft);
            } catch (e) {
                toast('导入失败：' + (e && e.message ? e.message : '未知错误'));
            }
        };
        reader.onerror = function () { toast('读取文件失败'); };
        reader.readAsText(file, 'utf-8');
    }

    // ---------- 入库弹窗 ----------
    function shrinkImage(file, cb) {
        const r = new FileReader();
        r.onload = function () {
            const img = new Image();
            img.onload = function () {
                const maxW = 480, maxH = 300;
                let w = img.width, h = img.height;
                const s = Math.min(1, maxW / w, maxH / h);
                w = Math.max(1, Math.round(w * s));
                h = Math.max(1, Math.round(h * s));
                const c = document.createElement('canvas');
                c.width = w; c.height = h;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#16202c';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                cb(c.toDataURL('image/jpeg', 0.82));
            };
            img.onerror = function () { toast('这张图读不出来'); };
            img.src = r.result;
        };
        r.onerror = function () { toast('图片读取失败'); };
        r.readAsDataURL(file);
    }

    function chooseImage(cb) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', function () {
            const f = input.files && input.files[0];
            if (f) shrinkImage(f, function (dataUrl) { cb(dataUrl); });
            setTimeout(function () { input.remove(); }, 1500);
        });
        input.click();
    }

    function openImportModal(draft) {
        let cover = '';
        const ov = document.createElement('div');
        ov.className = 'gl-overlay';
        ov.innerHTML = `
            <div class="gl-sheet">
                <h3>添加入库</h3>
                <div class="gl-sub">都能改，留空的地方就不显示</div>
                <div class="st-form">
                    <div>
                        <label class="st-label">游戏名字</label>
                        <input class="st-input" id="st-in-name" maxlength="40" value="${esc(draft.name)}">
                    </div>
                    <div>
                        <label class="st-label">游戏图片（就左边那一小块）</label>
                        <div class="st-coverpick" id="st-cover"><span class="st-cpTxt">＋ 选择图片</span></div>
                    </div>
                    <div>
                        <label class="st-label">游戏标签</label>
                        <input class="st-input" id="st-in-tags" maxlength="60" placeholder="例如：推理, 互动小说, 短篇">
                    </div>
                    <div>
                        <label class="st-label">价格</label>
                        <input class="st-input" id="st-in-price" maxlength="16" placeholder="例如 24.75；留空不显示，填 0 显示免费">
                    </div>
                </div>
                <div class="gl-row2">
                    <button class="gl-btn" data-act="cancel">取消</button>
                    <button class="gl-btn main" data-act="ok">添加入库</button>
                </div>
            </div>`;
        (document.getElementById(SCREEN_ID) || document.body).appendChild(ov);

        const coverEl = ov.querySelector('#st-cover');
        coverEl.addEventListener('click', function () {
            chooseImage(function (url) {
                cover = url;
                coverEl.innerHTML = '<img src="' + url + '"><span class="st-cpTxt">已选，点一下换一张</span>';
            });
        });

        const nameEl = ov.querySelector('#st-in-name');
        nameEl.focus();

        ov.addEventListener('click', function (e) {
            const btn = e.target.closest('[data-act]');
            if (btn) {
                if (btn.getAttribute('data-act') === 'ok') {
                    const nm = (nameEl.value || '').trim() || draft.name;
                    const tags = (ov.querySelector('#st-in-tags').value || '').trim();
                    const price = (ov.querySelector('#st-in-price').value || '').trim();
                    ensureGames().unshift({
                        id: 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                        name: nm.slice(0, 40),
                        html: draft.html,
                        image: cover,
                        tags: tags,
                        price: price,
                        createdAt: Date.now()
                    });
                    saveData();
                    render();
                    toast('已入库：' + nm);
                }
                ov.remove();
                return;
            }
            if (e.target === ov) ov.remove();
        });
    }
    // ---------- 长按编辑 ----------
    /** 屏幕居中的「确认删除」小卡片 */
    function confirmDeleteGame(game, onDone) {
        const ov = document.createElement('div');
        ov.className = 'gl-overlay center';
        ov.innerHTML = `
            <div class="gl-sheet gl-card">
                <h3>删除「${esc(game.name)}」？</h3>
                <div class="gl-sub">存档也会一起清掉</div>
                <div class="gl-row2">
                    <button class="gl-btn" data-act="cancel">取消</button>
                    <button class="gl-btn danger" data-act="yes">删除</button>
                </div>
            </div>`;
        (document.getElementById(SCREEN_ID) || document.body).appendChild(ov);
        ov.addEventListener('click', function (e) {
            const btn = e.target.closest('[data-act]');
            if (!btn) {
                if (e.target === ov) ov.remove();
                return;
            }
            const act = btn.getAttribute('data-act');
            ov.remove();
            if (act !== 'yes') return;
            db.customGames = games().filter(x => x.id !== game.id);
            if (db.gameSaves) delete db.gameSaves[game.id];
            saveData();
            render();
            toast('已删除');
            if (typeof onDone === 'function') onDone();
        });
    }

    /** 长按库里的游戏：改名字 / 换图片 / 改标签 / 改价格 / 删除 */
    function openGameEditModal(game) {
        let cover = game.image || '';
        const ov = document.createElement('div');
        ov.className = 'gl-overlay';
        ov.innerHTML = `
            <div class="gl-sheet">
                <h3>编辑游戏</h3>
                <div class="gl-sub">留空的地方就不显示</div>
                <div class="st-form">
                    <div>
                        <label class="st-label">游戏名字</label>
                        <input class="st-input" id="ge-name" maxlength="40" value="${esc(game.name || '')}">
                    </div>
                    <div>
                        <label class="st-label">游戏图片</label>
                        <div class="st-coverpick" id="ge-cover">${cover
                            ? '<img src="' + esc(cover) + '"><span class="st-cpTxt">点一下换一张</span>'
                            : '<span class="st-cpTxt">＋ 选择图片</span>'}</div>
                    </div>
                    <div>
                        <label class="st-label">游戏标签</label>
                        <input class="st-input" id="ge-tags" maxlength="60" placeholder="例如：推理, 互动小说, 短篇" value="${esc(game.tags || '')}">
                    </div>
                    <div>
                        <label class="st-label">价格</label>
                        <input class="st-input" id="ge-price" maxlength="16" placeholder="例如 24.75；留空不显示，填 0 显示免费" value="${esc(game.price == null ? '' : game.price)}">
                    </div>
                </div>
                <div class="gl-row2">
                    <button class="gl-btn danger" data-act="del">删除</button>
                    <button class="gl-btn" data-act="cancel">取消</button>
                    <button class="gl-btn main" data-act="ok">保存</button>
                </div>
            </div>`;
        (document.getElementById(SCREEN_ID) || document.body).appendChild(ov);

        const coverEl = ov.querySelector('#ge-cover');
        coverEl.addEventListener('click', function () {
            chooseImage(function (url) {
                cover = url;
                coverEl.innerHTML = '<img src="' + url + '"><span class="st-cpTxt">点一下换一张</span>';
            });
        });

        ov.addEventListener('click', function (e) {
            const btn = e.target.closest('[data-act]');
            if (!btn) {
                if (e.target === ov) ov.remove();
                return;
            }
            const act = btn.getAttribute('data-act');
            if (act === 'del') {
                confirmDeleteGame(game, function () { ov.remove(); });
                return;
            }
            if (act === 'ok') {
                const g = games().filter(x => x.id === game.id)[0];
                if (g) {
                    const nm = (ov.querySelector('#ge-name').value || '').trim();
                    if (nm) g.name = nm.slice(0, 40);
                    g.image = cover;
                    g.tags = (ov.querySelector('#ge-tags').value || '').trim();
                    g.price = (ov.querySelector('#ge-price').value || '').trim();
                    saveData();
                    render();
                    toast('已保存');
                }
            }
            ov.remove();
        });
    }

    // ---------- 邀请好友 ----------
    function openPicker(game) {
        const all = (db.characters || []).slice();
        const chosen = new Set();
        const ov = document.createElement('div');
        ov.className = 'gl-overlay';
        ov.innerHTML = `
            <div class="gl-sheet gl-sheet-fixed">
                <div class="gl-head">
                    <h3>邀请好友<span class="gl-count" id="gl-picked">已选 0/${MAX_CHARS}</span></h3>
                    <div class="gl-sub">一起玩这局，不选就自己一个人玩</div>
                    <input class="st-input" id="gl-search" placeholder="搜索好友名字" autocomplete="off">
                </div>
                <div class="gl-list" id="gl-pick-list"></div>
                <div class="gl-row2">
                    <button class="gl-btn" data-act="cancel">取消</button>
                    <button class="gl-btn main" data-act="start">开始游戏</button>
                </div>
            </div>`;
        (document.getElementById(SCREEN_ID) || document.body).appendChild(ov);

        const listEl = ov.querySelector('#gl-pick-list');
        const pickedEl = ov.querySelector('#gl-picked');
        const searchEl = ov.querySelector('#gl-search');

        function count() {
            pickedEl.textContent = '已选 ' + chosen.size + '/' + MAX_CHARS;
        }

        function paint() {
            const kw = (searchEl.value || '').trim().toLowerCase();
            const rows = kw ? all.filter(c => charName(c).toLowerCase().indexOf(kw) >= 0) : all;
            if (!rows.length) {
                listEl.innerHTML = '<div class="gl-none">'
                    + (all.length ? '没有找到这个好友' : '还没有角色，先去聊天里建一个吧') + '</div>';
                count();
                return;
            }
            listEl.innerHTML = rows.map(c => `
                <div class="gl-pick${chosen.has(c.id) ? ' on' : ''}" data-cid="${esc(c.id)}">
                    <div class="gl-av">${c.avatar ? '<img src="' + esc(c.avatar) + '">' : esc(charName(c).slice(0, 1))}</div>
                    <div class="gl-pn">${esc(charName(c))}</div>
                    <div class="gl-ck"></div>
                </div>`).join('');
            count();
        }

        searchEl.addEventListener('input', paint);

        listEl.addEventListener('click', function (e) {
            const pick = e.target.closest('.gl-pick');
            if (!pick) return;
            const cid = pick.getAttribute('data-cid');
            if (chosen.has(cid)) {
                chosen.delete(cid);
                pick.classList.remove('on');
            } else {
                if (chosen.size >= MAX_CHARS) { toast('最多 ' + MAX_CHARS + ' 个'); return; }
                chosen.add(cid);
                pick.classList.add('on');
            }
            count();
        });

        ov.addEventListener('click', function (e) {
            const btn = e.target.closest('[data-act]');
            if (btn) {
                const act = btn.getAttribute('data-act');
                ov.remove();
                if (act === 'start') startGame(game, Array.from(chosen));
                return;
            }
            if (e.target === ov) ov.remove();
        });

        paint();
    }
    // ---------- 运行 ----------
    // —— 兼容糯叽叽官方自定义游戏 SDK（CustomGamePlayerScreen 里注入的那一套）——
    // 官方接口：getUser / getChar / getCharList / pickChars / shareResult / ai / aiSummarizeAndSend /
    //           save / load / listSaves / deleteSave / storage / flushStorage / getCharContext / onGameStateRequest / onBack / close
    // 老的 get user / chars / getCharacter / share 也保留，免得以前导入的小游戏不能跑。
    const SDK = `
(function(){
  var B = window.parent.__mieGameBridge;
  if (!B) return;
  var backHandlers = [];
  function memStorage(){
    var d = {};
    return {
      getItem: function(k){ return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
      setItem: function(k, v){ d[String(k)] = String(v); },
      removeItem: function(k){ delete d[String(k)]; },
      clear: function(){ d = {}; },
      key: function(i){ var ks = Object.keys(d); return i < ks.length ? ks[i] : null; },
      get length(){ return Object.keys(d).length; }
    };
  }
  var store = memStorage();
  try { if (window.localStorage) store = window.localStorage; } catch (e) {}
  window.Nuojiji = {
    version: '1.1',
    // 老接口（保留兼容）
    get user(){ return B.user; },
    get chars(){ return B.chars; },
    getCharacter: function(id){ return (B.chars || []).filter(function(c){ return c.id === id; })[0] || null; },
    // 官方接口
    getUser: function(){ return B.getUser(); },
    getChar: function(charId){ return B.getChar(charId); },
    getCharList: function(){ return B.getCharList(); },
    pickChars: function(options){ return B.pickChars(options || {}); },
    shareResult: function(result){ return B.shareResult(result || {}); },
    ai: function(options, charId){
      if (typeof options === 'string') return B.ai(options, charId);
      return B.aiCall(options || {});
    },
    aiSummarizeAndSend: function(options){ return B.aiSummarizeAndSend(options || {}); },
    onGameStateRequest: function(handler){ B.onGameStateRequest(handler); },
    getCharContext: function(charId){ return B.getCharContext(charId); },
    save: function(data, slot){ return B.save(data, slot); },
    load: function(slot){ return B.load(slot); },
    listSaves: function(){ return B.listSaves(); },
    deleteSave: function(slot){ return B.deleteSave(slot); },
    storage: store,
    flushStorage: function(){ return B.flushStorage(); },
    onBack: function(fn){
      if (typeof fn !== 'function') return function(){};
      backHandlers.push(fn);
      return function(){ var i = backHandlers.indexOf(fn); if (i >= 0) backHandlers.splice(i, 1); };
    },
    share: function(text){ return B.share(text); },
    close: function(){ B.close(); }
  };
})();`;

    function buildSrcdoc(game) {
        const sdk = '<script>' + SDK + '<\/script>';
        const html = String(game.html || '');
        if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, m => m + sdk);
        if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, m => m + '<head>' + sdk + '</head>');
        return '<!DOCTYPE html><html><head><meta charset="utf-8">' + sdk + '</head><body>' + html + '</body></html>';
    }

    let msgHandler = null;
    function startGame(game, charIds) {
        playing = { game: game, charIds: charIds || [] };
        playChars = (db.characters || []).filter(c => playing.charIds.indexOf(c.id) >= 0).map(c => ({
            id: c.id,
            name: charName(c),
            persona: charPersona(c),
            appearance: c.appearance || c.imgGenPositive || ''
        }));
        activeCharId = playChars.length ? String(playChars[0].id)
            : ((db.characters && db.characters[0]) ? String(db.characters[0].id) : null);
        gameStateHandler = null;

        window.__mieGameBridge = makeBridge(game);

        document.getElementById('gp-title').textContent = game.name;
        const stage = document.getElementById('gp-stage');
        stage.innerHTML = '';
        const f = document.createElement('iframe');
        f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads');
        f.setAttribute('allow', 'fullscreen; autoplay; clipboard-write');
        f.srcdoc = buildSrcdoc(game);
        stage.appendChild(f);

        // 兼容自带官方 postMessage 版 SDK 的游戏：它们会把 __nuojiji 请求直接发给父窗口，
        // 这里按官方宿主格式回一条 { __nuojiji, __type, __data }。
        if (msgHandler) { try { window.removeEventListener('message', msgHandler); } catch (e) { } msgHandler = null; }
        msgHandler = function (e) {
            if (!e.data || !e.data.__nuojiji || e.source !== f.contentWindow) return;
            const m = e.data;
            const action = m.__action;
            if (!action) return;
            const B = window.__mieGameBridge;
            if (!B) return;
            const reply = function (type, data) {
                try { f.contentWindow.postMessage({ __nuojiji: true, __type: type, __data: data }, '*'); } catch (err) { }
            };
            const send = function (p, type) {
                Promise.resolve(p).then(function (v) { reply(type, v); }).catch(function (err) {
                    reply(type, { success: false, error: (err && err.message) || 'failed' });
                });
            };
            switch (action) {
                case 'getUser': send(B.getUser(), 'userData'); break;
                case 'getChar': send(B.getChar(m.charId), 'charData_' + (m.charId || '')); break;
                case 'getCharList': send(B.getCharList(), 'charList'); break;
                case 'pickChars': send(B.pickChars(m.pickOptions || {}), 'pickCharsDone'); break;
                case 'shareResult': send(B.shareResult(m.result || {}), 'shareResultDone'); break;
                case 'aiCall': send(B.aiCall(m.aiCallOptions || {}), m.aiCallId || 'aiCallDone'); break;
                case 'aiSummarizeAndSend': send(B.aiSummarizeAndSend(m.aiOptions || {}), 'aiSummarizeAndSendDone'); break;
                case 'gameSave': send(B.save(m.saveData, m.saveSlot), 'saveDone_' + (m.saveId || '')); break;
                case 'gameLoad': send(B.load(m.saveSlot), 'loadDone_' + (m.saveId || '')); break;
                case 'gameListSaves': send(B.listSaves(), 'listSavesDone_' + (m.saveId || '')); break;
                case 'gameDeleteSave': send(B.deleteSave(m.saveSlot), 'deleteSaveDone_' + (m.saveId || '')); break;
                case 'getCharContext': send(B.getCharContext(m.charId), 'charContext_' + (m.ctxId || '')); break;
                case 'close': B.close(); break;
                default: break;
            }
        };
        window.addEventListener('message', msgHandler);

        goScreen(PLAYER_ID);
    }

    function closePlayer() {
        const stage = document.getElementById('gp-stage');
        if (stage) stage.innerHTML = '';
        // 分享/选人弹层也跟着收掉，免得下次进游戏还残留一层
        document.querySelectorAll('#' + PLAYER_ID + ' .gp-ov').forEach(function (el) { try { el.remove(); } catch (e) { } });
        if (msgHandler) { try { window.removeEventListener('message', msgHandler); } catch (e) { } msgHandler = null; }
        window.__mieGameBridge = null;
        playing = null;
        playChars = [];
        activeCharId = null;
        gameStateHandler = null;
        goScreen(SCREEN_ID);
        render();
    }

    function goScreen(id) {
        try {
            if (typeof switchScreen === 'function') { switchScreen(id); return; }
        } catch (e) { /* ui.js 还没就绪就手动切 */ }
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        const el = document.getElementById(id);
        if (el) el.classList.add('active');
    }

    // ---------- 角色 / 结果卡 小工具 ----------
    function allChars() { return (db && Array.isArray(db.characters)) ? db.characters : []; }
    function charAvatar(c) { return (c && (c.avatar || c.image || c.img || c.avatarUrl)) || ''; }
    function charToInfo(c) {
        if (!c) return null;
        return {
            id: String(c.id),
            name: charName(c),
            avatar: charAvatar(c),
            description: charPersona(c),
            group: c.group || ''
        };
    }
    function meInfo() {
        const up = (db && db.userProfile) || {};
        return {
            id: 'me',
            nickname: up.name || up.nickname || db.myName || '我',
            avatar: up.avatar || db.myAvatar || '',
            bio: up.bio || up.signature || ''
        };
    }
    function findCharById(id) {
        if (id == null || id === '') return null;
        const c = allChars().filter(x => String(x.id) === String(id))[0];
        if (c) return c;
        return playChars.filter(x => String(x.id) === String(id))[0] || null;
    }
    // 没指定角色时：先用刚用过的 → 开局邀请的第一个 → 角色列表第一个
    function resolveChar(charId) {
        const explicit = findCharById(charId);
        if (explicit) return explicit;
        const want = activeCharId || (playChars[0] && playChars[0].id);
        const hit = findCharById(want);
        if (hit) return hit;
        const list = allChars();
        return list[0] || playChars[0] || null;
    }
    function orderedChars() {
        const all = allChars();
        const out = [], seen = {};
        const push = c => {
            if (!c || c.id == null) return;
            const id = String(c.id);
            if (seen[id]) return;
            seen[id] = 1;
            out.push(c);
        };
        playChars.forEach(p => push(findCharById(p.id) || p));
        if (activeCharId) push(findCharById(activeCharId));
        all.forEach(push);
        return out;
    }
    function gameBaseName() { return (playing && playing.game && playing.game.name) || '游戏'; }
    function buildGameSystemPrompt(char) {
        const gname = gameBaseName();
        if (!char) return '你在陪用户玩一个网页小游戏「' + gname + '」，用简短自然的中文回应。';
        const desc = charPersona(char);
        const look = char.appearance || char.imgGenPositive || '';
        return '你正在和用户一起玩一个网页小游戏「' + gname + '」。你就是' + charName(char) + '，不是助手，不要跳出角色。\n'
            + (desc ? desc + '\n' : '')
            + (look ? '你的外貌/形象：' + look + '\n' : '')
            + '请完全以角色本人的身份参与游戏、说话或做决定，不要提到自己是 AI。';
    }

    // ---------- 角色选择弹层（官方 Nuojiji.pickChars / shareResult 的选人界面） ----------
    // multi=false：单选，done(info | null)；multi=true：多选，done(info[])（取消时为 []）
    function showCharSheet(options, multi, done) {
        options = options || {};
        const screen = document.getElementById(PLAYER_ID);
        if (!screen) { done(multi ? [] : null); return; }
        const old = screen.querySelector('.gp-ov');
        if (old) old.remove();
        const chars = orderedChars();
        const min = Math.max(1, parseInt(options.min, 10) || 1);
        const max = parseInt(options.max, 10) || 0;
        const ov = document.createElement('div');
        ov.className = 'gp-ov';
        const sheet = document.createElement('div');
        sheet.className = 'gp-sheet';
        const tip = multi
            ? ('选中的角色会参与进来' + (max ? '，最多 ' + max + ' 个' : ''))
            : '选一个角色，把结果发给 TA，让 TA 来回应';
        let html = '<h3>' + esc(options.title || (multi ? '选择角色' : '分享给角色')) + '</h3>'
            + '<div class="gp-sub">' + tip + '</div>';
        if (!chars.length) {
            html += '<div class="gp-none">还没有角色，先去创建或导入一个吧</div>';
        } else {
            chars.forEach(function (c) {
                const info = charToInfo(c);
                if (!info) return;
                const avUrl = info.avatar && /^(https?:|data:image|blob:|\/)/i.test(info.avatar) ? info.avatar : '';
                const av = avUrl
                    ? '<img src="' + esc(avUrl) + '" alt="">'
                    : esc((info.name || '角').slice(0, 1));
                html += '<div class="gp-row" data-cid="' + esc(info.id) + '">'
                    + (multi ? '<div class="gp-check"></div>' : '')
                    + '<div class="gp-av">' + av + '</div>'
                    + '<div class="gp-pn">' + esc(info.name) + '</div>'
                    + (multi ? '' : '<div class="gp-tag">发送</div>')
                    + '</div>';
            });
        }
        if (multi) html += '<div class="gp-ok off" data-act="ok">确定</div>';
        html += '<div class="gp-cancel" data-act="cancel">取消</div>';
        sheet.innerHTML = html;
        ov.appendChild(sheet);
        screen.appendChild(ov);

        const infoOf = id => {
            const c = chars.filter(x => String(x.id) === String(id))[0];
            return c ? charToInfo(c) : null;
        };
        const close = () => { try { ov.remove(); } catch (e) { } };
        const selected = {};

        if (multi) {
            const okBtn = sheet.querySelector('[data-act="ok"]');
            const paint = () => {
                const n = Object.keys(selected).length;
                okBtn.textContent = n ? ('确定（' + n + '）') : '确定';
                okBtn.classList.toggle('off', n < min);
            };
            paint();
            sheet.addEventListener('click', function (e) {
                if (e.target.closest('[data-act="ok"]')) {
                    const ids = Object.keys(selected);
                    if (ids.length < min) return;
                    const infos = ids.map(infoOf).filter(Boolean);
                    close();
                    done(infos);
                    return;
                }
                if (e.target.closest('[data-act="cancel"]')) { close(); done([]); return; }
                const row = e.target.closest('[data-cid]');
                if (!row) return;
                const id = row.getAttribute('data-cid');
                if (selected[id]) delete selected[id];
                else {
                    if (max && Object.keys(selected).length >= max) { toast('最多只能选 ' + max + ' 个'); return; }
                    selected[id] = true;
                }
                row.classList.toggle('sel', !!selected[id]);
                paint();
            });
        } else {
            sheet.addEventListener('click', function (e) {
                if (e.target.closest('[data-act="cancel"]')) { close(); done(null); return; }
                const row = e.target.closest('[data-cid]');
                if (!row) return;
                const info = infoOf(row.getAttribute('data-cid'));
                close();
                done(info);
            });
        }
        ov.addEventListener('click', function (e) {
            if (e.target === ov) { close(); done(multi ? [] : null); }
        });
    }

    // ---------- 把游戏结果发进角色聊天，并让角色调用 API 回应 ----------
    function resultText(result) {
        if (result == null) return '';
        if (typeof result === 'string') return result.trim();
        const lines = [];
        if (result.title) lines.push(String(result.title));
        if (result.summary) lines.push(String(result.summary));
        const sc = [];
        if (result.playerScore != null && result.playerScore !== '') sc.push('我 ' + result.playerScore);
        if (result.charScore != null && result.charScore !== '') sc.push('角色 ' + result.charScore);
        if (!sc.length && result.score != null && result.score !== '') sc.push('得分 ' + result.score);
        if (sc.length) lines.push(sc.join(' ｜ '));
        if (result.footer) lines.push('—— ' + String(result.footer));
        return lines.join('\n').trim();
    }
    function safeColor(v) {
        const s = String(v == null ? '' : v).trim();
        if (!s || s.length > 32) return '';
        if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
        if (/^rgba?\(\s*[0-9.,\s%]+\)$/.test(s)) return s;
        if (/^hsla?\(\s*[0-9.,\s%deg]+\)$/.test(s)) return s;
        if (/^[a-zA-Z]{3,20}$/.test(s)) return s;
        return '';
    }
    function resultCardHtml(gameName, result) {
        const accent = safeColor(result.accentColor) || '#66c0f4';
        const badge = esc(result.badge || (gameName + ' · 游戏结果'));
        const title = esc(result.title || gameName);
        const summaryRaw = result.summary ? String(result.summary).slice(0, 900) : '';
        const summary = summaryRaw
            ? '<div style="margin-top:7px;font-size:calc(12px * var(--app-font-scale, 1));line-height:1.6;color:#dbe6ef;white-space:pre-wrap;">'
                + esc(summaryRaw).replace(/\n/g, '<br>') + '</div>'
            : '';
        let score = '';
        const ps = result.playerScore != null ? result.playerScore : null;
        const cs = result.charScore != null ? result.charScore : null;
        if (ps != null || cs != null) {
            score = '<div style="margin-top:8px;font-size:calc(12px * var(--app-font-scale, 1));color:' + accent + ';font-weight:700;">我 '
                + esc(ps != null ? ps : '-') + '  ：  ' + esc(cs != null ? cs : '-') + ' 角色</div>';
        } else if (result.score != null && result.score !== '') {
            score = '<div style="margin-top:8px;font-size:calc(12px * var(--app-font-scale, 1));color:' + accent + ';font-weight:700;">得分 '
                + esc(result.score) + '</div>';
        }
        const footer = esc(result.footer || (gameName + ' · Steam 游戏厅'));
        let imgHtml = '';
        if (typeof result.image === 'string' && /^data:image\//i.test(result.image) && result.image.length <= 400000) {
            imgHtml = '<img src="' + esc(result.image) + '" alt="" style="width:100%;display:block;border-radius:6px;margin-bottom:9px;object-fit:cover;">';
        }
        return '<div style="width:238px;max-width:100%;box-sizing:border-box;padding:12px 13px;border-radius:10px;'
            + 'background:#101822;color:#e6eef6;font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif;'
            + 'border-left:3px solid ' + accent + ';text-align:left;">'
            + imgHtml
            + '<div style="font-size:calc(10.5px * var(--app-font-scale, 1));color:' + accent + ';font-weight:700;letter-spacing:.03em;margin-bottom:4px;">' + badge + '</div>'
            + '<div style="font-size:calc(14px * var(--app-font-scale, 1));font-weight:700;line-height:1.45;color:#fff;">' + title + '</div>'
            + summary + score
            + '<div style="margin-top:9px;padding-top:6px;border-top:1px solid rgba(255,255,255,.1);font-size:calc(10.5px * var(--app-font-scale, 1));color:#8f98a0;">' + footer + '</div>'
            + '</div>';
    }
    function deliverToPrivateChat(ch, msg) {
        if (!ch) return;
        ch.history = Array.isArray(ch.history) ? ch.history : [];
        ch.history.push(msg);
        ch.lastUserMessageTimestamp = Date.now();
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { } }
        closePlayer();
        try { currentChatId = ch.id; currentChatType = 'private'; } catch (e) { }
        if (typeof openChatRoom === 'function') {
            try { openChatRoom(ch.id, 'private'); } catch (e) { console.warn('[game share] 打开聊天失败', e); }
        }
        toast('已发给 ' + charName(ch) + '，等 TA 回应…');
        // 进聊天室后触发一次 AI 回复（角色自己的 API 调用）
        setTimeout(function () {
            try { if (typeof getAiReply === 'function') getAiReply(ch.id, 'private'); } catch (e) { console.warn('[game share] 调用 AI 失败', e); }
        }, 500);
    }
    function sendGameResultToChar(ch, result) {
        const gameName = gameBaseName();
        const body = resultText(result) || ('我玩完了一局「' + gameName + '」');
        const text = '【' + gameName + ' · 游戏结果】\n' + body;
        const msg = {
            id: 'msg_' + Date.now() + '_' + Math.floor(Math.random() * 900 + 100),
            role: 'user',
            content: text.slice(0, 4000),
            parts: [{ type: 'html', text: resultCardHtml(gameName, result) }],
            aiContext: '我刚在 Steam 游戏厅玩了「' + gameName + '」，把结果分享给你：\n' + body.slice(0, 3000) + '\n请以角色本人的身份和语气自然回应这份结果，别跳出角色，也别只回“收到”。',
            timestamp: Date.now()
        };
        deliverToPrivateChat(ch, msg);
    }
    function sendSummaryToChar(ch, summary) {
        const gameName = gameBaseName();
        const text = '【' + gameName + ' · 游戏结果】\n' + summary;
        const msg = {
            id: 'msg_' + Date.now() + '_' + Math.floor(Math.random() * 900 + 100),
            role: 'user',
            content: text.slice(0, 4000),
            aiContext: '我刚在 Steam 游戏厅玩了「' + gameName + '」，把结果总结给你：\n' + summary.slice(0, 3000) + '\n请以角色本人的身份和语气自然回应，别跳出角色。',
            timestamp: Date.now()
        };
        deliverToPrivateChat(ch, msg);
    }

    // ---------- 给游戏用的桥 ----------
    function makeBridge(game) {
        db.gameSaves = db.gameSaves || {};
        if (!db.gameSaves[game.id]) db.gameSaves[game.id] = {};
        const saves = db.gameSaves[game.id];

        return {
            // ---- 老接口 ----
            user: {
                name: meInfo().nickname,
                avatar: meInfo().avatar
            },
            chars: playChars,
            ai: function (prompt, charId) { return bridgeAI(prompt, charId); },
            share: function (text) {
                const s = String(text == null ? '' : text).slice(0, 4000);
                if (!s) return Promise.resolve({ shared: false });
                return new Promise(function (resolve) {
                    if (!allChars().length) {
                        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s); } catch (e) { }
                        toast('还没有角色，结果已复制');
                        resolve({ shared: false });
                        return;
                    }
                    showCharSheet({ title: '分享给角色' }, false, function (info) {
                        const ch = info ? findCharById(info.id) : null;
                        if (!ch) { resolve({ shared: false }); return; }
                        const gameName = gameBaseName();
                        const msg = {
                            id: 'msg_' + Date.now() + '_' + Math.floor(Math.random() * 900 + 100),
                            role: 'user',
                            content: ('【' + gameName + ' · 游戏结果】\n' + s).slice(0, 4000),
                            aiContext: '我刚在 Steam 游戏厅玩了「' + gameName + '」，把结果分享给你：\n' + s.slice(0, 3000) + '\n请以角色本人的身份自然回应，别跳出角色。',
                            timestamp: Date.now()
                        };
                        deliverToPrivateChat(ch, msg);
                        resolve({ shared: true, charId: String(ch.id) });
                    });
                });
            },
            close: function () { closePlayer(); },

            // ---- 糯叽叽官方 SDK 接口 ----
            getUser: function () { return Promise.resolve(meInfo()); },
            getCharList: function () { return Promise.resolve(allChars().map(charToInfo).filter(Boolean)); },
            getChar: function (charId) {
                const c = (charId != null && charId !== '') ? findCharById(charId) : resolveChar(null);
                if (!c) return Promise.resolve(null);
                activeCharId = String(c.id);
                return Promise.resolve(charToInfo(c));
            },
            pickChars: function (options) {
                options = options || {};
                return new Promise(function (resolve) {
                    if (!allChars().length) {
                        toast('还没有角色，先去创建或导入一个吧');
                        resolve({ picked: false, chars: [] });
                        return;
                    }
                    showCharSheet({ min: options.min, max: options.max, title: options.title || '选择角色' }, true, function (infos) {
                        if (!infos || !infos.length) { resolve({ picked: false, chars: [] }); return; }
                        activeCharId = String(infos[0].id);
                        resolve({ picked: true, chars: infos });
                    });
                });
            },
            shareResult: function (result) {
                return new Promise(function (resolve) {
                    if (!allChars().length) {
                        toast('还没有角色，先去创建或导入一个吧');
                        resolve({ shared: false });
                        return;
                    }
                    const finish = function (info) {
                        const ch = info ? findCharById(info.id) : null;
                        if (!ch) { resolve({ shared: false }); return; }
                        activeCharId = String(ch.id);
                        const r = (result && typeof result === 'object') ? result : { summary: String(result == null ? '' : result) };
                        sendGameResultToChar(ch, r);
                        resolve({ shared: true, charId: String(ch.id) });
                    };
                    if (result && result.charId && findCharById(result.charId)) { finish(charToInfo(findCharById(result.charId))); return; }
                    showCharSheet({ title: '分享给角色' }, false, finish);
                });
            },
            aiCall: function (options) { return bridgeAiOptions(options || {}); },
            aiSummarizeAndSend: function (options) { return bridgeAiSummarizeAndSend(options || {}); },
            onGameStateRequest: function (handler) { gameStateHandler = (typeof handler === 'function') ? handler : null; },
            getCharContext: function (charId) {
                const c = (charId != null && charId !== '') ? findCharById(charId) : resolveChar(null);
                if (!c) return Promise.resolve({ context: null });
                const parts = [charPersona(c)].filter(Boolean);
                return Promise.resolve({ context: parts.length ? parts.join('\n') : null });
            },
            save: function (data, slot) {
                slot = String(slot == null || slot === '' ? 'default' : slot);
                saves['save:' + slot] = { __slot: true, data: data, updatedAt: Date.now() };
                if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
                return Promise.resolve({ success: true });
            },
            load: function (slot) {
                slot = String(slot == null || slot === '' ? 'default' : slot);
                const raw = saves['save:' + slot];
                if (raw && raw.__slot) return Promise.resolve({ success: true, data: raw.data, updatedAt: raw.updatedAt || null });
                if (raw !== undefined) return Promise.resolve({ success: true, data: raw });
                return Promise.resolve({ success: true, data: null });
            },
            listSaves: function () {
                const out = [];
                Object.keys(saves).forEach(function (k) {
                    if (k.indexOf('save:') !== 0 || !saves[k] || !saves[k].__slot) return;
                    let size = 0;
                    try { size = JSON.stringify(saves[k].data == null ? null : saves[k].data).length; } catch (e) { }
                    out.push({ slot: k.slice(5), updatedAt: saves[k].updatedAt || null, size: size });
                });
                return Promise.resolve({ success: true, saves: out });
            },
            deleteSave: function (slot) {
                slot = String(slot == null || slot === '' ? 'default' : slot);
                delete saves['save:' + slot];
                if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
                return Promise.resolve({ success: true });
            },
            flushStorage: function () { return true; }
        };
    }

    // 一套通用的聊天 API 调用：传 OpenAI 风格的 messages 数组，返回 Promise<string>
    function callChatApi(messages, opts) {
        return new Promise(function (resolve, reject) {
            const cfg = (db.apiSettings || {});
            if (!cfg.url || !cfg.key || !cfg.model) {
                reject(new Error('还没配置聊天 API，先去「设置」里填'));
                return;
            }
            const provider = (cfg.provider || 'newapi').toLowerCase();
            const endpoint = (typeof buildApiEndpoint === 'function')
                ? buildApiEndpoint(cfg.url, cfg.provider || 'newapi', cfg.model, cfg.key, false)
                : cfg.url.replace(/\/+$/, '') + '/chat/completions';

            // 把所有 system 合并成一条（不少中转 / Claude 只允许一条 system，多条会直接 400）
            const sysText = messages.filter(m => m.role === 'system').map(m => String(m.content == null ? '' : m.content)).filter(Boolean).join('\n\n');
            const convo = messages.filter(m => m.role !== 'system').map(m => ({
                role: m.role === 'assistant' ? 'assistant' : 'user',
                content: String(m.content == null ? '' : m.content)
            }));
            // 兜底：有些接口要求至少一条 user 消息
            if (!convo.length) convo.push({ role: 'user', content: '请按上面的要求直接回复。' });

            let body, parse;
            if (provider === 'gemini') {
                const convoText = convo.map(m => {
                    const label = m.role === 'assistant' ? '【角色/助手】' : '【用户】';
                    return label + m.content;
                }).join('\n\n');
                body = { contents: [{ role: 'user', parts: [{ text: (sysText ? sysText + '\n\n' : '') + convoText }] }] };
                if (opts && opts.maxTokens) {
                    const n = parseInt(opts.maxTokens, 10);
                    if (n > 0) body.generationConfig = { maxOutputTokens: Math.min(Math.max(n, 1024), 65536) };
                }
                parse = d => (((d.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text).join('') || '';
            } else {
                const list = [];
                if (sysText) list.push({ role: 'system', content: sysText });
                convo.forEach(m => list.push(m));
                body = {
                    model: cfg.model,
                    stream: false,
                    temperature: 0.85,
                    messages: list
                };
                if (opts && opts.maxTokens) {
                    const n = parseInt(opts.maxTokens, 10);
                    // 给推理模型留余量：400 会被思考过程吃光，正文变空
                    if (n > 0) body.max_tokens = Math.min(Math.max(n, 1024), 65536);
                }
                parse = d => ((((d.choices || [])[0] || {}).message || {}).content) || '';
            }

            const ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
            const timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) { } }, 90000) : null;
            const clearTimer = function () { if (timer) clearTimeout(timer); };

            fetch(endpoint, {
                method: 'POST',
                headers: provider === 'gemini' ? { 'Content-Type': 'application/json' } : {
                    'Content-Type': 'application/json',
                    'Authorization': 'Bearer ' + cfg.key
                },
                body: JSON.stringify(body),
                signal: ctrl ? ctrl.signal : undefined
            }).then(function (r) {
                return r.text().then(function (t) {
                    let d = null;
                    try { d = JSON.parse(t); } catch (e) { }
                    if (!r.ok) {
                        const em = (d && d.error && (d.error.message || d.error)) || (t || '').slice(0, 160) || ('HTTP ' + r.status);
                        throw new Error('接口报错（HTTP ' + r.status + '）：' + String(em).slice(0, 200));
                    }
                    if (!d) throw new Error('接口返回的不是 JSON，检查 API 地址');
                    return d;
                });
            }).then(function (d) {
                if (d && d.error) throw new Error((d.error && d.error.message) || String(d.error) || '接口报错');
                const text = parse(d);
                if (!text) throw new Error('接口没返回内容');
                clearTimer();
                resolve(text);
            }).catch(function (e) {
                clearTimer();
                if (e && e.name === 'AbortError') reject(new Error('接口超时（90 秒没响应）'));
                else reject(e);
            });
        });
    }

    // 老接口：Nuojiji.ai('一句话') → Promise<string>
    function bridgeAI(prompt, charId) {
        const char = resolveChar(charId);
        if (char && charId != null && charId !== '') activeCharId = String(char.id);
        let sys = buildGameSystemPrompt(char);
        if (char) sys += '\n用角色本人的语气说话，1-3 句，不要解释自己在扮演，不要跳出角色。';
        return callChatApi([
            { role: 'system', content: sys },
            { role: 'user', content: String(prompt == null ? '' : prompt) }
        ]);
    }

    // 官方接口：Nuojiji.ai({ messages: [...], charId }) → Promise<{success, text, error?}>
    function bridgeAiOptions(options) {
        options = options || {};
        if (typeof options === 'string') options = { prompt: options };
        const raw = Array.isArray(options.messages) ? options.messages : [];
        const msgs = [];
        raw.forEach(function (m) {
            if (!m) return;
            let content = m.content;
            if (Array.isArray(content)) {
                content = content.map(function (x) {
                    return typeof x === 'string' ? x : ((x && (x.text || x.content)) || '');
                }).join('\n');
            }
            if (content == null) content = '';
            let role = String(m.role || 'user').toLowerCase();
            if (role === 'model') role = 'assistant';
            if (role !== 'system' && role !== 'assistant' && role !== 'user') role = 'user';
            msgs.push({ role: role, content: String(content) });
        });
        // 兼容没写 messages、直接传 system / prompt 的游戏
        if (!msgs.length) {
            const sys0 = options.system != null ? options.system : (options.systemPrompt != null ? options.systemPrompt : '');
            if (sys0) msgs.push({ role: 'system', content: String(sys0) });
            const u0 = options.prompt != null ? options.prompt : (options.user != null ? options.user : (options.input != null ? options.input : ''));
            if (u0 !== '' && u0 != null) msgs.push({ role: 'user', content: String(u0) });
        } else if (options.prompt != null && options.prompt !== '' && !msgs.some(function (m) { return m.role !== 'system'; })) {
            msgs.push({ role: 'user', content: String(options.prompt) });
        }
        if (!msgs.length) return Promise.resolve({ success: false, error: 'messages is empty' });

        const char = resolveChar(options.charId);
        if (char && options.charId != null && options.charId !== '') activeCharId = String(char.id);
        const out = [];
        if (char) out.push({ role: 'system', content: buildGameSystemPrompt(char) });
        msgs.forEach(function (m) { out.push(m); });
        if (!char && !out.some(function (m) { return m.role === 'system'; })) {
            out.unshift({ role: 'system', content: '你正在陪用户玩一个网页小游戏「' + gameBaseName() + '」，用简短自然的中文回应。' });
        }
        // 关键：不少接口（Claude / Gemini / 严格中转）要求至少有一条 user 消息；
        // 只传了 system 提示词的游戏（例如七宗罪自评、各类“让 TA 来测”）自动补一条 user 触发语。
        if (!out.some(function (m) { return m.role !== 'system'; })) {
            out.push({ role: 'user', content: '请按上面的要求直接回复。' });
        }
        return callChatApi(out, { maxTokens: options.maxTokens }).then(function (text) {
            return { success: true, text: text };
        }).catch(function (e) {
            const m = (e && e.message) || 'AI 调用失败';
            toast('角色调用失败：' + m);
            return { success: false, error: m };
        });
    }

    // 官方接口：Nuojiji.aiSummarizeAndSend({ content, prompt, charId })
    function bridgeAiSummarizeAndSend(options) {
        options = options || {};
        let content = options.content;
        if (content == null) content = '';
        if (typeof content !== 'string') {
            try { content = JSON.stringify(content); } catch (e) { content = String(content); }
        }
        if (!String(content).trim()) return Promise.resolve({ success: false, error: 'content is empty' });

        return new Promise(function (resolve) {
            const start = function (ch) {
                if (!ch) { resolve({ success: false, error: 'cancelled' }); return; }
                const summarizePrompt = options.prompt || '你是一个游戏助手。请根据以下游戏资料，用简短有趣的方式总结游戏结果（2-4 句话），让聊天对象能快速了解发生了什么。只输出总结，不要加任何前缀。';
                const charDesc = charPersona(ch);
                const sys = (charDesc ? ('你是' + charName(ch) + '，人设：' + charDesc + '\n\n') : '') + summarizePrompt;
                toast('正在整理游戏结果…');
                callChatApi([
                    { role: 'system', content: sys },
                    { role: 'user', content: String(content).slice(0, 32000) }
                ]).then(function (summary) {
                    summary = String(summary || '').trim();
                    if (!summary) throw new Error('AI 没有返回内容');
                    sendSummaryToChar(ch, summary);
                    resolve({ success: true, summary: summary, charId: String(ch.id) });
                }).catch(function (e) {
                    const m = (e && e.message) || 'AI 调用失败';
                    toast(m);
                    resolve({ success: false, error: m });
                });
            };
            const target = (options.charId != null && options.charId !== '') ? findCharById(options.charId) : null;
            if (target) { start(target); return; }
            showCharSheet({ title: '让谁来回应？' }, false, function (info) {
                const ch = info ? findCharById(info.id) : null;
                if (!ch) { resolve({ success: false, error: 'cancelled' }); return; }
                start(ch);
            });
        });
    }

    // ---------- 初始化 ----------
    function switchTab(next) {
        tab = next;
        const lib = document.getElementById('st-lib');
        const store = document.getElementById('st-store');
        if (!lib || !store) return;
        lib.style.display = tab === 'lib' ? 'block' : 'none';
        store.style.display = tab === 'store' ? 'block' : 'none';
        if (tab === 'lib') render();
        document.querySelectorAll('#' + SCREEN_ID + ' .st-tab').forEach(b => {
            b.classList.toggle('on', b.getAttribute('data-tab') === tab);
        });
    }

    function init() {
        if (document.getElementById(SCREEN_ID)) { render(); return; }
        const host = document.querySelector('.phone-screen') || document.body;
        const wrap = document.createElement('div');
        wrap.innerHTML = buildHtml();
        while (wrap.firstElementChild) host.appendChild(wrap.firstElementChild);

        document.getElementById('gl-import-btn').addEventListener('click', function () {
            document.getElementById('gl-file').click();
        });

        document.getElementById('gl-demo').addEventListener('click', function () {
            const has = games().some(g => g.id === 'g_demo');
            if (!has) { ensureGames().unshift(demoGame()); saveData(); }
            render();
            const g = games().filter(x => x.id === 'g_demo')[0];
            if (g) openPicker(g);
        });
        document.getElementById('gl-file').addEventListener('change', function (e) {
            const f = e.target.files && e.target.files[0];
            importFile(f);
            e.target.value = '';
        });
        document.querySelectorAll('#' + SCREEN_ID + ' .st-tab').forEach(b => {
            b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
        });
        // 长按游戏：弹出编辑（改名 / 换图 / 改标签 / 改价格 / 删除）
        const glGrid = document.getElementById('gl-grid');
        let lpTimer = null, lpId = null, lpFired = false, lpX = 0, lpY = 0;
        glGrid.addEventListener('pointerdown', function (e) {
            const row = e.target.closest('[data-gid]');
            if (!row) return;
            lpId = row.getAttribute('data-gid');
            lpX = e.clientX; lpY = e.clientY;
            clearTimeout(lpTimer);
            lpTimer = setTimeout(function () {
                const g = games().filter(x => x.id === lpId)[0];
                if (!g) return;
                lpFired = true;
                setTimeout(function () { lpFired = false; }, 900);
                try { if (navigator.vibrate) navigator.vibrate(10); } catch (err) {}
                openGameEditModal(g);
            }, 520);
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
            glGrid.addEventListener(t, function () { clearTimeout(lpTimer); });
        });
        glGrid.addEventListener('pointermove', function (e) {
            if (Math.abs(e.clientX - lpX) > 8 || Math.abs(e.clientY - lpY) > 8) clearTimeout(lpTimer);
        });

        glGrid.addEventListener('click', function (e) {
            if (lpFired) { lpFired = false; return; }
            const card = e.target.closest('[data-gid]');
            if (card) {
                const g = games().filter(x => x.id === card.getAttribute('data-gid'))[0];
                if (g) openPicker(g);
            }
        });
        document.getElementById('gp-close').addEventListener('click', closePlayer);
        document.getElementById('gp-restart').addEventListener('click', function () {
            if (!playing) return;
            const g = playing.game, ids = playing.charIds.slice();
            startGame(g, ids);
        });

        render();
        switchTab('lib');

        // 数据是异步加载的：初始化时 db 可能还是空的。
        // 1) 每次进入这个页面都重画一次；2) 启动完成后再补一次。
        const scr = document.getElementById(SCREEN_ID);
        if (scr) {
            const obs = new MutationObserver(function () {
                if (scr.classList.contains('active')) render();
            });
            obs.observe(scr, { attributes: true, attributeFilter: ['class'] });
        }
        let waited = 0;
        const waitBoot = setInterval(function () {
            waited += 250;
            if (window.__mieBooted || waited > 20000) {
                clearInterval(waitBoot);
                render();
            }
        }, 250);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
