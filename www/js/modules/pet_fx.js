/* 摸 · 手感反馈层（js/modules/pet_fx.js）
   局部凹陷 / 鼓起、捏红、鞭痕、音效合成。纯前端，不依赖库。
   用法：
     PetFx.attach(stageEl);            // 传 .pet-stage
     PetFx.press(x, y, deep, kind);    // 按下（stage 本地坐标）
     PetFx.move(x, y, deep);           // 移动
     PetFx.release(deep);              // 抬手（会按力度补一下）
     PetFx.welt(pts, deep);            // 鞭痕，pts 为 stage 本地坐标点列
     PetFx.blush(x, y, r);             // 捏红
     PetFx.sound(kind, deep);          // 音效 + 震动
*/
(function (root) {
    'use strict';

    let stage = null, fx = null, cv = null, ctx = null;
    let dpr = 1, W = 0, H = 0;
    let dentEl = null, dentState = null, lensEl = null;
    let welts = [], traces = [], raf = null, holdPt = null, holdAt = 0;
    let ac = null, noiseBuf = null;

    /* ── 图层 ── */
    function attach(stageEl) {
        if (!stageEl) return;
        stage = stageEl;
        if (!fx || !fx.isConnected || fx.parentElement !== stage) {
            fx = document.createElement('div');
            fx.className = 'pet-fx';
            fx.id = 'pet-fx';
            cv = document.createElement('canvas');
            cv.className = 'pet-trail';
            cv.id = 'pet-trail';
            stage.appendChild(fx);
            stage.appendChild(cv);
            ctx = cv.getContext('2d');
        }
        resize();
        if (window.ResizeObserver) {
            if (stage.__fxRO) stage.__fxRO.disconnect();
            stage.__fxRO = new ResizeObserver(function () { resize(); });
            stage.__fxRO.observe(stage);
        }
    }

    function resize() {
        if (!cv || !stage) return;
        dpr = Math.min(window.devicePixelRatio || 1, 3);
        W = stage.clientWidth || 0;
        H = stage.clientHeight || 0;
        cv.width = Math.max(1, Math.round(W * dpr));
        cv.height = Math.max(1, Math.round(H * dpr));
        cv.style.width = W + 'px';
        cv.style.height = H + 'px';
        if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    /* ── 鼓起：把照片以按点为圆心放大一点，边缘用径向遮罩晕开，看起来就是照片被顶起来 ── */
    function press(x, y, deep, kind) {
        if (!fx) return;
        const up = (kind === 'lick' || kind === 'feather');
        if (!dentEl) {
            dentEl = document.createElement('div');
            dentEl.className = 'pet-dent';
            lensEl = document.createElement('div');
            lensEl.className = 'dent-copy';
            dentEl.appendChild(lensEl);
            fx.appendChild(dentEl);
        }
        dentEl.className = 'pet-dent' + (up ? ' is-up' : '');
        dentState = { x: x, y: y, deep: !!deep, up: up, r: deep ? 44 : 36, t0: Date.now() };
        placeDent(true);
    }

    function placeDent(first) {
        if (!dentEl || !dentState) return;
        const r = dentState.r;
        dentEl.style.width = r * 2 + 'px';
        dentEl.style.height = r * 2 + 'px';
        dentEl.style.transform = 'translate(' + dentState.x + 'px,' + dentState.y + 'px) translate(-50%,-50%) scale(' + (first ? 0.74 : 1) + ')';
        dentEl.style.opacity = dentState.deep ? '1' : '0.85';
        paintLens();
    }

    /* 把舞台上的照片按「以圆心为锚点缩放」重画一份到圆里 */
    function paintLens() {
        if (!lensEl || !dentState || !stage) return;
        const img = stage.querySelector('.pet-item img');
        if (!img || !img.src) { lensEl.style.backgroundImage = 'none'; return; }
        const ir = img.getBoundingClientRect();
        const sr = fx.getBoundingClientRect();
        const ix = ir.left - sr.left, iy = ir.top - sr.top, iw = ir.width, ih = ir.height;
        const st = dentState;
        const k = st.deep ? 1.14 : 1.10;
        const bx = st.x + (ix - st.x) * k;
        const by = st.y + (iy - st.y) * k;
        lensEl.style.backgroundImage = 'url("' + String(img.src).replace(/"/g, '%22') + '")';
        lensEl.style.backgroundSize = (iw * k) + 'px ' + (ih * k) + 'px';
        lensEl.style.backgroundPosition = (bx - (st.x - st.r)) + 'px ' + (by - (st.y - st.r)) + 'px';
    }

    function move(x, y, deep) {
        if (!dentState) return;
        dentState.x = x;
        dentState.y = y;
        dentState.deep = !!deep;
        dentState.r = deep ? 44 : 36;
        placeDent(false);
    }

    function release() {
        releaseHold();
        if (traces.length) kick();
        if (!dentEl) { dentState = null; return; }
        const el = dentEl;
        dentState = null;
        lensEl = null;
        el.style.transform += ' scale(0.82)';
        el.style.opacity = '0';
        setTimeout(function () { if (el.parentElement) el.parentElement.removeChild(el); }, 160);
        dentEl = null;
    }

    /* ── 捏红 ── */
    function blush(x, y, r) {
        if (!fx) return;
        const d = document.createElement('div');
        d.className = 'pet-blush';
        const size = (r || 62) * 2;
        d.style.width = size + 'px';
        d.style.height = size + 'px';
        d.style.setProperty('--bx', x + 'px');
        d.style.setProperty('--by', y + 'px');
        fx.appendChild(d);
        setTimeout(function () { if (d.parentElement) d.parentElement.removeChild(d); }, 2900);
    }

    /* ── 鞭痕 ── */
    function welt(pts, deep) {
        if (!cv || !Array.isArray(pts) || pts.length < 2) return;
        welts.push({ pts: pts.slice(), t0: performance.now(), life: 45000, deep: deep ? 1 : 0.72 });
        kick();
    }

    function strokePath(list) {
        ctx.beginPath();
        ctx.moveTo(list[0].x, list[0].y);
        for (let i = 1; i < list.length - 1; i++) {
            const mx = (list[i].x + list[i + 1].x) / 2;
            const my = (list[i].y + list[i + 1].y) / 2;
            ctx.quadraticCurveTo(list[i].x, list[i].y, mx, my);
        }
        const last = list[list.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
    }

    /* 把折线采样成密集点，方便逐段控制粗细（两端细、中间粗） */
    function densePts(list, step) {
        const out = [];
        for (let i = 0; i < list.length - 1; i++) {
            const a = list[i], b = list[i + 1];
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            const n = Math.max(1, Math.min(40, Math.round(d / step)));
            for (let k = 0; k < n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
        }
        out.push({ x: list[list.length - 1].x, y: list[list.length - 1].y });
        return out;
    }

    function taperStroke(dense, maxW, rgb, alpha) {
        if (dense.length < 2) return;
        const n = dense.length - 1;
        for (let i = 1; i <= n; i++) {
            const t = i / n;
            // 粗细起伏 + 沿向抖动，避免像一条直尺画的线
            const wob = 0.86 + 0.28 * Math.sin(i * 1.7) + 0.12 * Math.sin(i * 4.3);
            const w = maxW * (0.44 + 0.56 * Math.sin(Math.PI * Math.min(1, Math.max(0, t)))) * wob;
            const a2 = alpha * (0.78 + 0.30 * Math.sin(i * 2.3));
            const a = dense[i - 1], b = dense[i];
            const dx = b.x - a.x, dy = b.y - a.y;
            const len = Math.hypot(dx, dy) || 1;
            const off = 0.7 * Math.sin(i * 3.1);
            const ox = -dy / len * off, oy = dx / len * off;
            ctx.strokeStyle = 'rgba(' + rgb + ', ' + Math.max(0, a2).toFixed(3) + ')';
            ctx.beginPath();
            ctx.moveTo(a.x + ox, a.y + oy);
            ctx.lineTo(b.x + ox, b.y + oy);
            ctx.lineWidth = Math.max(0.7, w);
            ctx.stroke();
        }
    }

    /* 立刻画一帧：不让丢失的 rAF 把整条绘制链卡死 */
    function kick() {
        if (raf) { try { cancelAnimationFrame(raf); } catch (e) {} raf = null; }
        draw();
    }

    /* ── 指痕：照聊天页「触摸」功能的样子，摸过的地方留一层淡褐印子，跟着手指走、自己淡掉 ── */
    let lastX = -9999, lastY = -9999, lastT = 0, holdTimer = null;

    function traceWrap() {
        if (!fx) return null;
        let w = fx.querySelector('.pet-trace-wrap');
        if (!w) { w = document.createElement('div'); w.className = 'pet-trace-wrap'; fx.appendChild(w); }
        return w;
    }

    function stamp(x, y, r, a) {
        const w = traceWrap();
        if (!w) return;
        const d = document.createElement('div');
        d.className = 'pet-trace';
        d.style.width = d.style.height = r * 2 + 'px';
        d.style.left = x + 'px';
        d.style.top = y + 'px';
        d.style.setProperty('--ta', a);
        w.appendChild(d);
        if (w.querySelectorAll('.pet-trace').length > 40) {
            const o = w.querySelector('.pet-trace');
            if (o && o.parentElement) o.parentElement.removeChild(o);
        }
        setTimeout(function () { if (d.parentElement) d.parentElement.removeChild(d); }, 3600);
    }

    function trace(x, y, r, deep) {
        if (!fx) return;
        const now = performance.now();
        if (Math.hypot(x - lastX, y - lastY) < 13 && now - lastT < 60) return;
        lastX = x; lastY = y; lastT = now;
        stamp(x, y, r || 26, deep ? 0.95 : 0.78);
    }

    function releaseHold() { holdPt = null; if (holdTimer) { clearInterval(holdTimer); holdTimer = null; } }

    function draw() {
        raf = null;
        if (!ctx) return;
        ctx.clearRect(0, 0, W, H);
        const now = performance.now();
        welts = welts.filter(function (w) { return now - w.t0 < w.life; });
        welts.forEach(function (w) {
            const age = now - w.t0;
            const k = 1 - age / w.life;
            const a = Math.max(0, Math.pow(k, 0.85)) * 0.7 * w.deep;
            const dense = densePts(w.pts, 3);
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            // 淡红外晕：皮肤被抽过后的扩散红
            taperStroke(dense, 8.0, '212, 78, 104', a * 0.18);
            // 主红痕
            taperStroke(dense, 3.2, '194, 40, 62', a * 0.66);
            // 中心深芯
            taperStroke(dense, 1.4, '150, 22, 44', a * 0.30);
            // 两端：鞭梢抽破的小点
            ctx.fillStyle = 'rgba(176, 30, 56, ' + (a * 0.42).toFixed(3) + ')';
            [dense[0], dense[dense.length - 1]].forEach(function (pp) {
                ctx.beginPath();
                ctx.arc(pp.x, pp.y, 1.5, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();
        });
        traces.forEach(function (t) {
            const k = 1 - (now - t.t0) / t.life;
            if (k <= 0) return;
            const fade = Math.pow(k, 1.25) * t.a;
            const r = t.r * (0.92 + 0.22 * (1 - k));
            // 皮肤被压出来的暖褐印子
            let g = ctx.createRadialGradient(t.x, t.y, r * 0.06, t.x, t.y, r);
            g.addColorStop(0, 'rgba(122, 74, 60, ' + (0.20 * fade).toFixed(3) + ')');
            g.addColorStop(0.55, 'rgba(152, 98, 80, ' + (0.11 * fade).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(158, 104, 86, 0)');
            ctx.beginPath();
            ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
            ctx.fillStyle = g;
            ctx.fill();
            // 被按处边缘的一点反光，像皮肤绷起来
            g = ctx.createRadialGradient(t.x - r * 0.2, t.y - r * 0.26, 1, t.x - r * 0.2, t.y - r * 0.26, r * 0.62);
            g.addColorStop(0, 'rgba(255, 247, 242, ' + (0.14 * fade).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.beginPath();
            ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
            ctx.fillStyle = g;
            ctx.fill();
        });
        if (welts.length) raf = requestAnimationFrame(draw);
    }

    function clearTrail() {
        welts = [];
        traces = [];
        releaseHold();
        if (fx) Array.from(fx.querySelectorAll('.pet-trace-wrap')).forEach(function (w) { if (w.parentElement) w.parentElement.removeChild(w); });
        if (ctx) ctx.clearRect(0, 0, W, H);
    }

    /* ── 音效（WebAudio 现场合成，不用素材） ── */
    function audio() {
        try {
            if (!ac) {
                const AC = root.AudioContext || root.webkitAudioContext;
                if (!AC) return null;
                ac = new AC();
            }
            if (ac.state === 'suspended') ac.resume();
            return ac;
        } catch (e) { return null; }
    }

    function noise(a) {
        if (noiseBuf && noiseBuf.sampleRate === a.sampleRate) return noiseBuf;
        const len = Math.round(a.sampleRate * 1.2);
        const buf = a.createBuffer(1, len, a.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        noiseBuf = buf;
        return buf;
    }

    function env(g, t0, peak, atk, hold, dec) {
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + atk);
        g.gain.setValueAtTime(Math.max(0.0002, peak), t0 + atk + hold);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + atk + hold + dec);
    }

    function sound(kind, deep) {
        const a = audio();
        if (!a) return;
        const t0 = a.currentTime;
        const boost = deep ? 1 : 0.66;
        try {
            if (kind === 'whip') {
                /* 抽：宽带噪声 + 高频扫下 + 低频闷响 */
                const src = a.createBufferSource();
                src.buffer = noise(a);
                const bp = a.createBiquadFilter();
                bp.type = 'bandpass';
                bp.Q.value = 1.1;
                bp.frequency.setValueAtTime(3600, t0);
                bp.frequency.exponentialRampToValueAtTime(700, t0 + 0.16);
                const g = a.createGain();
                env(g, t0, 0.5 * boost, 0.004, 0.02, 0.18);
                src.connect(bp); bp.connect(g); g.connect(a.destination);
                src.start(t0); src.stop(t0 + 0.3);

                const o = a.createOscillator();
                const og = a.createGain();
                o.type = 'sine';
                o.frequency.setValueAtTime(150, t0);
                o.frequency.exponentialRampToValueAtTime(58, t0 + 0.14);
                env(og, t0, 0.34 * boost, 0.005, 0.02, 0.13);
                o.connect(og); og.connect(a.destination);
                o.start(t0); o.stop(t0 + 0.24);
            } else if (kind === 'feather') {
                const src = a.createBufferSource();
                src.buffer = noise(a);
                const lp = a.createBiquadFilter();
                lp.type = 'lowpass';
                lp.frequency.value = 1500;
                const g = a.createGain();
                env(g, t0, 0.1 * boost, 0.09, 0.16, 0.24);
                src.connect(lp); lp.connect(g); g.connect(a.destination);
                src.start(t0); src.stop(t0 + 0.6);
            } else if (kind === 'pinch') {
                const o = a.createOscillator();
                const g = a.createGain();
                o.type = 'triangle';
                o.frequency.setValueAtTime(320, t0);
                o.frequency.exponentialRampToValueAtTime(150, t0 + 0.12);
                env(g, t0, 0.22 * boost, 0.006, 0.02, 0.1);
                o.connect(g); g.connect(a.destination);
                o.start(t0); o.stop(t0 + 0.2);
            } else if (kind === 'lick') {
                const src = a.createBufferSource();
                src.buffer = noise(a);
                const bp = a.createBiquadFilter();
                bp.type = 'bandpass';
                bp.Q.value = 2.4;
                bp.frequency.setValueAtTime(520, t0);
                bp.frequency.linearRampToValueAtTime(880, t0 + 0.3);
                const g = a.createGain();
                env(g, t0, 0.16 * boost, 0.06, 0.14, 0.22);
                src.connect(bp); bp.connect(g); g.connect(a.destination);
                src.start(t0); src.stop(t0 + 0.5);
            } else {
                /* hand：很轻的一下摩擦 */
                const src = a.createBufferSource();
                src.buffer = noise(a);
                const lp = a.createBiquadFilter();
                lp.type = 'lowpass';
                lp.frequency.value = 820;
                const g = a.createGain();
                env(g, t0, 0.08 * boost, 0.02, 0.05, 0.14);
                src.connect(lp); lp.connect(g); g.connect(a.destination);
                src.start(t0); src.stop(t0 + 0.3);
            }
        } catch (e) { /* 静默失败 */ }
    }

    function buzz(kind, deep) {
        try {
            if (typeof root.triggerHapticFeedback === 'function') {
                if (kind === 'whip' || kind === 'pinch') root.triggerHapticFeedback(deep ? 'heavy' : 'medium');
                else root.triggerHapticFeedback(deep ? 'medium' : 'light');
                return;
            }
            if (navigator.vibrate) navigator.vibrate(kind === 'whip' ? (deep ? 22 : 14) : 8);
        } catch (e) {}
    }

    function hit(kind, deep) { sound(kind, deep); buzz(kind, deep); }

    root.PetFx = {
        attach: attach,
        press: press,
        move: move,
        release: release,
        trace: trace,
        blush: blush,
        welt: welt,
        clearTrail: clearTrail,
        sound: sound,
        hit: hit
    };
})(window);