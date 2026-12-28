// --- 聊天列表（底栏第二个图标）背景图片设置 ---
(function () {
    'use strict';

    var KEY = 'mie_chat_list_bg_v1';
    var STYLE_KEY = 'mie_chat_list_style_v1'; // 旧版独立磨砂开关，仅用于迁移读取
    var VARIANT_KEY = 'mie_chat_list_variant_v1';
    // 日间主题：v1 经典 / v2 清透 / v4 辉光 / v5 奶白 / frosted 磨砂 / glass 毛玻璃
    // （v3 浸色已下线，保留读取以兼容旧数据 → 回落 v2）
    var VARIANTS = ['v1', 'v2', 'v4', 'v5', 'frosted', 'glass'];
    var VARIANT_NAMES = { v1: '经典', v2: '清透', v4: '辉光', v5: '奶白', frosted: '磨砂', glass: '毛玻璃' };

    // 夜间主题：主屏切到夜间时 Chats 换成这套（材质 + 可选图片/视频背景）
    var NIGHT_VARIANT_KEY = 'mie_chat_list_night_variant_v1';
    var NIGHT_VARIANTS = ['n1', 'n2', 'n3', 'n4'];
    var NIGHT_NAMES = { n1: '墨黑', n2: '磨砂', n3: '曜石', n4: '纯黑' };
    var NIGHT_MEDIA_KEY = 'mie_chat_list_night_media';
    // 夜间背景若取自 Menu 页上传的预设，记下预设 id（只用于高亮，媒体本身仍存在 NIGHT_MEDIA_KEY）
    var NIGHT_PRESET_KEY = 'mie_chat_list_night_preset';

    function readNightPreset() {
        try { return localStorage.getItem(NIGHT_PRESET_KEY) || ''; } catch (e) { return ''; }
    }

    function writeNightPreset(id) {
        try {
            if (id) localStorage.setItem(NIGHT_PRESET_KEY, id);
            else localStorage.removeItem(NIGHT_PRESET_KEY);
        } catch (e) { /* ignore */ }
    }

    function readBg() {
        try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; }
    }

    // 动态页（Moments）白底区域壁纸：应用逻辑在 community.js，这里只负责触发刷新生效
    function applyCommunityBg() {
        try {
            if (window.MieCommunityBg && typeof window.MieCommunityBg.apply === 'function') {
                window.MieCommunityBg.apply();
            }
        } catch (e) { /* ignore */ }
    }

    function saveCommunityWallpaper(url) {
        try {
            if (typeof db !== 'undefined' && db) {
                db.communityWallpaper = url || '';
                if (typeof saveData === 'function') saveData();
            }
        } catch (e) { /* ignore */ }
    }

    // 主屏是否处于夜间（日夜由主屏那个开关控制）
    function isHomeNight() {
        try {
            if (typeof db !== 'undefined' && db && db.homeScreenMode) return db.homeScreenMode !== 'day';
        } catch (e) { /* ignore */ }
        return false;
    }

    function readNightVariant() {
        try {
            var v = localStorage.getItem(NIGHT_VARIANT_KEY);
            return NIGHT_VARIANTS.indexOf(v) >= 0 ? v : 'n1';
        } catch (e) { return 'n1'; }
    }

    // 主题变体：兼容旧数据（旧样式开关 frosted → 迁移为主题；v3 浸色 / v6 暮色已移除 → 回落）
    function readVariant() {
        try {
            var v = localStorage.getItem(VARIANT_KEY);
            if (VARIANTS.indexOf(v) >= 0) return v;
            if (v === 'v3') return 'v2';
            if (localStorage.getItem(STYLE_KEY) === 'frosted') return 'frosted';
            return 'v1';
        } catch (e) { return 'v1'; }
    }

    function cssUrl(url) {
        return 'url("' + String(url).replace(/["\\]/g, '') + '")';
    }

    // 浸色主题取色：从背景图平均取主色调（跳过近白像素），写入 --clb-tint-rgb 供 v3 浸染
    var _tintCache = { url: null, rgb: null };
    function extractTint(url, cb) {
        if (!url) return cb(null);
        if (_tintCache.url === url) return cb(_tintCache.rgb);
        var img = new Image();
        img.onload = function () {
            try {
                var c = document.createElement('canvas');
                c.width = 16; c.height = 16;
                var ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0, 16, 16);
                var d = ctx.getImageData(0, 0, 16, 16).data;
                var r = 0, g = 0, b = 0, n = 0;
                for (var i = 0; i < d.length; i += 4) {
                    if (d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245) continue; // 跳过近白
                    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
                }
                if (!n) { r = 186; g = 208; b = 224; n = 1; }
                var rgb = Math.round(r / n) + ',' + Math.round(g / n) + ',' + Math.round(b / n);
                _tintCache = { url: url, rgb: rgb };
                cb(rgb);
            } catch (e) { cb(null); }
        };
        img.onerror = function () { cb(null); };
        img.src = url;
    }

    function applyTint(url) {
        extractTint(url, function (rgb) {
            var t = rgb || '186, 208, 224'; // 无图/取色失败：中性雾蓝兜底
            try { document.documentElement.style.setProperty('--clb-tint-rgb', t); } catch (e) { /* ignore */ }
        });
    }

    // 顶部朦胧遮罩的高度：顶栏 + 分类栏实测高度，页面由隐藏变可见时自动更新
    function measureTop(screen) {
        var header = screen.querySelector('.chat-list-header');
        var tabs = screen.querySelector('.chat-category-tabs');
        if (!header || !tabs) return;
        var h = header.getBoundingClientRect().height + tabs.getBoundingClientRect().height;
        if (h > 40) screen.style.setProperty('--clb-top-h', Math.round(h) + 'px');
    }

    var _topObserver = null;
    function watchTop(screen) {
        if (_topObserver || typeof ResizeObserver === 'undefined') return;
        var header = screen.querySelector('.chat-list-header');
        var tabs = screen.querySelector('.chat-category-tabs');
        if (!header || !tabs) return;
        _topObserver = new ResizeObserver(function () { measureTop(screen); });
        _topObserver.observe(header);
        _topObserver.observe(tabs);
    }

    // 把已保存的背景图应用到聊天列表页
    function apply() {
        var screen = document.getElementById('chat-list-screen');
        if (!screen) return;
        var night = isHomeNight();
        screen.classList.toggle('chat-list-night-mode', night);
        // 夜间时底部悬浮导航也跟着换黑玻璃（nav 在 body 层级，只能挂在 body 上）
        if (document.body) document.body.classList.toggle('clb-night-body', night);
        screen.classList.remove('chat-list-frosted');
        VARIANTS.forEach(function (v) { screen.classList.remove('chat-list-variant-' + v); });
        NIGHT_VARIANTS.forEach(function (v) { screen.classList.remove('chat-list-nvariant-' + v); });
        measureTop(screen);
        watchTop(screen);

        if (night) {
            screen.classList.add('chat-list-nvariant-' + readNightVariant());
            // 夜间不用日间那张背景图，改走独立图层（图片 / 视频都行）
            screen.style.backgroundImage = '';
            screen.style.backgroundSize = '';
            screen.style.backgroundPosition = '';
            screen.style.backgroundRepeat = '';
            applyNightMedia(screen);
            return;
        }

        hideNightMedia();
        var dayVariant = readVariant();
        if (dayVariant === 'frosted') screen.classList.add('chat-list-frosted');
        else screen.classList.add('chat-list-variant-' + dayVariant);
        var url = readBg();
        applyTint(url);
        if (url) {
            screen.style.backgroundImage = cssUrl(url);
            screen.style.backgroundSize = 'cover';
            screen.style.backgroundPosition = 'center center';
            screen.style.backgroundRepeat = 'no-repeat';
            screen.classList.add('chat-list-has-bg');
        } else {
            screen.style.backgroundImage = '';
            screen.style.backgroundSize = '';
            screen.style.backgroundPosition = '';
            screen.style.backgroundRepeat = '';
            screen.classList.remove('chat-list-has-bg');
        }
    }

    /* ---------- 夜间背景图层（图片 / 视频） ---------- */
    function ensureNightLayer(screen) {
        var layer = document.getElementById('clb-night-layer');
        if (layer) return layer;
        layer = document.createElement('div');
        layer.id = 'clb-night-layer';
        layer.className = 'clb-night-layer';
        layer.innerHTML = '<video id="clb-night-video" muted loop playsinline webkit-playsinline aria-hidden="true"></video>' +
            '<img id="clb-night-img" alt="" aria-hidden="true">';
        screen.insertBefore(layer, screen.firstChild);
        return layer;
    }

    function hideNightMedia() {
        var layer = document.getElementById('clb-night-layer');
        var v = document.getElementById('clb-night-video');
        if (v) {
            try { v.pause(); } catch (e) { /* ignore */ }
            v.removeAttribute('src');
            v.style.display = 'none';
            try { v.load(); } catch (e) { /* ignore */ }
        }
        var img = document.getElementById('clb-night-img');
        if (img) { img.removeAttribute('src'); img.style.display = 'none'; }
        if (layer) layer.classList.remove('on');
        var screen = document.getElementById('chat-list-screen');
        if (screen) screen.classList.remove('chat-list-has-bg');
    }

    function applyNightMedia(screen) {
        var layer = ensureNightLayer(screen);
        var v = document.getElementById('clb-night-video');
        var img = document.getElementById('clb-night-img');
        if (!window.FrameMediaStore) return;
        Promise.all([FrameMediaStore.getBlob(NIGHT_MEDIA_KEY), FrameMediaStore.getUrl(NIGHT_MEDIA_KEY).catch(function () { return ''; })])
            .then(function (res) {
                var blob = res[0], url = res[1];
                if (!blob || !url) { layer.classList.remove('on'); screen.classList.remove('chat-list-has-bg'); return; }
                layer.classList.add('on');
                screen.classList.add('chat-list-has-bg');
                var isVideo = String(blob.type || '').indexOf('video') === 0;
                if (isVideo) {
                    if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
                    v.style.display = 'block';
                    if (v.getAttribute('src') !== url) v.src = url;
                    var p = v.play();
                    if (p && p.catch) p.catch(function () { /* 自动播放受限时保留首帧 */ });
                } else {
                    try { v.pause(); } catch (e) { /* ignore */ }
                    v.style.display = 'none';
                    v.removeAttribute('src');
                    img.style.display = 'block';
                    img.src = url;
                }
            })
            .catch(function () {
                layer.classList.remove('on');
                screen.classList.remove('chat-list-has-bg');
            });
    }

    function pauseNightVideo() {
        var v = document.getElementById('clb-night-video');
        if (!v) return;
        try { v.pause(); } catch (e) { /* ignore */ }
    }

    function resumeNightVideo() {
        var v = document.getElementById('clb-night-video');
        if (!v || v.style.display === 'none' || !v.getAttribute('src')) return;
        var p = v.play();
        if (p && p.catch) p.catch(function () { /* ignore */ });
    }

    // 同步设置页的两个材质下拉
    function sync() {
        var vsel = document.getElementById('clb-variant-select');
        if (vsel) vsel.value = readVariant();
        var nsel = document.getElementById('clb-night-variant-select');
        if (nsel) nsel.value = readNightVariant();
    }

    function open() {
        apply();
        sync();
        renderDuoPicker();
        bindGlobalCssEntry();
        bindKsCoverEntry();
        if (typeof switchScreen === 'function') switchScreen('chat-list-bg-screen');
    }

    // ===== 收藏封面（自「更多」页网格移入设置页） =====
    // 每次进设置页都重新绑一次，保证读到的封面与角色列表是最新的
    function bindKsCoverEntry() {
        var entry = document.getElementById('clb-ks-cover-entry');
        if (!entry) return;
        entry.onclick = function () {
            if (window.Keepsake && window.Keepsake.openCovers) window.Keepsake.openCovers();
            if (typeof switchScreen === 'function') switchScreen('ks-cover-screen');
        };
    }

    // ===== 全局 CSS 美化（自美化 APP 移入的入口） =====
    // 数据仍在 db.globalCss / db.globalCssPresets，此处只负责填充与打开弹层
    var _gceBound = false;
    function bindGlobalCssEntry() {
        var entry = document.getElementById('clb-global-css-entry');
        if (!entry || _gceBound) return;
        _gceBound = true;
        // iOS 直绑（非交互元素委托 click 不派发）
        entry.addEventListener('click', function () {
            var ta = document.getElementById('global-beautification-css');
            if (typeof populateGlobalCssPresetSelect === 'function') populateGlobalCssPresetSelect();
            if (typeof refreshGlobalCssThemeButtons === 'function') refreshGlobalCssThemeButtons();
            if (typeof closeGlobalCssThemePresetPicker === 'function') closeGlobalCssThemePresetPicker();
            var modal = document.getElementById('global-css-modal');
            if (modal) modal.classList.add('visible');
        });

        // 重置：清空输入框并恢复默认（移除已应用的全局样式）
        var resetBtn = document.getElementById('global-css-reset-btn');
        if (resetBtn && !resetBtn._gceResetBound) {
            resetBtn._gceResetBound = true;
            resetBtn.addEventListener('click', function () {
                var ta = document.getElementById('global-beautification-css');
                if (ta) ta.value = '';
                db.globalCss = '';
                if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss();
                else if (typeof applyGlobalCss === 'function') applyGlobalCss('');
                if (typeof saveData === 'function') saveData();
                if (typeof toast === 'function') toast('全局样式已重置');
                else if (typeof showToast === 'function') showToast('全局样式已重置');
            });
        }
    }

    // ===== 更多页双头像设置（角色选择 + 头像区背景） =====
    function renderDuoPicker() {
        var picker = document.getElementById('duo-char-picker');
        if (!picker) return;
        picker.innerHTML = '';
        (db.characters || []).forEach(function (c) {
            var item = document.createElement('button');
            item.type = 'button';
            item.className = 'duo-char-option' + (c.id === db.moreDuoCharId ? ' selected' : '');
            var img = document.createElement('img');
            img.src = c.avatar || '';
            img.alt = '';
            var name = document.createElement('span');
            name.className = 'duo-char-option-name';
            name.textContent = c.remarkName || c.name || '角色';
            item.appendChild(img);
            item.appendChild(name);
            // iOS 直绑（非交互元素委托 click 不派发）
            item.addEventListener('click', function () {
                db.moreDuoCharId = c.id;
                if (typeof saveData === 'function') saveData();
                renderDuoPicker();
                if (typeof renderMoreScreen === 'function') renderMoreScreen();
                toast('更多页头像已切换为「' + (c.remarkName || c.name || '角色') + '」');
            });
            picker.appendChild(item);
        });
    }

    function bindDuoSettings() {
        var uploadBtn = document.getElementById('duo-bg-upload-btn');
        var fileInput = document.getElementById('duo-bg-file-input');
        var resetBtn = document.getElementById('duo-bg-reset-btn');

        if (uploadBtn && fileInput) {
            uploadBtn.addEventListener('click', function () { fileInput.click(); });
            fileInput.addEventListener('change', async function (e) {
                var file = e.target.files && e.target.files[0];
                if (!file) return;
                try {
                    var url = (typeof compressImage === 'function')
                        ? await compressImage(file, { quality: 0.8, maxWidth: 900, maxHeight: 900 })
                        : await new Promise(function (resolve, reject) {
                            var r = new FileReader();
                            r.onload = function () { resolve(r.result); };
                            r.onerror = reject;
                            r.readAsDataURL(file);
                        });
                    db.moreDuoBg = url;
                    if (typeof saveData === 'function') saveData();
                    if (typeof renderMoreScreen === 'function') renderMoreScreen();
                    toast('更多页头像背景已更换');
                } catch (err) {
                    console.warn('[chat_list_bg] 头像背景保存失败', err);
                    toast('图片过大或保存失败，请换一张');
                }
                e.target.value = '';
            });
        }

        if (resetBtn) {
            resetBtn.addEventListener('click', function () {
                db.moreDuoBg = '';
                if (typeof saveData === 'function') saveData();
                if (typeof renderMoreScreen === 'function') renderMoreScreen();
                toast('已恢复默认背景');
            });
        }
    }

    function toast(msg) {
        if (typeof showToast === 'function') showToast(msg);
    }

    /* ---------- 夜间背景：从 Menu 预设里挑 ---------- */
    var PLAY_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';

    function menuPresets() {
        try {
            if (window.MieMenuBg && typeof MieMenuBg.listPresets === 'function') return MieMenuBg.listPresets() || [];
        } catch (e) { /* ignore */ }
        return [];
    }

    function openPresetPicker() {
        var modal = document.getElementById('clb-preset-modal');
        if (!modal) return;
        renderPresetPicker();
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
    }

    function closePresetPicker() {
        var modal = document.getElementById('clb-preset-modal');
        if (!modal) return;
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
    }

    function renderPresetPicker() {
        var grid = document.getElementById('clb-pm-grid');
        if (!grid) return;
        var list = menuPresets();
        var cur = readNightPreset();
        grid.innerHTML = '';
        if (!list.length) {
            var empty = document.createElement('div');
            empty.className = 'clb-pm__empty';
            empty.textContent = '还没有预设，去 Menu 页面传一个';
            grid.appendChild(empty);
            return;
        }
        list.forEach(function (p) {
            var item = document.createElement('button');
            item.type = 'button';
            item.className = 'clb-pm__item' + (p.id === cur ? ' on' : '');
            var thumb = document.createElement('span');
            thumb.className = 'clb-pm__thumb';
            var name = document.createElement('span');
            name.className = 'clb-pm__name';
            name.textContent = p.name;
            if (p.kind === 'video') {
                thumb.classList.add('is-video');
                var play = document.createElement('span');
                play.className = 'clb-pm__play';
                play.innerHTML = PLAY_ICON;
                thumb.appendChild(play);
            } else if (window.FrameMediaStore && typeof MieMenuBg.getPresetUrl === 'function') {
                MieMenuBg.getPresetUrl(p.id).then(function (u) {
                    thumb.style.backgroundImage = 'url("' + u + '")';
                }).catch(function () { /* ignore */ });
            }
            item.appendChild(thumb);
            item.appendChild(name);
            item.addEventListener('click', function () { usePreset(p); });
            grid.appendChild(item);
        });
    }

    function usePreset(p) {
        if (!window.FrameMediaStore) { toast('当前环境不支持自定义背景'); return; }
        FrameMediaStore.getBlob('mie_menu_bg_preset_' + p.id).then(function (blob) {
            if (!blob) throw new Error('preset blob missing');
            return FrameMediaStore.put(NIGHT_MEDIA_KEY, blob);
        }).then(function () {
            writeNightPreset(p.id);
            closePresetPicker();
            apply();
            toast('夜间背景已换成「' + p.name + '」');
        }).catch(function (err) {
            console.warn('[chat_list_bg] 读取预设失败', err);
            toast('这个预设读不出来，换一个试试');
        });
    }

    function bind() {
        var uploadBtn = document.getElementById('clb-upload-btn');
        var fileInput = document.getElementById('clb-file-input');
        var resetBtn = document.getElementById('clb-reset-btn');
        var variantSelect = document.getElementById('clb-variant-select');
        var nightSelect = document.getElementById('clb-night-variant-select');
        var nightUploadBtn = document.getElementById('clb-night-upload-btn');
        var nightFileInput = document.getElementById('clb-night-file-input');
        var nightResetBtn = document.getElementById('clb-night-reset-btn');

        if (variantSelect) {
            variantSelect.addEventListener('change', function () {
                try { localStorage.setItem(VARIANT_KEY, variantSelect.value); } catch (err) { /* ignore */ }
                apply();
                sync();
                toast('日间主题已切换为「' + (VARIANT_NAMES[variantSelect.value] || variantSelect.value) + '」');
            });
        }

        if (nightSelect) {
            nightSelect.addEventListener('change', function () {
                try { localStorage.setItem(NIGHT_VARIANT_KEY, nightSelect.value); } catch (err) { /* ignore */ }
                apply();
                sync();
                toast('夜间材质已切换为「' + (NIGHT_NAMES[nightSelect.value] || nightSelect.value) + '」');
            });
        }

        if (nightUploadBtn && nightFileInput) {
            nightUploadBtn.addEventListener('click', function () { nightFileInput.click(); });
            nightFileInput.addEventListener('change', async function (e) {
                var file = e.target.files && e.target.files[0];
                if (!file) return;
                var isVideo = String(file.type || '').indexOf('video') === 0;
                if (isVideo && file.size > 80 * 1024 * 1024) {
                    toast('视频超过 80MB，换个小一点的');
                    e.target.value = '';
                    return;
                }
                if (!window.FrameMediaStore) { toast('当前环境不支持自定义背景'); e.target.value = ''; return; }
                try {
                    await FrameMediaStore.put(NIGHT_MEDIA_KEY, file);
                    writeNightPreset('');
                    apply();
                    toast(isVideo ? '夜间背景视频已更换' : '夜间背景图片已更换');
                } catch (err) {
                    console.warn('[chat_list_bg] 夜间背景保存失败', err);
                    toast('保存失败，换一个文件试试');
                }
                e.target.value = '';
            });
        }

        if (nightResetBtn) {
            nightResetBtn.addEventListener('click', function () {
                if (window.FrameMediaStore) {
                    try { FrameMediaStore.remove(NIGHT_MEDIA_KEY); } catch (e) { /* ignore */ }
                }
                writeNightPreset('');
                apply();
                toast('夜间背景已恢复纯黑');
            });
        }

        // 选择预设：直接列 Menu 页上传过的预设（图片 / 视频都能选）
        var presetBtn = document.getElementById('clb-night-preset-btn');
        if (presetBtn) presetBtn.addEventListener('click', openPresetPicker);
        var presetClose = document.getElementById('clb-pm-close');
        if (presetClose) presetClose.addEventListener('click', closePresetPicker);
        var presetModal = document.getElementById('clb-preset-modal');
        if (presetModal && !presetModal._bound) {
            presetModal._bound = true;
            presetModal.addEventListener('click', function (e) {
                if (e.target === presetModal) closePresetPicker();
            });
        }

        if (uploadBtn && fileInput) {
            uploadBtn.addEventListener('click', function () { fileInput.click(); });
            fileInput.addEventListener('change', async function (e) {
                var file = e.target.files && e.target.files[0];
                if (!file) return;
                try {
                    var url = (typeof compressImage === 'function')
                        ? await compressImage(file, { quality: 0.8, maxWidth: 900, maxHeight: 1600 })
                        : await new Promise(function (resolve, reject) {
                            var r = new FileReader();
                            r.onload = function () { resolve(r.result); };
                            r.onerror = reject;
                            r.readAsDataURL(file);
                        });
                    localStorage.setItem(KEY, url);
                    apply();
                    sync();
                    toast('聊天列表背景已更换');
                } catch (err) {
                    console.warn('[chat_list_bg] 保存失败', err);
                    toast('图片过大或保存失败，请换一张');
                }
                e.target.value = '';
            });
        }

        if (resetBtn) {
            resetBtn.addEventListener('click', function () {
                try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
                apply();
                sync();
                toast('已恢复默认白色');
            });
        }

        // 动态页（Moments）白底区域壁纸设置
        var cmbUploadBtn = document.getElementById('cmb-upload-btn');
        var cmbFileInput = document.getElementById('cmb-file-input');
        var cmbResetBtn = document.getElementById('cmb-reset-btn');

        if (cmbUploadBtn && cmbFileInput) {
            cmbUploadBtn.addEventListener('click', function () { cmbFileInput.click(); });
            cmbFileInput.addEventListener('change', async function (e) {
                var file = e.target.files && e.target.files[0];
                if (!file) return;
                try {
                    var url = (typeof compressImage === 'function')
                        ? await compressImage(file, { quality: 0.82, maxWidth: 1200, maxHeight: 2400 })
                        : await new Promise(function (resolve, reject) {
                            var r = new FileReader();
                            r.onload = function () { resolve(r.result); };
                            r.onerror = reject;
                            r.readAsDataURL(file);
                        });
                    saveCommunityWallpaper(url);
                    applyCommunityBg();
                    toast('动态页背景已更换');
                } catch (err) {
                    console.warn('[chat_list_bg] 动态页背景保存失败', err);
                    toast('图片过大或保存失败，请换一张');
                }
                e.target.value = '';
            });
        }

        if (cmbResetBtn) {
            cmbResetBtn.addEventListener('click', function () {
                saveCommunityWallpaper('');
                applyCommunityBg();
                toast('已恢复默认白色');
            });
        }
    }

    window.MieChatListBg = {
        apply: apply,
        open: open,
        sync: sync,
        isHomeNight: isHomeNight,
        // 主屏日夜切换后由 ui.js 调一次：重算白天/夜间主题并换背景
        refreshForHomeMode: function () { apply(); sync(); }
    };

    // Chats 页可见时才播放夜间背景视频，离开暂停省电
    function watchNightVideo() {
        var screen = document.getElementById('chat-list-screen');
        if (!screen || typeof MutationObserver === 'undefined') return;
        new MutationObserver(function () {
            if (screen.classList.contains('active')) resumeNightVideo();
            else pauseNightVideo();
        }).observe(screen, { attributes: true, attributeFilter: ['class'] });
    }

    function init() { bind(); bindDuoSettings(); apply(); sync(); watchNightVideo(); }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
