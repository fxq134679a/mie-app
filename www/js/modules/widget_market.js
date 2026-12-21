// --- 小组件市场 (js/modules/widget_market.js) ---

// --- 小组件市场 (js/modules/widget_market.js) ---

// 基础模板库数据 (纯净版骨架)
const basicWidgetTemplates = [
    {
        id: "skeleton-1x1",
        name: "纯净骨架 (1x1)",
        size: "1x1",
        html: `<!-- 1x1 小组件基础骨架 -->
<div id="{{id}}" class="widget-skeleton-1x1">
    <!-- 使用 data-widget-var 绑定变量，data-widget-type 指定类型(text/image) -->
    <div class="content" data-widget-var="text" data-widget-type="text">{{text}}</div>
</div>`,
        css: `/* 1x1 小组件样式 */
#{{id}}.widget-skeleton-1x1 {
    width: 100%;
    height: 100%;
    background: #ffffff; /* 背景颜色 */
    border-radius: 16px; /* 圆角 */
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 2px 8px rgba(0,0,0,0.05); /* 阴影 */
    box-sizing: border-box;
    padding: 10px;
}
#{{id}} .content {
    font-size: calc(14px * var(--app-font-scale, 1));
    color: #333333;
    text-align: center;
    word-break: break-all;
}`,
        js: ``,
        defaultVars: {
            "text": "1x1"
        }
    },
    {
        id: "skeleton-2x2",
        name: "纯净骨架 (2x2)",
        size: "2x2",
        html: `<!-- 2x2 小组件基础骨架 -->
<div id="{{id}}" class="widget-skeleton-2x2">
    <!-- 图片变量示例 -->
    <div class="image-box" data-widget-var="image" data-widget-type="image" style="background-image: url('{{image}}');"></div>
    <!-- 文本变量示例 -->
    <div class="text-box" data-widget-var="title" data-widget-type="text">{{title}}</div>
</div>`,
        css: `/* 2x2 小组件样式 */
#{{id}}.widget-skeleton-2x2 {
    width: 100%;
    height: 100%;
    background: #ffffff;
    border-radius: 20px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: 0 4px 12px rgba(0,0,0,0.08);
}
#{{id}} .image-box {
    flex: 1;
    background-size: cover;
    background-position: center;
    background-color: #f0f0f0;
}
#{{id}} .text-box {
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: calc(14px * var(--app-font-scale, 1));
    font-weight: bold;
    color: #333;
    background: #fff;
}`,
        js: ``,
        defaultVars: {
            "image": "https://i.postimg.cc/GtbTnxhP/o-o-1.jpg",
            "title": "2x2 标题"
        }
    },
    {
        id: "skeleton-4x2",
        name: "纯净骨架 (4x2)",
        size: "4x2",
        html: `<!-- 4x2 小组件基础骨架 (宽版) -->
<div id="{{id}}" class="widget-skeleton-4x2">
    <div class="left-part" data-widget-var="cover" data-widget-type="image" style="background-image: url('{{cover}}');"></div>
    <div class="right-part">
        <div class="title" data-widget-var="title" data-widget-type="text">{{title}}</div>
        <div class="desc" data-widget-var="desc" data-widget-type="text">{{desc}}</div>
    </div>
</div>`,
        css: `/* 4x2 小组件样式 */
#{{id}}.widget-skeleton-4x2 {
    width: 100%;
    height: 100%;
    background: #ffffff;
    border-radius: 20px;
    display: flex;
    flex-direction: row;
    overflow: hidden;
    box-shadow: 0 4px 12px rgba(0,0,0,0.08);
}
#{{id}} .left-part {
    width: 40%;
    height: 100%;
    background-size: cover;
    background-position: center;
    background-color: #f0f0f0;
}
#{{id}} .right-part {
    width: 60%;
    padding: 15px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    box-sizing: border-box;
}
#{{id}} .title {
    font-size: calc(16px * var(--app-font-scale, 1));
    font-weight: bold;
    color: #333;
    margin-bottom: 8px;
}
#{{id}} .desc {
    font-size: calc(12px * var(--app-font-scale, 1));
    color: #666;
    line-height: 1.4;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
}`,
        js: ``,
        defaultVars: {
            "cover": "https://i.postimg.cc/GtbTnxhP/o-o-1.jpg",
            "title": "4x2 宽版组件",
            "desc": "这里是描述文本，可以点击修改。支持多行显示，超出部分会自动隐藏。"
        }
    },
    {
        id: "skeleton-4x4",
        name: "纯净骨架 (4x4)",
        size: "4x4",
        html: `<!-- 4x4 小组件基础骨架 (大版) -->
<div id="{{id}}" class="widget-skeleton-4x4">
    <div class="header">
        <div class="avatar" data-widget-var="avatar" data-widget-type="image" style="background-image: url('{{avatar}}');"></div>
        <div class="name" data-widget-var="name" data-widget-type="text">{{name}}</div>
    </div>
    <div class="main-content" data-widget-var="content" data-widget-type="text">{{content}}</div>
</div>`,
        css: `/* 4x4 小组件样式 */
#{{id}}.widget-skeleton-4x4 {
    width: 100%;
    height: 100%;
    background: linear-gradient(135deg, #fdfbfb 0%, #ebedee 100%);
    border-radius: 24px;
    padding: 20px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    box-shadow: 0 6px 16px rgba(0,0,0,0.1);
}
#{{id}} .header {
    display: flex;
    align-items: center;
    margin-bottom: 15px;
}
#{{id}} .avatar {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background-size: cover;
    background-position: center;
    background-color: #ddd;
    margin-right: 12px;
}
#{{id}} .name {
    font-size: calc(16px * var(--app-font-scale, 1));
    font-weight: bold;
    color: #333;
}
#{{id}} .main-content {
    flex: 1;
    background: rgba(255,255,255,0.6);
    border-radius: 12px;
    padding: 15px;
    font-size: calc(14px * var(--app-font-scale, 1));
    color: #555;
    line-height: 1.6;
    overflow-y: auto;
}`,
        js: ``,
        defaultVars: {
            "avatar": "https://i.postimg.cc/GtbTnxhP/o-o-1.jpg",
            "name": "4x4 大组件",
            "content": "这是一个 4x4 的大尺寸组件骨架。您可以在这里放置更多的内容，例如长文本、列表或复杂的图文排版。"
        }
    }
];

let isWidgetMultiSelectMode = false;
let selectedWidgets = new Set();
let currentWidgetSizeFilter = 'all'; // 'all', '1x1', '2x2', '4x2', '4x4'

// 提取的内置组件模板
const extractedBuiltInTemplates = [
    {
        id: "builtin-ins-2x2",
        name: "INS 风格对话 (2x2)",
        size: "2x2",
        html: `<div id="{{id}}" class="app-grid-widget-container">
   <div class="app-grid-widget">
        <div class="ins-widget">
            <div class="ins-widget-row user">
                <img src="{{avatar1}}" alt="Character Avatar" class="ins-widget-avatar" data-widget-var="avatar1" data-widget-type="image">
                <div class="ins-widget-bubble" data-widget-var="bubble1" data-widget-type="text">{{bubble1}}</div>
            </div>
            <div class="ins-widget-divider"><span>୨୧</span></div>
            <div class="ins-widget-row character">
                <div class="ins-widget-bubble" data-widget-var="bubble2" data-widget-type="text">{{bubble2}}</div>
                <img src="{{avatar2}}" alt="User Avatar" class="ins-widget-avatar" data-widget-var="avatar2" data-widget-type="image">
            </div>
        </div>
   </div>
</div>`,
        css: `#{{id}}.app-grid-widget-container { width: 100%; height: 100%; display: flex; justify-content: center; align-items: center; }
#{{id}} .app-grid-widget { width: 90%; height: 90%; background-color: transparent; border-radius: 30px; padding: 0; box-sizing: border-box; border: none; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 0; transition: transform 0.2s ease; }
#{{id}} .ins-widget { width: 100%; height: 100%; display: flex; flex-direction: column; justify-content: space-around; align-items: center; padding: 10px; gap: 5px; box-sizing: border-box; }
#{{id}} .ins-widget-row { display: flex; width: 100%; align-items: center; }
#{{id}} .ins-widget-row.user { justify-content: flex-start; }
#{{id}} .ins-widget-row.character { justify-content: flex-end; }
#{{id}} .ins-widget-avatar { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; flex-shrink: 0; border: 2px solid white; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15); }
#{{id}} .ins-widget-bubble { position: relative; background-color: #fff; border-radius: 15px; padding: 6px 10px; font-size: calc(12px * var(--app-font-scale, 1)); color: #333; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.07); max-width: 70%; }
#{{id}} .ins-widget-row.user .ins-widget-bubble { margin-left: 12px; }
#{{id}} .ins-widget-row.character .ins-widget-bubble { margin-right: 12px; }
#{{id}} .ins-widget-bubble::after { content: ''; position: absolute; width: 0; height: 0; border-style: solid; }
#{{id}} .ins-widget-row.user .ins-widget-bubble::after { top: 50%; left: -5.5px; margin-top: -4px; border-width: 4px 6px 4px 0; border-color: transparent #fff transparent transparent; }
#{{id}} .ins-widget-row.character .ins-widget-bubble::after { top: 50%; right: -5.5px; margin-top: -6px; border-width: 6px 0 6px 8px; border-color: transparent transparent transparent #fff; }
#{{id}} .ins-widget-divider { width: 90%; text-align: center; border-bottom: 1.5px dashed #d3d3d3; line-height: 0.1em; margin: 12px 0; }
#{{id}} .ins-widget-divider span { background: transparent; padding: 0 10px; color: #b0b0b0; font-size: calc(14px * var(--app-font-scale, 1)); font-weight: bold; }`,
        js: ``,
        defaultVars: {
            "avatar1": "https://i.postimg.cc/Y96LPskq/o-o-2.jpg",
            "bubble1": "„- ω -„",
            "avatar2": "https://i.postimg.cc/GtbTnxhP/o-o-1.jpg",
            "bubble2": "ｷ...✩"
        }
    },
    {
        id: "builtin-polaroid-2x2",
        name: "拍立得照片 (2x2)",
        size: "2x2",
        html: `<div id="{{id}}" class="heart-photo-widget" data-widget-var="image" data-widget-type="image">
    <style>
        #{{id}}.heart-photo-widget::after {
            background-image: url('{{image}}');
        }
    </style>
</div>`,
        css: `#{{id}}.heart-photo-widget { width: 80%; height: auto; aspect-ratio: 83 / 95; background-color: #F0F2F0; padding: 12px 12px 35px 12px; box-shadow: 0 5px 12px rgba(0,0,0,0.15); border: 1px solid #DCDCDC; border-bottom-color: #B0B0B0; border-right-color: #B0B0B0; border-radius: 4px; transform: rotate(4deg); position: relative; cursor: pointer; transition: transform 0.2s ease-in-out; margin: 0 auto; }
#{{id}}.heart-photo-widget:hover { transform: rotate(2deg) scale(1.05); }
#{{id}}.heart-photo-widget::after { content: ''; position: absolute; top: 12px; left: 12px; right: 12px; bottom: 35px; background-size: cover; background-position: center; box-shadow: inset 0px 1px 4px rgba(0, 0, 0, 0.25); border-bottom: 1px solid #C5C2BE; }`,
        js: ``,
        defaultVars: {
            "image": "https://i.postimg.cc/XvFDdTKY/Smart-Select-20251013-023208.jpg"
        }
    },
    {
        id: "builtin-top-panel-4x2",
        name: "顶部面板 (4x2)",
        size: "4x2",
        html: `<div id="{{id}}" class="home-widget-container">
    <div class="central-circle" data-widget-var="centralImage" data-widget-type="image" style="background-image: url('{{centralImage}}');"></div>
    <div class="satellite-oval oval-top-left">
        <span class="satellite-emoji" data-widget-var="tlEmoji" data-widget-type="text">{{tlEmoji}}</span>
        <span class="satellite-text" data-widget-var="tlText" data-widget-type="text">{{tlText}}</span>
    </div>
    <div class="satellite-oval oval-top-right">
        <span class="satellite-emoji" data-widget-var="trEmoji" data-widget-type="text">{{trEmoji}}</span>
        <span class="satellite-text" data-widget-var="trText" data-widget-type="text">{{trText}}</span>
    </div>
    <div class="satellite-oval oval-bottom-left">
        <span class="satellite-emoji" data-widget-var="blEmoji" data-widget-type="text">{{blEmoji}}</span>
        <span class="satellite-text" data-widget-var="blText" data-widget-type="text">{{blText}}</span>
    </div>
    <div class="satellite-oval oval-bottom-right">
        <span class="satellite-emoji" data-widget-var="brEmoji" data-widget-type="text">{{brEmoji}}</span>
        <span class="satellite-text" data-widget-var="brText" data-widget-type="text">{{brText}}</span>
    </div>
    <div class="widget-time" id="time-display-{{id}}">12:00</div>
    <div class="widget-signature" data-widget-var="signature" data-widget-type="text">{{signature}}</div>
    <div class="widget-date" id="date-display-{{id}}">1月1日</div>
    <div class="widget-battery">
        <svg width="32" height="23" viewBox="0 0 24 12" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M1 2.5C1 1.94772 1.44772 1.5 2 1.5H20C20.5523 1.5 21 1.94772 21 2.5V9.5C21 10.0523 20.5523 10.5 20 10.5H2C1.44772 10.5 1 10.0523 1 9.5V2.5Z" stroke="#666" stroke-opacity="0.8" stroke-width="1"/>
            <path d="M22.5 4V8" stroke="#666" stroke-opacity="0.8" stroke-width="1.5" stroke-linecap="round"/>
            <rect x="2" y="2.5" width="18" height="7" rx="0.5" fill="#666" fill-opacity="0.8"/>
        </svg>
        <span>100%</span>
    </div>
</div>`,
        css: `#{{id}}.home-widget-container { position: relative; width: 100%; height: 100%; display: flex; justify-content: center; align-items: center; transform: scale(0.85); }
#{{id}} .central-circle { width: 95px; height: 95px; border-radius: 50%; box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1); background-size: cover; background-position: center; transition: transform 0.3s ease; z-index: 2; }
#{{id}} .central-circle:hover { transform: scale(1.05); }
#{{id}} .satellite-oval { position: absolute; width: 120px; height: 45px; background-color: rgba(255, 255, 255, 0.2); backdrop-filter: blur(8px); border-radius: 18px; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.08); display: flex; flex-direction: row; align-items: center; justify-content: flex-start; padding: 0 8px; gap: 10px; font-size: calc(11px * var(--app-font-scale, 1)); color: #333; font-weight: 405; transition: all 0.3s ease; overflow: hidden; z-index: 1; }
#{{id}} .satellite-oval:hover { transform: scale(1.08); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15); }
#{{id}} .satellite-emoji { font-size: calc(16px * var(--app-font-scale, 1)); width: 25px; height: 25px; display: grid; place-items: center; flex-shrink: 0; border-radius: 50%; }
#{{id}} .satellite-text { flex-grow: 1; text-align: left; line-height: 1.4; white-space: normal; border-radius: 5px; padding: 2px 4px; margin: -2px -4px; }
#{{id}} .oval-top-left { top: -10px; left: 10%; }
#{{id}} .oval-top-right { top: -10px; right: 10%; }
#{{id}} .oval-bottom-left { bottom: -10px; left: 10%; }
#{{id}} .oval-bottom-right { bottom: -10px; right: 10%; }
#{{id}} .widget-battery { color: #666; font-family: sans-serif; text-shadow: 0 5px 3px rgba(0,0,0,0.1); font-size: calc(17px * var(--app-font-scale, 1)); position: absolute; display: flex; align-items: center; bottom: 10px; right: 15%; }
#{{id}} .widget-battery svg { margin-right: 5px; }
#{{id}} .widget-time { color: #333; font-family: sans-serif; text-shadow: 0 1px 2px rgba(0,0,0,0.1); position: absolute; left: 50%; transform: translateX(-50%); bottom: 5px; font-size: calc(25px * var(--app-font-scale, 1)); font-weight: 600; }
#{{id}} .widget-date { color: #666; font-family: sans-serif; text-shadow: 0 1px 2px rgba(0,0,0,0.1); position: absolute; width: 130px; text-align: center; bottom: 10px; left: 15%; font-size: calc(15px * var(--app-font-scale, 1)); }
#{{id}} .widget-signature { color: #333; font-family: sans-serif; text-shadow: 0 1px 2px rgba(0,0,0,0.1); position: absolute; left: 50%; transform: translateX(-50%); bottom: -25px; font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 500; width: 90%; max-width: 300px; text-align: center; padding: 5px; border-radius: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }`,
        js: `function updateClock_{{id}}() {
    const now = new Date();
    const timeEl = document.getElementById('time-display-{{id}}');
    const dateEl = document.getElementById('date-display-{{id}}');
    if(timeEl) timeEl.innerText = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    if(dateEl) {
        dateEl.innerText = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日';
    }
}
setInterval(updateClock_{{id}}, 1000);
updateClock_{{id}}();`,
        defaultVars: {
            "centralImage": "https://i.postimg.cc/GtbTnxhP/o-o-1.jpg",
            "tlEmoji": "❤️", "tlText": "Love",
            "trEmoji": "🧡", "trText": "Peace",
            "blEmoji": "💛", "blText": "Joy",
            "brEmoji": "💙", "brText": "Hope",
            "signature": "编辑个性签名..."
        }
    }
];

// 初始化预置模板
async function initBuiltInWidgets() {
    if (!db.widgetTemplates) {
        db.widgetTemplates = [];
    }
    
    let changed = false;
    
    // 注入提取的内置组件到“我的组件”（用户删掉的内置组件不再自动塞回来）
    const deletedBuiltins = Array.isArray(db.deletedBuiltinWidgets) ? db.deletedBuiltinWidgets : [];
    extractedBuiltInTemplates.forEach(tpl => {
        if (deletedBuiltins.includes(tpl.id)) return;
        if (!db.widgetTemplates.find(t => t.id === tpl.id)) {
            db.widgetTemplates.push(JSON.parse(JSON.stringify(tpl)));
            changed = true;
        }
    });

    // 迁移旧的硬编码组件到 addedWidgets
    if (!db.addedWidgets) db.addedWidgets = [];
    if (db.homeLayoutOrder) {
        const oldToNewMap = {
            'widget-top': 'builtin-top-panel-4x2',
            'widget-ins': 'builtin-ins-2x2',
            'widget-heart': 'builtin-polaroid-2x2'
        };
        
        let orderChanged = false;
        for (let i = 0; i < db.homeLayoutOrder.length; i++) {
            const oldId = db.homeLayoutOrder[i];
            if (oldToNewMap[oldId]) {
                const templateId = oldToNewMap[oldId];
                const newInstanceId = `custom-widget-${oldId}-${Date.now()}`;
                
                // 尝试从旧设置中恢复变量
                let vars = {};
                if (oldId === 'widget-top' && db.homeWidgetSettings) {
                    vars = {
                        centralImage: db.homeWidgetSettings.centralCircleImage || "https://i.postimg.cc/GtbTnxhP/o-o-1.jpg",
                        tlEmoji: db.homeWidgetSettings.topLeft?.emoji || "❤️", tlText: db.homeWidgetSettings.topLeft?.text || "Love",
                        trEmoji: db.homeWidgetSettings.topRight?.emoji || "🧡", trText: db.homeWidgetSettings.topRight?.text || "Peace",
                        blEmoji: db.homeWidgetSettings.bottomLeft?.emoji || "💛", blText: db.homeWidgetSettings.bottomLeft?.text || "Joy",
                        brEmoji: db.homeWidgetSettings.bottomRight?.emoji || "💙", brText: db.homeWidgetSettings.bottomRight?.text || "Hope",
                        signature: db.homeSignature || "编辑个性签名..."
                    };
                } else if (oldId === 'widget-ins' && db.insWidgetSettings) {
                    vars = {
                        avatar1: db.insWidgetSettings.avatar1 || "https://i.postimg.cc/Y96LPskq/o-o-2.jpg",
                        bubble1: db.insWidgetSettings.bubble1 || "„- ω -„",
                        avatar2: db.insWidgetSettings.avatar2 || "https://i.postimg.cc/GtbTnxhP/o-o-1.jpg",
                        bubble2: db.insWidgetSettings.bubble2 || "ｷ...✩"
                    };
                } else if (oldId === 'widget-heart' && db.homeWidgetSettings?.polaroidImage) {
                    vars = {
                        image: db.homeWidgetSettings.polaroidImage
                    };
                }

                db.addedWidgets.push({
                    id: newInstanceId,
                    templateId: templateId,
                    vars: vars
                });
                
                db.homeLayoutOrder[i] = newInstanceId;
                // 同步更新分页数据里的旧 id，否则新实例不属于任何一页，刷新后会被当成「未放置」自动塞到首页
                if (Array.isArray(db.homeLayoutPages)) {
                    db.homeLayoutPages.forEach(page => {
                        if (!Array.isArray(page)) return;
                        const idx = page.indexOf(oldId);
                        if (idx >= 0) page[idx] = newInstanceId;
                    });
                }
                if (db.homeLayoutPins && db.homeLayoutPins[oldId]) {
                    db.homeLayoutPins[newInstanceId] = db.homeLayoutPins[oldId];
                    delete db.homeLayoutPins[oldId];
                }
                orderChanged = true;
                changed = true;
            }
        }
    }

    if (changed) {
        if (typeof persistGlobalKeysNow === 'function') {
            try { await persistGlobalKeysNow(['widgetTemplates', 'addedWidgets', 'homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins']); } catch (e) { }
        }
        await saveData();
    }
}

function renderWidgetMarket() {
    initBuiltInWidgets().then(() => {
        const myContainer = document.getElementById('widget-my-content');
        const templatesContainer = document.getElementById('widget-templates-content');
        
        if (myContainer) {
            renderWidgetGallery(myContainer, db.widgetTemplates || [], false);
        }
        if (templatesContainer) {
            renderWidgetGallery(templatesContainer, basicWidgetTemplates, true);
        }
    });
}

function renderWidgetAddModal() {
    const listContainer = document.getElementById('widget-add-list');
    const searchInput = document.getElementById('widget-add-search-input');
    const categoryTabs = document.getElementById('widget-add-category-tabs');
    
    if (!listContainer) return;

    let currentFilter = 'all';
    let currentSearch = '';

    const updateList = () => {
        let filtered = db.widgetTemplates || [];
        
        if (currentFilter !== 'all') {
            filtered = filtered.filter(t => t.size === currentFilter);
        }
        
        if (currentSearch) {
            const searchLower = currentSearch.toLowerCase();
            filtered = filtered.filter(t => 
                t.name.toLowerCase().includes(searchLower) || 
                t.size.toLowerCase().includes(searchLower)
            );
        }
        
        renderWidgetList(listContainer, filtered, true);
    };

    // 绑定搜索
    if (searchInput) {
        searchInput.oninput = (e) => {
            currentSearch = e.target.value;
            updateList();
        };
    }

    // 绑定分类切换
    if (categoryTabs) {
        categoryTabs.onclick = (e) => {
            const tab = e.target.closest('.category-tab');
            if (!tab) return;
            
            categoryTabs.querySelectorAll('.category-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            
            currentFilter = tab.getAttribute('data-size');
            updateList();
        };
    }

    // 初始渲染
    updateList();
}

/**
 * 渲染画廊式列表
 * @param {HTMLElement} container 容器
 * @param {Array} templates 模板数组
 * @param {Boolean} isTemplateLibrary 是否为基础模板库
 */
function renderWidgetGallery(container, templates, isTemplateLibrary = false) {
    container.innerHTML = '';
    
    // 1. 如果是“我的组件”页面，在最顶部渲染固定的“新建”和“导入”操作区
    if (!isTemplateLibrary) {
        const actionSection = document.createElement('div');
        actionSection.className = 'widget-market-actions-section';
        actionSection.style.cssText = 'display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin-bottom: 20px;';
        
        // 1. 新建卡片
        const createCard = document.createElement('div');
        createCard.className = 'widget-market-card widget-create-card';
        createCard.style.cssText = 'cursor: pointer; border: 2px dashed #ddd; border-radius: 12px; padding: 15px; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #fff; min-height: 90px;';
        createCard.innerHTML = `
            <div class="widget-create-icon" style="background: rgba(0, 0, 0, 0.06); color: #000; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            </div>
            <div style="font-size: calc(12px * var(--app-font-scale, 1)); font-weight: bold; color: #666; margin-top: 8px;">新建组件</div>
        `;
        createCard.onclick = () => openWidgetEditor();
        actionSection.appendChild(createCard);

        // 2. 导入卡片
        const importCard = document.createElement('div');
        importCard.className = 'widget-market-card widget-create-card';
        importCard.style.cssText = 'cursor: pointer; border: 2px dashed #ddd; border-radius: 12px; padding: 15px; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #fff; min-height: 90px;';
        importCard.innerHTML = `
            <div class="widget-create-icon" style="background: rgba(0, 0, 0, 0.06); color: #000; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            </div>
            <div style="font-size: calc(12px * var(--app-font-scale, 1)); font-weight: bold; color: #666; margin-top: 8px;">导入组件</div>
        `;
        importCard.onclick = () => document.getElementById('widget-import-input').click();
        actionSection.appendChild(importCard);
        
        container.appendChild(actionSection);
    }

    // 2. 渲染尺寸导航
    const nav = document.createElement('div');
    nav.className = 'widget-size-nav';
    const sizes = [
        { id: 'all', name: '全部' },
        { id: '1x1', name: '1x1' },
        { id: '2x2', name: '2x2' },
        { id: '4x2', name: '4x2' },
        { id: '4x4', name: '4x4' },
        { id: '4x1', name: '4x1' },
        { id: '2x1', name: '2x1' },
        { id: '1x2', name: '1x2' },
        { id: '2x4', name: '2x4' },
        { id: '4x6', name: '4x6' }
    ];
    
    sizes.forEach(size => {
        const item = document.createElement('div');
        item.className = `size-nav-item ${currentWidgetSizeFilter === size.id ? 'active' : ''}`;
        item.innerText = size.name;
        item.onclick = () => {
            currentWidgetSizeFilter = size.id;
            renderWidgetGallery(container, templates, isTemplateLibrary);
        };
        nav.appendChild(item);
    });
    container.appendChild(nav);

    // 3. 过滤数据
    let filteredTemplates = templates;
    if (currentWidgetSizeFilter !== 'all') {
        filteredTemplates = templates.filter(t => t.size === currentWidgetSizeFilter);
    }

    if (filteredTemplates.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'text-align: center; padding: 60px 20px; color: #999;';
        empty.innerHTML = `
            <div style="font-size: calc(40px * var(--app-font-scale, 1)); margin-bottom: 10px;">📦</div>
            <p>该尺寸下暂无组件</p>
        `;
        container.appendChild(empty);
        return;
    }

    // 4. 按尺寸分组渲染 (仅在 "全部" 模式下显示分组标题)
    if (currentWidgetSizeFilter === 'all') {
        const sizeGroups = ['1x1', '2x2', '4x2', '4x4', '4x1', '2x1', '1x2', '2x4', '4x6'];
        sizeGroups.forEach((size, index) => {
            const groupTemplates = filteredTemplates.filter(t => t.size === size);
            if (groupTemplates.length > 0) {
                renderGallerySection(container, `${size} 尺寸`, groupTemplates, isTemplateLibrary, false);
            }
        });
    } else {
        // 特定尺寸模式：直接渲染网格
        const grid = document.createElement('div');
        grid.style.cssText = 'display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 15px;';
        renderWidgetList(grid, filteredTemplates, false, isTemplateLibrary, false);
        container.appendChild(grid);
    }
}

function renderGallerySection(container, title, templates, isTemplateLibrary, prependSpecialCards = false) {
    const section = document.createElement('div');
    section.className = 'widget-gallery-section';
    
    section.innerHTML = `
        <div class="widget-gallery-header">
            <div class="widget-gallery-title">${title}</div>
            <div style="font-size: calc(12px * var(--app-font-scale, 1)); color: #999;">${templates.length} 个</div>
        </div>
    `;
    
    const scrollContainer = document.createElement('div');
    scrollContainer.className = 'widget-gallery-scroll';
    
    renderWidgetList(scrollContainer, templates, false, isTemplateLibrary, prependSpecialCards);
    
    section.appendChild(scrollContainer);
    container.appendChild(section);
}

function renderWidgetList(container, templates, isModal = false, isTemplateLibrary = false, prependSpecialCards = false) {
    // 如果不是画廊滚动容器，则清空（网格模式）
    if (!container.classList.contains('widget-gallery-scroll')) {
        container.innerHTML = '';
    }

    templates.forEach(template => {
        const card = document.createElement('div');
        card.className = 'widget-market-card';
        card.setAttribute('data-size', template.size); // 用于网格布局跨度
        
        if (isWidgetMultiSelectMode && selectedWidgets.has(template.id)) {
            card.classList.add('selected');
        }
        
        // 多选框
        const checkbox = document.createElement('div');
        checkbox.className = 'widget-checkbox';
        card.appendChild(checkbox);

        // 预览区域 (使用新的 True Scale 逻辑)
        const previewCanvas = document.createElement('div');
        previewCanvas.className = 'widget-preview-canvas';
        
        // 根据尺寸设置预览框比例
        let aspectRatio = '1';
        let baseWidth = 160; // 2x2 的基准宽度
        let baseHeight = 160;

        if (template.size === '1x1') {
            baseWidth = 80; baseHeight = 80;
        } else if (template.size === '4x2') {
            aspectRatio = '2 / 1';
            baseWidth = 340; baseHeight = 160;
        } else if (template.size === '4x4') {
            baseWidth = 340; baseHeight = 340;
        } else if (template.size === '4x1') {
            aspectRatio = '4 / 1';
            baseWidth = 340; baseHeight = 85;
        } else if (template.size === '2x1') {
            aspectRatio = '2 / 1';
            baseWidth = 160; baseHeight = 80;
        } else if (template.size === '1x2') {
            aspectRatio = '1 / 2';
            baseWidth = 80; baseHeight = 160;
        } else if (template.size === '2x4') {
            aspectRatio = '1 / 2';
            baseWidth = 160; baseHeight = 320;
        } else if (template.size === '4x6') {
            aspectRatio = '2 / 3';
            baseWidth = 340; baseHeight = 510;
        }
        
        previewCanvas.style.aspectRatio = aspectRatio;

        // 预览底衬：白色/半透明玻璃风的组件垫在近白底上会糊成一片，
        // 优先垫主屏壁纸（预览≈实际桌面效果），无壁纸用有对比度的中性渐变兜底
        if (db.wallpaper) {
            previewCanvas.style.background = 'url("' + db.wallpaper + '") center / cover no-repeat';
        } else {
            previewCanvas.style.background = 'linear-gradient(135deg, #f2f2f2 0%, #e6e6e6 55%, #dcdcdc 100%)';
        }

        // 注入预览 HTML 和 CSS
        // 修复：必须替换 {{id}} 占位符，否则 CSS 作用域会失效导致全局污染
        let previewHtml = template.html.replace(/{{id}}/g, template.id);
        for (const [key, value] of Object.entries(template.defaultVars)) {
            previewHtml = previewHtml.replace(new RegExp(`{{${key}}}`, 'g'), value);
        }

        const styleId = `preview-style-${template.id}`;
        if (!document.getElementById(styleId)) {
            const style = document.createElement('style');
            style.id = styleId;
            // 修复：注入 CSS 时也必须替换 {{id}} 为真实的模板 ID
            style.textContent = template.css.replace(/{{id}}/g, template.id);
            document.head.appendChild(style);
        }

        // 真实比例缩放包装器
        const scaleWrapper = document.createElement('div');
        scaleWrapper.className = 'widget-true-scale-wrapper';
        scaleWrapper.style.width = `${baseWidth}px`;
        scaleWrapper.style.height = `${baseHeight}px`;

        // 计算缩放比例以适应预览框
        // 弹窗网格里 4x2 / 4x4 会跨两列，宽度不能按「半屏」估算；
        // 卡片插入 DOM 后会再按预览框真实宽度重算（见本函数末尾）。
        const isBottomSheet = container.classList.contains('widget-add-grid');
        const padding = 20;
        const vw = window.innerWidth || document.documentElement.clientWidth || 390;
        const availableWidth = isBottomSheet ? Math.max(140, vw * 0.45 - padding) : (140 - padding);
        const scale = Math.min(1, Math.max(0.35, availableWidth / baseWidth));
        scaleWrapper.style.transform = `scale(${scale})`;
        scaleWrapper.style.transformOrigin = 'top left';

        // 预览框显式高度 = 基准高 × 缩放，不依赖 aspect-ratio（防老内核/污染样式压塌）
        previewCanvas.style.height = Math.round(baseHeight * scale) + 'px';
        previewCanvas.style.overflow = 'hidden';
        previewCanvas.style.position = 'relative';
        previewCanvas.style.display = 'block'; // 顶左对齐，配合 transform-origin: top left 精确填满

        // 注入预览：优先 Shadow DOM 完全隔离——
        // 导入模板的脏 CSS（如 div{height:18px}）不会泄漏到页面，
        // 页面上其他全局样式也不会把预览压成一条细线。
        if (previewCanvas.attachShadow) {
            const shadow = previewCanvas.attachShadow({ mode: 'open' });
            const shadowStyle = document.createElement('style');
            shadowStyle.textContent = ':host{display:block;}' +
                template.css.replace(/{{id}}/g, template.id);
            shadow.appendChild(shadowStyle);
            scaleWrapper.style.pointerEvents = 'none';
            scaleWrapper.innerHTML = previewHtml;
            shadow.appendChild(scaleWrapper);
        } else {
            // 老内核后备：沿用全局 <style> 注入（{{id}} 提供作用域）
            const styleId = `preview-style-${template.id}`;
            if (!document.getElementById(styleId)) {
                const style = document.createElement('style');
                style.id = styleId;
                style.textContent = template.css.replace(/{{id}}/g, template.id);
                document.head.appendChild(style);
            }
            scaleWrapper.innerHTML = previewHtml;
            previewCanvas.appendChild(scaleWrapper);
        }

        // 信息区域
        const infoBox = document.createElement('div');
        infoBox.className = 'info-area';
        infoBox.innerHTML = `
            <div class="widget-name">${template.name}</div>
            <div class="widget-meta">${template.size} 布局</div>
        `;

        card.appendChild(previewCanvas);
        card.appendChild(infoBox);
        
        // 操作栏 (悬浮显示)
        const actionsBox = document.createElement('div');
        actionsBox.className = 'widget-card-actions';
        
        if (isModal) {
            const addBtn = document.createElement('button');
            addBtn.className = 'widget-card-btn';
            addBtn.innerText = '添加到主屏幕';
            // 模态框内直接点击即可，不走防误触
            actionsBox.appendChild(addBtn);
        } else if (isTemplateLibrary) {
            const getBtn = document.createElement('button');
            getBtn.className = 'widget-card-btn';
            getBtn.innerText = '下载模板 (.json)';
            getBtn.onclick = (e) => {
                e.stopPropagation();
                // 防误触逻辑
                if (!card.classList.contains('active')) {
                    activateCard(card);
                    return;
                }
                exportWidgets([template]);
            };
            actionsBox.appendChild(getBtn);
            
            const copyBtn = document.createElement('button');
            copyBtn.className = 'widget-card-btn';
            copyBtn.style.marginTop = '5px';
            copyBtn.innerText = '加入我的组件';
            copyBtn.onclick = async (e) => {
                e.stopPropagation();
                // 防误触逻辑
                if (!card.classList.contains('active')) {
                    activateCard(card);
                    return;
                }
                const newTemplate = JSON.parse(JSON.stringify(template));
                newTemplate.id = `custom-${Date.now()}`;
                newTemplate.name = newTemplate.name + ' (副本)';
                if (!db.widgetTemplates) db.widgetTemplates = [];
                db.widgetTemplates.push(newTemplate);
                await saveData();
                showToast('已添加到我的组件');
                document.getElementById('widget-tab-my').click();
            };
            actionsBox.appendChild(copyBtn);
        } else {
            const editBtn = document.createElement('button');
            editBtn.className = 'widget-card-btn';
            editBtn.innerText = '编辑组件';
            editBtn.onclick = (e) => {
                e.stopPropagation();
                // 防误触逻辑
                if (!card.classList.contains('active')) {
                    activateCard(card);
                    return;
                }
                openWidgetEditor(template);
            };
            
            const exportBtn = document.createElement('button');
            exportBtn.className = 'widget-card-btn';
            exportBtn.innerText = '导出 JSON';
            exportBtn.onclick = (e) => {
                e.stopPropagation();
                // 防误触逻辑
                if (!card.classList.contains('active')) {
                    activateCard(card);
                    return;
                }
                exportWidgets([template]);
            };
            
            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'widget-card-btn danger';
            deleteBtn.innerText = '删除模板';
            deleteBtn.onclick = async (e) => {
                e.stopPropagation();
                // 防误触逻辑
                if (!card.classList.contains('active')) {
                    activateCard(card);
                    return;
                }
                const delMsg = `要删除模板 "${template.name}" 吗？\n已添加到主屏幕的该组件也会失效。`;
                const ok = (typeof wbAskConfirm === 'function')
                    ? await wbAskConfirm('删除模板', delMsg, '确定')
                    : confirm(delMsg);
                if (ok) {
                    await deleteWidgets([template.id]);
                }
            };
            
            actionsBox.appendChild(editBtn);
            actionsBox.appendChild(exportBtn);
            actionsBox.appendChild(deleteBtn);
        }
        
        card.appendChild(actionsBox);
        
        // 辅助函数：激活卡片
        const activateCard = (targetCard) => {
            const wasActive = targetCard.classList.contains('active');
            document.querySelectorAll('.widget-market-card.active').forEach(c => c.classList.remove('active'));
            if (!wasActive) {
                targetCard.classList.add('active');
                const deactive = (event) => {
                    if (!targetCard.contains(event.target)) {
                        targetCard.classList.remove('active');
                        document.removeEventListener('click', deactive);
                    }
                };
                setTimeout(() => document.addEventListener('click', deactive), 10);
            }
        };

        // 点击卡片执行操作
        card.onclick = async (e) => {
            // 如果点击的是按钮，由按钮自身的逻辑处理（包含防误触）
            if (e.target.closest('.widget-card-btn')) return;

            if (isWidgetMultiSelectMode && !isModal && !isTemplateLibrary) {
                if (selectedWidgets.has(template.id)) {
                    selectedWidgets.delete(template.id);
                    card.classList.remove('selected');
                } else {
                    selectedWidgets.add(template.id);
                    card.classList.add('selected');
                }
                updateWidgetMultiSelectBar();
                return;
            }

            // 激活悬浮层逻辑
            if (!isModal) {
                activateCard(card);
                return;
            }

            if (isModal) {
                const instanceId = `custom-widget-${Date.now()}`;
                const newInstance = {
                    id: instanceId,
                    templateId: template.id,
                    vars: { ...template.defaultVars }
                };
                
                if (!db.addedWidgets) db.addedWidgets = [];
                db.addedWidgets.push(newInstance);
                
                if (!db.homeLayoutPages) db.homeLayoutPages = [[]];
                db.homeLayoutPages[0].push(instanceId);
                
                if (!db.homeLayoutOrder) db.homeLayoutOrder = [];
                db.homeLayoutOrder.push(instanceId);
                
                await saveData();
                showToast('已添加到主屏幕');
                
                document.getElementById('widget-add-modal').classList.remove('visible');
                setupHomeScreen();
                enterHomeEditMode();
            }
        };

        container.appendChild(card);

        // 弹窗网格：卡片入 DOM 后按预览框真实宽度重算缩放，
        // 避免跨两列的 4x2/4x4 仍被按半屏宽缩成一小块。
        if (isBottomSheet) {
            const refit = () => {
                const canvasRect = previewCanvas.getBoundingClientRect();
                let s = scale;
                if (canvasRect.width >= 60) {
                    s = Math.min(1, Math.max(0.35, canvasRect.width / baseWidth));
                    scaleWrapper.style.transform = `scale(${s})`;
                }
                const inner = scaleWrapper.firstElementChild;
                if (!inner) return;
                scaleWrapper.style.alignItems = 'flex-start';
                scaleWrapper.style.marginTop = '0px';
                let top = 0, bottom = 0, has = false;
                const merge = (r) => {
                    if (!r.width && !r.height) return;
                    if (!has) { has = true; top = r.top; bottom = r.bottom; return; }
                    if (r.top < top) top = r.top;
                    if (r.bottom > bottom) bottom = r.bottom;
                };
                merge(inner.getBoundingClientRect());
                const kids = inner.querySelectorAll('*');
                for (let i = 0, n = Math.min(kids.length, 60); i < n; i++) merge(kids[i].getBoundingClientRect());
                if (!has) return;
                const overflowTop = Math.max(0, Math.round(canvasRect.top - top));
                if (overflowTop) scaleWrapper.style.marginTop = overflowTop + 'px';
                const coverH = Math.round(bottom - canvasRect.top) + overflowTop;
                previewCanvas.style.height = Math.max(Math.round(baseHeight * s), coverH) + 'px';
            };
            const target = scaleWrapper.firstElementChild || scaleWrapper;
            refit();
            requestAnimationFrame(refit);
            if (typeof ResizeObserver !== 'undefined') {
                const ro = new ResizeObserver(() => setTimeout(refit, 0));
                ro.observe(target);
                setTimeout(() => ro.disconnect(), 5000);
            } else {
                setTimeout(refit, 300);
            }
        }
    });
}

// 导出小组件
function safeFileName(name) {
    return String(name || 'widget').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || 'widget';
}

function exportWidgets(templates) {
    const list = (templates || []).filter(Boolean);
    if (!list.length) return showToast('没有可导出的组件');
    const dataStr = JSON.stringify(list.length === 1 ? list[0] : list, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = list.length === 1 ? `widget_${safeFileName(list[0].name)}.json` : `widgets_export_${Date.now()}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    // 立即回收 blob 会让部分内核把下载判成失败，等浏览器真正把任务接走
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
    showToast('已导出 ' + a.download);
}

// 删除小组件
async function deleteWidgets(ids) {
    ids = Array.isArray(ids) ? ids : [];
    if (!ids.length) return;
    // 备份旧值：写盘失败时还原，避免界面显示删了、刷新又回来
    const prevTemplates = db.widgetTemplates;
    const prevAdded = db.addedWidgets;
    const prevPages = db.homeLayoutPages;
    const prevOrder = db.homeLayoutOrder;
    const prevPins = db.homeLayoutPins ? JSON.parse(JSON.stringify(db.homeLayoutPins)) : db.homeLayoutPins;
    const prevDeletedBuiltin = Array.isArray(db.deletedBuiltinWidgets) ? db.deletedBuiltinWidgets.slice() : db.deletedBuiltinWidgets;
    // 内置组件删掉后要记住，否则 initBuiltInWidgets 下次渲染又把它加回来（看起来像「删了没反应」）
    if (!Array.isArray(db.deletedBuiltinWidgets)) db.deletedBuiltinWidgets = [];
    (db.widgetTemplates || []).forEach(t => {
        if (ids.includes(t.id) && extractedBuiltInTemplates.some(b => b.id === t.id) && !db.deletedBuiltinWidgets.includes(t.id)) {
            db.deletedBuiltinWidgets.push(t.id);
        }
    });
    db.widgetTemplates = (db.widgetTemplates || []).filter(t => !ids.includes(t.id));
    // 清理已添加的实例（记下实例 id，分页/顺序里也要一起清干净）
    const removedInstanceIds = [];
    if (Array.isArray(db.addedWidgets)) {
        removedInstanceIds.push(...db.addedWidgets.filter(w => ids.includes(w.templateId)).map(w => w.id));
        db.addedWidgets = db.addedWidgets.filter(w => !ids.includes(w.templateId));
    }
    // 清理分页布局里的实例 id
    if (Array.isArray(db.homeLayoutPages) && removedInstanceIds.length) {
        db.homeLayoutPages = db.homeLayoutPages
            .map(page => page.filter(id => !removedInstanceIds.includes(id)))
            .filter(page => page.length > 0);
        if (db.homeLayoutPages.length === 0) db.homeLayoutPages = [[]];
    }
    // 清理布局顺序
    if (Array.isArray(db.homeLayoutOrder)) {
        const validInstanceIds = new Set((db.addedWidgets || []).map(w => w.id));
        db.homeLayoutOrder = db.homeLayoutOrder.filter(id => {
            if (removedInstanceIds.includes(id)) return false;
            if (id.startsWith('custom-widget-')) return validInstanceIds.has(id);
            return true;
        });
    }
    // 清理已删实例的钉格位置
    if (db.homeLayoutPins && typeof db.homeLayoutPins === 'object') {
        removedInstanceIds.forEach(id => { if (db.homeLayoutPins[id]) delete db.homeLayoutPins[id]; });
    }
    // 关键数据立即落盘（不走防抖）：删完马上杀 App 也不丢，防止重启后组件复活
    let persistOk = true;
    if (typeof persistGlobalKeysNow === 'function') {
        try { persistOk = (await persistGlobalKeysNow(['widgetTemplates', 'addedWidgets', 'homeLayoutPages', 'homeLayoutOrder', 'homeLayoutPins', 'deletedBuiltinWidgets'])) !== false; } catch (err) { persistOk = false; }
    }
    if (!persistOk) {
        db.widgetTemplates = prevTemplates;
        db.addedWidgets = prevAdded;
        db.homeLayoutPages = prevPages;
        db.homeLayoutOrder = prevOrder;
        db.homeLayoutPins = prevPins;
        db.deletedBuiltinWidgets = prevDeletedBuiltin;
        if (typeof showToast === 'function') showToast('删除失败，请重试');
        return;
    }
    await saveData();
    renderWidgetMarket();
    setupHomeScreen();
}

// 更新多选栏状态
function updateWidgetMultiSelectBar() {
    const countSpan = document.getElementById('widget-select-count');
    if (countSpan) {
        countSpan.innerText = `已选 ${selectedWidgets.size} 项`;
    }
}

// 打开编辑器
function openWidgetEditor(template = null) {
    const modal = document.getElementById('widget-editor-modal');
    const idInput = document.getElementById('widget-edit-id');
    const nameInput = document.getElementById('widget-edit-name');
    const sizeSelect = document.getElementById('widget-edit-size');
    const htmlInput = document.getElementById('widget-edit-html');
    const cssInput = document.getElementById('widget-edit-css');
    const jsInput = document.getElementById('widget-edit-js');
    const varsInput = document.getElementById('widget-edit-vars');
    const title = document.getElementById('widget-editor-title');

    if (template) {
        title.innerText = '编辑小组件';
        idInput.value = template.id;
        nameInput.value = template.name;
        sizeSelect.value = template.size;
        htmlInput.value = template.html;
        cssInput.value = template.css;
        jsInput.value = template.js || '';
        varsInput.value = JSON.stringify(template.defaultVars, null, 2);
    } else {
        title.innerText = '新建小组件';
        idInput.value = '';
        nameInput.value = '';
        sizeSelect.value = '2x2';
        htmlInput.value = `<div id="{{id}}" class="my-widget">\n  <div data-widget-var="text" data-widget-type="text">{{text}}</div>\n</div>`;
        cssInput.value = `#{{id}}.my-widget {\n  width: 100%;\n  height: 100%;\n  background: #fff;\n  border-radius: 16px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}`;
        jsInput.value = ``;
        varsInput.value = `{\n  "text": "Hello World"\n}`;
    }

    modal.classList.add('visible');
}

// 绑定事件
document.addEventListener('DOMContentLoaded', () => {
    // Tabs
    const tabMy = document.getElementById('widget-tab-my');
    const tabTemplates = document.getElementById('widget-tab-templates');
    const contentMy = document.getElementById('widget-my-content');
    const contentTemplates = document.getElementById('widget-templates-content');
    const multiSelectBtn = document.getElementById('widget-multi-select-btn');

    if (tabMy && tabTemplates) {
        tabMy.addEventListener('click', () => {
            tabMy.classList.add('active');
            tabMy.style.borderBottomColor = '#000';
            tabMy.style.color = '#000';
            tabTemplates.classList.remove('active');
            tabTemplates.style.borderBottomColor = 'transparent';
            tabTemplates.style.color = '#999';
            
            contentMy.style.display = 'block';
            contentTemplates.style.display = 'none';
            multiSelectBtn.style.display = 'block';
            
            currentWidgetSizeFilter = 'all'; // 切换 Tab 时重置过滤器
            renderWidgetMarket();
        });

        tabTemplates.addEventListener('click', () => {
            tabTemplates.classList.add('active');
            tabTemplates.style.borderBottomColor = '#000';
            tabTemplates.style.color = '#000';
            tabMy.classList.remove('active');
            tabMy.style.borderBottomColor = 'transparent';
            tabMy.style.color = '#999';
            
            contentTemplates.style.display = 'block';
            contentMy.style.display = 'none';
            
            // 退出多选模式
            if (isWidgetMultiSelectMode) {
                document.getElementById('widget-cancel-multi-select-btn').click();
            }
            multiSelectBtn.style.display = 'none';
            
            currentWidgetSizeFilter = 'all'; // 切换 Tab 时重置过滤器
            renderWidgetMarket();
        });
    }

    // Multi-select
    const cancelMultiSelectBtn = document.getElementById('widget-cancel-multi-select-btn');
    const multiSelectBar = document.getElementById('widget-multi-select-bar');
    const batchExportBtn = document.getElementById('widget-batch-export-btn');
    const batchDeleteBtn = document.getElementById('widget-batch-delete-btn');

    if (multiSelectBtn) {
        multiSelectBtn.addEventListener('click', () => {
            isWidgetMultiSelectMode = true;
            selectedWidgets.clear();
            multiSelectBtn.style.display = 'none';
            cancelMultiSelectBtn.style.display = 'block';
            multiSelectBar.style.display = 'flex';
            
            document.querySelectorAll('#widget-market-screen .widget-market-card').forEach(card => {
                card.classList.add('multi-select-mode');
            });
            updateWidgetMultiSelectBar();
        });
    }

    if (cancelMultiSelectBtn) {
        cancelMultiSelectBtn.addEventListener('click', () => {
            isWidgetMultiSelectMode = false;
            selectedWidgets.clear();
            cancelMultiSelectBtn.style.display = 'none';
            multiSelectBtn.style.display = 'block';
            multiSelectBar.style.display = 'none';
            
            document.querySelectorAll('#widget-market-screen .widget-market-card').forEach(card => {
                card.classList.remove('multi-select-mode', 'selected');
            });
        });
    }

    if (batchExportBtn) {
        batchExportBtn.addEventListener('click', () => {
            if (selectedWidgets.size === 0) return showToast('请先选择小组件');
            const templatesToExport = db.widgetTemplates.filter(t => selectedWidgets.has(t.id));
            exportWidgets(templatesToExport);
            cancelMultiSelectBtn.click();
        });
    }

    if (batchDeleteBtn) {
        batchDeleteBtn.addEventListener('click', async () => {
            if (selectedWidgets.size === 0) return showToast('请先选择小组件');
            const ok = (typeof wbAskConfirm === 'function')
                ? await wbAskConfirm('删除小组件', `确定要删除选中的 ${selectedWidgets.size} 个小组件吗？`, '确定')
                : confirm(`确定要删除选中的 ${selectedWidgets.size} 个小组件吗？`);
            if (ok) {
                await deleteWidgets(Array.from(selectedWidgets));
                cancelMultiSelectBtn.click();
            }
        });
    }

    // Editor
    const editorModal = document.getElementById('widget-editor-modal');
    const editorForm = document.getElementById('widget-editor-form');
    const editorCancelBtn = document.getElementById('widget-editor-cancel-btn');

    if (editorCancelBtn) {
        editorCancelBtn.addEventListener('click', (e) => {
            e.preventDefault();
            editorModal.classList.remove('visible');
        });
    }

    if (editorForm) {
        editorForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const id = document.getElementById('widget-edit-id').value || `custom-${Date.now()}`;
            const name = document.getElementById('widget-edit-name').value;
            const size = document.getElementById('widget-edit-size').value;
            const html = document.getElementById('widget-edit-html').value;
            const css = document.getElementById('widget-edit-css').value;
            const js = document.getElementById('widget-edit-js').value;
            let vars = {};
            
            try {
                const varsStr = document.getElementById('widget-edit-vars').value;
                if (varsStr.trim()) {
                    vars = JSON.parse(varsStr);
                }
            } catch (err) {
                showToast('默认变量 JSON 格式错误');
                return;
            }

            const template = { id, name, size, html, css, js, defaultVars: vars };

            if (!db.widgetTemplates) db.widgetTemplates = [];
            
            const existingIndex = db.widgetTemplates.findIndex(t => t.id === id);
            if (existingIndex >= 0) {
                db.widgetTemplates[existingIndex] = template;
            } else {
                db.widgetTemplates.push(template);
            }

            await saveData();
            showToast('保存成功');
            editorModal.classList.remove('visible');
            renderWidgetMarket();
            setupHomeScreen(); // 刷新主屏幕上可能存在的实例
        });
    }
});

// 绑定导入按钮
document.addEventListener('DOMContentLoaded', () => {
    const importInput = document.getElementById('widget-import-input');

    if (importInput) {
        importInput.addEventListener('change', async (e) => {
            const files = Array.from(e.target.files || []);
            if (!files.length) return;

            const readText = (file) => new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (ev) => resolve(ev.target.result);
                reader.onerror = () => reject(new Error('文件读取失败'));
                reader.readAsText(file);
            });

            let imported = 0;
            let overwritten = 0;
            let skipped = 0;
            const failedNames = [];
            let changed = false;

            if (!db.widgetTemplates) db.widgetTemplates = [];

            for (const file of files) {
                try {
                    const text = await readText(file);
                    const template = JSON.parse(text);

                    // 简单验证
                    if (!template || !template.id || !template.name || !template.html || !template.css) {
                        throw new Error('无效的小组件格式');
                    }

                    // 兼容旧版本没有 js 字段的情况
                    if (template.js === undefined) {
                        template.js = '';
                    }

                    // 检查是否已存在
                    const existingIndex = db.widgetTemplates.findIndex(t => t.id === template.id);
                    if (existingIndex >= 0) {
                        if (confirm('已存在同名模板「' + template.name + '」，是否覆盖？')) {
                            db.widgetTemplates[existingIndex] = template;
                            overwritten++;
                            changed = true;
                        } else {
                            skipped++;
                        }
                    } else {
                        db.widgetTemplates.push(template);
                        imported++;
                        changed = true;
                    }
                } catch (error) {
                    console.error('[小组件导入]', file.name, error);
                    failedNames.push(file.name);
                }
            }

            if (changed) {
                await saveData();
                renderWidgetMarket();
                // 注入全局 CSS：走统一入口，必须把 {{id}} 换成真实模板 ID，
                // 否则 `#{{id}} .x` 是非法选择器，整段组件样式失效（裸样式下 checkbox 会露出来）
                injectWidgetTemplateStyles();
            }

            if (files.length === 1) {
                if (imported === 1 || overwritten === 1) showToast('导入成功');
                else if (skipped === 1) { /* 用户取消覆盖 */ }
                else showToast('导入失败：' + (failedNames[0] || '格式错误'));
            } else {
                const parts = [];
                const okCount = imported + overwritten;
                if (okCount) parts.push('成功 ' + okCount + ' 个' + (overwritten ? '（覆盖 ' + overwritten + ' 个）' : ''));
                if (skipped) parts.push('跳过 ' + skipped + ' 个');
                if (failedNames.length) parts.push('失败 ' + failedNames.length + ' 个');
                showToast(parts.length ? ('导入完成：' + parts.join('，')) : '没有可导入的文件');
            }

            importInput.value = ''; // 清空 input，便于再次选择同一批文件
        });
    }
});

// 处理主屏幕上自定义小组件的点击事件 (变量修改)
document.addEventListener('DOMContentLoaded', () => {
    const homeScreen = document.getElementById('home-screen');
    const modal = document.getElementById('widget-var-edit-modal');
    const form = document.getElementById('widget-var-edit-form');
    const input = document.getElementById('widget-var-input');
    const fileUploadContainer = document.getElementById('widget-var-file-upload-container');
    const fileUpload = document.getElementById('widget-var-file-upload');
    const preview = document.getElementById('widget-var-image-preview');
    const cancelBtn = document.getElementById('widget-var-cancel-btn');
    
    const instanceIdInput = document.getElementById('widget-var-instance-id');
    const keyInput = document.getElementById('widget-var-key');
    const typeInput = document.getElementById('widget-var-type');

    if (!homeScreen || !modal || !form) return;

    homeScreen.addEventListener('click', (e) => {
        if (isHomeEditMode) return; // 编辑模式下不触发变量修改

        const target = e.target.closest('[data-widget-var]');
        if (!target) return;

        const instanceContainer = target.closest('[data-id^="custom-widget-"]');
        if (!instanceContainer) return;

        const instanceId = instanceContainer.getAttribute('data-id');
        const varKey = target.getAttribute('data-widget-var');
        const varType = target.getAttribute('data-widget-type') || 'text';

        const instance = db.addedWidgets.find(w => w.id === instanceId);
        if (!instance) return;

        const currentValue = instance.vars[varKey] || '';

        // 填充表单
        instanceIdInput.value = instanceId;
        keyInput.value = varKey;
        typeInput.value = varType;
        input.value = currentValue;

        if (varType === 'image') {
            fileUploadContainer.style.display = 'block';
            preview.style.display = 'flex';
            if (currentValue) {
                preview.style.backgroundImage = `url("${currentValue}")`;
                preview.innerHTML = '';
            } else {
                preview.style.backgroundImage = 'none';
                preview.innerHTML = '<span>预览</span>';
            }
        } else {
            fileUploadContainer.style.display = 'none';
            preview.style.display = 'none';
        }

        modal.classList.add('visible');
    });

    // 图片预览逻辑
    input.addEventListener('input', () => {
        if (typeInput.value === 'image') {
            const url = input.value.trim();
            if (url) {
                preview.style.backgroundImage = `url("${url}")`;
                preview.innerHTML = '';
                fileUpload.value = null;
            } else {
                preview.style.backgroundImage = 'none';
                preview.innerHTML = '<span>预览</span>';
            }
        }
    });

    fileUpload.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
            try {
                const compressedUrl = await compressImage(file, { quality: 0.8, maxWidth: 800, maxHeight: 800 });
                preview.style.backgroundImage = `url("${compressedUrl}")`;
                preview.innerHTML = '';
                input.value = ''; // 清空 URL 输入框
                // 临时存储 base64
                fileUpload.dataset.base64 = compressedUrl;
            } catch (error) {
                showToast('图片处理失败');
            }
        }
    });

    cancelBtn.addEventListener('click', () => {
        modal.classList.remove('visible');
        fileUpload.dataset.base64 = '';
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const instanceId = instanceIdInput.value;
        const varKey = keyInput.value;
        const varType = typeInput.value;
        
        let newValue = input.value.trim();
        
        if (varType === 'image' && fileUpload.dataset.base64) {
            newValue = fileUpload.dataset.base64;
        }

        const instance = db.addedWidgets.find(w => w.id === instanceId);
        if (instance) {
            instance.vars[varKey] = newValue;
            await saveData();
            showToast('修改已保存');
            setupHomeScreen(); // 重新渲染主屏幕
        }
        
        modal.classList.remove('visible');
        fileUpload.dataset.base64 = '';
    });
});

// 注入所有模板 CSS（幂等，可在主屏渲染前反复调用）：
// 小组件样式若缺失，HTML 会以裸文本形式显示在主屏上（用户看到的"乱码"）
function injectWidgetTemplateStyles() {
    if (typeof db !== 'object' || !db.widgetTemplates) return;
    db.widgetTemplates.forEach(template => {
        const styleId = `custom-widget-style-${template.id}`;
        // 去掉 UTF-8 BOM：BOM 会导致 CSS 解析失效（历史教训）
        const cssText = String(template.css || '').replace(/^\uFEFF/, '').replace(/{{id}}/g, template.id);
        let style = document.getElementById(styleId);
        if (!style) {
            style = document.createElement('style');
            style.id = styleId;
            style.textContent = cssText;
            document.head.appendChild(style);
        } else if (style.textContent !== cssText) {
            // 内容为空（上次注入时 db 未就绪）或含未替换的 {{id}}（历史脏节点）→ 以正确文本覆盖
            style.textContent = cssText;
        }
    });
}
window.injectWidgetTemplateStyles = injectWidgetTemplateStyles;

// 初始化时注入所有模板的 CSS：不再依赖固定 500ms 延迟，改为轮询等待 db 就绪
document.addEventListener('DOMContentLoaded', () => {
    let attempts = 0;
    const tryInject = () => {
        if (typeof db === 'object' && db.widgetTemplates) {
            injectWidgetTemplateStyles();
        } else if (attempts++ < 40) {
            setTimeout(tryInject, 250); // 最多等 10 秒，db 就绪即注入
        }
    };
    setTimeout(tryInject, 100);
});
