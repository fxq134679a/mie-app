// --- 桌面排法（js/modules/home_arrange.js）---
// 移植自 lianhuan（MIT）blocks/home + blocks/physics：
//   垂丝/横渡/灯串 = silk-rope.js 一个舞台三种 mode
//   纸夹 = paper-clip.js + demo-paper.html 的七张纸（几何在 home_arrange_data.js）
//   散摞 = stack.js + demo-stack.html 的五摞纸片
// 映射：桌面 App → 丝线卡（每页 13 张）/ 纸夹纸（每页 6 张）/ 散摞纸片（每页 13 片）
//   一个画布放不下所有 App 时自动分页（知识库/日历/小红书/商城/情侣空间…这些后加的
//   App 不会因为超出 13 个就消失）：底部圆点可点，空白处左右滑也能翻页；
//   App 少到一页放得下时和以前一模一样，不出现圆点。
// 点按两段式：第一下浮起/绷紧，第二下打开对应 App —— 启动统一走 window.launchHomeApp
//   （与方块桌面图标同一套前置渲染/打开逻辑，新 App 只要在那边接上，排法里也能正常打开）
(function () {
    'use strict';

    var MODES = [
        { id: 'grid', label: '原生' },
        { id: 'drape', label: '垂丝' },
        { id: 'blinds', label: '横渡' },
        { id: 'lantern', label: '灯串' },
        { id: 'paper', label: '纸夹' },
        { id: 'stack', label: '散摞' }
    ];
    var SILK_MODES = ['drape', 'blinds', 'lantern'];

    /* 每种排法一页能放几个 App（丝线固定 13 个挂点、纸夹 6 张可用纸、散摞 13 片纸） */
    var CAP_SILK = 13, CAP_PAPER = 6, CAP_STACK = 13;

    var silkInst = null;
    var current = 'grid';
    var apps = [];          // [{name, target}]
    var inited = false;
    var hostScreen = null;  // setup 传进来的 #home-screen
    var pageByMode = {};    // 每种排法各自记当前在第几页

    /* ── 纸夹纸面上的辅文（英文 / 韩文，不用日文）：每张纸除了 App 名字，再配三行——
       顶部英文小眉标 en、名字下面韩文 ko、再下一行英文短句 line。按 App 名查表，查不到用通用词。
       纸夹卡片文字全部走 CSS（css/modules/lianhuan_home.css「纸夹纸面辅文」那一段），paper-clip.js 原封不动。 ── */
    var PAPER_COPY = {
        '微信': { en: 'CHAT · FRIENDS', ko: '친구와 대화', line: 'Say hi to friends', big: 'Little hellos, long talks, and the people who feel like home.' },
        'instagram': { en: 'PHOTO · STORY', ko: '사진과 기록', line: 'Share your moments' },
        '世界书': { en: 'LORE · WORLD', ko: '세계관 노트', line: 'Where worlds begin' },
        '预设': { en: 'PRESET · PROMPT', ko: '프리셋 모음', line: 'Ready-made settings' },
        '炼金术': { en: 'ALCHEMY · MIX', ko: '연금술 실험', line: 'Mix a little magic' },
        '美化': { en: 'THEME · STYLE', ko: '꾸미기', line: 'Make it yours' },
        '信箱': { en: 'MAIL · LETTERS', ko: '편지함', line: 'Letters for you' },
        '钱包': { en: 'WALLET · COINS', ko: '지갑', line: 'Coins & coupons' },
        '记忆': { en: 'MEMORY · MOMENTS', ko: '추억 보관함', line: 'Keep the good days', big: 'A quiet shelf for the days worth keeping — photos, voices, little things.' },
        '吃了么': { en: 'EAT · TODAY', ko: '오늘 뭐 먹지?', line: "What's for dinner" },
        '抖音': { en: 'VIDEO · SHORTS', ko: '짧은 영상', line: 'Scroll a little' },
        'Steam': { en: 'GAME · LIBRARY', ko: '게임 라이브러리', line: 'Pick a game' },
        '小组件': { en: 'WIDGET · HOME', ko: '위젯', line: 'Small things on home' },
        '推特': { en: 'POST · NEWS', ko: '실시간 소식', line: "What's happening" },
        '知识库': { en: 'WIKI · NOTES', ko: '지식 창고', line: 'Notes & answers' },
        '日历': { en: 'CALENDAR · PLAN', ko: '일정 관리', line: 'Plan the week' },
        'App Store': { en: 'STORE · APPS', ko: '앱 스토어', line: 'Find new apps' },
        '商城': { en: 'SHOP · FINDS', ko: '쇼핑몰', line: 'Nice little finds' },
        '小红书': { en: 'NOTES · LIFE', ko: '일상 공유', line: 'Tips & daily life' },
        '叽哩叽哩': { en: 'ANIME · CLIPS', ko: '애니 클립', line: 'Watch something fun' },
        '同页': { en: 'JOURNAL · PAGE', ko: '같은 페이지', line: 'Write on one page' },
        '日记': { en: 'DIARY · TODAY', ko: '오늘의 일기', line: 'Dear diary' },
        '此时此刻': { en: 'NOW · MOOD', ko: '지금 이 순간', line: 'Right here, right now' },
        '情侣空间': { en: 'TWO · US', ko: '우리 둘만의 공간', line: 'Just the two of us' }
    };
    function paperCopy(name) { return PAPER_COPY[name] || { en: 'APP · HOME', ko: '앱', line: 'Open app' }; }
    function pad2(n) { return (n < 10 ? '0' : '') + n; }
    function todayStamp() {
        var d = new Date(), w = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
        return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' · ' + w;
    }

    function isSilk(m) { return SILK_MODES.indexOf(m) >= 0; }
    function capOf(m) { return m === 'paper' ? CAP_PAPER : (m === 'stack' ? CAP_STACK : CAP_SILK); }
    function esc(s) {
        return String(s).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    }
    function uniqueName(base, i) { return base; }

    /* ── App 清单：由 setupHomeScreen 传入 ── */
    function setApps(list) { apps = (list || []).filter(function (a) { return a && a.name && a.target; }); }

    /* ── 分页 ── */
    function pageCount(mode) { return Math.max(1, Math.ceil(apps.length / capOf(mode))); }
    function curPage(mode) {
        var n = pageCount(mode), p = pageByMode[mode] | 0;
        if (p < 0) p = 0;
        if (p > n - 1) p = n - 1;
        pageByMode[mode] = p;
        return p;
    }
    /* 纸夹每页最大那张纸（该页第 6 张，DOM 里排在最后、正文字号也最大）留给最常用的 App：
       微信、记忆 不管排到哪一页都换到这张大纸上，同页其余 App 保持原来顺序。
       （换位规则只动纸夹，丝线/散摞的排列顺序不变） */
    var PAPER_BIG_PREF = ['微信', '记忆'];
    function bigOnPaper(list) {
        if (list.length < CAP_PAPER) return list;
        for (var i = 0; i < PAPER_BIG_PREF.length; i++) {
            var at = -1;
            for (var k = 0; k < list.length; k++) {
                if (list[k].name === PAPER_BIG_PREF[i]) { at = k; break; }
            }
            if (at >= 0) {
                if (at === list.length - 1) return list;
                var out = list.slice();
                out[at] = list[list.length - 1];
                out[list.length - 1] = list[at];
                return out;
            }
        }
        return list;
    }
    function sliceOf(mode) {
        var c = capOf(mode), p = curPage(mode);
        var list = apps.slice(p * c, p * c + c);
        if (mode === 'paper') list = bigOnPaper(list);
        return list;
    }
    function dotsHTML(mode) {
        var n = pageCount(mode), p = curPage(mode), out = '';
        for (var i = 0; i < n; i++) {
            out += '<button type="button" class="lh-dot" data-lh-page="' + i + '" aria-label="第 ' + (i + 1) + ' 页"'
                + (i === p ? ' aria-current="true"' : '') + '></button>';
        }
        return out;
    }
    function updatePager(wrap) {
        var box = wrap && wrap.querySelector('.lh-pager');
        if (!box) return;
        var n = pageCount(current);
        box.style.display = n > 1 ? '' : 'none';
        box.innerHTML = n > 1 ? dotsHTML(current) : '';
    }

    /* ── 打开 App：统一走 ui.js 的 launchHomeApp（和方块桌面图标同一套逻辑） ── */
    function openTarget(target) {
        if (!target) return;
        if (typeof window.launchHomeApp === 'function') { window.launchHomeApp(target); return; }
        if (typeof window.switchScreen === 'function') { window.switchScreen(target); return; }
        if (typeof switchScreen === 'function') switchScreen(target);
    }
    function openAppByName(name) {
        var hit = apps.find(function (a) { return a.name === name; });
        if (hit) {
            openTarget(hit.target);
            return true;
        }
        return false;
    }
    // 纸夹 / 散摞的第二段点按走 window.openEntry（paper-clip.js / stack.js 内部约定）
    window.openEntry = function (name) {
        if (current !== 'paper' && current !== 'stack') return false;
        return openAppByName(name);
    };

    /* ── DOM ── */
    /* 只给「这一页」的 App 建卡片：silk-rope 的挂点按卡片下标（0..n-1）对位，
       少几张就自动少挂几根，从第 0 个挂点排起 —— 不用补 hidden 占位卡。 */
    function buildSilkBox(list) {
        var cards = '';
        var n = Math.min(CAP_SILK, list.length);
        for (var i = 0; i < n; i++) {
            cards += '<div class="silkcard" data-card="' + i + '" data-home-app data-target="' + esc(list[i].target) + '"><b>' + esc(list[i].name) + '</b></div>';
        }
        return '<div data-home="silk" hidden><div class="silkstage" data-stage>'
            + '<svg data-svg aria-hidden="true"></svg>' + cards
            + '<div class="silkhint" data-hint></div>'
            + '</div></div>';
    }
    function buildCanvasBox(kind, markup) {
        return '<div data-home="' + kind + '" hidden><div class="lh-canvas-wrap"><div class="hstage">' + markup + '</div></div></div>';
    }

    /* 把 App 名写进纸夹的纸 / 散摞的纸片。
       纸上的排版照原件（_ref/lianhuan core/web/index.html 247479 起）：
       眉标小字 + 大标题 + 副标题三行。这里只换文字，口径同上游 paintPaper：
       换 b / i 的内容。但上游 paintPaper 保留眉标，是因为正式应用里眉标配的是
       真实数据（NOW PLAYING 配真实在听的歌）；mie 把纸重用成 App 启动器，
       眉标和 b/i 之后的剩余节点（book 的进度条、moment 的第二条假动态）都
       对不上号 —— 一律清掉，不拿上游演示的假数据装作有内容（上游自己的口径：
       「没有的就是没有」）。
       这一页不够放时（最后一页不满 6 张），多出来的纸片用 visibility:hidden 藏起
       （不用 display:none —— 物理初始化还要量它的 offsetWidth/offsetHeight，量成 0
       整张纸的折角几何就废了），藏起来也不会收到点击。 */
    /* data-home-app：标给那些「点桌面图标才做事」的模块看的（日记书架刷新、同页直接落本子
       都只认 .app-icon[data-target=…]，排法里的卡片不是 .app-icon，带上这个标记就都认） */
    function hideSlip(slip, off) {
        slip.style.visibility = off ? 'hidden' : '';
        slip.style.pointerEvents = off ? 'none' : '';
        if (off) {
            slip.removeAttribute('data-home-app');
            slip.setAttribute('data-sub', '');
            slip.removeAttribute('data-target');
        } else {
            slip.setAttribute('data-home-app', '');
        }
    }
    function relabelPaper(root, list) {
        var slips = Array.prototype.slice.call(root.querySelectorAll('[data-slip]'));
        var usable = slips.filter(function (s) { return !s.hasAttribute('data-retired'); });
        // 撤掉的那张（hidden）清掉上游演示的假文案就行
        slips.forEach(function (slip) {
            if (!slip.hasAttribute('data-retired')) return;
            var body = slip.querySelector('[data-body]');
            if (body) body.innerHTML = '';
        });
        usable.forEach(function (slip, i) {
            var app = list[i];
            if (!app) { hideSlip(slip, true); return; }
            hideSlip(slip, false);
            slip.setAttribute('data-sub', app.name);
            slip.setAttribute('data-target', app.target);
            var body = slip.querySelector('[data-body]');
            if (!body) return;
            var cp = paperCopy(app.name);
            var eyebrow = body.querySelector('span');
            if (eyebrow) eyebrow.textContent = cp.en;   // 顶部英文小眉标
            var b = body.querySelector('b');
            if (b) b.textContent = app.name;    // 角标 em（上游演示的假条数）一并去掉
            /* 名字下面那行「点两下打开」不要了：整个 <i> 拿掉（paper-clip.js 的 meta 是可选节点，null 会跳过） */
            var it = body.querySelector('i');
            if (it) it.remove();
            /* b 之后的剩余节点全是演示数据（进度条 / 分割线 / 假评论），砍掉 */
            if (b) while (b.nextElementSibling) b.nextElementSibling.remove();
            if (!b) return;
            /* ── 纸面辅文（纯文字，英文/韩文）：先清掉上一页留下的 ── */
            Array.prototype.slice.call(body.querySelectorAll('.pp-ko,.pp-line,.pp-big,.pp-stamp')).forEach(function (n) { n.remove(); });
            var ko = document.createElement('span'); ko.className = 'pp-ko'; ko.textContent = cp.ko;
            var ln = document.createElement('span'); ln.className = 'pp-line'; ln.textContent = cp.line;
            b.parentNode.insertBefore(ko, b.nextSibling);
            b.parentNode.insertBefore(ln, ko.nextSibling);
            if (slip.getAttribute('data-cell') === 'moment') {
                var big = document.createElement('span');
                big.className = 'pp-big'; big.textContent = cp.big || cp.line;
                b.parentNode.insertBefore(big, ln.nextSibling);
                var sgn = document.createElement('span');
                sgn.className = 'pp-stamp';
                sgn.textContent = todayStamp();
                body.appendChild(sgn);
            }
        });
    }
    function relabelStack(root, list) {
        var leaves = Array.prototype.slice.call(root.querySelectorAll('[data-leaf]'));
        leaves.forEach(function (leaf, i) {
            var app = list[i];
            if (!app) { hideSlip(leaf, true); return; }
            hideSlip(leaf, false);
            leaf.setAttribute('data-sub', app.name);
            leaf.setAttribute('data-target', app.target);
            // 小标签行（MAIN 之类装饰字）删掉，名字写进 <b>
            var b = leaf.querySelector('b');
            Array.prototype.slice.call(leaf.querySelectorAll('span')).forEach(function (sp) {
                if (b && sp.nextElementSibling === b) sp.remove();
            });
            if (b) b.textContent = app.name;
        });
        // 上游演示用的假分组名（聊天/心情…）不是本应用的，一律清掉
        Array.prototype.slice.call(root.querySelectorAll('[data-sname]')).forEach(function (s) { s.textContent = ''; });
    }

    /* 物理脚本（纸夹/散摞）在加载时绑定现有 DOM —— 渲染后要重放。
       用 fetch+eval 同步重放，比重复插 <script src> 可靠（后者偶发不执行）。
       ★ 加载失败绝不静默：本地服务器偶发 RESET 会把 fetch 打掉，之前这里
         Promise.all(..., done) 直接把失败吞了 —— 物理脚本没 eval，纸夹/散摞
         整个死掉（纸不动、点按没反应），页面上一行报错都没有，时好时坏全看
         网络脸色。现在：单脚本重试 3 次，仍失败就地报错，绝不假装加载成功。 */
    var PHYS_SRC = { paper: null, stack: null };
    var PHYS_URL = {
        paper: 'js/vendor/lianhuan/paper-clip.js',
        stack: 'js/vendor/lianhuan/stack.js'
    };
    function fetchPhys(k, n) {
        return fetch(PHYS_URL[k]).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.text();
        }).then(function (t) {
            PHYS_SRC[k] = t;
        }).catch(function (e) {
            if (n < 3) {
                return new Promise(function (res) { setTimeout(res, 300 * (n + 1)); })
                    .then(function () { return fetchPhys(k, n + 1); });
            }
            throw e;
        });
    }
    function ensurePhys(done) {
        var keys = ['paper', 'stack'].filter(function (k) { return !PHYS_SRC[k]; });
        if (!keys.length) { done(); return; }
        Promise.all(keys.map(function (k) {
            return fetchPhys(k, 0).catch(function (e) {
                console.error('[HomeArrange] 物理脚本加载失败（已重试）：', k, e);
            });
        })).then(done, done);
    }
    function replayPhysics() {
        ['paper', 'stack'].forEach(function (k) {
            if (!PHYS_SRC[k]) {
                console.error('[HomeArrange] 物理脚本缺失，' + (k === 'paper' ? '纸夹' : '散摞') + '不会动 —— 检查上面的加载报错');
                return;
            }
            try { (new Function(PHYS_SRC[k]))(); } catch (e) { console.error('[HomeArrange] 重放物理失败：', k, e); }
        });
    }

    function initSilk(boxSilk, homeScreen) {
        if (!window.SilkRope || !boxSilk || !isSilk(current)) return;
        var stage = boxSilk.querySelector('[data-stage]');
        if (!stage) return;
        silkInst = window.SilkRope(stage, {
            mode: current,
            isActive: function () {
                return isSilk(current)
                    && homeScreen.classList.contains('active')
                    && !boxSilk.hidden;
            },
            onOpen: function (el) {
                var t = el && el.getAttribute('data-target');
                if (t) openTarget(t);
            }
        });
    }

    /* ── 翻页：只换「这一页摆哪些 App」，不重建物理（纸夹/散摞的纸还是那几张，只换字） ── */
    function applyPage() {
        if (!hostScreen) return;
        var wrap = hostScreen.querySelector('.lh-mode-wrap');
        if (!wrap) return;
        var list = sliceOf(current);
        if (isSilk(current)) {
            destroySilk();
            var old = wrap.querySelector('[data-home="silk"]');
            if (old) {
                old.outerHTML = buildSilkBox(list);
                var boxSilk = wrap.querySelector('[data-home="silk"]');
                if (boxSilk) {
                    boxSilk.hidden = false;
                    initSilk(boxSilk, hostScreen);
                }
            }
        } else if (current === 'paper') {
            relabelPaper(wrap, list);
            // 把上一页「拿起来」的那张先放下（点一下空白处＝放下，paper-clip 自带的规矩）
            var ps = wrap.querySelector('[data-paperstage]');
            if (ps) { try { ps.dispatchEvent(new MouseEvent('click', { bubbles: false })); } catch (e) { } }
            if (window.paperFit) { try { window.paperFit(); } catch (e) { } }
        } else if (current === 'stack') {
            relabelStack(wrap, list);
            // 把上一页摊开/选中的那摞收回去（空点两下：第一下放开选中，第二下收摞）
            var ss = wrap.querySelector('[data-stackstage]');
            if (ss) {
                try {
                    ss.dispatchEvent(new MouseEvent('click', { bubbles: false }));
                    ss.dispatchEvent(new MouseEvent('click', { bubbles: false }));
                } catch (e) { }
            }
            if (window.stackFit) { try { window.stackFit(); } catch (e) { } }
        }
        updatePager(wrap);
    }
    function goPage(idx) {
        var n = pageCount(current);
        if (n <= 1 || !hostScreen) return;
        idx = Math.max(0, idx | 0);
        if (idx > n - 1) idx = n - 1;
        if (idx === curPage(current)) return;
        pageByMode[current] = idx;
        applyPage();
    }
    /* 圆点点击 + 空白处左右滑翻页（手指按在卡片/纸片上时不抢它的拖动和点按） */
    function wirePager(wrap) {
        wrap.addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('[data-lh-page]') : null;
            if (!b) return;
            e.stopPropagation();
            goPage(+b.getAttribute('data-lh-page'));
        });
        var sx = 0, sy = 0, tracking = false;
        wrap.addEventListener('pointerdown', function (e) {
            if (e.target && e.target.closest && e.target.closest('[data-card],[data-slip],[data-leaf],[data-lh-page]')) { tracking = false; return; }
            sx = e.clientX; sy = e.clientY; tracking = true;
        }, { passive: true });
        wrap.addEventListener('pointerup', function (e) {
            if (!tracking) return;
            tracking = false;
            var dx = e.clientX - sx, dy = e.clientY - sy;
            if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.6) goPage(curPage(current) + (dx < 0 ? 1 : -1));
        }, { passive: true });
        wrap.addEventListener('pointercancel', function () { tracking = false; }, { passive: true });
    }

    /* ── 渲染（每次 setupHomeScreen 调一次，幂等）── */
    function setup(homeScreen, appList) {
        if (!homeScreen || !window.LH_MARKUP) return;
        hostScreen = homeScreen;
        setApps(appList);
        current = (window.db && db.homeArrange) || 'grid';
        if (current === 'grid') { teardown(); return; }
        if (!apps.length) return;

        destroySilk();
        var M = window.LH_MARKUP;
        var list = sliceOf(current);
        var html = '<div class="lh-mode-wrap">'
            + M.wallPaper.replace('<div data-wall data-wall-paper', '<div data-wall data-wall-paper hidden')
            + M.wallStack.replace('<div data-wall data-wall-stack', '<div data-wall data-wall-stack hidden')
            + buildSilkBox(list)
            + buildCanvasBox('paper', M.paper)
            + buildCanvasBox('stack', M.stack)
            + '<div class="lh-pager" role="tablist"></div>'
            + '</div>';
        homeScreen.innerHTML = html;
        homeScreen.classList.add('lh-active');

        var wrap = homeScreen.querySelector('.lh-mode-wrap');
        relabelPaper(wrap, list);
        relabelStack(wrap, list);
        updatePager(wrap);
        wirePager(wrap);

        // 底纸墙跟着排法走
        var wP = wrap.querySelector('[data-wall-paper]');
        var wS = wrap.querySelector('[data-wall-stack]');
        if (wP) wP.hidden = current !== 'paper';
        if (wS) wS.hidden = current !== 'stack';

        // 显示对应容器
        var boxSilk = wrap.querySelector('[data-home="silk"]');
        var boxPaper = wrap.querySelector('[data-home="paper"]');
        var boxStack = wrap.querySelector('[data-home="stack"]');
        if (boxSilk) boxSilk.hidden = !isSilk(current);
        if (boxPaper) boxPaper.hidden = current !== 'paper';
        if (boxStack) boxStack.hidden = current !== 'stack';

        homeScreen.classList.toggle('lh-night', current === 'lantern');

        // 丝线实例
        if (boxSilk && isSilk(current)) initSilk(boxSilk, homeScreen);

        // 纸夹 / 散摞的物理在脚本加载时绑定现有 DOM —— 渲染完重放一遍
        if (current === 'paper' || current === 'stack') {
            window.__paperStageHost = '[data-home="paper"]';
            window.__stackStageHost = '[data-home="stack"]';
            ensurePhys(function () {
                replayPhysics();
                setTimeout(function () {
                    if (current === 'paper' && window.paperFit) window.paperFit();
                    if (current === 'stack' && window.stackFit) window.stackFit();
                }, 60);
            });
        }
        inited = true;
    }

    function destroySilk() {
        if (silkInst) {
            /* 先离开灯串（applyMode 会把进灯串前那套主题还回去），再销毁 */
            try { silkInst.setMode('drape'); } catch (e) { }
            try { silkInst.destroy(); } catch (e) { }
            silkInst = null;
        }
    }
    function teardown() {
        destroySilk();
        inited = false;
    }

    /* ── 切换排法（切过去从第 1 页开始） ── */
    function set(mode) {
        if (MODES.every(function (m) { return m.id !== mode; })) return;
        window.db.homeArrange = mode;
        pageByMode[mode] = 0;
        if (typeof window.saveData === 'function') window.saveData();
        if (mode === 'grid') {
            // 复位状态 + 摘掉画布类，再交给 setupHomeScreen 渲染普通网格
            current = 'grid';
            teardown();
            var hs = document.getElementById('home-screen');
            if (hs) hs.classList.remove('lh-active', 'lh-night');
        }
        // grid 交给 setupHomeScreen 正常渲染；其余走本模块
        if (typeof window.setupHomeScreen === 'function') window.setupHomeScreen();
        else if (mode !== 'grid') current = mode;
    }

    window.HomeArrange = {
        MODES: MODES,
        get mode() { return current; },
        isActive: function () { return inited && current !== 'grid'; },
        isSilkMode: isSilk,
        setup: setup,
        set: set,
        /* 分页：当前第几页 / 一共几页 / 跳到某页 / 当前页摆了哪些 App */
        page: function () { return curPage(current); },
        pages: function () { return pageCount(current); },
        setPage: goPage,
        pageInfo: function () {
            return {
                mode: current,
                page: curPage(current),
                pages: pageCount(current),
                total: apps.length,
                names: sliceOf(current).map(function (a) { return a.name; }),
                targets: sliceOf(current).map(function (a) { return a.target; })
            };
        },
        /* 壳尺寸变了叫一下：三种画布重新量 */
        rebuild: function () {
            if (silkInst) { try { silkInst.rebuild(); } catch (e) { } }
            if (window.paperFit) { try { window.paperFit(); } catch (e) { } }
            if (window.stackFit) { try { window.stackFit(); } catch (e) { } }
        },
        repaint: function () { if (silkInst) { try { silkInst.repaint(); } catch (e) { } } }
    };
})();