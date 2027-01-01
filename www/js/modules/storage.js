// --- 存储分析与数据管理 (js/modules/storage.js) ---

const STORAGE_CATEGORIES = [
    { key: 'chats', name: '聊天与信件' },
    { key: 'chars', name: '角色与世界书' },
    { key: 'media', name: '图片与素材' },
    { key: 'theme', name: '美化与字体' },
    { key: 'apps', name: '应用数据' },
    { key: 'other', name: '设置与其他' }
];

// db 里各个键归到哪个分类（没列到的按前缀兜底，再不行归“设置与其他”）
const STORAGE_KEY_GROUPS = {
    chats: ['mailboxLetters', 'mailboxDrafts', 'mailboxLettersRead', 'chatPresets'],
    chars: ['worldBooks', 'worldBookTimedState', 'myPersonaPresets', 'activePersonaId', 'homeSignature',
        'userProfile', 'myName', 'myNickname', 'myAvatar', 'myGender', 'myWxId', 'userName', 'userGender', 'presetGlobalVars'],
    media: ['myStickers', 'peekImagePool', 'jjwxcStickerPack', 'bibiStickerPack', 'stickerGroups', 'galleryPresets'],
    theme: ['wallpaper', 'bubbleCssPresets', 'globalCss', 'globalCssPresets', 'moreProfileCardBg', 'themeSettings',
        'themePresets', 'customIcons', 'iconPresets', 'fontUrl', 'fontPresets', 'userFont', 'journalFont',
        'journalFontSize', 'journalPageMode', 'journalRoleFonts', 'homeArrange', 'homeLayoutOrder', 'homeLayoutPages',
        'homeLayoutPins', 'insWidgetSettings', 'homeWidgetSettings', 'widgetTemplates', 'addedWidgets',
        'statusBarPresets', 'statusBarCategories', 'clickEffect', 'magicFx', 'weatherFx', 'cardSkinCustom',
        'cardDrawPrefs', 'cardPools', 'userBubbleThemes', 'bubbleStickerLibrary', 'bubblePresets', 'bubblePresetCategories',
        'defaultBubbleThemeId', 'aBubbleCssPresets', 'homeScreenMode', 'cModeTheme', 'uiMode'],
    apps: ['xAvatarSettings', 'communityGroups', 'communityMoments', 'communitySettings', 'coupleSpace',
        'customGames', 'gameSaves', 'wallet', 'walletPassword', 'presetApp', 'tmoment', 'alchemyRules',
        'workshopSettings', 'workshopLlmPresets', 'workshopPromptPresets']
};
const _STORAGE_KEY_GROUP_MAP = (() => {
    const m = {};
    Object.keys(STORAGE_KEY_GROUPS).forEach(g => STORAGE_KEY_GROUPS[g].forEach(k => { m[k] = g; }));
    return m;
})();

function storageKeyGroup(key) {
    if (_STORAGE_KEY_GROUP_MAP[key]) return _STORAGE_KEY_GROUP_MAP[key];
    if (/^(ig[A-Z]|community|couple|simPhone|aMode|pet[A-Z]|game|alchemy|workshop|jjwxc|peckish|haveYouEaten)/.test(key)) return 'apps';
    if (/^(hbStyle|diaryPaper|homeSkin|sticker|font|bubble|theme|card|statusBar|widget|journal|diary)/i.test(key)) return 'theme';
    return 'other';
}

function storageLocalGroup(key) {
    if (/^uwu_ig_|^ai_phone_jili|^peckish|^hye[_-]|^uwu_haimian|^uwu_songs/.test(key)) return 'apps';
    if (/^uwu_avatar_frames|^afm_|^mieAutoFrame|^mie_menu_bg/.test(key)) return 'theme';
    if (/^uwu_call|^mailbox|^mie_mail/.test(key)) return 'chats';
    return 'other';
}

let currentStorageSizes = {};

function formatBytes(bytes, decimals = 2) {
    bytes = Number(bytes) || 0;
    if (bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function stringifySize(obj) {
    try {
        return obj ? JSON.stringify(obj).length : 0;
    } catch (e) {
        return 0;
    }
}

// 估算任意值的体积（字符串按字符数，Blob 按真实字节）
function _valueBytes(v, depth) {
    if (v == null) return 0;
    if (typeof v === 'string') return v.length;
    if (typeof v === 'number' || typeof v === 'boolean') return 8;
    if (typeof Blob !== 'undefined' && v instanceof Blob) return v.size || 0;
    if (typeof ArrayBuffer !== 'undefined' && v instanceof ArrayBuffer) return v.byteLength || 0;
    if ((depth || 0) > 3) return 0;
    let sum = 0;
    try {
        if (Array.isArray(v)) {
            v.forEach(x => { sum += _valueBytes(x, (depth || 0) + 1); });
        } else if (typeof v === 'object') {
            Object.keys(v).forEach(k => { sum += k.length + _valueBytes(v[k], (depth || 0) + 1); });
        }
    } catch (e) { }
    return sum;
}

function _openRawIdb(name) {
    return new Promise((resolve, reject) => {
        let req;
        try { req = indexedDB.open(name); } catch (e) { reject(e); return; }
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function _listIdbNames() {
    try {
        if (typeof indexedDB !== 'undefined' && indexedDB.databases) {
            const list = await indexedDB.databases();
            return new Set((list || []).map(d => d && d.name).filter(Boolean));
        }
    } catch (e) { }
    return null;
}

// 量一个 IndexedDB 库里每个 store 的条数和体积
async function _measureIdbStores(name) {
    const out = { total: 0, stores: {} };
    if (typeof indexedDB === 'undefined') return out;
    let conn;
    try { conn = await _openRawIdb(name); } catch (e) { return out; }
    try {
        const names = Array.from(conn.objectStoreNames || []);
        for (const sn of names) {
            try {
                const rows = await new Promise((resolve, reject) => {
                    const tx = conn.transaction(sn, 'readonly');
                    const q = tx.objectStore(sn).getAll();
                    q.onsuccess = () => resolve(q.result || []);
                    q.onerror = () => reject(q.error);
                });
                let bytes = 0;
                rows.forEach(r => { bytes += _valueBytes(r, 0); });
                out.stores[sn] = { count: rows.length, bytes };
                out.total += bytes;
            } catch (e) { }
        }
    } finally { try { conn.close(); } catch (e) { } }
    return out;
}

async function calculateStorageSize() {
    if (typeof window.mieEnsureTablesLoaded === 'function') {
        try { await window.mieEnsureTablesLoaded(['worldBooks', 'myStickers']); } catch (e) { }
    }
    const sizes = { chats: 0, chars: 0, media: 0, theme: 0, apps: 0, other: 0, total: 0 };

    if (!db || !db.characters) await loadData();

    // 1. 角色 / 群聊：拆成 聊天记录、角色设定、角色相册
    (db.characters || []).forEach(char => {
        sizes.chats += stringifySize(char.history);
        sizes.chats += stringifySize(char.callHistory);
        sizes.media += stringifySize(char.gallery);
        const charBase = { ...char, history: undefined, callHistory: undefined, gallery: undefined };
        sizes.chars += stringifySize(charBase);
    });
    (db.groups || []).forEach(group => {
        sizes.chats += stringifySize(group.history);
        sizes.chats += stringifySize(group.callHistory);
        const groupBase = { ...group, history: undefined, callHistory: undefined };
        sizes.chars += stringifySize(groupBase);
    });

    // 2. 特殊 db 键
    sizes.chars += stringifySize(db.worldBooks);
    sizes.media += stringifySize(db.myStickers);

    // 3. 其余 db 键按分类归桶
    const dbSkip = { characters: 1, groups: 1, worldBooks: 1, myStickers: 1 };
    Object.keys(db || {}).forEach(key => {
        if (dbSkip[key]) return;
        sizes[storageKeyGroup(key)] += stringifySize(db[key]);
    });

    // 4. Dexie 表（跳过和 db 重复的）
    try {
        if (dexieDB && Array.isArray(dexieDB.tables)) {
            const dexieSkip = { characters: 1, groups: 1, worldBooks: 1, myStickers: 1, globalSettings: 1, storage: 1 };
            for (const table of dexieDB.tables) {
                const tname = table.name;
                if (dexieSkip[tname]) continue;
                let bytes = 0;
                try {
                    await _forEachCleanTableRow(tname, r => { bytes += _valueBytes(r, 0); });
                } catch (e) { continue; }
                let group = 'apps';
                if (['workshopHistory', 'workshopVibeGroups', 'characterPhotos', 'povSnaps', 'keepsakes'].includes(tname)) group = 'media';
                else if (tname === 'customFonts') group = 'theme';
                else if (tname.indexOf('cove_') === 0 || tname.indexOf('reader_') === 0) group = 'other';
                sizes[group] += bytes;
            }
        }
    } catch (e) {
        console.warn('Could not calculate dexie data size:', e);
    }

    // 5. 其他 IndexedDB 库（X、通话录音、头像框素材、语音缓存、翻唱成品）
    try {
        const idbGroups = { XSocialDB: 'apps', uwu_call_db: 'chats', uwu_frame_media: 'media', uwu_songs_db: 'apps', uwu_tts_db: 'other' };
        const names = await _listIdbNames();
        for (const name of Object.keys(idbGroups)) {
            if (names && !names.has(name)) continue;
            if (!names && name !== 'XSocialDB' && name !== 'uwu_frame_media') continue;
            const m = await _measureIdbStores(name);
            sizes[idbGroups[name]] += m.total;
        }
    } catch (e) {
        console.warn('Could not calculate indexeddb size:', e);
    }

    // 6. localStorage（按 UTF-16 估算 2 字节/字符）
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k) continue;
            const v = localStorage.getItem(k) || '';
            sizes[storageLocalGroup(k)] += (k.length + v.length) * 2;
        }
    } catch (e) { }

    sizes.total = Object.keys(sizes).reduce((sum, key) => key !== 'total' ? sum + sizes[key] : sum, 0);
    return sizes;
}

function renderStorageUI() {
    const totalEl = document.getElementById('storage-total-size');
    const barChart = document.getElementById('storage-bar-chart');
    const legendContainer = document.getElementById('storage-legend-container');

    if (!totalEl || !barChart || !legendContainer) return;

    totalEl.textContent = formatBytes(currentStorageSizes.total || 0);

    barChart.innerHTML = '';
    STORAGE_CATEGORIES.forEach(cat => {
        const size = currentStorageSizes[cat.key] || 0;
        if (size > 0 && currentStorageSizes.total > 0) {
            const percentage = Math.max(1.5, (size / currentStorageSizes.total) * 100);
            const segment = document.createElement('div');
            segment.className = `storage-segment ${cat.key}`;
            segment.style.width = `${percentage}%`;
            barChart.appendChild(segment);
        }
    });

    legendContainer.innerHTML = '';
    STORAGE_CATEGORIES.forEach(cat => {
        const size = currentStorageSizes[cat.key] || 0;
        const pct = currentStorageSizes.total > 0 ? Math.round((size / currentStorageSizes.total) * 100) : 0;
        legendContainer.innerHTML += `
            <div class="storage-legend-item">
                <div class="storage-legend-color ${cat.key}"></div>
                <div class="storage-legend-info">
                    <span class="storage-legend-name">${cat.name}</span>
                    <span class="storage-legend-size">${formatBytes(size)}${size > 0 ? ` · ${pct}%` : ''}</span>
                </div>
            </div>
        `;
    });
}

function setupStorageAnalysisScreen() {
    const screen = document.getElementById('storage-analysis-screen');
    if (!screen) return;

    // 自愈：若注入 marku 缺失（旧缓存 / 时序问题），重新注入
    const hasNewMarkup = () => {
        const t = document.getElementById('storage-total-size');
        return t && t.closest && t.closest('.storage-hero-card') && document.getElementById('storage-export-btn');
    };
    if (!hasNewMarkup() && typeof injectStorageHTML === 'function') {
        try { injectStorageHTML(); } catch (e) { console.error('storage markup re-inject failed:', e); }
    }

    try { renderStorageUI(); } catch (e) { console.error('storage initial render failed:', e); }

    const refreshCleanSummary = async () => {
        const sumEl = document.getElementById('storage-clean-summary');
        if (!sumEl) return;
        try {
            const snap = await computeCleanSnapshot();
            const safeBytes = snap.filter(it => it.group === 'safe').reduce((s, it) => s + (it.size || 0), 0);
            const allBytes = snap.reduce((s, it) => s + (it.size || 0), 0);
            if (allBytes <= 0) sumEl.textContent = '现在没有可清理的缓存';
            else if (safeBytes > 0) sumEl.textContent = `可安全清理 ${formatBytes(safeBytes)} · 全部可清理 ${formatBytes(allBytes)}`;
            else sumEl.textContent = `可清理 ${formatBytes(allBytes)}（都是图片或大件，按需选）`;
        } catch (e) {
            sumEl.textContent = '可以安全清理的临时文件';
        }
    };

    const observer = new MutationObserver(async () => {
        if (screen.classList.contains('active')) {
            // 用户设备可能缓存了旧版 storage_html.js，进页面再自愈一次
            if (!hasNewMarkup() && typeof injectStorageHTML === 'function') {
                try { injectStorageHTML(); } catch (e) { console.error(e); }
            }
            try {
                showToast('正在分析存储空间...');
                currentStorageSizes = await calculateStorageSize();
            } catch (e) {
                console.error('storage analysis failed:', e);
                showToast('存储分析出错：' + (e.message || '未知错误'));
            }
            try { renderStorageUI(); } catch (e) { console.error('renderStorageUI failed:', e); }
            try { updatePersistenceStatus(); } catch (e) { console.error('updatePersistenceStatus failed:', e); }
            try { refreshCleanSummary(); } catch (e) { /* ignore */ }
        }
    });

    observer.observe(screen, { attributes: true, attributeFilter: ['class'] });

    // Export Button
    const exportBtn = document.getElementById('storage-export-btn');
    if (exportBtn && !exportBtn._bound) {
        exportBtn._bound = true;
        exportBtn.addEventListener('click', handleExport);
    }

    // Import Input
    const importInput = document.getElementById('storage-import-file');
    if (importInput && !importInput._bound) {
        importInput._bound = true;
        importInput.addEventListener('change', handleImport);
    }

    // 单独备份：世界书 / 主屏幕美化
    const wbExportBtn = document.getElementById('wb-solo-export-btn');
    if (wbExportBtn && !wbExportBtn._bound) { wbExportBtn._bound = true; wbExportBtn.addEventListener('click', handleWorldBookExport); }
    const wbImportBtn = document.getElementById('wb-solo-import-btn');
    const wbImportInput = document.getElementById('wb-solo-import-file');
    if (wbImportBtn && wbImportInput && !wbImportBtn._bound) {
        wbImportBtn._bound = true;
        wbImportBtn.addEventListener('click', () => wbImportInput.click());
        wbImportInput.addEventListener('change', handleWorldBookImport);
    }
    const hsExportBtn = document.getElementById('homestyle-solo-export-btn');
    if (hsExportBtn && !hsExportBtn._bound) { hsExportBtn._bound = true; hsExportBtn.addEventListener('click', handleHomeStyleExport); }
    const hsImportBtn = document.getElementById('homestyle-solo-import-btn');
    const hsImportInput = document.getElementById('homestyle-solo-import-file');
    if (hsImportBtn && hsImportInput && !hsImportBtn._bound) {
        hsImportBtn._bound = true;
        hsImportBtn.addEventListener('click', () => hsImportInput.click());
        hsImportInput.addEventListener('change', handleHomeStyleImport);
    }

    async function updatePersistenceStatus() {
        const statusContainer = document.getElementById('storage-persistence-container');
        if (!statusContainer) return;

        const cardShell = (statusHtml, btnHtml = '') => `
            <div class="ios6-grouped-card storage-persist-card">
                <div class="storage-persist-main">
                    <div class="storage-persist-title">持久化存储保护</div>
                    <div class="storage-persist-status">${statusHtml}</div>
                </div>
                ${btnHtml}
            </div>`;

        // ① 原生应用（IPA）：沙盒存储，数据天然受保护
        if (window.OctoNative) {
            statusContainer.innerHTML = cardShell(
                '<span style="color: #34c759;">已受保护 · 原生应用沙盒存储</span>'
            );
            return;
        }

        // ② 浏览器：支持持久化 API 才有状态和按钮
        if (navigator.storage && navigator.storage.persisted) {
            let isPersisted = false;
            try { isPersisted = await navigator.storage.persisted(); } catch (e) { /* file:// 等环境可能拒绝 */ }

            statusContainer.innerHTML = cardShell(
                isPersisted
                    ? '<span style="color: #34c759;">已开启 · 数据受保护</span>'
                    : '<span style="color: #ff9f0a;">未开启 · 容易被系统清理</span>',
                isPersisted ? '' : '<button id="manual-persist-btn" class="storage-persist-btn">立即开启</button>'
            );

            const btn = document.getElementById('manual-persist-btn');
            if (btn) {
                btn.onclick = async () => {
                    try {
                        const persisted = await navigator.storage.persist();
                        if (persisted) {
                            showToast("已成功开启持久化存储！");
                        } else {
                            showToast("开启失败，可能是浏览器策略限制。");
                        }
                    } catch (e) {
                        showToast("当前环境不支持开启持久化存储。");
                    }
                    updatePersistenceStatus();
                };
            }
            return;
        }

        // ③ 其他环境：至少给出说明，卡片不再凭空消失
        statusContainer.innerHTML = cardShell(
            '<span style="color: #8e8e93;">数据保存在应用沙盒内</span>'
        );
    }

    try { updatePersistenceStatus(); } catch (e) { /* 忽略 */ }
}
// --- 导出逻辑（全量备份） ---
// 一键导出软件内的全部数据：角色(含聊天/通话/相册)、群聊、世界书、人设、美化、
// 设置、各APP数据、生图缓存、收藏库、字体文件……一个不漏。
// db 对象的键通用导出——以后新增模块的数据键自动被带上，不需要改这里。

// JSON 安全深拷贝；失败返回 undefined
function _safeClone(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return undefined; }
}

// Blob / ArrayBuffer → base64（导出字体文件本体用）
function _blobToBase64(file) {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => {
            const s = String(r.result || '');
            const idx = s.indexOf(',');
            resolve(idx >= 0 ? s.slice(idx + 1) : s);
        };
        r.onerror = () => reject(r.error || new Error('readAsDataURL failed'));
        r.readAsDataURL(file);
    });
}

function _bufToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
}

// Dexie 独有表（db 内存态之外的全部落库数据）
const BACKUP_DEXIE_TABLES = [
    'workshopHistory', 'workshopVibeGroups', 'characterPhotos', 'povSnaps',
    'keepsakes', 'customFonts'
];

// 导入时被专门逻辑处理的键；其余 db 键走「通用数据导入」（新模块数据自动覆盖）
const IMPORT_HANDLED_KEYS = new Set([
    'characters', 'groups', 'worldBooks', 'wbCategories',
    'myPersonaPresets', 'homeSignature', 'activePersonaId',
    'wallpaper', 'bubbleCssPresets', 'globalCss', 'globalCssPresets', 'globalCssDayPreset', 'globalCssNightPreset',
    'notificationCss', 'notificationCssPresets', 'myStickers', 'moreProfileCardBg',
    'kaomojiData', 'stickerGroups', 'wxEmojiRecent', 'bibiStickerPack', 'jjwxcStickerPack',
    'themeSettings', 'themePresets', 'fontUrl', 'fontPresets', 'xAvatarSettings',
    // 非数据键
    '_exportVersion', '__chunks__', 'version', 'timestamp', 'modules', 'dexie',
    'avatarFrames', 'appExtras', 'type', 'format', 'appVersion', 'exportedKeys'
]);

async function handleExport() {
    if (typeof window.mieEnsureTablesLoaded === 'function') {
        try { await window.mieEnsureTablesLoaded(['worldBooks', 'myStickers']); } catch (e) { }
    }
    const exportBtn = document.getElementById('storage-export-btn');
    const exportText = document.getElementById('storage-export-text');
    exportBtn.disabled = true;
    exportText.textContent = '处理中...';

    try {
        if (!db || !db.characters) await loadData();

        let exportData = {
            version: appVersion,
            timestamp: new Date().toISOString(),
            format: 'full',
            modules: {}
        };

        // 1) 角色与群聊：完整导出（聊天记录 + 通话记录 + 相册）
        exportData.modules.characters = (db.characters || []).map(c => _safeClone(c) || c);
        exportData.modules.groups = (db.groups || []).map(g => _safeClone(g) || g);

        // 2) db 其余全部键：世界书/人设/美化/设置/钱包/信箱/社区/小组件/各APP……
        //    通用导出，新模块的数据键无需登记即可带上
        Object.keys(db).forEach(key => {
            if (key === 'characters' || key === 'groups') return;
            const v = _safeClone(db[key]);
            if (v !== undefined) exportData.modules[key] = v;
        });

        // 3) Dexie 独有表：生图历史/相册照片/收藏库/字体文件……
        //    放在 modules.dexie 里，导入端从 mods.dexie 读取
        exportData.modules.dexie = {};
        if (dexieDB) {
            for (const t of BACKUP_DEXIE_TABLES) {
                try {
                    if (dexieDB[t]) exportData.modules.dexie[t] = await dexieDB[t].toArray();
                } catch (e) {
                    console.warn('[备份] 读取表失败:', t, e);
                }
            }
            // 字体文件本体读成 base64 塞进记录（native 存 Documents / 浏览器存 Blob）
            if (Array.isArray(exportData.modules.dexie.customFonts)) {
                for (const f of exportData.modules.dexie.customFonts) {
                    try {
                        if (f && f.fsPath && window.MieFontStore) {
                            const buf = await window.MieFontStore.read(f.fsPath);
                            if (buf) { f.data = _bufToBase64(buf); delete f.file; }
                        } else if (f && f.file instanceof Blob) {
                            f.data = await _blobToBase64(f.file);
                            delete f.file;
                        }
                    } catch (e) {
                        console.warn('[备份] 字体文件读取失败:', f && f.id, e);
                    }
                }
            }
        }

        // 3) 头像框：素材本体（IndexedDB uwu_frame_media）+ 头像框库索引/分类/自动换框配置
        try {
            if (window.FrameMediaStore && typeof window.FrameMediaStore.exportAll === 'function') {
                exportData.modules.avatarFrames = await window.FrameMediaStore.exportAll();
            }
        } catch (e) { console.warn('[备份] 导出头像框失败:', e); }
        // 4) 补充数据：日历、推特、通话录音、语音音效、IG 本地相册、页面背景、情侣空间、叽哩叽哩
        try {
            if (window.MieBackupExtras && typeof window.MieBackupExtras.exportAll === 'function') {
                exportData.modules.appExtras = await window.MieBackupExtras.exportAll();
            }
        } catch (e) { console.warn('[备份] 导出补充数据失败:', e); }

        // 大备份内存优化：组装对象和巨型 JSON 字符串用完立刻释放，
        // 否则 WKWebView 里峰值内存翻倍，数据一多页面直接被杀（表现为强制刷新）
        if (exportText) exportText.textContent = '正在打包...';
        await new Promise(r => setTimeout(r, 30));   // 让 UI 先刷新再进入重计算
        let jsonString = JSON.stringify(exportData);
        exportData = null;
        let dataBlob = new Blob([jsonString]);
        jsonString = null;

        // 先压缩（失败降级为未压缩），压缩阶段结束后统一释放原始包，再走保存
        let finalBlob = dataBlob;
        let fileName = `UwU_Backup_${new Date().toISOString().slice(0,10)}.ee`;
        let compressed = true;
        try {
            if (exportText) exportText.textContent = '正在压缩...';
            await new Promise(r => setTimeout(r, 30));
            const compressionStream = new CompressionStream('gzip');
            const compressedStream = dataBlob.stream().pipeThrough(compressionStream);
            finalBlob = await new Response(compressedStream, { headers: { 'Content-Type': 'application/octet-stream' } }).blob();
        } catch (compressError) {
            console.warn('压缩导出失败，降级为未压缩导出:', compressError);
            compressed = false;
            finalBlob = dataBlob;
            fileName = `UwU_Backup_${new Date().toISOString().slice(0,10)}.json`;
        }
        dataBlob = null;   // 压缩（或降级）已定，原始包尽快释放

        if (exportText) exportText.textContent = '正在保存...';
        await new Promise(r => setTimeout(r, 30));
        let nativeSaved = false;
        if (window.OctoNative && typeof window.OctoNative.saveBackup === 'function') {
            nativeSaved = await window.OctoNative.saveBackup(fileName, finalBlob);
        }
        if (!nativeSaved) {
            const url = URL.createObjectURL(finalBlob);
            const downloadAnchorNode = document.createElement('a');
            downloadAnchorNode.setAttribute("href", url);
            downloadAnchorNode.setAttribute("download", fileName);
            document.body.appendChild(downloadAnchorNode);
            downloadAnchorNode.click();
            downloadAnchorNode.remove();
            URL.revokeObjectURL(url);
            showToast(compressed ? '导出成功' : '导出成功 (未压缩)');
        } else {
            showToast('导出成功，在分享面板里选「存储到文件」即可存到手机');
        }
    } catch (error) {
        console.error('导出失败:', error);
        showToast('导出失败，请重试');
    } finally {
        exportBtn.disabled = false;
        exportText.textContent = '导出备份';
    }
}

// --- 导入逻辑 ---
// 读取备份文件：不看扩展名，只看文件头，兼容 .ee / .json / 被改名的文件
// iOS 上 DecompressionStream 可用，老系统兜底用 pako
async function readBackupFile(file) {
    if (!file || file.size === 0) throw new Error('这个文件是空的');

    const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    const isGzip = head.length >= 2 && head[0] === 0x1f && head[1] === 0x8b;

    if (!isGzip) {
        // 未压缩的 JSON（可能是 .json 备份，也可能只是改了后缀）
        return await file.text();
    }

    if (typeof DecompressionStream === 'function') {
        try {
            const ds = new DecompressionStream('gzip');
            const text = await new Response(file.stream().pipeThrough(ds)).text();
            if (text) return text;
        } catch (e) {
            console.warn('[备份] 系统解压失败，改用 pako 兜底', e);
        }
    }

    if (window.pako && typeof window.pako.ungzip === 'function') {
        const buf = new Uint8Array(await file.arrayBuffer());
        return window.pako.ungzip(buf, { to: 'string' });
    }

    throw new Error('这台设备不支持解压这个备份，请改用未压缩的 .json 备份');
}
window.readBackupFile = readBackupFile;

// ============================================================
// 选择性导入：自动检测备份内容 → 弹窗勾选 → 智能合并
// （不覆盖删除现有数据：角色/群聊按 ID 合并并保留聊天记录与相册）
// ============================================================
const IMPORT_SETTINGS_KEYS = [
    'apiSettings', 'apiPresets', 'cotSettings', 'cotPresets', 'homeScreenMode', 'cModeTheme',
    'customIcons', 'iconPresets', 'insWidgetSettings', 'homeWidgetSettings', 'chatFolders',
    'fontSizeScale', 'savedKeyboardHeight', 'statusBarPresets', 'statusBarCategories', 'alchemyRules', 'globalSendSound',
    'globalReceiveSound', 'multiMsgSoundEnabled', 'soundPresets', 'galleryPresets',
    'hasSeenVideoCallDisclaimer', 'hasSeenVideoCallAvatarHint', 'workshopSettings',
    'workshopLlmPresets', 'workshopPromptPresets', 'homeLayoutOrder', 'homeLayoutPages', 'homeLayoutPins',
    'widgetTemplates', 'addedWidgets', 'backupReminderSettings', 'stUnlocked',
    'peekIconPresets'
];
const IMPORT_IG_KEYS = ['igProfile', 'igCharProfiles', 'igCommentSettings', 'igCharPostSettings', 'igCharGalleries', 'igCharPosts', 'igStories', 'igAutoPostPlan', 'igAutoStoryPlan', 'igReplyTasks', 'igFollowState', 'igNotifications', 'igGrowth'];

// 旧版整包备份（_exportVersion !== '3.0'）兼容转换：重组分块聊天记录 + 世界书 position 迁移
function normalizeBackupToMods(data) {
    if (data.modules && typeof data.modules === 'object') return data.modules;  // 新版 .ee 模块备份
    if (data._exportVersion === '3.0') return data;                             // v3.0 整包备份，键名与 mods 兼容

    // 旧版整包备份
    const reassembleHistory = (chat) => {
        if (!chat.history || !Array.isArray(chat.history) || chat.history.length === 0) return [];
        if (typeof chat.history[0] === 'object' && chat.history[0] !== null) return chat.history;
        if (data.__chunks__ && typeof chat.history[0] === 'string') {
            let fullHistory = [];
            chat.history.forEach(key => {
                if (data.__chunks__[key]) {
                    try { fullHistory = fullHistory.concat(JSON.parse(data.__chunks__[key])); }
                    catch (e) { console.error('Failed to parse history chunk ' + key, e); }
                }
            });
            return fullHistory;
        }
        return [];
    };
    const newData = { ...data };
    if (newData.characters) newData.characters = newData.characters.map(char => ({ ...char, history: reassembleHistory(char) }));
    if (newData.groups) newData.groups = newData.groups.map(group => ({ ...group, history: reassembleHistory(group) }));
    if (Array.isArray(newData.worldBooks)) {
        newData.worldBooks = newData.worldBooks.map(item => {
            if (item.type === 'entry' && (item.position === 'middle' || item.position === 'center')) {
                return { ...item, position: 'before', depth: 300 };
            }
            return item;
        });
    }
    return newData;
}

// 自动检测备份里有什么
function detectImportItems(mods) {
    const has = k => mods[k] !== undefined;
    const len = k => Array.isArray(mods[k]) ? mods[k].length : 0;
    const historyMsgs = [].concat(mods.characters || [], mods.groups || [])
        .reduce((n, c) => n + (Array.isArray(c.history) ? c.history.length : 0), 0);
    const galleryChars = [].concat(mods.characters || [], mods.groups || [])
        .filter(c => Array.isArray(c.gallery) && c.gallery.length > 0).length;
    const dexie = mods.dexie || {};
    const dCount = names => names.reduce((n, t) => n + (Array.isArray(dexie[t]) ? dexie[t].length : 0), 0);
    const af = mods.avatarFrames || {};
    const afMediaCount = Array.isArray(af.media) ? af.media.length : 0;
    let afLibCount = 0;
    try { const arr = JSON.parse(af.lib || '[]'); afLibCount = Array.isArray(arr) ? arr.length : 0; } catch (e) { }
    const avatarFrameCount = Math.max(afMediaCount, afLibCount);
    const ex = mods.appExtras || {};
    const exCount = (key) => (window.MieBackupExtras && typeof window.MieBackupExtras.countSection === 'function')
        ? window.MieBackupExtras.countSection(key, ex[key]) : 0;
    const calCount = exCount('calendar');
    const xDbCount = exCount('xApp');
    const callAudioCount = exCount('callAudio');
    const voiceCount = exCount('voice');
    const igLocalCount = exCount('instagram');
    const bgCount = exCount('pageBackgrounds');
    const coupleCount = exCount('coupleWidget');
    const jiliCount = exCount('jili');
    // 更多页面：表情包（自建/导入 + 分组/收藏/最近使用）+ 颜文字分类与内容 + 内置表情包安装标记
    const kaoCount = Array.isArray(mods.kaomojiData)
        ? mods.kaomojiData.reduce((n, g) => n + (g && Array.isArray(g.items) ? g.items.length : 0), 0)
        : 0;
    const morePageCount = len('myStickers') + kaoCount + len('stickerGroups')
        + (Array.isArray(mods.wxEmojiRecent) ? mods.wxEmojiRecent.length : 0);
    const morePageDetected = morePageCount > 0
        || !!(mods.bibiStickerPack && mods.bibiStickerPack.installed)
        || !!(mods.jjwxcStickerPack && mods.jjwxcStickerPack.installed);
    // 备份里未被专门逻辑处理的 db 键（新模块数据、钱包/信箱/社区等）走通用导入
    const genericKeyCount = Object.keys(mods).filter(k => !IMPORT_HANDLED_KEYS.has(k) && k !== 'dexie').length;
    return [
        { key: 'contacts', icon: '👤', name: '角色与群聊', count: len('characters') + len('groups') + galleryChars, unit: '个(含相册)', detected: len('characters') + len('groups') > 0 },
        { key: 'chats', icon: '💬', name: '聊天记录', count: historyMsgs, unit: '条消息', detected: historyMsgs > 0 },
        { key: 'worldbooks', icon: '🌍', name: '世界书', count: len('worldBooks'), unit: '条', detected: len('worldBooks') > 0 },
        { key: 'personas', icon: '🪪', name: '用户设定', count: len('myPersonaPresets') || (has('homeSignature') ? 1 : 0), unit: '项', detected: len('myPersonaPresets') > 0 || has('homeSignature') },
        { key: 'wallpapers', icon: '🎨', name: '壁纸与外观', count: len('themePresets') + len('bubbleCssPresets'), unit: '项', detected: len('themePresets') > 0 || len('bubbleCssPresets') > 0 || has('wallpaper') },
        { key: 'morePage', icon: '😀', name: '表情包与颜文字', count: morePageCount, unit: '项', detected: morePageDetected },
        { key: 'fonts', icon: '🔤', name: '字体', count: len('fontPresets') || (has('fontUrl') ? 1 : 0), unit: '项', detected: len('fontPresets') > 0 || has('fontUrl') },
        { key: 'fontfiles', icon: '🔠', name: '字体文件', count: dCount(['customFonts']), unit: '个', detected: dCount(['customFonts']) > 0 },
        { key: 'avatarFrames', icon: '🖼️', name: '头像框与媒体素材', count: avatarFrameCount, unit: '个', detected: avatarFrameCount > 0 },
        { key: 'settings', icon: '⚙️', name: '设置与其他数据', count: IMPORT_SETTINGS_KEYS.filter(has).length + genericKeyCount, unit: '项', detected: IMPORT_SETTINGS_KEYS.some(has) || genericKeyCount > 0 },
        { key: 'genimages', icon: '🖼️', name: '生图缓存与照片', count: dCount(['workshopHistory', 'workshopVibeGroups', 'characterPhotos', 'povSnaps']), unit: '条', detected: dCount(['workshopHistory', 'workshopVibeGroups', 'characterPhotos', 'povSnaps']) > 0 },
                { key: 'keepsakes', icon: '🫧', name: '收藏库', count: dCount(['keepsakes']), unit: '段', detected: dCount(['keepsakes']) > 0 },
        { key: 'xApp', icon: '🐦', name: '推特APP', count: (has('xAvatarSettings') ? 1 : 0) + xDbCount, unit: '项', detected: has('xAvatarSettings') || xDbCount > 0 },
        { key: 'instagram', icon: '📸', name: 'Instagram', count: IMPORT_IG_KEYS.filter(has).length + igLocalCount, unit: '项', detected: IMPORT_IG_KEYS.some(has) || igLocalCount > 0 },
        { key: 'calendar', icon: '📅', name: '日历APP', count: calCount, unit: '项', detected: calCount > 0 },
        { key: 'callAudio', icon: '📞', name: '通话语音录音', count: callAudioCount, unit: '条', detected: callAudioCount > 0 },
        { key: 'voice', icon: '🔊', name: '语音接口与音效', count: voiceCount, unit: '项', detected: voiceCount > 0 },
        { key: 'pageBackgrounds', icon: '🌄', name: '页面背景与美化设置', count: bgCount, unit: '项', detected: bgCount > 0 },
        { key: 'coupleWidget', icon: '💞', name: '情侣空间', count: coupleCount, unit: '项', detected: coupleCount > 0 },
        { key: 'jili', icon: '📺', name: '叽哩叽哩', count: jiliCount, unit: '项', detected: jiliCount > 0 }
    ];
}

// 按勾选执行合并（模块隔离：单个失败不影响其他，最后统一汇报 + 落盘校验）
async function executeImportMerge(mods, sel) {
    if (typeof window.mieEnsureTablesLoaded === 'function') {
        try { await window.mieEnsureTablesLoaded(['worldBooks', 'myStickers']); } catch (e) { }
    }
    const importReport = { ok: [], fail: [] };
    const runModule = (name, fn) => {
        try {
            fn();
            importReport.ok.push(name);
        } catch (err) {
            console.error('[备份] 导入模块 ' + name + ' 失败:', err);
            importReport.fail.push(name + '：' + (err && err.message ? err.message.slice(0, 40) : '未知错误'));
        }
    };
    window.__importCounts = {};

    // 1. 角色 & 群聊（含聊天记录）
    if ((sel.chats || sel.contacts) && mods.characters) {
        runModule('联系人/聊天', () => {
            let added = 0, updated = 0;
            mods.characters.forEach(importedChar => {
                const existingCharIndex = db.characters.findIndex(c => c.id === importedChar.id);
                if (existingCharIndex !== -1) {
                    updated++;
                    let existingChar = db.characters[existingCharIndex];
                    if (sel.chats && importedChar.history) {
                        existingChar.history = importedChar.history;
                        existingChar.callHistory = importedChar.callHistory || [];
                    }
                    if (sel.contacts) {
                        const tempHistory = existingChar.history;
                        const tempCallHistory = existingChar.callHistory;
                        const tempGallery = existingChar.gallery;
                        Object.assign(existingChar, importedChar);
                        if (!sel.chats) {
                            existingChar.history = tempHistory;
                            existingChar.callHistory = tempCallHistory;
                        }
                        // 备份里有相册就还原（全量备份）；旧版备份没有相册则保留本地
                        existingChar.gallery = (Array.isArray(importedChar.gallery) && importedChar.gallery.length > 0)
                            ? importedChar.gallery : tempGallery;
                    }
                } else {
                    added++;
                    db.characters.push(importedChar);
                }
            });
            window.__importCounts = { charsAdded: added, charsUpdated: updated };
        });
    }

    if ((sel.chats || sel.contacts) && mods.groups) {
        runModule('群聊', () => {
            let added = 0, updated = 0;
            mods.groups.forEach(importedGroup => {
                const existingGroupIndex = db.groups.findIndex(g => g.id === importedGroup.id);
                if (existingGroupIndex !== -1) {
                    updated++;
                    let existingGroup = db.groups[existingGroupIndex];
                    if (sel.chats && importedGroup.history) {
                        existingGroup.history = importedGroup.history;
                        existingGroup.callHistory = importedGroup.callHistory || [];
                    }
                    if (sel.contacts) {
                        const tempHistory = existingGroup.history;
                        const tempCallHistory = existingGroup.callHistory;
                        Object.assign(existingGroup, importedGroup);
                        if (!sel.chats) {
                            existingGroup.history = tempHistory;
                            existingGroup.callHistory = tempCallHistory;
                        }
                    }
                } else {
                    added++;
                    db.groups.push(importedGroup);
                }
            });
            if (window.__importCounts) window.__importCounts.groupsAdded = added;
        });
    }

    // 1.5 修复群聊 senderId 与成员 id 对不上的情况（老版本备份/跨设备备份常见）
    //     匹配链：'member_'+senderId / originalCharId / characterId / senderName → 重写为成员 id
    if ((sel.chats || sel.contacts) && mods.groups) {
        runModule('群聊成员修复', () => {
            let fixed = 0;
            mods.groups.forEach(group => {
                if (!group || !Array.isArray(group.members) || !Array.isArray(group.history)) return;
                const memberIds = new Set(group.members.map(m => m.id));
                group.history.forEach(msg => {
                    if (!msg) return;
                    // 主消息 senderId
                    if (msg.senderId && msg.senderId !== 'user_me' && !memberIds.has(msg.senderId)) {
                        const m = (window.findGroupMember ? window.findGroupMember(group, msg.senderId, msg) : null);
                        if (m) { msg.senderId = m.id; fixed++; }
                    }
                    // 主消息：无 senderId 只有 senderName（其他软件转换的备份常见）→ 按名字写入成员 id
                    if (!msg.senderId && msg.role !== 'user' && msg.senderName) {
                        const m = (window.findGroupMember ? window.findGroupMember(group, null, msg) : null);
                        if (m) { msg.senderId = m.id; fixed++; }
                    }
                    // 引用（回复）里的 senderId
                    if (msg.quote && msg.quote.senderId && msg.quote.senderId !== 'user_me' && !memberIds.has(msg.quote.senderId)) {
                        const m = (window.findGroupMember ? window.findGroupMember(group, msg.quote.senderId, msg) : null);
                        if (m) { msg.quote.senderId = m.id; fixed++; }
                    }
                    // 引用：无 senderId 只有 senderName → 「我」写 user_me，成员名写成员 id
                    if (msg.quote && !msg.quote.senderId && msg.quote.senderName) {
                        const qn = msg.quote.senderName;
                        if (qn === '我' || (group.me && qn === group.me.nickname)) {
                            msg.quote.senderId = 'user_me'; fixed++;
                        } else {
                            const m = (window.findGroupMember ? window.findGroupMember(group, null, msg.quote) : null);
                            if (m) { msg.quote.senderId = m.id; fixed++; }
                        }
                    }
                });
            });
            window.__importCounts.senderFixed = fixed;
        });
    }

    // 2. 世界书（按 ID 合并，不再整表替换——现有的条目不会被删掉）
    if (sel.worldbooks && mods.worldBooks) {
        runModule('世界书', () => {
            const map = new Map((db.worldBooks || []).filter(w => w && w.id).map(w => [w.id, w]));
            let added = 0;
            (mods.worldBooks || []).forEach(w => {
                if (!w || !w.id) return;
                if (!map.has(w.id)) added++;
                map.set(w.id, w);
            });
            db.worldBooks = Array.from(map.values());
            // 分类按 id 合并：保留本机顺序，只追加备份里缺失的分类
            if (Array.isArray(mods.wbCategories)) {
                const seen = new Set((db.wbCategories || []).map(c => c && c.id));
                const merged = (db.wbCategories || []).slice();
                mods.wbCategories.forEach(c => {
                    if (!c || !c.id || seen.has(c.id)) return;
                    seen.add(c.id);
                    merged.push(c);
                });
                db.wbCategories = merged;
            }
            window.__importCounts.wbAdded = added;
        });
    }

    // 3. Personas
    if (sel.personas) {
        runModule('人设', () => {
            if (mods.myPersonaPresets) db.myPersonaPresets = mods.myPersonaPresets;
            if (mods.homeSignature !== undefined) db.homeSignature = mods.homeSignature;
            if (mods.activePersonaId !== undefined) db.activePersonaId = mods.activePersonaId;
        });
    }

    // 4. Wallpapers
    if (sel.wallpapers) {
        runModule('壁纸/贴纸', () => {
            if (mods.wallpaper !== undefined) db.wallpaper = mods.wallpaper;
            if (mods.bubbleCssPresets) db.bubbleCssPresets = mods.bubbleCssPresets;
            if (mods.globalCss !== undefined) db.globalCss = mods.globalCss;
            if (mods.globalCssPresets) db.globalCssPresets = mods.globalCssPresets;
            if (mods.globalCssDayPreset !== undefined) db.globalCssDayPreset = mods.globalCssDayPreset || '';
            if (mods.globalCssNightPreset !== undefined) db.globalCssNightPreset = mods.globalCssNightPreset || '';
            if (mods.notificationCss !== undefined) db.notificationCss = mods.notificationCss;
            if (mods.notificationCssPresets) db.notificationCssPresets = mods.notificationCssPresets;
            if (mods.moreProfileCardBg !== undefined) db.moreProfileCardBg = mods.moreProfileCardBg;
            if (mods.themeSettings) db.themeSettings = mods.themeSettings;
            if (mods.themePresets) db.themePresets = mods.themePresets;
        });
    }

    // 4.5 更多页面：表情包与颜文字（单独一项导入，避免只勾「壁纸与外观」时漏掉颜文字/分组）
    if (sel.morePage) {
        runModule('表情包与颜文字', () => {
            if (Array.isArray(mods.myStickers)) db.myStickers = mods.myStickers;
            if (Array.isArray(mods.kaomojiData)) db.kaomojiData = mods.kaomojiData;
            if (Array.isArray(mods.stickerGroups)) db.stickerGroups = mods.stickerGroups;
            if (Array.isArray(mods.wxEmojiRecent)) db.wxEmojiRecent = mods.wxEmojiRecent;
            if (mods.bibiStickerPack !== undefined) db.bibiStickerPack = mods.bibiStickerPack;
            if (mods.jjwxcStickerPack !== undefined) db.jjwxcStickerPack = mods.jjwxcStickerPack;
        });
    }

    // 5. Fonts
    if (sel.fonts) {
        runModule('字体', () => {
            if (mods.fontUrl !== undefined) db.fontUrl = mods.fontUrl;
            if (mods.fontPresets) db.fontPresets = mods.fontPresets;
        });
    }

    // 6. Settings
    if (sel.settings) {
        runModule('设置', () => {
            IMPORT_SETTINGS_KEYS.forEach(key => {
                if (mods[key] !== undefined) {
                    db[key] = mods[key];
                }
            });
        });
    }

    // 7. X/Twitter APP
    if (sel.xApp) {
        runModule('X/Twitter', () => {
            if (mods.xAvatarSettings !== undefined) db.xAvatarSettings = mods.xAvatarSettings;
        });
    }

    // 8. Instagram
    if (sel.instagram) {
        runModule('Instagram', () => {
            IMPORT_IG_KEYS.forEach(key => {
                if (mods[key] !== undefined) db[key] = mods[key];
            });
        });
    }

    // 9. 通用数据导入：备份里所有未被上面专门处理的 db 键（钱包/信箱/社区/小组件/
    //    未来新模块的数据……）一并还原，保证全量备份导入不漏
    if (sel.settings) {
        runModule('其他数据', () => {
            Object.keys(mods).forEach(key => {
                if (IMPORT_HANDLED_KEYS.has(key) || key === 'dexie') return;
                if (mods[key] === undefined) return;
                db[key] = mods[key];
            });
        });
    }

    // 10. Dexie 独有表：生图缓存/照片/收藏库/字体文件
    if (mods.dexie) {
        const restoreTables = async (names) => {
            if (!dexieDB) return 0;
            let n = 0;
            for (const name of names) {
                const rows = mods.dexie[name];
                if (!Array.isArray(rows) || rows.length === 0 || !dexieDB[name]) continue;
                // 分块写入：iOS 上一个巨型事务会把 IDB 服务器压死（白屏根因）
                try {
                    const cloned = JSON.parse(JSON.stringify(rows));
                    if (typeof _miePutChunked === 'function') { await _miePutChunked(dexieDB[name], cloned); }
                    else { await dexieDB[name].bulkPut(cloned); }
                    n += rows.length;
                }
                catch (e) { console.error('[备份] 还原表失败:', name, e); }
            }
            return n;
        };
        const tableGroups = [
            { sel: 'genimages', names: ['workshopHistory', 'workshopVibeGroups', 'characterPhotos', 'povSnaps'], label: '生图缓存' },
                        { sel: 'keepsakes', names: ['keepsakes'], label: '收藏库' }
        ];
        for (const g of tableGroups) {
            if (!sel[g.sel]) continue;
            try {
                const n = await restoreTables(g.names);
                if (n > 0) importReport.ok.push(g.label + '(' + n + '条)');
            } catch (err) {
                importReport.fail.push(g.label + '：' + (err && err.message ? err.message.slice(0, 40) : '未知错误'));
            }
        }
        // 字体文件：带 base64 数据的记录恢复文件本体
        if (sel.fontfiles && Array.isArray(mods.dexie.customFonts) && mods.dexie.customFonts.length > 0) {
            try {
                let n = 0;
                for (const row of mods.dexie.customFonts) {
                    if (!row || !row.id) continue;
                    const rec = { id: row.id, name: row.name, size: row.size, timestamp: row.timestamp || Date.now() };
                    if (row.data) {
                        let restored = false;
                        try {
                            const FS = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
                            if (FS) {
                                const path = 'mie_font_' + row.id + '.bin';
                                await FS.writeFile({ path: path, data: row.data, directory: 'Documents', encoding: 'base64' });
                                rec.fsPath = path;
                                restored = true;
                            }
                        } catch (e) { console.warn('[备份] 字体写盘失败，回退 Blob:', e); }
                        if (!restored) {
                            try {
                                const bin = atob(row.data);
                                const bytes = new Uint8Array(bin.length);
                                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                                rec.file = new Blob([bytes]);
                            } catch (e) { console.warn('[备份] 字体 base64 解码失败:', row.id, e); }
                        }
                    } else if (row.fsPath) {
                        rec.fsPath = row.fsPath;
                    }
                    try { await dexieDB.customFonts.put(rec); n++; } catch (e) { console.error('[备份] 字体记录写入失败:', row.id, e); }
                }
                if (n > 0) importReport.ok.push('字体文件(' + n + '个)');
            } catch (err) {
                importReport.fail.push('字体文件：' + (err && err.message ? err.message.slice(0, 40) : '未知错误'));
            }
        }
    }

    // 10.5 头像框：素材 + 头像框库索引/分类/自动换框配置（与本机按 id 合并，不删本机已有框）
    if (sel.avatarFrames && mods.avatarFrames) {
        try {
            const frameN = window.FrameMediaStore && typeof window.FrameMediaStore.restoreAll === 'function'
                ? await window.FrameMediaStore.restoreAll(mods.avatarFrames, { replace: false }) : 0;
            if (frameN > 0) importReport.ok.push('头像框(' + frameN + '个)');
        } catch (err) {
            importReport.fail.push('头像框：' + (err && err.message ? err.message.slice(0, 40) : '未知错误'));
        }
    }

    // 10.6 补充数据：日历/推特独立库/通话录音/语音音效/IG 本地相册/页面背景/情侣空间/叽哩叽哩
    {
        const ex = mods.appExtras || {};
        const restoreExtra = async (selKey, exKey, label) => {
            if (!sel[selKey] || !ex[exKey]) return;
            if (!window.MieBackupExtras || typeof window.MieBackupExtras.restoreSection !== 'function') return;
            try {
                const n = await window.MieBackupExtras.restoreSection(exKey, ex[exKey], {
                    replace: false,
                    mediaPack: mods.avatarFrames
                });
                if (n > 0) importReport.ok.push(label + '(' + n + '项)');
            } catch (err) {
                importReport.fail.push(label + '：' + (err && err.message ? err.message.slice(0, 40) : '未知错误'));
            }
        };
        await restoreExtra('calendar', 'calendar', '日历');
        await restoreExtra('xApp', 'xApp', '推特独立数据');
        await restoreExtra('callAudio', 'callAudio', '通话录音');
        await restoreExtra('voice', 'voice', '语音与音效');
        await restoreExtra('instagram', 'instagram', 'Instagram本地相册');
        await restoreExtra('pageBackgrounds', 'pageBackgrounds', '页面背景');
        await restoreExtra('coupleWidget', 'coupleWidget', '情侣空间');
        await restoreExtra('jili', 'jili', '叽哩叽哩');
    }

    // 落盘 + 校验（无论哪个模块失败都保证执行）
    // 外来备份（转换格式）的动态提示：还原到动态页并从聊天记录清理
    try { if (typeof migrateForeignMomentPrompts === 'function') migrateForeignMomentPrompts(); } catch (e) { console.error('[备份] 动态提示迁移失败:', e); }
    // 世界书结构归一化：导入的游离条目自动整理成一本一本的世界书（条目只能在世界书内部）
    try { if (typeof migrateWorldBookCategories === 'function') await migrateWorldBookCategories(); } catch (e) { console.error('[备份] 世界书结构归一化失败:', e); }
    await saveData();
    // LSDB（IPA/降级）模式：立即冲刷并检查是否真的写进去了（localStorage 5MB 配额会静默失败！）
    if (dexieDB && typeof dexieDB.flush === 'function') dexieDB.flush();
    const quotaBroke = dexieDB && dexieDB.name === 'LSDB(localStorage)' && typeof dexieDB._writeFailed === 'function' && dexieDB._writeFailed();
    return { quotaBroke, importReport };
}

// 选择性导入弹窗：自动检测 + 勾选 + 合并（供存储页 / 教程页两处导入入口共用）
function openImportPickerModal(rawData) {
    return new Promise((resolve) => {
        const mods = normalizeBackupToMods(rawData);
        const items = detectImportItems(mods);
        const anyDetected = items.some(i => i.detected);
        const overlay = document.createElement('div');
        overlay.id = 'imp-picker-overlay';
        overlay.className = 'modal-overlay visible';
        overlay.style.cssText = 'position:fixed;inset:0;background:#f4f4f4;z-index:10001;display:flex;align-items:center;justify-content:center;';
        overlay.innerHTML = `
        <style>
            #imp-picker-overlay .ios-checkbox { --checkbox-size: 20px; --checkbox-color: #111; --checkbox-bg: #e5e5e5; --checkbox-border: #111; margin: 0; filter: grayscale(1); }
            #imp-picker-overlay .ios-checkbox.blue { --checkbox-color: #111; --checkbox-bg: #e5e5e5; --checkbox-border: #111; }
            #imp-picker-overlay .imp-picker-btn {
                flex: 1 1 0; width: auto; min-width: 0; margin: 0 !important;
                padding: 10px; border-radius: 12px; box-sizing: border-box;
                font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 400; line-height: 1.2;
                display: flex; align-items: center; justify-content: center;
                cursor: pointer; box-shadow: none !important; transition: none !important;
                -webkit-appearance: none; appearance: none;
            }
            #imp-picker-overlay #imp-picker-cancel { background: #f2f2f2 !important; color: #111 !important; border: 1px solid #d4d4d4 !important; }
            #imp-picker-overlay #imp-picker-cancel:hover,
            #imp-picker-overlay #imp-picker-cancel:active { background: #e9e9e9 !important; color: #111 !important; border-color: #c8c8c8 !important; box-shadow: none !important; }
            #imp-picker-overlay #imp-picker-confirm { background: #111 !important; color: #fff !important; border: 1px solid #111 !important; }
            #imp-picker-overlay #imp-picker-confirm:hover,
            #imp-picker-overlay #imp-picker-confirm:active { background: #222 !important; color: #fff !important; border-color: #222 !important; box-shadow: none !important; }
        </style>
        <div class="modal-window" style="width:380px;max-width:92%;max-height:84vh;display:flex;flex-direction:column;background:#fff;color:#111;padding:22px 20px 18px;border-radius:18px;border:1px solid #e6e6e6;box-shadow:0 12px 32px rgba(0,0,0,0.14);box-sizing:border-box;">
            <h3 style="margin:0 0 16px 0;font-size:calc(18px * var(--app-font-scale, 1));font-weight:500;color:#111;text-align:center;letter-spacing:0.02em;">选择要导入的内容</h3>
            <div id="imp-picker-list" style="flex:1;min-height:0;overflow:auto;">
                ${items.map(it => `
                <label style="display:flex;align-items:center;gap:10px;padding:11px 12px;border-radius:12px;background:#fff;border:1px solid #e8e8e8;margin-bottom:8px;${it.detected ? 'cursor:pointer;' : 'opacity:0.38;cursor:default;'}">
                    <input type="checkbox" data-imp-key="${it.key}" ${it.detected ? 'checked' : 'disabled'} style="width:17px;height:17px;flex:none;accent-color:#111;">
                    <span class="imp-emoji-icon" style="font-size:calc(18px * var(--app-font-scale, 1));flex:none;filter:grayscale(1);opacity:0.72;">${it.icon}</span>
                    <span class="imp-name" style="flex:1;font-size:calc(14px * var(--app-font-scale, 1));font-weight:400;color:#111;">${it.name}</span>
                    <span class="imp-count" style="font-size:calc(12px * var(--app-font-scale, 1));font-weight:400;color:#888;flex:none;">${it.detected ? (it.count + ' ' + it.unit) : '备份中没有'}</span>
                </label>`).join('')}
            </div>
            <div style="display:flex;align-items:stretch;gap:10px;margin-top:16px;">
                <button type="button" id="imp-picker-cancel" class="imp-picker-btn">取消</button>
                <button type="button" id="imp-picker-confirm" class="imp-picker-btn" style="${anyDetected ? '' : 'opacity:0.35;pointer-events:none;'}">开始导入</button>
            </div>
        </div>`;
        document.body.appendChild(overlay);
        const close = () => overlay.remove();
        overlay.addEventListener('click', e => { if (e.target === overlay) { close(); resolve(false); } });
        overlay.querySelector('#imp-picker-cancel').addEventListener('click', () => { close(); resolve(false); });
        overlay.querySelector('#imp-picker-confirm').addEventListener('click', async () => {
            const sel = {};
            let any = false;
            overlay.querySelectorAll('[data-imp-key]').forEach(cb => { sel[cb.dataset.impKey] = cb.checked; if (cb.checked) any = true; });
            if (!any) { showToast('请至少勾选一项要导入的内容'); return; }
            const btn = overlay.querySelector('#imp-picker-confirm');
            btn.textContent = '导入中...';
            btn.style.pointerEvents = 'none';
            try {
                const res = await executeImportMerge(mods, sel);
                close();
                // 关掉所有可能卡住的弹层，避免刷新失败时全屏被盖住点不了任何东西
                document.querySelectorAll('.modal-overlay.visible, .modal-overlay.active').forEach(m => { m.classList.remove('visible', 'active'); });
                if (res.quotaBroke) {
                    alert('⚠️ 存储空间不足，导入的数据没有保存成功！\n\n这份备份太大（解压后约 35MB），而当前存储方式（localStorage）上限只有约 5MB。\n\n解决办法：\n1. 先在「数据管理」清理图片缓存等大文件，或删掉一些旧角色/聊天\n2. 或用电脑浏览器打开本应用再导入（IndexedDB 容量充足）\n3. 本次回到导入前的状态');
                    resolve(false);
                    return;
                }
                const cnt = window.__importCounts || {};
                const failMsg = res.importReport.fail.length ? ('，失败：' + res.importReport.fail.join('；')) : '';
                showToast('导入成功：' + (cnt.charsAdded ? '新角色 ' + cnt.charsAdded : '') + (cnt.charsUpdated ? ' 更新' + cnt.charsUpdated : '') + (cnt.groupsAdded ? ' 新群 ' + cnt.groupsAdded : '') + (cnt.wbAdded !== undefined ? ' 世界书新增 ' + cnt.wbAdded + ' 条' : '') + failMsg, 4000);
                resolve(true);
                setTimeout(() => { window.location.reload(); }, 1500);
            } catch (err) {
                console.error('[备份] 合并导入失败:', err);
                close();
                showToast('导入失败：' + (err && err.message ? err.message : '未知错误'), 4000);
                resolve(false);
            }
        });
    });
}
window.mieOpenImportPicker = openImportPickerModal;

async function handleImport(event) {
    const input = event.target;
    if (!input.files || input.files.length === 0) return;

    const file = input.files[0];
    const importLabel = document.getElementById('storage-import-label');
    const importText = document.getElementById('storage-import-text');
    if (importLabel) importLabel.classList.add('disabled');
    if (importText) importText.textContent = '处理中...';

    try {
        const jsonString = await readBackupFile(file);

        let importedData;
        try {
            importedData = JSON.parse(jsonString);
        } catch (parseErr) {
            console.error('[备份] JSON 解析失败', parseErr, jsonString.slice(0, 120));
            throw new Error('备份内容不是有效的 JSON，文件可能没下载完整');
        }

        // 自动检测 + 弹窗勾选 + 智能合并（内部完成落盘/配额校验/刷新）
        await openImportPickerModal(importedData);
        input.value = '';

    } catch (error) {
        console.error('导入出错:', error);
        showToast('导入失败：' + (error && error.message ? error.message : '文件格式不正确'), 4000);
        if (importLabel) importLabel.classList.remove('disabled');
        if (importText) importText.textContent = '导入备份';
        input.value = '';
    }
}

// --- 单独备份：世界书 / 主屏幕美化 ---
// 压缩并下载（与整体备份同一套 gzip + 降级逻辑）
async function downloadSoloBackup(jsonString, fileName) {
    const dataBlob = new Blob([jsonString]);
    try {
        const compressionStream = new CompressionStream('gzip');
        const compressedStream = dataBlob.stream().pipeThrough(compressionStream);
        const compressedBlob = await new Response(compressedStream, { headers: { 'Content-Type': 'application/octet-stream' } }).blob();

        let nativeSaved = false;
        if (window.OctoNative && typeof window.OctoNative.saveBackup === 'function') {
            nativeSaved = await window.OctoNative.saveBackup(fileName, compressedBlob);
        }
        if (!nativeSaved) {
            const url = URL.createObjectURL(compressedBlob);
            const a = document.createElement('a');
            a.setAttribute('href', url);
            a.setAttribute('download', fileName);
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } else {
            showToast('导出成功，在分享面板里选「存储到文件」即可存到手机');
        }
    } catch (e) {
        console.warn('[单独备份] 压缩失败，降级为未压缩 JSON:', e);
        const jsonName = fileName.replace(/\.ee$/, '.json');
        const url = URL.createObjectURL(dataBlob);
        const a = document.createElement('a');
        a.setAttribute('href', url);
        a.setAttribute('download', jsonName);
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('导出成功 (未压缩)');
    }
}

// 单独备份导出：给每个条目补齐全部设置字段的默认值（原值优先），保证备份里“所有条目设置”都明确带上
function wbSoloExportNormalize(item) {
    if (!item || item.type === 'folder') return item;
    const defaults = {
        category: '', keys: '', keysSecondary: '', selectiveLogic: 0, constant: false,
        useProbability: false, probability: 100, priority: 'medium', position: 0, depth: 4, role: 0,
        order: 100, scanDepth: '', caseSensitive: false, matchWholeWords: true,
        group: '', groupWeight: 100, groupOverride: false, sticky: 0, cooldown: 0, delay: 0,
        excludeRecursion: false, preventRecursion: false, delayUntilRecursion: false,
        disable: false, wbType: (item.entryType === 'jailbreak' ? 'jailbreak' : 'normal'),
        entryType: (item.wbType === 'jailbreak' || item.entryType === 'jailbreak') ? 'jailbreak' : 'normal',
        channel: 'all', chatScope: 'all', onlyOwners: [],
        updatedAt: (typeof item.updatedAt === 'number' ? item.updatedAt : 0),
        _wbV2: true, _wbV3: true
    };
    const out = Object.assign({}, item);
    Object.keys(defaults).forEach(k => {
        if (out[k] === undefined || out[k] === null) out[k] = defaults[k];
    });
    if (!Array.isArray(out.onlyOwners)) out.onlyOwners = [];
    return out;
}

async function handleWorldBookExport() {
    if (typeof window.mieEnsureTablesLoaded === 'function') {
        try { await window.mieEnsureTablesLoaded(['worldBooks']); } catch (e) { }
    }
    const btn = document.getElementById('wb-solo-export-btn');
    btn.disabled = true;
    try {
        const payload = {
            type: 'worldbook-backup',
            version: appVersion,
            timestamp: new Date().toISOString(),
            worldBooks: (db.worldBooks || []).map(item => wbSoloExportNormalize(item)),
            wbCategories: db.wbCategories || []
        };
        await downloadSoloBackup(JSON.stringify(payload), `WorldBook_Backup_${new Date().toISOString().slice(0,10)}.ee`);
        showToast(`世界书导出成功（${(db.worldBooks || []).length} 个条目/文件夹）`);
    } catch (e) {
        console.error('[世界书导出] 失败:', e);
        showToast('世界书导出失败，请重试');
    } finally {
        btn.disabled = false;
    }
}

async function handleWorldBookImport(event) {
    if (typeof window.mieEnsureTablesLoaded === 'function') {
        try { await window.mieEnsureTablesLoaded(['worldBooks']); } catch (e) { }
    }
    const input = event.target;
    if (!input.files || input.files.length === 0) return;
    const btn = document.getElementById('wb-solo-import-btn');
    btn.disabled = true;
    try {
        const jsonString = await readBackupFile(input.files[0]);
        const data = JSON.parse(jsonString);
        // 兼容整体备份里抠出来的 modules.worldBooks 和单独备份格式
        const list = Array.isArray(data) ? data
            : Array.isArray(data.worldBooks) ? data.worldBooks
            : (data.modules && Array.isArray(data.modules.worldBooks)) ? data.modules.worldBooks
            : null;
        if (!list) throw new Error('文件里没有世界书数据');

        // “全部覆盖”开关：清空世界书 App 里现有的全部世界书和条目，替换成备份里的内容
        const overwriteToggle = document.getElementById('wb-solo-overwrite-toggle');
        const overwriteAll = !!(overwriteToggle && overwriteToggle.checked);
        if (overwriteAll) {
            const okOverwrite = (typeof window.confirm === 'function')
                ? window.confirm('确定要全部覆盖世界书吗？\n\n现在世界书 App 里的所有世界书、文件夹和条目都会被清空，然后替换成你上传的备份内容。')
                : true;
            if (!okOverwrite) {
                btn.disabled = false;
                input.value = '';
                return;
            }
            const cleanList = list.filter(wb => wb && wb.id);
            // 覆盖前先把底层 worldBooks 表清空：saveData 的整表写入只做 bulkPut（按 id 覆盖/新增），
            // 不会删除新列表里没有的旧记录；不清的话刷新后旧世界书会从 IndexedDB / LSDB 里“复活”
            try {
                if (typeof dexieDB !== 'undefined' && dexieDB && dexieDB.worldBooks && typeof dexieDB.worldBooks.clear === 'function') {
                    await dexieDB.worldBooks.clear();
                }
            } catch (e) { console.warn('[世界书导入] 清空旧世界书表失败:', e); }
            db.worldBooks = JSON.parse(JSON.stringify(cleanList));
            // 新备份带分类就一起整包替换；老备份没有分类时保留本机分类，避免把分类弄没
            const importedCats = Array.isArray(data.wbCategories) ? data.wbCategories
                : (data.modules && Array.isArray(data.modules.wbCategories)) ? data.modules.wbCategories
                : null;
            if (importedCats) db.wbCategories = JSON.parse(JSON.stringify(importedCats));
            if (typeof migrateWorldBookCategories === 'function') {
                try { await migrateWorldBookCategories(); } catch (e) { console.error('[世界书导入] 结构归一化失败:', e); }
            }
            // 清理角色/群组里指向已不存在条目的旧绑定；全局世界书（global 文件夹）里启用的条目
            // 按设计应自动绑定到所有角色和群组（覆盖导入换掉了旧条目 id），这里重新绑定一次
            try {
                const liveIds = new Set(db.worldBooks.map(item => item && item.id));
                const pruneOwner = (owner) => {
                    if (!owner || !Array.isArray(owner.worldBookIds)) return;
                    const next = owner.worldBookIds.filter(id => liveIds.has(id));
                    if (next.length !== owner.worldBookIds.length) owner.worldBookIds = next;
                };
                if (Array.isArray(db.characters)) db.characters.forEach(pruneOwner);
                if (Array.isArray(db.groups)) db.groups.forEach(pruneOwner);
                if (typeof bindGlobalFolderToAll === 'function') {
                    for (const folder of db.worldBooks) {
                        if (folder && folder.type === 'folder' && folder.global === true) {
                            await bindGlobalFolderToAll(folder.id);
                        }
                    }
                }
            } catch (e) { console.error('[世界书导入] 重建角色/群组世界书绑定失败:', e); }
            await saveData();
            showToast(`世界书已全部覆盖：共 ${db.worldBooks.length} 个世界书/条目`);
            setTimeout(() => { window.location.reload(); }, 1600);
            return;
        }

        if (!Array.isArray(db.worldBooks)) db.worldBooks = [];
        let added = 0, skipped = 0, renamed = 0, overwritten = 0;

        // 同名覆盖：备份里的书与本地同名书视为同一本（更新语义）
        // 1. 备份顶层书（folder，父级不在备份书集合中）与本地同名书匹配
        // 2. 命中 → 沿用本地书 id（书本身保留、属性用备份的刷新），删除旧子项，
        //    收录备份子项；同名条目沿用旧 id，角色/群组绑定不失效
        // 3. 无同名 → 照常新增；id 撞车 → 跳过
        const importFolders = new Set(list.filter(b => b && b.type === 'folder').map(b => b.id));
        const isRootBook = b => b && b.type === 'folder'
            && (!b.parentId || !importFolders.has(b.parentId));

        const replacedBooks = [];   // { bookImport, existing, idMap: Map(备份项id -> 落库id) }
        list.filter(isRootBook).forEach(bookImport => {
            const existing = db.worldBooks.find(b => b.type === 'folder' && b.name === bookImport.name);
            if (!existing) return;
            const idMap = new Map([[bookImport.id, existing.id]]);
            const collectChildren = pid => {
                list.filter(x => x && x.parentId === pid).forEach(c => {
                    idMap.set(c.id, c.id); // 占位，同名条目稍后改写为旧 id
                    if (c.type === 'folder') collectChildren(c.id);
                });
            };
            collectChildren(bookImport.id);
            replacedBooks.push({ bookImport, existing, idMap });
        });

        // 同名条目沿用旧 id：绑定到旧条目的角色/群组不失效
        replacedBooks.forEach(rb => {
            const oldByName = {};
            db.worldBooks.forEach(b => {
                if (b.type !== 'folder' && b.parentId === rb.existing.id) oldByName[b.name] = b.id;
            });
            list.forEach(x => {
                if (!x || x.type === 'folder') return;
                if (rb.idMap.has(x.id) && oldByName[x.name]) rb.idMap.set(x.id, oldByName[x.name]);
            });
        });

        // 删除被覆盖书的旧子项（书本身保留）；同时用备份的书级属性刷新本地书
        replacedBooks.forEach(rb => {
            const doomed = new Set();
            let grew = true;
            while (grew) {
                grew = false;
                db.worldBooks.forEach(b => {
                    if (b.parentId && (b.parentId === rb.existing.id || doomed.has(b.parentId)) && !doomed.has(b.id)) {
                        doomed.add(b.id); grew = true;
                    }
                });
            }
            db.worldBooks = db.worldBooks.filter(b => !doomed.has(b.id));
            overwritten += doomed.size;
            Object.keys(rb.bookImport).forEach(k => { if (k !== 'id') rb.existing[k] = rb.bookImport[k]; });
        });

        // id 分配：落库前保证全局唯一（沿用旧 id 时旧项已删、自然可用）
        const usedIds = new Set(db.worldBooks.map(b => b.id));
        const allocateId = baseId => {
            if (!usedIds.has(baseId)) { usedIds.add(baseId); return baseId; }
            let n = 1;
            while (usedIds.has(baseId + '_i' + n)) n++;
            const id = baseId + '_i' + n;
            usedIds.add(id);
            return id;
        };

        // 逐项入库
        list.forEach(wb => {
            if (!wb || !wb.id) return;
            const rb = replacedBooks.find(r => r.idMap.has(wb.id));
            if (rb && rb.bookImport.id === wb.id) { overwritten++; return; } // 书本身已沿用
            if (rb) {
                // 覆盖书内的子项：id 按映射落库，parentId 重指到落库后的父 id
                const clone = JSON.parse(JSON.stringify(wb));
                clone.id = allocateId(rb.idMap.get(wb.id));
                const mappedParent = rb.idMap.get(clone.parentId);
                if (mappedParent !== undefined) clone.parentId = mappedParent;
                db.worldBooks.push(clone);
                added++;
                return;
            }
            // 非覆盖路径：id 已存在 → 跳过，绝不动原有数据
            if (usedIds.has(wb.id)) { skipped++; return; }
            const clone = JSON.parse(JSON.stringify(wb));
            // 同名不同条目 → 加后缀避免混淆
            if (db.worldBooks.some(b => b.name === clone.name && b.parentId === clone.parentId)) {
                clone.name = clone.name + '（导入）';
                renamed++;
            }
            clone.id = allocateId(clone.id);
            db.worldBooks.push(clone);
            added++;
        });

        // 归一化：导入的游离条目自动整理成世界书（条目只能在世界书内部）
        if (typeof migrateWorldBookCategories === 'function') {
            try { await migrateWorldBookCategories(); } catch (e) { console.error('[世界书导入] 结构归一化失败:', e); }
        }
        await saveData();
        showToast(`世界书导入完成：新增 ${added} 个${overwritten ? `，同名覆盖更新 ${overwritten} 个` : ''}${skipped ? `，跳过已存在 ${skipped} 个` : ''}${renamed ? `，重命名 ${renamed} 个` : ''}`);
        setTimeout(() => { window.location.reload(); }, 1600);
    } catch (e) {
        console.error('[世界书导入] 失败:', e);
        showToast('导入失败：' + (e && e.message ? e.message : '文件格式不正确'));
        btn.disabled = false;
        input.value = '';
    }
}

async function handleHomeStyleExport() {
    const btn = document.getElementById('homestyle-solo-export-btn');
    btn.disabled = true;
    try {
        const payload = {
            type: 'homestyle-backup',
            version: appVersion,
            timestamp: new Date().toISOString(),
            wallpaper: db.wallpaper || '',
            customIcons: db.customIcons || {}
        };
        await downloadSoloBackup(JSON.stringify(payload), `HomeStyle_Backup_${new Date().toISOString().slice(0,10)}.ee`);
        showToast('主屏幕美化导出成功');
    } catch (e) {
        console.error('[主屏幕美化导出] 失败:', e);
        showToast('导出失败，请重试');
    } finally {
        btn.disabled = false;
    }
}

async function handleHomeStyleImport(event) {
    const input = event.target;
    if (!input.files || input.files.length === 0) return;
    const btn = document.getElementById('homestyle-solo-import-btn');
    btn.disabled = true;
    try {
        const jsonString = await readBackupFile(input.files[0]);
        const data = JSON.parse(jsonString);
        const mods = data.modules || data;
        if (mods.wallpaper === undefined && !mods.customIcons && !data.wallpaper && !data.customIcons) {
            throw new Error('文件里没有主屏幕美化数据');
        }
        const wallpaper = data.wallpaper !== undefined ? data.wallpaper : mods.wallpaper;
        const icons = data.customIcons || mods.customIcons;

        let iconCount = 0;
        if (wallpaper !== undefined) db.wallpaper = wallpaper;
        if (icons && typeof icons === 'object') {
            if (!db.customIcons) db.customIcons = {};
            // 只覆盖备份里包含的图标，原有其他图标保留
            Object.keys(icons).forEach(k => { db.customIcons[k] = icons[k]; });
            iconCount = Object.keys(icons).length;
        }

        await saveData();
        showToast(`主屏幕美化导入成功（壁纸${wallpaper !== undefined ? '已替换' : '无变化'}，${iconCount} 个图标已更新）`);
        setTimeout(() => { window.location.reload(); }, 1600);
    } catch (e) {
        console.error('[主屏幕美化导入] 失败:', e);
        showToast('导入失败：' + (e && e.message ? e.message : '文件格式不正确'));
        btn.disabled = false;
        input.value = '';
    }
}

// --- 持久化存储逻辑 ---
async function checkAndRequestPersistence() {
    if (navigator.storage && navigator.storage.persist) {
        const isPersisted = await navigator.storage.persisted();
        if (isPersisted) {
            console.log("Storage is already persisted.");
            return;
        }

        const hasPrompted = localStorage.getItem('storage_persist_prompted');
        if (hasPrompted) return;

        showPersistencePrompt();
    }
}

function showPersistencePrompt() {
    if (document.getElementById('persistence-modal')) return;

    const modal = document.createElement('div');
    modal.id = 'persistence-modal';
    modal.className = 'modal-overlay visible';
    modal.style.zIndex = '10000';
    modal.innerHTML = `
        <div class="modal-window" style="max-width: 320px;">
            <h3 style="margin-bottom: 10px;">🛡️ 防止数据丢失</h3>
            <p style="color: #666; line-height: 1.6; margin-bottom: 20px; font-size: calc(14px * var(--app-font-scale, 1));">
                为了避免聊天记录被浏览器自动清理，建议开启<strong>持久化存储</strong>保护。<br>
            </p>
            <div style="display: flex; gap: 10px;">
                <button id="persist-allow-btn" class="btn btn-primary" style="flex: 1;">开启保护</button>
                <button id="persist-later-btn" class="btn btn-neutral" style="flex: 1;">稍后</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('persist-allow-btn').onclick = async () => {
        const persisted = await navigator.storage.persist();
        if (persisted) {
            showToast("已成功开启持久化存储！");
        } else {
            showToast("开启失败，可能是浏览器策略限制。");
        }
        localStorage.setItem('storage_persist_prompted', 'true');
        modal.remove();
    };

    document.getElementById('persist-later-btn').onclick = () => {
        localStorage.setItem('storage_persist_prompted', 'true');
        modal.remove();
    };

    // 点击遮罩关闭时也视为“稍后”，避免下次启动再次弹出挡住点击
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            localStorage.setItem('storage_persist_prompted', 'true');
            modal.remove();
        }
    });
}

// --- 清理缓存（分类扫描 + 清理） ---
// 三类：
//   safe  → 放心清，不影响任何数据（旧版阅读残留表 / 语音合成缓存 / 天气缓存 / 头像框与背景的孤立素材）
//   media → 图片类，清掉会删原图或换成「[图片已清理]」文字
//   heavy → 大件用户数据（翻唱成品 / 通话录音 / 收藏库泡泡），平时别清，很缺空间再选
const LEGACY_READER_TABLES = ['cove_chapter_cache', 'cove_analysis_cache', 'reader_books', 'reader_chapters', 'reader_comments'];
const WEATHER_CACHE_KEYS = ['mieWeatherReal', 'mieWeatherGeo'];
// 永远在用、不能当孤立素材删的媒体 id
const ALWAYS_USED_MEDIA_KEYS = ['mie_menu_bg_video_v1', 'mie_chat_list_night_media'];

const CLEAN_GROUPS = [
    { id: 'safe', title: '放心清 · 不影响数据', hint: '清掉后功能照常，用到时会自动重新生成', tagClass: 'safe' },
    { id: 'media', title: '清理图片 · 会删原图', hint: '清掉后图片会从记录里消失，聊天里替换成「[图片已清理]」', tagClass: 'warn' },
    { id: 'heavy', title: '大件数据 · 清掉功能会残缺', hint: '属于你保存下来的内容，平时不建议清，很缺空间再选', tagClass: 'danger' }
];

function _isBase64ImageStr(str) {
    if (typeof str !== 'string') return false;
    if (str.startsWith('data:image/')) return true;
    if (str.length > 1000 && !str.startsWith('http') && !str.includes(' ')) return true;
    return false;
}

function _hasDexieTable(name) {
    try {
        return !!(dexieDB && Array.isArray(dexieDB.tables) && dexieDB.tables.some(t => t && t.name === name));
    } catch (e) { return false; }
}

// 兼容 IndexedDB(Dexie) 与 localStorage 降级库(LSDB) 取表
function _storageDexieTable(name) {
    try {
        if (!dexieDB) return null;
        if (dexieDB[name]) return dexieDB[name];
        if (typeof dexieDB.table === 'function') return dexieDB.table(name);
    } catch (e) { }
    return null;
}

// 逐行读表（Dexie 走游标，不把整张图片表一次塞进内存；LSDB 本来就在内存里，退回 toArray）
async function _forEachCleanTableRow(name, fn) {
    const table = _storageDexieTable(name);
    if (!table) return;
    if (typeof table.toCollection === 'function') {
        await table.toCollection().each(fn);
    } else {
        const rows = await table.toArray();
        rows.forEach(fn);
    }
}

async function _countBase64ImagesInTable(name) {
    let bytes = 0, count = 0;
    try {
        await _forEachCleanTableRow(name, it => {
            if (it && _isBase64ImageStr(it.image)) { bytes += it.image.length; count++; }
        });
    } catch (e) { console.warn('scan generated images failed:', name, e); }
    return { bytes, count };
}

async function _collectBase64RowIds(name) {
    const ids = [];
    await _forEachCleanTableRow(name, it => {
        if (it && it.id !== undefined && _isBase64ImageStr(it.image)) ids.push(it.id);
    });
    return ids;
}

async function _deleteRowIdsInChunks(name, ids) {
    if (!ids || !ids.length) return;
    const table = _storageDexieTable(name);
    if (!table) return;
    const CHUNK = 120;
    for (let i = 0; i < ids.length; i += CHUNK) {
        await table.bulkDelete(ids.slice(i, i + CHUNK));
        if (i + CHUNK < ids.length) await new Promise(r => setTimeout(r, 0));
    }
}

// 找出 uwu_frame_media 里没有任何地方再引用的孤立素材 id
async function _findOrphanMedia(keys) {
    if (!Array.isArray(keys) || !keys.length) return [];
    const ref = new Set(ALWAYS_USED_MEDIA_KEYS);
    try {
        const presets = JSON.parse(localStorage.getItem('mie_menu_bg_presets') || '[]');
        if (Array.isArray(presets)) presets.forEach(p => { if (p && p.id) ref.add('mie_menu_bg_preset_' + p.id); });
    } catch (e) { }
    let hay = '';
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k) continue;
            hay += k + '\u0001' + (localStorage.getItem(k) || '') + '\u0001';
        }
    } catch (e) { }
    try { hay += JSON.stringify(db || {}); } catch (e) { }
    try {
        if (dexieDB && _hasDexieTable('globalSettings')) {
            const gs = await dexieDB.table('globalSettings').toArray();
            hay += JSON.stringify(gs || []);
        }
    } catch (e) { }
    const out = [];
    for (const k of keys) {
        const key = String(k);
        if (!key || ref.has(key)) continue;
        if (hay.indexOf(key) >= 0) continue;
        out.push(k);
    }
    return out;
}

async function computeCleanSnapshot() {
    const items = [];
    const idbNames = await _listIdbNames();
    const idbHas = (n) => !!(idbNames && idbNames.has(n));

    // ① 旧版阅读 / AI 分析残留表（db.js 里还留着 schema，但已没有任何功能在用）
    {
        let count = 0, bytes = 0;
        for (const name of LEGACY_READER_TABLES) {
            if (!_hasDexieTable(name)) continue;
            try {
                const rows = await dexieDB.table(name).toArray();
                count += rows.length;
                rows.forEach(r => { bytes += _valueBytes(r, 0); });
            } catch (e) { }
        }
        items.push({ id: 'legacy-reader', group: 'safe', name: '旧版阅读残留', desc: '已停用功能的旧数据表，清掉无影响', size: bytes, count });
    }

    // ② 语音合成缓存（uwu_tts_db / audio；自定义音效库 sfx 不动）
    {
        let count = 0, bytes = 0;
        if (idbHas('uwu_tts_db')) {
            const m = await _measureIdbStores('uwu_tts_db');
            const st = m.stores && m.stores.audio;
            if (st) { count = st.count; bytes = st.bytes; }
        }
        items.push({ id: 'tts-cache', group: 'safe', name: '语音合成缓存', desc: '角色语音的临时音频，再播会重新合成', size: bytes, count });
    }

    // ③ 天气缓存（只缓存天气和城市坐标）
    {
        let count = 0, bytes = 0;
        try {
            WEATHER_CACHE_KEYS.forEach(k => {
                const v = localStorage.getItem(k);
                if (v !== null) { count++; bytes += (k.length + v.length) * 2; }
            });
        } catch (e) { }
        items.push({ id: 'weather-cache', group: 'safe', name: '天气缓存', desc: '实时天气和城市坐标的临时缓存', size: bytes, count });
    }

    // ④ 孤立素材（uwu_frame_media 里已经没有地方引用的 blob）
    {
        let count = 0, bytes = 0;
        try {
            if (window.FrameMediaStore && FrameMediaStore.allKeys) {
                const keys = await FrameMediaStore.allKeys();
                const orphans = await _findOrphanMedia(keys);
                count = orphans.length;
                for (const id of orphans) {
                    try {
                        const blob = await FrameMediaStore.getBlob(id);
                        if (blob && blob.size) bytes += blob.size;
                    } catch (e) { }
                }
            }
        } catch (e) { }
        items.push({ id: 'orphan-media', group: 'safe', name: '头像框/背景孤立素材', desc: '换掉后残留的旧图片，没任何地方在用', size: bytes, count });
    }

    // ⑤ 图片类（和旧版口径一致）
    let genBytes = 0, genCount = 0, chatBytes = 0, chatCount = 0, galleryBytes = 0, galleryCount = 0, stickerBytes = 0, stickerCount = 0;
    try {
        if (dexieDB) {
            for (const name of ['workshopHistory', 'characterPhotos', 'povSnaps']) {
                const r = await _countBase64ImagesInTable(name);
                genBytes += r.bytes;
                genCount += r.count;
            }
        }
    } catch (e) { console.error('scan generated images failed:', e); }

    const scanHistory = (history) => {
        if (!history) return;
        history.forEach(msg => {
            if (msg && msg.content) {
                if (_isBase64ImageStr(msg.content)) { chatBytes += msg.content.length; chatCount++; }
                else {
                    const imgRegex = /!\[.*?\]\((data:image\/[^)]+)\)/g;
                    let match;
                    while ((match = imgRegex.exec(msg.content)) !== null) { chatBytes += match[1].length; chatCount++; }
                    const htmlImgRegex = /<img[^>]+src=["'](data:image\/[^"']+)["']/g;
                    while ((match = htmlImgRegex.exec(msg.content)) !== null) { chatBytes += match[1].length; chatCount++; }
                }
            }
            if (msg && msg.parts) {
                msg.parts.forEach(part => {
                    if (part && part.type === 'image' && _isBase64ImageStr(part.data)) { chatBytes += part.data.length; chatCount++; }
                });
            }
        });
    };
    (db.characters || []).forEach(c => scanHistory(c.history));
    (db.groups || []).forEach(g => scanHistory(g.history));

    (db.characters || []).forEach(char => {
        if (char.gallery) char.gallery.forEach(item => {
            if (item && _isBase64ImageStr(item.url)) { galleryBytes += item.url.length; galleryCount++; }
        });
    });

    (db.myStickers || []).forEach(sticker => {
        if (sticker && _isBase64ImageStr(sticker.url)) { stickerBytes += sticker.url.length; stickerCount++; }
    });

    items.push({ id: 'generated', group: 'media', name: '生图记录', desc: '工坊 · 角色相册 · 视角快照里的生成图', size: genBytes, count: genCount, tag: '删图' });
    items.push({ id: 'chat', group: 'media', name: '聊天记录图片', desc: '聊天里发过的图片，清掉变「[图片已清理]」', size: chatBytes, count: chatCount, tag: '删图' });
    items.push({ id: 'gallery', group: 'media', name: '角色相册', desc: '角色相册里保存的图片会被移除', size: galleryBytes, count: galleryCount, tag: '删图' });
    items.push({ id: 'stickers', group: 'media', name: '表情包', desc: '自定义表情包里的图片会被移除', size: stickerBytes, count: stickerCount, tag: '删图' });

    // ⑥ 大件用户数据
    {
        let count = 0, bytes = 0;
        if (idbHas('uwu_songs_db')) {
            const m = await _measureIdbStores('uwu_songs_db');
            const st = m.stores && m.stores.songs;
            if (st) { count = st.count; bytes = st.bytes; }
        }
        items.push({ id: 'songs', group: 'heavy', name: '翻唱成品', desc: '海绵翻唱存的成品音频，清掉后聊天里的音乐卡片就播不了', size: bytes, count, tag: '会失效' });
    }
    {
        let count = 0, bytes = 0;
        if (idbHas('uwu_call_db')) {
            const m = await _measureIdbStores('uwu_call_db');
            count = Object.keys(m.stores || {}).reduce((s, k) => s + (m.stores[k].count || 0), 0);
            bytes = m.total;
        }
        items.push({ id: 'call-audio', group: 'heavy', name: '通话录音', desc: '语音通话保存下来的录音，清掉后不可恢复', size: bytes, count, tag: '不可恢复' });
    }
    {
        let count = 0, bytes = 0;
        if (_hasDexieTable('keepsakes')) {
            try {
                const rows = await dexieDB.table('keepsakes').toArray();
                count = rows.length;
                rows.forEach(r => { bytes += _valueBytes(r, 0); });
            } catch (e) { }
        }
        items.push({ id: 'keepsakes', group: 'heavy', name: '收藏库泡泡', desc: '收藏起来的小物件/回忆，清掉后不可恢复', size: bytes, count, tag: '不可恢复' });
    }

    return items;
}

async function _idbClearStore(name, store) {
    let conn;
    try { conn = await _openRawIdb(name); } catch (e) { return false; }
    try {
        if (!conn.objectStoreNames || !conn.objectStoreNames.contains(store)) return false;
        return await new Promise((resolve) => {
            try {
                const tx = conn.transaction(store, 'readwrite');
                tx.objectStore(store).clear();
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
                tx.onabort = () => resolve(false);
            } catch (e) { resolve(false); }
        });
    } finally { try { conn.close(); } catch (e) { } }
}

async function _idbClearAllStores(name) {
    let conn;
    try { conn = await _openRawIdb(name); } catch (e) { return false; }
    try {
        const names = Array.from(conn.objectStoreNames || []);
        if (!names.length) return false;
        return await new Promise((resolve) => {
            try {
                const tx = conn.transaction(names, 'readwrite');
                names.forEach(sn => tx.objectStore(sn).clear());
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
                tx.onabort = () => resolve(false);
            } catch (e) { resolve(false); }
        });
    } finally { try { conn.close(); } catch (e) { } }
}

function setupCleanImageCache() {
    const openBtnExists = () => document.getElementById('open-clean-cache-btn');
    const modal = document.getElementById('clean-image-cache-modal');
    const form = document.getElementById('clean-cache-body');
    const loadingDiv = document.getElementById('clean-cache-loading');
    if (!modal || !form || !loadingDiv) return;
    if (modal._cleanBound) return;
    modal._cleanBound = true;

    let cleaning = false;
    let currentItems = [];

    function updateSelectedTip() {
        const tip = document.getElementById('clean-selected-tip');
        if (!tip) return;
        const checked = Array.from(form.querySelectorAll('.clean-cb')).filter(cb => cb.checked);
        const map = {};
        currentItems.forEach(it => { map[it.id] = it; });
        let bytes = 0, hasHeavy = false;
        checked.forEach(cb => {
            const it = map[cb.value];
            if (!it) return;
            bytes += it.size || 0;
            if (it.group === 'heavy') hasHeavy = true;
        });
        if (!checked.length) {
            tip.textContent = '还没勾选要清理的项目';
            tip.classList.remove('warn');
        } else {
            tip.textContent = `已选 ${checked.length} 项 · 约 ${formatBytes(bytes)}${hasHeavy ? ' · 含会影响功能的项目' : ''}`;
            tip.classList.toggle('warn', hasHeavy);
        }
    }

    function renderForm(items) {
        const map = {};
        items.forEach(it => { map[it.id] = it; });
        let html = '';
        CLEAN_GROUPS.forEach(g => {
            const list = items.filter(it => it.group === g.id);
            if (!list.length) return;
            const total = list.reduce((s, it) => s + (it.size || 0), 0);
            html += `<div class="clean-group">
                <div class="clean-group-head">
                    <span class="clean-group-title">${g.title}</span>
                    <span class="clean-group-sum">${formatBytes(total)}</span>
                </div>
                <div class="clean-group-hint">${g.hint}</div>
                <div class="clean-list">`;
            list.forEach(it => {
                const empty = !it.count && !(it.size > 0);
                html += `<label class="clean-item${empty ? ' clean-item-empty' : ''}">
                    <span class="clean-item-main">
                        <span class="clean-item-name">${it.name}${it.tag ? `<span class="clean-tag ${g.tagClass}">${it.tag}</span>` : ''}</span>
                        <span class="clean-item-desc">${it.desc}</span>
                    </span>
                    <span class="clean-item-right">
                        <span class="clean-item-size">${formatBytes(it.size || 0)}</span>
                        <input type="checkbox" class="clean-cb" value="${it.id}" ${empty ? 'disabled' : ''}>
                    </span>
                </label>`;
            });
            html += `</div></div>`;
        });
        html += `<div class="clean-footer">
            <div class="clean-selected" id="clean-selected-tip">还没勾选要清理的项目</div>
            <div class="clean-btns">
                <button type="button" id="cancel-clean-btn" class="clean-btn clean-btn-cancel">取消</button>
                <button type="button" id="confirm-clean-btn" class="clean-btn clean-btn-danger">清理所选</button>
            </div>
        </div>`;
        form.innerHTML = html;
        form.querySelectorAll('.clean-cb').forEach(cb => cb.addEventListener('change', updateSelectedTip));
        updateSelectedTip();
    }

    async function openModal() {
        modal.classList.add('visible');
        form.style.display = 'none';
        loadingDiv.style.display = 'block';
        try {
            currentItems = await computeCleanSnapshot();
        } catch (e) {
            console.error('scan cache failed:', e);
            currentItems = [];
        }
        renderForm(currentItems);
        loadingDiv.style.display = 'none';
        form.style.display = 'block';
    }

    document.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest) return;
        if (e.target.closest('#open-clean-cache-btn')) {
            if (cleaning) return;
            openModal();
        }
    });

    form.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest) return;
        if (e.target.closest('#cancel-clean-btn')) {
            modal.classList.remove('visible');
        } else if (e.target.closest('#confirm-clean-btn')) {
            e.preventDefault();
            runClean();
        }
    });

    async function runClean() {
        if (cleaning) return;
        const selected = Array.from(form.querySelectorAll('.clean-cb')).filter(cb => cb.checked).map(cb => cb.value);
        if (!selected.length) {
            showToast('请先勾选要清理的项目');
            return;
        }
        const confirmBtn = document.getElementById('confirm-clean-btn');
        cleaning = true;
        if (confirmBtn) { confirmBtn.disabled = true; confirmBtn.textContent = '清理中...'; }

        try {
            let dataChanged = false;

            if (selected.includes('legacy-reader')) {
                for (const name of LEGACY_READER_TABLES) {
                    if (!_hasDexieTable(name)) continue;
                    try { await dexieDB.table(name).clear(); } catch (e) { console.warn('clear ' + name + ' failed', e); }
                }
            }

            if (selected.includes('tts-cache')) {
                await _idbClearStore('uwu_tts_db', 'audio');
            }

            if (selected.includes('weather-cache')) {
                try { WEATHER_CACHE_KEYS.forEach(k => localStorage.removeItem(k)); } catch (e) { }
            }

            if (selected.includes('orphan-media')) {
                try {
                    if (window.FrameMediaStore && FrameMediaStore.allKeys) {
                        const keys = await FrameMediaStore.allKeys();
                        const orphans = await _findOrphanMedia(keys);
                        for (const id of orphans) {
                            try { await FrameMediaStore.remove(id); } catch (e) { }
                        }
                    }
                } catch (e) { console.warn('remove orphan media failed', e); }
            }

            if (selected.includes('generated') && dexieDB) {
                if (_hasDexieTable('workshopHistory')) {
                    const ids = await _collectBase64RowIds('workshopHistory');
                    await _deleteRowIdsInChunks('workshopHistory', ids);
                }
                if (_hasDexieTable('characterPhotos')) {
                    const ids = await _collectBase64RowIds('characterPhotos');
                    await _deleteRowIdsInChunks('characterPhotos', ids);
                }
                if (_hasDexieTable('povSnaps')) {
                    const table = _storageDexieTable('povSnaps');
                    if (table) await table.clear();
                }
                // 聊天里的 genPhotoId 如果指向已经删掉的图，同步改成「图片已清理」，避免旧照片卡空白或变默认图
                try {
                    if (window.MieChatPhotos && typeof window.MieChatPhotos.pruneMissingGenPhotoRefs === 'function') {
                        const cleared = await window.MieChatPhotos.pruneMissingGenPhotoRefs();
                        if (cleared > 0) dataChanged = true;
                    }
                } catch (e) { console.warn('prune missing gen photo refs failed', e); }
            }

            if (selected.includes('chat')) {
                const cleanHistory = (history) => {
                    if (!history) return;
                    history.forEach(msg => {
                        if (msg && msg.content) {
                            if (_isBase64ImageStr(msg.content)) {
                                msg.content = '[图片已清理]';
                                dataChanged = true;
                            } else {
                                const originalContent = msg.content;
                                msg.content = msg.content.replace(/!\[.*?\]\((data:image\/[^)]+)\)/g, '[图片已清理]');
                                msg.content = msg.content.replace(/<img[^>]+src=["'](data:image\/[^"']+)["'][^>]*>/g, '[图片已清理]');
                                if (originalContent !== msg.content) dataChanged = true;
                            }
                        }
                        if (msg && msg.parts) {
                            msg.parts.forEach(part => {
                                if (part && part.type === 'image' && _isBase64ImageStr(part.data)) {
                                    part.data = '';
                                    part.type = 'text';
                                    part.text = '[图片已清理]';
                                    dataChanged = true;
                                }
                            });
                        }
                    });
                };
                (db.characters || []).forEach(char => cleanHistory(char.history));
                (db.groups || []).forEach(group => cleanHistory(group.history));
            }

            if (selected.includes('gallery')) {
                (db.characters || []).forEach(char => {
                    if (char.gallery) {
                        const originalLength = char.gallery.length;
                        char.gallery = char.gallery.filter(item => !_isBase64ImageStr(item.url));
                        if (originalLength !== char.gallery.length) dataChanged = true;
                    }
                });
            }

            if (selected.includes('stickers')) {
                if (Array.isArray(db.myStickers)) {
                    const originalLength = db.myStickers.length;
                    db.myStickers = db.myStickers.filter(sticker => !_isBase64ImageStr(sticker.url));
                    if (originalLength !== db.myStickers.length) dataChanged = true;
                }
            }

            if (selected.includes('songs')) {
                await _idbClearStore('uwu_songs_db', 'songs');
            }

            if (selected.includes('call-audio')) {
                await _idbClearAllStores('uwu_call_db');
            }

            if (selected.includes('keepsakes') && _hasDexieTable('keepsakes')) {
                try { await dexieDB.table('keepsakes').clear(); } catch (e) { }
            }

            if (dataChanged) {
                await saveData();
            }

            showToast('清理完成！');
            modal.classList.remove('visible');

            const screen = document.getElementById('storage-analysis-screen');
            if (screen && screen.classList.contains('active')) {
                currentStorageSizes = await calculateStorageSize();
                renderStorageUI();
                const sumEl = document.getElementById('storage-clean-summary');
                if (sumEl) {
                    try {
                        const snap = await computeCleanSnapshot();
                        const safeBytes = snap.filter(it => it.group === 'safe').reduce((s, it) => s + (it.size || 0), 0);
                        const allBytes = snap.reduce((s, it) => s + (it.size || 0), 0);
                        sumEl.textContent = allBytes <= 0 ? '现在没有可清理的缓存'
                            : (safeBytes > 0 ? `可安全清理 ${formatBytes(safeBytes)} · 全部可清理 ${formatBytes(allBytes)}` : `可清理 ${formatBytes(allBytes)}（都是图片或大件，按需选）`);
                    } catch (e) { }
                }
            }

        } catch (error) {
            console.error("Error cleaning cache:", error);
            showToast('清理过程中发生错误');
        } finally {
            cleaning = false;
            const btn = document.getElementById('confirm-clean-btn');
            if (btn) { btn.disabled = false; btn.textContent = '清理所选'; }
        }
    }
}

// 向前兼容旧名字的引用
window.setupCleanImageCacheCompat = setupCleanImageCache;

function injectStorageHTMLSafe() {
    // 屏幕容器缺失或内容为空时兜底注入（防旧缓存/时序问题导致空白页）
    const screen = document.getElementById('storage-analysis-screen');
    if (!screen) return;
    if (screen.innerHTML.trim().length < 100 && typeof injectStorageHTML === 'function') {
        try { injectStorageHTML(); } catch (e) { console.error('injectStorageHTML fallback failed:', e); }
    }
}
window.injectStorageHTMLSafe = injectStorageHTMLSafe;

window.checkAndRequestPersistence = checkAndRequestPersistence;
window.setupStorageAnalysisScreen = setupStorageAnalysisScreen;
window.setupCleanImageCache = setupCleanImageCache;

function injectStorageHTMLSafe() {
    // 屏幕容器缺失或内容为空时兜底注入（防旧缓存/时序问题导致空白页）
    const screen = document.getElementById('storage-analysis-screen');
    if (!screen) return;
    if (screen.innerHTML.trim().length < 100 && typeof injectStorageHTML === 'function') {
        try { injectStorageHTML(); } catch (e) { console.error('injectStorageHTML fallback failed:', e); }
    }
}
window.injectStorageHTMLSafe = injectStorageHTMLSafe;

window.checkAndRequestPersistence = checkAndRequestPersistence;
window.setupStorageAnalysisScreen = setupStorageAnalysisScreen;
window.setupCleanImageCache = setupCleanImageCache;
