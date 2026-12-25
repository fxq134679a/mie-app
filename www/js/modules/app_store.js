/* MIE App Store —— 导入/管理/运行糯叽机格式微应用（.nuo-game / .nuo-game.json / .json / .html） */
(function () {
    'use strict';

    const APPS_KEY = 'mie_app_store_apps_v1';
    const LS_PREFIX = 'mie_microapp_ls_';
    const KV_PREFIX = 'mie_microapp_kv_';
    const HOME_PREFIX = 'microapp:';
    const BRIDGE_FLAG = true;

    let pendingOpenId = null;
    let lastRunnerId = null;
    let runnerReturnScreen = 'home-screen';
    let runnerFrame = null;
    let runnerCurrentApp = null;

    /* ---------------- 基础工具 ---------------- */
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }
    function escAttr(s) { return esc(s); }
    function safeColor(c, fallback) {
        c = String(c || '').trim();
        return /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : (fallback || '#4C7DF0');
    }
    function safeJsonForScript(v) {
        return JSON.stringify(v == null ? null : v)
            .replace(/</g, '\\u003c')
            .replace(/>/g, '\\u003e')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
    }
    function uid(prefix) {
        return (prefix || 'app') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }
    function showAsToast(msg) {
        const screen = document.getElementById('app-store-screen');
        let box = document.getElementById('as-toast');
        if (!box) {
            box = document.createElement('div');
            box.id = 'as-toast';
            box.className = 'as-toast';
            document.body.appendChild(box);
        }
        box.textContent = msg;
        box.classList.add('show');
        clearTimeout(box.__timer);
        box.__timer = setTimeout(() => box.classList.remove('show'), 2600);
    }
    function navigate(id) {
        try {
            if (typeof switchScreen === 'function') { switchScreen(id); return; }
        } catch (e) { }
        try { if (typeof window.switchScreen === 'function') window.switchScreen(id); } catch (e) { }
    }
    function showHostToast(msg) {
        try { if (typeof showToast === 'function') { showToast(msg); return; } } catch (e) { }
        showAsToast(msg);
    }

    /* ---------------- 数据存储 ---------------- */
    function loadApps() {
        try {
            const raw = localStorage.getItem(APPS_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr.filter(a => a && a.appId && a.html) : [];
        } catch (e) { return []; }
    }
    function saveApps(apps) {
        try {
            localStorage.setItem(APPS_KEY, JSON.stringify(apps));
            return true;
        } catch (e) {
            console.warn('[AppStore] 保存应用列表失败:', e);
            showAsToast('保存失败：应用体积太大或本地存储已满');
            return false;
        }
    }
    function getApp(appId) {
        return loadApps().find(a => a.appId === appId) || null;
    }
    function getKv(appId) {
        try { return JSON.parse(localStorage.getItem(KV_PREFIX + appId) || '{}') || {}; } catch (e) { return {}; }
    }
    function saveKv(appId, obj) {
        try { localStorage.setItem(KV_PREFIX + appId, JSON.stringify(obj || {})); } catch (e) { console.warn('[AppStore] 保存应用数据失败:', e); }
    }

    /* ---------------- 解析 .nuo-game 文件 ---------------- */
    function extractManifest(html) {
        try {
            const m = String(html || '').match(/<script[^>]*type=["']application\/nuojiji-manifest["'][^>]*>([\s\S]*?)<\/script>/i);
            if (!m) return {};
            return JSON.parse(m[1].trim()) || {};
        } catch (e) { return {}; }
    }
    function normalizePermissions(v) {
        if (!Array.isArray(v)) return [];
        return v.map(x => String(x || '').trim()).filter(Boolean);
    }
    function normalizeSlots(v) {
        if (!Array.isArray(v)) return [];
        return v.filter(x => x && typeof x === 'object');
    }
    function parseAppFile(fileName, text) {
        let raw = String(text || '').replace(/^\uFEFF/, '').trim();
        if (!raw) throw new Error('文件是空的');
        let obj = null;
        let html = '';
        let manifest = null;
        if (/^[\[{]/.test(raw)) {
            try { obj = JSON.parse(raw); } catch (e) { obj = null; }
        }
        if (obj && typeof obj === 'object') {
            html = String(obj.html || obj.srcDoc || '');
            if (!html) throw new Error('这个文件里没有找到应用页面内容（html）');
            manifest = extractManifest(html);
            const meta = Object.assign({}, manifest, obj);
            const title = String(obj.title || meta.title || obj.name || fileName.replace(/\.(nuo-game(\.json)?|json|html?)$/i, '') || '未命名应用').trim();
            const appId = String(obj.appId || meta.id || uid('microapp')).trim();
            const icon = obj.icon || meta.icon || '';
            const perms = normalizePermissions(obj.permissions || meta.permissions);
            const net = obj.net || meta.net || {};
            const domains = Array.isArray(net.domains) ? net.domains.map(d => String(d || '').trim()).filter(Boolean) : [];
            return {
                appId,
                title,
                description: String(obj.description || obj.desc || obj.intro || ''),
                category: String(obj.category || ''),
                icon: String(icon),
                coverColor: safeColor(obj.coverColor || obj.color || meta.coverColor || '#4C7DF0'),
                html,
                usesAI: !!obj.usesAI,
                version: String(obj.version_app || obj.version || meta.version || '1.0.0'),
                permissions: perms,
                net: { domains },
                slots: normalizeSlots(obj.slots || meta.slots),
                fileName: String(fileName || ''),
                sourceLocked: String(meta.source || obj.source || '') === 'locked'
            };
        }
        // 纯 HTML 文件
        html = raw;
        if (!/<html|<!doctype|<body|<div|<script/i.test(html)) throw new Error('不是有效的微应用文件（需要 .nuo-game / .json / .html）');
        manifest = extractManifest(html);
        const title = String(manifest.name || manifest.id || fileName.replace(/\.html?$/i, '') || '未命名应用').trim();
        const appId = String(manifest.id || uid('microapp')).trim();
        const net = manifest.net || {};
        const domains = Array.isArray(net.domains) ? net.domains.map(d => String(d || '').trim()).filter(Boolean) : [];
        return {
            appId,
            title,
            description: '',
            category: '',
            icon: manifest.icon || '',
            coverColor: '#4C7DF0',
            html,
            usesAI: normalizePermissions(manifest.permissions).includes('ai'),
            version: String(manifest.version || '1.0.0'),
            permissions: normalizePermissions(manifest.permissions),
            net: { domains },
            slots: normalizeSlots(manifest.slots),
            fileName: String(fileName || ''),
            sourceLocked: String(manifest.source || '') === 'locked'
        };
    }

    /* ---------------- 权限展示 ---------------- */
    const PERM_LABELS = {
        ai: '使用 MIE 的 AI 接口',
        net: '联网（仅限声明的域名）',
        'media.read': '读取你选择的图片',
        'media.write': '保存图片到相册',
        'chat.send': '向聊天发送消息',
        'chat.read': '读取聊天记录',
        'messages.read': '读取聊天消息',
        notifications: '发送通知',
        notify: '发送通知',
        storage: '保存应用数据',
        'nav.open': '打开其他页面',
        nav: '打开其他页面',
        'image.generate': '生成图片',
        'photo.save': '保存图片到相册'
    };
    function permLabel(p) { return PERM_LABELS[p] || p; }
    function slotLabel(s) {
        const map = { floating: '悬浮小窗', widget: '主屏小组件', appPanel: 'App 内面板', background: '后台定时任务', ballAction: '悬浮球快捷入口', chatHeader: '聊天顶部按钮', inputToolbar: '输入框工具条', decorator: '消息装饰', settingsTab: '设置页' };
        return map[s.type] || ('扩展位置：' + (s.type || '未知'));
    }

    /* ---------------- 主屏接入 ---------------- */
    function homeIdFor(app) { return HOME_PREFIX + app.appId; }
    function monogramOf(title) {
        // 不用 emoji 当图标：去掉表情符号后取标题第一个字做 iOS 风格字母图标
        const clean = String(title || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]/gu, '').trim();
        const ch = Array.from(clean)[0] || 'A';
        const up = ch.toUpperCase();
        return up || 'A';
    }
    function iconVisual(app, cls) {
        const icon = String(app.icon || '').trim();
        if (/^(https?:|data:image)/i.test(icon)) {
            return `<img src="${escAttr(icon)}" alt="" class="${cls} as-app-img">`;
        }
        return `<span class="${cls} as-app-icon" style="--as-app-color:${safeColor(app.coverColor)};" aria-hidden="true">${esc(monogramOf(app.title))}</span>`;
    }
    function isClaudeMode() {
        try { if (window.AMode && typeof window.AMode.isEnabled === 'function') return !!window.AMode.isEnabled(); } catch (e) { }
        try { if (document.body && document.body.classList.contains('a-mode')) return true; } catch (e) { }
        try { return !!(typeof db !== 'undefined' && db && db.uiMode === 'a'); } catch (e) { return false; }
    }
    function getHomeItems() {
        // Claude（A）模式不往主屏放微应用图标，只在 App Store「我的应用」里展示和打开
        if (isClaudeMode()) return {};
        const apps = loadApps();
        const items = {};
        apps.forEach(app => {
            const id = homeIdFor(app);
            items[id] = `<div class="grid-item-1x1" data-id="${escAttr(id)}"><a href="#" class="app-icon" data-target="microapp-runner-screen" data-microapp-id="${escAttr(app.appId)}">${iconVisual(app, 'icon-img')}<span class="app-name">${esc(app.title)}</span></a></div>`;
        });
        return items;
    }
    function removeFromHome(app) {
        const hid = homeIdFor(app);
        let changed = false;
        try {
            if (window.db) {
                if (Array.isArray(db.homeLayoutPages)) {
                    const before = JSON.stringify(db.homeLayoutPages);
                    db.homeLayoutPages = db.homeLayoutPages.map(p => (Array.isArray(p) ? p.filter(x => x !== hid) : p)).filter(p => !Array.isArray(p) || p.length > 0);
                    if (!db.homeLayoutPages.length) db.homeLayoutPages = [[]];
                    if (JSON.stringify(db.homeLayoutPages) !== before) changed = true;
                }
                if (Array.isArray(db.homeLayoutOrder) && db.homeLayoutOrder.includes(hid)) {
                    db.homeLayoutOrder = db.homeLayoutOrder.filter(x => x !== hid);
                    changed = true;
                }
                if (db.homeLayoutPins && typeof db.homeLayoutPins === 'object' && Object.prototype.hasOwnProperty.call(db.homeLayoutPins, hid)) {
                    delete db.homeLayoutPins[hid];
                    changed = true;
                }
            }
            if (changed && typeof saveData === 'function') {
                try { saveData(); } catch (e) { }
            }
        } catch (e) { console.warn('[AppStore] 移除主屏图标失败:', e); }
        if (typeof window.setupHomeScreen === 'function') {
            try { window.setupHomeScreen(); } catch (e) { }
        }
    }
    function refreshHome() {
        if (isClaudeMode()) return;
        if (typeof window.setupHomeScreen === 'function') {
            try { window.setupHomeScreen(); } catch (e) { console.warn('[AppStore] 刷新主屏失败:', e); }
        }
    }

    /* ---------------- App Store 页面 ---------------- */
    function ensureScreens() {
        if (!document.getElementById('app-store-screen')) {
            const store = document.createElement('div');
            store.id = 'app-store-screen';
            store.className = 'screen';
            document.body.appendChild(store);
        }
        if (!document.getElementById('microapp-runner-screen')) {
            const runner = document.createElement('div');
            runner.id = 'microapp-runner-screen';
            runner.className = 'screen';
            runner.innerHTML = `
                <div class="mr-root">
                    <header class="mr-header">
                        <button type="button" class="mr-back" id="mr-back" aria-label="返回"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg></button>
                        <div class="mr-title" id="mr-title">应用</div>
                        <button type="button" class="mr-reload" id="mr-reload" aria-label="重新加载">
                            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>
                        </button>
                    </header>
                    <div class="mr-body">
                        <iframe id="microapp-frame" class="mr-frame" sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads" allow="gyroscope; accelerometer; magnetometer; camera; microphone"></iframe>
                    </div>
                </div>`;
            document.body.appendChild(runner);
            const back = document.getElementById('mr-back');
            if (back) back.addEventListener('click', function () {
                const target = runnerReturnScreen || 'home-screen';
                navigate(target);
            });
            const reload = document.getElementById('mr-reload');
            if (reload) reload.addEventListener('click', function () {
                if (runnerCurrentApp) renderRunner(runnerCurrentApp);
            });
        }
        runnerFrame = document.getElementById('microapp-frame');
    }

    const SHORT_PERM = {
        ai: 'AI', net: '联网', 'media.read': '相册', 'media.write': '保存图片',
        'chat.send': '聊天', 'chat.read': '聊天记录', 'messages.read': '消息',
        notifications: '通知', notify: '通知', storage: '存档',
        'nav.open': '页面跳转', nav: '页面跳转', 'image.generate': '生成图片', 'photo.save': '保存图片'
    };
    function shortPermLabel(p) { return SHORT_PERM[p] || p; }
    function formatTodayLabel() {
        const d = new Date();
        const weeks = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        return `${d.getMonth() + 1}月${d.getDate()}日 ${weeks[d.getDay()]}`;
    }

    function getUserAvatarUrl() {
        try {
            const presets = (window.db && Array.isArray(db.myPersonaPresets)) ? db.myPersonaPresets : [];
            if (presets.length && presets[0] && presets[0].avatar) return presets[0].avatar;
            const chars = (window.db && Array.isArray(db.characters)) ? db.characters : [];
            if (chars.length && chars[0] && chars[0].myAvatar) return chars[0].myAvatar;
        } catch (e) { }
        return 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';
    }

    function appCardHtml(app) {
        const perms = (app.permissions || []).slice(0, 5).map(shortPermLabel);
        const meta = `v${app.version || '1.0.0'}`;
        return `
        <div class="as-card" data-app-id="${escAttr(app.appId)}" data-detail-app="${escAttr(app.appId)}" role="button" tabindex="0">
            ${iconVisual(app, 'as-card-icon-img')}
            <div class="as-card-main">
                <div class="as-card-title-row"><span class="as-card-title">${esc(app.title)}</span></div>
                <div class="as-card-desc">${esc(meta)}</div>
                <div class="as-card-meta">${esc(perms.length ? perms.join(' · ') : '无需额外权限')}</div>
            </div>
            <div class="as-card-side">
                <button type="button" class="as-open-btn" data-open-app="${escAttr(app.appId)}">打开</button>
            </div>
        </div>`;
    }

    function renderStore() {
        ensureScreens();
        const screen = document.getElementById('app-store-screen');
        if (!screen) return;
        const apps = loadApps();
        const avatarUrl = getUserAvatarUrl();
        const importBtnHtml = `<button type="button" class="as-import-btn" data-as-import aria-label="导入微应用">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
        </button>`;
        const listHtml = apps.length
            ? apps.map(appCardHtml).join('')
            : `<div class="as-empty">
                    <div class="as-empty-icon">
                        <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/><path d="M12 4v11"/><path d="m8 11 4 4 4-4"/></svg>
                    </div>
                    <div class="as-empty-title">还没有安装微应用</div>
                    <button type="button" class="as-empty-import" data-as-import>导入微应用</button>
                </div>`;
        screen.innerHTML = `
        <div class="as-wrap lg-ui${document.body.classList.contains('dark-mode') ? ' lg-dark' : ''}">
            <header class="as-header">
                <button type="button" class="as-back lg-btn lg-btn--icon" aria-label="返回">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                </button>
                <span class="as-header-title">App Store</span>
                <img class="as-brand-avatar" src="${escAttr(avatarUrl)}" alt="" referrerpolicy="no-referrer">
            </header>
            <div class="as-scroll" id="as-scroll">
                <h1 class="as-large-title">App Store</h1>
                <div class="as-section-head as-apps-head">
                    <h2>我的应用</h2>
                    <div class="as-apps-head-right">
                        <span class="as-count">${apps.length} 个</span>
                        ${apps.length ? importBtnHtml : ''}
                    </div>
                </div>
                <div class="lg-card as-list-card">
                    <div class="as-list">${listHtml}</div>
                </div>
            </div>
            <input type="file" id="as-file-input" class="as-file-input" accept=".nuo-game,.json,.html,.htm">
            <div class="as-detail" id="as-detail" hidden></div>
            <div class="as-modal" id="as-modal" hidden></div>
        </div>`;

        const openPicker = function () {
            const inp = document.getElementById('as-file-input');
            if (inp) { inp.value = ''; inp.click(); }
        };
        const backBtn = screen.querySelector('.as-back');
        if (backBtn) backBtn.addEventListener('click', function () { navigate('home-screen'); });
        const inp = document.getElementById('as-file-input');
        if (inp) inp.addEventListener('change', function () {
            const file = inp.files && inp.files[0];
            inp.value = '';
            if (file) handleImportFile(file);
        });
        // 点“打开”直接运行微应用
        screen.querySelectorAll('[data-open-app]').forEach(btn => btn.addEventListener('click', function (e) {
            e.stopPropagation();
            openApp(btn.getAttribute('data-open-app'), 'app-store-screen');
        }));
        // 点应用整行进编辑页（可改主屏幕图标 / 删除）
        screen.querySelectorAll('.as-card[data-detail-app]').forEach(card => {
            const openDetail = function (e) {
                if (e.target && e.target.closest && e.target.closest('[data-open-app]')) return;
                openAppDetail(card.getAttribute('data-detail-app'));
            };
            card.addEventListener('click', openDetail);
            card.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(e); }
            });
        });
        // 导入入口：空状态按钮 / 列表标题右侧的加号
        screen.querySelectorAll('[data-as-import]').forEach(btn => btn.addEventListener('click', openPicker));
    }

    function resizeImageToIcon(file, size) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.onerror = function () { reject(new Error('读取图片失败')); };
            reader.onload = function () {
                const img = new Image();
                img.onerror = function () { reject(new Error('这个图片格式不支持')); };
                img.onload = function () {
                    try {
                        const side = size || 192;
                        const canvas = document.createElement('canvas');
                        canvas.width = side;
                        canvas.height = side;
                        const ctx = canvas.getContext('2d');
                        const sw = img.naturalWidth || img.width || side;
                        const sh = img.naturalHeight || img.height || side;
                        const crop = Math.min(sw, sh);
                        const sx = (sw - crop) / 2;
                        const sy = (sh - crop) / 2;
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, side, side);
                        ctx.imageSmoothingEnabled = true;
                        ctx.imageSmoothingQuality = 'high';
                        ctx.drawImage(img, sx, sy, crop, crop, 0, 0, side, side);
                        resolve(canvas.toDataURL('image/jpeg', 0.86));
                    } catch (e) { reject(e); }
                };
                img.src = String(reader.result || '');
            };
            reader.readAsDataURL(file);
        });
    }

    function openAppDetail(appId) {
        const app = getApp(appId);
        if (!app) return;
        const screen = document.getElementById('app-store-screen');
        if (!screen) return;
        const detail = document.getElementById('as-detail');
        if (!detail) return;
        const scrollEl = screen.querySelector('.as-scroll');
        if (scrollEl) scrollEl.style.display = 'none';

        let draftIcon = app.icon || '';
        const draftColor = safeColor(app.coverColor, '#4C7DF0');

        detail.innerHTML = `
            <div class="as-detail-header">
                <button type="button" class="as-detail-back lg-btn lg-btn--icon" id="as-detail-back" aria-label="返回">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                </button>
                <div class="as-detail-navtitle">编辑应用</div>
                <span class="as-detail-spacer" aria-hidden="true"></span>
            </div>
            <div class="as-detail-scroll">
                <div class="as-detail-hero">
                    <div class="as-detail-preview" id="as-detail-preview"></div>
                    <div class="as-detail-name">${esc(app.title)}</div>
                    <div class="as-detail-meta">v${esc(app.version || '1.0.0')}</div>
                </div>
                <div class="as-detail-section-title">主屏幕图标</div>
                <div class="as-detail-card">
                    <input type="file" id="as-detail-icon-input" class="as-detail-file-input" accept="image/*">
                    <button type="button" class="as-detail-upload" id="as-detail-upload">
                        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4.5 3.5 3 2.5-2 5 4"/></svg>
                        <span id="as-detail-upload-label">从相册选择图片</span>
                    </button>
                    <button type="button" class="as-detail-reset" id="as-detail-reset">恢复默认图标</button>
                </div>
                <button type="button" class="as-detail-save" id="as-detail-save">保存图标</button>
                <input type="file" id="as-detail-update-input" class="as-detail-file-input" accept=".nuo-game,.json,.html,.htm">
                <button type="button" class="as-detail-update" id="as-detail-update">更新应用</button>
                <button type="button" class="as-detail-delete" id="as-detail-delete">删除应用</button>
            </div>`;

        detail.hidden = false;
        const preview = detail.querySelector('#as-detail-preview');
        const updatePreview = function () {
            if (preview) preview.innerHTML = iconVisual({ title: app.title, icon: draftIcon, coverColor: draftColor }, 'as-detail-icon');
        };
        updatePreview();

        const back = detail.querySelector('#as-detail-back');
        if (back) back.addEventListener('click', function () { renderStore(); });
        const reset = detail.querySelector('#as-detail-reset');
        if (reset) reset.addEventListener('click', function () {
            draftIcon = app._originalIcon !== undefined ? app._originalIcon : '';
            updatePreview();
        });
        const uploadBtn = detail.querySelector('#as-detail-upload');
        const fileInput = detail.querySelector('#as-detail-icon-input');
        if (uploadBtn && fileInput) {
            uploadBtn.addEventListener('click', function () { fileInput.value = ''; fileInput.click(); });
            fileInput.addEventListener('change', async function () {
                const file = fileInput.files && fileInput.files[0];
                fileInput.value = '';
                if (!file) return;
                if (!/^image\//i.test(file.type || '') && !/\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name || '')) {
                    showAsToast('请选择图片文件');
                    return;
                }
                const uploadLabel = detail.querySelector('#as-detail-upload-label');
                const oldText = uploadLabel ? uploadLabel.textContent : '从相册选择图片';
                uploadBtn.disabled = true;
                if (uploadLabel) uploadLabel.textContent = '正在处理图片…';
                try {
                    draftIcon = await resizeImageToIcon(file, 192);
                    updatePreview();
                } catch (e) {
                    showAsToast(e && e.message ? e.message : '图片处理失败');
                } finally {
                    uploadBtn.disabled = false;
                    if (uploadLabel) uploadLabel.textContent = oldText;
                }
            });
        }
        const saveBtn = detail.querySelector('#as-detail-save');
        if (saveBtn) saveBtn.addEventListener('click', function () {
            const apps = loadApps();
            const idx = apps.findIndex(a => a.appId === appId);
            if (idx === -1) { renderStore(); return; }
            const target = apps[idx];
            if (target._originalIcon === undefined) {
                target._originalIcon = target.icon || '';
            }
            target.icon = draftIcon;
            if (saveApps(apps)) {
                refreshHome();
                renderStore();
                showAsToast('图标已更新');
            }
        });
        const updateBtn = detail.querySelector('#as-detail-update');
        const updateInput = detail.querySelector('#as-detail-update-input');
        if (updateBtn && updateInput) {
            updateBtn.addEventListener('click', function () { updateInput.value = ''; updateInput.click(); });
            updateInput.addEventListener('change', function () {
                const file = updateInput.files && updateInput.files[0];
                updateInput.value = '';
                if (file) handleImportFile(file, appId);
            });
        }
        const delBtn = detail.querySelector('#as-detail-delete');
        if (delBtn) delBtn.addEventListener('click', function () { askDelete(appId); });
    }

    function showModal(html) {
        const modal = document.getElementById('as-modal');
        if (!modal) return;
        modal.innerHTML = `<div class="as-modal-card${document.body.classList.contains('dark-mode') ? ' lg-dark' : ''}">${html}</div>`;
        modal.hidden = false;
        modal.classList.add('show');
    }
    function hideModal() {
        const modal = document.getElementById('as-modal');
        if (!modal) return;
        modal.classList.remove('show');
        modal.hidden = true;
        modal.innerHTML = '';
    }
    function bindModalBackdrop() {
        const modal = document.getElementById('as-modal');
        if (!modal) return;
        modal.onclick = function (e) { if (e.target === modal) hideModal(); };
    }

    function permissionHtml(app) {
        const rows = [];
        (app.permissions || []).forEach(p => rows.push(`<li><span class="as-perm-dot"></span><span>${esc(permLabel(p))}</span></li>`));
        (app.slots || []).forEach(s => rows.push(`<li><span class="as-perm-dot blue"></span><span>${esc(slotLabel(s))}${s.width && s.height ? `（${esc(s.width)}×${esc(s.height)}）` : ''}</span></li>`));
        if (!rows.length) rows.push('<li><span class="as-perm-dot gray"></span><span>不需要额外权限，只使用自己的应用存档</span></li>');
        const domains = (app.net && app.net.domains) || [];
        const netHtml = domains.length ? `<div class="as-modal-net"><b>联网白名单</b><div class="as-domain-list">${domains.map(d => `<span>${esc(d)}</span>`).join('')}</div></div>` : '';
        return `<div class="as-perm-box"><div class="as-perm-title">这个应用会用到</div><ul class="as-perm-list">${rows.join('')}</ul>${netHtml}</div>`;
    }

    async function handleImportFile(file, lockAppId) {
        let text = '';
        try { text = await file.text(); } catch (e) { showAsToast('这个文件读不了'); return; }
        let app;
        try { app = parseAppFile(file.name || '', text); } catch (e) {
            showAsToast(e && e.message ? e.message : '不是有效的微应用文件');
            return;
        }
        if (lockAppId && app.appId !== lockAppId) {
            showAsToast('这不是当前应用的更新文件');
            return;
        }
        const existing = getApp(app.appId);
        const isUpdate = !!existing;
        showModal(`
            <div class="as-modal-icon">${iconVisual(app, 'as-modal-icon-img')}</div>
            <div class="as-modal-title">${isUpdate ? '更新' : '安装'}「${esc(app.title)}」？</div>
            <div class="as-modal-sub">${esc(app.fileName || '')} · v${esc(app.version || '1.0.0')}</div>
            ${permissionHtml(app)}
            <div class="as-modal-tip">${isUpdate ? '更新会保留应用里已有的数据。' : (isClaudeMode() ? '安装完成后会显示在「我的应用」，点开即可使用。' : '安装完成后会自动出现在主屏幕，点图标就能打开。')}</div>
            <div class="as-modal-actions">
                <button type="button" class="lg-btn as-modal-btn cancel" id="as-modal-cancel">取消</button>
                <button type="button" class="lg-btn lg-btn--tinted as-modal-btn primary" id="as-modal-ok">${isUpdate ? '更新' : '安装'}</button>
            </div>`);
        bindModalBackdrop();
        const cancel = document.getElementById('as-modal-cancel');
        const okBtn = document.getElementById('as-modal-ok');
        if (cancel) cancel.addEventListener('click', hideModal);
        if (okBtn) okBtn.addEventListener('click', async function () {
            okBtn.disabled = true;
            okBtn.textContent = isUpdate ? '更新中…' : '安装中…';
            const apps = loadApps();
            const now = Date.now();
            const record = Object.assign({}, app, {
                installedAt: existing ? (existing.installedAt || now) : now,
                updatedAt: now
            });
            // 更新时保留用户自己换过的主屏幕图标；应用存档和本地数据本来就不在应用包记录里，不会被覆盖
            if (existing && existing._originalIcon !== undefined) {
                record.icon = existing.icon;
                record.coverColor = existing.coverColor;
                record._originalIcon = existing._originalIcon;
                if (existing._originalCoverColor !== undefined) record._originalCoverColor = existing._originalCoverColor;
            }
            const idx = apps.findIndex(a => a.appId === app.appId);
            if (idx >= 0) apps[idx] = record; else apps.push(record);
            if (!saveApps(apps)) { okBtn.disabled = false; okBtn.textContent = isUpdate ? '更新' : '安装'; return; }
            hideModal();
            refreshHome();
            renderStore();
            showAsToast(isUpdate ? `已更新「${app.title}」` : `已安装「${app.title}」`);
        });
    }

    function askDelete(appId) {
        const app = getApp(appId);
        if (!app) return;
        showModal(`
            <div class="as-modal-icon">${iconVisual(app, 'as-modal-icon-img')}</div>
            <div class="as-modal-title">删除「${esc(app.title)}」？</div>
            <div class="as-modal-sub">主屏幕上的图标和应用里的数据会一起清除。</div>
            <div class="as-modal-actions">
                <button type="button" class="lg-btn as-modal-btn cancel" id="as-modal-cancel">取消</button>
                <button type="button" class="lg-btn lg-btn--tinted as-modal-btn danger" id="as-modal-ok">删除</button>
            </div>`);
        bindModalBackdrop();
        const cancel = document.getElementById('as-modal-cancel');
        const okBtn = document.getElementById('as-modal-ok');
        if (cancel) cancel.addEventListener('click', hideModal);
        if (okBtn) okBtn.addEventListener('click', function () {
            const apps = loadApps().filter(a => a.appId !== appId);
            saveApps(apps);
            removeFromHome(app);
            try { localStorage.removeItem(LS_PREFIX + appId); localStorage.removeItem(KV_PREFIX + appId); } catch (e) { }
            hideModal();
            renderStore();
            showAsToast(`已删除「${app.title}」`);
        });
    }

    /* ---------------- 打开微应用 / 运行容器 ---------------- */
    function openApp(appId, returnTo) {
        ensureScreens();
        const active = document.querySelector('.screen.active');
        const activeId = active ? active.id : 'home-screen';
        runnerReturnScreen = returnTo || (activeId && activeId !== 'microapp-runner-screen' ? activeId : 'home-screen');
        pendingOpenId = appId;
        if (typeof switchScreen === 'function' || typeof window.switchScreen === 'function') navigate('microapp-runner-screen');
        else onRunnerShown();
    }
    function openFromIcon(appId) {
        openApp(appId, 'home-screen');
    }

    function bridgeSource(app) {
        let seed = {};
        try { seed = JSON.parse(localStorage.getItem(LS_PREFIX + app.appId) || '{}') || {}; } catch (e) { seed = {}; }
        const seedJson = safeJsonForScript(seed);
        const appIdJson = JSON.stringify(String(app.appId));
        const domains = (app.net && Array.isArray(app.net.domains)) ? app.net.domains : [];
        return `<script>
(function(){
  if (window.__mieMicroAppBridge) return;
  window.__mieMicroAppBridge = true;
  var APP_ID = ${appIdJson};
  var ALLOWED = ${safeJsonForScript(domains)};
  var mem = {};
  try { mem = ${seedJson} || {}; } catch(e) { mem = {}; }
  if (!mem || typeof mem !== 'object' || Array.isArray(mem)) mem = {};
  function lsSync(){
    try { parent.postMessage({ __mieMicroApp: true, type: 'lsSync', appId: APP_ID, data: mem }, '*'); } catch(e){}
  }
  var shim = {
    getItem: function(k){ k = String(k); return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem: function(k, v){ mem[String(k)] = String(v); lsSync(); },
    removeItem: function(k){ delete mem[String(k)]; lsSync(); },
    clear: function(){ mem = {}; lsSync(); },
    key: function(i){ var ks = Object.keys(mem); return i >= 0 && i < ks.length ? ks[i] : null; }
  };
  try { Object.defineProperty(shim, 'length', { get: function(){ return Object.keys(mem).length; } }); } catch(e){}
  try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function(){ return shim; } }); }
  catch(e){ try { window.localStorage = shim; } catch(e2){} }

  var seq = 0, pending = {};
  function call(method, args){
    return new Promise(function(resolve, reject){
      var id = ++seq;
      pending[id] = { resolve: resolve, reject: reject };
      try { parent.postMessage({ __mieMicroApp: true, type: 'call', appId: APP_ID, id: id, method: method, args: args || [] }, '*'); }
      catch(e){ delete pending[id]; reject(new Error('MIE 通信失败')); }
    });
  }
  window.addEventListener('message', function(ev){
    var d = ev.data;
    if (!d || !d.__mieMicroApp || d.type !== 'result') return;
    var p = pending[d.id]; if (!p) return;
    delete pending[d.id];
    if (d.ok) p.resolve(d.value); else p.reject(new Error(d.error || '调用失败'));
  });

  var files = {};
  function pickFile(accept){
    return new Promise(function(resolve){
      var inp = document.createElement('input');
      inp.type = 'file';
      if (accept) inp.accept = accept;
      inp.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      (document.body || document.documentElement).appendChild(inp);
      var done = false;
      function finish(v){ if (done) return; done = true; try { inp.remove(); } catch(e){} resolve(v); }
      inp.addEventListener('change', function(){
        var f = inp.files && inp.files[0];
        if (!f) return finish(null);
        var id = 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2);
        files[id] = f;
        finish({ id: id, name: f.name, type: f.type, size: f.size });
      });
      inp.addEventListener('cancel', function(){ finish(null); });
      try { inp.click(); } catch(e){ finish(null); }
    });
  }

  window.nuo = {
    storage: {
      get: function(k){ return call('storage.get', [String(k)]); },
      set: function(k, v){ return call('storage.set', [String(k), v]); },
      remove: function(k){ return call('storage.remove', [String(k)]); }
    },
    ai: {
      chat: function(messages, opts){ return call('ai.chat', [messages, opts || {}]); }
    },
    chat: {
      send: function(text){ return call('chat.send', [String(text == null ? '' : text)]); },
      sendCard: function(card){ return call('chat.sendCard', [card]); }
    },
    media: {
      pick: function(accept){ return pickFile(accept || 'image/*'); },
      read: function(id){ return Promise.resolve().then(function(){ var f = files[id]; if (!f) throw new Error('文件已失效，请重新选择'); return f.arrayBuffer(); }); }
    },
    ui: {
      toast: function(msg){ return call('ui.toast', [String(msg || '')]); },
      alert: function(msg, title){ return call('ui.alert', [String(msg || ''), title || '']); },
      confirm: function(msg, title){ return call('ui.confirm', [String(msg || ''), title || '']); }
    },
    notify: { show: function(title, body){ return call('ui.toast', [(title ? title + '：' : '') + (body || '')]); } },
    app: { close: function(){ return call('app.close', []); } },
    net: { fetch: function(url, opts){ return call('net.fetch', [String(url), opts || {}]); } }
  };

  // 白名单域名的 fetch 交给 MIE 代发，减少沙箱跨域限制
  try {
    var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
    window.fetch = function(input, init){
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var u = new URL(url, location.href);
        var host = (u.hostname || '').toLowerCase();
        var allow = ALLOWED.some(function(d){
          d = String(d || '').toLowerCase();
          return !!d && (host === d || host.slice(-(d.length + 1)) === '.' + d);
        });
        if (allow && /^https?:$/.test(u.protocol)) {
          var req = init || {};
          return call('net.fetch', [url, { method: req.method || 'GET', headers: req.headers || {}, body: typeof req.body === 'string' ? req.body : null }]).then(function(r){
            var headers = r.headers || {};
            return new Response(r.body == null ? '' : r.body, { status: r.status || 200, statusText: r.statusText || '', headers: headers });
          });
        }
      } catch(e){}
      if (nativeFetch) return nativeFetch(input, init);
      return Promise.reject(new Error('fetch 不可用'));
    };
  } catch(e){}
})();
<\/script>`;
    }

    function injectPrelude(html, prelude) {
        let out = String(html || '');
        if (/<head[^>]*>/i.test(out)) return out.replace(/<head[^>]*>/i, m => m + '\n' + prelude + '\n');
        if (/<html[^>]*>/i.test(out)) return out.replace(/<html[^>]*>/i, m => m + '\n<head>' + prelude + '</head>\n');
        return prelude + '\n' + out;
    }

    function renderRunner(app) {
        ensureScreens();
        runnerCurrentApp = app;
        const frame = document.getElementById('microapp-frame');
        const titleEl = document.getElementById('mr-title');
        if (titleEl) titleEl.textContent = app.title || '应用';
        if (!frame) return;
        runnerFrame = frame;
        frame.srcdoc = injectPrelude(app.html, bridgeSource(app));
    }

    function onRunnerShown() {
        ensureScreens();
        const id = pendingOpenId || lastRunnerId;
        pendingOpenId = null;
        const app = id ? getApp(id) : null;
        if (!app) {
            if (typeof showToast === 'function') showToast('应用不存在或已删除');
            navigate(runnerReturnScreen || 'home-screen');
            return;
        }
        lastRunnerId = app.appId;
        renderRunner(app);
    }
    function onRunnerHidden() {
        // 离开时保留当前页面状态；下次打开其他应用会重新生成 srcdoc
    }

    /* ---------------- 宿主桥接处理 ---------------- */
    function normalizeMessages(messages) {
        if (typeof messages === 'string') return [{ role: 'user', content: messages }];
        if (!Array.isArray(messages)) return [];
        return messages.map(m => {
            let content = m && m.content;
            if (Array.isArray(content)) {
                content = content.map(part => {
                    if (typeof part === 'string') return part;
                    if (part && typeof part.text === 'string') return part.text;
                    return '';
                }).filter(Boolean).join('\n');
            }
            return { role: (m && m.role) || 'user', content: String(content == null ? '' : content) };
        }).filter(m => m.content);
    }

    async function hostAIChat(messages, opts) {
        const cfg = (window.db && db.apiSettings) || {};
        if (!cfg.url || !cfg.key || !cfg.model) {
            throw new Error('MIE 还没有配置 AI，请先到「设置」里填好 API 地址、密钥和模型');
        }
        const normalized = normalizeMessages(messages);
        if (!normalized.length) throw new Error('消息不能为空');
        const requestOpts = {};
        if (opts && typeof opts.temperature === 'number') requestOpts.temperature = opts.temperature;
        let endpoint = '', headers = {}, requestBody = {};
        if (typeof buildChatApiRequest === 'function') {
            const req = buildChatApiRequest(cfg, normalized, requestOpts);
            endpoint = req.endpoint; headers = req.headers; requestBody = req.requestBody;
        } else {
            endpoint = String(cfg.url).replace(/\/+$/, '') + '/v1/chat/completions';
            headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key };
            requestBody = { model: cfg.model, messages: normalized };
        }
        if (opts && opts.max_tokens && !requestBody.max_tokens) requestBody.max_tokens = opts.max_tokens;
        const res = await fetch(endpoint, { method: 'POST', headers: headers, body: JSON.stringify(requestBody) });
        if (!res.ok) {
            let detail = '';
            try { detail = (await res.text()).slice(0, 160); } catch (e) { }
            throw new Error('AI 接口错误 ' + res.status + (detail ? '：' + detail : ''));
        }
        const data = await res.json();
        let text = '';
        if (data.choices && data.choices[0] && data.choices[0].message) text = data.choices[0].message.content || '';
        else if (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) {
            text = data.candidates[0].content.parts.map(p => p.text || '').join('');
        }
        return { text: String(text || '').trim(), raw: data };
    }

    async function hostNetFetch(app, url, opts) {
        const allow = (app && app.net && Array.isArray(app.net.domains)) ? app.net.domains : [];
        let u;
        try { u = new URL(url, location.href); } catch (e) { throw new Error('网址格式不正确'); }
        if (!/^https?:$/.test(u.protocol)) throw new Error('只支持 http/https 网址');
        const host = (u.hostname || '').toLowerCase();
        const ok = allow.some(d => {
            d = String(d || '').toLowerCase();
            return !!d && (host === d || host.slice(-(d.length + 1)) === '.' + d);
        });
        if (!ok) throw new Error('这个域名不在应用的联网白名单里：' + host);
        opts = opts || {};
        const method = String(opts.method || 'GET').toUpperCase();
        const headers = {};
        if (opts.headers && typeof opts.headers === 'object') {
            Object.keys(opts.headers).forEach(k => {
                if (k.toLowerCase() === 'host' || k.toLowerCase() === 'cookie' || k.toLowerCase() === 'origin' || k.toLowerCase() === 'referer') return;
                headers[k] = String(opts.headers[k]);
            });
        }
        const fetchOpts = { method, headers };
        if (opts.body != null && method !== 'GET' && method !== 'HEAD') fetchOpts.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
        const res = await fetch(url, fetchOpts);
        const text = await res.text();
        const outHeaders = {};
        res.headers.forEach((v, k) => { outHeaders[k] = v; });
        return { ok: res.ok, status: res.status, statusText: res.statusText || '', headers: outHeaders, body: text };
    }

    function cardToText(card) {
        if (typeof card === 'string') return card;
        if (!card || typeof card !== 'object') return '';
        const lines = [];
        if (card.title) lines.push(String(card.title));
        if (card.summary) lines.push(String(card.summary));
        if (Array.isArray(card.fields)) card.fields.forEach(f => { if (f) lines.push(String(f.label || '') + '：' + String(f.value || '')); });
        else if (card.fields && typeof card.fields === 'object') Object.keys(card.fields).forEach(k => lines.push(k + '：' + card.fields[k]));
        if (Array.isArray(card.blocks)) card.blocks.forEach(b => { if (b && b.type === 'text' && b.text) lines.push(String(b.text)); else if (b && b.type === 'heading' && b.text) lines.push(String(b.text)); });
        return lines.join('\n');
    }

    async function hostChatSend(text) {
        text = String(text || '').trim();
        if (!text) throw new Error('内容为空');
        if (typeof db === 'undefined' || !db) throw new Error('MIE 数据还没准备好');
        const chars = Array.isArray(db.characters) ? db.characters : [];
        const groups = Array.isArray(db.groups) ? db.groups : [];
        let chat = null, type = 'private';
        const activeId = (typeof currentChatId !== 'undefined') ? currentChatId : null;
        if (activeId) {
            chat = chars.find(c => c.id === activeId) || null;
            if (chat) type = 'private';
            else {
                chat = groups.find(g => g.id === activeId) || null;
                if (chat) type = 'group';
            }
        }
        if (!chat) {
            const sorted = chars.slice().sort((a, b) => {
                const ta = (a.history && a.history.length) ? (a.history[a.history.length - 1].timestamp || 0) : 0;
                const tb = (b.history && b.history.length) ? (b.history[b.history.length - 1].timestamp || 0) : 0;
                return tb - ta;
            });
            chat = sorted[0] || null;
            type = 'private';
        }
        if (!chat && groups.length) { chat = groups[0]; type = 'group'; }
        if (!chat) throw new Error('还没有可以发送的角色，请先添加角色');
        const myName = (type === 'private')
            ? (chat.myName || (chat.me && chat.me.nickname) || (typeof db.userName === 'string' && db.userName) || '我')
            : ((chat.me && chat.me.nickname) || (typeof db.userName === 'string' && db.userName) || '我');
        const content = `[${myName}的消息：${text}]`;
        const message = {
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
            role: 'user',
            content: content,
            parts: [{ type: 'text', text: content }],
            timestamp: Date.now()
        };
        if (type === 'group') message.senderId = 'user_me';
        if (!Array.isArray(chat.history)) chat.history = [];
        chat.history.push(message);
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { console.warn('[AppStore] 保存聊天消息失败:', e); }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        // 后台触发角色回复（和正常聊天一致；不阻塞应用提示）
        if (typeof getAiReply === 'function') {
            setTimeout(function () {
                try {
                    const p = getAiReply(chat.id, type, true);
                    if (p && typeof p.catch === 'function') p.catch(() => { });
                } catch (e) { console.warn('[AppStore] 角色回复失败:', e); }
            }, 350);
        }
        return true;
    }

    async function handleBridgeCall(app, method, args) {
        switch (method) {
            case 'storage.get': {
                const kv = getKv(app.appId);
                const key = String(args[0]);
                return Object.prototype.hasOwnProperty.call(kv, key) ? kv[key] : null;
            }
            case 'storage.set': {
                const kv = getKv(app.appId);
                kv[String(args[0])] = args[1];
                saveKv(app.appId, kv);
                return true;
            }
            case 'storage.remove': {
                const kv = getKv(app.appId);
                delete kv[String(args[0])];
                saveKv(app.appId, kv);
                return true;
            }
            case 'ai.chat': return await hostAIChat(args[0], args[1] || {});
            case 'chat.send': return await hostChatSend(args[0]);
            case 'chat.sendCard': return await hostChatSend(cardToText(args[0]));
            case 'net.fetch': return await hostNetFetch(app, args[0], args[1] || {});
            case 'ui.toast': showAsToast(String(args[0] || '')); return true;
            case 'ui.alert': showAsToast(String(args[0] || '')); return true;
            case 'ui.confirm': return true;
            case 'app.close': {
                setTimeout(function () {
                    navigate(runnerReturnScreen || 'home-screen');
                }, 30);
                return true;
            }
            default: throw new Error('暂不支持这个接口：' + method);
        }
    }

    window.addEventListener('message', function (ev) {
        const d = ev.data;
        if (!d || !d.__mieMicroApp) return;
        if (!runnerFrame || ev.source !== runnerFrame.contentWindow) return;
        const app = runnerCurrentApp;
        if (!app) return;
        if (d.type === 'lsSync') {
            if (String(d.appId) !== String(app.appId)) return;
            try { localStorage.setItem(LS_PREFIX + app.appId, JSON.stringify(d.data || {})); }
            catch (e) { console.warn('[AppStore] 应用本地数据保存失败:', e); }
            return;
        }
        if (d.type === 'call') {
            const id = d.id;
            const reply = (ok, value, error) => {
                try {
                    if (runnerFrame && runnerFrame.contentWindow) {
                        runnerFrame.contentWindow.postMessage({ __mieMicroApp: true, type: 'result', id: id, ok: ok, value: value, error: error }, '*');
                    }
                } catch (e) { }
            };
            Promise.resolve().then(() => handleBridgeCall(app, d.method, d.args || []))
                .then(value => reply(true, value))
                .catch(err => reply(false, null, (err && err.message) || String(err)));
        }
    });

    /* ---------------- 对外暴露 ---------------- */
    window.MieAppStore = {
        render: renderStore,
        getHomeItems: getHomeItems,
        openFromIcon: openFromIcon,
        openApp: openApp,
        onRunnerShown: onRunnerShown,
        onRunnerHidden: onRunnerHidden,
        parseAppFile: parseAppFile,
        // 测试/调试用
        _loadApps: loadApps,
        _getKv: getKv
    };

    // 脚本在 body 末尾加载，此时 body 已存在，先把两个页面挂上去
    if (document.body) ensureScreens();
    else document.addEventListener('DOMContentLoaded', ensureScreens);
})();