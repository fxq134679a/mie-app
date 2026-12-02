/* 桌面小组件数据源：把「TA此刻」排成一整天，连同「在一起多久」的起点和两张头像，
   压成一份快照推给原生壳。文案只从角色自己写好的状态库里挑，一次 API 都不调。

   壳侧契约（iOS 出包时按任意一条实现即可，网页会自动探测）：
     1) Capacitor 插件：Plugins.CoupleWidget.write({ payload })
     2) Capacitor 插件：Plugins.HaimianBridge.widgetWrite({ payload })（也接受 coupleWidgetWrite / writeWidget）
     3) 注入对象：OctoNative.widgetWrite({ payload })（也接受 coupleWidgetWrite / writeWidget）
     4) 裸 WKScriptMessageHandler：window.webkit.messageHandlers.<octoNative|OctoNative|mieNative|haimian>
        .postMessage({ action: 'widgetWrite', payload })
   payload = JSON 字符串：{ on, charId, taName, myName, sinceMs, slots:[{at,text}],
                            taAvatar:{kind,value}, myAvatar:{kind,value}, updatedAt }
   原生侧收到后必须写进 App Group（group.com.uwu.octopusink）的共享存储，并调
   WidgetCenter.shared.reloadAllTimelines()，否则桌面仍会显示「打开MIE同步一次」。 */
(function () {
    'use strict';

    const SLOTS = 8;                       // 一次往后排几条
    const STEP_MS = 3 * 3600 * 1000;       // 条目间隔：3 小时
    const AVATAR_PX = 128;
    const AVATAR_MS = 3000;                // 头像压缩上限：超时就用原值，绝不卡住整条链路
    const WRITE_MS = 5000;                 // 单次投递上限
    const PENDING_STALE_MS = 15000;        // 超过这个时长还没结束的同步视为卡死，允许重开
    const LS_LAST = 'mie_couple_widget_last_v1';

    const cfg = () => Object.assign(
        { on: false, charId: '', since: '', syncedAt: 0 },
        (typeof db !== 'undefined' && db.coupleWidget) || {}
    );

    const DEFAULT_ME_AVATAR = 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';

    function persona() {
        if (typeof db === 'undefined') return null;
        const list = db.myPersonaPresets || [];
        const hit = db.activePersonaId ? list.find(p => p && p.id === db.activePersonaId) : null;
        return hit || list[0] || null;
    }

    const findChar = id => ((typeof db !== 'undefined' && db.characters) || []).find(c => c && c.id === id) || null;

    const taName = c => c ? (((c.remarkName && c.remarkName.trim()) || c.realName || c.name) || '') : '';
    /* 导入角色时没填「我叫什么」会留下 user 这个占位，不能印到桌面上 */
    const myNameOf = c => {
        const p = persona();
        const fromChar = c && ((c.myRemarkName && c.myRemarkName.trim()) || c.myName);
        return (fromChar && fromChar !== 'user') ? fromChar : ((p && p.name) || '我');
    };

    function sinceMs(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
        if (!m) return 0;
        return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
    }

    const stripTags = t => String(t || '').replace(/<[^>]*>/g, '').trim();

    /* 文案来源：状态栏历史 → 当前状态 → 都没有就留空
       （历史上只读 history，角色没写过状态栏时 slots 全空，桌面也会一直显示占位文案） */
    function dayLines(char) {
        if (!char) return [];
        const seen = [];
        const push = t => { if (t && seen.indexOf(t) < 0) seen.push(t); };
        ((char.statusPanel || {}).history || []).forEach(h => push(stripTags((h && (h.raw || h.html)) || '')));
        push(stripTags((char.statusPanel || {}).currentStatusHtml));
        push(stripTags(char.statusText || char.status || ''));
        return seen;
    }

    function shuffled(list) {
        const a = list.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const t = a[i]; a[i] = a[j]; a[j] = t;
        }
        return a;
    }

    function withTimeout(promise, ms, tag) {
        return Promise.race([
            Promise.resolve(promise),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout:' + tag)), ms))
        ]);
    }

    /* dataURL 头像在网页里先缩到 128 方图再交出去，免得几 MB 的底图过桥 */
    function shrinkDataUrl(dataUrl) {
        return new Promise(resolve => {
            let done = false;
            const fin = v => { if (!done) { done = true; resolve(v); } };
            const im = new Image();
            im.onload = () => {
                try {
                    const cv = document.createElement('canvas');
                    cv.width = AVATAR_PX; cv.height = AVATAR_PX;
                    const side = Math.min(im.width, im.height) || AVATAR_PX;
                    cv.getContext('2d').drawImage(
                        im, (im.width - side) / 2, (im.height - side) / 2, side, side,
                        0, 0, AVATAR_PX, AVATAR_PX
                    );
                    fin(String(cv.toDataURL('image/jpeg', 0.85)).split(',')[1] || '');
                } catch (e) { fin(''); }
            };
            im.onerror = () => fin('');
            im.src = dataUrl;
        });
    }

    /* 头像四种：本地底图转 base64 / 网络图交给自己去下 / 只是个表情 / 什么都没有 */
    function avatarOut(src) {
        const s = String(src || '');
        if (s.startsWith('data:image')) return { kind: 'wait', value: s };
        if (/^https?:\/\//i.test(s)) return { kind: 'url', value: s };
        return s ? { kind: 'text', value: s.slice(0, 2) } : { kind: 'none', value: '' };
    }

    async function avatarFinal(src) {
        const a = avatarOut(src);
        if (a.kind !== 'wait') return a;
        let b64 = '';
        try { b64 = await withTimeout(shrinkDataUrl(a.value), AVATAR_MS, 'avatar'); }
        catch (e) { b64 = ''; }
        // 压不动就直接把原底图交出去：宁可大，也不要桌面拿不到头像
        return b64 ? { kind: 'b64', value: b64 } : { kind: 'raw', value: a.value };
    }

    async function build() {
        const c = cfg();
        const char = findChar(c.charId);
        const lines = shuffled(dayLines(char));
        const offset = lines.length ? Math.floor(Math.random() * lines.length) : 0;
        const now = Date.now();

        const slots = [];
        for (let i = 0; i < SLOTS; i++) {
            slots.push({
                at: now + i * STEP_MS,
                text: lines.length ? lines[(offset + i) % lines.length] : ''
            });
        }

        const p = persona();
        const myFace = (char && char.myAvatar) || (p && p.avatar) || DEFAULT_ME_AVATAR;
        // 两张头像并行压缩：串行时最坏要等两个超时，桌面端等于白等
        const [taAvatar, myAvatar] = await Promise.all([avatarFinal(char && char.avatar), avatarFinal(myFace)]);

        return {
            on: !!c.on && !!char,
            charId: c.charId || '',
            taName: taName(char),
            myName: myNameOf(char),
            sinceMs: sinceMs(c.since),
            slots,
            taAvatar,
            myAvatar,
            updatedAt: now
        };
    }

    /* ===== 原生桥探测 ===== */
    function capFn(pluginName, method) {
        const cp = ((window.Capacitor || {}).Plugins || {})[pluginName];
        const f = cp && cp[method];
        return typeof f === 'function' ? (payload) => f.call(cp, { payload }) : null;
    }
    function objFn(obj, method) {
        const f = obj && obj[method];
        return typeof f === 'function' ? (payload) => f.call(obj, { payload }) : null;
    }
    function handlerFn(handler, action) {
        const h = ((window.webkit || {}).messageHandlers || {})[handler];
        if (!h || typeof h.postMessage !== 'function') return null;
        return (payload) => { h.postMessage({ action: action, payload: payload }); return true; };
    }

    const CHANNELS = [
        { label: 'Capacitor.CoupleWidget.write', receipt: true, get: () => capFn('CoupleWidget', 'write') },
        { label: 'Capacitor.HaimianBridge.widgetWrite', receipt: true, get: () => capFn('HaimianBridge', 'widgetWrite') },
        { label: 'Capacitor.HaimianBridge.coupleWidgetWrite', receipt: true, get: () => capFn('HaimianBridge', 'coupleWidgetWrite') },
        { label: 'Capacitor.HaimianBridge.writeWidget', receipt: true, get: () => capFn('HaimianBridge', 'writeWidget') },
        { label: 'OctoNative.widgetWrite', receipt: true, get: () => objFn(window.OctoNative, 'widgetWrite') },
        { label: 'OctoNative.coupleWidgetWrite', receipt: true, get: () => objFn(window.OctoNative, 'coupleWidgetWrite') },
        { label: 'OctoNative.writeWidget', receipt: true, get: () => objFn(window.OctoNative, 'writeWidget') },
        { label: 'messageHandlers.octoNative', receipt: false, get: () => handlerFn('octoNative', 'widgetWrite') },
        { label: 'messageHandlers.OctoNative', receipt: false, get: () => handlerFn('OctoNative', 'widgetWrite') },
        { label: 'messageHandlers.mieNative', receipt: false, get: () => handlerFn('mieNative', 'widgetWrite') },
        { label: 'messageHandlers.haimian', receipt: false, get: () => handlerFn('haimian', 'widgetWrite') }
    ];

    function findChannel() {
        for (const ch of CHANNELS) {
            let fn = null;
            try { fn = ch.get(); } catch (e) { fn = null; }
            if (fn) return { label: ch.label, receipt: ch.receipt, write: fn };
        }
        return null;
    }

    /* 最近一次投递结果：设置页状态行、以及排查「桌面一直让我去同步」全靠它 */
    let last = { ok: false, at: 0, via: '', error: '', snapshotAt: 0, lines: 0 };
    try {
        const raw = localStorage.getItem(LS_LAST);
        if (raw) last = Object.assign(last, JSON.parse(raw) || {});
    } catch (e) { /* ignore */ }

    function remember(patch) {
        last = Object.assign({}, last, patch, { at: Date.now() });
        try { localStorage.setItem(LS_LAST, JSON.stringify(last)); } catch (e) { /* ignore */ }
    }

    function status() {
        const c = cfg();
        const char = findChar(c.charId);
        return {
            enabled: !!c.on,
            hasChar: !!char,
            charName: taName(char) || (char && char.name) || '',
            lines: dayLines(char).length,
            since: c.since || '',
            days: c.since ? Math.max(0, Math.floor((Date.now() - sinceMs(c.since)) / 86400000)) : 0,
            bridge: !!findChannel(),
            bridgeLabel: (findChannel() || {}).label || '',
            lastOk: !!last.ok,
            lastVia: last.via || '',
            lastAt: last.at || 0,
            lastError: last.error || '',
            snapshotAt: last.snapshotAt || 0
        };
    }

    let pending = null;
    let pendingAt = 0;
    let retryTimer = null;

    function stopRetry() {
        if (retryTimer) { clearInterval(retryTimer); retryTimer = null; }
    }

    async function syncNow() {
        if (pending && (Date.now() - pendingAt) < PENDING_STALE_MS) return pending;
        pendingAt = Date.now();
        pending = (async () => {
            let snap = null;
            try {
                snap = await build();
                if (typeof db !== 'undefined' && db.coupleWidget) {
                    db.coupleWidget.syncedAt = snap.updatedAt;
                    try { await saveData(); } catch (e) { /* 存储失败不影响推给桌面 */ }
                }
                remember({ snapshotAt: snap.updatedAt, lines: (snap.slots || []).filter(s => s.text).length });
                const ch = findChannel();
                if (!ch) {
                    remember({ ok: false, via: '', error: 'no-bridge' });
                    scheduleRetry();
                    return { ok: false, error: 'no-bridge', snap };
                }
                try {
                    await withTimeout(ch.write(JSON.stringify(snap)), WRITE_MS, 'write');
                    stopRetry();
                    remember({ ok: true, via: ch.label + (ch.receipt ? '' : '（无回执）'), error: '' });
                    return { ok: true, via: ch.label, snap };
                } catch (e) {
                    remember({ ok: false, via: ch.label, error: String((e && e.message) || e).slice(0, 120) });
                    scheduleRetry();
                    return { ok: false, error: last.error, via: ch.label, snap };
                }
            } catch (e) {
                remember({ ok: false, via: last.via || '', error: String((e && e.message) || e).slice(0, 120) });
                scheduleRetry();
                return { ok: false, error: last.error, snap };
            }
        })();
        try { return await pending; }
        finally { pending = null; }
    }

    /* 桥可能是壳晚一步注入的（或上一次写失败）：开开关后重试几轮，别让用户反复拨开关 */
    function scheduleRetry() {
        if (retryTimer) return;
        let n = 0;
        retryTimer = setInterval(() => {
            n++;
            if (n > 8 || !cfg().on || !cfg().charId) { stopRetry(); return; }
            syncNow().then(r => {
                if (r && r.ok && r.snap && r.snap.on && typeof showToast === 'function') showToast('桌面小组件已同步');
            });
        }, 1500);
    }

    async function save(patch) {
        db.coupleWidget = Object.assign({ on: false, charId: '', since: '', syncedAt: 0 }, db.coupleWidget || {}, patch || {});
        try { await saveData(); } catch (e) { /* ignore */ }
        if (!db.coupleWidget.on || !db.coupleWidget.charId) stopRetry();
        const res = await syncNow();
        if (typeof showToast === 'function') {
            if (patch && patch.on === false) showToast('已停止同步桌面');
            else if (res && res.ok) showToast('已同步到桌面');
            else if (res && res.error === 'no-bridge') showToast('这个 App 版本还没接桌面小组件桥，桌面不会更新');
            else showToast('同步失败：' + ((res && res.error) || '未知错误'));
        }
        return res;
    }

    function boot() {
        const c = cfg();
        if (c.on && c.charId) syncNow();
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && cfg().on && cfg().charId) syncNow();
        });
    }

    window.CoupleWidget = { boot, save, syncNow, build, cfg, status, findChannel };
})();
