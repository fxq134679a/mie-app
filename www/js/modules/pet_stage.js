/* 摸 · 全屏页 v3（js/modules/pet_stage.js）
   顶部中间是「预设」条：显示当前预设名，点箭头展开下拉，可切换 / 新建 / 改名 / 删预设；
   改过摆位旁边会亮起「保存」，点了才落盘。
   右上：移动（拖动 + 小条调大小）、照片库（上传 / 贴到当前预设 / 改照片名 / 删照片）。
   预设 = 一组照片摆位；一张照片就是一个「单张」预设，多张就是一个「合照」预设。
   window.PetStage = { open, close, upload, openLib, openMenu, save, getState } */
(function () {
    'use strict';

    const SCREEN_ID = 'pet-screen';
    const DEMO_SRC = 'assets/pet/demo-cutout.png';
    const MIN_SCALE = 0.3;
    const MAX_SCALE = 3;

    let screen, stage, layer, grid, editBar, editRange, fileInput, confirmOv, libOv;
    let chip, chipName, saveBtn, menu;
    let editToggleBtn, libDelBtn, confirmText;
    let manageOv, manageList, nameOv, nameInput;
    let colorOv, colorWheel, colorDot, colorLight;
    let setMenu, setBtn;
    let dotLayer, dotBar, dotList, dotBtn, dotOv, prevCore, prevHalo, dotSizeEl, dotRangeEl, dotSwatches, dotNameEl;
    let timerBtn, timerTimeEl;
    let sendBtn;
    let gestOv, gestList, gestPad, gestCanvas, gestNameRow, gestNameInput, gestSaveBtn;
    let toolOv, toolListEl, toolCreateRow, toolNameEl, toolPreview, toolFile;
    let railEl, railList, toolLayer;
    let dotEditId = null;
    let dotEditPop = null;
    let pdbPress = null;
    let lastPdbLongPressAt = 0;
    let dotOkBtn = null;
    let toolPtr = null;
    let toolPos = { x: 0, y: 0 };
    let pendingToolImg = '';
    let pendingToolTid = null;
    let confirmKind = 'photo';
    let built = false;
    let chat = null;
    let drag = null;
    let dotDrag = null;
    let dotPress = null;
    let confirmPid = null;
    let lastRenameAt = 0;

    const S = { photos: [], presets: [], presetId: null, move: false, selected: null, dirty: false, edit: false, picked: [], bg: '', dots: [], dotId: null, toolId: null };

    const ICONS = {
        back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
        chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>',
        move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg>',
        lib: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="6.4" y="3.6" width="14" height="14" rx="3.2"/><path d="M17 17.6v1.2a2.6 2.6 0 0 1-2.6 2.6H6.2a2.6 2.6 0 0 1-2.6-2.6V8.4A2.6 2.6 0 0 1 6.2 5.8h1.2" stroke-linecap="round"/><circle cx="11" cy="8.6" r="1.4"/><path d="M8 15l3.4-3.4a1.3 1.3 0 0 1 1.9 0L19 18" stroke-linecap="round"/></svg>',
        upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/></svg>',
        plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
        timer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13.4" r="7.4"/><path d="M12 10v3.6l2.4 1.5"/><path d="M9.4 3.2h5.2"/><path d="M12 3.2v2"/></svg>',
        preset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h9M18 7h2M4 12h3M12 12h8M4 17h11M20 17h0"/><circle cx="15.5" cy="7" r="2.2"/><circle cx="9.5" cy="12" r="2.2"/><circle cx="17.5" cy="17" r="2.2"/></svg>',
        gesture: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8.4 12.6V5.6a1.6 1.6 0 0 1 3.2 0v5.2"/><path d="M11.6 10.6V4.4a1.6 1.6 0 0 1 3.2 0v6.4"/><path d="M14.8 11.2V6.8a1.6 1.6 0 0 1 3.2 0v6.8c0 4.2-2.6 7.4-6.6 7.4-3.2 0-4.6-1.6-6.2-4.6l-1.9-3.6a1.5 1.5 0 0 1 2.5-1.6l1.6 2"/></svg>',
        palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.6c3.2 3.9 5.8 6.9 5.8 9.5a5.8 5.8 0 0 1-11.6 0c0-2.6 2.6-5.6 5.8-9.5Z"/><path d="M9.6 14.4a2.4 2.4 0 0 0 2.4 2.4"/></svg>',
        tool: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6.5a4.2 4.2 0 0 0-5.7 5.2L3.2 17.3a2.05 2.05 0 1 0 2.9 2.9l5.6-5.6a4.2 4.2 0 0 0 5.2-5.7l-2.7 2.7-2.4-.5-.5-2.4 2.7-2.7Z"/></svg>',
        gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
    };

    const HTML = `
        <div class="pet-stage" id="pet-stage" data-count="0" data-multi="0">
            <div class="pet-layer" id="pet-layer"></div>
            <div class="pet-dot-layer" id="pet-dot-layer"></div>
            <div class="pet-tool-layer" id="pet-tool-layer"></div>
        </div>

        <div class="pet-tool-rail" id="pet-tool-rail">
            <button type="button" class="ptr-toggle" id="ptr-toggle" aria-label="工具">${ICONS.tool}</button>
            <div class="ptr-list" id="ptr-list"></div>
        </div>

        <button type="button" class="pet-top-btn pet-back-btn" id="pet-back-btn" aria-label="返回">${ICONS.back}</button>

        <div class="pet-top-center">
            <button type="button" class="pet-preset-chip" id="pet-preset-chip">
                <span class="pchip-name" id="pet-preset-name">预设</span>
                <span class="pchip-arrow">${ICONS.chevron}</span>
            </button>
            <button type="button" class="pet-save-btn" id="pet-preset-save">保存</button>
        </div>

        <div class="pet-top-right">
            <button type="button" class="pet-send-btn" id="pet-send-btn">发送</button>
            <button type="button" class="pet-top-btn" id="pet-timer-btn" aria-label="开始"><span class="ptb-time" id="pet-timer-time">开始</span></button>
            <button type="button" class="pet-top-btn" id="pet-dot-btn" aria-label="圆点">${ICONS.plus}</button>
            <button type="button" class="pet-top-btn" id="pet-move-btn" aria-label="移动">${ICONS.move}</button>
            <button type="button" class="pet-top-btn" id="pet-settings-btn" aria-label="设置">${ICONS.gear}</button>
        </div>

        <div class="pet-set-menu" id="pet-set-menu">
            <div class="psm__glass">
                <button type="button" class="psm__item" data-act="lib" style="--i:0"><span class="psm__ico">${ICONS.lib}</span><span class="psm__label">照片库</span></button>
                <button type="button" class="psm__item" data-act="bg" style="--i:1"><span class="psm__ico">${ICONS.palette}</span><span class="psm__label">背景</span></button>
                <button type="button" class="psm__item" data-act="preset" style="--i:2"><span class="psm__ico">${ICONS.preset}</span><span class="psm__label">预设管理</span></button>
                <button type="button" class="psm__item" data-act="gesture" style="--i:3"><span class="psm__ico">${ICONS.gesture}</span><span class="psm__label">手势管理</span></button>
                <button type="button" class="psm__item" data-act="tool" style="--i:4"><span class="psm__ico">${ICONS.tool}</span><span class="psm__label">工具管理</span></button>
            </div>
        </div>

        <div class="pet-preset-menu" id="pet-preset-menu"></div>

        <div id="pet-manage-overlay">
            <div class="pet-mcard" role="dialog" aria-label="预设">
                <header class="pm-head"><h3>预设</h3></header>
                <div class="pm-list" id="pet-manage-list"></div>
                <div class="pm-foot">
                    <button type="button" class="pet-btn pm-new" id="pm-new-btn">新建预设</button>
                    <button type="button" class="pet-btn pet-done" id="pm-done-btn">完成</button>
                </div>
            </div>
        </div>

        <div id="pet-name-overlay">
            <div class="pet-card pn-card" role="dialog">
                <p class="pc-text">预设名字</p>
                <input type="text" class="pn-input" id="pet-name-input" maxlength="16" autocomplete="off">
                <div class="pc-row">
                    <button type="button" class="pc-btn" id="pn-cancel">取消</button>
                    <button type="button" class="pc-btn pn-ok" id="pn-ok">创建</button>
                </div>
            </div>
        </div>

        <div id="pet-library-overlay">
            <div class="plib-card" role="dialog" aria-label="照片库">
                <header class="plib-head">
                    <h3>照片库</h3>
                    <div class="plib-head-actions">
                        <button type="button" class="plib-edit" id="pet-edit-toggle">编辑</button>
                        <button type="button" class="plib-up" id="pet-upload-btn" aria-label="上传">${ICONS.upload}</button>
                    </div>
                </header>
                <div class="plib-grid" id="pet-photo-grid"></div>
                <div class="plib-foot">
                    <button type="button" class="pet-btn pet-del-many" id="pet-lib-del">删除</button>
                    <button type="button" class="pet-btn pet-done" id="plib-done-btn">完成</button>
                </div>
                <input type="file" accept="image/*" class="pet-upload-input" id="pet-upload-input">
            </div>
        </div>

        <div id="pet-color-overlay">
            <div class="pet-card pco-card" role="dialog" aria-label="底色">
                <div class="pco-wheel" id="pet-color-wheel"><span class="pco-dot" id="pet-color-dot"></span></div>
                <div class="pco-row">
                    <span class="pco-label">明度</span>
                    <input type="range" id="pet-color-light" min="70" max="100" step="1" value="96">
                </div>
                <div class="pc-row">
                    <button type="button" class="pc-btn" id="pco-reset">黑色</button>
                    <button type="button" class="pc-btn pn-ok" id="pco-done">完成</button>
                </div>
            </div>
        </div>

        <div id="pet-edit-bar">
            <span class="peb-label">大小</span>
            <input type="range" id="pet-edit-scale" min="30" max="300" value="100">
            <button type="button" class="peb-btn" id="pet-edit-del">删除</button>
            <button type="button" class="peb-btn peb-done" id="pet-edit-done">完成</button>
        </div>

        <div id="pet-dot-bar">
            <div class="pdb-scroll">
                <button type="button" class="pdb-add" id="pdb-add" aria-label="新建圆点">${ICONS.plus}</button>
                <div class="pdb-list" id="pdb-list"></div>
            </div>
            <div class="pdb-edit-pop" id="pdb-edit-pop">
                <button type="button" class="pdb-edit-btn" id="pdb-edit-btn">编辑</button>
            </div>
        </div>

        <div id="pet-dot-overlay">
            <div class="pet-card pdot-card" role="dialog" aria-label="圆点">
                <div class="pdot-prev">
                    <span class="pdot-halo" id="pdot-prev-halo"></span>
                    <span class="pdot-core" id="pdot-prev-core"></span>
                </div>
                <div class="pdot-row">
                    <span class="pdot-label">大小</span>
                    <input type="range" id="pdot-size" min="8" max="80" step="1" value="18">
                </div>
                <div class="pdot-row">
                    <span class="pdot-label">范围</span>
                    <input type="number" id="pdot-range" class="pdot-num" min="100" max="5000" step="10" value="260" inputmode="numeric">
                    <span class="pdot-unit">%</span>
                </div>
                <div class="pdot-row pdot-colors">
                    <span class="pdot-label">颜色</span>
                    <div class="pdot-swatches" id="pdot-swatches">
                        <button type="button" class="pdot-sw is-on" data-color="#101014" style="--c:#101014"></button>
                        <button type="button" class="pdot-sw" data-color="#ffffff" style="--c:#ffffff"></button>
                        <button type="button" class="pdot-sw" data-color="#ff3b30" style="--c:#ff3b30"></button>
                        <button type="button" class="pdot-sw" data-color="#ff9500" style="--c:#ff9500"></button>
                        <button type="button" class="pdot-sw" data-color="#ffcc00" style="--c:#ffcc00"></button>
                        <button type="button" class="pdot-sw" data-color="#34c759" style="--c:#34c759"></button>
                        <button type="button" class="pdot-sw" data-color="#32ade6" style="--c:#32ade6"></button>
                        <button type="button" class="pdot-sw" data-color="#5856d6" style="--c:#5856d6"></button>
                        <button type="button" class="pdot-sw" data-color="#af52de" style="--c:#af52de"></button>
                    </div>
                </div>
                <input type="text" class="pdot-name" id="pdot-name" placeholder="圆点" maxlength="12">
                <div class="pc-row">
                    <button type="button" class="pc-btn" id="pdot-cancel">取消</button>
                    <button type="button" class="pc-btn pn-ok" id="pdot-ok">确定</button>
                </div>
            </div>
        </div>

        <div id="pet-gesture-overlay">
            <div class="pgd-card" role="dialog" aria-label="手势">
                <header class="pgd-head"><h3>手势</h3></header>
                <div class="pgd-list" id="pgd-list"></div>
                <div class="pgd-pad-wrap">
                    <div class="pgd-pad" id="pgd-pad">
                        <span class="pgd-halo"></span>
                        <span class="pgd-core"></span>
                        <canvas class="pgd-canvas" id="pgd-canvas"></canvas>
                    </div>
                    <div class="pgd-namerow" id="pgd-namerow">
                        <input type="text" class="pdot-name pgd-name" id="pgd-name" placeholder="手势" maxlength="12" autocomplete="off">
                        <button type="button" class="pc-btn pn-ok pgd-save" id="pgd-save">保存</button>
                    </div>
                </div>
                <div class="pc-row">
                    <button type="button" class="pc-btn" id="pgd-clear">清除</button>
                    <button type="button" class="pc-btn pn-ok" id="pgd-ok">确定</button>
                </div>
            </div>
        </div>

        <div id="pet-tool-overlay">
            <div class="pgd-card" role="dialog" aria-label="工具">
                <header class="pgd-head"><h3>工具</h3></header>
                <div class="ptl-list" id="ptl-list"></div>
                <div class="pgd-namerow ptl-createrow" id="ptl-createrow">
                    <span class="ptl-preview" id="ptl-preview"></span>
                    <input type="text" class="pdot-name pgd-name ptl-name" id="ptl-name" placeholder="工具" maxlength="12" autocomplete="off">
                    <button type="button" class="pc-btn pgd-save ptl-up" id="ptl-up">图片</button>
                    <button type="button" class="pc-btn pn-ok pgd-save" id="ptl-ok">确定</button>
                </div>
                <div class="pc-row">
                    <button type="button" class="pc-btn" id="ptl-new">新建工具</button>
                    <button type="button" class="pc-btn pn-ok" id="ptl-done">完成</button>
                </div>
                <input type="file" accept="image/*" class="pet-upload-input" id="ptl-file">
            </div>
        </div>

        <div id="pet-confirm-overlay">
            <div class="pet-card" role="dialog">
                <p class="pc-text" id="pc-text">删除这张照片？</p>
                <div class="pc-row">
                    <button type="button" class="pc-btn" id="pc-cancel">取消</button>
                    <button type="button" class="pc-btn pc-del" id="pc-ok">删除</button>
                </div>
            </div>
        </div>`;

    /* ── 会话 / 存取 ── */
    function chatOf() {
        try {
            if (typeof db === 'undefined' || !db) return null;
            let id = (typeof currentChatId !== 'undefined' && currentChatId) ? currentChatId : null;
            let type = (typeof currentChatType !== 'undefined' && currentChatType) ? currentChatType : 'private';
            if (!id) {
                const room = document.getElementById('chat-room-screen');
                const m = room && (room.className || '').match(/chat-active-([^\s]+)/);
                if (m) id = m[1];
            }
            const list = type === 'private' ? (db.characters || []) : (db.groups || []);
            return list.find(c => c.id === id) || null;
        } catch (e) { return null; }
    }

    function preset() { return S.presets.find(p => p.id === S.presetId) || null; }
    function items() { const p = preset(); return p ? p.items : []; }
    function newId(pre) { return pre + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }

    /* ── 全局清单：预设名字、圆点（名字/大小/范围/颜色）所有角色共用 ── */
    const DEFAULT_GESTURES = [
        { id: 'g_tap', name: '轻点', kind: 'tap' },
        { id: 'g_hold', name: '长按', kind: 'hold' },
        { id: 'g_lr', name: '左右滑', kind: 'swipeH' },
        { id: 'g_ud', name: '上下滑', kind: 'swipeV' },
        { id: 'g_circle', name: '画圈', kind: 'circle' },
        { id: 'g_pat', name: '轻拍', kind: 'multitap' }
    ];

    function gestureStore() {
        if (!window.db) return [];
        if (!Array.isArray(db.petGestures)) {
            const seen = {};
            db.petGestures = DEFAULT_GESTURES.slice();
            DEFAULT_GESTURES.forEach(g => { seen[g.id] = 1; });
            // 旧存档里若已经存过手势（防重），一并收进来
            (Array.isArray(db.petGesturesAll) ? db.petGesturesAll : []).forEach(g => {
                if (g && g.id && !seen[g.id]) { seen[g.id] = 1; db.petGestures.push(g); }
            });
            delete db.petGesturesAll;
            if (typeof saveData === 'function') saveData();
        }
        return db.petGestures;
    }

    function gestureById(id) { return gestureStore().find(g => g.id === id) || null; }

    function globalStore() {
        if (!window.db) return { presets: [], dots: [] };
        if (!db.petGlobal || typeof db.petGlobal !== 'object') {
            db.petGlobal = { presets: [], dots: [] };
            harvestGlobal();
            if (typeof saveData === 'function') saveData();
        }
        const g = db.petGlobal;
        if (!Array.isArray(g.presets)) g.presets = [];
        if (!Array.isArray(g.dots)) g.dots = [];
        if (!Array.isArray(g.tools)) g.tools = [];
        seedTools(g);
        return g;
    }

    /* ── 工具：定义全局共用（名字 + 图片），最多 6 个 ── */
    const MAX_TOOLS = 6;


    /* 默认道具：手 / 鞭子 / 羽毛 / 捏 / 舔。图片留空就用内置线条图标，可以在工具管理里换图 */
    const DEFAULT_TOOLS = [
        { id: 'tl_hand', name: '手', kind: 'hand', img: '' },
        { id: 'tl_whip', name: '鞭子', kind: 'whip', img: '' },
        { id: 'tl_feather', name: '羽毛', kind: 'feather', img: '' },
        { id: 'tl_pinch', name: '捏', kind: 'pinch', img: '' },
        { id: 'tl_lick', name: '舔', kind: 'lick', img: '' }
    ];

    function seedTools(g) {
        if (db.petToolsSeeded) return;
        db.petToolsSeeded = true;
        if (!Array.isArray(g.tools) || !g.tools.length) {
            g.tools = DEFAULT_TOOLS.map(t => ({ id: t.id, name: t.name, kind: t.kind, img: '' }));
        }
        if (typeof saveData === 'function') { try { saveData(); } catch (e) {} }
    }

    function toolStore() {
        const g = globalStore();
        if (!Array.isArray(g.tools)) g.tools = [];
        return g.tools;
    }

    function toolById(id) { return toolStore().find(t => t.id === id) || null; }

    function harvestGlobal() {
        const g = db.petGlobal;
        const seenP = {}, seenD = {};
        g.presets.forEach(p => { if (p && p.id) seenP[p.id] = 1; });
        g.dots.forEach(d => { if (d && d.id) seenD[d.id] = 1; });
        const list = [].concat(db.characters || [], db.groups || []);
        list.forEach(c => {
            (Array.isArray(c.petPresets) ? c.petPresets : []).forEach(p => {
                if (!p || !p.id || seenP[p.id]) return;
                seenP[p.id] = 1;
                g.presets.push({ id: p.id, name: p.name || '预设' });
            });
            const collect = arr => (Array.isArray(arr) ? arr : []).forEach(d => {
                if (!d || !d.id || seenD[d.id]) return;
                seenD[d.id] = 1;
                g.dots.push({ id: d.id, name: d.name || '圆点', size: Number(d.size) || 18, range: Number(d.range) || 260, color: d.color || '#101014' });
            });
            if (c.petDotsMap) Object.keys(c.petDotsMap).forEach(pid => collect(c.petDotsMap[pid]));
            collect(c.petDots);
        });
        if (!g.presets.length) g.presets.push({ id: 'ps_default', name: '预设 1' });
    }

    /* 同一个预设里可以摆很多颗圆点：没摆过的按环形错开，别全叠在中间 */
    function defaultDotPos(i) {
        if (!i) return { x: 0, y: 0 };
        const ring = Math.floor((i - 1) / 6);
        const ang = ((i - 1) % 6) * 60 * Math.PI / 180 - Math.PI / 2;
        const r = 104 + ring * 86;
        return { x: Math.round(Math.cos(ang) * r), y: Math.round(Math.sin(ang) * r) };
    }

    function applyDotPos(pid) {
        const map = (chat && chat.petDotPos && chat.petDotPos[pid]) || {};
        S.dots.forEach((d, i) => {
            const p = map[d.id];
            if (p) {
                d.x = Number(p.x) || 0;
                d.y = Number(p.y) || 0;
            } else {
                const def = defaultDotPos(i);
                d.x = def.x;
                d.y = def.y;
            }
        });
    }

    function stashDotPos(pid) {
        if (!chat || !pid) return;
        if (!chat.petDotPos || typeof chat.petDotPos !== 'object') chat.petDotPos = {};
        const out = {};
        S.dots.forEach(d => { out[d.id] = { x: Math.round(d.x || 0), y: Math.round(d.y || 0) }; });
        chat.petDotPos[pid] = out;
    }

    function syncGlobal() {
        if (!window.db) return;
        const g = globalStore();
        g.presets = S.presets.map(p => ({ id: p.id, name: p.name }));
        g.dots = S.dots.map(d => ({ id: d.id, name: d.name, size: d.size, range: d.range, color: d.color }));
    }

    function save() {
        if (!chat) return;
        chat.petPhotos = S.photos.map(p => ({ id: p.id, name: p.name, mediaId: p.mediaId || '', src: p.src || '' }));
        chat.petPresets = S.presets.map(p => ({
            id: p.id,
            name: p.name,
            items: p.items.map(l => ({ pid: l.pid, x: Math.round(l.x), y: Math.round(l.y), scale: Number(l.scale.toFixed(3)) }))
        }));
        chat.petPresetId = S.presetId || '';
        chat.petBg = S.bg || '';
        stashDotPos(S.presetId);
        chat.petDotId = S.dotId || '';
        delete chat.petDotsMap;
        delete chat.petDotIdMap;
        delete chat.petDots;
        syncGlobal();
        if (typeof saveData === 'function') saveData();
        S.dirty = false;
        syncSaveBtn();
    }

    function load() {
        chat = chatOf();
        S.photos = []; S.presets = []; S.presetId = null; S.move = false; S.selected = null; S.dirty = false; S.bg = ''; S.dots = []; S.dotId = null;
        const g = globalStore();

        // 预设名单用全局的，摆位用这个角色自己的
        const layout = {};
        if (chat && Array.isArray(chat.petPresets)) {
            chat.petPresets.forEach(p => {
                if (!p || !p.id) return;
                layout[p.id] = (p.items || []).map(l => ({ pid: l.pid, x: Number(l.x) || 0, y: Number(l.y) || 0, scale: Number(l.scale) || 1 }));
            });
        }
        // 上一版（单张 / 全部 + 一套摆位）迁到第一个预设里，照片不丢
        if (chat && !Object.keys(layout).length && ((chat.petLayout && chat.petLayout.length) || chat.petStage)) {
            if (Array.isArray(chat.petPhotos)) S.photos = chat.petPhotos.map(p => ({ id: p.id, name: p.name, mediaId: p.mediaId || '', src: p.src || '' }));
            let its = [];
            if (Array.isArray(chat.petLayout)) its = chat.petLayout.map(l => ({ pid: l.id || l.pid, x: Number(l.x) || 0, y: Number(l.y) || 0, scale: Number(l.scale) || 1 }));
            if (!its.length && chat.petStage && (chat.petStage.mediaId || chat.petStage.src)) {
                if (!S.photos.length) S.photos = [{ id: 'ph_migrated', name: '照片 1', mediaId: chat.petStage.mediaId || '', src: chat.petStage.src || '' }];
                its = [{ pid: 'ph_migrated', x: Number(chat.petStage.dx) || 0, y: Number(chat.petStage.dy) || 0, scale: Number(chat.petStage.scale) || 1 }];
            }
            layout[g.presets[0].id] = its;
        }
        if (chat) {
            S.bg = chat.petBg || '';
            if (Array.isArray(chat.petPhotos)) S.photos = chat.petPhotos.map(p => ({ id: p.id, name: p.name, mediaId: p.mediaId || '', src: p.src || '' }));
        }

        // 旧版按预设存过圆点的，把位置搬进 petDotPos
        if (chat && chat.petDotsMap && typeof chat.petDotsMap === 'object') {
            if (!chat.petDotPos || typeof chat.petDotPos !== 'object') chat.petDotPos = {};
            Object.keys(chat.petDotsMap).forEach(pid => {
                if (chat.petDotPos[pid]) return;
                const m = {};
                (chat.petDotsMap[pid] || []).forEach(d => { if (d && d.id) m[d.id] = { x: Number(d.x) || 0, y: Number(d.y) || 0 }; });
                chat.petDotPos[pid] = m;
            });
        }
        if (chat && Array.isArray(chat.petDots) && chat.petDots.length) {
            if (!chat.petDotPos || typeof chat.petDotPos !== 'object') chat.petDotPos = {};
            const pid = chat.petPresetId || g.presets[0].id;
            if (!chat.petDotPos[pid]) {
                const m = {};
                chat.petDots.forEach(d => { if (d && d.id) m[d.id] = { x: Number(d.x) || 0, y: Number(d.y) || 0 }; });
                chat.petDotPos[pid] = m;
            }
        }

        S.presets = g.presets.map(p => ({ id: p.id, name: p.name, items: layout[p.id] || [] }));
        S.dots = g.dots.map(d => ({ id: d.id, name: d.name || '圆点', size: Number(d.size) || 18, range: Number(d.range) || 260, color: d.color || '#101014' }));

        // 新角色第一次进来：给第一张演示图，别开天窗
        if (chat && !S.photos.length && !Array.isArray(chat.petPhotos)) {
            S.photos = [{ id: 'ph_demo', name: '演示', src: DEMO_SRC, mediaId: '' }];
            if (!S.presets[0].items.length) S.presets[0].items = [{ pid: 'ph_demo', x: 0, y: 0, scale: 1 }];
        }

        S.presetId = (chat && chat.petPresetId && S.presets.some(p => p.id === chat.petPresetId)) ? chat.petPresetId : S.presets[0].id;
        if (!preset()) S.presetId = S.presets[0].id;
        // 摆位里引用的照片若已被删掉，顺手清掉
        S.presets.forEach(p => { p.items = p.items.filter(l => S.photos.some(ph => ph.id === l.pid)); });

        S.dotId = (chat && chat.petDotId && S.dots.some(d => d.id === chat.petDotId)) ? chat.petDotId : (S.dots[0] ? S.dots[0].id : null);
        applyDotPos(S.presetId);
    }

    async function resolveUrls() {
        if (!window.FrameMediaStore) return;
        for (const p of S.photos) {
            if (p.mediaId && !p.url) {
                try { p.url = await FrameMediaStore.getUrl(p.mediaId); } catch (e) { /* 素材缺失就留空 */ }
            }
        }
    }

    function srcOf(p) { return p ? (p.url || p.src || (p.mediaId ? '' : DEMO_SRC)) : ''; }

    /* ── 舞台 ── */
    function applyItemTransform(el, l) {
        el.style.transform = 'translate(calc(-50% + ' + Math.round(l.x) + 'px), ' + Math.round(l.y) + 'px) scale(' + l.scale + ')';
    }

    function render() {
        const list = items();
        stage.dataset.count = String(list.length);
        stage.dataset.multi = list.length > 1 ? '1' : '0';
        screen.classList.toggle('is-moving', S.move);
        layer.innerHTML = '';
        list.forEach(l => {
            const p = S.photos.find(x => x.id === l.pid);
            if (!p) return;
            const item = document.createElement('div');
            item.className = 'pet-item' + (S.move && S.selected === l.pid ? ' is-selected' : '');
            item.dataset.pid = l.pid;
            const img = document.createElement('img');
            img.alt = p.name || '';
            img.src = srcOf(p);
            item.appendChild(img);
            applyItemTransform(item, l);
            layer.appendChild(item);
        });
        syncChip();
        syncEditBar();
        if (dotLayer) dotLayer.classList.toggle('movable', !!S.move);
        renderDotStage();
        if (isDotBarOpen()) renderDotBar();
    }

    function syncChip() {
        const p = preset();
        chipName.textContent = p ? p.name : '预设';
        chip.classList.toggle('is-dirty', S.dirty);
        syncSaveBtn();
    }

    function syncSaveBtn() { saveBtn.classList.toggle('on', S.dirty); }

    function syncEditBar() {
        const on = S.move && !!S.selected;
        editBar.classList.toggle('on', on);
        if (!on) return;
        const l = items().find(x => x.pid === S.selected);
        if (l) editRange.value = String(Math.round(l.scale * 100));
    }

    function markDirty() { S.dirty = true; syncSaveBtn(); }

    /* ── 圆点（底部标记条） ── */
    function hexRgba(hex, a) {
        let h = String(hex || '#101014').replace('#', '');
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        const n = parseInt(h, 16);
        if (isNaN(n)) return 'rgba(16,16,20,' + a + ')';
        return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    }

    function dotById(id) { return S.dots.find(d => d.id === id) || null; }

    function renderDotStage() {
        if (!dotLayer) return;
        // 圆点只在加号（标记条）打开时才露出来，关掉就收起但位置照存
        if (!isDotBarOpen()) { dotLayer.innerHTML = ''; return; }
        if (!S.dots.length) { dotLayer.innerHTML = ''; return; }
        // 同一预设里的圆点全部显示，各自独立摆放
        dotLayer.innerHTML = S.dots.map(d => {
            const halo = d.size * d.range / 100;
            return '<div class="pet-dot' + (d.id === S.dotId ? ' is-cur' : '') + '" data-did="' + d.id + '" style="--c:' + d.color + ';--halo:' + hexRgba(d.color, 0.2) + ';--halo-line:' + hexRgba(d.color, 0.34) + ';--hs:' + halo.toFixed(1) + 'px;--ds:' + d.size + 'px;transform:translate(' + (d.x || 0) + 'px,' + (d.y || 0) + 'px)">' +
                '<span class="pd-halo"></span>' +
                '<span class="pd-core"></span>' +
                '<button type="button" class="pd-del" data-dot-del="1">删除</button>' +
                '</div>';
        }).join('');
    }

    function renderDotBar() {
        if (!dotList) return;
        dotList.innerHTML = S.dots.map(d =>
            '<button type="button" class="pdb-item' + (d.id === S.dotId ? ' is-on' : '') + '" data-did="' + d.id + '">' +
            '<span class="pdb-dot" style="--c:' + d.color + '"></span>' +
            '<span class="pdb-name">' + esc(d.name) + '</span>' +
            '</button>').join('');
    }

    function openDotBar() {
        closeSetMenu(); closeMenu();
        dotBar.classList.add('on');
        dotBtn.classList.add('is-on');
        renderDotBar();
        renderDotStage();
    }

    function closeDotBar() {
        if (!dotBar) return;
        dotBar.classList.remove('on');
        dotBtn.classList.remove('is-on');
        closeDotEditPop();
        clearPdbPress();
        if (dotLayer) dotLayer.innerHTML = '';
    }

    function isDotBarOpen() { return !!dotBar && dotBar.classList.contains('on'); }

    /* ── 计时（左上角开始钮） ── */
    const T = { running: false, startAt: 0, elapsed: 0, tickId: null, hideId: null, showTime: false, hasRun: false, records: [] };

    function fmtSec(sec) {
        const s = Math.max(0, Math.floor(sec));
        return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }

    function timerSeconds() {
        return T.running ? Math.floor((Date.now() - T.startAt) / 1000) : T.elapsed;
    }

    function paintTimer() {
        if (!timerBtn) return;
        timerBtn.classList.toggle('is-on', T.running);
        timerBtn.setAttribute('aria-label', T.running ? '结束' : '开始');
        if (timerTimeEl) timerTimeEl.textContent = T.running ? '结束' : '开始';
        syncSendBtn();
    }

    /* 结束过一次计时：开始钮旁边亮出「发送」 */
    function syncSendBtn() {
        if (!sendBtn) return;
        const on = !T.running && !!T.hasRun;
        sendBtn.classList.toggle('on', on);
        const scr = screen || document.getElementById(SCREEN_ID);
        if (scr) scr.classList.toggle('has-send', on);
    }

    /* 发送：先把摸页关掉回聊天页，再逐条落提示，最后触发角色回复 */
    function sendRecords() {
        const recs = (T.records || []).slice();
        if (!recs.length) {
            if (typeof showToast === 'function') showToast('这次没有记录到操作');
            return;
        }
        const chat0 = chat || chatOf();
        if (!chat0) return;
        if (typeof isGenerating !== 'undefined' && isGenerating) {
            if (typeof showToast === 'function') showToast('角色正在回复，稍等一下');
            return;
        }
        const isGroup = Array.isArray(db.groups) && db.groups.some(g => g.id === chat0.id);
        const p0 = preset();
        const photoNames = items().map(l => {
            const ph = S.photos.find(x => x.id === l.pid);
            return ph ? ph.name : '';
        }).filter(Boolean);

        // 首条把这次碰到的所有圆点部位都列全（去重，按先后顺序）
        const touchNames = [];
        recs.forEach(r => { if (r.dot && touchNames.indexOf(r.dot) < 0) touchNames.push(r.dot); });

        const tips = ['你摸了对方（场景「' + ((p0 && p0.name) || '预设') + '」' +
            (photoNames.length ? '｜部位：' + photoNames.join('、') : '') +
            (touchNames.length ? '｜碰了：' + touchNames.join('、') : '') + '）'];
        recs.forEach(r => tips.push((r.tool ? '你用' + r.tool + '碰了对方的' : '你摸了对方的') + r.dot + '（' + r.gesture + '·' + (r.deep ? '重' : '轻') + '）'));

        close();

        if (!Array.isArray(chat0.history)) chat0.history = [];
        const now = Date.now();
        tips.forEach((txt, i) => {
            const m = {
                id: 'msg_pet_tip_' + now + '_' + i,
                role: 'system',
                content: '[system-display:' + txt + ']',
                parts: [],
                timestamp: now + i
            };
            if (isGroup) m.senderId = 'user_me';
            chat0.history.push(m);
            if (typeof addMessageBubble === 'function') addMessageBubble(m, chat0.id, isGroup ? 'group' : 'private');
        });
        if (typeof saveData === 'function') saveData();
        if (typeof renderChatList === 'function') renderChatList();
        try { if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('success'); } catch (e) {}
        if (typeof getAiReply === 'function') getAiReply(chat0.id, isGroup ? 'group' : 'private');
    }

    /* 开始 / 结束：只切状态，不计时、不刷秒 */
    function toggleTimer() {
        if (T.running) {
            // 手指还按在圆点上时点了「结束」：先把这一下记下来再收
            if (rec) recordRec();
            T.running = false;
            T.hasRun = true;
            T.elapsed = 0;
            T.showTime = false;
            S.toolId = null;
            hideTool();
            if (window.PetFx) PetFx.release();
            syncToolRail();
            paintTimer();
            return;
        }
        // 上一轮结束了还没发送：别一声不吭把记录清空
        if (T.hasRun && T.records.length) {
            if (typeof showToast === 'function') showToast('上一轮还没发送，先点「发送」');
            return;
        }
        T.running = true;
        T.hasRun = false;
        T.startAt = 0;
        T.elapsed = 0;
        T.showTime = false;
        T.records = [];
        hideTool();
        if (window.PetFx) { PetFx.attach(stage); PetFx.clearTrail(); }
        syncToolRail();
        paintTimer();
        if (typeof triggerHapticFeedback === 'function') { try { triggerHapticFeedback('light'); } catch (e) {} }
    }

    function resetTimer() {
        clearInterval(T.tickId); T.tickId = null;
        clearTimeout(T.hideId); T.hideId = null;
        T.running = false; T.elapsed = 0; T.showTime = false; T.startAt = 0;
        T.hasRun = false;
        T.records = [];
        S.toolId = null;
        hideTool();
        syncToolRail();
        paintTimer();
    }

    /* ── 手势管理（设置里开） ── */
    let gestPath = [];      // 正在录的笔画，0~1 归一化坐标
    let gestDrawing = false;

    function renderGestureList() {
        if (!gestList) return;
        gestureStore();
        gestList.innerHTML = db.petGestures.map(g =>
            '<div class="pgd-row" data-gid="' + esc(g.id) + '"><span class="pgd-gname">' + esc(g.name) + '</span><span class="pgd-kind">' + (g.kind === 'stroke' ? '自建' : '默认') + '</span></div>'
        ).join('');
    }

    function openGesture() {
        closeSetMenu(); closeMenu(); closeManage(); closeLib(); closeDotDialog();
        renderGestureList();
        clearGestPad();
        gestOv.classList.add('on');
        sizeGestCanvas();
    }

    function closeGesture() { if (gestOv) gestOv.classList.remove('on'); }

    function isGestureOpen() { return !!gestOv && gestOv.classList.contains('on'); }

    function sizeGestCanvas() {
        if (!gestCanvas || !gestPad) return;
        const r = gestPad.getBoundingClientRect();
        if (!r.width) return;
        const dpr = window.devicePixelRatio || 1;
        gestCanvas.width = Math.round(r.width * dpr);
        gestCanvas.height = Math.round(r.height * dpr);
        const ctx = gestCanvas.getContext('2d');
        ctx.scale(dpr, dpr);
        redrawGest();
    }

    function clearGestPad() {
        gestPath = [];
        gestNameRow.classList.remove('on');
        gestNameInput.value = '';
        if (gestCanvas) {
            const w = gestCanvas.width, h = gestCanvas.height;
            const dpr = window.devicePixelRatio || 1;
            gestCanvas.width = w; gestCanvas.height = h; // 重置会清掉变换
            const ctx = gestCanvas.getContext('2d');
            ctx.scale(dpr, dpr);
        }
    }

    function redrawGest() {
        if (!gestCanvas) return;
        const dpr = window.devicePixelRatio || 1;
        const w = gestCanvas.width / dpr, h = gestCanvas.height / dpr;
        gestCanvas.width = gestCanvas.width; gestCanvas.height = gestCanvas.height;
        const ctx = gestCanvas.getContext('2d');
        ctx.scale(dpr, dpr);
        if (gestPath.length < 1) return;
        ctx.strokeStyle = '#17171b';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        gestPath.forEach((p, i) => {
            const x = p[0] * w, y = p[1] * h;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
    }

    function gestPoint(e) {
        const r = gestPad.getBoundingClientRect();
        return [
            Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
            Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))
        ];
    }

    function onPadDown(e) {
        if (!gestOv.classList.contains('on')) return;
        gestDrawing = true;
        gestNameRow.classList.remove('on');
        try { gestPad.setPointerCapture(e.pointerId); } catch (err) {}
        gestPath = [gestPoint(e)];
        e.preventDefault();
    }

    function onPadMove(e) {
        if (!gestDrawing) return;
        const p = gestPoint(e);
        const last = gestPath[gestPath.length - 1];
        if (!last || Math.abs(p[0] - last[0]) > 0.004 || Math.abs(p[1] - last[1]) > 0.004) {
            gestPath.push(p);
            redrawGest();
        }
        e.preventDefault();
    }

    function onPadUp() {
        if (!gestDrawing) return;
        gestDrawing = false;
        // 有效笔画：至少动了一点点，或是留给“轻点”的单点
        if (gestPath.length >= 2) gestNameRow.classList.add('on');
    }

    function saveGesture() {
        if (gestPath.length < 2) return;
        const name = (gestNameInput.value || '').trim() || ('手势 ' + (db.petGestures.filter(g => g.kind === 'stroke').length + 1));
        db.petGestures.push({ id: newId('g_'), name: name, kind: 'stroke', points: gestPath.map(p => [+p[0].toFixed(3), +p[1].toFixed(3)]) });
        if (typeof saveData === 'function') saveData();
        clearGestPad();
        renderGestureList();
        const sc = gestList;
        if (sc) sc.scrollTop = sc.scrollHeight;
    }

    let dotColor = '#101014';

    function readRange() {
        const v = Number(dotRangeEl.value);
        if (!isFinite(v) || v <= 0) return 260;
        return Math.max(100, Math.min(5000, v));
    }

    /* 预览 = 照片上固定 200px 视野的缩略：圆点直径 : 范围直径 = 100 : 范围%
       固定视野才能做到所见即所得——调大圆点时预览里的点就真的变大，
       范围超出视野时就像照片上一样被框边裁掉 */
    const DOT_VIEW = 200;
    function syncDotPreview() {
        if (!prevCore) return;
        const s = Number(dotSizeEl.value) || 18;
        const r = readRange();
        const box = prevCore.parentElement;
        const cap = box
            ? Math.max(60, Math.min(box.clientWidth || 220, box.clientHeight || 178) - 24)
            : 154;
        const k = cap / DOT_VIEW;
        const core = Math.max(2, s * k);
        const halo = s * r / 100 * k;
        prevCore.style.width = prevCore.style.height = core.toFixed(2) + 'px';
        prevCore.style.background = dotColor;
        prevHalo.style.width = prevHalo.style.height = halo.toFixed(2) + 'px';
        prevHalo.style.background = hexRgba(dotColor, 0.2);
        prevHalo.style.borderColor = hexRgba(dotColor, 0.34);
        [...dotSwatches.querySelectorAll('.pdot-sw')].forEach(b => b.classList.toggle('is-on', b.dataset.color === dotColor));
    }

    /* 不带 id = 新建；带 id = 编辑这个圆点（名字 / 大小 / 范围 / 颜色） */
    function openDotDialog(id) {
        const d = id ? dotById(id) : null;
        dotEditId = d ? d.id : null;
        dotColor = d ? d.color : '#101014';
        dotSizeEl.value = String(d ? d.size : 18);
        dotRangeEl.value = String(d ? d.range : 260);
        dotNameEl.value = d ? d.name : '';
        dotNameEl.placeholder = d ? '圆点' : ('圆点 ' + (S.dots.length + 1));
        if (dotOkBtn) dotOkBtn.textContent = d ? '保存' : '确定';
        syncDotPreview();
        dotOv.classList.add('on');
        setTimeout(function () { try { dotNameEl.focus(); dotNameEl.select(); } catch (e) {} }, 60);
    }

    function closeDotDialog() {
        if (!dotOv) return;
        dotOv.classList.remove('on');
        dotEditId = null;
        if (dotOkBtn) dotOkBtn.textContent = '确定';
    }

    function saveDot() {
        const name = (dotNameEl.value || '').trim();
        const size = Math.max(8, Math.min(80, Number(dotSizeEl.value) || 18));
        const range = readRange();
        if (dotEditId) {
            const d = dotById(dotEditId);
            if (!d) { closeDotDialog(); return; }
            d.name = name || d.name;
            d.size = size;
            d.range = range;
            d.color = dotColor;
            closeDotDialog();
            save();
            renderDotStage();
            renderDotBar();
            return;
        }
        const d = {
            id: newId('dot_'),
            name: name || ('圆点 ' + (S.dots.length + 1)),
            size: size,
            range: range,
            color: dotColor
        };
        const def = defaultDotPos(S.dots.length);
        d.x = def.x;
        d.y = def.y;
        S.dots.push(d);
        S.dotId = d.id;
        closeDotDialog();
        save();
        renderDotStage();
        renderDotBar();
        const sc = dotBar.querySelector('.pdb-scroll');
        if (sc) sc.scrollLeft = sc.scrollWidth;
    }

    /* 底部圆点长按 → 上面冒一个「编辑」钮 */
    function openDotEditPop(item) {
        if (!dotEditPop || !item) return;
        const br = dotBar.getBoundingClientRect();
        const r = item.getBoundingClientRect();
        dotEditPop.style.left = Math.round(r.left - br.left + r.width / 2) + 'px';
        dotEditPop.dataset.did = item.dataset.did;
        dotEditPop.classList.add('on');
    }

    function closeDotEditPop() {
        if (dotEditPop) dotEditPop.classList.remove('on');
    }

    function clearPdbPress() {
        if (pdbPress && pdbPress.timer) clearTimeout(pdbPress.timer);
        pdbPress = null;
    }

    function selectDot(id) {
        S.dotId = id;
        closeDotEditPop();
        save();
        renderDotStage();
        renderDotBar();
        const it = dotList && dotList.querySelector('.pdb-item[data-did="' + id + '"]');
        if (it && it.scrollIntoView) { try { it.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (e) {} }
    }
    /* ── 工具管理（设置里开）＋ 计时中左侧工具栏 ── */
    /* 内置道具图标（没有上传图片时用） */
    const TOOL_ICONS = {
        hand: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="#2c2c31" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.5 27V14.5a2.6 2.6 0 0 1 5.2 0V24"/><path d="M23.7 24V11.6a2.6 2.6 0 0 1 5.2 0V24"/><path d="M28.9 24.5V15.5a2.6 2.6 0 0 1 5.2 0V27c0 8-4.6 13.4-11.6 13.4-5 0-7.4-2.4-9.6-6.8l-2.8-5.4a2.4 2.4 0 0 1 4-2.4l2.6 3.2"/></svg>',
        whip: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="#2c2c31" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39c5-1 8-4 10.4-8.4C22 25 25 20 30 17"/><path d="M7.5 40.5 11 38"/><path d="M31 16c2.6-2.2 5.6-2 7.6.4"/></svg>',
        feather: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="#2c2c31" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M35 12c-9 1.6-15 7-17 17 9-1.6 15-7 17-17Z"/><path d="M17 30 33 13"/><path d="M20 25h6M23 21h5"/></svg>',
        pinch: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="#2c2c31" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 29V18a2.4 2.4 0 0 1 4.8 0v7"/><path d="M19.8 24v-8a2.4 2.4 0 0 1 4.8 0v9"/><path d="M24.6 26v-6a2.4 2.4 0 0 1 4.8 0v12c0 6-3.6 10-9 10-3.8 0-5.8-1.8-7.4-5"/></svg>',
        lick: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="#2c2c31" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 13c0-2.6 2.4-4.4 5-3.6 2.4.8 4 3 4 6v7c0 6.4-3.8 10.6-8.8 10.6S10 28.8 10 22v-4"/><path d="M24 22c1.6 0 2.8 1.2 2.8 2.8"/></svg>'
    };

    function toolIconUrl(kind) {
        const s = TOOL_ICONS[kind];
        return s ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s) : '';
    }

    function toolThumbInner(t) {
        if (t.img) return '<img src="' + esc(t.img) + '" alt="">';
        if (TOOL_ICONS[t.kind]) return '<img class="ptl-ico" src="' + toolIconUrl(t.kind) + '" alt="">';
        return '<span class="ptl-fb">' + esc((t.name || '工').slice(0, 1)) + '</span>';
    }

    function renderToolManage() {
        if (!toolListEl) return;
        const ts = toolStore();
        toolListEl.innerHTML = ts.map(t =>
            '<div class="ptl-row" data-tid="' + esc(t.id) + '">' +
            '<span class="ptl-thumb">' + toolThumbInner(t) + '</span>' +
            '<button type="button" class="ptl-tname" data-rename="1">' + esc(t.name) + '</button>' +
            '<button type="button" class="ptl-act" data-img="1">换图</button>' +
            '<button type="button" class="ptl-act is-del" data-del="1">删除</button>' +
            '</div>').join('');
        const nb = document.getElementById('ptl-new');
        if (nb) nb.disabled = ts.length >= MAX_TOOLS;
    }

    function hideToolCreateRow() {
        if (!toolCreateRow) return;
        toolCreateRow.classList.remove('on');
        if (toolNameEl) toolNameEl.value = '';
        if (toolPreview) toolPreview.innerHTML = '';
        pendingToolImg = '';
        pendingToolTid = null;
    }

    function showToolCreateRow() {
        if (!toolCreateRow) return;
        toolCreateRow.classList.add('on');
        if (toolNameEl) toolNameEl.value = '';
        if (toolPreview) toolPreview.innerHTML = '';
        pendingToolImg = '';
        pendingToolTid = null;
        setTimeout(function () { try { toolNameEl.focus(); } catch (e) {} }, 60);
    }

    function openToolManage() {
        closeSetMenu(); closeMenu(); closeManage(); closeLib(); closeGesture(); closeDotDialog();
        renderToolManage();
        hideToolCreateRow();
        toolOv.classList.add('on');
    }

    function closeToolManage() {
        if (toolOv) toolOv.classList.remove('on');
        hideToolCreateRow();
    }

    function createTool() {
        const ts = toolStore();
        if (ts.length >= MAX_TOOLS) {
            if (typeof showToast === 'function') showToast('最多 ' + MAX_TOOLS + ' 个工具');
            hideToolCreateRow();
            return;
        }
        const name = (toolNameEl.value || '').trim() || ('工具 ' + (ts.length + 1));
        ts.push({ id: newId('tl_'), name: name, img: pendingToolImg || '' });
        if (typeof saveData === 'function') saveData();
        renderToolManage();
        hideToolCreateRow();
        renderToolRail();
    }

    function startRenameTool(id, nameEl) {
        const t = toolById(id);
        if (!t || !nameEl || nameEl.querySelector('input')) return;
        nameEl.innerHTML = '';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'plib-name-input';
        input.value = t.name;
        input.maxLength = 12;
        nameEl.appendChild(input);
        input.focus();
        input.select();
        input.addEventListener('click', function (e) { e.stopPropagation(); });
        const commit = function () {
            t.name = input.value.trim() || t.name;
            if (typeof saveData === 'function') saveData();
            renderToolManage();
            renderToolRail();
            renderToolStage();
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
            if (e.key === 'Escape') { input.value = t.name; input.blur(); }
        });
    }

    async function pickToolImage(file, tid) {
        if (!file) return;
        let src = '';
        try {
            src = await new Promise(function (resolve, reject) {
                const fr = new FileReader();
                fr.onload = function () { resolve(fr.result); };
                fr.onerror = reject;
                fr.readAsDataURL(file);
            });
        } catch (e) {
            if (typeof showToast === 'function') showToast('图片没能读进来');
            return;
        }
        if (tid) {
            const t = toolById(tid);
            if (t) {
                t.img = src;
                if (typeof saveData === 'function') saveData();
                renderToolManage();
                renderToolRail();
                renderToolStage();
            }
        } else {
            pendingToolImg = src;
            if (toolPreview) toolPreview.innerHTML = '<img src="' + esc(src) + '" alt="">';
        }
    }

    function askDeleteTool(id) {
        const t = toolById(id);
        if (!t) return;
        confirmKind = 'tool';
        confirmPid = [id];
        confirmText.textContent = '删除工具「' + t.name + '」？';
        confirmOv.classList.add('on');
    }

    function deleteTool(id) {
        const ts = toolStore();
        const t = toolById(id);
        if (!t) return;
        toolStore().splice(ts.indexOf(t), 1);
        if (typeof saveData === 'function') saveData();
        if (S.toolId === id) { S.toolId = null; hideTool(); }
        renderToolManage();
        renderToolRail();
    }

    /* 左侧工具栏：只在计时中露出，默认折叠 */
    function renderToolRail() {
        if (!railList) return;
        const ts = toolStore();
        railList.innerHTML = ts.map(t =>
            '<button type="button" class="ptr-item' + (t.id === S.toolId ? ' is-on' : '') + '" data-tid="' + esc(t.id) + '">' +
            toolThumbInner(t) +
            '</button>').join('');
    }

    function syncToolRail() {
        if (!railEl) return;
        railEl.classList.toggle('is-on', T.running);
        if (!T.running) railEl.classList.remove('is-open');
        renderToolRail();
    }

    function pickTool(id) {
        hideTool();
        if (S.toolId === id) S.toolId = null;
        else S.toolId = id;
        toolPos = { x: 0, y: 0 };
        renderToolRail();
    }

    /* 工具只在「手指按在页面上」的这段时间里显示，跟着指尖走；手一抬就收起 */
    function hideTool() {
        toolPtr = null;
        toolPos = { x: 0, y: 0 };
        if (toolLayer) toolLayer.innerHTML = '';
    }

    function showToolAt(lx, ly, pid) {
        if (!toolLayer) return;
        const t = (S.toolId && T.running) ? toolById(S.toolId) : null;
        if (!t) { hideTool(); return; }
        const sw = stage ? stage.clientWidth : 0, sh = stage ? stage.clientHeight : 0;
        const x = Math.max(0, Math.min(sw, lx)), y = Math.max(0, Math.min(sh, ly));
        toolPos.x = Math.round(x - sw / 2);
        toolPos.y = Math.round(y - sh / 2);
        toolPtr = pid;
        const el = toolLayer.querySelector('.pet-tool');
        if (el && el.dataset.tid === t.id) {
            el.style.transform = 'translate(' + toolPos.x + 'px,' + toolPos.y + 'px)';
            return;
        }
        renderToolStage();
    }

    /* 按着手指时才把工具画出来；没按着（toolPtr === null）一律不显示 */
    function renderToolStage() {
        if (!toolLayer) return;
        const t = (S.toolId && T.running && toolPtr !== null) ? toolById(S.toolId) : null;
        if (!t) { toolLayer.innerHTML = ''; return; }
        toolLayer.innerHTML =
            '<div class="pet-tool" data-tid="' + esc(t.id) + '" style="transform:translate(' + toolPos.x + 'px,' + toolPos.y + 'px)">' +
            toolThumbInner(t) +
            '</div>';
    }


    /* ── 计时中的“摸”：识别手势并逐条记录 ── */
    let rec = null;
    let lastTap = null;

    function gestureByKind(kind) { return gestureStore().find(g => g.kind === kind) || null; }

    /* 当前预设里的圆点全都可摸：落在核心=重点（敏感），落在范围圈=轻碰；多颗重叠时取最近/最实的那颗
       按数据坐标算，不依赖圆点 DOM 在不在（圆点条收起时也照样能摸到） */
    function hitDot(x, y) {
        if (!stage) return null;
        const sr = stage.getBoundingClientRect();
        if (!sr.width || !sr.height) return null;
        const cx0 = sr.left + sr.width / 2, cy0 = sr.top + sr.height * 0.44;   // .pet-dot 的 left:50% / top:44%
        let best = null, bestDeep = false, bestDist = Infinity;
        S.dots.forEach(function (d) {
            if (!d) return;
            const dist = Math.hypot(x - (cx0 + (d.x || 0)), y - (cy0 + (d.y || 0)));
            const coreR = (Number(d.size) || 18) / 2;
            const hr = (Number(d.size) || 18) * (Number(d.range) || 260) / 200;   // 范围圈半径
            let deep = false, hit = false;
            if (dist <= coreR + 4) { deep = true; hit = true; }
            else if (dist <= hr) { deep = false; hit = true; }
            if (!hit) return;
            if (!best || (deep && !bestDeep) || (deep === bestDeep && dist < bestDist)) {
                best = d; bestDeep = deep; bestDist = dist;
            }
        });
        return best ? { d: best, deep: bestDeep } : null;
    }

    function flashDot(id) {
        if (!dotLayer) return;
        const el = dotLayer.querySelector('.pet-dot[data-did="' + id + '"]');
        if (!el) return;
        el.classList.add('is-hit');
        setTimeout(function () { el.classList.remove('is-hit'); }, 450);
    }

    function pathLen(pts) {
        let n = 0;
        for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        return n;
    }

    /* 按弧长重采样 + 外接框归一（最长边归到 1），用于和自建手势比对 */
    function normPath(pts, n) {
        const L = pathLen(pts) || 1;
        const out = [[pts[0][0], pts[0][1]]];
        let want = L / (n - 1), done = 0;
        for (let i = 1; i < pts.length; i++) {
            let a = pts[i - 1], b = pts[i];
            let seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
            while (done + seg >= want && seg > 0) {
                const t = (want - done) / seg;
                const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t;
                out.push([px, py]);
                a = [px, py];
                seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
                done = 0;
            }
            done += seg;
        }
        while (out.length < n) out.push(pts[pts.length - 1].slice());
        const xs = out.map(p => p[0]), ys = out.map(p => p[1]);
        const minx = Math.min.apply(null, xs), miny = Math.min.apply(null, ys);
        const m = Math.max(Math.max.apply(null, xs) - minx, Math.max.apply(null, ys) - miny) || 1;
        return out.map(p => [(p[0] - minx) / m, (p[1] - miny) / m]);
    }

    function strokeDist(a, b) {
        let s = 0;
        for (let i = 0; i < a.length; i++) s += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]);
        return s / a.length;
    }

    /* 自建手势：取相似度最高的一枚，阈值内才算命中 */
    function matchStroke(pts) {
        const mine = normPath(pts, 20);
        let best = null, bestScore = 0.18;
        gestureStore().forEach(g => {
            if (g.kind !== 'stroke' || !Array.isArray(g.points) || g.points.length < 3) return;
            const sc = strokeDist(mine, normPath(g.points, 20));
            if (sc < bestScore) { bestScore = sc; best = g; }
        });
        return best;
    }

    function isCircle(pts) {
        if (pathLen(pts) < 70) return false;
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
        const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
        let sweep = 0, prev = null;
        for (let i = 0; i < pts.length; i++) {
            const ang = Math.atan2(pts[i][1] - cy, pts[i][0] - cx);
            if (prev !== null) {
                let d = ang - prev;
                while (d > Math.PI) d -= 2 * Math.PI;
                while (d < -Math.PI) d += 2 * Math.PI;
                sweep += d;
            }
            prev = ang;
        }
        return Math.abs(sweep) >= 4.5;
    }

    /* 没形成滑动/画圈的「点一下」：轻点、连点或长按 */
    function tapLikeGesture(rec0, dur) {
        if (dur >= 600) return gestureByKind('hold');
        const now = Date.now();
        if (lastTap && lastTap.did === rec0.d.id && now - lastTap.t < 700) {
            lastTap = { did: rec0.d.id, t: now };
            return gestureByKind('multitap');
        }
        lastTap = { did: rec0.d.id, t: now };
        return gestureByKind('tap');
    }

    function classifyRec(rec0) {
        const dur = Date.now() - rec0.t0;
        const pts = rec0.path;
        const dx = pts.length ? pts[pts.length - 1][0] : 0;
        const dy = pts.length ? pts[pts.length - 1][1] : 0;
        const moved = pathLen(pts);
        if (pts.length < 2 || moved < 10) return tapLikeGesture(rec0, dur);
        const custom = matchStroke(pts);
        if (custom) return custom;
        if (isCircle(pts)) return gestureByKind('circle');
        const adx = Math.abs(dx), ady = Math.abs(dy);
        if (adx >= 26 && adx >= ady * 1.4) return gestureByKind('swipeH');
        if (ady >= 26 && ady >= adx * 1.4) return gestureByKind('swipeV');
        if (dur >= 600 && moved < 16) return gestureByKind('hold');
        // 不到滑动手槛（<26px）的小幅抖动，按轻点/长按算，别把这次操作无声吞掉
        if (moved < 26) return tapLikeGesture(rec0, dur);
        return null;
    }

    /* 当前手里拿的道具类型（自建工具默认算「手」） */
    function toolKind() {
        const t = S.toolId ? toolById(S.toolId) : null;
        return (t && t.kind) || 'hand';
    }

    function recordRec() {
        if (!rec) return;
        const g = classifyRec(rec);
        const kind = toolKind();
        if (g) {
            const t = S.toolId ? toolById(S.toolId) : null;
            T.records.push({ dotId: rec.d.id, dot: rec.d.name, gestureId: g.id, gesture: g.name, deep: !!rec.deep, toolId: t ? t.id : '', tool: t ? t.name : '', at: Date.now() });
            flashDot(rec.d.id);
            if (window.PetFx) {
                /* 鞭子：顺着挥动方向留一道红痕；捏：泛一小片红 */
                if (kind === 'whip' && rec.path.length > 1) {
                    PetFx.welt(rec.path.map(p => ({ x: rec.lx + p[0], y: rec.ly + p[1] })), rec.deep);
                }
                if (kind === 'pinch') PetFx.blush(rec.lx, rec.ly, rec.deep ? 74 : 54);
                PetFx.hit(kind, rec.deep);
            }
        }
        if (window.PetFx) PetFx.release();
        rec = null;
    }

    /* ── 拖动 ── */
    function clamp(l, el) {
        if (!stage || !el) return;
        const w = (el.offsetWidth || 200) * l.scale;
        const h = (el.offsetHeight || 400) * l.scale;
        const maxX = stage.clientWidth / 2 + w / 2 - 46;
        l.x = Math.max(-maxX, Math.min(maxX, l.x));
        l.y = Math.max(-(stage.clientHeight - 46), Math.min(h * 0.6, l.y));
    }

    function onStageDown(e) {
        if (libOv.classList.contains('on') || confirmOv.classList.contains('on') || menu.classList.contains('on') || isGestureOpen() || (toolOv && toolOv.classList.contains('on'))) return;
        closeDotEditPop();
        // 计时中：手指落在圆点范围里就是在摸，识别手势（优先于拖动）
        if (T.running) {
            // 已经有一根手指在摸了：别的手指一律不管，免得把这次记录冲掉
            if (rec) return;
            const sr = stage ? stage.getBoundingClientRect() : { left: 0, top: 0 };
            const lx = e.clientX - sr.left, ly = e.clientY - sr.top;
            const hit = hitDot(e.clientX, e.clientY);
            // 选了工具：工具只在手指按在页面上的这段时间里跟着指尖显示
            if (S.toolId) showToolAt(lx, ly, e.pointerId);
            if (hit) {
                rec = { d: hit.d, deep: hit.deep, cx: e.clientX, cy: e.clientY, lx: lx, ly: ly, t0: Date.now(), path: [], pid: e.pointerId };
                try { stage.setPointerCapture(e.pointerId); } catch (err) {}
                if (window.PetFx) PetFx.press(rec.lx, rec.ly, hit.deep, toolKind());
                e.preventDefault();
                return;
            }
            if (S.toolId) {
                // 没落在圆点上但手里拿着工具：工具照样跟手，抬手就收（不产生记录）
                try { stage.setPointerCapture(e.pointerId); } catch (err) {}
                e.preventDefault();
                return;
            }
        }
        const dEl = e.target.closest && e.target.closest('.pet-dot');
        if (dEl) {
            const d = dotById(dEl.dataset.did);
            if (!d) return;
            if (S.move) {
                dotDrag = { sx: e.clientX, sy: e.clientY, ox: d.x || 0, oy: d.y || 0, el: dEl, d: d };
                dEl.classList.add('is-dragging');
                try { dEl.setPointerCapture(e.pointerId); } catch (err) {}
                e.preventDefault();
                return;
            }
            // 长按圆点 260ms 后进入拖动，不用切到移动模式
            clearDotPress();
            const pid = e.pointerId;
            dotPress = {
                el: dEl, d: d, sx: e.clientX, sy: e.clientY,
                timer: setTimeout(function () {
                    if (!dotPress) return;
                    dotDrag = { sx: dotPress.sx, sy: dotPress.sy, ox: dotPress.d.x || 0, oy: dotPress.d.y || 0, el: dotPress.el, d: dotPress.d };
                    dotPress.el.classList.add('is-dragging');
                    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {} }
                    try { dotPress.el.setPointerCapture(pid); } catch (err) {}
                }, 260)
            };
            e.preventDefault();
            return;
        }
        const item = e.target.closest && e.target.closest('.pet-item');
        if (dotLayer) dotLayer.querySelectorAll('.pet-dot.is-tapped').forEach(function (n) { n.classList.remove('is-tapped'); });
        if (!S.move || !item) return;
        const l = items().find(x => x.pid === item.dataset.pid);
        if (!l) return;
        S.selected = l.pid;
        layer.querySelectorAll('.pet-item').forEach(n => n.classList.toggle('is-selected', n === item));
        syncEditBar();
        drag = { sx: e.clientX, sy: e.clientY, ox: l.x, oy: l.y, el: item, l: l };
        try { item.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
    }

    function clearDotPress() {
        if (dotPress && dotPress.timer) clearTimeout(dotPress.timer);
        dotPress = null;
    }

    function onStageMove(e) {
        if (rec) {
            // 只认一开始按下去的那根手指，别的手指滑动不算进这次记录
            if (rec.pid !== undefined && e.pointerId !== rec.pid) return;
            const p = [e.clientX - rec.cx, e.clientY - rec.cy];
            const last = rec.path[rec.path.length - 1];
            if (!last || Math.abs(p[0] - last[0]) > 2 || Math.abs(p[1] - last[1]) > 2) rec.path.push(p);
            if (S.toolId) showToolAt(rec.lx + p[0], rec.ly + p[1], rec.pid);
            if (window.PetFx) PetFx.move(rec.lx + p[0], rec.ly + p[1], rec.deep);
            e.preventDefault();
            return;
        }
        if (toolPtr !== null && (e.pointerId === undefined || e.pointerId === toolPtr)) {
            // 没落在圆点上：工具跟着这根手指走
            const sr = stage.getBoundingClientRect();
            showToolAt(e.clientX - sr.left, e.clientY - sr.top, toolPtr);
            e.preventDefault();
            return;
        }
        if (dotPress && !dotDrag) {
            // 还没到长按时间就滑走：当成普通滑动，取消长按
            if (Math.abs(e.clientX - dotPress.sx) > 8 || Math.abs(e.clientY - dotPress.sy) > 8) clearDotPress();
            return;
        }
        if (dotDrag) {
            dotDrag.d.x = dotDrag.ox + (e.clientX - dotDrag.sx);
            dotDrag.d.y = dotDrag.oy + (e.clientY - dotDrag.sy);
            const pad = 20;
            const maxX = (stage ? stage.clientWidth : 390) / 2 - pad;
            const maxY = (stage ? stage.clientHeight : 844) / 2 - pad;
            dotDrag.d.x = Math.max(-maxX, Math.min(maxX, dotDrag.d.x));
            dotDrag.d.y = Math.max(-maxY, Math.min(maxY, dotDrag.d.y));
            dotDrag.el.style.transform = 'translate(' + dotDrag.d.x + 'px,' + dotDrag.d.y + 'px)';
            return;
        }
        if (!drag) return;
        drag.l.x = drag.ox + (e.clientX - drag.sx);
        drag.l.y = drag.oy + (e.clientY - drag.sy);
        clamp(drag.l, drag.el);
        applyItemTransform(drag.el, drag.l);
    }

    /* 点照片上的圆点：下面冒「删除」，同时底部条把这一颗框起来（照片上不写名字了，靠底部条认） */
    function toggleDotTap(el) {
        if (!dotLayer || !el) return;
        const on = !el.classList.contains('is-tapped');
        const did = el.dataset.did;
        dotLayer.querySelectorAll('.pet-dot').forEach(function (n) { n.classList.remove('is-tapped'); });
        if (on) el.classList.add('is-tapped');
        if (did && did !== S.dotId) {
            S.dotId = did;
            save();
            renderDotStage();
            renderDotBar();
            if (on) {
                const n = dotLayer.querySelector('.pet-dot[data-did="' + did + '"]');
                if (n) n.classList.add('is-tapped');
            }
        }
        if (on) {
            const it = dotList && dotList.querySelector('.pdb-item[data-did="' + did + '"]');
            if (it) {
                if (it.scrollIntoView) { try { it.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (err) {} }
                it.classList.add('is-ping');
                setTimeout(function () { it.classList.remove('is-ping'); }, 520);
            }
        }
    }

    function onStageUp(e) {
        if (rec) {
            // 别的手指抬起来不算这次结束
            if (e && rec.pid !== undefined && e.pointerId !== undefined && e.pointerId !== rec.pid) return;
            recordRec();
            hideTool();
            return;
        }
        if (toolPtr !== null) {
            if (!e || e.pointerId === undefined || e.pointerId === toolPtr) {
                hideTool();
                if (e && e.preventDefault) e.preventDefault();
                return;
            }
            return;
        }
        // 圆点上只是点了一下（没长按、没滑走）：露出下面那个删除小钮
        if (dotPress && !dotDrag) {
            const el = dotPress.el;
            clearDotPress();
            toggleDotTap(el);
            return;
        }
        clearDotPress();
        if (dotDrag) {
            if (dotDrag.el) { dotDrag.el.classList.remove('is-dragging'); }
            dotDrag = null;
            save();
            return;
        }
        if (!drag) return;
        drag = null;
        markDirty();
    }

    /* ── 预设 ── */
    function renderMenu() {
        menu.innerHTML = S.presets.map(p =>
            '<div class="ppm-row' + (p.id === S.presetId ? ' is-current' : '') + '" data-pid="' + p.id + '">' +
            '<span class="ppm-name">' + esc(p.name) + '</span>' +
            '<span class="ppm-count">' + p.items.length + '</span>' +
            '</div>'
        ).join('') +
            '<button type="button" class="ppm-new" id="ppm-new-btn">' + ICONS.plus + '<span>新建预设</span></button>';
    }

    function openMenu() {
        closeSetMenu();
        renderMenu();
        menu.classList.add('on');
        chip.classList.add('is-open');
    }

    function closeMenu() {
        menu.classList.remove('on');
        chip.classList.remove('is-open');
    }

    /* ── 右上角设置（液态玻璃下拉） ── */
    function openSetMenu() {
        closeDotBar();
        setMenu.classList.add('is-open');
        setBtn.classList.add('is-on');
    }

    function closeSetMenu() {
        if (!setMenu) return;
        setMenu.classList.remove('is-open');
        setBtn.classList.remove('is-on');
    }

    function isSetMenuOpen() { return !!setMenu && setMenu.classList.contains('is-open'); }

    function switchPreset(id) {
        if (id === S.presetId) { closeMenu(); return; }
        if (S.dirty) save();
        stashDotPos(S.presetId);
        S.presetId = id;
        applyDotPos(id);
        S.selected = null;
        S.move = false;
        closeMenu();
        render();
        if (chat) { chat.petPresetId = id; if (typeof saveData === 'function') saveData(); }
    }

    /* 新建预设：先要名字，再建 */
    let nameDialogOpen = false;
    function openNameDialog() {
        closeMenu();
        nameDialogOpen = true;
        nameInput.value = '';
        nameInput.placeholder = '预设 ' + (S.presets.length + 1);
        nameOv.classList.add('on');
        setTimeout(function () { try { nameInput.focus(); } catch (e) {} }, 60);
    }

    function closeNameDialog() {
        nameDialogOpen = false;
        nameOv.classList.remove('on');
    }

    function createPreset() {
        const name = (nameInput.value || '').trim() || ('预设 ' + (S.presets.length + 1));
        closeNameDialog();
        if (S.dirty) save();
        const p = { id: newId('ps_'), name: name, items: [] };
        S.presets.push(p);
        stashDotPos(S.presetId);
        S.presetId = p.id;
        applyDotPos(p.id);
        S.selected = null;
        S.move = false;
        render();
        save();
        renderMenu();
        renderManage();
    }

    function deletePreset(id) {
        if (S.presets.length <= 1) return;
        S.presets = S.presets.filter(p => p.id !== id);
        if (chat) {
            if (chat.petDotPos) delete chat.petDotPos[id];
            if (Array.isArray(chat.petPresets)) chat.petPresets = chat.petPresets.filter(p => p.id !== id);
        }
        if (S.presetId === id) S.presetId = S.presets[0].id;
        else stashDotPos(S.presetId);
        applyDotPos(S.presetId);
        S.selected = null;
        render();
        save();
        renderMenu();
        renderManage();
    }

    /* 预设管理：改名 + 删除 */
    function renderManage() {
        if (!manageList) return;
        manageList.innerHTML = S.presets.map(p =>
            '<div class="pm-row' + (p.id === S.presetId ? ' is-current' : '') + '" data-pid="' + p.id + '">' +
            '<button type="button" class="pm-name" data-rename="1">' + esc(p.name) + '</button>' +
            '<span class="pm-count">' + p.items.length + '</span>' +
            (S.presets.length > 1
                ? '<button type="button" class="pm-del" data-del="1">删除</button>'
                : '<span class="pm-del is-off">删除</span>') +
            '</div>'
        ).join('');
    }

    function openManage() {
        closeMenu();
        renderManage();
        manageOv.classList.add('on');
    }

    function closeManage() { manageOv.classList.remove('on'); }

    function startRenamePreset(id, nameEl) {
        const p = S.presets.find(x => x.id === id);
        if (!p || !nameEl || nameEl.querySelector('input')) return;
        lastRenameAt = Date.now();
        nameEl.innerHTML = '';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'ppm-name-input';
        input.value = p.name;
        input.maxLength = 16;
        nameEl.appendChild(input);
        input.focus();
        input.select();
        input.addEventListener('click', function (e) { e.stopPropagation(); });
        const commit = function () {
            p.name = input.value.trim() || p.name;
            save();
            render();
            renderMenu();
            renderManage();
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
            if (e.key === 'Escape') { input.value = p.name; input.blur(); }
        });
    }

    /* ── 照片库 ── */
    function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    function renderLib() {
        const card = libOv.querySelector('.plib-card');
        if (card) card.classList.toggle('is-edit', S.edit);
        editToggleBtn.textContent = S.edit ? '取消' : '编辑';
        libDelBtn.disabled = !S.picked.length;
        if (!S.photos.length) { grid.innerHTML = ''; return; }
        const list = items();
        grid.innerHTML = S.photos.map(p => {
            const on = list.some(l => l.pid === p.id);
            const picked = S.picked.indexOf(p.id) >= 0;
            return '<div class="plib-item' + (on ? ' is-on' : '') + (picked ? ' is-picked' : '') + '" data-pid="' + esc(p.id) + '">' +
                '<div class="plib-thumb"><img src="' + esc(srcOf(p)) + '" alt="">' +
                '<span class="plib-check">✓</span>' +
                '<span class="plib-on">✓</span></div>' +
                '<div class="plib-name" data-name="1">' + esc(p.name || '照片') +
                (S.edit ? '<span class="pn-pencil"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10-10a2.5 2.5 0 0 0-3.5-3.5L4.5 16.5 4 20z"/></svg></span>' : '') +
                '</div>' +
                '</div>';
        }).join('');
    }

    function setEdit(on) {
        S.edit = !!on;
        S.picked = [];
        renderLib();
    }

    function togglePick(pid) {
        const i = S.picked.indexOf(pid);
        if (i >= 0) S.picked.splice(i, 1); else S.picked.push(pid);
        renderLib();
    }

    function togglePlaced(pid) {
        const p = preset();
        if (!p) return;
        const i = p.items.findIndex(l => l.pid === pid);
        if (i >= 0) {
            p.items.splice(i, 1);
            if (S.selected === pid) S.selected = null;
        } else {
            const n = p.items.length;
            // 新贴上来的照片错开一点，别叠成一摞
            p.items.push({ pid: pid, x: [-78, 78, 0][n % 3], y: -(n % 2) * 18, scale: 1 });
        }
        markDirty();
        render();
        renderLib();
    }

    function startRenamePhoto(pid, nameEl) {
        if (!nameEl || nameEl.querySelector('input')) return;
        const p = S.photos.find(x => x.id === pid);
        if (!p) return;
        nameEl.innerHTML = '';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'plib-name-input';
        input.value = p.name || '';
        input.maxLength = 24;
        nameEl.appendChild(input);
        input.focus();
        input.select();
        input.addEventListener('click', function (e) { e.stopPropagation(); });
        const commit = function () {
            p.name = input.value.trim() || p.name || '照片';
            save();
            renderLib();
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
            if (e.key === 'Escape') { input.value = p.name || ''; input.blur(); }
        });
    }

    async function upload(file) {
        if (!file) return;
        const id = 'ph_' + Date.now();
        let mediaId = '', src = '';
        try {
            if (window.FrameMediaStore) {
                mediaId = 'pet_' + ((chat && chat.id) || 'tmp') + '_' + Date.now();
                await FrameMediaStore.put(mediaId, file);
            } else {
                src = await new Promise(function (resolve, reject) {
                    const fr = new FileReader();
                    fr.onload = function () { resolve(fr.result); };
                    fr.onerror = reject;
                    fr.readAsDataURL(file);
                });
            }
        } catch (e) {
            if (typeof showToast === 'function') showToast('照片没能读进来');
            return;
        }
        S.photos.push({ id: id, name: '照片 ' + (S.photos.length + 1), mediaId: mediaId, src: src });
        const p = preset();
        if (p) { p.items.push({ pid: id, x: 0, y: 0, scale: 1 }); markDirty(); }
        await resolveUrls();
        render();
        renderLib();
        const nameEl = grid.querySelector('.plib-item[data-pid="' + id + '"] [data-name]');
        if (nameEl) startRenamePhoto(id, nameEl);
    }

    function askDelete(pids) {
        const list = (Array.isArray(pids) ? pids : [pids]).filter(Boolean);
        if (!list.length) return;
        confirmKind = 'photo';
        confirmPid = list;
        confirmText.textContent = list.length > 1 ? '删除选中的 ' + list.length + ' 张照片？' : '删除这张照片？';
        confirmOv.classList.add('on');
    }

    function askDeletePreset(id) {
        if (S.presets.length <= 1) return;
        const p = S.presets.find(x => x.id === id);
        if (!p) return;
        confirmKind = 'preset';
        confirmPid = [id];
        confirmText.textContent = '删除预设「' + p.name + '」？';
        confirmOv.classList.add('on');
    }

    function askDeleteDot(id) {
        const d = dotById(id);
        if (!d) return;
        confirmKind = 'dot';
        confirmPid = [id];
        confirmText.textContent = '删除圆点「' + d.name + '」？';
        confirmOv.classList.add('on');
    }

    function deleteDot(id) {
        S.dots = S.dots.filter(d => d.id !== id);
        if (S.dotId === id) S.dotId = S.dots[0] ? S.dots[0].id : null;
        if (chat && chat.petDotPos && typeof chat.petDotPos === 'object') {
            Object.keys(chat.petDotPos).forEach(pid => { if (chat.petDotPos[pid]) delete chat.petDotPos[pid][id]; });
        }
        save();
        renderDotStage();
        renderDotBar();
    }

    function doConfirm() {
        if (confirmKind === 'exit') {
            confirmKind = 'photo';
            confirmPid = null;
            confirmOv.classList.remove('on');
            close();
            return;
        }
        if (confirmKind === 'preset') {
            const id = (confirmPid || [])[0];
            confirmPid = null;
            confirmOv.classList.remove('on');
            if (id) deletePreset(id);
            return;
        }
        if (confirmKind === 'dot') {
            const id = (confirmPid || [])[0];
            confirmPid = null;
            confirmOv.classList.remove('on');
            if (id) deleteDot(id);
            return;
        }
        if (confirmKind === 'tool') {
            const id = (confirmPid || [])[0];
            confirmPid = null;
            confirmOv.classList.remove('on');
            if (id) deleteTool(id);
            return;
        }
        doDelete();
    }

    async function doDelete() {
        const pids = confirmPid || [];
        confirmPid = null;
        confirmOv.classList.remove('on');
        if (!pids.length) return;
        const gone = [];
        pids.forEach(pid => {
            const i = S.photos.findIndex(p => p.id === pid);
            if (i < 0) return;
            gone.push(S.photos[i]);
            S.photos.splice(i, 1);
            S.presets.forEach(ps => { ps.items = ps.items.filter(l => l.pid !== pid); });
            if (S.selected === pid) S.selected = null;
        });
        S.picked = S.picked.filter(pid => pids.indexOf(pid) < 0);
        for (const p of gone) {
            if (window.FrameMediaStore && p.mediaId) { try { await FrameMediaStore.remove(p.mediaId); } catch (e) {} }
        }
        save();
        render();
        renderLib();
    }

    /* ── 构建 / 开关 ── */
    function build() {
        if (built && screen && screen.isConnected) return;
        const host = (document.getElementById('toy-screen') || {}).parentElement
            || document.querySelector('.phone-screen')
            || document.body;
        screen = document.createElement('div');
        screen.id = SCREEN_ID;
        screen.className = 'screen';
        screen.innerHTML = HTML;
        host.appendChild(screen);

        stage = screen.querySelector('#pet-stage');
        layer = screen.querySelector('#pet-layer');
        grid = screen.querySelector('#pet-photo-grid');
        editBar = screen.querySelector('#pet-edit-bar');
        editRange = screen.querySelector('#pet-edit-scale');
        fileInput = screen.querySelector('#pet-upload-input');
        confirmOv = screen.querySelector('#pet-confirm-overlay');
        libOv = screen.querySelector('#pet-library-overlay');
        editToggleBtn = screen.querySelector('#pet-edit-toggle');
        libDelBtn = screen.querySelector('#pet-lib-del');
        confirmText = screen.querySelector('#pc-text');
        chip = screen.querySelector('#pet-preset-chip');
        chipName = screen.querySelector('#pet-preset-name');
        saveBtn = screen.querySelector('#pet-preset-save');
        menu = screen.querySelector('#pet-preset-menu');
        manageOv = screen.querySelector('#pet-manage-overlay');
        manageList = screen.querySelector('#pet-manage-list');
        nameOv = screen.querySelector('#pet-name-overlay');
        nameInput = screen.querySelector('#pet-name-input');
        colorOv = screen.querySelector('#pet-color-overlay');
        colorWheel = screen.querySelector('#pet-color-wheel');
        colorDot = screen.querySelector('#pet-color-dot');
        colorLight = screen.querySelector('#pet-color-light');
        setMenu = screen.querySelector('#pet-set-menu');
        setBtn = screen.querySelector('#pet-settings-btn');
        dotLayer = screen.querySelector('#pet-dot-layer');
        dotBar = screen.querySelector('#pet-dot-bar');
        dotList = screen.querySelector('#pdb-list');
        dotBtn = screen.querySelector('#pet-dot-btn');
        timerBtn = screen.querySelector('#pet-timer-btn');
        timerTimeEl = screen.querySelector('#pet-timer-time');
        sendBtn = screen.querySelector('#pet-send-btn');
        gestOv = screen.querySelector('#pet-gesture-overlay');
        gestList = screen.querySelector('#pgd-list');
        gestPad = screen.querySelector('#pgd-pad');
        gestCanvas = screen.querySelector('#pgd-canvas');
        gestNameRow = screen.querySelector('#pgd-namerow');
        gestNameInput = screen.querySelector('#pgd-name');
        gestSaveBtn = screen.querySelector('#pgd-save');
        toolOv = screen.querySelector('#pet-tool-overlay');
        toolListEl = screen.querySelector('#ptl-list');
        toolCreateRow = screen.querySelector('#ptl-createrow');
        toolNameEl = screen.querySelector('#ptl-name');
        toolPreview = screen.querySelector('#ptl-preview');
        toolFile = screen.querySelector('#ptl-file');
        railEl = screen.querySelector('#pet-tool-rail');
        railList = screen.querySelector('#ptr-list');
        toolLayer = screen.querySelector('#pet-tool-layer');
        dotOv = screen.querySelector('#pet-dot-overlay');
        prevCore = screen.querySelector('#pdot-prev-core');
        prevHalo = screen.querySelector('#pdot-prev-halo');
        dotSizeEl = screen.querySelector('#pdot-size');
        dotRangeEl = screen.querySelector('#pdot-range');
        dotSwatches = screen.querySelector('#pdot-swatches');
        dotNameEl = screen.querySelector('#pdot-name');
        dotOkBtn = screen.querySelector('#pdot-ok');
        dotEditPop = screen.querySelector('#pdb-edit-pop');
        bindColor();

        screen.querySelector('#pet-back-btn').addEventListener('click', requestClose);
        chip.addEventListener('click', function (e) {
            e.stopPropagation();
            if (chipName.querySelector('input')) return;
            if (menu.classList.contains('on')) closeMenu(); else openMenu();
        });
        saveBtn.addEventListener('click', function () { save(); render(); });
        screen.querySelector('#pet-move-btn').addEventListener('click', function () {
            S.move = !S.move;
            if (!S.move) S.selected = null;
            render();
        });
        screen.querySelector('#pet-settings-btn').addEventListener('click', function (e) {
            e.stopPropagation();
            closeMenu();
            if (isSetMenuOpen()) closeSetMenu(); else openSetMenu();
        });
        setMenu.addEventListener('click', function (e) {
            e.stopPropagation();
            const item = e.target.closest('.psm__item');
            if (!item) return;
            const act = item.dataset.act;
            closeSetMenu();
            if (act === 'lib') openLib();
            else if (act === 'bg') openColor();
            else if (act === 'preset') openManage();
            else if (act === 'gesture') openGesture();
            else if (act === 'tool') openToolManage();
        });
        document.addEventListener('click', function () { if (isSetMenuOpen()) closeSetMenu(); });

        /* 手势管理弹窗 */
        gestPad.addEventListener('pointerdown', onPadDown);
        gestPad.addEventListener('pointermove', onPadMove);
        gestPad.addEventListener('pointerup', onPadUp);
        gestPad.addEventListener('pointercancel', onPadUp);
        gestPad.addEventListener('click', function (e) { e.stopPropagation(); });
        screen.querySelector('#pgd-clear').addEventListener('click', function (e) { e.stopPropagation(); clearGestPad(); });
        screen.querySelector('#pgd-ok').addEventListener('click', function (e) {
            e.stopPropagation();
            if (gestPath.length < 2) return;
            gestNameRow.classList.add('on');
            setTimeout(function () { try { gestNameInput.focus(); } catch (err) {} }, 60);
        });
        gestSaveBtn.addEventListener('click', function (e) { e.stopPropagation(); saveGesture(); });
        gestNameInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); saveGesture(); }
        });
        gestOv.addEventListener('click', function (e) { if (e.target === gestOv) closeGesture(); });

        /* 工具管理弹窗 */
        screen.querySelector('#ptl-new').addEventListener('click', function (e) {
            e.stopPropagation();
            if (toolStore().length >= MAX_TOOLS) return;
            showToolCreateRow();
        });
        screen.querySelector('#ptl-up').addEventListener('click', function (e) { e.stopPropagation(); pendingToolTid = null; toolFile.click(); });
        screen.querySelector('#ptl-ok').addEventListener('click', function (e) { e.stopPropagation(); createTool(); });
        screen.querySelector('#ptl-done').addEventListener('click', function (e) { e.stopPropagation(); closeToolManage(); });
        toolNameEl.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); createTool(); }
            if (e.key === 'Escape') { e.preventDefault(); hideToolCreateRow(); }
        });
        toolFile.addEventListener('change', function (e) {
            const f = e.target.files && e.target.files[0];
            e.target.value = '';
            if (f) pickToolImage(f, pendingToolTid);
        });
        toolListEl.addEventListener('click', function (e) {
            const row = e.target.closest('.ptl-row');
            if (!row) return;
            const tid = row.dataset.tid;
            if (e.target.closest('[data-del]')) { askDeleteTool(tid); return; }
            if (e.target.closest('[data-img]')) { pendingToolTid = tid; toolFile.click(); return; }
            if (e.target.closest('[data-rename]')) { startRenameTool(tid, e.target.closest('[data-rename]')); return; }
        });
        toolOv.addEventListener('click', function (e) { if (e.target === toolOv) closeToolManage(); });

        /* 计时中左侧工具栏（工具本身跟着手指走，这里只负责点选） */
        railEl.addEventListener('click', function (e) {
            e.stopPropagation();
            const item = e.target.closest('.ptr-item');
            if (item) { pickTool(item.dataset.tid); return; }
            if (e.target.closest('#ptr-toggle')) railEl.classList.toggle('is-open');
        });
        toolLayer.addEventListener('click', function (e) { e.stopPropagation(); });

        /* 圆点：右上「+」开底部标记条；条最左「+」新建 */
        timerBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            toggleTimer();
        });
        sendBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            sendRecords();
        });
        dotBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (isDotBarOpen()) closeDotBar(); else openDotBar();
        });
        screen.querySelector('#pdb-add').addEventListener('click', function (e) {
            e.stopPropagation();
            openDotDialog();
        });
        dotList.addEventListener('click', function (e) {
            const item = e.target.closest('.pdb-item');
            if (!item) return;
            // 刚长按弹过「编辑」的，别紧接着又切一次
            if (Date.now() - lastPdbLongPressAt < 700) return;
            selectDot(item.dataset.did);
        });
        /* 长按底部圆点 → 上方冒「编辑」 */
        dotList.addEventListener('pointerdown', function (e) {
            const item = e.target.closest('.pdb-item');
            if (!item) return;
            clearPdbPress();
            pdbPress = {
                el: item, sx: e.clientX, sy: e.clientY,
                timer: setTimeout(function () {
                    if (!pdbPress) return;
                    lastPdbLongPressAt = Date.now();
                    openDotEditPop(pdbPress.el);
                    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {} }
                    clearPdbPress();
                }, 460)
            };
        });
        dotList.addEventListener('pointermove', function (e) {
            if (!pdbPress) return;
            if (Math.abs(e.clientX - pdbPress.sx) > 8 || Math.abs(e.clientY - pdbPress.sy) > 8) clearPdbPress();
        });
        dotList.addEventListener('pointerup', clearPdbPress);
        dotList.addEventListener('pointercancel', clearPdbPress);
        dotEditPop.addEventListener('click', function (e) {
            e.stopPropagation();
            const id = dotEditPop.dataset.did;
            closeDotEditPop();
            if (id) openDotDialog(id);
        });
        dotSizeEl.addEventListener('input', syncDotPreview);
        dotRangeEl.addEventListener('input', syncDotPreview);
        dotSwatches.addEventListener('click', function (e) {
            const sw = e.target.closest('.pdot-sw');
            if (!sw) return;
            dotColor = sw.dataset.color;
            syncDotPreview();
        });
        screen.querySelector('#pdot-cancel').addEventListener('click', closeDotDialog);
        screen.querySelector('#pdot-ok').addEventListener('click', saveDot);
        dotOv.addEventListener('click', function (e) { if (e.target === dotOv) closeDotDialog(); });
        dotNameEl.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); saveDot(); }
            if (e.key === 'Escape') { e.preventDefault(); closeDotDialog(); }
        });
        screen.querySelector('#plib-done-btn').addEventListener('click', closeLib);
        libOv.addEventListener('click', function (e) { if (e.target === libOv) closeLib(); });

        menu.addEventListener('click', function (e) {
            e.stopPropagation();
            const row = e.target.closest('.ppm-row');
            if (e.target.closest('#ppm-new-btn')) { openNameDialog(); return; }
            if (row) switchPreset(row.dataset.pid);
        });

        /* 预设管理：改名 / 删除 */
        screen.querySelector('#pm-done-btn').addEventListener('click', closeManage);
        screen.querySelector('#pm-new-btn').addEventListener('click', function () { closeManage(); openNameDialog(); });
        manageOv.addEventListener('click', function (e) { if (e.target === manageOv) closeManage(); });
        manageList.addEventListener('click', function (e) {
            const row = e.target.closest('.pm-row');
            if (!row) return;
            const pid = row.dataset.pid;
            if (e.target.closest('[data-del]')) { askDeletePreset(pid); return; }
            if (e.target.closest('[data-rename]')) { startRenamePreset(pid, e.target.closest('[data-rename]')); return; }
            switchPreset(pid);
            renderManage();
        });

        /* 新建预设先取名字 */
        screen.querySelector('#pn-cancel').addEventListener('click', closeNameDialog);
        screen.querySelector('#pn-ok').addEventListener('click', createPreset);
        nameOv.addEventListener('click', function (e) { if (e.target === nameOv) closeNameDialog(); });
        nameInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); createPreset(); }
            if (e.key === 'Escape') { e.preventDefault(); closeNameDialog(); }
        });

        screen.querySelector('#pet-upload-btn').addEventListener('click', function () { fileInput.click(); });
        fileInput.addEventListener('change', function (e) {
            const f = e.target.files && e.target.files[0];
            e.target.value = '';
            if (f) upload(f);
        });

        editToggleBtn.addEventListener('click', function () { setEdit(!S.edit); });
        libDelBtn.addEventListener('click', function () {
            if (!S.picked.length) return;
            askDelete(S.picked.slice());
        });

        grid.addEventListener('click', function (e) {
            const item = e.target.closest('.plib-item');
            if (!item) return;
            const pid = item.dataset.pid;
            const nameEl = e.target.closest('[data-name]');
            if (e.target.closest('.plib-name-input')) return;
            if (nameEl) { e.stopPropagation(); startRenamePhoto(pid, nameEl); return; }
            if (S.edit) { togglePick(pid); return; }
            togglePlaced(pid);
        });

        editRange.addEventListener('input', function () {
            const l = items().find(x => x.pid === S.selected);
            if (!l) return;
            l.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(editRange.value) / 100));
            const el = layer.querySelector('.pet-item[data-pid="' + l.pid + '"]');
            if (el) applyItemTransform(el, l);
        });
        editRange.addEventListener('change', markDirty);
        screen.querySelector('#pet-edit-del').addEventListener('click', function () {
            const p = preset();
            if (!p || !S.selected) return;
            p.items = p.items.filter(l => l.pid !== S.selected);
            S.selected = null;
            markDirty();
            render();
            renderLib();
        });
        screen.querySelector('#pet-edit-done').addEventListener('click', function () {
            S.move = false; S.selected = null;
            render();
        });

        screen.querySelector('#pc-cancel').addEventListener('click', function () {
            confirmPid = null;
            confirmOv.classList.remove('on');
        });
        screen.querySelector('#pc-ok').addEventListener('click', doConfirm);
        confirmOv.addEventListener('click', function (e) {
            if (e.target === confirmOv) { confirmPid = null; confirmOv.classList.remove('on'); }
        });

        stage.addEventListener('pointerdown', onStageDown);
        stage.addEventListener('pointermove', onStageMove);
        stage.addEventListener('pointerup', onStageUp);
        stage.addEventListener('pointercancel', function (e) {
            // 系统把这一下打断了（来电/通知等）：已经摸到的照样记下来，别白白丢掉
            if (rec) {
                if (rec.pid === undefined || e.pointerId === undefined || e.pointerId === rec.pid) { recordRec(); hideTool(); }
                return;
            }
            drag = null;
            if (toolPtr !== null && (e.pointerId === undefined || e.pointerId === toolPtr)) hideTool();
        });
        dotLayer.addEventListener('click', function (e) {
            const btn = e.target.closest && e.target.closest('.pd-del');
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            const host = btn.closest('.pet-dot');
            if (host) askDeleteDot(host.dataset.did);
        });

        document.addEventListener('click', function (e) {
            if (!menu.classList.contains('on')) return;
            if (e.target.closest('#pet-preset-chip') || e.target.closest('#pet-preset-menu')) return;
            closeMenu();
        });

        built = true;
    }

    function openLib() { S.edit = false; S.picked = []; renderLib(); libOv.classList.add('on'); }
    function closeLib() { S.edit = false; S.picked = []; libOv.classList.remove('on'); }

    function applyBg() {
        const el = document.getElementById('pet-screen');
        if (!el) return;
        el.style.background = S.bg || '#fff';
        el.style.setProperty('--pet-bg', S.bg || '#ffffff');
    }

    function hsl(h, s, l) { return 'hsl(' + Math.round(h) + ' ' + Math.round(s) + '% ' + Math.round(l) + '%)'; }

    function paintDot() {
        if (!colorDot || !colorWheel) return;
        const w = colorWheel.clientWidth || 220;
        const r = w / 2 - 13;
        const h = parseFloat(colorWheel.dataset.hue || '0');
        const s = parseFloat(colorWheel.dataset.sat || '0');
        const rad = (h - 90) * Math.PI / 180;
        const d = r * (s / 100);
        colorDot.style.left = (w / 2 + Math.cos(rad) * d) + 'px';
        colorDot.style.top = (w / 2 + Math.sin(rad) * d) + 'px';
        colorDot.style.background = S.bg || '#fff';
    }

    function setFromPoint(px, py) {
        const rect = colorWheel.getBoundingClientRect();
        const w = rect.width;
        const cx = w / 2, cy = w / 2;
        const dx = px - cx, dy = py - cy;
        const R = w / 2 - 13;
        const dist = Math.min(R, Math.sqrt(dx * dx + dy * dy));
        let deg = Math.atan2(dy, dx) * 180 / Math.PI + 90;
        deg = (deg + 360) % 360;
        const sat = Math.round(dist / R * 100);
        const light = Number(colorLight.value) || 96;
        colorWheel.dataset.hue = deg;
        colorWheel.dataset.sat = sat;
        S.bg = hsl(deg, sat, light);
        applyBg();
        paintDot();
    }

    function openColor() {
        colorOv.classList.add('on');
        const cur = S.bg || '#ffffff';
        const m = cur.match(/hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/);
        if (m) {
            colorWheel.dataset.hue = m[1];
            colorWheel.dataset.sat = m[2];
            colorLight.value = Math.round(Number(m[3]));
        } else {
            colorWheel.dataset.hue = 0;
            colorWheel.dataset.sat = 0;
            colorLight.value = 96;
        }
        paintDot();
    }

    function closeColor() {
        colorOv.classList.remove('on');
        if (chat) save();
    }

    function bindColor() {
        let dragging = false;
        const move = ev => {
            if (!dragging) return;
            const p = ev.touches ? ev.touches[0] : ev;
            setFromPoint(p.clientX - colorWheel.getBoundingClientRect().left, p.clientY - colorWheel.getBoundingClientRect().top);
            ev.preventDefault();
        };
        const up = () => { dragging = false; };
        colorWheel.addEventListener('pointerdown', ev => {
            dragging = true;
            colorWheel.setPointerCapture && colorWheel.setPointerCapture(ev.pointerId);
            const r = colorWheel.getBoundingClientRect();
            setFromPoint(ev.clientX - r.left, ev.clientY - r.top);
        });
        colorWheel.addEventListener('pointermove', move);
        colorWheel.addEventListener('pointerup', up);
        colorWheel.addEventListener('pointercancel', up);
        colorLight.addEventListener('input', () => {
            const h = parseFloat(colorWheel.dataset.hue || '0');
            const s = parseFloat(colorWheel.dataset.sat || '0');
            S.bg = hsl(h, s, Number(colorLight.value) || 96);
            applyBg();
            paintDot();
        });
        document.getElementById('pco-reset').addEventListener('click', () => {
            S.bg = '#000000';
            colorWheel.dataset.hue = 0;
            colorWheel.dataset.sat = 0;
            colorLight.value = 70;
            applyBg();
            paintDot();
        });
        document.getElementById('pco-done').addEventListener('click', closeColor);
        colorOv.addEventListener('click', ev => { if (ev.target === colorOv) closeColor(); });
    }

    async function open() {
        build();
        load();
        await resolveUrls();
        closeMenu();
        closeSetMenu();
        closeManage();
        closeNameDialog();
        closeGesture();
        closeToolManage();
        resetTimer();
        render();
        renderLib();
        renderDotStage();
        renderDotBar();
        applyBg();
        if (window.PetFx) { PetFx.attach(stage); PetFx.clearTrail(); }
        if (typeof switchScreen === 'function') switchScreen(SCREEN_ID);
    }


    /* 返回键：这轮操作还没发送时先确认一下，别误触就直接清空 */
    function requestClose() {
        if (T.records.length) {
            confirmKind = 'exit';
            confirmPid = null;
            confirmText.textContent = '这轮操作还没发送，确定退出？';
            confirmOv.classList.add('on');
            return;
        }
        close();
    }

    function close() {
        closeLib();
        closeMenu();
        closeSetMenu();
        closeDotBar();
        resetTimer();
        closeDotDialog();
        closeManage();
        closeNameDialog();
        if (colorOv) colorOv.classList.remove('on');
        closeGesture();
        closeToolManage();
        confirmOv.classList.remove('on');
        if (S.dirty) save();
        S.move = false;
        S.selected = null;
        if (typeof switchScreen === 'function') switchScreen('chat-room-screen');
    }

    window.PetStage = {
        open: open,
        close: close,
        upload: upload,
        openLib: openLib,
        openMenu: openMenu,
        openManage: openManage,
        openGesture: openGesture,
        openToolManage: openToolManage,
        openNameDialog: openNameDialog,
        openColor: openColor,
        openDotBar: openDotBar,
        openDotDialog: openDotDialog,
        save: function () { save(); render(); },
        getState: function () {
            return {
                photos: S.photos.map(p => ({ id: p.id, name: p.name, mediaId: p.mediaId })),
                presets: S.presets.map(p => ({ id: p.id, name: p.name, items: p.items.map(l => ({ pid: l.pid, x: l.x, y: l.y, scale: l.scale })) })),
                presetId: S.presetId,
                move: S.move, selected: S.selected, dirty: S.dirty, bg: S.bg,
                dots: S.dots.map(d => ({ id: d.id, name: d.name, size: d.size, range: d.range, color: d.color, x: d.x || 0, y: d.y || 0 })),
                dotId: S.dotId,
                timer: { running: T.running, seconds: timerSeconds() },
                records: (T.records || []).map(r => ({ dotId: r.dotId, dot: r.dot, gestureId: r.gestureId, gesture: r.gesture, deep: !!r.deep, toolId: r.toolId || '', tool: r.tool || '' })),
                gestures: (window.db && Array.isArray(db.petGestures)) ? db.petGestures.map(g => ({ id: g.id, name: g.name, kind: g.kind })) : [],
                tools: toolStore().map(t => ({ id: t.id, name: t.name, hasImg: !!t.img })),
                activeToolId: S.toolId
            };
        }
    };
})();
