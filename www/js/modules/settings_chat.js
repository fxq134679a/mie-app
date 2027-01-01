// --- 聊天设置与管理逻辑 ---

// A 模式「角色头像」行里的当前头像缩略图（与隐藏的旧预览图同步）
function syncCharRowAvatarPreview(src) {
    const img = document.getElementById('setting-char-avatar-row-preview');
    if (!img) return;
    if (src) img.src = src;
    else img.removeAttribute('src');
}

// 角色专属提示音的下拉选项：跟随全局 + 预设库列表（当前值是没入过库的自定义 URL 时原样保留）
function charSoundOptionsHTML(currentUrl) {
    const list = (window.SoundCenter && window.SoundCenter.presets) ? window.SoundCenter.presets() : [];
    const idx = (window.SoundCenter && window.SoundCenter.indexOfUrl) ? window.SoundCenter.indexOfUrl(currentUrl) : -1;
    let html = `<option value=""${!currentUrl ? ' selected' : ''}>跟随全局提示音</option>`;
    if (currentUrl && idx < 0) {
        html += `<option value="${String(currentUrl).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" selected>当前自定义音频</option>`;
    }
    if (!list.length) {
        html += '<option value="" disabled>先到「美化 → 消息提示音」上传预设</option>';
    }
    list.forEach((p, i) => {
        const name = String(p.name || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        html += `<option value="p:${i}"${i === idx ? ' selected' : ''}>${name}</option>`;
    });
    return html;
}

// 把下拉的 p:N 值还原成音频 URL；非预设值原样放行（兼容历史自定义 URL）
function charSoundResolve(v) {
    if (!v) return '';
    if (window.SoundCenter && window.SoundCenter.resolveSelectValue) {
        return window.SoundCenter.resolveSelectValue(v);
    }
    return v;
}

// ===== 聊天背景 =====

function setChatRoomBgImage(url) {
    const room = document.getElementById('chat-room-screen');
    if (!room) return;
    room.style.setProperty('--chat-bg-image', url ? `url("${url}")` : 'none');
}

// ===== 头像大小（聊天页角色头像 + 我的头像，圆形/方形共用同一尺寸） =====
const CHAT_AVATAR_SIZE_MIN = 24;
const CHAT_AVATAR_SIZE_MAX = 60;
const CHAT_AVATAR_SIZE_DEFAULT = 36;

function clampChatAvatarSize(v) {
    const n = parseInt(v, 10);
    if (!isFinite(n)) return CHAT_AVATAR_SIZE_DEFAULT;
    return Math.max(CHAT_AVATAR_SIZE_MIN, Math.min(CHAT_AVATAR_SIZE_MAX, n));
}

// 写全局变量并刷新滑杆右侧的 px 标签（聊天页 .message-avatar 与 A 模式 .a-avatar 都吃这个变量）
function applyChatAvatarSize(size) {
    const px = clampChatAvatarSize(size);
    document.documentElement.style.setProperty('--chat-avatar-size', px + 'px');
    const label = document.getElementById('setting-avatar-size-value');
    if (label) label.textContent = px + 'px';
    return px;
}

// 打开设置面板时按角色回填头像大小滑杆
function syncChatAvatarSizeUI(char) {
    const slider = document.getElementById('setting-avatar-size');
    const px = clampChatAvatarSize(char && char.avatarSize !== undefined ? char.avatarSize : CHAT_AVATAR_SIZE_DEFAULT);
    if (slider) slider.value = px;
    applyChatAvatarSize(px);
}

// ===== 专属模型：私聊与群聊共用 =====

function exclusiveApiPrefix(scope) {
    return scope === 'group' ? 'setting-group-exclusive-api' : 'setting-exclusive-api';
}

// 「专属模型」这一行跟着「使用专属模型」开关一起显隐
function setExclusiveModelRowVisible(scope, visible) {
    const row = document.getElementById(exclusiveApiPrefix(scope) + '-model-row');
    if (row) row.style.display = visible ? 'flex' : 'none';
    // 专属模型行隐藏时，"使用专属模型"行就是组里最后可见行，去掉多余的底部分割线
    if (scope === 'private') {
        const switchEl = document.getElementById('setting-exclusive-api-enabled');
        const item = switchEl ? switchEl.closest('.kkt-item') : null;
        if (item) item.style.borderBottom = visible ? '' : 'none';
    }
}

// 打开设置时先把已存的模型填回去，避免列表没拉取就显示空
function renderExclusiveModelSelect(scope, savedModel) {
    const select = document.getElementById(exclusiveApiPrefix(scope) + '-model');
    if (!select) return;
    select.innerHTML = '';
    const opt = document.createElement('option');
    if (savedModel) {
        opt.value = savedModel;
        opt.textContent = savedModel;
        select.appendChild(opt);
    } else {
        opt.value = '';
        opt.textContent = '请先拉取模型';
        select.appendChild(opt);
    }
}

function fillExclusiveModelSelect(scope, models, keepValue) {
    const select = document.getElementById(exclusiveApiPrefix(scope) + '-model');
    if (!select) return;
    select.innerHTML = '';
    if (!models.length) {
        select.innerHTML = '<option value="">未找到可用模型</option>';
        return;
    }
    models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        select.appendChild(opt);
    });
    if (keepValue && models.includes(keepValue)) select.value = keepValue;
}

// 用所选 API 预设自带的地址和密钥去拉模型列表
async function fetchExclusiveApiModels(scope) {
    const prefix = exclusiveApiPrefix(scope);
    const presetSelect = document.getElementById(prefix + '-preset-select');
    const fetchBtn = document.getElementById(prefix + '-fetch-btn');
    if (!presetSelect) return;

    const current = document.getElementById(prefix + '-model') ? document.getElementById(prefix + '-model').value : '';
    const preset = (db.apiPresets || []).find(p => p.name === presetSelect.value);
    const data = preset && preset.data ? preset.data : {};
    let apiUrl = (data.apiUrl || '').trim();
    const apiKey = (data.apiKey || '').trim();
    const provider = data.provider || 'newapi';

    if (!presetSelect.value) return showToast('请先选择 API 预设！');
    if (!apiUrl || !apiKey) return showToast('这个预设还没填 API 地址和密钥！');
    if (apiUrl.endsWith('/')) apiUrl = apiUrl.slice(0, -1);
    if (typeof BLOCKED_API_DOMAINS !== 'undefined' && BLOCKED_API_DOMAINS.some(domain => apiUrl.includes(domain))) {
        return showToast('该 API 站点已被屏蔽，无法使用！');
    }

    const endpoint = provider === 'gemini'
        ? `${apiUrl}/v1beta/models?key=${getRandomValue(apiKey)}`
        : `${apiUrl}/v1/models`;

    if (fetchBtn) {
        fetchBtn.disabled = true;
        fetchBtn.classList.add('loading');
    }
    try {
        const headers = provider === 'gemini' ? {} : { Authorization: `Bearer ${apiKey}` };
        const response = await fetch(endpoint, { method: 'GET', headers });
        if (!response.ok) {
            const err = new Error(`网络响应错误: ${response.status}`);
            err.response = response;
            throw err;
        }
        const payload = await response.json();
        const models = provider === 'gemini'
            ? (payload.models || []).map(m => m.name.replace('models/', ''))
            : (payload.data || []).map(m => m.id);
        // 当前选中的模型还在列表里就保留，否则退回预设自带的模型
        fillExclusiveModelSelect(scope, models, models.includes(current) ? current : (data.model || ''));
        showToast(models.length ? '模型列表拉取成功！' : '未找到可用模型');
    } catch (err) {
        console.error(err);
        if (typeof showApiError === 'function') showApiError(err);
        renderExclusiveModelSelect(scope, '');
        const select = document.getElementById(prefix + '-model');
        if (select) select.innerHTML = '<option value="">拉取失败</option>';
    } finally {
        if (fetchBtn) {
            fetchBtn.disabled = false;
            fetchBtn.classList.remove('loading');
        }
    }
}

function setupChatSettings() {
    if (typeof injectChatSettingsHtml === 'function') {
        injectChatSettingsHtml();
    }
    bindStickerGroupModal();

    // 主题颜色功能已下线：角色统一白粉主题，旧数据里选过其它主题的一并回落
    (db.characters || []).forEach(c => { if (c && c.theme !== 'white_pink') c.theme = 'white_pink'; });

    // 头像大小：拖动即时看到聊天页头像变大变小，点「保存」才写进角色
    const avatarSizeSlider = document.getElementById('setting-avatar-size');
    if (avatarSizeSlider) {
        const onAvatarSizeChange = () => { applyChatAvatarSize(avatarSizeSlider.value); };
        avatarSizeSlider.addEventListener('input', onAvatarSizeChange);
        avatarSizeSlider.addEventListener('change', onAvatarSizeChange);
    }

    // 角色设置风格：按角色即时切换并持久化
    const uiStyleSelect = document.getElementById('setting-char-ui-style');
    if (uiStyleSelect) {
        uiStyleSelect.addEventListener('change', () => {
            const e = db.characters.find(e => e.id === currentChatId);
            if (e) {
                const v = uiStyleSelect.value;
                e.uiStyle = v;
                // 夜间风格同时记成「夜间偏好」，下次主屏切夜间就用它
                if (isNightUiStyle(v)) e.nightUiStyle = v;
                applySketchbookTheme(e);
                if (typeof saveData === 'function') saveData();
                if (csHomeNight() && !isNightUiStyle(v)) {
                    showToast('主屏是夜间模式，已记住这个日间风格');
                }
            }
        });
    }

    // 玻璃质感（仅「液态玻璃」风格）：与 Claude 模式共用 db.aModeGlass，100=通透 / 20=磨砂
    const glassModeSelect = document.getElementById('setting-glass-mode');
    if (glassModeSelect) {
        glassModeSelect.value = phoneGlassMode();
        glassModeSelect.addEventListener('change', () => {
            const mode = glassModeSelect.value === 'frost' ? 'frost' : 'clear';
            db.aModeGlass = mode === 'clear' ? 100 : 20;
            const sc = document.getElementById('chat-settings-screen');
            if (sc) sc.dataset.lgMode = mode;
            if (window.AGlassPanels) {
                window.AGlassPanels.setMode(mode);
                window.AGlassPanels.refresh();
            }
            if (typeof saveData === 'function') saveData();
        });
    }

    // 点「角色设置风格」整行展开/收起聊天背景（点下拉本身、或刚操作过下拉都不算）
    const uiStyleRow = document.getElementById('setting-char-ui-style-item');
    if (uiStyleRow) {
        uiStyleRow.addEventListener('click', (ev) => {
            if (ev.target.closest('#setting-char-ui-style')) return;
            // 真机上选完下拉会补发一次 click，用时间窗挡掉，避免“选完就展开”
            if (Date.now() - lastUiStyleSelectTouch < 500) return;
            toggleChatBgFold();
        });
    }
    if (uiStyleSelect) {
        const markTouch = () => { lastUiStyleSelectTouch = Date.now(); };
        uiStyleSelect.addEventListener('pointerdown', markTouch, true);
        uiStyleSelect.addEventListener('mousedown', markTouch, true);
        uiStyleSelect.addEventListener('touchstart', markTouch, { capture: true, passive: true });
        uiStyleSelect.addEventListener('click', (ev) => {
            lastUiStyleSelectTouch = Date.now();
            ev.stopPropagation();
        });
    }

    // 显示时间戳 → 时间戳位置：只有开着开关时，点这一行才展开/收起
    const tsRow = document.getElementById('setting-show-timestamp-item');
    const tsSwitch = document.getElementById('setting-show-timestamp');
    if (tsRow) {
        tsRow.addEventListener('click', (ev) => {
            if (ev.target.closest('.lgs-switch')) return;
            toggleTimestampFold();
        });
    }
    if (tsSwitch) {
        tsSwitch.addEventListener('change', () => {
            syncTimestampFold();
            if (!tsSwitch.checked) setTimestampFoldOpen(false);
        });
    }
    
    document.getElementById('chat-settings-btn').addEventListener('click', () => {
        /* iOS 上若加载设置数据时抛错（老数据缺字段/个别元素缺失），必须先保证能切进设置页，
           再兜底加载；错误写进诊断 stage，方便手机端定位 */
        const goGroupSettings = () => {
            try {
                if (typeof loadGroupSettingsToSidebar === 'function') loadGroupSettingsToSidebar();
            } catch (err) {
                try { window.__mieBootStage = 'groupSettings load error: ' + (err && err.message); } catch (e2) { }
                console.error('groupSettings load failed:', err);
            }
            switchScreen('group-settings-screen');
        };
        const goCharSettings = () => {
            try {
                loadSettingsToSidebar();
            } catch (err) {
                try { window.__mieBootStage = 'charSettings load error: ' + (err && err.message); } catch (e2) { }
                console.error('charSettings load failed:', err);
            }
            switchScreen('chat-settings-screen');
        };
        const isGroup = currentChatType === 'group';
        const targetScreen = isGroup ? 'group-settings-screen' : 'chat-settings-screen';
        const go = isGroup ? goGroupSettings : goCharSettings;
        /* 设置页依赖的世界书等模块是懒加载的：先等它加载完再读设置数据。
           否则第一次点「聊天设置」时世界书脚本还没就绪，loadSettingsToSidebar 读完世界书就会中途报错，
           角色人设/真名等输入框全是空的（只有「已绑定世界书 (N)」那行有值）。 */
        if (window.MieLazyApps && window.MieLazyApps.hasScreen(targetScreen) && !window.MieLazyApps.isLoaded(targetScreen)) {
            window.MieLazyApps.ensure(targetScreen).then(go, go);
            return;
        }
        go();
    });

    const moreSettingsBtn = document.getElementById('more-settings-btn');
    if (moreSettingsBtn) {
        moreSettingsBtn.addEventListener('click', () => {
            switchScreen('api-settings-screen');
        });
    }
    
    document.querySelector('.phone-screen').addEventListener('click', e => {
        const openSidebar = document.querySelector('.settings-sidebar.open');
        if (openSidebar && !openSidebar.contains(e.target) && !e.target.closest('.action-btn') && !e.target.closest('.modal-overlay') && !e.target.closest('.action-sheet-overlay')) {
            openSidebar.classList.remove('open');
        }
    });

    document.getElementById('chat-settings-form').addEventListener('submit', async e => {
        e.preventDefault();
        if (!currentChatId) {
            showToast('错误：未选择角色');
            return;
        }
        try {
            await saveSettingsFromSidebar();
        } catch (err) {
            console.error('[保存设置] 失败:', err);
            showToast('保存失败：' + err.message);
        }
    });

    // --- Tab 切换逻辑 ---
    // 仅选择聊天设置和群聊设置中的 Tab，排除 CoT 设置
    const tabs = document.querySelectorAll('#chat-settings-screen .settings-tab-item, #group-settings-screen .settings-tab-item');
    const contents = document.querySelectorAll('.settings-tab-content');

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            // 移除所有 active 类
            tabs.forEach(t => t.classList.remove('active'));
            contents.forEach(c => c.classList.remove('active'));

            // 添加当前 active 类
            tab.classList.add('active');
            const targetId = tab.getAttribute('data-tab');
            if (targetId) {
                const targetEl = document.getElementById(targetId);
                if (targetEl) targetEl.classList.add('active');
            }
            window.ClawdTemp?.mount();
        });
    });
    document.getElementById('setting-exclusive-reply').addEventListener('toggle', () => {
        window.ClawdTemp?.mount();
    });
    const exclusiveTempSection = document.getElementById('setting-exclusive-temp');
    if (exclusiveTempSection) {
        exclusiveTempSection.addEventListener('toggle', () => {
            window.ClawdTemp?.mount();
        });
    }
    // 折叠标题右侧的开关：只切开关，不连带展开/收起
    document.querySelectorAll('#setting-tab-exclusive .exclusive-sub-section > summary, #setting-tab-exclusive .exclusive-settings-section > summary').forEach((sum) => {
        if (sum.dataset.foldBound) return;
        sum.dataset.foldBound = '1';
        const sw = sum.querySelector('.kkt-switch');
        if (sw) {
            sw.addEventListener('click', (ev) => {
                ev.stopPropagation();
                ev.preventDefault();
                const input = sw.querySelector('input');
                if (input) {
                    input.checked = !input.checked;
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
        }
    });

    // 角色专属思维链：开关决定是否可用/是否请求；预设折叠在「思维链」里，只有开启后才能选
    const roleCotEnabled = document.getElementById('setting-exclusive-cot-enabled');
    const roleCotPreset = document.getElementById('setting-exclusive-cot-preset');
    const roleCotStyle = document.getElementById('setting-exclusive-cot-style');
    const roleCotFold = document.getElementById('setting-exclusive-cot');
    if (roleCotEnabled && !roleCotEnabled._roleCotBound) {
        roleCotEnabled._roleCotBound = '1';
        roleCotEnabled.addEventListener('change', () => {
            const on = !!roleCotEnabled.checked;
            const ch = (db.characters || []).find(c => c.id === currentChatId);
            const keep = (roleCotPreset && roleCotPreset.dataset.lastPreset) || (ch && ch.exclusiveCotPreset) || '';
            _paintRoleCotPresetSelect(roleCotPreset, on, keep, ch);
            _paintRoleCotStyleSelect(roleCotStyle, on, (ch && ch.cotStyle) || 'classic');
            if (roleCotFold) roleCotFold.open = on;
        });
    }
    if (roleCotStyle && !roleCotStyle._roleCotBound) {
        roleCotStyle._roleCotBound = '1';
        roleCotStyle.addEventListener('change', () => {
            const ch = (db.characters || []).find(c => c.id === currentChatId);
            if (ch) ch.cotStyle = roleCotStyle.value === 'thoughtline' ? 'thoughtline' : 'classic';
        });
    }
    if (roleCotPreset && !roleCotPreset._roleCotBound) {
        roleCotPreset._roleCotBound = '1';
        roleCotPreset.addEventListener('change', () => {
            if (roleCotPreset.value === '__manage__') {
                roleCotPreset.value = roleCotPreset.dataset.lastPreset || '';
                if (window.renderCotPresetCenter) window.renderCotPresetCenter();
                if (typeof switchScreen === 'function') switchScreen('cot-presets-screen');
                return;
            }
            roleCotPreset.dataset.lastPreset = roleCotPreset.value || '';
        });
    }
    
    const useCustomCssCheckbox = document.getElementById('setting-use-custom-css'),
        customCssTextarea = document.getElementById('setting-custom-bubble-css'),
        resetCustomCssBtn = document.getElementById('reset-custom-bubble-css-btn'),
        privatePreviewBox = document.getElementById('private-bubble-css-preview');

    // 自定义气泡样式：点击标题行展开/收起（点右侧开关本身不触发展开）
    const bubbleFoldHead = document.getElementById('bubble-css-fold-head');
    if (bubbleFoldHead && !bubbleFoldHead.dataset.foldBound) {
        bubbleFoldHead.dataset.foldBound = '1';
        bubbleFoldHead.addEventListener('click', (ev) => {
            if (ev.target.closest('.lgs-switch, .mono-switch')) return;
            const body = document.getElementById('bubble-css-fold-body');
            const arrow = document.getElementById('bubble-css-fold-arrow');
            if (!body) return;
            const willOpen = body.style.display === 'none' || !body.style.display;
            body.style.display = willOpen ? 'block' : 'none';
            if (arrow) arrow.style.transform = willOpen ? 'rotate(90deg)' : 'rotate(0deg)';
        });
    }

    useCustomCssCheckbox.addEventListener('change', (e) => {
        triggerHapticFeedback('light');
        customCssTextarea.disabled = !e.target.checked;
        const char = db.characters.find(c => c.id === currentChatId);
        if (char) {
            const themeKey = char.theme || 'white_pink';
            const theme = colorThemes[themeKey];
            updateBubbleCssPreview(privatePreviewBox, customCssTextarea.value, !e.target.checked, theme, getBubbleDnPreviewDark('private'));
        }
    });
    
    customCssTextarea.addEventListener('input', (e) => {
        const char = db.characters.find(c => c.id === currentChatId);
        if (char && useCustomCssCheckbox.checked) {
            const themeKey = char.theme || 'white_pink';
            const theme = colorThemes[themeKey];
            updateBubbleCssPreview(privatePreviewBox, e.target.value, false, theme, getBubbleDnPreviewDark('private'));
        }
    });
    
    resetCustomCssBtn.addEventListener('click', async () => {
        const char = db.characters.find(c => c.id === currentChatId);
        if (char) {
            char.useCustomBubbleCss = false;
            char.customBubbleCss = '';
            char.bubbleThemeId = ''; /* 重置同时清掉气泡库选择 */
            customCssTextarea.value = '';
            useCustomCssCheckbox.checked = false;
            customCssTextarea.disabled = true;
            const themeKey = char.theme || 'white_pink';
            const theme = colorThemes[themeKey];
            updateBubbleCssPreview(privatePreviewBox, '', true, theme);
            if (typeof applyBubbleThemeForChat === 'function') applyBubbleThemeForChat(currentChatId);
            if (typeof setupBubbleLibraryUI === 'function') setupBubbleLibraryUI('private');
            await saveData();
            showToast('样式已重置为默认（气泡库选择已清空）');
        }
    });

    // 自动切换日夜主题：关闭后点该行折叠/展开「固定日间 / 夜间」
    if (typeof bindBubbleDnControls === 'function') {
        bindBubbleDnControls('private', () => {
            const char = db.characters.find(c => c.id === currentChatId);
            if (!char) return;
            const theme = colorThemes[char.theme || 'white_pink'];
            updateBubbleCssPreview(privatePreviewBox, customCssTextarea.value, !useCustomCssCheckbox.checked, theme, getBubbleDnPreviewDark('private'));
        });
    }
    
    document.getElementById('setting-char-avatar-upload').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
            try {
                const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                document.getElementById('setting-char-avatar-preview').src = compressedUrl;
                syncCharRowAvatarPreview(compressedUrl);
            } catch (error) {
                showToast('头像压缩失败，请重试');
            }
        }
    });
    
    document.getElementById('setting-my-avatar-upload').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
            try {
                const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                document.getElementById('setting-my-avatar-preview').src = compressedUrl;
            } catch (error) {
                showToast('头像压缩失败，请重试');
            }
        }
    });
    
    document.getElementById('setting-chat-bg-upload').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
            const char = db.characters.find(c => c.id === currentChatId);
            if (char) {
                try {
                    const compressedUrl = await compressImage(file, {
                        quality: 0.85,
                        maxWidth: 1080,
                        maxHeight: 1920
                    });
                    char.chatBg = compressedUrl;
                    setChatRoomBgImage(compressedUrl);
                    syncPhoneGlassBg(char, effectiveCharUiStyle(char));
                    if (window.AMode && window.AMode.refreshChatBg) window.AMode.refreshChatBg();
                    if (window.AGlassPanels) window.AGlassPanels.refresh();
                    await saveData();
                    showToast('聊天背景已更换');
                } catch (error) {
                    showToast('背景压缩失败，请重试');
                }
            }
        }
    });

    const resetChatBgBtn = document.getElementById('reset-chat-bg-btn');
    if (resetChatBgBtn) {
        resetChatBgBtn.addEventListener('click', async () => {
            const char = db.characters.find(c => c.id === currentChatId);
            if (char) {
                char.chatBg = '';
                delete char.chatBgBlur;
                syncPhoneGlassBg(char, effectiveCharUiStyle(char));
                if (window.AGlassPanels) window.AGlassPanels.refresh();
                const chatRoomScreen = document.getElementById('chat-room-screen');
                if (chatRoomScreen) {
                    setChatRoomBgImage(null);
                }
                if (window.AMode && window.AMode.refreshChatBg) window.AMode.refreshChatBg();
                await saveData();
                showToast('聊天背景已恢复默认');
            }
        });
    }
    
    
    // 拉黑好友：只对私聊角色生效，拉黑后 TA 的回复与主动消息都会被拦下
    const blockCharBtn = document.getElementById('block-char-btn');
    if (blockCharBtn && !blockCharBtn.dataset.bound) {
        blockCharBtn.dataset.bound = '1';
        blockCharBtn.addEventListener('click', async () => {
            if (currentChatType !== 'private') return;
            const character = db.characters.find(c => c.id === currentChatId);
            if (!character) return;
            if (character.blockedByMe) {
                if (!confirm(`确定要解除拉黑该好友吗？`)) return;
                character.blockedByMe = false;
                delete character.blockedAt;
                /* 让 TA 知道门重新开了：下次生成时注入「刚被放出来」的提示 */
                character.blockReleasedAt = Date.now();
                character.blockReleasedJustFreed = true;
                character.blockOutreachDone = false;
                await saveData();
                loadSettingsToSidebar();
                renderChatList();
                if (typeof renderCharBlockBanner === 'function') renderCharBlockBanner(character);
                showToast('已解除拉黑');
            } else {
                if (!confirm(`确定要拉黑该好友吗？`)) return;
                character.blockedByMe = true;
                character.blockedAt = Date.now();
                character.altAutoAt = Date.now(); // 被拉黑后 TA 可能开小号来找你
                /* 每个拉黑周期只判定一次「门外动作」：大号验证 / 小号 / 不做 */
                character.blockOutreachDone = false;
                character.blockOutreachAt = 0;
                character.blockOutreachAction = '';
                character.blockOutreachNextAt = 0;
                character.unreadCount = 0;
                await saveData();
                loadSettingsToSidebar();
                renderChatList();
                if (typeof renderCharBlockBanner === 'function') renderCharBlockBanner(character);
                showToast('已拉黑该好友');
            }
        });
    }

    document.getElementById('clear-chat-history-btn').addEventListener('click', async () => {
        const character = db.characters.find(c => c.id === currentChatId);
        if (!character) return;
        if (confirm(`你确定要清空与“${character.remarkName}”的所有聊天记录吗？这个操作是不可恢复的！`)) {
            character.history = [];
            character.status = '在线'; 
            await saveData();
            renderMessages(false, true);
            renderChatList();
            if (currentChatId === character.id) {
                document.getElementById('chat-room-status-text').textContent = '在线';
            }
            showToast('聊天记录已清空');
        }
    });

    // 彻底删除好友：角色本体（含总结/日记/记忆/档案）+ 小号 + 信箱信件 + 照片/截图/收藏泡泡 一起清掉
    async function deleteCharacterCompletely(charId) {
        const id = String(charId);
        const chars = Array.isArray(db.characters) ? db.characters : [];
        const target = chars.find(c => c && String(c.id) === id);
        if (!target) return false;

        /* 删大号时把它名下的小号也一起带走；删的是小号时只删它自己，不动大号 */
        const removedIds = new Set([id]);
        let grew = true;
        while (grew) {
            grew = false;
            chars.forEach(c => {
                if (!c || removedIds.has(String(c.id))) return;
                if (c.altOf != null && removedIds.has(String(c.altOf))) {
                    removedIds.add(String(c.id));
                    grew = true;
                }
            });
        }
        const ids = Array.from(removedIds);

        /* IndexedDB：角色主表 + 挂在角色/聊天 id 下的照片、TA 视角截图、收藏泡泡 */
        try {
            if (window.dexieDB) {
                for (const rid of ids) {
                    try { if (dexieDB.characters) await dexieDB.characters.delete(rid); } catch (e) { }
                }
                try { if (dexieDB.characterPhotos) await dexieDB.characterPhotos.where('charId').anyOf(ids).delete(); } catch (e) { }
                try { if (dexieDB.povSnaps) await dexieDB.povSnaps.where('chatId').anyOf(ids).delete(); } catch (e) { }
                try { if (dexieDB.keepsakes) await dexieDB.keepsakes.where('charId').anyOf(ids).delete(); } catch (e) { }
            }
        } catch (e) { console.warn('[deleteCharacter] 清理媒体表失败:', e); }
        try {
            if (window.Keepsake && Array.isArray(window.Keepsake.items)) {
                window.Keepsake.items = window.Keepsake.items.filter(x => !x || !removedIds.has(String(x.charId)));
            }
        } catch (e) { }

        /* 角色本体直接移除：memoryJournals（总结）、roleDiaries（日记）、memoryMeta（记忆）、profile、archives 等都在角色对象里，一起删除 */
        db.characters = chars.filter(c => !c || !removedIds.has(String(c.id)));

        /* 小号申请记录 */
        if (Array.isArray(db.altRequests)) {
            db.altRequests = db.altRequests.filter(r => r && !removedIds.has(String(r.ownerId)) && !removedIds.has(String(r.acceptedAltId)));
        }

        /* 信箱：TA 写给我的信 + 我写给 TA 的信 */
        if (Array.isArray(db.mailboxLetters)) {
            db.mailboxLetters = db.mailboxLetters.filter(l => l && !removedIds.has(String(l.fromRoleId)) && !removedIds.has(String(l.toRoleId)));
        }
        try {
            const prefs = JSON.parse(localStorage.getItem('whisper-mailbox-preferences-v1') || '{}') || {};
            if (prefs.roleFonts && typeof prefs.roleFonts === 'object') {
                let changed = false;
                ids.forEach(rid => {
                    if (Object.prototype.hasOwnProperty.call(prefs.roleFonts, rid)) { delete prefs.roleFonts[rid]; changed = true; }
                });
                if (changed) localStorage.setItem('whisper-mailbox-preferences-v1', JSON.stringify(prefs));
            }
        } catch (e) { }

        /* 其他按角色 id 记的全局引用 */
        try {
            if (db.journalRoleFonts && typeof db.journalRoleFonts === 'object') {
                const nextFonts = Object.assign({}, window.mieToRaw ? window.mieToRaw(db.journalRoleFonts) : db.journalRoleFonts);
                ids.forEach(rid => { delete nextFonts[rid]; });
                db.journalRoleFonts = nextFonts;
            }
            if (db.worldBookTimedState && typeof db.worldBookTimedState === 'object') {
                const nextWbState = Object.assign({}, window.mieToRaw ? window.mieToRaw(db.worldBookTimedState) : db.worldBookTimedState);
                ids.forEach(rid => { delete nextWbState[rid]; });
                db.worldBookTimedState = nextWbState;
            }
            if (Array.isArray(db.myPersonaPresets)) {
                db.myPersonaPresets.forEach(p => {
                    if (p && p.bindings && typeof p.bindings === 'object') ids.forEach(rid => { delete p.bindings[rid]; });
                });
            }
            if (removedIds.has(String(db.moreDuoCharId))) { db.moreDuoCharId = null; db.moreDuoBg = ''; }
            if (db.coupleSpace && removedIds.has(String(db.coupleSpace.charId))) db.coupleSpace.charId = '';
            if (db.coupleWidget && removedIds.has(String(db.coupleWidget.charId))) db.coupleWidget.charId = '';
        } catch (e) { }

        if (removedIds.has(String(typeof currentChatId !== 'undefined' ? currentChatId : ''))) {
            try { currentChatId = null; } catch (e) { }
        }
        try { await saveData(); } catch (e) { console.warn('[deleteCharacter] 保存失败:', e); }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        try { if (window.MieBadgeSync) window.MieBadgeSync.update(); } catch (e) { }
        try {
            const box = document.getElementById('mailbox-screen');
            if (box && box.classList.contains('active') && window.Mailbox && typeof window.Mailbox.render === 'function') window.Mailbox.render();
        } catch (e) { }
        try { if (window.DiaryApp && typeof window.DiaryApp.render === 'function') window.DiaryApp.render(); } catch (e) { }
        return true;
    }
    window.deleteCharacterCompletely = deleteCharacterCompletely;

    // 删除好友：先选「全平台删除」或「删除好友」（软删除关系）
    const deleteCharBtn = document.getElementById('delete-character-btn');
    if (deleteCharBtn) {
        deleteCharBtn.addEventListener('click', async () => {
            if (currentChatType === 'group') return;
            const character = db.characters.find(c => c.id === currentChatId);
            if (!character) return;
            const choice = (window.MieFriendRelation && typeof window.MieFriendRelation.askDeleteChoice === 'function')
                ? await window.MieFriendRelation.askDeleteChoice()
                : 'all';
            if (!choice) return;
            const label = choice === 'all' ? '全平台删除' : '删除好友';
            const ok = (typeof window.mieAskConfirm === 'function')
                ? await window.mieAskConfirm(label, '', '删除')
                : confirm(label);
            if (!ok) return;
            if (choice === 'all') {
                const done = await deleteCharacterCompletely(character.id);
                if (!done) return;
            } else {
                if (!window.MieFriendRelation || typeof window.MieFriendRelation.softDeleteFriend !== 'function') return;
                const done = await window.MieFriendRelation.softDeleteFriend(character.id);
                if (!done) return;
            }
            switchScreen('chat-list-screen');
        });
    }
    
    document.getElementById('link-world-book-btn').addEventListener('click', () => {
        const character = db.characters.find(c => c.id === currentChatId);
        if (!character) return;
        openWorldBookSelector(character.worldBookIds || []);
    });

    document.getElementById('link-group-world-book-btn').addEventListener('click', () => {
        const group = db.groups.find(g => g.id === currentChatId);
        if (!group) return;
        openWorldBookSelector(group.worldBookIds || []);
    });

    document.getElementById('save-world-book-selection-btn').addEventListener('click', async () => {
        const selectedIds = mergeGlobalWbEntryIds(tempSelectedWbIds);
        if (currentChatType === 'private') {
            const character = db.characters.find(c => c.id === currentChatId);
            if (character) character.worldBookIds = selectedIds;
            renderBoundWorldBooks('private', character.worldBookIds);
        } else if (currentChatType === 'group') {
            const group = db.groups.find(g => g.id === currentChatId);
            if (group) group.worldBookIds = selectedIds;
            renderBoundWorldBooks('group', group.worldBookIds);
        }
        await saveData();
        closeWorldBookSelector();
        showToast('世界书关联已更新');
    });

    const replyCountSwitch = document.getElementById('setting-reply-count-enabled');
    if (replyCountSwitch) {
        replyCountSwitch.addEventListener('change', (e) => {
            triggerHapticFeedback('light');
            const container = document.getElementById('setting-reply-count-container');
            if (container) {
                container.style.display = e.target.checked ? 'flex' : 'none';
            }
        });
    }

    // 专属模型开关逻辑 (私聊)
    const exclusiveApiSwitch = document.getElementById('setting-exclusive-api-enabled');
    if (exclusiveApiSwitch) {
        exclusiveApiSwitch.addEventListener('change', (e) => {
            triggerHapticFeedback('light');
            const container = document.getElementById('setting-exclusive-api-container');
            if (container) {
                container.style.display = e.target.checked ? 'flex' : 'none';
            }
            setExclusiveModelRowVisible('private', e.target.checked);
        });
    }

    // 专属模型开关逻辑 (群聊)
    const groupExclusiveApiSwitch = document.getElementById('setting-group-exclusive-api-enabled');
    if (groupExclusiveApiSwitch) {
        groupExclusiveApiSwitch.addEventListener('change', (e) => {
            triggerHapticFeedback('light');
            const container = document.getElementById('setting-group-exclusive-api-container');
            if (container) {
                container.style.display = e.target.checked ? 'flex' : 'none';
            }
            setExclusiveModelRowVisible('group', e.target.checked);
        });
    }

    // 专属模型：拉取按钮，以及换预设后自动重拉一次列表
    [['private', 'setting-exclusive-api'], ['group', 'setting-group-exclusive-api']].forEach(pair => {
        const scope = pair[0], prefix = pair[1];
        const fetchBtn = document.getElementById(prefix + '-fetch-btn');
        if (fetchBtn) fetchBtn.addEventListener('click', () => fetchExclusiveApiModels(scope));
        const presetSel = document.getElementById(prefix + '-preset-select');
        if (presetSel) presetSel.addEventListener('change', () => {
            renderExclusiveModelSelect(scope, '');
            if (presetSel.value) fetchExclusiveApiModels(scope);
        });
    });

    // --- 功能控制中心 ---
    const featureCards = document.querySelectorAll('.feature-card');
    featureCards.forEach(card => {
        const checkbox = card.querySelector('input[type="checkbox"]');
        const featureId = card.dataset.feature;
        if (!checkbox) return; // 无开关的卡片不在这里绑定

        card.addEventListener('click', (e) => {
            if (e.target.tagName !== 'INPUT' && !e.target.classList.contains('kkt-slider')
                && !e.target.closest('[data-native-toggle]')
                && !e.target.closest('.fc-r7-switch, .fc-shoh5, .fc-moments-switch, .fc-shop-toggle, .fc-airdrop-toggle, .fc-imagegen-toggle, .fc-lever-switch, .fc-pool-table, .fc-origami, .fc-billiard-switch')) {
                checkbox.checked = !checkbox.checked;
                checkbox.dispatchEvent(new Event('change'));
            }
        });

        checkbox.addEventListener('change', (e) => {
            triggerHapticFeedback('light');
            const isChecked = e.target.checked;
            
            if (isChecked) {
                card.classList.add('is-on');
            } else {
                card.classList.remove('is-on');
            }

            if (featureId === 'status') {
                /* 状态栏详细面板不再在下方展开；改为顶部「状态栏预设」折叠入口显隐 */
                const panel = document.getElementById('status-panel-settings-container');
                if (panel) panel.classList.remove('open');
                const collapseGroup = document.getElementById('status-preset-collapse-group');
                if (collapseGroup) {
                    collapseGroup.style.display = isChecked ? '' : 'none';
                    if (!isChecked) {
                        const body = document.getElementById('status-preset-body');
                        const arrow = document.getElementById('status-preset-arrow');
                        if (body) body.style.display = 'none';
                        if (arrow) arrow.style.transform = '';
                    }
                }
            } else if (featureId === 'auto-reply') {
                const panel = document.getElementById('auto-reply-settings-container');
                if (panel) {
                    if (isChecked) {
                        panel.classList.add('open');
                    } else {
                        panel.classList.remove('open');
                    }
                }
            }
        });
    });

    initAvatarFrameSettings();
    initCharSoundSettings();
}

function populateCharSoundPresetSelect() {
    // 角色专属提示音改为直接下拉选预设：填充发送/收到两个下拉
    const sendSel = document.getElementById('char-send-sound-select');
    const recvSel = document.getElementById('char-receive-sound-select');
    if (sendSel) sendSel.innerHTML = charSoundOptionsHTML(sendSel._currentUrl || '');
    if (recvSel) recvSel.innerHTML = charSoundOptionsHTML(recvSel._currentUrl || '');
}

function initCharSoundSettings() {
    const toggle = document.getElementById('setting-char-sound-enabled');
    const container = document.getElementById('char-sound-settings-container');
    if (toggle && container) {
        toggle.addEventListener('change', () => {
            container.style.display = toggle.checked ? 'block' : 'none';
        });
    }

    document.getElementById('chat-settings-screen')?.addEventListener('click', (e) => {
        const target = e.target;

        if (target.closest('#char-test-send-sound-btn')) {
            const url = charSoundResolve(document.getElementById('char-send-sound-select')?.value || '');
            if (url) playSound(url); else showToast('未设置提示音');
        }
        if (target.closest('#char-test-receive-sound-btn')) {
            const url = charSoundResolve(document.getElementById('char-receive-sound-select')?.value || '');
            if (url) playSound(url); else showToast('未设置提示音');
        }
    });

    document.getElementById('chat-settings-screen')?.addEventListener('change', async (e) => {
        const sel = e.target;
        if (sel.id !== 'char-send-sound-select' && sel.id !== 'char-receive-sound-select') return;
        sel._currentUrl = charSoundResolve(sel.value);
        showToast(sel._currentUrl ? '已选择，保存后生效' : '已设为跟随全局');
    });
}

// ===== 头像框设置 =====
function measureFrameHole(src) {
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
            try {
                const n = 64, half = n / 2;
                const cv = document.createElement('canvas');
                cv.width = n; cv.height = n;
                const ctx = cv.getContext('2d');
                ctx.drawImage(img, 0, 0, n, n);
                const d = ctx.getImageData(0, 0, n, n).data;
                const dists = [];
                for (let i = 0; i < 24; i++) {
                    const ang = i / 24 * Math.PI * 2;
                    const dx = Math.cos(ang), dy = Math.sin(ang);
                    for (let r = 1; r < half; r++) {
                        const x = Math.round(half - 0.5 + dx * r), y = Math.round(half - 0.5 + dy * r);
                        if (d[(y * n + x) * 4 + 3] > 25) { dists.push(r / half); break; }
                    }
                }
                if (!dists.length) { resolve(0); return; }
                dists.sort((a, b) => a - b);
                const hole = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.75))];
                resolve(hole >= 0.45 ? hole : 0);
            } catch (e) { resolve(0); }
        };
        img.onerror = () => resolve(0);
        img.src = src;
    });
}
function frameInsetCss(hole) {
    if (!hole || hole <= 0.625) return '-30%';
    return (-((1 / hole - 1) / 2) * 100).toFixed(2) + '%';
}
// 角色设置页顶部的头像：形状跟随头像框设置里的圆角，头像框叠在同一层 ::after 上
function syncProfileAvatarPreview(img, char) {
    if (!img || !img.parentNode) return;
    if (char && char.avatarRadius !== undefined) img.style.setProperty('--kkt-avatar-radius', char.avatarRadius + '%');
    else img.style.removeProperty('--kkt-avatar-radius');
    let wrap = img.parentElement;
    if (!wrap || !wrap.classList.contains('avatar-frame-wrap')) {
        wrap = document.createElement('span');
        wrap.className = 'avatar-frame-wrap';
        img.parentNode.insertBefore(wrap, img);
        wrap.appendChild(img);
    }
    const f = char && char.avatarFrame;
    if (!f || (!f.src && !f.mediaId)) { wrap.style.setProperty('--frame-img', 'none'); return; }
    wrap.style.setProperty('--frame-dx', (f.dx || 0) + 'px');
    wrap.style.setProperty('--frame-dy', (f.dy || 0) + 'px');
    wrap.style.setProperty('--frame-scale', (f.scale || 100) / 100);
    if (f.src) {
        wrap.style.setProperty('--frame-img', `url("${f.src}")`);
    } else if (f.mediaId && window.FrameMediaStore) {
        FrameMediaStore.getUrl(f.mediaId)
            .then(u => { if (img.isConnected && img.parentElement === wrap) wrap.style.setProperty('--frame-img', `url("${u}")`); })
            .catch(() => { /* 素材缺失就不画框 */ });
    }
}

function initAvatarFrameSettings() {
    const modal = document.getElementById('avatar-frame-modal');
    if (!modal) return;

    const LIB_KEY = 'uwu_avatar_frames_lib';
    const loadLib = () => { try { return JSON.parse(localStorage.getItem(LIB_KEY) || '[]'); } catch (e) { return []; } };
    const saveLib = (lib) => { try { localStorage.setItem(LIB_KEY, JSON.stringify(lib)); } catch (e) { showToast('头像库存储空间不足'); } };

    /* ── 头像框分类：分类表存一份，每个库条目上挂 cat 字段 ── */
    const CAT_KEY = 'afm_frame_cats';
    const loadCats = () => { try { const a = JSON.parse(localStorage.getItem(CAT_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
    const saveCats = (list) => { try { localStorage.setItem(CAT_KEY, JSON.stringify(list)); } catch (e) {} };
    let libCatId = '';                   // 当前筛选的分类，'' = 全部
    let catAssignMode = false;            // 管理分类：只显示未分类的框，选中后移到分类
    const catSel = new Set();             // 管理分类里选中的框 id
    let catGroupEdit = false;             // 分类面板的「管理分类组」：显示改名 / 删除
    let catPickForMove = false;           // 面板处于「挑一个分类来放选中的框」状态
    const catOf = (item) => (item && item.cat) || '';

    let selectedSide = 'char';           // 当前编辑侧
    let libManageMode = false;           // 头像库批量删除模式
    const libSelected = new Set();       // 批量删除选中的 id
    let pendingShape = 50;               // 头像形状圆角：50 圆形 / 0 方形
    let previewToken = 0;                // 异步取框图时的防串位令牌
    let editMode = false;                // 「全部头像框」页里的「编辑头像框位置」
    let libExpanded = false;             // 是否在「全部头像框」全屏页
    let editing = null;                  // 正在调位置的库条目 { id, url, dx, dy, scale, wasFixed }
    const pendingEdits = new Map();      // 本次编辑模式内改过的所有条目 id → { dx, dy, scale }

    // 编辑中的临时数据（src=旧 dataURL / mediaId=IndexedDB 素材 id / libId=来源库条目，用于打勾标记）
    const pending = {
        char: { src: null, mediaId: null, libId: null, dx: 0, dy: 0, scale: 100, hole: 0 },
        my: { src: null, mediaId: null, libId: null, dx: 0, dy: 0, scale: 100, hole: 0 }
    };

    const getChar = () => db.characters.find(c => c.id === currentChatId);
    const charName = () => { const c = getChar(); return c ? (c.remarkName || c.name || '角色') : '角色'; };

    // 每个框的位置跟着「框本身 + 头像形状」存在库条目上，调一次以后都不用重调
    const shapeKey = () => pendingShape >= 50 ? 'c' : 's';
    const fixedOffset = (item) => {
        const f = item && item.fix && item.fix[shapeKey()];
        return f ? { dx: f.dx || 0, dy: f.dy || 0, scale: f.scale || 100 } : null;
    };
    const isFixedItem = (item) => !!(item && item.fix && (item.fix.c || item.fix.s));

    const applyPreview = async (side) => {
        const box = document.getElementById(side === 'char' ? 'af-char-preview-box' : 'af-my-preview-box');
        const p = pending[side];
        const token = ++previewToken;
        box.style.setProperty('--frame-dx', p.dx + 'px');
        box.style.setProperty('--frame-dy', p.dy + 'px');
        box.style.setProperty('--frame-scale', (p.scale || 100) / 100);
        let url = null;
        if (p.src) url = p.src;
        else if (p.mediaId && window.FrameMediaStore) {
            try { url = await FrameMediaStore.getUrl(p.mediaId); } catch (e) { url = null; }
        }
        if (token !== previewToken) return;   // 已有更新的预览请求，丢弃这次
        box.style.setProperty('--frame-img', url ? `url("${url}")` : 'none');
    };

    // 侧切换 UI：开关按钮只显示当前侧，单预览居中
    const syncSideUi = () => {
        document.getElementById('afm-side-char').textContent = charName();
        document.getElementById('afm-side-char').classList.toggle('active', selectedSide === 'char');
        document.getElementById('afm-side-my').classList.toggle('active', selectedSide === 'my');
        document.getElementById('af-char-preview-box').style.display = selectedSide === 'char' ? '' : 'none';
        document.getElementById('af-my-preview-box').style.display = selectedSide === 'my' ? '' : 'none';
        document.getElementById('afm-preview-name').textContent = selectedSide === 'char' ? charName() : '我';
    };

    const syncSliders = () => {
        const p = (editMode && editing) ? editing : pending[selectedSide];
        document.getElementById('af-dx').value = p.dx;
        document.getElementById('af-dx-val').textContent = p.dx;
        document.getElementById('af-dy').value = p.dy;
        document.getElementById('af-dy-val').textContent = p.dy;
        document.getElementById('af-scale').value = p.scale;
        document.getElementById('af-scale-val').textContent = p.scale + '%';
    };

    // 切换编辑侧（角色 / 我）
    const selectSide = (side) => {
        selectedSide = side;
        syncSideUi();
        syncSliders();
    };
    document.getElementById('afm-side-char').addEventListener('click', () => selectSide('char'));
    document.getElementById('afm-side-my').addEventListener('click', () => selectSide('my'));

    // 滑块：编辑模式改的是「这个框的位置档案」，否则改当前选中侧
    [['dx', v => v], ['dy', v => v], ['scale', v => v]].forEach(([axis]) => {
        document.getElementById('af-' + axis).addEventListener('input', (e) => {
            const v = parseInt(e.target.value, 10) || 0;
            const inEdit = editMode && editing;
            if (inEdit) {
                editing[axis] = v;
                // 同步到批量暂存区，切框后不丢失
                const pid = editing.id;
                const prev = pendingEdits.get(pid) || {};
                prev[axis] = v;
                pendingEdits.set(pid, prev);
                const cellEl = document.querySelector('#avatar-frame-modal .afm-lib-cell[data-id="' + pid + '"]');
                if (cellEl) cellEl.classList.add('adjusted');
            } else {
                pending[selectedSide][axis] = v;
            }
            if (axis === 'scale') document.getElementById('af-scale-val').textContent = v + '%';
            else document.getElementById('af-' + axis + '-val').textContent = v;
            if (inEdit) { applyEditPreview(); syncEditUi(); } else applyPreview(selectedSide);
        });
    });

    // 头像形状：从页头挪进右上角设置菜单，选完立刻落到角色并同步聊天页
    const applyShapeUi = () => {
        const r = pendingShape + '%';
        document.getElementById('af-char-avatar').style.borderRadius = r;
        document.getElementById('af-my-avatar').style.borderRadius = r;
        document.getElementById('afm-shape-circle-check').classList.toggle('on', pendingShape >= 50);
        document.getElementById('afm-shape-square-check').classList.toggle('on', pendingShape < 50);
    };

    const closeMenu = () => { document.getElementById('afm-menu').style.display = 'none'; };

    // 自动换框：开关 + 频率档位 + 限定分类（读写 localStorage，逻辑在 auto_frame.js）
    const renderAutoFrameCats = (c) => {
        const wrap = document.getElementById('afm-auto-cats-wrap');
        const list = document.getElementById('afm-auto-cat-list');
        if (!wrap || !list) return;
        const cats = loadCats();
        wrap.style.display = (c.on && cats.length) ? '' : 'none';
        document.getElementById('afm-auto-cat-all-check').classList.toggle('on', c.cats.length === 0);
        list.innerHTML = '';
        cats.forEach(cat => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'afm-menu-item afm-auto-cat';
            btn.dataset.catId = cat.id;
            const name = document.createElement('span');
            name.className = 'afm-auto-cat-name';
            name.textContent = cat.name || '未命名';
            const check = document.createElement('span');
            check.className = 'afm-menu-check' + (c.cats.indexOf(cat.id) >= 0 ? ' on' : '');
            btn.appendChild(name);
            btn.appendChild(check);
            list.appendChild(btn);
        });
    };
    const syncAutoFrameUi = () => {
        if (!window.AutoFrame) return;
        const c = AutoFrame.cfg();
        document.getElementById('afm-auto-on-check').classList.toggle('on', c.on);
        ['low', 'mid', 'high'].forEach(lv => {
            document.getElementById('afm-auto-' + lv + '-check').classList.toggle('on', c.level === lv);
        });
        document.querySelectorAll('.afm-auto-level').forEach(b => {
            b.style.display = c.on ? 'flex' : 'none';
        });
        renderAutoFrameCats(c);
    };
    const bindAutoFrame = () => {
        if (!window.AutoFrame) return;
        document.getElementById('afm-auto-on').addEventListener('click', () => {
            triggerHapticFeedback('light');
            const next = !AutoFrame.cfg().on;
            AutoFrame.save({ on: next, lastAt: next ? Date.now() : 0 });
            syncAutoFrameUi();
        });
        ['low', 'mid', 'high'].forEach(lv => {
            document.getElementById('afm-auto-' + lv).addEventListener('click', () => {
                triggerHapticFeedback('light');
                AutoFrame.save({ level: lv });
                syncAutoFrameUi();
            });
        });
        document.getElementById('afm-auto-cat-all').addEventListener('click', () => {
            triggerHapticFeedback('light');
            AutoFrame.save({ cats: [] });
            syncAutoFrameUi();
        });
        document.getElementById('afm-auto-cat-list').addEventListener('click', (e) => {
            const btn = e.target.closest('.afm-auto-cat');
            if (!btn) return;
            triggerHapticFeedback('light');
            const c = AutoFrame.cfg();
            const id = btn.dataset.catId;
            let next = c.cats.slice();
            const i = next.indexOf(id);
            if (i >= 0) next.splice(i, 1); else next.push(id);
            AutoFrame.save({ cats: next });
            syncAutoFrameUi();
        });
    };
    bindAutoFrame();

    document.getElementById('afm-menu-btn').addEventListener('click', () => {
        triggerHapticFeedback('light');
        const m = document.getElementById('afm-menu');
        const opening = m.style.display === 'none';
        m.style.display = opening ? '' : 'none';
        if (opening) syncAutoFrameUi();
    });

    // 编辑模式预览：把正在调位置的框画在角色头像上（url 已在手，不用再查库）
    const applyEditPreview = () => {
        const box = document.getElementById('af-char-preview-box');
        ++previewToken;                       // 丢弃在途的常规预览，免得晚到的异步把它盖掉
        box.style.setProperty('--frame-img', editing && editing.url ? `url("${editing.url}")` : 'none');
        box.style.setProperty('--frame-dx', (editing ? editing.dx : 0) + 'px');
        box.style.setProperty('--frame-dy', (editing ? editing.dy : 0) + 'px');
        box.style.setProperty('--frame-scale', (editing ? editing.scale : 100) / 100);
    };

    // 右下角悬浮操作坞：编辑位置时放「取消 / 固定」，批量删除时放「删除选中 / 完成」
    const syncDock = () => {
        const dock = document.getElementById('afm-float-dock');
        if (!dock) return;
        const show = editMode || libManageMode || catAssignMode;
        dock.style.display = show ? 'flex' : 'none';
        document.getElementById('afm-edit-bar').style.display = editMode ? 'flex' : 'none';
        document.getElementById('afm-lib-manage-bar').style.display = (!editMode && libManageMode) ? 'flex' : 'none';
        const assignBar = document.getElementById('afm-cat-assign-bar');
        if (assignBar) assignBar.style.display = (!editMode && catAssignMode) ? 'flex' : 'none';
        const win = document.querySelector('#avatar-frame-modal .modal-window');
        if (win) win.classList.toggle('afm-dock-open', show);
    };

    // 两套页头：主页（关闭 / 保存 / 设置）↔「全部头像框」页（返回 / 上传 / 删除 / 编辑位置）
    const syncHeads = () => {
        document.getElementById('afm-head-main').style.display = libExpanded ? 'none' : '';
        document.getElementById('afm-head-all').style.display = libExpanded ? '' : 'none';
        modal.classList.toggle('afm-all-view', libExpanded);
        modal.classList.toggle('afm-edit-mode', editMode);
        modal.classList.toggle('afm-manage-mode', libManageMode);
    };

    // 主页 ↔ 全部头像框页
    const setLibExpanded = (on) => {
        libExpanded = on;
        closeMenu();
        if (on) {
            openPageGroups.clear();   // 每次进来都是全折叠，方便一眼扫页码
            libCatId = '';
            catAssignMode = false;
            catSel.clear();
            catGroupEdit = false;
            catPickForMove = false;
            closeCatSheet();
        }
        if (!on) {
            if (editMode) { editMode = false; editing = null; pendingEdits.clear(); }
            if (libManageMode) { libManageMode = false; libSelected.clear(); }
            if (catAssignMode) { catAssignMode = false; catSel.clear(); }
            catGroupEdit = false;
            catPickForMove = false;
            closeCatSheet();
        }
        syncHeads();
        renderLib();
        syncEditUi();
        const win = document.querySelector('#avatar-frame-modal .modal-window');
        if (win) win.scrollTop = 0;
    };

    // 编辑模式的页面形态：藏掉角色/我的切换、移除框按钮和库头图标，网格改两组
    const syncEditUi = () => {
        // 全部头像框页（浏览态）＝纯框墙：只留分组网格，预览台和库头都收起
        const allPagesView = libExpanded && !editMode && !libManageMode;
        const catViewOnUi = libCatView && !libExpanded && !editMode && !libManageMode;
        document.getElementById('afm-lib-grid').style.display = (editMode || catViewOnUi) ? 'none' : '';
        const catGroupsUi = document.getElementById('afm-lib-catgroups');
        if (catGroupsUi) catGroupsUi.style.display = catViewOnUi ? 'flex' : 'none';
        const pagesEl = document.getElementById('afm-lib-pages');
        if (pagesEl) pagesEl.style.display = 'none';
        // 「按分类看」图标：只在头像库主页出现，开着时高亮
        const catViewBtnUi = document.getElementById('afm-lib-catview-btn');
        if (catViewBtnUi) {
            catViewBtnUi.style.display = (libExpanded || editMode || libManageMode) ? 'none' : '';
            catViewBtnUi.classList.toggle('active', !!catViewOnUi);
        }
        document.getElementById('afm-lib-sections').style.display = editMode ? '' : 'none';
        document.getElementById('afm-lib-header').style.display = (editMode || libExpanded) ? 'none' : '';
        document.querySelector('#avatar-frame-modal .afm-fs-ops').style.display = editMode ? 'none' : '';
        document.querySelector('#avatar-frame-modal .afm-fs-side-switch').style.display = editMode ? 'none' : '';
        const stageEl = document.querySelector('#avatar-frame-modal .afm-fs-stage');
        if (stageEl) stageEl.style.display = (libExpanded && !editMode) ? 'none' : '';
        // 全部框页不再分页：页码跳转行一律隐藏
        const jumpEl = document.getElementById('afm-page-jump');
        if (jumpEl) jumpEl.style.display = 'none';
        const afmEditHint = document.getElementById('afm-edit-hint'); if (afmEditHint) afmEditHint.style.display = (editMode && !editing) ? '' : 'none';

        // 全部页右上角：只留「分类」；上传 / 删除 / 编辑位置三个图标这一页不再显示
        const editBtn = document.getElementById('afm-all-edit-btn');
        const delBtn = document.getElementById('afm-all-delete-btn');
        const upBtn = document.getElementById('afm-all-upload-btn');
        if (editBtn) { editBtn.classList.remove('active'); editBtn.style.display = 'none'; }
        if (delBtn) { delBtn.classList.remove('active'); delBtn.style.display = 'none'; }
        if (upBtn) upBtn.style.display = 'none';
        // 分类条：只在「全部头像框」页出现
        const catBar = document.getElementById('afm-cat-bar');
        if (catBar) catBar.style.display = (libExpanded && !editMode && !libManageMode && !catAssignMode) ? '' : 'none';
        if (libExpanded && !editMode && !libManageMode && !catAssignMode) renderCatBar();

        syncHeads();
        syncDock();
        const fixedCount = pendingEdits.size + (editing && !pendingEdits.has(editing.id) ? 1 : 0);
        const confirmBtn = document.getElementById('afm-edit-confirm-btn');
        confirmBtn.textContent = fixedCount > 1 ? `固定全部 (${fixedCount})`
            : (editing && editing.wasFixed) ? '确定修改'
            : '固定';
        confirmBtn.disabled = fixedCount === 0;
        if (editMode) document.getElementById('afm-preview-name').textContent = editing ? '调整位置' : '选一个框';
    };

    // 退出编辑：丢掉这次没固定的改动，回到正常浏览态
    const leaveEdit = () => {
        editing = null;
        pendingEdits.clear();
        editMode = false;
        renderLib();
        showNormalPreview();
    };

    const showNormalPreview = () => {
        syncSideUi();
        applyPreview('char'); applyPreview('my');
        syncSliders(); syncEditUi();
    };

    const startEdit = (item, url) => {
        triggerHapticFeedback('light');
        let dx, dy, scale;
        // 同一个条目可能在本次编辑模式里已经调过位置，优先从暂存区恢复
        const staged = pendingEdits.get(item.id);
        if (staged) {
            dx = staged.dx; dy = staged.dy; scale = staged.scale;
        } else {
            const f = fixedOffset(item) || { dx: 0, dy: 0, scale: 100 };
            dx = f.dx; dy = f.dy; scale = f.scale;
        }
        editing = { id: item.id, url, dx, dy, scale, wasFixed: !!(item.fix && item.fix[shapeKey()]) };
        syncSliders(); applyEditPreview(); syncEditUi();
    };

    // 形状换了，框的位置就换成那个形状调好的那一套（没调过回默认贴合）
    const reloadOffsetsForShape = () => {
        const lib = loadLib();
        if (editMode && editing) {
            const f = fixedOffset(lib.find(x => x.id === editing.id)) || { dx: 0, dy: 0, scale: 100 };
            Object.assign(editing, f);
            syncSliders(); applyEditPreview();
            return;
        }
        ['char', 'my'].forEach(side => {
            const p = pending[side];
            if (!p.libId) return;
            const f = fixedOffset(lib.find(x => x.id === p.libId)) || { dx: 0, dy: 0, scale: 100 };
            Object.assign(p, f);
            applyPreview(side);
        });
        syncSliders();
    };

    const setShape = async (r) => {
        triggerHapticFeedback('light');
        closeMenu();
        if (r === pendingShape) return;
        pendingShape = r;
        applyShapeUi();
        reloadOffsetsForShape();
        const char = getChar();
        if (!char) return;
        char.avatarRadius = r;
        document.documentElement.style.setProperty('--chat-avatar-radius', r + '%');
        syncProfileAvatarPreview(document.getElementById('setting-char-avatar-preview'), char);
        await saveData();
        if (typeof renderMessages === 'function') renderMessages(false, true);
    };
    document.getElementById('afm-shape-circle').addEventListener('click', () => setShape(50));
    document.getElementById('afm-shape-square').addEventListener('click', () => setShape(0));

    // 全部头像框页右上角：编辑头像框位置（开关）
    document.getElementById('afm-all-edit-btn').addEventListener('click', () => {
        triggerHapticFeedback('light');
        if (!libExpanded) return;
        if (libManageMode) { libManageMode = false; libSelected.clear(); }
        editMode = !editMode;
        editing = null;
        pendingEdits.clear();
        if (editMode) { selectedSide = 'char'; syncSideUi(); applyEditPreview(); syncSliders(); }
        else showNormalPreview();
        renderLib();
    });

    // 返回：管理/分类模式先退模式，否则回头像框设置主页
    document.getElementById('afm-all-back').addEventListener('click', () => {
        triggerHapticFeedback('light');
        if (catAssignMode) { exitAssignMode(); return; }
        if (editMode) { leaveEdit(); showToast('已退出编辑'); return; }
        if (libManageMode) { exitManageMode(); return; }
        setLibExpanded(false);
    });

    /* ── 分类面板的交互 ── */
    const createCatFromInput = () => {
        const inp = document.getElementById('afm-cat-name-input');
        if (!inp) return;
        const v = String(inp.value || '').trim();
        if (!v) { showToast('先写个分类名字'); return; }
        const cats = loadCats();
        if (cats.some(c => c.name === v)) { showToast('已经有同名分类'); return; }
        cats.push({ id: 'cat_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5), name: v });
        saveCats(cats);
        inp.value = '';
        renderCatList();
        renderCatBar();
        showToast('已创建「' + v + '」');
    };
    const catOpenBtn = document.getElementById('afm-all-cat-btn');
    if (catOpenBtn) catOpenBtn.addEventListener('click', () => { triggerHapticFeedback('light'); openCatSheet(''); });
    const catCloseBtn = document.getElementById('afm-cat-close');
    if (catCloseBtn) catCloseBtn.addEventListener('click', () => closeCatSheet());
    const catCreateBtn = document.getElementById('afm-cat-create-btn');
    if (catCreateBtn) catCreateBtn.addEventListener('click', createCatFromInput);
    const catNameInput = document.getElementById('afm-cat-name-input');
    if (catNameInput) catNameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); createCatFromInput(); } });
    const catManageFrames = document.getElementById('afm-cat-manage-frames');
    if (catManageFrames) catManageFrames.addEventListener('click', () => {
        closeCatSheet();
        libManageMode = true;
        libSelected.clear();
        catAssignMode = false;
        editMode = false;
        libCatId = '';
        const db2 = document.getElementById('afm-lib-delete-btn');
        if (db2) db2.textContent = '删除选中 (0)';
        renderLib();
        syncEditUi();
    });
    const catManageAssign = document.getElementById('afm-cat-manage-assign');
    if (catManageAssign) catManageAssign.addEventListener('click', () => enterAssignMode());
    const catManageGroups = document.getElementById('afm-cat-manage-groups');
    if (catManageGroups) catManageGroups.addEventListener('click', () => {
        catGroupEdit = !catGroupEdit;
        const newRow = document.querySelector('#afm-cat-sheet .afm-cat-new');
        if (newRow) newRow.style.display = catGroupEdit ? 'none' : '';
        renderCatList();
        showToast(catGroupEdit ? '可以改名或删除了' : '已退出分类组管理');
    });
    const catAssignBtn = document.getElementById('afm-cat-assign-btn');
    if (catAssignBtn) catAssignBtn.addEventListener('click', () => {
        if (!catSel.size) { showToast('先点头像框选一个'); return; }
        if (!loadCats().length) { showToast('还没有分类，先创建一个'); return; }
        openCatSheet('move');
    });
    const catAssignDone = document.getElementById('afm-cat-assign-done');
    if (catAssignDone) catAssignDone.addEventListener('click', () => exitAssignMode());

    // 取消 = 丢掉这次没固定的改动，直接退出编辑模式
    document.getElementById('afm-edit-cancel-btn').addEventListener('click', () => {
        triggerHapticFeedback('light');
        leaveEdit();
        showToast('已退出编辑');
    });
    document.getElementById('afm-edit-confirm-btn').addEventListener('click', () => {
        // 先把当前正在调的那个也塞进暂存区
        if (editing) {
            pendingEdits.set(editing.id, { dx: editing.dx, dy: editing.dy, scale: editing.scale });
        }
        if (pendingEdits.size === 0) { showToast('还没有改过任何框'); return; }
        const lib = loadLib();
        let saved = 0, updated = 0, created = 0;
        for (const [id, pos] of pendingEdits) {
            const it = lib.find(x => x.id === id);
            if (!it) continue;
            it.fix = it.fix || {};
            const existed = !!it.fix[shapeKey()];
            it.fix[shapeKey()] = { dx: pos.dx, dy: pos.dy, scale: pos.scale };
            saved++;
            if (existed) updated++; else created++;
        }
        saveLib(lib);
        const tip = saved === 1
            ? (updated === 1 ? '位置已更新' : '已固定，以后一点就回到这个位置')
            : `已批量固定 ${saved} 个框` + (created ? ` (新增${created}，更新${updated})` : '');
        showToast(tip);
        editing = null;
        pendingEdits.clear();
        renderLib();
        reloadOffsetsForShape();
    });

    // 打开：回填头像、头像框数据与头像形状
    document.getElementById('setting-avatar-frame-entry').addEventListener('click', async () => {
        triggerHapticFeedback('light');
        const char = getChar();
        if (!char) { showToast('找不到当前聊天'); return; }

        // 旧版库里的大 dataURL 先迁到 IndexedDB（localStorage 装不下）
        if (window.FrameMediaStore) await FrameMediaStore.migrateLibIndex();

        pendingShape = char.avatarRadius !== undefined ? char.avatarRadius : 50;
        document.getElementById('af-char-avatar').src = char.avatar || '';
        document.getElementById('af-my-avatar').src = char.myAvatar || '';

        ['char', 'my'].forEach(side => {
            const f = char[side === 'char' ? 'avatarFrame' : 'myAvatarFrame'];
            pending[side] = f
                ? { src: f.src || null, mediaId: f.mediaId || null, libId: f.libId || null, dx: f.dx || 0, dy: f.dy || 0, scale: f.scale || 100, hole: f.hole || 0 }
                : { src: null, mediaId: null, libId: null, dx: 0, dy: 0, scale: 100, hole: 0 };
            applyPreview(side);
        });
        applyShapeUi();
        editMode = false; editing = null; pendingEdits.clear();
        libExpanded = false;
        closeMenu();
        syncAutoFrameUi();
        selectSide('char');
        exitManageMode();
        syncHeads();
        syncEditUi();
        renderLib();
        modal.classList.add('visible');
    });

    const closeModal = () => modal.classList.remove('visible');
    document.getElementById('af-cancel-btn').addEventListener('click', closeModal);

    // 移除头像框（图标按钮，作用于当前选中侧）
    document.getElementById('afm-remove-btn').addEventListener('click', () => {
        triggerHapticFeedback('light');
        const old = pending[selectedSide];
        if (old && old.mediaId && String(old.mediaId).indexOf('afm_own_') === 0 && window.FrameMediaStore) {
            FrameMediaStore.remove(old.mediaId).catch(() => { /* 清理失败无碍 */ });
        }
        pending[selectedSide] = { src: null, mediaId: null, libId: null, dx: 0, dy: 0, scale: 100, hole: 0 };
        applyPreview(selectedSide);
        renderLib();
    });

    // ===== 头像库（图片存 IndexedDB，索引存 localStorage）=====
    // 普通模式：平铺，点一下套到当前侧，位置直接用这个框调好的那一套
    // 编辑模式：分「未固定 / 已固定」两组，点一下选中它来调位置
    let libRenderToken = 0;   // 防并发重复渲染（打开时会连续触发两次 renderLib）
    const LIB_PAGE_SIZE = 12;  // 主页每页 4×3 个；全部头像框页也按这个数分组
    let libPage = 0;           // 主页当前页（0 起）
    let libCatView = false;    // 主页切成「按分类看」：分页网格换成分类分组
    const openCatGrp = new Set();  // 分类分组里被手动折叠的分类 id
    const openPageGroups = new Set();  // 全部框页里手动展开的页号（默认全折叠，方便快速翻到某一页）

    // 全部框页里的「第 N 页」折叠开关
    function togglePageGroup(pageNo, forceOpen) {
        const wrap = document.getElementById('afm-lib-pages');
        if (!wrap) return;
        const group = wrap.querySelector('.afm-page-group[data-page="' + pageNo + '"]');
        if (!group) return;
        const grid = group.querySelector('.afm-page-grid');
        const next = (typeof forceOpen === 'boolean') ? forceOpen : !group.classList.contains('is-open');
        group.classList.toggle('is-open', next);
        if (grid) grid.style.display = next ? 'grid' : 'none';
        if (next) openPageGroups.add(pageNo); else openPageGroups.delete(pageNo);
        if (typeof forceOpen !== 'boolean') triggerHapticFeedback('light');
    }
    const renderLib = async () => {
        const token = ++libRenderToken;
        const grids = {
            flat: document.getElementById('afm-lib-grid'),
            loose: document.getElementById('afm-lib-grid-loose'),
            fixed: document.getElementById('afm-lib-grid-fixed')
        };
        const pagesWrap = document.getElementById('afm-lib-pages');
        const empty = document.getElementById('afm-lib-empty');
        const emptyLoose = document.getElementById('afm-lib-empty-loose');
        const bar = document.getElementById('afm-lib-manage-bar');
        const libAll = loadLib();
        // 分类筛选：管理分类时只看没归类的；点了某个分类只看那一类
        const lib = catAssignMode
            ? libAll.filter(it => !catOf(it))
            : (libManageMode ? libAll : (libCatId ? libAll.filter(it => catOf(it) === libCatId) : libAll));
        // 全部头像框页（浏览态）：按 12 个一组，每组前面标「第 N 页」
        const allPages = libExpanded && !editMode && !libManageMode;
        // 主页「按分类看」：分页网格换成分类分组（每组标题 + 该类的框）
        const catViewOn = libCatView && !libExpanded && !editMode && !libManageMode;
        const totalPages = Math.max(1, Math.ceil(lib.length / LIB_PAGE_SIZE));
        if (libPage > totalPages - 1) libPage = totalPages - 1;
        if (libPage < 0) libPage = 0;
        // 主页只渲染当前页；编辑 / 删除 / 全部页 / 分类视图才铺开
        const pageList = lib.slice(libPage * LIB_PAGE_SIZE, libPage * LIB_PAGE_SIZE + LIB_PAGE_SIZE);
        const list = (allPages || editMode || libManageMode || catViewOn) ? lib : pageList;
        Object.values(grids).forEach(g => { g.innerHTML = ''; });
        if (pagesWrap) pagesWrap.innerHTML = '';
        const catGroupsEl = document.getElementById('afm-lib-catgroups');
        if (catGroupsEl) catGroupsEl.innerHTML = '';
        empty.style.display = lib.length ? 'none' : 'block';
        if (empty) {
            const showEmpty = !lib.length;
            empty.style.display = showEmpty ? 'block' : 'none';
            if (showEmpty && libExpanded) {
                empty.textContent = catAssignMode ? '没有未分类的头像框了' : (libCatId ? '这个分类还没有头像框' : '还没有头像框');
            }
        }
        if (bar) bar.style.display = libManageMode ? 'flex' : 'none';
        // 网格 / 分组墙 / 分页条三者的显隐
        // 全部页不分页：一个网格平铺到底（分类筛选后同样平铺）
        grids.flat.style.display = (editMode || catViewOn) ? 'none' : '';
        if (pagesWrap) pagesWrap.style.display = 'none';
        if (catGroupsEl) catGroupsEl.style.display = catViewOn ? 'flex' : 'none';
        const pager = document.getElementById('afm-lib-pager');
        const pagerOn = !libExpanded && !editMode && !libManageMode && !catViewOn && lib.length > 0;
        if (pager) {
            pager.style.display = pagerOn ? 'flex' : 'none';
            const inp = document.getElementById('afm-page-input');
            const tot = document.getElementById('afm-page-total');
            if (inp) { inp.value = libPage + 1; inp.max = totalPages; }
            if (tot) tot.textContent = '/ ' + totalPages;
            const prev = document.getElementById('afm-page-prev');
            const next = document.getElementById('afm-page-next');
            if (prev) prev.disabled = libPage <= 0;
            if (next) next.disabled = libPage >= totalPages - 1;
        }
        const titleEl = document.getElementById('afm-lib-title');
        if (titleEl) titleEl.textContent = lib.length ? `头像库 · ${lib.length}` : '头像库';
        const allBtn = document.getElementById('afm-lib-all-btn');
        if (allBtn) allBtn.style.display = (libExpanded || editMode || libManageMode) ? 'none' : '';
        const upBtn = document.getElementById('afm-lib-upload-btn');
        if (upBtn) upBtn.style.display = libExpanded ? 'none' : '';
        const countEl = document.getElementById('afm-all-count');
        if (countEl) countEl.textContent = lib.length ? ` · ${lib.length}` : '';
        let loose = 0, fixed = 0;
        // 主页分类视图：按分类建组（有分类的组 + 未分类组），组标题可点开折叠
        const catGrpMap = new Map();
        if (catViewOn && catGroupsEl) {
            const cats = loadCats();
            const mkGrp = (key, name) => {
                const grp = document.createElement('div');
                grp.className = 'afm-cat-grp';
                grp.dataset.key = key;
                const head = document.createElement('button');
                head.type = 'button';
                head.className = 'afm-cat-grp-head';
                head.innerHTML = '<span class="afm-cat-grp-title">' + name + '</span>'
                    + '<span class="afm-cat-grp-count">0</span>'
                    + '<span class="afm-cat-grp-caret">›</span>';
                const g = document.createElement('div');
                g.className = 'afm-lib-grid';
                const isOpen = !openCatGrp.has(key);
                grp.classList.toggle('is-open', isOpen);
                g.style.display = isOpen ? '' : 'none';
                head.addEventListener('click', () => {
                    const open = !grp.classList.contains('is-open');
                    grp.classList.toggle('is-open', open);
                    g.style.display = open ? '' : 'none';
                    if (open) openCatGrp.delete(key); else openCatGrp.add(key);
                    triggerHapticFeedback('light');
                });
                grp.appendChild(head);
                grp.appendChild(g);
                catGroupsEl.appendChild(grp);
                return { grp, grid: g, countEl: head.querySelector('.afm-cat-grp-count'), n: 0 };
            };
            if (!cats.length) {
                const hint = document.createElement('div');
                hint.className = 'afm-cat-grp-hint';
                hint.textContent = '还没有分类，去「全部头像框」里创建';
                catGroupsEl.appendChild(hint);
            }
            cats.forEach(c => catGrpMap.set(c.id, mkGrp(c.id, c.name)));
            catGrpMap.set('', mkGrp('', '未分类'));
        }
        // 全部框页的分组：每 12 个一组，组默认折叠，点标题才展开
        const appendToPageGroup = (wrap, idx, cell) => {
            const pageNo = Math.floor(idx / LIB_PAGE_SIZE) + 1;
            let group = wrap.querySelector('.afm-page-group[data-page="' + pageNo + '"]');
            if (!group) {
                const inGroup = Math.min(LIB_PAGE_SIZE, lib.length - (pageNo - 1) * LIB_PAGE_SIZE);
                const isOpen = openPageGroups.has(pageNo) || catAssignMode || libManageMode || !!libCatId;
                group = document.createElement('div');
                group.className = 'afm-page-group' + (isOpen ? ' is-open' : '');
                group.dataset.page = pageNo;
                const head = document.createElement('button');
                head.type = 'button';
                head.className = 'afm-page-head';
                head.innerHTML = '<span class="afm-page-num">第 ' + pageNo + ' 页</span>'
                    + '<span class="afm-page-count">' + inGroup + ' 个</span>'
                    + '<span class="afm-page-caret">›</span>';
                head.addEventListener('click', () => togglePageGroup(pageNo));
                const g = document.createElement('div');
                g.className = 'afm-page-grid';
                g.style.display = isOpen ? 'grid' : 'none';
                group.appendChild(head);
                group.appendChild(g);
                wrap.appendChild(group);
            }
            group.querySelector('.afm-page-grid').appendChild(cell);
        };
        for (let li = 0; li < list.length; li++) {
            const item = list[li];
            // 素材 URL：旧条目还在用 dataURL，新条目从 IndexedDB 取 Blob URL
            let url = null;
            if (item.src) url = item.src;
            else if (window.FrameMediaStore) { try { url = await FrameMediaStore.getUrl(item.id); } catch (e) { continue; } }
            else continue;
            if (token !== libRenderToken) return;   // 已被更新的渲染接管，丢弃这次，防止格子翻倍
            const isFixedItemHere = isFixedItem(item);
            const isCurrent = !libManageMode && !editMode && (pending[selectedSide].libId === item.id || (item.src && pending[selectedSide].src === item.src) || pending[selectedSide].mediaId === item.id);
            const isPicked = (libManageMode && libSelected.has(item.id)) || (catAssignMode && catSel.has(item.id));
            const isEditing = editMode && !!editing && editing.id === item.id;
            const cell = document.createElement('div');
            cell.className = 'afm-lib-cell' + (isCurrent || isPicked || isEditing ? ' selected' : '') + (editMode && pendingEdits.has(item.id) ? ' adjusted' : '');
            cell.dataset.id = item.id;
            const img = document.createElement('img');
            img.src = url;
            cell.appendChild(img);
            cell.addEventListener('click', async () => {
                if (catAssignMode) {
                    catSel.has(item.id) ? catSel.delete(item.id) : catSel.add(item.id);
                    cell.classList.toggle('selected', catSel.has(item.id));
                    const ab = document.getElementById('afm-cat-assign-btn');
                    if (ab) ab.textContent = `移到分类 (${catSel.size})`;
                    return;
                }
                if (libManageMode) {
                    libSelected.has(item.id) ? libSelected.delete(item.id) : libSelected.add(item.id);
                    cell.classList.toggle('selected', libSelected.has(item.id));
                    document.getElementById('afm-lib-delete-btn').textContent = `删除选中 (${libSelected.size})`;
                    return;
                }
                if (editMode) { startEdit(item, url); return; }
                // 点击即套用到当前预览；先复制一份独立副本到 IDB（之后删库条目不影响已应用的框）
                if (!window.FrameMediaStore) { showToast('媒体存储不可用'); return; }
                try {
                    const ownId = 'afm_own_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                    await FrameMediaStore.put(ownId, await FrameMediaStore.getBlob(item.id));
                    const old = pending[selectedSide];
                    if (old && old.mediaId && String(old.mediaId).indexOf('afm_own_') === 0) FrameMediaStore.remove(old.mediaId).catch(() => {});
                    const off = fixedOffset(item) || { dx: 0, dy: 0, scale: 100 };
                    pending[selectedSide] = {
                        src: null, mediaId: ownId, libId: item.id,
                        dx: off.dx, dy: off.dy, scale: off.scale,
                        hole: item.hole !== undefined ? item.hole : await measureFrameHole(url)
                    };
                    applyPreview(selectedSide);
                    renderLib();
                } catch (err) {
                    showToast('套用失败，请重试');
                }
            });
            if (catViewOn) {
                const key = catOf(item) || '';
                const grp = catGrpMap.get(key) || catGrpMap.get('');
                if (grp) {
                    grp.grid.appendChild(cell);
                    grp.n++;
                    grp.countEl.textContent = grp.n;
                }
            } else if (editMode) {
                grids[isFixedItemHere ? 'fixed' : 'loose'].appendChild(cell);
                isFixedItemHere ? fixed++ : loose++;
            } else grids.flat.appendChild(cell);
        }
        if (catViewOn) {
            // 空分类组收起（不占一屏空白），未分类空了也隐藏
            catGrpMap.forEach(g => { if (!g.n) g.grp.style.display = 'none'; });
        }
        if (emptyLoose) emptyLoose.style.display = (editMode && !loose && fixed) ? '' : 'none';
        syncEditUi();
    };

    const exitManageMode = () => {
        libManageMode = false;
        libSelected.clear();
        renderLib();
    };

    /* ── 分类：条 / 面板 / 归类 ── */
    // 顶部分类条：全部 + 每个自建分类（带数量）
    const renderCatBar = () => {
        const bar = document.getElementById('afm-cat-bar');
        if (!bar) return;
        const cats = loadCats();
        const lib = loadLib();
        bar.innerHTML = '';
        const mk = (id, name, count) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'afm-cat-chip' + ((libCatId || '') === id ? ' is-on' : '');
            b.dataset.cat = id;
            b.textContent = name + (count !== null ? ' ' + count : '');
            b.addEventListener('click', () => {
                triggerHapticFeedback('light');
                libCatId = id;
                openPageGroups.clear();
                renderLib();
                syncEditUi();
            });
            return b;
        };
        bar.appendChild(mk('', '全部', lib.length));
        cats.forEach(c => bar.appendChild(mk(c.id, c.name, lib.filter(it => catOf(it) === c.id).length)));
    };

    const closeCatSheet = () => {
        const sh = document.getElementById('afm-cat-sheet');
        if (sh) sh.style.display = 'none';
        catGroupEdit = false;
        catPickForMove = false;
    };

    // 分类面板：mode = ''（选分类）| 'move'（挑一个分类用来放选中的框）
    const openCatSheet = (mode) => {
        const sh = document.getElementById('afm-cat-sheet');
        if (!sh) return;
        catPickForMove = mode === 'move';
        catGroupEdit = false;
        sh.style.display = 'flex';
        const title = document.getElementById('afm-cat-card-title');
        if (title) title.textContent = catPickForMove ? '移到哪个分类' : '分类';
        const hint = document.getElementById('afm-cat-hint');
        if (hint) hint.style.display = catPickForMove ? '' : 'none';
        const actions = document.getElementById('afm-cat-actions');
        if (actions) actions.style.display = catPickForMove ? 'none' : '';
        const newRow = sh.querySelector('.afm-cat-new');
        if (newRow) newRow.style.display = (catPickForMove || catGroupEdit) ? 'none' : '';
        renderCatList();
    };

    // 面板里的分类列表
    const renderCatList = () => {
        const list = document.getElementById('afm-cat-list');
        if (!list) return;
        const cats = loadCats();
        const lib = loadLib();
        list.innerHTML = '';
        if (!cats.length) {
            const e = document.createElement('div');
            e.className = 'afm-cat-empty';
            e.textContent = '还没有分类，先在上面起个名字创建';
            list.appendChild(e);
            return;
        }
        cats.forEach(c => {
            const n = lib.filter(it => catOf(it) === c.id).length;
            const row = document.createElement('div');
            row.className = 'afm-cat-row';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'afm-cat-item';
            btn.innerHTML = '<span class="afm-cat-name">' + c.name + '</span><span class="afm-cat-num">' + n + '</span>';
            btn.addEventListener('click', () => {
                triggerHapticFeedback('light');
                if (catPickForMove) {
                    // 把选中的框放进这个分类
                    if (!catSel.size) { showToast('先选头像框'); return; }
                    const all = loadLib();
                    let moved = 0;
                    all.forEach(it => { if (catSel.has(it.id)) { it.cat = c.id; moved++; } });
                    saveLib(all);
                    catSel.clear();
                    const ab = document.getElementById('afm-cat-assign-btn');
                    if (ab) ab.textContent = '移到分类 (0)';
                    closeCatSheet();
                    renderLib();
                    syncEditUi();
                    showToast('已移到「' + c.name + '」');
                    return;
                }
                libCatId = c.id;
                openPageGroups.clear();
                closeCatSheet();
                renderLib();
                syncEditUi();
            });
            row.appendChild(btn);
            if (catGroupEdit) {
                const ren = document.createElement('button');
                ren.type = 'button';
                ren.className = 'afm-cat-mini';
                ren.textContent = '改名';
                ren.addEventListener('click', () => {
                    const name = window.prompt('新的分类名字', c.name);
                    if (name === null) return;
                    const v = String(name).trim();
                    if (!v) { showToast('名字不能为空'); return; }
                    const all = loadCats();
                    const t = all.find(x => x.id === c.id);
                    if (t) t.name = v;
                    saveCats(all);
                    renderCatList();
                    renderCatBar();
                    showToast('已改名');
                });
                const del = document.createElement('button');
                del.type = 'button';
                del.className = 'afm-cat-mini danger';
                del.textContent = '删除';
                del.addEventListener('click', () => {
                    const all = loadCats().filter(x => x.id !== c.id);
                    saveCats(all);
                    const lib2 = loadLib();
                    lib2.forEach(it => { if (catOf(it) === c.id) it.cat = ''; });
                    saveLib(lib2);
                    if (libCatId === c.id) libCatId = '';
                    renderCatList();
                    renderCatBar();
                    renderLib();
                    syncEditUi();
                    showToast('已删除分类，框回到未分类');
                });
                row.appendChild(ren);
                row.appendChild(del);
            }
            list.appendChild(row);
        });
    };

    const enterAssignMode = () => {
        libManageMode = false;
        libSelected.clear();
        editMode = false;
        catAssignMode = true;
        catSel.clear();
        catPickForMove = false;
        closeCatSheet();
        const ab = document.getElementById('afm-cat-assign-btn');
        if (ab) ab.textContent = '移到分类 (0)';
        renderLib();
        syncEditUi();
        showToast('点框选中，再点「移到分类」');
    };

    const exitAssignMode = () => {
        catAssignMode = false;
        catSel.clear();
        catPickForMove = false;
        closeCatSheet();
        renderLib();
        syncEditUi();
    };

    // 批量上传（可多选，原文件进 IndexedDB，索引进 localStorage，不再撑爆 5MB 配额）
    const handleLibUpload = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (!files.length) return;
        if (!window.FrameMediaStore) { showToast('媒体存储不可用'); return; }
        showToast('正在处理 ' + files.length + ' 张图片…');
        const lib = loadLib();
        let ok = 0;
        for (const file of files) {
            try {
                const id = 'afl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                const objUrl = URL.createObjectURL(file);
                const hole = await measureFrameHole(objUrl);
                URL.revokeObjectURL(objUrl);
                await FrameMediaStore.put(id, file);
                lib.unshift({ id, hole });
                ok++;
            } catch (err) { /* 单张失败跳过 */ }
        }
        saveLib(lib);
        renderLib();
        showToast(ok + ' 张已加入头像库');
    };
    const openUploadPicker = () => document.getElementById('afm-lib-upload').click();
    document.getElementById('afm-lib-upload-btn').addEventListener('click', openUploadPicker);
    document.getElementById('afm-all-upload-btn').addEventListener('click', openUploadPicker);
    document.getElementById('afm-lib-upload').addEventListener('change', handleLibUpload);

    // 主页翻页：左右按钮 + 直接输入页码跳转
    const gotoLibPage = (p) => {
        const total = Math.max(1, Math.ceil(loadLib().length / LIB_PAGE_SIZE));
        let next = Math.round(Number(p));
        if (!isFinite(next)) next = libPage + 1;
        next = Math.max(1, Math.min(total, next));
        if (next - 1 === libPage) { renderLib(); return; }
        libPage = next - 1;
        triggerHapticFeedback('light');
        renderLib();
    };
    document.getElementById('afm-page-prev').addEventListener('click', () => gotoLibPage(libPage));
    document.getElementById('afm-page-next').addEventListener('click', () => gotoLibPage(libPage + 2));
    const pageInput = document.getElementById('afm-page-input');
    pageInput.addEventListener('change', () => gotoLibPage(pageInput.value));
    pageInput.addEventListener('blur', () => gotoLibPage(pageInput.value));
    pageInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); pageInput.blur(); } });

    // 全部框页：输入页码 → 展开那一组并滚过去
    const jumpInput = document.getElementById('afm-pages-jump-input');
    const doJumpToGroup = () => {
        const total = Math.max(1, Math.ceil(loadLib().length / LIB_PAGE_SIZE));
        let p = Math.round(Number(jumpInput.value));
        if (!isFinite(p)) p = 1;
        p = Math.max(1, Math.min(total, p));
        jumpInput.value = p;
        togglePageGroup(p, true);
        const g = document.querySelector('#afm-lib-pages .afm-page-group[data-page="' + p + '"]');
        if (g) g.scrollIntoView({ block: 'start', behavior: 'smooth' });
        triggerHapticFeedback('light');
    };
    document.getElementById('afm-pages-jump-btn').addEventListener('click', doJumpToGroup);
    jumpInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); jumpInput.blur(); doJumpToGroup(); } });
    jumpInput.addEventListener('change', doJumpToGroup);

    // 查看全部：进入「全部头像框」全屏页
    document.getElementById('afm-lib-all-btn').addEventListener('click', () => {
        triggerHapticFeedback('light');
        setLibExpanded(true);
    });
    // 按分类看：主页分页网格 ↔ 分类分组
    const catViewBtn = document.getElementById('afm-lib-catview-btn');
    if (catViewBtn) catViewBtn.addEventListener('click', () => {
        triggerHapticFeedback('light');
        libCatView = !libCatView;
        catViewBtn.classList.toggle('active', libCatView);
        renderLib();
        syncEditUi();
    });

    // 批量删除（全部头像框页右上角垃圾桶进入勾选模式）
    document.getElementById('afm-all-delete-btn').addEventListener('click', () => {
        triggerHapticFeedback('light');
        if (libManageMode) { exitManageMode(); return; }
        if (!libExpanded) setLibExpanded(true);
        libManageMode = true;
        libSelected.clear();
        document.getElementById('afm-lib-delete-btn').textContent = '删除选中 (0)';
        renderLib();
    });
    document.getElementById('afm-lib-done-btn').addEventListener('click', exitManageMode);
    document.getElementById('afm-lib-delete-btn').addEventListener('click', () => {
        if (!libSelected.size) { showToast('请先选择要删除的头像框'); return; }
        saveLib(loadLib().filter(item => !libSelected.has(item.id)));
        if (window.FrameMediaStore) libSelected.forEach(id => FrameMediaStore.remove(id).catch(() => {}));
        exitManageMode();
        showToast('已删除');
    });

    // 保存：写入角色数据并立即重绘聊天页（含头像形状 圆/方）
    document.getElementById('af-save-btn').addEventListener('click', async () => {
        const char = getChar();
        if (!char) { showToast('找不到当前聊天'); return; }
        const frameRec = (p) => {
            if (p.src) return { src: p.src, dx: p.dx, dy: p.dy, scale: p.scale, hole: p.hole };   // 旧格式兜底
            if (p.mediaId) return { mediaId: p.mediaId, libId: p.libId || null, dx: p.dx, dy: p.dy, scale: p.scale, hole: p.hole };   // 新格式：大文件在 IndexedDB，libId 用来找回库里的位置档案
            return null;
        };
        char.avatarFrame = frameRec(pending.char);
        char.myAvatarFrame = frameRec(pending.my);
        char.avatarRadius = pendingShape;
        document.documentElement.style.setProperty('--chat-avatar-radius', pendingShape + '%');
        syncProfileAvatarPreview(document.getElementById('setting-char-avatar-preview'), char);
        await saveData();
        closeModal();
        showToast('头像框已保存');
        if (typeof renderMessages === 'function') renderMessages(false, true);
    });
}

// 世界书脚本（worldbook.js）是按需懒加载的：刚启动/刚导完备份后第一次进「聊天设置」时它可能还没加载完，
// 直接调 hasGlobalAncestor 会 ReferenceError，把 loadSettingsToSidebar 后半段整段打断
// （表现：除「已绑定世界书 (N)」之外，角色人设/真名/我的人设等全是空的）。
// 没加载时用同一套逻辑兜底：沿着 parentId 往上找有没有 global 文件夹。
function _wbHasGlobalAncestorSafe(entryId) {
    if (typeof hasGlobalAncestor === 'function') return hasGlobalAncestor(entryId);
    const books = (typeof db !== 'undefined' && db && db.worldBooks) || [];
    const entry = books.find(w => w.id === entryId);
    if (!entry || !entry.parentId) return null;
    let pid = entry.parentId;
    let guard = 0;
    while (pid && guard++ < 200) {
        const folder = books.find(w => w.id === pid);
        if (!folder) break;
        if (folder.global) return folder;
        pid = folder.parentId;
    }
    return null;
}

function renderBoundWorldBooks(type, worldBookIds) {
    const wrapperId = type === 'private' ? 'private-bound-worldbooks-wrapper' : 'group-bound-worldbooks-wrapper';
    const toggleId = type === 'private' ? 'private-bound-worldbooks-toggle' : 'group-bound-worldbooks-toggle';
    const containerId = type === 'private' ? 'private-bound-worldbooks-container' : 'group-bound-worldbooks-container';
    const listId = type === 'private' ? 'private-bound-worldbooks-list' : 'group-bound-worldbooks-list';
    const countId = type === 'private' ? 'private-bound-count' : 'group-bound-count';
    
    const wrapper = document.getElementById(wrapperId);
    const toggle = document.getElementById(toggleId);
    const container = document.getElementById(containerId);
    const list = document.getElementById(listId);
    const countSpan = document.getElementById(countId);
    
    if (!wrapper || !list) return;

    if (!worldBookIds || worldBookIds.length === 0) {
        wrapper.style.display = 'none';
        return;
    }

    wrapper.style.display = 'block';
    if (countSpan) countSpan.textContent = worldBookIds.length;
    list.innerHTML = '';

    // 绑定折叠/展开事件 (确保只绑定一次)
    if (toggle && !toggle.dataset.bound) {
        toggle.dataset.bound = 'true';
        toggle.addEventListener('click', () => {
            const isHidden = container.style.display === 'none';
            container.style.display = isHidden ? 'block' : 'none';
            const svg = toggle.querySelector('svg');
            if (svg) {
                svg.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
            }
        });
    }

    worldBookIds.forEach(id => {
        const wb = (db.worldBooks || []).find(b => b.id === id);
        if (wb) {
            const globalFolder = _wbHasGlobalAncestorSafe(wb.id);
            const isGlobalBound = !!globalFolder;
            const card = document.createElement('div');
            card.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 4px 0; border-bottom: 1px solid #eee; font-size: calc(13px * var(--app-font-scale, 1)); color: #666;';
            const globalLabel = isGlobalBound ? '<span style="font-size:calc(10px * var(--app-font-scale, 1));color:#4CAF50;background:rgba(76,175,80,0.1);border:1px solid #4CAF50;border-radius:8px;padding:1px 5px;margin-right:6px;white-space:nowrap;">全局</span>' : '';
            card.innerHTML = `
                <span style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;">${globalLabel}${wb.name}</span>
                ${isGlobalBound ? '<span style="font-size:calc(11px * var(--app-font-scale, 1));color:#aaa;padding:2px 6px;">自动绑定</span>' : '<button class="bound-wb-unbind-btn" data-id="'+id+'" style="background:none;border:none;color:#999;font-size:calc(12px * var(--app-font-scale, 1));padding:2px 6px;cursor:pointer;">解绑</button>'}
            `;
            
            const unbindBtn = card.querySelector('.bound-wb-unbind-btn');
            if (unbindBtn) {
                unbindBtn.addEventListener('click', async (e) => {
                    e.preventDefault();
                    const targetId = e.target.dataset.id;
                    if (type === 'private') {
                        const char = db.characters.find(c => c.id === currentChatId);
                        if (char) {
                            char.worldBookIds = char.worldBookIds.filter(i => i !== targetId);
                            renderBoundWorldBooks('private', char.worldBookIds);
                        }
                    } else {
                        const group = db.groups.find(g => g.id === currentChatId);
                        if (group) {
                            group.worldBookIds = group.worldBookIds.filter(i => i !== targetId);
                            renderBoundWorldBooks('group', group.worldBookIds);
                        }
                    }
                    await saveData();
                    showToast('已解绑世界书');
                });
            }
            
            list.appendChild(card);
        }
    });
}

const NIGHT_UI_STYLE_KEYS = ['night_black', 'night_blue', 'night_amber'];

// ===== 主屏日夜 →「角色设置」页跟随 =====
// 主屏切夜间时角色设置页强制显示夜间风格（不动角色自己存的 uiStyle），
// 主屏回日间自动恢复成角色原来的风格；夜间模式下设过的背景预设也照旧跟着出来。
let _csHomeNight = null;
function csHomeNight() {
    if (_csHomeNight === null) {
        try {
            _csHomeNight = (typeof db !== 'undefined' && db && db.homeScreenMode) ? db.homeScreenMode !== 'day' : false;
        } catch (e) { _csHomeNight = false; }
    }
    return _csHomeNight;
}

function isNightUiStyle(v) { return NIGHT_UI_STYLE_KEYS.indexOf(v) >= 0; }

function charNightUiStyle(char) {
    if (char && isNightUiStyle(char.uiStyle)) return char.uiStyle;
    if (char && isNightUiStyle(char.nightUiStyle)) return char.nightUiStyle;
    return 'night_black';
}

function effectiveCharUiStyle(char) {
    if (csHomeNight()) return charNightUiStyle(char);
    return (char && char.uiStyle) || 'original';
}

function applySketchbookTheme(char) {
    const chatSettings = document.getElementById('chat-settings-screen');
    const groupSettings = document.getElementById('group-settings-screen');
    const uiStyle = effectiveCharUiStyle(char);
    const useSketch = uiStyle === 'sketchbook';
    const useGlass = uiStyle === 'liquidglass';
    // 夜间风格：一个入口（night_black），三套配色，方便以后加 night_blue / night_amber
    const nightMap = { night_black: 'black', night_blue: 'blue', night_amber: 'amber' };
    const nightPalette = nightMap[uiStyle];

    if (chatSettings) {
        chatSettings.classList.toggle('sketchbook-theme', useSketch);
        chatSettings.classList.toggle('liquidglass-theme', useGlass);
        chatSettings.classList.toggle('night-theme', !!nightPalette);
        if (nightPalette) chatSettings.setAttribute('data-night', nightPalette);
        else chatSettings.removeAttribute('data-night');
    }
    groupSettings && groupSettings.classList.remove('sketchbook-theme', 'liquidglass-theme', 'night-theme');
    groupSettings && groupSettings.removeAttribute('data-night');

    // 「聊天背景」折叠在「角色设置风格」里：夜间风格不可展开
    syncChatBgFold(uiStyle);

    // 液态玻璃 + 已设置聊天背景：把背景铺到设置页玻璃卡片下方（没有背景时保持冷白渐变）
    syncPhoneGlassBg(char, uiStyle);

    // 液态玻璃：同步折叠区里的「玻璃质感」选项与 WebGL 材质档位
    const glassModeSelect = document.getElementById('setting-glass-mode');
    if (glassModeSelect) glassModeSelect.value = phoneGlassMode();
    const chatSettingsForMode = document.getElementById('chat-settings-screen');
    if (chatSettingsForMode) chatSettingsForMode.dataset.lgMode = phoneGlassMode();
    if (useGlass && window.AGlassPanels) {
        setTimeout(() => {
            try {
                window.AGlassPanels.setMode(phoneGlassMode());
                window.AGlassPanels.refresh();
            } catch (e) { /* ignore */ }
        }, 0);
    }

    // 夜间风格的「背景预设」：非夜间隐藏该行，夜间按角色恢复背景画面
    if (window.CharSettingsBg) {
        if (window.CharSettingsBg.updateRow) window.CharSettingsBg.updateRow(char);
        if (window.CharSettingsBg.apply) window.CharSettingsBg.apply(char);
    }
}

// ===== 角色设置风格 → 聊天背景折叠 =====
const NIGHT_UI_STYLES = ['night_black', 'night_blue', 'night_amber'];
// 最近一次操作「角色设置风格」下拉的时间（真机会补发 click，靠它区分“点行”和“选选项”）
let lastUiStyleSelectTouch = 0;

function setChatBgFoldOpen(open) {
    const body = document.getElementById('chat-bg-fold');
    const row = document.getElementById('setting-char-ui-style-item');
    if (!body || !row) return;
    body.style.display = open ? '' : 'none';
    row.classList.toggle('is-open', open);
    row.classList.toggle('fold-closed', !open);
}

function toggleChatBgFold() {
    const row = document.getElementById('setting-char-ui-style-item');
    const body = document.getElementById('chat-bg-fold');
    if (!row || !body) return;
    setChatBgFoldOpen(body.style.display === 'none');
}

// 玻璃质感档位：与 Claude 模式同一份设置（db.aModeGlass >= 92 为通透，否则磨砂）
function phoneGlassMode() {
    const v = (typeof db !== 'undefined' && db && db.aModeGlass != null) ? +db.aModeGlass : 100;
    return (!isNaN(v) && v >= 92) ? 'clear' : 'frost';
}

// PHONE 液态玻璃设置页：有聊天背景时铺在玻璃卡片下面（由 WebGL 玻璃采样折射）；无背景时走冷白渐变
function syncPhoneGlassBg(char, uiStyle) {
    const screen = document.getElementById('chat-settings-screen');
    if (!screen) return;
    // 仅 PHONE（B）模式使用；Claude（A）模式保持它自己的设置页背景
    if (document.body.classList.contains('a-mode')) {
        screen.classList.remove('cs-has-chat-bg');
        screen.style.removeProperty('--cs-lg-bg');
        return;
    }
    const url = (uiStyle === 'liquidglass' && char && char.chatBg) ? String(char.chatBg).trim() : '';
    if (url) {
        screen.style.setProperty('--cs-lg-bg', 'url("' + url.replace(/"/g, '%22') + '")');
        screen.classList.add('cs-has-chat-bg');
    } else {
        screen.classList.remove('cs-has-chat-bg');
        screen.style.removeProperty('--cs-lg-bg');
    }
}

// 夜间风格也照样可以展开聊天背景：这里只负责把行恢复成可点状态
function syncChatBgFold(uiStyle) {
    const row = document.getElementById('setting-char-ui-style-item');
    if (!row) return;
    row.classList.remove('is-disabled');
    // 玻璃质感只在「液态玻璃」风格下出现；其它风格沿用聊天背景折叠项
    const glassItem = document.getElementById('setting-glass-mode-item');
    if (glassItem) glassItem.style.display = (uiStyle === 'liquidglass') ? '' : 'none';
}

// ===== 显示时间戳 → 时间戳位置折叠 =====
function setTimestampFoldOpen(open) {
    const body = document.getElementById('setting-timestamp-style-container');
    const row = document.getElementById('setting-show-timestamp-item');
    const arrow = document.getElementById('timestamp-fold-arrow');
    if (!body) return;
    body.style.display = open ? '' : 'none';
    if (row) row.classList.toggle('is-open', open);
    if (arrow) arrow.style.transform = open ? 'rotate(90deg)' : '';
}

function isTimestampOn() {
    const sw = document.getElementById('setting-show-timestamp');
    return !!(sw && sw.checked);
}

function toggleTimestampFold() {
    if (!isTimestampOn()) return; // 没开「显示时间戳」，点这行不展开
    const body = document.getElementById('setting-timestamp-style-container');
    if (!body) return;
    setTimestampFoldOpen(body.style.display === 'none');
}

// 开关关掉时自动收起，并把箭头压暗
function syncTimestampFold() {
    const row = document.getElementById('setting-show-timestamp-item');
    if (!row) return;
    const on = isTimestampOn();
    row.classList.toggle('is-disabled', !on);
    row.style.cursor = on ? 'pointer' : 'default';
    if (!on) setTimestampFoldOpen(false);
}

// ===== 角色表情包 / 颜文字分类：列表显示已选组数 + 独立勾选页 =====
let tempSelectedStickerGroups = null; // 打开勾选页时的临时集合，null 表示尚未初始化
let tempSelectedKaomojiGroups = null;
let sgModalMode = 'sticker';

function getAllStickerGroups() {
    const known = Array.isArray(db.stickerGroups) ? db.stickerGroups.slice() : [];
    // 分组名去重：分组下有多个表情包时，每个表情包都带着同一个分组名，不去重会把同一个分组渲染成多行
    const extra = [...new Set((db.myStickers || []).reduce((arr, s) => arr.concat(stickerGroupsOf(s)), []))]
        .filter(g => !known.includes(g));
    return known.concat(extra);
}

function getAllKaomojiGroups() {
    try {
        if (window.ChatKaomoji && typeof window.ChatKaomoji.getAllCategories === 'function') {
            return window.ChatKaomoji.getAllCategories();
        }
    } catch (e) { /* ignore */ }
    return [...new Set((db.kaomojiData || []).filter(c => c && !c.hidden).map(c => c.name).filter(Boolean))];
}

function updateStickerGroupCount(character) {
    const groups = (character && character.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
    // 加载设置时同步初始化临时集合，避免用户未打开勾选页就保存导致清空
    tempSelectedStickerGroups = new Set(groups);
     const kaoGroups = (character && character.kaomojiGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
    tempSelectedKaomojiGroups = new Set(kaoGroups);
}

function openStickerGroupModal() {
    const character = db.characters.find(c => c.id === currentChatId);
    if (!character) return;
    sgModalMode = 'sticker';
    const groups = (character.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
    tempSelectedStickerGroups = new Set(groups);
    const title = document.getElementById('sg-modal-title');
    if (title) title.textContent = '表情包分组';
    renderStickerGroupModalList();
    document.getElementById('sticker-group-modal').classList.add('visible');
}

function openKaomojiGroupModal() {
    const character = db.characters.find(c => c.id === currentChatId);
    if (!character) return;
    sgModalMode = 'kaomoji';
    const groups = (character.kaomojiGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
    tempSelectedKaomojiGroups = new Set(groups);
    const title = document.getElementById('sg-modal-title');
    if (title) title.textContent = '颜文字分类';
    renderStickerGroupModalList();
    document.getElementById('sticker-group-modal').classList.add('visible');
}

function closeStickerGroupModal() {
    document.getElementById('sticker-group-modal').classList.remove('visible');
}

function renderStickerGroupModalList() {
    const list = document.getElementById('sticker-group-modal-list');
    if (!list) return;
    const isKao = sgModalMode === 'kaomoji';
    const all = isKao ? getAllKaomojiGroups() : getAllStickerGroups();
    const picked = isKao ? tempSelectedKaomojiGroups : tempSelectedStickerGroups;
    if (!all.length) {
        list.innerHTML = isKao ? '<div class="sg-empty">暂无颜文字分类</div>' : '<div class="sg-empty">暂无表情包分组</div>';
        return;
    }
    const checkSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
    const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    list.innerHTML = all.map(g => {
        const on = picked.has(g);
        let preview = '';
        if (isKao) {
            try {
                preview = (window.ChatKaomoji && typeof window.ChatKaomoji.getCategoryPreview === 'function')
                    ? window.ChatKaomoji.getCategoryPreview(g, 3).join('  ')
                    : '';
            } catch (e) { preview = ''; }
        }
        return `<div class="sg-row${on ? ' checked' : ''}${isKao ? ' kao' : ''}" data-group="${encodeURIComponent(g)}">
            <div class="sg-name">${esc(g)}</div>
            ${isKao ? `<div class="sg-preview">${esc(preview)}</div>` : ''}
            <div class="sg-check">${checkSvg}</div>
        </div>`;
    }).join('');
    list.querySelectorAll('.sg-row').forEach(row => {
        row.addEventListener('click', () => {
            const g = decodeURIComponent(row.dataset.group);
            if (picked.has(g)) picked.delete(g);
            else picked.add(g);
            row.classList.toggle('checked', picked.has(g));
            if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light');
        });
    });
}

async function saveStickerGroupModal() {
    const character = db.characters.find(c => c.id === currentChatId);
    const isKao = sgModalMode === 'kaomoji';
    if (character) {
        if (isKao) character.kaomojiGroups = Array.from(tempSelectedKaomojiGroups || []).join(',');
        else character.stickerGroups = Array.from(tempSelectedStickerGroups || []).join(',');
        updateStickerGroupCount(character);
    }
    closeStickerGroupModal();
    showToast(isKao ? '颜文字分类已更新' : '表情包分组已更新');
    // 保存不阻塞界面：即使弹出持久化提示，勾选页也能正常关闭并刷新
    try { if (typeof saveData === 'function') await saveData(); } catch (e) { console.error('保存分组失败', e); }
}

function bindStickerGroupModal() {
    document.getElementById('edit-char-sticker-groups-btn')?.addEventListener('click', openStickerGroupModal);
    document.getElementById('edit-char-kaomoji-groups-btn')?.addEventListener('click', openKaomojiGroupModal);
    document.getElementById('sg-modal-cancel')?.addEventListener('click', closeStickerGroupModal);
    document.getElementById('sg-modal-save')?.addEventListener('click', saveStickerGroupModal);
}

function _pickRoleDefaultCotPreset(char) {
    const tpl = (typeof getActiveBasePromptVersion === 'function') ? getActiveBasePromptVersion() : 'uwu';
    const list = (db.cotPresets || []).filter(p => p && p.id);
    const prefer = tpl === 'tt' ? 'default_tt' : 'default_uwu';
    if (list.some(p => p.id === prefer)) return prefer;
    const alt = tpl === 'tt' ? 'default_uwu' : 'default_tt';
    if (list.some(p => p.id === alt)) return alt;
    const firstChat = list.find(p => String(p.id).indexOf('default_call') !== 0);
    return firstChat ? firstChat.id : (list[0] ? list[0].id : '');
}

// 角色专属思维链：关闭时只显示「关闭」且不可选；开启时才列出预设并可选择
function _paintRoleCotPresetSelect(select, enabled, wantedId, char) {
    if (!select) return '';
    select.innerHTML = '';
    if (!enabled) {
        const offOpt = document.createElement('option');
        offOpt.value = '';
        offOpt.textContent = '关闭';
        select.appendChild(offOpt);
    }
    (db.cotPresets || []).forEach(p => {
        if (!p || !p.id) return;
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name || p.id;
        select.appendChild(opt);
    });
    const manageOpt = document.createElement('option');
    manageOpt.value = '__manage__';
    manageOpt.textContent = '＋ 管理 / 新建预设…';
    select.appendChild(manageOpt);
    let chosen = '';
    if (enabled) {
        const ids = (db.cotPresets || []).map(p => p && p.id);
        chosen = (wantedId && ids.indexOf(wantedId) >= 0) ? wantedId : _pickRoleDefaultCotPreset(char);
        select.value = chosen;
        if (select.value !== chosen) chosen = select.value || '';
    } else {
        select.value = '';
    }
    select.disabled = !enabled;
    select.dataset.lastPreset = enabled ? chosen : (wantedId || '');
    const row = document.getElementById('setting-exclusive-cot-preset-row');
    if (row) row.style.opacity = enabled ? '' : '0.45';
    return chosen;
}

function _paintRoleCotStyleSelect(select, enabled, style) {
    if (!select) return;
    select.value = (style === 'thoughtline') ? 'thoughtline' : 'classic';
    select.disabled = !enabled;
    select.dataset.lastStyle = select.value;
    const row = document.getElementById('setting-exclusive-cot-style-row');
    if (row) row.style.opacity = enabled ? '' : '0.45';
}

function loadSettingsToSidebar() {
    const e = db.characters.find(e => e.id === currentChatId);
    /* 镜像输入框开关必须在最前面按当前角色回填：后面任何模块报错提前中断时，
       都不能让上一个角色的勾选状态残留在页面里，导致保存时误写到当前角色身上 */
    const mirrorTypingCheckboxEarly = document.getElementById('setting-mirror-typing-enabled');
    if (mirrorTypingCheckboxEarly) {
        mirrorTypingCheckboxEarly.checked = !!(e && e.mirrorTypingEnabled === true);
        mirrorTypingCheckboxEarly.dataset.charId = e ? String(e.id) : '';
        mirrorTypingCheckboxEarly.dispatchEvent(new Event('change'));
    }
    try { applySketchbookTheme(e); } catch (err) { console.warn('[设置] 应用主题失败:', err); }
    const delCharBtn = document.getElementById('delete-character-btn');
    if (delCharBtn) delCharBtn.style.display = (e && currentChatType !== 'group') ? '' : 'none';
    const blockBtn = document.getElementById('block-char-btn');
    if (blockBtn) {
        blockBtn.style.display = (e && currentChatType === 'private') ? '' : 'none';
        blockBtn.textContent = (e && e.blockedByMe) ? '解除拉黑' : '拉黑好友';
    }
    if (e) {
        // 先把角色/用户人设等核心文本字段填上：后面世界书等懒加载模块就算出错，
        // 也不能中断在这里导致人设输入框空着（返回再进几次才恢复/一直空白的根因）
        const _setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v == null ? '' : v); };
        _setVal('setting-char-realname', e.realName || '');
        _setVal('setting-char-remark', e.remarkName || '');
        _setVal('setting-char-persona', e.persona || '');
        _setVal('setting-my-name', e.myName || '');
        _setVal('setting-my-remark-name', e.myRemarkName || '');
        _setVal('setting-my-persona', e.myPersona || '');
        _setVal('setting-max-memory', e.maxMemory != null ? e.maxMemory : 100);
        const nameDisplay = document.getElementById('setting-char-name-display');
        if (nameDisplay) nameDisplay.textContent = e.remarkName || e.name || '';
        const avPrev = document.getElementById('setting-char-avatar-preview');
        if (avPrev) {
            avPrev.src = e.avatar || '';
            try { syncProfileAvatarPreview(avPrev, e); } catch (err) { console.warn('[设置] 头像预览同步失败:', err); }
        }
        syncCharRowAvatarPreview(e.avatar || '');
        const myAvPrev = document.getElementById('setting-my-avatar-preview');
        if (myAvPrev) myAvPrev.src = e.myAvatar || '';
        try { renderBoundWorldBooks('private', e.worldBookIds || []); } catch (err) { console.warn('[设置] 关联世界书渲染失败，已跳过:', err); }
        // 表情包：列表项右侧显示已选组数（勾选在独立页面完成）
        try { updateStickerGroupCount(e); } catch (err) { console.warn('[设置] 表情包分组计数失败:', err); }
                try { syncChatAvatarSizeUI(e); } catch (err) { console.warn('[设置] 头像大小同步失败:', err); }
        const uiStyleSelect = document.getElementById('setting-char-ui-style');
        if (uiStyleSelect) uiStyleSelect.value = effectiveCharUiStyle(e);
        
        document.getElementById('setting-reply-count-enabled').checked = e.replyCountEnabled || false;
        const replyCountContainer = document.getElementById('setting-reply-count-container');
        if (replyCountContainer) {
            replyCountContainer.style.display = e.replyCountEnabled ? 'flex' : 'none';
        }
        document.getElementById('setting-reply-count-min').value = e.replyCountMin || 3;
        document.getElementById('setting-reply-count-max').value = e.replyCountMax || 8;

        // 专属模型
        const exclusiveApiSwitch = document.getElementById('setting-exclusive-api-enabled');
        const exclusiveApiContainer = document.getElementById('setting-exclusive-api-container');
        const exclusiveApiPresetSelect = document.getElementById('setting-exclusive-api-preset-select');
        
        if (exclusiveApiSwitch && exclusiveApiContainer && exclusiveApiPresetSelect) {
            exclusiveApiSwitch.checked = e.exclusiveApiEnabled || false;
            exclusiveApiContainer.style.display = e.exclusiveApiEnabled ? 'flex' : 'none';
            
            // 填充预设列表
            exclusiveApiPresetSelect.innerHTML = '<option value="">请选择预设</option>';
            const presets = db.apiPresets || [];
            presets.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p.name;
                opt.textContent = p.name;
                exclusiveApiPresetSelect.appendChild(opt);
            });
            
            exclusiveApiPresetSelect.value = e.exclusiveApiPreset || '';
            setExclusiveModelRowVisible('private', Boolean(e.exclusiveApiEnabled));
            renderExclusiveModelSelect('private', e.exclusiveModel || '');
        }

        // 专属温度开关状态
        window.ClawdTemp?.paintStatus();

        // 专属聊天预设
        const exclusiveChatPresetSelect = document.getElementById('setting-exclusive-chat-preset');
        if (exclusiveChatPresetSelect) {
            exclusiveChatPresetSelect.innerHTML = '<option value="">跟随全局</option>';
            (db.chatPresets || []).forEach(p => {
                // 只列线上私聊那一套（其他场景的预设绑到角色身上没有意义）
                if ((p.scope || 'online_solo') !== 'online_solo') return;
                if (p.basePromptVersion) return;
                const opt = document.createElement('option');
                opt.value = p.id;
                opt.textContent = p.name;
                exclusiveChatPresetSelect.appendChild(opt);
            });
            exclusiveChatPresetSelect.value = (e.exclusiveChatPresetByScope && e.exclusiveChatPresetByScope.online_solo) || e.exclusiveChatPreset || '';
        }

        // 专属思维链：默认关闭、不跟随全局；预设折叠在「思维链」里，开启后才能选
        const exclusiveCotDetails = document.getElementById('setting-exclusive-cot');
        const exclusiveCotSwitch = document.getElementById('setting-exclusive-cot-enabled');
        const exclusiveCotPresetSelect = document.getElementById('setting-exclusive-cot-preset');
        const exclusiveCotStyleSelect = document.getElementById('setting-exclusive-cot-style');
        const cotOn = e.thinkingPanelMode === 'on';
        if (exclusiveCotSwitch) exclusiveCotSwitch.checked = cotOn;
        if (exclusiveCotDetails) exclusiveCotDetails.open = cotOn;
        if (exclusiveCotPresetSelect) {
            _paintRoleCotPresetSelect(exclusiveCotPresetSelect, cotOn, e.exclusiveCotPreset || '', e);
        }
        _paintRoleCotStyleSelect(exclusiveCotStyleSelect, cotOn, e.cotStyle || 'classic');

        // 专属提示音
        const charSoundEnabled = document.getElementById('setting-char-sound-enabled');
        const charSoundContainer = document.getElementById('char-sound-settings-container');
        if (charSoundEnabled && charSoundContainer) {
            charSoundEnabled.checked = e.charSoundEnabled || false;
            charSoundContainer.style.display = e.charSoundEnabled ? 'block' : 'none';
            const charSendSel = document.getElementById('char-send-sound-select');
            const charRecvSel = document.getElementById('char-receive-sound-select');
            if (charSendSel) { charSendSel._currentUrl = e.charSendSound || ''; charSendSel.innerHTML = charSoundOptionsHTML(charSendSel._currentUrl); }
            if (charRecvSel) { charRecvSel._currentUrl = e.charReceiveSound || ''; charRecvSel.innerHTML = charSoundOptionsHTML(charRecvSel._currentUrl); }
            document.getElementById('char-multi-msg-sound-switch').checked = e.charMultiMsgSound || false;
        }

        // 消息免打扰（后台通知）
        const charMutedEl = document.getElementById('setting-char-muted');
        if (charMutedEl) charMutedEl.checked = e.muted || false;

        // 通话自动播放语音
        const charCallVoiceEl = document.getElementById('setting-char-call-voice');
        if (charCallVoiceEl) charCallVoiceEl.checked = e.charCallVoice || false;

        // 通话环境音识别
        const charCallSoundWatchEl = document.getElementById('setting-char-call-sound-watch');
        if (charCallSoundWatchEl) charCallSoundWatchEl.checked = e.charCallSoundWatch || false;

        // 通话形象（LivLiv 2.5D）
        const livlivSel = document.getElementById('setting-char-livliv-select');
        if (livlivSel) {
            const chars = (window.LivlivCall && window.LivlivCall.CHARACTERS) || [];
            const cur = e.livlivCharacter || '';
            livlivSel.innerHTML = '<option value="">默认 (Sena)</option>' + chars.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
            livlivSel.value = cur;
        }

        // 手机样式（聊天页右上角偷看入口图标）
        const phoneStyleSel = document.getElementById('setting-char-phone-style');
        if (phoneStyleSel) phoneStyleSel.value = e.phoneStyle || 'emu';

        // 红包样式（专属：好友=对方角色发来的 / 用户=自己发出的）
        const hbFriendSel = document.getElementById('setting-hb-style-friend');
        if (hbFriendSel) hbFriendSel.value = e.hbStyleFriend || 'classic';
        const hbUserSel = document.getElementById('setting-hb-style-user');
        if (hbUserSel) hbUserSel.value = e.hbStyleUser || 'classic';

        // 气泡进场动画 + 上翻历史时的下方未读
        const arrivalSel = document.getElementById('setting-bubble-arrival-mode');
        if (arrivalSel) arrivalSel.value = e.bubbleArrivalMode || 'classic';
        const unseenSwitch = document.getElementById('setting-unseen-below-enabled');
        if (unseenSwitch) unseenSwitch.checked = !!e.unseenBelowEnabled;

        // 查手机图标显隐
        const peekBtnEnabledEl = document.getElementById('setting-char-peek-btn-enabled');
        if (peekBtnEnabledEl) {
            peekBtnEnabledEl.checked = !e.peekBtnHidden;
            peekBtnEnabledEl.onchange = async () => {
                const ch = (typeof db !== 'undefined' && db.characters || []).find(c => c.id === currentChatId);
                if (!ch) return;
                ch.peekBtnHidden = !peekBtnEnabledEl.checked;
                // 先立即刷新聊天页图标：saveData 有 700ms 防抖 + 全库写入，等它落到界面会明显慢半拍
                if (currentChatType === 'private' && typeof renderPeekPhoneIcon === 'function') {
                    renderPeekPhoneIcon(ch);
                }
                // 自定义 CSS 接管了查手机位置：内置手机图标始终隐藏，位置显示的是自定义样式
                if (typeof chatCustomCssCoversPeek === 'function' && chatCustomCssCoversPeek(ch)) {
                    showToast('该位置由自定义CSS接管，内置图标已隐藏');
                } else {
                    showToast(peekBtnEnabledEl.checked ? '已显示查手机图标' : '已隐藏查手机图标');
                }
                try { await saveData(); } catch (err) { console.error('[查手机开关] 保存失败', err); }
            };
        }

        // 功能面板文字颜色
        const funcLabelGroup = document.getElementById('setting-func-label-group');
        if (funcLabelGroup) {
            const isAMode = (window.AMode && typeof window.AMode.isEnabled === 'function') ? window.AMode.isEnabled() : (db && db.uiMode === 'a');
            funcLabelGroup.style.display = isAMode ? '' : 'none';
        }
        const funcLabelColorEl = document.getElementById('setting-char-func-label-color');
        if (funcLabelColorEl) {
            const savedColor = e.featureLabelColor || '';
            funcLabelColorEl.value = savedColor || '#666666';
            funcLabelColorEl.dataset.isDefault = savedColor ? '0' : '1';
            funcLabelColorEl.oninput = () => { funcLabelColorEl.dataset.isDefault = '0'; };
            const funcLabelResetBtn = document.getElementById('setting-char-func-label-reset');
            if (funcLabelResetBtn) {
                funcLabelResetBtn.onclick = () => {
                    funcLabelColorEl.value = '#666666';
                    funcLabelColorEl.dataset.isDefault = '1';
                };
            }
        }

        // 状态栏圆点颜色（聊天顶栏状态文字左边的小点）
        const statusDotColorEl = document.getElementById('setting-char-status-dot-color');
        if (statusDotColorEl) {
            const savedDotColor = e.statusDotColor || '';
            statusDotColorEl.value = savedDotColor || '#4CAF50';
            statusDotColorEl.dataset.isDefault = savedDotColor ? '0' : '1';
            statusDotColorEl.oninput = () => { statusDotColorEl.dataset.isDefault = '0'; };
            const statusDotResetBtn = document.getElementById('setting-char-status-dot-reset');
            if (statusDotResetBtn) {
                statusDotResetBtn.onclick = () => {
                    statusDotColorEl.value = '#4CAF50';
                    statusDotColorEl.dataset.isDefault = '1';
                };
            }
        }

        document.getElementById('setting-bilingual-mode').checked = e.bilingualModeEnabled || false;
        document.getElementById('setting-bilingual-style').value = e.bilingualBubbleStyle || 'under';
        
        document.getElementById('setting-avatar-mode').value = e.avatarMode || 'full';
        // 头像形状统一走「头像框设置弹窗」的圆形/方形按钮，侧栏不再放独立滑杆
        if (e.avatarRadius !== undefined) document.documentElement.style.setProperty('--chat-avatar-radius', e.avatarRadius + '%');

        document.getElementById('setting-title-layout').value = e.titleLayout || 'left';
        document.getElementById('setting-show-timestamp').checked = e.showTimestamp || false;
        document.getElementById('setting-timestamp-style').value = e.timestampStyle || 'bubble';
        // 每次进设置页，时间戳位置都先收起；只有开着时间戳时点那一行才展开
        setTimestampFoldOpen(false);
        syncTimestampFold();
        document.getElementById('setting-show-status').checked = e.showStatus !== false;
        document.getElementById('setting-show-status-update-msg').checked = e.showStatusUpdateMsg || false;

        const sp = e.statusPanel || {};
        const statusCheckbox = document.getElementById('setting-status-panel-enabled');
        statusCheckbox.checked = sp.enabled || false;
        document.getElementById('setting-status-prompt-suffix').value = sp.promptSuffix || '';
        document.getElementById('setting-status-regex').value = sp.regexPattern || '';
        document.getElementById('setting-status-replace').value = sp.replacePattern || '';
        document.getElementById('setting-status-history-limit').value = sp.historyLimit !== undefined ? sp.historyLimit : 3;
        const statusRandomCheckbox = document.getElementById('setting-status-random-enabled');
        if (statusRandomCheckbox) statusRandomCheckbox.checked = sp.randomEnabled === true;
        
        statusCheckbox.dispatchEvent(new Event('change'));

        const shopCheckbox = document.getElementById('setting-shop-interaction-enabled');
        shopCheckbox.checked = e.shopInteractionEnabled !== false;
        shopCheckbox.dispatchEvent(new Event('change'));

        const momentsCheckbox = document.getElementById('setting-moments-enabled');
        momentsCheckbox.checked = e.momentsEnabled !== false;
        momentsCheckbox.dispatchEvent(new Event('change'));

        const communityCanPostCheckbox = document.getElementById('setting-community-can-post');
        if (communityCanPostCheckbox) {
            communityCanPostCheckbox.checked = ((e.communitySettings || {}).enabled !== false);
            communityCanPostCheckbox.dispatchEvent(new Event('change'));
        }

        const stardustCheckbox = document.getElementById('setting-stardust-enabled');
        if (stardustCheckbox) stardustCheckbox.checked = e.stardustEnabled !== false;
        const emotextCheckbox = document.getElementById('setting-emotext-enabled');
        if (emotextCheckbox) emotextCheckbox.checked = e.emotextEnabled !== false;
        // 不明液体：开关 + 提示词回填（随保存按钮写回）
        const liquidCheckbox = document.getElementById('setting-liquid-enabled');
        if (liquidCheckbox) liquidCheckbox.checked = e.liquidBarEnabled === true;
        const liquidPromptInput = document.getElementById('setting-liquid-prompt');
        if (liquidPromptInput) liquidPromptInput.value = e.liquidPrompt || '';
        if (window.MieEmoText && typeof window.MieEmoText.renderSettings === 'function') {
            window.__emotextChatForRender = e;
            try { window.MieEmoText.renderSettings(e); } catch (err) { console.warn('[设置] 表情文字规则回填失败:', err); }
        }
        const snapCheckbox = document.getElementById('setting-snap-enabled');
        if (snapCheckbox) snapCheckbox.checked = e.snapEnabled !== false;

        const stickerReactionCheckbox = document.getElementById('setting-sticker-reaction-enabled');
        if (stickerReactionCheckbox) stickerReactionCheckbox.checked = e.stickerReactionEnabled !== false;

        // 关键词特效：总开关 / 14 种单独开关 / 角色感知 回填
        if (window.ChatFx && typeof window.ChatFx.renderSettings === 'function') window.ChatFx.renderSettings(e);

        // 表情编辑器：角色（按角色限制 TA 贴的）+ 用户的表情（我长按气泡时能贴的那些）
        // 两块都带含义（给 AI 判断用），页面上不显示描述词，进管理态长按 emoji 才能改
        renderStickerEmojiEditor(document.getElementById('sticker-ai-emoji-list'), Array.isArray(e.stickerEmojis) ? e.stickerEmojis : [], {
            title: '角色表情',
            withMeaning: true,
            hideMeaning: true,
            onChange: (list) => { e.stickerEmojis = list; if (typeof saveData === 'function') saveData(); }
        });
        const pickerDefaults = (e.reactionPickerSet) ? []
            : ((typeof db !== 'undefined' && Array.isArray(db.reactionPickerEmojis) && db.reactionPickerEmojis.length)
                ? db.reactionPickerEmojis
                : (typeof CS_REACTION_EMOJIS !== 'undefined' ? CS_REACTION_EMOJIS.slice() : []));
        renderStickerEmojiEditor(document.getElementById('sticker-picker-emoji-list'), Array.isArray(e.reactionPickerEmojis) ? e.reactionPickerEmojis : [], {
            title: '用户的表情',
            withMeaning: true,
            hideMeaning: true,
            defaults: pickerDefaults,
            onChange: (list) => { e.reactionPickerEmojis = list; e.reactionPickerSet = true; if (typeof saveData === 'function') saveData(); }
        });

        /* 贴表情折叠：点「贴表情」那一行展开/收起下面的编辑器（点开关本体仍只切开关） */
        const stickerRow = document.getElementById('setting-sticker-row');
        const stickerFold = document.getElementById('sticker-fold');
        if (stickerRow && stickerFold && !stickerRow.dataset.foldWired) {
            stickerRow.dataset.foldWired = '1';
            stickerRow.addEventListener('click', (ev) => {
                if (ev.target.closest('.kkt-switch')) return;
                stickerFold.classList.toggle('open');
            });
        }

        const callCheckbox = document.getElementById('setting-video-call-enabled');
        callCheckbox.checked = e.videoCallEnabled || false;
        callCheckbox.dispatchEvent(new Event('change'));

        const ar = e.autoReply || {};
        const autoReplyCheckbox = document.getElementById('setting-auto-reply-enabled');
        autoReplyCheckbox.checked = ar.enabled || false;
        document.getElementById('setting-auto-reply-interval').value = ar.interval || 60;
        autoReplyCheckbox.dispatchEvent(new Event('change'));
        // 记住原始状态，保存时用来判断「这次是不是刚关掉」
        window.__autoReplyWasOn = !!ar.enabled;

        const allowBlockCb = document.getElementById('setting-allow-block-me');
        if (allowBlockCb) {
            allowBlockCb.checked = e.allowBlockMe !== false;
            allowBlockCb.dispatchEvent(new Event('change'));
        }

        /* 小号识破入口已移到底部功能栏（见 chat_room_html.js 的 alt-expose-btn） */

        /* 和角色开的小号聊天：TA 就是角色本人，人设 / 真名 / 世界书 / 我这边的一整套都不该在这里改 */
        /* 把「小号精简布局」对设置页 DOM 的改动全部还原：
           拆掉包着 kkt-item 的 details.cs-fold（把行放回原位置）、删掉各 Tab 的 .cs-alt-sec 小标题。
           设置页是所有角色共用的一份静态 DOM，不还原的话，小号聊过再进普通角色（或反过来）
           会留下折叠壳和小标题，样式整页错乱 */
        const restoreAltSimpleLayoutDom = () => {
            const scr = document.getElementById('chat-settings-screen');
            if (!scr) return;
            scr.querySelectorAll('details.cs-fold').forEach(d => {
                const parent = d.parentNode;
                if (!parent) return;
                Array.from(d.children).forEach(ch => {
                    if (ch.classList && ch.classList.contains('kkt-item')) parent.insertBefore(ch, d);
                });
                d.remove();
            });
            scr.querySelectorAll('.cs-alt-sec').forEach(el => el.remove());
        };
        const setupAltSimpleLayout = (on) => {
            const scr = document.getElementById('chat-settings-screen');
            if (!scr) return;
            // 先还原成干净结构，再按这次是不是小号重新铺；重复调用也不会叠壳
            restoreAltSimpleLayoutDom();
            // 只在类名真的变化时才写 class：无变化重写属性也会产生 mutation record，
            // 会触发外层监听器反复重排/预热设置页
            const wantAlt = !!on;
            if (scr.classList.contains('cs-alt-mode') !== wantAlt) scr.classList.toggle('cs-alt-mode', wantAlt);
            if (!on) return;
            /* 去掉四个 tab，整页改成设置 App 式的一列分组列表 */
            [['setting-tab-basic', '角色'], ['setting-tab-func', '聊天'],
             ['setting-tab-style', '外观'], ['setting-tab-exclusive', '高级']]
                .forEach(([boxId, secName]) => {
                    const box = document.getElementById(boxId);
                    if (!box) return;
                    let title = null;
                    for (const ch of box.children) {
                        if (ch.classList && ch.classList.contains('cs-alt-sec')) { title = ch; break; }
                    }
                    if (!title) {
                        title = document.createElement('div');
                        title.className = 'cs-alt-sec';
                        box.insertBefore(title, box.firstElementChild);
                    }
                    title.textContent = secName;
                });
            const tab = document.getElementById('setting-tab-func');
            if (!tab) return;
            tab.querySelectorAll('.kkt-group .kkt-item').forEach(item => {
                if (item.closest('details.cs-fold')) return;
                if (item.id === 'setting-reply-count-container') return;
                /* 状态栏预设整组自带展开/收起（点标题行展开下面的预设/随机/轮数），
                   行本身和展开区里的行都保持原样，不再套一层折叠壳 */
                if (item.id === 'status-preset-toggle-row' || item.closest('#status-preset-body')) return;
                if (item.style.display === 'none') return;
                const label = item.querySelector('.kkt-item-label');
                const title = label ? label.textContent.trim() : '';
                if (!title) return;
                /* 带开关的项保持一行直接可点，只有要输入 / 选择的值才折叠 */
                if (item.querySelector('input[type="checkbox"]')) return;
                const field = item.querySelector('input[type="number"], select');
                let valText = '';
                if (field) {
                    valText = field.tagName === 'SELECT'
                        ? ((field.selectedOptions && field.selectedOptions[0]) ? field.selectedOptions[0].textContent : '')
                        : (field.value || '');
                }
                const d = document.createElement('details');
                d.className = 'cs-fold';
                const sum = document.createElement('summary');
                sum.innerHTML = '<span>' + title + '</span><span class="cs-fold-val">' + (valText ? '<i>' + valText + '</i>' : '') + '<span class="cs-fold-caret">›</span></span>';
                item.parentNode.insertBefore(d, item);
                d.appendChild(sum);
                d.appendChild(item);
            });
        };

        const applyAltChatMode = () => {
            const curId = (typeof currentChatId !== 'undefined') ? currentChatId : '';
            const c = (typeof db !== 'undefined' && db.characters)
                ? (db.characters.find(x => x && x.id === curId) || null)
                : null;
            const on = !!(c && c.altSide === 'theirs');
            const altToggle = (el) => {
                if (!el) return;
                if (on) { el.style.display = 'none'; el.dataset.altHidden = '1'; }
                else if (el.dataset.altHidden === '1') { el.style.display = ''; delete el.dataset.altHidden; }
            };
            setupAltSimpleLayout(on);
            ['cs-row-realname', 'cs-row-charpersona', 'cs-group-worldbook', 'cs-group-mine', 'island-settings-group']
                .forEach(id => altToggle(document.getElementById(id)));
            ['allow-block-me', 'moments', 'community', 'shop', 'call', 'gallery', 'auto-image-gen']
                .forEach(k => altToggle(document.querySelector('#chat-settings-screen [data-feature="' + k + '"]')));
            const blockBtn = document.getElementById('block-char-btn');
            if (blockBtn) {
                if (on) { blockBtn.style.setProperty('display', 'none', 'important'); blockBtn.dataset.altHidden = '1'; }
                else if (blockBtn.dataset.altHidden === '1') { blockBtn.style.setProperty('display', 'none'); delete blockBtn.dataset.altHidden; }
            }
        };
        applyAltChatMode();
        setTimeout(() => applyAltChatMode(), 260);

        const autoAirdropCheckbox = document.getElementById('setting-auto-airdrop-enabled');
        if (autoAirdropCheckbox) {
            autoAirdropCheckbox.checked = e.autoAirDropEnabled || false;
            autoAirdropCheckbox.dispatchEvent(new Event('change'));
        }

        const autoImageGenCheckbox = document.getElementById('setting-auto-image-gen-enabled');
        if (autoImageGenCheckbox) {
            autoImageGenCheckbox.checked = e.autoImageGen || false;
            autoImageGenCheckbox.dispatchEvent(new Event('change'));
        }

        // 灵动岛开关（全局设置，即时生效，不走保存按钮）
        const islandCb = document.getElementById('setting-island-enabled');
        if (islandCb) islandCb.checked = !!(window.AIsland && window.AIsland.isOn());
        if (window.AIsland && typeof window.AIsland.syncCfgUI === 'function') window.AIsland.syncCfgUI();

        const galleryCheckbox = document.getElementById('setting-use-real-gallery');
        galleryCheckbox.checked = e.useRealGallery || false;
        galleryCheckbox.dispatchEvent(new Event('change'));

        const useCustomCssCheckbox = document.getElementById('setting-use-custom-css'),
            customCssTextarea = document.getElementById('setting-custom-bubble-css'),
            privatePreviewBox = document.getElementById('private-bubble-css-preview');
        useCustomCssCheckbox.checked = e.useCustomBubbleCss || false;
        customCssTextarea.value = e.customBubbleCss || '';
        customCssTextarea.disabled = !useCustomCssCheckbox.checked;
        // 气泡字体：选项来自美化 APP 字体库（db.fontPresets）
        const bubbleFontSel = document.getElementById('setting-bubble-font');
        if (bubbleFontSel) {
            const presets = db.fontPresets || [];
            bubbleFontSel.innerHTML = '<option value="">默认字体</option>' + presets.map(p =>
                `<option value="${p.name.replace(/"/g, '&quot;')}">${p.name}</option>`).join('');
            bubbleFontSel.value = presets.some(p => p.name === e.bubbleFont) ? e.bubbleFont : '';
            if (e.bubbleFont) {
                // 选中了字体库里的字体：按需加载并预览（本地上传字体不再启动时全量加载）
                const fam = (typeof getPresetFontFamily === 'function') ? getPresetFontFamily(e.bubbleFont) : '';
                try { bubbleFontSel.style.fontFamily = fam || ''; } catch (err) { /* 忽略 */ }
            } else { bubbleFontSel.style.fontFamily = ''; }
        }
        const theme = colorThemes[e.theme || 'white_pink'];
        // 回显「自动切换日夜主题」开关与固定日/夜（默认自动、日间）
        if (typeof syncBubbleDnUI === 'function') syncBubbleDnUI('private', e.bubbleDayNightAuto !== false, e.bubbleDayNightFixed || 'day', false);
        updateBubbleCssPreview(privatePreviewBox, e.customBubbleCss, !e.useCustomBubbleCss, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('private') : null));
        populateBubblePresetSelect('bubble-preset-select');
        if (typeof setupABubbleStyleUI === 'function') setupABubbleStyleUI('private');
        if (typeof setupBubbleLibraryUI === 'function') setupBubbleLibraryUI('private');
        if (typeof applyStyleTabModeScope === 'function') applyStyleTabModeScope();
        populateMyPersonaSelect();
        if (typeof populateStatusBarPresetSelect === 'function') {
            populateStatusBarPresetSelect((e.statusPanel && e.statusPanel.presetId) || '');
        }
        // 专属温度滑块（等页面显示后挂载，隐藏状态量不到尺寸）
        if (window.ClawdTemp) setTimeout(() => window.ClawdTemp.mount(), 80);
    }
}

// 随机状态栏：每轮随机挑中预设后，同步刷新角色设置页的「选择预设」下拉框，让用户看到本轮随机到的是哪条预设
window.syncStatusPresetSelectUI = function(char) {
    if (!char || typeof currentChatId === 'undefined' || char.id !== currentChatId) return;
    const screen = document.getElementById('chat-settings-screen');
    if (!screen || !screen.classList.contains('active')) return;
    const sel = document.getElementById('setting-status-preset-select');
    if (!sel) return;
    const sp = char.statusPanel || {};
    const id = sp.presetId || sp.activePresetId || '';
    if (id && sel.querySelector(`option[value="${id}"]`)) {
        sel.value = id;
    }
};

// 初始化文本框搜索替换工具栏
function initTextareaSearchReplace(toolbarId, textareaId) {
    const toolbar = document.getElementById(toolbarId);
    const textarea = document.getElementById(textareaId);
    if (!toolbar || !textarea) return;

    const toggleBtn = toolbar.querySelector('.toolbar-toggle-btn');
    const mainBox = toolbar.querySelector('.toolbar-main-box');
    const searchInput = toolbar.querySelector('.toolbar-search-input');
    const matchCountSpan = toolbar.querySelector('.toolbar-match-count');
    const prevBtn = toolbar.querySelector('.toolbar-prev-btn');
    const nextBtn = toolbar.querySelector('.toolbar-next-btn');
    const expandReplaceBtn = toolbar.querySelector('.toolbar-expand-replace-btn');
    const replaceRow = toolbar.querySelector('.toolbar-replace-row');
    const replaceInput = toolbar.querySelector('.toolbar-replace-input');
    const replaceBtn = toolbar.querySelector('.toolbar-replace-btn');
    const replaceAllBtn = toolbar.querySelector('.toolbar-replace-all-btn');

    let matches = [];
    let currentMatchIndex = -1;

    // 1. 折叠/展开逻辑
    toggleBtn.addEventListener('click', () => {
        const isHidden = mainBox.style.display === 'none';
        mainBox.style.display = isHidden ? 'flex' : 'none';
        if (isHidden) {
            searchInput.focus();
            performSearch();
        }
    });

    expandReplaceBtn.addEventListener('click', () => {
        const isHidden = replaceRow.style.display === 'none';
        replaceRow.style.display = isHidden ? 'flex' : 'none';
        expandReplaceBtn.classList.toggle('open', isHidden);
        if (isHidden) replaceInput.focus();
    });

    // 2. 搜索逻辑
    function performSearch() {
        const query = searchInput.value;
        const content = textarea.value;
        matches = [];
        currentMatchIndex = -1;

        if (query) {
            let pos = content.indexOf(query);
            while (pos !== -1) {
                matches.push(pos);
                pos = content.indexOf(query, pos + 1);
            }
        }

        updateUI();
    }

    function updateUI() {
        if (matches.length > 0) {
            if (currentMatchIndex === -1) currentMatchIndex = 0;
            matchCountSpan.textContent = `${currentMatchIndex + 1}/${matches.length}`;
        } else {
            matchCountSpan.textContent = `0/0`;
        }
    }

    function scrollToMatch() {
        if (currentMatchIndex >= 0 && currentMatchIndex < matches.length) {
            const start = matches[currentMatchIndex];
            const end = start + searchInput.value.length;
            textarea.focus();
            textarea.setSelectionRange(start, end);
            
            // 简单的滚动定位：计算大概位置
            const lineHeight = 20; // 估算行高
            const textBefore = textarea.value.substring(0, start);
            const linesBefore = textBefore.split('\n').length;
            textarea.scrollTop = (linesBefore - 2) * lineHeight;
            
            updateUI();
        }
    }

    searchInput.addEventListener('input', performSearch);

    prevBtn.addEventListener('click', () => {
        if (matches.length === 0) return;
        currentMatchIndex = (currentMatchIndex - 1 + matches.length) % matches.length;
        scrollToMatch();
    });

    nextBtn.addEventListener('click', () => {
        if (matches.length === 0) return;
        currentMatchIndex = (currentMatchIndex + 1) % matches.length;
        scrollToMatch();
    });

    // 3. 替换逻辑
    replaceBtn.addEventListener('click', () => {
        if (currentMatchIndex === -1 || matches.length === 0) return;
        
        const query = searchInput.value;
        const replacement = replaceInput.value;
        const start = matches[currentMatchIndex];
        const end = start + query.length;
        
        const content = textarea.value;
        textarea.value = content.substring(0, start) + replacement + content.substring(end);
        
        // 触发 input 事件以更新预览
        textarea.dispatchEvent(new Event('input'));
        
        performSearch(); // 重新搜索
        if (matches.length > 0) {
            currentMatchIndex = Math.min(currentMatchIndex, matches.length - 1);
            scrollToMatch();
        }
        triggerHapticFeedback('light');
    });

    replaceAllBtn.addEventListener('click', () => {
        const query = searchInput.value;
        if (!query) return;
        
        const replacement = replaceInput.value;
        const content = textarea.value;
        const newContent = content.split(query).join(replacement);
        
        if (content === newContent) {
            showToast('未找到匹配内容');
            return;
        }
        
        textarea.value = newContent;
        textarea.dispatchEvent(new Event('input'));
        performSearch();
        showToast('全部替换完成');
        triggerHapticFeedback('medium');
    });

    // 监听文本框手动修改
    textarea.addEventListener('input', () => {
        if (mainBox.style.display !== 'none') {
            performSearch();
        }
    });
}

function _chatSettingsSaveSnapshot(c) {
    // 只取轻量字段做「保存前后是否有变化」判断，history 很大不参与；嵌套设置深比较
    const o = {};
    for (const k of Object.keys(c)) {
        if (k === 'history') continue;
        const v = c[k];
        if (v && typeof v === 'object') {
            if (k === 'statusPanel' || k === 'autoReply' || k === 'communitySettings' || k === 'emotextRules') {
                try { o[k] = JSON.stringify(v); } catch (_) { o[k] = v; }
            } else {
                o[k] = v;
            }
        } else if (typeof v !== 'function') {
            o[k] = v;
        }
    }
    return o;
}

function _chatSettingsSaveDiff(a, b) {
    if (!a || !b) return true;
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return true;
    for (const k of ka) {
        if (a[k] !== b[k]) return true;
    }
    return false;
}

async function saveSettingsFromSidebar() {
    console.log('[保存设置] 开始保存, currentChatId:', currentChatId);
    const e = db.characters.find(e => e.id === currentChatId);
    if (!e) {
        console.error('[保存设置] 未找到角色, currentChatId:', currentChatId);
        showToast('错误：未找到角色数据');
        return;
    }
    console.log('[保存设置] 找到角色:', e.remarkName || e.realName);
    if (e) {
        const _deferVisual = [];
        const _beforeSnap = _chatSettingsSaveSnapshot(e);
        const _savedChatId = currentChatId;
        // 只在预览图真的带有有效地址时才写回头像；预览图未加载/被隐藏时 attribute 为空，
        // 不能把原来的头像覆盖成空或页面地址（否则后面切 KKT/气泡合并重绘就看不到头像了）
        const _avPrevEl = document.getElementById('setting-char-avatar-preview');
        const _avPrevSrc = _avPrevEl ? String(_avPrevEl.getAttribute('src') || '').trim() : '';
        if (_avPrevSrc && !/^(about:|chrome-error:)/i.test(_avPrevSrc)) e.avatar = _avPrevSrc;
        /* 本尊换头像：用这个小号去找 TA 的聊天窗口一起换成新头像 */
        try { window.MieAlts && typeof window.MieAlts.repairMineAltAvatars === 'function' && window.MieAlts.repairMineAltAvatars(); } catch (_) { }
        
        const oldRealName = e.realName;
        const newRealName = document.getElementById('setting-char-realname').value.trim();
        
        if (oldRealName && newRealName && oldRealName !== newRealName) {
            // 清洗历史记录中的旧真名
            const nameRegex = new RegExp(oldRealName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
            if (e.history && e.history.length > 0) {
                e.history.forEach(msg => {
                    if (msg.content) {
                        msg.content = msg.content.replace(nameRegex, newRealName);
                    }
                });
            }
            e.realName = newRealName;
            showToast(`真名已从“${oldRealName}”修改为“${newRealName}”，历史记录已同步清洗`);
        } else if (newRealName) {
            e.realName = newRealName;
        }

        e.remarkName = document.getElementById('setting-char-remark').value;
        e.persona = document.getElementById('setting-char-persona').value;
        
        e.stickerGroups = tempSelectedStickerGroups ? Array.from(tempSelectedStickerGroups).join(',') : (e.stickerGroups || '');

        e.myAvatar = document.getElementById('setting-my-avatar-preview').src;
        e.myName = document.getElementById('setting-my-name').value;
        e.myRemarkName = document.getElementById('setting-my-remark-name').value.trim();
        e.myPersona = document.getElementById('setting-my-persona').value;
        e.theme = 'white_pink'; // 主题颜色功能已下线，固定白粉
        delete e.chatBgBlur;
        const avatarSizeEl = document.getElementById('setting-avatar-size');
        e.avatarSize = applyChatAvatarSize(avatarSizeEl ? avatarSizeEl.value : e.avatarSize);
        const uiStyleSelectSave = document.getElementById('setting-char-ui-style');
        if (uiStyleSelectSave) e.uiStyle = uiStyleSelectSave.value;
        e.maxMemory = document.getElementById('setting-max-memory').value;
        e.replyCountEnabled = document.getElementById('setting-reply-count-enabled').checked;
        let rcMin = parseInt(document.getElementById('setting-reply-count-min').value, 10) || 3;
        let rcMax = parseInt(document.getElementById('setting-reply-count-max').value, 10) || 8;
        if (rcMin < 1) rcMin = 1;
        if (rcMax < rcMin) rcMax = rcMin;   // 上限不能小于下限
        e.replyCountMin = rcMin;
        e.replyCountMax = rcMax;
        
        const exclusiveApiSwitch = document.getElementById('setting-exclusive-api-enabled');
        if (exclusiveApiSwitch) {
            e.exclusiveApiEnabled = exclusiveApiSwitch.checked;
            e.exclusiveApiPreset = document.getElementById('setting-exclusive-api-preset-select').value;
            const exclusiveModelSelect = document.getElementById('setting-exclusive-api-model');
            e.exclusiveModel = exclusiveModelSelect ? exclusiveModelSelect.value : '';
        }

        const exclusiveChatPresetSelect = document.getElementById('setting-exclusive-chat-preset');
        if (exclusiveChatPresetSelect) {
            if (typeof setExclusiveChatPreset === 'function') setExclusiveChatPreset(e, 'online_solo', exclusiveChatPresetSelect.value);
            else e.exclusiveChatPreset = exclusiveChatPresetSelect.value;
        }

        const exclusiveCotSwitchSave = document.getElementById('setting-exclusive-cot-enabled');
        const exclusiveCotPresetSelect = document.getElementById('setting-exclusive-cot-preset');
        const exclusiveCotStyleSelectSave = document.getElementById('setting-exclusive-cot-style');
        const roleCotOnSave = !!(exclusiveCotSwitchSave && exclusiveCotSwitchSave.checked);
        e.thinkingPanelMode = roleCotOnSave ? 'on' : 'off';
        if (exclusiveCotStyleSelectSave) {
            // 关闭思维链时保留上次选的样式值（下次再打开仍记得），只亮不亮由上面控制
            e.cotStyle = exclusiveCotStyleSelectSave.value === 'thoughtline' ? 'thoughtline' : 'classic';
            if (roleCotOnSave) {
                // 样式改了要让聊天流按新样式重建
                try { if (typeof window.markChatDirty === 'function') window.markChatDirty(); } catch (err) { /* ignore */ }
            }
        }
        if (exclusiveCotPresetSelect) {
            if (!roleCotOnSave) {
                e.exclusiveCotPreset = '';
            } else {
                const _v = exclusiveCotPresetSelect.value;
                const _prev = exclusiveCotPresetSelect.dataset.lastPreset || e.exclusiveCotPreset || '';
                e.exclusiveCotPreset = (_v && _v !== '__manage__') ? _v : (_prev || _pickRoleDefaultCotPreset(e));
            }
        }

        // 专属温度：开关决定是否用角色自己的温度；滑块值只在开启时写入
        const charTempSwitch = document.getElementById('char-temp-enabled');
        const tempState = (window.ClawdTemp && window.ClawdTemp.getState) ? window.ClawdTemp.getState() : null;
        if (charTempSwitch) {
            e.charTempEnabled = charTempSwitch.checked;
            if (charTempSwitch.checked && tempState && Number.isFinite(Number(tempState.temp))) {
                e.charTemperature = tempState.temp;
            }
        }

        const charSoundEnabled = document.getElementById('setting-char-sound-enabled');
        if (charSoundEnabled) {
            e.charSoundEnabled = charSoundEnabled.checked;
            e.charSendSound = charSoundResolve(document.getElementById('char-send-sound-select')?.value || '');
            e.charReceiveSound = charSoundResolve(document.getElementById('char-receive-sound-select')?.value || '');
            e.charMultiMsgSound = document.getElementById('char-multi-msg-sound-switch').checked;
        }

        // 消息免打扰（后台通知）
        const charMutedSave = document.getElementById('setting-char-muted');
        if (charMutedSave) {
            e.muted = charMutedSave.checked;
        }

        const charCallVoiceSave = document.getElementById('setting-char-call-voice');
        if (charCallVoiceSave) {
            e.charCallVoice = charCallVoiceSave.checked;
        }

        const charCallSoundWatchSave = document.getElementById('setting-char-call-sound-watch');
        if (charCallSoundWatchSave) {
            e.charCallSoundWatch = charCallSoundWatchSave.checked;
        }

        // 通话形象（LivLiv 2.5D）
        const livlivSelSave = document.getElementById('setting-char-livliv-select');
        if (livlivSelSave) {
            e.livlivCharacter = livlivSelSave.value || '';
        }

        // 手机样式
        const phoneStyleSave = document.getElementById('setting-char-phone-style');
        if (phoneStyleSave) {
            const newStyle = phoneStyleSave.value || 'emu';
            const styleChanged = e.phoneStyle !== newStyle;
            e.phoneStyle = newStyle;
            if (styleChanged && typeof renderPeekPhoneIcon === 'function') {
                _deferVisual.push(() => renderPeekPhoneIcon(e));
            }
        }

        // 红包样式（专属：好友=对方角色发来的 / 用户=自己发出的）
        const hbFriendSave = document.getElementById('setting-hb-style-friend');
        if (hbFriendSave) {
            e.hbStyleFriend = hbFriendSave.value || 'classic';
            db.hbStyleFriendGlobal = e.hbStyleFriend;
        }
        const hbUserSave = document.getElementById('setting-hb-style-user');
        if (hbUserSave) {
            e.hbStyleUser = hbUserSave.value || 'classic';
            db.hbStyleUserGlobal = e.hbStyleUser;
        }

        // 气泡进场动画 + 上翻历史时的下方未读
        const arrivalSave = document.getElementById('setting-bubble-arrival-mode');
        if (arrivalSave) e.bubbleArrivalMode = arrivalSave.value || 'classic';
        const unseenSave = document.getElementById('setting-unseen-below-enabled');
        if (unseenSave) {
            e.unseenBelowEnabled = unseenSave.checked;
            _deferVisual.push(() => { if (window.UnseenBelow) window.UnseenBelow.onScroll(); });
        }

        // 查手机图标显隐；变化时立即刷新聊天页入口
        const peekBtnEnabledSave = document.getElementById('setting-char-peek-btn-enabled');
        if (peekBtnEnabledSave) {
            const wasHidden = !!e.peekBtnHidden;
            e.peekBtnHidden = !peekBtnEnabledSave.checked;
            if (wasHidden !== e.peekBtnHidden && typeof renderPeekPhoneIcon === 'function') {
                _deferVisual.push(() => renderPeekPhoneIcon(e));
            }
        }

        // 功能面板文字颜色（A 模式加号面板）
        const funcLabelColorSave = document.getElementById('setting-char-func-label-color');
        if (funcLabelColorSave) {
            e.featureLabelColor = (funcLabelColorSave.dataset.isDefault === '1') ? '' : funcLabelColorSave.value;
            _deferVisual.push(() => {
                if (window.AMode && typeof window.AMode.applyAFeatureLabelColor === 'function') {
                    try { window.AMode.applyAFeatureLabelColor(_savedChatId); } catch (err) { console.warn('applyAFeatureLabelColor failed:', err); }
                }
            });
        }

        // 状态栏圆点颜色：存空 = 跟随默认绿色，改动立即刷新聊天页
        const statusDotColorSave = document.getElementById('setting-char-status-dot-color');
        if (statusDotColorSave) {
            e.statusDotColor = (statusDotColorSave.dataset.isDefault === '1') ? '' : statusDotColorSave.value;
            _deferVisual.push(() => { if (typeof applyStatusDotColor === 'function') applyStatusDotColor(_savedChatId); });
        }

        e.useCustomBubbleCss = document.getElementById('setting-use-custom-css').checked;
        e.customBubbleCss = document.getElementById('setting-custom-bubble-css').value;
        // 气泡日夜主题：自动切换开关 + 关闭时固定的日/夜
        const bubbleDnAutoEl = document.getElementById('setting-bubble-dn-auto');
        e.bubbleDayNightAuto = bubbleDnAutoEl ? bubbleDnAutoEl.checked : true;
        e.bubbleDayNightFixed = (typeof getBubbleDnFixedMode === 'function') ? getBubbleDnFixedMode('private') : 'day';
        /* 气泡字体：存字体库预设名（美化 APP 字体库），空 = 默认 */
        const bubbleFontSelSave = document.getElementById('setting-bubble-font');
        e.bubbleFont = bubbleFontSelSave ? bubbleFontSelSave.value : (e.bubbleFont || '');
        /* A 模式独立气泡样式（与 B 分开存储） */
        const aUseEl = document.getElementById('setting-a-use-custom-css'), aTaEl = document.getElementById('setting-a-custom-bubble-css');
        if (aUseEl && aTaEl) {
            e.aUseCustomBubbleCss = aUseEl.checked;
            e.aCustomBubbleCss = aTaEl.value;
            _deferVisual.push(() => {
                if (typeof updateACustomBubbleStyle === 'function') updateACustomBubbleStyle(_savedChatId, e.aCustomBubbleCss, e.aUseCustomBubbleCss);
            });
        }
        _deferVisual.push(() => {
            if (typeof applyBubbleThemeStyle === 'function') {
                /* 互斥：开着自定义气泡样式的模式不套气泡库 */
                const pModes = (typeof chatBubbleThemeModes === 'function') ? chatBubbleThemeModes(e) : { b: true, a: true };
                if (e.bubbleThemeId && (pModes.b || pModes.a)) {
                    applyBubbleThemeStyle(_savedChatId, e.bubbleThemeId, { skipB: !pModes.b, skipA: !pModes.a });
                } else {
                    applyBubbleThemeStyle(_savedChatId, '');
                }
            }
        });
        e.bilingualModeEnabled = document.getElementById('setting-bilingual-mode').checked;
        e.bilingualBubbleStyle = document.getElementById('setting-bilingual-style').value;
        /* 小号手动调过双语开关后，就不再自动跟随本尊 */
        if (e.altOf && e.altSide === 'theirs') e.bilingualModeSetByUser = true;
        e.koreanModeEnabled = false;
        
        e.avatarMode = document.getElementById('setting-avatar-mode').value;
        // avatarRadius 不再从侧栏滑杆读取，统一由「头像框设置弹窗」的圆形/方形按钮维护
        const avatarRadiusVal = (e.avatarRadius !== undefined ? e.avatarRadius : 50) + '%';
        delete e.bubbleBlurEnabled;
        e.titleLayout = document.getElementById('setting-title-layout').value;
        const titleCenter = e.titleLayout === 'center';
        e.showTimestamp = document.getElementById('setting-show-timestamp').checked;
        const showTimestampVal = e.showTimestamp;
        e.timestampStyle = document.getElementById('setting-timestamp-style').value;
        const timestampStyleVal = e.timestampStyle || 'bubble';
        e.showStatus = document.getElementById('setting-show-status').checked;
        const showStatusVal = e.showStatus;
        _deferVisual.push(() => {
            document.documentElement.style.setProperty('--chat-avatar-radius', avatarRadiusVal);
            const chatScreen = document.getElementById('chat-room-screen');
            if (chatScreen) {
                if (showTimestampVal) {
                    chatScreen.classList.add('show-timestamp');
                } else {
                    chatScreen.classList.remove('show-timestamp');
                }
                chatScreen.classList.remove('timestamp-side', 'timestamp-style-bubble', 'timestamp-style-avatar');
                chatScreen.classList.add(`timestamp-style-${timestampStyleVal}`);
            }
            const header = document.getElementById('chat-room-header-default');
            if (header) {
                if (titleCenter) {
                    header.classList.add('title-centered');
                } else {
                    header.classList.remove('title-centered');
                }
            }
            const subtitle = document.getElementById('chat-room-subtitle');
            if (subtitle) {
                subtitle.style.display = showStatusVal ? 'flex' : 'none';
            }
        });

        e.showStatusUpdateMsg = document.getElementById('setting-show-status-update-msg').checked;

        if (!e.statusPanel) e.statusPanel = {};
        e.statusPanel.enabled = document.getElementById('setting-status-panel-enabled').checked;
        e.statusPanel.promptSuffix = document.getElementById('setting-status-prompt-suffix').value;
        e.statusPanel.regexPattern = document.getElementById('setting-status-regex').value;
        e.statusPanel.replacePattern = document.getElementById('setting-status-replace').value;
        // 记录当下用的预设，下次进设置回显名字（没选/手动填的就是空）
        const statusPresetSel = document.getElementById('setting-status-preset-select');
        e.statusPanel.presetId = statusPresetSel ? (statusPresetSel.value || '') : '';
        const historyLimitInput = parseInt(document.getElementById('setting-status-history-limit').value, 10);
        e.statusPanel.historyLimit = isNaN(historyLimitInput) ? 3 : historyLimitInput;
        const statusRandomCheckbox = document.getElementById('setting-status-random-enabled');
        if (statusRandomCheckbox) e.statusPanel.randomEnabled = statusRandomCheckbox.checked;
        /* 角色小号：关闭状态栏后不再显示旧状态；没生成状态时顶部状态栏保持隐藏 */
        if (e.altOf && e.altSide === 'theirs') {
            if (!e.statusPanel.enabled) e.status = '';
            _deferVisual.push(() => {
                const subEl = document.getElementById('chat-room-subtitle');
                if (subEl) subEl.style.display = (e.showStatus && String(e.status || '').trim()) ? 'flex' : 'none';
            });
        }

        e.shopInteractionEnabled = document.getElementById('setting-shop-interaction-enabled').checked;

        e.momentsEnabled = document.getElementById('setting-moments-enabled').checked;

        const communityCanPostCheckboxSave = document.getElementById('setting-community-can-post');
        if (communityCanPostCheckboxSave) {
            if (!e.communitySettings) e.communitySettings = {};
            e.communitySettings.enabled = communityCanPostCheckboxSave.checked;
        }

        const stardustCheckbox = document.getElementById('setting-stardust-enabled');
        if (stardustCheckbox) e.stardustEnabled = stardustCheckbox.checked;
        const emotextCheckboxSave = document.getElementById('setting-emotext-enabled');
        if (emotextCheckboxSave) e.emotextEnabled = emotextCheckboxSave.checked;
        // 不明液体：开关 + 提示词写回
        const liquidCheckboxSave = document.getElementById('setting-liquid-enabled');
        if (liquidCheckboxSave) e.liquidBarEnabled = liquidCheckboxSave.checked;
        const liquidPromptSave = document.getElementById('setting-liquid-prompt');
        if (liquidPromptSave) e.liquidPrompt = liquidPromptSave.value.trim();
        if (window.MieEmoText && typeof window.MieEmoText.saveSettings === 'function') window.MieEmoText.saveSettings(e);
        const snapCheckbox = document.getElementById('setting-snap-enabled');
        if (snapCheckbox) e.snapEnabled = snapCheckbox.checked;

        const mirrorTypingCheckboxSave = document.getElementById('setting-mirror-typing-enabled');
        if (mirrorTypingCheckboxSave) {
            const mirrorLoadedFor = mirrorTypingCheckboxSave.dataset.charId || '';
            if (!mirrorLoadedFor || mirrorLoadedFor === String(currentChatId)) {
                e.mirrorTypingEnabled = mirrorTypingCheckboxSave.checked === true;
            }
        }

        const stickerReactionCheckbox = document.getElementById('setting-sticker-reaction-enabled');
        if (stickerReactionCheckbox) e.stickerReactionEnabled = stickerReactionCheckbox.checked;

        // 关键词特效：总开关 / 角色感知随保存写回（14 种单独开关渲染时已即时写回）
        if (window.ChatFx && typeof window.ChatFx.saveSettings === 'function') window.ChatFx.saveSettings(e);

        e.videoCallEnabled = document.getElementById('setting-video-call-enabled').checked;

        if (!e.autoReply) e.autoReply = {};
        e.autoReply.enabled = document.getElementById('setting-auto-reply-enabled').checked;
        const autoReplyIntervalInput = parseInt(document.getElementById('setting-auto-reply-interval').value, 10);
        e.autoReply.interval = isNaN(autoReplyIntervalInput) ? 60 : autoReplyIntervalInput;

        const allowBlockSaveCb = document.getElementById('setting-allow-block-me');
        if (allowBlockSaveCb) {
            e.allowBlockMe = allowBlockSaveCb.checked;
            if (!e.allowBlockMe && e.blockedByChar) {
                e.blockedByChar = false;
                delete e.blockedByCharAt;
                delete e.blockedByCharReason;
            }
        }

        const autoAirdropCheckbox = document.getElementById('setting-auto-airdrop-enabled');
        if (autoAirdropCheckbox) {
            e.autoAirDropEnabled = autoAirdropCheckbox.checked;
        }

        const autoImageGenCheckboxSave = document.getElementById('setting-auto-image-gen-enabled');
        if (autoImageGenCheckboxSave) {
            e.autoImageGen = autoImageGenCheckboxSave.checked;
        }

        e.useRealGallery = document.getElementById('setting-use-real-gallery').checked;

        // 先把「已保存」提示与界面更新立刻做掉（此刻内存里的 db 已经是最新值）；
        // 真正的落盘（saveData 有 700ms 防抖 + 分块写 IndexedDB，数据多时要好几秒）放后台跑，
        // 不再让用户点完保存后干等好几秒才看到提示。
        console.log('[保存设置] 开始写入数据库...');
        const savePromise = saveData();
        savePromise.then(() => {
            console.log('[保存设置] 保存成功');
        }).catch((err) => {
            console.warn('[保存设置] 后台写入失败', err);
        });

        const _afterSnap = _chatSettingsSaveSnapshot(e);
        const _visualChanged = _chatSettingsSaveDiff(_beforeSnap, _afterSnap);
        const _listChanged = _visualChanged && (
            _beforeSnap.avatar !== _afterSnap.avatar ||
            _beforeSnap.remarkName !== _afterSnap.remarkName ||
            _beforeSnap.realName !== _afterSnap.realName ||
            _beforeSnap.showStatusUpdateMsg !== _afterSnap.showStatusUpdateMsg ||
            _beforeSnap.bilingualModeEnabled !== _afterSnap.bilingualModeEnabled ||
            _beforeSnap.stardustEnabled !== _afterSnap.stardustEnabled
        );

        // 立即反馈：先弹提示并让浏览器画下一帧（按钮回弹/提示先出来），再跑重渲染
        showBottomToast('已保存');
        await new Promise(resolve => {
            let settled = false;
            const done = () => { if (!settled) { settled = true; resolve(); } };
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => setTimeout(done, 0));
            } else {
                setTimeout(done, 0);
            }
            // 页面暂不可见 / rAF 被挂起时的兜底
            setTimeout(done, 120);
        });

        // 轻量视觉更新
        for (let i = 0; i < _deferVisual.length; i++) {
            try { _deferVisual[i](); } catch (err) { console.warn('[保存设置] 视觉更新失败', err); }
        }
        if (typeof chatRoomTitle !== 'undefined' && currentChatId === _savedChatId) chatRoomTitle.textContent = e.remarkName;

        // 重渲染拆成独立任务，避免一次性堵住主线程
        const _yieldTask = () => new Promise(resolve => setTimeout(resolve, 0));
        if (_listChanged) {
            await _yieldTask();
            renderChatList();
        }
        if (_visualChanged) {
            await _yieldTask();
            if (currentChatId === _savedChatId) {
                currentPage = 1;
                renderMessages(false, true);

                /* 气泡字体/自定义气泡 CSS：保存后立刻重注入，不用退出聊天室再进才生效 */
                if (typeof updateCustomBubbleStyle === 'function' && currentChatId) {
                    try { updateCustomBubbleStyle(currentChatId, e.customBubbleCss, e.useCustomBubbleCss); } catch (err) { console.warn('气泡样式即时应用失败', err); }
                }
                /* 自定义气泡 CSS 可能改了 peek 选择器 → 重算查手机图标显隐（自定义接管隐藏内置图形 ↔ 普通开关） */
                if (currentChatType === 'private' && typeof applyPeekBtnVisibility === 'function') {
                    try { applyPeekBtnVisibility(e); } catch (err) { }
                }
            }
        }

        // 主动发消息：通知队列同步
        var _autoReplyOn = !!(e.autoReply && e.autoReply.enabled);
        var _autoReplyMsg = '';
        if (window.OctoNative && typeof window.OctoNative.replanChar === 'function') {
            try {
                window.OctoNative.replanChar(e.id);
                if (window.__autoReplyWasOn && !_autoReplyOn) {
                    _autoReplyMsg = '已关闭主动发消息，排好的提醒已撤回';
                } else if (!window.__autoReplyWasOn && _autoReplyOn) {
                    _autoReplyMsg = '已开启主动发消息，接下来一天她会来找你';
                }
            } catch (err) { console.warn('[主动发消息] 排程同步失败', err); }
        }
        window.__autoReplyWasOn = _autoReplyOn;

        if (_autoReplyMsg) showToast(_autoReplyMsg);
    }
}

// 备份提示
function promptForBackupIfNeeded(triggerType) {
    if (triggerType === 'history_milestone') {
        showToast('uwu提醒您：记得备份噢');
    }
}

// 重新计算并更新角色状态
function recalculateChatStatus(chat) {
    if (!chat || !chat.history) return;
    // 群聊没有单人 realName，不走顶栏状态（保留原行为）
    if (!chat.realName && Array.isArray(chat.members)) return;

    const isAltTheirs = !!(chat.altOf && chat.altSide === 'theirs');
    /* 状态标记统一走容错解析（名字/空格/冒号/括号写歪也能认，名字带正则符号也不炸）。
       记录里有标记 → 用最近一条；没有标记 → 普通角色回落「在线」，小号(theirs)没生成过状态就不显示。 */
    const parsed = (typeof findLastChatStatusUpdate === 'function') ? findLastChatStatusUpdate(chat) : '';
    if (parsed) {
        chat.status = parsed;
    } else if (!isAltTheirs) {
        chat.status = '在线';
    }

    // 如果当前正在该聊天室，实时更新 UI
    if (currentChatId === chat.id) {
        const statusTextEl = document.getElementById('chat-room-status-text');
        if (statusTextEl) {
            const st = String(chat.status || '').trim();
            statusTextEl.textContent = isAltTheirs ? st : (st || '在线');
        }
    }
}

/* ==================== A 模式专用自定义气泡样式 ==================== */
const A_BUBBLE_UI_CFG = {
    private: {
        wrapA: 'a-bubble-style-group', wrapB: 'b-bubble-style-group',
        use: 'setting-a-use-custom-css', ta: 'setting-a-custom-bubble-css',
        preview: 'a-bubble-css-preview', sel: 'a-bubble-preset-select',
        apply: 'a-apply-preset-btn', save: 'a-save-preset-btn', manage: 'a-manage-presets-btn',
        exp: 'a-export-preset-btn', imp: 'a-import-preset-btn', reset: 'a-reset-a-bubble-css-btn'
    },
    group: {
        wrapA: 'a-group-bubble-style-group', wrapB: 'b-group-bubble-style-group',
        use: 'setting-group-a-use-custom-css', ta: 'setting-group-a-custom-bubble-css',
        preview: 'a-group-bubble-css-preview', sel: 'a-group-bubble-preset-select',
        apply: 'a-group-apply-preset-btn', save: 'a-group-save-preset-btn', manage: 'a-group-manage-presets-btn',
        exp: 'a-group-export-preset-btn', imp: 'a-group-import-preset-btn', reset: 'a-reset-group-a-bubble-css-btn'
    }
};
const _aBubbleWired = {};

function _getABubblePresets() { return db.aBubbleCssPresets || []; }
function _saveABubblePresets(arr) { db.aBubbleCssPresets = arr || []; saveData(); }
function _populateABubblePresetSelect(id) {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '<option value="">— 选择预设 —</option>';
    _getABubblePresets().forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        sel.appendChild(opt);
    });
}
/* A 模式整页预览：仿 A 聊天页的顶栏 + 消息 + 输入栏。
   默认样式一律写成 :where(外壳) .xxx —— :where() 不计特异性，所以填进来的美化 CSS
   能盖住这些默认值，优先级关系和真实页面一致 */
const A_PAGE_PREVIEW_CSS = [
    '.a-bubble-css-preview-scope{background:transparent;border-radius:10px;padding:6px 8px;overflow:hidden;font-size:calc(13px * var(--app-font-scale, 1));color:#111;}',
    ':where(.a-bubble-css-preview-scope) .a-header{display:flex;align-items:center;gap:8px;padding:4px 2px 8px;border-bottom:1px solid #f2f2f2;}',
    ':where(.a-bubble-css-preview-scope) .a-iconbtn{width:24px;height:24px;flex:none;border:none;background:transparent;color:#333;display:flex;align-items:center;justify-content:center;}',
    ':where(.a-bubble-css-preview-scope) .a-iconbtn svg{width:15px;height:15px;}',
    ':where(.a-bubble-css-preview-scope) .a-title{flex:1;min-width:0;text-align:center;}',
    ':where(.a-bubble-css-preview-scope) .a-title h1{margin:0;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;color:#111;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    ':where(.a-bubble-css-preview-scope) .a-title .sub{font-size:calc(11px * var(--app-font-scale, 1));color:#999;}',
    ':where(.a-bubble-css-preview-scope) .a-log{padding:8px 2px;display:flex;flex-direction:column;gap:8px;}',
    ':where(.a-bubble-css-preview-scope) .a-row{display:flex;gap:6px;align-items:flex-start;}',
    ':where(.a-bubble-css-preview-scope) .a-row.me{justify-content:flex-end;}',
    ':where(.a-bubble-css-preview-scope) .a-avatar{width:26px;height:26px;flex:none;border-radius:50%;background:#e8e8e8 var(--a-pv-av, none) center/cover no-repeat;}',
    ':where(.a-bubble-css-preview-scope) .a-body{max-width:80%;}',
    ':where(.a-bubble-css-preview-scope) .a-who{font-size:calc(10px * var(--app-font-scale, 1));color:#999;margin:0 0 3px 3px;}',
    ':where(.a-bubble-css-preview-scope) .a-bubble{display:inline-block;background:#a2d2ff;color:#111;padding:7px 11px;border-radius:14px;}',
    ':where(.a-bubble-css-preview-scope) .a-gu{display:inline-block;background:#f2f2f2;color:#111;padding:7px 11px;border-radius:14px;}',
    ':where(.a-bubble-css-preview-scope) .a-foot{border-top:1px solid #f2f2f2;padding:7px 2px 2px;}',
    ':where(.a-bubble-css-preview-scope) .a-composer{border:1px solid #eee;border-radius:12px;padding:6px 8px;}',
    ':where(.a-bubble-css-preview-scope) .a-box{display:block;width:100%;border:none;background:transparent;font-size:calc(12px * var(--app-font-scale, 1));color:#888;outline:none;}',
    ':where(.a-bubble-css-preview-scope) .a-ctlrow{display:flex;align-items:center;gap:8px;margin-top:5px;}',
    ':where(.a-bubble-css-preview-scope) .a-ctl,:where(.a-bubble-css-preview-scope) .a-send{width:22px;height:22px;border:none;background:transparent;color:#333;display:flex;align-items:center;justify-content:center;}',
    ':where(.a-bubble-css-preview-scope) .a-ctl svg,:where(.a-bubble-css-preview-scope) .a-send svg{width:14px;height:14px;}',
    ':where(.a-bubble-css-preview-scope) .a-gap{flex:1;}'
].join('');
const A_PV_ICON = {
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h10M4 17h16"></path></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="12" cy="5" r="1.7"></circle><circle cx="12" cy="12" r="1.7"></circle><circle cx="12" cy="19" r="1.7"></circle></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 19V5M5 12l7-7 7 7"></path></svg>'
};

function _updateABubbleCssPreview(box, css, useDefault) {
    if (!box) return;
    box.innerHTML = '';
    const chat = (typeof _abubbleChatOf === 'function') ? _abubbleChatOf() : null;
    const name = (chat && (chat.remarkName || chat.name)) || '';
    const mkStyle = (text) => {
        const s = document.createElement('style');
        s.className = 'a-bubble-preview-style';
        s.textContent = text;
        return s;
    };
    const page = document.createElement('div');
    page.className = 'a-bubble-css-preview-scope';

    const log = document.createElement('div');
    log.className = 'a-log';
    const meRow = document.createElement('div');
    meRow.className = 'a-row me';
    const meBody = document.createElement('div');
    meBody.className = 'a-body';
    const meBub = document.createElement('div');
    meBub.className = 'a-bubble';
    meBub.textContent = '我发出去的消息';
    meBody.appendChild(meBub); meRow.appendChild(meBody); log.appendChild(meRow);

    const aiRow = document.createElement('div');
    aiRow.className = 'a-row has-av';
    const av = document.createElement('div');
    av.className = 'a-avatar';
    const avUrl = chat && (chat.avatar || (chat.members && chat.members[0] && chat.members[0].avatar) || '');
    if (avUrl) av.style.setProperty('--a-pv-av', 'url("' + String(avUrl).replace(/"/g, '%22') + '")');
    const aiBody = document.createElement('div');
    aiBody.className = 'a-body';
    const who = document.createElement('div');
    who.className = 'a-who';
    who.textContent = name || 'TA';
    const gu = document.createElement('div');
    gu.className = 'a-gu';
    gu.textContent = '对方回的消息';
    aiBody.appendChild(who); aiBody.appendChild(gu);
    aiRow.appendChild(av); aiRow.appendChild(aiBody); log.appendChild(aiRow);
    page.appendChild(log);

    page.appendChild(mkStyle(A_PAGE_PREVIEW_CSS));
    box.style.opacity = useDefault ? '0.55' : '1';
    if (!useDefault && css) {
        const done = (typeof processTemplate === 'function' && chat) ? processTemplate(css, chat) : css;
        page.appendChild(mkStyle(done));
    }
    box.appendChild(page);
}
/* 把 A 的 CSS 注入页面（并清掉 B 的注入，保证两模式互不污染） */
function updateACustomBubbleStyle(chatId, css, enabled) {
    document.querySelectorAll('style[id^="a-custom-bubble-style-for-"]').forEach(el => el.remove());
    // 不在 A 模式就不往页面上贴 A 的整页 CSS，PHONE 那边各管各的
    if (!isAClaudeUI()) return;
    // 同步应用气泡库主题
    if (typeof applyBubbleThemeForChat === 'function' && chatId) applyBubbleThemeForChat(chatId);
    document.querySelectorAll('style[id^="custom-bubble-style-for-"]').forEach(el => el.remove());
    if (!enabled || !css) return;
    let chat = null;
    if (typeof db !== 'undefined') {
        chat = (db.characters || []).find(c => c.id === chatId) || (db.groups || []).find(g => g.id === chatId);
    }
    const processedCss = (typeof processTemplate === 'function' && chat) ? processTemplate(css, chat) : css;
    const st = document.createElement('style');
    st.id = 'a-custom-bubble-style-for-' + chatId;
    st.textContent = processedCss;
    document.head.appendChild(st);
}
function _openABubblePresetPicker(cfg) {
    const presets = _getABubblePresets();
    if (!presets.length) return showToast('暂无预设');
    let ov = document.getElementById('a-bubble-preset-picker-modal');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'a-bubble-preset-picker-modal';
        ov.style.cssText = 'position:fixed;inset:0;z-index:4000;background:rgba(0,0,0,0.4);display:none;align-items:center;justify-content:center;';
        document.body.appendChild(ov);
        ov.addEventListener('click', (e) => { if (e.target === ov) ov.style.display = 'none'; });
    }
    const listHtml = presets.map(p =>
        '<div class="abpp-row" data-name="' + p.name.replace(/"/g, '&quot;') + '" style="display:flex;align-items:center;gap:8px;padding:10px 4px;border-bottom:1px solid #f0f0f0;">'
        + '<div class="abpp-name" style="flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:calc(14px * var(--app-font-scale, 1));color:#333;">' + p.name + '</div>'
        + '<button type="button" class="abpp-preview-btn mono-btn" style="padding:5px 10px;border-radius:8px;font-size:calc(12px * var(--app-font-scale, 1));">查看预览</button>'
        + '<button type="button" class="abpp-apply-btn mono-btn mono-btn-primary" style="padding:5px 10px;border-radius:8px;font-size:calc(12px * var(--app-font-scale, 1));">应用</button>'
        + '</div>').join('');
    ov.innerHTML = '<div style="background:#fff;border-radius:16px;width:320px;max-width:88vw;max-height:70vh;display:flex;flex-direction:column;padding:14px;">'
        + '<div style="text-align:center;font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;color:#111;margin-bottom:6px;">选择预设</div>'
        + '<div style="flex:1;overflow-y:auto;">' + listHtml + '</div>'
        + '<button type="button" id="abpp-picker-close" class="mono-btn" style="margin-top:10px;width:100%;border-radius:10px;">取消</button>'
        + '</div>';
    ov.style.display = 'flex';
    ov.querySelectorAll('.abpp-row').forEach(row => {
        const name = row.dataset.name;
        row.querySelector('.abpp-preview-btn').addEventListener('click', () => _openABubblePresetPreview(name));
        row.querySelector('.abpp-apply-btn').addEventListener('click', () => {
            ov.style.display = 'none';
            const preset = _getABubblePresets().find(p => p.name === name);
            if (!preset) return showToast('未找到该预设');
            const ta = document.getElementById(cfg.ta);
            const use = document.getElementById(cfg.use);
            if (!ta || !use) return;
            ta.value = preset.css;
            use.checked = true; ta.disabled = false;
            const chat2 = _abubbleChatOf();
            if (chat2) { chat2.aCustomBubbleCss = preset.css; chat2.aUseCustomBubbleCss = true; }
            _updateABubbleCssPreview(document.getElementById(cfg.preview), preset.css, false);
            showToast('已应用，记得保存');
        });
    });
    ov.querySelector('#abpp-picker-close').addEventListener('click', () => { ov.style.display = 'none'; });
}

/* A 模式预设预览：用该预设的 CSS 实时渲染两条示例消息 */
function _openABubblePresetPreview(name) {
    const preset = _getABubblePresets().find(p => p.name === name);
    if (!preset) return showToast('未找到该预设');
    let ov = document.getElementById('a-bubble-preset-preview-modal');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'a-bubble-preset-preview-modal';
        ov.style.cssText = 'position:fixed;inset:0;z-index:4100;background:rgba(0,0,0,0.5);display:none;align-items:center;justify-content:center;';
        document.body.appendChild(ov);
        ov.addEventListener('click', (e) => { if (e.target === ov) ov.style.display = 'none'; });
    }
    ov.innerHTML = '<div style="background:#fff;border-radius:16px;width:340px;max-width:92vw;max-height:82vh;overflow:auto;padding:12px;position:relative;">'
        + '<button type="button" id="abpp-close" style="position:absolute;top:6px;right:8px;border:none;background:rgba(0,0,0,0.05);border-radius:50%;width:26px;height:26px;font-size:calc(14px * var(--app-font-scale, 1));color:#666;cursor:pointer;">✕</button>'
        + '<div style="text-align:center;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;color:#333;margin:4px 0 10px;">' + name + '</div>'
        + '<div class="abpp-preview-box" style="border:1px solid #f0f0f0;border-radius:12px;padding:10px;"></div>'
        + '</div>';
    ov.style.display = 'flex';
    _updateABubbleCssPreview(ov.querySelector('.abpp-preview-box'), preset.css, false);
    ov.querySelector('#abpp-close').addEventListener('click', () => { ov.style.display = 'none'; });
}

function _openABubbleManageModal(onChange) {
    let modal = document.getElementById('a-bubble-manage-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'a-bubble-manage-modal';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.4);z-index:3000;display:flex;align-items:center;justify-content:center;';
        modal.innerHTML = '<div style="background:#fff;border-radius:16px;width:300px;max-height:70%;overflow-y:auto;padding:16px;" id="a-bubble-manage-box"><div style="font-weight:bold;margin-bottom:10px;">管理气泡预设（A 模式）</div><div id="a-bubble-manage-list"></div><button type="button" id="a-bubble-manage-close" class="btn" style="margin-top:10px;width:100%;">关闭</button></div>';
        document.body.appendChild(modal);
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });
        document.getElementById('a-bubble-manage-close').addEventListener('click', () => { modal.style.display = 'none'; });
    }
    const list = modal.querySelector('#a-bubble-manage-list');
    list.innerHTML = '';
    const presets = _getABubblePresets();
    if (!presets.length) list.innerHTML = '<p style="color:#888;margin:6px 0;">暂无预设</p>';
    presets.forEach((p, idx) => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f0f0f0;';
        const name = document.createElement('div');
        name.style.cssText = 'flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;';
        name.textContent = p.name;
        row.appendChild(name);
        const ops = document.createElement('div');
        ops.style.cssText = 'display:flex;gap:6px;';
        const rn = document.createElement('button');
        rn.className = 'btn'; rn.style.padding = '6px 8px'; rn.textContent = '重命名';
        rn.onclick = () => {
            const nn = prompt('输入新名称：', p.name);
            if (!nn || nn === p.name) return;
            _getABubblePresets()[idx].name = nn;
            _saveABubblePresets(_getABubblePresets());
            _openABubbleManageModal(onChange); onChange && onChange();
        };
        const del = document.createElement('button');
        del.className = 'btn btn-danger'; del.style.padding = '6px 8px'; del.textContent = '删除';
        del.onclick = () => {
            if (!confirm('确定删除预设 "' + p.name + '" ?')) return;
            const arr = _getABubblePresets(); arr.splice(idx, 1);
            _saveABubblePresets(arr);
            _openABubbleManageModal(onChange); onChange && onChange();
        };
        ops.appendChild(rn); ops.appendChild(del); row.appendChild(ops);
        list.appendChild(row);
    });
    modal.style.display = 'flex';
}
function _abubbleChatOf() {
    return (currentChatType === 'private')
        ? (db.characters || []).find(c => c.id === currentChatId)
        : (db.groups || []).find(g => g.id === currentChatId);
}
/* ==================== 气泡库 ==================== */
/* 角色设置的气泡库入口：点击弹出全屏气泡库进行选择（支持搜索 / 导入 / 删除） */
function setupBubbleLibraryUI(kind) {
    const entryId = kind === 'private' ? 'bubble-library-entry' : 'group-bubble-library-entry';
    const nameId = kind === 'private' ? 'bubble-library-entry-name' : 'group-bubble-library-entry-name';
    const entry = document.getElementById(entryId);
    const nameEl = document.getElementById(nameId);
    const chat = _abubbleChatOf();
    if (!entry || !chat) return;
    const eff = (typeof getEffectiveBubbleTheme === 'function') ? getEffectiveBubbleTheme(chat) : null;
    if (nameEl) nameEl.textContent = eff ? eff.name : '默认气泡';
    entry.onclick = () => {
        openBubbleLibraryOverlay({
            current: chat.bubbleThemeId || '',
            onPick: (id) => {
                const c = _abubbleChatOf();
                if (!c) return;
                c.bubbleThemeId = id;
                if (typeof saveData === 'function') saveData();
                if (typeof applyBubbleThemeStyle === 'function') {
                    /* 互斥：开着自定义气泡样式的模式不套气泡库，提示关闭后生效 */
                    const pModes = (typeof chatBubbleThemeModes === 'function') ? chatBubbleThemeModes(c) : { b: true, a: true };
                    const allowB = (db.uiMode !== 'a') ? pModes.b : pModes.a;
                    if (id && (pModes.b || pModes.a)) {
                        applyBubbleThemeStyle(currentChatId, id, { skipB: !pModes.b, skipA: !pModes.a });
                    } else {
                        applyBubbleThemeStyle(currentChatId, '');
                    }
                    const t2 = (typeof getBubbleTheme === 'function') ? getBubbleTheme(id) : null;
                    if (t2 && !allowB && typeof showToast === 'function') {
                        showToast(`已选用「${t2.name}」，自定义气泡样式开着，关闭后生效`);
                    }
                }
                setupBubbleLibraryUI(kind);
                const t = (typeof getBubbleTheme === 'function') ? getBubbleTheme(id) : null;
                if (typeof showToast === 'function') showToast(t ? `已选用「${t.name}」` : '已恢复默认气泡');
            }
        });
    };
}

/* zk11e：美化 Tab 按模式分流 —— CLAUDE(A) 模式只显示 A 侧设置，PHONE 专属项隐藏；
   气泡相关设置（气泡库 + A 自定义气泡样式）折叠进「气泡设置」，点 A 外观组的「气泡」行或折叠头展开/收起 */
function applyStyleTabModeScope() {
    const tab = document.getElementById('setting-tab-style');
    if (!tab) return;
    const isAMode = (window.AMode && typeof window.AMode.isEnabled === 'function') ? window.AMode.isEnabled() : (db && db.uiMode === 'a');
    tab.classList.toggle('a-mode-scope', !!isAMode);

    const libEntry = document.getElementById('bubble-library-entry');
    const abg = document.getElementById('a-bubble-style-group');
    const bGroup = document.getElementById('b-bubble-style-group');
    const bubbleFontSel = document.getElementById('setting-bubble-font');
    const bubbleFontRow = bubbleFontSel ? bubbleFontSel.closest('.kkt-item') : null;
    let fold = document.getElementById('a-bubble-fold');

    if (!isAMode) {
        /* PHONE 模式：气泡库入口回到「自定义气泡样式」那一块里（气泡字体之前），拆掉折叠容器 */
        if (bubbleFontRow && bGroup && bubbleFontRow.parentNode !== bGroup) bGroup.appendChild(bubbleFontRow);
        if (libEntry && bGroup && libEntry.parentNode !== bGroup) {
            if (bubbleFontRow && bubbleFontRow.parentNode === bGroup) bGroup.insertBefore(libEntry, bubbleFontRow);
            else bGroup.appendChild(libEntry);
        }
        if (fold) {
            if (abg) tab.appendChild(abg);
            fold.remove();
        }
        return;
    }

    /* A 模式：包一个折叠容器，头行点击展开/收起 */
    if (!fold) {
        fold = document.createElement('div');
        fold.id = 'a-bubble-fold';
        fold.innerHTML = '<div class="kkt-group a-bubble-fold-head" id="a-bubble-fold-head"><div class="kkt-item"><div class="kkt-item-label">气泡设置</div><span class="kkt-arrow a-bubble-fold-arrow">›</span></div></div>';
        const look = document.getElementById('a-mode-look-group');
        if (look && look.parentNode === tab) look.after(fold);
        else tab.insertBefore(fold, tab.firstChild);
        fold.querySelector('#a-bubble-fold-head').addEventListener('click', () => fold.classList.toggle('open'));
    }
    // 「气泡库」「气泡字体」从 B 样式组拆出来，A 模式下和整页美化 CSS 一起放进折叠容器
    if (libEntry) fold.appendChild(libEntry);
    if (bubbleFontRow) fold.appendChild(bubbleFontRow);
    if (abg) fold.appendChild(abg);

    /* A 外观组里的「气泡」那一栏：点击行 = 展开/收起（点开关本体仍只切开关） */
    const bubbleToggle = document.getElementById('a-mode-bubble-toggle');
    if (bubbleToggle) {
        const row = bubbleToggle.closest('.kkt-item');
        if (row && !row.dataset.foldWired) {
            row.dataset.foldWired = '1';
            row.style.cursor = 'pointer';
            row.addEventListener('click', (e) => {
                if (e.target.closest('.kkt-switch')) return;
                fold.classList.toggle('open');
            });
        }
    }
}

function setupABubbleStyleUI(kind) {
    const cfg = A_BUBBLE_UI_CFG[kind];
    if (!cfg) return;
    const isAMode = (db.uiMode === 'a');
    const wrapA = document.getElementById(cfg.wrapA), wrapB = document.getElementById(cfg.wrapB);
    if (wrapA) wrapA.style.display = isAMode ? '' : 'none';
    if (wrapB) wrapB.style.display = isAMode ? 'none' : '';
    const chat = _abubbleChatOf();
    const use = document.getElementById(cfg.use), ta = document.getElementById(cfg.ta);
    if (!use || !ta || !chat) return;
    use.checked = chat.aUseCustomBubbleCss || false;
    ta.value = chat.aCustomBubbleCss || '';
    ta.disabled = !use.checked;
    _updateABubbleCssPreview(document.getElementById(cfg.preview), chat.aCustomBubbleCss || '', !use.checked);
    _populateABubblePresetSelect(cfg.sel);
    use.onchange = () => { ta.disabled = !use.checked; };
    if (!_aBubbleWired[kind]) {
        _aBubbleWired[kind] = true;
        const refresh = () => {
            _populateABubblePresetSelect(cfg.sel);
            _updateABubbleCssPreview(document.getElementById(cfg.preview), ta.value, !use.checked);
        };
        const c = document.getElementById(cfg.apply);
        if (c) c.addEventListener('click', () => {
            // 点击「选择预设」→ 居中小弹窗（预设名 + 查看预览 + 应用），与 B 模式一致
            _openABubblePresetPicker(cfg);
        });
        const s = document.getElementById(cfg.save);
        if (s) s.addEventListener('click', () => {
            const css = ta.value.trim();
            if (!css) return showToast('先填写 CSS 再保存');
            const name = prompt('预设名称：');
            if (!name) return;
            const arr = _getABubblePresets();
            const idx = arr.findIndex(p => p.name === name);
            if (idx >= 0) {
                if (!confirm('已存在 "' + name + '"，覆盖？')) return;
                arr[idx].css = css;
            } else arr.push({ name, css });
            _saveABubblePresets(arr);
            _populateABubblePresetSelect(cfg.sel);
            showToast('已保存');
        });
        const m = document.getElementById(cfg.manage);
        if (m) m.addEventListener('click', () => _openABubbleManageModal(() => _populateABubblePresetSelect(cfg.sel)));
        const ex = document.getElementById(cfg.exp);
        if (ex) ex.addEventListener('click', () => {
            const css = ta.value.trim();
            if (!css) return showToast('先填写 CSS 再导出');
            const name = prompt('导出预设名称：');
            if (!name) return;
            const blob = new Blob([JSON.stringify({ name, css, authorNote: '' }, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = 'bubble_preset_' + name + '.json';
            document.body.appendChild(a); a.click(); a.remove();
            URL.revokeObjectURL(url);
        });
        const im = document.getElementById(cfg.imp);
        if (im) im.addEventListener('click', () => {
            const inp = document.createElement('input');
            inp.type = 'file'; inp.accept = '.json,.txt';
            inp.onchange = () => {
                const file = inp.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    try {
                        let data;
                        if (file.name.toLowerCase().endsWith('.json')) {
                            data = JSON.parse(reader.result);
                            if (!data.name || typeof data.css === 'undefined') throw new Error('无效的预设文件');
                        } else {
                            data = { name: file.name.replace(/\.[^.]+$/, ''), css: String(reader.result) };
                        }
                        const arr = _getABubblePresets();
                        const idx = arr.findIndex(p => p.name === data.name);
                        if (idx >= 0) {
                            if (!confirm('已存在 "' + data.name + '"，覆盖？')) return;
                            arr[idx].css = data.css;
                        } else arr.push({ name: data.name, css: data.css });
                        _saveABubblePresets(arr);
                        _populateABubblePresetSelect(cfg.sel);
                        showToast('预设导入成功');
                    } catch (err) { showToast('导入失败：' + err.message); }
                };
                reader.readAsText(file);
            };
            inp.click();
        });
        const r = document.getElementById(cfg.reset);
        if (r) r.addEventListener('click', async () => {
            if (!confirm('清空当前聊天的整页美化CSS？')) return;
            ta.value = ''; use.checked = false; ta.disabled = true;
            const chat2 = _abubbleChatOf();
            if (chat2) {
                chat2.aCustomBubbleCss = ''; chat2.aUseCustomBubbleCss = false;
                chat2.bubbleThemeId = ''; /* 重置同时清掉气泡库选择 */
            }
            refresh();
            if (typeof applyBubbleThemeForChat === 'function') applyBubbleThemeForChat(currentChatId);
            if (typeof setupBubbleLibraryUI === 'function') setupBubbleLibraryUI(kind);
            if (typeof saveData === 'function') await saveData();
            showToast('样式已重置为默认（气泡库选择已清空）');
        });
    }
}

/* ===================== 表情编辑器 ===================== */

/* （zk11f 已移除快捷 emoji 区，此常量保留给默认打底列表备用） */
const STICKER_QUICK_EMOJIS = ['❤️', '🥺', '😂', '🫣', '😡', '🐰', '🫶', '😍', '😭', '👍', '🙏', '✨', '😘', '🤔', '💀', '🎀', '🥰', '😳', '🤗', '🫠', '🙈', '💤', '🐶', '🐱', '🐻', '🌟', '💢', '😢', '😇', '🤡', '🎉', '🔥', '🍉', '🌊', '🌷', '🥀', '👁️', '🫧'];

function _stickerSegmentFirst(text) {
    const t = String(text || '').trim();
    if (!t) return '';
    try {
        if (window.Intl && Intl.Segmenter) {
            const first = [...new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(t)][0];
            if (first && first.segment) return first.segment;
        }
    } catch (err) { /* 降级 */ }
    return t.slice(0, 8);
}

/* 贴表情编辑器 v3（tk7）
   - 折叠形态：一行标题 + 「＋ 添加」+ 管理图标，默认收起；点开才看已加的表情库
   - 添加/编辑走弹窗：上面填含义，下面填 emoji
   - 点管理图标进入多选：点表情选中，底部「删除」批量删，点「完成」退出
   - opts.defaults：列表为空时先显示默认表情，一动手就落库
   - opts.withMeaning：每枚表情带一句「它代表什么」，供 AI 判断什么时候贴 */
function seeBuildModal(init, withMeaning, onOk) {
    const mask = document.createElement('div');
    mask.className = 'see-modal-mask';

    const box = document.createElement('div');
    box.className = 'see-modal';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');

    const title = document.createElement('div');
    title.className = 'see-modal-title';
    title.textContent = (init && init.e) ? '编辑表情' : '添加表情';
    box.appendChild(title);

    const mkField = (label, placeholder, value) => {
        const f = document.createElement('label');
        f.className = 'see-modal-field';
        const sp = document.createElement('span');
        sp.textContent = label;
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.placeholder = placeholder;
        inp.value = value || '';
        f.appendChild(sp);
        f.appendChild(inp);
        box.appendChild(f);
        return inp;
    };

    // 按用户要求的顺序：上面填含义，下面填 emoji
    const meanInput = withMeaning ? mkField('含义', '例如：喜欢、亲近、害羞', init && init.m) : null;
    const emoInput = mkField('emoji', '输入或粘贴一个 emoji', init && init.e);

    const actions = document.createElement('div');
    actions.className = 'see-modal-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'see-modal-btn plain';
    cancel.textContent = '取消';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'see-modal-btn primary';
    ok.textContent = '确定';
    actions.appendChild(cancel);
    actions.appendChild(ok);
    box.appendChild(actions);
    mask.appendChild(box);

    const onKey = (ev) => { if (ev.key === 'Escape') close(); };
    const close = () => { mask.remove(); document.removeEventListener('keydown', onKey); };
    cancel.addEventListener('click', close);
    mask.addEventListener('click', (ev) => { if (ev.target === mask) close(); });
    ok.addEventListener('click', () => {
        const e = _stickerSegmentFirst(emoInput.value);
        if (!e) { showToast('先填一个 emoji'); return; }
        close();
        onOk({ e: e, m: meanInput ? meanInput.value.trim() : '' });
    });
    emoInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ok.click(); } });
    if (meanInput) meanInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); emoInput.focus(); } });

    document.body.appendChild(mask);
    document.addEventListener('keydown', onKey);
    setTimeout(() => { try { (meanInput || emoInput).focus(); } catch (err) { /* 忽略 */ } }, 30);
}

const SEE_PLUS_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5.4v13.2"/><path d="M5.4 12h13.2"/></svg>';
const SEE_MANAGE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.8" y="3.8" width="16.4" height="16.4" rx="5.2"/><path d="M8.6 12.3l2.5 2.5 4.4-4.6"/></svg>';

function renderStickerEmojiEditor(container, emojis, opts) {
    if (!container) return;
    opts = opts || {};
    const withMeaning = !!opts.withMeaning;
    const hideMeaning = !!opts.hideMeaning; // 含义存在数据里给 AI 用，但页面上不显示小字
    const titleText = opts.title || '表情';
    const norm = (arr) => (arr || []).map(x => {
        if (typeof x === 'string') return { e: x.trim(), m: '' };
        if (x && typeof x === 'object') return { e: String(x.e || '').trim(), m: String(x.m || '').trim() };
        return null;
    }).filter(x => x && x.e);
    let list = norm(emojis);
    let touched = false; // 用户动过手（加/删/改）之后就不再拿默认值兜底，删光了就真的空
    const shown = () => ((list.length || touched) ? list : norm(opts.defaults));
    const materialize = () => { if (!list.length && (opts.defaults || []).length) list = norm(opts.defaults); };
    const save = () => {
        touched = true;
        if (!opts.onChange) return;
        opts.onChange(withMeaning ? list.map(x => ({ e: x.e, m: x.m || '' })) : list.map(x => x.e));
    };
    let unfolded = false;
    let managing = false;
    const selected = [];

    function renderAll() {
        container.innerHTML = '';
        const base = shown();
        if (!base.length) { managing = false; selected.length = 0; }

        const fold = document.createElement('div');
        fold.className = 'see-fold' + (unfolded ? ' is-open' : '') + (managing ? ' is-managing' : '');

        const head = document.createElement('div');
        head.className = 'see-fold-head';
        const t = document.createElement('span');
        t.className = 'see-fold-title';
        t.textContent = titleText;
        const cnt = document.createElement('span');
        cnt.className = 'see-fold-count';
        cnt.textContent = base.length ? (base.length + ' 个') : '未添加';
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'see-fold-add see-glass-icon';
        addBtn.innerHTML = SEE_PLUS_ICON;
        addBtn.setAttribute('aria-label', '添加表情');
        addBtn.title = '添加表情';
        head.appendChild(t);
        head.appendChild(cnt);
        head.appendChild(addBtn);

        if (base.length) {
            const manageBtn = document.createElement('button');
            manageBtn.type = 'button';
            manageBtn.className = 'see-fold-manage see-glass-icon' + (managing ? ' is-on' : '');
            manageBtn.innerHTML = SEE_MANAGE_ICON;
            manageBtn.setAttribute('aria-label', managing ? '退出管理' : '管理表情');
            manageBtn.title = managing ? '退出管理' : '管理表情';
            manageBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                managing = !managing;
                selected.length = 0;
                if (managing) unfolded = true;
                renderAll();
            });
            head.appendChild(manageBtn);
        }

        const caret = document.createElement('span');
        caret.className = 'see-fold-caret';
        caret.textContent = '›';
        head.appendChild(caret);

        head.addEventListener('click', (ev) => {
            if (ev.target.closest('.see-fold-add') || ev.target.closest('.see-fold-manage')) return;
            unfolded = !unfolded;
            renderAll();
        });
        addBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            seeBuildModal(null, withMeaning, (item) => {
                materialize();
                if (shown().some(x => x.e === item.e)) { showToast('这个 emoji 已经在库里啦'); unfolded = true; renderAll(); return; }
                list.push(item);
                save();
                unfolded = true;
                renderAll();
            });
        });

        const body = document.createElement('div');
        body.className = 'see-fold-body';
        const wrap = document.createElement('div');
        wrap.className = 'see-chips';
        base.forEach((item) => {
            const isOn = managing && selected.indexOf(item.e) >= 0;
            const chip = document.createElement('span');
            chip.className = 'see-chip'
                + (withMeaning && !hideMeaning ? ' has-mean' : '')
                + (managing ? ' is-manage' : '')
                + (isOn ? ' is-selected' : '');

            const i = document.createElement('i');
            i.textContent = item.e;
            chip.appendChild(i);
            if (withMeaning && !hideMeaning) {
                const ml = document.createElement('em');
                ml.className = 'see-chip-mean';
                ml.textContent = item.m || '写含义';
                chip.appendChild(ml);
            }

            // 长按弹「编辑表情」：只在管理态，正常态长按不弹
            let pressTimer = null;
            let longPressed = false;
            const openEditor = () => {
                longPressed = true;
                materialize();
                seeBuildModal(item, withMeaning, (next) => {
                    const hit = list.find(v => v.e === item.e);
                    if (!hit) return;
                    if (next.e !== item.e && list.some(v => v.e === next.e)) { showToast('这个 emoji 已经在库里啦'); return; }
                    hit.e = next.e;
                    if (withMeaning) hit.m = next.m;
                    save();
                    renderAll();
                });
            };
            const startPress = () => {
                if (!managing || !withMeaning) return;
                longPressed = false;
                if (pressTimer) clearTimeout(pressTimer);
                pressTimer = setTimeout(() => { pressTimer = null; openEditor(); }, 480);
            };
            const cancelPress = () => {
                if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
            };
            if (managing && withMeaning) {
                chip.addEventListener('touchstart', startPress, { passive: true });
                chip.addEventListener('touchend', cancelPress);
                chip.addEventListener('touchmove', cancelPress);
                chip.addEventListener('touchcancel', cancelPress);
                chip.addEventListener('mousedown', startPress);
                chip.addEventListener('mouseup', cancelPress);
                chip.addEventListener('mouseleave', cancelPress);
            }

            if (managing) {
                const ck = document.createElement('span');
                ck.className = 'see-chip-check';
                ck.innerHTML = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 6.5"/></svg>';
                chip.appendChild(ck);
                chip.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    if (longPressed) { longPressed = false; return; }
                    const at = selected.indexOf(item.e);
                    if (at >= 0) selected.splice(at, 1); else selected.push(item.e);
                    renderAll();
                });
            } else {
                const x = document.createElement('b');
                x.textContent = '×';
                x.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    materialize();
                    list = list.filter(v => v.e !== item.e);
                    save();
                    renderAll();
                });
                chip.appendChild(x);
            }
            wrap.appendChild(chip);
        });
        if (base.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'see-empty';
            empty.textContent = '还没有添加，点右上角「＋ 添加」';
            wrap.appendChild(empty);
        }
        body.appendChild(wrap);

        if (managing) {
            const bar = document.createElement('div');
            bar.className = 'see-manage-bar';

            const info = document.createElement('span');
            info.className = 'see-manage-info';
            info.textContent = selected.length ? ('已选 ' + selected.length + ' 个') : '点表情选中';

            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'see-manage-del see-glass-btn' + (selected.length ? '' : ' is-off');
            del.textContent = '删除';
            del.disabled = !selected.length;
            del.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (!selected.length) return;
                const n = selected.length;
                const okDel = (typeof window.confirm === 'function')
                    ? window.confirm(`确定删除选中的 ${n} 个表情吗？`) : true;
                if (!okDel) return;
                materialize();
                list = list.filter(v => selected.indexOf(v.e) < 0);
                selected.length = 0;
                save();
                renderAll();
            });

            const done = document.createElement('button');
            done.type = 'button';
            done.className = 'see-manage-done';
            done.textContent = '完成';
            done.addEventListener('click', (ev) => {
                ev.stopPropagation();
                managing = false;
                selected.length = 0;
                renderAll();
            });

            bar.appendChild(info);
            bar.appendChild(del);
            bar.appendChild(done);
            body.appendChild(bar);
        }

        fold.appendChild(head);
        fold.appendChild(body);
        container.appendChild(fold);
    }

    renderAll();
}

// 供 ui.js 在主屏日夜切换时调用：让当前打开的角色设置页即时换风格 + 同步背景预设
window.CharSettingsTheme = {
    isHomeNight: function () { return csHomeNight(); },
    setHomeNight: function (v) {
        v = !!v;
        if (v === csHomeNight()) return;
        _csHomeNight = v;
        var ch = null;
        try {
            if (typeof db !== 'undefined' && db && Array.isArray(db.characters) && typeof currentChatId !== 'undefined') {
                ch = db.characters.find(function (c) { return c.id === currentChatId; }) || null;
            }
        } catch (e) { ch = null; }
        if (!ch) return;
        applySketchbookTheme(ch);
        var sel = document.getElementById('setting-char-ui-style');
        if (sel) sel.value = effectiveCharUiStyle(ch);
    },
    // 页面预设套用 / 恢复后强制刷新当前角色设置页（重读主屏夜间缓存，不因值没变而跳过）
    applyCurrent: function () {
        try { _csHomeNight = (typeof db !== 'undefined' && db && db.homeScreenMode) ? db.homeScreenMode !== 'day' : false; } catch (e) { _csHomeNight = false; }
        var ch = null;
        try {
            if (typeof db !== 'undefined' && db && Array.isArray(db.characters) && typeof currentChatId !== 'undefined') {
                ch = db.characters.find(function (c) { return c.id === currentChatId; }) || null;
            }
        } catch (e) { ch = null; }
        if (!ch) return;
        applySketchbookTheme(ch);
        var sel = document.getElementById('setting-char-ui-style');
        if (sel) sel.value = effectiveCharUiStyle(ch);
    }
};
