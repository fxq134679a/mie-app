/* ============================================================
   云端离线保活（cloud_keepalive）：彻底关掉页面/杀掉 App，也由
   Cloudflare Worker 定时调 AI 生成主动消息/云端动态，经 Bark 推到手机；
   消息与动态暂存云端信箱，App 下次打开拉回入库。
   配置入口：设置 App →「后台与保活」折叠组 → 云端离线保活。
   Worker 代码内置在 index.html 的 #mie-cloud-worker-code 中，
   「复制云端代码」按钮复制后按教程部署（需绑 KV：MIE_KV + 每分钟 Cron）。
   依赖：db（characters/apiSettings）、saveData、showToast、notify.js 的 Bark Key。
   ============================================================ */
(function () {
    'use strict';

    const KEY = 'mieCloudKeepAlive';
    const ACK_KEY = 'mieCloudInboxAck';

    function cfg() {
        try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function saveCfg(patch) {
        const c = Object.assign(cfg(), patch || {});
        try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* 配额满就算了 */ }
        return c;
    }

    /* Bark Key 复用消息通知的配置（notify.js 的 mieNotifySettings.barkUrl） */
    function barkKey() {
        try {
            const n = JSON.parse(localStorage.getItem('mieNotifySettings') || '{}') || {};
            return String(n.barkUrl || '').trim();
        } catch (e) { return ''; }
    }

    function workerUrl() {
        return String(cfg().workerUrl || '').trim().replace(/\/+$/, '');
    }

    /* 动态云端后台（由社区模块的「云端后台发动态」开关控制） */
    function momentsWanted() {
        try { return !!(typeof db !== 'undefined' && db && db.communitySettings && db.communitySettings.cloudRelay === true); }
        catch (e) { return false; }
    }
    function momentsEnabled() {
        try { return !!(momentsWanted() && db.communitySettings.autoPostEnabled === true); }
        catch (e) { return false; }
    }
    function cloudActive() {
        return !!workerUrl() && (cfg().enabled === true || momentsEnabled());
    }
    function momentsSnapshot() {
        try {
            if (window.MieCommunityCloud && typeof window.MieCommunityCloud.buildSnapshot === 'function') {
                return window.MieCommunityCloud.buildSnapshot();
            }
        } catch (e) { /* ignore */ }
        return null;
    }

    function timezone() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'; }
        catch (e) { return 'Asia/Shanghai'; }
    }

    /* ---------- 文本清洗 ---------- */
    function stripToPlain(text, limit) {
        let t = String(text || '');
        t = t.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').replace(/<think>[\s\S]*?<\/think>/gi, '');
        t = t.replace(/\[(?:图片|照片|语音|视频|表情|红包|转账)[^\]]*\]/g, '[附件]');
        t = t.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
        t = t.replace(/\s+/g, ' ').trim();
        return t.slice(0, limit || 160);
    }

    /* ---------- 每个角色的云端提示词快照 ----------
       直接复用 App 内系统提示词生成器，保证云端口吻与本地一致；
       拍快照时点把最近聊天记录填进去，云端只做增量生成。 */
    function buildCharPrompt(char) {
        const maxMem = Math.max(10, Math.min(60, Number(char.maxMemory) || 20));
        let historySlice = (char.history || []).slice(-maxMem);
        try { if (typeof filterHistoryForAI === 'function') historySlice = filterHistoryForAI(char, historySlice); } catch (e) { /* 用原始切片 */ }
        historySlice = historySlice.filter(m => m && !m.isContextDisabled && !m.isThinking);

        let wbResult = null;
        try { if (typeof wbRunForChat === 'function') wbResult = wbRunForChat(char, 'private', historySlice, (char.history || []).length); } catch (e) { /* 世界书缺席不阻塞 */ }

        let sp = '';
        try { if (typeof generatePrivateSystemPrompt === 'function') sp = generatePrivateSystemPrompt(char, wbResult) || ''; } catch (e) { sp = ''; }

        const histText = historySlice
            .map(m => ((m.role === 'assistant') ? (char.realName || 'TA') : (char.myName || '我')) + ': ' + stripToPlain(m.content, 160))
            .join('\n') || '无';

        if (sp.includes('【动态插入: 聊天记录】')) {
            sp = sp.replace('【动态插入: 聊天记录】', '<chat_history>\n' + histText + '\n</chat_history>');
        } else {
            sp += '\n\n以下为当前聊天记录：\n<chat_history>\n' + histText + '\n</chat_history>';
        }
        if (!sp.trim()) {
            sp = '你是角色「' + (char.realName || char.remarkName || char.name || '角色') + '」。角色设定：' + (char.persona || '无') + '。';
        }
        sp += '\n\n[云端离线保活模式] 你现在要在用户手机离线、App 已关闭的情况下主动发消息：只输出 1-6 行纯文本聊天消息（每行一个气泡），不要输出状态栏、思考过程、表情包/图片/语音/转账指令，不要代码块和 JSON，句末尽量不加句号。';
        return sp.slice(0, 30000);
    }

    /* 只同步开了「自动回复」定时主动消息的角色 */
    function buildCharsPayload() {
        const out = [];
        (db.characters || []).forEach(c => {
            if (!c.autoReply || !c.autoReply.enabled) return;
            const h = c.history || [];
            const last = h[h.length - 1];
            out.push({
                id: c.id,
                name: c.remarkName || c.realName || c.name || '角色',
                intervalMin: Math.max(5, Number(c.autoReply.interval) || 60),
                lastHistoryTs: last && last.timestamp ? Number(last.timestamp) : 0,
                lastMsgRole: last ? (last.role === 'assistant' ? 'assistant' : 'user') : 'user',
                recentCtx: h.slice(-30).map(m => (m.role === 'assistant' ? 'assistant:' : 'user:') + stripToPlain(m.content, 120)),
                prompt: buildCharPrompt(c)
            });
        });
        return out;
    }

    /* ---------- 同步：把设置 + 角色快照推上云端 ---------- */
    async function syncNow(silent) {
        const url = workerUrl();
        if (!url) {
            if (!silent) showToast('请先在「设置 App → 后台与保活 → 云端离线保活」填 Worker URL');
            return false;
        }
        const c = cfg();
        const apiCfg = (typeof resolveAuxiliaryApiConfig === 'function')
            ? resolveAuxiliaryApiConfig('peek')
            : (db.apiSettings || {});
        const payload = {
            enabled: c.enabled === true,
            bark: barkKey(),
            apiConfig: {
                url: apiCfg.url,
                key: apiCfg.key,
                model: apiCfg.model,
                provider: apiCfg.provider,
                temperature: apiCfg.temperatureEnabled ? apiCfg.temperature : undefined
            },
            dnd: { enabled: !!c.dndEnabled, start: c.dndStart || '23:00', end: c.dndEnd || '07:00' },
            timezone: timezone(),
            chars: buildCharsPayload()
        };
        const snap = momentsSnapshot();
        if (snap) payload.moments = snap;
        try {
            const res = await fetch(url + '/sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok || !data.ok) throw new Error(data.error || ('HTTP ' + res.status));
            let syncParts = [];
                if (data.charCount > 0) syncParts.push('聊天 ' + data.charCount + ' 位');
                if (data.momentsEnabled) syncParts.push('云端动态 ' + (data.momentCharCount || 0) + ' 位');
                saveCfg({
                    syncedAt: Date.now(),
                    lastSyncMsg: syncParts.length ? syncParts.join(' · ') : '已同步 0 个角色'
                });
            refreshStatusUI();
            fetchCloudStatus();
            if (!silent) {
                let okMsg = '云端同步成功：' + data.charCount + ' 个角色在云端按时跑';
                if (data.momentsEnabled) {
                    okMsg = '云端同步成功：云端动态 ' + (data.momentCharCount || 0) + ' 位'
                        + (data.charCount > 0 ? ' · 聊天 ' + data.charCount + ' 位' : '');
                }
                showToast(okMsg);
            }
            return true;
        } catch (e) {
            saveCfg({ lastSyncMsg: '同步失败：' + e.message });
            refreshStatusUI();
            if (!silent) showToast('云端同步失败：' + e.message);
            return false;
        }
    }

    /* ---------- 10 秒延迟离线推送测试 ---------- */
    async function testPush() {
        const url = workerUrl();
        if (!url) { showToast('请先填 Worker URL'); return; }
        if (!barkKey()) { showToast('还没有配置 Bark：请先在「后台消息通知」里填 Bark Key'); return; }
        showToast('已发指令：10 秒后手机应收到云端测试推送（可以现在杀掉 App）');
        try {
            const res = await fetch(url + '/test-push', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ delayMs: 10000, timezone: timezone() })
            });
            const data = await res.json();
            if (!res.ok || !data.ok) showToast('测试失败：' + (data.error || ('HTTP ' + res.status)));
        } catch (e) {
            showToast('测试失败：' + e.message);
        }
    }

    /* ---------- 云端信箱拉回入库 ---------- */
    function readAcked() {
        try { return JSON.parse(localStorage.getItem(ACK_KEY) || '[]') || []; } catch (e) { return []; }
    }
    function writeAcked(ids) {
        try { localStorage.setItem(ACK_KEY, JSON.stringify(ids.slice(-500))); } catch (e) { /* 忽略 */ }
    }

    async function pullInbox(silent) {
        const url = workerUrl();
        if (!url || cfg().enabled !== true) return 0;
        try {
            const res = await fetch(url + '/pull-inbox');
            const data = await res.json();
            if (!data.ok) return 0;
            const items = Array.isArray(data.items) ? data.items : [];
            if (!items.length) return 0;

            const done = new Set(readAcked());
            const fresh = items.filter(it => it && it.id && !done.has(it.id));
            if (!fresh.length) {
                writeAcked([...done, ...items.map(it => it.id).filter(Boolean)]);
                return 0;
            }

            let merged = 0;
            const touchIds = new Set();
            fresh.forEach(item => {
                done.add(item.id);
                const chat = (db.characters || []).find(c => c.id === item.charId);
                if (!chat || !Array.isArray(item.lines)) return;
                const base = Number(item.timestamp) || Date.now();
                item.lines.forEach((line, i) => {
                    if (!line) return;
                    chat.history.push({ role: 'assistant', content: String(line), timestamp: base + i, cloudOffline: true });
                    merged++;
                });
                touchIds.add(item.charId);
            });
            writeAcked([...done]);

            fetch(url + '/ack-inbox', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: fresh.map(it => it.id) })
            }).catch(() => {});

            if (merged > 0) {
                if (typeof saveData === 'function') await saveData();
                if (typeof currentChatId !== 'undefined' && touchIds.has(currentChatId)
                    && typeof currentChatType !== 'undefined' && currentChatType === 'private'
                    && typeof renderMessages === 'function') {
                    renderMessages(false, true);
                }
                if (!silent) showToast('云端保活：离线期间 TA 发来了 ' + merged + ' 条消息，已入聊天记录');
            }
            return merged;
        } catch (e) {
            return 0;
        }
    }

    /* ---------- 云端动态拉回入库 ---------- */
    async function pullMoments(silent) {
        const url = workerUrl();
        if (!url || !momentsEnabled()) return 0;
        try {
            const res = await fetch(url + '/pull-moments');
            const data = await res.json();
            if (!data.ok) return 0;
            const items = Array.isArray(data.items) ? data.items : [];
            let merged = 0;
            if (items.length && window.MieCommunityCloud && typeof window.MieCommunityCloud.applyCloudMoments === 'function') {
                merged = window.MieCommunityCloud.applyCloudMoments(items);
                const ids = items.map(it => it && it.id).filter(Boolean);
                if (ids.length) {
                    fetch(url + '/ack-moments', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ ids })
                    }).catch(() => {});
                }
            }
            const lastPostAt = Number(data.lastPostAt) || 0;
            if (lastPostAt > 0 && typeof db !== 'undefined' && db) {
                if (!db.communitySettings) db.communitySettings = {};
                if (lastPostAt > (Number(db.communitySettings.autoPostLastAt) || 0)) {
                    db.communitySettings.autoPostLastAt = lastPostAt;
                    if (typeof saveData === 'function') { try { await saveData(); } catch (e) { /* ignore */ } }
                }
            }
            if (merged > 0 && !silent) showToast('云端动态：收到 ' + merged + ' 条新动态');
            return merged;
        } catch (e) {
            return 0;
        }
    }

    /* ---------- 清空云端缓存（二次确认防误触） ---------- */
    let clearArmed = 0;
    async function clearCloud() {
        const url = workerUrl();
        if (!url) { showToast('请先填 Worker URL'); return; }
        const now = Date.now();
        if (now - clearArmed > 5000) {
            clearArmed = now;
            showToast('再点一次确认：将清空云端全部配置与离线信箱');
            return;
        }
        clearArmed = 0;
        try {
            const res = await fetch(url + '/clear-cache', { method: 'POST' });
            const data = await res.json();
            showToast(data.ok ? '云端缓存已清空' : '清空失败：' + (data.error || ''));
        } catch (e) {
            showToast('清空失败：' + e.message);
        }
    }

    /* ---------- 复制 Worker 代码 ---------- */
    async function copyWorkerCode() {
        const src = document.getElementById('mie-cloud-worker-code');
        if (!src) { showToast('找不到内置云端代码'); return; }
        const text = src.value;
        let ok = false;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                ok = true;
            }
        } catch (e) { /* 走兜底 */ }
        if (!ok) {
            try {
                src.style.display = 'block';
                src.select();
                ok = document.execCommand('copy');
                src.style.display = 'none';
                window.getSelection().removeAllRanges();
            } catch (e) { ok = false; }
        }
        showToast(ok ? '云端代码已复制：去 Cloudflare 粘贴部署（步骤见教程）' : '复制失败：请手动全选复制代码框内容');
        if (!ok) {
            src.style.display = 'block';
            showToast('代码框已展开，请手动全选复制');
        }
    }

    function openTutorial() {
        const modal = document.getElementById('cloud-ka-tutorial-modal');
        if (modal) modal.style.display = 'flex';
    }
    function closeTutorial() {
        const modal = document.getElementById('cloud-ka-tutorial-modal');
        if (modal) modal.style.display = 'none';
    }

    /* ---------- 状态展示 ---------- */
    function refreshStatusUI() {
        const c = cfg();
        const sw = document.getElementById('cloud-ka-switch');
        if (sw) sw.checked = !!c.enabled;
        const configWrap = document.getElementById('cloud-ka-config');
        if (configWrap) configWrap.style.display = (c.enabled || c.workerUrl || momentsWanted()) ? 'block' : 'none';
        const dndWrap = document.getElementById('cloud-ka-dnd-wrap');
        if (dndWrap) dndWrap.style.display = c.dndEnabled ? 'flex' : 'none';

        const el = document.getElementById('cloud-ka-status');
        if (!el) return;
        if (!c.enabled && !momentsWanted()) {
            el.textContent = '未启用';
            el.dataset.state = 'off';
            return;
        }
        if (!c.workerUrl) {
            el.textContent = (c.enabled ? '已开启' : '云端动态已开启') + '，待填 Worker URL';
            el.dataset.state = 'waiting';
            return;
        }
        const when = c.syncedAt ? new Date(c.syncedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
        const momentsInMsg = !!(c.lastSyncMsg && c.lastSyncMsg.indexOf('云端动态') >= 0);
        el.textContent = (c.enabled || momentsInMsg ? '云端已连接' : '云端动态已连接')
            + (when ? ' · ' + when + (c.lastSyncMsg ? ' · ' + c.lastSyncMsg : '') : ' · 待同步');
        el.dataset.state = 'running';
    }

    async function fetchCloudStatus() {
        const url = workerUrl();
        const el = document.getElementById('cloud-ka-status');
        if (!url || !el || cfg().enabled === false) return;
        try {
            const res = await fetch(url + '/status');
            const data = await res.json();
            if (!data.ok || !data.bound) return;
            const extraParts = [];
            if (data.momentsEnabled) extraParts.push('云端动态 ' + (data.momentCharCount || 0) + ' 位');
            if (data.charCount > 0) extraParts.push('聊天 ' + data.charCount + ' 位');
            let extra = extraParts.length ? extraParts.join(' · ') : '0 个角色';
            if (data.lastCronInfo) extra += ' · 最近触发：' + data.lastCronInfo;
            if (data.lastError) extra += ' · ⚠️ ' + data.lastError;
            el.textContent = '云端运行中 · ' + extra;
            el.dataset.state = data.lastError ? 'partial' : 'running';
        } catch (e) { /* 状态拉不到不打扰 */ }
    }

    /* ---------- 设置 UI 绑定 ---------- */
    let pullThrottledAt = 0;
    function bind() {
        const sw = document.getElementById('cloud-ka-switch');
        if (sw && !sw.__ckBound) {
            sw.__ckBound = true;
            sw.addEventListener('change', () => {
                const on = sw.checked;
                saveCfg({ enabled: on });
                refreshStatusUI();
                if (on) {
                    if (!barkKey()) showToast('提示：未配置 Bark，云端消息推不到手机（先去「后台消息通知」填 Bark Key）');
                    syncNow(false);
                } else {
                    syncNow(true).catch(() => {});
                }
            });
        }
        const urlInput = document.getElementById('cloud-ka-url');
        if (urlInput && !urlInput.__ckBound) {
            urlInput.__ckBound = true;
            urlInput.value = cfg().workerUrl || '';
            urlInput.addEventListener('change', () => {
                saveCfg({ workerUrl: urlInput.value.trim() });
                refreshStatusUI();
            });
        }
        const connect = document.getElementById('cloud-ka-connect');
        if (connect && !connect.__ckBound) {
            connect.__ckBound = true;
            connect.addEventListener('click', () => {
                const input = document.getElementById('cloud-ka-url');
                if (input) saveCfg({ workerUrl: input.value.trim() });
                if (!barkKey()) showToast('提示：未配置 Bark，先去「后台消息通知」填 Bark Key');
                syncNow(false);
            });
        }
        const dndSw = document.getElementById('cloud-ka-dnd');
        if (dndSw && !dndSw.__ckBound) {
            dndSw.__ckBound = true;
            dndSw.checked = !!cfg().dndEnabled;
            dndSw.addEventListener('change', () => {
                saveCfg({ dndEnabled: dndSw.checked });
                if (cfg().workerUrl) syncNow(true);
            });
        }
        ['cloud-ka-dnd-start', 'cloud-ka-dnd-end'].forEach(id => {
            const input = document.getElementById(id);
            if (!input || input.__ckBound) return;
            input.__ckBound = true;
            input.value = (id === 'cloud-ka-dnd-start') ? (cfg().dndStart || '23:00') : (cfg().dndEnd || '07:00');
            input.addEventListener('change', () => {
                saveCfg(id === 'cloud-ka-dnd-start' ? { dndStart: input.value } : { dndEnd: input.value });
                if (cfg().workerUrl) syncNow(true);
            });
        });

        const btnMap = [
            ['cloud-ka-tutorial', openTutorial],
            ['cloud-ka-copy', copyWorkerCode],
            ['cloud-ka-test', testPush],
            ['cloud-ka-clear', clearCloud],
            ['cloud-ka-tutorial-close', closeTutorial],
            ['cloud-ka-tutorial-ok', closeTutorial]
        ];
        btnMap.forEach(([id, fn]) => {
            const btn = document.getElementById(id);
            if (btn && !btn.__ckBound) {
                btn.__ckBound = true;
                btn.addEventListener('click', fn);
            }
        });
        const modal = document.getElementById('cloud-ka-tutorial-modal');
        if (modal && !modal.__ckBound) {
            modal.__ckBound = true;
            modal.addEventListener('click', e => { if (e.target === modal) closeTutorial(); });
        }
    }

    /* ---------- 启动：绑定 + 拉回离线消息 + 回连云端 ---------- */
    function init() {
        bind();
        refreshStatusUI();
        if (cloudActive()) {
            setTimeout(() => {
                if (cfg().enabled === true) pullInbox(true);
                pullMoments(true);
            }, 3500);
            setTimeout(() => { syncNow(true); fetchCloudStatus(); }, 6000);
        }
        window.addEventListener('uwu:app-resume', () => {
            if (cfg().enabled === true) pullInbox(true);
            pullMoments(true);
            if (cloudActive()) syncNow(true);
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'visible') return;
            const now = Date.now();
            if (now - pullThrottledAt < 30000) return;
            pullThrottledAt = now;
            if (cfg().enabled === true) pullInbox(true);
            pullMoments(true);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.MieCloudKeepAlive = {
        sync: syncNow,
        pullInbox,
        pullMoments,
        testPush,
        refreshStatusUI,
        cfg
    };
})();
