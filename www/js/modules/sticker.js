// --- 表情包管理 (js/modules/sticker.js) ---

// 颜文字数据
const KAOMOJI_DATA = [
  {"name":"抱抱","items":["꜀(˘꒳˘ ꜀)","(っ꒪ཀ꒪)っ","꜀(^. .^꜀  )꜆੭","─=≡Σ((( つ•̀ω•́)つ"]},
  {"name":"坏","items":["(￢‿￢)","(→_→)","(◔_◔)","( ¬  ¬˶)","(￢、)"]},
  {"name":"震惊","items":["| ू•ૅω•́)ᵎᵎ","| ू•ૅω•́)ﾉ","=͟͟͞͞ʕ ⸝⸝⸝⁰ ༝ ⁰ ʔ",".(꒪꒪)？","◔‸？","(⑉0-0⑉)","=͟͟͞͞(⌓꒪*)","♡°͈▵°͈)","Σ(๑°꒳°๑)ᵎᵎ","(°ー°〃)","(๑°⌓°)","(´⊙ω⊙`)","( ゜- ゜)つロ","(⊙o⊙)","◍ᯅ⁰◍ .ᐟ.ᐟ","(ﾟДﾟﾟдﾟ)!?","{{(°△°; \"}}!","₍⸍•д•⸌₎","(′ʘ⌄ʘ‵)","( ˚ཫ˚ )","(◍꒳꒪◍)՞","⁉️(ᴼ ▯ᵒ◍)","(ૈ  ᵒ̌▱๋ᵒ̌ )ૈ=͟͟͞͞ ","⁽⁽◞(ͦᴗ̵̍ͦ=͟͟͞ ꒪ͦᴗ̵̍꒪ͦ)◟⁾⁾"]},
  {"name":"迷惑","items":["(˘•ω•˘ )？","( ´◔ ‸◔')"]},
  {"name":"无奈","items":["╮( •́ω•̀ )╭","(-ι_- )","(´-﹏-`；)"]},
  {"name":"尴尬","items":["(•́ω•̀ ٥)","⦁֊⦁꧞","(´･ω･`)"]},
  {"name":"冷脸萌","items":["(ㅍ_ㅍ)","(•̅灬•̅ )","(҂`･ｪ･´)","՞˶･֊･˶՞","(⩌⩌)","(ᐡ.ᯣกᐡ)","( ˶˙ ᴥ ˙ )","՞⩌⩌՞","ᗜ - ᗜ","=⩌⩊=","( ᓀ◞ᓂ..)","Ծ‸Ծ","(ᯣ_ᯣ)","(눈_눈)"]},
  {"name":"亲亲","items":["( ˘ ³˘)","(づ￣ ³￣)づ～","❤´｀","(๑˘ ³๑)♡","( ˘ ³˘)〜♡〜(˘ε˘ )","(⸝⸝> 3( / _ ᖛ )","(  ^   )ε・ )","(⸝> ૩(>_<⸝⸝)","(ˆ⸝> ꇴ <ˆ)ε <⸝⸝ˆ)",":(っ´ᾥ´)`ᾥ´c):","( ˘ ³˘))`꒳' 𓂂)"]},
  {"name":"捂脸","items":["(っ´꒳´c)","(っ˘ω˘ς )"]},
  {"name":"害羞","items":["꒰⌗´͈ ᵕ `͈⌗꒱","(ᐥᐜᐥ)♡︎ᐝ","₍⸝⸝•ω•⸝⸝ᐢ","(՞,,⁃  ⁃,,՞)","すき (◍ˊ⩊ˋ◍)","(● ˘∇ ˘●)","(＊❛ω❛＊)","( ᵔ ᗜ ᵔ˶ )","(•́⌄•́)૭✧","૮ྀི⸝⸝ɞ̴̶̷ ·̫ ⸝⸝꒱ྀིა","(ꈍꈍ","♪ *ꈍꈍ)ﾉ","ʕ ⸝⸝⁰⃙̴ ༝ ⃚⃙̴ ʔ","ʕ ⸝⸝⸝⁰ ༝ ⁰ ʔ","ʕ ⸝⸝⸝ ༝ ⁰ ⸝ʔ","(⸝⸝ ╸▵╺⸝⸝)⋆⁺₊⋆","૮(˶ᵔ ᵕ ᵔ)ა","( ´͈  `͈ )◞","*͈͈ˬᴗ͈ෆ","(˶ᵔ ᵕ ˶)"]},
  {"name":"馋","items":["～(￣▽￣～)","(っ˘﹃˘ς)","( ﹃¯ )♡","ˊᜊˋ˶","⸝⸝''⸝⸝՞","(⁎⁍̴̀﹃̴́⁎)","(◍´△`◍)","(◍´O`◍)"]},
  {"name":"严肃","items":["(⑉･̆-･̆⑉)"]},
  {"name":"伤心","items":["(ˆт · тˆ)","(īī ^ īī)","( ˘̩̩ε˘̩ƪ)","(  ⩌⤚⩌ )","/ᐠ> ˕ <マ੭","(｡•́_ก̀｡)","(⸝⸝><⸝⸝)","(っ ̯ -｡)","ˆɞ̴̶̷ . ̴̶̷𓂂 ིྀིྀིི","˃̣̣ก","ᵕ᷄≀ ̠ᵕ᷅","‎꒰ᐢ ｡> ༝ ก ᐢ ꒱","˰̮⛻̴⃠⸝⸝̼⸝֪⛻̴⃠︣","(ᵒ̴̶̷̥́ _ ᵒ̴̶̷̣̥̀)","꧞  ꧞"]},
  {"name":"傲娇","items":["o(´^｀)o"]},
  {"name":"失落","items":["₍ᐢ๑ ̯ᐢ₎"]},
  {"name":"不高兴","items":["๑'~'๑","(▼ヘ▼#)","(‸↼‶)","(๑᷅^‾᷅๑)","(ㅎ‸ㅎ).ᐟ.ᐟ","⦕(>ロ<)⦖","૮₍。·· 。₎ა","૮ - ⤙ - ₎ა","₍ ˃ ⤙ ˂ ₎ა.","(◦`~´◦)","(ྀི･̆･̆⌯)ྀི","-᷅ ⤙ -᷄","(๑`^´๑)"]},
  {"name":"卖萌","items":["ʕ ྀི . . . ིʔᜊ","- ̗̀ʚ ๑'~'๑ ɞ  ̖́-","˚₊*(ˊo̶̶̷̤ . o̴̶̷̤ॢ)*₊˚","(`•ө•´◍)","(･∞･ﾐэ )Э",".+°⊹⁺˖໋⸝⸝  𑣧⃙̴ཻ꙯⃩⃔͡᷍ ⸝𑌻̢⸝̠⸝⃬⸝ ⃙̴ཻ̑⃩⃔⃕᷍ ⸝⸝ ᩚ ˖ᕀ̑⸝͂˖໋̟","ᜊ(♡ ¯꒳​¯ )","ᜊ( ´꒳` )ᜊ","૮꒰ • ༝ •˶꒱ა ♡","⊹⁺˖໋̟⸝⸝  𑣧⃙̴ཻ꙯⃩⃔͡᷍ ⸝𑌻̢⸝̠⸝⃬⸝ ⃙̴ཻ̑⃩⃔⃕᷍ ⸝⸝ ᩚ ˖ᕀ̑⸝͂˖⁺໋̟⊹","⁺ꉂ  ᳐˶ᵒ ᵕ ˂˶  ᳐ฅ໑ ₊","꒰ঌ⌯'ᵕ'⌯໒","(。•̀ᴗ-)✧","₍՞˶⦁⦁˶՞₎੭ﾞ","𖦹‎´༥`𖦹‎."]},
  {"name":"猫咪","items":["ꉂ ･ ･ ིྀ","ꉂ ᳐˶ ᵕ ˂˶ ฅ","ᓚᘏ","(ᐡ⦁⩊⦁⸝⸝ᐡ )₊୭","^⌯⌯^ ੭","^.  ̫ .^","（𓐍ˊˋ𓐍） ﾞ","₍˄·͈༝·͈˄*₎ ̑̑","₍˄·͈༝·͈˄₎","≽^⦁𖥦^ ≼🐾","^𖥦⌯^ ི","^ ̳- ̫ • ̳^ฅ","^•𐃷•^ฅ","⦮_  ̫ _","^_   ̫  _ ̥`","ฅ՞••՞ฅ"]},
  {"name":"睡觉","items":["ʢᴗ.ᴗʡᶻ","(՞_  ̫ _՞)ᐝ","(´-ωก`)☡z","≡( ε:)","z ₍^_    _^₎","^_   ̫  _ ̥`"," _   ̫  _  ੭"]},
  {"name":"双人","items":["(′。-ω(-ω-。`)","(ˆ .  ̫ . ).  ̫ . ꜀ˆ)","(/^-^(^ ^*)/","ɷ(   ᳐⊃⦁⦁ )⦁⩊ ⊂  ᳐ )","(ᐡ´• ·̫•)ﾉ(-‧̫ -`)","( U - ·̫ - )ﾉ( •̥ ·̫ •̥Ｕ )","꒰ U - ·̫ - ꒱ﾉ꒰ •̥ · •̥Ｕ ꒱","( - ·̫ - )ﾉ( •̥ ·̫ •̥ )","( ᵕ ⸝⸝- · - )ﾉ( •̥ · •̥⸝ ᵕ )♡","( U⩌⩊)ﾉ( ᴛ ω ᴛＵ )","(  '-' )ノ('ᴗ' Ｕ)","( ू•ૅω•́)ﾉ(ᵒ̴̶̷̥́ _ ᵒ̴̶̷̥̀)","ʕ՞˃ ꇴ ˂˶ ིʔﾉ( ᵒ̴̶̷̥́ _ ᵒ̴̶̷̣̥̀ )","( ᵒ̴̶̷́ _ ᵒ̴̶̷̣̥̀ )꜆੭=͟͟͞͞  (՞˶˃ ꇴ ˂˶ ྀིԅ)","( ・▽・)>♡<( ・▽ ・ )","(ㆆ⩊ㆆ)♡ (⎚灬⎚)","(´･･)ﾉ(._.`)","(╯‵□′)╯︵ /(.□ . \\)","‎⊹ ｡*₍ᐢ .  ̫.ᐢ₎ ₍ᐢ. ̫ .⑅ᐢ₎⊹ ･｡",".°⑅ପ₍ᐢ｡•༝•｡ᐢ₎₍ᐢ｡•༝•｡ᐢ₎ଓ°."]},
  {"name":"丑陋","items":["༼´༎ຶ𓂏༎ຶ༽","（༎ຶ-༎ຶ）","ꈨຶꎁຶ","(;´༎ຶД༎ຶ`)","༎ຶ༎ຶ","(;´༎༎ຶ`)","༼༎ຶ෴༎ຶ","（𓁹𓁹）","༼;´༎ຶ   ༎ຶ","༗.̫̮ ༗","𓃟❤︎","༼༎ຶ_༎ຶ༽ᕗ","（𓁹𓁹)","༼   ༎ຶ ෴ ༎ຶ༽","( ఠൠఠ )ﾉ","༼   ༎ຶ༎ຶ༽","༼ ༎ຶ ෴ ༎ຶ༽","༼    *꒪ั꒪ั*༽༽༾","(◉◞હ̱◟◉)༿"]}
];

// 表情支持多分组：新数据用 groups 数组，旧数据只有 group 字符串时自动兼容
function stickerGroupsOf(s) {
    if (!s) return [];
    if (Array.isArray(s.groups)) return s.groups.filter(g => typeof g === 'string' && g);
    return s.group ? [s.group] : [];
}
function stickerInGroup(s, g) {
    const gs = stickerGroupsOf(s);
    return g ? gs.includes(g) : gs.length === 0;
}
function setStickerGroups(s, arr) {
    if (!s) return;
    const gs = [];
    (Array.isArray(arr) ? arr : []).forEach(g => {
        if (typeof g === 'string' && g && gs.indexOf(g) < 0) gs.push(g);
    });
    s.groups = gs;
    s.group = gs[0] || '';
}

// 颜文字正式存在 db.kaomojiData 里（用户可增删），上面那份只是第一次进来时的出厂种子
// 每条颜文字带稳定 id；同一条可同时挂在多个分类里（各分类里放同一 id 的副本），分类全删时放进隐藏暂存分类，仍会出现在「全部」
let _kaoIdSalt = 0;
function _kaoHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}
function kaoNewItem(text, desc) {
    const t = String(text == null ? '' : text);
    const d = String(desc == null ? '' : desc);
    const id = 'k_' + Date.now().toString(36) + '_' + (_kaoIdSalt++).toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    return { id, t, d };
}
function _kaoNormalizeItem(x, catIdx, itemIdx) {
    const t = kaoText(x);
    const d = kaoDesc(x);
    const id = (x && typeof x === 'object' && x.id) ? String(x.id)
        : ('k_' + _kaoHash(t + '\u0001' + d + '\u0001' + catIdx + '\u0001' + itemIdx));
    if (x && typeof x === 'object' && x.id && x.t !== undefined) return x;
    return { id, t, d };
}
function kaoList() {
    if (!Array.isArray(db.kaomojiData) || db.kaomojiData.length === 0) {
        db.kaomojiData = KAOMOJI_DATA.map(k => ({ name: k.name, items: [...k.items] }));
    }
    const raw = db.kaomojiData;
    raw.forEach((cat, ci) => {
        if (!cat || typeof cat !== 'object') return;
        if (!Array.isArray(cat.items)) cat.items = [];
        cat.items = cat.items.map((x, ii) => (x && typeof x === 'object' && x.id && x.t !== undefined)
            ? x : _kaoNormalizeItem(x, ci, ii));
    });
    return raw;
}

// 一条颜文字是 { id, d: 描述, t: 文本 }；旧数据兼容纯文本
function kaoText(x) { return (x && typeof x === 'object') ? String(x.t || '') : String(x == null ? '' : x); }
function kaoDesc(x) { return (x && typeof x === 'object') ? String(x.d || '') : ''; }

function kaoVisibleCats() {
    return kaoList().filter(c => c && !c.hidden);
}
function kaoPushCat(cat) {
    const raw = kaoList();
    const hi = raw.findIndex(c => c && c.hidden);
    if (hi >= 0) raw.splice(hi, 0, cat);
    else raw.push(cat);
    return cat;
}
function kaoUnfiledCat(create) {
    const raw = kaoList();
    let u = raw.find(c => c && c.hidden);
    if (!u && create) {
        u = { name: '', hidden: true, items: [] };
        raw.push(u);
    }
    return u || null;
}
function kaoAllEntries() {
    const seen = new Set();
    const out = [];
    kaoList().forEach(c => {
        if (!c || !Array.isArray(c.items)) return;
        c.items.forEach(x => {
            const id = x && x.id ? String(x.id) : ('t:' + kaoText(x));
            if (seen.has(id)) return;
            seen.add(id);
            out.push({ id, item: x });
        });
    });
    return out;
}
function kaoItemCats(id) {
    const out = [];
    kaoVisibleCats().forEach(c => {
        if ((c.items || []).some(x => x && x.id === id)) out.push(c.name);
    });
    return out;
}
function kaoFindById(id) {
    for (const c of kaoList()) {
        if (!c || !Array.isArray(c.items)) continue;
        const idx = c.items.findIndex(x => x && x.id === id);
        if (idx >= 0) return { cat: c, index: idx, item: c.items[idx] };
    }
    return null;
}
function kaoAddToCat(cat, item) {
    if (!cat || !item) return false;
    if (!Array.isArray(cat.items)) cat.items = [];
    const id = item.id ? String(item.id) : '';
    if (id && cat.items.some(x => x && x.id === id)) return false;
    const copy = { id: id || kaoNewItem(kaoText(item), kaoDesc(item)).id, t: kaoText(item), d: kaoDesc(item) };
    cat.items.push(copy);
    return true;
}
function kaoRemoveIdFromCat(cat, id) {
    if (!cat || !Array.isArray(cat.items)) return null;
    const idx = cat.items.findIndex(x => x && x.id === id);
    if (idx < 0) return null;
    return cat.items.splice(idx, 1)[0];
}
function kaoRemoveIdEverywhere(id) {
    if (!id) return;
    kaoList().forEach(c => {
        if (!c || !Array.isArray(c.items)) return;
        c.items = c.items.filter(x => !x || x.id !== id);
    });
}

function saveKaomoji() {
    try { saveData(); } catch (e) { /* 存不上也不影响当前会话 */ }
}

// 全部分类打散混在一起（同一条只出现一次，包含分类删完暂存在隐藏区的条目）
function kaoAllMixed() {
    const out = kaoAllEntries().map(e => kaoText(e.item));
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

let currentKaomojiCat = -1;   // -1 = 随机混排，其余为 kaoList() 下标
let kaomojiMixedPool = [];    // 随机顺序定一次，翻列表时不会自己跳
let currentStickerMode = 'sticker'; // 顶部双耳：'sticker' 表情包 / 'kaomoji' 颜文字

const STK_FAV_ID = '__fav__';
const STK_FAV_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5l-1.1-1C6 15.2 3 12.4 3 9.1 3 6.4 5.1 4.3 7.8 4.3c1.6 0 3.2.8 4.2 2 .9-1.2 2.5-2 4.2-2C18.9 4.3 21 6.4 21 9.1c0 3.3-3 6.1-7.9 10.4L12 20.5z"/></svg>';

// 表情/颜文字网格缓存：同一分组再次打开直接复用已建好的节点，不重复创建和绑监听
let _mieStickerGridRev = 0;
const _mieStickerGridCache = new Map();
function _mieInvalidateStickerGridCache() {
    _mieStickerGridRev++;
    _mieStickerGridCache.clear();
}

function refreshKaomojiPool() {
    kaomojiMixedPool = kaoAllMixed();
    _mieInvalidateStickerGridCache();
}

function jjwxcStickerGroupName() {
    return (window.JjwxcStickers && window.JjwxcStickers.GROUP) || '晋江表情';
}

function isJjwxcStickerGroup(g) {
    return !!g && g === jjwxcStickerGroupName();
}

function stickerGroupList() {
    const out = [];
    (db.myStickers || []).forEach(s => stickerGroupsOf(s).forEach(g => {
        if (out.indexOf(g) < 0) out.push(g);
    }));
    return out;
}

function stickerDefaultCategory() {
    const groups = stickerGroupList();
    if (groups.some(isJjwxcStickerGroup)) return jjwxcStickerGroupName();
    const firstCreated = groups.find(g => g !== '全部');
    return firstCreated || STK_FAV_ID;
}

function renderStickerTabs() {
    const tabs = document.getElementById('sticker-mode-tabs');
    if (!tabs) return;
    tabs.querySelectorAll('.stk-ear').forEach(tab => {
        const on = tab.dataset.stkMode === currentStickerMode;
        tab.classList.toggle('active', on);
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
}

function syncStickerDock() {
    const panel = document.getElementById('chat-expansion-panel');
    const area = document.getElementById('panel-sticker-area');
    const open = !!(panel && panel.classList.contains('visible') && area && area.style.display !== 'none');
    const sBtn = document.getElementById('sticker-toggle-btn');
    if (sBtn) sBtn.classList.toggle('active', open);
    renderStickerTabs();
}

function setStickerMode(mode) {
    currentStickerMode = mode === 'kaomoji' ? 'kaomoji' : 'sticker';
    renderStickerCategories();
    renderStickerGrid();
    syncStickerDock();
}

function kaomojiItemsToShow() {
    if (currentKaomojiCat === -1) {
        if (!kaomojiMixedPool.length) refreshKaomojiPool();
        return kaomojiMixedPool;
    }
    const raw = kaoList();
    const cat = raw[currentKaomojiCat];
    return cat && !cat.hidden ? cat.items.map(kaoText) : [];
}

async function setupStickerSystem() {
    const categoryBar = document.getElementById('sticker-category-bar');
    const stickerToggleBtn = document.getElementById('sticker-toggle-btn');
    const modeTabs = document.getElementById('sticker-mode-tabs');

    if (modeTabs && !modeTabs.__stkBound) {
        modeTabs.__stkBound = true;
        modeTabs.addEventListener('click', (e) => {
            const ear = e.target.closest('.stk-ear');
            if (!ear) return;
            const mode = ear.dataset.stkMode;
            if (!mode || mode === currentStickerMode) return;
            setStickerMode(mode);
        });
    }

    if (categoryBar && !categoryBar.__stkBound) {
        categoryBar.__stkBound = true;
        categoryBar.addEventListener('click', (e) => {
            const chip = e.target.closest('.sticker-category-item');
            if (!chip) return;
            const id = chip.dataset.category || '';
            if (currentStickerMode === 'kaomoji') {
                const idx = parseInt(id.replace('kao:', ''), 10);
                currentKaomojiCat = isNaN(idx) ? -1 : idx;
            } else {
                currentStickerCategory = id;
            }
            renderStickerCategories();
            renderStickerGrid();
        });
    }

    const toggleStickerPanel = (ev) => {
        if (ev) ev.preventDefault();
        const msgInput = document.getElementById('message-input');
        if (msgInput) msgInput.blur(); // 强制收起键盘

        const panel = document.getElementById('chat-expansion-panel');
        const area = document.getElementById('panel-sticker-area');
        const shownSticker = !!(panel && panel.classList.contains('visible') && area && area.style.display !== 'none');

        if (shownSticker) {
            showPanel('none');           // 再点一次表情图标：收起
            return;
        }
        currentStickerMode = 'sticker';  // 打开先落在「表情包」，颜文字入口在面板顶部右侧
        showPanel('sticker');            // 关闭 -> 打开 / 功能面板 -> 表情面板
    };

    if (stickerToggleBtn && !stickerToggleBtn.__stkBound) {
        stickerToggleBtn.__stkBound = true;
        stickerToggleBtn.addEventListener('click', toggleStickerPanel);
    }
    syncStickerDock();
}

// —— 颜文字分类浮层（贴在面板上方，液态玻璃）——
let kaoPop = null;
let kaoPopBackdrop = null;

function kaoPopIsOpen() {
    return !!(kaoPop && kaoPop.classList.contains('open'));
}

function kaoCountTotal() {
    return kaoAllEntries().length;
}

function kaoPopChip(text, count) {
    const btn = document.createElement('button');
    btn.className = 'kao-pop-chip';
    const name = document.createElement('span');
    name.textContent = text;
    const num = document.createElement('em');
    num.textContent = count;
    btn.appendChild(name);
    btn.appendChild(num);
    return btn;
}

function fillKaomojiPopup() {
    const chips = kaoPop.querySelector('.kao-pop-chips');
    chips.innerHTML = '';

    const mixed = kaoPopChip('全部', kaoCountTotal());
    if (currentKaomojiCat === -1) mixed.classList.add('on');
    mixed.addEventListener('click', () => {
        currentKaomojiCat = -1;
        refreshKaomojiPool();
        closeKaomojiPopup();
        renderStickerGrid();
    });
    chips.appendChild(mixed);

    kaoList().forEach((cat, idx) => {
        if (!cat || cat.hidden) return;
        const btn = kaoPopChip(cat.name, cat.items.length);
        if (currentKaomojiCat === idx) btn.classList.add('on');
        btn.addEventListener('click', () => {
            currentKaomojiCat = idx;
            closeKaomojiPopup();
            renderStickerGrid();
        });
        chips.appendChild(btn);
    });
}

function createKaomojiPopup() {
    kaoPopBackdrop = document.createElement('div');
    kaoPopBackdrop.className = 'kao-pop-backdrop';
    kaoPopBackdrop.addEventListener('click', closeKaomojiPopup);

    kaoPop = document.createElement('div');
    kaoPop.className = 'kao-pop';

    const title = document.createElement('div');
    title.className = 'kao-pop-title';
    title.textContent = '颜文字分类';
    kaoPop.appendChild(title);

    const chips = document.createElement('div');
    chips.className = 'kao-pop-chips';
    kaoPop.appendChild(chips);

    document.body.appendChild(kaoPopBackdrop);
    document.body.appendChild(kaoPop);
}

function openKaomojiPopup(anchor) {
    const bar = document.getElementById('sticker-category-bar');
    if (!bar) return;
    if (!kaoPop) createKaomojiPopup();
    fillKaomojiPopup();

    const barRect = bar.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const width = Math.min(Math.max(barRect.width - 24, 220), 330);
    let left = barRect.left + 12;
    if (left + width > window.innerWidth - 10) left = Math.max(10, window.innerWidth - 10 - width);

    kaoPop.style.width = width + 'px';
    kaoPop.style.left = left + 'px';
    kaoPop.style.bottom = (window.innerHeight - barRect.top + 10) + 'px';
    kaoPop.style.setProperty('--kao-arrow-x', Math.round(anchorRect.left + anchorRect.width / 2 - left) + 'px');

    kaoPopBackdrop.classList.add('open');
    kaoPop.classList.add('open');
}

function closeKaomojiPopup() {
    if (!kaoPop) return;
    kaoPop.classList.remove('open');
    kaoPopBackdrop.classList.remove('open');
}

function renderStickerCategories() {
    const bar = document.getElementById('sticker-category-bar');
    if (!bar) return;
    bar.innerHTML = '';

    let categories = [];
    if (currentStickerMode === 'kaomoji') {
        const list = kaoList();
        if (currentKaomojiCat < -1 || currentKaomojiCat >= list.length || (currentKaomojiCat >= 0 && list[currentKaomojiCat] && list[currentKaomojiCat].hidden)) currentKaomojiCat = -1;
        categories = [
            { id: 'kao:-1', name: '全部' },
            ...list.map((cat, idx) => (cat && !cat.hidden)
                ? { id: 'kao:' + idx, name: cat.name || ('分组' + (idx + 1)) }
                : null).filter(Boolean)
        ];
    } else {
        const groups = stickerGroupList();
        const jj = groups.find(isJjwxcStickerGroup);
        const created = groups.filter(g => !isJjwxcStickerGroup(g) && g !== '全部');
        categories.push({ id: STK_FAV_ID, name: '收藏', fav: true });
        if (jj) categories.push({ id: jj, name: '晋江', builtin: true });
        created.forEach(g => categories.push({ id: g, name: g }));
        if (db.myStickers.some(s => !stickerGroupsOf(s).length)) categories.push({ id: 'ungrouped', name: '未分类' });
        if (!categories.some(c => c.id === currentStickerCategory)) {
            currentStickerCategory = stickerDefaultCategory();
        }
    }

    const activeId = currentStickerMode === 'kaomoji' ? ('kao:' + currentKaomojiCat) : currentStickerCategory;
    categories.forEach(cat => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `sticker-category-item ${activeId === cat.id ? 'active' : ''}`;
        item.dataset.category = cat.id;
        if (cat.fav) {
            item.classList.add('is-fav');
            item.innerHTML = STK_FAV_SVG;
            item.setAttribute('aria-label', '收藏');
            item.title = '收藏';
        } else {
            item.textContent = cat.name;
        }
        bar.appendChild(item);
    });
    renderStickerTabs();
    syncStickerDock();
}

function renderStickerGrid() {
    const container = document.getElementById('sticker-grid-container');
    if (!container) return;
    container.className = 'sticker-grid';

    // 点击只绑在容器上一次（事件委托），表情/颜文字节点复用时不重复绑监听
    if (!container.__mieStkGridClickBound) {
        container.__mieStkGridClickBound = true;
        container.addEventListener('click', (e) => {
            const kaoItem = e.target.closest ? e.target.closest('.kaomoji-item') : null;
            if (kaoItem) {
                const k = kaoItem.dataset.kao || '';
                const aBox = document.body.classList.contains('a-mode') ? document.getElementById('a-box') : null;
                const input = aBox || document.getElementById('message-input');
                if (!input) return;
                const start = input.selectionStart || 0;
                const end = input.selectionEnd || 0;
                const value = input.value;
                input.value = value.substring(0, start) + k + value.substring(end);
                input.selectionStart = input.selectionEnd = start + k.length;
                try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* ignore */ }
                input.focus();
                return;
            }
            const stickerItem = e.target.closest ? e.target.closest('.sticker-item') : null;
            if (stickerItem && container.contains(stickerItem)) {
                const id = stickerItem.dataset.stickerId || '';
                const sticker = (db.myStickers || []).find(s => s && String(s.id) === id);
                if (sticker) sendSticker(sticker);
            }
        });
    }

    const showCachedNodes = (key, sig, buildNodes) => {
        let record = _mieStickerGridCache.get(key);
        if (!record || record.sig !== sig) {
            record = { sig, nodes: buildNodes() };
            _mieStickerGridCache.set(key, record);
        }
        if (container.__mieGridKey === key && container.__mieGridSig === sig
            && container.__mieGridNodes === record.nodes
            && container.firstElementChild === (record.nodes[0] || null)) {
            return;
        }
        container.textContent = '';
        if (record.nodes.length) {
            const frag = document.createDocumentFragment();
            record.nodes.forEach(node => frag.appendChild(node));
            container.appendChild(frag);
        }
        container.__mieGridKey = key;
        container.__mieGridSig = sig;
        container.__mieGridNodes = record.nodes;
    };

    if (currentStickerMode === 'kaomoji') {
        container.classList.add('kao');
        const items = kaomojiItemsToShow();
        const sig = items.join('\u0001');
        showCachedNodes('kao:' + currentKaomojiCat, sig, () => {
            if (!items.length) return [];
            const grid = document.createElement('div');
            grid.className = 'kaomoji-grid';
            items.forEach(k => {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'kaomoji-item';
                item.textContent = k;
                item.dataset.kao = k;
                grid.appendChild(item);
            });
            return [grid];
        });
        return;
    }

    let stickersToShow = [];
    if (currentStickerCategory === STK_FAV_ID) {
        stickersToShow = db.myStickers.filter(s => s && s.fav);
    } else if (currentStickerCategory === 'ungrouped') {
        stickersToShow = db.myStickers.filter(s => !stickerGroupsOf(s).length);
    } else {
        stickersToShow = db.myStickers.filter(s => stickerGroupsOf(s).includes(currentStickerCategory));
    }

    const isJj = isJjwxcStickerGroup(currentStickerCategory);
    if (isJj) container.classList.add('is-jjwxc');

    if (!stickersToShow.length) {
        // 分组被删/失效时退回默认分组；正常空分组和空收藏保持空白，不加提示文案
        const known = stickerGroupList();
        if (currentStickerCategory !== STK_FAV_ID && currentStickerCategory !== 'ungrouped' && !known.includes(currentStickerCategory)) {
            currentStickerCategory = stickerDefaultCategory();
            renderStickerCategories();
            renderStickerGrid();
            return;
        }
    }

    const sig = stickersToShow.map(s => {
        const data = s.data || '';
        return (s.id || '') + '|' + (s.name || '') + '|' + stickerGroupsOf(s).join(',') + '|' + (s.fav ? '1' : '0') + '|' + data.length + '|' + data.slice(0, 24);
    }).join('\u0001');
    showCachedNodes('stk:' + currentStickerCategory, sig, () => {
        const nodes = [];
        stickersToShow.forEach(sticker => {
            const item = document.createElement('div');
            item.className = 'sticker-item';
            item.dataset.stickerId = sticker.id != null ? String(sticker.id) : '';

            const img = document.createElement('img');
            img.src = sticker.data;
            img.alt = sticker.name || '';
            img.draggable = false;
            img.setAttribute('loading', 'lazy');
            img.setAttribute('decoding', 'async');
            const name = document.createElement('span');
            name.className = 'sticker-item-name';
            name.textContent = sticker.name || '';

            item.appendChild(img);
            item.appendChild(name);
            nodes.push(item);
        });
        return nodes;
    });
}


// 「更多 · 表情包」页改完数据后叫一下，面板这边跟着刷新
window.MieStickerPanel = {
    refreshStickers() {
        _mieInvalidateStickerGridCache();
        closeKaomojiPopup();
        renderStickerCategories();
        renderStickerGrid();
        syncStickerDock();
    },
    refreshKaomoji() {
        currentKaomojiCat = -1;
        _mieInvalidateStickerGridCache();
        refreshKaomojiPool();
        closeKaomojiPopup();
        renderStickerCategories();
        renderStickerGrid();
        syncStickerDock();
    },
    syncDock() {
        syncStickerDock();
    },
    setMode(mode) {
        setStickerMode(mode);
    }
};

async function sendSticker(sticker) {
    const dbSticker = db.myStickers.find(s => s.id === sticker.id);
    if (dbSticker) {
        dbSticker.lastUsedTime = Date.now();
    }

    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const myName = (currentChatType === 'private') ? chat.myName : chat.me.nickname;
    
    const messageContentForAI = `[${myName}发送的表情包：${sticker.name}]`;
    const message = {
        id: `msg_${Date.now()}`,
        role: 'user',
        content: messageContentForAI,
        parts: [{type: 'text', text: messageContentForAI}],
        timestamp: Date.now(),
        stickerData: sticker.data 
    };
    if (currentChatType === 'group') {
        message.senderId = 'user_me';
    }
    chat.history.push(message);
    addMessageBubble(message, currentChatId, currentChatType);
    
    await saveData(); 
    renderChatList();
    
    showPanel('none');
}
