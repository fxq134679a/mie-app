// --- 钱包 APP ---
// 余额与明细统一存在 db.wallet（globalSettings 的 wallet 键）
//
// 多卡版（2026-12-23）：
//   · 三张卡（PAYPAL / WISE / STRIPE）各自有余额，一张主卡 + 两张副卡；主卡永远排在最前面（z 最高、最靠前），
//     收款（充值、别人转来的钱、红包、退款……）默认全部进主卡。
//   · 「提现」：从主卡提现到任一副卡（选一张卡收进去），主卡余额减少、选中的卡增加。
//   · 每张卡可以自定义颜色（存 hex，卡面渐变在 JS 里算好写进内联 --uw-* 变量）。
//   · 付款时（转账 / 付款 / 发红包）在支付密码弹层里点钱包扇开 → 点哪张卡，哪张卡跑到最前面，
//     弹层里显示的是这张卡的余额，输完密码就从这张卡扣钱（Wallet.setPendingPayCard / payCardId）。

const WALLET_MAX_RECORDS = 300;

let walletFilter = 'all';

// 三张卡的固定身份（顺序 = 原本钱包围兜里 前 → 后 的顺序：paypal 浅蓝最前 / wise 黑 / stripe 银白）
const WALLET_CARD_DEFS = [
    {
        id: 'paypal', name: 'PAYPAL 卡', short: 'PAYPAL',
        number: '3312 0045 0094',
        grad: 'linear-gradient(135deg, #dceefc 0%, #a9cfef 35%, #7fb2df 65%, #c3ddf3 100%)'
    },
    {
        id: 'wise', name: 'WISE 卡', short: 'WISE',
        number: '9012 4432 8810',
        grad: 'linear-gradient(135deg, #2b2b2b 0%, #111111 50%, #050505 100%)'
    },
    {
        id: 'stripe', name: 'STRIPE 卡', short: 'STRIPE',
        number: '6222 0913 2026 1111',
        grad: 'linear-gradient(135deg, #fdfdfe 0%, #eceef1 35%, #ccd1d8 65%, #f2f4f6 100%)'
    }
];
const WALLET_DEFAULT_MAIN = 'paypal'; // 原来排在最前面的那张浅蓝卡 = 默认主卡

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

const WALLET_COLOR_VARS = ['--uw-grad', '--uw-ink', '--uw-type', '--uw-label', '--uw-nfc', '--uw-border', '--uw-noise', '--uw-emboss', '--uw-shadow'];

let walletPendingPayCard = '';  // 本次付款选中的卡（只在一次付款流程里有效，不落库）
let walletColorCardId = '';     // 换色面板当前在改哪张卡
let walletWithdrawDraft = { to: '' }; // 提现弹层的草稿（选中的卡）

function walletDefaultState() {
    return {
        balance: 0,
        cards: WALLET_CARD_DEFS.map((def) => ({ id: def.id, balance: 0, color: '' })),
        mainCardId: WALLET_DEFAULT_MAIN,
        transactions: [],
        cardNumber: '6222 0913 2026 1111',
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

function walletTotal(state) {
    if (!state || !Array.isArray(state.cards)) return walletRound(state && state.balance);
    return walletRound(state.cards.reduce((sum, card) => sum + (Number(card.balance) || 0), 0));
}

function getWalletState() {
    if (!window.db) return walletDefaultState();
    if (!db.wallet || typeof db.wallet !== 'object') db.wallet = walletDefaultState();
    const state = db.wallet;
    if (!Array.isArray(state.transactions)) state.transactions = [];

    // 旧数据（只有 balance 一个总余额）→ 迁移成三张卡：原来的总余额整笔记到主卡（默认 PAYPAL 卡，原来最前面那张）
    if (!Array.isArray(state.cards) || !state.cards.length) {
        const oldBalance = walletRound(state.balance);
        if (!WALLET_CARD_DEFS.some((def) => def.id === state.mainCardId)) state.mainCardId = WALLET_DEFAULT_MAIN;
        state.cards = WALLET_CARD_DEFS.map((def) => ({
            id: def.id,
            balance: def.id === state.mainCardId ? oldBalance : 0,
            color: ''
        }));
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
    });
    if (!WALLET_CARD_DEFS.some((def) => def.id === state.mainCardId)) state.mainCardId = WALLET_DEFAULT_MAIN;
    // 总余额始终等于三张卡之和（兼容所有还在读 Wallet.balance() / state.balance 的旧代码）
    state.balance = walletTotal(state);
    if (!state.cardNumber) state.cardNumber = '6222 0913 2026 1111';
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

// 把某张卡的颜色写到 DOM 上（自定义色加 .uw-custom + 内联变量；恢复原色就摘掉）
function walletApplyCardVisual(el, cardState, def) {
    if (!el) return;
    if (def) el.dataset.card = def.id;
    const color = cardState && cardState.color ? normalizeWalletColor(cardState.color) : '';
    if (color) {
        const vars = walletCardColorVars(color);
        if (vars) {
            el.classList.add('uw-custom');
            Object.keys(vars).forEach((key) => el.style.setProperty(key, vars[key]));
            return;
        }
    }
    el.classList.remove('uw-custom');
    WALLET_COLOR_VARS.forEach((key) => el.style.removeProperty(key));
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

    // 收入（正数）默认进主卡；支出（负数）用指定卡 / 当前付款卡，兜底主卡
    const fallbackId = value > 0 ? state.mainCardId : (walletPendingPayCard || state.mainCardId);
    const card = walletCardOf(state, options.cardId) || walletCardOf(state, fallbackId) || state.cards[0];
    card.balance = walletRound(Number(card.balance) + value);
    state.balance = walletTotal(state);
    state.updatedAt = Date.now();

    const record = {
        id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: options.type || (value > 0 ? 'income' : 'payment'),
        title: options.title || '交易',
        subtitle: options.subtitle || '',
        amount: value,
        cardId: card.id,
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

const Wallet = {
    CARDS: WALLET_CARD_DEFS,
    COLOR_PRESETS: WALLET_COLOR_PRESETS,
    state: getWalletState,
    // 三张卡合计（跟以前一样，所有读「钱包余额」的地方继续有效）
    balance() {
        return getWalletState().balance;
    },
    total() {
        return getWalletState().balance;
    },
    cardDef: walletCardDef,
    card(id) {
        return walletCardOf(getWalletState(), id);
    },
    cardBalance(id) {
        return walletRound(walletCardOf(getWalletState(), id)?.balance);
    },
    mainCardId() {
        return getWalletState().mainCardId;
    },
    mainCard() {
        const state = getWalletState();
        return walletCardOf(state, state.mainCardId) || state.cards[0];
    },
    // 当前付款卡：支付弹层里选中的那张（一次付款流程内有效），没有就用主卡
    payCardId() {
        const state = getWalletState();
        if (walletPendingPayCard && walletCardOf(state, walletPendingPayCard)) return walletPendingPayCard;
        return state.mainCardId;
    },
    payBalance() {
        return this.cardBalance(this.payCardId());
    },
    setPendingPayCard(id) {
        walletPendingPayCard = walletCardOf(getWalletState(), id) ? id : '';
    },
    clearPendingPayCard(id) {
        if (!id || walletPendingPayCard === id) walletPendingPayCard = '';
    },
    // 当前付款卡够不够（跟 Wallet.spend 同一个口径）
    canAfford(amount) {
        return this.payBalance() + 0.001 >= (Number(amount) || 0);
    },
    canAffordWith(amount, cardId) {
        return this.cardBalance(cardId) + 0.001 >= (Number(amount) || 0);
    },
    // 三张卡合计够不够（还没选卡之前的粗检查用）
    canAffordAny(amount) {
        return this.balance() + 0.001 >= (Number(amount) || 0);
    },
    spend(amount, options = {}) {
        const value = walletRound(amount);
        if (value <= 0) return true;
        const targetId = options.cardId || this.payCardId();
        if (!this.canAffordWith(value, targetId)) return false;
        walletRecord({ ...options, amount: -value, cardId: targetId });
        return true;
    },
    income(amount, options = {}) {
        const value = walletRound(amount);
        if (value <= 0) return false;
        // 默认收款全部进主卡
        walletRecord({ ...options, amount: value, cardId: options.cardId || getWalletState().mainCardId });
        return true;
    },
    recharge(amount) {
        return this.income(amount, { type: 'recharge', title: '充值', subtitle: '余额充值' });
    },
    // 设为主卡（原来那张自动变成副卡）；钱包里主卡永远排最前
    setMainCard(id) {
        const state = getWalletState();
        if (!walletCardOf(state, id) || state.mainCardId === id) return false;
        state.mainCardId = id;
        state.updatedAt = Date.now();
        persistWallet();
        window.dispatchEvent(new CustomEvent('wallet:update'));
        return true;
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
    // 提现：从主卡提现到选中的卡，总余额不变，记两笔明细（主卡转出 / 目标卡转入）
    withdrawToCard(toId, amount) {
        const state = getWalletState();
        const value = walletRound(amount);
        if (!(value > 0)) return { ok: false, reason: 'amount' };
        const fromId = state.mainCardId;
        if (!toId) return { ok: false, reason: 'card' };
        if (toId === fromId) return { ok: false, reason: 'same' };
        const from = walletCardOf(state, fromId);
        const to = walletCardOf(state, toId);
        if (!from || !to) return { ok: false, reason: 'card' };
        if (Number(from.balance) + 0.001 < value) return { ok: false, reason: 'insufficient' };

        from.balance = walletRound(Number(from.balance) - value);
        to.balance = walletRound(Number(to.balance) + value);
        state.balance = walletTotal(state);
        state.updatedAt = Date.now();

        const toDef = walletCardDef(toId);
        const now = Date.now();
        const suffix = Math.random().toString(36).slice(2, 7);
        const recordIn = {
            id: `w_${now}_win_${suffix}`,
            type: 'withdraw_in',
            title: '主卡提现转入',
            subtitle: '提现',
            amount: value,
            cardId: toId,
            time: now
        };
        const recordOut = {
            id: `w_${now}_wout_${suffix}`,
            type: 'withdraw',
            title: `提现到${toDef.name}`,
            subtitle: '提现',
            amount: -value,
            cardId: fromId,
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
    // 支付密码弹层里的「选卡付款」：传进来的是一份 .uw-wallet 克隆，返回 { getCardId, getBalance, refresh }
    mountPayPicker(clone, host, options = {}) {
        const state = getWalletState();
        let pickedId = options.cardId && walletCardOf(state, options.cardId) ? options.cardId : state.mainCardId;
        const cards = Array.prototype.slice.call(clone.querySelectorAll('.uw-card'));
        const captionEl = clone.querySelector('.uw-balance-caption');
        const valueEl = clone.querySelector('.uw-balance-real span') || clone.querySelector('.uw-balance-real');
        const walletRoot = clone.classList.contains('uw-wallet') ? clone : clone.querySelector('.uw-wallet');
        if (walletRoot) walletRoot.classList.add('uw-slotted');
        if (host) host.classList.add('uw-pay');

        const paint = () => {
            if (walletRoot) walletApplySlots(walletRoot, pickedId);
            cards.forEach((el) => {
                const id = walletDetectCardId(el);
                if (!id) return;
                const def = walletCardDef(id);
                walletApplyCardVisual(el, walletCardOf(state, id) || { id, balance: 0, color: '' }, def);
                el.classList.toggle('uw-picked', id === pickedId);
            });
            const def = walletCardDef(pickedId);
            const card = walletCardOf(state, pickedId);
            if (captionEl) captionEl.textContent = `付款卡 · ${def ? def.short : ''}`;
            if (valueEl) valueEl.textContent = walletFormatAmount(card ? card.balance : 0);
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

        return {
            getCardId: () => pickedId,
            getBalance: () => walletRound(walletCardOf(state, pickedId)?.balance),
            refresh: paint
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
        const isMain = state.mainCardId === def.id;
        const custom = !!(card.color && normalizeWalletColor(card.color));
        return `
            <div class="wcard-row${isMain ? ' is-main' : ''}" data-card-row="${def.id}">
                <span class="wcard-swatch" style="background:${walletCardPreview(state, def)}"></span>
                <div class="wcard-main">
                    <div class="wcard-name-line">
                        <span class="wcard-name">${escapeWalletText(def.name)}</span>
                        <span class="wcard-role ${isMain ? 'main' : 'sub'}">${isMain ? '主卡' : '副卡'}</span>
                    </div>
                    <div class="wcard-sub">${isMain ? '收款默认进这张卡 · 排在最前面' : '排主卡后面'}</div>
                    <div class="wcard-tools">
                        <button class="wcard-tool" type="button" data-card-color="${def.id}">
                            <span class="wcard-tool-dot" style="background:${walletCardPreview(state, def)}"></span>${custom ? '换色' : '换色'}
                        </button>
                        ${isMain ? '' : `<button class="wcard-tool wcard-tool-main" type="button" data-card-main="${def.id}">设为主卡</button>`}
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

    // 钱包页里的三张卡：主卡排最前（data-slot=front），颜色/槽位都跟着状态走
    const uwWallet = document.getElementById('uw-wallet');
    if (uwWallet) {
        uwWallet.classList.add('uw-slotted');
        uwWallet.querySelectorAll('.uw-card').forEach((el) => {
            const id = walletDetectCardId(el);
            if (!id) return;
            const def = walletCardDef(id);
            walletApplyCardVisual(el, walletCardOf(state, id), def);
        });
        walletApplySlots(uwWallet, state.mainCardId);
    }

    // 钱包页里有卡面余额和下方可用余额两个同 id 节点，必须一起刷新；
    // 只更新第一个会导致充值后“可用余额”仍显示 0。
    const balanceEls = document.querySelectorAll('#wallet-screen #wallet-balance-value');
    balanceEls.forEach((el) => { el.textContent = walletFormatAmount(state.balance); });

    const numberEls = document.querySelectorAll('#wallet-screen .uw-card-number');
    numberEls.forEach((el) => { el.textContent = state.cardNumber || '6222 0913 2026 1111'; });

    const holderEls = document.querySelectorAll('#wallet-screen .uw-holder');
    holderEls.forEach((el) => { el.textContent = state.cardholder || 'MIE MEMBER'; });

    // 我的卡片列表（主卡/副卡、余额、换色、设为主卡）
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
        const cardChip = cardDef ? `<span class="wallet-record-card">${escapeWalletText(cardDef.short)}</span>` : '';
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

    const state = getWalletState();
    const mainDef = walletCardDef(state.mainCardId);
    const subEl = document.getElementById('wallet-recharge-sub');
    if (subEl) subEl.textContent = mainDef ? `选择金额，立即充进主卡（${mainDef.name}）` : '选择金额，立即到账';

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
    const mainDef = walletCardDef(getWalletState().mainCardId);
    showToast(`已充值 ¥${walletFormatAmount(amount)}${mainDef ? ` 到${mainDef.name}` : ''}`);
}

/* ---------- 提现 ---------- */

function renderWalletWithdrawSheet() {
    const state = getWalletState();
    const mainId = state.mainCardId;
    const mainDef = walletCardDef(mainId) || WALLET_CARD_DEFS[0];
    const mainCard = walletCardOf(state, mainId);
    const max = mainCard ? Number(mainCard.balance) || 0 : 0;

    const toEl = document.getElementById('wcd-to');
    if (toEl) {
        toEl.innerHTML = WALLET_CARD_DEFS.map((def) => {
            const card = walletCardOf(state, def.id) || { balance: 0 };
            const isMain = def.id === mainId;
            const active = !isMain && def.id === walletWithdrawDraft.to;
            return `<button class="wct-opt${active ? ' active' : ''}${isMain ? ' is-main' : ''}" type="button" data-wcd-card="${def.id}"${isMain ? ' disabled' : ''}>
                <span class="wct-opt-top"><span class="wct-dot" style="background:${walletCardPreview(state, def)}"></span><span class="wct-opt-name">${escapeWalletText(def.short)}</span></span>
                <span class="wct-opt-bal">${isMain ? '主卡' : '¥' + walletFormatAmount(card.balance)}</span>
            </button>`;
        }).join('');
    }

    const hintEl = document.getElementById('wcd-hint');
    if (hintEl) {
        hintEl.innerHTML = max > 0
            ? `<b>主卡 ${escapeWalletText(mainDef.name)}</b> 可提现 <b>¥${walletFormatAmount(max)}</b>`
            : `<b>主卡 ${escapeWalletText(mainDef.name)}</b> 暂无可提现余额，先充值或等收款`;
    }
    const amountInput = document.getElementById('wcd-amount');
    if (amountInput) amountInput.placeholder = max > 0 ? `最多 ¥${walletFormatAmount(max)}` : '提现金额';
}

function openWalletWithdrawSheet() {
    const modal = document.getElementById('wallet-withdraw-modal');
    if (!modal) return;
    const state = getWalletState();
    const toId = WALLET_CARD_DEFS.map((def) => def.id).find((id) => id !== state.mainCardId) || '';
    walletWithdrawDraft = { to: toId };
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
        showToast('请选择一张卡提现进去');
        return;
    }
    const result = Wallet.withdrawToCard(toId, amount);
    if (!result.ok) {
        if (result.reason === 'insufficient') showToast('主卡余额不足，先充值或等收款');
        else showToast('提现失败，请检查卡片和金额');
        return;
    }
    const toDef = walletCardDef(toId);
    closeWalletWithdrawSheet();
    renderWalletScreen();
    showToast(`已从主卡提现 ¥${walletFormatAmount(amount)} 到${toDef.name}`);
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

/* ---------- 自定义卡色 ---------- */

function renderWalletColorSheet() {
    const state = getWalletState();
    const def = walletCardDef(walletColorCardId);
    if (!def) return;
    const card = walletCardOf(state, def.id) || { color: '' };
    const current = normalizeWalletColor(card.color);

    const titleEl = document.getElementById('wcc-title');
    if (titleEl) titleEl.textContent = `给 ${def.name} 换个颜色`;

    const grid = document.getElementById('wcc-grid');
    if (grid) {
        grid.innerHTML = WALLET_COLOR_PRESETS.map((preset) => {
            const vars = walletCardColorVars(preset.hex);
            const active = current === preset.hex;
            return `<button class="wcc-swatch${active ? ' active' : ''}" type="button" data-wcc-color="${preset.hex}" aria-label="${escapeWalletText(preset.name)}" title="${escapeWalletText(preset.name)}">
                <span class="wcc-swatch-inner" style="background:${vars ? vars['--uw-grad'] : preset.hex}"></span>
            </button>`;
        }).join('');
    }

    const picker = document.getElementById('wcc-picker');
    const hexEl = document.getElementById('wcc-custom-hex');
    const dotEl = document.getElementById('wcc-custom-dot');
    const previewHex = current || normalizeWalletColor(def.id === 'paypal' ? '#a9cfef' : (def.id === 'wise' ? '#2b2b2b' : '#ccd1d8'));
    if (picker) picker.value = previewHex;
    if (hexEl) hexEl.textContent = (current || '原色').toUpperCase();
    if (dotEl) dotEl.style.background = current ? walletCardColorVars(current)['--uw-grad'] : def.grad;
}

function openWalletColorSheet(cardId) {
    const modal = document.getElementById('wallet-color-modal');
    if (!modal || !walletCardDef(cardId)) return;
    walletColorCardId = cardId;
    renderWalletColorSheet();
    modal.classList.add('visible');
}

function closeWalletColorSheet() {
    const modal = document.getElementById('wallet-color-modal');
    if (modal) modal.classList.remove('visible');
    walletColorCardId = '';
}

/* ---------- 卡片放大预览 ---------- */

function openWalletCardPreview(cardId, sourceEl) {
    const overlay = document.getElementById('wallet-card-preview');
    const stage = document.getElementById('wcp-stage');
    if (!overlay || !stage || !sourceEl) return;
    const state = getWalletState();
    const card = walletCardOf(state, cardId);
    const def = walletCardDef(cardId);
    if (!card || !def) return;

    // 克隆真实卡面（含自定义颜色的内联变量），去掉九宫格 hover 层，放大后和钱包里长得一模一样
    const node = sourceEl.cloneNode(true);
    node.querySelectorAll('.uw-tr').forEach((el) => el.remove());
    node.removeAttribute('data-slot');
    node.classList.add('wcp-card');
    node.querySelectorAll('canvas.uw-metal-canvas').forEach((c) => c.remove());
    node.classList.remove('uw-metal-live');
    stage.innerHTML = '';
    stage.appendChild(node);
    metalInitCard(node);

    const nameEl = document.getElementById('wcp-name');
    if (nameEl) nameEl.textContent = `${def.name} · ${state.mainCardId === cardId ? '主卡' : '副卡'}`;
    const balEl = document.getElementById('wcp-balance');
    if (balEl) balEl.textContent = `¥${walletFormatAmount(card.balance)}`;

    overlay.classList.add('visible');
    overlay.setAttribute('aria-hidden', 'false');
    // 双 rAF 等 display 生效后再加 .shown，让卡片从扇形里的位置弹出来放大
    requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('shown')));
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
        if (!overlay.classList.contains('visible')) {
            const stage = document.getElementById('wcp-stage');
            if (stage) stage.innerHTML = '';
        }
    }, 380);
}
/* ---------- 初始化 ---------- */

function setupWalletApp() {
    if (window.__walletAppReady) return;
    window.__walletAppReady = true;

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
    const previewOverlay = document.getElementById('wallet-card-preview');
    if (previewOverlay) previewOverlay.addEventListener('click', () => closeWalletCardPreview(false));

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
            if (!btn || btn.disabled || btn.classList.contains('is-main')) return;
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
            const mainCard = walletCardOf(getWalletState(), getWalletState().mainCardId);
            const max = mainCard ? Number(mainCard.balance) || 0 : 0;
            amountInput.value = max > 0 ? String(max) : '';
        });
    }

    // 右上角设置：主卡 / 副卡 / 换色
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

    // 我的卡片列表：设为主卡 / 换颜色
    const cardList = document.getElementById('wallet-card-list');
    if (cardList) {
        cardList.addEventListener('click', (event) => {
            const mainBtn = event.target.closest('[data-card-main]');
            if (mainBtn) {
                const id = mainBtn.dataset.cardMain;
                if (Wallet.setMainCard(id)) {
                    const def = walletCardDef(id);
                    showToast(`已把${def ? def.name : '这张卡'}设为主卡，收款都进这张卡`);
                }
                return;
            }
            const colorBtn = event.target.closest('[data-card-color]');
            if (colorBtn) openWalletColorSheet(colorBtn.dataset.cardColor);
        });
    }

    // 换色面板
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
    const wccReset = document.getElementById('wcc-reset');
    if (wccReset) {
        wccReset.addEventListener('click', () => {
            if (!walletColorCardId) return;
            Wallet.setCardColor(walletColorCardId, '');
            renderWalletColorSheet();
            showToast('已恢复原来的卡面颜色');
        });
    }
    const wccDone = document.getElementById('wcc-done');
    if (wccDone) wccDone.addEventListener('click', closeWalletColorSheet);
    const wccOverlay = document.getElementById('wallet-color-modal');
    if (wccOverlay) {
        wccOverlay.addEventListener('click', (event) => {
            if (event.target === wccOverlay) closeWalletColorSheet();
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
    document.querySelectorAll('#uw-wallet .uw-card').forEach((c) => metalInitCard(c));
}

window.openWalletScreen = openWalletScreen;
window.setupWalletApp = setupWalletApp;
window.Wallet = Wallet;

document.addEventListener('DOMContentLoaded', () => {
    setupWalletApp();
});

/* ---------- 卡面真实金属：WebGL2 流体金属着色器 ----------
 * 拉丝金属卡面：CC0 拉丝钢贴图（ambientCG Metal009）+ 实时棚灯反光（自写 GLSL）：
 * 用域扭曲条纹高度场模拟金属褶皱，再反射「摄影棚地平线 + 两条条形灯」，高光随褶皱自然流动。
 * 无 WebGL2 时自动退回原来的 CSS 渐变（.uw-metal-live 不会加上）。
 */
const METAL_VERT_SRC = `#version 300 es
in vec2 a_pos;
void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }`;

const METAL_FRAG_SRC = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform vec2 u_size;
uniform float u_time;
uniform vec2 u_pointer;
uniform float u_amount;
uniform int u_finish;
uniform sampler2D u_tex;
out vec4 outColor;

float strip(float d, float c, float w){ float x = (d - c) / w; return exp(-x * x); }

vec3 paint(vec2 uv){
    float t = u_time;
    float aspect = u_size.x / max(u_size.y, 1.0);
    vec2 p = vec2((uv.x - .5) * aspect, uv.y - .5);

    /* 真实拉丝钢贴图（ambientCG Metal009，CC0）：横向细纹，r 通道已灰度化 */
    float lum = texture(u_tex, vec2(uv.x * .94 + .03, uv.y * 1.02 + .01)).r;
    float brush = lum - .581;

    /* 棚灯反光带：斜向，缓慢起伏 & 游走；手指位置让它轻轻偏移 */
    float d = p.x * .60 + p.y * 1.02;
    d += .030 * sin(p.x * 2.4 + t * .20) + .014 * sin(p.x * 5.0 - p.y * 2.1 - t * .15);
    d += (u_pointer.x - .5) * .13 + (u_pointer.y - .5) * .06;

    float c1 = -.08 + .32 * sin(t * .10);
    float c2 = .20 + .28 * sin(t * .10 + 2.2);
    float c3 = .44 + .25 * sin(t * .10 + 4.1);
    float cD = -.50 + .30 * sin(t * .10 + 1.0);
    float A = strip(d, c1, .40);
    float B = strip(d, c2, .095);
    float C = strip(d, c3, .022);
    float D = strip(d, cD, .20);
    float R = .30 * A + .28 * B + .30 * C;

    float env = mix(1.015, .92, smoothstep(0., 1., uv.y));
    env *= 1. + .025 * (-p.x);

    vec3 base; float k; vec3 refl = vec3(.98, .99, 1.);
    if (u_finish == 0) { base = vec3(.705, .725, .76); k = .22; }
    else if (u_finish == 2) { base = vec3(.615, .77, .905); k = .20; refl = vec3(.95, .985, 1.); }
    else if (u_finish == 4) { base = vec3(.165, .175, .20); k = .33; refl = vec3(.92, .94, .98); }
    else { base = vec3(.78, .78, .80); k = .42; }

    vec3 c = base * env * (1. - .10 * D) + refl * R * k;
    /* 拉丝纹路直接调制明暗：亮脊反射更亮、暗沟收敛，这是拉丝金属看起来真实的关键 */
    c *= 1. + brush * 1.15;
    return c;
}

void main(){
    vec2 uv = gl_FragCoord.xy / u_res;
    uv.y = 1. - uv.y;
    vec3 c = paint(uv);
    outColor = vec4(clamp(c, 0., 1.), 1.);
}`;

const METAL_KINDS = {
    stripe: { finish: 0, amount: 1.0 },
    paypal: { finish: 2, amount: 1.0 },
    wise: { finish: 4, amount: 0.95 }
};

const metalJobs = [];
let metalRafId = 0;
let metalOverrideTime = null;

function metalCompile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
    }
    return sh;
}

function metalDispose(job) {
    if (!job || job.dead) return;
    job.dead = true;
    const idx = metalJobs.indexOf(job);
    if (idx >= 0) metalJobs.splice(idx, 1);
    try {
        const ext = job.gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
    } catch (e) { /* ignore */ }
}

function metalDraw(job, timeSec) {
    const canvas = job.canvas;
    if (!canvas.isConnected) { metalDispose(job); return; }
    const rect = canvas.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w < 12 || h < 12) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
    }
    const gl = job.gl;
    gl.viewport(0, 0, pw, ph);
    gl.useProgram(job.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, job.buffer);
    gl.enableVertexAttribArray(job.aPos);
    gl.vertexAttribPointer(job.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(job.uRes, pw, ph);
    gl.uniform2f(job.uSize, w, h);
    gl.uniform1f(job.uTime, timeSec);
    gl.uniform1f(job.uAmount, job.kind.amount);
    gl.uniform1i(job.uFinish, job.kind.finish);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, job.tex);
    gl.uniform1i(job.uTex, 0);
    // 没有指针时，光源中心缓慢游走，光泽自然变化
    const px = job.hasPointer ? job.pointerX : 0.5 + 0.1 * Math.sin(timeSec * 0.27);
    const py = job.hasPointer ? job.pointerY : 0.34 + 0.08 * Math.cos(timeSec * 0.21);
    gl.uniform2f(job.uPointer, px, py);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function metalLoop() {
    if (metalRafId) return;
    const tick = (now) => {
        metalRafId = 0;
        const frozen = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const timeSec = metalOverrideTime != null ? metalOverrideTime : (frozen ? 1.4 : now / 1000);
        for (let i = metalJobs.length - 1; i >= 0; i--) metalDraw(metalJobs[i], timeSec);
        if (metalJobs.length) metalRafId = requestAnimationFrame(tick);
    };
    metalRafId = requestAnimationFrame(tick);
}

/* 拉丝钢贴图：img/wallet-metal-brushed.jpg（CC0 ambientCG Metal009），加载失败时用程序化拉丝兜底 */
const METAL_TEX_URL = 'img/wallet-metal-brushed.jpg';
let metalTexImage = null;
let metalTexFailed = false;
const metalTexWaiters = [];

function metalGetTexture(done) {
    if (metalTexImage) { done(metalTexImage); return; }
    if (metalTexFailed) { done(null); return; }
    metalTexWaiters.push(done);
    if (metalTexWaiters.length > 1) return;
    const img = new Image();
    img.onload = () => {
        metalTexImage = img;
        metalTexWaiters.splice(0).forEach((fn) => fn(img));
    };
    img.onerror = () => {
        metalTexFailed = true;
        metalTexWaiters.splice(0).forEach((fn) => fn(null));
    };
    img.src = METAL_TEX_URL;
}

function metalProceduralTexture() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 512;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#949494';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
        const y = Math.random() * 512;
        const len = 60 + Math.random() * 460;
        const x = Math.random() * 512 - len / 2;
        const a = 0.02 + Math.random() * 0.07;
        ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + a + ')';
        ctx.lineWidth = 0.6 + Math.random();
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y);
        ctx.stroke();
    }
    return cv;
}

function metalUploadTexture(job, source) {
    if (!source) return;
    const gl = job.gl;
    gl.bindTexture(gl.TEXTURE_2D, job.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    job.texReady = true;
}
function metalInitCard(cardEl) {
    if (!cardEl) return null;
    if (cardEl.classList.contains('uw-custom')) return null;
    const kindName = cardEl.classList.contains('stripe') ? 'stripe'
        : cardEl.classList.contains('wise') ? 'wise'
        : cardEl.classList.contains('paypal') ? 'paypal' : null;
    if (!kindName) return null;
    const tilt = cardEl.querySelector('.uw-fc-tilt');
    if (!tilt) return null;
    const existing = tilt.querySelector(':scope > canvas.uw-metal-canvas');
    if (existing && existing.__metalJob && !existing.__metalJob.dead) return existing.__metalJob;

    let canvas = existing || document.createElement('canvas');
    canvas.className = 'uw-metal-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    let gl = null;
    try { gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' }); } catch (e) { gl = null; }
    if (!gl) { if (existing) existing.remove(); return null; }
    if (!existing) tilt.insertBefore(canvas, tilt.firstChild);

    const vs = metalCompile(gl, gl.VERTEX_SHADER, METAL_VERT_SRC);
    const fs = metalCompile(gl, gl.FRAGMENT_SHADER, METAL_FRAG_SRC);
    if (!vs || !fs) { if (!existing) canvas.remove(); return null; }
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { if (!existing) canvas.remove(); return null; }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    const job = {
        canvas, gl, program, buffer, kind: METAL_KINDS[kindName],
        aPos: gl.getAttribLocation(program, 'a_pos'),
        uRes: gl.getUniformLocation(program, 'u_res'),
        uSize: gl.getUniformLocation(program, 'u_size'),
        uTime: gl.getUniformLocation(program, 'u_time'),
        uPointer: gl.getUniformLocation(program, 'u_pointer'),
        uAmount: gl.getUniformLocation(program, 'u_amount'),
        uFinish: gl.getUniformLocation(program, 'u_finish'),
        uTex: gl.getUniformLocation(program, 'u_tex'),
        hasPointer: false, pointerX: 0.5, pointerY: 0.34, dead: false
    };
    job.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, job.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([148, 148, 148, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    metalGetTexture((img) => {
        if (job.dead) return;
        try { metalUploadTexture(job, img || metalProceduralTexture()); } catch (e) { /* 保持占位灰色 */ }
    });
    canvas.__metalJob = job;
    cardEl.classList.add('uw-metal-live');

    // 手指/鼠标在卡面上滑动时，反光跟着走（手机上不影响点击）
    const onMove = (ev) => {
        const r = canvas.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        job.pointerX = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
        job.pointerY = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
        job.hasPointer = true;
    };
    const onLeave = () => { job.hasPointer = false; };
    cardEl.addEventListener('pointermove', onMove, { passive: true });
    cardEl.addEventListener('pointerleave', onLeave, { passive: true });
    cardEl.addEventListener('pointercancel', onLeave, { passive: true });

    metalJobs.push(job);
    metalLoop();
    return job;
}

window.__walletMetal = {
    jobs: metalJobs,
    setTime(sec) { metalOverrideTime = sec; },
    clearTime() { metalOverrideTime = null; }
};
