/* 纸团设置（美化 App → 个性化 → 纸团设置）
   参数面板参照 React Bits PaperCrumple 的 Customize：折叠 / 质感 / 光照与动画。
   点击标题展开，上面是实时预览（点纸团可摊开/揉回），下面所有参数改动会即时保存并应用。
   数据存 localStorage.miePaperCrumple，由 js/lib/crumple_paper.js 读取。 */
(function () {
    'use strict';

    const STYLE_ID = 'paper-settings-style';
    const PREVIEW_TEXT = '傍晚的风很轻，我把想对你说的话写满了一整张纸。路过街角那家花店的时候，忽然想起你上次说喜欢白色的花，于是我停下来挑了一小束，老板细心地用牛皮纸包好，还系了一根浅色的丝带。回家的路上下起了很细的雨，我把花护在怀里，走得比平时快了一点。晚上如果有空，就出来走走吧，我在老地方等你，不见不散。今天也要记得好好吃饭，别让我担心呀。最近天冷了，记得多穿一件外套，睡前别再看手机到太晚。窗台上的绿萝又长出了两片新叶，你送我的那只马克杯我每天都在用。其实我一直想告诉你，认识你之后，很多原本普通的日子都变得值得期待了。纸短情长，字写得有点乱，你可要一字一句慢慢看完。';

    const ROWS = {
        amount: { label: '揉皱程度', min: .35, max: 1, step: .01, fmt: v => Number(v).toFixed(2), geo: true },
        creaseStrength: { label: '折痕残留', min: 0, max: 1, step: .01, fmt: v => Number(v).toFixed(2) },
        foldCount: { label: '折痕密度', min: 3, max: 16, step: 1, fmt: v => String(Math.round(v)), geo: true },
        sharpness: { label: '折痕锐度', min: 0, max: 1, step: .01, fmt: v => Number(v).toFixed(2), geo: true },
        depth: { label: '褶皱深度', min: 0, max: 2, step: .05, fmt: v => Number(v).toFixed(2), geo: true },
        seed: { label: '折叠种子', min: 0, max: 99, step: 1, fmt: v => String(Math.round(v)), geo: true },
        detail: { label: '网格细节', min: 32, max: 96, step: 4, fmt: v => String(Math.round(v)), geo: true },
        grain: { label: '纸面纹理', min: 0, max: 1, step: .01, fmt: v => Number(v).toFixed(2) },
        roughness: { label: '粗糙度', min: 0, max: 1, step: .01, fmt: v => Number(v).toFixed(2) },
        rotation: { label: '旋转角度', min: -45, max: 45, step: 1, fmt: v => Math.round(v) + '°' },
        lightStrength: { label: '光照强度', min: 0, max: 4, step: .1, fmt: v => Number(v).toFixed(1) },
        lightAngle: { label: '光照角度', min: -180, max: 180, step: 1, fmt: v => Math.round(v) + '°' },
        shadowOpacity: { label: '阴影强度', min: 0, max: .7, step: .01, fmt: v => Number(v).toFixed(2) },
        releaseDuration: { label: '展开时长', min: .2, max: 1.2, step: .05, fmt: v => Number(v).toFixed(2) + 's' }
    };
    const GROUPS = [
        { title: '折叠', keys: ['amount', 'creaseStrength', 'foldCount', 'sharpness', 'depth', 'seed', 'detail'] },
        { title: '质感', keys: ['grain', 'roughness', 'backColor', 'rotation'] },
        { title: '光照与动画', keys: ['lightStrength', 'lightAngle', 'shadow', 'shadowOpacity', 'releaseDuration'] }
    ];

    function cp() { return window.CrumplePaper || null; }
    function getSettings() {
        const c = cp();
        return c && c.getSettings ? c.getSettings() : {};
    }
    function defaults() {
        const c = cp();
        return c && c.defaults ? c.defaults : {};
    }
    function rangePct(key, value) {
        const r = ROWS[key];
        if (!r) return 0;
        const p = (Number(value) - r.min) / (r.max - r.min);
        return Math.round(Math.max(0, Math.min(1, p)) * 1000) / 10;
    }

    function injectStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const css = `
        #paper-settings-group .ps-panel{margin:0 15px 12px;padding:12px 12px 10px;gap:10px;}
        #paper-settings-group .ps-preview-wrap{position:relative;height:236px;border-radius:16px;overflow:hidden;
            background:radial-gradient(120% 100% at 30% 16%,#cbc3b6 0%,#b3aa9c 56%,#938b80 100%);
            box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -16px 28px rgba(70,60,48,.12);}
        #paper-settings-group .ps-preview-host{position:absolute;inset:0;cursor:pointer;-webkit-tap-highlight-color:transparent;}
        #paper-settings-group .ps-preview-hint{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);z-index:3;white-space:nowrap;pointer-events:none;
            padding:3px 10px;border-radius:999px;background:rgba(56,48,38,.42);color:rgba(255,255,255,.93);
            font-size:calc(10px * var(--app-font-scale,1));letter-spacing:.4px;line-height:1.5;}
        #paper-settings-group .cp-preview{position:absolute;inset:0;}
        #paper-settings-group .cp-preview-stage{position:absolute;inset:0;}
        #paper-settings-group .cp-preview-shadow,#paper-settings-group .cp-preview-gl{position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;}
        #paper-settings-group .ps-sec-title{font-size:calc(11px * var(--app-font-scale,1));color:#999;letter-spacing:.6px;margin:4px 2px -2px;}
        #paper-settings-group .ps-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:32px;}
        #paper-settings-group .ps-label{font-size:calc(13.5px * var(--app-font-scale,1));color:#333;white-space:nowrap;}
        #paper-settings-group .ps-ctl{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:0 0 auto;}
        #paper-settings-group .ps-range{-webkit-appearance:none;appearance:none;width:116px;height:22px;margin:0;padding:0;background:transparent;cursor:pointer;accent-color:#000;}
        #paper-settings-group .ps-range::-webkit-slider-runnable-track{height:4px;border-radius:2px;
            background:linear-gradient(90deg,#111 0,#111 var(--ps-p,50%),#dcdcdc var(--ps-p,50%),#dcdcdc 100%);}
        #paper-settings-group .ps-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:16px;height:16px;border-radius:50%;margin-top:-6px;
            background:#fff;border:1px solid rgba(0,0,0,.14);box-shadow:0 1px 4px rgba(0,0,0,.22);}
        #paper-settings-group .ps-range::-moz-range-track{height:4px;border-radius:2px;background:#e2e2e2;}
        #paper-settings-group .ps-range::-moz-range-progress{height:4px;border-radius:2px;background:#111;}
        #paper-settings-group .ps-range::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#fff;border:1px solid rgba(0,0,0,.14);box-shadow:0 1px 4px rgba(0,0,0,.22);}
        #paper-settings-group .ps-val{font-size:calc(12px * var(--app-font-scale,1));color:#888;min-width:40px;text-align:right;font-variant-numeric:tabular-nums;}
        #paper-settings-group .ps-color{width:42px;height:26px;border:none;background:none;padding:0;cursor:pointer;}
        #paper-settings-group .ps-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:6px;border-top:1px solid rgba(0,0,0,.05);}
        #paper-settings-group .ps-tip{font-size:calc(10.5px * var(--app-font-scale,1));color:#aaa;line-height:1.4;}
        #paper-settings-group .ps-reset{border:none;background:rgba(0,0,0,.06);color:#333;border-radius:999px;
            padding:6px 12px;font-size:calc(12px * var(--app-font-scale,1));cursor:pointer;flex:0 0 auto;-webkit-tap-highlight-color:transparent;}
        #paper-settings-group .ps-reset:active{background:rgba(0,0,0,.12);}
        `;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = css;
        document.head.appendChild(style);
    }

    function rowHTML(key) {
        const s = getSettings();
        if (key === 'backColor') {
            return '<div class="ps-row" data-key="backColor">' +
                '<span class="ps-label">背面颜色</span>' +
                '<div class="ps-ctl"><input type="color" class="ps-color" id="ps-back-color" value="' + (s.backColor || '#f4f0e8') + '" aria-label="背面颜色"></div>' +
            '</div>';
        }
        if (key === 'shadow') {
            return '<div class="ps-row" data-key="shadow">' +
                '<span class="ps-label">阴影</span>' +
                '<div class="ps-ctl"><label class="a-mode-switch" onclick="event.stopPropagation();">' +
                    '<input type="checkbox" id="ps-shadow"' + (s.shadow !== false ? ' checked' : '') + '>' +
                    '<span class="a-mode-switch-slider"></span>' +
                '</label></div>' +
            '</div>';
        }
        const r = ROWS[key];
        const v = Number.isFinite(Number(s[key])) ? Number(s[key]) : Number(defaults()[key] || 0);
        const pct = rangePct(key, v);
        return '<div class="ps-row" data-key="' + key + '">' +
            '<span class="ps-label">' + r.label + '</span>' +
            '<div class="ps-ctl">' +
                '<input type="range" class="ps-range lgr-skip" data-key="' + key + '" min="' + r.min + '" max="' + r.max + '" step="' + r.step + '" value="' + v + '" style="--ps-p:' + pct + '%" aria-label="' + r.label + '">' +
                '<span class="ps-val" data-val="' + key + '">' + r.fmt(v) + '</span>' +
            '</div>' +
        '</div>';
    }

    function panelHTML() {
        let rows = '';
        for (const g of GROUPS) {
            rows += '<div class="ps-sec-title">' + g.title + '</div>' + g.keys.map(rowHTML).join('');
        }
        return rows +
            '<div class="ps-foot"><span class="ps-tip">改动自动保存，聊天里的纸团会跟着变</span>' +
            '<button type="button" class="ps-reset" id="paper-settings-reset">恢复默认</button></div>';
    }

    function renderSettings(container) {
        if (!container || document.getElementById('paper-settings-group')) return;
        injectStyle();
        const group = document.createElement('div');
        group.id = 'paper-settings-group';
        group.innerHTML =
            '<div class="kkt-item" id="paper-settings-toggle" style="cursor:pointer;">' +
                '<div class="kkt-item-content"><div class="kkt-item-title">纸团设置</div></div>' +
                '<span class="kkt-arrow" id="paper-settings-arrow" style="transition:transform .2s ease;">›</span>' +
            '</div>' +
            '<div class="island-cfg ps-panel" id="paper-settings-panel" style="display:none;">' +
                '<div class="ps-preview-wrap">' +
                    '<div id="paper-preview" class="ps-preview-host"></div>' +
                    '<span class="ps-preview-hint" id="paper-preview-hint">点纸团可摊开预览</span>' +
                '</div>' +
                panelHTML() +
            '</div>';
        container.appendChild(group);

        const toggle = group.querySelector('#paper-settings-toggle');
        const arrow = group.querySelector('#paper-settings-arrow');
        const panel = group.querySelector('#paper-settings-panel');
        const previewHost = group.querySelector('#paper-preview');
        const previewHint = group.querySelector('#paper-preview-hint');
        let expanded = false;
        let preview = null;
        let pendingGeo = 0;

        toggle.style.borderBottom = 'none';

        function ensurePreview() {
            if (preview || !cp() || !cp().mountPreview) return;
            preview = cp().mountPreview(previewHost, {
                text: PREVIEW_TEXT,
                style: 'note',
                settings: getSettings(),
                onToggle: function (flat) {
                    previewHint.textContent = flat ? '再点一下揉回纸团' : '点纸团可摊开预览';
                }
            });
        }

        toggle.addEventListener('click', function () {
            expanded = !expanded;
            panel.style.display = expanded ? '' : 'none';
            toggle.style.borderBottom = expanded ? '' : 'none';
            arrow.style.transform = expanded ? 'rotate(90deg)' : '';
            arrow.style.color = expanded ? '#333' : '';
            if (expanded) {
                // 等面板有了布局尺寸再挂预览，这样首帧就能按容器宽高算比例
                requestAnimationFrame(function () {
                    ensurePreview();
                    if (preview) preview.resize();
                });
            }
        });

        function applyUI(key, value) {
            const el = group.querySelector('.ps-range[data-key="' + key + '"]');
            if (el) { el.value = value; el.style.setProperty('--ps-p', rangePct(key, value) + '%'); }
            const val = group.querySelector('[data-val="' + key + '"]');
            if (val && ROWS[key]) val.textContent = ROWS[key].fmt(value);
            if (key === 'backColor') {
                const c = group.querySelector('#ps-back-color');
                if (c) c.value = value;
            }
            if (key === 'shadow') {
                const sw = group.querySelector('#ps-shadow');
                if (sw) sw.checked = value !== false;
            }
        }
        function syncAll() {
            const s = getSettings();
            Object.keys(ROWS).forEach(k => applyUI(k, s[k]));
            applyUI('backColor', s.backColor || '#f4f0e8');
            applyUI('shadow', s.shadow !== false);
        }

        function commit(key, value) {
            const c = cp();
            if (!c || !c.saveSettings) return;
            const next = c.saveSettings({ [key]: value });
            applyUI(key, next[key]);
            if (!preview) return;
            if (ROWS[key] && ROWS[key].geo) {
                clearTimeout(pendingGeo);
                pendingGeo = setTimeout(function () {
                    const c2 = cp();
                    if (preview && c2) preview.update(c2.getSettings());
                }, 180);
            } else {
                preview.update(next);
            }
        }

        group.querySelectorAll('.ps-range').forEach(function (input) {
            input.addEventListener('input', function () {
                commit(input.dataset.key, Number(input.value));
            });
        });
        const color = group.querySelector('#ps-back-color');
        if (color) color.addEventListener('input', function () { commit('backColor', color.value); });
        const shadowSw = group.querySelector('#ps-shadow');
        if (shadowSw) shadowSw.addEventListener('change', function () { commit('shadow', shadowSw.checked); });
        const reset = group.querySelector('#paper-settings-reset');
        if (reset) reset.addEventListener('click', function () {
            const c = cp();
            if (!c || !c.resetSettings) return;
            const s = c.resetSettings();
            syncAll();
            if (preview) preview.update(s);
            if (typeof showToast === 'function') showToast('纸团设置已恢复默认');
        });
    }

    window.PaperSettings = {
        renderSettings,
        previewText: PREVIEW_TEXT,
        rows: ROWS
    };
})();