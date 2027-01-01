/* 群语音通话（js/modules/group_voice_call.js）
   群聊场景下的语音通话外壳：先走「逐个接通」呼叫页，接通后进正式通话——
   成员头像横排、计时、说话气泡、麦克风（默认开启，点击切静音）、文字输入、退出、悬浮窗。
   右上角设置面板：自动语音、显示输入框。
   AI 说话引擎在 group_voice_ai.js，通过 window.GroupVoiceCallBridge 钩子接入。
   场景 HTML/CSS 由本模块自注入，不依赖 index.html 里的静态节点。 */
(function () {
    'use strict';

    var SCENE_ID = 'gvc-scene';
    var STYLE_ID = 'gvc-style';
    var FLOAT_ID = 'gvc-float';
    var RECORD_MODAL_ID = 'gvc-record-modal';
    var state = {
        active: false,
        groupId: null,
        seconds: 0,
        timer: null,
        muted: false,         // false = 麦克风开启（我的语音开）
        autoVoice: false,     // 运行时自动语音开关（进通话时读群设置 groupAutoVoice）
        observer: false,      // 旁观模式：角色自己接着聊，我闭麦只听
        observerPrevMuted: true,
        speakingId: null,
        minimized: false,
        connecting: false,    // 正在呼叫（逐个接通）阶段
        ringTimers: [],
        showInput: false,     // 沉浸式通话默认收起输入框，点底部「打字」展开
        memberStates: {},     // memberId -> 'idle' | 'speaking' | 'listening'
        memberSay: {},        // memberId -> 最近一句台词（显示在头像上方的说话框）
        callMessages: [],     // 本次通话内的发言（按时间顺序：[{name,text,mine}]）
        invitedIds: null,     // 本次邀请的群成员 id；null=全员
        pickerOpen: false,
        pickerSelected: {}
    };

    var ICO_HISTORY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>';
    var ICO_GEAR = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
    var ICO_X = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    var ICO_CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.3 4.3L19 7.5"/></svg>';

    /* 群语音背景预设：与一对一语音通话共用 localStorage 选择，默认白底波点；暗夜回退成白底以保持可爱粉白风 */
    var VOICE_BG_PRESETS = {
        white: { css: '#ffffff', dots: 'rgba(0,0,0,.045)' },
        pink: { css: '#fdeef4', dots: 'rgba(214,140,170,.12)' },
        mint: { css: '#eaf7f0', dots: 'rgba(90,180,140,.12)' },
        blue: { css: '#edf3fb', dots: 'rgba(110,150,200,.12)' },
        lavender: { css: '#f3eefb', dots: 'rgba(150,120,200,.12)' },
        cream: { css: '#fdf6e8', dots: 'rgba(200,160,90,.12)' },
        plain: { css: '#ffffff', dots: 'transparent' }
    };

    function applyVoiceBg() {
        var scene = document.getElementById(SCENE_ID);
        if (!scene) return;
        var id = 'white';
        try { id = localStorage.getItem('mie_voice_call_bg') || 'white'; } catch (e) { /* 忽略 */ }
        var bg = VOICE_BG_PRESETS[id] || VOICE_BG_PRESETS.white;
        scene.style.backgroundColor = bg.css;
        scene.style.backgroundImage = bg.dots === 'transparent' ? 'none' : 'radial-gradient(' + bg.dots + ' 1.3px, transparent 1.3px)';
    }

    function currentGroup() {
        if (typeof db === 'undefined' || !db || typeof currentChatId === 'undefined') return null;
        if (typeof currentChatType !== 'undefined' && currentChatType !== 'group') return null;
        return (db.groups || []).find(function (g) { return g.id === currentChatId; }) || null;
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function fmtTime(sec) {
        var m = Math.floor(sec / 60), s = sec % 60;
        return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }

    function fmtCallDuration(sec) {
        sec = Math.max(0, Math.floor(Number(sec) || 0));
        var m = Math.floor(sec / 60), s = sec % 60;
        if (!m) return s + '秒';
        return m + '分' + s + '秒';
    }

    function fmtRecordDate(ts) {
        var d = new Date(Number(ts) || Date.now());
        function p(n) { return (n < 10 ? '0' : '') + n; }
        return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }

    function avatarHtml(cls, avatar, name) {
        if (avatar) return '<img class="' + cls + '" src="' + esc(avatar) + '" alt="">';
        var ch = String(name || '?').trim().charAt(0) || '?';
        return '<span class="' + cls + ' gvc-ava-fallback">' + esc(ch) + '</span>';
    }

    function css() {
        return [
            '#' + SCENE_ID + '{position:fixed;inset:0;z-index:20020;display:none;flex-direction:column;overflow:hidden;color:#4c3f46;font-family:inherit;background-color:#ffffff;background-image:radial-gradient(rgba(0,0,0,.045) 1.3px,transparent 1.3px);background-size:22px 22px;transition:background .35s ease;}',
            '#' + SCENE_ID + '.gvc-on{display:flex;}',
            '#' + SCENE_ID + ' *{box-sizing:border-box;}',
            /* 可爱手绘粉白风：顶部胶囊按钮 + 计时胶囊（与一对一语音通话一致） */
            '#' + SCENE_ID + ' .gvc-top{position:relative;z-index:2;flex:none;display:flex;justify-content:space-between;align-items:center;padding:52px 16px 0;}',
            '#' + SCENE_ID + ' .gvc-mini,#gvc-scene .gvc-history,#gvc-scene .gvc-settings{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;background:rgba(120,100,110,.14);color:#7c6b74;font-family:inherit;font-size:calc(13px * var(--app-font-scale, 1));font-weight:600;line-height:1;padding:8px 14px;border-radius:999px;cursor:pointer;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);transition:transform .15s ease,background .15s ease;-webkit-tap-highlight-color:transparent;}',
            '#' + SCENE_ID + ' .gvc-history,#gvc-scene .gvc-settings{padding:8px 11px;}',
            '#' + SCENE_ID + ' .gvc-mini svg,#gvc-scene .gvc-history svg,#gvc-scene .gvc-settings svg{display:block;flex:none;}',
            '#' + SCENE_ID + ' .gvc-mini:active,#gvc-scene .gvc-history:active,#gvc-scene .gvc-settings:active{transform:scale(.94);}',
            '#' + SCENE_ID + ' .gvc-top-left,#gvc-scene .gvc-top-right{display:flex;align-items:center;flex:none;}',
            '#' + SCENE_ID + ' .gvc-top-right{gap:8px;}',
            '#' + SCENE_ID + ' .gvc-timer-pill{position:relative;z-index:2;flex:none;margin:18px auto 0;width:fit-content;display:flex;align-items:center;gap:7px;background:rgba(120,100,110,.13);color:#8a7982;font-size:calc(14px * var(--app-font-scale, 1));font-weight:700;letter-spacing:.04em;padding:7px 18px;border-radius:999px;}',
            '#' + SCENE_ID + ' .gvc-timer-pill::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#f0a8c0;flex:none;animation:gvc-dot-pulse 1.4s ease-in-out infinite;}',
            '@keyframes gvc-dot-pulse{0%,100%{opacity:.55;transform:scale(.85)}50%{opacity:1;transform:scale(1.1)}}',
            '#' + SCENE_ID + ' .gvc-timer{font:inherit;color:#8a7982;line-height:1.2;font-variant-numeric:tabular-nums;letter-spacing:.04em;}',
            '#' + SCENE_ID + ' .gvc-timer-sub{font:inherit;font-size:calc(12px * var(--app-font-scale, 1));font-weight:600;color:#a893a0;letter-spacing:.02em;line-height:1.2;padding-left:8px;border-left:1.5px solid rgba(138,121,130,.25);}',
            /* 右上角设置面板：白粉手绘小浮层 */
            '#' + SCENE_ID + ' .gvc-setpanel{position:absolute;top:calc(env(safe-area-inset-top) + 146px);right:16px;z-index:8;width:214px;background:#ffffff;border:1.5px solid #f0c9d8;border-radius:20px;box-shadow:0 12px 32px rgba(214,150,175,.24);padding:6px;display:none;}',
            '#' + SCENE_ID + ' .gvc-setpanel.gvc-set-on{display:block;}',
            '#' + SCENE_ID + ' .gvc-set-row{display:flex;align-items:center;justify-content:space-between;padding:12px 12px;font-size:calc(13.5px * var(--app-font-scale, 1));color:#5c4f56;font-weight:500;cursor:pointer;border-radius:13px;transition:background .15s;}',
            '#' + SCENE_ID + ' .gvc-set-row:active{background:#fdf1f6;}',
            '#' + SCENE_ID + ' .gvc-set-row+.gvc-set-row{margin-top:2px;}',
            '#' + SCENE_ID + ' .gvc-set-switch{width:40px;height:24px;border-radius:12px;background:#eedde4;border:1px solid #e4cbd6;position:relative;transition:background .2s,border-color .2s;flex:none;}',
            '#' + SCENE_ID + ' .gvc-set-switch::after{content:"";position:absolute;top:1px;left:1px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(160,120,140,.24);transition:transform .2s;}',
            '#' + SCENE_ID + ' .gvc-set-switch.on{background:#e886ab;border-color:#e886ab;}',
            '#' + SCENE_ID + ' .gvc-set-switch.on::after{transform:translateX(16px);}',
            /* 通话中的历史消息弹窗：白粉虚线花边小弹窗 */
            '#' + SCENE_ID + ' .gvc-his-mask{position:absolute;inset:0;z-index:9;display:none;align-items:center;justify-content:center;padding:24px;background:rgba(76,63,70,.24);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);}',
            '#' + SCENE_ID + ' .gvc-his-mask.gvc-his-on{display:flex;}',
            '#' + SCENE_ID + ' .gvc-his-sheet{width:100%;max-width:322px;max-height:56vh;display:flex;flex-direction:column;background:rgba(255,255,255,.97);border:2px dashed #eec3d3;border-radius:26px;box-shadow:0 0 0 6px rgba(255,255,255,.72),0 0 0 7.5px rgba(238,165,190,.38),0 0 0 9px rgba(255,255,255,.5),0 18px 40px rgba(214,150,175,.26);overflow:hidden;}',
            '#' + SCENE_ID + ' .gvc-his-head{flex:none;display:flex;align-items:center;justify-content:space-between;padding:14px 12px 8px 18px;}',
            '#' + SCENE_ID + ' .gvc-his-title{font-size:calc(15px * var(--app-font-scale, 1));font-weight:800;color:#4c3f46;letter-spacing:.3px;}',
            '#' + SCENE_ID + ' .gvc-his-close{width:30px;height:30px;border:none;border-radius:50%;background:rgba(120,100,110,.12);color:#7c6b74;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}',
            '#' + SCENE_ID + ' .gvc-his-close:active{background:rgba(120,100,110,.2);}',
            '#' + SCENE_ID + ' .gvc-his-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:2px 18px 16px;scrollbar-width:none;touch-action:pan-y;}',
            '#' + SCENE_ID + ' .gvc-his-list::-webkit-scrollbar{display:none;}',
            '#' + SCENE_ID + ' .gvc-his-row{display:flex;align-items:flex-start;gap:12px;padding:9px 0;border-bottom:1px dashed #f2dbe4;font-size:calc(13.5px * var(--app-font-scale, 1));line-height:1.55;}',
            '#' + SCENE_ID + ' .gvc-his-row:last-child{border-bottom:none;}',
            '#' + SCENE_ID + ' .gvc-his-who{flex:0 0 56px;width:56px;color:#b07b96;font-size:calc(12.5px * var(--app-font-scale, 1));font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
            '#' + SCENE_ID + ' .gvc-his-txt{flex:1;min-width:0;color:#4c3f46;word-break:break-word;white-space:pre-wrap;}',
            '#' + SCENE_ID + ' .gvc-his-row.gvc-his-me .gvc-his-who{color:#d984a5;}',
            '#' + SCENE_ID + ' .gvc-his-empty{padding:26px 0 22px;text-align:center;font-size:calc(12.5px * var(--app-font-scale, 1));color:#b09aa5;}',
            /* 发起通话前：邀请好友选择（白粉底部浮层） */
            '#' + SCENE_ID + '.gvc-picking .gvc-top,#gvc-scene.gvc-picking .gvc-timer-pill{opacity:0;pointer-events:none;}',
            '#' + SCENE_ID + ' .gvc-inv-mask{position:absolute;inset:0;z-index:10;display:none;align-items:flex-end;justify-content:center;background:rgba(76,63,70,.24);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);}',
            '#' + SCENE_ID + ' .gvc-inv-mask.gvc-inv-on{display:flex;}',
            '#' + SCENE_ID + ' .gvc-inv-sheet{width:100%;max-width:520px;max-height:82vh;display:flex;flex-direction:column;background:rgba(255,255,255,.97);border-radius:30px 30px 0 0;border:1.5px solid #f0c9d8;border-bottom:none;box-shadow:0 -12px 36px rgba(214,150,175,.24);overflow:hidden;}',
            '#' + SCENE_ID + ' .gvc-inv-head{flex:none;padding:20px 20px 8px;display:flex;align-items:center;justify-content:space-between;}',
            '#' + SCENE_ID + ' .gvc-inv-title{font-size:calc(17px * var(--app-font-scale, 1));font-weight:800;color:#4c3f46;letter-spacing:.3px;}',
            '#' + SCENE_ID + ' .gvc-inv-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:6px 16px 4px;scrollbar-width:none;}',
            '#' + SCENE_ID + ' .gvc-inv-list::-webkit-scrollbar{display:none;}',
            '#' + SCENE_ID + ' .gvc-inv-row{display:flex;align-items:center;gap:12px;padding:10px 8px;border-radius:16px;cursor:pointer;user-select:none;-webkit-user-select:none;border:1px solid transparent;transition:background .15s,border-color .15s;}',
            '#' + SCENE_ID + ' .gvc-inv-row:active{background:#fdf1f6;}',
            '#' + SCENE_ID + ' .gvc-inv-ava{width:42px;height:42px;border-radius:50%;object-fit:cover;flex:none;background:#f6dbe6;border:2px solid #fff;box-shadow:0 0 0 1px #f0d3df,0 4px 10px rgba(214,150,175,.22);}',
            '#' + SCENE_ID + ' .gvc-inv-ava.gvc-ava-fallback{font-size:calc(17px * var(--app-font-scale, 1));font-weight:700;color:#b98da2;}',
            '#' + SCENE_ID + ' .gvc-inv-name{flex:1;min-width:0;font-size:calc(14px * var(--app-font-scale, 1));color:#4c3f46;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
            '#' + SCENE_ID + ' .gvc-inv-check{width:22px;height:22px;border-radius:50%;border:1.5px solid #e8c3d3;background:#fff;display:flex;align-items:center;justify-content:center;color:#fff;flex:none;transition:background .15s,border-color .15s;}',
            '#' + SCENE_ID + ' .gvc-inv-check svg{opacity:0;transform:scale(.7);transition:opacity .15s,transform .15s;}',
            '#' + SCENE_ID + ' .gvc-inv-row.gvc-inv-picked .gvc-inv-check{background:linear-gradient(145deg,#f2a9c4,#e886ab);border-color:transparent;box-shadow:0 3px 8px rgba(232,134,171,.28);}',
            '#' + SCENE_ID + ' .gvc-inv-row.gvc-inv-picked .gvc-inv-check svg{opacity:1;transform:scale(1);}',
            '#' + SCENE_ID + ' .gvc-inv-empty{padding:30px 0 28px;text-align:center;font-size:calc(13px * var(--app-font-scale, 1));color:#b09aa5;}',
            '#' + SCENE_ID + ' .gvc-inv-foot{flex:none;display:flex;gap:10px;padding:12px 18px calc(env(safe-area-inset-bottom) + 18px);}',
            '#' + SCENE_ID + ' .gvc-inv-cancel,#gvc-scene .gvc-inv-go{height:46px;border-radius:23px;font-family:inherit;font-size:calc(14px * var(--app-font-scale, 1));font-weight:700;cursor:pointer;transition:opacity .15s,background .15s,transform .12s;}',
            '#' + SCENE_ID + ' .gvc-inv-cancel{width:92px;background:rgba(120,100,110,.12);border:none;color:#7c6b74;}',
            '#' + SCENE_ID + ' .gvc-inv-go{flex:1;border:none;background:linear-gradient(145deg,#f2a9c4,#e886ab);color:#fff;box-shadow:0 8px 20px rgba(232,134,171,.32);}',
            '#' + SCENE_ID + ' .gvc-inv-go:disabled{opacity:.42;cursor:default;box-shadow:none;}',
            '#' + SCENE_ID + ' .gvc-inv-cancel:active{background:rgba(120,100,110,.2);}',
            '#' + SCENE_ID + ' .gvc-inv-go:active:not(:disabled){transform:scale(.985);filter:brightness(.96);}',
            /* 呼叫过渡页：粉白手绘风 */
            '#' + SCENE_ID + ' .gvc-ring{position:relative;z-index:1;flex:1;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;background:transparent;}',
            '#' + SCENE_ID + ' .gvc-ring.gvc-ring-on{display:flex;}',
            '#' + SCENE_ID + ' .gvc-ring-halo{position:relative;width:188px;height:188px;display:flex;align-items:center;justify-content:center;margin-bottom:2px;}',
            '#' + SCENE_ID + ' .gvc-wave-ring{position:absolute;inset:16px;border-radius:50%;border:1.5px solid rgba(238,165,190,.5);animation:gvc-breathe 4.6s ease-out infinite;pointer-events:none;}',
            '#' + SCENE_ID + ' .gvc-wave-ring.r2{animation-delay:1.5s;}',
            '#' + SCENE_ID + ' .gvc-wave-ring.r3{animation-delay:3s;}',
            '@keyframes gvc-breathe{0%{transform:scale(.74);opacity:.8}72%{transform:scale(1.14);opacity:0}100%{transform:scale(1.14);opacity:0}}',
            '#' + SCENE_ID + ' .gvc-ring-big-ava{width:104px;height:104px;border-radius:50%;overflow:hidden;background:#f6dbe6;border:2px solid rgba(255,255,255,.92);box-shadow:0 0 0 7px rgba(255,255,255,.65),0 0 0 8.5px rgba(238,165,190,.35),0 14px 30px rgba(214,150,175,.24);display:flex;align-items:center;justify-content:center;position:relative;z-index:1;}',
            '#' + SCENE_ID + ' .gvc-ring-big-photo{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;}',
            '#' + SCENE_ID + ' .gvc-ava-fallback.gvc-ring-big-photo{display:flex;align-items:center;justify-content:center;font-size:calc(38px * var(--app-font-scale, 1));}',
            '#' + SCENE_ID + ' .gvc-ring-title{font-size:calc(20px * var(--app-font-scale, 1));font-weight:800;color:#4c3f46;text-align:center;max-width:86%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
            '#' + SCENE_ID + ' .gvc-ring-sub{font-size:calc(13px * var(--app-font-scale, 1));color:#a893a0;margin-top:-8px;}',
            '#' + SCENE_ID + ' .gvc-ring-members{display:flex;flex-wrap:wrap;gap:18px 16px;justify-content:center;max-width:330px;margin-top:6px;}',
            '#' + SCENE_ID + ' .gvc-ring-member{display:flex;flex-direction:column;align-items:center;gap:7px;width:62px;opacity:.4;transform:scale(.92);transition:opacity .35s,transform .35s;}',
            '#' + SCENE_ID + ' .gvc-ring-member.gvc-connected{opacity:1;transform:scale(1);}',
            '#' + SCENE_ID + ' .gvc-ring-ava{width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid #fff;box-shadow:0 0 0 1px #f0d3df,0 5px 12px rgba(214,150,175,.22);transition:border-color .35s,box-shadow .35s;}',
            '#' + SCENE_ID + ' .gvc-ring-member.gvc-connected .gvc-ring-ava{border-color:#f2a9c4;box-shadow:0 0 0 2px rgba(238,165,190,.3),0 5px 12px rgba(214,150,175,.24);}',
            '#' + SCENE_ID + ' .gvc-ring-name{font-size:calc(11.5px * var(--app-font-scale, 1));color:#a893a0;max-width:58px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
            '#' + SCENE_ID + ' .gvc-ring-member.gvc-connected .gvc-ring-name{color:#4c3f46;}',
            '#' + SCENE_ID + ' .gvc-ring-hangup{width:64px;height:64px;border-radius:50%;border:none;background:linear-gradient(145deg,#d9788d,#c05a75);color:#fff;box-shadow:inset 0 1px 2px rgba(255,255,255,.35),0 7px 16px rgba(192,90,117,.42);display:flex;align-items:center;justify-content:center;cursor:pointer;margin-top:12px;transition:transform .15s,filter .2s;}',
            '#' + SCENE_ID + ' .gvc-ring-hangup:active{transform:scale(.94);filter:brightness(.92);}',
            /* 正式通话区：白粉虚线花边纸卡 + 圆形头像一排 3 个 + 粉色气泡台词 + 底部粉圆钮 */
            '#' + SCENE_ID + ' .gvc-live{position:relative;z-index:1;flex:1;display:none;flex-direction:column;min-height:0;background:transparent;}',
            '#' + SCENE_ID + ' .gvc-live.gvc-live-on{display:flex;}',
            '#' + SCENE_ID + ' .gvc-body{flex:1;min-height:0;display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;scrollbar-width:none;margin:18px 14px 0;padding:24px 12px 16px;background:rgba(255,255,255,.96);border:2px dashed #eec3d3;border-radius:26px;box-shadow:0 0 0 6px rgba(255,255,255,.75),0 0 0 7.5px rgba(238,165,190,.4),0 0 0 9px rgba(255,255,255,.5),0 10px 30px rgba(214,150,175,.14);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);}',
            '#' + SCENE_ID + ' .gvc-body::-webkit-scrollbar{display:none;}',
            '#' + SCENE_ID + ' .gvc-members{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:8px;row-gap:26px;width:100%;flex:none;align-items:start;padding:4px 2px 0;margin:0;background:transparent;}',
            '#' + SCENE_ID + ' .gvc-member{position:relative;display:flex;flex-direction:column;align-items:center;min-width:0;overflow:visible;background:transparent;}',
            '#' + SCENE_ID + ' .gvc-ava-wrap{position:relative;width:84px;height:84px;border-radius:50%;flex:none;}',
            '#' + SCENE_ID + ' .gvc-ava{width:100%;height:100%;border-radius:50%;object-fit:cover;object-position:center;display:block;border:2px solid rgba(255,255,255,.92);box-shadow:0 0 0 1px #f0d3df,0 8px 18px rgba(214,150,175,.28);background:#f6dbe6;}',
            '#' + SCENE_ID + ' .gvc-ava.gvc-ava-fallback{display:flex;align-items:center;justify-content:center;font-size:calc(34px * var(--app-font-scale, 1));font-weight:600;color:#fff;letter-spacing:1px;}',
            '#' + SCENE_ID + ' .gvc-tone-0 .gvc-ava-fallback.gvc-ava{background:linear-gradient(145deg,#f5bf7a 0%,#e29a4f 100%);}',
            '#' + SCENE_ID + ' .gvc-tone-1 .gvc-ava-fallback.gvc-ava{background:linear-gradient(145deg,#8ed8ba 0%,#5db690 100%);}',
            '#' + SCENE_ID + ' .gvc-tone-2 .gvc-ava-fallback.gvc-ava{background:linear-gradient(145deg,#f4a7b8 0%,#e37e96 100%);}',
            '#' + SCENE_ID + ' .gvc-tone-3 .gvc-ava-fallback.gvc-ava{background:linear-gradient(145deg,#9dbde6 0%,#6f98cf 100%);}',
            '#' + SCENE_ID + ' .gvc-tone-4 .gvc-ava-fallback.gvc-ava{background:linear-gradient(145deg,#c9b0f0 0%,#9f82d6 100%);}',
            '#' + SCENE_ID + ' .gvc-tone-5 .gvc-ava-fallback.gvc-ava{background:linear-gradient(145deg,#ecd48b 0%,#d2b45f 100%);}',
            '#' + SCENE_ID + ' .gvc-name{display:block;width:100%;margin-top:10px;font-size:calc(13.5px * var(--app-font-scale, 1));font-weight:700;color:#4c3f46;line-height:1.25;letter-spacing:.2px;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            /* 说话中：头像右下角镂空缺口 + 玫瑰粉跳动声波 */
            '#' + SCENE_ID + ' .gvc-tile-wave{display:none;position:absolute;right:-3px;bottom:-3px;width:26px;height:26px;align-items:center;justify-content:center;gap:2.4px;z-index:3;background:transparent;border:none;border-radius:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;pointer-events:none;}',
            '#' + SCENE_ID + ' .gvc-member.gvc-speaking .gvc-tile-wave{display:flex;}',
            '#' + SCENE_ID + ' .gvc-member.gvc-speaking .gvc-ava{-webkit-mask-image:radial-gradient(circle at 74px 74px,transparent 0,transparent 14.2px,#000 15.2px);mask-image:radial-gradient(circle at 74px 74px,transparent 0,transparent 14.2px,#000 15.2px);-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;}',
            '#' + SCENE_ID + ' .gvc-tile-wave i{width:2.8px;border-radius:3px;background:#c76f8f;height:13px;transform-origin:center;animation:gvc-tile-bar .9s ease-in-out infinite;box-shadow:none;}',
            '#' + SCENE_ID + ' .gvc-tile-wave i:nth-child(1){height:6px;animation-delay:0s;}',
            '#' + SCENE_ID + ' .gvc-tile-wave i:nth-child(2){height:13px;animation-delay:.18s;}',
            '#' + SCENE_ID + ' .gvc-tile-wave i:nth-child(3){height:9px;animation-delay:.36s;}',
            '#' + SCENE_ID + ' .gvc-tile-wave i:nth-child(4){height:7px;animation-delay:.54s;}',
            '@keyframes gvc-tile-bar{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}',
            /* 成员台词：无框纯文字，直接显示在头像名字下方 */
            '#' + SCENE_ID + ' .gvc-say{display:block;width:100%;min-height:38px;margin-top:6px;padding:0 2px;background:transparent;border:none;border-radius:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;color:#4c3f46;font-size:calc(12.5px * var(--app-font-scale, 1));line-height:1.45;font-weight:400;text-align:center;text-shadow:none;opacity:0;visibility:hidden;transform:translateY(3px);pointer-events:none;white-space:normal;word-break:break-word;transition:opacity .16s ease,transform .16s ease;}',
            '#' + SCENE_ID + ' .gvc-say::after{display:none;}',
            '#' + SCENE_ID + ' .gvc-say-text{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;}',
            '#' + SCENE_ID + ' .gvc-member.gvc-say-show .gvc-say{opacity:1;visibility:visible;transform:translateY(0);}',
            /* 底部消息容器不再外显，只保留隐藏记录兼容旧逻辑 */
            '#' + SCENE_ID + ' .gvc-chat{display:none;}',
            '#' + SCENE_ID + ' .gvc-bubbles{display:none !important;}',
            '#' + SCENE_ID + ' .gvc-bub-ava{display:none;}',
            '#' + SCENE_ID + ' .gvc-log{display:none;}',
            /* 底部：粉色圆钮 + 文字标签，与一对一语音通话一致 */
            '#' + SCENE_ID + ' .gvc-bottom{flex:none;position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;padding:22px 0 calc(env(safe-area-inset-bottom) + 30px);background:transparent;}',
            '#' + SCENE_ID + ' .gvc-input-row{display:flex;gap:8px;align-items:center;width:calc(100% - 32px);max-width:348px;margin:0 auto 16px;padding:6px 6px 6px 18px;border-radius:999px;background:#fff;border:1.5px solid #f0d3df;box-shadow:0 8px 22px rgba(214,150,175,.18);}',
            '#' + SCENE_ID + ' .gvc-input-row.gvc-hidden{display:none;}',
            '#' + SCENE_ID + ' .gvc-input{flex:1;min-width:0;height:36px;border-radius:18px;border:none;background:transparent;padding:0;font-size:calc(14px * var(--app-font-scale, 1));outline:none;color:#4c3f46;}',
            '#' + SCENE_ID + ' .gvc-input::placeholder{color:#b8a5ae;}',
            '#' + SCENE_ID + ' .gvc-send{height:36px;padding:0 18px;border-radius:999px;border:none;background:linear-gradient(145deg,#f2a9c4,#e886ab);color:#fff;font-family:inherit;font-size:calc(13px * var(--app-font-scale, 1));font-weight:700;cursor:pointer;box-shadow:0 4px 12px rgba(232,134,171,.30);}',
            '#' + SCENE_ID + ' .gvc-send:active{transform:scale(.94);}',
            '#' + SCENE_ID + ' .gvc-ctrls{display:flex;justify-content:space-evenly;align-items:flex-end;width:100%;max-width:none;margin:0 auto;padding:0 10px;background:transparent;border:none;box-shadow:none;}',
            '#' + SCENE_ID + ' .gvc-ctl{width:66px;height:auto;display:flex;flex-direction:column;align-items:center;gap:7px;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;background:none;border:none;padding:0;}',
            '#' + SCENE_ID + ' .gvc-ctl-ico{width:58px;height:58px;border-radius:50%;background:linear-gradient(145deg,#fbd9e6,#f3bfd4);color:#b98da2;border:none;box-shadow:inset 0 1px 2px rgba(255,255,255,.9),0 6px 14px rgba(214,150,175,.32);display:flex;align-items:center;justify-content:center;position:relative;transition:transform .15s ease,background .2s ease,color .2s ease,box-shadow .2s ease;}',
            '#' + SCENE_ID + ' .gvc-ctl-ico svg{width:25px;height:25px;display:block;}',
            '#' + SCENE_ID + ' .gvc-ctl:active .gvc-ctl-ico{transform:scale(.92);}',
            '#' + SCENE_ID + ' .gvc-ctl-label{display:block;font-size:calc(12px * var(--app-font-scale, 1));font-weight:600;color:#8a7580;line-height:1.2;letter-spacing:.2px;text-align:center;white-space:nowrap;}',
            '#' + SCENE_ID + ' .gvc-ctl.gvc-off .gvc-ctl-ico{background:linear-gradient(145deg,#f7e6ee,#edd4e0);color:#c2a1b2;}',
            '#' + SCENE_ID + ' .gvc-ctl.gvc-off .gvc-ctl-ico::after{content:"";position:absolute;left:50%;top:50%;width:28px;height:2px;border-radius:2px;background:#b98da2;transform:translate(-50%,-50%) rotate(-45deg);}',
            '#' + SCENE_ID + ' .gvc-ctl.gvc-on .gvc-ctl-ico{background:linear-gradient(145deg,#f2a9c4,#e886ab);color:#fff;box-shadow:inset 0 1px 2px rgba(255,255,255,.55),0 6px 14px rgba(232,134,171,.34);}',
            '#' + SCENE_ID + ' .gvc-ctl-end{width:72px;}',
            '#' + SCENE_ID + ' .gvc-hangup-circle{width:66px;height:66px;border-radius:50%;border:none;background:linear-gradient(145deg,#d9788d,#c05a75);color:#fff;box-shadow:inset 0 1px 2px rgba(255,255,255,.35),0 7px 16px rgba(192,90,117,.42);display:flex;align-items:center;justify-content:center;transition:transform .15s ease,filter .2s ease;}',
            '#' + SCENE_ID + ' .gvc-hangup-circle svg{width:30px;height:30px;display:block;}',
            '#' + SCENE_ID + ' .gvc-ctl-end:active .gvc-hangup-circle{transform:scale(.92);filter:brightness(.94);}',
            /* 悬浮球：白粉手绘风 */
            '#' + FLOAT_ID + '{position:fixed;right:16px;bottom:calc(env(safe-area-inset-bottom) + 92px);z-index:20019;width:64px;height:64px;border-radius:50%;background:rgba(255,255,255,.97);border:2px solid #f3cddd;box-shadow:0 0 0 4px rgba(255,255,255,.75),0 9px 22px rgba(214,150,175,.32);display:none;align-items:center;justify-content:center;cursor:pointer;touch-action:none;overflow:visible;}',
            '#' + FLOAT_ID + '.gvc-float-on{display:flex;}',
            '#' + FLOAT_ID + ' img{width:100%;height:100%;border-radius:50%;object-fit:cover;pointer-events:none;}',
            '#' + FLOAT_ID + ' .gvc-float-timer{position:absolute;bottom:-9px;left:50%;transform:translateX(-50%);background:#e886ab;color:#fff;font-size:calc(10px * var(--app-font-scale, 1));font-weight:700;padding:2px 8px;border-radius:10px;white-space:nowrap;pointer-events:none;box-shadow:0 3px 8px rgba(232,134,171,.30);}',
            '#' + FLOAT_ID + ' .gvc-float-end{position:absolute;top:-5px;right:-5px;width:22px;height:22px;border-radius:50%;background:#c05a75;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;pointer-events:auto;box-shadow:0 3px 8px rgba(192,90,117,.28);}',
            '#' + FLOAT_ID + ' .gvc-float-end svg{display:block;}',
            '#' + FLOAT_ID + ' .gvc-float-ava-fallback{display:none;width:100%;height:100%;border-radius:50%;align-items:center;justify-content:center;background:#f6dbe6;color:#b98da2;font-weight:800;font-size:calc(24px * var(--app-font-scale, 1));}',
            /* 头像为空时的文字占位 */
            '#' + SCENE_ID + ' .gvc-ava-fallback{display:inline-flex;align-items:center;justify-content:center;background:#f6dbe6;color:#b98da2;font-weight:700;flex:none;}',
            '#' + SCENE_ID + ' .gvc-ava-fallback.gvc-ring-ava{font-size:calc(17px * var(--app-font-scale, 1));}',
            '#' + SCENE_ID + ' .gvc-ava-fallback.gvc-ring-big-photo{font-size:calc(38px * var(--app-font-scale, 1));}',
            /* 群聊里的群语音通话记录卡片 */
            '.message-wrapper.group-call-log-row{display:flex;justify-content:center;margin:10px 0;}',
            '.group-call-log-row .gclog-card{width:min(100%, 330px);display:flex;align-items:center;gap:10px;padding:11px 13px;border-radius:16px;background:#fff;box-shadow:0 2px 10px rgba(160,120,150,.12);cursor:pointer;}',
            '.group-call-log-row .gclog-icon{width:34px;height:34px;border-radius:50%;background:#fff0f5;color:#d984a5;display:flex;align-items:center;justify-content:center;flex:none;}',
            '.group-call-log-row .gclog-main{flex:1;min-width:0;text-align:left;}',
            '.group-call-log-row .gclog-title{display:flex;align-items:center;gap:6px;font-size:calc(13px * var(--app-font-scale, 1));font-weight:600;color:#6f5d67;}',
            '.group-call-log-row .gclog-dur{font-size:calc(11px * var(--app-font-scale, 1));font-weight:500;color:#c388a1;background:#fff2f7;border-radius:8px;padding:1px 7px;flex:none;}',
            '.group-call-log-row .gclog-sub{margin-top:3px;font-size:calc(11px * var(--app-font-scale, 1));color:#b3a3ad;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
            /* 群语音通话详情弹窗 */
            '#gvc-record-modal{position:fixed;inset:0;z-index:20030;display:none;align-items:flex-end;justify-content:center;background:rgba(45,30,38,.28);}',
            '#gvc-record-modal.gvc-rm-on{display:flex;}',
            '#gvc-record-modal .gvc-rsheet{width:100%;max-width:520px;max-height:74vh;background:#fbf7fb;border-radius:22px 22px 0 0;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -8px 28px rgba(90,60,75,.16);}',
            '#gvc-record-modal .gvc-rhead{flex:none;display:flex;align-items:center;justify-content:space-between;padding:16px 18px 10px;}',
            '#gvc-record-modal .gvc-rtitle{font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;color:#4c3f46;}',
            '#gvc-record-modal .gvc-rclose{width:30px;height:30px;border-radius:50%;border:none;background:rgba(0,0,0,.05);color:#8a7781;font-size:18px;line-height:1;cursor:pointer;}',
            '#gvc-record-modal .gvc-rbody{flex:1;overflow-y:auto;padding:0 18px calc(env(safe-area-inset-bottom) + 20px);}',
            '#gvc-record-modal .gvc-rmeta{font-size:calc(12px * var(--app-font-scale, 1));color:#b08aa0;margin-bottom:12px;}',
            '#gvc-record-modal .gvc-rcard{background:#fff;border-radius:14px;padding:13px 14px;margin-bottom:12px;box-shadow:0 2px 8px rgba(160,120,150,.08);}',
            '#gvc-record-modal .gvc-rlabel{font-size:calc(11px * var(--app-font-scale, 1));color:#b08aa0;margin-bottom:6px;}',
            '#gvc-record-modal .gvc-rtext{font-size:calc(13px * var(--app-font-scale, 1));line-height:1.75;color:#5b4d55;white-space:pre-wrap;word-break:break-word;}',
            '#gvc-record-modal .gvc-rgen{border:none;border-radius:12px;background:#ffd9e8;color:#9f5878;padding:7px 14px;font-size:calc(12px * var(--app-font-scale, 1));font-weight:600;cursor:pointer;}',
            '#gvc-record-modal .gvc-rgen:disabled{opacity:.55;}',
            '#gvc-record-modal .gvc-rline{display:flex;gap:8px;padding:7px 0;border-bottom:1px solid #f7edf2;font-size:calc(13px * var(--app-font-scale, 1));line-height:1.65;}',
            '#gvc-record-modal .gvc-rline:last-child{border-bottom:none;}',
            '#gvc-record-modal .gvc-rspeaker{flex:none;max-width:88px;color:#b07b96;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
            '#gvc-record-modal .gvc-rmsg{flex:1;min-width:0;color:#5b4d55;word-break:break-word;}'
        ].join('');
    }

    function sceneHtml() {
        var END_ICO = '<svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.1-2.66 1.83-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.7l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28-.79-.74-1.69-1.36-2.67-1.85-.33-.16-.56-.5-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/></svg>';
        return [
            '<div class="gvc-top">',
            '  <div class="gvc-top-left">',
            '    <button class="gvc-mini" id="gvc-mini-btn" aria-label="收起"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l7 7 7-7"/></svg><span>收起</span></button>',
            '  </div>',
            '  <div class="gvc-top-right">',
            '    <button class="gvc-history" id="gvc-history-btn" aria-label="通话记录">' + ICO_HISTORY + '</button>',
            '    <button class="gvc-settings" id="gvc-settings-btn" aria-label="设置">' + ICO_GEAR + '</button>',
            '  </div>',
            '</div>',
            '<div class="gvc-timer-pill" id="gvc-timer-pill"><span class="gvc-timer" id="gvc-timer">00:00</span><span class="gvc-timer-sub" id="gvc-timer-sub">3人</span></div>',
            '<div class="gvc-setpanel" id="gvc-setpanel">',
            '  <div class="gvc-set-row" id="gvc-set-auto"><span>自动语音</span><span class="gvc-set-switch" id="gvc-switch-auto"></span></div>',
            '  <div class="gvc-set-row" id="gvc-set-observer"><span>旁观模式</span><span class="gvc-set-switch" id="gvc-switch-observer"></span></div>',
            '  <div class="gvc-set-row" id="gvc-set-input"><span>显示输入框</span><span class="gvc-set-switch" id="gvc-switch-input"></span></div>',
            '</div>',
            /* 通话中的历史消息弹窗 */
            '<div class="gvc-his-mask" id="gvc-his-mask" aria-hidden="true">',
            '  <div class="gvc-his-sheet" role="dialog" aria-label="通话记录">',
            '    <div class="gvc-his-head"><span class="gvc-his-title">通话记录</span><button type="button" class="gvc-his-close" id="gvc-his-close" aria-label="关闭">' + ICO_X + '</button></div>',
            '    <div class="gvc-his-list" id="gvc-his-list"></div>',
            '  </div>',
            '</div>',
            /* 发起前邀请好友弹窗 */
            '<div class="gvc-inv-mask" id="gvc-invite-mask" aria-hidden="true">',
            '  <div class="gvc-inv-sheet" role="dialog" aria-label="邀请好友">',
            '    <div class="gvc-inv-head"><span class="gvc-inv-title">邀请好友</span></div>',
            '    <div class="gvc-inv-list" id="gvc-inv-list"></div>',
            '    <div class="gvc-inv-foot">',
            '      <button type="button" class="gvc-inv-cancel" id="gvc-inv-cancel">取消</button>',
            '      <button type="button" class="gvc-inv-go" id="gvc-inv-go">邀请</button>',
            '    </div>',
            '  </div>',
            '</div>',
            /* 呼叫中 */
            '<div class="gvc-ring" id="gvc-ring">',
            '  <div class="gvc-ring-halo"><span class="gvc-wave-ring"></span><span class="gvc-wave-ring r2"></span><span class="gvc-wave-ring r3"></span><div class="gvc-ring-big-ava" id="gvc-ring-ava"></div></div>',
            '  <div class="gvc-ring-title" id="gvc-ring-title">群语音通话</div>',
            '  <div class="gvc-ring-sub" id="gvc-ring-sub">等待成员接通</div>',
            '  <div class="gvc-ring-members" id="gvc-ring-members"></div>',
            '  <button class="gvc-ring-hangup" id="gvc-ring-hangup" aria-label="取消"><svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.1-2.66 1.83-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.7l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28-.79-.74-1.69-1.36-2.67-1.85-.33-.16-.56-.5-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/></svg></button>',
            '</div>',
            /* 正式通话区：可爱手绘粉白风，圆形头像一排 3 个 + 粉色气泡台词 + 带标签的底部粉圆钮 */
            '<div class="gvc-live" id="gvc-live">',
            '  <div class="gvc-body">',
            '    <div class="gvc-members" id="gvc-members"></div>',
            '    <div class="gvc-chat">',
            '      <div class="gvc-bubbles" id="gvc-bubbles" aria-hidden="true"></div>',
            '      <div class="gvc-log" id="gvc-log"></div>',
            '    </div>',
            '  </div>',
            '  <div class="gvc-bottom">',
            '    <div class="gvc-input-row gvc-hidden" id="gvc-input-row">',
            '      <input class="gvc-input" id="gvc-input" placeholder="输入你想说的话..." autocomplete="off">',
            '      <button class="gvc-send" id="gvc-send">发送</button>',
            '    </div>',
            '    <div class="gvc-ctrls">',
            '      <div class="gvc-ctl" id="gvc-mute-btn" role="button" aria-label="麦克风"><div class="gvc-ctl-ico"><svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M19 11a7 7 0 0 1-14 0"/><path d="M12 18v3"/><path d="M8 21h8"/></svg></div><span class="gvc-ctl-label" id="gvc-mute-label">静音</span></div>',
            '      <div class="gvc-ctl gvc-ctl-end" id="gvc-end-btn" role="button" aria-label="结束"><div class="gvc-hangup-circle">' + END_ICO + '</div><span class="gvc-ctl-label">挂断</span></div>',
            '      <div class="gvc-ctl" id="gvc-speaker-btn" role="button" aria-label="语音播放开关"><div class="gvc-ctl-ico"><svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9.5v5h3.6L13 18.8V5.2L8.1 9.5H4.5z" fill="currentColor" stroke="none"/><path d="M16.2 9.2a4 4 0 0 1 0 5.6"/><path d="M18.7 6.7a7.5 7.5 0 0 1 0 10.6"/></svg></div><span class="gvc-ctl-label">语音</span></div>',
            '    </div>',
            '  </div>',
            '</div>'
        ].join('');
    }

    function ensureScene() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = css();
        document.head.appendChild(style);
        var scene = document.createElement('div');
        scene.id = SCENE_ID;
        scene.className = 'vc-scene';
        scene.innerHTML = sceneHtml();
        document.body.appendChild(scene);
        var float = document.createElement('div');
        float.id = FLOAT_ID;
        float.innerHTML = '<img id="gvc-float-ava" alt="">' +
            '<span class="gvc-float-ava-fallback" id="gvc-float-ava-text"></span>' +
            '<span class="gvc-float-timer" id="gvc-float-timer">00:00</span>' +
            '<span class="gvc-float-end" id="gvc-float-end" aria-label="结束"><svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.1-2.66 1.83-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.7l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28-.79-.74-1.69-1.36-2.67-1.85-.33-.16-.56-.5-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/></svg></span>';
        document.body.appendChild(float);
        bindFloat();
        bind();
    }

    /* 悬浮球：点击恢复，拖到任意位置，点挂断图标结束通话 */
    function bindFloat() {
        var float = document.getElementById(FLOAT_ID);
        if (!float || float.dataset.bound === '1') return;
        float.dataset.bound = '1';
        var dragged = false, dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;

        function onStart(e) {
            if (e.target && e.target.id === 'gvc-float-end') return;
            var p = e.touches ? e.touches[0] : e;
            dragging = true; dragged = false; sx = p.clientX; sy = p.clientY;
            var r = float.getBoundingClientRect();
            ox = r.left; oy = r.top;
            float.style.left = ox + 'px'; float.style.top = oy + 'px';
            float.style.right = 'auto'; float.style.bottom = 'auto';
        }
        function onMove(e) {
            if (!dragging) return;
            var p = e.touches ? e.touches[0] : e;
            var dx = p.clientX - sx, dy = p.clientY - sy;
            if (Math.abs(dx) + Math.abs(dy) > 6) dragged = true;
            if (!dragged) return;
            if (e.cancelable) e.preventDefault();
            float.style.left = Math.max(0, Math.min(window.innerWidth - 64, ox + dx)) + 'px';
            float.style.top = Math.max(0, Math.min(window.innerHeight - 64, oy + dy)) + 'px';
        }
        function onEnd() {
            if (!dragging) return;
            dragging = false;
            if (dragged) {
                float.dataset.justDragged = '1';
                setTimeout(function () { float.dataset.justDragged = ''; }, 120);
            }
            sx = 0; sy = 0;
        }
        float.addEventListener('mousedown', onStart);
        float.addEventListener('touchstart', onStart, { passive: true });
        window.addEventListener('mousemove', onMove);
        window.addEventListener('touchmove', onMove, { passive: false });
        window.addEventListener('mouseup', onEnd);
        window.addEventListener('touchend', onEnd);
        window.addEventListener('touchcancel', onEnd);
        float.addEventListener('click', function (e) {
            if (e.target && e.target.id === 'gvc-float-end') {
                e.stopPropagation();
                GroupVoiceCall.close();
                return;
            }
            if (float.dataset.justDragged === '1') return;
            GroupVoiceCall.restore();
        });
    }

    /* 当前通话受邀的群成员（不含我）；state.invitedIds 为 null 时视为全员 */
    function invitedMembers(group) {
        var all = (group && Array.isArray(group.members)) ? group.members : [];
        if (!Array.isArray(state.invitedIds)) return all;
        var allow = {};
        state.invitedIds.forEach(function (id) { allow[id] = true; });
        return all.filter(function (m) { return m && allow[m.id]; });
    }

    function invitableMembers() {
        var group = currentGroup();
        if (!group) return [];
        return (group.members || []).filter(function (m) { return m && m.id; });
    }

    function memberList() {
        var group = currentGroup();
        if (!group) return [];
        var arr = invitedMembers(group).map(function (m) {
            return { id: m.id, name: m.groupNickname || m.realName, avatar: m.avatar };
        });
        var me = '我';
        if (db && db.myName) me = db.myName;
        if (group.me && group.me.nickname) me = group.me.nickname;
        arr.push({ id: '__me__', name: me, avatar: (group.me && group.me.avatar) || '' });
        return arr;
    }

    function refreshStage() {
        var live = document.getElementById('gvc-live');
        if (!live) return;
        var speaking = Object.keys(state.memberStates || {}).some(function (id) {
            return state.memberStates[id] === 'speaking';
        });
        live.classList.toggle('gvc-speaking', speaking);
    }

    function renderMembers() {
        var box = document.getElementById('gvc-members');
        if (!box) return;
        var list = memberList();
        box.innerHTML = list.map(function (m, i) {
            var st = state.memberStates[m.id] || 'idle';
            var isMe = m.id === '__me__';
            var say = (state.memberSay && state.memberSay[m.id]) || '';
            var cls = 'gvc-member gvc-tone-' + (i % 6) +
                (st === 'speaking' ? ' gvc-speaking' : st === 'listening' ? ' gvc-listening' : '') +
                (isMe ? ' gvc-me' : '') +
                (isMe && state.muted ? ' gvc-muted' : '') +
                (say ? ' gvc-has-say' : '') +
                (say && st === 'speaking' ? ' gvc-say-show' : '');
            return '<div class="' + cls + '" data-mid="' + esc(m.id) + '">' +
                '<div class="gvc-ava-wrap">' +
                avatarHtml('gvc-ava', m.avatar, m.name) +
                '<span class="gvc-tile-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
                '</div>' +
                '<span class="gvc-name">' + esc(m.name) + '</span>' +
                '<div class="gvc-say"><span class="gvc-say-text">' + esc(say) + '</span></div>' +
                '</div>';
        }).join('');
        var sub = document.getElementById('gvc-timer-sub');
        if (sub) sub.textContent = list.length + '人';
        refreshStage();
    }

    /* 呼叫页：大群头像呼吸圈 + 成员横排，依次错开接通 */
    function renderRing() {
        var box = document.getElementById('gvc-ring-members');
        if (!box) return;
        var group = currentGroup();
        var ra = document.getElementById('gvc-ring-ava');
        if (ra && group) ra.innerHTML = avatarHtml('gvc-ring-big-photo', group.avatar || '', group.name || '群');
        box.innerHTML = memberList().map(function (m) {
            return '<div class="gvc-ring-member" data-rid="' + esc(m.id) + '">' +
                avatarHtml('gvc-ring-ava', m.avatar, m.name) +
                '<span class="gvc-ring-name">' + esc(m.name) + '</span></div>';
        }).join('');
        var sub = document.getElementById('gvc-timer-sub');
        if (sub) sub.textContent = memberList().length + '人';
    }

    function log(text) {
        var box = document.getElementById('gvc-log');
        if (!box) return;
        var row = document.createElement('div');
        row.textContent = text == null ? '' : String(text);
        box.appendChild(row);
        box.scrollTop = box.scrollHeight;
    }

    function bubble(name, text, avatar) {
        var box = document.getElementById('gvc-bubbles');
        if (!box) return;
        var mine = !name;
        var group = currentGroup();
        var ava = avatar || (mine && group && group.me ? group.me.avatar : '');
        var avaName = mine ? ((group && group.me && group.me.nickname) || (typeof db !== 'undefined' && db && db.myName) || '我') : name;
        var row = document.createElement('div');
        row.className = 'gvc-bub' + (mine ? ' me' : '');
        row.innerHTML =
            avatarHtml('gvc-bub-ava', ava, avaName) +
            '<div class="gvc-bub-body">' +
            (mine ? '' : '<div class="gvc-bub-name">' + esc(name) + '</div>') +
            '<div class="gvc-bub-text">' + esc(text) + '</div>' +
            '</div>';
        box.appendChild(row);
        box.scrollTop = box.scrollHeight;
        var targetId = mine ? '__me__' : findMemberIdByName(name);
        if (targetId) focusMemberSay(targetId, text);
        var msgText = text == null ? '' : String(text);
        if (state.active && msgText) {
            state.callMessages = state.callMessages || [];
            state.callMessages.push({
                name: mine ? (avaName || '我') : String(name || '成员'),
                text: msgText,
                mine: mine
            });
            var hm = document.getElementById('gvc-his-mask');
            if (hm && hm.classList.contains('gvc-his-on')) renderHistoryModal();
        }
    }

    /* ---- 通话中历史消息弹窗 ---- */
    function renderHistoryModal() {
        var list = document.getElementById('gvc-his-list');
        if (!list) return;
        var items = state.callMessages || [];
        if (!items.length) {
            list.innerHTML = '<div class="gvc-his-empty">还没有人说话</div>';
            return;
        }
        list.innerHTML = items.map(function (m) {
            return '<div class="gvc-his-row' + (m.mine ? ' gvc-his-me' : '') + '">' +
                '<span class="gvc-his-who">' + esc(m.name) + '</span>' +
                '<span class="gvc-his-txt">' + esc(m.text) + '</span>' +
                '</div>';
        }).join('');
        list.scrollTop = list.scrollHeight;
    }

    function openHistoryModal() {
        var mask = document.getElementById('gvc-his-mask');
        if (!mask) return;
        var setPanel = document.getElementById('gvc-setpanel');
        if (setPanel) setPanel.classList.remove('gvc-set-on');
        mask.classList.add('gvc-his-on');
        mask.setAttribute('aria-hidden', 'false');
        renderHistoryModal();
    }

    function closeHistoryModal() {
        var mask = document.getElementById('gvc-his-mask');
        if (!mask) return;
        mask.classList.remove('gvc-his-on');
        mask.setAttribute('aria-hidden', 'true');
    }

    /* ---- 发起前邀请好友 ---- */
    function updateInviteGoBtn() {
        var go = document.getElementById('gvc-inv-go');
        if (!go) return;
        var count = invitableMembers().filter(function (m) { return !!state.pickerSelected[m.id]; }).length;
        go.disabled = count === 0;
        go.textContent = count > 0 ? ('邀请（' + count + '人）') : '邀请';
    }

    function renderInvitePicker() {
        var list = document.getElementById('gvc-inv-list');
        if (!list) return;
        var members = invitableMembers();
        if (!members.length) {
            list.innerHTML = '<div class="gvc-inv-empty">还没有可以邀请的成员</div>';
        } else {
            list.innerHTML = members.map(function (m) {
                var name = m.groupNickname || m.realName || '成员';
                var picked = !!state.pickerSelected[m.id];
                return '<div class="gvc-inv-row' + (picked ? ' gvc-inv-picked' : '') + '" data-inv-id="' + esc(m.id) + '">' +
                    avatarHtml('gvc-inv-ava', m.avatar || '', name) +
                    '<span class="gvc-inv-name">' + esc(name) + '</span>' +
                    '<span class="gvc-inv-check">' + ICO_CHECK + '</span>' +
                    '</div>';
            }).join('');
        }
        updateInviteGoBtn();
    }

    function closeInvitePicker(hideScene) {
        state.pickerOpen = false;
        var mask = document.getElementById('gvc-invite-mask');
        if (mask) {
            mask.classList.remove('gvc-inv-on');
            mask.setAttribute('aria-hidden', 'true');
        }
        var scene = document.getElementById(SCENE_ID);
        if (scene) scene.classList.remove('gvc-picking');
        if (hideScene && !state.active) {
            if (scene) scene.classList.remove('gvc-on');
        }
    }

    function selectedInviteIds() {
        var picked = state.pickerSelected || {};
        return invitableMembers().filter(function (m) { return !!picked[m.id]; }).map(function (m) { return m.id; });
    }

    function findMemberIdByName(name) {
        var raw = String(name == null ? '' : name).trim();
        if (!raw) return null;
        var list = memberList();
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].name || '').trim() === raw) return list[i].id;
        }
        return null;
    }

    /* 把某位成员最近一句台词显示在其头像上方；其他成员的说话框收起 */
    function focusMemberSay(memberId, text) {
        state.memberSay = state.memberSay || {};
        if (text != null) state.memberSay[memberId] = String(text);
        var box = document.getElementById('gvc-members');
        if (!box) return;
        var tiles = box.querySelectorAll('.gvc-member');
        for (var i = 0; i < tiles.length; i++) tiles[i].classList.remove('gvc-say-show');
        if (!state.memberSay[memberId]) return;
        for (var j = 0; j < tiles.length; j++) {
            if (tiles[j].getAttribute('data-mid') === memberId) {
                var tx = tiles[j].querySelector('.gvc-say-text');
                if (tx) tx.textContent = state.memberSay[memberId];
                tiles[j].classList.add('gvc-has-say', 'gvc-say-show');
                break;
            }
        }
    }

    function setMemberState(memberId, st) {
        state.memberStates[memberId] = st;
        var box = document.getElementById('gvc-members');
        if (!box) return;
        var el = box.querySelector('[data-mid="' + memberId + '"]');
        if (!el) return;
        el.classList.remove('gvc-speaking', 'gvc-listening');
        if (st === 'speaking') el.classList.add('gvc-speaking');
        if (st === 'listening') el.classList.add('gvc-listening');
        if (st === 'speaking') {
            state.speakingId = memberId;
            focusMemberSay(memberId);
        } else if (state.speakingId === memberId) {
            state.speakingId = null;
        }
        refreshStage();
    }

    function refreshAutoUi() {
        var setSw = document.getElementById('gvc-switch-auto');
        if (setSw) setSw.classList.toggle('on', state.autoVoice);
        var oldBtn = document.getElementById('gvc-auto-voice-btn');
        if (oldBtn) oldBtn.classList.toggle('on', state.autoVoice);
        var spk = document.getElementById('gvc-speaker-btn');
        if (spk) spk.classList.toggle('gvc-on', !!state.autoVoice);
    }

    function refreshObserverUi() {
        var sw = document.getElementById('gvc-switch-observer');
        if (sw) sw.classList.toggle('on', !!state.observer);
    }

    /* 用户中途开口/打字：自动结束旁观模式并按需恢复开麦 */
    function exitObserverForUser(forceUnmute) {
        if (!state.observer) return;
        state.observer = false;
        state.muted = !(forceUnmute || !state.observerPrevMuted);
        state.observerPrevMuted = state.muted;
        refreshObserverUi();
        refreshMicUi();
        if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onObserverChange)
            window.GroupVoiceCallBridge.onObserverChange(false);
        if (!state.muted && typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onMicToggle)
            window.GroupVoiceCallBridge.onMicToggle(true);
    }

    function refreshInputUi() {
        var row = document.getElementById('gvc-input-row');
        if (row) row.classList.toggle('gvc-hidden', !state.showInput);
        var setSw = document.getElementById('gvc-switch-input');
        if (setSw) setSw.classList.toggle('on', state.showInput);
        var tg = document.getElementById('gvc-input-toggle');
        if (tg) tg.classList.toggle('gvc-on', !!state.showInput);
    }

    function refreshMicUi() {
        var btn = document.getElementById('gvc-mute-btn');
        var label = document.getElementById('gvc-mute-label');
        if (btn) btn.classList.toggle('gvc-off', state.muted);
        if (label) label.textContent = '静音';
        var meTile = document.querySelector('#gvc-members [data-mid="__me__"]');
        if (meTile) meTile.classList.toggle('gvc-muted', !!state.muted);
    }

    function tick() {
        state.seconds++;
        var el = document.getElementById('gvc-timer');
        if (el) el.textContent = fmtTime(state.seconds);
        var ft = document.getElementById('gvc-float-timer');
        if (ft) ft.textContent = fmtTime(state.seconds);
    }

    function refreshFloatAvatar() {
        var img = document.getElementById('gvc-float-ava');
        var txt = document.getElementById('gvc-float-ava-text');
        if (!img) return;
        var group = currentGroup();
        var ava = (group && group.avatar) || '';
        if (ava) {
            img.src = ava;
            img.style.display = '';
            if (txt) txt.style.display = 'none';
        } else {
            img.removeAttribute('src');
            img.style.display = 'none';
            if (txt) {
                txt.textContent = String((group && group.name) || '群').trim().charAt(0) || '群';
                txt.style.display = 'flex';
            }
        }
    }

    function clearRingTimers() {
        state.ringTimers.forEach(function (t) { clearTimeout(t); });
        state.ringTimers = [];
    }

    /* 逐个接通：每个成员错开 650ms 亮起，全亮后进入正式通话 */
    function startRinging(group) {
        state.connecting = true;
        clearRingTimers();
        renderRing();
        var ring = document.getElementById('gvc-ring');
        var live = document.getElementById('gvc-live');
        if (ring) ring.classList.add('gvc-ring-on');
        if (live) live.classList.remove('gvc-live-on');
        var title = document.getElementById('gvc-ring-title');
        if (title) title.textContent = '群语音通话';
        var sub = document.getElementById('gvc-ring-sub');
        if (sub) sub.textContent = '正在呼叫…';

        var members = memberList();
        var connected = 0;
        members.forEach(function (m, i) {
            var t = setTimeout(function () {
                var el = document.querySelector('#gvc-ring-members [data-rid="' + m.id + '"]');
                if (el) el.classList.add('gvc-connected');
                connected++;
                if (sub) sub.textContent = '已接通 ' + connected + '/' + members.length;
                if (connected === members.length) {
                    var t2 = setTimeout(function () { finishConnecting(); }, 500);
                    state.ringTimers.push(t2);
                }
            }, 400 + i * 650);
            state.ringTimers.push(t);
        });
    }

    /* 接通完成：切到正式通话，启动计时与 AI */
    function finishConnecting() {
        if (!state.active || !state.connecting) return;
        state.connecting = false;
        clearRingTimers();
        var group = currentGroup();
        if (!group) return;
        var ring = document.getElementById('gvc-ring');
        var live = document.getElementById('gvc-live');
        if (ring) ring.classList.remove('gvc-ring-on');
        if (live) live.classList.add('gvc-live-on');
        renderMembers();
        log('已接通，开始群语音通话');
        if (state.timer) clearInterval(state.timer);
        state.timer = setInterval(tick, 1000);
        if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onOpen) {
            window.GroupVoiceCallBridge.onOpen(group, Array.isArray(state.invitedIds) ? state.invitedIds.slice() : null);
        }
    }

    function bind() {
        var scene = document.getElementById(SCENE_ID);
        if (!scene || scene.dataset.bound === '1') return;
        scene.dataset.bound = '1';

        var closeBtn = document.getElementById('gvc-close-btn');
        if (closeBtn) closeBtn.addEventListener('click', function () { GroupVoiceCall.close(); });
        var endBtn = document.getElementById('gvc-end-btn');
        if (endBtn) endBtn.addEventListener('click', function () { GroupVoiceCall.close(); });
        var miniBtn = document.getElementById('gvc-mini-btn');
        if (miniBtn) miniBtn.addEventListener('click', function () { GroupVoiceCall.minimize(); });
        var hangupBtn = document.getElementById('gvc-ring-hangup');
        if (hangupBtn) hangupBtn.addEventListener('click', function () { GroupVoiceCall.close(); });

        /* 麦克风：默认开启（muted=false），点击切换静音；同时驱动我的语音识别 */
        var muteBtn = document.getElementById('gvc-mute-btn');
        if (muteBtn) muteBtn.addEventListener('click', function () {
            /* 旁观模式中点麦克风 = 退出旁观并重新开麦 */
            if (state.observer) {
                exitObserverForUser(true);
                return;
            }
            state.muted = !state.muted;
            refreshMicUi();
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onMicToggle)
                window.GroupVoiceCallBridge.onMicToggle(!state.muted);
            log(state.muted ? '已静音' : '麦克风已开启');
        });

        /* 右上角设置面板 */
        var setBtn = document.getElementById('gvc-settings-btn');
        var setPanel = document.getElementById('gvc-setpanel');
        if (setBtn && setPanel) setBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            closeHistoryModal();
            setPanel.classList.toggle('gvc-set-on');
        });
        if (setPanel) setPanel.addEventListener('click', function (e) { e.stopPropagation(); });
        document.addEventListener('click', function () {
            if (setPanel) setPanel.classList.remove('gvc-set-on');
        });

        /* 右上角历史消息 */
        var hisBtn = document.getElementById('gvc-history-btn');
        var hisMask = document.getElementById('gvc-his-mask');
        if (hisBtn && hisMask) hisBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (setPanel) setPanel.classList.remove('gvc-set-on');
            if (hisMask.classList.contains('gvc-his-on')) closeHistoryModal();
            else openHistoryModal();
        });
        if (hisMask) hisMask.addEventListener('click', function (e) {
            if (e.target === hisMask) closeHistoryModal();
        });
        var hisClose = document.getElementById('gvc-his-close');
        if (hisClose) hisClose.addEventListener('click', function (e) {
            e.stopPropagation();
            closeHistoryModal();
        });

        /* 发起前邀请好友弹窗 */
        var invMask = document.getElementById('gvc-invite-mask');
        var invList = document.getElementById('gvc-inv-list');
        var invCancel = document.getElementById('gvc-inv-cancel');
        var invGo = document.getElementById('gvc-inv-go');
        if (invMask) invMask.addEventListener('click', function (e) {
            if (e.target === invMask) closeInvitePicker(true);
        });
        if (invList) invList.addEventListener('click', function (e) {
            var row = e.target && e.target.closest ? e.target.closest('.gvc-inv-row') : null;
            if (!row || !invList.contains(row)) return;
            var id = row.getAttribute('data-inv-id');
            if (!id) return;
            state.pickerSelected[id] = !state.pickerSelected[id];
            row.classList.toggle('gvc-inv-picked', !!state.pickerSelected[id]);
            updateInviteGoBtn();
        });
        if (invCancel) invCancel.addEventListener('click', function () { closeInvitePicker(true); });
        if (invGo) invGo.addEventListener('click', function () {
            var group = currentGroup();
            var ids = selectedInviteIds();
            if (!group || !ids.length) return;
            closeInvitePicker(false);
            beginCall(group, ids);
        });

        var setAuto = document.getElementById('gvc-set-auto');
        if (setAuto) setAuto.addEventListener('click', function () {
            state.autoVoice = !state.autoVoice;
            refreshAutoUi();
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onAutoVoiceChange)
                window.GroupVoiceCallBridge.onAutoVoiceChange(state.autoVoice);
            log(state.autoVoice ? '自动语音已开启' : '自动语音已关闭');
        });

        var setObserver = document.getElementById('gvc-set-observer');
        if (setObserver) setObserver.addEventListener('click', function () {
            var on = !state.observer;
            state.observer = on;
            if (on) {
                state.observerPrevMuted = state.muted;
                if (!state.muted) {
                    state.muted = true;
                    refreshMicUi();
                    if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onMicToggle)
                        window.GroupVoiceCallBridge.onMicToggle(false);
                }
            } else if (!state.observerPrevMuted) {
                state.muted = false;
                refreshMicUi();
                if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onMicToggle)
                    window.GroupVoiceCallBridge.onMicToggle(true);
            }
            refreshObserverUi();
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onObserverChange)
                window.GroupVoiceCallBridge.onObserverChange(on);
        });

        var setInput = document.getElementById('gvc-set-input');
        if (setInput) setInput.addEventListener('click', function () {
            state.showInput = !state.showInput;
            refreshInputUi();
        });

        var speakerBtn = document.getElementById('gvc-speaker-btn');
        if (speakerBtn) speakerBtn.addEventListener('click', function () {
            state.autoVoice = !state.autoVoice;
            refreshAutoUi();
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onAutoVoiceChange)
                window.GroupVoiceCallBridge.onAutoVoiceChange(state.autoVoice);
        });

        var inputToggle = document.getElementById('gvc-input-toggle');
        if (inputToggle) inputToggle.addEventListener('click', function () {
            state.showInput = !state.showInput;
            refreshInputUi();
            if (state.showInput) {
                var inp = document.getElementById('gvc-input');
                if (inp) setTimeout(function () { try { inp.focus(); } catch (e) { /* 忽略 */ } }, 30);
            }
        });

        var input = document.getElementById('gvc-input');
        var send = document.getElementById('gvc-send');
        function doSend() {
            if (!input) return;
            var text = input.value.trim();
            if (!text) return;
            input.value = '';
            if (state.observer) exitObserverForUser(false);
            bubble('', text);
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onUserText)
                window.GroupVoiceCallBridge.onUserText(text);
        }
        if (send) send.addEventListener('click', doSend);
        if (input) input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); doSend(); }
        });
    }

    /* 群聊通话记录详情弹窗 */
    var activeRecordModal = null;

    function findGroupById(groupId) {
        if (typeof db === 'undefined' || !db) return null;
        return (db.groups || []).find(function (g) { return g && g.id === groupId; }) || null;
    }

    function findCallRecord(group, recordId) {
        if (!group || !recordId) return null;
        return (group.callHistory || []).find(function (r) { return r && r.id === recordId; }) || null;
    }

    function ensureRecordModal() {
        if (document.getElementById(RECORD_MODAL_ID)) return;
        var modal = document.createElement('div');
        modal.id = RECORD_MODAL_ID;
        modal.innerHTML =
            '<div class="gvc-rsheet">' +
            '<div class="gvc-rhead"><span class="gvc-rtitle">群语音通话</span><button type="button" class="gvc-rclose" aria-label="关闭">×</button></div>' +
            '<div class="gvc-rbody" id="gvc-rbody"></div>' +
            '</div>';
        document.body.appendChild(modal);
        modal.addEventListener('click', function (e) {
            if (e.target === modal) closeRecordModal();
        });
        var close = modal.querySelector('.gvc-rclose');
        if (close) close.addEventListener('click', closeRecordModal);
    }

    function closeRecordModal() {
        var modal = document.getElementById(RECORD_MODAL_ID);
        if (modal) modal.classList.remove('gvc-rm-on');
        activeRecordModal = null;
    }

    function parseContextLine(h, myName) {
        if (!h) return { speaker: '', text: '' };
        if (h.role === 'user') return { speaker: myName || '我', text: String(h.content || '') };
        var raw = String(h.content || '');
        var m = raw.match(/^\[([^：:\[\]]{1,30}?)的消息[：:]\s*([\s\S]*)\]$/);
        if (m) return { speaker: m[1], text: m[2] };
        return { speaker: '成员', text: raw };
    }

    function fillRecordModal() {
        if (!activeRecordModal) return;
        var group = findGroupById(activeRecordModal.groupId);
        var rec = findCallRecord(group, activeRecordModal.recordId);
        var body = document.getElementById('gvc-rbody');
        if (!group || !rec || !body) { closeRecordModal(); return; }
        var myName = (group.me && group.me.nickname) || (typeof db !== 'undefined' && db && db.myName) || '我';
        body.innerHTML = '';

        var meta = document.createElement('div');
        meta.className = 'gvc-rmeta';
        meta.textContent = fmtRecordDate(rec.startTime) + ' · ' + fmtCallDuration(rec.duration) + ' · 群语音通话';
        body.appendChild(meta);

        var hasContext = Array.isArray(rec.context) && rec.context.length > 0;
        if (rec.summary || hasContext || rec.summaryStatus === 'pending') {
            var sumCard = document.createElement('div');
            sumCard.className = 'gvc-rcard';
            var sumLabel = document.createElement('div');
            sumLabel.className = 'gvc-rlabel';
            sumLabel.textContent = '通话总结';
            sumCard.appendChild(sumLabel);
            if (rec.summary) {
                var sumText = document.createElement('div');
                sumText.className = 'gvc-rtext';
                sumText.textContent = rec.summary;
                sumCard.appendChild(sumText);
            } else if (rec.summaryStatus === 'pending') {
                var pendingText = document.createElement('div');
                pendingText.className = 'gvc-rtext';
                pendingText.textContent = '正在生成通话总结…';
                sumCard.appendChild(pendingText);
            } else {
                var genBtn = document.createElement('button');
                genBtn.type = 'button';
                genBtn.className = 'gvc-rgen';
                genBtn.textContent = '生成总结';
                genBtn.addEventListener('click', async function () {
                    if (genBtn.disabled) return;
                    genBtn.disabled = true;
                    genBtn.textContent = '生成中...';
                    var summary = null;
                    try {
                        if (typeof window.generateGroupCallSummary === 'function') {
                            summary = await window.generateGroupCallSummary(group, rec.context);
                        }
                    } catch (e) { summary = null; }
                    if (summary) applyRecordSummary(group.id, rec.id, summary);
                    else if (genBtn.isConnected) { genBtn.disabled = false; genBtn.textContent = '生成总结'; if (typeof showToast === 'function') showToast('生成失败，请重试'); }
                });
                sumCard.appendChild(genBtn);
            }
            body.appendChild(sumCard);
        }

        var logCard = document.createElement('div');
        logCard.className = 'gvc-rcard';
        var logLabel = document.createElement('div');
        logLabel.className = 'gvc-rlabel';
        logLabel.textContent = '通话记录';
        logCard.appendChild(logLabel);
        if (hasContext) {
            rec.context.forEach(function (h) {
                var line = parseContextLine(h, myName);
                var row = document.createElement('div');
                row.className = 'gvc-rline';
                var sp = document.createElement('div');
                sp.className = 'gvc-rspeaker';
                sp.textContent = line.speaker;
                var msg = document.createElement('div');
                msg.className = 'gvc-rmsg';
                msg.textContent = line.text;
                row.appendChild(sp);
                row.appendChild(msg);
                logCard.appendChild(row);
            });
        } else {
            var empty = document.createElement('div');
            empty.className = 'gvc-rtext';
            empty.textContent = '无详细对话记录';
            logCard.appendChild(empty);
        }
        body.appendChild(logCard);
    }

    function showRecordDetail(groupId, recordId) {
        ensureScene();
        ensureRecordModal();
        var group = findGroupById(groupId);
        var rec = findCallRecord(group, recordId);
        if (!group || !rec) {
            if (typeof showToast === 'function') showToast('通话记录不存在');
            return;
        }
        activeRecordModal = { groupId: groupId, recordId: recordId };
        fillRecordModal();
        var modal = document.getElementById(RECORD_MODAL_ID);
        if (modal) modal.classList.add('gvc-rm-on');
    }

    function applyRecordSummary(groupId, recordId, summary) {
        var group = findGroupById(groupId);
        var rec = findCallRecord(group, recordId);
        if (!group || !rec) return;
        if (summary) {
            rec.summary = String(summary).trim();
            rec.summaryStatus = 'done';
        } else if (!rec.summary) {
            rec.summaryStatus = 'failed';
        }
        var msg = (group.history || []).find(function (m) { return m && m.groupVoiceLog && m.callRecordId === recordId; });
        if (msg) {
            var dur = fmtCallDuration(rec.duration);
            msg.callDuration = dur;
            msg.content = rec.summary
                ? '[群语音通话记录：' + fmtRecordDate(rec.startTime) + '；' + dur + '；' + rec.summary + ']'
                : '[群语音通话已结束：' + fmtRecordDate(rec.startTime) + '；' + dur + '；点击查看通话记录]';
        }
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* 忽略 */ } }
        if (typeof currentChatType !== 'undefined' && currentChatType === 'group'
            && typeof currentChatId !== 'undefined' && currentChatId === group.id
            && typeof renderMessages === 'function') {
            try { renderMessages(false, false); } catch (e) { /* 忽略 */ }
        }
        if (activeRecordModal && activeRecordModal.groupId === groupId && activeRecordModal.recordId === recordId) {
            fillRecordModal();
        }
    }

    function beginCall(group, memberIds) {
        if (!group) return;
        ensureScene();
        clearRingTimers();
        closeHistoryModal();
        closeInvitePicker(false);
        state.active = true;
        state.groupId = group.id;
        state.seconds = 0;
        state.muted = (group.groupUserVoiceEnabled === false); // 按「我的语音」设置决定进通话时是否开麦
        state.speakingId = null;
        state.memberStates = {};
        state.memberSay = {};
        state.callMessages = [];
        state.minimized = false;
        state.connecting = false;
        state.observer = false;
        state.observerPrevMuted = state.muted;
        state.showInput = false;
        state.autoVoice = !!(group.groupAutoVoice);
        var allMembers = (group.members || []).filter(function (m) { return m && m.id; });
        if (Array.isArray(memberIds)) {
            var allow = {};
            memberIds.forEach(function (id) { allow[id] = true; });
            state.invitedIds = allMembers.filter(function (m) { return !!allow[m.id]; }).map(function (m) { return m.id; });
        } else {
            state.invitedIds = allMembers.map(function (m) { return m.id; });
        }
        var scene = document.getElementById(SCENE_ID);
        if (scene) scene.classList.add('gvc-on');
        applyVoiceBg();
        var ring = document.getElementById('gvc-ring');
        if (ring) ring.classList.remove('gvc-ring-on');
        var live = document.getElementById('gvc-live');
        if (live) live.classList.remove('gvc-live-on');
        var float = document.getElementById(FLOAT_ID);
        if (float) {
            float.classList.remove('gvc-float-on');
            float.style.left = ''; float.style.top = '';
            float.style.right = ''; float.style.bottom = '';
        }
        refreshFloatAvatar();
        var title = document.getElementById('gvc-title');
        if (title) title.textContent = group.name || '群语音通话';
        var timer = document.getElementById('gvc-timer');
        if (timer) timer.textContent = '00:00';
        var logBox = document.getElementById('gvc-log');
        if (logBox) logBox.innerHTML = '';
        var bubBox = document.getElementById('gvc-bubbles');
        if (bubBox) bubBox.innerHTML = '';
        refreshAutoUi();
        refreshObserverUi();
        refreshMicUi();
        refreshInputUi();
        if (state.timer) { clearInterval(state.timer); state.timer = null; }
        startRinging(group);
    }

    var GroupVoiceCall = {
        open: function (options) {
            var group = currentGroup();
            if (!group) {
                if (typeof showToast === 'function') showToast('群语音通话仅限群聊使用');
                return;
            }
            if (state.active) {
                if (state.minimized) GroupVoiceCall.restore();
                return;
            }
            var ids = (options && Array.isArray(options.memberIds)) ? options.memberIds.slice() : null;
            beginCall(group, ids);
        },

        /* 发起通话前先选邀请哪些好友；确认后调用 beginCall 只带被邀请的成员 */
        openInvitePicker: function () {
            var group = currentGroup();
            if (!group) {
                if (typeof showToast === 'function') showToast('群语音通话仅限群聊使用');
                return;
            }
            if (state.active) {
                if (state.minimized) GroupVoiceCall.restore();
                return;
            }
            ensureScene();
            clearRingTimers();
            closeHistoryModal();
            var setPanel = document.getElementById('gvc-setpanel');
            if (setPanel) setPanel.classList.remove('gvc-set-on');
            var scene = document.getElementById(SCENE_ID);
            if (scene) {
                scene.classList.add('gvc-on');
                scene.classList.add('gvc-picking');
            }
            applyVoiceBg();
            var ring = document.getElementById('gvc-ring');
            if (ring) ring.classList.remove('gvc-ring-on');
            var live = document.getElementById('gvc-live');
            if (live) live.classList.remove('gvc-live-on');
            var float = document.getElementById(FLOAT_ID);
            if (float) float.classList.remove('gvc-float-on');
            state.pickerOpen = true;
            state.pickerSelected = {};
            invitableMembers().forEach(function (m) { state.pickerSelected[m.id] = true; });
            renderInvitePicker();
            var mask = document.getElementById('gvc-invite-mask');
            if (mask) {
                mask.classList.add('gvc-inv-on');
                mask.setAttribute('aria-hidden', 'false');
            }
        },

        minimize: function () {
            if (!state.active || state.minimized) return;
            state.minimized = true;
            closeHistoryModal();
            var scene = document.getElementById(SCENE_ID);
            if (scene) scene.classList.remove('gvc-on');
            refreshFloatAvatar();
            var ft = document.getElementById('gvc-float-timer');
            if (ft) ft.textContent = fmtTime(state.seconds);
            var float = document.getElementById(FLOAT_ID);
            if (float) float.classList.add('gvc-float-on');
        },

        restore: function () {
            if (!state.active || !state.minimized) return;
            state.minimized = false;
            var float = document.getElementById(FLOAT_ID);
            if (float) float.classList.remove('gvc-float-on');
            var scene = document.getElementById(SCENE_ID);
            if (scene) scene.classList.add('gvc-on');
            applyVoiceBg();
        },

        close: function () {
            if (!state.active) return;
            var wasConnecting = state.connecting;
            state.active = false;
            state.connecting = false;
            state.minimized = false;
            clearRingTimers();
            closeHistoryModal();
            closeInvitePicker(false);
            if (state.timer) { clearInterval(state.timer); state.timer = null; }
            var scene = document.getElementById(SCENE_ID);
            if (scene) scene.classList.remove('gvc-on');
            var float = document.getElementById(FLOAT_ID);
            if (float) float.classList.remove('gvc-float-on');
            if (!wasConnecting) log('通话结束 ' + fmtTime(state.seconds));
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onClose) {
                window.GroupVoiceCallBridge.onClose({ duration: state.seconds, groupId: state.groupId, connected: !wasConnecting });
            }
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onAbort)
                window.GroupVoiceCallBridge.onAbort();
            state.groupId = null;
            state.callMessages = [];
            state.invitedIds = null;
        },

        isActive: function () { return state.active; },
        isConnecting: function () { return state.connecting; },
        isMinimized: function () { return state.minimized; },
        isAutoVoice: function () { return state.autoVoice; },
        isObserver: function () { return !!state.observer; },
        exitObserver: exitObserverForUser,
        isMuted: function () { return state.muted; },
        isMicOn: function () { return !state.muted; },
        log: log,
        bubble: bubble,
        setMemberState: setMemberState,
        showRecordDetail: showRecordDetail,
        applyRecordSummary: applyRecordSummary,
        getInvitedIds: function () { return Array.isArray(state.invitedIds) ? state.invitedIds.slice() : null; },
        getCallMessages: function () { return (state.callMessages || []).map(function (m) { return { name: m.name, text: m.text, mine: m.mine }; }); },
        isPickerOpen: function () { return !!state.pickerOpen; },
        getMembers: function () {
            var group = currentGroup();
            return group && group.id === state.groupId ? (group.members || []) : [];
        },
        getGroup: function () {
            var group = currentGroup();
            return group && group.id === state.groupId ? group : null;
        }
    };

    window.GroupVoiceCall = GroupVoiceCall;
})();
