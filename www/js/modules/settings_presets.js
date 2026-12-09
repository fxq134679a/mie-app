// --- 预设管理逻辑 (气泡、人设、字体、提示音、全局CSS) ---

function _getBubblePresets() {
    return db.bubbleCssPresets || [];
}
function _saveBubblePresets(arr) {
    db.bubbleCssPresets = arr || [];
    saveData();
}

function populateBubblePresetSelect(selectId) { 
    const sel = document.getElementById(selectId); 
    if (!sel) return;
    const presets = _getBubblePresets();
    sel.innerHTML = '<option value="">— 选择预设 —</option>';
    presets.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        sel.appendChild(opt);
    });
}

// 应用预设时只精准回写预设真正携带的样式控件。
// 不要用 loadSettingsToSidebar() 整表重载：它会用数据库里的旧值覆盖用户还没点「保存」的所有输入，
// 典型后果就是「角色人设／群公告」等刚填完的文字凭空消失。
function syncStyleFieldsToForm(prefix, s) {
    if (!s) return;
    const set = (id, val, isCheck) => {
        const el = document.getElementById(prefix + id);
        if (!el || val === undefined) return;
        if (isCheck) el.checked = !!val; else el.value = val;
        el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set('theme-color', s.theme);
    set('bilingual-mode', s.bilingualModeEnabled, true);
    set('bilingual-style', s.bilingualBubbleStyle);
    set('avatar-mode', s.avatarMode);
    set('avatar-radius', s.avatarRadius);
    set('title-layout', s.titleLayout);
    set('show-timestamp', s.showTimestamp, true);
    set('timestamp-style', s.timestampStyle);
    set('bubble-blur', s.bubbleBlurEnabled, true);
    if (s.avatarRadius !== undefined) {
        const lv = document.getElementById(prefix + 'avatar-radius-value');
        if (lv) lv.textContent = s.avatarRadius + '%';
    }
}

async function applyPresetToCurrentChat(presetName) {
    const presets = _getBubblePresets();
    const preset = presets.find(p => p.name === presetName);
    if (!preset) { showToast('未找到该预设'); return; }
    
    let textarea;
    let authorNoteDiv;
    if (currentChatType === 'private') {
        textarea = document.getElementById('setting-custom-bubble-css');
        authorNoteDiv = document.getElementById('private-bubble-author-note');
    } else {
        textarea = document.getElementById('setting-group-custom-bubble-css');
        authorNoteDiv = document.getElementById('group-bubble-author-note');
    }
    if (textarea) textarea.value = preset.css;
    
    if (authorNoteDiv) {
        if (preset.authorNote && preset.authorNote.trim() !== '') {
            authorNoteDiv.textContent = `作者注释：${preset.authorNote}`;
            authorNoteDiv.style.display = 'block';
        } else {
            authorNoteDiv.style.display = 'none';
            authorNoteDiv.textContent = '';
        }
    }

    try {
        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        if (chat) {
            chat.customBubbleCss = preset.css;
            chat.useCustomBubbleCss = true;
            if (currentChatType === 'private') {
                document.getElementById('setting-use-custom-css').checked = true;
                document.getElementById('setting-custom-bubble-css').disabled = false;
            } else {
                document.getElementById('setting-group-use-custom-css').checked = true;
                document.getElementById('setting-group-custom-bubble-css').disabled = false;
            }
            
            if (preset.settings) {
                if (preset.settings.theme !== undefined) chat.theme = preset.settings.theme;
                if (preset.settings.chatBg !== undefined) {
                    chat.chatBg = preset.settings.chatBg;
                    if (typeof setChatRoomBgImage === 'function') setChatRoomBgImage(chat.chatBg || null);
                }
                if (preset.settings.bilingualModeEnabled !== undefined) chat.bilingualModeEnabled = preset.settings.bilingualModeEnabled;
                if (preset.settings.bilingualBubbleStyle !== undefined) chat.bilingualBubbleStyle = preset.settings.bilingualBubbleStyle;
                if (preset.settings.avatarMode !== undefined) chat.avatarMode = preset.settings.avatarMode;
                if (preset.settings.avatarRadius !== undefined) chat.avatarRadius = preset.settings.avatarRadius;
                if (preset.settings.bubbleBlurEnabled !== undefined) chat.bubbleBlurEnabled = preset.settings.bubbleBlurEnabled;
                if (preset.settings.titleLayout !== undefined) chat.titleLayout = preset.settings.titleLayout;
                if (preset.settings.showTimestamp !== undefined) chat.showTimestamp = preset.settings.showTimestamp;
                if (preset.settings.timestampStyle !== undefined) chat.timestampStyle = preset.settings.timestampStyle;
                
                if (currentChatType === 'private') {
                    syncStyleFieldsToForm('setting-', preset.settings);
                } else if (currentChatType === 'group') {
                    syncStyleFieldsToForm('setting-group-', preset.settings);
                }
                
                if (typeof renderMessages === 'function') {
                    renderMessages(false, true);
                }
            }
        }
    } catch(e){
        console.warn('applyPresetToCurrentChat: cannot write to db object', e);
    }

    try {
        
        let previewBox;
        if (currentChatType === 'private') {
            previewBox = document.getElementById('private-bubble-css-preview');
        } else {
            previewBox = document.getElementById('group-bubble-css-preview');
        }

        if (previewBox) {
            const themeKey = (currentChatType === 'private' ? db.characters.find(c => c.id === currentChatId).theme : db.groups.find(g => g.id === currentChatId).theme) || 'white_pink';
            updateBubbleCssPreview(previewBox, preset.css, false, colorThemes[themeKey]);
        }
        showToast('预设已应用到当前聊天并保存');
        await saveData();
    } catch(e){
        console.error('applyPresetToCurrentChat error', e);
    }
}

function saveCurrentTextareaAsPreset() {
    const textarea = document.getElementById('setting-custom-bubble-css') || document.getElementById('setting-group-custom-bubble-css');
    if (!textarea) return showToast('找不到自定义 CSS 文本框');
    const css = textarea.value.trim();
    
    let name = prompt('请输入预设名称（将覆盖同名预设）:');
    if (!name) return;
    
    const includeSettings = confirm('是否连带当前的各项美化设置（主题、聊天背景、头像圆角、气泡模糊等）一起保存进预设？');
    
    let settings = null;
    if (includeSettings) {
        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        if (chat) {
            settings = {
                theme: document.getElementById('setting-theme-color') ? document.getElementById('setting-theme-color').value : chat.theme,
                chatBg: chat.chatBg,
                bilingualModeEnabled: document.getElementById('setting-bilingual-mode') ? document.getElementById('setting-bilingual-mode').checked : chat.bilingualModeEnabled,
                bilingualBubbleStyle: document.getElementById('setting-bilingual-style') ? document.getElementById('setting-bilingual-style').value : chat.bilingualBubbleStyle,
                avatarMode: document.getElementById('setting-avatar-mode') ? document.getElementById('setting-avatar-mode').value : chat.avatarMode,
                avatarRadius: document.getElementById('setting-avatar-radius') ? parseInt(document.getElementById('setting-avatar-radius').value, 10) : chat.avatarRadius,
                bubbleBlurEnabled: document.getElementById('setting-bubble-blur') ? document.getElementById('setting-bubble-blur').checked : chat.bubbleBlurEnabled,
                titleLayout: document.getElementById('setting-title-layout') ? document.getElementById('setting-title-layout').value : chat.titleLayout,
                showTimestamp: document.getElementById('setting-show-timestamp') ? document.getElementById('setting-show-timestamp').checked : chat.showTimestamp,
                timestampStyle: document.getElementById('setting-timestamp-style') ? document.getElementById('setting-timestamp-style').value : chat.timestampStyle
            };
        }
    }

    const presets = _getBubblePresets();
    const idx = presets.findIndex(p => p.name === name);
    
    const presetData = { name, css };
    if (settings) {
        presetData.settings = settings;
    }
    
    if (idx >= 0) {
        presets[idx].css = css;
        if (settings) presets[idx].settings = settings;
        else delete presets[idx].settings;
    } else {
        presets.push(presetData);
    }
    
    _saveBubblePresets(presets);
    populateBubblePresetSelect('bubble-preset-select'); 
    populateBubblePresetSelect('group-bubble-preset-select');
    showToast('预设已保存');
}

/* ===== 自定义气泡预设：选择弹窗 / 预览弹窗 / 全屏管理页 ===== */

// 原尺寸预览弹窗：img 不设宽高 → 上传什么形状（正方形/长方形）就按什么尺寸显示
function openBubblePresetPreview(presetName) {
    const presets = _getBubblePresets();
    const preset = presets.find(p => p.name === presetName);
    if (!preset) return showToast('未找到该预设');
    if (!preset.previewImg) {
        return showToast('该预设还没有预览图，可在气泡库右上角 ＋ → 管理聊天预设里上传');
    }
    // 放大预览也渲染进 Shadow DOM，避免泄漏的气泡 CSS（!important）把图片压扁
    let ovHost = document.getElementById('bubble-preset-preview-modal');
    if (!ovHost) {
        ovHost = document.createElement('div');
        ovHost.id = 'bubble-preset-preview-modal';
        ovHost.style.cssText = 'position:fixed;inset:0;z-index:10080;display:none;pointer-events:none;margin:0;padding:0;border:0;background:transparent;';
        document.body.appendChild(ovHost);
    }
    const pvRoot = ovHost.shadowRoot || ovHost.attachShadow({ mode: 'open' });
    pvRoot.innerHTML = [
        '<style>',
        ':host{all:initial;}',
        '.bppv-root{position:fixed;inset:0;z-index:10080;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;pointer-events:auto;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#000;}',
        '.bppv-box{background:#fff;border-radius:16px;max-width:92vw;max-height:82vh;padding:10px;position:relative;}',
        '.bppv-close{position:absolute;top:6px;right:8px;border:none;background:rgba(0,0,0,0.05);border-radius:50%;width:26px;height:26px;font-size:14px;color:#666;cursor:pointer;}',
        '.bppv-title{text-align:center;font-size:14px;font-weight:600;color:#333;margin:4px 0 8px;}',
        '.bppv-img{display:block;max-width:calc(92vw - 20px);max-height:calc(82vh - 60px);width:auto;height:auto;border:0;margin:0;border-radius:10px;}',
        '</style>',
        '<div class="bppv-root">',
        '<div class="bppv-box">',
        '<button type="button" class="bppv-close">✕</button>',
        '<div class="bppv-title">' + _bppEsc(presetName) + '</div>',
        '<img class="bppv-img" src="' + preset.previewImg + '" alt="预设预览">',
        '</div>',
        '</div>'
    ].join('');
    // 全屏选择页（10060）之上放大查看
    ovHost.style.zIndex = '10080';
    ovHost.style.display = 'block';
    const pvClose = () => { ovHost.style.display = 'none'; };
    pvRoot.querySelector('.bppv-close').addEventListener('click', pvClose);
    pvRoot.querySelector('.bppv-root').addEventListener('click', (e) => { if (e.target.classList && e.target.classList.contains('bppv-root')) pvClose(); });
}

// 选择预设：全屏页面，与管理聊天预设一致的一行一行列表（预设名 + 👁 预览 + 应用），不显示预览图
// 渲染进 Shadow DOM：角色设置可能应用了带 !important 的气泡美化 CSS，会把普通弹层压成细条，shadow 里完全隔离
function _bppEsc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 选择预设卡片上的「查看预览图」图标：纯黑线性眼睛，不再用 emoji
const BPP_EYE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">'
    + '<path d="M2.2 12s3.5-6.3 9.8-6.3 9.8 6.3 9.8 6.3-3.5 6.3-9.8 6.3S2.2 12 2.2 12Z" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<circle cx="12" cy="12" r="2.7" stroke-linecap="round"/>'
    + '</svg>';
function openBubblePresetPicker() {
    const presets = _getBubblePresets();
    if (!presets.length) return showToast('暂无预设');
    let host = document.getElementById('bubble-preset-picker-modal');
    if (!host) {
        host = document.createElement('div');
        host.id = 'bubble-preset-picker-modal';
        document.body.appendChild(host);
    }
    // 宿主节点本身也可能被泄漏的气泡 CSS 命中，用行内样式锁死布局与显隐
    host.style.cssText = 'position:fixed;inset:0;z-index:10060;display:none;pointer-events:none;margin:0;padding:0;border:0;background:transparent;';
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });

    const rowsHtml = presets.map((p, idx) => {
        const name = _bppEsc(p.name);
        return '<div class="bpp-card" data-idx="' + idx + '" data-nm="' + String(p.name || '').toLowerCase().replace(/"/g, '&quot;') + '">'
            + '<div class="bpp-name">' + name + '</div>'
            + '<div class="bpp-act">'
            + '<button type="button" class="bpp-eye" data-name="' + name + '" title="查看预览图" aria-label="查看预览图">' + BPP_EYE_SVG + '</button>'
            + '<button type="button" class="bpp-apply" data-name="' + name + '">应用</button>'
            + '</div>'
            + '</div>';
    }).join('');

    root.innerHTML = [
        '<style>',
        ':host{all:initial;}',
        '.bpp-root{position:fixed;inset:0;z-index:10060;display:flex;flex-direction:column;background:radial-gradient(130% 70% at 50% 0%,#ffffff 0%,#fdfdfd 52%,#f6f6f6 100%);pointer-events:auto;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#000;}',
        '.bpp-head{flex:none;display:flex;align-items:center;gap:6px;padding:56px 14px 12px;background:rgba(255,255,255,.78);border-bottom:.5px solid rgba(0,0,0,.08);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px) saturate(180%);}',
        '.bpp-back{flex:none;width:34px;height:34px;border:none;background:rgba(0,0,0,.05);border-radius:50%;font-size:22px;line-height:1;color:#000;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0 0 3px 0;}',
        '.bpp-title{flex:1;text-align:center;font-size:16px;font-weight:600;color:#000;letter-spacing:.3px;}',
        '.bpp-search{flex:none;width:34px;height:34px;border:none;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent;}',
        '.bpp-search svg,.bpp-searchwrap svg{width:18px;height:18px;display:block;stroke:#111;fill:none;stroke-width:1.7;stroke-linecap:round;}',
        '.bpp-searchwrap{flex:1;display:none;align-items:center;gap:7px;height:34px;padding:0 10px;border-radius:12px;background:rgba(0,0,0,.06);}',
        '.bpp-searchwrap svg{flex:none;width:15px;height:15px;stroke:rgba(0,0,0,.45);}',
        '.bpp-searchwrap input{flex:1;min-width:0;border:0;background:transparent;font:inherit;font-size:14px;color:#111;outline:none;padding:0;}',
        '.bpp-cancel{flex:none;display:none;border:none;background:transparent;font:inherit;font-size:14px;font-weight:500;color:#0a84ff;cursor:pointer;padding:0 2px;}',
        '.bpp-head.searching .bpp-title,.bpp-head.searching .bpp-search{display:none;}',
        '.bpp-head.searching .bpp-searchwrap,.bpp-head.searching .bpp-cancel{display:flex;}',
        '.bpp-list{flex:1;overflow-y:auto;padding:14px 16px calc(24px + env(safe-area-inset-bottom,0px));-webkit-overflow-scrolling:touch;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-content:start;}',
        '.bpp-card{display:flex;flex-direction:column;gap:11px;padding:12px;border-radius:16px;background:rgba(255,255,255,.92);border:.5px solid rgba(0,0,0,.07);box-shadow:0 8px 20px rgba(20,22,30,.07),inset 0 1px 0 rgba(255,255,255,.9);}',
        '.bpp-name{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:14px;font-weight:600;letter-spacing:.2px;color:#111;line-height:1.3;}',
        '.bpp-act{display:flex;align-items:center;gap:8px;}',
        '.bpp-eye,.bpp-apply{height:30px;border:.5px solid rgba(0,0,0,.13);background:#fff;color:#111;font:inherit;font-size:12px;font-weight:600;line-height:1;border-radius:10px;cursor:pointer;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent;}',
        '.bpp-eye{flex:none;width:36px;padding:0;}',
        '.bpp-eye svg{width:17px;height:17px;display:block;stroke:#111;fill:none;stroke-width:1.6;}',
        '.bpp-apply{flex:1;}',
        '.bpp-apply:active{background:#111;color:#fff;}',
        '.bpp-eye:active{background:rgba(0,0,0,.06);}',
        '.bpp-none{grid-column:1/-1;display:none;padding:36px 0;text-align:center;font-size:13px;color:rgba(0,0,0,.42);letter-spacing:.5px;}',
        '</style>',
        '<div class="bpp-root">',
        '<div class="bpp-head">',
        '<button type="button" class="bpp-back">‹</button>',
        '<div class="bpp-title">选择预设</div>',
        '<button type="button" class="bpp-search" title="搜索预设">'
        + '<svg viewBox="0 0 24 24"><circle cx="10.6" cy="10.6" r="6.6"/><path d="M15.6 15.6 21 21"/></svg>'
        + '</button>',
        '<div class="bpp-searchwrap"><svg viewBox="0 0 24 24"><circle cx="10.6" cy="10.6" r="6.6"/><path d="M15.6 15.6 21 21"/></svg><input type="text" placeholder="搜索预设名称" /></div>',
        '<button type="button" class="bpp-cancel">取消</button>',
        '</div>',
        '<div class="bpp-list">' + rowsHtml + '<div class="bpp-none">没有找到这个预设</div></div>',
        '</div>'
    ].join('');

    const close = () => { host.style.display = 'none'; };
    root.querySelector('.bpp-back').addEventListener('click', close);

    // 右上角搜索：点了标题变成搜索框，边打边筛卡片；取消/回车退出
    const head = root.querySelector('.bpp-head');
    const sBtn = root.querySelector('.bpp-search');
    const sInput = root.querySelector('.bpp-searchwrap input');
    const sCancel = root.querySelector('.bpp-cancel');
    const sNone = root.querySelector('.bpp-none');
    const cards = Array.prototype.slice.call(root.querySelectorAll('.bpp-card'));
    const filterCards = () => {
        const kw = sInput.value.trim().toLowerCase();
        let hit = 0;
        cards.forEach(c => {
            const ok = !kw || String(c.dataset.nm || '').indexOf(kw) >= 0;
            c.style.display = ok ? '' : 'none';
            if (ok) hit++;
        });
        sNone.style.display = hit ? 'none' : 'block';
        const list = root.querySelector('.bpp-list');
        if (list) list.scrollTop = 0;
    };
    sBtn.addEventListener('click', () => {
        head.classList.add('searching');
        sInput.value = '';
        filterCards();
        setTimeout(() => sInput.focus(), 40);
    });
    sCancel.addEventListener('click', () => {
        head.classList.remove('searching');
        sInput.value = '';
        filterCards();
    });
    sInput.addEventListener('input', filterCards);
    sInput.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Enter') sCancel.click(); });

    // 眼睛 → 放大查看预览图；没上传预览图的提示
    root.querySelectorAll('.bpp-eye').forEach(btn => {
        btn.addEventListener('click', () => {
            const presets2 = _getBubblePresets();
            const p = presets2.find(x => x.name === btn.dataset.name);
            if (!p) return showToast('未找到该预设');
            if (!p.previewImg) return showToast('该预设还没有预览图，可在气泡库 ＋ → 管理聊天预设里上传');
            openBubblePresetPreview(btn.dataset.name);
        });
    });
    // 「应用」→ 预设 CSS 自动填进文本框并应用到当前聊天
    root.querySelectorAll('.bpp-apply').forEach(btn => {
        btn.addEventListener('click', () => {
            close();
            applyPresetToCurrentChat(btn.dataset.name);
        });
    });

    host.style.display = 'block';
}

// 管理聊天预设：全屏页面（所有预设 + 上传预览图 / 重命名 / 删除）
let _bpfsTargetIdx = -1;
function openManagePresetsModal() {
    let ov = document.getElementById('bubble-presets-fullscreen');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'bubble-presets-fullscreen';
        // z-index 要高于气泡库（10000）和加号菜单（10015），否则会被气泡库整个盖住
        ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:#f2f3f7;display:none;flex-direction:column;';
        ov.innerHTML = '<div style="flex:none;display:flex;align-items:center;padding:56px 14px 14px;background:#fff;border-bottom:0.5px solid rgba(0,0,0,0.08);">'
            + '<button type="button" id="bpfs-back" style="border:none;background:none;font-size:26px;line-height:1;color:#333;padding:0 8px;cursor:pointer;">‹</button>'
            + '<div style="flex:1;text-align:center;font-size:16px;font-weight:600;color:#111;margin-right:42px;">管理聊天预设</div>'
            + '</div>'
            + '<div id="bpfs-list" style="flex:1;overflow-y:auto;padding:14px;"></div>'
            + '<input type="file" id="bpfs-file" accept="image/*" style="display:none">';
        document.body.appendChild(ov);
        ov.querySelector('#bpfs-back').addEventListener('click', () => { ov.style.display = 'none'; });
        ov.querySelector('#bpfs-file').addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file || _bpfsTargetIdx < 0) return;
            try {
                const url = (typeof compressImage === 'function')
                    ? await compressImage(file, { quality: 0.85, maxWidth: 1600, maxHeight: 1600 }) // 保持原比例，仅限最大边
                    : await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); });
                const presets = _getBubblePresets();
                if (presets[_bpfsTargetIdx]) {
                    presets[_bpfsTargetIdx].previewImg = url;
                    _saveBubblePresets(presets);
                    showToast('预览图已保存（保持原比例尺寸）');
                }
                _renderBpfsList();
            } catch (err) {
                console.warn('[bubblePresets] 预览图保存失败', err);
                showToast('图片过大或保存失败，请换一张');
            }
            e.target.value = '';
        });
    }
    // 旧节点也强制提到气泡库之上，避免之前创建过的节点沿用低层级
    ov.style.zIndex = '10050';
    _renderBpfsList();
    ov.style.display = 'flex';
}

/* 应用内确认弹窗（不用原生 confirm，WebView 里原生 confirm 容易不显示/样式突兀） */
function _bpfsConfirm(text, onOk) {
    let ov = document.getElementById('bpfs-confirm');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'bpfs-confirm';
        ov.style.cssText = 'position:fixed;inset:0;z-index:10070;background:rgba(0,0,0,0.35);display:none;align-items:center;justify-content:center;padding:0 34px;';
        ov.innerHTML = '<div style="width:100%;max-width:300px;background:#fff;border-radius:16px;overflow:hidden;text-align:center;">'
            + '<div style="padding:22px 18px 18px;font-size:14px;line-height:1.55;color:#333;" id="bpfs-confirm-text"></div>'
            + '<div style="display:flex;border-top:0.5px solid rgba(0,0,0,0.08);">'
            + '<button type="button" id="bpfs-confirm-cancel" style="flex:1;padding:13px 0;border:none;background:#fff;font-size:15px;color:#666;cursor:pointer;">取消</button>'
            + '<button type="button" id="bpfs-confirm-ok" style="flex:1;padding:13px 0;border:none;border-left:0.5px solid rgba(0,0,0,0.08);background:#fff;font-size:15px;font-weight:600;color:#e53935;cursor:pointer;">删除</button>'
            + '</div></div>';
        document.body.appendChild(ov);
    }
    const txt = ov.querySelector('#bpfs-confirm-text');
    const okBtn = ov.querySelector('#bpfs-confirm-ok');
    const cancelBtn = ov.querySelector('#bpfs-confirm-cancel');
    if (txt) txt.textContent = text;
    const close = () => { ov.style.display = 'none'; };
    okBtn.onclick = () => { close(); if (typeof onOk === 'function') onOk(); };
    cancelBtn.onclick = close;
    ov.onclick = (e) => { if (e.target === ov) close(); };
    ov.style.display = 'flex';
}

/* 管理页图标按钮（svg 行内图标，页面更简洁） */
const BPFS_ICON_BTN_CSS = 'width:28px;height:28px;flex:none;border:none;border-radius:50%;background:rgba(0,0,0,0.06);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;color:#444;';
const BPFS_ICON_SVG_ATTR = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;"';
const BPFS_ICONS = {
    view: '<svg ' + BPFS_ICON_SVG_ATTR + '><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    upload: '<svg ' + BPFS_ICON_SVG_ATTR + '><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    rename: '<svg ' + BPFS_ICON_SVG_ATTR + '><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>',
    del: '<svg ' + BPFS_ICON_SVG_ATTR + '><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
};

function _renderBpfsList() {
    const list = document.getElementById('bpfs-list');
    if (!list) return;
    list.innerHTML = '';
    const presets = _getBubblePresets();
    if (!presets.length) {
        list.innerHTML = '<p style="color:#888;margin:20px 0;text-align:center;">暂无预设<br><span style="font-size:12px;">在聊天设置页自定义气泡 CSS 后点「存」即可保存</span></p>';
        return;
    }
    presets.forEach((p, idx) => {
        const card = document.createElement('div');
        card.style.cssText = 'background:#fff;border-radius:14px;padding:10px 12px;margin-bottom:10px;box-shadow:0 1px 4px rgba(0,0,0,0.05);';
        card.innerHTML = '<div style="display:flex;align-items:center;gap:8px;">'
            + '<div style="flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:15px;font-weight:600;color:#111;">' + _bppEsc(p.name) + '</div>'
            + '<button type="button" class="bpfs-view-btn" title="查看预览" style="' + BPFS_ICON_BTN_CSS + '">' + BPFS_ICONS.view + '</button>'
            + '<button type="button" class="bpfs-upload-btn" title="上传预览图" style="' + BPFS_ICON_BTN_CSS + '">' + BPFS_ICONS.upload + '</button>'
            + '<button type="button" class="bpfs-rename-btn" title="重命名" style="' + BPFS_ICON_BTN_CSS + '">' + BPFS_ICONS.rename + '</button>'
            + '<button type="button" class="bpfs-del-btn" title="删除" style="' + BPFS_ICON_BTN_CSS + 'color:#e53935;background:rgba(229,57,53,0.08);">' + BPFS_ICONS.del + '</button>'
            + '</div>';
        card.querySelector('.bpfs-upload-btn').addEventListener('click', () => {
            _bpfsTargetIdx = idx;
            document.getElementById('bpfs-file').click();
        });
        card.querySelector('.bpfs-view-btn').addEventListener('click', () => openBubblePresetPreview(p.name));
        card.querySelector('.bpfs-rename-btn').addEventListener('click', () => {
            const newName = prompt('输入新名称：', p.name);
            if (!newName) return;
            const all = _getBubblePresets();
            all[idx].name = newName;
            _saveBubblePresets(all);
            populateBubblePresetSelect('bubble-preset-select');
            populateBubblePresetSelect('group-bubble-preset-select');
            _renderBpfsList();
        });
        card.querySelector('.bpfs-del-btn').addEventListener('click', () => {
            _bpfsConfirm('确定删除预设「' + p.name + '」吗？', () => {
                const all = _getBubblePresets();
                all.splice(idx, 1);
                _saveBubblePresets(all);
                populateBubblePresetSelect('bubble-preset-select');
                populateBubblePresetSelect('group-bubble-preset-select');
                _renderBpfsList();
                showToast('已删除预设');
            });
        });
        list.appendChild(card);
    });
}

function _getMyPersonaPresets() {
    return db.myPersonaPresets || [];
}
function _saveMyPersonaPresets(arr) {
    db.myPersonaPresets = arr || [];
    saveData();
}

function populateMyPersonaSelect() {
    const sel = document.getElementById('mypersona-preset-select');
    if (!sel) return;
    const presets = _getMyPersonaPresets();
    sel.innerHTML = '<option value="">— 选择预设 —</option>';
    presets.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        sel.appendChild(opt);
    });
}

function saveCurrentMyPersonaAsPreset() {
    const personaEl = document.getElementById('setting-my-persona');
    const avatarEl = document.getElementById('setting-my-avatar-preview');
    if (!personaEl || !avatarEl) return showToast('找不到我的人设或头像控件');
    const persona = personaEl.value.trim();
    const avatar = avatarEl.src || '';
    if (!persona && !avatar) return showToast('人设和头像都为空，无法保存');
    const name = prompt('请输入预设名称（将覆盖同名预设）：');
    if (!name) return;
    const presets = _getMyPersonaPresets();
    const idx = presets.findIndex(p => p.name === name);
    const preset = { name, persona, avatar };
    if (idx >= 0) presets[idx] = preset; else presets.push(preset);
    _saveMyPersonaPresets(presets);
    populateMyPersonaSelect();
    showToast('我的人设预设已保存');
}

async function applyMyPersonaPresetToCurrentChat(presetName) {
    const presets = _getMyPersonaPresets();
    const p = presets.find(x => x.name === presetName);
    if (!p) { showToast('未找到该预设'); return; }

    // 防清空
    const newPersona = (p.persona || '').trim();
    const newAvatar = p.avatar || '';
    if (!newPersona && !newAvatar) {
        showToast('该预设没有内容，未做任何修改');
        return;
    }

    const personaEl = document.getElementById('setting-my-persona');
    const avatarEl = document.getElementById('setting-my-avatar-preview');
    if (personaEl) {
        if (newPersona) personaEl.value = newPersona;
        else showToast('该预设没有填写人设文字，已保留原人设');
    }
    if (avatarEl && newAvatar) avatarEl.src = newAvatar;

    try {
        if (currentChatType === 'private') {
            const e = db.characters.find(c => c.id === currentChatId);
            if (e) {
                if (newPersona) e.myPersona = newPersona;
                if (newAvatar) e.myAvatar = newAvatar;
                await saveData();
                showToast('预设已应用并保存到当前聊天');
                if (typeof renderChatList === 'function') try{ renderChatList(); }catch(e){}
            }
        } else {
            showToast('预设已应用到界面（未检测到当前聊天保存入口）');
        }
    } catch(err) {
        console.error('applyMyPersonaPresetToCurrentChat error', err);
    }
}

function openManageMyPersonaModal() {
    const modal = document.getElementById('mypersona-presets-modal');
    const list = document.getElementById('mypersona-presets-list');
    if (!modal || !list) return;
    list.innerHTML = '';
    const presets = _getMyPersonaPresets();
    if (!presets.length) list.innerHTML = '<p style="color:#888;margin:6px 0;">暂无预设</p>';
    presets.forEach((p, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '8px 0';
        row.style.borderBottom = '1px solid #f0f0f0';

        const nameDiv = document.createElement('div');
        nameDiv.style.flex = '1';
        nameDiv.style.whiteSpace = 'nowrap';
        nameDiv.style.overflow = 'hidden';
        nameDiv.style.textOverflow = 'ellipsis';
        nameDiv.textContent = p.name;
        row.appendChild(nameDiv);

        const btnWrap = document.createElement('div');
        btnWrap.style.display = 'flex';
        btnWrap.style.gap = '6px';

        const applyBtn = document.createElement('button');
        applyBtn.className = 'btn btn-primary';
        applyBtn.style.padding = '6px 8px;border-radius:8px';
        applyBtn.textContent = '应用';
        applyBtn.onclick = function(){ applyMyPersonaPresetToCurrentChat(p.name); modal.style.display = 'none'; };

        const renameBtn = document.createElement('button');
        renameBtn.className = 'btn';
        renameBtn.style.padding = '6px 8px;border-radius:8px';
        renameBtn.textContent = '重命名';
        renameBtn.onclick = function(){
            const newName = prompt('输入新名称：', p.name);
            if (!newName) return;
            const all = _getMyPersonaPresets();
            all[idx].name = newName;
            _saveMyPersonaPresets(all);
            openManageMyPersonaModal();
            populateMyPersonaSelect();
        };

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'btn';
        deleteBtn.style.padding = '6px 8px;border-radius:8px;color:#e53935';
        deleteBtn.textContent = '删除';
        deleteBtn.onclick = function(){
            if (!confirm('确认删除该预设？')) return;
            const all = _getMyPersonaPresets();
            all.splice(idx,1);
            _saveMyPersonaPresets(all);
            openManageMyPersonaModal();
            populateMyPersonaSelect();
        };

        btnWrap.appendChild(applyBtn);
        btnWrap.appendChild(renameBtn);
        btnWrap.appendChild(deleteBtn);
        row.appendChild(btnWrap);

        list.appendChild(row);
    });

    modal.style.display = 'flex';
}

function _getFontPresets() {
    return db.fontPresets || [];
}
function _saveFontPresets(arr) {
    db.fontPresets = arr || [];
    saveData();
}

function populateFontPresetSelect() {
    const sel = document.getElementById('font-preset-select');
    if (!sel) return;
    const presets = _getFontPresets();
    sel.innerHTML = '<option value="">— 选择预设 —</option>';
    presets.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        if (p.isCustom && p.fontFamily) {
            opt.style.fontFamily = p.fontFamily;
        }
        sel.appendChild(opt);
    });
}

function saveCurrentFontAsPreset() {
    const fontUrlInput = document.getElementById('customize-font-url');
    if (!fontUrlInput) return showToast('找不到字体 URL 输入框');
    const url = fontUrlInput.value.trim();
    if (!url) return showToast('字体 URL 为空，无法保存');
    
    let name = prompt('请输入预设名称（将覆盖同名预设）：');
    if (!name) return;
    
    const presets = _getFontPresets();
    const idx = presets.findIndex(p => p.name === name);
    const preset = { name, url, isCustom: false };
    
    if (idx >= 0) presets[idx] = preset; 
    else presets.push(preset);
    
    _saveFontPresets(presets);
    populateFontPresetSelect();
    showToast('字体预设已保存');
}

async function applyFontPreset(name) {
    const presets = _getFontPresets();
    const p = presets.find(x => x.name === name);
    if (!p) return showToast('未找到该预设');
    
    const fontUrlInput = document.getElementById('customize-font-url');
    if (fontUrlInput) {
        fontUrlInput.value = p.isCustom ? '[本地字体] ' + p.name : (p.url || '');
    }
    
    if (p.isCustom) {
        db.fontUrl = p.fontFamily;
        await saveData();
        applyGlobalFont(p.fontFamily, true);
    } else {
        db.fontUrl = p.url;
        await saveData();
        applyGlobalFont(p.url, false);
    }
    showToast('已应用字体预设');
}

function openFontManageModal() {
    const modal = document.getElementById('font-presets-modal');
    const list = document.getElementById('font-presets-list');
    if (!modal || !list) return;
    
    list.innerHTML = '';
    const presets = _getFontPresets();
    if (!presets.length) list.innerHTML = '<p style="color:#888;margin:6px 0;">暂无预设</p>';
    
    presets.forEach((p, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '8px 0';
        row.style.borderBottom = '1px solid #f0f0f0';

        const nameDiv = document.createElement('div');
        nameDiv.style.flex = '1';
        nameDiv.style.whiteSpace = 'nowrap';
        nameDiv.style.overflow = 'hidden';
        nameDiv.style.textOverflow = 'ellipsis';
        nameDiv.textContent = p.name;
        if (p.isCustom && p.fontFamily) {
            nameDiv.style.fontFamily = p.fontFamily;
        }
        row.appendChild(nameDiv);

        const btnWrap = document.createElement('div');
        btnWrap.style.display = 'flex';
        btnWrap.style.gap = '6px';

        const applyBtn = document.createElement('button');
        applyBtn.className = 'btn btn-primary';
        applyBtn.style.padding = '6px 8px;border-radius:8px';
        applyBtn.textContent = '应用';
        applyBtn.onclick = function(){ applyFontPreset(p.name); modal.style.display = 'none'; };

        const renameBtn = document.createElement('button');
        renameBtn.className = 'btn';
        renameBtn.style.padding = '6px 8px;border-radius:8px';
        renameBtn.textContent = '重命名';
        renameBtn.onclick = function(){
            const newName = prompt('输入新名称：', p.name);
            if (!newName) return;
            const all = _getFontPresets();
            all[idx].name = newName;
            _saveFontPresets(all);
            openFontManageModal();
            populateFontPresetSelect();
        };

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'btn';
        deleteBtn.style.padding = '6px 8px;border-radius:8px;color:#e53935';
        deleteBtn.textContent = '删除';
        deleteBtn.onclick = async function(){
            if (!confirm('确认删除该预设？')) return;
            const all = _getFontPresets();
            const deletedPreset = all.splice(idx,1)[0];
            _saveFontPresets(all);
            
            if (deletedPreset.isCustom && deletedPreset.id) {
                try {
                    await dexieDB.customFonts.delete(deletedPreset.id);
                    if (window.MieFontStore) { try { MieFontStore.remove(deletedPreset.id); } catch (e) { } }
                    document.fonts.forEach(font => {
                        if (font.family === deletedPreset.fontFamily) {
                            document.fonts.delete(font);
                        }
                    });
                } catch (e) {
                    console.error('Failed to delete custom font from DB:', e);
                }
            }
            
            openFontManageModal();
            populateFontPresetSelect();
        };

        btnWrap.appendChild(applyBtn);
        btnWrap.appendChild(renameBtn);
        btnWrap.appendChild(deleteBtn);
        row.appendChild(btnWrap);

        list.appendChild(row);
    });

    modal.style.display = 'flex';
}

function setupPresetFeatures() {
    const saveBtn = document.getElementById('api-save-preset');
    const manageBtn = document.getElementById('api-manage-presets');
    const applyBtn = document.getElementById('api-apply-preset');
    const select = document.getElementById('api-preset-select');
    const modalClose = document.getElementById('api-close-modal');
    const importBtn = document.getElementById('api-import-presets');
    const exportBtn = document.getElementById('api-export-presets');

    if (saveBtn) saveBtn.addEventListener('click', saveCurrentApiAsPreset);
    if (manageBtn) manageBtn.addEventListener('click', openApiManageModal);
    if (applyBtn) applyBtn.addEventListener('click', function(){ const v=select.value; if(!v) return showToast('请选择预设'); applyApiPreset(v); });
    if (modalClose) modalClose.addEventListener('click', function(){ document.getElementById('api-presets-modal').style.display='none'; });
    if (importBtn) importBtn.addEventListener('click', importApiPresets);
    if (exportBtn) exportBtn.addEventListener('click', exportApiPresets);
    
    const bubbleApplyBtn = document.getElementById('apply-preset-btn');
    const bubbleSaveBtn = document.getElementById('save-preset-btn');
    const bubbleManageBtn = document.getElementById('manage-presets-btn');
    const bubbleModalClose = document.getElementById('close-presets-modal');

    const groupBubbleApplyBtn = document.getElementById('group-apply-preset-btn');
    const groupBubbleSaveBtn = document.getElementById('group-save-preset-btn');
    const groupBubbleManageBtn = document.getElementById('group-manage-presets-btn');

    // 导出/导入相关元素
    const exportBubbleBtn = document.getElementById('export-preset-btn');
    const groupExportBubbleBtn = document.getElementById('group-export-preset-btn');
    const importBubbleBtn = document.getElementById('import-preset-btn');
    const groupImportBubbleBtn = document.getElementById('group-import-preset-btn');
    const bubbleImportInput = document.getElementById('bubble-preset-import-input');
    
    const exportModal = document.getElementById('export-bubble-preset-modal');
    const exportNameInput = document.getElementById('export-bubble-preset-name');
    const exportIncludeYes = document.getElementById('export-bubble-include-yes');
    const exportIncludeNo = document.getElementById('export-bubble-include-no');
    const exportAuthorNote = document.getElementById('export-bubble-author-note');
    const confirmExportBtn = document.getElementById('confirm-export-bubble-btn');
    const cancelExportBtn = document.getElementById('cancel-export-bubble-btn');
    
    let exportIncludeSettings = null; // null: 未选择, true: 是, false: 否

    function openExportModal() {
        exportNameInput.value = '';
        exportAuthorNote.value = '';
        exportIncludeSettings = null;
        exportIncludeYes.classList.remove('btn-primary');
        exportIncludeYes.classList.add('btn-neutral');
        exportIncludeNo.classList.remove('btn-primary');
        exportIncludeNo.classList.add('btn-neutral');
        confirmExportBtn.disabled = true;
        exportModal.style.display = 'flex';
    }

    if (exportIncludeYes) {
        exportIncludeYes.addEventListener('click', () => {
            exportIncludeSettings = true;
            exportIncludeYes.classList.remove('btn-neutral');
            exportIncludeYes.classList.add('btn-primary');
            exportIncludeNo.classList.remove('btn-primary');
            exportIncludeNo.classList.add('btn-neutral');
            confirmExportBtn.disabled = false;
        });
    }

    if (exportIncludeNo) {
        exportIncludeNo.addEventListener('click', () => {
            exportIncludeSettings = false;
            exportIncludeNo.classList.remove('btn-neutral');
            exportIncludeNo.classList.add('btn-primary');
            exportIncludeYes.classList.remove('btn-primary');
            exportIncludeYes.classList.add('btn-neutral');
            confirmExportBtn.disabled = false;
        });
    }

    if (cancelExportBtn) {
        cancelExportBtn.addEventListener('click', () => {
            exportModal.style.display = 'none';
        });
    }

    if (confirmExportBtn) {
        confirmExportBtn.addEventListener('click', () => {
            const name = exportNameInput.value.trim();
            if (!name) return showToast('请输入预设名称');
            
            const textarea = currentChatType === 'private' ? document.getElementById('setting-custom-bubble-css') : document.getElementById('setting-group-custom-bubble-css');
            const css = textarea ? textarea.value.trim() : '';
            
            const presetData = {
                name: name,
                css: css,
                authorNote: exportAuthorNote.value.trim()
            };

            if (exportIncludeSettings) {
                const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
                if (chat) {
                    presetData.settings = {
                        theme: document.getElementById('setting-theme-color') ? document.getElementById('setting-theme-color').value : chat.theme,
                        chatBg: chat.chatBg,
                        bilingualModeEnabled: document.getElementById('setting-bilingual-mode') ? document.getElementById('setting-bilingual-mode').checked : chat.bilingualModeEnabled,
                        bilingualBubbleStyle: document.getElementById('setting-bilingual-style') ? document.getElementById('setting-bilingual-style').value : chat.bilingualBubbleStyle,
                        avatarMode: document.getElementById('setting-avatar-mode') ? document.getElementById('setting-avatar-mode').value : chat.avatarMode,
                        avatarRadius: document.getElementById('setting-avatar-radius') ? parseInt(document.getElementById('setting-avatar-radius').value, 10) : chat.avatarRadius,
                        bubbleBlurEnabled: document.getElementById('setting-bubble-blur') ? document.getElementById('setting-bubble-blur').checked : chat.bubbleBlurEnabled,
                        titleLayout: document.getElementById('setting-title-layout') ? document.getElementById('setting-title-layout').value : chat.titleLayout,
                        showTimestamp: document.getElementById('setting-show-timestamp') ? document.getElementById('setting-show-timestamp').checked : chat.showTimestamp,
                        timestampStyle: document.getElementById('setting-timestamp-style') ? document.getElementById('setting-timestamp-style').value : chat.timestampStyle
                    };
                }
            }

            const blob = new Blob([JSON.stringify(presetData, null, 2)], {type: 'application/json'});
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; 
            a.download = `bubble_preset_${name}.json`; 
            document.body.appendChild(a); 
            a.click(); 
            a.remove();
            URL.revokeObjectURL(url);
            
            exportModal.style.display = 'none';
            showToast('预设已导出');
        });
    }

    if (exportBubbleBtn) exportBubbleBtn.addEventListener('click', openExportModal);
    if (groupExportBubbleBtn) groupExportBubbleBtn.addEventListener('click', openExportModal);

    if (importBubbleBtn) importBubbleBtn.addEventListener('click', () => bubbleImportInput.click());
    if (groupImportBubbleBtn) groupImportBubbleBtn.addEventListener('click', () => bubbleImportInput.click());

    if (bubbleImportInput) {
        bubbleImportInput.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            const fileName = file.name;
            const fileExt = fileName.split('.').pop().toLowerCase();
            const presetName = fileName.substring(0, fileName.lastIndexOf('.'));

            const processImportData = (data) => {
                try {
                    const presets = _getBubblePresets();
                    const idx = presets.findIndex(p => p.name === data.name);
                    if (idx >= 0) {
                        if (confirm(`已存在名为 "${data.name}" 的预设，是否覆盖？`)) {
                            presets[idx] = data;
                        } else {
                            return;
                        }
                    } else {
                        presets.push(data);
                    }
                    
                    _saveBubblePresets(presets);
                    populateBubblePresetSelect('bubble-preset-select'); 
                    populateBubblePresetSelect('group-bubble-preset-select');
                    showToast('预设导入成功');
                } catch(err) {
                    showToast('导入失败：' + err.message);
                } finally {
                    bubbleImportInput.value = '';
                }
            };

            if (fileExt === 'json') {
                const reader = new FileReader();
                reader.onload = function() {
                    try {
                        const data = JSON.parse(reader.result);
                        if (!data.name || typeof data.css === 'undefined') {
                            throw new Error('无效的预设文件格式');
                        }
                        processImportData(data);
                    } catch(err) {
                        showToast('导入失败：' + err.message);
                        bubbleImportInput.value = '';
                    }
                };
                reader.readAsText(file);
            } else if (fileExt === 'txt') {
                const reader = new FileReader();
                reader.onload = function() {
                    const text = reader.result;
                    // 简单检测是否乱码 (包含大量不可见字符或替换字符)
                    if (/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFD]/.test(text) && text.length > 10) {
                        showToast('检测到乱码，请确保文件编码为 UTF-8');
                        bubbleImportInput.value = '';
                        return;
                    }
                    processImportData({ name: presetName, css: text });
                };
                reader.readAsText(file);
            } else if (fileExt === 'docx') {
                if (typeof mammoth === 'undefined') {
                    showToast('缺少文档解析库，无法读取 docx');
                    bubbleImportInput.value = '';
                    return;
                }
                const reader = new FileReader();
                reader.onload = function(event) {
                    const arrayBuffer = event.target.result;
                    mammoth.extractRawText({arrayBuffer: arrayBuffer})
                        .then(function(result) {
                            const text = result.value;
                            processImportData({ name: presetName, css: text });
                        })
                        .catch(function(err) {
                            showToast('docx 解析失败：' + err.message);
                            bubbleImportInput.value = '';
                        });
                };
                reader.readAsArrayBuffer(file);
            } else if (fileExt === 'doc') {
                // 尝试强行读取旧版 doc
                const reader = new FileReader();
                reader.onload = function() {
                    const text = reader.result;
                    // 强行读取二进制文件通常会产生大量乱码
                    if (/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFD]/.test(text)) {
                        alert('检测到 .doc 文件包含乱码。旧版 .doc 为二进制格式，无法直接提取文本。请将其另存为 .docx 或 .txt 后再导入。');
                        bubbleImportInput.value = '';
                        return;
                    }
                    processImportData({ name: presetName, css: text });
                };
                reader.readAsText(file);
            } else {
                showToast('不支持的文件格式');
                bubbleImportInput.value = '';
            }
        });
    }

    if (bubbleApplyBtn) bubbleApplyBtn.addEventListener('click', () => {
        // 点击「选择预设」→ 居中小弹窗（预设名 + 查看预览 + 应用）
        openBubblePresetPicker();
    });
    if (bubbleSaveBtn) bubbleSaveBtn.addEventListener('click', saveCurrentTextareaAsPreset);
    if (bubbleManageBtn) bubbleManageBtn.addEventListener('click', openManagePresetsModal);
    if (bubbleModalClose) bubbleModalClose.addEventListener('click', () => {
        document.getElementById('bubble-presets-modal').style.display = 'none';
    });

    if (groupBubbleApplyBtn) groupBubbleApplyBtn.addEventListener('click', () => {
        openBubblePresetPicker();
    });
    if (groupBubbleSaveBtn) groupBubbleSaveBtn.addEventListener('click', saveCurrentTextareaAsPreset);
    if (groupBubbleManageBtn) groupBubbleManageBtn.addEventListener('click', openManagePresetsModal);

    const personaSaveBtn = document.getElementById('mypersona-save-btn');
    const personaManageBtn = document.getElementById('mypersona-manage-btn');
    const personaApplyBtn = document.getElementById('mypersona-apply-btn');
    const personaSelect = document.getElementById('mypersona-preset-select');
    const personaModalClose = document.getElementById('mypersona-close-modal');

    if (personaSaveBtn) personaSaveBtn.addEventListener('click', saveCurrentMyPersonaAsPreset);
    if (personaManageBtn) personaManageBtn.addEventListener('click', openManageMyPersonaModal);
    if (personaApplyBtn) personaApplyBtn.addEventListener('click', function(){ const v = personaSelect.value; if(!v) return showToast('请选择要应用的预设'); applyMyPersonaPresetToCurrentChat(v); });
    if (personaModalClose) personaModalClose.addEventListener('click', function(){ document.getElementById('mypersona-presets-modal').style.display='none'; });

    const globalCssModalClose = document.getElementById('global-css-close-modal');
    if (globalCssModalClose) globalCssModalClose.addEventListener('click', () => {
        document.getElementById('global-css-presets-modal').style.display = 'none';
    });

    const fontModalClose = document.getElementById('font-close-modal');
    if (fontModalClose) fontModalClose.addEventListener('click', () => {
        document.getElementById('font-presets-modal').style.display = 'none';
    });

    const soundModalClose = document.getElementById('sound-close-modal');
    if (soundModalClose) soundModalClose.addEventListener('click', () => {
        document.getElementById('sound-presets-modal').style.display = 'none';
    });
}

function populateGlobalCssPresetSelect() {
    const select = document.getElementById('global-css-preset-select');
    if (!select) return;
    select.innerHTML = '<option value="">— 选择预设 —</option>';
    (db.globalCssPresets || []).forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        select.appendChild(opt);
    });
}

function openGlobalCssManageModal() {
    const modal = document.getElementById('global-css-presets-modal');
    const list = document.getElementById('global-css-presets-list');
    if (!modal || !list) return;
    list.innerHTML = '';
    const presets = db.globalCssPresets || [];
    if (!presets.length) list.innerHTML = '<p style="color:#888;margin:6px 0;">暂无预设</p>';
    
    presets.forEach((p, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '8px 0';
        row.style.borderBottom = '1px solid #f0f0f0';
        
        const nameDiv = document.createElement('div');
        nameDiv.style.flex = '1';
        nameDiv.style.whiteSpace = 'nowrap';
        nameDiv.style.overflow = 'hidden';
        nameDiv.style.textOverflow = 'ellipsis';
        nameDiv.textContent = p.name;
        row.appendChild(nameDiv);

        const btnWrap = document.createElement('div');
        btnWrap.style.display = 'flex';
        btnWrap.style.gap = '6px';

        const renameBtn = document.createElement('button');
        renameBtn.className = 'btn';
        renameBtn.style.padding = '6px 8px';
        renameBtn.textContent = '重命名';
        renameBtn.onclick = function() {
            const newName = prompt('输入新名称：', p.name);
            if (!newName || newName === p.name) return;
            db.globalCssPresets[idx].name = newName;
            saveData();
            openGlobalCssManageModal();
            populateGlobalCssPresetSelect();
        };

        const delBtn = document.createElement('button');
        delBtn.className = 'btn btn-danger';
        delBtn.style.padding = '6px 8px';
        delBtn.textContent = '删除';
        delBtn.onclick = function() {
            if (!confirm('确定删除预设 "' + p.name + '" ?')) return;
            db.globalCssPresets.splice(idx, 1);
            saveData();
            openGlobalCssManageModal();
            populateGlobalCssPresetSelect();
        };

        btnWrap.appendChild(renameBtn);
        btnWrap.appendChild(delBtn);
        row.appendChild(btnWrap);
        list.appendChild(row);
    });
    modal.style.display = 'flex';
}

function _getSoundPresets() {
    return db.soundPresets || [];
}
function _saveSoundPresets(arr) {
    db.soundPresets = arr || [];
    saveData();
}

function populateSoundPresetSelect() {
    const sel = document.getElementById('sound-preset-select');
    if (!sel) return;
    const presets = _getSoundPresets();
    sel.innerHTML = '<option value="">— 选择预设 —</option>';
    presets.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        sel.appendChild(opt);
    });
}

function saveCurrentSoundAsPreset() {
    const sendUrl = document.getElementById('global-send-sound-url').value.trim();
    const receiveUrl = document.getElementById('global-receive-sound-url').value.trim();
    
    if (!sendUrl && !receiveUrl) return showToast('提示音配置为空，无法保存');
    
    let name = prompt('请输入预设名称（将覆盖同名预设）：');
    if (!name) return;
    
    const presets = _getSoundPresets();
    const idx = presets.findIndex(p => p.name === name);
    const preset = { name, sendSound: sendUrl, receiveSound: receiveUrl };
    
    if (idx >= 0) presets[idx] = preset; 
    else presets.push(preset);
    
    _saveSoundPresets(presets);
    populateSoundPresetSelect();
    showToast('提示音预设已保存');
}

function applySoundPreset(name) {
    const presets = _getSoundPresets();
    const p = presets.find(x => x.name === name);
    if (!p) return showToast('未找到该预设');
    
    const sendInput = document.getElementById('global-send-sound-url');
    const receiveInput = document.getElementById('global-receive-sound-url');
    
    if (sendInput) sendInput.value = p.sendSound || '';
    if (receiveInput) receiveInput.value = p.receiveSound || '';
    
    db.globalSendSound = p.sendSound || '';
    db.globalReceiveSound = p.receiveSound || '';
    saveData();
    
    showToast('已应用提示音预设');
}

function openSoundManageModal() {
    const modal = document.getElementById('sound-presets-modal');
    const list = document.getElementById('sound-presets-list');
    if (!modal || !list) return;
    
    list.innerHTML = '';
    const presets = _getSoundPresets();
    if (!presets.length) list.innerHTML = '<p style="color:#888;margin:6px 0;">暂无预设</p>';
    
    presets.forEach((p, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '8px 0';
        row.style.borderBottom = '1px solid #f0f0f0';

        const nameDiv = document.createElement('div');
        nameDiv.style.flex = '1';
        nameDiv.style.whiteSpace = 'nowrap';
        nameDiv.style.overflow = 'hidden';
        nameDiv.style.textOverflow = 'ellipsis';
        nameDiv.textContent = p.name;
        row.appendChild(nameDiv);

        const btnWrap = document.createElement('div');
        btnWrap.style.display = 'flex';
        btnWrap.style.gap = '6px';

        const applyBtn = document.createElement('button');
        applyBtn.className = 'btn btn-primary';
        applyBtn.style.padding = '6px 8px;border-radius:8px';
        applyBtn.textContent = '应用';
        applyBtn.onclick = function(){ applySoundPreset(p.name); modal.style.display = 'none'; };

        const renameBtn = document.createElement('button');
        renameBtn.className = 'btn';
        renameBtn.style.padding = '6px 8px;border-radius:8px';
        renameBtn.textContent = '重命名';
        renameBtn.onclick = function(){
            const newName = prompt('输入新名称：', p.name);
            if (!newName) return;
            const all = _getSoundPresets();
            all[idx].name = newName;
            _saveSoundPresets(all);
            openSoundManageModal();
            populateSoundPresetSelect();
        };

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'btn';
        deleteBtn.style.padding = '6px 8px;border-radius:8px;color:#e53935';
        deleteBtn.textContent = '删除';
        deleteBtn.onclick = function(){
            if (!confirm('确认删除该预设？')) return;
            const all = _getSoundPresets();
            all.splice(idx,1);
            _saveSoundPresets(all);
            openSoundManageModal();
            populateSoundPresetSelect();
        };

        btnWrap.appendChild(applyBtn);
        btnWrap.appendChild(renameBtn);
        btnWrap.appendChild(deleteBtn);
        row.appendChild(btnWrap);

        list.appendChild(row);
    });

    modal.style.display = 'flex';
}
