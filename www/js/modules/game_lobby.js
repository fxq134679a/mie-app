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
    const SDK = `
(function(){
  var B = window.parent.__mieGameBridge;
  if (!B) return;
  window.Nuojiji = {
    version: '1.0',
    get user(){ return B.user; },
    get chars(){ return B.chars; },
    getCharacter: function(id){ return (B.chars || []).filter(function(c){ return c.id === id; })[0] || null; },
    ai: function(prompt, charId){ return B.ai(prompt, charId); },
    share: function(text){ return B.share(text); },
    save: function(k, v){ return B.save(k, v); },
    load: function(k){ return B.load(k); },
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

    function startGame(game, charIds) {
        playing = { game: game, charIds: charIds || [] };
        playChars = (db.characters || []).filter(c => playing.charIds.indexOf(c.id) >= 0).map(c => ({
            id: c.id,
            name: charName(c),
            persona: charPersona(c),
            appearance: c.appearance || c.imgGenPositive || ''
        }));

        window.__mieGameBridge = makeBridge(game);

        document.getElementById('gp-title').textContent = game.name;
        const stage = document.getElementById('gp-stage');
        stage.innerHTML = '';
        const f = document.createElement('iframe');
        f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads');
        f.setAttribute('allow', 'fullscreen; autoplay; clipboard-write');
        f.srcdoc = buildSrcdoc(game);
        stage.appendChild(f);

        goScreen(PLAYER_ID);
    }

    function closePlayer() {
        const stage = document.getElementById('gp-stage');
        if (stage) stage.innerHTML = '';
        window.__mieGameBridge = null;
        playing = null;
        playChars = [];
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

    // ---------- 给游戏用的桥 ----------
    function makeBridge(game) {
        db.gameSaves = db.gameSaves || {};
        if (!db.gameSaves[game.id]) db.gameSaves[game.id] = {};
        const saves = db.gameSaves[game.id];

        return {
            user: {
                name: (db.userProfile && (db.userProfile.name || db.userProfile.nickname)) || db.myName || '我'
            },
            chars: playChars,
            ai: function (prompt, charId) { return bridgeAI(prompt, charId); },
            share: function (text) {
                const s = String(text || '').slice(0, 2000);
                if (!s) return false;
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s);
                } catch (e) { }
                toast('战报已复制，去聊天里粘贴给角色吧');
                return true;
            },
            save: function (k, v) { saves[String(k)] = v; saveData(); return true; },
            load: function (k) { return saves[String(k)]; },
            close: function () { closePlayer(); }
        };
    }

    function bridgeAI(prompt, charId) {
        return new Promise(function (resolve, reject) {
            const cfg = (db.apiSettings || {});
            if (!cfg.url || !cfg.key || !cfg.model) {
                reject(new Error('还没配置聊天 API，先去「设置」里填'));
                return;
            }
            const char = charId ? playChars.filter(c => c.id === charId)[0] : playChars[0];
            const provider = (cfg.provider || 'newapi').toLowerCase();
            const sys = char
                ? '你正在和用户一起玩一个网页小游戏。你就是' + char.name + '，不是助手。\n'
                + (char.persona ? char.persona + '\n' : '')
                + '用角色本人的语气说话，1-3 句，不要解释自己在扮演，不要跳出角色。'
                : '你在陪用户玩一个网页小游戏，用简短自然的中文回应，1-3 句。';

            const endpoint = (typeof buildApiEndpoint === 'function')
                ? buildApiEndpoint(cfg.url, cfg.provider || 'newapi', cfg.model, cfg.key, false)
                : cfg.url.replace(/\/+$/, '') + '/chat/completions';

            let body, parse;
            if (provider === 'gemini') {
                body = { contents: [{ role: 'user', parts: [{ text: sys + '\n\n' + String(prompt) }] }] };
                parse = d => (((d.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text).join('') || '';
            } else {
                body = {
                    model: cfg.model,
                    stream: false,
                    temperature: 0.85,
                    messages: [{ role: 'system', content: sys }, { role: 'user', content: String(prompt) }]
                };
                parse = d => ((((d.choices || [])[0] || {}).message || {}).content) || '';
            }

            fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
                body: JSON.stringify(body)
            }).then(r => r.json()).then(d => {
                if (d && d.error) throw new Error(d.error.message || '接口报错');
                const text = parse(d);
                if (!text) throw new Error('接口没返回内容');
                resolve(text);
            }).catch(e => reject(e));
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
