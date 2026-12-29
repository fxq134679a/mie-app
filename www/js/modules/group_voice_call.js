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
    var state = {
        active: false,
        groupId: null,
        seconds: 0,
        timer: null,
        muted: false,         // false = 麦克风开启（我的语音开）
        autoVoice: false,     // 运行时自动语音开关（进通话时读群设置 groupAutoVoice）
        speakingId: null,
        minimized: false,
        connecting: false,    // 正在呼叫（逐个接通）阶段
        ringTimers: [],
        showInput: true,      // 是否显示输入框
        memberStates: {}      // memberId -> 'idle' | 'speaking' | 'listening'
    };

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

    function css() {
        return [
            '#' + SCENE_ID + '{position:fixed;inset:0;z-index:20020;display:none;flex-direction:column;background:#fbf7fb;color:#4c3f46;font-family:inherit;}',
            '#' + SCENE_ID + '.gvc-on{display:flex;}',
            '#' + SCENE_ID + ' *{box-sizing:border-box;}',
            '#' + SCENE_ID + ' .gvc-top{display:flex;align-items:center;justify-content:space-between;padding:calc(env(safe-area-inset-top) + 12px) 16px 10px;flex:none;}',
            '#' + SCENE_ID + ' .gvc-close,#gvc-scene .gvc-mini,#gvc-scene .gvc-settings{width:36px;height:36px;border-radius:50%;border:none;background:rgba(0,0,0,.05);display:flex;align-items:center;justify-content:center;cursor:pointer;}',
            '#' + SCENE_ID + ' .gvc-mini{margin-left:8px;}',
            '#' + SCENE_ID + ' .gvc-title{font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;}',
            '#' + SCENE_ID + ' .gvc-timer{font-size:calc(13px * var(--app-font-scale, 1));color:#b08aa0;}',
            '#' + SCENE_ID + ' .gvc-body{flex:1;overflow-y:auto;min-height:0;padding:6px 16px;}',
            '#' + SCENE_ID + ' .gvc-members{display:flex;flex-wrap:wrap;gap:12px 10px;justify-content:center;}',
            '#' + SCENE_ID + ' .gvc-member{display:flex;flex-direction:column;align-items:center;gap:6px;width:64px;}',
            '#' + SCENE_ID + ' .gvc-ava{width:58px;height:58px;border-radius:50%;object-fit:cover;border:3px solid transparent;transition:border-color .2s,transform .2s,opacity .2s;}',
            '#' + SCENE_ID + ' .gvc-member.gvc-speaking .gvc-ava{border-color:#ff9ec4;transform:scale(1.06);}',
            '#' + SCENE_ID + ' .gvc-member.gvc-listening .gvc-ava{border-color:#cfe6ff;}',
            '#' + SCENE_ID + ' .gvc-name{font-size:calc(12px * var(--app-font-scale, 1));color:#7a6a74;max-width:62px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;}',
            '#' + SCENE_ID + ' .gvc-bubbles{margin-top:16px;display:flex;flex-direction:column;gap:10px;}',
            '#' + SCENE_ID + ' .gvc-bub{display:flex;gap:8px;align-items:flex-start;}',
            '#' + SCENE_ID + ' .gvc-bub.me{flex-direction:row-reverse;}',
            '#' + SCENE_ID + ' .gvc-bub-ava{width:30px;height:30px;border-radius:50%;object-fit:cover;flex:none;}',
            '#' + SCENE_ID + ' .gvc-bub-body{max-width:78%;}',
            '#' + SCENE_ID + ' .gvc-bub-name{font-size:calc(11px * var(--app-font-scale, 1));color:#b08aa0;margin:0 0 3px 4px;}',
            '#' + SCENE_ID + ' .gvc-bub.me .gvc-bub-name{text-align:right;margin-right:4px;}',
            '#' + SCENE_ID + ' .gvc-bub-text{display:inline-block;background:#fff;border-radius:14px;padding:9px 13px;font-size:calc(13px * var(--app-font-scale, 1));line-height:1.6;box-shadow:0 2px 8px rgba(160,120,150,.1);}',
            '#' + SCENE_ID + ' .gvc-bub.me .gvc-bub-text{background:#ffd9e8;}',
            '#' + SCENE_ID + ' .gvc-bottom{flex:none;padding:10px 16px calc(env(safe-area-inset-bottom) + 14px);}',
            '#' + SCENE_ID + ' .gvc-input-row{display:flex;gap:8px;align-items:center;margin-bottom:10px;}',
            '#' + SCENE_ID + ' .gvc-input-row.gvc-hidden{display:none;}',
            '#' + SCENE_ID + ' .gvc-input{flex:1;height:42px;border-radius:21px;border:1px solid #ecdbe6;background:#fff;padding:0 16px;font-size:calc(14px * var(--app-font-scale, 1));outline:none;color:#4c3f46;}',
            '#' + SCENE_ID + ' .gvc-send{height:42px;padding:0 18px;border-radius:21px;border:none;background:#ff9ec4;color:#fff;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;cursor:pointer;}',
            '#' + SCENE_ID + ' .gvc-ctrls{display:flex;justify-content:center;gap:22px;}',
            '#' + SCENE_ID + ' .gvc-ctl{display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;}',
            '#' + SCENE_ID + ' .gvc-ctl-ico{width:50px;height:50px;border-radius:50%;background:#fff;box-shadow:0 3px 12px rgba(160,120,150,.18);display:flex;align-items:center;justify-content:center;}',
            '#' + SCENE_ID + ' .gvc-ctl.gvc-off .gvc-ctl-ico{background:#f3d9e5;color:#c08aa6;}',
            '#' + SCENE_ID + ' .gvc-ctl.gvc-end .gvc-ctl-ico{background:#ff6b81;color:#fff;transform:rotate(135deg);}',
            '#' + SCENE_ID + ' .gvc-ctl-label{font-size:calc(11px * var(--app-font-scale, 1));color:#9a8993;}',
            '#' + SCENE_ID + ' .gvc-log{max-height:88px;overflow-y:auto;margin:14px 0 0;font-size:calc(11px * var(--app-font-scale, 1));color:#b3a3ad;line-height:1.7;}',
            '#' + SCENE_ID + ' .gvc-log div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '#' + SCENE_ID + ' .gvc-top-mid{display:flex;flex-direction:column;align-items:center;gap:2px;}',
            '#' + SCENE_ID + ' .gvc-top-left{display:flex;align-items:center;}',
            '#' + SCENE_ID + ' .gvc-top-right{display:flex;align-items:center;}',
            /* 右上角设置面板 */
            '#' + SCENE_ID + ' .gvc-setpanel{position:absolute;top:calc(env(safe-area-inset-top) + 54px);right:14px;z-index:5;width:210px;background:#fff;border-radius:14px;box-shadow:0 6px 24px rgba(160,120,150,.22);padding:8px 4px;display:none;}',
            '#' + SCENE_ID + ' .gvc-setpanel.gvc-set-on{display:block;}',
            '#' + SCENE_ID + ' .gvc-set-row{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;font-size:calc(13px * var(--app-font-scale, 1));color:#6b5c65;cursor:pointer;}',
            '#' + SCENE_ID + ' .gvc-set-switch{width:38px;height:22px;border-radius:11px;background:#ddd;position:relative;transition:background .2s;flex:none;}',
            '#' + SCENE_ID + ' .gvc-set-switch.on{background:#ff9ec4;}',
            '#' + SCENE_ID + ' .gvc-set-switch::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .2s;}',
            '#' + SCENE_ID + ' .gvc-set-switch.on::after{transform:translateX(16px);}',
            /* 呼叫过渡页（逐个接通） */
            '#' + SCENE_ID + ' .gvc-ring{flex:1;display:none;flex-direction:column;align-items:center;justify-content:center;gap:28px;padding:24px;}',
            '#' + SCENE_ID + ' .gvc-ring.gvc-ring-on{display:flex;}',
            '#' + SCENE_ID + ' .gvc-ring-title{font-size:calc(18px * var(--app-font-scale, 1));font-weight:600;color:#4c3f46;}',
            '#' + SCENE_ID + ' .gvc-ring-sub{font-size:calc(13px * var(--app-font-scale, 1));color:#b08aa0;margin-top:-18px;}',
            '#' + SCENE_ID + ' .gvc-ring-members{display:flex;flex-wrap:wrap;gap:18px 16px;justify-content:center;max-width:340px;}',
            '#' + SCENE_ID + ' .gvc-ring-member{display:flex;flex-direction:column;align-items:center;gap:8px;width:64px;opacity:.45;transform:scale(.9);transition:opacity .35s,transform .35s;}',
            '#' + SCENE_ID + ' .gvc-ring-member.gvc-connected{opacity:1;transform:scale(1);}',
            '#' + SCENE_ID + ' .gvc-ring-ava{width:58px;height:58px;border-radius:50%;object-fit:cover;border:3px solid #eee;}',
            '#' + SCENE_ID + ' .gvc-ring-member.gvc-connected .gvc-ring-ava{border-color:#ff9ec4;}',
            '#' + SCENE_ID + ' .gvc-ring-name{font-size:calc(12px * var(--app-font-scale, 1));color:#7a6a74;max-width:62px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
            '#' + SCENE_ID + ' .gvc-ring-hangup{width:56px;height:56px;border-radius:50%;border:none;background:#ff6b81;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;margin-top:12px;}',
            /* 接通后进的正式区 */
            '#' + SCENE_ID + ' .gvc-live{flex:1;display:none;flex-direction:column;min-height:0;}',
            '#' + SCENE_ID + ' .gvc-live.gvc-live-on{display:flex;}',
            /* 悬浮球 */
            '#' + FLOAT_ID + '{position:fixed;right:16px;bottom:calc(env(safe-area-inset-bottom) + 92px);z-index:20019;width:64px;height:64px;border-radius:50%;background:#ffd9e8;border:3px solid #fff;box-shadow:0 6px 20px rgba(160,90,130,.35);display:none;align-items:center;justify-content:center;cursor:pointer;touch-action:none;overflow:visible;}',
            '#' + FLOAT_ID + '.gvc-float-on{display:flex;}',
            '#' + FLOAT_ID + ' img{width:100%;height:100%;border-radius:50%;object-fit:cover;pointer-events:none;}',
            '#' + FLOAT_ID + ' .gvc-float-timer{position:absolute;bottom:-8px;left:50%;transform:translateX(-50%);background:#ff6b9d;color:#fff;font-size:calc(10px * var(--app-font-scale, 1));font-weight:600;padding:2px 8px;border-radius:10px;white-space:nowrap;pointer-events:none;}',
            '#' + FLOAT_ID + ' .gvc-float-end{position:absolute;top:-6px;right:-6px;width:22px;height:22px;border-radius:50%;background:#ff6b81;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:calc(14px * var(--app-font-scale, 1));line-height:1;pointer-events:auto;}'
        ].join('');
    }

    function sceneHtml() {
        return [
            '<div class="gvc-top">',
            '  <div class="gvc-top-left">',
            '    <button class="gvc-close" id="gvc-close-btn" aria-label="退出"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>',
            '    <button class="gvc-mini" id="gvc-mini-btn" aria-label="最小化"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h14"/></svg></button>',
            '  </div>',
            '  <div class="gvc-top-mid">',
            '    <span class="gvc-title" id="gvc-title">群语音通话</span>',
            '    <span class="gvc-timer" id="gvc-timer">00:00</span>',
            '  </div>',
            '  <div class="gvc-top-right">',
            '    <button class="gvc-settings" id="gvc-settings-btn" aria-label="设置"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M19.14 12.94a7.07 7.07 0 0 0 .05-.94 7.07 7.07 0 0 0-.05-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54a7.03 7.03 0 0 0-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.74 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .6.22l2.39-.96a7.03 7.03 0 0 0 1.63.94l.36 2.54a.5.5 0 0 0 .5.42h3.84a.5.5 0 0 0 .5-.42l.36-2.54a7.03 7.03 0 0 0 1.63-.94l2.39.96a.5.5 0 0 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.04-1.58zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg></button>',
            '  </div>',
            '</div>',
            '<div class="gvc-setpanel" id="gvc-setpanel">',
            '  <div class="gvc-set-row" id="gvc-set-auto"><span>自动语音</span><span class="gvc-set-switch" id="gvc-switch-auto"></span></div>',
            '  <div class="gvc-set-row" id="gvc-set-input"><span>显示输入框</span><span class="gvc-set-switch" id="gvc-switch-input"></span></div>',
            '</div>',
            /* 呼叫中：成员横排逐个接通 */
            '<div class="gvc-ring" id="gvc-ring">',
            '  <div class="gvc-ring-title" id="gvc-ring-title">正在呼叫…</div>',
            '  <div class="gvc-ring-sub" id="gvc-ring-sub">等待成员接通</div>',
            '  <div class="gvc-ring-members" id="gvc-ring-members"></div>',
            '  <button class="gvc-ring-hangup" id="gvc-ring-hangup" aria-label="取消"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24 11.4 11.4 0 0 0 2.45.32 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 .85.11 1.68.32 2.45a1 1 0 0 1-.24 1.02l-1.96 2.32z"/></svg></button>',
            '</div>',
            /* 接通后正式通话区 */
            '<div class="gvc-live" id="gvc-live">',
            '  <div class="gvc-body">',
            '    <div class="gvc-members" id="gvc-members"></div>',
            '    <div class="gvc-bubbles" id="gvc-bubbles"></div>',
            '    <div class="gvc-log" id="gvc-log"></div>',
            '  </div>',
            '  <div class="gvc-bottom">',
            '    <div class="gvc-input-row" id="gvc-input-row">',
            '      <input class="gvc-input" id="gvc-input" placeholder="输入你想说的话..." autocomplete="off">',
            '      <button class="gvc-send" id="gvc-send">发送</button>',
            '    </div>',
            '    <div class="gvc-ctrls">',
            '      <div class="gvc-ctl" id="gvc-mute-btn"><div class="gvc-ctl-ico"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3z"/><path d="M18 11a1 1 0 0 0-2 0 4 4 0 0 1-8 0 1 1 0 0 0-2 0 6 6 0 0 0 5 5.9V21h2v-4.1A6 6 0 0 0 18 11z"/></svg></div><span class="gvc-ctl-label" id="gvc-mute-label">麦克风</span></div>',
            '      <div class="gvc-ctl gvc-end" id="gvc-end-btn"><div class="gvc-ctl-ico"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24 11.4 11.4 0 0 0 2.45.32 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 .85.11 1.68.32 2.45a1 1 0 0 1-.24 1.02l-1.96 2.32z"/></svg></div><span class="gvc-ctl-label">结束</span></div>',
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
            '<span class="gvc-float-timer" id="gvc-float-timer">00:00</span>' +
            '<span class="gvc-float-end" id="gvc-float-end" aria-label="结束">×</span>';
        document.body.appendChild(float);
        bindFloat();
        bind();
    }

    /* 悬浮球：点击恢复，拖到任意位置，点 × 结束通话 */
    function bindFloat() {
        var float = document.getElementById(FLOAT_ID);
        if (!float || float.dataset.bound === '1') return;
        float.dataset.bound = '1';
        var dragged = false, sx = 0, sy = 0, ox = 0, oy = 0;

        function onStart(e) {
            if (e.target && e.target.id === 'gvc-float-end') return;
            var p = e.touches ? e.touches[0] : e;
            dragged = false; sx = p.clientX; sy = p.clientY;
            var r = float.getBoundingClientRect();
            ox = r.left; oy = r.top;
            float.style.left = ox + 'px'; float.style.top = oy + 'px';
            float.style.right = 'auto'; float.style.bottom = 'auto';
        }
        function onMove(e) {
            if (!sx && !ox && ox !== 0) return;
            var p = e.touches ? e.touches[0] : e;
            var dx = p.clientX - sx, dy = p.clientY - sy;
            if (Math.abs(dx) + Math.abs(dy) > 6) dragged = true;
            if (!dragged) return;
            if (e.cancelable) e.preventDefault();
            float.style.left = Math.max(0, Math.min(window.innerWidth - 64, ox + dx)) + 'px';
            float.style.top = Math.max(0, Math.min(window.innerHeight - 64, oy + dy)) + 'px';
        }
        function onEnd() {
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

    function memberList() {
        var group = currentGroup();
        if (!group) return [];
        var arr = (group.members || []).map(function (m) {
            return { id: m.id, name: m.groupNickname || m.realName, avatar: m.avatar };
        });
        var me = '我';
        if (db && db.myName) me = db.myName;
        if (group.me && group.me.nickname) me = group.me.nickname;
        arr.push({ id: '__me__', name: me, avatar: (group.me && group.me.avatar) || '' });
        return arr;
    }

    function renderMembers() {
        var box = document.getElementById('gvc-members');
        if (!box) return;
        box.innerHTML = memberList().map(function (m) {
            var st = state.memberStates[m.id] || 'idle';
            return '<div class="gvc-member ' + (st === 'speaking' ? 'gvc-speaking' : st === 'listening' ? 'gvc-listening' : '') + '" data-mid="' + esc(m.id) + '">' +
                '<img class="gvc-ava" src="' + esc(m.avatar) + '" alt="">' +
                '<span class="gvc-name">' + esc(m.name) + '</span></div>';
        }).join('');
    }

    /* 呼叫页：成员横排，依次错开接通 */
    function renderRing() {
        var box = document.getElementById('gvc-ring-members');
        if (!box) return;
        box.innerHTML = memberList().map(function (m) {
            return '<div class="gvc-ring-member" data-rid="' + esc(m.id) + '">' +
                '<img class="gvc-ring-ava" src="' + esc(m.avatar) + '" alt="">' +
                '<span class="gvc-ring-name">' + esc(m.name) + '</span></div>';
        }).join('');
    }

    function log(text) {
        var box = document.getElementById('gvc-log');
        if (!box) return;
        var row = document.createElement('div');
        row.textContent = esc(text);
        box.appendChild(row);
        box.scrollTop = box.scrollHeight;
    }

    function bubble(name, text, avatar) {
        var box = document.getElementById('gvc-bubbles');
        if (!box) return;
        var mine = !name;
        var row = document.createElement('div');
        row.className = 'gvc-bub' + (mine ? ' me' : '');
        row.innerHTML =
            '<img class="gvc-bub-ava" src="' + esc(avatar || (mine && currentGroup() && currentGroup().me ? currentGroup().me.avatar : '')) + '" alt="">' +
            '<div class="gvc-bub-body">' +
            (mine ? '' : '<div class="gvc-bub-name">' + esc(name) + '</div>') +
            '<div class="gvc-bub-text">' + esc(text) + '</div>' +
            '</div>';
        box.appendChild(row);
        var body = document.querySelector('#' + SCENE_ID + ' .gvc-body');
        if (body) body.scrollTop = body.scrollHeight;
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
    }

    function refreshAutoUi() {
        var setSw = document.getElementById('gvc-switch-auto');
        if (setSw) setSw.classList.toggle('on', state.autoVoice);
        var oldBtn = document.getElementById('gvc-auto-voice-btn');
        if (oldBtn) oldBtn.classList.toggle('on', state.autoVoice);
    }

    function refreshInputUi() {
        var row = document.getElementById('gvc-input-row');
        if (row) row.classList.toggle('gvc-hidden', !state.showInput);
        var setSw = document.getElementById('gvc-switch-input');
        if (setSw) setSw.classList.toggle('on', state.showInput);
    }

    function refreshMicUi() {
        var btn = document.getElementById('gvc-mute-btn');
        var label = document.getElementById('gvc-mute-label');
        if (btn) btn.classList.toggle('gvc-off', state.muted);
        if (label) label.textContent = state.muted ? '已静音' : '麦克风';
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
        if (!img) return;
        var group = currentGroup();
        img.src = (group && group.avatar) || '';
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
        if (title) title.textContent = (group.name || '群聊') + ' 群语音';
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
            window.GroupVoiceCallBridge.onOpen(group);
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
            state.muted = !state.muted;
            refreshMicUi();
            if (typeof window.GroupVoiceCallBridge !== 'undefined') {
                if (window.GroupVoiceCallBridge.onMute)
                    window.GroupVoiceCallBridge.onMute(state.muted);
                if (window.GroupVoiceCallBridge.onMicToggle)
                    window.GroupVoiceCallBridge.onMicToggle(!state.muted);
            }
            log(state.muted ? '已静音' : '麦克风已开启');
        });

        /* 右上角设置面板 */
        var setBtn = document.getElementById('gvc-settings-btn');
        var setPanel = document.getElementById('gvc-setpanel');
        if (setBtn && setPanel) setBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            setPanel.classList.toggle('gvc-set-on');
        });
        if (setPanel) setPanel.addEventListener('click', function (e) { e.stopPropagation(); });
        document.addEventListener('click', function () {
            if (setPanel) setPanel.classList.remove('gvc-set-on');
        });

        var setAuto = document.getElementById('gvc-set-auto');
        if (setAuto) setAuto.addEventListener('click', function () {
            state.autoVoice = !state.autoVoice;
            refreshAutoUi();
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onAutoVoiceChange)
                window.GroupVoiceCallBridge.onAutoVoiceChange(state.autoVoice);
            log(state.autoVoice ? '自动语音已开启' : '自动语音已关闭');
        });

        var setInput = document.getElementById('gvc-set-input');
        if (setInput) setInput.addEventListener('click', function () {
            state.showInput = !state.showInput;
            refreshInputUi();
        });

        var input = document.getElementById('gvc-input');
        var send = document.getElementById('gvc-send');
        function doSend() {
            if (!input) return;
            var text = input.value.trim();
            if (!text) return;
            input.value = '';
            bubble('', text);
            if (typeof window.GroupVoiceCallBridge !== 'undefined' && window.GroupVoiceCallBridge.onUserText)
                window.GroupVoiceCallBridge.onUserText(text);
        }
        if (send) send.addEventListener('click', doSend);
        if (input) input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); doSend(); }
        });
    }

    var GroupVoiceCall = {
        open: function () {
            var group = currentGroup();
            if (!group) {
                if (typeof showToast === 'function') showToast('群语音通话仅限群聊使用');
                return;
            }
            ensureScene();
            clearRingTimers();
            state.active = true;
            state.groupId = group.id;
            state.seconds = 0;
            state.muted = (group.groupUserVoiceEnabled === false); // 按「我的语音」设置决定进通话时是否开麦
            state.speakingId = null;
            state.memberStates = {};
            state.minimized = false;
            state.connecting = false;
            state.autoVoice = !!(group.groupAutoVoice);
            var scene = document.getElementById(SCENE_ID);
            scene.classList.add('gvc-on');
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
            refreshMicUi();
            refreshInputUi();
            if (state.timer) { clearInterval(state.timer); state.timer = null; }
            startRinging(group);
        },

        minimize: function () {
            if (!state.active || state.minimized) return;
            state.minimized = true;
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
        },

        close: function () {
            if (!state.active) return;
            var wasConnecting = state.connecting;
            state.active = false;
            state.connecting = false;
            state.minimized = false;
            clearRingTimers();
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
        },

        isActive: function () { return state.active; },
        isConnecting: function () { return state.connecting; },
        isMinimized: function () { return state.minimized; },
        isAutoVoice: function () { return state.autoVoice; },
        isMuted: function () { return state.muted; },
        isMicOn: function () { return !state.muted; },
        log: log,
        bubble: bubble,
        setMemberState: setMemberState,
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
