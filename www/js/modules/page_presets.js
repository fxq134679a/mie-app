// --- 页面预设（微信「更多 → 设置 → 页面预设」）---
// 一个主题预设同时包含「浅色主题（日间）」和「深色主题（夜间）」两套配置；
// 主屏切日/夜时整套套用当前所选主题对应的那一套；关闭开关时恢复开启前的全部设置（快照恢复）。
(function () {
    'use strict';

    var META_KEY = 'mie_page_presets_v1';
    var BACKUP_KEY = 'mie_page_presets_backup_v1';
    var NIGHT_MEDIA_KEY = 'mie_chat_list_night_media';
    var BACKUP_MEDIA_KEY = 'mpp_backup_chats_night';
    var MENU_VIDEO_ID = 'mie_menu_bg_video_v1';
    var MODES = ['light', 'dark'];
    var SLOTS = ['contactsBg', 'chatsBg', 'menuBg'];
    var SLOT_LABEL = { contactsBg: 'FRIENDS 背景', chatsBg: 'CHATS 背景', menuBg: 'MENU 背景' };
    var BG_EL = { contactsBg: 'pp-bg-contacts', chatsBg: 'pp-bg-chats', menuBg: 'pp-bg-menu' };

    var LS_KEYS = [
        'mie_contacts_bg_v1', 'mie_contacts_bg_night_v1',
        'mie_chat_list_bg_v1', 'mie_chat_list_variant_v1', 'mie_chat_list_night_variant_v1', 'mie_chat_list_night_preset',
        'mie_menu_bg_v1', 'mie_menu_bg_kind', 'mie_menu_bg_rot', 'mie_menu_bg_crop', 'mie_menu_bg_preset_cur',
        'mie_menu_theme', 'mie_menu_card_frost', 'mie_menu_card_blur', 'mie_menu_card_alpha'
    ];

    var CHATS_LIGHT_VARIANTS = [
        ['v1', '默认'], ['v2', '清透'], ['v4', '渐变'], ['v5', '暗纹'], ['frosted', '磨砂'], ['glass', '玻璃']
    ];
    var CHATS_DARK_VARIANTS = [['n1', '墨黑'], ['n2', '磨砂'], ['n3', '曜石'], ['n4', '纯黑']];
    var CHAR_LIGHT_STYLES = [['original', '原风格'], ['sketchbook', '作业本风格'], ['liquidglass', '液态玻璃']];
    var CHAR_DARK_STYLES = [['night_black', '夜间 · 纯黑'], ['night_blue', '夜间 · 深蓝'], ['night_amber', '夜间 · 琥珀']];

    var meta = loadMeta();
    var edState = null; // 打开编辑器时初始化
    var _edToken = 0;
    var pickerSlot = null;
    var pendingUploadSlot = null;

    function toast(msg) {
        try { if (typeof showToast === 'function') { showToast(msg); return; } } catch (e) { /* ignore */ }
        try { if (window.toast) { window.toast(msg); return; } } catch (e2) { /* ignore */ }
    }

    function makeId() {
        return 'pp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    /* ---------- 配置结构 ---------- */
    function defaultConfig(modeKey) {
        var night = modeKey === 'dark';
        return {
            contactsBg: '', chatsBg: '', chatsVariant: night ? 'n1' : 'v1',
            charUiStyle: night ? 'night_black' : 'original', charBgPreset: '',
            menuTheme: night ? 'night' : 'day', menuBg: '',
            menuFrost: true, menuBlur: 18, menuAlpha: 50,
            globalCssUse: false, globalCssPreset: ''
        };
    }

    function normConfig(c, modeKey) {
        var d = defaultConfig(modeKey);
        c = c || {};
        var out = {};
        Object.keys(d).forEach(function (k) {
            out[k] = (c[k] === undefined || c[k] === null) ? d[k] : c[k];
        });
        out.menuFrost = c.menuFrost !== false && c.menuFrost !== '0';
        out.menuBlur = (typeof c.menuBlur === 'number' && !isNaN(c.menuBlur)) ? c.menuBlur : (parseInt(c.menuBlur, 10) || 18);
        out.menuAlpha = (typeof c.menuAlpha === 'number' && !isNaN(c.menuAlpha)) ? c.menuAlpha : (parseInt(c.menuAlpha, 10) || 50);
        out.globalCssUse = !!c.globalCssUse;
        out.chatsVariant = c.chatsVariant || d.chatsVariant;
        out.charUiStyle = c.charUiStyle || d.charUiStyle;
        out.menuTheme = c.menuTheme === 'night' ? 'night' : (c.menuTheme === 'day' ? 'day' : d.menuTheme);
        out.contactsBg = c.contactsBg || '';
        out.chatsBg = c.chatsBg || '';
        out.menuBg = c.menuBg || '';
        out.charBgPreset = c.charBgPreset || '';
        out.globalCssPreset = c.globalCssPreset || '';
        return out;
    }

    // 兼容旧版：旧数据是「一个预设只有日/夜一种配置」，升级成 light/dark 两套
    function migratePreset(p) {
        if (!p || !p.id || !p.name) return null;
        if (p.light || p.dark) {
            return { id: String(p.id), name: String(p.name), light: normConfig(p.light, 'light'), dark: normConfig(p.dark, 'dark') };
        }
        var isNight = p.mode === 'night';
        var light = defaultConfig('light');
        var dark = defaultConfig('dark');
        if (isNight) dark = normConfig(p, 'dark');
        else light = normConfig(p, 'light');
        return { id: String(p.id), name: String(p.name), light: light, dark: dark };
    }

    function loadMeta() {
        var m = null;
        try { m = JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch (e) { m = null; }
        if (!m || typeof m !== 'object') m = {};
        var list = Array.isArray(m.presets) ? m.presets.map(migratePreset).filter(Boolean) : [];
        var presetId = m.presetId || m.dayId || m.nightId || '';
        if (presetId && !list.some(function (p) { return p.id === presetId; })) presetId = '';
        return { enabled: !!m.enabled, presetId: presetId, presets: list };
    }

    function saveMeta() {
        try { localStorage.setItem(META_KEY, JSON.stringify(meta)); return true; }
        catch (e) { toast('主题保存失败：存储空间不足'); return false; }
    }

    function readBackup() {
        try { return JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null'); } catch (e) { return null; }
    }
    function writeBackup(b) {
        try { localStorage.setItem(BACKUP_KEY, JSON.stringify(b)); return true; } catch (e) { return false; }
    }
    function clearBackup() {
        try { localStorage.removeItem(BACKUP_KEY); } catch (e) { /* ignore */ }
    }

    function lsSet(k, v) {
        try {
            if (v === null || v === undefined || v === '') localStorage.removeItem(k);
            else localStorage.setItem(k, v);
        } catch (e) { /* ignore */ }
    }
    function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }

    function findPreset(id) {
        if (!id) return null;
        for (var i = 0; i < meta.presets.length; i++) if (meta.presets[i].id === id) return meta.presets[i];
        return null;
    }

    function currentMode() {
        try { if (typeof db !== 'undefined' && db && db.homeScreenMode === 'day') return 'day'; } catch (e) { /* ignore */ }
        return 'night';
    }
    function modeKeyOfDayNight(mode) { return mode === 'day' ? 'light' : 'dark'; }

    /* ---------- 媒体（存 FrameMediaStore，IndexedDB） ---------- */
    function slotMediaId(presetId, modeKey, slot) { return 'mpp_' + presetId + '_' + modeKey + '_' + slot; }

    function blobToDataUrl(blob) {
        return new Promise(function (resolve, reject) {
            try {
                var r = new FileReader();
                r.onload = function () { resolve(r.result); };
                r.onerror = reject;
                r.readAsDataURL(blob);
            } catch (e) { reject(e); }
        });
    }

    function dataUrlToBlob(dataUrl) {
        var s = String(dataUrl || '');
        var parts = s.split(',');
        var mime = (parts[0].match(/:(.*?);/) || [null, 'image/jpeg'])[1];
        var bin = atob(parts[1] || '');
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: mime });
    }

    async function mediaDataUrl(id) {
        if (!id || !window.FrameMediaStore) return '';
        try {
            var b = await FrameMediaStore.getBlob(id);
            if (!b) return '';
            return await blobToDataUrl(b);
        } catch (e) { return ''; }
    }

    async function refreshAllAppearance() {
        try { if (window.MieContactsBg && MieContactsBg.apply) MieContactsBg.apply(); } catch (e) { /* ignore */ }
        try { if (window.MieChatListBg && MieChatListBg.apply) MieChatListBg.apply(); } catch (e) { /* ignore */ }
        try {
            if (window.MieMenuBg) {
                if (MieMenuBg.apply) MieMenuBg.apply();
                if (MieMenuBg.applyCard) MieMenuBg.applyCard();
            }
        } catch (e) { /* ignore */ }
        try { if (window.CharSettingsTheme && CharSettingsTheme.applyCurrent) CharSettingsTheme.applyCurrent(); } catch (e) { /* ignore */ }
        try { if (typeof applyEffectiveGlobalCss === 'function') applyEffectiveGlobalCss(); } catch (e) { /* ignore */ }
    }

    /* ---------- 套用主题预设 ---------- */
    async function applyPresetMode(preset, modeKey) {
        if (!preset) return;
        if (modeKey !== 'dark') modeKey = 'light';
        var cfg = normConfig(preset[modeKey], modeKey);

        var contactsUrl = await mediaDataUrl(cfg.contactsBg);
        var chatsUrl = await mediaDataUrl(cfg.chatsBg);
        var menuUrl = await mediaDataUrl(cfg.menuBg);

        // FRIENDS 背景
        if (modeKey === 'dark') lsSet('mie_contacts_bg_night_v1', contactsUrl);
        else lsSet('mie_contacts_bg_v1', contactsUrl);

        // CHATS 背景与风格
        if (modeKey === 'dark') {
            lsSet('mie_chat_list_night_variant_v1', cfg.chatsVariant || 'n1');
            lsDel('mie_chat_list_night_preset');
            try {
                if (cfg.chatsBg && window.FrameMediaStore) {
                    var nb = await FrameMediaStore.getBlob(cfg.chatsBg);
                    if (nb) await FrameMediaStore.put(NIGHT_MEDIA_KEY, nb);
                    else await FrameMediaStore.remove(NIGHT_MEDIA_KEY);
                } else if (window.FrameMediaStore) {
                    await FrameMediaStore.remove(NIGHT_MEDIA_KEY);
                }
            } catch (e) { /* ignore */ }
        } else {
            lsSet('mie_chat_list_variant_v1', cfg.chatsVariant || 'v1');
            lsSet('mie_chat_list_bg_v1', chatsUrl);
        }

        // 角色设置页：风格 + 背景预设（夜间风格才有背景预设）
        if (typeof db !== 'undefined' && db && Array.isArray(db.characters)) {
            db.characters.forEach(function (c) {
                if (!c) return;
                if (modeKey === 'dark') c.nightUiStyle = cfg.charUiStyle || 'night_black';
                else c.uiStyle = cfg.charUiStyle || 'original';
                c.settingsBgPreset = cfg.charBgPreset || '';
            });
        }

        // Menu 外观 / 背景 / 卡片
        lsSet('mie_menu_theme', cfg.menuTheme === 'night' ? 'night' : 'day');
        if (menuUrl) {
            lsSet('mie_menu_bg_v1', menuUrl);
            lsSet('mie_menu_bg_kind', 'image');
            lsDel('mie_menu_bg_rot');
            lsDel('mie_menu_bg_crop');
            lsDel('mie_menu_bg_preset_cur');
        } else {
            lsDel('mie_menu_bg_v1');
            lsDel('mie_menu_bg_kind');
            lsDel('mie_menu_bg_preset_cur');
            try { if (window.FrameMediaStore) await FrameMediaStore.remove(MENU_VIDEO_ID); } catch (e) { /* ignore */ }
        }
        lsSet('mie_menu_card_frost', cfg.menuFrost ? '1' : '0');
        lsSet('mie_menu_card_blur', String(typeof cfg.menuBlur === 'number' ? cfg.menuBlur : 18));
        lsSet('mie_menu_card_alpha', String(typeof cfg.menuAlpha === 'number' ? cfg.menuAlpha : 50));

        // 全局 CSS 预设绑定（只改当前日/夜那一侧的绑定）
        if (typeof db !== 'undefined' && db) {
            var gcName = cfg.globalCssUse ? (cfg.globalCssPreset || '') : '';
            if (modeKey === 'light') db.globalCssDayPreset = gcName;
            else db.globalCssNightPreset = gcName;
        }

        try { if (typeof saveData === 'function') await saveData(); } catch (e) { /* ignore */ }

        // 主题预设上传了背景的页面，走独立层压过全局 CSS 预设里的页面背景
        try {
            if (typeof applyPagePresetBackgrounds === 'function') {
                applyPagePresetBackgrounds({ contactsBg: contactsUrl, chatsBg: chatsUrl, menuBg: menuUrl });
            }
        } catch (e) { /* ignore */ }

        if (document.body) document.body.classList.add('has-page-preset');
        await refreshAllAppearance();
    }

    async function applyCurrentModePreset(forcedMode) {
        if (!meta.enabled) return;
        var p = findPreset(meta.presetId);
        if (!p) return;
        var dn = forcedMode === 'day' || forcedMode === 'night' ? forcedMode : currentMode();
        await applyPresetMode(p, modeKeyOfDayNight(dn));
    }

    /* ---------- 启用 / 关闭（快照恢复） ---------- */
    async function takeSnapshot() {
        var snap = { ls: {}, db: {}, chars: [], nightMediaBacked: false };
        LS_KEYS.forEach(function (k) {
            try { snap.ls[k] = localStorage.getItem(k); } catch (e) { snap.ls[k] = null; }
        });
        if (typeof db !== 'undefined' && db) {
            snap.db.globalCssDayPreset = db.globalCssDayPreset || '';
            snap.db.globalCssNightPreset = db.globalCssNightPreset || '';
            snap.chars = (Array.isArray(db.characters) ? db.characters : []).map(function (c) {
                return { id: c.id, uiStyle: c.uiStyle, nightUiStyle: c.nightUiStyle, settingsBgPreset: c.settingsBgPreset };
            });
        }
        try {
            if (window.FrameMediaStore) {
                var blob = await FrameMediaStore.getBlob(NIGHT_MEDIA_KEY);
                if (blob) {
                    await FrameMediaStore.put(BACKUP_MEDIA_KEY, blob);
                    snap.nightMediaBacked = true;
                } else {
                    await FrameMediaStore.remove(BACKUP_MEDIA_KEY);
                }
            }
        } catch (e) { snap.nightMediaBacked = false; }
        return snap;
    }

    async function restoreSnapshot() {
        var b = readBackup();
        if (!b) return;
        Object.keys(b.ls || {}).forEach(function (k) {
            var v = b.ls[k];
            if (v === null || v === undefined) lsDel(k);
            else lsSet(k, v);
        });
        try {
            if (window.FrameMediaStore) {
                if (b.nightMediaBacked) {
                    var blob = await FrameMediaStore.getBlob(BACKUP_MEDIA_KEY);
                    if (blob) await FrameMediaStore.put(NIGHT_MEDIA_KEY, blob);
                    else await FrameMediaStore.remove(NIGHT_MEDIA_KEY);
                } else {
                    await FrameMediaStore.remove(NIGHT_MEDIA_KEY);
                }
                await FrameMediaStore.remove(BACKUP_MEDIA_KEY);
            }
        } catch (e) { /* ignore */ }
        if (typeof db !== 'undefined' && db) {
            db.globalCssDayPreset = (b.db && b.db.globalCssDayPreset) || '';
            db.globalCssNightPreset = (b.db && b.db.globalCssNightPreset) || '';
            if (Array.isArray(db.characters) && Array.isArray(b.chars)) {
                var map = {};
                b.chars.forEach(function (x) { if (x && x.id) map[x.id] = x; });
                db.characters.forEach(function (c) {
                    var x = map[c.id];
                    if (!x) return;
                    c.uiStyle = x.uiStyle;
                    c.nightUiStyle = x.nightUiStyle;
                    c.settingsBgPreset = x.settingsBgPreset;
                });
            }
        }
        try { if (typeof saveData === 'function') await saveData(); } catch (e) { /* ignore */ }
        try { if (typeof applyPagePresetBackgrounds === 'function') applyPagePresetBackgrounds({}); } catch (e) { /* ignore */ }
        await refreshAllAppearance();
    }

    async function setEnabled(flag) {
        flag = !!flag;
        if (flag) {
            if (!meta.enabled) {
                var snap = await takeSnapshot();
                writeBackup(snap);
            }
            meta.enabled = true;
            if (!findPreset(meta.presetId)) meta.presetId = meta.presets.length ? meta.presets[0].id : '';
            saveMeta();
            if (document.body) document.body.classList.add('has-page-preset');
            renderAll();
            await applyCurrentModePreset();
            toast('页面预设已开启');
        } else {
            meta.enabled = false;
            saveMeta();
            if (document.body) document.body.classList.remove('has-page-preset');
            renderAll();
            await restoreSnapshot();
            clearBackup();
            toast('已关闭，恢复开启前的设置');
        }
    }

    /* ---------- 主屏日/夜切换钩子（ui.js 调用） ---------- */
    async function onHomeModeChange(mode) {
        if (!meta.enabled) return;
        var p = findPreset(meta.presetId);
        if (!p) return;
        await applyPresetMode(p, modeKeyOfDayNight(mode));
    }

    /* ---------- 主页面渲染 ---------- */
    function summaryOfMode(p, mk) {
        var cfg = normConfig(p[mk], mk);
        var bgs = [];
        if (cfg.contactsBg) bgs.push('FRIENDS');
        if (cfg.chatsBg) bgs.push('CHATS');
        if (cfg.menuBg) bgs.push('MENU');
        return (bgs.length ? '背景 ' + bgs.length + ' 个' : '无背景') + ' · ' + (cfg.globalCssUse ? ('CSS：' + (cfg.globalCssPreset || '默认')) : 'CSS 未绑');
    }

    function summaryOf(p) {
        return '浅色：' + summaryOfMode(p, 'light') + '　｜　深色：' + summaryOfMode(p, 'dark');
    }

    function fillSelectOptions(sel, list, placeholder) {
        if (!sel) return;
        sel.innerHTML = '';
        var o0 = document.createElement('option');
        o0.value = '';
        o0.textContent = placeholder;
        sel.appendChild(o0);
        list.forEach(function (p) {
            var o = document.createElement('option');
            o.value = p.id;
            o.textContent = p.name;
            sel.appendChild(o);
        });
    }

    function renderAll() {
        var sw = document.getElementById('pp-enable-switch');
        if (sw) sw.checked = !!meta.enabled;
        var wrap = document.getElementById('pp-mode-selects');
        if (wrap) wrap.style.display = meta.enabled ? '' : 'none';

        var sel = document.getElementById('pp-theme-select');
        fillSelectOptions(sel, meta.presets, '— 选择主题预设 —');
        if (sel) sel.value = findPreset(meta.presetId) ? meta.presetId : '';

        var list = document.getElementById('pp-list');
        if (!list) return;
        list.innerHTML = '';
        if (!meta.presets.length) {
            var empty = document.createElement('div');
            empty.style.cssText = 'padding:26px 12px; text-align:center; color:#111; font-size:13px;';
            empty.textContent = '还没有主题预设，点右上角 ＋ 新建一个吧';
            list.appendChild(empty);
            return;
        }
        meta.presets.forEach(function (p) {
            var isUsing = meta.enabled && meta.presetId === p.id;
            var card = document.createElement('div');
            card.className = 'pp-glass-card pp-list-card';
            var left = document.createElement('div');
            left.style.cssText = 'min-width:0; flex:1;';
            var row1 = document.createElement('div');
            row1.style.cssText = 'display:flex; align-items:center; gap:8px;';
            var nm = document.createElement('div');
            nm.textContent = p.name;
            nm.style.cssText = 'font-size:calc(14.5px * var(--app-font-scale, 1)); font-weight:600; color:#111; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;';
            row1.appendChild(nm);
            if (isUsing) {
                var using = document.createElement('span');
                using.textContent = '使用中';
                using.style.cssText = 'flex-shrink:0; font-size:10.5px; padding:1px 8px; border-radius:999px; background:rgba(255,255,255,.75); color:#111; border:1px solid rgba(20,26,38,.08); box-shadow:0 2px 6px rgba(20,26,38,.05);';
                row1.appendChild(using);
            }
            left.appendChild(row1);
            card.appendChild(left);
            var arrow = document.createElement('span');
            arrow.textContent = '›';
            arrow.style.cssText = 'font-size:20px; color:#111; flex-shrink:0;';
            card.appendChild(arrow);
            card.addEventListener('click', function () { openEditor(p); });
            list.appendChild(card);
        });
    }

    function openPage() {
        try { if (typeof switchScreen === 'function') switchScreen('page-preset-screen'); } catch (e) { /* ignore */ }
        renderAll();
    }

    /* ---------- 编辑器 ---------- */
    function $(id) { return document.getElementById(id); }

    function fillVariantSelect(modeKey, value) {
        var sel = $('pp-chats-variant');
        if (!sel) return;
        var list = modeKey === 'dark' ? CHATS_DARK_VARIANTS : CHATS_LIGHT_VARIANTS;
        sel.innerHTML = '';
        list.forEach(function (it) {
            var o = document.createElement('option');
            o.value = it[0];
            o.textContent = it[1];
            sel.appendChild(o);
        });
        var ok = list.some(function (it) { return it[0] === value; });
        sel.value = ok ? value : list[0][0];
    }

    function fillCharStyleSelect(modeKey, value) {
        var sel = $('pp-char-style');
        if (!sel) return;
        var list = modeKey === 'dark' ? CHAR_DARK_STYLES : CHAR_LIGHT_STYLES;
        sel.innerHTML = '';
        list.forEach(function (it) {
            var o = document.createElement('option');
            o.value = it[0];
            o.textContent = it[1];
            sel.appendChild(o);
        });
        var ok = list.some(function (it) { return it[0] === value; });
        sel.value = ok ? value : list[0][0];
    }

    function fillCharBgPresetSelect(value) {
        var sel = $('pp-char-bg-preset');
        if (!sel) return;
        sel.innerHTML = '';
        var o0 = document.createElement('option');
        o0.value = '';
        o0.textContent = '无（默认）';
        sel.appendChild(o0);
        try {
            if (window.MieMenuBg && MieMenuBg.listPresets) {
                (MieMenuBg.listPresets() || []).forEach(function (p) {
                    var o = document.createElement('option');
                    o.value = p.id;
                    o.textContent = p.name;
                    sel.appendChild(o);
                });
            }
        } catch (e) { /* ignore */ }
        var exists = Array.prototype.some.call(sel.options || [], function (o) { return o.value === (value || ''); });
        sel.value = exists ? (value || '') : '';
    }

    function fillGlobalCssSelect(value) {
        var sel = $('pp-globalcss-preset');
        if (!sel) return;
        sel.innerHTML = '';
        var o0 = document.createElement('option');
        o0.value = '';
        o0.textContent = '全局 CSS 默认内容';
        sel.appendChild(o0);
        try {
            if (typeof db !== 'undefined' && db && Array.isArray(db.globalCssPresets)) {
                db.globalCssPresets.forEach(function (pr) {
                    if (!pr || !pr.name) return;
                    var o = document.createElement('option');
                    o.value = pr.name;
                    o.textContent = pr.name + (pr.boundMode === 'day' ? '（日间绑定）' : pr.boundMode === 'night' ? '（夜间绑定）' : '');
                    sel.appendChild(o);
                });
            }
        } catch (e) { /* ignore */ }
        if (value) {
            sel.value = value;
            if (sel.value !== value) {
                var extra = document.createElement('option');
                extra.value = value;
                extra.textContent = value + '（未找到，可能已删除）';
                sel.appendChild(extra);
                sel.value = value;
            }
        }
    }

    function currentBgUrl(modeKey, slot) {
        var st = (edState.media[modeKey] && edState.media[modeKey][slot]) || {};
        if (st.cleared) return '';
        if (st.preview) return st.preview;
        if (st.loadedUrl) return st.loadedUrl;
        return '';
    }

    function renderBgCell(slot) {
        if (!edState) return;
        var el = $(BG_EL[slot]);
        if (!el) return;
        var url = currentBgUrl(edState.tab, slot);
        if (url) {
            el.style.backgroundImage = 'url("' + String(url).replace(/["\\\r\n]/g, '') + '")';
            el.style.borderStyle = 'solid';
            el.textContent = '';
        } else {
            el.style.backgroundImage = '';
            el.style.borderStyle = 'dashed';
            el.textContent = '＋';
        }
    }

    function updateTabs() {
        if (!edState) return;
        var l = $('pp-tab-light'), d = $('pp-tab-dark');
        if (l) l.classList.toggle('active', edState.tab === 'light');
        if (d) d.classList.toggle('active', edState.tab === 'dark');
    }

    function renderForm() {
        if (!edState) return;
        var mk = edState.tab;
        var cfg = edState.configs[mk];
        updateTabs();
        fillVariantSelect(mk, cfg.chatsVariant);
        fillCharStyleSelect(mk, cfg.charUiStyle);
        fillCharBgPresetSelect(cfg.charBgPreset);
        fillGlobalCssSelect(cfg.globalCssPreset);
        var gcUse = $('pp-globalcss-use'); if (gcUse) gcUse.checked = !!cfg.globalCssUse;
        var mt = $('pp-menu-theme'); if (mt) mt.value = cfg.menuTheme === 'night' ? 'night' : 'day';
        var mf = $('pp-menu-frost'); if (mf) mf.checked = cfg.menuFrost !== false;
        var mb = $('pp-menu-blur'); if (mb) mb.value = String(cfg.menuBlur);
        var mbv = $('pp-menu-blur-val'); if (mbv) mbv.textContent = String(cfg.menuBlur) + 'px';
        var ma = $('pp-menu-alpha'); if (ma) ma.value = String(cfg.menuAlpha);
        var mav = $('pp-menu-alpha-val'); if (mav) mav.textContent = String(cfg.menuAlpha) + '%';
        SLOTS.forEach(renderBgCell);
    }

    function readFormIntoState() {
        if (!edState) return;
        var ed = $('pp-editor');
        if (!ed || ed.style.display === 'none') return;
        var mk = edState.tab;
        var cfg = edState.configs[mk];
        var def = defaultConfig(mk);
        var v;
        v = $('pp-chats-variant'); if (v && v.value) cfg.chatsVariant = v.value;
        v = $('pp-char-style'); if (v && v.value) cfg.charUiStyle = v.value;
        v = $('pp-char-bg-preset'); cfg.charBgPreset = v ? (v.value || '') : '';
        v = $('pp-menu-theme'); cfg.menuTheme = (v && v.value === 'night') ? 'night' : 'day';
        v = $('pp-menu-frost'); cfg.menuFrost = v ? !!v.checked : true;
        v = $('pp-menu-blur'); if (v) cfg.menuBlur = Math.max(0, Math.min(40, parseInt(v.value, 10) || 0));
        v = $('pp-menu-alpha'); if (v) cfg.menuAlpha = Math.max(25, Math.min(95, parseInt(v.value, 10) || 50));
        v = $('pp-globalcss-use'); cfg.globalCssUse = v ? !!v.checked : false;
        v = $('pp-globalcss-preset'); cfg.globalCssPreset = v ? (v.value || '') : '';
        // 保证字段合法
        if (!cfg.chatsVariant) cfg.chatsVariant = def.chatsVariant;
        if (!cfg.charUiStyle) cfg.charUiStyle = def.charUiStyle;
    }

    function switchTab(mk) {
        if (!edState || edState.tab === mk) return;
        readFormIntoState();
        edState.tab = mk;
        renderForm();
    }

    function openEditor(preset) {
        _edToken++;
        var token = _edToken;
        var p = preset || null;
        edState = {
            id: p ? p.id : null,
            tab: 'light',
            configs: {
                light: normConfig(p ? p.light : null, 'light'),
                dark: normConfig(p ? p.dark : null, 'dark')
            },
            orig: {
                light: p ? normConfig(p.light, 'light') : defaultConfig('light'),
                dark: p ? normConfig(p.dark, 'dark') : defaultConfig('dark')
            },
            media: { light: {}, dark: {} }
        };
        MODES.forEach(function (mk) { SLOTS.forEach(function (s) { edState.media[mk][s] = {}; }); });

        var titleEl = $('pp-editor-title');
        if (titleEl) titleEl.textContent = p ? '编辑主题' : '新建主题';
        var nameEl = $('pp-name-input');
        if (nameEl) nameEl.value = p ? p.name : '';
        var delBtn = $('pp-editor-delete');
        if (delBtn) delBtn.style.display = p ? '' : 'none';

        renderForm();

        // 异步加载两套模式的背景预览
        MODES.forEach(function (mk) {
            SLOTS.forEach(function (slot) {
                var mid = edState.configs[mk][slot];
                if (!mid || !window.FrameMediaStore) return;
                FrameMediaStore.getBlob(mid).then(function (blob) {
                    if (!blob || token !== _edToken) return null;
                    return blobToDataUrl(blob);
                }).then(function (u) {
                    if (!u || token !== _edToken || !edState) return;
                    var st = edState.media[mk][slot];
                    if (st.cleared || st.blob || st.preview) return;
                    st.loadedUrl = u;
                    if (edState.tab === mk) renderBgCell(slot);
                }).catch(function () { /* ignore */ });
            });
        });

        var pk = $('pp-picker'); if (pk) pk.style.display = 'none';
        var ed = $('pp-editor');
        if (ed) ed.style.display = 'flex';
    }

    function closeEditor() {
        _edToken++;
        edState = null;
        var pk = $('pp-picker'); if (pk) pk.style.display = 'none';
        var ed = $('pp-editor'); if (ed) ed.style.display = 'none';
    }

    /* ---------- 背景选择器 ---------- */
    function openPicker(slot) {
        if (!edState) return;
        pickerSlot = slot;
        var title = $('pp-picker-title');
        if (title) title.textContent = '选择 ' + (SLOT_LABEL[slot] || '背景');
        var list = $('pp-picker-list');
        if (!list) return;
        list.innerHTML = '';
        var presets = [];
        try { if (window.MieMenuBg && MieMenuBg.listPresets) presets = MieMenuBg.listPresets() || []; } catch (e) { presets = []; }
        if (!presets.length) {
            var em = document.createElement('div');
            em.style.cssText = 'grid-column:1/-1; padding:14px 4px; color:#111; font-size:12.5px;';
            em.textContent = '暂无已有预设，可以点上方「上传新图片」';
            list.appendChild(em);
        } else {
            presets.forEach(function (pr) {
                var tile = document.createElement('div');
                tile.style.cssText = 'cursor:pointer;';
                var thumb = document.createElement('div');
                thumb.style.cssText = 'width:100%; aspect-ratio:1/1; border-radius:16px; background-color:rgba(255,255,255,.6); background-position:center; background-size:cover; background-repeat:no-repeat; border:1px solid rgba(255,255,255,.9); box-shadow:0 4px 14px rgba(20,26,38,.07), inset 0 1px 0 rgba(255,255,255,.95);';
                var nm = document.createElement('div');
                nm.textContent = pr.name;
                nm.style.cssText = 'font-size:11.5px; color:#111; margin-top:5px; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;';
                tile.appendChild(thumb);
                tile.appendChild(nm);
                tile.addEventListener('click', function () { choosePresetBg(pr); });
                list.appendChild(tile);
                try {
                    if (window.MieMenuBg && MieMenuBg.getPresetUrl) {
                        Promise.resolve(MieMenuBg.getPresetUrl(pr.id)).then(function (u) {
                            if (u) thumb.style.backgroundImage = 'url("' + String(u).replace(/["\\\r\n]/g, '') + '")';
                        }).catch(function () { /* ignore */ });
                    }
                } catch (e) { /* ignore */ }
            });
        }
        var pk = $('pp-picker');
        if (pk) pk.style.display = 'flex';
    }

    function closePicker() {
        var pk = $('pp-picker');
        if (pk) pk.style.display = 'none';
        pickerSlot = null;
    }

    async function choosePresetBg(pr) {
        if (!edState || !pickerSlot) return;
        if (!window.FrameMediaStore) { toast('当前环境不支持'); return; }
        try {
            var blob = await FrameMediaStore.getBlob('mie_menu_bg_preset_' + pr.id);
            if (!blob) { toast('这个预设的素材找不到了'); return; }
            var url = await blobToDataUrl(blob);
            var mk = edState.tab;
            var slot = pickerSlot;
            edState.media[mk][slot] = { blob: blob, preview: url };
            renderBgCell(slot);
            closePicker();
        } catch (e) { toast('读取预设失败'); }
    }

    function clearCurrentSlot() {
        if (!edState || !pickerSlot) return;
        var mk = edState.tab;
        var slot = pickerSlot;
        edState.media[mk][slot] = { cleared: true };
        renderBgCell(slot);
        closePicker();
    }

    function pickFile(file) {
        if (!file || !edState || !pendingUploadSlot) return;
        if (!/^image\//.test(file.type || '')) { toast('请选择图片文件'); return; }
        var token = _edToken;
        var slot = pendingUploadSlot;
        pendingUploadSlot = null;
        (async function () {
            try {
                var url = (typeof compressImage === 'function')
                    ? await compressImage(file, { quality: 0.85, maxWidth: 1400, maxHeight: 2000 })
                    : await new Promise(function (resolve, reject) {
                        var r = new FileReader();
                        r.onload = function () { resolve(r.result); };
                        r.onerror = reject;
                        r.readAsDataURL(file);
                    });
                if (token !== _edToken || !url || !edState) return;
                var mk = edState.tab;
                edState.media[mk][slot] = { blob: dataUrlToBlob(url), preview: url };
                if (edState.tab === mk) renderBgCell(slot);
            } catch (e) { toast('图片读取失败'); }
        })();
    }

    /* ---------- 保存 / 删除 ---------- */
    async function saveEditor() {
        if (!edState) return;
        var nameEl = $('pp-name-input');
        var name = nameEl ? String(nameEl.value || '').trim() : '';
        if (!name) { toast('请填写主题名称'); if (nameEl) nameEl.focus(); return; }
        readFormIntoState();

        var existing = edState.id ? findPreset(edState.id) : null;
        var id = edState.id || makeId();
        var preset = { id: id, name: name, light: {}, dark: {} };

        // 先检查是否真的不支持媒体存储
        if (!window.FrameMediaStore) {
            var hasNewBlob = false;
            MODES.forEach(function (mk) {
                SLOTS.forEach(function (s) { if (edState.media[mk][s] && edState.media[mk][s].blob) hasNewBlob = true; });
            });
            if (hasNewBlob) { toast('当前环境不支持保存图片'); return; }
        }

        for (var mi = 0; mi < MODES.length; mi++) {
            var mk = MODES[mi];
            var srcCfg = edState.configs[mk];
            var outCfg = {};
            Object.keys(srcCfg).forEach(function (k) { outCfg[k] = srcCfg[k]; });
            for (var si = 0; si < SLOTS.length; si++) {
                var slot = SLOTS[si];
                var st = edState.media[mk][slot] || {};
                var oldMid = existing ? (normConfig(existing[mk], mk)[slot] || '') : '';
                if (st.blob && window.FrameMediaStore) {
                    try {
                        var newMid = slotMediaId(id, mk, slot);
                        await FrameMediaStore.put(newMid, st.blob);
                        outCfg[slot] = newMid;
                        if (oldMid && oldMid !== newMid) {
                            try { await FrameMediaStore.remove(oldMid); } catch (e2) { /* ignore */ }
                        }
                    } catch (e) { toast('图片保存失败'); outCfg[slot] = oldMid; }
                } else if (st.cleared) {
                    if (oldMid && window.FrameMediaStore) { try { await FrameMediaStore.remove(oldMid); } catch (e3) { /* ignore */ } }
                    outCfg[slot] = '';
                } else {
                    outCfg[slot] = oldMid;
                }
            }
            preset[mk] = normConfig(outCfg, mk);
        }

        if (existing) {
            var idx = meta.presets.indexOf(existing);
            if (idx >= 0) meta.presets[idx] = preset;
        } else {
            meta.presets.push(preset);
        }
        if (!findPreset(meta.presetId)) meta.presetId = id;

        saveMeta();
        closeEditor();
        renderAll();
        if (meta.enabled && meta.presetId === id) {
            await applyCurrentModePreset();
        }
        toast('主题已保存');
    }

    async function deleteEditing() {
        if (!edState || !edState.id) return;
        var id = edState.id;
        var p = findPreset(id);
        if (!p) { closeEditor(); return; }
        var ok = true;
        try { ok = window.confirm('确定删除主题「' + p.name + '」吗？'); } catch (e) { ok = true; }
        if (!ok) return;
        var toRemove = [];
        MODES.forEach(function (mk) {
            var cfg = normConfig(p[mk], mk);
            SLOTS.forEach(function (s) {
                if (cfg[s]) toRemove.push(cfg[s]);
                toRemove.push(slotMediaId(id, mk, s));
            });
        });
        if (window.FrameMediaStore) {
            toRemove.forEach(function (mid) { try { FrameMediaStore.remove(mid); } catch (e) { /* ignore */ } });
        }
        meta.presets = meta.presets.filter(function (x) { return x.id !== id; });
        if (meta.presetId === id) meta.presetId = meta.presets.length ? meta.presets[0].id : '';
        saveMeta();
        closeEditor();
        renderAll();
        toast('已删除主题');
    }

    /* ---------- 事件绑定 ---------- */
    function bindEvents() {
        var entry = $('clb-page-preset-entry');
        if (entry) entry.addEventListener('click', openPage);
        var addBtn = $('pp-add-btn');
        if (addBtn) addBtn.addEventListener('click', function () { openEditor(null); });
        var backBtn = $('pp-editor-back');
        if (backBtn) backBtn.addEventListener('click', closeEditor);
        var saveBtn = $('pp-editor-save');
        if (saveBtn) saveBtn.addEventListener('click', function () { saveEditor(); });
        var delBtn = $('pp-editor-delete');
        if (delBtn) delBtn.addEventListener('click', function () { deleteEditing(); });

        var sw = $('pp-enable-switch');
        if (sw) sw.addEventListener('change', function () { setEnabled(sw.checked); });
        var sel = $('pp-theme-select');
        if (sel) sel.addEventListener('change', function () {
            meta.presetId = sel.value || '';
            saveMeta();
            renderAll();
            if (meta.enabled) applyCurrentModePreset();
        });

        var tabL = $('pp-tab-light');
        if (tabL) tabL.addEventListener('click', function () { switchTab('light'); });
        var tabD = $('pp-tab-dark');
        if (tabD) tabD.addEventListener('click', function () { switchTab('dark'); });

        SLOTS.forEach(function (slot) {
            var el = $(BG_EL[slot]);
            if (el) el.addEventListener('click', function () { openPicker(slot); });
        });

        var pkClose = $('pp-picker-close');
        if (pkClose) pkClose.addEventListener('click', closePicker);
        var pk = $('pp-picker');
        if (pk) pk.addEventListener('click', function (e) { if (e.target === pk) closePicker(); });
        var pkUpload = $('pp-picker-upload');
        var fileInput = $('pp-file-input');
        if (pkUpload && fileInput) pkUpload.addEventListener('click', function () {
            pendingUploadSlot = pickerSlot;
            closePicker();
            fileInput.click();
        });
        var pkClear = $('pp-picker-clear');
        if (pkClear) pkClear.addEventListener('click', clearCurrentSlot);
        if (fileInput) fileInput.addEventListener('change', function (e) {
            var f = e.target.files && e.target.files[0];
            pickFile(f);
            try { fileInput.value = ''; } catch (e2) { /* ignore */ }
        });

        var mb = $('pp-menu-blur');
        var mbv = $('pp-menu-blur-val');
        if (mb && mbv) mb.addEventListener('input', function () { mbv.textContent = mb.value + 'px'; });
        var ma = $('pp-menu-alpha');
        var mav = $('pp-menu-alpha-val');
        if (ma && mav) ma.addEventListener('input', function () { mav.textContent = ma.value + '%'; });
    }

    function init() {
        bindEvents();
        if (meta.enabled && document.body) document.body.classList.add('has-page-preset');
        renderAll();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    window.PagePresets = {
        isEnabled: function () { return !!meta.enabled; },
        onHomeModeChange: onHomeModeChange,
        applyCurrent: applyCurrentModePreset,
        open: openPage,
        getMeta: function () { return JSON.parse(JSON.stringify(meta)); }
    };
})();