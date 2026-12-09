/* 双耳语音渲染模块（浏览器端）
 * 照 Saekisui/binaural-voice 的做法移植：KU100 近场 HRIR 逐帧重叠相加卷积。
 * 把单声道人声渲染成双耳立体声，让声音贴在耳边说话、绕着头走。
 *
 * 数据：hrir/ku100_nearfield_circ360.npz 转成的裸 float32（1.8MB）。
 * 原始测量 J. M. Arend / A. Neidhardt / C. Pörschmann, Zenodo 2020, CC BY 4.0。
 * 代码思路来自 binaural-voice（AGPL-3.0），此处为同一套工序的浏览器实现。
 *
 * 两条不能省的规矩（照原仓库）：
 *   1. 走位只在「出声时间」里推进——换气停顿时停在原地，否则听着像瞬移；
 *   2. 各距离的 HRIR 都各自归一化过，要乘回官方增益表，远近的音量差才自然。
 * HRIR 是 48kHz 采的，所以整条链统一在 48k 上做。
 */
(function () {
    'use strict';

    // 位置：方位角（0=前 90=左 180=后 270=右）+ 默认距离（米）
    const PLACES = {
        '左耳': [90, 0.25],
        '右耳': [270, 0.25],
        '脑后': [180, 0.31],
        '面前': [0, 0.42]
    };
    const NEAR = 0.25;      // 贴近距离
    const FAR = 0.5;        // 退开距离
    const HALF_TURN = 4.5;  // 绕半圈用的出声时间（秒）
    const DIST_MOVE = 1.5;  // 只改远近时用的秒数
    const DRIFT_DEG = 5;    // 停住时微幅摆动的角度
    const DRIFT_M = 0.015;  // 微幅摆动的距离

    const SR = 48000;
    const TAPS = 128;
    const AZ_N = 360;
    const DIST_N = 5;
    // 官方增益表：25cm=1.0, 50cm=0.33, 75cm=0.25, 100cm=0.16, 150cm=0.095
    const GAINS = [1.00, 0.33, 0.25, 0.16, 0.095];

    /* 数据路径按脚本自身位置算，不跟着页面走：
       页面在子目录、或者应用挂在 /mie/ 这种子路径下都取得到 */
    const _self = (document.currentScript && document.currentScript.src) || '';
    const _base = _self ? new URL('../../', _self).href : (document.baseURI || '/');

    const BIN_URL = new URL('assets/hrir/ku100_circ360_48k.bin', _base).href;
    const META_URL = new URL('assets/hrir/ku100_circ360_48k.json', _base).href;

    let _ir = null;        // Float32Array，布局 [dist][az][ear][tap]
    let _dists = null;
    let _loadP = null;

    const _kL = new Float32Array(TAPS);
    const _kR = new Float32Array(TAPS);
    const _w = { d0: 0, d1: 0, wd: 0, a0: 0, a1: 0, wa: 0, g: 1 };

    /* ---------- 数据加载 ---------- */

    function kernelOffset(d, a, ear) {
        return ((d * AZ_N + a) * 2 + ear) * TAPS;
    }

    async function ensure() {
        if (_ir) return;
        if (_loadP) return _loadP;
        _loadP = (async () => {
            const [metaResp, binResp] = await Promise.all([
                fetch(META_URL, { cache: 'force-cache' }),
                fetch(BIN_URL, { cache: 'force-cache' })
            ]);
            if (!metaResp.ok || !binResp.ok) throw new Error('HRIR 数据加载失败（HTTP ' + metaResp.status + '/' + binResp.status + '）');
            const meta = await metaResp.json();
            const buf = await binResp.arrayBuffer();
            const need = DIST_N * AZ_N * 2 * TAPS * 4;
            if (buf.byteLength < need) throw new Error('HRIR 数据不完整：' + buf.byteLength + ' < ' + need);
            _dists = meta.dists || [0.25, 0.5, 0.75, 1.0, 1.5];
            _ir = new Float32Array(buf, 0, DIST_N * AZ_N * 2 * TAPS);
        })().catch((err) => { _loadP = null; throw err; });
        return _loadP;
    }

    /* ---------- 核插值（方位双线性、距离两档线性 + 增益） ---------- */

    function prepare(az, dist) {
        const ds = _dists;
        const d = Math.min(Math.max(dist, ds[0]), ds[DIST_N - 1]);
        if (d <= ds[0]) { _w.d0 = 0; _w.d1 = 1; _w.wd = 0; }
        else if (d >= ds[DIST_N - 1]) { _w.d0 = DIST_N - 2; _w.d1 = DIST_N - 1; _w.wd = 1; }
        else {
            let k = 0;
            while (k < DIST_N - 2 && ds[k + 1] <= d) k++;
            _w.d0 = k; _w.d1 = k + 1;
            _w.wd = (d - ds[k]) / (ds[k + 1] - ds[k]);
        }
        _w.g = GAINS[_w.d0] * (1 - _w.wd) + GAINS[_w.d1] * _w.wd;

        const a = ((az % 360) + 360) % 360;
        const fl = Math.floor(a);
        _w.a0 = fl % AZ_N;
        _w.a1 = (_w.a0 + 1) % AZ_N;
        _w.wa = a - fl;
    }

    function interpKernel(ear, out) {
        const w = _w;
        const o00 = kernelOffset(w.d0, w.a0, ear);
        const o01 = kernelOffset(w.d0, w.a1, ear);
        const o10 = kernelOffset(w.d1, w.a0, ear);
        const o11 = kernelOffset(w.d1, w.a1, ear);
        const wh00 = (1 - w.wd) * (1 - w.wa);
        const wh01 = (1 - w.wd) * w.wa;
        const wh10 = w.wd * (1 - w.wa);
        const wh11 = w.wd * w.wa;
        const g = w.g;
        for (let t = 0; t < TAPS; t++) {
            out[t] = g * (wh00 * _ir[o00 + t] + wh01 * _ir[o01 + t] + wh10 * _ir[o10 + t] + wh11 * _ir[o11 + t]);
        }
        return out;
    }

    /* ---------- 出声时间：走位只在有声音的时候推进 ---------- */

    /* 10ms 一格，低于峰值 5% 算静；字间 <0.4s 的小缝算在出声；平滑 0.2s 让走停有缓冲。
       回来一张 tau 表：t（墙钟秒）→ 出声秒 */
    function buildSpeechMap(samples) {
        const hop = SR / 100;
        const n = Math.max(0, Math.floor((samples.length - hop) / hop));
        if (n < 2) return null;
        const rms = new Float32Array(n);
        let maxR = 0;
        for (let i = 0; i < n; i++) {
            let acc = 0;
            const base = i * hop;
            for (let j = 0; j < hop; j++) { const v = samples[base + j]; acc += v * v; }
            const r = Math.sqrt(acc / hop);
            rms[i] = r;
            if (r > maxR) maxR = r;
        }
        const voiced = new Uint8Array(n);
        const threshold = maxR * 0.05;
        for (let i = 0; i < n; i++) voiced[i] = rms[i] > threshold ? 1 : 0;
        // 字间小缝补上
        let i = 0;
        while (i < n) {
            let j = i;
            while (j < n && !voiced[j]) j++;
            if (i > 0 && j < n && (j - i) < 40) voiced.fill(1, i, j);
            i = Math.max(j, i + 1);
        }
        // 20 格（0.2s）平滑
        const speed = new Float32Array(n);
        const half = 10;
        for (let k = 0; k < n; k++) {
            let acc = 0, cnt = 0;
            for (let m = k - half; m <= k + half; m++) {
                if (m >= 0 && m < n) { acc += voiced[m]; cnt++; }
            }
            speed[k] = acc / cnt;
        }
        const tau = new Float32Array(n + 1);
        for (let k = 0; k < n; k++) tau[k + 1] = tau[k] + speed[k] * 0.01;
        return { tau, total: tau[n] };
    }

    function speechTime(map, t) {
        if (!map) return t;
        const pos = t / 0.01;
        if (pos <= 0) return 0;
        const k = Math.floor(pos);
        if (k >= map.tau.length - 1) return map.total;
        const f = pos - k;
        return map.tau[k] + (map.tau[k + 1] - map.tau[k]) * f;
    }

    /* ---------- 位置路径 ---------- */

    function normAz(a) { return ((a % 360) + 360) % 360; }
    function angDist(a, b) { return Math.abs(((a - b + 540) % 360) - 180); }

    function azPath(a0, a1) {
        a0 = normAz(a0);
        const short = ((a1 - a0 + 540) % 360) - 180;
        if (Math.abs(short) <= 150) return short;
        // 大角度换向：两条路里挑中点更靠近「脑后」的那条，耳到耳从脑后绕，不穿脸前
        const alt = short > 0 ? short - 360 : short + 360;
        const midShort = normAz(a0 + short / 2);
        const midAlt = normAz(a0 + alt / 2);
        return angDist(midShort, 180) <= angDist(midAlt, 180) ? short : alt;
    }

    function randomCues(T) {
        const ear = Math.random() < 0.5 ? '左耳' : '右耳';
        const other = ear === '左耳' ? '右耳' : '左耳';
        const kind = ['贴耳', '绕过去', '从脑后来', '从面前靠过来'][Math.floor(Math.random() * 4)];
        if (kind === '贴耳') return [[0, ear]];
        if (kind === '绕过去') {
            return T > 6 ? [[0, ear], [0.2 * T, '脑后'], [0.6 * T, other]] : [[0, ear], [0.3 * T, other]];
        }
        return [[0, kind === '从脑后来' ? '脑后' : '面前'], [0.35 * T, ear]];
    }

    // 解析位置标签：返回 { tts: 去掉标签的稿子, marks: [{tag, at}] }，at 是去掉标签后的字序号
    // 半角 [左耳] 和全角（左耳）都认——聊天里的语音是「[角色名 的语音：内容]」包着的，
    // 内容里再写半角方括号会把外层解析截断，所以提示词让写全角，这里两种都收。
    function parseTags(text) {
        const TAG = /\[(左耳|右耳|脑后|面前|贴近|退开)\]|（(左耳|右耳|脑后|面前|贴近|退开)）/g;
        const marks = [];
        let tts = '', last = 0;
        for (const m of String(text || '').matchAll(TAG)) {
            tts += String(text).slice(last, m.index);
            marks.push({ tag: m[1] || m[2], at: tts.length });
            last = m.index + m[0].length;
        }
        tts += String(text || '').slice(last);
        return { tts, marks };
    }

    /* ---------- 渲染 ---------- */

    function resampleTo48k(samples, sr) {
        if (!sr || Math.abs(sr - SR) < 1) return samples;
        const ratio = SR / sr;
        const n = Math.round(samples.length * ratio);
        const out = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const pos = i / ratio;
            const i0 = Math.floor(pos);
            const frac = pos - i0;
            const a = samples[i0] || 0;
            const b = samples[i0 + 1] || 0;
            out[i] = a + (b - a) * frac;
        }
        return out;
    }

    /* 主渲染：samples 单声道 48k，cues [{t, tag}] 秒（墙钟）。返回 {left, right} */
    function renderChannels(samples, cues) {
        const n = samples.length;
        if (!n) return { left: new Float32Array(0), right: new Float32Array(0) };
        const map = buildSpeechMap(samples);
        const duration = n / SR;
        const T = map ? map.total : duration;

        let list = (cues || []).filter(c => c && (PLACES[c.tag] || c.tag === '贴近' || c.tag === '退开'))
            .map(c => ({ tag: c.tag, t: speechTime(map, Math.min(c.t, duration)) }));
        if (!list.length) list = randomCues(T).map(([t, tag]) => ({ t, tag }));
        list.sort((a, b) => a.t - b.t);

        let startAz, startDist;
        if (PLACES[list[0].tag] && list[0].t < 0.3) {
            [startAz, startDist] = PLACES[list[0].tag];
            list = list.slice(1);
        } else {
            [startAz, startDist] = PLACES[Math.random() < 0.5 ? '左耳' : '右耳'];
        }

        const azSegs = [], dSegs = [];
        function trackAt(segs, s, init) {
            let active = null;
            for (const g of segs) if (g[0] <= s) active = g;
            if (!active) return init;
            const s0 = active[0], s1 = active[1], v0 = active[2], dv = active[3];
            return v0 + dv * (1 - Math.cos(Math.PI * Math.min(1, (s - s0) / (s1 - s0)))) / 2;
        }
        function posAt(s) {
            return [trackAt(azSegs, s, startAz), trackAt(dSegs, s, startDist)];
        }

        for (const cue of list) {
            const [az, d] = posAt(cue.t);
            let targetAz, targetDist, da, nominal;
            if (PLACES[cue.tag]) {
                [targetAz, targetDist] = PLACES[cue.tag];
                da = azPath(az, targetAz);
                nominal = Math.abs(da) / 180 * HALF_TURN;
            } else {
                targetDist = cue.tag === '贴近' ? NEAR : FAR;
                da = 0;
                nominal = DIST_MOVE;
            }
            // 短语音里尽量走完，但最多快四成
            const dur = Math.max(Math.min(nominal, 0.9 * Math.max(0, T - cue.t)), 0.6 * nominal);
            if (Math.abs(da) > 1) azSegs.push([cue.t, cue.t + dur, az, da]);
            if (Math.abs(targetDist - d) > 0.01) dSegs.push([cue.t, cue.t + dur, d, targetDist - d]);
        }

        const phase = Math.random() * Math.PI * 2;
        const N = 1024, HOP = 512;
        const outL = new Float32Array(n + 2 * N + TAPS);
        const outR = new Float32Array(n + 2 * N + TAPS);
        const win = new Float32Array(N);
        for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));

        // 从 -HOP 起，前后补零：开头那半帧才不会缺一块，重叠相加正好还原电平
        for (let s = -HOP; s < n; s += HOP) {
            const t = (s + N / 2) / SR;
            const [az, d] = posAt(speechTime(map, t));
            const azD = az + DRIFT_DEG * Math.sin(2 * Math.PI * t / 4.3 + phase) + 2 * Math.sin(2 * Math.PI * t / 1.9 + 2 * phase);
            const dD = d + DRIFT_M * Math.sin(2 * Math.PI * t / 3.7 + 3 * phase);
            prepare(azD, dD);
            interpKernel(0, _kL);
            interpKernel(1, _kR);

            const base = s + HOP;
            for (let i = 0; i < N; i++) {
                const idx = s + i;
                const x = (idx >= 0 && idx < n) ? samples[idx] * win[i] : 0;
                if (x === 0) continue;
                const dst = base + i;
                for (let k = 0; k < TAPS; k++) {
                    outL[dst + k] += x * _kL[k];
                    outR[dst + k] += x * _kR[k];
                }
            }
        }

        const left = new Float32Array(n);
        const right = new Float32Array(n);
        left.set(outL.subarray(HOP, HOP + n));
        right.set(outR.subarray(HOP, HOP + n));

        // 响度跟原声对齐（两耳合起来对齐到单声道原信号），音量差靠增益表维持；
        // 再把峰值压在 -1 dBFS 以下
        let sumIn = 0, sumOut = 0;
        for (let i = 0; i < n; i++) {
            sumIn += samples[i] * samples[i];
            sumOut += left[i] * left[i] + right[i] * right[i];
        }
        if (sumIn > 0 && sumOut > 0) {
            const gain = Math.sqrt((sumIn * 2) / sumOut);
            let peak = 0;
            for (let i = 0; i < n; i++) {
                left[i] *= gain;
                right[i] *= gain;
                const al = Math.abs(left[i]), ar = Math.abs(right[i]);
                if (al > peak) peak = al;
                if (ar > peak) peak = ar;
            }
            if (peak > 0.89) {
                const lim = 0.89 / peak;
                for (let i = 0; i < n; i++) { left[i] *= lim; right[i] *= lim; }
            }
        }
        return { left, right };
    }

    /* 兼容旧接口：吃 Float32Array，返回 AudioBuffer（ElevenLabs 双耳那条路在用） */
    async function renderBinaural(audioBuffer, cues, sampleRate) {
        await ensure();
        const samples = resampleTo48k(audioBuffer, sampleRate || SR);
        const { left, right } = renderChannels(samples, cues);
        const out = new AudioBuffer({ length: left.length, numberOfChannels: 2, sampleRate: SR });
        out.getChannelData(0).set(left);
        out.getChannelData(1).set(right);
        return out;
    }

    /* 解码任意音频 blob（mp3/aac/wav 都行）→ 单声道 48k Float32Array */
    async function decodeBlob(blob) {
        const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!Ctx) throw new Error('浏览器不支持 OfflineAudioContext');
        const octx = new Ctx(2, 1, SR);
        const buf = await octx.decodeAudioData(await blob.arrayBuffer());
        const n = buf.length;
        const mono = new Float32Array(n);
        if (buf.numberOfChannels === 1) {
            mono.set(buf.getChannelData(0));
        } else {
            for (let ch = 0; ch < buf.numberOfChannels; ch++) {
                const data = buf.getChannelData(ch);
                for (let i = 0; i < n; i++) mono[i] += data[i] / buf.numberOfChannels;
            }
        }
        return resampleTo48k(mono, buf.sampleRate);
    }

    function encodeWav(left, right, sampleRate) {
        const frames = left.length;
        const blockAlign = 4;
        const total = 44 + frames * blockAlign;
        const ab = new ArrayBuffer(total);
        const v = new DataView(ab);
        const wstr = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
        wstr(0, 'RIFF'); v.setUint32(4, total - 8, true); wstr(8, 'WAVE');
        wstr(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
        v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * blockAlign, true);
        v.setUint16(32, blockAlign, true); v.setUint16(34, 16, true);
        wstr(36, 'data'); v.setUint32(40, frames * blockAlign, true);
        let off = 44;
        for (let i = 0; i < frames; i++) {
            const l = Math.max(-1, Math.min(1, left[i]));
            const r = Math.max(-1, Math.min(1, right[i]));
            v.setInt16(off, l < 0 ? l * 0x8000 : l * 0x7FFF, true);
            v.setInt16(off + 2, r < 0 ? r * 0x8000 : r * 0x7FFF, true);
            off += 4;
        }
        return new Blob([ab], { type: 'audio/wav' });
    }

    /* 一步到位：blob 进来，双耳 wav blob 出去。relMarks: [{tag, frac}]，frac 是在稿子里的位置比例 */
    async function renderBlob(blob, relMarks) {
        await ensure();
        const samples = await decodeBlob(blob);
        const duration = samples.length / SR;
        const cues = (relMarks || []).map(m => ({
            tag: m.tag,
            t: Math.max(0, Math.min(duration - 0.01, (m.frac || 0) * duration))
        }));
        const { left, right } = renderChannels(samples, cues);
        return encodeWav(left, right, SR);
    }

    window.BinauralVoice = {
        ensure,
        parseTags,
        renderBlob,
        renderBinaural,
        renderChannels,
        decodeBlob,
        PLACES,
        get ready() { return !!_ir; }
    };
})();
