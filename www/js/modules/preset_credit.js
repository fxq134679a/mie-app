/* ===== 预设的作者署名 / 底子来源 =====
   对齐糯叽叽的分享署名体系，数据都挂在预设对象上：
       preset.author       署名（空 = 未署名）
       preset.authorLocked 作者锁：导入来的预设为 true，署名只读、不能改
       preset.credits      底子来源数组，每项 { name, author, official?, parts? }
                           一项都删不掉，只会往后追加

   几个规则（照糯叽叽来）：
       1. 导入别人的预设 → 作者署名锁死（authorLocked = true），连同文件里的 credits 一起收下
       2. 另存副本 → 新副本作者清空（署你自己的名），底子来源里追加一条原预设：
          内置预设记「官方」，有署名或是锁着的记「原预设名 · 原作者」
       3. 导出 → 带上 author 和 credits；导入方会自动锁作者
       4. 导入「板块 / 正则」或跨预设复制板块 → 底子来源追加一条「《来源预设》· 原作者 (部分板块)」
          （来源没有署名也没锁，就不记）
       5. 「按作者整理」把没归档、有署名的预设放进以作者命名的文件夹（逻辑在 preset_app.js，这里只给判断）

   这个文件只做纯数据加工，不碰 DOM、不碰 storage。 */
(function () {
    'use strict';

    function trim(v) { return String(v == null ? '' : v).trim(); }

    /* 只留认识的字段、去掉首尾空格、丢掉空项 */
    function norm(credits) {
        return (Array.isArray(credits) ? credits : [])
            .filter(c => c && typeof c === 'object')
            .map(c => {
                const o = { name: trim(c.name), author: trim(c.author) };
                if (c.official) o.official = true;
                if (c.parts) o.parts = true;
                return o;
            })
            .filter(o => o.name || o.author || o.official);
    }

    /* 合并两个来源列表，按 name + author + official 去重 */
    function merge(a, b) {
        const out = norm(a);
        norm(b).forEach(c => {
            const dup = out.some(x => x.name === c.name && x.author === c.author && !!x.official === !!c.official);
            if (!dup) out.push(c);
        });
        return out;
    }

    /* 一条来源的人话写法： 《名字》 · 官方/作者/未署名作者 (部分板块) */
    function label(c) {
        if (!c) return '';
        const nm = c.name ? '《' + c.name + '》' : '';
        const who = c.official ? '官方' : (c.author || '未署名作者');
        return nm + ' · ' + who + (c.parts ? ' (部分板块)' : '');
    }

    /* 这个预设自己该被记成什么样的「底子」：内置 = 官方；有署名或锁着 = 名字+作者；否则不记 */
    function selfCredit(p) {
        if (!p) return null;
        if (p.isDefault || p.builtin) return { name: trim(p.name), author: '', official: true };
        if (p.authorLocked || trim(p.author)) return { name: trim(p.name), author: trim(p.author) };
        return null;
    }

    /* 另存副本时该写进新副本的三个字段 */
    function copyFields(src) {
        const sc = selfCredit(src);
        return {
            author: '',
            authorLocked: false,
            credits: merge(src && src.credits, sc ? [sc] : [])
        };
    }

    /* 导入预设时该写进新预设的三个字段（作者锁死） */
    function importFields(raw) {
        return {
            author: trim(raw && raw.author),
            authorLocked: true,
            credits: norm(raw && raw.credits)
        };
    }

    /* 导出时带上的字段 */
    function exportFields(p) {
        return {
            author: trim(p && p.author),
            credits: norm(p && p.credits)
        };
    }

    /* 导入「板块 / 正则」或跨预设复制板块时，该追加进目标预设的来源列表
       兼容两种形状：parts 档的 {sourceName, sourceLocked} 和预设对象的 {name, authorLocked} */
    function partsCredit(data) {
        if (!data) return [];
        const locked = !!(data.sourceLocked || data.authorLocked);
        if (!trim(data.author) && !locked) return [];
        return [{ name: trim(data.sourceName || data.name), author: trim(data.author), parts: true }];
    }

    /* 把 import 来的 parts 来源记到目标预设上：文件自带的 credits + 它自己这一条 */
    function mergeParts(preset, data) {
        if (!preset || !data) return;
        const add = merge(data.credits, partsCredit(data));
        if (!add.length) return;
        preset.credits = merge(preset.credits, add);
    }

    window.PresetCredits = {
        trim: trim,
        norm: norm,
        merge: merge,
        label: label,
        selfCredit: selfCredit,
        copyFields: copyFields,
        importFields: importFields,
        exportFields: exportFields,
        partsCredit: partsCredit,
        mergeParts: mergeParts
    };
})();