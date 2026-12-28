// --- API 设置与预设管理逻辑 ---

// Dylan Heartbeat 默认配置
const HEARTBEAT_DEFAULTS = {
    url: 'http://192.168.1.103:3000',
    key: 'miemie_local_gateway_key_please_change_me_x9K3pQvL',
    model: 'gemini-3-flash-preview',
    provider: 'newapi'
};

// Dylan Heartbeat 控件
function hbEls() {
    return {
        switchEl: document.getElementById('heartbeat-mode-switch'),
        rowEl: document.getElementById('heartbeat-settings-row'),
        urlEl: document.getElementById('heartbeat-gateway-url'),
        tipEl: document.getElementById('heartbeat-status-tip'),
        providerEl: document.getElementById('api-provider'),
        apiUrlEl: document.getElementById('api-url'),
        apiKeyEl: document.getElementById('api-key'),
        apiModelEl: document.getElementById('api-model')
    };
}

function applyHeartbeatLock(on) {
    const { providerEl, apiUrlEl, apiKeyEl, tipEl } = hbEls();
    // 开关 ON 时，锁住下面基础配置那几个字段，防止手滑改了以为还在走 Gateway
    [providerEl, apiUrlEl, apiKeyEl].forEach(el => { if (el) el.disabled = on; });
    if (on) {
        [providerEl, apiUrlEl, apiKeyEl].forEach(el => { if (el) el.style.opacity = '0.5'; });
        if (tipEl) tipEl.textContent = '💗 已启用 Dylan Heartbeat：AI 会自动醒来关心你';
    } else {
        [providerEl, apiUrlEl, apiKeyEl].forEach(el => { if (el) { el.disabled = false; el.style.opacity = ''; } });
        if (tipEl) tipEl.textContent = '';
    }
}

function applyHeartbeatToForm(cfg) {
    const { providerEl, apiUrlEl, apiKeyEl, apiModelEl } = hbEls();
    if (providerEl) providerEl.value = cfg.provider || 'newapi';
    if (apiUrlEl) apiUrlEl.value = cfg.url;
    if (apiKeyEl) apiKeyEl.value = cfg.key;
    // model 要等拉取完再填，但先塞个占位选项防止下拉为空
    if (apiModelEl) {
        apiModelEl.innerHTML = `<option value="${cfg.model}">${cfg.model} (Heartbeat)</option>`;
        apiModelEl.value = cfg.model;
    }
}

function hbKeyModel() {
    const saved = (db.apiSettings && db.apiSettings.heartbeat) || {};
    return {
        key: saved.key || HEARTBEAT_DEFAULTS.key,
        model: saved.model || HEARTBEAT_DEFAULTS.model
    };
}

async function enableHeartbeat() {
    const { urlEl, switchEl, rowEl } = hbEls();
    const km = hbKeyModel();
    const cfg = {
        url: ((urlEl && urlEl.value) || HEARTBEAT_DEFAULTS.url).trim().replace(/\/$/, ''),
        key: km.key,   // Gateway Key 固定，用户不用改
        model: km.model,
        provider: 'newapi'
    };

    // 先备份用户当前自定义的 API（第一次启用时才备份）
    const apiSettings = db.apiSettings || {};
    if (!apiSettings.customApiBackup) {
        db.apiSettings.customApiBackup = {
            url: apiSettings.url || '',
            key: apiSettings.key || '',
            model: apiSettings.model || '',
            provider: apiSettings.provider || 'newapi',
            streamEnabled: apiSettings.streamEnabled,
            temperatureEnabled: apiSettings.temperatureEnabled,
            temperature: apiSettings.temperature
        };
    }

    // 写入 Heartbeat 配置到 apiSettings
    db.apiSettings.provider = cfg.provider;
    db.apiSettings.url      = cfg.url;
    db.apiSettings.key      = cfg.key;
    db.apiSettings.model    = cfg.model;

    db.apiSettings.heartbeat = {
        enabled: true,
        url: cfg.url,
        key: cfg.key,
        model: cfg.model
    };

    applyHeartbeatToForm(cfg);
    applyHeartbeatLock(true);
    if (switchEl) switchEl.checked = true;
    if (rowEl) rowEl.style.display = 'block';

    await saveData();

    // 自动拉一下 Gateway 返回的模型列表，让下拉框规范
    try {
        await window.fetchAndPopulateModels(false);
    } catch (e) { /* 拉不到也没关系，手动拉即可 */ }

    showToast('💗 Dylan Heartbeat 已启用');
}

async function disableHeartbeat() {
    const { providerEl, apiUrlEl, apiKeyEl, apiModelEl, switchEl, rowEl } = hbEls();
    const backup = db.apiSettings && db.apiSettings.customApiBackup;
    if (backup) {
        // 恢复用户原来的 API
        db.apiSettings.provider = backup.provider || 'newapi';
        db.apiSettings.url      = backup.url || '';
        db.apiSettings.key      = backup.key || '';
        db.apiSettings.model    = backup.model || '';
        if (backup.streamEnabled !== undefined)      db.apiSettings.streamEnabled      = backup.streamEnabled;
        if (backup.temperatureEnabled !== undefined) db.apiSettings.temperatureEnabled = backup.temperatureEnabled;
        if (backup.temperature !== undefined)        db.apiSettings.temperature        = backup.temperature;
        // 清掉备份 —— 下次再开 Heartbeat 时重新备份当前值
        db.apiSettings.customApiBackup = null;
    }
    db.apiSettings.heartbeat = { enabled: false };

    // 把恢复后的值回填到表单
    if (providerEl) providerEl.value = db.apiSettings.provider || 'newapi';
    if (apiUrlEl)   apiUrlEl.value   = db.apiSettings.url || '';
    if (apiKeyEl)   apiKeyEl.value   = db.apiSettings.key || '';
    if (apiModelEl) {
        if (db.apiSettings.model) {
            apiModelEl.innerHTML = `<option value="${db.apiSettings.model}">${db.apiSettings.model}</option>`;
            apiModelEl.value = db.apiSettings.model;
        } else {
            apiModelEl.innerHTML = '<option value="">请先拉取</option>';
        }
    }

    applyHeartbeatLock(false);
    if (switchEl) switchEl.checked = false;
    if (rowEl) rowEl.style.display = 'none';

    await saveData();
    showToast('已关闭 Heartbeat，恢复自定义 API');
}

function setupHeartbeatToggle() {
    const switchEl = document.getElementById('heartbeat-mode-switch');
    const rowEl    = document.getElementById('heartbeat-settings-row');
    const urlEl    = document.getElementById('heartbeat-gateway-url');
    const saveBtn  = document.getElementById('heartbeat-save-btn');

    if (!switchEl) return;

    // 初始化：恢复持久化的开关状态 / Gateway 地址
    const savedHeartbeat = (db.apiSettings && db.apiSettings.heartbeat) || {};
    const heartbeatUrl  = savedHeartbeat.url  || HEARTBEAT_DEFAULTS.url;
    const isOn = !!savedHeartbeat.enabled;

    if (urlEl) urlEl.value = heartbeatUrl;
    switchEl.checked = isOn;
    rowEl.style.display = isOn ? 'block' : 'none';
    applyHeartbeatLock(isOn);

    if (isOn) {
        const km = hbKeyModel();
        applyHeartbeatToForm({ url: heartbeatUrl, key: km.key, model: km.model });
    }

    // 开关切换（只展开/收起 Gateway 地址输入行，不立刻切换 API）
    switchEl.addEventListener('change', () => {
        window.__hbSwitchFiredAt = Date.now();
        if (switchEl.checked) {
            rowEl.style.display = 'block';
            // 等用户点"保存并启用"再真的切换
        } else {
            disableHeartbeat();  // 关掉是立刻生效
        }
    });

    // "保存并启用"按钮
    saveBtn.addEventListener('click', async () => {
        window.__hbSaveFiredAt = Date.now();
        const urlVal = urlEl.value.trim();
        if (!urlVal) { showToast('请先填 Gateway 地址'); return; }
        // 简单校验一下格式
        if (!/^https?:\/\//.test(urlVal)) { showToast('Gateway 地址需以 http:// 或 https:// 开头'); return; }
        enableHeartbeat();
    });

    // 用户在 Gateway 地址输入框改了之后，先存起来（但不立刻切换）
    urlEl.addEventListener('blur', async () => {
        if (switchEl.checked) {
            const cur = db.apiSettings && db.apiSettings.heartbeat;
            if (cur && cur.url !== urlEl.value.trim()) {
                db.apiSettings.heartbeat = { ...cur, url: urlEl.value.trim() };
                await saveData();
            }
        }
    });
}

function setupHeartbeatTimeline() {
    const toggleEl   = document.getElementById('heartbeat-timeline-toggle');
    const arrowEl    = document.getElementById('heartbeat-timeline-arrow');
    const panelEl    = document.getElementById('heartbeat-timeline-panel');
    const injectEl   = document.getElementById('heartbeat-inject-memory');
    const visualEl   = document.getElementById('heartbeat-visual-toggle');
    const sliderEl   = document.getElementById('heartbeat-threshold-slider');
    const labelEl    = document.getElementById('heartbeat-threshold-label');
    const viewBtn    = document.getElementById('heartbeat-view-timeline');
    const clearBtn   = document.getElementById('heartbeat-clear-timeline');
    const previewEl  = document.getElementById('heartbeat-timeline-preview');
    if (!toggleEl) return;

    // 从 localStorage 恢复偏好（不要和 apiSettings 混存）
    const prefKey = 'miemie_heartbeat_pref';
    const loadPref = () => {
        try { return JSON.parse(localStorage.getItem(prefKey) || '{}'); } catch { return {}; }
    };
    const savePref = (p) => localStorage.setItem(prefKey, JSON.stringify(p));

    let pref = loadPref();
    injectEl.checked = pref.injectMemory !== false;  // 默认 ON
    if (visualEl) visualEl.checked = pref.visual !== false; // 默认 ON
    sliderEl.value   = pref.threshold || 60;
    labelEl.textContent = `${sliderEl.value} 分钟`;

    toggleEl.addEventListener('click', () => {
        const hidden = panelEl.style.display === 'none';
        panelEl.style.display = hidden ? 'block' : 'none';
        arrowEl.textContent = hidden ? '▴' : '▾';
        if (hidden) loadTimelinePreview();
    });

    injectEl.addEventListener('change', () => {
        pref = loadPref(); pref.injectMemory = injectEl.checked; savePref(pref);
        // 持久化到 db 也存一份（后端 Gateway 可能读到）
        if (db.apiSettings.heartbeat) { db.apiSettings.heartbeat.injectMemory = injectEl.checked; saveData(); }
    });

    if (visualEl) visualEl.addEventListener('change', () => {
        pref = loadPref(); pref.visual = visualEl.checked; savePref(pref);
        showToast(`心跳可视化已${visualEl.checked ? '开启 💗' : '关闭'}`);
    });

    sliderEl.addEventListener('input', () => { labelEl.textContent = `${sliderEl.value} 分钟`; });
    sliderEl.addEventListener('change', async () => {
        const minutes = Number(sliderEl.value);
        pref = loadPref(); pref.threshold = minutes; savePref(pref);
        showToast(`唤醒阈值已改为 ${minutes} 分钟（Gateway 需重启生效）`);
    });

    viewBtn.addEventListener('click', loadTimelinePreview);
    clearBtn.addEventListener('click', async () => {
        if (!confirm('确定清空 Dylan Heartbeat 的时间线和唤醒记录？\n（miemie 本地聊天记录不会被删）')) return;
        const url = (db.apiSettings.heartbeat?.url || '').replace(/\/$/, '') + '/admin/timeline';
        if (!db.apiSettings.heartbeat?.url) { showToast('请先开启 Heartbeat 模式'); return; }
        try {
            const res = await fetch(url, { method: 'DELETE', headers: { 'X-Internal-Key': 'miemie_internal_clear' } });
            if (res.ok) { showToast('✅ 时间线已清空'); previewEl.innerHTML = '<span style="color:#aaa;">时间线已清空</span>'; }
            else { showToast('清空失败：' + res.status); }
        } catch (e) { showToast('清空失败：' + e.message); }
    });

    async function loadTimelinePreview() {
        const gatewayUrl = (db.apiSettings.heartbeat?.url || '').replace(/\/$/, '');
        if (!gatewayUrl) { previewEl.innerHTML = '<span style="color:#aaa;">请先开启 Heartbeat 模式</span>'; return; }
        previewEl.innerHTML = '<span style="color:#aaa;">加载中...</span>';
        try {
            const res = await fetch(gatewayUrl + '/v1/timeline');
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const { messages } = await res.json();
            if (!messages || messages.length === 0) {
                previewEl.innerHTML = '<span style="color:#aaa;">时间线是空的 🧹</span>';
                return;
            }
            // 时间线里的 AI 主动唤醒消息会带 "自动唤醒" 标记，给它 💗 样式
            const html = messages.slice(-20).reverse().map(m => {
                const isWake = m.content && m.content.includes('自动唤醒');
                const isUser = m.role === 'user';
                const icon = isUser ? '👤' : (isWake ? '💗' : '🤖');
                const color = isWake ? '#1a1a1a' : (isUser ? '#4a7bb5' : '#666');
                const preview = String(m.content || '').replace(/^（[^）]+）/g, '').trim();
                return `<div style="margin-bottom:4px; padding:3px 6px; border-radius:6px; background:${isWake ? '#efefef' : '#f8f9fb'};">
                    <span style="color:${color}; font-weight:600;">${icon} ${isUser ? '你' : (isWake ? '💗 AI 主动' : 'AI')}：</span>
                    <span style="color:#555;">${preview.substring(0, 80)}${preview.length > 80 ? '...' : ''}</span>
                </div>`;
            }).join('');
            previewEl.innerHTML = `<div style="margin-bottom:6px; color:#666; font-weight:600;">共 ${messages.length} 条（显示最近 20 条）</div>` + html;
        } catch (e) {
            previewEl.innerHTML = `<span style="color:#d97777;">加载失败：${e.message}</span>`;
        }
    }
}

/* ===== 识图模型：按钮弹窗选择，拉取后按关键词自动提取可识图的模型 ===== */
/* /v1/models 接口不会标注视觉能力，这里用模型名关键词做启发式判断 */
function isVisionModelName(id) {
    const s = String(id || '').toLowerCase();
    if (/(vision|-vl\b|vl-|qvq|-4v\b|4v-|omni)/.test(s)) return true;
    if (/(gpt-4o|gpt-4\.1|chatgpt-4o|gpt-4-turbo|^o3|^o4)/.test(s)) return true;
    if (/claude-(3|sonnet|opus|haiku)/.test(s)) return true;
    if (/gemini/.test(s)) return true;
    if (/(grok.*(vision|-4)|pixtral|step-1v|step-1o|yi-vision|kimi-latest|llama.*(vision|90b|11b))/.test(s)) return true;
    return false;
}
function updateVisionLabel() {
    const el = document.getElementById('vision-model-label');
    if (el) el.textContent = (db.apiSettings && db.apiSettings.visionModel) || '不使用';
}

/* 识图模型选择：不用弹窗，点击行在原位向下展开 iOS 液态玻璃面板；
   模型名完整换行显示，不再折叠省略 */
function _vmEnsureStyles() {
    if (document.getElementById('vm-expand-style')) return;
    const st = document.createElement('style');
    st.id = 'vm-expand-style';
    st.textContent = [
        '.vm-inner{background:rgba(255,255,255,.62);backdrop-filter:blur(24px) saturate(180%);-webkit-backdrop-filter:blur(24px) saturate(180%);border:1px solid rgba(255,255,255,.65);border-radius:18px;box-shadow:0 8px 24px rgba(0,0,0,.08),inset 0 1px 0 rgba(255,255,255,.7);max-height:52vh;overflow-y:auto;-webkit-overflow-scrolling:touch;}',
        '.vm-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:11px 14px;font-size:calc(13px * var(--app-font-scale, 1));line-height:1.45;color:#111;word-break:break-all;cursor:pointer;}',
        '.vm-row + .vm-row{border-top:.5px solid rgba(0,0,0,.07);}',
        '.vm-row:active{background:rgba(0,0,0,.05);}',
        '.vm-row.sel{background:rgba(52,120,246,.09);}',
        '.vm-row .vm-ck{flex:none;color:#3478f6;font-weight:700;padding-top:1px;}'
    ].join('');
    document.head.appendChild(st);
}

function _vmClose() {
    const panel = document.getElementById('vision-model-expand');
    if (!panel || !panel.classList.contains('open')) return;
    panel.style.maxHeight = panel.scrollHeight + 'px';
    void panel.offsetHeight; // 强制回流，让过渡从当前高度收起
    panel.classList.remove('open');
    panel.style.maxHeight = '0px';
    panel.style.opacity = '0';
    const arrow = document.getElementById('vision-model-arrow');
    if (arrow) arrow.style.transform = '';
}

function _vmRenderRows() {
    const all = (db.apiSettings && Array.isArray(db.apiSettings.lastModels)) ? db.apiSettings.lastModels : [];
    const saved = (db.apiSettings && db.apiSettings.visionModel) || '';
    const hits = all.filter(isVisionModelName);
    const list = hits.length ? hits : all;
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const rowHtml = (val) => `
        <div class="vm-row${val === saved ? ' sel' : ''}" data-v="${esc(val)}">
            <span>${esc(val) || '不使用'}</span>
            <span class="vm-ck"${val === saved ? '' : ' style="visibility:hidden;"'}>✓</span>
        </div>`;
    return rowHtml('') + list.map(m => rowHtml(m)).join('');
}

function _vmOpen() {
    _vmEnsureStyles();
    const panel = document.getElementById('vision-model-expand');
    if (!panel) return;
    panel.innerHTML = '<div class="vm-inner">' + _vmRenderRows() + '</div>';
    panel.classList.add('open');
    const inner = panel.querySelector('.vm-inner');
    const h = Math.min(inner.scrollHeight, Math.round(window.innerHeight * 0.5)) + 16;
    panel.style.maxHeight = h + 'px';
    panel.style.opacity = '1';
    const arrow = document.getElementById('vision-model-arrow');
    if (arrow) arrow.style.transform = 'rotate(90deg)';
    panel.querySelectorAll('.vm-row').forEach(r => {
        r.addEventListener('click', async () => {
            db.apiSettings = db.apiSettings || {};
            db.apiSettings.visionModel = r.dataset.v || '';
            await saveData();
            updateVisionLabel();
            _vmClose();
            showToast(r.dataset.v ? '识图模型：' + r.dataset.v : '识图模型已关闭');
        });
    });
}

function toggleVisionModelExpand() {
    const panel = document.getElementById('vision-model-expand');
    if (!panel) return;
    if (panel.classList.contains('open')) _vmClose();
    else _vmOpen();
}

/* ===== 语音识别模型(ASR)：点击行原位展开液态玻璃面板选择 ===== */
/* 多数 API 供应商不会标注 ASR 能力，这里直接展示全部拉取到的模型让用户自选 */
function updateAsrLabel() {
    const el = document.getElementById('asr-model-label');
    if (el) el.textContent = (db.apiSettings && db.apiSettings.asrModel) || '不使用';
}

function _amClose() {
    const panel = document.getElementById('asr-model-expand');
    if (!panel || !panel.classList.contains('open')) return;
    panel.style.maxHeight = panel.scrollHeight + 'px';
    void panel.offsetHeight;
    panel.classList.remove('open');
    panel.style.maxHeight = '0px';
    panel.style.opacity = '0';
    const arrow = document.getElementById('asr-model-arrow');
    if (arrow) arrow.style.transform = '';
}

function _amRenderRows() {
    const all = (db.apiSettings && Array.isArray(db.apiSettings.lastModels)) ? db.apiSettings.lastModels : [];
    const saved = (db.apiSettings && db.apiSettings.asrModel) || '';
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const rowHtml = (val) => `
        <div class="vm-row${val === saved ? ' sel' : ''}" data-v="${esc(val)}">
            <span>${esc(val) || '不使用'}</span>
            <span class="vm-ck"${val === saved ? '' : ' style="visibility:hidden;"'}>✓</span>
        </div>`;
    return rowHtml('') + all.map(m => rowHtml(m)).join('');
}

function _amOpen() {
    _vmEnsureStyles(); // 复用 vision 的样式，类名 vm-row 通用
    const panel = document.getElementById('asr-model-expand');
    if (!panel) return;
    panel.innerHTML = '<div class="vm-inner">' + _amRenderRows() + '</div>';
    panel.classList.add('open');
    const inner = panel.querySelector('.vm-inner');
    const h = Math.min(inner.scrollHeight, Math.round(window.innerHeight * 0.5)) + 16;
    panel.style.maxHeight = h + 'px';
    panel.style.opacity = '1';
    const arrow = document.getElementById('asr-model-arrow');
    if (arrow) arrow.style.transform = 'rotate(90deg)';
    panel.querySelectorAll('.vm-row').forEach(r => {
        r.addEventListener('click', async () => {
            db.apiSettings = db.apiSettings || {};
            db.apiSettings.asrModel = r.dataset.v || '';
            await saveData();
            updateAsrLabel();
            _amClose();
            showToast(r.dataset.v ? '语音识别模型：' + r.dataset.v : '语音识别模型已关闭');
        });
    });
}

function toggleAsrModelExpand() {
    const panel = document.getElementById('asr-model-expand');
    if (!panel) return;
    if (panel.classList.contains('open')) _amClose();
    else _amOpen();
}

function setupApiSettingsApp() {
    const e = document.getElementById('api-form'), t = document.getElementById('fetch-models-btn'),
        a = document.getElementById('api-model'), n = document.getElementById('api-provider'),
        r = document.getElementById('api-url'), s = document.getElementById('api-key'), c = {
            newapi: '',
            deepseek: 'https://api.deepseek.com',
            claude: 'https://api.anthropic.com',
            gemini: 'https://generativelanguage.googleapis.com'
        };
    db.apiSettings && (n.value = db.apiSettings.provider || 'newapi', r.value = db.apiSettings.url || '', s.value = db.apiSettings.key || '', db.apiSettings.model && (a.innerHTML = `<option value="${db.apiSettings.model}">${db.apiSettings.model}</option>`));
    // 识图模型：点击行原位展开液态玻璃面板选择，行末标签显示当前选择
    const visionBtn = document.getElementById('vision-model-btn');
    if (visionBtn) visionBtn.addEventListener('click', toggleVisionModelExpand);
    updateVisionLabel();
    // 语音识别模型：同上，点击行原位展开
    const asrBtn = document.getElementById('asr-model-btn');
    if (asrBtn) asrBtn.addEventListener('click', toggleAsrModelExpand);
    updateAsrLabel();
    if (db.apiSettings && typeof db.apiSettings.streamEnabled !== 'undefined') { document.getElementById('stream-switch').checked = db.apiSettings.streamEnabled; } else { document.getElementById('stream-switch').checked = true; }
    
    const keepAliveSwitch = document.getElementById('keep-alive-switch');
    if (keepAliveSwitch) {
        if (db.apiSettings && typeof db.apiSettings.keepAliveEnabled !== 'undefined') {
            keepAliveSwitch.checked = db.apiSettings.keepAliveEnabled;
        } else {
            keepAliveSwitch.checked = false;
        }
        keepAliveSwitch.addEventListener('change', async (e) => {
            const desiredState = e.target.checked;
            if (window.KeepAliveManager) {
                await window.KeepAliveManager.setEnabled(desiredState, { userInitiated: true });
            }
            db.apiSettings = db.apiSettings || {};
            db.apiSettings.keepAliveEnabled = desiredState;
            await saveData();
            showToast(desiredState ? '持续运行增强已开启' : '持续运行增强已关闭');
        });
    }

    const tempEnabledSwitch = document.getElementById('temperature-enabled-switch');
    const tempSlider = document.getElementById('temperature-slider');
    const tempValue = document.getElementById('temperature-value');
    
    if (tempEnabledSwitch) {
        if (db.apiSettings && typeof db.apiSettings.temperatureEnabled !== 'undefined') {
            tempEnabledSwitch.checked = db.apiSettings.temperatureEnabled;
        } else {
            tempEnabledSwitch.checked = true; // 默认开启
        }
        if (tempSlider) tempSlider.disabled = !tempEnabledSwitch.checked;
        
        tempEnabledSwitch.addEventListener('change', (e) => {
            if (tempSlider) tempSlider.disabled = !e.target.checked;
        });
    }

    if (tempSlider && tempValue) {
        const savedTemp = (db.apiSettings && db.apiSettings.temperature !== undefined) ? db.apiSettings.temperature : 1.0;
        tempSlider.value = savedTemp;
        tempValue.textContent = savedTemp;

        tempSlider.addEventListener('input', (e) => {
            tempValue.textContent = e.target.value;
        });
    }

    populateApiSelect();
    setupSecondaryApiSettings();
    setupHeartbeatToggle();   // Dylan Heartbeat 开关
    setupHeartbeatTimeline(); // 时间线管理折叠区
    n.addEventListener('change', () => {
        r.value = c[n.value] || ''
    });

    // 提取为全局函数以便复用
    window.fetchAndPopulateModels = async (showToastFlag = true) => {
        const provider = n.value;
        let apiUrl = r.value.trim();
        const apiKey = s.value.trim();
        const modelSelect = a;
        const fetchBtn = t;

        if (!apiUrl || !apiKey) {
            if (showToastFlag) showToast('请先填写API地址和密钥！');
            return;
        }

        if (BLOCKED_API_DOMAINS.some(domain => apiUrl.includes(domain))) {
            if (showToastFlag) showToast('该 API 站点已被屏蔽，无法使用！');
            return;
        }

        if (apiUrl.endsWith('/')) apiUrl = apiUrl.slice(0, -1);
        
        const endpoint = provider === 'gemini' 
            ? `${apiUrl}/v1beta/models?key=${getRandomValue(apiKey)}` 
            : `${apiUrl}/v1/models`;

        if (fetchBtn) {
            fetchBtn.classList.add('loading');
            fetchBtn.disabled = true;
        }

        try {
            const headers = provider === 'gemini' ? {} : { Authorization: `Bearer ${apiKey}` };
            const response = await fetch(endpoint, { method: 'GET', headers });
            
            if (!response.ok) {
                const error = new Error(`网络响应错误: ${response.status}`);
                error.response = response;
                throw error;
            }

            const data = await response.json();
            let models = [];
            
            if (provider !== 'gemini' && data.data) {
                models = data.data.map(e => e.id);
            } else if (provider === 'gemini' && data.models) {
                models = data.models.map(e => e.name.replace('models/', ''));
            }

            // 保留当前选中的值（如果仍在列表中）
            const currentVal = modelSelect.value;
            
            modelSelect.innerHTML = '';
            // 识图模型不再用下拉：拉取后把完整模型列表存库，弹窗里自动提取可识图的模型
            if (models.length > 0) {
                models.forEach(m => {
                    const opt = document.createElement('option');
                    opt.value = m;
                    opt.textContent = m;
                    modelSelect.appendChild(opt);
                });

                if (models.includes(currentVal)) {
                    modelSelect.value = currentVal;
                } else if (db.apiSettings && db.apiSettings.model && models.includes(db.apiSettings.model)) {
                    modelSelect.value = db.apiSettings.model;
                }

                // 存下完整模型列表供识图模型弹窗筛选
                db.apiSettings = db.apiSettings || {};
                db.apiSettings.lastModels = models;
                try { await saveData(); } catch (e2) { /* 忽略 */ }

                if (showToastFlag) showToast('模型列表拉取成功！');
            } else {
                modelSelect.innerHTML = '<option value="">未找到任何模型</option>';
                if (showToastFlag) showToast('未找到任何模型');
            }
        } catch (err) {
            console.error(err);
            if (showToastFlag) {
                showApiError(err);
                modelSelect.innerHTML = '<option value="">拉取失败</option>';
            }
        } finally {
            if (fetchBtn) {
                fetchBtn.classList.remove('loading');
                fetchBtn.disabled = false;
            }
        }
    };

    t.addEventListener('click', () => window.fetchAndPopulateModels(true));
    e.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!a.value) return showToast('请选择模型后保存！');
        if (BLOCKED_API_DOMAINS.some(domain => r.value.includes(domain))) {
            return showToast('该 API 站点已被屏蔽，无法保存！');
        }
        const secondary = readSecondaryApiSettings();
        if (secondary.enabled && (!secondary.url || !secondary.key || !secondary.model)) {
            return showToast('请完整填写副 API 地址、密钥和模型！');
        }
        if (secondary.enabled && BLOCKED_API_DOMAINS.some(domain => secondary.url.includes(domain))) {
            return showToast('副 API 站点已被屏蔽，无法保存！');
        }
        db.apiSettings = Object.assign({}, db.apiSettings || {}, {
            provider: n.value,
            url: r.value,
            key: s.value,
            model: a.value,
            visionModel: (db.apiSettings && db.apiSettings.visionModel) || '',
            streamEnabled: document.getElementById('stream-switch').checked,
            keepAliveEnabled: document.getElementById('keep-alive-switch') ? document.getElementById('keep-alive-switch').checked : false,
            temperatureEnabled: document.getElementById('temperature-enabled-switch').checked,
            temperature: parseFloat(document.getElementById('temperature-slider').value),
            secondary
        });

        // 一键全存：把语音 / ElevenLabs / 生图等板块的未保存修改一并落盘
        const savedParts = [];
        try {
            if (window.MinimaxVoice && window.MinimaxVoice.saveVoiceSettingsFromUI) {
                if (window.MinimaxVoice.saveVoiceSettingsFromUI().ok) savedParts.push('MiniMax语音');
            }
            if (window.MinimaxVoice && window.MinimaxVoice.saveElevenLabsFromUI) {
                if (window.MinimaxVoice.saveElevenLabsFromUI().ok) savedParts.push('ElevenLabs');
            }
        } catch (err) { console.warn('语音设置随主保存失败', err); }
        await saveData();
        if (typeof showBottomToast === 'function') showBottomToast('已保存', 1000);
        else showToast('已保存', 1000);
    })
}

function getDefaultSecondaryApiRoutes() {
    // journal = 手动/范围总结；autoJournal = 自动总结；charProfile = 微信 Friends 页角色档案生成；
    // coupleTrip = 情侣空间行程生成；
    // xDm/xTweets/xComments/xSearch = 推特 APP 内各生成点
    return { journal: false, autoJournal: false, charProfile: false, coupleTrip: false, xDm: false, xTweets: false, xComments: false, xSearch: false };
}

function readSecondaryApiSettings() {
    const enabledEl = document.getElementById('secondary-api-enabled');
    const providerEl = document.getElementById('secondary-api-provider');
    const urlEl = document.getElementById('secondary-api-url');
    const keyEl = document.getElementById('secondary-api-key');
    const modelEl = document.getElementById('secondary-api-model');
    const routes = getDefaultSecondaryApiRoutes();

    document.querySelectorAll('[data-secondary-route]').forEach(input => {
        routes[input.dataset.secondaryRoute] = input.checked;
    });

    return {
        enabled: Boolean(enabledEl && enabledEl.checked),
        provider: providerEl ? providerEl.value : 'newapi',
        url: urlEl ? urlEl.value.trim().replace(/\/$/, '') : '',
        key: keyEl ? keyEl.value.trim() : '',
        model: modelEl ? modelEl.value : '',
        routes
    };
}

function setupSecondaryApiSettings() {
    const enabledEl = document.getElementById('secondary-api-enabled');
    const panel = document.getElementById('secondary-api-panel');
    const providerEl = document.getElementById('secondary-api-provider');
    const urlEl = document.getElementById('secondary-api-url');
    const keyEl = document.getElementById('secondary-api-key');
    const modelEl = document.getElementById('secondary-api-model');
    const fetchBtn = document.getElementById('secondary-fetch-models-btn');
    if (!enabledEl || !panel || !providerEl || !urlEl || !keyEl || !modelEl || !fetchBtn) return;

    const secondary = (db.apiSettings && db.apiSettings.secondary) || {};
    const providerUrls = {
        newapi: '',
        deepseek: 'https://api.deepseek.com',
        claude: 'https://api.anthropic.com',
        gemini: 'https://generativelanguage.googleapis.com'
    };

    enabledEl.checked = Boolean(secondary.enabled);
    providerEl.value = secondary.provider || 'newapi';
    urlEl.value = secondary.url || '';
    keyEl.value = secondary.key || '';
    if (secondary.model) {
        modelEl.innerHTML = '';
        const savedModelOption = document.createElement('option');
        savedModelOption.value = secondary.model;
        savedModelOption.textContent = secondary.model;
        modelEl.appendChild(savedModelOption);
    }
    const savedRoutes = { ...getDefaultSecondaryApiRoutes(), ...(secondary.routes || {}) };
    document.querySelectorAll('[data-secondary-route]').forEach(input => {
        input.checked = Boolean(savedRoutes[input.dataset.secondaryRoute]);
    });

    const toggleRow = document.getElementById('secondary-api-toggle-row');
    const collapseArrow = document.getElementById('secondary-api-collapse-arrow');
    const COLLAPSE_KEY = 'uwu_secondary_api_panel';
    let panelCollapsed = true;
    try { localStorage.removeItem(COLLAPSE_KEY); } catch (e) {}

    // 面板显隐 = 副 API 已启用 且 未被手动折叠（点击「启用副 API」行可切换折叠）
    const applyPanelState = () => {
        panel.style.display = (enabledEl.checked && !panelCollapsed) ? 'block' : 'none';
        if (collapseArrow) collapseArrow.style.transform = panelCollapsed ? 'rotate(0deg)' : 'rotate(90deg)';
    };
    window.__toggleSecondaryApiPanel = () => {
        panelCollapsed = !panelCollapsed;
        applyPanelState();
    };
    window.__resetSecondaryApiPanel = () => {
        panelCollapsed = true;
        applyPanelState();
    };
    applyPanelState();

    if (toggleRow && toggleRow.dataset.collapseBound !== 'true') {
        toggleRow.dataset.collapseBound = 'true';
        toggleRow.addEventListener('click', (e) => {
            if (e.target.closest('.kkt-switch')) return; // 开关自己管自己
            window.__secRowToggledAt = Date.now();       // 供委托兜底判重
            window.__toggleSecondaryApiPanel();
        });
    }

    // 应用 API 预设：把保存过的预设一键填进副 API 的服务商/地址/密钥/模型
    const presetSel = document.getElementById('secondary-api-preset-select');
    const applyBtn = document.getElementById('secondary-apply-preset-btn');
    const populateSecondaryPresetSelect = () => {
        if (!presetSel) return;
        presetSel.innerHTML = '<option value="">— 选择预设 —</option>';
        _getApiPresets().forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.name;
            presetSel.appendChild(opt);
        });
    };
    populateSecondaryPresetSelect();
    window.addEventListener('api-presets-updated', populateSecondaryPresetSelect);
    if (applyBtn && !applyBtn.dataset.listenerBound) {
        applyBtn.dataset.listenerBound = 'true';
        applyBtn.addEventListener('click', () => {
            const preset = _getApiPresets().find(p => p.id === presetSel.value);
            if (!preset || !preset.data) return showToast('请先选择一个 API 预设！');
            const d = preset.data;
            if (d.provider && [...providerEl.options].some(o => o.value === d.provider)) {
                providerEl.value = d.provider;
            } else {
                providerEl.value = 'newapi';
            }
            urlEl.value = d.apiUrl || '';
            keyEl.value = d.apiKey || '';
            if (d.model) {
                modelEl.innerHTML = '';
                const opt = document.createElement('option');
                opt.value = d.model;
                opt.textContent = d.model;
                modelEl.appendChild(opt);
                modelEl.value = d.model;
            } else {
                modelEl.innerHTML = '<option value="">请重新拉取模型</option>';
            }
            showToast('已应用预设「' + preset.name + '」');
        });
    }

    if (enabledEl.dataset.listenerBound === 'true') return;
    enabledEl.dataset.listenerBound = 'true';
    enabledEl.addEventListener('change', () => {
        // 打开开关时自动展开面板（只限本次，刷新/重进仍默认收起）
        if (enabledEl.checked) {
            panelCollapsed = false;
        }
        applyPanelState();
    });
    providerEl.addEventListener('change', () => {
        urlEl.value = providerUrls[providerEl.value] || '';
        modelEl.innerHTML = '<option value="">请重新拉取模型</option>';
    });
    // 提取为全局函数：副 API 模型拉取（直绑 + 文档级委托兜底，双保险防 WKWebView 点击丢失）
    window.fetchSecondaryApiModels = async () => {
        let apiUrl = urlEl.value.trim().replace(/\/$/, '');
        const apiKey = keyEl.value.trim();
        const provider = providerEl.value;
        if (!apiUrl || !apiKey) return showToast('请先填写副 API 地址和密钥！');
        if (BLOCKED_API_DOMAINS.some(domain => apiUrl.includes(domain))) {
            return showToast('副 API 站点已被屏蔽，无法使用！');
        }

        const endpoint = provider === 'gemini'
            ? `${apiUrl}/v1beta/models?key=${getRandomValue(apiKey)}`
            : `${apiUrl}/v1/models`;
        fetchBtn.disabled = true;
        fetchBtn.classList.add('loading');
        try {
            const headers = provider === 'gemini' ? {} : { Authorization: `Bearer ${apiKey}` };
            const response = await fetch(endpoint, { method: 'GET', headers });
            if (!response.ok) {
                const error = new Error(`网络响应错误: ${response.status}`);
                error.response = response;
                throw error;
            }
            const data = await response.json();
            const models = provider === 'gemini'
                ? (data.models || []).map(item => item.name.replace('models/', ''))
                : (data.data || []).map(item => item.id);
            modelEl.innerHTML = '';
            models.forEach(model => {
                const option = document.createElement('option');
                option.value = model;
                option.textContent = model;
                modelEl.appendChild(option);
            });
            if (!models.length) modelEl.innerHTML = '<option value="">未找到任何模型</option>';
            showToast(models.length ? '副 API 模型列表拉取成功！' : '未找到任何模型');
        } catch (error) {
            showApiError(error);
            modelEl.innerHTML = '<option value="">拉取失败</option>';
        } finally {
            fetchBtn.disabled = false;
            fetchBtn.classList.remove('loading');
        }
    };
    fetchBtn.addEventListener('click', () => {
        window.__secFetchFiredAt = Date.now();
        window.fetchSecondaryApiModels();
    });
}

// --- 预设管理 ---
function _getApiPresets() {
    return db.apiPresets || [];
}

function _createApiPresetId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return 'api_preset_' + window.crypto.randomUUID();
    }
    return 'api_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
}

function _normalizeApiPresets(arr) {
    const usedIds = new Set();
    return (Array.isArray(arr) ? arr : []).map(preset => {
        const normalized = preset && typeof preset === 'object' ? preset : {};
        if (!normalized.id || usedIds.has(normalized.id)) {
            normalized.id = _createApiPresetId();
        }
        usedIds.add(normalized.id);
        return normalized;
    });
}

function _saveApiPresets(arr) {
    db.apiPresets = _normalizeApiPresets(arr);
    saveData();
    window.dispatchEvent(new CustomEvent('api-presets-updated'));
}

function populateApiSelect() {
    const sel = document.getElementById('api-preset-select');
    if (!sel) return;
    const needsMigration = _getApiPresets().some(p => !p || !p.id);
    const presets = _normalizeApiPresets(_getApiPresets());
    db.apiPresets = presets;
    if (needsMigration) saveData();
    sel.innerHTML = '<option value="">— 选择 API 预设 —</option>';
    presets.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.name;
    opt.textContent = p.name;
    sel.appendChild(opt);
    });
}

function saveCurrentApiAsPreset() {
    const apiKeyEl = document.querySelector('#api-key');
    const apiUrlEl = document.querySelector('#api-url');
    const providerEl = document.querySelector('#api-provider');
    const modelEl = document.querySelector('#api-model');
    const tempEnabledSwitch = document.getElementById('temperature-enabled-switch');
    const tempSlider = document.getElementById('temperature-slider');

    const data = {
        apiKey: apiKeyEl ? apiKeyEl.value : '',
        apiUrl: apiUrlEl ? apiUrlEl.value : '',
        provider: providerEl ? providerEl.value : '',
        model: modelEl ? modelEl.value : '',
        temperatureEnabled: tempEnabledSwitch ? tempEnabledSwitch.checked : false,
        temperature: tempSlider ? parseFloat(tempSlider.value) : 1.0
    };
    
    let name = prompt('为该 API 预设填写名称（会覆盖同名预设）：');
    if (!name) return;
    const presets = _getApiPresets();
    const idx = presets.findIndex(p => p.name === name);
    const preset = {id: idx >= 0 ? presets[idx].id : _createApiPresetId(), name: name, data: data};
    if (idx >= 0) presets[idx] = preset; else presets.push(preset);
    _saveApiPresets(presets);
    populateApiSelect();
    showToast('API 预设已保存');
}

async function applyApiPreset(name) {
    const presets = _getApiPresets();
    const p = presets.find(x => x.name === name);
    if (!p) return showToast('未找到该预设');
    try {
        const apiKeyEl = document.querySelector('#api-key');
        const apiUrlEl = document.querySelector('#api-url');
        const providerEl = document.querySelector('#api-provider');
        const modelEl = document.querySelector('#api-model');
        const tempEnabledSwitch = document.getElementById('temperature-enabled-switch');
        const tempSlider = document.getElementById('temperature-slider');
        const tempValue = document.getElementById('temperature-value');

        if (apiKeyEl && p.data && typeof p.data.apiKey !== 'undefined') apiKeyEl.value = p.data.apiKey;
        if (apiUrlEl && p.data && typeof p.data.apiUrl !== 'undefined') apiUrlEl.value = p.data.apiUrl;
        if (providerEl && p.data && typeof p.data.provider !== 'undefined') providerEl.value = p.data.provider;
        if (modelEl && p.data && typeof p.data.model !== 'undefined') {
            modelEl.innerHTML = `<option value="${p.data.model}">${p.data.model}</option>`;
            modelEl.value = p.data.model;
        }
        if (tempEnabledSwitch && p.data && typeof p.data.temperatureEnabled !== 'undefined') {
            tempEnabledSwitch.checked = p.data.temperatureEnabled;
            if (tempSlider) tempSlider.disabled = !tempEnabledSwitch.checked;
        }
        if (tempSlider && p.data && typeof p.data.temperature !== 'undefined') {
            tempSlider.value = p.data.temperature;
            if (tempValue) tempValue.textContent = p.data.temperature;
        }

        showToast('已应用 API 预设');
    } catch(e) {
        console.error('applyApiPreset error', e);
    }
}

function openApiManageModal() {
    const modal = document.getElementById('api-presets-modal');
    const list = document.getElementById('api-presets-list');
    if (!modal || !list) return;
    list.innerHTML = '';
    const presets = _getApiPresets();
    if (!presets.length) {
        list.innerHTML = '<p style="color:#888;margin:6px 0;">暂无预设</p>';
    }
    presets.forEach((p, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '8px 6px';
        row.style.borderBottom = '1px solid #f6f6f6';

        const left = document.createElement('div');
        left.style.flex = '1';
        left.style.minWidth = '0';
        left.innerHTML = '<div style="font-weight:600;">'+p.name+'</div><div style="font-size:calc(12px * var(--app-font-scale, 1));color:#666;margin-top:4px;">' + (p.data && p.data.provider ? ('提供者：'+p.data.provider) : '') + '</div>';

        const btns = document.createElement('div');
        btns.style.display = 'flex';
        btns.style.gap = '6px';

        const applyBtn = document.createElement('button');
        applyBtn.className = 'btn';
        applyBtn.textContent = '应用';
        applyBtn.onclick = function(){ applyApiPreset(p.name); modal.style.display='none'; };

        const renameBtn = document.createElement('button');
        renameBtn.className = 'btn';
        renameBtn.textContent = '重命名';
        renameBtn.onclick = function(){
            const newName = prompt('输入新名称：', p.name);
            if (!newName) return;
            const all = _getApiPresets();
            all[idx].name = newName;
            _saveApiPresets(all);
            openApiManageModal();
            populateApiSelect();
        };

        const delBtn = document.createElement('button');
        delBtn.className = 'btn';
        delBtn.textContent = '删除';
        delBtn.onclick = function(){ if(!confirm('确定删除 "'+p.name+'" ?')) return; const all=_getApiPresets(); all.splice(idx,1); _saveApiPresets(all); openApiManageModal(); populateApiSelect(); };

        btns.appendChild(applyBtn); btns.appendChild(renameBtn); btns.appendChild(delBtn);

        row.appendChild(left); row.appendChild(btns);
        list.appendChild(row);
    });
    modal.style.display = 'flex';
}

function exportApiPresets() {
    const presets = _getApiPresets();
    const blob = new Blob([JSON.stringify(presets, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'api_presets.json'; document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
}
function importApiPresets() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'application/json';
    inp.onchange = function(e){
        const f = e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = function(){ try { const data = JSON.parse(r.result); if (Array.isArray(data)) { _saveApiPresets(data); populateApiSelect(); openApiManageModal(); } else alert('文件格式不正确'); } catch(e){ alert('导入失败：'+e.message); } };
        r.readAsText(f);
    };
    inp.click();
}


/* ===== 设置页可折叠分组 ===== */
(function () {
    const LEGACY_KEY = 'uwu_api_collapse';

    function collapseAll() {
        const screen = document.getElementById('api-settings-screen');
        if (!screen) return;
        screen.querySelectorAll('.kkt-collapsible[data-collapse-key]').forEach(group => {
            group.classList.add('collapsed');
        });
    }

    function init() {
        // 不跨刷新保留展开状态：每次加载/进入设置 App 都默认收起
        try { localStorage.removeItem(LEGACY_KEY); } catch (err) {}
        collapseAll();
        const screen = document.getElementById('api-settings-screen');
        if (!screen || screen.dataset.collapseInit === '1') return;
        screen.dataset.collapseInit = '1';
        screen.addEventListener('click', (e) => {
            const head = e.target.closest('.kkt-collapse-head');
            if (!head) return;
            // 标题栏里的开关/按钮等控件：只操作控件，不触发展开/折叠
            if (e.target.closest('.kkt-switch, input, button, select, textarea, a')) return;
            const group = head.closest('.kkt-collapsible');
            if (!group || !group.dataset.collapseKey) return;
            group.classList.toggle('collapsed');
        });
        new MutationObserver(() => {
            if (!screen.classList.contains('active')) return;
            collapseAll();
            if (typeof window.__resetSecondaryApiPanel === 'function') window.__resetSecondaryApiPanel();
        }).observe(screen, { attributes: true, attributeFilter: ['class'] });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
    window.__collapseApiSettingsGroups = collapseAll;
})();

// iOS 表单提交与开关的委托兜底
(function () {
    'use strict';

    // ① 表单裸提交拦截
    document.addEventListener('submit', function (ev) {
        if (ev.target && ev.target.tagName === 'FORM') {
            ev.preventDefault();
        }
    }, true);

    // ②③ 点击/开关委托兜底
    function fresh(marker, ms) {
        return (Date.now() - (window[marker] || 0)) < (ms || 500);
    }
    document.addEventListener('click', function (ev) {
        if (!ev.target || !ev.target.closest) return;
        const btn = ev.target.closest('#heartbeat-save-btn');
        if (!btn) return;
        if (fresh('__hbSaveFiredAt')) return;               // 直绑路径已处理
        if (typeof enableHeartbeat !== 'function') return;
        const urlEl = document.getElementById('heartbeat-gateway-url');
        const urlVal = urlEl ? urlEl.value.trim() : '';
        if (!urlVal) { showToast('请先填 Gateway 地址'); return; }
        if (!/^https?:\/\//.test(urlVal)) { showToast('Gateway 地址需以 http:// 或 https:// 开头'); return; }
        enableHeartbeat();
    });
    // 副 API「拉取」按钮委托兜底：直绑失效（WKWebView 点击丢失/按钮被重绘）时从这里触发
    document.addEventListener('click', function (ev) {
        if (!ev.target || !ev.target.closest) return;
        const btn = ev.target.closest('#secondary-fetch-models-btn');
        if (!btn) return;
        if (fresh('__secFetchFiredAt')) return;             // 直绑路径已处理
        if (typeof window.fetchSecondaryApiModels !== 'function') return;
        window.__secFetchFiredAt = Date.now();
        window.fetchSecondaryApiModels();
    });
    // 「启用副 API」行折叠委托兜底：直绑失效时从这里触发（点击开关区域不折叠）
    document.addEventListener('click', function (ev) {
        if (!ev.target || !ev.target.closest) return;
        const row = ev.target.closest('#secondary-api-toggle-row');
        if (!row) return;
        if (ev.target.closest('.kkt-switch')) return;
        if (fresh('__secRowToggledAt')) return;             // 直绑路径已处理
        if (typeof window.__toggleSecondaryApiPanel !== 'function') return;
        window.__toggleSecondaryApiPanel();
    });
    document.addEventListener('change', function (ev) {
        const el = ev.target;
        if (!el || el.id !== 'heartbeat-mode-switch') return;
        if (fresh('__hbSwitchFiredAt')) return;             // 直绑路径已处理
        const rowEl = document.getElementById('heartbeat-settings-row');
        if (el.checked) {
            if (rowEl) rowEl.style.display = 'block';
        } else if (typeof disableHeartbeat === 'function') {
            disableHeartbeat();                              // 关掉是立刻生效
        }
    });
})();
