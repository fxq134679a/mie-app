// --- 个性化与外观设置逻辑 ---

// === 开屏动画设置 ===
const MIE_SPLASH_CONFIG_KEY = 'mie_splash_config_v1';
const MIE_SPLASH_DEFAULT_MS = 7000;

// 默认文案来自 mist-splash/quotes.js（宿主也加载了这份文件）
function getMieSplashDefaults() {
    const d = (typeof window !== 'undefined' && window.MistSplashDefaults) || {};
    return {
        quotes: Array.isArray(d.quotes) && d.quotes.length
            ? d.quotes.slice()
            : ['起雾了。\n你在玻璃那边，我在这边。'],
        introEn: typeof d.introEn === 'string' ? d.introEn : 'TOUCH THE GLASS.',
        introCn: typeof d.introCn === 'string' ? d.introCn : '用手指擦开这层雾。',
        title: typeof d.title === 'string' ? d.title : 'Mist'
    };
}

function readMieSplashRawConfig() {
    let cfg = {};
    try { cfg = JSON.parse(localStorage.getItem(MIE_SPLASH_CONFIG_KEY) || '{}') || {}; } catch (e) { }
    return cfg && typeof cfg === 'object' ? cfg : {};
}

function getMieSplashConfig() {
    const cfg = readMieSplashRawConfig();
    let ms = Number(cfg.durationMs);
    if (!Number.isFinite(ms)) ms = MIE_SPLASH_DEFAULT_MS;
    ms = Math.max(3000, Math.min(20000, ms));
    return {
        enabled: cfg.enabled !== false,
        durationMs: ms,
        stayUntilEnter: cfg.stayUntilEnter === true,
        bg: typeof cfg.bg === 'string' ? cfg.bg : '',
        // null 表示没自定义，界面回退到默认文案
        quotes: Array.isArray(cfg.quotes)
            ? cfg.quotes.filter(q => typeof q === 'string' && q.trim()).map(q => q.replace(/\r/g, '').trim())
            : null,
        introEn: typeof cfg.introEn === 'string' ? cfg.introEn : null,
        introCn: typeof cfg.introCn === 'string' ? cfg.introCn : null,
        title: typeof cfg.title === 'string' ? cfg.title : null,
        revealColor: (typeof cfg.revealColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.revealColor.trim())) ? cfg.revealColor.trim() : '',
        // 锁屏时钟（液态玻璃）
        clockOn: cfg.clockOn === true,
        rippleOn: cfg.rippleOn === true,
        // 开屏样式：ripple（涟漪，默认）/ ios7（iOS 7 锁屏）/ rain（雨滴玻璃）
        splashStyle: cfg.splashStyle === 'ios7' ? 'ios7' : (cfg.splashStyle === 'rain' ? 'rain' : 'ripple'),
        clockColor: (typeof cfg.clockColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.clockColor.trim())) ? cfg.clockColor.trim().toUpperCase() : ''
    };
}

function saveMieSplashConfig(patch) {
    // 用原始配置合并，避免只改时长时把文字等字段弄丢
    const next = Object.assign(readMieSplashRawConfig(), patch);
    // 样式二（锦鲤涟漪）已下线，顺手清掉残留字段
    delete next.style;
    delete next.koiTone;
    try {
        localStorage.setItem(MIE_SPLASH_CONFIG_KEY, JSON.stringify(next));
        return true;
    } catch (e) {
        console.error('[Splash] 保存失败', e);
        showToast('保存失败：背景图可能太大');
        return false;
    }
}

function refreshMieSplashBgPreview() {
    const el = document.getElementById('splash-bg-preview');
    if (!el) return;
    const cfg = getMieSplashConfig();
    const fallback = cfg.splashStyle === 'rain' ? 'rain-splash/default-bg-thumb.jpg' : 'mist-splash/mist.webp';
    el.style.backgroundImage = `url("${cfg.bg || fallback}")`;
}

// === 擦开底色（划开后显现文字的那层背景颜色） ===
const MIE_SPLASH_REVEAL_PRESETS = [
    { hex: '',        name: '默认蓝' },
    { hex: '#b8d8f0', name: '浅蓝' },
    { hex: '#ffffff', name: '白' },
    { hex: '#f8cede', name: '浅粉' },
    { hex: '#f4a7b9', name: '粉' },
    { hex: '#ffe3a3', name: '暖黄' },
    { hex: '#bfe3c0', name: '浅绿' },
    { hex: '#2d2d2d', name: '黑' }
];

function refreshSplashRevealUI() {
    const box = document.getElementById('splash-reveal-swatches');
    if (!box) return;
    const cfg = getMieSplashConfig();
    const cur = (cfg.revealColor || '').toUpperCase();
    box.innerHTML = '';

    const mkSwatch = (hex, title, isCustom) => {
        const HEX = (hex || '').toUpperCase();
        const selected = isCustom
            ? (cur && !MIE_SPLASH_REVEAL_PRESETS.some(p => p.hex.toUpperCase() === cur))
            : (HEX === cur);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'splash-reveal-swatch' + (selected ? ' selected' : '');
        b.title = title;
        if (hex) b.dataset.color = hex; else b.dataset.color = '';
        b.style.cssText = 'width:32px;height:32px;border-radius:50%;cursor:pointer;padding:0;' +
            'border:2px solid ' + (selected ? '#000' : 'rgba(0,0,0,0.12)') + ';' +
            'box-shadow:' + (selected ? '0 0 0 2px rgba(0,0,0,0.14)' : 'none') + ';' +
            'background:' + (hex || '#092161') + ';transition:border-color .15s, box-shadow .15s;';
        return b;
    };

    MIE_SPLASH_REVEAL_PRESETS.forEach(p => box.appendChild(mkSwatch(p.hex, p.name, false)));

    // 自定义取色
    const custom = mkSwatch('', '自定义', true);
    custom.dataset.custom = '1';
    custom.style.background = 'conic-gradient(#ff5a5a,#ffb84d,#ffe14d,#6bd06b,#4da6ff,#a56bff,#ff5a5a)';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.id = 'splash-reveal-custom';
    colorInput.value = cur || '#092161';
    colorInput.style.cssText = 'position:absolute;opacity:0;width:0;height:0;pointer-events:none;';
    custom.style.position = 'relative';
    custom.appendChild(colorInput);
    box.appendChild(custom);
}

// === 锁屏时钟（液态玻璃） ===
const MIE_SPLASH_CLOCK_PRESETS = [
    { hex: '',        name: '玻璃白' },
    { hex: '#ffffff', name: '纯白' },
    { hex: '#2d2d2d', name: '黑' },
    { hex: '#f4a7b9', name: '粉' },
    { hex: '#719AE0', name: '蓝' },
    { hex: '#d9a441', name: '金' },
    { hex: '#a56bff', name: '紫' },
    { hex: '#6bd06b', name: '绿' }
];

function refreshSplashClockUI() {
    const box = document.getElementById('splash-clock-swatches');
    if (!box) return;
    const cfg = getMieSplashConfig();
    const cur = (cfg.clockColor || '').toUpperCase();
    box.innerHTML = '';

    const mkSwatch = (hex, title, isCustom) => {
        const HEX = (hex || '').toUpperCase();
        const selected = isCustom
            ? (cur && !MIE_SPLASH_CLOCK_PRESETS.some(p => p.hex.toUpperCase() === cur))
            : (HEX === cur);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'splash-clock-swatch' + (selected ? ' selected' : '');
        b.title = title;
        b.dataset.color = hex || '';
        b.style.cssText = 'width:32px;height:32px;border-radius:50%;cursor:pointer;padding:0;' +
            'border:2px solid ' + (selected ? '#000' : 'rgba(0,0,0,0.12)') + ';' +
            'box-shadow:' + (selected ? '0 0 0 2px rgba(0,0,0,0.14)' : 'none') + ';' +
            'background:' + (hex || 'linear-gradient(180deg,#fff 8%,rgba(255,255,255,.5) 55%,#fff 100%)') + ';' +
            'transition:border-color .15s, box-shadow .15s;';
        return b;
    };

    MIE_SPLASH_CLOCK_PRESETS.forEach(p => box.appendChild(mkSwatch(p.hex, p.name, false)));

    // 自定义取色
    const custom = mkSwatch('', '自定义', true);
    custom.dataset.custom = '1';
    custom.style.background = 'conic-gradient(#ff5a5a,#ffb84d,#ffe14d,#6bd06b,#4da6ff,#a56bff,#ff5a5a)';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.id = 'splash-clock-custom';
    colorInput.value = cur || '#ffffff';
    colorInput.style.cssText = 'position:absolute;opacity:0;width:0;height:0;pointer-events:none;';
    custom.style.position = 'relative';
    custom.appendChild(colorInput);
    box.appendChild(custom);
}

function updateSplashClockGroupUI() {
    const cfg = getMieSplashConfig();
    const colorGroup = document.getElementById('splash-clock-color-group');
    if (colorGroup) colorGroup.style.display = cfg.clockOn ? '' : 'none';
}

// 开屏样式切换：涟漪 / iOS 7 / 雨滴玻璃
function refreshSplashStyleUI() {
    const cfg = getMieSplashConfig();
    const style = cfg.splashStyle === 'ios7' ? 'ios7' : (cfg.splashStyle === 'rain' ? 'rain' : 'ripple');
    document.querySelectorAll('#splash-style-seg .splash-style-btn').forEach(btn => {
        const on = btn.dataset.style === style;
        btn.style.background = on ? '#fff' : 'transparent';
        btn.style.color = on ? '#111' : '#888';
        btn.style.boxShadow = on ? '0 1px 4px rgba(0,0,0,0.16)' : 'none';
    });
    const only = document.getElementById('splash-ripple-only');
    if (only) only.style.display = style === 'ripple' ? '' : 'none';
    const tip = document.getElementById('splash-duration-tip');
    if (tip) {
        tip.textContent = style === 'ios7'
            ? '到时间后自动淡出；点开屏上的「slide to unlock」可提前进入'
            : (style === 'rain'
                ? '到时间后自动淡出；轻触开屏玻璃可提前进入'
                : '到时间后自动淡出；点开屏上的 ENTER 可提前结束');
    }
}

function fillMieSplashTextInputs() {
    const cfg = getMieSplashConfig();
    const defaults = getMieSplashDefaults();
    const quotesEl = document.getElementById('splash-quotes-input');
    const enEl = document.getElementById('splash-intro-en');
    const cnEl = document.getElementById('splash-intro-cn');
    const titleEl = document.getElementById('splash-title-input');
    if (quotesEl) quotesEl.value = (cfg.quotes && cfg.quotes.length ? cfg.quotes : defaults.quotes).join('\n\n');
    if (enEl) enEl.value = cfg.introEn === null ? defaults.introEn : cfg.introEn;
    if (cnEl) cnEl.value = cfg.introCn === null ? defaults.introCn : cfg.introCn;
    if (titleEl) titleEl.value = cfg.title === null ? defaults.title : cfg.title;
}

// 返回 false 表示校验没过（预览按钮会因此中止）
function saveMieSplashTextFromUI(silent) {
    const quotesEl = document.getElementById('splash-quotes-input');
    if (!quotesEl) return true;

    const quotes = quotesEl.value
        .replace(/\r/g, '')
        .split(/\n\s*\n/)
        .map(s => s.trim())
        .filter(Boolean);

    if (!quotes.length) {
        if (!silent) showToast('至少保留一段开屏文字');
        return false;
    }
    if (quotes.length > 12) {
        if (!silent) showToast('最多 12 段，合并一下吧');
        return false;
    }
    if (quotes.some(q => q.length > 240)) {
        if (!silent) showToast('每段最多 240 字');
        return false;
    }
    if (quotes.join('').length > 1000) {
        if (!silent) showToast('文字总长度太长了，删减一些吧');
        return false;
    }

    const enEl = document.getElementById('splash-intro-en');
    const cnEl = document.getElementById('splash-intro-cn');
    const titleEl = document.getElementById('splash-title-input');

    const ok = saveMieSplashConfig({
        quotes,
        introEn: enEl ? enEl.value.trim().slice(0, 60) : '',
        introCn: cnEl ? cnEl.value.trim().slice(0, 60) : '',
        title: titleEl ? titleEl.value.trim().slice(0, 16) : ''
    });
    if (ok && !silent) showToast('开屏文字已保存，点“预览开屏”看看');
    return ok;
}

function openMieSplashSettings() {
    const cfg = getMieSplashConfig();
    const toggle = document.getElementById('splash-enabled-toggle');
    const slider = document.getElementById('splash-duration-slider');
    const label = document.getElementById('splash-duration-value');
    const stayToggle = document.getElementById('splash-stay-toggle');
    if (toggle) toggle.checked = cfg.enabled;
    if (slider) slider.value = String(Math.round(cfg.durationMs / 1000));
    if (label) label.textContent = Math.round(cfg.durationMs / 1000) + ' 秒';
    if (stayToggle) stayToggle.checked = cfg.stayUntilEnter;
    updateSplashDurationUI(cfg.stayUntilEnter);
    const clockToggle = document.getElementById('splash-clock-toggle');
    if (clockToggle) clockToggle.checked = cfg.clockOn;
    const rippleToggle = document.getElementById('splash-ripple-toggle');
    if (rippleToggle) rippleToggle.checked = cfg.rippleOn;
    updateSplashClockGroupUI();
    refreshSplashStyleUI();
    fillMieSplashTextInputs();
    refreshMieSplashBgPreview();
    refreshSplashRevealUI();
    refreshSplashClockUI();
    const modal = document.getElementById('splash-settings-modal');
    if (modal) modal.classList.add('visible');
}

function updateSplashDurationUI(stayOn) {
    const slider = document.getElementById('splash-duration-slider');
    const label = document.getElementById('splash-duration-value');
    const durationGroup = slider ? slider.closest('.form-group') : null;
    if (stayOn) {
        if (slider) slider.disabled = true;
        if (label) label.textContent = '—';
        if (durationGroup) durationGroup.style.opacity = '0.45';
    } else {
        if (slider) slider.disabled = false;
        if (durationGroup) durationGroup.style.opacity = '';
    }
}


const DEFAULT_HOME_WALLPAPER = 'https://i.postimg.cc/W4Z9R9x4/ins-1.jpg';

function refreshIconWallpaperUI() {
    const preview = document.getElementById('wallpaper-preview');
    if (!preview) return;
    const url = db.wallpaper || '';
    preview.style.backgroundImage = url ? `url("${url}")` : '';
    preview.classList.toggle('is-empty', !url);
    const state = document.getElementById('wallpaper-state');
    if (state) state.textContent = (url && url !== DEFAULT_HOME_WALLPAPER) ? '已自定义壁纸' : '默认壁纸';
}

async function handleWallpaperFile(file) {
    if (!file) return;
    try {
        showToast('正在处理壁纸...');
        const r = await compressImage(file, {quality: 0.85, maxWidth: 1080, maxHeight: 1920});
        db.wallpaper = r;
        applyWallpaper(r);
        refreshIconWallpaperUI();
        await saveData();
        showToast('主屏幕壁纸已更新');
    } catch (error) {
        console.error('壁纸处理失败', error);
        showToast('壁纸压缩失败，请换一张图片重试');
    }
}

async function resetHomeWallpaper() {
    db.wallpaper = DEFAULT_HOME_WALLPAPER;
    applyWallpaper(DEFAULT_HOME_WALLPAPER);
    refreshIconWallpaperUI();
    await saveData();
    showToast('已恢复默认壁纸');
}

// 兼容旧调用：壁纸输入框改用全局委托事件，这里只刷新预览
function setupWallpaperApp() {
    refreshIconWallpaperUI();
}

function setupCustomizeApp() {
    const customizeForm = document.getElementById('customize-form');
    
    document.body.addEventListener('click', async (e) => {
        const target = e.target;

        // 全局 CSS 美化标题右侧：月亮（夜间预设）/ 太阳（日间预设）选择器
        if (!target.closest('#global-css-theme-picker') && !target.closest('#global-css-night-preset-btn') && !target.closest('#global-css-day-preset-btn')) {
            if (typeof closeGlobalCssThemePresetPicker === 'function') closeGlobalCssThemePresetPicker();
        }
        if (target.closest('#global-css-night-preset-btn')) {
            if (typeof openGlobalCssThemePresetPicker === 'function') openGlobalCssThemePresetPicker('night');
            return;
        }
        if (target.closest('#global-css-day-preset-btn')) {
            if (typeof openGlobalCssThemePresetPicker === 'function') openGlobalCssThemePresetPicker('day');
            return;
        }

        const header = target.closest('.collapsible-header');
        if (header) {
            const section = header.closest('.collapsible-section');
            if (section) {
                section.classList.toggle('open');
                return; 
            }
        }

        const linkBtn = target.closest('.icg-link-btn');
        if (linkBtn) {
            openIconUrlEditor(linkBtn.dataset.id);
            return;
        }

        const resetBtn = target.closest('.reset-icon-btn');
        if (resetBtn) {
            const iconId = resetBtn.dataset.id;
            if (db.customIcons) {
                delete db.customIcons[iconId];
            }
            await saveData();
            renderCustomizeForm();
            setupHomeScreen();
            showToast('图标已重置');
        }

        if (target.matches('#apply-global-css-now-btn')) {
            const textarea = document.getElementById('global-beautification-css');
            const newCss = textarea.value;
            db.globalCss = newCss;
            if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss(); else applyGlobalCss(newCss);
            await saveData();
            showToast('全局样式已应用');
        }

        // 重置按钮的直绑在 chat_list_bg 的设置页里，从美化 APP 打开时没人绑 → 委托兜底
        if (target.matches('#global-css-reset-btn')) {
            const textarea = document.getElementById('global-beautification-css');
            if (textarea) textarea.value = '';
            db.globalCss = '';
            if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss(); else applyGlobalCss('');
            await saveData();
            showToast('全局样式已重置');
        }
        
        if (target.matches('#global-css-apply-btn')) {
            const select = document.getElementById('global-css-preset-select');
            const presetName = select.value;
            if (!presetName) return showToast('请选择一个预设');
            const preset = db.globalCssPresets.find(p => p.name === presetName);
            if (preset) {
                const textarea = document.getElementById('global-beautification-css');
                textarea.value = preset.css;
                db.globalCss = preset.css;
                if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss(); else applyGlobalCss(preset.css);
                saveData();
                showToast('全局CSS预设已应用');
            }
        }
        
        if (target.matches('#global-css-save-btn')) {
            const textarea = document.getElementById('global-beautification-css');
            const css = textarea.value.trim();
            if (!css) return showToast('CSS内容为空，无法保存');
            const name = prompt('请输入此预设的名称（同名将覆盖）:');
            if (!name) return;
            if (!db.globalCssPresets) db.globalCssPresets = [];
            const existingIndex = db.globalCssPresets.findIndex(p => p.name === name);
            if (existingIndex > -1) {
                db.globalCssPresets[existingIndex].css = css;
            } else {
                db.globalCssPresets.push({ name, css });
            }
            saveData();
            populateGlobalCssPresetSelect();
            if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss();
            if (typeof refreshGlobalCssThemeButtons === 'function') refreshGlobalCssThemeButtons();
            showToast('全局CSS预设已保存');
        }
        
        if (target.matches('#global-css-manage-btn')) {
            openGlobalCssManageModal();
        }

        if (target.matches('#notif-css-apply-btn')) {
            const ta = document.getElementById('notif-css-editor');
            applyNotificationCss(ta ? ta.value : '', true);
            showToast('通知栏样式已应用');
            return;
        }

        if (target.matches('#notif-css-save-btn')) {
            saveNotificationCssPreset();
            return;
        }

        if (target.matches('#notif-css-manage-btn')) {
            openNotificationCssManageModal();
            return;
        }

        if (target.matches('#notif-css-reset-btn')) {
            resetNotificationCss();
            return;
        }

        if (target.closest('#font-lib-journal-btn')) {
            openRoleFontModal('journal');
            return;
        }

        if (target.closest('#font-lib-note-btn')) {
            openRoleFontModal('note');
            return;
        }
        
        if (target.matches('#apply-font-btn')) {
            const fontUrl = document.getElementById('customize-font-url').value.trim();
            if (fontUrl.startsWith('[本地字体] ')) {
                const presetName = fontUrl.replace('[本地字体] ', '');
                applyFontPreset(presetName);
            } else {
                db.fontUrl = fontUrl;
                await saveData();
                applyGlobalFont(fontUrl, false);
                showToast('新字体已应用！');
            }
        }
        
        if (target.matches('#restore-font-btn')) {
            document.getElementById('customize-font-url').value = '';
            db.fontUrl = '';
            await saveData();
            applyGlobalFont('', false);
            showToast('已恢复默认字体！');
        }

        if (target.matches('#font-apply-preset-btn')) {
            const select = document.getElementById('font-preset-select');
            const presetName = select.value;
            if (!presetName) return showToast('请选择一个预设');
            applyFontPreset(presetName);
        }
        
        if (target.matches('#font-save-preset-btn')) {
            saveCurrentFontAsPreset();
        }
        
        if (target.matches('#font-manage-presets-btn')) {
            openFontManageModal();
        }

        if (target.matches('#icon-apply-preset-btn')) {
            const select = document.getElementById('icon-preset-select');
            const presetName = select.value;
            if (!presetName) return showToast('请选择一个预设');
            applyIconPreset(presetName);
        }

        if (target.matches('#icon-save-preset-btn')) {
            saveCurrentIconsAsPreset();
        }

        if (target.matches('#icon-manage-presets-btn')) {
            openIconManageModal();
        }

        if (target.closest('#wallpaper-reset-btn')) {
            await resetHomeWallpaper();
            return;
        }

        if (target.closest('.icg-wallpaper-preview') || target.closest('.icg-wallpaper-change')) {
            const wpInput = document.getElementById('wallpaper-upload');
            if (wpInput) wpInput.click();
            return;
        }

        // === 开屏动画设置 ===
        if (target.closest && target.closest('#splash-style-seg .splash-style-btn')) {
            const btn = target.closest('#splash-style-seg .splash-style-btn');
            const rawStyle = btn.dataset.style;
            const nextStyle = rawStyle === 'ios7' ? 'ios7' : (rawStyle === 'rain' ? 'rain' : 'ripple');
            if (!saveMieSplashConfig({ splashStyle: nextStyle })) return;
            refreshSplashStyleUI();
            refreshMieSplashBgPreview();
            showToast(nextStyle === 'ios7' ? '已切换为 iOS 7 样式' : (nextStyle === 'rain' ? '已切换为雨滴玻璃样式' : '已切换为涟漪样式'));
            return;
        }

        if (target.matches('#splash-preview-btn')) {
            // 先把当前文字/滑块/开关写进去，预览才和下次打开一致
            const previewStyle = getMieSplashConfig().splashStyle;
            if (previewStyle === 'ripple' && !saveMieSplashTextFromUI(true)) return;
            const slider = document.getElementById('splash-duration-slider');
            const toggle = document.getElementById('splash-enabled-toggle');
            const clockToggle = document.getElementById('splash-clock-toggle');
            const rippleToggle = document.getElementById('splash-ripple-toggle');
            saveMieSplashConfig({
                durationMs: (Number(slider && slider.value) || 7) * 1000,
                enabled: toggle ? toggle.checked : true,
                clockOn: clockToggle ? clockToggle.checked : false,
                rippleOn: rippleToggle ? rippleToggle.checked : false
            });
            // 不关设置弹窗：开屏遮罩在它上面，淡出后正好回到设置界面继续调
            if (window.mieSplash && typeof window.mieSplash.preview === 'function') {
                window.mieSplash.preview();
            } else {
                showToast('预览仅在应用内可用');
            }
        }

        if (target.matches('#splash-save-text-btn')) {
            saveMieSplashTextFromUI(false);
        }

        if (target.matches('#splash-reset-text-btn')) {
            if (!saveMieSplashConfig({ quotes: null, introEn: null, introCn: null, title: null })) return;
            fillMieSplashTextInputs();
            showToast('已恢复默认文字');
        }

        if (target.matches('#splash-reset-bg-btn')) {
            if (!saveMieSplashConfig({ bg: '' })) return;
            refreshMieSplashBgPreview();
            showToast('已恢复默认背景');
        }

        // 擦开底色：色板 / 自定义 / 恢复默认
        if (target.matches('.splash-reveal-swatch')) {
            if (target.dataset.custom === '1') {
                const ci = document.getElementById('splash-reveal-custom');
                if (ci) ci.click();
                return;
            }
            if (!saveMieSplashConfig({ revealColor: target.dataset.color || '' })) return;
            refreshSplashRevealUI();
            showToast(target.dataset.color ? '擦开底色已更新' : '已恢复默认擦开底色');
            return;
        }
        if (target.matches('#splash-reset-reveal-btn')) {
            if (!saveMieSplashConfig({ revealColor: '' })) return;
            refreshSplashRevealUI();
            showToast('已恢复默认擦开底色');
        }

        // 锁屏时钟：色板 / 自定义 / 恢复玻璃白
        if (target.matches('.splash-clock-swatch')) {
            if (target.dataset.custom === '1') {
                const ci = document.getElementById('splash-clock-custom');
                if (ci) ci.click();
                return;
            }
            if (!saveMieSplashConfig({ clockColor: target.dataset.color || '' })) return;
            refreshSplashClockUI();
            showToast(target.dataset.color ? '时钟颜色已更新' : '已恢复玻璃白');
            return;
        }
        if (target.matches('#splash-reset-clock-btn')) {
            if (!saveMieSplashConfig({ clockColor: '' })) return;
            refreshSplashClockUI();
            showToast('已恢复玻璃白');
        }
    });

    document.body.addEventListener('input', async (e) => {
        const target = e.target;

        if (target.matches('.icon-upload-input')) return;
        if (target.dataset.widgetPart) {
            const part = target.dataset.widgetPart;
            const prop = target.dataset.widgetProp;
            const newValue = target.value.trim();

            if (prop) { 
                db.homeWidgetSettings[part][prop] = newValue;
            } else { 
                db.homeWidgetSettings[part] = newValue;
            }
            await saveData();
            setupHomeScreen();
        }
    });

    document.body.addEventListener('input', async (e) => {
        if (e.target.id !== 'splash-duration-slider') return;
        const label = document.getElementById('splash-duration-value');
        if (label) label.textContent = e.target.value + ' 秒';
    });

    document.body.addEventListener('change', async (e) => {
        // === 通知栏美化：导入 TXT / CSS ===
        if (e.target.id === 'notif-css-file') {
            if (typeof handleNotificationCssFile === 'function') handleNotificationCssFile(e.target.files[0]);
            return;
        }

        // 选择预设即加载（同气泡美化的选择预设操作）
        if (e.target.id === 'notif-css-preset-select' && e.target.value) {
            if (typeof loadNotificationCssPreset === 'function') loadNotificationCssPreset(e.target.value);
            return;
        }

        // === 字体库 ===
        if (e.target.id === 'lib-font-upload') {
            const files = Array.from(e.target.files || []);
            if (!files.length) { e.target.value = ''; return; }

            const validTypes = ['font/ttf', 'font/woff', 'font/woff2', 'font/otf'];
            const validExtensions = ['.ttf', '.woff', '.woff2', '.otf'];
            const presets = _getFontPresets();
            const added = [];
            const skipped = [];
            const stamp = Date.now();
            const total = files.length;

            try {
                showToast(total > 1 ? `正在处理 ${total} 个字体文件…` : '正在处理字体文件...');

                /* 一次可以选多个：逐个处理，谁的格式不认识就跳过谁，别一个坏文件把整批带崩 */
                for (let i = 0; i < total; i++) {
                    const file = files[i];
                    const fileExt = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
                    if (!validTypes.includes(file.type) && !validExtensions.includes(fileExt)) {
                        skipped.push(file.name);
                        continue;
                    }
                    try {
                        const presetId = 'font_' + stamp + '_' + i;
                        const fontFamily = 'CustomFont_' + stamp + '_' + i;

                        await dexieDB.customFonts.put(await (window.MieFontStore ? MieFontStore.put(presetId, file) : { id: presetId, file: file, timestamp: Date.now() }));

                        const presetName = (file.name.replace(/\.[^.]+$/, '') || '').trim() || ('自定义字体' + (total > 1 ? ' ' + (i + 1) : ''));
                        const newPreset = { id: presetId, name: presetName, isCustom: true, fontFamily: fontFamily };
                        const existIdx = presets.findIndex(p => p.name === presetName);
                        if (existIdx >= 0) {
                            // 同名覆盖：旧预设若是本地上传，顺带清掉旧字体文件
                            const old = presets[existIdx];
                            if (old.isCustom && old.id) { try { await dexieDB.customFonts.delete(old.id); if (window.MieFontStore) MieFontStore.remove(old.id); } catch (err) { /* 忽略 */ } }
                            presets[existIdx] = newPreset;
                        } else {
                            presets.push(newPreset);
                        }

                        // 懒加载：上传只存文件，不在这里把字体读进内存，等真正选用了再加载
                        added.push(presetName);
                    } catch (err) {
                        console.error('字体上传失败:', file && file.name, err);
                        skipped.push(file ? file.name : '未知文件');
                    }
                }

                if (added.length) {
                    _saveFontPresets(presets);
                    populateFontLibSelects();
                }

                if (added.length === 0) {
                    showToast('字体上传失败，请确认是 ttf / woff / woff2 / otf 文件');
                } else if (added.length === 1 && skipped.length === 0) {
                    showToast('「' + added[0] + '」已保存到字体库');
                } else {
                    showToast(`已添加 ${added.length} 个字体` + (skipped.length ? `，${skipped.length} 个格式不支持已跳过` : ''));
                }
            } catch (error) {
                console.error('字体上传失败:', error);
                showToast('字体上传失败，请重试');
            } finally {
                e.target.value = '';
            }
            return;
        }

        if (e.target.id === 'font-lib-global-select') {
            const name = e.target.value;
            if (!name) {
                db.fontUrl = '';
                await saveData();
                applyGlobalFont('', false);
                showToast('已恢复默认字体');
            } else {
                await applyFontPreset(name);
            }
            populateFontLibSelects();
            return;
        }

        // === 开屏动画设置 ===
        if (e.target.id === 'splash-duration-slider') {
            saveMieSplashConfig({ durationMs: (Number(e.target.value) || 7) * 1000 });
            return;
        }

        if (e.target.id === 'splash-enabled-toggle') {
            saveMieSplashConfig({ enabled: e.target.checked });
            showToast(e.target.checked ? '打开应用时会显示开屏动画' : '已关闭开屏动画');
            return;
        }

        if (e.target.id === 'splash-stay-toggle') {
            saveMieSplashConfig({ stayUntilEnter: e.target.checked });
            updateSplashDurationUI(e.target.checked);
            showToast(e.target.checked ? '开屏将一直显示，直到点击 ENTER' : '已恢复自动倒计时');
            return;
        }

        if (e.target.id === 'splash-reveal-custom') {
            const hex = (e.target.value || '').toUpperCase();
            if (/^#[0-9A-F]{6}$/.test(hex) && saveMieSplashConfig({ revealColor: hex })) {
                refreshSplashRevealUI();
                showToast('擦开底色已更新');
            }
            return;
        }

        if (e.target.id === 'splash-clock-toggle') {
            saveMieSplashConfig({ clockOn: e.target.checked });
            updateSplashClockGroupUI();
            showToast(e.target.checked ? '开屏会显示锁屏时钟，点「预览开屏」看看' : '已关闭锁屏时钟');
            return;
        }

        if (e.target.id === 'splash-ripple-toggle') {
            saveMieSplashConfig({ rippleOn: e.target.checked });
            showToast(e.target.checked ? '已开启水波纹特效' : '已关闭水波纹特效');
            return;
        }

        if (e.target.id === 'splash-clock-custom') {
            const hex = (e.target.value || '').toUpperCase();
            if (/^#[0-9A-F]{6}$/.test(hex) && saveMieSplashConfig({ clockColor: hex })) {
                refreshSplashClockUI();
                showToast('时钟颜色已更新');
            }
            return;
        }

        if (e.target.id === 'splash-bg-upload') {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            if (!file.type.startsWith('image/')) {
                showToast('请选择图片文件');
                e.target.value = '';
                return;
            }
            try {
                showToast('正在处理图片...');
                const dataUrl = await compressImage(file, { quality: 0.82, maxWidth: 900, maxHeight: 1800 });
                // localStorage 一般只有 5MB，超了就别写，避免把别的配置撑坏
                if (dataUrl.length > 1.6 * 1024 * 1024) {
                    showToast('图片太大了，换一张小一点的吧');
                } else if (saveMieSplashConfig({ bg: dataUrl })) {
                    refreshMieSplashBgPreview();
                    showToast('背景图已更新，点“预览开屏”看看');
                }
            } catch (error) {
                console.error('[Splash] 背景处理失败', error);
                showToast('图片处理失败，请重试');
            } finally {
                e.target.value = '';
            }
            return;
        }

        if (e.target.id === 'local-font-upload') {
            const file = e.target.files[0];
            if (!file) return;
            
            const validTypes = ['font/ttf', 'font/woff', 'font/woff2', 'font/otf'];
            const validExtensions = ['.ttf', '.woff', '.woff2', '.otf'];
            const fileExt = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
            
            if (!validTypes.includes(file.type) && !validExtensions.includes(fileExt)) {
                showToast('不支持的字体格式，请上传 ttf, woff, woff2 或 otf 文件');
                e.target.value = '';
                return;
            }

            try {
                showToast('正在处理字体文件...');
                const presetId = 'font_' + Date.now();
                const fontFamily = 'CustomFont_' + Date.now();
                
                await dexieDB.customFonts.put(await (window.MieFontStore ? MieFontStore.put(presetId, file) : { id: presetId, file: file, timestamp: Date.now() }));

                const presetName = file.name.substring(0, file.name.lastIndexOf('.'));
                const newPreset = {
                    id: presetId,
                    name: presetName,
                    isCustom: true,
                    fontFamily: fontFamily
                };

                const presets = _getFontPresets();
                presets.push(newPreset);
                _saveFontPresets(presets);
                populateFontPresetSelect();
                
                const select = document.getElementById('font-preset-select');
                if (select) {
                    select.value = presetName;
                    await applyFontPreset(presetName);
                }
                
                showToast('本地字体已上传并应用');
            } catch (error) {
                console.error('字体上传失败:', error);
                showToast('字体上传失败，请重试');
            } finally {
                e.target.value = '';
            }
        }

        if (e.target.id === 'wallpaper-upload') {
            const file = e.target.files && e.target.files[0];
            if (file) await handleWallpaperFile(file);
            e.target.value = '';
            return;
        }

        if (e.target.matches('.icon-upload-input')) {
            const file = e.target.files[0];
            if (!file) return;
            const iconId = e.target.dataset.iconId;
            
            try {
                showToast('正在处理图片...');
                const compressedUrl = await compressImage(file, { quality: 0.8, maxWidth: 200, maxHeight: 200 });
                
                if (!db.customIcons) db.customIcons = {};
                db.customIcons[iconId] = compressedUrl;
                
                const previewImg = document.getElementById(`icon-preview-${iconId}`);

                if (previewImg) previewImg.src = compressedUrl;
                syncIconRowState(iconId);
                
                await saveData();
                setupHomeScreen();
                showToast('图标已更新');
            } catch (error) {
                console.error('图标上传失败', error);
                showToast('图片处理失败，请重试');
            } finally {
                e.target.value = null;
            }
        }

        if (e.target.id === 'global-send-sound-url') {
            db.globalSendSound = e.target.value.trim();
            saveData();
        }
        if (e.target.id === 'global-receive-sound-url') {
            db.globalReceiveSound = e.target.value.trim();
            saveData();
        }
        if (e.target.id === 'multi-msg-sound-switch') {
            db.multiMsgSoundEnabled = e.target.checked;
            saveData();
        }
        if (e.target.id === 'global-send-sound-upload' || e.target.id === 'global-receive-sound-upload') {
            const file = e.target.files[0];
            if (!file) return;
            if (file.size > 10 * 1024 * 1024) {
                showToast('文件过大，请限制在 10MB 以内');
                e.target.value = null;
                return;
            }
            const reader = new FileReader();
            reader.onload = async (evt) => {
                const base64 = evt.target.result;
                if (e.target.id === 'global-send-sound-upload') {
                    db.globalSendSound = base64;
                    document.getElementById('global-send-sound-url').value = base64;
                } else {
                    db.globalReceiveSound = base64;
                    document.getElementById('global-receive-sound-url').value = base64;
                }
                await saveData();
                showToast('提示音已上传');
            };
            reader.readAsDataURL(file);
            e.target.value = null;
        }
    });
}

// 角色专属提示音：在「消息提示音」弹窗里统一配置，省去逐个进聊天设置。
// 与 js/modules/chat_ai.js 的取值口径一致 —— charSoundEnabled 打开且填了音才覆盖全局，
// 且多条消息连响在开启专属音时改读 charMultiMsgSound，所以这一行必须一起露出来。
function csEsc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function findCharForSound(cid) {
    const list = (typeof db !== 'undefined' && Array.isArray(db.characters)) ? db.characters : [];
    return list.find(c => String(c.id) === String(cid));
}

// 提示音预设数据层：一条预设 = 一个命名好的音频（兼容旧的 {name, sendSound, receiveSound} 结构）
const SOUND_PLAY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z"/></svg>';

window.SoundCenter = {
    presets() {
        const list = (typeof db !== 'undefined' && Array.isArray(db.soundPresets)) ? db.soundPresets : [];
        return list
            .map(p => ({ name: p && p.name ? String(p.name) : '', url: (p && (p.url || p.sendSound || p.receiveSound)) || '' }))
            .filter(p => p.url);
    },

    persist() {
        saveData();
    },

    // 前缀化的选择器值 → 实际音频地址（不认识的值原样放行，兼容历史数据里的真实 URL）
    resolveSelectValue(v) {
        if (!v) return '';
        if (v === '__custom') return null;
        if (v.indexOf('p:') === 0) {
            const item = this.presets()[parseInt(v.slice(2), 10)];
            return item ? item.url : '';
        }
        return v;
    },

    // 按音频地址反查预设序号；找不到返回 -1
    indexOfUrl(url) {
        if (!url) return -1;
        return this.presets().findIndex(p => p.url === url);
    },

    optionsHTML(currentUrl) {
        const list = this.presets();
        const idx = this.indexOfUrl(currentUrl);
        let html = `<option value=""${!currentUrl ? ' selected' : ''}>不使用（静音）</option>`;
        if (currentUrl && idx < 0) {
            // 历史遗留的自定义 URL：原样保留为一个选项，让用户能选回它
            html += `<option value="${csEsc(currentUrl)}" selected>当前自定义音频</option>`;
        }
        if (!list.length) {
            html += '<option value="" disabled>先到预设库上传一个</option>';
        }
        list.forEach((p, i) => {
            html += `<option value="p:${i}"${i === idx ? ' selected' : ''}>${csEsc(p.name)}</option>`;
        });
        return html;
    },

    selectHTML(currentUrl, attrs) {
        // attrs 里自带 class 时以此为准（角色卡下拉需要挂 cs-snd 标记类），否则默认 ss-select
        const m = /class="([^"]*)"/.exec(attrs || '');
        const cls = m ? m[1] : 'ss-select';
        const rest = (attrs || '').replace(/\s*class="[^"]*"/, '');
        return `<select class="${cls}" ${rest}>${this.optionsHTML(currentUrl)}</select>`;
    },

    test(url) {
        if (!url) return showToast('这条音还没设置');
        if (typeof playSound === 'function') {
            playSound(url);
        } else {
            const audio = new Audio(url);
            audio.play().catch(() => showToast('试听失败，检查链接或格式'));
        }
    },

    refreshAll() {
        const sendSel = document.getElementById('global-send-sound-select');
        if (sendSel) sendSel.innerHTML = this.optionsHTML(db.globalSendSound || '');
        const recvSel = document.getElementById('global-receive-sound-select');
        if (recvSel) recvSel.innerHTML = this.optionsHTML(db.globalReceiveSound || '');
        renderCharSoundList();
        this.renderPresetList();
        const count = document.getElementById('sound-preset-count');
        if (count) count.textContent = this.presets().length ? this.presets().length + ' 个' : '';
    },

    renderPresetList() {
        const wrap = document.getElementById('sound-preset-list');
        if (!wrap) return;
        const list = this.presets();
        const tip = document.getElementById('sound-preset-tip');
        if (tip) tip.style.display = list.length ? 'none' : '';
        if (!list.length) {
            wrap.innerHTML = '<div class="ss-preset-empty">还没有预设，上传一个音频就能用了</div>';
            return;
        }
        wrap.innerHTML = list.map((p, i) => `
            <div class="ss-preset-item">
                <span class="ss-preset-name">${csEsc(p.name)}</span>
                <button type="button" class="ss-icon-btn ss-preset-test" data-i="${i}" title="试听" aria-label="试听">${SOUND_PLAY_ICON}</button>
            </div>`).join('');
    },

    handlePresetFile(input) {
        const file = input.files && input.files[0];
        input.value = null;
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) return showToast('文件过大，请限制在 10MB 以内');
        const reader = new FileReader();
        reader.onload = () => {
            input._pendingData = String(reader.result || '');
            showToast('音频已就绪，命名后点保存');
            const nameInput = document.getElementById('sound-preset-name');
            if (nameInput && !nameInput.value.trim()) {
                nameInput.value = file.name.replace(/\.[^.]+$/, '');
            }
        };
        reader.onerror = () => showToast('文件读取失败');
        reader.readAsDataURL(file);
    },

    saveFromForm() {
        const nameInput = document.getElementById('sound-preset-name');
        const urlInput = document.getElementById('sound-preset-url');
        const fileInput = document.getElementById('sound-preset-file');
        const name = (nameInput && nameInput.value || '').trim();
        const typedUrl = (urlInput && urlInput.value || '').trim();
        const pending = (fileInput && fileInput._pendingData) || '';
        const url = pending || typedUrl;
        if (!url) return showToast('先上传音频或填一个音频链接');
        if (!name) return showToast('给这个提示音起个名字');
        const list = this.presets();
        const exist = list.findIndex(p => p.name === name);
        if (exist >= 0) list[exist] = { name, url };
        else list.push({ name, url });
        db.soundPresets = list;
        this.persist();
        if (nameInput) nameInput.value = '';
        if (urlInput) urlInput.value = '';
        if (fileInput) fileInput._pendingData = '';
        this.refreshAll();
        showToast(exist >= 0 ? '已更新预设「' + name + '」' : '已保存预设「' + name + '」');
    },

    openManage() {
        const main = document.getElementById('sound-main-view');
        const manage = document.getElementById('sound-manage-view');
        if (main) main.style.display = 'none';
        if (manage) manage.style.display = '';
        this.renderManageList();
    },

    closeManage() {
        const main = document.getElementById('sound-main-view');
        const manage = document.getElementById('sound-manage-view');
        if (manage) manage.style.display = 'none';
        if (main) main.style.display = '';
    },

    renderManageList() {
        const wrap = document.getElementById('sound-manage-list');
        if (!wrap) return;
        const list = this.presets();
        if (!list.length) {
            wrap.innerHTML = '<div class="ss-preset-empty">还没有预设</div>';
            return;
        }
        wrap.innerHTML = list.map((p, i) => `
            <div class="ss-manage-item">
                <span class="ss-manage-name">${csEsc(p.name)}</span>
                <div class="ss-manage-actions">
                    <button type="button" class="ss-mini-btn ss-preset-test" data-i="${i}">试听</button>
                    <button type="button" class="ss-mini-btn ss-preset-rename" data-i="${i}">重命名</button>
                    <button type="button" class="ss-mini-btn ss-mini-danger ss-preset-del" data-i="${i}">删除</button>
                </div>
            </div>`).join('');
    },

    applyPresetToGlobal(i) {
        const p = this.presets()[i];
        if (!p) return;
        db.globalSendSound = p.url;
        db.globalReceiveSound = p.url;
        this.persist();
        this.refreshAll();
        showToast('已设为全局提示音');
    },

    renamePreset(i) {
        const list = this.presets();
        if (!list[i]) return;
        const next = prompt('新的名字', list[i].name);
        if (next === null) return;
        const name = next.trim();
        if (!name) return;
        list[i].name = name;
        db.soundPresets = list;
        this.persist();
        this.refreshAll();
        this.renderManageList();
    },

    deletePreset(i) {
        const list = this.presets();
        if (!list[i]) return;
        if (!confirm('删除预设「' + list[i].name + '」？')) return;
        list.splice(i, 1);
        db.soundPresets = list;
        this.persist();
        this.refreshAll();
        this.renderManageList();
    }
};

(function bindSoundCenterEvents() {
    document.body.addEventListener('click', (e) => {
        const test = e.target.closest ? e.target.closest('.ss-preset-test') : null;
        if (test) {
            const p = window.SoundCenter.presets()[parseInt(test.dataset.i, 10)];
            if (p) window.SoundCenter.test(p.url);
            return;
        }
        const ren = e.target.closest ? e.target.closest('.ss-preset-rename') : null;
        if (ren) return window.SoundCenter.renamePreset(parseInt(ren.dataset.i, 10));
        const del = e.target.closest ? e.target.closest('.ss-preset-del') : null;
        if (del) return window.SoundCenter.deletePreset(parseInt(del.dataset.i, 10));
        const csTest = e.target.closest ? e.target.closest('.cs-test') : null;
        if (csTest) {
            const source = csCurrentSound(csTest.dataset.cid, csTest.dataset.kind);
            if (!source) return showToast('这条音还没设置');
            window.SoundCenter.test(source);
        }
    });
})();

function csSoundRow(char, kind, label) {
    const value = kind === 'send' ? (char.charSendSound || '') : (char.charReceiveSound || '');
    return `<div class="ss-row cs-row">
        <span class="ss-label">${label}</span>
        <div class="ss-ctrl">
            ${window.SoundCenter.selectHTML(value, `class="ss-select cs-snd" data-cid="${csEsc(char.id)}" data-kind="${kind}"`)}
            <button type="button" class="ss-icon-btn cs-test" data-cid="${csEsc(char.id)}" data-kind="${kind}" title="试听" aria-label="试听">${SOUND_PLAY_ICON}</button>
        </div>
    </div>`;
}

function renderCharSoundList() {
    const wrap = document.getElementById('char-sound-list');
    if (!wrap) return;
    const chars = (typeof db !== 'undefined' && Array.isArray(db.characters)) ? db.characters : [];
    if (!chars.length) {
        wrap.innerHTML = '<div class="cs-empty">还没有角色，先去添加一个角色吧</div>';
        return;
    }
    wrap.innerHTML = chars.map(char => {
        const on = !!char.charSoundEnabled;
        const displayName = char.remarkName || char.name || char.realName || '未命名';
        const avatar = char.avatar
            ? `<img class="cs-avatar" src="${csEsc(char.avatar)}" alt="">`
            : `<span class="cs-avatar cs-avatar-fallback">${csEsc(displayName.slice(0, 1))}</span>`;
        return `<div class="cs-card${on ? ' on' : ''}" data-cid="${csEsc(char.id)}">
            <div class="cs-head">
                ${avatar}
                <span class="cs-name">${csEsc(displayName)}</span>
                ${on ? '<span class="cs-badge">专属音生效</span>' : ''}
                <label class="kkt-switch cs-switch">
                    <input type="checkbox" class="cs-enable" data-cid="${csEsc(char.id)}" ${on ? 'checked' : ''}>
                    <span class="kkt-slider"></span>
                </label>
            </div>
            ${on ? `<div class="cs-body">
                ${csSoundRow(char, 'send', '触发回复音')}
                ${csSoundRow(char, 'receive', '消息通知音')}
                <div class="ss-row cs-row-inline">
                    <span class="ss-label">多条消息连续提示</span>
                    <label class="kkt-switch" style="margin: 0;">
                        <input type="checkbox" class="cs-multi" data-cid="${csEsc(char.id)}" ${char.charMultiMsgSound ? 'checked' : ''}>
                        <span class="kkt-slider"></span>
                    </label>
                </div>
            </div>` : ''}
        </div>`;
    }).join('');
}

function csCurrentSound(charId, kind) {
    const char = findCharForSound(charId);
    if (!char) return '';
    return (kind === 'send' ? char.charSendSound : char.charReceiveSound) || '';
}

(function setupCharSoundList() {
    document.body.addEventListener('change', async (e) => {
        const t = e.target;

        if (t.classList.contains('cs-snd')) {
            const char = findCharForSound(t.dataset.cid);
            if (!char) return;
            const url = window.SoundCenter.resolveSelectValue(t.value);
            if (url === null) { renderCharSoundList(); return; }
            if (t.dataset.kind === 'send') char.charSendSound = url;
            else char.charReceiveSound = url;
            if (url) char.charSoundEnabled = true;
            else if (!char.charSendSound && !char.charReceiveSound) char.charSoundEnabled = false;
            await saveData();
            renderCharSoundList();
            return;
        }

        if (t.classList.contains('cs-enable')) {
            const char = findCharForSound(t.dataset.cid);
            if (!char) return;
            char.charSoundEnabled = t.checked;
            if (t.checked && char.charMultiMsgSound === undefined) char.charMultiMsgSound = true;
            await saveData();
            renderCharSoundList();
            return;
        }
        if (t.classList.contains('cs-multi')) {
            const char = findCharForSound(t.dataset.cid);
            if (!char) return;
            char.charMultiMsgSound = t.checked;
            await saveData();
            return;
        }
    });
})();


// 纸条字迹预览：跟随面板里的「默认字迹」
function syncNoteFontPreview() {
    if (!window.ChatNote) return;
    const value = window.ChatNote.getMyFont();
    const family = window.ChatNote.fontFamilyFor(value) || '';
    const preview = document.getElementById('note-font-preview');
    if (preview) preview.style.fontFamily = family;
    const label = document.getElementById('note-font-label');
    if (label) {
        label.textContent = window.ChatNote.fontLabel(value);
        label.style.fontFamily = family;
    }
}

// 字体库分区的「应用设置」：全局字体走下拉，日记 / 纸条点开按角色挑字体。
function populateFontLibSelects() {
    const presets = _getFontPresets();
    const current = presets.find(p => (p.isCustom ? p.fontFamily === db.fontUrl : p.url === db.fontUrl));

    const globalSel = document.getElementById('font-lib-global-select');
    if (globalSel) {
        globalSel.innerHTML = '<option value="">默认字体</option>' + presets.map(p =>
            `<option value="${p.name.replace(/"/g, '&quot;')}">${p.name}</option>`).join('');
        globalSel.value = current ? current.name : '';
        if (current) {
            try {
                // 当前全局字体若是本地上传字体，展开字体库时只按需加载这一款
                if (current.isCustom && typeof ensureCustomFontLoaded === 'function') ensureCustomFontLoaded(current);
                globalSel.style.fontFamily = current.isCustom ? `"${current.fontFamily}"` : `"${current.name}"`;
            } catch (e) { /* 忽略 */ }
        } else { globalSel.style.fontFamily = ''; }
    }

    // 日记字体行末：显示默认档位当前用的字体
    const journalLabel = document.getElementById('font-lib-journal-label');
    if (journalLabel) {
        const name = presets.some(p => p.name === db.journalFont) ? db.journalFont : '';
        journalLabel.textContent = name || '默认字体';
        journalLabel.style.fontFamily = getPresetFontFamily(name) || '';
    }

    // 用户字体（通话记录里「我」说的话）：字体库预设名存 db.userFont
    const userSel = document.getElementById('font-lib-user-select');
    if (userSel) {
        userSel.innerHTML = '<option value="">默认字体</option>' + presets.map(p =>
            `<option value="${p.name.replace(/"/g, '&quot;')}">${p.name}</option>`).join('');
        userSel.value = presets.some(p => p.name === db.userFont) ? db.userFont : '';
        try { userSel.style.fontFamily = getPresetFontFamily(userSel.value) || ''; } catch (e) { /* 忽略 */ }
        if (!userSel.dataset.bound) {
            userSel.dataset.bound = '1';
            userSel.addEventListener('change', async () => {
                db.userFont = userSel.value || '';
                try { userSel.style.fontFamily = getPresetFontFamily(db.userFont) || ''; } catch (e) { /* 忽略 */ }
                await saveData();
                showToast(db.userFont ? '用户字体已更新' : '用户字体已恢复默认');
            });
        }
    }

    // 示例文字：跟随当前全局字体，URL 预设由 getPresetFontFamily 惰性注入 @font-face
    const previewBox = document.getElementById('font-lib-preview-box');
    if (previewBox) {
        previewBox.style.fontFamily = current ? (getPresetFontFamily(current.name) || '') : '';
    }

    syncNoteFontPreview();
}

/* ===== 字体库「+」：添加字体链接弹窗（白底黑字；单条 / 批量） ===== */
let fontUrlAddMode = 'single';
let fontUrlAddModalBound = false;

function closeFontUrlAddModal() {
    const modal = document.getElementById('font-url-add-modal');
    if (modal) modal.style.display = 'none';
}

function setFontUrlAddMode(mode) {
    fontUrlAddMode = mode === 'batch' ? 'batch' : 'single';
    const singleBox = document.getElementById('font-url-add-single-box');
    const batchBox = document.getElementById('font-url-add-batch-box');
    const singleTip = document.getElementById('font-url-add-single-tip');
    const batchBtn = document.getElementById('font-url-add-batch-btn');
    if (singleBox) singleBox.style.display = fontUrlAddMode === 'single' ? 'block' : 'none';
    if (batchBox) batchBox.style.display = fontUrlAddMode === 'batch' ? 'block' : 'none';
    if (singleTip) singleTip.style.display = fontUrlAddMode === 'single' ? 'block' : 'none';
    if (batchBtn) {
        batchBtn.style.background = fontUrlAddMode === 'batch' ? '#000' : '#fff';
        batchBtn.style.color = fontUrlAddMode === 'batch' ? '#fff' : '#000';
        batchBtn.setAttribute('aria-pressed', fontUrlAddMode === 'batch' ? 'true' : 'false');
    }
    setTimeout(() => {
        try {
            if (fontUrlAddMode === 'batch') document.getElementById('font-url-add-batch-text').focus();
            else document.getElementById('font-url-add-url').focus();
        } catch (e) { /* 忽略 */ }
    }, 60);
}

function openFontUrlAddModal() {
    let modal = document.getElementById('font-url-add-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'font-url-add-modal';
        modal.className = 'modal-overlay';
        modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,0.35);justify-content:center;align-items:center;z-index:2147482000;';
        const inputStyle = 'width:100%;box-sizing:border-box;border:1px solid #ccc;border-radius:10px;background:#fff;padding:11px 12px;font-size:calc(14px * var(--app-font-scale,1));color:#000;outline:none;margin-bottom:10px;-webkit-appearance:none;appearance:none;';
        modal.innerHTML = `
            <style>
                #font-url-add-modal input::placeholder, #font-url-add-modal textarea::placeholder { color: #888; opacity: 1; }
                #font-url-add-modal input:focus, #font-url-add-modal textarea:focus { border-color: #000 !important; }
            </style>
            <div class="modal-window" style="position:relative;width:min(340px,88vw);background:#fff;color:#000;padding:18px 18px 14px;border-radius:20px;box-shadow:0 12px 36px rgba(0,0,0,0.18);box-sizing:border-box;">
                <button type="button" id="font-url-add-batch-btn" title="批量上传字体链接" aria-label="批量上传字体链接" aria-pressed="false" style="position:absolute;top:14px;right:14px;width:30px;height:30px;border:1px solid #ccc;border-radius:9px;background:#fff;color:#000;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"></path><path d="M7 9l5-5 5 5"></path><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"></path></svg>
                </button>
                <h3 style="margin:0 36px 6px 0;font-size:calc(16px * var(--app-font-scale,1));color:#000;">添加字体链接</h3>
                <div id="font-url-add-single-tip" style="font-size:calc(12px * var(--app-font-scale,1));color:#555;margin-bottom:12px;">填入字体文件链接（ttf / woff / woff2 / otf），再给它起个名字</div>
                <div id="font-url-add-single-box">
                    <input type="url" id="font-url-add-url" autocomplete="off" placeholder="字体链接，例如 https://.../font.woff2" style="${inputStyle}">
                    <input type="text" id="font-url-add-name" maxlength="24" autocomplete="off" placeholder="字体名字" style="${inputStyle.replace('margin-bottom:10px;','')}">
                </div>
                <div id="font-url-add-batch-box" style="display:none;">
                    <div style="font-size:calc(12px * var(--app-font-scale,1));color:#555;margin-bottom:10px;line-height:1.6;">每行一个字体，格式：字体名字紧跟字体链接（中间不用空格），例如：<br><span style="color:#000;word-break:break-all;">南瓜奶油莓莓卷https://example.com/font.ttf</span></div>
                    <textarea id="font-url-add-batch-text" rows="6" autocomplete="off" spellcheck="false" placeholder="字体名字https://.../font.ttf&#10;另一个名字https://.../font2.woff2" style="${inputStyle.replace('margin-bottom:10px;','')}resize:vertical;min-height:110px;line-height:1.55;font-family:inherit;"></textarea>
                </div>
                <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;">
                    <button type="button" id="font-url-add-cancel" style="padding:8px 16px;border-radius:10px;border:1px solid #ccc;background:#fff;color:#000;font-size:calc(14px * var(--app-font-scale,1));cursor:pointer;">取消</button>
                    <button type="button" id="font-url-add-ok" style="padding:8px 16px;border-radius:10px;border:1px solid #000;background:#000;color:#fff;font-size:calc(14px * var(--app-font-scale,1));cursor:pointer;">确定</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeFontUrlAddModal(); });
        document.getElementById('font-url-add-cancel').addEventListener('click', closeFontUrlAddModal);
        document.getElementById('font-url-add-ok').addEventListener('click', saveFontUrlAddModal);
        document.getElementById('font-url-add-batch-btn').addEventListener('click', () => {
            setFontUrlAddMode(fontUrlAddMode === 'batch' ? 'single' : 'batch');
        });
        modal.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { e.preventDefault(); closeFontUrlAddModal(); return; }
            if (e.key === 'Enter') {
                // 批量输入框里回车是换行，不提交
                if (e.target && e.target.id === 'font-url-add-batch-text') return;
                if (fontUrlAddMode === 'batch') return;
                e.preventDefault(); e.stopPropagation(); saveFontUrlAddModal();
            }
        });
    }
    document.getElementById('font-url-add-url').value = '';
    document.getElementById('font-url-add-name').value = '';
    document.getElementById('font-url-add-batch-text').value = '';
    modal.style.display = 'flex';
    setFontUrlAddMode('single');
}

// 把一条链接字体写进 presets（同名覆盖；若覆盖的是本地上传字体则清掉本地文件与内存字形）
async function _applyFontUrlPresetEntry(presets, url, name) {
    const idx = presets.findIndex(p => p && p.name === name);
    const newPreset = { name, url, isCustom: false };
    if (idx >= 0) {
        const old = presets[idx];
        if (old && old.isCustom) {
            try {
                if (old.id && window.dexieDB && dexieDB.customFonts) await dexieDB.customFonts.delete(old.id);
                if (old.id && window.MieFontStore) { try { MieFontStore.remove(old.id); } catch (e) { /* 忽略 */ } }
            } catch (e) { /* 忽略 */ }
            if (old.fontFamily && typeof forgetCustomFont === 'function') forgetCustomFont(old.fontFamily);
            if (db.fontUrl === old.fontFamily) {
                db.fontUrl = url;
                try { applyGlobalFont(url, false); } catch (e) { /* 忽略 */ }
            }
        }
        presets[idx] = newPreset;
    } else {
        presets.push(newPreset);
    }
}

// 解析批量文本：每行「字体名字直接跟链接」；也兼容名字和链接间有空格/等号/冒号/逗号
function parseFontBatchLines(text) {
    const entries = [];
    const badLines = [];
    String(text || '').split(/\r?\n/).forEach(raw => {
        const line = raw.replace(/^\uFEFF/, '').trim();
        if (!line) return;
        const m = line.match(/https?:\/\/\S+/i) || line.match(/\/\/\S+/i);
        if (!m) { badLines.push(line); return; }
        let url = m[0].trim();
        if (url.indexOf('//') === 0) url = 'https:' + url;
        let name = line.slice(0, m.index).replace(/[\s=:：,，\-|]+$/, '').trim();
        if (!name) {
            // 也兼容链接写在前面、名字写在后面的情况
            name = line.slice(m.index + m[0].length).replace(/^[\s=:：,，\-|]+/, '').trim();
        }
        if (!url || !name) { badLines.push(line); return; }
        entries.push({ name, url });
    });
    return { entries, badLines };
}

async function saveFontUrlAddModal() {
    if (fontUrlAddMode === 'batch') {
        const batchInput = document.getElementById('font-url-add-batch-text');
        const rawText = (batchInput && batchInput.value) || '';
        const { entries, badLines } = parseFontBatchLines(rawText);
        if (!entries.length) {
            showToast('请按「字体名字+字体链接」的格式每行填一个');
            try { batchInput.focus(); } catch (e) { /* 忽略 */ }
            return;
        }
        const presets = _getFontPresets();
        let added = 0;
        for (const item of entries) {
            await _applyFontUrlPresetEntry(presets, item.url, item.name);
            added++;
        }
        _saveFontPresets(presets);
        if (typeof persistGlobalKeysNow === 'function') {
            try { await persistGlobalKeysNow(['fontPresets', 'fontUrl']); } catch (e) { /* 忽略 */ }
        }
        try { saveData(); } catch (e) { /* 忽略 */ }
        closeFontUrlAddModal();
        if (typeof populateFontLibSelects === 'function') populateFontLibSelects();
        if (typeof populateFontPresetSelect === 'function') populateFontPresetSelect();
        const manageModal = document.getElementById('font-presets-modal');
        if (manageModal && manageModal.style.display !== 'none' && typeof openFontManageModal === 'function') openFontManageModal();
        showToast('已添加 ' + added + ' 个字体' + (badLines.length ? '（' + badLines.length + ' 行格式不对，已跳过）' : ''));
        return;
    }

    const urlInput = document.getElementById('font-url-add-url');
    const nameInput = document.getElementById('font-url-add-name');
    const url = (urlInput && urlInput.value || '').trim();
    const name = (nameInput && nameInput.value || '').trim();
    if (!url) { showToast('请输入字体链接'); try { urlInput.focus(); } catch (e) { /* 忽略 */ } return; }
    if (!name) { showToast('请给字体起个名字'); try { nameInput.focus(); } catch (e) { /* 忽略 */ } return; }

    const presets = _getFontPresets();
    await _applyFontUrlPresetEntry(presets, url, name);
    _saveFontPresets(presets);
    if (typeof persistGlobalKeysNow === 'function') {
        try { await persistGlobalKeysNow(['fontPresets', 'fontUrl']); } catch (e) { /* 忽略 */ }
    }
    try { saveData(); } catch (e) { /* 忽略 */ }
    closeFontUrlAddModal();
    if (typeof populateFontLibSelects === 'function') populateFontLibSelects();
    if (typeof populateFontPresetSelect === 'function') populateFontPresetSelect();
    // 管理弹窗正开着的话顺手刷新
    const manageModal = document.getElementById('font-presets-modal');
    if (manageModal && manageModal.style.display !== 'none' && typeof openFontManageModal === 'function') openFontManageModal();
    showToast('「' + name + '」已添加到字体库');
}
window.openFontUrlAddModal = openFontUrlAddModal;

/* ===== 日记 / 纸条：按角色挑字体（默认档位 + 每个角色一行） ===== */
const ROLE_FONT_MODAL_ID = 'mie-role-font-modal';
const ROLE_FONT_TITLES = { journal: '日记字体', note: '纸条字体' };

function fontLibEsc(text) {
    return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 日记的值域 = 字体库预设名；纸条的值域 = ChatNote 内置键 / 自定义预设 id
function roleFontFamily(kind, value) {
    if (!value) return '';
    return kind === 'journal' ? getPresetFontFamily(value) : (window.ChatNote ? window.ChatNote.fontFamilyFor(value) : '');
}

function journalFontOptions(value, follow) {
    const presets = _getFontPresets();
    let html = `<option value="">${follow ? '跟随默认' : '默认字体'}</option>`;
    for (const p of presets) {
        html += `<option value="${fontLibEsc(p.name)}"${p.name === value ? ' selected' : ''}>${fontLibEsc(p.name)}</option>`;
    }
    if (value && !presets.some(p => p.name === value)) {
        html += `<option value="${fontLibEsc(value)}" selected>（字体已删除，重选一个）</option>`;
    }
    return html;
}

function roleFontValue(kind, charId) {
    if (kind !== 'journal') return window.ChatNote ? window.ChatNote.getRoleFont(charId) : '';
    const map = (db.journalRoleFonts && typeof db.journalRoleFonts === 'object') ? db.journalRoleFonts : {};
    return map[String(charId)] || '';
}

function roleFontAvatarHtml(name, src) {
    const initial = fontLibEsc((String(name || '').trim().charAt(0) || '？'));
    // 首字母永远垫底：图片加载失败或还没加载完时，头像圈不会空着
    const img = src ? `<img src="${fontLibEsc(src)}" alt="" onerror="this.remove();">` : '';
    return `<span class="mie-rf-avatar"><i>${initial}</i>${img}</span>`;
}

function roleFontMyAvatar() {
    try { if (typeof igGetMyInfo === 'function') return (igGetMyInfo() || {}).avatar || ''; } catch (e) { /* 忽略 */ }
    return '';
}

function roleFontRowHtml(kind, charId, name, value, follow, avatarSrc) {
    const opts = kind === 'journal'
        ? journalFontOptions(value, follow)
        : (follow ? window.ChatNote.roleFontOptions(value) : window.ChatNote.fontOptions(value));
    const family = roleFontFamily(kind, value);
    return `<div class="mie-rf-row">
        <div class="mie-rf-left">
            ${roleFontAvatarHtml(name, avatarSrc)}
            <span class="mie-rf-name">${fontLibEsc(name || '未命名')}</span>
        </div>
        <select class="mie-rf-select" data-char="${fontLibEsc(charId)}" style="${family ? 'font-family:' + family + ';' : ''}">${opts}</select>
    </div>`;
}

function renderRoleFontRows(kind) {
    const box = document.getElementById('mie-role-font-rows');
    if (!box) return;
    box.dataset.kind = kind;
    const defVal = kind === 'journal' ? (db.journalFont || '') : (window.ChatNote ? window.ChatNote.getMyFont() : '');
    let html = roleFontRowHtml(kind, '', kind === 'journal' ? '默认字体' : '我的字迹', defVal, false, roleFontMyAvatar());
    const chars = Array.isArray(db.characters) ? db.characters : [];
    html += chars.length
        ? chars.map(c => roleFontRowHtml(kind, c.id, c.name, roleFontValue(kind, c.id), true, c.avatar)).join('')
        : '<div class="mie-rf-empty">还没有角色</div>';
    box.innerHTML = html;
}

function openRoleFontModal(kind) {
    if (!ROLE_FONT_TITLES[kind]) return;
    if (kind === 'note' && !window.ChatNote) return;
    let modal = document.getElementById(ROLE_FONT_MODAL_ID);
    if (!modal) {
        modal = document.createElement('div');
        modal.id = ROLE_FONT_MODAL_ID;
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-window mie-rf-window">
                <div class="mie-rf-head">
                    <h3 id="mie-role-font-title"></h3>
                    <button type="button" class="icon-btn-simple" id="mie-role-font-close">✕</button>
                </div>
                <div id="mie-role-font-rows"></div>
            </div>`;
        document.body.appendChild(modal);
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('visible'); });
        document.getElementById('mie-role-font-close').addEventListener('click', () => modal.classList.remove('visible'));
        document.getElementById('mie-role-font-rows').addEventListener('change', onRoleFontRowChange);
    }
    const title = document.getElementById('mie-role-font-title');
    if (title) title.textContent = ROLE_FONT_TITLES[kind];
    renderRoleFontRows(kind);
    modal.classList.add('visible');
}

async function onRoleFontRowChange(e) {
    const sel = e.target;
    if (!sel || sel.tagName !== 'SELECT' || sel.dataset.char === undefined) return;
    const box = document.getElementById('mie-role-font-rows');
    const kind = box.dataset.kind;
    const charId = sel.dataset.char;
    const value = sel.value;
    sel.style.fontFamily = roleFontFamily(kind, value) || '';
    if (kind === 'journal') {
        if (charId) {
            if (!db.journalRoleFonts || typeof db.journalRoleFonts !== 'object') db.journalRoleFonts = {};
            if (value) db.journalRoleFonts[charId] = value; else delete db.journalRoleFonts[charId];
        } else {
            db.journalFont = value;
        }
        await saveData();
        if (typeof applyJournalFont === 'function') {
            applyJournalFont(typeof currentChatId === 'undefined' ? '' : currentChatId);
        }
    } else if (window.ChatNote) {
        if (charId) window.ChatNote.setRoleFont(charId, value);
        else window.ChatNote.setMyFont(value);
    }
    const chars = Array.isArray(db.characters) ? db.characters : [];
    const who = charId ? ((chars.find(c => String(c.id) === charId) || {}).name || 'TA') : '';
    showToast((who ? who + '的' : '') + ROLE_FONT_TITLES[kind] + '已更新');
    populateFontLibSelects();
}

/* 图标行不整页重渲时，手动同步「已自定义 / 默认图标」小字 */
function syncIconRowState(iconId) {
    const row = document.querySelector(`.icg-row[data-app-id="${iconId}"]`);
    if (!row) return;
    const state = row.querySelector('.icg-state');
    if (state) state.textContent = (db.customIcons && db.customIcons[iconId]) ? '已自定义' : '默认图标';
}

/* 图标链接编辑弹窗：每个图标行右侧的链形按钮点开，改链接保存后立即生效 */
let iconUrlEditId = null;
function ensureIconUrlModal() {
    if (document.getElementById('icon-url-modal')) return;
    document.body.insertAdjacentHTML('beforeend', `
    <div id="icon-url-modal" class="modal-overlay">
        <div class="modal-window iu-window">
            <h3 class="iu-title">编辑图片链接</h3>
            <input type="url" id="icon-url-input" class="iu-input" placeholder="粘贴图片链接" autocomplete="off">
            <div class="iu-actions">
                <button type="button" id="icon-url-cancel" class="iu-btn iu-neutral">取消</button>
                <button type="button" id="icon-url-save" class="iu-btn iu-primary">保存</button>
            </div>
        </div>
    </div>`);

    const modal = document.getElementById('icon-url-modal');
    const input = document.getElementById('icon-url-input');
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.remove('visible');
    });
    document.getElementById('icon-url-cancel').addEventListener('click', () => modal.classList.remove('visible'));
    document.getElementById('icon-url-save').addEventListener('click', async () => {
        if (!iconUrlEditId) { modal.classList.remove('visible'); return; }
        const iconId = iconUrlEditId;
        const newUrl = input.value.trim();
        const previewImg = document.getElementById(`icon-preview-${iconId}`);
        if (newUrl) {
            if (!db.customIcons) db.customIcons = {};
            db.customIcons[iconId] = newUrl;
            if (previewImg) previewImg.src = newUrl;
        } else if (db.customIcons) {
            delete db.customIcons[iconId];
            if (previewImg && defaultIcons[iconId]) previewImg.src = defaultIcons[iconId].url;
        }
        syncIconRowState(iconId);
        await saveData();
        setupHomeScreen();
        modal.classList.remove('visible');
        showToast('图标链接已保存');
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') document.getElementById('icon-url-save').click();
    });
}

function openIconUrlEditor(iconId) {
    if (!iconId) return;
    ensureIconUrlModal();
    iconUrlEditId = iconId;
    const input = document.getElementById('icon-url-input');
    input.value = (db.customIcons && db.customIcons[iconId]) || '';
    document.getElementById('icon-url-modal').classList.add('visible');
    setTimeout(() => input.focus(), 80);
}

function renderCustomizeForm() {
    const customizeForm = document.getElementById('customize-form');
    customizeForm.innerHTML = ''; 
    
    const container = document.createElement('div');
    container.className = 'kkt-settings-container';
    
    /* 只列「真的会显示图标」的 id：25 个桌面 App + 状态栏的 设置/夜间/存储，
       老版本里 设置(api-settings)/字体(font-settings)/music(tutorial) 这三项
       在界面上并不渲染图标，改了不起作用，已剔除 */
    const iconOrder = [
        'chat-list-screen', 'instagram-screen', 'x-social-screen',
        'world-book-screen', 'customize-screen', 'mailbox-screen', 'have-you-eaten-screen', 'douyin-screen',
        'night-mode-btn', 'storage-analysis-screen', 'widget-market-screen', 'placeholder-app', 'calendar-screen',
        'day-mode-btn', 'knowledge-screen',
        'shop-screen', 'xiaohongshu-screen', 'jili-screen',
        'tongye-screen', 'diary-screen',
        /* 记忆 / 情侣空间：后加的两个桌面 App，之前漏在清单外，图标改不了 */
        'memory-screen', 'couple-space-screen'
    ];
    /* 个别 id 的默认名字对不上界面，这里给个更准的显示名 */
    const ICON_LABEL = { 'day-mode-btn': '设置（状态栏）' };

    const ICG_CAMERA = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5h3.1l1.7-2.6h6.4L16.9 7.5H20a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.4"/></svg>';
    const ICG_RESET = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v4.5h-4.5"/></svg>';
    const ICG_LINK = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>';

    let iconsContentHTML = '';
    iconOrder.forEach(id => {
        if (!defaultIcons[id]) return;
        const { name, url } = defaultIcons[id];
        const shownName = ICON_LABEL[id] || name;
        const customIcon = (db.customIcons && db.customIcons[id]) || '';
        const currentIcon = customIcon || url;
        iconsContentHTML += `
        <div class="icg-row" data-app-id="${id}">
            <div class="icg-main">
                <img src="${currentIcon}" alt="${shownName}" class="icg-icon" id="icon-preview-${id}">
                <div class="icg-info">
                    <div class="icg-name">${shownName || '模式切换'}</div>
                    <div class="icg-state">${customIcon ? '已自定义' : '默认图标'}</div>
                </div>
                <div class="icg-acts">
                    <input type="file" id="upload-icon-${id}" data-icon-id="${id}" accept="image/*" style="display:none;" class="icon-upload-input">
                    <button type="button" class="icg-btn icg-link-btn" data-id="${id}" title="编辑图片链接">${ICG_LINK}</button>
                    <label for="upload-icon-${id}" class="icg-btn" title="上传图标">${ICG_CAMERA}</label>
                    <button type="button" class="icg-btn reset-icon-btn" data-id="${id}" title="恢复默认图标">${ICG_RESET}</button>
                </div>
            </div>
        </div>`;
    });

    const uiModeValue = db.uiMode || 'mie';
    const arrangeValue = db.homeArrange || 'grid';
    const arrangeOptions = [['grid','原生'],['drape','垂丝'],['blinds','横渡'],['lantern','灯串'],['paper','纸夹'],['stack','散摞']];

    /* 点击特效（全局）：样式列表来自 click_effect.js */
    const fxState = (window.ClickEffect && window.ClickEffect.state()) || { on: false, type: 'star', scale: 1 };
    const fxList = (window.ClickEffect && window.ClickEffect.EFFECTS) || [{ id: 'star', name: '星光迸溅' }];

    /* 魔法光效（小小魔法 · 手势施法光轨）：参数来自 glow_cursor.js，存 db.magicFx */
    const mfx = (window.GlowCursor && window.GlowCursor.settings) ? window.GlowCursor.settings() : {
        preset: 'comet', useSpellColor: true, color: '#7b4dff', secondaryAuto: true, secondaryColor: '#5a2ce0',
        intensity: 1.3, trailWidth: 3, linger: 1.4, glow: 1.2, hotspot: 0.8, followSpeed: 0.6, grain: 0,
        clickBurst: true, quality: 'medium', theme: 'dark', maxDevicePixelRatio: 2, duration: 6
    };
    const mfxPresets = (window.GlowCursor && window.GlowCursor.PRESETS) || [{ id: 'comet', name: '流光（默认）' }, { id: 'custom', name: '自定义' }];
    const mfxSpells = (window.ChatMagic && window.ChatMagic.spells) || [{ id: 'fanhua', name: '反话魔法' }];
    // 实时预览框 + 魔法选择：深色小框 + GlowCursor 光轨，按住就能滑（跟施法页一样的引擎）；下面所有参数只属于选中的这个魔法
    const mfPreviewHTML = () => '<div class="island-cfg-row" style="flex-direction:column; align-items:stretch; gap:8px;">' +
        '<div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">' +
            '<span class="island-cfg-label">实时预览（按住滑）</span>' +
            '<select class="mode-native-select" id="mf-preview-spell" aria-label="选择魔法" style="min-width:104px;">' +
                mfxSpells.map(s => '<option value="' + s.id + '">' + s.name + '</option>').join('') +
            '</select>' +
        '</div>' +
        '<div id="mf-preview" style="position:relative; height:150px; border-radius:14px; overflow:hidden; background:#111113; touch-action:none; -webkit-user-select:none; user-select:none; -webkit-tap-highlight-color:transparent; cursor:crosshair;">' +
            '<span id="mf-preview-hint" style="position:absolute; left:0; right:0; bottom:12px; z-index:3; text-align:center; font-size:calc(11px * var(--app-font-scale, 1)); letter-spacing:1.5px; color:rgba(255,255,255,.5); pointer-events:none; transition:opacity .4s ease;">按住这里滑动试试</span>' +
        '</div>' +
        '<div style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; line-height:1.5; padding:0 2px;">每个魔法有自己专属的光效：上面选哪个魔法，下面就只改哪个魔法（每个魔法分开保存）。</div>' +
    '</div>';
    const mfRangeHTML = (id, label, key, min, max, step, fmt) => {
        const v = Number(mfx[key]);
        return '<div class="island-cfg-row">' +
            '<span class="island-cfg-label">' + label + '</span>' +
            '<div style="display:flex; align-items:center; gap:8px;">' +
                '<input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '" style="width:120px; accent-color:#000;">' +
                '<span id="' + id + '-val" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#888; min-width:46px; text-align:right;">' + fmt(v) + '</span>' +
            '</div>' +
        '</div>';
    };
    const mfSwitchHTML = (id, label, checked) => '<div class="island-cfg-row">' +
        '<span class="island-cfg-label">' + label + '</span>' +
        '<label class="a-mode-switch" onclick="event.stopPropagation();">' +
            '<input type="checkbox" id="' + id + '"' + (checked ? ' checked' : '') + '>' +
            '<span class="a-mode-switch-slider"></span>' +
        '</label>' +
    '</div>';
    const mfColorHTML = (id, label, value) => '<div class="island-cfg-row">' +
        '<span class="island-cfg-label">' + label + '</span>' +
        '<input type="color" id="' + id + '" value="' + (value || '#7b4dff') + '" style="width:44px;height:28px;border:none;background:none;padding:0;cursor:pointer;">' +
    '</div>';
    const mfSelectHTML = (id, label, value, opts) => '<div class="island-cfg-row">' +
        '<span class="island-cfg-label">' + label + '</span>' +
        '<select class="mode-native-select" id="' + id + '" aria-label="' + label + '">' +
            opts.map(o => '<option value="' + o[0] + '"' + (String(value) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
        '</select>' +
    '</div>';

    /* 选魔法时的晶球粒子（Crystalized Ball）：参数来自 crystal_ball.js，存 db.magicFx.perSpell[魔法id].ball（每个魔法各自一套） */
    const CB = window.CrystalBall;
    const cbPresets = (CB && CB.PRESET_LIST) || [{ id: 'plasma', name: '等离子（默认）' }, { id: 'custom', name: '自定义' }];
    const mcb = (CB && mfxSpells[0]) ? CB.spellConfig(mfxSpells[0]) : {
        preset: 'plasma', followSpellColor: true, color: '#7b4dff', size: 0.7, strands: 6, crackle: 0.85, flares: 0.65, glow: 0.9, sparks: 0.6,
        particleCount: 900, fill: 0.5, motion: 'rise', particleShape: 'square', depth: 0.6, sway: 0.5, twinkle: 0.5, haze: 0.7, speed: 1, dustSpeed: 1, hoverStrength: 0.7
    };
    const mcRangeHTML = (id, label, key, min, max, step, fmt) => {
        const v = Number(mcb[key]);
        return '<div class="island-cfg-row">' +
            '<span class="island-cfg-label">' + label + '</span>' +
            '<div style="display:flex; align-items:center; gap:8px;">' +
                '<input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '" style="width:120px; accent-color:#000;">' +
                '<span id="' + id + '-val" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#888; min-width:46px; text-align:right;">' + fmt(v) + '</span>' +
            '</div>' +
        '</div>';
    };
    const mcSwitchHTML = (id, label, checked) => '<div class="island-cfg-row">' +
        '<span class="island-cfg-label">' + label + '</span>' +
        '<label class="a-mode-switch" onclick="event.stopPropagation();">' +
            '<input type="checkbox" id="' + id + '"' + (checked ? ' checked' : '') + '>' +
            '<span class="a-mode-switch-slider"></span>' +
        '</label>' +
    '</div>';
    const mcColorHTML = (id, label, value) => '<div class="island-cfg-row">' +
        '<span class="island-cfg-label">' + label + '</span>' +
        '<input type="color" id="' + id + '" value="' + (value || '#7b4dff') + '" style="width:44px;height:28px;border:none;background:none;padding:0;cursor:pointer;">' +
    '</div>';
    const mcSelectHTML = (id, label, value, opts) => '<div class="island-cfg-row">' +
        '<span class="island-cfg-label">' + label + '</span>' +
        '<select class="mode-native-select" id="' + id + '" aria-label="' + label + '">' +
            opts.map(o => '<option value="' + o[0] + '"' + (String(value) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
        '</select>' +
    '</div>';
    const mcPreviewHTML = () => '<div class="island-cfg-row" style="flex-direction:column; align-items:stretch; gap:8px;">' +
        '<span class="island-cfg-label">粒子预览（按住粒子团拨动它）</span>' +
        '<div id="mc-preview" style="position:relative; height:170px; border-radius:14px; overflow:hidden; background:#111113; touch-action:none; -webkit-user-select:none; user-select:none; -webkit-tap-highlight-color:transparent;">' +
            '<span id="mc-preview-hint" style="position:absolute; left:0; right:0; bottom:10px; z-index:3; text-align:center; font-size:calc(11px * var(--app-font-scale, 1)); letter-spacing:1.5px; color:rgba(255,255,255,.42); pointer-events:none; transition:opacity .4s ease;">按住粒子团拨动它</span>' +
        '</div>' +
        '<div style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; line-height:1.5; padding:0 2px;">选魔法界面里每个魔法就是一团这样的发光尘埃粒子（Crystalized Ball 里面那种粒子，不带球框和圆弧）：上面选哪个魔法，下面这些就只改哪一团（每个魔法分开保存）。</div>' +
    '</div>';

    /* 模拟手机设置项：放在「个性化」分组、悬浮小手机下方 */
    const simPhoneItemsHTML = `
        <div class="kkt-item" id="sim-phone-toggle-row" style="cursor: pointer;" onclick="if(window.SimPhoneUI)SimPhoneUI.toggleExpand()">
            <div class="kkt-item-content">
                <div class="kkt-item-title">模拟手机</div>
            </div>
            <label class="a-mode-switch" onclick="event.stopPropagation();">
                <input type="checkbox" id="sim-phone-switch" ${db.simPhoneEnabled ? 'checked' : ''}>
                <span class="a-mode-switch-slider"></span>
            </label>
            <span class="kkt-arrow" id="sim-phone-expand-arrow" style="transition: transform 0.2s ease, color 0.2s ease; transform: rotate(0deg); color: #bbb;">›</span>
        </div>
        <div class="island-cfg" id="sim-phone-cfg" style="display:none;">
            <div class="island-cfg-row">
                <span class="island-cfg-label">框外背景颜色</span>
                <input type="color" id="sim-outside-bg-color" value="${db.simPhoneOutsideBg || '#dcdce1'}" style="width:44px;height:28px;border:none;background:none;padding:0;cursor:pointer;">
            </div>
            <div class="island-cfg-row">
                <span class="island-cfg-label">手机框颜色</span>
                <input type="color" id="sim-frame-color" value="${db.simPhoneFrameColor || '#17171b'}" style="width:44px;height:28px;border:none;background:none;padding:0;cursor:pointer;">
            </div>
            <div class="island-cfg-row">
                <span class="island-cfg-label">刘海时间</span>
                <label class="a-mode-switch" onclick="event.stopPropagation();">
                    <input type="checkbox" id="sim-show-time" ${db.simPhoneShowTime !== false ? 'checked' : ''}>
                    <span class="a-mode-switch-slider"></span>
                </label>
            </div>
            <div class="island-cfg-row">
                <span class="island-cfg-label">状态图标</span>
                <label class="a-mode-switch" onclick="event.stopPropagation();">
                    <input type="checkbox" id="sim-show-icons" ${db.simPhoneShowIcons !== false ? 'checked' : ''}>
                    <span class="a-mode-switch-slider"></span>
                </label>
            </div>
            <div class="island-cfg-row" style="flex-direction:column;align-items:stretch;gap:6px;">
                <span class="island-cfg-label">状态图标 CSS</span>
                <input type="file" id="sim-icons-css-file" accept=".txt,text/plain" style="width:100%;box-sizing:border-box;font-size:calc(12px * var(--app-font-scale, 1));border:1px solid #ddd;border-radius:8px;padding:8px;color:#000;background:#fff;">
            </div>
            <div class="island-cfg-row">
                <span class="island-cfg-label">电量消耗</span>
                <label class="a-mode-switch" onclick="event.stopPropagation();">
                    <input type="checkbox" id="sim-battery-drain" ${db.simPhoneBatteryDrain ? 'checked' : ''}>
                    <span class="a-mode-switch-slider"></span>
                </label>
            </div>
        </div>`;

    const appearanceSection = `
    <div class="kkt-group-title" style="margin-left: 15px; margin-bottom: 8px; font-size: calc(13px * var(--app-font-scale, 1)); color: #666;">界面与外观</div>
    <div class="kkt-group">
        <!-- 切换模式 -->
        <div class="kkt-item" id="ui-mode-item">
            <div class="kkt-item-content">
                <div class="kkt-item-title">切换模式</div>
            </div>
            <!-- 系统原生下拉框（<select>）：部署成 IPA 后在 iOS 上直接调起系统自带的选择器 -->
            <select class="mode-native-select" id="ui-mode-select" aria-label="切换模式">
                <option value="mie"${uiModeValue === 'mie' ? ' selected' : ''}>phone</option>
                <option value="a"${uiModeValue === 'a' ? ' selected' : ''}>Claude风</option>
                <option value="c"${uiModeValue === 'c' ? ' selected' : ''}>wechat</option>
            </select>
        </div>

        <!-- 桌面排法（系统原生 select） -->
        <div class="kkt-item">
            <div class="kkt-item-content">
                <div class="kkt-item-title">桌面排法</div>
            </div>
            <select class="mode-native-select" id="home-arrange-select" aria-label="桌面排法">
                ${arrangeOptions.map(m => `<option value="${m[0]}"${arrangeValue === m[0] ? ' selected' : ''}>${m[1]}</option>`).join('')}
            </select>
        </div>

        <!-- 模拟手机（设置项移到「个性化」分组、悬浮小手机下方） -->

        <!-- 点击特效：开关 + 样式下拉 + 大小，全 App 生效；整行可点击展开/收起 -->
        <div class="kkt-item" id="click-fx-toggle-row" style="cursor: pointer;" onclick="if(window.ClickFxUI)ClickFxUI.toggleExpand()">
            <div class="kkt-item-content">
                <div class="kkt-item-title">点击特效</div>
            </div>
            <label class="a-mode-switch" onclick="event.stopPropagation();">
                <input type="checkbox" id="click-fx-switch" ${fxState.on ? 'checked' : ''}>
                <span class="a-mode-switch-slider"></span>
            </label>
            <span class="kkt-arrow" id="click-fx-expand-arrow" style="transition: transform 0.2s ease, color 0.2s ease; transform: rotate(0deg); color: #bbb;">›</span>
        </div>
        <div class="island-cfg" id="click-fx-cfg" style="display:${fxState.on ? '' : 'none'};">
            <div class="island-cfg-row">
                <span class="island-cfg-label">特效样式</span>
                <select class="mode-native-select" id="click-fx-select" aria-label="特效样式">
                    ${fxList.map(f => `<option value="${f.id}"${fxState.type === f.id ? ' selected' : ''}>${f.name}</option>`).join('')}
                </select>
            </div>
            <div class="island-cfg-row">
                <span class="island-cfg-label">粒子大小</span>
                <div style="display:flex; align-items:center; gap:8px;">
                    <input type="range" id="click-fx-scale" min="0.6" max="2" step="0.1" value="${fxState.scale}" style="width:120px; accent-color:#000;">
                    <span id="click-fx-scale-val" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#888; min-width:36px; text-align:right;">${Number(fxState.scale).toFixed(1)}x</span>
                </div>
            </div>
            <div class="island-cfg-row">
                <span class="island-cfg-label">预览一下</span>
                <button type="button" class="island-cfg-upload" id="click-fx-preview" style="border:none;">播放</button>
            </div>
        </div>

        <!-- 魔法光效（小小魔法 · 手势施法光轨）：整行可点击展开/收起；参数存 db.magicFx -->
        <div class="kkt-item" id="magic-fx-toggle-row" style="cursor: pointer;" onclick="if(window.MagicFxUI)MagicFxUI.toggleExpand()">
            <div class="kkt-item-content">
                <div class="kkt-item-title">魔法光效</div>
            </div>
            <span class="kkt-arrow" id="magic-fx-expand-arrow" style="transition: transform 0.2s ease, color 0.2s ease; transform: rotate(0deg); color: #bbb;">›</span>
        </div>
        <div class="island-cfg" id="magic-fx-cfg" style="display:none;">
            ${mfPreviewHTML()}
            ${mfSelectHTML('mf-preset', '预设', mfx.preset || 'comet', mfxPresets.map(p => [p.id, p.name]))}
            ${mfRangeHTML('mf-duration', '施法时长（通用）', 'duration', 2, 15, 0.5, v => v.toFixed(1) + ' 秒')}
            ${mfSwitchHTML('mf-follow', '光色跟随魔法', mfx.useSpellColor !== false)}
            ${mfColorHTML('mf-color', '自选光色', mfx.color || '#7b4dff')}
            ${mfSwitchHTML('mf-sec-auto', '冷却色跟随魔法', mfx.secondaryAuto !== false)}
            ${mfColorHTML('mf-secondary', '自选冷却色', mfx.secondaryColor || '#5a2ce0')}
            ${mfRangeHTML('mf-width', '光轨粗细', 'trailWidth', 0.2, 10, 0.1, v => v.toFixed(1) + 'px')}
            ${mfRangeHTML('mf-linger', '停留时间', 'linger', 0.2, 4, 0.1, v => v.toFixed(1) + ' 秒')}
            ${mfRangeHTML('mf-intensity', '亮度', 'intensity', 0.4, 3, 0.1, v => v.toFixed(1))}
            ${mfRangeHTML('mf-glow', '光晕', 'glow', 0, 3, 0.1, v => v.toFixed(1))}
            ${mfRangeHTML('mf-hotspot', '中心亮点', 'hotspot', 0, 2, 0.1, v => v.toFixed(1))}
            ${mfRangeHTML('mf-follow-speed', '跟随速度', 'followSpeed', 0, 1, 0.05, v => v.toFixed(2))}
            ${mfRangeHTML('mf-grain', '颗粒感', 'grain', 0, 1, 0.05, v => v.toFixed(2))}
            ${mfSwitchHTML('mf-burst', '点击爆光', mfx.clickBurst !== false)}
            ${mfSelectHTML('mf-quality', '画质', mfx.quality || 'medium', [['low', '省电'], ['medium', '标准'], ['high', '高清']])}
            ${mfSelectHTML('mf-theme', '风格', mfx.theme || 'dark', [['dark', '深色发光'], ['light', '浅色墨迹']])}
            ${mfSelectHTML('mf-dpr', '最大像素比', String(mfx.maxDevicePixelRatio || 2), [['1', '1（最省电）'], ['1.5', '1.5'], ['2', '2（最清晰）']])}
            <div class="island-cfg-row">
                <span class="island-cfg-label">恢复默认（当前魔法）</span>
                <button type="button" class="island-cfg-upload" id="mf-reset" style="border:none;">重置这个魔法</button>
            </div>

            <!-- ── 以下是「选魔法时的魔法粒子（Crystalized Ball 里的尘埃粒子，不要球框/圆弧）」：同样是每个魔法各自一套，存 db.magicFx.perSpell[魔法id].ball ── -->
            <div style="margin:14px 0 4px; padding:10px 2px 2px; border-top:1px solid #eee;">
                <div style="font-size:calc(13px * var(--app-font-scale, 1)); font-weight:700; color:#222;">选魔法时的魔法粒子</div>
                <div style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin-top:3px; line-height:1.5;">跟上面一样：选哪个魔法，就只改哪一团粒子（每个魔法分开保存）。</div>
            </div>
            ${mcPreviewHTML()}
            ${mcSelectHTML('mc-preset', '粒子预设', mcb.preset || 'plasma', cbPresets.map(p => [p.id, p.name]))}
            ${mcSwitchHTML('mc-cfollow', '粒子颜色跟随魔法', mcb.followSpellColor !== false)}
            ${mcColorHTML('mc-color', '自选粒子颜色', mcb.color || '#7b4dff')}
            ${mcRangeHTML('mc-size', '粒子范围大小', 'size', 0.2, 1.3, 0.05, v => v.toFixed(2))}
            ${mcRangeHTML('mc-pcount', '粒子数量', 'particleCount', 300, 4000, 100, v => v.toFixed(0))}
            ${mcRangeHTML('mc-fill', '粒子高低', 'fill', 0, 1, 0.05, v => v.toFixed(2))}
            ${mcSelectHTML('mc-motion', '粒子运动', mcb.motion || 'rise', [['rise', '上升（余烬）'], ['fall', '下落（飘雪）'], ['drift', '飘移'], ['orbit', '环绕']])}
            ${mcSelectHTML('mc-shape', '粒子形状', mcb.particleShape || 'square', [['square', '方块'], ['round', '圆点']])}
            ${mcRangeHTML('mc-depth', '立体感', 'depth', 0, 1, 0.05, v => v.toFixed(2))}
            ${mcRangeHTML('mc-sway', '摇摆', 'sway', 0, 1, 0.05, v => v.toFixed(2))}
            ${mcRangeHTML('mc-twinkle', '闪烁', 'twinkle', 0, 1, 0.05, v => v.toFixed(2))}
            ${mcRangeHTML('mc-dspeed', '粒子速度', 'dustSpeed', 0.2, 3, 0.05, v => v.toFixed(2))}
            ${mcRangeHTML('mc-hover', '触碰强度', 'hoverStrength', 0, 1, 0.05, v => v.toFixed(2))}
            <div class="island-cfg-row">
                <span class="island-cfg-label">恢复默认（当前魔法的粒子）</span>
                <button type="button" class="island-cfg-upload" id="mc-reset" style="border:none;">重置这团粒子</button>
            </div>
        </div>

        <!-- 灵动岛开关（整行可点击展开/收起设置） -->
        <div class="kkt-item" id="island-toggle-row" style="cursor: pointer;" onclick="AIslandUI.toggleExpand()">
            <div class="kkt-item-content">
                <div class="kkt-item-title">灵动岛</div>
            </div>
            <label class="a-mode-switch" onclick="event.stopPropagation();">
                <input type="checkbox" id="island-toggle" ${window.AIsland && window.AIsland.isOn() ? 'checked' : ''} onchange="if(window.AIsland){window.AIsland.setOn(this.checked); AIslandUI.onSwitchChange(this.checked);}">
                <span class="a-mode-switch-slider"></span>
            </label>
            <span class="kkt-arrow" id="island-expand-arrow" style="transition: transform 0.2s ease, color 0.2s ease; transform: rotate(0deg); color: #bbb;">›</span>
        </div>
        ${(window.AIsland && !window.AIsland.realIsland) ? (function(){
            const cfg = (window.AIsland && window.AIsland.getCfg) ? window.AIsland.getCfg() : { gapW: 126, crabSize: 38 };
            return `
        <!-- 刘海假岛设置（默认收起，开关打开后点击灵动岛栏展开） -->
        <div class="island-cfg" id="island-fake-cfg" style="display:none;">
            <div class="island-cfg-row">
                <span class="island-cfg-label">蟹的位置</span>
                <div class="island-cfg-seg" data-kind="crab">
                    <button type="button" data-side="left" onclick="if(window.AIsland)AIsland.setCfg({crabSide:'left'})">左边</button>
                    <button type="button" data-side="right" onclick="if(window.AIsland)AIsland.setCfg({crabSide:'right'})">右边</button>
                </div>
            </div>
            <div class="island-cfg-row">
                <span class="island-cfg-label">状态文字</span>
                <div style="display:flex; align-items:center; gap:10px;">
                    <label class="a-mode-switch" onclick="event.stopPropagation();">
                        <input type="checkbox" class="island-cfg-text-toggle" ${cfg.textOn ? 'checked' : ''} onchange="if(window.AIsland)AIsland.setCfg({textOn:this.checked})">
                        <span class="a-mode-switch-slider"></span>
                    </label>
                    <div class="island-cfg-seg" data-kind="text">
                        <button type="button" data-side="left" onclick="if(window.AIsland)AIsland.setCfg({textSide:'left'})">左</button>
                        <button type="button" data-side="right" onclick="if(window.AIsland)AIsland.setCfg({textSide:'right'})">右</button>
                    </div>
                </div>
            </div>
            <div class="island-cfg-row" style="flex-direction: column; align-items: stretch; gap: 6px;">
                <span class="island-cfg-label">黑色胶囊长短</span>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <input type="range" class="island-cfg-len" min="40" max="220" step="2" value="${cfg.gapW}" style="flex: 1; accent-color: var(--primary-color);">
                    <span class="island-cfg-len-val" style="color: #888; font-size: calc(12px * var(--app-font-scale, 1)); min-width: 36px; text-align: right;">${cfg.gapW}</span><span style="color:#aaa;font-size:calc(12px * var(--app-font-scale, 1));">px</span>
                </div>
            </div>
            <div class="island-cfg-row" style="flex-direction: column; align-items: stretch; gap: 6px;">
                <span class="island-cfg-label">螃蟹大小</span>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <input type="range" class="island-cfg-crab" min="24" max="52" step="2" value="${cfg.crabSize}" style="flex: 1; accent-color: var(--primary-color);">
                    <span class="island-cfg-crab-val" style="color: #888; font-size: calc(12px * var(--app-font-scale, 1)); min-width: 36px; text-align: right;">${cfg.crabSize}</span><span style="color:#aaa;font-size:calc(12px * var(--app-font-scale, 1));">px</span>
                </div>
            </div>
        </div>`;
        })() : ''}

        <!-- 通知栏美化 -->
        <div class="collapsible-section" id="notif-css-section">
            <div class="collapsible-header">
                <div class="kkt-item-content">
                    <div class="kkt-item-title">通知栏美化</div>
                </div>
                <span class="collapsible-arrow">›</span>
            </div>
            <div class="collapsible-content">
                <div style="display:flex;flex-direction:column;gap:8px;">
                    <textarea id="notif-css-editor" rows="8" placeholder="在此输入通知栏 CSS 代码，留空恢复默认..." style="width:100%; box-sizing:border-box; border:1px solid #eee; border-radius:8px; padding:9px; font-family:monospace; font-size:calc(12px * var(--app-font-scale, 1)); line-height:1.6; resize:vertical;"></textarea>
                    <div style="display:flex;justify-content:flex-end;gap:5px;margin-top:5px;flex-wrap:wrap;">
                        <select id="notif-css-preset-select" class="mono-select"><option value="">选择预设</option></select>
                        <button type="button" id="notif-css-manage-btn" class="mono-btn">管理</button>
                        <button type="button" id="notif-css-save-btn" class="mono-btn">保存</button>
                        <input type="file" id="notif-css-file" accept=".txt,.css,text/plain,text/css" style="display:none;">
                        <label for="notif-css-file" class="mono-btn notif-css-import-icon" title="导入 TXT / CSS" aria-label="导入 TXT / CSS"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg></label>
                        <button type="button" id="notif-css-apply-btn" class="mono-btn">应用</button>
                        <button type="button" id="notif-css-reset-btn" class="mono-btn">恢复默认</button>
                    </div>
                </div>
            </div>
        </div>

        <!-- 社交 APP 通知栏 -->
        <div class="collapsible-section" id="social-notify-section">
            <div class="collapsible-header">
                <div class="kkt-item-content">
                    <div class="kkt-item-title">社交 APP 通知栏</div>
                </div>
                <span class="collapsible-arrow">›</span>
            </div>
            <div class="collapsible-content">
                <div class="social-notify-list">
                    <div class="social-notify-row">
                        <span class="social-notify-label">叽哩叽哩</span>
                        <label class="kkt-switch"><input type="checkbox" data-social-notify-app="jili" ${(window.MieSocialNotify ? MieSocialNotify.isEnabled('jili') : true) ? 'checked' : ''}><span class="kkt-slider"></span></label>
                    </div>
                    <div class="social-notify-row">
                        <span class="social-notify-label">Instagram</span>
                        <label class="kkt-switch"><input type="checkbox" data-social-notify-app="instagram" ${(window.MieSocialNotify ? MieSocialNotify.isEnabled('instagram') : true) ? 'checked' : ''}><span class="kkt-slider"></span></label>
                    </div>
                    <div class="social-notify-row">
                        <span class="social-notify-label">推特</span>
                        <label class="kkt-switch"><input type="checkbox" data-social-notify-app="x" ${(window.MieSocialNotify ? MieSocialNotify.isEnabled('x') : true) ? 'checked' : ''}><span class="kkt-slider"></span></label>
                    </div>
                    <div class="social-notify-row">
                        <span class="social-notify-label">小红书</span>
                        <label class="kkt-switch"><input type="checkbox" data-social-notify-app="xiaohongshu" ${(window.MieSocialNotify ? MieSocialNotify.isEnabled('xiaohongshu') : true) ? 'checked' : ''}><span class="kkt-slider"></span></label>
                    </div>
                    <div class="social-notify-row">
                        <span class="social-notify-label">抖音</span>
                        <label class="kkt-switch"><input type="checkbox" data-social-notify-app="douyin" ${(window.MieSocialNotify ? MieSocialNotify.isEnabled('douyin') : true) ? 'checked' : ''}><span class="kkt-slider"></span></label>
                    </div>
                </div>
            </div>
        </div>

        <!-- 开屏动画 -->
        <div class="kkt-item" onclick="openMieSplashSettings()" style="cursor: pointer;">
            <div class="kkt-item-content">
                <div class="kkt-item-title">开屏动画</div>
            </div>
            <span class="kkt-arrow">›</span>
        </div>

        <!-- 加载动画 -->
        <div class="kkt-item" onclick="window.MieLoading && window.MieLoading.open()" style="cursor: pointer;">
            <div class="kkt-item-content">
                <div class="kkt-item-title">加载动画</div>
            </div>
            <span class="kkt-arrow">›</span>
        </div>
    </div>
    `;

    const fontSectionHTML = `
    <div class="kkt-group-title" style="margin-left: 15px; margin-bottom: 8px; font-size: calc(13px * var(--app-font-scale, 1)); color: #666; margin-top: 20px;">字体</div>
    <div class="kkt-group">
        <div class="collapsible-section" id="font-lib-section">
            <div class="collapsible-header">
                <div class="kkt-item-content">
                    <div class="kkt-item-title">字体库</div>
                </div>
                <button type="button" id="lib-font-url-add-btn" class="font-lib-icon-btn" title="添加字体链接" aria-label="添加字体链接" onclick="event.preventDefault(); event.stopPropagation(); if(typeof openFontUrlAddModal==='function') openFontUrlAddModal();" style="margin:0 6px 0 0;">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>
                </button>
                <button type="button" id="lib-font-upload-btn" class="font-lib-icon-btn" title="上传字体文件" aria-label="上传字体文件" onclick="event.preventDefault(); event.stopPropagation(); var f=document.getElementById('lib-font-upload'); if(f) f.click();" style="margin:0;">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><path d="M12 3v12"></path><path d="M7 8l5-5 5 5"></path></svg>
                </button>
                <button type="button" id="font-lib-manage-btn" class="btn btn-small btn-neutral" style="margin:0; padding:4px 10px; font-size:calc(12px * var(--app-font-scale, 1));" onclick="event.preventDefault(); event.stopPropagation(); if(typeof openFontManageModal==='function') openFontManageModal();">管理</button>
                <span class="collapsible-arrow">›</span>
            </div>
            <div class="collapsible-content">
                <!-- 应用设置 -->
                <div style="padding-top:6px;">
                    <div class="kkt-item" style="padding:10px 0; border-bottom:1px solid #f5f5f5;">
                        <div class="kkt-item-content">
                            <div class="kkt-item-title" style="font-size:calc(14px * var(--app-font-scale, 1));">全局字体</div>
                        </div>
                        <select id="font-lib-global-select" style="width:132px;padding:6px 8px;border:none;background:transparent;font-size:calc(13px * var(--app-font-scale, 1));text-align:right;color:#888;"><option value="">默认字体</option></select>
                    </div>
                    <div class="kkt-item" style="flex-direction: column; align-items: stretch; padding:10px 0; border-bottom:1px solid #f5f5f5;">
                        <div style="display: flex; align-items: center; margin-bottom: 8px;">
                            <div class="kkt-item-content" style="flex:1;">
                                <div class="kkt-item-title" style="font-size:calc(14px * var(--app-font-scale, 1));">全局字体大小</div>
                            </div>
                            <span id="font-size-value" style="color: #888; font-size: calc(13px * var(--app-font-scale, 1));">${(db.fontSizeScale || 1.0).toFixed(1)}x</span>
                        </div>
                        <input type="range" id="font-size-slider" min="0.8" max="1.5" step="0.1" value="${db.fontSizeScale || 1.0}" style="width: 100%; accent-color: var(--primary-color); margin-top: 4px;">
                    </div>
                    <div class="kkt-item" id="font-lib-journal-btn" style="padding:10px 0; border-bottom:1px solid #f5f5f5; cursor:pointer;">
                        <div class="kkt-item-content">
                            <div class="kkt-item-title" style="font-size:calc(14px * var(--app-font-scale, 1));">日记字体</div>
                        </div>
                        <div id="font-lib-journal-label" style="font-size:calc(13px * var(--app-font-scale, 1)); color:#888; margin-right:4px;">默认字体</div>
                        <span class="kkt-arrow">›</span>
                    </div>
                    <div class="kkt-item" style="padding:10px 0; border-bottom:1px solid #f5f5f5;">
                        <div class="kkt-item-content">
                            <div class="kkt-item-title" style="font-size:calc(14px * var(--app-font-scale, 1));">用户字体</div>
                        </div>
                        <select id="font-lib-user-select" style="width:132px;padding:6px 8px;border:none;background:transparent;font-size:calc(13px * var(--app-font-scale, 1));text-align:right;color:#888;"><option value="">默认字体</option></select>
                    </div>
                    <div class="kkt-item" id="font-lib-note-btn" style="padding:10px 0; cursor:pointer;">
                        <div class="kkt-item-content">
                            <div class="kkt-item-title" style="font-size:calc(14px * var(--app-font-scale, 1));">纸条字体</div>
                        </div>
                        <div id="note-font-label" style="font-size:calc(13px * var(--app-font-scale, 1)); color:#888; margin-right:4px;">默认手写</div>
                        <span class="kkt-arrow">›</span>
                    </div>
                    <div class="kkt-item" style="padding:10px 0 2px; flex-direction:column; align-items:stretch;">
                        <div style="font-size:calc(12px * var(--app-font-scale, 1)); color:#999; margin-bottom:7px;">示例文字</div>
                        <div id="font-lib-preview-box" style="border:1px solid #fff; border-radius:10px; padding:12px 13px; font-size:calc(17px * var(--app-font-scale, 1)); line-height:1.7; color:#000; background:#fff; word-break:break-all;">放学别走，我有话跟你说。The quick brown fox 0123</div>
                    </div>
                </div>
            </div>
        </div>
        <!-- 文件选择框放在折叠头之外：放进 header 时，label 转发给 input 的点击会冒泡触发 header 折叠 -->
        <input type="file" id="lib-font-upload" accept=".ttf,.woff,.woff2,.otf,font/ttf,font/woff,font/woff2,font/otf" multiple style="display:none;">
    </div>
    `;

    const soundSectionHTML = `
    <div class="kkt-group-title" style="margin-left: 15px; margin-bottom: 8px; font-size: calc(13px * var(--app-font-scale, 1)); color: #666; margin-top: 20px;">声音与振动</div>
    <div class="kkt-group">
        <div class="kkt-item" onclick="document.getElementById('sound-settings-modal').classList.add('visible')" style="cursor: pointer;">
            <div class="kkt-item-content">
                <div class="kkt-item-title">消息提示音</div>
            </div>
            <span class="kkt-arrow">›</span>
        </div>
    </div>
    `;

    const iconsSectionHTML = `
    <div class="kkt-group-title" style="margin-left: 15px; margin-bottom: 8px; font-size: calc(13px * var(--app-font-scale, 1)); color: #666; margin-top: 20px;">个性化</div>
    <div class="kkt-group">
        <div class="kkt-item" onclick="document.getElementById('icon-settings-modal').classList.add('visible')" style="cursor: pointer;">
            <div class="kkt-item-content">
                <div class="kkt-item-title">自定义图标</div>
            </div>
            <span class="kkt-arrow">›</span>
        </div>
        <div id="mp-settings-anchor"></div>
        ${simPhoneItemsHTML}
    </div>
    `;

    /* 纸条字体已并入「字体库」折叠分区 */

    /* 桌面小组件同步功能已整体移除：强制关闭开关，并让原生壳清掉桌面上的小组件 */
    if (db.coupleWidget && db.coupleWidget.on) {
        db.coupleWidget.on = false;
        if (typeof saveData === 'function') saveData();
        if (window.CoupleWidget) { try { window.CoupleWidget.syncNow(); } catch (e) { /* 原生桥不可用则忽略 */ } }
    }

    container.innerHTML = appearanceSection + fontSectionHTML + soundSectionHTML + iconsSectionHTML;
    customizeForm.appendChild(container);

    // === 灵动岛设置：展开/收起 + 滑块实时绑定 ===
    window.AIslandUI = {
        _expanded: false,
        _init: function () {
            // 开关关掉时强制收起
            this._updateVisibility();
            // 滑块 input 实时预览，change 最终保存
            container.querySelectorAll('.island-cfg-len, .island-cfg-crab').forEach((r) => {
                r.addEventListener('input', this._onSliderInput.bind(this));
                r.addEventListener('change', this._onSliderChange.bind(this));
            });
            // 初始化箭头方向（如果一开始开关是打开的，就允许展开）
            this._updateArrow();
        },
        _isEnabled: function () {
            const toggle = document.getElementById('island-toggle');
            return toggle ? toggle.checked : false;
        },
        _updateVisibility: function () {
            const panel = document.getElementById('island-fake-cfg');
            if (!panel) return;
            // 开关未开时强制隐藏；开关打开才根据展开状态决定
            if (!this._isEnabled()) {
                panel.style.display = 'none';
                this._expanded = false;
            } else {
                panel.style.display = this._expanded ? '' : 'none';
            }
            this._updateArrow();
        },
        _updateArrow: function () {
            const arrow = document.getElementById('island-expand-arrow');
            if (!arrow) return;
            if (!this._isEnabled()) {
                // 开关没开：箭头淡化
                arrow.style.color = '#ccc';
                arrow.style.transform = 'rotate(0deg)';
            } else if (this._expanded) {
                arrow.style.color = 'var(--primary-color, #ff6b9d)';
                arrow.style.transform = 'rotate(90deg)';
            } else {
                arrow.style.color = '#bbb';
                arrow.style.transform = 'rotate(0deg)';
            }
        },
        toggleExpand: function () {
            if (!this._isEnabled()) {
                showToast('先打开灵动岛开关哦');
                return;
            }
            this._expanded = !this._expanded;
            this._updateVisibility();
        },
        onSwitchChange: function (isOn) {
            if (!isOn) {
                this._expanded = false;
            }
            this._updateVisibility();
        },
        _onSliderInput: function (e) {
            // 实时预览：只更新数字显示 + 直接写入配置（render 会同步 CSS 变量）
            const t = e.target;
            const val = +t.value;
            if (t.classList.contains('island-cfg-len')) {
                const label = container.querySelector('.island-cfg-len-val');
                if (label) label.textContent = val;
                if (window.AIsland) window.AIsland.setCfg({ gapW: val });
            } else if (t.classList.contains('island-cfg-crab')) {
                const label = container.querySelector('.island-cfg-crab-val');
                if (label) label.textContent = val;
                if (window.AIsland) window.AIsland.setCfg({ crabSize: val });
            }
        },
        _onSliderChange: function (e) {
            // input 里已经实时保存，这里只是防止极端情况再同步一次
            const t = e.target;
            if (t.classList.contains('island-cfg-len') && window.AIsland) {
                window.AIsland.setCfg({ gapW: +t.value });
            } else if (t.classList.contains('island-cfg-crab') && window.AIsland) {
                window.AIsland.setCfg({ crabSize: +t.value });
            }
        }
    };
    window.AIslandUI._init();

    // 注入模态框 HTML 到 body (如果不存在)
    if (!document.getElementById('splash-settings-modal')) {
        const modalsHTML = `

        <!-- 开屏动画设置模态框 -->
        <div id="splash-settings-modal" class="modal-overlay">
            <div class="modal-window" style="max-height: 80vh; overflow-y: auto;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                    <h3 style="margin: 0;">开屏动画</h3>
                    <button class="icon-btn-simple" onclick="document.getElementById('splash-settings-modal').classList.remove('visible')">✕</button>
                </div>

                <div class="form-group" style="margin-top: 2px;">
                    <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; display:block; margin-bottom:8px;">样式</label>
                    <div id="splash-style-seg" style="display:flex; gap:4px; background:#f2f2f4; border-radius:11px; padding:3px;">
                        <button type="button" class="splash-style-btn" data-style="ripple" style="flex:1; border:0; border-radius:8px; padding:8px 0; font-size:calc(12px * var(--app-font-scale, 1)); font-weight:600; cursor:pointer; background:#fff; color:#111; box-shadow:0 1px 4px rgba(0,0,0,0.16); transition:all .15s;">涟漪</button>
                        <button type="button" class="splash-style-btn" data-style="ios7" style="flex:1; border:0; border-radius:8px; padding:8px 0; font-size:calc(12px * var(--app-font-scale, 1)); font-weight:600; cursor:pointer; background:transparent; color:#888; transition:all .15s;">iOS 7</button>
                        <button type="button" class="splash-style-btn" data-style="rain" style="flex:1; border:0; border-radius:8px; padding:8px 0; font-size:calc(12px * var(--app-font-scale, 1)); font-weight:600; cursor:pointer; background:transparent; color:#888; transition:all .15s;">雨滴玻璃</button>
                    </div>
                </div>

                <div class="form-group" style="display:flex; justify-content:space-between; align-items:center; padding: 12px 0; border-bottom: 1px solid #f5f5f5;">
                    <div>
                        <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; margin-bottom:0;">显示开屏动画</label>
                        <p style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin:4px 0 0;">关闭后打开应用不再显示</p>
                    </div>
                    <label class="kkt-switch">
                        <input type="checkbox" id="splash-enabled-toggle">
                        <span class="kkt-slider"></span>
                    </label>
                </div>

                <div class="form-group" style="margin-top: 14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 6px;">
                        <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; margin-bottom:0;">停留时间</label>
                        <span id="splash-duration-value" style="color:#3d7ea6; font-weight:bold; font-size:calc(14px * var(--app-font-scale, 1));">7 秒</span>
                    </div>
                    <input type="range" id="splash-duration-slider" min="3" max="20" step="1" value="7" style="width:100%; accent-color: var(--primary-color);">
                    <p id="splash-duration-tip" style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin:4px 0 0;">到时间后自动淡出；点开屏上的 ENTER 可提前结束</p>
                </div>

                <div class="form-group" style="display:flex; justify-content:space-between; align-items:center; padding: 12px 0; border-bottom: 1px solid #f5f5f5;">
                    <div>
                        <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; margin-bottom:0;">不自动消失</label>
                    </div>
                    <label class="kkt-switch">
                        <input type="checkbox" id="splash-stay-toggle">
                        <span class="kkt-slider"></span>
                    </label>
                </div>

                <div id="splash-ripple-only">
                <div class="form-group" style="margin-top: 16px; border-top: 1px solid #f5f5f5; padding-top: 14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px;">
                        <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; margin-bottom:0;">开屏文字</label>
                        <button type="button" id="splash-reset-text-btn" class="btn btn-small btn-neutral" style="margin:0; padding:4px 10px;">恢复默认文字</button>
                    </div>

                    <label for="splash-quotes-input" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#666; display:block; margin-bottom:4px;">擦开后显示的文字</label>
                    <textarea id="splash-quotes-input" rows="7" placeholder="起雾了。&#10;你在玻璃那边，我在这边。" style="width:100%; border:1px solid #eee; border-radius:8px; padding:10px; font-size:calc(13px * var(--app-font-scale, 1)); line-height:1.6; resize:vertical; box-sizing:border-box;"></textarea>
                    <p style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin:4px 0 0;">空一行分一段，最多 12 段；每段会散在雾后不同位置。</p>

                    <div style="display:flex; gap:8px; margin-top:10px;">
                        <div style="flex:1;">
                            <label for="splash-intro-en" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#666; display:block; margin-bottom:4px;">左上角英文提示</label>
                            <input type="text" id="splash-intro-en" maxlength="60" placeholder="TOUCH THE GLASS." style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px 10px; font-size:calc(13px * var(--app-font-scale, 1)); box-sizing:border-box;">
                        </div>
                        <div style="flex:1;">
                            <label for="splash-intro-cn" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#666; display:block; margin-bottom:4px;">左上角中文提示</label>
                            <input type="text" id="splash-intro-cn" maxlength="60" placeholder="用手指擦开这层雾。" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px 10px; font-size:calc(13px * var(--app-font-scale, 1)); box-sizing:border-box;">
                        </div>
                    </div>

                    <div style="margin-top:10px;">
                        <label for="splash-title-input" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#666; display:block; margin-bottom:4px;">手写标题</label>
                        <input type="text" id="splash-title-input" maxlength="16" placeholder="Mist" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px 10px; font-size:calc(13px * var(--app-font-scale, 1)); box-sizing:border-box;">
                        <p style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin:4px 0 0;">建议用英文；留空则不显示。</p>
                    </div>

                    <button type="button" id="splash-save-text-btn" class="btn btn-primary btn-small" style="width:100%; margin-top:10px;">保存文字</button>
                    <p style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin:6px 0 0;">换文字后会改用系统衬线字体（原字体只包含默认文案的字形）。</p>
                </div>

                <div class="form-group" style="margin-top: 16px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 10px;">
                        <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; margin-bottom:0;">擦开底色</label>
                        <button type="button" id="splash-reset-reveal-btn" class="btn btn-small btn-neutral" style="margin:0; padding:4px 10px;">恢复默认</button>
                    </div>
                    <div id="splash-reveal-swatches" style="display:flex; flex-wrap:wrap; gap:10px; align-items:center;"></div>
                </div>

                <div class="form-group" style="display:flex; justify-content:space-between; align-items:center; padding: 12px 0; border-bottom: 1px solid #f5f5f5;">
                    <div>
                        <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; margin-bottom:0;">锁屏时钟</label>
                        <p style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin:4px 0 0;">开屏背景上显示 iPhone 锁屏风格的液态玻璃大时钟，与现实时间同步</p>
                    </div>
                    <label class="kkt-switch">
                        <input type="checkbox" id="splash-clock-toggle">
                        <span class="kkt-slider"></span>
                    </label>
                </div>

                <div class="form-group" style="display:flex; justify-content:space-between; align-items:center; padding: 12px 0; border-bottom: 1px solid #f5f5f5;">
                    <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; margin-bottom:0;">水波纹特效</label>
                    <label class="kkt-switch">
                        <input type="checkbox" id="splash-ripple-toggle">
                        <span class="kkt-slider"></span>
                    </label>
                </div>
                <div class="form-group" style="margin-top: 16px;" id="splash-clock-color-group">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 10px;">
                        <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; margin-bottom:0;">时钟颜色</label>
                        <button type="button" id="splash-reset-clock-btn" class="btn btn-small btn-neutral" style="margin:0; padding:4px 10px;">玻璃白</button>
                    </div>
                    <div id="splash-clock-swatches" style="display:flex; flex-wrap:wrap; gap:10px; align-items:center;"></div>
                    <p style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin:8px 0 0;">时间上方还会显示「X月X日周X」；颜色会调成同色系玻璃渐变。</p>
                </div>
                </div>

                <div class="form-group" style="margin-top: 16px;">
                    <label style="font-weight:bold; font-size:calc(13px * var(--app-font-scale, 1)); color:#333;">背景图</label>
                    <div id="splash-bg-preview" style="height:190px; border-radius:12px; background:#719AE0 center/cover no-repeat; margin-top:8px; border:1px solid #eee;"></div>
                    <div style="display:flex; gap:8px; margin-top:8px;">
                        <input type="file" id="splash-bg-upload" accept="image/*" style="display:none;">
                        <label for="splash-bg-upload" class="btn btn-small btn-primary" style="margin:0; cursor:pointer; padding:8px 14px;">上传图片</label>
                        <button type="button" id="splash-reset-bg-btn" class="btn btn-small btn-neutral" style="margin:0; padding:8px 14px;">恢复默认</button>
                    </div>
                    <p style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; margin:6px 0 0;">图片会压缩后保存在本机；竖图效果最好，横图会自动裁切。</p>
                </div>

                <div style="display:flex; gap:10px; margin-top:18px;">
                    <button type="button" id="splash-preview-btn" class="btn btn-primary" style="flex:1;">预览开屏</button>
                </div>
                <p style="font-size:calc(11px * var(--app-font-scale, 1)); color:#999; text-align:center; margin:10px 0 0;">设置立即保存，下次打开应用生效</p>
            </div>
        </div>

        <!-- 提示音设置模态框 -->
        <div id="sound-settings-modal" class="modal-overlay">
            <div class="modal-window ss-window" style="max-height: 82vh; overflow-y: auto;">
                <!-- ===== 主视图：全局 / 角色专属 / 预设库 ===== -->
                <div id="sound-main-view">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
                        <h3 style="margin: 0;">消息提示音</h3>
                        <button class="icon-btn-simple" onclick="document.getElementById('sound-settings-modal').classList.remove('visible')" aria-label="关闭">✕</button>
                    </div>

                    <!-- 全局提示音（默认收起） -->
                    <div class="ss-group">
                        <div class="ss-group-head" id="global-sound-toggle">
                            <div class="ss-group-text">
                                <div class="ss-group-title">全局提示音</div>
                                <div class="ss-group-sub">角色没单独设置时，都用这里的</div>
                            </div>
                            <span class="ss-arrow" id="global-sound-arrow">›</span>
                        </div>
                        <div class="ss-group-body" id="global-sound-panel" style="display: none;">
                            <div class="ss-row">
                                <span class="ss-label">触发回复提示音</span>
                                <div class="ss-ctrl">
                                    <select id="global-send-sound-select" class="ss-select"></select>
                                    <button type="button" id="test-send-sound-btn" class="ss-icon-btn" title="试听" aria-label="试听">
                                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z"/></svg>
                                    </button>
                                </div>
                            </div>
                            <div class="ss-row">
                                <span class="ss-label">消息通知提示音</span>
                                <div class="ss-ctrl">
                                    <select id="global-receive-sound-select" class="ss-select"></select>
                                    <button type="button" id="test-receive-sound-btn" class="ss-icon-btn" title="试听" aria-label="试听">
                                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z"/></svg>
                                    </button>
                                </div>
                            </div>
                            <div class="ss-row">
                                <span class="ss-label">多条消息连续提示音</span>
                                <label class="kkt-switch" style="margin: 0;">
                                    <input type="checkbox" id="multi-msg-sound-switch" ${db.multiMsgSoundEnabled ? 'checked' : ''}>
                                    <span class="kkt-slider"></span>
                                </label>
                            </div>
                        </div>
                    </div>

                    <!-- 角色专属提示音（默认收起） -->
                    <div class="ss-group">
                        <div class="ss-group-head" id="char-sound-toggle">
                            <div class="ss-group-text">
                                <div class="ss-group-title">角色专属提示音</div>
                                <div class="ss-group-sub">打开后覆盖全局，没开的角色继续用全局</div>
                            </div>
                            <span class="ss-arrow" id="char-sound-arrow">›</span>
                        </div>
                        <div class="ss-group-body" id="char-sound-panel" style="display: none;">
                            <div id="char-sound-list"></div>
                        </div>
                    </div>

                    <!-- 预设库：上传 / 命名 / 列表 -->
                    <div class="ss-preset-box">
                        <div class="ss-preset-head">
                            <span class="ss-preset-title">提示音预设库</span>
                            <div class="ss-preset-head-right">
                                <span class="ss-preset-count" id="sound-preset-count"></span>
                                <button type="button" id="sound-manage-presets-btn" class="ss-btn ss-preset-manage-btn">管理</button>
                            </div>
                        </div>
                        <div class="ss-preset-new">
                            <input type="text" id="sound-preset-name" class="ss-input" placeholder="给这个提示音起个名字">
                            <div class="ss-preset-actions">
                                <input type="file" id="sound-preset-file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac" style="display: none;">
                                <label for="sound-preset-file" class="ss-btn ss-btn-ghost">
                                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0L7 9m5-5l5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
                                    上传音频
                                </label>
                                <span class="ss-or">或</span>
                                <input type="url" id="sound-preset-url" class="ss-input ss-input-url" placeholder="音频 URL（mp3）">
                            </div>
                            <button type="button" id="sound-preset-save-btn" class="ss-btn ss-btn-primary ss-save-btn">保存为预设</button>
                        </div>
                        <div class="ss-preset-list" id="sound-preset-list"></div>
                        <div class="ss-preset-tip" id="sound-preset-tip">上传后即可在上面的下拉里选用</div>
                    </div>
                </div>

                <!-- ===== 管理视图 ===== -->
                <div id="sound-manage-view" style="display: none;">
                    <div class="ss-manage-head">
                        <button type="button" id="sound-manage-back" class="ss-back-btn" aria-label="返回">
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
                        </button>
                        <span class="ss-manage-title">管理提示音预设</span>
                        <span class="ss-manage-slot"></span>
                    </div>
                    <div id="sound-manage-list" class="ss-manage-list"></div>
                </div>
            </div>
        </div>

        <!-- 自定义图标：全屏页（iOS 液态玻璃 · 白底黑字） -->
        <div id="icon-settings-modal" class="modal-overlay full-screen-modal">
            <div class="modal-window icg-window">
                <header class="app-header icg-header">
                    <button type="button" class="back-btn" onclick="document.getElementById('icon-settings-modal').classList.remove('visible')" aria-label="返回">
                        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                    </button>
                    <div class="title-container"><h1 class="title">自定义图标</h1></div>
                    <button type="button" class="action-btn icg-done" onclick="document.getElementById('icon-settings-modal').classList.remove('visible')">完成</button>
                </header>
                <div class="icg-body">
                    <div class="icg-preset">
                        <div class="icg-preset-title">预设库</div>
                        <div class="icg-select-wrap">
                            <select id="icon-preset-select" class="icg-preset-select"><option value="">— 选择预设 —</option></select>
                            <svg class="icg-select-arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
                        </div>
                        <div class="icg-chips">
                            <button type="button" id="icon-apply-preset-btn" class="icg-chip">加载</button>
                            <button type="button" id="icon-save-preset-btn" class="icg-chip">保存</button>
                            <button type="button" id="icon-manage-presets-btn" class="icg-chip">管理</button>
                        </div>
                    </div>
                    <div class="icg-wallpaper">
                        <div class="icg-wallpaper-head">
                            <div>
                                <div class="icg-preset-title">主屏幕壁纸</div>
                                <div class="icg-wallpaper-state" id="wallpaper-state">默认壁纸</div>
                            </div>
                        </div>
                        <div class="icg-wallpaper-row">
                            <div id="wallpaper-preview" class="icg-wallpaper-preview" role="img" aria-label="当前主屏幕壁纸"></div>
                            <div class="icg-wallpaper-info">
                                <div class="icg-wallpaper-tip">点击下方按钮更换主屏幕背景，换完会立即生效；保存预设时会连同当前页的组件一起记住。</div>
                                <div class="icg-chips icg-wallpaper-actions">
                                    <button type="button" id="wallpaper-change-btn" class="icg-chip icg-wallpaper-change">更换壁纸</button>
                                    <button type="button" id="wallpaper-reset-btn" class="icg-chip">恢复默认</button>
                                </div>
                                <input type="file" id="wallpaper-upload" accept="image/*" style="display:none;">
                            </div>
                        </div>
                    </div>
                    <div class="icon-settings-content">
                        ${iconsContentHTML}
                    </div>
                </div>
            </div>
        </div>

        <!-- 图标预设管理：全屏页（同一套白底黑字液态玻璃） -->
        <div id="icon-presets-modal" class="modal-overlay full-screen-modal" style="display:none;">
            <div class="modal-window icg-window">
                <header class="app-header icg-header">
                    <button type="button" class="back-btn" onclick="document.getElementById('icon-presets-modal').classList.remove('visible')" aria-label="返回">
                        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                    </button>
                    <div class="title-container"><h1 class="title">图标预设管理</h1></div>
                    <span class="icg-slot"></span>
                </header>
                <div class="icg-body">
                    <div id="icon-presets-list"></div>
                </div>
            </div>
        </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalsHTML);

        // ===== 消息提示音面板：分组折叠 / 预设库（弹窗节点只注入一次，绑定一次即可） =====
        const bindSoundGroups = () => {
            const mk = (headId, panelId, arrowId) => {
                const head = document.getElementById(headId);
                if (!head || head._bound) return;
                head._bound = true;
                head.addEventListener('click', () => {
                    const panel = document.getElementById(panelId);
                    const arrow = document.getElementById(arrowId);
                    if (!panel) return;
                    const collapsed = panel.style.display === 'none';
                    panel.style.display = collapsed ? '' : 'none';
                    if (arrow) arrow.style.transform = collapsed ? 'rotate(90deg)' : '';
                });
            };
            mk('global-sound-toggle', 'global-sound-panel', 'global-sound-arrow');
            mk('char-sound-toggle', 'char-sound-panel', 'char-sound-arrow');
        };
        bindSoundGroups();

        const bindSoundPresetBox = () => {
            const saveBtn = document.getElementById('sound-preset-save-btn');
            if (saveBtn && !saveBtn._bound) {
                saveBtn._bound = true;
                saveBtn.addEventListener('click', () => window.SoundCenter.saveFromForm());
            }
            const fileInput = document.getElementById('sound-preset-file');
            if (fileInput && !fileInput._bound) {
                fileInput._bound = true;
                fileInput.addEventListener('change', () => window.SoundCenter.handlePresetFile(fileInput));
            }
            const manageBtn = document.getElementById('sound-manage-presets-btn');
            if (manageBtn && !manageBtn._bound) {
                manageBtn._bound = true;
                manageBtn.addEventListener('click', () => window.SoundCenter.openManage());
            }
            const backBtn = document.getElementById('sound-manage-back');
            if (backBtn && !backBtn._bound) {
                backBtn._bound = true;
                backBtn.addEventListener('click', () => window.SoundCenter.closeManage());
            }
            const testSend = document.getElementById('test-send-sound-btn');
            if (testSend && !testSend._bound) {
                testSend._bound = true;
                testSend.addEventListener('click', () => window.SoundCenter.test(db.globalSendSound));
            }
            const testRecv = document.getElementById('test-receive-sound-btn');
            if (testRecv && !testRecv._bound) {
                testRecv._bound = true;
                testRecv.addEventListener('click', () => window.SoundCenter.test(db.globalReceiveSound));
            }
            const selSend = document.getElementById('global-send-sound-select');
            if (selSend && !selSend._bound) {
                selSend._bound = true;
                selSend.addEventListener('change', (e) => {
                    const url = window.SoundCenter.resolveSelectValue(e.target.value);
                    if (url === null) { window.SoundCenter.refreshAll(); return; }
                    db.globalSendSound = url;
                    saveData();
                });
            }
            const selRecv = document.getElementById('global-receive-sound-select');
            if (selRecv && !selRecv._bound) {
                selRecv._bound = true;
                selRecv.addEventListener('change', (e) => {
                    const url = window.SoundCenter.resolveSelectValue(e.target.value);
                    if (url === null) { window.SoundCenter.refreshAll(); return; }
                    db.globalReceiveSound = url;
                    saveData();
                });
            }
        };
        bindSoundPresetBox();
    } else {
        const iconModalWindow = document.getElementById('icon-settings-modal')?.querySelector('.modal-window');
        if (iconModalWindow) {
            const iconListDiv = iconModalWindow.querySelector('.icon-settings-content');
            if (iconListDiv) {
                iconListDiv.innerHTML = iconsContentHTML;
            }
        }
        const globalCssTextarea = document.getElementById('global-beautification-css');
        if (globalCssTextarea) {
            globalCssTextarea.value = db.globalCss || '';
        }
    }

    populateGlobalCssPresetSelect();
    populateFontPresetSelect();
    if (window.SoundCenter) window.SoundCenter.refreshAll();
    else populateSoundPresetSelect();
    populateIconPresetSelect();
    refreshIconWallpaperUI();
    populateFontLibSelects();
    renderCharSoundList();
    if (typeof populateNotificationCssPresetSelect === 'function') populateNotificationCssPresetSelect();
    const notifCssEditor = document.getElementById('notif-css-editor');
    if (notifCssEditor) notifCssEditor.value = db.notificationCss || '';

    const fontSizeSlider = document.getElementById('font-size-slider');
    const fontSizeValue = document.getElementById('font-size-value');
    // 液态玻璃滑杆：把当前值换算成粉色液体的填充比例（--fill）
    const syncFontSliderFill = (el) => {
        const min = parseFloat(el.min) || 0;
        const max = parseFloat(el.max) || 100;
        const pct = ((parseFloat(el.value) - min) / (max - min || 1)) * 100;
        el.style.setProperty('--fill', Math.max(0, Math.min(100, pct)).toFixed(2) + '%');
    };
    if (fontSizeSlider) {
        syncFontSliderFill(fontSizeSlider);
        fontSizeSlider.addEventListener('input', (e) => {
            syncFontSliderFill(e.target);
            const scale = parseFloat(e.target.value);
            fontSizeValue.textContent = `${scale.toFixed(1)}x`;
            applyFontSize(scale);
        });
        fontSizeSlider.addEventListener('change', async (e) => {
            const scale = parseFloat(e.target.value);
            db.fontSizeScale = scale;
            await saveData();
            showToast('字体大小已保存');
        });
    }

    // 模拟手机（事件委托：美化页每次进入都会重新渲染表单）
    document.body.addEventListener('change', async (e) => {
        const t = e.target;
        if (!t || !t.id) return;
        if (t.id === 'sim-phone-switch') {
            db.simPhoneEnabled = t.checked;
            await saveData();
            if (typeof applySimPhone === 'function') applySimPhone();
        } else if (t.id === 'sim-show-time') {
            db.simPhoneShowTime = t.checked;
            await saveData();
            if (typeof applySimPhone === 'function') applySimPhone();
        } else if (t.id === 'sim-show-icons') {
            db.simPhoneShowIcons = t.checked;
            await saveData();
            if (typeof applySimPhone === 'function') applySimPhone();
        } else if (t.id === 'sim-battery-drain') {
            db.simPhoneBatteryDrain = t.checked;
            await saveData();
            if (typeof applySimPhone === 'function') applySimPhone();
        } else if (t.id === 'sim-outside-bg-color' || t.id === 'sim-frame-color') {
            if (t.id === 'sim-outside-bg-color') db.simPhoneOutsideBg = t.value;
            else db.simPhoneFrameColor = t.value;
            await saveData();
            if (typeof applySimPhone === 'function') applySimPhone();
        } else if (t.id === 'sim-icons-css-file') {
            const file = t.files && t.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = async () => {
                db.simPhoneIconsCss = String(reader.result || '');
                if (window.SimPhoneUI && typeof SimPhoneUI.setIconsCss === 'function') SimPhoneUI.setIconsCss(db.simPhoneIconsCss);
                await saveData();
            };
            reader.readAsText(file);
        }
    });

    document.body.addEventListener('input', (e) => {
        const t = e.target;
        if (!t || !t.id) return;
        if (t.id === 'sim-outside-bg-color' || t.id === 'sim-frame-color') {
            const root = document.documentElement;
            if (t.id === 'sim-outside-bg-color') root.style.setProperty('--sim-outside-bg', t.value);
            else root.style.setProperty('--sim-frame-color', t.value);
        }
    });

    // 模式切换（系统原生 select：iOS 上弹出系统自带的选择器，不再用自绘下拉框）
    const uiModeSelect = document.getElementById('ui-mode-select');
    if (uiModeSelect) {
        uiModeSelect.addEventListener('change', () => {
            const mode = uiModeSelect.value;
            const current = db.uiMode || 'mie';
            if (mode === current) return;
            if (typeof CMode !== 'undefined' && CMode.setMode) {
                CMode.setMode(mode);
            } else {
                db.uiMode = mode;
                try { localStorage.setItem('mie_ui_mode', mode); } catch (err) { /* ignore */ }
                saveData().then(() => setTimeout(() => location.reload(), 600));
            }
        });
    }

    // 桌面排法（六选一，系统原生 select）：写入 db.homeArrange 并重渲桌面
    const homeArrangeSelect = document.getElementById('home-arrange-select');
    if (homeArrangeSelect) {
        homeArrangeSelect.addEventListener('change', () => {
            const mode = homeArrangeSelect.value;
            if (mode === (db.homeArrange || 'grid')) return;
            if (window.HomeArrange) {
                window.HomeArrange.set(mode);
                showToast(mode === 'grid' ? '已切回原生排法' : '已切换桌面排法');
            }
        });
    }

    // 点击特效：开关 / 样式下拉 / 大小滑杆（改动即时生效并落盘）
    // 整行可点击折叠：开关打开后再次点这一行，下方的样式设置会收起来（与「灵动岛」一致）
    (function initClickFxUI() {
        const sw = document.getElementById('click-fx-switch');
        if (!sw || !window.ClickEffect) return;
        const panel = document.getElementById('click-fx-cfg');
        const arrow = document.getElementById('click-fx-expand-arrow');
        const scale = document.getElementById('click-fx-scale');
        const scaleVal = document.getElementById('click-fx-scale-val');

        // 展开状态：不落盘，仅在本次渲染内有效；开关打开时默认展开一次
        let expanded = sw.checked;

        const updateArrow = () => {
            if (!arrow) return;
            if (!sw.checked) {
                arrow.style.color = '#ccc';
                arrow.style.transform = 'rotate(0deg)';
            } else if (expanded) {
                arrow.style.color = 'var(--primary-color, #ff6b9d)';
                arrow.style.transform = 'rotate(90deg)';
            } else {
                arrow.style.color = '#bbb';
                arrow.style.transform = 'rotate(0deg)';
            }
        };
        const syncPanel = () => {
            if (panel) panel.style.display = (sw.checked && expanded) ? '' : 'none';
            updateArrow();
        };

        // 供行内 onclick 调用
        window.ClickFxUI = {
            toggleExpand: function () {
                if (!sw.checked) { showToast('先打开点击特效开关哦'); return; }
                expanded = !expanded;
                syncPanel();
            }
        };

        sw.addEventListener('change', () => {
            expanded = sw.checked; // 打开时自动展开、关闭时收起
            window.ClickEffect.set({ on: sw.checked });
            syncPanel();
            if (sw.checked) window.ClickEffect.preview();
        });
        if (scale) {
            scale.addEventListener('input', () => { if (scaleVal) scaleVal.textContent = Number(scale.value).toFixed(1) + 'x'; });
            scale.addEventListener('change', () => {
                window.ClickEffect.set({ scale: Number(scale.value) });
                window.ClickEffect.preview();
            });
        }
        // 特效样式（系统原生 select）
        const clickFxSelect = document.getElementById('click-fx-select');
        if (clickFxSelect) {
            clickFxSelect.addEventListener('change', () => {
                window.ClickEffect.set({ type: clickFxSelect.value });
                window.ClickEffect.preview();
                if (!sw.checked) showToast('已选好样式，打开开关后生效');
            });
        }
        const pv = document.getElementById('click-fx-preview');
        if (pv) pv.addEventListener('click', () => window.ClickEffect.preview());
        syncPanel(); // 首次渲染对齐箭头与面板
    })();

// === 魔法光效（小小魔法 · 手势施法光轨）：每个魔法一套自己专属的参数（db.magicFx.perSpell[魔法id]），施法时长全部魔法共用（db.magicFx.duration）===
    (function () {
        const GC = window.GlowCursor;
        const cfg = document.getElementById('magic-fx-cfg');
        const arrow = document.getElementById('magic-fx-expand-arrow');
        if (!GC || !cfg) return;
        if (window.__mfPreviewHandle) {
            try { window.__mfPreviewHandle.destroy(); } catch (e) { /* ignore */ }
            window.__mfPreviewHandle = null;
        }
        const $ = id => document.getElementById(id);
        const spellList = (window.ChatMagic && window.ChatMagic.spells) || [];
        const previewEl = $('mf-preview');
        const spellSel = $('mf-preview-spell');
        const previewHint = $('mf-preview-hint');
        /* 选魔法时的晶球粒子（Crystalized Ball）预览与控件 */
        const CBx = window.CrystalBall;
        const cbPreviewEl = $('mc-preview');
        const cbPreviewHint = $('mc-preview-hint');
        let cbPreview = null;
        let cbPreviewBound = false;

        let expanded = false;
        let previewHandle = null;
        let previewBound = false;

        function curSpell() {
            const id = spellSel ? spellSel.value : '';
            return spellList.find(x => x.id === id) || spellList[0] || { id: 'fanhua', name: '反话魔法', color: '#7b4dff', deep: '#5a2ce0' };
        }

        function syncPreviewSkin() {
            if (!previewEl) return;
            // 预览框跟施法页一样：深黑底（不透明），不加任何颜色
            previewEl.style.background = '#111113';
        }

        // 把下面所有控件回填成「当前选中魔法」的参数（换魔法 / 改完 / 重置 都调它）
        function syncControls() {
            const sp = curSpell();
            const c = GC.spellConfig(sp);
            const setR = (id, v, fmt) => { const el = $(id), lab = $(id + '-val'); if (el) el.value = v; if (lab) lab.textContent = fmt(Number(v)); };
            const setC = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
            const setV = (id, v) => { const el = $(id); if (el) el.value = v; };
            const g = GC.settings();
            setV('mf-preset', c.preset || 'comet');
            setR('mf-duration', g.duration, v => v.toFixed(1) + ' 秒');
            setC('mf-follow', c.useSpellColor !== false);
            setV('mf-color', (c.useSpellColor !== false) ? (sp.color || c.color || '#7b4dff') : (c.color || '#7b4dff'));
            setC('mf-sec-auto', c.secondaryAuto !== false);
            setV('mf-secondary', (c.secondaryAuto !== false) ? (sp.deep || c.secondaryColor || '#5a2ce0') : (c.secondaryColor || '#5a2ce0'));
            setR('mf-width', c.trailWidth, v => v.toFixed(1) + 'px');
            setR('mf-linger', c.linger, v => v.toFixed(1) + ' 秒');
            setR('mf-intensity', c.intensity, v => v.toFixed(1));
            setR('mf-glow', c.glow, v => v.toFixed(1));
            setR('mf-hotspot', c.hotspot, v => v.toFixed(1));
            setR('mf-follow-speed', c.followSpeed, v => v.toFixed(2));
            setR('mf-grain', c.grain, v => v.toFixed(2));
            setC('mf-burst', c.clickBurst !== false);
            setV('mf-quality', c.quality || 'medium');
            setV('mf-theme', c.theme || 'dark');
            setV('mf-dpr', String(c.maxDevicePixelRatio || 2));
            syncPreviewSkin();
            if (previewHandle && previewHandle.setOptions) {
                try { previewHandle.setOptions(GC.resolveFor(sp)); } catch (e) { /* ignore */ }
            }
            syncCrystalControls();
        }

        // 晶球粒子（选魔法界面）：把控件回填成「当前选中魔法」的晶球参数，并实时更新晶球预览
        function syncCrystalControls() {
            if (!cbPreviewEl) return;
            cbPreviewEl.style.background = '#111113';
            if (!CBx) return;
            const sp = curSpell();
            const c = CBx.spellConfig(sp);
            const setR = (id, v, fmt) => { const el = $(id), lab = $(id + '-val'); if (el) el.value = v; if (lab) lab.textContent = fmt(Number(v)); };
            const setC = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
            const setV = (id, v) => { const el = $(id); if (el) el.value = v; };
            setV('mc-preset', c.preset || 'plasma');
            setC('mc-cfollow', c.followSpellColor !== false);
            setV('mc-color', (c.followSpellColor !== false) ? (sp.color || c.color || '#7b4dff') : (c.color || '#7b4dff'));
            setR('mc-size', c.size, v => v.toFixed(2));
            setR('mc-pcount', c.particleCount, v => v.toFixed(0));
            setR('mc-fill', c.fill, v => v.toFixed(2));
            setV('mc-motion', c.motion || 'rise');
            setV('mc-shape', c.particleShape || 'square');
            setR('mc-depth', c.depth, v => v.toFixed(2));
            setR('mc-sway', c.sway, v => v.toFixed(2));
            setR('mc-twinkle', c.twinkle, v => v.toFixed(2));
            setR('mc-dspeed', c.dustSpeed, v => v.toFixed(2));
            setR('mc-hover', c.hoverStrength, v => v.toFixed(2));
            if (cbPreview && cbPreview.setOptions) {
                try { const o = CBx.resolveFor(sp); o.maxDpr = 1.5; cbPreview.setOptions(o); } catch (e) { /* ignore */ }
            }
        }
        function destroyCbPreview() {
            if (cbPreview) { try { cbPreview.destroy(); } catch (e) { /* ignore */ } cbPreview = null; }
            if (window.__mcPreviewHandle) window.__mcPreviewHandle = null;
        }
        function ensureCbPreview() {
            if (!cbPreviewEl || !CBx) return;
            destroyCbPreview();
            try {
                const o = CBx.resolveFor(curSpell()); o.maxDpr = 1.5;
                cbPreview = CBx.create(cbPreviewEl, o);
            } catch (e) { cbPreview = null; }
            window.__mcPreviewHandle = cbPreview;
            if (cbPreviewHint) cbPreviewHint.style.opacity = '';
            if (!cbPreviewBound) {
                cbPreviewBound = true;
                cbPreviewEl.addEventListener('pointerdown', () => { if (cbPreviewHint) cbPreviewHint.style.opacity = '0'; }, { passive: true });
            }
        }

        function destroyPreview() {
            if (previewHandle) { try { previewHandle.destroy(); } catch (e) { /* ignore */ } previewHandle = null; }
            if (window.__mfPreviewHandle) window.__mfPreviewHandle = null;
        }
        function ensurePreview() {
            if (!previewEl) return;
            destroyPreview();
            try { previewHandle = GC.create(previewEl, GC.resolveFor(curSpell())); } catch (e) { previewHandle = null; }
            window.__mfPreviewHandle = previewHandle;
            syncPreviewSkin();
            if (previewHint) previewHint.style.opacity = '';
            if (!previewBound) {
                previewBound = true;
                previewEl.addEventListener('pointerdown', () => { if (previewHint) previewHint.style.opacity = '0'; }, { passive: true });
            }
        }

        const syncArrow = () => {
            if (!arrow) return;
            arrow.style.transform = expanded ? 'rotate(90deg)' : 'rotate(0deg)';
            arrow.style.color = expanded ? '#000' : '#bbb';
        };
        window.MagicFxUI = {
            toggleExpand: function () {
                expanded = !expanded;
                cfg.style.display = expanded ? '' : 'none';
                syncArrow();
                // 展开才建预览（省性能），收起就销毁
                if (expanded) { syncControls(); ensurePreview(); ensureCbPreview(); } else { destroyPreview(); destroyCbPreview(); }
            }
        };
        syncArrow();

        // 改参数：只写进「当前选中的魔法」自己的参数里
        const markCustom = () => {
            GC.setSpell(curSpell(), { preset: 'custom' });
            const p = $('mf-preset'); if (p) p.value = 'custom';
        };

        // 施法时长：全部魔法共用
        const durEl = $('mf-duration'), durLab = $('mf-duration-val');
        if (durEl) {
            durEl.addEventListener('input', () => { if (durLab) durLab.textContent = Number(durEl.value).toFixed(1) + ' 秒'; });
            durEl.addEventListener('change', () => {
                if (durLab) durLab.textContent = Number(durEl.value).toFixed(1) + ' 秒';
                GC.set({ duration: Number(durEl.value) });
            });
        }

        function bindRange(id, key, fmt, isVisual) {
            const el = $(id), lab = $(id + '-val');
            if (!el) return;
            el.addEventListener('input', () => { if (lab) lab.textContent = fmt(Number(el.value)); });
            el.addEventListener('change', () => {
                if (lab) lab.textContent = fmt(Number(el.value));
                const patch = {}; patch[key] = Number(el.value);
                GC.setSpell(curSpell(), patch);
                if (isVisual) markCustom();
                syncControls();
            });
        }
        function bindCheck(id, key) {
            const el = $(id);
            if (!el) return;
            el.addEventListener('change', () => {
                const patch = {}; patch[key] = el.checked;
                GC.setSpell(curSpell(), patch);
                syncControls();
            });
        }
        function bindSelect(id, key, num) {
            const el = $(id);
            if (!el) return;
            el.addEventListener('change', () => {
                const patch = {}; patch[key] = num ? Number(el.value) : el.value;
                GC.setSpell(curSpell(), patch);
            });
        }

        bindRange('mf-width', 'trailWidth', v => v.toFixed(1) + 'px', true);
        bindRange('mf-linger', 'linger', v => v.toFixed(1) + ' 秒', true);
        bindRange('mf-intensity', 'intensity', v => v.toFixed(1), true);
        bindRange('mf-glow', 'glow', v => v.toFixed(1), true);
        bindRange('mf-hotspot', 'hotspot', v => v.toFixed(1), true);
        bindRange('mf-follow-speed', 'followSpeed', v => v.toFixed(2), true);
        bindRange('mf-grain', 'grain', v => v.toFixed(2), true);
        bindCheck('mf-follow', 'useSpellColor');
        bindCheck('mf-sec-auto', 'secondaryAuto');
        bindCheck('mf-burst', 'clickBurst');
        bindSelect('mf-quality', 'quality', false);
        bindSelect('mf-theme', 'theme', false);
        bindSelect('mf-dpr', 'maxDevicePixelRatio', true);

        // 自选颜色：选了就自动把该魔法的「跟随魔法」关掉，立刻用这个颜色
        const colorIn = $('mf-color');
        if (colorIn) colorIn.addEventListener('change', () => {
            GC.setSpell(curSpell(), { color: colorIn.value, useSpellColor: false });
            syncControls();
        });
        const secIn = $('mf-secondary');
        if (secIn) secIn.addEventListener('change', () => {
            GC.setSpell(curSpell(), { secondaryColor: secIn.value, secondaryAuto: false });
            syncControls();
        });

        // 换魔法：控件 + 预览都切成这个魔法自己的参数
        if (spellSel) spellSel.addEventListener('change', () => { syncControls(); });

        const presetSel = $('mf-preset');
        if (presetSel) {
            presetSel.addEventListener('change', () => {
                const p = GC.PRESETS.find(x => x.id === presetSel.value);
                if (!p) return;
                if (p.v) {
                    GC.setSpell(curSpell(), Object.assign({ preset: p.id }, p.v));
                    syncControls();
                    showToast('「' + curSpell().name + '」已换成「' + p.name + '」');
                } else {
                    GC.setSpell(curSpell(), { preset: p.id });
                }
            });
        }
        const resetBtn = $('mf-reset');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                GC.resetSpell(curSpell());
                syncControls();
                showToast('「' + curSpell().name + '」的光效已恢复默认');
            });
        }

        // ── 选魔法时的晶球粒子（Crystalized Ball）：每个魔法各自一套，写进 perSpell[魔法id].ball ──
        const cbMarkCustom = () => {
            if (!CBx) return;
            CBx.setSpell(curSpell(), { preset: 'custom' });
            const p = $('mc-preset'); if (p) p.value = 'custom';
        };
        function cbBindRange(id, key, fmt) {
            const el = $(id), lab = $(id + '-val');
            if (!el || !CBx) return;
            el.addEventListener('input', () => { if (lab) lab.textContent = fmt(Number(el.value)); });
            el.addEventListener('change', () => {
                if (lab) lab.textContent = fmt(Number(el.value));
                const patch = {}; patch[key] = Number(el.value);
                CBx.setSpell(curSpell(), patch);
                cbMarkCustom();
                syncControls();
            });
        }
        function cbBindSelect(id, key) {
            const el = $(id);
            if (!el || !CBx) return;
            el.addEventListener('change', () => {
                const patch = {}; patch[key] = el.value;
                CBx.setSpell(curSpell(), patch);
                cbMarkCustom();
                syncControls();
            });
        }
        cbBindRange('mc-size', 'size', v => v.toFixed(2));
        cbBindRange('mc-pcount', 'particleCount', v => v.toFixed(0));
        cbBindRange('mc-fill', 'fill', v => v.toFixed(2));
        cbBindRange('mc-depth', 'depth', v => v.toFixed(2));
        cbBindRange('mc-sway', 'sway', v => v.toFixed(2));
        cbBindRange('mc-twinkle', 'twinkle', v => v.toFixed(2));
        cbBindRange('mc-dspeed', 'dustSpeed', v => v.toFixed(2));
        cbBindRange('mc-hover', 'hoverStrength', v => v.toFixed(2));
        cbBindSelect('mc-motion', 'motion');
        cbBindSelect('mc-shape', 'particleShape');

        const cbPresetSel = $('mc-preset');
        if (cbPresetSel && CBx) {
            cbPresetSel.addEventListener('change', () => {
                const val = cbPresetSel.value;
                if (val === 'custom') { CBx.setSpell(curSpell(), { preset: 'custom' }); syncControls(); return; }
                const p = CBx.PRESETS[val];
                if (!p) return;
                // 预设只换粒子的形状/动效参数（球框/电弧已去掉），颜色仍然按「粒子颜色跟随魔法」开关来（想换颜色用下面自选颜色）
                CBx.setSpell(curSpell(), {
                    preset: val,
                    particleCount: Math.min(p.particleCount, 4000), fill: p.fill, motion: p.motion, particleShape: p.particleShape,
                    depth: p.depth, sway: p.sway, twinkle: p.twinkle, dustSpeed: p.dustSpeed
                });
                syncControls();
                const info = CBx.PRESET_LIST.find(x => x.id === val);
                showToast('「' + curSpell().name + '」的粒子已换成「' + (info ? info.name : val) + '」');
            });
        }
        const cbFollow = $('mc-cfollow');
        if (cbFollow && CBx) cbFollow.addEventListener('change', () => { CBx.setSpell(curSpell(), { followSpellColor: cbFollow.checked }); syncControls(); });
        const cbColorIn = $('mc-color');
        if (cbColorIn && CBx) cbColorIn.addEventListener('change', () => { CBx.setSpell(curSpell(), { color: cbColorIn.value, followSpellColor: false }); syncControls(); });
        const cbReset = $('mc-reset');
        if (cbReset && CBx) cbReset.addEventListener('click', () => { CBx.resetSpell(curSpell()); syncControls(); showToast('「' + curSpell().name + '」的粒子已恢复默认'); });

        syncControls();
    })();

    const globalCssTextarea = document.getElementById('global-beautification-css');
    if (globalCssTextarea) {
        globalCssTextarea.value = db.globalCss || '';
    }

    // 常驻小手机（mini_phone.js）：注入到「个性化」分组、自定义图标下方（折叠项）
    try {
        const mpAnchor = document.getElementById('mp-settings-anchor');
        window.MiniPhone && window.MiniPhone.renderSettings && window.MiniPhone.renderSettings(mpAnchor || container);
        window.PaperSettings && window.PaperSettings.renderSettings && window.PaperSettings.renderSettings(mpAnchor || container);
    } catch (e) { /* 注入失败不影响美化页 */ }
}

function populateIconPresetSelect() {
    const select = document.getElementById('icon-preset-select');
    if (!select) return;
    const presets = db.iconPresets || [];
    select.innerHTML = '<option value="">— 选择预设 —</option>';
    presets.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        select.appendChild(opt);
    });
}

function deepClone(v) {
    return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

function currentHomePageForPreset() {
    // 如果主屏此刻可见，直接按实际滚动位置算；在美化 App 里主屏 display:none 时退回最近一次记录的页码
    try {
        const swiper = document.getElementById('home-screen-swiper');
        if (swiper && swiper.clientWidth > 0) {
            return Math.max(0, Math.round(swiper.scrollLeft / swiper.clientWidth));
        }
    } catch (e) { /* ignore */ }
    if (typeof currentPageIndex !== 'undefined' && Number.isFinite(currentPageIndex)) {
        return Math.max(0, Math.floor(currentPageIndex));
    }
    return 0;
}

function capturePageWidgetSnapshot(pageIndex) {
    const pages = Array.isArray(db.homeLayoutPages) ? db.homeLayoutPages : [];
    const idx = Math.max(0, Math.min(pageIndex || 0, Math.max(0, pages.length - 1)));
    const pageIds = Array.isArray(pages[idx]) ? pages[idx] : [];
    const widgets = Array.isArray(db.addedWidgets) ? db.addedWidgets : [];
    const templates = Array.isArray(db.widgetTemplates) ? db.widgetTemplates : [];
    const pins = (db.homeLayoutPins && typeof db.homeLayoutPins === 'object') ? db.homeLayoutPins : {};

    const pageWidgets = [];
    const placements = [];
    pageIds.forEach((id, order) => {
        const inst = widgets.find(w => w && w.id === id);
        if (!inst) return;
        pageWidgets.push(deepClone(inst));
        const pin = pins[id];
        placements.push({
            id,
            order,
            pin: (pin && Number.isInteger(pin.r) && Number.isInteger(pin.c)) ? { r: pin.r, c: pin.c } : null
        });
    });
    const usedTemplateIds = [...new Set(pageWidgets.map(w => w && w.templateId).filter(Boolean))];
    const pageWidgetTemplates = usedTemplateIds
        .map(tid => templates.find(t => t && t.id === tid))
        .filter(Boolean)
        .map(deepClone);
    return {
        pageIndex: idx,
        pageWidgets,
        pageWidgetTemplates,
        pageWidgetPlacements: placements
    };
}

function applyPageWidgetSnapshot(snap) {
    const targetPage = Math.max(0, parseInt(snap.pageIndex, 10) || 0);
    const savedWidgets = Array.isArray(snap.pageWidgets) ? deepClone(snap.pageWidgets) : [];
    const savedTemplates = Array.isArray(snap.pageWidgetTemplates) ? deepClone(snap.pageWidgetTemplates) : [];
    const placements = Array.isArray(snap.pageWidgetPlacements) ? deepClone(snap.pageWidgetPlacements) : [];

    if (!Array.isArray(db.homeLayoutPages) || !db.homeLayoutPages.length) db.homeLayoutPages = [[]];
    while (db.homeLayoutPages.length <= targetPage) db.homeLayoutPages.push([]);
    if (!Array.isArray(db.addedWidgets)) db.addedWidgets = [];
    if (!Array.isArray(db.widgetTemplates)) db.widgetTemplates = [];
    if (!db.homeLayoutPins || typeof db.homeLayoutPins !== 'object') db.homeLayoutPins = {};

    // 组件模板一起恢复：预设保存后模板被删除/改坏也能按当时的样子回来
    savedTemplates.forEach(tpl => {
        if (!tpl || !tpl.id) return;
        const idx = db.widgetTemplates.findIndex(t => t && t.id === tpl.id);
        if (idx >= 0) db.widgetTemplates[idx] = deepClone(tpl);
        else db.widgetTemplates.push(deepClone(tpl));
    });

    const savedById = new Map();
    savedWidgets.forEach(w => { if (w && w.id) savedById.set(w.id, deepClone(w)); });
    const savedIds = new Set(savedById.keys());

    // 只处理预设记录的那一页：当前页里多出来的组件移除，其它页面的组件保持不动
    const knownWidgetIds = new Set(db.addedWidgets.map(w => w && w.id).filter(Boolean));
    const targetBefore = Array.isArray(db.homeLayoutPages[targetPage]) ? db.homeLayoutPages[targetPage] : [];
    const removedIds = new Set();
    targetBefore.forEach(id => {
        if (savedIds.has(id)) return;
        if (knownWidgetIds.has(id) || (typeof id === 'string' && id.indexOf('custom-widget-') === 0)) removedIds.add(id);
    });
    if (removedIds.size) {
        db.addedWidgets = db.addedWidgets.filter(w => !removedIds.has(w.id));
        removedIds.forEach(id => { delete db.homeLayoutPins[id]; });
    }

    // 把预设里的组件从所有旧页面摘掉（防止原来被挪到别的页后重复），旧实例也先移除再换成预设里的版本
    if (savedIds.size) {
        db.homeLayoutPages = db.homeLayoutPages.map(page => (Array.isArray(page) ? page : []).filter(id => !savedIds.has(id)));
        db.addedWidgets = db.addedWidgets.filter(w => !savedIds.has(w.id));
        savedById.forEach(w => db.addedWidgets.push(deepClone(w)));
    }
    if (!Array.isArray(db.homeLayoutPages[targetPage])) db.homeLayoutPages[targetPage] = [];
    if (removedIds.size) {
        db.homeLayoutPages[targetPage] = db.homeLayoutPages[targetPage].filter(id => !removedIds.has(id));
    }

    // 还原组件在页面里的顺序与钉住的格子
    const placementMap = new Map();
    placements.forEach(p => {
        if (p && p.id && savedIds.has(p.id)) placementMap.set(p.id, p);
    });
    savedIds.forEach(id => {
        const p = placementMap.get(id);
        if (p && p.pin && Number.isInteger(p.pin.r) && Number.isInteger(p.pin.c)) {
            db.homeLayoutPins[id] = { r: p.pin.r, c: p.pin.c };
        } else {
            delete db.homeLayoutPins[id];
        }
    });
    const orderedIds = [...savedIds].sort((a, b) => {
        const pa = placementMap.get(a), pb = placementMap.get(b);
        const oa = pa && Number.isInteger(pa.order) ? pa.order : Number.MAX_SAFE_INTEGER;
        const ob = pb && Number.isInteger(pb.order) ? pb.order : Number.MAX_SAFE_INTEGER;
        return oa - ob;
    });
    const targetPageIds = db.homeLayoutPages[targetPage] || [];
    orderedIds.forEach(id => {
        const p = placementMap.get(id);
        const order = p && Number.isInteger(p.order) ? p.order : targetPageIds.length;
        targetPageIds.splice(Math.max(0, Math.min(order, targetPageIds.length)), 0, id);
    });
    db.homeLayoutPages[targetPage] = targetPageIds;
    db.homeLayoutOrder = db.homeLayoutPages.flat();
    return targetPage;
}

function captureDesktopSnapshot() {
    // 预设记录三样：当前全部 App 图标 + 当前主屏幕壁纸 + 当前这一页上的组件（实例/模板/位置）
    const pageIndex = currentHomePageForPreset();
    return Object.assign({
        icons: deepClone(db.customIcons || {}),
        wallpaper: db.wallpaper || ''
    }, capturePageWidgetSnapshot(pageIndex));
}

function applyDesktopSnapshot(snap) {
    if (!snap || typeof snap !== 'object') return false;
    // 全部 App 图标：直接替换整张自定义图标表，不需要自定义的 App 回到默认图标
    db.customIcons = deepClone(snap.icons || {});
    // 壁纸：新预设带 wallpaper 字段（空壁纸也照样套用）；旧预设没有这个字段时保留当前壁纸
    if (Object.prototype.hasOwnProperty.call(snap, 'wallpaper')) {
        db.wallpaper = snap.wallpaper || '';
    }
    // 组件：只有带 pageWidgets 的新预设才恢复当前页组件，旧预设保持现有组件不动
    if (Object.prototype.hasOwnProperty.call(snap, 'pageWidgets')) {
        applyPageWidgetSnapshot(snap);
    }
    return true;
}

function presetSnapshot(preset) {
    if (preset && preset.snapshot && typeof preset.snapshot === 'object') return preset.snapshot;
    const snap = { icons: (preset && preset.icons) || {} };
    if (preset && Object.prototype.hasOwnProperty.call(preset, 'wallpaper')) snap.wallpaper = preset.wallpaper;
    return snap;
}

function describePreset(preset) {
    const snap = presetSnapshot(preset);
    const iconCount = Object.keys(snap.icons || {}).length;
    const parts = [iconCount ? `${iconCount} 个自定义图标` : '全部默认图标'];
    if (snap.wallpaper) parts.push('壁纸');
    if (Array.isArray(snap.pageWidgets) && snap.pageWidgets.length) parts.push(`${snap.pageWidgets.length} 个组件`);
    return parts.join(' · ');
}

function saveCurrentIconsAsPreset() {
    const snap = captureDesktopSnapshot();
    if (!Object.keys(snap.icons).length && !snap.wallpaper && !(snap.pageWidgets || []).length) return showToast('当前没有可保存的图标、壁纸或组件');

    openGlassNameModal({
        title: '保存预设',
        hint: '会保存当前全部 App 图标、主屏幕壁纸，以及当前页的组件和位置，应用时一起切换',
        placeholder: '预设名称',
        onConfirm: async (name) => {
            if (!Array.isArray(db.iconPresets)) db.iconPresets = [];
            const idx = db.iconPresets.findIndex(p => p.name === name);
            const preset = { name, icons: snap.icons, wallpaper: snap.wallpaper, snapshot: snap };
            if (idx >= 0) db.iconPresets[idx] = preset;
            else db.iconPresets.push(preset);
            await saveData();
            populateIconPresetSelect();
            refreshIconWallpaperUI();
            showToast(describePreset(preset) + ' 已保存');
        }
    });
}

async function applyIconPreset(name) {
    const presets = db.iconPresets || [];
    const preset = presets.find(p => p.name === name);
    if (!preset) return showToast('未找到该预设');

    const snap = presetSnapshot(preset);
    const hasPageWidgets = Object.prototype.hasOwnProperty.call(snap, 'pageWidgets');
    // 旧预设只有 icons 字段，缺 wallpaper / pageWidgets 字段就保留当前对应状态
    applyDesktopSnapshot(snap);
    if (typeof applyWallpaper === 'function') applyWallpaper(db.wallpaper || '');
    await saveData();
    renderCustomizeForm();
    // 重渲主屏幕：所有 App 图标、壁纸和当前页组件一起换成预设里保存的状态
    setupHomeScreen();
    if (hasPageWidgets) {
        try {
            const pageIdx = Math.max(0, parseInt(snap.pageIndex, 10) || 0);
            if (typeof currentPageIndex !== 'undefined') currentPageIndex = pageIdx;
            if (typeof restoreHomePageIndex === 'function') restoreHomePageIndex(pageIdx);
        } catch (e) { /* ignore */ }
    }
    refreshIconWallpaperUI();
    showToast(hasPageWidgets ? '预设已应用，图标、壁纸和当前页组件已切换' : '预设已应用，图标和壁纸已切换');
}

function openIconManageModal() {
    const modal = document.getElementById('icon-presets-modal');
    const list = document.getElementById('icon-presets-list');
    if (!modal || !list) return;

    list.innerHTML = '';
    const presets = db.iconPresets || [];
    if (!presets.length) {
        list.innerHTML = '<div class="icg-empty">还没有预设<br>在「自定义图标」页调好图标、壁纸和当前页组件后点「保存」即可</div>';
    } else {
        presets.forEach((p, idx) => {
            const row = document.createElement('div');
            row.className = 'icg-preset-row';

            const count = describePreset(p);
            row.innerHTML = `
                <div class="icg-preset-info">
                    <div class="icg-preset-name">${p.name}</div>
                    <div class="icg-preset-count">${count}</div>
                </div>
                <div class="icg-chips">
                    <button type="button" class="icg-chip" data-icon-preset-apply="${idx}">加载</button>
                    <button type="button" class="icg-chip" data-icon-preset-delete="${idx}">删除</button>
                </div>
            `;
            list.appendChild(row);
        });
    }

    modal.style.display = '';
    modal.classList.add('visible');

    list.onclick = async (e) => {
        const applyBtn = e.target.closest('[data-icon-preset-apply]');
        if (applyBtn) {
            const idx = parseInt(applyBtn.dataset.iconPresetApply);
            const preset = db.iconPresets[idx];
            if (preset) {
                modal.classList.remove('visible');
                await applyIconPreset(preset.name);
            }
            return;
        }
        const deleteBtn = e.target.closest('[data-icon-preset-delete]');
        if (deleteBtn) {
            const idx = parseInt(deleteBtn.dataset.iconPresetDelete);
            if (confirm('确定删除此预设？')) {
                db.iconPresets.splice(idx, 1);
                await saveData();
                populateIconPresetSelect();
                openIconManageModal();
                showToast('预设已删除');
            }
        }
    };
}
