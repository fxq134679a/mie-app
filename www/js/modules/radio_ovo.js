/* 一起听电台 — OVO 仿网易云皮肤（视图层）
 * 数据与播放核心全部复用 radio.js 的 window.RadioApp，本文件只负责 DOM。
 * DOM 结构契约来自主题 css/modules/radio_ovo.css（OVO音乐仿网易云by包子）：
 * 主题里大量 :has() / nth-child / 伪元素，节点顺序与类名不能随意调整。
 */
(function () {
  "use strict";

  var SKIN_KEY = "radioSkin";
  var THEME_KEY = "radioOvoTheme";
  var RECENT_KEY = "radioOvoRecent";

  var view = { tab: "home", plId: "", plName: "", plFrom: "me", sheet: "", sheetSong: null, lyrics: false, query: "", searched: "", seeking: false, lrcManual: false, playerOpen: false, queueEdited: false, searchCat: 0 };
  var lists = { results: [], pl: [], queue: [], recent: [] };
  var stage = null;
  var ticker = null;
  var searchSeq = 0;

  var NO_COVER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%232b2b33'/%3E%3Cpath d='M15 26.5a3.5 3.5 0 1 0 3.5 3.5V15l9-2.2V22a3.5 3.5 0 1 0 3.5 3.5V8l-16 4z' fill='%23585866'/%3E%3C/svg%3E";

  /* ---------- 小工具 ---------- */

  function core() { return window.RadioApp || {}; }
  function pstate() { var f = core().getPlayerState; return (f && f()) || {}; }
  function audioEl() { return window.__radioAudio || null; }
  function songs(plId) { var f = core().getSongs; return (f && plId && f(plId)) || []; }
  function qs(sel, root) { return (root || stage || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || stage || document).querySelectorAll(sel)); }
  function screenEl() { return document.getElementById("radio-screen"); }
  function active() { var s = screenEl(); return !!s && s.classList.contains("active"); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function toast(m) { if (typeof window.showToast === "function") window.showToast(String(m == null ? "" : m)); }
  function fmt(sec) {
    if (!sec && sec !== 0) return "0:00";
    var s = Math.max(0, Math.round(sec));
    return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }
  function ls(key, val) {
    try {
      if (arguments.length === 1) return localStorage.getItem(key) || "";
      if (val) localStorage.setItem(key, val); else localStorage.removeItem(key);
    } catch (e) {}
    return "";
  }

  function iconBtn(act, cls) { return '<button class="' + (cls || "sp-icon") + '" data-act="' + act + '"><svg width="0" height="0" aria-hidden="true"></svg></button>'; }
  function pic(song) { return song && song.cover ? esc(song.cover) : NO_COVER; }
  function title(s) { return esc(s && (s.title || s.name) || ""); }
  function artist(s) { return esc((s && (s.artist || s.artists)) || ""); }
  function isFav(song) {
    var id = song && song.id;
    return songs(core().FAV_ID).some(function (s) { return String(s.id) === String(id); });
  }

  /* ---------- 挂载 ---------- */

  function isOvo() { return ls(SKIN_KEY) !== "legacy"; }

  function build() {
    var screen = screenEl();
    if (!screen) return false;
    if (!isOvo()) {
      screen.classList.remove("rv-skin-ovo");
      var gone = screen.querySelector(":scope > .ovo-stage");
      if (gone) gone.remove();
      stage = null;
      return false;
    }
    screen.classList.add("rv-skin-ovo");
    applyTheme();

    var old = screen.querySelector(":scope > .ovo-stage");
    if (old) { stage = old; } else {
      stage = document.createElement("div");
      stage.className = "ovo-stage";
      stage.innerHTML =
        '<div class="music-app">' +
          '<div class="sp-player" id="music-player" hidden></div>' +
          '<header class="sp-header"></header>' +
          '<main class="sp-content"></main>' +
          '<div class="sp-dock">' +
            '<div class="sp-mini" id="music-mini" hidden></div>' +
            '<nav class="sp-nav">' +
              '<button data-act="tab" data-tab="home"><svg></svg>首页</button>' +
              '<button data-act="tab" data-tab="search"><svg></svg>搜索</button>' +
              '<button data-act="tab" data-tab="me"><svg></svg>我的</button>' +
            "</nav>" +
          "</div>" +
        "</div>" +
        '<div class="ovo-mask" hidden><section class="sp-sheet"></section></div>';
      screen.appendChild(stage);
      bindEvents();
      startTicker();
    }
    applyVars();
    bindScale();
    setPage(view.tab, { keepPlayer: true });
    renderMini();
    renderPlayer();
    return true;
  }

  function applyTheme() {
    var screen = screenEl();
    if (!screen) return;
    screen.setAttribute("data-theme", ls(THEME_KEY) || "dark");
  }

  /* 昵称 / 头像 / 壁纸接进主题的 CSS 变量 */
  function applyVars() {
    var screen = screenEl();
    if (!screen) return;
    var prof = {};
    try { prof = JSON.parse(ls("radioProfile") || "{}"); } catch (e) {}
    var ne = neState();
    var name = prof.name || (ne.profile && ne.profile.nickname) || "我的音乐";
    var avatar = prof.avatar || (ne.profile && ne.profile.avatar) || "";
    var wall = ls("radioWallpaper");

    screen.style.setProperty("--user-name", '"' + String(name).replace(/["\\]/g, "") + '"');
    if (avatar) screen.style.setProperty("--user-avatar", 'url("' + avatar + '")');
    if (wall) {
      screen.style.setProperty("--player-bg-url", 'url("' + wall + '")');
      screen.style.setProperty("--search-banner", 'url("' + wall + '") center / cover no-repeat');
    }
    screen.style.setProperty("--ovo-page-bg", screen.getAttribute("data-theme") === "dark" ? "#0e0e16" : "#f4f5f7");
    applyScale();
  }

  /* 把 360px 设计稿等比放大到实际屏宽：--ovo-scale = 屏幕宽 / 360
     （"我的"/歌单页是 360px 宽的 SVG 贴画，只能整体缩放才能铺满全屏） */
  function applyScale() {
    var screen = screenEl();
    if (!screen) return;
    var w = screen.clientWidth || window.innerWidth || 360;
    screen.style.setProperty("--ovo-scale", String(Math.max(0.5, Math.min(2, w / 360))));
  }

  var scaleBound = false;
  function bindScale() {
    if (scaleBound) return;
    scaleBound = true;
    var on = function () { if (isOvo()) applyScale(); };
    window.addEventListener("resize", on);
    window.addEventListener("orientationchange", on);
  }

  function neState() {
    var f = core().netease;
    return (f && f()) || { status: "none", profile: null, playlists: [], daily: [] };
  }

  /* ---------- 顶栏 / 底栏 ---------- */

  /* 顶栏隐形点击区：主题只画装饰，槽位含义写在 css/modules/radio_ovo.css 的分节注释里
     D1 首页 = 历史 / 日夜 / 设置   E1 搜索 = 只有最后一个（麦克风）显示   H11 我的 = 加号（新建歌单）/ 三个点（搜索音乐库），第三个及以后不显示不可点 */
  var HEAD = {
    home: { title: "网易云音乐", acts: ["h_history", "h_theme", "h_settings"] },
    search: { title: "搜索", acts: ["h_settings"] },
    me: { title: "我的", acts: ["h_new", "h_searchlib"] },
    playlist: { title: "我的", acts: [] }
  };

  function renderHeader() {
    var h = qs(".sp-header");
    if (!h) return;
    var isPl = view.tab === "playlist";
    if (isPl) h.setAttribute("hidden", ""); else h.removeAttribute("hidden");
    var cfg = HEAD[view.tab] || HEAD.home;
    h.innerHTML = '<button class="sp-icon" data-act="' + (isPl ? "back" : "menu") + '"><svg></svg></button>' +
      "<h1>" + esc(cfg.title) + "</h1>" +
      '<div class="sp-profile"></div>' +
      '<div class="sp-header-actions">' +
        cfg.acts.map(function (a) { return iconBtn(a); }).join("") +
      "</div>";
  }

  function renderNav() {
    var nav = qs(".sp-nav");
    if (!nav) return;
    var key = view.tab === "playlist" ? "me" : view.tab;
    qsa("button", nav).forEach(function (b) {
      if (b.getAttribute("data-tab") === key) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
  }

  /* ---------- 首页 ---------- */

  function renderHome() {
    var fav = songs(core().FAV_ID);
    var up = songs(core().UPL_ID);
    var ne = neState();
    var mine = (core().getPlaylists() || []).filter(function (p) { return !p.isDefault; });
    var hot = lists.recent.length ? lists.recent : (ne.daily || []);

    var quick =
      '<button class="sp-quick" data-act="quick" data-idx="1"><span class="sp-liked-art"><svg></svg></span><strong>' + fav.length + "首</strong></button>" +
      tile(2, hot[0], "榜单推荐") +
      tile(3, up[0], "心动模式") +
      tile(4, (ne.daily || [])[0], "私人雷达") +
      tile(5, firstOf(mine[0] && mine[0].id), "风格推荐") +
      tile(6, firstOf(mine[1] && mine[1].id), "新歌速递");

    var recShelf = (ne.playlists && ne.playlists.length ? ne.playlists : mine).slice(0, 9).map(function (p) {
      var s = firstOf(p.id);
      var cnt = p.count != null ? p.count : songs(p.id).length;
      return '<button class="sp-album' + (onAir(s) ? " current" : "") + '" data-act="' +
        (ne.playlists && ne.playlists.length ? "open-ne" : "open-pl") + '" data-pl="' + esc(p.id || "") + '"' + sid(s) + ">" +
        '<img src="' + (p.cover ? esc(p.cover) : pic(s)) + '" alt="" loading="lazy"><strong>' + esc(p.name || "歌单") + "</strong><small>" + cnt + "首</small></button>";
    }).join("");

    var hotShelf = hot.slice(0, 9).map(function (s, i) {
      return '<button class="sp-album' + (onAir(s) ? " current" : "") + '" data-act="play-hot" data-idx="' + i + '"' + sid(s) + ">" +
        '<img src="' + pic(s) + '" alt="" loading="lazy"><strong>' + title(s) + "</strong><small>" + artist(s) + "</small></button>";
    }).join("");

    var mineShelf = mine.length ? mine.slice(0, 9).map(function (p) {
      var s = firstOf(p.id);
      return '<button class="sp-album" data-act="open-pl" data-pl="' + esc(p.id) + '">' +
        '<img src="' + pic(s) + '" alt="" loading="lazy"><strong>' + esc(p.name) + "</strong><small>" + songs(p.id).length + "首</small></button>";
    }).join("") : '<button class="sp-album" data-act="h_new"><img src="' + NO_COVER + '" alt=""><strong>新建歌单</strong><small></small></button>';

    return '<div class="sp-pills"></div>' +
      '<div class="sp-quick-grid">' + quick + "</div>" +
      '<h2 class="sp-section-title">推荐歌单</h2><div class="sp-shelf">' + (recShelf || hotShelf) + "</div>" +
      '<h2 class="sp-section-title">近期云村热播</h2><div class="sp-shelf">' + (hotShelf || recShelf) + "</div>" +
      '<h2 class="sp-section-title">我的歌单</h2><div class="sp-shelf">' + mineShelf + "</div>";
  }

  function tile(idx, song, fallback) {
    return '<button class="sp-quick' + (onAir(song) ? " current" : "") + '" data-act="quick" data-idx="' + idx + '"' + sid(song) + ">" +
      '<img src="' + pic(song) + '" alt="" loading="lazy"><strong>' + (song ? title(song) : fallback) + "</strong></button>";
  }
  function sid(song) { return song ? ' data-sid="' + esc(song.id) + '"' : ""; }
  function onAir(song) {
    var cur = pstate().currentSongId;
    return !!(song && cur && String(song.id) === String(cur));
  }
  function firstOf(plId) { var a = songs(plId); return a[0] || null; }

  /* ---------- 搜索页 ---------- */

  var CATS = ["综合", "单曲", "歌单", "播客", "笔记", "专辑", "歌词", "视频", "声音", "用户"];

  function renderSearch() {
    var rows = lists.results.map(function (s, i) { return track(s, i, "results"); }).join("");
    var body = lists.results.length
      ? '<div class="sp-results"><div class="music-result-heading"><span>' + lists.results.length +
        '首歌曲</span><button data-act="play-all" data-list="results">播放全部</button></div>' + rows +
        '<button class="music-load-more" data-act="more-results">更多歌曲</button></div>'
      : "";

    /* 有结果时主题会把 .sp-search-source 变成横滑分类轨道（E3.2），
       但那是纯装饰（综合恒选中、子元素被 display:none!important 藏掉）。
       这里塞进真按钮，宿主层用更高优先级把它们显示出来并接管点击。 */
    var src = lists.results.length
      ? CATS.map(function (c, i) {
          return '<button class="ovo-cat' + (i === view.searchCat ? " on" : "") +
            '" data-act="cat" data-cat-idx="' + i + '">' + c + "</button>";
        }).join("")
      : '<span>搜索来源</span><b class="sp-source">网易云音乐</b>';

    return '<div class="sp-searchbox">' +
        '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.8 15.8L21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>' +
        '<input type="search" id="ovo-q" placeholder="搜索歌曲 / 歌手 / 歌单" value="' + esc(view.query) + '">' +
        '<button class="music-search-submit" data-act="do-search">搜索</button>' +
      "</div>" +
      '<div class="sp-search"><div class="sp-search-source">' + src + "</div>" +
      '<div class="music-empty">输入关键词开始搜索</div></div>' +
      body;
  }

  function track(song, idx, list) {
    var cur = pstate().currentSongId && String(song.id) === String(pstate().currentSongId);
    return '<div class="sp-track' + (cur ? " current" : "") + '" data-act="play" data-list="' + list + '" data-idx="' + idx + '">' +
      '<img src="' + pic(song) + '" alt="" loading="lazy">' +
      '<div class="sp-track-name"><strong>' + title(song) + "</strong><small>" + artist(song) + "</small></div>" +
      '<button class="sp-icon" data-act="' + (list === "queue" ? "queue-remove" : "more-song") + '" data-list="' + list + '" data-idx="' + idx + '"><svg></svg></button>' +
      "</div>";
  }

  /* ---------- 我的页 ---------- */

  function renderMe() {
    var fav = songs(core().FAV_ID);
    var up = songs(core().UPL_ID);
    var ne = neState();
    var mine = (core().getPlaylists() || []).filter(function (p) { return !p.isDefault; });

    function row(act, arg, kind, name, sub) {
      var cover = kind === "img"
        ? '<img src="' + (coverOf(arg) || NO_COVER) + '" alt="" loading="lazy">'
        : '<span class="' + kind + '"><svg></svg></span>';
      return '<div class="sp-library-row" data-act="' + act + '" data-pl="' + esc(arg || "") + '">' + cover +
        "<strong>" + esc(name) + "</strong><small>" + esc(sub) + "</small></div>";
    }

    return '<div class="sp-pills"></div><div class="sp-library-sort"></div>' +
      row("open-pl", core().UPL_ID, "img", "本地音乐", up.length + "首") +
      row("open-pl", core().FAV_ID, "sp-liked-art", "我喜欢的音乐", fav.length + "首") +
      row("recent", "", "music-recent-art", "最近播放", lists.recent.length + "首") +
      (ne.profile ? row("ne-daily", "__daily__", "img", "每日推荐", "每天更新") : "") +
      mine.map(function (p) { return row("open-pl", p.id, "img", p.name, songs(p.id).length + "首"); }).join("");
  }

  function coverOf(plId) { var s = firstOf(plId); return s && s.cover ? esc(s.cover) : ""; }

  /* ---------- 歌单页 ---------- */

  function renderPlaylist() {
    var arr = lists.pl;
    var liked = view.plId === core().FAV_ID;
    var hasCover = !!(arr[0] && arr[0].cover);
    var kind = liked ? "sp-liked-art" : hasCover ? "music-local-art" : "sp-liked-art";

    return '<section class="sp-playlist-top">' +
        iconBtn("back") +
        '<div class="sp-playlist-cover ' + kind + '"></div>' +
        "<h1>" + esc(view.plName || "歌单") + "</h1>" +
        '<p class="sp-muted">' + arr.length + "首</p>" +
        '<div class="sp-playlist-controls">' +
          iconBtn("pl-fav") + iconBtn("pl-dl") + iconBtn("pl-manage") +
          '<button class="sp-play" data-act="play-all" data-list="pl"><svg></svg></button>' +
        "</div>" +
      "</section>" +
      '<div class="music-list-filter"></div>' +
      arr.map(function (s, i) { return track(s, i, "pl"); }).join("");
  }

  /* ---------- 小播放条 ---------- */

  function renderMini() {
    var mini = qs("#music-mini");
    if (!mini) return;
    var song = pstate().currentSong;
    if (!song) { mini.setAttribute("hidden", ""); return; }
    mini.removeAttribute("hidden");
    if (mini.getAttribute("data-sid") !== String(song.id)) {
      mini.setAttribute("data-sid", String(song.id));
      mini.innerHTML =
        '<div class="sp-mini-song" data-act="open-player"><img src="' + pic(song) + '" alt="">' +
          "<span><strong>" + title(song) + "</strong><small>" + artist(song) + "</small></span></div>" +
        iconBtn("queue") +
        iconBtn("toggle") +
        '<div class="sp-mini-progress"><i></i></div>';
    }
    syncMini();
  }

  /* ---------- 播放页 ---------- */

  function renderPlayer() {
    var pl = qs("#music-player");
    if (!pl) return;
    var st = pstate();
    var song = st.currentSong;
    if (!song) { pl.setAttribute("hidden", ""); return; }
    var liked = isFav(song);
    var lines = st.lyricLines || [];
    var lyricView = view.lyrics;

    pl.innerHTML =
      '<div class="sp-player-top" data-act="listen-together">' +
        '<button data-act="close-player"><svg><title>返回</title></svg></button>' +
        "<div><p>一起听电台</p></div>" +
        '<button data-act="more-song-cur"><svg></svg></button>' +
      "</div>" +
      '<img class="sp-player-art" src="' + pic(song) + '" alt=""' + (lyricView ? " hidden" : "") + ">" +
      (lyricView
        ? '<div class="music-lyrics-tools">' + iconBtn("lrc-trans") + iconBtn("lrc-locate") + '<input type="hidden"><label></label></div>' +
          '<div class="music-lyrics">' + (lines.length
            ? lines.map(function (l, i) { return '<button data-act="lrc-jump" data-idx="' + i + '">' + esc(l.text) + "</button>"; }).join("")
            : "<p>这首歌暂时没有歌词</p>") + "</div>"
        : "") +
      '<div class="sp-song-title"><div><h1>' + title(song) + "</h1><p>" + artist(song) + "</p></div>" +
        '<button data-act="like"><svg viewBox="0 0 24 24">' +
          (liked ? '<path d="m7 12 3 3 7-7"></path>' : '<path d="M12 20s-7-4.6-7-9.4A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.6C19 15.4 12 20 12 20z"></path>') +
        "</svg></button></div>" +
      '<input type="range" class="sp-progress" min="0" max="1000" step="1" value="0">' +
      '<div class="sp-times"><span class="ovo-cur">0:00</span><span class="ovo-dur">' + fmt(song.duration || 0) + "</span></div>" +
      '<div class="sp-player-controls">' +
        iconBtn("shuffle") + iconBtn("prev") +
        '<button class="sp-play" data-act="toggle" aria-label="播放"><svg></svg></button>' +
        iconBtn("next") + iconBtn("loop") +
      "</div>" +
      '<div class="music-play-status"></div>' +
      '<div class="sp-player-tools">' +
        '<button data-act="tab" data-tab="search"><svg></svg></button>' +
        '<button data-act="follow"><svg></svg></button>' +
        '<button data-act="tab" data-tab="me"><svg></svg></button>' +
        '<div class="music-volume"></div>' +
      "</div>" +
      '<div class="sp-lyrics-card">' + iconBtn("toggle-lyrics") + "</div>";

    if (view.playerOpen) pl.removeAttribute("hidden"); else pl.setAttribute("hidden", "");
    syncPlayer();
  }

  /* ---------- 底部弹窗 ---------- */

  function openSheet(kind, song) {
    var mask = qs(".ovo-mask"), sheet = qs(".sp-sheet");
    if (!mask || !sheet) return;
    view.sheet = kind;
    if (kind === "more") {
      var s = song || pstate().currentSong;
      if (!s) { toast("先放首歌吧"); return; }
      view.sheetSong = s;
      sheet.style.setProperty("--song-cover", 'url("' + pic(s) + '")');
      sheet.innerHTML =
        '<div class="sp-handle"></div>' +
        '<div class="sp-sheet-heading"><h2>' + title(s) + '</h2><button data-act="sheet-close">关闭</button></div>' +
        "<p>" + artist(s) + "</p>" +
        '<button class="sp-option" data-act="opt-like"><span>喜欢</span></button>' +
        '<button class="sp-option" data-act="opt-add"><span>加入歌单</span></button>' +
        '<button class="sp-option" data-act="queue"><span>播放列表</span></button>' +
        '<button class="sp-option" data-act="opt-quality"><span>音质</span></button>' +
        '<button class="sp-option" data-act="opt-fx"><span>音效</span></button>' +
        '<button class="sp-option" data-act="open-settings"><span>播放器样式</span></button>';
    } else if (kind === "queue") {
      /* 只有第一次展开才从数据源重建；移除待播后重绘要保留已有的 lists.queue */
      if (!view.queueEdited) {
        var q = pstate().currentPlaylistSongs;
        if (!q || !q.length) q = lists.pl.length ? lists.pl : lists.recent;
        if (!q || !q.length) { var c = pstate().currentSong; q = c ? [c] : []; }
        lists.queue = q;
      }
      sheet.innerHTML =
        '<div class="sp-handle"></div>' +
        '<div class="sp-sheet-heading"><h2>当前播放</h2><button data-act="sheet-close">关闭</button></div>' +
        '<div class="music-result-heading"><span>' + lists.queue.length + '首歌曲</span><button data-act="clear-queue">清除待播</button></div>' +
        lists.queue.map(function (s, i) { return track(s, i, "queue"); }).join("");
    }
    mask.removeAttribute("hidden");
  }

  function closeSheet() {
    var mask = qs(".ovo-mask");
    if (mask) mask.setAttribute("hidden", "");
    view.sheet = "";
    view.queueEdited = false;
  }

  /* ---------- 状态同步 ---------- */

  function syncPlayer() {
    var pl = qs("#music-player");
    if (!pl || pl.hasAttribute("hidden")) return;
    var a = audioEl(), st = pstate();
    var cur = a ? a.currentTime : 0;
    var dur = (a && a.duration) || (st.currentSong && st.currentSong.duration) || 0;
    var bar = qs(".sp-progress", pl);
    if (bar && !view.seeking) {
      bar.max = Math.max(1, Math.round(dur)) || 1000;
      bar.value = Math.round(cur);
      bar.style.setProperty("--ovo-pct", (dur ? cur / dur * 100 : 0) + "%");
    }
    var c = qs(".ovo-cur", pl); if (c) c.textContent = fmt(cur);
    var d = qs(".ovo-dur", pl); if (d && dur) d.textContent = fmt(dur);
    var pb = qs(".sp-play", pl);
    if (pb) pb.setAttribute("aria-label", st.playing ? "暂停" : "播放");
    syncLyric(cur);
  }

  function syncMini() {
    var mini = qs("#music-mini");
    if (!mini || mini.hasAttribute("hidden")) return;
    var btn = qsa(".sp-icon", mini)[1];
    if (btn) btn.setAttribute("aria-label", pstate().playing ? "暂停" : "播放");
    var bar = qs(".sp-mini-progress i", mini), a = audioEl();
    if (bar && a) bar.style.transform = "scaleX(" + (a.duration ? a.currentTime / a.duration : 0) + ")";
  }

  function syncLyric(cur) {
    if (!view.lyrics) return;
    var box = qs(".music-lyrics");
    if (!box) return;
    var lines = pstate().lyricLines || [];
    var idx = -1;
    for (var i = lines.length - 1; i >= 0; i--) { if (cur >= lines[i].time) { idx = i; break; } }
    var btns = qsa("button", box);
    for (var j = 0; j < btns.length; j++) btns[j].classList.toggle("current", j === idx);
    if (idx >= 0 && btns[idx] && !view.lrcManual) {
      box.scrollTop = btns[idx].offsetTop - box.clientHeight / 2 + btns[idx].offsetHeight / 2;
    }
  }

  function locateLyric() {
    var box = qs(".music-lyrics");
    if (!box) return;
    view.lrcManual = false;
    var cur = (audioEl() || {}).currentTime || 0;
    var lines = pstate().lyricLines || [];
    var idx = -1;
    for (var i = lines.length - 1; i >= 0; i--) { if (cur >= lines[i].time) { idx = i; break; } }
    var btns = qsa("button", box);
    if (idx >= 0 && btns[idx]) box.scrollTop = btns[idx].offsetTop - box.clientHeight / 2 + btns[idx].offsetHeight / 2;
  }

  function markCurrent() {
    var id = pstate().currentSongId;
    qsa(".sp-track").forEach(function (el) {
      var s = (lists[el.getAttribute("data-list")] || [])[+el.getAttribute("data-idx")];
      el.classList.toggle("current", !!id && !!s && String(s.id) === String(id));
    });
    qsa(".sp-quick,.sp-album").forEach(function (el) {
      var sidv = el.getAttribute("data-sid");
      var on = !!id && !!sidv && sidv === String(id);
      el.classList.toggle("current", on);
      el.classList.toggle("playing", on && !!pstate().playing);
    });
  }

  function startTicker() {
    if (ticker) clearInterval(ticker);
    ticker = setInterval(function () {
      if (!stage || !active()) return;
      renderMini();
      syncPlayer();
      syncMini();
      markCurrent();
    }, 400);
  }

  /* ---------- 页面切换 ---------- */

  function setPage(tab, opts) {
    if (!stage) return;
    view.tab = tab;
    var body = qs(".sp-content");
    if (!body) return;
    if (tab === "home") body.innerHTML = renderHome();
    else if (tab === "search") body.innerHTML = renderSearch();
    else if (tab === "me") body.innerHTML = renderMe();
    else if (tab === "playlist") body.innerHTML = renderPlaylist();
    body.scrollTop = 0;
    renderHeader();
    renderNav();
    applyVars();
    if (!opts || !opts.keepPlayer) renderPlayer();
    markCurrent();
  }

  function openPlaylist(plId, name, from) {
    view.plId = plId;
    view.plName = name || "歌单";
    view.plFrom = view.tab === "playlist" ? view.plFrom : (from || view.tab);
    lists.pl = [];

    if (plId === "__daily__") {
      var d = neState().daily || [];
      lists.pl = d;
      setPage("playlist");
      if (!d.length && core().neDaily) core().neDaily().then(function (arr) {
        lists.pl = arr || [];
        if (view.tab === "playlist" && view.plId === "__daily__") setPage("playlist");
      });
      return;
    }
    if (from === "ne") {
      setPage("playlist");
      if (core().nePlaylist) core().nePlaylist(plId).then(function (arr) {
        lists.pl = arr || [];
        if (view.tab === "playlist") setPage("playlist");
      });
      return;
    }
    lists.pl = songs(plId);
    setPage("playlist");
  }

  function playFrom(list, idx) {
    var arr = lists[list] || [];
    if (!arr.length) { toast("这里还没有歌曲"); return; }
    if (idx < 0) idx = 0;
    pushRecent(arr[idx]);
    if (core().playSongList) core().playSongList(arr, idx);
    else if (core().playSong) core().playSong(arr[idx]);
    view.lyrics = false;
    renderPlayer();
    var pl = qs("#music-player");
    if (pl) pl.removeAttribute("hidden");
    markCurrent();
  }

  function pushRecent(song) {
    if (!song) return;
    var arr = lists.recent.filter(function (s) { return String(s.id) !== String(song.id); });
    arr.unshift({
      id: song.id, neteaseId: song.neteaseId, source: song.source,
      title: song.title || song.name || "", artist: song.artist || "",
      cover: song.cover || "", duration: song.duration || 0
    });
    lists.recent = arr.slice(0, 50);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(lists.recent)); } catch (e) {}
  }

  function doSearch(q) {
    view.query = q;
    view.searched = q;
    if (!q) { lists.results = []; setPage("search", { keepPlayer: true }); return; }
    if (!core().search) { toast("搜索接口未就绪"); return; }
    var seq = ++searchSeq;
    Promise.resolve(core().search(q)).then(function (arr) {
      if (seq !== searchSeq) return;
      lists.results = arr || [];
      setPage("search", { keepPlayer: true });
    }).catch(function () {
      if (seq !== searchSeq) return;
      lists.results = [];
      setPage("search", { keepPlayer: true });
      toast("搜索失败，请检查网络");
    });
  }

  /* ---------- 事件 ---------- */

  function bindEvents() {
    stage.addEventListener("click", function (e) {
      if (e.target.classList && e.target.classList.contains("ovo-mask")) { closeSheet(); return; }
      /* 底栏的「关注」是 .sp-nav::after 画的装饰，主题给它 pointer-events:none，
         点上去落在 nav 本体，这里接成关注当前歌手 */
      if (e.target.classList && e.target.classList.contains("sp-nav")) { toggleFollow(); return; }
      var t = e.target.closest ? e.target.closest("[data-act]") : null;
      if (!t || !stage.contains(t)) return;
      var act = t.getAttribute("data-act");
      var idx = +t.getAttribute("data-idx");
      var list = t.getAttribute("data-list");

      if (act === "tab") { view.playerOpen = false; setPage(t.getAttribute("data-tab")); }
      else if (act === "play" || act === "play-all") { playFrom(list, act === "play-all" ? 0 : idx); }
      else if (act === "play-hot") { lists.pl = lists.recent.length ? lists.recent : (neState().daily || []); playFrom("pl", idx); }
      else if (act === "more-song") { openSheet("more", (lists[list] || [])[idx]); }
      else if (act === "more-song-cur") { openSheet("more"); }
      else if (act === "queue") { view.queueEdited = false; openSheet("queue"); }
      else if (act === "queue-remove") {
        if (list === "queue" && lists.queue[idx]) { lists.queue.splice(idx, 1); view.queueEdited = true; openSheet("queue"); }
      }
      else if (act === "sheet-close") { closeSheet(); }
      else if (act === "clear-queue") { lists.queue = []; view.queueEdited = true; openSheet("queue"); }
      else if (act === "open-player") { view.playerOpen = true; renderPlayer(); }
      else if (act === "close-player") { view.playerOpen = false; qs("#music-player").setAttribute("hidden", ""); }
      else if (act === "toggle") { if (core().togglePlayPause) core().togglePlayPause(); setTimeout(function () { syncPlayer(); syncMini(); }, 60); }
      else if (act === "prev") { core().playPrev && core().playPrev(); }
      else if (act === "next") { core().playNext && core().playNext(); }
      else if (act === "shuffle") { setMode("shuffle"); }
      else if (act === "loop") { setMode(getMode() === "loop" ? "one" : "loop"); }
      else if (act === "follow") { toggleFollow(); }
      else if (act === "listen-together") { if (core().openListenTogether) core().openListenTogether(); else toast("一起听暂未开放"); }
      else if (act === "like") { toggleLike(); }
      else if (act === "toggle-lyrics") { view.lyrics = !view.lyrics; view.lrcManual = false; renderPlayer(); }
      else if (act === "lrc-jump") {
        var l = (pstate().lyricLines || [])[idx];
        if (l && audioEl()) { audioEl().currentTime = l.time; view.lrcManual = false; syncPlayer(); }
      }
      else if (act === "lrc-trans") { toast("这首歌没有翻译"); }
      else if (act === "lrc-locate") { locateLyric(); }
      else if (act === "quick") { quickAction(idx); }
      else if (act === "open-pl") { openPlaylist(t.getAttribute("data-pl"), playlistName(t.getAttribute("data-pl"))); }
      else if (act === "open-ne") { openPlaylist(t.getAttribute("data-pl"), titleOf(t), "ne"); }
      else if (act === "ne-daily") { openPlaylist("__daily__", "每日推荐"); }
      else if (act === "recent") { openRecent(); }
      else if (act === "back") { setPage(view.plFrom === "home" ? "home" : "me"); }
      else if (act === "menu") {
        /* 主题注释「点击功能不变」：搜索有结果时是返回箭头→清空回搜索首页，其余回首页 */
        if (view.tab === "search" && lists.results.length) { lists.results = []; view.searched = ""; setPage("search", { keepPlayer: true }); }
        else if (view.tab !== "home") { view.playerOpen = false; setPage("home"); }
      }
      else if (act === "h_new") { newPlaylist(); }
      else if (act === "h_settings" || act === "open-settings") { openSettings(); }
      else if (act === "h_theme") { toggleTheme(); }
      else if (act === "h_search") { view.playerOpen = false; setPage("search"); }
      else if (act === "h_searchlib") { view.playerOpen = false; setPage("search"); focusSearch(); }
      else if (act === "h_history") { openRecent(); }
      else if (act === "h_clear") { view.query = ""; view.searched = ""; lists.results = []; setPage("search", { keepPlayer: true }); }
      else if (act === "do-search") {
        /* 有结果时主题把这个按钮画成清除键，先判断当前是不是清除态 */
        if (lists.results.length) { view.query = ""; view.searched = ""; lists.results = []; setPage("search", { keepPlayer: true }); }
        else doSearch((qs("#ovo-q") || {}).value || "");
      }
      else if (act === "more-results") { toast("已经到底啦"); }
      else if (act === "cat") {
        /* 分类切换：更新选中态并重跑当前关键词的搜索（后端只回歌曲，
           非歌曲分类按类型在前端过滤，无对应数据时保留歌曲结果并提示） */
        view.searchCat = Math.max(0, Math.min(CATS.length - 1, +t.getAttribute("data-cat-idx") || 0));
        if (view.searched) doSearch(view.searched); else setPage("search", { keepPlayer: true });
        toast(CATS[view.searchCat]);
      }
      else if (act === "opt-like") { toggleLike(view.sheetSong); closeSheet(); }
      else if (act === "opt-add") { addToPlaylist(view.sheetSong); }
      else if (act === "opt-quality") { toast("当前是极高音质"); }
      else if (act === "opt-fx") { toast("音效暂未开放"); }
      else if (act === "pl-fav") { toast("已收藏到歌单"); }
      else if (act === "pl-dl") { toast("离线下载暂未开放"); }
      else if (act === "pl-manage") { setPage("me"); }
    });

    stage.addEventListener("input", function (e) {
      if (e.target.id === "ovo-q") view.query = e.target.value;
      else if (e.target.classList.contains("sp-progress")) {
        view.seeking = true;
        if (audioEl()) audioEl().currentTime = +e.target.value;
        syncPlayer();
      }
    });
    stage.addEventListener("change", function (e) {
      if (e.target.classList.contains("sp-progress")) { view.seeking = false; syncPlayer(); }
    });
    stage.addEventListener("keydown", function (e) {
      if (e.target.id === "ovo-q" && e.key === "Enter") doSearch(e.target.value);
    });
    stage.addEventListener("scroll", function (e) {
      if (e.target.classList && e.target.classList.contains("music-lyrics")) {
        view.lrcManual = true;
        clearTimeout(stage.__lrcTimer);
        stage.__lrcTimer = setTimeout(function () { view.lrcManual = false; }, 3000);
      }
    }, true);
  }

  function titleOf(el) { var s = el.querySelector("strong"); return s ? s.textContent : "歌单"; }
  function playlistName(id) {
    var p = (core().getPlaylists() || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.name : "歌单";
  }

  function openRecent() {
    if (!lists.recent.length) { toast("还没有播放记录"); return; }
    view.plId = "__recent__";
    view.plName = "最近播放";
    view.plFrom = view.tab === "playlist" ? view.plFrom : view.tab;
    lists.pl = lists.recent;
    setPage("playlist");
  }

  function toggleLike(song) {
    var s = song || pstate().currentSong;
    if (!s) { toast("先放首歌吧"); return; }
    if (isFav(s)) {
      core().removeSong && core().removeSong(core().FAV_ID, s.id);
      toast("已取消红心");
    } else {
      core().addSong && core().addSong(core().FAV_ID, s);
      toast("已喜欢");
    }
    renderPlayer();
    if (view.tab === "playlist" || view.tab === "me" || view.tab === "home") setPage(view.tab, { keepPlayer: true });
  }

  function addToPlaylist(song) {
    var s = song || pstate().currentSong;
    if (!s) return;
    var mine = (core().getPlaylists() || []).filter(function (p) { return !p.isDefault; });
    if (!mine.length) { newPlaylist(); closeSheet(); return; }
    core().addSong && core().addSong(mine[0].id, s);
    toast("已加入「" + mine[0].name + "」");
    closeSheet();
  }

  function newPlaylist() {
    var name = window.prompt("新歌单名称", "我的歌单");
    if (!name) return;
    var arr = core().getPlaylists() || [];
    arr.push({ id: "pl_" + Date.now(), name: name, createdAt: Date.now() });
    core().savePlaylists && core().savePlaylists();
    toast("已创建「" + name + "」");
    setPage(view.tab === "playlist" ? "me" : view.tab, { keepPlayer: true });
  }

  function quickAction(idx) {
    var fav = songs(core().FAV_ID);
    var up = songs(core().UPL_ID);
    var ne = neState();
    if (idx === 1) { openPlaylist(core().FAV_ID, "我喜欢的音乐", "home"); return; }
    if (idx === 2) {
      var pool = (ne.daily && ne.daily.length ? ne.daily : lists.recent);
      if (!pool.length) { toast("登录网易云后可用"); openSettings(); return; }
      lists.pl = pool; setPage("playlist"); return;
    }
    if (idx === 3) {
      if (!fav.length) { toast("先收藏几首歌吧"); return; }
      lists.pl = fav.slice().sort(function () { return Math.random() - 0.5; });
      playFrom("pl", 0);
      return;
    }
    if (idx === 4) { openPlaylist("__daily__", "私人雷达"); return; }
    if (idx === 5) { if (up.length) { openPlaylist(core().UPL_ID, "本地音乐", "home"); return; } setPage("search"); return; }
    setPage("search");
  }

  var MODE_NAME = { shuffle: "随机播放", one: "单曲循环", loop: "顺序播放" };
  function getMode() { var f = core().getPlayMode; return (f && f()) || "loop"; }
  function setMode(m) {
    if (!core().setPlayMode) { toast("播放顺序"); return; }
    core().setPlayMode(getMode() === m && m === "shuffle" ? "loop" : m);
    toast(MODE_NAME[getMode()] || "播放顺序");
    syncPlayer();
  }

  /* 底栏和播放页那一格的「关注」：主题只是文字装饰，功能接在当前歌曲的歌手上 */
  function toggleFollow() {
    var s = pstate().currentSong;
    if (!s) { toast("先放首歌吧"); return; }
    var name = String(s.artist || s.artists || "").split(/[\/&;,、,，]/)[0].trim();
    if (!name) { toast("这首歌没有歌手信息"); return; }
    var arr = [];
    try { arr = JSON.parse(ls("radioFollows") || "[]"); } catch (e) { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    var i = arr.indexOf(name);
    if (i >= 0) { arr.splice(i, 1); toast("已取消关注 " + name); } else { arr.push(name); toast("已关注 " + name); }
    ls("radioFollows", JSON.stringify(arr));
  }

  function focusSearch() {
    var input = qs("#ovo-q");
    if (input) input.focus();
  }

  function toggleTheme() {
    var screen = screenEl();    var next = screen.getAttribute("data-theme") === "dark" ? "light" : "dark";
    ls(THEME_KEY, next);
    applyTheme();
    applyVars();
    toast(next === "dark" ? "已切换到夜间" : "已切换到日间");
  }

  /* 设置页保留原来的皮肤：临时把旧外壳露出来 */
  function openSettings() {
    var screen = screenEl();
    if (!screen) return;
    closeSheet();
    screen.classList.add("rv-show-settings");
    if (core().gotoSettings) core().gotoSettings();
    if (screen.__ovoHook) return;
    screen.__ovoHook = true;
    screen.addEventListener("click", function (e) {
      if (!screen.classList.contains("rv-show-settings")) return;
      if (!e.target.closest("#rv-menu-btn, #rv-topbar-action")) return;
      setTimeout(function () {
        var v = document.getElementById("rv-view-settings");
        if (v && v.classList.contains("active")) return;
        screen.classList.remove("rv-show-settings");
      }, 30);
    }, true);
  }

  function refresh() {
    if (!isOvo()) return;
    if (!stage) { build(); return; }
    renderMini();
    renderPlayer();
    markCurrent();
  }

  function init() {
    if (!isOvo()) return;
    try { lists.recent = JSON.parse(ls(RECENT_KEY) || "[]") || []; } catch (e) { lists.recent = []; }
    build();
  }

  window.RadioOvo = {
    init: init,
    build: build,
    refresh: refresh,
    isOvo: isOvo,
    openPlaylist: openPlaylist,
    openSettings: openSettings,
    setPage: setPage,
    openPlayer: function (open) { view.playerOpen = open !== false; renderPlayer(); }
  };

  function boot() {
    if (!window.RadioApp) { setTimeout(boot, 150); return; }
    init();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
