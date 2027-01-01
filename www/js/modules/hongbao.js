// --- 红包样式 / 私聊红包（发红包页 · 红包卡片 · 拆红包详情） ---
// 6 套竖版红包样式；角色设置「专属 → 红包样式」里分别配置 对方 / 好友 / 用户 三种红包样式。
// 私聊里：用户发红包 → 全屏红包页（金额 → 回车 → 密码 → 扣款 → 发出竖版红包卡片）；
// 角色只有在领取（隐藏指令）后才看到金额并显示在卡片上；角色也可以主动发 [hb:金额:留言]。
(function () {
    const STYLES = {
        classic: { id: 'classic', name: '吉伊卡哇' },
        hashbrown: { id: 'hashbrown', name: '薯饼猫猫' },
        lantern: { id: 'lantern', name: '灯笼高挂' },
        koi:     { id: 'koi',     name: '锦鲤送福' },
        poster:  { id: 'poster',  name: '海豹海报' }
    };
    const STYLE_LIST = [STYLES.classic, STYLES.hashbrown, STYLES.lantern, STYLES.koi, STYLES.poster];
    /* 旧版样式 id（已删除）统一回落到默认样式，老存档/老设置不会白屏 */
    const LEGACY_STYLE = { dragon: 'classic', guochao: 'classic', night: 'classic', cute: 'classic', mint: 'classic', firework: 'classic', papercut: 'classic' };
    const CALLI = {
        lantern: { ch: '吉', dy: 93, fs: 84 },
    };
    const DEFAULT_REMARK = '恭喜发财，大吉大利';

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }
    function round2(v) { return Math.round((Number(v) || 0) * 100) / 100; }
    function normStyle(id) { return STYLES[id] ? id : 'classic'; }

    /** 读取样式：user=用户发出的（全局个人红包样式优先）→ 角色设置 → 全局兜底 → 吉伊卡哇；other=好友/对方角色发来的 */
    function resolveStyle(chat, kind) {
        let id = '';
        if (kind === 'user') {
            if (db && STYLES[db.hbStyleUserGlobal]) id = db.hbStyleUserGlobal;
            else if (chat) id = chat.hbStyleUser || '';
        } else {
            if (chat) id = chat.hbStyleFriend || '';
            if (!STYLES[id] && db && STYLES[db.hbStyleFriendGlobal]) id = db.hbStyleFriendGlobal;
        }
        return normStyle(id);
    }

    /** 个人红包样式（我发出的红包都用这一款）：全局设置 → 首个角色的旧设置 → 默认吉伊卡哇 */
    function personalStyleId() {
        if (db && STYLES[db.hbStyleUserGlobal]) return db.hbStyleUserGlobal;
        const first = db && db.characters && db.characters[0];
        if (first && STYLES[first.hbStyleUser]) return first.hbStyleUser;
        return 'classic';
    }
    function setPersonalStyle(styleId) {
        const sid = normStyle(styleId);
        if (db) {
            db.hbStyleUserGlobal = sid;
            try {
                (db.characters || []).forEach(c => { if (c) c.hbStyleUser = sid; });
                (db.groupChats || []).forEach(g => { if (g) g.hbStyleUser = sid; });
            } catch (e) { /* ignore */ }
            if (typeof saveData === 'function') {
                try { const p = saveData(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) { /* ignore */ }
            }
        }
        refreshStyleSettingLabels();
        return sid;
    }
    function refreshStyleSettingLabels() {
        const name = (STYLES[personalStyleId()] || STYLES.classic).name;
        const main = document.getElementById('clb-hb-style-cur');
        if (main && main.textContent !== name) main.textContent = name;
        const cm = document.getElementById('c-hbstyle-cur');
        if (cm && cm.textContent !== name) cm.textContent = name;
    }

    /* ============ 装饰素材（5 套：吉伊卡哇 / 薯饼猫猫 / 吉 / 鱼 / 海豹海报） ============ */
    let _uid = 0;
    function fid(prefix) { return prefix + (++_uid); }

    // 四角星亮点
    function star4(cx, cy, r, color, op) {
        const k = r * 0.28;
        const f = v => Number(v).toFixed(1);
        const d = 'M' + f(cx) + ' ' + f(cy - r) + 'Q' + f(cx + k) + ' ' + f(cy - k) + ' ' + f(cx + r) + ' ' + f(cy) + 'Q' + f(cx + k) + ' ' + f(cy + k) + ' ' + f(cx) + ' ' + f(cy + r) + 'Q' + f(cx - k) + ' ' + f(cy + k) + ' ' + f(cx - r) + ' ' + f(cy) + 'Q' + f(cx - k) + ' ' + f(cy - k) + ' ' + f(cx) + ' ' + f(cy - r) + 'Z';
        return '<path d="' + d + '" fill="' + color + '" opacity="' + op + '"/>';
    }
    // 祥云（线描）
    function cloud(cx, cy, s, color, op) {
        return '<g transform="translate(' + cx + ' ' + cy + ') scale(' + s + ')" fill="none" stroke="' + color + '" stroke-opacity="' + op + '" stroke-width="1.35" stroke-linecap="round"><path d="M-19 3h38c4 0 4-5.4 0-5.8 1.2-4-4-6.6-7.6-3.6C10.6-12.4 4.6-13.8 1.6-11.4-1.2-13.6-6.6-12.4-7.6-7-11.8-9.4-16-6.2-15.6-3.2-19-2.6-19 3-19 3z"/><path d="M-7 -3.6c-.6-3 3.4-4 4-1.2"/></g>';
    }
    // 爱心
    function heart(cx, cy, s, color, op) {
        return '<path transform="translate(' + cx + ' ' + cy + ') scale(' + s + ')" d="M0 4.2C-1.8 2.6-6 0-6-3.4-6-5.6-4.4-7-2.6-7-1.4-7-.4-6.4 0-5.4.4-6.4 1.4-7 2.6-7 4.4-7 6-5.6 6-3.4 6 0 1.8 2.6 0 4.2Z" fill="' + color + '" opacity="' + op + '"/>';
    }
    // 蝴蝶结
    function bow(cx, cy, s, c1, c2) {
        return '<g transform="translate(' + cx + ' ' + cy + ') scale(' + s + ')">' +
            '<ellipse cx="-5.6" cy="0" rx="5.2" ry="4.1" transform="rotate(-18 -5.6 0)" fill="' + c1 + '"/>' +
            '<ellipse cx="5.6" cy="0" rx="5.2" ry="4.1" transform="rotate(18 5.6 0)" fill="' + c1 + '"/>' +
            '<path d="M-2 2.2L-4.8 7M2 2.2L4.8 7" stroke="' + c2 + '" stroke-width="1.5" stroke-linecap="round"/>' +
            '<circle cx="0" cy="0" r="2" fill="' + c2 + '"/></g>';
    }
    // 锦鲤
    function koi(fishTransform, body, fin, eye) {
        let s = '<g transform="' + fishTransform + '">';
        s += '<path d="M0 0C10-10.4 31-10.8 42-1.4 31 8 10 8.4 0 0Z" fill="' + body + '"/>';
        s += '<path d="M42-1.4c8-8.6 15-13 22-15-5 8.2-5 17 0 25.4-7-2.4-14-5.4-22-10.4Z" fill="' + fin + '"/>';
        s += '<path d="M13-7.6C16-15 24-15.4 27-8.6" fill="' + fin + '"/>';
        s += '<path d="M16 5.6c3 4.6 8 5.6 12 4.6" fill="' + fin + '"/>';
        s += '<path d="M15-5.6c3-3.4 8-3.4 11 0M17 0c3-2.4 6-2.4 8 0M15 4.6c3 2.4 7 2.4 10 0" fill="none" stroke="' + eye + '" stroke-opacity=".55" stroke-width=".9"/>';
        s += '<circle cx="8.6" cy="-1.6" r="1.5" fill="' + eye + '"/>';
        s += '</g>';
        return s;
    }

    // 手绘小花
    function flower(cx, cy, r, petal, core) {
        let p = '';
        for (let i = 0; i < 5; i++) {
            const a = (i * 72 - 90) * Math.PI / 180;
            p += '<circle cx="' + (cx + Math.cos(a) * r * 0.6).toFixed(1) + '" cy="' + (cy + Math.sin(a) * r * 0.6).toFixed(1) + '" r="' + (r * 0.48).toFixed(1) + '"/>';
        }
        return '<g fill="' + petal + '">' + p + '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.3).toFixed(1) + '" fill="' + core + '"/></g>';
    }
    // 蓝色线描小鱼（额头印花）
    function lineFish(cx, cy, s, flip) {
        return '<g transform="translate(' + cx + ' ' + cy + ') scale(' + (flip ? -s : s) + ' ' + s + ')"><path d="M-9 0 C-5 -5.4 4 -5.6 9 -1.4 L14 -5 Q12.6 0 14 5 L9 1.4 C4 5.6 -5 5.2 -9 0 Z" fill="#d3ebfa" stroke="#7fbde8" stroke-width="1.5" stroke-linejoin="round"/><circle cx="-4.6" cy="-0.6" r="1" fill="#5d87a6"/></g>';
    }
    // 马卡龙小鱼
    function pastelFish(t, body, fin, eye, stroke) {
        return '<g transform="' + t + '">' +
            '<path d="M13 -5 C21 -15 29 -17 34 -17 C29.4 -10 29.4 0 34 8 C26 6 18 4 11 2 Z" fill="' + fin + '" stroke="' + stroke + '" stroke-width="1.5" stroke-linejoin="round"/>' +
            '<path d="M-20 0 C-16 -12 4 -14 19 -3 C10 8 -4 12 -20 0 Z" fill="' + body + '" stroke="' + stroke + '" stroke-width="1.6" stroke-linejoin="round"/>' +
            '<path d="M-6 -9 C0 -17 10 -16 12 -7" fill="' + fin + '" stroke="' + stroke + '" stroke-width="1.4" stroke-linejoin="round"/>' +
            '<circle cx="-11" cy="-2" r="1.9" fill="' + eye + '"/><circle cx="-11.7" cy="-2.7" r=".75" fill="#fff"/>' +
            '<path d="M-17 2.4 Q-13 5.4 -8.6 3.4" fill="none" stroke="' + stroke + '" stroke-width="1" stroke-linecap="round" opacity=".7"/>' +
            '</g>';
    }
    // 扇贝花边条（底边连续半圆）
    function scallopBand(topY, baseY, r, x0, x1) {
        let d = 'M' + x0 + ' ' + topY + ' H' + x1 + ' V' + baseY;
        let x = x1;
        while (x - r * 2 >= x0 - 0.01) { d += ' a' + r + ' ' + r + ' 0 0 1 ' + (-r * 2) + ' 0'; x -= r * 2; }
        const rem = x - x0;
        if (rem > 0.4) { const rr = rem / 2; d += ' a' + rr + ' ' + rr + ' 0 0 1 ' + (-rem) + ' 0'; }
        d += ' Z';
        return d;
    }

    function decorHTML(styleId) {
        const uid = fid('hb');
        if (styleId === 'classic') {
            return `<img class="hb-bg-art hb-chiikawa-art" src="img/hb_chiikawa.webp" alt="" aria-hidden="true" draggable="false">`;
        }
        if (styleId === 'hashbrown') {
            return `<img class="hb-bg-art hb-hashbrown-art" src="img/hb_hashbrown.webp" alt="" aria-hidden="true" draggable="false">`;
        }
        if (styleId === 'lantern') {
            return `
            <svg class="hb-bg-art" viewBox="0 0 172 214" preserveAspectRatio="none" aria-hidden="true">
                <rect x="4.5" y="4.5" width="163" height="205" rx="11" fill="none" stroke="#f6d489" stroke-opacity=".7" stroke-width="1.2"/>
                <g fill="#ffdc98">
                    <circle cx="22" cy="26" r="1.5"/><circle cx="150" cy="30" r="1.3"/><circle cx="38" cy="178" r="1.2" fill-opacity=".7"/><circle cx="136" cy="170" r="1.4" fill-opacity=".7"/>
                </g>
                ${cloud(34, 186, .72, '#f6d489', .55)}${cloud(142, 182, .62, '#f6d489', .45)}
            </svg>`;
        }
        if (styleId === 'koi') {
            return `<img class="hb-bg-art hb-koi-art" src="img/hb_koi_caishen.webp" alt="" aria-hidden="true" draggable="false">`;
        }
        if (styleId === 'poster') {
            return `
            <svg class="hb-bg-art" viewBox="0 0 172 214" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                    <radialGradient id="${uid}halo" cx="50%" cy="34%" r="62%">
                        <stop offset="0" stop-color="#ffffff" stop-opacity=".92"/>
                        <stop offset=".62" stop-color="#ffffff" stop-opacity=".42"/>
                        <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
                    </radialGradient>
                    <radialGradient id="${uid}bub" cx="35%" cy="30%" r="75%">
                        <stop offset="0" stop-color="#ffffff" stop-opacity=".65"/>
                        <stop offset=".55" stop-color="#ffffff" stop-opacity=".12"/>
                        <stop offset="1" stop-color="#ffffff" stop-opacity=".35"/>
                    </radialGradient>
                </defs>
                <rect width="172" height="214" fill="url(#${uid}halo)"/>
                <g fill="url(#${uid}bub)" stroke="#ffffff" stroke-width=".9" opacity=".9">
                    <circle cx="20" cy="118" r="6"/><circle cx="154" cy="128" r="5"/><circle cx="14" cy="168" r="4"/><circle cx="158" cy="176" r="4.5"/><circle cx="150" cy="96" r="3.4"/>
                </g>
                ${star4(140, 112, 4.2, '#ffffff', .95)}${star4(16, 142, 3.4, '#ffffff', .9)}${star4(156, 158, 3, '#ffffff', .85)}
                <g fill="#8fc6f2" fill-opacity=".7">
                    <circle cx="128" cy="122" r="1.2"/><circle cx="32" cy="156" r="1.3"/><circle cx="148" cy="192" r="1.1"/><circle cx="22" cy="188" r="1"/>
                </g>
            </svg>`;
        }
                return '';
    }
    function flapArtHTML(styleId) {
        const uid = fid('hb');
        if (styleId === 'classic') return '';
        if (styleId === 'hashbrown') return '';
        if (styleId === 'lantern') {
            return `<svg viewBox="0 0 172 108" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                    <radialGradient id="${uid}l" cx="42%" cy="32%" r="72%">
                        <stop offset="0" stop-color="#ff7a55"/>
                        <stop offset=".55" stop-color="#e2332a"/>
                        <stop offset="1" stop-color="#b4171c"/>
                    </radialGradient>
                </defs>
                <g stroke-linecap="round">
                    <g>
                        <path d="M34 -2V12" stroke="#f6d489" stroke-width="1.1"/>
                        <rect x="27" y="12" width="14" height="5" rx="1.6" fill="#f6d489"/>
                        <ellipse cx="34" cy="35" rx="15" ry="18" fill="url(#${uid}l)" stroke="#f6d489" stroke-width="1.4"/>
                        <ellipse cx="34" cy="35" rx="6.4" ry="17" fill="none" stroke="#ffe4ae" stroke-opacity=".75" stroke-width=".9"/>
                        <path d="M19 35Q34 25 49 35M19 35Q34 45 49 35" fill="none" stroke="#ffe4ae" stroke-opacity=".6" stroke-width=".9"/>
                        <rect x="27" y="52" width="14" height="5" rx="1.6" fill="#f6d489"/>
                        <path d="M34 57v9" stroke="#f6d489" stroke-width="1.1"/>
                        <circle cx="34" cy="68" r="2.4" fill="#ffd98f"/>
                        <path d="M31 71v8M34 72v10M37 71v8" stroke="#f6d489" stroke-width=".9"/>
                    </g>
                    <g>
                        <path d="M138 -2V22" stroke="#f6d489" stroke-width="1.1"/>
                        <rect x="131" y="22" width="14" height="5" rx="1.6" fill="#f6d489"/>
                        <ellipse cx="138" cy="45" rx="15" ry="18" fill="url(#${uid}l)" stroke="#f6d489" stroke-width="1.4"/>
                        <ellipse cx="138" cy="45" rx="6.4" ry="17" fill="none" stroke="#ffe4ae" stroke-opacity=".75" stroke-width=".9"/>
                        <path d="M123 45Q138 35 153 45M123 45Q138 55 153 45" fill="none" stroke="#ffe4ae" stroke-opacity=".6" stroke-width=".9"/>
                        <rect x="131" y="62" width="14" height="5" rx="1.6" fill="#f6d489"/>
                        <path d="M138 67v9" stroke="#f6d489" stroke-width="1.1"/>
                        <circle cx="138" cy="78" r="2.4" fill="#ffd98f"/>
                        <path d="M135 81v8M138 82v10M141 81v8" stroke="#f6d489" stroke-width=".9"/>
                    </g>
                </g>
                <path d="M0 105.6H172" stroke="#ffdf9e" stroke-opacity=".55" stroke-width="1.4"/>
                ${star4(86, 14, 4, '#ffe9bd', .85)}
            </svg>`;
        }
        if (styleId === 'koi') return '';
        if (styleId === 'poster') {
            return `<svg viewBox="0 0 172 108" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                    <radialGradient id="${uid}head" cx=".42" cy=".28" r=".88">
                        <stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#fffaf5"/><stop offset="1" stop-color="#f2e2d5"/>
                    </radialGradient>
                    <linearGradient id="${uid}fish" x1="0" y1="0" x2=".8" y2="1">
                        <stop offset="0" stop-color="#b9e6ff"/><stop offset=".6" stop-color="#7cc4f1"/><stop offset="1" stop-color="#549fd6"/>
                    </linearGradient>
                </defs>
                <circle cx="20" cy="30" r="7" fill="#ffffff" opacity=".3" stroke="#ffffff" stroke-width=".9"/>
                <circle cx="13" cy="52" r="3" fill="#ffffff" opacity=".3" stroke="#ffffff" stroke-width=".8"/>
                <circle cx="25" cy="72" r="2.2" fill="#ffffff" opacity=".3" stroke="#ffffff" stroke-width=".7"/>
                <circle cx="152" cy="26" r="6" fill="#ffffff" opacity=".3" stroke="#ffffff" stroke-width=".9"/>
                <circle cx="160" cy="46" r="3.4" fill="#ffffff" opacity=".3" stroke="#ffffff" stroke-width=".8"/>
                <circle cx="158" cy="72" r="2.4" fill="#ffffff" opacity=".3" stroke="#ffffff" stroke-width=".7"/>
                ${star4(27, 13, 3.2, '#ffffff', .95)}${star4(149, 12, 2.8, '#ffffff', .9)}${star4(12, 84, 2.2, '#ffffff', .8)}
                <!-- 海豹大头：探出袋口 -->
                <path d="M22 114 C22 50 40 6 86 6 C132 6 150 50 150 114 Z" fill="url(#${uid}head)" stroke="#c89577" stroke-width="4.6" stroke-linejoin="round"/>
                <ellipse cx="57" cy="51" rx="5.6" ry="3" fill="#f8cab8" opacity=".55"/>
                <ellipse cx="115" cy="51" rx="5.6" ry="3" fill="#f8cab8" opacity=".55"/>
                <!-- 小眉点 -->
                <ellipse cx="76.5" cy="26.5" rx="2.8" ry="3.7" fill="#bb8a6d"/>
                <ellipse cx="95.5" cy="26.5" rx="2.8" ry="3.7" fill="#bb8a6d"/>
                <!-- 眼睛 -->
                <circle cx="66" cy="37.5" r="6" fill="#6d4b3f"/>
                <circle cx="66" cy="37.5" r="4.3" fill="#4a2f27"/>
                <circle cx="64.1" cy="35.6" r="1.8" fill="#ffffff"/>
                <circle cx="106" cy="37.5" r="6" fill="#6d4b3f"/>
                <circle cx="106" cy="37.5" r="4.3" fill="#4a2f27"/>
                <circle cx="104.1" cy="35.6" r="1.8" fill="#ffffff"/>
                <!-- 双瓣嘴套 -->
                <circle cx="77.6" cy="48" r="9.2" fill="#a96b4f"/>
                <circle cx="94.4" cy="48" r="9.2" fill="#a96b4f"/>
                <circle cx="77.6" cy="48" r="5.6" fill="#c58e6e"/>
                <circle cx="94.4" cy="48" r="5.6" fill="#c58e6e"/>
                <circle cx="75.8" cy="46.2" r="1.4" fill="#ffffff" opacity=".55"/>
                <circle cx="92.6" cy="46.2" r="1.4" fill="#ffffff" opacity=".55"/>
                <!-- 鼻子 -->
                <ellipse cx="86" cy="42.6" rx="4.7" ry="3.7" fill="#6b493c"/>
                <ellipse cx="84.6" cy="41.5" rx="1.4" ry=".85" fill="#ffffff" opacity=".45"/>
                <!-- 袋口 -->
                <path d="M-6 93 Q 86 112 178 93 L 178 120 L -6 120 Z" fill="#f4fbff"/>
                <path d="M-6 93 Q 86 112 178 93" fill="none" stroke="#ffffff" stroke-width="2"/>
                <!-- 两只小爪搭在袋口 -->
                <g transform="translate(46 102)">
                    <path d="M-8.6 0 Q-8.6 -13 0 -13 Q8.6 -13 8.6 0" fill="#fffaf6" stroke="#c89577" stroke-width="4.2" stroke-linejoin="round"/>
                </g>
                <g transform="translate(126 102)">
                    <path d="M-8.6 0 Q-8.6 -13 0 -13 Q8.6 -13 8.6 0" fill="#fffaf6" stroke="#c89577" stroke-width="4.2" stroke-linejoin="round"/>
                </g>
                <!-- 蓝色小鱼挂饰 -->
                <path d="M161 58C160 68 157 78 154 86" fill="none" stroke="#b7d1e6" stroke-width=".8" stroke-linecap="round" stroke-dasharray=".4 2"/>
                <circle cx="160.2" cy="66" r=".95" fill="#f7fbff" stroke="#c5d8e8" stroke-width=".4"/>
                <circle cx="157.4" cy="76" r=".9" fill="#eaf6ff" stroke="#c5d8e8" stroke-width=".4"/>
                <g transform="translate(152 92) rotate(14) scale(.3)">
                    <path d="M-12 0 L-28 -12 Q-22 0 -28 12 Z" fill="#7fc1eb"/>
                    <ellipse cx="-1" cy="0" rx="17" ry="11" fill="url(#${uid}fish)"/>
                    <path d="M-7 -9 Q 1 -15 9 -9" fill="#c9ebff" opacity=".65"/>
                    <circle cx="-9" cy="-2" r="2.4" fill="#27445c"/>
                    <circle cx="-9.8" cy="-2.8" r=".9" fill="#ffffff"/>
                    <path d="M3 4 Q 8 8 13 2" fill="none" stroke="#4b8fbe" stroke-width="1.8" stroke-linecap="round" opacity=".7"/>
                </g>
            </svg>`;
        }
                return '';
    }
    function bodyArtHTML(styleId) {
        if (styleId === 'classic') return '';
        if (styleId === 'hashbrown') return '';
        if (styleId === 'lantern') {
            return `<svg class="hb-body-art" viewBox="0 0 172 46" preserveAspectRatio="none" aria-hidden="true">
                <g fill="none" stroke="#ffd98f" stroke-opacity=".42" stroke-width="1" stroke-linecap="round">
                    <path d="M-4 40q10-10 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0"/>
                </g>
                <g stroke="#f6d489" stroke-opacity=".55" stroke-width="1" stroke-linecap="round">
                    <path d="M18 46v-7M30 46v-5M52 46v-7M70 46v-5M102 46v-7M120 46v-5M142 46v-7M156 46v-5"/>
                </g>
                <g fill="#ffd98f" fill-opacity=".75"><circle cx="18" cy="38.5" r="1.4"/><circle cx="52" cy="38.5" r="1.4"/><circle cx="102" cy="38.5" r="1.4"/><circle cx="142" cy="38.5" r="1.4"/></g>
                ${cloud(36, 30, .52, '#f6d489', .5)}${cloud(136, 28, .52, '#f6d489', .5)}
            </svg>`;
        }
        if (styleId === 'koi') return '';
        if (styleId === 'poster') {
            return `<svg class="hb-body-art" viewBox="0 0 172 56" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 26Q42 12 86 22T172 18V56H0Z" fill="#bfe0fa" fill-opacity=".55"/>
                <path d="M0 38Q44 27 88 35T172 30V56H0Z" fill="#abd4f5" fill-opacity=".55"/>
                <g fill="#ffffff" fill-opacity=".28" stroke="#ffffff" stroke-width=".8">
                    <circle cx="26" cy="34" r="3.4"/><circle cx="148" cy="31" r="3.8"/><circle cx="160" cy="44" r="2.2"/>
                </g>
                ${star4(20, 12, 3, '#ffffff', .95)}${star4(154, 16, 2.8, '#ffffff', .9)}${star4(128, 46, 2, '#ffffff', .8)}
                <g fill="#7fb9e8" fill-opacity=".7"><circle cx="60" cy="46" r="1.1"/><circle cx="112" cy="44" r="1.2"/><circle cx="140" cy="42" r=".9"/></g>
            </svg>`;
        }
                return '';
    }

    /** 生成竖版红包 DOM（卡片 / 发送页预览 / 详情大图共用） */
    function buildPktEl(styleId, opts) {
        opts = opts || {};
        const sid = normStyle(styleId);
        const el = document.createElement('div');
        el.className = `hb-pkt hb-s-${sid}` + (opts.open ? ' hb-open' : '') + (opts.extraClass ? ' ' + opts.extraClass : '');
        const remark = esc(opts.remark || DEFAULT_REMARK);
        const from = esc(opts.from || '微信红包');
        const amt = opts.open && opts.amount != null ? `<div class="hb-amt"><span class="y">¥</span>${Number(opts.amount).toFixed(2)}</div>` : '';
        let calliHTML = '';
        const calli = CALLI[sid];
        if (calli) {
            // 实心烫金：金色渐变填充 + 细暗金描边 + 轻微飞白 + 投影
            const fidInk = 'hbInk' + (++_uid);
            const gid = 'hbGold' + (++_uid);
            calliHTML = `<svg class="hb-deco-svg" viewBox="0 0 130 120" aria-hidden="true">
                <defs>
                    <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stop-color="#fffde8"/>
                        <stop offset=".24" stop-color="#fff0b0"/>
                        <stop offset=".48" stop-color="#ffdc7a"/>
                        <stop offset=".7" stop-color="#f3b947"/>
                        <stop offset=".88" stop-color="#d9972b"/>
                        <stop offset="1" stop-color="#bd7c1d"/>
                    </linearGradient>
                    <filter id="${fidInk}" x="-25%" y="-25%" width="150%" height="150%">
                        <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="6" result="n"/>
                        <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="d"/>
                        <feDropShadow in="d" dx="0" dy="1.4" stdDeviation="1.1" flood-color="#6e0d0d" flood-opacity=".5"/>
                    </filter>
                </defs>
                <text x="65" y="${calli.dy}" text-anchor="middle" class="hb-deco-text" font-size="${calli.fs}" fill="url(#${gid})" stroke="#9c5f16" stroke-width="1" stroke-opacity=".85" filter="url(#${fidInk})">${calli.ch}</text>
            </svg>`;
        }
        el.innerHTML = `
            ${decorHTML(sid)}
            <div class="hb-flap">
${calliHTML}
                <div class="hb-flap-art">${flapArtHTML(sid)}</div>
            </div>
            <div class="hb-body">
                ${bodyArtHTML(sid)}
                <div class="hb-cover">
                    <div class="hb-from">${from}</div>
                    <div class="hb-wish">${remark}</div>
                </div>
                <div class="hb-openview">
                    <div class="hb-from">${from}</div>
                    ${amt}
                    <div class="hb-wish">${remark}</div>
                </div>
            </div>
            <div class="hb-seal"><span>開</span></div>
            <div class="hb-foot">${esc(opts.foot || '微信红包')}</div>`;
        return el;
    }

    /* ============ 私聊红包卡片 ============ */
    function claimReceived(message, chat) {
        if (message.isRevealed && message.distributions && message.distributions.user_me > 0) return message.distributions.user_me;
        let amt = 0;
        if (Array.isArray(message.pool) && message.pool.length) {
            const idx = Math.floor(Math.random() * message.pool.length);
            amt = message.pool.splice(idx, 1)[0];
        } else if (message.totalAmount) {
            amt = Number(message.totalAmount) || 0;
        }
        if (!message.distributions) message.distributions = {};
        message.distributions['user_me'] = amt;
        message.isRevealed = true;
        if (amt > 0 && window.Wallet) {
            Wallet.income(amt, {
                type: 'redpacket_in',
                title: `收到${chat.realName || chat.name || 'TA'}的红包`,
                subtitle: message.remark || '微信红包'
            });
        }
        return amt;
    }

    function buildPrivateCard(message, chat, opts) {
        opts = opts || {};
        const isSent = !!opts.isSent;
        const styleId = resolveStyle(chat, isSent ? 'user' : 'other');
        const claimed = isSent
            ? !!(message.hbClaimed || (message.distributions && Object.keys(message.distributions).length))
            : !!(message.isRevealed && message.distributions && message.distributions.user_me > 0);
        const amount = claimed ? (isSent ? message.totalAmount : (message.distributions.user_me ?? message.totalAmount)) : null;
        const remark = (opts.remark || message.remark || '').trim() || DEFAULT_REMARK;
        const fromName = chat.remarkName || chat.name || 'TA';
        const el = buildPktEl(styleId, {
            from: isSent ? '来自 我 的红包' : `来自 ${fromName} 的红包`,
            remark,
            amount,
            open: claimed,
            foot: isSent ? (claimed ? '已领取' : '待对方领取') : (claimed ? '已领取' : '微信红包'),
            extraClass: 'hb-card ' + (isSent ? 'hb-card-sent' : 'hb-card-recv')
        });
        el.dataset.hbMsgId = message.id || '';
        el.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            if (isSent) {
                openDetail(message, chat, { isSent: true });
                return;
            }
            if (!message.isRevealed) {
                claimReceived(message, chat);
                if (typeof saveData === 'function') { try { await saveData(); } catch (e) {} }
                const fresh = buildPrivateCard(message, chat, { isSent: false, remark });
                if (el.parentNode) el.replaceWith(fresh);
            }
            openDetail(message, chat, { isSent: false });
        });
        return el;
    }

    /** 群聊红包卡片（沿用群红包领取逻辑，仅套上好友 / 用户样式） */
    function buildGroupCard(message, chat, opts) {
        opts = opts || {};
        const isSent = !!opts.isSent;
        let styleId;
        if (isSent) {
            // 自己发出的群红包同样跟着「个人红包样式」全局设置走
            styleId = personalStyleId();
        } else {
            styleId = (db && STYLES[db.hbStyleFriendGlobal]) ? db.hbStyleFriendGlobal : 'classic';
            const first = db && db.characters && db.characters[0];
            if (first && STYLES[first.hbStyleFriend]) styleId = first.hbStyleFriend;
        }
        const remark = (opts.remark || '').trim() || DEFAULT_REMARK;
        const exclusive = !!(message && (message.hbGroupType === 'exclusive' || message.hbExclusiveToId));
        const exclusiveName = exclusive ? (message.hbExclusiveToName || '指定成员') : '';
        const el = buildPktEl(styleId, {
            from: exclusive ? `给 ${exclusiveName} 的专属红包` : (isSent ? '来自 我 的红包' : `来自 ${opts.senderName || '好友'} 的红包`),
            remark,
            open: false,
            foot: exclusive ? '专属红包' : '群发红包',
            extraClass: 'hb-card hb-card-group ' + (exclusive ? 'hb-card-exclusive ' : '') + (isSent ? 'hb-card-sent' : 'hb-card-recv')
        });
        return el;
    }

    /* ============ 拆红包 / 红包详情 全屏页 ============ */
    function closeDetail() {
        const old = document.getElementById('hb-detail-overlay');
        if (old) old.remove();
    }
    function openDetail(message, chat, opts) {
        opts = opts || {};
        const isSent = !!opts.isSent;
        const styleId = resolveStyle(chat, isSent ? 'user' : 'other');
        const claimed = isSent
            ? !!(message.hbClaimed || (message.distributions && Object.keys(message.distributions).length))
            : !!(message.distributions && message.distributions.user_me > 0);
        const amount = claimed ? (isSent ? message.totalAmount : message.distributions.user_me) : null;
        const remark = message.remark || DEFAULT_REMARK;
        closeDetail();
        const overlay = document.createElement('div');
        overlay.id = 'hb-detail-overlay';
        overlay.className = `hb-detail-overlay hb-bg-${styleId}`;
        overlay.innerHTML = `<button type="button" class="hb-detail-close" aria-label="关闭">×</button>`;
        const stage = document.createElement('div');
        stage.className = 'hb-detail-stage';
        const el = buildPktEl(styleId, {
            from: isSent ? '来自 我 的红包' : `来自 ${chat.remarkName || chat.name || 'TA'} 的红包`,
            remark,
            amount,
            open: claimed,
            foot: claimed ? '已领取' : '微信红包',
            extraClass: 'hb-detail-pkt'
        });
        el.style.cursor = 'default';
        stage.appendChild(el);
        overlay.appendChild(stage);
        const status = document.createElement('div');
        status.className = 'hb-detail-status';
        status.textContent = (!claimed && isSent) ? '等待对方领取' : '';
        if (status.textContent) overlay.appendChild(status);
        overlay.addEventListener('click', (ev) => { if (ev.target === overlay || ev.target.closest('.hb-detail-close')) closeDetail(); });
        document.body.appendChild(overlay);
    }

    /* ============ 发红包全屏页（私聊） ============ */
    function closeSendPage() {
        const old = document.getElementById('hb-send-overlay');
        if (old) old.remove();
    }

    function openSendPage() {
        if (typeof currentChatType !== 'undefined' && currentChatType !== 'private') return;
        const chat = (db.characters || []).find(c => c.id === currentChatId);
        if (!chat) return;
        closeSendPage();
        const styleId = resolveStyle(chat, 'user');
        const overlay = document.createElement('div');
        overlay.id = 'hb-send-overlay';
        overlay.className = `hb-send-overlay hb-bg-${styleId}`;
        overlay.innerHTML = `
            <div class="hb-send-top">
                <button type="button" class="hb-back-btn" id="hb-send-back" aria-label="返回">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                </button>
                <div class="hb-send-title">红包</div>
                <div class="hb-send-top-space"></div>
            </div>
            <div class="hb-send-stage" id="hb-send-stage"></div>
            <form class="hb-send-form" id="hb-send-form" autocomplete="off">
                <div class="hb-send-amount-row">
                    <span class="hb-send-yen">¥</span>
                    <input id="hb-send-amount" class="hb-send-amount" type="text" inputmode="decimal" placeholder="0.00" maxlength="9" aria-label="金额">
                </div>
                <div class="hb-send-remark-row">
                    <input id="hb-send-remark" class="hb-send-remark" type="text" maxlength="20" placeholder="${DEFAULT_REMARK}" aria-label="留言">
                </div>
                <button type="submit" class="hb-send-btn" id="hb-send-submit">塞钱进红包</button>
            </form>`;
        document.body.appendChild(overlay);

        const stage = overlay.querySelector('#hb-send-stage');
        const remarkInput = overlay.querySelector('#hb-send-remark');
        const amountInput = overlay.querySelector('#hb-send-amount');
        const form = overlay.querySelector('#hb-send-form');
        const fromName = chat.myRemarkName || chat.myName || '我';

        function renderPreview() {
            stage.innerHTML = '';
            const pkt = buildPktEl(styleId, {
                from: `来自 ${fromName} 的红包`,
                remark: (remarkInput.value || '').trim() || DEFAULT_REMARK,
                open: false,
                foot: '微信红包',
                extraClass: 'hb-send-pkt'
            });
            pkt.style.cursor = 'default';
            stage.appendChild(pkt);
        }
        renderPreview();

        overlay.querySelector('#hb-send-back').addEventListener('click', closeSendPage);
        remarkInput.addEventListener('input', renderPreview);
        amountInput.addEventListener('input', () => {
            let v = amountInput.value.replace(/[^\d.]/g, '');
            const i = v.indexOf('.');
            if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 2);
            if (v.startsWith('.')) v = '0' + v;
            if (v.length > 9) v = v.slice(0, 9);
            amountInput.value = v;
        });
        // 回车 = 提交
        amountInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); }
        });
        remarkInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); }
        });
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const value = round2(amountInput.value);
            if (!(value > 0)) { if (typeof showToast === 'function') showToast('请输入有效的金额'); amountInput.focus(); return; }
            const remark = (remarkInput.value || '').trim() || DEFAULT_REMARK;
            const toName = chat.remarkName || chat.name || 'TA';
            const canPayAny = (window.Wallet && typeof Wallet.canAffordAny === 'function') ? Wallet.canAffordAny(value) : (window.Wallet && Wallet.canAfford(value));
            if (window.Wallet && !canPayAny) {
                if (typeof showToast === 'function') showToast(`钱包余额不足，还差 ¥${(value - Wallet.balance()).toFixed(2)}`);
                return;
            }
            const pay = () => sendUserRedPacket(chat, value, remark);
            // 发红包也走带钱包的支付密码弹层：点钱包扇开 → 点哪张卡就用哪张卡的钱（没有 showPayPassword 时退回极简密码层）
            if (typeof showPayPassword === 'function') {
                showPayPassword({ amount: value, title: '红包', subtitle: '', onSuccess: pay });
            } else {
                openHbPaySheet(value, pay);
            }
        });
        setTimeout(() => amountInput.focus(), 120);
    }

    function sendUserRedPacket(chat, value, remark) {
        if (window.Wallet) {
            if (!Wallet.canAfford(value)) {
                if (typeof showToast === 'function') showToast('钱包余额不足');
                return;
            }
            Wallet.spend(value, {
                type: 'redpacket_out',
                title: `给${chat.realName || chat.name || 'TA'}发红包`,
                subtitle: remark || '微信红包'
            });
        }
        const myName = chat.myName || '我';
        const content = `[${myName}发出了一个红包：留言：${remark}]`;
        const message = {
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            role: 'user',
            type: 'red-packet',
            hbPrivate: true,
            hbDirection: 'sent',
            content,
            parts: [{ type: 'text', text: content }],
            totalAmount: value,
            count: 1,
            remark,
            pool: [value],
            distributions: {},
            isRevealed: false,
            keepUnrevealed: true,
            timestamp: Date.now()
        };
        if (!Array.isArray(chat.history)) chat.history = [];
        chat.history.push(message);
        if (typeof addMessageBubble === 'function') addMessageBubble(message, chat.id, 'private');
        closeSendPage();
        if (typeof saveData === 'function') { try { saveData(); } catch (e) {} }
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) {} }
        if (typeof showToast === 'function') showToast('红包已发出');
    }

    /* ============ 极简支付密码弹层（只有：请输入支付密码 + 6 格 + 数字键盘） ============ */
    function hbPayPassword() {
        return (window.db && db.walletPassword) ? String(db.walletPassword) : '134679';
    }
    function openHbPaySheet(amount, onSuccess) {
        document.querySelectorAll('.hb-pwd-mask').forEach(n => n.remove());
        const mask = document.createElement('div');
        mask.className = 'hb-pwd-mask';
        mask.innerHTML = `
            <div class="hb-pwd-sheet">
                <div class="hb-pwd-title">请输入支付密码</div>
                <div class="hb-pwd-boxes">${[0, 1, 2, 3, 4, 5].map(i => `<div class="hb-pwd-box" data-i="${i}"></div>`).join('')}</div>
                <div class="hb-pwd-error" id="hb-pwd-error">密码错误，请重试</div>
                <div class="hb-pwd-keys">
                    ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<button type="button" class="hb-pwd-key" data-k="${k}">${k}</button>`).join('')}
                    <span class="hb-pwd-key hb-pwd-blank"></span>
                    <button type="button" class="hb-pwd-key" data-k="0">0</button>
                    <button type="button" class="hb-pwd-key hb-pwd-del" data-k="del" aria-label="删除">
                        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12a1.5 1.5 0 0 0 1.5-1.5v-11A1.5 1.5 0 0 0 21 5z"/><line x1="17" y1="9.5" x2="12" y2="14.5"/><line x1="12" y1="9.5" x2="17" y2="14.5"/></svg>
                    </button>
                </div>
            </div>`;
        document.body.appendChild(mask);
        requestAnimationFrame(() => requestAnimationFrame(() => mask.classList.add('show')));
        let input = '', tries = 0;
        const sheet = mask.querySelector('.hb-pwd-sheet');
        const boxes = mask.querySelectorAll('.hb-pwd-box');
        const err = mask.querySelector('#hb-pwd-error');
        const render = () => {
            boxes.forEach((b, i) => { b.textContent = input[i] ? '●' : ''; b.classList.toggle('filled', !!input[i]); });
            err.style.display = 'none';
        };
        const close = () => { mask.classList.remove('show'); setTimeout(() => mask.remove(), 260); };
        const shake = () => { sheet.classList.remove('shake'); void sheet.offsetWidth; sheet.classList.add('shake'); };
        const submit = () => {
            if (input.length < 6) return;
            if (input !== hbPayPassword()) {
                err.style.display = 'block'; shake(); input = ''; render();
                if (++tries >= 3) setTimeout(close, 650);
                return;
            }
            close();
            if (typeof onSuccess === 'function') onSuccess();
        };
        mask.querySelectorAll('.hb-pwd-key[data-k]').forEach(k => {
            k.addEventListener('click', () => {
                const key = k.dataset.k;
                if (key === 'del') { input = input.slice(0, -1); render(); return; }
                if (input.length < 6) { input += key; render(); }
                if (input.length === 6) setTimeout(submit, 120);
            });
        });
        mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    }

    /** 角色领取用户红包后的提示词注入（发送前调用，金额绝不出现在提示词里） */
    function buildPendingPrompt(chat) {
        if (!chat || !Array.isArray(chat.history)) return '';
        const pending = [...chat.history].reverse().find(m => m && m.type === 'red-packet' && m.hbDirection === 'sent' && !m.isRevealed && !m.hbClaimed);
        if (!pending) return '';
        const charName = chat.realName || '你';
        const myName = chat.myName || '对方';
        const remark = pending.remark ? `，留言是“${pending.remark}”` : '';
        return `\n\n[system: ${myName}给你发来了一个红包${remark}。红包里的金额你现在看不到，只有你领取之后系统才会告诉你。你可以根据你们的聊天内容、你的人设和当下心情决定要不要领取：\n· 想领：在回复里输出隐藏指令 [${charName}领取了${myName}的红包]，系统会把红包拆开，并把实际金额记进聊天记录；\n· 不想领（吵架、不想收、觉得不合适等）：不要输出这条指令，像平常一样用你自己的话回应，红包会一直留在那里。\n不要编造红包金额，不要在文字里提“隐藏指令”“系统”这类词。]`;
    }

    /** 角色领取红包（chat_render 解析隐藏指令后调用），返回领取金额 */
    function claimByAssistant(message, character) {
        if (!character || !Array.isArray(character.history)) return null;
        const pending = [...character.history].reverse().find(m => m && m.type === 'red-packet' && m.hbDirection === 'sent' && !m.isRevealed && !m.hbClaimed);
        if (!pending) return null;
        const amt = round2(pending.totalAmount || (Array.isArray(pending.pool) && pending.pool[0]) || 0);
        pending.isRevealed = true;
        pending.hbClaimed = true;
        pending.claimedBy = character.realName || 'TA';
        pending.claimedAt = Date.now();
        pending.distributions = { assistant: amt };
        pending.pool = [];
        return amt;
    }

    /* ============ 个人红包样式选择页（主应用设置 / 微信设置共用） ============ */
    function closeStylePicker() {
        const old = document.getElementById('hb-style-picker-overlay');
        if (old) old.remove();
    }
    function openStylePicker() {
        closeStylePicker();
        const ov = document.createElement('div');
        ov.id = 'hb-style-picker-overlay';
        ov.className = 'hb-style-picker-overlay';
        ov.innerHTML = `
            <div class="hb-picker-top">
                <button type="button" class="hb-picker-back" aria-label="返回">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                </button>
                <div class="hb-picker-title">个人红包样式</div>
                <div class="hb-picker-top-space"></div>
            </div>
            <div class="hb-picker-scroll">
                <div class="hb-picker-grid" role="radiogroup" aria-label="个人红包样式"></div>
            </div>`;
        document.body.appendChild(ov);
        const grid = ov.querySelector('.hb-picker-grid');
        function renderGrid() {
            const active = personalStyleId();
            grid.innerHTML = '';
            STYLE_LIST.forEach(st => {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'hb-picker-item' + (st.id === active ? ' on' : '');
                item.dataset.styleId = st.id;
                item.setAttribute('role', 'radio');
                item.setAttribute('aria-checked', st.id === active ? 'true' : 'false');
                const thumb = document.createElement('div');
                thumb.className = 'hb-picker-thumb';
                thumb.appendChild(buildPktEl(st.id, {
                    from: '来自 我 的红包',
                    remark: DEFAULT_REMARK,
                    open: false,
                    foot: '微信红包'
                }));
                const name = document.createElement('div');
                name.className = 'hb-picker-name';
                name.textContent = st.name;
                const check = document.createElement('span');
                check.className = 'hb-picker-check';
                check.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.6 4.6 4.5L19 7.2"/></svg>';
                item.appendChild(thumb);
                item.appendChild(name);
                item.appendChild(check);
                item.addEventListener('click', () => {
                    if (item.dataset.styleId === personalStyleId()) return;
                    const sid = setPersonalStyle(st.id);
                    renderGrid();
                    if (typeof showToast === 'function') {
                        try { showToast(`已切换为「${STYLES[sid].name}」`); } catch (e) { /* ignore */ }
                    }
                });
                grid.appendChild(item);
            });
        }
        renderGrid();
        ov.querySelector('.hb-picker-back').addEventListener('click', closeStylePicker);
        ov.addEventListener('click', (ev) => { if (ev.target === ov) closeStylePicker(); });
    }
    let _styleEntriesBound = false;
    function bindStyleSettingEntries() {
        if (_styleEntriesBound) return;
        _styleEntriesBound = true;
        document.addEventListener('click', (ev) => {
            const t = ev.target;
            if (t && t.closest && t.closest('#clb-hb-style-entry')) {
                ev.preventDefault();
                openStylePicker();
            }
        }, true);
        document.addEventListener('click', () => { setTimeout(refreshStyleSettingLabels, 30); }, true);
    }

    window.Hongbao = {
        STYLES,
        STYLE_LIST,
        DEFAULT_REMARK,
        resolveStyle,
        personalStyleId,
        setPersonalStyle,
        openStylePicker,
        closeStylePicker,
        buildPktEl,
        buildPrivateCard,
        buildGroupCard,
        openDetail,
        openSendPage,
        closeSendPage,
        claimByAssistant,
        buildPendingPrompt,
        sendUserRedPacket
    };

    /* ============ 样式（幂等注入一次） ============ */
    function injectCss() {
        if (document.getElementById('hongbao-style-css')) return;
        const st = document.createElement('style');
        st.id = 'hongbao-style-css';
        st.textContent = `
/* ================= 红包基础 ================= */
.hb-pkt{position:relative;width:172px;height:214px;border-radius:14px;overflow:hidden;isolation:isolate;cursor:pointer;flex:none;color:#fff;-webkit-tap-highlight-color:transparent;transition:transform .25s ease;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif;user-select:none;-webkit-user-select:none;}
.hb-pkt *{box-sizing:border-box;}
.hb-pkt:active{transform:scale(.985);}
.hb-pkt::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:6;box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 0 0 .5px rgba(255,255,255,.08);}
.hb-bg-art{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;}
.hb-flap{position:absolute;left:0;right:0;top:0;height:108px;z-index:3;border-radius:14px 14px 50% 50% / 14px 14px 22px 22px;overflow:hidden;transform-origin:top center;transition:transform .65s cubic-bezier(.34,.04,.2,1);}
.hb-flap-art{position:absolute;inset:0;pointer-events:none;}
.hb-flap-art svg{width:100%;height:100%;display:block;}
.hb-deco-svg{position:absolute;left:50%;top:1px;transform:translateX(-50%);width:78px;height:72px;pointer-events:none;z-index:1;overflow:visible;}
.hb-deco-text{font-family:"STXingkai","华文行楷","STLiti","华文隶书","KaiTi","楷体","STKaiti","Kaiti SC","serif";font-weight:700;letter-spacing:0;paint-order:stroke fill;stroke-linejoin:round;stroke-linecap:round;}
.hb-seal{position:absolute;left:50%;top:103px;transform:translate(-50%,-50%);width:46px;height:46px;border-radius:50%;z-index:5;display:flex;align-items:center;justify-content:center;transition:transform .25s ease,opacity .3s ease;pointer-events:none;}
.hb-pkt:active .hb-seal{transform:translate(-50%,-50%) scale(.94);}
.hb-seal span{font-family:"Songti SC","STSong","Noto Serif SC",serif;font-weight:900;font-size:20px;line-height:1;transform:translateY(-1px);}
.hb-body{position:absolute;inset:0;z-index:2;pointer-events:none;}
.hb-body-art{position:absolute;left:0;right:0;bottom:0;width:100%;height:46px;display:block;}
.hb-cover{position:absolute;left:0;right:0;top:141px;text-align:center;padding:0 10px;transition:opacity .3s ease,transform .3s ease;}
.hb-from{font-size:10px;letter-spacing:.03em;opacity:.94;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.hb-wish{margin-top:4px;font-size:11px;font-weight:600;letter-spacing:.05em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.hb-openview{position:absolute;left:0;right:0;top:22px;text-align:center;padding:0 8px;opacity:0;transform:translateY(8px);transition:opacity .45s ease,transform .45s ease;}
.hb-amt{margin-top:2px;font-family:Georgia,"Songti SC","STSong",serif;font-weight:800;font-size:26px;line-height:1.12;white-space:nowrap;}
.hb-amt .y{font-size:13px;margin-right:1px;vertical-align:3px;}
.hb-foot{position:absolute;left:0;right:0;bottom:7px;text-align:center;font-size:8px;letter-spacing:.14em;opacity:.62;z-index:4;pointer-events:none;}
.hb-pkt.hb-open .hb-flap{transform:translateY(-108%);}
.hb-pkt.hb-open .hb-seal{opacity:0;transform:translate(-50%,-50%) scale(.7);}
.hb-pkt.hb-open .hb-cover{opacity:0;transform:translateY(6px);}
.hb-pkt.hb-open .hb-openview{opacity:1;transform:none;transition-delay:.22s;}

/* 01 吉伊卡哇（真实参考图：红底吉伊卡哇抱橙子 + 大吉大利，开启 + 開） */
.hb-s-classic{height:286px;background:#E95641;box-shadow:0 10px 26px rgba(170,50,35,.32);color:#FFF4E6;}
.hb-s-classic .hb-bg-art{object-fit:cover;object-position:center top;display:block;user-select:none;-webkit-user-drag:none;}
.hb-s-classic .hb-flap{background:transparent;box-shadow:none;border-bottom:none;border-radius:16px 16px 0 0;pointer-events:none;}
.hb-s-classic .hb-flap-art,.hb-s-classic .hb-body-art,.hb-s-classic .hb-seal{display:none;}
.hb-s-classic .hb-cover{top:258px;left:8px;right:8px;padding:0;}
.hb-s-classic .hb-from{color:#fff1e4;opacity:.94;font-size:7px;line-height:1.1;letter-spacing:.02em;text-shadow:0 1px 2px rgba(120,28,18,.35);}
.hb-s-classic .hb-wish{color:#fff7ea;margin-top:1px;font-size:9px;line-height:1.15;letter-spacing:.03em;text-shadow:0 1px 2px rgba(120,28,18,.32);}
.hb-s-classic .hb-amt{color:#fff4e4;text-shadow:none;}.hb-s-classic .hb-amt .y{color:#ffe2cc;}
.hb-s-classic .hb-openview{top:30px;bottom:46px;left:18px;right:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px 6px;border-radius:16px;background:#FFF9F2;border:2px solid #b7634d;box-shadow:0 8px 18px rgba(120,35,25,.22);}
.hb-s-classic .hb-openview .hb-from{color:#8e5a4b;opacity:1;font-size:10px;line-height:1.3;}
.hb-s-classic .hb-openview .hb-wish{color:#7a4438;margin-top:4px;font-size:11px;line-height:1.3;}
.hb-s-classic .hb-openview .hb-amt{color:#d94732;}
.hb-s-classic .hb-openview .hb-amt .y{color:#d94732;}
.hb-s-classic .hb-foot{display:none;}
.hb-s-classic.hb-open .hb-foot{display:block;color:#ffe6d8;bottom:7px;font-size:7.5px;line-height:1;text-shadow:0 1px 2px rgba(120,28,18,.3);}

/* 01B 薯饼猫猫（真实参考图：Hash Brown 薯饼里两只小白猫 + 開） */
.hb-s-hashbrown{height:286px;background:#F2553F;box-shadow:0 10px 26px rgba(170,50,35,.32);color:#FFF4E6;}
.hb-s-hashbrown .hb-bg-art{object-fit:cover;object-position:center top;display:block;user-select:none;-webkit-user-drag:none;}
.hb-s-hashbrown .hb-flap{background:transparent;box-shadow:none;border-bottom:none;border-radius:16px 16px 0 0;pointer-events:none;}
.hb-s-hashbrown .hb-flap-art,.hb-s-hashbrown .hb-body-art,.hb-s-hashbrown .hb-seal{display:none;}
.hb-s-hashbrown .hb-cover{top:258px;left:8px;right:8px;padding:0;}
.hb-s-hashbrown .hb-from{color:#fff1e4;opacity:.94;font-size:7px;line-height:1.1;letter-spacing:.02em;text-shadow:0 1px 2px rgba(120,28,18,.35);}
.hb-s-hashbrown .hb-wish{color:#fff7ea;margin-top:1px;font-size:9px;line-height:1.15;letter-spacing:.03em;text-shadow:0 1px 2px rgba(120,28,18,.32);}
.hb-s-hashbrown .hb-amt{color:#fff4e4;text-shadow:none;}.hb-s-hashbrown .hb-amt .y{color:#ffe2cc;}
.hb-s-hashbrown .hb-openview{top:30px;bottom:46px;left:18px;right:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px 6px;border-radius:16px;background:#FFFBF4;border:2px solid #b07a52;box-shadow:0 8px 18px rgba(120,35,25,.22);}
.hb-s-hashbrown .hb-openview .hb-from{color:#8a5b3e;opacity:1;font-size:10px;line-height:1.3;}
.hb-s-hashbrown .hb-openview .hb-wish{color:#74482f;margin-top:4px;font-size:11px;line-height:1.3;}
.hb-s-hashbrown .hb-openview .hb-amt{color:#d94732;}
.hb-s-hashbrown .hb-openview .hb-amt .y{color:#d94732;}
.hb-s-hashbrown .hb-foot{display:none;}
.hb-s-hashbrown.hb-open .hb-foot{display:block;color:#ffe6d8;bottom:7px;font-size:7.5px;line-height:1;text-shadow:0 1px 2px rgba(120,28,18,.3);}

/* 02 灯笼高挂 */
.hb-s-lantern{background:linear-gradient(180deg,#e8432f 0%,#cb2425 54%,#a3151b 100%);box-shadow:0 10px 22px rgba(130,20,22,.28);}
.hb-s-lantern .hb-flap{background:linear-gradient(180deg,#ee4b38 0%,#d42f2a 56%,#b51f22 100%);box-shadow:0 5px 12px rgba(92,8,12,.36),inset 0 1px 0 rgba(255,255,255,.24);border-bottom:1.5px solid rgba(255,220,150,.66);border-radius:14px 14px 46% 46% / 14px 14px 28px 28px;}
.hb-s-lantern .hb-deco-text{stroke-width:1;}
.hb-s-lantern .hb-seal{background:radial-gradient(circle at 34% 28%,#fff4cc 0%,#f4d386 40%,#d5a244 74%,#a97424 100%);color:#8c171a;border-radius:0;clip-path:polygon(30% 0,70% 0,100% 30%,100% 70%,70% 100%,30% 100%,0 70%,0 30%);box-shadow:0 4px 10px rgba(66,4,6,.46),inset 0 0 0 2.5px rgba(255,248,222,.5);}
.hb-s-lantern .hb-from{color:#ffeac6;}.hb-s-lantern .hb-wish{color:#ffda96;}
.hb-s-lantern .hb-amt{color:#fff0cd;text-shadow:0 1px 6px rgba(90,8,8,.42);}.hb-s-lantern .hb-amt .y{color:#ffd991;}
.hb-s-lantern .hb-foot{color:#ffe5b9;}

/* 03 锦鲤送福（真实参考图：红底吉伊卡哇财神白团子趴云 + 红穗子 + 開） */
.hb-s-koi{height:286px;background:#E2483A;box-shadow:0 10px 26px rgba(150,40,25,.32);color:#FFF4E6;}
.hb-s-koi .hb-bg-art{object-fit:cover;object-position:center top;display:block;user-select:none;-webkit-user-drag:none;}
.hb-s-koi .hb-flap{background:transparent;box-shadow:none;border-bottom:none;border-radius:16px 16px 0 0;pointer-events:none;}
.hb-s-koi .hb-flap-art,.hb-s-koi .hb-body-art,.hb-s-koi .hb-seal{display:none;}
.hb-s-koi .hb-cover{top:258px;left:8px;right:8px;padding:0;}
.hb-s-koi .hb-from{color:#fff1e4;opacity:.94;font-size:7px;line-height:1.1;letter-spacing:.02em;text-shadow:0 1px 2px rgba(120,28,18,.35);}
.hb-s-koi .hb-wish{color:#fff7ea;margin-top:1px;font-size:9px;line-height:1.15;letter-spacing:.03em;text-shadow:0 1px 2px rgba(120,28,18,.32);}
.hb-s-koi .hb-amt{color:#fff4e4;text-shadow:none;}.hb-s-koi .hb-amt .y{color:#ffe2cc;}
.hb-s-koi .hb-openview{top:30px;bottom:46px;left:18px;right:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px 6px;border-radius:16px;background:#FFF9F2;border:2px solid #b7634d;box-shadow:0 8px 18px rgba(120,35,25,.22);}
.hb-s-koi .hb-openview .hb-from{color:#8e5a4b;opacity:1;font-size:10px;line-height:1.3;}
.hb-s-koi .hb-openview .hb-wish{color:#7a4438;margin-top:4px;font-size:11px;line-height:1.3;}
.hb-s-koi .hb-openview .hb-amt{color:#d94732;}
.hb-s-koi .hb-openview .hb-amt .y{color:#d94732;}
.hb-s-koi .hb-foot{display:none;}
.hb-s-koi.hb-open .hb-foot{display:block;color:#ffe6d8;bottom:7px;font-size:7.5px;line-height:1;text-shadow:0 1px 2px rgba(120,28,18,.3);}

/* 04 海豹海报（跟悬浮小手机 · 白色海豹手机壳海报同款：冰蓝底 + 白海豹 + 气泡 + 蓝小鱼） */
.hb-s-poster{background:linear-gradient(150deg,#eaf6ff 0%,#d8efff 52%,#bfe0fa 100%);box-shadow:0 10px 22px rgba(120,170,215,.30);color:#4a6a86;}
.hb-s-poster .hb-flap{background:linear-gradient(160deg,#f4fbff 0%,#e2f2ff 55%,#cfe9ff 100%);box-shadow:0 4px 10px rgba(120,170,215,.22);border-bottom:3px solid #ffffff;border-radius:14px 14px 48% 48% / 14px 14px 20px 20px;}
.hb-s-poster .hb-deco-svg{display:none;}
.hb-s-poster .hb-seal{background:radial-gradient(circle at 34% 28%,#8fd3ff 0%,#5cb4f5 48%,#3b96e6 100%);color:#ffffff;box-shadow:0 4px 12px rgba(70,140,205,.38),0 0 0 3px #ffffff,inset 0 -2px 5px rgba(30,100,170,.25),inset 0 2px 4px rgba(255,255,255,.45);}
.hb-s-poster .hb-from{color:#5b84a6;opacity:1;}
.hb-s-poster .hb-wish{color:#1f78c8;font-weight:700;}
.hb-s-poster .hb-amt{color:#1f78c8;text-shadow:none;}
.hb-s-poster .hb-amt .y{color:#1f78c8;}
.hb-s-poster .hb-openview .hb-from{color:#5b84a6;}
.hb-s-poster .hb-foot{left:50%;right:auto;transform:translateX(-50%);bottom:8px;padding:2.5px 9px;border-radius:999px;background:#ffffff;border:1px solid #cfe6fb;color:#4f95d1;font-size:7.5px;letter-spacing:.1em;opacity:1;white-space:nowrap;box-shadow:0 1px 4px rgba(120,170,215,.25);}
.hb-s-poster .hb-body-art{height:56px;}
.hb-s-poster.hb-open .hb-flap{transform:translateY(-108%);}

/* ================= 拆红包 / 详情 全屏页 ================= */
.hb-detail-overlay{position:fixed;inset:0;z-index:9600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;animation:hbFadeIn .22s ease both;}
@keyframes hbFadeIn{from{opacity:0}to{opacity:1}}
@keyframes hbPopIn{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}
.hb-detail-close{position:absolute;top:calc(14px + env(safe-area-inset-top,0px));left:16px;width:38px;height:38px;border-radius:50%;border:none;background:rgba(255,255,255,.24);color:var(--hb-ink,#2a211b);font-size:24px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);}
.hb-detail-stage{animation:hbPopIn .32s cubic-bezier(.22,.9,.3,1.06) both;}
.hb-detail-stage .hb-pkt{zoom:1.46;cursor:default;box-shadow:0 26px 50px rgba(30,12,10,.3),0 6px 14px rgba(30,12,10,.18);}
.hb-detail-status{font-size:calc(13px * var(--app-font-scale,1));letter-spacing:.14em;color:var(--hb-sub,#6d5a4a);}

/* 全屏背景主题（发送页 / 详情页共用） */
.hb-bg-classic{--hb-ink:#5a3328;--hb-sub:#a77f6f;--hb-accent:#e2543e;--hb-line:rgba(185,115,90,.25);--hb-input:rgba(255,255,255,.72);--hb-btn-bg:linear-gradient(135deg,#f06a4b,#d9432f);--hb-btn-fg:#fff7ea;background:linear-gradient(165deg,#fff8f1 0%,#fdeee3 58%,#f9ded0 100%);}
.hb-bg-hashbrown{--hb-ink:#5a3828;--hb-sub:#a8755a;--hb-accent:#e85a3d;--hb-line:rgba(190,110,70,.25);--hb-input:rgba(255,255,255,.72);--hb-btn-bg:linear-gradient(135deg,#f47a4f,#e2482e);--hb-btn-fg:#fff7ea;background:linear-gradient(165deg,#fffaf2 0%,#fdf0df 58%,#fbe0c9 100%);}
.hb-bg-lantern{--hb-ink:#48221a;--hb-sub:#96705a;--hb-accent:#cb2a24;--hb-line:rgba(170,66,44,.24);--hb-input:rgba(255,255,255,.62);--hb-btn-bg:linear-gradient(135deg,#e9483a,#c2251f);--hb-btn-fg:#fff3d6;background:linear-gradient(165deg,#fff7ec 0%,#f9e3d3 58%,#f2d0be 100%);}
.hb-bg-koi{--hb-ink:#56251c;--hb-sub:#a5685a;--hb-accent:#d8432d;--hb-line:rgba(190,80,60,.28);--hb-input:rgba(255,255,255,.66);--hb-btn-bg:linear-gradient(135deg,#ec5b42,#cf3625);--hb-btn-fg:#fff3e4;background:linear-gradient(168deg,#fff4ea 0%,#fbe0d2 56%,#f6c9b7 100%);}
.hb-bg-poster{--hb-ink:#3f627e;--hb-sub:#7ea3c0;--hb-accent:#2f8fe0;--hb-line:rgba(110,165,210,.3);--hb-input:rgba(255,255,255,.72);--hb-btn-bg:linear-gradient(135deg,#7cc8ff,#3f9df0);--hb-btn-fg:#ffffff;background:linear-gradient(160deg,#f4fbff 0%,#e2f2ff 56%,#cfe9ff 100%);}

/* ================= 发红包全屏页 ================= */
.hb-send-overlay{position:fixed;inset:0;z-index:9500;display:flex;flex-direction:column;align-items:center;color:var(--hb-ink,#2a211b);overflow:hidden;animation:hbFadeIn .22s ease both;padding-bottom:env(safe-area-inset-bottom,0px);}
.hb-send-top{width:100%;max-width:560px;display:flex;align-items:center;justify-content:space-between;padding:calc(12px + env(safe-area-inset-top,0px)) 16px 4px;}
.hb-back-btn{width:40px;height:40px;border-radius:50%;border:none;background:var(--hb-input,rgba(255,255,255,.6));color:var(--hb-ink,#2a211b);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}
.hb-back-btn:active{transform:scale(.92);}
.hb-send-title{font-size:17px;font-weight:700;letter-spacing:.08em;color:var(--hb-ink,#2a211b);}
.hb-send-top-space{width:40px;height:40px;}
.hb-send-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:10px 0 6px;}
.hb-send-stage .hb-pkt{zoom:1.5;cursor:default;box-shadow:0 26px 50px rgba(30,12,10,.3),0 6px 14px rgba(30,12,10,.18);animation:hbPopIn .4s cubic-bezier(.22,.9,.3,1.06) both;}
.hb-send-form{width:100%;max-width:560px;padding:0 26px 26px;display:flex;flex-direction:column;align-items:center;gap:12px;}
.hb-send-amount-row{display:flex;align-items:baseline;justify-content:center;gap:4px;width:100%;border-bottom:1px solid var(--hb-line,rgba(0,0,0,.18));padding:2px 0 6px;}
.hb-send-yen{font-size:24px;font-weight:700;color:var(--hb-accent,#c92a24);}
.hb-send-amount{flex:1;min-width:0;max-width:220px;border:none;outline:none;background:transparent;text-align:left;font-family:Georgia,"Songti SC",serif;font-weight:800;font-size:38px;line-height:1.15;color:var(--hb-ink,#2a211b);padding:0 4px;}
.hb-send-amount::placeholder{color:var(--hb-sub,#8a6a52);opacity:.5;}
.hb-send-remark-row{width:100%;max-width:300px;}
.hb-send-remark{width:100%;border:none;outline:none;background:transparent;text-align:center;font:inherit;font-size:calc(14px * var(--app-font-scale,1));color:var(--hb-ink,#2a211b);letter-spacing:.05em;padding:6px 4px;}
.hb-send-remark::placeholder{color:var(--hb-sub,#8a6a52);opacity:.65;}
.hb-send-btn{width:100%;max-width:320px;height:48px;border:none;border-radius:24px;background:var(--hb-btn-bg,linear-gradient(135deg,#e84a3c,#c2251f));color:var(--hb-btn-fg,#fff);font:inherit;font-size:calc(16px * var(--app-font-scale,1));font-weight:700;letter-spacing:.1em;cursor:pointer;box-shadow:0 10px 22px rgba(0,0,0,.16);transition:transform .15s ease,opacity .15s ease;}
.hb-send-btn:active{transform:scale(.97);}
@media (min-width:600px){.hb-send-stage .hb-pkt{zoom:1.62;}}

/* ================= 极简支付密码弹层 ================= */
.hb-pwd-mask{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);opacity:0;transition:opacity .2s ease;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;}
.hb-pwd-mask.show{opacity:1;}
.hb-pwd-sheet{position:absolute;left:0;right:0;bottom:0;background:#f7f7f7;border-radius:16px 16px 0 0;padding-bottom:env(safe-area-inset-bottom,0px);transform:translateY(100%);transition:transform .3s cubic-bezier(.22,.8,.24,1);}
.hb-pwd-mask.show .hb-pwd-sheet{transform:translateY(0);}
.hb-pwd-sheet.shake{animation:hbPwdShake .4s ease;}
@keyframes hbPwdShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px)}40%{transform:translateX(7px)}60%{transform:translateX(-5px)}80%{transform:translateX(4px)}}
.hb-pwd-title{text-align:center;font-size:16px;font-weight:600;color:#111;letter-spacing:.02em;padding:22px 16px 18px;}
.hb-pwd-boxes{display:flex;justify-content:center;gap:7px;padding:0 22px 4px;}
.hb-pwd-box{width:43px;height:46px;border-radius:6px;background:#fff;border:1px solid #d9d9de;display:flex;align-items:center;justify-content:center;font-size:11px;color:#111;box-shadow:0 1px 0 rgba(0,0,0,.03);}
.hb-pwd-box.filled{border-color:#b9b9c0;background:#fff;}
.hb-pwd-error{height:20px;line-height:20px;text-align:center;font-size:12px;color:#fa5151;display:none;margin-top:8px;padding:0 16px;}
.hb-pwd-keys{display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:55px;margin-top:16px;background:#e2e2e6;gap:1px;border-top:1px solid #e2e2e6;}
.hb-pwd-key{border:none;background:#fff;font-family:inherit;font-size:24px;font-weight:500;color:#111;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;}
.hb-pwd-key:active{background:#e9e9ec;}
.hb-pwd-blank{background:#f7f7f7;pointer-events:none;}
.hb-pwd-blank:active{background:#f7f7f7;}
.hb-pwd-del svg{display:block;color:#111;}

/* ================= 个人红包样式选择页 ================= */
.hb-style-picker-overlay{position:fixed;inset:0;z-index:9800;background:#f7f3ee;display:flex;flex-direction:column;color:#2a211b;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif;animation:hbFadeIn .2s ease both;padding-bottom:env(safe-area-inset-bottom,0px);}
.hb-picker-top{width:100%;max-width:620px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;padding:calc(12px + env(safe-area-inset-top,0px)) 16px 8px;}
.hb-picker-back{width:40px;height:40px;border-radius:50%;border:none;background:rgba(255,255,255,.85);color:#3a2c22;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;box-shadow:0 2px 8px rgba(90,60,40,.08);}
.hb-picker-back:active{transform:scale(.92);}
.hb-picker-title{font-size:17px;font-weight:700;letter-spacing:.06em;color:#2a211b;}
.hb-picker-top-space{width:40px;height:40px;}
.hb-picker-scroll{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:10px 16px 28px;}
.hb-picker-grid{max-width:560px;margin:0 auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;}
.hb-picker-item{position:relative;border:2px solid transparent;background:#fff;border-radius:20px;padding:12px 8px 12px;display:flex;flex-direction:column;align-items:center;gap:8px;cursor:pointer;box-shadow:0 4px 16px rgba(100,60,40,.08);font:inherit;color:inherit;transition:border-color .18s ease,transform .18s ease,box-shadow .18s ease;-webkit-tap-highlight-color:transparent;appearance:none;-webkit-appearance:none;}
.hb-picker-item:active{transform:scale(.98);}
.hb-picker-item.on{border-color:#e2543e;box-shadow:0 8px 22px rgba(226,84,62,.18);}
.hb-picker-thumb{width:100%;height:206px;display:flex;align-items:center;justify-content:center;overflow:hidden;pointer-events:none;}
.hb-picker-thumb .hb-pkt{zoom:.68;cursor:default;pointer-events:none;box-shadow:0 8px 20px rgba(30,12,10,.2);}
.hb-picker-thumb .hb-pkt:active{transform:none;}
.hb-picker-name{font-size:calc(14px * var(--app-font-scale,1));font-weight:600;color:#3a2c22;line-height:1.2;}
.hb-picker-check{position:absolute;top:9px;right:9px;width:22px;height:22px;border-radius:50%;background:#e2543e;color:#fff;display:none;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(200,60,40,.3);}
.hb-picker-check svg{width:13px;height:13px;display:block;}
.hb-picker-item.on .hb-picker-check{display:flex;}
@media (min-width:520px){.hb-picker-thumb .hb-pkt{zoom:.78;}.hb-picker-thumb{height:238px;}}
`;
        document.head.appendChild(st);
    }
    function initHongbao() {
        injectCss();
        bindStyleSettingEntries();
        refreshStyleSettingLabels();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initHongbao);
    } else {
        initHongbao();
    }
})();