/* ============================================================
   A 模式 · 侧栏主题「蓝眼泪」
   - 抽屉底部「切换模式」左边加一个「侧栏主题」按钮
   - 打开后抽屉里铺夜潮蓝眼泪（海面发光浪沿 + 荧光微粒），菜单卡片透明浮在上面
   - 抽屉右上角出现调节按钮，点开是可在页面上拖动的小弹窗：
     顶部 4 个分区（颜色 / 浪花 / 海岸线 / 微粒）切换，内容上下滑动调参，带重置
   背景组件在 js/lib/blue-tears/blue-tears.js（取自 xin-chao-Blue-Tears，非商用许可）
   ============================================================ */
(function () {
    'use strict';

    const KEY = 'a_drawer_blue_tears_v1';
    const POPKEY = 'a_drawer_blue_tears_pop_v1';
    const DEFAULTS = {
        on: false,
        hue: 0, sat: 1, light: 1,
        glow: 1, foam: 1, spark: 1, sea: 1, beach: 1, span: 1, speed: 1,
        shore: 0, slant: 0.26, curve: 1,
        density: 1, size: 1, pBright: 1, pSpeed: 1,
    };
    const FIELDS = {
        hue: [-60, 60, 0], sat: [0.3, 1.8, 1], light: [0.4, 1.8, 1],
        glow: [0.4, 2.2, 1], foam: [0.2, 2, 1], spark: [0.2, 2, 1], sea: [0.3, 1.8, 1],
        beach: [0.2, 2, 1], span: [0.6, 1.8, 1], speed: [0.25, 2.2, 1],
        shore: [-0.18, 0.18, 0], slant: [0.08, 0.42, 0.26], curve: [0, 1.6, 1],
        density: [0.2, 2, 1], size: [0.4, 2.2, 1], pBright: [0.3, 2, 1], pSpeed: [0.2, 2.2, 1],
    };
    const pct = v => Math.round(v * 100) + '%';
    const TABS = [
        { id: 'color', label: '颜色', presets: true, rows: [
            { key: 'hue', id: 'btHue', label: '色相', min: -60, max: 60, step: 1, fmt: v => (v > 0 ? '+' : '') + Math.round(v) + '°' },
            { key: 'sat', id: 'btSat', label: '饱和', min: 0.3, max: 1.8, step: 0.05, fmt: pct },
            { key: 'light', id: 'btLight', label: '亮度', min: 0.4, max: 1.8, step: 0.05, fmt: pct },
        ] },
        { id: 'wave', label: '浪花', rows: [
            { key: 'glow', id: 'btGlow', label: '发光', min: 0.4, max: 2.2, step: 0.05, fmt: pct },
            { key: 'foam', id: 'btFoam', label: '浪沿', min: 0.2, max: 2, step: 0.05, fmt: pct },
            { key: 'spark', id: 'btSpark', label: '火花', min: 0.2, max: 2, step: 0.05, fmt: pct },
            { key: 'sea', id: 'btSea', label: '海水', min: 0.3, max: 1.8, step: 0.05, fmt: pct },
            { key: 'beach', id: 'btBeach', label: '沙滩', min: 0.2, max: 2, step: 0.05, fmt: pct },
            { key: 'span', id: 'btSpan', label: '浪宽', min: 0.6, max: 1.8, step: 0.05, fmt: pct },
            { key: 'speed', id: 'btSpeed', label: '浪速', min: 0.25, max: 2.2, step: 0.05, fmt: pct },
        ] },
        { id: 'coast', label: '海岸线', rows: [
            { key: 'shore', id: 'btShore', label: '位置', min: -0.18, max: 0.18, step: 0.01, fmt: v => Math.abs(v) < 0.005 ? '居中' : (v > 0 ? '右' : '左') + Math.round(Math.abs(v) * 100) + '%' },
            { key: 'slant', id: 'btSlant', label: '倾斜', min: 0.08, max: 0.42, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
            { key: 'curve', id: 'btCurve', label: '弯曲', min: 0, max: 1.6, step: 0.05, fmt: pct },
        ] },
        { id: 'spark', label: '微粒', rows: [
            { key: 'density', id: 'btDensity', label: '数量', min: 0.2, max: 2, step: 0.05, fmt: pct },
            { key: 'size', id: 'btSize', label: '大小', min: 0.4, max: 2.2, step: 0.05, fmt: pct },
            { key: 'pBright', id: 'btPBright', label: '亮度', min: 0.3, max: 2, step: 0.05, fmt: pct },
            { key: 'pSpeed', id: 'btPSpeed', label: '流速', min: 0.2, max: 2.2, step: 0.05, fmt: pct },
        ] },
    ];
    const ROWS = TABS.flatMap(t => t.rows);

    let cfg = null;
    let sceneApi = null;
    let mountedScene = null;
    let observer = null;
    let popEl = null;
    let popPos = null;
    let drag = null;
    let activeTab = 'color';
    const boundWraps = new WeakSet();

    function clamp(v, a, b, fb) { v = +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : fb; }
    function load() {
        if (cfg) return cfg;
        let v = null;
        try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { v = null; }
        const stored = v && typeof v === 'object' ? v : {};
        cfg = { on: stored.on === true };
        Object.keys(FIELDS).forEach(k => {
            const [min, max, fb] = FIELDS[k];
            cfg[k] = clamp(stored[k] != null ? stored[k] : fb, min, max, fb);
        });
        return cfg;
    }
    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(load())); } catch (e) { /* ignore */ }
    }

    function sliderHtml(r) {
        return '<label class="ad-bt-slider"><span class="ad-bt-lab">' + r.label + '</span>' +
            '<input type="range" id="' + r.id + '" class="ad-bt-range" min="' + r.min + '" max="' + r.max + '" step="' + r.step + '">' +
            '<span class="ad-bt-val" id="' + r.id + 'Val"></span></label>';
    }
    function popupHtml() {
        const presets = '<div class="btp-presets">' +
            '<button type="button" data-bt-hue="0"><i style="background:#39c9ff"></i>经典</button>' +
            '<button type="button" data-bt-hue="-30"><i style="background:#52f0e4"></i>冰青</button>' +
            '<button type="button" data-bt-hue="34"><i style="background:#9b8cff"></i>极光紫</button>' +
            '</div>';
        return '<div class="btp-head" id="btpHead">' +
                '<span class="btp-grip" aria-hidden="true"></span>' +
                '<div class="btp-title">蓝眼泪</div>' +
                '<button type="button" class="btp-reset" id="ad-bt-reset">重置</button>' +
                '<button type="button" class="btp-close" id="ad-bt-close" aria-label="关闭">×</button>' +
            '</div>' +
            '<div class="btp-tabs" role="tablist">' +
                TABS.map(t => '<button type="button" role="tab" class="btp-tab' + (t.id === activeTab ? ' on' : '') + '" data-btp-tab="' + t.id + '" aria-selected="' + (t.id === activeTab) + '">' + t.label + '</button>').join('') +
            '</div>' +
            '<div class="btp-body" id="btpBody">' +
                TABS.map(t => '<div class="btp-pane' + (t.id === activeTab ? ' on' : '') + '" data-btp-pane="' + t.id + '" role="tabpanel">' +
                    (t.presets ? presets : '') + t.rows.map(sliderHtml).join('') + '</div>').join('') +
            '</div>';
    }

    function loadPopPos() {
        if (popPos) return popPos;
        try {
            const v = JSON.parse(localStorage.getItem(POPKEY) || 'null');
            if (v && isFinite(v.left) && isFinite(v.top)) popPos = { left: +v.left, top: +v.top };
        } catch (e) { /* ignore */ }
        return popPos;
    }
    function savePopPos() {
        if (!popPos) return;
        try { localStorage.setItem(POPKEY, JSON.stringify(popPos)); } catch (e) { /* ignore */ }
    }
    function clampPos(left, top) {
        if (!popEl) return { left: 8, top: 8 };
        const w = popEl.offsetWidth || 236, h = popEl.offsetHeight || 320;
        const vw = window.innerWidth || document.documentElement.clientWidth || 390;
        const vh = window.innerHeight || document.documentElement.clientHeight || 844;
        const maxX = Math.max(8, vw - w - 8), maxY = Math.max(8, vh - h - 8);
        return {
            left: Math.min(Math.max(8, left), maxX),
            top: Math.min(Math.max(8, top), maxY),
        };
    }
    function placePopup() {
        if (!popEl || !popEl.classList.contains('open')) return;
        const w = popEl.offsetWidth || 236, h = popEl.offsetHeight || 320;
        const vw = window.innerWidth || document.documentElement.clientWidth || 390;
        const vh = window.innerHeight || document.documentElement.clientHeight || 844;
        let target = loadPopPos();
        if (!target) {
            const drawer = document.getElementById('a-drawer');
            const dr = drawer ? drawer.getBoundingClientRect() : null;
            let left = dr ? dr.right + 14 : vw - w - 12;
            let top = dr ? dr.top + 64 : 48;
            if (left + w + 8 > vw) left = vw - w - 10;
            target = { left, top };
        }
        const c = clampPos(target.left, target.top);
        popEl.style.left = c.left + 'px';
        popEl.style.top = c.top + 'px';
    }

    function bindDrag(pop) {
        const head = pop.querySelector('#btpHead');
        if (!head) return;
        head.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            if (e.button !== undefined && e.button !== 0) return;
            const r = pop.getBoundingClientRect();
            drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
            pop.classList.add('dragging');
            try { head.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            e.preventDefault();
        });
        head.addEventListener('pointermove', (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            const c = clampPos(e.clientX - drag.dx, e.clientY - drag.dy);
            pop.style.left = c.left + 'px';
            pop.style.top = c.top + 'px';
            popPos = { left: c.left, top: c.top };
        });
        const end = (e) => {
            if (drag && e.pointerId === drag.id) {
                drag = null;
                pop.classList.remove('dragging');
                if (popPos) savePopPos();
            }
        };
        head.addEventListener('pointerup', end);
        head.addEventListener('pointercancel', end);
        head.addEventListener('lostpointercapture', () => {
            if (drag) { drag = null; pop.classList.remove('dragging'); if (popPos) savePopPos(); }
        });
    }

    function ensureScene(wrap) {
        if (wrap.querySelector('#ad-bt-scene')) return;
        const scene = document.createElement('div');
        scene.id = 'ad-bt-scene';
        scene.className = 'ad-bt-scene';
        scene.setAttribute('aria-hidden', 'true');
        const drawer = wrap.querySelector('.a-drawer');
        if (drawer && drawer.parentNode === wrap) wrap.insertBefore(scene, drawer);
        else wrap.prepend(scene);
    }

    function ensurePopup(wrap) {
        if (popEl && wrap.contains(popEl)) return;
        const old = wrap.querySelector('#ad-bt-pop');
        if (old) old.remove();
        const pop = document.createElement('div');
        pop.id = 'ad-bt-pop';
        pop.className = 'ad-bt-pop';
        pop.setAttribute('role', 'dialog');
        pop.setAttribute('aria-label', '蓝眼泪调节');
        pop.setAttribute('aria-hidden', 'true');
        pop.innerHTML = popupHtml();
        wrap.appendChild(pop);
        popEl = pop;
        pop.addEventListener('click', (e) => e.stopPropagation());
        pop.querySelector('#ad-bt-close').addEventListener('click', closePopup);
        pop.querySelector('#ad-bt-reset').addEventListener('click', resetAll);
        pop.querySelectorAll('[data-btp-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.btpTab)));
        pop.querySelectorAll('[data-bt-hue]').forEach(b => b.addEventListener('click', () => {
            load().hue = clamp(b.dataset.btHue, -60, 60, 0);
            save(); applyOptions(); updateControls(document.getElementById('a-drawer-wrap'));
        }));
        ROWS.forEach(r => {
            const el = pop.querySelector('#' + r.id);
            if (!el) return;
            el.addEventListener('input', () => {
                const c = load(), [min, max, fb] = FIELDS[r.key];
                c[r.key] = clamp(el.value, min, max, fb);
                save(); applyOptions();
                const val = pop.querySelector('#' + r.id + 'Val');
                if (val) val.textContent = r.fmt(c[r.key]);
                if (r.key === 'hue') {
                    pop.querySelectorAll('[data-bt-hue]').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.btHue - c.hue) < 1));
                }
            });
        });
        bindDrag(pop);
        const scrim = wrap.querySelector('#a-drawer-scrim');
        if (scrim && !scrim.dataset.btBound) {
            scrim.dataset.btBound = '1';
            scrim.addEventListener('click', (e) => {
                if (popEl && popEl.classList.contains('open')) {
                    e.stopPropagation();
                    e.preventDefault();
                    closePopup();
                }
            }, true);
        }
    }

    function switchTab(id) {
        activeTab = TABS.some(t => t.id === id) ? id : 'color';
        if (!popEl) return;
        popEl.querySelectorAll('[data-btp-tab]').forEach(b => {
            const on = b.dataset.btpTab === activeTab;
            b.classList.toggle('on', on);
            b.setAttribute('aria-selected', String(on));
        });
        popEl.querySelectorAll('[data-btp-pane]').forEach(p => p.classList.toggle('on', p.dataset.btpPane === activeTab));
        const body = popEl.querySelector('#btpBody');
        if (body) body.scrollTop = 0;
        if (popEl.classList.contains('open')) {
            const r = popEl.getBoundingClientRect();
            const c = clampPos(r.left, r.top);
            popEl.style.left = c.left + 'px';
            popEl.style.top = c.top + 'px';
        }
    }

    function updateControls(wrap) {
        if (!wrap) return;
        const c = load();
        ROWS.forEach(r => {
            const el = wrap.querySelector('#' + r.id), val = wrap.querySelector('#' + r.id + 'Val');
            if (el) el.value = c[r.key];
            if (val) val.textContent = r.fmt(c[r.key]);
        });
        wrap.querySelectorAll('[data-bt-hue]').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.btHue - c.hue) < 1));
    }

    function openPopup() {
        if (!popEl) return;
        popEl.classList.add('open');
        popEl.setAttribute('aria-hidden', 'false');
        switchTab(activeTab);
        updateControls(document.getElementById('a-drawer-wrap'));
        placePopup();
    }
    function closePopup() {
        if (!popEl) return;
        popEl.classList.remove('open', 'dragging');
        popEl.setAttribute('aria-hidden', 'true');
        drag = null;
    }
    function resetAll() {
        const c = load();
        Object.keys(FIELDS).forEach(k => { c[k] = DEFAULTS[k]; });
        save();
        applyOptions();
        updateControls(document.getElementById('a-drawer-wrap'));
    }

    function applyOptions() {
        if (!sceneApi || !sceneApi.setOptions) return;
        const c = load(), o = {};
        Object.keys(FIELDS).forEach(k => { o[k] = c[k]; });
        sceneApi.setOptions(o);
    }

    function startScene(wrap) {
        const scene = wrap.querySelector('#ad-bt-scene');
        if (!scene) return;
        const c = load();
        if (sceneApi && mountedScene !== scene) {
            if (sceneApi.destroy) sceneApi.destroy();
            sceneApi = null; mountedScene = null;
        }
        if (!sceneApi) {
            if (!(window.BlueTearsLib && typeof window.BlueTearsLib.mount === 'function')) return;
            sceneApi = window.BlueTearsLib.mount(scene, Object.assign({}, c, { active: true }));
            mountedScene = scene;
            if (sceneApi && sceneApi.ok === false) { sceneApi = null; mountedScene = null; }
        } else if (sceneApi.setActive) {
            applyOptions();
            sceneApi.setActive(true);
        }
    }
    function stopScene() {
        if (sceneApi && sceneApi.setActive) sceneApi.setActive(false);
    }

    function sync() {
        const wrap = document.getElementById('a-drawer-wrap');
        if (!wrap) return;
        const c = load();
        wrap.classList.toggle('bt-on', !!c.on);
        const btn = wrap.querySelector('#ad-theme');
        if (btn) btn.setAttribute('aria-pressed', String(!!c.on));
        updateControls(wrap);
        if (!c.on) {
            stopScene();
            closePopup();
            return;
        }
        if (wrap.classList.contains('open')) startScene(wrap);
        else stopScene();
    }

    function toggleTheme() {
        const c = load();
        c.on = !c.on;
        save();
        sync();
    }

    function attach(wrap) {
        if (!wrap || boundWraps.has(wrap)) { sync(); return; }
        boundWraps.add(wrap);
        ensureScene(wrap);
        ensurePopup(wrap);
        const themeBtn = wrap.querySelector('#ad-theme');
        if (themeBtn) themeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleTheme();
        });
        const setBtn = wrap.querySelector('#ad-bt-set');
        if (setBtn) setBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (popEl && popEl.classList.contains('open')) closePopup(); else openPopup();
        });
        if (typeof MutationObserver !== 'undefined') {
            if (observer) observer.disconnect();
            observer = new MutationObserver(() => {
                const c = load();
                if (wrap.classList.contains('open') && c.on) startScene(wrap);
                else {
                    stopScene();
                    if (!wrap.classList.contains('open')) closePopup();
                }
            });
            observer.observe(wrap, { attributes: true, attributeFilter: ['class'] });
        }
        sync();
    }

    window.addEventListener('resize', () => {
        if (!popEl || !popEl.classList.contains('open')) return;
        const r = popEl.getBoundingClientRect();
        const c = clampPos(r.left, r.top);
        popEl.style.left = c.left + 'px';
        popEl.style.top = c.top + 'px';
    });

    window.BlueTearsSidebar = {
        attach, sync, toggle: toggleTheme,
        openPanel: openPopup, closePanel: closePopup,
        openPopup, closePopup, reset: resetAll,
        cfg: load,
        get scene() { return sceneApi; },
    };
})();