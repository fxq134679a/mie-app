/* ============ 信箱信封皮肤（4 套纯代码立体样式） ============
 * 由 _design/envelopes/envelope_styles.html 的 1/2/4/5 套抽取而来（排除第 3 套复古航空）。
 * 运行时只输出 SVG 正反面皮肤；名字、日期、ID 均按每封信动态替换。
 * 对外：window.MailboxEnvelopes.skin(style, side, opts)
 */
(() => {
    'use strict';
    const STYLE_IDS = ['cream', 'midnight', 'sakura', 'emerald'];
    const STYLE_META = {
        "cream": {
                "name": "奶油法式 · 火漆",
                "short": "奶油法式",
                "desc": "奶油棉纸 · 火漆花枝",
                "hue": 12
        },
        "midnight": {
                "name": "午夜星图 · 烫金",
                "short": "午夜星图",
                "desc": "深蓝星图 · 烫金星月",
                "hue": 40
        },
        "sakura": {
                "name": "樱花和纸 · 水引",
                "short": "樱花和纸",
                "desc": "粉和纸 · 水引花结",
                "hue": 342
        },
        "emerald": {
                "name": "墨绿植物 · 铜版压纹",
                "short": "墨绿植物",
                "desc": "墨绿卡纸 · 铜金叶枝",
                "hue": 158
        }
};

    const DEFS = `<filter id="mbEnvPaperGrain" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency=".82" numOctaves="3" seed="11" result="n"/>
      <feColorMatrix in="n" type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="linear" slope=".6"/></feComponentTransfer>
    </filter>
    <filter id="mbEnvFiberPaper" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency=".012 .72" numOctaves="2" seed="5" result="n"/>
      <feColorMatrix in="n" type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="linear" slope=".5"/></feComponentTransfer>
    </filter>
    <filter id="mbEnvSoftShadow" x="-35%" y="-35%" width="170%" height="180%">
      <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#23170e" flood-opacity=".38"/>
    </filter>
    <filter id="mbEnvWaxShadow" x="-45%" y="-45%" width="190%" height="200%">
      <feDropShadow dx="1" dy="4" stdDeviation="3.2" flood-color="#1a0d07" flood-opacity=".5"/>
    </filter>
    <filter id="mbEnvStampShadow" x="-45%" y="-45%" width="190%" height="200%">
      <feDropShadow dx="1.4" dy="2.6" stdDeviation="2" flood-color="#000" flood-opacity=".32"/>
    </filter>
    <filter id="mbEnvBlur2"><feGaussianBlur stdDeviation="2"/></filter>
    <filter id="mbEnvBlur4"><feGaussianBlur stdDeviation="4"/></filter>

    <!-- 樱花花型 -->
    <g id="mbEnvSakuraFlower">
      <g fill="#f8c5ce" stroke="#d9889a" stroke-width=".45">
        <ellipse rx="5.4" ry="3.1" transform="rotate(0) translate(0 -5.2)"/>
        <ellipse rx="5.4" ry="3.1" transform="rotate(72) translate(0 -5.2)"/>
        <ellipse rx="5.4" ry="3.1" transform="rotate(144) translate(0 -5.2)"/>
        <ellipse rx="5.4" ry="3.1" transform="rotate(216) translate(0 -5.2)"/>
        <ellipse rx="5.4" ry="3.1" transform="rotate(288) translate(0 -5.2)"/>
      </g>
      <circle r="1.9" fill="#cc5670"/>
      <circle r=".8" fill="#f7d68e"/>
    </g>
    <!-- 墨绿烫金叶片 -->
    <g id="mbEnvGoldLeaf">
      <path d="M0 0C7-11 22-14 37-7C30 5 13 11 0 0Z" fill="none" stroke="#d6b475" stroke-width=".95"/>
      <path d="M3-1C14-3 24-5 33-7" fill="none" stroke="#ecd49e" stroke-width=".45" opacity=".8"/>
      <path d="M11-5L15-10 M17-6L23-11 M22-6L29-9 M8-4L10 2 M15-5L18 1 M22-6L25-1" fill="none" stroke="#c6a05d" stroke-width=".4" opacity=".75"/>
    </g>
    <g id="mbEnvGoldFlower">
      <g fill="none" stroke="#d6b475" stroke-width=".8">
        <path d="M0 0C-6-8-4-16 0-19C4-16 6-8 0 0Z"/>
        <path d="M0 0C8-6 16-4 19 0C16 4 8 6 0 0Z"/>
        <path d="M0 0C-8 6-16 4-19 0C-16-4-8-6 0 0Z"/>
        <path d="M0 0C6 8 4 16 0 19C-4 16-6 8 0 0Z"/>
        <path d="M0 0C2-9 9-14 13-14C12-9 7-3 0 0Z"/>
      </g>
      <circle r="2.2" fill="#e8cc93" stroke="#9d7a3d" stroke-width=".4"/>
    </g>`;

    const escSvg = (v) => String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const pad2 = (n) => String(n).padStart(2, '0');

    function verticalName(raw) {
        const chars = Array.from(String(raw || '').trim() || 'TA').slice(0, 3);
        return chars.map((ch, i) => `<tspan x="13" dy="${i === 0 ? 5 : 16}">${escSvg(ch)}</tspan>`).join('');
    }

    const BUILD = {
        cream: {
            front: (uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) => `<defs>
              <linearGradient id="${uid}s1fPaper" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#fffbf2"/><stop offset=".48" stop-color="#f4e9d6"/><stop offset="1" stop-color="#e6d4b8"/>
              </linearGradient>
              <radialGradient id="${uid}s1fGlow" cx=".28" cy=".16" r=".92">
                <stop offset="0" stop-color="#fff" stop-opacity=".58"/><stop offset=".52" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#8a6a3f" stop-opacity=".2"/>
              </radialGradient>
              <linearGradient id="${uid}s1Gold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#ebd29c"/><stop offset=".48" stop-color="#b68e4d"/><stop offset="1" stop-color="#8c6730"/>
              </linearGradient>
            </defs>
            <rect width="600" height="324" fill="url(#${uid}s1fPaper)"/>
            <rect width="600" height="324" fill="url(#${uid}s1fGlow)"/>
            <rect width="600" height="324" filter="url(#mbEnvPaperGrain)" opacity=".14" style="mix-blend-mode:overlay"/>

            <rect x="17" y="17" width="566" height="290" rx="5" fill="none" stroke="#b39660" stroke-width="1.1" opacity=".72"/>
            <rect x="22" y="22" width="556" height="280" rx="3" fill="none" stroke="#b39660" stroke-width=".55" opacity=".5"/>
            <g stroke="#b39660" stroke-width=".8" fill="none" opacity=".7">
              <path d="M27 42V27h15 M573 42V27h-15 M27 282v15h15 M573 282v15h-15"/>
            </g>

            <!-- 顶部徽章 -->
            <g transform="translate(300 50)">
              <path d="M-96 0h56 M40 0h56" stroke="#b39660" stroke-width=".65" opacity=".65"/>
              <circle cx="-99" cy="0" r="1.2" fill="#b39660"/><circle cx="99" cy="0" r="1.2" fill="#b39660"/>
              <circle r="13" fill="none" stroke="url(#${uid}s1Gold)" stroke-width=".9"/>
              <circle r="10" fill="none" stroke="#b39660" stroke-width=".4" opacity=".7"/>
              <text y="4.4" text-anchor="middle" font-family="Palatino Linotype, Georgia, serif" font-size="13" fill="#8e6a32">M</text>
            </g>
            <text x="300" y="79" text-anchor="middle" font-family="Georgia, serif" font-size="6.5" letter-spacing="3.4" fill="#9c8155">ATELIER DE CORRESPONDANCE</text>

            <!-- 邮票 -->
            <g transform="rotate(2.4 532 74)" filter="url(#mbEnvStampShadow)">
              <rect x="505" y="39" width="56" height="69" rx="2.5" fill="#fffdf8"/>
              <rect x="509" y="43" width="48" height="61" fill="#efe1c9"/>
              <rect x="509" y="43" width="48" height="61" fill="none" stroke="#b39660" stroke-width=".6"/>
              <g transform="translate(533 69)" fill="none" stroke="#8a6630" stroke-width=".75">
                <circle r="6.2"/>
                <path d="M0-5.5c2.6 1.8 2.6 3.8 0 5.5c-2.6-1.7-2.6-3.7 0-5.5z" fill="#c99f66" opacity=".65"/>
                <path d="M0 6v17 M0 16c-5-3-7-6-8-10 M0 19c5-3 7-6 8-10"/>
                <ellipse cx="-7" cy="10" rx="4" ry="1.9" transform="rotate(-38 -7 10)" fill="#a7a07b" opacity=".75"/>
                <ellipse cx="7" cy="13" rx="4" ry="1.9" transform="rotate(38 7 13)" fill="#a7a07b" opacity=".75"/>
              </g>
              <text x="533" y="101" text-anchor="middle" font-family="Georgia, serif" font-size="5" letter-spacing="1" fill="#8a6630">PARIS</text>
            </g>
            <!-- 邮戳 -->
            <g transform="translate(469 93)" fill="none" stroke="#7c5d43" opacity=".46">
              <circle r="26" stroke-width="1.15"/><circle r="20.5" stroke-width=".55"/>
              <path d="M-71-8c9 0 14-3 18-7 M-70 0c10 0 16-2 20-6 M-70 8c9 0 15-1 19-5 M-69 16c7 0 12-2 15-5" stroke-width="1"/>
              <text y="-4" text-anchor="middle" font-size="5.5" letter-spacing="1.6" fill="#7c5d43" stroke="none" font-family="Georgia">PARIS</text>
              <text y="6" text-anchor="middle" font-size="5.5" letter-spacing="1.3" fill="#7c5d43" stroke="none" font-family="Georgia">${monthYear}</text>
              <path d="M-9 13l18 5" stroke-width=".65"/>
            </g>

            <!-- 地址 -->
            <text x="64" y="114" font-family="Segoe Script, Ink Free, cursive" font-size="20" fill="#b08a52">À</text>
            <text x="96" y="113" font-family="Georgia, serif" font-style="italic" font-size="8" letter-spacing="2.2" fill="#9c8155">POUR</text>
            <text x="64" y="155" font-family="Segoe Script, Ink Free, cursive" font-size="34" fill="#4a3927">Someone dear</text>
            <g stroke="#a78d6b" stroke-width=".9" opacity=".75">
              <path d="M64 190h246 M64 221h226 M64 252h186"/>
            </g>
            <text x="64" y="174" font-family="Georgia, serif" font-size="6.2" letter-spacing="1.8" fill="#a78d6b">ADDRESS</text>

            <!-- 右下花枝 -->
            <g transform="translate(548 304)" fill="none" stroke="#7d8468" stroke-width="1" opacity=".9">
              <path d="M0 0c-18-8-28-24-34-44"/>
              <g fill="#8e967a" stroke="none" opacity=".78">
                <ellipse cx="-9" cy="-9" rx="7" ry="2.6" transform="rotate(-35 -9 -9)"/>
                <ellipse cx="-16" cy="-18" rx="7" ry="2.4" transform="rotate(30 -16 -18)"/>
                <ellipse cx="-20" cy="-28" rx="6.5" ry="2.3" transform="rotate(-35 -20 -28)"/>
                <ellipse cx="-27" cy="-36" rx="6" ry="2.1" transform="rotate(32 -27 -36)"/>
                <ellipse cx="-32" cy="-45" rx="5.2" ry="1.9" transform="rotate(-32 -32 -45)"/>
              </g>
            </g>
            <text x="64" y="297" font-family="Georgia, serif" font-size="5.8" letter-spacing="2.2" fill="#9c8155">${dateShort} · N° 01</text>
            <text x="476" y="297" text-anchor="end" font-family="Georgia, serif" font-size="5.8" letter-spacing="2" fill="#9c8155">FROM · ${fromName}</text>`,
            back: (uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) => `<defs>
              <linearGradient id="${uid}s1bPaper" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#fbf5e9"/><stop offset=".55" stop-color="#f0e2cc"/><stop offset="1" stop-color="#e1ceb0"/>
              </linearGradient>
              <linearGradient id="${uid}s1bFlap" x1="0" y1="0" x2="0" y2="205" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#fcf7ec"/><stop offset=".58" stop-color="#f0e1ca"/><stop offset="1" stop-color="#e3d0b3"/>
              </linearGradient>
              <radialGradient id="${uid}s1bWax" cx=".36" cy=".3" r=".78">
                <stop offset="0" stop-color="#cf7850"/><stop offset=".42" stop-color="#a64d30"/><stop offset=".82" stop-color="#74291a"/><stop offset="1" stop-color="#501a11"/>
              </radialGradient>
              <linearGradient id="${uid}s1bGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#ead09a"/><stop offset=".5" stop-color="#b58d4b"/><stop offset="1" stop-color="#8d6830"/>
              </linearGradient>
            </defs>
            <rect width="600" height="324" fill="url(#${uid}s1bPaper)"/>
            <rect width="600" height="324" filter="url(#mbEnvPaperGrain)" opacity=".15" style="mix-blend-mode:overlay"/>
            <rect x="17" y="17" width="566" height="290" rx="5" fill="none" stroke="#b39660" stroke-width="1" opacity=".55"/>

            <!-- 侧折痕 -->
            <path d="M3 321L210 142 M597 321L390 142" stroke="#bfa987" stroke-width=".8" opacity=".48"/>
            <path d="M3 322L210 144 M597 322L390 144" stroke="#fffdf8" stroke-width=".6" opacity=".5"/>
            <!-- 封盖投影 -->
            <path d="M3 7H597L330 174Q300 192 270 174Z" fill="#5d442b" opacity=".3" filter="url(#mbEnvBlur2)"/>
            <!-- 封盖 -->
            <path d="M3 3H597L330 170Q300 188 270 170Z" fill="url(#${uid}s1bFlap)"/>
            <path d="M3 3H597L330 170Q300 188 270 170Z" fill="none" stroke="#cbb795" stroke-width="1"/>
            <path d="M7 6H593L329 167Q300 184 271 167Z" fill="none" stroke="#fffefa" stroke-width=".75" opacity=".65"/>
            <path d="M270 174L3 320 M330 174L597 320" stroke="#bca789" stroke-width=".8" opacity=".34"/>

            <!-- 花枝（压在火漆下） -->
            <g transform="translate(326 174) rotate(8)" fill="none" stroke="#7d8468" stroke-width="1.2">
              <path d="M0 0c18-6 35-18 46-36"/>
              <g fill="#8e967a" stroke="none" opacity=".9">
                <ellipse cx="13" cy="-7" rx="8" ry="2.8" transform="rotate(-22 13 -7)"/>
                <ellipse cx="22" cy="-14" rx="7.5" ry="2.5" transform="rotate(34 22 -14)"/>
                <ellipse cx="30" cy="-22" rx="7" ry="2.3" transform="rotate(-20 30 -22)"/>
                <ellipse cx="39" cy="-30" rx="6" ry="2.1" transform="rotate(36 39 -30)"/>
              </g>
            </g>
            <g transform="translate(274 176) rotate(170)" fill="none" stroke="#7d8468" stroke-width="1" opacity=".85">
              <path d="M0 0c12-3 22-10 28-20"/>
              <g fill="#8e967a" stroke="none" opacity=".8">
                <ellipse cx="9" cy="-4" rx="5.5" ry="2" transform="rotate(-24 9 -4)"/>
                <ellipse cx="17" cy="-11" rx="5" ry="1.8" transform="rotate(32 17 -11)"/>
              </g>
            </g>

            <!-- 火漆 -->
            <g transform="translate(300 179)" filter="url(#mbEnvWaxShadow)">
              <path d="M0-29C9-31 18-27 23-21C32-19 37-10 35-2C39 7 35 17 28 22C24 30 13 33 5 31C-3 36-14 33-20 27C-29 26-36 17-36 8C-40-1-36-11-29-17C-25-25-15-30-7-28C-4-29-2-29 0-29Z" fill="url(#${uid}s1bWax)"/>
              <path d="M-1-25C9-27 17-22 21-17C29-15 32-7 30 0C34 8 30 16 24 20C20 27 11 29 4 27C-4 31-13 28-18 23C-26 22-31 14-31 6C-35-2-31-10-25-15C-21-22-13-26-6-24" fill="none" stroke="#e9a985" stroke-width="1.2" opacity=".45"/>
              <circle r="19.5" fill="#6b291b" opacity=".35"/>
              <circle r="19.5" fill="none" stroke="#e2a27a" stroke-width="1" opacity=".6"/>
              <circle r="17" fill="none" stroke="#571f14" stroke-width="1" opacity=".85"/>
              <text x="0" y="5.5" text-anchor="middle" font-family="Palatino Linotype, Georgia, serif" font-size="19" fill="#f7d8be" opacity=".95" style="filter:drop-shadow(0 1px 0 #5b2316)">M</text>
              <path d="M-7 10c4 3 10 3 14 0" stroke="#f5d2b6" stroke-width="1" fill="none" opacity=".6"/>
            </g>

            <text x="300" y="276" text-anchor="middle" font-family="Georgia, serif" font-size="6.2" letter-spacing="2.8" fill="#8d7350">FROM</text>
            <text x="300" y="299" text-anchor="middle" font-family="Segoe Script, Ink Free, cursive" font-size="17" fill="#5a4631">${fromName}</text>`
        },
        midnight: {
            front: (uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) => `<defs>
              <linearGradient id="${uid}s2fBg" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#0a1730"/><stop offset=".5" stop-color="#132848"/><stop offset="1" stop-color="#1c3a5c"/>
              </linearGradient>
              <radialGradient id="${uid}s2fNebula1" cx=".74" cy=".18" r=".6">
                <stop offset="0" stop-color="#6d6bb8" stop-opacity=".6"/><stop offset=".5" stop-color="#34578e" stop-opacity=".28"/><stop offset="1" stop-color="#0a1730" stop-opacity="0"/>
              </radialGradient>
              <radialGradient id="${uid}s2fNebula2" cx=".12" cy=".92" r=".65">
                <stop offset="0" stop-color="#2d8a8a" stop-opacity=".32"/><stop offset="1" stop-color="#0a1730" stop-opacity="0"/>
              </radialGradient>
              <linearGradient id="${uid}s2Gold" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#f8e5b1"/><stop offset=".28" stop-color="#d4ae68"/><stop offset=".52" stop-color="#f8e8bb"/><stop offset=".76" stop-color="#b68c49"/><stop offset="1" stop-color="#eed49a"/>
              </linearGradient>
              <radialGradient id="${uid}s2Glow" cx=".5" cy=".5" r=".5">
                <stop offset="0" stop-color="#ffeab5" stop-opacity=".5"/><stop offset="1" stop-color="#ffeab5" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <rect width="600" height="324" fill="url(#${uid}s2fBg)"/>
            <rect width="600" height="324" fill="url(#${uid}s2fNebula1)"/>
            <rect width="600" height="324" fill="url(#${uid}s2fNebula2)"/>
            <rect width="600" height="324" filter="url(#mbEnvPaperGrain)" opacity=".18" style="mix-blend-mode:screen"/>

            <!-- 星点 -->
            <g fill="#f4dfae">
              <circle cx="38" cy="42" r=".9" opacity=".8"/><circle cx="78" cy="71" r=".6" opacity=".6"/><circle cx="124" cy="38" r="1.1" opacity=".85"/>
              <circle cx="166" cy="86" r=".6" opacity=".55"/><circle cx="204" cy="48" r=".8" opacity=".7"/><circle cx="242" cy="94" r=".55" opacity=".5"/>
              <circle cx="358" cy="48" r=".7" opacity=".65"/><circle cx="392" cy="86" r=".55" opacity=".5"/><circle cx="430" cy="42" r=".9" opacity=".75"/>
              <circle cx="486" cy="132" r=".6" opacity=".55"/><circle cx="532" cy="164" r=".9" opacity=".7"/><circle cx="562" cy="126" r=".6" opacity=".55"/>
              <circle cx="566" cy="220" r=".8" opacity=".6"/><circle cx="520" cy="252" r=".55" opacity=".5"/><circle cx="472" cy="286" r=".9" opacity=".7"/>
              <circle cx="388" cy="296" r=".6" opacity=".55"/><circle cx="328" cy="272" r=".55" opacity=".45"/><circle cx="240" cy="286" r=".8" opacity=".65"/>
              <circle cx="150" cy="262" r=".6" opacity=".55"/><circle cx="64" cy="278" r=".85" opacity=".7"/><circle cx="44" cy="168" r=".65" opacity=".55"/>
              <circle cx="92" cy="206" r=".9" opacity=".7"/><circle cx="132" cy="160" r=".55" opacity=".45"/><circle cx="212" cy="232" r=".7" opacity=".6"/>
              <circle cx="292" cy="38" r=".6" opacity=".55"/><circle cx="312" cy="292" r=".65" opacity=".6"/><circle cx="412" cy="260" r=".7" opacity=".65"/>
            </g>
            <!-- 星座连线 -->
            <g fill="none" stroke="#d9b76f" stroke-width=".55" opacity=".55">
              <path d="M44 70L78 56L112 72L98 102L64 116Z"/>
              <path d="M532 164L558 186L544 214L516 202Z"/>
              <path d="M472 286L500 270L520 252"/>
            </g>
            <g fill="#fff0c8">
              <circle cx="44" cy="70" r="1.4"/><circle cx="78" cy="56" r="1"/><circle cx="112" cy="72" r="1.2"/><circle cx="98" cy="102" r=".85"/><circle cx="64" cy="116" r="1"/>
              <circle cx="532" cy="164" r="1.2"/><circle cx="558" cy="186" r=".9"/><circle cx="544" cy="214" r="1"/><circle cx="516" cy="202" r=".8"/>
            </g>

            <!-- 烫金边框 -->
            <rect x="16" y="16" width="568" height="292" rx="6" fill="none" stroke="url(#${uid}s2Gold)" stroke-width="1.3"/>
            <rect x="22" y="22" width="556" height="280" rx="4" fill="none" stroke="url(#${uid}s2Gold)" stroke-width=".5" opacity=".7"/>
            <g fill="#f2dca6" opacity=".9">
              <path d="M30 24l2.2 4.4 4.4-2.2-2.2 4.4 4.4 2.2-4.4 2.2 2.2 4.4-4.4-2.2L30 40l-2.2-4.4-4.4 2.2 2.2-4.4-4.4-2.2 4.4-2.2-2.2-4.4 4.4 2.2z" transform="translate(0 -14)" opacity=".55"/>
            </g>

            <!-- 顶部星月徽章 -->
            <g transform="translate(300 58)">
              <circle r="34" fill="url(#${uid}s2Glow)"/>
              <ellipse rx="58" ry="15" fill="none" stroke="#dcb971" stroke-width=".6" opacity=".7" transform="rotate(-12)"/>
              <ellipse rx="72" ry="20" fill="none" stroke="#dcb971" stroke-width=".4" opacity=".4" transform="rotate(14)"/>
              <path d="M-10-15A17 17 0 1 0 11 13A13.5 13.5 0 1 1-10-15Z" fill="url(#${uid}s2Gold)" filter="url(#mbEnvSoftShadow)"/>
              <path d="M14-11l1.8 3.8 3.8 1.8-3.8 1.8L14 0l-1.8-3.6-3.8-1.8 3.8-1.8z" fill="#fae9bd"/>
              <circle cx="-35" cy="6" r="1.2" fill="#f7e6b8"/><circle cx="37" cy="-4" r="1" fill="#f7e6b8"/><circle cx="-24" cy="-22" r=".8" fill="#f7e6b8"/>
            </g>
            <text x="300" y="105" text-anchor="middle" font-family="Georgia, serif" font-size="6.6" letter-spacing="4.4" fill="#c8a564">POSTE CÉLESTE</text>

            <!-- 标题排版（居中，与 01 左对齐不同） -->
            <text x="300" y="142" text-anchor="middle" font-family="Palatino Linotype, Georgia, serif" font-style="italic" font-size="24" fill="url(#${uid}s2Gold)">To the one beneath</text>
            <text x="300" y="170" text-anchor="middle" font-family="Palatino Linotype, Georgia, serif" font-style="italic" font-size="24" fill="url(#${uid}s2Gold)">the same stars</text>
            <g stroke="#d9b76f" stroke-width=".6" opacity=".75">
              <path d="M186 188h88 M326 188h88"/>
            </g>
            <path d="M300 182l2.4 5 5 2.4-5 2.4-2.4 5-2.4-5-5-2.4 5-2.4z" fill="#f7e3ac" transform="translate(0 1)"/>
            <g stroke="#d9b76f" stroke-width=".55" opacity=".55">
              <path d="M170 212h260 M190 236h220 M214 260h172"/>
            </g>

            <!-- 邮票 -->
            <g transform="rotate(2.2 532 72)" filter="url(#mbEnvStampShadow)">
              <rect x="505" y="38" width="54" height="68" rx="2.5" fill="#0d1d38" stroke="url(#${uid}s2Gold)" stroke-width="1"/>
              <rect x="509" y="42" width="46" height="60" fill="none" stroke="url(#${uid}s2Gold)" stroke-width=".5"/>
              <g transform="translate(532 66)" fill="none" stroke="#e3c37f" stroke-width=".7">
                <circle cx="-15" cy="0" r="4"/><path d="M-19 0a4 4 0 0 0 8 0" fill="#e3c37f" opacity=".7"/>
                <circle cx="0" cy="0" r="4" fill="#e3c37f" opacity=".5"/>
                <circle cx="15" cy="0" r="4"/><circle cx="15" cy="0" r="4" fill="#e3c37f" opacity=".22"/>
                <circle cx="6" cy="-9" r=".8" fill="#f8e6b7" stroke="none"/><circle cx="-7" cy="10" r=".7" fill="#f8e6b7" stroke="none"/>
                <path d="M-22 17h44" opacity=".5"/>
              </g>
              <text x="532" y="98" text-anchor="middle" font-family="Georgia, serif" font-size="4.6" letter-spacing="1.1" fill="#e3c37f">LUNA · 02</text>
            </g>
            <!-- 金印邮戳 -->
            <g transform="translate(468 92)" fill="none" stroke="#d6b572" opacity=".55">
              <circle r="25.5" stroke-width="1"/><circle r="20" stroke-width=".5"/>
              <path d="M-70-7c9 0 14-3 18-7 M-69 0c10 0 16-2 20-6 M-69 8c9 0 15-1 19-5" stroke-width=".9"/>
              <text y="-3.5" text-anchor="middle" font-size="5" letter-spacing="1.6" fill="#e3c37f" stroke="none" font-family="Georgia">CELESTE</text>
              <text y="6.5" text-anchor="middle" font-size="5" letter-spacing="1.2" fill="#e3c37f" stroke="none" font-family="Georgia">${timeShort} · ${year}</text>
            </g>

            <!-- 四角文字 -->
            <text x="38" y="306" font-family="Georgia, serif" font-size="5.4" letter-spacing="2.4" fill="#c8a564">${dateShort} · N° 02</text>
            <text x="562" y="306" text-anchor="end" font-family="Georgia, serif" font-size="5.4" letter-spacing="2.2" fill="#c8a564">FROM · ${fromName}</text>`,
            back: (uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) => `<defs>
              <linearGradient id="${uid}s2bBg" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#0b1831"/><stop offset=".55" stop-color="#132846"/><stop offset="1" stop-color="#1a3556"/>
              </linearGradient>
              <linearGradient id="${uid}s2bFlap" x1="0" y1="0" x2="0" y2="200" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#1c385b"/><stop offset=".6" stop-color="#132846"/><stop offset="1" stop-color="#0d1d37"/>
              </linearGradient>
              <radialGradient id="${uid}s2bNebula" cx=".5" cy=".44" r=".62">
                <stop offset="0" stop-color="#4f5fa0" stop-opacity=".38"/><stop offset=".6" stop-color="#223c66" stop-opacity=".12"/><stop offset="1" stop-color="#0b1831" stop-opacity="0"/>
              </radialGradient>
              <linearGradient id="${uid}s2bGold" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#f8e5b1"/><stop offset=".3" stop-color="#cfaa63"/><stop offset=".55" stop-color="#f6e3b2"/><stop offset=".8" stop-color="#b58a47"/><stop offset="1" stop-color="#edd39a"/>
              </linearGradient>
              <radialGradient id="${uid}s2bWax" cx=".35" cy=".28" r=".8">
                <stop offset="0" stop-color="#f8e2a7"/><stop offset=".38" stop-color="#dab166"/><stop offset=".76" stop-color="#a5752f"/><stop offset="1" stop-color="#684516"/>
              </radialGradient>
            </defs>
            <rect width="600" height="324" fill="url(#${uid}s2bBg)"/>
            <rect width="600" height="324" fill="url(#${uid}s2bNebula)"/>
            <rect width="600" height="324" filter="url(#mbEnvPaperGrain)" opacity=".18" style="mix-blend-mode:screen"/>
            <rect x="16" y="16" width="568" height="292" rx="6" fill="none" stroke="url(#${uid}s2bGold)" stroke-width="1.2"/>
            <rect x="22" y="22" width="556" height="280" rx="4" fill="none" stroke="url(#${uid}s2bGold)" stroke-width=".5" opacity=".65"/>

            <!-- 星点 -->
            <g fill="#f4dfae">
              <circle cx="42" cy="58" r=".9" opacity=".75"/><circle cx="92" cy="116" r=".6" opacity=".6"/><circle cx="60" cy="246" r=".8" opacity=".65"/>
              <circle cx="124" cy="278" r=".6" opacity=".55"/><circle cx="176" cy="56" r=".7" opacity=".6"/><circle cx="462" cy="54" r=".9" opacity=".7"/>
              <circle cx="520" cy="104" r=".6" opacity=".55"/><circle cx="546" cy="240" r=".85" opacity=".65"/><circle cx="498" cy="278" r=".6" opacity=".55"/>
              <circle cx="440" cy="264" r=".7" opacity=".6"/><circle cx="160" cy="244" r=".55" opacity=".5"/><circle cx="330" cy="48" r=".6" opacity=".55"/>
              <circle cx="272" cy="290" r=".7" opacity=".6"/><circle cx="382" cy="286" r=".55" opacity=".5"/><circle cx="236" cy="62" r=".55" opacity=".5"/>
            </g>

            <!-- 封盖 -->
            <path d="M3 7H597L330 174Q300 192 270 174Z" fill="#020811" opacity=".55" filter="url(#mbEnvBlur2)"/>
            <path d="M3 3H597L330 170Q300 188 270 170Z" fill="url(#${uid}s2bFlap)"/>
            <path d="M3 3H597L330 170Q300 188 270 170Z" fill="none" stroke="url(#${uid}s2bGold)" stroke-width="1.3"/>
            <path d="M7 6H593L329 167Q300 184 271 167Z" fill="none" stroke="#f6e4b4" stroke-width=".6" opacity=".5"/>
            <path d="M3 321L210 142 M597 321L390 142" stroke="url(#${uid}s2bGold)" stroke-width=".6" opacity=".38"/>
            <path d="M270 174L3 320 M330 174L597 320" stroke="url(#${uid}s2bGold)" stroke-width=".5" opacity=".32"/>

            <!-- 星盘 -->
            <g transform="translate(300 176)" fill="none" stroke="url(#${uid}s2bGold)">
              <circle r="82" stroke-width=".85" opacity=".65"/>
              <circle r="75" stroke-width=".45" opacity=".45" stroke-dasharray="2 5"/>
              <ellipse rx="104" ry="34" stroke-width=".65" opacity=".6" transform="rotate(-18)"/>
              <ellipse rx="104" ry="34" stroke-width=".45" opacity=".4" transform="rotate(22)"/>
              <path d="M-82 0H82 M0-82V82 M-58-58L58 58 M58-58L-58 58" stroke-width=".35" opacity=".28"/>
            </g>
            <g fill="#f8e5b4">
              <circle cx="224" cy="128" r="1.4"/><circle cx="376" cy="126" r="1.2"/><circle cx="394" cy="202" r="1.3"/>
              <circle cx="210" cy="216" r="1"/><circle cx="300" cy="88" r="1.5"/><circle cx="258" cy="252" r="1.1"/><circle cx="346" cy="250" r="1"/>
            </g>
            <g fill="none" stroke="#d9b76f" stroke-width=".55" opacity=".6">
              <path d="M300 88L376 126L394 202L346 250L258 252L210 216L224 128Z"/>
            </g>

            <!-- 金星火漆 -->
            <g transform="translate(300 178)" filter="url(#mbEnvWaxShadow)">
              <path d="M0-29C9-31 18-27 23-21C32-19 37-10 35-2C39 7 35 17 28 22C24 30 13 33 5 31C-3 36-14 33-20 27C-29 26-36 17-36 8C-40-1-36-11-29-17C-25-25-15-30-7-28C-4-29-2-29 0-29Z" fill="url(#${uid}s2bWax)"/>
              <path d="M-1-25C9-27 17-22 21-17C29-15 32-7 30 0C34 8 30 16 24 20C20 27 11 29 4 27C-4 31-13 28-18 23C-26 22-31 14-31 6C-35-2-31-10-25-15C-21-22-13-26-6-24" fill="none" stroke="#fff1c8" stroke-width="1.2" opacity=".62"/>
              <circle r="19.5" fill="#8a5c20" opacity=".26"/>
              <circle r="19" fill="none" stroke="#6f4a18" stroke-width="1" opacity=".8"/>
              <circle r="16.7" fill="none" stroke="#fbe8b7" stroke-width=".7" opacity=".7"/>
              <path d="M-8-8A11 11 0 1 0 8 7A8.5 8.5 0 1 1-8-8Z" fill="#fff0c5" opacity=".92"/>
              <path d="M8-7l1.3 2.9 2.9 1.3-2.9 1.3L8 1.4 6.7-1.5 3.8-2.8l2.9-1.3z" fill="#fff4d4"/>
            </g>

            <!-- 底部铭文 -->
            <g stroke="url(#${uid}s2bGold)" stroke-width=".6" opacity=".55">
              <path d="M206 282h64 M330 282h64"/>
            </g>
            <text x="300" y="298" text-anchor="middle" font-family="Georgia, serif" font-size="6" letter-spacing="3.2" fill="#d8b777" paint-order="stroke" stroke="#0d1f38" stroke-width="2.2">FROM · ${fromName} · ${year}</text>`
        },
        sakura: {
            front: (uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) => `<defs>
              <linearGradient id="${uid}s4fPaper" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#f9dedb"/><stop offset=".5" stop-color="#f0c9c5"/><stop offset="1" stop-color="#e2b3b0"/>
              </linearGradient>
              <radialGradient id="${uid}s4fLight" cx=".3" cy=".2" r=".9">
                <stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#9a5b62" stop-opacity=".18"/>
              </radialGradient>
              <linearGradient id="${uid}s4Band" x1="0" y1="0" x2="0" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#fffdfa"/><stop offset=".55" stop-color="#fbf3ed"/><stop offset="1" stop-color="#f3e4dc"/>
              </linearGradient>
              <linearGradient id="${uid}s4Cord" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#f08ba1"/><stop offset=".5" stop-color="#d45575"/><stop offset="1" stop-color="#a93655"/>
              </linearGradient>
              <linearGradient id="${uid}s4GoldCord" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#f3d9a0"/><stop offset=".55" stop-color="#c99d55"/><stop offset="1" stop-color="#9c7334"/>
              </linearGradient>
              <pattern id="${uid}s4Washi" width="90" height="90" patternUnits="userSpaceOnUse">
                <path d="M0 20c30 4 60-6 90 0 M0 58c24-8 56 8 90 2" fill="none" stroke="#fff" stroke-width=".7" opacity=".35"/>
              </pattern>
            </defs>
            <rect width="600" height="324" fill="url(#${uid}s4fPaper)"/>
            <rect width="600" height="324" fill="url(#${uid}s4Washi)" opacity=".55"/>
            <rect width="600" height="324" fill="url(#${uid}s4fLight)"/>
            <rect width="600" height="324" filter="url(#mbEnvFiberPaper)" opacity=".22" style="mix-blend-mode:overlay"/>
            <rect width="600" height="324" filter="url(#mbEnvPaperGrain)" opacity=".15" style="mix-blend-mode:overlay"/>

            <!-- 花瓣底纹 -->
            <g opacity=".28" fill="#fff">
              <ellipse cx="72" cy="60" rx="12" ry="6" transform="rotate(-28 72 60)"/>
              <ellipse cx="490" cy="250" rx="13" ry="6" transform="rotate(24 490 250)"/>
              <ellipse cx="532" cy="198" rx="9" ry="4.4" transform="rotate(-40 532 198)"/>
              <ellipse cx="110" cy="270" rx="10" ry="4.8" transform="rotate(36 110 270)"/>
            </g>

            <!-- 中央白带 -->
            <g filter="url(#mbEnvSoftShadow)">
              <rect x="238" y="0" width="124" height="324" fill="url(#${uid}s4Band)"/>
            </g>
            <rect x="238" width="2.2" height="324" fill="#b7848b" opacity=".28"/>
            <rect x="359.8" width="2.2" height="324" fill="#b7848b" opacity=".28"/>
            <rect x="243" y="12" width="114" height="300" fill="none" stroke="#d9a3aa" stroke-width=".55" opacity=".8"/>

            <!-- 竖排字 + 朱印 -->
            <text x="300" y="92" text-anchor="middle" font-family="KaiTi, STKaiti, Songti SC, serif" font-size="36" fill="#74434e">春</text>
            <text x="300" y="136" text-anchor="middle" font-family="KaiTi, STKaiti, Songti SC, serif" font-size="36" fill="#74434e">信</text>
            <g transform="translate(288 154)">
              <rect width="24" height="24" rx="2.5" fill="#c55562"/>
              <rect x="2" y="2" width="20" height="20" rx="1.5" fill="none" stroke="#fbe8e8" stroke-width=".6" opacity=".7"/>
              <text x="12" y="17" text-anchor="middle" font-family="KaiTi, STKaiti, serif" font-size="14" fill="#fff4f2">樱</text>
            </g>
            <text x="300" y="248" text-anchor="middle" font-family="Georgia, serif" font-size="5.4" letter-spacing="2.6" fill="#a36a74">SPRING LETTER</text>
            <text x="300" y="262" text-anchor="middle" font-family="Georgia, serif" font-size="4.6" letter-spacing="2" fill="#b37a84">${dateShort}</text>

            <!-- 樱花枝（左下） -->
            <g fill="none" stroke="#7c4b43" stroke-width="1.6" stroke-linecap="round">
              <path d="M0 300C44 285 78 260 104 226C116 210 126 196 138 180"/>
              <path d="M66 266C90 268 112 262 132 250"/>
              <path d="M98 232C80 222 68 212 58 198"/>
              <path d="M116 208C134 206 148 198 160 188"/>
            </g>
            <use href="#mbEnvSakuraFlower" transform="translate(138 180) rotate(12) scale(1.15)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(160 188) rotate(28) scale(1.05)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(132 250) rotate(-12) scale(1.05)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(104 226) rotate(20) scale(1.3)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(58 198) rotate(-20) scale(.95)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(78 268) rotate(30) scale(.85)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(28 292) rotate(10) scale(1.05)"/>
            <g fill="#e998aa">
              <ellipse cx="150" cy="204" rx="5" ry="2.6" transform="rotate(-25 150 204)"/>
              <ellipse cx="92" cy="246" rx="4.6" ry="2.3" transform="rotate(35 92 246)"/>
              <ellipse cx="46" cy="278" rx="4.4" ry="2.2" transform="rotate(-15 46 278)"/>
            </g>

            <!-- 右上樱花 + 邮票 -->
            <g fill="none" stroke="#7c4b43" stroke-width="1.2" stroke-linecap="round">
              <path d="M600 36C560 40 530 58 504 86"/>
              <path d="M548 50C536 42 526 30 520 18"/>
            </g>
            <use href="#mbEnvSakuraFlower" transform="translate(504 86) rotate(14) scale(1.1)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(520 18) rotate(-15) scale(.9)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(552 56) rotate(26) scale(.8)"/>
            <g transform="rotate(2.6 534 92)" filter="url(#mbEnvStampShadow)">
              <rect x="507" y="54" width="54" height="68" rx="2" fill="#fffaf7" stroke="#d8a0a8" stroke-width=".8"/>
              <rect x="511" y="58" width="46" height="60" fill="#f7e5e3"/>
              <use href="#mbEnvSakuraFlower" transform="translate(534 82) scale(1.75)"/>
              <path d="M534 94v17 M534 104c-5-2-8-5-9-8 M534 108c5-2 8-5 9-8" fill="none" stroke="#b5796a" stroke-width=".8"/>
              <text x="534" y="115" text-anchor="middle" font-family="Georgia, serif" font-size="4.6" letter-spacing="1" fill="#9a5d68">SAKURA</text>
            </g>
            <g transform="translate(472 102)" fill="none" stroke="#b26c7b" opacity=".5">
              <circle r="24" stroke-width="1"/><circle r="18.5" stroke-width=".5"/>
              <path d="M-66-6c8 0 13-2 17-5 M-65 1c9 0 15-2 19-5 M-65 8c8 0 14-1 17-4" stroke-width=".8"/>
              <text y="-2.5" text-anchor="middle" font-size="4.8" letter-spacing="1.3" fill="#9a5d68" stroke="none" font-family="Georgia">HARU</text>
              <text y="6" text-anchor="middle" font-size="4.8" letter-spacing="1.1" fill="#9a5d68" stroke="none" font-family="Georgia">${monthYear}</text>
            </g>

            <!-- 水引横绳 -->
            <g fill="none" stroke-linecap="round">
              <path d="M176 202H424" stroke="#7c3b4a" stroke-width="7" opacity=".22" transform="translate(0 3.5)"/>
              <path d="M176 202H424" stroke="url(#${uid}s4Cord)" stroke-width="6"/>
              <path d="M176 199.6H424" stroke="#ffd0da" stroke-width="1.5" opacity=".65"/>
              <path d="M150 202H176 M424 202H450" stroke="url(#${uid}s4GoldCord)" stroke-width="3.2"/>
            </g>
            <!-- 水引花结 -->
            <g transform="translate(300 202)">
              <g fill="none" stroke-linecap="round">
                <g stroke="#6e2c3c" stroke-width="7.5" opacity=".2" transform="translate(0 3.5)">
                  <ellipse rx="34" ry="15"/><ellipse rx="34" ry="15" transform="rotate(45)"/>
                  <ellipse rx="34" ry="15" transform="rotate(90)"/><ellipse rx="34" ry="15" transform="rotate(135)"/>
                </g>
                <g stroke="url(#${uid}s4Cord)" stroke-width="5.6">
                  <ellipse rx="34" ry="15"/><ellipse rx="34" ry="15" transform="rotate(45)"/>
                  <ellipse rx="34" ry="15" transform="rotate(90)"/><ellipse rx="34" ry="15" transform="rotate(135)"/>
                </g>
                <g stroke="#ffd3dc" stroke-width="1.4" opacity=".7">
                  <ellipse rx="34" ry="15" transform="translate(-.6 -1.2)"/><ellipse rx="34" ry="15" transform="rotate(45) translate(-.6 -1.2)"/>
                  <ellipse rx="34" ry="15" transform="rotate(90) translate(-.6 -1.2)"/><ellipse rx="34" ry="15" transform="rotate(135) translate(-.6 -1.2)"/>
                </g>
                <g stroke="url(#${uid}s4GoldCord)" stroke-width="2.4">
                  <ellipse rx="22" ry="9.5" transform="rotate(22.5)"/><ellipse rx="22" ry="9.5" transform="rotate(67.5)"/>
                  <ellipse rx="22" ry="9.5" transform="rotate(112.5)"/><ellipse rx="22" ry="9.5" transform="rotate(157.5)"/>
                </g>
              </g>
              <circle r="8.2" fill="#b33b59" stroke="#7d2740" stroke-width="1"/>
              <circle r="5.6" fill="#dc6b84"/>
              <circle cx="-1.5" cy="-1.8" r="2.2" fill="#ffd5de" opacity=".75"/>
            </g>
            <text x="552" y="304" text-anchor="end" font-family="Georgia, serif" font-size="5.2" letter-spacing="2" fill="#9a5d68">HANDMADE WASHI · ${fromName}</text>`,
            back: (uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) => `<defs>
              <linearGradient id="${uid}s4bPaper" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#f6d9d6"/><stop offset=".55" stop-color="#ecc3c0"/><stop offset="1" stop-color="#dbaaa8"/>
              </linearGradient>
              <linearGradient id="${uid}s4bFlap" x1="0" y1="0" x2="0" y2="205" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#fbe4e0"/><stop offset=".6" stop-color="#efcac6"/><stop offset="1" stop-color="#e0b2af"/>
              </linearGradient>
              <linearGradient id="${uid}s4bCord" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#f08ba1"/><stop offset=".5" stop-color="#d45575"/><stop offset="1" stop-color="#a93655"/>
              </linearGradient>
              <linearGradient id="${uid}s4bGold" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#f3d9a0"/><stop offset=".55" stop-color="#c99d55"/><stop offset="1" stop-color="#9c7334"/>
              </linearGradient>
            </defs>
            <rect width="600" height="324" fill="url(#${uid}s4bPaper)"/>
            <rect width="600" height="324" filter="url(#mbEnvFiberPaper)" opacity=".24" style="mix-blend-mode:overlay"/>
            <rect width="600" height="324" filter="url(#mbEnvPaperGrain)" opacity=".15" style="mix-blend-mode:overlay"/>

            <!-- 和纸碎纹 -->
            <g fill="#fff" opacity=".3">
              <ellipse cx="92" cy="72" rx="14" ry="5" transform="rotate(-25 92 72)"/>
              <ellipse cx="512" cy="266" rx="12" ry="4.6" transform="rotate(30 512 266)"/>
              <ellipse cx="470" cy="54" rx="9" ry="4" transform="rotate(-35 470 54)"/>
            </g>

            <!-- 侧折痕 -->
            <path d="M3 321L210 142 M597 321L390 142" stroke="#b57c82" stroke-width=".8" opacity=".4"/>
            <path d="M3 322L210 144 M597 322L390 144" stroke="#fff" stroke-width=".7" opacity=".5"/>

            <!-- 封盖 -->
            <path d="M3 7H597L330 174Q300 192 270 174Z" fill="#824850" opacity=".28" filter="url(#mbEnvBlur2)"/>
            <path d="M3 3H597L330 170Q300 188 270 170Z" fill="url(#${uid}s4bFlap)"/>
            <path d="M3 3H597L330 170Q300 188 270 170Z" fill="none" stroke="#c38d92" stroke-width="1" opacity=".8"/>
            <path d="M7 6H593L329 167Q300 184 271 167Z" fill="none" stroke="#fffaf8" stroke-width=".75" opacity=".65"/>
            <path d="M270 174L3 320 M330 174L597 320" stroke="#b88389" stroke-width=".7" opacity=".3"/>

            <!-- 樱花枝（右上） -->
            <g fill="none" stroke="#7c4b43" stroke-width="1.5" stroke-linecap="round">
              <path d="M600 30C552 40 506 66 468 106C446 128 428 144 406 154"/>
              <path d="M506 66C488 58 474 44 468 30"/>
              <path d="M470 104C486 112 498 124 504 138"/>
            </g>
            <use href="#mbEnvSakuraFlower" transform="translate(406 154) rotate(-8) scale(1.2)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(468 106) rotate(18) scale(1.25)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(504 138) rotate(-20) scale(.95)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(536 52) rotate(25) scale(1.05)"/>
            <use href="#mbEnvSakuraFlower" transform="translate(468 30) rotate(-18) scale(.9)"/>
            <g fill="#e998aa">
              <ellipse cx="430" cy="126" rx="5" ry="2.5" transform="rotate(30 430 126)"/>
              <ellipse cx="492" cy="160" rx="4.5" ry="2.2" transform="rotate(-25 492 160)"/>
              <ellipse cx="386" cy="180" rx="4.2" ry="2" transform="rotate(15 386 180)"/>
            </g>

            <!-- 左上朱印 -->
            <g transform="translate(48 40) rotate(-3)">
              <rect width="28" height="28" rx="3" fill="#c55562" filter="url(#mbEnvStampShadow)"/>
              <rect x="2.4" y="2.4" width="23.2" height="23.2" rx="2" fill="none" stroke="#fbe8e8" stroke-width=".65" opacity=".75"/>
              <text x="14" y="20" text-anchor="middle" font-family="KaiTi, STKaiti, serif" font-size="16" fill="#fff4f2">花</text>
            </g>

            <!-- 中央纸封贴 + 水引蝴蝶结 -->
            <g transform="translate(300 178)">
              <g filter="url(#mbEnvStampShadow)">
                <circle r="28" fill="#fffaf6"/>
                <circle r="24" fill="none" stroke="#d59aa2" stroke-width=".8"/>
                <circle r="21" fill="none" stroke="#e7c3c7" stroke-width=".45"/>
                <use href="#mbEnvSakuraFlower" transform="translate(0 -3) scale(1.45)"/>
                <text y="15" text-anchor="middle" font-family="KaiTi, STKaiti, serif" font-size="9" letter-spacing="1.4" fill="#8c515d">花信</text>
              </g>
              <!-- 水引结 -->
              <g fill="none" stroke-linecap="round">
                <g stroke="#6e2c3c" stroke-width="6.8" opacity=".2" transform="translate(0 3)">
                  <path d="M0 28C-20 14-42 2-36-12C-31-24-12-22-4-8C0-1 0 8 0 14"/>
                  <path d="M0 28C20 14 42 2 36-12C31-24 12-22 4-8C0-1 0 8 0 14"/>
                  <path d="M-2 30C-10 46-24 54-34 48M2 30C10 46 24 54 34 48"/>
                </g>
                <g stroke="url(#${uid}s4bCord)" stroke-width="5">
                  <path d="M0 28C-20 14-42 2-36-12C-31-24-12-22-4-8C0-1 0 8 0 14"/>
                  <path d="M0 28C20 14 42 2 36-12C31-24 12-22 4-8C0-1 0 8 0 14"/>
                  <path d="M-2 30C-10 46-24 54-34 48M2 30C10 46 24 54 34 48"/>
                </g>
                <g stroke="#ffd3dc" stroke-width="1.2" opacity=".65">
                  <path d="M0 26C-20 12-41 1-35-13C-30-24-13-21-5-8"/>
                  <path d="M0 26C20 12 41 1 35-13C30-24 13-21 5-8"/>
                </g>
                <g stroke="url(#${uid}s4bGold)" stroke-width="2.2">
                  <path d="M0 20C-16 8-30 0-26-9C-23-17-10-15-4-5C0 0 0 7 0 12"/>
                  <path d="M0 20C16 8 30 0 26-9C23-17 10-15 4-5C0 0 0 7 0 12"/>
                </g>
              </g>
              <circle cy="30" r="6.4" fill="#b33b59" stroke="#7d2740" stroke-width=".9"/>
              <circle cx="-1.2" cy="28.6" r="2.2" fill="#ffd5de" opacity=".7"/>
            </g>

            <!-- 左下寄件人竖签 -->
            <g transform="translate(44 214)" filter="url(#mbEnvSoftShadow)">
              <rect width="26" height="78" rx="3" fill="#fffaf5"/>
              <rect x="2.6" y="2.6" width="20.8" height="72.8" rx="2" fill="none" stroke="#d6a2aa" stroke-width=".6"/>
              <text x="13" y="15" text-anchor="middle" font-family="Georgia, serif" font-size="4.4" letter-spacing="1" fill="#a16a75">FROM</text>
              <text x="13" y="35" text-anchor="middle" font-family="KaiTi, STKaiti, serif" font-size="12" fill="#74434e">${verticalName(fromName)}</text>
              <circle cx="13" cy="65" r="3.4" fill="#d36a7d" opacity=".8"/>
            </g>
            <text x="548" y="298" text-anchor="end" font-family="Georgia, serif" font-size="5.2" letter-spacing="2.2" fill="#9a5d68">${dateShort} · SAKURA</text>`
        },
        emerald: {
            front: (uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) => `<defs>
              <linearGradient id="${uid}s5fBg" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#28564b"/><stop offset=".5" stop-color="#1d463c"/><stop offset="1" stop-color="#12342c"/>
              </linearGradient>
              <radialGradient id="${uid}s5fLight" cx=".28" cy=".16" r=".92">
                <stop offset="0" stop-color="#8bc0ad" stop-opacity=".28"/><stop offset=".52" stop-color="#8bc0ad" stop-opacity="0"/><stop offset="1" stop-color="#03130f" stop-opacity=".35"/>
              </radialGradient>
              <linearGradient id="${uid}s5GoldLine" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#f1dba7"/><stop offset=".3" stop-color="#c9a35e"/><stop offset=".55" stop-color="#efd69c"/><stop offset=".82" stop-color="#a87f3e"/><stop offset="1" stop-color="#e3c688"/>
              </linearGradient>
              <linearGradient id="${uid}s5Label" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#fbf4e6"/><stop offset="1" stop-color="#ecdfc7"/>
              </linearGradient>
            </defs>
            <rect width="600" height="324" fill="url(#${uid}s5fBg)"/>
            <rect width="600" height="324" fill="url(#${uid}s5fLight)"/>
            <rect width="600" height="324" filter="url(#mbEnvPaperGrain)" opacity=".22" style="mix-blend-mode:overlay"/>
            <rect x="16" y="16" width="568" height="292" rx="4" fill="none" stroke="url(#${uid}s5GoldLine)" stroke-width="1.2" opacity=".78"/>
            <rect x="21.5" y="21.5" width="557" height="281" rx="2.5" fill="none" stroke="url(#${uid}s5GoldLine)" stroke-width=".5" opacity=".55"/>

            <!-- 烫金植物主枝（左下向右上） -->
            <g fill="none" stroke="url(#${uid}s5GoldLine)" stroke-linecap="round">
              <path d="M14 312C66 290 102 250 138 204C162 174 178 140 190 100" stroke-width="1.6"/>
              <path d="M104 252C78 242 56 226 44 204" stroke-width="1.2"/>
              <path d="M150 194C178 190 204 180 224 164" stroke-width="1.2"/>
              <path d="M76 290C52 288 30 278 14 264" stroke-width="1.1"/>
            </g>
            <g>
              <use href="#mbEnvGoldLeaf" transform="translate(34 300) rotate(-28) scale(.85)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(58 288) rotate(-62) scale(.8)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(74 268) rotate(-32) scale(.95)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(94 244) rotate(-64) scale(.9)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(110 220) rotate(-36) scale(.95)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(128 194) rotate(-68) scale(.9)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(144 168) rotate(-42) scale(.9)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(160 140) rotate(-70) scale(.82)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(174 114) rotate(-48) scale(.78)"/>
              <!-- 侧枝叶片 -->
              <use href="#mbEnvGoldLeaf" transform="translate(104 252) rotate(-152) scale(.8)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(80 234) rotate(-178) scale(.75)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(56 214) rotate(-150) scale(.72)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(42 206) rotate(-192) scale(.65)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(152 192) rotate(-10) scale(.8)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(178 184) rotate(-28) scale(.78)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(202 172) rotate(-46) scale(.72)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(76 288) rotate(-160) scale(.7)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(48 288) rotate(-186) scale(.66)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(28 274) rotate(-158) scale(.62)"/>
            </g>
            <use href="#mbEnvGoldFlower" transform="translate(190 100) rotate(18) scale(.95)"/>
            <use href="#mbEnvGoldFlower" transform="translate(224 164) rotate(-12) scale(.7)"/>
            <use href="#mbEnvGoldFlower" transform="translate(44 204) rotate(22) scale(.7)"/>
            <use href="#mbEnvGoldFlower" transform="translate(14 264) rotate(-8) scale(.62)"/>

            <!-- 右上小枝 -->
            <g fill="none" stroke="url(#${uid}s5GoldLine)" stroke-linecap="round">
              <path d="M600 54C566 60 540 74 518 94" stroke-width="1.1"/>
              <use href="#mbEnvGoldLeaf" transform="translate(566 64) rotate(50) scale(.62)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(544 76) rotate(24) scale(.6)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(590 58) rotate(-10) scale(.62)"/>
            </g>

            <!-- 左上徽章 -->
            <g transform="translate(62 58)">
              <circle r="23" fill="none" stroke="url(#${uid}s5GoldLine)" stroke-width="1"/>
              <circle r="19.5" fill="none" stroke="url(#${uid}s5GoldLine)" stroke-width=".45" opacity=".8"/>
              <text y="4" text-anchor="middle" font-family="Palatino Linotype, Georgia, serif" font-size="16" fill="#e3c88f">M</text>
              <path d="M-30 0c-6-4-8-9-8-14c5 2 8 6 9 11" fill="none" stroke="#cfa964" stroke-width=".7"/>
              <path d="M30 0c6-4 8-9 8-14c-5 2-8 6-9 11" fill="none" stroke="#cfa964" stroke-width=".7"/>
            </g>
            <text x="62" y="95" text-anchor="middle" font-family="Georgia, serif" font-size="5.5" letter-spacing="2.6" fill="#c9a35e">BOTANICA</text>

            <!-- 右侧奶油地址卡 -->
            <g transform="rotate(-1.2 439 164)" filter="url(#mbEnvStampShadow)">
              <rect x="334" y="98" width="210" height="132" rx="2" fill="url(#${uid}s5Label)"/>
              <rect x="339" y="103" width="200" height="122" rx="1" fill="none" stroke="#b79558" stroke-width=".8" opacity=".85"/>
              <rect x="343" y="107" width="192" height="114" rx="1" fill="none" stroke="#b79558" stroke-width=".35" opacity=".55"/>
              <text x="358" y="141" font-family="Segoe Script, Ink Free, cursive" font-size="30" fill="#3e3526">For you,</text>
              <text x="390" y="171" font-family="Segoe Script, Ink Free, cursive" font-size="27" fill="#3e3526">always.</text>
              <path d="M358 184h156" stroke="#b79558" stroke-width=".6" opacity=".6"/>
              <text x="436" y="201" text-anchor="middle" font-family="Georgia, serif" font-size="5.8" letter-spacing="2.6" fill="#927644">TO · ${toName}</text>
              <path d="M414 214h44" stroke="#b79558" stroke-width=".6" opacity=".6"/>
              <path d="M436 209l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#b79558" opacity=".8" transform="translate(0 1)"/>
            </g>

            <!-- 右上邮票 -->
            <g transform="rotate(2.4 536 58)" filter="url(#mbEnvStampShadow)">
              <rect x="510" y="26" width="52" height="66" rx="2" fill="#f7efdd"/>
              <rect x="514" y="30" width="44" height="58" fill="none" stroke="#2a5549" stroke-width="1"/>
              <g fill="none" stroke="#2a5549" stroke-width=".8">
                <path d="M536 76c0-14-4-24-12-32"/>
                <use href="#mbEnvGoldLeaf" transform="translate(530 56) rotate(-60) scale(.45)" style="--x:0"/>
              </g>
              <g transform="translate(529 56)" stroke="#2a5549" stroke-width=".8" fill="#3f7263">
                <ellipse rx="6" ry="2.4" transform="rotate(-48)"/>
                <ellipse rx="5.5" ry="2.2" transform="rotate(18 4 -6)"/>
                <ellipse rx="5" ry="2" transform="rotate(-70 -6 -2)"/>
              </g>
              <text x="536" y="88" text-anchor="middle" font-family="Georgia, serif" font-size="4.4" letter-spacing="1.2" fill="#2a5549">HERBARIUM</text>
            </g>
            <g transform="translate(472 82)" fill="none" stroke="#d5b476" opacity=".5">
              <circle r="24" stroke-width="1"/><circle r="18.5" stroke-width=".5"/>
              <path d="M-66-6c8 0 13-2 17-5 M-65 1c9 0 15-2 19-5" stroke-width=".8"/>
              <text y="-2" text-anchor="middle" font-size="4.8" letter-spacing="1.3" fill="#e2c88f" stroke="none" font-family="Georgia">VERDE</text>
              <text y="6.5" text-anchor="middle" font-size="4.8" letter-spacing="1.1" fill="#e2c88f" stroke="none" font-family="Georgia">${monthYear}</text>
            </g>

            <text x="222" y="302" font-family="Georgia, serif" font-size="5.2" letter-spacing="2.2" fill="#c9a35e">${dateShort} · N° 05</text>
            <text x="558" y="300" text-anchor="end" font-family="Georgia, serif" font-size="5.2" letter-spacing="2" fill="#c9a35e">FROM · ${fromName}</text>`,
            back: (uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) => `<defs>
              <linearGradient id="${uid}s5bBg" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#244f45"/><stop offset=".55" stop-color="#183f36"/><stop offset="1" stop-color="#0f2d26"/>
              </linearGradient>
              <linearGradient id="${uid}s5bFlap" x1="0" y1="0" x2="0" y2="205" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#2c5b4f"/><stop offset=".55" stop-color="#1f483e"/><stop offset="1" stop-color="#15372f"/>
              </linearGradient>
              <linearGradient id="${uid}s5bGold" x1="0" y1="0" x2="600" y2="324" gradientUnits="userSpaceOnUse">
                <stop offset="0" stop-color="#f1dba7"/><stop offset=".3" stop-color="#c9a35e"/><stop offset=".55" stop-color="#efd69c"/><stop offset=".82" stop-color="#a87f3e"/><stop offset="1" stop-color="#e3c688"/>
              </linearGradient>
              <radialGradient id="${uid}s5bWax" cx=".34" cy=".28" r=".8">
                <stop offset="0" stop-color="#f5dfae"/><stop offset=".4" stop-color="#c99a55"/><stop offset=".78" stop-color="#8e632d"/><stop offset="1" stop-color="#573916"/>
              </radialGradient>
            </defs>
            <rect width="600" height="324" fill="url(#${uid}s5bBg)"/>
            <rect width="600" height="324" filter="url(#mbEnvPaperGrain)" opacity=".22" style="mix-blend-mode:overlay"/>
            <rect x="16" y="16" width="568" height="292" rx="4" fill="none" stroke="url(#${uid}s5bGold)" stroke-width="1.2" opacity=".7"/>
            <rect x="21.5" y="21.5" width="557" height="281" rx="2.5" fill="none" stroke="url(#${uid}s5bGold)" stroke-width=".5" opacity=".45"/>

            <!-- 封盖 -->
            <path d="M3 7H597L330 174Q300 192 270 174Z" fill="#03110d" opacity=".5" filter="url(#mbEnvBlur2)"/>
            <path d="M3 3H597L330 170Q300 188 270 170Z" fill="url(#${uid}s5bFlap)"/>
            <path d="M3 3H597L330 170Q300 188 270 170Z" fill="none" stroke="url(#${uid}s5bGold)" stroke-width="1.2" opacity=".85"/>
            <path d="M8 6H592L329 167Q300 184 271 167Z" fill="none" stroke="#ecd49e" stroke-width=".55" opacity=".4"/>
            <path d="M3 321L210 142 M597 321L390 142" stroke="url(#${uid}s5bGold)" stroke-width=".55" opacity=".32"/>
            <path d="M270 174L3 320 M330 174L597 320" stroke="url(#${uid}s5bGold)" stroke-width=".5" opacity=".3"/>

            <!-- 花环枝叶（左右） -->
            <g fill="none" stroke="url(#${uid}s5bGold)" stroke-width="1.1" stroke-linecap="round">
              <path d="M300 246C244 238 206 206 194 162C190 148 190 134 194 120"/>
              <path d="M300 246C356 238 394 206 406 162C410 148 410 134 406 120"/>
              <path d="M244 232C222 228 204 214 192 194"/>
              <path d="M356 232C378 228 396 214 408 194"/>
            </g>
            <g>
              <use href="#mbEnvGoldLeaf" transform="translate(246 236) rotate(-164) scale(.72)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(220 220) rotate(-142) scale(.68)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(204 196) rotate(-108) scale(.66)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(196 168) rotate(-84) scale(.62)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(194 142) rotate(-58) scale(.58)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(354 236) rotate(-16) scale(.72)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(380 220) rotate(-38) scale(.68)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(396 196) rotate(-72) scale(.66)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(404 168) rotate(-96) scale(.62)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(406 142) rotate(-122) scale(.58)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(284 244) rotate(-176) scale(.55)"/>
              <use href="#mbEnvGoldLeaf" transform="translate(316 244) rotate(-4) scale(.55)"/>
            </g>
            <use href="#mbEnvGoldFlower" transform="translate(194 120) rotate(-18) scale(.58)"/>
            <use href="#mbEnvGoldFlower" transform="translate(406 120) rotate(18) scale(.58)"/>
            <use href="#mbEnvGoldFlower" transform="translate(192 194) rotate(-8) scale(.45)"/>
            <use href="#mbEnvGoldFlower" transform="translate(408 194) rotate(8) scale(.45)"/>

            <!-- 铜金火漆（叶枝浮雕） -->
            <g transform="translate(300 178)" filter="url(#mbEnvWaxShadow)">
              <path d="M0-30C9-32 19-28 24-22C33-20 38-10 36-2C40 7 36 18 29 23C25 31 13 34 5 32C-3 37-15 34-21 28C-30 27-37 18-37 8C-41-1-37-11-30-18C-26-26-15-31-7-29C-4-30-2-30 0-30Z" fill="url(#${uid}s5bWax)"/>
              <path d="M-1-26C9-28 17-23 22-18C30-16 33-7 31 0C35 8 31 17 25 21C21 28 11 30 4 28C-4 32-13 29-19 24C-27 23-32 14-32 6C-36-2-32-10-26-15C-22-23-13-27-6-25" fill="none" stroke="#fff1c5" stroke-width="1.2" opacity=".58"/>
              <circle r="20" fill="#7a5425" opacity=".3"/>
              <circle r="19.5" fill="none" stroke="#5a3a16" stroke-width="1" opacity=".8"/>
              <circle r="17" fill="none" stroke="#f8e5b4" stroke-width=".7" opacity=".7"/>
              <!-- 叶枝浮雕 -->
              <g fill="none" stroke="#fff0c4" stroke-width="1.15" opacity=".95" stroke-linecap="round">
                <path d="M0 13C0 5-1-3-3-13"/>
                <path d="M-1 4C-5 1-8-2-9-7"/>
                <path d="M0-1C4-4 7-7 8-12"/>
                <path d="M-2-7C-5-9-6-11-7-14"/>
              </g>
              <g fill="#fff0c4" opacity=".9">
                <ellipse cx="-6" cy="0" rx="4.2" ry="1.6" transform="rotate(-34 -6 0)"/>
                <ellipse cx="5" cy="-4" rx="4.2" ry="1.6" transform="rotate(34 5 -4)"/>
                <ellipse cx="-7" cy="-9" rx="3.8" ry="1.4" transform="rotate(-38 -7 -9)"/>
                <ellipse cx="4" cy="-12" rx="3.6" ry="1.4" transform="rotate(38 4 -12)"/>
                <ellipse cx="0" cy="8" rx="3.5" ry="1.4" transform="rotate(90 0 8)" opacity=".7"/>
              </g>
            </g>

            <!-- 细金点 -->
            <g fill="#e8cd92" opacity=".75">
              <circle cx="160" cy="86" r="1"/><circle cx="440" cy="86" r="1"/><circle cx="120" cy="256" r=".9"/>
              <circle cx="480" cy="256" r=".9"/><circle cx="300" cy="62" r="1.2"/><circle cx="300" cy="284" r=".8"/>
            </g>

            <!-- 底部铭文 -->
            <g stroke="url(#${uid}s5bGold)" stroke-width=".6" opacity=".55">
              <path d="M210 288h58 M332 288h58"/>
            </g>
            <text x="300" y="304" text-anchor="middle" font-family="Georgia, serif" font-size="5.8" letter-spacing="3" fill="#d7b77a">FROM · ${fromName} · ${dateShort}</text>`
        }
    };

    function skin(style, side, opts) {
        const id = STYLE_IDS.includes(style) ? style : 'cream';
        const o = opts || {};
        const d = o.date instanceof Date && Number.isFinite(o.date.getTime()) ? o.date : new Date();
        const fromName = escSvg(String(o.fromName || 'TA').trim().slice(0, 14) || 'TA');
        const toName = escSvg(String(o.toName || '你').trim().slice(0, 14) || '你');
        const uid = String(o.uid || '').replace(/[^a-zA-Z0-9_-]/g, '') || 'e' + Math.random().toString(36).slice(2, 8);
        const year = String(d.getFullYear());
        const month = pad2(d.getMonth() + 1);
        const day = pad2(d.getDate());
        const dateShort = `${year}.${month}.${day}`;
        const monthYear = `${month} · ${year}`;
        const dateText = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
        const timeShort = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        const fn = BUILD[id] && BUILD[id][side === 'back' ? 'back' : 'front'];
        return fn ? fn(uid, fromName, toName, dateShort, monthYear, dateText, year, timeShort) : '';
    }

    window.MailboxEnvelopes = {
        STYLE_IDS,
        STYLE_META,
        DEFS,
        escSvg,
        skin,
        isStyle: (style) => STYLE_IDS.includes(String(style || ''))
    };
})();
