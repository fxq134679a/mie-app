// --- Menu（更多页）整页背景 + 功能区块磨砂设置 ---
// 与 contacts_bg.js / chat_list_bg.js 同款入口（设置页 chat-list-bg-screen）
// 支持两类背景：
//   1) 图片：压缩后存 localStorage（mie_menu_bg_v1）
//   2) 视频：Blob 存 IndexedDB（FrameMediaStore，id = mie_menu_bg_video_v1），localStorage 只存类型标记
//      视频会整页 cover 铺满、静音循环播放；数据条 / 搜索框 / 功能卡仍做磨砂
(function () {
    'use strict';

    var IMG_KEY = 'mie_menu_bg_v1';
    var KIND_KEY = 'mie_menu_bg_kind';     // 'image' | 'video'
    var ROT_KEY = 'mie_menu_bg_rot';       // 0 / 90 / 180 / 270，只对视频生效
    var THEME_KEY = 'mie_menu_theme';      // 'day' | 'night'
    var VIDEO_ID = 'mie_menu_bg_video_v1';
    var VIDEO_MAX = 80 * 1024 * 1024;      // 80MB 上限，避免把 IndexedDB 撑爆

    function readBg() {
        try { return localStorage.getItem(IMG_KEY) || ''; } catch (e) { return ''; }
    }
    function readKind() {
        try { return localStorage.getItem(KIND_KEY) || (readBg() ? 'image' : ''); } catch (e) { return ''; }
    }
    function isVideo() { return readKind() === 'video'; }
    function cssUrl(url) {
        return 'url("' + String(url).replace(/["\\]/g, '') + '")';
    }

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

    // 把视频按旋转角度铺进 W×H 的盒子：只换方向，不做裁剪（靠 object-fit:cover 自适应）
    function fitBox(video, W, H, rot) {
        if (!video || !W || !H) return;
        var swapped = (rot === 90 || rot === 270);
        var w = swapped ? H : W;
        var h = swapped ? W : H;
        video.style.position = 'absolute';
        video.style.left = '50%';
        video.style.top = '50%';
        video.style.width = w + 'px';
        video.style.height = h + 'px';
        video.style.objectFit = 'cover';
        video.style.objectPosition = 'center center';
        video.style.transform = 'translate(-50%, -50%) rotate(' + rot + 'deg)';
    }

    function layoutBgVideo() {
        var screen = document.getElementById('more-screen');
        var vid = document.getElementById('more-bg-video');
        if (!screen || !vid) return;
        fitBox(vid, screen.clientWidth, screen.clientHeight, readRot());
    }

    function layoutPreviewVideo() {
        var box = document.getElementById('mmb-preview');
        var vid = document.getElementById('mmb-preview-video');
        if (!box || !vid) return;
        fitBox(vid, box.clientWidth, box.clientHeight, readRot());
    }

    // 应用：视频优先；没视频时回落到图片；都没有则纯白
    function apply() {
        var screen = document.getElementById('more-screen');
        if (!screen) return;
        var vid = document.getElementById('more-bg-video');

        applyTheme();

        if (isVideo() && window.FrameMediaStore) {
            screen.classList.add('more-has-bg', 'more-has-video');
            screen.style.backgroundImage = '';
            if (vid) {
                layoutBgVideo();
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
                    layoutBgVideo();
                    var p = vid.play();
                    if (p && p.catch) p.catch(function () { /* 系统限制自动播放时保持静帧 */ });
                }).catch(function () {
                    // 视频素材丢了：退回图片/纯白，避免整页空白
                    screen.classList.remove('more-has-video');
                    var fallback = readBg();
                    if (fallback) {
                        screen.style.backgroundImage = cssUrl(fallback);
                    } else {
                        screen.classList.remove('more-has-bg');
                    }
                });
            }
            return;
        }

        // 图片 / 纯白
        screen.classList.remove('more-has-video');
        if (vid) {
            try { vid.pause(); } catch (e) { /* ignore */ }
            vid.removeAttribute('src');
            vid.dataset.bgUrl = '';
            try { vid.load(); } catch (e) { /* ignore */ }
        }
        var url = readBg();
        if (url) {
            screen.style.backgroundImage = cssUrl(url);
            screen.classList.add('more-has-bg');
        } else {
            screen.style.backgroundImage = '';
            screen.classList.remove('more-has-bg');
        }
    }

    // 设置页里的迷你预览
    function sync() {
        var preview = document.getElementById('mmb-preview');
        var pvVid = document.getElementById('mmb-preview-video');
        if (!preview) return;

        if (isVideo() && window.FrameMediaStore) {
            preview.style.backgroundImage = '';
            preview.classList.add('mmb-has-bg', 'mmb-has-video');
            if (pvVid) {
                FrameMediaStore.getUrl(VIDEO_ID).then(function (u) {
                    pvVid.src = u;
                    pvVid.style.display = 'block';
                    layoutPreviewVideo();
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
        preview.style.backgroundImage = url ? cssUrl(url) : '';
        preview.classList.toggle('mmb-has-bg', !!url);
        toggleAdjustBtn(false);
    }

    function toggleAdjustBtn(show) {
        var btn = document.getElementById('mmb-rotate-btn');
        if (btn) btn.style.display = show ? 'block' : 'none';
    }

    function toast(msg) {
        if (typeof showToast === 'function') showToast(msg);
    }

    function isVideoFile(file) {
        if (!file) return false;
        if ((file.type || '').indexOf('video/') === 0) return true;
        return /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(file.name || '');
    }

    async function saveVideo(file, rot) {
        if (!window.FrameMediaStore) { toast('当前环境不支持视频背景'); return; }
        if (file.size > VIDEO_MAX) { toast('视频超过 80MB，请换小一点的'); return; }
        try {
            // 先删旧素材（同时清掉 Blob URL 缓存），再写入新视频
            try { await FrameMediaStore.remove(VIDEO_ID); } catch (e) { /* ignore */ }
            await FrameMediaStore.put(VIDEO_ID, file);
            try { localStorage.removeItem(IMG_KEY); } catch (e) { /* ignore */ }
            localStorage.setItem(KIND_KEY, 'video');
            writeRot(rot || 0);
            apply();
            sync();
            toast(rot ? 'Menu 背景视频已更换（已旋转 ' + rot + '°）' : 'Menu 背景视频已更换');
        } catch (err) {
            console.warn('[menu_bg] 视频保存失败', err);
            toast('视频保存失败，可能是存储空间不足');
        }
    }

    async function saveImage(file) {
        var url = (typeof compressImage === 'function')
            ? await compressImage(file, { quality: 0.8, maxWidth: 1200, maxHeight: 2000 })
            : await new Promise(function (resolve, reject) {
                var r = new FileReader();
                r.onload = function () { resolve(r.result); };
                r.onerror = reject;
                r.readAsDataURL(file);
            });
        localStorage.setItem(IMG_KEY, url);
        localStorage.setItem(KIND_KEY, 'image');
        writeRot(0);
        if (window.FrameMediaStore) {
            try { await FrameMediaStore.remove(VIDEO_ID); } catch (e) { /* ignore */ }
        }
        apply();
        sync();
        toast('Menu 页背景已更换');
    }

    // ---------- 日夜外观：Menu 页 + 停留时的底栏 ----------
    function readTheme() {
        try { return localStorage.getItem(THEME_KEY) === 'night' ? 'night' : 'day'; } catch (e) { return 'day'; }
    }

    function isMenuActive() {
        var s = document.getElementById('more-screen');
        return !!(s && s.classList.contains('active'));
    }

    // 底栏只在 Menu 页时跟随夜间，其它页面（Chats / Friends / 朋友圈）保持白色
    function syncNavTheme() {
        var nav = document.getElementById('global-bottom-nav');
        if (!nav) return;
        nav.classList.toggle('mv-night', readTheme() === 'night' && isMenuActive());
    }

    function applyTheme() {
        var night = readTheme() === 'night';
        var screen = document.getElementById('more-screen');
        if (screen) screen.classList.toggle('more-night', night);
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

    /* ---------- 视频方向 + 裁剪编辑弹窗（上传后先确认画面） ---------- */
    var editState = {
        file: null, url: '', rot: 0, vw: 0, vh: 0,
        crop: { x: 0, y: 0, w: 1, h: 1 },   // 相对“旋转后画面”的比例
        box: { w: 0, h: 0 }
    };
    var FULL_CROP = { x: 0, y: 0, w: 1, h: 1 };

    function resetCropState() {
        editState.crop = { x: 0, y: 0, w: 1, h: 1 };
    }

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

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

    function pickRecMime() {
        if (typeof MediaRecorder === 'undefined') return '';
        var list = [
            'video/mp4;codecs=avc1.42E01E',
            'video/mp4',
            'video/webm;codecs=vp9',
            'video/webm;codecs=vp8',
            'video/webm'
        ];
        for (var i = 0; i < list.length; i++) {
            try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) { /* ignore */ }
        }
        return '';
    }

    // 把视频真正转成「旋转 + 裁剪」后的新视频（canvas + MediaRecorder）
    // 某些内核里 MediaRecorder 偶发「空数据」，这里按不同编码格式重试一次
    function encodeVideo(file, rot, crop, onProgress) {
        var list = [];
        var preferred = pickRecMime();
        if (preferred) list.push(preferred);
        var others = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
        for (var i = 0; i < others.length; i++) {
            if (list.indexOf(others[i]) < 0) list.push(others[i]);
        }
        var idx = 0;
        function next() {
            if (idx >= list.length) return Promise.reject(new Error('MediaRecorder 不可用'));
            var mime = list[idx++];
            return encodeOnce(file, rot, crop, mime, onProgress).catch(function (err) {
                console.warn('[menu_bg] 编码尝试失败', mime, err && err.message);
                if (idx < list.length) return next();
                throw err;
            });
        }
        return next();
    }

    function encodeOnce(file, rot, crop, mime, onProgress) {
        return new Promise(function (resolve, reject) {
            if (!mime || typeof document.createElement('canvas').captureStream !== 'function') {
                reject(new Error('MediaRecorder 不可用'));
                return;
            }
            var url = URL.createObjectURL(file);
            var v = document.createElement('video');
            var raf = 0;
            var rec = null;
            var settled = false;

            function cleanup() {
                cancelAnimationFrame(raf);
                v.onended = null;
                v.onplaying = null;
                v.onloadedmetadata = null;
                v.onerror = null;
                try { v.pause(); } catch (e) { /* ignore */ }
                try { v.removeAttribute('src'); v.load(); } catch (e) { /* ignore */ }
                try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
            }
            function fail(err) {
                if (settled) return;
                settled = true;
                cleanup();
                reject(err || new Error('encode failed'));
            }

            v.muted = true;
            v.playsInline = true;
            v.preload = 'auto';
            v.src = url;
            v.onerror = function () { fail(new Error('视频无法解码')); };

            v.onloadedmetadata = function () {
                var W = v.videoWidth, H = v.videoHeight;
                if (!W || !H) { fail(new Error('视频尺寸异常')); return; }
                var swapped = (rot === 90 || rot === 270);
                var OW = swapped ? H : W;      // 旋转后的完整画面尺寸
                var OH = swapped ? W : H;
                var c = crop || FULL_CROP;
                var cwpx = Math.max(2, c.w * OW);
                var chpx = Math.max(2, c.h * OH);
                var kOut = Math.min(1, 1280 / Math.max(cwpx, chpx));
                var cw = Math.max(2, Math.round(cwpx * kOut / 2) * 2);
                var ch = Math.max(2, Math.round(chpx * kOut / 2) * 2);
                var rad = rot * Math.PI / 180;
                // 先把整帧按方向画到中间画布，再从中间画布按裁剪框取出，避免坐标换算出错
                var kFull = Math.min(1, 1600 / Math.max(OW, OH));
                var off = document.createElement('canvas');
                off.width = Math.max(2, Math.round(OW * kFull));
                off.height = Math.max(2, Math.round(OH * kFull));
                var offG = off.getContext('2d');

                var canvas = document.createElement('canvas');
                canvas.width = cw;
                canvas.height = ch;
                var g = canvas.getContext('2d');
                var stream = canvas.captureStream(30);
                var chunks = [];

                rec = new MediaRecorder(stream, {
                    mimeType: mime,
                    videoBitsPerSecond: 4500000
                });
                rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
                rec.onstop = function () {
                    var type = mime.split(';')[0];
                    var blob = new Blob(chunks, { type: type });
                    if (settled) return;
                    settled = true;
                    cleanup();
                    if (!blob.size) { reject(new Error('生成视频为空')); return; }
                    resolve(blob);
                };

                function draw() {
                    try {
                        // 1) 旋转后的整帧
                        offG.setTransform(1, 0, 0, 1, 0, 0);
                        offG.clearRect(0, 0, off.width, off.height);
                        offG.save();
                        offG.translate(off.width / 2, off.height / 2);
                        offG.rotate(rad);
                        offG.drawImage(v, -W * kFull / 2, -H * kFull / 2, W * kFull, H * kFull);
                        offG.restore();
                        // 2) 按裁剪框取出并放大到输出画布
                        g.setTransform(1, 0, 0, 1, 0, 0);
                        g.clearRect(0, 0, cw, ch);
                        g.drawImage(
                            off,
                            c.x * OW * kFull, c.y * OH * kFull,
                            Math.max(2, c.w * OW * kFull), Math.max(2, c.h * OH * kFull),
                            0, 0, cw, ch
                        );
                    } catch (err) {
                        console.error('[menu_bg] draw 失败', err);
                    }
                }
                var lastDraw = 0;
                function frame() {
                    frames++;
                    var now = performance.now();
                    if (now - lastDraw >= 28) {       // 约 30fps，降低编码器压力
                        lastDraw = now;
                        draw();
                    }
                    var dur = v.duration;
                    if (onProgress && isFinite(dur) && dur > 0) {
                        onProgress(Math.min(0.99, v.currentTime / dur));
                    }
                    if (!v.ended) raf = requestAnimationFrame(frame);
                }
                var frames = 0;

                var started = false;
                function begin() {
                    if (started || settled) return;
                    started = true;
                    try { draw(); } catch (e) { /* ignore */ }
                    rec.start(250);           // 先开录，再播放，避免开头一段丢帧
                    
                    raf = requestAnimationFrame(frame);
                    var p = v.play();
                    if (p && p.catch) p.catch(function (err) { fail(err); });
                }
                v.onloadeddata = begin;
                // 个别内核给不出 loadeddata，兜底一次
                setTimeout(begin, 400);

                v.onended = function () {
                    if (!started) begin();
                    cancelAnimationFrame(raf);
                    try { draw(); } catch (e) { /* ignore */ }
                    setTimeout(function () {
                        try { rec.requestData(); } catch (e) { /* ignore */ }
                        setTimeout(function () {
                            try { rec.stop(); } catch (e) { fail(e); }
                        }, 260);
                    }, 200);
                };
            };
        });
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
                var portrait = editState.vh >= editState.vw;
                tag.textContent = '原片 ' + editState.vw + '×' + editState.vh + ' · ' + (portrait ? '竖屏' : '横屏');
            } else {
                tag.textContent = '';
            }
        }
    }

    // 舞台：按「旋转后的完整画面」等比放进舞台，video 用 fill 不裁边，裁剪框才能和画面对齐
    function layoutStage() {
        var stage = document.getElementById('mmb-stage');
        var vid = document.getElementById('mmb-stage-video');
        if (!stage || !vid) return;
        var W = stage.clientWidth, H = stage.clientHeight;
        if (!W || !H || !editState.vw || !editState.vh) return;

        var os = orientedSize();
        var k = Math.min(W / os.w, H / os.h);
        var dw = Math.round(os.w * k);
        var dh = Math.round(os.h * k);
        var swapped = (editState.rot === 90 || editState.rot === 270);

        vid.style.width = (swapped ? dh : dw) + 'px';
        vid.style.height = (swapped ? dw : dh) + 'px';
        vid.style.objectFit = 'fill';
        vid.style.objectPosition = 'center center';
        vid.style.transform = 'translate(-50%, -50%) rotate(' + editState.rot + 'deg)';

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
                size.textContent = (isFullCrop() ? '全画面 · ' : '裁剪 · ') + px;
            } else {
                size.textContent = '';
            }
        }
        var chips = document.querySelectorAll('#mmb-crop-ratios .mmb-chip');
        if (!chips.length) return;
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
            ar = sw / sh;                  // 屏幕比例（竖屏），铺满时不会被 cover 再裁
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

    function openEditor(file, rot) {
        var ed = document.getElementById('mmb-editor');
        var vid = document.getElementById('mmb-stage-video');
        if (!ed || !vid || !file) return;
        if (editState.url) { try { URL.revokeObjectURL(editState.url); } catch (e) { /* ignore */ } }
        editState.file = file;
        editState.rot = ((parseInt(rot, 10) || 0) % 360 + 360) % 360;
        editState.url = URL.createObjectURL(file);
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        vid.setAttribute('playsinline', '');
        vid.setAttribute('webkit-playsinline', '');
        editState.vw = 0;
        editState.vh = 0;
        vid.onloadedmetadata = function () {
            editState.vw = vid.videoWidth;
            editState.vh = vid.videoHeight;
            updateEditorHint();
            layoutStage();
        };
        vid.src = editState.url;
        resetCropState();
        ed.classList.add('open');
        ed.setAttribute('aria-hidden', 'false');
        updateEditorHint();
        requestAnimationFrame(function () {
            layoutStage();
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
        if (editState.url) {
            try { URL.revokeObjectURL(editState.url); } catch (e) { /* ignore */ }
            editState.url = '';
        }
    }

    function rotateBy(delta) {
        editState.rot = ((editState.rot + delta) % 360 + 360) % 360;
        resetCropState();
        layoutStage();
    }

    async function confirmEditor() {
        var file = editState.file;
        var rot = editState.rot;
        if (!file) { closeEditor(); return; }

        if (!rot && isFullCrop()) {
            closeEditor();
            editState.file = null;
            await saveVideo(file, 0);
            return;
        }

        setBusy(true, '正在生成视频 0%');
        try {
            var out = await encodeVideo(file, rot, editState.crop, function (p) {
                setBusy(true, '正在生成视频 ' + Math.round(p * 100) + '%');
            });
            setBusy(false);
            closeEditor();
            editState.file = null;
            await saveVideo(out, 0);
            toast('视频已按新的方向和裁剪保存');
        } catch (err) {
            console.warn('[menu_bg] 视频编码失败，退回方向记录', err);
            setBusy(false);
            closeEditor();
            editState.file = null;
            await saveVideo(file, rot);
            toast('本机不支持重新生成视频，已按旋转方向显示，裁剪未生效');
        }
    }

    async function editExistingVideo() {
        if (!window.FrameMediaStore) { toast('当前环境不支持视频背景'); return; }
        try {
            var blob = await FrameMediaStore.getBlob(VIDEO_ID);
            if (!blob) { toast('没有可调整的视频'); return; }
            openEditor(blob, readRot());
        } catch (e) {
            console.warn('[menu_bg] 读取视频失败', e);
            toast('读取视频失败');
        }
    }

    function bind() {
        var uploadBtn = document.getElementById('mmb-upload-btn');
        var fileInput = document.getElementById('mmb-file-input');
        var resetBtn = document.getElementById('mmb-reset-btn');

        if (uploadBtn && fileInput) {
            uploadBtn.addEventListener('click', function () { fileInput.click(); });
            fileInput.addEventListener('change', async function (e) {
                var file = e.target.files && e.target.files[0];
                if (!file) return;
                try {
                    if (isVideoFile(file)) {
                        // 视频先进方向编辑弹窗，确认旋转角度后再落盘
                        openEditor(file, 0);
                    } else {
                        await saveImage(file);
                    }
                } catch (err) {
                    console.warn('[menu_bg] 保存失败', err);
                    toast('保存失败，请换一张图片或更小的视频');
                }
                e.target.value = '';
            });
        }

        if (resetBtn) {
            resetBtn.addEventListener('click', function () {
                try {
                    localStorage.removeItem(IMG_KEY);
                    localStorage.removeItem(KIND_KEY);
                    localStorage.removeItem(ROT_KEY);
                } catch (e) { /* ignore */ }
                if (window.FrameMediaStore) {
                    try { FrameMediaStore.remove(VIDEO_ID); } catch (e) { /* ignore */ }
                }
                apply();
                sync();
                toast('已恢复纯白背景');
            });
        }

        // 视频方向：重新调整已经上传的那段视频
        var rotateBtn = document.getElementById('mmb-rotate-btn');
        if (rotateBtn) rotateBtn.addEventListener('click', editExistingVideo);

        // 视频方向编辑弹窗
        var editor = document.getElementById('mmb-editor');
        var cancelBtn = document.getElementById('mmb-editor-cancel');
        var doneBtn = document.getElementById('mmb-editor-done');
        var leftBtn = document.getElementById('mmb-rot-left');
        var rightBtn = document.getElementById('mmb-rot-right');
        var resetRotBtn = document.getElementById('mmb-rot-reset');

        if (cancelBtn) cancelBtn.addEventListener('click', closeEditor);
        if (doneBtn) doneBtn.addEventListener('click', confirmEditor);
        if (leftBtn) leftBtn.addEventListener('click', function () { rotateBy(-90); });
        if (rightBtn) rightBtn.addEventListener('click', function () { rotateBy(90); });
        if (resetRotBtn) resetRotBtn.addEventListener('click', function () {
            editState.rot = 0;
            resetCropState();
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
        if (editor) {
            editor.addEventListener('click', function (e) {
                if (e.target === editor) closeEditor();
            });
        }

        // 日夜外观
        var seg = document.getElementById('mmb-theme-seg');
        if (seg) {
            seg.addEventListener('click', function (e) {
                var btn = e.target && e.target.closest ? e.target.closest('button') : null;
                if (!btn) return;
                var night = btn.getAttribute('data-theme') === 'night';
                try { localStorage.setItem(THEME_KEY, night ? 'night' : 'day'); } catch (e2) { /* ignore */ }
                applyTheme();
                toast(night ? 'Menu 已切换为夜间' : 'Menu 已切换为日间');
            });
        }
    }

    // 切屏时控制播放：只有停留在 Menu 页才播放视频，避免后台白白解码耗电
    function onScreenChange(active) {
        syncNavTheme();
        var vid = document.getElementById('more-bg-video');
        if (!vid || !isVideo()) return;
        if (active) {
            layoutBgVideo();
            var p = vid.play();
            if (p && p.catch) p.catch(function () { /* 自动播放受限时保持静帧 */ });
        } else {
            try { vid.pause(); } catch (e) { /* ignore */ }
        }
    }

    window.MieMenuBg = {
        apply: apply,
        sync: sync,
        onScreenChange: onScreenChange,
        hasBg: function () { return isVideo() || !!readBg(); },
        isVideo: isVideo,
        isNight: function () { return readTheme() === 'night'; }
    };

    function watchSettingsScreen() {
        var scr = document.getElementById('chat-list-bg-screen');
        if (!scr || typeof MutationObserver === 'undefined') return;
        new MutationObserver(function () {
            if (scr.classList.contains('active')) { sync(); applyTheme(); }
        }).observe(scr, { attributes: true, attributeFilter: ['class'] });
    }

    window.addEventListener('resize', function () {
        layoutBgVideo();
        layoutPreviewVideo();
        var ed = document.getElementById('mmb-editor');
        if (ed && ed.classList.contains('open')) layoutStage();
    });

    function init() { bind(); watchSettingsScreen(); applyTheme(); apply(); sync(); }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();





