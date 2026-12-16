// ============================================================
// 按 APP 懒加载脚本 / 样式 / 大块数据
// 启动时不再一次性加载所有 APP 的脚本和 CSS，点进哪个 APP 才加载哪个
// 加载完成前 switchScreen 会等它，加载完再进入页面
// ============================================================
(function () {
    'use strict';

    var GROUPS = {
        'engawa': {
            css: ['css/modules/engawa.css?v=20261211fs1'],
            js: [
                'js/data/engawa-artworks.js?v=20261211fs1',
                'js/data/engawa/engawa_data.js?v=20261211fs1',
                'js/data/engawa/engawa_history.js?v=20261211fs1',
                'js/modules/engawa.js?v=20261211fs1'
            ]
        },
        'jili': {
            css: ['css/modules/jili.css?v=20261213jl1'],
            js: [
                'js/modules/jili_core.js?v=20261213jl1',
                'js/modules/jili_html.js?v=20261211fs1',
                'js/modules/jili.js?v=20261213jl1'
            ],
            tables: ['worldBooks']
        },
        'tmoment': {
            css: [
                'css/modules/tmoment.css?v=20261216blk6',
                'css/modules/tmoment_nuo.css?v=20261215tm100',
                'css/modules/tmoment_extra.css?v=20261217css1'
            ],
            js: ['js/modules/tmoment_html.js?v=20261217css1']
        },
        'xhs': {
            css: ['css/modules/xiaohongshu.css?v=20261211fs1'],
            js: [
                'js/modules/xiaohongshu_core.js?v=20261211fs1',
                'js/modules/xiaohongshu_html.js',
                'js/modules/xiaohongshu.js?v=20261211fs1'
            ]
        },
        'preset': {
            css: ['css/modules/preset_app.css?v=20261216ed1'],
            js: ['js/modules/preset_app.js?v=20261216ed2']
        },
        'mailbox': {
            css: ['css/modules/mailbox.css?v=20261211fs1'],
            js: ['js/modules/mailbox.js?v=20261212ft1']
        },
        'radio': {
            css: [
                'css/modules/radio.css?v=20261211fs1',
                'css/modules/radio_ovo_host.css?v=20261211fs1',
                'css/modules/radio_ovo.css?v=20261211fs1'
            ],
            js: [
                'js/modules/radio_html.js',
                'js/modules/radio.js?v=20261211fs1',
                'js/modules/radio_ovo.js?v=20261211fs1'
            ]
        },
        'reader': {
            css: [
                'css/modules/reader.css',
                'css/modules/nest-bookshelf/nest-bookshelf.css'
            ],
            js: [
                'js/modules/nest-bookshelf/react.min.js',
                'js/modules/nest-bookshelf/react-dom.min.js',
                'libs/jszip.min.js',
                'js/modules/nest-bookshelf/nest-parsers.js',
                'js/modules/nest-bookshelf/nest-segment-motion.js',
                'js/modules/reader_html.js',
                'js/modules/nest-bookshelf/nest-app.js'
            ],
            amdGuardCount: 3
        },
        'worldbook': {
            js: ['js/modules/worldbook.js?v=20261218wb4'],
            tables: ['worldBooks'],
            afterLoad: async function () {
                if (typeof setupWorldBookApp === 'function') {
                    try { await setupWorldBookApp(); } catch (e) { console.warn('[LazyApps] 世界书初始化失败:', e); }
                }
            }
        },
        'peek': {
            css: ['css/modules/peek.css?v=20261211fs1'],
            js: ['js/modules/peek.js?v=20261213block3'],
            afterLoad: function () {
                if (typeof setupPeekFeature === 'function') {
                    try { setupPeekFeature(); } catch (e) { console.warn('[LazyApps] 偷看手机初始化失败:', e); }
                }
            }
        },
        'xmods': {
            js: [
                'js/modules/x_bridge.js?v=20261211fs1',
                'js/modules/x_timelines.js?v=20261211fs1',
                'js/modules/x_following.js?v=20261211fs1',
                'js/modules/x_presets.js?v=20261211fs1',
                'js/modules/x_render_fix.js?v=20261211fs1',
                'js/modules/x_search_ui.js?v=20261211fs1',
                'js/modules/x_tweet_detail.js?v=20261211fs1'
            ]
        },
        'tables-chat': { tables: ['worldBooks', 'myStickers'] },
        'tables-worldbook': { tables: ['worldBooks'] },
        'tables-myStickers': { tables: ['myStickers'] }
    };

    // 页面 -> 需要加载的组
    var SCREEN_GROUPS = {
        'engawa-screen': ['engawa'],
        'jili-screen': ['jili'],
        'xiaohongshu-screen': ['xhs'],
        'preset-app-screen': ['preset'],
        'mailbox-screen': ['mailbox'],
        'radio-screen': ['radio'],
        'reader-bookshelf-screen': ['reader'],
        'tmoment-screen': ['tmoment'],
        'tmoment-reader-screen': ['tmoment'],
        'tmoment-settings-screen': ['tmoment'],
        'world-book-screen': ['worldbook'],
        'edit-world-book-screen': ['worldbook'],
        'chat-list-screen': ['tmoment', 'tables-chat', 'peek'],
        'chat-room-screen': ['tmoment', 'tables-chat', 'peek'],
        'x-social-screen': ['xmods'],
        'peek-screen': ['peek'],
        'peek-steps-screen': ['peek'],
        'peek-messages-screen': ['peek'],
        'peek-blacklist-screen': ['peek'],
        'peek-conversation-screen': ['peek'],
        'peek-memos-screen': ['peek'],
        'peek-memo-detail-screen': ['peek'],
        'peek-cart-screen': ['peek'],
        'peek-transfer-station-screen': ['peek'],
        'peek-browser-screen': ['peek'],
        'peek-drafts-screen': ['peek'],
        'peek-album-screen': ['peek'],
        'peek-unlock-screen': ['peek'],
        'peek-bag-screen': ['peek'],
        'chat-settings-screen': ['worldbook', 'tables-chat'],
        'group-settings-screen': ['worldbook', 'tables-chat'],
        'sticker-manager-screen': ['tables-myStickers'],
        'tutorial-screen': ['tables-chat'],
        'storage-analysis-screen': ['tables-chat'],
        'contacts-screen': ['tables-worldbook'],
        'diary-screen': ['tables-worldbook'],
        'memory-journal-screen': ['tables-worldbook'],
        'memory-journal-detail-screen': ['tables-worldbook'],
        'calendar-screen': ['tables-worldbook'],
        'douyin-screen': ['tables-worldbook']
    };

    var groupLoaded = {};
    var groupLoading = {};
    var injectedCss = {};
    var injectedJs = {};

    function injectCss(href) {
        if (injectedCss[href]) return injectedCss[href];
        injectedCss[href] = new Promise(function (resolve) {
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            var done = false;
            function finish() { if (done) return; done = true; resolve(); }
            link.onload = finish;
            link.onerror = finish;
            setTimeout(finish, 3000);
            document.head.appendChild(link);
        });
        return injectedCss[href];
    }

    function injectJs(src) {
        if (injectedJs[src]) return injectedJs[src];
        injectedJs[src] = (async function () {
            for (var attempt = 0; attempt < 2; attempt++) {
                var url = attempt === 0 ? src : (src + (src.indexOf('?') >= 0 ? '&' : '?') + '_r=' + Date.now());
                var result = await new Promise(function (resolve) {
                    var s = document.createElement('script');
                    s.src = url;
                    s.async = false;
                    var done = false;
                    function finish(r) { if (done) return; done = true; resolve(r); }
                    s.onload = function () { finish('load'); };
                    s.onerror = function () { finish('error'); };
                    // 超时不做自动重试，避免同一个脚本被重复执行；只清理缓存，用户再点可以重新加载
                    setTimeout(function () { finish('timeout'); }, 30000);
                    (document.body || document.head).appendChild(s);
                });
                if (result === 'load') return true;
                if (result === 'error' && attempt === 0) {
                    console.warn('[LazyApps] 脚本加载失败，重试一次:', src);
                    continue;
                }
                break;
            }
            delete injectedJs[src];
            console.warn('[LazyApps] 脚本加载失败:', src);
            return false;
        })();
        return injectedJs[src];
    }

    async function ensureTables(list) {
        if (!list || !list.length) return true;
        if (typeof window.mieEnsureTablesLoaded === 'function') {
            try { return await window.mieEnsureTablesLoaded(list); } catch (e) { return false; }
        }
        return true;
    }

    function ensureGroup(name) {
        if (groupLoaded[name]) return Promise.resolve(true);
        if (groupLoading[name]) return groupLoading[name];
        var g = GROUPS[name];
        if (!g) return Promise.resolve(true);
        groupLoading[name] = (async function () {
            try {
                var cssReady = Promise.all((g.css || []).map(injectCss));
                var tablesOk = true;
                if (g.tables && g.tables.length) tablesOk = await ensureTables(g.tables);
                var ok = true;
                if (g.amdGuardCount) {
                    // React/JSZip 是 UMD 包，前面有 AMD shim，加载时临时屏蔽 define，避免注册成 AMD 模块
                    var savedDefine = window.define;
                    if (savedDefine && savedDefine.amd) window.define = undefined;
                    try {
                        for (var i = 0; i < g.js.length; i++) {
                            if (i === g.amdGuardCount) {
                                if (savedDefine) window.define = savedDefine;
                            }
                            var stepOk = await injectJs(g.js[i]);
                            if (!stepOk) ok = false;
                        }
                    } finally {
                        if (savedDefine && window.define !== savedDefine) window.define = savedDefine;
                    }
                } else {
                    for (var j = 0; j < (g.js || []).length; j++) {
                        var stepOk2 = await injectJs(g.js[j]);
                        if (!stepOk2) ok = false;
                    }
                }
                await cssReady;
                if (!ok || !tablesOk) return false;
                if (g.afterLoad) {
                    try { await g.afterLoad(); } catch (e) { console.warn('[LazyApps] afterLoad 失败:', name, e); }
                }
                groupLoaded[name] = true;
                return true;
            } catch (e) {
                console.warn('[LazyApps] 加载失败:', name, e);
                return false;
            } finally {
                delete groupLoading[name];
            }
        })();
        return groupLoading[name];
    }

    function hasScreen(screenId) {
        return !!(SCREEN_GROUPS[screenId] && SCREEN_GROUPS[screenId].length);
    }

    function isLoaded(screenId) {
        var list = SCREEN_GROUPS[screenId];
        if (!list || !list.length) return true;
        return list.every(function (name) { return !!groupLoaded[name]; });
    }

    function ensure(screenId) {
        var list = SCREEN_GROUPS[screenId];
        if (!list || !list.length) return Promise.resolve(true);
        return Promise.all(list.map(ensureGroup)).then(function (res) {
            return res.every(Boolean);
        });
    }

    window.MieLazyApps = {
        hasScreen: hasScreen,
        isLoaded: isLoaded,
        ensure: ensure,
        ensureGroup: ensureGroup
    };
})();