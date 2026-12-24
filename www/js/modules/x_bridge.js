// ===================================================================
// x_bridge.js — X社交模块(pp.js) 适配桥
// pp.js 期望宿主提供 GeminiChatDB 风格的 window.db：
//   - db.chats.toArray()/get(id)   → 角色列表 {id, name, isGroup, settings:{aiAvatar}}
//   - db.apiConfig.get('main')     → API配置 {proxyUrl, apiKey, model}
// 本桥把 miemie 的 db.characters / db.groups / db.apiSettings 实时映射为上述接口，
// 无需复制数据，读取时动态生成。
// ===================================================================
(function () {
    'use strict';

    // 默认头像：白色人形剪影 + 随机底色（内联 SVG，无需网络）
    // 传入 key（如昵称/dicebear seed）时颜色稳定：同一人每次渲染同色，不同人随机不同色
    const __xAvatarColors = ['b6e3f4', 'c0aede', 'd1d4f9', 'ffd5dc', 'ffdfbf', 'c9f0d9', 'f6e3b4', 'e3d4f4', 'f4c9c1', 'd4e7c5'];
    function __hashCode(str) {
        let h = 0;
        for (let i = 0; i < str.length; i++) { h = ((h << 5) - h + str.charCodeAt(i)) | 0; }
        return Math.abs(h);
    }
    function __silhouetteDataUri(bg) {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
            + '<rect width="100" height="100" fill="#' + bg + '"/>'
            + '<circle cx="50" cy="38" r="17" fill="#f2f2f2"/>'
            + '<path d="M50 60 C 27 60 14 74 11 100 L 89 100 C 86 74 73 60 50 60 Z" fill="#f2f2f2"/>'
            + '</svg>';
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    window.__getXRandomAvatar = function (key) {
        const custom = (window.db && window.db.xAvatarSettings) || [];
        if (custom.length > 0) return custom[Math.floor(Math.random() * custom.length)];
        const bg = (typeof key === 'string' && key)
            ? __xAvatarColors[__hashCode(key) % __xAvatarColors.length]
            : __xAvatarColors[Math.floor(Math.random() * __xAvatarColors.length)];
        return __silhouetteDataUri(bg);
    };
    // 需要被替换成默认剪影头像的 URL 特征：旧默认图 + pp.js 生成的 dicebear 随机头像（seed=user 是用户自己，不替换）
    const __isStrangerAvatarSrc = (src) => {
        if (!src) return false;
        if (src.includes('4xmx7V4R')) return true;
        const m = src.match(/api\.dicebear\.com\/(?:7\.x\/avataaars\/svg|9\.2\/loreleiNeutral\.svg)\?seed=([^&"']*)/);
        return !!(m && m[1] && m[1] !== 'user');
    };
    const __strangerSeedFromSrc = (src) => {
        const m = String(src || '').match(/api\.dicebear\.com\/(?:7\.x\/avataaars\/svg|9\.2\/loreleiNeutral\.svg)\?seed=([^&"']*)/);
        return m ? m[1] : '';
    };

    function installBridge() {
        // ───────────────────────────────────────────────
        // 设置页补丁函数（定义在最前，switchXPage 包装器会调用）
        // ───────────────────────────────────────────────

        // 渲染自定义头像网格
        window.__renderXAvatarSettings = function() {
            const container = document.getElementById('x-avatar-settings-list');
            if (!container) return;
            const customAvatars = (window.db && window.db.xAvatarSettings) || [];
            if (customAvatars.length === 0) {
                container.innerHTML = '<p style="color:#71767b;font-size:calc(14px * var(--app-font-scale, 1));text-align:center;margin:10px 0;">暂无自定义头像，使用默认头像池</p>';
                return;
            }
            let html = '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">';
            customAvatars.forEach((url, idx) => {
                html += `<div style="position:relative;aspect-ratio:1;border-radius:50%;overflow:hidden;border:2px solid #333;">
                    <img src="${url}" style="width:100%;height:100%;object-fit:cover;" alt="avatar">
                    <div onclick="window.__removeXAvatar(${idx})" style="position:absolute;top:-2px;right:-2px;width:20px;height:20px;background:#e0245e;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:calc(12px * var(--app-font-scale, 1));color:#fff;font-weight:bold;">×</div>
                </div>`;
            });
            html += '</div>';
            container.innerHTML = html;
        };
        window.__removeXAvatar = function(idx) {
            if (!window.db.xAvatarSettings) return;
            window.db.xAvatarSettings.splice(idx, 1);
            if (typeof saveData === 'function') saveData();
            window.__renderXAvatarSettings();
        };
        window.__addXAvatar = function() {
            const input = document.getElementById('x-avatar-url-input');
            if (!input || !input.value.trim()) return;
            const url = input.value.trim();
            if (!window.db.xAvatarSettings) window.db.xAvatarSettings = [];
            window.db.xAvatarSettings.push(url);
            if (typeof saveData === 'function') saveData();
            input.value = '';
            window.__renderXAvatarSettings();
        };

        // 注入默认头像管理（折叠）
        window.__xInjectAvatarSettings = function() {
            const settingsContent = document.querySelector('#x-settings-page .settings-content');
            if (!settingsContent) return false;
            if (document.getElementById('x-avatar-settings-section')) return true;
            const presetSection = settingsContent.querySelector('.preset-management');
            if (!presetSection) return false;
            const section = document.createElement('div');
            section.id = 'x-avatar-settings-section';
            section.style.cssText = 'margin-top:30px;padding-top:20px;border-top:1px solid #333;';
            section.innerHTML = `
                <div id="x-avatar-avatar-header" style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;user-select:none;">
                    <h3 style="color:#fff;font-size:calc(18px * var(--app-font-scale, 1));font-weight:700;margin:0;">默认头像管理</h3>
                    <svg id="x-avatar-chevron" viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;fill:#71767b;transition:transform .25s ease;transform:rotate(-90deg);">
                        <g><path d="M7.414 9.757L12 14.343l4.586-4.586 1.414 1.415L12 17.172l-5.414-5.415z"></path></g>
                    </svg>
                </div>
                <div id="x-avatar-avatar-body" style="display:none;margin-top:12px;">
                    <div style="display:flex;gap:8px;margin-bottom:15px;">
                        <input id="x-avatar-url-input" type="text" placeholder="输入头像图片URL..." style="flex:1;background:#1a1a1a;border:1px solid #333;border-radius:8px;color:#fff;padding:10px 12px;font-size:calc(14px * var(--app-font-scale, 1));outline:none;min-width:0;" onfocus="this.style.borderColor='var(--x-accent)'" onblur="this.style.borderColor='#333'">
                        <button onclick="window.__addXAvatar()" style="background:var(--x-accent);border:none;border-radius:8px;color:#fff;padding:10px 16px;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0;">添加</button>
                    </div>
                    <div id="x-avatar-settings-list"></div>
                </div>`;
            section.querySelector('#x-avatar-avatar-header').addEventListener('click', () => {
                const body = document.getElementById('x-avatar-avatar-body');
                const chev = document.getElementById('x-avatar-chevron');
                if (!body) return;
                const expanded = body.style.display !== 'none';
                body.style.display = expanded ? 'none' : 'block';
                if (chev) chev.style.transform = expanded ? 'rotate(-90deg)' : 'rotate(0deg)';
            });
            presetSection.parentNode.insertBefore(section, presetSection.nextSibling);
            window.__renderXAvatarSettings();
            return true;
        };

        // 右上角统一保存按钮回调：只保存本页设置，不生成预设
        window.__xSettingsSaveAll = function () {
            try { if (typeof saveXSettings === 'function') saveXSettings(); } catch (e) {}
            try { if (typeof saveData === 'function') saveData(); } catch (e) {}
            // saveXSettings 内部已会弹原生 .x-toast（统一胶囊+液态玻璃风），这里不重复弹
        };

        // 注入液态玻璃 CSS（设置页 + 原生 toast 统一改胶囊底部玻璃风）
        window.__xInjectToastLiquidGlass = function () {
            if (document.getElementById('x-toast-liquid-glass')) return;
            const s = document.createElement('style');
            s.id = 'x-toast-liquid-glass';
            s.textContent = `
                /* ═══════════════════════════════════════
                   原生 .x-toast → 胶囊 + 底部 + 液态玻璃
                   ═══════════════════════════════════════ */
                .x-toast {
                    top: auto !important;
                    bottom: 92px !important;
                    left: 50% !important;
                    transform: translateX(-50%) scale(1) !important;
                    border-radius: 28px !important;
                    padding: 10px 22px !important;
                    background-color: rgba(22,22,24,0.62) !important;
                    -webkit-backdrop-filter: blur(26px) saturate(1.75) !important;
                    backdrop-filter: blur(26px) saturate(1.75) !important;
                    border: 1px solid rgba(255,255,255,0.18) !important;
                    box-shadow: 0 8px 30px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.22) !important;
                    min-width: 160px !important;
                    max-width: 85vw !important;
                    color: rgba(255,255,255,0.95) !important;
                    animation: xToastBottleIn 0.35s cubic-bezier(.22,.8,.24,1) !important;
                }
                .x-toast[style*="opacity: 0"] {
                    animation: xToastBottleOut 0.28s cubic-bezier(.4,0,.2,1) forwards !important;
                }
                /* 把 pp.js 内联的居中位移覆盖掉 */
                .x-toast[style*="translate(-50%, -50%)"],
                .x-toast[style*="translate(-50%,-50%)"] {
                    transform: translateX(-50%) scale(1) !important;
                }
                /* scanline 去掉，液态玻璃不需要 */
                .x-toast-scanline { display: none !important; }

                /* 日间模式 */
                .day-mode .x-toast {
                    background-color: rgba(255,255,255,0.72) !important;
                    border-color: rgba(0,0,0,0.08) !important;
                    color: rgba(15,20,25,0.92) !important;
                    box-shadow: 0 8px 26px rgba(0,0,0,0.1), inset 0 1px 0 rgba(255,255,255,0.9) !important;
                }

                /* ═══════════════════════════════════════
                   我自己加的 .x-toast-custom（保存成功等）
                   ═══════════════════════════════════════ */
                .x-toast-custom {
                    position: fixed;
                    bottom: 140px;
                    left: 50%;
                    transform: translateX(-50%) scale(0.92);
                    opacity: 0;
                    padding: 12px 26px;
                    border-radius: 28px;
                    background-color: rgba(22,22,24,0.62);
                    -webkit-backdrop-filter: blur(26px) saturate(1.75);
                    backdrop-filter: blur(26px) saturate(1.75);
                    border: 1px solid rgba(255,255,255,0.18);
                    box-shadow: 0 8px 30px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.22);
                    color: rgba(255,255,255,0.95);
                    font-size: calc(14px * var(--app-font-scale, 1));
                    font-weight: 600;
                    letter-spacing: 0.3px;
                    white-space: nowrap;
                    z-index: 9999;
                    pointer-events: none;
                    transition: transform 0.32s cubic-bezier(.22,.8,.24,1), opacity 0.32s ease;
                }
                .x-toast-custom-in { opacity: 1; transform: translateX(-50%) scale(1); }
                .x-toast-custom-out { opacity: 0; transform: translateX(-50%) scale(0.85); }
                .day-mode .x-toast-custom {
                    background-color: rgba(255,255,255,0.72);
                    border-color: rgba(0,0,0,0.08);
                    color: rgba(15,20,25,0.92);
                    box-shadow: 0 8px 26px rgba(0,0,0,0.1), inset 0 1px 0 rgba(255,255,255,0.9);
                }

                /* 动画 */
                @keyframes xToastBottleIn {
                    from { transform: translateX(-50%) translateY(30px) scale(0.92); opacity: 0; }
                    to   { transform: translateX(-50%) translateY(0) scale(1); opacity: 1; }
                }
                @keyframes xToastBottleOut {
                    from { transform: translateX(-50%) translateY(0) scale(1); opacity: 1; }
                    to   { transform: translateX(-50%) translateY(20px) scale(0.92); opacity: 0; }
                }
            `;
            document.head.appendChild(s);
        };
        window.__xInjectToastLiquidGlass();

        // 注入液态玻璃 CSS
        window.__xInjectSettingsLiquidGlass = function () {
            if (document.getElementById('x-settings-liquid-glass')) return;
            const s = document.createElement('style');
            s.id = 'x-settings-liquid-glass';
            s.textContent = `
                /* X 设置页：跟随 X 自身主题（.x-theme-light），使用干净的 X 深/浅配色 */
                #x-settings-page {
                    position: relative;
                    overflow: hidden;
                    background-color: #000 !important;
                    color: #e7e9ea !important;
                }
                #x-settings-page::before { display: none !important; background: none !important; content: none !important; }
                #x-settings-page > * { position: relative; z-index: 1; }
                #x-settings-page .settings-content {
                    background-color: #000 !important;
                    color: #e7e9ea !important;
                }
                #x-settings-page .settings-header {
                    background-color: #000 !important;
                    -webkit-backdrop-filter: blur(24px) saturate(1.3) !important;
                    backdrop-filter: blur(24px) saturate(1.3) !important;
                    border-bottom: 1px solid #2f3336 !important;
                    box-shadow: none !important;
                }
                #x-settings-page .settings-header > div:first-child > span { color: #e7e9ea !important; }
                #x-settings-page .settings-back-btn {
                    display: inline-flex !important;
                    width: 32px; height: 32px; border-radius: 50%;
                    align-items: center; justify-content: center;
                    background-color: #16181c !important;
                    border: 1px solid #2f3336 !important;
                    -webkit-backdrop-filter: none !important;
                    backdrop-filter: none !important;
                    box-shadow: none !important;
                    margin-right: 12px !important; cursor: pointer;
                    transition: background-color .2s ease, transform .15s ease;
                }
                #x-settings-page .settings-back-btn:hover { background-color: #1d1f23 !important; }
                #x-settings-page .settings-back-btn:active { transform: scale(0.95); }
                #x-settings-page .settings-back-btn svg { width: 18px !important; height: 18px !important; fill: #e7e9ea !important; }
                /* 答疑入口移到侧边栏「帮助中心」，设置页右上角不再放这个图标 */
                #x-settings-page #help-toggle-btn { display: none !important; }
                #x-settings-page #x-header-save-btn {
                    background-color: #1d9bf0 !important;
                    color: #fff !important;
                    border: none !important;
                    border-radius: 999px !important;
                    box-shadow: none !important;
                }
                #x-settings-page .settings-section {
                    background-color: #16181c !important;
                    -webkit-backdrop-filter: none !important;
                    backdrop-filter: none !important;
                    border: 1px solid #2f3336 !important;
                    border-radius: 16px !important;
                    padding: 12px 16px !important;
                    margin: 10px 0 !important;
                    box-shadow: none !important;
                    color: #e7e9ea !important;
                }
                #x-settings-page .settings-section label { color: #e7e9ea !important; }
                #x-settings-page .settings-section p,
                #x-settings-page .settings-section [style*="color: #71767b"],
                #x-settings-page .settings-section [style*="color:#71767b"] { color: #71767b !important; }
                #x-settings-page .settings-section textarea,
                #x-settings-page .settings-section input[type="text"],
                #x-settings-page .settings-section input[type="url"],
                #x-settings-page #x-avatar-url-input {
                    background-color: #000 !important;
                    color: #e7e9ea !important;
                    border: 1px solid #333639 !important;
                    border-radius: 12px !important;
                    box-shadow: none !important;
                    caret-color: #1d9bf0;
                }
                #x-settings-page .settings-section textarea:focus,
                #x-settings-page .settings-section input[type="text"]:focus,
                #x-settings-page .settings-section input[type="url"]:focus,
                #x-settings-page #x-avatar-url-input:focus { border-color: #1d9bf0 !important; }
                #x-settings-page .settings-section textarea::placeholder,
                #x-settings-page .settings-section input::placeholder,
                #x-settings-page #x-avatar-url-input::placeholder { color: #71767b !important; }
                #x-settings-page .settings-buttons > button {
                    border-radius: 999px !important;
                    border: none !important;
                    box-shadow: none !important;
                    -webkit-backdrop-filter: none !important;
                    backdrop-filter: none !important;
                    color: #fff !important;
                    background-color: #1d9bf0 !important;
                }
                #x-settings-page .settings-buttons > button:active { filter: brightness(.92); }
                #x-settings-page .preset-management,
                #x-settings-page #x-avatar-settings-section {
                    background-color: #16181c !important;
                    border: 1px solid #2f3336 !important;
                    border-radius: 16px !important;
                    padding: 14px 16px !important;
                    margin-top: 16px !important;
                    box-shadow: none !important;
                }
                #x-settings-page .preset-management > h3,
                #x-settings-page #x-avatar-avatar-header h3 { color: #e7e9ea !important; }
                #x-settings-page #x-avatar-avatar-header { padding: 2px 0 !important; }
                #x-settings-page #x-avatar-chevron { fill: #71767b !important; }
                #x-settings-page #x-avatar-settings-list p { color: #71767b !important; }
                #x-settings-page #x-avatar-settings-list div[style*="border:2px solid #333"] { border-color: #2f3336 !important; }

                /* 浅色主题：按 X 自身主题类 .x-theme-light 切换（不再依赖主页 .day-mode） */
                #x-social-screen.x-theme-light #x-settings-page {
                    background-color: #fff !important;
                    color: #0f1419 !important;
                }
                #x-social-screen.x-theme-light #x-settings-page .settings-content {
                    background-color: #fff !important;
                    color: #0f1419 !important;
                }
                #x-social-screen.x-theme-light #x-settings-page .settings-header {
                    background-color: #fff !important;
                    border-bottom-color: #eff3f4 !important;
                }
                #x-social-screen.x-theme-light #x-settings-page .settings-header > div:first-child > span { color: #0f1419 !important; }
                #x-social-screen.x-theme-light #x-settings-page .settings-back-btn {
                    background-color: rgba(15,20,25,.05) !important;
                    border-color: rgba(15,20,25,.12) !important;
                }
                #x-social-screen.x-theme-light #x-settings-page .settings-back-btn:hover { background-color: rgba(15,20,25,.1) !important; }
                #x-social-screen.x-theme-light #x-settings-page .settings-back-btn svg { fill: #0f1419 !important; }
                #x-social-screen.x-theme-light #x-settings-page .settings-section {
                    background-color: #fff !important;
                    border-color: #eff3f4 !important;
                    color: #0f1419 !important;
                    box-shadow: 0 1px 2px rgba(0,0,0,.04) !important;
                }
                #x-social-screen.x-theme-light #x-settings-page .settings-section label { color: #0f1419 !important; }
                #x-social-screen.x-theme-light #x-settings-page .settings-section p,
                #x-social-screen.x-theme-light #x-settings-page .settings-section [style*="color: #71767b"],
                #x-social-screen.x-theme-light #x-settings-page .settings-section [style*="color:#71767b"] { color: #536471 !important; }
                #x-social-screen.x-theme-light #x-settings-page .settings-section textarea,
                #x-social-screen.x-theme-light #x-settings-page .settings-section input[type="text"],
                #x-social-screen.x-theme-light #x-settings-page .settings-section input[type="url"],
                #x-social-screen.x-theme-light #x-settings-page #x-avatar-url-input {
                    background-color: #f7f9f9 !important;
                    color: #0f1419 !important;
                    border-color: #eff3f4 !important;
                }
                #x-social-screen.x-theme-light #x-settings-page .settings-section textarea::placeholder,
                #x-social-screen.x-theme-light #x-settings-page .settings-section input::placeholder,
                #x-social-screen.x-theme-light #x-settings-page #x-avatar-url-input::placeholder { color: #536471 !important; }
                #x-social-screen.x-theme-light #x-settings-page .preset-management,
                #x-social-screen.x-theme-light #x-settings-page #x-avatar-settings-section {
                    background-color: #fff !important;
                    border-color: #eff3f4 !important;
                }
                #x-social-screen.x-theme-light #x-settings-page .preset-management > h3,
                #x-social-screen.x-theme-light #x-settings-page #x-avatar-avatar-header h3 { color: #0f1419 !important; }
                #x-social-screen.x-theme-light #x-settings-page #x-avatar-chevron { fill: #536471 !important; }
                #x-social-screen.x-theme-light #x-settings-page #x-avatar-settings-list p { color: #536471 !important; }
                #x-social-screen.x-theme-light #x-settings-page #x-avatar-settings-list div[style*="border:2px solid #333"] { border-color: #cfd9de !important; }
            `;
            document.head.appendChild(s);
        };

        // 补丁：设置页显示后一次性执行
        window.__xPatchSettingsPageOnce = function() {
            const page = document.getElementById('x-settings-page');
            if (!page || page.style.display === 'none') return false;
            if (page.dataset.patched === '1') return true;
            const header = page.querySelector('.settings-header');
            if (!header) return false;
            window.__xInjectSettingsLiquidGlass();
            document.getElementById('review-toggle-btn')?.remove();
            document.getElementById('language-toggle-btn')?.remove();

            const rightBtnBox = header.querySelector(':scope > div:last-child');
            if (rightBtnBox && !rightBtnBox.querySelector('#x-header-save-btn')) {
                const saveBtn = document.createElement('button');
                saveBtn.id = 'x-header-save-btn';
                saveBtn.type = 'button';
                saveBtn.onclick = () => window.__xSettingsSaveAll();
                saveBtn.textContent = '保存';
                saveBtn.style.cssText = 'cursor:pointer;padding:6px 14px;border-radius:16px;background-color:var(--x-accent);color:#fff;border:none;font-size:calc(13px * var(--app-font-scale, 1));font-weight:700;transition:background-color .2s;white-space:nowrap;';
                saveBtn.onmouseover = () => { saveBtn.style.backgroundColor = '#1a8cd8'; };
                saveBtn.onmouseout = () => { saveBtn.style.backgroundColor = 'var(--x-accent)'; };
                rightBtnBox.prepend(saveBtn);
            }

            const sb = page.querySelector('.settings-buttons');
            if (sb) {
                let hidden = 0;
                for (const c of Array.from(sb.children)) {
                    const txt = (c.textContent || '').trim();
                    if ((txt === '保存设置' || txt.startsWith('保存为预设')) && hidden < 2) {
                        c.style.display = 'none';
                        hidden++;
                    }
                }
            }

            const nativeBack = page.querySelector('.settings-back-btn');
            if (nativeBack) {
                nativeBack.onclick = (e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (typeof switchXPage === 'function') {
                        const prevPage = window.__xPrevPage || 'home';
                        switchXPage(prevPage);
                    }
                    return false;
                };
            }

            window.__xInjectAvatarSettings();
            page.dataset.patched = '1';
            return true;
        };

        // 修复：pp.js 创建的 #x-social-screen 带内联 display:flex，会一直盖在主屏幕上。
        // 注入规则让它跟随 miemie 的 .screen.active 机制显隐。
        // 同时固定屏幕位置，防止滚动时底部栏移位。
        if (!document.getElementById('x-social-screen-fix-style')) {
            const style = document.createElement('style');
            style.id = 'x-social-screen-fix-style';
            style.textContent = `
                #x-social-screen{
                    display:none !important;
                    position:fixed !important;
                    top:0 !important;
                    left:0 !important;
                    width:100% !important;
                    height:100dvh !important;
                    overflow:hidden !important;
                }
                #x-social-screen.active{ display:flex !important; }
                /* 设置页全屏：进入设置页时隐藏共享顶栏 + 底栏，
                   让内部的 settings-header 直接贴顶、x-pages-container 撑满高度 */
                #x-social-screen.x-on-settings > .x-top-bar,
                #x-social-screen.x-on-settings > .x-bottom-nav {
                    display: none !important;
                }
                #x-social-screen.x-on-settings .x-pages-container {
                    height: 100% !important;
                    flex: 1 1 100% !important;
                }

                /* 设置页按钮兜底：宿主/主题 CSS 可能污染 --x-accent 等变量，
                   导致按钮白底白字（点一下才显字）。用字面色强制可见。 */
                #x-settings-page button[style*="var(--x-accent)"]{
                    background-color:#1d9bf0 !important;
                    color:#ffffff !important;
                }
                #x-settings-page button[style*="var(--x-bg-secondary)"]{
                    background-color:#1a1a1a !important;
                    color:#ffffff !important;
                    border:1px solid #2f3336 !important;
                }
                #x-settings-page button[style*="background-color: transparent"]{
                    color:#ffffff !important;
                    border-color:#536471 !important;
                }
                /* 发帖悬浮按钮：强制蓝色白加号可见，且只在首页（x-home-page 激活时）显示 */
                #x-social-screen div.compose-btn{
                    background-color:#1d9bf0 !important;
                    color:#ffffff !important;
                    display:none !important;
                }
                #x-social-screen div.compose-btn svg{
                    fill:#ffffff !important;
                }
                #x-social-screen #x-home-page.active div.compose-btn{
                    display:flex !important;
                }
                /* 发帖页全屏重构：取消/发布顶栏、正文撑满、底部回复范围+工具条两行 */
                #compose-tweet-modal{
                    background:#000 !important;
                }
                #compose-tweet-modal .compose-modal-content{
                    width:100% !important;
                    max-width:none !important;
                    height:100% !important;
                    max-height:100% !important;
                    margin:0 !important;
                    border-radius:0 !important;
                    display:flex !important;
                    flex-direction:column !important;
                }
                #compose-tweet-modal .compose-header{
                    padding:55px 16px 12px !important;
                    border-bottom:1px solid #2f3336 !important;
                }
                #compose-tweet-modal .compose-header .compose-close-btn{
                    color:#fff !important;
                    font-size:calc(16px * var(--app-font-scale, 1)) !important;
                    font-weight:500 !important;
                    cursor:pointer !important;
                }
                #compose-tweet-modal .compose-body{
                    flex:1 !important;
                    max-height:none !important;
                    overflow-y:auto !important;
                    display:flex !important;
                    flex-direction:column !important;
                }
                #compose-tweet-modal #compose-char-count{
                    display:none !important;
                }
                /* 底部：第一行「所有人可以回复」靠左无边框，第二行工具条图标均匀铺开 */
                #compose-tweet-modal .x-compose-foot{
                    display:flex !important;
                    flex-direction:column !important;
                    align-items:stretch !important;
                    border-top:none !important;
                    padding:6px 16px 12px !important;
                    /* footer 嵌在头像右侧列内：负边距拉回全宽 */
                    margin-left:-60px !important;
                    width:calc(100% + 60px) !important;
                    box-sizing:border-box !important;
                }
                /* 头像行与右侧列撑满剩余高度，把 footer 推到屏幕底部 */
                #compose-tweet-modal .compose-body > div:first-child{
                    flex:1 1 auto !important;
                }
                #compose-tweet-modal .compose-body > div:first-child > div{
                    display:flex !important;
                    flex-direction:column !important;
                }
                /* 列内最后一个区块（含工具条）撑满剩余高度，footer 才能贴底 */
                #compose-tweet-modal .compose-body > div:first-child > div > div:last-child{
                    display:flex !important;
                    flex-direction:column !important;
                    flex:1 !important;
                    margin-top:0 !important;
                }
                #compose-tweet-modal .x-compose-foot{
                    margin-top:auto !important;
                }
                #compose-tweet-modal .x-compose-icons{
                    order:2 !important;
                    justify-content:space-evenly !important;
                    width:100% !important;
                    border-top:1px solid #2f3336 !important;
                    padding-top:12px !important;
                }
                #compose-tweet-modal .x-compose-foot #privacy-setting-btn{
                    order:1 !important;
                    border:none !important;
                    background:transparent !important;
                    padding:8px 0 !important;
                    margin:0 0 8px 0 !important;
                    align-self:flex-start !important;
                }
                /* 输入框：去掉底色方框，贴合黑底 */
                #compose-tweet-modal #compose-text-input{
                    background:transparent !important;
                    border:none !important;
                }
            `;
            document.head.appendChild(style);
        }

        if (!window.__xDayModeSyncAdded) {
            window.__xDayModeSyncAdded = true;
            const __syncXDayMode = () => {
                const xScreen = document.getElementById('x-social-screen');
                const homeScreen = document.getElementById('home-screen');
                if (!xScreen || !homeScreen) return;
                const shouldBeDay = homeScreen.classList.contains('day-mode');
                // 状态一致时不写 class，避免自触发的 MutationObserver 死循环（曾导致整页卡死无法点击）
                if (xScreen.classList.contains('day-mode') === shouldBeDay) return;
                if (shouldBeDay) {
                    xScreen.classList.add('day-mode');
                } else {
                    xScreen.classList.remove('day-mode');
                }
            };
            const __xScreenObserver = new MutationObserver(__syncXDayMode);
            const __startXDayModeSync = () => {
                const xScreen = document.getElementById('x-social-screen');
                if (xScreen) {
                    __xScreenObserver.observe(xScreen, { attributes: true, attributeFilter: ['class'] });
                    __syncXDayMode();
                } else {
                    setTimeout(__startXDayModeSync, 500);
                }
            };
            __startXDayModeSync();
            const __homeScreen = document.getElementById('home-screen');
            if (__homeScreen) {
                new MutationObserver(__syncXDayMode).observe(__homeScreen, { attributes: true, attributeFilter: ['class'] });
            }
        }

        // X应用左上角头像 → 左侧滑出侧边栏（仅头像/昵称/@handle/关注数；点侧边栏头像进主页）
        if (!window.__xSideDrawerAdded) {
            window.__xSideDrawerAdded = true;

            if (!document.getElementById('x-side-drawer-style')) {
                const style = document.createElement('style');
                style.id = 'x-side-drawer-style';
                style.textContent = `
                    #x-side-drawer-overlay{
                        position:absolute; left:0; top:0; right:0; bottom:0;
                        z-index:9000; background:rgba(0,0,0,.55);
                        opacity:0; pointer-events:none; transition:opacity .22s ease;
                    }
                    #x-side-drawer-overlay.open{ opacity:1; pointer-events:auto; }
                    #x-side-drawer{
                        position:absolute; left:0; top:0; bottom:0; width:58%; max-width:440px; min-width:300px;
                        background:#000; z-index:9001; overflow-y:auto;
                        transform:translateX(-100%);
                        transition:transform .28s cubic-bezier(.22,.8,.24,1);
                        border-right:1px solid rgba(255,255,255,.08);
                    }
                    #x-side-drawer.open{ transform:translateX(0); }
                    #x-drawer-profile{ padding:72px 28px 32px; }
                    #x-drawer-avatar{
                        width:56px; height:56px; border-radius:50%; object-fit:cover;
                        display:block; cursor:pointer; margin-bottom:14px;
                        border:2px solid rgba(255,255,255,.12);
                    }
                    #x-drawer-name{ font-size:calc(20px * var(--app-font-scale, 1)); font-weight:800; color:#e7e9ea; line-height:1.2; letter-spacing:-.3px; }
                    #x-drawer-handle{ font-size:calc(14px * var(--app-font-scale, 1)); color:#71767b; margin-top:3px; }
                    #x-drawer-stats{ display:flex; gap:20px; margin-top:14px; font-size:calc(14px * var(--app-font-scale, 1)); color:#71767b !important; }
                    #x-drawer-stats span{ color:#71767b !important; }
                    #x-drawer-stats b{ color:#e7e9ea !important; font-weight:700; font-size:calc(15px * var(--app-font-scale, 1)); }
                    /* 侧边栏菜单：大图标大文字，参考图风格 */
                    #x-drawer-menu{ margin-top:28px; display:flex; flex-direction:column; }
                    #x-drawer-menu .x-drawer-item{
                        display:flex; align-items:center; gap:18px;
                        padding:14px 0; font-size:calc(16px * var(--app-font-scale, 1)); font-weight:700; color:#e7e9ea;
                        transition:background .18s ease; -webkit-tap-highlight-color:transparent;
                    }
                    #x-drawer-menu .x-drawer-item:active{ background:rgba(255,255,255,.08); }
                    #x-drawer-menu .x-drawer-item svg{ width:26px; height:26px; fill:#e7e9ea; flex:none; }
                    #x-drawer-menu .x-drawer-sep{ display:none; }
                    #x-drawer-menu #x-drawer-menu-profile,
                    #x-drawer-menu #x-drawer-menu-settings,
                    #x-drawer-menu #x-drawer-menu-help,
                    #x-drawer-menu #x-drawer-menu-account,
                    #x-drawer-menu #x-drawer-menu-wallet,
                    #x-drawer-menu #x-drawer-menu-tools{ cursor:pointer; }
                    /* 设置+帮助中心：贴底部并整体下移 */
                    #x-drawer-menu .x-drawer-bottom-group{
                        margin-top:auto;
                        margin-block-start:44px;
                        padding-top:26px;
                        border-top:1px solid rgba(255,255,255,.08);
                    }
                    /* 编辑个人资料弹层全屏（从侧边栏进入时） */
                    #edit-profile-modal.x-from-drawer{ background:#000 !important; }
                    #edit-profile-modal.x-from-drawer .modal-content{
                        margin:0 !important; width:100% !important; max-width:none !important;
                        height:100% !important; max-height:none !important; border-radius:0 !important;
                    }
                    /* 首页右上角设置已移入侧边栏 */
                    #x-social-screen.x-on-home .x-top-bar .x-settings{ display:none !important; }
                    /* 侧边栏跟随 X 自身主题类 .x-theme-light：深色主题黑底，浅色主题白底 */
                    #x-social-screen.x-theme-light #x-side-drawer{ background:#fff; }
                    #x-social-screen.x-theme-light #x-drawer-name,
                    #x-social-screen.x-theme-light #x-drawer-stats b,
                    #x-social-screen.x-theme-light #x-drawer-menu .x-drawer-item{ color:#0f1419 !important; }
                    #x-social-screen.x-theme-light #x-drawer-handle,
                    #x-social-screen.x-theme-light #x-drawer-stats,
                    #x-social-screen.x-theme-light #x-drawer-stats span{ color:#536471 !important; }
                    #x-social-screen.x-theme-light #x-drawer-menu .x-drawer-item svg{ fill:#0f1419; }
                    #x-social-screen.x-theme-light #x-drawer-menu .x-drawer-item:active{ background:rgba(0,0,0,.05); }
                    #x-social-screen.x-theme-light #x-drawer-avatar{ border-color:rgba(0,0,0,.08); }
                    #x-social-screen.x-theme-light #x-side-drawer{ border-right-color:rgba(0,0,0,.08); }
                    #x-social-screen.x-theme-light #x-drawer-menu .x-drawer-bottom-group{ border-top-color:rgba(0,0,0,.08); }
                `;
                document.head.appendChild(style);
            }

            const __ensureDrawer = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return null;
                let overlay = document.getElementById('x-side-drawer-overlay');
                if (!overlay) {
                    overlay = document.createElement('div');
                    overlay.id = 'x-side-drawer-overlay';
                    overlay.innerHTML = `
                        <div id="x-side-drawer">
                          <div id="x-drawer-profile">
                            <img id="x-drawer-avatar" alt="">
                            <div id="x-drawer-name"></div>
                            <div id="x-drawer-handle"></div>
                            <div id="x-drawer-stats">
                              <span><b id="x-drawer-following"></b> 正在关注</span>
                              <span><b id="x-drawer-followers"></b> 关注者</span>
                            </div>
                            <div id="x-drawer-menu">
                              <div id="x-drawer-menu-profile" class="x-drawer-item">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11.5a3.75 3.75 0 100-7.5 3.75 3.75 0 000 7.5zm0 1.5c-4.14 0-7.5 2.02-7.5 4.5V19h15v-1.5c0-2.48-3.36-4.5-7.5-4.5z"/></svg>
                                <span>个人资料</span>
                              </div>
                              <div id="x-drawer-menu-following" class="x-drawer-item">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zm-9 0a3 3 0 100-6 3 3 0 000 6zm0 2c-3.1 0-6 1.6-6 3.6V19h12v-2.4c0-2-2.9-3.6-6-3.6zm9 0c-.5 0-1 .05-1.5.15 1.3.9 2.2 2.1 2.2 3.35V19H24v-2.4c0-2-2.9-3.6-6.5-3.6z"/></svg>
                                <span>关注的人</span>
                              </div>
                              <div id="x-drawer-menu-account" class="x-drawer-item">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C13.1 2 14 2.9 14 4C14 5.1 13.1 6 12 6C10.9 6 10 5.1 10 4C10 2.9 10.9 2 12 2ZM21 9V7L19 6.5C18.5 4.4 16.6 2.5 14.5 2L14 0H10L9.5 2C7.4 2.5 5.5 4.4 5 6.5L3 7V9L5 9.5C5.5 11.6 7.4 13.5 9.5 14L10 16H14L14.5 14C16.6 13.5 18.5 11.6 19 9.5L21 9ZM12 8C13.66 8 15 9.34 15 11C15 12.66 13.66 14 12 14C10.34 14 9 12.66 9 11C9 9.34 10.34 8 12 8ZM19 17H5V19H19V17ZM12 20C10.9 20 10 20.9 10 22H14C14 20.9 13.1 20 12 20Z"/></svg>
                                <span>账号管理</span>
                              </div>
                              <div id="x-drawer-menu-wallet" class="x-drawer-item">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 18v1c0 1.1-.9 2-2 2H5c-1.11 0-2-.9-2-2V5c0-1.1.89-2 2-2h14c1.1 0 2 .9 2 2v1h-9c-1.11 0-2 .9-2 2v8c0 1.1.89 2 2 2h9zm-9-2h10V8H12v8zm4-2.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/></svg>
                                <span>钱包</span>
                              </div>
                              <div id="x-drawer-menu-tools" class="x-drawer-item">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-5.5-2.5l7.51-3.49L17.5 6.5 9.99 9.99 6.5 17.5zm5.5-6.6c.61 0 1.1.49 1.1 1.1s-.49 1.1-1.1 1.1-1.1-.49-1.1-1.1.49-1.1 1.1-1.1z"/></svg>
                                <span>账户道具</span>
                              </div>
                              <div class="x-drawer-bottom-group">
                                <div id="x-drawer-menu-settings" class="x-drawer-item">
                                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.54 1.75h2.92l1.57 2.36c.11.17.32.25.53.21l2.53-.59 2.17 2.17-.58 2.54c-.05.2.04.41.21.53l2.36 1.57v2.92l-2.36 1.57c-.17.12-.26.33-.21.53l.58 2.54-2.17 2.17-2.53-.59c-.21-.04-.42.04-.53.21l-1.57 2.36h-2.92l-1.58-2.36c-.11-.17-.32-.25-.52-.21l-2.54.59-2.17-2.17.58-2.54c.05-.2-.03-.41-.21-.53l-2.35-1.57v-2.92L4.1 8.97c.18-.12.26-.33.21-.53L3.73 5.9 5.9 3.73l2.54.59c.2.04.41-.04.52-.21l1.58-2.36zm1.07 2l-.98 1.47C10.05 6.08 9 6.5 7.99 6.27l-1.46-.34-.6.6.33 1.46c.24 1.01-.18 2.07-1.05 2.64l-1.46.98v.78l1.46.98c.87.57 1.29 1.63 1.05 2.64l-.33 1.46.6.6 1.46-.34c1.01-.23 2.06.19 2.64 1.05l.98 1.47h.78l.97-1.47c.58-.86 1.63-1.28 2.65-1.05l1.45.34.61-.6-.34-1.46c-.23-1.01.18-2.07 1.05-2.64l1.47-.98v-.78l-1.47-.98c-.87-.57-1.28-1.63-1.05-2.64l.34-1.46-.61-.6-1.45.34c-1.02.23-2.07-.19-2.65-1.05l-.97-1.47h-.78zM12 10.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5c.82 0 1.5-.67 1.5-1.5s-.68-1.5-1.5-1.5zM8.5 12c0-1.93 1.56-3.5 3.5-3.5 1.93 0 3.5 1.57 3.5 3.5s-1.57 3.5-3.5 3.5c-1.94 0-3.5-1.57-3.5-3.5z"/></svg>
                                  <span>设置</span>
                                </div>
                                <div id="x-drawer-menu-help" class="x-drawer-item">
                                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z"/></svg>
                                  <span>帮助中心</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>`;
                    screen.appendChild(overlay);
                    overlay.addEventListener('click', (e) => {
                        if (e.target === overlay) window.__xCloseSideDrawer();
                    });
                    overlay.querySelector('#x-drawer-avatar').addEventListener('click', (e) => {
                        e.preventDefault(); e.stopPropagation();
                        window.__xCloseSideDrawer();
                        setTimeout(() => { if (typeof switchXPage === 'function') switchXPage('profile'); }, 180);
                    });
                    overlay.querySelector('#x-drawer-menu-settings').addEventListener('click', (e) => {
                        e.preventDefault(); e.stopPropagation();
                        window.__xCloseSideDrawer();
                        setTimeout(() => { if (typeof switchXPage === 'function') switchXPage('settings'); }, 180);
                    });
                    overlay.querySelector('#x-drawer-menu-following').addEventListener('click', (e) => {
                        e.preventDefault(); e.stopPropagation();
                        window.__xCloseSideDrawer();
                        setTimeout(() => { if (typeof window.__xOpenFollowingPage === 'function') window.__xOpenFollowingPage(); }, 180);
                    });
                    [['x-drawer-menu-account', 'openAccountManager'], ['x-drawer-menu-wallet', 'openAccountWallet'], ['x-drawer-menu-tools', 'openToolModal'], ['x-drawer-menu-help', 'openHelpPage']].forEach(([id, fn]) => {
                        const item = overlay.querySelector('#' + id);
                        if (!item) return;
                        item.addEventListener('click', (e) => {
                            e.preventDefault(); e.stopPropagation();
                            window.__xCloseSideDrawer();
                            if (typeof window[fn] === 'function') window[fn]();
                        });
                    });
                    overlay.querySelector('#x-drawer-menu-profile').addEventListener('click', (e) => {
                        e.preventDefault(); e.stopPropagation();
                        window.__xCloseSideDrawer();
                        if (typeof editProfile === 'function') editProfile();
                        const mark = () => {
                            const modal = document.getElementById('edit-profile-modal');
                            if (modal && !modal.classList.contains('x-from-drawer')) {
                                modal.classList.add('x-from-drawer');
                                clearInterval(timer);
                            }
                        };
                        const timer = setInterval(mark, 50);
                        setTimeout(() => { mark(); clearInterval(timer); }, 1500);
                    });
                }
                return overlay;
            };

            window.__xOpenSideDrawer = function () {
                const overlay = __ensureDrawer();
                if (!overlay) return;
                const set = (id, val) => { const el = overlay.querySelector('#' + id); if (el) el.textContent = val || ''; };
                const mainAvatar = document.getElementById('x-profile-main-avatar');
                const topAvatar = document.getElementById('top-bar-avatar');
                const img = overlay.querySelector('#x-drawer-avatar');
                const src = (mainAvatar && mainAvatar.src) || (topAvatar && topAvatar.src) || window.__getXRandomAvatar('user');
                if (img && img.src !== src) img.src = src;
                set('x-drawer-name', (document.getElementById('x-profile-user-name') || {}).textContent);
                set('x-drawer-handle', (document.getElementById('x-profile-user-handle') || {}).textContent);
                set('x-drawer-following', (document.getElementById('x-profile-following-count') || {}).textContent);
                set('x-drawer-followers', (document.getElementById('x-profile-followers-count') || {}).textContent);
                overlay.classList.add('open');
                const drawer = overlay.querySelector('#x-side-drawer');
                if (drawer) drawer.classList.add('open');
            };
            window.__xCloseSideDrawer = function () {
                const overlay = document.getElementById('x-side-drawer-overlay');
                if (!overlay) return;
                overlay.classList.remove('open');
                const drawer = overlay.querySelector('#x-side-drawer');
                if (drawer) drawer.classList.remove('open');
            };

            // 捕获阶段拦截左上角头像，阻止内联 onclick 直接进主页
            document.addEventListener('click', (e) => {
                const screen = document.getElementById('x-social-screen');
                if (!screen || !screen.classList.contains('active')) return;
                const av = e.target.closest && e.target.closest('#top-bar-avatar, .x-search-top-avatar');
                if (!av) return;
                e.preventDefault();
                e.stopPropagation();
                window.__xOpenSideDrawer();
            }, true);

            const __startDrawer = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return false;
                __ensureDrawer();
                return true;
            };
            if (!__startDrawer()) {
                const __check = setInterval(() => { if (__startDrawer()) clearInterval(__check); }, 500);
            }
        }

        // 个人主页全屏：隐藏全局顶栏/底栏，只保留页面内 profile-header（我 / 信封 / 三个点）
        if (!window.__xProfileFullAdded) {
            window.__xProfileFullAdded = true;
            if (!document.getElementById('x-profile-full-style')) {
                const st = document.createElement('style');
                st.id = 'x-profile-full-style';
                st.textContent = `
                    #x-social-screen.x-on-profile{ background:#000 !important; }
                    /* 主页保留底部导航，只隐藏全局顶栏 */
                    #x-social-screen.x-on-profile > .x-top-bar{ display:none !important; }
                    #x-social-screen.x-on-profile > .x-bottom-nav{ display:flex !important; }
                    #x-social-screen.x-on-profile .x-pages-container{ background:#000 !important; }
                    #x-social-screen.x-on-profile #x-profile-page{ background:#000 !important; padding-bottom:76px !important; }
                    /* 角色X主页（关注的人 → 点角色）同样全屏：隐藏首页顶栏，只留页面自己的标题栏 */
                    #x-social-screen.x-on-account-profile{ background:#000 !important; }
                    #x-social-screen.x-on-account-profile > .x-top-bar{ display:none !important; }
                    #x-social-screen.x-on-account-profile > .x-bottom-nav{ display:flex !important; }
                    #x-social-screen.x-on-account-profile .x-pages-container{ background:#000 !important; }
                    #x-social-screen.x-on-account-profile #account-profile-page{ background:#000 !important; padding-bottom:76px !important; }
                    #x-social-screen.x-on-account-profile #account-profile-page > div:first-child{
                        background:transparent !important; backdrop-filter:none !important;
                        -webkit-backdrop-filter:none !important; border-bottom:none !important;
                        padding-top:44px !important;
                    }
                    /* 主页返回箭头要显示（覆盖通配 back-btn 隐藏规则） */
                    #x-social-screen #x-profile-page .profile-back-btn{ display:block !important; }
                    /* 主页顶栏：透明背景，返回改成 chevron，图标套半透明圆，去掉文字与三点 */
                    #x-profile-page .profile-header{
                        background:transparent !important; backdrop-filter:none !important;
                        height:0 !important; min-height:0 !important; padding:0 !important;
                        overflow:visible !important;
                    }
                    /* 覆盖通配 [class*="header"] 的 min-height:80px */
                    #x-social-screen #x-profile-page .profile-header{
                        height:0 !important; min-height:0 !important; padding:0 !important;
                    }
                    /* 头像按参考图比例缩小（inline 88px → 72px，保持半压封面下沿） */
                    #x-profile-page #x-profile-main-avatar{
                        width:72px !important; height:72px !important; top:-36px !important;
                    }
                    #x-profile-page .profile-header #x-profile-header-name,
                    #x-profile-page .profile-header #x-profile-header-count{ display:none !important; }
                    #x-profile-page .profile-header #profile-menu-btn{ display:none !important; }
                    #x-profile-page .profile-header .x-header-circle{
                        width:36px !important; height:36px !important; padding:0 !important; margin:0 !important;
                        border-radius:50% !important; background:rgba(0,0,0,.42) !important;
                        display:inline-flex !important; align-items:center; justify-content:center; flex:none;
                    }
                    #x-profile-page .profile-header .x-header-circle svg{ width:20px; height:20px; }
                    /* 覆盖通配 [class*="header"] 的 min-height:80px 与 back-btn 的 display:block */
                    #x-social-screen #x-profile-page .profile-header .x-header-circle{
                        display:inline-flex !important; min-height:0 !important; height:36px !important;
                    }
                    /* 两个圆按钮浮到封面图上（参考图：返回在左、搜索在右，都压在封面里） */
                    #x-social-screen #x-profile-page .profile-header .profile-back-btn.x-header-circle{
                        position:absolute !important; left:15px !important; top:30px !important;
                    }
                    #x-social-screen #x-profile-page .profile-header [title="提问箱"].x-header-circle{
                        position:absolute !important; right:15px !important; top:30px !important;
                    }
                    /* 编辑个人资料已移入侧边栏，主页上不再显示（保留占位避免昵称上移与头像重叠） */
                    #x-social-screen #x-profile-page .user-info-section button[onclick="editProfile()"]{ visibility:hidden !important; }
                    /* 标签栏白色图标 */
                    #x-profile-page .profile-tab{ display:flex !important; align-items:center; justify-content:center; gap:6px; }
                    #x-profile-page .profile-tab .x-tab-icon{ width:17px; height:17px; flex:none; display:inline-flex; }
                    #x-profile-page .profile-tab .x-tab-icon svg{ width:17px; height:17px; fill:#fff !important; }
                    /* 关注信息里的日历/标签图标（SVG，不用 emoji） */
                    #x-profile-page #x-profile-tag1-icon,
                    #x-profile-page #x-profile-tag2-icon{ display:inline-flex; align-items:center; justify-content:center; color:#71767b; }
                    #x-profile-page #x-profile-tag1-icon svg,
                    #x-profile-page #x-profile-tag2-icon svg{ width:15px; height:15px; }
                    #x-profile-page #x-profile-tag2-icon svg{ fill:none; stroke:currentColor; stroke-width:2; }
                    /* 标签栏：默认只显示图标，点击激活的 tab 才显示文字 */
                    #x-profile-page .profile-tab .x-tab-label{ display:none !important; }
                    #x-profile-page .profile-tab.active .x-tab-label{ display:inline !important; }
                    /* 日历图标可点 */
                    #x-profile-page #x-profile-tag2-icon{ cursor:pointer; }
                    /* 加入时间选择器 */
                    #x-join-date-picker{
                        position:fixed; inset:0; z-index:20000; background:rgba(0,0,0,.7);
                        display:none; align-items:center; justify-content:center;
                    }
                    #x-join-date-picker.open{ display:flex; }
                    #x-join-date-picker .x-jdp-box{
                        background:#000; border:1px solid #2f3336; border-radius:16px;
                        width:min(320px,86vw); padding:18px; color:#fff;
                    }
                    #x-join-date-picker .x-jdp-title{ font-size:calc(17px * var(--app-font-scale, 1)); font-weight:700; margin-bottom:14px; }
                    #x-join-date-picker .x-jdp-row{ display:flex; gap:10px; align-items:center; margin-bottom:14px; }
                    #x-join-date-picker select{
                        flex:1; background:#000; color:#fff; border:1px solid #333; border-radius:8px;
                        padding:10px; font-size:calc(16px * var(--app-font-scale, 1)); outline:none;
                    }
                    #x-join-date-picker .x-jdp-actions{ display:flex; justify-content:flex-end; gap:12px; }
                    #x-join-date-picker button{
                        background:transparent; color:#fff; border:1px solid #536471; border-radius:20px;
                        padding:7px 18px; font-size:calc(14px * var(--app-font-scale, 1)); font-weight:600; cursor:pointer;
                    }
                    #x-join-date-picker #x-jdp-save{ background:#fff; color:#000; border-color:#fff; }
                `;
                document.head.appendChild(st);
            }
            // 标签栏白色图标（帖子/喜欢/亮点/文章/媒体）
            const __tabIcons = {
                posts: '<svg viewBox="0 0 24 24"><path d="M3 4.5h18v2H3v-2zm0 5h18v2H3v-2zm0 5h12v2H3v-2zm0 5h18v2H3v-2z"/></svg>',
                likes: '<svg viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
                highlights: '<svg viewBox="0 0 24 24"><path d="M13 2L4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5z"/></svg>',
                articles: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>',
                media: '<svg viewBox="0 0 24 24"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>'
            };
            const __PIN_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1112 6.5a2.5 2.5 0 010 5z"/></svg>';
            const __CAL_SVG = '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
            const __xChevronD = 'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z';
            const __decorateProfile = () => {
                const prof = document.getElementById('x-profile-page');
                if (!prof) return;
                // 顶栏：返回改成 chevron 小于号 + 透明圆，提问箱图标也套透明圆（幂等）
                const hdr = prof.querySelector('.profile-header');
                if (hdr) {
                    const back = hdr.querySelector('.profile-back-btn');
                    if (back) {
                        back.classList.add('x-header-circle');
                        const p = back.querySelector('svg path');
                        if (p && p.getAttribute('d') !== __xChevronD) p.setAttribute('d', __xChevronD);
                    }
                    const ask = hdr.querySelector('[title="提问箱"]');
                    if (ask) ask.classList.add('x-header-circle');
                }
                // 标签图标：每个 tab 前面塞一个 SVG（幂等），并把文字包进 .x-tab-label
                const tabs = prof.querySelectorAll('.profile-tabs .profile-tab');
                tabs.forEach(tab => {
                    const m = (tab.getAttribute('onclick') || '').match(/switchProfileTab\('([^']+)'\)/);
                    const key = m && m[1];
                    if (!key || !__tabIcons[key]) return;
                    if (!tab.querySelector('.x-tab-icon')) {
                        const wrap = document.createElement('span');
                        wrap.className = 'x-tab-icon';
                        wrap.innerHTML = __tabIcons[key];
                        tab.insertBefore(wrap, tab.firstChild);
                    }
                    // 把文字 span 标记成 label（除图标和指示器外）
                    [...tab.querySelectorAll(':scope > span[data-i18n]')].forEach(sp => {
                        if (!sp.classList.contains('x-tab-label')) sp.classList.add('x-tab-label');
                    });
                });
                // 默认数据：把旧文案调成参考图样式
                const d = window.userProfileData;
                if (d && d.customTag1 === '科技爱好者') d.customTag1 = '出生2004年1月1日';
                if (d && d.customTag2 === '2024年加入') d.customTag2 = '2018年7月加入';
                // 标签1：位置图标 + 出生日期
                const tag1 = prof.querySelector('#x-profile-tag1-icon');
                if (tag1 && !tag1.querySelector('svg')) tag1.innerHTML = __PIN_SVG;
                if (d && prof.querySelector('#x-profile-tag1')) prof.querySelector('#x-profile-tag1').textContent = d.customTag1 || '';
                // 标签2：日历图标 + 加入时间
                const tag2 = prof.querySelector('#x-profile-tag2-icon');
                if (tag2 && !tag2.querySelector('svg')) {
                    tag2.innerHTML = __CAL_SVG;
                    tag2.addEventListener('click', (e) => { e.stopPropagation(); window.__xOpenJoinDatePicker(); });
                }
                if (d && prof.querySelector('#x-profile-tag2')) prof.querySelector('#x-profile-tag2').textContent = d.customTag2 || '';
            };
            const __syncProfileFull = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return;
                const prof = document.getElementById('x-profile-page');
                const on = !!(prof && screen.classList.contains('active') && getComputedStyle(prof).display !== 'none');
                screen.classList.toggle('x-on-profile', on);
                if (on) __decorateProfile();
                // 角色X主页：跟自己的主页一样占满全屏，不露出首页顶栏
                const acc = document.getElementById('account-profile-page');
                screen.classList.toggle('x-on-account-profile',
                    !!(acc && screen.classList.contains('active') && getComputedStyle(acc).display !== 'none'));
            };
            const __startProfileFull = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return false;
                new MutationObserver(__syncProfileFull).observe(screen, { subtree:true, attributes:true, attributeFilter:['style'] });
                new MutationObserver(__syncProfileFull).observe(screen, { attributes:true, attributeFilter:['class'] });
                __syncProfileFull();
                return true;
            };
            if (!__startProfileFull()) {
                const t = setInterval(() => { if (__startProfileFull()) clearInterval(t); }, 500);
            }
            // 低频兜底：原生重渲染可能冲掉装饰，周期恢复（不写 DOM 时幂等）
            setInterval(() => {
                __syncProfileFull();
                const screen = document.getElementById('x-social-screen');
                const prof = document.getElementById('x-profile-page');
                if (screen && prof && screen.classList.contains('active') && getComputedStyle(prof).display !== 'none') __decorateProfile();
            }, 600);

            // 加入时间选择器：点日历图标弹出年月选择
            window.__xOpenJoinDatePicker = () => {
                let box = document.getElementById('x-join-date-picker');
                if (!box) {
                    box = document.createElement('div');
                    box.id = 'x-join-date-picker';
                    const now = new Date();
                    let years = '';
                    for (let y = now.getFullYear(); y >= 1970; y--) years += `<option value="${y}">${y}年</option>`;
                    let months = '';
                    for (let m = 1; m <= 12; m++) months += `<option value="${m}">${m}月</option>`;
                    box.innerHTML = `<div class="x-jdp-box">
                        <div class="x-jdp-title">选择加入时间</div>
                        <div class="x-jdp-row"><select id="x-jdp-year">${years}</select><select id="x-jdp-month">${months}</select></div>
                        <div class="x-jdp-actions"><button id="x-jdp-cancel">取消</button><button id="x-jdp-save">确定</button></div>
                    </div>`;
                    document.body.appendChild(box);
                    box.addEventListener('click', e => { if (e.target === box) box.classList.remove('open'); });
                    box.querySelector('#x-jdp-cancel').addEventListener('click', () => box.classList.remove('open'));
                    box.querySelector('#x-jdp-save').addEventListener('click', () => {
                        const y = box.querySelector('#x-jdp-year').value;
                        const m = box.querySelector('#x-jdp-month').value;
                        const text = `${y}年${m}月加入`;
                        if (window.userProfileData) window.userProfileData.customTag2 = text;
                        const tag2 = document.querySelector('#x-profile-page #x-profile-tag2');
                        if (tag2) tag2.textContent = text;
                        // 同步到编辑弹层字段（下次打开带出）
                        const input = document.getElementById('edit-custom-tag2');
                        if (input) input.value = text;
                        // 持久化：走原生保存
                        if (typeof saveProfileChanges === 'function') saveProfileChanges();
                        box.classList.remove('open');
                    });
                }
                // 预选当前值
                const d = window.userProfileData || {};
                const mm = String(d.customTag2 || '').match(/(\d{4})年(\d{1,2})月/);
                const ySel = box.querySelector('#x-jdp-year');
                const mSel = box.querySelector('#x-jdp-month');
                if (mm && ySel) ySel.value = mm[1];
                if (mm && mSel) mSel.value = String(Number(mm[2]));
                box.classList.add('open');
            };

            // 编辑弹层：把「自定义标签1」改成「出生日期」，「自定义标签2」改成「加入时间」
            const __patchEditLabels = () => {
                const modal = document.getElementById('edit-profile-modal');
                if (!modal) return false;
                const groups = [...modal.querySelectorAll('.form-group')];
                for (const g of groups) {
                    const lab = g.querySelector('label');
                    if (!lab) continue;
                    if (g.querySelector('#edit-custom-tag1') && lab.textContent.trim() !== '出生日期') {
                        lab.textContent = '出生日期';
                        const iconInput = g.querySelector('#edit-tag1-icon');
                        if (iconInput) iconInput.value = '📍';
                    }
                    if (g.querySelector('#edit-custom-tag2') && lab.textContent.trim() !== '加入时间') {
                        lab.textContent = '加入时间';
                        const iconInput = g.querySelector('#edit-tag2-icon');
                        if (iconInput) iconInput.value = '📅';
                    }
                }
                return true;
            };
            // 弹层是原生异步创建的，用定时器在打开后打补丁
            document.addEventListener('click', (e) => {
                const t = e.target.closest && e.target.closest('#x-drawer-menu-profile');
                if (!t) return;
                let n = 0;
                const timer = setInterval(() => { if (__patchEditLabels() || ++n > 30) clearInterval(timer); }, 100);
            }, true);
        }

        // 为 X 应用第一个页面的返回按钮添加返回功能
        // 使用事件委托捕获 #x-social-screen 内的 .back-btn 点击
        if (!window.__xSocialBackBtnHandlerAdded) {
            window.__xSocialBackBtnHandlerAdded = true;
            document.addEventListener('click', (e) => {
                const backBtn = e.target.closest('#x-social-screen .back-btn');
                if (backBtn) {
                    e.preventDefault();
                    e.stopPropagation();
                    // 返回主屏幕
                    if (typeof switchScreen === 'function') {
                        switchScreen('home-screen');
                    }
                }
            }, true);
        }

        // 将路人的默认头像替换为随机推特风格头像
        // 用 MutationObserver 监听 DOM 变化，自动替换新添加的 img 元素
        if (!window.__xAvatarObserverAdded) {
            window.__xAvatarObserverAdded = true;
            const __oldAvatarUrl = 'https://i.postimg.cc/4xmx7V4R/mmexport1759081128356.jpg';
            const __replaceAvatar = (el) => {
                if (el.tagName === 'IMG' && __isStrangerAvatarSrc(el.src)) {
                    el.src = window.__getXRandomAvatar(__strangerSeedFromSrc(el.src) || el.alt || '');
                    el.dataset.xStranger = '1';
                }
                if (el.querySelectorAll) {
                    el.querySelectorAll('img').forEach(img => {
                        if (__isStrangerAvatarSrc(img.src)) {
                            img.src = window.__getXRandomAvatar(__strangerSeedFromSrc(img.src) || img.alt || '');
                            img.dataset.xStranger = '1';
                        }
                    });
                }
            };
            const __observer = new MutationObserver((mutations) => {
                for (const m of mutations) {
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        __replaceAvatar(node);
                    }
                }
            });
            const __startObserver = () => {
                const screen = document.getElementById('x-social-screen');
                if (screen) {
                    __observer.observe(screen, { childList: true, subtree: true });
                    screen.querySelectorAll('img').forEach(img => {
                        if (__isStrangerAvatarSrc(img.src)) {
                            img.src = window.__getXRandomAvatar(__strangerSeedFromSrc(img.src) || img.alt || '');
                            img.dataset.xStranger = '1';
                        }
                    });
                    return true;
                }
                return false;
            };
            if (!__startObserver()) {
                const __check = setInterval(() => { if (__startObserver()) clearInterval(__check); }, 500);
            }
        }

        // 发帖页排版：关闭 X 改为「取消」文字、发帖按钮改「发布」（pp.js 若重绘 DOM 会由观察器兜底重设）
        if (!window.__xComposeTextFixed) {
            window.__xComposeTextFixed = true;
            window.__fixComposeTexts = () => {
                const close = document.querySelector('#compose-tweet-modal .compose-close-btn');
                if (close && close.textContent !== '取消') {
                    close.textContent = '取消';
                    close.style.color = '#fff';
                    close.style.fontSize = '16px';
                    close.style.fontWeight = '500';
                }
                const pub = document.getElementById('compose-tweet-btn');
                if (pub && pub.textContent.trim() !== '发布') pub.textContent = '发布';
                /* 给底部工具条打类标记：footer = privacy 所在行，icons = 图片按钮所在行 */
                const privacy = document.getElementById('privacy-setting-btn');
                if (privacy && privacy.parentElement) {
                    privacy.parentElement.classList.add('x-compose-foot');
                    const icons = document.getElementById('image-btn');
                    if (icons && icons.parentElement) icons.parentElement.classList.add('x-compose-icons');
                }
            };
            const __composeFixObserver = new MutationObserver(window.__fixComposeTexts);
            const __startComposeFix = () => {
                const modal = document.getElementById('compose-tweet-modal');
                if (!modal) return false;
                window.__fixComposeTexts();
                __composeFixObserver.observe(modal, { childList: true, subtree: true, characterData: true });
                return true;
            };
            if (!__startComposeFix()) {
                const __checkCompose = setInterval(() => { if (__startComposeFix()) clearInterval(__checkCompose); }, 500);
            }
        }

        // 点击路人头像 → 黑色确认弹窗（确定才生成主页，取消退出）
        if (!window.__xAvatarConfirmAdded) {
            window.__xAvatarConfirmAdded = true;

            const __showXProfileConfirm = (img) => {
                if (document.getElementById('x-profile-confirm-overlay')) return;
                const overlay = document.createElement('div');
                overlay.id = 'x-profile-confirm-overlay';
                overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:10050;display:flex;align-items:center;justify-content:center;';
                const avatarSrc = img.src || '';
                overlay.innerHTML = `
                    <div style="width:300px;max-width:80%;background:#1c1c1e;border-radius:16px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,0.5);text-align:center;-webkit-user-select:none;user-select:none;">
                        <div style="padding:26px 20px 20px;">
                            <img src="${avatarSrc}" alt="" style="width:56px;height:56px;border-radius:50%;object-fit:cover;margin-bottom:14px;background:#2c2c2e;">
                            <div style="color:#fff;font-size:calc(16px * var(--app-font-scale, 1));font-weight:600;line-height:1.5;">是否确定查看该用户的主页？</div>
                        </div>
                        <div style="display:flex;border-top:0.5px solid #3a3a3c;">
                            <button type="button" id="x-profile-cancel" style="flex:1;padding:14px;background:#1c1c1e;border:none;border-right:0.5px solid #3a3a3c;color:#fff;font-size:calc(16px * var(--app-font-scale, 1));cursor:pointer;">取消</button>
                            <button type="button" id="x-profile-ok" style="flex:1;padding:14px;background:#1c1c1e;border:none;color:#fff;font-size:calc(16px * var(--app-font-scale, 1));font-weight:600;cursor:pointer;">确定</button>
                        </div>
                    </div>`;
                document.body.appendChild(overlay);
                const close = () => overlay.remove();
                overlay.addEventListener('click', (ev) => { if (ev.target === overlay) close(); });
                overlay.querySelector('#x-profile-cancel').addEventListener('click', close);
                overlay.querySelector('#x-profile-ok').addEventListener('click', () => {
                    close();
                    // 转发一次原始点击给 pp.js（bypass 标记放行）
                    window.__xBypassAvatarConfirm = true;
                    img.click();
                    setTimeout(() => { window.__xBypassAvatarConfirm = false; }, 120);
                });
            };

            // 捕获阶段拦截（x_bridge 先于 defer 的 pp.js 注册，必最先触发）
            document.addEventListener('click', (e) => {
                if (window.__xBypassAvatarConfirm) return; // 确认后的转发直接放行
                const img = e.target && e.target.closest && e.target.closest('img[data-x-stranger]');
                if (!img) return;
                const screen = document.getElementById('x-social-screen');
                if (!screen || !screen.classList.contains('active')) return;
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                __showXProfileConfirm(img);
            }, true);
        }

        // 修复私信页面：键盘遮挡输入框 + Enter键发送消息
        if (!window.__xDmFixAdded) {
            window.__xDmFixAdded = true;

            // 1. 键盘遮挡修复：监听 visualViewport 变化，动态调整 #x-social-screen 高度
            if (window.visualViewport) {
                window.visualViewport.addEventListener('resize', () => {
                    const screen = document.getElementById('x-social-screen');
                    if (!screen || !screen.classList.contains('active')) return;
                    const vh = window.visualViewport.height;
                    screen.style.height = vh + 'px';
                    // 私信页面：滚动消息区到底部，确保最新消息可见
                    const content = document.getElementById('message-detail-content');
                    if (content) content.scrollTop = content.scrollHeight;
                });
                window.visualViewport.addEventListener('scroll', () => {
                    const screen = document.getElementById('x-social-screen');
                    if (!screen || !screen.classList.contains('active')) return;
                    screen.style.top = window.visualViewport.offsetTop + 'px';
                });
            }

            // 2. Enter 键发送消息：事件委托捕获 #message-input 的 keydown
            // 只在 X 社交屏幕激活时拦（避免和微信聊天的 sendMessage 冲突）
            document.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' || e.shiftKey) return;
                if (e.target.id !== 'message-input') return;
                // 关键：只有 #x-social-screen 在前台才拦截，否则放行给原生 sendMessage
                const xScreen = document.getElementById('x-social-screen');
                if (!xScreen || !xScreen.classList.contains('active')) return;
                e.preventDefault();
                e.stopPropagation();
                if (typeof getAIResponse === 'function') {
                    getAIResponse();
                }
            }, true);
        }

        // 私信输入框拉宽：减小左右间距
        if (!document.getElementById('x-dm-input-fix-style')) {
            const style = document.createElement('style');
            style.id = 'x-dm-input-fix-style';
            style.textContent = `
                #x-social-screen .message-input-area{
                    padding-left: 6px !important;
                    padding-right: 6px !important;
                }
            `;
            document.head.appendChild(style);
        }

        // X应用所有页面顶栏重构：移动头像到左上角、添加X图标
        if (!window.__xTopBarRestructured) {
            window.__xTopBarRestructured = true;

            // 添加CSS样式
            if (!document.getElementById('x-top-bar-restructure-style')) {
                const style = document.createElement('style');
                style.id = 'x-top-bar-restructure-style';
                style.textContent = `
                    /* 顶栏垂直基准线：头像/图标/X logo 都对齐这条线（2026-12-06 整体上移 92→78） */
                    #x-social-screen { --x-bar-mid: 78px; }

                    /* 所有顶栏区域基础样式 */
                    #x-social-screen .x-top-bar,
                    #x-social-screen .trending-header,
                    #x-social-screen [class*="top-bar"],
                    #x-social-screen [class*="header"] {
                        position: relative !important;
                        min-height: 80px !important;
                    }

                    /* 首页顶栏：整体下移（顶栏变高把下面的标签页一起推下去），并去掉上横线 */
                    #x-social-screen .x-top-bar {
                        min-height: calc(var(--x-bar-mid) + 32px) !important;
                        border-bottom: none !important;
                    }

                    /* 头像容器移动到左上角，与右侧图标对齐 - 高优先级 */
                    #x-social-screen .x-profile-pic {
                        position: absolute !important;
                        left: 12px !important;
                        top: var(--x-bar-mid) !important;
                        transform: translateY(-50%) !important;
                        z-index: 100 !important;
                    }

                    #x-social-screen #top-bar-avatar {
                        width: 36px !important;
                        height: 36px !important;
                        cursor: pointer !important;
                    }

                    /* 隐藏原本的返回箭头（设置页的返回按钮除外，它要露在左上角） */
                    #x-social-screen .back-btn,
                    #x-social-screen [class*="back-btn"]:not(.settings-back-btn) {
                        display: none !important;
                    }

                    /* X图标居中（与头像同一水平线） */
                    #x-social-screen .x-logo-center {
                        position: absolute !important;
                        left: 50% !important;
                        top: var(--x-bar-mid) !important;
                        transform: translate(-50%, -50%) !important;
                        z-index: 5 !important;
                    }

                    #x-social-screen .x-logo-center img,
                    #x-social-screen .x-logo-center svg {
                        width: 30px !important;
                        height: 30px !important;
                        display: block !important;
                    }

                    /* X 图标直接用 X 主题文字色（--x-text-primary）着色：
                       深色主题自动为白色、浅色主题自动为深色，不再依赖 .day-mode 反色。
                       （全局日间模式与 X 自身主题可能不同步，之前白底/黑底判断错会把图标变成同色消失） */
                    #x-social-screen .x-logo-center svg,
                    #x-social-screen .x-logo-center svg path {
                        fill: var(--x-text-primary, #fff) !important;
                    }
                    #x-social-screen .x-logo-center img {
                        filter: none !important;
                    }

                    /* 帖子：头像放大、昵称和正文字体放大（全部页面生效） */
                    #x-social-screen .tweet-item .tweet-avatar {
                        width: 48px !important;
                        height: 48px !important;
                    }
                    #x-social-screen .tweet-item .tweet-user-name {
                        font-size: calc(16.5px * var(--app-font-scale, 1)) !important;
                    }
                    /* 名字过长不许折行：整行保持一行，超出部分打点（参考真 X） */
                    #x-social-screen .tweet-user-info {
                        flex-wrap: nowrap !important;
                        overflow: hidden !important;
                        min-width: 0 !important;
                    }
                    #x-social-screen .tweet-item .tweet-user-name {
                        white-space: nowrap !important;
                        overflow: hidden !important;
                        text-overflow: ellipsis !important;
                        flex: 0 1 auto !important;
                        min-width: 0 !important;
                    }
                    #x-social-screen .tweet-item .tweet-user-handle,
                    #x-social-screen .tweet-item .tweet-time {
                        flex: 0 0 auto !important;
                        white-space: nowrap !important;
                    }
                    #x-social-screen .tweet-item .tweet-content {
                        font-size: calc(16px * var(--app-font-scale, 1)) !important;
                    }
                `;
                document.head.appendChild(style);
            }

            // 使用MutationObserver监听DOM变化，重构顶栏结构
            const __restructureTopBar = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return false;

                // 查找所有顶栏区域
                const topBars = screen.querySelectorAll('.x-top-bar, .trending-header, [class*="top-bar"], [class*="header"]');
                if (topBars.length === 0) return false;

                let restructured = false;

                topBars.forEach(topBar => {
                    // 检查是否已经重构过
                    if (topBar.dataset.restructured) return;

                    // 查找头像元素
                    const avatar = topBar.querySelector('#top-bar-avatar');

                    // 只在包含头像的主顶栏添加X图标（避免在设置面板等overlay中添加）
                    if (avatar && !topBar.querySelector('.x-logo-center')) {
                        const xLogoContainer = document.createElement('div');
                        xLogoContainer.className = 'x-logo-center';
                        xLogoContainer.innerHTML = '<svg viewBox="0 0 24 24" aria-label="X" style="width:30px;height:30px;display:block;fill:var(--x-text-primary,#fff);"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H2.25l7.73-8.835L1.679 2.25H8.32l4.713 6.231zm-1.161 17.521h1.833L7.084 4.126H5.117z"/></svg>';
                        topBar.appendChild(xLogoContainer);
                    }

                    // 只在包含头像的主顶栏操作
                    if (avatar) {
                        // 去掉顶栏底部横线（保留标签页下面的那条）
                        topBar.style.setProperty('border-bottom', 'none', 'important');
                    }

                    // 如果头像容器存在，确保它在左上角
                    if (avatar) {
                        const avatarContainer = avatar.parentElement;
                        // 移动父容器（与图标组同一水平线）
                        if (avatarContainer) {
                            avatarContainer.style.position = 'absolute';
                            avatarContainer.style.left = '12px';
                            avatarContainer.style.top = 'var(--x-bar-mid, 78px)';
                            avatarContainer.style.transform = 'translateY(-50%)';
                            avatarContainer.style.zIndex = '100';
                        }
                        // 设置头像本身的大小
                        avatar.style.width = '36px';
                        avatar.style.height = '36px';
                        avatar.style.cursor = 'pointer';

                        // 确保点击事件存在
                        if (!avatar.onclick) {
                            avatar.onclick = () => {
                                if (typeof switchXPage === 'function') {
                                    switchXPage('profile');
                                }
                            };
                        }
                    }

                    // 直播 / 刷新 / 设置图标组：下移到与头像同一水平线（左组贴左、右组贴右）
                    if (avatar) {
                        const avatarContainer = avatar.parentElement;
                        const groups = [...topBar.children].filter(el =>
                            el !== avatarContainer &&
                            !el.classList.contains('x-home-back-area') &&
                            !el.classList.contains('x-logo-center') &&
                            !el.classList.contains('x-profile-pic'));
                        groups.forEach((group, i) => {
                            const iconCount = group.querySelectorAll('svg, img, button, [class*="btn"]').length;
                            const isRight = groups.length > 1
                                ? i === groups.length - 1
                                : iconCount >= 2;
                            group.style.position = 'absolute';
                            group.style.top = 'var(--x-bar-mid, 78px)';
                            group.style.transform = 'translateY(-50%)';
                            group.style.display = 'flex';
                            group.style.alignItems = 'center';
                            group.style.gap = '15px';
                            if (isRight) {
                                group.style.right = '15px';
                                group.style.left = 'auto';
                            } else {
                                group.style.left = '15px';
                                group.style.right = 'auto';
                            }
                            // 清掉旧版"直播图标右移"的补偿
                            const liveBtn = group.querySelector('.x-live-btn');
                            if (liveBtn) { liveBtn.style.left = ''; liveBtn.style.position = ''; }
                        });
                    }

                    // 标记为已重构
                    topBar.dataset.restructured = 'true';
                    restructured = true;
                });

                return restructured;
            };

            // 启动观察者
            const __observer = new MutationObserver((mutations) => {
                __restructureTopBar();
            });

            const __startObserver = () => {
                const screen = document.getElementById('x-social-screen');
                if (screen) {
                    __observer.observe(screen, { childList: true, subtree: true });
                    __restructureTopBar();
                    return true;
                }
                return false;
            };

            if (!__startObserver()) {
                const __check = setInterval(() => { if (__startObserver()) clearInterval(__check); }, 500);
            }
        }

        // X应用标签页指示器优化：缩短蓝条长度并添加圆角
        if (!window.__xTabIndicatorOptimized) {
            window.__xTabIndicatorOptimized = true;

            // 添加CSS样式
            if (!document.getElementById('x-tab-indicator-style')) {
                const style = document.createElement('style');
                style.id = 'x-tab-indicator-style';
                style.textContent = `
                    /* 标签页指示器样式 */
                    #x-social-screen .tab-indicator {
                        transition: all 0.3s ease !important;
                    }

                    /* 确保标签容器是相对定位 */
                    #x-social-screen .x-tab-container,
                    #x-social-screen [class*="tab-container"],
                    #x-social-screen .trending-header {
                        position: relative !important;
                    }

                    /* 标签项样式 */
                    #x-social-screen .x-tab {
                        position: relative !important;
                        flex-shrink: 0 !important;
                    }

                    /* 移除帖子下方的蓝色线条 */
                    #x-social-screen .tweet-item::after,
                    #x-social-screen .tweet-item::before {
                        display: none !important;
                        content: none !important;
                    }

                    #x-social-screen .tweets-container::after,
                    #x-social-screen .tweets-container::before {
                        display: none !important;
                        content: none !important;
                    }

                    #x-social-screen .tab-content::after,
                    #x-social-screen .tab-content::before {
                        display: none !important;
                        content: none !important;
                    }

                    #x-social-screen .tweet-item {
                        border-bottom: none !important;
                    }

                    #x-social-screen .tweets-container {
                        border-bottom: none !important;
                    }
                `;
                document.head.appendChild(style);
            }

            // 更新指示器显示状态
            const __updateTabIndicator = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return false;

                // 查找主页标签页
                const homeTabs = screen.querySelector('.x-home-tabs');
                if (!homeTabs) return false;

                const tabs = homeTabs.querySelectorAll('.x-tab');
                if (tabs.length === 0) return false;

                // 更新每个标签的指示器显示状态
                tabs.forEach(tab => {
                    const indicator = tab.querySelector('.tab-indicator');
                    if (!indicator) return;

                    if (tab.classList.contains('active')) {
                        indicator.style.display = 'flex';
                    } else {
                        indicator.style.display = 'none';
                    }
                });

                return true;
            };

            // 监听标签点击事件
            const __handleTabClick = (e) => {
                const tab = e.target.closest('.x-tab');
                if (!tab) return;

                // 延迟更新指示器，等待DOM更新完成
                setTimeout(__updateTabIndicator, 50);
            };

            // 启动观察者和事件监听
            const __observer = new MutationObserver((mutations) => {
                __updateTabIndicator();
            });

            const __startObserver = () => {
                const screen = document.getElementById('x-social-screen');
                if (screen) {
                    __observer.observe(screen, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
                    __updateTabIndicator();

                    // 添加点击事件监听
                    screen.addEventListener('click', __handleTabClick);

                    return true;
                }
                return false;
            };

            if (!__startObserver()) {
                const __check = setInterval(() => { if (__startObserver()) clearInterval(__check); }, 500);
            }
        }

        // X应用底栏页面独立顶栏：每个底栏页面拥有自己的顶栏
        if (!window.__xPerPageTopBars) {
            window.__xPerPageTopBars = true;

            if (!document.getElementById('x-per-page-topbar-style')) {
                const style = document.createElement('style');
                style.id = 'x-per-page-topbar-style';
                style.textContent = `
                    /* 搜索页面自定义顶栏 */
                    #x-social-screen .x-search-top-bar {
                        display: flex;
                        align-items: center;
                        padding: 50px 16px 10px 16px;
                        gap: 10px;
                        position: relative;
                        min-height: 56px;
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-avatar {
                        flex-shrink: 0;
                        width: 32px;
                        height: 32px;
                        border-radius: 50%;
                        object-fit: cover;
                        cursor: pointer;
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-search-box {
                        flex: 1;
                        display: flex;
                        align-items: center;
                        background: #202327 !important;
                        border: 1px solid transparent;
                        border-radius: 9999px !important;
                        padding: 10px 16px;
                        gap: 10px;
                        height: 44px;
                        box-sizing: border-box;
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-search-box .x-search-icon-inner {
                        flex-shrink: 0;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-search-box .x-search-icon-inner svg {
                        width: 18px;
                        height: 18px;
                        fill: #71767b !important;
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-search-box input {
                        flex: 1;
                        background: transparent !important;
                        border: none;
                        color: #e7e9ea !important;
                        font-size: calc(15px * var(--app-font-scale, 1));
                        outline: none;
                        min-width: 0;
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-search-box input::placeholder {
                        color: #71767b !important;
                        font-size: calc(15px * var(--app-font-scale, 1));
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-settings {
                        flex-shrink: 0;
                        cursor: pointer;
                        padding: 8px;
                        border-radius: 50%;
                        background: none;
                        border: none;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-settings:hover {
                        background: rgba(239,243,244,0.1);
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-settings svg {
                        width: 22px;
                        height: 22px;
                        fill: #e7e9ea;
                    }
                    #x-social-screen .x-search-top-bar .x-search-top-settings svg circle {
                        stroke: #e7e9ea;
                    }
                    /* 日间模式搜索栏（pp.js 实际切换的主题类是 .x-theme-light） */
                    #x-social-screen.x-theme-light .x-search-top-bar .x-search-top-search-box {
                        background: #eff3f4 !important;
                        border-color: transparent;
                    }
                    #x-social-screen.x-theme-light .x-search-top-bar .x-search-top-search-box .x-search-icon-inner svg {
                        fill: #536471 !important;
                    }
                    #x-social-screen.x-theme-light .x-search-top-bar .x-search-top-search-box input {
                        color: #0f1419 !important;
                    }
                    #x-social-screen.x-theme-light .x-search-top-bar .x-search-top-search-box input::placeholder {
                        color: #536471 !important;
                    }
                    #x-social-screen.x-theme-light .x-search-top-bar .x-search-top-settings svg {
                        fill: #0f1419;
                    }
                    #x-social-screen.x-theme-light .x-search-top-bar .x-search-top-settings svg circle {
                        stroke: #0f1419;
                    }
                    #x-social-screen.x-theme-light .x-search-top-bar .x-search-top-settings:hover {
                        background: rgba(0,0,0,0.06);
                    }
                    /* 搜索页激活时隐藏全局顶栏 */
                    #x-social-screen.x-on-search > .x-top-bar {
                        display: none !important;
                    }
                    /* 非搜索页时隐藏搜索顶栏 */
                    #x-social-screen:not(.x-on-search) .x-search-top-bar {
                        display: none !important;
                    }
                    /* 隐藏搜索页原本的search-header */
                    #x-social-screen #x-search-page .search-header {
                        display: none !important;
                    }
                `;
                document.head.appendChild(style);
            }

            const __createSearchTopBar = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return false;

                const searchPage = screen.querySelector('#x-search-page');
                if (!searchPage) return false;

                if (searchPage.querySelector('.x-search-top-bar')) return true;

                const topBar = document.createElement('div');
                topBar.className = 'x-search-top-bar';

                const origAvatar = screen.querySelector('#top-bar-avatar');
                if (origAvatar) {
                    const origImg = origAvatar.querySelector('img') || origAvatar;
                    const src = (origImg && origImg.src) || '';
                    if (src && !src.endsWith('/')) {
                        const searchAvatar = document.createElement('img');
                        searchAvatar.className = 'x-search-top-avatar';
                        searchAvatar.src = src;
                        searchAvatar.alt = '';
                        searchAvatar.onclick = () => { if (typeof switchXPage === 'function') switchXPage('profile'); };
                        topBar.appendChild(searchAvatar);
                    }
                }

                const searchBoxWrapper = document.createElement('div');
                searchBoxWrapper.className = 'x-search-top-search-box';

                const searchIconWrap = document.createElement('span');
                searchIconWrap.className = 'x-search-icon-inner';
                searchIconWrap.innerHTML = '<svg viewBox="0 0 24 24"><path d="M10.25 3.75a6.5 6.5 0 100 13 6.5 6.5 0 000-13zm-8.25 6.5a8.25 8.25 0 1114.59 5.28l4.69 4.69a.75.75 0 11-1.06 1.06l-4.69-4.69A8.25 8.25 0 012 10.25z"/></svg>';
                searchBoxWrapper.appendChild(searchIconWrap);

                const origSearchBox = searchPage.querySelector('.search-header .search-box');
                if (origSearchBox) {
                    const origInput = origSearchBox.querySelector('#search-input');
                    const newInput = document.createElement('input');
                    newInput.type = 'text';
                    newInput.placeholder = '搜索';
                    newInput.addEventListener('input', function() {
                        if (origInput) origInput.value = this.value;
                        if (typeof toggleSearchButton === 'function') toggleSearchButton();
                    });
                    newInput.addEventListener('keydown', function(e) {
                        if (e.key === 'Enter') {
                            if (origInput) origInput.value = this.value;
                            if (typeof performSearch === 'function') performSearch();
                        }
                    });
                    searchBoxWrapper.appendChild(newInput);
                }

                const settingsBtn = document.createElement('button');
                settingsBtn.className = 'x-search-top-settings';
                settingsBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
                settingsBtn.onclick = () => { if (typeof switchXPage === 'function') switchXPage('settings'); };

                topBar.appendChild(searchBoxWrapper);
                topBar.appendChild(settingsBtn);

                searchPage.insertBefore(topBar, searchPage.firstChild);
                return true;
            };

            const __updatePerPageTopBars = (pageName) => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return;

                if (pageName === 'search') {
                    screen.classList.add('x-on-search');
                    __createSearchTopBar();
                    const origInput = screen.querySelector('#search-input');
                    const topInput = screen.querySelector('.x-search-top-search-box input');
                    if (origInput && topInput && !topInput.value && origInput.value) {
                        topInput.value = origInput.value;
                    }
                } else {
                    screen.classList.remove('x-on-search');
                }
            };

            const __wrapSwitchXPage = () => {
                if (typeof window.switchXPage !== 'function') return false;
                if (window.__xSwitchXPageWrapped) return true;
                window.__xSwitchXPageWrapped = true;

                const orig = window.switchXPage;
                const PREV_IDS = ['x-home-page', 'x-search-page', 'x-notifications-page', 'x-messages-page', 'x-profile-page'];
                window.switchXPage = function(pageName) {
                    // 记录当前页面作为上一页（用于设置页返回）：以真正可见的 x-page 为准
                    const visible = [...document.querySelectorAll('#x-social-screen .x-page')]
                        .filter(p => p.id !== 'x-settings-page' && getComputedStyle(p).display !== 'none');
                    const currentPage = visible[visible.length - 1]
                        || document.querySelector('.x-page[style*="display: block"], .x-page[style*="display:block"]');
                    if (currentPage && PREV_IDS.includes(currentPage.id)) {
                        window.__xPrevPage = currentPage.id.replace(/^x-/, '').replace(/-page$/, '');
                    }
                    const result = orig.apply(this, arguments);
                    setTimeout(() => __updatePerPageTopBars(pageName), 10);
                    const screen = document.getElementById('x-social-screen');
                    if (pageName === 'settings') {
                        if (screen) screen.classList.add('x-on-settings');
                        setTimeout(() => {
                            if (typeof window.__xPatchSettingsPageOnce === 'function') window.__xPatchSettingsPageOnce();
                            else if (typeof window.__xPatchSettingsPage === 'function') window.__xPatchSettingsPage();
                        }, 0);
                    } else {
                        if (screen) screen.classList.remove('x-on-settings');
                    }
                    return result;
                };
                return true;
            };

            const __initPerPageTopBars = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return false;

                if (!__wrapSwitchXPage()) {
                    const poll = setInterval(() => {
                        if (__wrapSwitchXPage()) clearInterval(poll);
                    }, 300);
                }

                const pageObserver = new MutationObserver((mutations) => {
                    for (const m of mutations) {
                        if (m.type === 'attributes' && m.attributeName === 'style') {
                            const page = m.target;
                            if (page.classList && page.classList.contains('x-page')) {
                                const display = page.style.display;
                                if (display !== 'none') {
                                    const id = page.id || '';
                                    if (id === 'x-search-page') __updatePerPageTopBars('search');
                                    else if (id === 'x-home-page') __updatePerPageTopBars('home');
                                    else if (id === 'x-notifications-page') __updatePerPageTopBars('notifications');
                                    else if (id === 'x-messages-page') __updatePerPageTopBars('messages');
                                }
                            }
                        }
                    }
                });

                pageObserver.observe(screen, { subtree: true, attributes: true, attributeFilter: ['style'] });
                return true;
            };

            if (!__initPerPageTopBars()) {
                const __check = setInterval(() => { if (__initPerPageTopBars()) clearInterval(__check); }, 500);
            }
        }

        // X应用首页和设置页左上角返回区域（顶部空白处，无图标）
        if (!window.__xHomeBackArea) {
            window.__xHomeBackArea = true;

            if (!document.getElementById('x-home-back-area-style')) {
                const style = document.createElement('style');
                style.id = 'x-home-back-area-style';
                style.textContent = `
                    #x-social-screen .x-home-back-area,
                    #x-social-screen .x-settings-back-area {
                        position: absolute;
                        left: 0;
                        top: 0;
                        width: 80px;
                        height: 60px;
                        z-index: 200;
                        cursor: pointer;
                    }
                    /* 只在首页显示首页返回区域 */
                    #x-social-screen:not(.x-on-home) .x-home-back-area {
                        display: none !important;
                    }
                    /* 只在设置页显示设置页返回区域 */
                    #x-social-screen:not(.x-on-settings) .x-settings-back-area {
                        display: none !important;
                    }
                `;
                document.head.appendChild(style);
            }

            const __createHomeBackArea = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return false;
                const topBar = screen.querySelector('.x-top-bar');
                if (!topBar) return false;
                if (topBar.querySelector('.x-home-back-area')) return true;

                const backArea = document.createElement('div');
                backArea.className = 'x-home-back-area';
                backArea.onclick = () => {
                    if (typeof switchScreen === 'function') switchScreen('home-screen');
                };
                topBar.insertBefore(backArea, topBar.firstChild);
                return true;
            };

            const __updateHomeBackArea = (pageName) => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return;
                if (pageName === 'home') {
                    screen.classList.add('x-on-home');
                    __createHomeBackArea();
                } else {
                    screen.classList.remove('x-on-home');
                }
            };

            // 仅在 pp.js 原切换函数上挂类名（不再给 header 塞透明 div，避免重绘闪烁）
            const __updateSettingsClass = (pageName) => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return;
                if (pageName === 'settings') {
                    screen.classList.add('x-on-settings');
                } else {
                    screen.classList.remove('x-on-settings');
                }
            };

            // MutationObserver 检测页面切换：只处理 home 页（设置页切换已经由 switchXPage 包装直接挂类）
            const __backObserver = new MutationObserver((mutations) => {
                for (const m of mutations) {
                    if (m.type === 'attributes' && m.attributeName === 'style') {
                        const page = m.target;
                        if (page.classList && page.classList.contains('x-page')) {
                            const display = page.style.display;
                            if (display !== 'none') {
                                const id = page.id || '';
                                if (id === 'x-home-page') {
                                    __updateHomeBackArea('home');
                                } else {
                                    __updateHomeBackArea('other');
                                }
                            }
                        }
                    }
                }
            });
            const __startBackObserver = () => {
                const screen = document.getElementById('x-social-screen');
                if (screen) {
                    __backObserver.observe(screen, { subtree: true, attributes: true, attributeFilter: ['style'] });
                    __createHomeBackArea();
                    __updateHomeBackArea('home');
                    return true;
                }
                return false;
            };
            if (!__startBackObserver()) {
                const __check = setInterval(() => { if (__startBackObserver()) clearInterval(__check); }, 500);
            }
        }

        // X应用设置页：预设管理下方添加默认头像管理
        if (!window.__xAvatarSettingsUI) {
            window.__xAvatarSettingsUI = true;

            window.__renderXAvatarSettings = function() {
                const container = document.getElementById('x-avatar-settings-list');
                if (!container) return;

                const customAvatars = (window.db && window.db.xAvatarSettings) || [];

                if (customAvatars.length === 0) {
                    container.innerHTML = '<p style="color:#71767b;font-size:calc(14px * var(--app-font-scale, 1));text-align:center;margin:10px 0;">暂无自定义头像，使用默认头像池</p>';
                    return;
                }

                let html = '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">';
                customAvatars.forEach((url, idx) => {
                    html += `<div style="position:relative;aspect-ratio:1;border-radius:50%;overflow:hidden;border:2px solid #333;">
                        <img src="${url}" style="width:100%;height:100%;object-fit:cover;" alt="avatar">
                        <div onclick="window.__removeXAvatar(${idx})" style="position:absolute;top:-2px;right:-2px;width:20px;height:20px;background:#e0245e;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:calc(12px * var(--app-font-scale, 1));color:#fff;font-weight:bold;">×</div>
                    </div>`;
                });
                html += '</div>';
                container.innerHTML = html;
            };

            window.__removeXAvatar = function(idx) {
                if (!window.db.xAvatarSettings) return;
                window.db.xAvatarSettings.splice(idx, 1);
                if (typeof saveData === 'function') saveData();
                window.__renderXAvatarSettings();
            };

            window.__addXAvatar = function() {
                const input = document.getElementById('x-avatar-url-input');
                if (!input || !input.value.trim()) return;

                const url = input.value.trim();
                if (!window.db.xAvatarSettings) window.db.xAvatarSettings = [];
                window.db.xAvatarSettings.push(url);
                if (typeof saveData === 'function') saveData();
                input.value = '';
                window.__renderXAvatarSettings();
            };

            const __injectAvatarSettings = () => {
                const settingsContent = document.querySelector('#x-settings-page .settings-content');
                if (!settingsContent) return false;
                if (document.getElementById('x-avatar-settings-section')) return true;

                const presetSection = settingsContent.querySelector('.preset-management');
                if (!presetSection) return false;

                const section = document.createElement('div');
                section.id = 'x-avatar-settings-section';
                section.style.cssText = 'margin-top:30px;padding-top:20px;border-top:1px solid #333;';
                section.innerHTML = `
                    <div id="x-avatar-avatar-header" style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;user-select:none;">
                        <h3 style="color:#fff;font-size:calc(18px * var(--app-font-scale, 1));font-weight:700;margin:0;">默认头像管理</h3>
                        <svg id="x-avatar-chevron" viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;fill:#71767b;transition:transform .25s ease;transform:rotate(-90deg);">
                            <g><path d="M7.414 9.757L12 14.343l4.586-4.586 1.414 1.415L12 17.172l-5.414-5.415z"></path></g>
                        </svg>
                    </div>
                    <div id="x-avatar-avatar-body" style="display:none;margin-top:12px;">
                        <div style="display:flex;gap:8px;margin-bottom:15px;">
                            <input id="x-avatar-url-input" type="text" placeholder="输入头像图片URL..." style="flex:1;background:#1a1a1a;border:1px solid #333;border-radius:8px;color:#fff;padding:10px 12px;font-size:calc(14px * var(--app-font-scale, 1));outline:none;min-width:0;" onfocus="this.style.borderColor='var(--x-accent)'" onblur="this.style.borderColor='#333'">
                            <button onclick="window.__addXAvatar()" style="background:var(--x-accent);border:none;border-radius:8px;color:#fff;padding:10px 16px;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0;">添加</button>
                        </div>
                        <div id="x-avatar-settings-list"></div>
                    </div>
                `;

                section.querySelector('#x-avatar-avatar-header').addEventListener('click', () => {
                    const body = document.getElementById('x-avatar-avatar-body');
                    const chev = document.getElementById('x-avatar-chevron');
                    if (!body) return;
                    const expanded = body.style.display !== 'none';
                    body.style.display = expanded ? 'none' : 'block';
                    if (chev) chev.style.transform = expanded ? 'rotate(-90deg)' : 'rotate(0deg)';
                });

                presetSection.parentNode.insertBefore(section, presetSection.nextSibling);
                window.__renderXAvatarSettings();
                return true;
            };

            // 设置页右上角统一保存按钮（只保存本页设置：saveXSettings + saveData）
            window.__xSettingsSaveAll = function () {
                const msgs = [];
                try { if (typeof saveXSettings === 'function') saveXSettings(); } catch (e) { msgs.push('设置保存失败'); }
                try { if (typeof saveData === 'function') saveData(); } catch (e) { /* 默认头像已即时保存，兜底再写一次 */ }
                // 顶部 toast 提示
                const t = document.createElement('div');
                t.textContent = '已保存';
                t.style.cssText = 'position:fixed;top:60px;left:50%;transform:translateX(-50%);background:rgba(29,155,240,.95);color:#fff;padding:10px 20px;border-radius:20px;font-size:calc(14px * var(--app-font-scale, 1));font-weight:600;z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,.3);transition:opacity .25s ease;';
                document.body.appendChild(t);
                setTimeout(() => { t.style.opacity = '0'; }, 1100);
                setTimeout(() => t.remove(), 1400);
            };

            // 设置页全局一次性注入 CSS（复用顶部已定义的统一主题版本，避免两套样式互相覆盖）
            const __injectSettingsLiquidGlass = () => {
                if (typeof window.__xInjectSettingsLiquidGlass === 'function') { window.__xInjectSettingsLiquidGlass(); return; }
                if (document.getElementById('x-settings-liquid-glass')) return;
                const s = document.createElement('style');
                s.id = 'x-settings-liquid-glass';
                s.textContent = `
                    /* ═══════════════════════════════════════
                       设置页 iOS 液态玻璃风格
                       ═══════════════════════════════════════ */
                    /* 页面整体：从纯黑 → 深色玻璃 */
                    #x-settings-page {
                        background-color: #000 !important;
                        position: relative;
                        overflow: hidden;
                    }
                    #x-settings-page::before {
                        content: '';
                        position: absolute; inset: 0;
                        background:
                            radial-gradient(120% 80% at 50% -20%, rgba(56,189,248,.22), transparent 60%),
                            radial-gradient(80% 60% at 100% 0%, rgba(236,72,153,.14), transparent 70%),
                            radial-gradient(90% 60% at 0% 100%, rgba(168,85,247,.14), transparent 70%);
                        pointer-events: none;
                        z-index: 0;
                    }
                    #x-settings-page > * { position: relative; z-index: 1; }

                    /* 顶栏：半透明白 + 强模糊 + 细描边 */
                    #x-settings-page .settings-header {
                        background-color: rgba(28,28,30,0.55) !important;
                        -webkit-backdrop-filter: blur(28px) saturate(1.7) !important;
                        backdrop-filter: blur(28px) saturate(1.7) !important;
                        border-bottom: 1px solid rgba(255,255,255,0.12) !important;
                        position: relative;
                        z-index: 10;
                    }
                    /* 日间模式反色 */
                    .day-mode #x-settings-page .settings-header {
                        background-color: rgba(242,242,247,0.78) !important;
                        border-bottom-color: rgba(0,0,0,0.08) !important;
                    }

                    /* 原生 .settings-back-btn → 液态玻璃胶囊圆形 */
                    #x-settings-page .settings-back-btn {
                        width: 32px; height: 32px;
                        border-radius: 50%;
                        display: inline-flex !important;
                        align-items: center; justify-content: center;
                        background-color: rgba(255,255,255,0.14);
                        border: 1px solid rgba(255,255,255,0.25);
                        -webkit-backdrop-filter: blur(18px) saturate(1.5);
                        backdrop-filter: blur(18px) saturate(1.5);
                        box-shadow: 0 2px 10px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.22);
                        margin-right: 12px !important;
                        cursor: pointer;
                        transition: transform .15s ease, background-color .2s;
                    }
                    #x-settings-page .settings-back-btn:hover {
                        background-color: rgba(255,255,255,0.22);
                        transform: scale(1.06);
                    }
                    #x-settings-page .settings-back-btn:active { transform: scale(0.95); }
                    #x-settings-page .settings-back-btn svg {
                        width: 18px !important; height: 18px !important;
                        fill: #fff !important;
                    }
                    .day-mode #x-settings-page .settings-back-btn {
                        background-color: rgba(0,0,0,0.05);
                        border-color: rgba(0,0,0,0.12);
                        box-shadow: 0 2px 8px rgba(0,0,0,0.08), inset 0 1px 0 rgba(255,255,255,0.6);
                    }
                    .day-mode #x-settings-page .settings-back-btn svg { fill: #0f1419 !important; }

                    /* settings-section 卡片：液态玻璃圆角 */
                    #x-settings-page .settings-section {
                        background-color: rgba(255,255,255,0.06) !important;
                        -webkit-backdrop-filter: blur(22px) saturate(1.5);
                        backdrop-filter: blur(22px) saturate(1.5);
                        border: 1px solid rgba(255,255,255,0.1) !important;
                        border-radius: 18px !important;
                        padding: 12px 16px !important;
                        margin: 10px 0 !important;
                        box-shadow: 0 6px 20px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.12);
                    }
                    .day-mode #x-settings-page .settings-section {
                        background-color: rgba(255,255,255,0.72) !important;
                        border-color: rgba(0,0,0,0.06) !important;
                        box-shadow: 0 4px 16px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.9);
                    }

                    /* settings-buttons 大按钮也玻璃化 */
                    #x-settings-page .settings-buttons > button {
                        border-radius: 20px !important;
                        border: 1px solid rgba(255,255,255,0.18) !important;
                        -webkit-backdrop-filter: blur(18px) saturate(1.4);
                        backdrop-filter: blur(18px) saturate(1.4);
                    }

                    /* 折叠头行 */
                    #x-avatar-avatar-header {
                        padding: 10px 4px !important;
                    }
                `;
                document.head.appendChild(s);
            };

            // 补丁函数：设置页显示后清理右上角图标 + 注入保存按钮 + 隐藏底部保存
            const __patchSettingsPageOnce = () => {
                const page = document.getElementById('x-settings-page');
                if (!page || page.style.display === 'none') return false;
                if (page.dataset.patched === '1') return true;
                const header = page.querySelector('.settings-header');
                if (!header) return false;

                // 先注入液态玻璃 CSS
                __injectSettingsLiquidGlass();

                // 1. 删除审核 / 语言切换 两个按钮
                document.getElementById('review-toggle-btn')?.remove();
                document.getElementById('language-toggle-btn')?.remove();

                // 2. 右上角插入保存按钮（放在现有右按钮容器里）
                const rightBtnBox = header.querySelector(':scope > div:last-child');
                if (rightBtnBox && !rightBtnBox.querySelector('#x-header-save-btn')) {
                    const saveBtn = document.createElement('button');
                    saveBtn.id = 'x-header-save-btn';
                    saveBtn.type = 'button';
                    saveBtn.onclick = () => window.__xSettingsSaveAll();
                    saveBtn.textContent = '保存';
                    saveBtn.style.cssText = 'cursor:pointer;padding:6px 14px;border-radius:16px;background-color:var(--x-accent);color:#fff;border:none;font-size:calc(13px * var(--app-font-scale, 1));font-weight:700;transition:background-color .2s;white-space:nowrap;';
                    saveBtn.onmouseover = () => { saveBtn.style.backgroundColor = '#1a8cd8'; };
                    saveBtn.onmouseout = () => { saveBtn.style.backgroundColor = 'var(--x-accent)'; };
                    rightBtnBox.prepend(saveBtn);
                }

                // 3. 隐藏 settings-buttons 里前两个保存按钮，保留导入/导出
                const sb = page.querySelector('.settings-buttons');
                if (sb) {
                    const allChildren = Array.from(sb.children);
                    let hidden = 0;
                    for (const c of allChildren) {
                        const txt = (c.textContent || '').trim();
                        if ((txt === '保存设置' || txt.startsWith('保存为预设')) && hidden < 2) {
                            c.style.display = 'none';
                            hidden++;
                        }
                    }
                }

                // 4. 重写原生 settings-back-btn 的返回逻辑（默认回 home，改成回上一页）
                const nativeBack = page.querySelector('.settings-back-btn');
                if (nativeBack) {
                    nativeBack.onclick = (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        if (typeof switchXPage === 'function') {
                            const prevPage = window.__xPrevPage || 'home';
                            switchXPage(prevPage);
                        }
                        return false;
                    };
                }

                // 5. 默认头像注入
                __injectAvatarSettings();

                page.dataset.patched = '1';
                return true;
            };
            // 暴露给 switchXPage 包装（两者不在同一个块级作用域）
            window.__xPatchSettingsPage = __patchSettingsPageOnce;
            // 兜底：未经 switchXPage 直接显示设置页时也补齐补丁
            setInterval(() => {
                const page = document.getElementById('x-settings-page');
                if (page && page.style.display !== 'none') __patchSettingsPageOnce();
            }, 700);
        }

        // X应用四页面精修V2：FAB固定蓝/页标题/铃铛/空状态居中/私信页「全部」液态玻璃按钮弹窗/搜索页下移
        if (!window.__xPerPageV2) {
            window.__xPerPageV2 = true;

            if (!document.getElementById('x-per-page-v2-style')) {
                const style = document.createElement('style');
                style.id = 'x-per-page-v2-style';
                style.textContent = `
                    /* ── 发帖按钮固定为调色盘第一蓝（#1d9bf0），加号白色，不受换色/主题影响 ── */
                    #x-social-screen .compose-btn {
                        background-color: #1d9bf0 !important;
                    }
                    #x-social-screen .compose-btn svg path {
                        stroke: #fff !important;
                    }
                    #x-social-screen #refresh-messages-btn {
                        background-color: #1d9bf0 !important;
                    }

                    /* ── 通知/私信页顶栏与首页同一水平线（头像/标题/图标对齐 78px 基准线） ──
                       （曾用 --x-bar-mid:112px 单独下移通知/私信页，现已取消，四页统一） ── */

                    /* ── 通知页「全部/提及」行上移：与首页「为你推荐/正在关注」同高（清掉原版 44px 顶部内边距） ── */
                    #x-social-screen .notifications-tabs {
                        padding-top: 0 !important;
                    }

                    /* ── 直播按钮只在首页显示 ── */
                    #x-social-screen:not(.x-on-home) .x-top-bar .x-live-btn {
                        display: none !important;
                    }

                    /* ── 设置/刷新图标在私信页隐藏（设置只在首页/搜索/通知显示） ── */
                    #x-social-screen.x-on-messages .x-top-bar .x-refresh-btn,
                    #x-social-screen.x-on-messages .x-top-bar .x-settings {
                        display: none !important;
                    }

                    /* ── 首页/通知页右上角刷新图标去掉，改由顶部中间图标刷新 ── */
                    #x-social-screen.x-on-home .x-top-bar .x-refresh-btn,
                    #x-social-screen.x-on-notifications .x-top-bar .x-refresh-btn {
                        display: none !important;
                    }
                    #x-social-screen.x-on-home .x-top-bar .x-logo-center,
                    #x-social-screen.x-on-notifications .x-top-bar .x-logo-center {
                        cursor: pointer !important;
                    }

                    /* ── 顶部中央页标题（通知/聊天），白色，日间模式反黑 ── */
                    #x-social-screen .x-page-title {
                        color: #fff;
                        font-size: calc(18px * var(--app-font-scale, 1));
                        font-weight: 700;
                        letter-spacing: 1px;
                        white-space: nowrap;
                        user-select: none;
                    }
                    #x-social-screen.day-mode .x-page-title {
                        color: #0f1419;
                    }

                    /* ── 通知页「全部」标签左侧铃铛（底栏第3个图标同款） ── */
                    #x-social-screen .notification-tab .x-tab-bell {
                        display: inline-flex;
                        align-items: center;
                        margin-right: 6px;
                        vertical-align: -2px;
                    }
                    #x-social-screen .notification-tab .x-tab-bell svg {
                        width: 16px;
                        height: 16px;
                        fill: currentColor;
                        display: block;
                    }

                    /* ── 通知页空状态强制水平居中 ── */
                    #x-social-screen #x-notifications-page [id^="notifications-"][id$="-content"] > div {
                        align-items: center !important;
                        justify-content: center !important;
                        text-align: center !important;
                        margin: 0 auto !important;
                    }

                    /* ── 搜索页顶栏整体下移 ── */
                    #x-social-screen .x-search-top-bar {
                        padding-top: 64px !important;
                    }

                    /* ── 私信页右上角「全部」圆形液态玻璃按钮 ── */
                    #x-social-screen .x-msg-all-btn {
                        position: absolute;
                        right: 15px;
                        top: var(--x-bar-mid, 78px);
                        transform: translateY(-50%);
                        z-index: 120;
                        width: 44px;
                        height: 44px;
                        border-radius: 50%;
                        display: none;
                        align-items: center;
                        justify-content: center;
                        color: #fff;
                        font-size: calc(13px * var(--app-font-scale, 1));
                        font-weight: 700;
                        letter-spacing: 1px;
                        cursor: pointer;
                        user-select: none;
                        background: rgba(255,255,255,0.14);
                        border: 1px solid rgba(255,255,255,0.35);
                        -webkit-backdrop-filter: blur(20px) saturate(1.7);
                        backdrop-filter: blur(20px) saturate(1.7);
                        box-shadow: 0 4px 16px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.25);
                    }
                    #x-social-screen.x-on-messages .x-msg-all-btn { display: flex; }
                    #x-social-screen.day-mode .x-msg-all-btn {
                        color: #0f1419;
                        background: rgba(255,255,255,0.55);
                        border-color: rgba(0,0,0,0.1);
                        box-shadow: 0 4px 16px rgba(0,0,0,0.12), inset 0 1px 0 rgba(255,255,255,0.8);
                    }

                    /* ── 「全部」液态玻璃弹窗 ── */
                    #x-social-screen .x-msg-all-pop {
                        position: absolute;
                        right: 15px;
                        top: calc(var(--x-bar-mid, 78px) + 30px);
                        z-index: 130;
                        display: none;
                        flex-direction: column;
                        min-width: 156px;
                        border-radius: 18px;
                        overflow: hidden;
                        background: rgba(28,28,30,0.55);
                        border: 1px solid rgba(255,255,255,0.28);
                        -webkit-backdrop-filter: blur(30px) saturate(1.8);
                        backdrop-filter: blur(30px) saturate(1.8);
                        box-shadow: 0 16px 44px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.2);
                    }
                    #x-social-screen .x-msg-all-pop.open {
                        display: flex;
                        animation: x-msg-pop .18s cubic-bezier(.2,.9,.3,1.2);
                    }
                    #x-social-screen.day-mode .x-msg-all-pop {
                        background: rgba(255,255,255,0.72);
                        border-color: rgba(0,0,0,0.08);
                        box-shadow: 0 16px 44px rgba(0,0,0,0.16);
                    }
                    @keyframes x-msg-pop {
                        from { opacity: 0; transform: translateY(-8px) scale(.95); }
                        to { opacity: 1; transform: none; }
                    }
                    #x-social-screen .x-msg-all-pop .x-pop-item {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        padding: 13px 18px;
                        color: #fff;
                        font-size: calc(14px * var(--app-font-scale, 1));
                        font-weight: 600;
                        cursor: pointer;
                    }
                    #x-social-screen .x-msg-all-pop .x-pop-item:active {
                        background: rgba(255,255,255,0.14);
                    }
                    #x-social-screen.day-mode .x-msg-all-pop .x-pop-item { color: #0f1419; }
                    #x-social-screen.day-mode .x-msg-all-pop .x-pop-item:active { background: rgba(0,0,0,0.06); }
                    #x-social-screen .x-msg-all-pop .x-pop-item svg {
                        width: 18px;
                        height: 18px;
                        fill: currentColor;
                        flex-shrink: 0;
                    }
                `;
                document.head.appendChild(style);
            }

            const __xXLogoSvg = '<svg viewBox="0 0 24 24" aria-label="X" style="width:30px;height:30px;display:block;fill:var(--x-text-primary,#fff);"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H2.25l7.73-8.835L1.679 2.25H8.32l4.713 6.231zm-1.161 17.521h1.833L7.084 4.126H5.117z"/></svg>';
            const __xBellSvg = '<svg viewBox="0 0 24 24"><g><path d="M19.993 9.042C19.48 5.017 16.054 2 11.996 2s-7.49 3.021-7.999 7.051L2.866 18H7.1c.463 2.282 2.481 4 4.9 4s4.437-1.718 4.9-4h4.236l-1.143-8.958zM12 20c-1.306 0-2.417-.835-2.829-2h5.658c-.412 1.165-1.523 2-2.829 2zm-6.866-4l.847-6.698C6.364 6.272 8.941 4 11.996 4s5.627 2.268 6.013 5.302l.847 6.698h-7.722z"></path></g></svg>';
            const __xRefreshSvg = '<svg viewBox="0 0 24 24"><path d="M17.65 6.35A7.958 7.958 0 0012 4c-4.42 0-7.99 3.58-8 8h3a5 5 0 015-5c1.38 0 2.63.56 3.54 1.47L13 11h7V4l-2.35 2.35zM20 13h-3a5 5 0 01-5 5c-1.38 0-2.63-.56-3.54-1.47L11 13H4v7l2.35-2.35A7.958 7.958 0 0012 20c4.42 0 8-3.58 8-8z"></path></svg>';
            const __xPageTitles = { 'x-notifications-page': '通知', 'x-messages-page': '聊天' };
            const __xPageKeys = {
                'x-home-page': 'home', 'x-search-page': 'search',
                'x-notifications-page': 'notifications', 'x-messages-page': 'messages'
            };

            const __syncPageUi = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return;

                /* 当前可见页面 → 页面 class */
                const visible = [...screen.querySelectorAll('.x-page')].find(p => p.style.display !== 'none');
                const key = visible ? (__xPageKeys[visible.id] || '') : '';
                ['x-on-home', 'x-on-search', 'x-on-notifications', 'x-on-messages'].forEach(c => {
                    const want = c === 'x-on-' + key;
                    if (want !== screen.classList.contains(c)) {
                        if (want) screen.classList.add(c); else screen.classList.remove(c);
                    }
                });

                /* 顶部中央：首页 X logo ↔ 通知/私信页白色页标题 */
                const logo = screen.querySelector('.x-top-bar .x-logo-center');
                if (logo) {
                    const title = visible ? (__xPageTitles[visible.id] || '') : '';
                    if ((logo.dataset.pageTitle || '') !== title) {
                        logo.dataset.pageTitle = title;
                        logo.innerHTML = title
                            ? `<span class="x-page-title">${title}</span>`
                            : __xXLogoSvg;
                    }
                    // 顶部中间图标点击 → 刷新（接管原右上角刷新按钮）
                    // 首页是 X logo、通知页是「通知」标题，共用同一个元素，按当前页判断
                    if (!logo.dataset.refreshBound) {
                        logo.dataset.refreshBound = '1';
                        logo.addEventListener('click', () => {
                            if (screen.classList.contains('x-on-home') || screen.classList.contains('x-on-notifications')) {
                                if (typeof window.refreshXTweets === 'function') window.refreshXTweets();
                            }
                        });
                    }
                }

                /* 通知页「全部」标签注入铃铛 */
                const tabAll = screen.querySelector('#x-notifications-page .notification-tab span[data-i18n="notificationsTabAll"]');
                if (tabAll && !tabAll.parentElement.querySelector('.x-tab-bell')) {
                    const bell = document.createElement('span');
                    bell.className = 'x-tab-bell';
                    bell.innerHTML = __xBellSvg;
                    tabAll.parentElement.insertBefore(bell, tabAll);
                }

                /* 通知页 FAB：换成首页同款白色加号 */
                const notifFab = document.getElementById('refresh-messages-btn');
                if (notifFab && !notifFab.dataset.plusIcon) {
                    notifFab.dataset.plusIcon = '1';
                    notifFab.innerHTML = '<svg viewBox="0 0 24 24" style="width:24px;height:24px;display:block;"><g><path d="M12 4L12 20M4 12L20 12" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"></path></g></svg>';
                }

                /* 搜索页设置图标：换成首页顶栏同款齿轮 */
                const searchSettings = screen.querySelector('.x-search-top-settings');
                const homeGear = screen.querySelector('.x-top-bar .x-settings svg');
                if (searchSettings && homeGear && searchSettings.dataset.gearSwap !== '1') {
                    searchSettings.dataset.gearSwap = '1';
                    searchSettings.innerHTML = homeGear.outerHTML;
                    const svg = searchSettings.querySelector('svg');
                    if (svg) svg.removeAttribute('style');
                }

                /* 私信页「全部」按钮 + 液态玻璃弹窗（只建一次） */
                if (!document.getElementById('x-msg-all-btn')) {
                    const btn = document.createElement('div');
                    btn.id = 'x-msg-all-btn';
                    btn.className = 'x-msg-all-btn';
                    btn.textContent = '全部';
                    const pop = document.createElement('div');
                    pop.id = 'x-msg-all-pop';
                    pop.className = 'x-msg-all-pop';
                    pop.innerHTML = `<div class="x-pop-item" id="x-msg-refresh-item">${__xRefreshSvg}<span>刷新</span></div>`;
                    screen.appendChild(btn);
                    screen.appendChild(pop);
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        pop.classList.toggle('open');
                    });
                    pop.addEventListener('click', e => e.stopPropagation());
                    document.getElementById('x-msg-refresh-item').addEventListener('click', () => {
                        pop.classList.remove('open');
                        const refreshBtn = screen.querySelector('.x-top-bar .x-refresh-btn');
                        if (refreshBtn) refreshBtn.click();
                    });
                    document.addEventListener('click', () => pop.classList.remove('open'));
                }
            };

            // ============ 私信聊天详情页：按参考图重排 ============
            const __MSG_VERIFIED_SVG = '<svg class="x-dm-verified" viewBox="0 0 24 24" style="width:15px;height:15px;min-width:15px;fill:#1d9bf0;display:inline-block;vertical-align:middle;"><g><path d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81C14.67 2.63 13.43 1.75 12 1.75s-2.67.88-3.34 2.19c-1.39-.46-2.9-.2-3.91.81s-1.27 2.52-.81 3.91c-1.31.67-2.19 1.91-2.19 3.34s.88 2.67 2.19 3.34c-.46 1.39-.2 2.9.81 3.91s2.52 1.27 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.67-.88 3.34-2.19c1.39.46 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.34 2.34 4.98-4.98 1.41 1.42z"></path></g></svg>';
            const __MSG_MIC_SVG = '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:var(--x-text-secondary);display:block;"><g><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5-3c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"></path></g></svg>';
            // 私信页返回按钮：小于号 chevron（与主页返回一致）
            const __DM_CHEVRON = 'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z';
            // 私信页视频图标：实心摄像机（圆角机身+右侧镜头），比原 X 图标更像视频
            const __DM_VIDEO_PATH = 'M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z';
            if (!window.__xMsgDetailPatched) {
                window.__xMsgDetailPatched = true;
                const css = document.createElement('style');
                css.id = 'x-msg-detail-skin-style';
                css.textContent = `
                    /* 顶栏：头像/昵称/未加密 */
                    #x-message-detail-page{ z-index:60 !important; }
                    #x-message-detail-page .message-detail-header{ padding-top:55px !important; }
                    #x-message-detail-page #message-detail-top-avatar{ width:34px !important; height:34px !important; }
                    #x-message-detail-page .x-dm-avatar-verified{
                        position:absolute !important; left:26px !important; top:30px !important;
                        width:13px !important; height:13px !important; z-index:2 !important;
                        background:var(--x-bg-primary) !important; border-radius:50% !important;
                        display:flex !important; align-items:center !important; justify-content:center !important;
                    }
                    #x-message-detail-page .x-dm-avatar-verified svg{ width:13px !important; height:13px !important; fill:#1d9bf0 !important; display:block !important; }
                    #x-message-detail-page .x-dm-name-wrap{ display:flex; flex-direction:column; gap:1px; min-width:0; }
                    #x-message-detail-page .x-dm-name-line{ display:flex; align-items:center; gap:4px; }
                    #x-message-detail-page #message-detail-top-name{ font-size:calc(16px * var(--app-font-scale, 1)) !important; font-weight:700 !important; color:var(--x-text-primary) !important; }
                    #x-message-detail-page .x-dm-lock{ display:flex; align-items:center; gap:3px; font-size:calc(13px * var(--app-font-scale, 1)); color:var(--x-text-secondary) !important; }
                    #x-message-detail-page .x-dm-lock svg{ width:13px; height:13px; fill:var(--x-text-secondary) !important; }
                    /* 资料区：去掉大头像/名字/@handle/bio，只留加入时间+关注者+按钮 */
                    #x-message-detail-page #message-detail-scrollable > div:first-child{
                        padding:20px 16px 22px !important;
                    }
                    #x-message-detail-page #message-detail-avatar,
                    #x-message-detail-page #message-detail-name,
                    #x-message-detail-page #message-detail-handle,
                    #x-message-detail-page #message-detail-bio{
                        display:none !important;
                    }
                    #x-message-detail-page #message-detail-name,
                    #x-message-detail-page #message-detail-handle,
                    #x-message-detail-page #message-detail-bio{
                        width:0 !important; height:0 !important; margin:0 !important; overflow:hidden !important;
                    }
                    #x-message-detail-page .x-dm-join,
                    #x-message-detail-page #message-detail-followers{
                        text-align:center !important; color:var(--x-text-secondary) !important;
                        font-size:calc(15px * var(--app-font-scale, 1)) !important; line-height:1.5 !important; margin:0 auto 2px !important;
                    }
                    #x-message-detail-page .x-dm-profile-btn{
                        display:block !important; margin:16px auto 0 !important;
                        background:var(--x-bg-secondary) !important; color:var(--x-text-primary) !important;
                        border:none !important; border-radius:9999px !important;
                        padding:11px 24px !important; font-size:calc(15px * var(--app-font-scale, 1)) !important; font-weight:700 !important;
                        cursor:pointer !important;
                    }
                    /* 消息区日期胶囊：参考图中日期在资料区，这里隐藏原生胶囊 */
                    #x-message-detail-page .x-dm-date-pill{ display:none !important; }
                    /* 气泡下的相对时间（刚刚/x分钟前等）：隐藏，改用居中时间戳分隔线 */
                    #x-message-detail-page .message-item.x-dm-time-hidden > div:last-child{ display:none !important; }
                    /* 居中时间戳分隔线（X 样式：上午 7:38 · 2026年12月1日） */
                    #x-message-detail-page .x-dm-time-divider{ text-align:center !important; margin:18px 0 14px !important; }
                    #x-message-detail-page .x-dm-time-divider span{ font-size:calc(13px * var(--app-font-scale, 1)) !important; font-weight:400 !important; color:var(--x-text-secondary) !important; }
                    /* 资料区底部白线（容器 border-bottom）去掉 */
                    #x-message-detail-page #message-detail-scrollable > div:first-child{ border-bottom:none !important; }
                    /* 底部输入栏：加号在框外、占位灰字、麦克风 */
                    #x-message-detail-page .message-input-area{ padding:10px 12px !important; background:var(--x-bg-primary) !important; position:relative !important; }
                    #x-message-detail-page .message-input-area > div[style*="border-radius: 20px"]{ margin-left:48px !important; padding:5px 12px !important; }
                    #x-message-detail-page #message-add-btn{
                        position:fixed !important; left:16px !important; bottom:14px !important;
                        z-index:30 !important; width:34px !important; height:34px !important;
                        border-radius:50% !important; background:var(--x-bg-secondary) !important;
                        display:flex !important; align-items:center !important; justify-content:center !important;
                    }
                    #x-message-detail-page #message-add-btn svg{ width:20px !important; height:20px !important; fill:var(--x-text-primary) !important; }
                    #x-message-detail-page #message-input{ color:var(--x-text-primary) !important; }
                    #x-message-detail-page #message-input::placeholder{ color:var(--x-text-secondary) !important; }
                    #x-message-detail-page #message-send-btn{
                        width:34px !important; height:34px !important; border-radius:50% !important;
                        background:transparent !important; padding:0 !important; display:flex !important;
                        align-items:center !important; justify-content:center !important;
                    }
                    #x-message-detail-page #message-send-btn > svg{ display:none !important; }
                    #x-message-detail-page .x-dm-mic{ display:flex !important; align-items:center !important; justify-content:center !important; }
                `;
                document.head.appendChild(css);
            }
            const __skinMessageDetail = () => {
                // 钩住 openMessageDetail（无论聊天页是否可见都要装，否则首次打开时捕获不到 chat）
                if (typeof window.openMessageDetail === 'function' && !window.openMessageDetail.__xDmHooked) {
                    const __origOpenDM = window.openMessageDetail;
                    window.openMessageDetail = async function (chat, type) {
                        window.__xDMCurrentChat = chat;
                        window.__xDMCurrentType = type;
                        return __origOpenDM.apply(this, arguments);
                    };
                    window.openMessageDetail.__xDmHooked = true;
                }
                const pg = document.getElementById('x-message-detail-page');
                const visible = pg && pg.style.display !== 'none';
                // 聊天页打开时隐藏首页顶栏（真机左上角会透出首页头像），关闭时恢复
                const homeTopBar = document.querySelector('#x-social-screen > .x-top-bar');
                if (homeTopBar) {
                    if (visible) {
                        if (!homeTopBar.dataset.xDmHidden) { homeTopBar.style.setProperty('display', 'none', 'important'); homeTopBar.dataset.xDmHidden = '1'; }
                    } else if (homeTopBar.dataset.xDmHidden) {
                        homeTopBar.style.removeProperty('display');
                        delete homeTopBar.dataset.xDmHidden;
                    }
                }
                if (!pg || !visible) return;
                // 返回按钮：带横杆箭头 → 小于号 chevron
                const backBtn = pg.querySelector('.message-detail-header > div:first-child');
                if (backBtn) {
                    const bp = backBtn.querySelector('svg path');
                    if (bp && bp.getAttribute('d') !== __DM_CHEVRON) bp.setAttribute('d', __DM_CHEVRON);
                }
                // 视频图标：换成更明显的实心摄像机（电话图标不动）
                pg.querySelectorAll('.message-detail-header svg path').forEach(p => {
                    const d = p.getAttribute('d') || '';
                    if (d.startsWith('M3 5.5C3 4.119') && d !== __DM_VIDEO_PATH) p.setAttribute('d', __DM_VIDEO_PATH);
                });
                // 顶栏：昵称 + 蓝勾 + 未加密
                const topName = document.getElementById('message-detail-top-name');
                if (topName && !topName.dataset.xDmDone) {
                    topName.dataset.xDmDone = '1';
                    const name = topName.textContent.trim();
                    const wrap = document.createElement('div'); wrap.className = 'x-dm-name-wrap';
                    const line = document.createElement('div'); line.className = 'x-dm-name-line';
                    const span = document.createElement('span'); span.id = 'message-detail-top-name';
                    span.textContent = name; span.style.cssText = topName.style.cssText;
                    span.dataset.xDmDone = '1';
                    line.appendChild(span);
                    line.insertAdjacentHTML('beforeend', __MSG_VERIFIED_SVG);
                    const lock = document.createElement('div'); lock.className = 'x-dm-lock';
                    lock.innerHTML = '<svg viewBox="0 0 24 24"><path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zM9 6c0-1.66 1.34-3 3-3s3 1.34 3 3v2H9V6zm3 12c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"></path></svg><span>未加密</span>';
                    wrap.appendChild(line); wrap.appendChild(lock);
                    topName.replaceWith(wrap);
                }
                // 头像右下角蓝勾徽章
                const topAvatar = document.getElementById('message-detail-top-avatar');
                if (topAvatar && topAvatar.parentElement && !topAvatar.parentElement.querySelector('.x-dm-avatar-verified')) {
                    const b = document.createElement('span'); b.className = 'x-dm-avatar-verified';
                    b.innerHTML = __MSG_VERIFIED_SVG;
                    const svg = b.querySelector('svg'); if (svg) { svg.style.width = '13px'; svg.style.height = '13px'; svg.style.minWidth = '13px'; }
                    topAvatar.parentElement.style.position = 'relative';
                    topAvatar.insertAdjacentElement('afterend', b);
                }
                // 资料区：加入时间 + 关注者 + 查看个人资料按钮
                const scroller = document.getElementById('message-detail-scrollable');
                const profile = scroller && scroller.firstElementChild;
                if (profile && !profile.dataset.xDmDone) {
                    profile.dataset.xDmDone = '1';
                    const join = document.createElement('div'); join.className = 'x-dm-join'; join.textContent = '加入于 2026年6月';
                    const followers = document.getElementById('message-detail-followers');
                    if (followers) join.insertAdjacentElement('afterend', followers);
                    else profile.appendChild(join);
                    // join 要排到 followers 前面
                    if (followers) profile.insertBefore(join, followers);
                    const btn = document.createElement('button'); btn.className = 'x-dm-profile-btn'; btn.textContent = '查看个人资料';
                    btn.addEventListener('click', e => {
                        e.stopPropagation();
                        const c = window.__xDMCurrentChat;
                        if (typeof openAccountProfileFromDM === 'function' && c) {
                            openAccountProfileFromDM(c, c.senderProfile);
                        } else if (typeof openAccountProfile === 'function' && c && c.user) {
                            openAccountProfile(c.user.name, c.user.handle, c.user.avatar, { source: 'dm' });
                        }
                    });
                    profile.appendChild(btn);
                }
                // 消息区日期胶囊加类以便隐藏
                const content = document.getElementById('message-detail-content');
                if (content) {
                    [...content.children].forEach(ch => {
                        if (/^\d{4}年\d{1,2}月\d{1,2}日$/.test((ch.textContent || '').trim())) ch.classList.add('x-dm-date-pill');
                    });
                    // 气泡下的相对时间（刚刚/x分钟前）隐藏 + 居中时间戳分隔线
                    const items = [...content.querySelectorAll('.message-item')];
                    items.forEach(it => {
                        const kids = [...it.children];
                        const last = kids[kids.length - 1];
                        if (kids.length >= 2 && last && last.tagName === 'DIV' && last.textContent.trim().length <= 12) {
                            last.style.setProperty('display', 'none', 'important');
                            it.classList.add('x-dm-time-hidden');
                        }
                    });
                    // 居中时间戳分隔线：首条消息 + 相邻消息间隔超 5 分钟/跨天时插入
                    // 时间来源优先级：聊天对象 messages[].timestamp > 首次见到该消息时的时钟
                    const chatId = (window.__xDMCurrentChat && window.__xDMCurrentChat.id) || '_';
                    if (!window.__xDmMsgTs) window.__xDmMsgTs = {};
                    const tsMap = window.__xDmMsgTs[chatId] = window.__xDmMsgTs[chatId] || {};
                    const sig = chatId + ':' + items.map(it => it.dataset.messageId).join(',');
                    // pp.js 重渲染会清掉 divider 元素，所以即使 sig 未变也要在缺失时重建
                    const hasDividers = !!content.querySelector('[data-x-dm-divider]');
                    if (sig !== content.dataset.xDmDividerSig || !hasDividers) {
                        content.dataset.xDmDividerSig = sig;
                        content.querySelectorAll('[data-x-dm-divider]').forEach(e => e.remove());
                        const msgs = (window.__xDMCurrentChat && window.__xDMCurrentChat.messages) || [];
                        const __fmtTs = ts => {
                            const d = new Date(ts), now = new Date();
                            const h = d.getHours();
                            const ampm = h < 12 ? '上午' : '下午';
                            const h12 = h % 12 === 0 ? 12 : h % 12;
                            const time = `${ampm} ${h12}:${String(d.getMinutes()).padStart(2, '0')}`;
                            // 今天只显示几点；今年内不写年份；跨年才写年份
                            if (d.toDateString() === now.toDateString()) return time;
                            const md = `${d.getMonth() + 1}月${d.getDate()}日`;
                            return d.getFullYear() === now.getFullYear() ? `${md} ${time}` : `${d.getFullYear()}年${md} ${time}`;
                        };
                        let lastTs = 0;
                        items.forEach(it => {
                            const mid = it.dataset.messageId || '';
                            const m = /^msg_idx_(\d+)$/.exec(mid);
                            const idx = m ? parseInt(m[1], 10) : -1;
                            const msg = idx >= 0 ? msgs[idx] : null;
                            let ts = msg && msg.timestamp ? msg.timestamp : (tsMap[mid] || 0);
                            if (!ts) { ts = Date.now(); tsMap[mid] = ts; }
                            const show = lastTs === 0 || ts - lastTs > 5 * 60 * 1000 || new Date(ts).toDateString() !== new Date(lastTs).toDateString();
                            if (show) {
                                const dv = document.createElement('div');
                                dv.className = 'x-dm-time-divider';
                                dv.dataset.xDmDivider = '1';
                                const sp = document.createElement('span');
                                sp.textContent = __fmtTs(ts);
                                dv.appendChild(sp);
                                it.parentElement.insertBefore(dv, it);
                            }
                            lastTs = ts;
                        });
                    }
                }
                // 输入栏：占位 + 麦克风（加号外移由 CSS 处理）
                // 注意：页面里有两个 #message-input（隐藏的 input + 可见的 textarea），全部处理
                pg.querySelectorAll('#message-input').forEach(input => {
                    if (input.hasAttribute('data-i18n-placeholder')) input.removeAttribute('data-i18n-placeholder');
                    if (input.getAttribute('placeholder') !== '未加密') input.setAttribute('placeholder', '未加密');
                    // 高度修复：textarea 未设 rows（默认 2 行）+ pp.js 内联 min-height:36px，空框被撑到 ~50px
                    if (input.tagName === 'TEXTAREA' && !input.dataset.xDmAutoGrow) {
                        input.dataset.xDmAutoGrow = '1';
                        input.setAttribute('rows', '1');
                        input.style.setProperty('min-height', '24px', 'important');
                        const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; };
                        input.addEventListener('input', grow);
                        grow();
                    }
                });
                pg.querySelectorAll('#message-send-btn').forEach(send => {
                    if (!send.querySelector('.x-dm-mic')) {
                        const mic = document.createElement('span'); mic.className = 'x-dm-mic'; mic.innerHTML = __MSG_MIC_SVG;
                        send.appendChild(mic);
                    }
                });
            };

            const __startV2 = () => {
                const screen = document.getElementById('x-social-screen');
                if (!screen) return false;
                new MutationObserver(__syncPageUi).observe(screen, { subtree: true, attributes: true, attributeFilter: ['style', 'class'], childList: true });
                __syncPageUi();
                return true;
            };
            if (!__startV2()) {
                const __check = setInterval(() => { if (__startV2()) clearInterval(__check); }, 500);
            }
            // 聊天详情皮肤：低频轮询（不放 MutationObserver，避免自触发死循环）
            if (!window.__xMsgDetailTimer) {
                window.__xMsgDetailTimer = setInterval(() => { try { __skinMessageDetail(); } catch(e) {} }, 600);
            }
        }

        // var db 是全局变量，挂载在 window 上
        if (typeof window.db === 'undefined' || !window.db) {
            // db.js 尚未执行完成（理论上不会发生，因为本脚本在其后加载）
            setTimeout(installBridge, 50);
            return;
        }
        if (window.db.__xBridgeReady) return;

        // ---------- chats 虚拟表：miemie 角色 + 群组 → k-main 聊天记录格式 ----------
        function mapChar(c) {
            return {
                id: c.id,
                name: c.remarkName || c.name || '角色',
                isGroup: false,
                settings: {
                    aiAvatar: c.avatar || '',
                    aiPersona: c.persona || '',
                    myPersona: c.myPersona || '',
                    myName: c.myName || ''
                },
                persona: c.persona || '',
                myPersona: c.myPersona || '',
                myName: c.myName || ''
            };
        }
        function mapGroup(g) {
            return {
                id: g.id,
                name: g.name || g.groupName || '群聊',
                isGroup: true,
                settings: {
                    aiAvatar: g.avatar || g.groupAvatar || ''
                }
            };
        }

        const chatsTable = {
            async toArray() {
                const chars = (window.db.characters || []).map(mapChar);
                const groups = (window.db.groups || []).map(mapGroup);
                return chars.concat(groups);
            },
            async get(id) {
                const all = await chatsTable.toArray();
                return all.find(c => c.id === id) || undefined;
            },
            async put() { /* 只读视图，忽略写入 */ },
            async bulkPut() { /* 只读视图 */ },
            async delete() { /* 只读视图 */ }
        };

        // ---------- apiConfig 虚拟表：miemie 的 apiSettings → k-main 格式 ----------
        // X 应用始终走主 API（副 API 已收敛给「总结」功能专用）
        const apiConfigTable = {
            async get(id) {
                if (id !== 'main') return undefined;
                const s = window.db.apiSettings || {};
                let cfg = { url: s.url, key: s.key, model: s.model };
                if (!cfg.url || !cfg.key || !cfg.model) return undefined;
                return {
                    id: 'main',
                    proxyUrl: cfg.url,
                    apiKey: cfg.key,
                    model: cfg.model,
                    temperature: s.temperatureEnabled ? (s.temperature || 0.8) : 0.8
                };
            },
            async put() { /* 只读视图，API设置请在 miemie 设置页修改 */ },
            async delete() { /* 只读视图 */ }
        };

        window.db.chats = chatsTable;
        window.db.apiConfig = apiConfigTable;
        window.db.__xBridgeReady = true;
        console.log('[XBridge] ✅ X社交适配桥已挂载（chats/apiConfig 虚拟表就绪）');
    }

    // ============ 点赞按钮：heart-container 动画升级（与源版 CSS 一致） ============
    if (!window.__xHeartLikePatched) {
        window.__xHeartLikePatched = true;

        const X_HEART_HTML = '<span class="heart-container"><span class="svg-container">' +
            '<svg class="svg-outline" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>' +
            '<svg class="svg-filled" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>' +
            '<svg class="svg-celebrate" viewBox="0 0 24 24"><path d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.5 16.1l-.15-.13C7.14 14.79 4 11.92 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 3.42-3.14 6.29-7.85 10.47l-.15.12z"/></svg>' +
            '</span></span>';

        // 与按钮状态保持一致；状态未变化时不写 class，避免 MutationObserver 自触发死循环
        const syncLike = (btn) => {
            const hc = btn.querySelector('.heart-container');
            if (!hc) return;
            // pp.js 的 toggleLike 以 data-liked 为唯一状态源；class .liked 只用于配色，
            // 残留时会让取消点赞卡在红心，所以有 data-liked 时一律以它为准。
            const on = btn.hasAttribute('data-liked')
                ? btn.dataset.liked === 'true'
                : btn.classList.contains('liked');
            if (hc.classList.contains('liked') !== on) hc.classList.toggle('liked', on);
        };

        // 把原 like-icon 升级为 heart-container（每个按钮只处理一次）
        const upgradeLike = (btn) => {
            if (!btn || btn.querySelector('.heart-container')) return;
            // pp.js 的 toggleLike 用 btn.querySelector('svg') 改「按钮内第一个 svg」的 path。
            // 若 heart-container 插在最前面，我们的 IG 爱心会被 X 的实心/空心 path 覆盖，
            // 取消点赞后就会变成两层心形叠加。必须排在原生 like-icon（已隐藏）之后。
            let anchor = btn.querySelector('svg');
            if (!anchor) {
                btn.insertAdjacentHTML('afterbegin',
                    '<svg class="x-like-decoy" width="0" height="0" style="display:none" aria-hidden="true"></svg>');
                anchor = btn.querySelector('svg');
            }
            anchor.insertAdjacentHTML('afterend', X_HEART_HTML);
            syncLike(btn);
        };

        const upgradeAll = (root) => {
            (root || document).querySelectorAll('#x-social-screen .tweet-action.like').forEach(upgradeLike);
        };

        const startHeart = () => {
            const screen = document.getElementById('x-social-screen');
            if (!screen) return false;
            upgradeAll(screen);
            const mo = new MutationObserver((muts) => {
                for (const m of muts) {
                    if (m.type === 'attributes' && m.target.classList && m.target.classList.contains('like')) {
                        syncLike(m.target);
                    } else if (m.type === 'childList') {
                        upgradeAll(screen);
                    }
                }
            });
            mo.observe(screen, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-liked'] });
            console.log('[XBridge] ❤️ 点赞按钮已升级为 heart-container 动画');
            return true;
        };

        if (!startHeart()) {
            const t = setInterval(() => { if (startHeart()) clearInterval(t); }, 500);
        }
    }

    // ============ 禁用「吃点羊提醒您」欢迎弹窗 ============
    // 该弹窗是原软件开发者公告（地图/道具更新说明），挂在 X 屏内、全屏 fixed 遮罩
    // z-index 99999：只要它显示，X 设置页等所有 X 界面的触摸滚动都会被遮罩吞掉
    // （实测 scrollTop 卡死为 0），且其「不再弹出」依赖 localStorage 持久化，
    // IPA 重装/预览换源后会重置导致反复弹出。这里永久禁用：出现即移除 + 预写版本标记。
    if (!window.__xWelcomePopupKiller) {
        window.__xWelcomePopupKiller = true;

        try { localStorage.setItem('x-app-welcome-popup-version', 'v2.7'); } catch (e) { /* 只读环境忽略 */ }

        // 隐藏而非移除：pp.js 后续仍可能对它 getElementById 并设置样式，移除会导致 null 崩溃；
        // 隐藏 + pointer-events:none 双保险——即使被短暂重新显示也不会拦截任何触摸
        const __killWelcomePopup = () => {
            const wp = document.getElementById('welcome-popup');
            if (!wp) return;
            if (wp.style.pointerEvents !== 'none') wp.style.pointerEvents = 'none';
            if (wp.style.display !== 'none') wp.style.display = 'none';
        };

        const __startPopupKiller = () => {
            if (document.body) {
                const mo = new MutationObserver(() => { __killWelcomePopup(); });
                mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
                __killWelcomePopup();
                console.log('[XBridge] 🚫 吃点羊欢迎弹窗已禁用（全屏遮罩会吞掉 X 屏触摸滚动）');
                return true;
            }
            return false;
        };
        if (!__startPopupKiller()) {
            const t = setInterval(() => { if (__startPopupKiller()) clearInterval(t); }, 300);
        }
    }

    // ============ 通知页通知条皮肤：按参考图重排（头像与文字并排 / 图标配色 / 时间） ============
    if (!window.__xNotifSkinAdded) {
        window.__xNotifSkinAdded = true;
        const __NOTIF_SKIN_CSS = `
            /* 通知列表通栏：切标签后原生会变成 flex 居中导致条目收缩到 295px，分隔线两端留白 */
            #x-notifications-page .notifications-list{
                display:block !important; width:100% !important; max-width:none !important;
                margin:0 !important; padding:0 !important;
            }
            #x-notifications-page .stranger-message-item,
            #x-notifications-page .mention-item{
                width:100% !important; max-width:none !important; margin:0 !important;
                box-sizing:border-box !important;
            }
            /* 通知条：左图标列 + 右侧头像在上/文案在下（参考图布局） */
            #x-notifications-page .stranger-message-item,
            #x-notifications-page .mention-item{
                align-items:flex-start !important;
                padding:14px 8px !important;
                position:relative !important;
                border-bottom:none !important;
            }
            /* 左图标列贴紧星星：整条内容以星星为基准左移，图标距页面边缘 8px */
            #x-notifications-page .stranger-message-item > div:first-child,
            #x-notifications-page .mention-item > div:first-child{
                width:28px !important; min-width:28px !important;
                justify-content:flex-start !important; flex-shrink:0 !important;
            }
            /* 分隔线：从页面最左到最右，通栏不截断 */
            #x-notifications-page .stranger-message-item::after,
            #x-notifications-page .mention-item::after{
                content:'' !important; display:block !important;
                position:absolute !important; left:0 !important; right:0 !important; bottom:0 !important;
                height:1px !important; width:auto !important;
                background:#2f3336 !important; border:0 !important;
                margin:0 !important; padding:0 !important;
            }
            /* 左图标：四角紫星 / 蓝色人形，缩小到 28px */
            #x-notifications-page .stranger-message-item > div:first-child svg,
            #x-notifications-page .mention-item > div:first-child svg{
                width:28px !important; height:28px !important;
            }
            #x-notifications-page .stranger-message-item > div:first-child svg path{ fill:#7856ff !important; }
            #x-notifications-page .mention-item > div:first-child svg path{ fill:#1d9bf0 !important; }
            /* 右区：头像正常文档流在上，文案在下方 */
            #x-notifications-page .stranger-message-item > div:nth-child(2),
            #x-notifications-page .mention-item > div:nth-child(2){
                position:static !important; text-align:left !important;
            }
            #x-notifications-page .stranger-message-item > div:nth-child(2) > img,
            #x-notifications-page .mention-item > div:nth-child(2) > div:first-child img{
                position:static !important; left:auto !important; top:auto !important;
                display:block !important; float:none !important;
                width:28px !important; height:28px !important; border-radius:50% !important;
                object-fit:cover !important; margin:0 0 6px 0 !important;
            }
            #x-notifications-page .stranger-message-item.x-notif-skinned > div:nth-child(2) > .x-notif-body{
                padding-left:0 !important;
            }
            /* 第一行文案 + 时间：灰字小号 */
            #x-notifications-page .stranger-message-item .x-notif-action{
                font-size:calc(14px * var(--app-font-scale, 1)) !important; color:var(--x-text-secondary) !important;
                margin-bottom:4px !important; line-height:1.35 !important;
            }
            #x-notifications-page .stranger-message-item .x-notif-action strong{ color:var(--x-text-primary) !important; }
            #x-notifications-page .stranger-message-item .x-notif-time{
                color:var(--x-text-secondary) !important; font-size:calc(13px * var(--app-font-scale, 1)) !important; margin-left:4px;
            }
            /* 内容：灰字常规粗细（与参考图一致） */
            #x-notifications-page .stranger-message-item .x-notif-content{
                font-size:calc(14px * var(--app-font-scale, 1)) !important; color:var(--x-text-secondary) !important;
                line-height:1.45 !important; font-weight:400 !important; margin-top:0 !important;
            }
            /* 提及条（关注/回复）：文案灰色、时间灰色 */
            #x-notifications-page .mention-item .x-notif-mention-action{
                font-size:calc(14px * var(--app-font-scale, 1)) !important; color:var(--x-text-secondary) !important; line-height:1.35 !important;
            }
            #x-notifications-page .mention-item .x-notif-mention-action strong{ color:var(--x-text-primary) !important; }
            #x-notifications-page .mention-item .x-notif-time{
                color:var(--x-text-secondary) !important; font-size:calc(13px * var(--app-font-scale, 1)) !important; margin-left:0 !important;
            }
            /* ── 回复通知：推文卡片式（头像最左，去掉左侧图标） ── */
            #x-notifications-page .mention-item.x-reply-card,
            #x-notifications-page [data-x-reply-clone].x-reply-card{
                align-items:flex-start !important; padding:14px 8px !important;
            }
            #x-notifications-page .mention-item.x-reply-card > .x-reply-layout,
            #x-notifications-page [data-x-reply-clone].x-reply-card > .x-reply-layout{
                display:flex !important; gap:10px !important; align-items:flex-start !important;
                width:100% !important; min-width:0 !important; flex-direction:row !important;
            }
            #x-notifications-page .x-reply-avatar{
                width:40px !important; height:40px !important; border-radius:50% !important;
                object-fit:cover !important; flex-shrink:0 !important; display:block !important;
                position:static !important; margin:0 !important;
            }
            #x-notifications-page .x-reply-main{flex:1 1 auto !important; min-width:0 !important;}
            #x-notifications-page .x-reply-l1{
                display:flex; align-items:center; gap:4px; flex-wrap:wrap;
                font-size:calc(14px * var(--app-font-scale, 1)); line-height:1.3; color:var(--x-text-secondary);
            }
            #x-notifications-page .x-reply-name{color:#fff !important; font-weight:700 !important;}
            #x-notifications-page .x-reply-l1 .x-reply-verified{width:15px !important; height:15px !important; min-width:15px !important; fill:#1d9bf0 !important; display:inline-block !important;}
            #x-notifications-page .x-reply-handle,
            #x-notifications-page .x-reply-sep,
            #x-notifications-page .x-reply-date{color:#71767b !important; font-weight:400 !important;}
            #x-notifications-page .x-reply-l2{font-size:calc(14px * var(--app-font-scale, 1)) !important; color:#71767b !important; margin-top:2px !important; line-height:1.35 !important;}
            #x-notifications-page .x-reply-target{color:#1d9bf0 !important;}
            #x-notifications-page .x-reply-l3{font-size:calc(15px * var(--app-font-scale, 1)) !important; color:#fff !important; line-height:1.4 !important; margin-top:6px !important;}
            #x-notifications-page .x-reply-actions{
                display:flex; align-items:center; justify-content:space-between;
                margin-top:14px !important; max-width:290px; color:#71767b !important;
            }
            #x-notifications-page .x-reply-actions .x-reply-act svg,
            #x-notifications-page .x-reply-actions .x-reply-views svg{
                width:18px !important; height:18px !important; min-width:18px !important; max-width:18px !important;
                fill:#71767b !important; display:block !important;
            }
            #x-notifications-page .x-reply-actions svg path{ fill:#71767b !important; }
            #x-notifications-page .x-reply-l1 .x-reply-verified path{ fill:#1d9bf0 !important; }
            #x-notifications-page .x-reply-views{display:flex; align-items:center; gap:6px; font-size:calc(14px * var(--app-font-scale, 1)); color:#71767b !important;}
        `;
        const __injectNotifSkinStyle = () => {
            if (document.getElementById('x-notif-skin-style')) return true;
            if (!document.head) return false;
            const st = document.createElement('style');
            st.id = 'x-notif-skin-style';
            st.textContent = __NOTIF_SKIN_CSS;
            document.head.appendChild(st);
            return true;
        };
        // 时间格式化：参考图用「4周/5周/1小时」这类相对时间
        const __notifAgo = (ts) => {
            if (!ts) return '';
            const diff = Date.now() - (typeof ts === 'number' ? ts : new Date(ts).getTime());
            if (!isFinite(diff) || diff < 0) return '';
            const min = Math.floor(diff / 60000);
            if (min < 1) return '刚刚';
            if (min < 60) return min + '分钟';
            const hr = Math.floor(min / 60);
            if (hr < 24) return hr + '小时';
            const day = Math.floor(hr / 24);
            if (day < 7) return day + '天';
            const wk = Math.floor(day / 7);
            if (wk < 5) return wk + '周';
            const mo = Math.floor(day / 30);
            return mo + '个月';
        };
        // 四角闪光星（参考图样式），替换原生五角星
        const __SPARKLE_PATH = 'M12 2C12 8 16 12 22 12C16 12 12 16 12 22C12 16 8 12 2 12C8 12 12 8 12 2Z';
        // mentions 数据（异步读，供回复卡片取 @handle / 日期）
        let __xMentionRows = [];
        let __xMentionsLoaded = false;
        // 认证蓝勾 SVG
        const __VERIFIED_SVG = '<svg class="x-reply-verified" viewBox="0 0 24 24"><path d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81C14.67 2.63 13.43 1.75 12 1.75s-2.67.88-3.34 2.19c-1.39-.46-2.9-.2-3.91.81s-1.27 2.52-.81 3.91C2.63 9.33 1.75 10.57 1.75 12s.88 2.67 2.19 3.34c-.46 1.39-.2 2.9.81 3.91s2.52 1.27 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.67-.88 3.34-2.19c1.39.46 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z"/></svg>';
        // 底部四个操作图标（气泡/转推/喜欢/浏览量）
        const __REPLY_ACTIONS_SVG = `
            <span class="x-reply-act"><svg viewBox="0 0 24 24"><path d="M1.751 10c0-4.42 3.584-8.005 8.005-8.005h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.005zm8.005-6.005c-3.317 0-6.005 2.69-6.005 6.005 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z"/></svg></span>
            <span class="x-reply-act"><svg viewBox="0 0 24 24"><path d="M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z"/></svg></span>
            <span class="x-reply-act"><svg viewBox="0 0 24 24"><path d="M12 21.638h-.014C9.403 21.59 1.95 14.856 1.95 8.478c0-3.064 2.525-5.755 5.407-5.755 1.862 0 3.279.885 4.143 2.209.864-1.324 2.281-2.209 4.143-2.209 2.882 0 5.407 2.691 5.407 5.755 0 6.378-7.453 13.112-10.036 13.16H12z"/></svg></span>
            <span class="x-reply-views"><svg viewBox="0 0 24 24"><path d="M8.75 21V3h2v18h-2zM14.75 10h2v11h-2v-11zM20.75 15h2v6h-2v-6zM2.75 15h2v6h-2v-6z"/></svg><b>2800</b></span>
        `;
        // 时间 → 2026/10/22 格式
        const __notifDate = (ts) => {
            if (!ts) return '';
            const d = new Date(typeof ts === 'number' ? ts : Date.parse(ts));
            if (isNaN(d.getTime())) return '';
            const p = n => String(n).padStart(2, '0');
            return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate());
        };
        const __skinReplyItem = (item) => {
            if (!item || item.dataset.xReplySkin) return;
            const action = item.querySelector('.x-notif-mention-action');
            const txt = (action ? action.textContent : item.textContent) || '';
            const isFollow = /关注/.test(txt) || /follow/i.test(txt);
            if (isFollow) {
                // 关注通知：不显示
                item.style.setProperty('display', 'none', 'important');
                item.dataset.xReplySkin = 'follow';
                return;
            }
            const isReply = /回复|reply/i.test(txt);
            if (!isReply) { item.dataset.xReplySkin = 'skip'; return; }
            const right = item.children[1];
            if (!right) return;
            const img = right.querySelector('img');
            const avatar = img ? img.getAttribute('src') : '';
            // 昵称：从 action 里「XXX 回复了你」取第一段
            let name = '';
            const nm = txt.match(/^\s*([^\s]+)\s+回复/);
            if (nm) name = nm[1];
            // @handle：从 DB 的 users 里取（按 mention-id 匹配）
            let handle = '';
            const id = item.getAttribute('data-mention-id');
            const rec = (__xMentionRows || []).find(r => String(r.id) === String(id));
            if (rec && rec.users && rec.users[0]) handle = rec.users[0].handle || '';
            if (!name && rec && rec.users && rec.users[0]) name = rec.users[0].name || '';
            // 时间：DB 里的 timestamp → 2026/10/22
            const ts = rec && rec.timestamp;
            const dateStr = __notifDate(ts) || (txt.match(/·\s*([^·]+)$/) ? txt.match(/·\s*([^·]+)$/)[1].trim() : '');
            // 回复目标 @xxx + 内容：从 tweet.content 解析「回复 @ll776hhhh 一百万年之期已到」
            let target = '@ll776hhhh', content = '';
            const tw = rec && rec.tweet && rec.tweet.content;
            if (tw) {
                const tm = String(tw).match(/回复\s*(@\S+)\s*([\s\S]*)/);
                if (tm) { target = tm[1]; content = (tm[2] || '').trim(); }
                else content = String(tw).trim();
            }
            if (!content) {
                // 兜底：从原生 tweet 卡片 div 里取
                const boxes = right.querySelectorAll(':scope > div');
                const last = boxes[boxes.length - 1];
                if (last) {
                    const inner = last.querySelector('div');
                    const t = (inner || last).textContent.trim();
                    const tm2 = t.match(/回复\s*(@\S+)\s*([\s\S]*)/);
                    if (tm2) { target = tm2[1]; content = (tm2[2] || '').trim(); }
                    else content = t;
                }
            }
            // 重建为推文卡片式 DOM
            const layout = document.createElement('div');
            layout.className = 'x-reply-layout';
            const av = document.createElement('img');
            av.className = 'x-reply-avatar';
            av.src = avatar; av.alt = name || '用户';
            const main = document.createElement('div');
            main.className = 'x-reply-main';
            const l1 = document.createElement('div'); l1.className = 'x-reply-l1';
            const strong = document.createElement('strong'); strong.className = 'x-reply-name'; strong.textContent = name;
            l1.appendChild(strong);
            l1.insertAdjacentHTML('beforeend', __VERIFIED_SVG);
            const vEl = l1.querySelector('.x-reply-verified');
            if (vEl) {
                vEl.style.setProperty('width', '15px', 'important');
                vEl.style.setProperty('height', '15px', 'important');
                const vp = vEl.querySelector('path');
                if (vp) vp.style.setProperty('fill', '#1d9bf0', 'important');
            }
            if (handle) { const h = document.createElement('span'); h.className = 'x-reply-handle'; h.textContent = '@' + handle; l1.appendChild(h); }
            const sep = document.createElement('span'); sep.className = 'x-reply-sep'; sep.textContent = '·'; l1.appendChild(sep);
            const dt = document.createElement('span'); dt.className = 'x-reply-date'; dt.textContent = dateStr; l1.appendChild(dt);
            const l2 = document.createElement('div'); l2.className = 'x-reply-l2';
            l2.appendChild(document.createTextNode('回复 '));
            const tg = document.createElement('span'); tg.className = 'x-reply-target'; tg.textContent = target; l2.appendChild(tg);
            const l3 = document.createElement('div'); l3.className = 'x-reply-l3'; l3.textContent = content;
            const acts = document.createElement('div'); acts.className = 'x-reply-actions'; acts.innerHTML = __REPLY_ACTIONS_SVG;
            // 全局通配 CSS 会把 path 刷成蓝色、svg 高度撑到 28px，这里 inline 强制
            acts.querySelectorAll('svg').forEach(s => {
                s.style.setProperty('width', '18px', 'important');
                s.style.setProperty('height', '18px', 'important');
                s.style.setProperty('fill', '#71767b', 'important');
                const p = s.querySelector('path');
                if (p) p.style.setProperty('fill', '#71767b', 'important');
            });
            main.appendChild(l1); main.appendChild(l2); main.appendChild(l3); main.appendChild(acts);
            layout.appendChild(av); layout.appendChild(main);
            item.innerHTML = '';
            item.appendChild(layout);
            item.classList.add('x-reply-card');
            item.dataset.xReplySkin = 'reply';
        };
        const __skinNotifItem = (item) => {
            if (!item || item.dataset.xNotifSkinned) return;
            const isStranger = item.classList.contains('stranger-message-item');
            if (!isStranger) {
                // 提及条：需等 DB 数据读取完成再皮肤（取 @handle / 日期）
                if (!__xMentionsLoaded) return;
                __skinReplyItem(item);
                item.classList.add('x-notif-skinned'); item.dataset.xNotifSkinned = '1';
                return;
            }
            // 五角星 → 四角闪光星，紫色
            const starSvg = item.querySelector(':scope > div:first-child svg');
            const starPath = starSvg && starSvg.querySelector('path');
            if (starPath) starPath.setAttribute('d', __SPARKLE_PATH);
            if (starSvg) {
                starSvg.style.setProperty('fill', '#7856ff', 'important');
                starSvg.style.setProperty('width', '28px', 'important');
                starSvg.style.setProperty('height', '28px', 'important');
            }
            const right = item.children[1];
            if (!right) return;
            const img = right.querySelector(':scope > img');
            if (img) {
                img.style.setProperty('position', 'static', 'important');
                img.style.setProperty('left', 'auto', 'important');
                img.style.setProperty('top', 'auto', 'important');
                img.style.setProperty('width', '28px', 'important');
                img.style.setProperty('height', '28px', 'important');
                img.style.setProperty('border-radius', '50%', 'important');
                img.style.setProperty('object-fit', 'cover', 'important');
                img.style.setProperty('margin', '0 0 6px 0', 'important');
            }
            // 收集右区文字节点（除 img）
            const textNodes = [...right.childNodes].filter(n => n !== img);
            if (!img || !textNodes.length) return;
            const body = document.createElement('div');
            body.className = 'x-notif-body';
            textNodes.forEach(n => body.appendChild(n));
            // 第一行文案：保留 strong（用户名），把 "In case you missed X's Message" 改为 "Recent post from X"
            const action = body.querySelector('div');
            if (action) {
                action.classList.add('x-notif-action');
                const strong = action.querySelector('strong');
                const name = strong ? strong.textContent : '';
                if (/In case you missed/i.test(action.textContent)) {
                    action.textContent = 'Recent post from ';
                    if (strong) { action.appendChild(strong); strong.textContent = name; }
                    action.appendChild(document.createTextNode(' '));
                    const tm = document.createElement('span');
                    tm.className = 'x-notif-time';
                    tm.textContent = '· ' + (__notifAgo(item.__ts) || '最近');
                    action.appendChild(tm);
                }
            }
            // 内容行
            const divs = body.querySelectorAll(':scope > div');
            if (divs.length > 1) divs[divs.length - 1].classList.add('x-notif-content');
            right.appendChild(body);
            item.classList.add('x-notif-skinned');
            item.dataset.xNotifSkinned = '1';
        };
        // 异步读 mentions 数据（幂等：只补一次）
        let __xMentionsLoadStarted = false;
        const __loadMentionsData = async () => {
            if (__xMentionsLoadStarted) return;
            __xMentionsLoadStarted = true;
            try {
                let acc = 'main';
                try { if (window._0x5751) acc = window._0x5751(0x2444) || 'main'; } catch (e) {}
                const req = indexedDB.open('XSocialDB');
                const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
                const row = await new Promise((res) => {
                    const r = db.transaction('xAccountProfiles').objectStore('xAccountProfiles').get('mentions_' + acc);
                    r.onsuccess = () => res(r.result); r.onerror = () => res(null);
                });
                db.close();
                __xMentionRows = (row && Array.isArray(row.data)) ? row.data : [];
            } catch (e) { __xMentionRows = []; }
            __xMentionsLoaded = true;
        };
        // 把「提及」列表里的回复卡片克隆到「全部」列表（幂等），关注条不克隆
        const __syncRepliesToAll = (pg) => {
            const allList = pg.querySelector('#notifications-all-list');
            const menList = pg.querySelector('#notifications-mentions-list');
            if (!allList || !menList) return;
            const replies = [...menList.querySelectorAll('.mention-item.x-reply-card')];
            replies.forEach((it) => {
                const mid = it.getAttribute('data-mention-id') || '';
                if (allList.querySelector('[data-x-clone-mention="' + mid + '"]')) return;
                const c = it.cloneNode(true);
                c.setAttribute('data-x-clone-mention', mid);
                allList.appendChild(c);
            });
        };
        const __skinNotifications = () => {
            if (!__injectNotifSkinStyle()) return;
            const pg = document.getElementById('x-notifications-page');
            if (!pg) return;
            __loadMentionsData();
            // 从 db 拿时间戳，按索引对应通知条（strangerMessages_main / mentions_main）
            __skinNotifItemsWithTs(pg);
            pg.querySelectorAll('.stranger-message-item, .mention-item').forEach(__skinNotifItem);
            if (__xMentionsLoaded) __syncRepliesToAll(pg);
        };
        // 异步读时间戳（幂等：只补一次）
        let __notifTsLoaded = false;
        const __skinNotifItemsWithTs = async (pg) => {
            if (__notifTsLoaded) return;
            const items = [...pg.querySelectorAll('.stranger-message-item')];
            if (!items.length) return;
            try {
                let acc = 'main';
                try { if (window._0x5751) acc = window._0x5751(0x2444) || 'main'; } catch (e) {}
                // 原生 indexedDB 读，绕开 Dexie schema 版本差异
                const req = indexedDB.open('XSocialDB');
                const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
                const row = await new Promise((res, rej) => {
                    const r = db.transaction('xAccountProfiles').objectStore('xAccountProfiles').get('strangerMessages_' + acc);
                    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
                });
                db.close();
                if (row && Array.isArray(row.data)) {
                    items.forEach((it, i) => {
                        if (row.data[i]) {
                            it.__ts = row.data[i].timestamp;
                            const tm = it.querySelector('.x-notif-time');
                            if (tm) tm.textContent = '· ' + (__notifAgo(it.__ts) || '最近');
                        }
                    });
                }
            } catch (e) { /* 读不到时间就显示「最近」 */ }
            __notifTsLoaded = true;
        };
        // 轮询：通知条异步渲染，低频扫描（幂等）
        setInterval(() => {
            const pg = document.getElementById('x-notifications-page');
            if (pg && pg.style.display !== 'none') __skinNotifications();
        }, 800);
    }

    /* ===================================================================
       X 通用确认弹窗：深色卡片 + 取消/确认双按钮，
       供搜索条目、私信对话详情等生成入口复用（幂等注入样式）
       =================================================================== */
    (function installXConfirmDialog() {
        if (document.getElementById('x-confirm-dialog-style')) return;
        const style = document.createElement('style');
        style.id = 'x-confirm-dialog-style';
        style.textContent = `
            #x-confirm-overlay { position: fixed; inset: 0; z-index: 10060; background: rgba(10,14,20,.34); -webkit-backdrop-filter: blur(16px) saturate(1.5); backdrop-filter: blur(16px) saturate(1.5); display: flex; align-items: center; justify-content: center; padding: 0 34px; opacity: 0; transition: opacity .2s ease; }
            #x-confirm-overlay.open { opacity: 1; }
            #x-confirm-card { position: relative; overflow: hidden; box-sizing: border-box; width: 100%; max-width: 300px; border-radius: 30px; padding: 24px 18px 18px; color: #fff; background-color: rgba(28,31,36,.5); background-image: radial-gradient(120% 80% at 14% -12%, rgba(255,255,255,.22), rgba(255,255,255,0) 58%), linear-gradient(155deg, rgba(255,255,255,.16) 0%, rgba(255,255,255,.05) 42%, rgba(255,255,255,.09) 100%); -webkit-backdrop-filter: blur(28px) saturate(1.85); backdrop-filter: blur(28px) saturate(1.85); border: 1px solid rgba(255,255,255,.22); box-shadow: 0 26px 64px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.3), inset 0 -1px 0 rgba(255,255,255,.08); transform: scale(.9); opacity: .4; transition: transform .3s cubic-bezier(.22,.8,.24,1), opacity .22s ease; }
            #x-confirm-overlay.open #x-confirm-card { transform: scale(1); opacity: 1; }
            #x-confirm-card::before { content: ""; position: absolute; left: 6%; right: 6%; top: 0; height: 1px; background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.55), rgba(255,255,255,0)); pointer-events: none; }
            #x-confirm-card .xc-msg { position: relative; margin: 0; text-align: center; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; line-height: 1.5; letter-spacing: .2px; text-shadow: 0 1px 8px rgba(0,0,0,.25); }
            #x-confirm-card .xc-sub { position: relative; margin: 6px 0 0; text-align: center; font-size: calc(12.5px * var(--app-font-scale, 1)); line-height: 1.45; color: rgba(255,255,255,.62); }
            #x-confirm-card .xc-sub:empty { display: none; }
            #x-confirm-card .xc-topic { position: relative; display: block; margin: 14px 2px 0; padding: 9px 14px; border-radius: 16px; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.16); box-shadow: inset 0 1px 0 rgba(255,255,255,.18); color: rgba(255,255,255,.95); font-size: calc(13.5px * var(--app-font-scale, 1)); font-weight: 600; word-break: break-all; text-align: center; }
            #x-confirm-card .xc-topic:empty { display: none; }
            #x-confirm-card .xc-btns { position: relative; display: flex; gap: 10px; margin: 20px 0 0; border-top: none; }
            #x-confirm-card .xc-btn { flex: 1; height: 44px; border-radius: 22px; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: transform .16s ease, background-color .16s ease; }
            #x-confirm-card .xc-cancel { color: #fff; background-color: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.2); box-shadow: inset 0 1px 0 rgba(255,255,255,.22); }
            #x-confirm-card .xc-ok { color: #fff; background-color: rgba(29,155,240,.55); border: 1px solid rgba(255,255,255,.3); box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 6px 18px rgba(29,155,240,.28); }
            #x-confirm-card .xc-btn:active { transform: scale(.955); }
            #x-social-screen.x-theme-light #x-confirm-overlay { background: rgba(245,248,252,.3); }
            #x-social-screen.x-theme-light #x-confirm-card { color: #0f1419; background-color: rgba(255,255,255,.6); background-image: linear-gradient(155deg, rgba(255,255,255,.85), rgba(255,255,255,.45) 40%, rgba(255,255,255,.6)); border-color: rgba(15,20,25,.1); box-shadow: 0 26px 64px rgba(0,0,0,.18), inset 0 1px 0 rgba(255,255,255,.9); }
            #x-social-screen.x-theme-light #x-confirm-card .xc-sub { color: rgba(15,20,25,.55); }
            #x-social-screen.x-theme-light #x-confirm-card .xc-topic { background: rgba(15,20,25,.06); border-color: rgba(15,20,25,.08); color: rgba(15,20,25,.85); box-shadow: inset 0 1px 0 rgba(255,255,255,.6); }
            #x-social-screen.x-theme-light #x-confirm-card .xc-cancel { color: #0f1419; background-color: rgba(15,20,25,.07); border-color: rgba(15,20,25,.1); box-shadow: inset 0 1px 0 rgba(255,255,255,.6); }
            #x-social-screen.x-theme-light #x-confirm-card .xc-ok { color: #fff; background-color: rgba(29,155,240,.92); border-color: rgba(255,255,255,.5); box-shadow: inset 0 1px 0 rgba(255,255,255,.4), 0 6px 18px rgba(29,155,240,.3); }
        `;
        document.head.appendChild(style);

        window.__showXConfirm = function ({ message, sub, topic, okText = '确定', onOk }) {
            const screen = document.getElementById('x-social-screen');
            const old = document.getElementById('x-confirm-overlay');
            if (old) old.remove();
            const overlay = document.createElement('div');
            overlay.id = 'x-confirm-overlay';
            overlay.innerHTML = `
                <div id="x-confirm-card" role="alertdialog" aria-modal="true">
                    <p class="xc-msg"></p>
                    <p class="xc-sub"></p>
                    <span class="xc-topic"></span>
                    <div class="xc-btns">
                        <button type="button" class="xc-btn xc-cancel">取消</button>
                        <button type="button" class="xc-btn xc-ok"></button>
                    </div>
                </div>`;
            overlay.querySelector('.xc-msg').textContent = message || '';
            overlay.querySelector('.xc-sub').textContent = sub || '';
            overlay.querySelector('.xc-topic').textContent = topic || '';
            overlay.querySelector('.xc-ok').textContent = okText;
            (screen || document.body).appendChild(overlay);
            const close = () => { overlay.classList.remove('open'); setTimeout(() => overlay.remove(), 180); };
            overlay.querySelector('.xc-cancel').addEventListener('click', close);
            overlay.querySelector('.xc-ok').addEventListener('click', () => { close(); onOk && onOk(); });
            overlay.addEventListener('click', (ev) => { if (ev.target === overlay) close(); });
            requestAnimationFrame(() => overlay.classList.add('open'));
        };
    })();

    /* ===================================================================
       搜索条目确认弹窗：点击搜索页的热搜条目先弹窗询问，
       点「搜索」确认后才真正触发 handleTrendingClick 生成结果
       （pp.js 为 5.5MB 混淆包，不动它，在桥接层用捕获阶段拦截内联 onclick）
       =================================================================== */
    (function installSearchConfirm() {
        let bypass = false; // 确认后由我们主动触发的 click 放行

        // 捕获阶段拦截：阻止条目内联 onclick 直接触发生成
        document.addEventListener('click', (e) => {
            const item = e.target.closest && e.target.closest('#x-search-page .trending-item');
            if (!item) return;
            // 条目右侧的 ⋮ 更多按钮走 handleTrendingMore，不拦
            if (e.target.closest('.trending-more')) return;
            if (bypass) { bypass = false; return; } // 我们确认后主动触发的点击放行
            const onclick = item.getAttribute('onclick') || '';
            const m = onclick.match(/handleTrendingClick\((['"])([\s\S]*?)\1/);
            if (!m) return; // 没挂 handleTrendingClick 的条目不管
            e.preventDefault();
            e.stopImmediatePropagation();
            const titleEl = item.querySelector('.trending-title');
            const topic = (titleEl && titleEl.textContent.trim()) || m[2] || (item.textContent || '').trim();
            window.__showXConfirm({
                message: '确定要搜索这个内容吗？',
                sub: '确认后才会生成搜索结果',
                topic,
                okText: '搜索',
                onOk: () => { bypass = true; item.click(); }
            });
        }, true);
    })();

    /* ===================================================================
       私信对话详情确认弹窗：钩住 openMessageDetail——
       尚未生成过内容的对话先弹窗询问「是否确定查看对话」，
       点「查看对话」确认后才进入并生成；已有缓存内容的对话直接放行
       =================================================================== */
    (function installDmDetailConfirm() {
        if (window.__xDmConfirmInstalled) return;
        window.__xDmConfirmInstalled = true;

        const __getAcc = () => {
            try { return (window._0x5751 && window._0x5751(0x2444)) || 'main'; } catch (e) { return 'main'; }
        };

        // 读 pp.js 的会话缓存（messageConversation_账号_会话id），有消息即视为已生成
        const __readCachedConversation = async (id) => {
            if (!id) return null;
            try {
                const req = indexedDB.open('XSocialDB');
                const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
                const row = await new Promise((res) => {
                    const r = db.transaction('xAccountProfiles').objectStore('xAccountProfiles').get('messageConversation_' + __getAcc() + '_' + id);
                    r.onsuccess = () => res(r.result); r.onerror = () => res(null);
                });
                db.close();
                if (!row || !row.data) return null;
                const msgs = Array.isArray(row.data) ? row.data : (Array.isArray(row.data.messages) ? row.data.messages : null);
                return (msgs && msgs.length) ? msgs : null;
            } catch (e) { return null; }
        };

        const __tryHook = () => {
            if (typeof window.openMessageDetail !== 'function' || window.openMessageDetail.__xDmConfirmHooked) return;
            const __origOpenDM = window.openMessageDetail;
            const hooked = async function (chat, type) {
                const id = chat && (chat.id || chat.chatId || chat.conversationId || chat.handle);
                const cached = await __readCachedConversation(id);
                if (cached) return __origOpenDM.call(window, chat, type); // 已生成过，直接查看
                const name = (chat && (chat.name || chat.userName || (chat.user && (chat.user.name || chat.user.nickname)))) || '';
                window.__showXConfirm({
                    message: '确定要查看这段对话吗？',
                    sub: '确认后才会生成对话详情',
                    topic: name,
                    okText: '查看对话',
                    onOk: () => __origOpenDM.call(window, chat, type)
                });
            };
            hooked.__xDmConfirmHooked = true;
            window.openMessageDetail = hooked;
        };
        // pp.js 是 defer 加载，openMessageDetail 稍后才挂到 window，低频轮询装钩
        setInterval(() => { try { __tryHook(); } catch (e) {} }, 500);
    })();

    /* ===================================================================
       副 API 功能路由（推特 APP）：pp.js 所有生成都经 sendAIRequest → fetch，
       且配置来自本桥的 apiConfig 虚拟表。这里在 fetch 层按 systemPrompt
       特征识别推特各生成点，勾选了对应副 API 路由时把请求改写到副 API。
       （pp.js 为混淆包拿不到内部模块引用，fetch 是唯一稳定的公共切点）
       =================================================================== */
    (function installXSecondaryApiRouting() {
        if (window.__xSecondaryApiRouting) return;
        window.__xSecondaryApiRouting = true;

        // 特征词取自 pp.js 各生成提示词里的稳定片段；顺序：先专用后宽泛
        const X_ROUTE_RULES = [
            ['xDm', /请生成完整的私信对话详情/],
            ['xSearch', /搜索结果生成器|这是全局搜索，需要生成符合搜索关键词/],
            ['xComments', /对此评论的互动回复|对此楼中楼回复的反应|生成\*\*新的\*\*评论和互动/],
            ['xTweets', /X社交平台的内容生成器|生成的主页推文|用户完成的推贴内容|发布了一条推文，转发了自己的粉丝群链接/]
        ];

        const __getSecondary = () => {
            const s = (window.db && window.db.apiSettings && window.db.apiSettings.secondary) || null;
            if (!s || !s.enabled || !s.url || !s.key || !s.model) return null;
            return s;
        };

        const __matchRoute = (sysPrompt, routes) => {
            if (!routes || !sysPrompt) return null;
            for (const [key, re] of X_ROUTE_RULES) {
                if (routes[key] && re.test(sysPrompt)) return key;
            }
            return null;
        };

        const __origFetch = window.fetch;
        window.fetch = async function (input, init) {
            try {
                const body = init && typeof init.body === 'string' ? init.body : '';
                if (body && body.indexOf('"messages"') !== -1) {
                    const j = JSON.parse(body);
                    const sys = j && j.messages && j.messages[0] && j.messages[0].content;
                    const sec = __getSecondary();
                    const route = sec && __matchRoute(String(sys || ''), sec.routes);
                    if (route) {
                        const newInit = Object.assign({}, init);
                        const newBody = Object.assign({}, j, { model: sec.model });
                        newInit.body = JSON.stringify(newBody);
                        const headers = new Headers((init && init.headers) || undefined);
                        headers.set('Authorization', 'Bearer ' + sec.key);
                        newInit.headers = headers;
                        return __origFetch(sec.url.replace(/\/$/, '') + '/chat/completions', newInit);
                    }
                }
            } catch (e) { /* 解析失败按原请求放行 */ }
            return __origFetch.apply(this, arguments);
        };
    })();

    /* ===================================================================
       首页滚动收栏：帖子列表向下滚 → 顶栏（头像行 + 为你推荐/正在关注）向上收起、
       底栏向下收起；向上滚或回到顶部再展开。
       只首页生效（CSS 用 .x-on-home 限定），收起量按实测高度写入 CSS 变量，
       负 margin 同时完成「滑出可视区」和「让内容区补上空间」两件事。
       =================================================================== */
    (function installXHomeBarCollapse() {
        if (window.__xHomeBarCollapse) return;
        window.__xHomeBarCollapse = true;

        const style = document.createElement('style');
        style.id = 'x-home-bar-collapse-style';
        style.textContent = `
            #x-social-screen > .x-top-bar,
            #x-social-screen > .x-bottom-nav,
            #x-social-screen #x-home-page > .x-home-tabs {
                transition: margin-top .3s cubic-bezier(.32,.72,0,1),
                            margin-bottom .3s cubic-bezier(.32,.72,0,1),
                            opacity .22s ease;
            }
            #x-social-screen.x-on-home.x-bars-hidden > .x-top-bar {
                margin-top: calc(-1 * var(--x-bar-top-h, 110px));
                opacity: 0;
                pointer-events: none;
            }
            #x-social-screen.x-on-home.x-bars-hidden #x-home-page > .x-home-tabs {
                margin-top: calc(-1 * var(--x-bar-tabs-h, 41px));
                opacity: 0;
                pointer-events: none;
            }
            #x-social-screen.x-on-home.x-bars-hidden > .x-bottom-nav {
                margin-bottom: calc(-1 * var(--x-bar-nav-h, 69px));
                opacity: 0;
                pointer-events: none;
            }
        `;
        document.head.appendChild(style);

        const TOP_ZONE = 24;   // 距列表顶部 24px 内一律展开
        const THRESHOLD = 10;  // 方向判定的最小位移，避免抖动
        const LOCK_MS = 320;   // 收/展动画期间重新测量 scrollTop，不再切换状态

        let hidden = false, lastEl = null, lastY = 0, lockUntil = 0;

        const screenEl = () => document.getElementById('x-social-screen');
        // 首页真正的滚动元素：帖子容器优先，其次 tab 内容区（pp.js 两层都可能带 overflow:auto）
        const activeList = () => {
            const s = screenEl();
            const tab = s && s.querySelector('#x-home-page > .tab-content.active');
            if (!tab) return null;
            const inner = tab.querySelector('.tweets-container');
            if (inner && inner.scrollHeight > inner.clientHeight + 4) return inner;
            return tab;
        };

        const setBars = (on) => {
            const s = screenEl();
            if (!s || on === hidden) return;
            const h = sel => { const el = s.querySelector(sel); return el ? el.offsetHeight : 0; };
            s.style.setProperty('--x-bar-top-h', h(':scope > .x-top-bar') + 'px');
            s.style.setProperty('--x-bar-tabs-h', h('#x-home-page > .x-home-tabs') + 'px');
            s.style.setProperty('--x-bar-nav-h', h(':scope > .x-bottom-nav') + 'px');
            hidden = on;
            s.classList.toggle('x-bars-hidden', on);
            lockUntil = performance.now() + LOCK_MS;
        };

        // scroll 不冒泡，用捕获阶段代理，pp.js 重渲染列表元素也不用重装
        document.addEventListener('scroll', (e) => {
            const el = e.target;
            if (!el || typeof el.closest !== 'function') return;
            if (!el.closest('#x-home-page')) return;
            const s = screenEl();
            if (!s || !s.classList.contains('x-on-home')) return;
            const y = el.scrollTop;
            if (performance.now() < lockUntil) { lastY = y; lastEl = el; return; }
            if (el !== lastEl) { lastEl = el; lastY = y; setBars(y > TOP_ZONE); return; }
            const dy = y - lastY;
            if (Math.abs(dy) < THRESHOLD) return;
            lastY = y;
            if (y <= TOP_ZONE) { setBars(false); return; }
            if (y + el.clientHeight >= el.scrollHeight - 4) return; // 已触底，不再翻转
            setBars(dy > 0);
        }, true);

        const classSig = () => {
            const s = screenEl();
            return s ? [...s.classList].filter(c => c !== 'x-bars-hidden').join(' ') : '';
        };

        const watchScreen = () => {
            const s = screenEl();
            if (!s) return false;
            let sig = classSig();
            new MutationObserver(() => {
                const next = classSig();
                if (next === sig) return;   // 我们自己的 x-bars-hidden 切换
                sig = next;
                if (!s.classList.contains('x-on-home')) return;
                lastEl = null;
                const el = activeList();
                setBars(!!el && el.scrollTop > TOP_ZONE);
            }).observe(s, { attributes: true, attributeFilter: ['class'] });
            return true;
        };
        if (!watchScreen()) {
            const t = setInterval(() => { if (watchScreen()) clearInterval(t); }, 400);
        }
    })();

    // 编辑个人资料：头像 / 封面背景 改为从相册选择图片上传（不再弹链接输入框）
    (function installXProfileAlbumUpload() {
        if (window.__xProfileAlbumUploadInstalled) return;
        window.__xProfileAlbumUploadInstalled = true;
        let fileInput = null, pickKind = 'avatar';
        const ensureInput = () => {
            if (fileInput && document.body.contains(fileInput)) return fileInput;
            fileInput = document.createElement('input');
            fileInput.type = 'file';
            fileInput.accept = 'image/*';
            fileInput.id = 'x-profile-album-input';
            fileInput.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
            fileInput.addEventListener('change', () => {
                const file = fileInput.files && fileInput.files[0];
                const kind = pickKind;
                fileInput.value = '';
                if (!file) return;
                if (file.type && file.type.indexOf('image/') !== 0) return;
                const fr = new FileReader();
                fr.onload = () => {
                    const raw = String(fr.result || '');
                    if (!raw) return;
                    const maxDim = kind === 'avatar' ? 800 : 1600;
                    const apply = (out) => {
                        const el = document.getElementById(kind === 'avatar' ? 'edit-main-avatar' : 'edit-cover-image');
                        if (el) el.src = out;
                    };
                    const img = new Image();
                    img.onload = () => {
                        try {
                            let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                            if (!w || !h) { apply(raw); return; }
                            if (w <= maxDim && h <= maxDim && file.size <= 600 * 1024) { apply(raw); return; }
                            const scale = Math.min(1, maxDim / Math.max(w, h));
                            const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
                            const cv = document.createElement('canvas');
                            cv.width = cw; cv.height = ch;
                            const ctx = cv.getContext('2d');
                            ctx.drawImage(img, 0, 0, cw, ch);
                            let out = cv.toDataURL('image/webp', 0.9);
                            if (!out || out.indexOf('data:image/') !== 0) out = cv.toDataURL('image/jpeg', 0.9);
                            apply(out);
                        } catch (e) { apply(raw); }
                    };
                    img.onerror = () => apply(raw);
                    img.src = raw;
                };
                fr.readAsDataURL(file);
            });
            document.body.appendChild(fileInput);
            return fileInput;
        };
        const pick = (kind) => {
            pickKind = kind;
            const inp = ensureInput();
            try { inp.value = ''; } catch (e) { }
            inp.click();
        };
        // 捕获阶段拦截编辑弹层里的头像 / 封面编辑按钮，阻止原生 prompt 弹窗
        document.addEventListener('click', (e) => {
            const t = e.target;
            if (!t || !t.closest) return;
            const modal = t.closest('#edit-profile-modal');
            if (!modal) return;
            if (t.closest('.avatar-edit-btn')) {
                e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
                pick('avatar');
            } else if (t.closest('.cover-edit-btn')) {
                e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
                pick('cover');
            }
        }, true);
        // 同时替换全局函数，确保任何代码直接调用 editAvatarImage()/editCoverImage() 也走相册
        const patchFns = () => {
            let done = 0;
            if (typeof window.editAvatarImage === 'function' && !window.editAvatarImage.__xAlbum) {
                const f = function () { pick('avatar'); }; f.__xAlbum = true;
                try { window.editAvatarImage = f; done++; } catch (e) { }
            }
            if (typeof window.editCoverImage === 'function' && !window.editCoverImage.__xAlbum) {
                const f = function () { pick('cover'); }; f.__xAlbum = true;
                try { window.editCoverImage = f; done++; } catch (e) { }
            }
            return done;
        };
        let tries = 0;
        const timer = setInterval(() => {
            patchFns();
            if (++tries > 40) clearInterval(timer);
        }, 500);
        patchFns();
    })();

    // 本脚本在 db.js 之后、pp.js(defer) 之前执行；db 对象在 db.js 解析时即创建
    installBridge();
})();
