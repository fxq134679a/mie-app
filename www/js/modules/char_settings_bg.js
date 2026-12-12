// --- 角色设置页（夜间风格）背景预设 ---
// 预设来源：Menu（更多页）里保存的「背景预设」，存在 localStorage + FrameMediaStore。
// 选中后用它铺满 #chat-settings-screen 的最底层，卡片/顶栏保持在视频之上（区块不被覆盖）。
(function () {
    'use strict';

    var ROW_ID = 'cs-bg-preset-item';
    var PICKER_ID = 'cs-bg-picker';

    function $(id) { return document.getElementById(id); }

    function currentChar() {
        if (!window.db || !Array.isArray(db.characters)) return null;
        for (var i = 0; i < db.characters.length; i++) {
            if (db.characters[i].id === window.currentChatId) return db.characters[i];
        }
        return null;
    }

    function presets() {
        return (window.MieMenuBg && MieMenuBg.listPresets) ? MieMenuBg.listPresets() : [];
    }

    function presetOf(id) {
        return (window.MieMenuBg && MieMenuBg.getPreset) ? MieMenuBg.getPreset(id) : null;
    }

    function toast(msg) {
        if (typeof showToast === 'function') showToast(msg);
    }

    /* ---------- 底层画面 ---------- */
    function clearMedia() {
        var v = $('cs-bg-video'), img = $('cs-bg-img');
        if (v) {
            try { v.pause(); } catch (e) { /* ignore */ }
            v.onloadeddata = null;
            v.removeAttribute('src');
            try { v.load(); } catch (e) { /* ignore */ }
            v.style.display = 'none';
        }
        if (img) {
            img.onload = null;
            img.removeAttribute('src');
            img.style.display = 'none';
        }
    }

    function updateRow(c) {
        var row = $(ROW_ID);
        if (!row) return;
        var screen = $('chat-settings-screen');
        var night = !!(screen && screen.classList.contains('night-theme'));
        row.style.display = night ? '' : 'none';
        var nameEl = $('cs-bg-preset-name');
        if (!nameEl) return;
        var id = (c && c.settingsBgPreset) || '';
        var p = id ? presetOf(id) : null;
        nameEl.textContent = p ? p.name : '默认';
        row.classList.toggle('is-on', !!p);
    }

    function apply(c) {
        c = c || currentChar();
        var screen = $('chat-settings-screen');
        if (!screen) return;
        var night = screen.classList.contains('night-theme');
        var id = (c && night && c.settingsBgPreset) || '';
        var p = id ? presetOf(id) : null;

        if (!p || !window.MieMenuBg) {
            screen.classList.remove('cs-has-bg');
            clearMedia();
            updateRow(c);
            return;
        }

        screen.classList.add('cs-has-bg');
        var v = $('cs-bg-video'), img = $('cs-bg-img');

        Promise.resolve(MieMenuBg.getPresetUrl(id)).then(function (url) {
            if (!url) throw new Error('no url');
            if (p.kind === 'video') {
                if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
                if (!v) return;
                v.style.display = 'block';
                v.muted = true;
                v.loop = true;
                v.playsInline = true;
                v.setAttribute('playsinline', '');
                v.setAttribute('webkit-playsinline', '');
                if (v.getAttribute('src') !== url) v.src = url;
                var pr = v.play();
                if (pr && pr.catch) pr.catch(function () { /* 自动播放受限时保留首帧 */ });
            } else {
                if (v) {
                    try { v.pause(); } catch (e) { /* ignore */ }
                    v.style.display = 'none';
                    v.removeAttribute('src');
                }
                if (!img) return;
                img.style.display = 'block';
                img.src = url;
            }
        }).catch(function () {
            screen.classList.remove('cs-has-bg');
            clearMedia();
        });

        updateRow(c);
    }

    function pauseVideo() {
        var v = $('cs-bg-video');
        if (!v) return;
        try { v.pause(); } catch (e) { /* ignore */ }
    }

    function resumeVideo() {
        var v = $('cs-bg-video');
        if (!v || v.style.display === 'none') return;
        var pr = v.play();
        if (pr && pr.catch) pr.catch(function () { /* ignore */ });
    }

    /* ---------- 预设选择面板 ---------- */
    var ICON_VIDEO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="2.2"/><path d="M15.5 11l5-3v8l-5-3z"/></svg>';
    var ICON_NONE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M6.5 17.5l11-11"/></svg>';

    function buildPicker() {
        if ($(PICKER_ID)) return;
        var sheet = document.createElement('div');
        sheet.id = PICKER_ID;
        sheet.className = 'csb-sheet';
        sheet.setAttribute('aria-hidden', 'true');
        sheet.innerHTML = [
            '<div class="csb-sheet__panel">',
            '  <div class="csb-sheet__head">',
            '    <div class="csb-sheet__title">背景预设</div>',
            '    <button type="button" class="csb-sheet__close" aria-label="关闭">×</button>',
            '  </div>',
            '  <div class="csb-sheet__hint">来自「更多」页保存的预设；选中后会铺在这个设置页的最底层，卡片仍然盖在视频上面。</div>',
            '  <div class="csb-grid" id="csb-grid"></div>',
            '  <button type="button" class="csb-done">完成</button>',
            '</div>'
        ].join('');
        document.body.appendChild(sheet);
        sheet.addEventListener('click', function (e) {
            if (e.target === sheet) closePicker();
        });
        sheet.querySelector('.csb-sheet__close').addEventListener('click', closePicker);
        sheet.querySelector('.csb-done').addEventListener('click', closePicker);
    }

    function renderGrid() {
        var grid = $('csb-grid');
        if (!grid) return;
        var c = currentChar();
        var cur = (c && c.settingsBgPreset) || '';
        var list = presets();
        grid.innerHTML = '';

        // 默认（不用预设）
        var none = document.createElement('button');
        none.type = 'button';
        none.className = 'csb-item' + (cur ? '' : ' on');
        none.innerHTML = '<span class="csb-thumb is-none">' + ICON_NONE + '</span><span class="csb-name">默认</span>';
        none.addEventListener('click', function () { choose(''); });
        grid.appendChild(none);

        if (!list.length) {
            var empty = document.createElement('div');
            empty.className = 'csb-empty';
            empty.textContent = '还没有预设。去「更多」页 → 背景设置 → 上传视频/图片并保存为预设，这里就会出现。';
            grid.appendChild(empty);
            return;
        }

        list.forEach(function (p) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'csb-item' + (p.id === cur ? ' on' : '');
            var thumb = document.createElement('span');
            thumb.className = 'csb-thumb' + (p.kind === 'video' ? ' is-video' : '');
            if (p.kind === 'video') thumb.innerHTML = ICON_VIDEO;
            btn.appendChild(thumb);
            var nm = document.createElement('span');
            nm.className = 'csb-name';
            nm.textContent = p.name;
            btn.appendChild(nm);
            // 图片预设顺手贴缩略图，视频只用图标（避免一次解一堆视频）
            if (p.kind !== 'video' && window.MieMenuBg && MieMenuBg.getPresetUrl) {
                Promise.resolve(MieMenuBg.getPresetUrl(p.id)).then(function (u) {
                    thumb.style.backgroundImage = 'url("' + u + '")';
                }).catch(function () { /* ignore */ });
            }
            btn.addEventListener('click', function () { choose(p.id); });
            grid.appendChild(btn);
        });
    }

    function openPicker() {
        buildPicker();
        renderGrid();
        var sheet = $(PICKER_ID);
        if (sheet) {
            sheet.classList.add('open');
            sheet.setAttribute('aria-hidden', 'false');
        }
    }

    function closePicker() {
        var sheet = $(PICKER_ID);
        if (sheet) {
            sheet.classList.remove('open');
            sheet.setAttribute('aria-hidden', 'true');
        }
    }

    function choose(id) {
        var c = currentChar();
        if (!c) return;
        c.settingsBgPreset = id || '';
        if (typeof saveData === 'function') saveData();
        apply(c);
        renderGrid();
        var p = id ? presetOf(id) : null;
        toast(p ? ('已把「' + p.name + '」设为设置页背景') : '已恢复纯黑背景');
    }

    /* ---------- 绑定 ---------- */
    // 设置页的 HTML 是运行时注入的，脚本加载时这些节点还不存在，
    // 所以用 document 级事件委托，行一出现就能点。
    let bound = false;
    let observed = false;

    function bind() {
        if (bound) return;
        bound = true;
        document.addEventListener('click', function (e) {
            var t = e.target;
            if (!t || !t.closest) return;
            if (t.closest('#' + ROW_ID)) {
                e.preventDefault();
                e.stopPropagation();
                openPicker();
            }
        }, true);
    }

    // 设置页显示时才播放视频，离开就暂停，省电
    function ensureObserver() {
        if (observed) return;
        var screen = $('chat-settings-screen');
        if (!screen || typeof MutationObserver === 'undefined') return;
        observed = true;
        new MutationObserver(function () {
            if (screen.classList.contains('active')) resumeVideo();
            else pauseVideo();
        }).observe(screen, { attributes: true, attributeFilter: ['class'] });
    }

    window.CharSettingsBg = {
        apply: function (char) { bind(); ensureObserver(); apply(char); },
        updateRow: updateRow,
        openPicker: openPicker,
        closePicker: closePicker
    };

    bind();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { bind(); ensureObserver(); });
    else ensureObserver();
})();
