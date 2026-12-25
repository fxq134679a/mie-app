/* 揉皱纸张展开（js/lib/crumple_paper.js）
   几何/材质/灯光/自阴影照 React Bits PaperCrumple（Three.js）实现：
   createPaperPath（guides 折痕导向 + 铰链/边长约束 + 逐层分离，192 步采样 65 帧，取前段皱形作为余皱场）
   + MeshStandardMaterial（背面颜色/粗糙度/bump 颗粒）+ HemisphereLight + DirectionalLight 自阴影 + 边缘卷曲 curl；
   展开态对应原站 Leave creases：摊开后整张纸叠加 creaseStrength 控制的余皱起伏，不是一张生纸。
   纸面内容（字）画进 CanvasTexture，展开/揉皱时字跟着纸一起变形。 */
(function () {
    'use strict';

    const SHEET = { w: 296, h: 374 };
    const BALL = { x: 68, y: 74, z: 62 };
    const WRINKLE_GAIN = .16; // 折痕残留从 0~1 换算成纸宽比例：1 → 纸宽的 16% 起伏
    const TEX = { w: 1200, h: 1500 };
    const RELIEF = { w: 512, h: 640 };
    const SETTINGS_KEY = 'miePaperCrumple';

    const STYLES = {
        note: { label: '白纸条', paper: '#f7f4ea', ink: '#31405c', rule: 'rgba(96,124,160,0.20)', grid: false, font: '"Kaiti SC","STKaiti","KaiTi","DFKai-SB","楷体",serif' },
        kraft: { label: '牛皮纸', paper: '#d8b98a', ink: '#3d2b1a', rule: 'rgba(110,78,42,0.16)', grid: false, font: '"Kaiti SC","STKaiti","KaiTi","DFKai-SB","楷体",serif' },
        grid: { label: '粉格纸', paper: '#fdf2f3', ink: '#8c3a55', rule: 'rgba(208,116,142,0.24)', grid: true, font: '"Kaiti SC","STKaiti","KaiTi","DFKai-SB","楷体",serif' }
    };

    /* 纸团设置（美化 App → 纸团设置）。默认值对齐 React Bits PaperCrumple 线上 Customize 面板 */
    const DEFAULTS = {
        amount: 0.85,          // 揉皱程度
        creaseStrength: 0.18,  // 折痕残留（展开后保留多少揉皱痕迹，原站 Leave creases 的 Crease strength）
        foldCount: 6,          // 折痕密度
        sharpness: 0.6,        // 折痕锐度
        depth: 0.65,           // 褶皱深度
        grain: 0.24,           // 纸面纹理（原站 Customize 为 0.24）
        roughness: 0.92,       // 粗糙度
        backColor: '#f4f0e8',  // 背面颜色
        lightStrength: 1.8,    // 光照强度
        lightAngle: -35,       // 光照角度
        shadow: true,          // 阴影
        shadowOpacity: 0.16,   // 阴影强度（原站 Customize 为 0.16）
        rotation: -4,          // 旋转角度
        seed: 7,               // 折叠种子
        detail: 64,            // 网格细节
        releaseDuration: 0.4   // 展开时长
    };

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

    function normSettings(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const s = Object.assign({}, DEFAULTS, src);
        const nums = [
            ['amount', .35, 1], ['creaseStrength', 0, 1], ['foldCount', 3, 16], ['sharpness', 0, 1], ['depth', 0, 2],
            ['grain', 0, 1], ['roughness', 0, 1], ['lightStrength', 0, 4], ['lightAngle', -180, 180],
            ['shadowOpacity', 0, .7], ['rotation', -45, 45], ['seed', 0, 99], ['detail', 32, 96],
            ['releaseDuration', .2, 1.2]
        ];
        for (const [k, lo, hi] of nums) {
            let v = Number(s[k]);
            if (!Number.isFinite(v)) v = DEFAULTS[k];
            s[k] = clamp(v, lo, hi);
        }
        s.foldCount = Math.round(s.foldCount);
        s.seed = Math.round(s.seed);
        s.detail = Math.round(s.detail);
        s.shadow = s.shadow !== false;
        if (!/^#[0-9a-fA-F]{6}$/.test(String(s.backColor || ''))) s.backColor = DEFAULTS.backColor;
        return s;
    }

    function readSettings() {
        try { return normSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); }
        catch (e) { return normSettings({}); }
    }
    function saveSettings(patch) {
        const next = normSettings(Object.assign({}, readSettings(), patch || {}));
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch (e) { /* 存不下就保持界面态 */ }
        return next;
    }
    function resetSettings() {
        try { localStorage.removeItem(SETTINGS_KEY); } catch (e) { /* ignore */ }
        return normSettings({});
    }
    function hexVec(hex) {
        const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || ''));
        if (!m) return [0.957, 0.941, 0.910];
        const n = parseInt(m[1], 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
    function lightDir(angle) {
        const a = Number(angle) * Math.PI / 180;
        const x = Math.sin(a), y = -Math.cos(a), z = 1.25;
        const len = Math.hypot(x, y, z) || 1;
        return [x / len, y / len, z / len];
    }


    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function random(seed) {
        return () => {
            seed |= 0; seed = seed + 0x6d2b79f5 | 0;
            let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t);
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }


/* ---------- 几何（按参数缓存；与纸条内容无关） ---------- */
    const geoCache = new Map();
    let geo = null;
    const PAPER_W = 320, PAPER_H = 400; // 与 React Bits 的 width=320 / height=400 保持一致（4:5，与纸面纹理 1200×1500 同比例）

    function geometryKey(s) {
        return [s.detail, s.foldCount, Math.round(s.sharpness * 100), Math.round(s.depth * 100), Math.round(s.amount * 100), s.seed, Math.round(s.grain * 100)].join('|');
    }
    function cachedGeometry(settings) {
        const s = normSettings(settings || readSettings());
        const key = geometryKey(s);
        let g = geoCache.get(key);
        if (!g) {
            g = buildGeometry(s);
            geoCache.set(key, g);
            if (geoCache.size > 8) geoCache.delete(geoCache.keys().next().value);
        }
        return g;
    }
    function ensureGeometry(settings) {
        geo = cachedGeometry(settings || readSettings());
        return geo;
    }

    function buildGeometry(settings) {
        // 与 React Bits PaperCrumple 的 createPaperPath 同款：
        // 随机折痕导向 guides → 折痕铰链 + 边长约束 + 逐层分离，完整跑 64 帧（192 步）揉皱路径并存样，
        // 最后按 crumpleAmount 在相邻两帧之间插值（默认 0.85 即揉到 85% 处）。
        const s = normSettings(settings || DEFAULTS);
        const aspect = PAPER_H / PAPER_W; // 1.25
        const shortSide = Math.min(1, aspect);
        const resolution = Math.max(8, Math.min(24, Math.round(s.detail / 4)));
        const cols = Math.max(8, Math.round(resolution / Math.max(1, aspect)));
        const rows = Math.max(8, Math.round(resolution * Math.min(1, aspect)));
        const seed = s.seed, sharpness = s.sharpness, density = s.foldCount, depth = s.depth;
        const rng = random(seed);
        const count = (cols + 1) * (rows + 1);
        const rest = new Float32Array(count * 3);
        const uvs = new Float32Array(count * 2);
        const curl = new Float32Array(count); // 原版纸张边缘卷曲：平铺/半摊开时 z 方向微微翘起
        const textureStrength = clamp(s.grain, 0, 1);
        const triangles = [];
        for (let row = 0; row <= rows; row++) {
            for (let col = 0; col <= cols; col++) {
                const index = row * (cols + 1) + col;
                const u = (col + (col > 0 && col < cols ? (rng() - .5) * .5 : 0)) / cols;
                const v = (row + (row > 0 && row < rows ? (rng() - .5) * .5 : 0)) / rows;
                rest[index * 3] = u - .5;
                rest[index * 3 + 1] = (v - .5) * aspect;
                uvs[index * 2] = u;
                uvs[index * 2 + 1] = v;
                curl[index] = shortSide * textureStrength * (
                    Math.pow(u, 6) * (.03 + .19 * v * v) +
                    Math.pow(1 - u, 5) * (.12 - .1 * v) +
                    Math.sin(9 * u + 2 * v) * .016
                );
                if (col < cols && row < rows) {
                    const a = index, b = index + 1, c = index + cols + 1, d = c + 1;
                    if (rng() > .5) triangles.push(a, b, d, a, d, c);
                    else triangles.push(a, b, c, b, d, c);
                }
            }
        }
        // 原版 createPaperPath 用同一个 seed 重新起一条随机序列生成折痕导向，不能沿用网格细分后的 rng 状态
        const guideRand = random(seed);
        const guides = Array.from({ length: density }, () => {
            const angle = guideRand() * Math.PI * 2;
            return { x: Math.cos(angle), y: Math.sin(angle), phase: guideRand() * Math.PI * 2, weight: guideRand() * .6 + .4 };
        });
        const points = Float64Array.from(rest);
        const previous = Float64Array.from(rest);
        const before = Float64Array.from(rest);
        const edges = [], hinges = [], adjacency = new Map();
        for (let t = 0; t < triangles.length; t += 3) {
            for (let k = 0; k < 3; k++) {
                const a = triangles[t + k], b = triangles[t + (k + 1) % 3], opposite = triangles[t + (k + 2) % 3];
                const key = Math.min(a, b) * count + Math.max(a, b);
                const other = adjacency.get(key);
                if (!other) {
                    adjacency.set(key, { opposite });
                    edges.push(a * 3, b * 3, Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1]));
                } else {
                    const c = other.opposite * 3, d = opposite * 3;
                    const length = Math.hypot(rest[c] - rest[d], rest[c + 1] - rest[d + 1]);
                    const mx = (rest[c] + rest[d]) * .5, my = (rest[c + 1] + rest[d + 1]) * .5;
                    let weakness = 0;
                    for (const g of guides) {
                        const dist = Math.abs(Math.sin(((mx * g.x + my * g.y) / shortSide) * 4 + g.phase));
                        weakness = Math.max(weakness, Math.exp(-dist * dist * 80) * g.weight);
                    }
                    hinges.push(c, d, length, .12 + (1 - weakness) * .75);
                }
            }
        }
        const spacing = Math.sqrt((shortSide * shortSide) / count);
        const thickness = shortSide * .008;
        let initialRadius = 0;
        for (let i = 0; i < rest.length; i += 3) initialRadius = Math.max(initialRadius, Math.hypot(rest[i] / .94, rest[i + 1] / 1.02));
        initialRadius *= 1.02;
        function constrain(list, stride, stiffness, reverse) {
            for (let n = 0; n < list.length; n += stride) {
                const e = reverse ? list.length - stride - n : n;
                const a = list[e], b = list[e + 1];
                const dx = points[b] - points[a], dy = points[b + 1] - points[a + 1], dz = points[b + 2] - points[a + 2];
                const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (length < .000001) continue;
                const weight = stride === 4 ? list[e + 3] : 1;
                const amount = (1 - list[e + 2] / length) * .5 * stiffness * weight;
                points[a] += dx * amount; points[b] -= dx * amount;
                points[a + 1] += dy * amount; points[b + 1] -= dy * amount;
                points[a + 2] += dz * amount; points[b + 2] -= dz * amount;
            }
        }
        function separateLayers() {
            const margin = thickness * 2;
            for (let t = 0; t < triangles.length; t += 3) {
                const a = triangles[t] * 3, b = triangles[t + 1] * 3, c = triangles[t + 2] * 3;
                const ax = points[a], ay = points[a + 1], az = points[a + 2];
                const bx = points[b] - ax, by = points[b + 1] - ay, bz = points[b + 2] - az;
                const cx = points[c] - ax, cy = points[c + 1] - ay, cz = points[c + 2] - az;
                let nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
                const length = Math.hypot(nx, ny, nz);
                if (length < .0000001) continue;
                nx /= length; ny /= length; nz /= length;
                const minX = Math.min(ax, points[b], points[c]) - margin, maxX = Math.max(ax, points[b], points[c]) + margin;
                const minY = Math.min(ay, points[b + 1], points[c + 1]) - margin, maxY = Math.max(ay, points[b + 1], points[c + 1]) + margin;
                const minZ = Math.min(az, points[b + 2], points[c + 2]) - margin, maxZ = Math.max(az, points[b + 2], points[c + 2]) + margin;
                const bb = bx * bx + by * by + bz * bz, cc = cx * cx + cy * cy + cz * cz, bc = bx * cx + by * cy + bz * cz;
                const det = bb * cc - bc * bc;
                if (det < .0000000001) continue;
                for (let p = 0; p < points.length; p += 3) {
                    if (p === a || p === b || p === c) continue;
                    if (points[p] < minX || points[p] > maxX || points[p + 1] < minY || points[p + 1] > maxY || points[p + 2] < minZ || points[p + 2] > maxZ) continue;
                    const rx = rest[p] - (rest[a] + rest[b] + rest[c]) / 3, ry = rest[p + 1] - (rest[a + 1] + rest[b + 1] + rest[c + 1]) / 3;
                    if (rx * rx + ry * ry < spacing * spacing * 6) continue;
                    const dx = points[p] - ax, dy = points[p + 1] - ay, dz = points[p + 2] - az;
                    const distance = dx * nx + dy * ny + dz * nz;
                    const prevDistance = (before[p] - before[a]) * nx + (before[p + 1] - before[a + 1]) * ny + (before[p + 2] - before[a + 2]) * nz;
                    const side = prevDistance >= 0 ? 1 : -1;
                    if (distance * side >= thickness || Math.abs(distance) > margin) continue;
                    const pb = dx * bx + dy * by + dz * bz, pc = dx * cx + dy * cy + dz * cz;
                    const u = (cc * pb - bc * pc) / det, v = (bb * pc - bc * pb) / det;
                    if (u < 0 || v < 0 || u + v > 1) continue;
                    const w = 1 - u - v;
                    const correction = (thickness * side - distance) / (1 + w * w + u * u + v * v);
                    for (let axis = 0; axis < 3; axis++) {
                        const normal = axis === 0 ? nx : axis === 1 ? ny : nz;
                        const movement = normal * correction;
                        points[p + axis] += movement; points[a + axis] -= movement * w;
                        points[b + axis] -= movement * u; points[c + axis] -= movement * v;
                    }
                }
            }
        }
        const frameCount = 64, stepsPerFrame = 3, totalSteps = frameCount * stepsPerFrame;
        const samples = [Float32Array.from(points)];
        for (let step = 1; step <= totalSteps; step++) {
            const progress = step / totalSteps;
            const compression = progress * progress * (3 - 2 * progress);
            const radius = initialRadius * (1 - compression) + shortSide * (.19 - depth * .025) * compression;
            before.set(points);
            for (let i = 0; i < points.length; i += 3) {
                const x = rest[i] / shortSide, y = rest[i + 1] / shortSide;
                let buckle = 0;
                for (const g of guides) buckle += Math.sin((x * g.x + y * g.y) * 5 + g.phase) * g.weight;
                for (let axis = 0; axis < 3; axis++) {
                    const velocity = clamp((points[i + axis] - previous[i + axis]) * .55, -spacing * .15, spacing * .15);
                    previous[i + axis] = points[i + axis];
                    points[i + axis] += velocity;
                }
                points[i + 2] += (buckle / density) * shortSide * .0007 * Math.sin(progress * Math.PI);
            }
            for (let pass = 0; pass < 18; pass++) {
                constrain(hinges, 4, .45 * (1 - sharpness * .4), pass % 2 === 0);
                for (let i = 0; i < points.length; i += 3) {
                    const x = points[i] / .94, y = points[i + 1] / 1.02, z = points[i + 2] / .86;
                    const distance = Math.hypot(x, y, z);
                    if (distance > radius) {
                        const push = (1 - radius / distance) * .55;
                        points[i] -= points[i] * push; points[i + 1] -= points[i + 1] * push; points[i + 2] -= points[i + 2] * push;
                    }
                }
                constrain(edges, 3, 1, pass % 2 !== 0);
                if (pass === 8 || pass === 17) separateLayers();
            }
            for (let h = 0; h < hinges.length; h += 4) {
                const a = hinges[h], b = hinges[h + 1];
                const length = Math.hypot(points[a] - points[b], points[a + 1] - points[b + 1], points[a + 2] - points[b + 2]);
                if (length < hinges[h + 2] * .86) hinges[h + 2] += (length - hinges[h + 2]) * .12;
            }
            if (step % stepsPerFrame === 0) samples.push(Float32Array.from(points));
        }
        // 展开后残留的皱痕：取揉皱前段（约 1/3 处）纸面各处的 z 起伏作为皱痕走向，
        // 只沿纸面法线方向起伏（不改 xy，摊开后仍是规整的长方形纸），去均值归一化；
        // 展开时乘 creaseStrength 叠加回平纸，整张纸出现揉过再压平的折痕小平面。
        const wrinkleSrc = samples[Math.round((samples.length - 1) * .48)];
        const wrinkle = new Float32Array(count * 3);
        let wmz = 0;
        for (let i = 0; i < count; i++) wmz += wrinkleSrc[i * 3 + 2] - rest[i * 3 + 2];
        wmz /= count;
        let wrms = 0;
        for (let i = 0; i < count; i++) {
            const dz = wrinkleSrc[i * 3 + 2] - rest[i * 3 + 2] - wmz;
            wrinkle[i * 3 + 2] = dz;
            wrms += dz * dz;
        }
        wrms = Math.sqrt(wrms / count) || 1;
        for (let i = 0; i < count; i++) wrinkle[i * 3 + 2] /= wrms;
        // 再叠一层按种子生成的折痕小平面（每个网格顶点一张小角度，揉皱压平后的三角折面）
        const facetRand = random(seed * 131 + 17);
        const facet = new Float32Array(count);
        let fm = 0;
        for (let i = 0; i < count; i++) { facet[i] = facetRand() * 2 - 1; fm += facet[i]; }
        fm /= count;
        let fq = 0;
        for (let i = 0; i < count; i++) { facet[i] -= fm; fq += facet[i] * facet[i]; }
        fq = Math.sqrt(fq / count) || 1;
        let wq = 0;
        for (let i = 0; i < count; i++) {
            wrinkle[i * 3 + 2] = wrinkle[i * 3 + 2] * .42 + (facet[i] / fq) * .91;
            wq += wrinkle[i * 3 + 2] * wrinkle[i * 3 + 2];
        }
        wq = Math.sqrt(wq / count) || 1;
        for (let i = 0; i < count; i++) wrinkle[i * 3 + 2] /= wq;
        const fold = clamp(s.amount, 0, 1);
        const framePos = fold * (samples.length - 1);
        const lo = Math.floor(framePos), hi = Math.min(lo + 1, samples.length - 1), mix = framePos - lo;
        const closed = new Float32Array(count * 3);
        let ccx = 0, ccy = 0, ccz = 0;
        for (let i = 0; i < count; i++) {
            ccx += samples[lo][i * 3] * (1 - mix) + samples[hi][i * 3] * mix;
            ccy += samples[lo][i * 3 + 1] * (1 - mix) + samples[hi][i * 3 + 1] * mix;
            ccz += samples[lo][i * 3 + 2] * (1 - mix) + samples[hi][i * 3 + 2] * mix;
        }
        ccx /= count; ccy /= count; ccz /= count;
        let halfW = 0, halfH = 0;
        for (let i = 0; i < count; i++) {
            const x = samples[lo][i * 3] * (1 - mix) + samples[hi][i * 3] * mix - ccx;
            const y = samples[lo][i * 3 + 1] * (1 - mix) + samples[hi][i * 3 + 1] * mix - ccy;
            const z = samples[lo][i * 3 + 2] * (1 - mix) + samples[hi][i * 3 + 2] * mix - ccz;
            closed[i * 3] = x; closed[i * 3 + 1] = y; closed[i * 3 + 2] = z;
            halfW = Math.max(halfW, Math.abs(x)); halfH = Math.max(halfH, Math.abs(y));
        }
        const triCount = triangles.length / 3;
        const vertexCount = triangles.length;
        const renderUvs = new Float32Array(vertexCount * 2);
        const incident = Array.from({ length: count }, () => []);
        for (let t = 0; t < triCount; t++) {
            const ia = triangles[t * 3], ib = triangles[t * 3 + 1], ic = triangles[t * 3 + 2];
            renderUvs[t * 6] = uvs[ia * 2]; renderUvs[t * 6 + 1] = uvs[ia * 2 + 1];
            renderUvs[t * 6 + 2] = uvs[ib * 2]; renderUvs[t * 6 + 3] = uvs[ib * 2 + 1];
            renderUvs[t * 6 + 4] = uvs[ic * 2]; renderUvs[t * 6 + 5] = uvs[ic * 2 + 1];
            incident[ia].push(t); incident[ib].push(t); incident[ic].push(t);
        }
        return {
            cols, rows, count, triangles, triCount, vertexCount,
            rest, samples, wrinkle, closed, uvs, renderUvs, incident, curl,
            amount: fold, halfW, halfH,
            smoothLo: .88 - (1 - sharpness) * .18,
            _vp: new Float32Array(count * 3),
            _fn: new Float32Array(triCount * 3)
        };
    }

    // 把几何按展开进度 p（0=纸团，1=摊开带余皱）写入 non-indexed 的 position / normal 数组。
    // 对应 React Bits 的 deform()：fold 从 crumpleAmount 松回 0；余皱 = wrinkle * relief（creaseStrength 控制）；
    // 卷边 = curl * (1 - fold)^2；法线平滑权重与 React Bits 一致。
    function deformGeometry(g, p, geometry, creaseStrength) {
        const q = clamp(p, 0, 1);
        const vp = g._vp, fn = g._fn, rest = g.rest, wrinkle = g.wrinkle, curl = g.curl, samples = g.samples;
        const fold = g.amount * (1 - q);
        const frame = fold * (samples.length - 1);
        const lower = Math.min(samples.length - 1, Math.floor(frame));
        const upper = Math.min(samples.length - 1, lower + 1);
        const mix = frame - lower;
        const from = samples[lower], to = samples[upper];
        // 余皱：摊开后保留的揉皱起伏。creaseStrength 是滑杆值（原站 Crease strength），
        // WRINKLE_GAIN 把 0~1 的滑杆换算成纸宽（=1）上的起伏幅度：默认 0.18 ≈ 纸宽 2.4% 的皱痕起伏。
        const mq = clamp(q / .8, 0, 1);
        const memory = clamp(Number(creaseStrength) || 0, 0, 1) * mq * mq * (3 - 2 * mq);
        const relief = g.amount * memory * WRINKLE_GAIN * (1 - fold);
        // 余皱越明显，法线越偏向小平面法线（折纸般的三角小平面明暗），纸团态保持原版平滑法线
        const facetMix = clamp(relief / Math.max(1e-6, g.amount * .18 * WRINKLE_GAIN), 0, 1);
        const relax = (1 - fold) * (1 - fold);
        for (let i = 0; i < g.count; i++) {
            const k = i * 3;
            const x = from[k] + (to[k] - from[k]) * mix;
            const y = from[k + 1] + (to[k + 1] - from[k + 1]) * mix;
            const z = from[k + 2] + (to[k + 2] - from[k + 2]) * mix + curl[i] * relax;
            if (relief) {
                vp[k] = x + wrinkle[k] * relief;
                vp[k + 1] = y + wrinkle[k + 1] * relief;
                vp[k + 2] = z + wrinkle[k + 2] * relief;
            } else {
                vp[k] = x; vp[k + 1] = y; vp[k + 2] = z;
            }
        }
        const tri = g.triangles, triCount = g.triCount;
        for (let t = 0; t < triCount; t++) {
            const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, c = tri[t * 3 + 2] * 3;
            const bx = vp[b] - vp[a], by = vp[b + 1] - vp[a + 1], bz = vp[b + 2] - vp[a + 2];
            const cx = vp[c] - vp[a], cy = vp[c + 1] - vp[a + 1], cz = vp[c + 2] - vp[a + 2];
            let nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
            const len = Math.hypot(nx, ny, nz) || 1;
            fn[t * 3] = nx / len; fn[t * 3 + 1] = ny / len; fn[t * 3 + 2] = nz / len;
        }
        const pos = geometry.attributes.position.array, nor = geometry.attributes.normal.array;
        const incident = g.incident, lo = g.smoothLo, hi = .98;
        for (let i = 0; i < g.vertexCount; i++) {
            const vi = tri[i], f3 = Math.floor(i / 3) * 3;
            let nx = 0, ny = 0, nz = 0;
            const list = incident[vi];
            for (let j = 0; j < list.length; j++) {
                const n3 = list[j] * 3;
                const dot = fn[f3] * fn[n3] + fn[f3 + 1] * fn[n3 + 1] + fn[f3 + 2] * fn[n3 + 2];
                const tt = clamp((dot - lo) / (hi - lo), 0, 1);
                const w = tt * tt * (3 - 2 * tt);
                nx += fn[n3] * w; ny += fn[n3 + 1] * w; nz += fn[n3 + 2] * w;
            }
            let len = Math.hypot(nx, ny, nz);
            if (len < .0001) { nx = fn[f3]; ny = fn[f3 + 1]; nz = fn[f3 + 2]; len = 1; }
            const o = i * 3;
            pos[o] = vp[vi * 3]; pos[o + 1] = vp[vi * 3 + 1]; pos[o + 2] = vp[vi * 3 + 2];
            let ox = nx / len, oy = ny / len, oz = nz / len;
            if (facetMix > .001) {
                ox = ox * (1 - facetMix) + fn[f3] * facetMix;
                oy = oy * (1 - facetMix) + fn[f3 + 1] * facetMix;
                oz = oz * (1 - facetMix) + fn[f3 + 2] * facetMix;
                const ol = Math.hypot(ox, oy, oz) || 1;
                ox /= ol; oy /= ol; oz /= ol;
            }
            nor[o] = ox; nor[o + 1] = oy; nor[o + 2] = oz;
        }
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.normal.needsUpdate = true;
    }

    /* ---------- 纸面纹理：纸条样式 + 手写排版的字 ---------- */
    function makeFaceSurface() {
        const canvas = document.createElement('canvas');
        canvas.width = TEX.w; canvas.height = TEX.h;
        return { canvas, ctx: canvas.getContext('2d') };
    }
    const faceSurface = makeFaceSurface();
    const face = faceSurface.canvas;

    function wrap(ctx, text, maxW) {
        const out = [];
        for (const para of String(text).split(/\r?\n/)) {
            if (!para) { out.push(''); continue; }
            let line = '';
            for (const ch of para) {
                if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch === ' ' ? '' : ch; }
                else line += ch;
            }
            out.push(line);
        }
        return out;
    }

    function paintFaceOn(surface, styleKey, text, font) {
        const st = STYLES[styleKey] || STYLES.note;
        const faceFont = String(font || st.font);
        const ctx = surface.ctx;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, TEX.w, TEX.h);
        ctx.fillStyle = st.paper;
        ctx.fillRect(0, 0, TEX.w, TEX.h);

        const rand = random(27);
        ctx.save();
        ctx.globalAlpha = .045;
        ctx.lineCap = 'round';
        for (let i = 0; i < 520; i++) {
            const x = rand() * TEX.w, y = rand() * TEX.h, len = 20 + rand() * 90, tilt = (rand() - .5) * .5;
            ctx.strokeStyle = rand() > .5 ? '#6b6152' : '#ffffff';
            ctx.lineWidth = 1 + rand() * 2;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(tilt) * len, y + Math.sin(tilt) * len);
            ctx.stroke();
        }
        ctx.restore();

        const margin = 46;
        let size = 84, lines = [], step = 122;
        for (;;) {
            ctx.font = size + 'px ' + faceFont;
            lines = wrap(ctx, text, TEX.w - margin * 2);
            step = Math.round(size * 1.45);
            if (lines.length * step <= TEX.h - margin * 2 - size || size <= 34) break;
            size -= 4;
        }
        // 行数确定后把行距适度撑开，让字迹从页顶一直铺到页底（最多 1.85 倍字号，避免短纸条被拉散）
        const availH = TEX.h - margin * 2 - size;
        const naturalStep = Math.round(size * 1.45);
        const spreadStep = lines.length > 1 ? Math.round(availH / (lines.length - 1)) : naturalStep;
        step = Math.min(Math.round(size * 1.85), Math.max(naturalStep, spreadStep));

        ctx.save();
        ctx.strokeStyle = st.rule;
        ctx.lineWidth = 2;
        const firstBaseline = margin + size;
        if (st.grid) {
            const cell = Math.round(step / 1.6);
            for (let x = margin; x <= TEX.w - margin; x += cell) { ctx.beginPath(); ctx.moveTo(x, margin); ctx.lineTo(x, TEX.h - margin); ctx.stroke(); }
            for (let y = margin; y <= TEX.h - margin; y += cell) { ctx.beginPath(); ctx.moveTo(margin, y); ctx.lineTo(TEX.w - margin, y); ctx.stroke(); }
        } else {
            for (let y = firstBaseline; y <= TEX.h - margin; y += step) {
                ctx.beginPath();
                ctx.moveTo(margin - 20, y + size * .28);
                ctx.lineTo(TEX.w - margin + 20, y + size * .28);
                ctx.stroke();
            }
        }
        ctx.restore();

        ctx.font = size + 'px ' + faceFont;
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = st.ink;
        const jitter = random(913);
        let y = firstBaseline, n = 0;
        for (const line of lines) {
            if (line) {
                ctx.save();
                ctx.translate(margin + (jitter() - .5) * 4, y + (jitter() - .5) * 3);
                ctx.rotate((jitter() - .5) * .006);
                ctx.globalAlpha = .92;
                ctx.fillText(line, 0, 0);
                ctx.restore();
            }
            y += step;
            n++;
        }
        return { size, step, lines: n };
    }
    function paintFace(styleKey, text, font) { return paintFaceOn(faceSurface, styleKey, text, font); }

/* ---------- 运行时（Three.js 版：几何/材质/灯光/自阴影/纸面颗粒与 React Bits PaperCrumple 对齐） ---------- */
    function shadowFilterFor(s) {
        if (!s.shadow) return 'none';
        const a = clamp(Number(s.shadowOpacity) || 0, 0, 1);
        return 'drop-shadow(0 2px 2px rgba(0,0,0,' + (a * .75).toFixed(3) + ')) drop-shadow(0 10px 12px rgba(0,0,0,' + a.toFixed(3) + '))';
    }

    // 一套可复用的 Three 渲染器（聊天浮层与设置页预览各建一套），与 React Bits 原版材质/灯光参数一致
    function makePaperKit(canvas, faceCanvas) {
        const T = window.THREE;
        if (!T || !T.WebGLRenderer) return null;
        let renderer;
        try {
            renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power', preserveDrawingBuffer: true });
        } catch (e) { return null; }
        renderer.setClearColor(0x000000, 0);
        if (T.SRGBColorSpace) renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFSoftShadowMap;

        const scene = new T.Scene();
        const camera = new T.PerspectiveCamera(16, 1, .1, 10000);
        const root = new T.Group();
        scene.add(root);

        const faceTex = new T.CanvasTexture(faceCanvas);
        if (T.SRGBColorSpace) faceTex.colorSpace = T.SRGBColorSpace;
        faceTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

        // 128×128 纸面颗粒（原版同款 DataTexture，重复 5×5*aspect）
        const gr = random(913);
        const grainData = new Uint8Array(128 * 128 * 4);
        for (let i = 0; i < grainData.length; i += 4) {
            const v = 100 + Math.floor(gr() * 155);
            grainData[i] = grainData[i + 1] = grainData[i + 2] = v; grainData[i + 3] = 255;
        }
        const grain = new T.DataTexture(grainData, 128, 128);
        grain.wrapS = grain.wrapT = T.RepeatWrapping;
        grain.repeat.set(5, 5 * (PAPER_H / PAPER_W));
        grain.magFilter = T.LinearFilter; grain.minFilter = T.LinearFilter;
        grain.needsUpdate = true;

        const paperLighting = { value: 1 };
        const paperGrain = { value: DEFAULTS.grain };
        const matFront = new T.MeshStandardMaterial({
            map: faceTex, roughness: DEFAULTS.roughness, metalness: 0, bumpMap: grain, bumpScale: DEFAULTS.grain * .32,
            alphaTest: .04, alphaToCoverage: true, flatShading: false, side: T.FrontSide
        });
        const matBack = new T.MeshStandardMaterial({
            map: faceTex, roughness: DEFAULTS.roughness, metalness: 0, bumpMap: grain, bumpScale: DEFAULTS.grain * .32,
            alphaTest: .04, alphaToCoverage: true, flatShading: false, side: T.BackSide
        });
        function patch(material, kind) {
            material.onBeforeCompile = (shader) => {
                shader.uniforms.paperLighting = paperLighting;
                shader.uniforms.paperGrain = paperGrain;
                shader.fragmentShader = 'uniform float paperLighting;\nuniform float paperGrain;\n' + shader.fragmentShader;
                shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', [
                    '#include <map_fragment>',
                    '#ifdef USE_MAP',
                    '  if (vMapUv.x < 0.0 || vMapUv.x > 1.0 || vMapUv.y < 0.0 || vMapUv.y > 1.0) discard;',
                    '#endif'
                ].join('\n'));
                shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', [
                    'outgoingLight = mix(diffuseColor.rgb, outgoingLight, paperLighting);',
                    '#ifdef USE_BUMPMAP',
                    '  float fiber = texture2D(bumpMap, vBumpMapUv).r;',
                    '  vec3 tint = vec3(0.98, 0.88, 0.69);',
                    '  outgoingLight *= mix(vec3(1.0), tint * (0.59 + 0.46 * fiber), paperGrain);',
                    '#endif',
                    '#include <opaque_fragment>'
                ].join('\n'));
            };
            material.customProgramCacheKey = () => 'mie-paper-' + kind;
        }
        patch(matFront, 'front');
        patch(matBack, 'back');

        const depthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, alphaTest: .04, side: T.DoubleSide });
        depthMaterial.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', [
                '#include <map_fragment>',
                '#ifdef USE_MAP',
                '  if (vMapUv.x < 0.0 || vMapUv.x > 1.0 || vMapUv.y < 0.0 || vMapUv.y > 1.0) discard;',
                '#endif'
            ].join('\n'));
        };

        const geometry = new T.BufferGeometry();
        const front = new T.Mesh(geometry, matFront);
        const back = new T.Mesh(geometry, matBack);
        front.castShadow = true; front.receiveShadow = true;
        back.receiveShadow = true;
        front.customDepthMaterial = depthMaterial;
        front.frustumCulled = false; back.frustumCulled = false;
        const sheet = new T.Group();
        sheet.add(front, back);
        root.add(sheet);

        const hemi = new T.HemisphereLight(0xffffff, 0xa4a0b0, 1.35);
        scene.add(hemi);
        const dir = new T.DirectionalLight(0xfffaf0, DEFAULTS.lightStrength);
        dir.castShadow = true;
        dir.shadow.mapSize.set(1024, 1024);
        dir.shadow.bias = -.0002;
        dir.shadow.normalBias = .6;
        dir.shadow.radius = 3;
        scene.add(dir, dir.target);

        // 纸后承接自阴影的透明地面（ShadowMaterial）
        const floorGeometry = new T.PlaneGeometry(1, 1);
        const floorMaterial = new T.ShadowMaterial({ opacity: DEFAULTS.shadowOpacity, depthWrite: false });
        const floor = new T.Mesh(floorGeometry, floorMaterial);
        floor.receiveShadow = true;
        scene.add(floor);

        let viewW = 1, viewH = 1, fitScale = PAPER_W, currentGeo = null, settings = normSettings({});
        let shiftY = 0, disposed = false;

        function placeLight(angle) {
            const reach = Math.max(viewW, viewH);
            const rad = (Number(angle) || 0) * Math.PI / 180;
            dir.position.set(Math.sin(rad) * reach, Math.cos(rad) * reach, reach * 4);
            dir.target.position.set(0, 0, 0);
            dir.target.updateMatrixWorld();
            const cam = dir.shadow.camera;
            cam.left = cam.bottom = -reach;
            cam.right = cam.top = reach;
            cam.near = 1;
            cam.far = reach * 6;
            cam.updateProjectionMatrix();
        }

        function setGeometry(g) {
            currentGeo = g;
            geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(g.vertexCount * 3), 3).setUsage(T.DynamicDrawUsage));
            geometry.setAttribute('normal', new T.BufferAttribute(new Float32Array(g.vertexCount * 3), 3).setUsage(T.DynamicDrawUsage));
            geometry.setAttribute('uv', new T.BufferAttribute(g.renderUvs.slice(), 2));
        }

        function apply(s) {
            settings = normSettings(s || settings);
            const tex = clamp(settings.grain, 0, 1);
            matFront.roughness = matBack.roughness = clamp(settings.roughness, 0, 1);
            matFront.metalness = matBack.metalness = 0;
            paperGrain.value = tex;
            matFront.bumpScale = matBack.bumpScale = Math.max(.0001, tex * .32);
            // 背面沿用字迹（写满文字）；仅当用户改了「背面颜色」才给背面染底色
            matBack.color.set(settings.backColor === DEFAULTS.backColor ? '#ffffff' : settings.backColor);
            dir.intensity = Math.max(0, settings.lightStrength);
            const shadowOn = !!settings.shadow;
            dir.castShadow = shadowOn;
            front.castShadow = shadowOn;
            front.receiveShadow = shadowOn;
            back.receiveShadow = shadowOn;
            floor.visible = shadowOn;
            floorMaterial.opacity = clamp(settings.shadowOpacity, 0, 1);
            sheet.rotation.z = (Number(settings.rotation) || 0) * Math.PI / 180;
            canvas.style.filter = shadowFilterFor(settings);
            placeLight(settings.lightAngle);
            if (shadowOn) dir.shadow.needsUpdate = true;
        }

        function resize(w, h, dpr) {
            viewW = Math.max(1, w); viewH = Math.max(1, h);
            fitScale = PAPER_W * Math.min(1, Math.max(1, viewW - 48) / PAPER_W, Math.max(1, viewH - 48) / PAPER_H);
            sheet.scale.setScalar(fitScale);
            camera.aspect = viewW / viewH;
            camera.position.z = viewH / (2 * Math.tan(camera.fov * Math.PI / 360));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
            renderer.setPixelRatio(Math.min(dpr || window.devicePixelRatio || 1, 2));
            renderer.setSize(viewW, viewH, false);
            placeLight(settings.lightAngle);
        }

        function render(p, scaleMul) {
            if (disposed || !currentGeo) return;
            const q = clamp(p, 0, 1);
            deformGeometry(currentGeo, q, geometry, settings.creaseStrength);
            // 平铺时让贴图原色占主导（不暴晒）；揉皱后逐渐交给 PBR 光照（原版 paperLighting 同款）
            // q=0 是纸团（fold=amount），q=1 是平铺（fold=0）；原版 smoothstep(fold, 0, .4)
            const low = Math.min(.42, 2 * paperGrain.value);
            const mqL = clamp(q / .8, 0, 1);
            const memoryL = (currentGeo.amount || 0) * clamp(Number(settings.creaseStrength) || 0, 0, 1) * mqL * mqL * (3 - 2 * mqL);
            const foldLevel = (currentGeo.amount || 0) * (1 - q) + memoryL;
            const k = clamp(foldLevel / .4, 0, 1);
            paperLighting.value = low + (1 - low) * k * k * (3 - 2 * k);
            const mul = scaleMul || 1;
            root.scale.setScalar(mul);
            root.position.y = shiftY;
            // 地面落在纸团最后方，接收自阴影
            const vp = currentGeo._vp;
            let minZ = Infinity;
            for (let i = 2; i < vp.length; i += 3) if (vp[i] < minZ) minZ = vp[i];
            const worldScale = fitScale * mul;
            floor.position.z = minZ * worldScale - worldScale * Math.min(1, PAPER_H / PAPER_W) * .08;
            floor.scale.set(viewW * 4, viewH * 4, 1);
            renderer.render(scene, camera);
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            try { geometry.dispose(); } catch (e) { /* ignore */ }
            try {
                matFront.dispose(); matBack.dispose(); depthMaterial.dispose();
                faceTex.dispose(); grain.dispose(); floorGeometry.dispose(); floorMaterial.dispose();
                dir.shadow.dispose(); renderer.dispose();
                if (renderer.forceContextLoss) renderer.forceContextLoss();
            } catch (e) { /* ignore */ }
        }

        return {
            canvas, geometry, front, back, dir, renderer, floor,
            setGeometry, apply, resize, render, dispose,
            refreshTexture: () => { faceTex.needsUpdate = true; },
            setFit: (v) => { fitScale = Math.max(1, v); sheet.scale.setScalar(fitScale); },
            setShiftY: (v) => { shiftY = v; },
            fitScale: () => fitScale,
            currentGeo: () => currentGeo
        };
    }

    let overlay = null, stage = null, glCanvas = null, shadowCanvas = null;
    let overlayKit = null, fallbackCtx = null;
    let state = null, frame = 0, last = 0, destroyed = false;
    let view = { w: 0, h: 0, dpr: 1, fit: PAPER_W };
    let current = null, anchor = null, onToggle = null;
    let activeSettings = null;

    function fitScaleFor(w, h) {
        return PAPER_W * Math.min(1, Math.max(1, w - 48) / PAPER_W, Math.max(1, h - 48) / PAPER_H);
    }

    function measure() {
        view.w = Math.max(1, overlay.clientWidth || window.innerWidth);
        view.h = Math.max(1, overlay.clientHeight || window.innerHeight);
        view.dpr = Math.min(2, window.devicePixelRatio || 1);
        view.fit = fitScaleFor(view.w, view.h);
        if (overlayKit) overlayKit.resize(view.w, view.h, view.dpr);
        else {
            for (const c of [glCanvas, shadowCanvas]) {
                c.width = Math.round(view.w * view.dpr);
                c.height = Math.round(view.h * view.dpr);
            }
        }
    }

    function draw() {
        if (destroyed || !state) return;
        const p = clamp(state.p, 0, 1);
        if (overlayKit) {
            overlayKit.render(p, 1);
            return;
        }
        // 没有 WebGL 时降级：一张会缩放摊开的纸
        if (fallbackCtx && face) {
            const ctx = fallbackCtx;
            ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
            ctx.clearRect(0, 0, view.w, view.h);
            const k = view.fit * (.48 + p * .52);
            ctx.drawImage(face, view.w / 2 - PAPER_W / 2 * k, view.h / 2 - PAPER_H / 2 * k, PAPER_W * k, PAPER_H * k);
        }
    }

    function tick(time) {
        frame = 0;
        if (destroyed || !state) return;
        const dt = Math.min(.032, (time - (last || time - 16)) / 1000);
        last = time;
        let moving = false;
        if (reduced()) { state.p = state.target; state.v = 0; }
        else {
            const s = activeSettings || DEFAULTS;
            const omega = 8 / Math.max(.08, s.releaseDuration);
            const steps = 4, h = dt / steps;
            for (let j = 0; j < steps; j++) {
                state.v += ((state.target - state.p) * omega * omega - 2 * omega * state.v) * h;
                state.p += state.v * h;
            }
            if (Math.abs(state.p - state.target) < .0002 && Math.abs(state.v) < .002) { state.p = state.target; state.v = 0; }
            else moving = true;
        }
        state.p = clamp(state.p, 0, 1);
        draw();
        if (moving) frame = requestAnimationFrame(tick);
        else last = 0;
    }

    function wake() { if (!frame && !destroyed) frame = requestAnimationFrame(tick); }

    function setTarget(next) {
        if (!state) return;
        state.target = next;
        if (reduced()) { state.p = next; state.v = 0; draw(); }
        wake();
        if (onToggle) onToggle(next === 1);
    }

    function flipTo(rect, done) {
        if (!stage) return;
        if (!rect) {
            stage.style.transform = 'translate(0px,0px) scale(1)';
            stage.style.opacity = '1';
            if (done) done();
            return;
        }
        const halfW = geo ? geo.halfW : .22, halfH = geo ? geo.halfH : .24;
        const ball = Math.max(40, Math.max(halfW, halfH) * 2 * view.fit);
        const to = {
            x: (rect.left + rect.width / 2) - view.w / 2,
            y: (rect.top + rect.height / 2) - view.h / 2,
            s: clamp((rect.width || 54) / ball, .12, .9)
        };
        const from = { x: 0, y: 0, s: 1 };
        if (reduced() || !window.gsap) {
            stage.style.transform = 'translate(' + from.x + 'px,' + from.y + 'px) scale(' + from.s + ')';
            stage.style.opacity = '1';
            if (done) done();
            return;
        }
        window.gsap.fromTo(stage, {
            x: to.x, y: to.y, scale: to.s, opacity: 0
        }, {
            x: from.x, y: from.y, scale: from.s, opacity: 1,
            duration: .46, ease: 'back.out(1.5)', onComplete: done
        });
    }

    function release() {
        destroyed = true;
        cancelAnimationFrame(frame);
        frame = 0;
        if (stage && window.gsap && window.gsap.killTweensOf) { try { window.gsap.killTweensOf(stage); } catch (e) { /* ignore */ } }
        if (overlayKit) { try { overlayKit.dispose(); } catch (e) { /* ignore */ } }
        overlayKit = null; fallbackCtx = null;
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('resize', onResize);
        if (overlay) overlay.remove();
        overlay = stage = glCanvas = shadowCanvas = null;
        state = null;
        current = null;
        activeSettings = null;
        onToggle = null;
    }

    function hitPaper(e) {
        if (!stage) return false;
        const r = stage.getBoundingClientRect();
        if (!r.width || !r.height) return true;
        const p = clamp(state.p, 0, 1);
        const lx = (e.clientX - r.left) * view.w / r.width;
        const ly = (e.clientY - r.top) * view.h / r.height;
        const bx = geo ? geo.halfW : .22, by = geo ? geo.halfH : .24;
        const hw = (bx + (.5 - bx) * p) * view.fit + 16;
        const hh = (by + (PAPER_H / PAPER_W * .5 - by) * p) * view.fit + 16;
        return Math.abs(lx - view.w / 2) <= hw && Math.abs(ly - view.h / 2) <= hh;
    }

    function open(opts) {
        const o = opts || {};
        if (overlay) close({ immediate: true });
        const s = o.settings ? normSettings(o.settings) : readSettings();
        activeSettings = s;
        ensureGeometry(s);
        current = { text: String(o.text || ''), style: STYLES[o.style] ? o.style : 'note', font: String(o.font || '') };
        anchor = o.anchorRect || null;
        onToggle = typeof o.onToggle === 'function' ? o.onToggle : null;
        paintFace(current.style, current.text, current.font);

        destroyed = false;
        overlay = document.createElement('div');
        overlay.id = 'crumple-paper-overlay';
        overlay.innerHTML = '<div class="cp-stage">' +
            '<canvas class="cp-shadow" aria-hidden="true"></canvas>' +
            '<canvas class="cp-gl" aria-hidden="true"></canvas>' +
            '</div>';
        document.body.appendChild(overlay);
        stage = overlay.querySelector('.cp-stage');
        shadowCanvas = overlay.querySelector('.cp-shadow');
        glCanvas = overlay.querySelector('.cp-gl');

        overlayKit = makePaperKit(glCanvas, face);
        if (overlayKit) {
            overlayKit.setGeometry(geo);
            overlayKit.apply(s);
        }
        if (!overlayKit) {
            fallbackCtx = glCanvas.getContext('2d');
        }

        state = { p: 0, v: 0, target: 0 };
        measure();
        draw();
        flipTo(anchor);
        overlay.addEventListener('click', (e) => {
            // 点在纸上：摊开/揉回去；点在纸外的空白：直接收起回聊天
            if (hitPaper(e)) setTarget(state.target ? 0 : 1);
            else close();
        });
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', onResize);
        if (!overlayKit) wake();
        return true;
    }

    function onResize() {
        if (!overlay) return;
        measure();
        draw();
    }

    function onKey(e) { if (e.key === 'Escape') close(); }

    function close(opts) {
        const o = opts || {};
        if (!overlay) return;
        window.removeEventListener('resize', onResize);
        const done = () => { if (overlay) release(); };
        if (o.immediate || !anchor) { done(); return; }
        // 不重置 p：让它一边飞回气泡一边真的被揉回去
        setTarget(0);
        const rect = anchor;
        if (stage && window.gsap && window.gsap.killTweensOf) { try { window.gsap.killTweensOf(stage); } catch (e) { /* ignore */ } }
        const halfW = geo ? geo.halfW : .22, halfH = geo ? geo.halfH : .24;
        const ball = Math.max(40, Math.max(halfW, halfH) * 2 * view.fit);
        const to = {
            x: (rect.left + rect.width / 2) - view.w / 2,
            y: (rect.top + rect.height / 2) - view.h / 2,
            s: clamp((rect.width || 54) / ball, .12, .9)
        };
        if (!reduced() && window.gsap) {
            window.gsap.to(stage, { x: to.x, y: to.y, scale: to.s, opacity: 0, duration: .46, ease: 'power3.in', onComplete: done });
        } else {
            if (stage) stage.style.opacity = '0';
            done();
            return;
        }
        window.setTimeout(done, 900);
    }

/* ---------- 内嵌预览（美化 App → 纸团设置） ---------- */
    let previewController = null;
    function mountPreview(host, opts) {
        if (!host) return null;
        if (previewController) { try { previewController.destroy(); } catch (e) { /* ignore */ } previewController = null; }
        const o = opts || {};
        const wrap = document.createElement('div');
        wrap.className = 'cp-preview';
        wrap.innerHTML = '<div class="cp-preview-stage">' +
            '<canvas class="cp-preview-shadow" aria-hidden="true"></canvas>' +
            '<canvas class="cp-preview-gl" aria-hidden="true"></canvas>' +
            '</div>';
        host.appendChild(wrap);
        const shadowEl = wrap.querySelector('.cp-preview-shadow');
        const glEl = wrap.querySelector('.cp-preview-gl');
        const surface = makeFaceSurface();
        let styleKey = STYLES[o.style] ? o.style : 'note';
        let font = String(o.font || STYLES[styleKey].font);
        let text = String(o.text || '');
        paintFaceOn(surface, styleKey, text, font);

        let pSettings = normSettings(o.settings || readSettings());
        let pGeo = cachedGeometry(pSettings);
        let pKit = makePaperKit(glEl, surface.canvas);
        if (pKit) { pKit.setGeometry(pGeo); pKit.apply(pSettings); }
        let pDestroyed = false, pRaf = 0, pLast = 0;
        const pst = { p: 0, v: 0, target: 0 };
        const pv = { w: 0, h: 0, dpr: 1, fit: 150, shift: 21 };
        let pFallback = pKit ? null : shadowEl.getContext('2d');

        function pResize() {
            if (pDestroyed) return;
            const w = host.clientWidth, h = host.clientHeight;
            if (!w || !h) return;
            pv.w = w; pv.h = h; pv.dpr = Math.min(2, window.devicePixelRatio || 1);
            // 预留底部提示条：可用高度 = h - 46，居中上移 21px；纸团态放大 1.8×，平铺刚好完整露出
            pv.fit = Math.min((w - 24) / PAPER_W, (h - 46) / PAPER_H) * PAPER_W;
            pv.shift = 21;
            if (pKit) {
                pKit.resize(w, h, pv.dpr);
                pKit.setFit(pv.fit);
                pKit.setShiftY(pv.shift);
            } else if (pFallback) {
                shadowEl.width = Math.round(w * pv.dpr);
                shadowEl.height = Math.round(h * pv.dpr);
            }
            pDraw();
        }
        function pScaleMul() {
            const q = clamp(pst.p, 0, 1);
            const want = 1 + .8 * (1 - q);
            // 揉皱程度/折痕密度把纸团撑大时，限制放大倍数，避免预览里纸团顶出画框
            const g = pKit && pKit.currentGeo ? pKit.currentGeo() : pGeo;
            const half = g ? Math.max(g.halfW, g.halfH) : .22;
            const avail = Math.min(pv.w / 2 - 8, (pv.h - 42) / 2 - 6);
            const maxMul = pv.fit > 0 ? avail / Math.max(1, half * pv.fit) : want;
            return Math.min(want, Math.max(1, maxMul));
        }
        function pDraw() {
            if (pDestroyed || !pv.w || !pv.h) return;
            const q = clamp(pst.p, 0, 1);
            if (pKit) {
                pKit.render(q, pScaleMul());
                return;
            }
            if (!pFallback) return;
            const ctx = pFallback;
            ctx.setTransform(pv.dpr, 0, 0, pv.dpr, 0, 0);
            ctx.clearRect(0, 0, pv.w, pv.h);
            const k = pv.fit * (.48 + .52 * q);
            const cy = (pv.h - 42) / 2;
            ctx.drawImage(surface.canvas, pv.w / 2 - PAPER_W / 2 * k, cy - PAPER_H / 2 * k, PAPER_W * k, PAPER_H * k);
        }
        function pWake() { if (!pRaf && !pDestroyed) pRaf = requestAnimationFrame(pTick); }
        function pTick(time) {
            pRaf = 0;
            if (pDestroyed) return;
            if (!wrap.isConnected) { destroy(); return; }
            const dt = Math.min(.032, (time - (pLast || time - 16)) / 1000);
            pLast = time;
            let moving = false;
            if (reduced()) { pst.p = pst.target; pst.v = 0; }
            else {
                const omega = 8 / Math.max(.08, pSettings.releaseDuration);
                const steps = 4, h = dt / steps;
                for (let j = 0; j < steps; j++) {
                    pst.v += ((pst.target - pst.p) * omega * omega - 2 * omega * pst.v) * h;
                    pst.p += pst.v * h;
                }
                if (Math.abs(pst.p - pst.target) < .0002 && Math.abs(pst.v) < .002) { pst.p = pst.target; pst.v = 0; }
                else moving = true;
            }
            pst.p = clamp(pst.p, 0, 1);
            pDraw();
            if (moving) pRaf = requestAnimationFrame(pTick);
            else pLast = 0;
        }
        wrap.addEventListener('click', (e) => {
            e.stopPropagation();
            pst.target = pst.target ? 0 : 1;
            if (reduced()) { pst.p = pst.target; pst.v = 0; pDraw(); }
            pWake();
            if (typeof o.onToggle === 'function') o.onToggle(pst.target === 1);
        });
        const ro = window.ResizeObserver ? new ResizeObserver(() => { pResize(); }) : null;
        if (ro) ro.observe(host);

        function update(nextSettings) {
            pSettings = normSettings(nextSettings || pSettings);
            const g = cachedGeometry(pSettings);
            if (pKit) {
                if (g !== pGeo) { pGeo = g; pKit.setGeometry(g); }
                pKit.apply(pSettings);
            }
            if (!pv.w) pResize(); else pDraw();
        }
        function setContent(nextText, nextStyle, nextFont) {
            text = String(nextText || '');
            if (nextStyle && STYLES[nextStyle]) styleKey = nextStyle;
            if (nextFont !== undefined) font = String(nextFont || '');
            paintFaceOn(surface, styleKey, text, font || STYLES[styleKey].font);
            if (pKit) pKit.refreshTexture();
            pDraw();
        }
        function toggle() {
            pst.target = pst.target ? 0 : 1;
            if (reduced()) { pst.p = pst.target; pst.v = 0; pDraw(); }
            pWake();
        }
        function destroy() {
            if (pDestroyed) return;
            pDestroyed = true;
            cancelAnimationFrame(pRaf);
            if (ro) ro.disconnect();
            if (pKit) { try { pKit.dispose(); } catch (e) { /* ignore */ } pKit = null; }
            pFallback = null;
            if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            if (previewController === ctl) previewController = null;
        }
        const ctl = {
            update, setContent, toggle, destroy,
            resize: () => { pResize(); },
            isFlat: () => pst.target === 1,
            settings: () => pSettings
        };
        previewController = ctl;
        requestAnimationFrame(() => { pResize(); pDraw(); });
        return ctl;
    }

    // idlePreload
    function idlePreload() {
        if (geo) return;
        try { ensureGeometry(readSettings()); } catch (err) { console.warn('[CrumplePaper] 预生成揉纸几何失败：', err); }
    }
    if (window.requestIdleCallback) window.requestIdleCallback(idlePreload, { timeout: 1800 });
    else window.setTimeout(idlePreload, 900);

    window.CrumplePaper = {
        styles: STYLES,
        defaults: DEFAULTS,
        getSettings: readSettings,
        saveSettings,
        resetSettings,
        open,
        close,
        toggle: () => setTarget(state && state.target ? 0 : 1),
        isOpen: () => Boolean(overlay),
        prepare: ensureGeometry,
        paintFace,
        mountPreview
    };

})();
