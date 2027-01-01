// --- 主程序入口 (js/main.js) ---

// 注册 Service Worker
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(registration => {
                console.log('ServiceWorker registration successful with scope: ', registration.scope);
            })
            .catch(err => {
                console.log('ServiceWorker registration failed: ', err);
            });
    });
}

const init = async () => {
    try { window.__mieBootStage = 'init: 加载数据中(loadData)'; } catch (e) { }
    await loadData();
    try { window.MieAlts && window.MieAlts.repairMineAltAvatars && window.MieAlts.repairMineAltAvatars(); } catch (e) { }
    try { window.MieAlts && window.MieAlts.repairTheirsAltAvatars && window.MieAlts.repairTheirsAltAvatars(); } catch (e) { }
    try { window.repairDefaultCharAvatars && window.repairDefaultCharAvatars(); } catch (e) { }
    // 默认「晋江表情」分组：首次升级安装一次；用户把分组删掉后不会再自动补回
    if (window.JjwxcStickers && typeof window.JjwxcStickers.ensureInstalled === 'function') {
        try { if (await window.JjwxcStickers.ensureInstalled()) await saveData(); } catch (e) { console.warn('[JjwxcStickers] 默认表情包安装失败', e); }
    }
    // 默认「比比兔」分组：首次升级安装一次；单个表情或整个分组删掉后不会再自动补回
    if (window.BibiStickers && typeof window.BibiStickers.ensureInstalled === 'function') {
        try { if (await window.BibiStickers.ensureInstalled()) await saveData(); } catch (e) { console.warn('[BibiStickers] 默认表情包安装失败', e); }
    }
    try { window.__mieBootStage = 'init: 数据已加载，迁移归档/记忆骨架'; } catch (e) { }
    if (typeof ensureAllChatArchives === 'function') {
        const archivesMigrated = ensureAllChatArchives();
        if (archivesMigrated) await saveData();
    }
    // 记忆核心：补齐四层骨架（mode/fragments/facts/self），把已有总结切成原文碎片；只处理差异
    if (window.MemoryCore) {
        try {
            // 先同步群聊总结到成员的共享记忆（现有群聊总结首次升级也要补副本）
            if (typeof syncAllGroupSharedMemory === 'function') {
                const sharedChanged = syncAllGroupSharedMemory();
                if (sharedChanged) await saveData();
            }
            const memStats = window.MemoryCore.boot();
            if (memStats && memStats.changed) await saveData();
            if (memStats && (memStats.added || memStats.updated || memStats.removed)) {
                console.log('[MemoryCore] 记忆骨架已同步', memStats);
            }
        } catch (e) {
            console.warn('[MemoryCore] 初始化失败', e);
        }
    }
    // 清理 / 补齐已有群聊总结的共享记忆副本（即使 MemoryCore 不可用也照常工作）
    if (!window.MemoryCore && typeof syncAllGroupSharedMemory === 'function') {
        try { if (syncAllGroupSharedMemory()) await saveData(); } catch (e) { }
    }
    // 清理历史遗留的小功能提示消息（拉头像/弹飞/河豚/哒哒哒）
    if (typeof fidgetPurgeLegacyMessages === 'function' && fidgetPurgeLegacyMessages()) {
        await saveData();
    }
    if (!db.homeWidgetSettings || !db.homeWidgetSettings.topLeft) {
        db.homeWidgetSettings = JSON.parse(JSON.stringify(defaultWidgetSettings));
    }

    // 全局点击事件委托
    document.body.addEventListener('click', (e) => {
        // 全局点击触感反馈
        // if (e.target.closest('button, .btn, .action-btn, .nav-item, .icon-btn, .list-item, input[type="checkbox"], input[type="radio"], .back-btn')) {
        //     triggerHapticFeedback('light');
        // }

        if (e.target.closest('.context-menu')) {
            e.stopPropagation();
            return;
        }
        removeContextMenu();

        const backBtn = e.target.closest('.back-btn');
        if (backBtn) {
            const target = backBtn.getAttribute('data-target');
            if (target) {
                e.preventDefault();
                // 返回按钮：标记为返回导航，页面推入转场播反向（当前页右滑出去、上一页从 -90px 回来）
                window.__isBackNavigation = true;
                switchScreen(target);
            }
        }

        const openOverlay = document.querySelector('.modal-overlay.visible, .action-sheet-overlay.visible');
        if (openOverlay && e.target === openOverlay) {
            openOverlay.classList.remove('visible');
        }
    });

    // 导航栏跳转
    document.body.addEventListener('click', e => {
        // 覆盖两种导航按钮：旧的 .app-icon + 底部导航栏的 .nav-item
        const navLink = e.target.closest('.app-icon[data-target], .nav-item[data-target], .back-btn[data-target], .action-btn[data-target], .friends-page-title[data-target], h1.title[data-target]');
        if (navLink) {
            e.preventDefault();
            const target = navLink.getAttribute('data-target');
            if (target === 'piggy-bank-screen') {
                showToast('该应用正在开发中，敬请期待！');
                return;
            }
            if (navLink.classList.contains('back-btn')) window.__isBackNavigation = true;
            switchScreen(target);
        }
    });

    // 定时任务
    updateClock();
    setInterval(updateClock, 30000);
    setInterval(checkAutoReply, 60000);
    setTimeout(checkInactivePat, 3000);
    setInterval(checkInactivePat, 60000);

    // 主动写日记调度（设置-日记设置里开启）
    if (window.OdAutoJournal && typeof window.OdAutoJournal.start === 'function') {
        window.OdAutoJournal.start();
    }
    
    // 检查备份提醒
    setTimeout(checkBackupReminder, 5000); // 启动后延迟5秒检查
    setInterval(checkBackupReminder, 3600000); // 每小时检查一次

    // 应用全局设置
    try { window.__mieBootStage = 'init: 加载当前自定义字体中'; } catch (e) { }
    await preloadBootCustomFonts();
    try { window.__mieBootStage = 'init: 应用字体/主题，初始化各模块'; } catch (e) { }
    if (typeof applyJournalFont === 'function') applyJournalFont();
    
    if (db.fontUrl && db.fontUrl.startsWith('CustomFont_')) {
        applyGlobalFont(db.fontUrl, true);
    } else {
        applyGlobalFont(db.fontUrl, false);
    }
    
    if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss(); else applyGlobalCss(db.globalCss);
    if (typeof applyNotificationCss === 'function') applyNotificationCss(db.notificationCss || '', false);
    applyFontSize(db.fontSizeScale || 1.0);
    if (typeof applyThemeSettings === 'function') applyThemeSettings();
    if (typeof applySimPhone === 'function') applySimPhone();
    if (window.ClickEffect) { try { window.ClickEffect.boot(); } catch(e) { console.error("ClickEffect failed:", e); } }

    // 初始化各个模块
    // setupGlobalRescueGesture(); // 全局救援手势（已移除：5次快速点击清空弹窗）
    setupHomeScreen();
        setupChatListScreen();
    setupContactsScreen();
    setupBottomNavigation();
    setupAddCharModal();
    if (typeof setupStUnlock === 'function') setupStUnlock();
    if (typeof injectChatRoomHtml === 'function') injectChatRoomHtml();
    setupChatRoom();
    if (typeof initKeyboardDetection === 'function') { try { initKeyboardDetection(); } catch(e) { console.error("initKeyboardDetection failed:", e); } }
    if (typeof initChatStickers === 'function') initChatStickers();
    if (typeof setupAirDropPanelBtn === 'function') setupAirDropPanelBtn();
    if (typeof injectChatSettingsHtml === 'function') injectChatSettingsHtml();
    if (typeof injectGroupSettingsHtml === 'function') injectGroupSettingsHtml();
    setupChatSettings();
    if (typeof setupChatArchiveSystem === 'function') setupChatArchiveSystem();
    setupApiSettingsApp();
    await setupStickerSystem();
    setupPresetFeatures();
    if (typeof setupChatPresetFeatures === 'function') setupChatPresetFeatures();
    setupVoiceMessageSystem();
    setupPhotoVideoSystem();
    setupImageRecognition();
    setupWalletSystem();
    setupGiftSystem();
    setupTimeSkipSystem();
    setupGalleryManagement();
    try { setupCommunityModule(); } catch(e) { console.error("setupCommunityModule failed:", e); }
    
    // 错误处理包裹的模块初始化
    // 世界书改为按需懒加载：setupWorldBookApp 在进入世界书/相关设置时才执行（见 lazy_apps.js）
    try { setupGroupChatSystem(); } catch(e) { console.error("setupGroupChatSystem failed:", e); }
    try { setupCustomizeApp(); } catch(e) { console.error("setupCustomizeApp failed:", e); }
    try { setupTutorialApp(); } catch(e) { console.error("setupTutorialApp failed:", e); }
    
    // try { checkForUpdates(); } catch(e) { console.error("checkForUpdates failed:", e); }
    // 偷看手机 peek.js 改为按需懒加载：setupPeekFeature 在进入聊天/偷看页面时才执行（见 lazy_apps.js）
    try { setupMemoryJournalScreen(); } catch(e) { console.error("setupMemoryJournalScreen failed:", e); }
    try { setupDeleteHistoryChunk(); } catch(e) { console.error("setupDeleteHistoryChunk failed:", e); }
    try { setupStorageAnalysisScreen(); } catch(e) { console.error("setupStorageAnalysisScreen failed:", e); }
    try { setupCleanImageCache(); } catch(e) { console.error("setupCleanImageCache failed:", e); }
    try { setupInsWidgetAvatarModal(); } catch(e) { console.error("setupInsWidgetAvatarModal failed:", e); }
    try { setupHeartPhotoModal(); } catch(e) { console.error("setupHeartPhotoModal failed:", e); }
    try { setupMoreCardBgModal(); } catch(e) { console.error("setupMoreCardBgModal failed:", e); }
    if (typeof setupShopSystem === 'function') { try { setupShopSystem(); } catch(e) { console.error("setupShopSystem failed:", e); } }
    if (window.BatteryInteraction) { try { window.BatteryInteraction.init(); } catch(e) { console.error("BatteryInteraction failed:", e); } }
    if (typeof initMoreMenu === 'function') { try { initMoreMenu(); } catch(e) { console.error("initMoreMenu failed:", e); } }
    if (window.Keepsake) { try { window.Keepsake.init(); } catch(e) { console.error("Keepsake.init failed:", e); } }
    if (typeof ensureTestCharacter === 'function') { try { await ensureTestCharacter(); } catch(e) { console.error("ensureTestCharacter failed:", e); } }
    if (typeof setupPhoneScreen === 'function') { try { setupPhoneScreen(); } catch(e) { console.error("setupPhoneScreen failed:", e); } }
    if (typeof initCotSettings === 'function') { try { initCotSettings(); } catch(e) { console.error("initCotSettings failed:", e); } }
    if (window.VideoCallModule) { try { window.VideoCallModule.init(); } catch(e) { console.error("VideoCallModule failed:", e); } }
    if (typeof initDrawingWorkshop === 'function') { try { initDrawingWorkshop(); } catch(e) { console.error("initDrawingWorkshop failed:", e); } }
    if (typeof setupCalendar === 'function') { try { setupCalendar(); } catch(e) { console.error("setupCalendar failed:", e); } }
    if (window.CoupleWidget) { try { window.CoupleWidget.boot(); } catch(e) { console.error("CoupleWidget.boot failed:", e); } }
    if (window.TongyePrewarm) { try { window.TongyePrewarm(); } catch(e) { console.error("TongyePrewarm failed:", e); } }

    // 世界书多选删除按钮的绑定随 worldbook.js 懒加载一起初始化（setupWorldBookApp 内已绑定）
    
    if(window.GitHubMgr) {
        window.GitHubMgr.init();
    }

    // 自动尝试拉取模型列表（静默模式：不弹「模型列表拉取成功」toast，
    // 只是后台刷新下拉框，用户手动在设置页点拉取时才提示）
    if (window.fetchAndPopulateModels && db.apiSettings && db.apiSettings.url && db.apiSettings.key) {
        // 稍微延迟一点，确保 API 设置 DOM 已加载
        setTimeout(() => {
            window.fetchAndPopulateModels(false);
        }, 1000);
    }

    // 检查并请求持久化存储 (抗系统清理)
    if (typeof checkAndRequestPersistence === 'function') {
        setTimeout(checkAndRequestPersistence, 2000); // 延迟一点，避免与初始化逻辑冲突
    }
};

async function checkBackupReminder() {
    if (!db.backupReminderSettings || !db.backupReminderSettings.enabled) return;

    const now = Date.now();
    const lastTime = db.backupReminderSettings.lastReminderTime || 0;
    const intervalDays = db.backupReminderSettings.interval || 3;
    const intervalMs = intervalDays * 24 * 60 * 60 * 1000;

    if (now - lastTime > intervalMs) {
        // 不能用 confirm()/alert()：原生弹窗会阻塞整个页面，导致点击无响应
        db.backupReminderSettings.lastReminderTime = now;
        await saveData();
        if (typeof showToast === 'function') {
            showToast(`【备份提醒】已 ${intervalDays} 天未备份数据，建议尽快到设置中手动备份，防止数据丢失`);
        }
    }
}

async function checkAutoReply() {
    const now = Date.now();
    for (const char of db.characters) {
        if (char.autoReply && char.autoReply.enabled) {
            const intervalMs = (char.autoReply.interval || 60) * 60 * 1000;
            const lastTriggerTime = char.autoReply.lastTriggerTime || 0;
            
            // 检查上次触发时间
            if (now - lastTriggerTime < intervalMs) continue;

            let lastMsgTime = 0;
            if (char.history && char.history.length > 0) {
                lastMsgTime = char.history[char.history.length - 1].timestamp;
            } else {
                // 如果没有历史记录，暂不触发，或者可以设置为创建时间
                continue;
            }

            // 检查无操作时间 (最后一条消息到现在的时间)
            if (now - lastMsgTime > intervalMs) {
                console.log(`Auto-reply triggered for ${char.remarkName}`);
                char.autoReply.lastTriggerTime = now;
                await saveData(); // 先保存触发时间，防止重复触发
                await getAiReply(char.id, 'private', true);
            }
        }
    }
}

async function checkInactivePat() {
    try {
        if (window.ChatPat && typeof window.ChatPat.checkInactivePat === 'function') {
            await window.ChatPat.checkInactivePat();
        }
    } catch (e) { console.warn('[拍一拍] 久未聊天检查失败', e); }
}

// === 主入口 ===
// Loading splash 移除：无论 init 成功/失败/卡住都要移除
let _loadingRemoved = false;
const removeLoading = () => {
    if (_loadingRemoved) return;
    if (window.__mieBootErrorShown) return;   // 启动报错浮层正在显示，不能把它删掉
    _loadingRemoved = true;
    const el = document.getElementById('app-loading');
    if (el) {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 380);
    }
};
// 超时兜底：只有启动已经完成才清 loading —— 没完成时 #app-loading 可能是
// 12 秒看门狗/启动报错浮层，删了用户就只剩纯白屏
setTimeout(() => { if (window.__mieBooted) removeLoading(); }, 6000);

// IndexedDB 连接异常、降级 LSDB 临时模式时的提示条（数据在原库里没删，重启手机可恢复）
function showIdbLostBanner() {
    try {
        if (document.getElementById('mieIdbLostBanner')) return;
        const el = document.createElement('div');
        el.id = 'mieIdbLostBanner';
        el.style.cssText = 'position:fixed;left:10px;right:10px;top:calc(env(safe-area-inset-top, 0px) + 10px);z-index:2147483646;background:#b45309;color:#fff;padding:10px 14px;border-radius:12px;font:500 13px/1.6 -apple-system,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.28);';
        el.innerHTML = '⚠️ 数据库连接异常，已用临时模式打开（你的聊天数据没有被删除）。<br>请直接点「重试」；若还不行，彻底划掉 App 或重启手机后再打开即可恢复。'
            + '<div style="margin-top:8px;display:flex;gap:8px;justify-content:flex-end;">'
            + '<button id="mieIdbLostRetry" style="border:0;border-radius:999px;padding:5px 14px;background:#fff;color:#b45309;font:600 13px -apple-system,system-ui,sans-serif;">重试</button>'
            + '<button id="mieIdbLostClose" style="border:0;border-radius:999px;padding:5px 14px;background:rgba(255,255,255,.22);color:#fff;font:600 13px -apple-system,system-ui,sans-serif;">知道了</button>'
            + '</div>';
        document.body.appendChild(el);
        const retry = document.getElementById('mieIdbLostRetry');
        if (retry) retry.onclick = () => { try { if (typeof _mieIdbClearReload === 'function') _mieIdbClearReload(); } catch (e) { } location.reload(); };
        const close = document.getElementById('mieIdbLostClose');
        if (close) close.onclick = () => el.remove();
    } catch (e) { }
}

document.addEventListener('DOMContentLoaded', () => {
    try { window.__mieBootStage = 'DOM就绪，准备初始化数据库'; } catch (e) { }
    try { initDatabase(); } catch (e) { console.error('[initDatabase] 失败:', e); }
    try { window.__mieBootStage = '数据库已初始化，开始 init()'; } catch (e) { }
    init().then(() => {
        window.__mieBooted = true;
        try {
            if (window.AMode) {
                window.AMode.init();
            }
        } catch (e) { console.error('[AMode] init failed:', e); }
        try {
            if (window.CMode) {
                window.CMode.init();
            }
        } catch (e) { console.error('[CMode] init failed:', e); }
        // 外来备份动态提示迁移（转换备份的"发动态"提示还原到动态页，聊天框不再出现）
        try {
            if (window.migrateForeignMomentPrompts) window.migrateForeignMomentPrompts();
        } catch (e) { console.error('[moment-migrate] failed:', e); }
        // 世界书结构归一化：备份导入的游离条目自动整理成世界书（App 启动时兜底执行一次）
        try {
            if (window.migrateWorldBookCategories) window.migrateWorldBookCategories().catch(e => console.error('[worldbook-migrate] failed:', e));
        } catch (e) { console.error('[worldbook-migrate] failed:', e); }
        try {
            if (window.KeepAliveManager) {
                window.KeepAliveManager.init(Boolean(db.apiSettings && db.apiSettings.keepAliveEnabled));
            }
        } catch (e) { console.error('[KeepAlive] 初始化失败:', e); }
        try { window.__mieBootStage = '启动完成'; } catch (e) { }
        window.__mieBootErrorShown = false;   // 已经启动成功：之前残留的报错/超时浮层一律清掉
        removeLoading();
        if (window.__mieIdbLost) showIdbLostBanner();
    }).catch(err => {
        console.error('[init] 失败:', err);
        try {
            if (window.mieShowBootError) window.mieShowBootError('init 失败', (err && (err.stack || err.message)) || String(err));
        } catch (e2) { /* ignore */ }
        // 注意：这里不能 removeLoading()，否则会把刚显示的报错浮层删掉、只剩白屏
        try { document.documentElement.classList.remove('a-boot'); } catch (e3) { /* ignore */ }
        removeLoading();
    });
});

/* === 全局救援手势（已移除：5次快速点击清空弹窗不再需要） ===
// === 全局救援手势 (三击清空全局CSS) ===
// 将变量提升到顶层，防止混淆器错误处理闭包作用域
let globalRescueClickCount = 0;
let globalRescueLastClickTime = 0;

function setupGlobalRescueGesture() {
    const CLICK_TIMEOUT = 400; // 400ms 间隔

    document.addEventListener('click', (e) => {
        const now = Date.now();
        const gap = now - globalRescueLastClickTime;
        
        if (gap < CLICK_TIMEOUT) {
            globalRescueClickCount++;
        } else {
            globalRescueClickCount = 1;
        }
        
        
        globalRescueLastClickTime = now;

        if (globalRescueClickCount === 5) {
            console.log('[GlobalGesture] Triggering rescue panel!');
            showGlobalRescuePanel();
            globalRescueClickCount = 0;
        }
    }, true); // 使用捕获阶段，确保尽早触发
}

function showGlobalRescuePanel() {
    // 防止重复创建
    if (document.getElementById('global-rescue-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'global-rescue-panel';
    panel.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(0,0,0,0.85); z-index: 999999;
        display: flex; flex-direction: column;
        justify-content: center; align-items: center;
        backdrop-filter: blur(5px);
    `;

    panel.innerHTML = `
        <div style="background: #fff; width: 85%; max-width: 320px; border-radius: 16px; padding: 25px; text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">
            <div style="width: 60px; height: 60px; background: #ffebee; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 15px;">
                <svg style="width: 32px; height: 32px; color: #d32f2f;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
            </div>
            <h3 style="margin: 0 0 10px; color: #333; font-size: calc(18px * var(--app-font-scale, 1));">全局样式救援</h3>
            <p style="margin: 0 0 20px; color: #666; font-size: calc(14px * var(--app-font-scale, 1)); line-height: 1.5;">
                检测到您快速点击了五次屏幕。<br>
                如果因为错误的全局 CSS 导致界面错乱，您可以在这里一键清空。
            </p>
            <div style="display: flex; flex-direction: column; gap: 10px;">
                <button id="rescue-clear-btn" style="background: #d32f2f; color: #fff; border: none; padding: 12px; border-radius: 10px; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer;">清空全局 CSS</button>
                <button id="rescue-cancel-btn" style="background: #f5f5f5; color: #666; border: none; padding: 12px; border-radius: 10px; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer;">取消</button>
            </div>
        </div>
    `;

    document.body.appendChild(panel);

    document.getElementById('rescue-clear-btn').onclick = async () => {
        if (confirm('确定要清空全局 CSS 吗？此操作不可撤销。')) {
            db.globalCss = '';
            await saveData();
            applyGlobalCss('');
            // 更新设置页面的文本框（如果存在）
            const textarea = document.getElementById('global-beautification-css');
            if (textarea) textarea.value = '';
            
            showToast('全局 CSS 已清空，界面应已恢复正常。');
            panel.remove();
        }
    };

    document.getElementById('rescue-cancel-btn').onclick = () => {
        panel.remove();
    };
}
*/ /* end removed rescue gesture */
