// --- 钱包 APP ---
// 余额与明细统一存在 db.wallet（globalSettings 的 wallet 键）
//
// 零钱 + 三张银行卡（2026-12-25）：
//   · 三张卡不再分主卡 / 副卡，分别是：建设银行卡（paypal）、工商银行卡（wise）、农业银行卡（stripe）。
//   · 所有收入（充值、角色转账、红包、退款……）默认全部进「零钱」；银行卡只有点「提现」时才会进钱。
//   · 「提现」：从零钱提现到任意一张银行卡，零钱减少、选中的银行卡增加。
//   · 每张卡可以自定义颜色（存 hex，卡面渐变在 JS 里算好写进内联 --uw-* 变量）。
//   · 付款时默认用零钱，也可以改选三张银行卡中的任意一张（Wallet.setPendingPayCard / payCardId）。

const WALLET_MAX_RECORDS = 300;
const WALLET_CHANGE_ID = 'change'; // 零钱（内部 id；旧卡 id 保持不变，兼容旧数据）

let walletFilter = 'all';

// 三张银行卡的固定身份（内部 id 沿用原来的 paypal / wise / stripe，只改展示名字）
const WALLET_CARD_DEFS = [
    {
        id: 'paypal', name: '建设银行卡', short: '建设银行',
        number: '6217 0000 0045 0094', hotline: '95533', wordmark: 'CCB',
        baseHex: '#9fc9ee', logoColor: '#0b5ca8',
        grad: 'linear-gradient(135deg, #eef8ff 0%, #bfdcf6 35%, #93c4ee 65%, #d9ecfb 100%)'
    },
    {
        id: 'wise', name: '工商银行卡', short: '工商银行',
        number: '6222 0213 2026 8810', hotline: '95588', wordmark: 'ICBC',
        baseHex: '#f3b5d0', logoColor: '#c8161d',
        grad: 'linear-gradient(135deg, #fff0f6 0%, #f8c9dc 35%, #e9a6c3 65%, #fbe0ec 100%)'
    },
    {
        id: 'stripe', name: '农业银行卡', short: '农业银行',
        number: '6228 4800 2026 1111', hotline: '95599', wordmark: 'ABC',
        baseHex: '#ffffff', logoColor: '#0b8a44',
        grad: 'linear-gradient(135deg, #ffffff 0%, #fbfcfd 35%, #eef1f5 65%, #ffffff 100%)'
    }
];
const WALLET_DEFAULT_FRONT = 'paypal'; // 钱包围兜里默认排最前面的那张卡（不再是「主卡」，只是展示顺序）

// 换色面板里的预设色（存 hex，卡面渐变自动算）
const WALLET_COLOR_PRESETS = [
    { name: '樱花粉', hex: '#f4a6c1' },
    { name: '蜜桃橙', hex: '#f5ab72' },
    { name: '奶油黄', hex: '#f2d071' },
    { name: '薄荷绿', hex: '#8fd8b8' },
    { name: '天空蓝', hex: '#86c5f0' },
    { name: '雾霾蓝', hex: '#8fa8c8' },
    { name: '薰衣草', hex: '#b9a4ea' },
    { name: '莓果紫', hex: '#9a7bd0' },
    { name: '珊瑚红', hex: '#ee8d84' },
    { name: '可可棕', hex: '#b58e72' },
    { name: '抹茶绿', hex: '#9bbf8a' },
    { name: '曜石黑', hex: '#30343c' }
];

// React Bits ReflectiveCard 外观（与官方组件参数一一对应，预设同官方 demo）：
// 默认按用户指定的 satin 预设：roughness 0.5 / blurStrength 14 / glare 0.4。
// 每张银行卡单独保存，钱包主页、支付选卡、放大预览、外观定制实时预览全部使用这一套金属卡面。
const WALLET_LOOK_DEFAULTS = {
    preset: 'satin',
    theme: 'light',
    metalness: 1,
    roughness: 0.5,
    blurStrength: 14,
    grayscale: 1,
    warp: 0.6,
    warpScale: 1,
    shine: 1,
    bevel: 3,
    glare: 0.4,
    enableTilt: true,
    tiltStrength: 12,
    intro: true,
    radius: 24,
    source: 'video'
};
// 官方 demo 的 LOOK 基准值（切换预设时先回到这里，再叠加预设参数）
const WALLET_LOOK_BASE = {
    metalness: 1,
    roughness: 0.3,
    blurStrength: 6,
    grayscale: 1,
    warp: 0.6,
    warpScale: 1,
    shine: 1,
    bevel: 3,
    glare: 0.5,
    tiltStrength: 12,
    radius: 24,
    enableTilt: true,
    intro: true
};
const WALLET_LOOK_PRESETS = [
    { id: 'steel', name: '钢面', en: 'Steel', patch: {} },
    { id: 'brushed', name: '拉丝', en: 'Brushed', patch: { roughness: 0.85, blurStrength: 8, shine: 1.2 } },
    { id: 'mirror', name: '镜面', en: 'Mirror', patch: { roughness: 0, blurStrength: 1.5, warp: 0.3 } },
    { id: 'gold', name: '金色', en: 'Gold', patch: { shine: 1.1 }, tint: '#f3cf8a' },
    { id: 'rose', name: '玫瑰', en: 'Rose', patch: {}, tint: '#f1b9a4' },
    { id: 'satin', name: '缎面', en: 'Satin', patch: { blurStrength: 14, roughness: 0.5, glare: 0.4 } }
];
const WALLET_LOOK_THEMES = [
    { id: 'light', name: '浅银' },
    { id: 'dark', name: '深墨' }
];
// 旧版 Lanyard 挂绳工牌遗留字段：读取时清掉，避免旧参数继续残留
const WALLET_LOOK_LEGACY_KEYS = [
    'finish', 'metal', 'strapColor', 'strapWidth', 'strapLength',
    'cornerRadius', 'gravity', 'damping', 'elasticity', 'breeze'
];

let walletPendingPayCard = '';  // 本次付款选中的卡（只在一次付款流程里有效，不落库）
let walletColorCardId = '';     // 换色面板当前在改哪张卡
let walletScreenActive = false; // 钱包页当前是否处于前台显示（控制摄像头实时反射只在可见时开启）
let walletWithdrawDraft = { to: '' }; // 提现弹层的草稿（选中的卡）

function walletDefaultState() {
    return {
        version: 2,
        balance: 0, // 零钱
        cards: WALLET_CARD_DEFS.map((def) => ({ id: def.id, balance: 0, color: '' })),
        transactions: [],
        cardNumber: '6217 0000 0045 0094',
        cardholder: 'MIE MEMBER',
        updatedAt: 0
    };
}

function walletRound(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}

function walletCardDef(id) {
    return WALLET_CARD_DEFS.find((def) => def.id === id) || null;
}

function walletCardOf(state, id) {
    if (!state || !Array.isArray(state.cards)) return null;
    return state.cards.find((card) => card.id === id) || null;
}

function walletClampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
}

// 单张卡的 ReflectiveCard 外观参数（缺字段 / 旧数据统一回落到默认值）
function walletCardLook(card) {
    const src = card && typeof card === 'object' ? card : {};
    const presetOk = WALLET_LOOK_PRESETS.some((item) => item.id === src.preset);
    return {
        preset: presetOk ? src.preset : WALLET_LOOK_DEFAULTS.preset,
        theme: src.theme === 'dark' ? 'dark' : (src.theme === 'light' ? 'light' : WALLET_LOOK_DEFAULTS.theme),
        metalness: walletClampNumber(src.metalness, 0, 1, WALLET_LOOK_DEFAULTS.metalness),
        roughness: walletClampNumber(src.roughness, 0, 1, WALLET_LOOK_DEFAULTS.roughness),
        blurStrength: walletClampNumber(src.blurStrength, 0, 40, WALLET_LOOK_DEFAULTS.blurStrength),
        grayscale: walletClampNumber(src.grayscale, 0, 1, WALLET_LOOK_DEFAULTS.grayscale),
        warp: walletClampNumber(src.warp, 0, 2, WALLET_LOOK_DEFAULTS.warp),
        warpScale: walletClampNumber(src.warpScale, 0.2, 4, WALLET_LOOK_DEFAULTS.warpScale),
        shine: walletClampNumber(src.shine, 0, 3, WALLET_LOOK_DEFAULTS.shine),
        bevel: walletClampNumber(src.bevel, 0, 16, WALLET_LOOK_DEFAULTS.bevel),
        glare: walletClampNumber(src.glare, 0, 1, WALLET_LOOK_DEFAULTS.glare),
        enableTilt: src.enableTilt !== false,
        tiltStrength: walletClampNumber(src.tiltStrength, 0, 30, WALLET_LOOK_DEFAULTS.tiltStrength),
        intro: src.intro !== false,
        radius: walletClampNumber(src.radius, 0, 40, WALLET_LOOK_DEFAULTS.radius),
        source: src.source === 'studio' ? 'studio' : (src.source === 'camera' ? 'camera' : 'video')
    };
}

// 卡面底色：自定义色优先，没改过就用三张卡自带的浅蓝 / 浅粉 / 白
function walletCardBaseHex(cardId, card) {
    const custom = card && card.color ? normalizeWalletColor(card.color) : '';
    if (custom) return custom;
    const def = walletCardDef(cardId);
    return def && def.baseHex ? def.baseHex : '#ffffff';
}

// 三张银行卡余额合计
function walletCardsTotal(state) {
    if (!state || !Array.isArray(state.cards)) return 0;
    return walletRound(state.cards.reduce((sum, card) => sum + (Number(card.balance) || 0), 0));
}

// 总资产 = 零钱 + 三张银行卡
function walletTotal(state) {
    if (!state) return 0;
    return walletRound((Number(state.balance) || 0) + walletCardsTotal(state));
}

function getWalletState() {
    if (!window.db) return walletDefaultState();
    if (!db.wallet || typeof db.wallet !== 'object') db.wallet = walletDefaultState();
    const state = db.wallet;
    if (!Array.isArray(state.transactions)) state.transactions = [];

    // 旧数据迁移 -> 新模型（零钱 + 三张等权银行卡）：
    //   · 更早的单余额版：原余额全部进零钱，三张卡从 0 开始；
    //   · 多卡版（version 不存在）：原主卡的余额搬进零钱，另外两张副卡的余额保留，总资产不变。
    if (state.version !== 2) {
        if (!Array.isArray(state.cards) || !state.cards.length) {
            const oldBalance = walletRound(state.balance);
            state.cards = WALLET_CARD_DEFS.map((def) => ({ id: def.id, balance: 0, color: '' }));
            state.balance = oldBalance;
        } else {
            const oldMainId = WALLET_CARD_DEFS.some((def) => def.id === state.mainCardId)
                ? state.mainCardId : WALLET_DEFAULT_FRONT;
            const oldMain = walletCardOf(state, oldMainId);
            const moved = oldMain ? walletRound(oldMain.balance) : 0;
            if (oldMain) oldMain.balance = 0;
            state.balance = moved;
        }
        state.version = 2;
    }

    // 补齐缺的卡 / 字段（防止半截数据）
    WALLET_CARD_DEFS.forEach((def) => {
        let card = walletCardOf(state, def.id);
        if (!card) {
            card = { id: def.id, balance: 0, color: '' };
            state.cards.push(card);
        }
        if (!Number.isFinite(Number(card.balance))) card.balance = 0;
        card.balance = walletRound(card.balance);
        if (typeof card.color !== 'string') card.color = '';
        Object.assign(card, walletCardLook(card));
        WALLET_LOOK_LEGACY_KEYS.forEach((key) => { delete card[key]; });
    });
    if (!Number.isFinite(Number(state.balance))) state.balance = 0;
    state.balance = walletRound(state.balance);
    delete state.mainCardId; // 新模型不再有主卡 / 副卡
    if (!state.cardNumber) state.cardNumber = '6217 0000 0045 0094';
    if (!state.cardholder) state.cardholder = 'MIE MEMBER';
    return state;
}

function persistWallet() {
    if (!window.dexieDB) return;
    try {
        dexieDB.globalSettings.put({
            key: 'wallet',
            value: JSON.parse(JSON.stringify(getWalletState()))
        }).catch(() => {});
    } catch (e) {}
}

function walletFormatAmount(value) {
    const n = Math.abs(Number(value) || 0);
    return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* ============ 卡色：hex → 卡面渐变 + 文字颜色 ============ */

function normalizeWalletColor(value) {
    let s = String(value || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split('').map((ch) => ch + ch).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return '';
    return '#' + s.toLowerCase();
}

function walletHexToRgb(hex) {
    const h = normalizeWalletColor(hex).slice(1);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function walletRgbToHex(r, g, b) {
    return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function walletMixHex(a, b, ratio) {
    const A = walletHexToRgb(a);
    const B = walletHexToRgb(b);
    return walletRgbToHex(
        A[0] + (B[0] - A[0]) * ratio,
        A[1] + (B[1] - A[1]) * ratio,
        A[2] + (B[2] - A[2]) * ratio
    );
}

function walletLuminance(hex) {
    const [r, g, b] = walletHexToRgb(hex).map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// 用主色算出一整套卡面变量：亮面高光 / 底色 / 暗面 / 反光 + 墨色（浅卡用深字，深卡用浅字）
function walletCardColorVars(baseHex) {
    const base = normalizeWalletColor(baseHex);
    if (!base) return null;
    const lum = Math.max(0, Math.min(1, walletLuminance(base)));
    const lift = Math.sqrt(lum); // 深色卡少混白，浅色卡多混白
    const hi = walletMixHex(base, '#ffffff', 0.16 + 0.34 * lift);
    const mid = walletMixHex(base, '#ffffff', 0.04 + 0.09 * lift);
    const shade = walletMixHex(base, '#000000', 0.10 + 0.20 * (1 - lum));
    const bounce = walletMixHex(base, '#ffffff', 0.10 + 0.26 * lift);
    const lightCard = lum > 0.5;
    return {
        '--uw-grad': `linear-gradient(135deg, ${hi} 0%, ${mid} 35%, ${shade} 65%, ${bounce} 100%)`,
        '--uw-ink': lightCard ? '#3c3e45' : '#f3f3f6',
        '--uw-type': lightCard ? 'rgba(0,0,0,0.44)' : 'rgba(255,255,255,0.36)',
        '--uw-label': lightCard ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.46)',
        '--uw-nfc': lightCard ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.42)',
        '--uw-border': lightCard ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.24)',
        '--uw-noise': lightCard ? '0.1' : '0.15',
        '--uw-emboss': lightCard
            ? '1px 1px 1px rgba(255,255,255,0.8), -1px -1px 1px rgba(0,0,0,0.2)'
            : '1px 1px 1px rgba(255,255,255,0.2), -1px -1px 1px rgba(0,0,0,0.72)',
        '--uw-shadow': lightCard ? '0 14px 30px rgba(70,60,70,0.35)' : '0 14px 30px rgba(20,20,30,0.45)'
    };
}

function walletDetectCardId(el) {
    if (!el) return '';
    const ds = el.dataset ? el.dataset.card : '';
    if (ds && walletCardDef(ds)) return ds;
    if (el.classList.contains('paypal')) return 'paypal';
    if (el.classList.contains('wise')) return 'wise';
    if (el.classList.contains('stripe')) return 'stripe';
    return '';
}

// 卡面视觉现在完全由 ReflectiveCard 金属卡面负责；这里只同步卡 id，兼容旧的调用点
function walletApplyCardVisual(el, cardState, def) {
    if (!el) return;
    if (def) el.dataset.card = def.id;
    void cardState;
}

// 哪张卡排前面：主卡 = front（最前），另外两张按原始顺序依次 mid / back
function walletSlotsFor(frontId) {
    const ids = WALLET_CARD_DEFS.map((def) => def.id);
    const rest = ids.filter((id) => id !== frontId);
    const slots = {};
    slots[frontId] = 'front';
    if (rest[0]) slots[rest[0]] = 'mid';
    if (rest[1]) slots[rest[1]] = 'back';
    return slots;
}

// 给一整组 .uw-wallet 排槽位（钱包 APP 里 front = 主卡；支付弹层克隆体里 front = 当前选中的付款卡）
function walletApplySlots(walletEl, frontId) {
    if (!walletEl) return;
    walletEl.classList.add('uw-slotted');
    const slots = walletSlotsFor(frontId);
    walletEl.querySelectorAll('.uw-card').forEach((el) => {
        const id = walletDetectCardId(el);
        if (!id) return;
        el.dataset.card = id;
        el.dataset.slot = slots[id] || 'mid';
    });
}

/* ============ 交易记录 ============ */

function walletRecord(options) {
    const state = getWalletState();
    const value = walletRound(options.amount);
    if (!value) return null;

    // 收入（正数）默认进零钱；支出（负数）用指定卡 / 当前付款方式，兜底零钱
    let targetId = options.cardId || (value > 0 ? WALLET_CHANGE_ID : (walletPendingPayCard || WALLET_CHANGE_ID));
    let card = null;
    if (targetId !== WALLET_CHANGE_ID) {
        card = walletCardOf(state, targetId);
        if (!card) {
            targetId = WALLET_CHANGE_ID;
            card = null;
        }
    }
    if (card) {
        card.balance = walletRound(Number(card.balance) + value);
    } else {
        targetId = WALLET_CHANGE_ID;
        state.balance = walletRound((Number(state.balance) || 0) + value);
    }
    state.updatedAt = Date.now();

    const record = {
        id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: options.type || (value > 0 ? 'income' : 'payment'),
        title: options.title || '交易',
        subtitle: options.subtitle || '',
        amount: value,
        cardId: targetId,
        time: Date.now()
    };
    state.transactions.unshift(record);
    if (state.transactions.length > WALLET_MAX_RECORDS) {
        state.transactions.length = WALLET_MAX_RECORDS;
    }

    persistWallet();
    window.dispatchEvent(new CustomEvent('wallet:update'));
    return record;
}

/* ============ 对外 API ============ */

function walletMethodValid(id, state) {
    return id === WALLET_CHANGE_ID || !!walletCardOf(state, id);
}

const Wallet = {
    CARDS: WALLET_CARD_DEFS,
    COLOR_PRESETS: WALLET_COLOR_PRESETS,
    CHANGE_ID: WALLET_CHANGE_ID,
    state: getWalletState,
    // 钱包总资产 = 零钱 + 三张银行卡（跟所有旧代码的「钱包余额够不够」口径兼容）
    balance() {
        return walletTotal(getWalletState());
    },
    total() {
        return walletTotal(getWalletState());
    },
    // 零钱余额（收款、红包默认都进这里；C 模式「我的零钱」也读这个）
    changeBalance() {
        return walletRound(getWalletState().balance);
    },
    cardsTotal() {
        return walletCardsTotal(getWalletState());
    },
    cardDef: walletCardDef,
    card(id) {
        return walletCardOf(getWalletState(), id);
    },
    cardBalance(id) {
        if (id === WALLET_CHANGE_ID) return this.changeBalance();
        return walletRound(walletCardOf(getWalletState(), id)?.balance);
    },
    // 当前付款方式：支付弹层 / 转账确认页里选的卡，没有就用零钱
    payCardId() {
        const state = getWalletState();
        if (walletPendingPayCard && walletMethodValid(walletPendingPayCard, state)) return walletPendingPayCard;
        return WALLET_CHANGE_ID;
    },
    payBalance() {
        return this.cardBalance(this.payCardId());
    },
    setPendingPayCard(id) {
        walletPendingPayCard = walletMethodValid(id, getWalletState()) ? id : '';
    },
    clearPendingPayCard(id) {
        if (!id || !walletPendingPayCard || walletPendingPayCard === id) walletPendingPayCard = '';
    },
    // 当前付款方式够不够（跟 Wallet.spend 同一个口径）
    canAfford(amount) {
        return this.payBalance() + 0.001 >= (Number(amount) || 0);
    },
    canAffordWith(amount, cardId) {
        return this.cardBalance(cardId || WALLET_CHANGE_ID) + 0.001 >= (Number(amount) || 0);
    },
    // 零钱 + 三张卡合计够不够（还没选付款方式之前的粗检查用）
    canAffordAny(amount) {
        return this.balance() + 0.001 >= (Number(amount) || 0);
    },
    spend(amount, options = {}) {
        const value = walletRound(amount);
        if (value <= 0) return true;
        const targetId = options.cardId || this.payCardId();
        if (!walletMethodValid(targetId, getWalletState())) return false;
        if (!this.canAffordWith(value, targetId)) return false;
        walletRecord({ ...options, amount: -value, cardId: targetId });
        return true;
    },
    income(amount, options = {}) {
        const value = walletRound(amount);
        if (value <= 0) return false;
        // 所有收入默认全部进零钱
        walletRecord({ ...options, amount: value, cardId: options.cardId || WALLET_CHANGE_ID });
        return true;
    },
    recharge(amount) {
        return this.income(amount, { type: 'recharge', title: '充值', subtitle: '充值到零钱' });
    },
    // 自定义卡片颜色（传空 = 恢复原色）
    setCardColor(id, color) {
        const state = getWalletState();
        const card = walletCardOf(state, id);
        if (!card) return false;
        const hex = color ? normalizeWalletColor(color) : '';
        if (!color && card.color) {
            card.color = '';
        } else if (hex) {
            card.color = hex;
        } else {
            return false;
        }
        state.updatedAt = Date.now();
        persistWallet();
        window.dispatchEvent(new CustomEvent('wallet:update'));
        return true;
    },
    // 自定义某张卡的 ReflectiveCard 外观（金属预设 / 颜色 / 反射参数）
    setCardLook(id, patch) {
        const state = getWalletState();
        const card = walletCardOf(state, id);
        if (!card || !patch || typeof patch !== 'object') return false;
        const next = walletCardLook(Object.assign(walletCardLook(card), patch));
        Object.assign(card, next);
        state.updatedAt = Date.now();
        persistWallet();
        window.dispatchEvent(new CustomEvent('wallet:update'));
        return true;
    },
    // 提现：从零钱提现到选中的银行卡，总资产不变，记两笔明细（零钱转出 / 银行卡入账）
    withdrawToCard(toId, amount) {
        const state = getWalletState();
        const value = walletRound(amount);
        if (!(value > 0)) return { ok: false, reason: 'amount' };
        if (!toId) return { ok: false, reason: 'card' };
        const to = walletCardOf(state, toId);
        if (!to) return { ok: false, reason: 'card' };
        if (Number(state.balance) + 0.001 < value) return { ok: false, reason: 'insufficient' };

        state.balance = walletRound((Number(state.balance) || 0) - value);
        to.balance = walletRound(Number(to.balance) + value);
        state.updatedAt = Date.now();

        const toDef = walletCardDef(toId);
        const now = Date.now();
        const suffix = Math.random().toString(36).slice(2, 7);
        const recordIn = {
            id: `w_${now}_win_${suffix}`,
            type: 'withdraw_in',
            title: `${toDef.name}入账`,
            subtitle: '零钱提现',
            amount: value,
            cardId: toId,
            time: now
        };
        const recordOut = {
            id: `w_${now}_wout_${suffix}`,
            type: 'withdraw',
            title: `提现到${toDef.name}`,
            subtitle: '从零钱提现',
            amount: -value,
            cardId: WALLET_CHANGE_ID,
            time: now
        };
        state.transactions.unshift(recordIn, recordOut);
        if (state.transactions.length > WALLET_MAX_RECORDS) {
            state.transactions.length = WALLET_MAX_RECORDS;
        }

        persistWallet();
        window.dispatchEvent(new CustomEvent('wallet:update'));
        return { ok: true };
    },
    // 支付密码弹层里的「选付款方式」：默认零钱；扇开后点某张卡选卡，点口袋选回零钱
    // 返回 { getCardId, getBalance, refresh }
    mountPayPicker(clone, host, options = {}) {
        const state = getWalletState();
        let pickedId = walletMethodValid(options.cardId, state) ? options.cardId : WALLET_CHANGE_ID;
        const cards = Array.prototype.slice.call(clone.querySelectorAll('.uw-card'));
        const captionEl = clone.querySelector('.uw-balance-caption');
        const valueEl = clone.querySelector('.uw-balance-real span') || clone.querySelector('.uw-balance-real');
        const walletRoot = clone.classList.contains('uw-wallet') ? clone : clone.querySelector('.uw-wallet');
        if (walletRoot) walletRoot.classList.add('uw-slotted');
        if (host) host.classList.add('uw-pay');

        const paint = () => {
            if (walletRoot) walletApplySlots(walletRoot, pickedId === WALLET_CHANGE_ID ? WALLET_DEFAULT_FRONT : pickedId);
            cards.forEach((el) => {
                const id = walletDetectCardId(el);
                if (!id) return;
                const def = walletCardDef(id);
                const cardState = walletCardOf(state, id) || { id, balance: 0, color: '' };
                walletApplyCardVisual(el, cardState, def);
                walletSyncStackCard(el, cardState);
                el.classList.toggle('uw-picked', id === pickedId);
            });
            const def = walletCardDef(pickedId);
            if (captionEl) captionEl.textContent = pickedId === WALLET_CHANGE_ID ? '零钱' : `付款卡 · ${def ? def.short : ''}`;
            if (valueEl) valueEl.textContent = walletFormatAmount(pickedId === WALLET_CHANGE_ID ? state.balance : (walletCardOf(state, pickedId)?.balance || 0));
        };
        paint();

        // 展开后点某张卡 = 选中它付款（那卡跑到最前面）；还没展开时点卡 = 点钱包（交给外层去扇开）
        cards.forEach((el) => {
            el.addEventListener('click', (e) => {
                const open = clone.classList.contains('uw-open') || (host && host.classList.contains('fan'));
                if (!open) return;
                e.stopPropagation();
                const id = walletDetectCardId(el);
                if (!id || id === pickedId) return;
                pickedId = id;
                paint();
                if (typeof options.onPick === 'function') options.onPick(id);
            });
        });

        // 展开后点口袋（余额那张粉卡）= 选回零钱
        const pocket = clone.querySelector('.uw-pocket');
        if (pocket) {
            pocket.addEventListener('click', (e) => {
                const open = clone.classList.contains('uw-open') || (host && host.classList.contains('fan'));
                if (!open) return;
                e.stopPropagation();
                if (pickedId === WALLET_CHANGE_ID) return;
                pickedId = WALLET_CHANGE_ID;
                paint();
                if (typeof options.onPick === 'function') options.onPick(pickedId);
            });
        }

        return {
            getCardId: () => pickedId,
            getBalance: () => walletRound(pickedId === WALLET_CHANGE_ID ? state.balance : (walletCardOf(state, pickedId)?.balance || 0)),
            refresh: paint,
            destroy() {
                cards.forEach((el) => {
                    if (el.__rcHandle) {
                        try { el.__rcHandle.destroy(); } catch (e) {}
                        el.__rcHandle = null;
                    }
                });
            }
        };
    },
    open: openWalletScreen,
    refresh: renderWalletScreen
};
window.Wallet = Wallet;

const WALLET_ICONS = {
    recharge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    payment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    transfer_out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>',
    transfer_in: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7 7 17"/><path d="M16 17H7V8"/></svg>',
    withdraw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="M7 10.5 12 15.5l5-5"/><path d="M5 19.5h14"/></svg>',
    withdraw_in: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V9"/><path d="M7 13.5 12 8.5l5 5"/><path d="M5 4.5h14"/></svg>',
    redpacket_in: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="13" rx="2"/><path d="M3 8h18"/><path d="M12 8v13"/><path d="M12 8c-1.5-2.6-5.5-2.6-4.5 0"/><path d="M12 8c1.5-2.6 5.5-2.6 4.5 0"/></svg>',
    redpacket_out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="13" rx="2"/><path d="M3 8h18"/><path d="M12 8v13"/><path d="M12 8c-1.5-2.6-5.5-2.6-4.5 0"/><path d="M12 8c1.5-2.6 5.5-2.6 4.5 0"/></svg>',
    refund: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>'
};

const WALLET_ICON_TONES = {
    recharge: 'blue',
    payment: 'orange',
    transfer_out: 'violet',
    transfer_in: 'green',
    withdraw: 'violet',
    withdraw_in: 'green',
    redpacket_in: 'red',
    redpacket_out: 'red',
    refund: 'teal'
};

function escapeWalletText(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

function walletDateLabel(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (timestamp >= todayStart) return '今天';
    if (timestamp >= todayStart - 86400000) return '昨天';
    const prefix = date.getFullYear() === now.getFullYear() ? '' : `${date.getFullYear()}年`;
    return `${prefix}${date.getMonth() + 1}月${date.getDate()}日`;
}

function walletTimeLabel(timestamp) {
    const date = new Date(timestamp);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function maskWalletCardNumber(cardNumber) {
    const digits = String(cardNumber || '').replace(/\s+/g, '');
    if (digits.length < 8) return cardNumber || '6222 •••• •••• 1111';
    const first = digits.slice(0, 4);
    const last = digits.slice(-4);
    return `${first} •••• •••• ${last}`;
}

/* ============ 钱包 APP 界面 ============ */

// 卡片缩略图（我的卡片列表 / 提现选项里的小色块）用的渐变
function walletCardPreview(state, def) {
    const card = walletCardOf(state, def.id);
    const color = card && card.color ? normalizeWalletColor(card.color) : '';
    if (color) {
        const vars = walletCardColorVars(color);
        if (vars) return vars['--uw-grad'];
    }
    return def.grad;
}

function renderWalletCardList(state) {
    const list = document.getElementById('wallet-card-list');
    if (!list) return;
    list.innerHTML = WALLET_CARD_DEFS.map((def) => {
        const card = walletCardOf(state, def.id) || { id: def.id, balance: 0, color: '' };
        const custom = !!(card.color && normalizeWalletColor(card.color));
        const tail = String(def.number || '').replace(/\s+/g, '').slice(-4);
        return `
            <div class="wcard-row" data-card-row="${def.id}">
                <span class="wcard-swatch" style="background:${walletCardPreview(state, def)}"></span>
                <div class="wcard-main">
                    <div class="wcard-name-line">
                        <span class="wcard-name">${escapeWalletText(def.name)}</span>
                    </div>
                    <div class="wcard-sub">储蓄卡 · 尾号 ${tail}</div>
                    <div class="wcard-tools">
                        <button class="wcard-tool" type="button" data-card-color="${def.id}">
                            <span class="wcard-tool-dot" style="background:${walletCardPreview(state, def)}"></span>定制外观
                        </button>
                    </div>
                </div>
                <div class="wcard-balance">¥${walletFormatAmount(card.balance)}</div>
            </div>
        `;
    }).join('');
}

function renderWalletScreen() {
    const screen = document.getElementById('wallet-screen');
    if (!screen) return;

    const state = getWalletState();

    // 钱包页里的三张卡：固定展示顺序（建设银行排最前），颜色/槽位都跟着状态走
    const uwWallet = document.getElementById('uw-wallet');
    if (uwWallet) {
        uwWallet.classList.add('uw-slotted');
        uwWallet.querySelectorAll('.uw-card').forEach((el) => {
            const id = walletDetectCardId(el);
            if (!id) return;
            const def = walletCardDef(id);
            const cardState = walletCardOf(state, id) || { id, balance: 0, color: '' };
            walletApplyCardVisual(el, cardState, def);
            walletSyncStackCard(el, cardState);
        });
        walletApplySlots(uwWallet, WALLET_DEFAULT_FRONT);
    }

    // 粉口袋显示总资产（零钱 + 三张卡）；下方余额面板显示零钱（充值 / 提现都作用在零钱上）
    const totalEls = document.querySelectorAll('#wallet-screen #wallet-total-value');
    totalEls.forEach((el) => { el.textContent = walletFormatAmount(walletTotal(state)); });
    const changeEls = document.querySelectorAll('#wallet-screen #wallet-change-value');
    changeEls.forEach((el) => { el.textContent = walletFormatAmount(state.balance); });

    const numberEls = document.querySelectorAll('#wallet-screen .uw-card-number');
    numberEls.forEach((el) => { el.textContent = state.cardNumber || '6217 0000 0045 0094'; });

    const holderEls = document.querySelectorAll('#wallet-screen .uw-holder');
    holderEls.forEach((el) => { el.textContent = state.cardholder || 'MIE MEMBER'; });

    // 我的银行卡列表（名称、尾号、余额、换色）
    renderWalletCardList(state);

    const countEl = document.getElementById('wallet-history-count');
    if (countEl) countEl.textContent = state.transactions.length ? `共 ${state.transactions.length} 笔` : '';

    const list = document.getElementById('wallet-history-list');
    if (!list) return;

    const filtered = state.transactions.filter((item) => {
        if (walletFilter === 'income') return item.amount > 0;
        if (walletFilter === 'expense') return item.amount < 0;
        return true;
    });

    if (!filtered.length) {
        list.innerHTML = `
            <div class="wallet-empty">
                <div class="wallet-empty-icon">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><path d="M16 15h2"/></svg>
                </div>
                <div class="wallet-empty-title">还没有交易记录</div>
                <div class="wallet-empty-sub">充值或买东西后，每一笔都会记在这里</div>
            </div>
        `;
        return;
    }

    let html = '';
    let lastDateLabel = '';
    filtered.forEach((item) => {
        const dateLabel = walletDateLabel(item.time);
        if (dateLabel !== lastDateLabel) {
            lastDateLabel = dateLabel;
            html += `<div class="wallet-date-divider">${dateLabel}</div>`;
        }

        const icon = WALLET_ICONS[item.type] || WALLET_ICONS.payment;
        const tone = WALLET_ICON_TONES[item.type] || 'gray';
        const isIncome = item.amount > 0;
        const amountText = `${isIncome ? '+' : '-'}¥${walletFormatAmount(item.amount)}`;
        const cardDef = item.cardId ? walletCardDef(item.cardId) : null;
        const cardChip = item.cardId === WALLET_CHANGE_ID
            ? `<span class="wallet-record-card">零钱</span>`
            : (cardDef ? `<span class="wallet-record-card">${escapeWalletText(cardDef.short)}</span>` : '');
        const subText = item.subtitle || walletTimeLabel(item.time);

        html += `
            <div class="wallet-record">
                <div class="wallet-record-icon ${tone}">${icon}</div>
                <div class="wallet-record-main">
                    <div class="wallet-record-title">${escapeWalletText(item.title)}</div>
                    <div class="wallet-record-sub">${cardChip}${escapeWalletText(subText)}</div>
                </div>
                <div class="wallet-record-side">
                    <div class="wallet-record-amount ${isIncome ? 'income' : 'expense'}">${amountText}</div>
                    <div class="wallet-record-time">${item.subtitle ? walletTimeLabel(item.time) : ''}</div>
                </div>
            </div>
        `;
    });

    list.innerHTML = html;
}

function updateWalletFilterUI() {
    document.querySelectorAll('#wallet-screen [data-wallet-filter]').forEach((button) => {
        button.classList.toggle('active', button.dataset.walletFilter === walletFilter);
    });
}

function openWalletScreen() {
    renderWalletScreen();
    updateWalletFilterUI();
    switchScreen('wallet-screen');
}

/* ---------- 充值 ---------- */

let walletSelectedRechargeAmount = 100;

function openWalletRechargeSheet() {
    const modal = document.getElementById('wallet-recharge-modal');
    if (!modal) return;

    const subEl = document.getElementById('wallet-recharge-sub');
    if (subEl) subEl.textContent = '选择金额，立即充进零钱';

    walletSelectedRechargeAmount = 100;
    const customInput = document.getElementById('wallet-custom-amount');
    if (customInput) customInput.value = '';
    document.querySelectorAll('#wallet-amount-grid [data-amount]').forEach((button) => {
        button.classList.toggle('active', Number(button.dataset.amount) === walletSelectedRechargeAmount);
    });

    modal.classList.add('visible');
}

function closeWalletRechargeSheet() {
    const modal = document.getElementById('wallet-recharge-modal');
    if (modal) modal.classList.remove('visible');
}

function confirmWalletRecharge() {
    const customInput = document.getElementById('wallet-custom-amount');
    const customValue = parseFloat(customInput ? customInput.value : '');
    const amount = customValue > 0 ? customValue : walletSelectedRechargeAmount;

    if (!Number.isFinite(amount) || amount <= 0) {
        showToast('请输入充值金额');
        return;
    }
    if (amount > 100000) {
        showToast('单次最多充值 100000 元');
        return;
    }

    Wallet.recharge(amount);
    closeWalletRechargeSheet();
    renderWalletScreen();
    showToast(`已充值 ¥${walletFormatAmount(amount)} 到零钱`);
}

/* ---------- 提现（零钱 → 任选一张银行卡） ---------- */

function renderWalletWithdrawSheet() {
    const state = getWalletState();
    const max = Number(state.balance) || 0;

    const toEl = document.getElementById('wcd-to');
    if (toEl) {
        toEl.innerHTML = WALLET_CARD_DEFS.map((def) => {
            const card = walletCardOf(state, def.id) || { balance: 0 };
            const active = def.id === walletWithdrawDraft.to;
            return `<button class="wct-opt${active ? ' active' : ''}" type="button" data-wcd-card="${def.id}">
                <span class="wct-opt-top"><span class="wct-dot" style="background:${walletCardPreview(state, def)}"></span><span class="wct-opt-name">${escapeWalletText(def.short)}</span></span>
                <span class="wct-opt-bal">¥${walletFormatAmount(card.balance)}</span>
            </button>`;
        }).join('');
    }

    const hintEl = document.getElementById('wcd-hint');
    if (hintEl) {
        hintEl.innerHTML = max > 0
            ? `<b>零钱</b> 可提现 <b>¥${walletFormatAmount(max)}</b>`
            : '<b>零钱</b> 暂无可提现余额，先充值或等收款';
    }
    const amountInput = document.getElementById('wcd-amount');
    if (amountInput) amountInput.placeholder = max > 0 ? `最多 ¥${walletFormatAmount(max)}` : '提现金额';
}

function openWalletWithdrawSheet() {
    const modal = document.getElementById('wallet-withdraw-modal');
    if (!modal) return;
    walletWithdrawDraft = { to: WALLET_CARD_DEFS[0].id };
    const amountInput = document.getElementById('wcd-amount');
    if (amountInput) amountInput.value = '';
    renderWalletWithdrawSheet();
    modal.classList.add('visible');
}

function closeWalletWithdrawSheet() {
    const modal = document.getElementById('wallet-withdraw-modal');
    if (modal) modal.classList.remove('visible');
}

function confirmWalletWithdraw() {
    const amountInput = document.getElementById('wcd-amount');
    const amount = parseFloat(amountInput ? amountInput.value : '');
    const toId = walletWithdrawDraft.to;
    if (!(amount > 0)) {
        showToast('请输入提现金额');
        return;
    }
    if (!toId) {
        showToast('请选择一张银行卡');
        return;
    }
    const result = Wallet.withdrawToCard(toId, amount);
    if (!result.ok) {
        if (result.reason === 'insufficient') showToast('零钱余额不足，先充值或等收款');
        else showToast('提现失败，请检查银行卡和金额');
        return;
    }
    const toDef = walletCardDef(toId);
    closeWalletWithdrawSheet();
    renderWalletScreen();
    showToast(`已从零钱提现 ¥${walletFormatAmount(amount)} 到${toDef.name}`);
}

/* ---------- 钱包设置（主卡 / 换色） ---------- */

function openWalletSettingsSheet() {
    const modal = document.getElementById('wallet-settings-modal');
    if (!modal) return;
    renderWalletCardList(getWalletState());
    modal.classList.add('visible');
}

function closeWalletSettingsSheet() {
    const modal = document.getElementById('wallet-settings-modal');
    if (modal) modal.classList.remove('visible');
}

/* ---------- 自定义卡面：React Bits ReflectiveCard 外观 ---------- */

function walletFormatLookValue(value, digits) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    let text = n.toFixed(Math.max(0, digits || 0));
    if (text.indexOf('.') >= 0) text = text.replace(/\.?0+$/, '');
    return text;
}

const WALLET_LOOK_SLIDERS = [
    { id: 'wcc-metalness', key: 'metalness', digits: 2 },
    { id: 'wcc-roughness', key: 'roughness', digits: 2 },
    { id: 'wcc-blur', key: 'blurStrength', digits: 0 },
    { id: 'wcc-glare', key: 'glare', digits: 2 },
    { id: 'wcc-shine', key: 'shine', digits: 2 },
    { id: 'wcc-grayscale', key: 'grayscale', digits: 2 },
    { id: 'wcc-warp', key: 'warp', digits: 2 },
    { id: 'wcc-warp-scale', key: 'warpScale', digits: 2 },
    { id: 'wcc-bevel', key: 'bevel', digits: 1 },
    { id: 'wcc-tilt', key: 'tiltStrength', digits: 0 },
    { id: 'wcc-corner', key: 'radius', digits: 0 }
];

function walletTintSwatch(hex) {
    const base = normalizeWalletColor(hex);
    if (!base) return '#ffffff';
    return `linear-gradient(135deg, ${walletMixHex(base, '#ffffff', 0.46)} 0%, ${base} 48%, ${walletMixHex(base, '#000000', 0.26)} 100%)`;
}

function renderWalletColorSheet() {
    const state = getWalletState();
    const def = walletCardDef(walletColorCardId);
    if (!def) return;
    const card = walletCardOf(state, def.id) || { color: '' };
    const current = normalizeWalletColor(card.color);
    const look = walletCardLook(card);

    const titleEl = document.getElementById('wcc-title');
    if (titleEl) titleEl.textContent = `自定义 ${def.name}`;

    const presetEl = document.getElementById('wcc-presets');
    if (presetEl) {
        presetEl.innerHTML = WALLET_LOOK_PRESETS.map((item) => (
            `<button class="wcc-chip${look.preset === item.id ? ' active' : ''}" type="button" data-wcc-preset="${item.id}">${escapeWalletText(item.name)}<em>${escapeWalletText(item.en)}</em></button>`
        )).join('');
    }

    const grid = document.getElementById('wcc-grid');
    if (grid) {
        grid.innerHTML = WALLET_COLOR_PRESETS.map((preset) => {
            const active = normalizeWalletColor(current) === preset.hex;
            return `<button class="wcc-swatch${active ? ' active' : ''}" type="button" data-wcc-color="${preset.hex}" aria-label="${escapeWalletText(preset.name)}" title="${escapeWalletText(preset.name)}">
                <span class="wcc-swatch-inner" style="background:${walletTintSwatch(preset.hex)}"></span>
            </button>`;
        }).join('');
    }

    const picker = document.getElementById('wcc-picker');
    const hexEl = document.getElementById('wcc-custom-hex');
    const dotEl = document.getElementById('wcc-custom-dot');
    const baseHex = normalizeWalletColor(def.baseHex) || '#ffffff';
    if (picker) picker.value = current || baseHex;
    if (hexEl) hexEl.textContent = current ? current.toUpperCase() : '原色';
    if (dotEl) dotEl.style.background = walletTintSwatch(current || baseHex);

    const themeEl = document.getElementById('wcc-theme');
    if (themeEl) {
        themeEl.innerHTML = WALLET_LOOK_THEMES.map((item) => (
            `<button class="wcc-chip${look.theme === item.id ? ' active' : ''}" type="button" data-wcc-theme="${item.id}">${escapeWalletText(item.name)}</button>`
        )).join('');
    }

    const sourceEl = document.getElementById('wcc-source');
    if (sourceEl) {
        const sources = [
            { id: 'video', name: '官方视频反射' },
            { id: 'studio', name: '静默影棚' },
            { id: 'camera', name: '摄像头' }
        ];
        sourceEl.innerHTML = sources.map((item) => (
            `<button class="wcc-chip${look.source === item.id ? ' active' : ''}" type="button" data-wcc-source="${item.id}">${escapeWalletText(item.name)}</button>`
        )).join('');
    }

    WALLET_LOOK_SLIDERS.forEach((item) => {
        const input = document.getElementById(item.id);
        const label = document.getElementById(item.id + '-val');
        if (input) input.value = String(look[item.key]);
        if (label) label.textContent = walletFormatLookValue(look[item.key], item.digits);
    });

    const togglesEl = document.getElementById('wcc-toggles');
    if (togglesEl) {
        const toggles = [
            { key: 'enableTilt', name: '指针倾斜', on: look.enableTilt },
            { key: 'intro', name: '入场扫光', on: look.intro }
        ];
        togglesEl.innerHTML = toggles.map((item) => (
            `<button class="wcc-chip${item.on ? ' active' : ''}" type="button" data-wcc-toggle="${item.key}">${escapeWalletText(item.name)} · ${item.on ? '开' : '关'}</button>`
        )).join('');
    }

    walletSyncLookPreview();
}

function openWalletColorSheet(cardId) {
    const modal = document.getElementById('wallet-color-modal');
    if (!modal || !walletCardDef(cardId)) return;
    walletColorCardId = cardId;
    modal.classList.add('visible');
    renderWalletColorSheet();
}

function closeWalletColorSheet() {
    walletDestroyLookPreview();
    const modal = document.getElementById('wallet-color-modal');
    if (modal) modal.classList.remove('visible');
    walletColorCardId = '';
}

/* ---------- React Bits ReflectiveCard 银行卡挂载（主页 / 支付选卡 / 放大预览 / 实时预览） ---------- */

function walletBankInfo(def) {
    return {
        id: def.id,
        name: def.name,
        short: def.short,
        number: def.number,
        hotline: def.hotline,
        wordmark: def.wordmark,
        logoColor: def.logoColor
    };
}

// 摄像头实时反射只在钱包页可见、App 在前台时才开启；离开钱包页 / 切到后台自动停掉摄像头
function walletCameraAllowed() {
    return walletScreenActive && !document.hidden;
}

function walletEffectiveLook(card) {
    const look = walletCardLook(card);
    if (look.source === 'camera' && !walletCameraAllowed()) look.source = 'video';
    return look;
}

// 摄像头实时反射：没有权限 / 没有摄像头时回落为官方视频反射（与官方 demo 行为一致）
function walletHandleWebcamError(cardId) {
    const state = getWalletState();
    const card = walletCardOf(state, cardId);
    if (!card || walletCardLook(card).source !== 'camera') return;
    Wallet.setCardLook(cardId, { source: 'video' });
    if (typeof showToast === 'function') showToast('摄像头不可用，已切换为视频反射', 2200);
    if (walletColorCardId === cardId) {
        const modal = document.getElementById('wallet-color-modal');
        if (modal && modal.classList.contains('visible')) renderWalletColorSheet();
    }
}

function walletReflectiveOptions(def, card, variant, extra) {
    return {
        bank: walletBankInfo(def),
        holder: 'Fanxiaoqian',
        expiry: '09/29',
        tint: walletCardBaseHex(def.id, card),
        look: walletEffectiveLook(card),
        variant: variant || 'stack',
        flippable: !!(extra && extra.flippable),
        onWebcamError: () => walletHandleWebcamError(def.id)
    };
}

function walletFallbackBankMarkup(options) {
    const bg = normalizeWalletColor(options.tint) || '#e7e7ea';
    return `<div class="rc-fallback-bank" style="--rc-fallback-bg:${bg}">
        <b>${escapeWalletText(options.bank.short)}</b>
        <span>${escapeWalletText(options.bank.number)}</span>
    </div>`;
}

function walletMountBankCard(host, options) {
    if (!host) return null;
    if (window.ReflectiveCardKit && typeof window.ReflectiveCardKit.mountBankCard === 'function') {
        try {
            return window.ReflectiveCardKit.mountBankCard(host, options);
        } catch (err) {
            console.warn('[wallet] ReflectiveCard 挂载失败，使用静态卡面兜底', err);
        }
    }
    host.innerHTML = walletFallbackBankMarkup(options);
    return null;
}

function walletSyncStackCard(el, cardState) {
    if (!el || !el.isConnected) return;
    const id = walletDetectCardId(el);
    if (!id) return;
    const def = walletCardDef(id);
    if (!def) return;
    const card = cardState || { id, balance: 0, color: '' };
    const options = walletReflectiveOptions(def, card, 'stack');
    if (el.__rcHandle) {
        try {
            el.__rcHandle.update(options);
        } catch (err) {
            console.warn('[wallet] 更新钱包银行卡失败', err);
        }
        return;
    }
    el.innerHTML = '';
    el.__rcHandle = walletMountBankCard(el, options);
}

let walletPreviewHandle = null;
let walletPreviewCardId = '';
let walletLookPreviewHandle = null;

// 钱包页可见状态变化 / App 前后台切换时，刷新所有 ReflectiveCard 实例（停止或恢复摄像头实时反射）
function walletSyncCameraLifecycle() {
    const state = getWalletState();
    const uwWallet = document.getElementById('uw-wallet');
    if (uwWallet) {
        uwWallet.querySelectorAll('.uw-card').forEach((el) => {
            const id = walletDetectCardId(el);
            if (!id) return;
            walletSyncStackCard(el, walletCardOf(state, id) || { id, balance: 0, color: '' });
        });
    }
    if (walletLookPreviewHandle && walletColorCardId) {
        const def = walletCardDef(walletColorCardId);
        const card = walletCardOf(state, walletColorCardId);
        if (def && card) {
            try { walletLookPreviewHandle.update(walletReflectiveOptions(def, card, 'sheet')); } catch (e) {}
        }
    }
    if (walletPreviewHandle && walletPreviewCardId) {
        const def = walletCardDef(walletPreviewCardId);
        const card = walletCardOf(state, walletPreviewCardId);
        if (def && card) {
            try { walletPreviewHandle.update(walletReflectiveOptions(def, card, 'preview', { flippable: true })); } catch (e) {}
        }
    }
}

function walletDestroyLookPreview() {
    if (walletLookPreviewHandle) {
        try { walletLookPreviewHandle.destroy(); } catch (e) {}
        walletLookPreviewHandle = null;
    }
    const stage = document.getElementById('wcc-live-stage');
    if (stage) stage.innerHTML = '';
}

function walletSyncLookPreview() {
    if (!walletColorCardId) return;
    const stage = document.getElementById('wcc-live-stage');
    if (!stage) return;
    const state = getWalletState();
    const def = walletCardDef(walletColorCardId);
    const card = walletCardOf(state, walletColorCardId);
    if (!def || !card) return;
    const options = walletReflectiveOptions(def, card, 'sheet');
    if (!walletLookPreviewHandle) {
        stage.innerHTML = '';
        const host = document.createElement('div');
        host.className = 'wcc-live-card';
        stage.appendChild(host);
        walletLookPreviewHandle = walletMountBankCard(host, options);
        return;
    }
    try {
        walletLookPreviewHandle.update(options);
    } catch (err) {
        console.warn('[wallet] 外观定制实时预览更新失败', err);
    }
}

function walletDestroyPreviewHandle() {
    if (walletPreviewHandle) {
        try { walletPreviewHandle.destroy(); } catch (e) {}
        walletPreviewHandle = null;
    }
    walletPreviewCardId = '';
    const stage = document.getElementById('wcp-stage');
    if (stage) stage.innerHTML = '';
}

function openWalletCardPreview(cardId, sourceEl) {
    const overlay = document.getElementById('wallet-card-preview');
    const stage = document.getElementById('wcp-stage');
    if (!overlay || !stage) return;
    const state = getWalletState();
    const card = walletCardOf(state, cardId);
    const def = walletCardDef(cardId);
    if (!card || !def) return;

    walletDestroyPreviewHandle();
    walletPreviewCardId = cardId;

    const nameEl = document.getElementById('wcp-name');
    if (nameEl) nameEl.textContent = def.name;
    const balEl = document.getElementById('wcp-balance');
    if (balEl) balEl.textContent = `¥${walletFormatAmount(card.balance)}`;

    overlay.classList.add('visible');
    overlay.setAttribute('aria-hidden', 'false');

    // 立刻挂载（不等 rAF，避免部分 WebView / 后台标签页里 rAF 暂停导致一直空白）
    const host = document.createElement('div');
    host.className = 'wcp-card-host';
    stage.appendChild(host);
    walletPreviewHandle = walletMountBankCard(host, walletReflectiveOptions(def, card, 'preview', { flippable: true }));

    setTimeout(() => {
        if (overlay.classList.contains('visible')) overlay.classList.add('shown');
    }, 30);
    void sourceEl;
}

function closeWalletCardPreview(keepOpen) {
    const overlay = document.getElementById('wallet-card-preview');
    if (!overlay || !overlay.classList.contains('visible')) return;
    overlay.classList.remove('shown');
    overlay.classList.remove('visible');
    overlay.setAttribute('aria-hidden', 'true');
    const uw = document.getElementById('uw-wallet');
    if (uw && !keepOpen) uw.classList.remove('uw-open');
    setTimeout(() => {
        if (overlay.classList.contains('visible')) return;
        walletDestroyPreviewHandle();
    }, 340);
}

/* ---------- 初始化 ---------- */

function setupWalletApp() {
    if (window.__walletAppReady) return;
    window.__walletAppReady = true;

    // 钱包页可见性：离开钱包页面 / App 退到后台时停掉摄像头实时反射，回来再恢复
    const walletScreenEl = document.getElementById('wallet-screen');
    walletScreenActive = !!(walletScreenEl && walletScreenEl.classList.contains('active'));
    if (walletScreenEl && window.MutationObserver) {
        new MutationObserver(() => {
            const active = walletScreenEl.classList.contains('active');
            if (active === walletScreenActive) return;
            walletScreenActive = active;
            walletSyncCameraLifecycle();
        }).observe(walletScreenEl, { attributes: true, attributeFilter: ['class'] });
    }
    document.addEventListener('visibilitychange', () => {
        walletSyncCameraLifecycle();
    });

    const backBtn = document.getElementById('wallet-back-btn');
    if (backBtn) backBtn.addEventListener('click', () => switchScreen('home-screen'));

    // 点一下钱包 → 扇开三张卡；扇开状态下再点某张卡 → 该卡克隆放大到屏幕中央预览（不是设主卡，设主卡在右上角设置里）。
    const uwWallet = document.getElementById('uw-wallet');
    if (uwWallet) {
        uwWallet.addEventListener('click', (event) => {
            const isOpen = uwWallet.classList.contains('uw-open');
            const cardEl = event.target.closest ? event.target.closest('.uw-card') : null;
            if (!isOpen) {
                uwWallet.classList.add('uw-open');
                return;
            }
            if (cardEl) {
                const cardId = walletDetectCardId(cardEl);
                if (cardId) openWalletCardPreview(cardId, cardEl);
                return;
            }
            uwWallet.classList.remove('uw-open');
        });
    }
    const previewClose = document.getElementById('wcp-close');
    if (previewClose) previewClose.addEventListener('click', (event) => {
        event.stopPropagation();
        closeWalletCardPreview(false);
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeWalletCardPreview(false);
    });

    const rechargeBtn = document.getElementById('wallet-recharge-btn');
    if (rechargeBtn) rechargeBtn.addEventListener('click', openWalletRechargeSheet);

    // 提现
    const withdrawBtn = document.getElementById('wallet-withdraw-btn');
    if (withdrawBtn) withdrawBtn.addEventListener('click', openWalletWithdrawSheet);
    const wcdCancel = document.getElementById('wcd-cancel');
    if (wcdCancel) wcdCancel.addEventListener('click', closeWalletWithdrawSheet);
    const wcdConfirm = document.getElementById('wcd-confirm');
    if (wcdConfirm) wcdConfirm.addEventListener('click', confirmWalletWithdraw);
    const wcdOverlay = document.getElementById('wallet-withdraw-modal');
    if (wcdOverlay) {
        wcdOverlay.addEventListener('click', (event) => {
            if (event.target === wcdOverlay) closeWalletWithdrawSheet();
        });
    }
    const wcdTo = document.getElementById('wcd-to');
    if (wcdTo) {
        wcdTo.addEventListener('click', (event) => {
            const btn = event.target.closest('[data-wcd-card]');
            if (!btn || btn.disabled) return;
            const id2 = btn.dataset.wcdCard;
            if (!id2 || walletWithdrawDraft.to === id2) return;
            walletWithdrawDraft.to = id2;
            renderWalletWithdrawSheet();
        });
    }
    const wcdAll = document.getElementById('wcd-all');
    if (wcdAll) {
        wcdAll.addEventListener('click', () => {
            const amountInput = document.getElementById('wcd-amount');
            if (!amountInput) return;
            const max = Number(getWalletState().balance) || 0;
            amountInput.value = max > 0 ? String(max) : '';
        });
    }

    // 右上角设置：我的银行卡 / 换色（不再有主卡、副卡）
    const settingsBtn = document.getElementById('wallet-settings-btn');
    if (settingsBtn) settingsBtn.addEventListener('click', openWalletSettingsSheet);
    const wsetDone = document.getElementById('wset-done');
    if (wsetDone) wsetDone.addEventListener('click', closeWalletSettingsSheet);
    const wsetOverlay = document.getElementById('wallet-settings-modal');
    if (wsetOverlay) {
        wsetOverlay.addEventListener('click', (event) => {
            if (event.target === wsetOverlay) closeWalletSettingsSheet();
        });
    }

    // 我的银行卡列表：换颜色
    const cardList = document.getElementById('wallet-card-list');
    if (cardList) {
        cardList.addEventListener('click', (event) => {
            const colorBtn = event.target.closest('[data-card-color]');
            if (colorBtn) openWalletColorSheet(colorBtn.dataset.cardColor);
        });
    }

    // 外观定制面板：金属预设 / 卡面颜色 / 金属底色 / 反射参数 / 交互开关
    const wccGrid = document.getElementById('wcc-grid');
    if (wccGrid) {
        wccGrid.addEventListener('click', (event) => {
            const sw = event.target.closest('[data-wcc-color]');
            if (!sw || !walletColorCardId) return;
            Wallet.setCardColor(walletColorCardId, sw.dataset.wccColor);
            renderWalletColorSheet();
        });
    }
    const wccPicker = document.getElementById('wcc-picker');
    if (wccPicker) {
        wccPicker.addEventListener('input', () => {
            if (!walletColorCardId) return;
            Wallet.setCardColor(walletColorCardId, wccPicker.value);
            renderWalletColorSheet();
        });
    }

    const wccModal = document.getElementById('wallet-color-modal');
    if (wccModal) {
        wccModal.addEventListener('click', (event) => {
            if (event.target === wccModal) {
                closeWalletColorSheet();
                return;
            }
            if (event.target.closest('#wcc-done')) {
                closeWalletColorSheet();
                showToast('已保存外观');
                return;
            }
            if (!walletColorCardId) return;
            if (event.target.closest('#wcc-reset')) {
                Wallet.setCardColor(walletColorCardId, '');
                Wallet.setCardLook(walletColorCardId, Object.assign({}, WALLET_LOOK_DEFAULTS));
                renderWalletColorSheet();
                showToast('已恢复默认外观');
                return;
            }
            const presetBtn = event.target.closest('[data-wcc-preset]');
            if (presetBtn) {
                const preset = WALLET_LOOK_PRESETS.find((item) => item.id === presetBtn.dataset.wccPreset);
                if (!preset) return;
                const state = getWalletState();
                const current = walletCardLook(walletCardOf(state, walletColorCardId));
                const material = Object.assign({}, WALLET_LOOK_DEFAULTS, WALLET_LOOK_BASE, preset.patch, { preset: preset.id });
                Wallet.setCardLook(walletColorCardId, {
                    preset: preset.id,
                    metalness: material.metalness,
                    roughness: material.roughness,
                    blurStrength: material.blurStrength,
                    grayscale: material.grayscale,
                    warp: material.warp,
                    warpScale: material.warpScale,
                    shine: material.shine,
                    bevel: material.bevel,
                    glare: material.glare,
                    theme: current.theme,
                    tiltStrength: current.tiltStrength,
                    radius: current.radius,
                    enableTilt: current.enableTilt,
                    intro: current.intro
                });
                if (preset.tint) Wallet.setCardColor(walletColorCardId, preset.tint);
                renderWalletColorSheet();
                return;
            }
            const themeBtn = event.target.closest('[data-wcc-theme]');
            if (themeBtn) {
                Wallet.setCardLook(walletColorCardId, { theme: themeBtn.dataset.wccTheme });
                renderWalletColorSheet();
                return;
            }
            const sourceBtn = event.target.closest('[data-wcc-source]');
            if (sourceBtn) {
                Wallet.setCardLook(walletColorCardId, { source: sourceBtn.dataset.wccSource });
                renderWalletColorSheet();
                return;
            }
            const toggleBtn = event.target.closest('[data-wcc-toggle]');
            if (toggleBtn) {
                const key = toggleBtn.dataset.wccToggle;
                const state = getWalletState();
                const current = walletCardLook(walletCardOf(state, walletColorCardId));
                Wallet.setCardLook(walletColorCardId, { [key]: !current[key] });
                renderWalletColorSheet();
                return;
            }
        });
        wccModal.addEventListener('input', (event) => {
            if (!walletColorCardId) return;
            const target = event.target;
            if (!target || !target.id) return;
            const slider = WALLET_LOOK_SLIDERS.find((item) => item.id === target.id);
            if (!slider) return;
            Wallet.setCardLook(walletColorCardId, { [slider.key]: Number(target.value) });
            renderWalletColorSheet();
        });
    }

    // 右上角明细按钮 → 打开全屏明细页
    const openDetail = () => {
        const screen = document.getElementById('wallet-detail-screen');
        if (!screen) return;
        // 刷新列表再打开
        renderWalletScreen();
        screen.classList.add('visible');
    };
    const closeDetail = () => {
        const screen = document.getElementById('wallet-detail-screen');
        if (screen) screen.classList.remove('visible');
    };
    const detailBtn = document.getElementById('wallet-detail-btn');
    if (detailBtn) detailBtn.addEventListener('click', openDetail);
    const detailBack = document.getElementById('wallet-detail-back');
    if (detailBack) detailBack.addEventListener('click', closeDetail);

    const cancelBtn = document.getElementById('wallet-recharge-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', closeWalletRechargeSheet);

    const confirmBtn = document.getElementById('wallet-recharge-confirm');
    if (confirmBtn) confirmBtn.addEventListener('click', confirmWalletRecharge);

    const overlay = document.getElementById('wallet-recharge-modal');
    if (overlay) {
        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) closeWalletRechargeSheet();
        });
    }

    document.querySelectorAll('#wallet-amount-grid [data-amount]').forEach((button) => {
        button.addEventListener('click', () => {
            walletSelectedRechargeAmount = Number(button.dataset.amount) || 0;
            const customInput = document.getElementById('wallet-custom-amount');
            if (customInput) customInput.value = '';
            document.querySelectorAll('#wallet-amount-grid [data-amount]').forEach((item) => {
                item.classList.toggle('active', item === button);
            });
        });
    });

    document.querySelectorAll('#wallet-screen [data-wallet-filter]').forEach((button) => {
        button.addEventListener('click', () => {
            walletFilter = button.dataset.walletFilter;
            updateWalletFilterUI();
            renderWalletScreen();
        });
    });

    window.addEventListener('wallet:update', () => {
        if (document.getElementById('wallet-screen')) renderWalletScreen();
    });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) renderWalletScreen();
    });

    renderWalletScreen();
}

window.openWalletScreen = openWalletScreen;
window.setupWalletApp = setupWalletApp;
window.Wallet = Wallet;

document.addEventListener('DOMContentLoaded', () => {
    setupWalletApp();
});
