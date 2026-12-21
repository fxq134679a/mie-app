// --- 存储分析与数据管理 (js/modules/storage.js) ---

const STORAGE_CATEGORIES = [
    { key: 'chats', name: '聊天记录', desc: '所有对话历史' },
    { key: 'contacts', name: '角色设定', desc: '联系人及角色卡片' },
    { key: 'worldbooks', name: '世界书', desc: '世界书条目数据' },
    { key: 'personas', name: '用户设定', desc: '用户人设数据' },
    { key: 'wallpapers', name: '壁纸与外观', desc: '自定义壁纸、主题、表情包' },
    { key: 'fonts', name: '字体', desc: '自定义字体文件' },
    { key: 'settings', name: '基础设置', desc: 'API配置、UI偏好等' },
    { key: 'xApp', name: '推特APP', desc: 'X社交应用数据（自定义头像等）' },
    { key: 'instagram', name: 'Instagram', desc: 'Instagram应用数据（帖子、相册、评论等）' },
    { key: 'other', name: '生图缓存', desc: '相册、工坊生图、阅读插图等' }
];

let currentStorageSizes = {};

function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function stringifySize(obj) {
    try {
        return obj ? JSON.stringify(obj).length : 0;
    } catch (e) {
        return 0;
    }
}

async function calculateStorageSize() {
    if (typeof window.mieEnsureTablesLoaded === 'function') {
        try { await window.mieEnsureTablesLoaded(['worldBooks', 'myStickers']); } catch (e) { }
    }
    let sizes = {
        chats: 0,
        contacts: 0,
        worldbooks: 0,
        personas: 0,
        wallpapers: 0,
        fonts: 0,
        settings: 0,
        xApp: 0,
        instagram: 0,
        other: 0,
        total: 0
    };

    if (!db || !db.characters) await loadData();

    // 1. chats & contacts & other(gallery)
    (db.characters || []).forEach(char => {
        sizes.chats += stringifySize(char.history);
        sizes.chats += stringifySize(char.callHistory);
        sizes.other += stringifySize(char.gallery);
        
        const charBase = { ...char, history: undefined, callHistory: undefined, gallery: undefined };
        sizes.contacts += stringifySize(charBase);
    });
    (db.groups || []).forEach(group => {
        sizes.chats += stringifySize(group.history);
        sizes.chats += stringifySize(group.callHistory);
        
        const groupBase = { ...group, history: undefined, callHistory: undefined };
        sizes.contacts += stringifySize(groupBase);
    });

    // 2. worldbooks
    sizes.worldbooks += stringifySize(db.worldBooks);

    // 3. personas
    sizes.personas += stringifySize(db.myPersonaPresets);
    sizes.personas += stringifySize(db.homeSignature);
    sizes.personas += stringifySize(db.activePersonaId);

    // 4. wallpapers
    sizes.wallpapers += stringifySize(db.wallpaper);
    sizes.wallpapers += stringifySize(db.bubbleCssPresets);
    sizes.wallpapers += stringifySize(db.globalCss);
    sizes.wallpapers += stringifySize(db.globalCssPresets);
    sizes.wallpapers += stringifySize(db.myStickers);
    sizes.wallpapers += stringifySize(db.moreProfileCardBg);
    sizes.wallpapers += stringifySize(db.themeSettings);
    sizes.wallpapers += stringifySize(db.themePresets);

    // 5. fonts
    sizes.fonts += stringifySize(db.fontUrl);
    sizes.fonts += stringifySize(db.fontPresets);

    // 6. settings
    const settingsKeys = [
        'apiSettings', 'apiPresets', 'cotSettings', 'cotPresets', 'homeScreenMode', 'cModeTheme', 
        'customIcons', 'iconPresets', 'insWidgetSettings', 'homeWidgetSettings', 'chatFolders', 
        'fontSizeScale', 'savedKeyboardHeight', 'statusBarPresets', 'statusBarCategories', 'alchemyRules', 'globalSendSound', 
        'globalReceiveSound', 'multiMsgSoundEnabled', 'soundPresets', 'galleryPresets', 
        'hasSeenVideoCallDisclaimer', 'hasSeenVideoCallAvatarHint', 'workshopSettings', 
        'workshopLlmPresets', 'workshopPromptPresets', 'homeLayoutOrder', 'homeLayoutPages', 'homeLayoutPins', 
        'widgetTemplates', 'addedWidgets', 'backupReminderSettings', 'stUnlocked'
    ];
    settingsKeys.forEach(key => {
        sizes.settings += stringifySize(db[key]);
    });

    // 7. xApp (推特)
    sizes.xApp += stringifySize(db.xAvatarSettings);

    // 8. instagram
    const igKeys = ['igProfile', 'igCharProfiles', 'igCommentSettings', 'igCharPostSettings', 'igCharGalleries', 'igCharPosts', 'igStories', 'igAutoPostPlan', 'igAutoStoryPlan', 'igReplyTasks', 'igFollowState', 'igNotifications'];
    igKeys.forEach(key => {
        sizes.instagram += stringifySize(db[key]);
    });

    // 9. other (Dexie)
    try {
        if (dexieDB) {
            const workshopItems = await dexieDB.workshopHistory.toArray();
            workshopItems.forEach(item => sizes.other += stringifySize(item));
            
            const vibeItems = await dexieDB.workshopVibeGroups.toArray();
            vibeItems.forEach(item => sizes.other += stringifySize(item));
            
            const photoItems = await dexieDB.characterPhotos.toArray();
            photoItems.forEach(item => sizes.other += stringifySize(item));
            if (dexieDB.povSnaps) {
                const snapItems = await dexieDB.povSnaps.toArray();
                snapItems.forEach(item => sizes.other += stringifySize(item));
            }
            
            if (dexieDB.reader_comments) {
                const comments = await dexieDB.reader_comments.toArray();
                comments.forEach(item => sizes.other += stringifySize(item));
            }
            
            if (dexieDB.customFonts) {
                const fonts = await dexieDB.customFonts.toArray();
                fonts.forEach(font => {
                    if (font.file && font.file.size) {
                        sizes.fonts += font.file.size;
                    } else if (font.fsPath && font.size) {
                        sizes.fonts += font.size;
                    }
                });
            }
        }
    } catch (e) {
        console.warn("Could not calculate dexie data size:", e);
    }

    sizes.total = Object.keys(sizes).reduce((sum, key) => key !== 'total' ? sum + sizes[key] : sum, 0);
    return sizes;
}

function renderStorageUI() {
    const totalEl = document.getElementById('storage-total-size');
    const barChart = document.getElementById('storage-bar-chart');
    const legendContainer = document.getElementById('storage-legend-container');

    if (!totalEl || !barChart || !legendContainer) return;

    totalEl.textContent = formatBytes(currentStorageSizes.total);

    // Render Bar Chart
    barChart.innerHTML = '';
    STORAGE_CATEGORIES.forEach(cat => {
        const size = currentStorageSizes[cat.key] || 0;
        if (size > 0 && currentStorageSizes.total > 0) {
            const percentage = (size / currentStorageSizes.total) * 100;
            const segment = document.createElement('div');
            segment.className = `storage-segment ${cat.key}`;
            segment.style.width = `${percentage}%`;
            barChart.appendChild(segment);
        }
    });

    // Render Legend
    legendContainer.innerHTML = '';
    STORAGE_CATEGORIES.forEach(cat => {
        const size = currentStorageSizes[cat.key] || 0;
        legendContainer.innerHTML += `
            <div class="storage-legend-item">
                <div class="storage-legend-color ${cat.key}"></div>
                <div class="storage-legend-info">
                    <span class="storage-legend-name">${cat.name}</span>
                    <span class="storage-legend-size">${formatBytes(size)}</span>
                </div>
            </div>
        `;
    });
}

function setupStorageAnalysisScreen() {
    const screen = document.getElementById('storage-analysis-screen');
    if (!screen) return;

    // 自愈：若注入markup缺失（用户设备缓存了旧版 storage_html.js 导致元素不全），重新注入
    if (!document.getElementById('storage-bar-chart') && typeof injectStorageHTML === 'function') {
        try { injectStorageHTML(); } catch (e) { console.error('storage markup re-inject failed:', e); }
    }

    // 启动即渲染备份选项列表（大小先按 0 显示，分析完成后刷新数字）。
    // 关键：不能等存储分析完成才渲染——部分设备（iOS WKWebView / file://）分析可能
    // 卡住或抛错，导致整个「备份选项」卡片内容空白、看起来像消失了。
    try { renderStorageUI(); } catch (e) { console.error('storage options initial render failed:', e); }

    const observer = new MutationObserver(async (mutations) => {
        if (screen.classList.contains('active')) {
            try {
                showToast('正在分析存储空间...');
                currentStorageSizes = await calculateStorageSize();
            } catch (e) {
                console.error('storage analysis failed:', e);
                showToast('存储分析出错：' + (e.message || '未知错误'));
            }
            // 无论分析成功失败，都要把选项列表和持久化卡片画出来
            try { renderStorageUI(); } catch (e) { console.error('renderStorageUI failed:', e); }
            try { updatePersistenceStatus(); } catch (e) { console.error('updatePersistenceStatus failed:', e); }
        }
    });

    observer.observe(screen, { attributes: true, attributeFilter: ['class'] });

    // Export Button
    const exportBtn = document.getElementById('storage-export-btn');
    if (exportBtn) {
        exportBtn.addEventListener('click', handleExport);
    }

    // Import Input
    const importInput = document.getElementById('storage-import-file');
    if (importInput) {
        importInput.addEventListener('change', handleImport);
    }

    // 单独备份：世界书 / 主屏幕美化
    const wbExportBtn = document.getElementById('wb-solo-export-btn');
    if (wbExportBtn) wbExportBtn.addEventListener('click', handleWorldBookExport);
    const wbImportBtn = document.getElementById('wb-solo-import-btn');
    const wbImportInput = document.getElementById('wb-solo-import-file');
    if (wbImportBtn && wbImportInput) {
        wbImportBtn.addEventListener('click', () => wbImportInput.click());
        wbImportInput.addEventListener('change', handleWorldBookImport);
    }
    const hsExportBtn = document.getElementById('homestyle-solo-export-btn');
    if (hsExportBtn) hsExportBtn.addEventListener('click', handleHomeStyleExport);
    const hsImportBtn = document.getElementById('homestyle-solo-import-btn');
    const hsImportInput = document.getElementById('homestyle-solo-import-file');
    if (hsImportBtn && hsImportInput) {
        hsImportBtn.addEventListener('click', () => hsImportInput.click());
        hsImportInput.addEventListener('change', handleHomeStyleImport);
    }

    async function updatePersistenceStatus() {
        const statusContainer = document.getElementById('storage-persistence-container');
        if (!statusContainer) return;

        // 持久化卡片三种环境都要显示，不能因为 API 缺失就整卡消失：
        // ① 原生壳（MIE-APP / OctoNative）：数据存在应用沙盒，天然受系统保护
        // ② 浏览器且支持 navigator.storage：显示真实持久化状态，可手动申请
        // ③ 其他环境：只显示说明信息
        const cardShell = (statusHtml, btnHtml = '') => `
            <div style="padding: 14px 18px; background: linear-gradient(180deg, rgba(255,255,255,0.96) 0%, rgba(255,255,255,0.88) 100%); border-radius: 26px; margin-top: 16px; display: flex; justify-content: space-between; align-items: center; border: none; box-shadow: 0 12px 32px rgba(0,0,0,0.07), 0 2px 8px rgba(0,0,0,0.04), inset 0 1px 0 rgba(255,255,255,0.9);">
                <div style="display: flex; flex-direction: column; gap: 4px;">
                    <div style="font-weight: bold; font-size: 0.9rem; color: #000000;">持久化存储保护</div>
                    <div style="font-size: 0.8rem; display: flex; align-items: center; gap: 4px;">${statusHtml}</div>
                </div>
                ${btnHtml}
            </div>`;

        // ① 原生应用（IPA）：沙盒存储，数据天然受保护
        if (window.OctoNative) {
            statusContainer.innerHTML = cardShell(
                '<span style="color: #51cf66;">已受保护 (原生应用沙盒存储)</span>'
            );
            return;
        }

        // ② 浏览器：支持持久化 API 才有状态和按钮
        if (navigator.storage && navigator.storage.persisted) {
            let isPersisted = false;
            try { isPersisted = await navigator.storage.persisted(); } catch (e) { /* file:// 等环境可能拒绝 */ }

            statusContainer.innerHTML = cardShell(
                isPersisted
                    ? '<span style="color: #51cf66;">已开启 (数据受保护)</span>'
                    : '<span style="color: #ff922b;">未开启 (容易被清理)</span>',
                isPersisted ? '' : '<button id="manual-persist-btn" class="storage-action-btn" style="width: auto; padding: 8px 18px; font-size: 0.85rem; border-radius: 999px; background: linear-gradient(180deg, #ffffff 0%, #f7f7fb 100%); border: none; color: #000000; box-shadow: 0 8px 20px rgba(0,0,0,0.08), 0 2px 5px rgba(0,0,0,0.05), inset 0 1px 0 rgba(255,255,255,0.95);">立即开启</button>'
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

    // 启动时也渲染一次持久化卡片（不等页面打开）
    try { updatePersistenceStatus(); } catch (e) { /* 忽略 */ }
}

// --- 导出逻辑（全量备份） ---
// 一键导出软件内的全部数据：角色(含聊天/通话/相册)、群聊、世界书、人设、美化、
// 设置、各APP数据、生图缓存、阅读器、收藏库、字体文件……一个不漏。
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
    'reader_books', 'reader_chapters', 'reader_comments',
    'cove_chapter_cache', 'cove_analysis_cache', 'keepsakes', 'customFonts'
];

// 导入时被专门逻辑处理的键；其余 db 键走「通用数据导入」（新模块数据自动覆盖）
const IMPORT_HANDLED_KEYS = new Set([
    'characters', 'groups', 'worldBooks', 'wbCategories',
    'myPersonaPresets', 'homeSignature', 'activePersonaId',
    'wallpaper', 'bubbleCssPresets', 'globalCss', 'globalCssPresets', 'globalCssDayPreset', 'globalCssNightPreset',
    'notificationCss', 'notificationCssPresets', 'myStickers', 'moreProfileCardBg',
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

        // 3) Dexie 独有表：生图历史/相册照片/阅读器/收藏库/字体文件……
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
        // 4) 补充数据：日历、推特、吃了么、通话录音、语音音效、IG 本地相册、页面背景、情侣空间、叽哩叽哩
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
const IMPORT_IG_KEYS = ['igProfile', 'igCharProfiles', 'igCommentSettings', 'igCharPostSettings', 'igCharGalleries', 'igCharPosts', 'igStories', 'igAutoPostPlan', 'igAutoStoryPlan', 'igReplyTasks', 'igFollowState', 'igNotifications'];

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
    const eatenCount = exCount('haveYouEaten');
    const callAudioCount = exCount('callAudio');
    const voiceCount = exCount('voice');
    const igLocalCount = exCount('instagram');
    const bgCount = exCount('pageBackgrounds');
    const coupleCount = exCount('coupleWidget');
    const jiliCount = exCount('jili');
    // 备份里未被专门逻辑处理的 db 键（新模块数据、钱包/信箱/社区等）走通用导入
    const genericKeyCount = Object.keys(mods).filter(k => !IMPORT_HANDLED_KEYS.has(k) && k !== 'dexie').length;
    return [
        { key: 'contacts', icon: '👤', name: '角色与群聊', count: len('characters') + len('groups') + galleryChars, unit: '个(含相册)', detected: len('characters') + len('groups') > 0 },
        { key: 'chats', icon: '💬', name: '聊天记录', count: historyMsgs, unit: '条消息', detected: historyMsgs > 0 },
        { key: 'worldbooks', icon: '🌍', name: '世界书', count: len('worldBooks'), unit: '条', detected: len('worldBooks') > 0 },
        { key: 'personas', icon: '🪪', name: '用户设定', count: len('myPersonaPresets') || (has('homeSignature') ? 1 : 0), unit: '项', detected: len('myPersonaPresets') > 0 || has('homeSignature') },
        { key: 'wallpapers', icon: '🎨', name: '壁纸与外观', count: len('myStickers') + len('themePresets') + len('bubbleCssPresets'), unit: '项', detected: len('myStickers') > 0 || len('themePresets') > 0 || len('bubbleCssPresets') > 0 || has('wallpaper') },
        { key: 'fonts', icon: '🔤', name: '字体', count: len('fontPresets') || (has('fontUrl') ? 1 : 0), unit: '项', detected: len('fontPresets') > 0 || has('fontUrl') },
        { key: 'fontfiles', icon: '🔠', name: '字体文件', count: dCount(['customFonts']), unit: '个', detected: dCount(['customFonts']) > 0 },
        { key: 'avatarFrames', icon: '🖼️', name: '头像框与媒体素材', count: avatarFrameCount, unit: '个', detected: avatarFrameCount > 0 },
        { key: 'settings', icon: '⚙️', name: '设置与其他数据', count: IMPORT_SETTINGS_KEYS.filter(has).length + genericKeyCount, unit: '项', detected: IMPORT_SETTINGS_KEYS.some(has) || genericKeyCount > 0 },
        { key: 'genimages', icon: '🖼️', name: '生图缓存与照片', count: dCount(['workshopHistory', 'workshopVibeGroups', 'characterPhotos', 'povSnaps']), unit: '条', detected: dCount(['workshopHistory', 'workshopVibeGroups', 'characterPhotos', 'povSnaps']) > 0 },
        { key: 'reader', icon: '📚', name: '阅读器数据', count: dCount(['reader_books', 'reader_chapters', 'reader_comments', 'cove_chapter_cache', 'cove_analysis_cache']), unit: '条', detected: dCount(['reader_books', 'reader_chapters', 'reader_comments', 'cove_chapter_cache', 'cove_analysis_cache']) > 0 },
        { key: 'keepsakes', icon: '🫧', name: '收藏库', count: dCount(['keepsakes']), unit: '段', detected: dCount(['keepsakes']) > 0 },
        { key: 'xApp', icon: '🐦', name: '推特APP', count: (has('xAvatarSettings') ? 1 : 0) + xDbCount, unit: '项', detected: has('xAvatarSettings') || xDbCount > 0 },
        { key: 'instagram', icon: '📸', name: 'Instagram', count: IMPORT_IG_KEYS.filter(has).length + igLocalCount, unit: '项', detected: IMPORT_IG_KEYS.some(has) || igLocalCount > 0 },
        { key: 'calendar', icon: '📅', name: '日历APP', count: calCount, unit: '项', detected: calCount > 0 },
        { key: 'haveYouEaten', icon: '🍽️', name: '吃了么', count: eatenCount, unit: '条', detected: eatenCount > 0 },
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
            if (mods.myStickers) db.myStickers = mods.myStickers;
            if (mods.moreProfileCardBg !== undefined) db.moreProfileCardBg = mods.moreProfileCardBg;
            if (mods.themeSettings) db.themeSettings = mods.themeSettings;
            if (mods.themePresets) db.themePresets = mods.themePresets;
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

    // 10. Dexie 独有表：生图缓存/照片/阅读器/收藏库/字体文件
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
            { sel: 'reader', names: ['reader_books', 'reader_chapters', 'reader_comments', 'cove_chapter_cache', 'cove_analysis_cache'], label: '阅读器' },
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

    // 10.6 补充数据：日历/推特独立库/吃了么/通话录音/语音音效/IG 本地相册/页面背景/情侣空间/叽哩叽哩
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
        await restoreExtra('haveYouEaten', 'haveYouEaten', '吃了么');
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
        overlay.className = 'modal-overlay visible';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.4);z-index:10001;display:flex;align-items:center;justify-content:center;';
        overlay.innerHTML = `
        <div class="modal-window" style="width:380px;max-width:92%;max-height:84vh;display:flex;flex-direction:column;background:var(--panel-bg,#fff);padding:20px;border-radius:18px;box-shadow:0 12px 32px rgba(0,0,0,0.18);box-sizing:border-box;">
            <h3 style="margin:0 0 6px 0;font-size:calc(18px * var(--app-font-scale, 1));color:var(--text-primary,#1a1a1a);">选择要导入的内容</h3>
            <div style="font-size:calc(12px * var(--app-font-scale, 1));color:#999;margin-bottom:12px;line-height:1.5;">已自动检测这份备份里的数据，勾选想要导入的部分。<br>现有数据不会被删除——角色/群聊按 ID 智能合并，并保留聊天记录与相册。</div>
            <div id="imp-picker-list" style="flex:1;min-height:0;overflow:auto;">
                ${items.map(it => `
                <label style="display:flex;align-items:center;gap:10px;padding:10px 10px;border-radius:10px;background:#f7f7fa;margin-bottom:6px;${it.detected ? 'cursor:pointer;' : 'opacity:0.45;'}">
                    <input type="checkbox" data-imp-key="${it.key}" ${it.detected ? 'checked' : 'disabled'} style="width:17px;height:17px;flex:none;accent-color:var(--primary-color,#07c160);">
                    <span style="font-size:calc(18px * var(--app-font-scale, 1));flex:none;">${it.icon}</span>
                    <span style="flex:1;font-size:calc(14px * var(--app-font-scale, 1));color:var(--text-primary,#1a1a1a);">${it.name}</span>
                    <span style="font-size:calc(12px * var(--app-font-scale, 1));color:#999;flex:none;">${it.detected ? (it.count + ' ' + it.unit) : '备份中没有'}</span>
                </label>`).join('')}
            </div>
            <div style="display:flex;gap:10px;margin-top:14px;">
                <button type="button" id="imp-picker-cancel" class="btn btn-secondary" style="flex:1;padding:10px;border-radius:12px;">取消</button>
                <button type="button" id="imp-picker-confirm" class="btn btn-primary" style="flex:1;padding:10px;border-radius:12px;${anyDetected ? '' : 'opacity:0.5;pointer-events:none;'}">开始导入</button>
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

// --- 清理图片缓存逻辑 ---
function setupCleanImageCache() {
    const openBtn = document.getElementById('open-clean-cache-btn');
    const modal = document.getElementById('clean-image-cache-modal');
    const form = document.getElementById('clean-image-cache-form');
    const cancelBtn = document.getElementById('cancel-clean-btn');
    const confirmBtn = document.getElementById('confirm-clean-btn');
    const loadingDiv = document.getElementById('clean-cache-loading');
    
    // The modal might not be in DOM immediately if it's injected, but it's in index.html currently.
    if (!modal || !form) return;

    let cacheSizes = {
        generated: 0,
        chat: 0,
        gallery: 0,
        stickers: 0
    };

    function isBase64Image(str) {
        if (typeof str !== 'string') return false;
        if (str.startsWith('data:image/')) return true;
        if (str.length > 1000 && !str.startsWith('http') && !str.includes(' ')) return true;
        return false;
    }

    function getStringSize(str) {
        return typeof str === 'string' ? str.length : 0;
    }

    async function calculateCacheSizes() {
        cacheSizes = { generated: 0, chat: 0, gallery: 0, stickers: 0 };

        if (dexieDB) {
            try {
                const workshopItems = await dexieDB.workshopHistory.toArray();
                workshopItems.forEach(item => {
                    if (isBase64Image(item.image)) cacheSizes.generated += getStringSize(item.image);
                });
                const photoItems = await dexieDB.characterPhotos.toArray();
                photoItems.forEach(item => {
                    if (isBase64Image(item.image)) cacheSizes.generated += getStringSize(item.image);
                });
                if (dexieDB.povSnaps) {
                    const snapItems = await dexieDB.povSnaps.toArray();
                    snapItems.forEach(item => {
                        if (isBase64Image(item.image)) cacheSizes.generated += getStringSize(item.image);
                    });
                }
                if (dexieDB.reader_comments) {
                    const comments = await dexieDB.reader_comments.toArray();
                    comments.forEach(item => {
                        if (item.content && item.content.startsWith('[ILLUSTRATION]')) {
                            cacheSizes.generated += getStringSize(item.content);
                        }
                    });
                }
            } catch (e) {
                console.error("Error calculating generated images size:", e);
            }
        }

        const processHistory = (history) => {
            if (!history) return;
            history.forEach(msg => {
                if (msg.content) {
                    if (isBase64Image(msg.content)) {
                        cacheSizes.chat += getStringSize(msg.content);
                    } else {
                        const imgRegex = /!\[.*?\]\((data:image\/[^)]+)\)/g;
                        let match;
                        while ((match = imgRegex.exec(msg.content)) !== null) {
                            cacheSizes.chat += getStringSize(match[1]);
                        }
                        const htmlImgRegex = /<img[^>]+src=["'](data:image\/[^"']+)["']/g;
                        while ((match = htmlImgRegex.exec(msg.content)) !== null) {
                            cacheSizes.chat += getStringSize(match[1]);
                        }
                    }
                }
                if (msg.parts) {
                    msg.parts.forEach(part => {
                        if (part.type === 'image' && isBase64Image(part.data)) {
                            cacheSizes.chat += getStringSize(part.data);
                        }
                    });
                }
            });
        };
        (db.characters || []).forEach(char => processHistory(char.history));
        (db.groups || []).forEach(group => processHistory(group.history));

        (db.characters || []).forEach(char => {
            if (char.gallery) {
                char.gallery.forEach(item => {
                    if (isBase64Image(item.url)) cacheSizes.gallery += getStringSize(item.url);
                });
            }
        });

        (db.myStickers || []).forEach(sticker => {
            if (isBase64Image(sticker.url)) cacheSizes.stickers += getStringSize(sticker.url);
        });

        document.getElementById('size-generated-images').textContent = `(${formatBytes(cacheSizes.generated)})`;
        document.getElementById('size-chat-images').textContent = `(${formatBytes(cacheSizes.chat)})`;
        document.getElementById('size-gallery-images').textContent = `(${formatBytes(cacheSizes.gallery)})`;
        document.getElementById('size-sticker-images').textContent = `(${formatBytes(cacheSizes.stickers)})`;
    }

    const getCheckboxes = () => form.querySelectorAll('input[type="checkbox"]');

    // Use event delegation for the open button since it's injected dynamically
    document.addEventListener('click', async (e) => {
        if (e.target && (e.target.id === 'open-clean-cache-btn' || e.target.closest('#open-clean-cache-btn'))) {
            modal.classList.add('visible');
            form.style.display = 'none';
            loadingDiv.style.display = 'block';
            // 确认按钮不再用 disabled 卡死：未勾选时点击只给提示，避免看起来"毫无反应"
            confirmBtn.disabled = false;
            getCheckboxes().forEach(cb => cb.checked = false);

            await calculateCacheSizes();

            loadingDiv.style.display = 'none';
            form.style.display = 'block';
        }
    });

    if (cancelBtn) {
        cancelBtn.onclick = () => {
            modal.classList.remove('visible');
        };
    }

    let cleaning = false;

    async function runClean() {
        if (cleaning) return;
        // 勾选状态点击时实时从 DOM 读取（不依赖之前绑定的节点引用）
        const selectedCategories = Array.from(getCheckboxes()).filter(cb => cb.checked).map(cb => cb.value);

        if (selectedCategories.length === 0) {
            showToast('请先勾选要清理的类型');
            return;
        }

        cleaning = true;
        confirmBtn.disabled = true;
        confirmBtn.textContent = '清理中...';

        try {
            let dataChanged = false;

            if (selectedCategories.includes('generated') && dexieDB) {
                const workshopItems = await dexieDB.workshopHistory.toArray();
                const workshopIdsToDelete = workshopItems.filter(item => isBase64Image(item.image)).map(item => item.id);
                if (workshopIdsToDelete.length > 0) {
                    await dexieDB.workshopHistory.bulkDelete(workshopIdsToDelete);
                }

                const photoItems = await dexieDB.characterPhotos.toArray();
                const photoIdsToDelete = photoItems.filter(item => isBase64Image(item.image)).map(item => item.id);
                if (photoIdsToDelete.length > 0) {
                    await dexieDB.characterPhotos.bulkDelete(photoIdsToDelete);
                }

                if (dexieDB.povSnaps) {
                    await dexieDB.povSnaps.clear();
                }

                if (dexieDB.reader_comments) {
                    const comments = await dexieDB.reader_comments.toArray();
                    const commentIdsToDelete = comments.filter(item => item.content && item.content.startsWith('[ILLUSTRATION]')).map(item => item.id);
                    if (commentIdsToDelete.length > 0) {
                        await dexieDB.reader_comments.bulkDelete(commentIdsToDelete);
                    }
                }
            }

            if (selectedCategories.includes('chat')) {
                const cleanHistory = (history) => {
                    if (!history) return;
                    history.forEach(msg => {
                        if (msg.content) {
                            if (isBase64Image(msg.content)) {
                                msg.content = '[图片已清理]';
                                dataChanged = true;
                            } else {
                                let originalContent = msg.content;
                                msg.content = msg.content.replace(/!\[.*?\]\((data:image\/[^)]+)\)/g, '[图片已清理]');
                                msg.content = msg.content.replace(/<img[^>]+src=["'](data:image\/[^"']+)["'][^>]*>/g, '[图片已清理]');
                                if (originalContent !== msg.content) dataChanged = true;
                            }
                        }
                        if (msg.parts) {
                            msg.parts.forEach(part => {
                                if (part.type === 'image' && isBase64Image(part.data)) {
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

            if (selectedCategories.includes('gallery')) {
                (db.characters || []).forEach(char => {
                    if (char.gallery) {
                        const originalLength = char.gallery.length;
                        char.gallery = char.gallery.filter(item => !isBase64Image(item.url));
                        if (originalLength !== char.gallery.length) dataChanged = true;
                    }
                });
            }

            if (selectedCategories.includes('stickers')) {
                if (Array.isArray(db.myStickers)) {
                    const originalLength = db.myStickers.length;
                    db.myStickers = db.myStickers.filter(sticker => !isBase64Image(sticker.url));
                    if (originalLength !== db.myStickers.length) dataChanged = true;
                }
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
            }

        } catch (error) {
            console.error("Error cleaning cache:", error);
            showToast('清理过程中发生错误');
        } finally {
            cleaning = false;
            confirmBtn.disabled = false;
            confirmBtn.textContent = '确认清理';
        }
    }

    // 直接绑在按钮上的 click（不依赖 form submit —— 部分 WKWebView 环境下
    // form 的 submit 事件不可靠，导致点「确认清理」毫无反应）
    confirmBtn.addEventListener('click', (e) => {
        e.preventDefault();
        runClean();
    });

    // 文档级兜底委托：确认按钮节点被重注入/替换后仍然有效
    // （confirmBtn 自身的 listener 已处理时会因 cleaning 标志去重）
    document.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest) return;
        if (e.target.closest('#confirm-clean-btn') && modal.classList.contains('visible') && !confirmBtn.contains(e.target)) {
            e.preventDefault();
            runClean();
        }
    });

    // 表单 submit 兜底（回车提交等场景），与按钮 click 之间用 cleaning 标志去重
    form.onsubmit = (e) => {
        e.preventDefault();
        runClean();
    };
}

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
