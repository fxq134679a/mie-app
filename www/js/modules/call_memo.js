// --- 通话记录（iOS 语音备忘录样式：液态玻璃页，功能集入口 + 页面级入口共用）---
// 每通电话渲染成语音备忘录的录音条：收起态 = 「新录音」+ 日期 + 右侧时长；
// 点击后在该条下方展开：进度条 + 已播/剩余时间 + 声波 / 回退15秒 / 播放 / 前进15秒 / 删除，
// 再往下是通话里说的话（角色发言带名字前缀，我的发言不带）。最近的通话排最前。
// 右上角胶囊可下拉切换角色：聊天页进来默认锁定当前角色，页面级入口默认「全部角色」。
// 渲染进 Shadow DOM：避免泄漏的气泡美化 CSS 污染。
(function () {

    let host = null, root = null;
    let _audio = null, _playingIdx = -1, _playCard = null, _stopSeq = false;
    let _playTimer = 0, _playT0 = 0, _playDur = 0, _playBase = 0, _pendingSeek = null, _playGen = 0, _paused = false, _pauseBase = 0;
    let _actx = null, _srcNode = null, _srcResolve = null, _unlockTag = null, _unlockTimer = 0;
    let _sel = 'all';      // 'all' 或聊天 id
    let _view = [];        // 当前列表数据 [{rec, chat}]

    function ensureRoot() {
        if (!host) {
            host = document.createElement('div');
            host.id = 'call-memo-page';
            document.body.appendChild(host);
        }
        host.style.cssText = 'position:fixed;inset:0;z-index:10100;display:none;pointer-events:none;margin:0;padding:0;border:0;background:transparent;';
        root = host.shadowRoot || host.attachShadow({ mode: 'open' });
        return root;
    }

    function fmtDur(sec) {
        sec = Math.max(0, Math.round(sec || 0));
        return Math.floor(sec / 60) + ':' + (sec % 60).toString().padStart(2, '0');
    }
    /* 网页音频回放：用 WebAudio 锁住手机/PWA 的自动播放限制，并且能准确等一句放完再切下一句 */
    function getAudioCtx() {
        if (_actx && _actx.state !== 'closed') return _actx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { _actx = new AC(); } catch (e) { _actx = null; }
        return _actx;
    }
    function unlockAudio() {
        const ctx = getAudioCtx();
        if (ctx) {
            try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
            try {
                const b = ctx.createBuffer(1, 1, 22050);
                const s = ctx.createBufferSource();
                s.buffer = b; s.connect(ctx.destination); s.start(0);
            } catch (e) {}
        }
        /* 顺带解锁一次 <audio>：iOS 上用户录音 m4a 若不能走 WebAudio 时还能用，
           这里用极短的静音 WAV，只在点击播放这一次手势里触发 */
        try {
            if (!_unlockTag) {
                _unlockTag = new Audio();
                _unlockTag.playsInline = true;
                _unlockTag.setAttribute('playsinline', '');
            }
            _unlockTag.pause();
            _unlockTag.volume = 0.001;
            _unlockTag.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
            const p = _unlockTag.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
            if (_unlockTimer) clearTimeout(_unlockTimer);
            _unlockTimer = setTimeout(() => { _unlockTimer = 0; try { _unlockTag.pause(); _unlockTag.currentTime = 0; } catch (e) {} }, 80);
        } catch (e) {}
        if (window.MinimaxVoice && window.MinimaxVoice.unlockStreamAudio) {
            try { window.MinimaxVoice.unlockStreamAudio(); } catch (e) {}
        }
    }
    function stopSourcePlayback() {
        if (_srcNode) {
            const node = _srcNode;
            _srcNode = null;
            try { node.onended = null; node.stop(); } catch (e) {}
        }
        if (_audio) {
            const a = _audio;
            _audio = null;
            try { a.onended = null; a.onerror = null; a.pause(); } catch (e) {}
            if (a._cmUrl) { try { URL.revokeObjectURL(a._cmUrl); } catch (e) {} }
        }
        if (_srcResolve) {
            const fn = _srcResolve;
            _srcResolve = null;
            try { fn(false); } catch (e) {}
        }
    }
    function playBlobViaTag(blob, gen) {
        return new Promise(resolve => {
            if (!blob || !blob.size || _stopSeq || _playGen !== gen || _paused) return resolve(false);
            let a = null, url = '';
            let done = false;
            const finish = (ok) => {
                if (done) return;
                done = true;
                if (_srcResolve === finish) _srcResolve = null;
                if (_audio === a) _audio = null;
                try { if (a) { a.onended = null; a.onerror = null; a.pause(); } } catch (e) {}
                if (url) { try { URL.revokeObjectURL(url); } catch (e) {} }
                resolve(!!ok);
            };
            try {
                if (_unlockTimer) { clearTimeout(_unlockTimer); _unlockTimer = 0; }
                url = URL.createObjectURL(blob);
                /* 能用点击时解锁过的 <audio> 就复用它，iOS 对异步新建的 Audio 可能不放行 */
                a = _unlockTag || new Audio();
                a.preload = 'auto';
                a.playsInline = true;
                a.setAttribute('playsinline', '');
                a.volume = 1;
                a._cmUrl = url;
                a.src = url;
                _audio = a;
                _srcResolve = finish;
                a.onended = () => finish(true);
                a.onerror = () => finish(false);
                const p = a.play();
                if (p && typeof p.catch === 'function') p.catch(() => finish(false));
            } catch (e) { finish(false); }
        });
    }
    function playBlobAudio(blob, gen) {
        return new Promise(resolve => {
            if (!blob || !blob.size || _stopSeq || _playGen !== gen || _paused) return resolve(false);
            const ctx = getAudioCtx();
            if (!ctx) { playBlobViaTag(blob, gen).then(resolve); return; }
            let done = false, src = null;
            const finish = (ok) => {
                if (done) return;
                done = true;
                if (_srcResolve === finish) _srcResolve = null;
                if (_srcNode === src) _srcNode = null;
                resolve(!!ok);
            };
            blob.arrayBuffer().then(arr => new Promise((res, rej) => {
                try {
                    const p = ctx.decodeAudioData(arr.slice(0), res, rej);
                    if (p && typeof p.then === 'function') p.then(res, rej);
                } catch (e) { rej(e); }
            })).then(buf => {
                if (done) return;
                if (_stopSeq || _playGen !== gen || _paused) return finish(false);
                if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
                src = ctx.createBufferSource();
                src.buffer = buf;
                src.connect(ctx.destination);
                _srcNode = src;
                _srcResolve = finish;
                src.onended = () => finish(true);
                try { src.start(0); } catch (e) { finish(false); }
            }).catch(() => {
                if (done) return;
                playBlobViaTag(blob, gen).then(ok => finish(ok));
            });
        });
    }
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    /* 字体：角色说话用美化 APP 的日记/滤镜字体（按角色覆盖，默认档位兜底）；我说话用「用户字体」 */
    function presetFamily(name) {
        try { return (typeof getPresetFontFamily === 'function') ? (getPresetFontFamily(name) || '') : ''; } catch (e) { return ''; }
    }
    function aiFontFor(chat) {
        if (typeof db === 'undefined') return '';
        const map = (db.journalRoleFonts && typeof db.journalRoleFonts === 'object') ? db.journalRoleFonts : {};
        return presetFamily((chat && chat.id && map[String(chat.id)]) || db.journalFont || '');
    }
    function myFontFamily() {
        if (typeof db === 'undefined') return '';
        return presetFamily(db.userFont || '');
    }
    function allChats() {
        if (typeof db === 'undefined') return [];
        return [].concat(db.characters || [], db.groups || []);
    }
    function findChat(id) {
        return allChats().find(c => c && c.id === id) || null;
    }
    function chatName(c) {
        return c ? (((c.remarkName && c.remarkName.trim()) || c.realName || c.name) || '') : '';
    }
    /* 我的显示名：和聊天页一致，优先我的备注/昵称 */
    function meName(c) {
        if (!c) return '我';
        const a = (c.myRemarkName || '').trim();
        const b = (c.myName || '').trim();
        const d = (c.me && c.me.nickname) ? String(c.me.nickname).trim() : '';
        return a || b || d || '我';
    }
    const FALLBACK_AVA = 'https://i.postimg.cc/1zsGZ85M/Camera_1040g3k831o3b7f1bkq105oaltnigkev8gp3kia8.jpg';
    function chatAva(c) {
        return (c && c.avatar) || FALLBACK_AVA;
    }
    function currentChat() {
        if (typeof currentChatId === 'undefined') return null;
        return findChat(currentChatId);
    }

    /* 汇总所有角色的通话记录，新的在前 */
    function collect() {
        const list = [];
        allChats().forEach(c => {
            (c && Array.isArray(c.callHistory) ? c.callHistory : []).forEach(rec => {
                if (rec) list.push({ rec: rec, chat: c });
            });
        });
        return list.sort((a, b) => (b.rec.startTime || 0) - (a.rec.startTime || 0));
    }

    /* 右上角胶囊 + 下拉角色菜单 */
    function capLabel() {
        if (_sel === 'all') return '全部角色';
        const c = findChat(_sel);
        return chatName(c) || '全部角色';
    }
    function menuHtml() {
        const all = collect();
        const rows = [];
        rows.push(`<button type="button" class="cm-mi${_sel === 'all' ? ' on' : ''}" data-sel="all">`
            + `<span class="cm-mi-n">全部角色</span><span class="cm-mi-c">${all.length}</span>`
            + `<svg class="cm-mi-ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg></button>`);
        allChats().forEach(c => {
            if (!c) return;
            const n = (c.callHistory || []).length;
            rows.push(`<button type="button" class="cm-mi${_sel === c.id ? ' on' : ''}" data-sel="${esc(c.id)}">`
                + `<span class="cm-mi-ava" style="background-image:url('${esc(chatAva(c))}')"></span>`
                + `<span class="cm-mi-n">${esc(chatName(c) || 'TA')}</span><span class="cm-mi-c">${n}</span>`
                + `<svg class="cm-mi-ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg></button>`);
        });
        return rows.join('');
    }

    /* 录音条图标（iOS 语音备忘录风格，全部 SVG） */
    const IC = {
        wave: '<svg viewBox="0 0 24 24" fill="#111"><rect x="2.5" y="10" width="2.2" height="4" rx="1.1"/><rect x="6.7" y="6.5" width="2.2" height="11" rx="1.1"/><rect x="10.9" y="3.5" width="2.2" height="17" rx="1.1"/><rect x="15.1" y="6.5" width="2.2" height="11" rx="1.1"/><rect x="19.3" y="10" width="2.2" height="4" rx="1.1"/></svg>',
        back15: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.6a7.6 7.6 0 1 1-7.35 9.4"/><path d="M4.2 4.3l.5 5.7 5.5-1.3"/><text x="12" y="15.4" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" stroke="none" font-family="-apple-system,sans-serif">15</text></svg>',
        fwd15: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.6a7.6 7.6 0 1 0 7.35 9.4"/><path d="M19.8 4.3l-.5 5.7-5.5-1.3"/><text x="12" y="15.4" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" stroke="none" font-family="-apple-system,sans-serif">15</text></svg>',
        play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.4-6.8c.6-.4.6-1.4 0-1.8L9.6 4.3c-.7-.4-1.6.1-1.6.9z"/></svg>',
        pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5h3.6v15H7zM13.4 4.5H17v15h-3.6z"/></svg>',
        trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 7h16"/><path d="M9.2 7V5.2c0-.7.5-1.2 1.2-1.2h3.2c.7 0 1.2.5 1.2 1.2V7"/><path d="M6.3 7l.8 12.1c.1.9.8 1.6 1.7 1.6h6.4c.9 0 1.6-.7 1.7-1.6L17.7 7"/><path d="M10 11v6M14 11v6"/></svg>',
        chevD: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
        check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>',
        dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
        pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16.8 4.2a2.1 2.1 0 0 1 3 3L8.6 18.4l-4.4 1.2 1.2-4.4z"/><path d="M14.6 6.4l3 3"/></svg>'
    };

    function itemHtml(item, idx) {
        const rec = item.rec;
        const fam = aiFontFor(item.chat);
        const date = new Date(rec.startTime || Date.now());
        const dateStr = `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
        const dur = Math.max(0, Math.round(rec.duration || 0));

        return `<div class="cm-item" data-rec="${idx}">
            <div class="cm-row">
                <div class="cm-meta">
                    <div class="cm-t"${fam ? ` style='font-family:${fam}'` : ''}>${esc(rec.title || '新录音')}</div>
                    <div class="cm-d">${dateStr}</div>
                </div>
                <div class="cm-side">
                    <button type="button" class="cm-more" aria-label="更多">${IC.dots}</button>
                    <div class="cm-dur">${fmtDur(dur)}</div>
                </div>
            </div>
            <div class="cm-x">
                <div class="cm-prog"><i></i></div>
                <div class="cm-times"><span class="t-cur">0:00</span><span class="t-rem">-${fmtDur(dur)}</span></div>
                <div class="cm-cap-line"></div>
                <div class="cm-ctl">
                    <span class="cm-ic cm-wave-ic" aria-label="声波播放页">${IC.wave}</span>
                    <div class="cm-mid">
                        <button type="button" class="cm-b btn-b15" aria-label="回退15秒">${IC.back15}</button>
                        <button type="button" class="cm-b cm-play" aria-label="播放">
                            <span class="ic-play">${IC.play}</span>
                            <span class="ic-pause">${IC.pause}</span>
                        </button>
                        <button type="button" class="cm-b btn-f15" aria-label="前进15秒">${IC.fwd15}</button>
                    </div>
                    <button type="button" class="cm-b cm-del" aria-label="删除">${IC.trash}</button>
                </div>
            </div>
        </div>`;
    }

    function render() {
        const items = collect();
        _view = _sel === 'all' ? items : items.filter(it => it.chat && it.chat.id === _sel);

        const listHtml = _view.length
            ? _view.map((it, i) => itemHtml(it, i)).join('')
            : `<div class="cm-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 10v4"/><path d="M8 7v10"/><path d="M12 4v16"/><path d="M16 7v10"/><path d="M20 10v4"/></svg><p>${_sel === 'all' ? '还没有通话记录' : '和 TA 还没有通话记录'}</p><span>打一通电话，结束后这里就会出现录音条</span></div>`;

        root.innerHTML = [
            '<style>',
            ':host{all:initial;}',
            '.cm-root{position:fixed;inset:0;z-index:10100;display:flex;flex-direction:column;pointer-events:auto;',
            'background:#fff;',
            'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#111;}',
            '.cm-head{flex:none;display:flex;align-items:center;gap:10px;padding:max(10px, env(safe-area-inset-top)) 16px 12px;}',
            '.cm-back{width:36px;height:36px;border:none;border-radius:50%;background:rgba(0,0,0,.08);color:#111;font-size:calc(24px * var(--app-font-scale, 1));line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0 0 3px 0;}',
            '.cm-head-t{flex:1;text-align:center;font-size:calc(17px * var(--app-font-scale, 1));font-weight:600;letter-spacing:.3px;color:#111;}',
            /* 右上角角色胶囊 */
            '.cm-cap{flex:none;height:34px;max-width:132px;padding:0 12px 0 6px;border:1px solid rgba(0,0,0,.14);border-radius:99px;',
            'background:rgba(255,255,255,.65);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:#111;',
            'display:flex;align-items:center;gap:5px;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 4px 12px rgba(0,0,0,.08);}',
            '.cm-cap-ava{width:24px;height:24px;border-radius:50%;background-size:cover;background-position:center;flex:none;',
            'border:1px solid rgba(0,0,0,.15);background-color:rgba(0,0,0,.08);}',
            '.cm-cap-t{font-size:calc(12.5px * var(--app-font-scale, 1));font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:78px;}',
            '.cm-cap svg{width:13px;height:13px;flex:none;opacity:.7;transition:transform .18s ease;}',
            '.cm-cap.open svg{transform:rotate(180deg);}',
            /* 下拉角色菜单 */
            '.cm-menu{position:fixed;top:0;right:12px;z-index:10101;min-width:200px;max-width:260px;max-height:52vh;overflow-y:auto;',
            'border-radius:20px;border:1px solid rgba(0,0,0,.1);background:rgba(250,250,253,.9);',
            '-webkit-backdrop-filter:blur(36px) saturate(180%);backdrop-filter:blur(36px) saturate(180%);',
            'box-shadow:0 22px 60px rgba(0,0,0,.16),inset 0 1px 0 rgba(255,255,255,.8);padding:6px;display:none;}',
            '.cm-menu.show{display:block;animation:cmPop .16s ease;}',
            '@keyframes cmPop{from{opacity:0;transform:translateY(-6px) scale(.97);}to{opacity:1;transform:none;}}',
            '.cm-mi{width:100%;display:flex;align-items:center;gap:9px;padding:9px 10px;border:none;border-radius:14px;',
            'background:transparent;color:#111;cursor:pointer;text-align:left;}',
            '.cm-mi:active{background:rgba(0,0,0,.07);}',
            '.cm-mi.on{background:rgba(0,0,0,.08);}',
            '.cm-mi-ava{width:28px;height:28px;border-radius:50%;background-size:cover;background-position:center;flex:none;',
            'border:1px solid rgba(0,0,0,.15);background-color:rgba(0,0,0,.08);}',
            '.cm-mi-n{flex:1;min-width:0;font-size:calc(13.5px * var(--app-font-scale, 1));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.cm-mi-c{flex:none;font-size:calc(11px * var(--app-font-scale, 1));color:rgba(0,0,0,.45);font-variant-numeric:tabular-nums;}',
            '.cm-mi-ck{flex:none;width:15px;height:15px;color:#111;opacity:0;}',
            '.cm-mi.on .cm-mi-ck{opacity:1;}',
            /* 录音条列表：收起态一行（标题 + 日期 + 右侧时长），细线分隔 */
            '.cm-list{flex:1;overflow-y:auto;padding:2px 18px calc(24px + env(safe-area-inset-bottom,0px));-webkit-overflow-scrolling:touch;}',
            '.cm-item{border-bottom:1px solid rgba(0,0,0,.16);padding:13px 2px 9px;}',
            '.cm-item:last-child{border-bottom:none;}',
            '.cm-row{width:100%;display:flex;align-items:center;gap:12px;border:none;background:transparent;color:#111;',
            'text-align:left;cursor:pointer;padding:4px 0;font-family:inherit;}',
            '.cm-meta{flex:1;min-width:0;}',
            '.cm-t{font-size:calc(16.5px * var(--app-font-scale, 1));font-weight:700;letter-spacing:.2px;color:#111;}',
            '.cm-d{font-size:calc(13px * var(--app-font-scale, 1));color:rgba(0,0,0,.5);margin-top:3px;}',
            /* 右侧：上面三个点，下面录音时长 */
            '.cm-side{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:3px;}',
            '.cm-dur{flex:none;font-size:calc(13px * var(--app-font-scale, 1));color:rgba(0,0,0,.65);font-variant-numeric:tabular-nums;}',
            '.cm-more{border:none;background:transparent;color:rgba(0,0,0,.45);cursor:pointer;padding:2px 0;display:flex;}',
            '.cm-more svg{width:18px;height:18px;}',
            '.cm-more:active{opacity:.55;}',
            /* 展开区：进度条 + 时间 + 控制排 + 对话 */
            '.cm-x{display:none;position:relative;padding:6px 0 10px;}',
            '.cm-item.open .cm-x{display:block;animation:cmSlide .18s ease;}',
            '@keyframes cmSlide{from{opacity:0;transform:translateY(-4px);}to{opacity:1;transform:none;}}',
            '.cm-prog{position:relative;height:4px;border-radius:99px;background:rgba(0,0,0,.14);cursor:pointer;touch-action:none;margin:4px 0;}',
            '.cm-prog::before{content:"";position:absolute;left:0;right:0;top:-8px;bottom:-8px;}',
            '.cm-prog i{display:block;height:100%;width:0%;border-radius:99px;background:#1c1c1e;transition:width .25s linear;pointer-events:none;}',
            '.cm-prog::after{content:"";position:absolute;left:clamp(5px,var(--p,0%),calc(100% - 5px));top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#1c1c1e;pointer-events:none;transition:left .25s linear,transform .15s ease;}',
            '.cm-prog.dragging i{transition:none;}',
            '.cm-prog.dragging::after{transition:none;transform:scale(1.25);}',
            '.cm-times{display:flex;justify-content:space-between;margin-top:7px;font-size:calc(12px * var(--app-font-scale, 1));color:rgba(0,0,0,.5);font-variant-numeric:tabular-nums;}',
            /* 正在播放的那句话：显示在控制排上方，说完即消失 */
            '.cm-cap-line{min-height:22px;margin-top:10px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:calc(13.5px * var(--app-font-scale, 1));}',
            '.cm-cap-line:empty{display:none;}',
            '.cm-cap-line i{flex:none;font-style:normal;font-size:calc(11px * var(--app-font-scale, 1));padding:2px 8px;border-radius:99px;background:rgba(0,0,0,.08);color:rgba(0,0,0,.7);}',
            '.cm-cap-line span{min-width:0;max-width:100%;white-space:pre-wrap;word-break:break-word;text-align:center;color:#1c1c1e;}',
            '.cm-ctl{display:flex;align-items:center;justify-content:space-between;margin-top:12px;padding:0 2px;}',
            '.cm-ic{display:flex;align-items:center;}',
            '.cm-wave-ic svg{width:26px;height:26px;}',
            '.cm-mid{display:flex;align-items:center;gap:26px;}',
            '.cm-b{border:none;background:transparent;color:#111;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center;}',
            '.cm-b svg{width:26px;height:26px;}',
            '.cm-b:active{opacity:.55;}',
            '.cm-play svg{width:34px;height:34px;}',
            '.cm-play .ic-pause{display:none;}',
            '.cm-item.playing .cm-play .ic-play{display:none;}',
            '.cm-item.playing .cm-play .ic-pause{display:block;}',
            '.cm-full.playing .cm-play .ic-play{display:none;}',
            '.cm-full.playing .cm-play .ic-pause{display:block;}',
            '.cm-del{color:#3478f6;}',
            '.cm-list .cm-wave-ic{cursor:pointer;}',
            /* 三个点弹出的小玻璃菜单 */
            '.cm-mini{position:fixed;z-index:10102;min-width:138px;border-radius:14px;border:1px solid rgba(0,0,0,.1);background:rgba(250,250,253,.94);-webkit-backdrop-filter:blur(30px);backdrop-filter:blur(30px);box-shadow:0 14px 40px rgba(0,0,0,.18);padding:4px;pointer-events:auto;}',
            '.cm-mini button{width:100%;border:none;background:transparent;color:#111;font-size:calc(13.5px * var(--app-font-scale, 1));padding:10px 12px;border-radius:10px;cursor:pointer;text-align:left;font-family:inherit;display:flex;align-items:center;gap:8px;}',
            '.cm-mini button:active{background:rgba(0,0,0,.07);}',
            '.cm-mini svg{width:15px;height:15px;flex:none;color:#3478f6;}',
            /* 确认 / 重命名弹窗 */
            '.cm-mask{position:fixed;inset:0;z-index:10110;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;pointer-events:auto;}',
            '.cm-dlg{width:min(78vw,300px);border-radius:22px;background:rgba(250,250,253,.96);-webkit-backdrop-filter:blur(40px);backdrop-filter:blur(40px);box-shadow:0 24px 70px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.8);padding:20px 18px 14px;animation:cmPop .16s ease;}',
            '.cm-dlg-t{font-size:calc(15.5px * var(--app-font-scale, 1));font-weight:700;color:#111;text-align:center;}',
            '.cm-dlg-s{font-size:calc(12.5px * var(--app-font-scale, 1));color:rgba(0,0,0,.55);text-align:center;margin-top:6px;word-break:break-all;}',
            '.cm-dlg input{width:100%;margin-top:14px;border:none;border-radius:12px;background:rgba(0,0,0,.07);padding:11px 12px;font-size:calc(14.5px * var(--app-font-scale, 1));color:#111;font-family:inherit;outline:none;box-sizing:border-box;}',
            '.cm-dlg-btns{display:flex;gap:10px;margin-top:16px;}',
            '.cm-dlg-btns button{flex:1;height:42px;border:none;border-radius:99px;font-size:calc(14.5px * var(--app-font-scale, 1));font-weight:600;cursor:pointer;font-family:inherit;}',
            '.cm-dlg-cancel{background:rgba(0,0,0,.07);color:#111;}',
            '.cm-dlg-ok{background:#111;color:#fff;}',
            '.cm-dlg-ok.danger{background:#ff3b30;}',
            /* 全屏声波播放页（点左下声波图标进入）：标题日期在顶栏，播放条紧随其下，声波居中放大，下方对话气泡 */
            '.cm-full{position:fixed;inset:0;z-index:10105;display:none;flex-direction:column;align-items:center;justify-content:flex-start;background:#fff;pointer-events:auto;}',
            '.cm-full.show{display:flex;animation:cmPop .18s ease;}',
            '.cm-full-top{width:100%;flex:none;display:flex;align-items:center;gap:10px;padding:max(10px, env(safe-area-inset-top)) 16px 8px;}',
            '.cm-full-back{width:36px;height:36px;flex:none;margin-left:10px;border:none;border-radius:50%;background:rgba(0,0,0,.08);color:#111;font-size:calc(24px * var(--app-font-scale, 1));line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0 0 3px 0;}',
            '.cm-full-ht{flex:1;min-width:0;text-align:center;}',
            '.cm-full-title{font-size:calc(17px * var(--app-font-scale, 1));font-weight:700;color:#111;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.cm-full-date{font-size:calc(12px * var(--app-font-scale, 1));color:rgba(0,0,0,.5);margin-top:2px;}',
            '.cm-full-sp{width:36px;flex:none;}',
            '.cm-wf{flex:none;display:flex;align-items:center;justify-content:center;gap:4px;height:150px;margin:10px 0 6px;}',
            '.cm-wf i{width:4px;border-radius:2px;background:#111;opacity:.85;transform-origin:center;animation:cmWob 1s ease-in-out infinite;animation-play-state:paused;}',
            '.cm-full.playing .cm-wf i{animation-play-state:running;}',
            '@keyframes cmWob{0%,100%{transform:scaleY(.4);}50%{transform:scaleY(1);}}',
            '.cm-full-body{flex:none;width:min(86vw,360px);display:flex;flex-direction:column;}',
            /* 对话区：到点才淡入那句话，说完淡出；角色在左、用户在右，无气泡 */
            '.cm-full-msgs{flex:1;min-height:0;width:min(86vw,360px);display:flex;flex-direction:column;justify-content:center;padding:12px 0 14px;}',
            '.fm-line{display:flex;align-items:flex-start;gap:8px;opacity:0;transition:opacity .45s ease;font-size:calc(14px * var(--app-font-scale, 1));line-height:1.6;}',
            '.fm-line.show{opacity:1;}',
            '.fm-line span{white-space:pre-wrap;word-break:break-word;color:#1c1c1e;}',
            '.fm-line i{flex:none;font-style:normal;font-size:calc(11px * var(--app-font-scale, 1));line-height:1.5;margin-top:2px;padding:2px 8px;border-radius:99px;background:rgba(0,0,0,.08);color:rgba(0,0,0,.7);}',
            '.fm-line.ai{justify-content:flex-start;}',
            '.fm-line.me{justify-content:flex-end;}',
            '.fm-line.me span{color:rgba(0,0,0,.7);}',
            '.cm-ctl-center{justify-content:center;}',
            '.cm-full-ctl{padding-bottom:calc(18px + env(safe-area-inset-bottom,0px));}',
            '.cm-empty{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:rgba(0,0,0,.45);}',
            '.cm-empty svg{width:44px;height:44px;}',
            '.cm-empty p{margin:6px 0 0;font-size:calc(15px * var(--app-font-scale, 1));color:rgba(0,0,0,.75);}',
            '.cm-empty span{font-size:calc(12px * var(--app-font-scale, 1));}',
            '</style>',
            '<div class="cm-root">',
            '<div class="cm-head">',
            '<button type="button" class="cm-back">&#8249;</button>',
            '<div class="cm-head-t">通话记录</div>',
            '<button type="button" class="cm-cap" id="cm-cap">',
            (_sel === 'all' ? '' : `<span class="cm-cap-ava" style="background-image:url('${esc(chatAva(findChat(_sel)))}')"></span>`),
            `<span class="cm-cap-t">${esc(capLabel())}</span>`,
            IC.chevD,
            '</button>',
            '</div>',
            `<div class="cm-menu" id="cm-menu">${menuHtml()}</div>`,
            '<div class="cm-list">' + listHtml + '</div>',
            '</div>',
            '<div class="cm-full" id="cm-full"></div>'
        ].join('');

        root.querySelector('.cm-back').addEventListener('click', close);

        /* 胶囊下拉：切换 全部 / 某个角色 */
        const cap = root.getElementById('cm-cap');
        const menu = root.getElementById('cm-menu');
        const placeMenu = () => {
            const r = cap.getBoundingClientRect();
            menu.style.top = (r.bottom + 8) + 'px';
        };
        cap.addEventListener('click', (e) => {
            e.stopPropagation();
            const show = !menu.classList.contains('show');
            if (show) placeMenu();
            menu.classList.toggle('show', show);
            cap.classList.toggle('open', show);
        });
        menu.querySelectorAll('.cm-mi').forEach(mi => {
            mi.addEventListener('click', () => {
                _sel = mi.dataset.sel;
                menu.classList.remove('show');
                cap.classList.remove('open');
                render();
            });
        });
        root.querySelector('.cm-root').addEventListener('click', (e) => {
            if (!e.target.closest('#cm-menu') && !e.target.closest('#cm-cap') && menu.classList.contains('show')) {
                menu.classList.remove('show');
                cap.classList.remove('open');
            }
            if (_mini && !e.target.closest('.cm-mini')) closeMini();
        });

        /* 录音条交互：点条展开/收起，展开后可播放/快退快进/删除 */
        root.querySelectorAll('.cm-item').forEach(card => {
            const idx = parseInt(card.dataset.rec, 10);
            card.querySelector('.cm-row').addEventListener('click', () => {
                const wasOpen = card.classList.contains('open');
                root.querySelectorAll('.cm-item.open').forEach(o => { if (o !== card) o.classList.remove('open'); });
                card.classList.toggle('open', !wasOpen);
            });
            card.querySelector('.cm-play').addEventListener('click', (e) => {
                e.stopPropagation();
                card.classList.add('open');
                togglePlay(idx, card);
            });
            card.querySelector('.btn-b15').addEventListener('click', (e) => { e.stopPropagation(); seekBy(idx, -15); });
            card.querySelector('.btn-f15').addEventListener('click', (e) => { e.stopPropagation(); seekBy(idx, 15); });
            card.querySelector('.cm-more').addEventListener('click', (e) => { e.stopPropagation(); openMini(e.currentTarget, idx); });
            card.querySelector('.cm-wave-ic').addEventListener('click', (e) => { e.stopPropagation(); openFull(idx); });
            card.querySelector('.cm-del').addEventListener('click', (e) => { e.stopPropagation(); confirmDelete(idx); });
            bindProgress(idx, card);
        });
    }

    /* ===== 播放引擎：进度条按通话时长走表，每句话按它在通话里的时间点到点才播 ===== */

    function elapsed() { return _playBase + (Date.now() - _playT0) / 1000; }
    function durOfIdx(idx) { return Math.max(0, Math.round(((_view[idx] || {}).rec || {}).duration || 0)); }

    function paintProgress(card, sec, dur) {
        const d = Math.max(1, dur || 1);
        const el = Math.min(Math.max(0, sec || 0), d);
        const p = Math.min(1, Math.max(0, el / d));
        const prog = card.querySelector('.cm-prog');
        const bar = card.querySelector('.cm-prog i');
        const tCur = card.querySelector('.t-cur');
        const tRem = card.querySelector('.t-rem');
        if (prog) prog.style.setProperty('--p', (p * 100).toFixed(2) + '%');
        if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
        if (tCur) tCur.textContent = fmtDur(el);
        if (tRem) tRem.textContent = '-' + fmtDur(Math.max(0, d - el));
    }

    function startTicker(card) {
        stopTicker();
        _playT0 = Date.now();
        paintProgress(card, Math.min(elapsed(), _playDur), _playDur);
        _playTimer = setInterval(() => {
            paintProgress(card, Math.min(elapsed(), _playDur), _playDur);
        }, 250);
    }
    function stopTicker() {
        if (_playTimer) { clearInterval(_playTimer); _playTimer = 0; }
    }
    function paintIdle(card, dur) {
        paintProgress(card, 0, dur);
    }

    /* 每句话在通话里的时间点：新记录有逐句 timestamp；老记录按内容长度估算排布 */
    function timelineOf(rec) {
        const dur = Math.max(1, Math.round(rec.duration || 0));
        const msgs = [];
        (rec.context || []).forEach((m, i) => { if (m.type === 'voice' && m.content) msgs.push({ msg: m, ci: i }); });
        if (!msgs.length) return [];
        if (msgs.every(x => x.msg.timestamp && rec.startTime)) {
            let ats = msgs.map(x => Math.max(0, (x.msg.timestamp - rec.startTime) / 1000));
            /* 修复前的老记录 startTime 记在接通动画之前（约 4.5 秒）：整体往前挪，字幕才不会迟到或卡到结尾 */
            if (!rec.timelineAnchored) {
                ats = ats.map(a => Math.max(0, a - 4.5));
            }
            return msgs.map((x, i) => ({
                msg: x.msg, ci: x.ci,
                at: Math.min(Math.max(0, dur - 0.05), Math.max(0, ats[i]))
            }));
        }
        const weights = msgs.map(x => Math.max(2, (x.msg.content || '').length * 0.16));
        const total = weights.reduce((a, b) => a + b, 0) || 1;
        const speech = Math.min(total, dur * 0.8);
        const gap = Math.max(1.2, (dur - speech) / (msgs.length + 1));
        let t = gap;
        return msgs.map((x, i) => {
            const at = Math.min(Math.max(0, dur - 1), t);
            t += weights[i] * (speech / total) + gap;
            return { msg: x.msg, ci: x.ci, at: at };
        });
    }

    /* 虚拟时钟等待：暂停时进度冻结，这里会自然跟着暂停 */
    function waitUntil(target) {
        return new Promise(res => {
            const iv = setInterval(() => {
                if (_stopSeq || _pendingSeek != null || elapsed() >= target) { clearInterval(iv); res(); }
            }, 80);
        });
    }
    function waitUnpaused() {
        return new Promise(res => {
            const iv = setInterval(() => {
                if (!_paused || _stopSeq || _pendingSeek != null) { clearInterval(iv); res(); }
            }, 100);
        });
    }
    function pollFlags(gen) {
        return new Promise(res => {
            const iv = setInterval(() => {
                if (_stopSeq || _playGen !== gen) { clearInterval(iv); res(); }
            }, 100);
        });
    }

    async function playSeg(item, msg) {
        const gen = _playGen;
        let done = false;
        if (msg.audioId && window.CallAudioStore) {
            try {
                const blob = await window.CallAudioStore.get(msg.audioId);
                if (blob && blob.size && !_stopSeq && _playGen === gen) {
                    done = await playBlobAudio(blob, gen);
                }
            } catch (e) { console.warn('通话录音读取失败:', e); }
        }
        if (!done && msg.role === 'ai' && window.MinimaxVoice && typeof window.MinimaxVoice.synthBytes === 'function') {
            /* 旧记录没存下角色音频：现场合成并真正等它播完，字幕才会跟着停留 */
            try {
                const clean = typeof window.MinimaxVoice.stripMarkers === 'function'
                    ? window.MinimaxVoice.stripMarkers(msg.content)
                    : String(msg.content || '');
                if (clean && !_stopSeq && _playGen === gen) {
                    const blob = await window.MinimaxVoice.synthBytes(clean, item.chat.id);
                    if (blob && blob.size && !_stopSeq && _playGen === gen) {
                        done = await playBlobAudio(blob, gen);
                    }
                }
            } catch (e) { console.warn('通话语音回放合成失败:', e); }
        }
        if (!done && !_stopSeq && _playGen === gen && !_paused) {
            /* 我打字说的话没存下录音 / 回放失败：按这句话长度显示字幕 */
            const est = Math.max(1.5, Math.min(12, (msg.content || '').length * 0.18));
            await Promise.race([waitUntil(elapsed() + est), pollFlags(gen)]);
        }
    }

    function lineHtml(item, msg) {
        const isMe = msg.role === 'user';
        const who = isMe ? meName(item.chat) : (chatName(item.chat) || 'TA');
        const fam = isMe ? myFontFamily() : aiFontFor(item.chat);
        const span = `<span${fam ? ` style='font-family:${fam}'` : ''}>${esc(msg.content)}</span>`;
        return { isMe, html: `<i>${esc(who)}</i>${span}` };
    }
    function showSeg(item, card, msg, animate) {
        const d = lineHtml(item, msg);
        const capEl = card.querySelector('.cm-cap-line');
        const lineEl = card.querySelector('.fm-line');
        if (capEl) capEl.innerHTML = d.html;
        if (lineEl) {
            lineEl.classList.remove('show');
            lineEl.classList.toggle('me', d.isMe);
            lineEl.innerHTML = d.html;
            if (animate === false) lineEl.classList.add('show');
            else requestAnimationFrame(() => requestAnimationFrame(() => lineEl.classList.add('show')));
        }
    }
    function hideSeg(card) {
        const capEl = card.querySelector('.cm-cap-line');
        const lineEl = card.querySelector('.fm-line');
        if (capEl) capEl.innerHTML = '';
        if (lineEl) lineEl.classList.remove('show');
    }
    function scrubSegAt(item, card, sec) {
        const segs = timelineOf(item.rec);
        let seg = null;
        for (let k = 0; k < segs.length; k++) {
            if (segs[k].at <= sec + 0.05) seg = segs[k]; else break;
        }
        if (seg) showSeg(item, card, seg.msg, false); else hideSeg(card);
    }

    async function runTimeline(item, card) {
        const segs = timelineOf(item.rec);
        const segIndexAt = (t) => {
            let idx = -1;
            for (let k = 0; k < segs.length; k++) {
                if (segs[k].at <= t + 0.12) idx = k; else break;
            }
            return idx < 0 ? 0 : Math.min(idx, segs.length - 1);
        };
        const show = (seg) => showSeg(item, card, seg.msg);
        const hideLine = () => hideSeg(card);

        let i = 0;
        while (i < segs.length && !_stopSeq) {
            if (_pendingSeek != null) { i = segIndexAt(_pendingSeek); _pendingSeek = null; continue; }
            const seg = segs[i];
            if (elapsed() < seg.at) {
                hideLine();
                await waitUntil(seg.at);
                if (_stopSeq) return;
                if (_paused) {
                    await waitUnpaused();
                    if (_stopSeq) return;
                    if (_pendingSeek != null) { i = segIndexAt(_pendingSeek); _pendingSeek = null; }
                    continue;
                }
                if (_pendingSeek != null) continue;   /* 等待期间拖了进度：重定位 */
            }
            show(seg);
            await playSeg(item, seg.msg);
            if (_stopSeq) return;
            if (_pendingSeek != null) { hideLine(); i = segIndexAt(_pendingSeek); _pendingSeek = null; continue; }
            if (_paused) {
                /* 暂停中：这句话保持显示，恢复后整句重播 */
                await waitUnpaused();
                if (_stopSeq) return;
                if (_pendingSeek != null) { hideLine(); i = segIndexAt(_pendingSeek); _pendingSeek = null; continue; }
                hideLine();
                continue;
            }
            hideLine();                                /* 这句话说完了，淡出 */
            i++;
        }
        hideLine();
    }

    /* 跳到某个时间点：进度、字幕和声音一起定位，继续播放 */
    function seekTo(idx, sec) {
        if (_playingIdx !== idx || !_playCard) return;
        const dur = Math.max(1, _playDur || 1);
        const base = Math.min(Math.max(0, sec), Math.max(0, dur - 0.05));
        _playBase = base;
        _playT0 = Date.now();
        _pauseBase = base;
        _pendingSeek = base;
        _playGen++;
        _paused = false;
        _playCard.classList.add('playing');
        startTicker(_playCard);
        stopSourcePlayback();
        if (window.MinimaxVoice && window.MinimaxVoice.stop) { try { window.MinimaxVoice.stop(); } catch (e) {} }
    }

    /* ±15 秒：移动整条时间轴，调度器跳到新位置的那句话接着播；暂停中拖动 = 自动恢复播放 */
    function seekBy(idx, delta) {
        if (_playingIdx !== idx || !_playCard) return;
        seekTo(idx, (_paused ? _pauseBase : elapsed()) + delta);
    }

    /* 进度条：点一下跳到这里，按住可以拖动（列表展开态和全屏播放页共用） */
    function bindProgress(idx, card) {
        const prog = card.querySelector('.cm-prog');
        if (!prog) return;
        let dragging = false, lastSec = 0;
        const durFor = () => {
            if (_playingIdx === idx && _playCard === card && _playDur > 0) return _playDur;
            const it = _view[idx];
            const rec = (it && it.rec) || {};
            return Math.max(1, Math.round(rec.duration || 0));
        };
        const pFromX = (x) => {
            const r = prog.getBoundingClientRect();
            return Math.min(1, Math.max(0, (x - r.left) / Math.max(1, r.width)));
        };
        const paintDragAt = (p) => {
            const dur = durFor();
            const sec = Math.min(dur, Math.max(0, p * dur));
            lastSec = sec;
            const bar = prog.querySelector('i');
            prog.style.setProperty('--p', (p * 100).toFixed(2) + '%');
            if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
            const tCur = card.querySelector('.t-cur');
            const tRem = card.querySelector('.t-rem');
            if (tCur) tCur.textContent = fmtDur(sec);
            if (tRem) tRem.textContent = '-' + fmtDur(Math.max(0, dur - sec));
            const it = _view[idx];
            if (it) scrubSegAt(it, card, sec);
        };
        const finish = () => {
            if (!dragging) return;
            dragging = false;
            prog.classList.remove('dragging');
            if (_playingIdx === idx && _playCard === card) seekTo(idx, lastSec);
            else if (_view[idx]) togglePlay(idx, card, lastSec);
        };
        prog.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            unlockAudio();
            if (_playingIdx === idx && _playCard === card) {
                if (!_paused) {
                    pausePlay();
                    card.classList.add('playing');
                }
            } else {
                stopAudio();
            }
            dragging = true;
            prog.classList.add('dragging');
            try { prog.setPointerCapture(e.pointerId); } catch (err) {}
            paintDragAt(pFromX(e.clientX));
        });
        prog.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            e.preventDefault();
            paintDragAt(pFromX(e.clientX));
        });
        prog.addEventListener('pointerup', (e) => {
            if (!dragging) return;
            if (typeof e.clientX === 'number') paintDragAt(pFromX(e.clientX));
            finish();
        });
        prog.addEventListener('pointercancel', () => { if (dragging) finish(); });
        prog.addEventListener('lostpointercapture', () => { if (dragging) finish(); });
    }

    /* 暂停：进度和字幕停在原地，播放键变回三角；恢复时这句会重播 */
    function pausePlay() {
        if (!_playCard || _paused) return;
        _paused = true;
        _pauseBase = elapsed();
        stopTicker();
        _playGen++;
        stopSourcePlayback();
        if (window.MinimaxVoice && window.MinimaxVoice.stop) { try { window.MinimaxVoice.stop(); } catch (e) {} }
        _playCard.classList.remove('playing');
    }
    function resumePlay(card) {
        if (!_playCard) return;
        unlockAudio();
        _paused = false;
        _playBase = _pauseBase;
        _playT0 = Date.now();
        card.classList.add('playing');
        startTicker(card);
    }

    /* ===== 弹窗 / 小菜单 / 全屏声波播放页 ===== */
    function showModal(inner) {
        closeModal();
        const mask = document.createElement('div');
        mask.className = 'cm-mask';
        mask.innerHTML = `<div class="cm-dlg">${inner}</div>`;
        mask.addEventListener('click', (e) => { if (e.target === mask) closeModal(); });
        root.appendChild(mask);
        return mask;
    }
    function closeModal() {
        root.querySelectorAll('.cm-mask').forEach(m => m.remove());
    }

    function confirmDelete(idx) {
        const it = _view[idx];
        if (!it) return;
        const mask = showModal(
            `<div class="cm-dlg-t">删除这条录音？</div>`
            + `<div class="cm-dlg-s">「${esc(it.rec.title || '新录音')}」会被永久删除</div>`
            + `<div class="cm-dlg-btns"><button type="button" class="cm-dlg-cancel">取消</button><button type="button" class="cm-dlg-ok danger">删除</button></div>`
        );
        mask.querySelector('.cm-dlg-cancel').addEventListener('click', closeModal);
        mask.querySelector('.cm-dlg-ok').addEventListener('click', () => { closeModal(); doDelete(idx); });
    }

    function doDelete(idx) {
        const it = _view[idx];
        if (!it) return;
        stopAudio();
        closeFull();
        const chat = it.chat;
        chat.callHistory = (chat.callHistory || []).filter(r => r !== it.rec);
        const recAudioId = it.rec.callRecordId || it.rec.id;
        if (recAudioId && window.CallAudioStore) {
            try { window.CallAudioStore.deleteByRecord(recAudioId); } catch (e) { /* ignore */ }
        }
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* ignore */ } }
        if (typeof showToast === 'function') showToast('已删除这条录音');
        render();
    }

    function renameDialog(idx) {
        const it = _view[idx];
        if (!it) return;
        const mask = showModal(
            `<div class="cm-dlg-t">重新命名</div>`
            + `<input type="text" maxlength="24" value="${esc(it.rec.title || '新录音')}" />`
            + `<div class="cm-dlg-btns"><button type="button" class="cm-dlg-cancel">取消</button><button type="button" class="cm-dlg-ok">保存</button></div>`
        );
        const input = mask.querySelector('input');
        setTimeout(() => { try { input.focus(); input.select(); } catch (e) {} }, 60);
        mask.querySelector('.cm-dlg-cancel').addEventListener('click', closeModal);
        mask.querySelector('.cm-dlg-ok').addEventListener('click', () => {
            const v = input.value.trim();
            if (v) it.rec.title = v;
            else delete it.rec.title;   /* 清空名字就回到默认「新录音」 */
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* ignore */ } }
            closeModal();
            render();
        });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') mask.querySelector('.cm-dlg-ok').click(); });
    }

    let _mini = null;
    function openMini(btn, idx) {
        closeMini();
        const r = btn.getBoundingClientRect();
        _mini = document.createElement('div');
        _mini.className = 'cm-mini';
        _mini.innerHTML = `<button type="button" class="mi-rename">${IC.pencil}重新命名</button>`;
        _mini.style.top = (r.bottom + 6) + 'px';
        _mini.style.right = Math.max(12, window.innerWidth - r.right) + 'px';
        _mini.querySelector('.mi-rename').addEventListener('click', () => { closeMini(); renameDialog(idx); });
        root.appendChild(_mini);
    }
    function closeMini() {
        if (_mini) { _mini.remove(); _mini = null; }
    }

    /* 全屏播放页：大声波 + 同一套时间轴引擎，播放时声波摆动 */
    function wfBars() {
        let bars = '';
        for (let i = 0; i < 40; i++) {
            const h = 10 + Math.round(Math.abs(Math.sin(i * 1.7)) * 30 + Math.random() * 30);
            const dur = (0.7 + Math.random() * 0.9).toFixed(2);
            const del = (-Math.random() * 1.2).toFixed(2);
            bars += `<i style="height:${h}px;animation-duration:${dur}s;animation-delay:${del}s"></i>`;
        }
        return bars;
    }
    /* 全页对话气泡：角色在左，用户在右（环境音提示不进气泡流） */
    function openFull(idx) {
        const it = _view[idx];
        if (!it) return;
        stopAudio();
        closeMini(); closeModal();
        const rec = it.rec;
        const date = new Date(rec.startTime || Date.now());
        const dateStr = `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
        const el = root.getElementById('cm-full');
        el.innerHTML = `
            <div class="cm-full-top">
                <button type="button" class="cm-full-back">&#8249;</button>
                <div class="cm-full-ht">
                    <div class="cm-full-title">${esc(rec.title || '新录音')}</div>
                    <div class="cm-full-date">${dateStr}</div>
                </div>
                <span class="cm-full-sp"></span>
            </div>
            <div class="cm-wf">${wfBars()}</div>
            <div class="cm-full-msgs"><div class="fm-line"></div></div>
            <div class="cm-full-body cm-full-ctl">
                <div class="cm-prog"><i></i></div>
                <div class="cm-times"><span class="t-cur">0:00</span><span class="t-rem">-${fmtDur(Math.max(0, Math.round(rec.duration || 0)))}</span></div>
                <div class="cm-ctl cm-ctl-center">
                    <div class="cm-mid">
                        <button type="button" class="cm-b btn-b15" aria-label="回退15秒">${IC.back15}</button>
                        <button type="button" class="cm-b cm-play" aria-label="播放">
                            <span class="ic-play">${IC.play}</span>
                            <span class="ic-pause">${IC.pause}</span>
                        </button>
                        <button type="button" class="cm-b btn-f15" aria-label="前进15秒">${IC.fwd15}</button>
                    </div>
                </div>
            </div>`;
        el.querySelector('.cm-full-back').addEventListener('click', () => { stopAudio(); closeFull(); });
        el.querySelector('.cm-play').addEventListener('click', () => togglePlay(idx, el));
        el.querySelector('.btn-b15').addEventListener('click', () => seekBy(idx, -15));
        el.querySelector('.btn-f15').addEventListener('click', () => seekBy(idx, 15));
        bindProgress(idx, el);
        el.classList.add('show');
    }
    function closeFull() {
        const el = root.getElementById('cm-full');
        if (el) { el.classList.remove('show'); el.innerHTML = ''; }
    }

    function stopAudio() {
        _stopSeq = true;
        _playGen++;
        stopTicker();
        stopSourcePlayback();
        if (window.MinimaxVoice && window.MinimaxVoice.stop) { try { window.MinimaxVoice.stop(); } catch (e) {} }
        if (_playCard) {
            const cap = _playCard.querySelector('.cm-cap-line');
            if (cap) cap.innerHTML = '';
            const ln = _playCard.querySelector('.fm-line');
            if (ln) { ln.classList.remove('show'); ln.innerHTML = ''; }
            _playCard.classList.remove('playing');
            _playCard = null;
        }
        _playingIdx = -1;
        _pendingSeek = null;
        _paused = false;
    }

    /* 播放一通电话：进度到某句话的时间点才播那句话（已存录音回放，AI 缺录音用 MiniMax 现场合成）；
       播放中再点 = 暂停（原地停住），暂停中再点 = 从停住的地方继续 */
    async function togglePlay(recIdx, card, startSec) {
        if (_playingIdx === recIdx && _playCard === card) {
            if (_paused) resumePlay(card);
            else pausePlay();
            return;
        }
        /* 必须在这次点击的同步栈里解锁音频，否则手机上定时播放会被浏览器静音 */
        unlockAudio();
        stopAudio();
        const item = _view[recIdx];
        if (!item) return;
        const rec = item.rec;
        const voiceMsgs = (rec.context || []).filter(m => m.type === 'voice' && m.content);
        if (!voiceMsgs.length) { showToast('这通电话里没有语音内容'); return; }

        _stopSeq = false;
        _playingIdx = recIdx;
        _playCard = card;
        _playDur = Math.max(1, Math.round(rec.duration || voiceMsgs.length * 4));
        const start = Math.min(Math.max(0, Number(startSec) || 0), Math.max(0, _playDur - 0.05));
        _playBase = start;
        _playT0 = Date.now();
        _pauseBase = start;
        _pendingSeek = start > 0 ? start : null;
        card.classList.add('playing');
        card.classList.add('open');
        startTicker(card);

        await runTimeline(item, card);

        if (_playCard === card) {
            const d = Math.max(0, Math.round(rec.duration || 0));
            stopAudio();
            paintIdle(card, d);
        }
    }

    /* scope：'all' = 全部角色；聊天 id = 指定角色；不传 = 当前聊天页的角色 */
    function open(scope) {
        ensureRoot();
        if (scope === 'all') _sel = 'all';
        else if (typeof scope === 'string' && findChat(scope)) _sel = scope;
        else {
            const cur = currentChat();
            _sel = cur ? cur.id : 'all';
        }
        render();
        host.style.display = 'block';
    }
    function close() {
        stopAudio();
        if (host) host.style.display = 'none';
    }

    /* 功能集入口（B 原生 / A 外壳 / C 微信共用加号面板）：锁定当前角色 */
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('#call-memo-btn')) {
            e.preventDefault();
            if (typeof showPanel === 'function') showPanel('none');
            if (host && host.style.display === 'block') close(); else open();
        }
    }, true);

    window.CallMemo = { open, close };
})();
