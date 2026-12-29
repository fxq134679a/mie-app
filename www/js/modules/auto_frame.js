/* ============================================================
   角色自动换头像框（auto_frame）
   方案 A：读真实时间 + 随机门槛 + 摇骰子换框。
   App 在后台被系统冻结时定时器不跑，所以不用 setInterval 倒计时，
   而是在「打开 App / 回前台 / 切换聊天」这些时刻检查真实时间差，
   过了该档位的随机门槛就换一个框，并把这次的时间记下来。
   配置：localStorage mieAutoFrame = { on, level, lastAt, lastId, cats }
     level: low(48~72h) | mid(24~48h) | high(≈24h)
     cats: 选中的头像框分类 id 数组；空数组 = 不限制分类（全部头像框）
   框素材与位置全部复用现成的 uwu_avatar_frames_lib + FrameMediaStore，
   换框时复制一份独立副本（afm_own_）到 IndexedDB，删库不影响正在用的框。
   ============================================================ */
(function () {
    'use strict';

    const CFG_KEY = 'mieAutoFrame';
    const LIB_KEY = 'uwu_avatar_frames_lib';
    const CAT_KEY = 'afm_frame_cats';
    const DAY = 24 * 60 * 60 * 1000;

    function existingCatIds() {
        try {
            const arr = JSON.parse(localStorage.getItem(CAT_KEY) || '[]');
            return Array.isArray(arr) ? arr.map(c => c && c.id).filter(Boolean) : [];
        } catch (e) { return []; }
    }

    function cfg() {
        try {
            const c = JSON.parse(localStorage.getItem(CFG_KEY) || '{}') || {};
            // 只保留还存在的分类；分类被删后自动从筛选条件里移除
            const alive = new Set(existingCatIds());
            const cats = Array.isArray(c.cats)
                ? [...new Set(c.cats.filter(id => typeof id === 'string' && alive.has(id)))]
                : [];
            return {
                on: !!c.on,
                level: (['low', 'mid', 'high'].indexOf(c.level) >= 0) ? c.level : 'mid',
                lastAt: Number(c.lastAt) || 0,
                lastId: String(c.lastId || ''),
                cats: cats
            };
        } catch (e) { return { on: false, level: 'mid', lastAt: 0, lastId: '', cats: [] }; }
    }
    function saveCfg(patch) {
        const c = Object.assign(cfg(), patch || {});
        if (!Array.isArray(c.cats)) c.cats = [];
        try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { /* 配额满就算了 */ }
        return c;
    }

    function loadLib() {
        try {
            const l = JSON.parse(localStorage.getItem(LIB_KEY) || '[]');
            return Array.isArray(l) ? l : [];
        } catch (e) { return []; }
    }

    // 每个档位的随机门槛：低 2~3 天，中 1~2 天，高约一天（20~28h）
    function threshold(level) {
        const r = Math.random();
        if (level === 'low') return (48 + r * 24) * 60 * 60 * 1000;
        if (level === 'high') return (20 + r * 8) * 60 * 60 * 1000;
        return (24 + r * 24) * 60 * 60 * 1000;
    }

    function currentChar() {
        if (typeof currentChatId === 'undefined' || !currentChatId) return null;
        if (typeof db === 'undefined' || !db || !Array.isArray(db.characters)) return null;
        return db.characters.find(c => c.id === currentChatId) || null;
    }

    // 当前头像框对应的库条目 id（用于挑一个不同的）
    function currentLibId(char) {
        const f = char && char.avatarFrame;
        if (!f) return '';
        return String(f.libId || f.mediaId || '');
    }

    // 按头像形状取这个框调好的位置档案：50 圆 / 0 方
    function fixedOffset(item, char) {
        const key = (char && char.avatarRadius !== undefined ? char.avatarRadius : 50) >= 50 ? 'c' : 's';
        const f = item && item.fix && item.fix[key];
        return f ? { dx: f.dx || 0, dy: f.dy || 0, scale: f.scale || 100 } : { dx: 0, dy: 0, scale: 100 };
    }

    let busy = false;

    // 挑一个可用的框条目：排除上次用过的（能挑到别的就换，实在只剩一个才允许重复）
    // 设置了自动换框分类时，只从勾选分类里的头像框中挑；分类里没框就返回 null（不乱用别的分类）
    function pickItem(lib, c) {
        const usableAll = lib.filter(it => it && (it.id || it.src));
        if (!usableAll.length) return null;
        const cats = Array.isArray(c && c.cats) ? c.cats : [];
        const usable = cats.length
            ? usableAll.filter(it => it.cat && cats.indexOf(it.cat) >= 0)
            : usableAll;
        if (!usable.length) return null;
        const others = usable.filter(it => String(it.id || it.src) !== c.lastId && String(it.id || it.src) !== currentLibId(currentChar()));
        const pool = others.length ? others : usable;
        return pool[Math.floor(Math.random() * pool.length)];
    }

    async function applyFrame(item, char) {
        if (!window.FrameMediaStore) return false;
        const old = char.avatarFrame;
        // 旧条目可能还是 dataURL，先迁移；新条目走 IndexedDB
        let blob;
        if (item.src && !window.FrameMediaStore.available) {
            char.avatarFrame = { src: item.src, dx: 0, dy: 0, scale: 100, hole: item.hole || 0 };
            return true;
        }
        try {
            if (item.src) {
                await FrameMediaStore.migrateLibIndex();
                const fresh = loadLib().find(x => x.id === item.id) || item;
                blob = await FrameMediaStore.getBlob(fresh.id);
            } else {
                blob = await FrameMediaStore.getBlob(item.id);
            }
            if (!blob) return false;
            const ownId = 'afm_own_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
            await FrameMediaStore.put(ownId, blob);   // 独立副本，删库不影响在用的框
            const off = fixedOffset(item, char);
            char.avatarFrame = {
                src: null, mediaId: ownId, libId: item.id,
                dx: off.dx, dy: off.dy, scale: off.scale,
                hole: item.hole !== undefined ? item.hole : 0
            };
            if (old && old.mediaId && String(old.mediaId).indexOf('afm_own_') === 0) {
                FrameMediaStore.remove(old.mediaId).catch(() => { /* ignore */ });
            }
            return true;
        } catch (e) { return false; }
    }

    async function check(now) {
        if (busy) return;
        const c = cfg();
        if (!c.on) return;
        now = Number(now) || Date.now();
        // 第一次开启时只记起点，不当场换（避免设置完立刻跳）
        if (!c.lastAt) { saveCfg({ lastAt: now }); return; }
        if (now - c.lastAt < threshold(c.level)) return;

        const char = currentChar();
        if (!char) return;
        const lib = loadLib();
        if (lib.length < 1) return;

        busy = true;
        try {
            const item = pickItem(lib, c);
            if (!item) return;
            const ok = await applyFrame(item, char);
            if (!ok) return;
            saveCfg({ lastAt: now, lastId: String(item.id || item.src || '') });
            if (typeof saveData === 'function') {
                try { await saveData(); } catch (e) { /* ignore */ }
            }
            if (typeof renderMessages === 'function') renderMessages(false, true);
            if (typeof updateAvatarFrameSetting === 'function') { /* 预留：界面若开着可刷新 */ }
        } finally {
            busy = false;
        }
    }

    // 触发点：可见时检查（回前台 / 打开 App）；切聊天由外部调用 onChatChange
    function onVisible() {
        if (typeof document !== 'undefined' && document.hidden) return;
        check(Date.now());
    }
    function onChatChange() {
        const c = cfg();
        if (!c.on) return;
        // 切聊天只检查，门槛没到不会换；避免每次切换都读库
        onVisible();
    }

    let bound = false;
    function bind() {
        if (bound || typeof document === 'undefined') return;
        bound = true;
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('pageshow', onVisible);
        // 冷启动稍等，等 db / 元素初始化好
        setTimeout(onVisible, 3000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();

    window.AutoFrame = {
        cfg: cfg,
        save: saveCfg,
        check: check,
        threshold: threshold,
        onChatChange: onChatChange,
        pickItem: pickItem
    };
})();
