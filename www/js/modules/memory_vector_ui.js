/* 记忆 · 向量配置与记忆方式（步骤三）
 * 只往现有界面里加东西：
 *   ① 设置 · API 里加一组「向量记忆 · Embedding API」（kkt 分组原样复用）
 *   ② 总结设置弹窗里加一块「记忆方式」三档 + 状态 + 立即向量化
 * 不改任何既有控件的样式与结构。
 */
(function () {
    'use strict';

    const hasCore = () => !!(window.MemoryCore && typeof window.MemoryCore.vectorizeChat === 'function');

    function toast(msg) {
        if (typeof showToast === 'function') showToast(msg);
        else console.log('[memory]', msg);
    }

    function cfg() {
        if (typeof db === 'undefined' || !db) return {};
        if (!db.embeddingApi || typeof db.embeddingApi !== 'object') db.embeddingApi = {};
        return db.embeddingApi;
    }

    function currentChat() {
        try {
            if (typeof currentChatType !== 'undefined' && currentChatType === 'group') {
                return (db.groups || []).find(g => g.id === currentChatId) || null;
            }
            return (db.characters || []).find(c => c.id === currentChatId) || null;
        } catch (e) { return null; }
    }

    function saveSoon() {
        clearTimeout(saveSoon._t);
        saveSoon._t = setTimeout(() => {
            try { if (typeof saveData === 'function') saveData(); } catch (e) { }
        }, 400);
    }

    /* ---------- ① 设置 · API 里的 Embedding 分组 ---------- */
    const EMB_HTML = `
<div class="kkt-group kkt-collapsible" id="emb-group" style="margin-top:16px;" data-collapse-key="embedding">
    <div class="kkt-collapse-head" id="emb-head" data-collapse-toggle="embedding">
        <div class="kkt-item-content" style="flex:1;min-width:0;padding-right:12px;">
            <div class="kkt-item-title">向量记忆 · Embedding API</div>
            <div class="kkt-item-subtitle">只给角色记忆做语义检索，与聊天 API 完全独立</div>
        </div>
        <div class="kkt-item-control">
            <label class="kkt-switch">
                <input type="checkbox" id="emb-enabled">
                <span class="kkt-slider"></span>
            </label>
            <span class="kkt-collapse-arrow">›</span>
        </div>
    </div>
    <div class="kkt-collapse-body">
    <div class="kkt-item">
        <div class="kkt-item-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4z" opacity="0"></path><path d="M12 3v18M3 12h18"></path><circle cx="12" cy="12" r="9"></circle></svg>
        </div>
        <div class="kkt-item-content">
            <div class="kkt-item-title">向量 API 地址</div>
            <div class="kkt-item-subtitle">OpenAI 兼容，填到 /v1 即可（例如 https://api.openai.com/v1）</div>
        </div>
        <div class="kkt-item-control" style="flex:1;max-width:52%;">
            <input type="text" id="emb-url" autocomplete="off" placeholder="https://.../v1" style="text-align:right;border:none;background:transparent;width:100%;font-size:calc(14px * var(--app-font-scale, 1));">
        </div>
    </div>
    <div class="kkt-item">
        <div class="kkt-item-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path></svg>
        </div>
        <div class="kkt-item-content">
            <div class="kkt-item-title">向量 API 密钥</div>
            <div class="kkt-item-subtitle">留空则不带头（本地 Ollama 这类）</div>
        </div>
        <div class="kkt-item-control" style="flex:1;max-width:52%;">
            <input type="password" id="emb-key" autocomplete="new-password" placeholder="sk-..." style="text-align:right;border:none;background:transparent;width:100%;font-size:calc(14px * var(--app-font-scale, 1));">
        </div>
    </div>
    <div class="kkt-item">
        <div class="kkt-item-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
        </div>
        <div class="kkt-item-content">
            <div class="kkt-item-title">向量模型</div>
            <div class="kkt-item-subtitle">如 text-embedding-3-small / bge-m3</div>
        </div>
        <div class="kkt-item-control" style="flex:1;max-width:52%;">
            <input type="text" id="emb-model" autocomplete="off" placeholder="text-embedding-3-small" style="text-align:right;border:none;background:transparent;width:100%;font-size:calc(14px * var(--app-font-scale, 1));">
        </div>
    </div>
    <div class="kkt-item">
        <div class="kkt-item-content">
            <div class="kkt-item-title">连接测试</div>
            <div class="kkt-item-subtitle">用上面三个值试发一条，看能不能拿到向量</div>
        </div>
        <div class="kkt-item-control">
            <button type="button" class="btn btn-small btn-secondary" id="emb-test-btn" style="margin:0;padding:6px 12px;border-radius:20px;">
                <span class="btn-text">测试</span>
                <div class="spinner"></div>
            </button>
        </div>
    </div>
    <div class="kkt-item">
        <div class="kkt-item-content">
            <div class="kkt-item-title">重排序（可选）</div>
            <div class="kkt-item-subtitle">留空就不用；填了会在向量结果上再排一次序</div>
        </div>
    </div>
    <div class="kkt-item">
        <div class="kkt-item-content"><div class="kkt-item-title">重排序地址</div></div>
        <div class="kkt-item-control" style="flex:1;max-width:52%;">
            <input type="text" id="emb-rerank-url" autocomplete="off" placeholder="https://.../rerank" style="text-align:right;border:none;background:transparent;width:100%;font-size:calc(14px * var(--app-font-scale, 1));">
        </div>
    </div>
    <div class="kkt-item">
        <div class="kkt-item-content"><div class="kkt-item-title">重排序模型</div></div>
        <div class="kkt-item-control" style="flex:1;max-width:52%;">
            <input type="text" id="emb-rerank-model" autocomplete="off" placeholder="jina-reranker-v2-base-multilingual" style="text-align:right;border:none;background:transparent;width:100%;font-size:calc(14px * var(--app-font-scale, 1));">
        </div>
    </div>
    </div>
</div>`;

    function injectEmbeddingGroup() {
        const screen = document.getElementById('api-settings-screen');
        if (!screen || document.getElementById('emb-group')) return;
        const apiGroup = screen.querySelector('.kkt-collapsible[data-collapse-key="api"]');
        const form = screen.querySelector('#api-form');
        const holder = document.createElement('div');
        holder.innerHTML = EMB_HTML;
        const node = holder.firstElementChild;
        if (apiGroup && apiGroup.parentNode) apiGroup.parentNode.insertBefore(node, apiGroup.nextSibling);
        else if (form) form.appendChild(node);
        bindEmbedding();
        fillEmbedding();
    }

    function fillEmbedding() {
        const c = cfg();
        const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v == null ? '' : v; };
        const on = document.getElementById('emb-enabled');
        if (on) on.checked = c.enabled !== false && !!(c.url && c.model);
        set('emb-url', c.url || '');
        set('emb-key', c.key || '');
        set('emb-model', c.model || '');
        set('emb-rerank-url', c.rerankUrl || '');
        set('emb-rerank-model', c.rerankModel || '');
    }

    function readEmbedding() {
        const c = cfg();
        const val = id => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
        const on = document.getElementById('emb-enabled');
        c.enabled = on ? !!on.checked : c.enabled !== false;
        c.url = val('emb-url');
        c.key = val('emb-key');
        c.model = val('emb-model');
        c.rerankUrl = val('emb-rerank-url');
        c.rerankModel = val('emb-rerank-model');
        return c;
    }

    function bindEmbedding() {
        const group = document.getElementById('emb-group');
        if (!group || group.dataset.bound === '1') return;
        group.dataset.bound = '1';
        ['emb-enabled', 'emb-url', 'emb-key', 'emb-model', 'emb-rerank-url', 'emb-rerank-model'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('change', () => { readEmbedding(); saveSoon(); });
            el.addEventListener('input', () => { readEmbedding(); saveSoon(); });
        });
        const testBtn = document.getElementById('emb-test-btn');
        if (testBtn) testBtn.addEventListener('click', async () => {
            if (!hasCore()) return toast('记忆模块还没加载好');
            readEmbedding(); saveSoon();
            const c = cfg();
            if (!c.url || !c.model) return toast('先把地址和模型填上');
            testBtn.classList.add('loading');
            try {
                const r = await window.MemoryCore.embedTexts(['这是一条测试'], { url: c.url, key: c.key, model: c.model });
                const dim = (r && r[0] && r[0].length) || 0;
                toast(dim ? ('向量 API 正常 · ' + dim + ' 维') : '返回格式不对：没有 embedding');
            } catch (e) {
                toast('测试失败：' + (e && e.message ? e.message : e));
            } finally {
                testBtn.classList.remove('loading');
            }
        });
    }

    /* ---------- ② 总结设置弹窗里的「记忆方式」 ---------- */
    const MODE_LABEL = { traditional: '传统总结', summary: '总结向量', vector: '向量记忆' };
    const MODE_HINT = {
        traditional: '只用总结文字做关键词检索（现在这样，不花额外的钱）。',
        summary: '总结照常生成，再给每篇总结算向量：换个说法也找得到旧总结，聊天原文不入库。',
        vector: '把聊天原文切段入库，聊到相关话题时能把当时的原话带回来；总结照常生成。'
    };
    const MODE_HTML = `
<div class="jr-memmode" id="jr-memmode">
    <div class="jr-memmode-title">记忆方式</div>
    <div class="jr-memmode-pills">
        <button type="button" class="jr-mode-chip" data-mode="traditional">传统总结</button>
        <button type="button" class="jr-mode-chip" data-mode="summary">总结向量</button>
        <button type="button" class="jr-mode-chip" data-mode="vector">向量记忆</button>
    </div>
    <div class="jr-memmode-status" id="jr-memmode-status"></div>
    <div class="jr-memmode-actions">
        <button type="button" id="jr-vec-run">立即向量化</button>
        <button type="button" id="jr-vec-clear">清除向量</button>
    </div>
</div>`;

    function injectModeBlock() {
        const modal = document.getElementById('journal-style-selection-modal');
        if (!modal || document.getElementById('jr-memmode')) return;
        const saveBtn = modal.querySelector('#save-journal-style-btn');
        const holder = document.createElement('div');
        holder.innerHTML = MODE_HTML;
        const node = holder.firstElementChild;
        if (saveBtn && saveBtn.parentNode) saveBtn.parentNode.insertBefore(node, saveBtn);
        else modal.appendChild(node);
        bindMode();
    }

    function modeStatusText(chat) {
        if (!chat || !hasCore()) return '';
        const st = window.MemoryCore.vectorStatus(chat);
        const label = MODE_LABEL[st.mode] || '传统总结';
        if (st.mode === 'traditional') return '当前：' + label + ' · ' + MODE_HINT.traditional;
        if (!st.configured) return '当前：' + label + ' · 还没配 Embedding API，去「设置 · API」填好后回来点「立即向量化」。';
        const tail = st.pending > 0
            ? ('已有 ' + st.done + '/' + st.total + ' 条算好向量，还剩 ' + st.pending + ' 条')
            : ('全部 ' + st.total + ' 条都算好了');
        return '当前：' + label + ' · 模型 ' + (st.model || '-') + ' · ' + tail + '。' + MODE_HINT[st.mode];
    }

    function refreshMode() {
        const chat = currentChat();
        const wrap = document.getElementById('jr-memmode');
        if (!wrap) return;
        const mode = (chat && hasCore()) ? window.MemoryCore.getMode(chat) : 'traditional';
        wrap.querySelectorAll('.jr-mode-chip').forEach(b => b.classList.toggle('is-on', b.dataset.mode === mode));
        const st = document.getElementById('jr-memmode-status');
        if (st) st.textContent = modeStatusText(chat);
    }

    async function runVectorize(chat) {
        if (!chat) return toast('先打开一个角色的总结页');
        if (!hasCore()) return toast('记忆模块还没加载好');
        const st = window.MemoryCore.vectorStatus(chat);
        if (st.mode === 'traditional') return toast('先选「总结向量」或「向量记忆」');
        if (!st.configured) return toast('先去「设置 · API」配好 Embedding API');
        const status = document.getElementById('jr-memmode-status');
        try {
            if (status) status.textContent = '正在向量化…';
            const r = await window.MemoryCore.vectorizeChat(chat, {
                onProgress: (done, total) => { if (status) status.textContent = '正在向量化 ' + done + '/' + total + ' …'; }
            });
            if (typeof saveData === 'function') await saveData();
            refreshMode();
            toast(r.total ? ('向量化完成 · ' + r.done + ' 条') : '已经是最新的了');
        } catch (e) {
            refreshMode();
            toast('向量化失败：' + (e && e.message ? e.message : e));
        }
    }

    function bindMode() {
        const wrap = document.getElementById('jr-memmode');
        if (!wrap || wrap.dataset.bound === '1') return;
        wrap.dataset.bound = '1';
        wrap.querySelectorAll('.jr-mode-chip').forEach(btn => {
            btn.addEventListener('click', async () => {
                const chat = currentChat();
                if (!chat || !hasCore()) return;
                const mode = btn.dataset.mode || 'traditional';
                window.MemoryCore.setMode(chat, mode);
                if (typeof saveData === 'function') { try { await saveData(); } catch (e) { } }
                refreshMode();
                if (mode === 'traditional') { toast('已切回传统总结（向量保留，随时可切回）'); return; }
                const st = window.MemoryCore.vectorStatus(chat);
                if (!st.configured) { toast('已切换 · 还需要去「设置 · API」配好 Embedding API'); return; }
                if (st.pending > 0) runVectorize(chat);
            });
        });
        const runBtn = document.getElementById('jr-vec-run');
        if (runBtn) runBtn.addEventListener('click', () => runVectorize(currentChat()));
        const clearBtn = document.getElementById('jr-vec-clear');
        if (clearBtn) clearBtn.addEventListener('click', async () => {
            const chat = currentChat();
            if (!chat || !hasCore()) return;
            if (!confirm('清除这个角色已算好的向量？总结和碎片本身不会删，只是要重新算。')) return;
            window.MemoryCore.clearVec(chat);
            if (typeof saveData === 'function') { try { await saveData(); } catch (e) { } }
            refreshMode();
            toast('向量已清除');
        });
    }

    function boot() {
        injectEmbeddingGroup();
        injectModeBlock();
        const modal = document.getElementById('journal-style-selection-modal');
        if (modal) {
            new MutationObserver(() => {
                if (modal.classList.contains('visible') || modal.classList.contains('open')) refreshMode();
            }).observe(modal, { attributes: true, attributeFilter: ['class', 'style'] });
        }
        // 设置页每次显示时把已存的值回填（云端恢复/导入后也能同步）
        const apiScreen = document.getElementById('api-settings-screen');
        if (apiScreen) {
            new MutationObserver(() => {
                if (apiScreen.classList.contains('active')) fillEmbedding();
            }).observe(apiScreen, { attributes: true, attributeFilter: ['class'] });
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    window.MieMemoryVectorUI = { refreshMode, fillEmbedding };
})();