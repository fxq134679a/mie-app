// SVG 图标库
const ShopIcons = {
    food: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>`, // 汉堡/饮料
    gift: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"></polyline><rect x="2" y="7" width="20" height="5"></rect><line x1="12" y1="22" x2="12" y2="7"></line><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"></path><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"></path></svg>`, // 礼物盒
    gadget: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line></svg>`, // 手机/数码
    pill: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z"></path><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"></line></svg>`, // 药丸
    mystery: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`, // 问号/盲盒
    flower: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7.5a4.5 4.5 0 1 1 4.5 4.5M12 7.5A4.5 4.5 0 1 0 7.5 12M12 7.5V9m-4.5 3a4.5 4.5 0 1 1 4.5 4.5M7.5 12H9m3 4.5a4.5 4.5 0 1 1 4.5-4.5M12 16.5V15m4.5-3a4.5 4.5 0 1 0-4.5-4.5M16.5 12H15m-3 9v-6m0 0L8 12m4 6 4-6M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z"></path></svg>`, // 花
    clothes: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"></path></svg>` // 衣服
};

const escapeShopText = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[ch]));

const parseShopPrice = (value) => {
    const price = parseFloat(String(value == null ? '' : value).replace(/[^\d.]/g, ''));
    return Number.isFinite(price) ? price : 0;
};

// 全局商城状态
let shopState = {
    items: {
        all: [],
        food: [],
        general: [],
        guess: [],
        character_choice: []
    },
    banner: null,
    currentTab: 'all',
    selectedItem: null,
    isLoading: false,
    cart: [],
    favorites: [],
    orders: [],
    inventory: [],
    bought: [],
    bottomTab: 'home'
};

// 收藏页添加物品时暂存的图片（base64）
let favoriteImageDraft = '';
// 收藏页暂存的 HTML 页面内容
let favoriteHtmlDraft = '';
// 编辑时保留的 HTML 文件地址
let favoriteHtmlSrc = '';
// 当前正在编辑的收藏索引（-1 表示新增）
let favoriteEditIndex = -1;
// 当前全屏详情页展示的收藏索引（-1 表示未打开）
let favoriteDetailIndex = -1;

// 商城分类：默认分区作为初始预设（可删除 / 可恢复），自定义分区可写提示词
const DEFAULT_SHOP_CATEGORY_DEFS = [
    { id: 'food', name: '美食外卖', prompt: '外卖、食物、饮料、零食。' },
    { id: 'general', name: '生活百货', prompt: '日用品、礼物、数码、服饰。' },
    { id: 'guess', name: '猜你喜欢', prompt: '针对用户，模拟大数据推送生成我（{{myName}}）可能会想购买的推荐商品，这些商品应该反映我的兴趣、需求或我们最近聊到的话题。' },
    { id: 'character_choice', name: 'TA想买', prompt: '模拟 {{realName}} 最近浏览过的商品，这些商品应该反映Ta的兴趣、需求或我们最近聊到的话题。' }
];
const SHOP_ALL_CATEGORY = { id: 'all', name: '全部' };

let shopCategoryEditing = false;
let shopCategoryEditorId = null;
let shopCategoryConfirmHandler = null;

function getShopChat() {
    return db.characters.find((character) => character.id === currentChatId) || db.characters[0] || null;
}

function resolveShopCategoryPrompt(prompt, chat) {
    return String(prompt == null ? '' : prompt)
        .replace(/\{\{myName\}\}/g, (chat && chat.myName) || '我')
        .replace(/\{\{realName\}\}/g, (chat && chat.realName) || 'TA');
}

function buildDefaultShopCategories(chat) {
    return DEFAULT_SHOP_CATEGORY_DEFS.map(def => ({
        id: def.id,
        name: def.name,
        prompt: resolveShopCategoryPrompt(def.prompt, chat),
        builtin: true,
        pinned: true
    }));
}

function normalizeShopSettings(raw, chat) {
    const settings = (raw && typeof raw === 'object') ? raw : {};
    let count = parseInt(settings.itemCount, 10);
    if (!Number.isFinite(count) || count < 1) count = 8;
    if (count > 20) count = 20;
    settings.itemCount = count;

    if (!Array.isArray(settings.categories)) {
        const defaults = buildDefaultShopCategories(chat);
        const seen = new Set(defaults.map(c => c.id));
        const legacy = Array.isArray(settings.customCategories) ? settings.customCategories : [];
        legacy.forEach(c => {
            if (!c || !c.id || !c.name) return;
            const id = String(c.id).trim();
            if (!id || seen.has(id)) return;
            seen.add(id);
            defaults.push({
                id,
                name: String(c.name),
                prompt: String(c.prompt == null ? '' : c.prompt),
                builtin: false,
                pinned: true
            });
        });
        settings.categories = defaults;
    } else {
        const seen = new Set();
        settings.categories = settings.categories.map(c => {
            if (!c || !c.id || seen.has(String(c.id))) return null;
            const id = String(c.id);
            seen.add(id);
            return {
                id,
                name: String(c.name == null || c.name === '' ? '未命名' : c.name),
                prompt: String(c.prompt == null ? '' : c.prompt),
                builtin: !!c.builtin,
                pinned: c.pinned !== false
            };
        }).filter(Boolean);
    }

    const pinned = settings.categories.filter(c => c.pinned);
    const unpinned = settings.categories.filter(c => !c.pinned);
    settings.categories = pinned.concat(unpinned);
    return settings;
}

function getShopCategories() {
    return getShopSettings().categories;
}

function getPinnedShopCategories() {
    return getShopCategories().filter(c => c.pinned);
}

function getUnpinnedShopCategories() {
    return getShopCategories().filter(c => !c.pinned);
}

function getShopCategoryById(id) {
    return getShopCategories().find(c => c.id === id) || null;
}

function getShopTabList() {
    return [SHOP_ALL_CATEGORY].concat(getPinnedShopCategories().map(cat => ({ id: cat.id, name: cat.name })));
}

// 渲染 Tabs（全部固定 + 置顶分区，最后是管理入口 ＋）
function renderShopTabs() {
    const tabsContainer = document.getElementById('shop-tabs-container');
    if (!tabsContainer) return;

    tabsContainer.innerHTML = '';
    const tabs = getShopTabList();
    if (shopState.currentTab !== 'all' && !tabs.some(t => t.id === shopState.currentTab)) {
        shopState.currentTab = 'all';
    }

    const scroll = document.createElement('div');
    scroll.className = 'shop-tabs-scroll';

    tabs.forEach(tab => {
        const el = document.createElement('div');
        el.className = `shop-tab-item ${shopState.currentTab === tab.id ? 'active' : ''}`;
        el.textContent = tab.name;
        el.dataset.id = tab.id;
        el.onclick = () => switchShopTab(tab.id);
        scroll.appendChild(el);
    });
    tabsContainer.appendChild(scroll);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'shop-tab-add';
    addBtn.id = 'shop-tab-add-btn';
    addBtn.setAttribute('aria-label', '分类管理');
    addBtn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>';
    addBtn.onclick = (event) => {
        event.stopPropagation();
        openShopCategoryPage();
    };
    tabsContainer.appendChild(addBtn);
}

// 商城底部玻璃标签栏实例
let shopGlassBar = null;

const SHOP_BAR_ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>`,
    delivery: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>`,
    cart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>`,
    favorite: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>`,
    warehouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"></path><path d="m3.3 7 8.7 5 8.7-5"></path><path d="M12 22V12"></path></svg>`,
    pickup: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"></polyline><rect x="2" y="7" width="20" height="5"></rect><line x1="12" y1="22" x2="12" y2="7"></line><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"></path><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"></path></svg>`,
    category: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>`,
    add: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path><line x1="12" y1="8" x2="12" y2="14"></line><line x1="9" y1="11" x2="15" y2="11"></line></svg>`,
    clear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`
};

// 挂载底部玻璃标签栏
function mountShopGlassBar() {
    const host = document.getElementById('shop-glass-bar');
    if (!host || !window.GlassTabMenu || shopGlassBar) return;

    shopGlassBar = window.GlassTabMenu.mount(host, {
        tabs: [
            { id: 'home', label: '首页', icon: SHOP_BAR_ICONS.home },
            { id: 'delivery', label: '收货', icon: SHOP_BAR_ICONS.delivery },
            { id: 'cart', label: '购物车', icon: SHOP_BAR_ICONS.cart, badgeable: true },
            { id: 'warehouse', label: '收藏', icon: SHOP_BAR_ICONS.favorite, badgeable: true }
        ],
        actions: [
            { id: 'pickup', label: '提取商品', icon: SHOP_BAR_ICONS.pickup },
            { id: 'clear', label: '清空商品', icon: SHOP_BAR_ICONS.clear }
        ],
        columns: 2,
        active: shopState.bottomTab || 'home',
        onSelect: (id) => handleBottomTab(id),
        onAction: handleShopMenuAction
    });
}

// 玻璃栏 ➕ 菜单动作
function handleShopMenuAction(id) {
    if (id === 'pickup') {
        document.getElementById('shop-pickup-modal')?.classList.add('visible');
    } else if (id === 'favorite_add') {
        openFavoriteAddModal();
    } else if (id === 'clear') {
        if (confirm('确定要清空所有商品数据吗？')) clearShopData();
    }
}

// 初始化商城
function initShopSystem() {
    console.log('initShopSystem called');
    // 渲染 Tab
    renderShopTabs();

    // 绑定下单按钮事件
    const confirmBtn = document.getElementById('shop-delivery-confirm');
    if (confirmBtn) {
        confirmBtn.onclick = confirmPurchase;
    }

    // 绑定悬浮刷新按钮事件
    const fabRefreshBtn = document.getElementById('shop-fab-refresh-btn');
    if (fabRefreshBtn) {
        fabRefreshBtn.onclick = forceRefreshShop;
    }

    // 绑定搜索按钮事件
    const searchBtn = document.getElementById('shop-search-btn');
    if (searchBtn) {
        searchBtn.onclick = () => {
            const query = document.getElementById('shop-search-input').value.trim();
            if (query) {
                searchShopItems(query);
            }
        };
    }

    // 绑定搜索框回车事件
    const searchInput = document.getElementById('shop-search-input');
    if (searchInput) {
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const query = searchInput.value.trim();
                if (query) searchShopItems(query);
            }
        });
    }

    // 底部玻璃标签栏（含 ➕ 快捷菜单）
    mountShopGlassBar();

    // 绑定提取弹窗取消
    const pickupCancelBtn = document.getElementById('shop-pickup-cancel');
    if (pickupCancelBtn) {
        pickupCancelBtn.onclick = () => {
            document.getElementById('shop-pickup-modal').classList.remove('visible');
        };
    }

    // 绑定提取确认
    const pickupConfirmBtn = document.getElementById('shop-pickup-confirm');
    if (pickupConfirmBtn) {
        pickupConfirmBtn.onclick = handlePickupConfirm;
    }

    // 分类管理全屏页与弹层
    bindShopCategoryPage();
    
    // 初始化收藏页：添加物品弹窗事件
    bindFavoriteAddModal();

    // 初始化购物车 UI
    initCartUI();
}

// 绑定收藏页的添加/编辑物品弹窗
function bindFavoriteAddModal() {
    document.getElementById('fav-modal-close')?.addEventListener('click', closeFavoriteAddModal);
    document.getElementById('fav-cancel-btn')?.addEventListener('click', closeFavoriteAddModal);
    document.getElementById('fav-save-btn')?.addEventListener('click', saveFavoriteItem);
    document.getElementById('fav-delete-btn')?.addEventListener('click', () => {
        if (favoriteEditIndex >= 0) deleteFavoriteItem(favoriteEditIndex);
    });
    document.getElementById('fav-add-modal')?.addEventListener('click', (event) => {
        if (event.target.id === 'fav-add-modal') closeFavoriteAddModal();
    });

    const imageInput = document.getElementById('fav-image-input');
    imageInput?.addEventListener('change', async (event) => {
        const file = event.target.files && event.target.files[0];
        if (!file) return;

        const isHtml = /\.html?$/i.test(file.name) || file.type === 'text/html';
        if (isHtml) {
            if (file.size > 3 * 1024 * 1024) {
                showToast('HTML 文件不能超过 3MB');
                return;
            }
            try {
                favoriteHtmlDraft = await file.text();
                favoriteImageDraft = '';
                favoriteHtmlSrc = '';
                applyFavoriteMediaPreview();
            } catch (error) {
                console.error('收藏 HTML 读取失败', error);
                showToast('HTML 读取失败，请重试');
            }
            return;
        }

        try {
            favoriteImageDraft = await readFavoriteImage(file);
            favoriteHtmlDraft = '';
            favoriteHtmlSrc = '';
            applyFavoriteMediaPreview();
        } catch (error) {
            console.error('收藏图片读取失败', error);
            showToast('图片读取失败，请重试');
        }
    });

    // 页面尺寸变化时重新缩放 HTML 预览
    if (!window.__favFrameResizeBound) {
        window.__favFrameResizeBound = true;
        window.addEventListener('resize', () => {
            scaleFavoriteFrames(document);
            fitFavoriteDetailFrame();
        });
    }
}

// 刷新弹窗里的媒体预览
function applyFavoriteMediaPreview() {
    const preview = document.getElementById('fav-image-preview');
    const box = document.getElementById('fav-upload-box');
    const hintText = document.getElementById('fav-upload-hint-text');
    const hasImage = !!favoriteImageDraft;
    const hasHtml = !!(favoriteHtmlDraft || favoriteHtmlSrc);

    if (preview) {
        preview.src = hasImage ? favoriteImageDraft : '';
        preview.hidden = !hasImage;
    }
    if (box) {
        box.classList.toggle('has-image', hasImage);
        box.classList.toggle('has-html', hasHtml);
    }
    if (hintText) {
        hintText.textContent = hasHtml ? '已载入 HTML 页面（点击可更换）' : '上传图片 / HTML 页面';
    }
}

// --- 自定义分类管理 ---

function cloneShopPlain(value) {
    try { return JSON.parse(JSON.stringify(value)); } catch (e) { return value; }
}

function getShopSettings() {
    const chat = getShopChat();
    if (chat) {
        if (!chat.shopSettings || typeof chat.shopSettings !== 'object') chat.shopSettings = {};
        return normalizeShopSettings(chat.shopSettings, chat);
    }
    return normalizeShopSettings({ customCategories: [], itemCount: 8 }, null);
}

async function saveShopSettings(settings) {
    const chat = getShopChat();
    if (!chat) return;
    const normalized = normalizeShopSettings(settings, chat);
    const plain = cloneShopPlain(normalized);
    chat.shopSettings = plain;
    await dexieDB.characters.update(chat.id, { shopSettings: plain });
}

function saveItemCount() {
    const countInput = document.getElementById('shop-cat-item-count');
    if (!countInput) return;
    let count = parseInt(countInput.value, 10);
    if (!Number.isFinite(count) || count < 1) count = 8;
    if (count > 20) count = 20;
    countInput.value = count;

    const settings = getShopSettings();
    settings.itemCount = count;
    saveShopSettings(settings).catch(() => {});
}

function isShopCategoryPageOpen() {
    const page = document.getElementById('shop-category-page');
    return !!(page && page.classList.contains('active'));
}

function syncShopAfterCategoryChange() {
    const prevTab = shopState.currentTab;
    renderShopTabs();
    const tabs = getShopTabList();
    if (shopState.currentTab !== 'all' && !tabs.some(t => t.id === shopState.currentTab)) {
        shopState.currentTab = 'all';
    }
    updateTabsUI(shopState.currentTab);
    if (shopState.currentTab !== prevTab && shopState.bottomTab === 'home') {
        renderShopContent();
    }
}

function bindShopCategoryPage() {
    const page = document.getElementById('shop-category-page');
    if (!page) return;

    document.getElementById('shop-cat-back')?.addEventListener('click', closeShopCategoryPage);
    document.getElementById('shop-cat-edit-btn')?.addEventListener('click', () => {
        shopCategoryEditing = !shopCategoryEditing;
        renderShopCategoryPage();
    });
    document.getElementById('shop-cat-new-btn')?.addEventListener('click', () => openShopCategoryEditor(null));
    document.getElementById('shop-cat-restore-btn')?.addEventListener('click', restoreDefaultShopCategories);
    document.getElementById('shop-cat-item-count')?.addEventListener('change', saveItemCount);

    document.getElementById('shop-cat-editor-cancel')?.addEventListener('click', closeShopCategoryEditor);
    document.getElementById('shop-cat-editor-save')?.addEventListener('click', saveShopCategoryFromEditor);
    document.getElementById('shop-cat-editor-modal')?.addEventListener('click', (event) => {
        if (event.target.id === 'shop-cat-editor-modal') closeShopCategoryEditor();
    });

    document.getElementById('shop-cat-confirm-cancel')?.addEventListener('click', () => closeShopCategoryConfirm(false));
    document.getElementById('shop-cat-confirm-ok')?.addEventListener('click', () => closeShopCategoryConfirm(true));
    document.getElementById('shop-cat-confirm-modal')?.addEventListener('click', (event) => {
        if (event.target.id === 'shop-cat-confirm-modal') closeShopCategoryConfirm(false);
    });

    page.addEventListener('click', handleShopCategoryPageClick);
    page.addEventListener('pointerdown', handleShopCategoryPagePointerDown);
}

function openShopCategoryPage() {
    const page = document.getElementById('shop-category-page');
    if (!page) return;
    shopCategoryEditing = false;
    closeShopCategoryEditor();
    closeShopCategoryConfirm(false);
    shopGlassBar?.close();
    renderShopCategoryPage();
    page.classList.add('active');
    page.setAttribute('aria-hidden', 'false');
}

function closeShopCategoryPage() {
    const page = document.getElementById('shop-category-page');
    if (!page) return;
    page.classList.remove('active');
    page.setAttribute('aria-hidden', 'true');
    shopCategoryEditing = false;
    closeShopCategoryEditor();
    closeShopCategoryConfirm(false);
    syncShopAfterCategoryChange();
}

function buildShopCategoryEditRow(cat, pinned) {
    const dragBtn = pinned
        ? `<button type="button" class="shop-cat-drag-handle" aria-label="拖动排序"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"></circle><circle cx="15" cy="6" r="1.6"></circle><circle cx="9" cy="12" r="1.6"></circle><circle cx="15" cy="12" r="1.6"></circle><circle cx="9" cy="18" r="1.6"></circle><circle cx="15" cy="18" r="1.6"></circle></svg></button>`
        : '';
    const pinAction = pinned ? 'unpin' : 'pin';
    const pinIcon = pinned
        ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="12" x2="18" y2="12"></line></svg>`
        : `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="6" x2="12" y2="18"></line><line x1="6" y1="12" x2="18" y2="12"></line></svg>`;
    const pinLabel = pinned ? '取消置顶' : '置顶';
    const trashIcon = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`;
    return `
        <div class="shop-cat-edit-row" data-cat-id="${escapeShopText(cat.id)}">
            ${dragBtn}
            <button type="button" class="shop-cat-row-main" data-cat-action="edit">
                <span class="shop-cat-row-name">${escapeShopText(cat.name)}</span>
                <span class="shop-cat-row-prompt">${escapeShopText(cat.prompt)}</span>
            </button>
            <button type="button" class="shop-cat-round-btn ${pinned ? 'is-unpin' : 'is-pin'}" data-cat-action="${pinAction}" aria-label="${pinLabel}">${pinIcon}</button>
            <button type="button" class="shop-cat-trash-btn" data-cat-action="delete" aria-label="删除">${trashIcon}</button>
        </div>
    `;
}

function renderShopCategoryPage() {
    const page = document.getElementById('shop-category-page');
    if (!page) return;

    const settings = getShopSettings();
    const countInput = document.getElementById('shop-cat-item-count');
    if (countInput) countInput.value = settings.itemCount || 8;

    const editBtn = document.getElementById('shop-cat-edit-btn');
    if (editBtn) {
        editBtn.textContent = shopCategoryEditing ? '完成' : '编辑';
        editBtn.classList.toggle('is-editing', shopCategoryEditing);
    }
    page.classList.toggle('is-editing', shopCategoryEditing);

    const pinned = getPinnedShopCategories();
    const unpinned = getUnpinnedShopCategories();

    const preview = document.getElementById('shop-cat-pinned-preview');
    if (preview) {
        preview.innerHTML = pinned.map(cat => `
            <button type="button" class="shop-tab-item shop-cat-preview-chip" data-cat-id="${escapeShopText(cat.id)}">${escapeShopText(cat.name)}</button>
        `).join('');
    }

    const pinnedList = document.getElementById('shop-cat-pinned-list');
    if (pinnedList) {
        pinnedList.hidden = !shopCategoryEditing;
        pinnedList.innerHTML = shopCategoryEditing ? pinned.map(cat => buildShopCategoryEditRow(cat, true)).join('') : '';
    }

    const allList = document.getElementById('shop-cat-all-list');
    if (allList) {
        allList.classList.toggle('is-editing', shopCategoryEditing);
        allList.innerHTML = shopCategoryEditing
            ? unpinned.map(cat => buildShopCategoryEditRow(cat, false)).join('')
            : unpinned.map(cat => `
                <button type="button" class="shop-cat-all-row" data-cat-id="${escapeShopText(cat.id)}">
                    <span class="shop-cat-row-name">${escapeShopText(cat.name)}</span>
                    <span class="shop-cat-row-prompt">${escapeShopText(cat.prompt)}</span>
                </button>
            `).join('');
    }
}

function handleShopCategoryPageClick(event) {
    const page = event.currentTarget;
    const actionEl = event.target.closest('[data-cat-action]');
    if (actionEl && page.contains(actionEl)) {
        const row = actionEl.closest('[data-cat-id]');
        const id = row && row.dataset.catId;
        if (!id) return;
        const action = actionEl.dataset.catAction;
        if (action === 'edit') openShopCategoryEditor(id);
        else if (action === 'unpin') setShopCategoryPinned(id, false);
        else if (action === 'pin') setShopCategoryPinned(id, true);
        else if (action === 'delete') askShopCategoryDelete(id);
        return;
    }

    const chip = event.target.closest('.shop-cat-preview-chip[data-cat-id]');
    if (chip && !shopCategoryEditing) {
        openShopCategoryEditor(chip.dataset.catId);
        return;
    }

    const allRow = event.target.closest('.shop-cat-all-row[data-cat-id]');
    if (allRow) {
        openShopCategoryEditor(allRow.dataset.catId);
    }
}

function openShopCategoryEditor(id) {
    const modal = document.getElementById('shop-cat-editor-modal');
    if (!modal) return;
    const cat = id ? getShopCategoryById(id) : null;
    if (id && !cat) return;
    shopCategoryEditorId = cat ? cat.id : null;

    const title = document.getElementById('shop-cat-editor-title');
    const nameInput = document.getElementById('shop-cat-editor-name');
    const promptInput = document.getElementById('shop-cat-editor-prompt');
    if (title) title.textContent = cat ? '编辑分类' : '新建分类';
    if (nameInput) nameInput.value = cat ? cat.name : '';
    if (promptInput) promptInput.value = cat ? cat.prompt : '';

    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => {
        try { nameInput && nameInput.focus(); } catch (e) {}
    }, 60);
}

function closeShopCategoryEditor() {
    const modal = document.getElementById('shop-cat-editor-modal');
    if (modal) {
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
    }
    shopCategoryEditorId = null;
}

async function saveShopCategoryFromEditor() {
    const nameInput = document.getElementById('shop-cat-editor-name');
    const promptInput = document.getElementById('shop-cat-editor-prompt');
    const name = nameInput ? nameInput.value.trim() : '';
    const prompt = promptInput ? promptInput.value.trim() : '';

    if (!name) {
        showToast('请填写分类名称');
        try { nameInput && nameInput.focus(); } catch (e) {}
        return;
    }
    if (!prompt) {
        showToast('请填写提示词');
        try { promptInput && promptInput.focus(); } catch (e) {}
        return;
    }

    const settings = getShopSettings();
    if (shopCategoryEditorId) {
        const cat = settings.categories.find(c => c.id === shopCategoryEditorId);
        if (cat) {
            cat.name = name;
            cat.prompt = prompt;
        }
    } else {
        let id;
        do {
            id = 'cat_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        } while (settings.categories.some(c => c.id === id));

        const newCat = { id, name, prompt, builtin: false, pinned: true };
        let insertAt = 0;
        for (let i = settings.categories.length - 1; i >= 0; i--) {
            if (settings.categories[i].pinned) { insertAt = i + 1; break; }
        }
        settings.categories.splice(insertAt, 0, newCat);
    }

    await saveShopSettings(settings);
    closeShopCategoryEditor();
    syncShopAfterCategoryChange();
    if (isShopCategoryPageOpen()) renderShopCategoryPage();
}

async function setShopCategoryPinned(id, pinned) {
    const settings = getShopSettings();
    const idx = settings.categories.findIndex(c => c.id === id);
    if (idx < 0) return;
    const cat = settings.categories[idx];
    if (cat.pinned === pinned) return;

    const rest = settings.categories.filter(c => c.id !== id);
    cat.pinned = pinned;
    let insertAt;
    if (pinned) {
        insertAt = 0;
        for (let i = rest.length - 1; i >= 0; i--) {
            if (rest[i].pinned) { insertAt = i + 1; break; }
        }
    } else {
        const firstUnpinned = rest.findIndex(c => !c.pinned);
        insertAt = firstUnpinned < 0 ? rest.length : firstUnpinned;
    }
    rest.splice(insertAt, 0, cat);
    settings.categories = rest;

    await saveShopSettings(settings);
    syncShopAfterCategoryChange();
    if (isShopCategoryPageOpen()) renderShopCategoryPage();
}

async function setPinnedShopCategoryOrder(orderedIds) {
    const settings = getShopSettings();
    const pinned = settings.categories.filter(c => c.pinned);
    const currentIds = pinned.map(c => c.id);
    const same = orderedIds.length === currentIds.length && orderedIds.every((id, i) => id === currentIds[i]);
    if (same) return;

    const map = new Map(pinned.map(c => [c.id, c]));
    const reordered = [];
    orderedIds.forEach(id => {
        if (map.has(id)) {
            reordered.push(map.get(id));
            map.delete(id);
        }
    });
    map.forEach(c => reordered.push(c));
    settings.categories = reordered.concat(settings.categories.filter(c => !c.pinned));

    await saveShopSettings(settings);
    syncShopAfterCategoryChange();
    if (isShopCategoryPageOpen()) renderShopCategoryPage();
}

function askShopCategoryDelete(id) {
    if (!getShopCategoryById(id)) return;
    openShopCategoryConfirm('删除分类', async () => {
        const settings = getShopSettings();
        settings.categories = settings.categories.filter(c => c.id !== id);
        await saveShopSettings(settings);

        const chat = getShopChat();
        if (chat && chat.shopData && chat.shopData.items) {
            delete chat.shopData.items[id];
            try { await dexieDB.characters.update(chat.id, { shopData: cloneShopPlain(chat.shopData) }); } catch (e) {}
        }
        if (shopState.items) delete shopState.items[id];

        syncShopAfterCategoryChange();
        if (isShopCategoryPageOpen()) renderShopCategoryPage();
    });
}

async function restoreDefaultShopCategories() {
    const settings = getShopSettings();
    const defaults = buildDefaultShopCategories(getShopChat());
    const existing = new Set(settings.categories.map(c => c.id));
    let changed = false;
    defaults.forEach(def => {
        if (existing.has(def.id)) return;
        let insertAt = 0;
        for (let i = settings.categories.length - 1; i >= 0; i--) {
            if (settings.categories[i].pinned) { insertAt = i + 1; break; }
        }
        settings.categories.splice(insertAt, 0, def);
        existing.add(def.id);
        changed = true;
    });
    if (!changed) return;

    await saveShopSettings(settings);
    syncShopAfterCategoryChange();
    if (isShopCategoryPageOpen()) renderShopCategoryPage();
}

function openShopCategoryConfirm(title, onConfirm) {
    const modal = document.getElementById('shop-cat-confirm-modal');
    if (!modal) return;
    const titleEl = document.getElementById('shop-cat-confirm-title');
    if (titleEl) titleEl.textContent = title || '删除分类';
    shopCategoryConfirmHandler = onConfirm || null;
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
}

function closeShopCategoryConfirm(ok) {
    const modal = document.getElementById('shop-cat-confirm-modal');
    if (modal) {
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
    }
    const handler = shopCategoryConfirmHandler;
    shopCategoryConfirmHandler = null;
    if (ok && typeof handler === 'function') handler();
}

function handleShopCategoryPagePointerDown(event) {
    if (!shopCategoryEditing) return;
    const handle = event.target.closest('.shop-cat-drag-handle');
    if (!handle) return;
    const row = handle.closest('.shop-cat-edit-row');
    const list = row && row.parentElement;
    if (!row || !list || list.children.length < 2) return;
    event.preventDefault();
    startShopCategoryDrag(event, row, list, handle);
}

function startShopCategoryDrag(startEvent, row, list, handle) {
    let active = true;
    let moved = false;
    const pointerId = startEvent.pointerId;
    row.classList.add('dragging');
    list.classList.add('dragging');
    try { if (handle.setPointerCapture) handle.setPointerCapture(pointerId); } catch (e) {}

    const onMove = (event) => {
        if (!active) return;
        try { event.preventDefault(); } catch (e) {}
        const y = event.clientY;
        const rows = Array.from(list.querySelectorAll('.shop-cat-edit-row'));
        let target = null;
        for (const r of rows) {
            if (r === row) continue;
            const rect = r.getBoundingClientRect();
            if (y < rect.top + rect.height / 2) { target = r; break; }
        }
        if (target) {
            if (row.nextElementSibling !== target) {
                list.insertBefore(row, target);
                moved = true;
            }
        } else {
            const last = rows[rows.length - 1];
            if (last && last !== row) {
                list.appendChild(row);
                moved = true;
            }
        }
    };

    const finish = () => {
        if (!active) return;
        active = false;
        row.classList.remove('dragging');
        list.classList.remove('dragging');
        try { if (handle.releasePointerCapture) handle.releasePointerCapture(pointerId); } catch (e) {}
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        if (!moved) return;
        const orderedIds = Array.from(list.querySelectorAll('.shop-cat-edit-row')).map(r => r.dataset.catId).filter(Boolean);
        setPinnedShopCategoryOrder(orderedIds);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
}

// 处理提取商品确认
async function handlePickupConfirm() {
    const input = document.getElementById('shop-pickup-input');
    const code = input.value.trim();
    
    if (!code) {
        showToast('请输入口令');
        return;
    }

    // 查找匹配的订单
    const chat = getShopChat();
    if (!chat) return;

    let found = false;
    let foundItemName = '';

    // 遍历历史记录查找未提取的自提订单（TA 下的单、自己下的单都支持）
    // 格式: [A为B下单了：自提口令: xxx|金额|商品清单]（带/不带外层消息包裹均可）
    // 注意：口令匹配忽略大小写
    const history = Array.isArray(chat.history) ? chat.history : [];
    for (let i = history.length - 1; i >= 0; i--) {
        const msg = history[i];
        if (!msg || msg.isPickedUp || !msg.content) continue;
        if (msg.role !== 'assistant' && msg.role !== 'user') continue;
        const match = String(msg.content).match(/下单了[：:]\s*自提口令\s*[：:]\s*(.*?)\|.*?\|(.*?)\]/);
        if (!match) continue;
        const msgCode = match[1].trim();
        const items = match[2].trim();
        if (msgCode.toLowerCase() === code.toLowerCase()) {
            // 匹配成功
            msg.isPickedUp = true;
            found = true;
            foundItemName = items;
            break; // 一次提取一单
        }
    }

    if (found) {
        try { if (typeof syncShopOrders === 'function') syncShopOrders(); } catch (e) { console.warn('[shop] sync orders after pickup failed', e); }
        await saveData();
        document.getElementById('shop-pickup-modal').classList.remove('visible');
        input.value = '';
        
        // 刷新聊天界面以显示商品名
        if (typeof renderMessages === 'function') renderMessages(false, false); // 重新渲染，不强制滚动
        
        // 轻提示成功
        showToast(`已提取：${foundItemName}`);
        
        // 可选：发送一条系统消息或用户消息确认
        // sendSystemMessage(`成功提取了 ${foundItemName}`);
    } else {
        showToast('口令无效或商品已被提取');
    }
}

function initCartUI() {
    // 购物清单已改为全屏页面，清理旧版弹层/悬浮球
    document.querySelector('.shop-cart-fab')?.remove();
    document.querySelector('.shop-cart-panel')?.remove();
    document.querySelector('.shop-cart-overlay')?.remove();
    updateCartUI();
}

// 购物车持久化：每个角色各自一份
function loadCart() {
    const chat = getShopChat();
    shopState.cart = (chat && Array.isArray(chat.shopCart)) ? chat.shopCart : [];
}

function saveCart() {
    const chat = getShopChat();
    if (!chat) return;
    chat.shopCart = shopState.cart;
    dexieDB.characters.update(chat.id, { shopCart: chat.shopCart });
}

// 购物车操作
function addToCart(item) {
    if (!item || !item.name) return;
    const existing = shopState.cart.find(i => i.item.name === item.name);
    if (existing) {
        existing.quantity++;
    } else {
        shopState.cart.push({ item: item, quantity: 1 });
    }
    saveCart();
    updateCartUI();
    showToast('已加入购物车');
}

function removeFromCart(itemName) {
    const index = shopState.cart.findIndex(i => i.item.name === itemName);
    if (index > -1) {
        shopState.cart[index].quantity--;
        if (shopState.cart[index].quantity <= 0) {
            shopState.cart.splice(index, 1);
        }
        saveCart();
        updateCartUI();
    }
}

function clearCart() {
    shopState.cart = [];
    saveCart();
    updateCartUI();
}

function updateCartUI() {
    const totalCount = shopState.cart.reduce((sum, i) => sum + i.quantity, 0);

    // 底栏购物车角标
    if (shopGlassBar) shopGlassBar.setBadge('cart', totalCount);

    // 购物清单页处于激活状态时同步刷新
    if (shopState.bottomTab === 'cart') {
        renderCartPage();
    }
}

// 将 addToCart 暴露给全局以便 HTML 字符串调用（如果需要）
window.addToCart = addToCart;
window.removeFromCart = removeFromCart;
window.clearCart = clearCart;
window.openCartDeliveryModal = openCartDeliveryModal;

// 打开商城
async function openShopScreen() {
    const categoryPage = document.getElementById('shop-category-page');
    if (categoryPage) {
        categoryPage.classList.remove('active');
        categoryPage.setAttribute('aria-hidden', 'true');
    }
    shopCategoryEditing = false;
    shopState.currentTab = 'all';
    shopState.bottomTab = 'home';
    closeFavoriteDetail();
    closeWarehouseDetail();
    shopGlassBar?.close();
    renderShopTabs();
    updateBottomTabbar('home');
    setShopPageMode('home');
    loadCart();
    updateCartUI();
    switchScreen('shop-screen');
    
    // 加载收藏和订单数据
    loadFavorites();
    loadOrders();
    syncWarehouseFromOrders();
    loadWarehouse();
    updateWarehouseBadge();
    
    if (shopState.isLoading) {
        renderShopLoading();
        return;
    }

    const chat = getShopChat();
    if (chat && chat.shopData && chat.shopData.items) {
        shopState.banner = chat.shopData.banner;
        shopState.items = chat.shopData.items;
        updateTabsUI('all');
        renderShopContent();
    } else {
        renderShopInitialState();
    }
}

// 强制刷新商城
async function forceRefreshShop() {
    if (shopState.isLoading) return; // 避免重复点击

    const validTabs = getShopTabList();
    const keepTab = shopState.currentTab && validTabs.some(t => t.id === shopState.currentTab) ? shopState.currentTab : 'all';
    shopState.isLoading = true;
    shopState.currentTab = keepTab;

    renderShopLoading();
    updateTabsUI(keepTab);

    try {
        // 清空数据库中的缓存
        const chat = getShopChat();
        if (chat) {
            delete chat.shopData;
            await dexieDB.characters.update(chat.id, { shopData: null });
        }

        await fetchShopData();
        if (shopState.currentTab !== 'all' && !getPinnedShopCategories().some(c => c.id === shopState.currentTab)) {
            shopState.currentTab = 'all';
        }
        renderShopTabs();
        updateTabsUI(shopState.currentTab);
        renderShopContent();
    } catch (e) {
        console.error("商城刷新失败", e);
        renderShopError(e.message || '进货失败了，请稍后再试');
    } finally {
        shopState.isLoading = false;
    }
}

// 切换 Tab
function switchShopTab(tabId) {
    shopState.currentTab = tabId;
    updateTabsUI(tabId);
    renderShopContent();
}

function updateTabsUI(activeId) {
    const tabsContainer = document.getElementById('shop-tabs-container');
    if (!tabsContainer) return;

    let activeEl = null;
    Array.from(tabsContainer.querySelectorAll('.shop-tab-item')).forEach(el => {
        if (el.dataset.id === activeId) {
            el.classList.add('active');
            activeEl = el;
        } else {
            el.classList.remove('active');
        }
    });

    const scroll = tabsContainer.querySelector('.shop-tabs-scroll');
    if (activeEl && scroll) {
        const ar = activeEl.getBoundingClientRect();
        const sr = scroll.getBoundingClientRect();
        if (ar.right > sr.right) {
            scroll.scrollLeft += (ar.right - sr.right + 10);
        } else if (ar.left < sr.left) {
            scroll.scrollLeft -= (sr.left - ar.left + 10);
        }
    }
}

function getTabName(id) {
    if (id === 'all') return '全部';
    const cat = getShopCategoryById(id);
    return cat ? cat.name : id;
}

// 渲染 Loading (骨架屏)
function renderShopLoading() {
    const container = document.getElementById('shop-content-container');
    container.innerHTML = `
        <div class="shop-loading-skeleton">
            <div class="skeleton-banner"></div>
            <div class="skeleton-grid">
                <div class="skeleton-card">
                    <div class="skeleton-img"></div>
                    <div class="skeleton-text"></div>
                    <div class="skeleton-text short"></div>
                </div>
                <div class="skeleton-card">
                    <div class="skeleton-img"></div>
                    <div class="skeleton-text"></div>
                    <div class="skeleton-text short"></div>
                </div>
                <div class="skeleton-card">
                    <div class="skeleton-img"></div>
                    <div class="skeleton-text"></div>
                    <div class="skeleton-text short"></div>
                </div>
                <div class="skeleton-card">
                    <div class="skeleton-img"></div>
                    <div class="skeleton-text"></div>
                    <div class="skeleton-text short"></div>
                </div>
            </div>
        </div>
    `;
}

// 渲染错误
function renderShopError(errorMessage = '进货失败了，请稍后再试') {
    const container = document.getElementById('shop-content-container');
    const isApiError = errorMessage.includes('API未配置');
    
    let html = `
        <div class="shop-empty-state">
            <div style="font-size: calc(36px * var(--app-font-scale, 1)); margin-bottom: 12px;">${isApiError ? '⚙️' : '🚧'}</div>
            <div class="empty-title">${errorMessage}</div>
    `;
    
    if (isApiError) {
        html += `
            <p style="font-size: calc(12px * var(--app-font-scale, 1)); color: #999; margin-top: 10px;">请先在设置中配置API接口</p>
            <button class="btn btn-primary" onclick="switchScreen('api-settings-screen')" style="margin-top: 15px;">去配置API</button>
        `;
    } else {
        html += `
            <button class="btn btn-primary" onclick="forceRefreshShop()" style="margin-top: 15px;">重试</button>
        `;
    }
    
    html += `
        </div>
    `;
    
    container.innerHTML = html;
}

// 渲染初始状态（手动触发进货）
function renderShopInitialState() {
    const container = document.getElementById('shop-content-container');
    container.innerHTML = `
        <div class="shop-empty-state">
            <div class="empty-title">暂无商品内容</div>
            <div class="empty-subtitle">可搜索商品，或点刷新生成分类推荐</div>
        </div>
    `;
}

// 解析 AI 返回的单个商品节点（含款式、描述、规格）
function parseShopItemXmlNode(itemNode) {
    if (!itemNode) return null;
    const findChildByTag = (parent, tag) => {
        if (!parent) return null;
        const lower = String(tag).toLowerCase();
        return Array.from(parent.children || []).find((el) => el.tagName && el.tagName.toLowerCase() === lower) || null;
    };
    const getText = (node, tag) => {
        const el = findChildByTag(node, tag);
        return el ? String(el.textContent || '').trim() : '';
    };
    const name = getText(itemNode, 'name');
    if (!name) return null;

    const specs = [];
    const pushSpec = (label, value) => {
        const l = String(label == null ? '' : label).trim();
        const v = String(value == null ? '' : value).trim();
        if (l && v) specs.push({ label: l, value: v });
    };
    const specsNode = findChildByTag(itemNode, 'specs');
    if (specsNode) {
        Array.from(specsNode.children || []).forEach((node) => {
            const tag = (node.tagName || '').toLowerCase();
            if (tag !== 'spec') return;
            const labelNode = findChildByTag(node, 'label');
            const valueNode = findChildByTag(node, 'value');
            if (labelNode && valueNode) {
                pushSpec(labelNode.textContent, valueNode.textContent);
            } else {
                const text = String(node.textContent || '').trim();
                const m = text.match(/^([^：:]{1,10})[：:]\s*(.+)$/);
                if (m) pushSpec(m[1], m[2]);
            }
        });
    }

    return {
        name,
        style: getText(itemNode, 'style'),
        desc: getText(itemNode, 'desc'),
        specs,
        price: getText(itemNode, 'price') || '0',
        type: getText(itemNode, 'type') || 'mystery',
        isAd: getText(itemNode, 'isAd') === 'true'
    };
}

// 获取 AI 数据
async function fetchShopData() {
    // 构造 Prompt
    const chat = getShopChat();
    if (!chat) {
        console.error('商城：没有找到任何聊天');
        throw new Error('没有可用的聊天数据');
    }

    const contextPrompt = generatePrivateSystemPrompt(chat);

    // 截取最近 50 条消息作为参考
    let historySlice = chat.history.slice(-50);
    historySlice = filterHistoryForAI(chat, historySlice);

    const recentHistory = historySlice.map(m => {
        return `${m.role === 'user' ? '我' : chat.realName}: ${m.content}`;
    }).join('\n');

    const now = new Date();
    const dateStr = `${now.getMonth() + 1}月${now.getDate()}日`;

    // 获取商品数量设置
    const settings = getShopSettings();
    const itemCount = settings.itemCount || 8;

    // 构建分类 Prompt（动态读取当前全部未删除分类）
    const categories = getShopCategories();
    let categoryPrompt = `
        *   **all**：综合推荐。按照当前世界观，模拟购物软件的主推送页面，包含当前热门趋势、流行商品、广告等。`;
    categories.forEach(cat => {
        categoryPrompt += `\n        *   **${cat.id} (${cat.name})**：${resolveShopCategoryPrompt(cat.prompt, chat)}`;
    });

    // 构建 XML 示例
    let xmlExample = `
    <shop>
      <banner>
        <title>活动标题</title>
        <desc>活动标语</desc>
        <bgStart>#颜色1</bgStart>
        <bgEnd>#颜色2</bgEnd>
      </banner>
      <items>
        <all>
          <item>
            <name>商品标题</name>
            <style>经典金装 · 超薄 · 10只装</style>
            <desc>经典金装超薄款。天然乳胶，柔软贴合，自带润滑。十只独立包装，干净便携，是亲密时刻的一份心意。</desc>
            <price>9.9</price>
            <type>gift</type>
            <specs>
              <spec><label>品牌</label><value>杜蕾斯</value></spec>
              <spec><label>规格</label><value>10只装</value></spec>
              <spec><label>颜色</label><value>金色</value></spec>
              <spec><label>材质</label><value>天然乳胶</value></spec>
              <spec><label>特点</label><value>超薄润滑</value></spec>
            </specs>
            <isAd>false</isAd>
          </item>
          ... (共${itemCount}个)
        </all>`;
    categories.forEach(cat => {
        xmlExample += `\n        <${cat.id}>\n          ... (共${itemCount}个)\n        </${cat.id}>`;
    });
    xmlExample += `\n      </items>\n    </shop>`;

    const shopPrompt = `
    ${contextPrompt}
    
    ---

    【最近聊天记录】
    ${recentHistory}
    
    ---
    
    【任务指令】
    你需要模拟知名购物软件"商城"的界面。
    
    请根据当前世界观、时代背景、今天的日期（${dateStr}），生成一份商品清单。

    【要求】
    1.  **活动Banner**：设计一个符合今日日期或随机节日（如春节、情人节、疯狂星期四、双11、普通周末等）的促销活动语，文案要吸引用户消费。
    2.  **商品分类与数量**：必须严格生成以下分类，每个分类 **必须包含 ${itemCount} 个商品**：
        ${categoryPrompt}
    3.  **商品内容**：
        *   name: 商品标题（简洁具体，带品牌或系列更好）。
        *   style: 款式/副标题，2～4 个短词用“ · ”连接（如“经典金装 · 超薄 · 10只装”）。
        *   desc: 商品描述，1～2 句话，客观平实写出材质、特点、用途或使用体验。（禁止学习角色口吻，不要写成参数列表）
        *   specs: 商品规格，每个商品必须生成 3～5 条具体规格，按 <spec><label>项目</label><value>内容</value></spec> 输出；项目按商品自行选择（如 品牌、规格、颜色、材质、特点、口味、尺寸、适用人群 等），内容必须具体，不要写“无”“暂无”“未知”。
        *   price: 价格（数字）。
        *   type: 图标类型，只能从以下选择一个：'food', 'gift', 'gadget', 'pill', 'mystery', 'flower', 'clothes'。
        *   isAd: 是否为广告商品 (true/false)。
    
    【输出格式】
    只输出纯 XML 数据，不要包含 markdown 代码块标记，不要有任何其他解释文字。
    XML 结构如下：
    ${xmlExample}
    `;

    // 调用 API
    const apiConfig = resolveAuxiliaryApiConfig('shop');
    let { url, key, model, provider } = apiConfig;
    
    // 检查API是否已配置
    if (!url || !key) {
        throw new Error('API未配置');
    }
    
    // 兼容 Gemini 和其他 OpenAI 格式接口
    let requestBody, endpoint, headers;

    if (provider === 'gemini') {
        endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { 'Content-Type': 'application/json' };
        requestBody = {
            contents: [{
                role: 'user',
                parts: [{ text: "你是一个只输出 XML 数据的 API 接口。" + shopPrompt }]
            }],
            generationConfig: {
                temperature: 0.8
            }
        };
    } else {
        endpoint = `${url}/v1/chat/completions`;
        headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${key}`
        };
        requestBody = {
            model: model,
            messages: [
                { role: "system", content: "你是一个只输出 XML 数据的 API 接口。" },
                { role: "user", content: shopPrompt }
            ],
            temperature: 0.8
        };
    }

    let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);

    // 清洗 XML
    content = content.replace(/```xml/g, '').replace(/```/g, '').trim();
    // 尝试提取 <shop> 之间的内容
    const xmlMatch = content.match(/<shop>[\s\S]*<\/shop>/);
    if (xmlMatch) content = xmlMatch[0];

    try {
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(content, "text/xml");
        
        // 检查解析错误
        const parserError = xmlDoc.querySelector('parsererror');
        if (parserError) {
            throw new Error("XML Parser Error: " + parserError.textContent);
        }

        const shopNode = xmlDoc.querySelector('shop');
        if (!shopNode) throw new Error("Missing <shop> root element");

        // 解析 banner
        const bannerNode = shopNode.querySelector('banner');
        let banner = null;
        if (bannerNode) {
            banner = {
                title: bannerNode.querySelector('title')?.textContent || '',
                desc: bannerNode.querySelector('desc')?.textContent || '',
                bgStart: bannerNode.querySelector('bgStart')?.textContent || '',
                bgEnd: bannerNode.querySelector('bgEnd')?.textContent || ''
            };
        }

        // 解析 items（按当前未删除分类动态解析）
        const itemsNode = shopNode.querySelector('items');
        const items = {};
        const targetCategoryIds = ['all'].concat(getShopCategories().map(cat => cat.id));
        const findChildByTag = (parent, tag) => {
            if (!parent) return null;
            const lower = String(tag).toLowerCase();
            return Array.from(parent.children || []).find(el => el.tagName && el.tagName.toLowerCase() === lower) || null;
        };

        targetCategoryIds.forEach(catId => {
            items[catId] = [];
            const catNode = findChildByTag(itemsNode, catId);
            if (catNode) {
                Array.from(catNode.children || []).forEach(itemNode => {
                    if (!itemNode.tagName || itemNode.tagName.toLowerCase() !== 'item') return;
                    const parsedItem = parseShopItemXmlNode(itemNode);
                    if (parsedItem) items[catId].push(parsedItem);
                });
            }
        });

        shopState.banner = banner;
        shopState.items = items;

        // 保存到数据库
        chat.shopData = {
            banner: banner,
            items: items,
            lastUpdated: Date.now()
        };
        await dexieDB.characters.update(chat.id, { shopData: cloneShopPlain(chat.shopData) });

    } catch (e) {
        console.error("XML Parse Error", e);
        throw new Error("XML Parse Error");
    }
}

// 渲染内容
function renderShopContent() {
    const container = document.getElementById('shop-content-container');
    container.innerHTML = '';

    // 1. 渲染 Banner (仅在全部页)
    if (shopState.currentTab === 'all' && shopState.banner) {
        const banner = document.createElement('div');
        banner.className = 'shop-banner';
        // 使用 AI 返回的颜色，或者默认渐变
        const bgStart = shopState.banner.bgStart || '#ff9a9e';
        const bgEnd = shopState.banner.bgEnd || '#fecfef';
        banner.style.background = `linear-gradient(135deg, ${bgStart} 0%, ${bgEnd} 100%)`;
        
        banner.innerHTML = `
            <div class="shop-banner-tag">限时活动</div>
            <div class="shop-banner-title">${escapeShopText(shopState.banner.title)}</div>
            <div class="shop-banner-desc">${escapeShopText(shopState.banner.desc)}</div>
            <div class="shop-banner-decoration">🎁</div>
        `;
        container.appendChild(banner);
    }

    // 2. 渲染网格
    const grid = document.createElement('div');
    grid.className = 'shop-grid';
    
    const items = shopState.items[shopState.currentTab] || [];
    
    if (items.length === 0) {
        container.innerHTML += `<div class="shop-empty-state"><div class="empty-title">暂无商品内容</div><div class="empty-subtitle">可搜索商品，或点刷新生成分类推荐</div></div>`;
        return;
    }

    items.forEach(item => {
        const card = document.createElement('div');
        card.className = `shop-item-card ${item.isAd ? 'ad-item' : ''}`;
        
        // 图标匹配
        let svgIcon = ShopIcons[item.type] || ShopIcons.mystery;
        // 颜色随机微调
        const iconColor = item.isAd ? '#f1c40f' : '#FF6B00';
        
        card.innerHTML = `
            <div class="shop-item-image-box">
                <div class="shop-item-svg" style="color: ${iconColor}; width: 64px; height: 64px;">${svgIcon}</div>
                ${item.isAd ? '<div class="shop-item-ad-badge">广告</div>' : ''}
            </div>
            <div class="shop-item-info">
                <div class="shop-item-name">${escapeShopText(item.name)}</div>
                <div class="shop-item-desc">${escapeShopText(item.desc)}</div>
                <div class="shop-item-footer">
                    <div class="shop-item-price">${escapeShopText(item.price)}</div>
                    <div class="shop-item-buy-btn" data-shop-action="add" role="button" aria-label="加入购物车">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M11 11V5h2v6h6v2h-6v6h-2v-6H5v-2z"></path></svg>
                    </div>
                </div>
            </div>
        `;

        card.querySelector('[data-shop-action="add"]')?.addEventListener('click', (event) => {
            event.stopPropagation();
            addToCart(item);
        });

        // 点击卡片不再直接加入购物车，防止误触
        // card.onclick = () => addToCart(item);
        grid.appendChild(card);
    });

    container.appendChild(grid);
}

// 打开配送选择弹窗 (现在用于购物车结算)
function openCartDeliveryModal() {
    const modal = document.getElementById('shop-delivery-modal');
    const title = document.getElementById('shop-delivery-item-name');
    
    const totalCount = shopState.cart.reduce((sum, i) => sum + i.quantity, 0);
    const totalPrice = shopState.cart.reduce((sum, i) => sum + (parseShopPrice(i.item.price) * i.quantity), 0);
    
    title.textContent = `结算 ${totalCount} 件商品 (合计 ¥${totalPrice.toFixed(2)})`;
    
    // 重置选择
    document.querySelectorAll('.delivery-option-card').forEach(el => el.classList.remove('active'));
    document.querySelector('.delivery-option-card[data-type="timed"]').classList.add('active'); 
    
    modal.classList.add('visible');
}

// 确认购买
function confirmPurchase() {
    if (shopState.cart.length === 0) return;

    // 获取当前角色信息
    const chat = getShopChat();
    if (!chat) return;
    const realName = chat.realName;
    const myName = chat.myName;

    // 获取选中的配送方式
    const activeOption = document.querySelector('.delivery-option-card.active');
    const deliveryType = activeOption ? activeOption.dataset.type : 'timed';
    
    let deliveryName = '30分钟后送达';
    if (deliveryType === 'instant') deliveryName = '即时送达';
    if (deliveryType === 'pay-for-me') deliveryName = '代付请求';
    if (deliveryType === 'pickup') deliveryName = '门店自提';
    
    if (deliveryType === 'pickup') {
        const code = document.getElementById('shop-pickup-code').value.trim();
        if (!code) {
            alert('请输入自提口令');
            return;
        }
        deliveryName = `自提口令: ${code}`;
    }
    
    // 计算总价
    const totalPrice = shopState.cart.reduce((sum, i) => sum + (parseShopPrice(i.item.price) * i.quantity), 0);

    // 钱包余额校验（代付请求不扣自己的钱）
    // 还没选卡之前先按三张卡合计粗查；真正扣款按支付弹层里选中的那张卡（见 Wallet.spend）
    if (deliveryType !== 'pay-for-me' && totalPrice > 0 && window.Wallet) {
        const canPayAny = typeof Wallet.canAffordAny === 'function' ? Wallet.canAffordAny(totalPrice) : Wallet.canAfford(totalPrice);
        if (!canPayAny) {
            showToast(`钱包余额不足，还差 ¥${(totalPrice - Wallet.balance()).toFixed(2)}`);
            return;
        }
    }

    // 生成商品列表字符串: 商品名x数量
    const itemsStr = shopState.cart.map(entry => `${entry.item.name} x${entry.quantity}`).join(', ');

    // 后续完整购买流程（扣款 + 创建订单 + 发消息 + 清空购物车 + 关弹窗）
    const doPurchase = () => {
        // 从钱包扣款
        if (deliveryType !== 'pay-for-me' && totalPrice > 0 && window.Wallet) {
            const paid = Wallet.spend(totalPrice, {
                type: 'payment',
                title: '商城购物',
                subtitle: `${deliveryName} · ${itemsStr.length > 28 ? itemsStr.slice(0, 28) + '…' : itemsStr}`
            });
            if (!paid) { showToast('钱包余额不足'); return; }
        }
        // 创建订单记录（带商品快照，入库时保留图标/描述/价格/规格）
        const itemsDetail = shopState.cart.map((entry) => {
            const src = entry.item || {};
            const detail = {
                name: src.name,
                desc: src.desc || '',
                price: src.price == null ? '' : String(src.price),
                type: src.type || 'mystery',
                qty: entry.quantity
            };
            if (src.style) detail.style = String(src.style);
            const itemSpecs = normalizeWarehouseSpecs(src.specs);
            if (itemSpecs.length) detail.specs = itemSpecs;
            if (src.image) detail.image = String(src.image);
            if (src.htmlCode) detail.htmlCode = String(src.htmlCode);
            if (src.htmlSrc) detail.htmlSrc = String(src.htmlSrc);
            return detail;
        });
        const order = addOrder({
            items: itemsStr,
            totalPrice: totalPrice.toFixed(2),
            deliveryType: deliveryName,
            itemsDetail
        });
        // 正常下单的商品默认进仓库（代付请求等付款后再入库）
        syncWarehouseFromOrders();
        // 格式生成
        let messageText = '';
        if (deliveryType === 'pay-for-me') {
            messageText = `[${myName}向${realName}发起了代付请求:${totalPrice.toFixed(2)}|${itemsStr}]`;
        } else {
            messageText = `[${myName}为${realName}下单了：${deliveryName}|${totalPrice.toFixed(2)}|${itemsStr}]`;
        }
        clearCart();
        document.getElementById('shop-delivery-modal').classList.remove('visible');
        if (!currentChatId) {
            currentChatId = chat.id;
            currentChatType = 'private';
            if (typeof updateCustomBubbleStyle === 'function') updateCustomBubbleStyle(chat.id, chat.customBubbleCss, chat.useCustomBubbleCss);
            if (typeof openChatRoom === 'function') openChatRoom(chat.id, 'private');
        } else {
        switchScreen('chat-room-screen');
        }
        // 调用 chat.js 的发送逻辑
        const input = document.getElementById('message-input');
        if (input) {
            input.value = messageText;
            document.getElementById('send-message-btn').click();
        }
        // 把订单绑定到刚发出的那条聊天消息，后续代付结果/自提状态都能同步回收货页
        const sentMsg = Array.isArray(chat.history)
            ? [...chat.history].reverse().find(m => m && m.role === 'user' && String(m.content || '').includes(messageText))
            : null;
        if (sentMsg && sentMsg.id) {
            order.sourceMsgId = sentMsg.id;
            saveOrders();
        }
    };

    // 代付请求不扣自己的钱，直接下单；其他支付前弹窗验证密码
    if (deliveryType === 'pay-for-me' || totalPrice <= 0) {
        doPurchase();
    } else {
        showPayPassword({
            amount: totalPrice.toFixed(2),
            title: '商城支付',
            fromLabel: 'FROM',
            fromValue: '余额',
            toLabel: 'TO',
            toValue: `为 ${realName} 下单`,
            item: `${deliveryName} · ${itemsStr.slice(0, 22)}`,
            onSuccess: doPurchase
        });
    }
}

// 配送选项点击逻辑 (HTML 中 onclick 绑定)
window.selectDeliveryOption = function(type) {
    document.querySelectorAll('.delivery-option-card').forEach(el => {
        if (el.dataset.type === type) {
            el.classList.add('active');
        } else {
            el.classList.remove('active');
        }
    });

    const pickupInputContainer = document.getElementById('pickup-code-input-container');
    if (type === 'pickup') {
        pickupInputContainer.style.display = 'block';
    } else {
        pickupInputContainer.style.display = 'none';
    }
};



// 搜索商品
function searchShopItems(query) {
    if (!query) return;
    
    const allItems = [];
    Object.values(shopState.items).forEach(arr => {
        if (arr) allItems.push(...arr);
    });
    
    const results = allItems.filter(item => 
        item.name.toLowerCase().includes(query.toLowerCase()) ||
        item.desc.toLowerCase().includes(query.toLowerCase())
    );
    
    const container = document.getElementById('shop-content-container');
    if (results.length === 0) {
        container.innerHTML = `<div class="shop-empty-state"><div class="empty-title">未找到"${escapeShopText(query)}"相关商品</div><div class="empty-subtitle">试试其他关键词，或点刷新生成推荐</div></div>`;
        return;
    }
    
    container.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'shop-grid';
    
    results.forEach(item => {
        const card = document.createElement('div');
        card.className = `shop-item-card ${item.isAd ? 'ad-item' : ''}`;
        let svgIcon = ShopIcons[item.type] || ShopIcons.mystery;
        const iconColor = item.isAd ? '#f1c40f' : '#FF6B00';
        
        card.innerHTML = `
            <div class="shop-item-image-box">
                <div class="shop-item-svg" style="color: ${iconColor}; width: 64px; height: 64px;">${svgIcon}</div>
                ${item.isAd ? '<div class="shop-item-ad-badge">广告</div>' : ''}
            </div>
            <div class="shop-item-info">
                <div class="shop-item-name">${escapeShopText(item.name)}</div>
                <div class="shop-item-desc">${escapeShopText(item.desc)}</div>
                <div class="shop-item-footer">
                    <div class="shop-item-price">${escapeShopText(item.price)}</div>
                    <div class="shop-item-buy-btn" data-shop-action="add" role="button" aria-label="加入购物车">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M11 11V5h2v6h6v2h-6v6h-2v-6H5v-2z"></path></svg>
                    </div>
                </div>
            </div>
        `;
        card.querySelector('[data-shop-action="add"]')?.addEventListener('click', (event) => {
            event.stopPropagation();
            addToCart(item);
        });
        grid.appendChild(card);
    });
    
    container.appendChild(grid);
}

// 底部 Tab 栏处理：每个图标对应独立页面
function updateBottomTabbar(tab) {
    if (shopGlassBar) shopGlassBar.setActive(tab);
}

// 切换页面模式：home 显示顶部搜索/分类，其余页面只显示页面本身内容
function setShopPageMode(page) {
    const screen = document.getElementById('shop-screen');
    const content = document.getElementById('shop-content-container');
    const plain = page !== 'home';
    if (screen) screen.classList.toggle('shop-page-plain', plain);
    if (content) {
        content.classList.toggle('shop-content-cart', page === 'cart');
        content.classList.toggle('shop-content-fav', page === 'warehouse');
    }
}

function handleBottomTab(tab) {
    shopState.bottomTab = tab;
    closeWarehouseDetail();
    updateBottomTabbar(tab);
    setShopPageMode(tab);

    if (tab === 'home') {
        shopState.currentTab = 'all';
        updateTabsUI('all');
        renderShopContent();
    } else if (tab === 'delivery') {
        renderDeliveryPage();
    } else if (tab === 'warehouse') {
        renderWarehousePage(warehouseSubTab);
    } else if (tab === 'cart') {
        renderCartPage();
    }
}

// 渲染购物清单整页
function renderCartPage() {
    const container = document.getElementById('shop-content-container');
    if (!container) return;

    const totalPrice = shopState.cart.reduce((sum, i) => sum + (parseShopPrice(i.item.price) * i.quantity), 0);
    const isEmpty = shopState.cart.length === 0;

    const listHtml = isEmpty
        ? `<div class="shop-empty-state">
                <div style="font-size: calc(48px * var(--app-font-scale, 1)); margin-bottom: 12px;">🛒</div>
                <div class="empty-title">购物车是空的</div>
                <div class="empty-subtitle">去逛逛，把喜欢的商品加进来吧</div>
            </div>`
        : shopState.cart.map((entry, index) => `
            <div class="cart-item-row" data-cart-index="${index}">
                <div class="cart-item-name">${escapeShopText(entry.item.name)}</div>
                <div class="cart-item-price">¥${escapeShopText(entry.item.price)}</div>
                <div class="cart-item-controls">
                    <button class="cart-ctrl-btn minus" data-cart-action="minus">-</button>
                    <span class="cart-item-qty">${entry.quantity}</span>
                    <button class="cart-ctrl-btn plus" data-cart-action="plus">+</button>
                </div>
            </div>
        `).join('');

    container.innerHTML = `
        <div class="shop-cart-page">
            <div class="shop-cart-page-header">
                <span class="shop-cart-page-title">购物清单</span>
                ${isEmpty ? '' : '<button class="shop-cart-page-clear" onclick="clearCart()">清空</button>'}
            </div>
            <div class="shop-cart-page-list">${listHtml}</div>
            <div class="shop-cart-page-footer">
                <div class="cart-total-price">¥${totalPrice.toFixed(2)}</div>
                <button class="cart-checkout-btn" ${isEmpty ? 'disabled' : ''} onclick="openCartDeliveryModal()">去结算</button>
            </div>
        </div>
    `;

    container.querySelectorAll('[data-cart-action]').forEach((button) => {
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            const row = button.closest('[data-cart-index]');
            const index = Number(row && row.dataset.cartIndex);
            const entry = Number.isInteger(index) ? shopState.cart[index] : null;
            if (!entry) return;
            if (button.dataset.cartAction === 'minus') removeFromCart(entry.item.name);
            else addToCart(entry.item);
        });
    });
}

// 渲染配送/订单页面
function renderDeliveryPage() {
    const container = document.getElementById('shop-content-container');
    container.innerHTML = '';
    
    // 加载订单数据
    loadOrders();
    syncWarehouseFromOrders();
    loadWarehouse();
    updateWarehouseBadge();
    
    if (shopState.orders.length === 0) {
        container.innerHTML = `
            <div class="shop-empty-state">
                <div style="font-size: calc(48px * var(--app-font-scale, 1)); margin-bottom: 12px;">📦</div>
                <div class="empty-title">暂无订单</div>
                <div class="empty-subtitle">下单后可以在这里查看配送状态</div>
            </div>
        `;
        return;
    }
    
    const ordersHtml = shopState.orders.map((order, index) => {
        const dt = String(order.deliveryType || '');
        const isPickup = /自提/.test(dt);
        const isPay = /代付/.test(dt);
        let statusIcon = '📋', statusText = '待处理', statusColor = '#FF9800';
        if (order.status === 'delivered') {
            statusIcon = '✅'; statusText = isPickup ? '已提取' : '已送达'; statusColor = '#4CAF50';
        } else if (order.status === 'rejected') {
            statusIcon = '❌'; statusText = '已拒绝'; statusColor = '#E05A5A';
        } else if (order.status === 'cancelled') {
            statusIcon = '🚫'; statusText = '已取消'; statusColor = '#999';
        } else if (isPay && order.status === 'pending') {
            statusIcon = '⏳'; statusText = '等待TA付款'; statusColor = '#FF9800';
        } else if (isPickup && order.status === 'pending') {
            statusIcon = '📦'; statusText = '待自提'; statusColor = '#FF9800';
        } else if (order.status === 'shipping') {
            statusIcon = '🚚'; statusText = '配送中'; statusColor = '#2196F3';
        }
        const canConfirm = order.status !== 'delivered' && order.status !== 'rejected' && order.status !== 'cancelled' && !(isPay && order.status === 'pending');
        const confirmLabel = isPickup ? '确认已提取' : '确认送达';
        
        return `
            <div class="shop-order-card" style="background: white; border-radius: 12px; padding: 15px; margin-bottom: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.08);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                    <div style="font-size: calc(12px * var(--app-font-scale, 1)); color: #999;">订单号: ${order.orderId}</div>
                    <div style="font-size: calc(12px * var(--app-font-scale, 1)); color: ${statusColor}; font-weight: 600;">${statusIcon} ${statusText}</div>
                </div>
                <div style="font-size: calc(14px * var(--app-font-scale, 1)); color: #333; margin-bottom: 8px;">${order.items}</div>
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div style="font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 600; color: #FF6B00;">¥${order.totalPrice}</div>
                    <div style="font-size: calc(12px * var(--app-font-scale, 1)); color: #999;">${order.deliveryType} · ${order.time}</div>
                </div>
                ${canConfirm ? `
                    <button class="btn btn-secondary" style="width: 100%; margin-top: 10px; font-size: calc(13px * var(--app-font-scale, 1));" onclick="confirmOrderDelivery(${index})">${confirmLabel}</button>
                ` : ''}
            </div>
        `;
    }).join('');
    
    container.innerHTML = `
        <div style="padding: 12px;">
            <h3 style="margin: 0 0 15px 0; font-size: calc(18px * var(--app-font-scale, 1)); color: #333;">我的订单</h3>
            ${ordersHtml}
        </div>
    `;
}

// 仓库页内置的 HTML 商品：整个页面原样作为物品图片展示
const FAV_DEFAULT_HTML_ITEM = {
    id: 'fav_seed_package_tear',
    name: '杜蕾斯',
    style: '经典金装 · 超薄 · 10只装',
    desc: '经典金装超薄款。天然乳胶，柔软贴合，自带润滑。十只独立包装，干净便携，是亲密时刻的一份心意。',
    price: '39.9',
    specs: [
        { label: '品牌', value: '杜蕾斯' },
        { label: '规格', value: '10只装' },
        { label: '颜色', value: '金色' },
        { label: '材质', value: '天然乳胶' },
        { label: '特点', value: '超薄润滑' }
    ],
    quantity: 1,
    image: '',
    htmlCode: '',
    htmlSrc: 'assets/fav-items/package-tear.html',
    createdAt: 0
};
const LEGACY_DEFAULT_HTML_NAME = '包装撕开粒子消散';
const LEGACY_DEFAULT_HTML_DESC = '撕开金色包装，粉末粒子在空气中消散的完整交互页面。';

function normalizeWarehouseSpecs(raw) {
    let arr = raw;
    if (typeof arr === 'string') {
        try { arr = JSON.parse(arr); } catch (e) { arr = []; }
    }
    if (!Array.isArray(arr)) return [];
    return arr.map((x) => ({
        label: x && x.label != null ? String(x.label).trim() : '',
        value: x && x.value != null ? String(x.value).trim() : ''
    })).filter((x) => x.label && x.value);
}

function isDefaultDurexItem(raw) {
    return !!raw && (raw.id === FAV_DEFAULT_HTML_ITEM.id
        || raw.name === LEGACY_DEFAULT_HTML_NAME || raw.key === LEGACY_DEFAULT_HTML_NAME
        || raw.name === FAV_DEFAULT_HTML_ITEM.name || raw.key === FAV_DEFAULT_HTML_ITEM.name
        || (raw.htmlSrc && raw.htmlSrc === FAV_DEFAULT_HTML_ITEM.htmlSrc));
}

// ========== 仓库：商城买到的物品默认入库，送礼物从仓库扣减 ==========
const SHOP_WAREHOUSE_ICON_FALLBACK = ShopIcons.mystery;
const SHOP_TYPE_LABELS = {
    food: '美食',
    gift: '礼物',
    gadget: '数码',
    pill: '药品',
    mystery: '盲盒',
    flower: '鲜花',
    clothes: '服饰'
};
let warehouseSubTab = 'stock';

function normalizeWarehouseType(type) {
    return ShopIcons[type] ? type : 'mystery';
}

// 商城买来的普通商品没有手填规格时，用已有信息补出规格行
function buildFallbackWarehouseSpecs(raw) {
    const out = [];
    if (!raw) return out;
    const style = raw.style == null ? '' : String(raw.style).trim();
    const desc = raw.desc == null ? '' : String(raw.desc).trim();
    if (!style && desc) out.push({ label: '规格', value: desc });
    if (raw.type) {
        const typeLabel = SHOP_TYPE_LABELS[normalizeWarehouseType(raw.type)];
        if (typeLabel) out.push({ label: '分类', value: typeLabel });
    }
    return out;
}

function normalizeWarehouseEntry(raw, isBought) {
    if (!raw || !raw.name) return null;
    const isLegacyDefault = raw.name === LEGACY_DEFAULT_HTML_NAME || raw.key === LEGACY_DEFAULT_HTML_NAME || raw.id === FAV_DEFAULT_HTML_ITEM.id;
    const isDurex = isDefaultDurexItem(raw);
    const descRaw = raw.desc == null ? '' : String(raw.desc);
    const base = {
        key: isLegacyDefault ? FAV_DEFAULT_HTML_ITEM.name : String(raw.key || raw.name),
        name: isLegacyDefault ? FAV_DEFAULT_HTML_ITEM.name : String(raw.name),
        desc: descRaw === LEGACY_DEFAULT_HTML_DESC ? '' : descRaw,
        style: raw.style == null ? '' : String(raw.style),
        price: raw.price == null ? '' : String(raw.price),
        specs: normalizeWarehouseSpecs(raw.specs),
        type: normalizeWarehouseType(raw.type),
        image: raw.image ? String(raw.image) : '',
        htmlSrc: raw.htmlSrc ? String(raw.htmlSrc) : '',
        htmlCode: raw.htmlCode ? String(raw.htmlCode) : '',
        lastAt: Number(raw.lastAt) || Date.now()
    };
    if (raw.specsAuto !== undefined) base.specsAuto = raw.specsAuto;
    if (isDurex) {
        if (!base.style || base.style === '金装') base.style = FAV_DEFAULT_HTML_ITEM.style;
        if (!base.specs.length) base.specs = FAV_DEFAULT_HTML_ITEM.specs.map((s) => ({ ...s }));
    } else if (!base.specs.length && raw.specsAuto !== false) {
        const autoSpecs = buildFallbackWarehouseSpecs(base);
        if (autoSpecs.length) {
            base.specs = autoSpecs;
            base.specsAuto = true;
        }
    }
    if (isBought) {
        return {
            ...base,
            boughtCount: Math.max(0, parseInt(raw.boughtCount, 10) || 0),
            giftCount: Math.max(0, parseInt(raw.giftCount, 10) || 0),
            lastGiftAt: Number(raw.lastGiftAt) || 0
        };
    }
    return {
        ...base,
        qty: Math.max(0, parseInt(raw.qty, 10) || 0),
        firstAt: Number(raw.firstAt) || Date.now()
    };
}

function loadWarehouse() {
    const chat = getShopChat();
    migrateLegacyDefaultName();
    migrateFavoritesIntoWarehouse();
    restoreDefaultHtmlItem();
    upgradeDefaultDurexItem();
    const inv = (chat && Array.isArray(chat.shopInventory)) ? chat.shopInventory : [];
    const bought = (chat && Array.isArray(chat.shopBought)) ? chat.shopBought : [];
    shopState.inventory = inv.map((x) => normalizeWarehouseEntry(x, false)).filter((x) => x && x.qty > 0);
    shopState.bought = bought.map((x) => normalizeWarehouseEntry(x, true)).filter(Boolean);
}

// 给旧数据里的杜蕾斯补上新的副标题、描述、价格和规格
function upgradeDefaultDurexItem() {
    const chat = getShopChat();
    if (!chat || chat.shopWarehouseDurexV2) return;
    const d = FAV_DEFAULT_HTML_ITEM;
    let changed = false;
    const fix = (x) => {
        if (!isDefaultDurexItem(x)) return x;
        changed = true;
        const out = { ...x, name: d.name, key: x.key !== undefined ? d.name : undefined };
        if (out.key === undefined) delete out.key;
        if (!out.style || out.style === '金装') out.style = d.style;
        if (!out.desc || out.desc === LEGACY_DEFAULT_HTML_DESC) out.desc = d.desc;
        if (!out.price) out.price = d.price;
        if (!normalizeWarehouseSpecs(out.specs).length) out.specs = d.specs.map((s) => ({ ...s }));
        return out;
    };
    const inv = (chat.shopInventory || []).map(fix);
    const bought = (chat.shopBought || []).map(fix);
    const favs = (chat.shopFavorites || []).map(fix);
    chat.shopWarehouseDurexV2 = true;
    chat.shopInventory = inv;
    chat.shopBought = bought;
    chat.shopFavorites = favs;
    if (changed) {
        dexieDB.characters.update(chat.id, { shopInventory: inv, shopBought: bought, shopFavorites: favs, shopWarehouseDurexV2: true });
    }
}

// 把旧名字「包装撕开粒子消散」统一改成「杜蕾斯」，并去掉旧描述
function migrateLegacyDefaultName() {
    const chat = getShopChat();
    if (!chat || chat.shopWarehouseRenameDurex) return;
    const isLegacy = (x) => x && (x.name === LEGACY_DEFAULT_HTML_NAME || x.key === LEGACY_DEFAULT_HTML_NAME || x.id === FAV_DEFAULT_HTML_ITEM.id || x.name === FAV_DEFAULT_HTML_ITEM.name || x.key === FAV_DEFAULT_HTML_ITEM.name);
    const fixEntry = (x) => (isLegacy(x) ? { ...x, name: FAV_DEFAULT_HTML_ITEM.name, key: x.key !== undefined ? FAV_DEFAULT_HTML_ITEM.name : undefined, desc: '' } : x);
    const mergeList = (arr, countField) => {
        const out = [];
        const byKey = new Map();
        (arr || []).forEach((raw) => {
            const x = fixEntry(raw);
            if (!x) return;
            const k = String(x.key || x.name);
            if (byKey.has(k)) {
                const cur = byKey.get(k);
                cur[countField] = (Number(cur[countField]) || 0) + (Number(x[countField]) || 0);
                if (countField === 'qty') cur.giftCount = (Number(cur.giftCount) || 0) + (Number(x.giftCount) || 0);
                cur.lastAt = Math.max(Number(cur.lastAt) || 0, Number(x.lastAt) || 0);
            } else {
                const copy = { ...x };
                if (copy.key === undefined) delete copy.key;
                byKey.set(k, copy);
                out.push(copy);
            }
        });
        return out;
    };
    const inv = mergeList(chat.shopInventory, 'qty');
    const bought = mergeList(chat.shopBought, 'boughtCount');
    const favs = (Array.isArray(chat.shopFavorites) ? chat.shopFavorites : []).map(fixEntry);
    const changed = JSON.stringify(inv) !== JSON.stringify(chat.shopInventory || [])
        || JSON.stringify(bought) !== JSON.stringify(chat.shopBought || [])
        || JSON.stringify(favs) !== JSON.stringify(chat.shopFavorites || []);
    chat.shopWarehouseRenameDurex = true;
    chat.shopInventory = inv;
    chat.shopBought = bought;
    chat.shopFavorites = favs;
    if (changed) {
        dexieDB.characters.update(chat.id, { shopInventory: inv, shopBought: bought, shopFavorites: favs, shopWarehouseRenameDurex: true });
    }
}

// 修复部署时被删掉的默认 HTML 商品「杜蕾斯」：一次性补回收藏与全部订单
function restoreDefaultHtmlItem() {
    const chat = getShopChat();
    if (!chat || chat.shopWarehouseDefaultSeedV2 || warehouseFavMigrating) return;
    const item = FAV_DEFAULT_HTML_ITEM;
    const name = item.name;
    chat.shopWarehouseDefaultSeedV2 = true;
    let inv = Array.isArray(chat.shopInventory) ? chat.shopInventory.slice() : [];
    let bought = Array.isArray(chat.shopBought) ? chat.shopBought.slice() : [];
    let favs = Array.isArray(chat.shopFavorites) ? chat.shopFavorites.slice() : [];
    if (!inv.some((x) => x && x.name === name)) {
        inv.unshift(normalizeWarehouseEntry({
            key: name, name, desc: item.desc, style: item.style, price: item.price, type: 'gift', qty: 1,
            specs: item.specs,
            image: item.image, htmlSrc: item.htmlSrc, htmlCode: item.htmlCode
        }, false));
    }
    if (!bought.some((x) => x && x.name === name)) {
        bought.unshift(normalizeWarehouseEntry({
            key: name, name, desc: item.desc, style: item.style, price: item.price, type: 'gift', boughtCount: 1, giftCount: 0,
            specs: item.specs,
            image: item.image, htmlSrc: item.htmlSrc, htmlCode: item.htmlCode
        }, true));
    }
    if (!favs.some((x) => x && x.name === name)) {
        favs.unshift({ ...item });
    }
    chat.shopInventory = inv;
    chat.shopBought = bought;
    chat.shopFavorites = favs;
    chat.shopFavSeedPackageV1 = true;
    dexieDB.characters.update(chat.id, {
        shopInventory: inv,
        shopBought: bought,
        shopFavorites: favs,
        shopFavSeedPackageV1: true,
        shopWarehouseDefaultSeedV2: true
    });
}

let warehouseFavMigrating = false;

// 旧收藏页的收藏物品（含默认 HTML 商品）一次性并入收藏/全部订单，不重复补回
function migrateFavoritesIntoWarehouse() {
    const chat = getShopChat();
    if (!chat || chat.shopWarehouseFavMerged) return;
    chat.shopWarehouseFavMerged = true;
    warehouseFavMigrating = true;
    try {
        loadFavorites();
        const favs = Array.isArray(shopState.favorites) ? shopState.favorites.slice() : [];
        if (favs.length) {
            const entries = favs.map((f) => {
                const isD = f.htmlSrc === FAV_DEFAULT_HTML_ITEM.htmlSrc || f.id === FAV_DEFAULT_HTML_ITEM.id
                    || f.name === FAV_DEFAULT_HTML_ITEM.name || f.name === LEGACY_DEFAULT_HTML_NAME;
                const specs = normalizeWarehouseSpecs(f.specs);
                return {
                    name: f.name || '未命名物品',
                    desc: f.desc || (isD ? FAV_DEFAULT_HTML_ITEM.desc : ''),
                    style: f.style || (isD ? FAV_DEFAULT_HTML_ITEM.style : ''),
                    price: f.price || (isD ? FAV_DEFAULT_HTML_ITEM.price : ''),
                    specs: specs.length ? specs : (isD ? FAV_DEFAULT_HTML_ITEM.specs.map((s) => ({ ...s })) : []),
                    type: 'gift',
                    qty: 1,
                    image: f.image || '',
                    htmlSrc: f.htmlSrc || '',
                    htmlCode: f.htmlCode || ''
                };
            });
            applyWarehouseEntries(entries);
        }
    } finally {
        warehouseFavMigrating = false;
    }
    dexieDB.characters.update(chat.id, { shopWarehouseFavMerged: true });
}

function persistWarehouse() {
    const chat = getShopChat();
    if (!chat) return;
    chat.shopInventory = shopState.inventory;
    chat.shopBought = shopState.bought;
    dexieDB.characters.update(chat.id, {
        shopInventory: shopState.inventory,
        shopBought: shopState.bought
    });
}

function updateWarehouseBadge() {
    if (!shopGlassBar || typeof shopGlassBar.setBadge !== 'function') return;
    const total = shopState.inventory.reduce((sum, item) => sum + (item.qty || 0), 0);
    shopGlassBar.setBadge('warehouse', total);
}

function applyWarehouseEntries(entries) {
    if (!Array.isArray(entries) || !entries.length) return false;
    loadWarehouse();
    let changed = false;
    entries.forEach((entry) => {
        const name = entry && entry.name ? String(entry.name).trim() : '';
        if (!name) return;
        const qty = Math.max(1, parseInt(entry.qty, 10) || 1);
        const key = name;
        let inv = shopState.inventory.find((x) => x.key === key);
        if (!inv) {
            inv = normalizeWarehouseEntry({
                key, name, desc: entry.desc, style: entry.style, price: entry.price, specs: entry.specs, type: entry.type, qty: 0,
                image: entry.image, htmlSrc: entry.htmlSrc, htmlCode: entry.htmlCode
            }, false);
            shopState.inventory.unshift(inv);
        }
        inv.qty += qty;
        inv.lastAt = Date.now();
        if (entry.desc) inv.desc = String(entry.desc);
        if (entry.style) inv.style = String(entry.style);
        if (Array.isArray(entry.specs) && entry.specs.length) inv.specs = normalizeWarehouseSpecs(entry.specs);
        if (entry.price != null && entry.price !== '') inv.price = String(entry.price);
        if (entry.type) inv.type = normalizeWarehouseType(entry.type);
        if (entry.image) inv.image = String(entry.image);
        if (entry.htmlSrc) inv.htmlSrc = String(entry.htmlSrc);
        if (entry.htmlCode) inv.htmlCode = String(entry.htmlCode);

        let bought = shopState.bought.find((x) => x.key === key);
        if (!bought) {
            bought = normalizeWarehouseEntry({
                key, name, desc: entry.desc, style: entry.style, price: entry.price, specs: entry.specs, type: entry.type, boughtCount: 0, giftCount: 0,
                image: entry.image, htmlSrc: entry.htmlSrc, htmlCode: entry.htmlCode
            }, true);
            shopState.bought.unshift(bought);
        }
        bought.boughtCount += qty;
        bought.lastAt = Date.now();
        if (entry.desc) bought.desc = String(entry.desc);
        if (entry.style) bought.style = String(entry.style);
        if (Array.isArray(entry.specs) && entry.specs.length) bought.specs = normalizeWarehouseSpecs(entry.specs);
        if (entry.price != null && entry.price !== '') bought.price = String(entry.price);
        if (entry.type) bought.type = normalizeWarehouseType(entry.type);
        if (entry.image) bought.image = String(entry.image);
        if (entry.htmlSrc) bought.htmlSrc = String(entry.htmlSrc);
        if (entry.htmlCode) bought.htmlCode = String(entry.htmlCode);
        changed = true;
    });
    if (changed) persistWarehouse();
    return changed;
}

function findShopItemMetaByName(name) {
    const pools = Object.values(shopState.items || {});
    for (const arr of pools) {
        if (!Array.isArray(arr)) continue;
        const hit = arr.find((x) => x && x.name === name);
        if (hit) return hit;
    }
    return null;
}

function parseOrderItemEntries(order) {
    if (Array.isArray(order && order.itemsDetail) && order.itemsDetail.length) {
        return order.itemsDetail.map((entry) => {
            const meta = findShopItemMetaByName(entry.name) || {};
            const specs = normalizeWarehouseSpecs(entry.specs);
            const metaSpecs = specs.length ? [] : normalizeWarehouseSpecs(meta.specs);
            return {
                name: entry.name,
                desc: entry.desc || meta.desc || '',
                style: entry.style || meta.style || '',
                price: entry.price != null && entry.price !== '' ? entry.price : (meta.price == null ? '' : String(meta.price)),
                type: entry.type || meta.type || 'mystery',
                qty: Math.max(1, parseInt(entry.qty, 10) || 1),
                specs: specs.length ? specs : metaSpecs,
                image: entry.image || meta.image || '',
                htmlCode: entry.htmlCode || '',
                htmlSrc: entry.htmlSrc || ''
            };
        }).filter((x) => x.name);
    }
    const raw = String((order && order.items) || '');
    return raw.split(/[,，]\s*/).map((part) => {
        const text = part.trim();
        if (!text) return null;
        const m = text.match(/^(.*?)\s*[xX×]\s*(\d+)$/);
        const name = (m ? m[1] : text).trim();
        const qty = m ? (parseInt(m[2], 10) || 1) : 1;
        const meta = findShopItemMetaByName(name) || {};
        return {
            name,
            desc: meta.desc || '',
            style: meta.style || '',
            price: meta.price == null ? '' : String(meta.price),
            type: meta.type || 'mystery',
            specs: normalizeWarehouseSpecs(meta.specs),
            qty
        };
    }).filter(Boolean);
}

function orderCountsForWarehouse(order) {
    if (!order) return false;
    const dt = String(order.deliveryType || '');
    const isPay = /代付/.test(dt);
    if (order.status === 'rejected' || order.status === 'cancelled') return false;
    if (isPay && order.status !== 'shipping' && order.status !== 'delivered') return false;
    return true;
}

function syncWarehouseFromOrders() {
    const chat = getShopChat();
    if (!chat) return;
    if (!Array.isArray(shopState.orders)) shopState.orders = [];
    loadWarehouse();
    let ordersChanged = false;
    let warehouseChanged = false;
    shopState.orders.forEach((order) => {
        if (!order || order.warehouseSynced) return;
        if (orderCountsForWarehouse(order)) {
            const entries = parseOrderItemEntries(order);
            if (entries.length && applyWarehouseEntries(entries)) warehouseChanged = true;
        }
        order.warehouseSynced = true;
        ordersChanged = true;
    });
    if (ordersChanged) {
        chat.shopOrders = shopState.orders;
        dexieDB.characters.update(chat.id, { shopOrders: shopState.orders });
    }
    loadWarehouse();
    updateWarehouseBadge();
}

function consumeWarehouseItem(name, qty) {
    const need = Math.max(1, parseInt(qty, 10) || 1);
    loadWarehouse();
    const inv = shopState.inventory.find((x) => x.name === name || x.key === name);
    if (!inv || inv.qty < need) return false;
    inv.qty -= need;
    const key = inv.key;
    if (inv.qty <= 0) {
        shopState.inventory = shopState.inventory.filter((x) => x.key !== key);
    }
    const bought = shopState.bought.find((x) => x.key === key);
    if (bought) {
        bought.giftCount = (bought.giftCount || 0) + need;
        bought.lastGiftAt = Date.now();
    }
    persistWarehouse();
    updateWarehouseBadge();
    if (shopState.bottomTab === 'warehouse') renderWarehousePage(warehouseSubTab);
    return true;
}

function warehouseIconHtml(type) {
    const svg = ShopIcons[type] || SHOP_WAREHOUSE_ICON_FALLBACK;
    return `<div class="wh-thumb">${svg}</div>`;
}

function warehouseMediaHtml(item, index) {
    if (item.htmlSrc) {
        return `<div class="wh-media-wrap"><div class="fav-html-wrap"><iframe class="fav-html-frame" src="${escapeShopText(bustHtmlSrc(item.htmlSrc))}" sandbox="allow-scripts" scrolling="no" loading="eager" tabindex="-1"></iframe></div></div>`;
    }
    if (item.htmlCode) {
        return `<div class="wh-media-wrap"><div class="fav-html-wrap"><iframe class="fav-html-frame" data-wh-html-index="${index}" sandbox="allow-scripts" scrolling="no" loading="eager" tabindex="-1"></iframe></div></div>`;
    }
    if (item.image) {
        return `<div class="wh-media-wrap"><img class="wh-media-img" src="${escapeShopText(item.image)}" alt="${escapeShopText(item.name)}"></div>`;
    }
    return warehouseIconHtml(item.type);
}

function renderWarehousePage(subTab) {
    const container = document.getElementById('shop-content-container');
    if (!container) return;
    if (subTab === 'stock' || subTab === 'bought') warehouseSubTab = subTab;

    if (Array.isArray(shopState.orders)) syncWarehouseFromOrders();
    loadWarehouse();
    updateWarehouseBadge();

    let bodyHtml = '';
    if (warehouseSubTab === 'stock') {
        bodyHtml = shopState.inventory.length === 0
            ? `<div class="fav-empty"><div class="fav-empty-icon">📦</div><div class="fav-empty-title">仓库还是空的</div><div class="fav-empty-sub">去商城下单，买的东西会放到这里</div></div>`
            : `<div class="wh-grid">${shopState.inventory.map((item, index) => `
                <article class="wh-card" data-wh-open="${index}" data-wh-source="stock">
                    ${warehouseMediaHtml(item, index)}
                    <div class="wh-name">${escapeShopText(item.name)}</div>
                    <div class="wh-foot">
                        <span class="wh-price">${item.price ? `¥${escapeShopText(item.price)}` : ''}</span>
                        <span class="wh-qty">×${item.qty}</span>
                    </div>
                </article>`).join('')}</div>`;
    } else {
        bodyHtml = shopState.bought.length === 0
            ? `<div class="fav-empty"><div class="fav-empty-icon">🧾</div><div class="fav-empty-title">还没有订单</div></div>`
            : `<div class="wh-grid">${shopState.bought.map((item, index) => {
                const stock = shopState.inventory.find((x) => x.key === item.key);
                return `
                <article class="wh-card wh-card-bought" data-wh-open="${index}" data-wh-source="bought">
                    ${warehouseMediaHtml(item, index)}
                    <div class="wh-name">${escapeShopText(item.name)}</div>
                    <div class="wh-bought-line">买过 ${item.boughtCount} 次${item.giftCount ? ` · 送过 ${item.giftCount}` : ''}</div>
                    <div class="wh-foot">
                        <span class="wh-price">${item.price ? `¥${escapeShopText(item.price)}` : ''}</span>
                        <span class="wh-qty wh-qty-stock">${stock ? `仓库存 ${stock.qty}` : '已送完'}</span>
                    </div>
                </article>`;
            }).join('')}</div>`;
    }

    container.innerHTML = `
        <div class="shop-fav-page shop-wh-page">
            <div class="fav-topbar">
                <div>
                    <h1 class="fav-title">仓库</h1>
                </div>
            </div>
            <div class="wh-seg" role="tablist">
                <button type="button" class="wh-seg-btn ${warehouseSubTab === 'stock' ? 'active' : ''}" data-wh-sub="stock">收藏</button>
                <button type="button" class="wh-seg-btn ${warehouseSubTab === 'bought' ? 'active' : ''}" data-wh-sub="bought">全部订单</button>
            </div>
            <div class="wh-body">${bodyHtml}</div>
        </div>
    `;

    container.querySelectorAll('[data-wh-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
            closeWarehouseDetail();
            renderWarehousePage(btn.dataset.whSub);
        });
    });

    container.querySelectorAll('[data-wh-open]').forEach((card) => {
        card.addEventListener('click', () => {
            const index = Number(card.dataset.whOpen);
            const source = card.dataset.whSource;
            const list = source === 'stock' ? shopState.inventory : shopState.bought;
            openWarehouseDetail(list[index], source);
        });
    });

    const activeList = warehouseSubTab === 'stock' ? shopState.inventory : shopState.bought;
    container.querySelectorAll('[data-wh-html-index]').forEach((frame) => {
        const item = activeList[Number(frame.dataset.whHtmlIndex)];
        if (item && item.htmlCode) frame.srcdoc = item.htmlCode;
    });
    scaleFavoriteFrames(container);
}

// 仓库/全部订单 商品详情页
let whDetailKey = '';
let whDetailSource = 'stock';

function wrapWhHtmlCode(code) {
    return `<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;box-sizing:border-box}</style>${code || ''}`;
}

function openWarehouseDetail(item, source) {
    if (!item) return;
    closeWarehouseDetail();
    const screen = document.getElementById('shop-screen');
    if (!screen) return;
    whDetailKey = item.key || item.name;
    whDetailSource = source === 'bought' ? 'bought' : 'stock';

    let mediaHtml = '';
    if (item.htmlSrc) {
        mediaHtml = `<iframe class="fav-detail-frame" src="${escapeShopText(bustHtmlSrc(item.htmlSrc))}" sandbox="allow-scripts allow-same-origin" scrolling="no"></iframe>`;
    } else if (item.htmlCode) {
        mediaHtml = `<iframe class="fav-detail-frame" data-wh-detail-html sandbox="allow-scripts" scrolling="no"></iframe>`;
    } else if (item.image) {
        mediaHtml = `<img class="fav-detail-img" src="${escapeShopText(item.image)}" alt="${escapeShopText(item.name)}">`;
    } else {
        mediaHtml = `<div class="fav-detail-media-empty wh-detail-icon">${ShopIcons[item.type] || SHOP_WAREHOUSE_ICON_FALLBACK}</div>`;
    }

    let stockText = '';
    let countsText = '';
    if (whDetailSource === 'stock') {
        stockText = `库存 ×${item.qty}`;
    } else {
        const stock = shopState.inventory.find((x) => x.key === item.key);
        stockText = stock ? `仓库存 ${stock.qty}` : '已送完';
        countsText = `买过 ${item.boughtCount || 0} 次${item.giftCount ? ` · 送过 ${item.giftCount} 次` : ''}`;
    }
    const styleText = (item.style || '').trim();
    const priceText = (item.price || '').trim();
    const specs = normalizeWarehouseSpecs(item.specs);
    const descText = String(item.desc || '').trim();
    const specValues = new Set(specs.map((s) => s.value));
    const showDesc = descText && !specValues.has(descText);

    const overlay = document.createElement('div');
    overlay.className = 'fav-detail wh-detail';
    overlay.innerHTML = `
        <div class="fav-detail-head">
            <button class="fav-detail-back" id="wh-detail-back" aria-label="返回">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <button class="wh-detail-edit" id="wh-detail-edit" type="button" aria-label="编辑商品">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>
            </button>
        </div>
        <div class="fav-detail-media">
            <div class="fav-detail-frame-wrap">${mediaHtml}</div>
        </div>
        <div class="fav-detail-body">
            <div class="wh-detail-title-row">
                <h2 class="fav-detail-name">${escapeShopText(item.name || '未命名物品')}</h2>
                <span class="wh-detail-stock">${stockText}</span>
            </div>
            ${(styleText || priceText) ? `
            <div class="wh-detail-subrow">
                <span class="wh-detail-sub">${escapeShopText(styleText)}</span>
                ${priceText ? `<span class="wh-detail-price"><small>¥</small>${escapeShopText(priceText)}</span>` : ''}
            </div>` : ''}
            <div class="wh-detail-rule"></div>
            ${showDesc ? `<p class="fav-detail-desc">${escapeShopText(descText)}</p>` : ''}
            ${specs.length ? `
            <div class="wh-detail-specs">
                ${specs.map((s) => `<div class="wh-detail-spec"><span class="wh-spec-label">${escapeShopText(s.label)}</span><span class="wh-spec-value">${escapeShopText(s.value)}</span></div>`).join('')}
            </div>` : ''}
            ${countsText ? `<div class="wh-detail-counts">${countsText}</div>` : ''}
        </div>
    `;
    screen.appendChild(overlay);

    document.getElementById('wh-detail-back')?.addEventListener('click', closeWarehouseDetail);
    document.getElementById('wh-detail-edit')?.addEventListener('click', () => openWarehouseEditModal(whDetailKey));
    const htmlFrame = overlay.querySelector('[data-wh-detail-html]');
    if (htmlFrame && item.htmlCode) htmlFrame.srcdoc = wrapWhHtmlCode(item.htmlCode);
    fitFavoriteDetailFrame();
}

function closeWarehouseDetail() {
    document.querySelector('.wh-detail')?.remove();
    whDetailKey = '';
    whDetailSource = 'stock';
}

// 商品信息编辑弹窗（图片/名称/价格/副标题/描述/规格）
function openWarehouseEditModal(itemKey) {
    const item = shopState.inventory.find((x) => x.key === itemKey) || shopState.bought.find((x) => x.key === itemKey);
    if (!item) return;
    const modal = document.getElementById('wh-edit-modal');
    if (!modal) return;
    const nameInput = document.getElementById('wh-edit-name');
    const priceInput = document.getElementById('wh-edit-price');
    const styleInput = document.getElementById('wh-edit-style');
    const descInput = document.getElementById('wh-edit-desc');
    const specsBox = document.getElementById('wh-edit-specs');
    const oldKey = item.key || item.name;

    nameInput.value = item.name || '';
    priceInput.value = item.price || '';
    styleInput.value = item.style || '';
    descInput.value = item.desc || '';

    // 商品图片：上传图片 / 输入 HTML·CSS 代码
    const imageInput = document.getElementById('wh-edit-image-input');
    const imagePreview = document.getElementById('wh-edit-image-preview');
    const uploadHint = document.getElementById('wh-edit-upload-hint');
    const codeInput = document.getElementById('wh-edit-code');
    const paneImage = document.getElementById('wh-media-pane-image');
    const paneCode = document.getElementById('wh-media-pane-code');
    const mediaTabs = Array.from(modal.querySelectorAll('[data-wh-media-tab]'));
    const initialCode = item.htmlCode || '';
    let imageDraft = item.image || '';
    let mediaDirty = '';
    let mediaMode = initialCode ? 'code' : 'image';

    codeInput.value = initialCode;
    if (imageDraft) {
        imagePreview.src = imageDraft;
        imagePreview.hidden = false;
        uploadHint.textContent = '点击更换图片';
    } else {
        imagePreview.removeAttribute('src');
        imagePreview.hidden = true;
        uploadHint.textContent = '点击上传图片';
    }
    if (imageInput) imageInput.value = '';

    const setMediaTab = (mode) => {
        mediaMode = mode;
        mediaTabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.whMediaTab === mode));
        if (paneImage) paneImage.hidden = mode !== 'image';
        if (paneCode) paneCode.hidden = mode !== 'code';
    };
    mediaTabs.forEach((tab) => {
        tab.onclick = () => setMediaTab(tab.dataset.whMediaTab);
    });
    setMediaTab(mediaMode);

    if (imageInput) {
        imageInput.onchange = () => {
            const file = imageInput.files && imageInput.files[0];
            if (!file) return;
            readFavoriteImage(file).then((dataUrl) => {
                imageDraft = dataUrl;
                mediaDirty = 'image';
                imagePreview.src = dataUrl;
                imagePreview.hidden = false;
                uploadHint.textContent = '点击更换图片';
                setMediaTab('image');
            }).catch(() => {
                showToast('图片读取失败');
            }).finally(() => { imageInput.value = ''; });
        };
    }
    codeInput.oninput = () => {
        const val = codeInput.value.trim();
        if (val && val !== initialCode.trim()) mediaDirty = 'code';
        else if (!val && mediaDirty === 'code') mediaDirty = '';
    };

    const renderSpecRow = (spec = { label: '', value: '' }) => {
        const row = document.createElement('div');
        row.className = 'wh-spec-edit-row';
        row.innerHTML = `
            <input type="text" class="wh-spec-edit-label" placeholder="项目，如 颜色" value="${escapeShopText(spec.label || '')}">
            <input type="text" class="wh-spec-edit-value" placeholder="内容，如 金色" value="${escapeShopText(spec.value || '')}">
            <button type="button" class="wh-spec-edit-del" aria-label="删除这一项">×</button>
        `;
        row.querySelector('.wh-spec-edit-del').addEventListener('click', () => row.remove());
        return row;
    };
    specsBox.innerHTML = '';
    const specs = normalizeWarehouseSpecs(item.specs);
    if (specs.length) specs.forEach((s) => specsBox.appendChild(renderSpecRow(s)));
    else specsBox.appendChild(renderSpecRow());

    document.getElementById('wh-edit-add-spec').onclick = () => {
        const row = renderSpecRow();
        specsBox.appendChild(row);
        row.querySelector('.wh-spec-edit-label').focus();
    };
    document.getElementById('wh-edit-close').onclick = () => modal.classList.remove('visible');
    document.getElementById('wh-edit-cancel').onclick = () => modal.classList.remove('visible');
    modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('visible'); };
    document.getElementById('wh-edit-save').onclick = () => {
        const newName = nameInput.value.trim() || item.name;
        const newSpecs = Array.from(specsBox.querySelectorAll('.wh-spec-edit-row')).map((row) => ({
            label: row.querySelector('.wh-spec-edit-label').value.trim(),
            value: row.querySelector('.wh-spec-edit-value').value.trim()
        })).filter((s) => s.label && s.value);
        const patch = {
            name: newName,
            key: newName,
            price: priceInput.value.trim(),
            style: styleInput.value.trim(),
            desc: descInput.value.trim(),
            specs: newSpecs,
            specsAuto: false
        };
        if (mediaDirty === 'image' && imageDraft) {
            patch.image = imageDraft;
            patch.htmlCode = '';
            patch.htmlSrc = '';
        } else if (mediaDirty === 'code') {
            const codeVal = codeInput.value.trim();
            if (codeVal) {
                patch.htmlCode = codeVal;
                patch.image = '';
                patch.htmlSrc = '';
            }
        }
        saveWarehouseEdit(oldKey, patch);
        modal.classList.remove('visible');
        loadWarehouse();
        const updated = shopState.inventory.find((x) => x.key === newName) || shopState.bought.find((x) => x.key === newName);
        renderWarehousePage(warehouseSubTab);
        if (updated) openWarehouseDetail(updated, whDetailSource || 'stock');
    };
    modal.classList.add('visible');
    const editBody = modal.querySelector('.wh-edit-body');
    if (editBody) editBody.scrollTop = 0;
}

function saveWarehouseEdit(oldKey, patch) {
    const chat = getShopChat();
    if (!chat) return;
    const oldEntry = shopState.inventory.find((x) => x.key === oldKey) || shopState.bought.find((x) => x.key === oldKey);
    const oldName = oldEntry ? oldEntry.name : oldKey;
    const applyEntry = (x) => {
        if (!x) return x;
        const match = x.key === oldKey || x.name === oldKey || x.name === oldName;
        if (!match) return x;
        return Object.assign({}, x, patch, { key: patch.key || oldKey, name: patch.name || oldName });
    };
    const inv = (chat.shopInventory || []).map(applyEntry);
    const bought = (chat.shopBought || []).map(applyEntry);
    const favs = (chat.shopFavorites || []).map((x) => {
        if (!x) return x;
        const isDurex = isDefaultDurexItem(x) && (isDefaultDurexItem({ name: oldName, id: FAV_DEFAULT_HTML_ITEM.id }));
        if (!(x.name === oldName || (isDurex && x.id === FAV_DEFAULT_HTML_ITEM.id))) return x;
        return Object.assign({}, x, patch);
    });
    chat.shopInventory = inv;
    chat.shopBought = bought;
    chat.shopFavorites = favs;
    dexieDB.characters.update(chat.id, { shopInventory: inv, shopBought: bought, shopFavorites: favs });
}

// 将仓库能力暴露给微信送礼弹窗
window.ShopWarehouse = {
    getInventory() {
        loadWarehouse();
        return shopState.inventory.map((item) => ({ ...item }));
    },
    getBought() {
        loadWarehouse();
        return shopState.bought.map((item) => ({ ...item }));
    },
    consume(name, qty) {
        return consumeWarehouseItem(name, qty);
    },
    iconSvg(type) {
        return ShopIcons[type] || SHOP_WAREHOUSE_ICON_FALLBACK;
    },
    syncFromOrders() {
        if (Array.isArray(shopState.orders)) syncWarehouseFromOrders();
    },
    open() {
        handleBottomTab('warehouse');
    }
};

// 渲染收藏页面（液态玻璃风格，每行最多 3 个，只显示图片 + 名称）
function renderFavoritePage() {
    const container = document.getElementById('shop-content-container');
    if (!container) return;

    loadFavorites();

    const cardsHtml = shopState.favorites.map((item, index) => `
        <article class="fav-card" data-fav-open="${index}">
            <div class="fav-media">${renderFavoriteMedia(item, index)}</div>
            <div class="fav-name">${escapeShopText(item.name || '未命名物品')}</div>
        </article>
    `).join('');

    container.innerHTML = `
        <div class="shop-fav-page">
            <div class="fav-topbar">
                <div>
                    <h1 class="fav-title">收藏</h1>
                    <p class="fav-subtitle">已收录 ${shopState.favorites.length} 件心头好 · 点击物品查看详情</p>
                </div>
                <button class="fav-add-btn" id="fav-add-btn" aria-label="添加收藏">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                </button>
            </div>
            ${shopState.favorites.length === 0 ? `
                <div class="fav-empty">
                    <div class="fav-empty-icon">🫧</div>
                    <div class="fav-empty-title">还没有收藏</div>
                </div>
            ` : `<div class="fav-grid">${cardsHtml}</div>`}
        </div>
    `;

    document.getElementById('fav-add-btn')?.addEventListener('click', openFavoriteAddModal);

    // 点击物品进入全屏详情页
    container.querySelectorAll('[data-fav-open]').forEach((card) => {
        card.addEventListener('click', () => openFavoriteDetail(Number(card.dataset.favOpen)));
    });

    // 内嵌 HTML 商品：写入内容并等比缩放，完整展示整个页面
    container.querySelectorAll('[data-fav-html-index]').forEach((frame) => {
        const item = shopState.favorites[Number(frame.dataset.favHtmlIndex)];
        if (item && item.htmlCode) frame.srcdoc = item.htmlCode;
    });
    scaleFavoriteFrames(container);
}

// 渲染物品媒体：HTML 页面 > 上传图片 > 占位
// HTML 物品 iframe 加缓存穿透参数，改 HTML 后立即生效
const FAV_HTML_BUST = 'v=20261110d';
const bustHtmlSrc = (src) => src ? src + (src.includes('?') ? '&' : '?') + FAV_HTML_BUST : src;

function renderFavoriteMedia(item, index) {
    if (item.htmlSrc) {
        return `<div class="fav-html-wrap"><iframe class="fav-html-frame" src="${escapeShopText(bustHtmlSrc(item.htmlSrc))}" sandbox="allow-scripts" scrolling="no" loading="lazy" tabindex="-1"></iframe></div>`;
    }
    if (item.htmlCode) {
        return `<div class="fav-html-wrap"><iframe class="fav-html-frame" data-fav-html-index="${index}" sandbox="allow-scripts" scrolling="no" loading="lazy" tabindex="-1"></iframe></div>`;
    }
    if (item.image) {
        return `<img class="fav-media-img" src="${item.image}" alt="${escapeShopText(item.name)}">`;
    }
    return `<div class="fav-media-empty">🖼️</div>`;
}

// HTML 物品（package-tear 等 pantoria 模板）对准参数：
// 模板设计画布 1280x720，包装中心设计坐标约 (640, 348)（即旧 360 宽 iframe 下的 y≈98）
const FAV_HTML_ZOOM = 2.4;
const FAV_HTML_ZOOM_DETAIL = 2.8;
const FAV_HTML_VW = 360;
const FAV_HTML_SS = 3;          // 超采样倍率：iframe 按 3 倍尺寸渲染再缩小，避免放大后模糊
const FAV_DESIGN_W = 1280;      // 模板设计宽度
const FAV_DESIGN_H = 720;       // 模板设计高度
const FAV_PACK_CX = 640;        // 包装中心设计 x
const FAV_PACK_CY = 348;        // 包装中心设计 y

// 换算：iframe 内布局 r = frameCssW / 设计宽；CSS 缩放 S 再映射到容器像素
function favFrameTransformOf(wrap, zoom) {
    const w = wrap.clientWidth || 0, h = wrap.clientHeight || 0;
    if (!w || !h) return 'translate(0px, 0px) scale(1)';
    const frameW = FAV_HTML_VW * FAV_HTML_SS;          // iframe CSS 宽（1080）
    const r = frameW / FAV_DESIGN_W;                   // 模板内部布局缩放
    const S = (w / FAV_HTML_VW) * zoom / FAV_HTML_SS;  // iframe -> 容器 的 CSS 缩放
    const tx = w / 2 - FAV_PACK_CX * r * S;
    const ty = h / 2 - FAV_PACK_CY * r * S;
    return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${S.toFixed(4)})`;
}

function favFrameTransform(wrap) {
    return favFrameTransformOf(wrap, FAV_HTML_ZOOM);
}

// HTML 物品：放大对准包装，正方形展示；容器尺寸变化（首次布局/切页）时重算
function scaleFavoriteFrames(scope) {
    (scope || document).querySelectorAll('.fav-html-wrap').forEach((wrap) => {
        const frame = wrap.querySelector('iframe');
        if (!frame) return;
        const apply = () => { frame.style.transform = favFrameTransform(wrap); };
        apply();
        if (!wrap.__favRO) {
            wrap.__favRO = new ResizeObserver(apply);
            wrap.__favRO.observe(wrap);
        }
    });
}

// 打开收藏物品全屏详情页（上半物品媒体、下半信息，可从右上角进入编辑）
function openFavoriteDetail(index) {
    const item = shopState.favorites[index];
    if (!item) return;
    closeFavoriteDetail();
    favoriteDetailIndex = index;

    const screen = document.getElementById('shop-screen');
    if (!screen) return;

    let mediaHtml = '';
    if (item.htmlSrc) {
        mediaHtml = `<iframe class="fav-detail-frame" src="${escapeShopText(bustHtmlSrc(item.htmlSrc))}" sandbox="allow-scripts allow-same-origin" scrolling="no"></iframe>`;
    } else if (item.htmlCode) {
        mediaHtml = `<iframe class="fav-detail-frame" data-fav-detail-html sandbox="allow-scripts" scrolling="no"></iframe>`;
    } else if (item.image) {
        mediaHtml = `<img class="fav-detail-img" src="${item.image}" alt="${escapeShopText(item.name)}">`;
    } else {
        mediaHtml = `<div class="fav-detail-media-empty">🖼️</div>`;
    }

    const chips = [];
    if (item.style) chips.push(`款式 · ${escapeShopText(item.style)}`);
    if (item.price) chips.push(`价格 · ${escapeShopText(item.price)}`);
    chips.push(`数量 · ${item.quantity || 1}`);

    const overlay = document.createElement('div');
    overlay.className = 'fav-detail';
    overlay.innerHTML = `
        <div class="fav-detail-head">
            <button class="fav-detail-back" id="fav-detail-back" aria-label="返回">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <button class="fav-detail-edit" id="fav-detail-edit" aria-label="编辑物品">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
            </button>
        </div>
        <div class="fav-detail-media">
            <div class="fav-detail-frame-wrap">${mediaHtml}</div>
        </div>
        <div class="fav-detail-body">
            <h2 class="fav-detail-name">${escapeShopText(item.name || '未命名物品')}</h2>
            <div class="fav-detail-meta">${chips.map((chip) => `<span class="fav-detail-chip">${chip}</span>`).join('')}</div>
            ${item.desc ? `<p class="fav-detail-desc">${escapeShopText(item.desc)}</p>` : ''}
        </div>
    `;
    screen.appendChild(overlay);

    document.getElementById('fav-detail-back')?.addEventListener('click', closeFavoriteDetail);
    document.getElementById('fav-detail-edit')?.addEventListener('click', () => openFavoriteEditModal(favoriteDetailIndex));

    const htmlFrame = overlay.querySelector('[data-fav-detail-html]');
    if (htmlFrame && item.htmlCode) htmlFrame.srcdoc = item.htmlCode;

    fitFavoriteDetailFrame();
}

// 详情页 HTML：与网格预览同款对准逻辑，缩放更大以占满媒体区
function fitFavoriteDetailFrame() {
    const wrap = document.querySelector('.fav-detail-frame-wrap');
    const frame = wrap ? wrap.querySelector('.fav-detail-frame') : null;
    if (!wrap || !frame) return;
    frame.style.transform = favFrameTransformOf(wrap, FAV_HTML_ZOOM_DETAIL);
}

function closeFavoriteDetail() {
    document.querySelector('.fav-detail')?.remove();
    favoriteDetailIndex = -1;
}

// 打开添加收藏弹窗
function openFavoriteAddModal() {
    openFavoriteModal(-1);
}

// 打开编辑弹窗
function openFavoriteEditModal(index) {
    openFavoriteModal(index);
}

function openFavoriteModal(index) {
    const item = index >= 0 ? shopState.favorites[index] : null;
    favoriteEditIndex = item ? index : -1;
    favoriteImageDraft = item ? (item.image || '') : '';
    favoriteHtmlDraft = item ? (item.htmlCode || '') : '';
    favoriteHtmlSrc = item ? (item.htmlSrc || '') : '';

    const title = document.getElementById('fav-modal-title');
    if (title) title.textContent = item ? '编辑物品' : '添加收藏';
    const saveBtn = document.getElementById('fav-save-btn');
    if (saveBtn) saveBtn.textContent = item ? '保存修改' : '保存';
    const delBtn = document.getElementById('fav-delete-btn');
    if (delBtn) delBtn.hidden = !item;

    const setValue = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.value = value;
    };
    setValue('fav-name-input', item ? item.name || '' : '');
    setValue('fav-style-input', item ? item.style || '' : '');
    setValue('fav-desc-input', item ? item.desc || '' : '');
    setValue('fav-price-input', item ? item.price || '' : '');
    setValue('fav-qty-input', item ? String(item.quantity || 1) : '1');

    const imageInput = document.getElementById('fav-image-input');
    if (imageInput) imageInput.value = '';

    applyFavoriteMediaPreview();
    document.getElementById('fav-add-modal')?.classList.add('visible');
}

function closeFavoriteAddModal() {
    document.getElementById('fav-add-modal')?.classList.remove('visible');
}

// 保存手动添加 / 编辑的收藏物品
function saveFavoriteItem() {
    const nameInput = document.getElementById('fav-name-input');
    const name = nameInput ? nameInput.value.trim() : '';
    if (!name) {
        showToast('请填写物品名称');
        nameInput?.focus();
        return;
    }

    let quantity = parseInt(document.getElementById('fav-qty-input')?.value, 10);
    if (!Number.isFinite(quantity) || quantity < 1) quantity = 1;

    const data = {
        name,
        style: document.getElementById('fav-style-input')?.value.trim() || '',
        desc: document.getElementById('fav-desc-input')?.value.trim() || '',
        price: document.getElementById('fav-price-input')?.value.trim() || '',
        quantity,
        image: favoriteImageDraft,
        htmlCode: favoriteHtmlDraft,
        htmlSrc: favoriteHtmlSrc
    };

    const isEdit = favoriteEditIndex >= 0 && !!shopState.favorites[favoriteEditIndex];
    if (isEdit) {
        shopState.favorites[favoriteEditIndex] = { ...shopState.favorites[favoriteEditIndex], ...data };
    } else {
        shopState.favorites.push({
            id: 'fav_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
            ...data,
            createdAt: Date.now()
        });
    }

    saveFavorites();
    closeFavoriteAddModal();
    if (shopState.bottomTab === 'warehouse') renderWarehousePage('favorites');
    else renderFavoritePage();
    // 详情页开着时实时刷新内容（改名/改图后立即生效）
    if (favoriteDetailIndex >= 0 && shopState.favorites[favoriteDetailIndex]) {
        openFavoriteDetail(favoriteDetailIndex);
    }
    showToast(isEdit ? '已保存修改' : '已添加收藏');
}

function deleteFavoriteItem(index) {
    const item = shopState.favorites[index];
    if (!item) return;
    if (!confirm(`确定要移除「${item.name}」吗？`)) return;
    shopState.favorites.splice(index, 1);
    favoriteEditIndex = -1;
    if (favoriteDetailIndex === index) closeFavoriteDetail();
    else if (favoriteDetailIndex > index) favoriteDetailIndex -= 1;
    saveFavorites();
    closeFavoriteAddModal();
    if (shopState.bottomTab === 'warehouse') renderWarehousePage('favorites');
    else renderFavoritePage();
    if (favoriteDetailIndex >= 0 && shopState.favorites[favoriteDetailIndex]) {
        openFavoriteDetail(favoriteDetailIndex);
    }
    showToast('已移除');
}

// 压缩用户上传的图片，避免占满本地存储
function readFavoriteImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const maxSize = 520;
                const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.width * scale));
                canvas.height = Math.max(1, Math.round(img.height * scale));
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.82));
            };
            img.onerror = () => reject(new Error('图片解析失败'));
            img.src = reader.result;
        };
        reader.onerror = () => reject(new Error('图片读取失败'));
        reader.readAsDataURL(file);
    });
}

// 保存收藏到本地数据库
function saveFavorites() {
    const chat = getShopChat();
    if (chat) {
        chat.shopFavorites = shopState.favorites;
        dexieDB.characters.update(chat.id, { shopFavorites: chat.shopFavorites });
    }
}

// 加载收藏并兼容旧数据
function loadFavorites() {
    const chat = getShopChat();
    let list = (chat && Array.isArray(chat.shopFavorites)) ? chat.shopFavorites.slice() : [];

    // 首次进入收藏页时自动收录内置的 HTML 商品（只加一次，删除后不再出现）
    if (chat && !chat.shopFavSeedPackageV1) {
        if (!list.some((item) => item && item.id === FAV_DEFAULT_HTML_ITEM.id)) {
            list.unshift({ ...FAV_DEFAULT_HTML_ITEM });
        }
        chat.shopFavSeedPackageV1 = true;
        chat.shopFavorites = list;
        dexieDB.characters.update(chat.id, {
            shopFavorites: list,
            shopFavSeedPackageV1: true
        });
    }

    shopState.favorites = list.map((item) => ({
        ...item,
        style: item.style || '',
        desc: item.desc || '',
        image: item.image || '',
        htmlCode: item.htmlCode || '',
        htmlSrc: item.htmlSrc || '',
        price: item.price == null ? '' : String(item.price),
        quantity: Math.max(1, parseInt(item.quantity, 10) || 1)
    }));
}

function formatShopOrderTime(ts) {
    return new Date(ts || Date.now()).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
}

// 添加订单
function addOrder(orderData) {
    const order = {
        orderId: 'ORD' + Date.now() + Math.floor(Math.random() * 1000),
        items: orderData.items,
        totalPrice: orderData.totalPrice,
        deliveryType: orderData.deliveryType,
        time: formatShopOrderTime(orderData.createdAt),
        status: orderData.status || 'pending',
        kind: orderData.kind || 'mall',
        sourceMsgId: orderData.sourceMsgId || '',
        itemsDetail: Array.isArray(orderData.itemsDetail) ? orderData.itemsDetail : [],
        warehouseSynced: false,
        createdAt: orderData.createdAt || Date.now()
    };
    if (!Array.isArray(shopState.orders)) shopState.orders = [];
    shopState.orders.unshift(order);
    saveOrders();
    return order;
}

// 从聊天记录同步订单（TA 主动下的单 / 代付结果 / 自提提取状态 / 配送状态）
function syncShopOrders() {
    const chat = getShopChat();
    if (!chat) { shopState.orders = []; return; }
    if (!Array.isArray(chat.shopOrders)) chat.shopOrders = [];
    const orders = chat.shopOrders;
    const history = Array.isArray(chat.history) ? chat.history : [];
    let changed = false;

    const findOrderByMsg = (msg) => {
        if (msg.id) {
            const byId = orders.find(o => o && o.sourceMsgId === msg.id);
            if (byId) return byId;
        }
        const raw = String(msg.content || '');
        const om = raw.match(/下单了[：:]\s*(.*?)\|(.*?)\|(.*?)\]/);
        if (om) {
            const dt = om[1].trim(), price = om[2].trim(), items = om[3].trim();
            return orders.find(o => o && !o.sourceMsgId
                && String(o.items || '') === items
                && String(o.totalPrice || '') === price
                && String(o.deliveryType || '') === dt) || null;
        }
        const pm = raw.match(/发起了代付请求[：:]\s*(.*?)\|(.*?)\]/);
        if (pm) {
            const price = pm[1].trim(), items = pm[2].trim();
            return orders.find(o => o && !o.sourceMsgId
                && String(o.items || '') === items
                && String(o.totalPrice || '') === price
                && /代付/.test(String(o.deliveryType || ''))) || null;
        }
        return null;
    };

    // 1) 已有订单：跟着对应聊天消息更新状态；普通已付款订单自动进入配送中
    orders.forEach(order => {
        if (!order) return;
        const dt = String(order.deliveryType || '');
        const isPickup = /自提/.test(dt);
        const isPay = /代付/.test(dt);
        const msg = order.sourceMsgId ? history.find(m => m && m.id === order.sourceMsgId) : null;
        if (msg) {
            const raw = String(msg.content || '');
            if (/发起了代付请求/.test(raw)) {
                if (msg.payStatus === 'rejected' && order.status !== 'rejected' && order.status !== 'delivered') {
                    order.status = 'rejected'; changed = true;
                } else if (msg.payStatus === 'paid' && order.status === 'pending') {
                    order.status = 'shipping'; changed = true;
                }
            }
            if (isPickup && msg.isPickedUp && order.status !== 'delivered') {
                order.status = 'delivered'; changed = true;
            }
        }
        if (order.status === 'pending' && !isPickup && !isPay) {
            order.status = 'shipping'; changed = true;
        }
    });

    // 2) 扫描聊天记录：把还没记进收货页的订单补进来，并绑定来源消息
    history.forEach((msg, msgIndex) => {
        if (!msg || !msg.content || (msg.role !== 'assistant' && msg.role !== 'user')) return;
        const raw = String(msg.content);
        const om = raw.match(/下单了[：:]\s*(.*?)\|(.*?)\|(.*?)\]/);
        if (om) {
            const dt = om[1].trim(), price = om[2].trim(), items = om[3].trim();
            const isPickup = /自提/.test(dt);
            let order = findOrderByMsg(msg);
            if (!order) {
                order = {
                    orderId: 'ORD' + (msg.timestamp || Date.now()) + '_' + msgIndex,
                    items, totalPrice: price, deliveryType: dt,
                    time: formatShopOrderTime(msg.timestamp || Date.now()),
                    status: isPickup ? (msg.isPickedUp ? 'delivered' : 'pending') : 'shipping',
                    kind: msg.role === 'assistant' ? 'role_order' : 'mall',
                    sourceMsgId: msg.id || '',
                    createdAt: msg.timestamp || Date.now()
                };
                orders.push(order);
                changed = true;
            } else {
                if (msg.id && order.sourceMsgId !== msg.id) { order.sourceMsgId = msg.id; changed = true; }
                if (isPickup && msg.isPickedUp && order.status !== 'delivered') { order.status = 'delivered'; changed = true; }
                const isPay = /代付/.test(String(order.deliveryType || ''));
                if (order.status === 'pending' && !isPickup && !isPay) { order.status = 'shipping'; changed = true; }
            }
            return;
        }
        const pm = raw.match(/发起了代付请求[：:]\s*(.*?)\|(.*?)\]/);
        if (pm) {
            const price = pm[1].trim(), items = pm[2].trim();
            let order = findOrderByMsg(msg);
            if (msg.role === 'assistant') {
                // TA 发起的代付：我同意付款后才算订单
                if (msg.payStatus === 'paid') {
                    if (!order) {
                        order = {
                            orderId: 'ORD' + (msg.timestamp || Date.now()) + '_' + msgIndex,
                            items, totalPrice: price, deliveryType: '代付订单',
                            time: formatShopOrderTime(msg.timestamp || Date.now()),
                            status: 'shipping', kind: 'role_pay',
                            sourceMsgId: msg.id || '', createdAt: msg.timestamp || Date.now()
                        };
                        orders.push(order); changed = true;
                    } else if (order.status !== 'shipping' && order.status !== 'delivered') {
                        order.status = 'shipping'; changed = true;
                    }
                } else if (msg.payStatus === 'rejected' && order && order.status !== 'rejected' && order.status !== 'delivered') {
                    order.status = 'rejected'; changed = true;
                }
            } else {
                // 我发起的代付：下单时已有一条记录，同步等待/已付/被拒状态
                if (!order) {
                    order = {
                        orderId: 'ORD' + (msg.timestamp || Date.now()) + '_' + msgIndex,
                        items, totalPrice: price, deliveryType: '代付请求',
                        time: formatShopOrderTime(msg.timestamp || Date.now()),
                        status: msg.payStatus === 'rejected' ? 'rejected' : (msg.payStatus === 'paid' ? 'shipping' : 'pending'),
                        kind: 'mall', sourceMsgId: msg.id || '',
                        createdAt: msg.timestamp || Date.now()
                    };
                    orders.push(order); changed = true;
                } else {
                    if (msg.id && order.sourceMsgId !== msg.id) { order.sourceMsgId = msg.id; changed = true; }
                    if (msg.payStatus === 'rejected' && order.status !== 'rejected') { order.status = 'rejected'; changed = true; }
                    else if (msg.payStatus === 'paid' && order.status === 'pending') { order.status = 'shipping'; changed = true; }
                }
            }
        }
    });

    // 新订单排前面，避免补进来的旧订单跑到下面
    const beforeIds = orders.map(o => o && o.orderId).join('|');
    orders.sort((a, b) => (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0));
    if (orders.map(o => o && o.orderId).join('|') !== beforeIds) changed = true;

    shopState.orders = orders;
    if (changed) {
        chat.shopOrders = orders;
        dexieDB.characters.update(chat.id, { shopOrders: orders });
    }
}

// 确认送达 / 确认提取
function confirmOrderDelivery(index) {
    const order = shopState.orders[index];
    if (!order || order.status === 'rejected' || order.status === 'cancelled') return;
    const dt = String(order.deliveryType || '');
    const isPickup = /自提/.test(dt);
    order.status = 'delivered';
    if (isPickup && order.sourceMsgId) {
        const chat = getShopChat();
        const msg = chat && Array.isArray(chat.history) ? chat.history.find(m => m && m.id === order.sourceMsgId) : null;
        if (msg && !msg.isPickedUp) {
            msg.isPickedUp = true;
            try { if (typeof saveData === 'function') saveData(); } catch (e) {}
            try { if (typeof renderMessages === 'function') renderMessages(false, false); } catch (e) {}
        }
    }
    saveOrders();
    syncWarehouseFromOrders();
    renderDeliveryPage();
    showToast(isPickup ? '已确认提取' : '已确认送达');
}

// 保存订单到 localStorage
function saveOrders() {
    const chat = getShopChat();
    if (chat) {
        chat.shopOrders = shopState.orders;
        dexieDB.characters.update(chat.id, { shopOrders: chat.shopOrders });
    }
}

// 加载订单（并同步聊天记录里的 TA 订单 / 代付状态）
function loadOrders() {
    const chat = getShopChat();
    if (!chat) { shopState.orders = []; return; }
    if (!Array.isArray(chat.shopOrders)) chat.shopOrders = [];
    shopState.orders = chat.shopOrders;
    syncShopOrders();
}

// 暴露给全局
window.confirmOrderDelivery = confirmOrderDelivery;

// 清空商城数据
async function clearShopData() {
    const chat = getShopChat();
    if (chat) {
        delete chat.shopData;
        await dexieDB.characters.update(chat.id, { shopData: null });
    }
    const emptyItems = { all: [] };
    getShopCategories().forEach(cat => { emptyItems[cat.id] = []; });
    shopState.items = emptyItems;
    shopState.banner = null;
    shopState.currentTab = 'all';
    renderShopTabs();
    updateTabsUI('all');
    renderShopInitialState();
}

window.searchShopItems = searchShopItems;
window.handleBottomTab = handleBottomTab;
window.clearShopData = clearShopData;
window.openShopCategoryPage = openShopCategoryPage;

// 导出供 main.js 使用
let shopSystemInitialized = false;
window.setupShopSystem = function() {
    if (shopSystemInitialized) return;
    shopSystemInitialized = true;
    initShopSystem();
    // 绑定返回按钮
    const backBtn = document.querySelector('.shop-back-btn');
    if (backBtn) {
        backBtn.onclick = () => {
            switchScreen('home-screen');
        };
    }

    // 绑定弹窗关闭
    const deliveryCancelBtn = document.getElementById('shop-delivery-cancel');
    if (deliveryCancelBtn) {
        deliveryCancelBtn.onclick = () => {
            document.getElementById('shop-delivery-modal').classList.remove('visible');
        };
    }
};
