// 比比兔（白色小兔）本地素材表 —— 24 个
// 首次启动时由 BibiStickers 注入到「我的表情 → 比比兔」分组，和普通表情一样显示、可单个或整组删除；
// 删掉后不会自动补回。
(function () {
    'use strict';
    const GROUP = '比比兔';
    const EMOJIS = [
        { "n": "让我看看，眨眼卖萌", "f": "assets/bibi-emoji/001.png" },
        { "n": "喜欢开心", "f": "assets/bibi-emoji/002.png" },
        { "n": "开心心情好", "f": "assets/bibi-emoji/003.png" },
        { "n": "哼", "f": "assets/bibi-emoji/004.png" },
        { "n": "可怜委屈", "f": "assets/bibi-emoji/005.png" },
        { "n": "伤心", "f": "assets/bibi-emoji/006.png" },
        { "n": "化妆", "f": "assets/bibi-emoji/007.png" },
        { "n": "卖萌", "f": "assets/bibi-emoji/008.png" },
        { "n": "开心冒星", "f": "assets/bibi-emoji/009.png" },
        { "n": "惊喜哇哦", "f": "assets/bibi-emoji/010.png" },
        { "n": "好奇宝宝", "f": "assets/bibi-emoji/011.png" },
        { "n": "呜呜大哭", "f": "assets/bibi-emoji/012.png" },
        { "n": "懵圈啦", "f": "assets/bibi-emoji/013.png" },
        { "n": "略略略", "f": "assets/bibi-emoji/014.png" },
        { "n": "可怜无助小小一只", "f": "assets/bibi-emoji/015.png" },
        { "n": "孤单地抱住玩偶小熊", "f": "assets/bibi-emoji/016.png" },
        { "n": "赌气嘟嘴生气", "f": "assets/bibi-emoji/017.png" },
        { "n": "委屈巴巴", "f": "assets/bibi-emoji/018.png" },
        { "n": "伸手手", "f": "assets/bibi-emoji/019.png" },
        { "n": "卖萌", "f": "assets/bibi-emoji/020.png" },
        { "n": "装可怜扮可怜", "f": "assets/bibi-emoji/021.png" },
        { "n": "卖萌", "f": "assets/bibi-emoji/022.png" },
        { "n": "哇哦", "f": "assets/bibi-emoji/023.png" },
        { "n": "全副武装", "f": "assets/bibi-emoji/024.png" }
    ];
    function entries() { return EMOJIS.map((e, i) => ({ n: e.n, f: e.f, idx: i })); }
    window.BibiEmoji = { GROUP: GROUP, EMOJIS: EMOJIS, entries: entries, count: () => EMOJIS.length };

    // 首次升级：把整套比比兔作为「我的表情」里的一个普通分组装进去（和手动添加的表情完全一样，
    // 在 表情管理 里可以单独删表情，也可以整个分组删掉）。用 db.bibiStickerPack 记住「已经装过一次」，
    // 用户删掉后不会再自动补回来。已装过的旧版本按版本号只改描述词，不补回删掉的表情。
    const PACK_VERSION = 4;
    const RENAMES = {
        bibi_001: '让我看看，眨眼卖萌', bibi_002: '喜欢开心', bibi_003: '开心心情好', bibi_004: '哼', bibi_005: '可怜委屈',
        bibi_006: '伤心', bibi_007: '化妆', bibi_008: '卖萌',
        bibi_015: '可怜无助小小一只', bibi_016: '孤单地抱住玩偶小熊', bibi_017: '赌气嘟嘴生气',
        bibi_019: '伸手手', bibi_020: '卖萌', bibi_021: '装可怜扮可怜', bibi_022: '卖萌', bibi_023: '哇哦', bibi_024: '全副武装'
    };
    async function ensureInstalled() {
        if (typeof db === 'undefined') return false;
        if (typeof window.mieEnsureTablesLoaded === 'function') {
            try { await window.mieEnsureTablesLoaded(['myStickers']); } catch (e) { }
        }
        const cur = (db.bibiStickerPack && db.bibiStickerPack.installed) ? (Number(db.bibiStickerPack.version) || 1) : 0;
        if (cur >= PACK_VERSION) return false;
        const list = Array.isArray(db.myStickers) ? db.myStickers : (db.myStickers = []);
        const exists = list.some(s => s && ((s.id && String(s.id).indexOf('bibi_') === 0) || s.group === GROUP));
        if (!exists) {
            const fresh = EMOJIS.map((e, i) => ({
                id: 'bibi_' + String(i + 1).padStart(3, '0'),
                name: e.n,
                data: e.f,
                group: GROUP,
                lastUsedTime: 0
            }));
            list.push(...fresh);
            if (!Array.isArray(db.stickerGroups)) db.stickerGroups = [];
            if (db.stickerGroups.indexOf(GROUP) < 0) db.stickerGroups.push(GROUP);
        } else {
            list.forEach(s => {
                if (!s) return;
                const id = s.id ? String(s.id) : '';
                if (RENAMES[id] && (typeof stickerInGroup === 'function' ? stickerInGroup(s, GROUP) : s.group === GROUP)) s.name = RENAMES[id];
            });
        }
        db.bibiStickerPack = { installed: true, version: PACK_VERSION, count: exists ? 0 : EMOJIS.length, at: Date.now() };
        return true;
    }
    window.BibiStickers = { GROUP: GROUP, ensureInstalled: ensureInstalled };
})();
