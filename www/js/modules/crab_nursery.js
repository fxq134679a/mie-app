/* CribNursery UI — 养崽页面、首次确认、设置（悬浮窗开关）、成长相册/画像与 PHONE 悬浮小崽 */
(function () {
    'use strict';

    var CORE = window.CrabNurseryCore;
    if (!CORE) return;

    var pageEl = null, confirmEl = null, floatLayer = null, hintEl = null;
    var currentChatId = null, currentPet = null;
    var pageTimer = null, globalTimer = null, chatTimer = null;
    var bubbleMoment = '', bubbleTimer = null;
    var activePetFx = '';
    var artIndex = 0, artStageKey = '', artTimer = null, lastPetArtSrc = '';
    var ART_ROTATE_MS = 7000;
    var floatNodes = {};
    var sheetOpen = false;
    var mentionBox = null, mentionState = null, mentionInited = false;
    var ICON = {
        back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
        gear: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/></svg>',
        send: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
        close: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        seal: '<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="color:#4B3F3A"><path fill="none" stroke-width="1.5" d="M3.4 12 3.45 12.96 3.64 14.02 3.92 14.94 4.3 15.82 4.84 16.76 5.41 17.53 6.16 18.31 6.9 18.92 7.8 19.51 8.67 19.93 9.57 20.25 10.51 20.47 11.46 20.58 12.54 20.58 13.49 20.47 14.43 20.25 15.33 19.93 16.2 19.51 17.01 18.99 17.84 18.31 18.59 17.53 19.16 16.76 19.65 15.93 20.04 15.05 20.33 14.14 20.52 13.2 20.6 12.24 20.56 11.16 20.39 10.09 20.12 9.17 19.76 8.28 19.27 7.4M17.33 5.25 16.3 4.55 15.22 4.03 14.08 3.66 12.9 3.45 11.7 3.41 10.51 3.53 9.34 3.82 8.23 4.27 7.19 4.87 6.25 5.61 5.41 6.47 4.71 7.44 4.14 8.5 3.73 9.63 3.48 10.8 3.4 12"/><circle cx="10.85" cy="13.4" r="1.37" fill="currentColor" fill-opacity=".28" stroke="none"/><circle cx="13.15" cy="13.4" r="1.37" fill="currentColor" fill-opacity=".28" stroke="none"/><circle cx="12" cy="12.42" r="0.62" fill="currentColor" stroke="none"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M7.6 11.12a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"/><path stroke="none" fill="#F08AA8" fill-opacity=".85" d="M7.08 13.07A0.95 0.55 0 1 0 8.98 13.07A0.95 0.55 0 1 0 7.08 13.07Z"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M14.1 11.12a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"/><path stroke="none" fill="#F08AA8" fill-opacity=".85" d="M15.02 13.07A0.95 0.55 0 1 0 16.92 13.07A0.95 0.55 0 1 0 15.02 13.07Z"/></svg>'
    };
    var ROOM_SVG = '<svg viewBox="0 0 400 380" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<defs>' +
        '<linearGradient id="pnWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FDE8EE"/><stop offset="1" stop-color="#F9D7E2"/></linearGradient>' +
        '<linearGradient id="pnSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFE6F7"/><stop offset="1" stop-color="#EAF8FD"/></linearGradient>' +
        '<linearGradient id="pnFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F8DCCB"/><stop offset="1" stop-color="#F2CCB8"/></linearGradient>' +
        '<radialGradient id="pnGlow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".9"/><stop offset=".6" stop-color="#FFFFFF" stop-opacity=".32"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>' +
        '<pattern id="pnStripe" width="32" height="32" patternUnits="userSpaceOnUse"><rect width="16" height="32" fill="#FFFFFF" opacity=".3"/><circle cx="24" cy="11" r="2" fill="#F2A9BE" opacity=".38"/><circle cx="24" cy="27" r="1.4" fill="#F2A9BE" opacity=".3"/></pattern>' +
        '</defs>' +
        '<rect width="400" height="380" fill="url(#pnWall)"/>' +
        '<rect width="400" height="380" fill="url(#pnStripe)"/>' +
        '<ellipse cx="210" cy="190" rx="150" ry="140" fill="url(#pnGlow)"/>' +
        /* 窗帘杆与窗帘（左侧整体右移，宽屏居中裁剪时也完整） */
        '<g transform="translate(22 0)">' +
        '<rect x="26" y="48" width="148" height="7" rx="3.5" fill="#E9A0B6"/>' +
        '<circle cx="24" cy="51.5" r="5" fill="#E9A0B6"/><circle cx="176" cy="51.5" r="5" fill="#E9A0B6"/>' +
        '<path d="M42 54 Q66 52 82 62 Q66 96 74 126 Q60 136 54 184 Q40 156 44 124 Q34 90 42 54 Z" fill="#F7B7CA"/>' +
        '<path d="M158 54 Q134 52 118 62 Q134 96 126 126 Q140 136 146 184 Q160 156 156 124 Q166 90 158 54 Z" fill="#F7B7CA"/>' +
        '<path d="M46 58 Q52 102 49 148 M60 62 Q66 100 59 138 M154 58 Q148 102 151 148 M140 62 Q134 100 141 138" stroke="#F29FB8" stroke-width="2" fill="none" opacity=".75" stroke-linecap="round"/>' +
        '<rect x="42" y="122" width="17" height="6" rx="3" fill="#FDE3EA"/><rect x="141" y="122" width="17" height="6" rx="3" fill="#FDE3EA"/>' +
        /* 拱形大窗与窗外天空 */
        '<path d="M44 190 V120 Q44 62 100 62 Q156 62 156 120 V190 Z" fill="url(#pnSky)" stroke="#FFF8FA" stroke-width="9"/>' +
        '<path d="M44 120 Q44 62 100 62 Q156 62 156 120" fill="none" stroke="#F2B4C6" stroke-width="3" stroke-linecap="round"/>' +
        '<circle cx="131" cy="96" r="14" fill="#FFF0B8"/>' +
        '<g fill="#FFFFFF" opacity=".94"><ellipse cx="78" cy="138" rx="20" ry="9"/><ellipse cx="90" cy="132" rx="13" ry="9"/><ellipse cx="66" cy="133" rx="10" ry="7"/></g>' +
        '<g fill="#FFFFFF" opacity=".82"><ellipse cx="122" cy="162" rx="15" ry="7"/><ellipse cx="132" cy="157" rx="9" ry="6"/></g>' +
        '<path d="M100 66 V190 M45 123 H155" stroke="#FFF8FA" stroke-width="5" stroke-linecap="round"/>' +
        '<rect x="32" y="186" width="136" height="12" rx="6" fill="#FFF8F6" stroke="#F2BFCD" stroke-width="1.5"/>' +
        /* 窗台小盆栽 */
        '<g transform="translate(119 160)"><ellipse cx="5" cy="6" rx="7" ry="10" fill="#8BBFA2"/><ellipse cx="14" cy="8" rx="6" ry="8" fill="#75AC90"/><path d="M9 2 V15" stroke="#5F9379" stroke-width="1.6" stroke-linecap="round"/><path d="M2 16 H18 L16 27 H4 Z" fill="#F2A39E"/></g>' +
        '</g>' +
        /* 小彩旗 */
        '<path d="M174 55 Q210 79 252 52" fill="none" stroke="#EFA8BC" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M184 62 L191 81 L198 64 Z" fill="#F6C86E"/><path d="M202 68 L210 86 L217 67 Z" fill="#F39FB7"/><path d="M221 64 L229 82 L236 59 Z" fill="#8FBEA4"/><path d="M240 55 L247 71 L253 52 Z" fill="#F29D82"/>' +
        /* 墙面爱心挂画与隔板（右侧整体左移进宽屏安全区） */
        '<g transform="translate(-40 0)">' +
        '<rect x="306" y="34" width="52" height="46" rx="10" fill="#FFF9F7" stroke="#F0BCC7" stroke-width="2.5"/>' +
        '<path d="M332 68 C332 68 319 60 319 51 C319 45 327 42 332 49 C337 42 345 45 345 51 C345 60 332 68 332 68 Z" fill="#F495AE"/>' +
        '<circle cx="322" cy="84" r="3" fill="#F7C7D2"/><circle cx="310" cy="91" r="2" fill="#F7C7D2"/>' +
        /* 隔板与玩偶 */
        '<rect x="292" y="106" width="90" height="8" rx="4" fill="#FFF8F5" stroke="#F0C3C9" stroke-width="1.5"/>' +
        '<path d="M303 114 L303 127 L313 114 Z M371 114 L371 127 L361 114 Z" fill="#F5D3D9"/>' +
        '<g transform="translate(297 82)"><path d="M9 14 V4 M9 6 Q0 4 1 -5 Q10 -4 9 6 M9 9 Q18 7 17 -2 Q8 -1 9 9" fill="#8FBF9F"/><path d="M2 15 H16 L14 27 H4 Z" fill="#F4A8A3"/></g>' +
        '<g transform="translate(329 84)"><rect x="0" y="12" width="24" height="6" rx="2" fill="#F4A8BC"/><rect x="3" y="7" width="20" height="6" rx="2" fill="#F7CE8C"/><rect x="1" y="2" width="21" height="6" rx="2" fill="#9CCBB4"/></g>' +
        '<g transform="translate(360 85)"><ellipse cx="9" cy="17" rx="9" ry="9" fill="#FFF9F6" stroke="#EEC7CE" stroke-width="1.3"/><ellipse cx="9" cy="8" rx="6" ry="6" fill="#FFF9F6" stroke="#EEC7CE" stroke-width="1.3"/><path d="M6 4 Q2 -6 6 -9 Q10 -7 9 3 M12 4 Q16 -6 19 -4 Q21 0 13 5" fill="#FFF9F6" stroke="#EEC7CE" stroke-width="1.3"/><circle cx="7.2" cy="9" r="1" fill="#8C6A70"/><circle cx="11.8" cy="9" r="1" fill="#8C6A70"/><circle cx="9.5" cy="11.5" r="1" fill="#F29CB2"/><circle cx="4.5" cy="11" r="1.5" fill="#FAD3DB" opacity=".9"/><circle cx="14.5" cy="11" r="1.5" fill="#FAD3DB" opacity=".9"/></g>' +
        '</g>' +
        /* 墙面小装饰 */
        '<path d="M188 142 C188 142 181 137 181 132 C181 128 186 127 188 130 C190 127 195 128 195 132 C195 137 188 142 188 142 Z" fill="#F7AFC1" opacity=".65"/>' +
        '<path d="M250 128 l2.6 5.4 6 .9 -4.3 4.2 1 5.9 -5.3 -2.8 -5.3 2.8 1 -5.9 -4.3 -4.2 6 -.9 Z" fill="#F8D28F" opacity=".85"/>' +
        '<circle cx="176" cy="112" r="2.4" fill="#FFFFFF" opacity=".8"/><circle cx="260" cy="158" r="3" fill="#FFFFFF" opacity=".75"/><circle cx="196" cy="170" r="2" fill="#F5B3C9" opacity=".7"/>' +
        /* 护墙板与木地板 */
        '<rect y="252" width="400" height="10" fill="#FFF3F6"/>' +
        '<rect y="262" width="400" height="46" fill="#F8CEDA"/>' +
        '<path d="M0 262 H400" stroke="#F0B2C4" stroke-width="2.5"/>' +
        '<path d="M26 262 V308 M76 262 V308 M126 262 V308 M176 262 V308 M226 262 V308 M276 262 V308 M326 262 V308 M376 262 V308" stroke="#F3BDCD" stroke-width="1.6" opacity=".8"/>' +
        '<rect y="306" width="400" height="74" fill="url(#pnFloor)"/>' +
        '<path d="M0 306 H400" stroke="#E7BBA6" stroke-width="2.5"/>' +
        '<path d="M0 334 H400 M0 360 H400" stroke="#EDC5B2" stroke-width="2"/>' +
        '<path d="M60 334 L56 380 M150 334 V380 M250 334 V380 M340 334 L344 380" stroke="#EBC1AD" stroke-width="2"/>' +
        /* 地毯 */
        '<ellipse cx="200" cy="288" rx="134" ry="34" fill="#F6BFD2"/>' +
        '<ellipse cx="200" cy="288" rx="112" ry="26" fill="#FCE2EB"/>' +
        '<ellipse cx="200" cy="288" rx="88" ry="18" fill="none" stroke="#F5B3C9" stroke-width="2" stroke-dasharray="2 8" stroke-linecap="round"/>' +
        /* 玩具积木与小熊收纳篮 */
        '<g transform="translate(48 270)"><rect x="0" y="15" width="22" height="22" rx="5" fill="#F8C3CF" stroke="#EDABC0" stroke-width="1.5"/><rect x="25" y="9" width="20" height="28" rx="5" fill="#FDE0A8" stroke="#F2C987" stroke-width="1.5"/><path d="M6 26 H16 M11 21 V31" stroke="#FFF9F6" stroke-width="2.5" stroke-linecap="round"/><circle cx="35" cy="20" r="3.5" fill="#FFF9F5" opacity=".9"/></g>' +
        '<g transform="translate(312 248)"><ellipse cx="24" cy="10" rx="22" ry="8" fill="#F5A9BE"/><circle cx="16" cy="8" r="10" fill="#FFF9F4"/><circle cx="32" cy="10" r="8" fill="#F8D186"/><path d="M5 13 H43 L39 56 H9 Z" fill="#F9C3D1" stroke="#EFA2B8" stroke-width="2"/><path d="M11 23 H37 M11 33 H37 M11 43 H37 M15 14 L13 55 M24 14 V55 M33 14 L35 55" stroke="#FFF1F4" stroke-width="1.6" opacity=".75"/><rect x="2" y="9" width="44" height="8" rx="4" fill="#F8B3C7"/></g>' +
        '</svg>';
    var ACT_ICON = {
        feed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3h4"/><path d="M10.5 3v3h3V3"/><path d="M9 6h6l1 2.5V19a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8.5L9 6z"/><path d="M8 12h8M8 16h8"/></svg>',
        hold: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10c2.8.8 5.3 2.8 8 6.5 2.7-3.7 5.2-5.7 8-6.5"/><path d="M5 16.5c2.1 2 4.5 3 7 3s4.9-1 7-3"/></svg>',
        soothe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
        diaper: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14v4a7 7 0 0 1-7 7 7 7 0 0 1-7-7V8z"/><path d="M5 8c2.6 0 4.2 1 7 1s4.4-1 7-1"/></svg>',
        burp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 10h9a2 2 0 1 0-2-2M4 14h13a2 2 0 1 1-2 2"/></svg>',
        touch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="2.4"/></svg>',
        play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M10 8.8l5 3.2-5 3.2V8.8z"/></svg>',
        teach: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5V6a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v13"/><path d="M4 19.5A1.5 1.5 0 0 1 5.5 18H18"/><path d="M9 8h5"/></svg>',
        talk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a7.5 7.5 0 0 1-11 6.6L4 20l1.4-4.4A7.5 7.5 0 1 1 20 12z"/><path d="M9 11h6M9 14h3.5"/></svg>',
        discipline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9 16H3L12 3z"/><path d="M12 9v4M12 16.2v.2"/></svg>'
    };
    var ACT_ICON_FEED_MEAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M8 19.5h8"/><path d="M9 4.5c-.8 1.2.8 2 0 3.2M13 4.5c-.8 1.2.8 2 0 3.2M17 4.5c-.8 1.2.8 2 0 3.2"/></svg>';
    var FX_SVG = {
        heart: '<svg viewBox="0 0 24 24"><path d="M12 20.2C12 20.2 3.8 15.2 3.8 8.9 3.8 5.5 7.8 3.6 12 7.2c4.2-3.6 8.2-1.7 8.2 1.7 0 6.3-8.2 11.3-8.2 11.3z" fill="#F27E9B"/><path d="M7.7 8.4c.8-1.4 2.1-1.6 3.4-.7" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".75"/></svg>',
        star: '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#F5BF58" stroke="#E9A93B" stroke-width=".8" stroke-linejoin="round"/><circle cx="10" cy="10.4" r="1" fill="#fff" opacity=".7"/></svg>',
        sparkle: '<svg viewBox="0 0 24 24"><path d="M12 2c.7 5.4 3.6 8.3 9 9-5.4.7-8.3 3.6-9 9-.7-5.4-3.6-8.3-9-9 5.4-.7 8.3-3.6 9-9z" fill="#FFF3C4" stroke="#F2C56B" stroke-width="1"/><circle cx="18.5" cy="5" r="1.4" fill="#F8D187"/></svg>',
        bubble: '<svg viewBox="0 0 30 26"><path d="M4 4h22a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-9l-5 4v-4H4a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" fill="#F08AA5" stroke="#fff" stroke-width="1.4"/><circle cx="9" cy="12" r="1.7" fill="#fff"/><circle cx="15" cy="12" r="1.7" fill="#fff"/><circle cx="21" cy="12" r="1.7" fill="#fff"/></svg>',
        note: '<svg viewBox="0 0 24 24"><path d="M9 18.2V5.6l9-2.2v2.4l-7 1.7v9.1a3.2 3.2 0 1 1-2-1.4z" fill="#6E9E8B"/><path d="M9 8.6l9-2.2v2.4l-7 1.7" fill="#F0A75C" opacity=".9"/></svg>',
        alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#FFF4E8" stroke="#E87658" stroke-width="2"/><path d="M12 6.4v7" stroke="#E87658" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="17" r="1.6" fill="#E87658"/></svg>',
        drop: '<svg viewBox="0 0 24 24"><path d="M12 2.8c3.4 4.1 6.4 7.5 6.4 11.2A6.4 6.4 0 0 1 5.6 14c0-3.7 3-7.1 6.4-11.2z" fill="#CDEAF5" stroke="#8EC7DD" stroke-width="1.2"/><ellipse cx="10" cy="14.6" rx="1.5" ry="2.2" fill="#fff" opacity=".8"/></svg>',
        cloud: '<svg viewBox="0 0 32 24"><path d="M7 20h18a5 5 0 0 0 .6-9.9A8 8 0 0 0 10 8.4 6 6 0 0 0 7 20z" fill="#E7F1FA" stroke="#B7D0E2" stroke-width="1.3"/><circle cx="12" cy="13.5" r="1.4" fill="#96B5CB"/><circle cx="16" cy="13.5" r="1.4" fill="#96B5CB"/><path d="M13.2 16.2c1.2 1 2.4 1 3.6 0" fill="none" stroke="#96B5CB" stroke-width="1.3" stroke-linecap="round"/></svg>',
        letter: '<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="13" fill="#FFF7ED" stroke="#F0B58B" stroke-width="1.8"/><text x="15" y="20" text-anchor="middle" font-size="14" font-weight="800" fill="#C56A4A" font-family="sans-serif">__T__</text></svg>'
    };
    var FX_CONFIG = {
        soothe: { pet: 'pn-fx-sway', ring: 'rgba(240, 138, 165, 0.55)', items: ['heart', 'heart', 'heart', 'sparkle', 'heart'], count: 10, spread: 115, dist: 128 },
        play: { pet: 'pn-fx-jump', ring: 'rgba(245, 191, 88, 0.5)', items: ['star', 'note', 'sparkle', 'star', 'note', 'sparkle'], count: 11, spread: 150, dist: 150 },
        teach: { pet: 'pn-fx-nod', ring: 'rgba(240, 181, 139, 0.5)', items: ['letter:啊', 'letter:呀', 'letter:妈', 'letter:a', 'sparkle', 'letter:o'], count: 10, spread: 130, dist: 138 },
        talk: { pet: 'pn-fx-chat', ring: 'rgba(127, 169, 201, 0.45)', items: ['bubble', 'bubble2', 'heart', 'bubble', 'sparkle', 'bubble2'], count: 10, spread: 135, dist: 142 },
        discipline: { pet: 'pn-fx-shake', ring: 'rgba(232, 118, 88, 0.42)', items: ['alert', 'alert', 'cloud', 'alert', 'sparkle'], count: 9, spread: 115, dist: 122 },
        touch: { pet: 'pn-fx-squish', ring: 'rgba(242, 126, 155, 0.55)', items: ['heart', 'sparkle', 'heart', 'sparkle', 'heart'], count: 10, spread: 125, dist: 118 },
        feed: { pet: 'pn-fx-squish', ring: 'rgba(142, 199, 221, 0.5)', items: ['drop', 'heart', 'drop', 'sparkle'], count: 9, spread: 120, dist: 120 },
        hold: { pet: 'pn-fx-sway', ring: 'rgba(240, 138, 165, 0.55)', items: ['heart', 'heart', 'sparkle', 'heart'], count: 10, spread: 110, dist: 124 },
        diaper: { pet: 'pn-fx-wiggle', ring: 'rgba(183, 208, 226, 0.55)', items: ['cloud', 'sparkle', 'bubble2', 'cloud'], count: 9, spread: 125, dist: 126 },
        burp: { pet: 'pn-fx-squish', ring: 'rgba(240, 181, 139, 0.5)', items: ['letter:嗝', 'cloud', 'sparkle', 'heart'], count: 9, spread: 120, dist: 120 }
    };
    // ---------- 五阶段多形象池：主图固定在第一位，其余按动作/状态/空闲轮换 ----------
    var CRAB_A = 'js/lib/crab-runway/assets/';
    var MAPLE_A = 'js/lib/maple-crab/crab/';
    function artDef(src, label, tags, scene) {
        return { src: src, label: label, tags: (tags || '').split(','), scene: !!scene };
    }
    var STAGE_ART_POOL = {
        infant: [
            artDef(CRAB_A + 'sleep.webp', '睡觉', 'soothe,touch'),
            artDef(CRAB_A + 'cry.webp', '哭闹', 'cry,discipline'),
            artDef(CRAB_A + 'watch.webp', '抬头看你', 'teach,feed'),
            artDef(CRAB_A + 'hug.svg', '求抱抱', 'hold,soothe,touch'),
            artDef(CRAB_A + 'love.svg', '悄悄开心', 'touch,soothe,feed'),
            artDef(CRAB_A + 'comfort.svg', '被安抚', 'soothe,burp'),
            artDef(CRAB_A + 'startled.svg', '吓一跳', 'discipline,diaper'),
            artDef(CRAB_A + 'miss.svg', '想你了', 'talk,miss'),
            artDef(CRAB_A + 'dad-kid.webp', '被抱着', 'hold,soothe'),
            artDef(CRAB_A + 'excited.svg', '手舞足蹈', 'play,feed,touch')
        ],
        toddler: [
            artDef(CRAB_A + 'balloon.svg', '拖气球', 'play,touch'),
            artDef(CRAB_A + 'walk.webp', '学走路', 'play,touch'),
            artDef(CRAB_A + 'hop.svg', '蹦蹦跳', 'play,feed'),
            artDef(CRAB_A + 'chick.svg', '带小鸡', 'play,touch'),
            artDef(CRAB_A + 'dance.webp', '蹦迪', 'play,talk'),
            artDef(CRAB_A + 'laugh.svg', '笑翻', 'talk,play,feed'),
            artDef(CRAB_A + 'shy.svg', '害羞', 'touch,soothe'),
            artDef(CRAB_A + 'run.webp', '小跑', 'play'),
            artDef(CRAB_A + 'chase.webp', '追着玩', 'play'),
            artDef(CRAB_A + 'wave.svg', '挥手', 'talk,touch'),
            artDef(CRAB_A + 'hug.svg', '要抱抱', 'soothe,hold,touch'),
            artDef(CRAB_A + 'excited.svg', '兴奋', 'feed,play,touch'),
            artDef(CRAB_A + 'puzzled.svg', '歪头听不懂', 'teach,discipline'),
            artDef(CRAB_A + 'wronged.svg', '委屈', 'discipline,soothe')
        ],
        child: [
            artDef(CRAB_A + 'paperplane.svg', '纸飞机', 'play,talk,touch'),
            artDef(CRAB_A + 'read.svg', '看书', 'teach,soothe'),
            artDef(CRAB_A + 'type.svg', '打字', 'teach'),
            artDef(CRAB_A + 'skate.webp', '滑板', 'play'),
            artDef(CRAB_A + 'scooter.svg', '骑小电驴', 'play'),
            artDef(CRAB_A + 'butterfly.svg', '追蝴蝶', 'play'),
            artDef(CRAB_A + 'cart.svg', '推购物车', 'play'),
            artDef(CRAB_A + 'puzzled.svg', '懵', 'discipline,teach'),
            artDef(CRAB_A + 'cartwheel.svg', '翻跟头', 'play,talk,touch'),
            artDef(CRAB_A + 'juggle.webp', '抛球', 'play,talk'),
            artDef(CRAB_A + 'snowball.svg', '打雪仗', 'play'),
            artDef(CRAB_A + 'hug.svg', '抱抱', 'soothe,touch'),
            artDef(CRAB_A + 'umbrella.svg', '打伞', 'soothe,touch'),
            artDef(CRAB_A + 'sweep.webp', '帮忙扫地', 'teach,play'),
            artDef(CRAB_A + 'wave.svg', '挥手', 'talk,touch'),
            artDef(CRAB_A + 'wronged.svg', '委屈', 'discipline,soothe')
        ],
        teen: [
            artDef(CRAB_A + 'sulk.svg', '生闷气', 'discipline'),
            artDef(CRAB_A + 'angry-run.svg', '生气跑掉', 'discipline,play'),
            artDef(CRAB_A + 'proud.svg', '得意', 'soothe,talk,touch'),
            artDef(CRAB_A + 'jealous.svg', '吃醋', 'discipline,soothe'),
            artDef(CRAB_A + 'gloomy.svg', '低落', 'discipline,soothe'),
            artDef(CRAB_A + 'wronged.svg', '委屈', 'discipline,soothe,cry'),
            artDef(CRAB_A + 'guilty.svg', '心虚', 'discipline,soothe'),
            artDef(CRAB_A + 'carry.webp', '卷铺盖出走', 'runaway,discipline'),
            artDef(CRAB_A + 'umbrella.svg', '打伞', 'soothe,touch'),
            artDef(CRAB_A + 'wave.svg', '装酷打招呼', 'talk,touch'),
            artDef(CRAB_A + 'skate.webp', '滑板', 'play,touch'),
            artDef(CRAB_A + 'laugh.svg', '笑出来', 'talk,soothe,play,touch'),
            artDef(CRAB_A + 'balloon.svg', '偷偷玩气球', 'play,touch'),
            artDef(CRAB_A + 'hop.svg', '蹦一下', 'play')
        ],
        adult: [
            artDef(CRAB_A + 'tea.svg', '喝茶', 'soothe,talk,touch'),
            artDef(CRAB_A + 'read.svg', '看书', 'teach,soothe,touch'),
            artDef(MAPLE_A + 'travel.svg', '拎箱离家', 'runaway,talk', true),
            artDef(MAPLE_A + 'letter.svg', '来信', 'talk,soothe', true),
            artDef(MAPLE_A + 'window.svg', '望窗外', 'soothe,touch', true),
            artDef(MAPLE_A + 'care.svg', '照顾自己', 'touch,soothe', true),
            artDef(MAPLE_A + 'fish.svg', '养条小鱼', 'play,soothe,touch', true),
            artDef(MAPLE_A + 'food.svg', '自己做饭', 'feed,play,touch', true),
            artDef(CRAB_A + 'sweep.webp', '收拾屋子', 'play,teach'),
            artDef(CRAB_A + 'wave.svg', '打招呼', 'talk,touch'),
            artDef(CRAB_A + 'type.svg', '安静打字', 'teach,touch')
        ]
    };
    var ENDING_DESC = {
        reconciled: '它带着家里的话长大了，也常回来。',
        independent: '它走得很干脆，没怎么回头。',
        silent: '它话不多，但都记着。',
        precocious: '它把学来的话写成了自己的书。',
        hidden_reunion: '走丢过一次，被找回来了。'
    };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function $(id) { return document.getElementById(id); }
    function findChar(chatId) {
        try {
            var list = (typeof db !== 'undefined' && db && Array.isArray(db.characters)) ? db.characters : [];
            for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === chatId) return list[i];
        } catch (e) { }
        return null;
    }
    function roleNameOf(chatId) {
        var ch = findChar(chatId);
        if (!ch) return '';
        return ch.remarkName || ch.name || ch.realName || '';
    }
    function fmtTime(ts) {
        var d = new Date(ts || Date.now());
        var now = new Date();
        var hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
        if (d.toDateString() === now.toDateString()) return hm;
        return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
    }
    function stageMeta(pet) { return CORE.stageInfo(pet, Date.now()); }
    function stageArtPool(meta) {
        var list = STAGE_ART_POOL[meta.stage.key];
        return (list && list.length) ? list : [{ src: meta.stage.art, label: meta.stage.cn, tags: [], scene: false }];
    }
    function syncStageArt(meta) {
        if (artStageKey !== meta.stage.key) {
            artStageKey = meta.stage.key;
            artIndex = 0;
        }
    }
    function stateArtIndex(pool, pet) {
        var tag = '';
        if (pet.status === 'runaway') tag = 'runaway';
        else if (pet.pending && pet.pending.cry && !pet.pending.cry.responded) tag = 'cry';
        if (!tag) return -1;
        for (var i = 0; i < pool.length; i++) if ((pool[i].tags || []).indexOf(tag) >= 0) return i;
        return -1;
    }
    function chooseArtForAction(kind) {
        if (!currentPet || !kind) return false;
        var meta = stageMeta(currentPet), pool = stageArtPool(meta);
        syncStageArt(meta);
        var hits = [];
        for (var i = 0; i < pool.length; i++) if ((pool[i].tags || []).indexOf(kind) >= 0) hits.push(i);
        if (!hits.length) return false;
        var pos = hits.indexOf(artIndex);
        artIndex = hits[(pos + 1) % hits.length];
        startArtTimer();
        return true;
    }
    function rotateArtTick() {
        if (!currentPet || !pageEl || !pageEl.classList.contains('open')) return;
        if (!CORE.getPet(currentChatId) || currentPet.status !== 'active') return;
        if (currentPet.pending && currentPet.pending.cry && !currentPet.pending.cry.responded) return;
        var meta = stageMeta(currentPet), pool = stageArtPool(meta);
        syncStageArt(meta);
        if (pool.length < 2) return;
        artIndex = (artIndex + 1) % pool.length;
        renderHero();
    }
    function startArtTimer() {
        stopArtTimer();
        artTimer = setInterval(rotateArtTick, ART_ROTATE_MS);
    }
    function stopArtTimer() {
        if (artTimer) { clearInterval(artTimer); artTimer = null; }
    }
    function save() { try { if (typeof saveData === 'function') saveData(); } catch (e) { } }

    // ---------- DOM 构建 ----------
    function buildDOM() {
        if (pageEl) return;
        var styleHost = document.createElement('div');
        styleHost.innerHTML =
            '<div id="crab-nursery-page">' +
            '  <div class="pn-inner">' +
            '    <header class="pn-head">' +
            '      <button class="pn-head-btn" id="pn-back" aria-label="返回">' + ICON.back + '</button>' +
            '      <div class="pn-head-title"><span class="pn-head-kicker">CRIBNURSERY</span><div class="pn-head-name-row"><span id="pn-baby-name">小团子</span><span class="pn-stage-pill" id="pn-stage-pill">婴儿期</span></div></div>' +
            '      <button class="pn-head-btn pn-head-gear" id="pn-settings-btn" aria-label="设置">' + ICON.gear + '</button>' +
            '    </header>' +
            '    <main class="pn-scroll" id="pn-scroll">' +
            '      <div class="pn-layout">' +
            '        <div class="pn-left">' +
            '          <section class="pn-hero">' +
            '            <div class="pn-room" aria-hidden="true">' + ROOM_SVG + '</div>' +
            '            <div class="pn-hero-meta"><span class="pn-hero-stage" id="pn-stage-en">INFANT · 第 0 天</span><div class="pn-hero-tags" id="pn-hero-tags"></div></div>' +
            '            <div class="pn-pet-stage"><div class="pn-pet-halo" aria-hidden="true"></div><div class="pn-pet-floor" aria-hidden="true"></div><button class="pn-pet-btn" id="pn-pet-tap" aria-label="摸摸它"><img id="pn-pet-img" alt=""></button></div>' +
            '            <div class="pn-bubble" id="pn-bubble"></div>' +
            '            <div class="pn-fx-layer" id="pn-fx-layer" aria-hidden="true"></div>' +
            '          </section>' +
            '        </div>' +
            '        <div class="pn-right">' +
            '          <section class="pn-card pn-stats-card" id="pn-stats-card">' +
            '            <div class="pn-card-head"><div class="pn-card-title"><span>今日状态</span><em>VITALS</em></div><span class="pn-live-dot" aria-hidden="true"></span></div>' +
            '            <div class="pn-stats-grid">' +
            '          <div class="pn-stat mood"><div class="pn-stat-top"><span>心情</span><b id="pn-mood-v">0</b></div><div class="pn-bar"><i id="pn-mood-bar"></i></div></div>' +
            '          <div class="pn-stat health"><div class="pn-stat-top"><span>健康</span><b id="pn-health-v">0</b></div><div class="pn-bar"><i id="pn-health-bar"></i></div></div>' +
            '          <div class="pn-stat intimacy"><div class="pn-stat-top"><span>亲密</span><b id="pn-intimacy-v">0</b></div><div class="pn-bar"><i id="pn-intimacy-bar"></i></div></div>' +
            '          <div class="pn-stat nutrition"><div class="pn-stat-top"><span>饱足</span><b id="pn-nutrition-v">0</b></div><div class="pn-bar"><i id="pn-nutrition-bar"></i></div></div>' +
            '          <div class="pn-stat independence"><div class="pn-stat-top"><span>独立</span><b id="pn-independence-v">0</b></div><div class="pn-bar"><i id="pn-independence-bar"></i></div></div>' +
            '        </div>' +
            '          </section>' +
            '          <section class="pn-alert" id="pn-alert" style="display:none"></section>' +
            '          <section class="pn-card pn-talk-card" id="pn-talk-card">' +
            '            <div class="pn-card-head"><div class="pn-card-title"><span>对它说句话</span><em>WHISPER</em></div></div>' +
            '            <div class="pn-feed-row">' +
            '              <input id="pn-feed-input" type="text" maxlength="120" autocomplete="off" placeholder="对它说句话…">' +
            '              <button class="pn-send-btn" id="pn-feed-send" aria-label="说给它听">' + ICON.send + '</button>' +
            '            </div>' +
            '            <div class="pn-actions" id="pn-actions"></div>' +
            '          </section>' +
            '          <section class="pn-ending-card" id="pn-ending-card" style="display:none"></section>' +
            '          <section class="pn-card" id="pn-mail-card" style="display:none">' +
            '            <div class="pn-card-title"><span>信箱</span><em>LETTERS</em></div>' +
            '            <div class="pn-mail-list" id="pn-mail-list"></div>' +
            '            <div class="pn-mail-write"><input id="pn-letter-input" type="text" maxlength="300" autocomplete="off" placeholder="写封信给它…"><button class="pn-send-btn" id="pn-letter-send" aria-label="寄出">' + ICON.send + '</button></div>' +
            '          </section>' +
            '          <section class="pn-card" id="pn-treasure-card" style="display:none">' +
            '            <div class="pn-card-title"><span>宝贝盒</span><em>TREASURE</em></div>' +
            '            <div class="pn-treasure-list" id="pn-treasure-list"></div>' +
            '          </section>' +
            '          <section class="pn-card pn-log-card" id="pn-log-card">' +
            '            <div class="pn-card-head"><div class="pn-card-title"><span>它的日子</span><em>JOURNAL</em></div></div>' +
            '            <div class="pn-log-list" id="pn-log-list"></div>' +
            '          </section>' +
            '        </div>' +
            '      </div>' +
            '    </main>' +
            '    <div class="pn-sheet" id="pn-settings-sheet">' +
            '      <div class="pn-sheet-panel">' +
            '        <div class="pn-sheet-grab"></div>' +
            '        <div class="pn-sheet-head"><span>设置</span><button class="pn-sheet-close" id="pn-sheet-close" aria-label="关闭">' + ICON.close + '</button></div>' +
            '        <div class="pn-set-row"><span>名字</span><input id="pn-name-input" type="text" maxlength="8" autocomplete="off"></div>' +
            '        <div class="pn-set-row"><span>开启悬浮窗</span><button class="pn-switch" id="pn-float-switch" role="switch" aria-checked="false"></button></div>' +
            '        <div class="pn-set-row"><span>在聊天里说话</span><button class="pn-switch" id="pn-chat-switch" role="switch" aria-checked="false"></button></div>' +
            '        <div class="pn-set-row"><span>每天最多说几句</span><input id="pn-chat-limit" class="pn-limit-input" type="number" min="0" max="50" step="1" inputmode="numeric" autocomplete="off"></div>' +
            '        <div class="pn-set-row pn-set-link" id="pn-album-link"><span>成长相册</span><span class="pn-arrow">›</span></div>' +
            '        <div class="pn-set-row pn-set-link" id="pn-profile-link"><span>成长画像</span><span class="pn-arrow">›</span></div>' +
            '        <div class="pn-set-row pn-set-link" id="pn-notebook-link"><span>它的小本子</span><span class="pn-arrow">›</span></div>' +
            '      </div>' +
            '    </div>' +
            '    <div class="pn-subpage" id="pn-album-page">' +
            '      <div class="pn-subhead"><button class="pn-head-btn" id="pn-album-back" aria-label="返回">' + ICON.back + '</button><div class="pn-subhead-title">成长相册</div></div>' +
            '      <div class="pn-subscroll" id="pn-album-list"></div>' +
            '    </div>' +
            '    <div class="pn-subpage" id="pn-profile-page">' +
            '      <div class="pn-subhead"><button class="pn-head-btn" id="pn-profile-back" aria-label="返回">' + ICON.back + '</button><div class="pn-subhead-title">成长画像</div></div>' +
            '      <div class="pn-subscroll" id="pn-profile-body"></div>' +
            '    </div>' +
            '    <div class="pn-subpage" id="pn-notebook-page">' +
            '      <div class="pn-subhead"><button class="pn-head-btn" id="pn-notebook-back" aria-label="返回">' + ICON.back + '</button><div class="pn-subhead-title">它的小本子</div></div>' +
            '      <div class="pn-subscroll" id="pn-notebook-list"></div>' +
            '    </div>' +
            '  </div>' +
            '</div>' +
            '<div id="pn-confirm-modal">' +
            '  <div class="pn-modal-card">' +
            '    <div class="pn-modal-icon"><img class="pn-modal-crab" src="js/lib/crab-runway/assets/wave.svg" alt=""></div>' +
            '    <div class="pn-modal-title" id="pn-confirm-title"></div>' +
            '    <div class="pn-modal-actions"><button class="pn-modal-cancel" id="pn-confirm-cancel">取消</button><button class="pn-modal-ok" id="pn-confirm-ok">确定</button></div>' +
            '  </div>' +
            '</div>' +
            '<div id="pn-mention-suggest" class="pn-mention-suggest" role="listbox" aria-label="艾特小螃蟹">' +
            '  <button type="button" class="pn-mention-item"><img class="pn-mention-av" alt=""><span class="pn-mention-name"></span></button>' +
            '</div>' +
            '<button type="button" id="pn-chat-hint" class="pn-chat-hint" aria-label="打开养崽" hidden><img class="pn-chat-hint-av" alt=""><span class="pn-chat-hint-txt"></span></button>' +
            '<div id="pn-float-layer"></div>';
        while (styleHost.firstChild) document.body.appendChild(styleHost.firstChild);
        pageEl = $('crab-nursery-page');
        confirmEl = $('pn-confirm-modal');
        floatLayer = $('pn-float-layer');
        hintEl = $('pn-chat-hint');
        bindEvents();
        initMentionSuggest();
        window.addEventListener('resize', function () { syncFloatLayer(); positionMentionBox(); syncChatHint(); });
    }

    function bindEvents() {
        $('pn-back').addEventListener('click', closePage);
        $('pn-settings-btn').addEventListener('click', openSettings);
        $('pn-sheet-close').addEventListener('click', closeSettings);
        $('pn-settings-sheet').addEventListener('click', function (e) { if (e.target === $('pn-settings-sheet')) closeSettings(); });
        $('pn-float-switch').addEventListener('click', function () {
            if (!currentPet) return;
            var on = !currentPet.float.enabled;
            CORE.setFloat(currentPet, on);
            renderSettings();
            syncFloatLayer();
        });
        $('pn-chat-switch').addEventListener('click', function () {
            if (!currentPet) return;
            var on = !(currentPet.chatSpeak && currentPet.chatSpeak.enabled);
            CORE.setChatSpeak(currentPet, on);
            renderSettings();
            if (on) enablePetChatSpeak(currentPet);
        });
        var limitInput = $('pn-chat-limit');
        if (limitInput) {
            var saveLimit = function () {
                if (!currentPet) return;
                this.value = CORE.setChatSpeakLimit(currentPet, this.value);
            };
            limitInput.addEventListener('change', saveLimit);
            limitInput.addEventListener('blur', saveLimit);
            limitInput.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') { e.preventDefault(); this.blur(); }
            });
        }
        $('pn-name-input').addEventListener('change', function () {
            if (!currentPet) return;
            var v = this.value.trim();
            if (v) { CORE.rename(currentPet, v); renderHeader(); renderHero(); syncChatHint(); }
            else this.value = currentPet.name || '';
        });
        $('pn-chat-hint').addEventListener('click', function () {
            var cid = this.getAttribute('data-chat-id');
            if (cid) open(cid, 'private');
        });
        $('pn-name-input').addEventListener('blur', function () { this.dispatchEvent(new Event('change')); });
        $('pn-album-link').addEventListener('click', function () { closeSettings(); openAlbum(); });
        $('pn-profile-link').addEventListener('click', function () { closeSettings(); openProfile(); });
        $('pn-notebook-link').addEventListener('click', function () { closeSettings(); openNotebook(); });
        $('pn-album-back').addEventListener('click', function () { $('pn-album-page').classList.remove('open'); });
        $('pn-profile-back').addEventListener('click', function () { $('pn-profile-page').classList.remove('open'); });
        $('pn-notebook-back').addEventListener('click', function () { $('pn-notebook-page').classList.remove('open'); });
        $('pn-pet-tap').addEventListener('click', function () {
            if (!currentPet || currentPet.status !== 'active') return;
            var r = CORE.act(currentPet, 'touch');
            if (r && r.ok) {
                popPet();
                chooseArtForAction('touch');
                if (r.said) showBubbleMoment(r.said);
                renderAll();
                playActionFx('touch');
            }
        });
        $('pn-feed-send').addEventListener('click', doFeed);
        $('pn-feed-input').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); doFeed(); }
        });
        $('pn-actions').addEventListener('click', function (e) {
            var btn = e.target.closest('[data-kind]');
            if (!btn || !currentPet) return;
            var kind = btn.getAttribute('data-kind');
            var r = CORE.act(currentPet, kind);
            if (r && r.ok) {
                popPet();
                chooseArtForAction(kind);
                if (r.said) showBubbleMoment(r.said);
                else if (r.line) showBubbleMoment(r.line);
                renderAll();
                var freshBtn = $('pn-actions') ? $('pn-actions').querySelector('[data-kind="' + kind + '"]') : null;
                if (freshBtn) {
                    freshBtn.classList.add('pn-chip-pressed');
                    setTimeout(function () { freshBtn.classList.remove('pn-chip-pressed'); }, 480);
                }
                playActionFx(kind, freshBtn);
            } else if (r && r.message) {
                showBubbleMoment(r.message);
            }
        });
        $('pn-alert').addEventListener('click', onAlertClick);
        $('pn-letter-send').addEventListener('click', doWriteLetter);
        $('pn-letter-input').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); doWriteLetter(); }
        });
        $('pn-confirm-cancel').addEventListener('click', hideConfirm);
        $('pn-confirm-ok').addEventListener('click', confirmCreate);
        confirmEl.addEventListener('click', function (e) { if (e.target === confirmEl) hideConfirm(); });
    }

    function showConfirm(chatId, char) {
        currentChatId = chatId;
        currentPet = null;
        var rn = char.remarkName || char.name || char.realName || 'TA';
        $('pn-confirm-title').textContent = '和' + rn + '一起养崽？';
        confirmEl.classList.add('open');
    }
    function hideConfirm() { confirmEl.classList.remove('open'); }
    function confirmCreate() {
        if (!currentChatId) { hideConfirm(); return; }
        var rn = roleNameOf(currentChatId);
        var pet = CORE.createPet(currentChatId, rn);
        hideConfirm();
        openPage(currentChatId);
        showBubbleMoment('哇——');
    }

    // ---------- 打开 / 关闭页面 ----------
    function open(chatId, chatType) {
        if (chatType && chatType !== 'private') return;
        if (!chatId) return;
        buildDOM();
        var char = findChar(chatId);
        if (!char) return;
        var pet = CORE.getPet(chatId);
        currentChatId = chatId;
        currentPet = pet || null;
        if (!pet) { showConfirm(chatId, char); return; }
        openPage(chatId);
    }

    function openPage(chatId) {
        buildDOM();
        var pet = CORE.getPet(chatId);
        if (!pet) { currentChatId = null; currentPet = null; return; }
        hideConfirm();
        currentChatId = chatId;
        currentPet = pet;
        CORE.ensureShape(pet);
        initMissing(pet);
        var char = findChar(chatId);
        try { CORE.tick(pet, { now: Date.now() }); CORE.learnOverheard(pet, char, Date.now()); } catch (e) { console.warn('[Nursery] tick', e); }
        pageEl.classList.add('open');
        document.body.classList.add('pn-nursery-open');
        $('pn-scroll').scrollTop = 0;
        artStageKey = ''; artIndex = 0; lastPetArtSrc = '';
        renderAll();
        if (pageTimer) clearInterval(pageTimer);
        pageTimer = setInterval(tickActive, 15000);
        startArtTimer();
        syncFloatLayer();
    }
    function closePage() {
        if (pageTimer) { clearInterval(pageTimer); pageTimer = null; }
        stopArtTimer();
        artStageKey = ''; artIndex = 0; lastPetArtSrc = '';
        activePetFx = '';
        pageEl.classList.remove('open');
        $('pn-settings-sheet').classList.remove('open');
        $('pn-album-page').classList.remove('open');
        $('pn-profile-page').classList.remove('open');
        $('pn-notebook-page').classList.remove('open');
        sheetOpen = false;
        document.body.classList.remove('pn-nursery-open');
        hideConfirm();
        currentChatId = null;
        currentPet = null;
        save();
        syncFloatLayer();
    }
    function openSettings() {
        if (!currentPet) return;
        renderSettings();
        $('pn-settings-sheet').classList.add('open');
        sheetOpen = true;
    }
    function closeSettings() {
        $('pn-settings-sheet').classList.remove('open');
        sheetOpen = false;
        if (currentPet) CORE.rename(currentPet, currentPet.name);
    }
    function renderSettings() {
        if (!currentPet) return;
        $('pn-name-input').value = currentPet.name || '';
        var sw = $('pn-float-switch');
        sw.classList.toggle('on', !!currentPet.float.enabled);
        sw.setAttribute('aria-checked', currentPet.float.enabled ? 'true' : 'false');
        var csw = $('pn-chat-switch');
        if (csw) {
            var chatOn = !!(currentPet.chatSpeak && currentPet.chatSpeak.enabled);
            csw.classList.toggle('on', chatOn);
            csw.setAttribute('aria-checked', chatOn ? 'true' : 'false');
        }
        var clim = $('pn-chat-limit');
        if (clim) clim.value = (currentPet.chatSpeak && currentPet.chatSpeak.dailyLimit != null) ? currentPet.chatSpeak.dailyLimit : 3;
    }
    function initMissing(pet) {
        if (!pet.letters) pet.letters = [];
        if (!pet.float) pet.float = { enabled: false, x: null, y: null };
        if (!pet.chatSpeak) pet.chatSpeak = { enabled: false, lastAt: 0, dayKey: '', count: 0, markTs: 0, dailyLimit: 3, lastMentionId: '' };
        if (pet.chatSpeak.dailyLimit == null) pet.chatSpeak.dailyLimit = 3;
        if (pet.chatSpeak.lastMentionId == null) pet.chatSpeak.lastMentionId = '';
        if (!pet.pending) pet.pending = { cry: null, ask: null, choice: null };
        if (!pet.log) pet.log = [];
        if (!pet.album) pet.album = [];
        if (!pet.utterances) pet.utterances = [];
    }

    // ---------- 操作 ----------
    function doFeed() {
        if (!currentPet) return;
        var input = $('pn-feed-input');
        var text = input.value.trim();
        if (!text) { input.focus(); return; }
        if (currentPet.status === 'graduated') return;
        var r = CORE.feed(currentPet, text, { ts: Date.now() });
        input.value = '';
        if (r && r.ok) chooseArtForAction('talk');
        if (r && r.said) showBubbleMoment(r.said);
        else if (r && r.message) showBubbleMoment(r.message);
        if (r && r.ok) popPet();
        renderAll();
    }
    function doWriteLetter() {
        if (!currentPet || currentPet.status !== 'graduated') return;
        var input = $('pn-letter-input');
        var text = input.value.trim();
        if (!text) return;
        var r = CORE.writeLetter(currentPet, text, Date.now());
        if (r && r.ok) { input.value = ''; chooseArtForAction('talk'); renderAll(); }
    }
    function onAlertClick(e) {
        var btn = e.target.closest('[data-pn-act]');
        if (!btn || !currentPet) return;
        var act = btn.getAttribute('data-pn-act');
        var now = Date.now();
        var fxKind = '';
        if (act === 'cry') {
            var cryKind = btn.getAttribute('data-kind');
            var r = CORE.respondCry(currentPet, cryKind, now);
            if (r && r.ok) {
                if (r.said) showBubbleMoment(r.said); else showBubbleMoment('它安静下来了。');
                popPet();
                fxKind = cryKind;
                chooseArtForAction(fxKind);
            } else if (r && r.message) showBubbleMoment(r.message);
        } else if (act === 'burp') {
            var br = CORE.act(currentPet, 'burp', { ts: now });
            if (br && br.ok) {
                if (br.said) showBubbleMoment(br.said);
                else if (br.line) showBubbleMoment(br.line);
                popPet();
                fxKind = 'burp';
                chooseArtForAction(fxKind);
            } else if (br && br.message) showBubbleMoment(br.message);
        } else if (act === 'ask') {
            var rr = CORE.respondAsk(currentPet, now);
            if (rr && rr.ok) { chooseArtForAction('hold'); showBubbleMoment(rr.said || '它往你身边靠了靠。'); popPet(); fxKind = 'hold'; }
        } else if (act === 'choice') {
            var c = CORE.choose(currentPet, btn.getAttribute('data-opt'), now);
            if (c && c.ok) showBubbleMoment(c.message);
        } else if (act === 'farewell') {
            var f = CORE.farewell(currentPet, now);
            if (f && f.ok) { chooseArtForAction('runaway'); showBubbleMoment('它搬出去住了。到了会写信的。'); }
        } else if (act === 'stay') {
            var s = CORE.stay(currentPet, now);
            if (s && s.ok) { chooseArtForAction('talk'); showBubbleMoment('“好。那就明天。”'); }
            else if (s && s.message) showBubbleMoment(s.message);
        }
        renderAll();
        if (fxKind) playActionFx(fxKind);
    }
    function showBubbleMoment(text) {
        bubbleMoment = text || '';
        if (bubbleTimer) clearTimeout(bubbleTimer);
        bubbleTimer = setTimeout(function () { bubbleMoment = ''; if (currentPet) renderHero(); }, 3200);
        renderHero();
    }
    function popPet() {
        var b = $('pn-pet-tap');
        if (!b) return;
        b.classList.remove('pn-pop');
        void b.offsetWidth;
        b.classList.add('pn-pop');
        setTimeout(function () { b.classList.remove('pn-pop'); }, 520);
    }
    // ---------- 动作特效：每个按钮一套专属小动画 ----------
    function playActionFx(kind, clickedBtn) {
        var cfg = FX_CONFIG[kind] || FX_CONFIG.touch;
        var layer = $('pn-fx-layer');
        var pet = $('pn-pet-tap');
        if (!layer || !pet) return;
        var reduce = false;
        try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { }
        var bubble = $('pn-bubble');
        if (bubble) {
            bubble.classList.remove('pn-fx-bubble');
            void bubble.offsetWidth;
            bubble.classList.add('pn-fx-bubble');
            setTimeout(function () { bubble.classList.remove('pn-fx-bubble'); }, 520);
        }
        if (reduce) { layer.innerHTML = ''; return; }
        var seq = playActionFx._seq = (playActionFx._seq || 0) + 1;
        ['pn-fx-sway', 'pn-fx-jump', 'pn-fx-nod', 'pn-fx-chat', 'pn-fx-shake', 'pn-fx-squish', 'pn-fx-wiggle'].forEach(function (c) { pet.classList.remove(c); });
        void pet.offsetWidth;
        activePetFx = cfg.pet;
        pet.classList.add(cfg.pet);
        setTimeout(function () { if (playActionFx._seq === seq) { activePetFx = ''; pet.classList.remove(cfg.pet); } }, 980);
        layer.innerHTML = '';
        var ring = document.createElement('span');
        ring.className = 'pn-fx-ring';
        ring.style.setProperty('--fx-ring', cfg.ring);
        layer.appendChild(ring);
        var ring2 = document.createElement('span');
        ring2.className = 'pn-fx-ring pn-fx-ring-2';
        ring2.style.setProperty('--fx-ring', cfg.ring);
        layer.appendChild(ring2);
        var n = cfg.count || 10;
        var baseSize = { heart: 19, star: 20, sparkle: 17, bubble: 26, note: 21, alert: 22, drop: 19, cloud: 25, letter: 25 };
        for (var i = 0; i < n; i++) {
            var token = cfg.items[i % cfg.items.length];
            var parts = token.split(':');
            var type = parts[0];
            var label = parts[1] || '';
            var el = document.createElement('span');
            if (type === 'bubble2') el.className = 'pn-fx pn-fx-bubble pn-fx-b';
            else el.className = 'pn-fx pn-fx-' + type;
            var sz = (baseSize[type] || 20) * (0.84 + Math.random() * 0.48);
            var ang = (-90 + (Math.random() - 0.5) * (cfg.spread || 120)) * Math.PI / 180;
            var d = (cfg.dist || 125) * (0.62 + Math.random() * 0.52);
            var dx = Math.cos(ang) * d, dy = Math.sin(ang) * d;
            var r1 = (Math.random() * 26 - 13), r2 = (Math.random() * 96 - 48);
            el.style.setProperty('--fx-size', sz.toFixed(1) + 'px');
            el.style.setProperty('--fx-x1', (dx * 0.36).toFixed(1) + 'px');
            el.style.setProperty('--fx-y1', (dy * 0.36).toFixed(1) + 'px');
            el.style.setProperty('--fx-x2', dx.toFixed(1) + 'px');
            el.style.setProperty('--fx-y2', (dy - 14).toFixed(1) + 'px');
            el.style.setProperty('--fx-r1', r1.toFixed(1) + 'deg');
            el.style.setProperty('--fx-r2', r2.toFixed(1) + 'deg');
            el.style.setProperty('--fx-s', (0.82 + Math.random() * 0.36).toFixed(2));
            el.style.setProperty('--fx-dur', (1000 + Math.random() * 480).toFixed(0) + 'ms');
            el.style.setProperty('--fx-delay', (Math.random() * 150).toFixed(0) + 'ms');
            var svg = FX_SVG[type] || FX_SVG.sparkle;
            if (type === 'letter') svg = svg.replace('__T__', label);
            el.innerHTML = svg;
            layer.appendChild(el);
        }
        setTimeout(function () { if (playActionFx._seq === seq) layer.innerHTML = ''; }, 1880);
    }
    function tickActive() {
        if (!currentPet || !pageEl.classList.contains('open')) return;
        if (!CORE.getPet(currentChatId)) return;
        var before = currentPet.status;
        try { CORE.tick(currentPet, { now: Date.now() }); CORE.learnOverheard(currentPet, findChar(currentChatId), Date.now()); } catch (e) { }
        renderAll();
        if (before !== currentPet.status) syncFloatLayer();
    }

    // ---------- 渲染 ----------
    function renderAll() {
        if (!currentPet) return;
        renderHeader();
        renderHero();
        renderStats();
        renderAlert();
        renderTalk();
        renderEnding();
        renderMail();
        renderTreasure();
        renderLog();
    }
    function renderHeader() {
        if (!currentPet) return;
        var meta = stageMeta(currentPet);
        $('pn-baby-name').textContent = currentPet.name || '小团子';
        $('pn-stage-pill').textContent = meta.stage.cn;
        $('pn-stage-pill').style.color = meta.stage.color;
        $('pn-stage-pill').style.background = meta.stage.color + '22';
    }
    function renderHero() {
        if (!currentPet) return;
        var meta = stageMeta(currentPet);
        var pool = stageArtPool(meta);
        syncStageArt(meta);
        var forced = stateArtIndex(pool, currentPet);
        if (forced >= 0) artIndex = forced;
        if (artIndex < 0 || artIndex >= pool.length) artIndex = 0;
        var entry = pool[artIndex] || pool[0];
        var src = artIndex === 0 ? meta.stage.art : entry.src;
        var img = $('pn-pet-img');
        var btn = $('pn-pet-tap');
        var changed = !!lastPetArtSrc && lastPetArtSrc !== src;
        if (img.getAttribute('src') !== src) img.setAttribute('src', src);
        img.alt = meta.stage.cn + '小螃蟹 · ' + (entry.label || '');
        img.setAttribute('data-art', entry.label || '');
        lastPetArtSrc = src;
        var isRaster = /\.(webp|png)(\?|$)/i.test(src);
        btn.className = 'pn-pet-btn pn-size-' + meta.idx + (entry.scene ? ' pn-pet-scene' : '') + (isRaster ? ' pn-pet-raster' : '') + (activePetFx ? ' ' + activePetFx : '');
        if (changed) {
            img.classList.remove('pn-art-in');
            void img.offsetWidth;
            img.classList.add('pn-art-in');
            clearTimeout(renderHero._swapTimer);
            renderHero._swapTimer = setTimeout(function () { img.classList.remove('pn-art-in'); }, 520);
        }
        var day = Math.floor(meta.days);
        pageEl.setAttribute('data-pn-stage', meta.stage.key || 'infant');
        $('pn-stage-en').textContent = meta.stage.en + ' · 第 ' + day + ' 天';
        var tags = [];
        if (currentPet.sick && currentPet.sick.active) tags.push('<span class="pn-hero-tag">生病中</span>');
        if ((currentPet.state.digestLoad || 0) >= 100) tags.push('<span class="pn-hero-tag">吃撑了</span>');
        if (currentPet.status === 'runaway') tags.push('<span class="pn-hero-tag">不在家</span>');
        $('pn-hero-tags').innerHTML = tags.join('');
        var text = bubbleMoment || CORE.currentBubble(currentPet);
        var bubble = $('pn-bubble');
        bubble.textContent = text || '';
        var crying = !!(currentPet.pending && currentPet.pending.cry && !currentPet.pending.cry.responded);
        bubble.classList.toggle('pn-cry', crying);
    }
    function setStat(name, val) {
        var v = Math.round(val || 0);
        var vEl = $('pn-' + name + '-v');
        var bEl = $('pn-' + name + '-bar');
        if (vEl) vEl.textContent = v;
        if (bEl) bEl.style.width = Math.max(0, Math.min(100, v)) + '%';
    }
    function renderStats() {
        if (!currentPet) return;
        var st = currentPet.state;
        var show = currentPet.status !== 'graduated';
        $('pn-stats-card').style.display = show ? '' : 'none';
        setStat('mood', st.mood);
        setStat('health', st.health);
        setStat('intimacy', st.intimacy);
        setStat('nutrition', st.nutrition);
        setStat('independence', st.independence == null ? 55 : st.independence);
    }
    function renderAlert() {
        var box = $('pn-alert');
        if (!currentPet || currentPet.status === 'graduated') { box.style.display = 'none'; box.innerHTML = ''; return; }
        var html = '';
        var cls = 'pn-alert';
        if (currentPet.status === 'runaway') {
            html = '<div class="pn-alert-tag">它不在家</div><div class="pn-alert-title">它留下一句「我出去训练了」</div><div class="pn-alert-text">打过去只有 output error。把以前教过它的话，原样再说一遍，也许能把它找回来。</div>';
        } else if (currentPet.pending && currentPet.pending.cry) {
            cls += ' pn-alert-cry';
            var c = currentPet.pending.cry;
            var label = c.type === 'hungry' ? CORE.actionLabel('feed', CORE.stageIdx(currentPet)) : c.type === 'diaper' ? '换尿布' : c.type === 'hold' ? '抱抱它' : '哄哄它';
            var kind = c.type === 'hungry' ? 'feed' : c.type === 'diaper' ? 'diaper' : c.type === 'hold' ? 'hold' : 'soothe';
            html = '<div class="pn-alert-tag">夜里</div><div class="pn-alert-title">它哭了</div><div class="pn-alert-text">' + esc(c.text) + '</div><div class="pn-alert-actions"><button class="pn-btn" data-pn-act="cry" data-kind="' + kind + '">' + label + '</button></div>';
        } else if (currentPet.pending && currentPet.pending.burp && Date.now() <= currentPet.pending.burp.expiresAt) {
            cls += ' pn-alert-burp';
            html = '<div class="pn-alert-tag">刚吃过奶</div><div class="pn-alert-title">它要拍嗝</div><div class="pn-alert-actions"><button class="pn-btn" data-pn-act="burp">拍嗝</button></div>';
        } else if (currentPet.farewell && !currentPet.farewell.done) {
            cls += ' pn-alert-farewell';
            html = '<div class="pn-alert-tag">成年日</div><div class="pn-alert-title">它说想出去住了</div><div class="pn-alert-text">「我想出去住了。」它说完就看着你，不催，也不收回。</div><div class="pn-alert-actions"><button class="pn-btn pn-btn-green" data-pn-act="farewell">去吧</button><button class="pn-btn pn-btn-ghost" data-pn-act="stay">今天先别走</button></div>';
        } else if (currentPet.pending && currentPet.pending.choice) {
            cls += ' pn-alert-choice';
            var ch = currentPet.pending.choice;
            var opts = CORE.CHOICE_OPTIONS[ch.key] || { a: '好', b: '算了' };
            html = '<div class="pn-alert-tag">要你拿主意</div><div class="pn-alert-title">' + esc(currentPet.name || '它') + '这儿有件事</div><div class="pn-alert-text">' + esc(ch.scene) + '</div><div class="pn-alert-actions"><button class="pn-btn pn-btn-soft" data-pn-act="choice" data-opt="a">' + esc(opts.a) + '</button><button class="pn-btn pn-btn-soft" data-pn-act="choice" data-opt="b">' + esc(opts.b) + '</button></div>';
        } else if (currentPet.pending && currentPet.pending.ask) {
            html = '<div class="pn-alert-tag">它来找你了</div><div class="pn-alert-title">' + esc(currentPet.name || '它') + '凑过来了</div><div class="pn-alert-text">' + esc(currentPet.pending.ask.scene) + '</div><div class="pn-alert-actions"><button class="pn-btn" data-pn-act="ask">抱抱它</button></div>';
        }
        if (!html) { box.style.display = 'none'; box.innerHTML = ''; return; }
        box.className = cls;
        box.style.display = '';
        box.innerHTML = html;
    }
    function renderTalk() {
        var card = $('pn-talk-card');
        var input = $('pn-feed-input');
        var send = $('pn-feed-send');
        var actions = $('pn-actions');
        if (!currentPet) return;
        var graduated = currentPet.status === 'graduated';
        card.style.display = graduated ? 'none' : '';
        if (graduated) return;
        var runaway = currentPet.status === 'runaway';
        input.placeholder = runaway ? '把它以前听过的话，原样再说一遍…' : '对它说句话…';
        if (runaway) {
            actions.style.display = 'none';
            actions.innerHTML = '';
            return;
        }
        actions.style.display = '';
        var stage = CORE.stageIdx(currentPet);
        var list = CORE.availableActions(currentPet);
        var html = '';
        list.forEach(function (k) {
            var meta = CORE.actionMeta(k, stage) || CORE.ACTION_META[k];
            if (!meta) return;
            var ic = (k === 'feed' && stage > 0) ? ACT_ICON_FEED_MEAL : (ACT_ICON[k] || '');
            html += '<button class="pn-chip" data-kind="' + k + '"><span class="pn-chip-ic">' + ic + '</span><span class="pn-chip-label">' + esc(meta.label) + '</span></button>';
        });
        // 保留横向滚动位置
        var prevScroll = actions.scrollLeft;
        actions.setAttribute('data-count', list.length);
        actions.innerHTML = html;
        actions.scrollLeft = prevScroll;
        send.disabled = false;
    }
    function renderEnding() {
        var card = $('pn-ending-card');
        if (!currentPet || currentPet.status !== 'graduated') { card.style.display = 'none'; card.innerHTML = ''; return; }
        var en = currentPet.ending || 'silent';
        card.style.display = '';
        card.innerHTML = '<div class="pn-ending-label">ENDING</div><div class="pn-ending-name">' + esc(CORE.ENDING_CN[en] || '') + '</div><div class="pn-ending-desc">' + esc(ENDING_DESC[en] || '') + '</div>';
    }
    function renderMail() {
        var card = $('pn-mail-card');
        if (!currentPet || currentPet.status !== 'graduated') { card.style.display = 'none'; return; }
        card.style.display = '';
        var list = CORE.lettersOf(currentPet) || [];
        var box = $('pn-mail-list');
        if (!list.length) {
            box.innerHTML = '<div class="pn-letter-empty">还没有来信。</div>';
            return;
        }
        var html = '';
        list.slice(0, 20).forEach(function (L) {
            html += '<div class="pn-letter' + (L.dir === 'out' ? ' from-me' : '') + '"><div class="pn-letter-head"><span>' + (L.dir === 'out' ? '我寄出的' : '它寄来的') + '</span><span>' + fmtTime(L.ts) + '</span></div>' + esc(L.body) + '</div>';
        });
        box.innerHTML = html;
    }
    function renderTreasure() {
        var card = $('pn-treasure-card');
        if (!currentPet || currentPet.status === 'graduated') { card.style.display = 'none'; return; }
        var list = CORE.treasures(currentPet) || [];
        if (!list.length) { card.style.display = 'none'; return; }
        card.style.display = '';
        $('pn-treasure-list').innerHTML = list.map(function (w) { return '<span class="pn-treasure-pill">' + esc(w) + '</span>'; }).join('');
    }
    function renderLog() {
        if (!currentPet) return;
        var log = currentPet.log || [];
        var box = $('pn-log-list');
        if (!log.length) { box.innerHTML = '<div class="pn-empty-inline">还没有记录。</div>'; return; }
        var html = '';
        log.slice(0, 16).forEach(function (item) {
            html += '<div class="pn-log-item kind-' + esc(item.kind || 'note') + '"><span class="pn-log-dot"></span><span class="pn-log-text">' + esc(item.text) + '</span><span class="pn-log-time">' + fmtTime(item.ts) + '</span></div>';
        });
        box.innerHTML = html;
    }

    // ---------- 相册 / 画像 ----------
    function openAlbum() {
        if (!currentPet) return;
        var list = currentPet.album || [];
        var box = $('pn-album-list');
        if (!list.length) box.innerHTML = '<div class="pn-empty-inline">还没有记录。</div>';
        else {
            box.innerHTML = list.map(function (a) {
                return '<div class="pn-album-item"><div class="pn-album-title">' + esc(a.title) + '</div>' + (a.note ? '<div class="pn-album-note">' + esc(a.note) + '</div>' : '') + '<div class="pn-album-time">' + fmtTime(a.ts) + '</div></div>';
            }).join('');
        }
        $('pn-album-page').classList.add('open');
    }
    function pvRow(label, val, cls) {
        var v = Math.max(0, Math.min(100, Math.round(val || 0)));
        return '<div class="pn-pv-row"><span>' + esc(label) + '</span><div class="pn-pv-bar"><i class="' + cls + '" style="width:' + v + '%"></i></div><b>' + v + '</b></div>';
    }
    function relLine(label, r) {
        if (!r) return '';
        return '<div class="pn-rel-row"><b>' + esc(label) + '</b><span>亲近 ' + Math.round(r.close || 0) + ' · 安心 ' + Math.round(r.secure || 0) + ' · 踏实 ' + Math.round(r.steady || 0) + ' · 委屈 ' + Math.round(r.grievance || 0) + '</span></div>';
    }
    function openProfile() {
        if (!currentPet) return;
        var p = CORE.portrait(currentPet, Date.now());
        var st = p.state;
        var roleLabel = currentPet.roleName || 'TA';
        var scenesCn = { teaching: '教它说', bedtime: '睡前', overheard: '偷听', other: '其他' };
        var sceneStr = Object.keys(p.scenes || {}).map(function (k) { return (scenesCn[k] || k) + ' ' + p.scenes[k] + ' 句'; }).join(' · ') || '—';
        var speakerStr = Object.keys(p.speakers || {}).map(function (k) { return k + ' ' + p.speakers[k] + ' 句'; }).join(' · ') || '—';
        var cryStr = (p.cryLedger || []).slice(-6).map(function (L) {
            var md = String(L.date || '').split('-'); var dd = md.length >= 3 ? md[1] + '/' + md[2] : L.date;
            return dd + ' ' + (L.cn || L.type) + '·' + (L.responded ? '回应' : '自己睡');
        }).join('<br>') || '—';
        var firstStr = (p.firsts || []).slice(0, 10).map(function (f) { return '· ' + f.title + (f.note ? '：' + f.note : ''); }).join('<br>') || '—';
        var html = '<div class="pn-profile-grid">' +
            '<div class="pn-profile-cell"><span>阶段</span><b>' + esc(p.stage.cn) + ' · 第 ' + Math.floor(p.ageDays) + ' 天</b></div>' +
            '<div class="pn-profile-cell"><span>语料字数</span><b>' + p.totalChars + ' 字</b></div>' +
            '<div class="pn-profile-cell"><span>词汇量</span><b>' + p.vocab + ' 个</b></div>' +
            '<div class="pn-profile-cell"><span>夜间回应</span><b>' + (p.responseRate == null ? '—' : p.responseRate + '%') + '</b></div>' +
            '</div>' +
            '<div class="pn-profile-lines"><div class="pn-sec-title">三轴</div>' +
            pvRow('亲密', p.axes.intimacy, 'pv-pink') + pvRow('独立', p.axes.independence, 'pv-green') + pvRow('依赖', p.axes.dependence, 'pv-purple') +
            '</div>' +
            '<div class="pn-profile-lines"><div class="pn-sec-title">对你们</div>' +
            relLine('你', p.relations.you) + relLine(roleLabel, p.relations.role) +
            (p.lastRoleQuote ? '<div class="pn-rel-quote">' + esc(roleLabel) + ' 说过：「' + esc(p.lastRoleQuote.slice(0, 18)) + '」</div>' : '') +
            '</div>' +
            '<div class="pn-profile-lines"><div class="pn-sec-title">语料构成</div>' +
            '亲口听过的：' + (p.sources.direct || 0) + ' 句 · 偷听来的：' + (p.sources.overheard || 0) + ' 句<br>' +
            '声部：' + esc(speakerStr) + '<br>场景：' + esc(sceneStr) +
            '</div>' +
            '<div class="pn-profile-lines"><div class="pn-sec-title">语言面</div>' +
            '拒绝率 ' + p.language.refusalRate + '% · 涌现率 ' + p.language.emergenceRate + '%<br>' +
            '家常词块：' + (p.language.chunks.length ? esc(p.language.chunks.join(' · ')) : '—') + '<br>' +
            '最常说的字：' + (p.topWords.length ? esc(p.topWords.join(' ')) : '—') +
            '</div>' +
            '<div class="pn-profile-lines"><div class="pn-sec-title">夜哭逐夜账</div>' + cryStr + '</div>' +
            '<div class="pn-profile-lines"><div class="pn-sec-title">关键第一次</div>' + firstStr + '</div>' +
            '<div class="pn-profile-lines">宝贝盒：' + (p.treasures.length ? esc(p.treasures.join(' · ')) : '—') +
            '<br>心情 ' + Math.round(st.mood) + ' · 健康 ' + Math.round(st.health) + ' · 亲密 ' + Math.round(st.intimacy) + ' · 饱足 ' + Math.round(st.nutrition) + (p.ending ? '<br>结局：' + esc(p.ending) : '') +
            '</div>';
        $('pn-profile-body').innerHTML = html;
        $('pn-profile-page').classList.add('open');
    }
    function openNotebook() {
        if (!currentPet) return;
        var list = currentPet.notebook || [];
        var box = $('pn-notebook-list');
        if (!list.length) box.innerHTML = '<div class="pn-empty-inline">还没有写。</div>';
        else {
            box.innerHTML = list.map(function (entry) {
                return '<div class="pn-album-item"><div class="pn-album-title">' + esc(entry.date) + '</div>' +
                    (entry.lines || []).map(function (l) { return '<div class="pn-note-line">' + esc(l) + '</div>'; }).join('') +
                    '<div class="pn-album-time">' + fmtTime(entry.ts) + '</div></div>';
            }).join('');
        }
        $('pn-notebook-page').classList.add('open');
    }

    // ---------- 悬浮窗 ----------
    function phoneModeNow() {
        var b = document.body;
        return !b.classList.contains('a-mode') && !b.classList.contains('c-mode');
    }
    // 只认当前真正打开的私聊：不能用养崽页面自己记住的 lastChatId，否则切到别的角色会串崽
    function activePhonePrivateChatId() {
        try {
            if (!phoneModeNow()) return '';
            var room = document.getElementById('chat-room-screen');
            if (!room || !room.classList.contains('active')) return '';
            if (window.currentChatType !== 'private' || !window.currentChatId) return '';
            return String(window.currentChatId);
        } catch (e) { return ''; }
    }
    // 当前真正打开的角色私聊（PHONE / 微信 C / Claude A 三种模式），用于放养崽状态小提示
    function activeNurseryChat() {
        try {
            var b = document.body;
            var cApp = document.getElementById('c-app');
            if (b.classList.contains('c-mode') && cApp && cApp.classList.contains('on')) {
                if (!window.CMode || typeof window.CMode.isViewingChat !== 'function') return null;
                var cid = window.CMode.currentChatId || window.currentChatId;
                if (cid && window.currentChatType === 'private' && window.CMode.isViewingChat(cid)) return { id: String(cid), mode: 'c' };
                return null;
            }
            var aApp = document.getElementById('a-app');
            if (b.classList.contains('a-mode') && aApp && aApp.classList.contains('on')) {
                if (b.classList.contains('a-chat-on') && window.currentChatType === 'private' && window.currentChatId) return { id: String(window.currentChatId), mode: 'a' };
                return null;
            }
            var room = document.getElementById('chat-room-screen');
            if (phoneModeNow() && room && room.classList.contains('active') && !room.classList.contains('multi-select-active') && window.currentChatType === 'private' && window.currentChatId) {
                return { id: String(window.currentChatId), mode: 'b' };
            }
        } catch (e) { }
        return null;
    }
    function placeChatHint(mode) {
        if (!hintEl) return;
        if (mode === 'a') {
            var aApp = document.getElementById('a-app');
            if (aApp) {
                if (hintEl.parentNode !== aApp) aApp.appendChild(hintEl);
                aApp.classList.add('pn-chat-hint-on');
            }
            return;
        }
        var oldA = document.getElementById('a-app');
        if (oldA) oldA.classList.remove('pn-chat-hint-on');
        if (mode === 'c') {
            var cv = document.getElementById('c-cv');
            var list = document.getElementById('c-list');
            if (cv && list && list.parentNode === cv) cv.insertBefore(hintEl, list);
            else if (cv) cv.appendChild(hintEl);
            return;
        }
        var content = document.querySelector('#chat-room-screen .content');
        var area = document.getElementById('message-area');
        if (content && area && area.parentNode === content) content.insertBefore(hintEl, area);
        else if (content) content.insertBefore(hintEl, content.firstChild);
    }
    function hideChatHint() {
        if (!hintEl) return;
        if (!hintEl.hidden) hintEl.hidden = true;
        if (hintEl.style.display !== 'none') hintEl.style.display = 'none';
        var aApp = document.getElementById('a-app');
        if (aApp && aApp.classList.contains('pn-chat-hint-on')) aApp.classList.remove('pn-chat-hint-on');
    }
    function syncChatHint() {
        if (!hintEl) hintEl = $('pn-chat-hint');
        if (!hintEl || !CORE) return;
        var ctx = activeNurseryChat();
        if (ctx && ctx.mode === 'c') {
            var cv = document.getElementById('c-cv');
            if (cv && cv.classList.contains('c-ms-on')) ctx = null;
        }
        var pet = ctx ? CORE.getPet(ctx.id) : null;
        var now = Date.now();
        var hint = pet ? CORE.chatHint(pet, now) : null;
        if (!ctx || !pet || !hint) { hideChatHint(); return; }
        placeChatHint(ctx.mode);
        var img = hintEl.querySelector('.pn-chat-hint-av');
        var txt = hintEl.querySelector('.pn-chat-hint-txt');
        var art = petChatArt(pet, now);
        if (img) {
            if (art) {
                if (img.getAttribute('src') !== art) img.setAttribute('src', art);
                img.hidden = false;
            } else img.hidden = true;
        }
        if (txt) txt.textContent = hint.text;
        if (hintEl.getAttribute('data-chat-id') !== ctx.id) hintEl.setAttribute('data-chat-id', ctx.id);
        if (hintEl.getAttribute('data-kind') !== hint.key) hintEl.setAttribute('data-kind', hint.key);
        var cls = 'pn-chat-hint tone-' + (hint.tone || 'calm');
        if (hintEl.className !== cls) hintEl.className = cls;
        if (hintEl.hidden) hintEl.hidden = false;
        if (hintEl.style.display) hintEl.style.display = '';
    }
    function syncFloatLayer() {
        if (!floatLayer) buildDOM();
        if (!floatLayer) return;
        var activeId = activePhonePrivateChatId();
        var pets = CORE.allPets().filter(function (p) {
            return p && p.float && p.float.enabled && p.status !== 'graduated' && activeId && String(p.chatId) === activeId;
        });
        var ids = {};
        var vw = window.innerWidth, vh = window.innerHeight;
        pets.forEach(function (p, idx) {
            ids[p.id] = 1;
            var node = floatNodes[p.id];
            if (!node) {
                node = document.createElement('div');
                node.className = 'pn-float-pet';
                node.setAttribute('data-chat-id', p.chatId);
                node.innerHTML = '<img alt="小崽"><span class="pn-float-badge">!</span>';
                floatLayer.appendChild(node);
                floatNodes[p.id] = node;
                bindFloatDrag(node, p.chatId);
            }
            var meta = CORE.stageInfo(p, Date.now());
            var img = node.querySelector('img');
            if (img.getAttribute('src') !== meta.stage.art) img.setAttribute('src', meta.stage.art);
            var alert = (p.pending && p.pending.cry && !p.pending.cry.responded) || (p.pending && p.pending.ask) || (p.pending && p.pending.choice) || (p.farewell && !p.farewell.done) || p.status === 'runaway' || (p.sick && p.sick.active);
            node.classList.toggle('has-alert', !!alert);
            var fw = meta.idx === 0 ? 86 : meta.idx === 1 ? 94 : meta.idx === 2 ? 102 : 110;
            var fh = meta.idx === 0 ? 58 : meta.idx === 1 ? 64 : meta.idx === 2 ? 70 : 76;
            node.style.width = fw + 'px';
            node.style.height = fh + 'px';
            // 位置
            var x = p.float.x, y = p.float.y;
            if (x == null || y == null) {
                x = vw - fw - 14 - (idx % 3) * 8;
                y = vh - fh - 116 - Math.floor(idx / 3) * 84;
            }
            x = Math.max(4, Math.min(vw - fw - 4, x));
            y = Math.max(4, Math.min(vh - fh - 4, y));
            node.style.left = x + 'px';
            node.style.top = y + 'px';
        });
        Object.keys(floatNodes).forEach(function (id) {
            if (!ids[id]) {
                var n = floatNodes[id];
                if (n && n.parentNode) n.parentNode.removeChild(n);
                delete floatNodes[id];
            }
        });
        var show = phoneModeNow() && pets.length > 0;
        floatLayer.classList.toggle('pn-show', show);
        syncChatHint();
        // 标记当前页面的崽不在页面打开时也隐藏由 CSS 控制
    }
    function bindFloatDrag(node, chatId) {
        var dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0, w = 0, h = 0;
        function onMove(e) {
            if (!dragging) return;
            var dx = e.clientX - sx, dy = e.clientY - sy;
            if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
            var nx = Math.max(4, Math.min(window.innerWidth - w - 4, ox + dx));
            var ny = Math.max(4, Math.min(window.innerHeight - h - 4, oy + dy));
            node.style.left = nx + 'px';
            node.style.top = ny + 'px';
        }
        function end(e) {
            if (!dragging) return;
            dragging = false;
            node.classList.remove('dragging');
            window.removeEventListener('pointermove', onMove, true);
            window.removeEventListener('pointerup', end, true);
            window.removeEventListener('pointercancel', onCancel, true);
            try { node.releasePointerCapture(e.pointerId); } catch (err) { }
            var p = CORE.getPet(chatId);
            if (!p) return;
            if (moved) {
                var r = node.getBoundingClientRect();
                CORE.setFloatPos(p, r.left, r.top);
                syncFloatLayer();
            } else {
                open(chatId, 'private');
            }
        }
        function onCancel() {
            if (!dragging) return;
            dragging = false;
            node.classList.remove('dragging');
            window.removeEventListener('pointermove', onMove, true);
            window.removeEventListener('pointerup', end, true);
            window.removeEventListener('pointercancel', onCancel, true);
            var p = CORE.getPet(chatId);
            if (p && moved) {
                var r = node.getBoundingClientRect();
                CORE.setFloatPos(p, r.left, r.top);
            }
        }
        node.addEventListener('pointerdown', function (e) {
            if (e.button != null && e.button !== 0) return;
            dragging = true; moved = false;
            sx = e.clientX; sy = e.clientY;
            var r = node.getBoundingClientRect();
            ox = r.left; oy = r.top; w = r.width; h = r.height;
            node.classList.add('dragging');
            try { node.setPointerCapture(e.pointerId); } catch (err) { }
            window.addEventListener('pointermove', onMove, true);
            window.addEventListener('pointerup', end, true);
            window.addEventListener('pointercancel', onCancel, true);
            e.preventDefault();
        });
    }
    function petChatDayKey(ts) {
        var d = new Date(ts || Date.now());
        return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
    var PET_CHAT_AVATAR = {
        infant: CRAB_A + 'love.svg',
        toddler: CRAB_A + 'laugh.svg',
        child: CRAB_A + 'wave.svg',
        teen: CRAB_A + 'proud.svg',
        adult: CRAB_A + 'tea.svg'
    };
    function petChatArt(pet, now) {
        try {
            var meta = CORE.stageInfo(pet, now || Date.now());
            var key = meta && meta.stage && meta.stage.key;
            return PET_CHAT_AVATAR[key] || (meta && meta.stage && meta.stage.art) || '';
        } catch (e) { return ''; }
    }
    function petChatIsViewingPhone(chatId) {
        try {
            return activePhonePrivateChatId() === String(chatId);
        } catch (e) { return false; }
    }
    function appendPetChatMessage(pet, text, reason, now, opts) {
        if (!pet || !text) return false;
        opts = opts || {};
        now = now || Date.now();
        var char = findChar(pet.chatId);
        if (!char || !Array.isArray(char.history)) return false;
        var cs = pet.chatSpeak = pet.chatSpeak || { enabled: false, lastAt: 0, dayKey: '', count: 0, markTs: 0, dailyLimit: 3, lastMentionId: '' };
        if (cs.dayKey !== petChatDayKey(now)) { cs.dayKey = petChatDayKey(now); cs.count = 0; }
        var msg = {
            id: 'pnchat_' + pet.id + '_' + now + '_' + Math.floor(Math.random() * 1e6).toString(36),
            role: 'assistant',
            content: String(text),
            timestamp: now,
            isNurseryPet: true,
            isContextDisabled: true,
            senderType: 'nursery_pet',
            petId: pet.id,
            petName: pet.name || '小团子',
            petArt: petChatArt(pet, now),
            nurseryReason: reason || 'chat',
            nurseryMentionBy: opts.mentionBy || ''
        };
        char.history.push(msg);
        cs.markTs = now;
        cs.lastAt = now;
        if (opts.count !== false) cs.count = (cs.count || 0) + 1;
        if (opts.mentionId) cs.lastMentionId = opts.mentionId;
        save();
        var viewingC = false;
        try { viewingC = !!(window.CMode && typeof window.CMode.isViewingChat === 'function' && window.CMode.isViewingChat(char.id) === true); } catch (e) { }
        var viewingA = false;
        try { viewingA = !!(window.AMode && typeof window.AMode.isViewingChat === 'function' && window.AMode.isViewingChat(char.id) === true); } catch (e) { }
        var viewingPhone = petChatIsViewingPhone(char.id);
        if (viewingC) {
            try { window.CMode.refreshChat(); } catch (e) { }
        } else if (viewingA) {
            try { window.AMode.refreshChat(); } catch (e) { }
        } else if (viewingPhone) {
            var area = document.getElementById('message-area');
            if (area && typeof createMessageBubbleElement === 'function') {
                try {
                    var node = createMessageBubbleElement(msg, false);
                    if (node) {
                        area.appendChild(node);
                        area.scrollTop = area.scrollHeight;
                        if (window.MieGlassLazy) { window.MieGlassLazy.scan(area); window.MieGlassLazy.refresh(); }
                    }
                } catch (e) { }
            }
        } else {
            char.unreadCount = (char.unreadCount || 0) + 1;
            save();
            try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
            try { if (window.MieBadgeSync) window.MieBadgeSync.update(); } catch (e) { }
        }
        return true;
    }
    // 打开“在聊天里说话”的瞬间先打一声招呼：立即用本地语料说一句，之后按规则低频插话
    function enablePetChatSpeak(pet) {
        if (!pet) return;
        CORE.ensureShape(pet);
        var now = Date.now();
        var char = findChar(pet.chatId);
        if (!char || !Array.isArray(char.history)) return;
        var cs = pet.chatSpeak;
        var lastTs = 0;
        for (var i = char.history.length - 1; i >= 0; i--) {
            var m = char.history[i];
            if (m && !m.isNurseryPet && (m.role === 'user' || m.role === 'assistant') && (Number(m.timestamp) || 0) > 0) {
                lastTs = Number(m.timestamp) || 0;
                break;
            }
        }
        cs.markTs = lastTs;
        var todayKey = petChatDayKey(now);
        if (cs.dayKey !== todayKey) { cs.dayKey = todayKey; cs.count = 0; }
        cs.lastAt = 0;
        cs.lastMentionId = '';
        save();
        if (pet.status !== 'active') return;
        var limit = petChatLimit(cs);
        if (limit <= 0 || (cs.count || 0) >= limit) return;
        try { CORE.learnOverheard(pet, char, now); } catch (e) { }
        var text = CORE.speak(pet, { ts: now });
        if (text) appendPetChatMessage(pet, text, 'greet', now);
    }
    function petChatLimit(cs) {
        var v = parseInt(cs && cs.dailyLimit != null ? cs.dailyLimit : 3, 10);
        if (!isFinite(v)) v = 3;
        return Math.max(0, Math.min(50, v));
    }
    function petMentionText(m) {
        if (!m || typeof m === 'string' || m.isNurseryPet) return '';
        if (m.isNurseryPet || (m.role !== 'user' && m.role !== 'assistant')) return '';
        if (typeof m.content === 'string') return m.content;
        if (Array.isArray(m.content)) return m.content.map(function (p) { return (p && (p.text || p.content)) || ''; }).join(' ');
        if (Array.isArray(m.parts)) return m.parts.map(function (p) { return (p && (p.text || '')) || ''; }).join(' ');
        return '';
    }
    function isPetMentionMsg(m, pet) {
        var txt = petMentionText(m);
        if (!txt) return false;
        var name = String((pet && pet.name) || '小团子').trim();
        if (!name) return false;
        if (txt.indexOf('@' + name) >= 0) return true;
        var squashed = name.replace(/\s+/g, '');
        if (squashed && squashed !== name && txt.indexOf('@' + squashed) >= 0) return true;
        if (txt.indexOf('@小螃蟹') >= 0) return true;
        return false;
    }
    // 聊天里说话：只在你们正聊天时低频插一句；两次至少隔 15 分钟，每天上限可在设置里填；被 @ 时立即回一句且不占每日上限
    function tickPetChatSpeak(now) {
        if (!CORE) return;
        now = now || Date.now();
        var pets = CORE.allPets();
        for (var pi = 0; pi < pets.length; pi++) {
            var pet = pets[pi];
            if (!pet || pet.status !== 'active' || !pet.chatSpeak || !pet.chatSpeak.enabled) continue;
            var char = findChar(pet.chatId);
            if (!char || !Array.isArray(char.history) || !char.history.length) continue;
            try { CORE.learnOverheard(pet, char, now); } catch (e) { }
            var cs = pet.chatSpeak;
            if (cs.dayKey !== petChatDayKey(now)) { cs.dayKey = petChatDayKey(now); cs.count = 0; }
            var hist = char.history;
            var mark = Number(cs.markTs) || 0;
            var fresh = [];
            var lastEligibleTs = 0;
            for (var j = Math.max(0, hist.length - 40); j < hist.length; j++) {
                var m = hist[j];
                if (!m || m.isNurseryPet) continue;
                if (m.role !== 'user' && m.role !== 'assistant') continue;
                if (m.isThinking || m.isWithdrawn || m.isStatusUpdate || m.isContextDisabled) continue;
                var ts = Number(m.timestamp) || 0;
                if (ts > lastEligibleTs) lastEligibleTs = ts;
                if (ts > mark) fresh.push(m);
            }
            // 被 @：用户或角色都可以 @ 它，立即回一句（跳过冷却、不占每日上限）
            var mentionMsg = null;
            for (var mi = fresh.length - 1; mi >= 0; mi--) {
                var fm = fresh[mi];
                if (!fm || fm.isNurseryPet) continue;
                if (fm.role !== 'user' && fm.role !== 'assistant') continue;
                if (fm.id && fm.id === cs.lastMentionId) continue;
                if (isPetMentionMsg(fm, pet)) { mentionMsg = fm; break; }
            }
            if (mentionMsg) {
                var mtext = CORE.speak(pet, { ts: now }) || '我在这儿呀。';
                if (!mtext) continue;
                var okM = appendPetChatMessage(pet, mtext, 'mention', now, {
                    count: false,
                    mentionId: mentionMsg.id || ('m_' + now),
                    mentionBy: mentionMsg.role === 'assistant' ? 'role' : 'user'
                });
                if (!okM) { cs.markTs = lastEligibleTs; save(); }
                continue;
            }
            var newestFresh = fresh.length ? (Number(fresh[fresh.length - 1].timestamp) || 0) : 0;
            if (fresh.length && now - newestFresh > 10 * 60 * 1000) {
                cs.markTs = lastEligibleTs;
                save();
                continue;
            }
            if (fresh.length < 2) continue;
            var limit = petChatLimit(cs);
            if (limit <= 0) continue;
            if ((cs.count || 0) >= limit) { cs.markTs = lastEligibleTs; save(); continue; }
            if (now - (Number(cs.lastAt) || 0) < 15 * 60 * 1000) continue;
            var text = CORE.speak(pet, { ts: now });
            if (!text) continue;
            if (!appendPetChatMessage(pet, text, 'chat', now)) { cs.markTs = lastEligibleTs; save(); }
        }
    }
    function hideMentionBox() {
        if (mentionBox) mentionBox.classList.remove('on');
        mentionState = null;
    }
    function positionMentionBox() {
        if (!mentionBox || !mentionBox.classList.contains('on') || !mentionState || !mentionState.input) return;
        var r = mentionState.input.getBoundingClientRect();
        var maxW = Math.max(120, window.innerWidth - 16);
        var w = Math.min(Math.max(132, Math.min(r.width, 320)), maxW);
        mentionBox.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
        mentionBox.style.bottom = Math.max(8, window.innerHeight - r.top + 8) + 'px';
        mentionBox.style.maxWidth = w + 'px';
    }
    function getMentionInput(target) {
        if (!target || !target.closest) return null;
        if (target.id === 'message-input') return target;
        if (target.id === 'c-inp') return target;
        var cInp = target.closest('#c-inp');
        return cInp || null;
    }
    function getMentionPetForInput(el) {
        if (!el || !CORE) return null;
        try {
            if (el.id === 'message-input') {
                var activeId = activePhonePrivateChatId();
                if (!activeId) return null;
                var pet = CORE.getPet(activeId);
                if (!pet || pet.status !== 'active' || !pet.chatSpeak || !pet.chatSpeak.enabled) return null;
                return pet;
            }
            if (el.id === 'c-inp') {
                if (!window.CMode || typeof window.CMode.isEnabled !== 'function' || !window.CMode.isEnabled()) return null;
                if (window.currentChatType !== 'private') return null;
                var cid = window.CMode.currentChatId;
                if (!cid || typeof window.CMode.isViewingChat !== 'function' || window.CMode.isViewingChat(cid) !== true) return null;
                var pet2 = CORE.getPet(cid);
                if (!pet2 || pet2.status !== 'active' || !pet2.chatSpeak || !pet2.chatSpeak.enabled) return null;
                return pet2;
            }
        } catch (e) { }
        return null;
    }
    function getInputTextBeforeCaret(el) {
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
            var pos = el.selectionStart;
            if (pos == null) pos = String(el.value || '').length;
            return { text: String(el.value || '').slice(0, pos), mode: 'value' };
        }
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return { text: '', mode: 'ce' };
        var r = sel.getRangeAt(0);
        if (!el.contains(r.startContainer)) return { text: '', mode: 'ce' };
        var pre = document.createRange();
        pre.selectNodeContents(el);
        try { pre.setEnd(r.startContainer, r.startOffset); } catch (e) { return { text: '', mode: 'ce' }; }
        return { text: pre.toString(), mode: 'ce' };
    }
    function updateMentionForTarget(target) {
        if (!mentionBox) return;
        var el = getMentionInput(target);
        if (!el) { hideMentionBox(); return; }
        var pet = getMentionPetForInput(el);
        if (!pet) { hideMentionBox(); return; }
        var pre = getInputTextBeforeCaret(el);
        var text = String(pre.text || '');
        var at = text.lastIndexOf('@');
        if (at < 0) { hideMentionBox(); return; }
        var q = text.slice(at + 1);
        if (/[\s@]/.test(q)) { hideMentionBox(); return; }
        var name = String(pet.name || '小团子').trim() || '小团子';
        var ql = q.toLowerCase(), nl = name.toLowerCase();
        var qLen = q.length;
        var match = false;
        if (qLen === 0) match = true;
        else if (ql.length < nl.length && nl.indexOf(ql) === 0) match = true;
        else if (qLen < 3 && '小螃蟹'.indexOf(q) === 0) match = true;
        else if (ql.length >= 2 && ql.length < nl.length && nl.indexOf(ql) >= 0) match = true;
        if (!match) { hideMentionBox(); return; }
        mentionState = { input: el, pet: pet, name: name, tokenLen: text.length - at, mode: pre.mode };
        var img = mentionBox.querySelector('.pn-mention-av');
        var nm = mentionBox.querySelector('.pn-mention-name');
        if (img) { img.src = petChatArt(pet, Date.now()); img.alt = name; }
        if (nm) nm.textContent = '@' + name;
        var night = false;
        try {
            if (window.CMode && window.CMode.cTheme === 'night') night = true;
            if (el.id === 'message-input' && document.body.classList.contains('dark-mode')) night = true;
        } catch (e) { }
        mentionBox.classList.toggle('night', night);
        mentionBox.classList.add('on');
        positionMentionBox();
    }
    function deleteCharsBeforeCaret(el, count) {
        if (count <= 0) return;
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        var r = sel.getRangeAt(0);
        if (!el.contains(r.startContainer)) return;
        var pre = document.createRange();
        pre.selectNodeContents(el);
        try { pre.setEnd(r.startContainer, r.startOffset); } catch (e) { return; }
        var caretPos = pre.toString().length;
        var startPos = Math.max(0, caretPos - count);
        var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
        var pos = 0, sn = null, so = 0, en = null, eo = 0, node;
        while ((node = walker.nextNode())) {
            var len = node.nodeValue.length;
            if (sn === null && startPos <= pos + len) { sn = node; so = startPos - pos; }
            if (caretPos <= pos + len) { en = node; eo = caretPos - pos; break; }
            pos += len;
        }
        if (!sn || !en) return;
        var del = document.createRange();
        try {
            del.setStart(sn, so);
            del.setEnd(en, eo);
            del.deleteContents();
            del.collapse(true);
            sel.removeAllRanges();
            sel.addRange(del);
        } catch (e) { }
    }
    function insertTextAtCaret(el, text) {
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        var r = sel.getRangeAt(0);
        if (r.startContainer && r.startContainer.nodeType === 3 && el.contains(r.startContainer) && r.endContainer === r.startContainer && r.endOffset === r.startOffset) {
            var tn = document.createTextNode(text);
            r.insertNode(tn);
            r.setStartAfter(tn);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
            return;
        }
        if (!el.contains(r.startContainer)) return;
        r.deleteContents();
        var tn2 = document.createTextNode(text);
        r.insertNode(tn2);
        r.setStartAfter(tn2);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
    }
    function applyMentionPick() {
        if (!mentionState || !mentionState.input) { hideMentionBox(); return; }
        var st = mentionState, el = st.input;
        var insert = '@' + st.name + ' ';
        try {
            if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                el.focus();
                var val = String(el.value || '');
                var end = el.selectionStart == null ? val.length : el.selectionStart;
                var cnt = Math.min(st.tokenLen, end);
                var start = end - cnt;
                if (typeof el.setRangeText === 'function') el.setRangeText(insert, start, end, 'end');
                else el.value = val.slice(0, start) + insert + val.slice(end);
                try { el.selectionStart = el.selectionEnd = start + insert.length; } catch (e) { }
                try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { }
            } else {
                el.focus();
                deleteCharsBeforeCaret(el, st.tokenLen);
                insertTextAtCaret(el, insert);
                try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { }
            }
        } catch (e) { }
        hideMentionBox();
    }
    function initMentionSuggest() {
        if (mentionInited) return;
        mentionInited = true;
        mentionBox = $('pn-mention-suggest');
        if (!mentionBox) return;
        var item = mentionBox.querySelector('.pn-mention-item');
        if (item) {
            item.addEventListener('mousedown', function (e) { e.preventDefault(); });
            item.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); applyMentionPick(); });
        }
        document.addEventListener('input', function (e) {
            if (getMentionInput(e.target)) updateMentionForTarget(e.target);
        }, true);
        document.addEventListener('keyup', function (e) {
            if (e.key === 'Escape') { hideMentionBox(); return; }
            if (getMentionInput(e.target)) updateMentionForTarget(e.target);
        }, true);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') hideMentionBox();
        }, true);
        document.addEventListener('click', function (e) {
            if (getMentionInput(e.target)) updateMentionForTarget(e.target);
            else if (mentionBox && !mentionBox.contains(e.target)) hideMentionBox();
        }, true);
        document.addEventListener('focusin', function (e) {
            if (getMentionInput(e.target)) setTimeout(function () { updateMentionForTarget(e.target); }, 0);
            else hideMentionBox();
        }, true);
        document.addEventListener('selectionchange', function () {
            if (mentionState && mentionState.input) updateMentionForTarget(mentionState.input);
        });
        window.addEventListener('scroll', function () {
            if (mentionState) positionMentionBox();
        }, true);
    }
    function tickFloats() {
        if (!CORE) return;
        var any = false;
        CORE.allPets().forEach(function (p) {
            if (!p || !p.float || !p.float.enabled || p.status === 'graduated') return;
            any = true;
            if (pageEl && pageEl.classList.contains('open') && currentPet && p.id === currentPet.id) return;
            try {
                CORE.tick(p, { now: Date.now() });
                CORE.learnOverheard(p, findChar(p.chatId), Date.now());
            } catch (e) { }
        });
        if (any) syncFloatLayer();
    }

    // ---------- 生命周期 ----------
    function ensureInit() {
        buildDOM();
        syncFloatLayer();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureInit);
    } else {
        ensureInit();
    }
    // 监听 body class（A / C 模式切换）与模式变化
    try {
        new MutationObserver(function () { syncFloatLayer(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    } catch (e) { }
    // 切屏（进入/离开某个角色聊天）时立刻刷新悬浮小崽，保证只显示当前角色的崽
    document.addEventListener('mie:screen-changed', function () { syncFloatLayer(); });
    // 全局心跳：让开启悬浮窗的崽在后台也活着（夜哭/来信/偷学）
    if (globalTimer) clearInterval(globalTimer);
    globalTimer = setInterval(function () {
        if (document.hidden) return;
        tickFloats();
        if (pageEl && pageEl.classList.contains('open') && currentPet) tickActive();
    }, 20000);
    // 聊天里说话：开着开关的崽每 1.5 秒看一眼对应私聊有没有新对话/被 @（本地判定，不调用 API）
    if (chatTimer) clearInterval(chatTimer);
    chatTimer = setInterval(function () {
        if (document.hidden) return;
        tickPetChatSpeak(Date.now());
        syncChatHint();
    }, 1500);
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) {
            tickFloats();
            tickPetChatSpeak(Date.now());
            syncChatHint();
            if (pageEl && pageEl.classList.contains('open') && currentPet) tickActive();
        }
    });

    window.CrabNursery = {
        open: open,
        close: closePage,
        openForChat: function (chatId) { open(chatId, 'private'); },
        hasPet: function (chatId) { return !!CORE.getPet(chatId); },
        syncFloat: syncFloatLayer,
        syncChatHint: syncChatHint,
        _debug: {
            currentPet: function () { return currentPet; },
            confirm: confirmCreate,
            isOpen: function () { return !!(pageEl && pageEl.classList.contains('open')); },
            openSettings: openSettings,
            tickPetChat: function (now) { tickPetChatSpeak(now || Date.now()); },
            updateMention: updateMentionForTarget,
            applyMentionPick: applyMentionPick
        }
    };
    try { window.dispatchEvent(new CustomEvent('mie:nursery-ready')); } catch (e) { }
})();