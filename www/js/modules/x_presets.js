// X社交 APP：设置页「预设管理」
// ① 标题右侧保存图标：把当前页面设置存为预设并命名 ② 管理：逐条删除 ③ 点预设：应用
// 页面右上角的保存按钮只保存设置，不再生成预设（见 x_bridge.js 的 __xSettingsSaveAll）
(function () {
    'use strict';

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const line = (inner, size) => '<svg viewBox="0 0 24 24" width="' + (size || 18) + '" height="' + (size || 18)
        + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
    const IC = {
        save: line('<path d="M5 5.4h10l4 4v9.2a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M8.4 5.4v4.4h6.4V5.4"/><path d="M8.4 19.6v-4.6h7.2v4.6"/>'),
        trash: line('<path d="M4.6 7h14.8"/><path d="M9.2 7V5.1h5.6V7"/><path d="M6.6 7l.8 12.1h9.2L17.4 7"/><path d="M10.2 10.3v5.6M13.8 10.3v5.6"/>', 17)
    };

    const style = document.createElement('style');
    style.id = 'x-presets-style';
    style.textContent = `
      .preset-management > h3 { display: flex !important; align-items: center; justify-content: space-between; gap: 10px; }
      .preset-management .xp-tools { display: flex; align-items: center; gap: 8px; font-weight: 400; }
      .preset-management .xp-tool {
        height: 30px; min-width: 30px; padding: 0 8px; border-radius: 15px; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center; gap: 4px;
        background: rgba(255,255,255,.08); color: #e7e9ea; border: none; font-size: calc(13px * var(--app-font-scale, 1));
      }
      .preset-management .xp-tool.on { background: rgba(29,155,240,.18); color: #1d9bf0; }
      #x-presets-list .preset-item {
        border: none !important; border-radius: 14px !important; background-color: rgba(255,255,255,.05) !important;
        padding: 12px 14px !important; margin-bottom: 8px !important; cursor: pointer;
      }
      #x-presets-list .preset-item > div:last-of-type { display: none !important; }
      #x-presets-list .preset-item button:not(.xp-del) { display: none !important; }
      #x-presets-list .preset-item .xp-del {
        display: none; width: 30px; height: 30px; border-radius: 50%; border: none; cursor: pointer;
        align-items: center; justify-content: center; flex: 0 0 auto;
        background: rgba(244,33,46,.16); color: #f4212e;
      }
      .preset-management.xp-manage #x-presets-list .preset-item .xp-del { display: inline-flex; }
      .preset-management.xp-manage #x-presets-list .preset-item { cursor: default; }
      #x-social-screen.x-theme-light .preset-management .xp-tool { background: rgba(0,0,0,.05); color: #0f1419; }
      #x-social-screen.x-theme-light #x-presets-list .preset-item { background-color: rgba(0,0,0,.04) !important; }

      #x-preset-mask {
        position: absolute; inset: 0; z-index: 700; background: rgba(0,0,0,.55);
        display: none; align-items: center; justify-content: center; padding: 0 28px;
      }
      #x-preset-mask.open { display: flex; }
      #x-preset-card {
        width: 100%; max-width: 320px; border-radius: 18px; padding: 18px;
        background: #16181c; color: #e7e9ea; font-size: calc(15px * var(--app-font-scale, 1));
        box-shadow: 0 18px 48px rgba(0,0,0,.55);
      }
      #x-preset-card h4 { margin: 0 0 12px; font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 700; }
      #x-preset-card input {
        width: 100%; box-sizing: border-box; border-radius: 10px; padding: 10px 12px;
        background: #000; color: #e7e9ea; border: 1px solid #2f3336; font-size: calc(14.5px * var(--app-font-scale, 1)); outline: none;
      }
      #x-preset-card p { margin: 0; color: #e7e9ea; font-size: calc(15px * var(--app-font-scale, 1)); }
      #x-preset-card .xp-acts { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
      #x-preset-card button {
        border: none; border-radius: 16px; padding: 8px 16px; font-size: calc(14px * var(--app-font-scale, 1)); cursor: pointer;
        background: rgba(255,255,255,.1); color: #e7e9ea;
      }
      #x-preset-card button.go { background: #1d9bf0; color: #fff; font-weight: 700; }
      #x-preset-card button.danger { background: #f4212e; color: #fff; font-weight: 700; }
      #x-social-screen.x-theme-light #x-preset-card { background: #fff; color: #0f1419; }
      #x-social-screen.x-theme-light #x-preset-card input { background: #f7f9fa; color: #0f1419; border-color: #eff3f4; }
      #x-social-screen.x-theme-light #x-preset-card button { background: rgba(15,20,25,.08); color: #0f1419; }
      #x-social-screen.x-theme-light #x-preset-card button.go { background: #1d9bf0; color: #fff; }
      #x-social-screen.x-theme-light #x-preset-card button.danger { background: #f4212e; color: #fff; }
    `;
    document.head.appendChild(style);

    let manageMode = false;

    function section() {
        const page = document.getElementById('x-settings-page');
        return page ? page.querySelector('.preset-management') : null;
    }

    function presetId(row) {
        const btn = [...row.querySelectorAll('button')].find(b => /loadXPreset\(\s*\d+\s*\)/.test(b.getAttribute('onclick') || ''));
        if (!btn) return null;
        return (btn.getAttribute('onclick').match(/loadXPreset\(\s*(\d+)\s*\)/) || [])[1] || null;
    }
    function presetName(row) {
        const box = row.firstElementChild;
        const el = box ? box.firstElementChild : null;
        return el ? el.textContent.trim() : '';
    }

    // 卡片弹层：命名 / 确认删除
    function card(titleHTML, onOk, okLabel, danger) {
        const s = document.getElementById('x-social-screen');
        if (!s) return null;
        let mask = document.getElementById('x-preset-mask');
        if (!mask) {
            mask = document.createElement('div');
            mask.id = 'x-preset-mask';
            s.appendChild(mask);
        }
        mask.innerHTML = '<div id="x-preset-card">' + titleHTML
            + '<div class="xp-acts"><button data-c="no">取消</button>'
            + '<button class="' + (danger ? 'danger' : 'go') + '" data-c="yes">' + okLabel + '</button></div></div>';
        mask.classList.add('open');
        const input = mask.querySelector('input');
        if (input) { input.focus(); }
        const close = () => { mask.classList.remove('open'); mask.innerHTML = ''; };
        mask.onclick = (e) => {
            if (e.target === mask) { close(); return; }
            const act = e.target.closest('[data-c]');
            if (!act) return;
            if (act.dataset.c === 'no') { close(); return; }
            if (onOk(input ? input.value.trim() : null) !== false) close();
        };
        mask.onkeydown = (e) => {
            if (e.key === 'Enter' && input) { e.preventDefault(); const v = input.value.trim(); if (v && onOk(v) !== false) close(); }
        };
        return mask;
    }

    function savePreset() {
        if (typeof window.saveXPreset !== 'function') return;
        card('<h4>保存为预设</h4><input placeholder="预设名称" maxlength="24">', (name) => {
            if (!name) return false;
            const orig = window.prompt;
            window.prompt = () => name;
            Promise.resolve(window.saveXPreset()).catch(() => { }).then(() => { window.prompt = orig; });
            setTimeout(() => { window.prompt = orig; }, 1500);
            return true;
        }, '保存');
    }

    function removePreset(row) {
        const id = presetId(row), name = presetName(row);
        if (!id || typeof window.deleteXPreset !== 'function') return;
        card('<h4>删除「' + esc(name) + '」</h4>', () => {
            const orig = window.confirm;
            window.confirm = () => true;
            Promise.resolve(window.deleteXPreset(Number(id))).catch(() => { }).then(() => { window.confirm = orig; });
            setTimeout(() => { window.confirm = orig; }, 1500);
        }, '删除', true);
    }

    function applyPreset(row) {
        const id = presetId(row);
        if (!id || typeof window.loadXPreset !== 'function') return;
        window.loadXPreset(Number(id));
    }

    let bound = null;
    function decorate() {
        const sec = section();
        if (!sec) return false;
        const h3 = sec.querySelector(':scope > h3');
        if (h3 && !h3.querySelector('.xp-tools')) {
            const tools = document.createElement('div');
            tools.className = 'xp-tools';
            tools.innerHTML = '<button class="xp-tool" data-xp="save" aria-label="保存为预设">' + IC.save + '</button>'
                + '<button class="xp-tool" data-xp="manage">管理</button>';
            h3.appendChild(tools);
        }
        const list = sec.querySelector('#x-presets-list');
        if (list) {
            list.querySelectorAll('.preset-item').forEach((row) => {
                if (!row.querySelector('.xp-del')) {
                    const del = document.createElement('button');
                    del.className = 'xp-del';
                    del.setAttribute('aria-label', '删除');
                    del.innerHTML = IC.trash;
                    row.appendChild(del);
                }
            });
            if (bound !== list) {
                bound = list;
                list.addEventListener('click', (e) => {
                    const row = e.target.closest('.preset-item');
                    if (!row) return;
                    if (e.target.closest('.xp-del')) { removePreset(row); return; }
                    if (!manageMode) applyPreset(row);
                });
            }
        }
        return true;
    }

    function setManage(on) {
        manageMode = on;
        const sec = section();
        if (!sec) return;
        sec.classList.toggle('xp-manage', on);
        const btn = sec.querySelector('[data-xp="manage"]');
        if (btn) { btn.textContent = on ? '完成' : '管理'; btn.classList.toggle('on', on); }
    }

    document.addEventListener('click', (e) => {
        const tool = e.target.closest('.xp-tools [data-xp]');
        if (!tool) return;
        e.preventDefault();
        e.stopPropagation();
        if (tool.dataset.xp === 'save') savePreset();
        else setManage(!manageMode);
    }, true);

    let listMo = null;
    function boot() {
        if (!decorate()) return false;
        const list = document.getElementById('x-presets-list');
        if (list && (!listMo || listMo.__host !== list)) {
            if (listMo) listMo.disconnect();
            listMo = new MutationObserver(() => { decorate(); });
            listMo.__host = list;
            listMo.observe(list, { childList: true });
        }
        return true;
    }
    if (!boot()) {
        const t = setInterval(() => { if (boot()) clearInterval(t); }, 500);
    }
    // 只在 X 页面开着时补预设区装饰；退出 X 自动停
    if (window.__xLoopWhenActive) window.__xLoopWhenActive(function () { if (section()) decorate(); }, 1000);
    else setInterval(() => { if (section()) decorate(); }, 1000);

    window.__xPresetsApi = { save: savePreset, remove: removePreset, apply: applyPreset, setManage: setManage };
})();
