// --- Menu（更多页）整页背景 + 功能区块磨砂设置 ---
// 与 contacts_bg.js / chat_list_bg.js 同款入口（设置页 chat-list-bg-screen）
// 支持两类背景：
//   1) 图片：压缩后存 localStorage（mie_menu_bg_v1）
//   2) 视频：Blob 存 IndexedDB（FrameMediaStore，id = mie_menu_bg_video_v1），localStorage 只存类型标记
// 两类都可以「旋转 + 裁剪」：只把方向与裁剪框记下来，显示时按裁剪框铺满整页，
// 不再用 MediaRecorder 重新编码视频（那条路在 iOS / WebView 里经常产出空视频，导致换完没反应）。
(function () {
    'use strict';

    var IMG_KEY = 'mie_menu_bg_v1';
    var KIND_KEY = 'mie_menu_bg_kind';     // 'image' | 'video'
    var ROT_KEY = 'mie_menu_bg_rot';       // 0 / 90 / 180 / 270
    var CROP_KEY = 'mie_menu_bg_crop';     // {x,y,w,h}，相对「旋转后画面」的比例
    var THEME_KEY = 'mie_menu_theme';      // 'day' | 'night'
    var FROST_KEY = 'mie_menu_card_frost'; // '0' = 关（实心白）/ 其它 = 开
    var BLUR_KEY = 'mie_menu_card_blur';   // 0-40，单位 px
    var ALPHA_KEY = 'mie_menu_card_alpha'; // 25-95，卡片通透度百分比
    var VIDEO_ID = 'mie_menu_bg_video_v1';
    var VIDEO_MAX = 80 * 1024 * 1024;      // 80MB 上限，避免把 IndexedDB 撑爆
    var IMG_MAX_SIDE = 1600;

    var FULL_CROP = { x: 0, y: 0, w: 1, h: 1 };

    function readBg() {
        try { return localStorage.getItem(IMG_KEY) || ''; } catch (e) { return ''; }
    }
    function readKind() {
        try { return localStorage.getItem(KIND_KEY) || (readBg() ? 'image' : ''); } catch (e) { return ''; }
    }
    function isVideo() { return readKind() === 'video'; }
    function isGalaxy() { var gk = readKind(); return (gk === 'galaxy' || gk === 'lightning' || gk === 'rays' || gk === 'siderays' || gk === 'lightrays' || gk === 'particles') && !!window.MenuGalaxy; }

    function readRot() {
        var v = 0;
        try { v = parseInt(localStorage.getItem(ROT_KEY), 10) || 0; } catch (e) { /* ignore */ }
        v = ((v % 360) + 360) % 360;
        return (v === 90 || v === 180 || v === 270) ? v : 0;
    }
    function writeRot(v) {
        try {
            if (v) localStorage.setItem(ROT_KEY, String(v));
            else localStorage.removeItem(ROT_KEY);
        } catch (e) { /* ignore */ }
    }

    function readCrop() {
        var c = null;
        try { c = JSON.parse(localStorage.getItem(CROP_KEY) || 'null'); } catch (e) { c = null; }
        if (!c || typeof c !== 'object') return { x: 0, y: 0, w: 1, h: 1 };
        var x = Math.min(0.98, Math.max(0, Number(c.x) || 0));
        var y = Math.min(0.98, Math.max(0, Number(c.y) || 0));
        var w = Math.min(1 - x, Math.max(0.02, Number(c.w) || 1));
        var h = Math.min(1 - y, Math.max(0.02, Number(c.h) || 1));
        return { x: x, y: y, w: w, h: h };
    }
    function writeCrop(c) {
        try {
            if (!c || (c.x < 0.002 && c.y < 0.002 && c.w > 0.998 && c.h > 0.998)) {
                localStorage.removeItem(CROP_KEY);
            } else {
                localStorage.setItem(CROP_KEY, JSON.stringify({ x: c.x, y: c.y, w: c.w, h: c.h }));
            }
        } catch (e) { /* ignore */ }
    }

    function toast(msg) {
        if (typeof showToast === 'function') showToast(msg);
    }

    function isVideoFile(file) {
        if (!file) return false;
        if ((file.type || '').indexOf('video/') === 0) return true;
        return /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(file.name || '');
    }

    /* ---------- 核心布局：把「旋转后画面」里 crop 那一块铺满 box ----------
       box   —— 负责裁切的盒子（整页 / 设置页小预览 / 编辑器舞台）
       stage —— 旋转后完整画面的容器，尺寸和偏移由裁剪框决定
       media —— 原始 video 或 img，宽高按旋转方向摆好，绕自己中心旋转
       比例不一致时取 max 缩放，等于自动从裁剪结果里再取一块铺满（cover）。 */
    function layoutCropped(box, stage, media, rot, crop, isImage) {
        if (!box || !stage || !media) return;
        var W = box.clientWidth, H = box.clientHeight;
        if (!W || !H) return;
        var rawW = isImage ? media.naturalWidth : media.videoWidth;
        var rawH = isImage ? media.naturalHeight : media.videoHeight;
        if (!rawW || !rawH) return;
        var swapped = (rot === 90 || rot === 270);
        var OW = swapped ? rawH : rawW;       // 旋转后完整画面
        var OH = swapped ? rawW : rawH;
        var c = crop || FULL_CROP;
        if (!c.w || !c.h) c = FULL_CROP;
        var k = Math.max(W / (c.w * OW), H / (c.h * OH));
        var sw = OW * k, sh = OH * k;
        stage.style.position = 'absolute';
        stage.style.width = sw + 'px';
        stage.style.height = sh + 'px';
        stage.style.left = (-c.x * sw) + 'px';
        stage.style.top = (-c.y * sh) + 'px';
        media.style.position = 'absolute';
        media.style.left = '50%';
        media.style.top = '50%';
        media.style.width = (swapped ? sh : sw) + 'px';
        media.style.height = (swapped ? sw : sh) + 'px';
        media.style.maxWidth = 'none';
        media.style.maxHeight = 'none';
        media.style.objectFit = 'fill';
        media.style.transformOrigin = 'center center';
        media.style.transform = 'translate(-50%, -50%) rotate(' + rot + 'deg)';
    }

    function layoutBg() {
        var box = document.getElementById('more-bg-layer');
        var stage = document.getElementById('more-bg-stage');
        if (!box || !stage) return;
        if (isVideo()) {
            layoutCropped(box, stage, document.getElementById('more-bg-video'), readRot(), readCrop(), false);
        } else {
            layoutCropped(box, stage, document.getElementById('more-bg-img'), readRot(), readCrop(), true);
        }
    }

    function layoutPreview() {
        var box = document.getElementById('mmb-preview');
        var stage = document.getElementById('mmb-preview-stage');
        if (!box || !stage) return;
        if (isVideo()) {
            layoutCropped(box, stage, document.getElementById('mmb-preview-video'), readRot(), readCrop(), false);
        } else {
            layoutCropped(box, stage, document.getElementById('mmb-preview-img'), readRot(), readCrop(), true);
        }
    }

    function pauseBgVideo() {
        var vid = document.getElementById('more-bg-video');
        if (!vid) return;
        try { vid.pause(); } catch (e) { /* ignore */ }
        vid.removeAttribute('src');
        vid.dataset.bgUrl = '';
        try { vid.load(); } catch (e) { /* ignore */ }
    }

    // 应用：视频优先；没视频时回落到图片；都没有则纯白
    function apply() {
        var screen = document.getElementById('more-screen');
        if (!screen) return;
        var layer = document.getElementById('more-bg-layer');
        var stage = document.getElementById('more-bg-stage');
        var vid = document.getElementById('more-bg-video');
        var img = document.getElementById('more-bg-img');

        applyTheme();
        screen.style.backgroundImage = '';
        if (hasUserGlobalCss()) {
            // 用户全局 CSS 接管 Menu 页：不放背景图/视频，也不加 more-has-bg/more-has-video
            pauseBgVideo();
            screen.classList.remove('more-has-bg', 'more-has-video', 'more-galaxy');
            if (window.MenuGalaxy) window.MenuGalaxy.unmountMain();
            if (layer) layer.style.display = 'none';
            if (vid) vid.style.display = 'none';
            if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
            return;
        }

        // 代码生成的星系背景（内置预设，透明卡片风格）
        if (isGalaxy()) {
            pauseBgVideo();
            screen.classList.remove('more-has-video');
            screen.classList.add('more-has-bg', 'more-galaxy');
            if (vid) vid.style.display = 'none';
            if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
            if (layer) layer.style.display = 'block';
            window.MenuGalaxy.mountMain();
            return;
        }
        screen.classList.remove('more-galaxy');
        if (window.MenuGalaxy) window.MenuGalaxy.unmountMain();

        var kind = readKind();
        if (kind === 'video' && window.FrameMediaStore) {
            screen.classList.add('more-has-bg', 'more-has-video');
            if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
            if (layer) layer.style.display = 'block';
            if (vid) {
                vid.style.display = 'block';
                vid.muted = true;
                vid.loop = true;
                vid.playsInline = true;
                vid.setAttribute('playsinline', '');
                vid.setAttribute('webkit-playsinline', '');
                FrameMediaStore.getUrl(VIDEO_ID).then(function (u) {
                    if (vid.dataset.bgUrl !== u) {
                        vid.dataset.bgUrl = u;
                        vid.src = u;
                        try { vid.load(); } catch (e) { /* ignore */ }
                    }
                    layoutBg();
                    vid.onloadeddata = layoutBg;
                    var p = vid.play();
                    if (p && p.catch) p.catch(function () { /* 系统限制自动播放时保持静帧 */ });
                    setTimeout(layoutBg, 60);
                }).catch(function () {
                    // 视频素材丢了：退回图片/纯白，避免整页空白
                    screen.classList.remove('more-has-video');
                    if (layer) layer.style.display = 'none';
                    var fallback = readBg();
                    if (fallback && img) {
                        screen.classList.add('more-has-bg');
                        img.style.display = 'block';
                        img.src = fallback;
                        if (img.complete) layoutBg(); else img.onload = layoutBg;
                    } else {
                        screen.classList.remove('more-has-bg');
                    }
                });
            }
            return;
        }

        // 图片 / 纯白
        screen.classList.remove('more-has-video');
        pauseBgVideo();
        if (vid) vid.style.display = 'none';
        var url = readBg();
        if (url) {
            screen.classList.add('more-has-bg');
            if (layer) layer.style.display = 'block';
            if (img && stage) {
                img.style.display = 'block';
                if (img.getAttribute('src') !== url) img.src = url;
                if (img.complete && img.naturalWidth) layoutBg(); else img.onload = layoutBg;
            }
        } else {
            screen.classList.remove('more-has-bg');
            if (layer) layer.style.display = 'none';
            if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
        }
    }

    // 设置页里的迷你预览
    function sync() {
        var preview = document.getElementById('mmb-preview');
        var pvVid = document.getElementById('mmb-preview-video');
        var pvImg = document.getElementById('mmb-preview-img');
        if (!preview) return;
        renderPresets();   // 顺带刷新预设高亮（进设置页 / 换过背景都会走到这里）

        if (isGalaxy()) {
            preview.classList.remove('mmb-has-video');
            preview.classList.add('mmb-has-bg', 'mmb-has-galaxy');
            if (pvVid) {
                try { pvVid.pause(); } catch (e) { /* ignore */ }
                pvVid.removeAttribute('src');
                pvVid.style.display = 'none';
            }
            if (pvImg) { pvImg.style.display = 'none'; pvImg.removeAttribute('src'); }
            window.MenuGalaxy.mountPreview();
            toggleAdjustBtn(false);
            return;
        }
        preview.classList.remove('mmb-has-galaxy');
        if (window.MenuGalaxy) window.MenuGalaxy.unmountPreview();

        if (isVideo() && window.FrameMediaStore) {
            preview.classList.add('mmb-has-bg', 'mmb-has-video');
            if (pvImg) { pvImg.style.display = 'none'; pvImg.removeAttribute('src'); }
            if (pvVid) {
                pvVid.style.display = 'block';
                FrameMediaStore.getUrl(VIDEO_ID).then(function (u) {
                    pvVid.src = u;
                    layoutPreview();
                    pvVid.onloadeddata = layoutPreview;
                    var p = pvVid.play();
                    if (p && p.catch) p.catch(function () { /* ignore */ });
                }).catch(function () {
                    pvVid.style.display = 'none';
                    preview.classList.remove('mmb-has-video');
                });
            }
            toggleAdjustBtn(true);
            return;
        }

        preview.classList.remove('mmb-has-video');
        if (pvVid) {
            try { pvVid.pause(); } catch (e) { /* ignore */ }
            pvVid.removeAttribute('src');
            pvVid.style.display = 'none';
        }
        var url = readBg();
        if (pvImg && url) {
            pvImg.style.display = 'block';
            if (pvImg.getAttribute('src') !== url) pvImg.src = url;
            if (pvImg.complete && pvImg.naturalWidth) layoutPreview(); else pvImg.onload = layoutPreview;
        } else if (pvImg) {
            pvImg.style.display = 'none';
            pvImg.removeAttribute('src');
        }
        preview.classList.toggle('mmb-has-bg', !!url);
        toggleAdjustBtn(!!url);
    }

    function toggleAdjustBtn(show) {
        var btn = document.getElementById('mmb-rotate-btn');
        if (btn) btn.style.display = show ? 'block' : 'none';
    }

    /* ---------- 保存 ---------- */
    function compressToDataUrl(file) {
        return new Promise(function (resolve, reject) {
            var url = URL.createObjectURL(file);
            var img = new Image();
            img.onload = function () {
                try {
                    var k = Math.min(1, IMG_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
                    var c = document.createElement('canvas');
                    c.width = Math.max(2, Math.round(img.naturalWidth * k));
                    c.height = Math.max(2, Math.round(img.naturalHeight * k));
                    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                    var out = c.toDataURL('image/jpeg', 0.88);
                    URL.revokeObjectURL(url);
                    resolve(out);
                } catch (e) {
                    URL.revokeObjectURL(url);
                    reject(e);
                }
            };
            img.onerror = function () {
                URL.revokeObjectURL(url);
                reject(new Error('图片无法解码'));
            };
            img.src = url;
        });
    }

    async function saveImageUrl(url, rot, crop) {
        try {
            localStorage.setItem(IMG_KEY, url);
            localStorage.setItem(KIND_KEY, 'image');
        } catch (e) {
            toast('图片太大存不下，换一张小一点的');
            return false;
        }
        writeRot(rot || 0);
        writeCrop(crop || null);
        writeCurPreset('');   // 手改过就不再是某个预设
        if (window.FrameMediaStore) {
            try { await FrameMediaStore.remove(VIDEO_ID); } catch (e) { /* ignore */ }
        }
        apply();
        sync();
        return true;
    }

    async function saveVideo(file, rot, crop) {
        if (!window.FrameMediaStore) { toast('当前环境不支持视频背景'); return false; }
        if (file.size > VIDEO_MAX) { toast('视频超过 80MB，请换小一点的'); return false; }
        try {
            // 先删旧素材（同时清掉 Blob URL 缓存），再写入新视频
            try { await FrameMediaStore.remove(VIDEO_ID); } catch (e) { /* ignore */ }
            await FrameMediaStore.put(VIDEO_ID, file);
            try { localStorage.removeItem(IMG_KEY); } catch (e) { /* ignore */ }
            localStorage.setItem(KIND_KEY, 'video');
            writeRot(rot || 0);
            writeCrop(crop || null);
            writeCurPreset('');   // 手改过就不再是某个预设
            apply();
            sync();
            return true;
        } catch (err) {
            console.warn('[menu_bg] 视频保存失败', err);
            toast('视频保存失败，可能是存储空间不足');
            return false;
        }
    }

    /* ---------- Menu 背景预设：上传视频/图片 → 命名 → 点一下换上 ---------- */
    var PRESET_KEY = 'mie_menu_bg_presets';       // [{id,name,kind}]
    var PRESET_MEDIA = 'mie_menu_bg_preset_';     // IndexedDB 里每条预设一个 Blob
    var PRESET_CUR = 'mie_menu_bg_preset_cur';    // 当前正在用的预设 id
    var presetUploadQueue = [];                   // 待上传：[{file,name,kind,objUrl}]
    var presetUploadSaving = false;

    var ICON_VIDEO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="2.2"/><path d="M15.5 11l5-3v8l-5-3z"/></svg>';

    function readPresets() {
        try {
            var a = JSON.parse(localStorage.getItem(PRESET_KEY) || '[]');
            if (!Array.isArray(a)) return [];
            return a.filter(function (p) { return p && p.id && p.name; })
                .map(function (p) { return { id: String(p.id), name: String(p.name), kind: p.kind === 'video' ? 'video' : 'image' }; });
        } catch (e) { return []; }
    }

    function writePresets(list) {
        try { localStorage.setItem(PRESET_KEY, JSON.stringify(list)); return true; }
        catch (e) { toast('预设列表存不下了'); return false; }
    }

    function readCurPreset() {
        try { return localStorage.getItem(PRESET_CUR) || ''; } catch (e) { return ''; }
    }

    function writeCurPreset(id) {
        try {
            if (id) localStorage.setItem(PRESET_CUR, id);
            else localStorage.removeItem(PRESET_CUR);
        } catch (e) { /* ignore */ }
    }

    function blobToDataUrl(blob) {
        return new Promise(function (resolve, reject) {
            var fr = new FileReader();
            fr.onload = function () { resolve(String(fr.result || '')); };
            fr.onerror = function () { reject(new Error('read fail')); };
            fr.readAsDataURL(blob);
        });
    }

    // 预设横排：最前面是「上传」，后面是每个预设
    function renderPresets() {
        var row = document.getElementById('mmb-preset-row');
        if (!row) return;
        var list = readPresets();
        var cur = readCurPreset();
        row.innerHTML = '';

        var add = document.createElement('button');
        add.type = 'button';
        add.className = 'mmb-preset-add';
        add.id = 'mmb-preset-add-btn';
        add.setAttribute('aria-label', '上传视频作为预设');
        add.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0L7 9m5-5l5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg><span>上传</span>';
        add.addEventListener('click', function () {
            var inp = document.getElementById('mmb-preset-file');
            if (inp) inp.click();
        });
        row.appendChild(add);

        // 内置星系预设（代码生成的 WebGL 星空，透明卡片风格）；点一下换上，再点当前预设或点右上角小笔 → 调参数
        if (window.MenuGalaxy) {
            window.MenuGalaxy.presets().forEach(function (gp) {
                var gkind = gp.template || 'galaxy';
                var gcurId = gkind + ':' + gp.id;
                var on = (readKind() === gkind) && cur === gcurId;
                var wrap = document.createElement('div');
                wrap.className = 'mmb-preset-chip is-galaxy' + (on ? ' on' : '');
                wrap.dataset.gpid = gp.id;

                var main = document.createElement('button');
                main.type = 'button';
                main.className = 'mmb-preset-main';
                main.setAttribute('aria-label', gp.name);
                var thumb = document.createElement('span');
                thumb.className = 'mmb-preset-thumb';
                var turl = window.MenuGalaxy.thumb(gp.id);
                if (turl) thumb.style.backgroundImage = 'url("' + turl + '")';
                main.appendChild(thumb);
                var nm = document.createElement('span');
                nm.className = 'mmb-preset-chipname';
                nm.textContent = gp.name;
                main.appendChild(nm);
                main.addEventListener('click', function () {
                    if (readKind() === gkind && readCurPreset() === gcurId) {
                        window.MenuGalaxy.openEditor(gp.id);
                    } else {
                        applyGalaxyPreset(gp.id);
                    }
                });
                wrap.appendChild(main);

                var ed = document.createElement('button');
                ed.type = 'button';
                ed.className = 'mmb-galaxy-edit';
                ed.setAttribute('aria-label', '编辑「' + gp.name + '」参数');
                ed.innerHTML = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>';
                ed.addEventListener('click', function (ev) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    window.MenuGalaxy.openEditor(gp.id);
                });
                wrap.appendChild(ed);

                row.appendChild(wrap);
            });
        }

        list.forEach(function (p) {
            var chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'mmb-preset-chip' + (p.id === cur ? ' on' : '');
            chip.dataset.pid = p.id;

            var thumb = document.createElement('span');
            thumb.className = 'mmb-preset-thumb';
            if (p.kind === 'video') { chip.classList.add('is-video'); thumb.innerHTML = ICON_VIDEO; }
            chip.appendChild(thumb);

            var nm = document.createElement('span');
            nm.className = 'mmb-preset-chipname';
            nm.textContent = p.name;
            chip.appendChild(nm);

            // 图片预设顺手把缩略图贴上；视频用图标，避免一次解码一堆视频
            if (p.kind !== 'video' && window.FrameMediaStore) {
                FrameMediaStore.getUrl(PRESET_MEDIA + p.id).then(function (u) {
                    thumb.style.backgroundImage = 'url("' + u + '")';
                }).catch(function () { /* ignore */ });
            }

            chip.addEventListener('click', function () { applyPreset(p.id); });
            row.appendChild(chip);
        });
    }

    /* ---------- 上传预设弹窗：一次可选多个文件，逐个改名后批量保存 ---------- */
    function presetFileKind(file) {
        var t = String(file && file.type || '').toLowerCase();
        if (t.indexOf('video/') === 0) return 'video';
        if (t.indexOf('image/') === 0) return 'image';
        var n = String(file && file.name || '');
        if (/\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(n)) return 'video';
        if (/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(n)) return 'image';
        return '';
    }

    function presetNameFromFile(file) {
        var base = String(file && file.name || '').replace(/\.[^.]+$/, '').trim();
        return base || '我的背景';
    }

    function presetSizeText(bytes) {
        var n = Number(bytes) || 0;
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
        return (n / 1024 / 1024).toFixed(1) + ' MB';
    }

    function releaseUploadUrls() {
        presetUploadQueue.forEach(function (item) {
            if (item && item.objUrl) { try { URL.revokeObjectURL(item.objUrl); } catch (e) { /* ignore */ } }
        });
    }

    function openPresetUpload(fileList) {
        var modal = document.getElementById('mmb-preset-upload');
        var list = document.getElementById('mmb-up-list');
        if (!modal || !list) return;

        releaseUploadUrls();
        presetUploadQueue = [];
        var skipped = 0;
        Array.prototype.forEach.call(fileList || [], function (file) {
            if (!file) return;
            var kind = presetFileKind(file);
            if (!kind || file.size > VIDEO_MAX) { skipped += 1; return; }
            presetUploadQueue.push({ file: file, name: presetNameFromFile(file), kind: kind, objUrl: '' });
        });

        if (!presetUploadQueue.length) {
            toast(skipped ? '这些文件超过 80MB 或格式不支持' : '没有选到文件');
            return;
        }

        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
        var panel = modal.querySelector('.mmb-up__panel');
        if (panel) panel.classList.toggle('night', effNight());

        renderPresetUpload(skipped);
        setTimeout(function () {
            var first = list.querySelector('.mmb-up__input');
            if (first) { try { first.focus(); first.select(); } catch (e) { /* ignore */ } }
        }, 80);
    }

    function closePresetUpload() {
        var modal = document.getElementById('mmb-preset-upload');
        if (modal) {
            modal.classList.remove('open');
            modal.setAttribute('aria-hidden', 'true');
        }
        releaseUploadUrls();
        presetUploadQueue = [];
        presetUploadSaving = false;
        var btn = document.getElementById('mmb-up-save');
        if (btn) { btn.disabled = false; btn.textContent = '保存'; }
    }

    function renderPresetUpload(skipped) {
        var list = document.getElementById('mmb-up-list');
        var sub = document.getElementById('mmb-up-sub');
        var errEl = document.getElementById('mmb-up-err');
        var saveBtn = document.getElementById('mmb-up-save');
        if (!list) return;
        list.innerHTML = '';

        presetUploadQueue.forEach(function (item, index) {
            var row = document.createElement('div');
            row.className = 'mmb-up__row';

            var thumb = document.createElement('span');
            thumb.className = 'mmb-up__thumb' + (item.kind === 'video' ? ' is-video' : '');
            if (item.kind === 'video') {
                thumb.innerHTML = ICON_VIDEO;
            } else {
                if (!item.objUrl) item.objUrl = URL.createObjectURL(item.file);
                thumb.style.backgroundImage = 'url("' + item.objUrl + '")';
            }
            row.appendChild(thumb);

            var col = document.createElement('div');
            col.className = 'mmb-up__col';

            var input = document.createElement('input');
            input.type = 'text';
            input.className = 'mmb-up__input';
            input.value = item.name;
            input.maxLength = 24;
            input.placeholder = '给这个预设起个名字';
            input.addEventListener('input', function () {
                item.name = input.value;
                input.classList.remove('is-invalid');
            });
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') { e.preventDefault(); savePresetUpload(); }
            });
            col.appendChild(input);

            var meta = document.createElement('span');
            meta.className = 'mmb-up__meta';
            meta.textContent = (item.file.name || '文件') + ' · ' + presetSizeText(item.file.size);
            col.appendChild(meta);

            row.appendChild(col);

            var del = document.createElement('button');
            del.type = 'button';
            del.className = 'mmb-up__del';
            del.setAttribute('aria-label', '移除这个文件');
            del.innerHTML = '&times;';
            del.addEventListener('click', function () {
                if (item.objUrl) { try { URL.revokeObjectURL(item.objUrl); } catch (e) { /* ignore */ } }
                presetUploadQueue.splice(index, 1);
                if (!presetUploadQueue.length) { closePresetUpload(); return; }
                renderPresetUpload(0);
            });
            row.appendChild(del);

            list.appendChild(row);
        });

        if (sub) sub.textContent = '共 ' + presetUploadQueue.length + ' 个文件 · 可逐个改名';
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = presetUploadQueue.length > 1 ? ('保存 ' + presetUploadQueue.length + ' 个') : '保存';
        }
        if (errEl) {
            errEl.textContent = skipped ? ('已跳过 ' + skipped + ' 个超过 80MB 或格式不支持的文件') : '';
        }
    }

    async function savePresetUpload() {
        if (presetUploadSaving || !presetUploadQueue.length) return;
        if (!window.FrameMediaStore) { toast('当前环境不支持预设存储'); return; }

        var errEl = document.getElementById('mmb-up-err');
        var emptyCount = 0;
        presetUploadQueue.forEach(function (item) {
            var v = String(item.name || '').trim();
            item.name = v;
            var input = null;
            if (!v) emptyCount += 1;
        });
        if (emptyCount) {
            if (errEl) errEl.textContent = '还有 ' + emptyCount + ' 个预设没起名字';
            var rows = document.querySelectorAll('#mmb-up-list .mmb-up__input');
            for (var k = 0; k < rows.length; k++) {
                if (!rows[k].value.trim()) rows[k].classList.add('is-invalid');
            }
            return;
        }

        presetUploadSaving = true;
        var saveBtn = document.getElementById('mmb-up-save');
        if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '保存中…'; }

        var tasks = presetUploadQueue.slice();
        var list = readPresets();
        var okCount = 0;
        var failCount = 0;

        for (var i = 0; i < tasks.length; i++) {
            var task = tasks[i];
            var id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + i;
            try {
                await FrameMediaStore.put(PRESET_MEDIA + id, task.file);
                list.push({ id: id, name: task.name, kind: task.kind });
                okCount += 1;
            } catch (e) {
                console.warn('[menu_bg] 预设素材保存失败', e);
                failCount += 1;
            }
        }

        var wrote = okCount > 0 ? writePresets(list) : false;
        var firstName = tasks[0] ? tasks[0].name : '';
        presetUploadSaving = false;
        closePresetUpload();
        renderPresets();

        if (okCount && wrote) {
            toast(okCount > 1 ? ('已保存 ' + okCount + ' 个预设') : ('已保存预设「' + firstName + '」'));
        } else if (failCount || !wrote) {
            toast('保存失败，可能是存储空间不足');
        }
    }

    // 选中内置星系预设 = 直接把它当成 Menu 背景（透明卡片风格）
    function applyGalaxyPreset(id, silent) {
        if (!window.MenuGalaxy) return;
        var p = window.MenuGalaxy.presets().filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        var gkind = p.template || 'galaxy';
        try {
            localStorage.removeItem(IMG_KEY);
            localStorage.removeItem(ROT_KEY);
            localStorage.removeItem(CROP_KEY);
            localStorage.setItem(KIND_KEY, gkind);
        } catch (e) { /* ignore */ }
        if (window.FrameMediaStore) {
            try { FrameMediaStore.remove(VIDEO_ID); } catch (e) { /* ignore */ }
        }
        window.MenuGalaxy.select(id);
        writeCurPreset(gkind + ':' + id);
        apply();
        sync();
        renderPresets();
        if (!silent) toast('已换成「' + p.name + '」');
    }

    // 选中预设 = 直接把它当成 Menu 背景
    async function applyPreset(id) {
        var p = readPresets().filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        if (!window.FrameMediaStore) { toast('当前环境不支持预设'); return; }
        var blob = null;
        try { blob = await FrameMediaStore.getBlob(PRESET_MEDIA + id); } catch (e) { blob = null; }
        if (!blob) { toast('这个预设的素材找不到了'); return; }

        if (p.kind === 'video') {
            var okV = await saveVideo(blob, 0, null);
            if (okV) { writeCurPreset(id); renderPresets(); toast('已换成「' + p.name + '」'); }
            return;
        }
        var dataUrl = '';
        try { dataUrl = await blobToDataUrl(blob); } catch (e) { dataUrl = ''; }
        if (!dataUrl) { toast('这个预设读不出来'); return; }
        var okI = await saveImageUrl(dataUrl, 0, null);
        if (okI) { writeCurPreset(id); renderPresets(); toast('已换成「' + p.name + '」'); }
    }

    function openPresetManager() {
        renderManagerList();
        var m = document.getElementById('mmb-preset-manager');
        if (m) { m.classList.add('open'); m.setAttribute('aria-hidden', 'false'); }
    }

    function closePresetManager() {
        var m = document.getElementById('mmb-preset-manager');
        if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
    }

    function renderManagerList() {
        var wrap = document.getElementById('mmb-preset-manager-list');
        if (!wrap) return;
        var list = readPresets();
        wrap.innerHTML = '';
        if (!list.length) {
            var empty = document.createElement('div');
            empty.className = 'mmb-pm__empty';
            empty.textContent = '还没有预设，先在上面点「上传」存一个';
            wrap.appendChild(empty);
            return;
        }
        list.forEach(function (p) {
            var item = document.createElement('div');
            item.className = 'mmb-pm__item';

            var thumb = document.createElement('span');
            thumb.className = 'mmb-pm__thumb';
            if (p.kind === 'video') { thumb.classList.add('is-video'); thumb.innerHTML = ICON_VIDEO; }
            if (p.kind !== 'video' && window.FrameMediaStore) {
                FrameMediaStore.getUrl(PRESET_MEDIA + p.id).then(function (u) {
                    thumb.style.backgroundImage = 'url("' + u + '")';
                }).catch(function () { /* ignore */ });
            }
            item.appendChild(thumb);

            var nm = document.createElement('span');
            nm.className = 'mmb-pm__name';
            nm.textContent = p.name;
            item.appendChild(nm);

            var acts = document.createElement('div');
            acts.className = 'mmb-pm__acts';

            var ren = document.createElement('button');
            ren.type = 'button';
            ren.className = 'mmb-pm__btn';
            ren.textContent = '重命名';
            ren.addEventListener('click', function () {
                var next = prompt('新的名字', p.name);
                if (next === null) return;
                var name = String(next).trim();
                if (!name) return;
                var all = readPresets();
                all.forEach(function (x) { if (x.id === p.id) x.name = name; });
                writePresets(all);
                renderManagerList();
                renderPresets();
            });
            acts.appendChild(ren);

            var del = document.createElement('button');
            del.type = 'button';
            del.className = 'mmb-pm__btn danger';
            del.textContent = '删除';
            del.addEventListener('click', function () {
                if (!confirm('删除预设「' + p.name + '」？')) return;
                var all = readPresets().filter(function (x) { return x.id !== p.id; });
                writePresets(all);
                if (window.FrameMediaStore) {
                    try { FrameMediaStore.remove(PRESET_MEDIA + p.id); } catch (e) { /* ignore */ }
                }
                if (readCurPreset() === p.id) writeCurPreset('');
                renderManagerList();
                renderPresets();
                toast('预设已删除');
            });
            acts.appendChild(del);

            item.appendChild(acts);
            wrap.appendChild(item);
        });
    }

    function bindPresets() {
        var file = document.getElementById('mmb-preset-file');
        if (file) file.addEventListener('change', function (e) {
            var files = e.target.files ? Array.prototype.slice.call(e.target.files) : [];
            e.target.value = '';
            if (!files.length) return;
            openPresetUpload(files);
        });

        var cancel = document.getElementById('mmb-up-cancel');
        if (cancel) cancel.addEventListener('click', closePresetUpload);

        var okBtn = document.getElementById('mmb-up-save');
        if (okBtn) okBtn.addEventListener('click', savePresetUpload);

        var upModal = document.getElementById('mmb-preset-upload');
        if (upModal) upModal.addEventListener('click', function (e) {
            if (e.target === upModal) closePresetUpload();
        });

        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            var m = document.getElementById('mmb-preset-upload');
            if (m && m.classList.contains('open')) closePresetUpload();
        });

        var manageBtn = document.getElementById('mmb-preset-manage-btn');
        if (manageBtn) manageBtn.addEventListener('click', openPresetManager);

        var doneBtn = document.getElementById('mmb-preset-manager-done');
        if (doneBtn) doneBtn.addEventListener('click', closePresetManager);

        var sheet = document.getElementById('mmb-preset-manager');
        if (sheet) sheet.addEventListener('click', function (e) {
            if (e.target === sheet) closePresetManager();
        });
    }

    /* ---------- 日夜外观：Menu 页 + 停留时的底栏 ---------- */
    function readTheme() {
        try { return localStorage.getItem(THEME_KEY) === 'night' ? 'night' : 'day'; } catch (e) { return 'day'; }
    }

    /* 主屏是否处于夜间：主屏开夜间时 Menu 强制跟夜间，主屏回日间则恢复用户自己选的外观 */
    var _homeNight = false;

    function effNight() {
        return _homeNight || readTheme() === 'night';
    }

    // 全局 CSS 美化生效时（body.has-global-css），Menu 页自带背景图/视频/夜间外观让位给用户 CSS
    function hasUserGlobalCss() {
        // 页面预设开启时（body.has-page-preset）Menu 外观由页面预设接管，不再给全局 CSS 让位
        return !!(document.body && document.body.classList.contains('has-global-css') && !document.body.classList.contains('has-page-preset'));
    }

    function isMenuActive() {
        var s = document.getElementById('more-screen');
        return !!(s && s.classList.contains('active'));
    }

    // 底栏只在 Menu 页时跟随夜间 / 星系背景，其它页面（Chats / Friends / 朋友圈）保持白色
    function syncNavTheme() {
        var nav = document.getElementById('global-bottom-nav');
        if (!nav) return;
        nav.classList.toggle('mv-night', (effNight() || isGalaxy()) && isMenuActive());
    }

    function applyTheme() {
        var night = effNight();
        var screen = document.getElementById('more-screen');
        if (screen) screen.classList.toggle('more-night', night && !hasUserGlobalCss());
        var seg = document.getElementById('mmb-theme-seg');
        if (seg) {
            var btns = seg.querySelectorAll('button');
            for (var i = 0; i < btns.length; i++) {
                var b = btns[i];
                b.classList.toggle('on', (b.getAttribute('data-theme') === 'night') === night);
            }
        }
        syncNavTheme();
    }

    /* ---------- 画面方向 + 裁剪编辑（图片 / 视频共用） ---------- */
    var editState = {
        file: null, url: '', rot: 0, vw: 0, vh: 0, isImage: false,
        crop: { x: 0, y: 0, w: 1, h: 1 },   // 相对“旋转后画面”的比例
        box: { w: 0, h: 0 }
    };

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    function resetCropState() {
        editState.crop = { x: 0, y: 0, w: 1, h: 1 };
    }

    function isFullCrop() {
        var c = editState.crop;
        return c.x < 0.002 && c.y < 0.002 && c.w > 0.998 && c.h > 0.998;
    }

    // 旋转后的画面尺寸（源像素）
    function orientedSize() {
        var swapped = (editState.rot === 90 || editState.rot === 270);
        return {
            w: swapped ? editState.vh : editState.vw,
            h: swapped ? editState.vw : editState.vh
        };
    }

    function setBusy(show, text) {
        var box = document.getElementById('mmb-busy');
        var label = document.getElementById('mmb-busy-text');
        if (box) box.classList.toggle('open', !!show);
        if (label && text) label.textContent = text;
        var done = document.getElementById('mmb-editor-done');
        if (done) done.disabled = !!show;
    }

    function editorMedia() {
        return editState.isImage
            ? document.getElementById('mmb-stage-img')
            : document.getElementById('mmb-stage-video');
    }

    function updateEditorHint() {
        var hint = document.getElementById('mmb-editor-hint');
        if (!hint) return;
        var rot = editState.rot;
        var label;
        if (rot === 0) {
            label = '原始方向';
        } else if (rot === 180) {
            label = '上下颠倒（旋转 180°）';
        } else {
            var basePortrait = editState.vh >= editState.vw;
            var portrait = basePortrait ? false : true;
            label = (portrait ? '竖屏' : '横向') + '（旋转 ' + rot + '°）';
        }
        hint.textContent = '当前：' + label;

        var tag = document.getElementById('mmb-stage-tag');
        if (tag) {
            if (editState.vw && editState.vh) {
                var portrait2 = editState.vh > editState.vw;
                var shape2 = editState.vh === editState.vw ? '方图' : (portrait2 ? '竖屏' : '横屏');
                tag.textContent = '原片 ' + editState.vw + '×' + editState.vh + ' · ' + shape2;
            } else {
                tag.textContent = '';
            }
        }
    }

    // 舞台：按「旋转后的完整画面」等比放进舞台，媒体铺满自身盒子再旋转，裁剪框才能和画面对齐
    function layoutStage() {
        var stage = document.getElementById('mmb-stage');
        var media = editorMedia();
        if (!stage || !media) return;
        var W = stage.clientWidth, H = stage.clientHeight;
        if (!W || !H || !editState.vw || !editState.vh) return;

        var os = orientedSize();
        var k = Math.min(W / os.w, H / os.h);
        var dw = Math.round(os.w * k);
        var dh = Math.round(os.h * k);
        var swapped = (editState.rot === 90 || editState.rot === 270);

        media.style.width = (swapped ? dh : dw) + 'px';
        media.style.height = (swapped ? dw : dh) + 'px';
        media.style.objectFit = 'fill';
        media.style.objectPosition = 'center center';
        media.style.transform = 'translate(-50%, -50%) rotate(' + editState.rot + 'deg)';

        editState.box = { w: dw, h: dh };
        var crop = document.getElementById('mmb-crop');
        if (crop) {
            crop.style.width = dw + 'px';
            crop.style.height = dh + 'px';
        }
        renderCrop();
    }

    function formatPct(v) { return Math.round(v * 100) + '%'; }

    function renderCrop() {
        var wrap = document.getElementById('mmb-crop');
        var rect = document.getElementById('mmb-crop-rect');
        var c = editState.crop;
        if (wrap) wrap.style.pointerEvents = editState.box.w ? 'auto' : 'none';
        if (rect) {
            rect.style.left = formatPct(c.x);
            rect.style.top = formatPct(c.y);
            rect.style.width = formatPct(c.w);
            rect.style.height = formatPct(c.h);
        }
        var size = document.getElementById('mmb-crop-size');
        var os = orientedSize();
        if (size) {
            if (os.w && os.h) {
                var px = Math.round(os.w * c.w) + '×' + Math.round(os.h * c.h);
                size.textContent = px;
                size.title = isFullCrop() ? '全画面' : '裁剪后的画面';
            } else {
                size.textContent = '';
            }
        }
        var chips = document.querySelectorAll('#mmb-crop-ratios .mmb-chip');
        if (!chips.length) { updateEditorHint(); return; }
        if (isFullCrop()) markRatio('full');
        updateEditorHint();
    }

    function markRatio(ratio) {
        var chips = document.querySelectorAll('#mmb-crop-ratios .mmb-chip');
        for (var i = 0; i < chips.length; i++) {
            chips[i].classList.toggle('on', chips[i].getAttribute('data-ratio') === ratio);
        }
    }

    function applyRatio(ratio) {
        var os = orientedSize();
        if (!os.w || !os.h) return;
        if (ratio === 'full') {
            resetCropState();
            markRatio('full');
            renderCrop();
            return;
        }
        var ar;
        if (ratio === '1:1') ar = 1;
        else if (ratio === '16:9') ar = 16 / 9;
        else {
            var screen = document.getElementById('more-screen');
            var sw = (screen && screen.clientWidth) || 390;
            var sh = (screen && screen.clientHeight) || 844;
            ar = sw / sh;                  // 屏幕比例，铺满时不会被 cover 再裁
        }
        var cw = os.w, ch = os.h;
        if (os.w / os.h > ar) { ch = os.h; cw = os.h * ar; } else { cw = os.w; ch = os.w / ar; }
        editState.crop = {
            x: (1 - cw / os.w) / 2,
            y: (1 - ch / os.h) / 2,
            w: cw / os.w,
            h: ch / os.h
        };
        markRatio(ratio);
        renderCrop();
    }

    function openEditor(file, rot, crop) {
        var ed = document.getElementById('mmb-editor');
        var stage = document.getElementById('mmb-stage');
        var vid = document.getElementById('mmb-stage-video');
        var img = document.getElementById('mmb-stage-img');
        if (!ed || !vid || !img || !file) return;
        if (editState.url) { try { URL.revokeObjectURL(editState.url); } catch (e) { /* ignore */ } }

        editState.file = file;
        editState.isImage = !isVideoFile(file);
        editState.rot = ((parseInt(rot, 10) || 0) % 360 + 360) % 360;
        editState.vw = 0;
        editState.vh = 0;
        editState.crop = crop ? { x: crop.x, y: crop.y, w: crop.w, h: crop.h } : { x: 0, y: 0, w: 1, h: 1 };
        if (stage) stage.classList.toggle('is-image', editState.isImage);
        editState.url = URL.createObjectURL(file);

        if (editState.isImage) {
            try { vid.pause(); } catch (e) { /* ignore */ }
            vid.onloadedmetadata = null;
            vid.removeAttribute('src');
            img.onload = function () {
                editState.vw = img.naturalWidth;
                editState.vh = img.naturalHeight;
                updateEditorHint();
                layoutStage();
            };
            img.src = editState.url;
        } else {
            img.onload = null;
            img.removeAttribute('src');
            vid.muted = true;
            vid.loop = true;
            vid.playsInline = true;
            vid.setAttribute('playsinline', '');
            vid.setAttribute('webkit-playsinline', '');
            vid.onloadedmetadata = function () {
                editState.vw = vid.videoWidth;
                editState.vh = vid.videoHeight;
                updateEditorHint();
                layoutStage();
            };
            vid.src = editState.url;
        }

        ed.classList.add('open');
        ed.setAttribute('aria-hidden', 'false');
        updateEditorHint();
        requestAnimationFrame(function () {
            layoutStage();
            if (editState.isImage) {
                if (img.complete && img.naturalWidth) {
                    editState.vw = img.naturalWidth;
                    editState.vh = img.naturalHeight;
                    updateEditorHint();
                    layoutStage();
                }
                return;
            }
            var p = vid.play();
            if (p && p.catch) p.catch(function () { /* 自动播放被限制时保留首帧 */ });
            // 个别内核在 src 赋值后立刻给元数据，不会触发 loadedmetadata，这里补一次
            if (vid.readyState >= 1 && vid.videoWidth) {
                editState.vw = vid.videoWidth;
                editState.vh = vid.videoHeight;
                updateEditorHint();
                layoutStage();
            }
        });
    }

    function closeEditor() {
        var ed = document.getElementById('mmb-editor');
        var vid = document.getElementById('mmb-stage-video');
        var img = document.getElementById('mmb-stage-img');
        setBusy(false);
        if (ed) {
            ed.classList.remove('open');
            ed.setAttribute('aria-hidden', 'true');
        }
        if (vid) {
            try { vid.pause(); } catch (e) { /* ignore */ }
            vid.onloadedmetadata = null;
            vid.removeAttribute('src');
            try { vid.load(); } catch (e) { /* ignore */ }
        }
        if (img) {
            img.onload = null;
            img.removeAttribute('src');
        }
        if (editState.url) {
            try { URL.revokeObjectURL(editState.url); } catch (e) { /* ignore */ }
            editState.url = '';
        }
    }

    function rotateBy(delta) {
        editState.rot = ((editState.rot + delta) % 360 + 360) % 360;
        resetCropState();
        markRatio('full');
        layoutStage();
    }

    // 图片：把「旋转 + 裁剪」直接烘进一张新图，存起来显示（不依赖任何视频编码）
    function bakeImage(imgEl, rot, crop) {
        if (!imgEl || !imgEl.naturalWidth) throw new Error('no image');
        var swapped = (rot === 90 || rot === 270);
        var OW = swapped ? imgEl.naturalHeight : imgEl.naturalWidth;
        var OH = swapped ? imgEl.naturalWidth : imgEl.naturalHeight;
        var k = Math.min(1, IMG_MAX_SIDE / Math.max(crop.w * OW, crop.h * OH));
        var off = document.createElement('canvas');
        off.width = Math.max(2, Math.round(OW * k));
        off.height = Math.max(2, Math.round(OH * k));
        var og = off.getContext('2d');
        og.translate(off.width / 2, off.height / 2);
        og.rotate(rot * Math.PI / 180);
        og.drawImage(imgEl, -imgEl.naturalWidth * k / 2, -imgEl.naturalHeight * k / 2, imgEl.naturalWidth * k, imgEl.naturalHeight * k);

        var c = document.createElement('canvas');
        c.width = Math.max(2, Math.round(crop.w * OW * k));
        c.height = Math.max(2, Math.round(crop.h * OH * k));
        c.getContext('2d').drawImage(
            off,
            crop.x * OW * k, crop.y * OH * k,
            crop.w * OW * k, crop.h * OH * k,
            0, 0, c.width, c.height
        );
        return c.toDataURL('image/jpeg', 0.9);
    }

    async function confirmEditor() {
        var file = editState.file;
        if (!file) { closeEditor(); return; }
        var rot = editState.rot;
        var crop = { x: editState.crop.x, y: editState.crop.y, w: editState.crop.w, h: editState.crop.h };
        var isImg = editState.isImage;

        if (isImg) {
            setBusy(true, '正在保存图片…');
            var url = '';
            try {
                url = bakeImage(document.getElementById('mmb-stage-img'), rot, crop);
            } catch (e) {
                url = '';
            }
            setBusy(false);
            closeEditor();
            editState.file = null;
            if (!url) { toast('这张图读不出来，换一张试试'); return; }
            var ok = await saveImageUrl(url, rot, crop);
            if (ok) toast('Menu 页背景已按裁剪更换');
            return;
        }

        // 视频：不再重新编码，只记下方向和裁剪框，播放时按裁剪铺满整页（秒生效，iOS 也不会失败）
        closeEditor();
        editState.file = null;
        var done = await saveVideo(file, rot, crop);
        if (done) toast('Menu 背景视频已按裁剪更换');
    }

    async function editExistingVideo() {
        if (!window.FrameMediaStore) { toast('当前环境不支持视频背景'); return; }
        try {
            var blob = await FrameMediaStore.getBlob(VIDEO_ID);
            if (!blob) { toast('没有可调整的视频'); return; }
            openEditor(blob, readRot(), readCrop());
        } catch (e) {
            console.warn('[menu_bg] 读取视频失败', e);
            toast('读取视频失败');
        }
    }

    async function editExistingImage() {
        var url = readBg();
        if (!url) { toast('还没有设置背景图'); return; }
        try {
            var blob = await (await fetch(url)).blob();
            var ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
            var file = new File([blob], 'menu-bg.' + ext, { type: blob.type || 'image/jpeg' });
            openEditor(file, readRot(), readCrop());
        } catch (e) {
            console.warn('[menu_bg] 读取背景图失败', e);
            toast('读取背景图失败');
        }
    }

    /* ---------- 功能卡片的磨砂样式（设置页「Menu → 模糊卡片」） ---------- */
    var CARD_DEF = { frost: true, blur: 18, alpha: 50 };

    function readCardCfg() {
        var cfg = { frost: CARD_DEF.frost, blur: CARD_DEF.blur, alpha: CARD_DEF.alpha };
        try {
            if (localStorage.getItem(FROST_KEY) === '0') cfg.frost = false;
            var b = parseInt(localStorage.getItem(BLUR_KEY), 10);
            if (isFinite(b)) cfg.blur = Math.max(0, Math.min(40, b));
            var a = parseInt(localStorage.getItem(ALPHA_KEY), 10);
            if (isFinite(a)) cfg.alpha = Math.max(25, Math.min(95, a));
        } catch (e) { /* ignore */ }
        return cfg;
    }

    function writeCardCfg(key, val) {
        try { localStorage.setItem(key, String(val)); } catch (e) { /* ignore */ }
    }

    // 把配置落到 CSS 变量 + 屏幕 class，并回显控件
    var cardSyncing = false;

    function syncRange(el, val) {
        if (!el || String(el.value) === String(val)) return;
        el.value = String(val);
        try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* ignore */ }
    }

    function applyCard() {
        var cfg = readCardCfg();
        var root = document.documentElement;
        if (root && root.style && root.style.setProperty) {
            root.style.setProperty('--menu-card-blur', cfg.blur + 'px');
            root.style.setProperty('--menu-card-alpha', (cfg.alpha / 100).toFixed(2));
        }
        var screen = document.getElementById('more-screen');
        if (screen) screen.classList.toggle('more-flat', !cfg.frost);
        var cp = document.getElementById('mmb-cp');
        if (cp) cp.classList.toggle('is-flat', !cfg.frost);

        cardSyncing = true;
        var sw = document.getElementById('mmb-frost-switch');
        if (sw && sw.checked !== cfg.frost) sw.checked = cfg.frost;
        var br = document.getElementById('mmb-blur-range');
        syncRange(br, cfg.blur);
        var bv = document.getElementById('mmb-blur-val');
        if (bv) bv.textContent = cfg.blur + 'px';
        var ar = document.getElementById('mmb-alpha-range');
        syncRange(ar, cfg.alpha);
        var av = document.getElementById('mmb-alpha-val');
        if (av) av.textContent = cfg.alpha + '%';
        cardSyncing = false;
    }

    function bindCard() {
        var sw = document.getElementById('mmb-frost-switch');
        if (sw) sw.addEventListener('change', function () {
            if (cardSyncing) return;
            writeCardCfg(FROST_KEY, sw.checked ? '1' : '0');
            applyCard();
            toast(sw.checked ? '卡片磨砂已打开' : '卡片已改为实心白');
        });

        var br = document.getElementById('mmb-blur-range');
        if (br) br.addEventListener('input', function () {
            if (cardSyncing) return;
            writeCardCfg(BLUR_KEY, br.value);
            applyCard();
        });

        var ar = document.getElementById('mmb-alpha-range');
        if (ar) ar.addEventListener('input', function () {
            if (cardSyncing) return;
            writeCardCfg(ALPHA_KEY, ar.value);
            applyCard();
        });
    }

    function bind() {
        var uploadBtn = document.getElementById('mmb-upload-btn');
        var fileInput = document.getElementById('mmb-file-input');
        var resetBtn = document.getElementById('mmb-reset-btn');

        if (uploadBtn && fileInput) {
            uploadBtn.addEventListener('click', function () { fileInput.click(); });
            fileInput.addEventListener('change', function (e) {
                var file = e.target.files && e.target.files[0];
                e.target.value = '';
                if (!file) return;
                // 图片和视频都先进编辑器：先看方向、选裁剪，再确定落盘
                try {
                    openEditor(file, 0, null);
                } catch (err) {
                    console.warn('[menu_bg] 打开编辑器失败', err);
                    toast('这个文件打不开，换一张图片或视频试试');
                }
            });
        }

        if (resetBtn) {
            resetBtn.addEventListener('click', function () {
                try {
                    localStorage.removeItem(IMG_KEY);
                    localStorage.removeItem(KIND_KEY);
                    localStorage.removeItem(ROT_KEY);
                    localStorage.removeItem(CROP_KEY);
                } catch (e) { /* ignore */ }
                if (window.FrameMediaStore) {
                    try { FrameMediaStore.remove(VIDEO_ID); } catch (e) { /* ignore */ }
                }
                writeCurPreset('');
                apply();
                sync();
                renderPresets();
                toast('Menu 背景已重置');
            });
        }

        // 重新调整已经上传的那张图 / 那段视频
        var adjustBtn = document.getElementById('mmb-rotate-btn');
        if (adjustBtn) adjustBtn.addEventListener('click', function () {
            if (isVideo()) editExistingVideo();
            else editExistingImage();
        });

        // 编辑器
        var editor = document.getElementById('mmb-editor');
        var cancelBtn = document.getElementById('mmb-editor-cancel');
        var doneBtn = document.getElementById('mmb-editor-done');
        var leftBtn = document.getElementById('mmb-rot-left');
        var rightBtn = document.getElementById('mmb-rot-right');
        var resetRotBtn = document.getElementById('mmb-rot-reset');

        if (cancelBtn) cancelBtn.addEventListener('click', function () {
            closeEditor();
            editState.file = null;
        });
        if (doneBtn) doneBtn.addEventListener('click', confirmEditor);
        if (leftBtn) leftBtn.addEventListener('click', function () { rotateBy(-90); });
        if (rightBtn) rightBtn.addEventListener('click', function () { rotateBy(90); });
        if (resetRotBtn) resetRotBtn.addEventListener('click', function () {
            editState.rot = 0;
            resetCropState();
            markRatio('full');
            layoutStage();
        });

        // 裁剪框：拖动移动，四角拉伸
        var cropWrap = document.getElementById('mmb-crop');
        var drag = null;
        if (cropWrap) {
            cropWrap.addEventListener('pointerdown', function (e) {
                if (!editState.box.w) return;
                var handle = e.target && e.target.getAttribute ? e.target.getAttribute('data-h') : '';
                drag = {
                    mode: handle || 'move',
                    x0: e.clientX,
                    y0: e.clientY,
                    start: { x: editState.crop.x, y: editState.crop.y, w: editState.crop.w, h: editState.crop.h },
                    bw: editState.box.w,
                    bh: editState.box.h
                };
                try { cropWrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
                markRatio('');
                e.preventDefault();
            });
            cropWrap.addEventListener('pointermove', function (e) {
                if (!drag || !drag.bw || !drag.bh) return;
                var dx = (e.clientX - drag.x0) / drag.bw;
                var dy = (e.clientY - drag.y0) / drag.bh;
                var s = drag.start;
                var c = editState.crop;
                var min = 0.12;
                if (drag.mode === 'move') {
                    c.x = clamp(s.x + dx, 0, 1 - s.w);
                    c.y = clamp(s.y + dy, 0, 1 - s.h);
                    c.w = s.w;
                    c.h = s.h;
                } else {
                    var l = s.x, t = s.y, r = s.x + s.w, b = s.y + s.h;
                    if (drag.mode.indexOf('w') >= 0) l = clamp(s.x + dx, 0, r - min);
                    if (drag.mode.indexOf('e') >= 0) r = clamp(s.x + s.w + dx, l + min, 1);
                    if (drag.mode.indexOf('n') >= 0) t = clamp(s.y + dy, 0, b - min);
                    if (drag.mode.indexOf('s') >= 0) b = clamp(s.y + s.h + dy, t + min, 1);
                    c.x = l; c.y = t; c.w = r - l; c.h = b - t;
                }
                renderCrop();
            });
            function endDrag(e) {
                if (!drag) return;
                drag = null;
                try { cropWrap.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            }
            cropWrap.addEventListener('pointerup', endDrag);
            cropWrap.addEventListener('pointercancel', endDrag);
        }

        // 裁剪比例快捷
        var ratios = document.getElementById('mmb-crop-ratios');
        if (ratios) {
            ratios.addEventListener('click', function (e) {
                var btn = e.target && e.target.closest ? e.target.closest('.mmb-chip') : null;
                if (!btn) return;
                applyRatio(btn.getAttribute('data-ratio'));
            });
        }

        // 日夜外观
        var seg = document.getElementById('mmb-theme-seg');        if (seg) {
            seg.addEventListener('click', function (e) {
                var btn = e.target && e.target.closest ? e.target.closest('button') : null;
                if (!btn) return;
                var night = btn.getAttribute('data-theme') === 'night';
                try { localStorage.setItem(THEME_KEY, night ? 'night' : 'day'); } catch (e2) { /* ignore */ }
                applyTheme();
                if (_homeNight && !night) {
                    toast('主屏是夜间模式，Menu 跟随为夜间');
                } else {
                    toast(night ? 'Menu 已切换为夜间' : 'Menu 已切换为日间');
                }
            });
        }
    }

    // 切屏时控制播放：只有停留在 Menu 页才播放视频 / 跑星系动画，避免后台白白耗电
    function onScreenChange(active) {
        syncNavTheme();
        if (window.MenuGalaxy) {
            if (isGalaxy()) {
                if (active) { window.MenuGalaxy.mountMain(); window.MenuGalaxy.restartIntro(); }
                else window.MenuGalaxy.unmountMain();
            } else {
                window.MenuGalaxy.unmountMain();
            }
        }
        var vid = document.getElementById('more-bg-video');
        if (!vid || !isVideo()) return;
        if (active) {
            layoutBg();
            var p = vid.play();
            if (p && p.catch) p.catch(function () { /* 自动播放受限时保持静帧 */ });
        } else {
            try { vid.pause(); } catch (e) { /* ignore */ }
        }
    }

    window.MieMenuBg = {
        apply: apply,
        applyCard: applyCard,
        applyTheme: applyTheme,
        sync: sync,
        onScreenChange: onScreenChange,
        hasBg: function () { return isVideo() || isGalaxy() || !!readBg(); },
        isVideo: isVideo,
        isGalaxy: isGalaxy,
        applyGalaxyPreset: applyGalaxyPreset,
        isNight: function () { return effNight(); },
        // 主屏日夜切换时由 ui.js 调用：夜间只在主屏为夜间时“压过”用户自己的 Menu 外观，
        // 主屏回到日间就把 Menu 还原成用户之前选的那套（不改动 THEME_KEY）。
        setHomeNight: function (v) {
            v = !!v;
            if (v === _homeNight) return;
            _homeNight = v;
            applyTheme();
        },
        // 供角色设置页复用：读取这里存下来的预设（视频 / 图片）
        listPresets: readPresets,
        getPreset: function (id) {
            var list = readPresets();
            for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
            return null;
        },
        getPresetUrl: function (id) {
            if (!window.FrameMediaStore) return Promise.reject(new Error('no store'));
            return FrameMediaStore.getUrl(PRESET_MEDIA + id);
        }
    };

    function watchSettingsScreen() {
        var scr = document.getElementById('chat-list-bg-screen');
        if (!scr || typeof MutationObserver === 'undefined') return;
        new MutationObserver(function () {
            if (scr.classList.contains('active')) { sync(); applyTheme(); applyCard(); }
        }).observe(scr, { attributes: true, attributeFilter: ['class'] });
    }

    window.addEventListener('resize', function () {
        layoutBg();
        layoutPreview();
        var ed = document.getElementById('mmb-editor');
        if (ed && ed.classList.contains('open')) layoutStage();
    });

    function init() {
        try { _homeNight = (typeof db !== 'undefined' && db && db.homeScreenMode) ? db.homeScreenMode !== 'day' : false; } catch (e) { _homeNight = false; }
        bind(); bindCard(); bindPresets(); renderPresets(); watchSettingsScreen(); applyTheme(); apply(); applyCard(); sync();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
