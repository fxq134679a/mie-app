// ===================================================================
// engawa.js — 檐廊（engawa）v3 · 独立 App
// 原型：engawa-mcp（MIT，晚晚 @tsuru0805）
// 十五件工具 → 这座檐廊上的十几件小事：诗、画、天文图、论文、历史上的今天、
// 书架、爱好角、今晚的天空、读网页、阅读记录。
// 纯前端：iPhone（WKWebView）里直接跑，不依赖本机 Python 服务。
// ===================================================================

(function () {
    'use strict';

    const SCREEN = 'engawa-screen';
    const $ = (s, r) => (r || document).querySelector(s);
    const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
    const RAD = Math.PI / 180;
    const DAY = 86400000;
    const DATA = window.ENGAWA_DATA || { art: [], poems: [], shelf: [] };
    const HIST = window.ENGAWA_HISTORY || {};

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function norm360(x) { x %= 360; return x < 0 ? x + 360 : x; }
    function pad2(n) { return (n < 10 ? '0' : '') + n; }
    function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
    function clock(mins) {
        if (mins == null || isNaN(mins)) return '—';
        mins = Math.round(((mins % 1440) + 1440) % 1440);
        return pad2(Math.floor(mins / 60)) + ':' + pad2(mins % 60);
    }
    function toast(msg) {
        if (typeof window.showToast === 'function') { window.showToast(msg); return; }
        let el = $('#eg-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'eg-toast';
            el.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:99999;' +
                'background:rgba(20,17,14,.92);color:#f6efe0;font-size:calc(12.5px * var(--app-font-scale, 1));padding:9px 16px;border-radius:20px;' +
                'max-width:76vw;text-align:center;line-height:1.5;transition:opacity .25s;font-family:-apple-system,sans-serif';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.style.opacity = '1';
        clearTimeout(el._t);
        el._t = setTimeout(() => { el.style.opacity = '0'; }, 2000);
    }

    // ---------------- 设置 ----------------
    const SET_KEY = 'engawa.v3.settings';
    const DEFAULTS = {
        lat: 26.265,
        lon: 117.638,
        place: '三明',
        relay: '',            // 中转：https://your.worker.dev/?url=
        arxiv: 'cs.AI',
        remember: true,
        lantern: true
    };
    function loadSettings() {
        try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); }
        catch (e) { return Object.assign({}, DEFAULTS); }
    }
    function saveSettings() {
        try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) { /* 隐私模式 */ }
    }
    let S = loadSettings();

    // 每份檐廊自己的每日顺序（不含任何身份信息）
    function seed() {
        let v = localStorage.getItem('engawa.v3.seed');
        if (!v) { v = String(Math.floor(Math.random() * 1e9)); localStorage.setItem('engawa.v3.seed', v); }
        return parseInt(v, 10) || 1;
    }
    function hash(str) {
        let h = 2166136261;
        const s = String(str);
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        return Math.abs(h);
    }
    function daySeed(tag) {
        return hash(ymd(new Date()) + ':' + seed() + ':' + (tag || ''));
    }

    // ---------------- 缓存 ----------------
    function cacheGet(key, ttl) {
        try {
            const o = JSON.parse(localStorage.getItem('engawa.v3.c.' + key) || 'null');
            if (!o || (ttl && Date.now() - o.t > ttl)) return null;
            return o.v;
        } catch (e) { return null; }
    }
    function cacheSet(key, v) {
        try { localStorage.setItem('engawa.v3.c.' + key, JSON.stringify({ t: Date.now(), v: v })); }
        catch (e) { /* 满了就算 */ }
    }

    // ---------------- 网络 ----------------
    // 直连 → 中转。上游没有 CORS 头时只能靠中转（我的 → 中转）。
    function relayUrl(url) {
        if (!S.relay) return '';
        const base = S.relay.trim();
        if (base.indexOf('{url}') >= 0) return base.replace('{url}', encodeURIComponent(url));
        return base + (base.indexOf('?') >= 0 ? '' : '?') + 'url=' + encodeURIComponent(url);
    }

    function timeoutSignal(ms) {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), ms);
        return { signal: ctl.signal, done: () => clearTimeout(t) };
    }

    async function req(url, opt) {
        opt = opt || {};
        const s = timeoutSignal(opt.timeout || 15000);
        try {
            const res = await fetch(url, {
                signal: s.signal,
                headers: opt.headers || {},
                credentials: 'omit',
                cache: 'no-cache'
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return await res.text();
        } finally { s.done(); }
    }

    async function getText(url, opt) {
        opt = opt || {};
        const tries = [url];
        const relay = relayUrl(url);
        if (relay) tries.push(relay);
        let last = null;
        for (const u of tries) {
            try { return await req(u, opt); }
            catch (e) { last = e; }
        }
        throw last || new Error('取不到');
    }

    async function getJSON(url, opt) {
        const txt = await getText(url, opt);
        try { return JSON.parse(txt); }
        catch (e) { throw new Error('回来的不是 JSON'); }
    }

    // ---------------- 阅读记录 ----------------
    const READS_KEY = 'engawa.v3.reads';
    function readsAll() {
        try { return JSON.parse(localStorage.getItem(READS_KEY) || '[]') || []; }
        catch (e) { return []; }
    }
    function readBefore(url) {
        if (!S.remember) return '';
        const now = new Date(); now.setHours(0, 0, 0, 0);
        const hit = readsAll().filter(r => r.u === url)[0];
        if (!hit) return '';
        const d = new Date(hit.t);
        return d < now ? pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) : '';
    }
    function markRead(url, title, site) {
        if (!S.remember) return;
        try {
            const list = readsAll().filter(r => r.u !== url);
            list.unshift({ u: url, t: Date.now(), title: title || '', site: site || '' });
            const cut = Date.now() - 180 * DAY;
            localStorage.setItem(READS_KEY, JSON.stringify(list.filter(r => r.t > cut).slice(0, 2000)));
        } catch (e) { /* 满了就算 */ }
    }
    function readsCount() { return readsAll().length; }
    function readsClear() { try { localStorage.removeItem(READS_KEY); } catch (e) { } }


    // ---------------- 解析与天文（沿用 v2 的算法）----------------
    function meta(xml, tag) {
        const el = xml.getElementsByTagName(tag)[0] || xml.getElementsByTagNameNS('*', tag)[0];
        return el ? (el.textContent || '').trim() : '';
    }
    function stripHtml(s) {
        if (!s) return '';
        const d = document.createElement('div');
        d.innerHTML = s;
        $$('script,style', d).forEach(n => n.remove());
        return (d.textContent || '').replace(/\s+/g, ' ').trim();
    }
    function prettyDate(s) {
        if (!s) return '';
        const d = new Date(s);
        if (isNaN(d.getTime())) return '';
        return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    }

    // Atom / RSS 通用解析
    function parseFeed(text) {
        const doc = new DOMParser().parseFromString(text, 'text/xml');
        if (doc.querySelector('parsererror')) throw new Error('不是能读的 feed');
        const isAtom = doc.querySelector('feed') != null;
        const nodes = $$(isAtom ? 'entry' : 'item', doc);
        return nodes.map(n => {
            const linkEl = n.querySelector('link');
            let link = '';
            if (linkEl) link = linkEl.getAttribute('href') || linkEl.textContent || '';
            const title = (n.querySelector('title') ? n.querySelector('title').textContent : '').trim();
            const date = (n.querySelector('published, updated, pubDate, dc\\:date') || {}).textContent || '';
            let desc = '';
            const dEl = n.querySelector('summary, description, content');
            if (dEl) desc = stripHtml(dEl.textContent || '');
            const author = (n.querySelector('author name, author, dc\\:creator') || {}).textContent || '';
            return { title: title, link: link.trim(), date: date, desc: desc, author: (author || '').trim() };
        }).filter(x => x.title);
    }

    // 简易正文提取：找段落最多的容器
    function extractArticle(html) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        $$('script,style,noscript,iframe,svg,form,nav,header,footer,aside,.nav,.menu,.sidebar,.comment,.ad,.advert', doc).forEach(n => n.remove());
        const title = (doc.querySelector('meta[property="og:title"]') || {}).content
            || (doc.querySelector('title') ? doc.querySelector('title').textContent : '') || '';
        let best = null, bestLen = 0;
        $$('article, main, .article, .post, .content, #content, .entry-content, div', doc).forEach(el => {
            const ps = $$(':scope > p', el);
            const len = ps.reduce((a, p) => a + (p.textContent || '').length, 0);
            if (ps.length >= 2 && len > bestLen) { best = el; bestLen = len; }
        });
        if (!best) best = doc.body;
        const paras = $$('p, h2, h3, blockquote', best)
            .map(p => ({ tag: p.tagName.toLowerCase(), text: (p.textContent || '').replace(/\s+/g, ' ').trim() }))
            .filter(p => p.text.length > 1 && p.text.length < 2000);
        const img = doc.querySelector('meta[property="og:image"]');
        return {
            title: title.trim(),
            paras: paras,
            image: img ? img.content : '',
            site: location.hostname
        };
    }

    // ---------------- 天文 ----------------
    function julian(date) { return date.getTime() / DAY + 2440587.5; }

    function sunLongitude(jd) {
        // 低精度太阳黄经（SunCalc 同源公式），误差约 0.01°
        const d = jd - 2451545;
        const M = (357.5291 + 0.98560028 * d) * RAD;
        const C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
        const P = 102.9372 * RAD;
        return norm360((M + C + P + Math.PI) / RAD);
    }

    function obliquity(jd) {
        const T = (jd - 2451545) / 36525;
        const e = 23 + (26 + (21.448 - 46.815 * T - 0.00059 * T * T + 0.001813 * T * T * T) / 60) / 60;
        const om = 125.04 - 1934.136 * T;
        return e + 0.00256 * Math.cos(om * RAD);
    }

    function sunEq(jd) {
        const T = (jd - 2451545) / 36525;
        const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
        const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
        const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
        const eps = obliquity(jd) * RAD;
        const lam = sunLongitude(jd) * RAD;
        const decl = Math.asin(Math.sin(eps) * Math.sin(lam)) / RAD;
        const y = Math.pow(Math.tan(eps / 2), 2);
        const eot = (4 / RAD) * (
            y * Math.sin(2 * L0 * RAD)
            - 2 * e * Math.sin(M * RAD)
            + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD)
            - 0.5 * y * y * Math.sin(4 * L0 * RAD)
            - 1.25 * e * e * Math.sin(2 * M * RAD)
        );
        return { decl: decl, eot: eot };
    }

    function sunTimes(date, lat, lon) {
        const p = sunEq(julian(date));
        const cosH = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(p.decl * RAD))
            - Math.tan(lat * RAD) * Math.tan(p.decl * RAD);
        if (cosH > 1 || cosH < -1) return null;
        const H = Math.acos(cosH) / RAD;
        const tzMin = -date.getTimezoneOffset();
        const solarNoon = 720 - 4 * lon - p.eot + tzMin;
        return { rise: solarNoon - 4 * H, set: solarNoon + 4 * H, decl: p.decl };
    }

    function moonPos(jd) {
        const d = jd - 2451543.5;
        const N = norm360(125.1228 - 0.0529538083 * d);
        const inc = 5.1454;
        const w = norm360(318.0634 + 0.1643573223 * d);
        const a = 60.2666, e = 0.054900;
        const M = norm360(115.3654 + 13.0649929509 * d);
        let E = M + (180 / Math.PI) * e * Math.sin(M * RAD) * (1 + e * Math.cos(M * RAD));
        for (let k = 0; k < 4; k++) {
            E = E - (E - (180 / Math.PI) * e * Math.sin(E * RAD) - M) / (1 - e * Math.cos(E * RAD));
        }
        const xv = a * (Math.cos(E * RAD) - e);
        const yv = a * Math.sqrt(1 - e * e) * Math.sin(E * RAD);
        const v = Math.atan2(yv, xv) / RAD;
        const r = Math.sqrt(xv * xv + yv * yv);
        let x = r * (Math.cos(N * RAD) * Math.cos((v + w) * RAD) - Math.sin(N * RAD) * Math.sin((v + w) * RAD) * Math.cos(inc * RAD));
        let y = r * (Math.sin(N * RAD) * Math.cos((v + w) * RAD) + Math.cos(N * RAD) * Math.sin((v + w) * RAD) * Math.cos(inc * RAD));
        let z = r * (Math.sin((v + w) * RAD) * Math.sin(inc * RAD));
        let lon = Math.atan2(y, x) / RAD;
        let lat = Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD;

        const Ms = norm360(356.0470 + 0.9856002585 * d);
        const Mm = norm360(115.3654 + 13.0649929509 * d);
        const D = norm360(297.8502 + 445267.1115 * d);
        const F = norm360(93.2721 + 483202.0175 * d);
        lon += -1.274 * Math.sin((Mm - 2 * D) * RAD)
            + 0.658 * Math.sin(2 * D * RAD)
            - 0.186 * Math.sin(Ms * RAD)
            - 0.059 * Math.sin((2 * Mm - 2 * D) * RAD)
            - 0.057 * Math.sin((Mm - 2 * D + Ms) * RAD)
            + 0.053 * Math.sin((Mm + 2 * D) * RAD)
            + 0.046 * Math.sin((2 * D - Ms) * RAD)
            + 0.041 * Math.sin((Mm - Ms) * RAD)
            - 0.035 * Math.sin(D * RAD)
            - 0.031 * Math.sin((Mm + Ms) * RAD)
            - 0.015 * Math.sin((2 * F - 2 * D) * RAD)
            + 0.011 * Math.sin((Mm - 4 * D) * RAD);
        lat += -0.173 * Math.sin((F - 2 * D) * RAD)
            - 0.055 * Math.sin((Mm - F - 2 * D) * RAD)
            - 0.046 * Math.sin((Mm + F - 2 * D) * RAD)
            + 0.033 * Math.sin((F + 2 * D) * RAD)
            + 0.017 * Math.sin((2 * Mm + F) * RAD);
        lon = norm360(lon);

        const eps = obliquity(jd) * RAD;
        const l = lon * RAD, b = lat * RAD;
        const ra = Math.atan2(Math.sin(l) * Math.cos(eps) - Math.tan(b) * Math.sin(eps), Math.cos(l)) / RAD;
        const dec = Math.asin(Math.sin(b) * Math.cos(eps) + Math.cos(b) * Math.sin(eps) * Math.sin(l)) / RAD;
        return { lon: lon, lat: lat, ra: norm360(ra), dec: dec, dist: r };
    }

    function gmst0(jd) {
        // 世界时 0 点时的恒星时（度）。必须用当天 0h UT，不能把一天里的小数带进去
        const jd0 = Math.floor(jd - 0.5) + 0.5;
        const d = jd0 - 2451543.5;
        return norm360(280.460 + 0.9856474 * d + 180);
    }

    function moonAltitude(date, lat, lon) {
        const jd = julian(date);
        const m = moonPos(jd);
        const d = jd - 2451543.5;
        const ut = (date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600) * 15.04107;
        const lst = norm360(gmst0(jd) + ut + lon);
        const H = (lst - m.ra) * RAD;
        const alt = Math.asin(Math.sin(lat * RAD) * Math.sin(m.dec * RAD)
            + Math.cos(lat * RAD) * Math.cos(m.dec * RAD) * Math.cos(H)) / RAD;
        // 视差 + 折射的粗略修正：月亮在地平线附近看起来比几何位置高约 0.95°
        return alt + 0.95 * Math.cos(alt * RAD);
    }

    function moonRiseSet(base, lat, lon) {
        const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0);
        let prev = moonAltitude(start, lat, lon);
        let rise = null, set = null;
        for (let i = 1; i <= 144; i++) {
            const t = new Date(start.getTime() + i * 10 * 60000);
            const alt = moonAltitude(t, lat, lon);
            if (prev < 0 && alt >= 0 && rise == null) rise = refineAlt(start.getTime() + (i - 1) * 600000, t.getTime(), lat, lon, false);
            if (prev >= 0 && alt < 0 && set == null) set = refineAlt(start.getTime() + (i - 1) * 600000, t.getTime(), lat, lon, true);
            prev = alt;
            if (rise != null && set != null) break;
        }
        const local = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
        return { rise: rise ? local(rise) : null, set: set ? local(set) : null };
    }

    function refineAlt(a, b, lat, lon, down) {
        for (let i = 0; i < 18; i++) {
            const m = (a + b) / 2;
            const alt = moonAltitude(new Date(m), lat, lon);
            if ((alt >= 0) !== down) b = m; else a = m;
        }
        return Math.round((a + b) / 2);
    }

    const TERMS = ['春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露',
        '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒', '立春', '雨水', '惊蛰'];

    function solarTerm(date) {
        const jd = julian(date);
        const lon = sunLongitude(jd);
        const idx = Math.floor(lon / 15) % 24;
        // 找到这个节气交节的那一刻：往前 20 天里，太阳黄经跨过 idx*15 时
        const idxAt = (t) => Math.floor(sunLongitude(julian(t)) / 15) % 24;
        let lo = date.getTime() - 20 * DAY, hi = date.getTime();
        if (idxAt(new Date(lo)) === idx) {
            // 这 20 天都在同一个节气里（罕见），退化成按天算
            lo = date.getTime() - 1 * DAY;
        }
        for (let i = 0; i < 36; i++) {
            const mid = (lo + hi) / 2;
            if (idxAt(new Date(mid)) === idx) hi = mid; else lo = mid;
        }
        const days = Math.max(1, Math.floor((date.getTime() - hi) / DAY) + 1);
        return { name: TERMS[idx], days: days };
    }

    function moonName(phase) {
        const p = ((phase % 1) + 1) % 1;
        if (p < 0.033 || p > 0.967) return '新月';
        if (p < 0.216) return '娥眉月';
        if (p < 0.283) return '上弦月';
        if (p < 0.466) return '盈凸月';
        if (p < 0.534) return '满月';
        if (p < 0.716) return '亏凸月';
        if (p < 0.783) return '下弦月';
        return '残月';
    }

    function nightLength(sky) {
        if (sky.sunrise == null || sky.sunset == null) return '—';
        let mins = 1440 - (sky.sunset - sky.sunrise);
        mins = Math.round(mins);
        if (mins < 0) mins += 1440;
        const h = Math.floor(mins / 60), m = mins % 60;
        return h + ' 小时' + (m ? ' ' + m + ' 分' : '');
    }

    function skyData() {
        const now = new Date();
        const jd = julian(now);
        const sunLon = sunLongitude(jd);
        const m = moonPos(jd);
        let elong = norm360(m.lon - sunLon);
        const phase = elong / 360;              // 0 新月，0.5 满月
        const illum = (1 - Math.cos(elong * RAD)) / 2;
        const st = sunTimes(now, S.lat, S.lon) || {};
        const ms = moonRiseSet(now, S.lat, S.lon);
        return {
            phase: phase,
            illum: illum,
            name: moonName(phase),
            age: phase * 29.530588853,
            sunrise: st.rise,
            sunset: st.set,
            moonrise: ms.rise,
            moonset: ms.set,
            term: solarTerm(now)
        };
    }

    // 月相画布：逐像素算明暗界线，比贴 emoji 体面
    function drawMoon(canvas, phase, illum) {
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const css = canvas.clientWidth || 96;
        canvas.width = css * dpr;
        canvas.height = css * dpr;
        const ctx = canvas.getContext('2d');
        const R = canvas.width / 2 - 2 * dpr;
        const cx = canvas.width / 2, cy = canvas.height / 2;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const theta = phase * Math.PI * 2;
        // 新月时太阳在月亮背后：光线方向 (0,0,-1) 才是「看不见」
        const lx = Math.sin(theta), lz = -Math.cos(theta);

        const img = ctx.createImageData(canvas.width, canvas.height);
        const data = img.data;
        // 固定的环形山：位置在单位圆里，亮面上才看得见
        const craters = [
            [-0.28, -0.34, 0.16, 0.10], [0.22, -0.18, 0.12, 0.08], [0.06, 0.30, 0.18, 0.09],
            [-0.40, 0.18, 0.11, 0.07], [0.36, 0.34, 0.10, 0.07], [-0.06, -0.06, 0.22, 0.045],
            [0.12, 0.06, 0.08, 0.05], [-0.18, 0.02, 0.07, 0.045], [0.30, -0.42, 0.07, 0.05]
        ];
        for (let y = 0; y < canvas.height; y++) {
            for (let x = 0; x < canvas.width; x++) {
                const nx = (x - cx) / R, ny = (y - cy) / R;
                const d2 = nx * nx + ny * ny;
                if (d2 > 1) continue;
                const nz = Math.sqrt(1 - d2);
                let lit = nx * lx + nz * lz;
                lit = Math.max(0, Math.min(1, lit * 1.6));
                let shade = 1;
                for (let c = 0; c < craters.length; c++) {
                    const dx = nx - craters[c][0], dy = ny - craters[c][1];
                    const q = (dx * dx + dy * dy) / (craters[c][2] * craters[c][2]);
                    if (q < 1) shade -= craters[c][3] * (1 - q) * (1 - q);
                }
                const limb = 0.82 + 0.18 * nz;
                const a = Math.pow(lit, 0.55) * shade * limb;
                const i = (y * canvas.width + x) * 4;
                data[i] = 255;
                data[i + 1] = 246;
                data[i + 2] = 224;
                data[i + 3] = Math.round(255 * Math.max(0, a));
            }
        }
        ctx.putImageData(img, 0, 0);

        // 暗面：一点点地球反照，让圆盘还是圆的；再描一圈极淡的边
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,238,210,0.045)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,214,0.14)';
        ctx.lineWidth = Math.max(1, dpr * 0.7);
        ctx.stroke();
    }

    // =================================================================
    // 内容：诗 / 画 / 天文图 / 论文 / 历史上的今天 / 书架 / 爱好
    // =================================================================

    // ---- 诗：同一天同一句；换一句才换 ----
    let poemShift = 0;
    function localPoem(i) {
        const list = DATA.poems || [];
        if (!list.length) return { text: '檐廊上还没有句子。', author: '', title: '' };
        return list[((daySeed('poem') + i) % list.length + list.length) % list.length];
    }
    async function loadPoem(force) {
        const key = 'poem.' + ymd(new Date());
        if (!force) {
            const c = cacheGet(key, 40 * 3600e3);
            if (c) return c;
        }
        try {
            const js = await getJSON('https://v1.jinrishici.com/all.json', { timeout: 9000 });
            const p = { text: (js.content || '').trim(), author: js.author || '', title: js.origin || '', live: true };
            if (p.text) { cacheSet(key, p); return p; }
        } catch (e) { /* 落到本地 */ }
        const p = Object.assign({ live: false }, localPoem(poemShift));
        cacheSet(key, p);
        return p;
    }

    // ---- 画：本地 1200 幅 CC0，按日期定种子 ----
    function artOf(offset) {
        const list = DATA.art || [];
        if (!list.length) return null;
        const i = ((daySeed('art') + (offset || 0) * 137) % list.length + list.length) % list.length;
        return list[i];
    }

    // ---- 天文图：NASA Science 的 WordPress 接口（有 CORS，不用 key）----
    const APOD_API = 'https://science.nasa.gov/wp-json/wp/v2/image-article';
    function apodDate(slug) {
        const m = /^apod-(\d{4})-([a-z]+)-(\d{1,2})-/.exec(slug || '');
        if (!m) return null;
        const MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july',
            'august', 'september', 'october', 'november', 'december'];
        const mi = MON.indexOf(m[2]);
        if (mi < 0) return null;
        return m[1] + '-' + pad2(mi + 1) + '-' + pad2(parseInt(m[3], 10));
    }
    function parseApod(post) {
        const day = apodDate(post.slug || '');
        if (!day) return null;
        const rawTitle = (post.title && (post.title.rendered || post.title)) || '';
        const titleEl = document.createElement('div');
        titleEl.innerHTML = String(rawTitle);
        let title = (titleEl.textContent || '').trim();
        title = title.replace(/^APOD:\s*\d{4}\s+[A-Za-z]+\s+\d{1,2}\s*[–—:-]\s*/i, '').trim();
        const html = (post.content && (post.content.rendered || post.content)) || '';
        let img = '';
        const m = /<img[^>]+src="([^"]+)"/i.exec(html);
        if (m) img = m[1];
        if (!img) {
            const m2 = /https:\/\/[^"')\s]+\/cds\/apod\/[^"')\s]+/i.exec(html);
            if (m2) img = m2[0];
        }
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        // 正文：取最长的一段 <p>，避开页面的导航/归档清单
        const ps = $$('p', tmp).map(p => (p.textContent || '').replace(/\s+/g, ' ').trim())
            .filter(t => t.length > 80);
        let text = ps.sort((a, b) => b.length - a.length)[0] || '';
        if (!text) text = (tmp.textContent || '').replace(/\s+/g, ' ').trim();
        text = text.replace(/^APOD:\s*\d{4}\s+[A-Za-z]+\s+\d{1,2}[^.]*\.\s*/i, '');
        text = text.replace(/(Tomorrow['’]s Picture:|Tomorrow:|Follow APOD:)[\s\S]*$/i, '').trim();
        return { date: day, title: title, img: img, text: text.slice(0, 900), link: post.link || '' };
    }
    async function loadApod(force) {
        const key = 'apod.' + ymd(new Date());
        if (!force) {
            const c = cacheGet(key, 6 * 3600e3);
            if (c) return c;
        }
        const url = APOD_API + '?search=' + encodeURIComponent('APOD') +
            '&search_columns%5B%5D=post_title&orderby=date&order=desc&per_page=8' +
            '&_fields=date,slug,link,title,content';
        const list = await getJSON(url, { timeout: 18000 });
        if (!Array.isArray(list) || !list.length) throw new Error('NASA 没回内容');
        let best = null;
        for (const post of list) {
            const rec = parseApod(post);
            if (!rec) continue;
            if (!best) best = rec;
            if (rec.date === ymd(new Date()) || rec.date === ymd(new Date(Date.now() - DAY))) { best = rec; break; }
        }
        if (!best || !best.img) throw new Error('今天的图还没出来');
        cacheSet(key, best);
        return best;
    }

    // ---- 论文：arXiv 有中转就直读，没有就 OpenAlex（带 CORS）----
    const ARXIV_CATS = [
        ['cs.AI', '人工智能'], ['cs.CL', '语言'], ['cs.LG', '机器学习'],
        ['cs.CV', '视觉'], ['math.OC', '运筹'], ['physics.gen-ph', '物理'],
        ['q-bio.NC', '神经科学'], ['econ.GN', '经济']
    ];
    async function loadPapers(force) {
        const cat = S.arxiv || 'cs.AI';
        const key = 'papers.' + cat + '.' + ymd(new Date());
        if (!force) {
            const c = cacheGet(key, 5 * 3600e3);
            if (c) return c;
        }
        // 1) arXiv（要中转）
        if (S.relay) {
            try {
                const q = 'http://export.arxiv.org/api/query?search_query=cat:' + encodeURIComponent(cat) +
                    '&sortBy=submittedDate&sortOrder=descending&max_results=6';
                const xml = await getText(q, { timeout: 20000 });
                const items = parseFeed(xml).slice(0, 6).map(it => ({
                    title: (it.title || '').replace(/\s+/g, ' '),
                    link: it.link,
                    meta: [it.date ? prettyDate(it.date) : '', (it.author || '').split('\n')[0]].filter(Boolean).join(' · '),
                    text: it.desc || ''
                }));
                if (items.length) { cacheSet(key, items); return items; }
            } catch (e) { /* 落到 OpenAlex */ }
        }
        // 2) OpenAlex：按学科领域取最近发表
        const FIELD = {
            'cs.AI': 17, 'cs.CL': 17, 'cs.LG': 17, 'cs.CV': 17,
            'math.OC': 26, 'physics.gen-ph': 33, 'q-bio.NC': 28, 'econ.GN': 20
        };
        const fid = FIELD[cat] || 17;
        const since = ymd(new Date(Date.now() - 7 * DAY));
        const j = await getJSON('https://api.openalex.org/works?filter=from_publication_date:' + since +
            ',to_publication_date:' + ymd(new Date()) + ',primary_topic.field.id:' + fid +
            '&sort=publication_date:desc&per-page=6', { timeout: 16000 });
        const items = (j.results || []).map(w => {
            const inv = w.abstract_inverted_index || null;
            let abs = '';
            if (inv) {
                const arr = [];
                Object.keys(inv).forEach(word => inv[word].forEach(pos => { arr[pos] = word; }));
                abs = arr.filter(Boolean).join(' ').slice(0, 900);
            }
            const doi = w.doi ? String(w.doi).replace('https://doi.org/', '') : '';
            return {
                title: w.display_name || w.title || '',
                link: doi ? 'https://doi.org/' + doi : (w.id || ''),
                meta: [w.publication_date || '', ((w.authorships || [])[0] || {}).author ? w.authorships[0].author.display_name : ''].filter(Boolean).join(' · '),
                text: abs
            };
        }).filter(x => x.title);
        if (!items.length) throw new Error('今天还没收到新的');
        cacheSet(key, items);
        return items;
    }

    // ---- 历史上的今天：本地全年数据（维基百科来源）----
    function historyOf(offset) {
        const d = new Date();
        const key = (d.getMonth() + 1) + '-' + d.getDate();
        const arr = HIST[key] || [];
        if (!arr.length) return [];
        const start = (daySeed('hist') + (offset || 0) * 3) % arr.length;
        const out = [];
        for (let i = 0; i < Math.min(6, arr.length); i++) out.push(arr[(start + i) % arr.length]);
        return out;
    }

    // ---- 书架 ----
    function shelfAll() { return (DATA.shelf || []).slice(); }
    function shelfById(id) { return shelfAll().filter(x => x.id === id)[0]; }
    function userShelf() {
        try { return JSON.parse(localStorage.getItem('engawa.v3.shelf') || '[]') || []; }
        catch (e) { return []; }
    }
    function saveUserShelf(list) {
        try { localStorage.setItem('engawa.v3.shelf', JSON.stringify(list)); } catch (e) { }
    }
    async function shelfFeed(id, force) {
        const src = shelfById(id) || userShelf().filter(x => x.id === id)[0];
        if (!src) throw new Error('没有这一架');
        const key = 'feed.' + id;
        if (!force) {
            const c = cacheGet(key, 4 * 3600e3);
            if (c && c.length) return c;
        }
        if (!S.relay) throw new Error('接上中转才能刷新');
        const xml = await getText(src.url, { timeout: 22000 });
        const items = parseFeed(xml).slice(0, 12).map(it => ({
            title: it.title, link: it.link, date: prettyDate(it.date), desc: it.desc
        }));
        if (!items.length) throw new Error('这一架今天没回东西');
        cacheSet(key, items);
        return items;
    }

    // ---- 爱好角 ----
    function hobbies() {
        try { return JSON.parse(localStorage.getItem('engawa.v3.hobbies') || '[]') || []; }
        catch (e) { return []; }
    }
    function saveHobbies(list) {
        try { localStorage.setItem('engawa.v3.hobbies', JSON.stringify(list)); } catch (e) { }
    }
    function normTitle(t) {
        return String(t || '').toLowerCase().replace(/[\s\p{P}]/gu, '').slice(0, 18);
    }
    async function loadHobby(force) {
        const list = hobbies();
        if (!list.length) return [];
        const key = 'hobby.' + ymd(new Date());
        if (!force) {
            const c = cacheGet(key, 3 * 3600e3);
            if (c && c.length) return c;
        }
        if (!S.relay) throw new Error('爱好角要接中转');
        const out = [];
        for (const h of list) {
            try {
                const u = 'https://www.bing.com/news/search?q=' + encodeURIComponent(h) + '&format=RSS';
                const xml = await getText(u, { timeout: 18000 });
                const items = parseFeed(xml).slice(0, 5).map(it => ({
                    title: it.title, link: it.link, date: prettyDate(it.date), hobby: h
                }));
                out.push({ hobby: h, items: items, error: '' });
            } catch (e) {
                out.push({ hobby: h, items: [], error: e.message || '没抓到' });
            }
        }
        // 同一件事只出现一次
        const seen = {};
        out.forEach(g => {
            g.items = g.items.filter(it => {
                const k = normTitle(it.title);
                if (seen[k]) { seen[k].also = (seen[k].also || 0) + 1; return false; }
                seen[k] = it; return true;
            });
        });
        cacheSet(key, out);
        return out;
    }

    // =================================================================
    // 视图
    // =================================================================
    const V = { tab: 'porch', shelfTag: 'all', artShift: 0, histShift: 0, apod: null, poem: null };

    function screenEl() { return document.getElementById(SCREEN); }
    function slot(key) { return $('[data-slot="' + key + '"]', screenEl()); }

    function starsBg(el, n, size) {
        const arr = [];
        for (let i = 0; i < n; i++) {
            const x = (Math.random() * 100).toFixed(2), y = (Math.random() * 100).toFixed(2);
            const o = (0.25 + Math.random() * 0.6).toFixed(2);
            arr.push('radial-gradient(' + size + 'px ' + size + 'px at ' + x + '% ' + y + '%, rgba(255,248,232,' + o + ') 0%, rgba(255,248,232,0) 100%)');
        }
        el.style.backgroundImage = arr.join(',');
    }

    function ready() {
        const el = screenEl();
        if (!el || el.dataset.egReady) return el;
        el.dataset.egReady = '1';
        const st = $('.eg-bg-stars', el);
        if (st) starsBg(st, 80, 1.3);
        return el;
    }

    // ---------- 檐廊 ----------
    function renderPorch() {
        const page = $('#eg-page');
        if (!page) return;
        const now = new Date();
        const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][now.getDay()];
        const sky = skyData();
        page.innerHTML =
            '<section class="eg-day">' +
                '<div class="eg-day-week">' + now.getFullYear() + ' · ' + week + '</div>' +
                '<div class="eg-day-big">' + (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日' +
                    '<em>' + esc(sky.term.name) + '</em></div>' +
                '<div class="eg-day-term"><b>' + esc(S.place || '这里') + '</b><i>·</i>夜长 ' + nightLength(sky) +
                    '<i>·</i>月龄 ' + (sky.age || 0).toFixed(1) + ' 天</div>' +
                '<div class="eg-moon-row">' +
                    '<canvas class="eg-moon-canvas" id="eg-moon-canvas"></canvas>' +
                    '<div class="eg-moon-info">' +
                        '<div class="eg-moon-name">' + esc(sky.name) + ' · ' + Math.round(sky.illum * 100) + '%</div>' +
                        '<div class="eg-moon-sub">月亮现在这个样子</div>' +
                        '<div class="eg-moon-times">' +
                            '<div>月出<b>' + clock(sky.moonrise) + '</b></div>' +
                            '<div>月落<b>' + clock(sky.moonset) + '</b></div>' +
                            '<div>日落<b>' + clock(sky.sunset) + '</b></div>' +
                            '<div>日出<b>' + clock(sky.sunrise) + '</b></div>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
                '<div class="eg-planets" id="eg-planets"></div>' +
            '</section>' +

            card('poem', '今日一诗 · POEM', '<button class="eg-more" data-act="poem-next">换一句</button>') +
            card('art', '今日一画 · ART', '<button class="eg-more" data-act="art-next">换一幅</button>') +
            card('apod', '今夜天文图 · SKY', '<button class="eg-more" data-act="apod-open">说明</button>') +
            card('papers', '最近的论文 · PAPERS', '<button class="eg-more" data-act="papers-more">换方向</button>') +
            card('history', '历史上的今天 · ON THIS DAY', '<button class="eg-more" data-act="hist-next">换一批</button>') +
            '<div class="eg-foot">檐廊 · ENGAWA<br>不搜，只是看看</div>';

        requestAnimationFrame(() => {
            const cv = $('#eg-moon-canvas');
            if (cv) { cv.width = 148; cv.height = 148; drawMoon(cv, sky.phase, sky.illum); }
        });
        observeCards();
        loadPlanets();
        fillPoem();
        fillArt();
        fillApod();
        fillPapers();
        fillHistory();
    }

    function card(key, kicker, extra) {
        return '<article class="eg-card" data-card="' + key + '">' +
            '<div class="eg-card-head"><span class="eg-kicker">' + kicker + '</span>' + (extra || '') + '</div>' +
            '<div class="eg-slot" data-slot="' + key + '">' +
                '<div class="eg-sk"></div><div class="eg-sk" style="width:72%"></div>' +
            '</div></article>';
    }

    function observeCards() {
        const root = $('#eg-scroll');
        if (!('IntersectionObserver' in window)) { $$('.eg-card').forEach(c => c.classList.add('eg-in')); return; }
        const io = new IntersectionObserver(es => {
            es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('eg-in'); io.unobserve(e.target); } });
        }, { root: root, threshold: 0.04 });
        $$('#eg-page .eg-card').forEach(c => io.observe(c));
    }

    function note(key, text, act, actLabel) {
        const el = slot(key);
        if (!el) return;
        el.innerHTML = '<div class="eg-note">' + text + (act ? ' <button class="eg-retry" data-act="' + act + '">' + (actLabel || '再试') + '</button>' : '') + '</div>';
    }

    // 诗
    async function fillPoem(force) {
        const el = slot('poem');
        if (!el) return;
        if (force) el.innerHTML = '<div class="eg-sk"></div><div class="eg-sk" style="width:60%"></div>';
        try {
            const p = await loadPoem(force);
            V.poem = p;
            const lines = (p.text || '').replace(/[。！？；]\s*/g, m => m + '\n').replace(/\n+$/, '');
            el.innerHTML =
                '<div class="eg-poem-lines eg-tap" data-act="poem-full">' + esc(lines) + '</div>' +
                '<div class="eg-poem-from"><span class="eg-seal">檐</span><span>' + esc(p.author || '佚名') +
                    (p.title ? '《' + esc(String(p.title).split('/')[0].trim()) + '》' : '') + '</span></div>' +
                (p.live ? '' : '<div class="eg-poem-full" id="eg-poem-full"></div>');
            const full = $('#eg-poem-full');
            if (full && p.text) full.textContent = p.text;
        } catch (e) {
            note('poem', '这句没取到：' + esc(e.message), 'poem-next');
        }
    }

    // 画
    function fillArt() {
        const el = slot('art');
        if (!el) return;
        const a = artOf(V.artShift);
        if (!a) { note('art', '画还没装进来。'); return; }
        el.innerHTML =
            '<div class="eg-art" data-act="art-view">' +
                '<img src="' + esc(a.i) + '" alt="' + esc(a.t) + '" loading="lazy" referrerpolicy="no-referrer">' +
                '<div class="eg-art-cap"><b>' + esc(a.t || '无题') + '</b>' +
                    '<span>' + esc([a.a, a.d].filter(Boolean).join(' · ') || '佚名') + '</span></div>' +
            '</div>' +
            '<div class="eg-art-meta"><span>' + esc(a.m || '') + '</span>' +
                '<span data-act="art-about">看介绍</span></div>' +
            (a.about ? '<div class="eg-art-note">' + esc(a.about.slice(0, 140)) + (a.about.length > 140 ? '…' : '') + '</div>' : '');
        const img = $('img', el);
        if (img) img.addEventListener('error', () => {
            img.style.display = 'none';
            const box = $('.eg-art', el);
            if (box) box.style.minHeight = '150px';
            note('art', '这幅画今天没加载出来。可以换一幅。', 'art-next');
        }, { once: true });
    }

    // 天文图
    async function fillApod(force) {
        const el = slot('apod');
        if (!el) return;
        if (force) el.innerHTML = '<div class="eg-sk"></div><div class="eg-sk" style="width:66%"></div>';
        try {
            const a = await loadApod(force);
            V.apod = a;
            el.innerHTML =
                '<div class="eg-art" data-act="apod-view">' +
                    '<img src="' + esc(a.img) + '" alt="' + esc(a.title) + '" loading="lazy" referrerpolicy="no-referrer">' +
                    '<div class="eg-art-cap"><b>' + esc(a.title || '无题') + '</b><span>' + esc(a.date) + '</span></div>' +
                '</div>' +
                (a.text ? '<div class="eg-art-note">' + esc(a.text.slice(0, 150)) + (a.text.length > 150 ? '…' : '') + '</div>' : '');
        } catch (e) {
            note('apod', 'NASA 那边今晚没给图：' + esc(e.message), 'apod-retry');
        }
    }

    // 论文
    async function fillPapers(force) {
        const el = slot('papers');
        if (!el) return;
        if (force) el.innerHTML = '<div class="eg-sk"></div><div class="eg-sk" style="width:78%"></div>';
        try {
            const items = await loadPapers(force);
            el.innerHTML = '<div class="eg-list">' + items.map((it, i) =>
                '<div class="eg-row" data-act="paper-open" data-i="' + i + '">' +
                    '<div class="eg-row-i">' + pad2(i + 1) + '</div>' +
                    '<div class="eg-row-b"><div class="eg-row-t">' + esc(it.title) + '</div>' +
                        '<div class="eg-row-m">' + esc(it.meta || '') + '</div></div>' +
                '</div>').join('') + '</div>';
            V.papers = items;
        } catch (e) {
            note('papers', '论文这边没接上：' + esc(e.message), 'papers-retry');
        }
    }

    // 历史
    function fillHistory() {
        const el = slot('history');
        if (!el) return;
        const items = historyOf(V.histShift);
        if (!items.length) { note('history', '今天这一页空着。'); return; }
        el.innerHTML = '<div class="eg-list">' + items.map((it, i) =>
            '<div class="eg-row" data-act="hist-open" data-i="' + i + '">' +
                '<div class="eg-row-y">' + esc(it.y) + '</div>' +
                '<div class="eg-row-b"><div class="eg-row-t">' + esc(it.t) + '</div></div>' +
            '</div>').join('') + '</div>';
        V.hist = items;
    }

    // 行星（最好有，取不到就不占地方）
    async function loadPlanets() {
        const box = $('#eg-planets');
        if (!box) return;
        let list = cacheGet('planets.' + ymd(new Date()), 3 * 3600e3);
        if (!list) {
            try {
                const j = await getJSON('https://api.visibleplanets.dev/v3?latitude=' + S.lat + '&longitude=' + S.lon, { timeout: 9000 });
                const CN = { Mercury: '水星', Venus: '金星', Mars: '火星', Jupiter: '木星', Saturn: '土星' };
                list = (j.data || []).filter(p => p.aboveHorizon && p.nakedEyeObject !== false)
                    .slice(0, 3).map(p => ({ n: CN[p.name] || p.name, a: Math.round(p.altitude), d: dirOf(p.azimuth) }));
                cacheSet('planets.' + ymd(new Date()), list);
            } catch (e) { list = []; }
        }
        if (!list.length) { box.innerHTML = ''; return; }
        box.innerHTML = list.map(p => '<span><i>✦</i>' + esc(p.n) + ' ' + p.a + '° ' + esc(p.d) + '</span>').join('');
    }
    function dirOf(az) {
        const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
        return dirs[Math.round((((az % 360) + 360) % 360) / 45) % 8];
    }

    // ---------- 书架 ----------
    const TAGS = [['all', '全部'], ['science', '科学'], ['ocean', '深海'], ['longform', '长文'],
        ['architecture', '建筑'], ['wonder', '奇闻'], ['hobby', '我的']];
    function renderShelf() {
        const page = $('#eg-page');
        if (!page) return;
        const mine = userShelf();
        const base = shelfAll();
        const filtered = base.filter(s => V.shelfTag === 'all' || (s.tags || []).indexOf(V.shelfTag) >= 0);
        const mineFiltered = mine.filter(s => V.shelfTag === 'all' || V.shelfTag === 'hobby' || (s.tags || []).indexOf(V.shelfTag) >= 0);
        page.innerHTML =
            '<div class="eg-sec-title"><h2>书架</h2><span>' + (base.length + mine.length) + ' 架</span></div>' +
            '<div class="eg-chips">' + TAGS.map(t =>
                '<button class="eg-chip' + (V.shelfTag === t[0] ? ' on' : '') + '" data-act="shelf-tag" data-tag="' + t[0] + '">' + t[1] + '</button>'
            ).join('') + '</div>' +
            (filtered.concat(mineFiltered).map(s => {
                const n = (s.items || []).length;
                return '<div class="eg-src" data-act="shelf-open" data-id="' + esc(s.id) + '">' +
                    '<div class="eg-src-dot' + (n ? '' : ' off') + '"></div>' +
                    '<div class="eg-src-b"><div class="eg-src-t">' + esc(s.title) + '</div>' +
                        '<div class="eg-src-n">' + esc(s.note || s.url) + '</div></div>' +
                    '<div class="eg-src-c">' + (n ? n + ' 条' : '空') + '</div></div>';
            }).join('') || '<div class="eg-note">这一格还空着。</div>') +
            '<div class="eg-hobby-add" style="margin-top:18px">' +
                '<input class="eg-input" id="eg-shelf-url" placeholder="贴一个网站的地址，我帮你找它的 feed">' +
                '<button class="eg-btn-sm" data-act="shelf-add">上架</button>' +
            '</div>' +
            '<div class="eg-note" style="padding:0 4px">内置 24 架随包带来，只读；自己加的随时能撤。刷新内容要接中转。</div>' +
            '<div class="eg-foot">你搭的是一条走廊，不是图书馆</div>';
    }

    // ---------- 爱好 ----------
    function renderHobby() {
        const page = $('#eg-page');
        if (!page) return;
        const list = hobbies();
        page.innerHTML =
            '<div class="eg-sec-title"><h2>爱好角</h2><span>' + list.length + ' 个</span></div>' +
            '<div class="eg-hobby-add">' +
                '<input class="eg-input" id="eg-hobby-input" placeholder="说一个爱好，比如 手冲咖啡">' +
                '<button class="eg-btn-sm" data-act="hobby-add">加上</button>' +
            '</div>' +
            '<div id="eg-hobby-chips">' + (list.length
                ? list.map(h => '<span class="eg-hobby-chip">' + esc(h) + '<b data-act="hobby-del" data-h="' + esc(h) + '">×</b></span>').join('')
                : '<div class="eg-note" style="padding:0 4px 10px">还没挑爱好。加一个，檐廊每天替你看看它有什么新动静。</div>' +
                  '<div class="eg-chips" style="padding:0 0 8px;flex-wrap:wrap">' +
                  ['手冲咖啡', '观鸟', '天文摄影', '陶瓷', '古建筑', '植物', '机械键盘', '深海']
                      .map(h => '<button class="eg-chip" data-act="hobby-pick" data-h="' + h + '">' + h + '</button>').join('') +
                  '</div>') + '</div>' +
            '<div id="eg-hobby-body" style="margin-top:6px"></div>' +
            '<div class="eg-foot">订阅，不是搜索框</div>';
        fillHobby();
    }

    async function fillHobby(force) {
        const box = $('#eg-hobby-body');
        if (!box) return;
        if (!hobbies().length) { box.innerHTML = ''; return; }
        box.innerHTML = '<div class="eg-sk"></div><div class="eg-sk" style="width:70%"></div>';
        try {
            const groups = await loadHobby(force);
            box.innerHTML = groups.map(g =>
                '<div style="margin:16px 4px 6px;font-size:calc(12px * var(--app-font-scale, 1));color:rgba(243,236,221,.55);letter-spacing:.1em">' + esc(g.hobby) + '</div>' +
                (g.error
                    ? '<div class="eg-note" style="padding:0 4px">' + esc(g.error) + '</div>'
                    : (g.items.length
                        ? '<div class="eg-list">' + g.items.map((it, i) =>
                            '<div class="eg-row" data-act="hobby-open" data-g="' + esc(g.hobby) + '" data-i="' + i + '">' +
                                '<div class="eg-row-i">·</div>' +
                                '<div class="eg-row-b"><div class="eg-row-t">' + esc(it.title) + '</div>' +
                                    '<div class="eg-row-m">' + esc(it.date || '') + (it.also ? ' · 另 ' + it.also + ' 家也报了' : '') + '</div></div>' +
                            '</div>').join('') + '</div>'
                        : '<div class="eg-note" style="padding:0 4px">今天没有新的。</div>'))
            ).join('');
            V.hobby = groups;
        } catch (e) {
            box.innerHTML = '<div class="eg-note">' + esc(e.message) + '<br>爱好角的来源要接中转才能抓（我的 → 中转）。</div>';
        }
    }

    // ---------- 我的 ----------
    function renderMe() {
        const page = $('#eg-page');
        if (!page) return;
        page.innerHTML =
            '<div class="eg-sec-title"><h2>这间屋子</h2><span>ENGAWA</span></div>' +
            '<div class="eg-set">' +
                row('我在哪', '<small>决定月出月落和日落</small>',
                    '<input class="eg-set-in" id="eg-set-place" value="' + esc(S.place) + '" placeholder="地名，只是给自己看的">' +
                    '<input class="eg-set-in" id="eg-set-lat" value="' + S.lat + '" placeholder="纬度，比如 26.265">' +
                    '<input class="eg-set-in" id="eg-set-lon" value="' + S.lon + '" placeholder="经度，比如 117.638">' +
                    '<button class="eg-btn" style="margin-top:10px" data-act="save-place">记住这个地方</button>') +
                row('中转', '<small>抓 RSS / arXiv / 爱好资讯要它</small>',
                    '<input class="eg-set-in" id="eg-set-relay" value="' + esc(S.relay) + '" placeholder="https://你的worker.workers.dev/?url=">' +
                    '<button class="eg-btn" style="margin-top:10px" data-act="save-relay">存下中转</button>' +
                    '<div class="eg-note" style="margin-top:8px">项目根目录里带了 <b>engawa-relay.js</b>，粘到 Cloudflare Worker 就能用，免费。不接也能用：诗、画、天文图、论文、历史今天都可以。</div>') +
                row('论文方向', '<small>arXiv 分类</small>',
                    '<div class="eg-chips" style="padding:8px 0 0">' + ARXIV_CATS.map(c =>
                        '<button class="eg-chip' + (S.arxiv === c[0] ? ' on' : '') + '" data-act="set-cat" data-cat="' + c[0] + '">' + c[1] + '</button>'
                    ).join('') + '</div>') +
                row('记得我读过什么', '<small>' + readsCount() + ' 条 · 只存在这台设备</small>',
                    '<div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px">' +
                        '<span style="font-size:calc(12px * var(--app-font-scale, 1));color:rgba(243,236,221,.5)">关掉就不再标「读过」</span>' +
                        '<div class="eg-switch' + (S.remember ? ' on' : '') + '" data-act="toggle-remember"></div></div>' +
                    '<button class="eg-btn" style="margin-top:10px" data-act="clear-reads">清空阅读记录</button>') +
                row('内容来源', '<small>都是免费、免登录的</small>',
                    '<div class="eg-note">画：克利夫兰艺术博物馆 CC0 馆藏（' + (DATA.art || []).length + ' 幅随包带来）<br>' +
                    '诗：今日诗接口 + 本地 ' + (DATA.poems || []).length + ' 句兜底<br>' +
                    '天文图：NASA Science<br>论文：arXiv / OpenAlex<br>历史今天：维基百科（全年 ' + Object.keys(HIST).length + ' 天）<br>' +
                    '檐廊原型：engawa-mcp（MIT，晚晚 @tsuru0805）</div>') +
                row('原来的数据', '<small>v2 的缓存可以清掉</small>',
                    '<button class="eg-btn" style="margin-top:6px" data-act="clear-cache">清缓存（不动书架和爱好）</button>') +
            '</div>' +
            '<div class="eg-foot">半在屋里，半在外面</div>';
    }

    function row(label, sub, body) {
        return '<div class="eg-set-row"><div class="eg-set-lab">' + label + (sub || '') + '</div>' + (body || '') + '</div>';
    }

    function setTab(tab) {
        V.tab = tab;
        const el = screenEl();
        if (!el) return;
        el.dataset.tab = tab;
        $$('.eg-tab', el).forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
        if (tab === 'porch') renderPorch();
        else if (tab === 'shelf') renderShelf();
        else if (tab === 'hobby') renderHobby();
        else renderMe();
        const sc = $('#eg-scroll', el);
        if (sc) sc.scrollTop = 0;
    }

    // =================================================================
    // 交互
    // =================================================================

    // ---------- 阅读器 ----------
    let readerCtx = null;
    async function openReader(item) {
        const r = $('#eg-reader');
        if (!r) return;
        const title = item.title || '檐廊';
        $('#eg-reader-title').textContent = title;
        const body = $('#eg-reader-body');
        body.innerHTML = '<div class="eg-sk"></div><div class="eg-sk" style="width:80%"></div><div class="eg-sk" style="width:64%"></div>';
        r.classList.add('open');
        readerCtx = item;
        body.scrollTop = 0;

        const head = '<h1>' + esc(title) + '</h1>' +
            (item.meta ? '<div class="eg-reader-meta">' + esc(item.meta) + '</div>' : '');
        if (item.text) {
            body.innerHTML = head + String(item.text).split(/\n{1,}/).filter(Boolean)
                .map(p => '<p>' + esc(p) + '</p>').join('');
            if (item.url) markRead(item.url, title, item.meta || '');
            return;
        }
        try {
            const html = await getText(item.url, { timeout: 22000 });
            const art = extractArticle(html, item.url);
            const paras = (art.paras || []).map(p => p.tag === 'h2' || p.tag === 'h3'
                ? '<p><b>' + esc(p.text) + '</b></p>' : '<p>' + esc(p.text) + '</p>').join('');
            if (!paras) throw new Error('这一页没有能读的正文');
            body.innerHTML = head + paras;
            markRead(item.url, title, art.site || '');
        } catch (e) {
            body.innerHTML = head +
                '<div class="eg-note">这一页读不动：' + esc(e.message) + '<br>' +
                '原文地址：' + esc(item.url) + '<br>接上中转能读大多数页面。</div>';
        }
    }
    function closeReader() {
        const r = $('#eg-reader');
        if (r) r.classList.remove('open');
        readerCtx = null;
    }

    // ---------- 抽屉 ----------
    function openSheet(title, sub, html) {
        const m = $('#eg-sheet-mask');
        if (!m) return;
        $('#eg-sheet-title').textContent = title;
        $('#eg-sheet-sub').textContent = sub || '';
        $('#eg-sheet-body').innerHTML = html;
        m.classList.add('open');
    }
    function closeSheet() {
        const m = $('#eg-sheet-mask');
        if (m) m.classList.remove('open');
    }

    // ---------- 大图 ----------
    function openLightbox(src, cap) {
        const lb = $('#eg-lightbox');
        if (!lb) return;
        $('#eg-lightbox-img').src = src;
        $('#eg-lightbox-cap').textContent = cap || '';
        lb.classList.add('open');
    }

    // ---------- 书架某一架 ----------
    async function openShelfSource(id) {
        const src = shelfById(id) || userShelf().filter(x => x.id === id)[0];
        if (!src) return;
        const items = src.items || [];
        openSheet(src.title, (src.tags || []).map(t => ({ science: '科学', ocean: '深海', longform: '长文', architecture: '建筑', wonder: '奇闻', hobby: '爱好' }[t] || t)).join(' · ') || src.url,
            items.length
                ? '<div class="eg-list" style="margin:-4px 0 0">' + items.map((it, i) =>
                    '<div class="eg-row" data-act="shelf-item" data-id="' + esc(id) + '" data-i="' + i + '">' +
                        '<div class="eg-row-i">' + pad2(i + 1) + '</div>' +
                        '<div class="eg-row-b"><div class="eg-row-t">' + esc(it.title) + '</div>' +
                            '<div class="eg-row-m">' + esc(it.date || '') + '</div></div></div>').join('') + '</div>' +
                  '<button class="eg-btn" style="margin-top:12px" data-act="shelf-refresh" data-id="' + esc(id) + '">刷新这一架（需中转）</button>'
                : '<div class="eg-note">这一架这一份檐廊里还是空的。接上中转点刷新，或者去原文站看看。</div>' +
                  '<button class="eg-btn" style="margin-top:12px" data-act="shelf-refresh" data-id="' + esc(id) + '">刷新这一架（需中转）</button>');
    }

    async function refreshShelf(id) {
        const body = $('#eg-sheet-body');
        if (body) body.innerHTML = '<div class="eg-sk"></div><div class="eg-sk" style="width:70%"></div>';
        try {
            const items = await shelfFeed(id, true);
            const src = shelfById(id) || userShelf().filter(x => x.id === id)[0];
            if (src) src.items = items;
            openSheet(src.title, src.url, '<div class="eg-list" style="margin:-4px 0 0">' + items.map((it, i) =>
                '<div class="eg-row" data-act="shelf-item" data-id="' + esc(id) + '" data-i="' + i + '">' +
                    '<div class="eg-row-i">' + pad2(i + 1) + '</div>' +
                    '<div class="eg-row-b"><div class="eg-row-t">' + esc(it.title) + '</div>' +
                        '<div class="eg-row-m">' + esc(it.date || '') + '</div></div></div>').join('') + '</div>');
        } catch (e) {
            toast(e.message || '没刷新成');
        }
    }

    async function addShelfByUrl() {
        const input = $('#eg-shelf-url');
        const raw = (input && input.value || '').trim();
        if (!raw) { toast('先贴个地址'); return; }
        let url = raw;
        if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
        if (!S.relay) { toast('上架要先接中转（我的 → 中转）'); return; }
        toast('找 feed 中…');
        try {
            let feed = '';
            try {
                const html = await getText(url, { timeout: 20000 });
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const link = doc.querySelector('link[rel="alternate"][type="application/rss+xml"],link[rel="alternate"][type="application/atom+xml"]');
                if (link) feed = new URL(link.getAttribute('href'), url).href;
            } catch (e) { /* 猜路径 */ }
            const guesses = ['/feed', '/feed/', '/rss', '/rss.xml', '/atom.xml', '/feed.xml', '/index.xml'];
            const tryList = feed ? [feed] : guesses.map(g => new URL(g, url).href);
            let items = null, okFeed = '';
            for (const f of tryList) {
                try {
                    const xml = await getText(f, { timeout: 18000 });
                    const parsed = parseFeed(xml);
                    if (parsed.length) { items = parsed.slice(0, 12).map(it => ({ title: it.title, link: it.link, date: prettyDate(it.date), desc: it.desc })); okFeed = f; break; }
                } catch (e) { }
            }
            if (!items) throw new Error('没找到能读的 feed');
            const list = userShelf();
            const id = 'u' + hash(okFeed).toString(36);
            list.push({
                id: id, title: new URL(url).hostname.replace(/^www\./, ''), url: okFeed,
                tags: ['hobby'], note: '自己加的', items: items
            });
            saveUserShelf(list);
            if (input) input.value = '';
            toast('上架了，' + items.length + ' 条');
            renderShelf();
        } catch (e) {
            toast('没上成：' + (e.message || '这个站没 feed'));
        }
    }

    function removeShelf(id) {
        const list = userShelf().filter(x => x.id !== id);
        saveUserShelf(list);
        renderShelf();
        toast('撤下了');
    }

    // ---------- 爱好 ----------
    async function addHobby() {
        const input = $('#eg-hobby-input');
        const v = (input && input.value || '').trim();
        if (!v) { toast('说一个爱好'); return; }
        const list = hobbies();
        if (list.indexOf(v) >= 0) { toast('已经在里面了'); return; }
        if (!S.relay) {
            list.push(v); saveHobbies(list);
            if (input) input.value = '';
            toast('先记下了。接上中转后就开始替你看');
            renderHobby();
            return;
        }
        toast('试着抓一次…');
        try {
            const xml = await getText('https://www.bing.com/news/search?q=' + encodeURIComponent(v) + '&format=RSS', { timeout: 18000 });
            const items = parseFeed(xml);
            if (!items.length) throw new Error('这个词没抓到新闻');
            list.push(v);
            saveHobbies(list);
            if (input) input.value = '';
            toast('加上了，抓到 ' + items.length + ' 条');
            renderHobby();
        } catch (e) {
            toast('没加成：' + (e.message || '抓不到'));
        }
    }

    // ---------- 设置 ----------
    function savePlace() {
        const place = ($('#eg-set-place') || {}).value || '';
        const lat = parseFloat(($('#eg-set-lat') || {}).value);
        const lon = parseFloat(($('#eg-set-lon') || {}).value);
        if (isFinite(lat) && isFinite(lon)) { S.lat = lat; S.lon = lon; }
        S.place = place.trim() || '这里';
        saveSettings();
        toast('记住了：' + S.place);
        renderMe();
    }

    // ---------- 绑定 ----------
    function bind() {
        const el = screenEl();
        if (!el) return;

        el.addEventListener('click', ev => {
            const t = ev.target.closest('[data-act],[data-tab]');
            if (!t || !el.contains(t)) return;
            const act = t.dataset.act;

            if (t.dataset.tab) { setTab(t.dataset.tab); return; }

            switch (act) {
                // 檐廊
                case 'poem-next': poemShift++; fillPoem(true); break;
                case 'poem-full': {
                    const f = $('#eg-poem-full');
                    if (f) f.classList.toggle('open');
                    break;
                }
                case 'art-next': V.artShift++; fillArt(); break;
                case 'art-view': {
                    const a = artOf(V.artShift);
                    if (a) openLightbox(a.i, (a.t || '') + '\n' + [a.a, a.d, a.m].filter(Boolean).join(' · '));
                    break;
                }
                case 'art-about': {
                    const a = artOf(V.artShift);
                    if (!a) break;
                    openSheet(a.t || '一幅画', [a.a, a.d, a.m].filter(Boolean).join(' · '), 
                        (a.about ? '<div class="eg-note" style="font-size:calc(13px * var(--app-font-scale, 1));line-height:1.9;color:#3a332b">' + esc(a.about) + '</div>' : '<div class="eg-note">馆里没给这段的介绍。</div>') +
                        '<button class="eg-btn" style="margin-top:14px" data-act="art-source" data-u="' + esc(a.u) + '">去博物馆看原件</button>');
                    break;
                }
                case 'art-source': openReader({ title: '克利夫兰艺术博物馆', url: t.dataset.u }); closeSheet(); break;
                case 'apod-open': {
                    const a = V.apod;
                    if (!a) { fillApod(true); break; }
                    openSheet(a.title || '今夜天文图', a.date, '<div class="eg-note" style="font-size:calc(13px * var(--app-font-scale, 1));line-height:1.9;color:#3a332b">' +
                        esc(a.text || 'NASA 今天没写说明。') + '</div>' +
                        '<button class="eg-btn" style="margin-top:14px" data-act="apod-source" data-u="' + esc(a.link) + '">去 NASA 看</button>');
                    break;
                }
                case 'apod-retry': fillApod(true); break;
                case 'apod-view': {
                    const a = V.apod;
                    if (a) openLightbox(a.img, a.title + '\n' + a.date);
                    break;
                }
                case 'paper-open': {
                    const it = (V.papers || [])[parseInt(t.dataset.i, 10)];
                    if (it) openReader({ title: it.title, url: it.link, text: it.text, meta: it.meta });
                    break;
                }
                case 'papers-more': {
                    const i = ARXIV_CATS.findIndex(c => c[0] === (S.arxiv || 'cs.AI'));
                    const next = ARXIV_CATS[(i + 1) % ARXIV_CATS.length];
                    S.arxiv = next[0]; saveSettings();
                    fillPapers(true);
                    toast('换成：' + next[1]);
                    break;
                }
                case 'papers-retry': fillPapers(true); break;
                case 'hist-open': {
                    const it = (V.hist || [])[parseInt(t.dataset.i, 10)];
                    if (it) openSheet(it.y + ' 年', '历史上的今天', '<div class="eg-note" style="font-size:calc(13.5px * var(--app-font-scale, 1));line-height:1.95;color:#3a332b">' + esc(it.t) + '</div>');
                    break;
                }
                case 'hist-next': V.histShift++; fillHistory(); break;

                // 书架
                case 'shelf-tag': V.shelfTag = t.dataset.tag; renderShelf(); break;
                case 'shelf-open': openShelfSource(t.dataset.id); break;
                case 'shelf-refresh': refreshShelf(t.dataset.id); break;
                case 'shelf-add': addShelfByUrl(); break;
                case 'shelf-item': {
                    const src = shelfById(t.dataset.id) || userShelf().filter(x => x.id === t.dataset.id)[0];
                    const it = src && (src.items || [])[parseInt(t.dataset.i, 10)];
                    if (it) { closeSheet(); openReader({ title: it.title, url: it.link, text: it.desc, meta: (src.title + ' · ' + (it.date || '')) }); }
                    break;
                }

                // 爱好
                case 'hobby-add': addHobby(); break;
                case 'hobby-pick': {
                    const inp = $('#eg-hobby-input');
                    if (inp) inp.value = t.dataset.h;
                    addHobby();
                    break;
                }
                case 'hobby-del': {
                    const h = t.dataset.h;
                    saveHobbies(hobbies().filter(x => x !== h));
                    renderHobby();
                    break;
                }
                case 'hobby-open': {
                    const g = (V.hobby || []).filter(x => x.hobby === t.dataset.g)[0];
                    const it = g && g.items[parseInt(t.dataset.i, 10)];
                    if (it) openReader({ title: it.title, url: it.link, meta: g.hobby + ' · ' + (it.date || '') });
                    break;
                }

                // 我的
                case 'save-place': savePlace(); break;
                case 'save-relay': {
                    S.relay = (($('#eg-set-relay') || {}).value || '').trim();
                    saveSettings();
                    toast(S.relay ? '中转接上了' : '中转清掉了');
                    renderMe();
                    break;
                }
                case 'set-cat': S.arxiv = t.dataset.cat; saveSettings(); renderMe(); break;
                case 'toggle-remember': S.remember = !S.remember; saveSettings(); renderMe(); break;
                case 'clear-reads': readsClear(); toast('阅读记录清空了'); renderMe(); break;
                case 'clear-cache': {
                    Object.keys(localStorage).filter(k => k.indexOf('engawa.v3.c.') === 0 || k.indexOf('engawa_c_') === 0)
                        .forEach(k => localStorage.removeItem(k));
                    toast('缓存清了');
                    break;
                }
                default: break;
            }
        });

        // 关阅读器 / 抽屉 / 大图
        el.addEventListener('click', ev => {
            if (ev.target.closest('.eg-reader-back')) { closeReader(); return; }
            if (ev.target.id === 'eg-sheet-mask') { closeSheet(); return; }
            if (ev.target.id === 'eg-lightbox') { $('#eg-lightbox').classList.remove('open'); return; }
        });

        // 底部工具栏
        $$('.eg-tab', el).forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

        // 右上角：这一页的说明
        const more = $('#eg-more-btn', el);
        if (more) more.addEventListener('click', () => {
            openSheet('檐廊', 'engawa · 一个给 agent 坐的地方', 
                '<div class="eg-note" style="font-size:calc(13px * var(--app-font-scale, 1));line-height:1.95;color:#3a332b">' +
                '日本房子里，正屋和院子之间有一条走廊。不完全在屋里，不完全在外面。<br><br>' +
                '这里每天放几件小事：一句应景的诗、一幅 CC0 的画、一张天文图、几篇新论文、历史上的今天。' +
                '书架和爱好角是你自己挑的，它不知道你挑的是什么，只是每天去看看。<br><br>' +
                '没有搜索框。逛 ≠ 搜。<br><br>' +
                '原型：engawa-mcp（MIT，晚晚 @tsuru0805）</div>');
        });

        // 回主屏（沿用全局的 data-target）
        $$('[data-target]', el).forEach(b => b.addEventListener('click', e => {
            const id = b.dataset.target;
            if (typeof window.switchScreen === 'function') { e.preventDefault(); window.switchScreen(id); }
        }));
    }

    // =================================================================
    // 兼容旧接口（桌面图标、外部调用）
    // =================================================================
    window.EngawaMCP = window.EngawaMCP || {};
    window.EngawaMCP.openPorch = function (tab) {
        ready();
        if (typeof window.switchScreen === 'function') window.switchScreen(SCREEN);
        setTab(tab || 'porch');
    };
    window.EngawaMCP.reload = function () { setTab(V.tab); };
    window.EngawaMCP.skyTonight = async function () {
        const s = skyData();
        return {
            ok: true, moon_phase: s.name, moon_illumination: Math.round(s.illum * 100) + '%',
            moonrise: clock(s.moonrise), moonset: clock(s.moonset),
            sunset: clock(s.sunset), sunrise: clock(s.sunrise), term: s.term.name
        };
    };
    window.EngawaMCP.dailyPoem = async function () {
        const p = await loadPoem(false);
        return { ok: true, sentence: p.text, author: p.author, title: p.title };
    };
    window.EngawaMCP.dailyArt = async function () {
        const a = artOf(0);
        return a ? { ok: true, title: a.t, artist: a.a, date: a.d, medium: a.m, image_url: a.i, page: a.u } : { ok: false };
    };
    window.EngawaMCP.apod = async function () { return loadApod(false); };
    window.EngawaMCP.papers = async function () { return loadPapers(false); };
    window.EngawaMCP.history = function () { return historyOf(0); };
    window.EngawaMCP.shelf = function () { return shelfAll().concat(userShelf()).map(s => ({ id: s.id, title: s.title, url: s.url, tags: s.tags })); };
    window.EngawaMCP.read = async function (url) { await openReader({ title: url, url: url }); };
    window.EngawaMCP.debugMoon = function () {
        const now = new Date();
        const jd = julian(now);
        const m = moonPos(jd);
        const sl = sunLongitude(jd);
        return { elong: norm360(m.lon - sl).toFixed(2), phase: (norm360(m.lon - sl) / 360).toFixed(3) };
    };

    // =================================================================
    // 启动
    // =================================================================
    function boot() {
        const el = ready();
        if (!el) { console.warn('[檐廊] 骨架没找到'); return; }
        bind();
        if (el.classList.contains('active')) setTab('porch');
        new MutationObserver(() => {
            if (el.classList.contains('active') && !$('#eg-page').dataset.rendered) setTab(V.tab || 'porch');
        }).observe(el, { attributes: true, attributeFilter: ['class'] });
        if (location.hash === '#engawa') setTimeout(() => { if (typeof window.switchScreen === 'function') window.switchScreen(SCREEN); }, 400);
        console.log('✅ 檐廊（engawa v3）已就绪');
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
