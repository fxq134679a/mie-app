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
    set('avatar-size', s.avatarSize);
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
                if (preset.settings.avatarSize !== undefined) {
                    chat.avatarSize = preset.settings.avatarSize;
                    if (typeof applyChatAvatarSize === 'function') applyChatAvatarSize(chat.avatarSize);
                }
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
            updateBubbleCssPreview(previewBox, preset.css, false, colorThemes[themeKey], (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark(currentChatType === 'group' ? 'group' : 'private') : null));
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
                avatarSize: document.getElementById('setting-avatar-size') ? parseInt(document.getElementById('setting-avatar-size').value, 10) : chat.avatarSize,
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
        '.bppv-close{position:absolute;top:6px;right:8px;border:none;background:rgba(0,0,0,0.05);border-radius:50%;width:26px;height:26px;font-size:calc(14px * var(--app-font-scale, 1));color:#666;cursor:pointer;}',
        '.bppv-title{text-align:center;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;color:#333;margin:4px 0 8px;}',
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

    // 名称前缀相同的预设排在一起（按中文拼音/数字自然排序；不影响预设原数组顺序）
    const _bppCollator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });
    const ordered = presets.map((p, idx) => ({ p, idx })).sort((a, b) =>
        _bppCollator.compare(String(a.p.name || ''), String(b.p.name || '')) || (a.idx - b.idx));
    const rowsHtml = ordered.map(({ p, idx }) => {
        const name = _bppEsc(p.name);
        return '<div class="bpp-card" data-idx="' + idx + '" data-name="' + name + '" data-nm="' + String(p.name || '').toLowerCase().replace(/"/g, '&quot;') + '">'
            + '<div class="bpp-name">' + name + '</div>'
            + '<div class="bpp-act">'
            + '<button type="button" class="bpp-eye" data-name="' + name + '" title="查看预览图" aria-label="查看预览图">' + BPP_EYE_SVG + '</button>'
            + '<button type="button" class="bpp-apply" data-name="' + name + '">应用</button>'
            + '</div>'
            + '</div>';
    }).join('');

    // 顶部分栏：全部 + 管理页里创建的分类
    const cats = _getBubblePresetCategories();
    const tabsHtml = cats.length
        ? '<div class="bpp-tabs">'
            + '<button type="button" class="bpp-tab on" data-cid="">全部</button>'
            + cats.map(c => '<button type="button" class="bpp-tab" data-cid="' + _bppEsc(c.id) + '">' + _bppEsc(c.name) + '</button>').join('')
            + '</div>'
        : '';

    root.innerHTML = [
        '<style>',
        ':host{all:initial;}',
        '.bpp-root{position:fixed;inset:0;z-index:10060;display:flex;flex-direction:column;background:radial-gradient(130% 70% at 50% 0%,#ffffff 0%,#fdfdfd 52%,#f6f6f6 100%);pointer-events:auto;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#000;}',
        '.bpp-head{flex:none;display:flex;align-items:center;gap:6px;padding:56px 14px 12px;background:rgba(255,255,255,.78);border-bottom:.5px solid rgba(0,0,0,.08);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px) saturate(180%);}',
        '.bpp-back{flex:none;width:34px;height:34px;border:none;background:rgba(0,0,0,.05);border-radius:50%;font-size:calc(22px * var(--app-font-scale, 1));line-height:1;color:#000;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0 0 3px 0;}',
        '.bpp-title{flex:1;text-align:center;font-size:calc(16px * var(--app-font-scale, 1));font-weight:600;color:#000;letter-spacing:.3px;}',
        '.bpp-search{flex:none;width:34px;height:34px;border:none;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent;}',
        '.bpp-search svg,.bpp-searchwrap svg{width:18px;height:18px;display:block;stroke:#111;fill:none;stroke-width:1.7;stroke-linecap:round;}',
        '.bpp-searchwrap{flex:1;display:none;align-items:center;gap:7px;height:34px;padding:0 10px;border-radius:12px;background:rgba(0,0,0,.06);}',
        '.bpp-searchwrap svg{flex:none;width:15px;height:15px;stroke:rgba(0,0,0,.45);}',
        '.bpp-searchwrap input{flex:1;min-width:0;border:0;background:transparent;font:inherit;font-size:calc(14px * var(--app-font-scale, 1));color:#111;outline:none;padding:0;}',
        '.bpp-cancel{flex:none;display:none;border:none;background:transparent;font:inherit;font-size:calc(14px * var(--app-font-scale, 1));font-weight:500;color:#0a84ff;cursor:pointer;padding:0 2px;}',
        '.bpp-head.searching .bpp-title,.bpp-head.searching .bpp-search{display:none;}',
        '.bpp-head.searching .bpp-searchwrap,.bpp-head.searching .bpp-cancel{display:flex;}',
        '.bpp-tabs{flex:none;display:flex;gap:8px;padding:10px 16px 2px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;}',
        '.bpp-tabs::-webkit-scrollbar{display:none;}',
        '.bpp-tab{flex:none;height:30px;padding:0 14px;border:none;border-radius:15px;background:rgba(0,0,0,.05);font:inherit;font-size:calc(13px * var(--app-font-scale, 1));font-weight:600;color:#333;cursor:pointer;white-space:nowrap;-webkit-tap-highlight-color:transparent;}',
        '.bpp-tab.on{background:#111;color:#fff;}',
        '.bpp-list{flex:1;overflow-y:auto;padding:14px 16px calc(24px + env(safe-area-inset-bottom,0px));-webkit-overflow-scrolling:touch;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-content:start;}',
        '.bpp-card{display:flex;flex-direction:column;gap:11px;padding:12px;border-radius:16px;background:rgba(255,255,255,.92);border:.5px solid rgba(0,0,0,.07);box-shadow:0 8px 20px rgba(20,22,30,.07),inset 0 1px 0 rgba(255,255,255,.9);}',
        '.bpp-name{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;letter-spacing:.2px;color:#111;line-height:1.3;}',
        '.bpp-act{display:flex;align-items:center;gap:8px;}',
        '.bpp-eye,.bpp-apply{height:30px;border:.5px solid rgba(0,0,0,.13);background:#fff;color:#111;font:inherit;font-size:calc(12px * var(--app-font-scale, 1));font-weight:600;line-height:1;border-radius:10px;cursor:pointer;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent;}',
        '.bpp-eye{flex:none;width:36px;padding:0;}',
        '.bpp-eye svg{width:17px;height:17px;display:block;stroke:#111;fill:none;stroke-width:1.6;}',
        '.bpp-apply{flex:1;}',
        '.bpp-apply:active{background:#111;color:#fff;}',
        '.bpp-eye:active{background:rgba(0,0,0,.06);}',
        '.bpp-none{grid-column:1/-1;display:none;padding:36px 0;text-align:center;font-size:calc(13px * var(--app-font-scale, 1));color:rgba(0,0,0,.42);letter-spacing:.5px;}',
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
        tabsHtml,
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
    let activeCid = '';
    const filterCards = () => {
        const kw = sInput.value.trim().toLowerCase();
        const cat = activeCid ? cats.find(c => c.id === activeCid) : null;
        const allowed = cat ? (Array.isArray(cat.presets) ? cat.presets : []) : null;
        let hit = 0;
        cards.forEach(c => {
            const okCat = !allowed || allowed.indexOf(c.dataset.name || '') >= 0;
            const okKw = !kw || String(c.dataset.nm || '').indexOf(kw) >= 0;
            const ok = okCat && okKw;
            c.style.display = ok ? '' : 'none';
            if (ok) hit++;
        });
        sNone.textContent = kw ? '没有找到这个预设' : '暂无预设';
        sNone.style.display = hit ? 'none' : 'block';
        const list = root.querySelector('.bpp-list');
        if (list) list.scrollTop = 0;
    };
    // 顶部分类切换
    root.querySelectorAll('.bpp-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            activeCid = tab.dataset.cid || '';
            root.querySelectorAll('.bpp-tab').forEach(t => t.classList.toggle('on', t === tab));
            filterCards();
        });
    });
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

// 管理聊天预设：全屏页面（所有预设 + 上传预览图 / 重命名 / 删除 + 分类筛选）
let _bpfsTargetIdx = -1;
let _bpfsActiveCat = '';
let _bpfsCatMgrId = '';

/* ===== 气泡预设分类 ===== */
function _getBubblePresetCategories() {
    if (!Array.isArray(db.bubblePresetCategories)) db.bubblePresetCategories = [];
    return db.bubblePresetCategories;
}
function _saveBubblePresetCategories(arr) {
    db.bubblePresetCategories = arr || [];
    saveData();
}

// 同步右上角分类选择栏（标签 + 下拉列表）
function _bpfsUpdateCatUi() {
    const cats = _getBubblePresetCategories();
    if (_bpfsActiveCat && !cats.some(c => c.id === _bpfsActiveCat)) _bpfsActiveCat = '';
    const label = document.getElementById('bpfs-cat-label');
    if (label) {
        const cur = cats.find(c => c.id === _bpfsActiveCat);
        label.textContent = cur ? cur.name : '全部';
    }
    _bpfsRenderCatMenu();
}

function _bpfsRenderCatMenu() {
    const menu = document.getElementById('bpfs-cat-menu');
    if (!menu) return;
    const cats = _getBubblePresetCategories();
    if (_bpfsActiveCat && !cats.some(c => c.id === _bpfsActiveCat)) _bpfsActiveCat = '';
    const itemCss = 'display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:9px 10px;border:none;border-radius:8px;background:transparent;font:inherit;font-size:calc(13.5px * var(--app-font-scale, 1));text-align:left;cursor:pointer;color:#111;';
    const mk = (id, name) => '<button type="button" class="bpfs-cat-item" data-id="' + id + '" style="' + itemCss + (id === _bpfsActiveCat ? 'background:rgba(0,0,0,0.05);font-weight:600;' : '') + '">'
        + '<span style="flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;">' + _bppEsc(name) + '</span>'
        + (id === _bpfsActiveCat ? '<span style="flex:none;width:13px;height:13px;display:flex;align-items:center;justify-content:center;color:#111;">' + BPFS_ICONS.check + '</span>' : '')
        + '</button>';
    menu.innerHTML = mk('', '全部') + cats.map(c => mk(c.id, c.name)).join('');
    menu.querySelectorAll('.bpfs-cat-item').forEach(btn => {
        btn.addEventListener('click', () => {
            _bpfsActiveCat = btn.dataset.id || '';
            menu.style.display = 'none';
            _bpfsUpdateCatUi();
            _renderBpfsList();
            const list = document.getElementById('bpfs-list');
            if (list) list.scrollTop = 0;
        });
    });
}

/* 分类弹窗：分类列表（添加 / 管理 / 重命名 / 删除）+ 勾选预设 */
function _openBpfsCatModal() {
    let ov = document.getElementById('bpfs-cat-modal');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'bpfs-cat-modal';
        ov.style.cssText = 'position:fixed;inset:0;z-index:10060;background:rgba(0,0,0,0.35);display:none;align-items:center;justify-content:center;padding:0 24px;';
        ov.innerHTML = '<div style="width:100%;max-width:340px;max-height:76vh;background:#fff;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 18px 50px rgba(0,0,0,0.18);">'
            + '<div id="bpfs-cm-head" style="flex:none;display:flex;align-items:center;gap:8px;padding:14px 12px 10px 18px;"></div>'
            + '<div id="bpfs-cm-body" style="flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:0 14px 8px;"></div>'
            + '</div>';
        document.body.appendChild(ov);
        ov.addEventListener('click', (e) => { if (e.target === ov) ov.style.display = 'none'; });
    }
    _bpfsCatMgrId = '';
    _bpfsRenderCatModal();
    ov.style.display = 'flex';
}

function _bpfsRenderCatModal() {
    const head = document.getElementById('bpfs-cm-head');
    const body = document.getElementById('bpfs-cm-body');
    if (!head || !body) return;
    const cats = _getBubblePresetCategories();
    const fsScale = 'font-size:calc(15px * var(--app-font-scale, 1));';

    if (_bpfsCatMgrId) {
        const cat = cats.find(c => c.id === _bpfsCatMgrId);
        if (!cat) { _bpfsCatMgrId = ''; return _bpfsRenderCatModal(); }
        head.innerHTML = '<button type="button" id="bpfs-cm-back" style="flex:none;width:28px;height:28px;border:none;background:rgba(0,0,0,0.05);border-radius:50%;font-size:calc(20px * var(--app-font-scale, 1));line-height:1;color:#333;cursor:pointer;padding:0 0 2px 0;display:flex;align-items:center;justify-content:center;">‹</button>'
            + '<div style="flex:1;min-width:0;text-align:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:calc(16px * var(--app-font-scale, 1));font-weight:600;color:#111;">' + _bppEsc(cat.name) + '</div>'
            + '<div style="flex:none;width:28px;"></div>';
        head.querySelector('#bpfs-cm-back').addEventListener('click', () => { _bpfsCatMgrId = ''; _bpfsRenderCatModal(); });
        const presets = _getBubblePresets();
        if (!presets.length) {
            body.innerHTML = '<div style="padding:26px 0;text-align:center;color:rgba(0,0,0,0.4);font-size:calc(13px * var(--app-font-scale, 1));">暂无预设</div>';
            return;
        }
        body.innerHTML = presets.map(p => {
            const on = cat.presets.indexOf(p.name) >= 0;
            return '<div class="bpfs-cm-pick" data-name="' + _bppEsc(p.name) + '" style="display:flex;align-items:center;gap:10px;padding:11px 4px;border-bottom:0.5px solid rgba(0,0,0,0.06);cursor:pointer;-webkit-tap-highlight-color:transparent;">'
                + '<div style="flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;' + fsScale + 'font-weight:500;color:#111;">' + _bppEsc(p.name) + '</div>'
                + '<span class="bpfs-cm-check" style="flex:none;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;box-sizing:border-box;' + (on ? 'background:#111;color:#fff;' : 'border:1.5px solid rgba(0,0,0,0.22);') + '">' + (on ? BPFS_ICONS.check : '') + '</span>'
                + '</div>';
        }).join('');
        body.querySelectorAll('.bpfs-cm-pick').forEach(row => {
            row.addEventListener('click', () => {
                const c = _getBubblePresetCategories().find(x => x.id === _bpfsCatMgrId);
                if (!c) return;
                if (!Array.isArray(c.presets)) c.presets = [];
                const i = c.presets.indexOf(row.dataset.name);
                if (i >= 0) c.presets.splice(i, 1); else c.presets.push(row.dataset.name);
                _saveBubblePresetCategories(_getBubblePresetCategories());
                _bpfsRenderCatModal();
                _bpfsUpdateCatUi();
                _renderBpfsList();
            });
        });
        return;
    }

    head.innerHTML = '<div style="flex:1;font-size:calc(16px * var(--app-font-scale, 1));font-weight:600;color:#111;">分类</div>'
        + '<button type="button" id="bpfs-cm-add" title="添加" style="flex:none;width:28px;height:28px;border:none;border-radius:50%;background:rgba(0,0,0,0.06);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;color:#333;">' + BPFS_ICONS.plus + '</button>';
    head.querySelector('#bpfs-cm-add').addEventListener('click', () => {
        _bpfsPrompt('新建分类', '', (name) => {
            const arr = _getBubblePresetCategories();
            if (arr.some(c => c.name === name)) { showToast('已有同名分类'); return; }
            arr.push({ id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, presets: [] });
            _saveBubblePresetCategories(arr);
            _bpfsRenderCatModal();
            _bpfsUpdateCatUi();
        });
    });
    if (!cats.length) {
        body.innerHTML = '<div style="padding:26px 0;text-align:center;color:rgba(0,0,0,0.4);font-size:calc(13px * var(--app-font-scale, 1));">暂无分类</div>';
        return;
    }
    const mgrCss = 'flex:none;height:28px;padding:0 10px;border:none;border-radius:9px;background:rgba(0,0,0,0.05);font:inherit;font-size:calc(12.5px * var(--app-font-scale, 1));font-weight:600;color:#111;cursor:pointer;';
    body.innerHTML = cats.map(c =>
        '<div class="bpfs-cm-cat" data-id="' + c.id + '" style="display:flex;align-items:center;gap:6px;padding:10px 2px;border-bottom:0.5px solid rgba(0,0,0,0.06);">'
        + '<div class="bpfs-cm-catname" style="flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;' + fsScale + 'font-weight:500;color:#111;cursor:pointer;">' + _bppEsc(c.name) + '</div>'
        + '<button type="button" class="bpfs-cm-mgr" style="' + mgrCss + '">管理</button>'
        + '<button type="button" class="bpfs-cm-ren" title="重命名" style="' + BPFS_ICON_BTN_CSS + '">' + BPFS_ICONS.rename + '</button>'
        + '<button type="button" class="bpfs-cm-del" title="删除" style="' + BPFS_ICON_BTN_CSS + 'color:#e53935;background:rgba(229,57,53,0.08);">' + BPFS_ICONS.del + '</button>'
        + '</div>'
    ).join('');
    body.querySelectorAll('.bpfs-cm-cat').forEach(row => {
        const id = row.dataset.id;
        const enter = () => { _bpfsCatMgrId = id; _bpfsRenderCatModal(); };
        row.querySelector('.bpfs-cm-catname').addEventListener('click', enter);
        row.querySelector('.bpfs-cm-mgr').addEventListener('click', enter);
        row.querySelector('.bpfs-cm-ren').addEventListener('click', () => {
            const c0 = _getBubblePresetCategories().find(x => x.id === id);
            if (!c0) return;
            _bpfsPrompt('重命名', c0.name, (name) => {
                const arr = _getBubblePresetCategories();
                if (arr.some(x => x.id !== id && x.name === name)) { showToast('已有同名分类'); return; }
                const c = arr.find(x => x.id === id);
                if (!c) return;
                c.name = name;
                _saveBubblePresetCategories(arr);
                _bpfsRenderCatModal();
                _bpfsUpdateCatUi();
            });
        });
        row.querySelector('.bpfs-cm-del').addEventListener('click', () => {
            const c0 = _getBubblePresetCategories().find(x => x.id === id);
            if (!c0) return;
            _bpfsConfirm('确定删除分类「' + c0.name + '」吗？', () => {
                _saveBubblePresetCategories(_getBubblePresetCategories().filter(x => x.id !== id));
                if (_bpfsActiveCat === id) _bpfsActiveCat = '';
                _bpfsRenderCatModal();
                _bpfsUpdateCatUi();
                _renderBpfsList();
            });
        });
    });
}

function openManagePresetsModal() {
    let ov = document.getElementById('bubble-presets-fullscreen');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'bubble-presets-fullscreen';
        // z-index 要高于气泡库（10000）和加号菜单（10015），否则会被气泡库整个盖住
        ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:#f2f3f7;display:none;flex-direction:column;';
        ov.innerHTML = '<div style="flex:none;padding:56px 14px 14px;background:#fff;border-bottom:0.5px solid rgba(0,0,0,0.08);">'
            + '<div style="position:relative;display:flex;align-items:center;height:34px;">'
            + '<button type="button" id="bpfs-back" style="flex:none;border:none;background:none;font-size:calc(26px * var(--app-font-scale, 1));line-height:1;color:#333;padding:0 8px 2px 2px;cursor:pointer;height:34px;display:flex;align-items:center;">‹</button>'
            + '<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none;white-space:nowrap;font-size:calc(16px * var(--app-font-scale, 1));font-weight:600;color:#111;">管理聊天预设</div>'
            + '<div class="bpfs-cat-wrap" style="margin-left:auto;position:relative;display:flex;align-items:center;gap:6px;">'
            + '<button type="button" id="bpfs-cat-btn" title="分类" aria-label="分类" style="width:30px;height:30px;flex:none;border:none;border-radius:50%;background:rgba(0,0,0,0.05);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;color:#333;">' + BPFS_ICONS.tag + '</button>'
            + '<button type="button" id="bpfs-cat-select" style="height:30px;max-width:104px;border:none;border-radius:15px;background:rgba(0,0,0,0.05);display:flex;align-items:center;gap:3px;padding:0 8px 0 11px;cursor:pointer;color:#111;font:inherit;-webkit-tap-highlight-color:transparent;">'
            + '<span id="bpfs-cat-label" style="min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:calc(13px * var(--app-font-scale, 1));font-weight:600;">全部</span>'
            + '<span style="flex:none;width:11px;height:11px;display:flex;align-items:center;justify-content:center;color:#666;">' + BPFS_CHEVRON_SVG + '</span>'
            + '</button>'
            + '<div id="bpfs-cat-menu" style="display:none;position:absolute;top:calc(100% + 6px);right:0;min-width:132px;max-width:200px;max-height:260px;overflow-y:auto;background:#fff;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,0.16);padding:5px;z-index:10;"></div>'
            + '</div>'
            + '</div>'
            + '</div>'
            + '<div id="bpfs-list" style="flex:1;overflow-y:auto;padding:14px;"></div>'
            + '<input type="file" id="bpfs-file" accept="image/*" style="display:none">';
        document.body.appendChild(ov);
        ov.querySelector('#bpfs-back').addEventListener('click', () => { ov.style.display = 'none'; });
        const catMenu = ov.querySelector('#bpfs-cat-menu');
        const catSelBtn = ov.querySelector('#bpfs-cat-select');
        catSelBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const show = catMenu.style.display === 'none';
            if (show) _bpfsRenderCatMenu();
            catMenu.style.display = show ? 'block' : 'none';
        });
        ov.addEventListener('click', (e) => {
            if (catMenu.style.display === 'none') return;
            if (!catMenu.contains(e.target) && !catSelBtn.contains(e.target)) catMenu.style.display = 'none';
        });
        ov.querySelector('#bpfs-cat-btn').addEventListener('click', () => {
            catMenu.style.display = 'none';
            _openBpfsCatModal();
        });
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
    _bpfsActiveCat = '';
    _bpfsUpdateCatUi();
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
            + '<div style="padding:22px 18px 18px;font-size:calc(14px * var(--app-font-scale, 1));line-height:1.55;color:#333;" id="bpfs-confirm-text"></div>'
            + '<div style="display:flex;border-top:0.5px solid rgba(0,0,0,0.08);">'
            + '<button type="button" id="bpfs-confirm-cancel" style="flex:1;padding:13px 0;border:none;background:#fff;font-size:calc(15px * var(--app-font-scale, 1));color:#666;cursor:pointer;">取消</button>'
            + '<button type="button" id="bpfs-confirm-ok" style="flex:1;padding:13px 0;border:none;border-left:0.5px solid rgba(0,0,0,0.08);background:#fff;font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;color:#e53935;cursor:pointer;">删除</button>'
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
    del: '<svg ' + BPFS_ICON_SVG_ATTR + '><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    plus: '<svg ' + BPFS_ICON_SVG_ATTR + '><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    tag: '<svg ' + BPFS_ICON_SVG_ATTR + '><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.2" fill="currentColor" stroke="none"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;display:block;"><polyline points="20 6 9 17 4 12"/></svg>'
};
const BPFS_CHEVRON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="width:11px;height:11px;display:block;"><polyline points="6 9 12 15 18 9"/></svg>';

/* 应用内输入弹窗（新建/重命名分类，风格与确认弹窗一致） */
function _bpfsPrompt(title, initial, onOk) {
    let ov = document.getElementById('bpfs-prompt');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'bpfs-prompt';
        ov.style.cssText = 'position:fixed;inset:0;z-index:10075;background:rgba(0,0,0,0.35);display:none;align-items:center;justify-content:center;padding:0 34px;';
        ov.innerHTML = '<div style="width:100%;max-width:300px;background:#fff;border-radius:16px;overflow:hidden;">'
            + '<div id="bpfs-prompt-title" style="padding:18px 18px 10px;text-align:center;font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;color:#111;"></div>'
            + '<div style="padding:0 18px 16px;"><input type="text" id="bpfs-prompt-input" maxlength="24" autocomplete="off" style="width:100%;box-sizing:border-box;border:none;border-radius:10px;background:rgba(0,0,0,0.05);padding:11px 12px;font:inherit;font-size:calc(14px * var(--app-font-scale, 1));color:#111;outline:none;"></div>'
            + '<div style="display:flex;border-top:0.5px solid rgba(0,0,0,0.08);">'
            + '<button type="button" id="bpfs-prompt-cancel" style="flex:1;padding:13px 0;border:none;background:#fff;font-size:calc(15px * var(--app-font-scale, 1));color:#666;cursor:pointer;">取消</button>'
            + '<button type="button" id="bpfs-prompt-ok" style="flex:1;padding:13px 0;border:none;border-left:0.5px solid rgba(0,0,0,0.08);background:#fff;font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;color:#111;cursor:pointer;">确定</button>'
            + '</div></div>';
        document.body.appendChild(ov);
    }
    const titleEl = ov.querySelector('#bpfs-prompt-title');
    const inp = ov.querySelector('#bpfs-prompt-input');
    const okBtn = ov.querySelector('#bpfs-prompt-ok');
    const cancelBtn = ov.querySelector('#bpfs-prompt-cancel');
    titleEl.textContent = title;
    inp.value = initial || '';
    const close = () => { ov.style.display = 'none'; };
    const submit = () => {
        const name = inp.value.trim();
        if (!name) { inp.focus(); return; }
        close();
        if (typeof onOk === 'function') onOk(name);
    };
    okBtn.onclick = submit;
    cancelBtn.onclick = close;
    ov.onclick = (e) => { if (e.target === ov) close(); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
    ov.style.display = 'flex';
    setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) {} }, 50);
}

function _renderBpfsList() {
    const list = document.getElementById('bpfs-list');
    if (!list) return;
    list.innerHTML = '';
    const presets = _getBubblePresets();
    if (!presets.length) {
        list.innerHTML = '<p style="color:#888;margin:20px 0;text-align:center;">暂无预设<br><span style="font-size:calc(12px * var(--app-font-scale, 1));">在聊天设置页自定义气泡 CSS 后点「存」即可保存</span></p>';
        return;
    }
    let activeCat = null;
    if (_bpfsActiveCat) {
        activeCat = _getBubblePresetCategories().find(c => c.id === _bpfsActiveCat) || null;
        if (!activeCat) { _bpfsActiveCat = ''; _bpfsUpdateCatUi(); }
    }
    let shown = 0;
    presets.forEach((p, idx) => {
        if (activeCat && activeCat.presets.indexOf(p.name) < 0) return;
        shown++;
        const card = document.createElement('div');
        card.style.cssText = 'background:#fff;border-radius:14px;padding:10px 12px;margin-bottom:10px;box-shadow:0 1px 4px rgba(0,0,0,0.05);';
        card.innerHTML = '<div style="display:flex;align-items:center;gap:8px;">'
            + '<div style="flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;color:#111;">' + _bppEsc(p.name) + '</div>'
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
            _bpfsPrompt('重命名', p.name, (newName) => {
                const oldName = p.name;
                const all = _getBubblePresets();
                if (!all[idx]) return;
                all[idx].name = newName;
                _saveBubblePresets(all);
                // 分类里记录的预设名同步改名
                const cats = _getBubblePresetCategories();
                cats.forEach(c => {
                    if (!Array.isArray(c.presets)) c.presets = [];
                    const i = c.presets.indexOf(oldName);
                    if (i >= 0) c.presets[i] = newName;
                });
                _saveBubblePresetCategories(cats);
                populateBubblePresetSelect('bubble-preset-select');
                populateBubblePresetSelect('group-bubble-preset-select');
                _renderBpfsList();
            });
        });
        card.querySelector('.bpfs-del-btn').addEventListener('click', () => {
            _bpfsConfirm('确定删除预设「' + p.name + '」吗？', () => {
                const delName = p.name;
                const all = _getBubblePresets();
                all.splice(idx, 1);
                _saveBubblePresets(all);
                // 从所有分类里移除该预设
                const cats = _getBubblePresetCategories();
                cats.forEach(c => { if (Array.isArray(c.presets)) c.presets = c.presets.filter(n => n !== delName); });
                _saveBubblePresetCategories(cats);
                populateBubblePresetSelect('bubble-preset-select');
                populateBubblePresetSelect('group-bubble-preset-select');
                _renderBpfsList();
                showToast('已删除预设');
            });
        });
        list.appendChild(card);
    });
    if (!shown) {
        list.innerHTML = '<p style="color:#888;margin:20px 0;text-align:center;font-size:calc(13px * var(--app-font-scale, 1));">暂无预设</p>';
    }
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
            // 管理页预览：本地上传字体按需加载这一款（只在这里/真正用到时才加载）
            if (typeof ensureCustomFontLoaded === 'function') { try { ensureCustomFontLoaded(p); } catch (e) { /* 忽略 */ } }
            nameDiv.style.fontFamily = `"${p.fontFamily}", serif`;
        } else if (p.url) {
            // 链接字体同样用字体本身预览名字
            const fam = (typeof getPresetFontFamily === 'function') ? getPresetFontFamily(p.name) : `"${p.name}", serif`;
            if (fam) nameDiv.style.fontFamily = fam;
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
                    if (typeof forgetCustomFont === 'function') forgetCustomFont(deletedPreset.fontFamily);
                    else document.fonts.forEach(font => {
                        if (font.family === deletedPreset.fontFamily) {
                            document.fonts.delete(font);
                        }
                    });
                } catch (e) {
                    console.error('Failed to delete custom font from DB:', e);
                }
            } else if (deletedPreset && deletedPreset.url) {
                try {
                    const st = document.getElementById('url-font-face-' + String(deletedPreset.name || '').replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_'));
                    if (st) st.remove();
                } catch (e) { /* 忽略 */ }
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
                        avatarSize: document.getElementById('setting-avatar-size') ? parseInt(document.getElementById('setting-avatar-size').value, 10) : chat.avatarSize,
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
        // 支持一次选多个文件：逐个解析，预设名取文件名（不含扩展名），同名覆盖
        bubbleImportInput.addEventListener('change', async (e) => {
            const files = Array.from(e.target.files || []);
            if (!files.length) return;
            const presets = _getBubblePresets();
            const readText = (file) => new Promise((resolve, reject) => {
                const r = new FileReader();
                r.onload = () => resolve(String(r.result || ''));
                r.onerror = () => reject(r.error || new Error('读取失败'));
                r.readAsText(file);
            });
            const readBuf = (file) => new Promise((resolve, reject) => {
                const r = new FileReader();
                r.onload = () => resolve(r.result);
                r.onerror = () => reject(r.error || new Error('读取失败'));
                r.readAsArrayBuffer(file);
            });
            const putPreset = (data) => {
                const idx = presets.findIndex(p => p.name === data.name);
                if (idx >= 0) presets[idx] = data; else presets.push(data);
            };
            let okCount = 0, failCount = 0;
            for (const file of files) {
                const fileName = file.name || '';
                const dot = fileName.lastIndexOf('.');
                const fileExt = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
                const presetName = dot >= 0 ? fileName.substring(0, dot) : fileName;
                try {
                    if (fileExt === 'json') {
                        const data = JSON.parse(await readText(file));
                        if (!data || typeof data.css === 'undefined') throw new Error('无效的预设文件格式');
                        data.name = presetName;
                        putPreset(data);
                        okCount++;
                    } else if (fileExt === 'txt' || fileExt === 'css') {
                        const text = await readText(file);
                        // 简单检测是否乱码 (包含大量不可见字符或替换字符)
                        if (/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFD]/.test(text) && text.length > 10) throw new Error('检测到乱码');
                        putPreset({ name: presetName, css: text });
                        okCount++;
                    } else if (fileExt === 'docx') {
                        if (typeof mammoth === 'undefined' && typeof window.ensureMammothLoaded === 'function') {
                            await window.ensureMammothLoaded();
                        }
                        if (typeof mammoth === 'undefined') throw new Error('缺少文档解析库');
                        const arrayBuffer = await readBuf(file);
                        const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer });
                        putPreset({ name: presetName, css: result.value });
                        okCount++;
                    } else if (fileExt === 'doc') {
                        // 尝试强行读取旧版 doc
                        const text = await readText(file);
                        if (/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFD]/.test(text)) throw new Error('doc 乱码');
                        putPreset({ name: presetName, css: text });
                        okCount++;
                    } else {
                        throw new Error('不支持的格式');
                    }
                } catch (err) {
                    failCount++;
                }
            }
            if (okCount > 0) {
                _saveBubblePresets(presets);
                populateBubblePresetSelect('bubble-preset-select');
                populateBubblePresetSelect('group-bubble-preset-select');
                if (typeof _bpfsUpdateCatUi === 'function') _bpfsUpdateCatUi();
                if (typeof _renderBpfsList === 'function') _renderBpfsList();
            }
            e.target.value = '';
            if (failCount === 0) showToast(okCount > 1 ? `已导入 ${okCount} 个预设` : '预设导入成功');
            else if (okCount === 0) showToast('导入失败');
            else showToast(`已导入 ${okCount} 个，${failCount} 个失败`);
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

function _getGlobalCssThemePresetName(mode) {
    const key = mode === 'night' ? 'globalCssNightPreset' : 'globalCssDayPreset';
    return (typeof db !== 'undefined' && db && typeof db[key] === 'string') ? db[key] : '';
}

function refreshGlobalCssThemeButtons() {
    [['night', 'global-css-night-preset-btn'], ['day', 'global-css-day-preset-btn']].forEach(([mode, id]) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const name = _getGlobalCssThemePresetName(mode);
        const on = !!name;
        btn.style.background = on ? '#111' : 'transparent';
        btn.style.color = on ? '#fff' : '#111';
        btn.style.borderColor = on ? '#111' : 'transparent';
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        const label = mode === 'night' ? '夜间自动预设' : '日间自动预设';
        btn.title = on ? label + '：' + name + '（点击更换）' : '选择' + label;
        btn.setAttribute('aria-label', btn.title);
    });
}

function closeGlobalCssThemePresetPicker() {
    const picker = document.getElementById('global-css-theme-picker');
    if (!picker) return;
    picker.style.display = 'none';
    picker.dataset.mode = '';
}

function _renderGlobalCssThemePresetPicker(mode) {
    const picker = document.getElementById('global-css-theme-picker');
    if (!picker) return;
    const isNight = mode === 'night';
    const key = isNight ? 'globalCssNightPreset' : 'globalCssDayPreset';
    const current = _getGlobalCssThemePresetName(mode);
    const presets = Array.isArray(db.globalCssPresets) ? db.globalCssPresets : [];

    picker.innerHTML = '';
    picker.dataset.mode = mode;

    const title = document.createElement('div');
    title.textContent = (isNight ? '夜间' : '日间') + '自动预设（切换' + (isNight ? '夜间' : '日间') + '时自动套用）';
    title.style.cssText = 'padding:4px 8px 6px; font-size:calc(11px * var(--app-font-scale, 1)); color:#666;';
    picker.appendChild(title);

    const makeRow = (name, text) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; box-sizing:border-box; padding:8px 8px; border:none; border-radius:8px; background:' + (current === name ? '#111' : 'transparent') + '; color:' + (current === name ? '#fff' : '#111') + '; font-size:calc(13px * var(--app-font-scale, 1)); text-align:left; cursor:pointer; box-shadow:none;';
        const label = document.createElement('span');
        label.style.cssText = 'flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;';
        label.textContent = text;
        row.appendChild(label);
        if (current === name) {
            const tick = document.createElement('span');
            tick.textContent = '✓';
            tick.style.cssText = 'flex-shrink:0; font-size:calc(12px * var(--app-font-scale, 1));';
            row.appendChild(tick);
        }
        row.onclick = () => {
            db[key] = name;
            saveData();
            if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss();
            refreshGlobalCssThemeButtons();
            closeGlobalCssThemePresetPicker();
            showToast(name ? ((isNight ? '夜间' : '日间') + '预设已设为「' + name + '」') : ('已取消' + (isNight ? '夜间' : '日间') + '预设'));
        };
        picker.appendChild(row);
    };

    makeRow('', '不使用预设（跟随上方全局 CSS）');

    if (!presets.length) {
        const empty = document.createElement('p');
        empty.textContent = '暂无预设，请先在下方「保存为预设」';
        empty.style.cssText = 'margin:6px 8px; font-size:calc(12px * var(--app-font-scale, 1)); color:#666;';
        picker.appendChild(empty);
    } else {
        presets.forEach(p => {
            if (p && p.name) makeRow(p.name, p.name);
        });
    }
}

function openGlobalCssThemePresetPicker(mode) {
    const picker = document.getElementById('global-css-theme-picker');
    if (!picker) return;
    refreshGlobalCssThemeButtons();
    if (picker.style.display !== 'none' && picker.dataset.mode === mode) {
        closeGlobalCssThemePresetPicker();
        return;
    }
    _renderGlobalCssThemePresetPicker(mode);
    picker.style.display = 'block';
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
    if (!presets.length) list.innerHTML = '<p style="color:#666;margin:6px 0;font-size:calc(13px * var(--app-font-scale, 1));">暂无预设</p>';

    presets.forEach((p, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '10px 0';
        row.style.borderBottom = '1px solid #f0f0f0';

        const nameDiv = document.createElement('div');
        nameDiv.style.flex = '1';
        nameDiv.style.whiteSpace = 'nowrap';
        nameDiv.style.overflow = 'hidden';
        nameDiv.style.textOverflow = 'ellipsis';
        nameDiv.style.color = '#111';
        nameDiv.style.fontSize = 'calc(13px * var(--app-font-scale, 1))';
        nameDiv.style.paddingRight = '8px';
        nameDiv.textContent = p.name;
        row.appendChild(nameDiv);

        const btnWrap = document.createElement('div');
        btnWrap.style.display = 'flex';
        btnWrap.style.gap = '6px';
        btnWrap.style.flexShrink = '0';

        const renameBtn = document.createElement('button');
        renameBtn.type = 'button';
        renameBtn.style.cssText = 'padding:6px 12px;border-radius:10px;font-size:calc(12px * var(--app-font-scale, 1));background:#fff;color:#111;border:1px solid #e5e5e5;box-shadow:none;cursor:pointer;';
        renameBtn.textContent = '重命名';
        renameBtn.onclick = function() {
            const newName = prompt('输入新名称：', p.name);
            if (!newName || newName === p.name) return;
            if (db.globalCssDayPreset === p.name) db.globalCssDayPreset = newName;
            if (db.globalCssNightPreset === p.name) db.globalCssNightPreset = newName;
            db.globalCssPresets[idx].name = newName;
            saveData();
            openGlobalCssManageModal();
            populateGlobalCssPresetSelect();
            if (typeof refreshGlobalCssThemeButtons === 'function') refreshGlobalCssThemeButtons();
            if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss();
        };

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.style.cssText = 'padding:6px 12px;border-radius:10px;font-size:calc(12px * var(--app-font-scale, 1));background:#fff;color:#111;border:1px solid #e5e5e5;box-shadow:none;cursor:pointer;';
        delBtn.textContent = '删除';
        delBtn.onclick = function() {
            if (!confirm('确定删除预设 "' + p.name + '" ?')) return;
            if (db.globalCssDayPreset === p.name) db.globalCssDayPreset = '';
            if (db.globalCssNightPreset === p.name) db.globalCssNightPreset = '';
            db.globalCssPresets.splice(idx, 1);
            saveData();
            openGlobalCssManageModal();
            populateGlobalCssPresetSelect();
            if (typeof refreshGlobalCssThemeButtons === 'function') refreshGlobalCssThemeButtons();
            if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss();
        };

        btnWrap.appendChild(renameBtn);
        btnWrap.appendChild(delBtn);
        row.appendChild(btnWrap);
        list.appendChild(row);
    });
    modal.style.display = 'flex';
}

function _getSoundPresets() {
    const raw = (window.SoundCenter ? window.SoundCenter.presets() : (db.soundPresets || []));
    return raw.map(p => ({ name: p.name, url: p.url || p.sendSound || p.receiveSound || '' })).filter(p => p.url);
}
function _saveSoundPresets(arr) {
    db.soundPresets = (arr || []).map(p => ({ name: p.name, url: p.url || p.sendSound || p.receiveSound || '' }));
    saveData();
}

// 预设库已改为「一条预设 = 一个命名音频」，入口在消息提示音弹窗底部
function populateSoundPresetSelect() {
    if (window.SoundCenter) window.SoundCenter.refreshAll();
}

function saveCurrentSoundAsPreset() {
    showToast('在预设库填好名字后点「保存」');
}

function applySoundPreset(name) {
    const p = _getSoundPresets().find(x => x.name === name);
    if (!p) return showToast('未找到该预设');
    db.globalSendSound = p.url;
    db.globalReceiveSound = p.url;
    saveData();
    if (window.SoundCenter) window.SoundCenter.refreshAll();
    showToast('已应用提示音预设');
}

function openSoundManageModal() {
    const modal = document.getElementById('sound-settings-modal');
    if (modal && document.getElementById('sound-manage-view')) {
        modal.classList.add('visible');
        if (window.SoundCenter) window.SoundCenter.openManage();
        return;
    }
    showToast('预设管理在「美化 → 消息提示音」里');
}
