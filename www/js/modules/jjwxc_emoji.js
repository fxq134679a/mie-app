// 晋江表情（方坨子）本地素材表 —— 95 个
// 素材来自晋江官方论坛/客户端公开的 emoji CDN（i9-static.jjwxc.net/tmp/emoji/*.png），
// 图片版权归晋江文学城所有；仅作个人使用，请勿商用或二次分发。
// 首次启动时由 JjwxcStickers 注入到「我的表情 → 晋江表情」分组，删掉该分类后不会自动补回。
(function () {
    'use strict';
    const GROUP = '晋江表情';
    const EMOJIS = [
        { "n": "狗头", "f": "assets/jjwxc-emoji/001.png" },
        { "n": "星星眼", "f": "assets/jjwxc-emoji/002.png" },
        { "n": "亲亲", "f": "assets/jjwxc-emoji/003.png" },
        { "n": "害羞", "f": "assets/jjwxc-emoji/004.png" },
        { "n": "坏笑", "f": "assets/jjwxc-emoji/005.png" },
        { "n": "爱心眼", "f": "assets/jjwxc-emoji/006.png" },
        { "n": "让我康康", "f": "assets/jjwxc-emoji/007.png" },
        { "n": "加油", "f": "assets/jjwxc-emoji/008.png" },
        { "n": "撒花", "f": "assets/jjwxc-emoji/009.png" },
        { "n": "奶茶", "f": "assets/jjwxc-emoji/010.png" },
        { "n": "彩虹屁", "f": "assets/jjwxc-emoji/011.png" },
        { "n": "笑哭", "f": "assets/jjwxc-emoji/012.png" },
        { "n": "爆哭", "f": "assets/jjwxc-emoji/013.png" },
        { "n": "托腮", "f": "assets/jjwxc-emoji/014.png" },
        { "n": "问号", "f": "assets/jjwxc-emoji/015.png" },
        { "n": "闭嘴", "f": "assets/jjwxc-emoji/016.png" },
        { "n": "白眼", "f": "assets/jjwxc-emoji/017.png" },
        { "n": "裂开", "f": "assets/jjwxc-emoji/018.png" },
        { "n": "墨镜", "f": "assets/jjwxc-emoji/019.png" },
        { "n": "吃瓜", "f": "assets/jjwxc-emoji/020.png" },
        { "n": "可怜", "f": "assets/jjwxc-emoji/021.png" },
        { "n": "摊手", "f": "assets/jjwxc-emoji/022.png" },
        { "n": "化了", "f": "assets/jjwxc-emoji/023.png" },
        { "n": "捂脸偷看", "f": "assets/jjwxc-emoji/024.png" },
        { "n": "哈哈大笑", "f": "assets/jjwxc-emoji/025.png" },
        { "n": "摸头", "f": "assets/jjwxc-emoji/026.png" },
        { "n": "抱抱", "f": "assets/jjwxc-emoji/027.png" },
        { "n": "哦哦哦", "f": "assets/jjwxc-emoji/028.png" },
        { "n": "无奈", "f": "assets/jjwxc-emoji/029.png" },
        { "n": "捂脸笑哭", "f": "assets/jjwxc-emoji/030.png" },
        { "n": "眼镜", "f": "assets/jjwxc-emoji/031.png" },
        { "n": "好的", "f": "assets/jjwxc-emoji/032.png" },
        { "n": "求你了", "f": "assets/jjwxc-emoji/033.png" },
        { "n": "求求你了", "f": "assets/jjwxc-emoji/034.png" },
        { "n": "小丑", "f": "assets/jjwxc-emoji/035.png" },
        { "n": "猫头", "f": "assets/jjwxc-emoji/036.png" },
        { "n": "三花猫头", "f": "assets/jjwxc-emoji/037.png" },
        { "n": "垂耳兔头", "f": "assets/jjwxc-emoji/038.png" },
        { "n": "竖耳兔头", "f": "assets/jjwxc-emoji/039.png" },
        { "n": "熊猫头", "f": "assets/jjwxc-emoji/040.png" },
        { "n": "害怕", "f": "assets/jjwxc-emoji/041.png" },
        { "n": "愤怒", "f": "assets/jjwxc-emoji/042.png" },
        { "n": "菜狗", "f": "assets/jjwxc-emoji/043.png" },
        { "n": "狗头叼玫瑰", "f": "assets/jjwxc-emoji/044.png" },
        { "n": "抱大腿", "f": "assets/jjwxc-emoji/045.png" },
        { "n": "加载ing", "f": "assets/jjwxc-emoji/046.png" },
        { "n": "抠脑壳", "f": "assets/jjwxc-emoji/047.png" },
        { "n": "吐血", "f": "assets/jjwxc-emoji/048.png" },
        { "n": "躺平", "f": "assets/jjwxc-emoji/049.png" },
        { "n": "咬手绢", "f": "assets/jjwxc-emoji/050.png" },
        { "n": "接", "f": "assets/jjwxc-emoji/051.png" },
        { "n": "咦~", "f": "assets/jjwxc-emoji/052.png" },
        { "n": "鸽子", "f": "assets/jjwxc-emoji/053.png" },
        { "n": "发财", "f": "assets/jjwxc-emoji/054.png" },
        { "n": "好运莲莲", "f": "assets/jjwxc-emoji/055.png" },
        { "n": "玫瑰", "f": "assets/jjwxc-emoji/056.png" },
        { "n": "橘糖", "f": "assets/jjwxc-emoji/057.png" },
        { "n": "紫糖", "f": "assets/jjwxc-emoji/058.png" },
        { "n": "猫爪", "f": "assets/jjwxc-emoji/059.png" },
        { "n": "药丸", "f": "assets/jjwxc-emoji/060.png" },
        { "n": "柠檬", "f": "assets/jjwxc-emoji/061.png" },
        { "n": "烟花", "f": "assets/jjwxc-emoji/062.png" },
        { "n": "元宝", "f": "assets/jjwxc-emoji/063.png" },
        { "n": "饭饭", "f": "assets/jjwxc-emoji/064.png" },
        { "n": "空碗", "f": "assets/jjwxc-emoji/065.png" },
        { "n": "鸡腿", "f": "assets/jjwxc-emoji/066.png" },
        { "n": "蛋糕", "f": "assets/jjwxc-emoji/067.png" },
        { "n": "裤子", "f": "assets/jjwxc-emoji/068.png" },
        { "n": "橙裤", "f": "assets/jjwxc-emoji/069.png" },
        { "n": "黄裤", "f": "assets/jjwxc-emoji/070.png" },
        { "n": "绿裤", "f": "assets/jjwxc-emoji/071.png" },
        { "n": "青裤", "f": "assets/jjwxc-emoji/072.png" },
        { "n": "蓝裤", "f": "assets/jjwxc-emoji/073.png" },
        { "n": "紫裤", "f": "assets/jjwxc-emoji/074.png" },
        { "n": "加一", "f": "assets/jjwxc-emoji/075.png" },
        { "n": "减一", "f": "assets/jjwxc-emoji/076.png" },
        { "n": "敲木鱼", "f": "assets/jjwxc-emoji/077.png" },
        { "n": "耳朵", "f": "assets/jjwxc-emoji/078.png" },
        { "n": "沙发", "f": "assets/jjwxc-emoji/079.png" },
        { "n": "比心", "f": "assets/jjwxc-emoji/080.png" },
        { "n": "点赞", "f": "assets/jjwxc-emoji/081.png" },
        { "n": "鼓掌", "f": "assets/jjwxc-emoji/082.png" },
        { "n": "666", "f": "assets/jjwxc-emoji/083.png" },
        { "n": "摆手", "f": "assets/jjwxc-emoji/084.png" },
        { "n": "合十", "f": "assets/jjwxc-emoji/085.png" },
        { "n": "抱拳", "f": "assets/jjwxc-emoji/086.png" },
        { "n": "心碎", "f": "assets/jjwxc-emoji/087.png" },
        { "n": "红心", "f": "assets/jjwxc-emoji/088.png" },
        { "n": "橙心", "f": "assets/jjwxc-emoji/089.png" },
        { "n": "黄心", "f": "assets/jjwxc-emoji/090.png" },
        { "n": "绿心", "f": "assets/jjwxc-emoji/091.png" },
        { "n": "青心", "f": "assets/jjwxc-emoji/092.png" },
        { "n": "蓝心", "f": "assets/jjwxc-emoji/093.png" },
        { "n": "紫心", "f": "assets/jjwxc-emoji/094.png" },
        { "n": "粉心", "f": "assets/jjwxc-emoji/095.png" }
    ];
    function entries() { return EMOJIS.map((e, i) => ({ n: e.n, f: e.f, idx: i })); }
    window.JjwxcEmoji = { GROUP: GROUP, EMOJIS: EMOJIS, entries: entries, count: () => EMOJIS.length };

    // 首次升级：把整套晋江表情作为「我的表情」里的一个普通分组装进去（和手动添加的表情完全一样，
    // 在 表情管理 里可以单独删表情，也可以整个分组删掉）。用 db.jjwxcStickerPack 记住「已经装过一次」，
    // 用户把分组删掉后不会再自动补回来。
    async function ensureInstalled() {
        if (typeof db === 'undefined') return false;
        if (typeof window.mieEnsureTablesLoaded === 'function') {
            try { await window.mieEnsureTablesLoaded(['myStickers']); } catch (e) { }
        }
        if (db.jjwxcStickerPack && db.jjwxcStickerPack.installed) return false;
        const list = Array.isArray(db.myStickers) ? db.myStickers : (db.myStickers = []);
        const exists = list.some(s => s && ((s.id && String(s.id).indexOf('jjwx_') === 0) || s.group === GROUP));
        if (!exists) {
            const fresh = EMOJIS.map((e, i) => ({
                id: 'jjwx_' + String(i + 1).padStart(3, '0'),
                name: e.n,
                data: e.f,
                group: GROUP,
                lastUsedTime: 0
            }));
            list.push(...fresh);
            if (!Array.isArray(db.stickerGroups)) db.stickerGroups = [];
            if (db.stickerGroups.indexOf(GROUP) < 0) db.stickerGroups.push(GROUP);
        }
        db.jjwxcStickerPack = { installed: true, version: 1, count: exists ? 0 : EMOJIS.length, at: Date.now() };
        return true;
    }
    window.JjwxcStickers = { GROUP: GROUP, ensureInstalled: ensureInstalled };
})();
